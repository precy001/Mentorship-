import { BadRequestException, ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import { AppointmentStatus, DiscussionStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { AuthenticatedUser } from '../auth/decorators/current-user.decorator';
import type { Progress } from './mentee-feedback.dto';

export type FeedbackSession = {
  kind: 'appointment' | 'discussion';
  id: string;
  member: { id: string; displayName: string | null };
  title: string;
  topic: string | null;
  endedAt: Date;
};

/** How far back sessions still ask for feedback. Older ones drop off the mentor's list (they can still be read in Reports if given). */
const WINDOW_DAYS = 90;

/**
 * Mentors' feedback on the mentees they attended: one per completed appointment or completed discussion, written
 * by the mentor who held it. Members don't see it; administrators read it in Reports.
 */
@Injectable()
export class MenteeFeedbackService {
  constructor(private readonly prisma: PrismaService) {}

  private async counsellorId(user: AuthenticatedUser): Promise<string> {
    const profile = await this.prisma.counsellorProfile.findUnique({ where: { userId: user.id }, select: { id: true } });
    if (!profile) throw new ForbiddenException('Only mentors can give feedback on mentees.');
    return profile.id;
  }

  /** Completed sessions of this mentor that have no feedback yet, newest first. */
  async pending(user: AuthenticatedUser): Promise<FeedbackSession[]> {
    const counsellorId = await this.counsellorId(user);
    const since = new Date(Date.now() - WINDOW_DAYS * 24 * 60 * 60 * 1000);
    const [appointments, discussions] = await Promise.all([
      this.prisma.appointment.findMany({
        where: { counsellorId, status: AppointmentStatus.COMPLETED, menteeFeedback: null, OR: [{ completedAt: { gte: since } }, { completedAt: null, startsAt: { gte: since } }] },
        orderBy: { startsAt: 'desc' }, take: 50,
        select: { id: true, startsAt: true, completedAt: true, topic: { select: { name: true } }, member: { select: { id: true, displayName: true } } },
      }),
      this.prisma.discussion.findMany({
        // The mentor who held a discussion is its latest assignment.
        where: { status: DiscussionStatus.COMPLETED, menteeFeedback: null, completedAt: { gte: since }, assignments: { some: { counsellorId } } },
        orderBy: { completedAt: 'desc' }, take: 50,
        select: { id: true, title: true, completedAt: true, updatedAt: true, topic: { select: { name: true } }, creator: { select: { id: true, displayName: true } }, assignments: { orderBy: { assignedAt: 'desc' }, take: 1, select: { counsellorId: true } } },
      }),
    ]);
    const sessions: FeedbackSession[] = [
      ...appointments.map((a) => ({ kind: 'appointment' as const, id: a.id, member: a.member, title: 'Appointment', topic: a.topic?.name ?? null, endedAt: a.completedAt ?? a.startsAt })),
      ...discussions.filter((d) => d.assignments[0]?.counsellorId === counsellorId)
        .map((d) => ({ kind: 'discussion' as const, id: d.id, member: d.creator, title: d.title, topic: d.topic.name, endedAt: d.completedAt ?? d.updatedAt })),
    ];
    return sessions.sort((a, b) => b.endedAt.getTime() - a.endedAt.getTime());
  }

  /** This mentor's most recent feedback, for their own record. */
  async mine(user: AuthenticatedUser) {
    const counsellorId = await this.counsellorId(user);
    return this.prisma.menteeFeedback.findMany({
      where: { counsellorId }, orderBy: { createdAt: 'desc' }, take: 20,
      select: { id: true, engagement: true, progress: true, followUp: true, createdAt: true, appointmentId: true, discussionId: true, member: { select: { id: true, displayName: true } } },
    });
  }

  async create(user: AuthenticatedUser, input: { appointmentId?: string; discussionId?: string; engagement: number; progress: Progress; notes: string; followUp?: boolean }) {
    if (Boolean(input.appointmentId) === Boolean(input.discussionId)) throw new BadRequestException('Give feedback on one completed appointment or one completed discussion.');
    const counsellorId = await this.counsellorId(user);
    let memberId: string;
    if (input.appointmentId) {
      const appointment = await this.prisma.appointment.findFirst({ where: { id: input.appointmentId, counsellorId, status: AppointmentStatus.COMPLETED }, select: { memberId: true } });
      if (!appointment) throw new BadRequestException('You can only give feedback on your own completed appointments.');
      memberId = appointment.memberId;
    } else {
      const discussion = await this.prisma.discussion.findFirst({
        where: { id: input.discussionId, status: DiscussionStatus.COMPLETED },
        select: { creatorId: true, assignments: { orderBy: { assignedAt: 'desc' }, take: 1, select: { counsellorId: true } } },
      });
      if (!discussion || discussion.assignments[0]?.counsellorId !== counsellorId) throw new BadRequestException('You can only give feedback on completed discussions you held.');
      memberId = discussion.creatorId;
    }
    try {
      const feedback = await this.prisma.menteeFeedback.create({
        data: { counsellorId, memberId, appointmentId: input.appointmentId ?? null, discussionId: input.discussionId ?? null, engagement: input.engagement, progress: input.progress, notes: input.notes.trim(), followUp: !!input.followUp },
        select: { id: true, createdAt: true },
      });
      await this.prisma.auditLog.create({ data: { actorId: user.id, action: 'MENTEE_FEEDBACK_SUBMITTED', entityType: 'MenteeFeedback', entityId: feedback.id, metadata: { followUp: !!input.followUp } } }).catch(() => undefined);
      return feedback;
    } catch (error) {
      if ((error as { code?: string })?.code === 'P2002') throw new ConflictException('Feedback for this session has already been sent.');
      throw error;
    }
  }
}
