import { groupExtraNames } from "./extras"
import { removalsKey } from "./removals"

export type OrderSnapshot = {
  /** `removals` falta nos retratos gravados antes de existir "tirar ingrediente". */
  lines: { name: string; quantity: number; extras: string[]; removals?: string[] }[]
  address: string | null
  note: string | null
}

type Entry = { label: string; quantity: number }

function tally(lines: OrderSnapshot["lines"]): Map<string, Entry> {
  const map = new Map<string, Entry>()
  for (const l of lines) {
    const extras = [...l.extras].sort()
    const removals = l.removals ?? []
    const key = `${l.name}|${extras.join("+")}|${removalsKey(removals)}`
    const details = [
      ...(extras.length > 0 ? [`+ ${groupExtraNames(extras).join(", ")}`] : []),
      ...removals.map((r) => `sem ${r.toLocaleLowerCase("pt-BR")}`),
    ]
    const label = details.length > 0 ? `${l.name} (${details.join(", ")})` : l.name
    const prev = map.get(key)
    map.set(key, { label, quantity: (prev?.quantity ?? 0) + l.quantity })
  }
  return map
}

export function describeChanges(
  before: OrderSnapshot,
  after: OrderSnapshot,
): { summary: string; itemsChanged: boolean; reprint: boolean } {
  const b = tally(before.lines)
  const a = tally(after.lines)
  const increases: string[] = []
  const decreases: string[] = []

  for (const key of Array.from(new Set([...Array.from(a.keys()), ...Array.from(b.keys())]))) {
    const diff = (a.get(key)?.quantity ?? 0) - (b.get(key)?.quantity ?? 0)
    const label = (a.get(key) ?? b.get(key))!.label
    if (diff > 0) increases.push(`+${diff} ${label}`)
    else if (diff < 0) decreases.push(`${diff} ${label}`)
  }

  const parts = [...increases, ...decreases]
  if (!sameAddress(before.address, after.address)) parts.push("Endereço alterado")
  if ((before.note ?? "") !== (after.note ?? "")) {
    parts.push(after.note ? `Obs.: ${after.note}` : "Obs. removida")
  }

  return {
    summary: parts.join(", "),
    itemsChanged: increases.length + decreases.length > 0,
    reprint: parts.length > 0,
  }
}

// O painel separa rua e número e junta de novo como "Rua X, 115": espaço em volta da vírgula, a mais
// ou maiúscula não é mudança de endereço.
const addressKey = (a: string | null) => (a ?? "").replace(/\s*,\s*/g, ", ").replace(/\s+/g, " ").trim().toLowerCase()
export const sameAddress = (a: string | null, b: string | null) => addressKey(a) === addressKey(b)
