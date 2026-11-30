import type { Prisma } from "@prisma/client"
import type { PaymentMethod } from "@/lib/domain/format"
import type { Stage } from "@/lib/domain/stage"
import type { QueueOrder } from "./types"

export const orderInclude = {
  items: {
    orderBy: { id: "asc" },
    include: { product: { include: { category: true } }, extras: { include: { extra: true } } },
  },
  changes: { orderBy: { id: "desc" }, take: 1 },
  _count: { select: { changes: true } },
} satisfies Prisma.OrderInclude

export type OrderRow = Prisma.OrderGetPayload<{ include: typeof orderInclude }>

export function toQueueOrder(o: OrderRow): QueueOrder {
  const last = o.changes[0] ?? null
  const altered =
    o.itemsChangedAt !== null && (o.changeSeenAt === null || o.itemsChangedAt > o.changeSeenAt)
  return {
    id: o.id,
    number: o.number,
    stage: o.stage as Stage,
    source: o.source === "WEB" ? "WEB" : "PANEL",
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
    changeFor: o.changeFor,
    paid: o.paid,
    subtotal: o.subtotal,
    deliveryFee: o.deliveryFee,
    total: o.total,
    pinned: o.pinnedAt !== null,
    printed: o.printedAt !== null,
    altered,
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
        fryable: i.product.category.slug !== "bebidas",
        lineTotal: ((Math.round(i.price * 100) + extrasPrice) * i.quantity) / 100,
      }
    }),
  }
}
