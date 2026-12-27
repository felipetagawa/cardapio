import { NextResponse } from "next/server"
import { readJson, toErrorResponse } from "@/lib/http"
import { parseOrderInput } from "@/lib/orders/input"
import { createOrder, getStoreOpen } from "@/lib/orders/service"
import { StoreClosedError, ValidationError, type OrderInput } from "@/lib/orders/types"
import { shopOrderMessage } from "@/lib/domain/whatsapp"

// Limites do pedido público: o link é aberto, então tamanho e quantidade têm teto.
const MAX_LINES = 30
const MAX_NAME = 80
const MAX_ADDRESS = 200
const MAX_NEIGHBORHOOD = 80

function tooLong(value: string | null, max: number) {
  return value !== null && value.length > max
}

// O link do cliente não oferece retirada, não marca "Pago" e não tem observação; o resto vem do formulário.
function webOrderInput(parsed: OrderInput): OrderInput {
  const input: OrderInput = {
    ...parsed,
    pickup: false,
    paid: false,
    note: null,
    split: null,
    changeFor: parsed.paymentMethod === "DINHEIRO" ? parsed.changeFor : null,
    // O cliente vê o preço antes de pedir: a taxa segue a regra automática, nunca a escolha dele.
    chargeDelivery: undefined,
  }
  if (!input.customerName) throw new ValidationError("Informe seu nome")
  if (input.items.length === 0) throw new ValidationError("Escolha pelo menos um item")
  if (input.items.length > MAX_LINES) throw new ValidationError(`No máximo ${MAX_LINES} itens diferentes por pedido`)
  if (!input.paymentMethod) throw new ValidationError("Escolha a forma de pagamento")
  if (!input.address) throw new ValidationError("Informe o endereço de entrega")
  if (tooLong(input.customerName, MAX_NAME)) throw new ValidationError(`Nome com no máximo ${MAX_NAME} letras`)
  if (tooLong(input.address, MAX_ADDRESS)) throw new ValidationError(`Endereço com no máximo ${MAX_ADDRESS} letras`)
  if (tooLong(input.neighborhood, MAX_NEIGHBORHOOD)) throw new ValidationError(`Bairro com no máximo ${MAX_NEIGHBORHOOD} letras`)
  return input
}

export async function POST(req: Request) {
  try {
    const parsed = parseOrderInput(await readJson(req))
    if (!(await getStoreOpen())) throw new StoreClosedError()
    const order = await createOrder(webOrderInput(parsed), { source: "WEB" })
    return NextResponse.json(
      {
        number: order.number,
        subtotal: order.subtotal,
        deliveryFee: order.deliveryFee,
        total: order.total,
        message: shopOrderMessage(order),
        items: order.items.map((i) => ({ name: i.name, quantity: i.quantity, extras: i.extras, removals: i.removals, lineTotal: i.lineTotal })),
        address: order.address,
        neighborhood: order.neighborhood,
        paymentMethod: order.paymentMethod,
        changeFor: order.changeFor,
      },
      { status: 201 }
    )
  } catch (e) {
    return toErrorResponse(e)
  }
}
