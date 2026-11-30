import { NextResponse } from "next/server"
import { currentDevice, unauthorized } from "@/lib/auth/requireSession"
import { listActiveDevices } from "@/lib/auth/devices"

export const dynamic = "force-dynamic"

export async function GET(_req: Request) {
  const me = await currentDevice({ renew: true })
  if (!me) return unauthorized()
  const devices = (await listActiveDevices()).map((d) => ({ ...d, current: d.id === me.id }))
  return NextResponse.json({ devices }, { headers: { "Cache-Control": "no-store" } })
}
