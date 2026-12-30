
import Constants from "expo-constants";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { File } from "expo-file-system";
import { fetch as expoFetch } from "expo/fetch";

const TOKEN_KEY = "mentorship-plus-access-token-v1";
const REFRESH_KEY = "mentorship-plus-refresh-token-v1";
/**
 * How long to wait for the server. The API runs on Render's free plan, which puts it to sleep after 15 minutes
 * without traffic and takes about a minute to wake on the next request. 15 seconds cut that wake-up short, so the
 * first sign-in after a quiet spell failed with "Fetch request has been canceled". A phone with no connection
 * still fails at once; only a slow server makes a request wait this long.
 */
const REQUEST_TIMEOUT_MS = 75_000;
export const SLOW_SERVER_HINT_MS = 8_000;

function resolveBaseUrl(): string {
  const configured = process.env.EXPO_PUBLIC_API_URL?.trim();

  if (configured) {
    return configured.replace(/\/+$/, "");
  }

  // A development client may use the machine running Expo. A standalone
  // build must never silently target localhost (which would be the phone).
  if (!__DEV__) {
    return "";
  }

  const hostUri = Constants.expoConfig?.hostUri;
  const host = hostUri?.split(":")[0];

  return host ? `http://${host}:4000/api/v1` : "http://localhost:4000/api/v1";
}

export const API_BASE_URL = resolveBaseUrl();

function requireApiBaseUrl(): string {
  if (!API_BASE_URL) {
    throw new Error(
      "The Mentorship+ server address is not configured for this build. Configure EXPO_PUBLIC_API_URL in the EAS environment and rebuild the app.",
    );
  }

  if (!__DEV__) {
    if (!/^https:\/\//i.test(API_BASE_URL)) {
      throw new Error("The production Mentorship+ API address must use HTTPS.");
    }

    if (/^https?:\/\/(localhost|127(?:\.\d{1,3}){3}|0\.0\.0\.0)(:\d+)?(?:\/|$)/i.test(API_BASE_URL)) {
      throw new Error("This production build is pointing to localhost. Configure the live Render API URL and rebuild.");
    }
  }

  return API_BASE_URL;
}

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export type ApiUser = {
  id: string;
  email: string;
  role: "MEMBER" | "COUNSELLOR" | "ADMIN" | "SUPER_ADMIN" | string;
  status: string;
  displayName: string | null;
  emailVerifiedAt?: string | null;
  /** Null until the person has dismissed the one-time welcome. */
  welcomeSeenAt?: string | null;
  /** The LGA an Admin manages (null for everyone else; the Super Admin manages every LGA). Missing from older API versions. */
  adminState?: string | null;
  adminLga?: string | null;
  profile?: {
    avatarUrl?: string | null;
    phoneNumber?: string | null;
    dateOfBirth?: string | null;
    stateOfResidence?: string | null;
    lga?: string | null;
    lcda?: string | null;
    school?: string | null;
    /** National Identification Number (11 digits). Collected, not verified. */
    nin?: string | null;
    category?: {
      id: string;
      name: string;
      slug: string;
    } | null;
    subcategory?: {
      id: string;
      name: string;
      slug: string;
    } | null;
  } | null;
};

export type MembershipCategory = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  subcategories: {
    id: string;
    name: string;
    slug: string;
    description: string | null;
  }[];
};

function extractErrorMessage(
  body: unknown,
  fallback: string,
): string {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return fallback;
  }

  const payload = body as Record<string, unknown>;
  const candidate = payload.message ?? payload.error;

  if (typeof candidate === "string" && candidate.trim()) {
    return candidate;
  }

  if (Array.isArray(candidate)) {
    const messages = candidate.filter(
      (item): item is string => typeof item === "string",
    );

    if (messages.length) {
      return messages.join("\n");
    }
  }

  if (candidate && typeof candidate === "object") {
    const nested = candidate as Record<string, unknown>;

    if (typeof nested.message === "string") {
      return nested.message;
    }
  }

  return fallback;
}

async function parseResponseBody(response: Response): Promise<unknown> {
  const rawBody = await response.text();

  if (!rawBody) return {};

  try {
    return JSON.parse(rawBody);
  } catch {
    return { message: rawBody };
  }
}

async function sendRequest<T>(
  path: string,
  init: RequestInit = {},
  authenticated = false,
): Promise<T> {
  const baseUrl = requireApiBaseUrl();
  const token = authenticated
    ? await AsyncStorage.getItem(TOKEN_KEY)
    : null;

  const controller = new AbortController();
  const timeout = setTimeout(
    () => controller.abort(),
    REQUEST_TIMEOUT_MS,
  );

  let response: Response;

  try {
    const requestUrl = `${baseUrl}${path.startsWith("/") ? path : `/${path}`}`;
    response = await expoFetch(
      requestUrl,
      {
        ...init,
        signal: controller.signal,
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(init.headers || {}),
        },
      },
    );
  } catch (error) {
    // Our own time limit ran out. expo/fetch reports this as "Fetch request has been canceled", not as an
    // AbortError, so check the signal rather than the error's name.
    if (controller.signal.aborted || (error instanceof Error && error.name === "AbortError")) {
      throw new Error(
        "The Mentorship+ server took too long to respond. If nobody has used it for a while, it can take about a minute to start up. Please try again in a moment.",
      );
    }

    const detail =
      error instanceof Error
        ? `${error.name}: ${error.message}`
        : String(error);

    // A warning, not an error: in development an error opens a red screen for something as ordinary as being offline.
    console.warn("[API Request] Network request failed", {
      url: `${baseUrl}${path.startsWith("/") ? path : `/${path}`}`,
      method: init.method ?? "GET",
      error: detail,
    });

    // The technical detail (address, error type) goes to the log above, not in front of the person.
    throw new Error("Couldn't reach Mentorship+. Check your internet connection and try again.");
  } finally {
    clearTimeout(timeout);
  }

  const body = await parseResponseBody(response);

  if (!response.ok) {
    throw new ApiError(
      extractErrorMessage(
        body,
        "We couldn't complete that request. Please try again.",
      ),
      response.status,
    );
  }

  return body as T;
}

