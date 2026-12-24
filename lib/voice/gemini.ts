import { ApiError, GoogleGenAI, ThinkingLevel, type Part } from "@google/genai"
import type { Catalog } from "@/lib/catalog"
import { buildVoicePrompt, type VoiceMode } from "./prompt"
import { CHAT_JSON_SCHEMA, SNAP_JSON_SCHEMA, VOICE_JSON_SCHEMA } from "./schema"
import { parseModelJson, VoiceOutputError } from "./validate"

// A única peça que fala com o Gemini (os testes simulam este módulo).
// Modelo conferido em aistudio.google.com/docs/models: estável, aceita áudio, saída estruturada.
// GEMINI_VOICE_MODEL troca o modelo sem mexer no código (para testar outro); sem ela, o padrão.
export const DEFAULT_VOICE_MODEL = "gemini-3.5-flash-lite"
export const voiceModel = () => process.env.GEMINI_VOICE_MODEL?.trim() || DEFAULT_VOICE_MODEL
export const VOICE_TIMEOUT_MS = 15_000

export type VoiceUsage = { promptTokens: number; outputTokens: number; totalTokens: number }

/**
 * timeout: demorou demais; busy: 429/5xx do Gemini; failed: outro erro (chave, cobrança, etc.).
 * `message` é o que o Google respondeu (status e motivo), já sem a chave.
 */
export class VoiceUpstreamError extends Error {
  constructor(public code: "timeout" | "busy" | "failed", message: string) {
    super(message)
  }
}

/** Tira a chave de qualquer texto de erro antes de mostrar ou registrar. */
export function withoutKey(text: string, apiKey: string): string {
  return apiKey ? text.split(apiKey).join("[chave]") : text
}

/** O Google manda um JSON no erro: fica "STATUS (REASON): mensagem". Se não for JSON, o texto como veio. */
function googleReason(raw: string): string {
  try {
    const err = JSON.parse(raw)?.error
    const reason = (err?.details ?? []).find((d: { reason?: string }) => d?.reason)?.reason
    if (err?.message) return `${err.status ?? ""}${reason ? ` (${reason})` : ""}: ${err.message}`.trim()
  } catch {
    // não era JSON
  }
  return `: ${raw}`
}

export function classifyGeminiError(e: unknown, apiKey = ""): VoiceUpstreamError {
  if (e instanceof VoiceUpstreamError) return e
  if (e instanceof ApiError) {
    const detail = withoutKey(`Gemini ${e.status} ${googleReason(e.message)}`, apiKey).slice(0, 600)
    if (e.status === 429 || e.status >= 500) return new VoiceUpstreamError("busy", detail)
    return new VoiceUpstreamError("failed", detail)
  }
  const name = e instanceof Error ? `${e.name} ${e.message}` : String(e)
  if (/abort|timeout|timed out/i.test(name)) return new VoiceUpstreamError("timeout", "Gemini demorou demais")
  return new VoiceUpstreamError("failed", withoutKey(name, apiKey).slice(0, 600))
}

/** Teste rápido da chave e do modelo (rota de diagnóstico): uma chamada de texto curtinha. */
export async function pingGemini(apiKey: string): Promise<{ ok: boolean; model: string; latencyMs: number; error?: string }> {
  const started = Date.now()
  try {
    const ai = new GoogleGenAI({ apiKey })
    const response = await ai.models.generateContent({
      model: voiceModel(),
      contents: "Responda apenas: ok",
      config: { maxOutputTokens: 16, thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL }, httpOptions: { timeout: VOICE_TIMEOUT_MS } },
    })
    const answer = (response.text ?? "").trim().toLowerCase()
    return { ok: answer.includes("ok"), model: voiceModel(), latencyMs: Date.now() - started, ...(answer.includes("ok") ? {} : { error: `resposta inesperada: ${answer.slice(0, 80)}` }) }
  } catch (e) {
    return { ok: false, model: voiceModel(), latencyMs: Date.now() - started, error: classifyGeminiError(e, apiKey).message }
  }
}

