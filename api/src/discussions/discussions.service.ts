import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { CounsellorAvailability, DiscussionStatus, UserRole, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { AuthenticatedUser } from '../auth/decorators/current-user.decorator';
import { assignWaitingDiscussions, MAX_ACTIVE_DISCUSSIONS, mentorsForMember, syncCounsellorWorkload } from './assignment.util';
import { adminScope, memberArea, scopedMemberWhere } from '../common/admin-scope';
import { adminCanSeeMember, viewerArea } from '../common/viewer-area';
import { selectableTopicWhere } from '../common/topics';
import { fromOtherSide, isFromOtherSide, viewerSide } from './receipts';
import { PERSON } from '../common/person';

const AUTHOR = { select: { id: true, displayName: true, role: true } } as const;

const ACTIVE_ASSIGNMENTS = { where: { releasedAt: null }, select: { counsellor: { select: { userId: true } } } } as const;

@Injectable()
export class DiscussionsService {
  constructor(private readonly prisma: PrismaService) {}

  async counsellorProfile(userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { role: true } });
    if (user?.role !== UserRole.COUNSELLOR) throw new ForbiddenException('Mentor access is required.');
    const profile = await this.prisma.counsellorProfile.findUnique({ where: { userId }, include: { topics: { include: { topic: { select: { id: true, name: true } } } } } });
    if (!profile) throw new NotFoundException('Mentor profile not found.');
    const activeDiscussions = await this.prisma.discussionAssignment.count({ where: { counsellorId: profile.id, releasedAt: null, discussion: { status: { in: [DiscussionStatus.ASSIGNED, DiscussionStatus.IN_PROGRESS, DiscussionStatus.WAITING_FOR_MEMBER] } } } });
    let availability = profile.availability;
    if (activeDiscussions >= 5 && availability === CounsellorAvailability.AVAILABLE) {
      await this.prisma.counsellorProfile.update({ where: { id: profile.id }, data: { availability: CounsellorAvailability.BUSY } });
      availability = CounsellorAvailability.BUSY;
    } else if (activeDiscussions < 5 && availability === CounsellorAvailability.BUSY) {
      await this.prisma.counsellorProfile.update({ where: { id: profile.id }, data: { availability: CounsellorAvailability.AVAILABLE } });
      availability = CounsellorAvailability.AVAILABLE;
    }
    return { availability, activeDiscussions, averageRating: profile.averageRating === null ? null : Number(profile.averageRating), ratingCount: profile.ratingCount, topics: profile.topics.map(item => item.topic) };
  }

  async setCounsellorAvailability(userId: string, availability: CounsellorAvailability) {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { role: true } });
    if (user?.role !== UserRole.COUNSELLOR) throw new ForbiddenException('Mentor access is required.');
    const profile = await this.prisma.counsellorProfile.findUnique({ where: { userId } });
    if (!profile) throw new NotFoundException('Mentor profile not found.');
    const active = await this.prisma.discussionAssignment.count({ where: { counsellorId: profile.id, releasedAt: null, discussion: { status: { in: [DiscussionStatus.ASSIGNED, DiscussionStatus.IN_PROGRESS, DiscussionStatus.WAITING_FOR_MEMBER] } } } });
    if (availability === CounsellorAvailability.AVAILABLE && active >= MAX_ACTIVE_DISCUSSIONS) throw new BadRequestException('You have five active discussions and cannot accept another assignment.');
    return this.prisma.$transaction(async tx => {
      const updated = await tx.counsellorProfile.update({ where: { id: profile.id }, data: { availability } });
      await tx.auditLog.create({ data: { actorId: userId, action: 'COUNSELLOR_AVAILABILITY_CHANGED', entityType: 'CounsellorProfile', entityId: profile.id, metadata: { availability } } });
      // Becoming available is the moment queued discussions for this counsellor's topics can be picked up.
      if (availability === CounsellorAvailability.AVAILABLE) await assignWaitingDiscussions(tx, profile.id);
      return tx.counsellorProfile.findUniqueOrThrow({ where: { id: updated.id } });
    }, { isolationLevel: 'Serializable' });
  }

  /** The topics this person can see: switched on, not deleted, and not deleted by their LGA's admin. */
  async listTopics(user?: AuthenticatedUser) {
    const area = await viewerArea(this.prisma, user);
    return this.prisma.counsellingTopic.findMany({ where: selectableTopicWhere(area), orderBy: { name: 'asc' }, select: { id: true, name: true, description: true } });
  }

  async create(user: AuthenticatedUser, input: { topicId: string; title: string; message: string }) {
    if (user.role !== UserRole.MEMBER) throw new ForbiddenException('Only member accounts can start a mentoring discussion.');
    // Members are matched with mentors from their own LGA.
    const area = await memberArea(this.prisma, user.id);
    const topic = await this.prisma.counsellingTopic.findFirst({ where: { id: input.topicId, ...selectableTopicWhere(area) } });
    if (!topic) throw new BadRequestException('The selected mentoring topic is unavailable.');
    return this.prisma.$transaction(async tx => {
      const discussion = await tx.discussion.create({ data: { creatorId: user.id, topicId: topic.id, title: input.title.trim(), status: DiscussionStatus.OPEN } });
      await tx.discussionMessage.create({ data: { discussionId: discussion.id, authorId: user.id, body: input.message.trim() } });
      const counsellors = await tx.counsellorProfile.findMany({
        where: { availability: CounsellorAvailability.AVAILABLE, topics: { some: { topicId: topic.id } }, user: { status: 'ACTIVE' }, ...mentorsForMember(area) },
        select: { id: true },
      });
      const candidates: { id: string; active: number; appointmentLoad: number }[] = [];
      for (const counsellor of counsellors) {
        const [active, appointmentLoad] = await Promise.all([
          tx.discussionAssignment.count({ where: { counsellorId: counsellor.id, releasedAt: null, discussion: { status: { in: [DiscussionStatus.ASSIGNED, DiscussionStatus.IN_PROGRESS, DiscussionStatus.WAITING_FOR_MEMBER] } } } }),
          tx.appointment.count({ where: { counsellorId: counsellor.id, status: { in: ['REQUESTED', 'CONFIRMED', 'RESCHEDULED'] }, startsAt: { gte: new Date() } } }),
        ]);
        if (active < 5) candidates.push({ id: counsellor.id, active, appointmentLoad });
      }
      candidates.sort((a, b) => a.active - b.active || a.appointmentLoad - b.appointmentLoad);
      if (candidates[0]) {
        await tx.discussionAssignment.create({ data: { discussionId: discussion.id, counsellorId: candidates[0].id, assignedByRule: 'TOPIC_AVAILABILITY_LOAD' } });
        await tx.discussion.update({ where: { id: discussion.id }, data: { status: DiscussionStatus.ASSIGNED } });
        const assignedCounsellor = await tx.counsellorProfile.findUnique({ where: { id: candidates[0].id }, select: { userId: true } });
        if (assignedCounsellor) {
          await tx.userNotification.create({ data: { userId: assignedCounsellor.userId, title: 'New mentoring discussion', body: `A member has started a discussion about ${topic.name}.`, type: 'DISCUSSION' } });
          const activeAfterAssignment = await tx.discussionAssignment.count({ where: { counsellorId: candidates[0].id, releasedAt: null, discussion: { status: { in: [DiscussionStatus.ASSIGNED, DiscussionStatus.IN_PROGRESS, DiscussionStatus.WAITING_FOR_MEMBER] } } } });
          if (activeAfterAssignment >= 5) await tx.counsellorProfile.update({ where: { id: candidates[0].id }, data: { availability: CounsellorAvailability.BUSY } });
        }
        await tx.userNotification.create({ data: { userId: user.id, title: 'Mentor assigned', body: `Your ${topic.name} discussion has been assigned to a mentor.`, type: 'DISCUSSION' } });
        return tx.discussion.update({ where: { id: discussion.id }, data: { status: DiscussionStatus.ASSIGNED }, include: { topic: true, assignments: { include: { counsellor: { include: { user: PERSON } } } }, messages: { orderBy: { createdAt: 'asc' } } } });
      }
      await tx.userNotification.create({ data: { userId: user.id, title: 'Discussion received', body: `Your ${topic.name} discussion has been received. We will notify you when a mentor becomes available.`, type: 'DISCUSSION' } });
      return tx.discussion.findUnique({ where: { id: discussion.id }, include: { topic: true, messages: { orderBy: { createdAt: 'asc' } } } });
    }, { isolationLevel: 'Serializable' });
  }

  /** The discussions this person takes part in (all of them for administrators), with how many messages they haven't seen. */
  async list(user: AuthenticatedUser) {
    // Administrators see only the discussions of members in their own LGA (every LGA for the Super Admin); this
    // used to list every discussion in every LGA. Opening one was already limited the same way (assertAccess).
    const where: Prisma.DiscussionWhereInput = user.role === UserRole.MEMBER
      ? { creatorId: user.id }
      : user.role === UserRole.COUNSELLOR
        ? { assignments: { some: { releasedAt: null, counsellor: { userId: user.id } } } }
        : { creator: scopedMemberWhere(adminScope(user)) };
    const discussions = await this.prisma.discussion.findMany({ where, orderBy: { updatedAt: 'desc' }, include: {
      topic: { select: { id: true, name: true } }, creator: PERSON,
      assignments: { where: { releasedAt: null }, include: { counsellor: { include: { user: PERSON } } } },
      _count: { select: { messages: true } },
      // Only the author of each message not seen yet: enough to count the unread ones from the other side.
      messages: { where: { readAt: null }, select: { authorId: true } },
    } });
    return discussions.map(({ messages, ...discussion }) => {
      const side = viewerSide(user, discussion);
      const unreadCount = side ? messages.filter((message) => isFromOtherSide(side, discussion.creatorId, message.authorId)).length : 0;
      return { ...discussion, unreadCount };
    });
  }

  async get(user: AuthenticatedUser, id: string) {
    const discussion = await this.prisma.discussion.findUnique({ where: { id }, include: {
      topic: true, creator: PERSON,
      assignments: { where: { releasedAt: null }, include: { counsellor: { include: { user: PERSON } } } },
      messages: { orderBy: { createdAt: 'asc' }, include: { author: AUTHOR } },
    } });
    if (!discussion) throw new NotFoundException('Discussion not found.');
    await this.assertAccess(user, discussion);
    return discussion;
  }

  /**
   * "Seen": the app calls this while the conversation is open on screen (and the app is in the foreground).
   * Everything the other side sent is marked seen, and delivered too if no app had received it yet. Reading is a
   * separate POST rather than a side effect of GET, so loading a conversation in the background, or an
   * administrator overseeing it, never sends a false "seen". Idempotent: messages already seen keep their time.
   */
  async markRead(user: AuthenticatedUser, id: string) {
    const discussion = await this.prisma.discussion.findUnique({ where: { id }, select: { id: true, creatorId: true, assignments: ACTIVE_ASSIGNMENTS } });
    if (!discussion) throw new NotFoundException('Discussion not found.');
    await this.assertAccess(user, discussion);
    const side = viewerSide(user, discussion);
    if (!side) return { read: 0, at: null };
    const now = new Date();
    const incoming: Prisma.DiscussionMessageWhereInput = { discussionId: id, ...fromOtherSide(side, discussion.creatorId) };
    const [, read] = await this.prisma.$transaction([
      this.prisma.discussionMessage.updateMany({ where: { ...incoming, deliveredAt: null }, data: { deliveredAt: now } }),
      this.prisma.discussionMessage.updateMany({ where: { ...incoming, readAt: null }, data: { readAt: now } }),
    ]);
    return { read: read.count, at: now.toISOString() };
  }

  /**
   * "Delivered": the app calls this whenever it checks in (on its regular notification check and when it comes
   * back to the foreground), which is the moment messages reach the device. Marks every message the other side
   * sent in this person's discussions that had not reached them yet.
   */
  async markDelivered(user: AuthenticatedUser) {
    const where: Prisma.DiscussionWhereInput | null = user.role === UserRole.MEMBER
      ? { creatorId: user.id }
      : user.role === UserRole.COUNSELLOR
        ? { assignments: { some: { releasedAt: null, counsellor: { userId: user.id } } } }
        : null; // administrators oversee; they are not the recipient of anyone's messages
    if (!where) return { delivered: 0 };
    // Only conversations that have something undelivered, so the usual case is one small query and no write.
    const pending = await this.prisma.discussion.findMany({
      where: { ...where, messages: { some: { deliveredAt: null } } },
      select: { id: true, creatorId: true, assignments: ACTIVE_ASSIGNMENTS },
    });
    const filters = pending.flatMap((discussion) => {
      const side = viewerSide(user, discussion);
      return side ? [{ discussionId: discussion.id, ...fromOtherSide(side, discussion.creatorId) }] : [];
    });
    if (!filters.length) return { delivered: 0 };
    const result = await this.prisma.discussionMessage.updateMany({ where: { deliveredAt: null, OR: filters }, data: { deliveredAt: new Date() } });
    return { delivered: result.count };
  }

  /**
   * Sends a message. `clientId` is an id the app makes for each message: if a send is retried (for example after
   * the connection dropped before the reply arrived), the first copy is returned instead of a duplicate.
   */
  async sendMessage(user: AuthenticatedUser, id: string, body: string, clientId?: string) {
    const discussion = await this.prisma.discussion.findUnique({
      where: { id },
      include: { assignments: { where: { releasedAt: null }, include: { counsellor: true } } },
    });
    if (!discussion) throw new NotFoundException('Discussion not found.');
    await this.assertAccess(user, discussion);
    if (clientId) {
      const existing = await this.findByClientId(user.id, clientId);
      if (existing) return this.sameDiscussion(existing, id);
    }
    if (([DiscussionStatus.COMPLETED, DiscussionStatus.CANCELLED] as DiscussionStatus[]).includes(discussion.status)) {
      throw new BadRequestException('This discussion is closed.');
    }

    try {
      return await this.saveMessage(user, discussion, body, clientId);
    } catch (error) {
      // Two copies of the same retry arrived together: the unique (author, clientId) index let one through.
      if (clientId && error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        const existing = await this.findByClientId(user.id, clientId);
        if (existing) return this.sameDiscussion(existing, id);
      }
      throw error;
    }
  }

  private findByClientId(authorId: string, clientId: string) {
    return this.prisma.discussionMessage.findFirst({ where: { authorId, clientId }, include: { author: AUTHOR } });
  }

  private sameDiscussion<T extends { discussionId: string }>(message: T, discussionId: string): T {
    if (message.discussionId !== discussionId) throw new ConflictException('This message id was already used in another discussion.');
    return message;
  }

  private saveMessage(
    user: AuthenticatedUser,
    discussion: { id: string; title: string; status: DiscussionStatus; creatorId: string; assignments: { counsellor: { userId: string } }[] },
    body: string,
    clientId?: string,
  ) {
    const id = discussion.id;
    return this.prisma.$transaction(async tx => {
      const message = await tx.discussionMessage.create({
        data: { discussionId: id, authorId: user.id, body: body.trim(), clientId: clientId ?? null },
        include: { author: AUTHOR },
      });
      // A mentor's first reply starts the conversation; a member's reply to "Waiting for member" resumes it.
      const resumes = (user.role === UserRole.COUNSELLOR && discussion.status === DiscussionStatus.ASSIGNED)
        || (user.id === discussion.creatorId && discussion.status === DiscussionStatus.WAITING_FOR_MEMBER);
      if (resumes) {
        await tx.discussion.update({ where: { id }, data: { status: DiscussionStatus.IN_PROGRESS } });
      } else {
        await tx.discussion.update({ where: { id }, data: { updatedAt: new Date() } });
      }

      const recipients = user.role === UserRole.MEMBER
        ? discussion.assignments.map(assignment => assignment.counsellor.userId)
        : [discussion.creatorId];
      for (const recipientId of [...new Set(recipients)].filter(recipientId => recipientId !== user.id)) {
        await tx.userNotification.create({
          data: {
            userId: recipientId,
            title: 'New discussion message',
            body: `There is a new message in: ${discussion.title}`,
            type: 'DISCUSSION',
          },
        });
      }
      await tx.auditLog.create({
        data: { actorId: user.id, action: 'DISCUSSION_MESSAGE_SENT', entityType: 'Discussion', entityId: id },
      });
      return message;
    });
  }

  async updateStatus(user: AuthenticatedUser, id: string, status: DiscussionStatus) {
    const discussion = await this.prisma.discussion.findUnique({
      where: { id },
      include: { assignments: { where: { releasedAt: null }, include: { counsellor: true } } },
    });
    if (!discussion) throw new NotFoundException('Discussion not found.');
    await this.assertAccess(user, discussion);

    const transitions: Record<DiscussionStatus, DiscussionStatus[]> = {
      [DiscussionStatus.OPEN]: [DiscussionStatus.CANCELLED],
      [DiscussionStatus.REASSIGNMENT_REQUIRED]: [DiscussionStatus.CANCELLED],
      [DiscussionStatus.ASSIGNED]: [DiscussionStatus.IN_PROGRESS, DiscussionStatus.WAITING_FOR_MEMBER, DiscussionStatus.COMPLETED, DiscussionStatus.CANCELLED],
      [DiscussionStatus.IN_PROGRESS]: [DiscussionStatus.WAITING_FOR_MEMBER, DiscussionStatus.COMPLETED, DiscussionStatus.CANCELLED],
      [DiscussionStatus.WAITING_FOR_MEMBER]: [DiscussionStatus.IN_PROGRESS, DiscussionStatus.COMPLETED, DiscussionStatus.CANCELLED],
      [DiscussionStatus.COMPLETED]: [],
      [DiscussionStatus.CANCELLED]: [],
    };
    if (!(transitions[discussion.status] as DiscussionStatus[]).includes(status)) {
      throw new BadRequestException(`A discussion cannot move from ${discussion.status.toLowerCase().replaceAll('_', ' ')} to ${status.toLowerCase().replaceAll('_', ' ')}.`);
    }
    if (user.role === UserRole.MEMBER && status !== DiscussionStatus.CANCELLED) {
      throw new ForbiddenException('Members can only cancel their own discussions.');
    }

    return this.prisma.$transaction(async tx => {
      const updated = await tx.discussion.update({
        where: { id },
        data: { status, completedAt: status === DiscussionStatus.COMPLETED ? new Date() : null },
      });
      const closesDiscussion = status === DiscussionStatus.COMPLETED || status === DiscussionStatus.CANCELLED;
      if (closesDiscussion && discussion.assignments.length) {
        await tx.discussionAssignment.updateMany({
          where: { discussionId: id, releasedAt: null },
          data: { releasedAt: new Date(), releaseReason: status },
        });
        for (const assignment of discussion.assignments) {
          // A freed slot returns a Busy counsellor to Available and lets the oldest waiting discussion be assigned.
          await syncCounsellorWorkload(tx, assignment.counsellorId);
          await assignWaitingDiscussions(tx, assignment.counsellorId);
        }
      }

      const notifyIds = user.role === UserRole.MEMBER
        ? discussion.assignments.map(assignment => assignment.counsellor.userId)
        : [discussion.creatorId];
      for (const recipientId of [...new Set(notifyIds)].filter(recipientId => recipientId !== user.id)) {
        await tx.userNotification.create({
          data: {
            userId: recipientId,
            title: 'Discussion updated',
            body: `Your discussion “${discussion.title}” is now ${status.toLowerCase().replaceAll('_', ' ')}.`,
            type: 'DISCUSSION',
          },
        });
      }
      await tx.auditLog.create({
        data: { actorId: user.id, action: 'DISCUSSION_STATUS_CHANGED', entityType: 'Discussion', entityId: id, metadata: { from: discussion.status, to: status } },
      });
      return updated;
    }, { isolationLevel: 'Serializable' });
  }

  private async assertAccess(user: AuthenticatedUser, discussion: { creatorId: string; assignments: { counsellor: { userId: string } }[] }) {
    if (discussion.creatorId === user.id) return;
    if ((user.role === UserRole.ADMIN || user.role === UserRole.SUPER_ADMIN) && (await adminCanSeeMember(this.prisma, user, discussion.creatorId))) return;
    if (user.role === UserRole.COUNSELLOR && discussion.assignments.some(a => a.counsellor.userId === user.id)) return;
    throw new ForbiddenException('You do not have access to this discussion.');
  }
}
