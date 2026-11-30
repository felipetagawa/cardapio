# Japa Pastel: impressão automática pela estação ESP32

**Status:** decidido com o Felipe em 30/11/2026. Ele aprovou a arquitetura e a compra do ESP32-S3 N16R8 e delegou as decisões técnicas, desde que os fluxos atuais fiquem como estão e nada quebre.
**Substitui:** o rascunho de 29/11 (impressão pelo Bluefy), que fica só como contingência futura.
**Complementa:** `2026-10-26-fila-de-pedidos-design.md`, seção "Número do pedido e cupom". Onde os dois discordarem, vale este.
**Testes reais da impressora:** `docs/superpowers/notes/2026-11-impressora.md`.

## Por que

O cupom substitui o papel a lápis. Ele sai quando o pedido entra na fila, fica na mesa de montagem e vai em cima do último pastel do pedido.

Quem usa todo dia é o pai do Felipe. Por isso a impressão tem que:
- sair sozinha;
- sair uma vez só;
- não depender de nenhum celular aberto, nem de computador ligado;
- quase não precisar de manutenção nem de conhecimento técnico.

## Requisitos (Felipe, 30/11)

- Nenhum computador ligado durante a operação.
- Nenhum cabo no iPhone.
- Nenhum app que precise ficar aberto no celular.
- Imprime com o iPhone bloqueado ou desligado.
- Usa a impressora atual e a estrutura atual do Cardapio, sem duplicar o que já existe.
- Reconecta sozinho depois de queda de energia, de internet ou de Bluetooth.
- Fila guardada e nenhum cupom em dobro.
- **Enviar os bytes por Bluetooth não conta como impresso.**
- Wi-Fi configurado pelo celular, sem reprogramar a placa.
- Atualização remota do programa da placa (OTA).
- Gasto baixo de hospedagem, sem custo mensal desnecessário.
- Nenhum serviço pago novo sem autorização.

## O que fica de fora

- Bluefy e Web Bluetooth. Ficam como contingência futura, usando a mesma API da estação (ver "Contingência").
- Duas impressoras ao mesmo tempo. A tabela de estações permite, mas a tela e as regras tratam uma só.
- Imagem (raster) no cupom. O texto com a tabela cp850 já sai certo; o comando de imagem foi testado e fica disponível, sem uso agora.
- Corte de papel. Essa impressora não corta; o cupom termina com linhas em branco para rasgar.
- Automação do WhatsApp, conforme a decisão de 29/11.
- Serviços pagos: nada de broker MQTT, push pago ou armazenamento pago.

## O que seria um fracasso, mesmo funcionando

- Cupom em dobro de um pedido que ninguém pediu para reimprimir.
- Pedido sem cupom sem que ninguém perceba.
- Mostrar "impresso" quando o papel não saiu.
- A impressora travar o lançamento, a fila ou a saída para entrega.
- O pai precisar mexer em configuração no meio do pico.

## O que os testes reais mostraram (30/11)

Os testes foram feitos com a impressora real, pelo Mac.

- **Impressora:** "MPT-II", fabricante YAEN, firmware 1.0, endereço `DC:0D:51:38:B7:A3`. Conexão BLE sem senha.
- **Canal de escrita:** serviço `E7810A71-73AE-499D-8C15-FAA9AEF0C3F2`, característica `BEF8D6C9-9C21-4C9E-B632-BD58C1009F9F`. Também aceitam escrita `18F0`/`2AF1` e `49535343-…`/`49535343-8841-…`.
- **Respostas:** chegam pela característica `2AF0` (notify) do serviço `18F0`.
- **Envio:** pedaços de 100 bytes a cada 60 ms funcionaram com 2005 bytes. O máximo informado pela impressora é 182 bytes.
- **Acentos:** saem certos com `ESC t 2` (cp850) depois de `ESC @` e `FS .`. Funcionaram também cp860, cp1252 e cp858.
- **Largura:** 32 colunas.
- **Confirmação de impressão:**
  - `DLE EOT n` (estado agora) responde na hora com `12`, que quer dizer ligada e com papel.
  - `GS r 1`, mandado no fim do cupom, só responde depois que o cupom termina de imprimir. Num cupom de 15 linhas respondeu em 1,2 s; num de 40, em 3,0 s. Com papel, a resposta foi `60`.

