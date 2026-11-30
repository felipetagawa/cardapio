# Estação de impressão: testes pendentes e riscos

Tudo aqui depende da placa (ou da impressora) de verdade. O que dá para testar sem placa já foi coberto por testes automáticos.
Para cada teste: **Fazer**, **Esperado** e **Anotar**. Marque a caixinha quando passar.

## O que já foi visto (30/11/2026)

- Teste de respostas da impressora, pelo Mac: `DLE EOT 1` e `DLE EOT 4` responderam `12` na hora (ligada e com papel). `GS r 1` respondeu `60` só depois de terminar de imprimir: 1,2 s num cupom de 15 linhas e 3,0 s num de 40 linhas. As respostas chegam na característica `2AF0` (serviço `18F0`).
- Teste de ponta a ponta (site local + estação simulada no Mac + impressora real): o pareamento com o código de 6 números funcionou, o painel mostrou a estação online, e "Imprimir teste" imprimiu e só ficou como IMPRESSO depois da resposta da impressora.
- Depois, a impressora sumiu do Bluetooth uns 2 minutos depois de imprimir (a busca não achou). O cupom do pedido voltou para a fila sem contar como falha, como deveria. **Causa desconhecida**: desligamento automático ou bateria fraca (a luz vermelha estava acesa numa foto anterior). Ficou pendente porque o Felipe estava fora.
- Versões do programa da placa (da compilação): ESP32-S3 core 3.3.13, NimBLE 2.3.9, ArduinoJson 7.4.3. Usa 43% do espaço de programa (3 MB) e 17% da memória. A atualização pelo ar volta sozinha para a versão anterior se a nova falhar.

## Testes quando a placa chegar

### Primeira vez

- [ ] **Primeira gravação**
  - Fazer: seguir "Primeira gravação pelo Mac" em `firmware/estacao/README.md`.
  - Esperado: a gravação termina sem erro e a luz acende (azul piscando, pois ainda não tem configuração).
  - Anotar: a porta usada. Se a luz não acender, tentar trocar `RGB_PIN` em `config.h` de 48 para 38 (algumas placas, revisão 1.1, usam a 38) e anotar qual valeu.
- [ ] **Página de configuração no iPhone**
  - Fazer: entrar na rede **Japa-Impressora** pelo iPhone.
  - Esperado: a página abre sozinha; se não, abre em `http://192.168.4.1`. Ao tocar em "Salvar e conectar", a página continua visível até aparecer "Pronto!".
  - Anotar: se a página caiu ou ficou em branco quando a placa tentou entrar no Wi-Fi (isso ainda não foi testado), e que iPhone/iOS é.
- [ ] **Pareamento**
  - Fazer: no painel, **Impressora → Configurar a estação**, e digitar o código na página.
  - Esperado: a luz vira verde e o painel mostra a estação online em até 1 minuto.
  - Anotar: quanto tempo levou; se o código errado é recusado.
- [ ] **Imprimir teste**
  - Fazer: no painel, **Imprimir teste**.
  - Esperado: sai o cupom, com acentos certos, e o painel marca como impresso só depois do fim.
  - Anotar: o tempo entre apertar e o papel sair; no monitor da placa, se aparece "bytes vindos de outros canais" (se aparecer, todo cupom vira "Conferir": rever o canal de respostas em `printer.cpp`).

### Uso normal

- [ ] **Teste de 24 horas**
  - Fazer: deixar tudo ligado por 24 h, com a loja aberta e fechada, e mandar uns 20 cupons de verdade ou de teste.
  - Esperado: todos impressos uma vez só, nenhum em dobro, a estação sempre online.
  - Anotar: cupons enviados x impressos; quedas; reinícios inesperados da placa.
- [ ] **Memória livre**
  - Fazer: deixar o monitor ligado (`build.sh monitor`) durante um cupom e uma consulta ao servidor, com o registro de `ESP.getFreeHeap()` e `getFreePsram()`.
  - Esperado: sobra memória o tempo todo, sem queda constante hora após hora.
  - Anotar: o menor valor de memória livre visto, com Wi-Fi, Bluetooth e conexão segura funcionando juntos.
