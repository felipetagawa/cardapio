import { NextResponse } from "next/server"
import { inBackground, settle } from "@/lib/whatsapp/background"
import { parseWebhook, validSignature, webhookChallenge } from "@/lib/whatsapp/provider"
import { errorInfo, saveFailure, saveIncoming } from "@/lib/whatsapp/store"

export const dynamic = "force-dynamic"
export const maxDuration = 60

const MAX_BYTES = 1024 * 1024

// Rota pública: quem chama é a Meta. O GET confirma o endereço uma vez; o POST traz as mensagens.
export async function GET(req: Request) {
  const challenge = webhookChallenge(new URL(req.url).searchParams)
  if (challenge === null) return new NextResponse("Não autorizado", { status: 403 })
  return new NextResponse(challenge, { headers: { "Content-Type": "text/plain" } })
}

export async function POST(req: Request) {
  const raw = Buffer.from(await req.arrayBuffer())
  if (raw.length > MAX_BYTES || !validSignature(raw, req.headers.get("x-hub-signature-256"))) {
    return NextResponse.json({ error: "Não autorizado" }, { status: 401 })
  }
  let body: unknown
  try {
    body = JSON.parse(raw.toString("utf8"))
  } catch {
    return NextResponse.json({ error: "Corpo inválido" }, { status: 400 })
  }
  const { messages, failures } = parseWebhook(body)
  try {
    const touched = new Set<number>()
    // Na ordem em que vieram. Um erro no meio devolve 500 e a Meta manda tudo de novo: as já gravadas não repetem.
    for (const m of messages) {
      const id = await saveIncoming(m, new Date())
      if (id !== null) touched.add(id)
    }
    for (const f of failures) await saveFailure(f)
    for (const id of Array.from(touched)) inBackground(settle(id))
    return NextResponse.json({ ok: true })
  } catch (e) {
    console.error("whatsapp-webhook", errorInfo(e))
    return NextResponse.json({ error: "Erro inesperado" }, { status: 500 })
  }
}
