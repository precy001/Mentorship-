import { BadRequestException, ForbiddenException, HttpStatus } from '@nestjs/common';
import { AuthService, validDateOfBirth } from '../src/auth/auth.service';
import { ResetPasswordPageController, renderResetPage } from '../src/auth/reset-password-page.controller';
import { ApiExceptionFilter } from '../src/common/filters/api-exception.filter';
import { AppointmentsService } from '../src/appointments/appointments.service';
import { DiscussionsService } from '../src/discussions/discussions.service';
import { AdminService } from '../src/admin/admin.service';
import { MailService } from '../src/mail/mail.service';
import { assertPayloadSize } from '../src/activities/activities.controller';
import { publicApiBase } from '../src/common/public-url';

const SUPER = { id: 'super-1', email: 'info@dabyles.com.ng', role: 'SUPER_ADMIN', status: 'ACTIVE' } as never;
const IKORODU_ADMIN = { id: 'admin-ik', email: 'ik@example.com', role: 'ADMIN', status: 'ACTIVE', adminState: 'Lagos', adminLga: 'Ikorodu' } as never;
const NO_LGA_ADMIN = { id: 'admin-x', email: 'x@example.com', role: 'ADMIN', status: 'ACTIVE', adminState: null, adminLga: null } as never;
const TOKEN = 'b'.repeat(43);

/** A stand-in for Express's response that records what the page sent. */
function fakeResponse() {
  const res: any = { statusCode: 0, body: '', headers: {} as Record<string, string> };
  res.setHeader = (key: string, value: string) => { res.headers[key] = value; };
  res.status = (code: number) => { res.statusCode = code; return res; };
  res.type = () => res;
  res.send = (body: string) => { res.body = body; return res; };
  return res;
}

describe('password-reset page (the link in the email)', () => {
  const build = (usable = true, resetFails = false) => {
    const auth = { resetTokenUsable: jest.fn(async () => usable), resetPassword: jest.fn(async () => { if (resetFails) throw new BadRequestException('expired'); return { message: 'ok' }; }) };
    return { controller: new ResetPasswordPageController(auth as never), auth };
  };

  it('shows the form for a usable link, and an explanation for a used or expired one', async () => {
    let res = fakeResponse();
    await build(true).controller.page(TOKEN, res);
    expect(res.statusCode).toBe(200);
    expect(res.body).toContain('<form method="post"');
    expect(res.body).toContain(`guidanceplus://reset-password?token=${TOKEN}`);
    expect(res.headers['Cache-Control']).toBe('no-store');
    res = fakeResponse();
    await build(false).controller.page(TOKEN, res);
    expect(res.statusCode).toBe(400);
    expect(res.body).toContain('This link has expired');
    expect(res.body).not.toContain('<form');
  });

  it('checks the two passwords before changing anything', async () => {
    const { controller, auth } = build();
    let res = fakeResponse();
    await controller.submit(TOKEN, { newPassword: 'short', confirmPassword: 'short' }, res);
    expect(res.body).toContain('Use at least 8 characters.');
    res = fakeResponse();
    await controller.submit(TOKEN, { newPassword: 'Password123', confirmPassword: 'Password124' }, res);
    expect(res.body).toContain('match');
    expect(auth.resetPassword).not.toHaveBeenCalled();
  });

  it('updates the password on the page and then sends people to the app to sign in', async () => {
    const { controller, auth } = build();
    const res = fakeResponse();
    await controller.submit(TOKEN, { newPassword: 'Password123', confirmPassword: 'Password123' }, res);
    expect(auth.resetPassword).toHaveBeenCalledWith({ token: TOKEN, newPassword: 'Password123' });
    expect(res.statusCode).toBe(200);
    expect(res.body).toContain('Your password is updated');
  });

  it('a link that stopped working in the meantime gets the expired page, and nothing typed is echoed back', async () => {
    const { controller } = build(true, true);
    const res = fakeResponse();
    await controller.submit(TOKEN, { newPassword: 'Password123', confirmPassword: 'Password123' }, res);
    expect(res.statusCode).toBe(400);
    expect(res.body).toContain('This link has expired');
    expect(res.body).not.toContain('Password123');
    expect(renderResetPage({ kind: 'form', token: TOKEN, error: '<script>' })).toContain('&lt;script&gt;');
  });
});

