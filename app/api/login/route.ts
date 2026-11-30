import { NextResponse } from "next/server"
import { loginConfigured, waitAfterWrongPassword } from "@/lib/auth/login"
import { SESSION_COOKIE, SESSION_DAYS, createSessionToken, passwordMatches } from "@/lib/auth/session"

export async function POST(req: Request) {
  const secret = process.env.SESSION_SECRET ?? ""
  const expected = process.env.ADMIN_PASSWORD ?? ""
  if (!loginConfigured(secret, expected)) {
    // Sem isso, faltar a variável só aparecia como "Senha incorreta" e ninguém sabia o porquê.
    console.error("SESSION_SECRET/ADMIN_PASSWORD ausente ou curta: login do painel desligado")
    return NextResponse.json({ error: "Login não configurado" }, { status: 500 })
  }
  const body = await req.json().catch(() => null)
  const password = typeof body?.password === "string" ? body.password : ""

  if (!(await passwordMatches(password, expected, secret))) {
    await waitAfterWrongPassword()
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
