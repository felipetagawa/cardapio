import type { CatalogProduct } from "@/lib/catalog"
import { productMatches } from "./search"

// Pastéis primeiro, bebidas no fim. Categoria nova (fora da lista) entra depois, na ordem do cadastro.
const CATEGORY_ORDER = ["salgados", "especial", "gourmet", "doce", "bebidas"]

/** Um recheio dos salgados (linha da grade) com as versões em ordem de coluna. */
export type FillingCard = { row: string; items: CatalogProduct[] }
/** Seção do cardápio: cartões de recheio (salgados com grade) e itens avulsos. */
export type MenuSection = { slug: string; name: string; cards: FillingCard[]; items: CatalogProduct[] }

export function buildMenu(products: CatalogProduct[], query: string): MenuSection[] {
  const sections: MenuSection[] = []
  for (const product of products) {
    if (!productMatches(product, query)) continue
    let section = sections.find((s) => s.slug === product.categorySlug)
    if (!section) {
      section = { slug: product.categorySlug, name: product.categoryName, cards: [], items: [] }
      sections.push(section)
    }
    if (product.gridRow && product.gridCol !== null) {
      let card = section.cards.find((c) => c.row === product.gridRow)
      if (!card) section.cards.push((card = { row: product.gridRow, items: [] }))
      card.items.push(product)
    } else {
      section.items.push(product)
    }
  }
  for (const s of sections) for (const c of s.cards) c.items.sort((a, b) => (a.gridCol ?? 0) - (b.gridCol ?? 0))
  const rank = (slug: string) => {
    const i = CATEGORY_ORDER.indexOf(slug)
    return i === -1 ? CATEGORY_ORDER.length : i
  }
  return sections
    .map((s, i) => ({ s, i }))
    .sort((a, b) => rank(a.s.slug) - rank(b.s.slug) || a.i - b.i)
    .map(({ s }) => s)
}

/** Texto do botão da versão: "Puro", "com Catupiry"; na linha do queijo, o próprio nome. */
export function versionLabel(p: CatalogProduct): string {
  if (p.gridRow === "Queijo" || p.gridCol === null) return p.name
  if (p.gridCol === 0) return "Puro"
  const i = p.name.indexOf("c/ ")
  return i === -1 ? p.name : "com " + p.name.slice(i + 3)
}
