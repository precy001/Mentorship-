import { BadRequestException } from '@nestjs/common';
import { newReferralCode, normalizeReferralCode, REFERRAL_CODE_PATTERN } from '../src/referrals/referral-code';
import { ReferralsService } from '../src/referrals/referrals.service';
import { renderReferralPage } from '../src/referrals/referrals.controller';
import { AuthService } from '../src/auth/auth.service';

type U = { id: string; referralCode: string | null; status?: string; referredById?: string | null; emailVerifiedAt?: Date | null };

function fakePrisma(users: U[]) {
  return {
    user: {
      findUnique: async ({ where }: { where: { id?: string; referralCode?: string } }) => {
        const user = users.find((u) => (where.id ? u.id === where.id : u.referralCode === where.referralCode));
        return user ? { ...user, status: user.status ?? 'ACTIVE' } : null;
      },
      updateMany: async ({ where, data }: { where: { id: string; referralCode: null }; data: { referralCode: string } }) => {
        const user = users.find((u) => u.id === where.id && u.referralCode === null);
        if (!user) return { count: 0 };
        user.referralCode = data.referralCode;
        return { count: 1 };
      },
      count: async ({ where }: { where: { referredById: string; emailVerifiedAt: null | { not: null } } }) =>
        users.filter((u) => u.referredById === where.referredById && (where.emailVerifiedAt === null ? !u.emailVerifiedAt : !!u.emailVerifiedAt)).length,
    },
  };
}

describe('referral codes', () => {
  it('are 8 easy-to-read characters', () => {
    for (let i = 0; i < 200; i += 1) expect(newReferralCode()).toMatch(REFERRAL_CODE_PATTERN);
    expect('ABCD1234').not.toMatch(REFERRAL_CODE_PATTERN); // 1 is left out
  });

  it('typing is forgiving about case, spaces and dashes', () => {
    expect(normalizeReferralCode(' abcd-efgh ')).toBe('ABCDEFGH');
    expect(normalizeReferralCode(undefined)).toBe('');
  });
});

describe('ReferralsService', () => {
  it('creates a code the first time and keeps it after that', async () => {
    const users: U[] = [{ id: 'u1', referralCode: null }, { id: 'f1', referralCode: null, referredById: 'u1', emailVerifiedAt: new Date() }, { id: 'f2', referralCode: null, referredById: 'u1', emailVerifiedAt: null }];
    const service = new ReferralsService(fakePrisma(users) as never);
    const first = await service.mine('u1');
    expect(first.code).toMatch(REFERRAL_CODE_PATTERN);
    expect(first).toEqual({ code: first.code, linkPath: `/r/${first.code}`, joined: 1, pending: 1 });
    expect((await service.mine('u1')).code).toBe(first.code);
  });

  it('finds the referrer for a typed code, and refuses unknown or closed accounts', async () => {
    const service = new ReferralsService(fakePrisma([{ id: 'u1', referralCode: 'ABCDEFGH' }, { id: 'u2', referralCode: 'HGFEDCBA', status: 'DEACTIVATED' }]) as never);
    await expect(service.referrerFor('abcd-efgh')).resolves.toBe('u1');
    await expect(service.referrerFor('')).resolves.toBeNull();
    await expect(service.referrerFor(undefined)).resolves.toBeNull();
    await expect(service.referrerFor('ZZZZZZZZ')).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.referrerFor('short')).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.referrerFor('HGFEDCBA')).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('referral link page', () => {
  it('shows the code and opens sign-up in the app with it filled in', () => {
    const html = renderReferralPage('ABCDEFGH', 'https://play.google.com/store/apps/details?id=x');
    expect(html).toContain('ABCDEFGH');
    expect(html).toContain('guidanceplus://register-lga?ref=ABCDEFGH');
    expect(html).toContain('https://play.google.com/store/apps/details?id=x');
  });

  it('only links to an https download address', () => {
    expect(renderReferralPage('ABCDEFGH', 'javascript:alert(1)')).not.toContain('javascript:');
    expect(renderReferralPage('ABCDEFGH', null)).not.toContain('Get the Mentorship+ app');
  });

  it('explains an invalid link', () => {
    expect(renderReferralPage(null, null)).toContain("This referral link isn't valid");
  });
});

describe('sign-up with a referral code', () => {
  const dto = { email: 'friend@example.com', password: 'Password123', displayName: 'Ada', categoryId: 'c1', subcategoryId: 's1', phoneNumber: '+2348012345678', dateOfBirth: '2000-01-01', stateOfResidence: 'Lagos', lga: 'Ikorodu', lcda: 'Ijede LCDA' };
  function build(referrerFor: (code?: string) => Promise<string | null>) {
    const created: { data: Record<string, any> }[] = [];
    const prisma = {
      user: { findUnique: async () => null, create: async (args: { data: Record<string, any> }) => { created.push(args); return { id: 'n1', email: dto.email }; } },
      membershipCategory: { findFirst: async () => ({ id: 'c1' }) },
      membershipSubcategory: { findFirst: async () => ({ id: 's1' }) },
    };
    const serviceAreas = { resolveActiveArea: async () => ({ id: 'a1', state: 'Lagos', lga: 'Ikorodu', lcda: 'Ijede LCDA' }) };
    const service = new AuthService(prisma as never, {} as never, { get: () => undefined, getOrThrow: () => 'x' } as never, {} as never, serviceAreas as never, { referrerFor } as never);
    (service as any).createAndSendToken = async () => undefined;
    (service as any).writeAudit = async () => undefined;
    return { service, created };
  }

  it('records who invited them', async () => {
    const { service, created } = build(async (code) => (code === 'ABCDEFGH' ? 'u1' : null));
    await service.register({ ...dto, referralCode: 'ABCDEFGH' } as never);
    expect(created[0].data.referredById).toBe('u1');
  });

  it('works the same without a code', async () => {
    const { service, created } = build(async () => null);
    await service.register(dto as never);
    expect(created[0].data.referredById).toBeUndefined();
  });

  it('does not create the account when the code is wrong', async () => {
    const { service, created } = build(async () => { throw new BadRequestException('That referral code wasn’t found.'); });
    await expect(service.register({ ...dto, referralCode: 'ZZZZZZZZ' } as never)).rejects.toBeInstanceOf(BadRequestException);
    expect(created.length).toBe(0);
  });
});
