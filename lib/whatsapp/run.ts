import { Prisma, type WaConversation, type WaMessage } from "@prisma/client"
import { SITE_URL } from "@/lib/config"
import { loadCatalog } from "@/lib/catalog"
import { businessDay } from "@/lib/domain/businessDay"
import { createOrder, findCustomer } from "@/lib/orders/service"
import { findTwin } from "@/lib/orders/twin"
import type { OrderInput, QueueOrder } from "@/lib/orders/types"
import prisma, { TX_OPTIONS } from "@/lib/prisma"
import { settlePrints } from "@/lib/shortcut/settle"
import { understandChat, voiceModel, VoiceUpstreamError } from "@/lib/voice/gemini"
import { VoiceOutputError } from "@/lib/voice/validate"
import { draftInput, type Draft } from "./draft"
import { isShopConfirm, toConversation, type Sent } from "./messages"
import { buildOrder } from "./order"
import { sendText } from "./provider"
import { checkChat, type ChatRead } from "./read"
import { LOOKS_LIKE } from "./settle"
import { blockers, decide, GIVE_UP_AFTER_MS, nextStep, REMIND_AFTER_MS, type Outcome } from "./step"
import { closeOrder, commit, errorInfo, MISSING_INFO, toChatMessage, type WaState } from "./store"
import { ycloudEnabled } from "./ycloud"

// Leva uma conversa ao próximo passo: lê com a IA, responde, lança ou chama o Felipe. As decisões são
// de step.ts; aqui ficam a trava, o banco e o envio.

/** Mais que a leitura e o envio juntos. Se a função morrer no meio, a conversa volta a andar depois disto. */
const LOCK_MS = 45_000
/** Google cheio ou erro inesperado: tenta logo e depois vai espaçando (uns 2 minutos no total); então chama o Felipe. */
const RETRY_MS = [5_000, 15_000, 30_000, 60_000]
/** Leituras com a IA por pedido. */
export const MAX_READS = 20
/** Mensagem entregue muito depois de escrita (o site ficou fora do ar): não responde fora de hora. */
const LATE_MS = 30 * 60_000

const NEEDS_YOU = (reason: string) => ({ state: "NEEDS_YOU" satisfies WaState, reason, dueAt: null })
const orderRef = (c: Pick<WaConversation, "id" | "orderSeq">) => `wa:${c.id}:${c.orderSeq}`

/** Quando o pedido começou: a hora do cliente, porque o aviso pode chegar aqui depois do print. */
const startOf = (m: Pick<WaMessage, "at" | "sentAt">) => m.sentAt ?? m.at

type Open = Prisma.WaConversationGetPayload<{ include: { lastOrder: { select: { id: true; businessDay: true; stage: true } } } }>

/**
 * Põe na Fila o pedido da conversa. Duas confirmações juntas (Felipe e cliente) dão um pedido só, e o
 * que já entrou pelo print do atalho, depois da primeira mensagem deste pedido, também não repete.
 */
export async function launch(c: Pick<WaConversation, "id" | "orderSeq" | "windowAfterId" | "name">, input: OrderInput, seen: number, now: Date): Promise<QueueOrder> {
  const first = await prisma.waMessage.findFirst({ where: { conversationId: c.id, id: { gt: c.windowAfterId } }, orderBy: { id: "asc" }, select: { at: true, sentAt: true } })
  const order = await createOrder(input, {
    source: "WHATSAPP",
    sourceRef: orderRef(c),
    now,
    ...(first ? { twin: { sources: ["SHORTCUT"], since: startOf(first), names: [c.name] } } : {}),
  })
  await closeOrder(c, seen, order.id)
  await settlePrints(order, [c.name], now)
  return order
}

/**
 * Um passo da conversa. Devolve quando olhar de novo (ms), ou null se não há nada marcado. Quem chama
 * não precisa saber se outra função já está com ela: a trava resolve.
 */
export async function runConversation(id: number, nowMs = Date.now()): Promise<number | null> {
  const now = new Date(nowMs)
  const { count } = await prisma.waConversation.updateMany({
    where: { id, dueAt: { lte: now }, OR: [{ lockedUntil: null }, { lockedUntil: { lt: now } }] },
    data: { lockedUntil: new Date(nowMs + LOCK_MS) },
  })
  if (count === 1) {
    try {
      await step(id, now)
    } catch (e) {
      // Erro que não era esperado: tenta de novo e, se insistir, chama o Felipe em vez de rodar para sempre.
      console.error("whatsapp-step", { conversation: id, ...errorInfo(e) })
      const c = await prisma.waConversation.findUnique({ where: { id }, select: { failures: true } })
      const wait = RETRY_MS[c?.failures ?? 0]
      await prisma.waConversation.updateMany({
        where: { id },
        data: wait ? { failures: { increment: 1 }, dueAt: inMs(wait) } : NEEDS_YOU("Deu erro no sistema. Leia a conversa."),
      })
    } finally {
      await prisma.waConversation.updateMany({ where: { id }, data: { lockedUntil: null } })
    }
  }
  const after = await prisma.waConversation.findUnique({ where: { id }, select: { dueAt: true } })
  if (!after?.dueAt) return null
  // Outra função está com ela: olha de novo daqui a pouco.
  return count === 1 ? after.dueAt.getTime() : Math.max(after.dueAt.getTime(), nowMs + 2_000)
}

