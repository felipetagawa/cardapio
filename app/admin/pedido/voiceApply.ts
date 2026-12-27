import { normalizeRemovals } from "@/lib/domain/removals"
import type { VoiceItem, VoiceResult } from "@/lib/voice/validate"
import { formReducer, lineKey, type FormState } from "./orderFormState"

// Contas do pedido por voz no formulário: pôr o que a voz entendeu e, em "Entender de novo",
// desfazer a tentativa anterior antes de pôr a nova. Sem React, para dar para testar.

/** Campos que a voz preencheu: ficam com um contorno até a pessoa mexer neles. */
export type VoiceField = "customerName" | "customerPhone" | "address" | "note" | "payment" | "pickup"

/** Quanto a tentativa somou em cada linha (chave da linha → unidades). */
export type VoiceAdded = Record<string, number>

export type VoiceApplied = { state: FormState; filled: VoiceField[]; added: VoiceAdded; addressApplied: boolean }

const keyOf = (productId: number, extraIds: number[], removals: string[]) => lineKey(productId, extraIds, normalizeRemovals(removals))

/** Soma `delta` na conta da linha `key`, sem ficar negativa; zero sai da conta. */
export function bumpAdded(added: VoiceAdded, key: string, delta: number): VoiceAdded {
  const quantity = Math.max(0, (added[key] ?? 0) + delta)
  const { [key]: _, ...rest } = added
  return quantity > 0 ? { ...rest, [key]: quantity } : rest
}

/** Itens sempre entram (somando em linhas iguais); campos só se ainda estão vazios. */
export function applyVoiceResult(state: FormState, r: VoiceResult, opts: { locked?: boolean } = {}): VoiceApplied {
  let next = state
  let added: VoiceAdded = {}
  for (const item of r.items) {
    next = formReducer(next, { type: "addLine", productId: item.productId, quantity: item.quantity, extraIds: item.extraIds, removals: item.removals })
    added = bumpAdded(added, keyOf(item.productId, item.extraIds, item.removals), item.quantity)
  }
  if (opts.locked) return { state: next, filled: [], added, addressApplied: false }

  const patch: Partial<FormState> = {}
  const filled: VoiceField[] = []
  if (r.customerName && !state.customerName.trim()) {
    patch.customerName = r.customerName
    filled.push("customerName")
  }
  if (r.phone && !state.customerPhone.trim()) {
    patch.customerPhone = r.phone
    filled.push("customerPhone")
  }
  const addressEmpty = !state.addressText.trim()
  let addressApplied = false
  if (r.pickup && addressEmpty && !state.pickup) {
    patch.pickup = true
    filled.push("pickup")
  }
  if (!r.pickup && r.address && addressEmpty && !state.pickup) {
    patch.addressText = r.address.street
    // Número já digitado à mão fica.
    if (!state.addressNumber.trim()) patch.addressNumber = r.address.number
    patch.place = null
    patch.neighborhood = r.address.neighborhood
    filled.push("address")
    addressApplied = true
  }
  const note = [r.note, r.address?.reference ? `Ref.: ${r.address.reference}` : null].filter(Boolean).join(". ")
  if (note && !state.note.trim()) {
    patch.note = note
    filled.push("note")
  }
  if (r.paymentMethod && !state.paymentMethod) {
    patch.paymentMethod = r.paymentMethod
    patch.split = r.split
    patch.changeFor = r.changeFor
    patch.paid = r.paid && !r.splitSaid
    filled.push("payment")
  }
  return { state: { ...next, ...patch }, filled, added, addressApplied }
}

/**
 * Desfaz uma tentativa: tira de cada linha o que a voz somou (sem passar de zero, então o que foi
 * posto à mão fica) e esvazia os campos que ela preencheu e a pessoa não mexeu (`filled`).
 */
export function undoVoiceAttempt(state: FormState, added: VoiceAdded, filled: Iterable<VoiceField>): FormState {
  const lines = state.lines.flatMap((line) => {
    const quantity = line.quantity - Math.min(added[line.key] ?? 0, line.quantity)
    return quantity > 0 ? [{ ...line, quantity }] : []
  })
  const patch: Partial<FormState> = {}
  for (const f of filled) {
    if (f === "customerName") patch.customerName = ""
    if (f === "customerPhone") patch.customerPhone = ""
    if (f === "note") patch.note = ""
    if (f === "pickup") patch.pickup = false
    if (f === "address") Object.assign(patch, { addressText: "", addressNumber: "", place: null, neighborhood: "" })
    if (f === "payment") Object.assign(patch, { paymentMethod: null, split: null, changeFor: null, paid: false })
  }
  return { ...state, ...patch, lines }
}

export type VoiceCardLine = { key: string; productId: number; name: string; extraIds: number[]; removals: string[]; heardQuantity: number }

/** Itens que a voz entendeu, um por linha do formulário (itens iguais se juntam, como no formulário). */
export function voiceCardLines(items: VoiceItem[]): VoiceCardLine[] {
  const out: VoiceCardLine[] = []
  for (const item of items) {
    const key = keyOf(item.productId, item.extraIds, item.removals)
    const same = out.find((l) => l.key === key)
    if (same) same.heardQuantity += item.quantity
    else out.push({ key, productId: item.productId, name: item.name, extraIds: item.extraIds, removals: item.removals, heardQuantity: item.quantity })
  }
  return out
}
