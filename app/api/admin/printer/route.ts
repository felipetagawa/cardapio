import { NextResponse } from "next/server"
import { printerAction, getPrinterStatus } from "@/lib/printing/admin"
import { ValidationError } from "@/lib/orders/types"
import { readJson, toErrorResponse } from "@/lib/http"
import { rejectWithoutSession } from "@/lib/auth/requireSession"

export const dynamic = "force-dynamic"
const noStore = { "Cache-Control": "no-store" }
const ACTIONS = ["code", "test", "autoPrint", "snapAuto", "remove"] as const

export async function GET(_req: Request) {
  const denied = await rejectWithoutSession()
  if (denied) return denied
  try {
    return NextResponse.json({ printer: await getPrinterStatus(new Date()) }, { headers: noStore })
  } catch (e) {
    return toErrorResponse(e)
  }
}

export async function POST(req: Request) {
  const denied = await rejectWithoutSession()
  if (denied) return denied
  try {
    const body = (await readJson(req)) as { action?: unknown; value?: unknown } | null
    const action = ACTIONS.find((a) => a === body?.action)
    if (!action) throw new ValidationError("Ação desconhecida")
    return NextResponse.json(await printerAction(action, body?.value, new Date()), { headers: noStore })
  } catch (e) {
    return toErrorResponse(e)
  }
}
