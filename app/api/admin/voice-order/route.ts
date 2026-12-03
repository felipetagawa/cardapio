import { NextResponse } from "next/server"
import { currentDevice, unauthorized } from "@/lib/auth/requireSession"
import { loadCatalog } from "@/lib/catalog"
import { understandOrder, VoiceUpstreamError } from "@/lib/voice/gemini"
import { takeVoiceSlot } from "@/lib/voice/rateLimit"
import { validateVoiceOrder, VoiceOutputError } from "@/lib/voice/validate"

export const dynamic = "force-dynamic"
// O Gemini pode levar até 15 s; a função precisa de folga para isso.
export const maxDuration = 30

const MAX_BYTES = 2 * 1024 * 1024

const fail = (status: number, code: string, error: string) => NextResponse.json({ code, error }, { status })

// Pedido falado → itens e campos conferidos contra o cardápio. Não grava nada e não guarda o áudio.
export async function POST(req: Request) {
  const device = await currentDevice({ renew: true })
  if (!device) return unauthorized()
  const apiKey = process.env.GEMINI_API_KEY ?? ""
  if (!apiKey) return fail(503, "disabled", "Voz desligada: falta a chave do Gemini.")

  let file: File | null = null
  try {
    const form = await req.formData()
    const value = form.get("audio")
    file = value instanceof File ? value : null
  } catch {
    file = null
  }
  if (!file || file.size === 0) return fail(400, "empty", "Não ouvi nada. Grave de novo.")
  const mimeType = (file.type || "").split(";")[0].trim().toLowerCase()
  if (!mimeType.startsWith("audio/")) return fail(415, "type", "Esse arquivo não é áudio.")
  if (file.size > MAX_BYTES) return fail(413, "too_big", "Áudio grande demais. Fale o pedido em até 1 minuto.")
  if (!takeVoiceSlot(device.id)) return fail(429, "rate_limited", "Muitos pedidos por voz agora. Espere uns minutos.")

  try {
    const catalog = await loadCatalog()
    const audio = Buffer.from(await file.arrayBuffer())
    const { raw, usage } = await understandOrder(audio, mimeType, catalog, apiKey)
    console.info("voice-order", { device: device.id, bytes: file.size, ...usage })
    const result = validateVoiceOrder(raw, catalog)
    if (!result.transcript && result.items.length === 0) return fail(422, "silence", "Não ouvi nada. Grave de novo, mais perto do celular.")
    return NextResponse.json({ result })
  } catch (e) {
    if (e instanceof VoiceOutputError) return fail(502, "bad_output", "Não entendi o pedido. Tente de novo ou preencha à mão.")
    if (e instanceof VoiceUpstreamError) {
      console.error("voice-order", e.code, e.message)
      if (e.code === "timeout") return fail(504, "timeout", "Demorou demais. Tente de novo ou preencha à mão.")
      if (e.code === "busy") return fail(503, "busy", "Serviço de voz ocupado. Tente de novo em instantes.")
      return fail(502, "failed", "A voz não funcionou agora. Preencha à mão.")
    }
    console.error("voice-order", e)
    return fail(500, "failed", "A voz não funcionou agora. Preencha à mão.")
  }
}
