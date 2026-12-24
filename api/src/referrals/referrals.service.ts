import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { newReferralCode, normalizeReferralCode, REFERRAL_CODE_PATTERN } from './referral-code';

const isUniqueViolation = (error: unknown) => typeof error === 'object' && error !== null && (error as { code?: string }).code === 'P2002';

/**
 * Refer a friend. Everyone gets a personal code the first time they open Refer a friend; a friend who types it
 * (or arrives through the code's link) at sign-up is recorded as referred by them.
 */
@Injectable()
export class ReferralsService {
  constructor(private readonly prisma: PrismaService) {}

  /** The person's code (created on first use), its web link and how many friends have joined with it. */
  async mine(userId: string) {
    const code = await this.ensureCode(userId);
    const [joined, pending] = await Promise.all([
      this.prisma.user.count({ where: { referredById: userId, emailVerifiedAt: { not: null } } }),
      this.prisma.user.count({ where: { referredById: userId, emailVerifiedAt: null } }),
    ]);
    return { code, linkPath: `/r/${code}`, joined, pending };
  }

  private async ensureCode(userId: string): Promise<string> {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { referralCode: true } });
    if (!user) throw new NotFoundException('Account not found.');
    if (user.referralCode) return user.referralCode;
    // A clash between random 8-character codes is very unlikely; try again a few times if one happens.
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const code = newReferralCode();
      try {
        const updated = await this.prisma.user.updateMany({ where: { id: userId, referralCode: null }, data: { referralCode: code } });
        if (updated.count) return code;
        // Another request set it first: use that one.
        const current = await this.prisma.user.findUnique({ where: { id: userId }, select: { referralCode: true } });
        if (current?.referralCode) return current.referralCode;
      } catch (error) {
        if (!isUniqueViolation(error)) throw error;
      }
    }
    throw new BadRequestException('A referral code could not be created right now. Please try again.');
  }

  /**
   * Sign-up: the referrer for a code someone typed. Empty → null. A code that doesn't exist is refused with a
   * message the person can act on, rather than silently dropped.
   */
  async referrerFor(rawCode: string | undefined | null): Promise<string | null> {
    const code = normalizeReferralCode(rawCode);
    if (!code) return null;
    const referrer = REFERRAL_CODE_PATTERN.test(code)
      ? await this.prisma.user.findUnique({ where: { referralCode: code }, select: { id: true, status: true } })
      : null;
    if (!referrer || referrer.status === 'DEACTIVATED') throw new BadRequestException('That referral code wasn’t found. Check it with the person who invited you, or leave it empty.');
    return referrer.id;
  }

  /** Whether a code belongs to someone, for the public link page (which shows nothing else about them). */
  async exists(rawCode: string): Promise<boolean> {
    const code = normalizeReferralCode(rawCode);
    if (!REFERRAL_CODE_PATTERN.test(code)) return false;
    return !!(await this.prisma.user.findUnique({ where: { referralCode: code }, select: { id: true } }));
  }
}
