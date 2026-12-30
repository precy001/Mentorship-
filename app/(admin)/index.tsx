import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BackHandler, LayoutChangeEvent, Pressable, ScrollView, Text, View } from "react-native";
import { AppAlert } from "@/src/lib/alert";
import { router } from "expo-router";
import { Screen, Card, Button, Field, Pill, Row, SectionHeader, StatTile, Chip, EmptyState, Avatar, LoadingBlock, IconBadge, BackLink, scrollToView } from "@/src/components/UI";
import type { IconName } from "@/src/components/UI";
import { AudienceField, DatePickerField, ImageUploadField, SelectField, SmartImage, Toast } from "@/src/components/Forms";
import { InviteCounsellorCard } from "@/src/components/InviteCounsellorCard";
import { AdminNewsPanel } from "@/src/components/AdminNewsPanel";
import { AdminReportsPanel } from "@/src/components/AdminReportsPanel";
import { MentorFollowUpPanel } from "@/src/components/MentorFollowUpPanel";
import { colors, radii, spacing, type } from "@/src/lib/theme";
import { Ionicons } from "@expo/vector-icons";
import { GlassIconButton, GlassTab, HeroBand } from "@/src/components/Hero";
import { toAppUser, useApp } from "@/src/context/AppContext";
import {
  AdminAppointment, AdminDashboardStats, AdminGrant, AdminResource, AdminScholarship, AdminTopic, AdminUser, AuditLogRecord, MentorActivity,
  Audience, CounsellorRequest, LgaRef, MembershipCategory, PendingRating, ServiceAreaRecord, UnassignedDiscussion, lgaLabel,
  apiAdminApproveCounsellorRequest, apiAdminCounsellorRequests, apiAdminDeclineCounsellorRequest,
  apiAdminCreateGrant, apiAdminDeleteGrant, apiAdminGrants, apiAdminSetGrantActive, apiAdminUpdateGrant, apiGetMembershipCategories,
  apiAdminAppointments, apiAdminAssignTopics, apiAdminAuditLogs, apiAdminAutoAssignDiscussion, apiAdminCreateResource,
  apiAdminCreateScholarship, apiAdminCreateTopic, apiAdminDashboard, apiAdminDeleteResource, apiAdminDeleteScholarship,
  apiAdminModerateRating, apiAdminPendingRatings, apiAdminResources, apiAdminScholarships,
  apiAdminServiceAreas, apiAdminSetAccountStatus, apiAdminDeleteAccount, apiAdminSetCounsellorAvailability, apiAdminSetResourceActive,
  apiAdminSetRole, apiAdminSetScholarshipActive, apiAdminSetServiceAreaActive, apiAdminCreateServiceArea, apiAdminUpdateServiceArea, apiAdminDeleteServiceArea, apiAdminDeleteLga, apiAdminSetLgaActive, apiAdminRenameLga, apiAdminSetTopicActive, apiAdminTopics, apiAdminDeleteTopic, apiAdminRestoreTopic, apiAdminMentorActivity,
  apiAdminUnassignedDiscussions, apiAdminUpdateResource, apiAdminUpdateScholarship, apiAdminUploadContentImage, apiAdminUsers, apiMe,
} from "@/src/lib/api";
import { confirmAction, errorMessage, isSessionExpired, useToast } from "@/src/lib/feedback";
import { DEFAULT_AUDIENCE, audienceLabel } from "@/src/lib/audience";
import type { PickedImage } from "@/src/lib/imagePicker";
import { mentorWording, pluralize, roleLabel } from "@/src/lib/format";
import { appointmentLine } from "@/src/lib/followUp";
import { READ_MINUTES_MAX, READ_MINUTES_MIN, RESOURCE_CATEGORIES, SCHOLARSHIP_LEVELS, minutesFromReadTime, readTimeLabel, toOptions } from "@/src/lib/options";
import {
  digitsOnly, endOfDayIso, formatDisplayDate, hasErrors, toDateString, validateChoice, validateDateString,
  validateInteger, validateLength,
} from "@/src/lib/validation";
import { useTheme } from "@/src/context/ThemeContext";
import { auditSummary } from "@/src/lib/audit";
import { TappableAvatar } from "@/src/components/PersonViewer";
import { AppearanceSetting } from "@/src/components/AppearanceSetting";

type FormErrors = Record<string, string | null>;
type AdminSection = "overview" | "accounts" | "counselling" | "reports" | "news" | "resources" | "scholarships" | "grants" | "platform";
type Success = { title: string; message: string; toast?: boolean };
const emptyResource = { title: "", category: "", minutes: "5", description: "", audience: DEFAULT_AUDIENCE.resource, area: "" };
const NEW_LGA = "__new__";
const emptyArea = { state: "Lagos", lga: "", newLga: "", lcda: "" };
const emptyScholarship = { title: "", provider: "", level: "", deadline: "", eligibility: "", description: "", applyUrl: "", audience: DEFAULT_AUDIENCE.scholarship, area: "" };
const emptyGrant = { title: "", provider: "", amount: "", deadline: "", eligibility: "", description: "", applyUrl: "", audience: DEFAULT_AUDIENCE.grant, area: "" };
/** LGAs travel through pickers as "state::lga"; "" means every LGA. */
const areaKey = (item: { state?: string | null; lga?: string | null }) => (item.state && item.lga ? `${item.state}::${item.lga}` : "");
const areaFromKey = (key: string): LgaRef | null => { const [state, lga] = key.split("::"); return state && lga ? { state, lga } : null; };
const audienceOf = (item: Partial<Audience>): Audience => ({ audienceCategories: item.audienceCategories ?? [], audienceSubcategories: item.audienceSubcategories ?? [] });
/** Optional official link: empty is fine, otherwise it must be a full web address. */
const validateLink = (value: string) => (!value.trim() || /^https?:\/\/\S+\.\S+/i.test(value.trim()) ? null : "Enter a full web address starting with https://, or leave it empty.");

