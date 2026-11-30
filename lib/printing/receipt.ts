import { TIME_ZONE } from "@/lib/config"
import { formatBRL, paymentLabel } from "@/lib/domain/format"
import { changeToBring } from "@/lib/domain/pricing"
import type { QueueOrder } from "@/lib/orders/types"
import type { ReceiptLine } from "@/lib/printing/escpos"
import { COLS } from "@/lib/printing/text"

export type ReceiptKind = "NEW" | "CHANGED" | "COPY" | "CANCELED" | "TEST"

export type ReceiptOrder = Pick<
  QueueOrder,
  | "number"
  | "createdAt"
  | "customerName"
  | "pickup"
  | "address"
  | "neighborhood"
  | "note"
  | "paymentMethod"
  | "changeFor"
  | "paid"
  | "deliveryFee"
  | "total"
> & { items: { name: string; quantity: number; extras: string[] }[] }

const SEP = "-".repeat(COLS)

const shortFormat = new Intl.DateTimeFormat("pt-BR", {
  timeZone: TIME_ZONE,
  day: "2-digit",
  month: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
})

const fullFormat = new Intl.DateTimeFormat("pt-BR", {
  timeZone: TIME_ZONE,
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
})

function stamp(fmt: Intl.DateTimeFormat, date: Date): string {
  return fmt.format(date).replace(",", "")
}

function paymentLine(order: ReceiptOrder): string {
  switch (order.paymentMethod) {
    case "PIX":
      return order.paid ? `${paymentLabel("PIX")} - PAGO` : paymentLabel("PIX")
    case "CARTAO":
      return `${paymentLabel("CARTAO")} - levar maquininha`
    case "DINHEIRO": {
      const change = changeToBring(order.total, order.changeFor)
      return change !== null && change > 0
        ? `${paymentLabel("DINHEIRO")} - levar troco ${formatBRL(change)}`
        : paymentLabel("DINHEIRO")
    }
    default:
      return "Pagamento: a combinar"
  }
}

function whoLine(order: ReceiptOrder): ReceiptLine[] {
  if (order.pickup) return [{ text: "RETIRADA NO BALCÃO", bold: true }]
  if (order.customerName) return [{ text: order.customerName, bold: true }]
  return []
}

export function buildReceipt(
  order: ReceiptOrder,
  kind: Exclude<ReceiptKind, "TEST">,
  opts: { changeSummary?: string | null } = {},
): ReceiptLine[] {
  const time: ReceiptLine = { text: stamp(shortFormat, new Date(order.createdAt)), align: "center" }
  const number: ReceiptLine = { text: `#${order.number}`, size: "big", bold: true, align: "center" }

  if (kind === "CANCELED") {
    return [
      { text: "CANCELADO", size: "big", bold: true, align: "center" },
      number,
      ...whoLine(order),
      time,
      { text: "Tire o cupom deste pedido da mesa.", align: "center" },
    ]
  }

  const lines: ReceiptLine[] = []
  if (kind === "CHANGED") {
    lines.push(
      { text: "ALTERADO", size: "big", bold: true, align: "center" },
      { text: "JOGUE FORA O CUPOM ANTERIOR", bold: true, align: "center" },
    )
    if (opts.changeSummary) lines.push({ text: `Mudou: ${opts.changeSummary}` })
    lines.push({ text: SEP })
  }
  if (kind === "COPY") lines.push({ text: "2a VIA", size: "big", bold: true, align: "center" })

  lines.push({ text: "JAPA PASTEL", bold: true, align: "center" }, number, time, { text: SEP })
  lines.push(...whoLine(order))
  for (const item of order.items) {
    lines.push({ text: `${item.quantity}x ${item.name}` })
    for (const extra of item.extras) lines.push({ text: `   + ${extra}` })
  }
  if (order.note) lines.push({ text: `Obs.: ${order.note}` })
  lines.push({ text: SEP })

  if (!order.pickup) {
    if (order.address) {
      lines.push({ text: order.neighborhood ? `${order.address} - ${order.neighborhood}` : order.address })
    }
    lines.push({
      text: order.deliveryFee > 0 ? `Entrega: ${formatBRL(order.deliveryFee)}` : "Entrega: grátis",
    })
  }
  lines.push({ text: `TOTAL: ${formatBRL(order.total)}`, bold: true }, { text: paymentLine(order) })
  return lines
}

export function buildTestReceipt(now: Date): ReceiptLine[] {
  return [
    { text: "JAPA PASTEL", bold: true, align: "center" },
    { text: "Teste de impressão", align: "center" },
    { text: stamp(fullFormat, now), align: "center" },
    { text: "Pão Ação Coração É ô ç" },
    { text: formatBRL(1234.56) },
    { text: "#18", size: "big", bold: true, align: "center" },
    { text: "12345678901234567890123456789012" },
    { text: "Se tudo saiu certo, a impressora está pronta." },
  ]
}
