import { normalizePhoneBR } from "@/lib/domain/whatsapp"
import { normalizeRemovals } from "@/lib/domain/removals"
import { MAX_EXTRAS_PER_ITEM, MAX_SAME_EXTRA } from "@/lib/domain/extras"
import { paymentLabel } from "@/lib/domain/format"
import type { Split } from "@/lib/domain/payment"
import { ValidationError, type OrderInput, type PaymentMethod } from "./types"

const PAYMENT_METHODS: PaymentMethod[] = ["PIX", "DINHEIRO", "CARTAO"]
const MAX_QUANTITY = 50

function text(value: unknown): string | null {
  if (typeof value !== "string") return null
  const trimmed = value.trim()
  return trimmed === "" ? null : trimmed
}

function finiteNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null
}

// O mesmo acréscimo pode repetir ("carne + carne"), até MAX_SAME_EXTRA vezes.
function tooManyOfOne(ids: number[]): boolean {
  const counts = new Map<number, number>()
  for (const id of ids) counts.set(id, (counts.get(id) ?? 0) + 1)
  return Array.from(counts.values()).some((c) => c > MAX_SAME_EXTRA)
}

function isId(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value > 0
}

/** A segunda forma: outra que a primeira, e com valor. Se cabe no total, quem confere é o serviço. */
function parseSplit(value: unknown, main: PaymentMethod | null): Split | null {
  if (value === undefined || value === null) return null
  const { method, amount } = value as Record<string, unknown>
  if (!main || method === main || !PAYMENT_METHODS.includes(method as PaymentMethod)) throw new ValidationError("Forma de pagamento inválida")
  const rounded = Math.round((finiteNumber(amount) ?? 0) * 100) / 100
  if (rounded <= 0) throw new ValidationError(`Escreva quanto vai ser em ${paymentLabel(method as PaymentMethod)}`)
  return { method: method as PaymentMethod, amount: rounded }
}

export function parseOrderInput(body: unknown): OrderInput {
  if (typeof body !== "object" || body === null) throw new ValidationError("Pedido inválido")
  const b = body as Record<string, unknown>

  if (!Array.isArray(b.items)) throw new ValidationError("Itens devem ser uma lista")
  const items = b.items.map((raw) => {
    const item = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>
    if (!isId(item.productId)) throw new ValidationError("Produto inválido")
    const quantity = item.quantity
    if (typeof quantity !== "number" || !Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QUANTITY) {
      throw new ValidationError(`Quantidade deve ser de 1 a ${MAX_QUANTITY}`)
    }
    const extraIds = item.extraIds ?? []
    if (
      !Array.isArray(extraIds) ||
      !extraIds.every(isId) ||
      extraIds.length > MAX_EXTRAS_PER_ITEM ||
      tooManyOfOne(extraIds as number[])
    ) {
      throw new ValidationError("Acréscimo inválido")
    }
    if (item.removals !== undefined && item.removals !== null && !Array.isArray(item.removals)) {
      throw new ValidationError("Ingrediente para tirar inválido")
    }
    return { productId: item.productId, quantity, extraIds: extraIds as number[], removals: normalizeRemovals(item.removals) }
  })

  let paymentMethod: PaymentMethod | null = null
  if (b.paymentMethod !== undefined && b.paymentMethod !== null) {
    if (!PAYMENT_METHODS.includes(b.paymentMethod as PaymentMethod)) {
      throw new ValidationError("Forma de pagamento inválida")
    }
    paymentMethod = b.paymentMethod as PaymentMethod
  }

  const phone = text(b.customerPhone)
  const changeFor = finiteNumber(b.changeFor)
  const split = parseSplit(b.split, paymentMethod)

  return {
    customerName: text(b.customerName),
    customerPhone: phone === null ? null : normalizePhoneBR(phone),
    pickup: b.pickup === true,
    address: text(b.address),
    neighborhood: text(b.neighborhood),
    lat: finiteNumber(b.lat),
    lng: finiteNumber(b.lng),
    addressInCity: b.addressInCity === true,
    note: text(b.note),
    paymentMethod,
    split,
    changeFor: changeFor !== null && changeFor > 0 ? changeFor : null,
    paid: b.paid === true,
    items,
    chargeDelivery: typeof b.chargeDelivery === "boolean" ? b.chargeDelivery : undefined,
  }
}
