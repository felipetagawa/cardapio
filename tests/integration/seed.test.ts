import { expect, test } from "vitest"
import prisma from "@/lib/prisma"

test("cardápio real", async () => {
  const count = (slug: string) => prisma.product.count({ where: { category: { slug } } })
  expect(await count("salgados")).toBe(24)
  expect(await count("especial")).toBe(6)
  expect(await count("gourmet")).toBe(5)
  expect(await count("doce")).toBe(7)
  expect(await count("bebidas")).toBe(4)
  expect(await prisma.extra.count()).toBe(16)
  expect(await prisma.extra.count({ where: { showInLink: true } })).toBe(6)
  const price = async (name: string) => (await prisma.product.findFirstOrThrow({ where: { name } })).price
  expect(await price("Carne desfiada c/ Catupiry")).toBe(18)
  expect(await price("Portuguesa")).toBe(18)
  expect(await price("Godzila")).toBe(25)
  expect(await price("Ouro Branco")).toBe(15)
  expect(await price("Coca-Cola 2 L")).toBe(15)
  expect(await prisma.product.findFirstOrThrow({ where: { name: "Frango c/ Cheddar" } })).toMatchObject({ gridRow: "Frango", gridCol: 2 })
  expect((await prisma.extra.findFirstOrThrow({ where: { name: "Ovo" } })).price).toBe(3)
  expect((await prisma.category.findUniqueOrThrow({ where: { slug: "doce" } })).allowExtras).toBe(false)
})
