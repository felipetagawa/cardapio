import { NextResponse } from "next/server"
import { currentDevice, rejectWithoutSession, unauthorized } from "@/lib/auth/requireSession"
import { toErrorResponse } from "@/lib/http"
import { ValidationError } from "@/lib/orders/types"
import { createShortcutKey, revokeShortcutKey } from "@/lib/shortcut/keys"

export const dynamic = "force-dynamic"

/** Cria a chave do atalho para o aparelho que está no painel. Ela só aparece nesta resposta. */
export async function POST(_req: Request) {
  const me = await currentDevice({ renew: true })
  if (!me) return unauthorized()
  try {
    return NextResponse.json({ key: await createShortcutKey(me.id) }, { status: 201, headers: { "Cache-Control": "no-store" } })
  } catch (e) {
    return toErrorResponse(e)
  }
}

/** Desliga o atalho de um aparelho (?deviceId=). O aparelho continua no painel. */
export async function DELETE(req: Request) {
  const denied = await rejectWithoutSession()
  if (denied) return denied
  try {
    const deviceId = new URL(req.url).searchParams.get("deviceId")
    if (!deviceId) throw new ValidationError("Informe o aparelho")
    await revokeShortcutKey(deviceId)
    return NextResponse.json({ ok: true })
  } catch (e) {
    return toErrorResponse(e)
  }
}
