import type { CatalogExtra } from "@/lib/catalog"
import type { CartItem } from "@/app/context/CartContext"
import { normalizeRemovals } from "./removals"

// Último pedido guardado no celular, só com ids: "Pedir de novo" remonta com o cardápio de hoje.
export const REORDER_KEY = "jp_reorder_v1"

export type ReorderLine = { productId: number; quantity: number; extraIds: number[]; removals?: string[] }

const isId = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v > 0

export function parseReorder(raw: string | null): ReorderLine[] | null {
  if (!raw) return null
  let data: unknown
  try {
    data = JSON.parse(raw)
  } catch {
    return null
  }
  if (!Array.isArray(data)) return null
  const lines = data.flatMap((l): ReorderLine[] =>
    l && isId(l.productId) && isId(l.quantity) && Array.isArray(l.extraIds)
      ? [{ productId: l.productId, quantity: l.quantity, extraIds: l.extraIds.filter(isId), removals: normalizeRemovals(l.removals) }]
      : [],
  )
  return lines.length ? lines : null
}

type MenuProduct = { id: number; name: string; price: number; allowExtras: boolean }

/** Itens para o carrinho com nome e preço de hoje; `skipped` = linhas cujo produto saiu do cardápio. */
export function rebuildCart(
  lines: ReorderLine[],
  products: MenuProduct[],
  extras: CatalogExtra[],
): { items: CartItem[]; skipped: number } {
  const byId = new Map(products.map((p) => [p.id, p]))
  const extraById = new Map(extras.map((e) => [e.id, e]))
  const items: CartItem[] = []
  let skipped = 0
  for (const line of lines) {
    const product = byId.get(line.productId)
    if (!product) {
      skipped++
      continue
    }
    const lineExtras = product.allowExtras ? line.extraIds.flatMap((id) => extraById.get(id) ?? []) : []
    const removals = product.allowExtras ? normalizeRemovals(line.removals) : []
    items.push({ id: product.id, name: product.name, price: product.price, quantity: line.quantity, extras: lineExtras, removals })
  }
  return { items, skipped }
}
