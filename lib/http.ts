import { NextResponse } from "next/server"
import { InvalidTransitionError, ItemsLockedError, OrderClosedError } from "@/lib/domain/stage"
import { ChangeNotSeenError, ConversationChangedError, NotFoundError, StoreClosedError, ValidationError } from "@/lib/orders/types"
import { PairingError, StationAuthError } from "@/lib/printing/errors"

const CONFLICTS: [new (...args: never[]) => Error, string][] = [
  [ItemsLockedError, "Pedido já saiu: só pagamento e observação podem mudar"],
  [OrderClosedError, "Pedido encerrado"],
  [InvalidTransitionError, "Esse pedido não está nessa etapa"],
  [StoreClosedError, "Fechado agora"],
  [ChangeNotSeenError, "Veja a mudança antes de marcar pronto"],
  [ConversationChangedError, "Chegou mensagem nova. Confira antes de lançar"],
]

export function toErrorResponse(e: unknown): NextResponse {
  if (e instanceof ValidationError) return NextResponse.json({ error: e.message }, { status: 400 })
  if (e instanceof NotFoundError) return NextResponse.json({ error: e.message }, { status: 404 })
  if (e instanceof PairingError) return NextResponse.json({ error: "Código inválido ou vencido" }, { status: 403 })
  if (e instanceof StationAuthError) return NextResponse.json({ error: "Estação não autorizada" }, { status: 401 })
  for (const [Type, message] of CONFLICTS) {
    if (e instanceof Type) return NextResponse.json({ error: message }, { status: 409 })
  }
  console.error(e)
  return NextResponse.json({ error: "Erro inesperado" }, { status: 500 })
}

export async function readJson(req: Request): Promise<unknown> {
  try {
    return await req.json()
  } catch {
    throw new ValidationError("Corpo inválido")
  }
}

export function parseId(raw: string): number {
  const id = Number(raw)
  if (!Number.isInteger(id) || id < 1) throw new ValidationError("Pedido inválido")
  return id
}
