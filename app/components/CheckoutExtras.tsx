"use client"

import { useState } from "react"
import { Check, Sparkles, X } from "lucide-react"
import type { CartExtra, CartItem } from "../context/CartContext"
import { formatBRL } from "@/lib/domain/format"

interface CheckoutExtrasProps {
    cartItem: CartItem
    availableExtras: CartExtra[]
    onUpdateExtras: (internalId: string, extras: CartExtra[]) => void
}

// Botão "Turbinar" da linha do carrinho: abre uma janela clara para escolher acréscimos.
// A escolha só é aplicada em "Pronto", porque mudar os acréscimos troca a identidade da linha.
export function CheckoutExtras({ cartItem, availableExtras, onUpdateExtras }: CheckoutExtrasProps) {
    const [isOpen, setIsOpen] = useState(false)
    const [selected, setSelected] = useState<CartExtra[]>([])

    const open = () => {
        setSelected(cartItem.extras ?? [])
        setIsOpen(true)
    }

    const toggle = (extra: CartExtra) => {
        setSelected((prev) => (prev.some((e) => e.id === extra.id) ? prev.filter((e) => e.id !== extra.id) : [...prev, extra]))
    }

    const confirm = () => {
        onUpdateExtras(cartItem.internalId!, selected)
        setIsOpen(false)
    }

    const extrasPrice = selected.reduce((s, e) => s + e.price, 0)

    return (
        <>
            <button
                type="button"
                onClick={open}
                className="min-h-[44px] inline-flex items-center gap-1.5 px-3 rounded-lg border border-orange-300 bg-orange-50 text-orange-800 font-semibold text-sm"
            >
                <Sparkles size={16} aria-hidden />
                {cartItem.extras && cartItem.extras.length > 0 ? "Mudar acréscimos" : "Turbinar"}
            </button>

            {isOpen && (
                <div
                    className="fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center"
                    onClick={() => setIsOpen(false)}
                >
                    <div
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="extras-title"
                        className="bg-white text-stone-900 w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] max-h-[85vh] overflow-y-auto"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="flex justify-between items-start gap-3 mb-1">
                            <h3 id="extras-title" className="font-bold text-lg">
                                Turbinar {cartItem.name}
                            </h3>
                            <button
                                type="button"
                                onClick={() => setIsOpen(false)}
                                aria-label="Fechar"
                                className="w-11 h-11 -mr-2 -mt-2 flex items-center justify-center text-stone-600"
                            >
                                <X size={24} />
                            </button>
                        </div>
                        <p className="text-sm text-stone-700 mb-3">
                            {cartItem.quantity > 1
                                ? `Os acréscimos valem para cada um dos ${cartItem.quantity} pastéis desta linha.`
                                : "Escolha quantos quiser."}
                        </p>

                        <div className="space-y-2">
                            {availableExtras.map((extra) => {
                                const isSelected = selected.some((e) => e.id === extra.id)
                                return (
                                    <button
                                        type="button"
                                        key={extra.id}
                                        onClick={() => toggle(extra)}
                                        aria-pressed={isSelected}
                                        className={`w-full min-h-[52px] flex justify-between items-center border-2 px-3 rounded-lg text-left ${isSelected ? "border-green-600 bg-green-50" : "border-stone-200 bg-white"}`}
                                    >
                                        <span>
                                            <span className="block font-semibold text-stone-900">{extra.name}</span>
                                            <span className="block text-sm text-stone-700">+ {formatBRL(extra.price)}</span>
                                        </span>
                                        <span
                                            className={`w-6 h-6 rounded border-2 flex items-center justify-center ${isSelected ? "bg-green-600 border-green-600" : "border-stone-400"}`}
                                        >
                                            {isSelected && <Check size={16} className="text-white" aria-hidden />}
                                        </span>
                                    </button>
                                )
                            })}
                        </div>

                        <button
                            type="button"
                            onClick={confirm}
                            className="mt-4 w-full min-h-[56px] bg-green-600 hover:bg-green-700 text-white font-bold text-lg rounded-lg px-4 flex justify-between items-center"
                        >
                            <span>Pronto</span>
                            <span>{extrasPrice > 0 ? `+ ${formatBRL(extrasPrice)} cada` : "sem acréscimo"}</span>
                        </button>
                    </div>
                </div>
            )}
        </>
    )
}