## Arquitetura

```
iPhone(s): painel ──► servidor Cardapio (Next.js + Postgres)
                       • pedidos e fila (já existem)
                       • fila de impressão (trabalhos)
                       • cupom → bytes ESC/POS prontos
                       ▲
                       │ HTTPS, uma consulta curta a cada 3 s com a loja aberta
                       │
               estação ESP32-S3 (Wi-Fi da loja, carregador de celular)
                       │ BLE
                       ▼
                 impressora MPT-II
```

**A estação é burra de propósito.** Ela não conhece pedidos. Recebe bytes prontos, imprime, espera a impressora confirmar e conta o que aconteceu.

O formato do cupom e as regras ficam no servidor, testáveis sem a placa e alteráveis sem regravar a placa.

## Peças

1. **Cupom** (`lib/printing/receipt.ts`): recebe o pedido e o tipo do trabalho e devolve linhas (texto, tamanho, negrito, alinhamento). Não sabe nada de impressora.
2. **Codificador ESC/POS** (`lib/printing/escpos.ts`): transforma as linhas em bytes.
   - Começa com `ESC @`, `FS .` e `ESC t 2`.
   - As letras vão na tabela cp850. A tabela é feita no próprio código, sem biblioteca.
   - Termina com as linhas em branco e com `GS r 1`, que é a confirmação.
   - É código puro, testado em unidade.
3. **Fila de impressão** (tabela `PrintJob` e regras em `lib/printing/jobs.ts`): a fonte da verdade sobre o que falta imprimir.
4. **Estação** (tabela `PrintStation` e rotas `/api/station/*`): pareamento, consulta, resultado e atualização.
5. **Painel:**
   - tela "Impressora";
   - selo de impressão no cartão do pedido;
   - aviso de impressora no topo, pela consulta da fila que já existe.
6. **Programa da placa** (`firmware/estacao/`): Wi-Fi, servidor, BLE, anotações, OTA e luz.

## Estados de um trabalho

```
esperando ──► imprimindo ──► impresso        (a impressora respondeu ao GS r 1 com papel)
    ▲              │
    │              ├──► conferir   (bytes enviados, mas sem resposta; ou papel acabou no meio)
    │              ├──► esperando  (nada foi enviado: impressora desligada, longe ou sem papel)
    │              └──► falhou     (3 erros com a impressora conectada)
    └── descartado (o pedido já não precisa do cupom)
```

- **Aberto** quer dizer esperando, imprimindo, conferir ou falhou. **Cada pedido tem no máximo um trabalho aberto**, garantido no banco por um índice único parcial, e não só no código.
- **Impresso** só quando a impressora respondeu ao `GS r 1` do fim do cupom dizendo que tem papel. Bytes enviados sem resposta viram **conferir**.
- **Conferir** nunca reimprime sozinho. Aparece em todos os celulares como "Conferir o cupom do #23", com os botões **"Já saiu"** (fecha como impresso) e **"Imprimir de novo"**.
- **Nada enviado** (impressora desligada, fora de alcance ou sem papel na checagem `DLE EOT 4` feita antes de cada cupom): o trabalho volta para esperando sem contar tentativa. O painel mostra o motivo no aviso do topo ("Impressora sem papel", "Impressora desligada").
- **Prazo:** quem pega um trabalho tem 90 s para responder. Se o prazo vencer sem resposta, o trabalho vira **conferir**, porque não dá para saber se o papel saiu.
- **Falhou:** depois de 3 erros com a impressora conectada (por exemplo, a escrita BLE deu erro), com esperas de 10 s e 30 s. Para de tentar até alguém tocar "Imprimir de novo".

### Limite honesto da confirmação

A resposta ao `GS r 1` prova que a impressora processou o cupom inteiro com papel no sensor. Ela não prova que o papel não enroscou na saída, nem que a impressão saiu legível. Isso fica coberto pelo botão "Imprimir de novo" no cartão.

