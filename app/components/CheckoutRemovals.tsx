"use client"

import { useState } from "react"
import { Ban, Check, X } from "lucide-react"
import type { CartItem } from "../context/CartContext"
import { MAX_REMOVALS, MAX_REMOVAL_LEN, normalizeRemovals } from "@/lib/domain/removals"

interface CheckoutRemovalsProps {
    cartItem: CartItem
    /** Nome do cadastro atual. */
    name: string
    /** Ingredientes do produto; vazio, só o "Outro". */
    ingredients: string[]
    onUpdateRemovals: (internalId: string, removals: string[]) => void
}

const same = (a: string, b: string) => a.toLocaleLowerCase("pt-BR") === b.toLocaleLowerCase("pt-BR")

// Botão "Tirar" da linha do carrinho: "sem tomate", "sem cebola" ou outra coisa escrita pelo cliente.
// Igual ao "Turbinar": a escolha só vale em "Pronto", porque muda a identidade da linha.
export function CheckoutRemovals({ cartItem, name, ingredients, onUpdateRemovals }: CheckoutRemovalsProps) {
    const [isOpen, setIsOpen] = useState(false)
    const [selected, setSelected] = useState<string[]>([])
    const [other, setOther] = useState("")
    const current = cartItem.removals ?? []

    const open = () => {
        setSelected(current)
        setOther("")
        setIsOpen(true)
    }

    const toggle = (ingredient: string) =>
        setSelected((prev) =>
            prev.some((r) => same(r, ingredient)) ? prev.filter((r) => !same(r, ingredient)) : normalizeRemovals([...prev, ingredient])
        )

    const addOther = () => {
        const text = other.trim()
        if (!text) return
        setSelected((prev) => normalizeRemovals([...prev, text]))
        setOther("")
    }

    const confirm = () => {
        // Texto do "Outro" digitado sem tocar em "Pôr" também vale.
        onUpdateRemovals(cartItem.internalId!, normalizeRemovals([...selected, other]))
        setIsOpen(false)
    }

    // O que o cliente escreveu em "Outro" (não está na lista do produto) aparece junto, para poder tirar.
    const extrasTyped = selected.filter((r) => !ingredients.some((i) => same(i, r)))
    const full = selected.length >= MAX_REMOVALS

    return (
        <>
            <button
                type="button"
                onClick={open}
                className="jp-tap min-h-[40px] inline-flex items-center gap-1.5 px-3 rounded-full border-[1.5px] border-jp-red-ink/40 text-jp-red-ink font-semibold text-[15px]"
            >
                <Ban size={16} aria-hidden />
                {current.length > 0 ? `Tirar (${current.length})` : "Tirar"}
            </button>

            {isOpen && (
                <div className="fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center" onClick={() => setIsOpen(false)}>
                    <div
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="removals-title"
                        className="bg-jp-paper text-jp-paper-ink font-ui w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] max-h-[85vh] overflow-y-auto"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="flex justify-between items-start gap-3 mb-1">
                            <h3 id="removals-title" className="font-display font-semibold text-[23px] leading-tight">
                                Tirar do {name}
                            </h3>
                            <button
                                type="button"
                                onClick={() => setIsOpen(false)}
                                aria-label="Fechar"
                                className="jp-tap w-11 h-11 -mr-2 -mt-2 flex items-center justify-center text-jp-paper-muted"
                            >
                                <X size={24} />
                            </button>
                        </div>
                        <p className="text-[15px] text-jp-paper-muted mb-3">
                            {ingredients.length > 0 ? "Toque no que você não quer." : "Escreva o que você não quer."}
                            {cartItem.quantity > 1 && ` Vale para os ${cartItem.quantity} pastéis desta linha.`}
                        </p>

                        {(ingredients.length > 0 || extrasTyped.length > 0) && (
                            <div className="grid grid-cols-2 gap-2">
                                {[...ingredients, ...extrasTyped].map((ingredient) => {
                                    const on = selected.some((r) => same(r, ingredient))
                                    return (
                                        <button
                                            type="button"
                                            key={ingredient}
                                            onClick={() => toggle(ingredient)}
                                            aria-pressed={on}
                                            disabled={!on && full}
                                            className={`jp-tap min-h-[48px] flex items-center justify-between gap-2 px-3 rounded-[10px] text-left bg-white disabled:opacity-50 ${on ? "border-2 border-jp-red" : "border-[1.5px] border-[#d9cfc2]"}`}
                                        >
                                            <span className={`text-[15px] leading-tight ${on ? "font-bold text-jp-red-ink" : "font-semibold"}`}>
                                                {on ? `Sem ${ingredient.toLocaleLowerCase("pt-BR")}` : ingredient}
                                            </span>
                                            {on && <Check size={18} className="shrink-0 text-jp-red-ink" aria-hidden />}
                                        </button>
                                    )
                                })}
                            </div>
                        )}

                        <label htmlFor="removal-other" className="block mt-4 mb-1 font-semibold text-[15px]">
                            Outro
                        </label>
                        <div className="flex gap-2">
                            <input
                                id="removal-other"
                                type="text"
                                value={other}
                                maxLength={MAX_REMOVAL_LEN}
                                enterKeyHint="done"
                                onChange={(e) => setOther(e.target.value)}
                                onKeyDown={(e) => {
                                    if (e.key === "Enter") {
                                        e.preventDefault()
                                        addOther()
                                    }
                                }}
                                placeholder="Ex.: cebola"
                                disabled={full}
                                className="min-w-0 flex-1 min-h-[48px] rounded-[10px] px-3 text-base bg-white border-[1.5px] border-[#b3a797] placeholder:text-jp-paper-muted/80 focus:outline-none focus:ring-2 focus:ring-jp-red-deep/60"
                            />
                            <button
                                type="button"
                                onClick={addOther}
                                disabled={!other.trim() || full}
                                className="jp-tap min-h-[48px] px-4 rounded-[10px] border-[1.5px] border-jp-paper-ink/60 font-semibold disabled:opacity-40"
                            >
                                Pôr
                            </button>
                        </div>

                        <button
                            type="button"
                            onClick={confirm}
                            className="jp-tap mt-4 w-full min-h-[56px] bg-jp-red text-white font-bold text-lg rounded-xl px-4 flex justify-between items-center"
                        >
                            <span>Pronto</span>
                            <span className="text-[15px] font-semibold">
                                {selected.length === 0 ? "sem tirar nada" : selected.length === 1 ? "1 item tirado" : `${selected.length} itens tirados`}
                            </span>
                        </button>
                    </div>
                </div>
            )}
        </>
    )
}
