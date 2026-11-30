"use client"

import Image from "next/image"
import { toast } from "react-toastify"
import { Plus } from "lucide-react"
import { useCart } from "../context/CartContext"
import type { CatalogProduct } from "@/lib/catalog"
import { formatBRL } from "@/lib/domain/format"

interface ProductItemProps {
    product: CatalogProduct
    canAdd: boolean
}

// "Adicionar" põe direto no carrinho; acréscimos ficam para o checkout ("Turbinar").
export function ProductItem({ product, canAdd }: ProductItemProps) {
    const { addToCart } = useCart()

    const add = () => {
        addToCart({ id: product.id, name: product.name, price: product.price, quantity: 1, extras: [] })
        toast.success(`${product.name} adicionado`, {
            toastId: `added-${product.id}`,
            position: "top-center",
            autoClose: 1200,
            hideProgressBar: true,
            closeOnClick: true,
            pauseOnHover: false,
        })
    }

    return (
        <div className="flex gap-3 mb-3 w-full bg-white p-3 rounded-lg shadow-sm border border-stone-200">
            <Image
                src={product.image || "/assets/pastel.jpeg"}
                alt=""
                width={88}
                height={88}
                className="w-20 h-20 md:w-28 md:h-28 rounded-md object-cover shrink-0"
            />
            <div className="flex-1 min-w-0 flex flex-col justify-between">
                <div>
                    <p className="font-bold text-stone-900 text-lg leading-tight">{product.name}</p>
                    {product.description && (
                        <p className="text-sm text-stone-600 line-clamp-2 mt-0.5">{product.description}</p>
                    )}
                </div>

                <div className="flex justify-between items-center gap-2 mt-2">
                    <p className="font-bold text-orange-600 text-lg whitespace-nowrap">{formatBRL(product.price)}</p>
                    {canAdd && (
                        <button
                            type="button"
                            onClick={add}
                            aria-label={`Adicionar ${product.name}`}
                            className="min-h-[44px] bg-orange-600 hover:bg-orange-700 active:bg-orange-800 text-white font-bold px-4 rounded-lg flex items-center gap-1 shadow-md"
                        >
                            <Plus size={18} aria-hidden />
                            Adicionar
                        </button>
                    )}
                </div>
            </div>
        </div>
    )
}
