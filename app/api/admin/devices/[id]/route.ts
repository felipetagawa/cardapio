import { NextResponse } from "next/server"
import { currentDevice, unauthorized } from "@/lib/auth/requireSession"
import { revokeDevice } from "@/lib/auth/devices"

/** Remove o aparelho: ele perde o acesso na hora. */
export async function DELETE(_req: Request, { params }: { params: { id: string } }) {
  const me = await currentDevice({ renew: true })
  if (!me) return unauthorized()
  if (!(await revokeDevice(params.id))) return NextResponse.json({ error: "Aparelho não encontrado" }, { status: 404 })
  return NextResponse.json({ ok: true, removedSelf: params.id === me.id })
}
