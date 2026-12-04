# Corrigir o pedido por voz no card "Entendi"

Data: 2026-12-03. Design aprovado pelo Felipe pela sessão principal. Continua o
[pedido por voz](2026-12-03-pedido-por-voz-design.md).

## Por quê

Usando o "Falar pedido", o Felipe viu dois problemas:

1. Ele fala 1 unidade de um sabor e a voz põe 2 ou 3. Para refazer, precisa gravar tudo de novo.
2. Quando o sabor não existe, as 3 sugestões "Você quis dizer" às vezes não têm o certo, e não há como
   digitar nem falar o certo.

## Abordagens

- **Toque no card "Entendi" (escolhida).** O card já mostra o que a voz entendeu, logo abaixo do botão.
  Corrigir ali, com − / + e lixeira, é o caminho mais curto.
- **Correção falada ("é só uma de frango") (depois).** Útil, mas precisa de outro prompt e de uma
  conta de "o que mudar" no servidor. Fica para uma próxima vez.
- **Só usar o "No pedido" lá embaixo.** Já funciona, mas fica longe demais do card: o Felipe precisa
  rolar a tela e achar a linha certa.

## O que entra

1. **Itens editáveis no card.** Cada item que a voz pôs ganha − / + e lixeira. Eles mexem direto nas
   linhas do formulário (as mesmas de "No pedido"). O card mostra a quantidade atual da linha. − até 0
   ou a lixeira tira a linha; o item fica no card apagado, com + para pôr de volta. Toque ≥ 44 px.
2. **"Entender de novo".** O último áudio fica guardado na memória da tela até fechar o card, gravar de
   novo, "Zerar" ou salvar. O botão manda o mesmo áudio de novo e o resultado novo **substitui** o da
   tentativa anterior:
   - tira das linhas o que a tentativa anterior somou (sem passar de zero; o que o Felipe pôs à mão
     fica);
   - limpa os campos que ela preencheu e ele não editou;
   - aplica o resultado novo.
   "Falar mais" continua somando, como hoje.
3. **Sabor que não temos.** Além das sugestões:
   - **"Outro sabor"** abre ali no card uma busca no cardápio. Tocar num resultado põe o item com a
     quantidade ouvida.
   - **"Falar o sabor"** grava um áudio curto e manda para a mesma rota com `mode=item`. O prompt sabe
     que é só um sabor; a resposta só traz itens (sem endereço, pagamento ou nome). O item achado entra
     com a quantidade ouvida no pedido. Se de novo não existir, o aviso aparece ali mesmo.
   - Item resolvido fica verde ("Pôs 2× Calabresa"), com "Desfazer".
4. **Prompt.** "um/uma" é 1. Número de tamanho ("dois litros", "600 ml") não é quantidade.

## O que não entra

- Correção falada do pedido inteiro.
- Guardar o áudio em qualquer lugar fora da memória da tela.
- Mandar o pedido para a fila sozinho: continua sendo só pelo botão "Mandar pra fila".

## Como a conta funciona

- Cada tentativa guarda **quanto somou em cada linha** (chave da linha → unidades).
- − / + no card mudam a linha e também essa conta (são correções do que a voz pôs). Mexer pelo "No
  pedido" ou pela grade não muda a conta.
- Desfazer a tentativa: para cada linha, tira `mín(o que a voz somou, o que a linha tem)`.
- Campos: os que a tentativa preencheu e o Felipe não editou voltam a ficar vazios (nome, telefone,
  endereço, observação, pagamento e "retirada").
- Essas contas são funções puras com teste (`app/admin/pedido/voiceApply.ts`).
