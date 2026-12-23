import type { ChatOrder } from "./order"

// A conversa de um pedido no WhatsApp e o que dá para reconhecer nela sem IA.

/** O que o sistema mandou. Guardado junto da mensagem para saber o que já foi perguntado. */
export type Sent =
  | { kind: "ask"; asks: AskKind[] }
  | { kind: "summary"; order: ChatOrder }
  | { kind: "answer" }
  | { kind: "reminder" }

export type AskKind = "items" | "flavor" | "size" | "quantity" | "unknown" | "extra" | "address" | "number" | "payment" | "change"

/** client: quem pede; shop: o Felipe, pelo celular; system: resposta automática. `at` em ms. */
export type ChatMessage = {
  from: "client" | "shop" | "system"
  text: string
  at: number
  /** Áudio, foto, figurinha: não há texto para ler. */
  media?: boolean
  sent?: Sent
}

/** Minúsculas, sem acento nem pontuação, "simmm" = "sim". 👍 e parecidos viram "sim"; outros emojis somem. */
export function plain(text: string): string {
  return text
    .replace(/👍|👌|✅|☑️|✔️/gu, " sim ")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/([a-z])\1{2,}/g, "$1")
    .replace(/\s+/g, " ")
    .trim()
}

const COURTESY = /\b(por favor|pfv|pfvr|pf|muito obrigad[oa]|obrigad[oa]|obg|brigad[oa]|valeu|vlw|amig[oa]|moc[oa]|boa noite|entao)\b/g
const YES =
  /^((sim|ss?|pode|pode (sim|ser|fazer|mandar)|po?de fazer sim|manda|manda (ver|bala|fazer)|isso|isso (mesmo|ai)|e isso( mesmo| ai)?|so isso( mesmo)?|exato|claro|combinado|ok|okay|certo|certinho|ta (certo|bom|otimo)|tudo certo|esta certo|correto|confirmo|confirmado|confirma|fechado|fechou|beleza|blz|perfeito|bora|positivo|aham|uhum)( |$))+$/
const SHOP_CONFIRM = /^((pedido )?(anotado|anotei|fechado|confirmado)|(anotado|fechado|confirmado) o pedido)$/

const bare = (text: string) => plain(text).replace(COURTESY, " ").replace(/\s+/g, " ").trim()

/** "pode", "isso, pode mandar", 👍. Com qualquer outra coisa junto ("pode, e mais uma coca") não é um sim. */
export function isYes(text: string): boolean {
  return !text.includes("?") && YES.test(bare(text))
}

/** Só "obrigado", "valeu", emoji: não pede resposta. */
export function isCourtesy(text: string): boolean {
  return !/boa noite/.test(plain(text)) && bare(text) === ""
}

/** O "anotado", "fechado" ou "confirmado" do Felipe. Escrever outra coisa é assumir a conversa. */
export function isShopConfirm(text: string): boolean {
  return !text.includes("?") && SHOP_CONFIRM.test(bare(text).replace(/ sim\b/g, ""))
}

/** O que vai para a IA: só quem falou e o texto. */
export function toConversation(messages: ChatMessage[]): { de: "cliente" | "loja"; texto: string }[] {
  return messages.map((m) => ({ de: m.from === "client" ? "cliente" : "loja", texto: m.text }))
}
