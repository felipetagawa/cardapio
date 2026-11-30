export type PaymentMethod = "PIX" | "DINHEIRO" | "CARTAO"

export function formatBRL(value: number): string {
  const [int, dec] = value.toFixed(2).split(".")
  return `R$ ${int.replace(/\B(?=(\d{3})+(?!\d))/g, ".")},${dec}`
}

const PAYMENT_LABELS: Record<PaymentMethod, string> = {
  PIX: "Pix",
  DINHEIRO: "Dinheiro",
  CARTAO: "Cartão",
}

export function paymentLabel(m: PaymentMethod): string {
  return PAYMENT_LABELS[m]
}
