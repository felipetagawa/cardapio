import { NextResponse } from "next/server"
import { getStoreOpen, listQueue } from "@/lib/orders/service"
import { getPrinterStatus } from "@/lib/printing/admin"
import { toErrorResponse } from "@/lib/http"
import { rejectWithoutSession } from "@/lib/auth/requireSession"
import { keepShortcutAwake } from "@/lib/shortcut/awake"
import { listHeld, purgeOldReads } from "@/lib/shortcut/panel"
import { catchUp, inBackground } from "@/lib/whatsapp/background"
import { countWaiting } from "@/lib/whatsapp/panel"

export const dynamic = "force-dynamic"
// Uma conversa parada do WhatsApp pode ser lida depois da resposta.
export const maxDuration = 60

const PURGE_EVERY_MS = 24 * 60 * 60_000
let lastPurge = 0

export async function GET(req: Request) {
  const denied = await rejectWithoutSession()
  if (denied) return denied
  try {
    const now = new Date()
    const isOpen = await getStoreOpen()
    // A impressora vem antes da fila: ela vence o prazo de uma estação parada, e o cartão já mostra
    // "Conferir o cupom" nesta resposta. Se ela falhar, a fila chega mesmo assim, sem a impressora.
    const printer = await getPrinterStatus(now, isOpen).catch((e: unknown) => {
      console.error("Situação da impressora falhou:", e)
      return null
    })
    const orders = await listQueue(now)
    // null: WhatsApp desligado, e o painel nem mostra a aba. Se falhar, a fila chega mesmo assim.
    const waiting = await countWaiting(now).catch((e: unknown) => {
      console.error("Conversas do WhatsApp falharam:", e)
      return null
    })
    // Prints do atalho que não viraram pedido. Se falhar, a fila chega mesmo assim.
    const heldPrints = await listHeld(now).catch((e: unknown) => {
      console.error("Prints do atalho falharam:", e)
      return []
    })
    inBackground(catchUp())
    inBackground(keepShortcutAwake(new URL(req.url).origin))
    if (now.getTime() - lastPurge > PURGE_EVERY_MS) {
      lastPurge = now.getTime()
      inBackground(purgeOldReads(now))
    }
    return NextResponse.json(
      { orders, isOpen, serverTime: now.toISOString(), printer, conversationsWaiting: waiting, heldPrints },
      { headers: { "Cache-Control": "no-store" } }
    )
  } catch (e) {
    return toErrorResponse(e)
  }
}
