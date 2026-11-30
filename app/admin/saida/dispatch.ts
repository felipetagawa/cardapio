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
  /** "29/11" para pedido que sobrou de outro dia de trabalho; null para os de hoje. */
  fromDay: string | null
}

const hasPoint = (o: QueueOrder): o is QueueOrder & { lat: number; lng: number } => o.lat !== null && o.lng !== null

const byAge = (a: QueueOrder, b: QueueOrder) => Date.parse(a.createdAt) - Date.parse(b.createdAt) || a.id - b.id

/**
 * Pedidos de entrega que ainda não saíram (na cozinha ou prontos). Só os prontos podem ser marcados.
 * Sem seleção: do mais antigo para o mais novo. Com seleção: os selecionados primeiro; depois os
 * prontos atrasados; depois os outros pela distância até o selecionado mais próximo; sem ponto no fim.
 * Atrasado ainda na cozinha não pula: fica pela distância, com a etiqueta de atraso.
 */
export function dispatchList(orders: QueueOrder[], selected: number[], nowMs: number): DispatchRow[] {
  const rows = orders
    .filter((o) => !o.pickup && (o.stage === "QUEUED" || o.stage === "READY"))
    .sort(byAge)
    .map((order): DispatchRow => {
      const { minutes, late, fromDay } = cardFlags(order, nowMs)
      return { order, selectable: order.stage === "READY", distanceLabel: null, nearOf: null, minutes, late, fromDay }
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

  const jumps = (row: DispatchRow) => row.late && row.selectable
  const late = others.filter((x) => jumps(x.row))
  const rest = others.filter((x) => !jumps(x.row)).sort((x, y) => x.meters - y.meters || byAge(x.row.order, y.row.order))
  return [...chosen, ...late.map((x) => x.row), ...rest.map((x) => x.row)]
}

/**
 * Rodapé depois de "Saí com N pedidos". `live` é a fila como o servidor diz; `shown` é a que está na
 * tela (segura enquanto o dedo não para). `settling` só vale na janela em que o servidor já diz
 * "na rua" e a tela ainda mostra "pronto"; um pedido desfeito ("Não saiu", ou a Fila) nunca trava.
 * `out` são os pedidos dessa saída que a tela mostra na rua, para os botões "Avisar".
 */
export function leavingState(
  leaving: number[] | null,
  live: QueueOrder[],
  shown: QueueOrder[]
): { settling: boolean; out: QueueOrder[] } {
  if (!leaving) return { settling: false, out: [] }
  const stageIn = (list: QueueOrder[], id: number) => list.find((o) => o.id === id)?.stage
  const settling = leaving.some((id) => stageIn(live, id) === "OUT" && stageIn(shown, id) === "READY")
  return { settling, out: shown.filter((o) => leaving.includes(o.id) && o.stage === "OUT") }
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
