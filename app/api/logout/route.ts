import { NextResponse } from "next/server"
import { cookies } from "next/headers"
import { revokeDevice } from "@/lib/auth/devices"
import { SESSION_COOKIE, parseSessionToken } from "@/lib/auth/session"

// Sair = este aparelho deixa de estar liberado (para voltar, precisa de um código novo).
// Só apagar o cookie deixaria um aparelho "liberado" na lista que ninguém mais usa.
export async function POST() {
  const claims = await parseSessionToken(cookies().get(SESSION_COOKIE)?.value, process.env.SESSION_SECRET ?? "", Date.now())
  if (claims) await revokeDevice(claims.deviceId)
  const res = NextResponse.json({ ok: true })
  res.cookies.set(SESSION_COOKIE, "", { httpOnly: true, sameSite: "lax", path: "/", maxAge: 0 })
  return res
}
