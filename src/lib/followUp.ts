/**
 * Wording for Admin > Mentoring > Mentor follow-up. Self-contained (no imports) so it can be unit-tested with
 * node --test. The data comes from GET /admin/mentor-activity.
 */
export type Side = "MEMBER" | "MENTOR" | "ADMIN" | "SYSTEM";
export type Tone = "blue" | "green" | "amber" | "red";
export type Line = { pill: string; tone: Tone; detail: string };

type ReplyRow = {
  replyState: "NO_REPLY_YET" | "MEMBER_WAITING" | "MENTOR_REPLIED" | "CLOSED";
  status: string;
  waitingHours: number | null;
  overdue: boolean;
  seenByMentor: boolean | null;
  mentorLastAt: string | null;
  closedBy: Side | null;
  mentor: { displayName: string | null } | null;
};
type AppointmentRow = {
  status: string;
  flag: "AWAITING_MENTOR" | "AWAITING_MEMBER" | "LAPSED" | null;
  waitingHours: number | null;
  overdue: boolean;
  changedBy: Side | null;
  rescheduledByMentor: number;
};

/** "under an hour", "1 hour", "5 hours", "1 day", "3 days". */
export function waitText(hours: number | null | undefined): string {
  if (hours === null || hours === undefined || !Number.isFinite(hours)) return "a while";
  if (hours < 1) return "under an hour";
  if (hours < 24) {
    const h = Math.floor(hours);
    return `${h} ${h === 1 ? "hour" : "hours"}`;
  }
  const d = Math.floor(hours / 24);
  return `${d} ${d === 1 ? "day" : "days"}`;
}

/** Hours from an ISO time until now. */
export const hoursSince = (iso: string | null | undefined, now: number = Date.now()) => (iso ? Math.max(0, (now - new Date(iso).getTime()) / 3_600_000) : null);

/** "the member", "the mentor", "an admin", "the app". */
export function sideName(side: Side | null | undefined): string {
  switch (side) {
    case "MEMBER": return "the member";
    case "MENTOR": return "the mentor";
    case "ADMIN": return "an admin";
    default: return "the app";
  }
}

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const firstName = (name: string | null | undefined) => (name || "").trim().split(/\s+/)[0] || "The mentor";

/** The status pill and one line of detail for a discussion. */
export function replyLine(row: ReplyRow, now: number = Date.now()): Line {
  const late: Tone = row.overdue ? "red" : "amber";
  const wait = waitText(row.waitingHours);
  switch (row.replyState) {
    case "NO_REPLY_YET":
      return {
        pill: "No reply yet",
        tone: late,
        detail: `${firstName(row.mentor?.displayName)} hasn’t replied since getting it ${wait} ago${row.seenByMentor === false ? " · not opened yet" : row.seenByMentor ? " · opened" : ""}.`,
      };
    case "MEMBER_WAITING":
      return {
        pill: "Member waiting",
        tone: late,
        detail: `The member has waited ${wait} for a reply${row.seenByMentor === false ? " · the mentor hasn’t opened it" : row.seenByMentor ? " · the mentor has opened it" : ""}.`,
      };
    case "MENTOR_REPLIED":
      return { pill: "Mentor replied", tone: "green", detail: `The mentor replied ${waitText(hoursSince(row.mentorLastAt, now))} ago · waiting for the member.` };
    default: {
      const word = row.status === "CANCELLED" ? "Cancelled" : "Completed";
      return { pill: word, tone: row.closedBy === "MENTOR" ? "amber" : "blue", detail: `${word} by ${sideName(row.closedBy)}.` };
    }
  }
}

