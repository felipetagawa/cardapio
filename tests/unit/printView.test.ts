// tests/unit/printView.test.ts
import { describe, expect, test } from "vitest"
import {
  canReuseCode,
  codeMinutesLeft,
  justPaired,
  lastSeenText,
  printBadge,
  printButton,
  printerSentence,
} from "@/lib/printing/view"
import type { PrinterStatus } from "@/lib/printing/admin"
import type { QueueOrder } from "@/lib/orders/types"

const printer = (over: Partial<PrinterStatus> = {}): PrinterStatus => ({
  configured: true, online: true, printerConnected: true, printerState: "ok", lastSeenAt: "2026-11-30T22:00:00.000Z",
  firmware: "1.0.0", autoPrint: true, snapAutoLaunch: true, problem: null, waiting: 0, pairedAt: "2026-11-30T21:50:00.000Z", ...over,
})
const noStation = printer({
  configured: false, online: false, printerConnected: false, printerState: null, lastSeenAt: null, firmware: null, pairedAt: null,
})
const job = (status: NonNullable<QueueOrder["print"]>["status"]): QueueOrder["print"] => ({ status, kind: "NEW", manual: false, reason: null })
type Card = Pick<QueueOrder, "stage" | "print" | "printed">
// Cartão na fila; "printed" segue o trabalho, como no servidor quando nada mudou depois do papel.
const card = (print: QueueOrder["print"], over: Partial<Card> = {}): Card => ({
  stage: "QUEUED", print, printed: print?.status === "PRINTED", ...over,
})

describe("printBadge", () => {
  test("sem estação e sem trabalho: nada aparece no cartão", () => {
    expect(printBadge(card(null), null)).toBeNull()
    expect(printBadge(card(null), noStation)).toBeNull()
  })
  test("estação configurada e nenhum trabalho: Não impresso", () => {
    expect(printBadge(card(null), printer())).toEqual({ label: "Não impresso", tone: "muted", actions: [] })
  })
  test("esperando com a estação no ar: Na fila de impressão", () => {
    expect(printBadge(card(job("PENDING")), printer())).toEqual({ label: "Na fila de impressão", tone: "info", actions: [] })
  })
  test("esperando sem estação ou com a estação fora do ar: Esperando a estação", () => {
    const waiting = { label: "Esperando a estação", tone: "warn", actions: [] }
    expect(printBadge(card(job("PENDING")), null)).toEqual(waiting)
    expect(printBadge(card(job("PENDING")), noStation)).toEqual(waiting)
    expect(printBadge(card(job("PENDING")), printer({ online: false, problem: "A estação está sem internet desde 19:00" }))).toEqual(waiting)
  })
  test("imprimindo", () => {
    expect(printBadge(card(job("PRINTING")), printer())).toEqual({ label: "Imprimindo…", tone: "info", actions: [] })
  })
  test("impresso", () => {
    expect(printBadge(card(job("PRINTED")), printer())).toEqual({ label: "Impresso", tone: "ok", actions: [] })
  })
  test("conferir o cupom tem Já saiu e Imprimir de novo", () => {
    expect(printBadge(card(job("CHECK")), printer())).toEqual({ label: "Conferir o cupom", tone: "warn", actions: ["confirm", "retry"] })
  })
  test("não imprimiu tem Tentar de novo", () => {
    expect(printBadge(card(job("FAILED")), printer())).toEqual({ label: "Não imprimiu", tone: "error", actions: ["retry"] })
  })
  test("trabalho que sobrou sem estação continua aparecendo", () => {
    expect(printBadge(card(job("CHECK")), noStation)?.label).toBe("Conferir o cupom")
  })
  test("papel de antes de uma mudança que não saiu de novo: Impresso antes da mudança", () => {
    const before = { label: "Impresso antes da mudança", tone: "warn", actions: [] }
    expect(printBadge(card(job("PRINTED"), { printed: false }), printer())).toEqual(before)
    expect(printBadge(card(job("PRINTED"), { printed: false }), noStation)).toEqual(before)
  })
  test("rascunho sem trabalho não fala de impressão, mesmo com estação", () => {
    expect(printBadge(card(null, { stage: "DRAFT" }), printer())).toBeNull()
  })
  test("rascunho com trabalho que sobrou continua mostrando o trabalho", () => {
    expect(printBadge(card(job("CHECK"), { stage: "DRAFT" }), printer())?.label).toBe("Conferir o cupom")
  })
})

describe("printButton", () => {
  test("com estação, o cartão tem Imprimir", () => {
    expect(printButton(card(null), printer())).toBe(true)
    expect(printButton(card(job("PRINTED")), printer())).toBe(true)
  })
  test("sem estação, não tem", () => {
    expect(printButton(card(null), null)).toBe(false)
    expect(printButton(card(job("CHECK")), noStation)).toBe(false)
  })
  test("rascunho sem trabalho não tem Imprimir; com trabalho, tem", () => {
    expect(printButton(card(null, { stage: "DRAFT" }), printer())).toBe(false)
    expect(printButton(card(job("PRINTED"), { stage: "DRAFT" }), printer())).toBe(true)
  })
})

