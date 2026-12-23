import { Prisma, type WaConversation } from "@prisma/client"
import { loadCatalog } from "@/lib/catalog"
import { findCustomer, getOrder } from "@/lib/orders/service"
import { ConversationChangedError, NotFoundError, ValidationError, type OrderInput, type QueueOrder } from "@/lib/orders/types"
import prisma from "@/lib/prisma"
import { draftInput, draftItems, type Draft } from "./draft"
import { whatsappEnabled } from "./provider"
import { announce, launch } from "./run"
import { closeOrder, commit, shownText, type WaState } from "./store"

// O que a tela Conversas mostra e o que os botões dela fazem.

const LIST_HOURS = 12
const LIST_MAX = 60
const MESSAGES_MAX = 60

const WAITING: WaState[] = ["READY", "NEEDS_YOU"]

export type ConversationSummary = {
  id: number
  name: string | null
  phone: string | null
  state: WaState
  reason: string | null
  question: string | null
  lastText: string
  lastAt: string
  /** Total do pedido montado, se há um. */
  total: number | null
  /** Pedido lançado hoje por esta conversa. */
  orderNumber: number | null
}

export type ConversationDetail = ConversationSummary & {
  /** O que a tela viu: os botões mandam de volta, e o servidor recusa se chegou mensagem nova. */
  seen: number
  seq: number
  messages: { id: number; from: "client" | "shop" | "system"; text: string; at: string; failed: boolean; current: boolean }[]
  order:
    | (Omit<Draft["order"], "items"> & { items: ReturnType<typeof draftItems>; missing: string[]; name: string | null })
    | null
}

export type WhatsappSettings = { replies: boolean; clientConfirms: boolean; isOpen: boolean }

const recent = (now: Date) => new Date(now.getTime() - LIST_HOURS * 60 * 60_000)

/** Quantas conversas esperam um toque do Felipe; null com o WhatsApp desligado. */
export async function countWaiting(now: Date): Promise<number | null> {
  if (!whatsappEnabled()) return null
  return prisma.waConversation.count({ where: { state: { in: WAITING }, lastMessageAt: { gte: recent(now) } } })
}

const draftOf = (c: Pick<WaConversation, "draft">) => c.draft as Draft | null

const summaryInclude = {
  messages: { orderBy: { id: "desc" }, take: 1 },
  lastOrder: { select: { number: true } },
} satisfies Prisma.WaConversationInclude

function toSummary(c: Prisma.WaConversationGetPayload<{ include: typeof summaryInclude }>): ConversationSummary {
  const last = c.messages[0]
  return {
    id: c.id,
    name: draftOf(c)?.name ?? c.name,
    phone: c.phone,
    state: c.state as WaState,
    reason: c.reason,
    question: c.question,
    lastText: last ? shownText(last) : "",
    lastAt: c.lastMessageAt.toISOString(),
    total: draftOf(c)?.order.total ?? null,
    orderNumber: c.lastOrder?.number ?? null,
  }
}

export async function getSettings(): Promise<WhatsappSettings> {
  const row = await prisma.storeSetting.findUnique({ where: { id: 1 } })
  return { replies: row?.waReplies ?? false, clientConfirms: row?.waClientConfirms ?? false, isOpen: row?.isOpen ?? false }
}

/** O cliente só pode confirmar se recebe o resumo: desligar as respostas desliga as duas coisas. */
export async function saveSettings(next: { replies: boolean; clientConfirms: boolean }): Promise<WhatsappSettings> {
  const data = { waReplies: next.replies, waClientConfirms: next.replies && next.clientConfirms }
  await prisma.storeSetting.upsert({ where: { id: 1 }, update: data, create: { id: 1, ...data } })
  return getSettings()
}

export async function listConversations(now: Date): Promise<{ settings: WhatsappSettings; conversations: ConversationSummary[] }> {
  const [settings, rows] = await Promise.all([
    getSettings(),
    prisma.waConversation.findMany({ where: { lastMessageAt: { gte: recent(now) } }, orderBy: { lastMessageAt: "desc" }, take: LIST_MAX, include: summaryInclude }),
  ])
  const rank = (s: WaState) => (WAITING.includes(s) ? 0 : s === "IDLE" || s === "DONE" ? 2 : 1)
  // sort é estável: dentro de cada grupo, a mais recente primeiro.
  const conversations = rows.map(toSummary).sort((a, b) => rank(a.state) - rank(b.state))
  return { settings, conversations }
}

