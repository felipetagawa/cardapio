import prisma from "@/lib/prisma"

export type CatalogProduct = {
  id: number
  name: string
  price: number
  description: string | null
  image: string | null
  categorySlug: string
  categoryName: string
  allowExtras: boolean
  /** Para "tirar ingrediente". Vazio: só o "Outro". */
  ingredients: string[]
  gridRow: string | null
  gridCol: number | null
}
/** categorySlug: de qual lista é (lib/domain/extras.ts). showInLink false: só no painel. */
export type CatalogExtra = { id: number; name: string; price: number; categorySlug: string; showInLink: boolean }
export type Catalog = { products: CatalogProduct[]; extras: CatalogExtra[] }

export async function loadCatalog(): Promise<Catalog> {
  const [products, extras] = await Promise.all([
    prisma.product.findMany({
      include: { category: true },
      orderBy: [{ category: { order: "asc" } }, { id: "asc" }],
    }),
    prisma.extra.findMany({ include: { category: true }, orderBy: { id: "asc" } }),
  ])
  return {
    products: products.map((p) => ({
      id: p.id,
      name: p.name,
      price: p.price,
      description: p.description,
      image: p.image,
      categorySlug: p.category.slug,
      categoryName: p.category.name,
      allowExtras: p.category.allowExtras,
      ingredients: p.ingredients,
      gridRow: p.gridRow,
      gridCol: p.gridCol,
    })),
    extras: extras.map((e) => ({ id: e.id, name: e.name, price: e.price, categorySlug: e.category.slug, showInLink: e.showInLink })),
  }
}
