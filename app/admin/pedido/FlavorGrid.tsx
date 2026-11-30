import type { CatalogProduct } from "@/lib/catalog"
import { formatBRL } from "@/lib/domain/format"
import { normalize } from "@/lib/domain/search"

type PickerProps = {
  products: CatalogProduct[]
  counts: Map<number, number>
  onAdd: (productId: number) => void
}

// Nome curto para caber na casa da grade: "Frango c/ Catupiry" na linha "Frango" vira "+Catu.",
// "Frango" vira "Puro", "Portuguesa" vira "Port.".
function abbreviate(word: string): string {
  return word.length > 6 ? `${word.slice(0, 4)}.` : word
}

export function cellLabel(product: CatalogProduct): string {
  const row = product.gridRow ?? ""
  if (row !== "" && normalize(product.name).startsWith(normalize(row))) {
    const rest = product.name.slice(row.length).trim().replace(/^c\/\s*/i, "")
    return rest === "" ? "Puro" : `+${abbreviate(rest)}`
  }
  return abbreviate(product.name)
}

function Badge({ n, className = "" }: { n: number; className?: string }) {
  return (
    <span
      className={`flex h-[26px] min-w-[26px] items-center justify-center rounded-full bg-orange-500 px-1.5 text-[15px] font-extrabold text-stone-900 ${className}`}
    >
      {n}
    </span>
  )
}

const tone = (n: number) => (n > 0 ? "border-orange-500 bg-orange-950" : "border-stone-700 bg-stone-900")

function addLabel(p: CatalogProduct, n: number) {
  return `Somar ${p.name}${n > 0 ? `, tem ${n}` : ""}`
}

function priceRange(products: CatalogProduct[]): string {
  const prices = products.map((p) => p.price)
  const lo = Math.min(...prices)
  const hi = Math.max(...prices)
  return `R$ ${lo}${hi !== lo ? `–${hi}` : ""}`
}

/** Grade sabor × versão: uma linha por recheio (`gridRow`), uma coluna por versão (`gridCol`). */
export function FlavorGrid({ products, counts, onAdd }: PickerProps) {
  const rows: { label: string; cells: CatalogProduct[] }[] = []
  for (const p of products) {
    if (p.gridRow === null) continue
    const row = rows.find((r) => r.label === p.gridRow)
    if (row) row.cells.push(p)
    else rows.push({ label: p.gridRow, cells: [p] })
  }
  const columns = Math.max(1, ...products.map((p) => (p.gridCol ?? 0) + 1))

  return (
    <div className="flex flex-col gap-1.5">
      {rows.map((row) => (
        <div
          key={row.label}
          className="grid items-stretch gap-1.5"
          style={{ gridTemplateColumns: `82px repeat(${columns}, minmax(0, 1fr))` }}
        >
          <div className="flex min-w-0 flex-col justify-center gap-0.5">
            <span className="text-[14px] font-bold leading-tight">{row.label}</span>
            <span className="text-[12px] text-stone-400">{priceRange(row.cells)}</span>
          </div>
          {row.cells.map((p) => {
            const n = counts.get(p.id) ?? 0
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => onAdd(p.id)}
                aria-label={addLabel(p, n)}
                className={`flex min-h-[56px] min-w-0 flex-col items-center justify-center gap-0.5 rounded-[10px] border-2 px-0.5 py-1 active:scale-95 ${tone(n)}`}
                style={{ gridColumnStart: (p.gridCol ?? 0) + 2 }}
              >
                <span className="text-[12px] font-semibold text-stone-200">{cellLabel(p)}</span>
                {n > 0 ? <Badge n={n} /> : <span className="text-[13px] text-stone-400">{p.price}</span>}
              </button>
            )
          })}
        </div>
      ))}
    </div>
  )
}

/** Abas sem grade (Especial, Gourmet, Doce, Bebidas): duas colunas de botões. */
export function FlavorList({ products, counts, onAdd, prefix }: PickerProps & { prefix?: string }) {
  const strip = (name: string) =>
    prefix && normalize(name).startsWith(`${normalize(prefix)} `) ? name.slice(prefix.length + 1) : name
  return (
    <div className="grid grid-cols-2 gap-2">
      {products.map((p) => {
        const n = counts.get(p.id) ?? 0
        return (
          <button
            key={p.id}
            type="button"
            onClick={() => onAdd(p.id)}
            aria-label={addLabel(p, n)}
            className={`relative flex min-h-[72px] flex-col justify-between gap-1 rounded-xl border-2 px-3 py-2.5 text-left active:scale-95 ${tone(n)}`}
          >
            <span className="pr-8 text-[15px] font-bold leading-tight">{strip(p.name)}</span>
            <span className="text-[13px] text-stone-300">{formatBRL(p.price)}</span>
            {n > 0 && <Badge n={n} className="absolute right-2 top-2" />}
          </button>
        )
      })}
    </div>
  )
}

/** Resultado da busca: uma linha por sabor, com o nome inteiro. */
export function FlavorResults({ products, counts, onAdd }: PickerProps) {
  if (products.length === 0) {
    return <p className="text-[15px] text-stone-400">Nenhum sabor com esse nome.</p>
  }
  return (
    <div className="flex flex-col gap-2">
      {products.map((p) => {
        const n = counts.get(p.id) ?? 0
        return (
          <button
            key={p.id}
            type="button"
            onClick={() => onAdd(p.id)}
            aria-label={addLabel(p, n)}
            className={`flex min-h-[52px] items-center gap-2.5 rounded-xl border-2 px-3.5 text-left active:scale-[0.98] ${tone(n)}`}
          >
            <span className="flex-1 text-[17px] font-bold">{p.name}</span>
            <span className="text-[14px] text-stone-300">{formatBRL(p.price)}</span>
            {n > 0 && <Badge n={n} />}
          </button>
        )
      })}
    </div>
  )
}
