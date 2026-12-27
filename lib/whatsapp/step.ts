import type { Catalog, CatalogProduct } from "@/lib/catalog"
import { formatBRL, paymentLabel } from "@/lib/domain/format"
import { cashDue } from "@/lib/domain/payment"
import { DELIVERY_FEE, FREE_DELIVERY_FROM } from "@/lib/domain/pricing"
import { STORE_HOURS_LABEL } from "@/lib/domain/storeHours"
import { isCourtesy, isShopConfirm, isYes, type AskKind, type ChatMessage } from "./messages"
import { buildOrder, sameOrder, splitIssue, summaryText, type ChatOrder } from "./order"
import type { ChatRead, Question } from "./read"

// O próximo passo da conversa. Funções puras: não mandam mensagem, não gravam e não chamam a IA.
// 1. `nextStep` olha só as mensagens e o relógio, e diz se é preciso ler a conversa.
// 2. `decide` recebe a leitura conferida e diz o que perguntar, resumir ou passar para o Felipe.

/** Quem escreve picado: espera este silêncio antes de responder. */
export const QUIET_MS = 12_000
/** Sem resposta: um lembrete só, e depois vira "precisa de você". */
export const REMIND_AFTER_MS = 5 * 60_000
export const GIVE_UP_AFTER_MS = 10 * 60_000
export const MAX_SAME_ITEM = 10
/** A mesma pergunta duas vezes sem entender a resposta: chama o Felipe. */
export const MAX_ASKS = 2

/**
 * "shop": só o Felipe confirma. "both": ele ou o cliente, quem vier primeiro. "watch": a loja conversa
 * pelo próprio celular e o sistema só lê; quem lança é o toque no painel.
 */
export type ConfirmMode = "shop" | "both" | "watch"

/** O que é decidido sem ler a conversa. */
export type Waiting =
  | { kind: "idle" }
  | { kind: "wait"; until: number }
  /** O Felipe escreveu na conversa: o sistema não responde mais neste pedido. */
  | { kind: "paused" }
  | { kind: "read"; shopConfirmed: boolean }
  | { kind: "remind"; text: string }
  /** O cliente disse sim, mas o modo é "Só eu". */
  | { kind: "clientAgreed"; order: ChatOrder }

/** O fim de um passo: pedido confirmado ou conversa entregue ao Felipe. */
export type Outcome = { kind: "confirmed"; by: "client" | "shop"; order: ChatOrder } | { kind: "handoff"; reason: string }

export type Reply =
  | { kind: "ask"; asks: AskKind[]; text: string }
  | { kind: "answer"; text: string }
  | { kind: "summary"; order: ChatOrder; text: string }

export type Context = {
  catalog: Catalog
  /** Endereço do último pedido deste telefone, para o "mesmo de sempre". */
  lastAddress: string | null
  /** Já existe pedido de hoje com este telefone. */
  hasOrderToday: boolean
  menuUrl: string
}

const handoff = (reason: string): Outcome => ({ kind: "handoff", reason })

/** O último resumo, se foi a última coisa que o sistema mandou (lembrete não conta). */
function openSummary(messages: ChatMessage[]): ChatOrder | null {
  const last = messages.findLast((m) => m.sent && m.sent.kind !== "reminder")
  return last?.sent?.kind === "summary" ? last.sent.order : null
}

const isWaitingClient = (m: ChatMessage | undefined) => m?.sent?.kind === "ask" || m?.sent?.kind === "summary" || m?.sent?.kind === "reminder"

