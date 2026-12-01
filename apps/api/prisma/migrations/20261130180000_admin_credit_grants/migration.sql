-- CreateTable
CREATE TABLE "AdminCreditGrant" (
    "id" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "venueId" TEXT NOT NULL,
    "adminId" TEXT NOT NULL,
    "commonCredits" INTEGER NOT NULL DEFAULT 0,
    "vipCredits" INTEGER NOT NULL DEFAULT 0,
    "reason" TEXT NOT NULL,
    "balanceBefore" INTEGER NOT NULL,
    "balanceAfter" INTEGER NOT NULL,
    "vipBalanceBefore" INTEGER NOT NULL,
    "vipBalanceAfter" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AdminCreditGrant_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AdminCreditGrant_idempotencyKey_key" ON "AdminCreditGrant"("idempotencyKey");

-- CreateIndex
CREATE INDEX "AdminCreditGrant_venueId_createdAt_idx" ON "AdminCreditGrant"("venueId", "createdAt");

-- CreateIndex
CREATE INDEX "AdminCreditGrant_adminId_createdAt_idx" ON "AdminCreditGrant"("adminId", "createdAt");

-- CreateIndex
CREATE INDEX "AdminCreditGrant_createdAt_idx" ON "AdminCreditGrant"("createdAt");

-- AddForeignKey
ALTER TABLE "AdminCreditGrant" ADD CONSTRAINT "AdminCreditGrant_venueId_fkey" FOREIGN KEY ("venueId") REFERENCES "Venue"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AdminCreditGrant" ADD CONSTRAINT "AdminCreditGrant_adminId_fkey" FOREIGN KEY ("adminId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;