import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { LGA_COUNCIL_AREAS, MISSING_LCDAS, SERVICE_AREAS, SIGN_UP_AREAS } from '../prisma/data/service-areas';
import { ServiceAreasService } from '../src/service-areas/service-areas.service';
import { AdminService } from '../src/admin/admin.service';
import { PERSON } from '../src/common/person';

const SUPER = { id: 'super-1', role: 'SUPER_ADMIN', status: 'ACTIVE' } as never;
const IKORODU_ADMIN = { id: 'admin-ik', role: 'ADMIN', status: 'ACTIVE', adminState: 'Lagos', adminLga: 'Ikorodu' } as never;

describe('the 57 LGAs/LCDAs of Lagos', () => {
  const migration = readFileSync(join(__dirname, '../prisma/migrations/20261230090000_lga_council_areas/migration.sql'), 'utf8');
  const rows = [...migration.matchAll(/^\s*\('([^']+)', '([^']+)', '([^']+)'\),?$/gm)].map((m) => `${m[1]}|${m[2]}|${m[3]}`);

  it('are the 20 LGA council areas plus the 37 LCDAs (including Eti-Osa East, missing from the original list)', () => {
    expect(LGA_COUNCIL_AREAS).toHaveLength(20);
    expect(SIGN_UP_AREAS).toHaveLength(57);
    expect(new Set(SIGN_UP_AREAS.map((a) => a.join('|'))).size).toBe(57);
    // Every LGA that has LCDAs has its own council area too.
    const lgas = new Set(SERVICE_AREAS.map(([, lga]) => lga).filter((lga) => lga !== 'Other / not listed'));
    expect(new Set(LGA_COUNCIL_AREAS.map(([, lga]) => lga))).toEqual(lgas);
  });

  it('the migration adds exactly the council areas, safely, following each LGA\'s switch', () => {
    expect(rows).toEqual([...LGA_COUNCIL_AREAS, ...MISSING_LCDAS].map((a) => a.join('|')));
    expect(migration).toContain('ON CONFLICT ("state", "lga", "lcda") DO NOTHING');
    expect(migration).toContain('FROM "PartnerLga" p');
    expect(migration.split('\n').filter((l) => !l.trim().startsWith('--')).join('\n')).not.toMatch(/\bDELETE\b|\bDROP\b|\bTRUNCATE\b/i);
  });

  it('sign-up gets every area in one list: open ones first, the rest marked not open, nothing retired', async () => {
    const prisma = {
      serviceArea: {
        findMany: async () => [
          { state: 'Lagos', lga: 'Ikorodu', lcda: 'Ijede LCDA', isActive: true },
          { state: 'Lagos', lga: 'Ikorodu', lcda: 'Ikorodu Local Government', isActive: true },
          { state: 'Lagos', lga: 'Ikorodu', lcda: 'Imota LCDA', isActive: false }, // switched off by an admin
          { state: 'Lagos', lga: 'Eti-Osa', lcda: 'Lekki LCDA', isActive: false }, // a retired pairing
        ],
      },
      partnerLga: { findMany: async () => [{ state: 'Lagos', lga: 'Ikorodu' }] },
    };
    const areas = await new ServiceAreasService(prisma as never).listSignUpAreas();
    const open = areas.filter((a) => a.open);
    expect(open.map((a) => a.lcda)).toEqual(['Ikorodu Local Government', 'Ijede LCDA']);
    expect(areas.slice(0, 2).every((a) => a.open)).toBe(true);
    expect(areas.some((a) => a.lcda === 'Imota LCDA')).toBe(false);
    expect(areas.some((a) => a.lga === 'Eti-Osa' && a.lcda === 'Lekki LCDA')).toBe(false);
    expect(areas.find((a) => a.lcda === 'Yaba LCDA')).toEqual({ state: 'Lagos', lga: 'Lagos Mainland', lcda: 'Yaba LCDA', open: false });
    expect(areas.some((a) => a.lga === 'Other / not listed')).toBe(false);
    // 57 standard areas, minus Ikorodu's six (only the two active ones are listed).
    expect(areas).toHaveLength(57 - 6 + 2);
  });
});

describe('members and mentors see each other\'s photo', () => {
  it('the person fields carry the profile picture', () => {
    expect(PERSON).toEqual({ select: { id: true, displayName: true, profile: { select: { avatarUrl: true } } } });
  });
});

describe('deleting an account (trash icon)', () => {
  function build(target: Record<string, unknown> | null) {
    const calls: Record<string, unknown[]> = {};
    const record = (name: string) => jest.fn(async (args: unknown) => { (calls[name] ??= []).push(args); return name.endsWith('findMany') ? [] : {}; });
    const tx: any = {
      discussion: { findMany: record('discussion.findMany'), updateMany: record('discussion.updateMany') },
      discussionAssignment: { findMany: record('discussionAssignment.findMany'), updateMany: record('discussionAssignment.updateMany') },
      appointment: { findMany: record('appointment.findMany'), updateMany: record('appointment.updateMany') },
      counsellorTopicAssignment: { deleteMany: record('counsellorTopicAssignment.deleteMany') },
      counsellorProfile: { update: record('counsellorProfile.update'), updateMany: record('counsellorProfile.updateMany') },
      activityRecord: { deleteMany: record('activityRecord.deleteMany') },
      userNotification: { deleteMany: record('userNotification.deleteMany'), create: record('userNotification.create') },
      memberInterest: { deleteMany: record('memberInterest.deleteMany') },
      authToken: { deleteMany: record('authToken.deleteMany') },
      counsellorInvitation: { updateMany: record('counsellorInvitation.updateMany') },
      user: { update: record('user.update') },
      userProfile: { update: record('userProfile.update') },
      auditLog: { create: record('auditLog.create') },
    };
    const prisma: any = {
      user: { findUnique: async () => target },
      userProfile: { findUnique: async () => ({ stateOfResidence: 'Lagos', profileData: { lga: 'Ikorodu' } }) },
      $transaction: async (work: (t: unknown) => unknown) => work(tx),
    };
    return { service: new AdminService(prisma, {} as never, {} as never, {} as never, {} as never), calls };
  }
  const mentor = { id: 'mentor-1', email: 'grace@example.com', displayName: 'Grace Okafor', role: 'COUNSELLOR', adminState: null, adminLga: null, counsellorProfile: { id: 'cp1', state: 'Lagos', lga: 'Ikorodu' }, profile: { profileData: { lga: 'Ikorodu', lcda: 'Ijede LCDA', nin: '12345678901', school: 'Unilag' } } };

  it('an LGA admin can delete a mentor of their own LGA; it is erased, signed out, and recorded', async () => {
    const { service, calls } = build(mentor);
    await expect(service.deleteAccount(IKORODU_ADMIN, 'mentor-1')).resolves.toEqual({ deleted: true, id: 'mentor-1' });
    const user = (calls['user.update'][0] as any).data;
    expect(user).toMatchObject({ email: 'deleted-mentor-1@deleted.invalid', displayName: 'Deleted account', role: 'MEMBER', status: 'DEACTIVATED', adminLga: null, referralCode: null });
    expect(user.passwordHash).toMatch(/^\$2[aby]\$/);
    expect((calls['userProfile.update'][0] as any).data).toEqual({ phoneNumber: null, dateOfBirth: null, avatarUrl: null, profileData: { lga: 'Ikorodu', lcda: 'Ijede LCDA' } });
    for (const table of ['authToken.deleteMany', 'activityRecord.deleteMany', 'userNotification.deleteMany', 'counsellorTopicAssignment.deleteMany']) expect(calls[table]).toBeDefined();
    expect((calls['auditLog.create'][0] as any).data).toMatchObject({ actorId: 'admin-ik', action: 'ACCOUNT_DELETED', entityId: 'mentor-1', metadata: { name: 'Grace Okafor', email: 'grace@example.com', role: 'COUNSELLOR', lga: 'Ikorodu' } });
  });

  it('an LGA admin cannot delete a mentor of another LGA, an admin, or a member', async () => {
    await expect(build({ ...mentor, counsellorProfile: { id: 'cp2', state: 'Lagos', lga: 'Ikeja' } }).service.deleteAccount(IKORODU_ADMIN, 'mentor-1')).rejects.toBeInstanceOf(NotFoundException);
    await expect(build({ ...mentor, role: 'ADMIN', adminState: 'Lagos', adminLga: 'Ikorodu', counsellorProfile: null }).service.deleteAccount(IKORODU_ADMIN, 'mentor-1')).rejects.toBeInstanceOf(NotFoundException);
    await expect(build({ ...mentor, role: 'MEMBER', counsellorProfile: null }).service.deleteAccount(IKORODU_ADMIN, 'mentor-1')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('nobody deletes a Super Admin, their own account, or an account twice', async () => {
    await expect(build({ ...mentor, role: 'SUPER_ADMIN', counsellorProfile: null }).service.deleteAccount(SUPER, 'mentor-1')).rejects.toBeInstanceOf(ForbiddenException);
    await expect(build({ ...mentor, id: 'super-1' }).service.deleteAccount(SUPER, 'super-1')).rejects.toBeInstanceOf(BadRequestException);
    await expect(build({ ...mentor, email: 'deleted-mentor-1@deleted.invalid' }).service.deleteAccount(SUPER, 'mentor-1')).rejects.toBeInstanceOf(BadRequestException);
  });

  it('the Super Admin can delete a member; their open discussions and sessions are closed first', async () => {
    const { service, calls } = build({ ...mentor, id: 'member-1', role: 'MEMBER', counsellorProfile: null });
    await service.deleteAccount(SUPER, 'member-1');
    expect(calls['discussion.findMany']).toHaveLength(1);
    expect(calls['appointment.findMany']).toHaveLength(1);
    expect((calls['auditLog.create'][0] as any).data.metadata).toMatchObject({ role: 'MEMBER', lga: 'Ikorodu' });
  });
});
