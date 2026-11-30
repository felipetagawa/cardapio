import { NextResponse } from "next/server"
import { getStoreOpen, listQueue } from "@/lib/orders/service"
import { toErrorResponse } from "@/lib/http"

export const dynamic = "force-dynamic"

export async function GET(_req: Request) {
  try {
    const [orders, isOpen] = await Promise.all([listQueue(), getStoreOpen()])
    return NextResponse.json(
      { orders, isOpen, serverTime: new Date().toISOString() },
      { headers: { "Cache-Control": "no-store" } }
    )
  } catch (e) {
    return toErrorResponse(e)
  }
}
