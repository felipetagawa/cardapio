# Visual do link do cliente (Comanda + busca + pedido rápido): plano de implementação

> **Para agentes:** SUB-SKILL OBRIGATÓRIA: use superpowers:executing-plans (execução na própria sessão). Os passos usam caixas de seleção (`- [ ]`).

**Objetivo:** trocar o visual do cardápio, do carrinho e do checkout públicos pela direção "Comanda". Junto, entram a busca por sabor e ingrediente e o pedido rápido (dados salvos no aparelho e "Pedir de novo").

**Arquitetura:**
- A lógica nova fica em funções puras em `lib/domain/*`, testadas com vitest.
- Os componentes de cliente em `app/components/*` usam essas funções. A página `/` e a página `/checkout` continuam sendo componentes de servidor que leem o catálogo.
- A API de pedidos, o cálculo de preço e as validações não mudam.

**Tecnologias:** Next.js 13.5 (app router), React 18, Tailwind 3, lucide-react, `next/font/google` (Newsreader e Figtree), vitest.

**Spec:** `docs/superpowers/specs/2026-12-03-visual-link-cliente-design.md`

## Regras gerais

- **Não muda:** `app/api/**`, `lib/domain/pricing.ts`, `lib/orders/**` e `app/admin/**`.
- **Cores:**
  - fundo `#0d0b0a`
  - painel `#171311`
  - linha `#2c2622`
  - texto `#f4ede3`
  - texto secundário `#a99d8e`
  - vermelho `#e2332e`
  - vermelho escuro `#8f1b17`
  - dourado `#dcab4c`, só em preços
  - papel `#f3eee5`, com texto `#1d1916`
  - verde `#4fb46a`
- **Letras:** Newsreader 600 para nomes e títulos, em letras normais (sem caixa alta). Figtree para o resto. Preços com algarismos tabulares.
- **Ícones e fotos:**
  - Ícones só do lucide-react. Nada de caracteres digitados (+ − × ←) fazendo papel de ícone.
  - Nada de letras ou texto nos espaços de foto.
  - Nada de foto gerada ou de banco de imagens.
- **Toque:** áreas de toque de 36px ou mais (botões principais com 44px ou mais). `touch-action: manipulation` nos botões.
- **Chaves no aparelho:**
  - `jp_customer_v1` e `jp_reorder_v1`, em `localStorage`.
  - `jp_last_order`, em `sessionStorage`, continua como está.
  - `jp_cart_v2` continua como está.
- **Textos:** português do Brasil, curto e simples.

## Pontos de atenção na revisão

1. **Aparelho sem armazenamento (aba privada):** salvar ou ler dados não pode quebrar a página. Todo `get`/`set` fica dentro de try/catch, e o pedido funciona normalmente sem nada salvo. *(Teste no Task 2: JSON inválido ou estrutura errada viram `null`.)*
2. **Pedir de novo com item que saiu do cardápio ou acréscimo que não existe mais:** pula o item e avisa. Um acréscimo num produto que não aceita acréscimos é descartado. *(Testes no Task 3.)*
3. **Busca com acento, maiúscula, espaço sobrando ou vários termos ("frango catupiry"):** todos os termos precisam bater em nome, descrição ou categoria. *(Testes no Task 1.)*
4. **Cliente salvo e endereço novo:** se o cliente mexe na rua, o ponto do mapa salvo é descartado (`place = null`). O checkout já faz isso com o `setPlace(null)` dentro do `onChange` da rua, e isso continua valendo com os dados preenchidos a partir do perfil.
5. **Produto de salgado sem `gridRow` ou `gridCol`:** não pode sumir. Ele aparece como linha comum na seção. *(Teste no Task 1.)*

---

### Task 1: Busca e montagem do cardápio (domínio)

**Arquivos:**
- Modificar: `lib/domain/search.ts`
- Criar: `lib/domain/menuLayout.ts`
- Testes: `tests/unit/search.test.ts` e `tests/unit/menuLayout.test.ts`

