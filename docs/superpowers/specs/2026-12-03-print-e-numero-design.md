# "Ler print", número da casa separado e tempo de cada etapa

Data: 2026-12-03. Aprovado pelo Felipe pela sessão principal. Prioridade: pouco atrito, fluxo corrido.

## Por quê

- Muitos pedidos chegam por WhatsApp. Hoje o Felipe lê a conversa e digita (ou fala) tudo de novo.
- O número da casa some no meio do endereço e é o dado que mais falta na entrega.
- Para saber onde a voz demora (upload, Gemini, conferência), precisamos medir.

## Abordagens

### Ler print

- **Rota irmã `/api/admin/print-order` com o mesmo pipeline (escolhida).** Mesmo login, mesmo limite de
  pedidos (compartilhado com a voz), mesma conferência no servidor (cardápio, rua pela lista de ruas,
  telefone, pagamento) e mesma resposta, então o card "Entendi" inteiro (− / +, Outro sabor, rua corrigida,
  "Entender de novo") serve sem mudança. Só o prompt e o tipo de arquivo mudam.
- **Mesma rota da voz com um campo a mais.** Funciona, mas mistura áudio e imagem na mesma validação de
  tipo e de tamanho; os erros ficam confusos.
- **Ler o texto no navegador (OCR) e mandar texto.** Mais um peso no celular e pior com balões e emojis; o
  Gemini já lê imagem pelo mesmo preço.

Detalhes:
- `<input type="file" accept="image/*" multiple>`: no iPhone abre as fotos. 1 a 3 imagens; mais que 3,
  avisa e usa as 3 primeiras (o servidor recusa mais que 3).
- No navegador, cada imagem é reduzida (lado maior 1600 px, JPEG): fica rápido e abaixo do limite.
- Prompt próprio para print de conversa do WhatsApp: o pedido pode estar em várias mensagens; mensagens da
  loja (balões à direita) só valem se confirmarem o pedido; o nome do contato no topo pode ser o do
  cliente.
- "Entender de novo" reenvia as mesmas imagens e substitui, como na voz.

### Número da casa

- **Campo "Nº" ao lado do endereço, só no painel; grava junto como hoje (escolhida).** Ao salvar, o texto
  continua "Rua X, 115" no mesmo campo do pedido: sem migration, e fila, cupom e saída não mudam. Pedido
  antigo é separado pelo último ", número".
- **Coluna nova no banco.** Mais limpo a longo prazo, mas exige migration e mexer em fila, cupom, saída e
  link do cliente. Não vale agora.

Quem preenche os dois: voz, print, cliente conhecido e a sugestão do Google (rua → Endereço, número →
Nº). A correção de rua da voz mexe só na rua. Entrega sem número: "Nº" em âmbar.

### Tempo de cada etapa

- **Log no servidor (`console.info`), escolhida:** leitura do upload, chamada ao Gemini, conferência e
  total, em ms, e o modelo. Sem dado pessoal. Nada aparece no celular.

## O que não entra

- Link do cliente continua com um campo só de endereço.
- Guardar as imagens: elas só passam pela rota, como o áudio.
- Mandar o pedido para a fila sozinho.
