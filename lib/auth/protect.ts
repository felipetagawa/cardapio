const WRITE_ONLY_API = /^\/api\/(products|categories|extras)(\/|$)/

export function isProtected(pathname: string, method: string): "page" | "api" | null {
  if (pathname === "/admin" || pathname.startsWith("/admin/")) return "page"
  if (pathname === "/api/admin" || pathname.startsWith("/api/admin/")) return "api"
  if (method.toUpperCase() !== "GET" && WRITE_ONLY_API.test(pathname)) return "api"
  return null
}
