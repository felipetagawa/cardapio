# Tirar ingrediente e cupom novo

Data: 2026-12-03. Design aprovado pelo Felipe pela sessão principal. As duas partes saem juntas.

## Por quê

Clientes pedem "sem tomate", "sem cebola". Hoje isso só cabe na observação do pedido, e a cozinha não vê. O exemplo do Felipe é "Pizza, sem tomate", e vale para todo sabor. O cupom também precisa mostrar o pedido de longe, com o "SEM" saltando aos olhos.

## O que não entra

- Preço muda por tirar ingrediente: não muda. Tirar é de graça.
- Ingrediente por versão gerado automaticamente (por exemplo, a partir do nome "c/ Catupiry"): não. O Felipe preenche.
- Firmware: não muda. Tamanhos, inverso e imagem são comandos ESC/POS comuns.

## O que seria falhar

- A cozinha não ver o "sem" no cupom ou no cartão da fila.
- O mesmo pastel com e sem tomate virar uma linha só.
- Um cupom grande ou lento demais para a estação. O limite é MAX_JOB_BYTES = 64 KB, e os pedaços são de 100 bytes a cada 60 ms.

## 1. Dados

- **`Product.ingredients String[] @default([])`.**
  - A migração preenche Especiais e Gourmet partindo a descrição.
  - Exemplo: "Presunto, mussarela, bacon, catupiry, tomate, ovo, azeitona e orégano." vira Presunto, Mussarela, Bacon, Catupiry, Tomate, Ovo, Azeitona, Orégano.
  - Regras: tira o ponto final, troca o último " e " por vírgula e põe a primeira letra maiúscula.
  - O SQL fica na migração, porque o build roda `prisma migrate deploy` e assim a produção recebe junto.
  - O seed usa a mesma regra, numa função TS testada.
  - Os salgados começam vazios.
- **`OrderItem.removals String[] @default([])`.**
  - Guarda o que foi tirado, com o texto do jeito que aparece: "Tomate", ou o texto livre de "Outro".
  - Normalização: tira espaços, deixa vazios de fora, junta repetidos sem olhar maiúscula/minúscula e corta em 40 letras. No máximo 8 por item.
- **Identidade da linha:** produto + acréscimos + o que foi tirado. As remoções entram ordenadas sem diferenciar maiúscula/minúscula, igual aos acréscimos hoje.
- **Validação no servidor:** tirar ingrediente só vale onde a categoria aceita acréscimo (pastéis). Igual aos acréscimos.
- **Editor de produto do painel:** campo "Ingredientes", separado por vírgula.

## 2. Cliente: "Seu pedido" (CheckoutClient)

- **Botão "Tirar"** ao lado de "Turbinar", nos itens que aceitam acréscimo.
- **Janela do "Tirar":**
  - mostra os ingredientes do produto como botões ("sem X") e um campo "Outro" com "Pôr";
  - lista vazia: só "Outro";
  - segue o mesmo jeito da janela de acréscimos: aplica em "Pronto".
- **Na linha do pedido:** "Sem tomate, sem cebola" embaixo do item.
- **"Pedir de novo" e carrinho salvo** guardam as remoções.
- **Mensagem do WhatsApp:** cada remoção vira uma linha "   sem tomate".

## 3. Painel

- **Lançar pedido, em "No pedido" (OrderLines):**
  - botão "Tirar" ao lado de "Turbinar", com os mesmos botões de ingrediente e o "Outro";
  - numa linha com várias unidades, vale para 1 pastel, como o acréscimo hoje.
- **Fila, Saída e Histórico:**
  - o cartão da Fila mostra "sem tomate" em destaque;
  - a Saída e o Histórico não listam itens hoje, então não precisam de mudança;
  - a tela do pedido aberta pelo Histórico é o formulário (OrderLines), que já mostra as remoções.
- **Editar** mantém as remoções. Uma mudança entra no resumo ("+1 Pizza (sem tomate)") e gera o cupom ALTERADO.