export type VoiceMedia = { data: Buffer; mimeType: string }

/** Um áudio (pedido falado ou só o sabor). */
export function understandOrder(
  audio: Buffer,
  mimeType: string,
  catalog: Catalog,
  apiKey: string,
  mode: VoiceMode = "order",
): Promise<{ raw: unknown; usage: VoiceUsage }> {
  return understandMedia([{ data: audio, mimeType }], catalog, apiKey, mode)
}

/** Áudio ou imagens (prints) + o prompt do modo → JSON do esquema. */
export function understandMedia(
  media: VoiceMedia[],
  catalog: Catalog,
  apiKey: string,
  mode: VoiceMode = "order",
): Promise<{ raw: unknown; usage: VoiceUsage }> {
  const parts = [
    ...media.map((m) => ({ inlineData: { mimeType: m.mimeType, data: m.data.toString("base64") } })),
    { text: buildVoicePrompt(catalog, mode) },
  ]
  return generate(parts, VOICE_JSON_SCHEMA, apiKey)
}

/** Conversa do WhatsApp em texto → JSON do esquema da conversa (lib/whatsapp/read.ts confere). */
export function understandChat(
  conversation: { de: "cliente" | "loja"; texto: string }[],
  catalog: Catalog,
  apiKey: string,
): Promise<{ raw: unknown; usage: VoiceUsage }> {
  const parts = [{ text: buildVoicePrompt(catalog, "chat") }, { text: `CONVERSA = ${JSON.stringify(conversation)}` }]
  return generate(parts, CHAT_JSON_SCHEMA, apiKey)
}

/** Print do atalho do iPhone, com o texto do print anterior quando faltou algo (lib/shortcut/read.ts confere). */
export function understandSnap(
  image: VoiceMedia,
  previousText: string | null,
  catalog: Catalog,
  apiKey: string,
): Promise<{ raw: unknown; usage: VoiceUsage }> {
  const parts = [
    { inlineData: { mimeType: image.mimeType, data: image.data.toString("base64") } },
    { text: buildVoicePrompt(catalog, "snap") },
    ...(previousText ? [{ text: `TEXTO ANTERIOR = ${JSON.stringify(previousText)}` }] : []),
  ]
  // A transcrição vai junto: a resposta é maior que a dos outros modos.
  return generate(parts, SNAP_JSON_SCHEMA, apiKey, 4096)
}

async function generate(parts: Part[], schema: unknown, apiKey: string, maxOutputTokens = 2048): Promise<{ raw: unknown; usage: VoiceUsage }> {
  const ai = new GoogleGenAI({ apiKey })
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const call = ai.models.generateContent({
      model: voiceModel(),
      contents: [{ role: "user", parts }],
      config: {
        responseMimeType: "application/json",
        responseJsonSchema: schema,
        temperature: 0,
        maxOutputTokens,
        thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
        httpOptions: { timeout: VOICE_TIMEOUT_MS },
      },
    })
    // Rede pendurada: corta por conta própria um pouco depois do tempo do SDK.
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new VoiceUpstreamError("timeout", "Gemini demorou demais")), VOICE_TIMEOUT_MS + 1_000)
    })
    const response = await Promise.race([call, deadline])
    const meta = response.usageMetadata
    return {
      raw: parseModelJson(response.text),
      usage: {
        promptTokens: meta?.promptTokenCount ?? 0,
        outputTokens: (meta?.candidatesTokenCount ?? 0) + (meta?.thoughtsTokenCount ?? 0),
        totalTokens: meta?.totalTokenCount ?? 0,
      },
    }
  } catch (e) {
    if (e instanceof VoiceOutputError) throw e
    throw classifyGeminiError(e, apiKey)
  } finally {
    clearTimeout(timer)
  }
}
