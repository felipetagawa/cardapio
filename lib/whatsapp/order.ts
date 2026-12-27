import type { Catalog } from "@/lib/catalog"
import { groupExtraNames } from "@/lib/domain/extras"
import { priceOrder } from "@/lib/domain/pricing"
import { formatBRL, type PaymentMethod } from "@/lib/domain/format"
import { cashDue, changeOf, paymentText, resolveSplit, type Split } from "@/lib/domain/payment"
import { removalsLabel } from "@/lib/domain/removals"
import type { VoiceItem } from "@/lib/voice/validate"
import type { ChatRead } from "./read"

// O pedido montado a partir da conversa. Preço, taxa e troco são contas do sistema, nunca da IA.

export type ChatOrder = {
  items: Omit<VoiceItem, "heard">[]
  pickup: boolean
  address: string | null
  neighborhood: string | null
  reference: string | null
  /** null só quando o Felipe confirma sem pagamento: sai "a combinar". */
  paymentMethod: PaymentMethod | null
  /** Segunda forma, com o valor. Rascunhos guardados antes não têm o campo. */
  split?: Split | null
  changeFor: number | null
  /** Pix que o Felipe conferiu; vindo só do cliente, a conversa vai para ele antes. */
  paid: boolean
  note: string | null
  deliveryFee: number
  total: number
}

/** Duas formas de pagamento sem os valores, ou com valores que não fecham com o total. */
export function splitIssue(read: ChatRead, total: number): "missing" | "mismatch" | null {
  const resolved = read.order.splitSaid && resolveSplit(total, read.order.splitSaid)
  return typeof resolved === "string" ? resolved : null
}

export function buildOrder(read: ChatRead, catalog: Catalog, lastAddress: string | null): ChatOrder {
  const { order } = read
  const price = (id: number) => catalog.products.find((p) => p.id === id)?.price ?? 0
  const extraPrice = (id: number) => catalog.extras.find((e) => e.id === id)?.price ?? 0
  // Mesma regra do link: taxa automática pelo valor do pedido.
  const { deliveryFee, total } = priceOrder(
    order.items.map((i) => ({ unitPrice: price(i.productId), extrasPrice: i.extraIds.reduce((s, id) => s + extraPrice(id), 0), quantity: i.quantity })),
    order.pickup
  )
  const { paymentMethod, splitSaid } = order
  const resolved = splitSaid && resolveSplit(total, splitSaid)
  const split = typeof resolved === "string" ? null : resolved
  const cash = cashDue({ total, paymentMethod, split })
  const usual = !order.pickup && !order.address && read.usualAddress ? lastAddress : null
  return {
    items: order.items.map(({ heard: _heard, ...item }) => item),
    pickup: order.pickup,
    address: order.address ? [order.address.street, order.address.number].filter(Boolean).join(", ") : usual,
    neighborhood: order.address?.neighborhood || null,
    reference: order.address?.reference || null,
    paymentMethod,
    split,
    changeFor: read.changeFor !== null && cash !== null && read.changeFor > cash ? read.changeFor : null,
    paid: order.paid && !splitSaid,
    note: order.note,
    deliveryFee,
    total,
  }
}

export const sameOrder = (a: ChatOrder, b: ChatOrder) => JSON.stringify(a) === JSON.stringify(b)

/** O resumo que o cliente confere antes de o pedido ir para a cozinha. */
export function summaryText(o: ChatOrder, catalog: Catalog): string {
  const lines = ["Confere pra mim:"]
  for (const item of o.items) {
    lines.push(`${item.quantity}x ${item.name}`)
    if (item.removals.length > 0) lines.push(`   ${removalsLabel(item.removals).toLocaleLowerCase("pt-BR")}`)
    const extras = item.extraIds.flatMap((id) => catalog.extras.find((e) => e.id === id)?.name ?? [])
    for (const name of groupExtraNames(extras)) lines.push(`   + ${name}`)
  }
  if (o.note) lines.push(`Obs.: ${o.note}`)
  lines.push("")
  if (o.pickup) lines.push("Retirada no balcão")
  else {
    lines.push(`Entrega: ${[o.address, o.neighborhood, o.reference].filter(Boolean).join(" - ")}`)
    lines.push(`Taxa de entrega: ${o.deliveryFee > 0 ? formatBRL(o.deliveryFee) : "grátis"}`)
  }
  if (o.paymentMethod) {
    const change = changeOf(o)
    const cash = change !== null ? `, troco pra ${formatBRL(o.changeFor!)} (levo ${formatBRL(change)})` : ", sem troco"
    lines.push(`Pagamento: ${paymentText(o)}${cashDue(o) !== null ? cash : ""}`)
  }
  lines.push(`*Total: ${formatBRL(o.total)}*`, "", "Posso mandar fazer?")
  return lines.join("\n")
}
