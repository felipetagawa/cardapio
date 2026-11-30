"use client"

import { useState } from "react"
import { ChevronDown, ChevronUp } from "lucide-react"
import type { CatalogProduct } from "@/lib/catalog"
import { matchesQuery } from "@/lib/domain/search"
import { ProductItem } from "./ProductItem"

// Pastéis primeiro, bebidas no fim. Categoria nova (fora da lista) entra depois, na ordem do cadastro.
const CATEGORY_ORDER = ["salgados", "especial", "gourmet", "doce", "bebidas"]

type Category = { slug: string; name: string; items: CatalogProduct[] }

function groupByCategory(products: CatalogProduct[]): Category[] {
    const groups: Category[] = []
    for (const product of products) {
        let group = groups.find((g) => g.slug === product.categorySlug)
        if (!group) {
            group = { slug: product.categorySlug, name: product.categoryName, items: [] }
            groups.push(group)
        }
        group.items.push(product)
    }
    const rank = (slug: string) => {
        const i = CATEGORY_ORDER.indexOf(slug)
        return i === -1 ? CATEGORY_ORDER.length : i
    }
    return groups.map((g, i) => ({ g, i })).sort((a, b) => rank(a.g.slug) - rank(b.g.slug) || a.i - b.i).map(({ g }) => g)
}

interface MenuProps {
    products: CatalogProduct[]
    storeOpen: boolean
}

export function Menu({ products, storeOpen }: MenuProps) {
    const [searchTerm, setSearchTerm] = useState("")
    const searching = searchTerm.trim() !== ""
    const categories = groupByCategory(searching ? products.filter((p) => matchesQuery(p.name, searchTerm)) : products)
    const firstSlug = groupByCategory(products)[0]?.slug

    return (
        <div id="menu" className="max-w-4xl mx-auto px-4 mb-8">
            <h2 className="text-xl md:text-3xl font-bold text-center mt-6 mb-4 text-stone-200 uppercase tracking-wide">
                Cardápio
            </h2>

            <div className="mb-6 max-w-md mx-auto">
                <label htmlFor="menu-search" className="sr-only">
                    Buscar no cardápio
                </label>
                <input
                    id="menu-search"
                    type="search"
                    placeholder="Buscar: frango, queijo, coca..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="w-full min-h-[48px] px-4 rounded-full border border-stone-300 focus:outline-none focus:ring-2 focus:ring-orange-500 text-stone-900 text-base shadow-sm"
                />
            </div>

            {categories.length === 0 && <div className="text-center text-stone-400 py-8">Nenhum produto encontrado.</div>}

            {categories.map((category) => (
                <CategorySection
                    key={category.slug}
                    title={category.name}
                    items={category.items}
                    defaultOpen={category.slug === firstSlug}
                    forceOpen={searching}
                    storeOpen={storeOpen}
                />
            ))}
        </div>
    )
}

interface CategorySectionProps {
    title: string
    items: CatalogProduct[]
    defaultOpen: boolean
    forceOpen: boolean
    storeOpen: boolean
}

function CategorySection({ title, items, defaultOpen, forceOpen, storeOpen }: CategorySectionProps) {
    const [isOpen, setIsOpen] = useState(defaultOpen)
    const open = forceOpen || isOpen

    return (
        <section className="mb-4 border-b border-stone-700 pb-2">
            <button
                type="button"
                onClick={() => setIsOpen(!open)}
                aria-expanded={open}
                className="w-full min-h-[48px] flex justify-between items-center text-xl font-bold py-2 text-stone-300 hover:text-white transition-colors"
            >
                {title}
                {open ? <ChevronUp aria-hidden /> : <ChevronDown aria-hidden />}
            </button>

            {open && (
                <div className="mt-3">
                    {items.map((product) => (
                        <ProductItem key={product.id} product={product} canAdd={storeOpen} />
                    ))}
                </div>
            )}
        </section>
    )
}
