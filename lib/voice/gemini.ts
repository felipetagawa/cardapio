import { ApiError, GoogleGenAI, ThinkingLevel } from "@google/genai"
import type { Catalog } from "@/lib/catalog"
import { buildVoicePrompt } from "./prompt"
import { VOICE_JSON_SCHEMA } from "./schema"
import { parseModelJson, VoiceOutputError } from "./validate"

// A única peça que fala com o Gemini (os testes simulam este módulo).
// Modelo conferido em aistudio.google.com/docs/models: estável, aceita áudio, saída estruturada.
export const VOICE_MODEL = "gemini-3.5-flash-lite"
export const VOICE_TIMEOUT_MS = 15_000

export type VoiceUsage = { promptTokens: number; outputTokens: number; totalTokens: number }

/** timeout: demorou demais; busy: 429/5xx do Gemini; failed: outro erro (chave inválida, etc.). */
export class VoiceUpstreamError extends Error {
  constructor(public code: "timeout" | "busy" | "failed", message: string) {
    super(message)
  }
}

function classify(e: unknown): VoiceUpstreamError {
  if (e instanceof VoiceUpstreamError) return e
  if (e instanceof ApiError) {
    if (e.status === 429 || e.status >= 500) return new VoiceUpstreamError("busy", `Gemini ${e.status}`)
    return new VoiceUpstreamError("failed", `Gemini ${e.status}: ${e.message}`)
  }
  const name = e instanceof Error ? `${e.name} ${e.message}` : String(e)
  if (/abort|timeout|timed out/i.test(name)) return new VoiceUpstreamError("timeout", "Gemini demorou demais")
  return new VoiceUpstreamError("failed", name)
}

export async function understandOrder(
  audio: Buffer,
  mimeType: string,
  catalog: Catalog,
  apiKey: string,
): Promise<{ raw: unknown; usage: VoiceUsage }> {
  const ai = new GoogleGenAI({ apiKey })
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const call = ai.models.generateContent({
      model: VOICE_MODEL,
      contents: [
        {
          role: "user",
          parts: [{ inlineData: { mimeType, data: audio.toString("base64") } }, { text: buildVoicePrompt(catalog) }],
        },
      ],
      config: {
        responseMimeType: "application/json",
        responseJsonSchema: VOICE_JSON_SCHEMA,
        temperature: 0,
        maxOutputTokens: 2048,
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
    throw classify(e)
  } finally {
    clearTimeout(timer)
  }
}
