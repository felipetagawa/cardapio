import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { NextRequest } from "next/server"
import { GET as queue } from "@/app/api/admin/queue/route"
import { POST as poll } from "@/app/api/station/poll/route"
import { resetDevices, resetOrders, resetPrinting } from "./db"

// Quem mantém acordada a rota do print: o painel aberto e a placa da impressora.
const keepShortcutAwake = vi.fn()
vi.mock("@/lib/shortcut/awake", () => ({ keepShortcutAwake: (...args: unknown[]) => keepShortcutAwake(...args) }))
const session = vi.hoisted(() => ({ denied: null as Response | null }))
vi.mock("@/lib/auth/requireSession", () => ({ rejectWithoutSession: async () => session.denied }))
const authenticateStation = vi.hoisted(() => vi.fn())
vi.mock("@/lib/printing/station", async (original) => ({ ...(await original<object>()), authenticateStation, pollStation: async () => ({}) }))

beforeEach(async () => {
  await resetDevices()
  await resetOrders()
  await resetPrinting()
  keepShortcutAwake.mockReset().mockResolvedValue(undefined)
  authenticateStation.mockReset().mockResolvedValue({ id: 1 })
  session.denied = null
})
afterEach(() => vi.restoreAllMocks())

const pollRequest = () => new NextRequest("https://loja.test/api/station/poll", { method: "POST", body: JSON.stringify({ wantJob: true, printer: { connected: true } }) })

test("a consulta da Fila toca na rota do print, no mesmo site", async () => {
  expect((await queue(new Request("https://loja.test/api/admin/queue"))).status).toBe(200)
  expect(keepShortcutAwake).toHaveBeenCalledWith("https://loja.test")
})

test("a consulta da placa também", async () => {
  await poll(pollRequest())
  expect(keepShortcutAwake).toHaveBeenCalledWith("https://loja.test")
})

test("sem login ou sem o token da placa, não toca", async () => {
  session.denied = new Response(null, { status: 401 })
  await queue(new Request("https://loja.test/api/admin/queue"))
  authenticateStation.mockRejectedValue(new Error("token"))
  vi.spyOn(console, "error").mockImplementation(() => {})
  await poll(pollRequest())
  expect(keepShortcutAwake).not.toHaveBeenCalled()
})
