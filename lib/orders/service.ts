import { Prisma } from "@prisma/client"
import prisma, { TX_OPTIONS } from "@/lib/prisma"
import { businessDay } from "@/lib/domain/businessDay"
import { describeChanges, sameAddress, type OrderSnapshot } from "@/lib/domain/changes"
import { priceOrder } from "@/lib/domain/pricing"
import { extrasFor } from "@/lib/domain/extras"
import {
  ACTIVE_STAGES,
  ItemsLockedError,
  applyAction,
  isComplete,
  resolveStageAfterEdit,
  type Stage,
  type StageAction,
} from "@/lib/domain/stage"
import { formatBRL, paymentLabel } from "@/lib/domain/format"
import { normalizePhoneBR } from "@/lib/domain/whatsapp"
import { syncPrintJobs, type OrderPrintState, type PrintEvent } from "@/lib/printing/jobs"
import { isAltered, orderInclude, toQueueOrder, type OrderRow } from "./queue"
import { snapshotOfRow } from "./snapshot"
import {
  ChangeNotSeenError,
  NotFoundError,
  ValidationError,
  type OrderAction,
  type OrderInput,
  type OrderSource,
  type QueueOrder,
} from "./types"
import { findTwin } from "./twin"

type Tx = Prisma.TransactionClient
type Opts = { now?: Date }

const STAGE_ACTIONS: StageAction[] = [
  "ready", "unready", "dispatch", "undispatch", "deliver", "cancel", "unpickup", "undeliver",
]
const MAX_NUMBER_RETRIES = 3

type ResolvedItem = {
  productId: number
  quantity: number
  unitPrice: number
  name: string
  extras: { id: number; name: string; price: number }[]
  removals: string[]
}

async function resolveItems(tx: Tx, input: OrderInput): Promise<ResolvedItem[]> {
  const productIds = Array.from(new Set(input.items.map((i) => i.productId)))
  const [products, extras] = await Promise.all([
    tx.product.findMany({ where: { id: { in: productIds } }, include: { category: true } }),
    // Todos (a lista é pequena): para saber quais valem para cada produto.
    tx.extra.findMany({ include: { category: true } }),
  ])
  return input.items.map((item) => {
    const product = products.find((p) => p.id === item.productId)
    if (!product) throw new ValidationError(`Produto ${item.productId} não existe`)
    const allowed = extrasFor(
      { categorySlug: product.category.slug, allowExtras: product.category.allowExtras },
      extras.map((e) => ({ id: e.id, categorySlug: e.category.slug }))
    )
    if (item.extraIds.some((id) => extras.some((e) => e.id === id) && !allowed.some((a) => a.id === id))) {
      throw new ValidationError(`${product.name} não aceita esse acréscimo`)
    }
    const removals = item.removals ?? []
    if (removals.length > 0 && !product.category.allowExtras) {
      throw new ValidationError(`${product.name} não aceita tirar ingrediente`)
    }
    return {
      productId: product.id,
      quantity: item.quantity,
      unitPrice: product.price,
      name: product.name,
      removals,
      extras: item.extraIds.map((id) => {
        const extra = extras.find((e) => e.id === id)
        if (!extra) throw new ValidationError(`Acréscimo ${id} não existe`)
        return { id: extra.id, name: extra.name, price: extra.price }
      }),
    }
  })
}

function priceItems(items: ResolvedItem[], pickup: boolean, chargeDelivery: boolean | undefined) {
  return priceOrder(
    items.map((i) => ({
      unitPrice: i.unitPrice,
      extrasPrice: i.extras.reduce((s, e) => s + e.price, 0),
      quantity: i.quantity,
    })),
    pickup,
    chargeDelivery
  )
}

function itemCreates(items: ResolvedItem[]) {
  return items.map((i) => ({
    productId: i.productId,
    quantity: i.quantity,
    price: i.unitPrice,
    removals: i.removals,
    extras: { create: i.extras.map((e) => ({ extraId: e.id, price: e.price })) },
  }))
}

