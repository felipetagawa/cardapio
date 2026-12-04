export const DELIVERY_FEE = 5
export const FREE_DELIVERY_FROM = 30

export type PricedLine = { unitPrice: number; extrasPrice: number; quantity: number }

const toCents = (value: number) => Math.round(value * 100)

/**
 * `chargeDelivery`: a taxa escolhida no painel (ligada = R$ 5, desligada = sem taxa). Sem escolha
 * (link do cliente), vale a regra automática: R$ 5 abaixo de R$ 30. Retirada nunca tem taxa.
 */
export function priceOrder(
  lines: PricedLine[],
  pickup: boolean,
  chargeDelivery?: boolean
): { subtotal: number; deliveryFee: number; total: number } {
  const subtotalCents = lines.reduce(
    (sum, line) => sum + (toCents(line.unitPrice) + toCents(line.extrasPrice)) * line.quantity,
    0
  )
  const charge = chargeDelivery ?? subtotalCents < toCents(FREE_DELIVERY_FROM)
  const deliveryCents = pickup || subtotalCents === 0 || !charge ? 0 : toCents(DELIVERY_FEE)
  return {
    subtotal: subtotalCents / 100,
    deliveryFee: deliveryCents / 100,
    total: (subtotalCents + deliveryCents) / 100,
  }
}

export function changeToBring(total: number, changeFor: number | null): number | null {
  if (changeFor === null || changeFor < total) return null
  return (toCents(changeFor) - toCents(total)) / 100
}
