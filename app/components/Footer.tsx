"use client"

import { usePathname } from "next/navigation"
import Link from "next/link"
import { ArrowRight } from "lucide-react"
import { useCart } from "../context/CartContext"
import { formatBRL } from "@/lib/domain/format"

// O pedido como uma comanda de papel presa embaixo: o papel inteiro é o botão. Não aparece no checkout.
export function Footer() {
    const { cart, total } = useCart()
    const pathname = usePathname()
    const count = cart.reduce((acc, item) => acc + item.quantity, 0)

    if (count === 0 || pathname.startsWith("/checkout")) return null

    return (
        <>
            <div className="h-28" aria-hidden />
            <Link
                href="/checkout"
                className="jp-torn jp-tap fixed z-40 bottom-0 left-2.5 right-2.5 mx-auto max-w-xl bg-jp-paper text-jp-paper-ink px-4 pt-3.5 pb-[calc(14px+env(safe-area-inset-bottom))] drop-shadow-[0_-6px_18px_rgba(0,0,0,.6)] active:brightness-95"
            >
                <span className="flex justify-between text-[12.5px] font-semibold uppercase tracking-[.08em] text-jp-paper-muted">
                    <span>Seu pedido</span>
                    <span>{count === 1 ? "1 item" : `${count} itens`}</span>
                </span>
                <span className="flex justify-between items-center gap-3 mt-0.5">
                    <b className="text-[23px] font-bold tabular-nums whitespace-nowrap">{formatBRL(total)}</b>
                    <span className="inline-flex items-center gap-1.5 font-bold text-[17px] text-jp-red-ink whitespace-nowrap">
                        Ver pedido <ArrowRight size={18} aria-hidden />
                    </span>
                </span>
            </Link>
        </>
    )
}
