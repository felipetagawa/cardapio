import { TIME_ZONE } from "@/lib/config"
// Só o tipo: panel.ts usa o Prisma e não pode ir para o navegador.
import type { HeldPrint } from "@/lib/shortcut/panel"

const clock = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: TIME_ZONE })

/** Junta os avisos de Pix e troco a uma frase, com ponto entre elas. */
const withWarnings = (text: string, warnings: string[]) =>
  warnings.length === 0 ? text : [`${text}${/[?.]$/.test(text) ? "" : "."}`, ...warnings].join(" ")

/** Uma linha da faixa da Fila. */
export function heldSentence(p: HeldPrint): string {
  const when = `Print das ${clock.format(new Date(p.at))}`
  if (p.failed) return `${when} não foi lido. Veja se o pedido já entrou.`
  return withWarnings(`${p.who ?? when}: ${p.note ?? (p.missing.length > 0 ? p.missing.join("; ") : "confira e lance")}`, p.warnings)
}

/** O topo da tela de lançar, aberta pela faixa. */
export function heldNote(who: string | null, missing: string[], warnings: string[] = []): string {
  const taken = who !== null && missing[0]?.startsWith("já tem o nº")
  if (taken) return withWarnings(`${who} ${missing[0]}. Salvar aqui cria outro pedido.`, warnings)
  const list = missing.length > 0 ? missing.join("; ") : "confira e salve"
  const text = `Do print${who ? ` de ${who}` : ""}: ${list}${/[?.]$/.test(list) ? "" : "."}`
  return withWarnings(text, warnings)
}
