# Pedidos escritos no WhatsApp

O cliente escreve do jeito dele, a IA lê, o sistema monta o pedido e ele aparece em **Conversas** no painel. Você toca em **Lançar e imprimir** e ele entra na Fila. Sem as variáveis abaixo, nada disso aparece.

Este guia liga o **número de teste** que a Meta dá de graça. O WhatsApp da loja continua como está.

Não mande para ninguém as chaves abaixo, nem coloque neste repositório.

## 1. Criar o aplicativo na Meta
1. Abra https://developers.facebook.com/apps e entre com o seu Facebook. Na primeira vez, conclua o cadastro de desenvolvedor.
2. **Criar aplicativo** → caso de uso **Conectar-se com clientes pelo WhatsApp** → escolha (ou crie) o portfólio empresarial.
3. Em **WhatsApp → Configuração da API**: a Meta já cria um número de teste. Copie a **Identificação do número de telefone** (não é o número em si).
4. Em **Para**, adicione o seu celular e digite o código que chegar. O número de teste só responde aos celulares dessa lista (até 5).
5. Em **Configurações do app → Básico**, copie a **Chave secreta do app**.

## 2. Token que não vence
O token da tela de configuração dura cerca de um dia. O definitivo:

6. Abra https://business.facebook.com/settings/system-users e adicione um **usuário do sistema** com função **Administrador**.
7. **Atribuir ativos**: o aplicativo (controle total) e a conta do WhatsApp (controle total).
8. **Gerar token** → escolha o aplicativo → validade **Nunca** → permissões `whatsapp_business_messaging`, `whatsapp_business_management` e `business_management`.

## 3. Variáveis na Vercel
**Settings** → **Environment Variables**, só em **Production**:

| Nome | Valor |
|---|---|
| `WHATSAPP_VERIFY_TOKEN` | um texto que você inventa |
| `WHATSAPP_APP_SECRET` | passo 5 |
| `WHATSAPP_TOKEN` | passo 8 |
| `WHATSAPP_PHONE_NUMBER_ID` | passo 3 |

A leitura usa a mesma `GEMINI_API_KEY` do pedido por voz. Com clientes de verdade, ela precisa ser de um projeto **com cobrança ativa**: na chave grátis o Google pode usar os textos.

Depois: **Deployments** → três pontinhos → **Redeploy**.

## 4. Ligar a Meta ao site
9. **WhatsApp → Configuração → Webhook**: URL `https://<seu site>/api/whatsapp/webhook`, token de verificação igual ao `WHATSAPP_VERIFY_TOKEN`. **Verificar e salvar**.
10. Na lista de campos, assine **messages**.
11. **Configurações do app → Básico**: em política de privacidade, ponha `https://<seu site>/privacidade`. Depois **publique** o aplicativo. Sem publicar, só chegam os testes do próprio painel da Meta.

## 5. Testar
12. Do celular cadastrado, mande um pedido para o número de teste. Em uns 15 segundos ele aparece em **Conversas**.
13. **Responder o cliente** começa desligado: o sistema só lê. Ligado, ele pergunta o que falta e manda o resumo, só com a loja aberta.
14. **O cliente também confirma** começa desligado: só o seu toque lança.

## 6. O número da loja, sem tirar o WhatsApp do celular
O número da loja continua no WhatsApp Business do celular e também chega ao sistema, pelo **YCloud** (parceiro da Meta). O sistema **só lê**: quem conversa com o cliente é a loja, pelo celular, e quem lança é o toque em **Lançar e imprimir**. Pergunta e assunto que não é pedido não aparecem como pendentes.

Antes: WhatsApp Business **2.24.17 ou mais novo**, e saber que as listas de transmissão ficam bloqueadas, assim como mensagens temporárias, visualização única e localização em tempo real. O WhatsApp Web desconecta e é ligado de novo; o programa **WhatsApp para Windows** não serve, porque o que se escreve nele não chega ao sistema.

1. No YCloud: **Developers → Webhook → Add Endpoints**, URL `https://<seu site>/api/whatsapp/ycloud`, eventos `whatsapp.inbound_message.received` e `whatsapp.smb.message.echoes`. Copie o segredo (`whsec_…`).
2. Na Vercel, só em **Production**: `YCLOUD_WEBHOOK_SECRET` com esse segredo. Depois, **Redeploy**.
3. Só então ligue o número no YCloud, com o celular da loja na mão e fora do horário. Quando perguntar, escolha **não** compartilhar as conversas antigas.
4. Mande um pedido de outro celular. Ele aparece em **Conversas**.

Para desligar: no celular, **Configurações → Conta → Plataforma do WhatsApp Business → Desconectar**, e apague a variável na Vercel. Se o celular ficar uns 14 dias sem uso, a Meta desliga sozinha.

## Se não funcionar
- **Verificar e salvar dá erro**: o token não é igual ao da Vercel ou faltou o Redeploy.
- **Mensagem não chega**: confira os passos 10 e 11. Se estiverem certos, a conta do WhatsApp pode não estar ligada ao aplicativo: `POST /<id da conta do WhatsApp>/subscribed_apps` na API da Meta.
- **"Não consegui responder"**: o motivo aparece na própria conversa (token vencido, celular fora da lista).

## Para quem mexe no código
- `lib/whatsapp/provider.ts` conhece a Meta e `ycloud.ts`, o YCloud. `step.ts` decide, `run.ts` executa, `store.ts` grava.
- Conversas são apagadas depois de 30 dias e nunca vão para o log. Não coloque conversa de cliente neste repositório.
- Testar sem celular: `WHATSAPP_APP_SECRET=... node tools/whatsapp/simular.mjs http://localhost:3000 5517999990000 Ana "2 de carne"`.
- Medir a leitura com a IA de verdade: `GEMINI_API_KEY=... npx vitest run -c tools/whatsapp/vitest.config.ts`.
