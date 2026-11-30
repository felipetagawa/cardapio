"use client"

import { usePathname } from "next/navigation"
import Link from "next/link"
import { ShoppingCart } from "lucide-react"
import { useCart } from "../context/CartContext"
import { formatBRL } from "@/lib/domain/format"

// Barra do carrinho: a barra inteira é o botão. Não aparece no checkout.
export function Footer() {
    const { cart, total } = useCart()
    const pathname = usePathname()
    const count = cart.reduce((acc, item) => acc + item.quantity, 0)

    if (count === 0 || pathname.startsWith("/checkout")) return null

    return (
        <Link
            href="/checkout"
            className="fixed bottom-0 inset-x-0 z-40 min-h-[60px] bg-red-500 hover:bg-red-600 active:bg-red-700 text-white font-bold text-lg flex items-center justify-center gap-3 px-4 pb-[env(safe-area-inset-bottom)]"
        >
            <ShoppingCart size={22} aria-hidden />
            <span>Ver carrinho ({count})</span>
            <span aria-hidden>·</span>
            <span>{formatBRL(total)}</span>
        </Link>
    )
}
