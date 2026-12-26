import { createHash } from "node:crypto"
import { Prisma, type ShortcutRead } from "@prisma/client"
import { loadCatalog } from "@/lib/catalog"
import { businessDay } from "@/lib/domain/businessDay"
import { createOrder, findCustomer, getStoreOpen } from "@/lib/orders/service"
import { findTwin, sameContent } from "@/lib/orders/twin"
import type { QueueOrder } from "@/lib/orders/types"
import prisma, { TX_OPTIONS } from "@/lib/prisma"
import { getPrinterStatus } from "@/lib/printing/admin"
import { understandSnap, voiceModel, VoiceUpstreamError, type VoiceMedia, type VoiceUsage } from "@/lib/voice/gemini"
import { VoiceOutputError } from "@/lib/voice/validate"
import { draftInput, type Draft } from "@/lib/whatsapp/draft"
import type { ChatOrder } from "@/lib/whatsapp/order"
import { settleConversations } from "@/lib/whatsapp/settle"
import { errorInfo } from "@/lib/whatsapp/store"
import { decideSnap, type SnapDraft } from "./decide"
import { holdNotice, launchNotice, NOTE, NOTICE, reviewNotice, WARNINGS, type PrinterMood } from "./notice"
import { checkSnap, contactKey, showsAllOf, type SnapRead } from "./read"
import { OTHER_WAYS } from "./settle"

// Do print ao pedido: grava que chegou, responde ao iPhone e só então lê com a IA, decide e põe na
// Fila. A leitura leva uns 3 segundos, e o atalho ficaria girando. Como a pessoa já não vê o resultado
// no iPhone, tudo o que não virou pedido precisa aparecer na faixa da Fila (lib/shortcut/panel.ts).
// O log leva só tempos, tamanhos, modelo e situação: nada do cliente.

export type SnapStatus = "READING" | "LAUNCHING" | "LAUNCHED" | "HELD" | "FAILED" | "CLOSED"

/** Parado há mais que isto em READING ou LAUNCHING: a função morreu no meio. */
const STALE_MS = 60_000
/** Prints do mesmo contato dentro disto são lidos juntos. */
const MERGE_MS = 15 * 60_000
/** Sem nome nem número no topo, só o pedido igual recente conta como repetido. */
const ANONYMOUS_MS = 2 * 60 * 60_000
/** Outro print do mesmo contato sendo lançado agora: espera o número dele. */
const WAIT_MS = 500
const WAIT_TRIES = 20
/** O print anterior do mesmo celular ainda sendo lido: 15 s, o tempo de uma leitura. */
const EARLIER_TRIES = 30

type Row = Pick<ShortcutRead, "id" | "imageHash">
type Contact = { key: string | null; title: string | null; who: string | null; phone: string | null; name: string | null }

const sourceRef = (imageHash: string) => `print:${imageHash}`
const isDuplicateKey = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002"
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

function contactOf(title: string | null): Contact {
  const key = contactKey(title)
  const phone = key?.startsWith("tel:") ? key.slice(4) : null
  const who = key ? title!.replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "").trim().slice(0, 40) : null
  return { key, title: who, who, phone, name: phone ? null : who }
}

/**
 * Grava o print e devolve na hora o aviso do iPhone. `reading` é a leitura, que continua depois da
 * resposta e nunca dá erro: termina com o aviso do resultado. É null quando não há o que ler.
 * Só diz "recebi" com o print gravado: se a leitura morrer no meio, ele aparece na faixa.
 */
export async function receiveSnap(image: VoiceMedia, deviceId: string, now = new Date()): Promise<{ notice: string; reading: Promise<string> | null }> {
  try {
    const claimed = await claim(createHash("sha256").update(image.data).digest("hex"), deviceId, now)
    if ("notice" in claimed) return { notice: claimed.notice, reading: null }
    const { row } = claimed
    return { notice: NOTICE.received, reading: read(row, image, deviceId, now).catch((e: unknown) => fail(e, row)) }
  } catch (e) {
    return { notice: await fail(e, null), reading: null }
  }
}

async function fail(e: unknown, row: Row | null): Promise<string> {
  const code = e instanceof VoiceUpstreamError ? e.code : e instanceof VoiceOutputError ? "output" : null
  // A mensagem do Google vem sem a chave; a de outros erros pode trazer dado do cliente.
  console.error("shortcut-snap", { id: row?.id, ...(code ? { code, ...(e instanceof VoiceUpstreamError ? { detail: e.message } : {}) } : errorInfo(e)) })
  if (row) await finish(row.id, { status: "FAILED", notice: NOTICE.failed }).catch(() => {})
  return NOTICE.failed
}

