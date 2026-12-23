import { TIME_ZONE } from "@/lib/config"
import type { ConversationDetail, ConversationSummary } from "@/lib/whatsapp/panel"

// Textos da tela Conversas. Sem React, para dar para testar.

type Tone = "act" | "wait" | "quiet"
type Shown = Pick<ConversationSummary, "state" | "reason" | "question" | "orderNumber">

export const TONES: Record<Tone, string> = {
  act: "bg-amber-400 text-stone-950",
  wait: "bg-stone-700 text-stone-50",
  quiet: "bg-stone-800 text-stone-300",
}

/** Etiqueta e frase de cada situação. `replies`: o cliente recebeu o resumo. */
export function describe(c: Shown, replies: boolean): { label: string; tone: Tone; text: string | null } {
  switch (c.state) {
    case "READY":
      return { label: "Pronto para lançar", tone: "act", text: c.reason ?? (replies ? "Mandei o resumo. Falta confirmar." : "Confira e lance.") }
    case "NEEDS_YOU":
      return { label: "Precisa de você", tone: "act", text: c.reason }
    case "ASKING":
      return { label: "Esperando o cliente", tone: "wait", text: null }
    case "READING":
      return { label: "Lendo…", tone: "wait", text: null }
    case "PAUSED":
      return { label: "Com você", tone: "wait", text: c.reason }
    case "DONE":
      return { label: c.orderNumber === null ? "Lançado" : `Pedido #${c.orderNumber}`, tone: "quiet", text: null }
    default:
      return { label: "Sem pedido", tone: "quiet", text: null }
  }
}

/** "17999887766" → "(17) 99988-7766". */
export function shownPhone(phone: string | null): string | null {
  const m = /^55(\d{2})(\d{4,5})(\d{4})$/.exec(phone ?? "")
  return m ? `(${m[1]}) ${m[2]}-${m[3]}` : phone
}

const time = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: TIME_ZONE })
export const shownTime = (iso: string) => time.format(new Date(iso))

export type Buttons = {
  /** O pedido está completo e a tela mostra tudo o que chegou. */
  launch: boolean
  /** Abre o pedido montado (ou um vazio com o telefone) na tela de lançar. */
  edit: boolean
  dismiss: boolean
  reread: boolean
}

/** Botões que fazem sentido agora. */
export function buttons(c: Pick<ConversationDetail, "state" | "order">): Buttons {
  const complete = c.order !== null && c.order.missing.length === 0
  const open = c.state !== "DONE" && c.state !== "IDLE"
  return {
    launch: complete && open && c.state !== "READING",
    edit: open && c.state !== "READING",
    dismiss: open,
    reread: c.state === "NEEDS_YOU" || c.state === "PAUSED",
  }
}
