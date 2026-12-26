import { TIME_ZONE } from "@/lib/config"
import { formatBRL, paymentLabel } from "@/lib/domain/format"
import { changeToBring } from "@/lib/domain/pricing"
import type { QueueOrder } from "@/lib/orders/types"
import { RECEIPT_LOGO } from "@/lib/printing/constants"
import { SIZE_COLS, type ReceiptLine, type ReceiptText } from "@/lib/printing/escpos"
import { LOGO } from "@/lib/printing/logo"
import { COLS } from "@/lib/printing/text"
import { groupExtraNames } from "@/lib/domain/extras"

export type ReceiptKind = "NEW" | "CHANGED" | "COPY" | "CANCELED" | "TEST"

export type ReceiptOrder = Pick<
  QueueOrder,
  | "number"
  | "createdAt"
  | "source"
  | "customerName"
  | "pickup"
  | "address"
  | "neighborhood"
  | "note"
  | "paymentMethod"
  | "changeFor"
  | "paid"
  | "subtotal"
  | "deliveryFee"
  | "total"
> & { items: { name: string; quantity: number; extras: string[]; removals?: string[] }[] }

// Cupom da cozinha (58 mm, 32 colunas). O que importa de longe vem grande: número, entrega ou
// retirada, itens, o "SEM" e a forma de pagamento.

const FOOTER: ReceiptLine[] = [
  { text: "Obrigado pela preferência!", align: "center" },
  { text: "Peça: (17) 99608-0208", align: "center", bold: true },
  { text: "@japapastel10", align: "center" },
]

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

const upper = (s: string) => s.toLocaleUpperCase("pt-BR")
const stamp = (fmt: Intl.DateTimeFormat, date: Date) => fmt.format(date).replace(",", "")
const rule = (ch: "=" | "-"): ReceiptText => ({ text: ch.repeat(COLS), bold: ch === "=" })
const logo = (): ReceiptLine[] => (RECEIPT_LOGO ? [{ image: LOGO }] : [])
const banner = (text: string): ReceiptText => ({ text, size: "big", bold: true, align: "center", invert: true })

/** "Itens               R$ 99,00": texto à esquerda, valor à direita, na largura do tamanho. */
function pair(left: string, right: string, width = COLS): string {
  return left + " ".repeat(Math.max(1, width - left.length - right.length)) + right
}

function paymentLine(order: ReceiptOrder): string {
  switch (order.paymentMethod) {
    case "PIX":
      return order.paid ? "PIX · PAGO" : "PIX"
    case "CARTAO":
      return `${upper(paymentLabel("CARTAO"))} · LEVAR MAQUININHA`
    case "DINHEIRO": {
      const change = changeToBring(order.total, order.changeFor)
      return change !== null && change > 0 ? `DINHEIRO · TROCO ${formatBRL(change)}` : "DINHEIRO"
    }
    default:
      return "PAGAMENTO A COMBINAR"
  }
}

const ORIGIN: Record<ReceiptOrder["source"], string> = {
  WEB: "Pedido pelo app",
  WHATSAPP: "Pedido pelo WhatsApp",
  SHORTCUT: "Pedido pelo WhatsApp", // o print é de uma conversa
  PANEL: "Lançado no painel",
}

function header(order: ReceiptOrder): ReceiptLine[] {
  const origin = ORIGIN[order.source]
  return [
    { text: `${origin} · ${stamp(shortFormat, new Date(order.createdAt))}`, align: "center" },
    { text: `#${order.number}`, size: "huge", bold: true, align: "center", invert: true },
  ]
}

const TITLE = /^(dona|seu|sra?|dra?|tia|tio)\.?$/i

/** Só o primeiro nome, para caber grande no cupom. "Dona Maria" fica inteiro: "Dona" sozinho não diz quem é. */
function firstName(name: string): string {
  const [first, second] = name.trim().split(/\s+/)
  return second && TITLE.test(first) ? `${first} ${second}` : first
}

function who(order: ReceiptOrder): ReceiptLine[] {
  const lines: ReceiptLine[] = [{ text: order.pickup ? "RETIRADA NO BALCÃO" : "ENTREGA", size: "big", bold: true, align: "center" }]
  if (order.customerName) lines.push({ text: firstName(order.customerName), size: "big", bold: true, align: "center" })
  return lines
}

