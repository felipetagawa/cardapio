"use client"

import { useEffect, useState } from "react"
import { RotateCcw } from "lucide-react"
import type { CatalogExtra, CatalogProduct } from "@/lib/catalog"
import { parseReorder, rebuildCart, REORDER_KEY, type ReorderLine } from "@/lib/domain/reorder"
import type { CartItem } from "../../context/CartContext"
import { removalsLabel } from "@/lib/domain/removals"

interface ReorderCardProps {
    products: CatalogProduct[]
    extras: CatalogExtra[]
    onReorder: (items: CartItem[], skipped: number) => void
}

// "Pedir de novo": o último pedido feito neste celular, remontado com nomes e preços de hoje.
export function ReorderCard({ products, extras, onReorder }: ReorderCardProps) {
    const [lines, setLines] = useState<ReorderLine[] | null>(null)

    useEffect(() => {
        try {
            setLines(parseReorder(localStorage.getItem(REORDER_KEY)))
        } catch {
            setLines(null) // sem armazenamento: só não aparece
        }
    }, [])

    if (!lines) return null
    const { items, skipped } = rebuildCart(lines, products, extras)
    if (items.length === 0) return null

    const shown = items.slice(0, 3)
    const more = items.length - shown.length
    return (
        <section aria-labelledby="reorder-title" className="mx-3.5 mt-4 rounded-xl border border-jp-line bg-jp-panel p-4">
            <h2 id="reorder-title" className="font-display font-semibold text-[22px] leading-tight">
                Seu último pedido
            </h2>
            <ul className="mt-1.5 text-[15px] text-jp-muted leading-snug">
                {shown.map((item) => (
                    <li key={`${item.id}-${item.extras?.map((e) => e.id).join(".")}-${item.removals?.join(".")}`}>
                        {item.quantity}× {item.name}
                        {item.extras && item.extras.length > 0 && ` + ${item.extras.map((e) => e.name.toLowerCase()).join(", ")}`}
                        {item.removals && item.removals.length > 0 && `, ${removalsLabel(item.removals).toLocaleLowerCase("pt-BR")}`}
                    </li>
                ))}
                {more > 0 && <li>e mais {more === 1 ? "1 item" : `${more} itens`}</li>}
            </ul>
            <button
                type="button"
                onClick={() => onReorder(items, skipped)}
                className="jp-tap mt-3 w-full min-h-[48px] rounded-xl bg-jp-red text-white font-bold text-base inline-flex items-center justify-center gap-2 transition-transform active:scale-[.98]"
            >
                <RotateCcw size={18} aria-hidden />
                Pedir de novo
            </button>
        </section>
    )
}
