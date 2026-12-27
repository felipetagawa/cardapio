import type { Catalog } from "@/lib/catalog"
import { groupExtraNames } from "@/lib/domain/extras"
import { formatBRL } from "@/lib/domain/format"
import { paymentText } from "@/lib/domain/payment"
import type { ChatOrder } from "@/lib/whatsapp/order"
import type { SnapWarning } from "./decide"

// O que o iPhone mostra na notificação. É lido de relance, no meio da correria: o começo já diz se
// imprimiu (✅ com o número), se não (❌) ou se ainda não se sabe (⏳).

export type PrinterMood = "ok" | "offline" | "closed" | "manual"

const NOT_PRINTED = "❌ NÃO IMPRIMIU."

export const NOTICE = {
  waiting: "⏳ Ainda lendo. Confira na Fila.",
  reading: "⏳ Já estou lendo esse print. Confira na Fila.",
  nothing: `${NOT_PRINTED} Não achei pedido nesse print.`,
  failed: `${NOT_PRINTED} Não deu certo: lance pelo painel.`,
  limited: `${NOT_PRINTED} Muitos prints agora: espere uns minutos ou lance pelo painel.`,
}

const MOODS: Record<PrinterMood, string> = {
  ok: "Imprimindo.",
  offline: "⚠️ Impressora desligada: sai quando ela voltar.",
  closed: "⚠️ Loja fechada no painel: o cupom pode demorar.",
  manual: "⚠️ Não imprime sozinho: imprima pelo painel.",
}

/** Recados da faixa da Fila: a notificação do iPhone some, e o resultado precisa continuar em algum lugar. */
export const NOTE = {
  nothing: "não achei pedido",
  repeated: (number: number) => `esse já entrou, é o nº ${number}`,
  launched: (number: number) => `entrou com o nº ${number}`,
}

export const WARNINGS: Record<SnapWarning, string> = {
  paid: "Diz que pagou: confira o Pix.",
  change: "Confira o troco.",
  audio: "Mandou áudio: ouça.",
  photo: "Mandou foto: veja.",
  media: "Pode ter áudio ou foto: confira a conversa.",
}

/** Itens, onde, pagamento, taxa e total, cada um numa frase. */
function summary(o: ChatOrder, catalog: Catalog): string {
  const items = o.items.map((item) => {
    const extras = item.extraIds.flatMap((id) => catalog.extras.find((e) => e.id === id)?.name ?? [])
    const details = [
      ...item.removals.map((r) => `sem ${r.toLocaleLowerCase("pt-BR")}`),
      ...groupExtraNames(extras).map((name) => `+ ${name}`),
    ]
    return `${item.quantity} ${item.name}${details.length > 0 ? ` (${details.join(", ")})` : ""}`
  })
  const change = o.changeFor ? `, troco pra ${formatBRL(o.changeFor)}` : ""
  return [
    items.join(", "),
    o.pickup ? "Retirada" : [o.address, o.neighborhood].filter(Boolean).join(" - "),
    o.paymentMethod ? `${paymentText(o)}${change}` : "Pagamento a combinar",
    o.deliveryFee > 0 ? `Entrega ${formatBRL(o.deliveryFee)}` : null,
    formatBRL(o.total),
  ]
    .filter((part) => part !== null)
    .map((part) => `${part}.`)
    .join(" ")
}

export function launchNotice(
  o: { number: number; who: string | null; order: ChatOrder; warnings: SnapWarning[]; mood: PrinterMood },
  catalog: Catalog,
): string {
  const head = [`Nº ${o.number}`, o.who].filter(Boolean).join(" · ")
  return [`✅ ${head}.`, MOODS[o.mood], ...o.warnings.map((w) => WARNINGS[w]), summary(o.order, catalog)].join(" ")
}

const named = (who: string | null, rest: string) => (who ? `${who}: ${rest}` : rest.charAt(0).toLocaleUpperCase("pt-BR") + rest.slice(1))

export function holdNotice(who: string | null, missing: string[]): string {
  const list = missing.join("; ")
  return `${NOT_PRINTED} ${named(who, `${list}${/[?.]$/.test(list) ? "" : "."}`)}`
}

/** O contato já tem outro pedido hoje. */
export function takenNotice(who: string | null, number: number, warnings: SnapWarning[] = []): string {
  return [NOT_PRINTED, `${who ?? "Esse endereço"} já tem o nº ${number}. Mude no painel.`, ...warnings.map((w) => WARNINGS[w])].join(" ")
}

export function repeatedNotice(number: number, warnings: SnapWarning[] = []): string {
  return [`✅ Esse já entrou: nº ${number}. Não imprimi de novo.`, ...warnings.map((w) => WARNINGS[w])].join(" ")
}

export function reviewNotice(who: string | null, order: ChatOrder, catalog: Catalog, warnings: SnapWarning[] = []): string {
  return [NOT_PRINTED, named(who, "confira na Fila."), ...warnings.map((w) => WARNINGS[w]), summary(order, catalog)].join(" ")
}
