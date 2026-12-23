// Manda mensagens para o webhook como a Meta mandaria, para testar sem celular.
//   WHATSAPP_APP_SECRET=... node tools/whatsapp/simular.mjs http://localhost:3000 5517999990000 Ana "boa noite" "2 de carne"
import { createHmac, randomUUID } from "node:crypto"

const [url, from, name, ...texts] = process.argv.slice(2)
const secret = process.env.WHATSAPP_APP_SECRET
if (!url || !from || texts.length === 0 || !secret) {
  console.error('Uso: WHATSAPP_APP_SECRET=... node tools/whatsapp/simular.mjs <site> <número> <nome> "mensagem" ["outra"]')
  process.exit(1)
}
for (const body of texts) {
  const raw = JSON.stringify({
    object: "whatsapp_business_account",
    entry: [{
      id: "0",
      changes: [{
        field: "messages",
        value: {
          messaging_product: "whatsapp",
          metadata: { phone_number_id: process.env.WHATSAPP_PHONE_NUMBER_ID ?? "" },
          contacts: [{ profile: { name }, wa_id: from }],
          messages: [{ from, id: `simulada.${randomUUID()}`, timestamp: String(Math.floor(Date.now() / 1000)), type: "text", text: { body } }],
        },
      }],
    }],
  })
  const signature = `sha256=${createHmac("sha256", secret).update(raw).digest("hex")}`
  const res = await fetch(`${url}/api/whatsapp/webhook`, { method: "POST", headers: { "Content-Type": "application/json", "X-Hub-Signature-256": signature }, body: raw })
  console.log(res.status, body)
}
