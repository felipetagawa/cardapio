# Pedido por voz no painel (Gemini)

Data: 2026-12-03. Design aprovado pelo Felipe pela sessão principal. É construído em cima do "Tirar ingrediente" e do cupom novo (branch `claude/visual-link-cliente-8fb996`, 7d702a3).

## Por quê

O Felipe anota pedido de telefone e de WhatsApp. Ele quer falar o pedido em vez de tocar em tudo. Exemplo: "duas pizza sem tomate, uma coca dois litros, entrega na rua sete de setembro quatrocentos e cinquenta, dinheiro, troco pra cem".

Escolheu o Gemini porque a API do Claude não recebe áudio. Por enquanto, só no painel.

A preocupação dele: sabor que não existe e endereço que não existe. Tem de falhar sem risco e continuar útil.

## O que não entra

- Voz no link do cliente.
- Mandar o pedido sozinho. Quem toca em "Mandar pra fila" é sempre o Felipe.
- Guardar o áudio.
- Ditado contínuo ou o Live API.

## O que seria falhar

- Entrar no pedido um item que não está no cardápio, ou um acréscimo de outra categoria.
- Apagar o que o Felipe já tinha digitado.
- Um endereço inventado ir para a fila como "achado no mapa".
- Sem a chave ou com o Gemini fora do ar, o formulário manual parar de funcionar.

## Decisões

### 1. Gravação (Lançar pedido)

- **Botão "Falar pedido"** no topo, com o ícone de microfone (lucide `Mic`).
- **Gravando:** mostra o tempo, "Parar" e "Cancelar". Para sozinho em 60 s.
- **Gravador:** `MediaRecorder`. Aceita o que o aparelho der: `audio/mp4` no iPhone, `audio/webm` ou `audio/ogg` no Android.
- **Depois de parar:** "Entendendo…".
- **Disponibilidade:** a página do servidor passa `voiceEnabled = Boolean(GEMINI_API_KEY)` ao formulário. Sem a chave, o botão aparece desligado com "Voz desligada".

### 2. Rota `POST /api/admin/voice-order`

- **Sessão:** precisa do painel logado, como as outras rotas do painel (`currentDevice`).
- **Entrada:** `multipart/form-data`, com o campo `audio` (só `audio/*`, até 2 MB).
- **Modelo:** `gemini-3.5-flash-lite`.
  - Conferido no Gemini API: modelo estável, aceita áudio como entrada e tem saída estruturada.
  - Preço, em US$ por 1M de tokens: entrada de áudio 0,30; saída 2,50.
- **SDK oficial `@google/genai`:**
  - a chamada é `ai.models.generateContent`, com o áudio em `inlineData` (base64) e o texto da instrução;
  - o JSON vem por `responseMimeType: "application/json"` e `responseJsonSchema`;
  - o tempo limite é `httpOptions.timeout = 15000`;
  - o raciocínio do modelo fica no mínimo, para responder rápido.
- **Cardápio na instrução, como dado (JSON):** id, nome, categoria, ingredientes, acréscimos por categoria e formas de pagamento. A instrução diz para nunca inventar produto e para pôr em `unknown` o que não estiver no cardápio.
- **Esquema da resposta:**
  - `items`: lista de `{productId, quantity, extraIds, removals, heard}`
  - `unknown`: lista de `{heard, reason}`
  - `customerName`, `phone`
  - `pickup`
  - `address`: `{street, number, neighborhood, reference}`, ou null
  - `paymentMethod`: PIX, DINHEIRO, CARTAO ou null
  - `changeFor`, `paid`, `note`, `transcript`
- **Chave:** `GEMINI_API_KEY` (camada paga, no projeto com cobrança do Felipe). Sem ela, a rota responde 503 com `code: "disabled"`.
- **Limite:** 30 pedidos de voz a cada 10 min por aparelho.
  - Fica na memória da função. Na Vercel cada instância conta separado, então é um freio, não uma garantia; não vale uma tabela nova agora.
- **Registro:** o uso de tokens vai para o log (`console.info`): tokens de entrada, de saída e o total. O áudio não é guardado.

### 3. Conferência no servidor (não confiar no modelo)

- **Produto inexistente:** vai para "não temos", com os 3 nomes do cardápio mais parecidos.
  - A comparação ignora acento e maiúscula: palavras em comum e parecença de letras.
  - Nunca entra item inventado.
