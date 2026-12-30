import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { AppointmentStatus, CounsellorAvailability, DiscussionStatus, Prisma, UserRole, UserStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { AuthenticatedUser } from '../auth/decorators/current-user.decorator';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { toWhatsAppNumber } from '../common/phone';
import { ConfigService } from '@nestjs/config';
import { MailService } from '../mail/mail.service';
import { StorageService, type UploadableImage } from '../storage/storage.service';
import { ServiceAreasService } from '../service-areas/service-areas.service';
import { CONTENT_IMAGE_FOLDER, DEFAULT_AUDIENCE, type Audience } from '../content/content.constants';
import { createNotification } from '../notifications/notifications.service';
import { assignWaitingDiscussions, countActiveDiscussions, MAX_ACTIVE_DISCUSSIONS, mentorsForMember, syncCounsellorWorkload } from '../discussions/assignment.util';
import * as bcrypt from 'bcryptjs';
import { publicPage } from '../common/public-url';
import { adminScope, areaLabel, memberArea, memberInArea, sameArea, scopedAreaWhere, scopedMemberWhere, type Area } from '../common/admin-scope';
import { selectableTopicWhere } from '../common/topics';
import { loadMentorActivity } from './mentor-activity';

type AudienceInput = { audienceCategories?: string[]; audienceSubcategories?: string[] };
/** Which LGA content is for (Super Admin only; an LGA admin's content is always for their own LGA). null lga = every LGA. */
type AreaInput = { state?: string | null; lga?: string | null };
type ResourceInput = { title: string; category: string; readTime?: string; description: string; imageUrl?: string | null } & AudienceInput & AreaInput;
type ScholarshipInput = { title: string; provider: string; level: string; deadline: string; eligibility: string; description: string; imageUrl?: string | null; applyUrl?: string | null } & AudienceInput & AreaInput;
type GrantInput = { title: string; provider: string; amount?: string | null; deadline?: string | null; eligibility: string; description: string; imageUrl?: string | null; applyUrl?: string | null } & AudienceInput & AreaInput;

/** Deleted accounts get an address under this reserved, never-deliverable domain (RFC 2606). */
const DELETED_EMAIL_DOMAIN = '@deleted.invalid';
const NOT_DELETED: Prisma.UserWhereInput = { NOT: { email: { endsWith: DELETED_EMAIL_DOMAIN } } };

@Injectable()
export class AdminService {
  constructor(private readonly prisma: PrismaService, private readonly mail: MailService, private readonly config: ConfigService, private readonly storage: StorageService, private readonly serviceAreas: ServiceAreasService) {}

  async listResources(actor: AuthenticatedUser) {
    return this.prisma.resource.findMany({ where: scopedAreaWhere(adminScope(actor)), orderBy: { createdAt: 'desc' } });
  }
  async uploadContentImage(actor: AuthenticatedUser, file: UploadableImage) {
    const { url } = await this.storage.uploadImage(CONTENT_IMAGE_FOLDER, file, 'Image uploads are not configured on the server. Contact the platform owner.');
    await this.audit(actor.id, 'CONTENT_IMAGE_UPLOADED', 'ContentImage', null, { url });
    return { imageUrl: url };
  }

  /** Accepts only images uploaded through uploadContentImage(); returns null for "no image". */
  private managedImageUrl(value: string | null | undefined): string | null {
    const url = typeof value === 'string' ? value.trim() : '';
    if (!url) return null;
    if (!this.storage.isManagedUrl(url, CONTENT_IMAGE_FOLDER)) throw new BadRequestException('The image must be uploaded through Mentorship+ before it can be attached.');
    return url;
  }

  /**
   * Checks "who is this for" against the real membership categories and subcategories.
   * Returns `fallback` when neither list was sent (the type's default on create, `undefined` = unchanged on update).
   */
  private async resolveAudience(input: AudienceInput, fallback: Audience | undefined): Promise<Audience | undefined> {
    if (input.audienceCategories === undefined && input.audienceSubcategories === undefined) return fallback;
    const clean = (values: string[] | undefined) => [...new Set((values ?? []).map((value) => value.trim()).filter(Boolean))];
    const audienceCategories = clean(input.audienceCategories);
    const audienceSubcategories = clean(input.audienceSubcategories);
    if (audienceCategories.length) {
      const found = await this.prisma.membershipCategory.findMany({ where: { slug: { in: audienceCategories } }, select: { slug: true } });
      const unknown = audienceCategories.filter((slug) => !found.some((item) => item.slug === slug));
      if (unknown.length) throw new BadRequestException(`Unknown membership category: ${unknown.join(', ')}.`);
    }
    if (audienceSubcategories.length) {
      const found = await this.prisma.membershipSubcategory.findMany({ where: { slug: { in: audienceSubcategories } }, select: { slug: true } });
      const unknown = audienceSubcategories.filter((slug) => !found.some((item) => item.slug === slug));
      if (unknown.length) throw new BadRequestException(`Unknown membership subcategory: ${unknown.join(', ')}.`);
    }
    return { audienceCategories, audienceSubcategories };
  }

  /** Optional official link: undefined = unchanged, empty/null = removed. Only http(s) links are stored. */
  private applyUrl(value: string | null | undefined): string | null | undefined {
    if (value === undefined) return undefined;
    const url = typeof value === 'string' ? value.trim() : '';
    if (!url) return null;
    if (!/^https?:\/\//i.test(url)) throw new BadRequestException('Enter a full web address starting with https://, or leave the link empty.');
    return url;
  }

  /**
   * Which LGA a piece of content is for. An LGA admin's content is always for their own LGA (and stays there on
   * edit). The Super Admin chooses: no LGA = every LGA, or one LGA. Returns undefined for "unchanged" on update.
   */
  private async contentArea(actor: AuthenticatedUser, input: AreaInput, updating = false): Promise<{ state: string | null; lga: string | null } | undefined> {
    const scope = adminScope(actor);
    if (!scope.all) return updating ? undefined : { ...scope.area };
    if (input.lga === undefined && input.state === undefined) return updating ? undefined : { state: null, lga: null };
    const lga = (input.lga ?? '').trim();
    const state = (input.state ?? '').trim();
    if (!lga) return { state: null, lga: null };
    if (!state || !(await this.serviceAreas.lgaExists(state, lga))) throw new BadRequestException('Choose an LGA from the list, or leave it as every LGA.');
    return { state, lga };
  }

  /** Content, mentors and invitations outside an LGA admin's own LGA behave as if they don't exist. */
  private assertInScope(actor: AuthenticatedUser, row: { state?: string | null; lga?: string | null }, notFound: string) {
    const scope = adminScope(actor);
    if (!scope.all && !sameArea(row, scope.area)) throw new NotFoundException(notFound);
  }

  async createResource(actor: AuthenticatedUser, input: ResourceInput) {
    const imageUrl = this.managedImageUrl(input.imageUrl);
    const audience = (await this.resolveAudience(input, DEFAULT_AUDIENCE.resource)) as Audience;
    const area = await this.contentArea(actor, input);
    const resource = await this.prisma.resource.create({ data: { title: input.title.trim(), category: input.category.trim(), readTime: input.readTime?.trim() || '5 min read', description: input.description.trim(), imageUrl, ...audience, ...area } });
    await this.audit(actor.id, 'RESOURCE_CREATED', 'Resource', resource.id);
    return resource;
  }
  async updateResource(actor: AuthenticatedUser, id: string, input: ResourceInput) {
    const existing = await this.prisma.resource.findUnique({ where: { id }, select: { id: true, imageUrl: true, state: true, lga: true } });
    if (!existing) throw new NotFoundException('Resource not found.');
    this.assertInScope(actor, existing, 'Resource not found.');
    const imageUrl = input.imageUrl === undefined ? undefined : this.managedImageUrl(input.imageUrl);
    const audience = await this.resolveAudience(input, undefined);
    const area = await this.contentArea(actor, input, true);
    const resource = await this.prisma.resource.update({ where: { id }, data: {
      title: input.title.trim(), category: input.category.trim(), description: input.description.trim(),
      ...(input.readTime?.trim() ? { readTime: input.readTime.trim() } : {}),
      ...(imageUrl !== undefined ? { imageUrl } : {}),
      ...(audience ?? {}),
      ...(area ?? {}),
    } });
    await this.audit(actor.id, 'RESOURCE_UPDATED', 'Resource', id);
    if (imageUrl !== undefined && existing.imageUrl && existing.imageUrl !== imageUrl) void this.storage.deleteByUrl(existing.imageUrl);
    return resource;
  }
  async deleteResource(actor: AuthenticatedUser, id: string) {
    const existing = await this.prisma.resource.findUnique({ where: { id }, select: { id: true, imageUrl: true, state: true, lga: true } });
    if (!existing) throw new NotFoundException('Resource not found.');
    this.assertInScope(actor, existing, 'Resource not found.');
    await this.prisma.resource.delete({ where: { id } });
    await this.audit(actor.id, 'RESOURCE_DELETED', 'Resource', id);
    void this.storage.deleteByUrl(existing.imageUrl);
    return { success: true };
  }
  async setResourceActive(actor: AuthenticatedUser, id: string, isActive: boolean) {
    const current = await this.prisma.resource.findUnique({ where: { id }, select: { state: true, lga: true } });
    if (!current) throw new NotFoundException('Resource not found.');
    this.assertInScope(actor, current, 'Resource not found.');
    const resource = await this.prisma.resource.update({ where: { id }, data: { isActive } }).catch(() => null);
    if (!resource) throw new NotFoundException('Resource not found.');
    await this.audit(actor.id, isActive ? 'RESOURCE_PUBLISHED' : 'RESOURCE_UNPUBLISHED', 'Resource', id);
    return resource;
  }
  async listScholarships(actor: AuthenticatedUser) {
    return this.prisma.scholarship.findMany({ where: scopedAreaWhere(adminScope(actor)), orderBy: { deadline: 'asc' } });
  }
  private parseDeadline(value: string): Date {
    const deadline = new Date(value);
    if (!Number.isFinite(deadline.getTime())) throw new BadRequestException('Enter a valid scholarship deadline.');
    return deadline;
  }
  async createScholarship(actor: AuthenticatedUser, input: ScholarshipInput) {
    const deadline = this.parseDeadline(input.deadline);
    if (deadline.getTime() <= Date.now()) throw new BadRequestException('The scholarship deadline must be in the future.');
    const imageUrl = this.managedImageUrl(input.imageUrl);
    const applyUrl = this.applyUrl(input.applyUrl) ?? null;
    const audience = (await this.resolveAudience(input, DEFAULT_AUDIENCE.scholarship)) as Audience;
    const area = await this.contentArea(actor, input);
    const scholarship = await this.prisma.scholarship.create({ data: { ...area, title: input.title.trim(), provider: input.provider.trim(), level: input.level.trim(), deadline, eligibility: input.eligibility.trim(), description: input.description.trim(), imageUrl, applyUrl, ...audience } });
    await this.audit(actor.id, 'SCHOLARSHIP_CREATED', 'Scholarship', scholarship.id);
    return scholarship;
  }
  async updateScholarship(actor: AuthenticatedUser, id: string, input: ScholarshipInput) {
    const existing = await this.prisma.scholarship.findUnique({ where: { id }, select: { id: true, deadline: true, imageUrl: true, state: true, lga: true } });
    if (!existing) throw new NotFoundException('Scholarship not found.');
    this.assertInScope(actor, existing, 'Scholarship not found.');
    const area = await this.contentArea(actor, input, true);
    const deadline = this.parseDeadline(input.deadline);
    // An already-expired listing can still be corrected; only a *changed* deadline must lie in the future.
    if (deadline.getTime() !== existing.deadline.getTime() && deadline.getTime() <= Date.now()) throw new BadRequestException('The scholarship deadline must be in the future.');
    const imageUrl = input.imageUrl === undefined ? undefined : this.managedImageUrl(input.imageUrl);
    const applyUrl = this.applyUrl(input.applyUrl);
    const audience = await this.resolveAudience(input, undefined);
    const scholarship = await this.prisma.scholarship.update({ where: { id }, data: {
      title: input.title.trim(), provider: input.provider.trim(), level: input.level.trim(), deadline,
      eligibility: input.eligibility.trim(), description: input.description.trim(),
      ...(imageUrl !== undefined ? { imageUrl } : {}),
      ...(applyUrl !== undefined ? { applyUrl } : {}),
      ...(audience ?? {}),
      ...(area ?? {}),
    } });
    await this.audit(actor.id, 'SCHOLARSHIP_UPDATED', 'Scholarship', id);
    if (imageUrl !== undefined && existing.imageUrl && existing.imageUrl !== imageUrl) void this.storage.deleteByUrl(existing.imageUrl);
    return scholarship;
  }
  async deleteScholarship(actor: AuthenticatedUser, id: string) {
    const existing = await this.prisma.scholarship.findUnique({ where: { id }, select: { id: true, imageUrl: true, state: true, lga: true } });
    if (!existing) throw new NotFoundException('Scholarship not found.');
    this.assertInScope(actor, existing, 'Scholarship not found.');
    await this.prisma.scholarship.delete({ where: { id } });
    await this.audit(actor.id, 'SCHOLARSHIP_DELETED', 'Scholarship', id);
    void this.storage.deleteByUrl(existing.imageUrl);
    return { success: true };
  }
  async setScholarshipActive(actor: AuthenticatedUser, id: string, isActive: boolean) {
    const current = await this.prisma.scholarship.findUnique({ where: { id }, select: { state: true, lga: true } });
    if (!current) throw new NotFoundException('Scholarship not found.');
    this.assertInScope(actor, current, 'Scholarship not found.');
    const scholarship = await this.prisma.scholarship.update({ where: { id }, data: { isActive } }).catch(() => null);
    if (!scholarship) throw new NotFoundException('Scholarship not found.');
    await this.audit(actor.id, isActive ? 'SCHOLARSHIP_PUBLISHED' : 'SCHOLARSHIP_UNPUBLISHED', 'Scholarship', id);
    return scholarship;
  }
  /* ---------------------------------------------------------------- grants */
  async listGrants(actor: AuthenticatedUser) {
    return this.prisma.grant.findMany({ where: scopedAreaWhere(adminScope(actor)), orderBy: [{ deadline: { sort: 'asc', nulls: 'last' } }, { createdAt: 'desc' }] });
  }
  /** Grant deadlines are optional (open all year). A new or changed deadline must be in the future. */
  private grantDeadline(value: string | null | undefined, existing?: Date | null): Date | null | undefined {
    if (value === undefined) return undefined;
    if (value === null || value === '') return null;
    const deadline = new Date(value);
    if (!Number.isFinite(deadline.getTime())) throw new BadRequestException('Enter a valid grant deadline.');
    const unchanged = existing && existing.getTime() === deadline.getTime();
    if (!unchanged && deadline.getTime() <= Date.now()) throw new BadRequestException('The grant deadline must be in the future, or leave it empty for a grant that is open all year.');
    return deadline;
  }
  async createGrant(actor: AuthenticatedUser, input: GrantInput) {
    const deadline = this.grantDeadline(input.deadline) ?? null;
    const imageUrl = this.managedImageUrl(input.imageUrl);
    const applyUrl = this.applyUrl(input.applyUrl) ?? null;
    const audience = (await this.resolveAudience(input, DEFAULT_AUDIENCE.grant)) as Audience;
    const area = await this.contentArea(actor, input);
    const grant = await this.prisma.grant.create({ data: { ...area,
      title: input.title.trim(), provider: input.provider.trim(), amount: input.amount?.trim() || null, deadline,
      eligibility: input.eligibility.trim(), description: input.description.trim(), imageUrl, applyUrl, ...audience,
    } });
    await this.audit(actor.id, 'GRANT_CREATED', 'Grant', grant.id);
    return grant;
  }
  async updateGrant(actor: AuthenticatedUser, id: string, input: GrantInput) {
    const existing = await this.prisma.grant.findUnique({ where: { id }, select: { id: true, deadline: true, imageUrl: true, state: true, lga: true } });
    if (!existing) throw new NotFoundException('Grant not found.');
    this.assertInScope(actor, existing, 'Grant not found.');
    const area = await this.contentArea(actor, input, true);
    const deadline = this.grantDeadline(input.deadline, existing.deadline);
    const imageUrl = input.imageUrl === undefined ? undefined : this.managedImageUrl(input.imageUrl);
    const applyUrl = this.applyUrl(input.applyUrl);
    const audience = await this.resolveAudience(input, undefined);
    const grant = await this.prisma.grant.update({ where: { id }, data: {
      title: input.title.trim(), provider: input.provider.trim(), eligibility: input.eligibility.trim(), description: input.description.trim(),
      ...(input.amount !== undefined ? { amount: input.amount?.trim() || null } : {}),
      ...(deadline !== undefined ? { deadline } : {}),
      ...(imageUrl !== undefined ? { imageUrl } : {}),
      ...(applyUrl !== undefined ? { applyUrl } : {}),
      ...(audience ?? {}),
      ...(area ?? {}),
    } });
    await this.audit(actor.id, 'GRANT_UPDATED', 'Grant', id);
    if (imageUrl !== undefined && existing.imageUrl && existing.imageUrl !== imageUrl) void this.storage.deleteByUrl(existing.imageUrl);
    return grant;
  }
  async deleteGrant(actor: AuthenticatedUser, id: string) {
    const existing = await this.prisma.grant.findUnique({ where: { id }, select: { id: true, imageUrl: true, state: true, lga: true } });
    if (!existing) throw new NotFoundException('Grant not found.');
    this.assertInScope(actor, existing, 'Grant not found.');
    await this.prisma.grant.delete({ where: { id } });
    await this.audit(actor.id, 'GRANT_DELETED', 'Grant', id);
    void this.storage.deleteByUrl(existing.imageUrl);
    return { success: true };
  }
  async setGrantActive(actor: AuthenticatedUser, id: string, isActive: boolean) {
    const current = await this.prisma.grant.findUnique({ where: { id }, select: { state: true, lga: true } });
    if (!current) throw new NotFoundException('Grant not found.');
    this.assertInScope(actor, current, 'Grant not found.');
    const grant = await this.prisma.grant.update({ where: { id }, data: { isActive } }).catch(() => null);
    if (!grant) throw new NotFoundException('Grant not found.');
    await this.audit(actor.id, isActive ? 'GRANT_PUBLISHED' : 'GRANT_UNPUBLISHED', 'Grant', id);
    return grant;
  }

  /** The Super Admin sees every LGA; an LGA admin sees only their own LGA's LCDAs. */
  async listServiceAreas(actor: AuthenticatedUser) { return this.serviceAreas.listAll(adminScope(actor).area); }

  /** An LGA admin may only touch LCDAs inside their own LGA, and can't move one to another LGA. */
  private async scopedAreaInput(actor: AuthenticatedUser, input: { state: string; lga: string; lcda: string }, existingId?: string) {
    const scope = adminScope(actor);
    if (existingId) {
      const existing = await this.serviceAreas.findById(existingId);
      if (!existing || (!scope.all && !sameArea(existing, scope.area))) throw new NotFoundException('Service area not found.');
    }
    return scope.all ? input : { ...input, state: scope.area.state, lga: scope.area.lga };
  }
  async createServiceArea(actor: AuthenticatedUser, input: { state: string; lga: string; lcda: string }) {
    const area = await this.serviceAreas.create(await this.scopedAreaInput(actor, input));
    await this.audit(actor.id, 'SERVICE_AREA_CREATED', 'ServiceArea', area.id, { lga: area.lga, lcda: area.lcda });
    return area;
  }
  async updateServiceArea(actor: AuthenticatedUser, id: string, input: { state: string; lga: string; lcda: string }) {
    const area = await this.serviceAreas.update(id, await this.scopedAreaInput(actor, input, id));
    await this.audit(actor.id, 'SERVICE_AREA_UPDATED', 'ServiceArea', id, { lga: area.lga, lcda: area.lcda });
    return area;
  }
  async setServiceAreaActive(actor: AuthenticatedUser, id: string, isActive: boolean) {
    const current = await this.serviceAreas.findById(id);
    const scope = adminScope(actor);
    if (!current || (!scope.all && !sameArea(current, scope.area))) throw new NotFoundException('Service area not found.');
    const area = await this.serviceAreas.setActive(id, isActive);
    await this.audit(actor.id, isActive ? 'SERVICE_AREA_ENABLED' : 'SERVICE_AREA_DISABLED', 'ServiceArea', id);
    return area;
  }
  async setLgaActive(actor: AuthenticatedUser, state: string, lga: string, isActive: boolean) {
    const result = await this.serviceAreas.setLgaActive(state, lga, isActive);
    await this.audit(actor.id, isActive ? 'LGA_ENABLED' : 'LGA_DISABLED', 'ServiceArea', null, { state, lga, updated: result.updated });
    return result;
  }
  async renameLga(actor: AuthenticatedUser, state: string, lga: string, newLga: string) {
    const result = await this.serviceAreas.renameLga(state, lga, newLga);
    await this.audit(actor.id, 'LGA_RENAMED', 'ServiceArea', null, { state, from: lga, to: newLga, updated: result.updated });
    return result;
  }
  async deleteLga(actor: AuthenticatedUser, state: string, lga: string) {
    const result = await this.serviceAreas.removeLga(state, lga);
    await this.audit(actor.id, 'LGA_DELETED', 'ServiceArea', null, { state, lga, deleted: result.deleted });
    return result;
  }
  async deleteServiceArea(actor: AuthenticatedUser, id: string) {
    const current = await this.serviceAreas.findById(id);
    const scope = adminScope(actor);
    if (!current || (!scope.all && !sameArea(current, scope.area))) throw new NotFoundException('Service area not found.');
    const result = await this.serviceAreas.remove(id);
    await this.audit(actor.id, 'SERVICE_AREA_DELETED', 'ServiceArea', id);
    return result;
  }

  /** Counts for the overview. An LGA admin's counts cover their own LGA only (counts, never member lists). */
  async dashboard(actor: AuthenticatedUser) {
    const scope = adminScope(actor);
    const inArea = scopedMemberWhere(scope);
    const contentArea = scopedAreaWhere(scope);
    const adminWhere: Prisma.UserWhereInput = scope.all ? { role: { in: [UserRole.ADMIN, UserRole.SUPER_ADMIN] } } : { role: UserRole.ADMIN, adminState: scope.area.state, adminLga: scope.area.lga };
    const [members, counsellors, admins, topics, openDiscussions, appointments, pendingRatings, resources, scholarships, grants, allUsers] = await Promise.all([
      this.prisma.user.count({ where: { role: UserRole.MEMBER, status: UserStatus.ACTIVE, ...inArea } }),
      this.prisma.user.count({ where: { role: UserRole.COUNSELLOR, status: UserStatus.ACTIVE, ...(scope.all ? {} : { counsellorProfile: { is: contentArea } }) } }),
      this.prisma.user.count({ where: { ...adminWhere, status: UserStatus.ACTIVE } }),
      this.prisma.counsellingTopic.count({ where: selectableTopicWhere(scope.all ? 'all' : scope.area) }),
      this.prisma.discussion.count({ where: { status: { in: ['OPEN', 'ASSIGNED', 'IN_PROGRESS', 'WAITING_FOR_MEMBER'] }, creator: inArea } }),
      this.prisma.appointment.count({ where: { status: { in: ['REQUESTED', 'CONFIRMED', 'RESCHEDULED'] }, member: inArea } }),
      this.prisma.counsellorRating.count({ where: { moderationStatus: 'PENDING', author: inArea } }),
      this.prisma.resource.count({ where: { isActive: true, ...contentArea } }),
      this.prisma.scholarship.count({ where: { isActive: true, ...contentArea } }),
      this.prisma.grant.count({ where: { isActive: true, ...contentArea } }),
      scope.all ? this.prisma.user.count({ where: NOT_DELETED }) : Promise.resolve(null),
    ]);
    const users = allUsers ?? members + counsellors + admins;
    return { users, members, counsellors, admins, topics, openDiscussions, appointments, pendingRatings, resources, scholarships, grants, area: scope.area };
  }

  /**
   * Accounts. The Super Admin sees everyone and can filter by role. An LGA admin never sees members (the app's
   * users), the Super Admin, or anyone from another LGA: only their own LGA's mentors and fellow admins.
   */
  async listUsers(actor: AuthenticatedUser, query = '', role?: string) {
    const scope = adminScope(actor);
    const search = query.trim();
    const searchWhere: Prisma.UserWhereInput = search ? { OR: [{ email: { contains: search, mode: 'insensitive' } }, { displayName: { contains: search, mode: 'insensitive' } }] } : {};
    const roleFilter = (['MEMBER', 'COUNSELLOR', 'ADMIN', 'SUPER_ADMIN'] as const).find((value) => value === role);
    const scopeWhere: Prisma.UserWhereInput = scope.all
      ? (roleFilter ? { role: roleFilter } : {})
      : { OR: [
          ...(!roleFilter || roleFilter === 'COUNSELLOR' ? [{ role: UserRole.COUNSELLOR, counsellorProfile: { is: { state: scope.area.state, lga: scope.area.lga } } }] : []),
          ...(!roleFilter || roleFilter === 'ADMIN' ? [{ role: UserRole.ADMIN, adminState: scope.area.state, adminLga: scope.area.lga }] : []),
        ] };
    if (!scope.all && roleFilter && roleFilter !== 'COUNSELLOR' && roleFilter !== 'ADMIN') return [];
    return this.prisma.user.findMany({
      // Deleted accounts are kept only as "Deleted account" on other people's records, not listed here.
      where: { AND: [searchWhere, scopeWhere, NOT_DELETED] },
      orderBy: { createdAt: 'desc' }, take: 100,
      select: { id: true, email: true, displayName: true, role: true, status: true, emailVerifiedAt: true, createdAt: true, adminState: true, adminLga: true,
        counsellorProfile: { select: { availability: true, averageRating: true, ratingCount: true, state: true, lga: true, topics: { include: { topic: { select: { id: true, name: true } } } } } },
        profile: { select: { avatarUrl: true, category: { select: { name: true } }, subcategory: { select: { name: true } } } } },
    });
  }

  private async releaseCounsellorWork(tx: Prisma.TransactionClient, counsellorId: string, reason: string) {
    const activeAssignments = await tx.discussionAssignment.findMany({ where: { counsellorId, releasedAt: null, discussion: { status: { in: [DiscussionStatus.ASSIGNED, DiscussionStatus.IN_PROGRESS, DiscussionStatus.WAITING_FOR_MEMBER] } } }, select: { discussionId: true } });
    if (activeAssignments.length) {
      const discussionIds = [...new Set(activeAssignments.map(item => item.discussionId))];
      const affectedDiscussions = await tx.discussion.findMany({ where: { id: { in: discussionIds } }, select: { creatorId: true, title: true } });
      for (const affected of affectedDiscussions) {
        await createNotification(tx, affected.creatorId, 'Your discussion is being reassigned', `Your mentor is no longer available for “${affected.title}”. We will assign another mentor as soon as one is available.`, 'DISCUSSION');
      }
      await tx.discussion.updateMany({ where: { id: { in: discussionIds } }, data: { status: DiscussionStatus.REASSIGNMENT_REQUIRED } });
      await tx.discussionAssignment.updateMany({ where: { counsellorId, discussionId: { in: discussionIds }, releasedAt: null }, data: { releasedAt: new Date(), releaseReason: reason } });
    }
    const affectedAppointments = await tx.appointment.findMany({ where: { counsellorId, status: { in: [AppointmentStatus.REQUESTED, AppointmentStatus.CONFIRMED, AppointmentStatus.RESCHEDULED] } }, select: { id: true, memberId: true, topic: { select: { name: true } } } });
    if (affectedAppointments.length) {
      await tx.appointment.updateMany({ where: { id: { in: affectedAppointments.map(item => item.id) } }, data: { status: AppointmentStatus.CANCELLED } });
      for (const appointment of affectedAppointments) {
        await tx.userNotification.create({ data: { userId: appointment.memberId, title: 'Appointment cancelled', body: `Your ${appointment.topic?.name || 'mentoring'} appointment was cancelled because the assigned mentor is no longer available. Please request another session.`, type: 'APPOINTMENT' } });
      }
    }
    await tx.counsellorProfile.update({ where: { id: counsellorId }, data: { availability: CounsellorAvailability.OFFLINE } });
  }

  /** The Super Admin's choice of LGA, checked against the LGAs that exist. */
  private async requireLga(area: Partial<Area> | undefined, message: string): Promise<Area> {
    const state = area?.state?.trim() ?? '';
    const lga = area?.lga?.trim() ?? '';
    if (!state || !lga || !(await this.serviceAreas.lgaExists(state, lga))) throw new BadRequestException(message);
    return { state, lga };
  }

  /**
   * Roles. The Super Admin appoints Admins (each to one LGA), moves them to another LGA, revokes them, and makes or
   * moves mentors (each mentor belongs to one LGA). An LGA admin can only take mentor access away from a mentor in
   * their own LGA; new mentors join through invitations.
   */
  async setRole(actor: AuthenticatedUser, userId: string, role: UserRole, areaInput?: Partial<Area>) {
    const scope = adminScope(actor);
    const target = await this.prisma.user.findUnique({ where: { id: userId }, include: { counsellorProfile: true } });
    if (!target) throw new NotFoundException('Account not found.');
    if (target.id === actor.id) throw new BadRequestException('You cannot change your own role.');
    if (!scope.all) {
      const ownMentor = target.role === UserRole.COUNSELLOR && sameArea(target.counsellorProfile, scope.area);
      if (!ownMentor) throw new NotFoundException('Account not found.');
      if (role !== UserRole.MEMBER) throw new ForbiddenException('LGA admins can remove mentor access from their own mentors. New mentors join through an invitation.');
    }
    const area = role === UserRole.ADMIN
      ? await this.requireLga(areaInput, 'Choose the LGA this admin will manage.')
      : role === UserRole.COUNSELLOR
        ? await this.requireLga(areaInput, 'Choose the LGA this mentor will belong to.')
        : null;
    return this.prisma.$transaction(async tx => {
      const updated = await tx.user.update({
        where: { id: userId },
        data: { role, adminState: role === UserRole.ADMIN ? area!.state : null, adminLga: role === UserRole.ADMIN ? area!.lga : null },
        select: { id: true, email: true, displayName: true, role: true, status: true, adminState: true, adminLga: true },
      });
      if (role === UserRole.COUNSELLOR) {
        await tx.counsellorProfile.upsert({ where: { userId }, create: { userId, availability: CounsellorAvailability.OFFLINE, state: area!.state, lga: area!.lga }, update: { state: area!.state, lga: area!.lga } });
        if (target.role !== UserRole.COUNSELLOR) {
          await createNotification(tx, userId, 'You are now a mentor', `An administrator gave your account mentor access for ${areaLabel(area!)}. Ask an administrator to assign your topics, then set yourself to Available to receive discussions.`, 'COUNSELLOR');
        } else if (!sameArea(target.counsellorProfile, area!)) {
          await createNotification(tx, userId, 'Your LGA has changed', `You now mentor members in ${areaLabel(area!)}.`, 'COUNSELLOR');
        }
      } else if (target.counsellorProfile && target.role === UserRole.COUNSELLOR) {
        // Preserve history, release active work and let an administrator reassign affected discussions.
        await this.releaseCounsellorWork(tx, target.counsellorProfile.id, 'COUNSELLOR_ROLE_REVOKED');
      }
      if (role === UserRole.ADMIN && (target.role !== UserRole.ADMIN || target.adminState !== area!.state || target.adminLga !== area!.lga)) {
        await createNotification(tx, userId, 'You are an LGA admin', `The Super Admin made you the administrator for ${areaLabel(area!)}. Open the app again to see your admin dashboard.`, 'ACCOUNT');
      }
      if (target.role === UserRole.ADMIN && role !== UserRole.ADMIN) {
        await createNotification(tx, userId, 'Admin access removed', 'The Super Admin removed your administrator access. Your account is now a regular account.', 'ACCOUNT');
      }
      await tx.auditLog.create({ data: { actorId: actor.id, action: 'USER_ROLE_CHANGED', entityType: 'User', entityId: userId, metadata: { from: target.role, to: role, ...(area ? { state: area.state, lga: area.lga } : {}) } } });
      return updated;
    });
  }

  async setAccountStatus(actor: AuthenticatedUser, userId: string, status: UserStatus) {
    const scope = adminScope(actor);
    const target = await this.prisma.user.findUnique({ where: { id: userId }, select: { id: true, role: true, status: true, emailVerifiedAt: true, counsellorProfile: { select: { state: true, lga: true } } } });
    if (!target) throw new NotFoundException('Account not found.');
    // An LGA admin can suspend or reactivate only the mentors in their own LGA.
    if (!scope.all && !(target.role === UserRole.COUNSELLOR && sameArea(target.counsellorProfile, scope.area))) throw new NotFoundException('Account not found.');
    if (status === UserStatus.ACTIVE && !target.emailVerifiedAt) throw new BadRequestException('The account email must be verified before the account can be activated.');
    if (target.id === actor.id) throw new BadRequestException('You cannot change your own account status.');
    if ((target.role === UserRole.ADMIN || target.role === UserRole.SUPER_ADMIN) && actor.role !== UserRole.SUPER_ADMIN) throw new ForbiddenException('Only a Super Admin can change an administrator account status.');
    return this.prisma.$transaction(async tx => {
      if (status !== UserStatus.ACTIVE && target.role === UserRole.COUNSELLOR) {
        const profile = await tx.counsellorProfile.findUnique({ where: { userId }, select: { id: true } });
        if (profile) await this.releaseCounsellorWork(tx, profile.id, 'COUNSELLOR_ACCOUNT_DISABLED');
      }
      const updated = await tx.user.update({ where: { id: userId }, data: { status }, select: { id: true, email: true, role: true, status: true } });
      await tx.auditLog.create({ data: { actorId: actor.id, action: 'USER_STATUS_CHANGED', entityType: 'User', entityId: userId, metadata: { from: target.status, to: status } } });
      return updated;
    });
  }

  /**
   * Deletes an account (the trash icon in Accounts). An LGA admin can delete the mentors of their own LGA; the Super
   * Admin any account except a Super Admin's; nobody their own.
   *
   * The person's details are erased (name, email, phone, date of birth, NIN, school, photo, check-ins, goals,
   * notifications, sign-ins) and the account can never sign in again; the email address is freed for a new sign-up.
   * What other people need stays, under "Deleted account": the other side of their discussions, past appointments and
   * ratings, and the LGA/LCDA (for anonymous counts). Their active work is closed or handed back for reassignment, and
   * the deletion is written to the audit trail with who did it and whose account it was.
   */
  async deleteAccount(actor: AuthenticatedUser, userId: string) {
    const scope = adminScope(actor);
    const target = await this.prisma.user.findUnique({ where: { id: userId }, include: { counsellorProfile: true, profile: true } });
    if (!target) throw new NotFoundException('Account not found.');
    if (target.id === actor.id) throw new BadRequestException('You cannot delete your own account.');
    if (!scope.all && !(target.role === UserRole.COUNSELLOR && sameArea(target.counsellorProfile, scope.area))) throw new NotFoundException('Account not found.');
    if (target.role === UserRole.SUPER_ADMIN) throw new ForbiddenException('A Super Admin account cannot be deleted here.');
    if (target.email.endsWith(DELETED_EMAIL_DOMAIN)) throw new BadRequestException('This account has already been deleted.');

    const area = target.role === UserRole.ADMIN ? (target.adminLga ? { state: target.adminState, lga: target.adminLga } : null)
      : target.role === UserRole.COUNSELLOR ? (target.counsellorProfile?.lga ? { state: target.counsellorProfile.state, lga: target.counsellorProfile.lga } : null)
        : await memberArea(this.prisma, userId);
    const unusablePassword = await bcrypt.hash(randomBytes(32).toString('hex'), 10);

    await this.prisma.$transaction(async tx => {
      // A mentor's active discussions go back for reassignment and their upcoming sessions are cancelled (members told).
      if (target.counsellorProfile) {
        if (target.role === UserRole.COUNSELLOR) await this.releaseCounsellorWork(tx, target.counsellorProfile.id, 'COUNSELLOR_ACCOUNT_DELETED');
        await tx.counsellorTopicAssignment.deleteMany({ where: { counsellorId: target.counsellorProfile.id } });
        await tx.counsellorProfile.update({ where: { id: target.counsellorProfile.id }, data: { availability: CounsellorAvailability.OFFLINE } });
      }
      // A member's open discussions are closed (their mentors told and freed) and upcoming sessions cancelled.
      const openDiscussions = await tx.discussion.findMany({
        where: { creatorId: userId, status: { notIn: [DiscussionStatus.COMPLETED, DiscussionStatus.CANCELLED] } },
        select: { id: true, title: true, assignments: { where: { releasedAt: null }, select: { counsellorId: true, counsellor: { select: { userId: true } } } } },
      });
      if (openDiscussions.length) {
        const ids = openDiscussions.map(item => item.id);
        await tx.discussion.updateMany({ where: { id: { in: ids } }, data: { status: DiscussionStatus.CANCELLED } });
        await tx.discussionAssignment.updateMany({ where: { discussionId: { in: ids }, releasedAt: null }, data: { releasedAt: new Date(), releaseReason: 'MEMBER_ACCOUNT_DELETED' } });
        const counsellors = new Set<string>();
        for (const discussion of openDiscussions) {
          for (const assignment of discussion.assignments) {
            counsellors.add(assignment.counsellorId);
            await createNotification(tx, assignment.counsellor.userId, 'Discussion closed', `“${discussion.title}” was closed because the member’s account was deleted.`, 'DISCUSSION');
          }
        }
        for (const counsellorId of counsellors) await syncCounsellorWorkload(tx, counsellorId);
      }
      const upcoming = await tx.appointment.findMany({
        where: { memberId: userId, status: { in: [AppointmentStatus.REQUESTED, AppointmentStatus.CONFIRMED, AppointmentStatus.RESCHEDULED] } },
        select: { id: true, counsellor: { select: { userId: true } }, topic: { select: { name: true } } },
      });
      if (upcoming.length) {
        await tx.appointment.updateMany({ where: { id: { in: upcoming.map(item => item.id) } }, data: { status: AppointmentStatus.CANCELLED } });
        for (const item of upcoming) {
          await createNotification(tx, item.counsellor.userId, 'Appointment cancelled', `A ${item.topic?.name || 'mentoring'} appointment was cancelled because the member’s account was deleted.`, 'APPOINTMENT');
        }
      }
      // Personal records nobody else needs.
      await tx.activityRecord.deleteMany({ where: { userId } });
      await tx.userNotification.deleteMany({ where: { userId } });
      await tx.memberInterest.deleteMany({ where: { userId } });
      await tx.authToken.deleteMany({ where: { userId } });
      await tx.counsellorInvitation.updateMany({ where: { email: target.email, acceptedAt: null }, data: { expiresAt: new Date() } });
      // The account itself: no way to sign in, no personal details, email free for a new sign-up.
      await tx.user.update({
        where: { id: userId },
        data: {
          email: `deleted-${userId}${DELETED_EMAIL_DOMAIN}`, displayName: 'Deleted account', passwordHash: unusablePassword,
          role: UserRole.MEMBER, status: UserStatus.DEACTIVATED, adminState: null, adminLga: null, referralCode: null,
        },
      });
      if (target.profile) {
        const data = target.profile.profileData && typeof target.profile.profileData === 'object' && !Array.isArray(target.profile.profileData) ? target.profile.profileData as Prisma.JsonObject : {};
        await tx.userProfile.update({
          where: { userId },
          data: { phoneNumber: null, dateOfBirth: null, avatarUrl: null, profileData: { lga: data.lga ?? null, lcda: data.lcda ?? null } },
        });
      }
      // Who deleted whose account, kept in the audit trail.
      await tx.auditLog.create({
        data: {
          actorId: actor.id, action: 'ACCOUNT_DELETED', entityType: 'User', entityId: userId,
          metadata: { name: target.displayName, email: target.email, role: target.role, ...(area?.lga ? { state: area.state, lga: area.lga } : {}) },
        },
      });
    });
    return { deleted: true, id: userId };
  }

  /** The LGA a new mentor will belong to: the inviting admin's own LGA, or the one the Super Admin chose. */
  private async invitationArea(actor: AuthenticatedUser, input?: Partial<Area>): Promise<Area> {
    const scope = adminScope(actor);
    return scope.all ? this.requireLga(input, 'Choose the LGA the new mentor will belong to.') : scope.area;
  }

  async inviteCounsellor(actor: AuthenticatedUser, emailInput: string, topicIds: string[], areaInput?: Partial<Area>) {
    const area = await this.invitationArea(actor, areaInput);
    const email = emailInput.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({ where: { email }, select: { id: true, role: true } });
    if (user && user.role !== UserRole.MEMBER && user.role !== UserRole.COUNSELLOR) throw new ConflictException('This email belongs to an administrator account.');
    const uniqueTopicIds = [...new Set(topicIds)];
    const topics = await this.prisma.counsellingTopic.findMany({ where: { id: { in: uniqueTopicIds }, ...selectableTopicWhere(area) }, select: { id: true } });
    if (!uniqueTopicIds.length || topics.length !== uniqueTopicIds.length) throw new BadRequestException('Select at least one valid active mentoring topic.');
    const rawToken = randomBytes(32).toString('base64url');
    const tokenHash = createHash('sha256').update(rawToken).digest('hex');
    await this.prisma.counsellorInvitation.updateMany({ where: { email, acceptedAt: null }, data: { acceptedAt: new Date() } });
    await this.prisma.counsellorInvitation.create({ data: { email, tokenHash, topicIds: uniqueTopicIds, invitedById: actor.id, state: area.state, lga: area.lga, expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000) } });
    const base = (this.config.get<string>('AUTH_COUNSELLOR_INVITATION_URL') || 'guidanceplus://counsellor-invite').replace(/\/$/, '');
    // The email links to the invitation page on this server (the same one WhatsApp invitations use), which opens the
    // app: Gmail and many other email apps don't make guidanceplus:// links tappable. An https address set on
    // purpose in AUTH_COUNSELLOR_INVITATION_URL is still used as it is.
    const invitePage = /^https:\/\//i.test(base) ? null : publicPage(this.config, 'invite', rawToken);
    const actionUrl = invitePage ?? `${base}${base.includes('?') ? '&' : '?'}token=${encodeURIComponent(rawToken)}`;
    try {
      await this.mail.sendActionEmail(email, 'Your Mentorship+ mentor invitation', actionUrl, 'invite');
    } catch (error) {
      await this.prisma.counsellorInvitation.updateMany({ where: { tokenHash, acceptedAt: null }, data: { acceptedAt: new Date() } });
      throw error;
    }
    await this.prisma.auditLog.create({ data: { actorId: actor.id, action: 'COUNSELLOR_INVITED', entityType: 'CounsellorInvitation', entityId: email, metadata: { topicIds: uniqueTopicIds } } });
    return { message: 'Mentor invitation sent. It expires in seven days.' };
  }

  /** How many WhatsApp invitations one person may create in 24 hours. */
  static readonly WHATSAPP_INVITES_PER_DAY = 10;

  /**
   * Creates a counsellor invitation to share on WhatsApp. The app opens WhatsApp with a message containing the
   * link; nothing is sent from the server. A counsellor's invitation needs an administrator's approval after it
   * is accepted; an administrator's invitation grants the counsellor role as soon as it is accepted.
   */
  /**
   * Counsellor invitations shared on WhatsApp. Only administrators can create them (as with email invitations):
   * choosing who counsels members is an administrative decision, so it stays with the people who are accountable
   * for it. The invitation is approved at creation, so accepting it makes the person a counsellor straight away.
   */
  async inviteCounsellorByWhatsApp(actor: AuthenticatedUser, input: { phoneNumber: string; name?: string; topicIds?: string[]; state?: string; lga?: string }) {
    if (actor.role !== UserRole.ADMIN && actor.role !== UserRole.SUPER_ADMIN) throw new ForbiddenException('Only administrators can invite mentors.');
    const area = await this.invitationArea(actor, input);
    const phoneNumber = toWhatsAppNumber(input.phoneNumber);
    if (!phoneNumber) throw new BadRequestException('Enter a valid WhatsApp number, for example 0803 123 4567 or +234 803 123 4567.');
    const requested = [...new Set(input.topicIds ?? [])];
    const topics = await this.prisma.counsellingTopic.findMany({ where: { id: { in: requested }, ...selectableTopicWhere(area) }, select: { id: true } });
    if (!requested.length || topics.length !== requested.length) throw new BadRequestException('Select at least one valid active mentoring topic.');
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const recent = await this.prisma.counsellorInvitation.count({ where: { invitedById: actor.id, channel: 'WHATSAPP', createdAt: { gte: since } } });
    if (recent >= AdminService.WHATSAPP_INVITES_PER_DAY) throw new BadRequestException(`You can send up to ${AdminService.WHATSAPP_INVITES_PER_DAY} WhatsApp invitations a day. Please try again tomorrow.`);

    const rawToken = randomBytes(32).toString('base64url');
    const tokenHash = createHash('sha256').update(rawToken).digest('hex');
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    const invitation = await this.prisma.counsellorInvitation.create({ data: {
      channel: 'WHATSAPP', phoneNumber, inviteeName: input.name?.trim() || null, tokenHash, topicIds: requested,
      invitedById: actor.id, requiresApproval: false, expiresAt, state: area.state, lga: area.lga,
    } });
    await this.prisma.auditLog.create({ data: { actorId: actor.id, action: 'COUNSELLOR_INVITED_WHATSAPP', entityType: 'CounsellorInvitation', entityId: invitation.id, metadata: { topicCount: requested.length } } });
    return {
      token: rawToken,
      /** Public page that opens the invitation in the app; WhatsApp only makes https links tappable. */
      invitePath: `/invite/${rawToken}`,
      whatsappNumber: phoneNumber,
      expiresAt: expiresAt.toISOString(),
      requiresApproval: false,
      message: 'Invitation ready to share. It expires in seven days.',
    };
  }

  /** Grants the counsellor role with the invitation's topics. Runs inside the caller's transaction. */
  private async grantCounsellorRole(tx: Prisma.TransactionClient, userId: string, topicIds: string[], assignedById: string, area: Area | null) {
    const updated = await tx.user.update({ where: { id: userId }, data: { role: UserRole.COUNSELLOR }, select: { id: true, email: true, role: true } });
    const where = area ? { state: area.state, lga: area.lga } : {};
    const profile = await tx.counsellorProfile.upsert({ where: { userId }, create: { userId, availability: CounsellorAvailability.OFFLINE, ...where }, update: where });
    await tx.counsellorTopicAssignment.deleteMany({ where: { counsellorId: profile.id } });
    if (topicIds.length) await tx.counsellorTopicAssignment.createMany({ data: topicIds.map(topicId => ({ counsellorId: profile.id, topicId, assignedById })) });
    return updated;
  }

  private invitationTopicIds(invitation: { topicIds: Prisma.JsonValue }): string[] {
    return Array.isArray(invitation.topicIds) ? invitation.topicIds.filter((id): id is string => typeof id === 'string') : [];
  }

  async acceptCounsellorInvitation(user: AuthenticatedUser, rawToken: string) {
    const tokenHash = createHash('sha256').update(rawToken).digest('hex');
    const invitation = await this.prisma.counsellorInvitation.findUnique({ where: { tokenHash } });
    if (!invitation || invitation.acceptedAt || invitation.expiresAt <= new Date()) throw new BadRequestException('This invitation is invalid, expired or already used.');
    // Email invitations must be accepted by the account they were sent to. WhatsApp invitations are not tied to an
    // email address: an administrator's one is approved when it is created. (Invitations that counsellors shared
    // before invitations became admin-only still go to an administrator for approval.)
    if (invitation.email && invitation.email.toLowerCase() !== user.email.toLowerCase()) throw new ForbiddenException('Sign in with the email address this invitation was sent to.');
    if (invitation.invitedById === user.id) throw new ForbiddenException('You cannot accept an invitation you sent yourself.');
    if (invitation.requiresApproval && user.role === UserRole.COUNSELLOR) throw new BadRequestException('Your account is already a mentor account.');
    const topicIds = this.invitationTopicIds(invitation);
    const invitedArea = invitation.state && invitation.lga ? { state: invitation.state, lga: invitation.lga } : null;
    const validTopics = await this.prisma.counsellingTopic.findMany({ where: { id: { in: topicIds }, ...selectableTopicWhere(invitedArea) }, select: { id: true } });

    if (invitation.requiresApproval) {
      return this.prisma.$transaction(async tx => {
        const consumed = await tx.counsellorInvitation.updateMany({ where: { id: invitation.id, acceptedAt: null, expiresAt: { gt: new Date() } }, data: { acceptedAt: new Date(), acceptedById: user.id } });
        if (consumed.count !== 1) throw new BadRequestException('This invitation has already been used or expired.');
        const admins = await tx.user.findMany({ where: { status: UserStatus.ACTIVE, OR: [{ role: UserRole.SUPER_ADMIN }, ...(invitation.state && invitation.lga ? [{ role: UserRole.ADMIN, adminState: invitation.state, adminLga: invitation.lga }] : [])] }, select: { id: true } });
        for (const admin of admins) await createNotification(tx, admin.id, 'Mentor request to review', `${user.email} accepted a mentor invitation shared on WhatsApp. Approve or decline it in Admin > Mentoring.`, 'COUNSELLOR');
        await createNotification(tx, invitation.invitedById, 'Invitation accepted', `${user.email} accepted your mentor invitation. An administrator will review it.`, 'COUNSELLOR');
        await createNotification(tx, user.id, 'Request sent for approval', 'Thank you. An administrator will review your mentor request. You will be notified here when it is approved.', 'COUNSELLOR');
        await tx.auditLog.create({ data: { actorId: user.id, action: 'COUNSELLOR_INVITATION_ACCEPTED_PENDING', entityType: 'CounsellorInvitation', entityId: invitation.id, metadata: { invitedById: invitation.invitedById } } });
        return { id: user.id, email: user.email, role: user.role, status: 'PENDING_APPROVAL' as const, message: 'Request sent. An administrator will review it, and you will be notified when you are approved.' };
      });
    }

    if (!topicIds.length || validTopics.length !== topicIds.length) throw new BadRequestException('The invitation topics are no longer available. Contact an administrator.');
    return this.prisma.$transaction(async tx => {
      const consumed = await tx.counsellorInvitation.updateMany({ where: { id: invitation.id, acceptedAt: null, expiresAt: { gt: new Date() } }, data: { acceptedAt: new Date(), acceptedById: user.id, approvedAt: new Date() } });
      if (consumed.count !== 1) throw new BadRequestException('This invitation has already been used or expired.');
      const updated = await this.grantCounsellorRole(tx, user.id, topicIds, invitation.invitedById, invitation.state && invitation.lga ? { state: invitation.state, lga: invitation.lga } : null);
      await tx.auditLog.create({ data: { actorId: user.id, action: 'COUNSELLOR_INVITATION_ACCEPTED', entityType: 'User', entityId: user.id, metadata: { invitedById: invitation.invitedById, topicIds } } });
      await createNotification(tx, user.id, 'Welcome, mentor', 'Your invitation was accepted. Set your availability to Available when you are ready to receive discussions.', 'COUNSELLOR');
      await createNotification(tx, invitation.invitedById, 'Mentor invitation accepted', `${user.email} accepted the mentor invitation.`, 'COUNSELLOR');
      return { ...updated, status: 'APPROVED' as const, message: 'You are now a mentor.' };
    });
  }

  /** Counsellor requests waiting for an administrator: legacy WhatsApp invitations shared by counsellors and accepted. */
  async listCounsellorRequests(actor: AuthenticatedUser) {
    const requests = await this.prisma.counsellorInvitation.findMany({
      where: { requiresApproval: true, acceptedAt: { not: null }, approvedAt: null, declinedAt: null, ...scopedAreaWhere(adminScope(actor)) },
      orderBy: { acceptedAt: 'asc' },
      select: { id: true, phoneNumber: true, inviteeName: true, topicIds: true, invitedById: true, acceptedById: true, acceptedAt: true },
    });
    const userIds = [...new Set(requests.flatMap((item) => [item.invitedById, item.acceptedById].filter((id): id is string => !!id)))];
    const topicIds = [...new Set(requests.flatMap((item) => this.invitationTopicIds(item)))];
    const [people, topics] = await Promise.all([
      this.prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, displayName: true, email: true } }),
      this.prisma.counsellingTopic.findMany({ where: { id: { in: topicIds } }, select: { id: true, name: true } }),
    ]);
    const person = (id: string | null) => people.find((item) => item.id === id) ?? null;
    return requests.map((item) => ({
      id: item.id,
      phoneNumber: item.phoneNumber,
      inviteeName: item.inviteeName,
      acceptedAt: item.acceptedAt,
      invitedBy: person(item.invitedById),
      applicant: person(item.acceptedById),
      topics: topics.filter((topic) => this.invitationTopicIds(item).includes(topic.id)),
    }));
  }

  async approveCounsellorRequest(actor: AuthenticatedUser, id: string) {
    const request = await this.prisma.counsellorInvitation.findUnique({ where: { id } });
    if (!request || !request.requiresApproval || !request.acceptedAt || !request.acceptedById || request.approvedAt || request.declinedAt) throw new NotFoundException('This mentor request was not found or has already been decided.');
    this.assertInScope(actor, request, 'This mentor request was not found or has already been decided.');
    const scope = adminScope(actor);
    const mentorArea: Area | null = request.state && request.lga ? { state: request.state, lga: request.lga } : scope.area;
    const applicant = await this.prisma.user.findUnique({ where: { id: request.acceptedById }, select: { id: true, email: true, role: true, status: true } });
    if (!applicant || applicant.status !== UserStatus.ACTIVE) throw new BadRequestException('This account is not active, so it cannot become a mentor.');
    if (applicant.role !== UserRole.MEMBER) throw new BadRequestException('Only member accounts can be approved as mentors.');
    const topics = await this.prisma.counsellingTopic.findMany({ where: { id: { in: this.invitationTopicIds(request) }, ...selectableTopicWhere(mentorArea) }, select: { id: true } });
    const topicIds = topics.map((topic) => topic.id);
    return this.prisma.$transaction(async tx => {
      const decided = await tx.counsellorInvitation.updateMany({ where: { id, approvedAt: null, declinedAt: null }, data: { approvedAt: new Date(), approvedById: actor.id } });
      if (decided.count !== 1) throw new BadRequestException('This mentor request has already been decided.');
      await this.grantCounsellorRole(tx, applicant.id, topicIds, actor.id, mentorArea);
      await createNotification(tx, applicant.id, 'You are now a mentor', 'An administrator approved your mentor request. Open the app again to see your mentor workspace, then set yourself to Available when you are ready.', 'COUNSELLOR');
      await createNotification(tx, request.invitedById, 'Mentor approved', `${applicant.email}, whom you invited, is now a mentor.`, 'COUNSELLOR');
      await tx.auditLog.create({ data: { actorId: actor.id, action: 'COUNSELLOR_REQUEST_APPROVED', entityType: 'User', entityId: applicant.id, metadata: { invitationId: id, topicIds } } });
      return { success: true, topicsAssigned: topicIds.length };
    });
  }

  async declineCounsellorRequest(actor: AuthenticatedUser, id: string) {
    const request = await this.prisma.counsellorInvitation.findUnique({ where: { id } });
    if (!request || !request.requiresApproval || !request.acceptedAt || request.approvedAt || request.declinedAt) throw new NotFoundException('This mentor request was not found or has already been decided.');
    this.assertInScope(actor, request, 'This mentor request was not found or has already been decided.');
    return this.prisma.$transaction(async tx => {
      const decided = await tx.counsellorInvitation.updateMany({ where: { id, approvedAt: null, declinedAt: null }, data: { declinedAt: new Date(), approvedById: actor.id } });
      if (decided.count !== 1) throw new BadRequestException('This mentor request has already been decided.');
      if (request.acceptedById) await createNotification(tx, request.acceptedById, 'Mentor request not approved', 'An administrator reviewed your mentor request and did not approve it. Contact the person who invited you if you have questions.', 'COUNSELLOR');
      await createNotification(tx, request.invitedById, 'Mentor request declined', 'An administrator declined a mentor invitation you shared.', 'COUNSELLOR');
      await tx.auditLog.create({ data: { actorId: actor.id, action: 'COUNSELLOR_REQUEST_DECLINED', entityType: 'CounsellorInvitation', entityId: id, metadata: {} } });
      return { success: true };
    });
  }

  async listAppointments(actor: AuthenticatedUser) {
    return this.prisma.appointment.findMany({ where: { member: scopedMemberWhere(adminScope(actor)) }, orderBy: { startsAt: 'desc' }, take: 100, include: {
      member: { select: { id: true, displayName: true, email: true } },
      counsellor: { include: { user: { select: { id: true, displayName: true, email: true } } } },
      topic: { select: { id: true, name: true } },
    } });
  }
  /**
   * Mentor follow-up: whether mentors answer their members and what they do with appointments, for the
   * administrator's LGA (every LGA for the Super Admin). Message text is never included.
   */
  async mentorActivity(actor: AuthenticatedUser) {
    return loadMentorActivity(this.prisma, adminScope(actor));
  }

  /** The Super Admin sees every action; an LGA admin sees the actions of their own LGA's admins. */
  async listAuditLogs(actor: AuthenticatedUser) {
    const scope = adminScope(actor);
    return this.prisma.auditLog.findMany({ where: scope.all ? {} : { actor: { role: UserRole.ADMIN, adminState: scope.area.state, adminLga: scope.area.lga } }, orderBy: { createdAt: 'desc' }, take: 100, include: { actor: { select: { id: true, displayName: true, email: true, role: true } } } });
  }

  async listUnassignedDiscussions(actor: AuthenticatedUser) {
    return this.prisma.discussion.findMany({ where: { status: { in: ['OPEN', 'REASSIGNMENT_REQUIRED'] }, assignments: { none: { releasedAt: null } }, creator: scopedMemberWhere(adminScope(actor)) }, orderBy: [{ priority: 'desc' }, { createdAt: 'asc' }], include: { topic: { select: { id: true, name: true } }, creator: { select: { id: true, displayName: true, email: true } }, _count: { select: { messages: true } } } });
  }

  async autoAssignDiscussion(actor: AuthenticatedUser, discussionId: string) {
    const scope = adminScope(actor);
    const discussion = await this.prisma.discussion.findUnique({ where: { id: discussionId }, include: { topic: true } });
    if (!discussion || ![ 'OPEN', 'REASSIGNMENT_REQUIRED' ].includes(discussion.status)) throw new NotFoundException('An assignable discussion was not found.');
    const area = await memberArea(this.prisma, discussion.creatorId);
    if (!scope.all && !(area && sameArea(area, scope.area))) throw new NotFoundException('An assignable discussion was not found.');
    return this.prisma.$transaction(async tx => {
      const base = { availability: CounsellorAvailability.AVAILABLE, topics: { some: { topicId: discussion.topicId } }, user: { status: UserStatus.ACTIVE } };
      let eligible = await tx.counsellorProfile.findMany({ where: { ...base, ...mentorsForMember(area) }, select: { id: true } });
      // The Super Admin can reach across LGAs when the member's own LGA has no mentor free for this topic.
      if (!eligible.length && scope.all && area) eligible = await tx.counsellorProfile.findMany({ where: base, select: { id: true } });
      const candidates: { id: string; active: number; appointmentLoad: number }[] = [];
      for (const item of eligible) {
        const [active, appointmentLoad] = await Promise.all([
          tx.discussionAssignment.count({ where: { counsellorId: item.id, releasedAt: null, discussion: { status: { in: ['ASSIGNED', 'IN_PROGRESS', 'WAITING_FOR_MEMBER'] } } } }),
          tx.appointment.count({ where: { counsellorId: item.id, status: { in: ['REQUESTED', 'CONFIRMED', 'RESCHEDULED'] }, startsAt: { gte: new Date() } } }),
        ]);
        if (active < 5) candidates.push({ id: item.id, active, appointmentLoad });
      }
      candidates.sort((a, b) => a.active - b.active || a.appointmentLoad - b.appointmentLoad);
      if (!candidates[0]) throw new BadRequestException(area && !scope.all ? `No available mentor in ${areaLabel(area)} covers this topic yet.` : 'No available mentor is assigned to this topic.');
      const activeAssignment = await tx.discussionAssignment.findFirst({ where: { discussionId, releasedAt: null } });
      if (activeAssignment) throw new ConflictException('This discussion has already been assigned. Refresh the list.');
      const assignment = await tx.discussionAssignment.create({ data: { discussionId, counsellorId: candidates[0].id, assignedByRule: 'ADMIN_MANUAL_AUTO', } });
      await tx.discussion.update({ where: { id: discussionId }, data: { status: 'ASSIGNED' } });
      const counsellor = await tx.counsellorProfile.findUnique({ where: { id: candidates[0].id }, select: { userId: true } });
      if (counsellor) await tx.userNotification.create({ data: { userId: counsellor.userId, title: 'New mentoring discussion', body: `A discussion about ${discussion.topic.name} has been assigned to you.`, type: 'DISCUSSION' } });
      await tx.userNotification.create({ data: { userId: discussion.creatorId, title: 'Mentor assigned', body: `A mentor has been assigned to your ${discussion.topic.name} discussion.`, type: 'DISCUSSION' } });
      await tx.auditLog.create({ data: { actorId: actor.id, action: 'DISCUSSION_AUTO_ASSIGNED', entityType: 'Discussion', entityId: discussionId, metadata: { counsellorId: candidates[0].id } } });
      const activeCount = await tx.discussionAssignment.count({ where: { counsellorId: candidates[0].id, releasedAt: null, discussion: { status: { in: ['ASSIGNED', 'IN_PROGRESS', 'WAITING_FOR_MEMBER'] } } } });
      if (activeCount >= 5) await tx.counsellorProfile.update({ where: { id: candidates[0].id }, data: { availability: CounsellorAvailability.BUSY } });
      return assignment;
    }, { isolationLevel: 'Serializable' });
  }

  /**
   * Topics that have not been deleted for everyone. An LGA admin's counts cover their own LGA only, and each topic
   * says whether their LGA deleted it (so it can be restored). The Super Admin sees which LGAs deleted each topic.
   */
  async listTopics(actor: AuthenticatedUser) {
    const scope = adminScope(actor);
    const counts = scope.all
      ? { counsellors: true, discussions: true } as const
      : { counsellors: { where: { counsellor: { state: scope.area.state, lga: scope.area.lga } } }, discussions: { where: { creator: memberInArea(scope.area) } } };
    const topics = await this.prisma.counsellingTopic.findMany({
      where: { deletedAt: null },
      orderBy: { name: 'asc' },
      include: { _count: { select: counts }, areaRemovals: { select: { state: true, lga: true }, orderBy: { lga: 'asc' } } },
    });
    return topics.map(({ areaRemovals, ...topic }) => ({
      ...topic,
      removedInArea: scope.all ? false : areaRemovals.some((removal) => sameArea(removal, scope.area)),
      removedIn: scope.all ? areaRemovals : [],
    }));
  }

  /**
   * Trash icon on a topic. The Super Admin deletes it for every LGA; an LGA admin deletes it for their own LGA
   * only (topics are shared). Either way members can no longer choose it and the mentors concerned lose it.
   * Conversations and sessions already under way carry on. Discussions still waiting for a mentor on that topic
   * can never be matched any more, so they are closed and their members told to start a new one.
   */
  async deleteTopic(actor: AuthenticatedUser, topicId: string) {
    const scope = adminScope(actor);
    const topic = await this.prisma.counsellingTopic.findFirst({ where: { id: topicId, deletedAt: null }, select: { id: true, name: true } });
    if (!topic) throw new NotFoundException('Topic not found.');
    if (!scope.all) {
      const already = await this.prisma.topicAreaRemoval.findUnique({ where: { topicId_state_lga: { topicId, state: scope.area.state, lga: scope.area.lga } } });
      if (already) throw new BadRequestException(`“${topic.name}” is already deleted for ${areaLabel(scope.area)}.`);
    }
    return this.prisma.$transaction(async (tx) => {
      const mentorsWhere: Prisma.CounsellorTopicAssignmentWhereInput = scope.all ? { topicId } : { topicId, counsellor: { state: scope.area.state, lga: scope.area.lga } };
      if (scope.all) await tx.counsellingTopic.update({ where: { id: topicId }, data: { deletedAt: new Date(), isActive: false } });
      else await tx.topicAreaRemoval.create({ data: { topicId, state: scope.area.state, lga: scope.area.lga, removedById: actor.id } });
      const mentorsUnassigned = (await tx.counsellorTopicAssignment.deleteMany({ where: mentorsWhere })).count;
      const waiting = await tx.discussion.findMany({
        where: { topicId, status: { in: [DiscussionStatus.OPEN, DiscussionStatus.REASSIGNMENT_REQUIRED] }, assignments: { none: { releasedAt: null } }, ...(scope.all ? {} : { creator: memberInArea(scope.area) }) },
        select: { id: true, title: true, creatorId: true },
      });
      for (const discussion of waiting) {
        await tx.discussion.update({ where: { id: discussion.id }, data: { status: DiscussionStatus.CANCELLED } });
        await createNotification(tx, discussion.creatorId, 'Discussion closed', `“${topic.name}” is no longer offered, so your discussion “${discussion.title}” was closed before a mentor was assigned. Start a new discussion and choose another topic.`, 'DISCUSSION');
      }
      await tx.auditLog.create({
        data: {
          actorId: actor.id,
          action: scope.all ? 'TOPIC_DELETED' : 'TOPIC_REMOVED_FROM_LGA',
          entityType: 'CounsellingTopic',
          entityId: topicId,
          metadata: { name: topic.name, mentorsUnassigned, waitingDiscussionsClosed: waiting.length, ...(scope.all ? {} : { state: scope.area.state, lga: scope.area.lga }) },
        },
      });
      return { id: topicId, name: topic.name, scope: scope.all ? 'ALL' : 'LGA', mentorsUnassigned, waitingDiscussionsClosed: waiting.length };
    }, { isolationLevel: 'Serializable' });
  }

  /** An LGA admin brings back a topic they deleted for their LGA. Mentors' topics are not re-added automatically. */
  async restoreTopic(actor: AuthenticatedUser, topicId: string) {
    const scope = adminScope(actor);
    if (scope.all) throw new BadRequestException('A topic deleted for every LGA cannot be restored. Add it again as a new topic.');
    const topic = await this.prisma.counsellingTopic.findFirst({ where: { id: topicId, deletedAt: null }, select: { id: true, name: true } });
    if (!topic) throw new NotFoundException('Topic not found.');
    const removed = await this.prisma.topicAreaRemoval.deleteMany({ where: { topicId, state: scope.area.state, lga: scope.area.lga } });
    if (!removed.count) throw new BadRequestException(`“${topic.name}” is not deleted for ${areaLabel(scope.area)}.`);
    await this.audit(actor.id, 'TOPIC_RESTORED_TO_LGA', 'CounsellingTopic', topicId, { name: topic.name, state: scope.area.state, lga: scope.area.lga });
    return { id: topicId, name: topic.name };
  }

  async createTopic(actor: AuthenticatedUser, name: string, description?: string) {
    const clean = name.trim();
    // A deleted topic's name can be used again.
    const duplicate = await this.prisma.counsellingTopic.findFirst({ where: { name: { equals: clean, mode: 'insensitive' }, deletedAt: null }, select: { id: true } });
    if (duplicate) throw new ConflictException('A topic with this name already exists.');
    if (clean.length < 2) throw new BadRequestException('Topic name must contain at least two characters.');
    const slug = clean.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 73);
    if (!slug) throw new BadRequestException('Enter a valid topic name.');
    try {
      const topic = await this.prisma.counsellingTopic.create({ data: { slug: `${slug}-${randomUUID().slice(0, 6)}`, name: clean, description: description?.trim() || null } });
      await this.audit(actor.id, 'TOPIC_CREATED', 'CounsellingTopic', topic.id);
      return topic;
    } catch (error) {
      if ((error as { code?: string })?.code === 'P2002') throw new ConflictException('A topic with this name already exists.');
      throw error;
    }
  }

  async setTopicActive(actor: AuthenticatedUser, topicId: string, isActive: boolean) {
    const live = await this.prisma.counsellingTopic.findFirst({ where: { id: topicId, deletedAt: null }, select: { id: true } });
    if (!live) throw new NotFoundException('Topic not found.');
    const topic = await this.prisma.counsellingTopic.update({ where: { id: topicId }, data: { isActive } }).catch(() => null);
    if (!topic) throw new NotFoundException('Topic not found.');
    await this.audit(actor.id, isActive ? 'TOPIC_ACTIVATED' : 'TOPIC_DEACTIVATED', 'CounsellingTopic', topicId);
    return topic;
  }

  async assignTopics(actor: AuthenticatedUser, userId: string, topicIds: string[]) {
    const account = await this.prisma.user.findUnique({ where: { id: userId }, select: { role: true } });
    if (account?.role !== UserRole.COUNSELLOR) throw new BadRequestException('Only mentor accounts can receive topic assignments.');
    const counsellor = await this.prisma.counsellorProfile.findUnique({ where: { userId } });
    if (!counsellor) throw new NotFoundException('Mentor profile not found. Promote this account to Mentor first.');
    this.assertInScope(actor, counsellor, 'Mentor profile not found.');
    const mentorArea = counsellor.state && counsellor.lga ? { state: counsellor.state, lga: counsellor.lga } : null;
    const topics = await this.prisma.counsellingTopic.findMany({ where: { id: { in: [...new Set(topicIds)] }, ...selectableTopicWhere(mentorArea) }, select: { id: true } });
    if (topics.length !== new Set(topicIds).size) throw new BadRequestException('One or more selected topics are invalid or inactive.');
    await this.prisma.$transaction(async tx => {
      await tx.counsellorTopicAssignment.deleteMany({ where: { counsellorId: counsellor.id } });
      if (topicIds.length) await tx.counsellorTopicAssignment.createMany({ data: [...new Set(topicIds)].map(topicId => ({ counsellorId: counsellor.id, topicId, assignedById: actor.id })) });
      await tx.auditLog.create({ data: { actorId: actor.id, action: 'COUNSELLOR_TOPICS_UPDATED', entityType: 'CounsellorProfile', entityId: counsellor.id, metadata: { topicIds } } });
      // New topics may match discussions that are already waiting for a counsellor.
      await assignWaitingDiscussions(tx, counsellor.id);
    }, { isolationLevel: 'Serializable' });
    return this.prisma.counsellorProfile.findUnique({ where: { id: counsellor.id }, include: { topics: { include: { topic: true } } } });
  }

  async counsellorAvailability(actor: AuthenticatedUser, userId: string, availability: CounsellorAvailability) {
    if (actor.role !== 'SUPER_ADMIN' && actor.role !== 'ADMIN' && actor.id !== userId) throw new ForbiddenException('You cannot change this mentor availability.');
    const account = await this.prisma.user.findUnique({ where: { id: userId }, select: { role: true } });
    if (account?.role !== UserRole.COUNSELLOR) throw new BadRequestException('Only mentor accounts have an availability setting.');
    const profile = await this.prisma.counsellorProfile.findUnique({ where: { userId } });
    if (!profile) throw new NotFoundException('Mentor profile not found.');
    if (actor.id !== userId) this.assertInScope(actor, profile, 'Mentor profile not found.');
    if (availability === CounsellorAvailability.AVAILABLE) {
      const active = await countActiveDiscussions(this.prisma, profile.id);
      if (active >= MAX_ACTIVE_DISCUSSIONS) throw new BadRequestException('This mentor already has five active discussions and cannot be marked available.');
    }
    const updated = await this.prisma.$transaction(async tx => {
      const result = await tx.counsellorProfile.update({ where: { id: profile.id }, data: { availability } });
      await tx.auditLog.create({ data: { actorId: actor.id, action: 'COUNSELLOR_AVAILABILITY_CHANGED', entityType: 'CounsellorProfile', entityId: profile.id, metadata: { availability } } });
      if (availability === CounsellorAvailability.AVAILABLE) await assignWaitingDiscussions(tx, profile.id);
      return result;
    }, { isolationLevel: 'Serializable' });
    return updated;
  }

  private async audit(actorId: string, action: string, entityType: string, entityId: string | null, metadata: Prisma.InputJsonObject = {}) {
    await this.prisma.auditLog.create({ data: { actorId, action, entityType, entityId, metadata } });
  }
}
