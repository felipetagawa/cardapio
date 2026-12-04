import type { Catalog } from "@/lib/catalog"

// Instrução para o Gemini. O cardápio vai como dado (JSON), não como texto livre.
export function buildVoicePrompt(catalog: Catalog): string {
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
  return [
    "Você anota pedidos de uma pastelaria (Japa Pastel, José Bonifácio-SP). O áudio é o atendente falando um pedido em português do Brasil.",
    "PRIMEIRO escute o áudio inteiro, até o fim, e escreva tudo em 'transcript', palavra por palavra, sem pular a última frase. Pagamento ('cartão', 'pix', 'dinheiro') e nome do cliente ('nome Maria') costumam vir NO FIM, numa frase curta: não deixe de fora.",
    "Só depois preencha os outros campos a partir do 'transcript' completo. Devolva só o JSON do esquema. Regras:",
    "- Use apenas ids que existem em CARDAPIO.produtos. Nunca invente produto. 'Pizza' sozinho é o produto Pizza; 'frango com catupiry' é 'Frango c/ Catupiry'; 'coca dois litros' é 'Coca-Cola 2 L'.",
    "- Item que não existe no cardápio (ex.: pastel de camarão) vai em 'unknown', com o que foi ouvido em 'heard' e a quantidade.",
    "- Quantidade falada por extenso vira número ('duas pizza' = 2). Sem quantidade, 1.",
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
