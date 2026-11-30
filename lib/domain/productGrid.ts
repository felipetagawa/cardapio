// Posição do produto na grade do Lançar: linha (recheio) e coluna (0 puro ... 3 c/ Catupiry).
// Campo ausente (`undefined`) não mexe no valor gravado; vazio ou inválido apaga a posição.
export type ProductGrid = { gridRow?: string | null; gridCol?: number | null }

export function parseProductGrid(body: { gridRow?: unknown; gridCol?: unknown }): ProductGrid {
  const out: ProductGrid = {}
  if (body.gridRow !== undefined) {
    out.gridRow = typeof body.gridRow === "string" && body.gridRow.trim() ? body.gridRow.trim() : null
  }
  if (body.gridCol !== undefined) {
    const col = typeof body.gridCol === "string" && body.gridCol.trim() !== "" ? Number(body.gridCol) : body.gridCol
    out.gridCol = typeof col === "number" && Number.isInteger(col) && col >= 0 && col <= 3 ? col : null
  }
  return out
}
