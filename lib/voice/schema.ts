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
  "secondPayment",
  "paymentAmount",
  "secondAmount",
  "splitHalf",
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
    secondPayment: { type: "string", enum: [...PAYMENT_CHOICES], description: "a outra forma, se o cliente vai pagar o mesmo pedido de duas formas; senão, NENHUM" },
    paymentAmount: { type: "number", description: "com duas formas: quanto em paymentMethod, em reais, só se foi dito" },
    secondAmount: { type: "number", description: "com duas formas: quanto em secondPayment, em reais, só se foi dito" },
    splitHalf: { type: "boolean", description: "true se disse metade em cada forma" },
    changeFor: { type: "number", description: "troco para quanto, em reais" },
    paid: { type: "boolean", description: "true se já pagou (pix pago)" },
    note: { type: "string", description: "observação que não é item nem endereço" },
  },
  required: ["transcript", "items", "unknown", "pickup", "paymentMethod", "secondPayment", "paid"],
  propertyOrdering: [...VOICE_PROPERTY_ORDER],
} as const

export const CHAT_INTENTS = ["PEDIDO", "PERGUNTA", "SAUDACAO", "CANCELAR", "RECLAMACAO", "COMPROVANTE", "OUTRO"] as const
/** Print do atalho: mídia do cliente que pode ter parte do pedido e não dá para ler na tela. */
export const UNREAD_CHOICES = ["NENHUM", "AUDIO", "FOTO"] as const
export const UNCLEAR_KINDS = ["SABOR", "TAMANHO", "QUANTIDADE"] as const
export const QUESTION_TOPICS = ["PRECO", "SABORES", "TAXA", "HORARIO", "PAGAMENTO", "OUTRA"] as const

const { transcript: _transcript, items: voiceItems, ...orderProperties } = VOICE_JSON_SCHEMA.properties
const { extraIds, removals } = voiceItems.items.properties

/**
 * Conversa do WhatsApp em texto: os campos do pedido, mais o que ficou em dúvida, o que o cliente
 * perguntou e o que ele quer. Sem `transcript`: a conversa já é texto.
 */
export const CHAT_JSON_SCHEMA = {
  type: "object",
  properties: {
    items: {
      ...voiceItems,
      items: {
        ...voiceItems.items,
        properties: {
          ...voiceItems.items.properties,
          quantity: { type: "integer", description: "total deste sabor que o cliente pediu, contando os diferentes" },
          exceptions: {
            type: "array",
            description: "pastéis deste item que são diferentes dos outros",
            items: {
              type: "object",
              properties: { quantity: { type: "integer", description: "quantos são assim" }, removals, extraIds },
              required: ["quantity", "removals", "extraIds"],
              propertyOrdering: ["quantity", "removals", "extraIds"],
            },
          },
        },
        required: [...voiceItems.items.required, "exceptions"],
        propertyOrdering: [...voiceItems.items.propertyOrdering, "exceptions"],
      },
    },
    ...orderProperties,
    unclear: {
      type: "array",
      description: "itens pedidos que não dá para lançar sem perguntar",
      items: {
        type: "object",
        properties: {
          heard: { type: "string", description: "como o cliente escreveu" },
          kind: { type: "string", enum: [...UNCLEAR_KINDS] },
          options: { type: "array", items: { type: "integer" }, description: "ids de produtos possíveis" },
        },
        required: ["heard", "kind", "options"],
        propertyOrdering: ["heard", "kind", "options"],
      },
    },
    usualAddress: { type: "boolean", description: "true se pediu para o endereço de sempre, sem dizer qual" },
    noChange: { type: "boolean", description: "true se disse que não precisa de troco" },
    questions: {
      type: "array",
      description: "perguntas do cliente ainda sem resposta da loja",
      items: {
        type: "object",
        properties: {
          topic: { type: "string", enum: [...QUESTION_TOPICS] },
          productId: { type: "integer" },
          heard: { type: "string", description: "a pergunta, como o cliente escreveu" },
        },
        required: ["topic", "heard"],
        propertyOrdering: ["heard", "topic", "productId"],
      },
    },
    intent: { type: "string", enum: [...CHAT_INTENTS] },
  },
  required: ["items", "unknown", "unclear", "pickup", "usualAddress", "paymentMethod", "secondPayment", "noChange", "paid", "questions", "intent"],
  propertyOrdering: [
    "items", "unknown", "unclear", "pickup", "address", "usualAddress", "paymentMethod", "secondPayment", "paymentAmount",
    "secondAmount", "splitHalf", "changeFor", "noChange", "paid",
    "customerName", "phone", "note", "questions", "intent",
  ],
} as const

/**
 * Print do atalho do iPhone: os campos da conversa, mais o texto lido (para juntar com o print
 * seguinte), o nome no topo da tela (para saber de quem é) e o que a tela não mostra do pedido
 * (mídia, ou começo acima da tela).
 */
export const SNAP_JSON_SCHEMA = {
  ...CHAT_JSON_SCHEMA,
  properties: {
    transcript: { type: "string", description: "as mensagens do pedido atual, na ordem, uma por linha, 'cliente:' ou 'loja:', sem horários" },
    contactTitle: { type: "string", description: "o texto do topo da conversa, como está na tela" },
    unread: {
      type: "string",
      enum: [...UNREAD_CHOICES],
      description: "áudio (AUDIO) ou foto, vídeo ou documento (FOTO) do cliente no pedido atual que pode ter parte do pedido",
    },
    cutStart: { type: "boolean", description: "true se a primeira mensagem do pedido na tela continua algo que não aparece" },
    ...CHAT_JSON_SCHEMA.properties,
  },
  required: ["transcript", "contactTitle", "unread", "cutStart", ...CHAT_JSON_SCHEMA.required],
  propertyOrdering: ["transcript", "contactTitle", "unread", "cutStart", ...CHAT_JSON_SCHEMA.propertyOrdering],
} as const
