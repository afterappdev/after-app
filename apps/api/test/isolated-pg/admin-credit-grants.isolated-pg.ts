import { ConflictException } from '@nestjs/common';
import { PrismaClient, Role } from '@prisma/client';
import { execSync } from 'child_process';
import { join } from 'path';
import {
  ISOLATED_PG_DATABASE,
  ISOLATED_PG_HOST,
  ISOLATED_PG_PASSWORD,
  ISOLATED_PG_PORT,
  ISOLATED_PG_USER,
  isolatedSuiteRunAuthorized,
} from '../../src/credits/isolated-pg-guard';
import { AdminCreditGrantsService } from '../../src/admin/credit-grants/admin-credit-grants.service';
import { VipCreditsService } from '../../src/credits/vip-credits.service';
import { PrismaService } from '../../src/prisma/prisma.service';

const suite = isolatedSuiteRunAuthorized(process.env) ? describe : describe.skip;

function disposableUrl() {
  return `postgresql://${ISOLATED_PG_USER}:${encodeURIComponent(ISOLATED_PG_PASSWORD)}@${ISOLATED_PG_HOST}:${ISOLATED_PG_PORT}/${ISOLATED_PG_DATABASE}?schema=public`;
}

suite('admin credit grants (disposable PostgreSQL)', () => {
  let prisma: PrismaClient;
  let grants: AdminCreditGrantsService;
  let adminId: string;
  let venueA: string;
  let venueB: string;
  let prefix: string;

  beforeAll(async () => {
    const apiRoot = join(__dirname, '..', '..');
    execSync('npx prisma migrate deploy', {
      cwd: apiRoot,
      env: { ...process.env, DATABASE_URL: disposableUrl() },
      stdio: 'pipe',
    });
    prisma = new PrismaClient({ datasources: { db: { url: disposableUrl() } } });
    await prisma.$connect();
    const db = prisma as unknown as PrismaService;
    grants = new AdminCreditGrantsService(db, new VipCreditsService(db));
    prefix = `acg-${Date.now()}`;
    const admin = await prisma.user.create({
      data: {
        name: 'Admin Test',
        email: `${prefix}-admin@after.local`,
        passwordHash: 'x',
        role: Role.ADMIN,
        state: 'SP',
        city: 'São Paulo',
      },
    });
    adminId = admin.id;
    const owner = await prisma.user.create({
      data: {
        name: 'Owner Multi',
        email: `${prefix}-owner@after.local`,
        passwordHash: 'x',
        role: Role.VENUE,
        state: 'SP',
        city: 'São Paulo',
      },
    });
    const a = await prisma.venue.create({
      data: {
        ownerUserId: owner.id,
        name: 'Venue A',
        city: 'São Paulo',
        state: 'SP',
      },
    });
    const b = await prisma.venue.create({
      data: {
        ownerUserId: owner.id,
        name: 'Venue B',
        city: 'São Paulo',
        state: 'SP',
      },
    });
    venueA = a.id;
    venueB = b.id;
  });

  afterAll(async () => {
    await prisma?.$disconnect();
  });

  async function purchases() {
    return prisma.creditPurchase.count();
  }

  async function financeEntries() {
    return prisma.adminFinanceEntry.count();
  }

  it('concede 1 comum', async () => {
    const beforePurchases = await purchases();
    const beforeFinance = await financeEntries();
    const key = `${prefix}-common-1`;
    const result = await grants.grant(adminId, {
      venueId: venueA,
      commonCredits: 1,
      vipCredits: 0,
      reason: 'teste comum',
      idempotencyKey: key,
    });
    expect(result.replayed).toBe(false);
    expect(result.commonCredits).toBe(1);
    expect(result.balanceAfter).toBe(result.balanceBefore + 1);
    const wallet = await prisma.creditWallet.findUnique({ where: { venueId: venueA } });
    expect(wallet?.balance).toBe(result.balanceAfter);
    expect(await purchases()).toBe(beforePurchases);
    expect(await financeEntries()).toBe(beforeFinance);
  });

  it('concede 1 VIP com VipCreditEntry', async () => {
    const key = `${prefix}-vip-1`;
    const result = await grants.grant(adminId, {
      venueId: venueA,
      commonCredits: 0,
      vipCredits: 1,
      reason: 'teste vip',
      idempotencyKey: key,
    });
    expect(result.vipCredits).toBe(1);
    const entry = await prisma.vipCreditEntry.findUnique({
      where: { operationKey: `admin-credit-grant:${key}` },
    });
    expect(entry?.balanceDelta).toBe(1);
  });

  it('concede comum + VIP na mesma operação', async () => {
    const key = `${prefix}-both`;
    const result = await grants.grant(adminId, {
      venueId: venueB,
      commonCredits: 2,
      vipCredits: 3,
      reason: 'teste combinado',
      idempotencyKey: key,
    });
    expect(result.balanceAfter).toBe(result.balanceBefore + 2);
    expect(result.vipBalanceAfter).toBe(result.vipBalanceBefore + 3);
  });

  it('repete mesma idempotencyKey sem duplicar saldo', async () => {
    const key = `${prefix}-idem-replay`;
    const first = await grants.grant(adminId, {
      venueId: venueB,
      commonCredits: 1,
      vipCredits: 0,
      reason: 'idem',
      idempotencyKey: key,
    });
    const second = await grants.grant(adminId, {
      venueId: venueB,
      commonCredits: 1,
      vipCredits: 0,
      reason: 'idem',
      idempotencyKey: key,
    });
    expect(second.replayed).toBe(true);
    expect(second.id).toBe(first.id);
    const rows = await prisma.adminCreditGrant.count({ where: { idempotencyKey: key } });
    expect(rows).toBe(1);
  });

  it('rejeita mesma chave com payload diferente', async () => {
    const key = `${prefix}-idem-mismatch`;
    await grants.grant(adminId, {
      venueId: venueA,
      commonCredits: 1,
      vipCredits: 0,
      reason: 'original',
      idempotencyKey: key,
    });
    await expect(
      grants.grant(adminId, {
        venueId: venueA,
        commonCredits: 2,
        vipCredits: 0,
        reason: 'outro',
        idempotencyKey: key,
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('concorrência na mesma chave cria uma concessão', async () => {
    const key = `${prefix}-race`;
    const payload = {
      venueId: venueA,
      commonCredits: 1,
      vipCredits: 0,
      reason: 'corrida',
      idempotencyKey: key,
    };
    const [a, b] = await Promise.all([
      grants.grant(adminId, payload),
      grants.grant(adminId, payload),
    ]);
    const applied = [a, b].filter((r) => !r.replayed);
    const replayed = [a, b].filter((r) => r.replayed);
    expect(applied.length).toBe(1);
    expect(replayed.length).toBe(1);
    expect(await prisma.adminCreditGrant.count({ where: { idempotencyKey: key } })).toBe(1);
  });

  it('isola saldos entre estabelecimentos do mesmo dono', async () => {
    const walletA = await prisma.creditWallet.findUnique({ where: { venueId: venueA } });
    const walletB = await prisma.creditWallet.findUnique({ where: { venueId: venueB } });
    expect(walletA?.balance).not.toBe(walletB?.balance);
  });

  it('rollback não persiste concessão parcial', async () => {
    const key = `${prefix}-rollback`;
    const before = await prisma.adminCreditGrant.count();
    await expect(
      grants.grant(adminId, {
        venueId: 'venue-inexistente',
        commonCredits: 1,
        vipCredits: 0,
        reason: 'falha',
        idempotencyKey: key,
      }),
    ).rejects.toThrow();
    expect(await prisma.adminCreditGrant.count()).toBe(before);
    expect(await prisma.adminCreditGrant.findUnique({ where: { idempotencyKey: key } })).toBeNull();
  });

  it('permite consumir comum após concessão', async () => {
    const wallet = await prisma.creditWallet.findUnique({ where: { venueId: venueA } });
    const before = wallet?.balance ?? 0;
    expect(before).toBeGreaterThan(0);
    const updated = await prisma.creditWallet.update({
      where: { venueId: venueA },
      data: { balance: { decrement: 1 } },
    });
    expect(updated.balance).toBe(before - 1);
  });

  it('RESTRICT impede excluir venue com concessão', async () => {
    await expect(prisma.venue.delete({ where: { id: venueA } })).rejects.toThrow();
  });

  it('histórico lista concessão com saldos', async () => {
    const list = await grants.list({ page: 1, limit: 20, venueId: venueA });
    expect(list.items.length).toBeGreaterThan(0);
    expect(list.totals.commonCredits).toBeGreaterThan(0);
    expect(list.items[0].balanceBefore).toBeLessThanOrEqual(list.items[0].balanceAfter);
  });
});