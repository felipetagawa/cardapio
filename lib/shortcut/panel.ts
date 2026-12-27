import { findCustomer, createOrder, getOrder, knownCustomer } from "@/lib/orders/service"
import { NotFoundError, ValidationError, type OrderInput, type QueueOrder } from "@/lib/orders/types"
import { sameAddress } from "@/lib/domain/changes"
import prisma from "@/lib/prisma"
import { settleConversations } from "@/lib/whatsapp/settle"
import { businessDay } from "@/lib/domain/businessDay"
import { snapInput, type SnapDraft } from "./decide"
import { WARNINGS } from "./notice"
import { contactKey } from "./read"
import { OTHER_WAYS } from "./settle"

// A faixa da Fila: os prints que não viraram pedido, e os botões dela. A notificação do
// iPhone some, então o que não aparecer aqui nem na Fila é pedido perdido.

const LIST_HOURS = 12
const KEEP_DAYS = 7
/** Parado há mais que isto sendo lido ou lançado: a função morreu, o print não foi lido. */
const STALE_MS = 60_000

/** `note`: um recado, sem nada para abrir ("não achei pedido", "esse já entrou, é o nº 12"). */
export type HeldPrint = { id: number; who: string | null; missing: string[]; warnings: string[]; note: string | null; failed: boolean; at: string }

const sourceRef = (imageHash: string) => `print:${imageHash}`
const warningTexts = (draft: SnapDraft | null) => (draft?.warnings ?? []).map((w) => WARNINGS[w])
const GONE = "Esse print já saiu da faixa. Confira na Fila."

