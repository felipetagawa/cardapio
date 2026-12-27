# Atalho do iPhone: do print ao pedido

Com a conversa do WhatsApp aberta, um toque no botão flutuante do iPhone tira o print e manda para o sistema. A IA lê o print e, em uns 4 segundos, o iPhone diz o resultado: **✅ com o número** quando o pedido entrou, **❌ NÃO IMPRIMIU** quando faltou algo. O pedido completo entra na Fila e imprime. Com alguma dúvida, nada é impresso: o print fica numa faixa amarela na Fila, dizendo o que falta.

O número da loja continua como está. Nada é ligado à Meta.

Os nomes das ações no app Atalhos podem mudar um pouco conforme a versão do iPhone.

## 1. Criar a chave

Faça **no iPhone que vai usar o atalho**.

1. Abra o painel.
2. **Mais → Aparelhos**. No cartão marcado **Este aparelho**, toque em **Criar atalho do iPhone**.
3. Toque em **Copiar**.

A chave só aparece nessa hora. Se perder, toque em **Criar outra chave** e troque no atalho. Não mande a chave para ninguém.

## 2. Montar o atalho

No app **Atalhos**, toque em **+** e coloque estas seis ações, nesta ordem:

1. **Capturar Tela**
2. **Redimensionar Imagem**: a **Captura de Tela**, com largura **640** e altura automática. A imagem menor chega mais rápido e a IA lê igual.
3. **Converter Imagem**: a **Imagem Redimensionada**, para **JPEG**
4. **Vibrar Dispositivo**: quando vibrar, o print já foi tirado
5. **Obter Conteúdo do URL**
6. **Mostrar Notificação**, com o resultado da ação 5

Na ação **Obter Conteúdo do URL**, toque na setinha ao lado do endereço para abrir os campos:

| Campo | O que pôr |
|---|---|
| URL | `https://www.japapastel.com.br/api/atalho/print` |
| Método | `POST` |
| Cabeçalhos | nome `Authorization` e valor `Bearer `, um espaço e a chave colada |
| Pedir Corpo | **Arquivo** |
| Arquivo | o bloquinho azul **Imagem Convertida** |

Cole `Authorization` em vez de digitar: uma letra errada já dá `❌ NÃO IMPRIMIU. Não deu certo`.

Dê o nome **Pedido** ao atalho.

## 3. Ligar no botão flutuante

1. **Ajustes → Acessibilidade → Toque → AssistiveTouch** e ligue. Aparece um botão redondo na tela, que dá para arrastar para o canto.
2. Na mesma tela, em **Ações Personalizadas**, toque na opção de **um toque** e escolha **Pedido**.

Os dois toques atrás do iPhone (**Tocar Atrás**) também servem, mas às vezes o iPhone não percebe.

Se na primeira vez o iPhone perguntar se o atalho pode se conectar ao site, toque em **Permitir Sempre**.

## 4. Usar

1. Abra a conversa e role até o pedido inteiro aparecer.
2. Toque no botão flutuante. A tela pisca: o print foi tirado.
3. Espere uns 4 segundos pelo aviso. **Só entrou se aparecer ✅ com o número.**
4. Com ❌ ou ⏳, olhe a Fila: a faixa amarela diz o que aconteceu.

Se faltou alguma coisa, pergunte ao cliente e, quando ele responder, faça outro print. Os prints da mesma conversa são lidos juntos por até 1 hora.

No segundo print, deixe aparecer **o pedido e a resposta**: é pelas mensagens repetidas que o sistema sabe que é a mesma conversa, porque duas clientes podem estar salvas como "Maria". Sem nada em comum, ele não imprime e pede para conferir.

### O nome no cupom

Sai só o primeiro nome do contato, sem o bairro: `Jorja Costa Lúcia Souza` vira `Lúcia` (o painel mostra `Lúcia Souza`). Os bairros reconhecidos estão em `lib/domain/personName.ts`; um que não esteja lá pode sair junto ou no lugar do nome. Contato não salvo sai com o nome que o cliente disse na conversa ou, sem ele, como `Final 1234`, o fim do telefone.

### Print repetido

O mesmo pedido para o mesmo endereço não imprime de novo, mesmo que o nome do topo tenha sido lido diferente (até 30 minutos depois). Se só o endereço é igual, ou se é uma retirada igual com outro nome, o print espera na faixa da Fila.

### Áudio, foto e pedido comprido

O atalho **não ouve áudio nem lê foto**.

- Se o pedido escrito já está completo, ele imprime e avisa `Mandou áudio: ouça.` O aviso também fica na faixa da Fila. Se o áudio mudar algo, edite o pedido.
- Se falta alguma coisa, não imprime, porque ela pode estar no áudio. Ouça o áudio (ou veja a foto) e mande para o cliente `Fechado:` com o pedido inteiro, o endereço e o pagamento. Depois faça outro print: o resumo da loja vale e o pedido entra.
- Se preferir lançar à mão pela faixa, não faça outro print depois. Se a faixa mostrar o mesmo áudio de novo, **Descarte**, para não sair em dobro.
- Se o começo do pedido ficou acima da tela, suba até ele e faça outro print. Deixe pelo menos uma mensagem do primeiro print aparecer no segundo.

## O que o iPhone mostra

