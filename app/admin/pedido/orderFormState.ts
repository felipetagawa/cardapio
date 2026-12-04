import type { Catalog } from "@/lib/catalog"
import { changeToBring, priceOrder } from "@/lib/domain/pricing"
import type { Stage } from "@/lib/domain/stage"
import type { ParsedAddress } from "@/lib/maps/parsePlace"
import type { OrderInput, PaymentMethod, QueueOrder } from "@/lib/orders/types"
import { normalizeRemovals, removalsKey } from "@/lib/domain/removals"

export type FormLine = { key: string; productId: number; quantity: number; extraIds: number[]; removals: string[] }

export type FormState = {
  lines: FormLine[]
  customerName: string
  customerPhone: string
  pickup: boolean
  addressText: string
  place: ParsedAddress | null
  /** Bairro de um endereço sem ponto no mapa (o do ponto, quando há, vem em `place`). */
  neighborhood: string
  note: string
  paymentMethod: PaymentMethod | null
  changeFor: number | null
  paid: boolean
  /** Taxa de entrega de R$ 5, escolhida no botão (desligada por padrão). */
  chargeDelivery: boolean
}

export type KnownCustomer = {
  name: string | null
  address: string
  neighborhood: string | null
  lat: number | null
  lng: number | null
  /** false quando o último pedido ficou com "Confirmar endereço". */
  inCity: boolean
}

export type FormAction =
  | { type: "bump"; productId: number; delta: 1 | -1 }
  | { type: "lineQty"; key: string; delta: 1 | -1 }
  | { type: "removeLine"; key: string }
  | { type: "toggleExtra"; key: string; extraId: number }
  | { type: "setRemovals"; key: string; removals: string[] }
  | { type: "addLine"; productId: number; quantity: number; extraIds: number[]; removals: string[] }
  | { type: "set"; patch: Partial<FormState> }
  | { type: "useCustomer"; customer: KnownCustomer }

export type Missing = "sabores" | "endereço"

export const EMPTY_FORM: FormState = {
  lines: [],
  customerName: "",
  customerPhone: "",
  pickup: false,
  addressText: "",
  place: null,
  neighborhood: "",
  note: "",
  paymentMethod: null,
  changeFor: null,
  paid: false,
  chargeDelivery: false,
}

// Produto + acréscimos + o que foi tirado. Sem remoções a chave é a mesma de antes.
export function lineKey(productId: number, extraIds: number[], removals: string[] = []): string {
  const base = `${productId}:${[...extraIds].sort((a, b) => a - b).join(",")}`
  return removals.length ? `${base}:${removalsKey(removals)}` : base
}

function makeLine(productId: number, extraIds: number[], quantity: number, removals: string[] = []): FormLine {
  const sorted = [...extraIds].sort((a, b) => a - b)
  const clean = normalizeRemovals(removals)
  return { key: lineKey(productId, sorted, clean), productId, quantity, extraIds: sorted, removals: clean }
}

// Soma `delta` na linha `key`; cria a linha (no fim, ou logo depois de `after`) se ela não existe.
// Quantidade 0 tira a linha.
function addTo(lines: FormLine[], line: FormLine, delta: number, after?: string): FormLine[] {
  const at = lines.findIndex((l) => l.key === line.key)
  if (at >= 0) {
    const quantity = lines[at].quantity + delta
    return quantity > 0
      ? lines.map((l, i) => (i === at ? { ...l, quantity } : l))
      : lines.filter((_, i) => i !== at)
  }
  if (delta <= 0) return lines
  const created = { ...line, quantity: delta }
  const anchor = after === undefined ? -1 : lines.findIndex((l) => l.key === after)
  if (anchor < 0) return [...lines, created]
  return [...lines.slice(0, anchor + 1), created, ...lines.slice(anchor + 1)]
}

