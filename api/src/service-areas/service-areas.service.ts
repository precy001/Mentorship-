import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import type { Area } from '../common/admin-scope';
import { councilAreaName, SIGN_UP_AREAS } from '../../prisma/data/service-areas';

export type ActiveLga = { state: string; lga: string; lcdaCount: number };
/** One row of the sign-up list: an LGA's council area or an LCDA, and whether sign-up is open there. */
export type SignUpArea = { state: string; lga: string; lcda: string; open: boolean };
export type AreaInput = { state: string; lga: string; lcda: string };
const lgaKey = (state: string, lga: string) => `${state}::${lga}`;

const ORDER = [{ state: 'asc' as const }, { lga: 'asc' as const }, { lcda: 'asc' as const }];
const clean = (value: string | undefined | null) => (value ?? '').trim().replace(/\s+/g, ' ');
const isUniqueViolation = (error: unknown) => typeof error === 'object' && error !== null && (error as { code?: string }).code === 'P2002';

/**
 * The service_area table is the single source of truth for LGAs and LCDAs. Registration, the public
 * locations endpoints and the admin screens all read and write through this service.
 *
 * Two switches decide what sign-up offers: the Super Admin's switch for the whole LGA (PartnerLga) and each LCDA's
 * own isActive. An LCDA appears only when both are on, so an LGA admin managing LCDAs can't reopen an LGA that the
 * Super Admin switched off.
 */
@Injectable()
export class ServiceAreasService {
  constructor(private readonly prisma: PrismaService) {}

  /* ------------------------------------------------------------- public (registration) */

  /** The LGAs the Super Admin has switched on, as "state::lga" keys. */
  private async openLgaKeys(state?: string): Promise<Set<string>> {
    const rows = await this.prisma.partnerLga.findMany({ where: { isActive: true, ...(clean(state) ? { state: clean(state) } : {}) }, select: { state: true, lga: true } });
    return new Set(rows.map((row) => lgaKey(row.state, row.lga)));
  }

  private async isLgaOpen(state: string, lga: string): Promise<boolean> {
    const row = await this.prisma.partnerLga.findUnique({ where: { state_lga: { state, lga } }, select: { isActive: true } });
    return !!row?.isActive;
  }

  /** Makes sure an LGA has its on/off switch (a new LGA starts switched on, as new areas always have). */
  private async ensureLgaSwitch(state: string, lga: string) {
    await this.prisma.partnerLga.upsert({ where: { state_lga: { state, lga } }, create: { state, lga, isActive: true }, update: {} });
  }

  /** Active LGAs that still have at least one active LCDA to choose from. */
  async listActiveLgas(state?: string): Promise<ActiveLga[]> {
    const [rows, open] = await Promise.all([
      this.prisma.serviceArea.findMany({ where: { isActive: true, ...(clean(state) ? { state: clean(state) } : {}) }, orderBy: ORDER, select: { state: true, lga: true } }),
      this.openLgaKeys(state),
    ]);
    const groups = new Map<string, ActiveLga>();
    for (const row of rows) {
      if (!open.has(lgaKey(row.state, row.lga))) continue;
      const key = `${row.state}::${row.lga}`;
      const group = groups.get(key) ?? { state: row.state, lga: row.lga, lcdaCount: 0 };
      group.lcdaCount += 1;
      groups.set(key, group);
    }
    return [...groups.values()];
  }

  /**
   * Every LGA/LCDA in one list for sign-up (Lagos's 57): open areas first (switched-on LGAs, active areas only), then
   * every other one marked as not open yet, so people can see their area is coming. Areas an administrator added
   * outside the standard list are included too. Retired pairings never appear.
   */
  async listSignUpAreas(): Promise<SignUpArea[]> {
    const [rows, open] = await Promise.all([
      this.prisma.serviceArea.findMany({ orderBy: ORDER, select: { state: true, lga: true, lcda: true, isActive: true } }),
      this.openLgaKeys(),
    ]);
    const areas: SignUpArea[] = [];
    const seen = new Set<string>();
    const add = (state: string, lga: string, lcda: string, isOpen: boolean) => {
      const key = `${lgaKey(state, lga)}::${lcda}`;
      if (seen.has(key)) return;
      seen.add(key);
      areas.push({ state, lga, lcda, open: isOpen });
    };
    for (const row of rows) if (row.isActive && open.has(lgaKey(row.state, row.lga))) add(row.state, row.lga, row.lcda, true);
    for (const [state, lga, lcda] of SIGN_UP_AREAS) if (!open.has(lgaKey(state, lga))) add(state, lga, lcda, false);
    const standard = new Set(SIGN_UP_AREAS.map(([state, lga]) => lgaKey(state, lga)));
    for (const row of rows) {
      const key = lgaKey(row.state, row.lga);
      if (!open.has(key) && !standard.has(key) && row.lga !== 'Other / not listed') add(row.state, row.lga, row.lcda, false);
    }
    // Open first; then by state and LGA, each LGA's own council area before its LCDAs.
    const rank = (area: SignUpArea) => (area.lcda === councilAreaName(area.lga) ? 0 : 1);
    return areas.sort((a, b) => Number(b.open) - Number(a.open) || a.state.localeCompare(b.state) || a.lga.localeCompare(b.lga) || rank(a) - rank(b) || a.lcda.localeCompare(b.lcda));
  }