| Aviso | O que fazer |
|---|---|
| `✅ Nº 12 · Maria. Imprimindo. ...` | Nada. O pedido entrou. |
| `✅ Nº 12 · Maria. ⚠️ Impressora desligada: ...` | O pedido entrou, mas o cupom ainda não saiu. Veja a impressora. |
| `✅ Nº 12 · Maria. Imprimindo. Mandou áudio: ouça. ...` | O pedido entrou com o que estava escrito. Ouça o áudio antes de fritar. |
| `✅ Esse já entrou: nº 12. ...` | Nada. O pedido não foi repetido. |
| `❌ NÃO IMPRIMIU. Maria: falta o endereço.` | Pergunte ao cliente e faça outro print, ou abra pela faixa da Fila. |
| `❌ NÃO IMPRIMIU. Maria já tem o nº 12. ...` | Se o cliente mudou o pedido, edite o nº 12. Se é um pedido novo, abra pela faixa. |
| `❌ NÃO IMPRIMIU. Esse endereço já tem o nº 12. ...` | Outro pedido entrou há pouco para o mesmo endereço. Se for outro mesmo, abra pela faixa. |
| `❌ NÃO IMPRIMIU. Não achei pedido ...` | Confira se a conversa certa estava aberta e se o pedido é de hoje. |
| `❌ NÃO IMPRIMIU. Não deu certo: ...` | O print não chegou ou não foi lido. Lance o pedido pelo painel. |
| `❌ NÃO IMPRIMIU. Muitos prints agora: ...` | Passou de 30 em 10 minutos. Espere um pouco. |
| `⏳ Ainda lendo. Confira na Fila.` | Passou de 8 segundos. O resultado aparece na Fila. |
| `⏳ Já estou lendo esse print. ...` | Nada. Olhe a Fila. |

Se **todo** print dá `❌ NÃO IMPRIMIU. Não deu certo`, confira a tabela do passo 2. Se estiver tudo igual, crie outra chave e troque no atalho.

Se não aparecer aviso nenhum, olhe a Fila antes de lançar à mão: o pedido pode ter entrado.

## A faixa na Fila

Tudo o que não virou pedido aparece aqui, por até 12 horas e só no mesmo dia (o dia da loja vira às 6h).

- **Abrir** mostra a tela de pedido já preenchida, com o que falta escrito em cima. Salvar lança o pedido.
- **Descartar** tira o print da faixa.
- **OK, vi** tira um recado, que não tem nada para abrir.

| Na faixa | O que fazer |
|---|---|
| `Maria: confira e lance` | **Imprimir direto** está desligado. Abra, confira e salve. |
| `Maria: quanto em cada forma: Pix e Dinheiro?` | O cliente vai pagar de duas formas e não disse os valores, ou eles não fecham com o total. Pergunte na conversa e faça outro print com o pedido e a resposta aparecendo. Com os valores, o cupom sai com quanto é em cada forma e o troco só da parte em dinheiro. |
| `Maria: falta o endereço` | **Abra**. Se alguém com esse nome já pediu antes, aparecem os endereços (até 3, com a data): toque em **Usar** no certo. Duas pessoas com o mesmo nome aparecem as duas. Senão, digite. Print de conversa de outro dia não é lido. |
| `Maria: falta o número da casa` | Pergunte ao cliente e faça outro print, ou abra e complete. |
| `Maria: falta o endereço; mandou áudio: ouça antes` | O que falta pode estar no áudio. Ouça, mande `Fechado: ...` e faça outro print. |
| `Maria: falta o endereço; mandou foto: veja antes` | Veja a foto, mande `Fechado: ...` e faça outro print. |
| `Maria: o começo do pedido não aparece: suba a tela e faça outro print` | Suba até o começo do pedido e faça outro print. |
| `Maria: parece uma reclamação` | Fale com o cliente. Se for para fazer de novo, abra. |
| `Maria: confira se é a mesma pessoa` | Podem ser duas pessoas com o mesmo nome, e a faixa fica com os dois prints. Se forem duas, lance um pedido para cada. Se for a mesma, faça outro print em que apareçam o pedido e a resposta, ou abra o de baixo, confira os itens e o endereço, lance e descarte o de cima. |
| `Maria: li de dois jeitos: confira os itens e o endereço` | É a mesma conversa, mas a IA entendeu os itens de um jeito em cada leitura (ex.: `2 carne` numa linha e `moída especial` na outra). Abra, confira com a conversa e salve. |
| `Maria: já tem o nº 12` | Se o cliente mudou o pedido, edite o nº 12. Se é um pedido novo, abra. |
| `Maria: esse já entrou, é o nº 12` | Nada. O pedido não foi repetido. |
| `Maria: não achei pedido` | Confira se a conversa certa estava aberta e se o pedido é de hoje. Se fizer outro print que dê certo, o recado some sozinho. |
| `Print das 19:42 não foi lido. Veja se o pedido já entrou.` | Um segundo toque pode ter dado certo. Olhe a Fila antes de lançar à mão. |
| `... Diz que pagou: confira o Pix.` | Olhe o banco. O pedido **nunca** entra como pago. |
| `... Confira o troco.` | O valor do troco é menor que o total. |

## Desligar

- **Não imprimir direto:** Mais → Impressora → desligue **Imprimir direto pelo atalho**. Os prints passam a esperar na faixa. O pedido repetido continua sendo barrado, mesmo que tenha entrado pelo WhatsApp, pelo site ou pelo painel.
- **Desligar o atalho de um celular:** Mais → Aparelhos → **Desligar atalho**. Vale na hora.

## O que é guardado

O print não fica salvo no sistema. Ele é lido pelo Gemini, do Google, como no **Ler print**. O texto lido é apagado depois de 7 dias; o pedido fica no histórico como os outros.
