# Fila de pedidos da Japa Pastel: plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Trocar o papel por uma fila de pedidos compartilhada nos iPhones da pastelaria, com lançamento rápido, pedido pelo link caindo na fila, cupom impresso por Bluetooth e tela de saída com mapa.

**Architecture:** O app Next.js 13 (app router) que já existe ganha uma camada de domínio pura em `lib/domain` (preço, etapas, dia de trabalho, distância, mensagens), um serviço de pedidos em `lib/orders` sobre o Prisma/Postgres, e rotas `/api/admin/*` protegidas por um middleware de sessão assinada. As telas do painel são componentes cliente que leem a fila por consulta a cada 3 s, através de um provider montado no layout do painel. O mesmo provider alimenta o agente de impressão, que imprime pelo Bluetooth do Bluefy.

**Tech Stack:** Next.js 13.5.6, React 18, TypeScript, Prisma 5.22 + Postgres 15 (docker-compose no local, Neon na nuvem), Tailwind 3, `@react-google-maps/api` (Places + mapa), Vitest 3.2.4 (novo), Web Bluetooth (Bluefy) + ESC/POS.

**Spec:** `docs/superpowers/specs/2026-10-26-fila-de-pedidos-design.md`. Rascunhos das telas: `docs/superpowers/specs/mockups/` (`fila.html`, `lancar.html`, `saida.html`). São HTML estático; o visual e os textos valem como referência.

**Decisões deste plano** (o spec deixou para quem programa):
- A fila se atualiza por **consulta a cada 3 s** (`GET /api/admin/queue`), pausada com a aba escondida e refeita ao voltar. Cabe no gratuito e funciona no iPhone.
- **Notificação com o app fechado fica fora** (o spec permite adiar). O celular que imprime usa o Bluefy e não receberia notificação de qualquer jeito; o som com o painel aberto cobre os outros.
- Pedidos editados por dois celulares ao mesmo tempo: vale a última gravação.
- "Imprimir" no card de qualquer celular marca o pedido como não impresso, e o celular que imprime tira o cupom sozinho.

## Global Constraints

- Interface toda em português; identificadores de código em inglês, como no código atual.
- Só iPhone: Safari (ícone na tela de início) e, no celular que imprime, o navegador Bluefy.
- Botões com pelo menos 44 px (de preferência 56 px ou mais) e letra grande; quase nada obrigatório.
- Visual escuro com laranja, como nos rascunhos: fundo `#0c0a09`, cards `#1c1917`, destaque `#f97316` com texto escuro, borda de ALTERADO amarela, atraso vermelho.
- Taxa de entrega **R$ 5,00 quando os itens somam menos de R$ 30,00**; a partir disso, grátis. Retirada no balcão não paga taxa. O servidor calcula todos os valores pelos preços cadastrados; nunca confia no total do navegador.
- Número do pedido recomeça a cada **dia de trabalho, que vira às 6h** no horário de São Paulo (`America/Sao_Paulo`).
- Card fica vermelho depois de **20 minutos** de espera.
- Fila atualizada em até uns 5 s em todos os aparelhos.
- **Nenhuma mensagem sai para o cliente sem uma pessoa tocar em enviar**: só links `wa.me` abertos por toque.
- **A impressora nunca trava o fluxo**: lançar, mudar etapa e sair para entrega funcionam sem impressora.
- Login: uma senha compartilhada, verificada no servidor (`ADMIN_PASSWORD`), sessão de 60 dias em cookie `httpOnly`.
- Entrega só em José Bonifácio (SP); DDD padrão 17.
- Custo: só planos gratuitos (Vercel, Neon, cota grátis do Google Maps).
- Next.js fica no 13.5.6 e Prisma no 5.22 (não atualizar).
- Commits com mensagem convencional em inglês (`feat:`, `fix:`, `chore:`), um por tarefa no mínimo.

## Review Focus

1. **Dois celulares (ou um celular e o link) criando pedido no mesmo segundo**: cada um precisa ganhar um número diferente; nada de dois #23. Teste na Tarefa 7.
2. **Turno que passa da meia-noite**: pedidos às 23:50 e às 00:20 são do mesmo dia de trabalho, e às 6:00 o número volta para 1. Testes nas Tarefas 3 e 7.
3. **Celular que imprime foi para o WhatsApp ou a impressora desligou**: o pedido entra na fila como "Não impresso", o fluxo continua, e o cupom sai quando o painel volta para a tela; uma falha não fica repetindo sem parar. Teste na Tarefa 14.
4. **Toque errado com a mão suja em "Pronto" ou "Saí"**: dá para desfazer ("Voltar para a fila", "Não saiu"). Testes nas Tarefas 4 e 11.
5. **Endereço digitado sem escolher a sugestão, ou fora da cidade**: o pedido entra na fila marcado "Confirmar endereço" e aparece na lista da saída sem ponto no mapa, sem quebrar a ordenação. Testes nas Tarefas 7 e 13.

---

## Mapa de arquivos

**Domínio puro (`lib/domain/`)**: `pricing.ts`, `businessDay.ts`, `stage.ts`, `search.ts`, `geo.ts`, `whatsapp.ts`, `changes.ts`, `format.ts`.

**Pedidos (`lib/orders/`)**: `types.ts` (tipos e erros), `input.ts` (validação da entrada), `service.ts` (criar, editar, ações, despacho), `queue.ts` (consulta da fila e `toQueueOrder`).

**Outros em `lib/`**: `auth/session.ts`, `auth/protect.ts`, `catalog.ts`, `config.ts`, `http.ts`, `maps/useMapsLoader.ts`, `maps/parsePlace.ts`, `printing/receipt.ts`, `printing/escpos.ts`, `printing/bluetooth.ts`, `printing/config.ts`, `printing/pickToPrint.ts`.

**Rotas**: `middleware.ts`; `app/api/login`, `app/api/logout`; `app/api/orders` (público); `app/api/admin/orders`, `app/api/admin/orders/[id]`, `app/api/admin/orders/[id]/action`, `app/api/admin/dispatch`, `app/api/admin/queue`, `app/api/admin/customers`, `app/api/admin/store`.

**Painel (`app/admin/`)**: `layout.tsx` (servidor) + `AdminShell.tsx`, `QueueProvider.tsx`, `PrintAgent.tsx`, `chime.ts`; `page.tsx` + `fila/*` (Fila); `pedido/novo`, `pedido/[id]`, `pedido/OrderForm.tsx`, `pedido/orderFormState.ts` (Lançar); `saida/*` (Saída); `historico/page.tsx`.

**Apagados**: `app/components/AuthGuard.tsx`, `app/admin/pos/*`, `app/admin/orders/*`, `app/admin/components/{OrderActions,OrderEditForm,PrintControl}.tsx`, `app/api/orders/[id]/route.ts`, `app/admin/products/actions.ts`, `app/admin/products/components/ProductForm.tsx`.

**Testes**: `tests/unit/*.test.ts` (Vitest, sem banco) e `tests/integration/*.test.ts` (Vitest + Postgres de teste).

---

### Tarefa 1: Deixar o build passando

O `tsc` hoje acusa 5 erros: dois arquivos mortos que usam um campo `category` que não existe mais, e imports de CSS sem declaração de tipo. O build da Vercel precisa passar antes do teste da impressora (Tarefa 2).

**Files:**
- Delete: `app/admin/products/actions.ts`, `app/admin/products/components/ProductForm.tsx` (ninguém importa; as páginas usam `app/admin/products/ProductForm.tsx`)
- Create: `global.d.ts` com `declare module "*.css";`

- [ ] **Step 1: Confirmar os erros atuais**

Run: `npx tsc --noEmit`
Expected: 5 erros (TS2559 em `actions.ts`, TS2551 em `components/ProductForm.tsx`, TS2882 nos imports de CSS em `app/layout.tsx`).

- [ ] **Step 2: Apagar os dois arquivos mortos e criar `global.d.ts`**

- [ ] **Step 3: Verificar**

Run: `npx tsc --noEmit && npm run build`
Expected: nenhum erro de tipo; `next build` termina com "Compiled successfully" (não precisa de banco: as páginas com `revalidate = 0` são dinâmicas).

- [ ] **Step 4: Commit**

```bash
git add -A app/admin/products global.d.ts
git commit -m "chore: remove dead product files and declare css modules so the build passes"
```

---

### Tarefa 2: Teste descartável da impressora no Bluefy

**Adiada (29/11/2026):** a forma de imprimir está em aberto (Bluefy ou uma ponte ESP32). Não executar agora.

Página HTML solta que o Felipe abre no Bluefy, perto da impressora. Ela responde: a impressora conecta? Qual modo de acento funciona? A conexão volta depois de ir ao WhatsApp e de bloquear a tela? **Precisa do Felipe na pastelaria.** Enquanto isso, quem executa segue com as Tarefas 3 a 13; só a Tarefa 14 depende deste resultado.

**Files:**
- Create: `public/teste-impressora.html` (HTML + JS inline, sem dependências; apagada na Tarefa 17)
- Create: `docs/superpowers/notes/2026-10-impressora.md` (resultado)

- [ ] **Step 1: Escrever a página com quatro botões grandes e uma área de log na tela**

1. **Conectar**: `navigator.bluetooth.requestDevice({ acceptAllDevices: true, optionalServices })`, com `optionalServices` = `0x18f0`, `0xff00`, `0xffe0`, `"e7810a71-73ae-499d-8c15-faa9aef0c3f2"`, `"49535343-fe7d-4ae5-8fa9-9fafd205e455"`. Lista no log todos os serviços e características com suas propriedades e escolhe a primeira com `write` ou `writeWithoutResponse`. Escrita em pedaços de 100 bytes, com 20 ms entre eles.
2. **Testar acentos**: imprime, para cada modo, uma linha `<modo>: ação pão Ç É ô ú` precedida de `ESC @` e `ESC t n`. Modos: `ascii` (acentos removidos), `cp860` (n=3), `cp850` (n=2), `cp1252` (n=16). Em seguida um número grande com `GS ! 0x11`.
3. **Testar imagem**: desenha "Pedido #18 – ação" num canvas de 384 px de largura e imprime como raster (`GS v 0`).
4. **Imprimir de novo sem escolher**: reusa o `device` guardado na memória (`device.gatt.connect()`). Também mostra no log se `navigator.bluetooth.getDevices` existe e o que retorna depois de recarregar a página.

- [ ] **Step 2: Publicar com HTTPS** (o Bluefy exige)

Depois de confirmar com o Felipe, enviar a branch para o GitHub (`git push -u origin feat/local-dev`). A Vercel gera uma prévia que serve `/teste-impressora.html`. Se a prévia não aparecer, rodar `npx vercel deploy` (também com o OK dele).

- [ ] **Step 3: Roteiro para o Felipe** (mandar por mensagem)

Abrir o link no Bluefy → Conectar → Testar acentos → Testar imagem → ir ao WhatsApp e voltar → "Imprimir de novo sem escolher" → bloquear a tela 1 minuto, desbloquear, repetir → recarregar a página e repetir. Mandar foto do papel e print do log.

- [ ] **Step 4: Registrar o resultado em `docs/superpowers/notes/2026-10-impressora.md`**

Campos: nome da impressora; UUID do serviço e da característica; modo de acento que saiu certo (`cp860`, `cp1252`, `cp850`, `ascii` ou "só imagem"); tamanho de pedaço que funcionou; se reconecta depois do WhatsApp, depois de bloquear e depois de recarregar (com ou sem `getDevices`). Se nada imprimir, o spec manda tirar a impressão desta versão: a Tarefa 14 vira só o badge "Não impresso" e o número escrito no pacote.

- [ ] **Step 5: Commit**

```bash
git add public/teste-impressora.html docs/superpowers/notes/2026-10-impressora.md
git commit -m "chore: throwaway Bluefy printer test page and results"
```

---

### Tarefa 3: Vitest, preço e dia de trabalho

**Files:**
- Modify: `package.json` (devDependency `vitest@3.2.4`; scripts `"test": "vitest run"`, `"test:db": "vitest run -c vitest.db.config.ts"`)
- Create: `vitest.config.ts` (alias `@` → raiz do projeto, `include: ["tests/unit/**/*.test.ts"]`, `environment: "node"`)
- Create: `lib/domain/pricing.ts`, `lib/domain/businessDay.ts`, `lib/domain/format.ts`
- Test: `tests/unit/pricing.test.ts`, `tests/unit/businessDay.test.ts`

**Interfaces:**
- Produces:
  - `DELIVERY_FEE = 5`, `FREE_DELIVERY_FROM = 30`
  - `type PricedLine = { unitPrice: number; extrasPrice: number; quantity: number }`
  - `priceOrder(lines: PricedLine[], pickup: boolean): { subtotal: number; deliveryFee: number; total: number }`
  - `changeToBring(total: number, changeFor: number | null): number | null`
  - `businessDay(at: Date): string` (formato `"2026-10-27"`)
  - `formatBRL(value: number): string` (`"R$ 34,00"`, espaço comum, sem `Intl`)
  - `type PaymentMethod = "PIX" | "DINHEIRO" | "CARTAO"` e `paymentLabel(m: PaymentMethod): string` (`"Pix"`, `"Dinheiro"`, `"Cartão"`), em `format.ts`

- [ ] **Step 1: Instalar o Vitest e criar a config**

Run: `npm install -D vitest@3.2.4`

- [ ] **Step 2: Escrever os testes que falham**

```ts
// tests/unit/pricing.test.ts
import { describe, expect, test } from "vitest"
import { priceOrder, changeToBring } from "@/lib/domain/pricing"
import { formatBRL } from "@/lib/domain/format"

describe("priceOrder", () => {
  test("cobra R$ 5 abaixo de R$ 30", () => {
    expect(priceOrder([{ unitPrice: 15, extrasPrice: 0, quantity: 1 }], false)).toEqual({ subtotal: 15, deliveryFee: 5, total: 20 })
  })
  test("entrega grátis a partir de R$ 30", () => {
    expect(priceOrder([{ unitPrice: 15, extrasPrice: 0, quantity: 2 }], false)).toEqual({ subtotal: 30, deliveryFee: 0, total: 30 })
  })
  test("retirada não paga entrega", () => {
    expect(priceOrder([{ unitPrice: 15, extrasPrice: 0, quantity: 1 }], true)).toEqual({ subtotal: 15, deliveryFee: 0, total: 15 })
  })
  test("pedido vazio não paga entrega", () => {
    expect(priceOrder([], false)).toEqual({ subtotal: 0, deliveryFee: 0, total: 0 })
  })
  test("acréscimos somam por unidade, sem erro de centavos", () => {
    expect(priceOrder([{ unitPrice: 0.1, extrasPrice: 0.2, quantity: 3 }], false)).toEqual({ subtotal: 0.9, deliveryFee: 5, total: 5.9 })
  })
})

describe("changeToBring", () => {
  test("troco de 50 num pedido de 20", () => expect(changeToBring(20, 50)).toBe(30))
  test("sem troco informado", () => expect(changeToBring(20, null)).toBeNull())
  test("nota menor que o total é ignorada", () => expect(changeToBring(20, 10)).toBeNull())
})

test("formatBRL", () => {
  expect(formatBRL(34)).toBe("R$ 34,00")
  expect(formatBRL(5.9)).toBe("R$ 5,90")
})
```