  /** Active LCDAs that belong to exactly one LGA. */
  async listActiveLcdas(state: string, lga: string) {
    if (!clean(state) || !clean(lga)) throw new BadRequestException('Choose a state and an LGA first.');
    if (!(await this.isLgaOpen(clean(state), clean(lga)))) return [];
    return this.prisma.serviceArea.findMany({ where: { isActive: true, state: clean(state), lga: clean(lga) }, orderBy: ORDER, select: { id: true, state: true, lga: true, lcda: true } });
  }

  /** Registration check. Returns the stored (canonical) values, or throws a clear 400. */
  async resolveActiveArea(state: string | undefined, lga: string | undefined, lcda: string | undefined) {
    if (!clean(state) || !clean(lga) || !clean(lcda)) throw new BadRequestException('Choose your state, LGA and LCDA from the available service areas.');
    const area = await this.prisma.serviceArea.findFirst({ where: { state: clean(state), lga: clean(lga), lcda: clean(lcda), isActive: true }, select: { id: true, state: true, lga: true, lcda: true } });
    if (!area || !(await this.isLgaOpen(area.state, area.lga))) throw new BadRequestException('This LGA/LCDA is not currently available for registration. Go back and choose an enabled area.');
    return area;
  }

  /* ------------------------------------------------------------- admin */

  /** Every LCDA (or one LGA's), each with its LGA's switch as `lgaActive`. */
  async listAll(area?: Area | null) {
    const [rows, switches] = await Promise.all([
      this.prisma.serviceArea.findMany({ where: area ? { state: area.state, lga: area.lga } : {}, orderBy: ORDER }),
      this.prisma.partnerLga.findMany({ where: area ? { state: area.state, lga: area.lga } : {}, select: { state: true, lga: true, isActive: true } }),
    ]);
    const open = new Set(switches.filter((row) => row.isActive).map((row) => lgaKey(row.state, row.lga)));
    return rows.map((row) => ({ ...row, lgaActive: open.has(lgaKey(row.state, row.lga)) }));
  }

  /** Whether an LGA exists (has at least one LCDA or a switch). */
  async lgaExists(state: string, lga: string): Promise<boolean> {
    const [areas, switches] = await Promise.all([
      this.prisma.serviceArea.count({ where: { state: clean(state), lga: clean(lga) } }),
      this.prisma.partnerLga.count({ where: { state: clean(state), lga: clean(lga) } }),
    ]);
    return areas + switches > 0;
  }

  async findById(id: string) {
    return this.prisma.serviceArea.findUnique({ where: { id } });
  }

  private async assertNoDuplicate(input: AreaInput, ignoreId?: string) {
    const clash = await this.prisma.serviceArea.findFirst({
      where: {
        state: { equals: input.state, mode: 'insensitive' }, lga: { equals: input.lga, mode: 'insensitive' }, lcda: { equals: input.lcda, mode: 'insensitive' },
        ...(ignoreId ? { NOT: { id: ignoreId } } : {}),
      },
      select: { id: true },
    });
    if (clash) throw new ConflictException(`${input.lcda} already exists under ${input.lga}.`);
  }

  async create(input: AreaInput) {
    const data = { state: clean(input.state), lga: clean(input.lga), lcda: clean(input.lcda) };
    await this.assertNoDuplicate(data);
    try {
      await this.ensureLgaSwitch(data.state, data.lga);
      return await this.prisma.serviceArea.create({ data });
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException(`${data.lcda} already exists under ${data.lga}.`);
      throw error;
    }
  }

  async update(id: string, input: AreaInput) {
    const existing = await this.prisma.serviceArea.findUnique({ where: { id }, select: { id: true } });
    if (!existing) throw new NotFoundException('Service area not found.');
    const data = { state: clean(input.state), lga: clean(input.lga), lcda: clean(input.lcda) };
    await this.assertNoDuplicate(data, id);
    try {
      await this.ensureLgaSwitch(data.state, data.lga);
      return await this.prisma.serviceArea.update({ where: { id }, data });
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException(`${data.lcda} already exists under ${data.lga}.`);
      throw error;
    }
  }

