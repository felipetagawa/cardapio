const FALLBACK = "/admin"

/** Returns a same-origin path under /admin from the `next` query value, or "/admin". */
export function safeNextPath(next: string | null, origin: string): string {
  if (!next) return FALLBACK
  try {
    const url = new URL(next, origin)
    const inAdmin = url.pathname === "/admin" || url.pathname.startsWith("/admin/")
    return url.origin === origin && inAdmin ? url.pathname + url.search : FALLBACK
  } catch {
    return FALLBACK
  }
}
