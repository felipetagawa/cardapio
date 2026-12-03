# Pedido por voz: plano de implementação

> **Para agentes:** SUB-SKILL OBRIGATÓRIA: superpowers:executing-plans. Os passos usam caixas de seleção (`- [ ]`).

**Objetivo:** gravar um pedido falado em "Lançar pedido". O Gemini entende o áudio, o servidor confere tudo contra o cardápio e o formulário é preenchido sem mandar o pedido sozinho.

**Arquitetura:**
- A lógica pura fica em `lib/voice/*`: instrução, esquema, conferência e parecença de nomes. A chamada ao Gemini fica isolada em `lib/voice/gemini.ts`, para os testes simularem.
- A rota `app/api/admin/voice-order` junta as duas coisas.
- No navegador, `app/admin/pedido/VoiceOrder.tsx` grava, envia e mostra o cartão "Entendi". O `OrderForm` aplica o resultado.
- A conferência do endereço no Google Maps fica em `lib/maps/voiceAddress.ts`, com a escolha pura em `classifyAddressMatch`.

**Tecnologias:** `@google/genai`, MediaRecorder, Google Maps Places (o legado, que o projeto já usa), vitest.

**Spec:** `docs/superpowers/specs/2026-12-03-pedido-por-voz-design.md`

## Regras gerais

- **Modelo:** `gemini-3.5-flash-lite`, com `responseMimeType: "application/json"`, `responseJsonSchema` e `httpOptions.timeout: 15000`.
- **Chave:** `GEMINI_API_KEY`. Sem ela, a rota responde 503 `{ code: "disabled" }` e o botão mostra "Voz desligada".
- **Áudio:** só `audio/*`, até 2 MB, e no máximo 60 s gravando. O áudio não é guardado.
- **Limites:** quantidade de 1 a 30; 30 pedidos de voz a cada 10 min por aparelho.
- **Nada vai para a fila sozinho.** Campos que o Felipe já preencheu não são sobrescritos.
- **Bancos:** só os locais. Sem push.

## Pontos de atenção na revisão

1. **O modelo devolve um `productId` que existe, mas com nome ouvido diferente** (por exemplo, "camarão" → id da Calabresa): o servidor confia no id (que existe), e o cartão mostra o item com o nome do cardápio e o "ouvido", para o Felipe conferir. *(Teste em Task 1: o item mostra `heard` e o nome do cardápio.)*
2. **Um item já digitado com a mesma combinação:** soma na linha que existe, sem duplicar. *(Teste em Task 3: a ação `addLine`.)*
3. **O modelo devolve um campo do tipo errado** (quantity "2", changeFor "cem"): vira aviso ou é ignorado, e nada quebra. *(Teste em Task 1.)*
4. **Troco menor que o total, ou troco com Pix:** o troco é descartado, com aviso. *(Teste em Task 1.)*
5. **Retirada ditada com endereço junto:** vale a retirada, e o endereço é ignorado sem aviso de "não achei o número". *(Teste em Task 1.)*

---

### Task 1: Domínio da voz (instrução, esquema, conferência, parecença)

**Arquivos:**
- Criar: `lib/voice/schema.ts`, `lib/voice/prompt.ts`, `lib/voice/validate.ts` e `lib/voice/fuzzy.ts`
- Testes: `tests/unit/voiceValidate.test.ts` e `tests/unit/voiceFuzzy.test.ts`

**Interfaces (produz):**
- `VOICE_JSON_SCHEMA` e `type ModelVoiceOrder`, no formato do esquema da spec.
- `buildVoicePrompt(catalog: Catalog): string`
- `closestProducts(heard: string, products: CatalogProduct[], n = 3): { productId: number; name: string }[]`
- `type VoiceProblem =`
  - `{ kind: "unknownItem"; heard: string; quantity: number; suggestions: {productId: number; name: string}[] }`
  - `| { kind: "unknownExtra"; heard: string; productName: string }`
  - `| { kind: "badQuantity"; heard: string; quantity: number }`
  - `| { kind: "noItems" }`
  - `| { kind: "noAddress" }`
  - `| { kind: "noNumber" }`
  - `| { kind: "noPayment" }`
  - `| { kind: "badChange" }`
  - `| { kind: "badPhone" }`
