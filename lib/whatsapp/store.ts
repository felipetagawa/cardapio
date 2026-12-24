import { Prisma, type WaConversation, type WaMessage } from "@prisma/client"
import prisma, { TX_OPTIONS } from "@/lib/prisma"
import { isYes, type ChatMessage, type Sent } from "./messages"
import type { Failure, Incoming } from "./provider"
import { QUIET_MS } from "./step"

// O que fica gravado de cada conversa. Um contato tem uma conversa; `windowAfterId` separa o pedido
// atual dos anteriores.

/**
 * IDLE nada a fazer · READING chegou mensagem, ainda não lida · ASKING perguntei e espero o cliente · READY pedido
 * montado, esperando confirmação · NEEDS_YOU só o Felipe resolve · PAUSED o Felipe assumiu · DONE lançado
 */
export type WaState = "IDLE" | "READING" | "ASKING" | "READY" | "NEEDS_YOU" | "PAUSED" | "DONE"

/** Motivo de quem só espera um dado que falta (o resto da conversa está em ordem). */
export const MISSING_INFO = "Falta informação."

/** Sem mensagem por este tempo, a próxima começa um pedido novo. */
const NEW_ORDER_AFTER_MS = 3 * 60 * 60_000
/** As conversas são apagadas depois disto. */
const KEEP_MS = 30 * 24 * 60 * 60_000

/** O que vai para o log de um erro: nada de `message`, que no Prisma pode trazer o texto da conversa. */
export function errorInfo(e: unknown): { name: string; code?: unknown; at?: string } {
  if (!(e instanceof Error)) return { name: typeof e }
  const at = e.stack?.split("\n").filter((l) => l.trim().startsWith("at ")).slice(0, 4).map((l) => l.trim()).join(" < ")
  return { name: e.name, ...("code" in e ? { code: e.code } : {}), ...(at ? { at } : {}) }
}

/** Os campos que valem só para o pedido em andamento, zerados quando ele acaba. */
export const FRESH = { orderSeq: { increment: 1 }, resumeAfterId: 0, reads: 0, failures: 0, draft: Prisma.DbNull, question: null, reason: null } as const

/**
 * Grava uma mensagem do cliente e marca a conversa para ser lida depois do silêncio. A Meta pode
 * entregar a mesma mensagem mais de uma vez: a repetida devolve null.
 */
export async function saveIncoming(m: Incoming, now: Date): Promise<number | null> {
  return prisma.$transaction(async (tx) => {
    // Cliente novo mandando várias mensagens juntas: a primeira cria a conversa, as outras a encontram.
    // (O `upsert` do Prisma falha nessa corrida.)
    await tx.waConversation.createMany({ data: [{ contact: m.contact, phone: m.phone, name: m.name, lastMessageAt: now }], skipDuplicates: true })
    // Duas mensagens da mesma pessoa ao mesmo tempo entram uma de cada vez.
    await tx.$queryRaw`SELECT id FROM "WaConversation" WHERE contact = ${m.contact} FOR UPDATE`
    const c = await tx.waConversation.findUniqueOrThrow({ where: { contact: m.contact } })
    const id = c.id
    if (await tx.waMessage.findUnique({ where: { waId: m.waId }, select: { id: true } })) return null

    // Reação só interessa quando é um 👍 na última mensagem (o resumo).
    if (m.reactionTo !== null) {
      const last = await tx.waMessage.findUnique({ where: { waId: m.reactionTo }, select: { id: true, from: true } })
      if (!isYes(m.text) || last?.from !== "system" || last.id !== c.lastMessageId) return null
    }

    await append(tx, c, m, "client", now)
    return id
  }, TX_OPTIONS)
}

/**
 * O que a loja escreveu no celular. Só em conversa que um cliente já começou: aviso para muita gente
 * ou assunto particular da loja não vira conversa aqui.
 */
export async function saveShopMessage(m: Incoming, now: Date): Promise<number | null> {
  return prisma.$transaction(async (tx) => {
    const found = await tx.waConversation.findFirst({ where: { OR: [{ contact: m.contact }, ...(m.phone ? [{ phone: m.phone }] : [])] }, select: { id: true } })
    if (!found) return null
    await tx.$queryRaw`SELECT id FROM "WaConversation" WHERE id = ${found.id} FOR UPDATE`
    if (await tx.waMessage.findUnique({ where: { waId: m.waId }, select: { id: true } })) return null
    await append(tx, await tx.waConversation.findUniqueOrThrow({ where: { id: found.id } }), { ...m, name: null }, "shop", now)
    return found.id
  }, TX_OPTIONS)
}