- [ ] **Conexão segura com o servidor de verdade**
  - Fazer: digitar o endereço do site na Vercel (`https://...`) em **Endereço do servidor**, na página da placa.
  - Esperado: a estação fica online, sem erro de certificado.
  - Anotar: qualquer erro de certificado ou de horário no monitor.

### Quando algo dá errado (a placa deve se virar sozinha)

- [ ] **Roteador desligado por 5 minutos**
  - Fazer: desligar o roteador, criar um pedido novo e esperar 5 min; ligar de volta.
  - Esperado: luz vermelha enquanto caiu; ao voltar, a estação reconecta sozinha e imprime o cupom que ficou esperando.
  - Anotar: quanto tempo levou para voltar; se a placa reiniciou.
- [ ] **Queda de energia da placa e da impressora**
  - Fazer: (a) tirar a placa da tomada com a impressora ligada e recolocar; (b) desligar a impressora da tomada/botão e ligar; (c) os dois juntos.
  - Esperado: tudo volta sozinho, sem precisar de ninguém. Cupom que estava no meio aparece como **Conferir** no painel, nunca é reenviado sozinho.
  - Anotar: se a impressora liga sozinha quando volta a energia (ainda não sabemos), e quanto demora para a estação voltar.
- [ ] **Impressora desligada e ligada de novo**
  - Fazer: desligar a impressora, esperar a luz ficar amarela, ligar.
  - Esperado: luz amarela sem impressora, verde quando volta; os cupons que esperaram saem.
  - Anotar: quanto tempo leva para achar a impressora de novo.
- [ ] **Impressora fora de alcance**
  - Fazer: afastar a impressora (outro cômodo, atrás de parede) e criar um pedido.
  - Esperado: luz amarela; o cupom volta para a fila sem contar como falha; ao aproximar, imprime.
  - Anotar: até que distância funciona sem falhar.
- [ ] **Sem papel, antes de um cupom**
  - Fazer: tirar o rolo, fechar a tampa, criar um pedido.
  - Esperado: luz amarela; nada é impresso; o cupom espera. Ao colocar papel, imprime.
  - Anotar: **a resposta exata do `DLE EOT 4`** sem papel (o programa assume que `(b & 0x60) == 0x60`; se for outro valor, ajustar `isPaperEnd` em `printer.cpp`) e do `GS r 1`. Colocar os valores também em `2026-11-impressora.md`.
- [ ] **Papel acaba no meio de um cupom**
  - Fazer: deixar só um pouco de papel no rolo e mandar um cupom comprido.
  - Esperado: o painel mostra **Conferir o cupom**, não "impresso", e nada é reenviado sozinho.
  - Anotar: o que saiu no papel e o que o painel mostrou.
- [ ] **Tampa aberta**
  - Fazer: abrir a tampa e criar um pedido; depois, abrir no meio de um cupom.
  - Esperado: como sem papel (espera, ou **Conferir** se foi no meio).
  - Anotar: a resposta do `DLE EOT 4` com a tampa aberta, se for diferente da de sem papel.
- [ ] **Queda da estação no meio do cupom (na impressora de verdade)**
  - Fazer: tirar a placa da tomada durante um cupom comprido.
  - Esperado: o cartão termina em **Conferir o cupom**. Os testes automáticos já cobrem isso; falta só ver na prática.
  - Anotar: o que o painel mostrou depois que a placa voltou.

### Configuração e atualização

- [ ] **Segurar BOOT por 5 segundos**
  - Fazer: segurar BOOT por 5 s, até a luz piscar azul; soltar; entrar em **Japa-Impressora** e deixar o código em branco.
  - Esperado: troca o Wi-Fi sem perder o pareamento. Sem uso por 15 min, a placa volta ao normal sozinha.
  - Anotar: se a luz piscou no momento certo; se a volta automática funcionou.
- [ ] **Wi-Fi reserva**
  - Fazer: configurar o roteador do celular como reserva, e desligar o Wi-Fi principal.
  - Esperado: a estação troca para o reserva sozinha e volta ao principal quando ele volta.
  - Anotar: quanto tempo levou para trocar.
- [ ] **Atualização pelo ar (1.0.1)**
  - Fazer: subir `FW_VERSION` para `1.0.1`, rodar `build.sh build`, publicar, e deixar a estação consultar com a loja fechada e sem cupom na fila.
  - Esperado: luz roxa, reinicia e passa a mostrar versão 1.0.1 no painel.
  - Anotar: tempo total; se o painel mostra a versão certa.