- `type VoiceResult = { items: {productId; name; quantity; extraIds; removals; heard}[]; problems: VoiceProblem[]; customerName: string|null; phone: string|null; pickup: boolean; address: {street; number; neighborhood; reference}|null; paymentMethod; changeFor: number|null; paid: boolean; note: string|null; transcript: string }`
- `validateVoiceOrder(raw: unknown, catalog: Catalog): VoiceResult`: lança `VoiceOutputError` quando a forma não é um objeto.
- `parseModelJson(text: string | undefined): unknown`: lança `VoiceOutputError`.

- [ ] **Testes (com respostas fixas do modelo):**
  - "camarão" em `unknown` → `unknownItem` com 3 sugestões;
  - um productId que não existe → `unknownItem`;
  - acréscimo de outra categoria → `unknownExtra`, e o item entra sem ele;
  - quantidade 0 e 100 → `badQuantity`, e o item não entra;
  - "cebola" fora da lista fica em `removals`;
  - em bebida, as remoções saem;
  - DINHEIRO com troco 100 sobre um total de 54 → `changeFor` 100;
  - troco menor que o total → `badChange`;
  - Pix pago → `paid: true`;
  - entrega sem endereço → `noAddress`; endereço sem número → `noNumber`; retirada com endereço → sem aviso;
  - sem pagamento → `noPayment`;
  - texto que não é JSON → `VoiceOutputError`;
  - `closestProducts("calabreza", …)` traz Calabresa em primeiro, sem diferença por acento.
- [ ] Implementar, rodar e fazer o commit.

### Task 2: Gemini, rota e limite de taxa

**Arquivos:**
- Criar: `lib/voice/gemini.ts` (`understandOrder(audio: Buffer, mimeType: string, catalog: Catalog, apiKey: string): Promise<{ raw: unknown; usage }>`; o erro é `VoiceUpstreamError` com `code: "timeout"|"busy"|"failed"`)
- Criar: `lib/voice/rateLimit.ts` (`takeVoiceSlot(deviceId: string, now = Date.now()): boolean`)
- Criar: `app/api/admin/voice-order/route.ts`
- Teste: `tests/integration/voiceRoute.test.ts` (com `vi.mock("@/lib/voice/gemini")`)
- Dependência: `npm install @google/genai`

- [ ] **Testes:**
  - 401 sem sessão;
  - 503 `disabled` sem a chave;
  - 415 com tipo de arquivo errado;
  - 413 acima de 2 MB;
  - 400 sem áudio;
  - 200 com o `VoiceResult` conferido;
  - 504 em timeout, 503 com o serviço ocupado, 502 com JSON ruim;
  - 429 na 31ª chamada.
- [ ] Implementar. O uso de tokens vai para `console.info` (`voice-order`, tokens de entrada, de saída e total).
- [ ] Commit.

### Task 3: Endereço e formulário

**Arquivos:**
- Criar: `lib/maps/voiceAddress.ts`:
  - `classifyAddressMatch(heardStreet: string, candidates: { route: string|null }[]): "good"|"weak"|"none"`, com a nota mínima de 0,75 calculada em `similarity()`;
  - `findVoiceAddress(addr): Promise<{ status; place?: ParsedAddress; options?: Prediction[] }>`, que usa o Google.
- Modificar: `app/admin/pedido/orderFormState.ts`: ação `{ type: "addLine"; productId; quantity; extraIds; removals }`.
- Criar: `app/admin/pedido/VoiceOrder.tsx`: estados "parado", "gravando", "enviando", "pronto" e "erro"; o cartão "Entendi"; os avisos com as correções.
- Modificar: `app/admin/pedido/OrderForm.tsx`, `novo/page.tsx` e `[id]/page.tsx` (`voiceEnabled`).
- Testes: `tests/unit/voiceAddress.test.ts` e `orderFormState` (`addLine` soma numa linha igual).

- [ ] Conferir no navegador em 390 px, com o resultado da rota simulado por uma resposta fixa local (a chave pode ainda não existir), e fazer o commit.

### Task 4: Áudios de exemplo e fechamento

**Arquivos:**
- Criar: `tools/voz/gerar.sh`: `say -v Luciana` + `afconvert -f m4af -d aac`, em 5 casos.
- Criar: `tools/voz/voz.real.test.ts` e `tools/voz/vitest.config.ts`: pulados sem `GEMINI_API_KEY`; imprimem o `VoiceResult` de cada áudio.
- [ ] Rodar `npx tsc --noEmit`, `npx vitest run` e `npm run test:db`.
- [ ] Tirar os prints em 390 px, escala 2: o botão, gravando e o cartão "Entendi" com avisos.
- [ ] Fazer o commit e o relatório.
