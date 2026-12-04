// Formato que o Gemini devolve (saída estruturada, JSON Schema). Campos opcionais não são
// obrigatórios no esquema; o servidor confere tudo de novo em validate.ts.
// `transcript` vem PRIMEIRO (propertyOrdering, aceito pelo Gemini): o modelo transcreve o áudio
// inteiro antes de preencher o resto. Sem isso ele perdia a última frase ("Cartão.", "Nome Maria.").
export const VOICE_PROPERTY_ORDER = [
  "transcript",
  "items",
  "unknown",
  "pickup",
  "address",
  "paymentMethod",
  "changeFor",
  "paid",
  "customerName",
  "phone",
  "note",
] as const
export const PAYMENT_CHOICES = ["PIX", "DINHEIRO", "CARTAO", "NENHUM"] as const

export const VOICE_JSON_SCHEMA = {
  type: "object",
  properties: {
    transcript: {
      type: "string",
      description: "O áudio inteiro, palavra por palavra, do começo até a ÚLTIMA palavra (pagamento e nome costumam vir no fim).",
    },
    items: {
      type: "array",
      items: {
        type: "object",
        properties: {
          productId: { type: "integer", description: "id de um produto do cardápio" },
          quantity: { type: "integer" },
          extraIds: { type: "array", items: { type: "integer" }, description: "ids de acréscimos pedidos a mais" },
          removals: { type: "array", items: { type: "string" }, description: "ingredientes pedidos SEM, ex.: Tomate" },
          heard: { type: "string", description: "como o item foi falado" },
        },
        required: ["productId", "quantity", "extraIds", "removals", "heard"],
        propertyOrdering: ["heard", "productId", "quantity", "removals", "extraIds"],
      },
    },
    unknown: {
      type: "array",
      description: "itens pedidos que não existem no cardápio",
      items: {
        type: "object",
        properties: {
          heard: { type: "string" },
          quantity: { type: "integer" },
          reason: { type: "string" },
        },
        required: ["heard", "reason"],
      },
    },
    customerName: { type: "string" },
    phone: { type: "string" },
    pickup: { type: "boolean", description: "true se o cliente vai retirar no balcão" },
    address: {
      type: "object",
      properties: {
        street: { type: "string" },
        number: { type: "string" },
        neighborhood: { type: "string" },
        reference: { type: "string" },
      },
    },
    paymentMethod: { type: "string", enum: [...PAYMENT_CHOICES] },
    changeFor: { type: "number", description: "troco para quanto, em reais" },
    paid: { type: "boolean", description: "true se já pagou (pix pago)" },
    note: { type: "string", description: "observação que não é item nem endereço" },
  },
  required: ["transcript", "items", "unknown", "pickup", "paymentMethod", "paid"],
  propertyOrdering: [...VOICE_PROPERTY_ORDER],
} as const
