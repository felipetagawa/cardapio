import { expect, test, vi } from "vitest"
import { POST } from "@/app/api/atalho/print/route"
import prisma from "@/lib/prisma"
import { createShortcutKey } from "@/lib/shortcut/keys"
import { NOTICE } from "@/lib/shortcut/notice"
import { listHeld } from "@/lib/shortcut/panel"
import { resetDevices } from "./db"

// Com o processamento de verdade: sem a chave do Gemini o print fica marcado como não lido.
test("sem GEMINI_API_KEY: o print recebido aparece na faixa como não lido", async () => {
  await resetDevices()
  await prisma.shortcutRead.deleteMany()
  vi.stubEnv("GEMINI_API_KEY", "")
  vi.spyOn(console, "error").mockImplementation(() => {})
  const { id } = await prisma.device.create({ data: { name: "Celular do atalho" } })
  const form = new FormData()
  form.append("images", new File([new Uint8Array(100)], "print.jpg", { type: "image/jpeg" }))
  const res = await POST(new Request("http://localhost/api/atalho/print", { method: "POST", body: form, headers: { authorization: `Bearer ${await createShortcutKey(id)}` } }))
  expect(await res.text()).toBe(NOTICE.received)
  await vi.waitFor(async () => expect(await listHeld(new Date())).toMatchObject([{ failed: true }]))
  vi.unstubAllEnvs()
})