```ts
// tests/unit/businessDay.test.ts
import { expect, test } from "vitest"
import { businessDay } from "@/lib/domain/businessDay"

test.each([
  ["2026-10-27T23:50:00-03:00", "2026-10-27"],
  ["2026-10-28T00:20:00-03:00", "2026-10-27"],
  ["2026-10-28T05:59:00-03:00", "2026-10-27"],
  ["2026-10-28T06:00:00-03:00", "2026-10-28"],
])("%s é do dia de trabalho %s", (iso, day) => {
  expect(businessDay(new Date(iso))).toBe(day)
})
```

- [ ] **Step 3: Rodar e ver falhar**

Run: `npm test`
Expected: FAIL, "Failed to resolve import "@/lib/domain/pricing"".

- [ ] **Step 4: Implementar**

`priceOrder` faz as contas em centavos inteiros (`Math.round(x * 100)`) e devolve em reais. `businessDay` subtrai 6 h e formata a data no fuso `America/Sao_Paulo` com `Intl.DateTimeFormat("en-CA", { timeZone, year, month, day })`.

- [ ] **Step 5: Rodar e ver passar**

Run: `npm test`
Expected: PASS (13 testes).

- [ ] **Step 6: Commit**

```bash
git add package.json package-lock.json vitest.config.ts lib/domain tests/unit
git commit -m "feat: pricing with delivery fee and business-day helper"
```

---

### Tarefa 4: Etapas do pedido

**Files:**
- Create: `lib/domain/stage.ts`
- Test: `tests/unit/stage.test.ts`

**Interfaces:**
- Produces:
  - `type Stage = "DRAFT" | "QUEUED" | "READY" | "OUT" | "DELIVERED" | "PICKED_UP" | "CANCELED"`
  - `type StageAction = "ready" | "unready" | "dispatch" | "undispatch" | "deliver" | "cancel"`
  - `ACTIVE_STAGES: Stage[]` = DRAFT, QUEUED, READY, OUT
  - `isComplete(o: { itemCount: number; pickup: boolean; address: string | null }): boolean`: tem item e (retirada ou endereço não vazio)
  - `resolveStageAfterEdit(prev: Stage, o: { complete: boolean; itemsChanged: boolean }): Stage`
  - `applyAction(stage: Stage, action: StageAction, pickup: boolean): Stage`
  - `class InvalidTransitionError`, `class ItemsLockedError`, `class OrderClosedError` (todas `extends Error`)

Tabela de ações: `ready` QUEUED→READY; `unready` READY→QUEUED; `dispatch` READY→OUT (com retirada, READY→PICKED_UP); `undispatch` OUT→READY; `deliver` OUT→DELIVERED; `cancel` DRAFT/QUEUED/READY/OUT→CANCELED. Qualquer outra combinação lança `InvalidTransitionError`.

Edição: em DRAFT ou QUEUED, completo vira QUEUED e incompleto vira DRAFT. Em READY, incompleto vira DRAFT, mudança de itens vira QUEUED, e sem mudança de itens continua READY. Em OUT, mudança de itens lança `ItemsLockedError`; sem ela, a etapa fica igual. DELIVERED, PICKED_UP e CANCELED lançam `OrderClosedError`.

- [ ] **Step 1: Escrever os testes que falham**

```ts
// tests/unit/stage.test.ts
import { describe, expect, test } from "vitest"
import { applyAction, isComplete, resolveStageAfterEdit, InvalidTransitionError, ItemsLockedError, OrderClosedError } from "@/lib/domain/stage"

describe("isComplete", () => {
  test("item + endereço", () => expect(isComplete({ itemCount: 1, pickup: false, address: "Rua A, 1" })).toBe(true))
  test("retirada dispensa endereço", () => expect(isComplete({ itemCount: 1, pickup: true, address: null })).toBe(true))
  test("sem endereço", () => expect(isComplete({ itemCount: 2, pickup: false, address: "  " })).toBe(false))
  test("sem item", () => expect(isComplete({ itemCount: 0, pickup: true, address: null })).toBe(false))
})

describe("resolveStageAfterEdit", () => {
  test("rascunho completo entra na fila", () => expect(resolveStageAfterEdit("DRAFT", { complete: true, itemsChanged: true })).toBe("QUEUED"))
  test("na fila sem endereço volta a rascunho", () => expect(resolveStageAfterEdit("QUEUED", { complete: false, itemsChanged: false })).toBe("DRAFT"))
  test("pronto que ganha item volta para a fila", () => expect(resolveStageAfterEdit("READY", { complete: true, itemsChanged: true })).toBe("QUEUED"))
  test("pronto com mudança só de pagamento continua pronto", () => expect(resolveStageAfterEdit("READY", { complete: true, itemsChanged: false })).toBe("READY"))
  test("saiu não aceita mudança de itens", () => expect(() => resolveStageAfterEdit("OUT", { complete: true, itemsChanged: true })).toThrow(ItemsLockedError))
  test("saiu aceita mudança de pagamento", () => expect(resolveStageAfterEdit("OUT", { complete: true, itemsChanged: false })).toBe("OUT"))
  test("entregue não aceita edição", () => expect(() => resolveStageAfterEdit("DELIVERED", { complete: true, itemsChanged: false })).toThrow(OrderClosedError))
})

describe("applyAction", () => {
  test.each([
    ["QUEUED", "ready", false, "READY"],
    ["READY", "unready", false, "QUEUED"],
    ["READY", "dispatch", false, "OUT"],
    ["READY", "dispatch", true, "PICKED_UP"],
    ["OUT", "undispatch", false, "READY"],
    ["OUT", "deliver", false, "DELIVERED"],
    ["DRAFT", "cancel", false, "CANCELED"],
  ] as const)("%s + %s (retirada=%s) → %s", (from, action, pickup, to) => {
    expect(applyAction(from, action, pickup)).toBe(to)
  })
  test("rascunho não fica pronto", () => expect(() => applyAction("DRAFT", "ready", false)).toThrow(InvalidTransitionError))
  test("entregue não cancela", () => expect(() => applyAction("DELIVERED", "cancel", false)).toThrow(InvalidTransitionError))
})
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx vitest run tests/unit/stage.test.ts`
Expected: FAIL, import não resolvido.

- [ ] **Step 3: Implementar `lib/domain/stage.ts`** seguindo a tabela acima.

- [ ] **Step 4: Rodar e ver passar**

Run: `npx vitest run tests/unit/stage.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/domain/stage.ts tests/unit/stage.test.ts
git commit -m "feat: order stage rules"
```

---

### Tarefa 5: Busca, distância, WhatsApp e descrição de mudanças

**Ajustes aprovados em 29/11/2026 (spec, seção "Ajustes da revisão de UX/UI"). Valem sobre o resto desta tarefa quando houver conflito:**
- `SHOP_WHATSAPP = "5517996080208"` (o WhatsApp da pastelaria é (17) 99608-0208). O número `5517997496112` que aparece nos testes de telefone é só um exemplo de telefone de cliente: os testes ficam como estão.
- `lib/config.ts` também exporta `PRINTING_ENABLED = false` (a impressão fica para depois; a Tarefa 11 usa).
- A busca aceita apelidos. Em `lib/domain/search.ts`: `SEARCH_ALIASES: Record<string, string[]> = { queijo: ["mussarela"], mucarela: ["mussarela"], muzzarela: ["mussarela"], refri: ["coca", "guarana"], refrigerante: ["coca", "guarana"] }` (chaves e valores já normalizados). Um pedaço da busca bate quando o nome normalizado contém o pedaço, **ou** quando o pedaço tem 3 letras ou mais, é o começo de uma chave de `SEARCH_ALIASES` e o nome contém algum dos valores dessa chave. Testes a acrescentar em `tests/unit/search.test.ts`:

```ts
test("apelido: queijo acha Mussarela", () => expect(matchesQuery("Mussarela", "queijo")).toBe(true))
test("apelido pela metade", () => expect(matchesQuery("Frango c/ Mussarela", "quei")).toBe(true))
test("apelido: refri acha Coca", () => expect(matchesQuery("Coca-Cola 2 L", "refri")).toBe(true))
test("apelido não acha o que não tem", () => expect(matchesQuery("Bauru", "queijo")).toBe(false))
```

**Files:**
- Create: `lib/domain/search.ts`, `lib/domain/geo.ts`, `lib/domain/whatsapp.ts`, `lib/domain/changes.ts`, `lib/config.ts`
- Test: `tests/unit/search.test.ts`, `tests/unit/geo.test.ts`, `tests/unit/whatsapp.test.ts`, `tests/unit/changes.test.ts`

**Interfaces:**
- Produces:
  - `normalize(s: string): string` (minúsculas, sem acento)
  - `matchesQuery(name: string, query: string): boolean`: cada pedaço da busca precisa aparecer no nome
  - `type LatLng = { lat: number; lng: number }`
  - `distanceMeters(a: LatLng, b: LatLng): number` (haversine)
  - `formatDistance(m: number): string`: abaixo de 1000, arredonda para 10 m (`"990 m"`); a partir de 1000, km com uma casa e vírgula (`"1,4 km"`)
  - `normalizePhoneBR(raw: string): string | null` (só dígitos com 55; DDD 17 quando faltar)
  - `waLink(phone: string | null, text: string): string`
  - `onTheWayMessage(o: { number: number; customerName: string | null }): string`
  - `type MessageOrder` = `{ number, pickup, customerName, address, neighborhood, paymentMethod: PaymentMethod | null, changeFor, deliveryFee, total, note, items: { name, quantity, lineTotal, extras: string[] }[] }`
  - `shopOrderMessage(o: MessageOrder): string`
  - `type OrderSnapshot = { lines: { name: string; quantity: number; extras: string[] }[]; address: string | null; note: string | null }`
  - `describeChanges(before: OrderSnapshot, after: OrderSnapshot): { summary: string; itemsChanged: boolean; reprint: boolean }`
  - `lib/config.ts`: `SHOP_WHATSAPP = "5517997496112"`, `SHOP_LOCATION: LatLng = { lat: -21.0528, lng: -49.6886 }` (centro da cidade; o Felipe confirma o ponto da pastelaria), `LATE_AFTER_MIN = 20`, `QUEUE_POLL_MS = 3000`, `TIME_ZONE = "America/Sao_Paulo"`

- [ ] **Step 1: Escrever os testes que falham**

```ts
// tests/unit/search.test.ts
import { expect, test } from "vitest"
import { matchesQuery } from "@/lib/domain/search"
test("pedaços de palavra", () => expect(matchesQuery("Frango c/ Catupiry", "fran cat")).toBe(true))
test("todos os pedaços precisam bater", () => expect(matchesQuery("Calabresa c/ Catupiry", "calab muss")).toBe(false))
test("sem acento", () => expect(matchesQuery("Prestígio", "prestigio")).toBe(true))
test("busca vazia acha tudo", () => expect(matchesQuery("Bauru", "  ")).toBe(true))
```

```ts
// tests/unit/geo.test.ts
import { expect, test } from "vitest"
import { distanceMeters, formatDistance } from "@/lib/domain/geo"
test("mesmo ponto", () => expect(distanceMeters({ lat: -21.05, lng: -49.69 }, { lat: -21.05, lng: -49.69 })).toBe(0))
test("0,009° de latitude ≈ 1 km", () => expect(distanceMeters({ lat: -21.05, lng: -49.69 }, { lat: -21.041, lng: -49.69 })).toBeCloseTo(1000.8, 0))
test.each([[400, "400 m"], [987, "990 m"], [1440, "1,4 km"], [3200, "3,2 km"]])("%d m → %s", (m, s) => expect(formatDistance(m)).toBe(s))
```

```ts
// tests/unit/whatsapp.test.ts
import { expect, test } from "vitest"
import { normalizePhoneBR, onTheWayMessage, shopOrderMessage, waLink } from "@/lib/domain/whatsapp"

test.each([
  ["(17) 99749-6112", "5517997496112"],
  ["99749-6112", "5517997496112"],
  ["+55 17 99749-6112", "5517997496112"],
  ["123", null],
])("telefone %s → %s", (raw, out) => expect(normalizePhoneBR(raw)).toBe(out))

test("waLink com quebra de linha de verdade", () => expect(waLink("5517997496112", "Oi\nTudo")).toBe("https://wa.me/5517997496112?text=Oi%0ATudo"))
test("waLink sem telefone abre a escolha de conversa", () => expect(waLink(null, "Oi")).toBe("https://wa.me/?text=Oi"))

test("mensagem a caminho", () => {
  expect(onTheWayMessage({ number: 18, customerName: "Ana" })).toBe("Olá, Ana! Seu pedido #18 da Japa Pastel saiu para entrega. 🛵")
  expect(onTheWayMessage({ number: 18, customerName: null })).toBe("Olá! Seu pedido #18 da Japa Pastel saiu para entrega. 🛵")
})

test("mensagem do pedido pelo link", () => {
  expect(shopOrderMessage({
    number: 23, pickup: false, customerName: "Ana", address: "Rua A, 10", neighborhood: "Centro",
    paymentMethod: "DINHEIRO", changeFor: 50, deliveryFee: 5, total: 26, note: "sem cebola",
    items: [{ name: "Frango c/ Catupiry", quantity: 1, lineTotal: 21, extras: ["Bacon"] }],
  })).toBe([
    "🍴 *NOVO PEDIDO #23*",
    "",
    "* 1x Frango c/ Catupiry | R$ 21,00",
    "   + Bacon",
    "",
    "🛵 *Entrega:* R$ 5,00",
    "💰 *Total:* R$ 26,00",
    "",
    "👤 *Cliente:* Ana",
    "📍 *Endereço:* Rua A, 10 - Centro",
    "💳 *Pagamento:* Dinheiro (troco para R$ 50,00)",
    "📝 *Obs.:* sem cebola",
  ].join("\n"))
})
```