function snapshotOfResolved(items: ResolvedItem[], address: string | null, note: string | null): OrderSnapshot {
  return {
    lines: items.map((i) => ({ name: i.name, quantity: i.quantity, extras: i.extras.map((e) => e.name), removals: i.removals })),
    address,
    note,
  }
}

/** A segunda forma tem que deixar algo para a primeira. Sem itens ainda não há total. */
function splitData(input: OrderInput, total: number) {
  if (input.split && input.items.length > 0 && input.split.amount >= total) {
    throw new ValidationError(`A parte em ${paymentLabel(input.split.method)} precisa ser menor que o total (${formatBRL(total)})`)
  }
  return { splitMethod: input.split?.method ?? null, splitAmount: input.split?.amount ?? null }
}

const needsCheck = (i: OrderInput) =>
  !i.pickup && i.address != null && (i.lat == null || !i.addressInCity)

const printState = (o: { id: number; stage: string; printedAt: Date | null; businessDay: string }): OrderPrintState => ({
  id: o.id,
  stage: o.stage as Stage,
  printedAt: o.printedAt,
  businessDay: o.businessDay,
})

function printEventOf(action: OrderAction): PrintEvent | null {
  if (action === "reprint") return { manual: "print" }
  if (action === "printed") return { manual: "confirm" }
  return (STAGE_ACTIONS as string[]).includes(action) ? {} : null
}

function isUniqueViolation(e: unknown) {
  return e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002"
}

// Dentro de uma transação que vai gravar, trava a linha do pedido até o fim dela: duas edições ao
// mesmo tempo (ou uma edição e um "Pronto") esperam uma pela outra em vez de se atropelarem.
async function loadRow(tx: Tx, id: number, { lock = true }: { lock?: boolean } = {}): Promise<OrderRow> {
  if (lock) await tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${id} FOR UPDATE`
  const row = await tx.order.findUnique({ where: { id }, include: orderInclude })
  if (!row) throw new NotFoundError(`Pedido ${id} não existe`)
  return row
}

/**
 * Com `sourceRef`, repetir devolve o pedido que já entrou em vez de criar outro. Com `twin`, o mesmo
 * pedido vindo de outro caminho também: quem chama vê pelo `source` do que voltou.
 */
export async function createOrder(
  input: OrderInput,
  opts: { source: OrderSource; sourceRef?: string; now?: Date; twin?: { sources: OrderSource[]; since?: Date; names?: (string | null)[] } }
): Promise<QueueOrder> {
  const now = opts.now ?? new Date()
  const day = businessDay(now)
  for (let attempt = 0; ; attempt++) {
    try {
      return await prisma.$transaction(async (tx) => {
        const items = await resolveItems(tx, input)
        const prices = priceItems(items, input.pickup, input.chargeDelivery)
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${day}))`
        if (opts.sourceRef) {
          const same = await tx.order.findUnique({ where: { sourceRef: opts.sourceRef }, select: { id: true } })
          if (same) return toQueueOrder(await loadRow(tx, same.id, { lock: false }))
        }
        if (opts.twin) {
          const who = { phone: input.customerPhone, names: [input.customerName, ...(opts.twin.names ?? [])] }
          const twin = await findTwin(tx, { ...input, ...who }, { ...opts.twin, now })
          if (twin?.kind === "same") return toQueueOrder(await loadRow(tx, twin.id, { lock: false }))
        }
        const max = await tx.order.aggregate({ where: { businessDay: day }, _max: { number: true } })
        const stage: Stage = isComplete({ itemCount: items.length, pickup: input.pickup, address: input.address })
          ? "QUEUED"
          : "DRAFT"
        const created = await tx.order.create({
          data: {
            createdAt: now,
            businessDay: day,
            number: (max._max.number ?? 0) + 1,
            stage,
            source: opts.source,
            sourceRef: opts.sourceRef ?? null,
            customerName: input.customerName,
            customerPhone: input.customerPhone,
            pickup: input.pickup,
            address: input.address,
            neighborhood: input.neighborhood,
            lat: input.lat,
            lng: input.lng,
            addressNeedsCheck: needsCheck(input),
            note: input.note,
            paymentMethod: input.paymentMethod,
            changeFor: input.changeFor,
            ...splitData(input, prices.total),
            paid: input.paid,
            ...prices,
            items: { create: itemCreates(items) },
          },
        })
        await syncPrintJobs(tx, null, printState(created), {}, now)
        return toQueueOrder(await loadRow(tx, created.id, { lock: false }))
      }, TX_OPTIONS)
    } catch (e) {
      if (isUniqueViolation(e) && attempt < MAX_NUMBER_RETRIES) continue
      throw e
    }
  }
}