export async function listHeld(now: Date): Promise<HeldPrint[]> {
  const rows = await prisma.shortcutRead.findMany({
    where: {
      createdAt: { gte: new Date(now.getTime() - LIST_HOURS * 60 * 60_000) },
      OR: [{ status: { in: ["HELD", "FAILED"] } }, { note: { not: null } }, { status: { in: ["READING", "LAUNCHING"] }, createdAt: { lt: new Date(now.getTime() - STALE_MS) } }],
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: { id: true, status: true, imageHash: true, contactTitle: true, missing: true, draft: true, note: true, createdAt: true },
  })
  // LAUNCHING parado cujo pedido entrou: não há nada para fazer.
  const launching = rows.filter((r) => r.status === "LAUNCHING").map((r) => sourceRef(r.imageHash))
  const entered = new Set(
    launching.length === 0
      ? []
      : (await prisma.order.findMany({ where: { sourceRef: { in: launching } }, select: { sourceRef: true } })).map((o) => o.sourceRef)
  )
  return rows
    .filter((r) => !entered.has(sourceRef(r.imageHash)) && businessDay(r.createdAt) === businessDay(now))
    .map((r) => {
      const held = r.status === "HELD"
      const read = held || r.note !== null
      return {
        id: r.id,
        who: read ? r.contactTitle : null,
        missing: held ? r.missing : [],
        warnings: read ? warningTexts(r.draft as SnapDraft | null) : [],
        note: r.note,
        failed: !read,
        at: r.createdAt.toISOString(),
      }
    })
}

export type LastAddress = NonNullable<ReturnType<typeof knownCustomer>> & { at: string }

const MAX_ADDRESSES = 3
/** Pedidos olhados para trás: bastam para achar os endereços em uso, mesmo de quem pede toda semana. */
const ORDERS_BACK = 60

/**
 * Os endereços dos últimos pedidos de um contato salvo com nome, do mais novo para o mais antigo. O nome
 * não diz quem é: duas Marias aparecem as duas, e quem escolhe é a pessoa. (Contato que é um número já é
 * procurado pelo telefone na própria tela.)
 */
async function lastAddressesOf(title: string | null): Promise<LastAddress[]> {
  const key = contactKey(title)
  if (!key?.startsWith("nome:")) return []
  const orders = await prisma.order.findMany({
    where: {
      address: { not: null },
      stage: { not: "CANCELED" },
      OR: [{ customerName: { equals: title!, mode: "insensitive" } }, { shortcutReads: { some: { contactKey: key } } }],
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: ORDERS_BACK,
  })
  const found: LastAddress[] = []
  for (const order of orders) {
    const known = knownCustomer(order)
    if (!known || found.some((f) => sameAddress(f.address, known.address))) continue
    found.push({ ...known, at: order.createdAt.toISOString() })
    if (found.length === MAX_ADDRESSES) break
  }
  return found
}

/** O que foi lido, para abrir na tela de lançar e completar. */
export async function getHeldInput(
  id: number
): Promise<{ input: OrderInput | null; who: string | null; missing: string[]; warnings: string[]; lastAddresses: LastAddress[] }> {
  const row = await prisma.shortcutRead.findUnique({ where: { id } })
  if (!row) throw new NotFoundError("Esse print não existe mais")
  const draft = row.status === "HELD" ? (row.draft as SnapDraft | null) : null
  if (!draft) return { input: null, who: null, missing: [], warnings: [], lastAddresses: [] }
  const key = contactKey(row.contactTitle)
  const phone = key?.startsWith("tel:") ? key.slice(4) : null
  const contact = { phone, name: phone ? null : row.contactTitle }
  return {
    // O botão da taxa abre como na conta do aviso: a regra do site.
    input: { ...snapInput(draft, contact, phone ? await findCustomer(phone) : null), chargeDelivery: draft.order.deliveryFee > 0 },
    who: row.contactTitle,
    missing: row.missing,
    warnings: warningTexts(draft),
    lastAddresses: !draft.order.pickup && draft.order.address === null ? await lastAddressesOf(row.contactTitle) : [],
  }
}

/** Salvar a tela aberta pela faixa. Salvar duas vezes devolve o mesmo pedido. */
export async function launchHeld(id: number, order: OrderInput, now: Date): Promise<QueueOrder> {
  const row = await prisma.shortcutRead.findUnique({ where: { id } })
  if (!row) throw new NotFoundError("Esse print não existe mais")
  const ref = sourceRef(row.imageHash)
  const same = await prisma.order.findUnique({ where: { sourceRef: ref }, select: { id: true } })
  if (same) return getOrder(same.id)
  // Outro print do contato entrou no lugar deste, ou foi descartado: criar daria pedido em dobro.
  if (row.status !== "HELD") throw new ValidationError(GONE)
  const created = await createOrder(order, { source: "SHORTCUT", sourceRef: ref, now, twin: { sources: OTHER_WAYS, names: [row.contactTitle] } })
  // Quem está na tela decide: devolver o outro pedido calado poderia perder um segundo de verdade.
  if (created.source !== "SHORTCUT") {
    throw new ValidationError(`Igual ao nº ${created.number}, que já entrou hoje. Descarte o print ou, se for outro pedido, lance pelo botão de pedido novo.`)
  }
  await prisma.shortcutRead.update({ where: { id }, data: { status: "LAUNCHED", orderId: created.id } })
  await settleConversations(created, now)
  return created
}

export async function discardHeld(id: number): Promise<void> {
  // Só o recado sai: o print de um pedido lançado continua LAUNCHED, para o mesmo pedido não repetir.
  await prisma.shortcutRead.updateMany({ where: { id, note: { not: null } }, data: { note: null } })
  await prisma.shortcutRead.updateMany({ where: { id, status: { in: ["HELD", "FAILED", "READING", "LAUNCHING"] } }, data: { status: "CLOSED" } })
}

/** O texto lido do cliente não fica para sempre. Os pedidos continuam. */
export async function purgeOldReads(now: Date): Promise<void> {
  await prisma.shortcutRead.deleteMany({ where: { createdAt: { lt: new Date(now.getTime() - KEEP_DAYS * 24 * 60 * 60_000) } } })
}