Regras de `shopOrderMessage` que o teste não cobre: com retirada, a linha de entrega vira `🏪 *Retirada no balcão*` e a de endereço some; sem taxa e sem retirada, a linha de entrega some; linhas de campos vazios somem. O nome do pagamento vem de `paymentLabel`.

```ts
// tests/unit/changes.test.ts
import { expect, test } from "vitest"
import { describeChanges } from "@/lib/domain/changes"
const base = { lines: [{ name: "Carne moída", quantity: 1, extras: [] }], address: "Rua A, 1", note: null }

test("mais uma unidade", () => {
  expect(describeChanges(base, { ...base, lines: [{ name: "Carne moída", quantity: 2, extras: [] }] }))
    .toEqual({ summary: "+1 Carne moída", itemsChanged: true, reprint: true })
})
test("trocar acréscimo conta como item diferente", () => {
  const after = { ...base, lines: [{ name: "Carne moída", quantity: 1, extras: ["Bacon"] }] }
  expect(describeChanges(base, after).summary).toBe("+1 Carne moída (+ Bacon), -1 Carne moída")
})
test("endereço e observação reimprimem sem mexer nos itens", () => {
  expect(describeChanges(base, { ...base, address: "Rua B, 2", note: "sem cebola" }))
    .toEqual({ summary: "Endereço alterado, Obs.: sem cebola", itemsChanged: false, reprint: true })
})
test("nada mudou", () => expect(describeChanges(base, base)).toEqual({ summary: "", itemsChanged: false, reprint: false }))
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npm test`
Expected: FAIL nos quatro arquivos novos (import não resolvido).

- [ ] **Step 3: Implementar os quatro módulos e `lib/config.ts`**

`describeChanges` compara quantidades por chave `nome + extras ordenados`. Ordem do resumo: primeiro os aumentos, depois as reduções, depois endereço e observação, tudo junto com `", "`.

- [ ] **Step 4: Rodar e ver passar**

Run: `npm test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/domain lib/config.ts tests/unit
git commit -m "feat: search, distance, whatsapp messages and change summaries"
```

---

### Tarefa 6: Banco novo e cardápio real

**Files:**
- Modify: `prisma/schema.prisma`
- Create: `prisma/migrations/<timestamp>_fila_de_pedidos/` (gerada pelo Prisma)
- Create: `prisma/seedCatalog.ts` (exporta `seedCatalog(prisma: PrismaClient): Promise<void>`)
- Modify: `prisma/seed.ts` (só chama `seedCatalog`; aborta se já existir pedido, a não ser com `SEED_FORCE=1`)
- Create: `vitest.db.config.ts`, `tests/integration/globalSetup.ts`, `tests/integration/db.ts` (`resetOrders()`, que apaga pedidos e configurações entre testes)
- Test: `tests/integration/seed.test.ts`

**Interfaces:**
- Produces (schema):

```prisma
enum OrderStage { DRAFT QUEUED READY OUT DELIVERED PICKED_UP CANCELED }

model Category {      // + campos novos
  slug        String  @unique   // salgados | especial | gourmet | doce | bebidas
  allowExtras Boolean @default(true)
}
model Product {       // + campos novos
  gridRow String?   // linha da grade do Lançar: "Carne moída", ..., "Queijo"
  gridCol Int?      // 0 puro, 1 c/ Mussarela, 2 c/ Cheddar, 3 c/ Catupiry
}
model Order {
  id                Int        @id @default(autoincrement())
  createdAt         DateTime   @default(now())
  updatedAt         DateTime   @updatedAt
  businessDay       String
  number            Int
  stage             OrderStage @default(DRAFT)
  source            String     @default("PANEL")   // PANEL | WEB
  customerName      String?
  customerPhone     String?                        // normalizado: 5517997496112
  pickup            Boolean    @default(false)
  address           String?
  neighborhood      String?
  lat               Float?
  lng               Float?
  addressNeedsCheck Boolean    @default(false)
  note              String?
  paymentMethod     String?                        // PIX | DINHEIRO | CARTAO
  changeFor         Float?
  paid              Boolean    @default(false)
  subtotal          Float      @default(0)
  deliveryFee       Float      @default(0)
  total             Float      @default(0)
  pinnedAt          DateTime?
  printedAt         DateTime?
  itemsChangedAt    DateTime?
  changeSeenAt      DateTime?
  readyAt           DateTime?
  outAt             DateTime?
  doneAt            DateTime?
  items             OrderItem[]
  changes           OrderChange[]
  @@unique([businessDay, number])
  @@index([stage])
}
model OrderChange {
  id        Int      @id @default(autoincrement())
  orderId   Int
  order     Order    @relation(fields: [orderId], references: [id], onDelete: Cascade)
  createdAt DateTime @default(now())
  summary   String
}
model StoreSetting {
  id     Int     @id @default(1)
  isOpen Boolean @default(false)
}
```

O `status` antigo sai do `Order`. `OrderItem.order` ganha `onDelete: Cascade`. `datasource` ganha `directUrl = env("DIRECT_URL")` (no local, igual a `DATABASE_URL`).

- Produces (cardápio, do spec, seção "Cardápio real"):
  - Categorias (slug, nome, ordem, aceita acréscimo): `salgados` "Salgados" 1 sim; `especial` "Especiais" 2 sim; `gourmet` "Gourmet" 3 sim; `doce` "Doces" 4 não; `bebidas` "Bebidas" 5 não.
  - Salgados (24): linhas `Carne moída` 15/17/17/17, `Carne desfiada` 16/18/18/18, `Frango` 15/17/17/17, `Calabresa` 15/17/17/17, `Palmito` 16/18/18/18. Nomes: `"<linha>"`, `"<linha> c/ Mussarela"`, `"<linha> c/ Cheddar"`, `"<linha> c/ Catupiry"`, nas colunas 0 a 3. Linha `Queijo`: `Mussarela` 15 (col 0), `Pizza` 17 (1), `Bauru` 17 (2), `Portuguesa` 18 (3).
  - Especiais (21 cada): `Especial Carne moída`, `Especial Carne desfiada`, `Especial Calabresa`, `Especial Frango`, `Especial Palmito`, `Especial Pizza`; descrição `"Presunto, mussarela, bacon, catupiry, tomate, ovo, azeitona e orégano."`
  - Gourmet (25 cada): `Japapastel`, `Samurai`, `Ninja`, `Godzila`, `Kamikaze`; descrição vazia (o Felipe preenche pelo painel de produtos).
  - Doces: `BIS Branco` 16, `BIS Preto` 16, `Dois Amores` 16, `Beijinho` 15, `Prestígio` 15, `Sonho de Valsa` 15, `Ouro Branco` 15.
  - Bebidas: `Coca-Cola lata 350 ml` 6, `Guaraná lata 350 ml` 6, `Coca-Cola 2 L` 15, `Guaraná 2 L` 15.
  - Acréscimos (todos na categoria `salgados`): `Mussarela` 5, `Catupiry` 4, `Presunto` 4, `Bacon` 4, `Ovo` 3, `Cheddar` 4.
  - `image` fica vazio: o site usa `/assets/pastel.jpeg` até o Felipe trocar.

- [ ] **Step 1: Subir o banco local**

Run: `docker compose up -d`
Expected: container `cardapio-db` rodando.

- [ ] **Step 2: Criar a infraestrutura de teste com banco**

`vitest.db.config.ts`: mesmo alias, `include: ["tests/integration/**/*.test.ts"]`, `fileParallelism: false`, `globalSetup: "tests/integration/globalSetup.ts"`, e `test.env.DATABASE_URL` = `process.env.TEST_DATABASE_URL ?? "postgresql://postgres:password@localhost:5432/cardapio_test"` (igual para `DIRECT_URL`). O `globalSetup` roda `npx prisma db push --force-reset --skip-generate` com essas variáveis e depois `seedCatalog`.

- [ ] **Step 3: Escrever o teste que falha**

```ts
// tests/integration/seed.test.ts
import { expect, test } from "vitest"
import prisma from "@/lib/prisma"

test("cardápio real", async () => {
  const count = (slug: string) => prisma.product.count({ where: { category: { slug } } })
  expect(await count("salgados")).toBe(24)
  expect(await count("especial")).toBe(6)
  expect(await count("gourmet")).toBe(5)
  expect(await count("doce")).toBe(7)
  expect(await count("bebidas")).toBe(4)
  expect(await prisma.extra.count()).toBe(6)
  const price = async (name: string) => (await prisma.product.findFirstOrThrow({ where: { name } })).price
  expect(await price("Carne desfiada c/ Catupiry")).toBe(18)
  expect(await price("Portuguesa")).toBe(18)
  expect(await price("Godzila")).toBe(25)
  expect(await price("Ouro Branco")).toBe(15)
  expect(await price("Coca-Cola 2 L")).toBe(15)
  expect(await prisma.product.findFirstOrThrow({ where: { name: "Frango c/ Cheddar" } })).toMatchObject({ gridRow: "Frango", gridCol: 2 })
  expect((await prisma.extra.findFirstOrThrow({ where: { name: "Ovo" } })).price).toBe(3)
  expect((await prisma.category.findUniqueOrThrow({ where: { slug: "doce" } })).allowExtras).toBe(false)
})
```

- [ ] **Step 4: Rodar e ver falhar**

Run: `npm run test:db`
Expected: FAIL (o `db push` reclama de `slug` inexistente, ou o import de `seedCatalog` falha).

- [ ] **Step 5: Mudar o schema, gerar a migração e escrever o seed**

Run: `npx prisma migrate dev --name fila_de_pedidos` (zera o banco local; aceitar o reset, porque não há dado real lá). Depois, `npx prisma db seed`.

Ajustes mínimos para o resto do código compilar até as telas antigas sumirem (Tarefas 9, 10, 11 e 15):
- `app/admin/page.tsx`: mostrar `order.stage` em vez de `order.status`;
- `app/api/orders/[id]/route.ts` e `app/admin/components/OrderEditForm.tsx`: tirar o campo `status`;
- `app/api/orders/route.ts`: responder 503 `{ error: "Em atualização" }` até a Tarefa 10.

- [ ] **Step 6: Rodar e ver passar**

Run: `npm run test:db && npx tsc --noEmit`
Expected: PASS, sem erros de tipo.

- [ ] **Step 7: Commit**

```bash
git add prisma vitest.db.config.ts tests/integration package.json app
git commit -m "feat: order queue schema and real menu seed"
```

---

### Tarefa 7: Serviço de pedidos

**Ajustes aprovados em 29/11/2026 (spec, seção "Ajustes da revisão de UX/UI"). Valem sobre o resto desta tarefa quando houver conflito:**
- `lib/orders/types.ts` ganha `class ChangeNotSeenError extends Error`. `applyOrderAction(id, "ready")` num pedido com `altered = true` lança `ChangeNotSeenError`: "Pronto" só vale depois de "Vi a mudança" (`ackChange`). Teste a acrescentar em `tests/integration/orderService.test.ts` (importar `ChangeNotSeenError` de `@/lib/orders/types`):

```ts
test("pedido alterado só fica pronto depois de 'Vi a mudança'", async () => {
  const o = await createOrder(await input(), { source: "PANEL", now })
  await updateOrder(o.id, await input({ items: [{ productId: await pid("Calabresa"), quantity: 2, extraIds: [] }] }), { now })
  await expect(applyOrderAction(o.id, "ready", { now })).rejects.toThrow(ChangeNotSeenError)
  await applyOrderAction(o.id, "ackChange", { now: new Date(now.getTime() + 1000) })
  expect((await applyOrderAction(o.id, "ready", { now: new Date(now.getTime() + 2000) })).stage).toBe("READY")
})
```

**Files:**
- Create: `lib/orders/types.ts`, `lib/orders/input.ts`, `lib/orders/service.ts`, `lib/orders/queue.ts`, `lib/catalog.ts`
- Test: `tests/unit/orderInput.test.ts`, `tests/integration/orderService.test.ts`

**Interfaces:**
- Consumes: `priceOrder`, `businessDay`, `resolveStageAfterEdit`, `applyAction`, `isComplete` (Tarefas 3 e 4); `describeChanges`, `normalizePhoneBR` (Tarefa 5).
- Produces:
  - `PaymentMethod` vem de `lib/domain/format.ts` (Tarefa 3); `types.ts` reexporta.
  - `type OrderInput = { customerName: string | null; customerPhone: string | null; pickup: boolean; address: string | null; neighborhood: string | null; lat: number | null; lng: number | null; addressInCity: boolean; note: string | null; paymentMethod: PaymentMethod | null; changeFor: number | null; paid: boolean; items: { productId: number; quantity: number; extraIds: number[] }[] }`
  - `parseOrderInput(body: unknown): OrderInput`: lança `ValidationError` se `items` não for lista; `quantity` precisa ser inteiro de 1 a 50; `paymentMethod` fora da lista vira erro; textos são aparados e vazio vira `null`; telefone passa por `normalizePhoneBR`.
  - `class ValidationError`, `class NotFoundError`, `class StoreClosedError` (em `types.ts`)
  - `type QueueOrder = { id; number; stage: Stage; source: "PANEL" | "WEB"; createdAt: string; customerName; customerPhone; pickup; address; neighborhood; lat; lng; addressNeedsCheck; note; paymentMethod; changeFor; paid; subtotal; deliveryFee; total; pinned: boolean; printed: boolean; altered: boolean; everChanged: boolean; lastChange: { summary: string; at: string } | null; items: { productId: number; name: string; quantity: number; extraIds: number[]; extras: string[]; fryable: boolean; lineTotal: number }[] }`. `altered` = `itemsChangedAt` depois de `changeSeenAt` (ou sem `changeSeenAt`); `fryable` = categoria diferente de `bebidas`.
  - `createOrder(input: OrderInput, opts: { source: "PANEL" | "WEB"; now?: Date }): Promise<QueueOrder>`
  - `updateOrder(id: number, input: OrderInput, opts?: { now?: Date }): Promise<QueueOrder>`
  - `type OrderAction = StageAction | "pin" | "ackChange" | "printed" | "reprint" | "togglePaid"`
  - `applyOrderAction(id: number, action: OrderAction, opts?: { now?: Date }): Promise<QueueOrder>`
  - `dispatchOrders(ids: number[], opts?: { now?: Date }): Promise<QueueOrder[]>` (tudo numa transação: se algum não estiver READY, nenhum muda)
  - `listQueue(): Promise<QueueOrder[]>` (etapas ativas, mais antigo primeiro)
  - `findCustomer(phone: string): Promise<{ name: string | null; address: string; neighborhood: string | null; lat: number | null; lng: number | null } | null>` (o último pedido com esse telefone e endereço)
  - `getStoreOpen(): Promise<boolean>` (sem linha em `StoreSetting`, `false`), `setStoreOpen(open: boolean): Promise<void>` (upsert do id 1)
  - `lib/catalog.ts`: `type CatalogProduct = { id; name; price; description: string | null; image: string | null; categorySlug: string; categoryName: string; allowExtras: boolean; gridRow: string | null; gridCol: number | null }`, `type CatalogExtra = { id; name; price }`, `type Catalog = { products: CatalogProduct[]; extras: CatalogExtra[] }`, `loadCatalog(): Promise<Catalog>`

