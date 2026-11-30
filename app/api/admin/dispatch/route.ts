import { NextResponse } from "next/server"
import { dispatchOrders } from "@/lib/orders/service"
import { ValidationError } from "@/lib/orders/types"
import { readJson, toErrorResponse } from "@/lib/http"
import { rejectWithoutSession } from "@/lib/auth/requireSession"

export async function POST(req: Request) {
  const denied = await rejectWithoutSession()
  if (denied) return denied
  try {
    const body = (await readJson(req)) as { orderIds?: unknown } | null
    const ids = body?.orderIds
    if (!Array.isArray(ids) || ids.length === 0 || !ids.every((n) => Number.isInteger(n) && n > 0)) {
      throw new ValidationError("Escolha ao menos um pedido")
    }
    return NextResponse.json({ orders: await dispatchOrders(ids as number[]) })
  } catch (e) {
    return toErrorResponse(e)
  }
}
