import 'reflect-metadata';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { ROLES_KEY } from '../src/auth/decorators/roles.decorator';
import { AdminController } from '../src/admin/admin.controller';
import { ServiceAreasService } from '../src/service-areas/service-areas.service';
import { isPartnerLga, PARTNER_LGAS, SERVICE_AREAS } from '../prisma/data/service-areas';

const rolesOf = (method: keyof AdminController) => Reflect.getMetadata(ROLES_KEY, AdminController.prototype[method]) ?? Reflect.getMetadata(ROLES_KEY, AdminController);

describe('partner LGAs', () => {
  it('only Ikorodu is a partner LGA for now', () => {
    expect(PARTNER_LGAS).toEqual([['Lagos', 'Ikorodu']]);
    expect(isPartnerLga('Lagos', 'Ikorodu')).toBe(true);
    expect(isPartnerLga(' lagos ', 'IKORODU')).toBe(true);
    expect(isPartnerLga('Lagos', 'Alimosho')).toBe(false);
  });

  it('Ikorodu has its LCDAs in the seed list', () => {
    const ikorodu = SERVICE_AREAS.filter(([, lga]) => lga === 'Ikorodu').map(([, , lcda]) => lcda);
    expect(ikorodu.length).toBeGreaterThan(0);
  });
});

describe('who changes LGAs and LCDAs', () => {
  it('only the Super Admin switches, renames or deletes a whole LGA, and creates or switches topics', () => {
    for (const method of ['setLgaActive', 'renameLga', 'deleteLga', 'createTopic', 'topicActive'] as const) {
      expect([method, rolesOf(method)]).toEqual([method, ['SUPER_ADMIN']]);
    }
  });

  it('LGA admins can manage LCDAs (the service keeps them inside their own LGA)', () => {
    for (const method of ['createServiceArea', 'updateServiceArea', 'serviceAreaActive', 'deleteServiceArea'] as const) {
      expect([method, rolesOf(method)]).toEqual([method, ['ADMIN', 'SUPER_ADMIN']]);
    }
  });

  it('administrators can still see the list', () => {
    expect(rolesOf('serviceAreas')).toEqual(expect.arrayContaining(['ADMIN', 'SUPER_ADMIN']));
  });
});

describe('deleting a whole LGA', () => {
  function build(rows: { state: string; lga: string; isActive: boolean }[], assigned = { admins: 0, mentors: 0 }) {
    const match = (row: { state: string; lga: string; isActive: boolean }, where: { state: string; lga: string; isActive?: boolean }) =>
      row.state === where.state && row.lga === where.lga && (where.isActive === undefined || row.isActive === where.isActive);
    const prisma = {
      serviceArea: {
        count: async ({ where }: { where: { state: string; lga: string; isActive?: boolean } }) => rows.filter((row) => match(row, where)).length,
        deleteMany: async ({ where }: { where: { state: string; lga: string } }) => {
          if (!('lga' in where)) return { count: 0 };
          const before = rows.length;
          for (let i = rows.length - 1; i >= 0; i -= 1) if (match(rows[i], where)) rows.splice(i, 1);
          return { count: before - rows.length };
        },
      },
    };
    const extra = { user: { count: async () => assigned.admins }, counsellorProfile: { count: async () => assigned.mentors }, partnerLga: { deleteMany: async () => ({ count: 1 }) } };
    return { service: new ServiceAreasService({ ...prisma, ...extra } as never), rows };
  }

  it('refuses while any LCDA is still enabled', async () => {
    const { service, rows } = build([{ state: 'Lagos', lga: 'Ikeja', isActive: false }, { state: 'Lagos', lga: 'Ikeja', isActive: true }]);
    await expect(service.removeLga('Lagos', 'Ikeja')).rejects.toBeInstanceOf(BadRequestException);
    expect(rows.length).toBe(2);
  });

  it('deletes every LCDA of a disabled LGA and nothing else', async () => {
    const { service, rows } = build([{ state: 'Lagos', lga: 'Ikeja', isActive: false }, { state: 'Lagos', lga: 'Ikeja', isActive: false }, { state: 'Lagos', lga: 'Ikorodu', isActive: true }]);
    await expect(service.removeLga(' Lagos ', 'Ikeja')).resolves.toEqual({ deleted: 2 });
    expect(rows).toEqual([{ state: 'Lagos', lga: 'Ikorodu', isActive: true }]);
  });

  it('refuses while admins or mentors still belong to the LGA', async () => {
    const { service, rows } = build([{ state: 'Lagos', lga: 'Ikeja', isActive: false }], { admins: 1, mentors: 2 });
    await expect(service.removeLga('Lagos', 'Ikeja')).rejects.toThrow('Move or remove this LGA’s 1 admin and 2 mentors before deleting it.');
    expect(rows.length).toBe(1);
  });

  it('says when the LGA does not exist', async () => {
    const { service } = build([]);
    await expect(service.removeLga('Lagos', 'Nowhere')).rejects.toBeInstanceOf(NotFoundException);
  });
});
