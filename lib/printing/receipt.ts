import { TIME_ZONE } from "@/lib/config"
import { formatBRL, paymentLabel } from "@/lib/domain/format"
import { changeOf, paymentParts } from "@/lib/domain/payment"
import { firstName, personName } from "@/lib/domain/personName"
import type { QueueOrder } from "@/lib/orders/types"
import { RECEIPT_LOGO } from "@/lib/printing/constants"
import { SIZE_COLS, type ReceiptLine, type ReceiptText } from "@/lib/printing/escpos"
import { LOGO } from "@/lib/printing/logo"
import { COLS, sanitize, wrap } from "@/lib/printing/text"
import { groupExtraNames } from "@/lib/domain/extras"

export type ReceiptKind = "NEW" | "CHANGED" | "COPY" | "CANCELED" | "TEST"

export type ReceiptOrder = Pick<
  QueueOrder,
  | "number"
  | "createdAt"
  | "source"
  | "customerName"
  | "customerPhone"
  | "pickup"
  | "address"
  | "neighborhood"
  | "note"
  | "paymentMethod"
  | "split"
  | "changeFor"
  | "paid"
  | "subtotal"
  | "deliveryFee"
  | "total"
> & { items: (Pick<QueueOrder["items"][number], "name" | "quantity" | "extras" | "extraPrices" | "fryable" | "lineTotal"> & { removals?: string[] })[] }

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

const amount = (value: number) => formatBRL(value).replace("R$ ", "")

/** "2x Frango        36,00": o preço fica na primeira linha, e o nome comprido continua embaixo. */
function itemLines(text: string, price: number): ReceiptLine[] {
  const value = amount(price)
  const [first, ...rest] = wrap(sanitize(text), COLS - value.length - 1)
  return [pair(first, value), ...rest.map((r) => `   ${r}`)].map((line) => ({ text: line, size: "tall", bold: true, pre: true }))
}

/** Bebida não passa pela fritura e fica para trás: sai por último, em faixa preta, para lembrar na hora de sair. */
const drinkLines = (text: string, price: number): ReceiptLine[] => itemLines(text, price).map((l) => ({ ...l, invert: true }))

/** Acréscimos do item, já vezes a quantidade de pastéis; repetidos viram "2x Bacon". */
function extraLines(item: ReceiptOrder["items"][number]): ReceiptLine[] {
  return groupExtraNames(item.extras).map((label, i) => {
    const name = Array.from(new Set(item.extras))[i]
    const unit = item.extras.reduce((sum, e, k) => (e === name ? sum + item.extraPrices[k] : sum), 0)
    return { text: pair(`   + ${label}`, amount(unit * item.quantity)), bold: true, pre: true }
  })
}

function paymentLine(order: ReceiptOrder): string {
  switch (order.paymentMethod) {
    case "PIX":
      return order.paid ? "PIX · PAGO" : "PIX"
    case "CARTAO":
      return `${upper(paymentLabel("CARTAO"))} · LEVAR MAQUININHA`
    case "DINHEIRO": {
      const change = changeOf(order)
      return change !== null && change > 0 ? `DINHEIRO · TROCO ${formatBRL(change)}` : "DINHEIRO"
    }
    default:
      return "PAGAMENTO A COMBINAR"
  }
}

/** Uma linha; com duas formas, quanto em cada e o troco: quem entrega cobra as duas na porta. */
function paymentLines(order: ReceiptOrder): ReceiptLine[] {
  const line = (text: string): ReceiptText => ({ text, size: "tall", bold: true, invert: true, pre: true })
  const parts = paymentParts(order)
  if (parts.length < 2) return [{ text: paymentLine(order), size: "tall", bold: true, invert: true }]
  const lines = parts.map((p) => line(pair(p.method === "CARTAO" ? "CARTÃO (MAQUININHA)" : upper(paymentLabel(p.method)), amount(p.amount))))
  const change = changeOf(order)
  if (order.paid) lines.push(line("PAGO"))
  else if (change !== null && change > 0) lines.push(line(pair("TROCO", amount(change))))
  return lines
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

/**
 * O primeiro nome ou, sem ele, o fim do telefone, para achar a conversa e chamar quem veio retirar. O
 * bairro sai antes (`personName`): cortar direto a primeira palavra já deixou só o bairro. NFKC: as letras enfeitadas ("𝓜𝓪𝓻𝓲𝓪") viram as comuns, que a impressora tem.
 */
function nameLine(order: ReceiptOrder): string | null {
  const name = sanitize((order.customerName ?? "").normalize("NFKC"))
  const person = personName(name)
  if (person) return firstName(person)
  return order.customerPhone ? `Final ${order.customerPhone.slice(-4)}` : null
}

function who(order: ReceiptOrder): ReceiptLine[] {
  const lines: ReceiptLine[] = [{ text: order.pickup ? "RETIRADA NO BALCÃO" : "ENTREGA", size: "big", bold: true, align: "center" }]
  const name = nameLine(order)
  if (name) lines.push({ text: name, size: "big", bold: true, align: "center" })
  return lines
}

const isRule = (l: ReceiptLine | undefined) => l !== undefined && "text" in l && /^([=-])\1+$/.test(l.text)

function body(order: ReceiptOrder): ReceiptLine[] {
  const lines: ReceiptLine[] = [rule("=")]
  // Sem observação ou endereço, não sai uma linha "-" colada na "=".
  const separate = () => {
    if (!isRule(lines[lines.length - 1])) lines.push(rule("-"))
  }
  for (const item of order.items.filter((i) => i.fryable)) {
    // O sabor leva só o preço dele: os acréscimos têm a própria linha, e a soma bate com "Itens".
    const extras = item.extraPrices.reduce((sum, p) => sum + p, 0) * item.quantity
    lines.push(...itemLines(`${item.quantity}x ${item.name}`, item.lineTotal - extras))
    for (const removal of item.removals ?? []) {
      lines.push({ text: `   ${upper(`sem ${removal}`)}`, size: "tall", bold: true, invert: true, pre: true })
    }
    lines.push(...extraLines(item))
  }
  for (const drink of order.items.filter((i) => !i.fryable)) lines.push(...drinkLines(`${drink.quantity}x ${drink.name}`, drink.lineTotal))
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
    ...paymentLines(order),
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
    ...itemLines("2x Pizza", 36),
    { text: "   SEM TOMATE", size: "tall", bold: true, invert: true, pre: true },
    { text: pair("   + Bacon", "10,00"), bold: true, pre: true },
    ...drinkLines("1x Coca-Cola 2 L", 16),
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