function toggleExtra(lines: FormLine[], key: string, extraId: number): FormLine[] {
  const line = lines.find((l) => l.key === key)
  if (!line) return lines
  const extraIds = line.extraIds.includes(extraId)
    ? line.extraIds.filter((id) => id !== extraId)
    : [...line.extraIds, extraId]
  return moveOne(lines, line, makeLine(line.productId, extraIds, 1, line.removals))
}

// Um pastel da linha passa a ser `target` (outro acréscimo ou outra remoção). Linha com várias
// unidades: só um muda; se já existe linha igual a `target`, ele entra nela.
function moveOne(lines: FormLine[], line: FormLine, target: FormLine): FormLine[] {
  if (target.key === line.key) return lines
  if (line.quantity > 1) return addTo(addTo(lines, line, -1), target, 1, line.key)
  if (lines.some((l) => l.key === target.key)) return addTo(lines.filter((l) => l.key !== line.key), target, 1)
  return lines.map((l) => (l.key === line.key ? target : l))
}

function setRemovals(lines: FormLine[], key: string, removals: string[]): FormLine[] {
  const line = lines.find((l) => l.key === key)
  if (!line) return lines
  return moveOne(lines, line, makeLine(line.productId, line.extraIds, 1, removals))
}

export function formReducer(state: FormState, action: FormAction): FormState {
  switch (action.type) {
    case "bump":
      return { ...state, lines: addTo(state.lines, makeLine(action.productId, [], 1), action.delta) }
    case "lineQty": {
      const line = state.lines.find((l) => l.key === action.key)
      return line ? { ...state, lines: addTo(state.lines, line, action.delta) } : state
    }
    case "removeLine":
      return { ...state, lines: state.lines.filter((l) => l.key !== action.key) }
    case "toggleExtra":
      return { ...state, lines: toggleExtra(state.lines, action.key, action.extraId) }
    case "setRemovals":
      return { ...state, lines: setRemovals(state.lines, action.key, action.removals) }
    case "addLine":
      // Pedido por voz: soma numa linha igual (mesmo produto, acréscimos e remoções) se ela existe.
      return {
        ...state,
        lines: addTo(state.lines, makeLine(action.productId, action.extraIds, 1, action.removals), action.quantity),
      }
    case "set":
      return { ...state, ...action.patch }
    case "useCustomer": {
      const c = action.customer
      const place: ParsedAddress | null =
        c.lat !== null && c.lng !== null
          ? {
              formattedAddress: c.address,
              neighborhood: c.neighborhood,
              lat: c.lat,
              lng: c.lng,
              // O ponto veio de um pedido anterior desse cliente; se ficou para confirmar, continua.
              inCity: c.inCity,
              route: null,
              streetNumber: null,
            }
          : null
      return {
        ...state,
        customerName: state.customerName.trim() === "" ? (c.name ?? "") : state.customerName,
        pickup: false,
        addressText: c.address,
        place,
        neighborhood: c.neighborhood ?? "",
      }
    }
  }
}

// O ponto do mapa continua valendo enquanto o texto é o da sugestão escolhida. Sugestão só da rua
// (sem número) aceita o número digitado depois: o ponto da rua basta para o mapa.
export function keepPlaceForText(place: ParsedAddress | null, text: string): ParsedAddress | null {
  if (!place) return null
  if (text === place.formattedAddress) return place
  if (place.streetNumber === null && place.route !== null && text.trim().startsWith(place.route)) {
    return { ...place, formattedAddress: text }
  }
  return null
}

export const phoneDigits = (phone: string) => phone.replace(/\D/g, "")

// O cliente é procurado quando o telefone já tem DDD e número (10 ou mais dígitos), ou é um celular
// local de 9 dígitos (o DDD 17 entra sozinho), ainda com a pessoa no campo: o aviso "Já pediu
// antes" aparece antes de ela chegar nos sabores.
export function shouldLookupPhone(digits: string): boolean {
  return digits.length >= 10 || (digits.length === 9 && digits.startsWith("9"))
}

