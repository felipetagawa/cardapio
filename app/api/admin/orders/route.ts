import { NextResponse } from "next/server"
import { parseOrderInput } from "@/lib/orders/input"
import { createOrder } from "@/lib/orders/service"
import { readJson, toErrorResponse } from "@/lib/http"
import { rejectWithoutSession } from "@/lib/auth/requireSession"

export async function POST(req: Request) {
  const denied = await rejectWithoutSession()
  if (denied) return denied
  try {
    const input = parseOrderInput(await readJson(req))
    const order = await createOrder(input, { source: "PANEL" })
    return NextResponse.json({ order }, { status: 201 })
  } catch (e) {
    return toErrorResponse(e)
  }
}
