import React, { useCallback, useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Button, ButtonRow, Card, Chip, EmptyState, Field, LoadingBlock, Pill, SectionHeader } from "@/src/components/UI";
import { colors } from "@/src/lib/theme";
import { AppAlert } from "@/src/lib/alert";
import { errorMessage } from "@/src/lib/feedback";
import { formatDateTime } from "@/src/lib/format";
import { apiCreateMenteeFeedback, apiPendingMenteeFeedback, MENTEE_PROGRESS_LABELS, type FeedbackSession, type MenteeProgress } from "@/src/lib/api";

const ENGAGEMENT_LABELS = ["", "Not engaged", "A little engaged", "Engaged", "Very engaged", "Fully engaged"];
const PROGRESS_OPTIONS = Object.keys(MENTEE_PROGRESS_LABELS) as MenteeProgress[];
const SHOW_FIRST = 5;

type Draft = { engagement: number; progress: MenteeProgress | null; notes: string; followUp: boolean };
type Errors = { engagement?: string; progress?: string; notes?: string };
const EMPTY: Draft = { engagement: 0, progress: null, notes: "", followUp: false };

/**
 * Mentor workspace: feedback on each mentee the mentor attended. Every completed appointment or discussion of
 * theirs waits here until they send feedback. Administrators read it in Reports; mentees don't see it.
 * `reloadSignal` changes whenever the workspace refreshes, so newly completed sessions appear straight away.
 */
