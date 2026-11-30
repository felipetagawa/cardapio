"use client"

import React, { createContext, useContext, useEffect, useMemo, useState } from "react"

export type CartExtra = { id: number; name: string; price: number }

export interface CartItem {
    id: number
    internalId?: string // produto + acréscimos: a mesma combinação vira uma linha só
    name: string
    price: number
    quantity: number
    extras?: CartExtra[]
}

interface CartContextType {
    cart: CartItem[]
    /** false até ler o carrinho guardado no aparelho (evita piscar "carrinho vazio"). */
    ready: boolean
    addToCart: (item: CartItem) => void
    removeFromCart: (internalId: string) => void
    updateQuantity: (internalId: string, quantity: number) => void
    updateItemExtras: (internalId: string, extras: CartExtra[]) => void
    clearCart: () => void
    total: number
}

// "v2": o carrinho guardado pelo site antigo (chave "cart") tem ids de outro cardápio e fica para trás.
const STORAGE_KEY = "jp_cart_v2"

const CartContext = createContext<CartContextType | undefined>(undefined)

const sortExtras = (extras: CartExtra[] = []) => [...extras].sort((a, b) => a.id - b.id)
const lineId = (productId: number, extras: CartExtra[]) => `${productId}-${JSON.stringify(extras)}`

// Junta a linha na que já tem o mesmo produto com os mesmos acréscimos, se houver.
function mergeLine(cart: CartItem[], line: CartItem): CartItem[] {
    const existing = cart.find((i) => i.internalId === line.internalId)
    if (!existing) return [...cart, line]
    return cart.map((i) => (i.internalId === line.internalId ? { ...i, quantity: i.quantity + line.quantity } : i))
}

export function CartProvider({ children }: { children: React.ReactNode }) {
    const [cart, setCart] = useState<CartItem[]>([])
    const [ready, setReady] = useState(false)

    useEffect(() => {
        try {
            const saved = localStorage.getItem(STORAGE_KEY)
            if (saved) {
                const parsed = JSON.parse(saved) as CartItem[]
                setCart(
                    parsed.map((item) => {
                        const extras = sortExtras(item.extras)
                        return { ...item, extras, internalId: item.internalId || lineId(item.id, extras) }
                    })
                )
            }
        } catch (e) {
            console.error("Failed to load cart", e)
        }
        setReady(true)
    }, [])

    // Só grava depois de ler: senão o carrinho vazio inicial apagaria o guardado.
    useEffect(() => {
        if (!ready) return
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(cart))
        } catch {
            // Sem armazenamento (aba privada): o carrinho vale só nesta visita.
        }
    }, [cart, ready])

    const total = useMemo(
        () =>
            cart.reduce((acc, item) => {
                const extrasTotal = item.extras?.reduce((sum, ex) => sum + ex.price, 0) || 0
                return acc + (item.price + extrasTotal) * item.quantity
            }, 0),
        [cart]
    )

    const addToCart = (item: CartItem) => {
        const extras = sortExtras(item.extras)
        setCart((prev) => mergeLine(prev, { ...item, extras, internalId: lineId(item.id, extras) }))
    }

    const removeFromCart = (internalId: string) => {
        setCart((prev) => prev.filter((i) => i.internalId !== internalId))
    }

    const updateQuantity = (internalId: string, quantity: number) => {
        if (quantity <= 0) {
            removeFromCart(internalId)
            return
        }
        setCart((prev) => prev.map((i) => (i.internalId === internalId ? { ...i, quantity } : i)))
    }

    const updateItemExtras = (internalId: string, extras: CartExtra[]) => {
        setCart((prev) => {
            const line = prev.find((i) => i.internalId === internalId)
            if (!line) return prev
            const sorted = sortExtras(extras)
            const newId = lineId(line.id, sorted)
            const twin = prev.find((i) => i !== line && i.internalId === newId)
            if (twin) {
                return prev
                    .filter((i) => i !== line)
                    .map((i) => (i === twin ? { ...i, quantity: i.quantity + line.quantity } : i))
            }
            return prev.map((i) => (i === line ? { ...line, extras: sorted, internalId: newId } : i))
        })
    }

    const clearCart = () => {
        setCart([])
    }

    return (
        <CartContext.Provider
            value={{ cart, ready, addToCart, removeFromCart, updateQuantity, clearCart, total, updateItemExtras }}
        >
            {children}
        </CartContext.Provider>
    )
}

export function useCart() {
    const context = useContext(CartContext)
    if (!context) {
        throw new Error("useCart must be used within a CartProvider")
    }
    return context
}
