import React, { useState } from "react";
import { Text, View } from "react-native";
import { Button, Card, Chip, EmptyState, ErrorState, LoadingBlock, Pill, Row, Segmented, StatTile } from "@/src/components/UI";
import { TappableAvatar } from "@/src/components/PersonViewer";
import { colors, themed } from "@/src/lib/theme";
import { formatDateTime, formatShortDate } from "@/src/lib/format";
import { appointmentLine, appointmentNeedsAttention, historyText, mentorLines, replyLine, waitText } from "@/src/lib/followUp";
import type { FollowUpPerson, MentorActivity } from "@/src/lib/api";

// Read through themed() so the cards follow light/dark mode. Use `panel.card`, not the set itself.
const panel = themed(() => ({ card: { borderRadius: 18, borderColor: colors.panelBorder, backgroundColor: colors.surface } }));
const FIRST = 6;
type View3 = "discussions" | "appointments" | "mentors";

const AVAILABILITY: Record<string, { label: string; tone: "green" | "amber" | "red" | "blue" }> = {
  AVAILABLE: { label: "Available", tone: "green" },
  BUSY: { label: "Busy", tone: "amber" },
  OFFLINE: { label: "Offline", tone: "blue" },
  ON_LEAVE: { label: "On leave", tone: "blue" },
  SUSPENDED: { label: "Suspended", tone: "red" },
};

/** Two people side by side: "Member Ada → Mentor Grace", each photo tap-to-view. */
function Pair({ member, mentor }: { member: FollowUpPerson | null; mentor: FollowUpPerson | null }) {
  const one = (person: FollowUpPerson | null, role: string) => (
    <Row style={{ gap: 8, alignItems: "center", flexShrink: 1 }}>
      <TappableAvatar name={person?.displayName || role} uri={person?.avatarUrl} size={32} caption={role} />
      <View style={{ flexShrink: 1 }}>
        <Text style={{ color: colors.muted, fontSize: 12, lineHeight: 16 }}>{role}</Text>
        <Text style={{ color: colors.ink, fontSize: 14, lineHeight: 20, fontWeight: "700" }} numberOfLines={1}>{person?.displayName || (person ? "Unnamed" : "Not assigned")}</Text>
      </View>
    </Row>
  );
  return (
    <Row style={{ gap: 12, alignItems: "center", flexWrap: "wrap" }}>
      {one(member, "Member")}
      <Text style={{ color: colors.muted }}>→</Text>
      {one(mentor, "Mentor")}
    </Row>
  );
}

/**
 * Admin > Mentoring > Mentor follow-up: for accountability, whether mentors answer the members they were given,
 * and what mentors did with appointments (confirmed, proposed new times, marked no-shows, let requests lapse).
 * Built from message times and the audit trail; what people wrote is never shown here.
 */
