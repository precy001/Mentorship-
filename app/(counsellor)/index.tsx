import React, { useCallback, useRef, useState } from "react";
import type { ScrollView } from "react-native";
import { Pressable, Text, View } from "react-native";
import { AppAlert } from "@/src/lib/alert";
import { router, useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { Screen, Card, Button, ButtonRow, Pill, Avatar, SectionHeader, StatTile, Segmented, PressableCard, EmptyState, LoadingBlock, UnreadBadge, ListGroup, ListRow, scrollToView } from "@/src/components/UI";
import { TappableAvatar } from "@/src/components/PersonViewer";
import { colors } from "@/src/lib/theme";
import { appointmentTone, availabilityTone, discussionIsClosed, discussionTone, formatDateTime, humanize, pluralize } from "@/src/lib/format";
import { useApp } from "@/src/context/AppContext";
import { RescheduleForm } from "@/src/components/RescheduleForm";
import { NewsCard } from "@/src/components/NewsCard";
import { MenteeFeedbackPanel } from "@/src/components/MenteeFeedbackPanel";
import { useNews } from "@/src/lib/news";
import { isNewPost } from "@/src/lib/newsFeed";
import { apiCounsellorMe, apiCounsellorSetAvailability, apiListDiscussions, apiListAppointments, apiUpdateAppointmentStatus, apiRescheduleAppointment, avatarOf, CounsellorSelf, DiscussionRecord, AppointmentRecord } from "@/src/lib/api";
import { useTheme } from "@/src/context/ThemeContext";
import { GlassAvatarRing, GlassIconButton, GlassPill, Hero } from "@/src/components/Hero";
import { AppearanceSetting } from "@/src/components/AppearanceSetting";

type Availability = "AVAILABLE" | "OFFLINE" | "ON_LEAVE";
const CAPACITY = 5;

export default function CounsellorWorkspace() {
  useTheme();
  const app = useApp();
  const news = useNews(app.user?.id);
  const [profile, setProfile] = useState<CounsellorSelf | null>(null);
  const [discussions, setDiscussions] = useState<DiscussionRecord[]>([]);
  const [appointments, setAppointments] = useState<AppointmentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [reschedulingId, setReschedulingId] = useState<string | null>(null);
  // Tiles jump to their section further down.
  const scrollRef = useRef<ScrollView>(null);
  const topicsRef = useRef<View>(null);
  const inboxRef = useRef<View>(null);
  const openProfile = () => router.push("/(counsellor)/profile");
  // Bumped after each successful refresh so the mentee feedback list picks up newly completed sessions.
  const [refreshCount, setRefreshCount] = useState(0);

  // Only counsellors can reach this screen: the root layout guards it (app/_layout.tsx) and moves people to the
  // right place when they sign in or out, so this screen does not redirect on its own.

  const refresh = useCallback(async (silent = false) => {
    try { const [me, inbox, sessions] = await Promise.all([apiCounsellorMe(), apiListDiscussions(), apiListAppointments()]); setProfile(me); setDiscussions(inbox); setAppointments(sessions); setRefreshCount(count => count + 1); }
    catch (error) { if (!silent) AppAlert.alert("Mentor workspace unavailable", error instanceof Error ? error.message : "Please try again."); }
    finally { setLoading(false); }
  }, []);
  // Load on first visit, then quietly refresh whenever the workspace is shown again (new assignments, replies).
  const loadedOnce = useRef(false);
  useFocusEffect(useCallback(() => {
    if (app.user?.role !== "counsellor") return;
    void refresh(loadedOnce.current);
    loadedOnce.current = true;
  }, [refresh, app.user?.role]));

  const onRefresh = async () => { setRefreshing(true); try { await refresh(); } finally { setRefreshing(false); } };

  const setAvailability = async (availability: Availability) => {
    try { setSaving(true); await apiCounsellorSetAvailability(availability); await refresh(); }
    catch (error) { AppAlert.alert("Availability not updated", error instanceof Error ? error.message : "Please try again."); }
    finally { setSaving(false); }
  };

  const updateAppointment = async (item: AppointmentRecord, status: "CONFIRMED" | "COMPLETED" | "NO_SHOW", errorTitle: string) => {
    try { setUpdatingId(item.id); await apiUpdateAppointmentStatus(item.id, status); await refresh(); }
    catch (error) { AppAlert.alert(errorTitle, error instanceof Error ? error.message : "Please try again."); }
    finally { setUpdatingId(null); }
  };

  const proposeNewTime = async (item: AppointmentRecord, startsAt: string, endsAt: string) => {
    try { setUpdatingId(item.id); await apiRescheduleAppointment(item.id, startsAt, endsAt); setReschedulingId(null); await refresh(); AppAlert.alert("New time sent", "The member will be asked to confirm it."); }
    catch (error) { AppAlert.alert("Could not reschedule", error instanceof Error ? error.message : "Please choose another time."); }
    finally { setUpdatingId(null); }
  };

  // Signing out returns to the sign-in screen automatically (see app/_layout.tsx).
  const signOut = () => AppAlert.alert("Sign out?", "Return to sign in?", [{ text: "Stay", style: "cancel" }, { text: "Sign out", onPress: async () => { await app.logout(); } }]);

  const active = discussions.filter(item => !discussionIsClosed(item.status));
  const activeCount = profile?.activeDiscussions ?? 0;
  const atCapacity = activeCount >= CAPACITY;
  const current = (profile?.availability as Availability | undefined);
  // Open conversations first, then closed ones, so nothing needing a reply is buried.
  const inbox = [...discussions].sort((a, b) => Number(discussionIsClosed(a.status)) - Number(discussionIsClosed(b.status)));

  const topicNames = profile?.topics.map(topic => topic.name) ?? [];
  return <Screen
    scrollRef={scrollRef}
    onRefresh={onRefresh}
    refreshing={refreshing}
    hero={
      <Hero
        left={<GlassAvatarRing label="Open your profile" onPress={openProfile}><Avatar name={app.user?.name} uri={app.user?.avatarUrl} size={48} /></GlassAvatarRing>}
        right={<>
          <GlassIconButton icon="notifications-outline" label="Notifications" badge={app.unreadCount} onPress={() => router.push({ pathname: "/feature/[slug]", params: { slug: "notifications" } })} />
          <GlassIconButton icon="log-out-outline" label="Sign out" onPress={signOut} />
        </>}
        eyebrow="Welcome back"
        title={app.user?.name || "Mentor"}
        subtitle={`Only discussions assigned to you appear here. You can hold up to ${CAPACITY} at a time.`}
      >
        {loading ? null : <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          <GlassPill icon={profile?.availability === "AVAILABLE" ? "radio-button-on" : "moon-outline"} label={humanize(profile?.availability || "OFFLINE")} />
          {/* Your topics, at a glance. */}
          {topicNames.slice(0, 3).map(name => <GlassPill key={name} icon="pricetag-outline" label={name} />)}
          {topicNames.length > 3 ? <GlassPill label={`+${topicNames.length - 3} more`} /> : null}
          {!topicNames.length ? <GlassPill icon="pricetag-outline" label="No topics yet" /> : null}
        </View>}
      </Hero>
    }
  >
    {loading ? <LoadingBlock label="Loading your workspace…" /> : <>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
        <StatTile icon="pricetags-outline" label="Assigned topics" value={profile?.topics.length ?? 0} onPress={() => scrollToView(scrollRef, topicsRef)} />
        <StatTile icon="chatbubbles-outline" label="Active discussions" value={`${activeCount}/${CAPACITY}`} tone={atCapacity ? "amber" : "brand"} hint={atCapacity ? "At capacity" : undefined} onPress={() => scrollToView(scrollRef, inboxRef)} />
        <StatTile icon="star-outline" label="Average rating" value={profile?.averageRating?.toFixed(1) ?? "—"} hint={`${profile?.ratingCount ?? 0} approved`} />
      </View>

      <SectionHeader title="Availability" subtitle="Set whether the assignment system can route new discussions to you." right={<Pill label={humanize(profile?.availability || "OFFLINE")} tone={availabilityTone(profile?.availability)} />} />
      <Card>
        <Segmented<Availability>
          value={current && ["AVAILABLE", "OFFLINE", "ON_LEAVE"].includes(current) ? current : "OFFLINE"}
          disabled={saving}
          onChange={(next) => {
            if (next === current) return;
            if (next === "AVAILABLE" && atCapacity) return AppAlert.alert("At your caseload limit", `You already have ${CAPACITY} active discussions. Complete one before switching to Available.`);
            void setAvailability(next);
          }}
          options={[{ label: "Available", value: "AVAILABLE" }, { label: "Offline", value: "OFFLINE" }, { label: "On leave", value: "ON_LEAVE" }]}
        />
        {atCapacity ? <Text style={{ color: colors.warning, fontSize: 14, lineHeight: 20 }}>You’re at your caseload limit of {CAPACITY}, so you can’t switch to Available until a discussion is completed.</Text> : null}
      </Card>

      <View ref={topicsRef} collapsable={false}><SectionHeader title="Your assigned topics" /></View>
      {profile?.topics.length ? <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>{profile.topics.map(topic => <Pill key={topic.id} label={topic.name} tone="blue" />)}</View> : <Text style={{ color: colors.muted }}>No topics are assigned to you yet. An administrator can assign them.</Text>}

      <View ref={inboxRef} collapsable={false}><SectionHeader title="Discussion inbox" subtitle={discussions.length ? `${pluralize(active.length, "active conversation")} · ${discussions.length} in total` : "Open a discussion to read and reply to the member."} /></View>
      {inbox.length ? inbox.map(item => {
        const messages = item._count?.messages ?? 0;
        const unread = item.unreadCount ?? 0;
        return <PressableCard key={item.id} accessibilityLabel={`${item.title}. ${item.topic.name}. ${humanize(item.status)}. ${pluralize(messages, "message")}${unread ? `, ${unread} unread` : ""}.`} accessibilityHint="Opens the conversation" onPress={() => router.push({ pathname: "/discussion/[id]", params: { id: item.id } })} style={discussionIsClosed(item.status) ? { opacity: 0.8 } : undefined}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
            <TappableAvatar name={item.creator?.displayName || "Member"} uri={avatarOf(item.creator)} size={40} caption="Member" />
            <Text style={{ color: colors.ink, fontWeight: unread ? "900" : "800", fontSize: 16, lineHeight: 24, flex: 1 }}>{item.title}</Text>
            <UnreadBadge count={unread} />
            <Pill label={humanize(item.status)} tone={discussionTone(item.status)} />
          </View>
          <Text style={{ color: colors.muted, fontSize: 14 }}>{item.topic.name} · {pluralize(messages, "message")}</Text>
        </PressableCard>;
      }) : <EmptyState icon="chatbubbles-outline" title="No discussions yet" message="No discussions have been assigned to you yet." />}

      <SectionHeader title="Appointment requests" subtitle="Confirm, complete or record a no-show for your assigned sessions." />
      {appointments.length ? appointments.map(item => <Card key={item.id}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
          <TappableAvatar name={item.member?.displayName || "Member"} uri={avatarOf(item.member)} size={40} caption="Member" />
          <Text style={{ color: colors.ink, fontWeight: "800", fontSize: 16, lineHeight: 24, flex: 1, alignSelf: "center" }}>{item.member?.displayName || "Member"}</Text>
          <Pill label={humanize(item.status)} tone={appointmentTone(item.status)} />
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Ionicons name="calendar-outline" size={16} color={colors.muted} />
          <Text style={{ color: colors.muted, flex: 1, fontSize: 14 }}>{item.topic?.name || "Mentoring"} · {formatDateTime(item.startsAt)}</Text>
        </View>
        {item.status === "RESCHEDULED" ? <Text style={{ color: colors.muted, fontSize: 14 }}>{item.rescheduledById === app.user?.id ? "Waiting for the member to confirm your proposed time." : "The member proposed a new time."}</Text> : null}
        {item.status === "RESCHEDULED" && item.rescheduledById !== app.user?.id ? <Button title="Confirm new time" icon="checkmark" loading={updatingId === item.id} disabled={!!updatingId} onPress={() => void updateAppointment(item, "CONFIRMED", "Could not confirm")} /> : null}
        {["REQUESTED", "CONFIRMED", "RESCHEDULED"].includes(item.status) && new Date(item.startsAt).getTime() > Date.now() ? <Button title={reschedulingId === item.id ? "Hide reschedule" : "Propose new time"} icon="time-outline" variant="secondary" size="sm" disabled={!!updatingId} onPress={() => setReschedulingId(current => current === item.id ? null : item.id)} /> : null}
        {reschedulingId === item.id ? <RescheduleForm startsAt={item.startsAt} endsAt={item.endsAt} busy={updatingId === item.id} onSubmit={(a, b) => void proposeNewTime(item, a, b)} onClose={() => setReschedulingId(null)} /> : null}
        {item.status === "REQUESTED" ? <Button title="Confirm appointment" icon="checkmark" loading={updatingId === item.id} disabled={!!updatingId} onPress={() => void updateAppointment(item, "CONFIRMED", "Could not confirm")} /> : null}
        {item.status === "CONFIRMED" ? <ButtonRow>
          <Button grow title="Complete" loading={updatingId === item.id} disabled={!!updatingId} onPress={() => void updateAppointment(item, "COMPLETED", "Could not complete")} />
          <Button grow title="No show" variant="secondary" disabled={!!updatingId} onPress={() => void updateAppointment(item, "NO_SHOW", "Could not update")} />
        </ButtonRow> : null}
      </Card>) : <EmptyState icon="calendar-outline" title="No appointment requests yet" message="New requests from members will appear here." />}
      <MenteeFeedbackPanel reloadSignal={refreshCount} />
      <SectionHeader
        title="News & updates"
        subtitle={news.items.length ? (news.unseen ? `${news.unseen} new from the Mentorship+ team` : "From the Mentorship+ team") : "Announcements from the Mentorship+ team appear here."}
        actionLabel={news.items.length ? "See all" : undefined}
        onAction={() => router.push("/news")}
      />
      {news.items.length ? <Card style={{ gap: 0, paddingVertical: 4 }}>
        {news.items.slice(0, 3).map(item => <NewsCard key={item.id} compact item={item} isNew={isNewPost(item, news.lastSeenAt)} onPress={() => router.push({ pathname: "/news/[id]", params: { id: item.id } })} />)}
      </Card> : null}

      <AppearanceSetting />

      <ListGroup>
        <ListRow icon="person-circle-outline" title="Your profile" subtitle="Photo, personal details and topics" onPress={openProfile} />
        <ListRow icon="megaphone-outline" title="News & updates" subtitle="All announcements" badge={news.unseen ? `${news.unseen} new` : undefined} onPress={() => router.push("/news")} />
        <ListRow icon="gift-outline" title="Refer a friend" subtitle="Invite people to Mentorship+" onPress={() => router.push("/refer")} />
        <ListRow icon="document-text-outline" title="Policy & Guidelines" subtitle="How Mentorship+ works" onPress={() => router.push("/policies")} last />
      </ListGroup>
      <Button title="Refresh inbox" icon="refresh" variant="secondary" loading={refreshing} onPress={() => void onRefresh()} />
    </>}
  </Screen>;
}
