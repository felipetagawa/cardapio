import { NextResponse } from "next/server"
import { setStoreOpen } from "@/lib/orders/service"
import { ValidationError } from "@/lib/orders/types"
import { readJson, toErrorResponse } from "@/lib/http"
import { rejectWithoutSession } from "@/lib/auth/requireSession"

export async function PUT(req: Request) {
  const denied = await rejectWithoutSession()
  if (denied) return denied
  try {
    const body = (await readJson(req)) as { isOpen?: unknown } | null
    if (typeof body?.isOpen !== "boolean") throw new ValidationError("Informe aberto ou fechado")
    await setStoreOpen(body.isOpen)
    return NextResponse.json({ isOpen: body.isOpen })
  } catch (e) {
    return toErrorResponse(e)
  }
}
