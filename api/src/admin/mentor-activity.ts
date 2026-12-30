import { AppointmentStatus, DiscussionStatus, Prisma, UserRole, UserStatus } from '@prisma/client';
import type { PrismaService } from '../prisma/prisma.service';
import { scopedMemberWhere, type AdminScope } from '../common/admin-scope';

/**
 * Mentor follow-up (Admin > Mentoring): whether mentors answer the members they were given, and what they did with
 * appointments. Built from message times and the audit trail only; message text is never read here.
 */

/** A member who has waited this long for their mentor counts as overdue. */
export const REPLY_OVERDUE_HOURS = 24;
/** An appointment request the mentor has not answered for this long counts as overdue. */
export const CONFIRM_OVERDUE_HOURS = 24;
/** How far back closed discussions and past appointments are shown. */
export const LOOKBACK_DAYS = 30;
const LIST_LIMIT = 200;

export type Side = 'MEMBER' | 'MENTOR' | 'ADMIN' | 'SYSTEM';
export type ReplyState = 'NO_REPLY_YET' | 'MEMBER_WAITING' | 'MENTOR_REPLIED' | 'CLOSED';
export type AppointmentFlag = 'AWAITING_MENTOR' | 'AWAITING_MEMBER' | 'LAPSED' | null;

const ACTIVE: DiscussionStatus[] = [DiscussionStatus.ASSIGNED, DiscussionStatus.IN_PROGRESS, DiscussionStatus.WAITING_FOR_MEMBER];
const CLOSED: DiscussionStatus[] = [DiscussionStatus.COMPLETED, DiscussionStatus.CANCELLED];
const OPEN_APPOINTMENT: AppointmentStatus[] = [AppointmentStatus.REQUESTED, AppointmentStatus.CONFIRMED, AppointmentStatus.RESCHEDULED];

export const hoursBetween = (from: Date, to: Date) => Math.max(0, Math.round(((to.getTime() - from.getTime()) / 3_600_000) * 10) / 10);

/**
 * Where a discussion stands between the member and their current mentor.
 * - NO_REPLY_YET: the mentor has not written anything since it was assigned to them.
 * - MEMBER_WAITING: the member wrote after the mentor's last message.
 * - MENTOR_REPLIED: the mentor wrote last; the member is the one to answer.
 */
export function replyState(input: { status: DiscussionStatus; assignedAt: Date | null; mentorLastAt: Date | null; memberLastAt: Date | null }): ReplyState {
  if (CLOSED.includes(input.status)) return 'CLOSED';
  if (!input.mentorLastAt) return 'NO_REPLY_YET';
  if (input.memberLastAt && input.memberLastAt > input.mentorLastAt) return 'MEMBER_WAITING';
  return 'MENTOR_REPLIED';
}

/** Who did something, from the audit trail's actor. No actor (or an unknown one): done by the app itself. */
export function sideOf(actor: { id: string; role: UserRole } | null | undefined, memberId: string, mentorUserId: string | null): Side {
  if (!actor) return 'SYSTEM';
  if (actor.id === memberId) return 'MEMBER';
  if (mentorUserId && actor.id === mentorUserId) return 'MENTOR';
  if (actor.role === UserRole.ADMIN || actor.role === UserRole.SUPER_ADMIN) return 'ADMIN';
  return 'SYSTEM';
}

/**
 * What an appointment is waiting for. A request the mentor never confirmed, or a new time nobody confirmed, whose
 * start time has passed, has LAPSED: it was effectively dropped.
 */
export function appointmentFlag(input: { status: AppointmentStatus; startsAt: Date; rescheduledById: string | null; mentorUserId: string }, now: Date): AppointmentFlag {
  const pending = input.status === AppointmentStatus.REQUESTED || input.status === AppointmentStatus.RESCHEDULED;
  if (!pending) return null;
  if (input.startsAt <= now) return 'LAPSED';
  if (input.status === AppointmentStatus.REQUESTED) return 'AWAITING_MENTOR';
  // A new time: whoever did not propose it must confirm it.
  return input.rescheduledById === input.mentorUserId ? 'AWAITING_MEMBER' : 'AWAITING_MENTOR';
}

