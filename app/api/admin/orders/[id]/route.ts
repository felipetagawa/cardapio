import { NextResponse } from "next/server"
import { parseOrderInput } from "@/lib/orders/input"
import { getOrder, updateOrder } from "@/lib/orders/service"
import { parseId, readJson, toErrorResponse } from "@/lib/http"

type Ctx = { params: { id: string } }

export async function GET(_req: Request, { params }: Ctx) {
  try {
    return NextResponse.json({ order: await getOrder(parseId(params.id)) })
  } catch (e) {
    return toErrorResponse(e)
  }
}

export async function PATCH(req: Request, { params }: Ctx) {
  try {
    const input = parseOrderInput(await readJson(req))
    return NextResponse.json({ order: await updateOrder(parseId(params.id), input) })
  } catch (e) {
    return toErrorResponse(e)
  }
}
