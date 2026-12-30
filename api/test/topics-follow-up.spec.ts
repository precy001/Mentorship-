import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { AdminService } from '../src/admin/admin.service';
import { DiscussionsService } from '../src/discussions/discussions.service';
import { liveTopicWhere, selectableTopicWhere } from '../src/common/topics';
import { appointmentFlag, loadMentorActivity, replyState, sideOf } from '../src/admin/mentor-activity';

const SUPER = { id: 'super-1', role: 'SUPER_ADMIN', status: 'ACTIVE' } as never;
const IKORODU_ADMIN = { id: 'admin-ik', role: 'ADMIN', status: 'ACTIVE', adminState: 'Lagos', adminLga: 'Ikorodu' } as never;
const IKORODU = { state: 'Lagos', lga: 'Ikorodu' };
const IN_IKORODU = { profile: { is: { stateOfResidence: 'Lagos', profileData: { path: ['lga'], equals: 'Ikorodu' } } } };

describe('which topics still exist', () => {
  it('deleted topics are gone everywhere; topics an LGA deleted are gone for that LGA only', () => {
    expect(liveTopicWhere(null)).toEqual({ deletedAt: null });
    expect(liveTopicWhere('all')).toEqual({ deletedAt: null });
    expect(liveTopicWhere(IKORODU)).toEqual({ deletedAt: null, areaRemovals: { none: IKORODU } });
    expect(selectableTopicWhere(IKORODU)).toEqual({ isActive: true, deletedAt: null, areaRemovals: { none: IKORODU } });
  });

  it('members only see, and can only start discussions on, topics that exist for their LGA', async () => {
    const seen: unknown[] = [];
    const prisma: any = {
      userProfile: { findUnique: async () => ({ stateOfResidence: 'Lagos', profileData: { lga: 'Ikorodu' } }) },
      counsellingTopic: {
        findMany: async (args: unknown) => { seen.push(args); return []; },
        findFirst: async (args: unknown) => { seen.push(args); return null; },
      },
    };
    const service = new DiscussionsService(prisma);
    const member = { id: 'm1', role: 'MEMBER' } as never;
    await service.listTopics(member);
    expect((seen[0] as any).where).toEqual(selectableTopicWhere(IKORODU));
    await expect(service.create(member, { topicId: 't1', title: 'Help', message: 'Hello' })).rejects.toBeInstanceOf(BadRequestException);
    expect((seen[1] as any).where).toEqual({ id: 't1', ...selectableTopicWhere(IKORODU) });
  });

  it('the migration only adds a column and a table, and can run twice', () => {
    const sql = readFileSync(join(__dirname, '../prisma/migrations/20261230150000_topic_deletion/migration.sql'), 'utf8');
    expect(sql).toContain('ADD COLUMN IF NOT EXISTS "deletedAt"');
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS "TopicAreaRemoval"');
    // (The foreign key's ON DELETE / ON UPDATE rule is not a statement.)
    const statements = sql.split('\n').filter((line) => !line.trim().startsWith('--')).join('\n').replace('ON DELETE CASCADE ON UPDATE CASCADE', '');
    expect(statements).not.toMatch(/\bDELETE\b|\bDROP\b|\bTRUNCATE\b|\bUPDATE\b/i);
  });
});

