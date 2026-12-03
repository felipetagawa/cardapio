const WRITE_ONLY_API = /^\/api\/(products|categories|extras)(\/|$)/

// Diagnóstico da voz: confere o próprio token (VOICE_DIAG_TOKEN) e não tem cookie do painel.
const OWN_AUTH_API = new Set(["/api/admin/voice-order/diag"])

export function isProtected(pathname: string, method: string): "page" | "api" | null {
  if (OWN_AUTH_API.has(pathname)) return null
  if (pathname === "/admin" || pathname.startsWith("/admin/")) return "page"
  if (pathname === "/api/admin" || pathname.startsWith("/api/admin/")) return "api"
  if (method.toUpperCase() !== "GET" && WRITE_ONLY_API.test(pathname)) return "api"
  return null
}
