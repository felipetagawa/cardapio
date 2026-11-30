# Teste da impressora — 30/11/2026

Testado pelo Mac do Felipe, com um programa de teste descartável (fora do projeto).

## A impressora

- Na frente: "MobilePrinter", botões POWER e FEED.
- Pelo Bluetooth ela se apresenta como **MPT-II**, fabricante **YAEN**, firmware 1.0, endereço DC:0D:51:38:B7:A3. É uma genérica, não a HPRT.
- Papel de 58 mm, **32 colunas** em letra normal: uma linha de 33 caracteres quebrou no 33º.

## Bluetooth

- **BLE: funciona.** Aparece na busca como "MPT-II" e aceita conexão sem senha.
- **Clássico: provável, mas não confirmado.** O Mac pediu a senha 1234 ao parear, porém a busca de Bluetooth clássico não a encontrou. Como o BLE funciona, não precisamos do clássico.

Serviços BLE de impressão. Os três aceitam escrita; o teste usou o primeiro:

| Serviço | Característica de escrita |
|---|---|
| E7810A71-73AE-499D-8C15-FAA9AEF0C3F2 | BEF8D6C9-9C21-4C9E-B632-BD58C1009F9F (write, writeNoResp, notify) |
| 49535343-FE7D-4AE5-8FA9-9FAFD205E455 | 49535343-8841-43F4-A8D4-ECBE34729BB3 (write, writeNoResp) |
| 18F0 | 2AF1 (write, writeNoResp) |

O tamanho máximo de escrita informado foi 182 bytes. Pedaços de 100 bytes a cada 60 ms funcionaram, num envio de 2005 bytes.

## Impressão (ESC/POS)

Tudo saiu certo, com `ESC @` + `FS .` no início:

- texto normal;
- negrito (`ESC E`);
- tamanho duplo (`GS ! 0x11`);
- centralizado (`ESC a`);
- imagem raster (`GS v 0`), uma faixa preta de 384 × 40 pontos.

A primeira tentativa saiu em branco porque o rolo estava mal encaixado.

## Acentos

Texto testado: `Pão Ação Coração É ô ç R$12,50`, enviado com `ESC t n` e cada tabela.

| Linha | ESC t n | Tabela | Resultado |
|---|---|---|---|
| A | 0 | cp437 | errado: o "ã" não existe nessa tabela |
| B | 2 | cp850 | certo |
| C | 3 | cp860 | certo |
| D | 16 | cp1252 | certo |
| E | 19 | cp858 | certo |

Escolha: **cp850 (`ESC t 2`)**, a mais comum entre as genéricas. As outras ficam como alternativa.

## Ainda falta

- **Hibernação.** Ela imprimiu depois de uns 30 a 40 minutos ligada e parada. Falta um teste de algumas horas parada, para ver se desliga sozinha.
- **Volta da energia.** Ao tirar e recolocar na tomada, ela liga sozinha?
- **LED vermelho aceso.** Ainda não sabemos se indica carregando ou bateria fraca.

## Teste das respostas da impressora (30/11)

Também pelo Mac. Perguntamos à impressora o estado dela. As respostas chegam na característica `2AF0` (serviço `18F0`).

| Pergunta | Resposta | Quando |
|---|---|---|
| `DLE EOT 1` (impressora está online?) | `12` | na hora |
| `DLE EOT 4` (tem papel?) | `12` | na hora |
| `GS r 1` | `60` | só depois de terminar de imprimir: 1,2 s num cupom de 15 linhas, 3,0 s num de 40 linhas |

Ou seja: `12` quer dizer ligada e com papel, e o `GS r 1` serve como confirmação de que o cupom acabou de sair.

**Sem papel:** a resposta ainda é desconhecida. Para descobrir: tirar o rolo, fechar a tampa e mandar `DLE EOT 4` e `GS r 1`. Anotar aqui o que vier: _(pendente)_.

## Teste ponta a ponta (30/11)

Site local + estação simulada no Mac + impressora de verdade: o pareamento com o código funcionou, o painel mostrou a estação online e "Imprimir teste" imprimiu, só ficando como IMPRESSO depois da resposta da impressora.

Cerca de 2 minutos depois de imprimir, a impressora sumiu do Bluetooth (a busca não achou). O cupom do pedido voltou para a fila sem contar como falha. Causa desconhecida: desligamento automático ou bateria fraca (a luz vermelha estava acesa numa foto anterior). Fica no teste de 8 horas em `2026-11-estacao-testes-pendentes.md`.