export async function updateOrder(id: number, input: OrderInput, opts: Opts = {}): Promise<QueueOrder> {
  const now = opts.now ?? new Date()
  return prisma.$transaction(async (tx) => {
    const before = await loadRow(tx, id)
    const items = await resolveItems(tx, input)
    const prices = priceItems(items, input.pickup, input.chargeDelivery)
    const diff = describeChanges(snapshotOfRow(before), snapshotOfResolved(items, input.address, input.note))
    const prev = before.stage as Stage

    if (prev === "OUT" && (!sameAddress(before.address, input.address) || before.pickup !== input.pickup)) {
      throw new ItemsLockedError("Endereço não pode mudar depois que o pedido saiu")
    }
    const stage = resolveStageAfterEdit(prev, {
      complete: isComplete({ itemCount: items.length, pickup: input.pickup, address: input.address }),
      itemsChanged: diff.itemsChanged,
    })

    const tracked = prev !== "DRAFT"
    // Mudança que a cozinha precisa ver (itens ou observação) depois de o pedido entrar na fila:
    // fica ALTERADO. Só itens mudam a etapa; endereço e pagamento não acendem nada.
    const noteChanged = (before.note ?? "") !== (input.note ?? "")
    const kitchenChanged = tracked && prev !== "OUT" && (diff.itemsChanged || noteChanged)
    if (tracked && diff.summary !== "") {
      await tx.orderChange.create({ data: { orderId: id, createdAt: now, summary: diff.summary } })
    }
    await tx.orderItem.deleteMany({ where: { orderId: id } })
    const updated = await tx.order.update({
      where: { id },
      data: {
        stage,
        // Pedido que saiu: só pagamento, troco, "Pago" e observação mudam; o resto fica como está.
        ...(prev === "OUT"
          ? {}
          : {
              customerName: input.customerName,
              customerPhone: input.customerPhone,
              pickup: input.pickup,
              address: input.address,
              neighborhood: input.neighborhood,
              lat: input.lat,
              lng: input.lng,
              addressNeedsCheck: needsCheck(input),
            }),
        note: input.note,
        paymentMethod: input.paymentMethod,
        changeFor: input.changeFor,
        ...splitData(input, prev === "OUT" ? before.total : prices.total),
        paid: input.paid,
        ...(prev === "OUT" ? {} : prices),
        ...(kitchenChanged ? { itemsChangedAt: now } : {}),
        ...(diff.reprint && before.printedAt !== null ? { printedAt: null } : {}),
        items: { create: itemCreates(items) },
      },
    })
    await syncPrintJobs(tx, printState(before), printState(updated), { reprint: diff.reprint }, now)
    return toQueueOrder(await loadRow(tx, id, { lock: false }))
  }, TX_OPTIONS)
}

