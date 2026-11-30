import { NextResponse } from "next/server"
import { cookies } from "next/headers"
import { redirect } from "next/navigation"
import type { Device } from "@prisma/client"
import { shouldRenewSession } from "./deviceRules"
import { findActiveDevice } from "./devices"
import { SESSION_COOKIE, createSessionToken, parseSessionToken, sessionCookieOptions } from "./session"

// O middleware só confere a assinatura e o prazo do cookie, e o Next 13.5.6 tem um jeito
// conhecido de pular o middleware (CVE-2025-29927). Por isso cada rota e cada página do painel
// confere de novo, aqui, e também no banco: o aparelho tem de existir e não ter sido removido.

/**
 * O aparelho liberado deste pedido, ou null. Com `renew` (só em rotas: página não pode gravar
 * cookie), devolve o cookie com mais 1 ano quando faltam menos de 6 meses.
 */
export async function currentDevice({ renew }: { renew: boolean }): Promise<Device | null> {
  const secret = process.env.SESSION_SECRET ?? ""
  const now = Date.now()
  const claims = await parseSessionToken(cookies().get(SESSION_COOKIE)?.value, secret, now)
  if (!claims) return null
  const device = await findActiveDevice(claims.deviceId, new Date(now))
  if (!device) return null
  if (renew && shouldRenewSession(claims.expiresMs, now)) {
    cookies().set(SESSION_COOKIE, await createSessionToken(device.id, secret, now), sessionCookieOptions())
  }
  return device
}

export function unauthorized(): NextResponse {
  return NextResponse.json({ error: "Faça login de novo" }, { status: 401 })
}

/** null quando o aparelho está liberado; senão, a resposta 401 que a rota deve devolver. */
export async function rejectWithoutSession(): Promise<NextResponse | null> {
  return (await currentDevice({ renew: true })) ? null : unauthorized()
}

/** Para páginas do painel: aparelho não liberado vai para /login e volta para `next` depois. */
export async function requireSessionPage(next: string): Promise<void> {
  if (!(await currentDevice({ renew: false }))) redirect(`/login?next=${encodeURIComponent(next)}`)
}