**Interfaces:**
- Produz: `productMatches(p: { name: string; description: string | null; categoryName: string }, query: string): boolean` em `search.ts`. `matchesQuery` continua existindo.
- Produz, em `menuLayout.ts`:
  - `type FillingCard = { row: string; items: CatalogProduct[] }`, com os itens ordenados por `gridCol`.
  - `type MenuSection = { slug: string; name: string; cards: FillingCard[]; items: CatalogProduct[] }`, onde `items` são os produtos sem grade.
  - `buildMenu(products: CatalogProduct[], query: string): MenuSection[]`. Usa a ordem de categorias `["salgados","especial","gourmet","doce","bebidas"]` (as outras vêm depois). Filtra com `productMatches`. Seções e cartões vazios saem do resultado.
  - `versionLabel(p: CatalogProduct): string`: na linha "Queijo", ou sem coluna, devolve o nome. Na coluna 0, "Puro". Nas colunas de 1 a 3, `"com " + o resto do nome depois de "c/ "`.

- [ ] **Passo 1: testes que falham**
  - `productMatches({name:"Especial Frango",description:"Presunto, mussarela, bacon…",categoryName:"Especiais"},"bacon") === true`
  - `productMatches({name:"Godzila",description:"Frango, catupiry, queijo, bacon e ovo.",categoryName:"Gourmet"},"frango catupiry") === true`
  - `productMatches({name:"Coca-Cola 2 L",description:null,categoryName:"Bebidas"},"BEBIDA") === true`
  - `buildMenu(fixture,"")`:
    - o primeiro slug é `"salgados"`;
    - "Carne moída" vira um cartão com 4 itens em ordem de coluna;
    - um salgado sem `gridRow` aparece em `items`.
  - `buildMenu(fixture,"catupiry")`: o cartão de Frango tem só o item `gridCol 3`.
  - `buildMenu(fixture,"xyzzy")` devolve `[]`.
  - `versionLabel`:
    - `{name:"Frango c/ Catupiry",gridRow:"Frango",gridCol:3}` → `"com Catupiry"`;
    - coluna 0 → `"Puro"`;
    - `{name:"Pizza",gridRow:"Queijo",gridCol:1}` → `"Pizza"`.
- [ ] **Passo 2:** rodar `npx vitest run tests/unit/search.test.ts tests/unit/menuLayout.test.ts`. Esperado: FALHA.
- [ ] **Passo 3:** implementar o necessário.
- [ ] **Passo 4:** rodar de novo. Esperado: PASSA.
- [ ] **Passo 5:** commit `feat: search by ingredient and group salgados by filling`.

### Task 2: Cliente salvo e pedir de novo (domínio)

**Arquivos:**
- Criar: `lib/domain/customerProfile.ts` e `lib/domain/reorder.ts`
- Testes: `tests/unit/customerProfile.test.ts` e `tests/unit/reorder.test.ts`

**Interfaces:**
- Produz, em `customerProfile.ts`:
  - `type SavedCustomer = { name: string; phone: string; street: string; number: string; complement: string; neighborhood: string; reference: string; place: ParsedAddress | null; paymentMethod: PaymentMethod | null }`
  - `parseSavedCustomer(raw: string | null): SavedCustomer | null`: devolve `null` com JSON inválido, sem `name`, ou sem `street`. Campos faltando viram `""` ou `null`.
  - `CUSTOMER_KEY = "jp_customer_v1"`
  - `addressSummary(c: SavedCustomer): string`, no formato `"Rua X, 120, casa 2 - Centro"`.
- Produz, em `reorder.ts`:
  - `type ReorderLine = { productId: number; quantity: number; extraIds: number[] }`
  - `REORDER_KEY = "jp_reorder_v1"`
  - `parseReorder(raw: string | null): ReorderLine[] | null`
  - `rebuildCart(lines: ReorderLine[], products: { id: number; name: string; price: number; allowExtras: boolean }[], extras: CatalogExtra[]): { items: CartItem[]; skipped: number }`. Usa o preço e o nome atuais. Descarta acréscimos que não existem mais, e todos quando `!allowExtras`. Conta em `skipped` as linhas cujo produto sumiu.

- [ ] **Passo 1: testes que falham**
  - `parseSavedCustomer("{")` → `null`
  - `parseSavedCustomer(JSON.stringify({name:"Ana"}))` → `null` (sem rua)
  - um perfil completo volta igual
  - `addressSummary` com e sem complemento e bairro
  - `rebuildCart`:
    - produto 99 sumido → `skipped: 1`;
    - preço novo (17 em vez de 15) aparece no item;
    - acréscimo 7 sumido é descartado;
    - bebida com acréscimos fica com `extras: []`.
  - `parseReorder("[]")` → `null`. Lista vazia não é pedido.
