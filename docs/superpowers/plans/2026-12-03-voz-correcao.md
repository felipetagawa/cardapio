# Plano: corrigir o pedido por voz

Design: [2026-12-03-voz-correcao-design.md](../specs/2026-12-03-voz-correcao-design.md).

1. **Funções puras (TDD)** — `app/admin/pedido/voiceApply.ts`, teste em `tests/unit/voiceApply.test.ts`:
   - `applyVoiceResult(state, result, { locked })` → `{ state, filled, added, addressApplied }`. Mesma regra
     do `applyVoice` de hoje (itens somam; campos só se vazios), agora também marca `pickup`.
   - `undoVoiceAttempt(state, added, filled)` → tira das linhas `mín(somado, atual)` e limpa os campos.
   - `bumpAdded(added, key, delta)` → conta da tentativa, nunca abaixo de zero.
   - `voiceCardLines(items)` → itens da voz agrupados por linha (mesma chave de `lineKey`).
   - Reducer: ação `removeLine` (lixeira).
2. **Rota `mode=item` (TDD)** — `lib/voice/pipeline.ts` lê o campo `mode`; `gemini.ts`/`prompt.ts` ganham o
   prompt de um sabor; `itemOnly(result)` em `validate.ts` deixa só itens e "não temos". Teste unitário de
   `itemOnly`/prompt e de integração em `tests/integration/voiceRoute.test.ts`.
3. **Prompt** — "um/uma" = 1; tamanho não é quantidade. Teste em `voiceSchema.test.ts`.
4. **OrderForm** — usa as funções puras; guarda a conta da tentativa numa ref; novos props para o card;
   `key` no `VoiceOrder` para "Zerar" limpar o áudio.
5. **VoiceOrder** — itens com − / + / lixeira; "Entender de novo"; "Outro sabor" (busca) e "Falar o sabor";
   item resolvido verde com "Desfazer".
6. **Conferir** — `npm test`, `npm run test:db`, `npm run build` (sem migrar), preview local com a rota
   simulada.
