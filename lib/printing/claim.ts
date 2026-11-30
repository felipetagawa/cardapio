import { Prisma, type PrintJobKind } from "@prisma/client"
import { describeChanges, type OrderSnapshot } from "@/lib/domain/changes"
import { orderInclude, toQueueOrder, type OrderRow } from "@/lib/orders/queue"
import { snapshotOfRow } from "@/lib/orders/snapshot"
import { STATION_LEASE_MS } from "./constants"
import { renderEscPos, toBase64, type ReceiptLine } from "./escpos"
import { closeJob } from "./jobs"
import { buildReceipt, buildTestReceipt } from "./receipt"

type Tx = Prisma.TransactionClient

// O Prisma manda um Date como timestamptz no SQL cru, e as colunas DateTime são timestamp guardado
// em UTC. Sem a conversão explícita, o fuso da sessão do banco (o local é America/Sao_Paulo)
// deslocaria prazo e "notBefore" em 3 horas.
const utc = (d: Date) => Prisma.sql`(${d}::timestamptz AT TIME ZONE 'UTC')`

/**
 * Pega o próximo trabalho esperando (o teste primeiro, depois o mais antigo) numa única instrução:
 * duas consultas ao mesmo tempo nunca pegam o mesmo. Monta os bytes na hora, a partir do pedido
 * atual, e guarda no trabalho o que foi para o papel.
 */
export async function claimJob(tx: Tx, stationId: string, now: Date): Promise<{ id: number; bytes: string } | null> {
  const lease = new Date(now.getTime() + STATION_LEASE_MS)
  const rows = await tx.$queryRaw<{ id: number }[]>`
    UPDATE "PrintJob"
    SET status = 'PRINTING', "stationId" = ${stationId}, "claimedAt" = ${utc(now)},
        "leaseUntil" = ${utc(lease)}, "updatedAt" = ${utc(now)}
    WHERE id = (
      SELECT id FROM "PrintJob"
      WHERE status = 'PENDING' AND "notBefore" <= ${utc(now)}
      ORDER BY (kind = 'TEST') DESC, id ASC
      LIMIT 1
      FOR UPDATE SKIP LOCKED
    )
    RETURNING id`
  if (rows.length === 0) return null

  const job = await tx.printJob.findUniqueOrThrow({ where: { id: rows[0].id } })
  if (job.kind === "TEST") return build(tx, job.id, () => buildTestReceipt(now))
  const row = job.orderId === null ? null : await tx.order.findUnique({ where: { id: job.orderId }, include: orderInclude })
  if (!row) {
    // O pedido não existe mais: o cupom não faz falta.
    await closeJob(tx, job.id, "DISCARDED", now, "pedido não encontrado", "PRINTING")
    return null
  }
  const kind = job.kind
  return build(tx, job.id, async () => {
    const lines = await orderReceipt(tx, kind, row)
    await tx.printJob.update({ where: { id: job.id }, data: { snapshot: snapshotOfRow(row) } })
    return lines
  })
}

// Um cupom que não dá para montar não pode travar a fila: o trabalho vira "falhou", que aparece no
// cartão com o botão "Tentar de novo".
async function build(
  tx: Tx,
  jobId: number,
  lines: () => ReceiptLine[] | Promise<ReceiptLine[]>
): Promise<{ id: number; bytes: string } | null> {
  try {
    return { id: jobId, bytes: toBase64(renderEscPos(await lines())) }
  } catch (e) {
    console.error(e)
    await tx.printJob.updateMany({
      where: { id: jobId, status: "PRINTING" },
      data: { status: "FAILED", reason: "não deu para montar o cupom" },
    })
    return null
  }
}

async function orderReceipt(tx: Tx, kind: Exclude<PrintJobKind, "TEST">, row: OrderRow): Promise<ReceiptLine[]> {
  const order = toQueueOrder(row)
  if (kind !== "CHANGED") return buildReceipt(order, kind)
  // O resumo compara com o último papel impresso deste pedido.
  const last = await tx.printJob.findFirst({ where: { orderId: row.id, status: "PRINTED" }, orderBy: { id: "desc" } })
  const changeSummary = last?.snapshot
    ? describeChanges(last.snapshot as OrderSnapshot, snapshotOfRow(row)).summary
    : (order.lastChange?.summary ?? null)
  return buildReceipt(order, "CHANGED", { changeSummary })
}
