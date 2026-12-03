import { createHash, timingSafeEqual } from "node:crypto"

// Acesso de diagnóstico à voz sem sessão do painel, para testar a chave do Gemini em produção.
// Só vale com VOICE_DIAG_TOKEN definido (e é para ser removido depois do teste).
export const DIAG_HEADER = "x-diag-token"

const digest = (s: string) => createHash("sha256").update(s).digest()

export function diagTokenOk(req: Request): boolean {
  const expected = process.env.VOICE_DIAG_TOKEN ?? ""
  if (!expected) return false
  const given = req.headers.get(DIAG_HEADER) ?? ""
  if (!given) return false
  // Compara os resumos (mesmo tamanho), em tempo constante.
  return timingSafeEqual(digest(given), digest(expected))
}
