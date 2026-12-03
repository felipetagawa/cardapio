import type { OrderSnapshot } from "@/lib/domain/changes"
import type { OrderRow } from "./queue"
import type { QueueOrder } from "./types"

export function snapshotOfRow(o: OrderRow): OrderSnapshot {
  return {
    lines: o.items.map((i) => ({
      name: i.product.name,
      quantity: i.quantity,
      extras: i.extras.map((e) => e.extra.name),
      removals: i.removals,
    })),
    address: o.address,
    note: o.note,
  }
}

export function snapshotOfOrder(o: Pick<QueueOrder, "items" | "address" | "note">): OrderSnapshot {
  return {
    lines: o.items.map((i) => ({ name: i.name, quantity: i.quantity, extras: i.extras, removals: i.removals })),
    address: o.address,
    note: o.note,
  }
}
