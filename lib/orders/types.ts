import type { PaymentMethod } from "@/lib/domain/format"
import type { Split } from "@/lib/domain/payment"
import type { Stage, StageAction } from "@/lib/domain/stage"

export type { PaymentMethod }

export class ValidationError extends Error {}
export class NotFoundError extends Error {}
export class StoreClosedError extends Error {}
export class ChangeNotSeenError extends Error {}
/** Chegou mensagem do cliente depois do que estava na tela. */
export class ConversationChangedError extends Error {}

export type OrderInput = {
  customerName: string | null
  customerPhone: string | null
  pickup: boolean
  address: string | null
  neighborhood: string | null
  lat: number | null
  lng: number | null
  addressInCity: boolean
  note: string | null
  paymentMethod: PaymentMethod | null
  /** Segunda forma e o valor dela; o resto do total é em `paymentMethod`. */
  split: Split | null
  changeFor: number | null
  paid: boolean
  items: { productId: number; quantity: number; extraIds: number[]; removals?: string[] }[]
  /** Taxa de entrega escolhida no painel. Sem o campo (link do cliente): regra automática. */
  chargeDelivery?: boolean
}

/** De onde o pedido veio: lançado no painel, link do cliente, conversa do WhatsApp ou atalho do iPhone. */
export type OrderSource = "PANEL" | "WEB" | "WHATSAPP" | "SHORTCUT"

export type OrderAction = StageAction | "pin" | "ackChange" | "printed" | "reprint" | "togglePaid"

export type QueueOrder = {
  id: number
  number: number
  /** Dia de trabalho (AAAA-MM-DD) em que o pedido entrou; o número só vale dentro dele. */
  businessDay: string
  stage: Stage
  source: OrderSource
  createdAt: string
  customerName: string | null
  customerPhone: string | null
  pickup: boolean
  address: string | null
  neighborhood: string | null
  lat: number | null
  lng: number | null
  addressNeedsCheck: boolean
  note: string | null
  paymentMethod: PaymentMethod | null
  /** Segunda forma e o valor dela; o resto do total é em `paymentMethod`. */
  split: Split | null
  changeFor: number | null
  paid: boolean
  subtotal: number
  deliveryFee: number
  total: number
  pinned: boolean
  printed: boolean
  /** Trabalho de impressão mais recente que não foi descartado; null quando não há nenhum. */
  print: {
    status: "PENDING" | "PRINTING" | "PRINTED" | "CHECK" | "FAILED"
    kind: "NEW" | "CHANGED" | "COPY" | "CANCELED" | "TEST"
    manual: boolean
    reason: string | null
  } | null
  altered: boolean
  everChanged: boolean
  lastChange: { summary: string; at: string } | null
  items: {
    productId: number
    name: string
    quantity: number
    extraIds: number[]
    extras: string[]
    /** Preço de uma unidade de cada acréscimo, na mesma ordem de `extras`. */
    extraPrices: number[]
    /** O que o cliente pediu sem ("Tomate"). */
    removals: string[]
    fryable: boolean
    lineTotal: number
  }[]
}
