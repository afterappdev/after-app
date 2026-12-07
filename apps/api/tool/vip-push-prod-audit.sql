BEGIN READ ONLY;

SELECT json_build_object(
  'queried_at_utc', now() AT TIME ZONE 'UTC',
  'latest_event', (
    SELECT row_to_json(x) FROM (
      SELECT
        e.id AS event_id,
        e.status,
        e."bannerId" AS banner_id,
        e."targetedTokens" AS targeted_tokens,
        e."targetedUsers" AS targeted_users,
        e."sentCount" AS sent_count,
        e."skippedCount" AS skipped_count,
        e."failedCount" AS failed_count,
        to_char(e."createdAt" AT TIME ZONE 'America/Sao_Paulo', 'YYYY-MM-DD HH24:MI:SS') AS created_at_sp,
        to_char(e."availableAt" AT TIME ZONE 'America/Sao_Paulo', 'YYYY-MM-DD HH24:MI:SS') AS available_at_sp,
        to_char(e."sentAt" AT TIME ZONE 'America/Sao_Paulo', 'YYYY-MM-DD HH24:MI:SS') AS sent_at_sp,
        b.title AS banner_title,
        v.name AS venue_name,
        e."ibgeCityId" AS ibge_city_id,
        bs.tier AS schedule_tier,
        to_char(bs."displayDate", 'YYYY-MM-DD') AS display_date
      FROM "PromoPushEvent" e
      JOIN "Banner" b ON b.id = e."bannerId"
      JOIN "Venue" v ON v.id = e."venueId"
      JOIN "BannerSchedule" bs ON bs.id = e."bannerScheduleId"
      ORDER BY e."createdAt" DESC
      LIMIT 1
    ) x
  ),
  'last_completed_event', (
    SELECT row_to_json(x) FROM (
      SELECT
        e.id AS event_id,
        e.status,
        e."bannerId" AS banner_id,
        e."targetedTokens" AS targeted_tokens,
        e."sentCount" AS sent_count,
        e."skippedCount" AS skipped_count,
        e."failedCount" AS failed_count,
        to_char(e."sentAt" AT TIME ZONE 'America/Sao_Paulo', 'YYYY-MM-DD HH24:MI:SS') AS sent_at_sp,
        b.title AS banner_title,
        v.name AS venue_name
      FROM "PromoPushEvent" e
      JOIN "Banner" b ON b.id = e."bannerId"
      JOIN "Venue" v ON v.id = e."venueId"
      JOIN "BannerSchedule" bs ON bs.id = e."bannerScheduleId"
      WHERE e.status = 'SENT'
      ORDER BY COALESCE(e."sentAt", e."updatedAt") DESC
      LIMIT 1
    ) x
  ),
  'latest_vip_schedule', (
    SELECT row_to_json(x) FROM (
      SELECT
        bs.id AS schedule_id,
        bs.tier,
        to_char(bs."displayDate", 'YYYY-MM-DD') AS display_date,
        to_char(b."createdAt" AT TIME ZONE 'America/Sao_Paulo', 'YYYY-MM-DD HH24:MI:SS') AS banner_created_at_sp,
        b.id AS banner_id,
        b.title AS banner_title,
        v.name AS venue_name,
        (SELECT COUNT(*)::int FROM "PromoPushEvent" pe WHERE pe."bannerScheduleId" = bs.id) AS promo_event_count
      FROM "BannerSchedule" bs
      JOIN "Banner" b ON b.id = bs."bannerId"
      JOIN "Venue" v ON v.id = b."venueId"
      WHERE bs.tier = 'VIP'
      ORDER BY b."createdAt" DESC, bs."displayDate" DESC
      LIMIT 1
    ) x
  ),
  'delivery_metrics_latest', (
    SELECT row_to_json(x) FROM (
      SELECT
        COUNT(*) FILTER (WHERE d.status = 'SENT')::int AS delivery_sent_rows,
        COUNT(DISTINCT d."userId") FILTER (WHERE d.status = 'SENT')::int AS unique_users_sent,
        COUNT(*) FILTER (WHERE d.status = 'INVALID')::int AS delivery_invalid_rows,
        COUNT(*) FILTER (WHERE d.status = 'CLAIMED')::int AS delivery_claimed_rows
      FROM "PromoPushDelivery" d
      WHERE d."eventId" = (
        SELECT e.id FROM "PromoPushEvent" e ORDER BY e."createdAt" DESC LIMIT 1
      )
    ) x
  ),
  'delivery_metrics_last_completed', (
    SELECT row_to_json(x) FROM (
      SELECT
        e.id AS event_id,
        COUNT(*) FILTER (WHERE d.status = 'SENT')::int AS delivery_sent_rows,
        COUNT(DISTINCT d."userId") FILTER (WHERE d.status = 'SENT')::int AS unique_users_sent
      FROM "PromoPushEvent" e
      LEFT JOIN "PromoPushDelivery" d ON d."eventId" = e.id
      WHERE e.status = 'SENT'
      GROUP BY e.id
      ORDER BY MAX(COALESCE(e."sentAt", e."updatedAt")) DESC
      LIMIT 1
    ) x
  )
) AS payload;

COMMIT;