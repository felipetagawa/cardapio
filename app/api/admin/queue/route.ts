import { NextResponse } from "next/server"
import { getStoreOpen, listQueue } from "@/lib/orders/service"
import { getPrinterStatus } from "@/lib/printing/admin"
import { toErrorResponse } from "@/lib/http"
import { rejectWithoutSession } from "@/lib/auth/requireSession"

export const dynamic = "force-dynamic"

export async function GET(_req: Request) {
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
    const orders = await listQueue()
    return NextResponse.json(
      { orders, isOpen, serverTime: now.toISOString(), printer },
      { headers: { "Cache-Control": "no-store" } }
    )
  } catch (e) {
    return toErrorResponse(e)
  }
}