- [ ] **Passo 2:** rodar os dois arquivos. Esperado: FALHA.
- [ ] **Passo 3:** implementar.
- [ ] **Passo 4:** PASSA.
- [ ] **Passo 5:** commit `feat: saved customer details and reorder helpers`.

### Task 3: Fontes, cabeçalho e estado "Fechado agora"

**Arquivos:**
- Modificar: `app/(site)/layout.tsx`, `app/components/Header.tsx` e `app/(site)/page.tsx`
- Adicionar: `public/assets/japa-wordmark.jpg`, recortado do logo com `ffmpeg crop=640:250:0:175`

**Interfaces:**
- Produz: variáveis CSS `--font-display` (Newsreader) e `--font-ui` (Figtree) no wrapper do site, e as classes Tailwind `font-display` e `font-ui` (estender `fontFamily` no `tailwind.config`).

- [ ] **Passo 1:** layout do site com `next/font/google`: Newsreader com pesos 500/600 e itálico, e Figtree com pesos 400/500/600/700. Wrapper `font-ui bg-[#0d0b0a] text-[#f4ede3]`.
- [ ] **Passo 2:** cabeçalho:
  - o logo em letra manuscrita, com `mix-blend-mode: screen`;
  - a linha de situação: "Aberto agora · até as 23h", ou nada quando fechado;
  - a linha de horário montada de `STORE_HOURS` ("Quinta a domingo, das 18h às 23h").
- [ ] **Passo 3:** faixa "Fechado agora" em vermelho com o título em Newsreader, e o texto "Abrimos quinta às 18h…" no lugar do texto atual. O "quinta às 18h" sai de `STORE_HOURS`. Se for preciso, usar só "Dá para olhar o cardápio, mas os pedidos estão pausados."
- [ ] **Passo 4:** rodar `npx tsc --noEmit`. Esperado: nenhum erro novo.
- [ ] **Passo 5:** commit.

### Task 4: Cardápio "Comanda"

**Arquivos:**
- Reescrever: `app/components/Menu.tsx`
- Criar: `app/components/menu/FillingCard.tsx`, `ItemRow.tsx`, `PhotoSlot.tsx`, `UndoToast.tsx`, `ReorderCard.tsx` e `QtyStepper.tsx`
- Apagar: `app/components/ProductItem.tsx`
- Modificar: `app/(site)/page.tsx`, para passar `extras` ao `Menu`

**Interfaces:**
- Consome: `buildMenu`, `versionLabel` e `productMatches` (Task 1); `parseReorder`, `rebuildCart` e `REORDER_KEY` (Task 2); `useCart`.
- `QtyStepper({ quantity, onDec, onInc, label, tone: "dark" | "paper" })`
- `PhotoSlot({ src, alt, variant: "wide" | "square" })`: com `src`, mostra `next/image` com `object-cover`. Sem `src`, mostra o gradiente escuro com a borda dourada.

- [ ] **Passo 1:** a área presa no topo:
  - campo de busca: `type="search"`, rótulo "Buscar sabor ou ingrediente", botão de limpar;
  - faixa de categorias em pílulas, que some durante a busca;
  - durante a busca, mostra "N resultados";
  - sem resultado: "Nada encontrado para "…"" com o botão "Limpar busca".
- [ ] **Passo 2:** cartão de recheio:
  - `PhotoSlot` largo, com o nome do recheio em cima;
  - grade 2×2 com `repeat(2,minmax(0,1fr))`;
  - item com quantidade 0: botão inteiro com o + do lucide;
  - item com quantidade maior que 0: borda vermelha e `QtyStepper` na largura toda.
  - A quantidade é a soma das linhas do carrinho com esse produto. O − tira uma unidade da linha mais recente desse produto.
- [ ] **Passo 3:** linhas avulsas (especiais, gourmet, doces, bebidas): `PhotoSlot` quadrado de 72px, nome em Newsreader, descrição e preço, e o botão "Adicionar" ou o `QtyStepper`.
- [ ] **Passo 4:** `UndoToast`: "X no pedido" com o botão "Desfazer", por 4,5s. Usar só para itens adicionados pelo botão do produto, não pelo +.
- [ ] **Passo 5:** `ReorderCard`:
  - aparece quando existe `jp_reorder_v1`, a loja está aberta e o carrinho está vazio;
  - mostra até 3 itens ("e mais N") e o botão "Pedir de novo";
  - ao tocar, usa `rebuildCart`, faz `addToCart` de cada item e avisa: "N item(ns) saíram do cardápio" quando `skipped > 0`.
