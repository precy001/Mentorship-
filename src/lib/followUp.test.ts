import { test } from "node:test";
import assert from "node:assert/strict";
import { appointmentLine, appointmentNeedsAttention, historyText, mentorLines, replyLine, sideName, waitText } from "./followUp.ts";

test("waiting times read naturally", () => {
  assert.equal(waitText(0.4), "under an hour");
  assert.equal(waitText(1), "1 hour");
  assert.equal(waitText(5.9), "5 hours");
  assert.equal(waitText(24), "1 day");
  assert.equal(waitText(49), "2 days");
  assert.equal(waitText(null), "a while");
});

test("who did it", () => {
  assert.equal(sideName("MEMBER"), "the member");
  assert.equal(sideName("MENTOR"), "the mentor");
  assert.equal(sideName("ADMIN"), "an admin");
  assert.equal(sideName("SYSTEM"), "the app");
});

const row = { status: "ASSIGNED", waitingHours: 48, overdue: true, seenByMentor: false, mentorLastAt: null, closedBy: null, mentor: { displayName: "Grace Okafor" } } as const;

test("discussion lines say who is waiting, how long, and whether the mentor opened it", () => {
  assert.deepEqual(replyLine({ ...row, replyState: "NO_REPLY_YET" }), { pill: "No reply yet", tone: "red", detail: "Grace hasn’t replied since getting it 2 days ago · not opened yet." });
  assert.deepEqual(replyLine({ ...row, replyState: "MEMBER_WAITING", waitingHours: 3, overdue: false, seenByMentor: true }), { pill: "Member waiting", tone: "amber", detail: "The member has waited 3 hours for a reply · the mentor has opened it." });
  const now = Date.parse("2026-12-30T12:00:00Z");
  assert.equal(replyLine({ ...row, replyState: "MENTOR_REPLIED", mentorLastAt: "2026-12-30T09:00:00Z" }, now).detail, "The mentor replied 3 hours ago · waiting for the member.");
  assert.deepEqual(replyLine({ ...row, replyState: "CLOSED", status: "COMPLETED", closedBy: "MENTOR" }), { pill: "Completed", tone: "amber", detail: "Completed by the mentor." });
  assert.equal(replyLine({ ...row, replyState: "CLOSED", status: "CANCELLED", closedBy: "MEMBER" }).tone, "blue");
});

const appt = { status: "REQUESTED", flag: null, waitingHours: null, overdue: false, changedBy: null, rescheduledByMentor: 0 } as const;

test("appointment lines say what is pending and who changed it", () => {
  assert.deepEqual(appointmentLine({ ...appt, flag: "AWAITING_MENTOR", waitingHours: 30, overdue: true }), { pill: "Not confirmed", tone: "red", detail: "Waiting 1 day for the mentor to confirm." });
  assert.equal(appointmentLine({ ...appt, flag: "LAPSED" }).detail, "The time passed and the mentor never confirmed it.");
  assert.equal(appointmentLine({ ...appt, status: "NO_SHOW", changedBy: "MENTOR", rescheduledByMentor: 2 }).detail, "Marked as a no-show by the mentor. The mentor proposed a new time 2 times.");
  assert.equal(appointmentLine({ ...appt, status: "CANCELLED", changedBy: "MEMBER" }).detail, "Cancelled by the member.");
  assert.equal(appointmentLine({ ...appt, status: "CANCELLED", changedBy: "SYSTEM" }).detail, "Cancelled automatically (an account was deleted).");
});

test("appointments that need an admin's attention", () => {
  assert.equal(appointmentNeedsAttention({ ...appt, flag: "AWAITING_MENTOR" }), true);
  assert.equal(appointmentNeedsAttention({ ...appt, flag: "LAPSED" }), true);
  assert.equal(appointmentNeedsAttention({ ...appt, status: "CONFIRMED", rescheduledByMentor: 1 }), true);
  assert.equal(appointmentNeedsAttention({ ...appt, status: "NO_SHOW", changedBy: "MENTOR" }), true);
  assert.equal(appointmentNeedsAttention({ ...appt, status: "CANCELLED", changedBy: "MEMBER" }), false);
  assert.equal(appointmentNeedsAttention({ ...appt, status: "COMPLETED", changedBy: "MENTOR" }), false);
});

test("history reads in order", () => {
  assert.equal(historyText([{ action: "RESCHEDULED", by: "MENTOR" }, { action: "CONFIRMED", by: "MEMBER" }, { action: "NO_SHOW", by: "MENTOR" }]), "Mentor proposed a new time → Member confirmed → Mentor marked a no-show");
});

test("mentor summary", () => {
  assert.deepEqual(
    mentorLines({ activeDiscussions: 2, awaitingReply: 2, overdueReplies: 1, longestWaitHours: 48, averageFirstReplyHours: 2, closedByMentor: 1, appointmentsAwaitingConfirmation: 1, lapsedAppointments: 1, rescheduledByMentor: 1, noShowsMarked: 1 }),
    [
      "2 active discussions · 2 waiting for a reply (1 over 24 hours, longest 2 days).",
      "First replies come after 2 hours on average.",
      "Appointments: 1 to confirm · 1 lapsed · 1 new time proposed · 1 no-show marked.",
      "Closed 1 discussion themselves.",
    ],
  );
  assert.equal(mentorLines({ activeDiscussions: 0, awaitingReply: 0, overdueReplies: 0, longestWaitHours: null, averageFirstReplyHours: null, closedByMentor: 0, appointmentsAwaitingConfirmation: 0, lapsedAppointments: 0, rescheduledByMentor: 0, noShowsMarked: 0 })[0], "0 active discussions · nobody waiting for a reply.");
});