  async setActive(id: string, isActive: boolean) {
    const area = await this.prisma.serviceArea.update({ where: { id }, data: { isActive } }).catch(() => null);
    if (!area) throw new NotFoundException('Service area not found.');
    return area;
  }

  /**
   * The Super Admin's switch for a whole LGA. Switching it off hides every LCDA without changing them, so switching
   * it back on restores the LCDAs that were enabled. Switching on an LGA with no LCDA enabled enables all of them,
   * so the LGA can be chosen at once.
   */
  async setLgaActive(state: string, lga: string, isActive: boolean) {
    const where = { state: clean(state), lga: clean(lga) };
    const total = await this.prisma.serviceArea.count({ where });
    if (!total) throw new NotFoundException('LGA not found.');
    await this.prisma.partnerLga.upsert({ where: { state_lga: where }, create: { ...where, isActive }, update: { isActive } });
    if (isActive && !(await this.prisma.serviceArea.count({ where: { ...where, isActive: true } }))) {
      await this.prisma.serviceArea.updateMany({ where, data: { isActive: true } });
    }
    return { updated: total };
  }

  async renameLga(state: string, lga: string, newLga: string) {
    const from = { state: clean(state), lga: clean(lga) };
    const to = clean(newLga);
    const members = await this.prisma.serviceArea.count({ where: from });
    if (!members) throw new NotFoundException('LGA not found.');
    if (to.toLowerCase() !== from.lga.toLowerCase()) {
      const taken = await this.prisma.serviceArea.count({ where: { state: from.state, lga: { equals: to, mode: 'insensitive' } } });
      if (taken) throw new ConflictException(`An LGA named ${to} already exists. Move its LCDAs by editing them individually.`);
    }
    // Everything that names the LGA moves with it: its LCDAs and switch, the admins and mentors who belong to it,
    // its content and mentor invitations, and the members who signed up there.
    await this.prisma.$transaction(async (tx) => {
      await tx.serviceArea.updateMany({ where: from, data: { lga: to } });
      await tx.partnerLga.updateMany({ where: from, data: { lga: to } });
      await tx.user.updateMany({ where: { adminState: from.state, adminLga: from.lga }, data: { adminLga: to } });
      await tx.counsellorProfile.updateMany({ where: from, data: { lga: to } });
      await tx.counsellorInvitation.updateMany({ where: from, data: { lga: to } });
      await tx.resource.updateMany({ where: from, data: { lga: to } });
      await tx.scholarship.updateMany({ where: from, data: { lga: to } });
      await tx.grant.updateMany({ where: from, data: { lga: to } });
      await tx.newsPost.updateMany({ where: from, data: { lga: to } });
      await tx.$executeRaw`UPDATE "UserProfile" SET "profileData" = jsonb_set("profileData", '{lga}', to_jsonb(${to}::text)) WHERE "stateOfResidence" = ${from.state} AND "profileData"->>'lga' = ${from.lga}`;
    });
    return { updated: members };
  }

  /**
   * Deletes a whole LGA with all its LCDAs. Like a single LCDA, it must be switched off first, so nobody can pick it
   * while it is being removed. Members who already live there keep their accounts: their profile stores the names.
   */
  async removeLga(state: string, lga: string) {
    const where = { state: clean(state), lga: clean(lga) };
    const [total, active] = await Promise.all([this.prisma.serviceArea.count({ where }), this.prisma.serviceArea.count({ where: { ...where, isActive: true } })]);
    if (!total) throw new NotFoundException('LGA not found.');
    if (active) throw new BadRequestException('Disable every LCDA in this LGA before deleting it.');
    const [admins, mentors] = await Promise.all([
      this.prisma.user.count({ where: { role: 'ADMIN', adminState: where.state, adminLga: where.lga } }),
      this.prisma.counsellorProfile.count({ where: { ...where, user: { role: 'COUNSELLOR' } } }),
    ]);
    if (admins || mentors) throw new BadRequestException(`Move or remove this LGA’s ${[admins ? `${admins} admin${admins === 1 ? '' : 's'}` : '', mentors ? `${mentors} mentor${mentors === 1 ? '' : 's'}` : ''].filter(Boolean).join(' and ')} before deleting it.`);
    const result = await this.prisma.serviceArea.deleteMany({ where });
    await this.prisma.partnerLga.deleteMany({ where });
    return { deleted: result.count };
  }

  /** Deletion is limited to areas that are already disabled; disabling is the normal way to hide an area. */
  async remove(id: string) {
    const area = await this.prisma.serviceArea.findUnique({ where: { id }, select: { id: true, isActive: true } });
    if (!area) throw new NotFoundException('Service area not found.');
    if (area.isActive) throw new BadRequestException('Disable this area before deleting it.');
    await this.prisma.serviceArea.delete({ where: { id } });
    return { success: true };
  }
}