export default function AdminDashboard() {
  useTheme();
  const app = useApp();
  const scrollRef = useRef<ScrollView>(null);
  // Overview tiles open their section and, inside Mentoring, scroll to the list they count.
  const appointmentsAnchor = useRef<View>(null);
  const unassignedAnchor = useRef<View>(null);
  const ratingsAnchor = useRef<View>(null);
  const topicsAnchor = useRef<View>(null);
  const followUpAnchor = useRef<View>(null);
  const [jumpTo, setJumpTo] = useState<React.RefObject<View | null> | null>(null);
  const { toast, show: showToast, hide: hideToast } = useToast();
  const [section, setSection] = useState<AdminSection>("overview");

  const [stats, setStats] = useState<AdminDashboardStats | null>(null);
  // Mentor follow-up (Mentoring): loaded on its own so an older server without it doesn't break the dashboard.
  const [activity, setActivity] = useState<MentorActivity | null>(null);
  const [activityError, setActivityError] = useState<string | null>(null);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [topics, setTopics] = useState<AdminTopic[]>([]);
  const [resources, setResources] = useState<AdminResource[]>([]);
  const [scholarships, setScholarships] = useState<AdminScholarship[]>([]);
  const [grants, setGrants] = useState<AdminGrant[]>([]);
  const [membershipCategories, setMembershipCategories] = useState<MembershipCategory[]>([]);
  const [counsellorRequests, setCounsellorRequests] = useState<CounsellorRequest[]>([]);
  const [serviceAreas, setServiceAreas] = useState<ServiceAreaRecord[]>([]);
  const [areaForm, setAreaForm] = useState(emptyArea);
  const [areaErrors, setAreaErrors] = useState<FormErrors>({});
  const [editingArea, setEditingArea] = useState<ServiceAreaRecord | null>(null);
  const [renamingLga, setRenamingLga] = useState<{ state: string; lga: string } | null>(null);
  const [areaSearch, setAreaSearch] = useState("");
  const [openLgas, setOpenLgas] = useState<Record<string, boolean>>({});
  const areaFormY = useRef(0);
  const [pendingRatings, setPendingRatings] = useState<PendingRating[]>([]);
  const [unassignedDiscussions, setUnassignedDiscussions] = useState<UnassignedDiscussion[]>([]);
  const [appointments, setAppointments] = useState<AdminAppointment[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);
  const [loadErrors, setLoadErrors] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [usersLoading, setUsersLoading] = useState(false);

  // Topic form (the counsellor invitation form is its own component: InviteCounsellorCard)
  const [newTopic, setNewTopic] = useState("");
  const [description, setDescription] = useState("");
  const [topicErrors, setTopicErrors] = useState<FormErrors>({});

  // Resource form
  const [resourceForm, setResourceForm] = useState(emptyResource);
  const [resourceErrors, setResourceErrors] = useState<FormErrors>({});
  const [resourceImage, setResourceImage] = useState<PickedImage | null>(null);
  const [resourceRemoveImage, setResourceRemoveImage] = useState(false);
  const [editingResource, setEditingResource] = useState<AdminResource | null>(null);
  const resourceUpload = useRef<{ uri: string; url: string } | null>(null);
  const resourceFormY = useRef(0);

  // Scholarship form
  const [scholarshipForm, setScholarshipForm] = useState(emptyScholarship);
  const [scholarshipErrors, setScholarshipErrors] = useState<FormErrors>({});
  const [scholarshipImage, setScholarshipImage] = useState<PickedImage | null>(null);
  const [scholarshipRemoveImage, setScholarshipRemoveImage] = useState(false);
  const [editingScholarship, setEditingScholarship] = useState<AdminScholarship | null>(null);
  const scholarshipUpload = useRef<{ uri: string; url: string } | null>(null);
  const scholarshipFormY = useRef(0);

  // Grant form
  const [grantForm, setGrantForm] = useState(emptyGrant);
  const [grantErrors, setGrantErrors] = useState<FormErrors>({});
  const [grantImage, setGrantImage] = useState<PickedImage | null>(null);
  const [grantRemoveImage, setGrantRemoveImage] = useState(false);
  const [editingGrant, setEditingGrant] = useState<AdminGrant | null>(null);
  const grantUpload = useRef<{ uri: string; url: string } | null>(null);
  const grantFormY = useRef(0);

  const [search, setSearch] = useState("");
  const searchTerm = useRef("");
  const roleFilterRef = useRef<AdminUser["role"] | "">("");
  const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>({});

  // One request at a time: the ref blocks double taps instantly, the state drives spinners.
  const lock = useRef(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const anyBusy = busyKey !== null;
  const isBusy = (key: string) => busyKey === key;

  const adminCardStyle = { borderRadius: 18, borderColor: colors.panelBorder, backgroundColor: colors.surface };
  const isSuperAdmin = app.user?.role === "super_admin";
  const isAdminRole = app.user?.role === "admin" || app.user?.role === "super_admin";
  // An Admin manages one LGA (assigned by the Super Admin); the Super Admin manages every LGA.
  const adminArea = isSuperAdmin ? null : app.user?.adminArea ?? null;
  const waitingForLga = isAdminRole && !isSuperAdmin && !adminArea;
  const [roleFilter, setRoleFilter] = useState<AdminUser["role"] | "">("");
  const [lgaPick, setLgaPick] = useState<{ user: AdminUser; role: "ADMIN" | "COUNSELLOR"; value: string } | null>(null);
  const lgaOptions = useMemo(() => {
    const seen = new Map<string, { label: string; value: string }>();
    for (const area of serviceAreas) if (!seen.has(`${area.state}::${area.lga}`)) seen.set(`${area.state}::${area.lga}`, { label: `${area.lga} (${area.state})`, value: `${area.state}::${area.lga}` });
    return [...seen.values()].sort((a, b) => a.label.localeCompare(b.label));
  }, [serviceAreas]);
  // Reports can also cover a whole state, once there is more than one.
  const stateOptions = useMemo(() => {
    const states = [...new Set(serviceAreas.map((area) => area.state))].sort();
    return states.length > 1 ? states.map((state) => ({ label: `All of ${state} State`, value: `${state}::` })) : [];
  }, [serviceAreas]);
  /** Super Admin: "Who sees this" for content. LGA admin: a note that it's for their LGA. */
  const contentAreaField = (value: string, onChange: (value: string) => void) => isSuperAdmin
    ? <SelectField label="Who sees this" value={value} options={[{ label: "Members in every LGA", value: "" }, ...lgaOptions]} onChange={onChange} helper="Choose one LGA to show it only to members there." disabled={anyBusy} />
    : adminArea ? <Text style={{ color: colors.muted, fontSize: 12, lineHeight: 16 }}>Shown to members in {lgaLabel(adminArea)}.</Text> : null;
  const contentAreaInput = (key: string) => (isSuperAdmin ? (areaFromKey(key) ?? { state: null, lga: null }) : {});
  const contentAreaLabel = (item: { state?: string | null; lga?: string | null }) => (isSuperAdmin ? (item.lga ? ` · ${item.lga} LGA only` : " · Every LGA") : "");
  const today = toDateString(new Date());

  const visibleItems = <T,>(section: string, items: T[]): T[] => (expandedSections[section] ? items : items.slice(0, 5));
  const renderSectionToggle = (section: string, count: number) =>
    count > 5 ? (
      <Button
        title={expandedSections[section] ? "Show less" : `View all (${count})`}
        variant="secondary"
        onPress={() => setExpandedSections((current) => ({ ...current, [section]: !current[section] }))}
      />
    ) : null;
  const emptyCard = (text: string) => <EmptyState icon="file-tray-outline" title={text} />;

  /* ---------------------------------------------------------------- access control */
  // Only admins can reach this screen: the root layout guards it (app/_layout.tsx) and moves people to the
  // right place when they sign in or out. Redirecting from here as well made the dashboard open twice.

  /* ---------------------------------------------------------------- data loading */
  const refresh = useCallback(async () => {
    setLoading(true);
    const names = ["Dashboard", "Accounts", "Topics", "Resources", "Scholarships", "Service areas", "Ratings", "Unassigned discussions", "Appointments", "Audit trail", "Grants", "Membership groups", "Mentor requests"];
    const follow = apiAdminMentorActivity().then(
      (value) => { setActivity(value); setActivityError(null); },
      (error) => setActivityError(errorMessage(error, "Mentor follow-up could not be loaded.")),
    );
    const results = await Promise.allSettled([
      apiAdminDashboard(), apiAdminUsers(searchTerm.current, roleFilterRef.current || undefined), apiAdminTopics(), apiAdminResources(), apiAdminScholarships(),
      apiAdminServiceAreas(), apiAdminPendingRatings(), apiAdminUnassignedDiscussions(), apiAdminAppointments(), apiAdminAuditLogs(),
      apiAdminGrants(), apiGetMembershipCategories(), apiAdminCounsellorRequests(),
    ]);
    const [s, u, t, r, sc, a, pr, ud, ap, au, gr, mc, cr] = results;
    if (cr.status === "fulfilled") setCounsellorRequests(cr.value as CounsellorRequest[]);
    if (gr.status === "fulfilled") setGrants(gr.value as AdminGrant[]);
    if (mc.status === "fulfilled") setMembershipCategories(mc.value as MembershipCategory[]);
    if (s.status === "fulfilled") setStats(s.value as AdminDashboardStats);
    if (u.status === "fulfilled") setUsers(u.value as AdminUser[]);
    if (t.status === "fulfilled") setTopics(t.value as AdminTopic[]);
    if (r.status === "fulfilled") setResources(r.value as AdminResource[]);
    if (sc.status === "fulfilled") setScholarships(sc.value as AdminScholarship[]);
    if (a.status === "fulfilled") setServiceAreas(a.value as ServiceAreaRecord[]);
    if (pr.status === "fulfilled") setPendingRatings(pr.value as PendingRating[]);
    if (ud.status === "fulfilled") setUnassignedDiscussions(ud.value as UnassignedDiscussion[]);
    if (ap.status === "fulfilled") setAppointments(ap.value as AdminAppointment[]);
    if (au.status === "fulfilled") setAuditLogs(au.value as AuditLogRecord[]);
    setLoadErrors(results.flatMap((result, index) => (result.status === "rejected" ? [`${names[index]}: ${errorMessage(result.reason)}`] : [])));
    await follow;
    setLoading(false);
  }, []);

  useEffect(() => {
    if (isAdminRole && !waitingForLga) void refresh();
  }, [refresh, isAdminRole, waitingForLga]);

  const searchUsers = async (term: string, role: AdminUser["role"] | "" = roleFilterRef.current) => {
    searchTerm.current = term.trim();
    roleFilterRef.current = role;
    setUsersLoading(true);
    try {
      setUsers(await apiAdminUsers(searchTerm.current, role || undefined));
    } catch (error) {
      AppAlert.alert("Search failed", errorMessage(error));
    } finally {
      setUsersLoading(false);
    }
  };

  /**
   * Runs one admin action with a single-flight lock, a spinner, backend-confirmed success feedback,
   * a meaningful error alert and a refresh of every affected list. Resolves true only on success.
   */
  const perform = async (key: string, errorTitle: string, task: () => Promise<unknown>, success?: Success): Promise<boolean> => {
    if (lock.current) return false;
    lock.current = true;
    setBusyKey(key);
    try {
      await task();
    } catch (error) {
      if (isSessionExpired(error)) {
        AppAlert.alert("Session expired", "Please sign in again to continue.", [
          // Signing out returns to the sign-in screen automatically (see app/_layout.tsx).
          { text: "Sign in", onPress: async () => { await app.logout(); } },
        ]);
      } else {
        AppAlert.alert(errorTitle, errorMessage(error));
      }
      lock.current = false;
      setBusyKey(null);
      return false;
    }
    await refresh();
    lock.current = false;
    setBusyKey(null);
    if (success) {
      if (success.toast) showToast(success.message);
      else AppAlert.alert(success.title, success.message);
    }
    return true;
  };

  /* ---------------------------------------------------------------- accounts */
  const changeRole = async (user: AdminUser, role: AdminUser["role"], area?: LgaRef) => {
    const where = area ? ` for ${lgaLabel(area, true)}` : "";
    const message = user.role === role && area
      ? `Move ${user.email} to ${lgaLabel(area, true)}?`
      : role === "MEMBER" && user.role === "ADMIN"
        ? `Revoke ${user.email}’s admin access? Their account becomes a regular account and they lose access to ${user.adminLga ? `${user.adminLga} LGA` : "administration"}.`
        : `Change ${user.email} from ${roleLabel(user.role)} to ${roleLabel(role)}${where}?`;
    if (!(await confirmAction({ title: role === "MEMBER" && user.role === "ADMIN" ? "Revoke admin access" : "Change account role", message, destructive: role === "MEMBER" }))) return;
    const ok = await perform(`role-${user.id}`, "Role update failed", () => apiAdminSetRole(user.id, role, area), { title: "Role updated", message: `${user.email} is now ${roleLabel(role)}${where}.` });
    if (ok) setLgaPick(null);
  };

  const setAccountStatus = async (user: AdminUser, status: "ACTIVE" | "SUSPENDED" | "DEACTIVATED") => {
    const label = status === "ACTIVE" ? "reactivate" : status.toLowerCase().replace("deactivated", "deactivate").replace("suspended", "suspend");
    if (!(await confirmAction({ title: "Change account status", message: `Are you sure you want to ${label} ${user.email}?`, destructive: status !== "ACTIVE" }))) return;
    await perform(`status-${user.id}`, "Status update failed", () => apiAdminSetAccountStatus(user.id, status), { title: "Account updated", message: `${user.email} is now ${status.toLowerCase()}.` });
  };

  /** Trash icon: permanently deletes the account after a clear warning. The server re-checks the admin's scope. */
  const deleteAccount = async (user: AdminUser) => {
    const who = user.displayName || user.email;
    const extra = user.role === "COUNSELLOR" ? " Their active discussions go back for reassignment and their upcoming sessions are cancelled (members are told)." : user.role === "MEMBER" ? " Their open discussions are closed and upcoming sessions cancelled (their mentors are told)." : "";
    if (!(await confirmAction({
      title: "Delete this account?",
      message: `${who} (${roleLabel(user.role)}) will be deleted permanently. Their name, email, phone, photo and personal records are erased and they can no longer sign in.${extra} Past conversations stay for the other person, shown as “Deleted account”. This is recorded in the audit trail and can’t be undone.`,
      confirmText: "Delete",
      destructive: true,
    }))) return;
    await perform(`delete-${user.id}`, "Could not delete the account", () => apiAdminDeleteAccount(user.id), { title: "Account deleted", message: `${who}’s account was deleted. The deletion is recorded in the audit trail.` });
  };

  const assignAllTopics = async (user: AdminUser) => {
    const assigned = user.counsellorProfile?.topics.map((item) => item.topic.id) ?? [];
    const next = assigned.length ? [] : topics.filter((topic) => topic.isActive && !topic.removedInArea).map((topic) => topic.id);
    if (!assigned.length && !next.length) return AppAlert.alert("No active topics", "Create or reactivate a mentoring topic first.");
    if (!(await confirmAction({ title: "Update mentor topics", message: assigned.length ? `Remove all topic assignments for ${user.email}?` : `Assign all active topics to ${user.email}?`, destructive: assigned.length > 0 }))) return;
    await perform(`topics-${user.id}`, "Assignment failed", () => apiAdminAssignTopics(user.id, next), { title: "Topics updated", message: assigned.length ? "All topic assignments were removed." : "All active topics were assigned." });
  };

  const toggleCounsellorTopic = async (user: AdminUser, topicId: string) => {
    const current = user.counsellorProfile?.topics.map((item) => item.topic.id) ?? [];
    const activeCurrent = current.filter((id) => topics.some((topic) => topic.id === id && topic.isActive && !topic.removedInArea));
    const next = current.includes(topicId) ? activeCurrent.filter((id) => id !== topicId) : [...activeCurrent, topicId];
    await perform(`topic-${user.id}-${topicId}`, "Assignment failed", () => apiAdminAssignTopics(user.id, next), { title: "", message: "Mentor topics updated.", toast: true });
  };

  const setCounsellorAvailability = (user: AdminUser, availability: "AVAILABLE" | "OFFLINE" | "ON_LEAVE") =>
    perform(`avail-${user.id}`, "Availability update failed", () => apiAdminSetCounsellorAvailability(user.id, availability), { title: "", message: `Availability set to ${availability.replace("_", " ").toLowerCase()}.`, toast: true });

  /* ---------------------------------------------------------------- invitations and topics */
  const addTopic = async () => {
    const duplicate = topics.some((topic) => topic.name.trim().toLowerCase() === newTopic.trim().toLowerCase());
    const errors: FormErrors = {
      name: validateLength(newTopic, "Topic name", { min: 2, max: 120 }) ?? (duplicate ? "A topic with this name already exists." : null),
      description: validateLength(description, "Description", { max: 500, required: false }),
    };
    setTopicErrors(errors);
    if (hasErrors(errors)) return;
    const name = newTopic.trim();
    const ok = await perform("topic-create", "Could not add topic", () => apiAdminCreateTopic(name, description.trim() || undefined), { title: "Topic created", message: `“${name}” is now available to members.` });
    if (ok) { setNewTopic(""); setDescription(""); setTopicErrors({}); }
  };

  const toggleTopic = async (topic: AdminTopic) => {
    if (topic.isActive && !(await confirmAction({ title: "Deactivate topic", message: `Members will no longer be able to choose “${topic.name}”. Existing discussions are kept.`, confirmText: "Deactivate", destructive: true }))) return;
    await perform(`topic-${topic.id}`, "Topic update failed", () => apiAdminSetTopicActive(topic.id, !topic.isActive), { title: "", message: `“${topic.name}” ${topic.isActive ? "deactivated" : "reactivated"}.`, toast: true });
  };

  /**
   * Trash icon on a topic. Topics are shared by every LGA: the Super Admin deletes one for everyone, an LGA admin
   * for their own LGA only (and can restore it). The server records it in the audit trail.
   */
  const deleteTopic = async (topic: AdminTopic) => {
    const where = adminArea ? lgaLabel(adminArea) : "every LGA";
    const message = isSuperAdmin
      ? `“${topic.name}” will be deleted for every LGA. Members can no longer choose it and mentors lose it from their topics. Discussions and sessions already under way carry on, and past ones keep the topic’s name. Discussions still waiting for a mentor on this topic are closed and their members told. This can’t be undone.`
      : `“${topic.name}” will be deleted for ${where} only; other LGAs keep it. Members in your LGA can no longer choose it and your mentors lose it from their topics. Discussions and sessions already under way carry on. Discussions still waiting for a mentor on this topic are closed and their members told. You can restore the topic later.`;
    if (!(await confirmAction({ title: "Delete this topic?", message, confirmText: "Delete", destructive: true }))) return;
    await perform(`topic-del-${topic.id}`, "Could not delete the topic", () => apiAdminDeleteTopic(topic.id), { title: "Topic deleted", message: isSuperAdmin ? `“${topic.name}” was deleted for every LGA. The deletion is recorded in the audit trail.` : `“${topic.name}” was deleted for ${where}. You can restore it from the list below. This is recorded in the audit trail.` });
  };

  const restoreTopic = async (topic: AdminTopic) => {
    await perform(`topic-restore-${topic.id}`, "Could not restore the topic", () => apiAdminRestoreTopic(topic.id), { title: "", message: `“${topic.name}” is back for your LGA. Assign it to your mentors under Mentors.`, toast: true });
  };

  const toggleServiceArea = async (area: ServiceAreaRecord) => {
    if (area.isActive && !(await confirmAction({ title: "Disable LCDA", message: `${area.lcda} (${area.lga}) will no longer be offered during registration. Existing members are not affected.`, confirmText: "Disable", destructive: true }))) return;
    await perform(`area-${area.id}`, "Service area update failed", () => apiAdminSetServiceAreaActive(area.id, !area.isActive), { title: "", message: `${area.lcda} ${area.isActive ? "disabled" : "enabled"}. Registration reflects this now.`, toast: true });
  };

  /** Super Admin: the switch for a whole LGA. Its LCDAs keep their own settings, so switching back on restores them. */
  const toggleLga = async (state: string, lga: string, enable: boolean) => {
    if (!enable && !(await confirmAction({ title: "Switch LGA off", message: `Members won’t be able to sign up anywhere in ${lga}. Its LCDAs keep their settings, its admin keeps access, and existing members are not affected.`, confirmText: "Switch off", destructive: true }))) return;
    await perform(`lga-${state}-${lga}`, "LGA update failed", () => apiAdminSetLgaActive(state, lga, enable), { title: "", message: `${lga} switched ${enable ? "on" : "off"}. Registration reflects this now.`, toast: true });
  };

  const resetAreaForm = () => { setAreaForm(emptyArea); setAreaErrors({}); setEditingArea(null); setRenamingLga(null); };
  const scrollToAreaForm = () => scrollRef.current?.scrollTo({ y: Math.max(areaFormY.current - 12, 0), animated: true });

  const editArea = (area: ServiceAreaRecord) => {
    if (anyBusy) return;
    setRenamingLga(null); setEditingArea(area); setAreaErrors({});
    setAreaForm({ state: area.state, lga: area.lga, newLga: "", lcda: area.lcda });
    scrollToAreaForm();
  };

  const startRenameLga = (state: string, lga: string) => {
    if (anyBusy) return;
    setEditingArea(null); setAreaErrors({}); setRenamingLga({ state, lga });
    setAreaForm({ ...emptyArea, state, lga, newLga: lga });
    scrollToAreaForm();
  };

  const submitArea = async () => {
    const f = areaForm;
    const taken = (name: string) => serviceAreas.some((a) => a.state === f.state && a.lga.trim().toLowerCase() === name.trim().toLowerCase());
    if (renamingLga) {
      const sameName = f.newLga.trim().toLowerCase() === renamingLga.lga.toLowerCase();
      const errors: FormErrors = { newLga: validateLength(f.newLga, "LGA name", { min: 2, max: 100 }) ?? (!sameName && taken(f.newLga) ? "An LGA with this name already exists." : null) };
      setAreaErrors(errors);
      if (hasErrors(errors)) return showToast("Please fix the highlighted fields.", "error");
      const ok = await perform("area-save", "LGA not renamed", () => apiAdminRenameLga(renamingLga.state, renamingLga.lga, f.newLga.trim()), { title: "LGA renamed", message: `${renamingLga.lga} is now ${f.newLga.trim()} everywhere, including registration.` });
      if (ok) resetAreaForm();
      return;
    }
    // An LGA admin adds LCDAs to their own LGA only (the server enforces this too).
    const own = !isSuperAdmin && adminArea ? adminArea : null;
    const lga = own ? own.lga : f.lga === NEW_LGA ? f.newLga.trim() : f.lga;
    const errors: FormErrors = {
      state: own ? null : validateChoice(f.state, "State"),
      lga: own || f.lga ? null : "Select an LGA, or choose “Add a new LGA”.",
      newLga: !own && f.lga === NEW_LGA ? (validateLength(f.newLga, "LGA name", { min: 2, max: 100 }) ?? (taken(f.newLga) ? "An LGA with this name already exists. Select it from the list." : null)) : null,
      lcda: validateLength(f.lcda, "LCDA name", { min: 2, max: 120 }),
    };
    setAreaErrors(errors);
    if (hasErrors(errors)) return showToast("Please fix the highlighted fields.", "error");
    const input = { state: own ? own.state : f.state, lga, lcda: f.lcda.trim() };
    const editing = editingArea;
    const ok = await perform("area-save", editing ? "LCDA not updated" : "LCDA not added", () => (editing ? apiAdminUpdateServiceArea(editing.id, input) : apiAdminCreateServiceArea(input)),
      editing ? { title: "LCDA updated", message: `${input.lcda} (${input.lga}) was saved. Registration reflects this now.` } : { title: "LCDA added", message: `${input.lcda} is now available under ${input.lga} in registration.` });
    if (ok) resetAreaForm();
  };

  const deleteArea = async (area: ServiceAreaRecord) => {
    if (!(await confirmAction({ title: "Delete LCDA", message: `Permanently delete ${area.lcda} (${area.lga})? This cannot be undone. Members who already registered with it keep their saved details.`, confirmText: "Delete", destructive: true }))) return;
    const ok = await perform(`area-del-${area.id}`, "LCDA not deleted", () => apiAdminDeleteServiceArea(area.id), { title: "LCDA deleted", message: `${area.lcda} was removed.` });
    if (ok && editingArea?.id === area.id) resetAreaForm();
  };

  /** Super Admin only: removes an LGA with all its LCDAs. The server refuses while any LCDA is still enabled. */
  const deleteLga = async (state: string, lga: string, count: number) => {
    if (!(await confirmAction({ title: "Delete LGA", message: `Permanently delete ${lga} and its ${count === 1 ? "LCDA" : `${count} LCDAs`}? This cannot be undone. Members who already registered there keep their saved details.`, confirmText: "Delete LGA", destructive: true }))) return;
    const ok = await perform(`lga-del-${state}-${lga}`, "LGA not deleted", () => apiAdminDeleteLga(state, lga), { title: "LGA deleted", message: `${lga} was removed.` });
    if (ok && (editingArea?.lga === lga || renamingLga?.lga === lga)) resetAreaForm();
  };

  /* ---------------------------------------------------------------- resources */
  const resetResourceForm = () => {
    setResourceForm(emptyResource); setResourceErrors({}); setResourceImage(null); setResourceRemoveImage(false);
    setEditingResource(null); resourceUpload.current = null;
  };

  const editResource = (item: AdminResource) => {
    if (anyBusy) return;
    setEditingResource(item);
    setResourceForm({ title: item.title, category: item.category, minutes: minutesFromReadTime(item.readTime), description: item.description, audience: audienceOf(item), area: areaKey(item) });
    setResourceErrors({}); setResourceImage(null); setResourceRemoveImage(false); resourceUpload.current = null;
    scrollRef.current?.scrollTo({ y: Math.max(resourceFormY.current - 12, 0), animated: true });
    showToast("Editing loaded in the form above.");
  };

  const validateResource = (): FormErrors => ({
    title: validateLength(resourceForm.title, "Title", { min: 2, max: 180 }),
    category: validateChoice(resourceForm.category, "Category"),
    minutes: validateInteger(resourceForm.minutes, "Reading time", { min: READ_MINUTES_MIN, max: READ_MINUTES_MAX }),
    description: validateLength(resourceForm.description, "Description", { min: 2, max: 2000 }),
  });

  const submitResource = async () => {
    const errors = validateResource();
    setResourceErrors(errors);
    if (hasErrors(errors)) return showToast("Please fix the highlighted fields.", "error");
    const editing = editingResource;
    const input = { title: resourceForm.title.trim(), category: resourceForm.category, readTime: readTimeLabel(resourceForm.minutes), description: resourceForm.description.trim(), ...resourceForm.audience, ...contentAreaInput(resourceForm.area) };
    const ok = await perform("resource-save", editing ? "Resource not updated" : "Resource not saved", async () => {
      let imageUrl: string | null | undefined;
      if (resourceImage) {
        // Reuse an earlier upload of the same file so a retry after a failed save never uploads twice.
        if (resourceUpload.current?.uri !== resourceImage.uri) resourceUpload.current = { uri: resourceImage.uri, url: (await apiAdminUploadContentImage(resourceImage.uri)).imageUrl };
        imageUrl = resourceUpload.current.url;
      } else if (editing && resourceRemoveImage) imageUrl = null;
      const payload = imageUrl === undefined ? input : { ...input, imageUrl };
      return editing ? apiAdminUpdateResource(editing.id, payload) : apiAdminCreateResource(payload);
    }, editing ? { title: "Resource updated", message: `“${input.title}” was saved.` } : { title: "Resource published", message: `“${input.title}” is now visible to members in Explore.` });
    if (ok) resetResourceForm();
  };

  const toggleResource = async (item: AdminResource) => {
    if (item.isActive && !(await confirmAction({ title: "Unpublish resource", message: `“${item.title}” will be hidden from members.`, confirmText: "Unpublish", destructive: true }))) return;
    await perform(`resource-${item.id}`, "Resource update failed", () => apiAdminSetResourceActive(item.id, !item.isActive), { title: "", message: `“${item.title}” ${item.isActive ? "unpublished" : "published"}.`, toast: true });
  };

  const deleteResource = async (item: AdminResource) => {
    if (!(await confirmAction({ title: "Delete resource", message: `Permanently delete “${item.title}”${item.imageUrl ? " and its image" : ""}? This cannot be undone. Use Unpublish to hide it instead.`, confirmText: "Delete", destructive: true }))) return;
    const ok = await perform(`resource-del-${item.id}`, "Resource not deleted", () => apiAdminDeleteResource(item.id), { title: "Resource deleted", message: `“${item.title}” was removed.` });
    if (ok && editingResource?.id === item.id) resetResourceForm();
  };

  /* ---------------------------------------------------------------- scholarships */
  const resetScholarshipForm = () => {
    setScholarshipForm(emptyScholarship); setScholarshipErrors({}); setScholarshipImage(null); setScholarshipRemoveImage(false);
    setEditingScholarship(null); scholarshipUpload.current = null;
  };

  const editScholarship = (item: AdminScholarship) => {
    if (anyBusy) return;
    setEditingScholarship(item);
    setScholarshipForm({ title: item.title, provider: item.provider, level: item.level, deadline: toDateString(new Date(item.deadline)), eligibility: item.eligibility, description: item.description, applyUrl: item.applyUrl ?? "", audience: audienceOf(item), area: areaKey(item) });
    setScholarshipErrors({}); setScholarshipImage(null); setScholarshipRemoveImage(false); scholarshipUpload.current = null;
    scrollRef.current?.scrollTo({ y: Math.max(scholarshipFormY.current - 12, 0), animated: true });
    showToast("Editing loaded in the form above.");
  };

  const submitScholarship = async () => {
    const f = scholarshipForm;
    const editing = editingScholarship;
    // An already-expired listing may keep its old deadline while other details are corrected.
    const unchangedDeadline = !!editing && f.deadline === toDateString(new Date(editing.deadline));
    const errors: FormErrors = {
      title: validateLength(f.title, "Title", { min: 2, max: 180 }),
      provider: validateLength(f.provider, "Provider", { min: 2, max: 180 }),
      level: validateChoice(f.level, "Level"),
      deadline: validateDateString(f.deadline, "Deadline", { min: unchangedDeadline ? undefined : today }),
      eligibility: validateLength(f.eligibility, "Eligibility", { min: 2, max: 2000 }),
      description: validateLength(f.description, "Description", { min: 2, max: 2000 }),
      applyUrl: validateLink(f.applyUrl),
    };
    setScholarshipErrors(errors);
    if (hasErrors(errors)) return showToast("Please fix the highlighted fields.", "error");
    const input = { title: f.title.trim(), provider: f.provider.trim(), level: f.level, deadline: unchangedDeadline && editing ? editing.deadline : endOfDayIso(f.deadline), eligibility: f.eligibility.trim(), description: f.description.trim(), applyUrl: f.applyUrl.trim() || null, ...f.audience, ...contentAreaInput(f.area) };
    const ok = await perform("scholarship-save", editing ? "Scholarship not updated" : "Scholarship not saved", async () => {
      let imageUrl: string | null | undefined;
      if (scholarshipImage) {
        if (scholarshipUpload.current?.uri !== scholarshipImage.uri) scholarshipUpload.current = { uri: scholarshipImage.uri, url: (await apiAdminUploadContentImage(scholarshipImage.uri)).imageUrl };
        imageUrl = scholarshipUpload.current.url;
      } else if (editing && scholarshipRemoveImage) imageUrl = null;
      const payload = imageUrl === undefined ? input : { ...input, imageUrl };
      return editing ? apiAdminUpdateScholarship(editing.id, payload) : apiAdminCreateScholarship(payload);
    }, editing ? { title: "Scholarship updated", message: `“${input.title}” was saved.` } : { title: "Scholarship published", message: `“${input.title}” is now visible to members in Explore.` });
    if (ok) resetScholarshipForm();
  };

  const toggleScholarship = async (item: AdminScholarship) => {
    if (item.isActive && !(await confirmAction({ title: "Unpublish scholarship", message: `“${item.title}” will be hidden from members.`, confirmText: "Unpublish", destructive: true }))) return;
    await perform(`scholarship-${item.id}`, "Scholarship update failed", () => apiAdminSetScholarshipActive(item.id, !item.isActive), { title: "", message: `“${item.title}” ${item.isActive ? "unpublished" : "published"}.`, toast: true });
  };

  const deleteScholarship = async (item: AdminScholarship) => {
    if (!(await confirmAction({ title: "Delete scholarship", message: `Permanently delete “${item.title}”${item.imageUrl ? " and its image" : ""}? This cannot be undone. Use Unpublish to hide it instead.`, confirmText: "Delete", destructive: true }))) return;
    const ok = await perform(`scholarship-del-${item.id}`, "Scholarship not deleted", () => apiAdminDeleteScholarship(item.id), { title: "Scholarship deleted", message: `“${item.title}” was removed.` });
    if (ok && editingScholarship?.id === item.id) resetScholarshipForm();
  };

  /* ---------------------------------------------------------------- grants */
  const resetGrantForm = () => {
    setGrantForm(emptyGrant); setGrantErrors({}); setGrantImage(null); setGrantRemoveImage(false);
    setEditingGrant(null); grantUpload.current = null;
  };

  const editGrant = (item: AdminGrant) => {
    if (anyBusy) return;
    setEditingGrant(item);
    setGrantForm({ title: item.title, provider: item.provider, amount: item.amount ?? "", deadline: item.deadline ? toDateString(new Date(item.deadline)) : "", eligibility: item.eligibility, description: item.description, applyUrl: item.applyUrl ?? "", audience: audienceOf(item), area: areaKey(item) });
    setGrantErrors({}); setGrantImage(null); setGrantRemoveImage(false); grantUpload.current = null;
    scrollRef.current?.scrollTo({ y: Math.max(grantFormY.current - 12, 0), animated: true });
    showToast("Editing loaded in the form above.");
  };

  const submitGrant = async () => {
    const f = grantForm;
    const editing = editingGrant;
    // The deadline is optional (open all year). An already-passed deadline may stay while other details are corrected.
    const unchangedDeadline = !!editing?.deadline && f.deadline === toDateString(new Date(editing.deadline));
    const errors: FormErrors = {
      title: validateLength(f.title, "Title", { min: 2, max: 180 }),
      provider: validateLength(f.provider, "Provider", { min: 2, max: 180 }),
      amount: validateLength(f.amount, "Amount", { max: 120, required: false }),
      deadline: f.deadline ? validateDateString(f.deadline, "Deadline", { min: unchangedDeadline ? undefined : today }) : null,
      eligibility: validateLength(f.eligibility, "Who can apply", { min: 2, max: 2000 }),
      description: validateLength(f.description, "Description", { min: 2, max: 2000 }),
      applyUrl: validateLink(f.applyUrl),
    };
    setGrantErrors(errors);
    if (hasErrors(errors)) return showToast("Please fix the highlighted fields.", "error");
    const input = {
      title: f.title.trim(), provider: f.provider.trim(), amount: f.amount.trim() || null,
      deadline: !f.deadline ? null : unchangedDeadline && editing?.deadline ? editing.deadline : endOfDayIso(f.deadline),
      eligibility: f.eligibility.trim(), description: f.description.trim(), applyUrl: f.applyUrl.trim() || null, ...f.audience, ...contentAreaInput(f.area),
    };
    const ok = await perform("grant-save", editing ? "Grant not updated" : "Grant not saved", async () => {
      let imageUrl: string | null | undefined;
      if (grantImage) {
        if (grantUpload.current?.uri !== grantImage.uri) grantUpload.current = { uri: grantImage.uri, url: (await apiAdminUploadContentImage(grantImage.uri)).imageUrl };
        imageUrl = grantUpload.current.url;
      } else if (editing && grantRemoveImage) imageUrl = null;
      const payload = imageUrl === undefined ? input : { ...input, imageUrl };
      return editing ? apiAdminUpdateGrant(editing.id, payload) : apiAdminCreateGrant(payload);
    }, editing ? { title: "Grant updated", message: `“${input.title}” was saved.` } : { title: "Grant published", message: `“${input.title}” is now visible to ${audienceLabel(f.audience, membershipCategories).toLowerCase()} in Explore.` });
    if (ok) resetGrantForm();
  };

  const toggleGrant = async (item: AdminGrant) => {
    if (item.isActive && !(await confirmAction({ title: "Unpublish grant", message: `“${item.title}” will be hidden from members.`, confirmText: "Unpublish", destructive: true }))) return;
    await perform(`grant-${item.id}`, "Grant update failed", () => apiAdminSetGrantActive(item.id, !item.isActive), { title: "", message: `“${item.title}” ${item.isActive ? "unpublished" : "published"}.`, toast: true });
  };

  const deleteGrant = async (item: AdminGrant) => {
    if (!(await confirmAction({ title: "Delete grant", message: `Permanently delete “${item.title}”${item.imageUrl ? " and its image" : ""}? This cannot be undone. Use Unpublish to hide it instead.`, confirmText: "Delete", destructive: true }))) return;
    const ok = await perform(`grant-del-${item.id}`, "Grant not deleted", () => apiAdminDeleteGrant(item.id), { title: "Grant deleted", message: `“${item.title}” was removed.` });
    if (ok && editingGrant?.id === item.id) resetGrantForm();
  };

  /* ---------------------------------------------------------------- moderation */
  const moderate = async (rating: PendingRating, status: "APPROVED" | "REJECTED") => {
    if (status === "REJECTED" && !(await confirmAction({ title: "Reject rating", message: "This rating will not count towards the mentor's average.", confirmText: "Reject", destructive: true }))) return;
    await perform(`rating-${rating.id}`, status === "APPROVED" ? "Rating not approved" : "Rating not rejected", () => apiAdminModerateRating(rating.id, status), { title: "Rating moderated", message: `The rating was ${status.toLowerCase()}.` });
  };

  const decideCounsellorRequest = async (item: CounsellorRequest, approve: boolean) => {
    const who = item.applicant?.displayName || item.applicant?.email || "this person";
    if (!(await confirmAction({ title: approve ? "Approve mentor" : "Decline request", message: approve ? `${who} will become a mentor with ${item.topics.length ? item.topics.map((t) => t.name).join(", ") : "no topics yet (assign them in Accounts)"}.` : `${who} will stay a member and be told the request was not approved.`, confirmText: approve ? "Approve" : "Decline", destructive: !approve }))) return;
    await perform(`request-${item.id}`, approve ? "Request not approved" : "Request not declined", () => (approve ? apiAdminApproveCounsellorRequest(item.id) : apiAdminDeclineCounsellorRequest(item.id)), approve ? { title: "Mentor approved", message: `${who} is now a mentor and has been notified.` } : { title: "", message: "Request declined.", toast: true });
  };

  const autoAssign = (item: UnassignedDiscussion) =>
    perform(`assign-${item.id}`, "Assignment failed", () => apiAdminAutoAssignDiscussion(item.id), { title: "Mentor assigned", message: `“${item.title}” was assigned to an available mentor.` });

  const [checkingLga, setCheckingLga] = useState(false);
  /** Reloads this admin's account so a newly assigned LGA opens the dashboard without signing out. */
  const checkLgaAgain = async () => {
    setCheckingLga(true);
    try {
      const fresh = toAppUser(await apiMe());
      if (fresh.adminArea) await app.login(fresh);
      else AppAlert.alert("No LGA yet", "The Super Admin hasn’t assigned your LGA yet. Try again later.");
    } catch (error) {
      AppAlert.alert("Couldn’t check", errorMessage(error));
    } finally {
      setCheckingLga(false);
    }
  };

  const signOut = () =>
    AppAlert.alert("Sign out?", "Return to sign in?", [
      { text: "Cancel", style: "cancel" },
      // Signing out returns to the sign-in screen automatically (see app/_layout.tsx).
      { text: "Sign out", onPress: async () => { await app.logout(); } },
    ]);

  const keepY = (target: React.MutableRefObject<number>) => (event: LayoutChangeEvent) => { target.current = event.nativeEvent.layout.y; };
  const categoryOptions = toOptions(RESOURCE_CATEGORIES);
  const levelOptions = toOptions(SCHOLARSHIP_LEVELS);
  // An LGA admin's own LGA may have deleted some shared topics: those can't be given to its mentors.
  const usableTopics = topics.filter((topic) => !topic.removedInArea);
  const removedTopics = topics.filter((topic) => topic.removedInArea);
  const activeTopics = usableTopics.filter((topic) => topic.isActive);
  const h = (title: string, subtitle: string) => <SectionHeader title={title} subtitle={subtitle} />;
  const title = (text: string, sub: string) => (
    <>
      <Text accessibilityRole="header" style={{ color: colors.ink, fontSize: 16, fontWeight: "800" }}>{text}</Text>
      <Text style={{ color: colors.muted, fontSize: 12, lineHeight: 16 }}>{sub}</Text>
    </>
  );
  const itemHeader = (name: string, meta: string, active: boolean, imageUrl: string | null, activeLabel: string, inactiveLabel: string, icon: "book-outline" | "school-outline" | "cash-outline", audience?: string) => (
    <Row style={{ alignItems: "flex-start", gap: 12 }}>
      <View style={{ width: 84 }}><SmartImage uri={imageUrl} aspectRatio={1} radius={14} fallbackIcon={icon} accessibilityLabel={imageUrl ? `Image for ${name}` : undefined} /></View>
      <View style={{ flex: 1, gap: 4 }}>
        <Text style={{ color: colors.ink, fontWeight: "800" }}>{name}</Text>
        <Text style={{ color: colors.muted, fontSize: 12, lineHeight: 16 }}>{meta}</Text>
        {audience ? <Text style={{ color: colors.primaryDark, fontSize: 12, lineHeight: 16, fontWeight: "700" }}>For: {audience}</Text> : null}
        <Pill label={active ? activeLabel : inactiveLabel} tone={active ? "green" : "red"} />
      </View>
    </Row>
  );

  // Android Back on a section returns to the Overview first (the dashboard is the admin's home screen).
  useEffect(() => {
    if (section === "overview") return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => { switchSection("overview"); return true; });
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [section]);

  const switchSection = (next: AdminSection) => {
    setSection(next);
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  };
  /** An overview tile: open its section (Accounts with the matching filter), then scroll to its list if it has one. */
  const openFromTile = (next: AdminSection, options: { anchor?: React.RefObject<View | null>; role?: AdminUser["role"] | "" } = {}) => {
    if (next === "accounts" && options.role !== undefined) {
      setSearch("");
      setRoleFilter(options.role);
      void searchUsers("", options.role);
    }
    switchSection(next);
    if (options.anchor) setJumpTo(options.anchor);
  };
  useEffect(() => {
    if (!jumpTo) return;
    // After the section has rendered.
    const timer = setTimeout(() => { scrollToView(scrollRef, jumpTo); setJumpTo(null); }, 150);
    return () => clearTimeout(timer);
  }, [jumpTo, section]);
  const overdueReplies = activity?.summary.overdueReplies ?? 0;
  const attention = pendingRatings.length + unassignedDiscussions.length + counsellorRequests.length + overdueReplies;
  const sections: { key: AdminSection; label: string; count?: number }[] = [
    { key: "overview", label: "Overview" },
    { key: "accounts", label: isSuperAdmin ? "Accounts" : "Mentors" },
    { key: "counselling", label: "Mentoring", count: attention },
    { key: "reports", label: "Reports" },
    { key: "news", label: "News" },
    { key: "resources", label: "Resources" },
    { key: "scholarships", label: "Scholarships" },
    { key: "grants", label: "Grants" },
    { key: "platform", label: "Platform" },
  ];
  // Every tile opens what it counts. An LGA admin's account list has no filters (mentors and fellow admins only),
  // and members are never listed for them, so their members tile opens Reports.
  const statTiles: { label: string; value: number; icon: IconName; tone?: "brand" | "green" | "amber" | "red" | "neutral"; highlight?: boolean; onPress: () => void }[] = stats ? [
    { label: adminArea ? "Accounts in your LGA" : "Total accounts", value: stats.users, icon: "people-outline", onPress: () => openFromTile("accounts", { role: "" }) },
    { label: adminArea ? `Members in ${adminArea.lga}` : "Active members", value: stats.members, icon: "person-outline", onPress: () => (isSuperAdmin ? openFromTile("accounts", { role: "MEMBER" }) : openFromTile("reports")) },
    { label: "Mentors", value: stats.counsellors, icon: "chatbubbles-outline", onPress: () => openFromTile("accounts", { role: isSuperAdmin ? "COUNSELLOR" : "" }) },
    { label: "Administrators", value: stats.admins, icon: "shield-checkmark-outline", onPress: () => openFromTile("accounts", { role: isSuperAdmin ? "ADMIN" : "" }) },
    { label: "Active topics", value: stats.topics, icon: "pricetags-outline", onPress: () => openFromTile("counselling", { anchor: topicsAnchor }) },
    { label: "Open discussions", value: stats.openDiscussions, icon: "chatbubble-ellipses-outline", onPress: () => openFromTile("counselling", { anchor: unassignedAnchor }) },
    { label: "Upcoming appointments", value: stats.appointments, icon: "calendar-outline", onPress: () => openFromTile("counselling", { anchor: appointmentsAnchor }) },
    ...(activity ? [{ label: "Waiting for a mentor’s reply", value: activity.summary.awaitingReply, icon: "hourglass-outline" as IconName, tone: (activity.summary.overdueReplies ? "red" : "amber") as "red" | "amber", highlight: activity.summary.overdueReplies > 0, onPress: () => openFromTile("counselling", { anchor: followUpAnchor }) }] : []),
    { label: "Ratings to review", value: stats.pendingRatings, icon: "star-half-outline", tone: "amber", highlight: stats.pendingRatings > 0, onPress: () => openFromTile("counselling", { anchor: ratingsAnchor }) },
    { label: "Published resources", value: stats.resources, icon: "book-outline", onPress: () => openFromTile("resources") },
    { label: "Published scholarships", value: stats.scholarships, icon: "school-outline", onPress: () => openFromTile("scholarships") },
    { label: "Published grants", value: stats.grants ?? grants.filter((g) => g.isActive).length, icon: "cash-outline", onPress: () => openFromTile("grants") },
  ] : [];

  if (app.sessionLoading || !isAdminRole) return <Screen><LoadingBlock label="Opening administration…" /></Screen>;
  if (waitingForLga) {
    return (
      <Screen>
        <Card style={{ ...adminCardStyle, alignItems: "center", gap: 12, paddingVertical: 32 }}>
          <IconBadge icon="map-outline" size={56} />
          <Text accessibilityRole="header" style={{ color: colors.ink, fontSize: 20, lineHeight: 28, fontWeight: "800", textAlign: "center" }}>Waiting for your LGA</Text>
          <Text style={{ color: colors.muted, textAlign: "center", lineHeight: 20 }}>
            Your administrator account hasn’t been assigned a Local Government Area yet. Ask the Super Admin (Dabyles) to assign one. Your dashboard opens as soon as they do.
          </Text>
          <Button title="Check again" icon="refresh" variant="secondary" loading={checkingLga} onPress={() => void checkLgaAgain()} />
          <Button title="Sign out" icon="log-out-outline" variant="ghost" onPress={signOut} />
        </Card>
      </Screen>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      {/* Full-bleed header: the dashboard's name on the brand colour, with the sections as glass tabs. */}
      <HeroBand bottomPadding={spacing.lg}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.md }}>
          <View style={{ width: 48, height: 48, borderRadius: radii.lg, alignItems: "center", justifyContent: "center", backgroundColor: colors.glassOnHero, borderWidth: 1, borderColor: colors.glassEdge }}>
            <Ionicons name="shield-checkmark-outline" size={24} color={colors.heroInk} />
          </View>
          <View style={{ flex: 1, gap: spacing.xxs }}>
            <Text accessibilityRole="header" style={{ ...type.title3, color: colors.heroInk }}>{isSuperAdmin ? "Super Admin dashboard" : adminArea ? `${adminArea.lga} LGA admin` : "Admin dashboard"}</Text>
            <Text numberOfLines={2} style={{ ...type.callout, color: colors.heroMuted }}>{app.user?.name || "Administrator"} · {isSuperAdmin ? "All LGAs and states" : adminArea ? lgaLabel(adminArea, true) : ""}</Text>
          </View>
          <GlassIconButton icon="log-out-outline" label="Sign out" onPress={signOut} />
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -spacing.xl }} contentContainerStyle={{ gap: spacing.sm, paddingHorizontal: spacing.xl }}>
          {sections.map((item) => <GlassTab key={item.key} label={item.label} count={item.count} selected={section === item.key} onPress={() => switchSection(item.key)} />)}
        </ScrollView>
      </HeroBand>

      <Screen scrollRef={scrollRef} safeTop={false} onRefresh={refresh} refreshing={loading && !!stats}>
        {loadErrors.length ? (
          <Card style={{ ...adminCardStyle, borderColor: colors.errorBorder, backgroundColor: colors.errorBg }}>
            <Text style={{ color: colors.error, fontWeight: "800" }}>Some administration data could not load</Text>
            {loadErrors.map((line) => <Text key={line} style={{ color: colors.error, fontSize: 12, lineHeight: 16 }}>{line}</Text>)}
            <Button title="Retry" variant="secondary" size="sm" loading={loading} onPress={() => void refresh()} />
          </Card>
        ) : null}
        {loading && !stats ? <LoadingBlock label="Loading platform data…" /> : null}
        {section !== "overview" ? <BackLink label="Overview" onPress={() => switchSection("overview")} /> : null}

        {section === "overview" ? <>
          {adminArea ? h(`${adminArea.lga} LGA overview`, "Mentors, mentoring activity and published content in your LGA. Members are counted, never listed.") : h("Platform overview", "A live snapshot of accounts, mentoring activity and published content across every LGA.")}
          {stats ? (
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
              {statTiles.map((tile) => <StatTile key={tile.label} label={tile.label} value={tile.value} icon={tile.icon} tone={tile.tone} highlight={tile.highlight} onPress={tile.onPress} />)}
            </View>
          ) : null}
          {stats ? (
            <Card style={adminCardStyle}>
              {title(attention ? "Needs your attention" : "Nothing needs attention", attention ? "These items are waiting on an administrator." : "There are no pending ratings or unassigned discussions.")}
              {pendingRatings.length ? <Row style={{ justifyContent: "space-between" }}><Text style={{ color: colors.ink, flex: 1 }}>{pendingRatings.length} {pendingRatings.length === 1 ? "rating" : "ratings"} awaiting moderation</Text><Button size="sm" title="Review" variant="secondary" onPress={() => switchSection("counselling")} /></Row> : null}
              {unassignedDiscussions.length ? <Row style={{ justifyContent: "space-between" }}><Text style={{ color: colors.ink, flex: 1 }}>{unassignedDiscussions.length} {unassignedDiscussions.length === 1 ? "discussion" : "discussions"} awaiting a mentor</Text><Button size="sm" title="Assign" variant="secondary" onPress={() => switchSection("counselling")} /></Row> : null}
              {counsellorRequests.length ? <Row style={{ justifyContent: "space-between" }}><Text style={{ color: colors.ink, flex: 1 }}>{counsellorRequests.length} mentor {counsellorRequests.length === 1 ? "request" : "requests"} to approve</Text><Button size="sm" title="Review" variant="secondary" onPress={() => switchSection("counselling")} /></Row> : null}
              {overdueReplies ? <Row style={{ justifyContent: "space-between" }}><Text style={{ color: colors.ink, flex: 1 }}>{overdueReplies} {overdueReplies === 1 ? "member has" : "members have"} waited over {activity?.thresholds.replyOverdueHours ?? 24} hours for their mentor</Text><Button size="sm" title="View" variant="secondary" onPress={() => openFromTile("counselling", { anchor: followUpAnchor })} /></Row> : null}
            </Card>
          ) : null}
          <Row style={{ flexWrap: "wrap", gap: 8 }}>
            <Button title="Post an update" icon="megaphone-outline" variant="secondary" size="sm" disabled={anyBusy} onPress={() => switchSection("news")} />
            <Button title="Invite a mentor" icon="person-add-outline" variant="secondary" size="sm" disabled={anyBusy} onPress={() => switchSection("accounts")} />
            <Button title="View reports" icon="bar-chart-outline" variant="secondary" size="sm" disabled={anyBusy} onPress={() => switchSection("reports")} />
          </Row>
          <Button title="Refresh platform data" icon="refresh" variant="secondary" loading={loading} disabled={anyBusy} onPress={() => void refresh()} />
        </> : null}

        {section === "reports" ? <>
        {/* ------------------------------------------------ reports */}
        {h("Reports", isSuperAdmin ? "Across every LGA and state, or one LGA at a time: mentors’ feedback on mentees, members’ ratings of their mentors, and Refer a friend sign-ups." : `For ${adminArea ? lgaLabel(adminArea) : "your LGA"}: mentors’ feedback on mentees, members’ ratings of their mentors, and Refer a friend sign-ups.`)}
        <AdminReportsPanel disabled={anyBusy} lgaOptions={isSuperAdmin ? [...stateOptions, ...lgaOptions] : undefined} fixedArea={adminArea} />
        </> : null}

        {section === "news" ? <>
        {/* ------------------------------------------------ news & updates */}
        {h("News & updates", isSuperAdmin ? "Post to everyone, or to one LGA. Posts appear in News & updates for members, mentors and administrators." : `Posts here appear in News & updates for members and mentors in ${adminArea ? lgaLabel(adminArea) : "your LGA"}.`)}
        <AdminNewsPanel disabled={anyBusy} onToast={showToast} lgaOptions={isSuperAdmin ? lgaOptions : undefined} fixedArea={adminArea} />
        </> : null}

        {section === "accounts" ? <>
        {/* ------------------------------------------------ accounts */}
        {isSuperAdmin
          ? h("Account management", `Search every account · ${users.length} shown. Appoint each Admin to one LGA, move them to another LGA, or revoke their access. Mentors belong to an LGA too.`)
          : h("Mentors and admins", `The mentors and admins in ${adminArea ? lgaLabel(adminArea) : "your LGA"} · ${users.length} shown. Members’ accounts aren’t listed here.`)}
        <Card style={adminCardStyle}>
          {title(isSuperAdmin ? "Find an account" : "Find a mentor", isSuperAdmin ? "Search by name or email, or show one kind of account." : "Search your LGA’s mentors and admins by name or email.")}
          {isSuperAdmin ? (
            <Row style={{ gap: 8, flexWrap: "wrap" }}>
              {([["", "All"], ["ADMIN", "Admins"], ["COUNSELLOR", "Mentors"], ["MEMBER", "Members"]] as const).map(([value, label]) => (
                <Chip key={label} label={label} accessibilityRole="tab" selected={roleFilter === value} disabled={usersLoading || anyBusy} onPress={() => { setRoleFilter(value); void searchUsers(search, value); }} />
              ))}
            </Row>
          ) : null}
          <Field label="Search by name or email" value={search} onChangeText={setSearch} placeholder="Enter name or email" optional autoCapitalize="none" autoCorrect={false} returnKeyType="search" />
          <Button title="Search" variant="secondary" loading={usersLoading} disabled={anyBusy} onPress={() => void searchUsers(search)} />
          {searchTerm.current ? <Button title="Clear search" variant="ghost" disabled={usersLoading || anyBusy} onPress={() => { setSearch(""); void searchUsers(""); }} /> : null}
        </Card>
        {visibleItems("users", users).map((user) => {
          // The Super Admin manages every account but their own; an LGA admin only their own LGA's mentors.
          const canManage = user.id !== app.user?.id && (isSuperAdmin || user.role === "COUNSELLOR");
          // Delete: the same accounts, except a Super Admin's.
          const canDelete = canManage && user.role !== "SUPER_ADMIN";
          const userArea = user.role === "ADMIN" ? (user.adminLga ? `${user.adminLga} LGA` : null) : user.role === "COUNSELLOR" ? (user.counsellorProfile?.lga ? `${user.counsellorProfile.lga} LGA` : null) : null;
          const picking = lgaPick?.user.id === user.id ? lgaPick : null;
          const startPick = (role: "ADMIN" | "COUNSELLOR") => setLgaPick({ user, role, value: role === "ADMIN" ? areaKey({ state: user.adminState, lga: user.adminLga }) : areaKey(user.counsellorProfile ?? {}) });
          return (
            <Card key={user.id} style={adminCardStyle}>
              <Row style={{ alignItems: "center", gap: 12 }}>
                <TappableAvatar name={user.displayName || user.email} uri={user.profile?.avatarUrl} size={44} caption={roleLabel(user.role)} />
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={{ color: colors.ink, fontWeight: "800", fontSize: 16 }}>{user.displayName || "Unnamed account"}</Text>
                  <Text style={{ color: colors.muted, fontSize: 14 }}>{user.email}</Text>
                </View>
                {canDelete ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Delete ${user.displayName || user.email}'s account`}
                    disabled={anyBusy}
                    hitSlop={4}
                    onPress={() => void deleteAccount(user)}
                    style={({ pressed }) => ({ width: 44, height: 44, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: colors.errorBg, borderWidth: 1, borderColor: colors.errorSoftBorder, opacity: anyBusy && !isBusy(`delete-${user.id}`) ? 0.5 : pressed ? 0.8 : 1 })}
                  >
                    <Ionicons name={isBusy(`delete-${user.id}`) ? "hourglass-outline" : "trash-outline"} size={20} color={colors.error} />
                  </Pressable>
                ) : null}
              </Row>
              <View style={{ gap: 8 }}>
                <Row style={{ gap: 8, flexWrap: "wrap" }}>
                  <Pill label={roleLabel(user.role)} tone={user.role === "ADMIN" || user.role === "SUPER_ADMIN" ? "green" : "blue"} />
                  {user.role === "ADMIN" || user.role === "COUNSELLOR" ? <Pill label={userArea ?? "No LGA yet"} tone={userArea ? "blue" : "amber"} /> : null}
                  <Pill label={user.status} tone={user.status === "ACTIVE" ? "green" : "red"} />
                  <Pill label={user.emailVerifiedAt ? "Email verified" : "Unverified"} tone={user.emailVerifiedAt ? "green" : "red"} />
                </Row>
                {user.role === "COUNSELLOR" && user.counsellorProfile ? <Text style={{ color: colors.muted, fontSize: 12 }}>Topics: {user.counsellorProfile.topics.map((t) => t.topic.name).join(", ") || "None assigned"}</Text> : null}
                {!isSuperAdmin && user.role === "ADMIN" ? <Text style={{ color: colors.muted, fontSize: 12 }}>A fellow admin of your LGA.</Text> : null}
              </View>
              <Row style={{ flexWrap: "wrap", gap: 8 }}>
                {isSuperAdmin && user.role === "MEMBER" ? <Button size="sm" title="Make mentor" disabled={anyBusy} onPress={() => startPick("COUNSELLOR")} /> : null}
                {isSuperAdmin && user.role === "MEMBER" && user.id !== app.user?.id ? <Button size="sm" title="Make admin" variant="secondary" disabled={anyBusy} onPress={() => startPick("ADMIN")} /> : null}
                {isSuperAdmin && (user.role === "ADMIN" || user.role === "COUNSELLOR") ? <Button size="sm" title={userArea ? "Change LGA" : "Assign LGA"} variant="secondary" disabled={anyBusy} onPress={() => startPick(user.role === "ADMIN" ? "ADMIN" : "COUNSELLOR")} /> : null}
                {canManage && user.role === "COUNSELLOR" ? <Button size="sm" title="Remove mentor role" variant="secondary" loading={isBusy(`role-${user.id}`) && !picking} disabled={anyBusy} onPress={() => void changeRole(user, "MEMBER")} /> : null}
                {canManage && user.role === "COUNSELLOR" ? <Button size="sm" title={user.counsellorProfile?.topics.length ? "Clear all topics" : "Assign all topics"} variant="secondary" loading={isBusy(`topics-${user.id}`)} disabled={anyBusy} onPress={() => void assignAllTopics(user)} /> : null}
                {isSuperAdmin && user.role === "ADMIN" ? <Button size="sm" title="Revoke admin access" variant="danger" loading={isBusy(`role-${user.id}`) && !picking} disabled={anyBusy} onPress={() => void changeRole(user, "MEMBER")} /> : null}
                {canManage && user.status === "ACTIVE" ? <Button size="sm" title="Suspend" variant="dangerSoft" loading={isBusy(`status-${user.id}`)} disabled={anyBusy} onPress={() => void setAccountStatus(user, "SUSPENDED")} /> : null}
                {canManage && user.status === "ACTIVE" ? <Button size="sm" title={user.role === "ADMIN" ? "Close account" : "Deactivate"} variant="dangerSoft" loading={isBusy(`status-${user.id}`)} disabled={anyBusy} onPress={() => void setAccountStatus(user, "DEACTIVATED")} /> : null}
                {canManage && user.status !== "ACTIVE" && user.emailVerifiedAt ? <Button size="sm" title="Reactivate" variant="secondary" loading={isBusy(`status-${user.id}`)} disabled={anyBusy} onPress={() => void setAccountStatus(user, "ACTIVE")} /> : null}
              </Row>
              {picking ? (
                <View style={{ gap: 12, padding: 12, borderRadius: 14, backgroundColor: colors.surfaceSecondary }}>
                  <SelectField
                    label={picking.role === "ADMIN" ? "LGA this admin will manage" : "LGA this mentor will belong to"}
                    value={picking.value}
                    options={lgaOptions}
                    onChange={(value) => setLgaPick({ ...picking, value })}
                    placeholder="Choose an LGA"
                    required
                    helper={picking.role === "ADMIN" ? "An admin sees and manages only this LGA." : "Mentors are matched with members from their own LGA."}
                    disabled={anyBusy}
                  />
                  <Row style={{ gap: 8, flexWrap: "wrap" }}>
                    <Button size="sm" title={picking.role === "ADMIN" ? (user.role === "ADMIN" ? "Move admin" : "Make admin") : (user.role === "COUNSELLOR" ? "Move mentor" : "Make mentor")} loading={isBusy(`role-${user.id}`)} disabled={anyBusy || !areaFromKey(picking.value)} onPress={() => { const area = areaFromKey(picking.value); if (area) void changeRole(user, picking.role, area); }} />
                    <Button size="sm" title="Cancel" variant="ghost" disabled={anyBusy} onPress={() => setLgaPick(null)} />
                  </Row>
                </View>
              ) : null}
              {canManage && user.role === "COUNSELLOR" && user.counsellorProfile ? (
                <View style={{ gap: 8 }}>
                  <Text style={{ color: colors.ink, fontWeight: "700" }}>Availability · {user.counsellorProfile.availability.replace("_", " ").toLowerCase()}</Text>
                  <Row style={{ flexWrap: "wrap", gap: 8 }}>
                    {(["AVAILABLE", "OFFLINE", "ON_LEAVE"] as const).map((value, index) => (
                      <Button size="sm" key={value} title={value === "ON_LEAVE" ? "On leave" : value === "OFFLINE" ? "Offline" : "Available"} variant={index === 0 ? "primary" : index === 1 ? "secondary" : "ghost"} loading={isBusy(`avail-${user.id}`) && user.counsellorProfile?.availability !== value} disabled={anyBusy || user.counsellorProfile?.availability === value} onPress={() => void setCounsellorAvailability(user, value)} />
                    ))}
                  </Row>
                  <Text style={{ color: colors.ink, fontWeight: "700" }}>Manage assigned topics</Text>
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                    {usableTopics.filter((topic) => topic.isActive || user.counsellorProfile?.topics.some((item) => item.topic.id === topic.id)).map((topic) => {
                      const assigned = user.counsellorProfile?.topics.some((item) => item.topic.id === topic.id) ?? false;
                      return (
                        <Pressable key={topic.id} accessibilityRole="checkbox" accessibilityState={{ checked: assigned, disabled: anyBusy }} disabled={anyBusy} onPress={() => void toggleCounsellorTopic(user, topic.id)} style={{ opacity: anyBusy && !isBusy(`topic-${user.id}-${topic.id}`) ? 0.55 : 1 }}>
                          <Pill label={`${assigned ? "✓ " : "+ "}${topic.name}`} tone={assigned ? "green" : "blue"} />
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              ) : null}
            </Card>
          );
        })}
        {renderSectionToggle("users", users.length)}
        {!users.length && !loading ? emptyCard(searchTerm.current ? `No accounts match “${searchTerm.current}”.` : isSuperAdmin ? "No accounts were found." : "No mentors or admins in your LGA yet. Invite a mentor below.") : null}

        {/* ------------------------------------------------ invitations */}
        {h("Invite a mentor", isSuperAdmin ? "Invite someone to become a mentor by email or on WhatsApp, and choose the LGA they will mentor in." : `Invite someone to become a mentor in ${adminArea ? lgaLabel(adminArea) : "your LGA"}, by email or on WhatsApp.`)}
        <InviteCounsellorCard topics={activeTopics} disabled={anyBusy} onInvited={() => void refresh()} lgaOptions={isSuperAdmin ? lgaOptions : undefined} fixedArea={adminArea} />

        </> : null}

        {section === "counselling" ? <>
        {/* ------------------------------------------------ mentor follow-up (accountability) */}
        <View ref={followUpAnchor} collapsable={false}>{h("Mentor follow-up", "Whether mentors are replying to the members they were given, and what they did with appointments.")}</View>
        <MentorFollowUpPanel activity={activity} loading={loading} error={activityError} onRetry={() => void refresh()} areaText={adminArea ? lgaLabel(adminArea) : null} />

        {/* ------------------------------------------------ counsellor requests (legacy) */}
        {/* Only shown while requests remain from before invitations became admin-only (counsellors used to be able
            to share invitations, which then needed approval). New invitations never create requests. */}
        {counsellorRequests.length ? h("Mentor requests", `People who accepted an invitation a mentor shared before invitations became admin-only · ${counsellorRequests.length} waiting for approval.`) : null}
        {counsellorRequests.map((item) => (
          <Card key={item.id} style={adminCardStyle}>
            <Row style={{ gap: 12, alignItems: "flex-start" }}>
              <Avatar name={item.applicant?.displayName || item.applicant?.email} size={44} />
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={{ color: colors.ink, fontWeight: "800" }}>{item.applicant?.displayName || item.inviteeName || "New mentor"}</Text>
                <Text style={{ color: colors.muted, fontSize: 12 }}>{item.applicant?.email}{item.phoneNumber ? ` · WhatsApp +${item.phoneNumber}` : ""}</Text>
                <Text style={{ color: colors.muted, fontSize: 12 }}>Invited by {item.invitedBy?.displayName || item.invitedBy?.email || "a mentor"}{item.acceptedAt ? ` · accepted ${formatDisplayDate(item.acceptedAt)}` : ""}</Text>
                <Text style={{ color: colors.primaryDark, fontSize: 12, fontWeight: "700" }}>Topics: {item.topics.length ? item.topics.map((t) => t.name).join(", ") : "none yet"}</Text>
              </View>
            </Row>
            <Row style={{ flexWrap: "wrap", gap: 8 }}>
              <Button size="sm" title="Approve" icon="checkmark" loading={isBusy(`request-${item.id}`)} disabled={anyBusy} onPress={() => void decideCounsellorRequest(item, true)} />
              <Button size="sm" title="Decline" variant="dangerSoft" disabled={anyBusy} onPress={() => void decideCounsellorRequest(item, false)} />
            </Row>
          </Card>
        ))}

        {/* ------------------------------------------------ appointments */}
        <View ref={appointmentsAnchor} collapsable={false}>{h("Appointment oversight", `${adminArea ? `Appointments of members in ${lgaLabel(adminArea)}. ` : ""}Review appointment requests and their current status · ${appointments.length} records. Members and assigned mentors manage changes.`)}</View>
        {visibleItems("appointments", appointments).map((item) => (
          <Card key={item.id} style={adminCardStyle}>
            <Row style={{ justifyContent: "space-between" }}>
              <Text style={{ color: colors.ink, fontWeight: "800", flex: 1 }}>{item.member.displayName || item.member.email}</Text>
              <Pill label={item.status.replaceAll("_", " ")} tone={item.status === "COMPLETED" ? "green" : item.status === "CANCELLED" || item.status === "NO_SHOW" ? "red" : "amber"} />
            </Row>
            <Text style={{ color: colors.muted, fontSize: 12 }}>{item.topic?.name || "Mentoring"} · {item.counsellor.user.displayName || item.counsellor.user.email}</Text>
            <Text style={{ color: colors.muted }}>{new Date(item.startsAt).toLocaleString()}</Text>
            {(() => {
              // Who confirmed, cancelled or marked it, and anything still waiting on the mentor (Mentor follow-up).
              const followed = activity?.appointments.find((row) => row.id === item.id);
              const detail = followed ? appointmentLine(followed).detail : "";
              return detail ? <Text style={{ color: colors.ink, fontSize: 12, lineHeight: 16 }}>{detail}</Text> : null;
            })()}
          </Card>
        ))}
        {renderSectionToggle("appointments", appointments.length)}
        {!appointments.length && !loading ? emptyCard("No appointment records yet.") : null}

        {/* ------------------------------------------------ discussions */}
        <View ref={unassignedAnchor} collapsable={false}>{h("Unassigned mentoring discussions", `${adminArea ? `Discussions from members in ${lgaLabel(adminArea)}. ` : ""}Assign each to an available mentor${adminArea ? " from your LGA" : " from the member’s LGA"} with the matching topic and the lowest current load · ${unassignedDiscussions.length} awaiting assignment.`)}</View>
        {visibleItems("unassignedDiscussions", unassignedDiscussions).map((item) => (
          <Card key={item.id} style={adminCardStyle}>
            <Text style={{ color: colors.ink, fontWeight: "800" }}>{item.title}</Text>
            <Text style={{ color: colors.muted, fontSize: 12 }}>{item.topic.name} · {item.creator.displayName || item.creator.email} · {item._count.messages} messages</Text>
            <Button title="Auto-assign mentor" loading={isBusy(`assign-${item.id}`)} disabled={anyBusy} onPress={() => void autoAssign(item)} />
          </Card>
        ))}
        {renderSectionToggle("unassignedDiscussions", unassignedDiscussions.length)}
        {!unassignedDiscussions.length && !loading ? emptyCard("There are no unassigned discussions.") : null}

        {/* ------------------------------------------------ ratings */}
        <View ref={ratingsAnchor} collapsable={false}>{h("Mentor rating moderation", `Only approved ratings contribute to public mentor averages · ${pendingRatings.length} awaiting review.`)}</View>
        {visibleItems("pendingRatings", pendingRatings).map((rating) => (
          <Card key={rating.id} style={adminCardStyle}>
            <Text style={{ color: colors.ink, fontWeight: "800" }}>{rating.score}/5 · {rating.counsellor.user.displayName || rating.counsellor.user.email}</Text>
            <Text style={{ color: colors.muted, fontSize: 12 }}>From {rating.author.displayName || rating.author.email} · {rating.discussion?.title || "Appointment rating"}</Text>
            {rating.feedback ? <Text style={{ color: colors.muted }}>{rating.feedback}</Text> : null}
            <Row style={{ gap: 8 }}>
              <Button size="sm" title="Approve" loading={isBusy(`rating-${rating.id}`)} disabled={anyBusy} onPress={() => void moderate(rating, "APPROVED")} />
              <Button size="sm" title="Reject" variant="dangerSoft" disabled={anyBusy} onPress={() => void moderate(rating, "REJECTED")} />
            </Row>
          </Card>
        ))}
        {renderSectionToggle("pendingRatings", pendingRatings.length)}
        {!pendingRatings.length && !loading ? emptyCard("No ratings are waiting for moderation.") : null}

        {/* ------------------------------------------------ topics */}
        <View ref={topicsAnchor} collapsable={false}>{h("Mentoring topic management", isSuperAdmin ? `Create topics, control whether members can select them, or delete them. Topics are shared by every LGA · ${pluralize(usableTopics.length, "topic")}.` : `Topics are shared by every LGA, so only the Super Admin adds or switches them off. Deleting one here removes it for ${adminArea ? lgaLabel(adminArea) : "your LGA"} only. Assign topics to your mentors under Mentors · ${pluralize(usableTopics.length, "topic")}.`)}</View>
        {isSuperAdmin ? <Card style={adminCardStyle}>
          {title("Create a mentoring topic", "Topics help members find the right mentoring support.")}
          <Field label="Topic name" value={newTopic} onChangeText={(v) => { setNewTopic(v); if (topicErrors.name) setTopicErrors((e) => ({ ...e, name: null })); }} placeholder="e.g. Career development" required maxLength={120} error={topicErrors.name} editable={!anyBusy} />
          <Field label="Description" value={description} onChangeText={setDescription} placeholder="What this topic covers" multiline optional maxLength={500} error={topicErrors.description} editable={!anyBusy} />
          <Button title={isBusy("topic-create") ? "Saving…" : "Add topic"} loading={isBusy("topic-create")} disabled={anyBusy} onPress={() => void addTopic()} />
        </Card> : null}
        {visibleItems("topics", usableTopics).map((topic) => (
          <Card key={topic.id} style={adminCardStyle}>
            <Row style={{ justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={{ color: colors.ink, fontWeight: "800" }}>{topic.name}</Text>
                <Text style={{ color: colors.muted, fontSize: 12, lineHeight: 16 }}>{topic.description || "No description"} · {pluralize(topic._count.counsellors, "mentor")} · {pluralize(topic._count.discussions, "discussion")}</Text>
                {topic.removedIn?.length ? <Text style={{ color: colors.warning, fontSize: 12, lineHeight: 16 }}>Deleted by the admin of {topic.removedIn.map((area) => `${area.lga} LGA`).join(", ")}</Text> : null}
              </View>
              <Pill label={topic.isActive ? "Active" : "Inactive"} tone={topic.isActive ? "green" : "red"} />
            </Row>
            <Row style={{ gap: 8 }}>
              {isSuperAdmin ? <Button size="sm" grow title={topic.isActive ? "Deactivate topic" : "Reactivate topic"} variant="secondary" loading={isBusy(`topic-${topic.id}`)} disabled={anyBusy} onPress={() => void toggleTopic(topic)} /> : null}
              <Button size="sm" grow={!isSuperAdmin} title="Delete" icon="trash-outline" variant="dangerSoft" loading={isBusy(`topic-del-${topic.id}`)} disabled={anyBusy} onPress={() => void deleteTopic(topic)} />
            </Row>
          </Card>
        ))}
        {renderSectionToggle("topics", usableTopics.length)}
        {!usableTopics.length && !loading ? emptyCard(isSuperAdmin ? "No mentoring topics yet. Create the first one above." : "No mentoring topics for your LGA yet.") : null}
        {removedTopics.length ? <>
          {title(`Deleted for ${adminArea ? lgaLabel(adminArea) : "your LGA"}`, "Other LGAs still have these topics. Restore one to offer it to your members again.")}
          {removedTopics.map((topic) => (
            <Card key={topic.id} style={adminCardStyle}>
              <Row style={{ justifyContent: "space-between", alignItems: "center", gap: 12 }}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={{ color: colors.ink, fontWeight: "800" }}>{topic.name}</Text>
                  <Text style={{ color: colors.muted, fontSize: 12 }}>Deleted for your LGA</Text>
                </View>
                <Button size="sm" title="Restore" icon="arrow-undo-outline" variant="secondary" loading={isBusy(`topic-restore-${topic.id}`)} disabled={anyBusy} onPress={() => void restoreTopic(topic)} />
              </Row>
            </Card>
          ))}
        </> : null}

        </> : null}

        {section === "resources" ? <>
        {/* ------------------------------------------------ resources */}
        {h("Resource management", `Publish and manage learning resources shown in Explore · ${resources.length} resources.`)}
        <View onLayout={keepY(resourceFormY)}>
          <Card style={adminCardStyle}>
            {title(editingResource ? "Edit resource" : "Create a resource", editingResource ? `Editing “${editingResource.title}”. Changes apply as soon as you save.` : "Add learning content to the Explore section. Fields marked * are required.")}
            <Field label="Resource title" value={resourceForm.title} onChangeText={(v) => setResourceForm((f) => ({ ...f, title: v }))} placeholder="Title" required maxLength={180} error={resourceErrors.title} editable={!anyBusy} />
            <SelectField label="Category" value={resourceForm.category} options={categoryOptions} onChange={(v) => { setResourceForm((f) => ({ ...f, category: v })); setResourceErrors((e) => ({ ...e, category: null })); }} placeholder="Select a category" required error={resourceErrors.category} disabled={anyBusy} />
            <Field label="Reading time (minutes)" value={resourceForm.minutes} onChangeText={(v) => setResourceForm((f) => ({ ...f, minutes: digitsOnly(v).slice(0, 3) }))} placeholder="5" keyboardType="number-pad" required helper={`Whole minutes, ${READ_MINUTES_MIN}–${READ_MINUTES_MAX}.`} error={resourceErrors.minutes} editable={!anyBusy} />
            <Field label="Description" value={resourceForm.description} onChangeText={(v) => setResourceForm((f) => ({ ...f, description: v }))} placeholder="Resource summary" multiline required maxLength={2000} error={resourceErrors.description} editable={!anyBusy} />
            {contentAreaField(resourceForm.area, (area) => setResourceForm((f) => ({ ...f, area })))}
            <AudienceField value={resourceForm.audience} onChange={(audience) => setResourceForm((f) => ({ ...f, audience }))} categories={membershipCategories} suggested={DEFAULT_AUDIENCE.resource} loading={loading} disabled={anyBusy} />
            <ImageUploadField label="Cover image" picked={resourceImage} existingUrl={editingResource?.imageUrl} existingRemoved={resourceRemoveImage} onPick={(image) => { setResourceImage(image); setResourceRemoveImage(false); }} onRemove={() => { if (resourceImage) setResourceImage(null); else setResourceRemoveImage(true); }} disabled={anyBusy} />
            <Button title={isBusy("resource-save") ? (resourceImage ? "Uploading and saving…" : "Saving…") : editingResource ? "Save changes" : "Publish resource"} loading={isBusy("resource-save")} disabled={anyBusy} onPress={() => void submitResource()} />
            {editingResource ? <Button title="Cancel editing" variant="ghost" disabled={anyBusy} onPress={resetResourceForm} /> : null}
          </Card>
        </View>
        {visibleItems("resources", resources).map((item) => (
          <Card key={item.id} style={adminCardStyle}>
            {itemHeader(item.title, `${item.category} · ${item.readTime}${contentAreaLabel(item)}`, item.isActive, item.imageUrl, "Published", "Unpublished", "book-outline", audienceLabel(audienceOf(item), membershipCategories))}
            <Row style={{ flexWrap: "wrap", gap: 8 }}>
              <Button size="sm" title="Edit" variant="secondary" disabled={anyBusy} onPress={() => editResource(item)} />
              <Button size="sm" title={item.isActive ? "Unpublish" : "Publish"} variant="secondary" loading={isBusy(`resource-${item.id}`)} disabled={anyBusy} onPress={() => void toggleResource(item)} />
              <Button size="sm" title="Delete" variant="danger" loading={isBusy(`resource-del-${item.id}`)} disabled={anyBusy} onPress={() => void deleteResource(item)} />
            </Row>
          </Card>
        ))}
        {renderSectionToggle("resources", resources.length)}
        {!resources.length && !loading ? emptyCard("No resources yet. Use the form above to publish the first one.") : null}

        </> : null}

        {section === "scholarships" ? <>
        {/* ------------------------------------------------ scholarships */}
        {h("Scholarship management", `Publish verified opportunities and manage their visibility · ${scholarships.length} listings.`)}
        <View onLayout={keepY(scholarshipFormY)}>
          <Card style={adminCardStyle}>
            {title(editingScholarship ? "Edit scholarship" : "Create a scholarship listing", editingScholarship ? `Editing “${editingScholarship.title}”.` : "Publish an opportunity with clear eligibility and deadline details. Fields marked * are required.")}
            <Field label="Scholarship title" value={scholarshipForm.title} onChangeText={(v) => setScholarshipForm((f) => ({ ...f, title: v }))} placeholder="Title" required maxLength={180} error={scholarshipErrors.title} editable={!anyBusy} />
            <Field label="Provider" value={scholarshipForm.provider} onChangeText={(v) => setScholarshipForm((f) => ({ ...f, provider: v }))} placeholder="Provider organisation" required maxLength={180} error={scholarshipErrors.provider} editable={!anyBusy} />
            <SelectField label="Eligible level" value={scholarshipForm.level} options={levelOptions} onChange={(v) => { setScholarshipForm((f) => ({ ...f, level: v })); setScholarshipErrors((e) => ({ ...e, level: null })); }} placeholder="Select a level" required error={scholarshipErrors.level} disabled={anyBusy} />
            <DatePickerField label="Application deadline" value={scholarshipForm.deadline} onChange={(v) => { setScholarshipForm((f) => ({ ...f, deadline: v })); setScholarshipErrors((e) => ({ ...e, deadline: null })); }} minDate={editingScholarship && scholarshipForm.deadline === toDateString(new Date(editingScholarship.deadline)) ? undefined : today} maxDate={`${new Date().getFullYear() + 10}-12-31`} required error={scholarshipErrors.deadline} disabled={anyBusy} helper={scholarshipForm.deadline ? `Closes at the end of ${formatDisplayDate(scholarshipForm.deadline)}.` : undefined} />
            <Field label="Eligibility" value={scholarshipForm.eligibility} onChangeText={(v) => setScholarshipForm((f) => ({ ...f, eligibility: v }))} placeholder="Eligibility requirements" multiline required maxLength={2000} error={scholarshipErrors.eligibility} editable={!anyBusy} />
            <Field label="Description" value={scholarshipForm.description} onChangeText={(v) => setScholarshipForm((f) => ({ ...f, description: v }))} placeholder="Opportunity details" multiline required maxLength={2000} error={scholarshipErrors.description} editable={!anyBusy} />
            <Field label="Official link" optional value={scholarshipForm.applyUrl} onChangeText={(v) => { setScholarshipForm((f) => ({ ...f, applyUrl: v })); setScholarshipErrors((e) => ({ ...e, applyUrl: null })); }} placeholder="https://…" keyboardType="url" autoCapitalize="none" autoCorrect={false} maxLength={2048} helper="Where members can read more or apply. Shown as an Apply button." error={scholarshipErrors.applyUrl} editable={!anyBusy} />
            {contentAreaField(scholarshipForm.area, (area) => setScholarshipForm((f) => ({ ...f, area })))}
            <AudienceField value={scholarshipForm.audience} onChange={(audience) => setScholarshipForm((f) => ({ ...f, audience }))} categories={membershipCategories} suggested={DEFAULT_AUDIENCE.scholarship} loading={loading} disabled={anyBusy} />
            <ImageUploadField label="Scholarship image" picked={scholarshipImage} existingUrl={editingScholarship?.imageUrl} existingRemoved={scholarshipRemoveImage} onPick={(image) => { setScholarshipImage(image); setScholarshipRemoveImage(false); }} onRemove={() => { if (scholarshipImage) setScholarshipImage(null); else setScholarshipRemoveImage(true); }} disabled={anyBusy} />
            <Button title={isBusy("scholarship-save") ? (scholarshipImage ? "Uploading and saving…" : "Saving…") : editingScholarship ? "Save changes" : "Publish scholarship"} loading={isBusy("scholarship-save")} disabled={anyBusy} onPress={() => void submitScholarship()} />
            {editingScholarship ? <Button title="Cancel editing" variant="ghost" disabled={anyBusy} onPress={resetScholarshipForm} /> : null}
          </Card>
        </View>
        {visibleItems("scholarships", scholarships).map((item) => (
          <Card key={item.id} style={adminCardStyle}>
            {itemHeader(item.title, `${item.provider} · ${item.level} · Deadline ${formatDisplayDate(item.deadline)}${contentAreaLabel(item)}`, item.isActive, item.imageUrl, "Published", "Unpublished", "school-outline", audienceLabel(audienceOf(item), membershipCategories))}
            <Row style={{ flexWrap: "wrap", gap: 8 }}>
              <Button size="sm" title="Edit" variant="secondary" disabled={anyBusy} onPress={() => editScholarship(item)} />
              <Button size="sm" title={item.isActive ? "Unpublish" : "Publish"} variant="secondary" loading={isBusy(`scholarship-${item.id}`)} disabled={anyBusy} onPress={() => void toggleScholarship(item)} />
              <Button size="sm" title="Delete" variant="danger" loading={isBusy(`scholarship-del-${item.id}`)} disabled={anyBusy} onPress={() => void deleteScholarship(item)} />
            </Row>
          </Card>
        ))}
        {renderSectionToggle("scholarships", scholarships.length)}
        {!scholarships.length && !loading ? emptyCard("No scholarships yet. Use the form above to publish the first one.") : null}

        </> : null}

        {section === "grants" ? <>
        {/* ------------------------------------------------ grants */}
        {h("Grant management", `Publish grants for working members and choose exactly who sees each one · ${grants.length} listings.`)}
        <View onLayout={keepY(grantFormY)}>
          <Card style={adminCardStyle}>
            {title(editingGrant ? "Edit grant" : "Create a grant listing", editingGrant ? `Editing “${editingGrant.title}”.` : "Publish a grant with clear eligibility and, if it has one, a closing date. Fields marked * are required.")}
            <Field label="Grant title" value={grantForm.title} onChangeText={(v) => setGrantForm((f) => ({ ...f, title: v }))} placeholder="Title" required maxLength={180} error={grantErrors.title} editable={!anyBusy} />
            <Field label="Provider" value={grantForm.provider} onChangeText={(v) => setGrantForm((f) => ({ ...f, provider: v }))} placeholder="Organisation offering the grant" required maxLength={180} error={grantErrors.provider} editable={!anyBusy} />
            <Field label="Amount" optional value={grantForm.amount} onChangeText={(v) => setGrantForm((f) => ({ ...f, amount: v }))} placeholder="e.g. Up to ₦500,000" maxLength={120} error={grantErrors.amount} editable={!anyBusy} />
            <DatePickerField label="Application deadline" optional value={grantForm.deadline} onChange={(v) => { setGrantForm((f) => ({ ...f, deadline: v })); setGrantErrors((e) => ({ ...e, deadline: null })); }} minDate={editingGrant?.deadline && grantForm.deadline === toDateString(new Date(editingGrant.deadline)) ? undefined : today} maxDate={`${new Date().getFullYear() + 10}-12-31`} error={grantErrors.deadline} disabled={anyBusy} helper={grantForm.deadline ? `Closes at the end of ${formatDisplayDate(grantForm.deadline)}.` : "Leave empty for a grant that is open all year."} />
            {grantForm.deadline ? <Button title="Remove deadline (open all year)" variant="ghost" size="sm" disabled={anyBusy} onPress={() => setGrantForm((f) => ({ ...f, deadline: "" }))} /> : null}
            <Field label="Who can apply" value={grantForm.eligibility} onChangeText={(v) => setGrantForm((f) => ({ ...f, eligibility: v }))} placeholder="Eligibility requirements" multiline required maxLength={2000} error={grantErrors.eligibility} editable={!anyBusy} />
            <Field label="Description" value={grantForm.description} onChangeText={(v) => setGrantForm((f) => ({ ...f, description: v }))} placeholder="What the grant pays for and how to apply" multiline required maxLength={2000} error={grantErrors.description} editable={!anyBusy} />
            <Field label="Official link" optional value={grantForm.applyUrl} onChangeText={(v) => { setGrantForm((f) => ({ ...f, applyUrl: v })); setGrantErrors((e) => ({ ...e, applyUrl: null })); }} placeholder="https://…" keyboardType="url" autoCapitalize="none" autoCorrect={false} maxLength={2048} helper="Where members can read more or apply. Shown as an Apply button." error={grantErrors.applyUrl} editable={!anyBusy} />
            {contentAreaField(grantForm.area, (area) => setGrantForm((f) => ({ ...f, area })))}
            <AudienceField value={grantForm.audience} onChange={(audience) => setGrantForm((f) => ({ ...f, audience }))} categories={membershipCategories} suggested={DEFAULT_AUDIENCE.grant} loading={loading} disabled={anyBusy} />
            <ImageUploadField label="Grant image" picked={grantImage} existingUrl={editingGrant?.imageUrl} existingRemoved={grantRemoveImage} onPick={(image) => { setGrantImage(image); setGrantRemoveImage(false); }} onRemove={() => { if (grantImage) setGrantImage(null); else setGrantRemoveImage(true); }} disabled={anyBusy} />
            <Button title={isBusy("grant-save") ? (grantImage ? "Uploading and saving…" : "Saving…") : editingGrant ? "Save changes" : "Publish grant"} loading={isBusy("grant-save")} disabled={anyBusy} onPress={() => void submitGrant()} />
            {editingGrant ? <Button title="Cancel editing" variant="ghost" disabled={anyBusy} onPress={resetGrantForm} /> : null}
          </Card>
        </View>
        {visibleItems("grants", grants).map((item) => (
          <Card key={item.id} style={adminCardStyle}>
            {itemHeader(item.title, `${item.provider}${item.amount ? ` · ${item.amount}` : ""} · ${item.deadline ? `Deadline ${formatDisplayDate(item.deadline)}` : "Open all year"}${contentAreaLabel(item)}`, item.isActive, item.imageUrl, "Published", "Unpublished", "cash-outline", audienceLabel(audienceOf(item), membershipCategories))}
            <Row style={{ flexWrap: "wrap", gap: 8 }}>
              <Button size="sm" title="Edit" variant="secondary" disabled={anyBusy} onPress={() => editGrant(item)} />
              <Button size="sm" title={item.isActive ? "Unpublish" : "Publish"} variant="secondary" loading={isBusy(`grant-${item.id}`)} disabled={anyBusy} onPress={() => void toggleGrant(item)} />
              <Button size="sm" title="Delete" variant="danger" loading={isBusy(`grant-del-${item.id}`)} disabled={anyBusy} onPress={() => void deleteGrant(item)} />
            </Row>
          </Card>
        ))}
        {renderSectionToggle("grants", grants.length)}
        {!grants.length && !loading ? emptyCard("No grants yet. Use the form above to publish the first one.") : null}

        </> : null}

        {section === "platform" ? <>
        {/* ------------------------------------------------ service areas */}
        {isSuperAdmin
          ? h("LGA / LCDA access management", `Sign-up is open only where both the LGA and the LCDA are switched on (the LGAs that have partnered with Dabyles). Changes appear in registration immediately · ${new Set(serviceAreas.map((a) => `${a.state}::${a.lga}`)).size} LGAs, ${serviceAreas.length} LCDAs, ${serviceAreas.filter((a) => a.isActive).length} enabled.`)
          : h("LCDA management", `The LCDAs in ${adminArea ? lgaLabel(adminArea) : "your LGA"}: add, rename, enable, disable or remove them. Changes appear in registration immediately · ${serviceAreas.length} LCDAs, ${serviceAreas.filter((a) => a.isActive).length} enabled.`)}
        {!isSuperAdmin ? (
          <Card style={{ ...adminCardStyle, flexDirection: "row", gap: 12, alignItems: "center", backgroundColor: colors.brandSurface }}>
            <IconBadge icon="lock-closed-outline" size={32} />
            <Text style={{ color: colors.ink, flex: 1, fontSize: 14, lineHeight: 20 }}>Only the Super Admin (Dabyles) adds an LGA, switches a whole LGA on or off, or removes one.{serviceAreas.length && serviceAreas.every((a) => a.lgaActive === false) ? " Your LGA is switched off at the moment, so members can’t sign up there yet." : ""}</Text>
          </Card>
        ) : null}
        <View onLayout={(event: LayoutChangeEvent) => { areaFormY.current = event.nativeEvent.layout.y; }}>
          <Card style={adminCardStyle}>
            {title(renamingLga ? "Rename LGA" : editingArea ? "Edit LCDA" : "Add an LCDA", renamingLga ? `Renaming ${renamingLga.lga}. Every LCDA, admin, mentor and member in it moves to the new name.` : editingArea ? `Editing ${editingArea.lcda}.` : isSuperAdmin ? "Add an LCDA to an existing LGA, or create a new LGA. Fields marked * are required." : `Add an LCDA to ${adminArea ? lgaLabel(adminArea) : "your LGA"}.`)}
            {renamingLga ? (
              <Field label="New LGA name" value={areaForm.newLga} onChangeText={(v) => { setAreaForm((f) => ({ ...f, newLga: v })); setAreaErrors((e) => ({ ...e, newLga: null })); }} placeholder="LGA name" required maxLength={100} error={areaErrors.newLga} editable={!anyBusy} />
            ) : !isSuperAdmin ? (
              <Field label="LCDA name" value={areaForm.lcda} onChangeText={(v) => { setAreaForm((f) => ({ ...f, lcda: v })); setAreaErrors((e) => ({ ...e, lcda: null })); }} placeholder="e.g. Ijede LCDA" required maxLength={120} error={areaErrors.lcda} editable={!anyBusy} />
            ) : (
              <>
                <SelectField label="State" value={areaForm.state} options={toOptions(Array.from(new Set(["Lagos", ...serviceAreas.map((a) => a.state)])))} onChange={(v) => setAreaForm((f) => ({ ...f, state: v, lga: "" }))} required error={areaErrors.state} disabled={anyBusy} />
                <SelectField label="LGA" value={areaForm.lga} options={[...toOptions(Array.from(new Set(serviceAreas.filter((a) => a.state === areaForm.state).map((a) => a.lga)))), { label: "+ Add a new LGA", value: NEW_LGA }]} onChange={(v) => { setAreaForm((f) => ({ ...f, lga: v })); setAreaErrors((e) => ({ ...e, lga: null })); }} placeholder="Select an LGA" required error={areaErrors.lga} disabled={anyBusy} />
                {areaForm.lga === NEW_LGA ? <Field label="New LGA name" value={areaForm.newLga} onChangeText={(v) => { setAreaForm((f) => ({ ...f, newLga: v })); setAreaErrors((e) => ({ ...e, newLga: null })); }} placeholder="e.g. Ikeja" required maxLength={100} error={areaErrors.newLga} editable={!anyBusy} /> : null}
                <Field label="LCDA name" value={areaForm.lcda} onChangeText={(v) => { setAreaForm((f) => ({ ...f, lcda: v })); setAreaErrors((e) => ({ ...e, lcda: null })); }} placeholder="e.g. Ojodu LCDA" required maxLength={120} error={areaErrors.lcda} editable={!anyBusy} />
              </>
            )}
            <Button title={isBusy("area-save") ? "Saving…" : renamingLga ? "Rename LGA" : editingArea ? "Save changes" : "Add LCDA"} loading={isBusy("area-save")} disabled={anyBusy} onPress={() => void submitArea()} />
            {renamingLga || editingArea ? <Button title="Cancel" variant="ghost" disabled={anyBusy} onPress={resetAreaForm} /> : null}
          </Card>
        </View>
        {serviceAreas.length > 8 ? <Field label="Find an LGA or LCDA" value={areaSearch} onChangeText={setAreaSearch} placeholder="Search" optional autoCapitalize="none" autoCorrect={false} /> : null}
        {(() => {
          const term = areaSearch.trim().toLowerCase();
          const groups = new Map<string, { state: string; lga: string; items: ServiceAreaRecord[] }>();
          for (const area of serviceAreas) {
            const key = `${area.state}::${area.lga}`;
            const group = groups.get(key) ?? { state: area.state, lga: area.lga, items: [] };
            group.items.push(area);
            groups.set(key, group);
          }
          const list = [...groups.values()].filter((g) => !term || g.lga.toLowerCase().includes(term) || g.items.some((i) => i.lcda.toLowerCase().includes(term)));
          return <>
            {visibleItems("serviceAreas", list).map((group) => {
              const key = `${group.state}::${group.lga}`;
              const enabled = group.items.filter((i) => i.isActive).length;
              // The Super Admin's switch for the whole LGA (older servers don't send it: fall back to the LCDAs).
              const lgaOn = group.items[0]?.lgaActive ?? enabled > 0;
              const open = !!openLgas[key] || !!term || !isSuperAdmin;
              return (
                <Card key={key} style={adminCardStyle}>
                  <Row style={{ justifyContent: "space-between" }}>
                    <View style={{ flex: 1, gap: 4 }}>
                      <Text style={{ color: colors.ink, fontWeight: "800" }}>{group.lga}</Text>
                      <Text style={{ color: colors.muted, fontSize: 12 }}>{group.state} · {lgaOn ? "LGA switched on" : "LGA switched off"} · {enabled} of {group.items.length} LCDAs enabled</Text>
                    </View>
                    <Pill label={!lgaOn || enabled === 0 ? "Closed" : enabled === group.items.length ? "Open" : "Partly open"} tone={!lgaOn || enabled === 0 ? "red" : enabled === group.items.length ? "green" : "amber"} />
                  </Row>
                  <Row style={{ flexWrap: "wrap", gap: 8 }}>
                    {isSuperAdmin ? <Button size="sm" title={open ? "Hide LCDAs" : "Show LCDAs"} variant="secondary" disabled={anyBusy} onPress={() => setOpenLgas((c) => ({ ...c, [key]: !c[key] }))} /> : null}
                    {isSuperAdmin ? <>
                    <Button size="sm" title={lgaOn ? "Switch LGA off" : "Switch LGA on"} variant={lgaOn ? "secondary" : "primary"} loading={isBusy(`lga-${group.state}-${group.lga}`)} disabled={anyBusy} onPress={() => void toggleLga(group.state, group.lga, !lgaOn)} />
                    <Button size="sm" title="Rename LGA" variant="secondary" disabled={anyBusy} onPress={() => startRenameLga(group.state, group.lga)} />
                    {enabled === 0 ? <Button size="sm" title="Delete LGA" variant="danger" loading={isBusy(`lga-del-${group.state}-${group.lga}`)} disabled={anyBusy} onPress={() => void deleteLga(group.state, group.lga, group.items.length)} /> : null}
                    </> : null}
                  </Row>
                  {open ? group.items.filter((i) => !term || group.lga.toLowerCase().includes(term) || i.lcda.toLowerCase().includes(term)).map((area) => (
                    <View key={area.id} style={{ gap: 8, paddingTop: 12, borderTopWidth: 1, borderTopColor: colors.divider }}>
                      <Row style={{ justifyContent: "space-between" }}>
                        <Text style={{ color: colors.ink, fontWeight: "700", flex: 1 }}>{area.lcda}</Text>
                        <Pill label={area.isActive ? "Available" : "Disabled"} tone={area.isActive ? "green" : "red"} />
                      </Row>
                      {isSuperAdmin || adminArea ? <Row style={{ flexWrap: "wrap", gap: 8 }}>
                        <Button size="sm" title="Edit" variant="secondary" disabled={anyBusy} onPress={() => editArea(area)} />
                        <Button size="sm" title={area.isActive ? "Disable" : "Enable"} variant="secondary" loading={isBusy(`area-${area.id}`)} disabled={anyBusy} onPress={() => void toggleServiceArea(area)} />
                        {!area.isActive ? <Button size="sm" title="Delete" variant="danger" loading={isBusy(`area-del-${area.id}`)} disabled={anyBusy} onPress={() => void deleteArea(area)} /> : null}
                      </Row> : null}
                    </View>
                  )) : null}
                </Card>
              );
            })}
            {renderSectionToggle("serviceAreas", list.length)}
            {term && !list.length ? emptyCard(`Nothing matches “${areaSearch.trim()}”.`) : null}
          </>;
        })()}
        {!serviceAreas.length && !loading ? emptyCard(isSuperAdmin ? "No service areas are configured. Add the first LCDA above." : "Your LGA has no LCDAs yet. Add the first one above.") : null}

        {/* ------------------------------------------------ appearance */}
        {h("Appearance", "Light or dark mode for this phone.")}
        <AppearanceSetting style={adminCardStyle} />

        {/* ------------------------------------------------ policies */}
        {h("Policy & Guidelines", "The Terms & Conditions and User Policy Pack, opened from profiles, the mentor workspace and sign-up. New members accept it when they register.")}
        <Card style={adminCardStyle}>
          <Button title="Open Policy & Guidelines" icon="document-text-outline" variant="secondary" onPress={() => router.push("/policies")} />
        </Card>

        {/* ------------------------------------------------ audit */}
        {h("Administrative audit trail", `${adminArea ? `Actions by the admins of ${lgaLabel(adminArea)}. ` : ""}Recent account, topic, content, appointment and moderation actions · ${auditLogs.length} entries.`)}
        {visibleItems("auditLogs", auditLogs).map((log) => (
          <Card key={log.id} style={adminCardStyle}>
            <Text style={{ color: colors.ink, fontWeight: "800" }}>{mentorWording(log.action.replaceAll("_", " "))}</Text>
            {/* What it was about: whose account, what changed from and to, which item. */}
            {auditSummary(log) ? <Text style={{ color: colors.ink, fontSize: 14, lineHeight: 20 }}>{auditSummary(log)}</Text> : null}
            <Text style={{ color: colors.muted, fontSize: 12 }}>By {log.actor?.displayName || log.actor?.email || "System"} · {mentorWording(log.entityType)}{log.entityId ? ` · ${log.entityId}` : ""}</Text>
            <Text style={{ color: colors.muted, fontSize: 12 }}>{new Date(log.createdAt).toLocaleString()}</Text>
          </Card>
        ))}
        {renderSectionToggle("auditLogs", auditLogs.length)}
        {!auditLogs.length && !loading ? emptyCard("No administrative actions have been recorded yet.") : null}
        </> : null}

        <Text style={{ color: colors.muted, fontSize: 12, lineHeight: 16 }}>
          Sensitive member wellbeing entries are not exposed in this dashboard. Discussion access is restricted to the member, their assigned mentor and authorised administrators.
        </Text>
      </Screen>
      <Toast toast={toast} onDismiss={hideToast} />
    </View>
  );
}