- [ ] **Volta forçada para a versão anterior**
  - Fazer: publicar uma 1.0.2 de propósito quebrada (por exemplo, com o endereço do servidor errado, para nunca fechar uma consulta boa).
  - Esperado: em até 5 minutos a placa volta sozinha para a 1.0.1 e só tenta a 1.0.2 de novo depois de 1 hora.
  - Anotar: quanto levou para voltar. Depois, apagar a 1.0.2.

### Impressora parada por horas

- [ ] **Desligamento automático em 8 horas parada**
  - Fazer: deixar impressora e placa ligadas, sem pedidos, por 8 h (de preferência com a impressora na tomada). Depois criar um pedido.
  - Esperado: o cupom imprime.
  - Anotar: se a impressora ainda aparecia no Bluetooth; se desligou sozinha; se bastou o cupom para ela acordar ou foi preciso apertar o botão. Resolve a dúvida do sumiço de 30/11.

## Riscos ainda não confirmados

| Risco | O que fazer |
|---|---|
| **Impressora desliga sozinha ou bateria fraca.** Em 30/11 ela sumiu do Bluetooth uns 2 min depois de imprimir. | Deixar sempre no carregador. Procurar uma opção de "desligar sozinha" no manual. Fazer o teste de 8 horas. Se ela se desligar sozinha e só o botão a liga de novo, nenhuma solução imprime sozinha: seria preciso outra impressora. |
| **Resposta de "sem papel" ainda desconhecida.** | Fazer o teste de sem papel. Enquanto isso, se a resposta vier diferente do esperado, o cupom aparece como **Conferir** (falha para o lado seguro). |
| **Outra impressora (troca de modelo ou cópia).** Genéricas se comportam de modo diferente. | Repetir o teste de respostas e o de acentos com a impressora nova. Ver o canal das respostas (`2AF0`) e a tabela de acentos. |
| **Wi-Fi só de 2,4 GHz.** A placa não entra em rede 5 GHz. | Conferir se o roteador da loja tem a rede de 2,4 GHz ligada. Se a rede for única com os dois, o roteador escolhe. |
| **Internet da loja cai.** Nada imprime enquanto isso. | Os cupons esperam no servidor e saem quando voltar. Opcional: Wi-Fi reserva com o roteador do celular. |
| **Endereço do site não vem gravado na placa.** O site fica na Vercel, com o banco no Neon, mas `DEFAULT_SERVER_URL` em `config.h` está vazio. | Na página de configuração da placa, abrir **Endereço do servidor** e digitar o endereço do site (`https://...`). Ou preencher `DEFAULT_SERVER_URL` antes de gravar a placa. |
| **Banco acordado a noite toda.** O Neon "dorme" quando ninguém consulta; a estação consulta a cada 60 s com a loja fechada, o que mantém o banco acordado e gasta as horas do plano. Se o plano da Vercel for o grátis (Hobby), ele também não permite uso comercial. | Decidir antes de deixar a placa ligada 24 h. Opções: subir `STATION_POLL_CLOSED_MS` (os limites de "sem internet" acompanham esse intervalo, então o painel demora mais para avisar), ou um plano sem limite de horas. |
| **Quem tiver a placa na mão pode ler a senha dela (o token).** | O estrago é limitado. Em "Desconectar estação" no painel, a senha deixa de valer e a placa pede um código novo. Guardar a placa num lugar sem acesso ao público. |
| **Programa da placa não testado com tudo junto.** O LED pode estar no pino 38, a memória livre com Wi-Fi, Bluetooth e conexão segura juntos nunca foi medida, e a página do iPhone pode cair na hora de conectar. | Os testes acima (primeira gravação, página no iPhone, memória livre) tiram essas dúvidas. |
| **Este trabalho ainda precisa ser juntado com o outro.** Está na branch `feat/impressao-esp32` (pasta `.claude/worktrees/impressao-esp32`), e a outra sessão ("aparelhos autorizados") também mexeu em `app/admin/AdminShell.tsx`, nos links do menu "Mais". | Na hora de juntar, resolver o conflito mantendo os links dos dois lados, e rodar os testes de novo. |
