import { createHash } from 'node:crypto';
import { AuthService } from '../src/auth/auth.service';
import { renderVerifyPage } from '../src/auth/verify-email-page.controller';

const hash = (token: string) => createHash('sha256').update(token).digest('hex');
const GOOD = 'a'.repeat(43);

function build(options: { token?: Record<string, unknown> | null; verifiedAt?: Date | null; env?: Record<string, string> } = {}) {
  const sent: { to: string; url: string }[] = [];
  const updates: unknown[] = [];
  const prisma: any = {
    authToken: {
      findUnique: jest.fn(async ({ where }: any) => (options.token === null ? null : where.tokenHash === hash(GOOD) ? { id: 't1', type: 'EMAIL_VERIFICATION', consumedAt: null, expiresAt: new Date(Date.now() + 3600_000), userId: 'u1', ...options.token } : null)),
      update: jest.fn(async (args: unknown) => { updates.push(args); return {}; }),
      updateMany: jest.fn(async () => ({ count: 0 })),
      create: jest.fn(async () => ({})),
    },
    user: {
      findUnique: jest.fn(async () => ({ emailVerifiedAt: options.verifiedAt ?? null, displayName: 'Ada', referredById: null })),
      update: jest.fn(async (args: unknown) => { updates.push(args); return {}; }),
      updateMany: jest.fn(async (args: unknown) => { updates.push(args); return { count: 1 }; }),
    },
    userNotification: { create: jest.fn(async () => ({})) },
    auditLog: { create: jest.fn(async () => ({})) },
  };
  prisma.$transaction = async (work: unknown) => (Array.isArray(work) ? Promise.all(work) : (work as (tx: unknown) => unknown)(prisma));
  const env = options.env ?? {};
  const config = { get: (key: string) => env[key], getOrThrow: () => 'x' };
  const mail = { sendActionEmail: jest.fn(async (to: string, _subject: string, url: string) => { sent.push({ to, url }); }) };
  const service = new AuthService(prisma, {} as never, config as never, mail as never, {} as never, {} as never);
  (service as any).writeAudit = async () => undefined;
  return { service, prisma, sent, updates };
}

describe('verification email page', () => {
  it('confirms the email from the link', async () => {
    const { service, prisma } = build();
    expect(await service.verifyEmailFromLink(GOOD)).toBe('verified');
    expect(prisma.user.update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'u1' }, data: { emailVerifiedAt: expect.any(Date) } }));
    // Only an account still waiting for verification is made active.
    expect(prisma.user.updateMany).toHaveBeenCalledWith({ where: { id: 'u1', status: 'PENDING_VERIFICATION' }, data: { status: 'ACTIVE' } });
  });

  it('verifying never reactivates a suspended or deactivated account', async () => {
    const { service, prisma } = build();
    await service.verifyEmail({ token: GOOD });
    const statusWrites = prisma.user.update.mock.calls.filter(([args]: any[]) => 'status' in (args.data ?? {}));
    expect(statusWrites).toHaveLength(0);
  });

  it('a link opened again (or first by the email app’s scanner) says the email is already verified', async () => {
    const { service } = build({ token: { consumedAt: new Date() }, verifiedAt: new Date() });
    expect(await service.verifyEmailFromLink(GOOD)).toBe('already');
  });

  it('an old link reports expired; a replaced or unknown link reports invalid', async () => {
    expect(await build({ token: { expiresAt: new Date(Date.now() - 1000) } }).service.verifyEmailFromLink(GOOD)).toBe('expired');
    expect(await build({ token: { consumedAt: new Date() } }).service.verifyEmailFromLink(GOOD)).toBe('invalid');
    expect(await build({ token: null }).service.verifyEmailFromLink(GOOD)).toBe('invalid');
    expect(await build({ token: { type: 'PASSWORD_RESET' } }).service.verifyEmailFromLink(GOOD)).toBe('invalid');
  });

  it('the page sends people back to the app to sign in, or tells them how to get a new link', () => {
    const ok = renderVerifyPage('verified');
    expect(ok).toContain('Your email is verified');
    expect(ok).toContain('guidanceplus://auth?mode=signin');
    expect(renderVerifyPage('already')).toContain('already verified');
    expect(renderVerifyPage('expired')).toContain('Resend verification email');
    expect(renderVerifyPage('invalid')).toContain('isn’t valid');
  });
});

describe('the link in the verification email', () => {
  const send = async (env: Record<string, string>) => {
    const { service, sent } = build({ env });
    await (service as any).createAndSendToken('u1', 'ada@example.com', 'EMAIL_VERIFICATION', 3600_000);
    return sent[0].url;
  };

  it('on Render, points at the web page on this API', async () => {
    const url = await send({ RENDER_EXTERNAL_URL: 'https://mentorship-x1fa.onrender.com', AUTH_VERIFICATION_URL: 'guidanceplus://verify' });
    expect(url).toMatch(/^https:\/\/mentorship-x1fa\.onrender\.com\/api\/v1\/verify-email\/[A-Za-z0-9_-]+$/);
  });

  it('PUBLIC_API_URL wins, and an https verification address set on purpose is still respected', async () => {
    expect(await send({ PUBLIC_API_URL: 'https://api.example.com/api/v1/', RENDER_EXTERNAL_URL: 'https://x.onrender.com' })).toMatch(/^https:\/\/api\.example\.com\/api\/v1\/verify-email\//);
    expect(await send({ AUTH_VERIFICATION_URL: 'https://mentorship.example.com/verify', RENDER_EXTERNAL_URL: 'https://x.onrender.com' })).toMatch(/^https:\/\/mentorship\.example\.com\/verify\?token=/);
  });

  it('without a public address (local development) it links to the app as before', async () => {
    expect(await send({})).toMatch(/^guidanceplus:\/\/verify\?token=/);
  });

  it('password reset links point at the reset page on Render (Gmail does not open app links), and at the app locally', async () => {
    let built = build({ env: { RENDER_EXTERNAL_URL: 'https://x.onrender.com' } });
    await (built.service as any).createAndSendToken('u1', 'ada@example.com', 'PASSWORD_RESET', 3600_000);
    expect(built.sent[0].url).toMatch(/^https:\/\/x\.onrender\.com\/api\/v1\/reset-password\/[A-Za-z0-9_-]+$/);
    built = build({ env: {} });
    await (built.service as any).createAndSendToken('u1', 'ada@example.com', 'PASSWORD_RESET', 3600_000);
    expect(built.sent[0].url).toMatch(/^guidanceplus:\/\/reset-password\?token=/);
  });
});
