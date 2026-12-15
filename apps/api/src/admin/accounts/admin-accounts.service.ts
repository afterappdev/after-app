import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AccountLifecycleStatus, Prisma, Role } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AdminPurgeStrategy, UsersService } from '../../users/users.service';
import {
  consumerTotals,
  countUsersByAgeBand,
  countVenuesByCategory,
  listConsumerCityLocations,
} from '../aggregates';
import { paginate, paginationMeta } from '../pagination';
import { legacyPrimaryVenueId } from '../../venues/venue-auth-payload';
import { AdminAccountsQueryDto } from './admin-accounts.query';
import { AdminAccountsStatsQueryDto } from './admin-accounts.stats.query';

const CONSUMER_ROLES: Role[] = [Role.USER, Role.VENUE];

function textOrNull(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

function phoneFromContacts(contacts: Prisma.JsonValue | null): string | null {
  if (!contacts || typeof contacts !== 'object' || Array.isArray(contacts)) {
    return null;
  }
  const phone = (contacts as { phone?: unknown }).phone;
  return typeof phone === 'string' ? textOrNull(phone) : null;
}

@Injectable()
export class AdminAccountsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly users: UsersService,
  ) {}

  async cities() {
    return { items: await listConsumerCityLocations(this.prisma) };
  }

  async list(query: AdminAccountsQueryDto) {
    const { page, limit, skip } = paginate(query.page, query.limit);
    if (query.role === 'VENUE') {
      return this.listVenueEstablishments(query, page, limit, skip);
    }
    const where = this.buildWhere(query);

    const [total, rows] = await this.prisma.$transaction([
      this.prisma.user.count({ where }),
      this.prisma.user.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          state: true,
          city: true,
          createdAt: true,
          avatarUrl: true,
          ageBand: true,
          ownedVenues: {
            orderBy: { createdAt: 'asc' },
            take: 1,
            select: {
              id: true,
              name: true,
              category: true,
              logoUrl: true,
              contacts: true,
            },
          },
        },
      }),
    ]);

    return {
      items: rows.map((user) => {
        const primary = user.ownedVenues[0];
        return {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
          state: user.state,
          city: user.city,
          createdAt: user.createdAt,
          avatarUrl: user.avatarUrl,
          ageBand: user.ageBand,
          venueId: primary?.id ?? null,
          venueName: primary?.name ?? null,
          venueCategory: textOrNull(primary?.category),
          venueLogoUrl: primary?.logoUrl ?? null,
          contactPhone: phoneFromContacts(primary?.contacts ?? null),
        };
      }),
      ...paginationMeta(page, limit, total),
    };
  }

  private async listVenueEstablishments(
    query: AdminAccountsQueryDto,
    page: number,
    limit: number,
    skip: number,
  ) {
    const where = this.buildVenueWhere(query);
    const [total, venues] = await this.prisma.$transaction([
      this.prisma.venue.count({ where }),
      this.prisma.venue.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
        select: {
          id: true,
          name: true,
          category: true,
          logoUrl: true,
          contacts: true,
          city: true,
          state: true,
          createdAt: true,
          owner: {
            select: {
              id: true,
              name: true,
              email: true,
              role: true,
              avatarUrl: true,
              createdAt: true,
            },
          },
        },
      }),
    ]);

    return {
      items: venues.map((venue) => ({
        id: venue.owner.id,
        name: venue.owner.name,
        email: venue.owner.email,
        role: venue.owner.role,
        state: venue.state,
        city: venue.city,
        createdAt: venue.createdAt,
        avatarUrl: venue.owner.avatarUrl,
        ageBand: null,
        venueId: venue.id,
        venueName: venue.name,
        venueCategory: textOrNull(venue.category),
        venueLogoUrl: venue.logoUrl,
        contactPhone: phoneFromContacts(venue.contacts),
      })),
      ...paginationMeta(page, limit, total),
    };
  }

  async getById(id: string) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        state: true,
        city: true,
        avatarUrl: true,
        ageBand: true,
        createdAt: true,
        updatedAt: true,
        ownedVenues: {
          orderBy: { createdAt: 'asc' },
          select: {
            id: true,
            name: true,
            description: true,
            category: true,
            city: true,
            state: true,
            logoUrl: true,
            coverUrl: true,
            createdAt: true,
            wallet: { select: { balance: true, vipBalance: true } },
          },
        },
      },
    });

    if (!user || user.role === Role.ADMIN) {
      throw new NotFoundException('Conta não encontrada');
    }

    return {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      state: user.state,
      city: user.city,
      avatarUrl: user.avatarUrl,
      ageBand: user.ageBand,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
      venue: (() => {
        const primaryId = legacyPrimaryVenueId(user.ownedVenues);
        const primary = user.ownedVenues.find((v) => v.id === primaryId);
        return primary
          ? {
              id: primary.id,
              name: primary.name,
              description: primary.description,
              category: primary.category,
              city: primary.city,
              state: primary.state,
              logoUrl: primary.logoUrl,
              coverUrl: primary.coverUrl,
              createdAt: primary.createdAt,
              creditBalance: primary.wallet?.balance ?? 0,
              vipCreditBalance: primary.wallet?.vipBalance ?? 0,
            }
          : null;
      })(),
      venues: user.ownedVenues.map((v) => ({
        id: v.id,
        name: v.name,
        city: v.city,
        state: v.state,
        createdAt: v.createdAt,
        creditBalance: v.wallet?.balance ?? 0,
        vipCreditBalance: v.wallet?.vipBalance ?? 0,
        logoUrl: v.logoUrl,
      })),
    };
  }

  async stats(query: AdminAccountsStatsQueryDto) {
    const totals = await consumerTotals(this.prisma);
    const city = query.city?.trim();
    const state = query.state?.trim()?.toUpperCase();

    const usersByAgeBand = await countUsersByAgeBand(this.prisma, {});
    const venuesByCategory = await countVenuesByCategory(this.prisma);

    let cityScope: {
      city: string;
      state: string;
      users: number;
      venues: number;
      usersByAgeBand: Awaited<ReturnType<typeof countUsersByAgeBand>>;
      venuesByCategory: Awaited<ReturnType<typeof countVenuesByCategory>>;
    } | null = null;

    if (city && state) {
      const [users, venues] = await Promise.all([
        this.prisma.user.count({
          where: { role: Role.USER, city, state },
        }),
        this.prisma.venue.count({ where: { city, state } }),
      ]);
      cityScope = {
        city,
        state,
        users,
        venues,
        usersByAgeBand: await countUsersByAgeBand(this.prisma, { city, state }),
        venuesByCategory: await countVenuesByCategory(this.prisma, city, state),
      };
    }

    return {
      totals,
      usersByAgeBand,
      venuesByCategory,
      cityScope,
    };
  }

  async convertVenueToUser(id: string) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        role: true,
        systemAccount: true,
        accountStatus: true,
        ownedVenues: {
          select: {
            id: true,
            _count: {
              select: {
                purchases: true,
                banners: true,
                reviews: true,
                adminCreditGrants: true,
                creditObligations: true,
                creditLedgerEntries: true,
                couponRedemptions: true,
                vipCreditEntries: true,
                venueClaims: true,
              },
            },
          },
        },
      },
    });
    if (!user || user.role === Role.ADMIN) {
      throw new NotFoundException('Conta não encontrada');
    }
    if (user.systemAccount) {
      throw new BadRequestException('Conta interna não pode ser convertida.');
    }
    if (user.role !== Role.VENUE) {
      throw new BadRequestException(
        'Só uma conta de estabelecimento pode virar usuário comum.',
      );
    }
    if (user.accountStatus !== AccountLifecycleStatus.ACTIVE) {
      throw new BadRequestException(
        'Conta em exclusão não pode ser convertida.',
      );
    }
    const busy = user.ownedVenues.some((venue) =>
      Object.values(venue._count).some((count) => count > 0),
    );
    if (busy) {
      throw new BadRequestException(
        'Esta conta já operou como estabelecimento. A conversão fica só para o cadastro feito por engano, ainda sem compras, publicações, avaliações ou créditos movimentados.',
      );
    }

    const venueIds = user.ownedVenues.map((venue) => venue.id);
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: user.id },
        data: {
          role: Role.USER,
          activeVenueId: null,
          sessionInvalidatedAt: new Date(),
          sessionVersion: { increment: 1 },
        },
      });
      if (venueIds.length > 0) {
        await tx.venue.deleteMany({
          where: { id: { in: venueIds }, ownerUserId: user.id },
        });
      }
    });

    return this.getById(id);
  }

  async remove(id: string, strategy: AdminPurgeStrategy = 'hard') {
    const user = await this.prisma.user.findUnique({
      where: { id },
      select: { id: true, role: true },
    });
    if (!user) {
      throw new NotFoundException('Conta não encontrada');
    }
    if (user.role === Role.ADMIN) {
      throw new BadRequestException(
        'Conta administrativa não pode ser excluída.',
      );
    }

    const result = await this.users.purgeAccountPermanently(id, {
      strategy,
      auditSource: 'admin',
    });
    return { success: true, outcome: result.outcome };
  }

  private buildVenueWhere(
    query: AdminAccountsQueryDto,
  ): Prisma.VenueWhereInput {
    const where: Prisma.VenueWhereInput = {
      owner: { role: Role.VENUE },
    };
    const q = query.q?.trim();
    if (q) {
      where.OR = [
        { name: { contains: q, mode: 'insensitive' } },
        { owner: { name: { contains: q, mode: 'insensitive' } } },
        { owner: { email: { contains: q, mode: 'insensitive' } } },
      ];
    }
    const city = query.city?.trim();
    const state = query.state?.trim()?.toUpperCase();
    if (city && !state) {
      throw new BadRequestException(
        'Informe state (UF) junto com city para filtrar contas.',
      );
    }
    if (state && !city) {
      throw new BadRequestException(
        'Informe city junto com state para filtrar contas.',
      );
    }
    if (city && state) {
      where.city = city;
      where.state = state;
    }
    return where;
  }

  private buildWhere(query: AdminAccountsQueryDto): Prisma.UserWhereInput {
    const where: Prisma.UserWhereInput = {
      role: query.role ? { equals: query.role } : { in: CONSUMER_ROLES },
    };
    const q = query.q?.trim();
    if (q) {
      where.OR = [
        { name: { contains: q, mode: 'insensitive' } },
        { email: { contains: q, mode: 'insensitive' } },
        {
          ownedVenues: {
            some: { name: { contains: q, mode: 'insensitive' } },
          },
        },
      ];
    }
    this.applyCityStateFilter(where, query.city, query.state);
    return where;
  }

  private applyCityStateFilter(
    where: Prisma.UserWhereInput,
    cityRaw?: string,
    stateRaw?: string,
  ): void {
    const city = cityRaw?.trim();
    const state = stateRaw?.trim()?.toUpperCase();
    if (city && !state) {
      throw new BadRequestException(
        'Informe state (UF) junto com city para filtrar contas.',
      );
    }
    if (state && !city) {
      throw new BadRequestException(
        'Informe city junto com state para filtrar contas.',
      );
    }
    if (city && state) {
      where.city = city;
      where.state = state;
    }
  }
}