let renewing: Promise<boolean> | null = null;

/** Exchanges the stored refresh token for a new access token. Concurrent callers share one attempt. */
function renewSession(): Promise<boolean> {
  if (!renewing) {
    renewing = (async () => {
      const refreshToken = await AsyncStorage.getItem(REFRESH_KEY);
      if (!refreshToken) return false;
      try {
        const result = await sendRequest<{ accessToken: string; refreshToken: string }>(
          "/auth/refresh",
          { method: "POST", body: JSON.stringify({ refreshToken }) },
          false,
        );
        await AsyncStorage.multiSet([[TOKEN_KEY, result.accessToken], [REFRESH_KEY, result.refreshToken]]);
        return true;
      } catch (error) {
        // A rejected refresh token means the session is over. A network failure keeps it for the next try.
        if (error instanceof ApiError && error.status === 401) await AsyncStorage.multiRemove([TOKEN_KEY, REFRESH_KEY]);
        return false;
      }
    })().finally(() => { renewing = null; });
  }
  return renewing;
}

/** Sends an API request. If the short-lived access token has expired, the session is renewed once and the request retried. */
export async function apiRequest<T>(
  path: string,
  init: RequestInit = {},
  authenticated = false,
): Promise<T> {
  try {
    return await sendRequest<T>(path, init, authenticated);
  } catch (error) {
    if (authenticated && error instanceof ApiError && error.status === 401 && (await renewSession())) {
      return sendRequest<T>(path, init, true);
    }
    throw error;
  }
}

export async function apiLogin(
  email: string,
  password: string,
): Promise<ApiUser> {
  const result = await apiRequest<{
    accessToken: string;
    refreshToken?: string;
    user: ApiUser;
  }>("/auth/login", {
    method: "POST",
    body: JSON.stringify({
      email: email.trim().toLowerCase(),
      password,
    }),
  });

  if (!result?.accessToken || !result?.user?.id || !result?.user?.role) {
    throw new Error("The server returned an incomplete sign-in response.");
  }

  await AsyncStorage.setItem(TOKEN_KEY, result.accessToken);
  if (result.refreshToken) await AsyncStorage.setItem(REFRESH_KEY, result.refreshToken);
  else await AsyncStorage.removeItem(REFRESH_KEY);

  return result.user;
}

export async function apiRegister(input: {
  email: string;
  password: string;
  displayName: string;
  phoneNumber: string;
  dateOfBirth: string;
  stateOfResidence: string;
  lga: string;
  lcda: string;
  school?: string;
  /** Optional (December 2026 review). */
  nin?: string;
  categoryId: string;
  subcategoryId: string;
  /** The policy version the person accepted at sign-up (both statements ticked). */
  acceptedPolicyVersion: string;
  /** Optional: the code of the friend who invited them (Refer a friend). */
  referralCode?: string;
}) {
  return apiRequest<{ message: string }>("/auth/register", {
    method: "POST",
    body: JSON.stringify({
      ...input,
      email: input.email.trim().toLowerCase(),
    }),
  });
}

export async function apiLogout(): Promise<void> {
  const refreshToken = await AsyncStorage.getItem(REFRESH_KEY);
  // Sign-out must always work on the device, so the server call is best effort.
  if (refreshToken) {
    await sendRequest("/auth/logout", { method: "POST", body: JSON.stringify({ refreshToken }) }, false).catch(() => undefined);
  }
  await AsyncStorage.multiRemove([TOKEN_KEY, REFRESH_KEY]);
}

export async function apiMe(): Promise<ApiUser> {
  return apiRequest<ApiUser>("/auth/me", {}, true);
}

export async function apiGetMembershipCategories(): Promise<
  MembershipCategory[]
> {
  const result = await apiRequest<{
    categories: MembershipCategory[];
  }>("/membership/categories");

  return result.categories;
}

export async function apiVerifyEmail(
  token: string,
): Promise<{ message: string }> {
  return apiRequest<{ message: string }>("/auth/verify-email", {
    method: "POST",
    body: JSON.stringify({ token: token.trim() }),
  });
}

export async function apiRequestPasswordReset(
  email: string,
): Promise<{ message: string }> {
  return apiRequest<{ message: string }>("/auth/forgot-password", {
    method: "POST",
    body: JSON.stringify({
      email: email.trim().toLowerCase(),
    }),
  });
}

export async function apiResetPassword(
  token: string,
  newPassword: string,
): Promise<{ message: string }> {
  return apiRequest<{ message: string }>("/auth/reset-password", {
    method: "POST",
    body: JSON.stringify({
      token: token.trim(),
      newPassword,
    }),
  });
}

export async function apiResendVerification(
  email: string,
): Promise<{ message: string }> {
  return apiRequest<{ message: string }>(
    "/auth/resend-verification",
    {
      method: "POST",
      body: JSON.stringify({
        email: email.trim().toLowerCase(),
      }),
    },
  );
}

