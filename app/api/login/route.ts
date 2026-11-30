import { NextResponse } from "next/server"
import type { Device } from "@prisma/client"
import { loginConfigured, waitAfterWrongPassword } from "@/lib/auth/login"
import { normalizeCode, normalizeDeviceName } from "@/lib/auth/deviceRules"
import { loginWithPassword, redeemDeviceCode } from "@/lib/auth/devices"
import { SESSION_COOKIE, createSessionToken, sessionCookieOptions } from "@/lib/auth/session"

export const dynamic = "force-dynamic"

const fail = (status: number, error: string) => NextResponse.json({ error }, { status })

async function signedIn(device: Device, secret: string): Promise<NextResponse> {
  const res = NextResponse.json({ ok: true, deviceName: device.name })
  res.cookies.set(SESSION_COOKIE, await createSessionToken(device.id, secret, Date.now()), sessionCookieOptions())
  return res
}

// Libera este aparelho: com `{ code }` (gerado num celular já liberado) ou, só quando o caminho
// está aberto, com `{ password, deviceName }`.
export async function POST(req: Request) {
  const secret = process.env.SESSION_SECRET ?? ""
  const expected = process.env.ADMIN_PASSWORD ?? ""
  if (!loginConfigured(secret, expected)) {
    // Sem isso, faltar a variável só aparecia como "Senha incorreta" e ninguém sabia o porquê.
    console.error("SESSION_SECRET/ADMIN_PASSWORD ausente ou curta: login do painel desligado")
    return fail(500, "Login não configurado")
  }
  const body = await req.json().catch(() => null)

  if (body && typeof body === "object" && "code" in body) {
    const code = normalizeCode(body.code)
    if (!code) return fail(400, "O código tem 6 números")
    const device = await redeemDeviceCode(code, secret)
    if (!device) {
      await waitAfterWrongPassword()
      return fail(401, "Código errado ou vencido. Confira os números ou peça um código novo.")
    }
    return signedIn(device, secret)
  }

  const password = typeof body?.password === "string" ? body.password : ""
  const deviceName = normalizeDeviceName(body?.deviceName)
  if (!deviceName) return fail(400, "Dê um nome para este aparelho")

  const result = await loginWithPassword(password, deviceName, expected, secret)
  if (result.ok) return signedIn(result.device, secret)
  switch (result.reason) {
    case "closed":
      return fail(403, "A senha não libera mais aparelhos. Peça um código para quem já usa o painel.")
    case "locked":
      return fail(429, `Senha bloqueada por muitas tentativas. Tente de novo em ${result.minutes} min.`)
    case "wrong":
      await waitAfterWrongPassword()
      return fail(401, result.lockedNow ? "Senha incorreta. A senha ficou bloqueada por 15 min." : "Senha incorreta")
  }
}
