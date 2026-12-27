import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import { CONTENT_IMAGE_FOLDER } from '../content/content.constants';
import type { AuthenticatedUser } from '../auth/decorators/current-user.decorator';
import { adminScope, sameArea, scopedAreaWhere, visibleContentWhere, type Area } from '../common/admin-scope';
import { viewerArea } from '../common/viewer-area';
import { ServiceAreasService } from '../service-areas/service-areas.service';

export type NewsInput = { title: string; body: string; imageUrl?: string | null; linkUrl?: string | null; pinned?: boolean; isPublished?: boolean; state?: string | null; lga?: string | null };

/** What everyone sees. The author is not exposed: posts are from "the Mentorship+ team". */
const PUBLIC_FIELDS = { id: true, title: true, body: true, imageUrl: true, linkUrl: true, pinned: true, publishedAt: true, updatedAt: true } satisfies Prisma.NewsPostSelect;

/** Newest first, pinned above the rest; `id` breaks ties so pages never skip or repeat a post. */
const FEED_ORDER: Prisma.NewsPostOrderByWithRelationInput[] = [{ pinned: 'desc' }, { publishedAt: 'desc' }, { id: 'desc' }];

/**
 * News & updates. Administrators write posts; every signed-in person (members, counsellors, admins) reads the same
 * feed. Posts are read on demand (pull) rather than copied into each person's notifications (push): one row per
 * post instead of one per user, nothing to clean up when a post is edited or removed, and the app shows a "new" dot
 * by comparing the newest post's date with the last one the person saw.
 */
@Injectable()
export class NewsService {
  static readonly DEFAULT_PAGE = 20;
  /** Pinning is for the one or two things everyone must see; more than this and nothing stands out. */
  static readonly MAX_PINNED = 3;

  constructor(private readonly prisma: PrismaService, private readonly storage: StorageService, private readonly serviceAreas: ServiceAreasService) {}

  /** Posts this person may read: every-LGA posts plus their own LGA's (the Super Admin reads all). */
  private async visibleTo(user: AuthenticatedUser | undefined): Promise<Prisma.NewsPostWhereInput> {
    const area = await viewerArea(this.prisma, user);
    return area === 'all' ? {} : visibleContentWhere(area);
  }

  /** An LGA admin's posts are for their LGA. The Super Admin picks one LGA or every LGA (undefined = unchanged). */
  private async postArea(actor: AuthenticatedUser, input: NewsInput, updating = false): Promise<{ state: string | null; lga: string | null } | undefined> {
    const scope = adminScope(actor);
    if (!scope.all) return updating ? undefined : { ...scope.area };
    if (input.lga === undefined && input.state === undefined) return updating ? undefined : { state: null, lga: null };
    const lga = (input.lga ?? '').trim();
    const state = (input.state ?? '').trim();
    if (!lga) return { state: null, lga: null };
    if (!state || !(await this.serviceAreas.lgaExists(state, lga))) throw new BadRequestException('Choose an LGA from the list, or leave it as every LGA.');
    return { state, lga };
  }

  private async scopedPost(actor: AuthenticatedUser, id: string) {
    const existing = await this.prisma.newsPost.findUnique({ where: { id } });
    const scope = adminScope(actor);
    if (!existing || (!scope.all && !sameArea(existing, scope.area))) throw new NotFoundException('Update not found.');
    return existing;
  }

  async feed(query: { limit?: number; cursor?: string }, user?: AuthenticatedUser) {
    const take = query.limit ?? NewsService.DEFAULT_PAGE;
    const rows = await this.prisma.newsPost.findMany({
      where: { isPublished: true, ...(await this.visibleTo(user)) },
      orderBy: FEED_ORDER,
      take: take + 1,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
      select: PUBLIC_FIELDS,
    });
    const items = rows.slice(0, take);
    return { items, nextCursor: rows.length > take ? items[items.length - 1].id : null };
  }

  async getPublished(id: string, user?: AuthenticatedUser) {
    const post = await this.prisma.newsPost.findFirst({ where: { id, isPublished: true, ...(await this.visibleTo(user)) }, select: PUBLIC_FIELDS });
    if (!post) throw new NotFoundException('This update is no longer available.');
    return post;
  }

  /** Admin list: drafts included, newest edits first. */
  listAll(actor: AuthenticatedUser) {
    return this.prisma.newsPost.findMany({ where: scopedAreaWhere(adminScope(actor)), orderBy: [{ pinned: 'desc' }, { updatedAt: 'desc' }], include: { author: { select: { id: true, displayName: true } } } });
  }