async function load(id: number) {
  const c = await prisma.waConversation.findUnique({ where: { id }, include: summaryInclude })
  if (!c) throw new NotFoundError("Essa conversa não existe mais")
  return c
}

export async function getConversation(id: number): Promise<ConversationDetail> {
  const c = await load(id)
  const draft = draftOf(c)
  const [rows, catalog] = await Promise.all([
    prisma.waMessage.findMany({ where: { conversationId: id }, orderBy: { id: "desc" }, take: MESSAGES_MAX }),
    draft ? loadCatalog() : null,
  ])
  return {
    ...toSummary(c),
    seen: c.lastMessageId,
    seq: c.orderSeq,
    messages: rows.reverse().map((m) => ({
      id: m.id,
      from: m.from as "client" | "shop" | "system",
      text: shownText(m),
      at: m.at.toISOString(),
      failed: m.status === "FAILED",
      current: m.id > c.windowAfterId,
    })),
    order: draft && catalog ? { ...draft.order, items: draftItems(draft, catalog), missing: draft.missing, name: draft.name } : null,
  }
}

/** Pedido da conversa para abrir na tela de lançar e corrigir. */
export async function getDraftInput(id: number): Promise<{ input: OrderInput | null; seen: number; seq: number; phone: string | null; name: string | null }> {
  const c = await load(id)
  const draft = draftOf(c)
  return {
    // O botão da taxa abre como na conta que o cliente viu.
    input: draft ? { ...draftInput(draft, c, c.phone ? await findCustomer(c.phone) : null), chargeDelivery: draft.order.deliveryFee > 0 } : null,
    seen: c.lastMessageId,
    seq: c.orderSeq,
    phone: c.phone,
    name: c.name,
  }
}

type Seen = { seen: number; seq: number }

/** Botão Lançar. Com `order`, vale o que o Felipe corrigiu na tela; sem ele, o pedido montado. */
export async function launchFromPanel(id: number, { seen, seq }: Seen, order: OrderInput | null, now: Date): Promise<QueueOrder> {
  const c = await load(id)
  if (c.orderSeq !== seq) {
    // Segundo toque, ou o cliente confirmou antes: devolve o pedido que já entrou.
    const same = await prisma.order.findUnique({ where: { sourceRef: `wa:${id}:${seq}` }, select: { id: true } })
    if (same) return getOrder(same.id)
    throw new ConversationChangedError()
  }
  // Quem corrige na tela já leu a conversa e decide; o toque direto só vale para o que estava à vista.
  if (!order && c.lastMessageId !== seen) throw new ConversationChangedError()
  const draft = draftOf(c)
  if (!order && !draft) throw new ValidationError("Essa conversa ainda não tem pedido montado")
  if (!order && draft && draft.missing.length > 0) throw new ValidationError("Falta informação. Abra em Corrigir")
  const input = order ?? draftInput(draft!, c, c.phone ? await findCustomer(c.phone) : null)
  const created = await launch(c, input, seen, now)
  await announce(id, created)
  return created
}

/** "Encerrar": tira da lista de espera sem lançar nada. */
export async function dismiss(id: number, { seen, seq }: Seen): Promise<void> {
  const c = await load(id)
  if (c.orderSeq === seq) await closeOrder(c, seen, null)
}

/** "Ler de novo": devolve a conversa ao sistema, mesmo com áudio ou resposta à mão no meio. */
export async function reread(id: number, now: Date): Promise<void> {
  const c = await load(id)
  // Se chegou mensagem no mesmo instante, nada muda aqui: ela já vai ser lida.
  await commit(c, { state: "READING" satisfies WaState, reason: null, resumeAfterId: c.lastMessageId, reads: 0, failures: 0, dueAt: now })
}
