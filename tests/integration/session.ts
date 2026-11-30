import { SESSION_COOKIE, createSessionToken } from "@/lib/auth/session"

// Cookie de sessão que o `cookies()` do Next devolve nos testes. Use com:
//   vi.mock("next/headers", () => import("./session").then((m) => ({ cookies: m.testCookies })))
let token: string | undefined

/** Entra como o painel entraria: um token assinado com o SESSION_SECRET de teste. */
export async function signIn(): Promise<void> {
  token = await createSessionToken(process.env.SESSION_SECRET ?? "", Date.now())
}

export function signOut(): void {
  token = undefined
}

export function testCookies() {
  return {
    get: (name: string) => (name === SESSION_COOKIE && token ? { name, value: token } : undefined),
  }
}
