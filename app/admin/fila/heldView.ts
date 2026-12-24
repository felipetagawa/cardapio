import { TIME_ZONE } from "@/lib/config"
// Só o tipo: panel.ts usa o Prisma e não pode ir para o navegador.
import type { HeldPrint } from "@/lib/shortcut/panel"

const clock = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: TIME_ZONE })

/** Uma linha da faixa da Fila. */
export function heldSentence(p: HeldPrint): string {
  const when = `Print das ${clock.format(new Date(p.at))}`
  if (p.failed) return `${when} não foi lido. Lance pelo painel.`
  return `${p.who ?? when}: ${p.missing.length > 0 ? p.missing.join("; ") : "confira e lance"}`
}

/** O topo da tela de lançar, aberta pela faixa. */
export function heldNote(who: string | null, missing: string[]): string {
  const taken = who !== null && missing[0]?.startsWith("já tem o nº")
  if (taken) return `${who} ${missing[0]}. Salvar aqui cria outro pedido.`
  const list = missing.length > 0 ? missing.join("; ") : "confira e salve"
  return `Do print${who ? ` de ${who}` : ""}: ${list}${/[?.]$/.test(list) ? "" : "."}`
}