async function uploadImageFileOnce(
  path: string,
  uri: string,
  options: { responseKey: string; sessionMessage: string; noFileMessage: string; label: string },
): Promise<string> {
  const token = await AsyncStorage.getItem(TOKEN_KEY);

  if (!token) {
    throw new ApiError(options.sessionMessage, 401);
  }

  if (!uri) {
    throw new Error(options.noFileMessage);
  }

  const baseUrl = requireApiBaseUrl();
  const controller = new AbortController();
  // 90 seconds: a 5 MB photo over a slow mobile connection can take well over the 30 seconds allowed before.
  const timeout = setTimeout(() => controller.abort(), 90_000);
  const uploadUrl = `${baseUrl}${path}`;

  try {
    // Expo SDK 57 requires an actual File/Blob in FormData.
    const imageFile = new File(uri);

    if (!imageFile.exists) {
      throw new Error("The selected image could not be accessed.");
    }

    const form = new FormData();
    form.append("file", imageFile);

    const response = await expoFetch(uploadUrl, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: form,
      signal: controller.signal,
    });

    const body = await parseResponseBody(response);

    if (!response.ok) {
      throw new ApiError(
        extractErrorMessage(body, `${options.label} upload failed with status ${response.status}.`),
        response.status,
      );
    }

    const value =
      body && typeof body === "object" ? (body as Record<string, unknown>)[options.responseKey] : undefined;

    if (typeof value !== "string" || !value.trim()) {
      throw new Error(`The server did not return a valid ${options.label.toLowerCase()} URL.`);
    }

    return value;
  } catch (error) {
    console.warn("[Image Upload] Failed:", {
      path,
      errorName: error instanceof Error ? error.name : "Unknown",
      errorMessage: error instanceof Error ? error.message : String(error),
    });

    if (error instanceof ApiError) throw error;

    // expo/fetch reports our time limit as "Fetch request has been canceled", not as an AbortError.
    if (controller.signal.aborted || (error instanceof Error && error.name === "AbortError")) {
      throw new Error(`The ${options.label.toLowerCase()} upload took too long. Check your connection and try again.`);
    }

    throw new Error(
      error instanceof Error
        ? `${options.label} upload failed: ${error.message}`
        : `${options.label} upload failed: ${String(error)}`,
    );
  } finally {
    clearTimeout(timeout);
  }
}

async function uploadImageFile(
  path: string,
  uri: string,
  options: { responseKey: string; sessionMessage: string; noFileMessage: string; label: string },
): Promise<string> {
  try {
    return await uploadImageFileOnce(path, uri, options);
  } catch (error) {
    if (error instanceof ApiError && error.status === 401 && (await renewSession())) {
      return uploadImageFileOnce(path, uri, options);
    }
    throw error;
  }
}

export async function apiUploadProfilePicture(
  uri: string,
  _mimeType?: string,
): Promise<{ avatarUrl: string }> {
  const avatarUrl = await uploadImageFile("/profile/avatar", uri, {
    responseKey: "avatarUrl",
    sessionMessage: "Please sign in again to update your profile picture.",
    noFileMessage: "No profile picture was selected.",
    label: "Profile picture",
  });
  return { avatarUrl };
}

/** Admin only. Uploads an image to persistent storage and returns its public URL. */
export async function apiAdminUploadContentImage(uri: string): Promise<{ imageUrl: string }> {
  const imageUrl = await uploadImageFile("/admin/uploads/content-image", uri, {
    responseKey: "imageUrl",
    sessionMessage: "Please sign in again to upload images.",
    noFileMessage: "No image was selected.",
    label: "Image",
  });
  return { imageUrl };
}

export type AdminDashboardStats = {
  users: number; members: number; counsellors: number; admins: number;
  topics: number; openDiscussions: number; appointments: number; pendingRatings: number; resources: number; scholarships: number;
  /** Missing from older API versions. */
  grants?: number;
  /** The LGA these counts cover (an LGA admin's); null = every LGA. Missing from older API versions. */
  area?: LgaRef | null;
};
/** An LGA, named as the service areas name it. */
export type LgaRef = { state: string; lga: string };
/** "Ikorodu LGA" (or "Ikorodu LGA, Lagos" with the state). */
export const lgaLabel = (area: LgaRef, withState = false) => `${area.lga} LGA${withState ? `, ${area.state}` : ""}`;
export type AdminUser = {
  id: string; email: string; displayName: string | null;
  role: "MEMBER" | "COUNSELLOR" | "ADMIN" | "SUPER_ADMIN";
  status: string; emailVerifiedAt: string | null; createdAt: string;
  /** The LGA an Admin manages. */
  adminState?: string | null; adminLga?: string | null;
  counsellorProfile?: { availability: string; averageRating: number | null; ratingCount: number; state?: string | null; lga?: string | null; topics: { topic: { id: string; name: string } }[] } | null;
  profile?: { avatarUrl?: string | null; category: { name: string } | null; subcategory: { name: string } | null } | null;
};
export type AdminTopic = {
  id: string; name: string; description: string | null; isActive: boolean; _count: { counsellors: number; discussions: number };
  /** LGA admin: their LGA deleted this shared topic (it can be restored). Missing from older API versions. */
  removedInArea?: boolean;
  /** Super Admin: the LGAs whose admin deleted it for their LGA. */
  removedIn?: LgaRef[];
};
export type DiscussionTopic = { id: string; name: string; description: string | null };
/** The other person in a discussion or appointment, with their profile picture (missing from older API versions). */
export type PersonRef = { id: string; displayName: string | null; email?: string; profile?: { avatarUrl: string | null } | null };
export const avatarOf = (person?: PersonRef | null) => person?.profile?.avatarUrl ?? null;
export type DiscussionRecord = {
  id: string; title: string; status: string; createdAt: string; updatedAt: string;
  topic: { id: string; name: string }; creator?: PersonRef;
  assignments?: { counsellor: { user: PersonRef } }[];
  _count?: { messages: number };
  /** Messages from the other side not seen yet (missing from older API versions). */
  unreadCount?: number;
};
export type DiscussionMessage = {
  id: string; body: string; createdAt: string;
  /** Receipts: when the other side's app received it / opened it. Missing from older API versions. */
  deliveredAt?: string | null; readAt?: string | null;
  clientId?: string | null;
  author: { id: string; displayName: string | null; role: string };
};

