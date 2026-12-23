import { waitUntil } from "@vercel/functions"
import prisma from "@/lib/prisma"
import { whatsappEnabled } from "./provider"
import { runConversation } from "./run"
import { errorInfo, purgeOld } from "./store"

// Trabalho depois da resposta: a Meta quer o 200 na hora, e a conversa só é lida depois do silêncio.
// Sem fila nem agendador: quem recebeu a mensagem espera e lê. Se essa função morrer, a consulta do
// painel ou da placa da impressora (que roda sem ninguém olhando) retoma a conversa parada.

/** Rotas que chamam isto exportam `maxDuration = 60`, o máximo do plano da Vercel em uso. */
const BUDGET_MS = 50_000
/** Folga para a função que recebeu a mensagem terminar sozinha antes de outra retomar. */
const STUCK_AFTER_MS = 8_000
const CATCH_UP_EVERY_MS = 5_000
const CATCH_UP_MAX = 3
const DAY_MS = 24 * 60 * 60_000

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** Continua depois da resposta. Fora da Vercel, só deixa rodando. */
export function inBackground(work: Promise<unknown>): void {
  waitUntil(work.catch((e: unknown) => console.error("whatsapp-background", errorInfo(e))))
}

/** Acompanha a conversa enquanto o próximo passo for logo; lembrete de 5 minutos fica para `catchUp`. */
export async function settle(id: number): Promise<void> {
  const deadline = Date.now() + BUDGET_MS
  for (;;) {
    const next = await runConversation(id)
    if (next === null || next > deadline) return
    await sleep(Math.max(next - Date.now(), 500))
  }
}

let lastCatchUp = 0
let lastPurge = 0

/** Retoma conversas paradas e manda lembretes. Chamado a cada consulta do painel e da placa. */
export async function catchUp(now = Date.now()): Promise<void> {
  if (!whatsappEnabled() || now - lastCatchUp < CATCH_UP_EVERY_MS) return
  lastCatchUp = now
  const at = new Date(now)
  const stuck = await prisma.waConversation.findMany({
    where: { dueAt: { lt: new Date(now - STUCK_AFTER_MS) }, OR: [{ lockedUntil: null }, { lockedUntil: { lt: at } }] },
    orderBy: { dueAt: "asc" },
    take: CATCH_UP_MAX,
    select: { id: true },
  })
  await Promise.all(stuck.map((c) => runConversation(c.id, now)))
  if (now - lastPurge > DAY_MS) {
    lastPurge = now
    await purgeOld(at)
  }
}
