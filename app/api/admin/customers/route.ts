import { NextResponse } from "next/server"
import { findCustomer } from "@/lib/orders/service"
import { toErrorResponse } from "@/lib/http"

export const dynamic = "force-dynamic"

export async function GET(req: Request) {
  try {
    const phone = new URL(req.url).searchParams.get("phone") ?? ""
    return NextResponse.json({ customer: await findCustomer(phone) })
  } catch (e) {
    return toErrorResponse(e)
  }
}
