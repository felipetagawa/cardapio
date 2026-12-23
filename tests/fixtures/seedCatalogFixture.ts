import type { PrismaClient } from "@prisma/client"
import type { Catalog } from "@/lib/catalog"
import { seedCatalog } from "@/prisma/seedCatalog"

type Row = Record<string, any>

/** O cardápio inteiro de prisma/seedCatalog.ts, sem banco: um prisma de mentira só junta as linhas. */
export async function seedCatalogFixture(): Promise<Catalog> {
  const categories: Row[] = []
  const products: Row[] = []
  const extras: Row[] = []
  const table = (rows: Row[]) => ({
    deleteMany: async () => {},
    create: async ({ data }: { data: Row }) => {
      const row = { id: rows.length + 1, ...data }
      rows.push(row)
      return row
    },
    createMany: async ({ data }: { data: Row[] }) => {
      for (const d of data) rows.push({ id: rows.length + 1, ...d })
    },
  })
  const fake = { category: table(categories), product: table(products), extra: table(extras), orderItem: table([]), orderItemExtra: table([]) }
  await seedCatalog(fake as unknown as PrismaClient)
  const category = (id: number) => categories.find((c) => c.id === id)!
  return {
    products: products.map((p) => ({
      id: p.id,
      name: p.name,
      price: p.price,
      description: p.description ?? null,
      image: null,
      categorySlug: category(p.categoryId).slug,
      categoryName: category(p.categoryId).name,
      allowExtras: category(p.categoryId).allowExtras,
      ingredients: p.ingredients ?? [],
      gridRow: p.gridRow ?? null,
      gridCol: p.gridCol ?? null,
    })),
    extras: extras.map((e) => ({ id: e.id, name: e.name, price: e.price, categorySlug: category(e.categoryId).slug, showInLink: e.showInLink ?? true })),
  }
}
