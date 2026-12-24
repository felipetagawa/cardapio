import type { Catalog } from "@/lib/catalog"
import { sameAddress } from "@/lib/domain/changes"
import { removalsKey } from "@/lib/domain/removals"
import type { Draft } from "@/lib/whatsapp/draft"
import { buildOrder, type ChatOrder } from "@/lib/whatsapp/order"
import { blockingAsks, MAX_SAME_ITEM } from "@/lib/whatsapp/step"
import type { SnapRead } from "./read"

// Lançar, segurar ou ignorar o que foi lido no print. Funções puras: o cupom sai sem ninguém
// conferir, então qualquer dúvida segura.

export type SnapWarning = "paid" | "change"

/** O rascunho guardado com o print. Leituras antigas não têm os avisos. */
export type SnapDraft = Draft & { warnings?: SnapWarning[] }

export type SnapDecision =
  | { kind: "launch"; order: ChatOrder; warnings: SnapWarning[] }
  | { kind: "hold"; order: ChatOrder; missing: string[]; warnings: SnapWarning[] }
  | { kind: "nothing" }

const SHORT: Partial<Record<string, string>> = { address: "falta o endereço", number: "falta o número da casa" }
const MEDIA = { AUDIO: "mandou áudio: ouça antes", FOTO: "mandou foto: veja antes" }
const CUT_START = "o começo do pedido não aparece: suba a tela e faça outro print"

export function decideSnap(snap: Pick<SnapRead, "chat" | "unread" | "cutStart">, catalog: Catalog): SnapDecision {
  const { chat: read, unread, cutStart } = snap
  const media = unread === "AUDIO" || unread === "FOTO" ? MEDIA[unread] : null
  const built = buildOrder(read, catalog, null)
  // Pix visto no print nunca entra como pago: quem confere o pagamento é uma pessoa.
  const order: ChatOrder = { ...built, paid: false }
  const { problems } = read.order
  const strange = problems.find((p) => p.kind === "badQuantity")

  // Só um áudio ou uma foto, sem item escrito, ainda é um pedido que não pode sumir.
  if (!media && order.items.length === 0 && read.unclear.length === 0 && !strange && !problems.some((p) => p.kind === "unknownItem")) {
    return { kind: "nothing" }
  }
  const warnings: SnapWarning[] = []
  if (built.paid || read.intent === "COMPROVANTE") warnings.push("paid")
  if (read.changeFor !== null && read.changeFor < order.total) warnings.push("change")
  const hold = (missing: string[]): SnapDecision => ({ kind: "hold", order, missing, warnings })

  if (read.intent === "CANCELAR") return hold(["parece que o cliente desistiu"])
  if (read.intent === "RECLAMACAO") return hold(["parece uma reclamação"])
  // O que está na mídia ou acima da tela não entrou no pedido: parece completo e não está.
  const unseen = [media ?? (unread === null ? "pode ter áudio ou foto: confira a conversa" : null), cutStart ? CUT_START : null]
  const hidden = unseen.filter((m): m is string => m !== null)
  if (hidden.length > 0) return hold(hidden)
  if (strange && "heard" in strange) return hold([`quantidade estranha: "${strange.heard}"`])
  const perProduct = new Map<string, number>()
  for (const i of order.items) perProduct.set(i.name, (perProduct.get(i.name) ?? 0) + i.quantity)
  const many = Array.from(perProduct).find(([, n]) => n > MAX_SAME_ITEM)
  if (many) return hold([`${many[1]} de ${many[0]}, confere?`])
  const asks = blockingAsks(read, order)
  if (asks.length > 0) return hold(Array.from(new Set(asks.map((a) => SHORT[a.kind] ?? a.text))))

  return { kind: "launch", order, warnings }
}

/** Sem olhar a ordem das linhas nem como os iguais foram agrupados. */
function itemsKey(order: ChatOrder): string {
  const count = new Map<string, number>()
  for (const i of order.items) {
    const key = `${i.productId}|${[...i.extraIds].sort((a, b) => a - b).join("+")}|${removalsKey(i.removals)}`
    count.set(key, (count.get(key) ?? 0) + i.quantity)
  }
  return JSON.stringify(Array.from(count).sort())
}

/** Pagamento e observação não fazem outro pedido: o print seguinte costuma trazer só isso a mais. */
export function sameSnapOrder(a: ChatOrder, b: ChatOrder): boolean {
  return itemsKey(a) === itemsKey(b) && a.pickup === b.pickup && (a.pickup || sameAddress(a.address, b.address))
}