/** The status pill and one line of detail for an appointment. */
export function appointmentLine(row: AppointmentRow): Line {
  const extra = row.rescheduledByMentor ? ` The mentor proposed a new time ${row.rescheduledByMentor === 1 ? "once" : `${row.rescheduledByMentor} times`}.` : "";
  if (row.flag === "AWAITING_MENTOR") return { pill: "Not confirmed", tone: row.overdue ? "red" : "amber", detail: `Waiting ${waitText(row.waitingHours)} for the mentor to confirm.${extra}` };
  if (row.flag === "AWAITING_MEMBER") return { pill: "New time proposed", tone: "blue", detail: `The mentor proposed a new time · waiting for the member.${extra}` };
  if (row.flag === "LAPSED") {
    return {
      pill: "Lapsed",
      tone: "red",
      detail: `${row.status === "RESCHEDULED" ? "The time passed before the new time was confirmed." : "The time passed and the mentor never confirmed it."}${extra}`,
    };
  }
  switch (row.status) {
    case "CANCELLED":
      return { pill: "Cancelled", tone: row.changedBy === "MEMBER" ? "blue" : "amber", detail: `${row.changedBy === "SYSTEM" || !row.changedBy ? "Cancelled automatically (an account was deleted)." : `Cancelled by ${sideName(row.changedBy)}.`}${extra}` };
    case "NO_SHOW":
      return { pill: "No-show", tone: "red", detail: `Marked as a no-show by ${sideName(row.changedBy)}.${extra}` };
    case "COMPLETED":
      return { pill: "Completed", tone: "green", detail: `Marked completed by ${sideName(row.changedBy)}.${extra}` };
    case "CONFIRMED":
      return { pill: "Confirmed", tone: "green", detail: `${row.changedBy ? `Confirmed by ${sideName(row.changedBy)}.` : "Confirmed."}${extra}` };
    default:
      return { pill: capital(row.status.toLowerCase().replace(/_/g, " ")), tone: "blue", detail: extra.trim() };
  }
}

/** Appointments an admin should look at: unanswered, lapsed, or changed by the mentor (or not by the member). */
export function appointmentNeedsAttention(row: AppointmentRow): boolean {
  if (row.flag === "AWAITING_MENTOR" || row.flag === "LAPSED") return true;
  if (row.rescheduledByMentor > 0) return true;
  if (row.status === "NO_SHOW" && row.changedBy === "MENTOR") return true;
  return row.status === "CANCELLED" && row.changedBy !== "MEMBER";
}

const ACTION_WORDS: Record<string, string> = {
  RESCHEDULED: "proposed a new time",
  CONFIRMED: "confirmed",
  CANCELLED: "cancelled",
  COMPLETED: "marked it completed",
  NO_SHOW: "marked a no-show",
};
const SIDE_WORDS: Record<Side, string> = { MEMBER: "Member", MENTOR: "Mentor", ADMIN: "Admin", SYSTEM: "App" };

/** "Mentor proposed a new time → Member confirmed → Mentor marked a no-show". */
export function historyText(history: { action: string; by: Side }[]): string {
  return history.map((entry) => `${SIDE_WORDS[entry.by] ?? "App"} ${ACTION_WORDS[entry.action] ?? entry.action.toLowerCase().replace(/_/g, " ")}`).join(" → ");
}

/** Lines for a mentor's summary card. */
export function mentorLines(mentor: {
  activeDiscussions: number; awaitingReply: number; overdueReplies: number; longestWaitHours: number | null; averageFirstReplyHours: number | null;
  closedByMentor: number; appointmentsAwaitingConfirmation: number; lapsedAppointments: number; rescheduledByMentor: number; noShowsMarked: number;
}, overdueHours = 24): string[] {
  const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
  const lines = [
    `${plural(mentor.activeDiscussions, "active discussion")} · ${mentor.awaitingReply ? `${mentor.awaitingReply} waiting for a reply` : "nobody waiting for a reply"}${mentor.overdueReplies ? ` (${mentor.overdueReplies} over ${overdueHours} hours, longest ${waitText(mentor.longestWaitHours)})` : ""}.`,
    mentor.averageFirstReplyHours === null ? "No first replies to measure yet." : `First replies come after ${waitText(mentor.averageFirstReplyHours)} on average.`,
  ];
  const appointments = [
    mentor.appointmentsAwaitingConfirmation ? `${mentor.appointmentsAwaitingConfirmation} to confirm` : "",
    mentor.lapsedAppointments ? `${mentor.lapsedAppointments} lapsed` : "",
    mentor.rescheduledByMentor ? plural(mentor.rescheduledByMentor, "new time proposed", "new times proposed") : "",
    mentor.noShowsMarked ? plural(mentor.noShowsMarked, "no-show marked", "no-shows marked") : "",
  ].filter(Boolean);
  lines.push(appointments.length ? `Appointments: ${appointments.join(" · ")}.` : "Appointments: nothing to follow up.");
  if (mentor.closedByMentor) lines.push(`Closed ${plural(mentor.closedByMentor, "discussion")} themselves.`);
  return lines;
}
