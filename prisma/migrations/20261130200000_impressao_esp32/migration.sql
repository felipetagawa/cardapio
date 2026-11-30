-- CreateEnum
CREATE TYPE "PrintJobKind" AS ENUM ('NEW', 'CHANGED', 'COPY', 'CANCELED', 'TEST');

-- CreateEnum
CREATE TYPE "PrintJobStatus" AS ENUM ('PENDING', 'PRINTING', 'PRINTED', 'CHECK', 'FAILED', 'DISCARDED');

-- AlterTable
ALTER TABLE "StoreSetting" ADD COLUMN     "autoPrint" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "stationCodeExpiresAt" TIMESTAMP(3),
ADD COLUMN     "stationCodeFailures" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "stationCodeHash" TEXT;

-- CreateTable
CREATE TABLE "PrintJob" (
    "id" SERIAL NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "orderId" INTEGER,
    "openOrderId" INTEGER,
    "businessDay" TEXT NOT NULL,
    "kind" "PrintJobKind" NOT NULL,
    "manual" BOOLEAN NOT NULL DEFAULT false,
    "status" "PrintJobStatus" NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "notBefore" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "stationId" TEXT,
    "claimedAt" TIMESTAMP(3),
    "leaseUntil" TIMESTAMP(3),
    "doneAt" TIMESTAMP(3),
    "reason" TEXT,
    "snapshot" JSONB,

    CONSTRAINT "PrintJob_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PrintStation" (
    "id" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMP(3),
    "firmware" TEXT,
    "wifiRssi" INTEGER,
    "uptimeS" INTEGER,
    "printerConnected" BOOLEAN NOT NULL DEFAULT false,
    "printerState" TEXT,
    "lastError" TEXT,

    CONSTRAINT "PrintStation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PrintJob_openOrderId_key" ON "PrintJob"("openOrderId");

-- CreateIndex
CREATE INDEX "PrintJob_status_notBefore_idx" ON "PrintJob"("status", "notBefore");

-- CreateIndex
CREATE INDEX "PrintJob_orderId_idx" ON "PrintJob"("orderId");

-- CreateIndex
CREATE UNIQUE INDEX "PrintStation_tokenHash_key" ON "PrintStation"("tokenHash");

-- AddForeignKey
ALTER TABLE "PrintJob" ADD CONSTRAINT "PrintJob_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

