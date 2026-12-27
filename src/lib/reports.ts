/**
 * Admin Reports helpers. Kept free of React Native so they can be unit tested; the types are shared with api.ts.
 */
import type { AdminReport, MenteeProgress } from "./api";

export const PROGRESS_LABELS: Record<MenteeProgress, string> = { GOOD_PROGRESS: "Good progress", SOME_PROGRESS: "Some progress", NEEDS_SUPPORT: "Needs support" };

const periodLabel = (days: number) => (days === 365 ? "the last 12 months" : `the last ${days} days`);

/** A plain-text summary an administrator can send on (WhatsApp, email) from the share sheet. No mentor notes. */
export function reportSummaryText(report: AdminReport): string {
  const fb = report.menteeFeedback;
  const ratings = report.memberRatings;
  const lines = [
    `Mentorship+ report: ${periodLabel(report.period.days)}${report.area ? (report.area.lga ? ` · ${report.area.lga} LGA, ${report.area.state}` : ` · ${report.area.state} State`) : " · every LGA"}`,
    "",
    `Sessions completed: ${report.sessions.completed} (${report.sessions.appointments} appointments, ${report.sessions.discussions} discussions)`,
    `Mentor feedback on mentees: ${fb.total} given, ${fb.awaiting} still waiting`,
    `  ${PROGRESS_LABELS.GOOD_PROGRESS}: ${fb.byProgress.GOOD_PROGRESS} · ${PROGRESS_LABELS.SOME_PROGRESS}: ${fb.byProgress.SOME_PROGRESS} · ${PROGRESS_LABELS.NEEDS_SUPPORT}: ${fb.byProgress.NEEDS_SUPPORT}`,
    `  Flagged for follow-up: ${fb.followUp}`,
    `  Average engagement: ${fb.averageEngagement === null ? "no feedback yet" : `${fb.averageEngagement}/5`}`,
    `Member ratings of mentors: ${ratings.total} (${ratings.approved} approved, ${ratings.pending} awaiting review)${ratings.averageApproved === null ? "" : `, average ${ratings.averageApproved.toFixed(1)}/5`}`,
    `Friends who joined through Refer a friend: ${report.referrals.joined}`,
  ];
  const active = report.mentors.filter((m) => m.sessionsCompleted || m.ratingsInPeriod || m.feedbackGiven);
  if (active.length) {
    lines.push("", "Mentors:");
    for (const m of active.slice(0, 15)) {
      lines.push(`- ${m.name}: ${m.sessionsCompleted} sessions, ${m.feedbackGiven} feedback given, ${m.ratingsInPeriod} new ratings${m.averageInPeriod === null ? "" : ` (avg ${m.averageInPeriod.toFixed(1)})`}`);
    }
  }
  return lines.join("\n");
}
