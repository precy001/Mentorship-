import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { adminScope, memberArea, memberInArea, visibleContentWhere } from '../src/common/admin-scope';
import { AdminService } from '../src/admin/admin.service';
import { ReportsService } from '../src/reports/reports.service';
import { ContentController } from '../src/content/content.controller';
import { assignWaitingDiscussions, mentorsForMember } from '../src/discussions/assignment.util';

const SUPER = { id: 'super-1', email: 'info@dabyles.com.ng', role: 'SUPER_ADMIN', status: 'ACTIVE' } as never;
const IKORODU_ADMIN = { id: 'admin-ik', email: 'ik@example.com', role: 'ADMIN', status: 'ACTIVE', adminState: 'Lagos', adminLga: 'Ikorodu' } as never;
const NO_LGA_ADMIN = { id: 'admin-x', email: 'x@example.com', role: 'ADMIN', status: 'ACTIVE', adminState: null, adminLga: null } as never;
const IKORODU = { state: 'Lagos', lga: 'Ikorodu' };

/** A Prisma stand-in that records every call; individual tests set return values. */
function fakePrisma() {
  const calls: Record<string, any[]> = {};
  const fn = (name: string, value: any = null) => jest.fn(async (args?: any) => { (calls[name] ??= []).push(args); return typeof value === 'function' ? value(args) : value; });
  const prisma: any = {
    user: { findUnique: fn('user.findUnique'), findMany: fn('user.findMany', []), update: fn('user.update', (a: any) => ({ id: a.where.id, ...a.data })), count: fn('user.count', 0) },
    counsellorProfile: { findUnique: fn('counsellorProfile.findUnique'), upsert: fn('counsellorProfile.upsert', {}), update: fn('counsellorProfile.update', {}), count: fn('counsellorProfile.count', 0) },
    resource: { create: fn('resource.create', (a: any) => ({ id: 'r1', ...a.data })), findUnique: fn('resource.findUnique'), findMany: fn('resource.findMany', []), update: fn('resource.update', (a: any) => ({ id: 'r1', ...a.data })), count: fn('resource.count', 0) },
    scholarship: { findMany: fn('scholarship.findMany', []), count: fn('scholarship.count', 0) },
    grant: { findMany: fn('grant.findMany', []), count: fn('grant.count', 0) },
    counsellorInvitation: { updateMany: fn('counsellorInvitation.updateMany', { count: 0 }), create: fn('counsellorInvitation.create', (a: any) => ({ id: 'inv', ...a.data })), count: fn('counsellorInvitation.count', 0), findMany: fn('counsellorInvitation.findMany', []) },
    counsellingTopic: { findMany: fn('counsellingTopic.findMany', [{ id: 't1' }]), count: fn('counsellingTopic.count', 3) },
    discussion: { count: fn('discussion.count', 0), findMany: fn('discussion.findMany', []) },
    appointment: { count: fn('appointment.count', 0), findMany: fn('appointment.findMany', []) },
    counsellorRating: { count: fn('counsellorRating.count', 0) },
    auditLog: { create: fn('auditLog.create', {}), findMany: fn('auditLog.findMany', []) },
    userNotification: { create: fn('userNotification.create', {}) },
    discussionAssignment: { updateMany: fn('discussionAssignment.updateMany', { count: 0 }), findMany: fn('discussionAssignment.findMany', []) },
  };
  prisma.$transaction = async (work: (tx: unknown) => Promise<unknown>) => work(prisma);
  return { prisma, calls };
}

function buildAdmin() {
  const { prisma, calls } = fakePrisma();
  const serviceAreas = {
    lgaExists: jest.fn(async (state: string, lga: string) => ['Ikorodu', 'Ikeja'].includes(lga) && state === 'Lagos'),
    create: jest.fn(async (input: any) => ({ id: 'a1', ...input })),
    update: jest.fn(async (id: string, input: any) => ({ id, ...input })),
    findById: jest.fn(async (id: string) => ({ a1: { id: 'a1', state: 'Lagos', lga: 'Ikorodu', lcda: 'Ijede LCDA' }, a2: { id: 'a2', state: 'Lagos', lga: 'Ikeja', lcda: 'Ojodu LCDA' } } as any)[id] ?? null),
    listAll: jest.fn(async (area?: unknown) => [{ area }]),
  };
  const mail = { sendActionEmail: jest.fn(async () => undefined) };
  const config = { get: () => undefined };
  const storage = { isManagedUrl: () => true, deleteByUrl: async () => undefined };
  const service = new AdminService(prisma, mail as never, config as never, storage as never, serviceAreas as never);
  return { service, prisma, calls, serviceAreas };
}

