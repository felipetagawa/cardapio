# Atalho do iPhone: dois toques e o pedido imprime

Data: 2026-12-24. **Aprovado pelo Felipe em 24/12.** Escrito sobre `origin/main` (d783b9f). Nada foi construído.

## Mudança em 25/12: o iPhone responde antes da leitura

Pedido do Felipe, porque o atalho ficava girando de 3 a 6 segundos. A rota grava o print, responde
`Recebi. Veja na Fila.` e lê depois (`inBackground`). Onde este texto diz que o aviso do iPhone traz o
resultado, vale isto:

- O resultado aparece só na Fila: o pedido, ou a faixa. "Não achei pedido", "esse já entrou" e os avisos de
  Pix e troco de um pedido lançado viraram recados na faixa (coluna `note`), porque ninguém mais os vê no iPhone.
- Dois prints seguidos do mesmo celular: o segundo espera a leitura do primeiro antes de decidir, para juntar.
- A rota parada levava de 1,5 a 2 s para acordar. O painel aberto e a placa da impressora dão um toque nela a
  cada minuto (`lib/shortcut/awake.ts`). Medido no site: com 2 minutos parada ela ainda responde na hora, com 3 não.
- O atalho é ligado pelo botão flutuante (AssistiveTouch), porque os dois toques atrás às vezes não pegam.

## Resumo

Com a conversa do cliente aberta no WhatsApp, quem atende dá dois toques atrás do iPhone. O iPhone tira o
print e manda para o sistema. A IA lê, o pedido entra na Fila e o cupom sai. Um aviso no iPhone mostra o
que ela entendeu. Se faltar algo, nada imprime e o aviso diz o que falta.

## Por quê

- O "Ler print" funciona, mas é lento: tirar o print, sair do WhatsApp, abrir o painel, anexar, conferir e
  lançar. Na correria, ninguém faz.
- Ligar o número da loja à Meta bloqueia as listas de transmissão, que o pai do Felipe usa nos dias de
  atendimento, das 17h às 18h e pouco. Mandar propaganda pela Meta custaria cerca de R$ 0,32 por cliente.
- Quem atende já sabe quando o pedido fechou. Os dois toques são essa confirmação.

## O que o Felipe decidiu (24/12)

- Um número só, com as listas de transmissão grátis e sem risco de bloqueio.
- Pedido completo entra na Fila e imprime **sem confirmação**.
- A API da Meta fica de lado. O que já existe fica parado, sem ser apagado.
- Taxa de entrega igual à do site (R$ 5 abaixo de R$ 30), porque o cupom sai sem ninguém conferir.

## O que não entra

- Ler conversas sozinho ou responder o cliente.
- Mudar sozinho um pedido que já entrou: o aviso manda abrir o painel.
- Marcar Pix como pago por causa do print: quem confere o pagamento é uma pessoa.
- Áudio do cliente: a IA só vê o que está escrito na tela.

## Caminhos considerados

| Caminho | Por que sim ou não |
|---|---|
| **Atalho com dois toques (escolhido)** | Grátis, não se conecta ao WhatsApp, mantém as listas. Exige um gesto por pedido. |
| Botão Compartilhar do print | Mesmo sistema por trás, com mais toques. Fica como reserva se os dois toques falharem. |
| Ligar o número por um parceiro da Meta | Lê sozinho, mas bloqueia as listas de transmissão. |
| Chip novo só para pedidos | Lê sozinho e mantém as listas, mas o Felipe não quer dois números. |
| Programa não oficial | Contra as regras do WhatsApp: o número da loja pode ser bloqueado. |

## Como funciona

### No iPhone

O atalho, feito no app Atalhos: captura a tela, converte para JPEG, envia ao sistema com a chave do
aparelho e mostra a resposta como notificação. É acionado em Ajustes → Acessibilidade → Toque → Tocar
Atrás (iPhone 8 ou mais novo). Também pode virar ícone na tela ou ir no Botão de Ação.

### O que o aviso diz

