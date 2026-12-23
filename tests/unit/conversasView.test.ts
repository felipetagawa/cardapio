import { expect, test } from "vitest"
import { buttons, describe as describeState, shownPhone } from "@/app/admin/conversas/view"
import type { ConversationDetail } from "@/lib/whatsapp/panel"

const order = (missing: string[] = []) => ({ missing }) as unknown as ConversationDetail["order"]

test("lançar direto só com o pedido completo e já lido", () => {
  expect(buttons({ state: "READY", order: order() })).toEqual({ launch: true, edit: true, dismiss: true, reread: false })
  expect(buttons({ state: "NEEDS_YOU", order: order() })).toEqual({ launch: true, edit: true, dismiss: true, reread: true })
  expect(buttons({ state: "ASKING", order: order(["Qual o endereço?"]) }).launch).toBe(false)
  expect(buttons({ state: "READING", order: order() })).toEqual({ launch: false, edit: false, dismiss: true, reread: false })
  expect(buttons({ state: "DONE", order: null })).toEqual({ launch: false, edit: false, dismiss: false, reread: false })
})

test("etiqueta e frase de cada situação", () => {
  const c = { state: "READY", reason: null, question: null, orderNumber: null } as const
  expect(describeState(c, true).text).toBe("Mandei o resumo. Falta confirmar.")
  expect(describeState(c, false).text).toBe("Confira e lance.")
  expect(describeState({ ...c, reason: "O cliente já disse sim." }, true).text).toBe("O cliente já disse sim.")
  expect(describeState({ ...c, state: "NEEDS_YOU", reason: "Quer cancelar." }, false)).toMatchObject({ tone: "act", text: "Quer cancelar." })
  expect(describeState({ ...c, state: "DONE", orderNumber: 7 }, false).label).toBe("Pedido #7")
})

test("telefone como a pessoa escreve", () => {
  expect(shownPhone("5517999990000")).toBe("(17) 99999-0000")
  expect(shownPhone("551732450000")).toBe("(17) 3245-0000")
  expect(shownPhone(null)).toBeNull()
})
