# Japa Pastel: fila de pedidos

**Status:** aprovado pelo Felipe em 27/10/2026
**Rascunhos das telas:** https://claude.ai/artifact/VMbTgSXZ3Wt6q6uSNTLtvV (Fila, Lançar pedido, Saída para entrega)

## Por que

A pastelaria é do pai do Felipe, em José Bonifácio (SP). Todo pedido chega pelo WhatsApp no celular do pai. O trabalho se divide em três funções: **quem monta** o pastel, **quem frita** e **quem entrega** (o Felipe). Quem atende o WhatsApp e anota no papel é normalmente quem frita, mas pode ser o Felipe quando ele está livre.

Hoje é tudo manual: quem atende anota o pedido a lápis num papel e põe em cima da mesa. Quem monta trabalha por esses papéis, e quando termina a montagem de um pedido o papel vai em cima do último pastel daquele pedido, e segue com ele até o pacote. O papel só é anotado quando o pedido está completo (sabores, quantidades e endereço); ninguém começa a montar antes disso. Por isso o cupom sai quando o pedido entra na fila, e rascunho não imprime.

São **cerca de 200 pastéis por semana**, quase sempre 2 ou 3 por pedido (alguns pedem só um), ou seja, algo como 70 a 100 pedidos por semana. No pico chegam uns 5 clientes ao mesmo tempo. O gargalo é **passar o pedido do WhatsApp para o papel**: o pedido chega em pedaços (primeiro os sabores, depois o endereço, às vezes é preciso perguntar endereço e pagamento), às vezes por áudio, e alguém precisa redigitar com a mão suja. Papel se perde, mudanças no meio da produção se perdem, e na hora de sair não dá para ver o que está perto do quê.

O objetivo é trocar o papel por uma **fila no celular**, compartilhada pelos três, sem aumentar o trabalho de ninguém.

## Como medir se deu certo

- Lançar um pedido típico ("1 queijo, 2 frango, Rua X 123, Pix") leva **uns 15 segundos**. Precisa ser mais rápido que o papel, senão voltam para o papel na primeira noite corrida.
- Nenhum pedido é esquecido e ninguém frita a versão velha de um pedido alterado.
- Na saída, o Felipe decide em segundos quais pedidos levar juntos.
- Custo mensal perto de zero.

## O que entra nesta versão

