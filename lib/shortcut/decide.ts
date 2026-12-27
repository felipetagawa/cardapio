import type { Catalog } from "@/lib/catalog"
import { personName } from "@/lib/domain/personName"
import { cashDue } from "@/lib/domain/payment"
import { draftInput, type Draft } from "@/lib/whatsapp/draft"
import { buildOrder, splitIssue, type ChatOrder } from "@/lib/whatsapp/order"
import { blockingAsks, MAX_SAME_ITEM } from "@/lib/whatsapp/step"
import type { SnapRead } from "./read"

// Lançar, segurar ou ignorar o que foi lido no print. Funções puras: o cupom sai sem ninguém
// conferir, então qualquer dúvida segura.

export type SnapWarning = "paid" | "change" | "audio" | "photo" | "media"

/** O rascunho guardado com o print. Leituras antigas não têm os avisos. */
export type SnapDraft = Draft & { warnings?: SnapWarning[] }

/**
 * Rascunho do print → pedido. O nome é o topo da conversa sem o bairro, e não o que a IA escolheu: ela
 * já ficou com o bairro de um contato salvo como "Jorja Costa Lúcia". O nome dito na conversa vale
 * quando o topo é um número ou só o bairro.
 */
export const snapInput = (draft: SnapDraft, contact: Parameters<typeof draftInput>[1], customer: Parameters<typeof draftInput>[2]) =>
  draftInput({ ...draft, name: personName(contact.name) ?? personName(draft.name) }, { ...contact, name: null }, customer)

export type SnapDecision =
  | { kind: "launch"; order: ChatOrder; warnings: SnapWarning[] }
  | { kind: "hold"; order: ChatOrder; missing: string[]; warnings: SnapWarning[] }
  | { kind: "nothing" }

const SHORT: Partial<Record<string, string>> = { address: "falta o endereço", number: "falta o número da casa" }
const MEDIA = {
  AUDIO: { warning: "audio", missing: "mandou áudio: ouça antes" },
  FOTO: { warning: "photo", missing: "mandou foto: veja antes" },
} as const
/** A leitura não disse se havia mídia. */
const UNSURE_MEDIA = { warning: "media", missing: "pode ter áudio ou foto: confira a conversa" } as const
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
  if (read.order.paid || read.intent === "COMPROVANTE") warnings.push("paid")
  if (read.changeFor !== null && !splitIssue(read, order.total) && read.changeFor < (cashDue(order) ?? 0)) warnings.push("change")
  const hold = (missing: string[]): SnapDecision => ({ kind: "hold", order, missing, warnings })

  // Áudio ou foto não trava o pedido que já está completo na tela: só avisa. Faltando algo, pode estar lá.
  const unheard = media ?? (unread === null ? UNSURE_MEDIA : null)
  const holdFor = (missing: string[]) => hold(unheard ? [...missing, unheard.missing] : missing)

  if (read.intent === "CANCELAR") return hold(["parece que o cliente desistiu"])
  if (read.intent === "RECLAMACAO") return hold(["parece uma reclamação"])
  // O que ficou acima da tela não entrou no pedido: parece completo e não está.
  if (cutStart) return holdFor([CUT_START])
  if (strange && "heard" in strange) return holdFor([`quantidade estranha: "${strange.heard}"`])
  const perProduct = new Map<string, number>()
  for (const i of order.items) perProduct.set(i.name, (perProduct.get(i.name) ?? 0) + i.quantity)
  const many = Array.from(perProduct).find(([, n]) => n > MAX_SAME_ITEM)
  if (many) return holdFor([`${many[1]} de ${many[0]}, confere?`])
  const asks = blockingAsks(read, order)
  // Só a mídia, sem nenhum item escrito: não há o que listar como faltando.
  if (media && asks.some((a) => a.kind === "items")) return hold([media.missing])
  if (asks.length > 0) return holdFor(Array.from(new Set(asks.map((a) => SHORT[a.kind] ?? a.text))))

  return { kind: "launch", order, warnings: unheard ? [...warnings, unheard.warning] : warnings }
}
