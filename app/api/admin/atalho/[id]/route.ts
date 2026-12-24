import { NextResponse } from "next/server"
import { rejectWithoutSession } from "@/lib/auth/requireSession"
import { parseId, readJson, toErrorResponse } from "@/lib/http"
import { parseOrderInput } from "@/lib/orders/input"
import { ValidationError } from "@/lib/orders/types"
import { discardHeld, launchHeld } from "@/lib/shortcut/panel"

export const dynamic = "force-dynamic"

/** Faixa da Fila: { action: "launch", order } ou { action: "discard" }. */
export async function POST(req: Request, { params }: { params: { id: string } }) {
  const denied = await rejectWithoutSession()
  if (denied) return denied
  try {
    const id = parseId(params.id)
    const body = (await readJson(req)) as { action?: unknown; order?: unknown } | null
    if (body?.action === "discard") {
      await discardHeld(id)
      return NextResponse.json({ ok: true })
    }
    if (body?.action === "launch") {
      const order = await launchHeld(id, parseOrderInput(body.order), new Date())
      return NextResponse.json({ order }, { status: 201 })
    }
    throw new ValidationError("Ação desconhecida")
  } catch (e) {
    return toErrorResponse(e)
  }
}
