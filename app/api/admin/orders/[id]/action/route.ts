import { NextResponse } from "next/server"
import { applyOrderAction } from "@/lib/orders/service"
import { ValidationError, type OrderAction } from "@/lib/orders/types"
import { parseId, readJson, toErrorResponse } from "@/lib/http"

const ACTIONS: OrderAction[] = [
  "ready", "unready", "dispatch", "undispatch", "deliver", "cancel",
  "pin", "ackChange", "printed", "reprint", "togglePaid",
]

export async function POST(req: Request, { params }: { params: { id: string } }) {
  try {
    const body = (await readJson(req)) as { action?: unknown } | null
    const action = body?.action
    if (typeof action !== "string" || !(ACTIONS as string[]).includes(action)) {
      throw new ValidationError("Ação inválida")
    }
    return NextResponse.json({ order: await applyOrderAction(parseId(params.id), action as OrderAction) })
  } catch (e) {
    return toErrorResponse(e)
  }
}