async function step(id: number, now: Date): Promise<void> {
  const c = await prisma.waConversation.findUnique({ where: { id }, include: { lastOrder: { select: { id: true, businessDay: true, stage: true } } } })
  if (!c) return
  const rows = await prisma.waMessage.findMany({
    where: { conversationId: id, id: { gt: c.windowAfterId, lte: c.lastMessageId }, OR: [{ status: null }, { status: { not: "FAILED" } }] },
    orderBy: { id: "asc" },
  })
  const last = rows.at(-1)
  if (!last) return void (await commit(c, { dueAt: null, state: "IDLE" satisfies WaState }))

  // A função morreu entre criar o pedido e fechar a conversa: só falta fechar.
  const done = await prisma.order.findUnique({ where: { sourceRef: orderRef(c) }, select: { id: true } })
  if (done) return closeOrder(c, c.lastMessageId, done.id)
  if (await linkOrder(c, rows, now)) return

  const settings = await prisma.storeSetting.findUnique({ where: { id: 1 } })
  const isOpen = settings?.isOpen ?? false
  const replies = isOpen && (settings?.waReplies ?? false)
  // Com as respostas desligadas e o número no celular da loja, é ela quem conversa.
  const watching = ycloudEnabled() && !settings?.waReplies
  const mode = watching ? "watch" : settings?.waReplies && settings.waClientConfirms ? "both" : "shop"

  if (last.from === "client" && last.id > c.resumeAfterId && last.sentAt && last.at.getTime() - last.sentAt.getTime() > LATE_MS) {
    return void (await commit(c, NEEDS_YOU("A mensagem chegou atrasada. Veja se ainda dá tempo.")))
  }

  const all = rows.map(toChatMessage)
  // Depois de "Ler de novo", o áudio e a resposta à mão que já foram vistos não travam mais.
  const open = all.filter((m, i) => rows[i].id > c.resumeAfterId || !(m.media || (m.from === "shop" && !isShopConfirm(m.text))))
  const next = nextStep(open, now.getTime(), mode)
  switch (next.kind) {
    case "wait":
      // Resposta nossa em aberto: volta a mostrar o que ela espera (vale depois de um "Ler de novo").
      return void (await commit(c, {
        dueAt: new Date(next.until),
        ...(last.from === "system" ? { state: (open.findLast((m) => m.sent && m.sent.kind !== "reminder")?.sent?.kind === "summary" ? "READY" : "ASKING") satisfies WaState } : {}),
      }))
    case "idle":
      return void (await commit(c, { dueAt: null, state: (c.lastOrder && isToday(c.lastOrder, now) ? "DONE" : "IDLE") satisfies WaState }))
    case "paused":
      return void (await commit(c, { dueAt: null, state: "PAUSED" satisfies WaState, reason: "Você assumiu esta conversa." }))
    case "clientAgreed":
      return void (await commit(c, { dueAt: null, state: "READY" satisfies WaState, reason: "O cliente já disse sim." }))
    case "remind":
      if (!replies) return void (await commit(c, { dueAt: null }))
      return reply(c, next.text, { kind: "reminder" }, {}, inMs(GIVE_UP_AFTER_MS))
    case "handoff": {
      // O que está no áudio ou na foto não entrou no pedido montado.
      const stale = open.some((m) => m.media) && c.draft ? { draft: { ...(c.draft as Draft), missing: [next.reason] } as Prisma.InputJsonValue } : {}
      return void (await commit(c, { ...NEEDS_YOU(next.reason), ...stale }))
    }
    case "confirmed":
      return confirm(c, next, now, isOpen)
    case "read":
      return read(c, rows, open, next.shopConfirmed, { replies, watching, isOpen }, now)
  }
}

const isToday = (order: NonNullable<Open["lastOrder"]>, now: Date) => order.businessDay === businessDay(now) && order.stage !== "CANCELED"