| Situação | Aviso | Imprime? |
|---|---|---|
| Completo | `Nº 12 · Maria: 2 Carne, 1 Queijo. Rua São Paulo, 115. Pix. R$ 38. Imprimindo.` | Sim |
| Falta só o pagamento | Igual, com `Pagamento a combinar` | Sim |
| Cliente diz que já pagou | Igual, com `Diz que pagou: confira o Pix` (também na faixa e na tela de lançar, se o print for segurado) | Sim, como não pago |
| Impressora fora do ar | Igual, com `Impressora desligada: sai quando ela voltar` | Quando ela voltar |
| Loja fechada no painel | Igual, com `Loja fechada no painel: o cupom pode demorar` | Sim, mais devagar |
| Falta endereço, número, sabor ou quantidade | `Maria: falta o número da casa. Não imprimi.` | Não |
| Sabor em dúvida ou fora do cardápio | `Maria: "especial" é qual? Não imprimi.` | Não |
| Cliente desistiu na última mensagem | `Maria: parece que o cliente desistiu. Não imprimi.` | Não |
| Reclamação com pedido na tela | `Maria: parece uma reclamação. Não imprimi.` | Não |
| Cliente mandou áudio (mesmo com itens em texto, ou só o áudio) | `Maria: mandou áudio: ouça antes. Não imprimi.` | Não |
| Cliente mandou foto, vídeo ou documento que pode ter o pedido | `Maria: mandou foto: veja antes. Não imprimi.` | Não |
| A primeira mensagem na tela continua algo que não aparece | `Maria: o começo do pedido não aparece: suba a tela e faça outro print. Não imprimi.` | Não |
| Mesmo nome (sem número): o print sozinho estava completo e junto com o anterior muda itens ou endereço | `Maria: confira se é um pedido só. Não imprimi.` Os dois prints ficam na faixa | Não |
| Mais de 10 do mesmo sabor | `Maria: 20 de Carne, confere? Não imprimi.` | Não |
| Mesmo pedido de novo | `Esse já entrou: nº 12.` (com `Diz que pagou` ou `Confira o troco`, se for o caso) | Não |
| Mesmo contato, pedido diferente | `Maria já tem o nº 12. Mude no painel.` (com os mesmos avisos) | Não |
| Não é conversa ou não tem pedido | `Não achei pedido nesse print.` | Não |
| Sem internet, IA fora do ar ou chave removida | `Não deu certo. Lance pelo painel.` | Não |

### Quando faltou algo

- Quem atende pergunta ao cliente e dá dois toques de novo. O sistema junta com o texto do print anterior
  do mesmo contato, por até 15 minutos. Serve também para conversa maior que a tela.
- Todo print com pedido que não entrou, ou que a IA não conseguiu ler, aparece numa faixa na Fila: **"Maria: falta o número da casa"**, com
  **Abrir** (formulário já preenchido) e **Descartar**. Assim, um aviso que ninguém viu não vira pedido
  perdido.
- A faixa mostra os avisos de Pix e troco. Print que a IA não leu aparece como
  `Print das 19:42 não foi lido. Veja se o pedido já entrou.`, porque um segundo toque pode ter dado certo.

### Regras de leitura

- São as regras da leitura de conversa, já testadas: na dúvida, a IA nunca escolhe sozinha.
- **Só valem as mensagens do pedido atual.** Mensagens antes da última etiqueta de data ("Ontem",
  "quinta-feira") são de pedido antigo e não entram.
- Se a loja mandou um resumo ("Fechado: 2 carne, 1 queijo, Rua X 115, Pix"), ele manda sobre o resto.
  Recomendado em conversa longa.
- Devolve também o nome do contato no topo da tela, para reconhecer a mesma pessoa.
- A IA não ouve áudio nem lê foto: diz se o cliente mandou mídia que pode ter parte do pedido (`unread`) e
  se o começo ficou acima da tela (`cutStart`). Qualquer um dos dois segura. Não contam mídia da loja,
  comprovante, figurinha e mídia anterior a um resumo da loja. Por isso, depois de ouvir um áudio, a loja
  manda `Fechado: ...` e tira outro print.
- O print anterior pode ser de um pedaço de cima ou de baixo da conversa: a ordem vem das mensagens repetidas.
- Preço, taxa, total e troco são contas do sistema, nunca da IA.

### Segurança

- Cada iPhone tem uma chave própria, criada em Mais → Aparelhos → "Atalho do iPhone" e mostrada uma vez.
- A chave só serve para mandar print. Não abre o painel nem lê pedidos.
- Remover o aparelho, ou só a chave, corta na hora. O sistema guarda só o código embaralhado (hash) dela.
- O limite por aparelho é o mesmo de hoje: 30 leituras a cada 10 minutos.
- A imagem não é guardada. O texto lido fica 7 dias e é apagado. Como hoje no "Ler print", a imagem passa
  pelo Gemini.

### Botão de emergência

Em Mais → Impressora, **"Imprimir direto pelo atalho"**, que começa ligado. Desligado, os prints vão para
a faixa da Fila, já preenchidos, e alguém confirma. É para uma noite em que a IA esteja errando. As regras de
pedido repetido valem do mesmo jeito: o que já foi lançado não volta para conferir.

