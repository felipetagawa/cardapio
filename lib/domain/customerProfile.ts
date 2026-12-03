import type { PaymentMethod } from "./format"
import type { ParsedAddress } from "@/lib/maps/parsePlace"

// Dados do cliente guardados no próprio celular depois do primeiro pedido (sem login).
export const CUSTOMER_KEY = "jp_customer_v1"

export type SavedCustomer = {
  name: string
  phone: string
  street: string
  number: string
  complement: string
  neighborhood: string
  reference: string
  /** Ponto do mapa da sugestão do Google; some quando o cliente muda a rua. */
  place: ParsedAddress | null
  paymentMethod: PaymentMethod | null
}

const PAYMENTS: PaymentMethod[] = ["PIX", "DINHEIRO", "CARTAO"]
const str = (v: unknown) => (typeof v === "string" ? v : "")

export function parseSavedCustomer(raw: string | null): SavedCustomer | null {
  if (!raw) return null
  let data: Record<string, unknown>
  try {
    data = JSON.parse(raw)
  } catch {
    return null
  }
  if (!data || typeof data !== "object") return null
  const name = str(data.name).trim()
  const street = str(data.street).trim()
  if (!name || !street) return null
  const place = data.place && typeof data.place === "object" && typeof (data.place as ParsedAddress).lat === "number"
    ? (data.place as ParsedAddress)
    : null
  return {
    name,
    phone: str(data.phone),
    street,
    number: str(data.number),
    complement: str(data.complement),
    neighborhood: str(data.neighborhood),
    reference: str(data.reference),
    place,
    paymentMethod: PAYMENTS.includes(data.paymentMethod as PaymentMethod) ? (data.paymentMethod as PaymentMethod) : null,
  }
}

/** "Rua X, 120, casa 2 - Centro" */
export function addressSummary(c: SavedCustomer): string {
  const line = [c.street, c.number, c.complement].map((s) => s.trim()).filter(Boolean).join(", ")
  return c.neighborhood.trim() ? `${line} - ${c.neighborhood.trim()}` : line
}
