import type { Catalog, CatalogProduct } from "@/lib/catalog"
import type { CityStreet } from "@/lib/maps/streetMatch"
import { normalizeName } from "@/lib/voice/fuzzy"
import { CHAT_INTENTS, QUESTION_TOPICS, UNCLEAR_KINDS } from "@/lib/voice/schema"
import { validateVoiceOrder, VoiceOutputError, type VoiceItem, type VoiceResult } from "@/lib/voice/validate"

// Confere a leitura da conversa contra o cardápio. O pedido passa pela mesma conferência da voz e do
// print; aqui entram só os campos que a conversa tem a mais.

export type Intent = (typeof CHAT_INTENTS)[number]
export type Unclear = { heard: string; kind: (typeof UNCLEAR_KINDS)[number]; options: CatalogProduct[] }
export type Question = { heard: string; topic: (typeof QUESTION_TOPICS)[number]; product: CatalogProduct | null }

export type ChatRead = {
  order: VoiceResult
  unclear: Unclear[]
  usualAddress: boolean
  /** Troco pedido, mesmo se for menor que o total (`order.changeFor` já vem sem ele nesse caso). */
  changeFor: number | null
  noChange: boolean
  questions: Question[]
  intent: Intent
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v)
const list = (v: unknown) => (Array.isArray(v) ? v.filter(isObject) : [])
const text = (v: unknown) => (typeof v === "string" ? v.trim() : "")
const oneOf = <T extends string>(options: readonly T[], v: unknown, fallback: T): T => options.find((o) => o === v) ?? fallback

const SIZE_SAID = /\b(lata|latinha|litrao|litros?|garrafa|pet|grande|pequen[ao]|\d+ ?(l|lt|lts|ml))\b/
const SIZE_IN_NAME = /\b(lata|\d+ (l|ml))\b/g
const drinkName = (p: CatalogProduct) => normalizeName(p.name).replace(SIZE_IN_NAME, "").replace(/\s+/g, " ").trim()

/** A mesma bebida em outros tamanhos (com ela junto), quando o cliente não disse o tamanho. */
function sizesInDoubt(item: VoiceItem, catalog: Catalog): CatalogProduct[] {
  const product = catalog.products.find((p) => p.id === item.productId)
  if (!product || normalizeName(product.name).match(SIZE_IN_NAME) === null) return []
  if (SIZE_SAID.test(normalizeName(item.heard))) return []
  const same = catalog.products.filter((p) => p.categorySlug === product.categorySlug && drinkName(p) === drinkName(product))
  return same.length > 1 ? same : []
}

/** `sizeAsked`: o tamanho já foi perguntado; a resposta ("lata") vem solta e fica por conta da leitura. */
export function checkChat(raw: unknown, catalog: Catalog, opts: { sizeAsked?: boolean; streets?: CityStreet[] } = {}): ChatRead {
  if (!isObject(raw)) throw new VoiceOutputError("resposta sem o formato esperado")
  const products = new Map(catalog.products.map((p) => [p.id, p]))

  const change = typeof raw.changeFor === "number" && Number.isFinite(raw.changeFor) && raw.changeFor > 0 ? raw.changeFor : null
  // "Troco pra 50" sem dizer mais nada só pode ser dinheiro.
  const paymentMethod = change !== null && !["PIX", "CARTAO"].includes(text(raw.paymentMethod)) ? "DINHEIRO" : raw.paymentMethod
  const order = validateVoiceOrder({ ...raw, paymentMethod }, catalog, opts.streets)

  const unclear: Unclear[] = list(raw.unclear)
    .filter((u) => text(u.heard))
    .map((u) => ({
      heard: text(u.heard),
      kind: oneOf(UNCLEAR_KINDS, u.kind, "SABOR"),
      options: (Array.isArray(u.options) ? u.options : []).flatMap((id) => products.get(id as number) ?? []),
    }))
  if (!opts.sizeAsked) {
    order.items = order.items.filter((item) => {
      const options = sizesInDoubt(item, catalog)
      if (options.length === 0) return true
      unclear.push({ heard: item.heard, kind: "TAMANHO", options })
      return false
    })
  }

  return {
    order,
    unclear,
    usualAddress: raw.usualAddress === true,
    changeFor: order.paymentMethod === "DINHEIRO" ? change : null,
    noChange: raw.noChange === true,
    questions: list(raw.questions).map((q) => ({
      heard: text(q.heard),
      topic: oneOf(QUESTION_TOPICS, q.topic, "OUTRA"),
      product: products.get(q.productId as number) ?? null,
    })),
    intent: oneOf(CHAT_INTENTS, raw.intent, "OUTRO"),
  }
}
