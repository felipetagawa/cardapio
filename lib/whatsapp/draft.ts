import type { Catalog } from "@/lib/catalog"
import { sameAddress } from "@/lib/domain/changes"
import type { findCustomer } from "@/lib/orders/service"
import type { OrderInput } from "@/lib/orders/types"
import type { ChatOrder } from "./order"

/** Pedido montado até aqui, guardado na conversa. Com `missing`, só sai passando pela tela de correção. */
export type Draft = {
  order: ChatOrder
  /** O que falta para o pedido estar completo, em frases. */
  missing: string[]
  /** Nome dito na conversa. */
  name: string | null
}

type Customer = Awaited<ReturnType<typeof findCustomer>>
type Contact = { phone: string | null; name: string | null }

/** Rascunho da conversa → pedido, como o painel e o link mandam. */
export function draftInput(draft: Draft, contact: Contact, customer: Customer): OrderInput {
  const o = draft.order
  // Endereço igual ao do último pedido: aproveita o ponto no mapa. Senão, a Fila pede para confirmar.
  const known = !o.pickup && o.address !== null && customer !== null && sameAddress(customer.address, o.address) ? customer : null
  const note = [o.note, !o.pickup && o.reference ? `Ref.: ${o.reference}` : null].filter(Boolean).join(". ")
  return {
    customerName: draft.name ?? customer?.name ?? contact.name,
    customerPhone: contact.phone,
    pickup: o.pickup,
    address: o.pickup ? null : o.address,
    neighborhood: o.pickup ? null : (o.neighborhood ?? known?.neighborhood ?? null),
    lat: known?.lat ?? null,
    lng: known?.lng ?? null,
    addressInCity: known?.inCity ?? false,
    note: note || null,
    paymentMethod: o.paymentMethod,
    split: o.split ?? null,
    changeFor: o.changeFor,
    paid: o.paid,
    items: o.items.map((i) => ({ productId: i.productId, quantity: i.quantity, extraIds: i.extraIds, removals: i.removals })),
  }
}

/** Itens com os nomes dos acréscimos, para mostrar no painel. */
export function draftItems(draft: Draft, catalog: Catalog) {
  return draft.order.items.map((i) => ({
    name: i.name,
    quantity: i.quantity,
    removals: i.removals,
    extras: i.extraIds.flatMap((id) => catalog.extras.find((e) => e.id === id)?.name ?? []),
  }))
}