describe('who an administrator is', () => {
  it('the Super Admin manages every LGA; an Admin only the LGA assigned to them', () => {
    expect(adminScope(SUPER)).toEqual({ all: true, area: null });
    expect(adminScope(IKORODU_ADMIN)).toEqual({ all: false, area: IKORODU });
  });

  it('an Admin without an LGA can do nothing until the Super Admin assigns one', async () => {
    expect(() => adminScope(NO_LGA_ADMIN)).toThrow(ForbiddenException);
    const { service } = buildAdmin();
    await expect(service.dashboard(NO_LGA_ADMIN)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.listUsers(NO_LGA_ADMIN)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('reads a member’s sign-up LGA from their profile', async () => {
    const prisma = { userProfile: { findUnique: async () => ({ stateOfResidence: 'Lagos', profileData: { lga: 'Ikorodu', lcda: 'Ijede LCDA' } }) } };
    expect(await memberArea(prisma as never, 'm1')).toEqual(IKORODU);
    const none = { userProfile: { findUnique: async () => ({ stateOfResidence: null, profileData: {} }) } };
    expect(await memberArea(none as never, 'm1')).toBeNull();
  });
});

describe('accounts', () => {
  it('an LGA admin never gets members, the Super Admin, or anyone from another LGA', async () => {
    const { service, calls } = buildAdmin();
    await service.listUsers(IKORODU_ADMIN, 'ada');
    const where = calls['user.findMany'][0].where;
    expect(JSON.stringify(where)).not.toContain('MEMBER');
    expect(JSON.stringify(where)).not.toContain('SUPER_ADMIN');
    expect(where.AND[1]).toEqual({ OR: [
      { role: 'COUNSELLOR', counsellorProfile: { is: IKORODU } },
      { role: 'ADMIN', adminState: 'Lagos', adminLga: 'Ikorodu' },
    ] });
    expect(await service.listUsers(IKORODU_ADMIN, '', 'MEMBER')).toEqual([]);
  });

  it('the Super Admin sees everyone and can filter by role', async () => {
    const { service, calls } = buildAdmin();
    await service.listUsers(SUPER, '', 'ADMIN');
    expect(calls['user.findMany'][0].where.AND[1]).toEqual({ role: 'ADMIN' });
  });

  it('the Super Admin appoints an Admin to one LGA, and must choose it', async () => {
    const { service, prisma, calls } = buildAdmin();
    prisma.user.findUnique.mockResolvedValue({ id: 'u1', role: 'MEMBER', counsellorProfile: null, adminState: null, adminLga: null });
    await expect(service.setRole(SUPER, 'u1', 'ADMIN' as never)).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.setRole(SUPER, 'u1', 'ADMIN' as never, { state: 'Lagos', lga: 'Nowhere' })).rejects.toBeInstanceOf(BadRequestException);
    await service.setRole(SUPER, 'u1', 'ADMIN' as never, IKORODU);
    expect(calls['user.update'][0].data).toEqual({ role: 'ADMIN', adminState: 'Lagos', adminLga: 'Ikorodu' });
  });

  it('revoking an Admin clears their LGA', async () => {
    const { service, prisma, calls } = buildAdmin();
    prisma.user.findUnique.mockResolvedValue({ id: 'u1', role: 'ADMIN', counsellorProfile: null, adminState: 'Lagos', adminLga: 'Ikorodu' });
    await service.setRole(SUPER, 'u1', 'MEMBER' as never);
    expect(calls['user.update'][0].data).toEqual({ role: 'MEMBER', adminState: null, adminLga: null });
  });

  it('an LGA admin can remove mentor access only from their own mentors, and cannot appoint anyone', async () => {
    const { service, prisma } = buildAdmin();
    prisma.user.findUnique.mockResolvedValueOnce({ id: 'm1', role: 'COUNSELLOR', counsellorProfile: { id: 'cp1', state: 'Lagos', lga: 'Ikorodu' } });
    await expect(service.setRole(IKORODU_ADMIN, 'm1', 'MEMBER' as never)).resolves.toBeDefined();
    prisma.user.findUnique.mockResolvedValueOnce({ id: 'm2', role: 'COUNSELLOR', counsellorProfile: { id: 'cp2', state: 'Lagos', lga: 'Ikeja' } });
    await expect(service.setRole(IKORODU_ADMIN, 'm2', 'MEMBER' as never)).rejects.toBeInstanceOf(NotFoundException);
    prisma.user.findUnique.mockResolvedValueOnce({ id: 'u3', role: 'MEMBER', counsellorProfile: null });
    await expect(service.setRole(IKORODU_ADMIN, 'u3', 'ADMIN' as never, IKORODU)).rejects.toBeInstanceOf(NotFoundException);
    prisma.user.findUnique.mockResolvedValueOnce({ id: 'm1', role: 'COUNSELLOR', counsellorProfile: { id: 'cp1', state: 'Lagos', lga: 'Ikorodu' } });
    await expect(service.setRole(IKORODU_ADMIN, 'm1', 'ADMIN' as never, IKORODU)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('an LGA admin can suspend only their own mentors', async () => {
    const { service, prisma } = buildAdmin();
    prisma.user.findUnique.mockResolvedValueOnce({ id: 'u1', role: 'MEMBER', status: 'ACTIVE', emailVerifiedAt: new Date(), counsellorProfile: null });
    await expect(service.setAccountStatus(IKORODU_ADMIN, 'u1', 'SUSPENDED' as never)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('LGA admin counts cover their LGA only', async () => {
    const { service, prisma, calls } = buildAdmin();
    prisma.user.count.mockImplementation(async (args: any) => (args.where.role === 'MEMBER' ? 40 : args.where.role === 'COUNSELLOR' ? 3 : 2));
    const stats = await service.dashboard(IKORODU_ADMIN);
    expect(stats).toMatchObject({ members: 40, counsellors: 3, admins: 2, users: 45, area: IKORODU });
    expect(prisma.user.count.mock.calls.every((call: any[]) => call[0]?.where)).toBe(true); // never an unfiltered count of every account
    expect(calls['resource.count'][0].where).toEqual({ isActive: true, ...IKORODU });
  });
});

describe('content belongs to an LGA', () => {
  const input = { title: 'CV clinic', category: 'Career', description: 'Bring your CV.' };

  it('an LGA admin’s content is always for their own LGA', async () => {
    const { service, calls } = buildAdmin();
    await service.createResource(IKORODU_ADMIN, { ...input, state: 'Lagos', lga: 'Ikeja' });
    expect(calls['resource.create'][0].data).toMatchObject(IKORODU);
  });

  it('the Super Admin posts for every LGA, or for one LGA they choose', async () => {
    const { service, calls } = buildAdmin();
    await service.createResource(SUPER, input);
    expect(calls['resource.create'][0].data).toMatchObject({ state: null, lga: null });
    await service.createResource(SUPER, { ...input, state: 'Lagos', lga: 'Ikeja' });
    expect(calls['resource.create'][1].data).toMatchObject({ state: 'Lagos', lga: 'Ikeja' });
    await expect(service.createResource(SUPER, { ...input, state: 'Lagos', lga: 'Nowhere' })).rejects.toBeInstanceOf(BadRequestException);
  });

  it('an LGA admin can’t see or change another LGA’s content, or content for every LGA', async () => {
    const { service, prisma, calls } = buildAdmin();
    await service.listResources(IKORODU_ADMIN);
    expect(calls['resource.findMany'][0].where).toEqual(IKORODU);
    prisma.resource.findUnique.mockResolvedValueOnce({ id: 'r9', imageUrl: null, state: 'Lagos', lga: 'Ikeja' });
    await expect(service.updateResource(IKORODU_ADMIN, 'r9', input)).rejects.toBeInstanceOf(NotFoundException);
    prisma.resource.findUnique.mockResolvedValueOnce({ id: 'r8', imageUrl: null, state: null, lga: null });
    await expect(service.deleteResource(IKORODU_ADMIN, 'r8')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('members see content for every LGA plus their own; signed-out visitors see only content for every LGA', async () => {
    expect(visibleContentWhere(IKORODU)).toEqual({ OR: [{ lga: null }, IKORODU] });
    expect(visibleContentWhere(null)).toEqual({ OR: [{ lga: null }] });
    const findMany = jest.fn(async (_args: unknown) => []);
    const prisma = { resource: { findMany }, userProfile: { findUnique: async () => ({ stateOfResidence: 'Lagos', profileData: { lga: 'Ikorodu' } }) } };
    const controller = new ContentController(prisma as never);
    await controller.resources({ id: 'm1', role: 'MEMBER' } as never);
    await controller.resources(undefined);
    await controller.resources(SUPER);
    expect(findMany.mock.calls.map((call: any[]) => call[0].where)).toEqual([
      { isActive: true, OR: [{ lga: null }, IKORODU] },
      { isActive: true, OR: [{ lga: null }] },
      { isActive: true },
    ]);
  });
});

describe('LCDAs and mentors', () => {
  it('an LGA admin adds LCDAs only inside their own LGA', async () => {
    const { service, serviceAreas } = buildAdmin();
    await service.createServiceArea(IKORODU_ADMIN, { state: 'Lagos', lga: 'Ikeja', lcda: 'New LCDA' });
    expect(serviceAreas.create).toHaveBeenCalledWith({ state: 'Lagos', lga: 'Ikorodu', lcda: 'New LCDA' });
    await expect(service.updateServiceArea(IKORODU_ADMIN, 'a2', { state: 'Lagos', lga: 'Ikeja', lcda: 'Renamed' })).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.setServiceAreaActive(IKORODU_ADMIN, 'a2', false)).rejects.toBeInstanceOf(NotFoundException);
    await service.listServiceAreas(IKORODU_ADMIN);
    expect(serviceAreas.listAll).toHaveBeenCalledWith(IKORODU);
  });

  it('a new mentor joins the inviting admin’s LGA; the Super Admin must choose one', async () => {
    const { service, calls } = buildAdmin();
    await service.inviteCounsellor(IKORODU_ADMIN, 'new@example.com', ['t1'], { state: 'Lagos', lga: 'Ikeja' });
    expect(calls['counsellorInvitation.create'][0].data).toMatchObject(IKORODU);
    await expect(service.inviteCounsellor(SUPER, 'new@example.com', ['t1'])).rejects.toBeInstanceOf(BadRequestException);
    await service.inviteCounsellor(SUPER, 'new@example.com', ['t1'], { state: 'Lagos', lga: 'Ikeja' });
    expect(calls['counsellorInvitation.create'][1].data).toMatchObject({ state: 'Lagos', lga: 'Ikeja' });
  });

  it('members are matched with mentors from their own LGA', async () => {
    expect(mentorsForMember(IKORODU)).toEqual(IKORODU);
    expect(mentorsForMember(null)).toEqual({});
  });

  it('a mentor picks up waiting discussions only from members of their LGA; a mentor with no LGA gets none', async () => {
    const queries: any[] = [];
    const tx = (mentor: Record<string, unknown>) => ({
      counsellorProfile: { findUnique: async () => ({ id: 'c1', userId: 'u1', availability: 'AVAILABLE', user: { status: 'ACTIVE' }, topics: [{ topicId: 't1' }], ...mentor }), updateMany: async () => ({}) },
      discussionAssignment: { count: async () => 0, create: async () => ({}) },
      discussion: { findMany: async (args: any) => { queries.push(args); return []; }, update: async () => ({}) },
    });
    expect(await assignWaitingDiscussions(tx({ state: null, lga: null }) as never, 'c1')).toBe(0);
    expect(queries).toHaveLength(0);
    await assignWaitingDiscussions(tx(IKORODU) as never, 'c1');
    expect(queries[0].where.creator).toEqual({ OR: [memberInArea(IKORODU), { profile: { is: null } }] });
  });
});

describe('reports', () => {
  function buildReports() {
    const wheres: any[] = [];
    const any = (value: unknown) => jest.fn(async (args: any) => { if (args?.where) wheres.push(args.where); return value; });
    const prisma = {
      menteeFeedback: { groupBy: any([]), count: any(0), aggregate: any({ _avg: { engagement: null } }), findMany: any([]) },
      appointment: { count: any(0), groupBy: any([]) },
      discussion: { count: any(0) },
      discussionAssignment: { groupBy: any([]) },
      counsellorRating: { groupBy: any([]), findMany: any([]) },
      counsellorProfile: { findMany: any([]) },
      user: { count: any(0), groupBy: any([]), findMany: any([]) },
    };
    return { service: new ReportsService(prisma as never), wheres, prisma };
  }

  it('an LGA admin’s report covers members of their LGA only, whatever filter is sent', async () => {
    const { service, wheres, prisma } = buildReports();
    const report = await service.summary(IKORODU_ADMIN, 30, false, { state: 'Lagos', lga: 'Ikeja' });
    expect(report.area).toEqual(IKORODU);
    expect(JSON.stringify(wheres)).not.toContain('Ikeja');
    expect((prisma.counsellorProfile.findMany.mock.calls[0] as any[])[0].where).toMatchObject(IKORODU);
    expect((prisma.appointment.count.mock.calls[0] as any[])[0].where.member).toEqual(memberInArea(IKORODU));
  });

  it('the Super Admin sees every LGA, or one LGA when they filter', async () => {
    const all = buildReports();
    expect((await all.service.summary(SUPER, 30)).area).toBeNull();
    const one = buildReports();
    expect((await one.service.summary(SUPER, 30, false, { state: 'Lagos', lga: 'Ikeja' })).area).toEqual({ state: 'Lagos', lga: 'Ikeja' });
  });
});

describe('news belongs to an LGA too', () => {
  // Imported here so the rest of this file doesn't depend on the news module.
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { NewsService } = require('../src/news/news.service');
  function buildNews() {
    const newsPost = {
      findMany: jest.fn(async (_args: unknown) => []),
      findUnique: jest.fn(async (_args: unknown) => null as unknown),
      count: jest.fn(async (_args: unknown) => 0),
      create: jest.fn(async ({ data }: any) => ({ id: 'n1', ...data })),
    };
    const prisma = { newsPost, auditLog: { create: async () => ({}) }, userProfile: { findUnique: async () => ({ stateOfResidence: 'Lagos', profileData: { lga: 'Ikorodu' } }) } };
    const service = new NewsService(prisma, { isManagedUrl: () => true, deleteByUrl: async () => undefined }, { lgaExists: async () => true });
    return { service, newsPost };
  }

  it('an LGA admin posts for their LGA, and pins are counted within that LGA', async () => {
    const { service, newsPost } = buildNews();
    await service.create(IKORODU_ADMIN, { title: 'Ikorodu meetup', body: 'Saturday at the town hall.', pinned: true });
    expect((newsPost.create.mock.calls[0] as any[])[0].data).toMatchObject(IKORODU);
    expect((newsPost.count.mock.calls[0] as any[])[0].where).toMatchObject({ pinned: true, ...IKORODU });
  });

  it('a member’s feed has every-LGA posts plus their own LGA’s; an LGA admin can’t edit another LGA’s post', async () => {
    const { service, newsPost } = buildNews();
    await service.feed({}, { id: 'm1', role: 'MEMBER' });
    expect((newsPost.findMany.mock.calls[0] as any[])[0].where).toEqual({ isPublished: true, OR: [{ lga: null }, IKORODU] });
    newsPost.findUnique.mockResolvedValueOnce({ id: 'n2', state: 'Lagos', lga: 'Ikeja', pinned: false, isPublished: true, publishedAt: new Date() });
    await expect(service.setFlags(IKORODU_ADMIN, 'n2', { pinned: true })).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('reports by state', () => {
  it('the Super Admin can report on a whole state', async () => {
    const wheres: any[] = [];
    const any = (value: unknown) => jest.fn(async (args: any) => { if (args?.where) wheres.push(args.where); return value; });
    const prisma = {
      menteeFeedback: { groupBy: any([]), count: any(0), aggregate: any({ _avg: { engagement: null } }), findMany: any([]) },
      appointment: { count: any(0), groupBy: any([]) }, discussion: { count: any(0) }, discussionAssignment: { groupBy: any([]) },
      counsellorRating: { groupBy: any([]), findMany: any([]) }, counsellorProfile: { findMany: any([]) },
      user: { count: any(0), groupBy: any([]), findMany: any([]) },
    };
    const report = await new ReportsService(prisma as never).summary(SUPER, 30, false, { state: 'Lagos' });
    expect(report.area).toEqual({ state: 'Lagos', lga: null });
    expect((prisma.appointment.count.mock.calls[0] as any[])[0].where.member).toEqual({ profile: { is: { stateOfResidence: 'Lagos' } } });
    expect((prisma.counsellorProfile.findMany.mock.calls[0] as any[])[0].where).toMatchObject({ state: 'Lagos' });
  });
});