Regras do serviço:
- **Número diário**: dentro de uma transação, primeiro `SELECT pg_advisory_xact_lock(hashtext(<businessDay>))` (via `$executeRaw`), depois `max(number) + 1` daquele dia. O erro P2002 (número repetido) com até 3 novas tentativas fica só como segurança.
- **Relógio**: `createdAt` e as datas das etapas usam `opts.now ?? new Date()`, para os testes controlarem o tempo.
- **Preço**: vem do banco. Produto inexistente, ou acréscimo em produto cuja categoria tem `allowExtras = false`, lança `ValidationError`.
- **Endereço**: `addressNeedsCheck = !pickup && address != null && (lat == null || !addressInCity)`.
- **Mudanças**: `updateOrder` regrava os itens (apaga e recria) e calcula `describeChanges(snapshotAntes, snapshotDepois)`. Se a etapa anterior não era DRAFT e houve mudança, grava um `OrderChange`. Se `itemsChanged`, marca `itemsChanged`/`itemsChangedAt`. Se `reprint` e o pedido já tinha sido impresso, zera `printedAt`.
- **Pedido que saiu (OUT)**: só aceita mudança em pagamento, troco, "Pago" e observação; endereço e itens diferentes lançam `ItemsLockedError`.
- **Ações sem mudança de etapa**: `pin` alterna `pinnedAt`; `ackChange` grava `changeSeenAt = now`; `printed` grava `printedAt = now`; `reprint` zera `printedAt`; `togglePaid` inverte `paid`.
- **Datas das etapas**: `ready` grava `readyAt`; `dispatch` grava `outAt`; `deliver`, retirada e `cancel` gravam `doneAt`.

- [ ] **Step 1: Escrever os testes que falham**

```ts
// tests/unit/orderInput.test.ts
import { expect, test } from "vitest"
import { parseOrderInput } from "@/lib/orders/input"
import { ValidationError } from "@/lib/orders/types"
const ok = { pickup: false, items: [{ productId: 1, quantity: 2, extraIds: [] }] }
test("aceita o mínimo e preenche nulos", () => expect(parseOrderInput(ok)).toMatchObject({ customerName: null, address: null, paymentMethod: null, paid: false, addressInCity: false }))
test("apara textos e normaliza telefone", () => expect(parseOrderInput({ ...ok, customerName: "  Ana ", customerPhone: "(17) 99749-6112" })).toMatchObject({ customerName: "Ana", customerPhone: "5517997496112" }))
test.each([0, 51, 1.5])("quantidade %s é recusada", (quantity) => expect(() => parseOrderInput({ ...ok, items: [{ productId: 1, quantity, extraIds: [] }] })).toThrow(ValidationError))
test("pagamento desconhecido é recusado", () => expect(() => parseOrderInput({ ...ok, paymentMethod: "BOLETO" })).toThrow(ValidationError))
```

```ts
// tests/integration/orderService.test.ts
import { beforeEach, describe, expect, test } from "vitest"
import prisma from "@/lib/prisma"
import { createOrder, updateOrder, applyOrderAction, dispatchOrders, listQueue } from "@/lib/orders/service"
import { ItemsLockedError } from "@/lib/domain/stage"
import { ValidationError } from "@/lib/orders/types"
import { resetOrders } from "./db"

const now = new Date("2026-10-27T20:00:00-03:00")
const pid = async (name: string) => (await prisma.product.findFirstOrThrow({ where: { name } })).id
const eid = async (name: string) => (await prisma.extra.findFirstOrThrow({ where: { name } })).id
const input = async (over: object = {}) => ({
  customerName: "Ana", customerPhone: null, pickup: false, address: "Rua A, 10", neighborhood: "Centro",
  lat: -21.05, lng: -49.69, addressInCity: true, note: null, paymentMethod: "PIX" as const, changeFor: null, paid: false,
  items: [{ productId: await pid("Calabresa"), quantity: 1, extraIds: [] }], ...over,
})

beforeEach(resetOrders)

describe("createOrder", () => {
  test("pedido completo entra na fila com número 1, depois 2", async () => {
    const a = await createOrder(await input(), { source: "PANEL", now })
    const b = await createOrder(await input(), { source: "PANEL", now })
    expect([a.stage, a.number, b.number]).toEqual(["QUEUED", 1, 2])
  })
  test("às 6h do dia seguinte o número recomeça", async () => {
    await createOrder(await input(), { source: "PANEL", now })
    const next = await createOrder(await input(), { source: "PANEL", now: new Date("2026-10-28T06:30:00-03:00") })
    expect(next.number).toBe(1)
  })
  test("cinco pedidos ao mesmo tempo ganham números diferentes", async () => {
    const i = await input()
    const orders = await Promise.all(Array.from({ length: 5 }, () => createOrder(i, { source: "WEB", now })))
    expect(orders.map((o) => o.number).sort()).toEqual([1, 2, 3, 4, 5])
  })
  test("preço vem do cadastro: calabresa 15 + entrega 5", async () => {
    expect(await createOrder(await input(), { source: "WEB", now })).toMatchObject({ subtotal: 15, deliveryFee: 5, total: 20 })
  })
  test("sem endereço vira rascunho", async () => {
    expect((await createOrder(await input({ address: null, lat: null, lng: null }), { source: "PANEL", now })).stage).toBe("DRAFT")
  })
  test("endereço sem ponto no mapa entra na fila marcado para confirmar", async () => {
    const o = await createOrder(await input({ lat: null, lng: null }), { source: "PANEL", now })
    expect([o.stage, o.addressNeedsCheck]).toEqual(["QUEUED", true])
  })
  test("acréscimo em doce é recusado", async () => {
    const i = await input({ items: [{ productId: await pid("Beijinho"), quantity: 1, extraIds: [await eid("Bacon")] }] })
    await expect(createOrder(i, { source: "PANEL", now })).rejects.toThrow(ValidationError)
  })
})

describe("updateOrder", () => {
  test("pronto que ganha item volta para a fila, ALTERADO e sem impressão", async () => {
    const o = await createOrder(await input(), { source: "PANEL", now })
    await applyOrderAction(o.id, "printed", { now })
    await applyOrderAction(o.id, "ready", { now })
    const u = await updateOrder(o.id, await input({ items: [{ productId: await pid("Calabresa"), quantity: 2, extraIds: [] }] }), { now })
    expect(u).toMatchObject({ stage: "QUEUED", altered: true, everChanged: true, printed: false, lastChange: { summary: "+1 Calabresa" } })
  })
  test("pronto com troca só de pagamento continua pronto e impresso", async () => {
    const o = await createOrder(await input(), { source: "PANEL", now })
    await applyOrderAction(o.id, "printed", { now })
    await applyOrderAction(o.id, "ready", { now })
    const u = await updateOrder(o.id, await input({ paymentMethod: "DINHEIRO", changeFor: 50 }), { now })
    expect(u).toMatchObject({ stage: "READY", printed: true, altered: false, lastChange: null })
  })
  test("pedido que saiu não aceita item novo", async () => {
    const o = await createOrder(await input(), { source: "PANEL", now })
    await applyOrderAction(o.id, "ready", { now })
    await dispatchOrders([o.id], { now })
    const more = await input({ items: [{ productId: await pid("Calabresa"), quantity: 3, extraIds: [] }] })
    await expect(updateOrder(o.id, more, { now })).rejects.toThrow(ItemsLockedError)
  })
})

test("despacho é tudo ou nada", async () => {
  const a = await createOrder(await input(), { source: "PANEL", now })
  const b = await createOrder(await input(), { source: "PANEL", now })
  await applyOrderAction(a.id, "ready", { now })
  await expect(dispatchOrders([a.id, b.id], { now })).rejects.toThrow()
  expect((await listQueue()).find((o) => o.id === a.id)?.stage).toBe("READY")
})
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npm test && npm run test:db`
Expected: FAIL, imports de `@/lib/orders/*` não resolvidos.

- [ ] **Step 3: Implementar `types.ts`, `input.ts`, `catalog.ts`, `queue.ts` e `service.ts`** seguindo as regras acima.

- [ ] **Step 4: Rodar e ver passar**