export async function applyOrderAction(id: number, action: OrderAction, opts: Opts = {}): Promise<QueueOrder> {
  const now = opts.now ?? new Date()
  return prisma.$transaction(async (tx) => {
    const row = await loadRow(tx, id)
    const data: Prisma.OrderUpdateInput = {}
    if ((STAGE_ACTIONS as string[]).includes(action)) {
      const stageAction = action as StageAction
      const next = applyAction(row.stage as Stage, stageAction, row.pickup)
      if (stageAction === "ready") {
        if (isAltered(row)) throw new ChangeNotSeenError("Toque em 'Vi a mudança' antes de marcar como pronto")
        data.readyAt = now
      }
      if (stageAction === "dispatch") {
        if (next === "OUT") data.outAt = now
        else data.doneAt = now
      }
      if (stageAction === "deliver" || stageAction === "cancel") data.doneAt = now
      if (stageAction === "unpickup" || stageAction === "undeliver") data.doneAt = null
      data.stage = next
    } else {
      switch (action) {
        case "pin":
          data.pinnedAt = row.pinnedAt ? null : now
          break
        case "ackChange":
          data.changeSeenAt = now
          break
        case "printed":
          data.printedAt = now
          break
        case "reprint":
          data.printedAt = null
          break
        case "togglePaid":
          data.paid = !row.paid
          break
      }
    }
    const updated = await tx.order.update({ where: { id }, data })
    const event = printEventOf(action)
    if (event) await syncPrintJobs(tx, printState(row), printState(updated), event, now)
    return toQueueOrder(await loadRow(tx, id, { lock: false }))
  }, TX_OPTIONS)
}

export async function dispatchOrders(ids: number[], opts: Opts = {}): Promise<QueueOrder[]> {
  const now = opts.now ?? new Date()
  return prisma.$transaction(async (tx) => {
    const out: QueueOrder[] = []
    // Trava as linhas sempre na mesma ordem: duas saídas com pedidos em comum não se travam.
    for (const id of [...ids].sort((a, b) => a - b)) {
      const row = await loadRow(tx, id)
      const next = applyAction(row.stage as Stage, "dispatch", row.pickup)
      const updated = await tx.order.update({
        where: { id },
        data: { stage: next, ...(next === "OUT" ? { outAt: now } : { doneAt: now }) },
      })
      await syncPrintJobs(tx, printState(row), printState(updated), {}, now)
      out.push(toQueueOrder(await loadRow(tx, id, { lock: false })))
    }
    return out
  }, TX_OPTIONS)
}

/** Só os pedidos do dia de trabalho. Na correria ninguém marca "Entregue": os de antes ficam no Histórico. */
export async function listQueue(now = new Date()): Promise<QueueOrder[]> {
  const rows = await prisma.order.findMany({
    where: { stage: { in: ACTIVE_STAGES }, businessDay: businessDay(now) },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    include: orderInclude,
  })
  return rows.map(toQueueOrder)
}

export async function findCustomer(phone: string) {
  const normalized = normalizePhoneBR(phone)
  if (!normalized) return null
  const last = await prisma.order.findFirst({
    where: { customerPhone: normalized, address: { not: null } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  })
  return last && knownCustomer(last)
}

type LastOrder = Prisma.OrderGetPayload<object>

/** O endereço do último pedido, como a tela de lançar sugere. */
export function knownCustomer(last: LastOrder) {
  if (last.address === null) return null
  return {
    name: last.customerName,
    address: last.address,
    neighborhood: last.neighborhood,
    lat: last.lat,
    lng: last.lng,
    // Endereço que ficou para confirmar (sem ponto ou fora da cidade) continua para confirmar.
    inCity: !last.addressNeedsCheck,
  }
}

export async function getStoreOpen(): Promise<boolean> {
  const row = await prisma.storeSetting.findUnique({ where: { id: 1 } })
  return row?.isOpen ?? false
}

export async function setStoreOpen(open: boolean): Promise<void> {
  await prisma.storeSetting.upsert({ where: { id: 1 }, update: { isOpen: open }, create: { id: 1, isOpen: open } })
}

export async function getOrder(id: number): Promise<QueueOrder> {
  return toQueueOrder(await loadRow(prisma, id, { lock: false }))
}

/**
 * Apaga um pedido de vez (pedido de teste ou lançado errado). O banco leva junto itens,
 * acréscimos, mudanças e cupons da fila de impressão (ON DELETE CASCADE). Não imprime nada.
 */
export async function deleteOrder(id: number): Promise<{ id: number; number: number }> {
  return prisma.$transaction(async (tx) => {
    const row = await tx.order.findUnique({ where: { id }, select: { id: true, number: true } })
    if (!row) throw new NotFoundError(`Pedido ${id} não existe`)
    await tx.order.delete({ where: { id } })
    return row
  }, TX_OPTIONS)
}
