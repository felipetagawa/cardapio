import prisma from "@/lib/prisma"
import { SESSION_COOKIE, createSessionToken } from "@/lib/auth/session"

// Cookie de sessão que o `cookies()` do Next devolve nos testes. Use com:
//   vi.mock("next/headers", () => import("./session").then((m) => ({ cookies: m.testCookies })))
let token: string | undefined
/** Cookies que a rota gravou com `cookies().set` (por exemplo a renovação do prazo). */
export const setCookies: { name: string; value: string }[] = []

/** Entra como um aparelho liberado de verdade: cria o Device e assina o cookie com o id dele. */
export async function signIn(name = "Aparelho de teste", nowMs = Date.now()): Promise<string> {
  const device = await prisma.device.create({ data: { name } })
  token = await createSessionToken(device.id, process.env.SESSION_SECRET ?? "", nowMs)
  return device.id
}

/** Usa um cookie já pronto (por exemplo o que o login devolveu). */
export function useToken(value: string | undefined): void {
  token = value
}

export function currentToken(): string | undefined {
  return token
}

export function signOut(): void {
  token = undefined
  setCookies.length = 0
}

export function testCookies() {
  return {
    get: (name: string) => (name === SESSION_COOKIE && token ? { name, value: token } : undefined),
    set: (name: string | { name: string; value: string }, value?: string) => {
      const cookie = typeof name === "string" ? { name, value: value ?? "" } : { name: name.name, value: name.value }
      setCookies.push(cookie)
    },
  }
}
