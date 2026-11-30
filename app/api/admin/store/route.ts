import { NextResponse } from "next/server"
import { setStoreOpen } from "@/lib/orders/service"
import { ValidationError } from "@/lib/orders/types"
import { readJson, toErrorResponse } from "@/lib/http"

export async function PUT(req: Request) {
  try {
    const body = (await readJson(req)) as { isOpen?: unknown } | null
    if (typeof body?.isOpen !== "boolean") throw new ValidationError("Informe aberto ou fechado")
    await setStoreOpen(body.isOpen)
    return NextResponse.json({ isOpen: body.isOpen })
  } catch (e) {
    return toErrorResponse(e)
  }
}
