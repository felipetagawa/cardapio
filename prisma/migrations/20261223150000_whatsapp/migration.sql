-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "sourceRef" TEXT;

-- AlterTable
ALTER TABLE "StoreSetting" ADD COLUMN     "waClientConfirms" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "waReplies" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "WaConversation" (
    "id" SERIAL NOT NULL,
    "contact" TEXT NOT NULL,
    "phone" TEXT,
    "name" TEXT,
    "state" TEXT NOT NULL DEFAULT 'IDLE',
    "reason" TEXT,
    "question" TEXT,
    "draft" JSONB,
    "orderSeq" INTEGER NOT NULL DEFAULT 1,
    "windowAfterId" INTEGER NOT NULL DEFAULT 0,
    "resumeAfterId" INTEGER NOT NULL DEFAULT 0,
    "lastMessageId" INTEGER NOT NULL DEFAULT 0,
    "lastMessageAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reads" INTEGER NOT NULL DEFAULT 0,
    "failures" INTEGER NOT NULL DEFAULT 0,
    "dueAt" TIMESTAMP(3),
    "lockedUntil" TIMESTAMP(3),
    "lastOrderId" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WaConversation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WaMessage" (
    "id" SERIAL NOT NULL,
    "conversationId" INTEGER NOT NULL,
    "waId" TEXT,
    "from" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "media" TEXT,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sentAt" TIMESTAMP(3),
    "sent" JSONB,
    "status" TEXT,

    CONSTRAINT "WaMessage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "WaConversation_contact_key" ON "WaConversation"("contact");

-- CreateIndex
CREATE INDEX "WaConversation_dueAt_idx" ON "WaConversation"("dueAt");

-- CreateIndex
CREATE INDEX "WaConversation_lastMessageAt_idx" ON "WaConversation"("lastMessageAt");

-- CreateIndex
CREATE UNIQUE INDEX "WaMessage_waId_key" ON "WaMessage"("waId");

-- CreateIndex
CREATE INDEX "WaMessage_conversationId_id_idx" ON "WaMessage"("conversationId", "id");

-- CreateIndex
CREATE INDEX "WaMessage_at_idx" ON "WaMessage"("at");

-- CreateIndex
CREATE UNIQUE INDEX "Order_sourceRef_key" ON "Order"("sourceRef");

-- AddForeignKey
ALTER TABLE "WaConversation" ADD CONSTRAINT "WaConversation_lastOrderId_fkey" FOREIGN KEY ("lastOrderId") REFERENCES "Order"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WaMessage" ADD CONSTRAINT "WaMessage_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "WaConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

