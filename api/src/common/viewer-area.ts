import type { PrismaService } from '../prisma/prisma.service';
import type { AuthenticatedUser } from '../auth/decorators/current-user.decorator';
import { memberArea, sameArea, type Area } from './admin-scope';

/**
 * Whose LGA decides what someone sees in shared feeds (news, resources, scholarships, grants): a member's sign-up
 * LGA, a mentor's LGA, an Admin's LGA. The Super Admin sees everything ('all'). Nobody signed in, or no LGA on
 * file: null, which shows content meant for every LGA only.
 */
export async function viewerArea(prisma: PrismaService, user: AuthenticatedUser | undefined | null): Promise<Area | null | 'all'> {
  if (!user) return null;
  if (user.role === 'SUPER_ADMIN') return 'all';
  if (user.role === 'ADMIN') return user.adminState && user.adminLga ? { state: user.adminState, lga: user.adminLga } : null;
  if (user.role === 'COUNSELLOR') {
    const profile = await prisma.counsellorProfile.findUnique({ where: { userId: user.id }, select: { state: true, lga: true } });
    return profile?.state && profile.lga ? { state: profile.state, lga: profile.lga } : null;
  }
  return memberArea(prisma, user.id);
}

/** Whether an administrator may open a member's discussion or appointment: always for the Super Admin, and for an
 *  Admin only when the member signed up in the Admin's LGA. */
export async function adminCanSeeMember(prisma: PrismaService, user: AuthenticatedUser, memberId: string): Promise<boolean> {
  if (user.role === 'SUPER_ADMIN') return true;
  if (user.role !== 'ADMIN' || !user.adminState || !user.adminLga) return false;
  const area = await memberArea(prisma, memberId);
  return !!area && sameArea(area, { state: user.adminState, lga: user.adminLga });
}
