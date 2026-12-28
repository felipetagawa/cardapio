import type { Prisma } from "@prisma/client"
import prisma from "@/lib/prisma"
import type { PaymentMethod } from "@/lib/domain/format"
import { amountIn, PAY_FILTERS, type PayFilter } from "@/lib/domain/payment"
import type { Stage } from "@/lib/domain/stage"
import type { QueueOrder } from "./types"

export const orderInclude = {
  items: {
    orderBy: { id: "asc" },
    include: { product: { include: { category: true } }, extras: { include: { extra: true } } },
  },
  changes: { orderBy: { id: "desc" }, take: 1 },
  _count: { select: { changes: true } },
  printJobs: { where: { status: { not: "DISCARDED" } }, orderBy: { id: "desc" }, take: 1 },
} satisfies Prisma.OrderInclude

export type OrderRow = Prisma.OrderGetPayload<{ include: typeof orderInclude }>

/** ALTERADO: mudou depois de entrar na fila e ninguém tocou em "Vi a mudança" desde então. */
export function isAltered(o: { itemsChangedAt: Date | null; changeSeenAt: Date | null }): boolean {
  return o.itemsChangedAt !== null && (o.changeSeenAt === null || o.itemsChangedAt > o.changeSeenAt)
}

export function toQueueOrder(o: OrderRow): QueueOrder {
  const last = o.changes[0] ?? null
  const job = o.printJobs[0] ?? null
  return {
    id: o.id,
    number: o.number,
    businessDay: o.businessDay,
    stage: o.stage as Stage,
    source: o.source === "WEB" || o.source === "WHATSAPP" || o.source === "SHORTCUT" ? o.source : "PANEL",
    createdAt: o.createdAt.toISOString(),
    customerName: o.customerName,
    customerPhone: o.customerPhone,
    pickup: o.pickup,
    address: o.address,
    neighborhood: o.neighborhood,
    lat: o.lat,
    lng: o.lng,
    addressNeedsCheck: o.addressNeedsCheck,
    note: o.note,
    paymentMethod: o.paymentMethod as PaymentMethod | null,
    split: o.splitMethod !== null && o.splitAmount !== null ? { method: o.splitMethod as PaymentMethod, amount: o.splitAmount } : null,
    changeFor: o.changeFor,
    paid: o.paid,
    subtotal: o.subtotal,
    deliveryFee: o.deliveryFee,
    total: o.total,
    pinned: o.pinnedAt !== null,
    printed: o.printedAt !== null,
    print: job
      ? {
          // orderInclude deixa os descartados de fora.
          status: job.status as NonNullable<QueueOrder["print"]>["status"],
          kind: job.kind,
          manual: job.manual,
          reason: job.reason,
        }
      : null,
    altered: isAltered(o),
    everChanged: o._count.changes > 0,
    lastChange: last ? { summary: last.summary, at: last.createdAt.toISOString() } : null,
    items: o.items.map((i) => {
      const extrasPrice = i.extras.reduce((s, e) => s + Math.round(e.price * 100), 0)
      return {
        productId: i.productId,
        name: i.product.name,
        quantity: i.quantity,
        extraIds: i.extras.map((e) => e.extraId),
        extras: i.extras.map((e) => e.extra.name),
        extraPrices: i.extras.map((e) => e.price),
        removals: i.removals,
        fryable: i.product.category.slug !== "bebidas",
        lineTotal: ((Math.round(i.price * 100) + extrasPrice) * i.quantity) / 100,
      }
    }),
  }
}

export type DayTotal = { day: string; count: number; total: number }

// Histórico de um período, de todas as etapas, do mais novo para o mais antigo. `to` fica de fora.
// O total soma tudo menos cancelado e rascunho: na correria ninguém marca "Entregue".
// Com `pay`, a lista e os totais são só daquela forma: de um pedido pago em duas, só a parte dela.
// `byPayment` é sempre do período inteiro, e as formas somam o total.
export async function listHistory(
  range: { from: Date; to: Date },
  pay: PayFilter | null = null,
): Promise<{ orders: QueueOrder[]; days: DayTotal[]; total: number; count: number; byPayment: Record<PayFilter, number> }> {
  const rows = await prisma.order.findMany({
    where: { createdAt: { gte: range.from, lt: range.to } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    include: orderInclude,
  })
  const all = rows.map(toQueueOrder)
  const sold = all.filter((o) => o.stage !== "CANCELED" && o.stage !== "DRAFT")
  const byPayment = Object.fromEntries(
    PAY_FILTERS.map((f) => [f, sold.reduce((sum, o) => sum + Math.round((amountIn(o, f) ?? 0) * 100), 0) / 100]),
  ) as Record<PayFilter, number>
  const cents = new Map<string, { count: number; cents: number }>()
  for (const o of sold) {
    const amount = amountIn(o, pay)
    if (amount === null) continue
    const day = cents.get(o.businessDay) ?? { count: 0, cents: 0 }
    cents.set(o.businessDay, { count: day.count + 1, cents: day.cents + Math.round(amount * 100) })
  }
  const days = Array.from(cents, ([day, d]) => ({ day, count: d.count, total: d.cents / 100 })).sort((a, b) => a.day.localeCompare(b.day))
  return {
    orders: all.filter((o) => amountIn(o, pay) !== null),
    days,
    total: days.reduce((sum, d) => sum + Math.round(d.total * 100), 0) / 100,
    count: days.reduce((sum, d) => sum + d.count, 0),
    byPayment,
  }
}