describe("printerSentence", () => {
  test("nenhuma estação", () => {
    expect(printerSentence(null)).toEqual({ text: "Nenhuma estação configurada", tone: "warn" })
    expect(printerSentence(noStation)).toEqual({ text: "Nenhuma estação configurada", tone: "warn" })
  })
  test("problema aparece como erro", () => {
    expect(printerSentence(printer({ printerState: "paper_out", problem: "Impressora sem papel" }))).toEqual({
      text: "Impressora sem papel",
      tone: "error",
    })
  })
  test("tudo certo, imprimindo sozinho", () => {
    expect(printerSentence(printer())).toEqual({ text: "Tudo certo. Imprimindo sozinho.", tone: "ok" })
  })
  test("tudo certo, mas com a impressão automática desligada", () => {
    expect(printerSentence(printer({ autoPrint: false }))).toEqual({ text: "Tudo certo. Impressão automática desligada.", tone: "warn" })
  })
})

describe("codeMinutesLeft", () => {
  const expiresAt = "2026-11-30T22:10:00.000Z"
  const at = (iso: string) => Date.parse(iso)
  test("arredonda para cima: código novo vale 10 min", () => {
    expect(codeMinutesLeft(expiresAt, at("2026-11-30T22:00:00.000Z"))).toBe(10)
    expect(codeMinutesLeft(expiresAt, at("2026-11-30T22:00:01.000Z"))).toBe(10)
  })
  test("último minuto ainda mostra 1", () => {
    expect(codeMinutesLeft(expiresAt, at("2026-11-30T22:09:59.000Z"))).toBe(1)
  })
  test("vencido dá 0", () => {
    expect(codeMinutesLeft(expiresAt, at("2026-11-30T22:10:00.000Z"))).toBe(0)
    expect(codeMinutesLeft(expiresAt, at("2026-11-30T23:00:00.000Z"))).toBe(0)
  })
})

describe("justPaired", () => {
  const issuedAt = "2026-11-30T21:45:00.000Z"
  test("estação pareada depois do código e no ar: acabou de conectar", () => {
    expect(justPaired(printer({ pairedAt: "2026-11-30T21:46:00.000Z" }), issuedAt)).toBe(true)
  })
  test("estação antiga, pareada antes do código, não conta", () => {
    expect(justPaired(printer({ pairedAt: "2026-11-30T21:00:00.000Z" }), issuedAt)).toBe(false)
  })
  test("pareada depois do código mas ainda sem sinal: espera", () => {
    expect(justPaired(printer({ pairedAt: "2026-11-30T21:46:00.000Z", online: false }), issuedAt)).toBe(false)
  })
  test("sem estação, sem código ou sem data de pareamento: não", () => {
    expect(justPaired(null, issuedAt)).toBe(false)
    expect(justPaired(noStation, issuedAt)).toBe(false)
    expect(justPaired(printer(), null)).toBe(false)
    expect(justPaired(printer({ pairedAt: null }), issuedAt)).toBe(false)
  })
})

describe("lastSeenText", () => {
  // 19:00 em São Paulo
  const seen = "2026-11-30T22:00:00.000Z"
  test("hoje: só a hora", () => {
    expect(lastSeenText(seen, Date.parse("2026-11-30T23:30:00.000Z"))).toBe("19:00")
  })
  test("outro dia: dia e hora", () => {
    expect(lastSeenText(seen, Date.parse("2026-12-01T13:00:00.000Z"))).toBe("30/11 às 19:00")
  })
  test("o dia é o de São Paulo, não o de Greenwich", () => {
    // 23:30 do dia 30 em São Paulo (já dia 1 em UTC), visto às 00:30 do dia 1
    expect(lastSeenText("2026-12-01T02:30:00.000Z", Date.parse("2026-12-01T03:30:00.000Z"))).toBe("30/11 às 23:30")
    expect(lastSeenText("2026-12-01T02:30:00.000Z", Date.parse("2026-12-01T02:45:00.000Z"))).toBe("23:30")
  })
  test("sem relógio ainda (antes de montar): só a hora", () => {
    expect(lastSeenText(seen, null)).toBe("19:00")
  })
})

describe("canReuseCode", () => {
  const code = { issuedAt: "2026-11-30T22:00:00.000Z", expiresAt: "2026-11-30T22:10:00.000Z" }
  const at = Date.parse("2026-11-30T22:05:00.000Z")
  test("código guardado e ainda valendo volta para a tela", () => {
    expect(canReuseCode(code, null, at)).toBe(true)
    expect(canReuseCode(code, "2026-11-30T21:00:00.000Z", at)).toBe(true)
  })
  test("vencido: pede outro", () => {
    expect(canReuseCode(code, null, Date.parse("2026-11-30T22:10:00.000Z"))).toBe(false)
  })
  test("uma estação foi pareada depois dele: já foi usado, pede outro", () => {
    expect(canReuseCode(code, "2026-11-30T22:03:00.000Z", at)).toBe(false)
  })
})