/** A linha desta imagem. A mesma imagem de novo devolve o aviso já dado, sem ler outra vez. */
async function claim(imageHash: string, deviceId: string, now: Date): Promise<{ row: Row } | { notice: string }> {
  try {
    return { row: await prisma.shortcutRead.create({ data: { imageHash, deviceId, createdAt: now } }) }
  } catch (e) {
    if (!isDuplicateKey(e)) throw e
  }
  const old = await prisma.shortcutRead.findUniqueOrThrow({ where: { imageHash } })
  const running = old.status === "READING" || old.status === "LAUNCHING"
  if (running && now.getTime() - old.createdAt.getTime() < STALE_MS) return { notice: NOTICE.reading }
  if (!running && old.status !== "FAILED") return { notice: old.notice ?? NOTICE.failed }
  const { count } = await prisma.shortcutRead.updateMany({
    where: { id: old.id, status: old.status, createdAt: old.createdAt },
    data: { status: "READING", createdAt: now, deviceId, notice: null, note: null },
  })
  return count === 1 ? { row: old } : { notice: NOTICE.reading }
}

const finish = (id: number, data: Prisma.ShortcutReadUncheckedUpdateInput & { status: SnapStatus }) =>
  prisma.shortcutRead.update({ where: { id }, data })

/** O contato tem um só print segurado: o mais novo vale. */
async function closeHeld(key: string | null, except: number): Promise<void> {
  if (!key) return
  await prisma.shortcutRead.updateMany({ where: { contactKey: key, status: "HELD", id: { not: except } }, data: { status: "CLOSED" } })
}

/** "Não achei pedido" e, logo depois, um print que deu certo: o recado antigo do contato não ajuda mais. */
async function clearNothing(key: string | null, except: number, now: Date): Promise<void> {
  if (!key) return
  await prisma.shortcutRead.updateMany({
    where: { contactKey: key, id: { not: except }, note: NOTE.nothing, createdAt: { gte: new Date(now.getTime() - MERGE_MS) } },
    data: { note: null },
  })
}

/**
 * Dois prints seguidos do mesmo celular são lidos ao mesmo tempo, e o segundo pode acabar antes. Ele
 * espera o primeiro para saber se há um pedido pela metade para juntar.
 */
async function waitForEarlier(row: Row, deviceId: string, now: Date): Promise<void> {
  for (let attempt = 0; attempt < EARLIER_TRIES; attempt++) {
    const earlier = await prisma.shortcutRead.findFirst({
      where: { deviceId, id: { lt: row.id }, status: "READING", createdAt: { gte: new Date(now.getTime() - STALE_MS) } },
      select: { id: true },
    })
    if (!earlier) return
    await sleep(WAIT_MS)
  }
}

