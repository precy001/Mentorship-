import React, { useCallback, useEffect, useRef, useState } from "react";
import { Share, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Button, Card, Chip, EmptyState, ErrorState, LoadingBlock, Pill, Row, Segmented, StatTile } from "@/src/components/UI";
import { colors, themed } from "@/src/lib/theme";
import { formatDateTime } from "@/src/lib/format";
import { errorMessage, isSessionExpired } from "@/src/lib/feedback";
import { useApp } from "@/src/context/AppContext";
import { AppAlert } from "@/src/lib/alert";
import { apiAdminReport, lgaLabel, MENTEE_PROGRESS_LABELS, type AdminReport, type LgaRef, type MenteeProgress, type ReportPeriod } from "@/src/lib/api";
import { SelectField } from "@/src/components/Forms";
import { reportSummaryText } from "@/src/lib/reports";

// A set of styles read through themed() so the cards follow light/dark mode. Use `panel.card`, not the set itself.
const panel = themed(() => ({ card: { borderRadius: 18, borderColor: colors.panelBorder, backgroundColor: colors.surface } }));
const PERIODS: { label: string; value: `${ReportPeriod}` }[] = [
  { label: "7 days", value: "7" }, { label: "30 days", value: "30" }, { label: "90 days", value: "90" }, { label: "12 months", value: "365" },
];
const PROGRESS_TONE: Record<MenteeProgress, { pill: "green" | "amber" | "red"; bar: string }> = themed(() => ({
  GOOD_PROGRESS: { pill: "green", bar: colors.success },
  SOME_PROGRESS: { pill: "amber", bar: colors.warning },
  NEEDS_SUPPORT: { pill: "red", bar: colors.error },
}));
const MENTORS_FIRST = 8;

/**
 * Admin > Reports, for Admin and Super Admin: mentors' feedback on the mentees they attended, members' ratings of
 * their mentors, and Refer a friend sign-ups, for one period at a time. Read-only. Its own component with its own
 * data, so the admin screen only has to show it.
 */
