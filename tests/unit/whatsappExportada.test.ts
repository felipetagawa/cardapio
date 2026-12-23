import { expect, test } from "vitest"
import { parseExport } from "@/tools/whatsapp/exportada"

const short = (raw: string) => parseExport(raw, "Japa Pastel").map((chat) => chat.map((m) => `${m.from}${m.media ? "*" : ""}: ${m.text}`))

test("iPhone: marcas invisíveis, aviso do WhatsApp, linha quebrada e mídia", () => {
  const raw = [
    "[20/12/2026, 19:03:11] Maria: \u200eAs mensagens são protegidas com a criptografia de ponta a ponta.",
    "[20/12/2026, 19:03:12] Maria: 2 de pizza",
    "rua sete de setembro: 115",
    "\u200e[20/12/2026, 19:04:00] Maria: \u200eáudio ocultado",
    "[20/12/2026, 19:05:00] Japa Pastel: anotado",
  ].join("\r\n")
  expect(short(raw)[0].slice(1)).toEqual(["client: 2 de pizza\nrua sete de setembro: 115", "client*: [áudio, foto ou arquivo]", "shop: anotado"])
})

test("Android e Web: aviso sem autor fica de fora, e outro dia é outro pedido", () => {
  const raw = [
    "18/12/2026 19:00 - As mensagens e ligações são protegidas. Toque para saber mais.",
    "18/12/2026 19:03 - Maria: 1 de frango",
    "18/12/2026 19:04 - Japa Pastel: anotado",
    "19/12/26, 20:10 - Maria: oi",
    "19/12/26, 20:10 - Maria: <Mídia oculta>",
  ].join("\n")
  expect(short(raw)).toEqual([["client: 1 de frango", "shop: anotado"], ["client: oi", "client*: [áudio, foto ou arquivo]"]])
})
