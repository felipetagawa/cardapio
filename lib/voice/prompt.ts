import type { Catalog } from "@/lib/catalog"

/** "order": o pedido inteiro. "item": só um sabor, falado de novo no card "Entendi" ("Falar o sabor"). */
export type VoiceMode = "order" | "item"

// Instrução para o Gemini. O cardápio vai como dado (JSON), não como texto livre.
export function buildVoicePrompt(catalog: Catalog, mode: VoiceMode = "order"): string {
  const menu = {
    produtos: catalog.products.map((p) => ({
      id: p.id,
      nome: p.name,
      categoria: p.categoryName,
      ingredientes: p.ingredients,
      aceitaAcrescimo: p.allowExtras,
    })),
    acrescimos: catalog.extras.map((e) => ({ id: e.id, nome: e.name, preco: e.price })),
    pagamentos: ["PIX", "DINHEIRO", "CARTAO"],
  }
  if (mode === "item") {
    return [
      "Você anota pedidos de uma pastelaria (Japa Pastel, José Bonifácio-SP). O áudio é curto: o atendente fala o nome de UM sabor (ou bebida) que a anotação anterior não achou no cardápio.",
      "Escreva em 'transcript' o que foi dito. Ache o produto em CARDAPIO.produtos e ponha em 'items' com quantity 1; o que foi ouvido vai em 'heard'.",
      "- Use apenas ids que existem em CARDAPIO.produtos. Nunca invente produto. 'frango com catupiry' é 'Frango c/ Catupiry'; 'coca dois litros' é 'Coca-Cola 2 L'.",
      "- Se não existir no cardápio, deixe 'items' vazio e ponha em 'unknown' o que foi ouvido.",
      "- Não há endereço, pagamento nem nome neste áudio: pickup false, paymentMethod NENHUM, paid false.",
      "",
      `CARDAPIO = ${JSON.stringify(menu)}`,
    ].join("\n")
  }
  return [
    "Você anota pedidos de uma pastelaria (Japa Pastel, José Bonifácio-SP). O áudio é o atendente falando um pedido em português do Brasil.",
    "PRIMEIRO escute o áudio inteiro, até o fim, e escreva tudo em 'transcript', palavra por palavra, sem pular a última frase. Pagamento ('cartão', 'pix', 'dinheiro') e nome do cliente ('nome Maria') costumam vir NO FIM, numa frase curta: não deixe de fora.",
    "Só depois preencha os outros campos a partir do 'transcript' completo. Devolva só o JSON do esquema. Regras:",
    "- Use apenas ids que existem em CARDAPIO.produtos. Nunca invente produto. 'Pizza' sozinho é o produto Pizza; 'frango com catupiry' é 'Frango c/ Catupiry'; 'coca dois litros' é 'Coca-Cola 2 L'.",
    "- Item que não existe no cardápio (ex.: pastel de camarão) vai em 'unknown', com o que foi ouvido em 'heard' e a quantidade.",
    "- Quantidade falada por extenso vira número ('duas pizza' = 2). 'um' ou 'uma' = 1 ('uma de frango' = 1). Sem quantidade, 1.",
    "- Número que é tamanho, não quantidade: 'coca dois litros' é 1 Coca-Cola 2 L; '600 ml', 'lata' e '2 L' também são tamanho, não quantidade.",
    "- 'sem tomate', 'sem cebola': coloque em 'removals' do item, só o ingrediente ('Tomate'), mesmo que não esteja na lista de ingredientes.",
    "- 'com bacon a mais', 'turbinado com ovo': ids em 'extraIds', só de CARDAPIO.acrescimos e só se o produto aceitaAcrescimo.",
    "- 'vai retirar', 'busca no balcão': pickup true. Entrega: pickup false e o endereço em 'address' como foi falado, número em algarismos ('quatrocentos e cinquenta' = '450').",
    "- Pagamento: PIX, DINHEIRO ou CARTAO; se não falou, NENHUM. 'troco pra cem' = changeFor 100. 'pix já pago' = paid true.",
    "- Nome do cliente e telefone só se forem ditos. Outras instruções (ex.: 'portão azul', 'bem passado') em 'note'.",
    "- 'transcript' é o que foi dito, palavra por palavra. Se não houver fala, transcript vazio e listas vazias.",
    "",
    `CARDAPIO = ${JSON.stringify(menu)}`,
  ].join("\n")
}
