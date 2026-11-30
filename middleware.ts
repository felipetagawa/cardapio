import { NextRequest, NextResponse } from "next/server"
import { isProtected } from "@/lib/auth/protect"
import { SESSION_COOKIE, parseSessionToken } from "@/lib/auth/session"

// Primeira barreira: só assinatura e prazo do cookie (o middleware não alcança o banco).
// Se o aparelho ainda está liberado, cada rota e página confere em lib/auth/requireSession.ts.
export async function middleware(req: NextRequest) {
  const { pathname, search } = req.nextUrl
  const kind = isProtected(pathname, req.method)
  if (!kind) return NextResponse.next()

  const claims = await parseSessionToken(req.cookies.get(SESSION_COOKIE)?.value, process.env.SESSION_SECRET ?? "", Date.now())
  if (claims) return NextResponse.next()

  if (kind === "api") return NextResponse.json({ error: "Faça login de novo" }, { status: 401 })

  const url = req.nextUrl.clone()
  url.pathname = "/login"
  url.search = `?next=${encodeURIComponent(pathname + search)}`
  return NextResponse.redirect(url)
}

export const config = { matcher: ["/admin/:path*", "/api/:path*"] }
