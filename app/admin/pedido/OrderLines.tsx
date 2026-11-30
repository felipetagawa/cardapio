"use client"

import { useState } from "react"
import { Minus, Plus } from "lucide-react"
import type { Catalog } from "@/lib/catalog"
import { formatBRL } from "@/lib/domain/format"
import { lineKey, type FormLine } from "./orderFormState"

type Props = {
  lines: FormLine[]
  catalog: Catalog
  locked: boolean
  onQty: (key: string, delta: 1 | -1) => void
  onToggleExtra: (key: string, extraId: number) => void
}

const roundBtn =
  "flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-stone-700 text-stone-50 active:bg-stone-800"

export function OrderLines({ lines, catalog, locked, onQty, onToggleExtra }: Props) {
  // Linha com os acréscimos abertos. Turbinar um de "2× Frango" cria outra linha, e o painel segue
  // o pastel turbinado, para dar para pôr mais de um acréscimo nele.
  const [openKey, setOpenKey] = useState<string | null>(null)

  if (lines.length === 0) {
    return <p className="text-[15px] text-stone-400">Nada ainda. Toque nos sabores acima.</p>
  }

  return (
    <ul className="flex flex-col gap-2">
      {lines.map((line) => {
        const product = catalog.products.find((p) => p.id === line.productId)
        const name = product?.name ?? `Produto ${line.productId}`
        const extras = line.extraIds.map((id) => catalog.extras.find((e) => e.id === id)).filter((e) => e !== undefined)
        const unit = (product?.price ?? 0) + extras.reduce((s, e) => s + e.price, 0)
        const canTurbo = !locked && (product?.allowExtras ?? false) && catalog.extras.length > 0
        const open = canTurbo && openKey === line.key

        const toggle = (extraId: number) => {
          const next = line.extraIds.includes(extraId)
            ? line.extraIds.filter((id) => id !== extraId)
            : [...line.extraIds, extraId]
          onToggleExtra(line.key, extraId)
          setOpenKey(lineKey(line.productId, next))
        }

        return (
          <li key={line.key} className="flex flex-col gap-2 rounded-xl border border-stone-800 bg-stone-900 px-3 py-2.5">
            <div className="flex items-center gap-2">
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="text-[18px] font-bold leading-snug">
                  {line.quantity}× {name}
                </span>
                {extras.length > 0 && (
                  <span className="text-[16px] font-bold text-orange-300">
                    + {extras.map((e) => e.name.toLowerCase()).join(", ")}
                  </span>
                )}
                <span className="text-[14px] text-stone-400">{formatBRL(unit * line.quantity)}</span>
              </div>
              {!locked && (
                <>
                  <button type="button" onClick={() => onQty(line.key, -1)} aria-label={`Tirar um ${name}`} className={roundBtn}>
                    <Minus size={20} strokeWidth={2.6} aria-hidden="true" />
                  </button>
                  <button type="button" onClick={() => onQty(line.key, 1)} aria-label={`Mais um ${name}`} className={roundBtn}>
                    <Plus size={20} strokeWidth={2.6} aria-hidden="true" />
                  </button>
                </>
              )}
            </div>
            {canTurbo && (
              <button
                type="button"
                onClick={() => setOpenKey(open ? null : line.key)}
                aria-expanded={open}
                className="min-h-[44px] self-start rounded-lg border border-dashed border-stone-600 px-3.5 text-[15px] font-semibold text-stone-200"
              >
                {open ? "Fechar" : "Turbinar"}
              </button>
            )}
            {open && (
              <div className="flex flex-col gap-1.5">
                {line.quantity > 1 && (
                  <span className="text-[14px] text-stone-400">O acréscimo vai em 1 dos {line.quantity} pastéis.</span>
                )}
                <div className="grid grid-cols-3 gap-1.5">
                  {catalog.extras.map((extra) => {
                    const on = line.extraIds.includes(extra.id)
                    return (
                      <button
                        key={extra.id}
                        type="button"
                        onClick={() => toggle(extra.id)}
                        aria-pressed={on}
                        className={`min-h-[48px] rounded-lg border px-1 text-[14px] font-bold leading-tight ${
                          on ? "border-orange-300 bg-orange-300 text-stone-900" : "border-stone-600 text-stone-200"
                        }`}
                      >
                        +{extra.name} {extra.price}
                      </button>
                    )
                  })}
                </div>
              </div>
            )}
          </li>
        )
      })}
    </ul>
  )
}
