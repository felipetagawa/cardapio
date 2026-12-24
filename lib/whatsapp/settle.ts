import type { QueueOrder } from "@/lib/orders/types"
import { likeness } from "@/lib/orders/twin"
import prisma from "@/lib/prisma"
import type { Draft } from "./draft"
import { closeOrder, commit, MISSING_INFO, type WaState } from "./store"

const RECENT_MS = 12 * 60 * 60_000

export const LOOKS_LIKE = (number: number) => `Parece o nº ${number}, que entrou pelo print. Confira antes de lançar.`

/**
 * Um pedido acabou de entrar pelo print: a conversa que esperava por ele sai da lista, com o número.
 * Se é parecido mas não igual, quem decide é uma pessoa.
 */
export async function settleConversations(order: QueueOrder, now: Date): Promise<void> {
  const open = await prisma.waConversation.findMany({
    where: { state: { in: ["READY", "ASKING", "NEEDS_YOU"] satisfies WaState[] }, lastMessageAt: { gte: new Date(now.getTime() - RECENT_MS) } },
  })
  for (const c of open) {
    const draft = c.draft as Draft | null
    if (!draft) continue
    const kind = likeness({ ...draft.order, phone: c.phone, names: [draft.name, c.name] }, { ...order, phone: order.customerPhone, names: [order.customerName] })
    if (!kind) continue
    // Cancelamento, reclamação ou áudio: continua esperando uma pessoa ler.
    if (c.state === "NEEDS_YOU" && c.reason !== MISSING_INFO) continue
    if (kind === "same" && draft.missing.length === 0) await closeOrder(c, c.lastMessageId, order.id)
    else if (c.state !== "NEEDS_YOU") await commit(c, { state: "NEEDS_YOU" satisfies WaState, reason: LOOKS_LIKE(order.number), dueAt: null })
  }
}
