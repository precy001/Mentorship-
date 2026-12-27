import { ForbiddenException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { AuthenticatedUser } from '../auth/decorators/current-user.decorator';

/** An LGA, named the way ServiceArea names it (state + LGA). */
export type Area = { state: string; lga: string };

/**
 * What an administrator may see and change. The Super Admin (Dabyles) sees every LGA; an Admin sees only the LGA
 * the Super Admin assigned them. An Admin without an LGA can do nothing until one is assigned.
 */
export type AdminScope = { all: true; area: null } | { all: false; area: Area };

export const NO_LGA_MESSAGE = 'Your administrator account hasn’t been assigned an LGA yet. Ask the Super Admin (Dabyles) to assign one.';

export function adminScope(user: AuthenticatedUser): AdminScope {
  if (user.role === 'SUPER_ADMIN') return { all: true, area: null };
  if (user.role === 'ADMIN' && user.adminState && user.adminLga) return { all: false, area: { state: user.adminState, lga: user.adminLga } };
  throw new ForbiddenException(NO_LGA_MESSAGE);
}

export const sameArea = (row: { state?: string | null; lga?: string | null } | null | undefined, area: Area) =>
  !!row && row.state === area.state && row.lga === area.lga;

/** Rows with their own state/lga columns (mentors, content, invitations) that this administrator may manage. */
export function scopedAreaWhere(scope: AdminScope): { state?: string; lga?: string } {
  return scope.all ? {} : { state: scope.area.state, lga: scope.area.lga };
}

/** Members whose sign-up area is this LGA (their state and the LGA saved with their profile). */
export function memberInArea(area: Area): Prisma.UserWhereInput {
  return { profile: { is: { stateOfResidence: area.state, profileData: { path: ['lga'], equals: area.lga } } } };
}

/** Members this administrator may see: all of them for the Super Admin, the LGA's for an Admin. */
export function scopedMemberWhere(scope: AdminScope): Prisma.UserWhereInput {
  return scope.all ? {} : memberInArea(scope.area);
}

/** Content a person may see: content for every LGA plus their own LGA's. `null` area = every-LGA content only. */
export function visibleContentWhere(area: Area | null): { OR: ({ lga: null } | { state: string; lga: string })[] } {
  return { OR: [{ lga: null }, ...(area ? [{ state: area.state, lga: area.lga }] : [])] };
}

type AreaReader = {
  userProfile: { findUnique(args: { where: { userId: string }; select: { stateOfResidence: true; profileData: true } }): Promise<{ stateOfResidence: string | null; profileData: Prisma.JsonValue } | null> };
};

/** A member's sign-up LGA, or null when their profile has none (accounts from before LGAs were recorded). */
export async function memberArea(prisma: AreaReader, userId: string): Promise<Area | null> {
  const profile = await prisma.userProfile.findUnique({ where: { userId }, select: { stateOfResidence: true, profileData: true } });
  const data = profile?.profileData;
  const lga = data && typeof data === 'object' && !Array.isArray(data) && typeof (data as Record<string, unknown>).lga === 'string' ? ((data as Record<string, unknown>).lga as string) : null;
  return profile?.stateOfResidence && lga ? { state: profile.stateOfResidence, lga } : null;
}

/** Text for the people this concerns: "Ikorodu LGA, Lagos". */
export const areaLabel = (area: Area) => `${area.lga} LGA, ${area.state}`;
