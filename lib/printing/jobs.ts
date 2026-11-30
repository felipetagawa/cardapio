import type { Prisma, PrintJob, PrintJobKind, PrintJobStatus } from "@prisma/client"
import { describeChanges, type OrderSnapshot } from "@/lib/domain/changes"
import type { Stage } from "@/lib/domain/stage"
import { orderInclude } from "@/lib/orders/queue"
import { snapshotOfRow } from "@/lib/orders/snapshot"

type Tx = Prisma.TransactionClient

export type OrderPrintState = { id: number; stage: Stage; printedAt: Date | null; businessDay: string }
export type PrintEvent = { reprint?: boolean; manual?: "print" | "confirm" }

/** Já existe papel impresso deste pedido (o papel de cancelado não conta). */
export async function hasPaper(tx: Tx, orderId: number): Promise<boolean> {
  return (await tx.printJob.count({ where: { orderId, status: "PRINTED", kind: { not: "CANCELED" } } })) > 0
}

export async function stationConfigured(tx: Tx): Promise<boolean> {
  return (await tx.printStation.count()) > 0
}

/** O trabalho aberto (esperando, imprimindo, conferir ou falhou) do pedido; no máximo um, pelo banco. */
export function openJob(tx: Tx, orderId: number): Promise<PrintJob | null> {
  return tx.printJob.findUnique({ where: { openOrderId: orderId } })
}

const closed = (status: "PRINTED" | "DISCARDED", now: Date) => ({ status, openOrderId: null, doneAt: now })

/**
 * Fecha o trabalho. Com `expected`, só fecha se ele ainda estiver nessa etapa (a estação pode tê-lo
 * pegado entre a leitura e a escrita). Devolve se fechou.
 */
export async function closeJob(
  tx: Tx,
  jobId: number,
  status: "PRINTED" | "DISCARDED",
  now: Date,
  reason?: string,
  expected?: PrintJobStatus
): Promise<boolean> {
  const { count } = await tx.printJob.updateMany({
    where: { id: jobId, ...(expected ? { status: expected } : {}) },
    data: { ...closed(status, now), ...(reason !== undefined ? { reason } : {}) },
  })
  return count > 0
}

export function createJob(
  tx: Tx,
  args: { orderId: number | null; businessDay: string; kind: PrintJobKind; manual: boolean; now: Date }
): Promise<PrintJob> {
  const { orderId, businessDay, kind, manual, now } = args
  return tx.printJob.create({
    data: { orderId, openOrderId: orderId, businessDay, kind, manual, createdAt: now, notBefore: now },
  })
}

// Toda escrita abaixo só vale se o trabalho ainda está na etapa lida; se a estação mexeu nele
// nesse meio-tempo (por exemplo, pegou para imprimir), a escrita não acontece.

// Volta para a fila do zero: sem tentativas, sem estação e sem o motivo antigo.
async function requeue(tx: Tx, job: PrintJob, now: Date, data: Prisma.PrintJobUpdateManyMutationInput) {
  await tx.printJob.updateMany({
    where: { id: job.id, status: job.status },
    data: {
      status: "PENDING", attempts: 0, notBefore: now, reason: null,
      stationId: null, claimedAt: null, leaseUntil: null, ...data,
    },
  })
}

// Descarta o trabalho aberto quando `when` aceita; o que está imprimindo nunca é mexido.
// Devolve o que continua aberto.
async function discardOpen(
  tx: Tx,
  open: PrintJob | null,
  now: Date,
  reason: string,
  when: (job: PrintJob) => boolean = () => true
): Promise<PrintJob | null> {
  if (!open || open.status === "PRINTING" || !when(open)) return open
  if (await closeJob(tx, open.id, "DISCARDED", now, reason, open.status)) return null
  return open.orderId === null ? null : openJob(tx, open.orderId)
}

async function currentSnapshot(tx: Tx, orderId: number): Promise<OrderSnapshot> {
  return snapshotOfRow(await tx.order.findUniqueOrThrow({ where: { id: orderId }, include: orderInclude }))
}

async function autoPrintOn(tx: Tx): Promise<boolean> {
  return (await tx.storeSetting.findUnique({ where: { id: 1 } }))?.autoPrint ?? true
}

