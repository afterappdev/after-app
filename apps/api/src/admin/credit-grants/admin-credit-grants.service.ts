import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AccountLifecycleStatus,
  Prisma,
  Role,
  type AdminCreditGrant,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { VipCreditsService } from '../../credits/vip-credits.service';
import { paginate, paginationMeta } from '../pagination';
import { inclusiveDateRangeUtc } from '../timezone';
import {
  ADMIN_CREDIT_GRANT_MAX_PER_KIND,
  AdminCreditGrantCreateDto,
  AdminCreditGrantVenuesQueryDto,
  AdminCreditGrantsQueryDto,
} from './admin-credit-grants.dto';

function digitsOnly(value: string): string {
  return value.replace(/\D/g, '');
}

function vipOperationKey(idempotencyKey: string): string {
  return `admin-credit-grant:${idempotencyKey}`;
}

type GrantRow = AdminCreditGrant & {
  venue: { id: string; name: string; city: string; state: string };
  admin: { id: string; name: string; email: string };
};

@Injectable()
export class AdminCreditGrantsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly vipCredits: VipCreditsService,
  ) {}

  async grant(adminId: string, dto: AdminCreditGrantCreateDto) {
    const commonCredits = dto.commonCredits;
    const vipCredits = dto.vipCredits;
    if (
      !Number.isInteger(commonCredits) ||
      !Number.isInteger(vipCredits) ||
      commonCredits < 0 ||
      vipCredits < 0
    ) {
      throw new BadRequestException('Quantidades de crédito inválidas');
    }
    if (commonCredits + vipCredits < 1) {
      throw new BadRequestException(
        'Informe pelo menos um crédito comum ou VIP.',
      );
    }
    if (
      commonCredits > ADMIN_CREDIT_GRANT_MAX_PER_KIND ||
      vipCredits > ADMIN_CREDIT_GRANT_MAX_PER_KIND
    ) {
      throw new BadRequestException('Quantidade acima do limite por operação.');
    }
    const reason = dto.reason.trim();
    if (reason.length < 3) {
      throw new BadRequestException('Informe o motivo da concessão.');
    }
    const idempotencyKey = dto.idempotencyKey.trim();
    const venueId = dto.venueId.trim();

    const replay = await this.prisma.adminCreditGrant.findUnique({
      where: { idempotencyKey },
      include: this.grantInclude(),
    });
    if (replay) {
      this.assertIdempotentReplay(replay, venueId, commonCredits, vipCredits);
      return this.toGrantResponse(replay, true);
    }

    try {
      return await this.prisma.$transaction(async (tx) => {
        const nestedReplay = await tx.adminCreditGrant.findUnique({
          where: { idempotencyKey },
          include: this.grantInclude(),
        });
        if (nestedReplay) {
          this.assertIdempotentReplay(nestedReplay, venueId, commonCredits, vipCredits);
          return this.toGrantResponse(nestedReplay, true);
        }

        const venue = await tx.venue.findUnique({
          where: { id: venueId },
          select: {
            id: true,
            name: true,
            city: true,
            state: true,
            ownerArchivedAt: true,
            owner: { select: { role: true, accountStatus: true } },
          },
        });
        if (!venue) {
          throw new NotFoundException('Estabelecimento não encontrado');
        }
        if (venue.owner.role !== Role.VENUE) {
          throw new BadRequestException('Conta do estabelecimento inválida');
        }
        if (venue.ownerArchivedAt != null) {
          throw new BadRequestException('Estabelecimento arquivado');
        }
        if (venue.owner.accountStatus !== AccountLifecycleStatus.ACTIVE) {
          throw new BadRequestException('Conta do estabelecimento indisponível');
        }

        const walletBefore = await tx.creditWallet.findUnique({
          where: { venueId: venue.id },
        });
        const balanceBefore = walletBefore?.balance ?? 0;
        const vipBalanceBefore = walletBefore?.vipBalance ?? 0;

        if (commonCredits > 0) {
          await tx.creditWallet.upsert({
            where: { venueId: venue.id },
            create: {
              venueId: venue.id,
              balance: commonCredits,
              vipBalance: vipBalanceBefore,
            },
            update: { balance: { increment: commonCredits } },
          });
        }

        if (vipCredits > 0) {
          const movement = await this.vipCredits.grant(
            {
              venueId: venue.id,
              operationKey: vipOperationKey(idempotencyKey),
              credits: vipCredits,
            },
            tx,
          );
          if (!movement.applied) {
            throw new BadRequestException('Concessão VIP divergente');
          }
        }

        const walletAfter = await tx.creditWallet.findUnique({
          where: { venueId: venue.id },
        });
        const balanceAfter = walletAfter?.balance ?? balanceBefore + commonCredits;
        const vipBalanceAfter =
          walletAfter?.vipBalance ?? vipBalanceBefore + vipCredits;

        const row = await tx.adminCreditGrant.create({
          data: {
            idempotencyKey,
            venueId: venue.id,
            adminId,
            commonCredits,
            vipCredits,
            reason,
            balanceBefore,
            balanceAfter,
            vipBalanceBefore,
            vipBalanceAfter,
          },
          include: this.grantInclude(),
        });

        return this.toGrantResponse(row, false);
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        const existing = await this.prisma.adminCreditGrant.findUnique({
          where: { idempotencyKey },
          include: this.grantInclude(),
        });
        if (existing) {
          return this.toGrantResponse(existing, true);
        }
      }
      throw error;
    }
  }

  async list(query: AdminCreditGrantsQueryDto) {
    const { page, limit, skip } = paginate(query.page, query.limit);
    const where = this.buildListWhere(query);

    const [total, rows, totals] = await this.prisma.$transaction([
      this.prisma.adminCreditGrant.count({ where }),
      this.prisma.adminCreditGrant.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
        include: this.grantInclude(),
      }),
      this.prisma.adminCreditGrant.aggregate({
        where,
        _sum: { commonCredits: true, vipCredits: true },
      }),
    ]);

    return {
      items: rows.map((row) => this.toListItem(row)),
      totals: {
        commonCredits: totals._sum.commonCredits ?? 0,
        vipCredits: totals._sum.vipCredits ?? 0,
      },
      ...paginationMeta(page, limit, total),
    };
  }

  async venueWallet(venueId: string) {
    const venue = await this.requireGrantableVenue(venueId);
    const wallet = await this.prisma.creditWallet.findUnique({
      where: { venueId: venue.id },
    });
    return {
      venueId: venue.id,
      venueName: venue.name,
      city: venue.city,
      state: venue.state,
      documentType: venue.documentType,
      documentDigits: venue.documentDigits,
      balance: wallet?.balance ?? 0,
      vipBalance: wallet?.vipBalance ?? 0,
    };
  }

  async searchVenues(query: AdminCreditGrantVenuesQueryDto) {
    const { page, limit, skip } = paginate(query.page, query.limit ?? 20);
    const where = this.buildVenueSearchWhere(query);
    const [total, venues] = await this.prisma.$transaction([
      this.prisma.venue.count({ where }),
      this.prisma.venue.findMany({
        where,
        orderBy: { name: 'asc' },
        skip,
        take: limit,
        select: {
          id: true,
          name: true,
          city: true,
          state: true,
          documentType: true,
          documentDigits: true,
          wallet: { select: { balance: true, vipBalance: true } },
        },
      }),
    ]);

    return {
      items: venues.map((venue) => ({
        venueId: venue.id,
        venueName: venue.name,
        city: venue.city,
        state: venue.state,
        documentType: venue.documentType,
        documentDigits: venue.documentDigits,
        balance: venue.wallet?.balance ?? 0,
        vipBalance: venue.wallet?.vipBalance ?? 0,
      })),
      ...paginationMeta(page, limit, total),
    };
  }

  private async requireGrantableVenue(venueId: string) {
    const venue = await this.prisma.venue.findUnique({
      where: { id: venueId.trim() },
      select: {
        id: true,
        name: true,
        city: true,
        state: true,
        documentType: true,
        documentDigits: true,
        ownerArchivedAt: true,
        owner: { select: { role: true, accountStatus: true } },
      },
    });
    if (!venue) {
      throw new NotFoundException('Estabelecimento não encontrado');
    }
    if (venue.ownerArchivedAt != null) {
      throw new BadRequestException('Estabelecimento arquivado');
    }
    if (venue.owner.accountStatus !== AccountLifecycleStatus.ACTIVE) {
      throw new BadRequestException('Conta do estabelecimento indisponível');
    }
    if (venue.owner.role !== Role.VENUE) {
      throw new BadRequestException('Conta do estabelecimento inválida');
    }
    return venue;
  }

  private buildListWhere(
    query: AdminCreditGrantsQueryDto,
  ): Prisma.AdminCreditGrantWhereInput {
    const where: Prisma.AdminCreditGrantWhereInput = {};
    const venueId = query.venueId?.trim();
    if (venueId) {
      where.venueId = venueId;
    }
    const range = this.parseGrantRange(query.from, query.to);
    if (range) {
      where.createdAt = range;
    }
    const kind = query.creditKind ?? 'ANY';
    if (kind === 'COMMON') {
      where.commonCredits = { gt: 0 };
    } else if (kind === 'VIP') {
      where.vipCredits = { gt: 0 };
    }
    return where;
  }

  private parseGrantRange(
    fromRaw?: string,
    toRaw?: string,
  ): Prisma.DateTimeFilter | undefined {
    const from = fromRaw?.trim();
    const to = toRaw?.trim();
    if (!from && !to) return undefined;
    try {
      const range = inclusiveDateRangeUtc(from, to);
      const createdAt: Prisma.DateTimeFilter = {};
      if (range.start) createdAt.gte = range.start;
      if (range.end) createdAt.lt = range.end;
      if (Object.keys(createdAt).length === 0) return undefined;
      return createdAt;
    } catch {
      throw new BadRequestException('Período inválido');
    }
  }

  private buildVenueSearchWhere(
    query: AdminCreditGrantVenuesQueryDto,
  ): Prisma.VenueWhereInput {
    const where: Prisma.VenueWhereInput = {
      ownerArchivedAt: null,
      owner: {
        role: Role.VENUE,
        accountStatus: AccountLifecycleStatus.ACTIVE,
      },
    };
    const q = query.q?.trim();
    if (q) {
      const documentDigits = digitsOnly(q);
      const or: Prisma.VenueWhereInput[] = [
        { name: { contains: q, mode: 'insensitive' } },
        { city: { contains: q, mode: 'insensitive' } },
      ];
      if (documentDigits.length >= 4) {
        or.push({ documentDigits: { contains: documentDigits } });
      }
      where.OR = or;
    }
    const city = query.city?.trim();
    const state = query.state?.trim()?.toUpperCase();
    if (city && !state) {
      throw new BadRequestException(
        'Informe state (UF) junto com city para filtrar estabelecimentos.',
      );
    }
    if (state && !city) {
      throw new BadRequestException(
        'Informe city junto com state para filtrar estabelecimentos.',
      );
    }
    if (city && state) {
      where.city = city;
      where.state = state;
    }
    return where;
  }

  private assertIdempotentReplay(
    stored: {
      venueId: string;
      commonCredits: number;
      vipCredits: number;
    },
    venueId: string,
    commonCredits: number,
    vipCredits: number,
  ): void {
    if (
      stored.venueId !== venueId ||
      stored.commonCredits !== commonCredits ||
      stored.vipCredits !== vipCredits
    ) {
      throw new ConflictException(
        'Chave de idempotência já usada com outro payload.',
      );
    }
  }

  private grantInclude() {
    return {
      venue: {
        select: { id: true, name: true, city: true, state: true },
      },
      admin: {
        select: { id: true, name: true, email: true },
      },
    } satisfies Prisma.AdminCreditGrantInclude;
  }

  private toListItem(row: GrantRow) {
    return {
      id: row.id,
      idempotencyKey: row.idempotencyKey,
      venueId: row.venueId,
      venueName: row.venue.name,
      venueCity: row.venue.city,
      venueState: row.venue.state,
      adminId: row.adminId,
      adminName: row.admin.name,
      adminEmail: row.admin.email,
      commonCredits: row.commonCredits,
      vipCredits: row.vipCredits,
      reason: row.reason,
      balanceBefore: row.balanceBefore,
      balanceAfter: row.balanceAfter,
      vipBalanceBefore: row.vipBalanceBefore,
      vipBalanceAfter: row.vipBalanceAfter,
      createdAt: row.createdAt,
    };
  }

  private toGrantResponse(row: GrantRow, replayed: boolean) {
    return {
      ...this.toListItem(row),
      replayed,
    };
  }
}