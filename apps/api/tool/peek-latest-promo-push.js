require('dotenv').config();
const { PrismaClient } = require('@prisma/client');

async function main() {
  const p = new PrismaClient();
  try {
    const events = await p.promoPushEvent.findMany({
      orderBy: { createdAt: 'desc' },
      take: 5,
      select: {
        id: true,
        status: true,
        targetedUsers: true,
        targetedTokens: true,
        sentCount: true,
        failedCount: true,
        skippedCount: true,
        sentAt: true,
        createdAt: true,
        availableAt: true,
        bannerId: true,
        ibgeCityId: true,
        bannerSchedule: {
          select: {
            tier: true,
            displayDate: true,
            banner: { select: { title: true, venue: { select: { name: true } } } },
          },
        },
        _count: {
          select: {
            deliveries: true,
          },
        },
      },
    });
    const byStatus = await p.promoPushDelivery.groupBy({
      by: ['status'],
      where: { eventId: events[0]?.id },
      _count: true,
    });
    console.log(JSON.stringify({ events, latestDeliveryBreakdown: byStatus }, null, 2));
  } finally {
    await p.$disconnect();
  }
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});