export function AdminReportsPanel({ disabled, lgaOptions, fixedArea }: {
  disabled?: boolean;
  /** Super Admin: every LGA, or one LGA at a time. */
  lgaOptions?: { label: string; value: string }[];
  /** LGA admin: the server always reports on this LGA. */
  fixedArea?: LgaRef | null;
}) {
  const app = useApp();
  const [period, setPeriod] = useState<ReportPeriod>(30);
  const [followUpOnly, setFollowUpOnly] = useState(false);
  const [areaValue, setAreaValue] = useState("");
  const [report, setReport] = useState<AdminReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [allMentors, setAllMentors] = useState(false);
  const request = useRef(0);

  const load = useCallback(async (days: ReportPeriod, onlyFollowUp: boolean, areaKey = "") => {
    const id = ++request.current;
    setLoading(true);
    try {
      // "Lagos::Ikorodu" = one LGA, "Lagos::" = the whole state, "" = everywhere.
      const [state, lga] = areaKey.split("::");
      const next = await apiAdminReport(days, onlyFollowUp, state ? { state, lga: lga || null } : null);
      if (id !== request.current) return;
      setReport(next);
      setLoadError(null);
    } catch (error) {
      if (id !== request.current) return;
      if (isSessionExpired(error)) {
        AppAlert.alert("Session expired", "Please sign in again to continue.", [{ text: "Sign in", onPress: async () => { await app.logout(); } }]);
      }
      setLoadError(errorMessage(error, "Reports could not be loaded."));
    } finally {
      if (id === request.current) setLoading(false);
    }
  }, [app]);

  useEffect(() => { void load(period, followUpOnly, areaValue); }, [load, period, followUpOnly, areaValue]);

  const share = async () => {
    if (!report) return;
    try { await Share.share({ title: "Mentorship+ report", message: reportSummaryText(report) }); } catch { /* closed */ }
  };

  if (!report) {
    return loadError
      ? <ErrorState title="Reports unavailable" message={loadError} onRetry={() => void load(period, followUpOnly, areaValue)} />
      : <LoadingBlock label="Loading reports…" />;
  }

  const fb = report.menteeFeedback;
  const progressMax = Math.max(1, ...Object.values(fb.byProgress));
  const mentors = allMentors ? report.mentors : report.mentors.slice(0, MENTORS_FIRST);

  return (
    <View style={{ gap: 16, opacity: loading ? 0.6 : 1 }}>
      {lgaOptions ? (
        <SelectField label="LGA" value={areaValue} options={[{ label: "Every LGA and state", value: "" }, ...lgaOptions]} onChange={setAreaValue} disabled={disabled || loading} />
      ) : fixedArea ? <Text style={{ color: colors.muted, fontSize: 12 }}>{lgaLabel(fixedArea, true)} only.</Text> : null}
      <Segmented<`${ReportPeriod}`> value={`${period}`} disabled={disabled || loading} onChange={(value) => setPeriod(Number(value) as ReportPeriod)} options={PERIODS} />
      <Text style={{ color: colors.muted, fontSize: 12 }}>Since {formatDateTime(report.period.since)}{loading ? " · Updating…" : ""}</Text>
      {loadError ? <Text style={{ color: colors.error, fontSize: 12 }}>{loadError}</Text> : null}

      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
        <StatTile label="Sessions completed" value={report.sessions.completed} icon="checkmark-done-outline" hint={`${report.sessions.appointments} appointments · ${report.sessions.discussions} discussions`} />
        <StatTile label="Mentor feedback given" value={fb.total} icon="create-outline" hint={fb.awaiting ? `${fb.awaiting} sessions still waiting` : "None waiting"} />
        <StatTile label="Flagged for follow-up" value={fb.followUp} icon="flag-outline" tone="amber" highlight={fb.followUp > 0} />
        <StatTile label="Average engagement" value={fb.averageEngagement === null ? "—" : `${fb.averageEngagement}/5`} icon="pulse-outline" />
        <StatTile label="Member ratings" value={report.memberRatings.averageApproved === null ? "—" : `${report.memberRatings.averageApproved.toFixed(1)}/5`} icon="star-outline" tone="amber" hint={`${report.memberRatings.approved} approved · ${report.memberRatings.pending} to review`} />
        <StatTile label="Friends referred" value={report.referrals.joined} icon="gift-outline" tone="green" hint={report.referrals.awaitingVerification ? `${report.referrals.awaitingVerification} awaiting email confirmation` : undefined} />
      </View>

      {/* ------------------------------------------------ mentor feedback on mentees */}
      <Card style={{ ...panel.card, gap: 12 }}>
        <Text accessibilityRole="header" style={{ color: colors.ink, fontSize: 16, fontWeight: "800" }}>Mentor feedback on mentees</Text>
        <Text style={{ color: colors.muted, fontSize: 12, lineHeight: 16 }}>Written by mentors after each completed session. Mentees don’t see it.</Text>
        {(Object.keys(MENTEE_PROGRESS_LABELS) as MenteeProgress[]).map((key) => (
          <View key={key} accessible accessibilityLabel={`${MENTEE_PROGRESS_LABELS[key]}: ${fb.byProgress[key]}`} style={{ gap: 4 }}>
            <Row style={{ justifyContent: "space-between" }}>
              <Text style={{ color: colors.ink, fontSize: 14 }}>{MENTEE_PROGRESS_LABELS[key]}</Text>
              <Text style={{ color: colors.ink, fontSize: 14, fontWeight: "800" }}>{fb.byProgress[key]}</Text>
            </Row>
            <View style={{ height: 8, borderRadius: 4, backgroundColor: colors.surfaceSecondary, overflow: "hidden" }}>
              <View style={{ width: `${(fb.byProgress[key] / progressMax) * 100}%`, height: 8, borderRadius: 4, backgroundColor: PROGRESS_TONE[key].bar }} />
            </View>
          </View>
        ))}
        <Row style={{ gap: 8, flexWrap: "wrap" }}>
          <Chip label="All feedback" selected={!followUpOnly} accessibilityRole="tab" disabled={disabled} onPress={() => setFollowUpOnly(false)} />
          <Chip label="Follow-up only" icon="flag-outline" count={fb.followUp || undefined} selected={followUpOnly} accessibilityRole="tab" disabled={disabled} onPress={() => setFollowUpOnly(true)} />
        </Row>
      </Card>

      {fb.recent.length ? fb.recent.map((item) => {
        const open = !!expanded[item.id];
        return (
          <Card key={item.id} style={{ ...panel.card, gap: 8, ...(item.followUp ? { borderColor: colors.warningBorder } : null) }}>
            <Row style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={{ color: colors.ink, fontWeight: "800" }}>{item.member}</Text>
                <Text style={{ color: colors.muted, fontSize: 12, lineHeight: 16 }}>By {item.mentor} · {item.session.title} · {formatDateTime(item.createdAt)}</Text>
              </View>
              <Pill label={MENTEE_PROGRESS_LABELS[item.progress]} tone={PROGRESS_TONE[item.progress].pill} />
            </Row>
            <Row style={{ gap: 8 }}>
              <View accessible accessibilityLabel={`Engagement ${item.engagement} of 5`} style={{ flexDirection: "row", gap: 2 }}>
                {[1, 2, 3, 4, 5].map((n) => <Ionicons key={n} name={n <= item.engagement ? "star" : "star-outline"} size={14} color={n <= item.engagement ? colors.warning : colors.mutedLight} />)}
              </View>
              <Text style={{ color: colors.muted, fontSize: 12 }}>engagement</Text>
              {item.followUp ? <Pill label="Follow up" tone="amber" /> : null}
            </Row>
            <Text selectable numberOfLines={open ? undefined : 4} style={{ color: colors.ink, lineHeight: 20 }}>{item.notes}</Text>
            {item.notes.length > 180 ? <Button title={open ? "Show less" : "Read all"} variant="ghost" size="sm" onPress={() => setExpanded((c) => ({ ...c, [item.id]: !c[item.id] }))} /> : null}
          </Card>
        );
      }) : <EmptyState icon="create-outline" title={followUpOnly ? "Nothing flagged for follow-up" : "No mentor feedback yet"} message={followUpOnly ? "Feedback that a mentor flags for follow-up appears here." : "Mentors give feedback from their workspace after each completed session."} />}
      {fb.recent.length >= 30 ? <Text style={{ color: colors.muted, fontSize: 12, textAlign: "center" }}>Showing the 30 most recent.</Text> : null}

      {/* ------------------------------------------------ mentors */}
      <Card style={{ ...panel.card, gap: 12 }}>
        <Text accessibilityRole="header" style={{ color: colors.ink, fontSize: 16, fontWeight: "800" }}>Mentors</Text>
        <Text style={{ color: colors.muted, fontSize: 12, lineHeight: 16 }}>
          Members’ ratings of their mentors in this period: {report.memberRatings.approved} approved, {report.memberRatings.pending} awaiting review, {report.memberRatings.rejected} rejected. Only approved ratings count towards averages.
        </Text>
        {report.mentors.length ? mentors.map((mentor, index) => (
          <View key={mentor.id} style={{ gap: 4, paddingTop: index ? 12 : 0, borderTopWidth: index ? 1 : 0, borderTopColor: colors.divider }}>
            <Row style={{ justifyContent: "space-between" }}>
              <Text style={{ color: colors.ink, fontWeight: "800", flex: 1 }} numberOfLines={1}>{mentor.name}</Text>
              <Text style={{ color: colors.ink, fontWeight: "800" }}>{mentor.overallRating === null ? "No rating" : `★ ${mentor.overallRating.toFixed(1)}`}</Text>
            </Row>
            <Text style={{ color: colors.muted, fontSize: 12, lineHeight: 16 }}>
              {mentor.sessionsCompleted} sessions · {mentor.feedbackGiven} feedback given · {mentor.ratingsInPeriod} new {mentor.ratingsInPeriod === 1 ? "rating" : "ratings"}{mentor.averageInPeriod !== null ? ` (avg ${mentor.averageInPeriod.toFixed(1)})` : ""}
              {mentor.ratingsAwaitingReview ? ` · ${mentor.ratingsAwaitingReview} to review` : ""} · {mentor.overallRatingCount} approved overall
            </Text>
          </View>
        )) : <Text style={{ color: colors.muted }}>No mentors yet.</Text>}
        {report.mentors.length > MENTORS_FIRST ? <Button title={allMentors ? "Show fewer" : `Show all ${report.mentors.length}`} variant="ghost" size="sm" onPress={() => setAllMentors((v) => !v)} /> : null}
      </Card>

      {/* ------------------------------------------------ what members wrote */}
      <Card style={{ ...panel.card, gap: 12 }}>
        <Text accessibilityRole="header" style={{ color: colors.ink, fontSize: 16, fontWeight: "800" }}>What members said about their mentors</Text>
        <Text style={{ color: colors.muted, fontSize: 12, lineHeight: 16 }}>Written feedback left with a rating. Ratings still to review are approved or rejected under Mentoring.</Text>
        {report.memberRatings.recent.length ? report.memberRatings.recent.map((item, index) => (
          <View key={item.id} style={{ gap: 4, paddingTop: index ? 12 : 0, borderTopWidth: index ? 1 : 0, borderTopColor: colors.divider }}>
            <Row style={{ justifyContent: "space-between" }}>
              <Text style={{ color: colors.ink, fontWeight: "800", flex: 1 }} numberOfLines={1}>{item.score}/5 for {item.mentor}</Text>
              {item.status === "PENDING" ? <Pill label="To review" tone="amber" /> : null}
            </Row>
            <Text style={{ color: colors.muted, fontSize: 12 }}>From {item.member} · {item.session} · {formatDateTime(item.createdAt)}</Text>
            <Text selectable style={{ color: colors.ink, lineHeight: 20 }}>{item.feedback}</Text>
          </View>
        )) : <Text style={{ color: colors.muted }}>No written feedback from members in this period.</Text>}
      </Card>

      {/* ------------------------------------------------ referrals */}
      <Card style={{ ...panel.card, gap: 12 }}>
        <Text accessibilityRole="header" style={{ color: colors.ink, fontSize: 16, fontWeight: "800" }}>Refer a friend</Text>
        <Text style={{ color: colors.muted, fontSize: 12, lineHeight: 16 }}>
          {report.referrals.joined} joined with a referral code in this period{report.referrals.awaitingVerification ? `, ${report.referrals.awaitingVerification} more still to confirm their email` : ""}.
        </Text>
        {report.referrals.topReferrers.map((person, index) => (
          <Row key={`${person.email}-${index}`} style={{ justifyContent: "space-between" }}>
            <Text style={{ color: colors.ink, flex: 1 }} numberOfLines={1}>{index + 1}. {person.name}</Text>
            <Text style={{ color: colors.ink, fontWeight: "800" }}>{person.joined}</Text>
          </Row>
        ))}
      </Card>

      <Button title="Share this summary" icon="share-outline" variant="secondary" disabled={disabled} onPress={() => void share()} />
      <Button title="Refresh reports" icon="refresh" variant="ghost" loading={loading} disabled={disabled} onPress={() => void load(period, followUpOnly, areaValue)} />
    </View>
  );
}