  async create(actor: AuthenticatedUser, input: NewsInput) {
    const actorId = actor.id;
    const area = (await this.postArea(actor, input))!;
    const isPublished = input.isPublished ?? true;
    const pinned = input.pinned ?? false;
    if (pinned && isPublished) await this.assertPinSlot(area);
    const post = await this.prisma.newsPost.create({ data: {
      title: input.title.trim(), body: input.body.trim(),
      imageUrl: this.managedImageUrl(input.imageUrl), linkUrl: this.link(input.linkUrl),
      pinned, isPublished, publishedAt: isPublished ? new Date() : null, authorId: actorId, ...area,
    } });
    await this.audit(actorId, 'NEWS_CREATED', post.id, { isPublished, pinned });
    return post;
  }

  async update(actor: AuthenticatedUser, id: string, input: NewsInput) {
    const actorId = actor.id;
    const existing = await this.scopedPost(actor, id);
    const imageUrl = input.imageUrl === undefined ? undefined : this.managedImageUrl(input.imageUrl);
    const area = await this.postArea(actor, input, true);
    const flags = await this.resolveFlags({ ...existing, ...(area ?? {}) }, input);
    const post = await this.prisma.newsPost.update({ where: { id }, data: {
      title: input.title.trim(), body: input.body.trim(), linkUrl: this.link(input.linkUrl),
      ...(imageUrl !== undefined ? { imageUrl } : {}),
      ...flags,
      ...(area ?? {}),
    } });
    await this.audit(actorId, 'NEWS_UPDATED', id);
    if (imageUrl !== undefined && existing.imageUrl && existing.imageUrl !== imageUrl) void this.storage.deleteByUrl(existing.imageUrl);
    return post;
  }

  async setFlags(actor: AuthenticatedUser, id: string, input: { pinned?: boolean; isPublished?: boolean }) {
    const actorId = actor.id;
    const existing = await this.scopedPost(actor, id);
    const flags = await this.resolveFlags(existing, input);
    const post = await this.prisma.newsPost.update({ where: { id }, data: flags });
    if (input.isPublished !== undefined && input.isPublished !== existing.isPublished) await this.audit(actorId, input.isPublished ? 'NEWS_PUBLISHED' : 'NEWS_UNPUBLISHED', id);
    if (input.pinned !== undefined && input.pinned !== existing.pinned) await this.audit(actorId, input.pinned ? 'NEWS_PINNED' : 'NEWS_UNPINNED', id);
    return post;
  }

  async remove(actor: AuthenticatedUser, id: string) {
    const actorId = actor.id;
    const existing = await this.scopedPost(actor, id);
    await this.prisma.newsPost.delete({ where: { id } });
    await this.audit(actorId, 'NEWS_DELETED', id, { title: existing.title });
    void this.storage.deleteByUrl(existing.imageUrl);
    return { success: true };
  }

  /**
   * Publishing for the first time stamps `publishedAt` (the feed order and the "new" dot use it). Unpublishing and
   * publishing again keeps the original date, so fixing a typo does not push an old post back to the top.
   */
  private async resolveFlags(existing: { id: string; pinned: boolean; isPublished: boolean; publishedAt: Date | null; state: string | null; lga: string | null }, input: { pinned?: boolean; isPublished?: boolean }) {
    const isPublished = input.isPublished ?? existing.isPublished;
    const pinned = input.pinned ?? existing.pinned;
    if (pinned && isPublished && !(existing.pinned && existing.isPublished)) await this.assertPinSlot(existing, existing.id);
    return { isPublished, pinned, ...(isPublished && !existing.publishedAt ? { publishedAt: new Date() } : {}) };
  }

  /** Pin slots are counted per audience: every-LGA posts together, and each LGA's posts together. */
  private async assertPinSlot(area: { state: string | null; lga: string | null } | Area, exceptId?: string) {
    const pinned = await this.prisma.newsPost.count({ where: { pinned: true, isPublished: true, state: area.state, lga: area.lga, ...(exceptId ? { id: { not: exceptId } } : {}) } });
    if (pinned >= NewsService.MAX_PINNED) throw new BadRequestException(`Up to ${NewsService.MAX_PINNED} updates can be pinned. Unpin one first.`);
  }

  /** Accepts only images uploaded through Mentorship+ (Admin > upload); null for "no image". */
  private managedImageUrl(value: string | null | undefined): string | null {
    const url = typeof value === 'string' ? value.trim() : '';
    if (!url) return null;
    if (!this.storage.isManagedUrl(url, CONTENT_IMAGE_FOLDER)) throw new BadRequestException('The image must be uploaded through Mentorship+ before it can be attached.');
    return url;
  }

  private link(value: string | null | undefined): string | null {
    const url = typeof value === 'string' ? value.trim() : '';
    return url || null;
  }

  private async audit(actorId: string, action: string, entityId: string, metadata: Prisma.InputJsonObject = {}) {
    await this.prisma.auditLog.create({ data: { actorId, action, entityType: 'NewsPost', entityId, metadata } });
  }
}
