import { NextResponse } from "next/server"
import { cookies } from "next/headers"
import { redirect } from "next/navigation"
import { SESSION_COOKIE, verifySessionToken } from "./session"

// O middleware já barra quem não entrou, mas o Next 13.5.6 tem um jeito conhecido de pular o
// middleware (CVE-2025-29927). Por isso cada rota e cada página do painel confere a sessão de novo.

export async function hasSession(): Promise<boolean> {
  return verifySessionToken(cookies().get(SESSION_COOKIE)?.value, process.env.SESSION_SECRET ?? "", Date.now())
}

/** null quando há sessão; senão, a resposta 401 que a rota deve devolver. */
export async function rejectWithoutSession(): Promise<NextResponse | null> {
  if (await hasSession()) return null
  return NextResponse.json({ error: "Faça login de novo" }, { status: 401 })
}

/** Para páginas do painel: sem sessão, manda para o login e volta para `next` depois. */
export async function requireSessionPage(next: string): Promise<void> {
  if (!(await hasSession())) redirect(`/login?next=${encodeURIComponent(next)}`)
}
