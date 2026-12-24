-- AlterTable
ALTER TABLE "StoreSetting" ADD COLUMN     "snapAutoLaunch" BOOLEAN NOT NULL DEFAULT true;

-- CreateTable
CREATE TABLE "ShortcutKey" (
    "id" TEXT NOT NULL,
    "deviceId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastUsedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),

    CONSTRAINT "ShortcutKey_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShortcutRead" (
    "id" SERIAL NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deviceId" TEXT NOT NULL,
    "imageHash" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'READING',
    "contactKey" TEXT,
    "contactTitle" TEXT,
    "text" TEXT,
    "draft" JSONB,
    "missing" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "notice" TEXT,
    "orderId" INTEGER,

    CONSTRAINT "ShortcutRead_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ShortcutKey_tokenHash_key" ON "ShortcutKey"("tokenHash");

-- CreateIndex
CREATE INDEX "ShortcutKey_deviceId_idx" ON "ShortcutKey"("deviceId");

-- CreateIndex
CREATE UNIQUE INDEX "ShortcutRead_imageHash_key" ON "ShortcutRead"("imageHash");

-- CreateIndex
CREATE INDEX "ShortcutRead_contactKey_createdAt_idx" ON "ShortcutRead"("contactKey", "createdAt");

-- CreateIndex
CREATE INDEX "ShortcutRead_status_createdAt_idx" ON "ShortcutRead"("status", "createdAt");

-- AddForeignKey
ALTER TABLE "ShortcutKey" ADD CONSTRAINT "ShortcutKey_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "Device"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShortcutRead" ADD CONSTRAINT "ShortcutRead_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE SET NULL ON UPDATE CASCADE;

