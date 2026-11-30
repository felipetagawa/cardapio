# Japa Pastel: painel só para aparelhos autorizados

**Status:** caminho aprovado pelo Felipe em 30/11/2026 ("aparelhos autorizados, mantendo a senha só para liberar o primeiro celular, com bloqueio depois de 5 erros"). Os detalhes abaixo são escolhas minhas e podem ser revistos.

## Por que

Hoje o painel é uma porta com senha: o endereço é público, qualquer pessoa abre a tela de senha e pode tentar adivinhar. É uma senha só, curta, para a família toda. Quem entra vê nome, telefone e endereço dos clientes, cancela pedidos e mexe nos preços.

O Felipe quer que só os celulares da família entrem, sem uma senha que um estranho possa ficar tentando.

## Como fica

- **Só aparelho autorizado entra.** Cada celular liberado guarda uma chave própria. Sem ela, `/admin` e as rotas do painel não respondem.
- **Quem abre o endereço sem autorização** vê a tela "Aparelho não autorizado", com um campo "Código de liberação" e uma frase: "Peça um código para quem já usa o painel."
- **Liberar um celular novo:** num celular já liberado, em Mais → Aparelhos → "Liberar novo aparelho", a pessoa dá um nome ("Celular da Maria") e recebe um **código de 6 números que vale 10 minutos e serve uma vez só**. O celular novo digita esse código e passa a entrar.
  - É código digitado, e não link, de propósito: no iPhone o "app" da tela de início não divide a memória com o Safari. Um link aberto pelo WhatsApp liberaria o Safari, não o app.
- **Lista de aparelhos** (Mais → Aparelhos): nome, quando foi liberado, último uso, e "Remover" com confirmação. O aparelho em uso aparece marcado como "este aparelho". Removido, ele perde o acesso na hora.
- **Primeiro aparelho:** enquanto não existir nenhum aparelho autorizado, a tela aceita a senha atual do painel e pede um nome para o aparelho. Depois que existe pelo menos um, a senha deixa de abrir o painel.
- **Se todos os celulares sumirem:** o Felipe liga, na configuração do servidor, uma chave `ALLOW_PASSWORD_LOGIN=1`. Com ela ligada a senha volta a liberar um aparelho. Depois ele desliga.
- **Bloqueio contra chute:**
  - Senha: 5 erros seguidos bloqueiam a senha por 15 minutos (para todo mundo; ela quase nunca é usada).
  - Código: 5 erros invalidam o código que estava valendo; é preciso gerar outro.
  - A espera de 1 segundo depois de um erro continua.
- **Duração:** o aparelho autorizado fica lembrado por 1 ano, e esse prazo se renova sozinho quando ele usa o painel. Ninguém é deslogado de surpresa no meio do turno.

## O que não muda

- O link do cliente e a rota pública de pedidos.
- A senha do painel (`ADMIN_PASSWORD`) e o segredo (`SESSION_SECRET`) continuam existindo no servidor; a senha passa a servir só para o primeiro aparelho e para a recuperação.
- Next.js e Prisma nas versões atuais.

## O que seria um fracasso

- Um celular da família ser deslogado no meio de uma noite cheia.
- Um aparelho removido continuar entrando.
- Uma rota do painel responder sem conferir o aparelho.
- A família ficar trancada para fora sem um caminho de volta.

## Como funciona por dentro (para quem programar)

- **Banco (mudança de schema, com migração):**
  - `Device`: `id`, `name`, `createdAt`, `lastSeenAt`, `revokedAt?`.
  - `DeviceCode`: `id`, `codeHash`, `deviceName`, `createdAt`, `expiresAt`, `usedAt?`, `failedAttempts`, `createdByDeviceId`.
  - Tentativas de senha: dois campos em `StoreSetting` (`loginFailures`, `loginLockedUntil?`).
  - O código nunca é guardado em texto: só o hash (HMAC com `SESSION_SECRET`).
- **Cookie:** `jp_session` passa a carregar `"<deviceId>.<expiraMs>.<assinatura HMAC>"`. Cookies do formato antigo deixam de valer (todos entram de novo uma vez).
- **Duas conferências, como hoje:**
  - `middleware.ts` confere só a assinatura e o prazo (ele não alcança o banco).
  - Cada rota e página do painel (`rejectWithoutSession`, `requireSessionPage`) confere também no banco que o aparelho existe e não foi removido, e atualiza `lastSeenAt` no máximo uma vez a cada poucos minutos.
- **Rotas novas:**
  - `POST /api/login` (pública): aceita `{ code }` ou, quando permitido, `{ password, deviceName }`.
  - `GET /api/admin/devices`, `POST /api/admin/devices/codes` (gera o código), `DELETE /api/admin/devices/[id]`.
- **Renovação:** quando faltar menos de 6 meses para o prazo, a resposta de uma rota do painel já devolve o cookie com mais 1 ano.
- **Testes:** as regras (código vale 10 min e uma vez, 5 erros invalidam, senha só sem aparelhos ou com a chave ligada, bloqueio de 15 min, aparelho removido recebe 401, renovação) em testes de unidade e de banco. Os testes atuais de sessão e de 401 se adaptam ao formato novo.

## Caminhos considerados

1. **Aparelhos autorizados (escolhido).** Tira a senha do caminho de um estranho e permite remover um celular perdido sem afetar os outros.
2. **Manter a senha e reforçar** (senha longa, bloqueio depois de 5 erros). Mais rápido, mas continua uma porta com senha compartilhada.
3. **Rosto ou digital do iPhone (passkey).** Muito seguro, porém mais trabalhoso e dependente de teste em aparelho.
4. **Uma conta por pessoa.** Mostra quem fez o quê, mas são três senhas para cuidar.

Descartados: esconder o endereço do painel (atrapalha pouco quem quer achar) e liberar só no Wi-Fi da pastelaria (o Felipe entrega usando 4G).

## Deixado para quem programar

- O texto exato das telas e mensagens, em português simples.
- Como evitar que dois aparelhos sejam liberados com o mesmo código ao mesmo tempo.
- Onde encaixar a tela de Aparelhos no menu "Mais".