// "Já saiu" e "Imprimir" no cartão. Nenhum dos dois muda a etapa do pedido.
async function applyManual(tx: Tx, order: OrderPrintState, manual: "print" | "confirm", now: Date) {
  const open = await openJob(tx, order.id)
  if (manual === "confirm") {
    if (open && open.status !== "PRINTING") {
      await tx.printJob.updateMany({
        where: { id: open.id, status: open.status },
        data: { ...closed("PRINTED", now), snapshot: await currentSnapshot(tx, order.id) },
      })
    } else if (!open) {
      // Sem trabalho aberto: o papel na mão é a versão atual, mesmo com trabalhos antigos.
      await tx.printJob.create({
        data: {
          orderId: order.id, businessDay: order.businessDay, kind: "NEW", manual: true,
          createdAt: now, notBefore: now, ...closed("PRINTED", now), snapshot: await currentSnapshot(tx, order.id),
        },
      })
    }
    return
  }
  if (open?.status === "CHECK" || open?.status === "FAILED") {
    await requeue(tx, open, now, { manual: true })
  } else if (!open) {
    const kind = (await hasPaper(tx, order.id)) ? "COPY" : "NEW"
    await createJob(tx, { orderId: order.id, businessDay: order.businessDay, kind, manual: true, now })
  }
}

/**
 * Decide o que imprimir depois que o pedido foi gravado (na mesma transação).
 * As regras seguem a ordem do plano e cada uma enxerga o que as anteriores fizeram.
 */
export async function syncPrintJobs(
  tx: Tx,
  before: OrderPrintState | null,
  after: OrderPrintState,
  event: PrintEvent,
  now: Date
): Promise<void> {
  if (event.manual) return applyManual(tx, after, event.manual, now)

  const orderId = after.id
  const auto = (kind: PrintJobKind) =>
    createJob(tx, { orderId, businessDay: after.businessDay, kind, manual: false, now })
  let open = await openJob(tx, orderId)

  if (before && before.stage !== after.stage) {
    const stage = after.stage
    if (stage === "DRAFT" || stage === "DELIVERED" || stage === "PICKED_UP") {
      open = await discardOpen(tx, open, now, "pedido encerrado")
    }
    if (stage === "CANCELED") {
      open = await discardOpen(tx, open, now, "pedido cancelado")
      // Depois do descarte, só sobra aberto o que está imprimindo; esse se resolve na confirmação.
      if (
        (before.stage === "QUEUED" || before.stage === "READY") &&
        !open &&
        (await hasPaper(tx, orderId)) &&
        (await stationConfigured(tx))
      ) {
        open = await auto("CANCELED")
      }
    }
    if (stage === "READY" || stage === "OUT") {
      open = await discardOpen(tx, open, now, "pedido já pronto", (job) => !job.manual)
    }
  }

  const enteredQueue = after.stage === "QUEUED" && (before === null || before.stage === "DRAFT")
  if (enteredQueue && !open && (await autoPrintOn(tx)) && (await stationConfigured(tx))) {
    open = await auto("NEW")
  }

  if (
    event.reprint &&
    after.stage === "QUEUED" &&
    open?.status !== "PRINTING" &&
    (await hasPaper(tx, orderId)) &&
    (await stationConfigured(tx))
  ) {
    if (!open) await auto("CHANGED")
    else if (open.status === "PENDING") {
      // O que está esperando imprime a versão atual; a 2ª via passa a ser Alterado.
      if (open.kind === "COPY") {
        await tx.printJob.updateMany({ where: { id: open.id, status: "PENDING" }, data: { kind: "CHANGED" } })
      }
    } else await requeue(tx, open, now, { kind: "CHANGED" })
  }
}

/**
 * Logo depois de a estação confirmar o papel: compara o que foi impresso com o pedido atual
 * e cria Cancelado ou Alterado, se faltar. Nunca cria nada com outro trabalho aberto.
 * Devolve o tipo do trabalho criado, ou null.
 */
export async function followUpAfterPrint(tx: Tx, job: PrintJob, now: Date): Promise<"CHANGED" | "CANCELED" | null> {
  if (job.orderId === null || (await openJob(tx, job.orderId))) return null
  const orderId = job.orderId
  const row = await tx.order.findUnique({ where: { id: orderId }, include: orderInclude })
  if (!row) return null
  const auto = async (kind: "CHANGED" | "CANCELED") => {
    await createJob(tx, { orderId, businessDay: row.businessDay, kind, manual: false, now })
    return kind
  }

  if (row.stage === "CANCELED") {
    const hasCanceled = (await tx.printJob.count({ where: { orderId, kind: "CANCELED" } })) > 0
    return job.kind !== "CANCELED" && !hasCanceled ? auto("CANCELED") : null
  }
  if (
    row.stage === "QUEUED" &&
    job.snapshot !== null &&
    describeChanges(job.snapshot as OrderSnapshot, snapshotOfRow(row)).reprint
  ) {
    return auto("CHANGED")
  }
  return null
}