- [ ] **Passo 6:** loja fechada: nenhum botão de adicionar, e o preço continua aparecendo.
- [ ] **Passo 7:** `npx tsc --noEmit` e conferir no navegador, em 390×844.
- [ ] **Passo 8:** commit.

### Task 5: Barra do pedido (comanda)

**Arquivos:**
- Reescrever: `app/components/Footer.tsx`

- [ ] **Passo 1:** papel preso embaixo, com a borda rasgada (o `::before` com dois gradientes de 14×8px). Mostra "Seu pedido · N itens", o total e "Ver pedido" com seta. É um link para `/checkout`. Respeita `env(safe-area-inset-bottom)`.
- [ ] **Passo 2:** commit junto com o Task 4, se for mais simples.

### Task 6: Checkout no visual novo e pedido rápido

**Arquivos:**
- Modificar: `app/components/CheckoutClient.tsx` e `app/components/CheckoutExtras.tsx` (só o visual)

**Interfaces:**
- Consome: `parseSavedCustomer`, `CUSTOMER_KEY` e `addressSummary` (Task 2); `REORDER_KEY` e o tipo `ReorderLine` (Task 2).

- [ ] **Passo 1:** ao montar, ler `jp_customer_v1`. Se houver dados, preencher todos os campos e o `place`, e abrir com `editing=false`.
- [ ] **Passo 2:** com `editing=false`:
  - um cartão "Entregar para" mostra o nome, o telefone e `addressSummary`, com o botão "Alterar" (que passa para `editing=true`);
  - abaixo, a escolha de pagamento continua visível;
  - o link "Não é você? Apagar meus dados" remove a chave, limpa os campos e passa para `editing=true`.
  - Quando a validação encontrar erro, passar para `editing=true` antes de focar o campo.
- [ ] **Passo 3:** no 201:
  - gravar `jp_customer_v1`, com os campos já sem espaços sobrando, o `place` e o `paymentMethod`;
  - gravar `jp_reorder_v1` a partir de `lines` (`productId`, `quantity`, `extraIds`);
  - tudo dentro de try/catch.
- [ ] **Passo 4:** visual:
  - o resumo do pedido em "papel", com Newsreader no título "Seu pedido";
  - `QtyStepper` e o botão "Turbinar" em cada linha;
  - seções "Seus dados", "Endereço de entrega" e "Forma de pagamento", sem números;
  - campos brancos com 48px de altura e 16px de letra;
  - botão vermelho "Enviar pedido · R$ X";
  - tela de confirmação: "Pedido #N", "recebido!" em itálico e o botão verde do WhatsApp.
- [ ] **Passo 5:** `npx tsc --noEmit`, `npm test`, e conferir no navegador: o primeiro pedido, a volta com os dados salvos, "Alterar", "Apagar meus dados" e a loja fechada.
- [ ] **Passo 6:** commit.

### Task 7: Descrições dos Gourmet e fechamento

**Arquivos:**
- Modificar: `prisma/seedCatalog.ts`, com as descrições exatas da spec
- Teste: `tests/integration/seed.test.ts`, se ele já confere os produtos (opcional)

- [ ] **Passo 1:** em `GOURMET`, cada item passa a ser `[nome, descrição]`:
  - Japapastel: "Carne desfiada, queijo, catupiry, bacon, tomate e ovo."
  - Samurai: "Carne moída, queijo, catupiry, bacon, tomate e cebola."
  - Ninja: "Carne moída, palmito, queijo, catupiry e ovo."
  - Godzila: "Frango, catupiry, queijo, bacon e ovo."
  - Kamikaze: "Calabresa, carne moída, queijo, tomate e ovo."
- [ ] **Passo 2:** rodar `npm test`, `npm run test:db` (só no banco `cardapio_test`) e `npm run build` (o migrate deploy roda só no banco local `cardapio`).
- [ ] **Passo 3:** rodar `impeccable detect`, capturar as telas de revisão e passar pelo finish reviewer e pelo documenter (DESIGN.md).
- [ ] **Passo 4:** commit final. Não fazer push.
