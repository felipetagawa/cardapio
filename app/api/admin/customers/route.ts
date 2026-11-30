import { NextResponse } from "next/server"
import { findCustomer } from "@/lib/orders/service"
import { toErrorResponse } from "@/lib/http"
import { rejectWithoutSession } from "@/lib/auth/requireSession"

export const dynamic = "force-dynamic"

export async function GET(req: Request) {
  const denied = await rejectWithoutSession()
  if (denied) return denied
  try {
    const phone = new URL(req.url).searchParams.get("phone") ?? ""
    return NextResponse.json({ customer: await findCustomer(phone) })
  } catch (e) {
    return toErrorResponse(e)
  }
}
