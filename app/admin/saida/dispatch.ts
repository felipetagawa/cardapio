import { distanceMeters, formatDistance } from "@/lib/domain/geo"
import { formatBRL } from "@/lib/domain/format"
import { changeToBring } from "@/lib/domain/pricing"
import type { QueueOrder } from "@/lib/orders/types"
import { cardFlags } from "../fila/queueView"

export type DispatchRow = {
  order: QueueOrder
  selectable: boolean
  /** Distância em linha reta até o selecionado mais próximo ("300 m"); null sem seleção ou sem ponto. */
  distanceLabel: string | null
  /** Número do selecionado mais próximo. */
  nearOf: number | null
  /** Minutos desde que o pedido entrou, nunca negativo. */
  minutes: number
  late: boolean
}

const hasPoint = (o: QueueOrder): o is QueueOrder & { lat: number; lng: number } => o.lat !== null && o.lng !== null

const byAge = (a: QueueOrder, b: QueueOrder) => Date.parse(a.createdAt) - Date.parse(b.createdAt) || a.id - b.id

/**
 * Pedidos de entrega que ainda não saíram (na cozinha ou prontos). Só os prontos podem ser marcados.
 * Sem seleção: do mais antigo para o mais novo. Com seleção: os selecionados primeiro; depois os
 * atrasados; depois os outros pela distância até o selecionado mais próximo; sem ponto no fim.
 */
export function dispatchList(orders: QueueOrder[], selected: number[], nowMs: number): DispatchRow[] {
  const rows = orders
    .filter((o) => !o.pickup && (o.stage === "QUEUED" || o.stage === "READY"))
    .sort(byAge)
    .map((order): DispatchRow => {
      const { minutes, late } = cardFlags(order, nowMs)
      return { order, selectable: order.stage === "READY", distanceLabel: null, nearOf: null, minutes, late }
    })

  const chosen = rows.filter((r) => r.selectable && selected.includes(r.order.id))
  if (chosen.length === 0) return rows

  const anchors = chosen.map((r) => r.order).filter(hasPoint)
  const others = rows
    .filter((r) => !chosen.includes(r))
    .map((r) => {
      const o = r.order
      if (!hasPoint(o) || anchors.length === 0) return { row: r, meters: Infinity }
      let best = anchors[0]
      let meters = distanceMeters(o, best)
      for (const anchor of anchors.slice(1)) {
        const m = distanceMeters(o, anchor)
        if (m < meters) [best, meters] = [anchor, m]
      }
      return { row: { ...r, distanceLabel: formatDistance(meters), nearOf: best.number }, meters }
    })

  const late = others.filter((x) => x.row.late)
  const rest = others.filter((x) => !x.row.late).sort((x, y) => x.meters - y.meters || byAge(x.row.order, y.row.order))
  return [...chosen, ...late.map((x) => x.row), ...rest.map((x) => x.row)]
}

export function selectionSummary(orders: QueueOrder[]): { count: number; changeTotal: number; needsCardMachine: boolean } {
  let changeCents = 0
  for (const o of orders) {
    if (o.paid || o.paymentMethod !== "DINHEIRO") continue
    const change = changeToBring(o.total, o.changeFor)
    if (change !== null) changeCents += Math.round(change * 100)
  }
  return {
    count: orders.length,
    changeTotal: changeCents / 100,
    needsCardMachine: orders.some((o) => o.paymentMethod === "CARTAO" && !o.paid),
  }
}

const CITY = "José Bonifácio - SP"

export function mapsLink(o: QueueOrder): string {
  const query = hasPoint(o)
    ? `${o.lat},${o.lng}`
    : encodeURIComponent([o.address, o.neighborhood, CITY].filter(Boolean).join(", "))
  return `https://www.google.com/maps/search/?api=1&query=${query}`
}

/** "R$ 20" quando não há centavos, "R$ 20,50" quando há. */
export function brlShort(value: number): string {
  return formatBRL(value).replace(/,00$/, "")
}

/** "#15", "#15 e #18", "#15, #18 e #21". */
export function joinNumbers(numbers: number[]): string {
  const tags = numbers.map((n) => `#${n}`)
  if (tags.length <= 1) return tags.join("")
  return `${tags.slice(0, -1).join(", ")} e ${tags[tags.length - 1]}`
}
