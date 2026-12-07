import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PromoContentKind } from '../promo-push/promo-push.copy';
import { assertBannerCopyForPush } from '../promo-push/promo-push.limits';
import {
  NoopPromoPushPublisher,
  PROMO_PUSH_PUBLISHER,
  type PromoPushPublisher,
} from '../promo-push/promo-push.publisher';
import { assertUserAccountActive } from '../common/account/account-eligibility';
import {
  type BannerWithSchedules,
  claimBannerPublicationIdempotency,
  completeBannerPublicationIdempotency,
  hashBannerCreateRequest,
  normalizeBannerIdempotencyKey,
} from './banner-create-idempotency';
import { quotePublication } from './banner-quote';
import {
  normalizeVipPublicationInput,
  VipPublicationPlan,
} from '../promo-push/vip-push-timing';
import { loadOwnedVenueContext } from '../venues/venue-context';

export type AdminPublicationRequest = {
  venueId: string;
  adminUserId: string;
  creditMode: 'VENUE' | 'COURTESY';
  pushEnabled: boolean;
};

@Injectable()
export class BannersService {
  private readonly logger = new Logger(BannersService.name);
  private readonly promoPush: PromoPushPublisher;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly notifications: NotificationsService,
    @Optional()
    @Inject(PROMO_PUSH_PUBLISHER)
    promoPush?: PromoPushPublisher,
  ) {
    this.promoPush = promoPush ?? new NoopPromoPushPublisher();
  }

  async history(userId: string, activeVenueId?: string) {
    const venue = await this.requireVenueOwned(userId, activeVenueId);
    return this.prisma.banner.findMany({
      where: { venueId: venue.id },
      include: { schedules: true },
      orderBy: { createdAt: 'desc' },
    });
  }

  /** Read-only price. A VIP day costs one VIP credit and no common credit. */
  pricing() {
    return {
      creditPerDisplayDay: this.creditPerDisplayDay(),
      vipCreditPerDisplayDay: 1,
      commonCreditsPerVipDay: 0,
    };
  }

  /**
   * Soft-cancels a banner owned by the authenticated venue.
   * Credits already spent stay spent. The row is kept for audit.
   */
  async cancel(userId: string, bannerId: string) {
    const banner = await this.prisma.banner.findFirst({
      where: { id: bannerId, venue: { ownerUserId: userId } },
      include: { schedules: true },
    });
    if (!banner) {
      throw new NotFoundException('Promo��o n�o encontrada');
    }
    if (banner.status === 'CANCELLED') {
      return banner;
    }

    const updated = await this.prisma.banner.update({
      where: { id: banner.id },
      data: { status: 'CANCELLED' },
      include: { schedules: true },
    });
    try {
      await this.promoPush.skipBanner(updated.id);
    } catch {
      // A failed skip does not restore the banner. The worker checks status.
    }
    return updated;
  }

  /**
   * Creates a banner for common and VIP civil dates.
   * Omitted VIP dates keep the legacy common-only debit.
   */
  async create(
    userId: string,
    imageUrl: string,
    dates: string[],
    title?: string,
    description?: string,
    contentKind?: PromoContentKind,
    vipDates: string[] = [],
    activeVenueId?: string,
    idempotencyKeyRaw?: string,
    vipPublications?: VipPublicationPlan[],
    admin?: AdminPublicationRequest,
  ) {
    assertBannerCopyForPush(title, description);

    const now = new Date();
    const vipInput = normalizeVipPublicationInput(
      vipDates,
      vipPublications,
      now,
    );
    const quote = quotePublication({
      dates,
      vipDates: vipInput.vipDates,
      creditPerDisplayDay: this.creditPerDisplayDay(),
    });
    const timingByDate = new Map(
      vipInput.plans.map((plan) => [plan.date, plan.pushTiming]),
    );
    const venue = admin
      ? await this.requireVenueById(admin.venueId)
      : await this.requireVenueOwned(userId, activeVenueId);
    if (admin) {
      const uploaded = imageUrl.trim();
      if (uploaded) {
        imageUrl = uploaded;
      } else {
        const logo = venue.logoUrl?.trim();
        if (!logo) {
          throw new BadRequestException(
            'O estabelecimento precisa de logo para a publicação.',
          );
        }
        imageUrl = logo;
      }
    }
    const courtesy = admin?.creditMode === 'COURTESY';
    const chargeCommon = courtesy ? 0 : quote.commonCredits;
    const chargeVip = courtesy ? 0 : quote.vipCredits;
    const schedulePush = admin
      ? admin.pushEnabled && quote.vipCredits > 0
      : true;

    let resolvedIbge: number | null = null;
    try {
      resolvedIbge = await this.promoPush.resolveVenueCity(
        venue.city,
        venue.state,
      );
    } catch {
      resolvedIbge = null;
    }
    // A failed lookup must not invent a municipality. It also must not erase
    // an id already confirmed on the venue: an IBGE outage returns null too.
    const ibgeCityId = resolvedIbge ?? venue.ibgeCityId ?? null;

    if (quote.vipCredits > 0 && schedulePush && ibgeCityId == null) {
      throw new BadRequestException(
        'Publicação VIP exige município (IBGE) do estabelecimento para avisos na cidade. ' +
          'Confira cidade e UF do cadastro ou tente novamente mais tarde.',
      );
    }

    const idempotencyKey = normalizeBannerIdempotencyKey(idempotencyKeyRaw);
    if (admin && !idempotencyKey) {
      throw new BadRequestException('Informe a chave de idempotência');
    }
    const requestHash = idempotencyKey
      ? hashBannerCreateRequest({
          imageUrl,
          dates,
          vipDates: vipInput.vipDates,
          vipPublications: vipInput.plans,
          title,
          description,
          contentKind,
          ...(admin
            ? { creditMode: admin.creditMode, pushEnabled: admin.pushEnabled }
            : {}),
        })
      : undefined;

    let runSideEffects = true;
    const banner = await this.prisma.$transaction<BannerWithSchedules>(async (tx) => {
      if (idempotencyKey && requestHash) {
        const claim = await claimBannerPublicationIdempotency(tx, {
          venueId: venue.id,
          idempotencyKey,
          requestHash,
        });
        if (claim.kind === 'replay') {
          runSideEffects = false;
          return claim.banner;
        }
      }

      if (chargeCommon > 0 || chargeVip > 0) {
        const wallet = await tx.creditWallet.findUnique({
          where: { venueId: venue.id },
        });
        assertBalances(wallet, chargeCommon, chargeVip);

        const updated = await tx.creditWallet.updateMany({
          where: {
            venueId: venue.id,
            ...(chargeCommon > 0 ? { balance: { gte: chargeCommon } } : {}),
            ...(chargeVip > 0 ? { vipBalance: { gte: chargeVip } } : {}),
          },
          data: {
            ...(chargeCommon > 0
              ? { balance: { decrement: chargeCommon } }
              : {}),
            ...(chargeVip > 0 ? { vipBalance: { decrement: chargeVip } } : {}),
          },
        });
        if (updated.count === 0) {
          const latest = await tx.creditWallet.findUnique({
            where: { venueId: venue.id },
          });
          assertBalances(latest, chargeCommon, chargeVip);
          throw new BadRequestException('Saldo de créditos insuficiente');
        }
      }

      if (resolvedIbge != null && resolvedIbge !== venue.ibgeCityId) {
        await tx.venue.update({
          where: { id: venue.id },
          data: { ibgeCityId: resolvedIbge },
        });
      }

      const created = await tx.banner.create({
        data: {
          venueId: venue.id,
          imageUrl,
          title: title?.trim() || null,
          description: description?.trim() || null,
          creditsCost: chargeCommon,
          vipCreditsCost: chargeVip,
          creditMode: admin?.creditMode ?? 'VENUE',
          createdByAdminId: admin?.adminUserId ?? null,
          status: 'ACTIVE',
          contentKind: contentKind ?? null,
          schedules: {
            create: quote.days.map((day) => ({
              displayDate: parseDateOnly(day.date),
              citySnapshot: venue.city,
              ibgeCityId,
              tier: day.tier,
              vipPushTiming:
                day.tier === 'VIP'
                  ? (timingByDate.get(day.date) ?? null)
                  : null,
            })),
          },
        },
        include: { schedules: true },
      });
      for (const schedule of created.schedules) {
        if (schedule.tier !== 'VIP') continue;
        if (courtesy && !schedulePush) continue;
        const entry = await tx.vipCreditEntry.create({
          data: courtesy
            ? {
                venueId: venue.id,
                operationKey: `vip-courtesy:${schedule.id}`,
                kind: 'courtesy',
                credits: 0,
                balanceDelta: 0,
                bannerId: created.id,
                scheduleId: schedule.id,
              }
            : {
                venueId: venue.id,
                operationKey: `vip-consume:${schedule.id}`,
                kind: 'consume',
                credits: 1,
                balanceDelta: -1,
                bannerId: created.id,
                scheduleId: schedule.id,
              },
        });
        await tx.bannerSchedule.update({
          where: { id: schedule.id },
          data: { vipCreditEntryId: entry.id },
        });
        schedule.vipCreditEntryId = entry.id;
      }
      if (idempotencyKey) {
        await completeBannerPublicationIdempotency(tx, {
          venueId: venue.id,
          idempotencyKey,
          bannerId: created.id,
        });
      }
      return created;
    });

    // The credit debit and the banner are already committed. An outbox failure
    // must not refund or hide the publication. The insert is idempotent on
    // bannerScheduleId, so a later retry cannot duplicate the event or the debit.
    const schedules = banner.schedules.map((schedule, index) => {
      const dayLabel = formatScheduleDate(schedule.displayDate);
      const tier = schedule.tier ?? quote.days[index]?.tier ?? 'COMMON';
      return {
        id: schedule.id,
        displayDate: schedule.displayDate,
        ibgeCityId: schedule.ibgeCityId,
        tier,
        vipCreditEntryId: schedule.vipCreditEntryId ?? null,
        pushTiming:
          tier === 'VIP'
            ? (schedule.vipPushTiming ??
              timingByDate.get(dayLabel) ??
              null)
            : null,
      };
    });
    if (runSideEffects && schedulePush) {
      try {
        await this.promoPush.recordSchedules(this.prisma, {
          bannerId: banner.id,
          venueId: venue.id,
          contentKind: contentKind ?? null,
          now,
          schedules,
        });
      } catch {
        try {
          await this.promoPush.recordSchedules(this.prisma, {
            bannerId: banner.id,
            venueId: venue.id,
            contentKind: contentKind ?? null,
            now,
            schedules,
          });
        } catch {
          this.logger.error(`promo-push outbox failed banner=${banner.id}`);
        }
      }
    }

    if (runSideEffects) {
      try {
        await this.notifications.notifyFavoriteFollowers({
          venueId: venue.id,
          venueName: venue.name,
          bannerId: banner.id,
          promoTitle: title,
          promoDescription: description,
          contentKind: contentKind ?? null,
        });
      } catch {
        // Publishing still succeeds if inbox fan-out fails.
      }
    }

    return banner;
  }

  private creditPerDisplayDay() {
    const perDay = Number(this.config.get('CREDIT_PER_DISPLAY_DAY') ?? 1);
    return Number.isFinite(perDay) && perDay > 0 ? perDay : 1;
  }

  private async requireVenueOwned(userId: string, requestedVenueId?: string) {
    await assertUserAccountActive(this.prisma, userId);
    return loadOwnedVenueContext(this.prisma, userId, requestedVenueId);
  }

  private async requireVenueById(venueId: string) {
    const venue = await this.prisma.venue.findUnique({
      where: { id: venueId },
      include: { owner: { select: { email: true, name: true } } },
    });
    if (!venue) {
      throw new NotFoundException('Estabelecimento não encontrado');
    }
    return venue;
  }

  async createForAdmin(
    adminUserId: string,
    venueId: string,
    input: {
      imageUrl?: string;
      title: string;
      description: string;
      tier: 'COMMON' | 'VIP';
      dates: string[];
      pushEnabled: boolean;
      vipPublications?: VipPublicationPlan[];
      creditMode: 'VENUE' | 'COURTESY';
      idempotencyKey: string;
    },
  ) {
    if (input.tier === 'COMMON' && input.pushEnabled) {
      throw new BadRequestException('Push só existe em publicação VIP');
    }
    const pushEnabled = input.tier === 'VIP' && input.pushEnabled;
    return this.create(
      adminUserId,
      input.imageUrl?.trim() ?? '',
      input.tier === 'VIP' ? [] : input.dates,
      input.title,
      input.description,
      null,
      input.tier === 'VIP' ? input.dates : [],
      undefined,
      input.idempotencyKey,
      pushEnabled ? input.vipPublications : undefined,
      {
        venueId,
        adminUserId,
        creditMode: input.creditMode,
        pushEnabled,
      },
    );
  }
}

function assertBalances(
  wallet: { balance: number; vipBalance?: number | null } | null,
  commonCredits: number,
  vipCredits: number,
) {
  const commonShort =
    commonCredits > 0 && (!wallet || wallet.balance < commonCredits);
  const vipShort =
    vipCredits > 0 && (!wallet || (wallet.vipBalance ?? 0) < vipCredits);
  if (commonShort) {
    throw new BadRequestException('Saldo de créditos insuficiente');
  }
  if (vipShort) {
    throw new BadRequestException('Saldo de créditos VIP insuficiente');
  }
}

/** Parses YYYY-MM-DD as a UTC date-only value for Prisma @db.Date. */
function formatScheduleDate(value: Date): string {
  const y = value.getUTCFullYear();
  const m = (value.getUTCMonth() + 1).toString().padStart(2, '0');
  const d = value.getUTCDate().toString().padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseDateOnly(value: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value.trim());
  if (!m) {
    throw new BadRequestException(`Data inválida: ${value}`);
  }
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
}
