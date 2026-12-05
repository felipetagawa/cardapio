// Quais acréscimos valem para cada produto.
// - Categoria com lista própria (ex.: Doces → Canela) usa só essa lista.
// - As outras que aceitam acréscimo (Especiais, Gourmet) usam a lista dos Salgados.
// - O resto (Bebidas) não tem acréscimo.
export const SHARED_EXTRAS_CATEGORY = "salgados"

/** Quantas vezes o mesmo acréscimo pode ir no mesmo pastel ("carne + carne"). */
export const MAX_SAME_EXTRA = 3
/** Acréscimos por pastel, somando os repetidos. */
export const MAX_EXTRAS_PER_ITEM = 10

export function extrasFor<E extends { categorySlug: string }>(
  product: { categorySlug: string; allowExtras: boolean },
  extras: E[]
): E[] {
  const own = extras.filter((e) => e.categorySlug === product.categorySlug)
  if (own.length > 0) return own
  if (!product.allowExtras) return []
  return extras.filter((e) => e.categorySlug === SHARED_EXTRAS_CATEGORY)
}

/** ["Carne moída", "Azeitona", "Carne moída"] → ["2x Carne moída", "Azeitona"]. */
export function groupExtraNames(names: string[]): string[] {
  const counts = new Map<string, number>()
  for (const n of names) counts.set(n, (counts.get(n) ?? 0) + 1)
  return Array.from(counts, ([n, c]) => (c > 1 ? `${c}x ${n}` : n))
}

/** Ordem alfabética (pt-BR): no painel o olho já sabe onde procurar. */
export function byName<E extends { name: string }>(extras: E[]): E[] {
  return [...extras].sort((a, b) => a.name.localeCompare(b.name, "pt-BR", { sensitivity: "base" }))
}
