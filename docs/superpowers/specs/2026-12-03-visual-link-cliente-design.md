# Visual do link do cliente: "Comanda", busca e pedido rápido

Data: 2026-12-03. Escolha do Felipe: direção 1, "Comanda". Protótipo aprovado: https://claude.ai/artifact/51iirwes5Q64NjD4SyrrbF (v5). Os acréscimos dele chegaram pela sessão principal.

## Por quê

Nas palavras do Felipe: "poderia ser um menu mais interativo e visual". Depois de ver o protótipo, pediu também:
- um jeito fácil de buscar sabores;
- um "pedido rápido": o formulário é preenchido só na primeira vez e fica salvo no aparelho.

O cliente abre o link pelo WhatsApp, no celular (quase sempre iPhone). O sucesso é ele pedir sozinho, certo e rápido.

## Objetivos

- **Cardápio "Comanda":**
  - Os salgados aparecem como um cartão por recheio (`gridRow`): espaço para a foto e as 4 versões (`gridCol`) em botões 2×2.
  - Tocou, entrou no pedido. O botão ganha − n + para ajustar.
  - Logo depois de pôr, aparece um aviso com "Desfazer".
- **Fotos:**
  - Cada recheio e cada produto avulso tem um espaço próprio. Sem foto, fica um quadro escuro com uma borda dourada, sem letras.
  - Quando houver foto (`product.image`), ela ocupa esse espaço. No cartão de recheio vale a primeira versão com foto.
- **Busca no topo:**
  - Filtra enquanto o cliente digita, ignorando acentos e maiúsculas.
  - Procura no nome, na descrição (ingredientes: "bacon", "catupiry") e no nome da categoria.
  - Nos cartões de recheio, mostra só as versões que batem.
  - Quando nada bate, mostra "nada encontrado" e um botão para limpar a busca.
- **Pedido rápido:**
  - Depois do primeiro pedido, o aparelho guarda nome, telefone, endereço e forma de pagamento. É só `localStorage`, sem login.
  - Na próxima vez, o checkout mostra um resumo "Entregar para…" com o botão "Alterar". Há também a opção "Não é você? Apagar meus dados".
- **Pedir de novo:**
  - O cardápio mostra o último pedido, com um botão que põe os mesmos itens no carrinho.
  - Preço e nome vêm do cardápio atual. O que saiu do cardápio fica de fora, e um aviso diz isso.
- **Visual da marca:**
  - Fundo preto, vermelho #e2332e, dourado só nos preços, e "papel" (#f3eee5) no resumo do pedido.
  - Letras: Newsreader para nomes e títulos, Figtree para todo o resto.
  - Ícones lucide.
- **Horário:** vem de `lib/domain/storeHours.ts` (`STORE_HOURS`).
- **Gourmet:** as descrições entram em `prisma/seedCatalog.ts`.

## O que não faz parte

- Login, conta, histórico de vários pedidos ou sincronização entre aparelhos.
- Mudanças na rota `/api/orders`, no cálculo de preço do servidor, nas validações ou na fila de pedidos. O painel `app/admin` não muda.
- Fotos geradas ou de banco de imagens.

## O que seria falhar

- Um pedido com item ou preço errado: o servidor continua recalculando tudo.
- Dados de um cliente aparecendo para outro no mesmo aparelho sem jeito de apagar.
- Um pedido feito com um endereço antigo sem que o cliente veja qual é. Por isso o endereço salvo fica sempre à mostra antes do botão de enviar.

## Abordagens consideradas

1. **Comanda (escolhida):** um cartão por recheio, a foto grande e o pedido como um papel de comanda. É visual e deixa a escolha rápida.
2. **Cardápio impresso:** a lista fiel ao cardápio de papel. Familiar, mas a foto fica pequena e continua parecendo uma lista.
3. **Padrão de app de entrega:** uma linha por produto. Todo mundo sabe usar, mas não tem a cara da loja, e os salgados viram 24 linhas.

Para o pedido rápido:
- **Escolhida:** salvar no aparelho (`localStorage`).
- **Descartado:** login por telefone, por precisar de servidor e verificação. É complexidade de verdade, e o Felipe pediu "local, talvez".

## Decisões de construção (escolhas minhas, marcadas para revisão)

- **Checkout:** continua sendo uma página própria (`/checkout`), só com o visual novo. A tela de "resumo do pedido" do protótipo vira o topo dessa página. Assim, um passo a menos e nenhuma mudança de lógica.
- **Onde ficam os dados:**
  - Cliente salvo: chave `jp_customer_v1`. Guarda nome, telefone, rua, número, complemento, bairro, referência, o ponto do mapa (se veio de sugestão do Google) e a forma de pagamento.
  - Não guarda o troco.
  - Grava só depois de um pedido aceito (201).
- **Último pedido:** chave `jp_reorder_v1`, gravada no mesmo momento.
  - Guarda os ids de produto, as quantidades e os ids de acréscimo.
  - Sai de `localStorage` porque o resumo da API traz nomes, não ids.
  - A confirmação do pedido continua em `sessionStorage` (`jp_last_order`), como hoje.
- **"Pedir de novo":** aparece só com o carrinho vazio e a loja aberta, para não duplicar sem querer.
- **Barra de categorias:** a busca e a faixa de categorias ficam presas no topo juntas. Durante a busca, a faixa some.
- **Fontes:** entram com `next/font` só no layout do site (`app/(site)/layout.tsx`). O painel continua com Poppins.
- **Testes:**
  - A lógica nova fica em funções puras em `lib/domain`, testadas com vitest: busca, agrupar o cardápio, perfil do cliente e pedir de novo.
  - A tela é conferida no navegador, no tamanho de um iPhone.

## O que fica para quem constrói

- Espaçamentos e estados finos, seguindo o protótipo v5 e o `PRODUCT.md`.
- **Gourmet em produção:** o seed só roda em banco novo. Em produção, as descrições entram pelo painel (Produtos) ou com o OK do Felipe. Não tem migração automática.
