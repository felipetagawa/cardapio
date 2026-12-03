# Tirar ingrediente e cupom novo: plano de implementação

> **Para agentes:** SUB-SKILL OBRIGATÓRIA: superpowers:executing-plans (na própria sessão). Os passos usam caixas de seleção (`- [ ]`).

**Objetivo:** permitir "sem tomate" (e o texto livre de "Outro") por item, no link do cliente e no painel, gravado no pedido. Junto, trocar o cupom térmico pelo layout novo, com logo, inverso e tamanhos grandes.

**Arquitetura:**
- O dado novo fica em `Product.ingredients` e `OrderItem.removals`, as duas como `String[]`.
- A lógica pura fica em `lib/domain/removals.ts`: normalizar, chave e texto "sem x".
- `removals` segue o mesmo caminho dos acréscimos hoje: entrada → serviço → QueueOrder → snapshot e mudanças → cupom e WhatsApp.
- O cupom usa um `ReceiptLine` mais rico, e o `escpos.ts` o traduz para bytes.

**Tecnologias:** Prisma 5 + Postgres, Next 13.5, vitest. A imagem do logo é tratada com Python/Pillow só para gerar os bytes.

**Spec:** `docs/superpowers/specs/2026-12-03-tirar-ingrediente-cupom-design.md`

## Regras gerais

- **Remoções:** até 8 por item, cada uma com até 40 letras; repetidas, sem diferença de maiúscula/minúscula, viram uma.
- **Onde vale:** só em produto cuja categoria tem `allowExtras` (no servidor, `ValidationError("<produto> não aceita tirar ingrediente")`).
- **Textos no cupom:**
  - "Pedido pelo app · dd/mm hh:mm" (source WEB) ou "Lançado no painel · dd/mm hh:mm";
  - rodapé: "Obrigado pela preferência!", "Peça: (17) 99608-0208", "@japapastel10".
- **Tamanhos no ESC/POS (GS ! n):** normal `0x00`, tall `0x01` (32 colunas), big `0x11` (16), huge `0x22` (10).
- **Inverso:** GS B `1D 42 01/00`. Chave `RECEIPT_INVERT`; desligada, a linha sai em negrito e big.
- **Logo:** GS v 0 `1D 76 30 00 xL xH yL yH`, 40 bytes × 112 linhas. Chave `RECEIPT_LOGO`.
- **Envio:** `CHUNK_SIZE` e `CHUNK_DELAY_MS` aceitam `STATION_CHUNK_SIZE` e `STATION_CHUNK_DELAY_MS`; sem as variáveis, 100 e 60.
- **Bancos:** só o local `cardapio` e o `cardapio_test`. Sem push.

## Pontos de atenção na revisão

1. **Pedido antigo, sem `removals`** (JSON de sessão, carrinho guardado, `jp_reorder_v1`): continua funcionando, com remoções vazias. *(Teste em Task 1: `normalizeRemovals(undefined)` devolve `[]`; e em reorder.)*
2. **O mesmo pastel com e sem tomate no carrinho e no painel:** viram linhas separadas; a mesma remoção escrita em maiúscula e minúscula vira uma linha só. *(Teste em Task 1 com `removalsKey`; e em orderFormState.)*
3. **Descrição sem " e " no fim, ou com espaços sobrando** (`ingredientsFromDescription("Frango, catupiry")`): sai certo. A mesma regra vale para o SQL da migração, conferido no banco local antes de commitar. *(Teste em Task 1.)*
4. **Nome e endereço muito longos no cupom:** quebram em até 16 ou 32 colunas e não estouram linha física. *(Teste em Task 4.)*
5. **Inverso desligado:** nenhum byte GS B no cupom. *(Teste em Task 4.)*

---

### Task 1: Domínio das remoções e migração

**Arquivos:**
- Criar: `lib/domain/removals.ts` e `prisma/migrations/20261203200000_tirar_ingrediente/migration.sql`
- Modificar: `prisma/schema.prisma` e `prisma/seedCatalog.ts`
- Teste: `tests/unit/removals.test.ts`

