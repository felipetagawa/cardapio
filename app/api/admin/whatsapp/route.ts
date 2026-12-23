import { NextResponse } from "next/server"
import { rejectWithoutSession } from "@/lib/auth/requireSession"
import { readJson, toErrorResponse } from "@/lib/http"
import { ValidationError } from "@/lib/orders/types"
import { listConversations, saveSettings } from "@/lib/whatsapp/panel"

export const dynamic = "force-dynamic"

const NO_STORE = { "Cache-Control": "no-store" }

export async function GET(_req: Request) {
  const denied = await rejectWithoutSession()
  if (denied) return denied
  try {
    return NextResponse.json(await listConversations(new Date()), { headers: NO_STORE })
  } catch (e) {
    return toErrorResponse(e)
  }
}

export async function PUT(req: Request) {
  const denied = await rejectWithoutSession()
  if (denied) return denied
  try {
    const body = (await readJson(req)) as { replies?: unknown; clientConfirms?: unknown } | null
    if (typeof body?.replies !== "boolean" || typeof body.clientConfirms !== "boolean") throw new ValidationError("Informe as duas opções")
    return NextResponse.json({ settings: await saveSettings({ replies: body.replies, clientConfirms: body.clientConfirms }) })
  } catch (e) {
    return toErrorResponse(e)
  }
}