export const apiAdminDashboard = () => apiRequest<AdminDashboardStats>("/admin/dashboard", {}, true);
export const apiAdminUsers = (search = "", role?: AdminUser["role"]) => {
  const query = [search ? `search=${encodeURIComponent(search)}` : "", role ? `role=${role}` : ""].filter(Boolean).join("&");
  return apiRequest<AdminUser[]>(`/admin/users${query ? `?${query}` : ""}`, {}, true);
};
/** Super Admin: making someone an Admin or a mentor needs the LGA they will belong to. */
export const apiAdminSetRole = (userId: string, role: AdminUser["role"], area?: LgaRef) => apiRequest<Pick<AdminUser, "id" | "email" | "displayName" | "role" | "status">>(`/admin/users/${encodeURIComponent(userId)}/role`, { method: "PATCH", body: JSON.stringify({ role, ...(area ?? {}) }) }, true);
export const apiAdminTopics = () => apiRequest<AdminTopic[]>("/admin/topics", {}, true);
export const apiAdminCreateTopic = (name: string, description?: string) => apiRequest<Omit<AdminTopic, "_count">>("/admin/topics", { method: "POST", body: JSON.stringify({ name, description }) }, true);
export const apiAdminSetTopicActive = (id: string, isActive: boolean) => apiRequest<Omit<AdminTopic, "_count">>(`/admin/topics/${encodeURIComponent(id)}/active`, { method: "PATCH", body: JSON.stringify({ isActive }) }, true);
/** Trash icon: the Super Admin deletes the topic for every LGA, an LGA admin for their own LGA only. */
export const apiAdminDeleteTopic = (id: string) => apiRequest<{ id: string; name: string; scope: "ALL" | "LGA"; mentorsUnassigned: number; waitingDiscussionsClosed: number }>(`/admin/topics/${encodeURIComponent(id)}`, { method: "DELETE" }, true);
/** LGA admin: brings back a topic they deleted for their LGA. */
export const apiAdminRestoreTopic = (id: string) => apiRequest<{ id: string; name: string }>(`/admin/topics/${encodeURIComponent(id)}/restore`, { method: "POST" }, true);
export const apiAdminAssignTopics = (userId: string, topicIds: string[]) => apiRequest(`/admin/counsellors/${encodeURIComponent(userId)}/topics`, { method: "PATCH", body: JSON.stringify({ topicIds }) }, true);
export const apiAdminSetCounsellorAvailability = (userId: string, availability: "AVAILABLE" | "OFFLINE" | "ON_LEAVE") => apiRequest(`/admin/counsellors/${encodeURIComponent(userId)}/availability`, { method: "PATCH", body: JSON.stringify({ availability }) }, true);
export const apiDiscussionTopics = () => apiRequest<DiscussionTopic[]>("/discussions/topics", {}, true);
export const apiCreateDiscussion = (input: { topicId: string; title: string; message: string }) => apiRequest<DiscussionRecord>("/discussions", { method: "POST", body: JSON.stringify(input) }, true);
export const apiListDiscussions = () => apiRequest<DiscussionRecord[]>("/discussions", {}, true);
export const apiGetDiscussion = (id: string) => apiRequest<DiscussionRecord & { messages: DiscussionMessage[] }>(`/discussions/${encodeURIComponent(id)}`, {}, true);
/**
 * Sends a message. `clientId` (made once per message by the app) makes retries safe: the server returns the first
 * copy instead of saving a duplicate. If the server is an older version that does not know `clientId` yet, the
 * message is sent again without it, so an app update never breaks sending.
 */
