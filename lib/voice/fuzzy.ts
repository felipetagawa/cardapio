import type { CatalogProduct } from "@/lib/catalog"

// "Você quis dizer": nomes do cardápio mais parecidos com o que foi ouvido, sem ligar para acento,
// maiúscula, "pastel de" ou "c/" x "com".

export function normalizeName(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\bc\//g, "com ")
    .replace(/\bpasteis?\b|\bpastel\b|\bde\b|\bdo\b|\bda\b/g, " ")
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
}

function bigrams(text: string): string[] {
  const s = ` ${text} `
  const out: string[] = []
  for (let i = 0; i < s.length - 1; i++) out.push(s.slice(i, i + 2))
  return out
}

/** Parecença de 0 a 1 (Dice sobre pares de letras). */
export function similarity(a: string, b: string): number {
  const x = bigrams(normalizeName(a))
  const y = bigrams(normalizeName(b))
  if (x.length === 0 || y.length === 0) return 0
  const pool = new Map<string, number>()
  for (const g of y) pool.set(g, (pool.get(g) ?? 0) + 1)
  let hits = 0
  for (const g of x) {
    const n = pool.get(g) ?? 0
    if (n > 0) {
      hits++
      pool.set(g, n - 1)
    }
  }
  return (2 * hits) / (x.length + y.length)
}

function score(heard: string, name: string): number {
  const h = normalizeName(heard)
  const n = normalizeName(name)
  if (!h || !n) return 0
  const words = h.split(" ")
  const shared = words.filter((w) => w.length > 2 && n.split(" ").some((v) => v === w || similarity(v, w) > 0.7)).length
  return Math.max(similarity(h, n), shared / Math.max(words.length, 1) * 0.9)
}

export function closestProducts(heard: string, products: CatalogProduct[], n = 3): { productId: number; name: string }[] {
  return products
    .map((p) => ({ productId: p.id, name: p.name, s: score(heard, p.name) }))
    .sort((a, b) => b.s - a.s || a.name.length - b.name.length)
    .slice(0, n)
    .map(({ productId, name }) => ({ productId, name }))
}
