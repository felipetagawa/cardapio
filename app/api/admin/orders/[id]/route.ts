import { NextResponse } from "next/server"
import { parseOrderInput } from "@/lib/orders/input"
import { deleteOrder, getOrder, updateOrder } from "@/lib/orders/service"
import { parseId, readJson, toErrorResponse } from "@/lib/http"
import { rejectWithoutSession } from "@/lib/auth/requireSession"

type Ctx = { params: { id: string } }

export async function GET(_req: Request, { params }: Ctx) {
  const denied = await rejectWithoutSession()
  if (denied) return denied
  try {
    return NextResponse.json({ order: await getOrder(parseId(params.id)) })
  } catch (e) {
    return toErrorResponse(e)
  }
}

export async function PATCH(req: Request, { params }: Ctx) {
  const denied = await rejectWithoutSession()
  if (denied) return denied
  try {
    const input = parseOrderInput(await readJson(req))
    return NextResponse.json({ order: await updateOrder(parseId(params.id), input) })
  } catch (e) {
    return toErrorResponse(e)
  }
}

// Apaga o pedido de vez (some do histórico). Já apagado: 404.
export async function DELETE(_req: Request, { params }: Ctx) {
  const denied = await rejectWithoutSession()
  if (denied) return denied
  try {
    return NextResponse.json({ deleted: await deleteOrder(parseId(params.id)) })
  } catch (e) {
    return toErrorResponse(e)
  }
}