let serverKnowsClientId = true;
export async function apiSendDiscussionMessage(id: string, body: string, clientId?: string): Promise<DiscussionMessage> {
  const path = `/discussions/${encodeURIComponent(id)}/messages`;
  const post = (payload: object) => apiRequest<DiscussionMessage>(path, { method: "POST", body: JSON.stringify(payload) }, true);
  if (!clientId || !serverKnowsClientId) return post({ body });
  try {
    return await post({ body, clientId });
  } catch (error) {
    if (error instanceof ApiError && error.status === 400 && /clientId/i.test(error.message)) {
      serverKnowsClientId = false;
      return post({ body });
    }
    throw error;
  }
}
/** Receipts: this conversation is open on screen, so the other side's messages are seen. */
export const apiMarkDiscussionRead = (id: string) => apiRequest<{ read: number; at: string | null }>(`/discussions/${encodeURIComponent(id)}/read`, { method: "POST" }, true);
/** Receipts: messages from the other side have reached this device. */
export const apiMarkDiscussionsDelivered = () => apiRequest<{ delivered: number }>("/discussions/delivered", { method: "POST" }, true);
export const apiSetDiscussionStatus = (id: string, status: "IN_PROGRESS" | "WAITING_FOR_MEMBER" | "COMPLETED" | "CANCELLED") => apiRequest(`/discussions/${encodeURIComponent(id)}/status`, { method: "PATCH", body: JSON.stringify({ status }) }, true);
export const apiUpdateMembership = (categoryId: string, subcategoryId: string) => apiRequest<{ category: { id: string; name: string; slug: string }; subcategory: { id: string; name: string; slug: string } }>("/profile/membership", { method: "PATCH", body: JSON.stringify({ categoryId, subcategoryId }) }, true);
export type CounsellorSelf = { availability: string; activeDiscussions: number; averageRating: number | null; ratingCount: number; topics: { id: string; name: string }[] };
export const apiCounsellorMe = () => apiRequest<CounsellorSelf>("/discussions/counsellor/me", {}, true);
export const apiCounsellorSetAvailability = (availability: "AVAILABLE" | "OFFLINE" | "ON_LEAVE") => apiRequest<CounsellorSelf>("/discussions/counsellor/availability", { method: "PATCH", body: JSON.stringify({ availability }) }, true);
export type ActivityRecord = { id: string; type: string; payload: Record<string, unknown>; createdAt: string; updatedAt: string };
export type UserNotification = { id: string; title: string; body: string; type: string; readAt: string | null; createdAt: string };
export const apiListActivities = (type?: string) => apiRequest<ActivityRecord[]>(`/activities${type ? `?type=${encodeURIComponent(type)}` : ""}`, {}, true);
export const apiCreateActivity = (type: "CAREER_ASSESSMENT" | "WELLBEING_CHECKIN" | "PERSONAL_GOAL", payload: Record<string, unknown>) => apiRequest<ActivityRecord>("/activities", { method: "POST", body: JSON.stringify({ type, payload }) }, true);
export const apiUpdateActivity = (id: string, type: "CAREER_ASSESSMENT" | "WELLBEING_CHECKIN" | "PERSONAL_GOAL", payload: Record<string, unknown>) => apiRequest<ActivityRecord>(`/activities/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify({ type, payload }) }, true);
export const apiListNotifications = () => apiRequest<UserNotification[]>("/activities/notifications", {}, true);
export const apiMarkNotificationRead = (id: string) => apiRequest<{ success: boolean }>(`/activities/notifications/${encodeURIComponent(id)}/read`, { method: "POST" }, true);
export type AppointmentRecord = { id: string; status: string; startsAt: string; endsAt: string; notes: string | null; rescheduledById?: string | null; topic: { id: string; name: string } | null; member?: PersonRef; counsellor: { user: PersonRef } };
export const apiListAppointments = () => apiRequest<AppointmentRecord[]>("/appointments", {}, true);
export const apiCreateAppointment = (input: { topicId: string; startsAt: string; endsAt: string; notes?: string }) => apiRequest<AppointmentRecord>("/appointments", { method: "POST", body: JSON.stringify(input) }, true);
export const apiUpdateAppointmentStatus = (id: string, status: "CONFIRMED" | "COMPLETED" | "CANCELLED" | "NO_SHOW") => apiRequest<AppointmentRecord>(`/appointments/${encodeURIComponent(id)}/status`, { method: "PATCH", body: JSON.stringify({ status }) }, true);
/** Deletes an account (trash icon). The server checks the admin may delete it and records it in the audit trail. */
export const apiAdminDeleteAccount = (userId: string) => apiRequest<{ deleted: boolean; id: string }>(`/admin/users/${encodeURIComponent(userId)}`, { method: "DELETE" }, true);
export const apiAdminSetAccountStatus = (userId: string, status: "ACTIVE" | "SUSPENDED" | "DEACTIVATED") => apiRequest(`/admin/users/${encodeURIComponent(userId)}/status`, { method: "PATCH", body: JSON.stringify({ status }) }, true);
export const apiAdminInviteCounsellor = (email: string, topicIds: string[], area?: LgaRef) => apiRequest<{ message: string }>("/admin/counsellors/invitations", { method: "POST", body: JSON.stringify({ ...(area ?? {}), email: email.trim().toLowerCase(), topicIds }) }, true);
/** `status` is PENDING_APPROVAL when a counsellor shared the invitation (an administrator approves it next). */
export const apiAcceptCounsellorInvitation = (token: string) => apiRequest<{ id: string; email: string; role: string; status?: "APPROVED" | "PENDING_APPROVAL"; message?: string }>("/admin/counsellors/invitations/accept", { method: "POST", body: JSON.stringify({ token }) }, true);
export type WhatsAppInvitation = { token: string; invitePath: string; whatsappNumber: string; expiresAt: string; requiresApproval: boolean; message: string };
/** Administrators: creates a counsellor invitation to share from their own WhatsApp. */
export const apiCreateWhatsAppInvitation = (input: { phoneNumber: string; name?: string; topicIds?: string[]; state?: string; lga?: string }) => apiRequest<WhatsAppInvitation>("/admin/counsellors/invitations/whatsapp", { method: "POST", body: JSON.stringify(input) }, true);
/** Public https page for an invitation (WhatsApp only makes https links tappable); it opens the app. */
export const invitationLink = (invitePath: string) => `${API_BASE_URL.replace(/\/$/, "")}${invitePath}`;
export type CounsellorRequest = { id: string; phoneNumber: string | null; inviteeName: string | null; acceptedAt: string; invitedBy: { id: string; displayName: string | null; email: string } | null; applicant: { id: string; displayName: string | null; email: string } | null; topics: { id: string; name: string }[] };
export const apiAdminCounsellorRequests = () => apiRequest<CounsellorRequest[]>("/admin/counsellors/requests", {}, true);
export const apiAdminApproveCounsellorRequest = (id: string) => apiRequest<{ success: boolean; topicsAssigned: number }>(`/admin/counsellors/requests/${encodeURIComponent(id)}/approve`, { method: "POST" }, true);
export const apiAdminDeclineCounsellorRequest = (id: string) => apiRequest<{ success: boolean }>(`/admin/counsellors/requests/${encodeURIComponent(id)}/decline`, { method: "POST" }, true);
/** Who an item is for: membership category / subcategory slugs. Both empty = everyone. */
export type Audience = { audienceCategories: string[]; audienceSubcategories: string[] };
/** Which LGA content is for. Empty = every LGA. Only the Super Admin chooses; an LGA admin's content is for their own LGA. */
export type ContentArea = { state?: string | null; lga?: string | null };
export type AdminResource = { id: string; title: string; category: string; readTime: string; description: string; imageUrl: string | null; isActive: boolean; createdAt?: string } & Partial<Audience> & ContentArea;
export type AdminScholarship = { id: string; title: string; provider: string; level: string; deadline: string; eligibility: string; description: string; imageUrl: string | null; applyUrl?: string | null; isActive: boolean; createdAt?: string } & Partial<Audience> & ContentArea;
/** A grant may be open all year (`deadline` null). */
export type AdminGrant = { id: string; title: string; provider: string; amount: string | null; deadline: string | null; eligibility: string; description: string; imageUrl: string | null; applyUrl: string | null; isActive: boolean; createdAt?: string } & Partial<Audience> & ContentArea;
/** `imageUrl`: omit to keep the current image on update, null to remove it. */
export type ResourceInput = { title: string; category: string; readTime: string; description: string; imageUrl?: string | null } & Partial<Audience> & ContentArea;
export type ScholarshipInput = { title: string; provider: string; level: string; deadline: string; eligibility: string; description: string; imageUrl?: string | null; applyUrl?: string | null } & Partial<Audience>;
export type GrantInput = { title: string; provider: string; amount: string | null; deadline: string | null; eligibility: string; description: string; imageUrl?: string | null; applyUrl: string | null } & Partial<Audience>;
/** `lgaActive`: the Super Admin's switch for the whole LGA (missing from older API versions). */
export type ServiceAreaRecord = { id: string; state: string; lga: string; lcda: string; isActive: boolean; lgaActive?: boolean };
export type PublicResource = AdminResource;
export type PublicScholarship = AdminScholarship;
export type PublicGrant = AdminGrant;
export const apiAdminGrants = () => apiRequest<AdminGrant[]>("/admin/grants", {}, true);
export const apiAdminCreateGrant = (input: GrantInput) => apiRequest<AdminGrant>("/admin/grants", { method: "POST", body: JSON.stringify(input) }, true);
export const apiAdminUpdateGrant = (id: string, input: GrantInput) => apiRequest<AdminGrant>(`/admin/grants/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify(input) }, true);
export const apiAdminDeleteGrant = (id: string) => apiRequest<{ success: boolean }>(`/admin/grants/${encodeURIComponent(id)}`, { method: "DELETE" }, true);
export const apiAdminSetGrantActive = (id: string, isActive: boolean) => apiRequest<AdminGrant>(`/admin/grants/${encodeURIComponent(id)}/active`, { method: "PATCH", body: JSON.stringify({ isActive }) }, true);
export const apiAdminResources = () => apiRequest<AdminResource[]>("/admin/resources", {}, true);
export const apiAdminCreateResource = (input: ResourceInput) => apiRequest<AdminResource>("/admin/resources", { method: "POST", body: JSON.stringify(input) }, true);
export const apiAdminUpdateResource = (id: string, input: ResourceInput) => apiRequest<AdminResource>(`/admin/resources/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify(input) }, true);
export const apiAdminDeleteResource = (id: string) => apiRequest<{ success: boolean }>(`/admin/resources/${encodeURIComponent(id)}`, { method: "DELETE" }, true);
export const apiAdminSetResourceActive = (id: string, isActive: boolean) => apiRequest<AdminResource>(`/admin/resources/${encodeURIComponent(id)}/active`, { method: "PATCH", body: JSON.stringify({ isActive }) }, true);
export const apiAdminScholarships = () => apiRequest<AdminScholarship[]>("/admin/scholarships", {}, true);
export const apiAdminCreateScholarship = (input: ScholarshipInput) => apiRequest<AdminScholarship>("/admin/scholarships", { method: "POST", body: JSON.stringify(input) }, true);
export const apiAdminUpdateScholarship = (id: string, input: ScholarshipInput) => apiRequest<AdminScholarship>(`/admin/scholarships/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify(input) }, true);
export const apiAdminDeleteScholarship = (id: string) => apiRequest<{ success: boolean }>(`/admin/scholarships/${encodeURIComponent(id)}`, { method: "DELETE" }, true);
export const apiAdminSetScholarshipActive = (id: string, isActive: boolean) => apiRequest<AdminScholarship>(`/admin/scholarships/${encodeURIComponent(id)}/active`, { method: "PATCH", body: JSON.stringify({ isActive }) }, true);
export const apiAdminServiceAreas = () => apiRequest<ServiceAreaRecord[]>("/admin/service-areas", {}, true);
export const apiAdminSetServiceAreaActive = (id: string, isActive: boolean) => apiRequest<ServiceAreaRecord>(`/admin/service-areas/${encodeURIComponent(id)}/active`, { method: "PATCH", body: JSON.stringify({ isActive }) }, true);
export type ServiceAreaInput = { state: string; lga: string; lcda: string };
export const apiAdminCreateServiceArea = (input: ServiceAreaInput) => apiRequest<ServiceAreaRecord>("/admin/service-areas", { method: "POST", body: JSON.stringify(input) }, true);
export const apiAdminUpdateServiceArea = (id: string, input: ServiceAreaInput) => apiRequest<ServiceAreaRecord>(`/admin/service-areas/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify(input) }, true);
export const apiAdminDeleteServiceArea = (id: string) => apiRequest<{ success: boolean }>(`/admin/service-areas/${encodeURIComponent(id)}`, { method: "DELETE" }, true);
export const apiAdminSetLgaActive = (state: string, lga: string, isActive: boolean) => apiRequest<{ updated: number }>("/admin/service-areas/lga/active", { method: "PATCH", body: JSON.stringify({ state, lga, isActive }) }, true);
/** Super Admin only: removes an LGA and all its LCDAs. Every LCDA must be disabled first. */
export const apiAdminDeleteLga = (state: string, lga: string) => apiRequest<{ deleted: number }>("/admin/service-areas/lga/delete", { method: "POST", body: JSON.stringify({ state, lga }) }, true);
export const apiAdminRenameLga = (state: string, lga: string, newLga: string) => apiRequest<{ updated: number }>("/admin/service-areas/lga", { method: "PUT", body: JSON.stringify({ state, lga, newLga }) }, true);
/** Registration: active LGAs (each with at least one active LCDA). */
export type ActiveLga = { state: string; lga: string; lcdaCount: number };
export const apiGetServiceLgas = () => apiRequest<{ lgas: ActiveLga[] }>("/membership/lgas");
/** One row of the single sign-up list: an LGA's own council area or an LCDA, and whether sign-up is open there. */
export type SignUpArea = { state: string; lga: string; lcda: string; open: boolean };
export const apiGetSignUpAreas = () => apiRequest<{ areas: SignUpArea[]; openCount: number }>("/membership/areas");
/** Registration: only the active LCDAs that belong to the chosen LGA. */
export type ActiveLcda = { id: string; state: string; lga: string; lcda: string };
export const apiGetServiceLcdas = (state: string, lga: string) => apiRequest<{ lcdas: ActiveLcda[] }>(`/membership/lcdas?state=${encodeURIComponent(state)}&lga=${encodeURIComponent(lga)}`);
export const apiGetLocations = () => apiRequest<{ locations: Omit<ServiceAreaRecord, "isActive">[] }>("/membership/locations");
// Sent with the sign-in so the server can add the member's own LGA's content to content for every LGA.
export const apiGetPublicResources = () => apiRequest<PublicResource[]>("/content/resources", {}, true);
export const apiGetPublicScholarships = () => apiRequest<PublicScholarship[]>("/content/scholarships", {}, true);
export const apiGetPublicGrants = () => apiRequest<PublicGrant[]>("/content/grants", {}, true);
export type PendingRating = { id: string; score: number; feedback: string | null; createdAt: string; author: { id: string; displayName: string | null; email: string }; counsellor: { user: { id: string; displayName: string | null; email: string } }; discussion: { id: string; title: string } | null; appointment: { id: string; startsAt: string } | null };
export const apiAdminPendingRatings = () => apiRequest<PendingRating[]>("/ratings/pending", {}, true);
export const apiAdminModerateRating = (id: string, status: "APPROVED" | "REJECTED") => apiRequest(`/ratings/${encodeURIComponent(id)}/moderation`, { method: "PATCH", body: JSON.stringify({ status }) }, true);
export const apiCreateRating = (input: { discussionId?: string; appointmentId?: string; score: number; feedback?: string }) => apiRequest("/ratings", { method: "POST", body: JSON.stringify(input) }, true);
export type UnassignedDiscussion = { id: string; title: string; createdAt: string; topic: { id: string; name: string }; creator: { id: string; displayName: string | null; email: string }; _count: { messages: number } };
export const apiAdminUnassignedDiscussions = () => apiRequest<UnassignedDiscussion[]>("/admin/discussions/unassigned", {}, true);
export const apiAdminAutoAssignDiscussion = (id: string) => apiRequest(`/admin/discussions/${encodeURIComponent(id)}/auto-assign`, { method: "POST" }, true);
export type AdminAppointment = AppointmentRecord & { member: { id: string; displayName: string | null; email: string } };
export type AuditLogRecord = { id: string; action: string; entityType: string; entityId: string | null; metadata: Record<string, unknown>; createdAt: string; actor: { id: string; displayName: string | null; email: string; role: string } | null };
export const apiAdminAppointments = () => apiRequest<AdminAppointment[]>("/admin/appointments", {}, true);
export const apiAdminAuditLogs = () => apiRequest<AuditLogRecord[]>("/admin/audit-logs", {}, true);

/* Mentor follow-up (Admin > Mentoring): whether mentors answer their members, and what happened to appointments.
   Built from message times and the audit trail; no message text. */
export type FollowUpSide = "MEMBER" | "MENTOR" | "ADMIN" | "SYSTEM";
export type FollowUpPerson = { id: string; displayName: string | null; avatarUrl: string | null };
export type FollowUpDiscussion = {
  id: string; title: string; status: string; topic: { id: string; name: string }; createdAt: string;
  member: FollowUpPerson | null; mentor: FollowUpPerson | null; assignedAt: string | null;
  replyState: "NO_REPLY_YET" | "MEMBER_WAITING" | "MENTOR_REPLIED" | "CLOSED";
  waitingSince: string | null; waitingHours: number | null; overdue: boolean;
  /** Whether the mentor has opened the member's latest unanswered message. */
  seenByMentor: boolean | null;
  memberMessages: number; mentorMessages: number; memberLastAt: string | null; mentorLastAt: string | null;
  firstReplyHours: number | null;
  closedBy: FollowUpSide | null; closedAt: string | null;
};
export type FollowUpAppointment = {
  id: string; status: string; topic: { id: string; name: string } | null; startsAt: string; endsAt: string; createdAt: string;
  member: FollowUpPerson | null; mentor: FollowUpPerson | null;
  flag: "AWAITING_MENTOR" | "AWAITING_MEMBER" | "LAPSED" | null;
  waitingHours: number | null; overdue: boolean;
  changedBy: FollowUpSide | null; changedAt: string | null;
  rescheduledByMentor: number;
  history: { action: string; by: FollowUpSide; at: string }[];
};
export type FollowUpMentor = {
  id: string; displayName: string | null; avatarUrl: string | null; availability: string; area: LgaRef | null;
  activeDiscussions: number; awaitingReply: number; overdueReplies: number; longestWaitHours: number | null; averageFirstReplyHours: number | null;
  closedByMentor: number; appointmentsAwaitingConfirmation: number; lapsedAppointments: number; rescheduledByMentor: number; noShowsMarked: number;
};
export type MentorActivity = {
  generatedAt: string;
  thresholds: { replyOverdueHours: number; confirmOverdueHours: number; lookbackDays: number };
  summary: { awaitingReply: number; overdueReplies: number; unseenByMentor: number; appointmentsAwaitingMentor: number; lapsedAppointments: number; changedByMentors: number };
  mentors: FollowUpMentor[]; discussions: FollowUpDiscussion[]; appointments: FollowUpAppointment[];
};
export const apiAdminMentorActivity = () => apiRequest<MentorActivity>("/admin/mentor-activity", {}, true);
export type MyRating = { id: string; discussionId: string | null; appointmentId: string | null; score: number; moderationStatus: string; createdAt: string };
export const apiMyRatings = () => apiRequest<MyRating[]>("/ratings/mine", {}, true);

export const apiRescheduleAppointment = (id: string, startsAt: string, endsAt: string) => apiRequest<AppointmentRecord>(`/appointments/${encodeURIComponent(id)}/reschedule`, { method: "PATCH", body: JSON.stringify({ startsAt, endsAt }) }, true);

/** Edits the signed-in member's own details. Only the fields provided are changed. */
export const apiUpdateProfile = (input: { displayName?: string; phoneNumber?: string; dateOfBirth?: string; school?: string; nin?: string }) => apiRequest<ApiUser>("/profile", { method: "PATCH", body: JSON.stringify(input) }, true);
export const apiMarkWelcomeSeen = () => apiRequest<{ welcomeSeenAt: string }>("/auth/welcome-seen", { method: "POST" }, true);

export type NotificationPage = { items: UserNotification[]; hasMore: boolean };
export const apiNotificationPage = (options: { limit?: number; before?: string; unread?: boolean } = {}) => {
  const query = new URLSearchParams();
  if (options.limit) query.set("limit", String(options.limit));
  if (options.before) query.set("before", options.before);
  if (options.unread) query.set("unread", "true");
  const text = query.toString();
  return apiRequest<NotificationPage>(`/notifications${text ? `?${text}` : ""}`, {}, true);
};
export const apiNotificationUnreadCount = () => apiRequest<{ unread: number }>("/notifications/unread-count", {}, true);
export const apiMarkAllNotificationsRead = () => apiRequest<{ updated: number }>("/notifications/read-all", { method: "POST" }, true);
export const apiReadNotification = (id: string) => apiRequest<{ success: boolean }>(`/notifications/${encodeURIComponent(id)}/read`, { method: "POST" }, true);

// News & updates ------------------------------------------------------------------------------------------------
/** A post in the News & updates feed (everyone who is signed in sees the same feed). */
export type NewsPost = { id: string; title: string; body: string; imageUrl: string | null; linkUrl: string | null; pinned: boolean; publishedAt: string | null; updatedAt: string };
export type AdminNewsPost = NewsPost & { isPublished: boolean; createdAt: string; author?: { id: string; displayName: string | null } | null } & ContentArea;
export type NewsInput = { title: string; body: string; imageUrl?: string | null; linkUrl: string | null; pinned: boolean; isPublished: boolean } & ContentArea;
export type NewsPage = { items: NewsPost[]; nextCursor: string | null };
export const apiNewsFeed = (options: { cursor?: string | null; limit?: number } = {}) => {
  const query = [options.limit ? `limit=${options.limit}` : "", options.cursor ? `cursor=${encodeURIComponent(options.cursor)}` : ""].filter(Boolean).join("&");
  return apiRequest<NewsPage>(`/news${query ? `?${query}` : ""}`, {}, true);
};
export const apiNewsPost = (id: string) => apiRequest<NewsPost>(`/news/${encodeURIComponent(id)}`, {}, true);
export const apiAdminNews = () => apiRequest<AdminNewsPost[]>("/admin/news", {}, true);
export const apiAdminCreateNews = (input: NewsInput) => apiRequest<AdminNewsPost>("/admin/news", { method: "POST", body: JSON.stringify(input) }, true);
export const apiAdminUpdateNews = (id: string, input: NewsInput) => apiRequest<AdminNewsPost>(`/admin/news/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify(input) }, true);
export const apiAdminSetNewsFlags = (id: string, flags: { pinned?: boolean; isPublished?: boolean }) => apiRequest<AdminNewsPost>(`/admin/news/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(flags) }, true);
export const apiAdminDeleteNews = (id: string) => apiRequest<{ success: boolean }>(`/admin/news/${encodeURIComponent(id)}`, { method: "DELETE" }, true);

/* ------------------------------------------------------------------ Refer a friend */
export type MyReferral = { code: string; linkPath: string; joined: number; pending: number };
export const apiMyReferral = () => apiRequest<MyReferral>("/referrals/me", {}, true);
/** The web page a referral link opens. It offers the download and opens sign-up with the code filled in. */
export const referralLink = (linkPath: string) => invitationLink(linkPath);

/* ------------------------------------------------------------------ Mentor feedback on mentees */
export type MenteeProgress = "GOOD_PROGRESS" | "SOME_PROGRESS" | "NEEDS_SUPPORT";
export { PROGRESS_LABELS as MENTEE_PROGRESS_LABELS } from "./reports";
export type FeedbackSession = { kind: "appointment" | "discussion"; id: string; member: { id: string; displayName: string | null }; title: string; topic: string | null; endedAt: string };
export type MenteeFeedbackInput = { appointmentId?: string; discussionId?: string; engagement: number; progress: MenteeProgress; notes: string; followUp: boolean };
export const apiPendingMenteeFeedback = () => apiRequest<FeedbackSession[]>("/mentee-feedback/pending", {}, true);
export const apiCreateMenteeFeedback = (input: MenteeFeedbackInput) => apiRequest<{ id: string; createdAt: string }>("/mentee-feedback", { method: "POST", body: JSON.stringify(input) }, true);

/* ------------------------------------------------------------------ Reports (Admin and Super Admin) */
export type ReportPeriod = 7 | 30 | 90 | 365;
export type AdminReport = {
  period: { days: ReportPeriod; since: string };
  /** One LGA, a whole state (lga null), or null for every LGA and state. Missing from older API versions. */
  area?: { state: string; lga: string | null } | null;
  sessions: { completed: number; appointments: number; discussions: number };
  menteeFeedback: {
    total: number; followUp: number; averageEngagement: number | null; awaiting: number;
    byProgress: Record<MenteeProgress, number>;
    recent: { id: string; createdAt: string; engagement: number; progress: MenteeProgress; notes: string; followUp: boolean; mentor: string; member: string; session: { kind: "appointment" | "discussion"; title: string } }[];
  };
  memberRatings: {
    total: number; approved: number; pending: number; rejected: number; averageApproved: number | null;
    recent: { id: string; createdAt: string; score: number; feedback: string; status: string; member: string; mentor: string; session: string }[];
  };
  mentors: { id: string; name: string; email: string; status: string; overallRating: number | null; overallRatingCount: number; ratingsInPeriod: number; averageInPeriod: number | null; ratingsAwaitingReview: number; sessionsCompleted: number; feedbackGiven: number }[];
  referrals: { joined: number; awaitingVerification: number; topReferrers: { name: string; email: string | null; role: string | null; joined: number }[] };
};
/** Super Admin: `area` limits the report to one LGA (LGA admins always get their own LGA's report). */
export const apiAdminReport = (days: ReportPeriod, followUpOnly = false, area?: { state: string; lga?: string | null } | null) =>
  apiRequest<AdminReport>(`/reports?days=${days}${followUpOnly ? "&followUp=true" : ""}${area ? `&state=${encodeURIComponent(area.state)}${area.lga ? `&lga=${encodeURIComponent(area.lga)}` : ""}` : ""}`, {}, true);
