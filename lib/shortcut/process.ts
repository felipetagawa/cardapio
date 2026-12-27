import { createHash } from "node:crypto"
import { Prisma, type ShortcutRead } from "@prisma/client"
import { loadCatalog } from "@/lib/catalog"
import { businessDay } from "@/lib/domain/businessDay"
import { createOrder, findCustomer, getStoreOpen } from "@/lib/orders/service"
import { findTwin, likeness, sameContent } from "@/lib/orders/twin"
import type { QueueOrder } from "@/lib/orders/types"
import prisma, { TX_OPTIONS } from "@/lib/prisma"
import { getPrinterStatus } from "@/lib/printing/admin"
import { understandSnap, voiceModel, VoiceUpstreamError, type VoiceMedia, type VoiceUsage } from "@/lib/voice/gemini"
import { VoiceOutputError } from "@/lib/voice/validate"
import type { Draft } from "@/lib/whatsapp/draft"
import type { ChatOrder } from "@/lib/whatsapp/order"
import { settleConversations } from "@/lib/whatsapp/settle"
import { errorInfo } from "@/lib/whatsapp/store"
import { decideSnap, snapInput, type SnapDraft } from "./decide"
import { holdNotice, launchNotice, NOTE, NOTICE, repeatedNotice, reviewNotice, takenNotice, WARNINGS, type PrinterMood } from "./notice"
import { checkSnap, contactKey, hasSummary, sameTalk, showsAllOf, type SnapRead } from "./read"
import { OTHER_WAYS } from "./settle"

// Do print ao pedido: grava que chegou, lê com a IA, decide e põe na Fila. O iPhone espera o resultado
// por alguns segundos (a rota decide quantos); depois disso a leitura continua sem ele. A notificação
// some, então tudo o que não virou pedido precisa aparecer na faixa da Fila (lib/shortcut/panel.ts).
// O log leva só tempos, tamanhos, modelo e situação: nada do cliente.

export type SnapStatus = "READING" | "LAUNCHING" | "LAUNCHED" | "HELD" | "FAILED" | "CLOSED"

/** Parado há mais que isto em READING ou LAUNCHING: a função morreu no meio. */
const STALE_MS = 60_000
/** Prints da mesma conversa dentro disto são lidos juntos: o cliente demora para mandar o endereço. */
const MERGE_MS = 60 * 60_000
/** Um print que deu certo dentro disto apaga o recado "não achei pedido" do contato. */
const NOTHING_MS = 15 * 60_000
/** Dois prints com o mesmo nome no topo, sem nada que mostre ser a mesma conversa. */
const DOUBT = "confira se é a mesma pessoa"
/** Sem nome nem número no topo, só o pedido igual recente conta como repetido. */
const ANONYMOUS_MS = 2 * 60 * 60_000
/** Com outro nome no topo, só o pedido parecido e recente pode ser a mesma conversa. */
const OTHER_NAME_MS = 30 * 60_000
/** Outro print do mesmo contato, ou com o mesmo pedido, sendo lançado agora: espera o número dele. */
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
 * Grava o print e devolve a leitura, que nunca dá erro e termina com o aviso do resultado. `notice` é
 * o que dizer sem esperar por ela; `reading` é null quando não há o que ler. Só diz "ainda lendo" com
 * o print gravado: se a leitura morrer no meio, ele aparece na faixa.
 */
