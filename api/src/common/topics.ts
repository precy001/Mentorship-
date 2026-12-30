import type { Prisma } from '@prisma/client';
import type { Area } from './admin-scope';

/**
 * Mentoring topics are shared by every LGA. The Super Admin can delete one for everyone (`deletedAt`), and an LGA
 * admin can delete one for their own LGA only (a TopicAreaRemoval row). This is the filter for "topics that still
 * exist for people in this LGA". `null` = no LGA to check (the Super Admin, or an account with no LGA on file).
 * Whether a topic is switched on (`isActive`) is a separate choice and is checked where it matters.
 */
export function liveTopicWhere(area: Area | null | 'all'): Prisma.CounsellingTopicWhereInput {
  return {
    deletedAt: null,
    ...(area && area !== 'all' ? { areaRemovals: { none: { state: area.state, lga: area.lga } } } : {}),
  };
}

/** Topics members in this LGA may choose for a new discussion or appointment. */
export function selectableTopicWhere(area: Area | null | 'all'): Prisma.CounsellingTopicWhereInput {
  return { isActive: true, ...liveTopicWhere(area) };
}
