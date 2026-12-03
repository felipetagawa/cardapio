import { afterEach, expect, test, vi } from "vitest"
import { ApiError } from "@google/genai"
import { diagTokenOk } from "@/lib/voice/diag"
import { classifyGeminiError, withoutKey } from "@/lib/voice/gemini"

afterEach(() => vi.unstubAllEnvs())
const req = (token?: string) => new Request("http://localhost/x", { headers: token ? { "x-diag-token": token } : {} })

test("token de diagnóstico: só com a variável definida e o valor certo", () => {
  vi.stubEnv("VOICE_DIAG_TOKEN", "")
  expect(diagTokenOk(req("qualquer"))).toBe(false)
  vi.stubEnv("VOICE_DIAG_TOKEN", "segredo-de-teste")
  expect(diagTokenOk(req())).toBe(false)
  expect(diagTokenOk(req("segredo-de-test"))).toBe(false)
  expect(diagTokenOk(req("segredo-de-teste-mais-longo"))).toBe(false)
  expect(diagTokenOk(req("segredo-de-teste"))).toBe(true)
})

test("erro do Google: status e motivo, nunca a chave", () => {
  const key = "AIzaTESTEchave123"
  expect(withoutKey(`falhou com key=${key}`, key)).toBe("falhou com key=[chave]")
  const billing = classifyGeminiError(new ApiError({ status: 429, message: `{"error":{"message":"Your prepayment credits are depleted. key ${key}","status":"RESOURCE_EXHAUSTED"}}` }), key)
  expect(billing.code).toBe("busy")
  expect(billing.message).toContain("Gemini 429")
  expect(billing.message).toContain("prepayment")
  expect(billing.message).not.toContain(key)
  expect(classifyGeminiError(new ApiError({ status: 403, message: "API key not valid" }), key).code).toBe("failed")
  expect(classifyGeminiError(new Error("The operation was aborted due to timeout")).code).toBe("timeout")
})

test("erro do Google em JSON vira 'STATUS (REASON): mensagem'", () => {
  const raw = JSON.stringify({ error: { code: 400, message: "API key not valid.", status: "INVALID_ARGUMENT", details: [{ reason: "API_KEY_INVALID" }] } })
  expect(classifyGeminiError(new ApiError({ status: 400, message: raw })).message).toBe("Gemini 400 INVALID_ARGUMENT (API_KEY_INVALID): API key not valid.")
})
