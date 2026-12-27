import { Injectable } from '@nestjs/common';
import { AppointmentStatus, DiscussionStatus, Prisma, UserRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { AuthenticatedUser } from '../auth/decorators/current-user.decorator';
import { adminScope, memberInArea, type Area } from '../common/admin-scope';

export const REPORT_PERIODS = [7, 30, 90, 365] as const;
const PROGRESS = ['GOOD_PROGRESS', 'SOME_PROGRESS', 'NEEDS_SUPPORT'] as const;
const round = (value: number | null | undefined, places = 2) => (value === null || value === undefined ? null : Number(value.toFixed(places)));
const nameOf = (user: { displayName: string | null; email: string } | null | undefined) => user?.displayName?.trim() || user?.email || 'Unknown';

/**
 * Reports for administrators: what mentors said about the mentees they attended, what members said about their
 * mentors (ratings), and how many people joined through Refer a friend. Read-only; one period at a time.
 */
@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * One LGA's report for an LGA admin; for the Super Admin, every LGA and state, or one LGA when `filter` names it.
   * Everything is counted by the member's sign-up LGA (mentors: by their own LGA).
   */
  async summary(actor: AuthenticatedUser, days: number, followUpOnly = false, filter?: Partial<Area>) {
    const scope = adminScope(actor);
    const wantState = filter?.state?.trim() || '';
    const wantLga = filter?.lga?.trim() || '';
    const area: Area | null = scope.all ? (wantState && wantLga ? { state: wantState, lga: wantLga } : null) : scope.area;
    // The Super Admin can also look at a whole state.
    const stateOnly = scope.all && wantState && !wantLga ? wantState : null;
    const m: Prisma.UserWhereInput = area ? memberInArea(area) : stateOnly ? { profile: { is: { stateOfResidence: stateOnly } } } : {};
    const period = (REPORT_PERIODS as readonly number[]).includes(days) ? days : 30;
    const since = new Date(Date.now() - period * 24 * 60 * 60 * 1000);
    const inPeriod = { gte: since };

    const [
      feedbackByProgress, feedbackFollowUp, feedbackEngagement, recentFeedback,
      appointmentsCompleted, discussionsCompleted, appointmentsAwaiting, discussionsAwaiting,
      ratingsByStatus, ratingsByMentor, feedbackByMentor, appointmentsByMentor, discussionsByMentor, mentors,
      referralsJoined, referralsPending, topReferrerRows, recentRatings,
    ] = await Promise.all([
      this.prisma.menteeFeedback.groupBy({ by: ['progress'], where: { createdAt: inPeriod, member: m }, _count: { _all: true } }),
      this.prisma.menteeFeedback.count({ where: { createdAt: inPeriod, followUp: true, member: m } }),
      this.prisma.menteeFeedback.aggregate({ where: { createdAt: inPeriod, member: m }, _avg: { engagement: true } }),
      this.prisma.menteeFeedback.findMany({
        where: { createdAt: inPeriod, member: m, ...(followUpOnly ? { followUp: true } : {}) },
        orderBy: { createdAt: 'desc' }, take: 30,
        select: {
          id: true, createdAt: true, engagement: true, progress: true, notes: true, followUp: true,
          counsellor: { select: { user: { select: { displayName: true, email: true } } } },
          member: { select: { displayName: true, email: true } },
          appointment: { select: { startsAt: true, topic: { select: { name: true } } } },
          discussion: { select: { title: true, topic: { select: { name: true } } } },
        },
      }),
      this.prisma.appointment.count({ where: { status: AppointmentStatus.COMPLETED, completedAt: inPeriod, member: m } }),
      this.prisma.discussion.count({ where: { status: DiscussionStatus.COMPLETED, completedAt: inPeriod, creator: m } }),
      this.prisma.appointment.count({ where: { status: AppointmentStatus.COMPLETED, completedAt: inPeriod, menteeFeedback: null, member: m } }),
      this.prisma.discussion.count({ where: { status: DiscussionStatus.COMPLETED, completedAt: inPeriod, menteeFeedback: null, assignments: { some: {} }, creator: m } }),
      this.prisma.counsellorRating.groupBy({ by: ['moderationStatus'], where: { createdAt: inPeriod, author: m }, _count: { _all: true }, _avg: { score: true } }),
      this.prisma.counsellorRating.groupBy({ by: ['counsellorId', 'moderationStatus'], where: { createdAt: inPeriod, author: m }, _count: { _all: true }, _avg: { score: true } }),
      this.prisma.menteeFeedback.groupBy({ by: ['counsellorId'], where: { createdAt: inPeriod, member: m }, _count: { _all: true } }),
      this.prisma.appointment.groupBy({ by: ['counsellorId'], where: { status: AppointmentStatus.COMPLETED, completedAt: inPeriod, member: m }, _count: { _all: true } }),
      // When a discussion is completed its mentor's assignment is released with the reason COMPLETED.
      this.prisma.discussionAssignment.groupBy({ by: ['counsellorId'], where: { releaseReason: DiscussionStatus.COMPLETED, releasedAt: inPeriod, discussion: { creator: m } }, _count: { _all: true } }),
      this.prisma.counsellorProfile.findMany({
        where: { user: { role: UserRole.COUNSELLOR }, ...(area ? { state: area.state, lga: area.lga } : stateOnly ? { state: stateOnly } : {}) },
        select: { id: true, averageRating: true, ratingCount: true, user: { select: { displayName: true, email: true, status: true } } },
      }),
      this.prisma.user.count({ where: { referredById: { not: null }, emailVerifiedAt: { not: null }, createdAt: inPeriod, ...m } }),
      this.prisma.user.count({ where: { referredById: { not: null }, emailVerifiedAt: null, createdAt: inPeriod, ...m } }),
      this.prisma.user.groupBy({
        by: ['referredById'], where: { referredById: { not: null }, emailVerifiedAt: { not: null }, createdAt: inPeriod, ...m },
        _count: { _all: true }, orderBy: { _count: { referredById: 'desc' } }, take: 5,
      }),
      // What members wrote about their mentors (rejected ratings are left out).
      this.prisma.counsellorRating.findMany({
        where: { createdAt: inPeriod, moderationStatus: { not: 'REJECTED' }, feedback: { not: null }, author: m },
        orderBy: { createdAt: 'desc' }, take: 20,
        select: {
          id: true, score: true, feedback: true, moderationStatus: true, createdAt: true,
          author: { select: { displayName: true, email: true } },
          counsellor: { select: { user: { select: { displayName: true, email: true } } } },
          discussion: { select: { title: true } },
        },
      }),
    ]);

    const referrerIds = topReferrerRows.map((row) => row.referredById).filter((id): id is string => !!id);
    const referrers = referrerIds.length
      ? await this.prisma.user.findMany({ where: { id: { in: referrerIds } }, select: { id: true, displayName: true, email: true, role: true } })
      : [];

    const progressCounts = Object.fromEntries(PROGRESS.map((key) => [key, feedbackByProgress.find((row) => row.progress === key)?._count._all ?? 0])) as Record<(typeof PROGRESS)[number], number>;
    const feedbackTotal = feedbackByProgress.reduce((sum, row) => sum + row._count._all, 0);
    const ratingStatus = (status: string) => ratingsByStatus.find((row) => row.moderationStatus === status);
    const countBy = (rows: { counsellorId: string; _count: { _all: number } }[], id: string) => rows.find((row) => row.counsellorId === id)?._count._all ?? 0;

    const mentorRows = mentors.map((mentor) => {
      const approved = ratingsByMentor.find((row) => row.counsellorId === mentor.id && row.moderationStatus === 'APPROVED');
      const pending = ratingsByMentor.find((row) => row.counsellorId === mentor.id && row.moderationStatus === 'PENDING');
      return {
        id: mentor.id,
        name: nameOf(mentor.user),
        email: mentor.user.email,
        status: mentor.user.status,
        overallRating: mentor.averageRating === null ? null : Number(mentor.averageRating),
        overallRatingCount: mentor.ratingCount,
        ratingsInPeriod: approved?._count._all ?? 0,
        averageInPeriod: round(approved?._avg.score ?? null),
        ratingsAwaitingReview: pending?._count._all ?? 0,
        sessionsCompleted: countBy(appointmentsByMentor, mentor.id) + countBy(discussionsByMentor, mentor.id),
        feedbackGiven: countBy(feedbackByMentor, mentor.id),
      };
    }).sort((a, b) => b.sessionsCompleted - a.sessionsCompleted || b.ratingsInPeriod - a.ratingsInPeriod || a.name.localeCompare(b.name));

    return {
      period: { days: period, since: since.toISOString() },
      /** What this report covers: one LGA, a whole state (lga null), or null for every LGA and state. */
      area: area ?? (stateOnly ? { state: stateOnly, lga: null } : null),
      sessions: { completed: appointmentsCompleted + discussionsCompleted, appointments: appointmentsCompleted, discussions: discussionsCompleted },
      menteeFeedback: {
        total: feedbackTotal,
        followUp: feedbackFollowUp,
        averageEngagement: round(feedbackEngagement._avg.engagement ?? null, 1),
        byProgress: progressCounts,
        awaiting: appointmentsAwaiting + discussionsAwaiting,
        recent: recentFeedback.map((item) => ({
          id: item.id,
          createdAt: item.createdAt,
          engagement: item.engagement,
          progress: item.progress,
          notes: item.notes,
          followUp: item.followUp,
          mentor: nameOf(item.counsellor.user),
          member: nameOf(item.member),
          session: item.appointment
            ? { kind: 'appointment', title: item.appointment.topic?.name ? `Appointment · ${item.appointment.topic.name}` : 'Appointment' }
            : { kind: 'discussion', title: item.discussion?.title ?? 'Discussion' },
        })),
      },
      memberRatings: {
        total: ratingsByStatus.reduce((sum, row) => sum + row._count._all, 0),
        approved: ratingStatus('APPROVED')?._count._all ?? 0,
        pending: ratingStatus('PENDING')?._count._all ?? 0,
        rejected: ratingStatus('REJECTED')?._count._all ?? 0,
        averageApproved: round(ratingStatus('APPROVED')?._avg.score ?? null),
        recent: recentRatings.filter((item) => item.feedback?.trim()).map((item) => ({
          id: item.id,
          createdAt: item.createdAt,
          score: item.score,
          feedback: item.feedback as string,
          status: item.moderationStatus,
          member: nameOf(item.author),
          mentor: nameOf(item.counsellor.user),
          session: item.discussion?.title ?? 'Appointment',
        })),
      },
      mentors: mentorRows,
      referrals: {
        joined: referralsJoined,
        awaitingVerification: referralsPending,
        topReferrers: topReferrerRows.map((row) => {
          const person = referrers.find((user) => user.id === row.referredById);
          return { name: nameOf(person), email: person?.email ?? null, role: person?.role ?? null, joined: row._count._all };
        }),
      },
    };
  }
}
