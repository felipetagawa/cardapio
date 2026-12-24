import { NextResponse } from "next/server"
import { inBackground, settle } from "@/lib/whatsapp/background"
import { errorInfo, saveIncoming, saveShopMessage } from "@/lib/whatsapp/store"
import { parseYcloud, validYcloudSignature } from "@/lib/whatsapp/ycloud"

export const dynamic = "force-dynamic"
export const maxDuration = 60

const MAX_BYTES = 1024 * 1024

// Rota pública: quem chama é o YCloud, uma mensagem por aviso. Erro devolve 500 e ele manda de novo.
export async function POST(req: Request) {
  const raw = Buffer.from(await req.arrayBuffer())
  if (raw.length > MAX_BYTES || !validYcloudSignature(raw, req.headers.get("ycloud-signature"))) {
    return NextResponse.json({ error: "Não autorizado" }, { status: 401 })
  }
  let body: unknown
  try {
    body = JSON.parse(raw.toString("utf8"))
  } catch {
    return NextResponse.json({ error: "Corpo inválido" }, { status: 400 })
  }
  try {
    const event = parseYcloud(body)
    if (event) {
      const save = event.from === "client" ? saveIncoming : saveShopMessage
      const id = await save(event.message, new Date())
      if (id !== null) inBackground(settle(id))
    }
    return NextResponse.json({ ok: true })
  } catch (e) {
    console.error("whatsapp-ycloud", errorInfo(e))
    return NextResponse.json({ error: "Erro inesperado" }, { status: 500 })
  }
}
