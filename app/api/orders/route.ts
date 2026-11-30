import { NextResponse } from "next/server"
import { readJson, toErrorResponse } from "@/lib/http"
import { parseOrderInput } from "@/lib/orders/input"
import { createOrder, getStoreOpen } from "@/lib/orders/service"
import { StoreClosedError, ValidationError, type OrderInput } from "@/lib/orders/types"
import { shopOrderMessage } from "@/lib/domain/whatsapp"

// O link do cliente não oferece retirada e não marca "Pago"; o resto vem do formulário.
function webOrderInput(parsed: OrderInput): OrderInput {
  const input: OrderInput = {
    ...parsed,
    pickup: false,
    paid: false,
    changeFor: parsed.paymentMethod === "DINHEIRO" ? parsed.changeFor : null,
  }
  if (!input.customerName) throw new ValidationError("Informe seu nome")
  if (input.items.length === 0) throw new ValidationError("Escolha pelo menos um item")
  if (!input.paymentMethod) throw new ValidationError("Escolha a forma de pagamento")
  if (!input.address) throw new ValidationError("Informe o endereço de entrega")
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
        items: order.items.map((i) => ({ name: i.name, quantity: i.quantity, extras: i.extras, lineTotal: i.lineTotal })),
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