**Interfaces (produz):**
- `normalizeRemovals(raw: unknown): string[]`: lista de texto normalizada, na ordem de entrada.
- `removalsKey(r: string[]): string`: em minúsculas, ordenada, unida por `"|"`.
- `removalsLabel(r: string[]): string`: por exemplo "Sem tomate, sem cebola".
- `ingredientsFromDescription(d: string | null): string[]`.
- `MAX_REMOVALS = 8`, `MAX_REMOVAL_LEN = 40`.

- [ ] **Testes:**
  - `ingredientsFromDescription("Presunto, mussarela, bacon, catupiry, tomate, ovo, azeitona e orégano.")` → `["Presunto","Mussarela","Bacon","Catupiry","Tomate","Ovo","Azeitona","Orégano"]`
  - `ingredientsFromDescription("Calabresa, carne moída, queijo, tomate e ovo.")` → `[..., "Carne moída", ..., "Ovo"]`
  - `ingredientsFromDescription(null)` → `[]`
  - `normalizeRemovals([" tomate ","Tomate","", "x".repeat(50)])` → `["tomate", "x"×40]`; mais de 8 corta em 8; `undefined` → `[]`
  - `removalsKey(["Tomate","cebola"]) === removalsKey(["cebola","tomate"])`
  - `removalsLabel(["Tomate","cebola"])` → `"Sem tomate, sem cebola"`
- [ ] **Schema:** `ingredients String[] @default([])` em Product e `removals String[] @default([])` em OrderItem.
- [ ] **Migração:**
  - SQL com `ALTER TABLE` e o `UPDATE` de preenchimento (especial e gourmet com descrição), usando `regexp_replace` e `string_to_array`.
  - Conferir com `prisma migrate deploy` no `cardapio` local e um `SELECT` dos ingredientes.
- [ ] **Seed:** especial e gourmet recebem `ingredients: ingredientsFromDescription(description)`.
- [ ] Rodar `npx prisma generate`, os testes e o commit.

### Task 2: Pedido grava e devolve as remoções

**Arquivos:** `lib/orders/types.ts`, `input.ts`, `service.ts`, `queue.ts`, `snapshot.ts`, `lib/domain/changes.ts`, `lib/domain/whatsapp.ts`, `app/api/orders/route.ts`, `lib/catalog.ts`.

**Interfaces (produz):**
- `OrderInput.items[].removals: string[]`
- `QueueOrder.items[].removals: string[]`
- `OrderSnapshot.lines[].removals?: string[]`. Opcional, porque snapshots antigos não têm.
- `CatalogProduct.ingredients: string[]`

- [ ] **Teste:**
  - `parseOrderInput` com `removals` válido e inválido;
  - `describeChanges` deixa "Pizza" e "Pizza (sem tomate)" como chaves diferentes e mostra o rótulo "Pizza (sem tomate)";
  - `shopOrderMessage` traz a linha "   sem tomate";
  - integração: criar pelo painel com remoções → `getOrder` devolve as remoções; uma bebida com remoção → 400.
- [ ] **Implementação:** em `itemCreates`, `removals`; no `resolveItems`, validação de `allowExtras`; `toQueueOrder`, os snapshots e a resposta da rota pública incluem `removals`.
- [ ] Rodar os testes (unitários e de banco) e o commit.

### Task 3: Cliente: carrinho, Tirar e pedir de novo

**Arquivos:**
- `app/context/CartContext.tsx`: `CartItem.removals?: string[]`; `lineId(productId, extras, removals)`; `updateItemRemovals(internalId, removals)`.
- `app/components/CheckoutRemovals.tsx`, novo: janela com os ingredientes do produto e o "Outro".
- `app/components/CheckoutClient.tsx`: mostra "Sem …" e manda `removals`; `CheckoutProduct.ingredients`; o `jp_reorder_v1` guarda as remoções.
- `app/(site)/checkout/page.tsx`
- `lib/domain/reorder.ts`: `ReorderLine.removals?: string[]`; `rebuildCart` mantém as remoções só quando `allowExtras`.