export function nextStep(messages: ChatMessage[], now: number, mode: ConfirmMode): Waiting | Outcome {
  const last = messages.at(-1)
  if (!last) return { kind: "idle" }
  if (mode === "watch") {
    // O que a loja manda (chave do Pix, foto do cardápio) não esconde nada do pedido.
    if (messages.some((m) => m.from === "client" && m.media)) return handoff("Mandou áudio, foto ou outro arquivo.")
    if (now < last.at + QUIET_MS) return { kind: "wait", until: last.at + QUIET_MS }
    if (messages.every((m) => m.from !== "client" || isCourtesy(m.text) || isYes(m.text))) return { kind: "idle" }
    return { kind: "read", shopConfirmed: false }
  }
  if (messages.some((m) => m.from === "shop" && !isShopConfirm(m.text))) return { kind: "paused" }
  // Vale também para o "anotado" do Felipe: o que está no áudio não entrou no pedido.
  if (messages.some((m) => m.media)) return handoff("Mandou áudio, foto ou outro arquivo.")

  const lastOurs = messages.findLastIndex((m) => m.from !== "client")
  const fresh = messages.slice(lastOurs + 1)
  const summary = openSummary(messages)

  if (last.from === "shop") {
    const before = messages.slice(0, -1).findLast((m) => m.from !== "shop")
    const untouched = before?.from === "system" || (before !== undefined && isYes(before.text))
    if (summary && untouched) return { kind: "confirmed", by: "shop", order: summary }
    return { kind: "read", shopConfirmed: true }
  }

  if (last.from === "system") {
    if (!isWaitingClient(last)) return { kind: "idle" }
    const reminded = last.sent?.kind === "reminder"
    const until = last.at + (reminded ? GIVE_UP_AFTER_MS : REMIND_AFTER_MS)
    if (now < until) return { kind: "wait", until }
    if (reminded) return handoff("O cliente parou de responder.")
    return { kind: "remind", text: summary ? "Oi! Posso mandar fazer o pedido?" : "Oi! Ainda quer fazer o pedido? Só falta responder ali em cima." }
  }

  if (now < last.at + QUIET_MS) return { kind: "wait", until: last.at + QUIET_MS }
  if (summary && fresh.every((m) => isYes(m.text) || isCourtesy(m.text)) && fresh.some((m) => isYes(m.text))) {
    return mode === "both" ? { kind: "confirmed", by: "client", order: summary } : { kind: "clientAgreed", order: summary }
  }
  // "Obrigado" sem nada em aberto não pede resposta.
  if (!isWaitingClient(messages[lastOurs]) && messages.every((m) => m.from !== "client" || isCourtesy(m.text) || isYes(m.text))) return { kind: "idle" }
  return { kind: "read", shopConfirmed: false }
}

const names = (products: CatalogProduct[]) => products.map((p) => p.name).join(" ou ")

type Ask = { kinds: AskKind[]; text: string; /** Sem isto o pedido não sai nem com o "anotado" do Felipe. */ blocks: boolean }

function missing(read: ChatRead, order: ChatOrder, asked: (k: AskKind) => number): Ask[] {
  const out: Ask[] = []
  const add = (kind: AskKind, text: string, blocks = true) => out.push({ kinds: [kind], text, blocks })

  for (const u of read.unclear) {
    if (u.kind === "QUANTIDADE") add("quantity", u.options.length === 1 ? `Quantos de ${u.options[0].name}?` : "Quais sabores e quantos de cada?")
    else if (u.kind === "TAMANHO" && u.options.length > 1) add("size", `${names(u.options)}?`)
    else if (u.options.length > 1 && u.options.length <= 4) add("flavor", `"${u.heard}" é ${names(u.options)}?`)
    else add("flavor", `Qual o sabor de "${u.heard}"?`)
  }
  for (const p of read.order.problems) {
    if (p.kind === "unknownItem") {
      if (/^acr[ée]scimo\b/i.test(p.heard)) add("extra", `Não temos ${p.heard}. Pode ser sem?`)
      else add("unknown", `Não temos "${p.heard}". Quer trocar por outro?`)
    }
    if (p.kind === "unknownExtra") {
      add("extra", /^\d+$/.test(p.heard) ? `Não entendi o acréscimo em ${p.productName}. Qual seria?` : `Não dá pra pôr ${p.heard} em ${p.productName}. Pode ser sem?`)
    }
  }
  if (out.length === 0 && order.items.length === 0) {
    add("items", "Oi! Pode mandar o pedido por aqui: sabores e quantidades, endereço (ou se vai retirar) e a forma de pagamento.")
    return out // o texto já pede o resto
  }

  if (!order.pickup) {
    if (!order.address) add("address", "Qual o endereço pra entrega? Ou vai retirar?")
    else if (read.order.address && !read.order.address.number) add("number", "Qual o número da casa?")
  }
  if (!order.paymentMethod) out.push({ kinds: ["payment", "change"], text: "Vai ser pix, dinheiro ou cartão? Se for dinheiro, precisa de troco pra quanto?", blocks: false })
  // Imprimir uma forma só, calado, faria cobrar errado na porta. Se falta item, o total ainda vai mudar.
  const issue = splitIssue(read, order.total)
  if (issue && (issue === "missing" || out.every((a) => !a.blocks))) {
    const both = [order.paymentMethod!, read.order.splitSaid!.method].map(paymentLabel).join(" e ")
    add("payment", issue === "missing" ? `quanto em cada forma: ${both}?` : `${both} não fecham com o total: quanto em cada forma?`)
  }
  // Troco se pergunta uma vez só; sem resposta, o resumo diz "sem troco" e o cliente confere.
  if (!issue && cashDue(order) !== null && read.changeFor === null && !read.noChange && asked("change") === 0) add("change", "Precisa de troco? Pra quanto?", false)
  return out
}

/** O que ainda impede o pedido de sair, pergunta por pergunta. Pagamento e troco não impedem: sai "a combinar". */
export function blockingAsks(read: ChatRead, order: ChatOrder): { kind: AskKind; text: string }[] {
  return missing(read, order, () => 0).filter((a) => a.blocks).map((a) => ({ kind: a.kinds[0], text: a.text }))
}

