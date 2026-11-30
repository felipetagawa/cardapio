export type Stage = "DRAFT" | "QUEUED" | "READY" | "OUT" | "DELIVERED" | "PICKED_UP" | "CANCELED"
export type StageAction = "ready" | "unready" | "dispatch" | "undispatch" | "deliver" | "cancel"

export const ACTIVE_STAGES: Stage[] = ["DRAFT", "QUEUED", "READY", "OUT"]

export class InvalidTransitionError extends Error {}
export class ItemsLockedError extends Error {}
export class OrderClosedError extends Error {}

export function isComplete(o: { itemCount: number; pickup: boolean; address: string | null }): boolean {
  return o.itemCount > 0 && (o.pickup || (o.address ?? "").trim() !== "")
}

export function resolveStageAfterEdit(
  prev: Stage,
  o: { complete: boolean; itemsChanged: boolean }
): Stage {
  switch (prev) {
    case "DRAFT":
    case "QUEUED":
      return o.complete ? "QUEUED" : "DRAFT"
    case "READY":
      if (!o.complete) return "DRAFT"
      return o.itemsChanged ? "QUEUED" : "READY"
    case "OUT":
      if (o.itemsChanged) throw new ItemsLockedError("Itens não podem mudar depois que o pedido saiu")
      return "OUT"
    default:
      throw new OrderClosedError("Pedido encerrado não pode ser editado")
  }
}

export function applyAction(stage: Stage, action: StageAction, pickup: boolean): Stage {
  switch (action) {
    case "ready":
      if (stage === "QUEUED") return "READY"
      break
    case "unready":
      if (stage === "READY") return "QUEUED"
      break
    case "dispatch":
      if (stage === "READY") return pickup ? "PICKED_UP" : "OUT"
      break
    case "undispatch":
      if (stage === "OUT") return "READY"
      break
    case "deliver":
      if (stage === "OUT") return "DELIVERED"
      break
    case "cancel":
      if (ACTIVE_STAGES.includes(stage)) return "CANCELED"
      break
  }
  throw new InvalidTransitionError(`Ação "${action}" não vale para a etapa ${stage}`)
}
