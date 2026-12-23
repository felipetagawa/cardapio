import { NextResponse } from "next/server"
import { rejectWithoutSession } from "@/lib/auth/requireSession"
import { parseId, readJson, toErrorResponse } from "@/lib/http"
import { parseOrderInput } from "@/lib/orders/input"
import { ValidationError } from "@/lib/orders/types"
import { inBackground, settle } from "@/lib/whatsapp/background"
import { dismiss, getConversation, launchFromPanel, reread } from "@/lib/whatsapp/panel"

export const dynamic = "force-dynamic"
export const maxDuration = 60

type Params = { params: { id: string } }

export async function GET(_req: Request, { params }: Params) {
  const denied = await rejectWithoutSession()
  if (denied) return denied
  try {
    return NextResponse.json({ conversation: await getConversation(parseId(params.id)) }, { headers: { "Cache-Control": "no-store" } })
  } catch (e) {
    return toErrorResponse(e)
  }
}

/** { action: "launch" | "dismiss", seen, seq, order? } ou { action: "reread" }. */
export async function POST(req: Request, { params }: Params) {
  const denied = await rejectWithoutSession()
  if (denied) return denied
  try {
    const id = parseId(params.id)
    const body = (await readJson(req)) as { action?: unknown; seen?: unknown; seq?: unknown; order?: unknown } | null
    if (body?.action === "reread") {
      await reread(id, new Date())
      inBackground(settle(id))
      return NextResponse.json({ ok: true })
    }
    const { seen, seq } = body ?? {}
    if (typeof seen !== "number" || typeof seq !== "number") throw new ValidationError("Abra a conversa de novo")
    if (body?.action === "dismiss") {
      await dismiss(id, { seen, seq })
      return NextResponse.json({ ok: true })
    }
    if (body?.action === "launch") {
      const order = await launchFromPanel(id, { seen, seq }, body.order === undefined ? null : parseOrderInput(body.order), new Date())
      return NextResponse.json({ order }, { status: 201 })
    }
    throw new ValidationError("Ação desconhecida")
  } catch (e) {
    return toErrorResponse(e)
  }
}