describe('deleting a mentoring topic (trash icon)', () => {
  function build(opts: { removedAlready?: boolean; waiting?: { id: string; title: string; creatorId: string }[] } = {}) {
    const calls: Record<string, any[]> = {};
    const record = (name: string, result: unknown = {}) => jest.fn(async (args: unknown) => { (calls[name] ??= []).push(args); return typeof result === 'function' ? (result as (a: unknown) => unknown)(args) : result; });
    const tx: any = {
      counsellingTopic: { update: record('topic.update') },
      topicAreaRemoval: { create: record('removal.create') },
      counsellorTopicAssignment: { deleteMany: record('assignments.deleteMany', { count: 2 }) },
      discussion: { findMany: record('discussion.findMany', opts.waiting ?? []), update: record('discussion.update') },
      userNotification: { create: record('notification.create') },
      auditLog: { create: record('auditLog.create') },
    };
    const prisma: any = {
      counsellingTopic: { findFirst: async () => ({ id: 't1', name: 'Academic Support' }) },
      topicAreaRemoval: {
        findUnique: async () => (opts.removedAlready ? { id: 'r1' } : null),
        deleteMany: record('removal.deleteMany', { count: opts.removedAlready ? 1 : 0 }),
      },
      auditLog: { create: record('auditLog.create') },
      $transaction: async (work: (t: unknown) => unknown) => work(tx),
    };
    return { service: new AdminService(prisma, {} as never, {} as never, {} as never, {} as never), calls, prisma };
  }

  it('the Super Admin deletes it for every LGA; past discussions keep it; waiting ones are closed and members told', async () => {
    const { service, calls } = build({ waiting: [{ id: 'd1', title: 'Exams', creatorId: 'member-1' }] });
    await expect(service.deleteTopic(SUPER, 't1')).resolves.toEqual({ id: 't1', name: 'Academic Support', scope: 'ALL', mentorsUnassigned: 2, waitingDiscussionsClosed: 1 });
    expect(calls['topic.update'][0].data).toEqual({ deletedAt: expect.any(Date), isActive: false });
    expect(calls['removal.create']).toBeUndefined();
    expect(calls['assignments.deleteMany'][0].where).toEqual({ topicId: 't1' });
    expect(calls['discussion.findMany'][0].where).toEqual({ topicId: 't1', status: { in: ['OPEN', 'REASSIGNMENT_REQUIRED'] }, assignments: { none: { releasedAt: null } } });
    expect(calls['discussion.update'][0]).toEqual({ where: { id: 'd1' }, data: { status: 'CANCELLED' } });
    expect(calls['notification.create'][0].data).toMatchObject({ userId: 'member-1', title: 'Discussion closed' });
    expect(calls['auditLog.create'][0].data).toMatchObject({ actorId: 'super-1', action: 'TOPIC_DELETED', entityId: 't1', metadata: { name: 'Academic Support', mentorsUnassigned: 2, waitingDiscussionsClosed: 1 } });
  });

  it('an LGA admin deletes it for their own LGA only: only that LGA\'s mentors and waiting discussions are touched', async () => {
    const { service, calls } = build();
    await expect(service.deleteTopic(IKORODU_ADMIN, 't1')).resolves.toMatchObject({ scope: 'LGA' });
    expect(calls['topic.update']).toBeUndefined();
    expect(calls['removal.create'][0].data).toEqual({ topicId: 't1', state: 'Lagos', lga: 'Ikorodu', removedById: 'admin-ik' });
    expect(calls['assignments.deleteMany'][0].where).toEqual({ topicId: 't1', counsellor: IKORODU });
    expect(calls['discussion.findMany'][0].where.creator).toEqual(IN_IKORODU);
    expect(calls['auditLog.create'][0].data).toMatchObject({ action: 'TOPIC_REMOVED_FROM_LGA', metadata: { state: 'Lagos', lga: 'Ikorodu' } });
  });

  it('an LGA admin cannot delete it twice, and can restore it; the Super Admin cannot restore a deleted topic', async () => {
    await expect(build({ removedAlready: true }).service.deleteTopic(IKORODU_ADMIN, 't1')).rejects.toBeInstanceOf(BadRequestException);
    const { service, calls } = build({ removedAlready: true });
    await expect(service.restoreTopic(IKORODU_ADMIN, 't1')).resolves.toEqual({ id: 't1', name: 'Academic Support' });
    expect(calls['removal.deleteMany'][0].where).toEqual({ topicId: 't1', state: 'Lagos', lga: 'Ikorodu' });
    expect(calls['auditLog.create'][0].data).toMatchObject({ action: 'TOPIC_RESTORED_TO_LGA' });
    await expect(build().service.restoreTopic(IKORODU_ADMIN, 't1')).rejects.toBeInstanceOf(BadRequestException);
    await expect(build().service.restoreTopic(SUPER, 't1')).rejects.toBeInstanceOf(BadRequestException);
  });

  it('a topic already deleted for everyone is not found', async () => {
    const { service, prisma } = build();
    prisma.counsellingTopic.findFirst = async () => null;
    await expect(service.deleteTopic(SUPER, 't1')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('the topic list hides deleted topics, shows an LGA admin their own LGA\'s counts and what they deleted', async () => {
    let args: any;
    const prisma: any = {
      counsellingTopic: {
        findMany: async (a: unknown) => {
          args = a;
          return [
            { id: 't1', name: 'Academic Support', isActive: true, _count: { counsellors: 1, discussions: 1 }, areaRemovals: [IKORODU] },
            { id: 't2', name: 'Careers', isActive: true, _count: { counsellors: 0, discussions: 0 }, areaRemovals: [] },
          ];
        },
      },
    };
    const service = new AdminService(prisma, {} as never, {} as never, {} as never, {} as never);
    const forAdmin = await service.listTopics(IKORODU_ADMIN);
    expect(args.where).toEqual({ deletedAt: null });
    expect(args.include._count.select.counsellors).toEqual({ where: { counsellor: IKORODU } });
    expect(args.include._count.select.discussions).toEqual({ where: { creator: IN_IKORODU } });
    expect(forAdmin.map((t: any) => [t.id, t.removedInArea, t.removedIn])).toEqual([['t1', true, []], ['t2', false, []]]);
    const forSuper = await service.listTopics(SUPER);
    expect(args.include._count.select).toEqual({ counsellors: true, discussions: true });
    expect(forSuper[0]).toMatchObject({ removedInArea: false, removedIn: [IKORODU] });
  });

  it('a deleted topic\'s name can be used again', async () => {
    let where: any;
    const prisma: any = {
      counsellingTopic: {
        findFirst: async (a: any) => { where = a.where; return null; },
        create: async (a: any) => ({ id: 'new', ...a.data }),
      },
      auditLog: { create: async () => ({}) },
    };
    await new AdminService(prisma, {} as never, {} as never, {} as never, {} as never).createTopic(SUPER, 'Academic Support');
    expect(where).toEqual({ name: { equals: 'Academic Support', mode: 'insensitive' }, deletedAt: null });
  });
});

describe('mentor follow-up: rules', () => {
  const t = (iso: string) => new Date(iso);

  it('tells whether the member is waiting for their mentor', () => {
    expect(replyState({ status: 'ASSIGNED' as never, assignedAt: t('2026-12-28T10:00:00Z'), mentorLastAt: null, memberLastAt: t('2026-12-28T09:00:00Z') })).toBe('NO_REPLY_YET');
    expect(replyState({ status: 'IN_PROGRESS' as never, assignedAt: null, mentorLastAt: t('2026-12-28T10:00:00Z'), memberLastAt: t('2026-12-28T11:00:00Z') })).toBe('MEMBER_WAITING');
    expect(replyState({ status: 'IN_PROGRESS' as never, assignedAt: null, mentorLastAt: t('2026-12-28T12:00:00Z'), memberLastAt: t('2026-12-28T11:00:00Z') })).toBe('MENTOR_REPLIED');
    expect(replyState({ status: 'COMPLETED' as never, assignedAt: null, mentorLastAt: null, memberLastAt: null })).toBe('CLOSED');
  });

  it('works out who did something from the audit trail', () => {
    expect(sideOf({ id: 'member-1', role: 'MEMBER' as never }, 'member-1', 'mentor-1')).toBe('MEMBER');
    expect(sideOf({ id: 'mentor-1', role: 'COUNSELLOR' as never }, 'member-1', 'mentor-1')).toBe('MENTOR');
    expect(sideOf({ id: 'admin-ik', role: 'ADMIN' as never }, 'member-1', 'mentor-1')).toBe('ADMIN');
    expect(sideOf(null, 'member-1', 'mentor-1')).toBe('SYSTEM');
  });

  it('flags appointment requests the mentor has not answered, and ones that lapsed', () => {
    const now = t('2026-12-30T12:00:00Z');
    const base = { rescheduledById: null, mentorUserId: 'mentor-1' };
    expect(appointmentFlag({ ...base, status: 'REQUESTED' as never, startsAt: t('2027-01-02T10:00:00Z') }, now)).toBe('AWAITING_MENTOR');
    expect(appointmentFlag({ ...base, status: 'REQUESTED' as never, startsAt: t('2026-12-29T10:00:00Z') }, now)).toBe('LAPSED');
    expect(appointmentFlag({ ...base, status: 'RESCHEDULED' as never, rescheduledById: 'mentor-1', startsAt: t('2027-01-02T10:00:00Z') }, now)).toBe('AWAITING_MEMBER');
    expect(appointmentFlag({ ...base, status: 'RESCHEDULED' as never, rescheduledById: 'member-1', startsAt: t('2027-01-02T10:00:00Z') }, now)).toBe('AWAITING_MENTOR');
    expect(appointmentFlag({ ...base, status: 'CONFIRMED' as never, startsAt: t('2027-01-02T10:00:00Z') }, now)).toBeNull();
  });
});

describe('mentor follow-up: the admin\'s view', () => {
  const now = new Date('2026-12-30T12:00:00Z');
  const ago = (hours: number) => new Date(now.getTime() - hours * 3_600_000);
  const person = (id: string, name: string) => ({ id, displayName: name, profile: { avatarUrl: null } });
  const grace = person('mentor-1', 'Grace Okafor');
  const assignment = (assignedAt: Date, mentor = grace) => [{ assignedAt, releasedAt: null, counsellor: { userId: mentor.id, user: mentor } }];

  function build() {
    const calls: Record<string, any[]> = {};
    const prisma: any = {
      discussion: {
        findMany: async (args: unknown) => {
          (calls.discussions ??= []).push(args);
          return [
            // Assigned two days ago; Grace has not written anything and has not opened it.
            { id: 'd1', title: 'Exams', status: 'ASSIGNED', createdAt: ago(50), updatedAt: ago(48), completedAt: null, creatorId: 'member-1', topic: { id: 't1', name: 'Academic Support' }, creator: person('member-1', 'Ada'), assignments: assignment(ago(48)) },
            // Grace replied, then the member wrote again three hours ago.
            { id: 'd2', title: 'CV', status: 'IN_PROGRESS', createdAt: ago(30), updatedAt: ago(3), completedAt: null, creatorId: 'member-2', topic: { id: 't2', name: 'Careers' }, creator: person('member-2', 'Bayo'), assignments: assignment(ago(29)) },
            // Grace closed this one.
            { id: 'd3', title: 'Loans', status: 'COMPLETED', createdAt: ago(100), updatedAt: ago(20), completedAt: ago(20), creatorId: 'member-3', topic: { id: 't3', name: 'Business' }, creator: person('member-3', 'Chi'), assignments: [{ assignedAt: ago(99), releasedAt: ago(20), counsellor: { userId: 'mentor-1', user: grace } }] },
          ];
        },
      },
      appointment: {
        findMany: async (args: unknown) => {
          (calls.appointments ??= []).push(args);
          return [
            { id: 'a1', status: 'REQUESTED', startsAt: new Date('2027-01-03T10:00:00Z'), endsAt: new Date('2027-01-03T11:00:00Z'), createdAt: ago(30), updatedAt: ago(30), memberId: 'member-1', rescheduledById: null, topic: { id: 't1', name: 'Academic Support' }, member: person('member-1', 'Ada'), counsellor: { userId: 'mentor-1', user: grace } },
            { id: 'a2', status: 'REQUESTED', startsAt: ago(5), endsAt: ago(4), createdAt: ago(72), updatedAt: ago(72), memberId: 'member-2', rescheduledById: null, topic: null, member: person('member-2', 'Bayo'), counsellor: { userId: 'mentor-1', user: grace } },
            { id: 'a3', status: 'NO_SHOW', startsAt: ago(26), endsAt: ago(25), createdAt: ago(80), updatedAt: ago(24), memberId: 'member-3', rescheduledById: 'mentor-1', topic: null, member: person('member-3', 'Chi'), counsellor: { userId: 'mentor-1', user: grace } },
          ];
        },
      },
      counsellorProfile: { findMany: async (args: unknown) => { (calls.mentors ??= []).push(args); return [{ id: 'cp1', userId: 'mentor-1', availability: 'AVAILABLE', state: 'Lagos', lga: 'Ikorodu', user: grace }]; } },
      discussionMessage: {
        groupBy: async () => [
          { discussionId: 'd1', authorId: 'member-1', _count: { _all: 1 }, _min: { createdAt: ago(50) }, _max: { createdAt: ago(50) } },
          { discussionId: 'd2', authorId: 'member-2', _count: { _all: 3 }, _min: { createdAt: ago(30) }, _max: { createdAt: ago(3) } },
          { discussionId: 'd2', authorId: 'mentor-1', _count: { _all: 2 }, _min: { createdAt: ago(27) }, _max: { createdAt: ago(10) } },
          { discussionId: 'd3', authorId: 'member-3', _count: { _all: 2 }, _min: { createdAt: ago(100) }, _max: { createdAt: ago(40) } },
          { discussionId: 'd3', authorId: 'mentor-1', _count: { _all: 2 }, _min: { createdAt: ago(90) }, _max: { createdAt: ago(21) } },
        ],
        findMany: async (args: any) => {
          // Must never ask for message text.
          expect(args.select).toEqual({ createdAt: true, readAt: true });
          if (args.where.discussionId === 'd1') return [{ createdAt: ago(50), readAt: null }];
          return [{ createdAt: ago(3), readAt: ago(2) }];
        },
      },
      auditLog: {
        findMany: async () => [
          { entityId: 'd3', action: 'DISCUSSION_STATUS_CHANGED', metadata: { from: 'IN_PROGRESS', to: 'COMPLETED' }, createdAt: ago(20), actor: { id: 'mentor-1', role: 'COUNSELLOR' } },
          { entityId: 'a3', action: 'APPOINTMENT_RESCHEDULED', metadata: {}, createdAt: ago(60), actor: { id: 'mentor-1', role: 'COUNSELLOR' } },
          { entityId: 'a3', action: 'APPOINTMENT_STATUS_CHANGED', metadata: { from: 'RESCHEDULED', to: 'CONFIRMED' }, createdAt: ago(50), actor: { id: 'member-3', role: 'MEMBER' } },
          { entityId: 'a3', action: 'APPOINTMENT_STATUS_CHANGED', metadata: { from: 'CONFIRMED', to: 'NO_SHOW' }, createdAt: ago(24), actor: { id: 'mentor-1', role: 'COUNSELLOR' } },
        ],
      },
    };
    return { prisma, calls };
  }

  it('shows who is waiting for their mentor and for how long, without reading any message', async () => {
    const { prisma } = build();
    const result = await loadMentorActivity(prisma, { all: false, area: IKORODU }, now);
    const [d1, d2, d3] = ['d1', 'd2', 'd3'].map((id) => result.discussions.find((row) => row.id === id)!);
    expect(d1).toMatchObject({ replyState: 'NO_REPLY_YET', waitingHours: 48, overdue: true, seenByMentor: false, mentor: { displayName: 'Grace Okafor' } });
    expect(d2).toMatchObject({ replyState: 'MEMBER_WAITING', waitingHours: 3, overdue: false, seenByMentor: true, firstReplyHours: 2 });
    expect(d3).toMatchObject({ replyState: 'CLOSED', closedBy: 'MENTOR' });
    expect(result.discussions[0].id).toBe('d1'); // longest wait first
    expect(JSON.stringify(result)).not.toMatch(/"body"/);
  });

  it('shows what happened to appointments and who did it', async () => {
    const { prisma } = build();
    const result = await loadMentorActivity(prisma, { all: false, area: IKORODU }, now);
    const [a1, a2, a3] = ['a1', 'a2', 'a3'].map((id) => result.appointments.find((row) => row.id === id)!);
    expect(a1).toMatchObject({ flag: 'AWAITING_MENTOR', waitingHours: 30, overdue: true });
    expect(a2).toMatchObject({ flag: 'LAPSED' });
    expect(a3).toMatchObject({ flag: null, changedBy: 'MENTOR', rescheduledByMentor: 1 });
    expect(a3.history.map((entry) => `${entry.action}:${entry.by}`)).toEqual(['RESCHEDULED:MENTOR', 'CONFIRMED:MEMBER', 'NO_SHOW:MENTOR']);
  });

  it('sums it up per mentor, for the admin\'s own LGA only', async () => {
    const { prisma, calls } = build();
    const result = await loadMentorActivity(prisma, { all: false, area: IKORODU }, now);
    expect(calls.mentors[0].where).toMatchObject({ state: 'Lagos', lga: 'Ikorodu' });
    expect(calls.discussions[0].where.creator).toEqual(IN_IKORODU);
    expect(calls.appointments[0].where.member).toEqual(IN_IKORODU);
    expect(result.mentors[0]).toMatchObject({ displayName: 'Grace Okafor', activeDiscussions: 2, awaitingReply: 2, overdueReplies: 1, longestWaitHours: 48, closedByMentor: 1, appointmentsAwaitingConfirmation: 1, lapsedAppointments: 1, rescheduledByMentor: 1, noShowsMarked: 1 });
    expect(result.summary).toEqual({ awaitingReply: 2, overdueReplies: 1, unseenByMentor: 1, appointmentsAwaitingMentor: 1, lapsedAppointments: 1, changedByMentors: 2 });
  });
});
