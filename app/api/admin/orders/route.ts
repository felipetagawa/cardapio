import { NextResponse } from "next/server"
import { parseOrderInput } from "@/lib/orders/input"
import { createOrder } from "@/lib/orders/service"
import { readJson, toErrorResponse } from "@/lib/http"

export async function POST(req: Request) {
  try {
    const input = parseOrderInput(await readJson(req))
    const order = await createOrder(input, { source: "PANEL" })
    return NextResponse.json({ order }, { status: 201 })
  } catch (e) {
    return toErrorResponse(e)
  }
}