describe('sign-up when the email provider is down', () => {
  it('keeps the new account and says how to get the email, instead of failing with a server error', async () => {
    const created: unknown[] = [];
    const prisma = {
      user: { findUnique: async () => null, create: async (args: unknown) => { created.push(args); return { id: 'u1', email: 'ada@example.com' }; } },
      membershipCategory: { findFirst: async () => ({ id: 'c1' }) },
      membershipSubcategory: { findFirst: async () => ({ id: 's1' }) },
    };
    const service = new AuthService(prisma as never, {} as never, { get: () => undefined } as never, {} as never, { resolveActiveArea: async () => ({ state: 'Lagos', lga: 'Ikorodu', lcda: 'Ijede LCDA' }) } as never, { referrerFor: async () => null } as never);
    (service as any).createAndSendToken = async () => { throw new Error('Brevo is down'); };
    (service as any).writeAudit = async () => undefined;
    const result = await service.register({ email: 'ada@example.com', password: 'Password123', displayName: 'Ada', categoryId: 'c1', subcategoryId: 's1', stateOfResidence: 'Lagos', lga: 'Ikorodu', lcda: 'Ijede LCDA', nin: '12345678901' } as never);
    expect(created).toHaveLength(1);
    expect(result.message).toContain('Resend verification email');
  });

  it('a date of birth must be real, in the past and at least 18 years ago (the platform is for adults)', () => {
    const now = new Date('2026-12-27T12:00:00Z');
    expect(() => validDateOfBirth('2030-01-01', now)).toThrow(BadRequestException);
    expect(() => validDateOfBirth('2016-05-01', now)).toThrow(BadRequestException);
    expect(() => validDateOfBirth('2010-05-01', now)).toThrow(/at least 18/);
    expect(() => validDateOfBirth('not a date', now)).toThrow(BadRequestException);
    expect(validDateOfBirth('2005-05-01', now).getUTCFullYear()).toBe(2005);
  });
});

describe('database conflicts reach people as conflicts, not server errors', () => {
  const run = (exception: unknown) => {
    const sent: any = {};
    const response = { status: (code: number) => ({ json: (body: unknown) => { sent.code = code; sent.body = body; } }) };
    const host = { switchToHttp: () => ({ getResponse: () => response, getRequest: () => ({ method: 'POST', path: '/x' }) }) };
    new ApiExceptionFilter().catch(exception, host as never);
    return sent;
  };
  it('a unique rule broken at the same moment is 409, a record removed a moment ago is 404', () => {
    expect(run({ code: 'P2002' }).code).toBe(HttpStatus.CONFLICT);
    expect(run({ code: 'P2025' }).code).toBe(HttpStatus.NOT_FOUND);
    expect(run(new Error('boom')).code).toBe(HttpStatus.INTERNAL_SERVER_ERROR);
  });
});