async function read(row: Row, image: VoiceMedia, deviceId: string, now: Date): Promise<string> {
  const started = Date.now()
  const apiKey = process.env.GEMINI_API_KEY ?? ""
  if (!apiKey) throw new VoiceUpstreamError("failed", "falta a chave do Gemini")
  const catalog = await loadCatalog()
  const usage: VoiceUsage = { promptTokens: 0, outputTokens: 0, totalTokens: 0 }
  let reads = 0
  const ask = async (previous: string | null): Promise<SnapRead> => {
    const answer = await understandSnap(image, previous, catalog, apiKey)
    reads++
    usage.promptTokens += answer.usage.promptTokens
    usage.outputTokens += answer.usage.outputTokens
    usage.totalTokens += answer.usage.totalTokens
    return checkSnap(answer.raw, catalog)
  }

  let snap = await ask(null)
  const contact = contactOf(snap.contactTitle)
  // Só o nome não diz que é a mesma pessoa: a leitura junta pode somar o pedido de outra.
  let mixed = false
  // A mesma conversa, com itens ou endereço diferentes em cada leitura: a dúvida é da IA.
  let unsure = false
  if (contact.key) {
    await waitForEarlier(row, deviceId, now)
    const held = await prisma.shortcutRead.findFirst({
      where: { contactKey: contact.key, status: "HELD", id: { not: row.id }, createdAt: { gte: new Date(now.getTime() - MERGE_MS) }, text: { not: null } },
      orderBy: { createdAt: "desc" },
    })
    // Mesmo que este print pareça completo: ele pode mostrar só o fim do pedido.
    if (held?.text) {
      const alone = decideSnap(snap, catalog)
      const sameChat = showsAllOf(held.text, snap.transcript)
      snap = await ask(held.text)
      if (contact.key.startsWith("nome:") && alone.kind === "launch") {
        const joined = decideSnap(snap, catalog)
        const differs = joined.kind === "launch" && !sameContent(alone.order, joined.order)
        mixed = differs && !sameChat
        unsure = differs && sameChat
      }
    }
  }

  const log = (status: SnapStatus) =>
    console.info("shortcut-snap", { id: row.id, status, model: voiceModel(), bytes: image.data.length, reads, ms: Date.now() - started, ...usage })
  const done = async (status: SnapStatus, notice: string, data: Omit<Prisma.ShortcutReadUncheckedUpdateInput, "status" | "notice"> = {}) => {
    await finish(row.id, { ...data, status, notice })
    log(status)
    return notice
  }

  let decision = decideSnap(snap, catalog)
  if (mixed && decision.kind === "launch") decision = { ...decision, kind: "hold", missing: ["confira se é um pedido só"] }
  if (unsure && decision.kind === "launch") decision = { ...decision, kind: "hold", missing: ["li de dois jeitos: confira os itens e o endereço"] }
  if (decision.kind === "nothing") {
    await done("CLOSED", NOTICE.nothing, { contactKey: contact.key, contactTitle: contact.title, note: NOTE.nothing })
    await clearNothing(contact.key, row.id, now)
    return NOTICE.nothing
  }

  const draft: SnapDraft = {
    order: decision.order,
    missing: decision.kind === "hold" ? decision.missing : [],
    name: snap.chat.order.customerName,
    warnings: decision.warnings,
  }
  const kept = {
    contactKey: contact.key,
    contactTitle: contact.title,
    text: snap.transcript || null,
    draft: draft as unknown as Prisma.InputJsonValue,
    missing: draft.missing,
  }
  const hold = async (notice: string, missing: string[]) => {
    await done("HELD", notice, { ...kept, missing })
    // Na dúvida de serem duas pessoas, o anterior continua na faixa: fechar perderia o pedido dele.
    if (!mixed) await closeHeld(contact.key, row.id)
    await clearNothing(contact.key, row.id, now)
    return notice
  }

  if (decision.kind === "hold") return hold(holdNotice(contact.who, decision.missing), decision.missing)

  const setting = await prisma.storeSetting.findUnique({ where: { id: 1 }, select: { snapAutoLaunch: true } })
  // Desligado, a conferência é de uma pessoa, mas o pedido repetido é barrado do mesmo jeito.
  const direct = setting?.snapAutoLaunch !== false
  const names = [contact.name, draft.name]
  const turn = await takeTurn(row, contact, names, decision.order, kept, now, direct)
  const warnings = decision.warnings
  const warned = (text: string) => [text, ...warnings.map((w) => WARNINGS[w])].join(" ")
  const repeated = (found: { number: number; orderId: number }) =>
    done("CLOSED", warned(`Esse já entrou: nº ${found.number}.`), { ...kept, orderId: found.orderId, note: NOTE.repeated(found.number) })
  if (turn.kind === "same") return repeated(turn)
  if (turn.kind === "other") return hold(warned(`${contact.who ?? "Esse endereço"} já tem o nº ${turn.number}. Mude no painel.`), [`já tem o nº ${turn.number}`])
  if (turn.kind === "maybe") {
    const missing = [`parece igual ao nº ${turn.number}`]
    return hold(warned(holdNotice(contact.who, missing)), missing)
  }
  if (turn.kind === "busy" || !direct) return hold(reviewNotice(contact.who, decision.order, catalog, warnings), [])

  const ref = sourceRef(row.imageHash)
  let order: { id: number; number: number }
  let created: QueueOrder | null = null
  try {
    const customer = contact.phone ? await findCustomer(contact.phone) : null
    created = await createOrder(draftInput(draft, contact, customer), { source: "SHORTCUT", sourceRef: ref, now, twin: { sources: OTHER_WAYS, names } })
    order = created
  } catch (e) {
    // Pode ter entrado e só a resposta do banco se perdeu: dizer "lance pelo painel" faria dois.
    const saved = await prisma.order.findUnique({ where: { sourceRef: ref }, select: { id: true, number: true } })
    if (!saved) throw e
    order = saved
  }

  // Lançado pela conversa neste mesmo instante.
  if (created && created.source !== "SHORTCUT") return repeated({ number: order.number, orderId: order.id })

  // Daqui em diante o pedido existe: nada pode virar "Não deu certo".
  const notice = launchNotice(
    { number: order.number, who: contact.who, order: decision.order, warnings: decision.warnings, mood: await printerMood(now) },
    catalog,
  )
  try {
    // O pedido aparece na Fila, mas não o aviso de Pix ou troco: esse vai na faixa.
    await done("LAUNCHED", notice, { ...kept, orderId: order.id, note: warnings.length > 0 ? NOTE.launched(order.number) : null })
    await closeHeld(contact.key, row.id)
    await clearNothing(contact.key, row.id, now)
    if (created) await settleConversations(created, now)
  } catch (e) {
    console.error("shortcut-snap", { id: row.id, ...errorInfo(e) })
  }
  return notice
}

