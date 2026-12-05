"use client"

import { useState } from "react"
import { Minus, Plus } from "lucide-react"
import type { Catalog } from "@/lib/catalog"
import { formatBRL } from "@/lib/domain/format"
import { MAX_REMOVALS, MAX_REMOVAL_LEN, normalizeRemovals } from "@/lib/domain/removals"
import { byName, extrasFor, groupExtraNames, MAX_EXTRAS_PER_ITEM, MAX_SAME_EXTRA } from "@/lib/domain/extras"
import { lineKey, type FormLine } from "./orderFormState"

type Props = {
  lines: FormLine[]
  catalog: Catalog
  locked: boolean
  onQty: (key: string, delta: 1 | -1) => void
  onChangeExtra: (key: string, extraId: number, delta: 1 | -1) => void
  onSetRemovals: (key: string, removals: string[]) => void
}

const same = (a: string, b: string) => a.toLocaleLowerCase("pt-BR") === b.toLocaleLowerCase("pt-BR")

const roundBtn =
  "flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-stone-700 text-stone-50 active:bg-stone-800"

export function OrderLines({ lines, catalog, locked, onQty, onChangeExtra, onSetRemovals }: Props) {
  // Linha com os acréscimos (ou o "Tirar") abertos. Mexer num de "2× Frango" cria outra linha, e o
  // painel segue esse pastel, para dar para escolher mais de uma coisa nele.
  const [openKey, setOpenKey] = useState<string | null>(null)
  const [mode, setMode] = useState<"extras" | "removals">("extras")
  const [other, setOther] = useState("")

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
        // Painel vê todos (inclusive os que não estão no cardápio impresso), só os que valem para o produto.
        const available = product ? byName(extrasFor(product, catalog.extras)) : []
        const canTurbo = !locked && available.length > 0
        const canRemove = !locked && (product?.allowExtras ?? false)
        const ingredients = product?.ingredients ?? []
        const open = canTurbo && openKey === line.key && mode === "extras"
        const openRemovals = canRemove && openKey === line.key && mode === "removals"

        const countOf = (extraId: number) => line.extraIds.filter((id) => id === extraId).length
        const changeExtra = (extraId: number, delta: 1 | -1) => {
          let next: number[]
          if (delta > 0) {
            if (countOf(extraId) >= MAX_SAME_EXTRA || line.extraIds.length >= MAX_EXTRAS_PER_ITEM) return
            next = [...line.extraIds, extraId]
          } else {
            const at = line.extraIds.indexOf(extraId)
            if (at < 0) return
            next = [...line.extraIds.slice(0, at), ...line.extraIds.slice(at + 1)]
          }
          onChangeExtra(line.key, extraId, delta)
          setOpenKey(lineKey(line.productId, next, line.removals))
        }
        const setRemovals = (next: string[]) => {
          const clean = normalizeRemovals(next)
          onSetRemovals(line.key, clean)
          setOpenKey(lineKey(line.productId, line.extraIds, clean))
        }
        const toggleRemoval = (ingredient: string) =>
          setRemovals(
            line.removals.some((r) => same(r, ingredient))
              ? line.removals.filter((r) => !same(r, ingredient))
              : [...line.removals, ingredient]
          )
        const addOther = () => {
          if (!other.trim()) return
          setRemovals([...line.removals, other])
          setOther("")
        }
        const chips = [...ingredients, ...line.removals.filter((r) => !ingredients.some((i) => same(i, r)))]
        const openPanel = (next: "extras" | "removals") => {
          const already = openKey === line.key && mode === next
          setMode(next)
          setOther("")
          setOpenKey(already ? null : line.key)
        }

        return (
          <li key={line.key} className="flex flex-col gap-2 rounded-xl border border-stone-800 bg-stone-900 px-3 py-2.5">
            <div className="flex items-center gap-2">
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="text-[18px] font-bold leading-snug">
                  {line.quantity}× {name}
                </span>
                {line.removals.length > 0 && (
                  <span className="text-[16px] font-extrabold text-red-300">
                    {line.removals.map((r) => `sem ${r.toLocaleLowerCase("pt-BR")}`).join(", ")}
                  </span>
                )}
                {extras.length > 0 && (
                  <span className="text-[16px] font-bold text-orange-300">
                    + {groupExtraNames(extras.map((e) => e.name.toLowerCase())).join(", ")}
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
            {(canTurbo || canRemove) && (
              <div className="flex gap-2">
                {canTurbo && (
                  <button
                    type="button"
                    onClick={() => openPanel("extras")}
                    aria-expanded={open}
                    className="min-h-[44px] rounded-lg border border-dashed border-stone-600 px-3.5 text-[15px] font-semibold text-stone-200"
                  >
                    {open ? "Fechar" : "Turbinar"}
                  </button>
                )}
                {canRemove && (
                  <button
                    type="button"
                    onClick={() => openPanel("removals")}
                    aria-expanded={openRemovals}
                    className="min-h-[44px] rounded-lg border border-dashed border-red-800 px-3.5 text-[15px] font-semibold text-red-200"
                  >
                    {openRemovals ? "Fechar" : "Tirar"}
                  </button>
                )}
              </div>
            )}
            {openRemovals && (
              <div className="flex flex-col gap-1.5">
                {line.quantity > 1 && (
                  <span className="text-[14px] text-stone-400">Vale para 1 dos {line.quantity} pastéis.</span>
                )}
                {chips.length > 0 && (
                  <div className="grid grid-cols-3 gap-1.5">
                    {chips.map((ingredient) => {
                      const on = line.removals.some((r) => same(r, ingredient))
                      return (
                        <button
                          key={ingredient}
                          type="button"
                          onClick={() => toggleRemoval(ingredient)}
                          aria-pressed={on}
                          disabled={!on && line.removals.length >= MAX_REMOVALS}
                          className={`min-h-[48px] rounded-lg border px-1 text-[14px] font-bold leading-tight disabled:opacity-40 ${
                            on ? "border-red-400 bg-red-400 text-stone-900" : "border-stone-600 text-stone-200"
                          }`}
                        >
                          {on ? `sem ${ingredient.toLocaleLowerCase("pt-BR")}` : ingredient}
                        </button>
                      )
                    })}
                  </div>
                )}
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={other}
                    maxLength={MAX_REMOVAL_LEN}
                    enterKeyHint="done"
                    aria-label="Outro ingrediente para tirar"
                    placeholder="Outro: ex. cebola"
                    onChange={(e) => setOther(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault()
                        addOther()
                      }
                    }}
                    className="min-h-[48px] min-w-0 flex-1 rounded-lg border border-stone-700 bg-stone-950 px-3 text-[16px] text-stone-50 placeholder:text-stone-500"
                  />
                  <button
                    type="button"
                    onClick={addOther}
                    disabled={!other.trim() || line.removals.length >= MAX_REMOVALS}
                    className="min-h-[48px] rounded-lg border border-stone-600 px-4 text-[15px] font-bold text-stone-100 disabled:opacity-40"
                  >
                    Tirar
                  </button>
                </div>
              </div>
            )}
            {open && (
              <div className="flex flex-col gap-1.5">
                {line.quantity > 1 && (
                  <span className="text-[14px] text-stone-400">O acréscimo vai em 1 dos {line.quantity} pastéis.</span>
                )}
                <div className="grid grid-cols-3 gap-1.5">
                  {available.map((extra) => {
                    const count = countOf(extra.id)
                    const full = count >= MAX_SAME_EXTRA || line.extraIds.length >= MAX_EXTRAS_PER_ITEM
                    if (count === 0) {
                      return (
                        <button
                          key={extra.id}
                          type="button"
                          onClick={() => changeExtra(extra.id, 1)}
                          disabled={full}
                          className="min-h-[48px] rounded-lg border border-stone-600 px-1 text-[14px] font-bold leading-tight text-stone-200 disabled:opacity-40"
                        >
                          +{extra.name} {extra.price}
                        </button>
                      )
                    }
                    // Já marcado: "−" tira um; o resto do botão põe mais um ("carne + carne").
                    return (
                      <div key={extra.id} className="flex min-h-[48px] overflow-hidden rounded-lg border border-orange-300 bg-orange-300 text-stone-900">
                        <button
                          type="button"
                          onClick={() => changeExtra(extra.id, -1)}
                          aria-label={`Tirar um ${extra.name}`}
                          className="flex w-8 shrink-0 items-center justify-center border-r border-orange-400 active:bg-orange-400"
                        >
                          <Minus size={16} strokeWidth={3} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => changeExtra(extra.id, 1)}
                          disabled={full}
                          aria-label={`Mais um ${extra.name} (tem ${count})`}
                          className="min-w-0 flex-1 px-0.5 text-[14px] font-extrabold leading-tight [overflow-wrap:anywhere] active:bg-orange-400 disabled:active:bg-transparent"
                        >
                          {count > 1 ? `${count}x ` : ""}
                          {extra.name}
                        </button>
                      </div>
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
