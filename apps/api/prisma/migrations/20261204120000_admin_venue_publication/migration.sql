-- Admin publications: who created the banner and whether the venue wallet was charged.
CREATE TYPE "BannerCreditMode" AS ENUM ('VENUE', 'COURTESY');

ALTER TABLE "Banner" ADD COLUMN "creditMode" "BannerCreditMode" NOT NULL DEFAULT 'VENUE';
ALTER TABLE "Banner" ADD COLUMN "createdByAdminId" TEXT;

CREATE INDEX "Banner_createdByAdminId_idx" ON "Banner"("createdByAdminId");

ALTER TABLE "Banner" ADD CONSTRAINT "Banner_createdByAdminId_fkey"
  FOREIGN KEY ("createdByAdminId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
