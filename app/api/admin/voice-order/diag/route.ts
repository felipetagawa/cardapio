import { NextResponse } from "next/server"
import { diagTokenOk } from "@/lib/voice/diag"
import { pingGemini } from "@/lib/voice/gemini"
import { handleVoiceUpload } from "@/lib/voice/pipeline"

export const dynamic = "force-dynamic"
export const maxDuration = 30

// Diagnóstico da voz em produção, sem sessão do painel: só com o cabeçalho x-diag-token igual a
// VOICE_DIAG_TOKEN. Sem essa variável, a rota não existe na prática (404). O middleware deixa
// esta rota passar (lib/auth/protect.ts) porque ela confere o token aqui.
const notFound = () => NextResponse.json({ error: "Não encontrado" }, { status: 404 })

/** GET: a chave e o modelo respondem? {ok, model, latencyMs, error?} — error é o que o Google disse. */
export async function GET(req: Request) {
  if (!diagTokenOk(req)) return notFound()
  const apiKey = process.env.GEMINI_API_KEY ?? ""
  if (!apiKey) return NextResponse.json({ ok: false, model: null, latencyMs: 0, error: "GEMINI_API_KEY não definida" }, { status: 503 })
  const result = await pingGemini(apiKey)
  return NextResponse.json(result, { status: result.ok ? 200 : 502 })
}

/** POST: o caminho inteiro (Gemini + conferência) num áudio enviado; o mesmo resultado do painel. */
export async function POST(req: Request) {
  if (!diagTokenOk(req)) return notFound()
  return handleVoiceUpload(req, "diag", { showDetail: true })
}
