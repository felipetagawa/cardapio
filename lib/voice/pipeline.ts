import { NextResponse } from "next/server"
import { loadCatalog } from "@/lib/catalog"
import { understandOrder, VoiceUpstreamError } from "./gemini"
import { takeVoiceSlot } from "./rateLimit"
import type { VoiceMode } from "./prompt"
import { itemOnly, validateVoiceOrder, VoiceOutputError } from "./validate"

const MAX_BYTES = 2 * 1024 * 1024

const fail = (status: number, code: string, error: string, detail?: string) =>
  NextResponse.json({ code, error, ...(detail ? { detail } : {}) }, { status })

/**
 * Áudio enviado (campo "audio") → pedido conferido contra o cardápio. Campo "mode" = "item": o áudio
 * é só um sabor ("Falar o sabor" no card) e a resposta traz só itens. Não grava nada e não guarda o
 * áudio. `showDetail` (só no diagnóstico) inclui a resposta do Google nos erros, sem a chave.
 */
export async function handleVoiceUpload(req: Request, rateKey: string, opts: { showDetail?: boolean } = {}): Promise<NextResponse> {
  const apiKey = process.env.GEMINI_API_KEY ?? ""
  if (!apiKey) return fail(503, "disabled", "Voz desligada: falta a chave do Gemini.")

  let file: File | null = null
  let mode: VoiceMode = "order"
  try {
    const form = await req.formData()
    const value = form.get("audio")
    file = value instanceof File ? value : null
    if (form.get("mode") === "item") mode = "item"
  } catch {
    file = null
  }
  if (!file || file.size === 0) return fail(400, "empty", "Não ouvi nada. Grave de novo.")
  const mimeType = (file.type || "").split(";")[0].trim().toLowerCase()
  if (!mimeType.startsWith("audio/")) return fail(415, "type", "Esse arquivo não é áudio.")
  if (file.size > MAX_BYTES) return fail(413, "too_big", "Áudio grande demais. Fale o pedido em até 1 minuto.")
  if (!takeVoiceSlot(rateKey)) return fail(429, "rate_limited", "Muitos pedidos por voz agora. Espere uns minutos.")

  try {
    const catalog = await loadCatalog()
    const audio = Buffer.from(await file.arrayBuffer())
    const { raw, usage } = await understandOrder(audio, mimeType, catalog, apiKey, mode)
    console.info("voice-order", { who: rateKey, bytes: file.size, mode, ...usage })
    const checked = validateVoiceOrder(raw, catalog)
    const result = mode === "item" ? itemOnly(checked) : checked
    if (!result.transcript && result.items.length === 0) return fail(422, "silence", "Não ouvi nada. Grave de novo, mais perto do celular.")
    return NextResponse.json({ result, ...(opts.showDetail ? { usage } : {}) })
  } catch (e) {
    const detail = opts.showDetail && e instanceof Error ? e.message : undefined
    if (e instanceof VoiceOutputError) return fail(502, "bad_output", "Não entendi o pedido. Tente de novo ou preencha à mão.", detail)
    if (e instanceof VoiceUpstreamError) {
      console.error("voice-order", e.code, e.message)
      // Projeto do AI Studio sem crédito ou sem cobrança: falar isso, não "ocupado".
      if (/billing|prepay|pre-pay|credit|quota|exceeded your current/i.test(e.message)) {
        return fail(402, "billing", "Voz sem crédito no Google (cobrança do AI Studio). Preencha à mão.", detail)
      }
      if (e.code === "timeout") return fail(504, "timeout", "Demorou demais. Tente de novo ou preencha à mão.", detail)
      if (e.code === "busy") return fail(503, "busy", "Serviço de voz ocupado. Tente de novo em instantes.", detail)
      return fail(502, "failed", "A voz não funcionou agora. Preencha à mão.", detail)
    }
    console.error("voice-order", e)
    return fail(500, "failed", "A voz não funcionou agora. Preencha à mão.", detail)
  }
}
