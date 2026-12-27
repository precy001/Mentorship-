import 'reflect-metadata';
import { ROLES_KEY } from '../src/auth/decorators/roles.decorator';
import { ReportsController } from '../src/reports/reports.controller';
import { ReportsService } from '../src/reports/reports.service';

const SUPER = { id: 'admin-1', email: 'super@example.com', role: 'SUPER_ADMIN', status: 'ACTIVE' } as never;


function build() {
  const calls: Record<string, any[]> = {};
  const log = (name: string, value: any) => async (args: any) => { (calls[name] ??= []).push(args); return typeof value === 'function' ? value(args) : value; };
  const prisma = {
    menteeFeedback: {
      groupBy: log('feedbackGroupBy', (args: any) => args.by[0] === 'progress'
        ? [{ progress: 'GOOD_PROGRESS', _count: { _all: 3 } }, { progress: 'NEEDS_SUPPORT', _count: { _all: 1 } }]
        : [{ counsellorId: 'cp1', _count: { _all: 4 } }]),
      count: log('feedbackCount', 1),
      aggregate: log('feedbackAggregate', { _avg: { engagement: 3.75 } }),
      findMany: log('feedbackFindMany', [{
        id: 'fb1', createdAt: new Date('2026-12-20T10:00:00Z'), engagement: 2, progress: 'NEEDS_SUPPORT', notes: 'Missed two sessions; worried about exams.', followUp: true,
        counsellor: { user: { displayName: 'Mentor One', email: 'one@example.com' } }, member: { displayName: null, email: 'kid@example.com' },
        appointment: { startsAt: new Date(), topic: { name: 'Careers' } }, discussion: null,
      }]),
    },
    appointment: {
      count: log('appointmentCount', (args: any) => (args.where.menteeFeedback === null ? 1 : 5)),
      groupBy: log('appointmentGroupBy', [{ counsellorId: 'cp1', _count: { _all: 5 } }]),
    },
    discussion: { count: log('discussionCount', (args: any) => (args.where.menteeFeedback === null ? 0 : 2)) },
    discussionAssignment: { groupBy: log('assignmentGroupBy', [{ counsellorId: 'cp1', _count: { _all: 2 } }]) },
    counsellorRating: {
      groupBy: log('ratingGroupBy', (args: any) => args.by.length === 1
        ? [{ moderationStatus: 'APPROVED', _count: { _all: 4 }, _avg: { score: 4.5 } }, { moderationStatus: 'PENDING', _count: { _all: 2 }, _avg: { score: 3 } }]
        : [{ counsellorId: 'cp1', moderationStatus: 'APPROVED', _count: { _all: 4 }, _avg: { score: 4.5 } }, { counsellorId: 'cp2', moderationStatus: 'PENDING', _count: { _all: 2 }, _avg: { score: 3 } }]),
      findMany: log('ratingFindMany', [{ id: 'r1', score: 5, feedback: 'Very helpful with my CV.', moderationStatus: 'APPROVED', createdAt: new Date(), author: { displayName: 'Tolu', email: 't@x.com' }, counsellor: { user: { displayName: 'Mentor One', email: 'one@example.com' } }, discussion: null }]),
    },
    counsellorProfile: {
      findMany: log('mentors', [
        { id: 'cp2', averageRating: null, ratingCount: 0, user: { displayName: 'Mentor Two', email: 'two@example.com', status: 'ACTIVE' } },
        { id: 'cp1', averageRating: '4.40', ratingCount: 10, user: { displayName: 'Mentor One', email: 'one@example.com', status: 'ACTIVE' } },
      ]),
    },
    user: {
      count: log('userCount', (args: any) => (args.where.emailVerifiedAt === null ? 2 : 6)),
      groupBy: log('userGroupBy', [{ referredById: 'u9', _count: { _all: 4 } }]),
      findMany: log('userFindMany', [{ id: 'u9', displayName: 'Chioma', email: 'chioma@example.com', role: 'MEMBER' }]),
    },
  };
  return { service: new ReportsService(prisma as never), calls };
}

describe('reports for administrators', () => {
  it('are open to Admin and Super Admin only', () => {
    expect(Reflect.getMetadata(ROLES_KEY, ReportsController)).toEqual(['ADMIN', 'SUPER_ADMIN']);
  });

  it('collects mentor feedback, member ratings and referrals for the period', async () => {
    const { service } = build();
    const report = await service.summary(SUPER, 30);
    expect(report.period.days).toBe(30);
    expect(report.sessions).toEqual({ completed: 7, appointments: 5, discussions: 2 });
    expect(report.menteeFeedback).toMatchObject({ total: 4, followUp: 1, averageEngagement: 3.8, awaiting: 1, byProgress: { GOOD_PROGRESS: 3, SOME_PROGRESS: 0, NEEDS_SUPPORT: 1 } });
    expect(report.menteeFeedback.recent[0]).toMatchObject({ mentor: 'Mentor One', member: 'kid@example.com', followUp: true, session: { kind: 'appointment', title: 'Appointment · Careers' } });
    expect(report.memberRatings).toMatchObject({ total: 6, approved: 4, pending: 2, rejected: 0, averageApproved: 4.5 });
    expect(report.memberRatings.recent).toEqual([expect.objectContaining({ score: 5, feedback: 'Very helpful with my CV.', member: 'Tolu', mentor: 'Mentor One', session: 'Appointment', status: 'APPROVED' })]);
    expect(report.mentors.map((m) => m.name)).toEqual(['Mentor One', 'Mentor Two']);
    expect(report.mentors[0]).toMatchObject({ overallRating: 4.4, overallRatingCount: 10, ratingsInPeriod: 4, averageInPeriod: 4.5, sessionsCompleted: 7, feedbackGiven: 4, ratingsAwaitingReview: 0 });
    expect(report.mentors[1]).toMatchObject({ ratingsAwaitingReview: 2, sessionsCompleted: 0, averageInPeriod: null });
    expect(report.referrals).toEqual({ joined: 6, awaitingVerification: 2, topReferrers: [{ name: 'Chioma', email: 'chioma@example.com', role: 'MEMBER', joined: 4 }] });
  });

  it('falls back to 30 days for an unknown period and can list only follow-ups', async () => {
    const { service, calls } = build();
    const report = await service.summary(SUPER, 12, true);
    expect(report.period.days).toBe(30);
    expect(calls.feedbackFindMany[0].where.followUp).toBe(true);
  });
});
