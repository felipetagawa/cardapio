import { expect, test } from "vitest"
import { POST } from "@/app/api/login/route"
const req = (password: string) => new Request("http://localhost/api/login", { method: "POST", body: JSON.stringify({ password }) })
test("senha certa cria o cookie", async () => {
  const res = await POST(req("teste123"))
  expect(res.status).toBe(200)
  expect(res.headers.get("set-cookie")).toMatch(/jp_session=.*HttpOnly/i)
})
test("senha errada", async () => expect((await POST(req("errada"))).status).toBe(401))