## Quando um trabalho é criado

As regras do rascunho de 29/11 continuam, adaptadas ao código atual:

| Acontecimento | Trabalho |
|---|---|
| O pedido entra na fila pela primeira vez (criado completo ou rascunho completado) e "Imprimir sozinho" está ligado | **Novo** |
| Muda algo que está no papel (o `reprint` de `describeChanges`) num pedido **Na fila** que já tem cupom impresso | **Alterado**, com ALTERADO no topo e o resumo do que mudou desde o último papel |
| A mesma mudança, mas já existe um trabalho **esperando** | Nenhum novo. O que está esperando imprime a versão atual; se era 2ª via, vira Alterado. |
| Mudança ou cancelamento enquanto um trabalho está **imprimindo** | Nada muda nele. Quando a estação confirma, o servidor compara o que foi para o papel com o pedido atual e cria Alterado ou Cancelado, se precisar. |
| Toque em "Imprimir" no cartão | **2ª via**, se já tem papel impresso; **Novo**, se nunca teve. Se já existe trabalho aberto: num conferir ou falhou, ele volta para esperando do zero; senão, nada muda. |
| Pedido cancelado que já tinha papel impresso, estando Na fila ou Pronto | **Cancelado**: papel curto "CANCELADO #23". Trabalhos esperando são descartados. |
| Pedido cancelado sem papel, entregue ou retirado com trabalho esperando, ou voltou para rascunho | Trabalhos esperando são descartados. Nada imprime. |
| Pedido passou para Pronto ou Saiu com Novo ou Alterado ainda esperando | **Descartado** (decisão de 29/11). O botão "Imprimir" continua valendo. |
| Trabalho esperando de um dia de trabalho anterior | Descartado. |
| "Imprimir teste" na tela Impressora | **Teste**, sem pedido, com prioridade |

- **"Imprimir sozinho"** vem ligado e só vale para o Novo. Alterado e Cancelado saem sempre que existe papel impresso daquele pedido.
- Cada trabalho guarda, na hora em que é pego, **o que foi para o papel** (itens com acréscimos, endereço e observação). O servidor compara com isso depois. Mudar só o pagamento ou o troco não imprime ALTERADO.
- `Order.printedAt` continua existindo, com o mesmo significado para o resto do código: é preenchido quando um trabalho do pedido fica impresso. As ações `printed` e `reprint` continuam, agora ligadas à fila de impressão.

## Pegar um trabalho e responder (API da estação)

Todas as chamadas são HTTPS e levam `Authorization: Bearer <token da estação>`. As rotas `/api/station/*` ficam fora do login do painel e validam o token.

**`POST /api/station/pair`**, a única sem token. Recebe o código de 6 dígitos mostrado no painel e a versão da placa.
- Devolve o id da estação e um token novo de 32 bytes aleatórios. O servidor guarda só o hash SHA-256 do token.
- O código vale 10 minutos, serve uma vez e aceita no máximo 5 tentativas erradas.
- Parear de novo substitui a estação anterior: o token antigo para de valer.

**`POST /api/station/poll`**, uma chamada só para dar sinal de vida, entregar o resultado e pegar o próximo trabalho.
- **Recebe:**
  - estado da placa: versão, sinal do Wi-Fi, tempo ligada;
  - estado da impressora: conectada, papel, último erro;
  - resultados pendentes: um ou mais `{ jobId, outcome, detail }`;
  - se quer trabalho: só quando a impressora está conectada e não há resultado pendente.
- **O servidor, nesta ordem:**
  1. Grava os resultados. Gravar de novo não faz mal: mandar duas vezes dá no mesmo.
  2. Venda prazos vencidos, que viram conferir.
  3. Se a estação pediu trabalho, pega o mais antigo que está esperando numa única operação do banco (`UPDATE … WHERE id = (SELECT … FOR UPDATE SKIP LOCKED) RETURNING`). Marca imprimindo, com a estação e prazo de 90 s, e monta os bytes **na hora** a partir do pedido atual.
  4. Responde.
