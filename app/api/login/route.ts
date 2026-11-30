import { NextResponse } from "next/server"
import { SESSION_COOKIE, SESSION_DAYS, createSessionToken, passwordMatches } from "@/lib/auth/session"

export async function POST(req: Request) {
  const secret = process.env.SESSION_SECRET ?? ""
  const expected = process.env.ADMIN_PASSWORD ?? ""
  const body = await req.json().catch(() => null)
  const password = typeof body?.password === "string" ? body.password : ""

  if (!secret || !(await passwordMatches(password, expected, secret))) {
    return NextResponse.json({ error: "Senha incorreta" }, { status: 401 })
  }

  const res = NextResponse.json({ ok: true })
  res.cookies.set(SESSION_COOKIE, await createSessionToken(secret, Date.now()), {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_DAYS * 86400,
    secure: process.env.NODE_ENV === "production",
  })
  return res
}
