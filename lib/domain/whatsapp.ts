import { formatBRL, type PaymentMethod } from "@/lib/domain/format"
import { paymentText, type Split } from "./payment"

export function normalizePhoneBR(raw: string): string | null {
  const digits = raw.replace(/\D/g, "")
  if (digits.length >= 12 && digits.length <= 13 && digits.startsWith("55")) return digits
  if (digits.length === 10 || digits.length === 11) return `55${digits}`
  if (digits.length === 8 || digits.length === 9) return `5517${digits}`
  return null
}

export function waLink(phone: string | null, text: string): string {
  return `https://wa.me/${phone ?? ""}?text=${encodeURIComponent(text)}`
}

export function onTheWayMessage(o: { number: number; customerName: string | null }): string {
  const greeting = o.customerName ? `Olá, ${o.customerName}!` : "Olá!"
  return `${greeting} Seu pedido #${o.number} da Japa Pastel saiu para entrega. 🛵`
}

export type MessageOrder = {
  number: number
  pickup: boolean
  customerName: string | null
  address: string | null
  neighborhood: string | null
  paymentMethod: PaymentMethod | null
  split?: Split | null
  changeFor: number | null
  deliveryFee: number
  total: number
  note: string | null
  items: { name: string; quantity: number; lineTotal: number; extras: string[]; removals?: string[] }[]
}

export function shopOrderMessage(o: MessageOrder): string {
  const lines: string[] = [`🍴 *NOVO PEDIDO #${o.number}*`, ""]

  for (const item of o.items) {
    lines.push(`* ${item.quantity}x ${item.name} | ${formatBRL(item.lineTotal)}`)
    for (const removal of item.removals ?? []) lines.push(`   sem ${removal.toLocaleLowerCase("pt-BR")}`)
    for (const extra of item.extras) lines.push(`   + ${extra}`)
  }
  lines.push("")

  if (o.pickup) lines.push("🏪 *Retirada no balcão*")
  else if (o.deliveryFee > 0) lines.push(`🛵 *Entrega:* ${formatBRL(o.deliveryFee)}`)
  lines.push(`💰 *Total:* ${formatBRL(o.total)}`)

  const details: string[] = []
  if (o.customerName) details.push(`👤 *Cliente:* ${o.customerName}`)
  if (!o.pickup && o.address) {
    const where = o.neighborhood ? `${o.address} - ${o.neighborhood}` : o.address
    details.push(`📍 *Endereço:* ${where}`)
  }
  if (o.paymentMethod) {
    const change = o.changeFor ? ` (troco para ${formatBRL(o.changeFor)})` : ""
    details.push(`💳 *Pagamento:* ${paymentText(o)}${change}`)
  }
  if (o.note) details.push(`📝 *Obs.:* ${o.note}`)
  if (details.length > 0) lines.push("", ...details)

  return lines.join("\n")
}
