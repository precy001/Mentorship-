import { AuthService } from '../src/auth/auth.service';

const dto = { email: 'new@example.com', password: 'Password123', displayName: 'Ada', categoryId: 'c1', subcategoryId: 's1', stateOfResidence: 'Lagos', lga: 'Alimosho', lcda: 'Egbe-Idimu LCDA', nin: '12345678901' };

function build() {
  const created: { data: Record<string, any> }[] = [];
  const audits: { action: string; metadata?: unknown }[] = [];
  const prisma = {
    user: { findUnique: async () => null, create: async (args: { data: Record<string, any> }) => { created.push(args); return { id: 'u1', email: dto.email }; } },
    membershipCategory: { findFirst: async () => ({ id: 'c1' }) },
    membershipSubcategory: { findFirst: async () => ({ id: 's1' }) },
    auditLog: { create: async (args: { data: { action: string; metadata?: unknown } }) => { audits.push(args.data); return {}; } },
  };
  const serviceAreas = { resolveActiveArea: async () => ({ id: 'a1', state: 'Lagos', lga: 'Alimosho', lcda: 'Egbe-Idimu LCDA' }) };
  const service = new AuthService(prisma as never, {} as never, { get: () => undefined, getOrThrow: () => 'x' } as never, { sendActionEmail: async () => undefined } as never, serviceAreas as never, { referrerFor: async () => null } as never);
  (service as any).createAndSendToken = async () => undefined;
  return { service, created, audits };
}

describe('sign-up records the accepted policy', () => {
  it('keeps the accepted version and time on the account, and an acceptance entry in the audit log', async () => {
    const { service, created, audits } = build();
    const before = Date.now();
    await service.register({ ...dto, acceptedPolicyVersion: '1.0' } as never);
    expect(created[0].data.policyVersion).toBe('1.0');
    expect(created[0].data.policyAcceptedAt.getTime()).toBeGreaterThanOrEqual(before);
    expect(audits.map((entry) => entry.action)).toEqual(['AUTH_REGISTERED', 'POLICY_ACCEPTED']);
    expect(audits[1].metadata).toEqual({ version: '1.0', role: 'MEMBER', statements: ['terms', 'privacy'] });
  });

  it('still registers an app that does not send it yet, without recording an acceptance', async () => {
    const { service, created, audits } = build();
    await service.register(dto as never);
    expect(created[0].data.policyVersion).toBeUndefined();
    expect(created[0].data.policyAcceptedAt).toBeUndefined();
    expect(audits.map((entry) => entry.action)).toEqual(['AUTH_REGISTERED']);
  });
});