/** "NOVO PEDIDO #12" é a mensagem que o link do cliente monta: o pedido já está na Fila. */
async function linkOrder(c: Open, rows: WaMessage[], now: Date): Promise<boolean> {
  const message = rows.findLast((m) => m.from === "client" && /NOVO PEDIDO #\d+/.test(m.text))
  if (!message) return false
  const number = Number(/NOVO PEDIDO #(\d+)/.exec(message.text)![1])
  const order = await prisma.order.findFirst({ where: { businessDay: businessDay(now), number, source: "WEB" }, select: { id: true } })
  if (!order) {
    await commit(c, NEEDS_YOU(`Mandou a mensagem do pedido #${number} do link, mas ele não está na Fila de hoje.`))
    return true
  }
  await closeOrder(c, message.id, order.id)
  // O que ele escreveu depois ("pode tirar o tomate?") fica para o passo seguinte.
  return true
}

async function read(c: Open, rows: WaMessage[], open: ReturnType<typeof toChatMessage>[], shopConfirmed: boolean, { replies, watching, isOpen }: { replies: boolean; watching: boolean; isOpen: boolean }, now: Date): Promise<void> {
  if (c.reads >= MAX_READS) return void (await commit(c, NEEDS_YOU("Muitas mensagens neste pedido. Leia a conversa.")))
  const apiKey = process.env.GEMINI_API_KEY ?? ""
  if (!apiKey) return void (await commit(c, NEEDS_YOU("Falta a chave do Gemini na Vercel.")))
  await prisma.waConversation.update({ where: { id: c.id }, data: { reads: { increment: 1 } } })

  const [catalog, customer] = await Promise.all([loadCatalog(), c.phone ? findCustomer(c.phone) : null])
  const asked = open.flatMap((m) => (m.sent?.kind === "ask" ? m.sent.asks : []))
  const started = Date.now()
  let chat: ReturnType<typeof checkChat>
  try {
    const { raw, usage } = await understandChat(toConversation(rows.map(toChatMessage).filter((m) => m.text)), catalog, apiKey)
    chat = checkChat(raw, catalog, { asked })
    // Nada da conversa vai para o log: nem texto, nem telefone.
    console.info("whatsapp-read", { conversation: c.id, model: voiceModel(), ms: Date.now() - started, ...usage })
  } catch (e) {
    const code = e instanceof VoiceUpstreamError ? e.code : e instanceof VoiceOutputError ? "output" : null
    if (code === null) throw e
    console.error("whatsapp-read", { conversation: c.id, code, ms: Date.now() - started, ...(e instanceof VoiceUpstreamError ? { detail: e.message } : {}) })
    if (code === "failed") return void (await commit(c, NEEDS_YOU("A IA não funcionou agora: veja a chave e a cobrança do Google.")))
    const wait = RETRY_MS[c.failures]
    if (!wait) return void (await commit(c, NEEDS_YOU("O Google não respondeu. Leia a conversa.")))
    return void (await commit(c, { failures: { increment: 1 }, dueAt: inMs(wait) }))
  }

  const order = buildOrder(chat, catalog, customer?.address ?? null)
  const draft: Draft = { order, missing: blockers(chat, order), name: chat.order.customerName }
  // O print dos dois toques pode ter posto este mesmo pedido na Fila enquanto a conversa era lida.
  const twin = order.items.length > 0
    ? await findTwin(prisma, { ...order, phone: c.phone, names: [draft.name, c.name] }, { sources: ["SHORTCUT"], since: startOf(rows[0]), now })
    : null
  const same = twin?.kind === "same" && draft.missing.length === 0 ? twin : null
  const hasOrderToday =
    (c.lastOrder !== null && isToday(c.lastOrder, now)) ||
    (c.phone !== null &&
      (await prisma.order.count({ where: { customerPhone: c.phone, businessDay: businessDay(now), stage: { not: "CANCELED" }, ...(same ? { id: { not: same.id } } : {}) } })) > 0)
  const result = decide(open, chat, { catalog, lastAddress: customer?.address ?? null, hasOrderToday, menuUrl: SITE_URL }, shopConfirmed)
  const kept = { draft: order.items.length > 0 ? (draft as unknown as Prisma.InputJsonValue) : Prisma.DbNull, failures: 0 }

  // A loja está na conversa e já viu: pergunta e assunto que não é pedido não chamam ninguém.
  const alert = hasOrderToday && (chat.order.paid || ["CANCELAR", "RECLAMACAO", "COMPROVANTE"].includes(chat.intent))
  if (watching && !alert && asksNothing(chat)) {
    return void (await commit(c, { ...kept, dueAt: null, state: (c.lastOrder && isToday(c.lastOrder, now) ? "DONE" : "IDLE") satisfies WaState, reason: null, question: null }))
  }

  // Cancelamento, reclamação e pergunta continuam com uma pessoa, mesmo com o pedido já na Fila.
  if (result.kind !== "handoff" && result.kind !== "answer" && twin) {
    if (same) return closeOrder(c, c.lastMessageId, same.id)
    return void (await commit(c, { ...kept, ...NEEDS_YOU(LOOKS_LIKE(twin.number)), question: null }))
  }

  switch (result.kind) {
    case "confirmed":
      return confirm(c, result, now, isOpen)
    case "handoff":
      return void (await commit(c, { ...kept, ...NEEDS_YOU(result.reason), question: null }))
    case "ask":
      if (replies) return reply(c, result.text, { kind: "ask", asks: result.asks }, { ...kept, state: "ASKING", question: result.text }, inMs(REMIND_AFTER_MS))
      // Ninguém perguntou ao cliente: quem pergunta é o Felipe.
      return void (await commit(c, { ...kept, ...NEEDS_YOU(MISSING_INFO), question: result.text }))
    case "answer":
      if (replies) return reply(c, result.text, { kind: "answer" }, { ...kept, state: "IDLE", question: null }, null)
      return void (await commit(c, { ...kept, ...NEEDS_YOU("Fez uma pergunta."), question: result.text }))
    case "summary":
      if (replies) return reply(c, result.text, { kind: "summary", order: result.order }, { ...kept, state: "READY", question: null }, inMs(REMIND_AFTER_MS))
      return void (await commit(c, { ...kept, state: "READY" satisfies WaState, question: null, reason: null, dueAt: null }))
  }
}

/** Nenhum item, nem em dúvida: não é um pedido. */
const asksNothing = (chat: ChatRead) =>
  chat.order.items.length === 0 && chat.unclear.length === 0 && !chat.order.problems.some((p) => p.kind === "unknownItem" || p.kind === "badQuantity")

/** A leitura demora segundos: o prazo conta de quando a resposta sai, não de quando o passo começou. */
const inMs = (ms: number) => new Date(Date.now() + ms)

/** Confirmação que veio pela conversa ("pode" do cliente, "anotado" do Felipe). O botão do painel não passa por aqui. */
async function confirm(c: Open, outcome: Extract<Outcome, { kind: "confirmed" }>, now: Date, isOpen: boolean): Promise<void> {
  const draft: Draft = { order: outcome.order, missing: [], name: (c.draft as Draft | null)?.name ?? null }
  if (!isOpen) {
    return void (await commit(c, { ...NEEDS_YOU("Confirmou com a loja fechada."), draft: draft as unknown as Prisma.InputJsonValue }))
  }
  // Mensagem que entrou enquanto isto rodava pode mudar o pedido: começa de novo com ela.
  if (!(await commit(c, { failures: 0 }))) return
  const order = await launch(c, draftInput(draft, c, c.phone ? await findCustomer(c.phone) : null), c.lastMessageId, now)
  await announce(c.id, order)
}

/** "Anotado! Seu pedido é o #12.": só com as respostas ligadas e a loja aberta. */
export async function announce(conversationId: number, order: QueueOrder): Promise<void> {
  const settings = await prisma.storeSetting.findUnique({ where: { id: 1 } })
  if (!settings?.isOpen || !settings.waReplies || order.stage !== "QUEUED") return
  const c = await prisma.waConversation.findUnique({ where: { id: conversationId }, include: { lastOrder: { select: { id: true, businessDay: true, stage: true } } } })
  // Já chegou coisa nova: a resposta seguinte cuida disso.
  if (!c || c.state !== ("DONE" satisfies WaState)) return
  await reply(c, `Anotado! Seu pedido é o #${order.number}.`, { kind: "answer" }, {}, null)
}

/**
 * Grava a resposta e só depois manda: se a função morrer no meio, o cliente fica sem uma mensagem, mas
 * nunca recebe a mesma duas vezes. Se chegou mensagem nova enquanto a IA lia, a resposta é descartada.
 */
async function reply(c: Open, text: string, sent: Sent, data: Prisma.WaConversationUpdateManyMutationInput, dueAt: Date | null): Promise<void> {
  const message = await prisma.$transaction(async (tx) => {
    const { count } = await tx.waConversation.updateMany({
      where: { id: c.id, lastMessageId: c.lastMessageId, orderSeq: c.orderSeq },
      data: { reason: null, ...data, dueAt },
    })
    if (count === 0) return null
    const created = await tx.waMessage.create({
      data: { conversationId: c.id, from: "system", text, at: new Date(), sent: sent as unknown as Prisma.InputJsonValue, status: "SENDING" },
    })
    await tx.waConversation.update({ where: { id: c.id }, data: { lastMessageId: created.id, lastMessageAt: created.at } })
    return created
  }, TX_OPTIONS)
  if (!message) return
  const result = await sendText(c, text)
  if (result.ok) {
    await prisma.waMessage.update({ where: { id: message.id }, data: { waId: result.waId, status: "SENT" } })
    return
  }
  console.error("whatsapp-send", { conversation: c.id, reason: result.reason })
  await prisma.waMessage.update({ where: { id: message.id }, data: { status: "FAILED" } })
  await commit({ ...c, lastMessageId: message.id }, NEEDS_YOU(`Não consegui responder. ${result.reason}`))
}
