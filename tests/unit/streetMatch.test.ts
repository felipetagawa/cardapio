import { describe, expect, test } from "vitest"
import { CITY_STREETS, matchStreet, soundKey, streetFullName } from "@/lib/maps/streetMatch"

/** A rua que vai pro campo (forte) ou a 1ª opção do "É uma destas?" (fraco). */
const best = (m: ReturnType<typeof matchStreet>) =>
  m.status === "strong" ? streetFullName(m.street) : m.status === "weak" ? streetFullName(m.options[0]) : null
const full = (m: ReturnType<typeof matchStreet>) =>
  m.status === "strong" ? streetFullName(m.street) : m.status === "weak" ? m.options.map(streetFullName) : null

describe("soundKey", () => {
  test("trocas de som comuns viram a mesma coisa", () => {
    expect(soundKey("Marquês")).toBe(soundKey("Marques"))
    expect(soundKey("Celeste")).toBe(soundKey("Seleste"))
    expect(soundKey("Hilário")).toBe(soundKey("Ilario"))
    expect(soundKey("Marchese")).not.toBe(soundKey("Marques")) // parecidos, não iguais: quem decide é a nota
  })
})

describe("matchStreet com as ruas da cidade", () => {
  test("lista tem a rua do caso real e quase todas são Rua/Avenida", () => {
    expect(CITY_STREETS.length).toBeGreaterThan(300)
    expect(CITY_STREETS.map(streetFullName)).toContain("Rua Marchese Celeste Manfre")
  })

  test("caso real: 'Marquês de Celeste Manfredi' chega em Marchese Celeste Manfre (1ª e única opção)", () => {
    const m = matchStreet("Rua Marquês de Celeste Manfredi", CITY_STREETS)
    // Duas palavras só parecidas (Marquês × Marchese, Manfredi × Manfre): pergunta em vez de trocar.
    expect(m.status).toBe("weak")
    expect(full(m)).toEqual(["Rua Marchese Celeste Manfre"])
  })

  test("uma palavra só parecida: troca sozinha", () => {
    const m = matchStreet("Rua Marchese Celeste Manfredi", CITY_STREETS)
    expect(m).toMatchObject({ status: "strong", changed: true })
    expect(full(m)).toBe("Rua Marchese Celeste Manfre")
    expect(full(matchStreet("Rua Marquês Celeste Manfre", CITY_STREETS))).toBe("Rua Marchese Celeste Manfre")
  })

  test("rua certa: forte, sem mudança (só acento e maiúscula)", () => {
    const m = matchStreet("rua sete de setembro", CITY_STREETS)
    expect(full(m)).toBe("Rua Sete de Setembro")
    expect(m.status === "strong" && m.changed).toBe(false)
    expect(matchStreet("Avenida Sao Paulo", CITY_STREETS)).toMatchObject({ status: "strong", changed: false })
  })

  test("número falado por extenso ou em algarismo", () => {
    expect(full(matchStreet("Rua Vinte e Um de Abril", CITY_STREETS))).toBe("Rua 21 de Abril")
    expect(full(matchStreet("Rua 7 de Setembro", CITY_STREETS))).toBe("Rua Sete de Setembro")
  })

  test("sem tipo ou com o tipo errado ainda acha; mesmo nome em Rua e Avenida desempata pelo tipo", () => {
    expect(best(matchStreet("Marchese Celeste Manfredi", CITY_STREETS))).toBe("Rua Marchese Celeste Manfre")
    expect(full(matchStreet("Sete de Setembro", CITY_STREETS))).toBe("Rua Sete de Setembro")
    expect(full(matchStreet("Rua José Garcia", CITY_STREETS))).toBe("Rua José Garcia")
    expect(full(matchStreet("Avenida José Garcia", CITY_STREETS))).toBe("Avenida José Garcia")
    const both = matchStreet("José Garcia", CITY_STREETS)
    expect(both.status).toBe("weak")
    expect(full(both)).toEqual(expect.arrayContaining(["Rua José Garcia", "Avenida José Garcia"]))
  })

  test("parecido com várias: fraco, com 2 ou 3 opções", () => {
    const m = matchStreet("Rua Mário Pereira", CITY_STREETS)
    expect(m.status).toBe("weak")
    expect(m.status === "weak" && m.options.length).toBeGreaterThanOrEqual(2)
    expect(m.status === "weak" && m.options.length).toBeLessThanOrEqual(3)
    expect(full(m)).toEqual(expect.arrayContaining(["Rua Mário Pereira Mota", "Rua Mário Batista Pereira"]))
  })

  test("faltou uma palavra ou a palavra é só parecida: pergunta, não troca sozinho", () => {
    expect(full(matchStreet("Rua Maria Marques", CITY_STREETS))).toContain("Rua Maria Ferreira Marques")
    const jose = matchStreet("Rua José Maria", CITY_STREETS)
    expect(jose.status).toBe("weak")
    expect(full(jose)).toEqual(expect.arrayContaining(["Rua José Maria Afonso", "Rua José Mariano"]))
  })

  test("som trocado no fim: forte; letra faltando: pergunta com a opção certa", () => {
    expect(full(matchStreet("Rua Abilio Catelam", CITY_STREETS))).toBe("Rua Abílio Catelan")
    expect(full(matchStreet("Rua Antônio Marque", CITY_STREETS))).toEqual(["Rua Antonio Marques"])
  })

  test("falsos positivos: rua que não existe não vira outra", () => {
    expect(matchStreet("Rua dos Unicórnios", CITY_STREETS).status).toBe("none")
    expect(matchStreet("Avenida Paulista", CITY_STREETS).status).toBe("none")
    expect(matchStreet("Rua Tiradentes", CITY_STREETS).status).toBe("none")
    expect(matchStreet("Rua Coronel Xavier", CITY_STREETS).status).toBe("none")
    // Só a palavra de ligação em comum não conta.
    expect(matchStreet("Rua de Abril Novo", CITY_STREETS).status).not.toBe("strong")
    expect(matchStreet("", CITY_STREETS).status).toBe("none")
  })
})
