import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { MenteeFeedbackService } from '../src/mentee-feedback/mentee-feedback.service';

const mentor = { id: 'mentor-user', role: 'COUNSELLOR' } as never;
const input = { engagement: 4, progress: 'SOME_PROGRESS' as const, notes: 'Came prepared and asked good questions.', followUp: true };

function build(overrides: Record<string, any> = {}) {
  const created: any[] = [];
  const prisma: any = {
    counsellorProfile: { findUnique: async ({ where }: any) => (where.userId === 'mentor-user' ? { id: 'cp1' } : null) },
    appointment: {
      findFirst: async ({ where }: any) => (where.id === 'ap1' && where.counsellorId === 'cp1' ? { memberId: 'm1' } : null),
      findMany: async () => [{ id: 'ap1', startsAt: new Date('2026-12-01T10:00:00Z'), completedAt: new Date('2026-12-01T11:00:00Z'), topic: { name: 'Careers' }, member: { id: 'm1', displayName: 'Tolu' } }],
    },
    discussion: {
      findFirst: async ({ where }: any) => ({
        d1: { creatorId: 'm2', assignments: [{ counsellorId: 'cp1' }] },
        d2: { creatorId: 'm3', assignments: [{ counsellorId: 'someone-else' }] },
      } as any)[where.id] ?? null,
      findMany: async () => [
        { id: 'd1', title: 'Exam stress', completedAt: new Date('2026-12-03T09:00:00Z'), updatedAt: new Date(), topic: { name: 'Wellbeing' }, creator: { id: 'm2', displayName: 'Ada' }, assignments: [{ counsellorId: 'cp1' }] },
        // Handed over to another mentor before it ended: not this mentor's to give feedback on.
        { id: 'd2', title: 'Scholarships', completedAt: new Date('2026-12-04T09:00:00Z'), updatedAt: new Date(), topic: { name: 'Education' }, creator: { id: 'm3', displayName: 'Bayo' }, assignments: [{ counsellorId: 'someone-else' }] },
      ],
    },
    menteeFeedback: { create: async (args: any) => { created.push(args.data); return { id: 'fb1', createdAt: new Date() }; } },
    auditLog: { create: async () => ({}) },
    ...overrides,
  };
  return { service: new MenteeFeedbackService(prisma), created };
}

describe('mentor feedback on mentees', () => {
  it('lists completed sessions the mentor held, newest first', async () => {
    const { service } = build();
    const pending = await service.pending(mentor);
    expect(pending.map((s) => [s.kind, s.id])).toEqual([['discussion', 'd1'], ['appointment', 'ap1']]);
    expect(pending[1]).toMatchObject({ member: { displayName: 'Tolu' }, topic: 'Careers' });
  });

  it('saves feedback for the mentor’s own completed appointment', async () => {
    const { service, created } = build();
    await service.create(mentor, { ...input, appointmentId: 'ap1' });
    expect(created[0]).toMatchObject({ counsellorId: 'cp1', memberId: 'm1', appointmentId: 'ap1', discussionId: null, engagement: 4, progress: 'SOME_PROGRESS', followUp: true });
  });

  it('saves feedback for a completed discussion the mentor held, against the member who started it', async () => {
    const { service, created } = build();
    await service.create(mentor, { ...input, discussionId: 'd1' });
    expect(created[0]).toMatchObject({ memberId: 'm2', discussionId: 'd1', appointmentId: null });
  });

  it('refuses sessions that are not the mentor’s', async () => {
    const { service, created } = build();
    await expect(service.create(mentor, { ...input, appointmentId: 'someone-elses' })).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.create(mentor, { ...input, discussionId: 'd2' })).rejects.toBeInstanceOf(BadRequestException);
    expect(created.length).toBe(0);
  });

  it('needs exactly one session', async () => {
    const { service } = build();
    await expect(service.create(mentor, input)).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.create(mentor, { ...input, appointmentId: 'ap1', discussionId: 'd1' })).rejects.toBeInstanceOf(BadRequestException);
  });

  it('only one feedback per session', async () => {
    const { service } = build({ menteeFeedback: { create: async () => { throw Object.assign(new Error('unique'), { code: 'P2002' }); } } });
    await expect(service.create(mentor, { ...input, appointmentId: 'ap1' })).rejects.toBeInstanceOf(ConflictException);
  });

  it('is for mentors only', async () => {
    const { service } = build();
    await expect(service.pending({ id: 'member', role: 'MEMBER' } as never)).rejects.toBeInstanceOf(ForbiddenException);
  });
});