1. **Fila compartilhada**: a mesma fila aberta em vários iPhones (2, 3 ou mais, sem limite), atualizada sozinha em poucos segundos. Quem monta trabalha pelo cupom e não precisa de celular.
2. **Etapas do pedido**: Rascunho → Na fila → Pronto → Saiu → Entregue, e Cancelado.
3. **Lançamento rápido** de pedidos que chegam por mensagem.
4. **Pedido pelo link** cai direto na fila.
5. **Alteração** de pedido em qualquer etapa, com destaque "ALTERADO".
6. **Tela de saída para entrega**, com mapa dos pedidos; o Felipe escolhe o que leva.
7. **Número curto do pedido** (#17) e **cupom impresso** pela impressora Bluetooth.
8. **Aviso de pedido novo** (som; notificação se possível).
9. **Login de verdade** e proteção do painel.
10. **"App" no iPhone**: o site adicionado à tela de início, abrindo em tela cheia.
11. **Publicado de verdade** na internet, com banco de dados na nuvem.

## O que fica de fora (por enquanto)

- Robô que conversa com o cliente no WhatsApp, além das mensagens automáticas de texto fixo do próprio WhatsApp Business (essas entram; ver "Fora do código"). **Decidido com o Felipe (27/10).** Um robô pela API oficial não arrisca o número, mas dá trabalho de configurar e pode cobrar por conversa. Se fizer falta, vem numa fase futura, com liga/desliga para usar só no pico.
- Programas não oficiais que imitam o WhatsApp Web para responder sozinhos: fora de vez, pelo risco de o número ser banido.
- IA que lê a conversa colada e monta o pedido. Com mensagens simples como as de hoje, a tela rápida resolve.
- Pedido por áudio: quem atende ouve e digita.
- Rota calculada pelo sistema ou GPS em tempo real. O mapa da tela de saída só mostra onde estão os pedidos.
- Pagamento online (Pix ou cartão pelo site, por um serviço como Mercado Pago ou Asaas). O Felipe quer avaliar; entra na conversa do projeto do cardápio novo.
- **Visual novo do cardápio público** (fotos de cada sabor, vídeo, layout mais apetitoso). O Felipe quer, mas é um projeto separado, com documento próprio, depois desta fila. Aqui o cardápio público só ganha o cardápio real e passa a mandar o pedido para a fila. As fotos continuam as de hoje (a mesma foto para todos os pastéis) até o Felipe trocar.
- App nativo da App Store. Não precisa: o site adicionado à tela de início resolve (confirmado pelo Felipe em 27/10).

## O que seria um fracasso, mesmo funcionando

- Lançar pedido dar mais trabalho que o papel (muitos campos, muitos toques, campos obrigatórios demais).
- O pai fritar a versão antiga de um pedido que mudou.
- Um pedido ficar esquecido no fim da fila porque o bairro é longe.
- O sistema parar de funcionar quando a impressora falhar.
- Qualquer mensagem sair para o cliente sem uma pessoa tocar em "enviar".
- Custo mensal que pese para a pastelaria.

## Restrições

- **Só iPhone.** Ninguém tem Android, computador fica fora da cozinha.
- **Nenhum navegador do iPhone acessa Bluetooth**, nem o Safari nem os outros, que usam o mesmo motor. Imprimir direto exige o navegador **Bluefy** (grátis na App Store), que libera Bluetooth para sites, e uma impressora com Bluetooth "BLE".
- **Impressora:** térmica genérica de 58 mm, vendida como "Android/iOS". Modelo exato ainda não confirmado.
- **Nenhum celular exclusivo para imprimir.** A impressão sai do celular de quem está na pastelaria.
- **Cardápio grande:** uns 45 pastéis (6 sabores básicos em 4 versões cada, mais Especiais, Gourmet e Doces), 6 acréscimos e 4 bebidas. Ver "Cardápio real" abaixo.
- **Taxa de entrega:** R$ 5,00 quando o pedido fica abaixo de R$ 30,00.
- **Entrega só dentro de José Bonifácio.**
- **WhatsApp fica no celular do pai.** Pode ser trocado para o WhatsApp Business (grátis, mantém as conversas) e conectado em outros aparelhos.
- **Mão suja e pressa:** botões grandes (pelo menos 44 px, de preferência maiores), letra grande, quase nada obrigatório.
- **Custo:** hospedagem e banco nos planos gratuitos; serviços do Google dentro da cota gratuita.

## Como cada parte funciona

### Etapas do pedido

| Etapa | Quando | Quem vê |
|---|---|---|
| **Rascunho** | Falta item ou endereço | Topo da fila, borda tracejada, mostra o que falta ("Falta: endereço"). **Não pode fritar.** |
| **Na fila** | Tem pelo menos um item e endereço (ou está marcado como retirada) | Lista de fritura |
| **Pronto** | Pai tocou em "Pronto" | Tela de saída |
| **Saiu** | Felipe saiu com ele | Seção "Na rua" |
| **Entregue** | Felipe marcou como entregue | Some da fila; vai para o histórico |
| **Cancelado** | Alguém cancelou | Some da fila; fica no histórico |

- O pedido passa de Rascunho para Na fila **sozinho** quando ganha itens e endereço. Se uma edição tirar todos os itens ou o endereço, ele volta para Rascunho.
- **Retirada no balcão:** um botão no Lançar pedido marca o pedido como retirada. Ele dispensa endereço, entra na fila normalmente e não aparece na tela de saída; em vez de "Saiu", fica "Retirado". *(Escolha minha: a pastelaria trabalha com entrega, mas o botão custa pouco e evita travar um pedido de balcão.)*
- Pedido só de bebida segue a mesma regra (tem item), e o card avisa que não tem nada para fritar.
- Pagamento pode ser preenchido até a saída. Se o pedido chegar em "Pronto" sem pagamento, isso aparece no card.
- **"Pago"**: em Pix, um toque marca o pedido como já pago, e isso aparece no card, no cupom e na tela de saída, para o Felipe saber se precisa cobrar. *(Escolha minha.)*

### Fila (tela 1)

- Ordem padrão: **mais antigo primeiro**.
- Cada card mostra: número grande, há quanto tempo espera (fica vermelho depois de um limite; minha sugestão: 20 min), sabores e acréscimos em letra grande, bairro, endereço, pagamento, e de onde veio ("pelo link").
- **"Fritar agora"** puxa um pedido para o topo da lista de fritura com um toque. Serve para juntar pedidos que vão para o mesmo lado.
- **"Pronto"** com um toque.
- Filtros rápidos: Tudo, Fritar, Prontos, Na rua.
- Botão grande **"Novo pedido"** sempre visível.

### Pedido alterado

- Dá para editar o pedido em qualquer etapa antes de "Entregue".
- Se mudar depois de entrar na fila, o card fica com **borda amarela e o selo "ALTERADO"**, mostra o que mudou e a hora ("Mudou às 19:38: +1 Carne"), e o item novo fica marcado.
- O destaque continua até alguém tocar em **"Vi a mudança"**.
- **Pedido já "Pronto" que ganha ou troca item volta para "Na fila"**, com o selo ALTERADO e o item novo marcado, para o pai ver. Mudanças que não mexem nos itens (pagamento, troco, observação de entrega) não tiram o pedido de "Pronto". *(Escolha minha.)*
- **Pedido que já saiu** não aceita mudança de itens, só de pagamento e observação. *(Escolha minha.)*
- Se o pedido já foi impresso, o cupom novo sai com "ALTERADO" no topo.

### Lançar pedido (tela 2)

- **Cliente (opcional):** telefone ou nome. Ao digitar o telefone de quem já pediu, aparece o nome e o último endereço, com um botão "Usar".
- **Sabores, com o cardápio real** (uns 45 pastéis). Cada toque soma 1. Para ser rápido com tantos sabores *(desenho meu, nos rascunhos)*:
  - **Salgados numa grade:** uma linha por sabor básico (Carne moída, Carne desfiada, Frango, Calabresa, Palmito, Queijo) e uma coluna por versão (puro, + Mussarela, + Cheddar, + Catupiry). Na linha do Queijo, as colunas são Mussarela, Pizza, Bauru e Portuguesa. "2 frango com catupiry" são dois toques na mesma casa.
  - **Abas** para Especial, Gourmet, Doce e Bebidas.
  - **Busca** por pedaços de palavra, sem acento: "fran cat" acha Frango c/ Catupiry.
- **Lista "No pedido"** logo abaixo: cada linha com "–" e "+", e **"Turbinar"** para pôr acréscimo naquele pastel (+ Mussarela, + Bacon, ...). O acréscimo fica ligado a um pastel específico, como já funciona hoje no site.
- **Observação** livre, opcional.
- **Endereço:** rua e número com sugestão enquanto digita, limitada à cidade. O sistema descobre **o ponto no mapa e o bairro** sozinho. Se não achar, o pedido fica marcado como **"Confirmar endereço"**, sem bloquear a fritura.
- **Taxa de entrega automática:** R$ 5,00 se o valor dos itens ficar abaixo de R$ 30,00; a partir disso, grátis. Retirada no balcão não paga taxa *(escolha minha)*. A taxa aparece no total, no cupom, na mensagem do WhatsApp e no cálculo do troco.
- **Pagamento:** Pix, Dinheiro ou Cartão com um toque. Em Dinheiro, botões de troco (sem troco, R$ 20, R$ 50, R$ 100, outro valor), e o sistema mostra quanto troco levar.
- **Botão final**, que muda sozinho:
  - **"Mandar pra fila"** quando tem sabores e endereço;
  - **"Guardar como rascunho"** quando falta algum dos dois, mostrando o que falta.
- O pedido de rascunho é completado depois, quando o cliente responder.

### Pedido pelo link

- O cardápio público continua como hoje (busca, sabores, acréscimos, carrinho, checkout).
- Ao finalizar, o pedido **vai direto para a fila**, com o número curto real, e a fila toca o aviso.
- Depois, o WhatsApp do cliente abre com a mensagem pronta para a pastelaria, como hoje, agora usando **o mesmo número curto** do pedido.
- Endereço fora da cidade ou não encontrado: entra na fila marcado como "Confirmar endereço".
- **Loja aberta / fechada:** um botão no painel. Com a loja fechada, o link mostra "Fechado agora" e não aceita pedidos, para nenhum pedido cair na fila sem ninguém ouvir. *(Escolha minha.)*

### Saída para entrega (tela 3)

- **Quem decide é o Felipe.** A ordem de entrega não é fixa: depende do que já está pronto, de onde fica cada endereço e do que está para sair da cozinha. Às vezes vale esperar um pedido que ainda está na cozinha porque fica perto de outro que já está pronto, e deixar para depois um pronto que fica do outro lado. A tela mostra tudo isso; não escolhe por ele.
- **Mapa** da cidade com a pastelaria e um ponto numerado para cada pedido que ainda não saiu:
  - pronto;
  - na cozinha (tracejado);
  - marcado para levar (laranja);
  - borda vermelha quando espera há mais que o limite de atraso, para um pedido longe não ser esquecido.
- Embaixo do mapa, a **lista** dos mesmos pedidos. Sem nada marcado, vai do mais antigo para o mais novo. Depois que o Felipe marca um, os outros se ordenam pela **distância até o marcado mais próximo** ("300 m do #15"). Cada linha mostra bairro, valor, pagamento e há quanto tempo espera.
- Marca tocando no ponto do mapa ou na linha. Pedido na cozinha aparece, mas só pode ser marcado quando fica pronto. *(Escolha minha.)*
- O rodapé mostra quantos são e **quanto troco levar no total**, e avisa "levar maquininha" se algum for no cartão.
- **"Saí com N pedidos"** muda todos para "Saiu".
- Para cada pedido, há um botão que **abre o WhatsApp com "Seu pedido está a caminho"** pronto; uma pessoa toca em enviar. Se o pedido não tem telefone, o WhatsApp abre para escolher a conversa.
- A mensagem sai do WhatsApp do celular de quem toca. Para sair do número da pastelaria pelo celular do Felipe, o WhatsApp Business da pastelaria precisa estar conectado nele como aparelho extra. Se ele também tiver o WhatsApp pessoal instalado, conferir no teste qual dos dois o botão abre.
- Na seção "Na rua", cada pedido tem **"Entregue"** e **"Abrir no Maps"** com o endereço. *(Escolha minha.)*

### Número do pedido e cupom

- Cada pedido ganha um **número curto que recomeça todo dia** (#1, #2, ...). É o número escrito no pacote e o que aparece na tela de saída.
- **O cupom substitui o papel de hoje.** Sai quando o pedido entra na fila, fica em cima da mesa de montagem, e quando a montagem termina vai em cima do último pastel do pedido, como o papel faz hoje. Quem monta não precisa olhar o celular. *(Palpite meu, a confirmar: a impressora fica perto da mesa de montagem.)*
- **Cupom impresso** (58 mm), bonito o bastante para deixar com o cliente:
  - número grande;
  - nome do cliente;
  - sabores, acréscimos e observação;
  - endereço e bairro;
  - total, forma de pagamento e troco a levar;
  - hora do pedido.
- **Não existe celular só para imprimir.** Quem está na pastelaria (normalmente quem atende) abre o painel pelo **Bluefy** em vez do Safari, e o celular se conecta à impressora.
- **Um celular imprime por vez**, porque a impressora Bluetooth se conecta a um aparelho só. Os outros usam o painel normalmente, pelo ícone na tela de início.
- **Quando imprime** *(escolha minha)*:
  - O celular que imprime tira o cupom **sozinho de todo pedido que entra na fila**, venha de onde vier: lançado nele, lançado em outro celular ou feito pelo link. Ninguém precisa tocar em nada.
  - Se o painel não estiver na tela desse celular naquela hora (está no WhatsApp ou com a tela bloqueada), os cupons pendentes saem assim que o painel volta para a tela. Até lá, o card mostra "Não impresso" em todos os celulares.
  - Botão "Imprimir" no card para reimprimir.
  - Para trocar o celular que imprime (quando quem fica na pastelaria é o Felipe, por exemplo), desconecta num e conecta no outro.
- Efeito colateral: o celular que usa o Bluefy não recebe notificação com o app fechado, só o som com a fila aberta.
- **A impressora nunca trava o sistema.** Se a impressão falhar, o fluxo continua e o número escrito no pacote resolve.
- **Antes de tudo, um teste:** uma página descartável que o Felipe abre no Bluefy, conecta na impressora e imprime um cupom de exemplo com acentos. O teste também confere se a conexão volta sozinha depois de ir ao WhatsApp e voltar, e depois de a tela bloquear. Se não funcionar, a impressão sai desta versão e fica só o número no pacote.

### Avisos

- Pedido novo na fila e pedido alterado: **som** em todos os aparelhos com a fila aberta. No iPhone o som só funciona depois de um toque na tela, então a fila pede "toque para ativar o som" no começo do turno.
- **Notificação com o app fechado**: o iPhone permite isso para sites adicionados à tela de início (iOS 16.4 ou mais novo). Entra nesta versão se não complicar demais; senão, fica para depois e o som basta.

### Login

- Uma **senha compartilhada** entre os três, verificada no servidor. O aparelho fica logado por muito tempo (semanas), para ninguém digitar senha no meio do pico.
- **Todo o painel e todas as operações de alterar e apagar** exigem login. Só o cardápio público e o envio de pedido pelo cliente ficam abertos.

### Instalação no iPhone

- O site ganha nome, ícone e modo tela cheia. Cada um adiciona à tela de início pelo Safari (Compartilhar → Adicionar à Tela de Início).
- O aparelho que imprime usa o Bluefy em vez do Safari.

### Publicação

- Hospedagem na **Vercel**, que já existe (`cardapio-xi-sage.vercel.app`), sem domínio próprio por enquanto.
- Banco **Postgres gratuito na nuvem** (Neon ou Supabase).
- O trabalho que está só na branch `feat/local-dev` vai para a `main`, que é a versão publicada.
- **Hospedagem: ainda em aberto.** O plano grátis da Vercel não permite uso comercial. *Escolha minha até o Felipe decidir:* testar na Vercel grátis; antes de usar de verdade, verificar um serviço grátis que permita uso comercial e decidir entre ele e o Vercel Pro (uns US$ 20 por mês).

### Cardápio real

O cadastro de exemplo do projeto é trocado pelo cardápio de verdade (foto enviada pelo Felipe em 26/10/2026). Os preços vêm da foto e a pastelaria confere antes de usar.

| Grupo | Itens | Preço |
|---|---|---|
| Carne moída | puro · c/ Mussarela · c/ Cheddar · c/ Catupiry | 15 · 17 · 17 · 17 |
| Carne desfiada | puro · c/ Mussarela · c/ Cheddar · c/ Catupiry | 16 · 18 · 18 · 18 |
| Palmito | puro · c/ Mussarela · c/ Cheddar · c/ Catupiry | 16 · 18 · 18 · 18 |
| Calabresa | puro · c/ Mussarela · c/ Cheddar · c/ Catupiry | 15 · 17 · 17 · 17 |
| Mussarela | Mussarela · Pizza · Bauru · Portuguesa | 15 · 17 · 17 · 18 |
| Frango desfiado | puro · c/ Mussarela · c/ Catupiry · c/ Cheddar | 15 · 17 · 17 · 17 |
| Especial (todos com presunto, mussarela, bacon, catupiry, tomate, ovo, azeitona e orégano) | Carne moída · Carne desfiada · Calabresa · Frango · Palmito · Pizza | 21 cada |
| Gourmet | Japapastel · Samurai · Ninja · Godzila · Kamikaze (cada um com sua descrição) | 25 cada |
| Doce | BIS Branco · BIS Preto · Dois Amores · Beijinho · Prestígio · Sonho de Valsa · Ouro Branco | 16 · 16 · 16 · 15 · 15 · 15 · 15 |
| Turbine seu pastel (acréscimos) | + Mussarela · + Catupiry · + Presunto · + Bacon · + Ovo · + Cheddar | 5 · 4 · 4 · 4 · 3 · 4 |
| Bebidas | Coca-Cola ou Guaraná: lata 350 ml · 2 litros | 6 · 15 |

### Fora do código (configuração nos celulares)

- Trocar o WhatsApp do pai para o **WhatsApp Business**, se ainda não for.
- **Resposta automática grátis (já nesta versão):** mensagem de saudação que o WhatsApp Business manda sozinho quando o cliente escreve, com o link do cardápio e o que mandar ("sabores, endereço e forma de pagamento"); mensagem de ausência fora do horário; e respostas rápidas ("qual o endereço?", "forma de pagamento?"). O texto é sempre o mesmo, então não tem risco de inventar nada. São recursos do próprio aplicativo, sem risco para o número. Limite: a saudação só vai para quem escreve pela primeira vez ou depois de 14 dias sem conversa, então o cliente que pede toda semana não recebe toda vez.
- Conectar o WhatsApp da pastelaria nos aparelhos de quem atende, se for útil.

## O que já existe no código e o que muda

**Já existe (Next.js 13, Prisma, Postgres):**
- Cardápio público com busca, carrinho, acréscimos, checkout com endereço do Google e envio pelo WhatsApp. Atenção: a versão no ar hoje é a antiga (branch `main`), com o cardápio de exemplo e preços errados; a busca e os acréscimos estão só na `feat/local-dev`.
- Painel com pedidos do dia, filtro por data, total do período, edição, exclusão e página de impressão (pensada para impressora comum via Safari).
- Tela de balcão (POS) e cadastro de produtos, categorias e acréscimos.

**Problemas encontrados que esta versão corrige:**
- **Nenhuma rota da API exige login.** Qualquer pessoa pode apagar ou alterar pedidos e produtos.
- **A senha do painel fica visível** para quem abrir o site (está em `NEXT_PUBLIC_ADMIN_PASSWORD`), e o "login" é só uma marca guardada no navegador.
- **O total do pedido vem do navegador do cliente.** O servidor precisa calcular o valor pelos preços cadastrados.
- O número enviado no WhatsApp (`#123456`) é aleatório e não tem relação com o pedido salvo.
- A mensagem do WhatsApp parece mostrar `\n` em vez de quebrar linha (o código usa `\\n`).
- O status do pedido existe no banco, mas nada na tela o altera; todos ficam "PENDING".
- A lista de pedidos não se atualiza sozinha.

**Muda:**
- A tela de balcão (POS) é substituída pelo Lançar pedido.
- A lista de pedidos do painel vira a Fila. A lista atual com filtro de data e total vira o **histórico**.

## Escolhas minhas (podem ser revistas)

- Ordem dos projetos: primeiro esta fila, depois o visual novo do cardápio público.
- O celular conectado à impressora imprime sozinho todo pedido que entra na fila.
- Pedido ainda na cozinha não pode ser marcado na tela de saída.
- Retirada no balcão, "Pago" para Pix, loja aberta/fechada e "Abrir no Maps" (detalhes nas seções acima).

- Visual escuro com laranja, como o site já usa, com letras e botões maiores no painel.
- Número do pedido recomeça a cada **dia de trabalho**, que vira às 6h da manhã, para um turno que passa da meia-noite não ter dois #1.
- Distância na tela de saída **em linha reta** entre os pontos no mapa. Numa cidade pequena isso basta para agrupar.
- Limite de atraso de 20 minutos para o card ficar vermelho.
- Atualização da fila em até uns 5 segundos é suficiente; não precisa ser instantânea.

## Deixado para quem programar

- Como fazer a fila se atualizar (consulta periódica, conexão aberta ou serviço externo), desde que caiba no gratuito e funcione no iPhone.
- Como implementar o login e a sessão.
- Como guardar no banco as etapas, o histórico de alterações, o número diário, o ponto no mapa, o bairro e os clientes conhecidos.
- Qual serviço do Google usar para achar o ponto e o bairro do endereço, confirmando que cabe na cota gratuita.
- Qual mapa usar na tela de saída (o do Google, que o site já carrega, ou um mapa aberto como o OpenStreetMap), desde que fique no gratuito.
- Como gerar o cupom para a impressora (texto com comandos da impressora ou imagem), desde que acentos saiam certos.
- Se atualiza o Next.js; só se for necessário.
- A ordem de construção, com o teste da impressora primeiro.

## Ajustes da revisão de UX/UI (29/11/2026)

**Status:** aprovado pelo Felipe em 29/11/2026. O que está acima continua valendo; estes itens corrigem ou completam.

A revisão abriu os três rascunhos e o site do cliente no tamanho de iPhone (390 e 375 de largura), num Chrome de computador. Não foi testado no Safari de verdade nem no navegador de dentro do WhatsApp.

### Painel (equipe)

1. **Lançar não manda em dobro.** Depois de "Mandar pra fila", a tela limpa e volta para a Fila, com "Desfazer" por 10 segundos.
2. **Lançar: barra fixa embaixo** com o total e o botão "Mandar pra fila" (ou "Falta: endereço"), sempre visível, mesmo com o teclado aberto.
3. **Fila: "Pronto" tem volta.** Ao tocar, aparece "#19 pronto · Desfazer" por uns 10 segundos.
4. **Pedido alterado chega a quem monta.** O cupom novo sai com "ALTERADO – JOGUE FORA O CUPOM ANTERIOR" e a mudança em letra grande no topo ("+1 CARNE"). "Pronto" só funciona depois de "Vi a mudança".
5. **Saída: atrasado não some.** Pedido acima do limite de atraso fica sempre no topo de "os outros", com etiqueta vermelha forte "ATRASADO 26 min".
6. **Saída com uma mão.** A linha inteira da lista marca o pedido. Depois de "Saí com N pedidos", aparece um botão "Avisar #15", "Avisar #18" por pedido, porque o iPhone abre uma conversa do WhatsApp por toque. O rodapé diz "levar R$ 20 de troco".
7. **Lançar mais rápido.** A busca aceita apelidos (queijo → Mussarela, coca, guaraná). As abas de categoria cabem na tela, com Bebidas à vista. "Telefone ou nome" abre o teclado normal. O campo Observação aparece.
8. **Acréscimos visíveis.** No card da fila, o acréscimo aparece do mesmo tamanho do sabor, em branco ou laranja. "Turbinar" numa linha "2× Frango" separa um pastel ("1× Frango + bacon" e "1× Frango").

### Link do cliente (só o necessário para o pedido chegar certo)

O visual novo do cardápio continua sendo um projeto separado. Entram aqui os defeitos que fazem o cliente desistir ou o pedido chegar errado:

1. **Tela "Pedido #17 recebido!"** com o resumo e um botão grande "Enviar no WhatsApp" que o próprio cliente toca. O site não pula mais sozinho para o WhatsApp.
2. **Mensagem do WhatsApp certa:** quebras de linha de verdade (hoje aparece "\n" no texto), preços como "R$ 20,00", número curto real e o troco pedido.
3. **Um número de WhatsApp só,** guardado num lugar só: **(17) 99608-0208**, o mesmo do logo (confirmado pelo Felipe em 29/11). O código de hoje manda para outro número, com final 6112, que está errado.
4. **Carrinho com "–", "+" e "remover"** em cada linha, e a **taxa de entrega dentro do total**.
5. **"Adicionar" põe direto no carrinho.** Acréscimos são opcionais e nunca aparecem para bebida. Texto da janela com cor legível.
6. **Endereço com caminho simples** quando o Google não ajuda: rua, número, bairro escolhido numa lista e ponto de referência. A chave do Google usada nesta máquina é recusada (cobrança não ativada no projeto do Google); conferir antes de publicar.
7. **Formulário:** teclado de telefone no campo telefone, campos marcados para o preenchimento automático do iPhone, erro em vermelho ao lado do campo.
8. **Barra do carrinho** inteira tocável e escondida no checkout. O botão "Admin" sai do site do cliente.
9. **Cardápio:** topo menor, pastéis abertos primeiro, bebidas no fim, busca por pedaços de palavra.

### Não mexer

A grade sabor × versão do Lançar, o rascunho automático com pagamento para depois, e o botão grande "Saí com N pedidos" embaixo.

### Observação sobre os rascunhos

Os três arquivos em `mockups/` pedem um `support.js` que não está no repositório; sem ele a tela Lançar não abre sozinha.