Run: `npm test && npm run test:db`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/orders lib/catalog.ts tests
git commit -m "feat: order service with daily numbers, server pricing and change tracking"
```

---

### Tarefa 8: Login de verdade

**Files:**
- Create: `lib/auth/session.ts`, `lib/auth/protect.ts`, `middleware.ts`, `app/api/login/route.ts`, `app/api/logout/route.ts`
- Modify: `app/login/page.tsx` (faz `POST /api/login`; visual escuro do painel)
- Delete: `app/components/AuthGuard.tsx`. O uso dele e o `localStorage` em `app/admin/layout.tsx` saem aqui; o layout é refeito na Tarefa 11.
- Test: `tests/unit/session.test.ts`, `tests/unit/protect.test.ts`, `tests/integration/login.test.ts`

**Interfaces:**
- Produces:
  - `SESSION_COOKIE = "jp_session"`, `SESSION_DAYS = 60`
  - `createSessionToken(secret: string, nowMs: number): Promise<string>` (formato `"<expiraMs>.<hmac base64url>"`, HMAC-SHA256 com `crypto.subtle`, que existe no Edge e no Node 20)
  - `verifySessionToken(token: string | undefined, secret: string, nowMs: number): Promise<boolean>`
  - `isProtected(pathname: string, method: string): "page" | "api" | null`: `/admin/*` é "page"; `/api/admin/*` é "api"; métodos diferentes de GET em `/api/products*`, `/api/categories*` e `/api/extras*` são "api"; todo o resto (inclusive `POST /api/orders`, `/login`, `/api/login`) é `null`.
  - `middleware(req: NextRequest)`: com "page" e sem sessão válida, redireciona para `/login?next=<caminho>`; com "api" e sem sessão, devolve 401 `{ "error": "Faça login de novo" }`. `config.matcher = ["/admin/:path*", "/api/:path*"]`.
  - `POST /api/login` `{ password }`: compara com `process.env.ADMIN_PASSWORD` em tempo constante (comparar HMACs). Certo: 200 e `Set-Cookie` `httpOnly`, `sameSite=lax`, `path=/`, `maxAge` de 60 dias, `secure` em produção. Errado: 401 `{ "error": "Senha incorreta" }`.
  - `POST /api/logout`: apaga o cookie.
  - Variáveis novas: `ADMIN_PASSWORD`, `SESSION_SECRET` (32+ caracteres). `NEXT_PUBLIC_ADMIN_PASSWORD` deixa de existir.

- [ ] **Step 1: Escrever os testes que falham**

```ts
// tests/unit/session.test.ts
import { expect, test } from "vitest"
import { createSessionToken, verifySessionToken } from "@/lib/auth/session"
const secret = "s".repeat(32), t0 = Date.UTC(2026, 9, 27)
test("token válido", async () => expect(await verifySessionToken(await createSessionToken(secret, t0), secret, t0 + 1000)).toBe(true))
test("expira em 60 dias", async () => expect(await verifySessionToken(await createSessionToken(secret, t0), secret, t0 + 61 * 864e5)).toBe(false))
test("adulterado", async () => expect(await verifySessionToken((await createSessionToken(secret, t0)).replace(/^\d/, "9"), secret, t0)).toBe(false))
test("outro segredo", async () => expect(await verifySessionToken(await createSessionToken(secret, t0), "x".repeat(32), t0)).toBe(false))
test("sem token", async () => expect(await verifySessionToken(undefined, secret, t0)).toBe(false))
```

```ts
// tests/unit/protect.test.ts
import { expect, test } from "vitest"
import { isProtected } from "@/lib/auth/protect"
test.each([
  ["/admin", "GET", "page"],
  ["/admin/saida", "GET", "page"],
  ["/api/admin/queue", "GET", "api"],
  ["/api/products/3", "DELETE", "api"],
  ["/api/products", "GET", null],
  ["/api/orders", "POST", null],
  ["/login", "GET", null],
  ["/api/login", "POST", null],
  ["/", "GET", null],
])("%s %s → %s", (path, method, out) => expect(isProtected(path, method)).toBe(out))
```

```ts
// tests/integration/login.test.ts  (env: ADMIN_PASSWORD=teste123, SESSION_SECRET="s"x32, definidas no vitest.db.config.ts)
import { expect, test } from "vitest"
import { POST } from "@/app/api/login/route"
const req = (password: string) => new Request("http://localhost/api/login", { method: "POST", body: JSON.stringify({ password }) })
test("senha certa cria o cookie", async () => {
  const res = await POST(req("teste123"))
  expect(res.status).toBe(200)
  expect(res.headers.get("set-cookie")).toMatch(/jp_session=.*HttpOnly/i)
})
test("senha errada", async () => expect((await POST(req("errada"))).status).toBe(401))
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npm test && npm run test:db`
Expected: FAIL, imports não resolvidos.

- [ ] **Step 3: Implementar** session, protect, middleware, rotas, página de login. Também tirar o `AuthGuard` e o `localStorage` de `app/admin/layout.tsx` (o botão Sair passa a chamar `POST /api/logout` e ir para `/login`), e criar `ADMIN_PASSWORD` e `SESSION_SECRET` no `.env` local.

- [ ] **Step 4: Rodar e ver passar**

Run: `npm test && npm run test:db`
Expected: PASS.

- [ ] **Step 5: Conferir na mão**

Run: `npm run dev`. Abrir `http://localhost:3000/admin` → redireciona para `/login`. A senha errada mostra "Senha incorreta". A senha certa abre o painel. `curl -X DELETE localhost:3000/api/products/1` devolve 401.

- [ ] **Step 6: Commit**

```bash
git add lib/auth middleware.ts app/api/login app/api/logout app/login app/admin/layout.tsx app/components tests
git commit -m "feat: server-side shared-password login protecting panel and write APIs"
```

---

### Tarefa 9: Rotas do painel

**Ajustes aprovados em 29/11/2026 (spec, seção "Ajustes da revisão de UX/UI"). Valem sobre o resto desta tarefa quando houver conflito:**
- `toErrorResponse`: `ChangeNotSeenError` → 409 com a mensagem "Veja a mudança antes de marcar pronto".

**Files:**
- Create: `lib/http.ts`, `app/api/admin/orders/route.ts`, `app/api/admin/orders/[id]/route.ts`, `app/api/admin/orders/[id]/action/route.ts`, `app/api/admin/dispatch/route.ts`, `app/api/admin/queue/route.ts`, `app/api/admin/customers/route.ts`, `app/api/admin/store/route.ts`
- Delete: `app/api/orders/[id]/route.ts`
- Test: `tests/integration/adminRoutes.test.ts`

**Interfaces:**
- Consumes: tudo de `lib/orders` (Tarefa 7).
- Produces:
  - `toErrorResponse(e: unknown): NextResponse`: `ValidationError` → 400; `NotFoundError` → 404; `ItemsLockedError`, `OrderClosedError`, `InvalidTransitionError` e `StoreClosedError` → 409; o resto → 500 com log. Corpo `{ error: string }` em português. Mensagens fixas: ItemsLocked = "Pedido já saiu: só pagamento e observação podem mudar"; OrderClosed = "Pedido encerrado"; InvalidTransition = "Esse pedido não está nessa etapa"; StoreClosed = "Fechado agora".
  - `POST /api/admin/orders` → 201 `{ order: QueueOrder }`
  - `GET /api/admin/orders/[id]` → 200 `{ order: QueueOrder }`; `PATCH` → 200 `{ order }`
  - `POST /api/admin/orders/[id]/action` `{ action: OrderAction }` → 200 `{ order }`
  - `POST /api/admin/dispatch` `{ orderIds: number[] }` → 200 `{ orders: QueueOrder[] }`
  - `GET /api/admin/queue` → 200 `{ orders: QueueOrder[]; isOpen: boolean; serverTime: string }`, com `Cache-Control: no-store`
  - `GET /api/admin/customers?phone=` → 200 `{ customer: ... | null }`
  - `PUT /api/admin/store` `{ isOpen: boolean }` → 200 `{ isOpen }`

As rotas não checam login de novo: o middleware da Tarefa 8 já barra. Em `PATCH`, a validação da entrada vem antes de buscar o pedido (o teste espera 400 para entrada ruim, mesmo com id inexistente).

- [ ] **Step 1: Escrever os testes que falham**

Chamar os handlers direto com `new Request(...)`, com `params` como segundo argumento, como no Next 13:

```ts
// tests/integration/adminRoutes.test.ts
import { beforeEach, expect, test } from "vitest"
import prisma from "@/lib/prisma"
import { POST as create } from "@/app/api/admin/orders/route"
import { PATCH } from "@/app/api/admin/orders/[id]/route"
import { POST as act } from "@/app/api/admin/orders/[id]/action/route"
import { GET as queue } from "@/app/api/admin/queue/route"
import { PUT as store } from "@/app/api/admin/store/route"
import { resetOrders } from "./db"

const json = (method: string, body: unknown) => new Request("http://localhost/x", { method, body: JSON.stringify(body) })
const item = async () => ({ productId: (await prisma.product.findFirstOrThrow({ where: { name: "Bauru" } })).id, quantity: 1, extraIds: [] })
beforeEach(resetOrders)

test("lançar, ficar pronto e aparecer na fila", async () => {
  const res = await create(json("POST", { pickup: true, items: [await item()] }))
  expect(res.status).toBe(201)
  const { order } = await res.json()
  expect((await act(json("POST", { action: "ready" }), { params: { id: String(order.id) } })).status).toBe(200)
  const body = await (await queue(new Request("http://localhost/x"))).json()
  expect(body.orders[0]).toMatchObject({ id: order.id, stage: "READY", pickup: true, deliveryFee: 0 })
})
test("ação fora da etapa devolve 409", async () => {
  const { order } = await (await create(json("POST", { pickup: false, items: [await item()] }))).json()
  const res = await act(json("POST", { action: "ready" }), { params: { id: String(order.id) } })
  expect([res.status, (await res.json()).error]).toEqual([409, "Esse pedido não está nessa etapa"])
})
test("entrada inválida devolve 400", async () => {
  expect((await PATCH(json("PATCH", { items: "x" }), { params: { id: "1" } })).status).toBe(400)
})
test("abrir a loja", async () => {
  expect(await (await store(json("PUT", { isOpen: true }))).json()).toEqual({ isOpen: true })
})
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npm run test:db`
Expected: FAIL, rotas inexistentes.

- [ ] **Step 3: Implementar `lib/http.ts` e as sete rotas.** Apagar `app/api/orders/[id]/route.ts`; os componentes antigos que a chamavam somem na Tarefa 15. Até lá, eles podem quebrar em tempo de execução, mas não na compilação.

- [ ] **Step 4: Rodar e ver passar**

Run: `npm run test:db && npx tsc --noEmit`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/http.ts app/api tests/integration
git commit -m "feat: panel API routes for orders, queue, dispatch, customers and store"
```

---

### Tarefa 10: Pedido pelo link cai na fila

**Ajustes aprovados em 29/11/2026 (spec, seção "Ajustes da revisão de UX/UI"). Valem sobre o resto desta tarefa quando houver conflito:**
- **Sem pulo automático para o WhatsApp.** Depois do 201, o checkout mostra a tela **"Pedido #<número> recebido!"** com o resumo (itens, entrega, total, pagamento) e um botão grande **"Enviar no WhatsApp"**, que é um link `waLink(SHOP_WHATSAPP, message)` tocado pelo cliente. O carrinho é esvaziado. A confirmação fica guardada em `sessionStorage` (chave `jp_last_order`) para a mesma tela reaparecer se o cliente voltar ou recarregar.
- **"Adicionar" põe o item direto no carrinho**, com um toque, para todo produto. O aviso diz só "<nome> adicionado". Acréscimos são opcionais: botão "Turbinar" na linha do carrinho no checkout (o `CheckoutExtras` que já existe), só para produtos com `allowExtras`. Nunca aparece para bebida nem doce. O texto da janela de acréscimos precisa ser legível (texto escuro em fundo claro).
- **Carrinho no checkout:** cada linha tem "–", "+" e "Remover" (o `CartContext` ganha o que faltar para isso).
- **Endereço:** quando o Google não carrega (`loadError`) o campo vira um input comum, sem a caixa de erro do Google por cima de nada. Os campos são Rua, Número, Complemento, Bairro (texto livre) e Ponto de referência. Sem sugestão escolhida o pedido vai com `lat`/`lng` nulos e `addressInCity: false` (entra na fila como "Confirmar endereço"); bairro e referência entram no texto do endereço.
- **Formulário:** telefone com `type="tel"`, `inputMode="tel"`, `autoComplete="tel"` e placeholder "(17) 99999-9999"; nome com `autoComplete="name"`; rua com `autoComplete="address-line1"`. Erro em vermelho ao lado do campo, rolando até o primeiro campo errado (não só um aviso que some).
- **Barra do carrinho:** a barra inteira é o botão (56 px de altura ou mais) e fica escondida no checkout. O link/botão "Admin" sai das páginas do cliente.
- **Cardápio:** topo menor no celular (logo com no máximo 96 px de altura, sem repetir no checkout); categorias na ordem salgados, especial, gourmet, doce, bebidas, com a primeira aberta; busca com `matchesQuery`. Preços exibidos com `formatBRL`.

**Files:**
- Modify: `app/api/orders/route.ts` (reescrito sobre `createOrder` com `source: "WEB"`)
- Create: `lib/maps/useMapsLoader.ts`, `lib/maps/parsePlace.ts`
- Modify: `app/components/AddressAutocomplete.tsx` (carrega pelo `useMapsLoader` e chama `onSelect(ParsedAddress)` ao escolher a sugestão; pede os campos `formatted_address`, `address_components` e `geometry`)
- Modify: `app/components/CheckoutClient.tsx`, `app/components/Menu.tsx`, `app/components/ProductItem.tsx`, `app/(site)/page.tsx`, `app/(site)/checkout/page.tsx`
- Test: `tests/unit/parsePlace.test.ts`, `tests/integration/publicOrder.test.ts`

**Interfaces:**
- Consumes: `createOrder`, `getStoreOpen`, `parseOrderInput` (Tarefa 7); `shopOrderMessage`, `waLink` (Tarefa 5); `priceOrder` (Tarefa 3); `loadCatalog`.
- Produces:
  - `useMapsLoader(): { isLoaded: boolean; loadError: Error | undefined }`: único carregador do Google, `libraries = ["places"]` numa constante do módulo. A Saída (Tarefa 13) usa o mesmo.
  - `type ParsedAddress = { formattedAddress: string; neighborhood: string | null; lat: number; lng: number; inCity: boolean }`
  - `parsePlace(place: google.maps.places.PlaceResult): ParsedAddress | null`: `null` sem `geometry`; bairro = `sublocality_level_1`, `sublocality` ou `neighborhood`; `inCity` = `locality` (ou `administrative_area_level_2`) igual a "José Bonifácio".
  - `POST /api/orders` (público): exige nome, pelo menos um item, forma de pagamento e endereço (fora retirada; o link não oferece retirada). Loja fechada → 409 `{ error: "Fechado agora" }`. Sucesso → 201 `{ number, total, deliveryFee, message }`, em que `message` é o `shopOrderMessage` montado no servidor. O total e os preços do navegador são ignorados.

O que muda nas telas do cliente:
- O cardápio mostra a faixa **"Fechado agora"** e esconde o botão do carrinho quando a loja está fechada.
- O modal de acréscimos só abre para produtos com `allowExtras`; nos outros, o produto vai direto para o carrinho.
- O checkout tem três formas de pagamento, Pix, Dinheiro e Cartão, e mostra a linha **"Entrega: R$ 5,00"** quando o subtotal fica abaixo de R$ 30, usando `priceOrder` no navegador só para exibir.
- O checkout manda `{ customerName, customerPhone, pickup: false, address: "<rua>, <número>, <complemento>", neighborhood, lat, lng, addressInCity, paymentMethod, changeFor, items: [{ productId, quantity, extraIds }] }`.
- Depois do 201, o navegador abre `waLink(SHOP_WHATSAPP, message)`. Com 409, mostra "Fechado agora".

- [ ] **Step 1: Escrever os testes que falham**

```ts
// tests/unit/parsePlace.test.ts
import { expect, test } from "vitest"
import { parsePlace } from "@/lib/maps/parsePlace"
const place = (locality: string) => ({
  formatted_address: "R. Sete de Setembro, 100 - Centro, José Bonifácio - SP",
  address_components: [
    { long_name: "Centro", short_name: "Centro", types: ["sublocality_level_1", "sublocality", "political"] },
    { long_name: locality, short_name: locality, types: ["administrative_area_level_2", "political"] },
  ],
  geometry: { location: { lat: () => -21.05, lng: () => -49.69 } },
}) as unknown as google.maps.places.PlaceResult
test("bairro e ponto", () => expect(parsePlace(place("José Bonifácio"))).toEqual({ formattedAddress: "R. Sete de Setembro, 100 - Centro, José Bonifácio - SP", neighborhood: "Centro", lat: -21.05, lng: -49.69, inCity: true }))
test("fora da cidade", () => expect(parsePlace(place("Mirassol"))?.inCity).toBe(false))
test("sem geometria", () => expect(parsePlace({ formatted_address: "x" } as google.maps.places.PlaceResult)).toBeNull())
```

Os tipos `google.maps` já estão disponíveis (`@types/google.maps` vem com `@react-google-maps/api`), e o Vitest não checa tipos.

```ts
// tests/integration/publicOrder.test.ts
import { beforeEach, expect, test } from "vitest"
import prisma from "@/lib/prisma"
import { POST } from "@/app/api/orders/route"
import { setStoreOpen } from "@/lib/orders/service"
import { resetOrders } from "./db"
const body = async (over: object = {}) => ({
  customerName: "Ana", paymentMethod: "PIX", address: "Rua A, 10", lat: -21.05, lng: -49.69, addressInCity: true, pickup: false,
  total: 1, items: [{ productId: (await prisma.product.findFirstOrThrow({ where: { name: "Pizza" } })).id, quantity: 1, extraIds: [], price: 0.01 }], ...over,
})
const post = async (b: unknown) => POST(new Request("http://localhost/api/orders", { method: "POST", body: JSON.stringify(b) }))
beforeEach(resetOrders)
test("loja fechada recusa", async () => {
  const res = await post(await body())
  expect([res.status, (await res.json()).error]).toEqual([409, "Fechado agora"])
})
test("loja aberta: preço do cadastro e número curto", async () => {
  await setStoreOpen(true)
  const res = await post(await body())
  expect(res.status).toBe(201)
  expect(await res.json()).toMatchObject({ number: 1, total: 22, deliveryFee: 5 })
})
test("sem nome é recusado", async () => {
  await setStoreOpen(true)
  expect((await post(await body({ customerName: "" }))).status).toBe(400)
})
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npm test && npm run test:db`
Expected: FAIL.

- [ ] **Step 3: Implementar** o loader, `parsePlace`, a rota e as mudanças nas telas do cliente.

- [ ] **Step 4: Rodar e ver passar**

Run: `npm test && npm run test:db && npx tsc --noEmit`
Expected: PASS.

- [ ] **Step 5: Conferir na mão** (`npm run dev`, celular simulado em 390 × 844)

Com a loja fechada, aparece "Fechado agora". Abra a loja via `curl -X PUT` com o cookie, ou pela Tarefa 11. Pedido de 1 Pizza: o checkout mostra entrega R$ 5,00 e total R$ 22,00. Finalizar abre o WhatsApp com a mensagem em várias linhas e o número `#1`. O pedido aparece em `GET /api/admin/queue`.

- [ ] **Step 6: Commit**

```bash
git add app lib/maps tests
git commit -m "feat: customer link orders go to the queue with server prices and real order number"
```

---

### Tarefa 11: Painel, Fila e "app" na tela de início

**Ajustes aprovados em 29/11/2026 (spec, seção "Ajustes da revisão de UX/UI"). Valem sobre o resto desta tarefa quando houver conflito:**
- **"Pronto" tem volta:** ao tocar, aparece o aviso "#19 pronto · Desfazer" por 10 s; "Desfazer" chama a ação `unready`. Fazer um componente `app/admin/UndoToast.tsx` reutilizável (a Tarefa 12 usa o mesmo).
- **"Pronto" só depois de "Vi a mudança":** com `altered = true` o botão "Pronto" fica desligado, com o texto "Veja a mudança primeiro" (o servidor também recusa com 409).
- **Acréscimos visíveis:** no card, o acréscimo ("+ Bacon") tem o mesmo tamanho de letra do sabor, em branco ou laranja, nunca cinza pequeno.
- Pelo menos 12 px entre "Pronto" e os botões vizinhos.
- **Impressão adiada:** o selo "Não impresso" e o botão "Imprimir" só aparecem quando `PRINTING_ENABLED` (de `lib/config.ts`) é `true`. O `AdminShell` não monta o `PrintAgent`.

**Files:**
- Rewrite: `app/admin/layout.tsx`, que vira componente de servidor: exporta `metadata` com `manifest: "/painel.webmanifest"`, `appleWebApp: { capable: true, title: "Japa Pastel", statusBarStyle: "black-translucent" }` e `themeColor: "#0c0a09"`, e renderiza `<AdminShell>`
- Create: `app/admin/AdminShell.tsx` (cliente). Navegação de baixo, com quatro abas grandes: Fila, Novo, Saída, Histórico; Produtos fica num menu "Mais". Monta o `QueueProvider`, o aviso "Toque para ativar o som" e o espaço do `PrintAgent` (Tarefa 14).
- Create: `app/admin/QueueProvider.tsx`, `app/admin/chime.ts`
- Rewrite: `app/admin/page.tsx` (Fila)
- Create: `app/admin/fila/QueueCard.tsx`, `app/admin/fila/queueView.ts`, `app/admin/fila/StoreToggle.tsx`
- Create: `public/painel.webmanifest` (`name` "Japa Pastel – Painel", `short_name` "Japa Pastel", `start_url` "/admin", `display` "standalone", `background_color` e `theme_color` "#0c0a09", ícones 192 e 512)
- Create: `public/icons/painel-192.png`, `public/icons/painel-512.png`, `public/icons/apple-touch-icon.png` (180 px), gerados com `sips -z` a partir de `public/assets/pastelLogo.jpg`
- Delete: `app/admin/pos/` (o Lançar substitui na Tarefa 12)
- Test: `tests/unit/queueView.test.ts`

**Interfaces:**
- Consumes: `GET /api/admin/queue`, `POST /api/admin/orders/[id]/action`, `PUT /api/admin/store` (Tarefa 9); `QueueOrder`, `LATE_AFTER_MIN`, `QUEUE_POLL_MS`.
- Produces:
  - `QueueProvider` com `useQueue(): { orders: QueueOrder[]; isOpen: boolean; online: boolean; refresh(): Promise<void>; act(id: number, action: OrderAction): Promise<void> }`. Consulta a cada `QUEUE_POLL_MS`, pausa com `document.hidden`, consulta na hora ao voltar (`visibilitychange`), e `online = false` depois de 2 falhas seguidas. `act` atualiza a lista com a resposta, sem esperar a próxima consulta.
  - `type QueueFilter = "all" | "fry" | "ready" | "out"`
  - `filterAndSort(orders: QueueOrder[], filter: QueueFilter): QueueOrder[]`: `fry` = DRAFT + QUEUED; `ready` = READY; `out` = OUT; `all` = os quatro. Ordem: DRAFT, depois QUEUED (fixados com "Fritar agora" primeiro), READY, OUT. Dentro de cada grupo, o mais antigo primeiro.
  - `cardFlags(o: QueueOrder, nowMs: number): { minutes: number; late: boolean; nothingToFry: boolean; missing: ("itens" | "endereço")[] }`
  - `shouldChime(prev: QueueOrder[] | null, next: QueueOrder[]): boolean`: toca se apareceu um pedido novo fora de rascunho, ou se um pedido passou a ter `altered`; na primeira carga (`prev === null`), não toca.
  - `chime.ts`: `unlockAudio(): void` (cria o `AudioContext` no primeiro toque) e `playChime(): void` (dois bipes com `OscillatorNode`, sem arquivo de áudio)

Card (ver `docs/superpowers/specs/mockups/fila.html`):
- número grande; minutos de espera (vermelho a partir de 20); sabores com acréscimos em letra grande; bairro, endereço e pagamento; selos "PELO LINK", "PAGO", "RETIRADA", "Confirmar endereço", "Não impresso", "Nada para fritar" e "Sem pagamento" (em READY ou OUT sem forma de pagamento);
- **Rascunho**: borda tracejada e "Falta: endereço".
- **ALTERADO**: borda amarela, "Mudou às 19:38: +1 Carne moída" e o botão **"Vi a mudança"**.
- **Botões por etapa:**

  | Etapa | Botões |
  |---|---|
  | QUEUED | **Pronto**, Fritar agora |
  | READY | **Voltar para a fila**; na retirada, **Retirado** |
  | OUT | **Não saiu** |
  | Todas | Editar, que abre `/admin/pedido/[id]`; Imprimir (ação `reprint`); Cancelar, com confirmação |

- **Topo da Fila:** interruptor "Loja aberta / fechada", filtros Tudo/Fritar/Prontos/Na rua, faixa "N prontos → Sair para entregar" e botão grande fixo "Novo pedido". Sem conexão, uma faixa vermelha "Sem conexão – tentando de novo".

- [ ] **Step 1: Escrever os testes que falham**

```ts
// tests/unit/queueView.test.ts
import { expect, test } from "vitest"
import { cardFlags, filterAndSort, shouldChime } from "@/app/admin/fila/queueView"
import type { QueueOrder } from "@/lib/orders/types"

const o = (over: Partial<QueueOrder>): QueueOrder => ({
  id: 1, number: 1, stage: "QUEUED", source: "PANEL", createdAt: "2026-10-27T23:00:00.000Z", customerName: null, customerPhone: null,
  pickup: false, address: "Rua A, 1", neighborhood: null, lat: null, lng: null, addressNeedsCheck: false, note: null, paymentMethod: null,
  changeFor: null, paid: false, subtotal: 15, deliveryFee: 5, total: 20, pinned: false, printed: true, altered: false, everChanged: false,
  lastChange: null, items: [{ productId: 1, name: "Bauru", quantity: 1, extraIds: [], extras: [], fryable: true, lineTotal: 15 }], ...over,
})

test("rascunho no topo, fixado antes dos outros, prontos depois", () => {
  const list = [
    o({ id: 1, createdAt: "2026-10-27T22:00:00.000Z" }),
    o({ id: 2, pinned: true, createdAt: "2026-10-27T22:30:00.000Z" }),
    o({ id: 3, stage: "READY", createdAt: "2026-10-27T21:00:00.000Z" }),
    o({ id: 4, stage: "DRAFT", createdAt: "2026-10-27T22:40:00.000Z" }),
  ]
  expect(filterAndSort(list, "all").map((x) => x.id)).toEqual([4, 2, 1, 3])
  expect(filterAndSort(list, "fry").map((x) => x.id)).toEqual([4, 2, 1])
})
test("vermelho a partir de 20 minutos", () => {
  const created = Date.parse("2026-10-27T23:00:00.000Z")
  expect(cardFlags(o({}), created + 19 * 60e3).late).toBe(false)
  expect(cardFlags(o({}), created + 20 * 60e3)).toMatchObject({ minutes: 20, late: true })
})
test("só bebida não tem o que fritar", () => {
  expect(cardFlags(o({ items: [{ productId: 2, name: "Coca-Cola 2 L", quantity: 1, extraIds: [], extras: [], fryable: false, lineTotal: 15 }] }), 0).nothingToFry).toBe(true)
})
test("rascunho mostra o que falta", () => expect(cardFlags(o({ stage: "DRAFT", address: null }), 0).missing).toEqual(["endereço"]))
test("som: pedido novo sim, primeira carga não, rascunho não", () => {
  expect(shouldChime(null, [o({ id: 1 })])).toBe(false)
  expect(shouldChime([o({ id: 1 })], [o({ id: 1 }), o({ id: 2 })])).toBe(true)
  expect(shouldChime([o({ id: 1 })], [o({ id: 1 }), o({ id: 2, stage: "DRAFT" })])).toBe(false)
  expect(shouldChime([o({ id: 1 })], [o({ id: 1, altered: true })])).toBe(true)
})
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx vitest run tests/unit/queueView.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implementar** `queueView.ts`, depois provider, chime, shell, layout, card, Fila, manifesto e ícones.

- [ ] **Step 4: Rodar e ver passar**

Run: `npm test && npx tsc --noEmit`
Expected: PASS.

- [ ] **Step 5: Conferir no navegador** (`npm run dev`, 390 × 844, logado)

Criar 3 pedidos via `curl` ou pelo link. Conferir:
- a Fila mostra os 3 em até 3 s, e um pedido novo toca o som (depois de tocar em "ativar som");
- "Pronto" e depois "Voltar para a fila" funcionam;
- "Fritar agora" sobe o card;
- o interruptor da loja muda o cardápio público;
- desligar o servidor mostra "Sem conexão".

Abrir `/painel.webmanifest` e conferir os ícones. Tirar print da Fila e comparar com `mockups/fila.html`.

- [ ] **Step 6: Commit**

```bash
git add app/admin public/painel.webmanifest public/icons tests/unit
git commit -m "feat: shared live queue screen, panel shell and home-screen app manifest"
```

---

### Tarefa 12: Lançar pedido (novo e editar)

**Ajustes aprovados em 29/11/2026 (spec, seção "Ajustes da revisão de UX/UI"). Valem sobre o resto desta tarefa quando houver conflito:**
- **Sem pedido em dobro:** o botão fica desligado enquanto grava. Depois de gravar um pedido **novo**, a tela volta para `/admin` e mostra "Pedido #23 na fila · Desfazer" por 10 s (o `UndoToast` da Tarefa 11); "Desfazer" chama a ação `cancel` nesse pedido.
- **Rodapé sempre à vista:** o rodapé fixo com o total e o botão continua visível com o teclado do iPhone aberto, e mostra "Falta: endereço" (ou "Falta: sabores") quando incompleto.
- **Busca com apelidos** (o `matchesQuery` da Tarefa 5 já faz).
- **Abas de categoria cabem em 375 px** de largura, com Bebidas à vista, sem rolar para o lado.
- **Cliente:** dois campos, "Telefone" (`type="tel"`) e "Nome" (teclado normal de texto).
- O campo **Observação** aparece sempre.

**Files:**
- Create: `app/admin/pedido/novo/page.tsx`, `app/admin/pedido/[id]/page.tsx` (servidor: `loadCatalog()` e, no editar, o pedido via `toQueueOrder`, convertido com `fromQueueOrder`)
- Create: `app/admin/pedido/OrderForm.tsx` (cliente), `app/admin/pedido/orderFormState.ts`, `app/admin/pedido/FlavorGrid.tsx`, `app/admin/pedido/OrderLines.tsx`
- Test: `tests/unit/orderFormState.test.ts`

**Interfaces:**
- Consumes: `CatalogProduct`, `CatalogExtra` (Tarefa 7); `priceOrder`, `changeToBring` (Tarefa 3); `matchesQuery` (Tarefa 5); `AddressAutocomplete` com `onSelect(ParsedAddress)` (Tarefa 10); `POST /api/admin/orders`, `PATCH /api/admin/orders/[id]`, `GET /api/admin/customers` (Tarefa 9).
- Produces:
  - `type FormLine = { key: string; productId: number; quantity: number; extraIds: number[] }`, com `key` = `"<productId>:<extraIds ordenados, separados por vírgula>"`
  - `type FormState = { lines: FormLine[]; customerName: string; customerPhone: string; pickup: boolean; addressText: string; place: ParsedAddress | null; note: string; paymentMethod: PaymentMethod | null; changeFor: number | null; paid: boolean }`
  - `type FormAction = { type: "bump"; productId: number; delta: 1 | -1 } | { type: "lineQty"; key: string; delta: 1 | -1 } | { type: "toggleExtra"; key: string; extraId: number } | { type: "set"; patch: Partial<FormState> } | { type: "useCustomer"; customer: { name: string | null; address: string; neighborhood: string | null; lat: number | null; lng: number | null } }`
  - `formReducer(state: FormState, action: FormAction): FormState`
    - `bump` mexe na linha sem acréscimo daquele produto.
    - `toggleExtra` numa linha com mais de 1 unidade separa **uma** unidade numa linha nova com o acréscimo trocado, juntando com uma linha igual se ela já existir.
    - Quantidade 0 remove a linha.
  - `formStatus(state: FormState, catalog: Catalog, editing: Stage | null): { subtotal: number; deliveryFee: number; total: number; change: number | null; missing: ("sabores" | "endereço")[]; label: string }`. `label` = "Mandar pra fila" quando completo e novo; "Guardar como rascunho" quando falta algo; "Salvar" ao editar um pedido que já estava na fila.
  - `fromQueueOrder(o: QueueOrder): FormState` (para o editar; com `lat`, monta `place` com `inCity: !o.addressNeedsCheck`)
  - `toOrderInput(state: FormState): OrderInput`: com `place`, usa `place.formattedAddress`, os dados de mapa e o bairro dele. Sem `place`, usa `addressText`, com `lat`/`lng` `null` e `addressInCity` `false`.

Tela (ver `docs/superpowers/specs/mockups/lancar.html`, que já tem a grade, as abas, a busca e a lista "No pedido" funcionando):
- **Cliente** opcional. Ao sair do campo de telefone, busca `GET /api/admin/customers` e, se achar, oferece "Usar: Ana · Rua A, 10".
- **Sabores:**
  - grade dos Salgados (linhas por `gridRow`, colunas por `gridCol`, com o número de unidades em cada casa);
  - abas Especial, Gourmet, Doce e Bebidas;
  - busca sem acento.
- **No pedido:** "–", "+" e "Turbinar" (mostra os acréscimos só se `allowExtras`).
- **Entrega ou retirada**, endereço com sugestão, observação.
- **Pagamento:** Pix (e "Pago"), Dinheiro (troco: sem troco, R$ 20, R$ 50, R$ 100, outro) ou Cartão.
- **Rodapé fixo** com o total, a taxa e o botão de `label`.
- **Ao gravar**, volta para `/admin` com a mensagem "Pedido #23 na fila" ou "Rascunho #23 guardado".
- **Editando um pedido que saiu (OUT)**, a parte de itens e endereço fica travada, com o aviso "Pedido já saiu: só pagamento e observação".

- [ ] **Step 1: Escrever os testes que falham**

```ts
// tests/unit/orderFormState.test.ts
import { expect, test } from "vitest"
import { formReducer, formStatus, toOrderInput, type FormState } from "@/app/admin/pedido/orderFormState"

const catalog = {
  products: [
    { id: 1, name: "Frango c/ Catupiry", price: 17, description: null, image: null, categorySlug: "salgados", categoryName: "Salgados", allowExtras: true, gridRow: "Frango", gridCol: 3 },
    { id: 2, name: "Coca-Cola lata 350 ml", price: 6, description: null, image: null, categorySlug: "bebidas", categoryName: "Bebidas", allowExtras: false, gridRow: null, gridCol: null },
  ],
  extras: [{ id: 9, name: "Bacon", price: 4 }],
}
const empty: FormState = { lines: [], customerName: "", customerPhone: "", pickup: false, addressText: "", place: null, note: "", paymentMethod: null, changeFor: null, paid: false }
const run = (...actions: Parameters<typeof formReducer>[1][]) => actions.reduce(formReducer, empty)

test("dois toques na mesma casa = 2 unidades", () => {
  expect(run({ type: "bump", productId: 1, delta: 1 }, { type: "bump", productId: 1, delta: 1 }).lines).toEqual([{ key: "1:", productId: 1, quantity: 2, extraIds: [] }])
})
test("turbinar separa uma unidade e desfazer junta de novo", () => {
  const s = run({ type: "bump", productId: 1, delta: 1 }, { type: "bump", productId: 1, delta: 1 }, { type: "toggleExtra", key: "1:", extraId: 9 })
  expect(s.lines).toEqual([{ key: "1:", productId: 1, quantity: 1, extraIds: [] }, { key: "1:9", productId: 1, quantity: 1, extraIds: [9] }])
  expect(formReducer(s, { type: "toggleExtra", key: "1:9", extraId: 9 }).lines).toEqual([{ key: "1:", productId: 1, quantity: 2, extraIds: [] }])
})
test("sem endereço: guardar como rascunho", () => {
  expect(formStatus(run({ type: "bump", productId: 1, delta: 1 }), catalog, null)).toMatchObject({ missing: ["endereço"], label: "Guardar como rascunho", subtotal: 17, deliveryFee: 5, total: 22 })
})
test("completo e acima de 30: mandar pra fila, sem taxa", () => {
  const s = formReducer(run({ type: "bump", productId: 1, delta: 1 }, { type: "bump", productId: 1, delta: 1 }), { type: "set", patch: { addressText: "Rua A, 10" } })
  expect(formStatus(s, catalog, null)).toMatchObject({ missing: [], label: "Mandar pra fila", deliveryFee: 0, total: 34 })
})
test("troco", () => {
  const s = formReducer(run({ type: "bump", productId: 2, delta: 1 }), { type: "set", patch: { pickup: true, paymentMethod: "DINHEIRO", changeFor: 20 } })
  expect(formStatus(s, catalog, null).change).toBe(14)
})
test("endereço digitado sem sugestão vai sem ponto no mapa", () => {
  const s = formReducer(run({ type: "bump", productId: 1, delta: 1 }), { type: "set", patch: { addressText: "Rua A, 10" } })
  expect(toOrderInput(s)).toMatchObject({ address: "Rua A, 10", lat: null, lng: null, addressInCity: false, items: [{ productId: 1, quantity: 1, extraIds: [] }] })
})
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx vitest run tests/unit/orderFormState.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implementar** `orderFormState.ts`, depois as páginas e os componentes.

- [ ] **Step 4: Rodar e ver passar**

Run: `npm test && npx tsc --noEmit`
Expected: PASS.

- [ ] **Step 5: Conferir no navegador** (390 × 844)

**Pedido típico, cronometrado.** Lançar "1 Mussarela, 2 Frango, Rua X 123, Pix" em uns 15 s. Ele aparece na Fila como QUEUED com total R$ 45,00 (15 + 2 × 15, sem taxa).

**Rascunho e edição:**
- Sem endereço, o botão muda para "Guardar como rascunho" e o card aparece tracejado.
- Editar o rascunho e pôr o endereço manda para a fila.
- Editar um pedido READY trocando um sabor faz ele voltar a QUEUED com ALTERADO.

Comparar com `mockups/lancar.html`.

- [ ] **Step 6: Commit**

```bash
git add app/admin/pedido tests/unit
git commit -m "feat: fast order entry with flavor grid, extras per pastel, drafts and editing"
```

---

### Tarefa 13: Saída para entrega com mapa

**Ajustes aprovados em 29/11/2026 (spec, seção "Ajustes da revisão de UX/UI"). Valem sobre o resto desta tarefa quando houver conflito:**
- `dispatchList(orders, selected, nowMs: number)` ganha o terceiro parâmetro. `DispatchRow` ganha `late: boolean` e `minutes: number` (minutos desde `createdAt`, nunca negativo; `late` a partir de `LATE_AFTER_MIN`). Entre os não selecionados, **os atrasados vêm primeiro** (mais antigo primeiro), e só depois os outros, pela regra de distância. Sem seleção a ordem continua a do mais antigo para o mais novo. Nos três testes já escritos, passar `Date.parse("2026-10-27T21:15:00.000Z")` como `nowMs` em `dispatchList`. Teste a acrescentar:

```ts
test("atrasado sobe para o topo dos outros, mesmo longe", () => {
  const now = Date.parse("2026-10-27T21:35:00.000Z") // o #16 espera há 25 min, o #20 há 5
  const rows = dispatchList([a, b, c, d], [15], now)
  expect(rows.map((r) => r.order.number)).toEqual([15, 16, 20, 21])
  expect(rows[1]).toMatchObject({ late: true, minutes: 25 })
})
```
- A linha atrasada mostra a etiqueta vermelha forte **"ATRASADO 26 min"**.
- A linha inteira da lista marca e desmarca. Marcadores do mapa com área de toque de 44 px ou mais.
- O rodapé diz **"levar R$ 20 de troco"** (com `formatBRL` sem os centavos quando forem zero), em vez de "troco R$ 20,00".
- Em "Na rua", o botão de aviso de cada pedido se chama **"Avisar #15"**.

**Files:**
- Create: `app/admin/saida/page.tsx` (cliente), `app/admin/saida/SaidaMap.tsx`, `app/admin/saida/dispatch.ts`
- Test: `tests/unit/dispatch.test.ts`

**Interfaces:**
- Consumes: `useQueue` (Tarefa 11); `useMapsLoader` (Tarefa 10); `distanceMeters`, `formatDistance`, `waLink`, `onTheWayMessage` (Tarefa 5); `changeToBring`; `POST /api/admin/dispatch` e ações `undispatch` e `deliver`; `SHOP_LOCATION`.
- Produces:
  - `type DispatchRow = { order: QueueOrder; selectable: boolean; distanceLabel: string | null; nearOf: number | null }`
  - `dispatchList(orders: QueueOrder[], selected: number[]): DispatchRow[]`:
    - entram os pedidos de entrega (não retirada) em QUEUED ou READY; só READY é marcável;
    - sem seleção, a ordem é do mais antigo para o mais novo;
    - com seleção, os selecionados vêm primeiro (mais antigo primeiro, sem distância), e os não selecionados vão por distância até o selecionado mais próximo, e `distanceLabel` vira, por exemplo, `"300 m"`, com `nearOf` = número desse selecionado;
    - pedidos sem coordenada vão para o fim, com `distanceLabel` `null`.
  - `selectionSummary(orders: QueueOrder[]): { count: number; changeTotal: number; needsCardMachine: boolean }`: troco somado com `changeToBring`; maquininha quando algum pedido é `CARTAO` e não está pago.
  - `mapsLink(o: QueueOrder): string`: `https://www.google.com/maps/search/?api=1&query=<lat>,<lng>`, ou o endereço codificado quando falta ponto.

Tela (ver `docs/superpowers/specs/mockups/saida.html`):
- **Mapa** (`GoogleMap` com centro em `SHOP_LOCATION`, zoom 14, sem controles extras) com a pastelaria e um marcador numerado por pedido:
  - laranja: marcado;
  - azul: pronto;
  - tracejado: na cozinha;
  - anel vermelho: espera de 20 min ou mais.
- **Toque** no marcador ou na linha marca e desmarca.
- **Lista** com as seções "Vai levar" e "Os outros, do mais perto ao mais longe".
- **Rodapé:** "Levando #15 e #18", o troco total, "levar maquininha" e o botão **"Saí com N pedidos"** (`POST /api/admin/dispatch`).
- **Seção "Na rua"** (pedidos OUT), com três botões por pedido:
  - **Avisar cliente**, que abre `waLink(customerPhone, onTheWayMessage(...))`;
  - **Abrir no Maps**;
  - **Entregue**.
  Mais "Não saiu", para desfazer.
- **Sem a chave do Google ou com erro de carregamento**, a lista funciona sozinha e o mapa mostra "Mapa indisponível".

- [ ] **Step 1: Escrever os testes que falham**

```ts
// tests/unit/dispatch.test.ts
import { expect, test } from "vitest"
import { dispatchList, selectionSummary } from "@/app/admin/saida/dispatch"
import type { QueueOrder } from "@/lib/orders/types"
const o = (over: Partial<QueueOrder>) => ({
  id: 1, number: 1, stage: "READY", source: "PANEL", createdAt: "2026-10-27T22:00:00.000Z", customerName: null, customerPhone: null,
  pickup: false, address: "Rua", neighborhood: null, lat: -21.05, lng: -49.69, addressNeedsCheck: false, note: null, paymentMethod: "PIX",
  changeFor: null, paid: false, subtotal: 30, deliveryFee: 0, total: 30, pinned: false, printed: true, altered: false, everChanged: false,
  lastChange: null, items: [], ...over,
}) as QueueOrder

const a = o({ id: 15, number: 15, createdAt: "2026-10-27T21:00:00.000Z", lat: -21.040, lng: -49.680 })
const b = o({ id: 16, number: 16, createdAt: "2026-10-27T21:10:00.000Z", lat: -21.060, lng: -49.710 })
const c = o({ id: 20, number: 20, stage: "QUEUED", createdAt: "2026-10-27T21:30:00.000Z", lat: -21.0405, lng: -49.6820 })
const d = o({ id: 21, number: 21, lat: null, lng: null, addressNeedsCheck: true })
const pick = o({ id: 30, number: 30, pickup: true })

test("sem seleção: mais antigo primeiro, retirada fora", () => {
  expect(dispatchList([b, a, c, d, pick], []).map((r) => r.order.number)).toEqual([15, 16, 20, 21])
})
test("com seleção: o que está na cozinha perto do #15 vem antes do pronto do outro lado; sem ponto vai pro fim", () => {
  const rows = dispatchList([a, b, c, d], [15])
  expect(rows.map((r) => r.order.number)).toEqual([15, 20, 16, 21])
  expect(rows[1]).toMatchObject({ selectable: false, nearOf: 15 })
  expect(rows[3].distanceLabel).toBeNull()
})
test("troco e maquininha", () => {
  expect(selectionSummary([o({ paymentMethod: "DINHEIRO", total: 30, changeFor: 50 }), o({ paymentMethod: "CARTAO" })]))
    .toEqual({ count: 2, changeTotal: 20, needsCardMachine: true })
})
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx vitest run tests/unit/dispatch.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implementar** `dispatch.ts`, depois a página e o mapa. Marcadores numerados com `MarkerF` e `label`, ou `OverlayViewF` com um círculo em HTML.

- [ ] **Step 4: Rodar e ver passar**

Run: `npm test && npx tsc --noEmit`
Expected: PASS.

- [ ] **Step 5: Conferir no navegador** (390 × 844)

Com 4 pedidos prontos em bairros diferentes, conferir:
- marcar um reordena a lista por distância;
- o rodapé soma o troco;
- "Saí com 2 pedidos" muda os dois para "Na rua";
- "Avisar cliente" abre o WhatsApp com a mensagem;
- "Entregue" tira o pedido da tela.

Comparar com `mockups/saida.html`.

- [ ] **Step 6: Commit**

```bash
git add app/admin/saida tests/unit
git commit -m "feat: dispatch screen with map, free selection, change total and on-the-way messages"
```

---

### Tarefa 14: Impressão automática pelo Bluetooth

**Adiada (29/11/2026):** a forma de imprimir está em aberto. Quando for feita: o cupom de pedido alterado começa com `ALTERADO` (big), depois `JOGUE FORA O CUPOM ANTERIOR` e o resumo da última mudança em letra grande e maiúscula ("+1 CARNE MOÍDA"); e `PRINTING_ENABLED` vira `true`.

Depende do resultado da Tarefa 2. Se o teste mostrou que não imprime, faça só o Step 1 e o badge "Não impresso" (já existe) e pule para o commit.

**Files:**
- Create: `lib/printing/config.ts` (valores anotados em `docs/superpowers/notes/2026-10-impressora.md`), `lib/printing/receipt.ts`, `lib/printing/escpos.ts`, `lib/printing/pickToPrint.ts`, `lib/printing/bluetooth.ts`
- Create: `app/admin/PrintAgent.tsx` (montado no `AdminShell`)
- Test: `tests/unit/receipt.test.ts`, `tests/unit/escpos.test.ts`, `tests/unit/pickToPrint.test.ts`

**Interfaces:**
- Consumes: `useQueue().orders` e `act` (Tarefa 11); `formatBRL`, `changeToBring`.
- Produces:
  - `type PrinterConfig = { serviceUuid: string; characteristicUuid: string; codePage: "cp860" | "cp1252" | "ascii"; codePageNumber: number; chunkSize: number }`, com `PRINTER: PrinterConfig`
  - `type ReceiptLine = { text: string; size?: "normal" | "big"; bold?: boolean; align?: "left" | "center" }`
  - `buildReceipt(o: QueueOrder): ReceiptLine[]` (hora do pedido = `createdAt` no fuso de São Paulo)
  - `wrap(text: string, width: number): string[]` (58 mm = 32 colunas)
  - `encodeText(text: string, codePage: PrinterConfig["codePage"]): Uint8Array`
  - `renderEscPos(lines: ReceiptLine[], cfg: PrinterConfig): Uint8Array`: começa com `ESC @` (1B 40) e `ESC t n`; "big" usa `GS ! 0x11`; negrito `ESC E`; alinhamento `ESC a`; termina com `ESC d 4` (sem corte)
  - `pickToPrint(orders: QueueOrder[], failed: Set<number>): QueueOrder[]`: QUEUED, READY ou OUT com `printed = false`, fora os que falharam, por `number` crescente
  - `bluetooth.ts` (só navegador): `connectPrinter(cfg): Promise<void>` (abre o seletor), `reconnectPrinter(cfg): Promise<boolean>` (usa o `device` guardado no módulo, ou `navigator.bluetooth.getDevices()` se existir), `printBytes(bytes: Uint8Array, cfg): Promise<void>` (pedaços de `chunkSize`, `writeValueWithoutResponse` quando houver, 20 ms entre pedaços) e `printerState(): "off" | "connecting" | "on"`

Cupom (de cima para baixo, como `ReceiptLine`):
1. `ALTERADO` (big, centro), se `everChanged`.
2. `JAPA PASTEL` (centro).
3. `#<número>` (big, centro).
4. Hora do pedido (HH:MM).
5. `RETIRADA NO BALCÃO` ou nome do cliente.
6. Cada item: `<qtd>x <nome>`, com `   + <acréscimos>` embaixo.
7. `Obs.: <nota>`.
8. Endereço e bairro.
9. `Entrega: R$ 5,00` (se houver taxa) e `TOTAL: R$ 20,00` (bold).
10. Pagamento: `Pix`, `Pix – PAGO`, `Cartão – levar maquininha` ou `Dinheiro – levar troco R$ 30,00`.

Agente de impressão:
- Ativo só no celular marcado "Este celular imprime" (`localStorage` `jp_printer = "1"`, com o botão no topo do painel: "Conectar impressora", "Impressora conectada" ou "Reconectando…").
- A cada mudança em `orders`, imprime em sequência o que `pickToPrint` devolver e chama `act(id, "printed")` depois de cada sucesso.
- Uma falha põe o id em `failed` e mostra "Não imprimiu o #23 – tocar para tentar de novo". Só o toque, ou um "Imprimir" (ação `reprint`), tira o id de `failed`.
- Ao voltar para a tela (`visibilitychange`), chama `reconnectPrinter` antes de imprimir.
- Enquanto conectado, pede `navigator.wakeLock.request("screen")` (com try/catch) para a tela não bloquear.

- [ ] **Step 1: Escrever os testes que falham**

```ts
// tests/unit/escpos.test.ts
import { expect, test } from "vitest"
import { encodeText, renderEscPos, wrap } from "@/lib/printing/escpos"
test("cp860", () => expect([...encodeText("ação Ç É", "cp860")]).toEqual([0x61, 0x87, 0x84, 0x6f, 0x20, 0x80, 0x20, 0x90]))
test("cp1252", () => expect([...encodeText("ação", "cp1252")]).toEqual([0x61, 0xe7, 0xe3, 0x6f]))
test("ascii tira acento e troca emoji por nada", () => expect(new TextDecoder().decode(encodeText("Pão 🛵", "ascii"))).toBe("Pao "))
test("quebra em 32 colunas sem cortar palavra", () => expect(wrap("Rua Sete de Setembro, 1234 - Jardim América", 32)).toEqual(["Rua Sete de Setembro, 1234 -", "Jardim América"]))
test("começa inicializando e escolhendo a tabela", () => {
  const bytes = renderEscPos([{ text: "a" }], { serviceUuid: "", characteristicUuid: "", codePage: "cp860", codePageNumber: 3, chunkSize: 100 })
  expect([...bytes.slice(0, 5)]).toEqual([0x1b, 0x40, 0x1b, 0x74, 3])
})
```

```ts
// tests/unit/receipt.test.ts
import { expect, test } from "vitest"
import { buildReceipt } from "@/lib/printing/receipt"
// use a mesma fábrica `o()` de QueueOrder dos testes da Tarefa 11 (mover para tests/unit/fixtures.ts)
import { o } from "./fixtures"
const texts = (lines: { text: string }[]) => lines.map((l) => l.text)
test("pedido alterado começa com ALTERADO e mostra o número grande", () => {
  const lines = buildReceipt(o({ number: 18, everChanged: true }))
  expect(lines[0]).toMatchObject({ text: "ALTERADO", size: "big" })
  expect(lines).toContainEqual(expect.objectContaining({ text: "#18", size: "big" }))
})
test("itens, acréscimos e troco", () => {
  const t = texts(buildReceipt(o({ paymentMethod: "DINHEIRO", total: 20, changeFor: 50, items: [{ productId: 3, name: "Frango c/ Catupiry", quantity: 2, extraIds: [9], extras: ["Bacon"], fryable: true, lineTotal: 42 }] })))
  expect(t).toEqual(expect.arrayContaining(["2x Frango c/ Catupiry", "   + Bacon", "Dinheiro – levar troco R$ 30,00"]))
})
test("retirada e pago", () => {
  expect(texts(buildReceipt(o({ pickup: true, paymentMethod: "PIX", paid: true })))).toEqual(expect.arrayContaining(["RETIRADA NO BALCÃO", "Pix – PAGO"]))
})
```

```ts
// tests/unit/pickToPrint.test.ts
import { expect, test } from "vitest"
import { pickToPrint } from "@/lib/printing/pickToPrint"
import { o } from "./fixtures"
test("só o que entrou na fila e não foi impresso, em ordem; falha não repete sozinha", () => {
  const list = [
    o({ id: 3, number: 3, printed: false }),
    o({ id: 1, number: 1, printed: false, stage: "READY" }),
    o({ id: 2, number: 2, printed: false, stage: "DRAFT" }),
    o({ id: 4, number: 4, printed: true }),
    o({ id: 5, number: 5, printed: false, stage: "CANCELED" }),
    o({ id: 6, number: 6, printed: false }),
  ]
  expect(pickToPrint(list, new Set([6])).map((x) => x.id)).toEqual([1, 3])
})
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npm test`
Expected: FAIL.

- [ ] **Step 3: Implementar** `escpos.ts`, `receipt.ts`, `pickToPrint.ts`, `config.ts`, depois `bluetooth.ts` e `PrintAgent.tsx`. Mover a fábrica `o()` para `tests/unit/fixtures.ts` e usá-la também em `queueView.test.ts`.

Se a Tarefa 2 anotou "só imagem", acrescentar `renderRaster(lines: ReceiptLine[]): Uint8Array`: desenha num `OffscreenCanvas` de 384 px, aplica limiar 128 e gera `GS v 0`. O agente usa esse renderizador em vez de `renderEscPos`.

- [ ] **Step 4: Rodar e ver passar**

Run: `npm test && npx tsc --noEmit`
Expected: PASS.

- [ ] **Step 5: Teste de verdade com o Felipe** (prévia na Vercel, com o OK dele para o push)

No Bluefy, entrar no painel, marcar "Este celular imprime" e conectar. Conferir:
1. Pedido lançado nesse celular sai impresso em uns 2 s.
2. Pedido lançado em outro celular sai em até 5 s.
3. Pedido pelo link sai sozinho.
4. Ir ao WhatsApp, lançar um pedido em outro celular e voltar: o cupom sai ao voltar.
5. Desligar a impressora e lançar um pedido: aparece "Não imprimiu" e o fluxo continua. Religar e tocar "tentar de novo": imprime.
6. Editar os itens de um pedido impresso: sai um cupom com ALTERADO.

- [ ] **Step 6: Commit**

```bash
git add lib/printing app/admin tests/unit
git commit -m "feat: automatic bluetooth receipt printing from the printer phone"
```

---

### Tarefa 15: Histórico e limpeza das telas antigas

**Files:**
- Create: `app/admin/historico/page.tsx`: a lista atual do painel adaptada; usa `app/admin/components/DateFilter.tsx`
- Delete: `app/admin/orders/` (impressão e edição antigas), `app/admin/components/OrderActions.tsx`, `app/admin/components/OrderEditForm.tsx`, `app/admin/components/PrintControl.tsx`
- Modify: `app/admin/products`, `app/admin/categories` e `app/admin/extras`, só no visual, para combinar com o painel escuro (sem mudar o comportamento). Incluir os campos `gridRow`/`gridCol` no formulário de produto.
- Test: `tests/integration/history.test.ts`

**Interfaces:**
- Produces: `listHistory(range: { from: Date; to: Date }): Promise<{ orders: QueueOrder[]; total: number; count: number }>` em `lib/orders/queue.ts`. Inclui todas as etapas; `total` soma só DELIVERED e PICKED_UP.

Tela: o período padrão é o dia de trabalho atual (das 6h até as 6h do dia seguinte). Cada linha mostra número, hora, cliente, total, etapa em português ("Entregue", "Retirado", "Cancelado", "Na rua"...) e abre `/admin/pedido/[id]`. O topo mostra "Total do período" e a quantidade de pedidos.

- [ ] **Step 1: Escrever o teste que falha**

```ts
// tests/integration/history.test.ts
import { beforeEach, expect, test } from "vitest"
import prisma from "@/lib/prisma"
import { createOrder, applyOrderAction, dispatchOrders } from "@/lib/orders/service"
import { listHistory } from "@/lib/orders/queue"
import { resetOrders } from "./db"
beforeEach(resetOrders)
test("total do período soma só entregues e retirados", async () => {
  const now = new Date("2026-10-27T20:00:00-03:00")
  const productId = (await prisma.product.findFirstOrThrow({ where: { name: "Palmito" } })).id // 16
  const base = { customerName: null, customerPhone: null, address: "Rua A", neighborhood: null, lat: null, lng: null, addressInCity: false, note: null, paymentMethod: null, changeFor: null, paid: false, items: [{ productId, quantity: 1, extraIds: [] }] }
  const delivered = await createOrder({ ...base, pickup: false }, { source: "PANEL", now })
  await applyOrderAction(delivered.id, "ready", { now }); await dispatchOrders([delivered.id], { now }); await applyOrderAction(delivered.id, "deliver", { now })
  const canceled = await createOrder({ ...base, pickup: true }, { source: "PANEL", now })
  await applyOrderAction(canceled.id, "cancel", { now })
  const h = await listHistory({ from: new Date("2026-10-27T06:00:00-03:00"), to: new Date("2026-10-28T06:00:00-03:00") })
  expect({ count: h.count, total: h.total }).toEqual({ count: 2, total: 21 })
})
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npm run test:db`
Expected: FAIL, `listHistory` inexistente.

- [ ] **Step 3: Implementar** `listHistory`, a página, a limpeza e o ajuste visual.

- [ ] **Step 4: Rodar e ver passar**

Run: `npm test && npm run test:db && npx tsc --noEmit && npm run lint`
Expected: PASS, e nenhum arquivo importa mais os componentes apagados.

- [ ] **Step 5: Commit**

```bash
git add -A app lib tests
git commit -m "feat: order history by business day and removal of old POS and print screens"
```

---

### Tarefa 16: Publicação

**Adiada (29/11/2026):** só com o "pode" do Felipe.

Tudo aqui mexe em coisa externa: cada passo marcado com ⚠️ espera o "pode" do Felipe no chat.

**Files:**
- Modify: `package.json` (`"postinstall": "prisma generate"`, `"build": "prisma migrate deploy && next build"`)
- Create: `docs/superpowers/notes/whatsapp-business.md` (textos prontos: saudação com o link e "mande sabores, quantidades, endereço e forma de pagamento"; ausência com o horário de quinta a domingo, das 18h às 23h; respostas rápidas `/endereco`, `/pagamento`, `/troco`)
- Create: `docs/superpowers/notes/instalacao-iphone.md` (passo a passo: Safari → Compartilhar → Adicionar à Tela de Início; no celular que imprime, Bluefy, login e "Este celular imprime"; tocar em "ativar som" no começo do turno)
- Delete: `public/teste-impressora.html`

- [ ] **Step 1: Banco na nuvem** ⚠️. Criar o projeto grátis no Neon (região São Paulo, se houver) e anotar a URL com pool (`DATABASE_URL`) e a direta (`DIRECT_URL`).
- [ ] **Step 2: Chave do Google** ⚠️. No Google Cloud do projeto atual, restringir `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` ao domínio da Vercel e a `localhost`, e confirmar que "Maps JavaScript API" e "Places API" estão ligadas e dentro da cota grátis.
- [ ] **Step 3: Variáveis na Vercel** ⚠️. Criar `DATABASE_URL`, `DIRECT_URL`, `ADMIN_PASSWORD` (escolhida pelo Felipe), `SESSION_SECRET` (`openssl rand -base64 32`) e `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`, e apagar `NEXT_PUBLIC_ADMIN_PASSWORD`.
- [ ] **Step 4: Juntar na `main`** ⚠️. `git checkout main && git merge --no-ff feat/local-dev && git push -u origin main`. A Vercel publica, e o build roda as migrações.
- [ ] **Step 5: Cardápio no banco da nuvem** ⚠️. `DATABASE_URL=<neon> npx prisma db seed`. O seed recusa se já existir pedido.
- [ ] **Step 6: Conferência no iPhone** (`cardapio-xi-sage.vercel.app`)
  - [ ] login pelo Safari;
  - [ ] ícone na tela de início abre em tela cheia na Fila;
  - [ ] loja aberta;
  - [ ] pedido pelo link chega com som;
  - [ ] lançar, ficar pronto e sair para entrega funcionam;
  - [ ] Bluefy imprime sozinho;
  - [ ] histórico mostra o total.
- [ ] **Step 7: Lembrete da hospedagem** (do spec). O plano grátis da Vercel não permite uso comercial. Antes do uso de verdade, o Felipe decide entre um serviço grátis que permita uso comercial e o Vercel Pro (uns US$ 20 por mês).
- [ ] **Step 8: Commit**

```bash
git add package.json docs/superpowers/notes public
git commit -m "chore: production build with migrations, setup notes and removal of printer test page"
```