describe('administrators only see their own LGA in the shared lists', () => {
  const prisma: any = {
    appointment: { findMany: jest.fn(async () => []) },
    discussion: { findMany: jest.fn(async () => []) },
  };

  it('appointments: an LGA admin gets their LGA, the Super Admin every LGA, an admin without an LGA nothing', async () => {
    const service = new AppointmentsService(prisma);
    await service.list(IKORODU_ADMIN);
    expect(prisma.appointment.findMany.mock.calls[0][0].where).toEqual({ member: { profile: { is: { stateOfResidence: 'Lagos', profileData: { path: ['lga'], equals: 'Ikorodu' } } } } });
    await service.list(SUPER);
    expect(prisma.appointment.findMany.mock.calls[1][0].where).toEqual({ member: {} });
    await expect(service.list(NO_LGA_ADMIN)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('discussions: the same rule', async () => {
    const service = new DiscussionsService(prisma);
    await service.list(IKORODU_ADMIN);
    expect(prisma.discussion.findMany.mock.calls[0][0].where).toEqual({ creator: { profile: { is: { stateOfResidence: 'Lagos', profileData: { path: ['lga'], equals: 'Ikorodu' } } } } });
    await expect(service.list(NO_LGA_ADMIN)).rejects.toBeInstanceOf(ForbiddenException);
  });
});

describe('a member replying to "Waiting for member"', () => {
  it('moves the discussion back to In progress', async () => {
    const updates: any[] = [];
    const tx: any = {
      discussionMessage: { create: jest.fn(async () => ({ id: 'msg', discussionId: 'd1' })) },
      discussion: { update: jest.fn(async (args: unknown) => { updates.push(args); return {}; }) },
      userNotification: { create: jest.fn(async () => ({})) },
      auditLog: { create: jest.fn(async () => ({})) },
    };
    const prisma: any = { $transaction: async (work: (t: unknown) => unknown) => work(tx) };
    const service = new DiscussionsService(prisma);
    const member = { id: 'm1', role: 'MEMBER' } as never;
    await (service as any).saveMessage(member, { id: 'd1', title: 'T', status: 'WAITING_FOR_MEMBER', creatorId: 'm1', assignments: [{ counsellor: { userId: 'c1' } }] }, 'Here is my answer');
    expect(updates[0]).toEqual({ where: { id: 'd1' }, data: { status: 'IN_PROGRESS' } });
  });
});

describe('links in emails', () => {
  it('the mentor invitation email links to the https invitation page on Render', async () => {
    const sent: string[] = [];
    const prisma: any = {
      user: { findUnique: async () => null },
      counsellingTopic: { findMany: async () => [{ id: 't1' }] },
      counsellorInvitation: { updateMany: async () => ({ count: 0 }), create: async () => ({ id: 'inv' }) },
      auditLog: { create: async () => ({}) },
    };
    const config = { get: (key: string) => ({ RENDER_EXTERNAL_URL: 'https://mentorship-x1fa.onrender.com' } as Record<string, string>)[key] };
    const mail = { sendActionEmail: async (_to: string, _subject: string, url: string) => { sent.push(url); } };
    const service = new AdminService(prisma, mail as never, config as never, {} as never, {} as never);
    await service.inviteCounsellor(IKORODU_ADMIN, 'new.mentor@example.com', ['t1']);
    expect(sent[0]).toMatch(/^https:\/\/mentorship-x1fa\.onrender\.com\/api\/v1\/invite\/[A-Za-z0-9_-]+$/);
  });

  it('there is a public address only when it is https', () => {
    expect(publicApiBase({ get: () => undefined } as never)).toBeNull();
    expect(publicApiBase({ get: (k: string) => (k === 'PUBLIC_API_URL' ? 'http://insecure.example.com' : undefined) } as never)).toBeNull();
  });

  it('the email provider gets a time limit', async () => {
    const original = global.fetch;
    let signal: unknown;
    global.fetch = jest.fn(async (_url: unknown, init: any) => { signal = init.signal; return { ok: true, text: async () => '{}' }; }) as never;
    try {
      const mail = new MailService({ get: (k: string) => ({ BREVO_API_KEY: 'k', EMAIL_FROM: 'Mentorship+ <hello@example.com>' } as Record<string, string>)[k] } as never);
      await mail.sendActionEmail('ada@example.com', 'Subject', 'https://x', 'verify');
      expect(signal).toBeInstanceOf(AbortSignal);
    } finally {
      global.fetch = original;
    }
  });
});

describe('activity entries', () => {
  it('a normal check-in is accepted and a huge one is refused', () => {
    expect(() => assertPayloadSize({ mood: 'Good', note: 'Fine today' })).not.toThrow();
    expect(() => assertPayloadSize({ note: 'x'.repeat(25_000) })).toThrow(BadRequestException);
  });
});