const LABEL_SEND = "Mandar pra fila"
const LABEL_DRAFT = "Guardar como rascunho"
const LABEL_SAVE = "Salvar"

export function formStatus(
  state: FormState,
  catalog: Catalog,
  editing: Stage | null
): { subtotal: number; deliveryFee: number; total: number; change: number | null; missing: Missing[]; label: string } {
  const priced = state.lines.flatMap((line) => {
    const product = catalog.products.find((p) => p.id === line.productId)
    if (!product) return []
    const extrasPrice = line.extraIds.reduce(
      (sum, id) => sum + (catalog.extras.find((e) => e.id === id)?.price ?? 0),
      0
    )
    return [{ unitPrice: product.price, extrasPrice, quantity: line.quantity }]
  })
  const { subtotal, deliveryFee, total } = priceOrder(priced, state.pickup, state.chargeDelivery)
  const change = state.paymentMethod === "DINHEIRO" ? changeToBring(total, state.changeFor) : null

  const missing: Missing[] = []
  if (state.lines.length === 0) missing.push("sabores")
  if (!state.pickup && state.addressText.trim() === "") missing.push("endereço")

  const label =
    missing.length > 0 ? LABEL_DRAFT : editing !== null && editing !== "DRAFT" ? LABEL_SAVE : LABEL_SEND
  return { subtotal, deliveryFee, total, change, missing, label }
}

// O telefone vem guardado com 55 na frente; no campo ele aparece como a pessoa digitaria.
function phoneForField(phone: string | null): string {
  if (!phone) return ""
  return phone.startsWith("55") && phone.length >= 12 ? phone.slice(2) : phone
}

export function fromQueueOrder(o: QueueOrder): FormState {
  // Linhas iguais (o link do cliente pode mandar repetidas) viram uma só.
  const lines = o.items.reduce<FormLine[]>(
    (acc, item) => addTo(acc, makeLine(item.productId, item.extraIds, 1, item.removals), item.quantity),
    []
  )
  const place: ParsedAddress | null =
    o.lat !== null && o.lng !== null
      ? {
          formattedAddress: o.address ?? "",
          neighborhood: o.neighborhood,
          lat: o.lat,
          lng: o.lng,
          inCity: !o.addressNeedsCheck,
          route: null,
          streetNumber: null,
        }
      : null
  return {
    lines,
    customerName: o.customerName ?? "",
    customerPhone: phoneForField(o.customerPhone),
    pickup: o.pickup,
    addressText: o.address ?? "",
    place,
    neighborhood: o.neighborhood ?? "",
    note: o.note ?? "",
    paymentMethod: o.paymentMethod,
    changeFor: o.changeFor,
    paid: o.paid,
    // Pedido que já tinha taxa (do link, ou de antes desta mudança) abre com o botão ligado.
    chargeDelivery: o.deliveryFee > 0,
  }
}

const textOrNull = (s: string) => (s.trim() === "" ? null : s.trim())

export function toOrderInput(state: FormState): OrderInput {
  const place = state.pickup ? null : state.place
  return {
    customerName: textOrNull(state.customerName),
    customerPhone: textOrNull(state.customerPhone),
    pickup: state.pickup,
    address: state.pickup ? null : place ? textOrNull(place.formattedAddress) : textOrNull(state.addressText),
    neighborhood: state.pickup ? null : (place?.neighborhood ?? textOrNull(state.neighborhood)),
    lat: place?.lat ?? null,
    lng: place?.lng ?? null,
    addressInCity: place?.inCity ?? false,
    note: textOrNull(state.note),
    paymentMethod: state.paymentMethod,
    changeFor: state.paymentMethod === "DINHEIRO" ? state.changeFor : null,
    paid: state.paid,
    items: state.lines.map((l) => ({ productId: l.productId, quantity: l.quantity, extraIds: l.extraIds, removals: l.removals })),
    chargeDelivery: state.chargeDelivery,
  }
}
