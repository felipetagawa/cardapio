import { LATE_AFTER_MIN } from "@/lib/config"
import type { Stage } from "@/lib/domain/stage"
import type { QueueOrder } from "@/lib/orders/types"

export type QueueFilter = "all" | "fry" | "ready" | "out"

const FILTER_STAGES: Record<QueueFilter, Stage[]> = {
  all: ["DRAFT", "QUEUED", "READY", "OUT"],
  fry: ["DRAFT", "QUEUED"],
  ready: ["READY"],
  out: ["OUT"],
}

const STAGE_ORDER: Partial<Record<Stage, number>> = { DRAFT: 0, QUEUED: 1, READY: 2, OUT: 3 }

export function filterAndSort(orders: QueueOrder[], filter: QueueFilter): QueueOrder[] {
  const stages = FILTER_STAGES[filter]
  return orders
    .filter((o) => stages.includes(o.stage))
    .sort((a, b) => {
      const byStage = (STAGE_ORDER[a.stage] ?? 9) - (STAGE_ORDER[b.stage] ?? 9)
      if (byStage !== 0) return byStage
      if (a.stage === "QUEUED" && a.pinned !== b.pinned) return a.pinned ? -1 : 1
      const byAge = Date.parse(a.createdAt) - Date.parse(b.createdAt)
      return byAge !== 0 ? byAge : a.id - b.id
    })
}

export function cardFlags(
  o: QueueOrder,
  nowMs: number
): { minutes: number; late: boolean; nothingToFry: boolean; missing: ("itens" | "endereço")[] } {
  const minutes = Math.max(0, Math.floor((nowMs - Date.parse(o.createdAt)) / 60_000))
  const missing: ("itens" | "endereço")[] = []
  if (o.items.length === 0) missing.push("itens")
  if (!o.pickup && (o.address ?? "").trim() === "") missing.push("endereço")
  return {
    minutes,
    late: minutes >= LATE_AFTER_MIN,
    nothingToFry: o.items.length > 0 && o.items.every((i) => !i.fryable),
    missing,
  }
}

// Toca quando um pedido chega à cozinha (novo, ou rascunho que foi completado)
// ou quando um pedido passa a estar ALTERADO. Na primeira carga, fica quieto.
export function shouldChime(prev: QueueOrder[] | null, next: QueueOrder[]): boolean {
  if (prev === null) return false
  const before = new Map(prev.map((o) => [o.id, o]))
  return next.some((o) => {
    const was = before.get(o.id)
    const reachedKitchen = o.stage !== "DRAFT" && (!was || was.stage === "DRAFT")
    const becameAltered = o.altered && !was?.altered
    return reachedKitchen || becameAltered
  })
}