/** Põe a mensagem no fim da conversa, já travada, e marca a leitura para depois do silêncio. */
async function append(tx: Prisma.TransactionClient, c: WaConversation, m: Incoming, from: "client" | "shop", now: Date): Promise<void> {
  const created = await tx.waMessage.create({
    data: { conversationId: c.id, waId: m.waId, from, text: m.text, media: m.media, at: now, sentAt: m.sentAt },
  })
  const newOrder = c.lastMessageId > c.windowAfterId && now.getTime() - c.lastMessageAt.getTime() > NEW_ORDER_AFTER_MS
  await tx.waConversation.update({
    where: { id: c.id },
    data: {
      ...(newOrder ? { ...FRESH, windowAfterId: c.lastMessageId } : {}),
      phone: m.phone ?? c.phone,
      name: m.name ?? c.name,
      state: "READING" satisfies WaState,
      failures: 0,
      lastMessageId: created.id,
      lastMessageAt: now,
      dueAt: new Date(now.getTime() + QUIET_MS),
    },
  })
}

/** Resposta nossa que o WhatsApp avisou que não entregou. */
export async function saveFailure(f: Failure): Promise<void> {
  const message = await prisma.waMessage.findUnique({ where: { waId: f.waId } })
  if (!message || message.from !== "system" || message.status === "FAILED") return
  await prisma.waMessage.update({ where: { id: message.id }, data: { status: "FAILED" } })
  // Se a conversa já andou, o aviso não interessa mais.
  await prisma.waConversation.updateMany({
    where: { id: message.conversationId, lastMessageId: message.id },
    data: { state: "NEEDS_YOU" satisfies WaState, reason: `A resposta não chegou no cliente. ${f.reason}`, dueAt: null },
  })
}

/** Só grava se nada mudou desde a leitura: nem mensagem nova, nem pedido lançado. */
export async function commit(c: Pick<WaConversation, "id" | "lastMessageId" | "orderSeq">, data: Prisma.WaConversationUpdateManyMutationInput): Promise<boolean> {
  const { count } = await prisma.waConversation.updateMany({ where: { id: c.id, lastMessageId: c.lastMessageId, orderSeq: c.orderSeq }, data })
  return count === 1
}

/** Termina o pedido atual (lançado ou descartado). Mensagem que chegou depois de `seen` fica para o próximo. */
export async function closeOrder(c: Pick<WaConversation, "id" | "orderSeq">, seen: number, orderId: number | null): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const { count } = await tx.waConversation.updateMany({
      where: { id: c.id, orderSeq: c.orderSeq },
      data: { ...FRESH, windowAfterId: seen, ...(orderId === null ? {} : { lastOrderId: orderId }) },
    })
    if (count === 0) return
    await tx.waConversation.updateMany({
      where: { id: c.id, lastMessageId: { lte: seen } },
      data: { state: (orderId === null ? "IDLE" : "DONE") satisfies WaState, dueAt: null },
    })
  }, TX_OPTIONS)
}

/** Como a mensagem aparece na conversa: o arquivo não é guardado, só o que era. */
export const shownText = (m: Pick<WaMessage, "text" | "media">) => [m.media ? `[${m.media}]` : "", m.text].filter(Boolean).join(" ")

/** Figurinha não leva nada do pedido: vale como um "obrigado". */
const blocksReading = (m: WaMessage) => m.media !== null && m.media !== "figurinha"

export function toChatMessage(m: WaMessage): ChatMessage {
  return {
    from: m.from as ChatMessage["from"],
    text: blocksReading(m) ? shownText(m) : m.text,
    at: m.at.getTime(),
    ...(blocksReading(m) ? { media: true } : {}),
    ...(m.sent ? { sent: m.sent as unknown as Sent } : {}),
  }
}

export async function purgeOld(now: Date): Promise<void> {
  const before = new Date(now.getTime() - KEEP_MS)
  await prisma.waMessage.deleteMany({ where: { at: { lt: before } } })
  await prisma.waConversation.deleteMany({ where: { lastMessageAt: { lt: before } } })
}