export function MenteeFeedbackPanel({ reloadSignal }: { reloadSignal: number }) {
  const [sessions, setSessions] = useState<FeedbackSession[] | null>(null);
  const [loadError, setLoadError] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  const [showAll, setShowAll] = useState(false);

  const load = useCallback(async () => {
    try {
      setSessions(await apiPendingMenteeFeedback());
      setLoadError("");
    } catch (error) {
      setLoadError(errorMessage(error, "Sessions waiting for feedback could not be loaded."));
    }
  }, []);

  useEffect(() => { void load(); }, [load, reloadSignal]);

  const open = (session: FeedbackSession) => {
    setOpenId(openId === session.id ? null : session.id);
    setDraft(EMPTY);
    setErrors({});
  };

  const submit = async (session: FeedbackSession) => {
    const next: Errors = {
      engagement: draft.engagement ? undefined : "Choose how engaged they were.",
      progress: draft.progress ? undefined : "Choose how they’re progressing.",
      notes: draft.notes.trim().length >= 10 ? undefined : "Write at least a sentence (10 characters or more).",
    };
    setErrors(next);
    if (next.engagement || next.progress || next.notes || !draft.progress) return;
    setBusy(true);
    try {
      await apiCreateMenteeFeedback({
        ...(session.kind === "appointment" ? { appointmentId: session.id } : { discussionId: session.id }),
        engagement: draft.engagement,
        progress: draft.progress,
        notes: draft.notes.trim(),
        followUp: draft.followUp,
      });
      setSessions((current) => (current ?? []).filter((item) => item.id !== session.id));
      setOpenId(null);
      setDraft(EMPTY);
      AppAlert.alert("Feedback sent", draft.followUp ? "Thank you. It’s flagged for follow-up, and administrators can see it in Reports." : "Thank you. Administrators can see it in Reports.");
    } catch (error) {
      const message = errorMessage(error);
      // Already sent (for example from another phone): drop it from the list.
      if (/already been sent/i.test(message)) {
        setSessions((current) => (current ?? []).filter((item) => item.id !== session.id));
        setOpenId(null);
      }
      AppAlert.alert("Feedback not sent", message);
    } finally {
      setBusy(false);
    }
  };

  const list = sessions ?? [];
  const shown = showAll ? list : list.slice(0, SHOW_FIRST);

  return (
    <>
      <SectionHeader
        title="Mentee feedback"
        subtitle="After each completed session, tell administrators how your mentee is getting on. Mentees don’t see this."
        right={list.length ? <Pill label={`${list.length} to give`} tone="amber" /> : undefined}
      />
      {sessions === null && !loadError ? <LoadingBlock label="Loading sessions…" /> : null}
      {loadError && sessions === null ? (
        <Card style={{ gap: 12 }}>
          <Text style={{ color: colors.muted, lineHeight: 20 }}>{loadError}</Text>
          <Button title="Try again" variant="secondary" size="sm" icon="refresh" onPress={() => void load()} />
        </Card>
      ) : null}
      {sessions !== null && !list.length ? (
        <EmptyState icon="checkmark-done-outline" title="No feedback due" message="When you complete an appointment or a discussion, it appears here so you can give feedback on the mentee." />
      ) : null}

      {shown.map((session) => {
        const isOpen = openId === session.id;
        const name = session.member.displayName?.trim() || "Member";
        const first = name.split(/\s+/)[0];
        return (
          <Card key={`${session.kind}-${session.id}`} style={{ gap: 12 }}>
            <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 12 }}>
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={{ color: colors.ink, fontWeight: "800", fontSize: 16 }}>{name}</Text>
                <Text style={{ color: colors.muted, fontSize: 14, lineHeight: 20 }}>
                  {session.kind === "appointment" ? `Appointment${session.topic ? ` · ${session.topic}` : ""}` : `${session.title}${session.topic ? ` · ${session.topic}` : ""}`}
                </Text>
                <Text style={{ color: colors.muted, fontSize: 12 }}>Completed {formatDateTime(session.endedAt)}</Text>
              </View>
              <Pill label={session.kind === "appointment" ? "Appointment" : "Discussion"} tone="blue" />
            </View>

            {!isOpen ? <Button title="Give feedback" icon="create-outline" size="sm" variant="secondary" disabled={busy} onPress={() => open(session)} /> : (
              <View style={{ gap: 12 }}>
                <View style={{ gap: 8 }}>
                  <Text style={{ color: colors.ink, fontWeight: "700" }}>How engaged was {first}?</Text>
                  <View accessibilityRole="radiogroup" style={{ flexDirection: "row", gap: 4 }}>
                    {[1, 2, 3, 4, 5].map((value) => {
                      const on = draft.engagement >= value;
                      return (
                        <Pressable
                          key={value}
                          accessibilityRole="radio"
                          accessibilityLabel={`${value} of 5, ${ENGAGEMENT_LABELS[value]}`}
                          accessibilityState={{ selected: draft.engagement === value, checked: draft.engagement === value, disabled: busy }}
                          disabled={busy}
                          hitSlop={4}
                          onPress={() => { setDraft((d) => ({ ...d, engagement: value })); setErrors((e) => ({ ...e, engagement: undefined })); }}
                          style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}
                        >
                          <Ionicons name={on ? "star" : "star-outline"} size={28} color={on ? colors.warning : colors.mutedLight} />
                        </Pressable>
                      );
                    })}
                  </View>
                  <Text style={{ color: errors.engagement ? colors.error : colors.muted, fontSize: 12 }}>{errors.engagement || (draft.engagement ? ENGAGEMENT_LABELS[draft.engagement] : "Tap a star: 1 is not engaged, 5 is fully engaged.")}</Text>
                </View>

                <View style={{ gap: 8 }}>
                  <Text style={{ color: colors.ink, fontWeight: "700" }}>How are they progressing?</Text>
                  <View accessibilityRole="radiogroup" style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                    {PROGRESS_OPTIONS.map((value) => (
                      <Chip
                        key={value}
                        label={MENTEE_PROGRESS_LABELS[value]}
                        selected={draft.progress === value}
                        accessibilityRole="radio"
                        disabled={busy}
                        onPress={() => { setDraft((d) => ({ ...d, progress: value })); setErrors((e) => ({ ...e, progress: undefined })); }}
                      />
                    ))}
                  </View>
                  {errors.progress ? <Text style={{ color: colors.error, fontSize: 12 }}>{errors.progress}</Text> : null}
                </View>

                <Field
                  label="Notes"
                  value={draft.notes}
                  onChangeText={(value) => { setDraft((d) => ({ ...d, notes: value })); if (errors.notes) setErrors((e) => ({ ...e, notes: undefined })); }}
                  placeholder="What you covered, how they’re doing and any next steps"
                  multiline
                  maxLength={2000}
                  required
                  error={errors.notes}
                  editable={!busy}
                />

                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: draft.followUp, disabled: busy }}
                  disabled={busy}
                  onPress={() => setDraft((d) => ({ ...d, followUp: !d.followUp }))}
                  style={{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 48 }}
                >
                  <View style={{ width: 24, height: 24, borderRadius: 7, backgroundColor: draft.followUp ? colors.primary : colors.surface, borderWidth: 1.5, borderColor: draft.followUp ? colors.primary : colors.radioBorder, alignItems: "center", justifyContent: "center" }}>
                    {draft.followUp ? <Ionicons name="checkmark" size={16} color={colors.white} /> : null}
                  </View>
                  <Text style={{ color: colors.ink, flex: 1, fontSize: 14, lineHeight: 20 }}>Flag for follow-up: an administrator should check in with this mentee.</Text>
                </Pressable>

                <ButtonRow>
                  <Button grow title="Send feedback" icon="send-outline" loading={busy} onPress={() => void submit(session)} />
                  <Button grow title="Cancel" variant="secondary" disabled={busy} onPress={() => setOpenId(null)} />
                </ButtonRow>
              </View>
            )}
          </Card>
        );
      })}
      {list.length > SHOW_FIRST ? (
        <Button title={showAll ? "Show fewer" : `Show all ${list.length}`} variant="ghost" size="sm" onPress={() => setShowAll((value) => !value)} />
      ) : null}
    </>
  );
}