type Turn =
  | { kind: "free" }
  | { kind: "busy" }
  | { kind: "same" | "other" | "maybe"; number: number; orderId: number }

/**
 * Este contato já tem pedido hoje, vindo de um print ou de outro caminho? Com uma trava por contato,
 * para dois prints juntos não passarem os dois: quem chega primeiro e vai criar o pedido (`mark`)
 * fica LAUNCHING.
 */
async function takeTurn(row: Row, contact: Contact, names: (string | null)[], order: ChatOrder, kept: Record<string, unknown>, now: Date, mark: boolean): Promise<Turn> {
  for (let attempt = 0; attempt < WAIT_TRIES; attempt++) {
    const turn = await prisma.$transaction(async (tx): Promise<Turn | null> => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${contact.key ?? "sem-contato"}))`
      const today = businessDay(now)
      const since = new Date(now.getTime() - (contact.key ? 24 * 60 * 60_000 : ANONYMOUS_MS))
      const others = await tx.shortcutRead.findMany({
        where: { id: { not: row.id }, contactKey: contact.key, status: { in: ["LAUNCHING", "LAUNCHED"] }, createdAt: { gte: since } },
        include: { order: { select: { id: true, number: true, stage: true, businessDay: true } } },
        orderBy: { id: "desc" },
      })

      const active: { number: number; orderId: number; same: boolean }[] = []
      for (const other of others) {
        let found = other.order
        if (other.status === "LAUNCHING") {
          // Sem número ainda: ou está entrando agora, ou a função morreu antes de marcar.
          found = await tx.order.findUnique({ where: { sourceRef: sourceRef(other.imageHash) }, select: { id: true, number: true, stage: true, businessDay: true } })
          if (!found && now.getTime() - other.createdAt.getTime() < STALE_MS) return null
        }
        if (!found || found.stage === "CANCELED" || found.businessDay !== today) continue
        const sent = (other.draft as Draft | null)?.order
        active.push({ number: found.number, orderId: found.id, same: sent !== undefined && sameContent(sent, order) })
      }

      const same = active.find((a) => a.same)
      if (same) return { kind: "same", number: same.number, orderId: same.orderId }
      const twin = await findTwin(tx, { ...order, phone: contact.phone, names }, { sources: OTHER_WAYS, now })
      if (twin?.kind === "same") return { kind: "same", number: twin.number, orderId: twin.id }
      // Sem contato, não dá para saber se é a mesma pessoa: pedido diferente é de outra.
      if (contact.key && active.length > 0) return { kind: "other", number: active[0].number, orderId: active[0].orderId }
      if (twin) return { kind: twin.kind, number: twin.number, orderId: twin.id }

      if (mark) {
        await tx.shortcutRead.update({ where: { id: row.id }, data: { ...(kept as Prisma.ShortcutReadUncheckedUpdateInput), status: "LAUNCHING" } })
      }
      return { kind: "free" }
    }, TX_OPTIONS)
    if (turn) return turn
    await sleep(WAIT_MS)
  }
  return { kind: "busy" }
}

/** Para o aviso dizer se o cupom sai agora. Erro aqui não muda nada no pedido. */
async function printerMood(now: Date): Promise<PrinterMood> {
  try {
    const isOpen = await getStoreOpen()
    const printer = await getPrinterStatus(now, isOpen)
    if (!printer.autoPrint || !printer.configured) return "manual"
    if (printer.problem) return "offline"
    return isOpen ? "ok" : "closed"
  } catch (e) {
    console.error("shortcut-snap", errorInfo(e))
    return "ok"
  }
}
