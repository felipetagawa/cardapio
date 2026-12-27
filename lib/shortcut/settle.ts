import { likeness } from "@/lib/orders/twin"
import type { OrderSource, QueueOrder } from "@/lib/orders/types"
import prisma from "@/lib/prisma"
import type { SnapDraft } from "./decide"
import { contactKey } from "./read"

/** Por onde o mesmo pedido pode ter entrado sem ser pelo atalho. */
export const OTHER_WAYS: OrderSource[] = ["WHATSAPP", "WEB", "PANEL"]

const RECENT_MS = 12 * 60 * 60_000

/** Um pedido acabou de entrar pela conversa: o print dele que esperava na faixa não tem mais o que fazer. */
export async function settlePrints(order: QueueOrder, names: (string | null)[], now: Date): Promise<void> {
  const held = await prisma.shortcutRead.findMany({ where: { status: "HELD", createdAt: { gte: new Date(now.getTime() - RECENT_MS) } } })
  const done = held.filter((row) => {
    const draft = row.draft as SnapDraft | null
    // Com alguma dúvida (áudio, parte cortada), o print pode ter mais do que entrou.
    if (!draft || row.missing.length > 0 || draft.warnings?.some((w) => w === "audio" || w === "photo" || w === "media")) return false
    const key = contactKey(row.contactTitle)
    const phone = key?.startsWith("tel:") ? key.slice(4) : null
    return likeness({ ...draft.order, phone, names: [phone ? null : row.contactTitle, draft.name] }, { ...order, phone: order.customerPhone, names: [order.customerName, ...names] }) === "same"
  })
  if (done.length > 0) await prisma.shortcutRead.updateMany({ where: { id: { in: done.map((r) => r.id) }, status: "HELD" }, data: { status: "CLOSED", orderId: order.id } })
}
