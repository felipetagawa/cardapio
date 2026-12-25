import type { Catalog } from "@/lib/catalog"
import { groupExtraNames } from "@/lib/domain/extras"
import { formatBRL, paymentLabel } from "@/lib/domain/format"
import type { ChatOrder } from "@/lib/whatsapp/order"
import type { SnapWarning } from "./decide"

// O que o iPhone mostra na notificação. Curto: é lido de relance, no meio da correria.

export type PrinterMood = "ok" | "offline" | "closed" | "manual"

export const NOTICE = {
  received: "Recebi. Veja na Fila.",
  nothing: "Não achei pedido nesse print.",
  failed: "Não deu certo. Lance pelo painel.",
  reading: "Já estou lendo esse print.",
  limited: "Muitos prints agora. Espere uns minutos ou lance pelo painel.",
}

const MOODS: Record<PrinterMood, string> = {
  ok: "Imprimindo.",
  offline: "Impressora desligada: sai quando ela voltar.",
  closed: "Loja fechada no painel: o cupom pode demorar.",
  manual: "Não imprime sozinho: imprima pelo painel.",
}

/** Recados da faixa da Fila: o iPhone já respondeu antes da leitura, então o resultado aparece lá. */
export const NOTE = {
  nothing: "não achei pedido",
  repeated: (number: number) => `esse já entrou, é o nº ${number}`,
  launched: (number: number) => `entrou com o nº ${number}`,
}

export const WARNINGS: Record<SnapWarning, string> = { paid: "Diz que pagou: confira o Pix.", change: "Confira o troco." }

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
    o.paymentMethod ? `${paymentLabel(o.paymentMethod)}${change}` : "Pagamento a combinar",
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
  return [`${head}: ${summary(o.order, catalog)}`, ...o.warnings.map((w) => WARNINGS[w]), MOODS[o.mood]].join(" ")
}

const named = (who: string | null, rest: string) => (who ? `${who}: ${rest}` : rest.charAt(0).toLocaleUpperCase("pt-BR") + rest.slice(1))

export function holdNotice(who: string | null, missing: string[]): string {
  const list = missing.join("; ")
  return named(who, `${list}${/[?.]$/.test(list) ? "" : "."} Não imprimi.`)
}

export function reviewNotice(who: string | null, order: ChatOrder, catalog: Catalog, warnings: SnapWarning[] = []): string {
  return named(who, [summary(order, catalog), ...warnings.map((w) => WARNINGS[w]), "Confira na Fila."].join(" "))
}
