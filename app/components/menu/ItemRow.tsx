import type { CatalogProduct } from "@/lib/catalog"
import { formatBRL } from "@/lib/domain/format"
import { PhotoSlot } from "./PhotoSlot"
import { QtyStepper } from "./QtyStepper"
import type { CartControls } from "./VersionGrid"

// Produto avulso (gourmet, bebidas): foto quadrada, nome, ingredientes, preço e botão.
export function ItemRow({ product, controls }: { product: CatalogProduct; controls: CartControls }) {
    const q = controls.qtyOf(product.id)
    return (
        <div className="grid grid-cols-[72px_minmax(0,1fr)] gap-3.5 py-4 border-t border-jp-line">
            <PhotoSlot src={product.image} variant="square" />
            <div>
                <h4 className="font-display font-semibold text-[22px] leading-tight tracking-[-0.01em]">{product.name}</h4>
                {product.description && <p className="text-[15px] leading-snug text-jp-muted mt-1 text-pretty">{product.description}</p>}
                <div className="flex items-center justify-between gap-3 mt-2 min-h-[40px]">
                    <span className="text-jp-gold font-semibold tabular-nums">{formatBRL(product.price)}</span>
                    {controls.storeOpen &&
                        (q > 0 ? (
                            <QtyStepper quantity={q} name={product.name} onDec={() => controls.dec(product)} onInc={() => controls.add(product, false)} />
                        ) : (
                            <button
                                type="button"
                                onClick={() => controls.add(product, true)}
                                aria-label={`Pôr ${product.name} no pedido`}
                                className="jp-tap min-h-[40px] px-[18px] rounded-full bg-jp-red text-white font-semibold text-[15px] transition-transform active:scale-[.97]"
                            >
                                Adicionar
                            </button>
                        ))}
                </div>
            </div>
        </div>
    )
}
