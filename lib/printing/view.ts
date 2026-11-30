import { TIME_ZONE } from "@/lib/config"
import type { QueueOrder } from "@/lib/orders/types"
// Só o tipo: admin.ts usa o Prisma e não pode ir para o navegador.
import type { PrinterStatus } from "./admin"

// Textos da impressão no painel. Funções puras, usadas no cartão do pedido e na tela Impressora.

export type PrintTone = "muted" | "info" | "ok" | "warn" | "error"
export type PrintBadgeAction = "confirm" | "retry"
export type PrintBadge = { label: string; tone: PrintTone; actions: PrintBadgeAction[] }

type PrintCard = Pick<QueueOrder, "stage" | "print" | "printed">

/**
 * Selo de impressão do cartão. Sem trabalho, só fala de impressão com estação configurada e fora
 * do rascunho (que ainda não vai para a cozinha). Um trabalho que existe aparece sempre.
 */
export function printBadge(order: PrintCard, printer: PrinterStatus | null): PrintBadge | null {
  const { print } = order
  if (!print) {
    return printer?.configured && order.stage !== "DRAFT" ? { label: "Não impresso", tone: "muted", actions: [] } : null
  }
  switch (print.status) {
    case "PENDING":
      return printer?.configured && printer.online
        ? { label: "Na fila de impressão", tone: "info", actions: [] }
        : { label: "Esperando a estação", tone: "warn", actions: [] }
    case "PRINTING":
      return { label: "Imprimindo…", tone: "info", actions: [] }
    case "PRINTED":
      // Com estação, uma mudança depois do papel aparece pelo ALTERADO. Sem um cupom novo (por
      // exemplo, mudou quando não havia estação), o papel na cozinha é o de antes.
      return order.printed
        ? { label: "Impresso", tone: "ok", actions: [] }
        : { label: "Impresso antes da mudança", tone: "warn", actions: [] }
    case "CHECK":
      return { label: "Conferir o cupom", tone: "warn", actions: ["confirm", "retry"] }
    case "FAILED":
      return { label: "Não imprimiu", tone: "error", actions: ["retry"] }
  }
}

/** O cartão tem o botão "Imprimir": com estação, menos no rascunho que nunca teve cupom. */
export function printButton(order: Pick<QueueOrder, "stage" | "print">, printer: PrinterStatus | null): boolean {
  return printer?.configured === true && (order.stage !== "DRAFT" || order.print !== null)
}

/** A frase grande do topo da tela Impressora. */
export function printerSentence(p: PrinterStatus | null): { text: string; tone: "ok" | "warn" | "error" } {
  if (!p?.configured) return { text: "Nenhuma estação configurada", tone: "warn" }
  if (p.problem) return { text: p.problem, tone: "error" }
  if (p.autoPrint) return { text: "Tudo certo. Imprimindo sozinho.", tone: "ok" }
  return { text: "Tudo certo. Impressão automática desligada.", tone: "warn" }
}

/** Minutos que faltam para o código de pareamento vencer, arredondando para cima; 0 quando venceu. */
export function codeMinutesLeft(expiresAt: string, nowMs: number): number {
  const left = Date.parse(expiresAt) - nowMs
  return left > 0 ? Math.ceil(left / 60_000) : 0
}

/**
 * A estação que está no ar foi pareada depois que este código saiu: foi ele que a configurou.
 * As duas horas vêm do relógio do servidor.
 */
export function justPaired(p: PrinterStatus | null, codeIssuedAt: string | null): boolean {
  if (!p?.configured || !p.online || !p.pairedAt || !codeIssuedAt) return false
  return Date.parse(p.pairedAt) > Date.parse(codeIssuedAt)
}

/**
 * Um código guardado no aparelho ainda serve: não venceu e nenhuma estação foi pareada depois que
 * ele saiu (se foi, ele já foi usado ou outro código o substituiu).
 */
export function canReuseCode(
  code: { issuedAt: string; expiresAt: string },
  pairedAt: string | null,
  nowMs: number
): boolean {
  if (codeMinutesLeft(code.expiresAt, nowMs) === 0) return false
  return !pairedAt || Date.parse(pairedAt) <= Date.parse(code.issuedAt)
}

const timeFmt = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: TIME_ZONE })
const dayFmt = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", timeZone: TIME_ZONE })

/** "Última conexão": "21:34" se foi hoje (no fuso da loja); "29/11 às 21:34" se foi em outro dia. */
export function lastSeenText(iso: string, nowMs: number | null): string {
  const at = new Date(iso)
  const time = timeFmt.format(at)
  if (nowMs === null || dayFmt.format(at) === dayFmt.format(new Date(nowMs))) return time
  return `${dayFmt.format(at)} às ${time}`
}
