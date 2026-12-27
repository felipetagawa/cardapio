import type { Prisma } from "@prisma/client"
import { businessDay } from "@/lib/domain/businessDay"
import { sameAddress } from "@/lib/domain/changes"
import { removalsKey } from "@/lib/domain/removals"
import { normalizeName } from "@/lib/voice/fuzzy"
import type { OrderSource } from "./types"

// O mesmo pedido pode chegar por dois caminhos: a conversa do WhatsApp, o print do atalho, o site, o
// painel. Aqui se diz se dois pedidos são o mesmo, pelo que foi pedido e por quem.

export type OrderContent = {
  items: { productId: number; quantity: number; extraIds: number[]; removals?: string[] }[]
  pickup: boolean
  address: string | null
}
/** O nome no topo do print é o salvo no celular da loja; o da conversa é o do perfil. Podem não bater. */
export type Who = { phone: string | null; names: (string | null | undefined)[] }

/** same: é o mesmo · other: mesma pessoa ou endereço, outro pedido · maybe: retirada igual, sem saber de quem */
export type Likeness = "same" | "other" | "maybe"

/** Retirada igual sem nome nem telefone que confirme: só chama atenção se for recente. */
const MAYBE_MS = 2 * 60 * 60_000

/** Sem olhar a ordem das linhas nem como os iguais foram agrupados. */
function itemsKey(order: OrderContent): string {
  const count = new Map<string, number>()
  for (const i of order.items) {
    const key = `${i.productId}|${[...i.extraIds].sort((a, b) => a - b).join("+")}|${removalsKey(i.removals ?? [])}`
    count.set(key, (count.get(key) ?? 0) + i.quantity)
  }
  return JSON.stringify(Array.from(count).sort())
}

/** Pagamento e observação não fazem outro pedido: o print seguinte costuma trazer só isso a mais. */
export function sameContent(a: OrderContent, b: OrderContent): boolean {
  return itemsKey(a) === itemsKey(b) && a.pickup === b.pickup && (a.pickup || sameAddress(a.address, b.address))
}

function samePerson(a: Who, b: Who): boolean {
  // Com os dois telefones, eles decidem: duas Marias não são a mesma pessoa.
  if (a.phone && b.phone) return a.phone === b.phone
  const names = new Set(a.names.map((n) => normalizeName(n ?? "")).filter(Boolean))
  return b.names.some((n) => names.has(normalizeName(n ?? "")))
}

export function likeness(a: OrderContent & Who, b: OrderContent & Who): Likeness | null {
  const person = samePerson(a, b)
  const place = !a.pickup && !b.pickup && Boolean(a.address) && sameAddress(a.address, b.address)
  if (sameContent(a, b) && (a.pickup ? person : place)) return "same"
  if (person || place) return "other"
  return a.pickup && sameContent(a, b) ? "maybe" : null
}

export type Twin = { kind: Likeness; id: number; number: number }

/** O pedido de hoje mais parecido com este, vindo destes caminhos. Cancelado não conta. */
export async function findTwin(
  db: Prisma.TransactionClient,
  order: OrderContent & Who,
  opts: { sources: OrderSource[]; since?: Date; now: Date; exceptRef?: string }
): Promise<Twin | null> {
  const rows = await db.order.findMany({
    where: { businessDay: businessDay(opts.now), stage: { not: "CANCELED" }, source: { in: opts.sources }, ...(opts.since ? { createdAt: { gte: opts.since } } : {}) },
    orderBy: { id: "desc" },
    select: {
      id: true, number: true, source: true, sourceRef: true, createdAt: true, customerName: true, customerPhone: true, pickup: true, address: true,
      items: { select: { productId: true, quantity: true, removals: true, extras: { select: { extraId: true } } } },
    },
  })
  const found = rows.flatMap((row): Twin[] => {
    if (opts.exceptRef && row.sourceRef === opts.exceptRef) return []
    const items = row.items.map((i) => ({ productId: i.productId, quantity: i.quantity, removals: i.removals, extraIds: i.extras.map((e) => e.extraId) }))
    const kind = likeness(order, { items, pickup: row.pickup, address: row.address, phone: row.customerPhone, names: [row.customerName] })
    if (!kind) return []
    // No balcão, duas pessoas pedirem a mesma coisa é comum: só o WhatsApp e o atalho leem a mesma conversa.
    const chat = row.source === "WHATSAPP" || row.source === "SHORTCUT"
    if (kind === "maybe" && (!chat || opts.now.getTime() - row.createdAt.getTime() > MAYBE_MS)) return []
    return [{ kind, id: row.id, number: row.number }]
  })
  return found.find((t) => t.kind === "same") ?? found.find((t) => t.kind === "other") ?? found[0] ?? null
}
