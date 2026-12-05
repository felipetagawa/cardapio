import type { PrismaClient } from "@prisma/client"
import { ingredientsFromDescription } from "../lib/domain/removals"

const FILLINGS = [
  { row: "Carne moída", prices: [15, 17, 17, 17] },
  { row: "Carne desfiada", prices: [16, 18, 18, 18] },
  { row: "Frango", prices: [15, 17, 17, 17] },
  { row: "Calabresa", prices: [15, 17, 17, 17] },
  { row: "Palmito", prices: [16, 18, 18, 18] },
]
const SUFFIXES = ["", " c/ Mussarela", " c/ Cheddar", " c/ Catupiry"]
const CHEESE_ROW = [
  { name: "Mussarela", price: 15 },
  { name: "Pizza", price: 17 },
  { name: "Bauru", price: 17 },
  { name: "Portuguesa", price: 18 },
]
const SPECIAL_DESCRIPTION = "Presunto, mussarela, bacon, catupiry, tomate, ovo, azeitona e orégano."
const SPECIALS = ["Carne moída", "Carne desfiada", "Calabresa", "Frango", "Palmito", "Pizza"]
const GOURMET = [
  ["Japapastel", "Carne desfiada, queijo, catupiry, bacon, tomate e ovo."],
  ["Samurai", "Carne moída, queijo, catupiry, bacon, tomate e cebola."],
  ["Ninja", "Carne moída, palmito, queijo, catupiry e ovo."],
  ["Godzila", "Frango, catupiry, queijo, bacon e ovo."],
  ["Kamikaze", "Calabresa, carne moída, queijo, tomate e ovo."],
] as const
const SWEETS = [
  ["BIS Branco", 16],
  ["BIS Preto", 16],
  ["Dois Amores", 16],
  ["Beijinho", 15],
  ["Prestígio", 15],
  ["Sonho de Valsa", 15],
  ["Ouro Branco", 15],
] as const
const DRINKS = [
  ["Coca-Cola lata 350 ml", 6],
  ["Guaraná lata 350 ml", 6],
  ["Coca-Cola 2 L", 15],
  ["Guaraná 2 L", 15],
] as const
const EXTRAS = [
  ["Mussarela", 5],
  ["Catupiry", 4],
  ["Presunto", 4],
  ["Bacon", 4],
  ["Ovo", 3],
  ["Cheddar", 4],
] as const
// Fora do cardápio impresso: só no painel (migração 20261205120000_acrescimos_fora_do_cardapio).
const PANEL_EXTRAS = [
  ["Carne moída", 5],
  ["Carne desfiada", 5],
  ["Frango", 5],
  ["Calabresa", 5],
  ["Palmito", 5],
  ["Tomate", 3],
  ["Cebola", 3],
  ["Azeitona", 3],
  ["Orégano", 1],
] as const

type NewProduct = { name: string; price: number; description?: string; ingredients?: string[]; gridRow?: string; gridCol?: number }

export async function seedCatalog(prisma: PrismaClient): Promise<void> {
  await prisma.orderItemExtra.deleteMany()
  await prisma.orderItem.deleteMany()
  await prisma.extra.deleteMany()
  await prisma.product.deleteMany()
  await prisma.category.deleteMany()

  const categories = [
    { slug: "salgados", name: "Salgados", order: 1, allowExtras: true },
    { slug: "especial", name: "Especiais", order: 2, allowExtras: true },
    { slug: "gourmet", name: "Gourmet", order: 3, allowExtras: true },
    { slug: "doce", name: "Doces", order: 4, allowExtras: false },
    { slug: "bebidas", name: "Bebidas", order: 5, allowExtras: false },
  ]
  const id: Record<string, number> = {}
  for (const c of categories) id[c.slug] = (await prisma.category.create({ data: c })).id

  const salgados: NewProduct[] = [
    ...FILLINGS.flatMap((f) =>
      SUFFIXES.map((suffix, col) => ({ name: f.row + suffix, price: f.prices[col], gridRow: f.row, gridCol: col })),
    ),
    ...CHEESE_ROW.map((p, col) => ({ ...p, gridRow: "Queijo", gridCol: col })),
  ]
  const groups: [string, NewProduct[]][] = [
    ["salgados", salgados],
    ["especial", SPECIALS.map((n) => ({ name: `Especial ${n}`, price: 21, description: SPECIAL_DESCRIPTION, ingredients: ingredientsFromDescription(SPECIAL_DESCRIPTION) }))],
    ["gourmet", GOURMET.map(([name, description]) => ({ name, price: 25, description, ingredients: ingredientsFromDescription(description) }))],
    ["doce", SWEETS.map(([name, price]) => ({ name, price }))],
    ["bebidas", DRINKS.map(([name, price]) => ({ name, price }))],
  ]
  for (const [slug, products] of groups) {
    await prisma.product.createMany({ data: products.map((p) => ({ ...p, categoryId: id[slug] })) })
  }
  await prisma.extra.createMany({ data: EXTRAS.map(([name, price]) => ({ name, price, categoryId: id.salgados })) })
  await prisma.extra.createMany({
    data: [
      ...PANEL_EXTRAS.map(([name, price]) => ({ name, price, categoryId: id.salgados, showInLink: false })),
      { name: "Canela", price: 1, categoryId: id.doce, showInLink: false },
    ],
  })
}