const isRule = (l: ReceiptLine | undefined) => l !== undefined && "text" in l && /^([=-])\1+$/.test(l.text)

function body(order: ReceiptOrder): ReceiptLine[] {
  const lines: ReceiptLine[] = [rule("=")]
  // Sem observação ou endereço, não sai uma linha "-" colada na "=".
  const separate = () => {
    if (!isRule(lines[lines.length - 1])) lines.push(rule("-"))
  }
  for (const item of order.items) {
    lines.push({ text: `${item.quantity}x ${item.name}`, size: "tall", bold: true })
    for (const removal of item.removals ?? []) {
      lines.push({ text: `   ${upper(`sem ${removal}`)}`, size: "tall", bold: true, invert: true, pre: true })
    }
    for (const extra of groupExtraNames(item.extras)) lines.push({ text: `   + ${extra}`, bold: true, pre: true })
  }
  lines.push(rule("="))
  if (order.note) lines.push({ text: `OBS: ${order.note}`, size: "tall", bold: true })

  if (!order.pickup && (order.address || order.neighborhood)) {
    separate()
    lines.push({ text: "ENTREGAR EM:" })
    if (order.address) lines.push({ text: order.address, size: "tall", bold: true })
    if (order.neighborhood) lines.push({ text: order.neighborhood, size: "tall", bold: true })
  }

  separate()
  lines.push({ text: pair("Itens", formatBRL(order.subtotal)), pre: true })
  if (!order.pickup) {
    lines.push({ text: pair("Entrega", order.deliveryFee > 0 ? formatBRL(order.deliveryFee) : "grátis"), pre: true })
  }
  lines.push(
    { text: pair("TOTAL", formatBRL(order.total).replace("R$ ", ""), SIZE_COLS.big), size: "big", bold: true, pre: true },
    { text: paymentLine(order), size: "tall", bold: true, invert: true },
    rule("-"),
    ...FOOTER,
  )
  return lines
}

export function buildReceipt(
  order: ReceiptOrder,
  kind: Exclude<ReceiptKind, "TEST">,
  opts: { changeSummary?: string | null } = {},
): ReceiptLine[] {
  if (kind === "CANCELED") {
    // Curto e sem logo: só para tirar o cupom certo da mesa.
    return [
      banner("CANCELADO"),
      ...header(order),
      ...who(order),
      { text: "Tire o cupom deste pedido da mesa.", align: "center", bold: true },
    ]
  }

  const lines: ReceiptLine[] = [...logo()]
  if (kind === "CHANGED") {
    lines.push(banner("ALTERADO"), { text: "JOGUE FORA O CUPOM ANTERIOR", bold: true, align: "center" })
    if (opts.changeSummary) lines.push({ text: `Mudou: ${opts.changeSummary}`, bold: true })
  }
  if (kind === "COPY") lines.push(banner("2a VIA"))
  lines.push(...header(order), ...who(order), ...body(order))
  return lines
}

/** "Imprimir teste": passa por todos os elementos do cupom, para conferir a impressora de verdade. */
export function buildTestReceipt(now: Date): ReceiptLine[] {
  return [
    ...logo(),
    banner("TESTE"),
    { text: `Teste de impressão · ${stamp(fullFormat, now)}`, align: "center" },
    { text: "#18", size: "huge", bold: true, align: "center", invert: true },
    { text: "ENTREGA", size: "big", bold: true, align: "center" },
    { text: "Maria Souza", size: "big", bold: true, align: "center" },
    rule("="),
    { text: "2x Pizza", size: "tall", bold: true },
    { text: "   SEM TOMATE", size: "tall", bold: true, invert: true, pre: true },
    { text: "   + Bacon", bold: true, pre: true },
    rule("="),
    { text: "Pão Ação Coração É ô ç" },
    { text: "12345678901234567890123456789012" },
    { text: pair("Itens", formatBRL(1234.56)), pre: true },
    { text: pair("TOTAL", "1.234,56", SIZE_COLS.big), size: "big", bold: true, pre: true },
    { text: "DINHEIRO · TROCO R$ 16,00", size: "tall", bold: true, invert: true },
    rule("-"),
    { text: "Se tudo saiu certo, a impressora está pronta.", align: "center" },
    ...FOOTER,
  ]
}
