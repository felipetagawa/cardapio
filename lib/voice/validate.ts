import type { Catalog } from "@/lib/catalog"
import { personName } from "@/lib/domain/personName"
import type { PaymentMethod } from "@/lib/domain/format"
import { cashDue, resolveSplit, type Split, type SplitSaid } from "@/lib/domain/payment"
import { priceOrder } from "@/lib/domain/pricing"
import { normalizeRemovals } from "@/lib/domain/removals"
import { normalizePhoneBR } from "@/lib/domain/whatsapp"
import { CITY_STREETS, matchStreet, streetFullName, type CityStreet } from "@/lib/maps/streetMatch"
import { closestProducts } from "./fuzzy"
import { extrasFor, MAX_EXTRAS_PER_ITEM as MAX_EXTRAS, MAX_SAME_EXTRA } from "@/lib/domain/extras"

// Confere a resposta do Gemini contra o cardápio. Nada do modelo entra sem passar por aqui:
// produto e acréscimo têm de existir, quantidade de 1 a 30, pagamento conhecido.

export class VoiceOutputError extends Error {}

export const MAX_VOICE_QUANTITY = 30

export type Suggestion = { productId: number; name: string }

export type VoiceProblem =
  | { kind: "unknownItem"; heard: string; quantity: number; suggestions: Suggestion[] }
  | { kind: "unknownExtra"; heard: string; productName: string }
  | { kind: "badQuantity"; heard: string; quantity: number }
  | { kind: "noItems" }
  | { kind: "noAddress" }
  | { kind: "noNumber" }
  | { kind: "noPayment" }
  | { kind: "badChange" }
  | { kind: "badSplit" }
  | { kind: "badPhone" }

export type VoiceItem = { productId: number; name: string; quantity: number; extraIds: number[]; removals: string[]; heard: string }

/**
 * Rua ouvida conferida com a lista de ruas da cidade. fixed: trocada sozinha (`street` é a da lista,
 * `heardStreet` a ouvida); ok: é da lista; weak: talvez uma de `streetOptions`; none: não achou.
 */
export type StreetCheck = "fixed" | "ok" | "weak" | "none"

export type VoiceAddress = {
  street: string
  number: string
  neighborhood: string
  reference: string
  heardStreet: string
  streetCheck: StreetCheck
  streetOptions: string[]
}

export type VoiceResult = {
  items: VoiceItem[]
  problems: VoiceProblem[]
  customerName: string | null
  /** Como no campo do painel: DDD e número, sem o 55. */
  phone: string | null
  pickup: boolean
  address: VoiceAddress | null
  paymentMethod: PaymentMethod | null
  /** Segunda forma, já com o valor; null com uma forma só, ou se faltou o valor (`badSplit`). */
  split: Split | null
  /** A segunda forma como foi dita, para refazer a conta com o total com entrega. */
  splitSaid: SplitSaid | null
  changeFor: number | null
  paid: boolean
  note: string | null
  transcript: string
}

const PAYMENTS: PaymentMethod[] = ["PIX", "DINHEIRO", "CARTAO"]

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v)
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const text = (v: unknown): string => (typeof v === "string" ? v.trim() : "")
const int = (v: unknown): number | null => (typeof v === "number" && Number.isInteger(v) ? v : null)
const money = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : null)
const orNull = (s: string) => (s === "" ? null : s)

/** Texto da resposta do modelo → objeto. JSON quebrado é erro (o formulário fica como estava). */
export function parseModelJson(raw: string | undefined): unknown {
  if (!raw || !raw.trim()) throw new VoiceOutputError("resposta vazia")
  try {
    return JSON.parse(raw)
  } catch {
    throw new VoiceOutputError("resposta não é JSON")
  }
}

/** Rua ouvida → rua da lista da cidade (sem IA: lib/maps/streetMatch.ts). */
export function checkStreet(heard: string, streets: CityStreet[] = CITY_STREETS): Pick<VoiceAddress, "street" | "heardStreet" | "streetCheck" | "streetOptions"> {
  const m = matchStreet(heard, streets)
  if (m.status === "strong") return { street: streetFullName(m.street), heardStreet: heard, streetCheck: m.changed ? "fixed" : "ok", streetOptions: [] }
  if (m.status === "weak") return { street: heard, heardStreet: heard, streetCheck: "weak", streetOptions: m.options.map(streetFullName) }
  return { street: heard, heardStreet: heard, streetCheck: "none", streetOptions: [] }
}

