export function normalize(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
}

export const SEARCH_ALIASES: Record<string, string[]> = {
  queijo: ["mussarela"],
  mucarela: ["mussarela"],
  muzzarela: ["mussarela"],
  refri: ["coca", "guarana"],
  refrigerante: ["coca", "guarana"],
}

function chunkMatches(name: string, chunk: string): boolean {
  if (name.includes(chunk)) return true
  if (chunk.length < 3) return false
  return Object.entries(SEARCH_ALIASES).some(
    ([key, values]) => key.startsWith(chunk) && values.some((v) => name.includes(v)),
  )
}

export function matchesQuery(name: string, query: string): boolean {
  const chunks = normalize(query).split(/\s+/).filter(Boolean)
  const n = normalize(name)
  return chunks.every((c) => chunkMatches(n, c))
}

/** Busca do cardápio do cliente: o termo pode estar no nome, nos ingredientes (descrição) ou na categoria. */
export function productMatches(
  p: { name: string; description: string | null; categoryName: string },
  query: string,
): boolean {
  return matchesQuery([p.name, p.description ?? "", p.categoryName].join(" "), query)
}
