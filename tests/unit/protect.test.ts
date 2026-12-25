import { expect, test } from "vitest"
import { isProtected } from "@/lib/auth/protect"
test.each([
  ["/admin", "GET", "page"],
  ["/admin/saida", "GET", "page"],
  ["/api/admin/queue", "GET", "api"],
  ["/api/products/3", "DELETE", "api"],
  ["/api/products", "GET", null],
  ["/api/orders", "POST", null],
  ["/login", "GET", null],
  ["/api/login", "POST", null],
  // A estação de impressão não tem cookie: cada rota confere o token dela.
  ["/api/station/poll", "POST", null],
  ["/api/station/pair", "POST", null],
  // O atalho do iPhone também não: a rota confere a chave do aparelho.
  ["/api/atalho/print", "POST", null],
  // O toque que mantém a rota acordada.
  ["/api/atalho/print", "GET", null],
  ["/", "GET", null],
  // Diagnóstico da voz confere o próprio token; a rota de voz do painel continua protegida.
  ["/api/admin/voice-order/diag", "POST", null],
  ["/api/admin/voice-order", "POST", "api"],
])("%s %s → %s", (path, method, out) => expect(isProtected(path, method)).toBe(out))