export async function receiveSnap(image: VoiceMedia, deviceId: string, now = new Date()): Promise<{ notice: string; reading: Promise<string> | null }> {
  try {
    const claimed = await claim(createHash("sha256").update(image.data).digest("hex"), deviceId, now)
    if ("notice" in claimed) return { notice: claimed.notice, reading: null }
    const { row } = claimed
    return { notice: NOTICE.waiting, reading: read(row, image, deviceId, now).catch((e: unknown) => fail(e, row)) }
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

const byName = (key: string | null) => key?.startsWith("nome:") ?? false

/**
 * A conversa tem um só print segurado: o mais novo vale. Com nome no topo, só sai da faixa o que é
 * desta conversa (`joined`, o que foi lido junto, ou falas em comum): o resto pode ser de outra pessoa.
 */
async function closeHeld(key: string | null, except: number, transcript: string, joined: number | null): Promise<void> {
  if (!key) return
  const held = await prisma.shortcutRead.findMany({ where: { contactKey: key, status: "HELD", id: { not: except } }, select: { id: true, text: true } })
  const mine = held.filter((h) => !byName(key) || h.id === joined || (h.text !== null && sameTalk(h.text, transcript)))
  await prisma.shortcutRead.updateMany({ where: { id: { in: mine.map((h) => h.id) }, status: "HELD" }, data: { status: "CLOSED" } })
}

/** "Não achei pedido" e, logo depois, um print que deu certo: o recado antigo do contato não ajuda mais. */
async function clearNothing(key: string | null, except: number, now: Date): Promise<void> {
  if (!key) return
  await prisma.shortcutRead.updateMany({
    where: { contactKey: key, id: { not: except }, note: NOTE.nothing, createdAt: { gte: new Date(now.getTime() - NOTHING_MS) } },
    data: { note: null },
  })
}

const sameItems = (before: ChatOrder | undefined, order: ChatOrder) =>
  before !== undefined && before.items.length > 0 && sameContent({ ...before, address: order.address, pickup: order.pickup }, order)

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
  /** O que este print mostra, sem o anterior. */
  const own = snap.transcript
  let decision = decideSnap(snap, catalog)
  // Nada em comum com o print que espera na faixa: pode ser outra pessoa com o mesmo nome.
  let apart = false
  /** O print da faixa que foi lido junto com este. */
  let joinedId: number | null = null
  // Só o nome não diz que é a mesma pessoa: a leitura junta pode somar o pedido de outra.
  let mixed = false
  // A mesma conversa, com itens ou endereço diferentes em cada leitura: a dúvida é da IA.
  let unsure = false
  if (contact.key) {
    await waitForEarlier(row, deviceId, now)
    const waiting = await prisma.shortcutRead.findMany({
      where: { contactKey: contact.key, status: "HELD", id: { not: row.id }, createdAt: { gte: new Date(now.getTime() - MERGE_MS) }, text: { not: null } },
      orderBy: { createdAt: "desc" },
    })
    const isMine = (h: { text: string | null }) => !byName(contact.key) || sameTalk(h.text!, own)
    const held = waiting.find(isMine) ?? waiting[0]
    const alone = decision
    if (held?.text && isMine(held)) {
      // Mesmo que este print pareça completo: ele pode mostrar só o fim do pedido.
      const sameChat = showsAllOf(held.text, own)
      joinedId = held.id
      snap = await ask(held.text)
      decision = decideSnap(snap, catalog)
      if (byName(contact.key) && alone.kind === "launch") {
        const differs = decision.kind === "launch" && !sameContent(alone.order, decision.order)
        mixed = differs && !sameChat
        unsure = differs && sameChat
      }
      // Tirar de novo o print que ficou em dúvida não resolve a dúvida enquanto o outro espera.
      if (held.missing.includes(DOUBT) && waiting.some((h) => !isMine(h))) {
        apart = true
        joinedId = null
      }
    } else if (held?.text && alone.kind === "nothing") {
      // Só o endereço, por exemplo. Se completa o que espera, quem confere abre já com os dois juntos.
      const joined = await ask(held.text)
      const both = decideSnap(joined, catalog)
      if (both.kind === "launch" || (both.kind === "hold" && both.missing.join() !== held.missing.join())) {
        snap = joined
        decision = both
        apart = true
      }
    } else if (held?.text) {
      // Resumo da loja ou os mesmos itens: este está inteiro, e o que espera continua na faixa.
      const whole = alone.kind === "launch" && (hasSummary(own) || sameItems((held.draft as SnapDraft | null)?.order, alone.order))
      apart = !whole
    }
  }

  const log = (status: SnapStatus) =>
    console.info("shortcut-snap", { id: row.id, status, model: voiceModel(), bytes: image.data.length, reads, ms: Date.now() - started, ...usage })
  const done = async (status: SnapStatus, notice: string, data: Omit<Prisma.ShortcutReadUncheckedUpdateInput, "status" | "notice"> = {}) => {
    await finish(row.id, { ...data, status, notice })
    log(status)
    return notice
  }

  if ((mixed || apart) && decision.kind !== "nothing") decision = { ...decision, kind: "hold", missing: [DOUBT, ...(decision.kind === "hold" ? decision.missing : [])] }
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
    // Na dúvida, só o que é deste print: o próximo é comparado com cada um dos que esperam.
    text: (apart ? own : snap.transcript) || null,
    draft: draft as unknown as Prisma.InputJsonValue,
    missing: draft.missing,
  }
  const hold = async (notice: string, missing: string[]) => {
    await done("HELD", notice, { ...kept, missing })
    // Na dúvida de serem duas pessoas, o anterior continua na faixa: fechar perderia o pedido dele.
    if (!mixed) await closeHeld(contact.key, row.id, own, joinedId)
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
  const repeated = (found: { number: number; orderId: number }) =>
    done("CLOSED", repeatedNotice(found.number, warnings), { ...kept, orderId: found.orderId, note: NOTE.repeated(found.number) })
  if (turn.kind === "same") return repeated(turn)
  if (turn.kind === "other") return hold(takenNotice(contact.who, turn.number, warnings), [`já tem o nº ${turn.number}`])
  // O outro pedido pode estar com outro nome: dizer que este contato já tem pedido confundiria.
  if (turn.kind === "place") return hold(takenNotice(null, turn.number, warnings), [`esse endereço já tem o nº ${turn.number}`])
  if (turn.kind === "maybe") {
    const missing = [`parece igual ao nº ${turn.number}`]
    return hold([holdNotice(contact.who, missing), ...warnings.map((w) => WARNINGS[w])].join(" "), missing)
  }
  if (turn.kind === "busy" || !direct) return hold(reviewNotice(contact.who, decision.order, catalog, warnings), [])

  const ref = sourceRef(row.imageHash)
  let order: { id: number; number: number }
  let created: QueueOrder | null = null
  try {
    const customer = contact.phone ? await findCustomer(contact.phone) : null
    created = await createOrder(snapInput(draft, contact, customer), { source: "SHORTCUT", sourceRef: ref, now, twin: { sources: OTHER_WAYS, names } })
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
    await closeHeld(contact.key, row.id, own, joinedId)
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
  | { kind: "same" | "other" | "place" | "maybe"; number: number; orderId: number }

/** Quem é não conta: com outro nome no topo, só os itens e o endereço dizem se é o mesmo pedido. */
const NOBODY = { phone: null, names: [] }

/**
 * Este contato já tem pedido hoje, vindo de um print ou de outro caminho? E este pedido, já entrou há
 * pouco por outro print? O nome não basta: a mesma conversa já teve o topo lido de dois jeitos em
 * prints seguidos, e saíram dois cupons. Uma trava só para o atalho todo, para dois prints juntos não
 * passarem os dois: quem chega primeiro e vai criar o pedido (`mark`) fica LAUNCHING.
 */
async function takeTurn(row: Row, contact: Contact, names: (string | null)[], order: ChatOrder, kept: Record<string, unknown>, now: Date, mark: boolean): Promise<Turn> {
  for (let attempt = 0; attempt < WAIT_TRIES; attempt++) {
    const turn = await prisma.$transaction(async (tx): Promise<Turn | null> => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('atalho'))`
      const today = businessDay(now)
      const since = new Date(now.getTime() - (contact.key ? 24 * 60 * 60_000 : ANONYMOUS_MS))
      const others = await tx.shortcutRead.findMany({
        where: { id: { not: row.id }, contactKey: contact.key, status: { in: ["LAUNCHING", "LAUNCHED"] }, createdAt: { gte: since } },
        include: { order: { select: { id: true, number: true, stage: true, businessDay: true } } },
        orderBy: { id: "desc" },
      })

      // Com outro nome no topo e ainda sem número: espera, para comparar com o pedido que vai entrar.
      const entering = await tx.shortcutRead.findMany({
        where: { id: { not: row.id }, status: "LAUNCHING", createdAt: { gte: new Date(now.getTime() - STALE_MS) } },
        select: { contactKey: true, draft: true, imageHash: true },
      })
      for (const other of entering) {
        const sent = (other.draft as Draft | null)?.order
        if (other.contactKey === contact.key || !sent || !likeness({ ...order, ...NOBODY }, { ...sent, ...NOBODY })) continue
        if (!(await tx.order.findUnique({ where: { sourceRef: sourceRef(other.imageHash) }, select: { id: true } }))) return null
      }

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
      const near = await findTwin(tx, { ...order, ...NOBODY }, { sources: ["SHORTCUT"], since: new Date(now.getTime() - OTHER_NAME_MS), now, exceptRef: sourceRef(row.imageHash) })
      if (near?.kind === "same") return { kind: "same", number: near.number, orderId: near.id }
      // Sem contato, não dá para saber se é a mesma pessoa: pedido diferente é de outra.
      if (contact.key && active.length > 0) return { kind: "other", number: active[0].number, orderId: active[0].orderId }
      if (twin) return { kind: twin.kind, number: twin.number, orderId: twin.id }
      if (near) return { kind: near.kind === "other" ? "place" : near.kind, number: near.number, orderId: near.id }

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
