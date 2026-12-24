import { beforeEach, expect, test, vi } from "vitest"
import prisma from "@/lib/prisma"
import { GET as listDevices } from "@/app/api/admin/devices/route"
import { DELETE as removeKey, POST as createKey } from "@/app/api/admin/shortcut-key/route"
import { revokeDevice } from "@/lib/auth/devices"
import { authenticateShortcut, createShortcutKey, revokeShortcutKey } from "@/lib/shortcut/keys"
import { resetDevices } from "./db"
import { signIn, signOut } from "./session"

vi.mock("next/headers", () => import("./session").then((m) => ({ cookies: m.testCookies })))

const request = (method: string, query = "") => new Request(`http://localhost/api/admin/shortcut-key${query}`, { method })
const bearer = (key: string) => `Bearer ${key}`
const device = () => prisma.device.create({ data: { name: "Celular do atalho" } })

beforeEach(async () => {
  signOut()
  await resetDevices()
})

test("a chave criada autentica o aparelho e grava o último uso", async () => {
  const { id } = await device()
  const key = await createShortcutKey(id)
  expect(key).toMatch(/^[A-Za-z0-9_-]{43}$/)
  const now = new Date("2026-12-24T21:00:00Z")
  expect(await authenticateShortcut(bearer(key), now)).toEqual({ deviceId: id })
  expect((await prisma.shortcutKey.findFirstOrThrow()).lastUsedAt).toEqual(now)
})

test("o banco não guarda o texto da chave", async () => {
  const { id } = await device()
  const key = await createShortcutKey(id)
  expect(JSON.stringify(await prisma.shortcutKey.findMany())).not.toContain(key)
})

test("criar outra derruba a primeira", async () => {
  const { id } = await device()
  const first = await createShortcutKey(id)
  const second = await createShortcutKey(id)
  expect(await authenticateShortcut(bearer(first))).toBeNull()
  expect(await authenticateShortcut(bearer(second))).toEqual({ deviceId: id })
})

test("remover o aparelho derruba a chave na hora", async () => {
  const { id } = await device()
  const key = await createShortcutKey(id)
  await revokeDevice(id)
  expect(await authenticateShortcut(bearer(key))).toBeNull()
})

test("desligar o atalho derruba só a chave", async () => {
  const { id } = await device()
  const key = await createShortcutKey(id)
  expect(await revokeShortcutKey(id)).toBe(true)
  expect(await revokeShortcutKey(id)).toBe(false)
  expect(await authenticateShortcut(bearer(key))).toBeNull()
  expect((await prisma.device.findUniqueOrThrow({ where: { id } })).revokedAt).toBeNull()
})

test("sem chave, cabeçalho torto ou chave inventada: nada", async () => {
  const key = await createShortcutKey((await device()).id)
  for (const header of [null, "", "Bearer ", key, `Basic ${key}`, `Bearer ${key} x`, "Bearer inventada"]) {
    expect(await authenticateShortcut(header)).toBeNull()
  }
})

test("as rotas sem sessão dão 401", async () => {
  expect((await createKey(request("POST"))).status).toBe(401)
  expect((await removeKey(request("DELETE", "?deviceId=x"))).status).toBe(401)
  expect(await prisma.shortcutKey.count()).toBe(0)
})

test("pelo painel: cria para o aparelho da sessão, aparece na lista e desliga", async () => {
  const me = await signIn("Celular do Felipe")
  const res = await createKey(request("POST"))
  expect([res.status, res.headers.get("Cache-Control")]).toEqual([201, "no-store"])
  const { key } = await res.json()
  expect(await authenticateShortcut(bearer(key))).toEqual({ deviceId: me })

  const shortcuts = async () => (await (await listDevices(request("GET"))).json()).devices.map((d: { name: string; shortcut: boolean }) => [d.name, d.shortcut])
  await device()
  expect(await shortcuts()).toEqual([["Celular do Felipe", true], ["Celular do atalho", false]])

  expect(await (await removeKey(request("DELETE", `?deviceId=${me}`))).json()).toEqual({ ok: true })
  expect(await shortcuts()).toEqual([["Celular do Felipe", false], ["Celular do atalho", false]])
  expect((await removeKey(request("DELETE"))).status).toBe(400)
})