## Para quem for construir

- **Rota nova `POST /api/atalho/print`**, fora de `/api/admin` (o middleware exige cookie lá). Autenticação
  `Authorization: Bearer`, como a placa da impressora (`hashToken` em `lib/printing/station.ts`). Aceita a
  imagem como corpo inteiro (o do guia: o campo de formulário confundiu na montagem) ou num formulário, com
  os tipos e tetos de `handlePrintUpload`.
- **Responde texto puro com status 200**, também nos erros esperados, para o atalho só mostrar o que veio.
- **"Ler print", voz e Conversas não mudam de comportamento.** O atalho tem módulo próprio, `lib/shortcut/`.
- **Modo novo do prompt**, com esquema próprio: as regras e a conferência da leitura de conversa
  (`checkChat`) + `contactTitle` + texto do print anterior. Não mexer nos modos que já existem.
- **Decisão em função pura e testada**, aproveitando `blockers` e `MAX_SAME_ITEM` de `lib/whatsapp/step.ts`.
- **Criar com `createOrder`**, origem nova `SHORTCUT` e `sourceRef` `print:<sha256 da imagem>`: reenvio da
  mesma imagem nunca vira dois pedidos. Dois toques geram imagens diferentes, então a repetição por contato
  e itens é outra checagem, feita com trava por contato para dois prints juntos não passarem.
- **Banco (migration):** tabela das chaves (hash, aparelho, último uso, removida em), tabela das leituras
  (contato, texto, resultado, o que falta, situação, pedido) e o liga/desliga em `StoreSetting`.
- **Abrir da faixa** preenche a tela de lançar como `?conversa=` já faz (`fromOrderInput`).
- **Registro (log)** só com tempos, tamanhos e modelo, sem dado do cliente.

## Etapas

1. **Teste no iPhone do Felipe, sem código.** Feito em 24/12: o Felipe disse que funcionou.
2. **Leitura.** Modo novo da IA e a regra de decisão, testados com prints inventados. Os pedidos chegam no
   celular do pai, então os prints reais ficam para a etapa 5. **Para seguir: nenhum pedido errado passa como
   completo.** Dúvida a mais é aceitável.
3. **Sistema.** Rota, chave em Aparelhos, faixa na Fila e liga/desliga.
4. **Teste real com o Felipe.** Pedidos de mentira do celular dele até o cupom, com a loja fechada ao
   público. Medir o tempo entre os toques e o aviso (meta: até 8 segundos).
5. **Primeira noite no iPhone do pai, com "Imprimir direto" desligado.** Os prints caem na Fila já
   preenchidos e alguém confere e lança. É a medição com pedidos reais.
6. **Ligar "Imprimir direto"**, se a noite passar sem nenhum pedido errado.

Passo a passo da construção: `docs/superpowers/plans/2026-12-24-atalho-iphone.md`. As etapas 2 e 3 são
feitas em sessão separada, com Sonnet em raciocínio alto (pedido do Felipe em 24/12). Publicar só com o "sim"
do Felipe a "publicar?".

## Custo

- Meta e Apple: R$ 0.
- IA: no pedido por voz medimos cerca de R$ 0,015 por pedido, e o preço do Google dobra em 01/01/2027.
- Medição do print (24/12, `gemini-3.6-flash`): 36 telas inventadas, 3 rodadas, 108 leituras. Média de
  5.404 tokens de entrada e 244 de saída por print, 2,6 s (pior 3,6 s). O valor em reais não foi calculado.
- Resultado: 102 certas, nenhuma dúvida a mais e **nenhuma lançada errada**. As outras 6 são duas telas sem
  item escrito (“o mesmo de ontem” e o cliente que desistiu), que respondem `Não achei pedido nesse print` em
  vez de ficar na faixa.
- São telas desenhadas, não prints de verdade. O medidor está em `tools/atalho/` e o comando no topo de
  `tools/atalho/leitura.real.test.ts`.

## Riscos

- **A IA erra e o cupom já saiu.** O aviso traz itens, endereço e total. Corrigir no painel imprime a versão
  alterada. Se repetir, desligar o "Imprimir direto".
- **Começo do pedido fora da tela.** A IA não tem como saber. Olhar o aviso ou mandar o resumo antes.
- **Toque sem querer.** Sem pedido na tela, nada entra. Com pedido repetido, também não.
- **O gesto pode não funcionar bem.** Por isso a etapa 1 vem antes de qualquer código.