- **Devolve:**
  - em quantos milissegundos voltar;
  - o trabalho, se houver: id e bytes em base64;
  - a configuração: impressora alvo (nome ou endereço), tamanho do pedaço e pausa;
  - a atualização disponível, se houver.
- Valores de `outcome`:
  - `printed` → impresso;
  - `not_sent` (com o motivo: `printer_off`, `paper_out`, `cover_open`) → volta para esperando;
  - `uncertain` → conferir;
  - `paper_out_after` → conferir, com o motivo "papel acabou durante o cupom";
  - `error` → conta uma tentativa.

**Intervalo de consulta**, decidido pelo servidor:
- 3 s com a loja aberta, ou com qualquer trabalho aberto;
- 0 s logo depois de um trabalho, para pegar o próximo;
- 60 s com a loja fechada e sem trabalhos, nos primeiros 30 minutos depois de fechar;
- 5 min depois disso.

**Gasto de hospedagem:**
- **Uma requisição por consulta.**
- **A placa mantém a conexão HTTPS aberta** entre as consultas, para não refazer o aperto de mão de segurança a cada 3 s.
- **O último sinal da estação só é gravado** no banco quando muda alguma coisa ou a cada 15 s.
- **O painel não ganha consulta nova:** o estado da impressora vem junto da consulta da fila que já existe.
- **Estimativa:** 8 h de loja aberta por dia dão uns 290 mil requisições por mês, o que cabe nos planos grátis.

## Segurança

- **Token por estação:** aleatório, guardado só como hash no servidor e comparado em tempo constante. O painel pode desconectar a estação, o que invalida o token.
- **O que a estação vê:** só os bytes do cupom e a própria configuração. Não lista pedidos, clientes nem nada do painel.
- **Pareamento:** código curto de vida curta, mostrado só para quem está logado no painel.
- **Atualização:** o servidor só anuncia a versão nova pela consulta autenticada. A placa baixa por HTTPS e confere o SHA-256 antes de instalar.
- **Risco aceito:** quem pegar a placa fisicamente pode ler o token. O dano é limitado a ver cupons e marcar trabalhos; o painel desconecta a estação.

## Programa da placa (firmware)

- **Base:** Arduino-ESP32 3.x (que roda sobre o sistema oficial da Espressif), com NimBLE para o BLE, Preferences para a memória e HTTPClient com o pacote de certificados embutido. As versões das bibliotecas ficam fixas.

**Wi-Fi pelo iPhone:**
- Sem configuração, ou com o botão BOOT segurado por 5 s, a placa abre a rede **"Japa-Impressora"**.
- O iPhone mostra a página de configuração sozinho. Nela vão:
  - o Wi-Fi da loja e a senha;
  - um Wi-Fi reserva opcional, como o roteador do celular;
  - o código de 6 dígitos do painel.
- A placa salva, reinicia e pareia. O modo de configuração fecha sozinho depois de 15 minutos sem uso.

**Ciclo principal:** consulta o servidor. Se veio trabalho:
1. Confere a impressora com `DLE EOT 4`.
2. Anota "comecei X" na memória.
3. Envia em pedaços.
4. Espera a resposta do `GS r 1` por até 30 s.
5. Anota o resultado.
6. Avisa o servidor na próxima consulta, que é imediata.

**Anotações contra cupom em dobro:**
- Ficam guardadas na memória da placa e sobrevivem a falta de luz.
- Se a placa religar com "comecei X" sem resultado, avisa `uncertain`.
- Se tiver o resultado e não conseguiu avisar, avisa de novo.
- Nunca reenvia sozinha um trabalho começado.

**Reconexão:**
- **Wi-Fi:** tenta de novo sozinho e alterna para o reserva. Se ficar 10 minutos sem conseguir, reinicia.
- **Servidor:** espera 3, 5, 10 e 30 s entre as tentativas.
- **Impressora:**
  - procura pelo endereço salvo ou pelo nome "MPT-II";
  - espera 1, 2, 5, 10 e 30 s entre as tentativas;
  - mantém a conexão aberta e confere o estado a cada 60 s com `DLE EOT 1`.
- **Travamento:** o watchdog reinicia a placa.