- [ ] **Teste:** em `reorder`, as remoções são mantidas, e numa bebida são descartadas.
- [ ] Conferir no navegador em 390 px e fazer o commit.

### Task 4: Cupom novo

**Arquivos:**
- `lib/printing/escpos.ts`: `ReceiptLine = { text: string; size?: "normal"|"tall"|"big"|"huge"; bold?: boolean; align?: "left"|"center"|"right"; invert?: boolean } | { image: { widthBytes: number; height: number; data: string /*base64*/ } }`.
- `lib/printing/receipt.ts`: monta o layout; `ReceiptOrder` ganha `source` e `items[].removals`.
- `lib/printing/logo.ts`, gerado: `export const LOGO`.
- `lib/printing/constants.ts`: `RECEIPT_INVERT`, `RECEIPT_LOGO` e as variáveis de envio.
- Em `tools/cupom/`: `logo.py`, `logo-termica.png` e `raster.py`, que gera o `logo.ts`.

- [ ] **Testes** (reescrever `receipt.test.ts` e `escpos.test.ts`):
  - **Ordem do NEW de entrega:** logo, cabeçalho "Pedido pelo app · 27/10 19:42", " #18 " em huge e inverso, "ENTREGA" big, "Maria" big, "=", itens em tall e negrito, "SEM TOMATE" em inverso, "+ Bacon", "=", OBS, "ENTREGAR EM:", endereço, bairro, Itens e Entrega alinhados à direita em 32 colunas, TOTAL big, pagamento em inverso, rodapé.
  - **Pagamentos:** "PIX · PAGO", "CARTÃO · LEVAR MAQUININHA", "DINHEIRO · TROCO R$ 8,00", "PAGAMENTO A COMBINAR".
  - **Outros cupons:** CANCELADO, ALTERADO e 2a VIA começam com a faixa; o TESTE traz imagem, inverso, tall, big e huge.
  - **ESC/POS:**
    - huge → `1D 21 22`;
    - inverso → `1D 42 01` … `1D 42 00`;
    - imagem → `1D 76 30 00 28 00 70 00` seguido de 4480 bytes;
    - com o inverso desligado, nenhum `1D 42`;
    - nenhuma linha física passa da largura do tamanho;
    - o cupom completo fica abaixo de 16 KB.
- [ ] Fazer o commit.

### Task 5: Painel: Tirar no Lançar, Fila e editor de produto

**Arquivos:**
- `app/admin/pedido/orderFormState.ts`:
  - `FormLine.removals: string[]`;
  - `lineKey(productId, extraIds, removals)`;
  - ação `{ type: "setRemovals"; key: string; removals: string[] }`, que vale para 1 unidade quando a quantidade é maior que 1, como o acréscimo;
  - `fromQueueOrder` e `toInput` passam as remoções.
- `app/admin/pedido/OrderLines.tsx`: botão "Tirar", os botões de ingrediente e o "Outro".
- `app/admin/fila/QueueCard.tsx`: "sem tomate" em destaque.
- `app/admin/products/ProductForm.tsx` e `app/api/products/*`: campo "Ingredientes", separado por vírgula.
- [ ] **Teste:** no `orderFormState`, `setRemovals` em "2× Pizza" separa 1 com "sem tomate"; o mesmo conjunto de remoções junta linhas.
- [ ] Conferir no navegador e fazer o commit.

### Task 6: Fechamento

- [ ] Rodar `npx tsc --noEmit`, `npx vitest run` e `npm run test:db`.
- [ ] Tirar prints em 390×844, escala 2:
  - "Seu pedido" com o Tirar aberto;
  - Lançar pedido com uma remoção;
  - o cartão da Fila;
  - o cupom renderizado como imagem: um renderizador local de ESC/POS para PNG em `tools/cupom/render.py`, sem commit dos prints.
- [ ] Fazer o commit e o relatório.
