import type { Catalog, CatalogProduct } from "@/lib/catalog"

const p = (id: number, name: string, price: number, slug: string, over: Partial<CatalogProduct> = {}): CatalogProduct => ({
  id, name, price, description: null, image: null, categorySlug: slug, categoryName: slug,
  allowExtras: slug !== "bebidas" && slug !== "doce", ingredients: [], gridRow: null, gridCol: null, ...over,
})

export const voiceCatalog: Catalog = {
  products: [
    p(1, "Carne moída", 15, "salgados"),
    p(9, "Frango", 15, "salgados"),
    p(12, "Frango c/ Catupiry", 17, "salgados"),
    p(13, "Calabresa", 15, "salgados"),
    p(22, "Pizza", 17, "salgados"),
    p(30, "Especial Pizza", 21, "especial", { ingredients: ["Presunto", "Mussarela", "Tomate", "Orégano"] }),
    p(36, "BIS Branco", 16, "doce"),
    p(45, "Coca-Cola 2 L", 15, "bebidas"),
  ],
  extras: [
    { id: 4, name: "Bacon", price: 4, categorySlug: "salgados", showInLink: true },
    { id: 5, name: "Ovo", price: 3, categorySlug: "salgados", showInLink: true },
    { id: 7, name: "Carne moída", price: 5, categorySlug: "salgados", showInLink: false },
    { id: 8, name: "Canela", price: 1, categorySlug: "doce", showInLink: false },
  ],
}
