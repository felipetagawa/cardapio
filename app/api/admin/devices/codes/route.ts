import { NextResponse } from "next/server"
import { currentDevice, unauthorized } from "@/lib/auth/requireSession"
import { createDeviceCode } from "@/lib/auth/devices"
import { normalizeDeviceName } from "@/lib/auth/deviceRules"

export const dynamic = "force-dynamic"

/** Gera o código de 6 números para liberar um celular novo. O código só aparece nesta resposta. */
export async function POST(req: Request) {
  const me = await currentDevice({ renew: true })
  if (!me) return unauthorized()
  const body = await req.json().catch(() => null)
  const deviceName = normalizeDeviceName(body?.deviceName)
  if (!deviceName) return NextResponse.json({ error: "Dê um nome para o aparelho novo" }, { status: 400 })
  const { code, expiresAt } = await createDeviceCode(deviceName, me.id, process.env.SESSION_SECRET ?? "")
  return NextResponse.json({ code, expiresAt, deviceName }, { status: 201, headers: { "Cache-Control": "no-store" } })
}