## 4. Cupom novo (lib/printing/receipt.ts + escpos.ts)

Papel de 58 mm: 384 pontos, 32 colunas.

- **Tamanhos em `ReceiptLine`:**
  - `normal`
  - `tall`: altura dupla, 32 colunas
  - `big`: 2×2, 16 colunas
  - `huge`: 3×3, 10 colunas
- **Inverso:** `invert` (GS B). A linha é completada com espaços até a largura, para a faixa preta pegar a linha toda.
- **Logo:** `image`, com GS v 0. É o `logo-termica.png` de 320×112 pontos, gravado no repositório como bytes prontos (`lib/printing/logo.ts`, cerca de 4,5 KB). O PNG e o `logo.py` ficam em `tools/cupom/`.
- **Duas chaves em `lib/printing/constants.ts`:**
  - `RECEIPT_INVERT`: sem inverso, a linha sai em negrito e um tamanho acima (big). É para o caso de o clone MPT-II não aceitar GS B.
  - `RECEIPT_LOGO`: tira o logo se a impressão ficar lenta.
- **Ordem do cupom novo:**
  1. logo;
  2. "Pedido pelo app · dd/mm hh:mm", ou "Lançado no painel · dd/mm hh:mm";
  3. "#N" em huge, inverso;
  4. ENTREGA ou RETIRADA NO BALCÃO, em big;
  5. nome do cliente em big;
  6. linha de "=";
  7. cada item "2x Pizza" em tall e negrito, com "SEM TOMATE" em tall, negrito e inverso, e "+ Bacon" em negrito;
  8. linha de "=";
  9. "OBS: …" em tall;
  10. "ENTREGAR EM:" e o endereço e o bairro em tall e negrito;
  11. Itens e Entrega com o valor alinhado à direita;
  12. TOTAL em big;
  13. linha do pagamento em tall, negrito e inverso: "PIX · PAGO", "PIX", "CARTÃO · LEVAR MAQUININHA", "DINHEIRO · TROCO R$ 16,00", "DINHEIRO" ou "PAGAMENTO A COMBINAR";
  14. rodapé: "Obrigado pela preferência!", "Peça: (17) 99608-0208" e "@japapastel10".
- **Outros cupons, no mesmo estilo:**
  - CANCELADO: faixa "CANCELADO" inversa, #N, quem pediu, hora e o aviso;
  - ALTERADO: faixa "ALTERADO", "JOGUE FORA O CUPOM ANTERIOR" e "Mudou: …", depois o corpo;
  - 2a VIA: faixa "2a VIA", depois o corpo.
- **TESTE:** usa todos os elementos (logo, inverso, tall, big e huge, acentos, régua de 32 colunas), para o Felipe conferir a impressora com "Imprimir teste".
- **Tamanho e velocidade:**
  - o cupom fica perto de 6 KB, bem abaixo de 64 KB;
  - com 100 bytes a cada 60 ms, o logo custa cerca de 2,7 s de envio;
  - `CHUNK_SIZE` e `CHUNK_DELAY_MS` passam a aceitar variável de ambiente (`STATION_CHUNK_SIZE`, `STATION_CHUNK_DELAY_MS`), para ajustar depois do teste na impressora real sem mexer no código.

## Abordagens

1. **Lista de ingredientes por produto, com texto livre (escolhida):** a cozinha recebe palavras certas ("sem tomate") e o cliente tem o "Outro" para o resto.
2. **Só texto livre por item:** mais simples, mas o cliente erra a grafia e o painel perde os botões rápidos.
3. **Remoções como "acréscimos negativos" na tabela Extra:** mistura preço com ingrediente e exige cadastro duplo. Descartada.

## Decisões minhas (para revisão)

- **Limites:** 8 remoções por item, 40 letras cada.
- **Separador:** "·" do cp850 no cupom.
- **TOTAL** sem "R$", para caber em 16 colunas.
- **Histórico e Saída** sem lista de itens, como hoje.