type Person = { id: string; displayName: string | null; avatarUrl: string | null };
const person = (user: { id: string; displayName: string | null; profile?: { avatarUrl: string | null } | null } | null | undefined): Person | null =>
  user ? { id: user.id, displayName: user.displayName, avatarUrl: user.profile?.avatarUrl ?? null } : null;
const PERSON_FIELDS = { select: { id: true, displayName: true, profile: { select: { avatarUrl: true } } } } as const;

export async function loadMentorActivity(prisma: PrismaService, scope: AdminScope, now = new Date()) {
  const since = new Date(now.getTime() - LOOKBACK_DAYS * 24 * 3_600_000);
  const members = scopedMemberWhere(scope);

  const [discussions, appointments, mentors] = await Promise.all([
    prisma.discussion.findMany({
      where: { creator: members, OR: [{ status: { in: ACTIVE } }, { status: { in: CLOSED }, updatedAt: { gte: since } }] },
      orderBy: { updatedAt: 'desc' },
      take: LIST_LIMIT,
      select: {
        id: true, title: true, status: true, createdAt: true, updatedAt: true, completedAt: true, creatorId: true,
        topic: { select: { id: true, name: true } },
        creator: PERSON_FIELDS,
        // The latest assignment: the current mentor, or the last one for a closed discussion.
        assignments: { orderBy: { assignedAt: 'desc' }, take: 1, select: { assignedAt: true, releasedAt: true, counsellor: { select: { userId: true, user: PERSON_FIELDS } } } },
      },
    }),
    prisma.appointment.findMany({
      where: { member: members, OR: [{ status: { in: OPEN_APPOINTMENT } }, { startsAt: { gte: since } }, { updatedAt: { gte: since } }] },
      orderBy: { startsAt: 'desc' },
      take: LIST_LIMIT,
      select: {
        id: true, status: true, startsAt: true, endsAt: true, createdAt: true, updatedAt: true, memberId: true, rescheduledById: true,
        topic: { select: { id: true, name: true } },
        member: PERSON_FIELDS,
        counsellor: { select: { userId: true, user: PERSON_FIELDS } },
      },
    }),
    prisma.counsellorProfile.findMany({
      where: { ...(scope.all ? {} : { state: scope.area.state, lga: scope.area.lga }), user: { role: UserRole.COUNSELLOR, status: UserStatus.ACTIVE } },
      select: { id: true, userId: true, availability: true, state: true, lga: true, user: PERSON_FIELDS },
    }),
  ]);

  // Message times per discussion and author (counts and latest/first times only).
  const discussionIds = discussions.map((item) => item.id);
  const stats = discussionIds.length
    ? await prisma.discussionMessage.groupBy({ by: ['discussionId', 'authorId'], where: { discussionId: { in: discussionIds } }, _count: { _all: true }, _min: { createdAt: true }, _max: { createdAt: true } })
    : [];
  const statOf = (discussionId: string, authorId: string | null) => (authorId ? stats.find((row) => row.discussionId === discussionId && row.authorId === authorId) : undefined);

  // Who changed each discussion's and appointment's status, from the audit trail.
  const entityIds = [...discussionIds, ...appointments.map((item) => item.id)];
  const logs = entityIds.length
    ? await prisma.auditLog.findMany({
        where: { entityId: { in: entityIds }, action: { in: ['DISCUSSION_STATUS_CHANGED', 'APPOINTMENT_STATUS_CHANGED', 'APPOINTMENT_RESCHEDULED'] } },
        orderBy: { createdAt: 'asc' },
        select: { entityId: true, action: true, metadata: true, createdAt: true, actor: { select: { id: true, role: true } } },
      })
    : [];
  const metaTo = (metadata: Prisma.JsonValue) => (metadata && typeof metadata === 'object' && !Array.isArray(metadata) && typeof (metadata as Record<string, unknown>).to === 'string' ? ((metadata as Record<string, unknown>).to as string) : null);

  const discussionRows = await Promise.all(discussions.map(async (item) => {
    const assignment = item.assignments[0] ?? null;
    const mentorUserId = assignment?.counsellor.userId ?? null;
    const memberStat = statOf(item.id, item.creatorId);
    const mentorStat = statOf(item.id, mentorUserId);
    const memberLastAt = memberStat?._max.createdAt ?? null;
    const mentorLastAt = mentorStat?._max.createdAt ?? null;
    const state = replyState({ status: item.status, assignedAt: assignment?.assignedAt ?? null, mentorLastAt, memberLastAt });

    // How long the member has been waiting, and whether the mentor has opened what they sent.
    let waitingSince: Date | null = null;
    let seenByMentor: boolean | null = null;
    if (state === 'NO_REPLY_YET' || state === 'MEMBER_WAITING') {
      const after = state === 'MEMBER_WAITING' ? mentorLastAt! : null;
      const unanswered = await prisma.discussionMessage.findMany({
        where: { discussionId: item.id, authorId: item.creatorId, ...(after ? { createdAt: { gt: after } } : {}) },
        orderBy: { createdAt: 'asc' },
        select: { createdAt: true, readAt: true },
      });
      // Never answered: the wait starts when the mentor was given the discussion. Otherwise it starts with the
      // member's first message after the mentor's last one.
      const firstUnanswered = unanswered[0]?.createdAt ?? null;
      waitingSince = state === 'NO_REPLY_YET' ? (assignment?.assignedAt ?? firstUnanswered) : firstUnanswered;
      const last = unanswered[unanswered.length - 1];
      seenByMentor = last ? !!last.readAt : null;
    }
    const waitingHours = waitingSince ? hoursBetween(waitingSince, now) : null;

    const firstReplyAt = mentorStat?._min.createdAt ?? null;
    const firstReplyHours = assignment && firstReplyAt && firstReplyAt >= assignment.assignedAt ? hoursBetween(assignment.assignedAt, firstReplyAt) : null;

    const closeLog = CLOSED.includes(item.status)
      ? [...logs].reverse().find((log) => log.entityId === item.id && log.action === 'DISCUSSION_STATUS_CHANGED' && metaTo(log.metadata) === item.status)
      : undefined;

    return {
      id: item.id,
      title: item.title,
      status: item.status,
      topic: item.topic,
      createdAt: item.createdAt,
      member: person(item.creator),
      mentor: person(assignment?.counsellor.user),
      assignedAt: assignment?.assignedAt ?? null,
      replyState: state,
      waitingSince,
      waitingHours,
      overdue: waitingHours !== null && waitingHours >= REPLY_OVERDUE_HOURS,
      seenByMentor,
      memberMessages: memberStat?._count._all ?? 0,
      mentorMessages: mentorStat?._count._all ?? 0,
      memberLastAt,
      mentorLastAt,
      firstReplyHours,
      closedBy: CLOSED.includes(item.status) ? sideOf(closeLog?.actor, item.creatorId, mentorUserId) : null,
      closedAt: CLOSED.includes(item.status) ? (closeLog?.createdAt ?? item.completedAt ?? item.updatedAt) : null,
    };
  }));

  const appointmentRows = appointments.map((item) => {
    const mentorUserId = item.counsellor.userId;
    const history = logs
      .filter((log) => log.entityId === item.id && log.action !== 'DISCUSSION_STATUS_CHANGED')
      .map((log) => ({
        action: log.action === 'APPOINTMENT_RESCHEDULED' ? 'RESCHEDULED' : (metaTo(log.metadata) ?? 'UPDATED'),
        by: sideOf(log.actor, item.memberId, mentorUserId),
        at: log.createdAt,
      }));
    const flag = appointmentFlag({ status: item.status, startsAt: item.startsAt, rescheduledById: item.rescheduledById, mentorUserId }, now);
    const lastChange = [...history].reverse().find((entry) => entry.action === item.status);
    const askedAt = item.status === AppointmentStatus.RESCHEDULED ? ([...history].reverse().find((entry) => entry.action === 'RESCHEDULED')?.at ?? item.updatedAt) : item.createdAt;
    const waitingHours = flag === 'AWAITING_MENTOR' ? hoursBetween(askedAt, now) : null;
    return {
      id: item.id,
      status: item.status,
      topic: item.topic,
      startsAt: item.startsAt,
      endsAt: item.endsAt,
      createdAt: item.createdAt,
      member: person(item.member),
      mentor: person(item.counsellor.user),
      flag,
      waitingHours,
      overdue: waitingHours !== null && waitingHours >= CONFIRM_OVERDUE_HOURS,
      // Cancelled / completed / no-show: by whom. Cancellations with no audit entry were made by the app itself
      // (for example when an account was deleted).
      changedBy: lastChange?.by ?? (item.status === AppointmentStatus.CANCELLED ? 'SYSTEM' : null),
      changedAt: lastChange?.at ?? null,
      rescheduledByMentor: history.filter((entry) => entry.action === 'RESCHEDULED' && entry.by === 'MENTOR').length,
      history,
    };
  });

  const mentorRows = mentors.map((mentor) => {
    const own = discussionRows.filter((row) => row.mentor?.id === mentor.userId);
    const active = own.filter((row) => row.replyState !== 'CLOSED');
    const waiting = active.filter((row) => row.replyState === 'NO_REPLY_YET' || row.replyState === 'MEMBER_WAITING');
    const replyTimes = own.map((row) => row.firstReplyHours).filter((value): value is number => value !== null);
    const ownAppointments = appointmentRows.filter((row) => row.mentor?.id === mentor.userId);
    return {
      id: mentor.userId,
      displayName: mentor.user.displayName,
      avatarUrl: mentor.user.profile?.avatarUrl ?? null,
      availability: mentor.availability,
      area: mentor.state && mentor.lga ? { state: mentor.state, lga: mentor.lga } : null,
      activeDiscussions: active.length,
      awaitingReply: waiting.length,
      overdueReplies: waiting.filter((row) => row.overdue).length,
      longestWaitHours: waiting.reduce<number | null>((max, row) => (row.waitingHours !== null && (max === null || row.waitingHours > max) ? row.waitingHours : max), null),
      averageFirstReplyHours: replyTimes.length ? Math.round((replyTimes.reduce((sum, value) => sum + value, 0) / replyTimes.length) * 10) / 10 : null,
      closedByMentor: own.filter((row) => row.closedBy === 'MENTOR').length,
      appointmentsAwaitingConfirmation: ownAppointments.filter((row) => row.flag === 'AWAITING_MENTOR').length,
      lapsedAppointments: ownAppointments.filter((row) => row.flag === 'LAPSED').length,
      rescheduledByMentor: ownAppointments.reduce((sum, row) => sum + row.rescheduledByMentor, 0),
      noShowsMarked: ownAppointments.filter((row) => row.status === AppointmentStatus.NO_SHOW && row.changedBy === 'MENTOR').length,
    };
  });
  // Mentors with members waiting longest come first.
  mentorRows.sort((a, b) => b.overdueReplies - a.overdueReplies || (b.longestWaitHours ?? -1) - (a.longestWaitHours ?? -1) || b.awaitingReply - a.awaitingReply || (a.displayName ?? '').localeCompare(b.displayName ?? ''));

  // Discussions: members waiting longest first, then mentor-answered ones, then closed ones (latest first).
  const order: Record<ReplyState, number> = { NO_REPLY_YET: 0, MEMBER_WAITING: 0, MENTOR_REPLIED: 1, CLOSED: 2 };
  discussionRows.sort((a, b) => order[a.replyState] - order[b.replyState] || (b.waitingHours ?? 0) - (a.waitingHours ?? 0));

  const waitingRows = discussionRows.filter((row) => row.replyState === 'NO_REPLY_YET' || row.replyState === 'MEMBER_WAITING');
  return {
    generatedAt: now,
    thresholds: { replyOverdueHours: REPLY_OVERDUE_HOURS, confirmOverdueHours: CONFIRM_OVERDUE_HOURS, lookbackDays: LOOKBACK_DAYS },
    summary: {
      awaitingReply: waitingRows.length,
      overdueReplies: waitingRows.filter((row) => row.overdue).length,
      unseenByMentor: waitingRows.filter((row) => row.seenByMentor === false).length,
      appointmentsAwaitingMentor: appointmentRows.filter((row) => row.flag === 'AWAITING_MENTOR').length,
      lapsedAppointments: appointmentRows.filter((row) => row.flag === 'LAPSED').length,
      changedByMentors: appointmentRows.filter((row) => row.rescheduledByMentor > 0 || (row.status === AppointmentStatus.NO_SHOW && row.changedBy === 'MENTOR')).length
        + discussionRows.filter((row) => row.closedBy === 'MENTOR').length,
    },
    mentors: mentorRows,
    discussions: discussionRows,
    appointments: appointmentRows,
  };
}