export function validateVoiceOrder(raw: unknown, catalog: Catalog, streets: CityStreet[] = CITY_STREETS): VoiceResult {
  if (!isObject(raw)) throw new VoiceOutputError("resposta sem o formato esperado")
  const products = new Map(catalog.products.map((p) => [p.id, p]))
  const extras = new Map(catalog.extras.map((e) => [e.id, e]))
  const problems: VoiceProblem[] = []
  const items: VoiceItem[] = []

  for (const entry of list(raw.items)) {
    if (!isObject(entry)) continue
    const heard = text(entry.heard)
    const quantity = int(entry.quantity)
    const product = products.get(int(entry.productId) ?? -1)
    if (!product) {
      problems.push({
        kind: "unknownItem",
        heard: heard || "item",
        quantity: quantity !== null && quantity >= 1 && quantity <= MAX_VOICE_QUANTITY ? quantity : 1,
        suggestions: heard ? closestProducts(heard, catalog.products) : [],
      })
      continue
    }
    if (quantity === null || quantity < 1 || quantity > MAX_VOICE_QUANTITY) {
      problems.push({ kind: "badQuantity", heard: heard || product.name, quantity: quantity ?? 0 })
      continue
    }
    const extraIds: number[] = []
    const allowed = extrasFor(product, catalog.extras)
    for (const id of list(entry.extraIds)) {
      const extra = extras.get(int(id) ?? -1)
      if (!extra || !allowed.some((a) => a.id === extra.id)) {
        problems.push({ kind: "unknownExtra", heard: extra?.name ?? String(id), productName: product.name })
        continue
      }
      // Repetido vale ("carne + carne"), até MAX_SAME_EXTRA do mesmo.
      const same = extraIds.filter((x) => x === extra.id).length
      if (same < MAX_SAME_EXTRA && extraIds.length < MAX_EXTRAS) extraIds.push(extra.id)
    }
    const removals = product.allowExtras ? normalizeRemovals(entry.removals) : []
    items.push({ productId: product.id, name: product.name, quantity, extraIds, removals, heard })
  }

  for (const entry of list(raw.unknown)) {
    if (!isObject(entry)) continue
    const heard = text(entry.heard)
    if (!heard) continue
    const quantity = int(entry.quantity)
    problems.push({
      kind: "unknownItem",
      heard,
      quantity: quantity !== null && quantity >= 1 && quantity <= MAX_VOICE_QUANTITY ? quantity : 1,
      suggestions: closestProducts(heard, catalog.products),
    })
  }
  if (items.length === 0 && !problems.some((p) => p.kind === "unknownItem" || p.kind === "badQuantity")) {
    problems.push({ kind: "noItems" })
  }

  const pickup = raw.pickup === true
  let address: VoiceAddress | null = null
  if (!pickup) {
    const a = isObject(raw.address) ? raw.address : {}
    const street = text(a.street)
    if (!street) problems.push({ kind: "noAddress" })
    else {
      address = { ...checkStreet(street, streets), number: text(a.number), neighborhood: text(a.neighborhood), reference: text(a.reference) }
      if (!address.number) problems.push({ kind: "noNumber" })
    }
  }

  const payment = (v: unknown) => PAYMENTS.find((p) => p === text(v)) ?? null
  const second = payment(raw.secondPayment)
  const paymentMethod = payment(raw.paymentMethod) ?? second
  const splitSaid: SplitSaid | null =
    second && second !== paymentMethod
      ? { method: second, amount: money(raw.secondAmount), mainAmount: money(raw.paymentAmount), half: raw.splitHalf === true }
      : null
  if (!paymentMethod) problems.push({ kind: "noPayment" })
  // Com duas formas, é a parte do Pix: o pedido inteiro não está pago.
  const paid = (paymentMethod === "PIX" || splitSaid?.method === "PIX") && raw.paid === true

  const total = priceOrder(
    items.map((i) => ({
      unitPrice: products.get(i.productId)!.price,
      extrasPrice: i.extraIds.reduce((s, id) => s + (extras.get(id)?.price ?? 0), 0),
      quantity: i.quantity,
    })),
    pickup,
    false, // pedido do painel: a taxa começa desligada
  ).total
  const resolved = splitSaid && resolveSplit(total, splitSaid)
  const split = typeof resolved === "string" ? null : resolved
  if (splitSaid && !split) problems.push({ kind: "badSplit" })

  let changeFor: number | null = null
  const change = money(raw.changeFor)
  if (change !== null) {
    const cash = cashDue({ total, paymentMethod, split })
    if (cash !== null && change >= cash) changeFor = change
    else problems.push({ kind: "badChange" })
  }

  let phone: string | null = null
  const spokenPhone = text(raw.phone)
  if (spokenPhone) {
    const normalized = normalizePhoneBR(spokenPhone)
    if (normalized) phone = normalized.startsWith("55") ? normalized.slice(2) : normalized
    else problems.push({ kind: "badPhone" })
  }

  return {
    items,
    problems,
    customerName: personName(text(raw.customerName)),
    phone,
    pickup,
    address,
    paymentMethod,
    split,
    splitSaid,
    changeFor,
    paid,
    note: orNull(text(raw.note)),
    transcript: text(raw.transcript),
  }
}

/** "Falar o sabor": só os itens e o que não temos. Endereço, pagamento e nome não valem aqui. */
export function itemOnly(r: VoiceResult): VoiceResult {
  return {
    items: r.items,
    problems: r.problems.filter((p) => p.kind === "unknownItem" || p.kind === "badQuantity" || p.kind === "unknownExtra" || p.kind === "noItems"),
    customerName: null,
    phone: null,
    pickup: false,
    address: null,
    paymentMethod: null,
    split: null,
    splitSaid: null,
    changeFor: null,
    paid: false,
    note: null,
    transcript: r.transcript,
  }
}