export function MentorFollowUpPanel({ activity, loading, error, onRetry, areaText }: {
  activity: MentorActivity | null;
  loading?: boolean;
  error?: string | null;
  onRetry: () => void;
  /** "Ikorodu LGA, Lagos" for an LGA admin; nothing for the Super Admin (every LGA). */
  areaText?: string | null;
}) {
  const [view, setView] = useState<View3>("discussions");
  const [all, setAll] = useState(false);
  const [expanded, setExpanded] = useState(false);

  if (!activity) {
    return error ? <ErrorState title="Mentor follow-up unavailable" message={error} onRetry={onRetry} /> : <LoadingBlock label="Loading mentor follow-up…" />;
  }
  const { summary, thresholds } = activity;
  const now = new Date(activity.generatedAt).getTime() || Date.now();

  const waiting = activity.discussions.filter((row) => row.replyState === "NO_REPLY_YET" || row.replyState === "MEMBER_WAITING");
  const discussions = all ? activity.discussions : waiting;
  const flagged = activity.appointments.filter(appointmentNeedsAttention);
  const appointments = all ? activity.appointments : flagged;
  const list = view === "discussions" ? discussions : view === "appointments" ? appointments : activity.mentors;
  const shown = expanded ? list : list.slice(0, FIRST);

  const switchView = (next: View3) => { setView(next); setExpanded(false); };

  return (
    <View style={{ gap: 16, opacity: loading ? 0.6 : 1 }}>
      <Text style={{ color: colors.muted, fontSize: 12, lineHeight: 16 }}>
        {areaText ? `${areaText} only. ` : ""}Based on when messages were sent and opened, and on who changed each appointment. What people wrote isn’t shown here. Closed discussions and past appointments: last {thresholds.lookbackDays} days.
      </Text>

      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
        <StatTile label="Members waiting for a reply" value={summary.awaitingReply} icon="hourglass-outline" tone={summary.overdueReplies ? "red" : "amber"} highlight={summary.overdueReplies > 0} hint={summary.overdueReplies ? `${summary.overdueReplies} over ${thresholds.replyOverdueHours} hours` : "None over a day"} onPress={() => { switchView("discussions"); setAll(false); }} />
        <StatTile label="Not opened by the mentor" value={summary.unseenByMentor} icon="eye-off-outline" tone="amber" highlight={summary.unseenByMentor > 0} onPress={() => { switchView("discussions"); setAll(false); }} />
        <StatTile label="Requests not confirmed" value={summary.appointmentsAwaitingMentor} icon="calendar-clear-outline" tone="amber" highlight={summary.appointmentsAwaitingMentor > 0} hint={summary.lapsedAppointments ? `${summary.lapsedAppointments} lapsed` : undefined} onPress={() => { switchView("appointments"); setAll(false); }} />
        <StatTile label="Changed by mentors" value={summary.changedByMentors} icon="swap-horizontal-outline" tone="neutral" hint="New times, no-shows, closed" onPress={() => { switchView("appointments"); setAll(false); }} />
      </View>

      <Segmented<View3>
        value={view}
        onChange={switchView}
        options={[
          { label: "Discussions", value: "discussions" },
          { label: "Appointments", value: "appointments" },
          { label: "Mentors", value: "mentors" },
        ]}
      />

      {view !== "mentors" ? (
        <Row style={{ gap: 8, flexWrap: "wrap" }}>
          <Chip label={view === "discussions" ? "Waiting for the mentor" : "Needs attention"} selected={!all} accessibilityRole="tab" onPress={() => { setAll(false); setExpanded(false); }} />
          <Chip label="All" selected={all} accessibilityRole="tab" onPress={() => { setAll(true); setExpanded(false); }} />
        </Row>
      ) : null}

      {view === "discussions" ? (
        discussions.length ? discussions.slice(0, expanded ? undefined : FIRST).map((row) => {
          const line = replyLine(row, now);
          return (
            <Card key={row.id} style={{ ...panel.card, gap: 12, ...(row.overdue ? { borderColor: colors.errorSoftBorder } : null) }}>
              <Row style={{ justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={{ color: colors.ink, fontWeight: "800", fontSize: 16 }} numberOfLines={2}>{row.title}</Text>
                  <Text style={{ color: colors.muted, fontSize: 12, lineHeight: 16 }}>{row.topic.name} · started {formatShortDate(row.createdAt)}</Text>
                </View>
                <Pill label={line.pill} tone={line.tone} />
              </Row>
              <Pair member={row.member} mentor={row.mentor} />
              <Text style={{ color: line.tone === "red" ? colors.error : colors.ink, fontSize: 14, lineHeight: 20 }}>{line.detail}</Text>
              <Text style={{ color: colors.muted, fontSize: 12, lineHeight: 16 }}>
                {row.memberMessages} from the member · {row.mentorMessages} from the mentor
                {row.firstReplyHours !== null ? ` · first reply after ${waitText(row.firstReplyHours)}` : ""}
                {row.closedAt ? ` · closed ${formatDateTime(row.closedAt)}` : ""}
              </Text>
            </Card>
          );
        }) : <EmptyState icon="checkmark-done-outline" title={all ? "No discussions yet" : "Nobody is waiting for a mentor"} message={all ? "Discussions appear here once members start them." : "Every member with a mentor has had a reply to their latest message."} />
      ) : null}

      {view === "appointments" ? (
        appointments.length ? appointments.slice(0, expanded ? undefined : FIRST).map((row) => {
          const line = appointmentLine(row);
          return (
            <Card key={row.id} style={{ ...panel.card, gap: 12, ...(line.tone === "red" ? { borderColor: colors.errorSoftBorder } : null) }}>
              <Row style={{ justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={{ color: colors.ink, fontWeight: "800", fontSize: 16 }}>{row.topic?.name || "Mentoring session"}</Text>
                  <Text style={{ color: colors.muted, fontSize: 12, lineHeight: 16 }}>{formatDateTime(row.startsAt)} · requested {formatShortDate(row.createdAt)}</Text>
                </View>
                <Pill label={line.pill} tone={line.tone} />
              </Row>
              <Pair member={row.member} mentor={row.mentor} />
              {line.detail ? <Text style={{ color: line.tone === "red" ? colors.error : colors.ink, fontSize: 14, lineHeight: 20 }}>{line.detail}</Text> : null}
              {row.history.length ? <Text style={{ color: colors.muted, fontSize: 12, lineHeight: 16 }}>{historyText(row.history)}</Text> : null}
            </Card>
          );
        }) : <EmptyState icon="checkmark-done-outline" title={all ? "No appointments yet" : "No appointments need attention"} message={all ? "Appointments appear here once members book them." : "No unanswered or lapsed requests, and no new times or no-shows from mentors."} />
      ) : null}

      {view === "mentors" ? (
        activity.mentors.length ? (expanded ? activity.mentors : activity.mentors.slice(0, FIRST)).map((mentor) => {
          const availability = AVAILABILITY[mentor.availability] ?? { label: mentor.availability, tone: "blue" as const };
          return (
            <Card key={mentor.id} style={{ ...panel.card, gap: 8, ...(mentor.overdueReplies ? { borderColor: colors.errorSoftBorder } : null) }}>
              <Row style={{ gap: 12, alignItems: "center" }}>
                <TappableAvatar name={mentor.displayName || "Mentor"} uri={mentor.avatarUrl} size={44} caption="Mentor" />
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={{ color: colors.ink, fontWeight: "800", fontSize: 16 }} numberOfLines={1}>{mentor.displayName || "Unnamed mentor"}</Text>
                  {mentor.area ? <Text style={{ color: colors.muted, fontSize: 12 }}>{mentor.area.lga} LGA</Text> : null}
                </View>
                <Pill label={availability.label} tone={availability.tone} />
              </Row>
              {mentorLines(mentor, thresholds.replyOverdueHours).map((text, index) => (
                <Text key={index} style={{ color: index === 0 && mentor.overdueReplies ? colors.error : colors.ink, fontSize: 14, lineHeight: 20 }}>{text}</Text>
              ))}
            </Card>
          );
        }) : <EmptyState icon="people-outline" title="No mentors yet" message="Active mentors appear here once they have joined." />
      ) : null}

      {list.length > FIRST ? <Button title={expanded ? "Show fewer" : `Show all ${list.length}`} variant="ghost" size="sm" onPress={() => setExpanded((value) => !value)} /> : null}
      {shown.length ? <Text style={{ color: colors.muted, fontSize: 12, textAlign: "center" }}>Updated {formatDateTime(activity.generatedAt)} · pull down to refresh.</Text> : null}
    </View>
  );
}
