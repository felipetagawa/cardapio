# Atalho do iPhone: do print ao pedido

Com a conversa do WhatsApp aberta, dois toques atrás do iPhone tiram o print e mandam para o sistema. A IA lê, e o pedido completo entra na Fila e imprime. Com alguma dúvida, nada é impresso: o iPhone avisa e o print fica numa faixa amarela na Fila.

O número da loja continua como está. Nada é ligado à Meta.

Os nomes das ações no app Atalhos podem mudar um pouco conforme a versão do iPhone.

## 1. Criar a chave

Faça **no iPhone que vai usar o atalho**.

1. Abra o painel.
2. **Mais → Aparelhos**. No cartão marcado **Este aparelho**, toque em **Criar atalho do iPhone**.
3. Toque em **Copiar**.

A chave só aparece nessa hora. Se perder, toque em **Criar outra chave** e troque no atalho. Não mande a chave para ninguém.

## 2. Montar o atalho

No app **Atalhos**, toque em **+** e coloque estas quatro ações, nesta ordem:

1. **Capturar Tela**
2. **Converter Imagem**, para **JPEG**
3. **Obter Conteúdo do URL**
4. **Mostrar Notificação**, com o resultado da ação 3

Na ação **Obter Conteúdo do URL**, toque na setinha ao lado do endereço para abrir os campos:

| Campo | O que pôr |
|---|---|
| URL | `https://www.japapastel.com.br/api/atalho/print` |
| Método | `POST` |
| Cabeçalhos | nome `Authorization` e valor `Bearer `, um espaço e a chave colada |
| Pedir Corpo | **Arquivo** |
| Arquivo | o bloquinho azul **Imagem Convertida** |

Cole `Authorization` em vez de digitar: uma letra errada já dá `Não deu certo`.

Dê o nome **Pedido** ao atalho.

## 3. Ligar nos dois toques

**Ajustes → Acessibilidade → Toque → Tocar Atrás → Toque Duplo** → escolha **Pedido**.

Se na primeira vez o iPhone perguntar se o atalho pode se conectar ao site, toque em **Permitir Sempre**.

## 4. Usar

1. Abra a conversa e role até o pedido inteiro aparecer.
2. Toque duas vezes atrás do iPhone.
3. Espere o aviso.

Se faltou alguma coisa, pergunte ao cliente e, quando ele responder, faça outro print. Os prints do mesmo contato dos últimos 15 minutos são lidos juntos.

### Áudio, foto e pedido comprido

O atalho **não ouve áudio nem lê foto**: quando o cliente manda um, o pedido não imprime.

- Ouça o áudio (ou veja a foto) e mande para o cliente `Fechado:` com o pedido inteiro, o endereço e o pagamento. Depois faça outro print: o resumo da loja vale e o pedido entra.
- Se preferir lançar à mão pela faixa, não faça outro print depois. Se a faixa mostrar o mesmo áudio de novo, **Descarte**, para não sair em dobro.
- Se o começo do pedido ficou acima da tela, suba até ele e faça outro print. Os dois são lidos juntos.

## O que cada aviso quer dizer

| Aviso | O que fazer |
|---|---|
| `Nº 12 · Maria: ... Imprimindo.` | Nada. Confira o resumo de relance. |
| `... Impressora desligada: sai quando ela voltar.` | O pedido está na Fila. Ligue a impressora. |
| `... Loja fechada no painel: o cupom pode demorar.` | Ligue a **Loja aberta** na Fila. |
| `... Não imprime sozinho: imprima pelo painel.` | Toque em **Imprimir** no pedido. |
| `... Diz que pagou: confira o Pix.` | Olhe o banco. O pedido **nunca** entra como pago. |
| `... Confira o troco.` | O valor do troco é menor que o total. |
| `Maria: falta o número da casa. Não imprimi.` | Pergunte ao cliente e faça outro print, ou abra pela faixa na Fila. |
| `... Confira na Fila.` | Abra o print na faixa e lance. |
| `Maria: mandou áudio: ouça antes. Não imprimi.` | Ouça, mande `Fechado: ...` e faça outro print. |
| `Maria: mandou foto: veja antes. Não imprimi.` | Veja a foto, mande `Fechado: ...` e faça outro print. |
| `Maria: o começo do pedido não aparece: suba a tela e faça outro print. Não imprimi.` | Suba até o começo do pedido e faça outro print. |
| `Maria: parece uma reclamação. Não imprimi.` | Fale com o cliente. Se for para fazer de novo, abra pela faixa. |
| `Maria: confira se é um pedido só. Não imprimi.` | Podem ser duas pessoas com o mesmo nome, e a faixa fica com os dois prints. Abra o de baixo (o mais novo). Se for a mesma pessoa, confira, lance e descarte o de cima. Se forem duas, lance um pedido para cada. |
| `Esse já entrou: nº 12.` | Nada. O pedido não foi repetido. Se vier junto `Diz que pagou`, olhe o banco. |
| `Maria já tem o nº 12. Mude no painel.` | Se o cliente mudou o pedido, edite o nº 12. Se é um pedido novo, abra pela faixa. |
| `Não achei pedido nesse print.` | Confira se a conversa certa estava aberta e se o pedido é de hoje. |
| `Já estou lendo esse print.` | Espere o aviso. |
| `Muitos prints agora. ...` | Passou de 30 em 10 minutos. Espere um pouco. |
| `Não deu certo. Lance pelo painel.` | Lance o pedido pelo painel. |

Se **todo** print dá `Não deu certo`, confira a tabela do passo 2. Se estiver tudo igual, crie outra chave e troque no atalho.

Se não aparecer aviso nenhum, olhe a Fila antes de lançar à mão: o pedido pode ter entrado.

## A faixa na Fila

- **Abrir** mostra a tela de pedido já preenchida, com o que falta escrito em cima. Salvar lança o pedido.
- **Descartar** tira o print da faixa.
- `Diz que pagou: confira o Pix` e `Confira o troco` aparecem também na faixa e no topo da tela.
- `Print das 19:42 não foi lido. Veja se o pedido já entrou.`: um segundo toque pode ter dado certo. Olhe a Fila antes de lançar à mão.
- A faixa guarda os prints das últimas 12 horas.

## Desligar

- **Não imprimir direto:** Mais → Impressora → desligue **Imprimir direto pelo atalho**. Os prints passam a esperar na faixa. O pedido repetido continua sendo barrado, mesmo que tenha entrado pelo WhatsApp, pelo site ou pelo painel.
- **Desligar o atalho de um celular:** Mais → Aparelhos → **Desligar atalho**. Vale na hora.

## O que é guardado

O print não fica salvo no sistema. Ele é lido pelo Gemini, do Google, como no **Ler print**. O texto lido é apagado depois de 7 dias; o pedido fica no histórico como os outros.
