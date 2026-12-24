import prisma, { TX_OPTIONS } from "@/lib/prisma"
import { TIME_ZONE } from "@/lib/config"
import { businessDay } from "@/lib/domain/businessDay"
import { ValidationError } from "@/lib/orders/types"
import { closeJob, createJob } from "./jobs"
import { stationOfflineLimitMs } from "./schedule"
import { createPairingCode, expireLeases } from "./station"

export type PrinterStatus = {
  configured: boolean
  online: boolean
  printerConnected: boolean
  printerState: string | null
  lastSeenAt: string | null
  firmware: string | null
  autoPrint: boolean
  /** Atalho do iPhone: pedido completo entra na fila sem conferência. */
  snapAutoLaunch: boolean
  problem: string | null
  waiting: number
  /** Quando a estação atual foi pareada; o painel compara com a hora do código para saber se ela é nova. */
  pairedAt: string | null
}

const hhmm = (d: Date) =>
  new Intl.DateTimeFormat("pt-BR", { timeZone: TIME_ZONE, hour: "2-digit", minute: "2-digit" }).format(d)

/**
 * Situação da impressora para o painel: uma leitura da estação, uma da configuração da loja e uma
 * contagem da fila. `storeOpen`, quando quem chama já leu, evita ler de novo.
 */
export async function getPrinterStatus(now: Date, storeOpen?: boolean): Promise<PrinterStatus> {
  // Antes de ler: o trabalho de uma estação que parou de responder vira "Conferir o cupom" já na
  // próxima consulta do painel, sem esperar a estação voltar.
  await expireLeases(now)
  const [station, waiting, setting] = await Promise.all([
    prisma.printStation.findFirst({ orderBy: { lastSeenAt: { sort: "desc", nulls: "last" } } }),
    prisma.printJob.count({ where: { status: "PENDING" } }),
    prisma.storeSetting.findUnique({ where: { id: 1 }, select: { autoPrint: true, isOpen: true, snapAutoLaunch: true } }),
  ])
  const autoPrint = setting?.autoPrint ?? true
  const snapAutoLaunch = setting?.snapAutoLaunch ?? true
  const isOpen = storeOpen ?? setting?.isOpen ?? false
  if (!station) {
    return {
      configured: false, online: false, printerConnected: false, printerState: null,
      lastSeenAt: null, firmware: null, autoPrint, snapAutoLaunch, problem: null, waiting, pairedAt: null,
    }
  }
  const lastSeen = station.lastSeenAt
  const online = lastSeen !== null && now.getTime() - lastSeen.getTime() <= stationOfflineLimitMs(lastSeen, isOpen)
  let problem: string | null = null
  if (!online) problem = lastSeen ? `A estação está sem internet desde ${hhmm(lastSeen)}` : "A estação está sem internet"
  else if (station.printerState === "paper_out") problem = "Impressora sem papel"
  else if (station.printerState === "cover_open") problem = "Tampa da impressora aberta"
  else if (!station.printerConnected) problem = "Impressora desligada ou longe da estação"
  return {
    configured: true, online, printerConnected: station.printerConnected, printerState: station.printerState,
    lastSeenAt: lastSeen ? lastSeen.toISOString() : null, firmware: station.firmware, autoPrint, snapAutoLaunch, problem, waiting,
    pairedAt: station.createdAt.toISOString(),
  }
}

export async function printerAction(
  action: "code" | "test" | "autoPrint" | "snapAuto" | "remove",
  value: unknown,
  now: Date
): Promise<unknown> {
  switch (action) {
    case "code":
      // issuedAt vem do relógio do servidor, o mesmo do pairedAt da estação.
      return { ...(await createPairingCode(now)), issuedAt: now.toISOString() }
    case "test":
      await prisma.$transaction(async (tx) => {
        const open = await tx.printJob.findFirst({ where: { kind: "TEST", status: { in: ["PENDING", "PRINTING"] } } })
        if (!open) await createJob(tx, { orderId: null, businessDay: businessDay(now), kind: "TEST", manual: true, now })
      }, TX_OPTIONS)
      return { ok: true }
    case "autoPrint":
      if (typeof value !== "boolean") throw new ValidationError("Informe ligado ou desligado")
      await prisma.storeSetting.upsert({ where: { id: 1 }, update: { autoPrint: value }, create: { id: 1, autoPrint: value } })
      return { autoPrint: value }
    case "snapAuto":
      if (typeof value !== "boolean") throw new ValidationError("Informe ligado ou desligado")
      await prisma.storeSetting.upsert({ where: { id: 1 }, update: { snapAutoLaunch: value }, create: { id: 1, snapAutoLaunch: value } })
      return { snapAutoLaunch: value }
    case "remove":
      await prisma.$transaction(async (tx) => {
        await tx.printStation.deleteMany()
        const pending = await tx.printJob.findMany({ where: { status: "PENDING" }, select: { id: true } })
        for (const { id } of pending) await closeJob(tx, id, "DISCARDED", now, "estação removida", "PENDING")
      }, TX_OPTIONS)
      return { ok: true }
  }
}
