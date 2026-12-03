import { Plus } from "lucide-react"
import type { CatalogProduct } from "@/lib/catalog"
import { QtyStepper } from "./QtyStepper"

export interface CartControls {
    storeOpen: boolean
    qtyOf: (productId: number) => number
    /** `fromMenu`: tocou no produto (mostra o aviso com "Desfazer"); falso no + do contador. */
    add: (product: CatalogProduct, fromMenu: boolean) => void
    dec: (product: CatalogProduct) => void
}

const price = (n: number) => n.toFixed(2).replace(".", ",")

// Grade 2×2 de botões grandes: tocou, entrou no pedido; com quantidade, vira − n +.
export function VersionGrid({ items, label, controls }: { items: CatalogProduct[]; label: (p: CatalogProduct) => string; controls: CartControls }) {
    return (
        <div className="grid grid-cols-[repeat(2,minmax(0,1fr))] gap-2 mt-3">
            {items.map((p) => {
                const q = controls.qtyOf(p.id)
                const text = (
                    <>
                        <span className="font-semibold text-base leading-tight">{label(p)}</span>
                        <span className="text-jp-gold font-semibold text-[15px] tabular-nums">{price(p.price)}</span>
                    </>
                )
                if (q > 0 && controls.storeOpen) {
                    return (
                        <div
                            key={p.id}
                            role="group"
                            aria-label={p.name}
                            className="rounded-xl border border-jp-red bg-[#211110] p-3 pb-2.5 grid gap-1.5 content-between"
                        >
                            <span className="grid gap-0.5">{text}</span>
                            <QtyStepper quantity={q} name={p.name} onDec={() => controls.dec(p)} onInc={() => controls.add(p, false)} wide />
                        </div>
                    )
                }
                return (
                    <button
                        key={p.id}
                        type="button"
                        disabled={!controls.storeOpen}
                        onClick={() => controls.add(p, true)}
                        aria-label={controls.storeOpen ? `Pôr ${p.name} no pedido` : `${p.name}, R$ ${price(p.price)}`}
                        className="jp-tap relative text-left rounded-xl border border-jp-line bg-jp-panel p-3 pb-2.5 min-h-[76px] grid gap-1.5 content-between transition-transform enabled:active:scale-[.97] disabled:cursor-default"
                    >
                        <span className="grid gap-0.5 pr-8">{text}</span>
                        {controls.storeOpen && (
                            <span className="absolute right-2.5 bottom-2.5 w-7 h-7 rounded-full bg-jp-red text-white grid place-items-center" aria-hidden>
                                <Plus size={16} strokeWidth={2.5} />
                            </span>
                        )}
                    </button>
                )
            })}
        </div>
    )
}
