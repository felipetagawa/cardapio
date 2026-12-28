import { formatBRL, paymentLabel, type PaymentMethod } from "./format"
import { changeToBring } from "./pricing"

// Pedido pago de duas formas: `split` é a segunda, com o valor dela; o resto do total é em
// `paymentMethod`. Assim as duas partes sempre somam o total, mesmo se os itens mudarem.

export type Split = { method: PaymentMethod; amount: number }

/** Como o cliente disse: valor da segunda forma, da primeira, os dois, nenhum ou "metade". */
export type SplitSaid = { method: PaymentMethod; amount: number | null; mainAmount: number | null; half: boolean }

export type Payable = { total: number; paymentMethod: PaymentMethod | null; split?: Split | null; changeFor?: number | null }

const cents = (value: number) => Math.round(value * 100)

/** missing: não disse quanto em cada · mismatch: os valores não fecham com o total. */
export function resolveSplit(total: number, said: SplitSaid): Split | "missing" | "mismatch" {
  const all = cents(total)
  const { amount, mainAmount } = said
  if (amount === null && mainAmount === null && !said.half) return "missing"
  const second = amount !== null ? cents(amount) : mainAmount !== null ? all - cents(mainAmount) : Math.floor(all / 2)
  const closes = amount === null || mainAmount === null || cents(amount) + cents(mainAmount) === all
  return closes && second > 0 && second < all ? { method: said.method, amount: second / 100 } : "mismatch"
}

/** Quanto é em cada forma, o dinheiro por último (o troco vem logo depois dele). */
export function paymentParts(o: Payable): Split[] {
  if (!o.paymentMethod) return []
  if (!o.split) return [{ method: o.paymentMethod, amount: o.total }]
  const parts = [{ method: o.paymentMethod, amount: (cents(o.total) - cents(o.split.amount)) / 100 }, o.split]
  return parts.sort((a, b) => Number(a.method === "DINHEIRO") - Number(b.method === "DINHEIRO"))
}

/** A parte em dinheiro; null quando nada é em dinheiro. */
export const cashDue = (o: Payable): number | null => paymentParts(o).find((p) => p.method === "DINHEIRO")?.amount ?? null

/** Troco a levar, só sobre a parte em dinheiro. */
export function changeOf(o: Payable): number | null {
  const cash = cashDue(o)
  return cash === null ? null : changeToBring(cash, o.changeFor ?? null)
}

export const paidWith = (o: Payable, method: PaymentMethod) => paymentParts(o).some((p) => p.method === method)

/** Filtro do histórico: uma forma, ou os pedidos sem forma escolhida. */
export const PAY_FILTERS = ["PIX", "DINHEIRO", "CARTAO", "COMBINAR"] as const
export type PayFilter = (typeof PAY_FILTERS)[number]

/** Quanto do pedido entra no filtro; null quando ele não entra. Sem filtro, o total. */
export function amountIn(o: Payable, filter: PayFilter | null): number | null {
  if (filter === null) return o.total
  if (filter === "COMBINAR") return o.paymentMethod ? null : o.total
  return paymentParts(o).find((p) => p.method === filter)?.amount ?? null
}

/** "Pix" ou "Pix R$ 20,00 + Dinheiro R$ 19,00". */
export function paymentText(o: Payable): string {
  const parts = paymentParts(o)
  return parts.map((p) => (parts.length > 1 ? `${paymentLabel(p.method)} ${formatBRL(p.amount)}` : paymentLabel(p.method))).join(" + ")
}