/** O mesmo, só as frases e sem repetir. */
export function blockers(read: ChatRead, order: ChatOrder): string[] {
  return Array.from(new Set(blockingAsks(read, order).map((a) => a.text)))
}

function answer(q: Question, ctx: Context): string | null {
  switch (q.topic) {
    case "PRECO":
      return q.product ? `${q.product.name}: ${formatBRL(q.product.price)}.` : `Os preços estão no cardápio: ${ctx.menuUrl}`
    case "SABORES":
      return `Nosso cardápio: ${ctx.menuUrl}`
    case "TAXA":
      return `A entrega é ${formatBRL(DELIVERY_FEE)}. A partir de ${formatBRL(FREE_DELIVERY_FROM)} é grátis.`
    case "HORARIO":
      return `Atendemos de ${STORE_HOURS_LABEL.toLocaleLowerCase("pt-BR").replace(" · ", ", das ")}.`
    case "PAGAMENTO":
      return "Aceitamos pix, dinheiro e cartão."
    default:
      return null
  }
}

const HANDOFF_INTENTS: Partial<Record<ChatRead["intent"], string>> = {
  CANCELAR: "Quer cancelar.",
  RECLAMACAO: "Está reclamando de algo.",
  COMPROVANTE: "Diz que já pagou. Confira o pagamento.",
  OUTRO: "Não entendi a mensagem.",
}

export function decide(messages: ChatMessage[], read: ChatRead, ctx: Context, shopConfirmed = false): Reply | Outcome {
  const asked = (k: AskKind) => messages.filter((m) => m.sent?.kind === "ask" && m.sent.asks.includes(k)).length
  const order = buildOrder(read, ctx.catalog, ctx.lastAddress)

  // O "confirmado" do Felipe já é a conferência do pagamento e da quantidade grande.
  const reason = HANDOFF_INTENTS[read.order.paid ? "COMPROVANTE" : read.intent]
  if (reason && !(shopConfirmed && reason === HANDOFF_INTENTS.COMPROVANTE)) return handoff(reason)
  if (ctx.hasOrderToday) return handoff("Já tem pedido de hoje com este telefone.")

  const perProduct = new Map<string, number>()
  for (const i of order.items) perProduct.set(i.name, (perProduct.get(i.name) ?? 0) + i.quantity)
  const many = Array.from(perProduct).find(([, n]) => n > MAX_SAME_ITEM)
  if (many && !shopConfirmed) return handoff(`Pediu ${many[1]} de ${many[0]}.`)
  const odd = read.order.problems.find((p) => p.kind === "badQuantity")
  if (odd && "heard" in odd) return handoff(`Quantidade estranha: "${odd.heard}".`)

  const asks = missing(read, order, asked)
  if (shopConfirmed) {
    const blocking = asks.filter((a) => a.blocks)
    if (blocking.length > 0) return handoff(`Você confirmou, mas falta: ${blocking.map((a) => a.text).join(" ")}`)
  }
  if (read.changeFor !== null && asks.every((a) => !a.blocks) && read.changeFor < (cashDue(order) ?? 0)) {
    return handoff(`Troco pra ${formatBRL(read.changeFor)}, mas ${order.split ? "a parte em dinheiro" : "o total"} é ${formatBRL(cashDue(order)!)}.`)
  }
  if (shopConfirmed) return { kind: "confirmed", by: "shop", order }

  const answers: string[] = []
  for (const q of read.questions) {
    const text = answer(q, ctx)
    if (text === null) return handoff(`Perguntou: "${q.heard}"`)
    if (!answers.includes(text)) answers.push(text)
  }
  // Só perguntou, ainda não pediu nada: responde e deixa à vontade.
  if (answers.length > 0 && asks.some((a) => a.kinds.includes("items"))) return { kind: "answer", text: answers.join("\n") }

  const stuck = asks.find((a) => a.kinds.some((k) => k !== "change" && asked(k) >= MAX_ASKS))
  if (stuck) return handoff(`Perguntei ${MAX_ASKS} vezes e não entendi: ${stuck.text}`)

  const withAnswers = (text: string) => [...answers, text].join("\n\n")
  if (asks.length > 0) {
    // Perguntas iguais (dois sabores em dúvida, "quantos de cada?") saem uma vez só.
    const texts = Array.from(new Set(asks.map((a) => a.text)))
    return {
      kind: "ask",
      asks: Array.from(new Set(asks.flatMap((a) => a.kinds))),
      text: withAnswers(texts.length === 1 ? texts[0] : ["Só falta:", ...texts.map((t) => `• ${t}`)].join("\n")),
    }
  }

  const previous = openSummary(messages)
  if (previous && sameOrder(previous, order) && answers.length === 0) return handoff("Respondeu ao resumo, mas não entendi se é sim.")
  return { kind: "summary", order, text: withAnswers(summaryText(order, ctx.catalog)) }
}