- **Acréscimo:** só vale se a categoria do produto aceita e se ele existe. Fora disso, vira aviso e o item entra sem ele.
- **Quantidade:** de 1 a 30. Fora disso, aviso, e o item não entra.
- **Remoções:** ficam como texto, normalizadas (`normalizeRemovals`). "Sem cebola" vale mesmo sem cebola na lista; só não vale em bebida e doce.
- **Pagamento:** fora de PIX, DINHEIRO ou CARTAO vira null. Troco só com dinheiro e acima do total.
- **Telefone:** usa `normalizePhoneBR`. Inválido, é ignorado com aviso.
- **Resposta que não é JSON válido:** erro "Não entendi o pedido", e o formulário continua como estava.
- **Avisos gerados:**
  - "Não achei o número"
  - "Endereço não foi dito", só em entrega
  - "Pagamento não foi dito"
  - "Não ouvi nenhum item"

### 4. Preencher o formulário

- **Itens:** entram como linhas novas, ou somam em linhas iguais, com acréscimos e remoções.
- **Campos:** nome, telefone, entrega ou retirada, endereço, pagamento, troco, "pago" e observação. Só entram nos campos ainda vazios.
- **Destaque:** cada campo preenchido pela voz ganha um contorno discreto, que some quando o Felipe edita o campo.
- **Cartão "Entendi":**
  - o resumo do que entrou e o texto ouvido;
  - cada problema em âmbar, com a correção ao lado:
    - "Não temos 'camarão' — você quis dizer:" com botões que põem o item;
    - "Não achei o número";
    - "Pagamento não foi dito".
- **Fila:** nada vai sozinho. O Felipe toca em "Mandar pra fila".

### 5. Endereço (no navegador, com a chave do Maps)

- **Busca:**
  - `AutocompleteService.getPlacePredictions`, com "rua número, José Bonifácio";
  - `CITY_BOUNDS` com `strictBounds: true`, só endereços do Brasil;
  - depois `PlacesService.getDetails` e `parsePlace` para o ponto.
- **Escolha pura e testada (`classifyAddressMatch`):**
  - **Bom:** a rua da sugestão parece com a ouvida (0,75 ou mais). Preenche como uma sugestão escolhida ("Achado no mapa · bairro X"), com o botão "trocar".
  - **Fraco:** mostra até 3 opções para tocar.
  - **Nenhum:** aviso em âmbar "Não achei esse endereço em José Bonifácio — confira", e o texto ouvido fica no campo.
- **Sem Google:** o texto ouvido fica no campo, como hoje.

### 6. Erros (mensagem clara; o formulário manual continua)

- **Microfone negado:** "Permita o microfone: Ajustes > Safari > Microfone".
- **Áudio vazio ou silêncio:** "Não ouvi nada". Também quando o modelo devolve uma transcrição vazia.
- **Áudio grande demais (mais de 2 MB):** 413.
- **Sem internet:** aviso.
- **Gemini demorou mais de 15 s:** 504, "Demorou demais".
- **Gemini com 429 ou 5xx:** 503, "Serviço de voz ocupado".
- **JSON inválido:** 502.
- **Sem chave:** 503 com `disabled`.
- **Limite do aparelho:** 429.

### 7. Testes

- **Unitários com respostas fixas do modelo:**
  - sabor desconhecido;
  - acréscimo desconhecido ou de outra categoria;
  - quantidade 0 e 100;
  - sem endereço;
  - endereço que não existe (classificação);
  - "sem cebola" fora da lista;
  - dinheiro com troco;
  - pix pago;
  - JSON quebrado.
- **Rota, com o Gemini simulado:**
  - 401 sem sessão;
  - 503 sem chave;
  - 415 com tipo errado;
  - 413 com áudio grande;
  - 200 com a resposta conferida;
  - o limite do aparelho.
- **`tools/voz/`:**
  - `gerar.sh` cria áudios com `say -v Luciana` e `afconvert` em m4a, nos casos: entrega normal, "pastel de camarão", "Rua dos Unicórnios 99", retirada com Pix pago, e "sem tomate" com troco;
  - um teste vitest em separado roda esses áudios no Gemini de verdade quando `GEMINI_API_KEY` está no ambiente local, e é pulado sem ela.

## Abordagens consideradas

1. **Gemini com áudio e saída estruturada, conferida no servidor (escolhida):** uma chamada só, barata, e o servidor garante que só entra o que existe.
2. **Transcrever no navegador (Web Speech API) e mandar texto a um modelo:** o iPhone Safari limita o reconhecimento e ele é ruim com nomes de rua. Seriam duas peças frágeis.
3. **Transcrição e depois análise com outro modelo:** dobra a demora e o custo, sem ganho para pedidos curtos.

## Decisões minhas (para revisão)

- Limite de taxa na memória.
- Nota mínima de 0,75 para o endereço "bom".
- Raciocínio mínimo, para responder rápido.
- A sugestão de "você quis dizer" adiciona o item com a quantidade ouvida.
