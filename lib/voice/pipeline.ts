import { NextResponse } from "next/server"
import { loadCatalog } from "@/lib/catalog"
import { understandMedia, understandOrder, voiceModel, VoiceUpstreamError, type VoiceMedia } from "./gemini"
import { takeVoiceSlot } from "./rateLimit"
import type { VoiceMode } from "./prompt"
import { itemOnly, validateVoiceOrder, VoiceOutputError } from "./validate"

const MAX_BYTES = 2 * 1024 * 1024
/** Prints: o navegador já reduz cada imagem (~1600 px, JPEG); isto é só o teto. */
export const MAX_PRINTS = 3
export const MAX_PRINT_BYTES = 3 * 1024 * 1024
const MAX_PRINT_TOTAL = 4 * 1024 * 1024
export const PRINT_TYPES = ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"]

const fail = (status: number, code: string, error: string, detail?: string) =>
  NextResponse.json({ code, error, ...(detail ? { detail } : {}) }, { status })

export const mimeOf = (file: File) => (file.type || "").split(";")[0].trim().toLowerCase()

type Opts = { showDetail?: boolean }

/**
 * Áudio enviado (campo "audio") → pedido conferido contra o cardápio. Campo "mode" = "item": o áudio
 * é só um sabor ("Falar o sabor" no card) e a resposta traz só itens. Não grava nada e não guarda o
 * áudio. `showDetail` (só no diagnóstico) inclui a resposta do Google nos erros, sem a chave.
 */
export async function handleVoiceUpload(req: Request, rateKey: string, opts: Opts = {}): Promise<NextResponse> {
  const started = Date.now()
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
  const mimeType = mimeOf(file)
  if (!mimeType.startsWith("audio/")) return fail(415, "type", "Esse arquivo não é áudio.")
  if (file.size > MAX_BYTES) return fail(413, "too_big", "Áudio grande demais. Fale o pedido em até 1 minuto.")
  if (!takeVoiceSlot(rateKey)) return fail(429, "rate_limited", "Muitos pedidos por voz agora. Espere uns minutos.")

  const audio = Buffer.from(await file.arrayBuffer())
  return understandAndCheck({
    rateKey,
    mode,
    started,
    readMs: Date.now() - started,
    files: 1,
    bytes: file.size,
    opts,
    call: (catalog) => understandOrder(audio, mimeType, catalog, apiKey, mode),
  })
}

/**
 * Prints de conversa do WhatsApp (campo "images", 1 a 3) → pedido conferido, como a voz. Mesmo limite
 * de pedidos da voz. As imagens não são guardadas.
 */
export async function handlePrintUpload(req: Request, rateKey: string, opts: Opts = {}): Promise<NextResponse> {
  const started = Date.now()
  const apiKey = process.env.GEMINI_API_KEY ?? ""
  if (!apiKey) return fail(503, "disabled", "Leitura desligada: falta a chave do Gemini.")

  let files: File[] = []
  try {
    files = (await req.formData()).getAll("images").filter((v): v is File => v instanceof File && v.size > 0)
  } catch {
    files = []
  }
  if (files.length === 0) return fail(400, "empty", "Escolha o print da conversa.")
  if (files.length > MAX_PRINTS) return fail(400, "too_many", `No máximo ${MAX_PRINTS} prints por vez.`)
  if (files.some((f) => !PRINT_TYPES.includes(mimeOf(f)))) return fail(415, "type", "Esse arquivo não é imagem.")
  const total = files.reduce((s, f) => s + f.size, 0)
  if (files.some((f) => f.size > MAX_PRINT_BYTES) || total > MAX_PRINT_TOTAL) {
    return fail(413, "too_big", "Imagem grande demais. Tente um print só da conversa.")
  }
  if (!takeVoiceSlot(rateKey)) return fail(429, "rate_limited", "Muitos pedidos lidos agora. Espere uns minutos.")

  const media: VoiceMedia[] = await Promise.all(
    files.map(async (f) => ({ data: Buffer.from(await f.arrayBuffer()), mimeType: mimeOf(f) }))
  )
  return understandAndCheck({
    rateKey,
    mode: "print",
    started,
    readMs: Date.now() - started,
    files: files.length,
    bytes: total,
    opts,
    call: (catalog) => understandMedia(media, catalog, apiKey, "print"),
  })
}

type Run = {
  rateKey: string
  mode: VoiceMode
  started: number
  readMs: number
  files: number
  bytes: number
  opts: Opts
  call: (catalog: Awaited<ReturnType<typeof loadCatalog>>) => ReturnType<typeof understandMedia>
}

// Gemini → conferência → resposta. O log leva só tamanhos, tempos (ms) e o modelo: nada do pedido.
async function understandAndCheck(run: Run): Promise<NextResponse> {
  const { opts, mode } = run
  try {
    const catalog = await loadCatalog()
    const geminiStart = Date.now()
    const { raw, usage } = await run.call(catalog)
    const geminiMs = Date.now() - geminiStart
    const checkStart = Date.now()
    const checked = validateVoiceOrder(raw, catalog)
    const result = mode === "item" ? itemOnly(checked) : checked
    const checkMs = Date.now() - checkStart
    console.info("voice-order", {
      who: run.rateKey,
      mode,
      model: voiceModel(),
      files: run.files,
      bytes: run.bytes,
      readMs: run.readMs,
      geminiMs,
      checkMs,
      totalMs: Date.now() - run.started,
      ...usage,
    })
    if (!result.transcript && result.items.length === 0) {
      return mode === "print"
        ? fail(422, "silence", "Não achei pedido nesse print. Confira a imagem ou preencha à mão.")
        : fail(422, "silence", "Não ouvi nada. Grave de novo, mais perto do celular.")
    }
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