**Luz da placa:**
- verde: tudo ok;
- azul piscando: modo de configuração;
- amarela: sem impressora;
- vermelha: sem Wi-Fi ou sem servidor;
- roxa: atualizando.

**OTA:**
- **Quando:** a consulta anuncia uma versão nova só com a loja fechada e sem trabalho aberto.
- **Como:** a placa baixa para a outra metade da memória, confere o SHA-256 e reinicia.
- **Proteção:** a versão nova só se marca como boa depois da primeira consulta bem-sucedida. Senão, volta sozinha para a anterior.
- **Onde fica o programa:** os arquivos ficam no próprio site, sem serviço extra.

## Painel

**Tela "Impressora"** (menu do painel). Feita para o iPhone, com textos simples:
- Estado em uma frase grande, por exemplo "Tudo certo, imprimindo sozinho" ou "Impressora sem papel", com quando a estação deu sinal pela última vez.
- **Configurar a estação:** passo a passo com o código de 6 dígitos, para ligar a placa, entrar na rede "Japa-Impressora" e digitar o código.
- **Imprimir teste.**
- **"Imprimir sozinho"**, liga/desliga.
- **Avançado**, escondido: versão do programa, desconectar a estação.

**Cartão do pedido.** O selo de impressão substitui o atual "impresso sim/não":
- Imprimindo…
- Impresso
- Na fila de impressão
- **Conferir cupom**, com "Já saiu" e "Imprimir de novo"
- **Não imprimiu**, com "Tentar de novo"

O botão "Imprimir" que já existe continua.

**Aviso no topo**, com o mesmo estilo dos avisos de offline e de som que já existem. Só aparece quando há problema:
- "Impressora sem papel"
- "Impressora desligada ou longe"
- "Estação sem internet há 2 min"
- "Nenhuma estação configurada"

## Contingência

- **Internet da loja caiu:** os trabalhos esperam no servidor. O Wi-Fi reserva (o roteador do celular) pode ser configurado na placa.
- **Placa queimou:** os cupons esperam e o painel avisa. Até trocar a placa, o número vai escrito no pacote.
- **Bluefy:** a mesma API da estação serve para uma página no Bluefy no futuro, sem mudar fila nem cupom. A placa teria que largar a impressora, porque ela aceita uma conexão por vez. Não entra agora.

## Testes

**Sem a placa (agora):**
- **Unidade (vitest):**
  - quebra do cupom em 32 colunas;
  - dinheiro e acentos;
  - tabela cp850;
  - comandos do codificador;
  - estados do trabalho;
  - hash do token.
- **Banco (vitest com Postgres):**
  - dois pedidos pegando trabalho ao mesmo tempo;
  - um trabalho aberto por pedido;
  - regras do ciclo de vida do pedido;
  - prazo vencido virando conferir;
  - resultados repetidos;
  - pareamento.
- **Estação simulada** (`scripts/estacao-simulada.ts`): faz o papel da placa contra o servidor local. Opcionalmente imprime na impressora real pelo Mac, com a ferramenta de teste BLE, e lê a resposta do `GS r 1`. Isso testa de ponta a ponta tudo menos a placa.
- **Firmware:** compilação para o ESP32-S3 com arduino-cli e as versões fixas.

**Com a placa (quando chegar):** ver `docs/superpowers/notes/2026-11-estacao-testes-pendentes.md`.

## Escolhas minhas (podem ser revistas)

- Impresso só com a resposta da impressora depois do cupom. Sem resposta, vira conferir; nunca reimprime sozinho.
- Uma consulta combinada (sinal, resultado e trabalho) para economizar hospedagem.
- Bytes montados no servidor na hora de pegar o trabalho, sempre com a versão atual do pedido.
- Prazo de 90 s para responder; 30 s de espera pela resposta do `GS r 1`; 3 tentativas com esperas de 10 s e 30 s.
- Rede de configuração aberta, mas só no modo de configuração e por 15 minutos. O código de pareamento impede alguém de fora ligar a placa a outro servidor ou a outra loja.
- Atualização só com a loja fechada.
- Wi-Fi reserva opcional na placa.
