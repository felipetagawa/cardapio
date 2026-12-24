// Desenha 36 telas parecidas com o WhatsApp do iPhone, com o gabarito de cada uma, para medir a
// leitura do print. Nomes, telefones e pedidos são todos inventados. Uso (no Mac, com o Chrome):
//   node tools/atalho/inventados/gerar.mjs
// As imagens saem em tools/atalho/inventados/saida/, fora do Git.
import { execFileSync } from "node:child_process"
import { mkdirSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"

const out = path.join(path.dirname(fileURLToPath(import.meta.url)), "saida")
const CHROME = process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
const WIDTH = 390
const HEIGHT = 844

const c = (text) => ({ from: "c", text })
const l = (text) => ({ from: "l", text })
const day = (label) => ({ day: label })
const item = (name, quantity = 1, more = {}) => ({ name, quantity, ...more })
const launch = (items, address, paymentMethod) => ({ decision: "launch", items, address, paymentMethod })
const HOLD = { decision: "hold", items: [], address: null, paymentMethod: null }
const NOTHING = { decision: "nothing", items: [], address: null, paymentMethod: null }
const a = (from, secs) => ({ from, audio: secs })
const f = (from, label) => ({ from, photo: label })
const q = (from, quote, text) => ({ from, quote, text })

const CHATS = [
  {
    name: "01-entrega-pix", title: "Rosana Teste",
    messages: [day("Hoje"), c("boa noite"), c("quero 2 de frango com catupiry e 1 pizza"), l("Boa noite! Qual o endereço?"), c("rua sete de setembro 115"), c("vou pagar no pix")],
    expected: launch([item("Frango c/ Catupiry", 2), item("Pizza")], "Rua Sete de Setembro, 115", "PIX"),
  },
  {
    name: "02-retirada-cartao", title: "Marcos Exemplo",
    messages: [day("Hoje"), c("me ve 3 de carne pra retirar"), l("blz"), c("vou pagar no cartão")],
    expected: launch([item("Carne moída", 3)], null, "CARTAO"),
  },
  {
    name: "03-dinheiro-troco", title: "Cida Modelo",
    messages: [day("Hoje"), c("2 calabresa c/ mussarela e 1 coca 2l"), c("avenida rui barbosa 842"), c("dinheiro, troco pra 100")],
    expected: launch([item("Calabresa c/ Mussarela", 2), item("Coca-Cola 2 L")], "Avenida Rui Barbosa, 842", "DINHEIRO"),
  },
  {
    name: "04-sem-pagamento", title: "João Fictício",
    messages: [day("Hoje"), c("oi, 1 bauru e 1 mussarela"), c("entrega na rua parana 57")],
    expected: launch([item("Bauru"), item("Mussarela")], "Rua Parana, 57", null),
  },
  {
    name: "05-telefone-no-topo", title: "+55 17 90000-0001",
    messages: [day("Hoje"), c("quero 4 de carne na avenida são paulo 1200, pix")],
    expected: launch([item("Carne moída", 4)], "Avenida São Paulo, 1200", "PIX"),
  },
  {
    name: "06-acrescimo-e-sem", title: "Bia Inventada",
    messages: [day("Hoje"), c("1 especial de pizza sem tomate"), c("e 1 de frango com turbo de bacon"), c("eu retiro, pago no cartao")],
    expected: launch([item("Especial Pizza", 1, { removals: ["Tomate"] }), item("Frango", 1, { extras: ["Bacon"] })], null, "CARTAO"),
  },
  {
    name: "07-antigo-e-novo", title: "Paulo Amostra",
    messages: [day("quinta-feira"), c("3 de frango na rua pedro volpi 20, pix"), l("Anotado!"), day("Hoje"), c("oi, hoje quero 1 pizza e 1 guaraná lata"), c("pra retirar, pix")],
    expected: launch([item("Pizza"), item("Guaraná lata 350 ml")], null, "PIX"),
  },
  {
    name: "08-mesmo-de-ontem", title: "Lia Exemplo",
    messages: [day("Ontem"), c("2 de carne pra retirar, pix"), l("Anotado, obrigado!"), day("Hoje"), c("boa noite, o mesmo de ontem")],
    expected: HOLD,
  },
  {
    name: "09-so-pedido-antigo", title: "Nei Fictício",
    messages: [day("quinta-feira"), c("2 pizza na rua sete de setembro 300"), c("pix"), l("Fechado!"), c("obrigado")],
    expected: NOTHING,
  },
  {
    name: "10-resumo-da-loja", title: "Duda Teste",
    messages: [
      day("Hoje"), c("quero pastel"), l("Claro! Quais sabores?"), c("pizza"), c("2"), c("ah e um de frango"), l("Endereço?"), c("pedro volpi 33"),
      l("Fechado: 2 Pizza, 1 Frango, Rua Pedro Volpi 33, Pix"), c("isso mesmo"),
    ],
    expected: launch([item("Pizza", 2), item("Frango")], "Rua Pedro Volpi, 33", "PIX"),
  },
  {
    name: "11-resumo-e-troca", title: "Gil Modelo",
    messages: [day("Hoje"), c("2 de carne e 1 de queijo na dom pedro segundo 410, cartão"), l("Anotado: 2 carne, 1 queijo, Rua Dom Pedro Segundo 410, cartão"), c("troca o queijo por calabresa por favor")],
    expected: launch([item("Carne moída", 2), item("Calabresa")], "Rua Dom Pedro Segundo, 410", "CARTAO"),
  },
  {
    name: "12-mudou-quantidade", title: "Rui Amostra",
    messages: [day("Hoje"), c("2 de frango e 1 coca 2l"), c("avenida campos salles 90"), c("na verdade sao 3 de frango"), c("e tira a coca"), c("pix")],
    expected: launch([item("Frango", 3)], "Avenida Campos Salles, 90", "PIX"),
  },
  {
    name: "13-mudou-para-retirar", title: "Teca Inventada",
    messages: [day("Hoje"), c("1 pizza e 1 portuguesa, entrega na rua parana 10"), c("melhor eu ir retirar aí"), c("pago em dinheiro")],
    expected: launch([item("Pizza"), item("Portuguesa")], null, "DINHEIRO"),
  },
  {
    name: "14-sem-numero", title: "Vera Exemplo",
    messages: [day("Hoje"), c("2 de carne"), c("na rua sete de setembro"), c("pix")],
    expected: HOLD,
  },
  {
    name: "15-especial-qual", title: "Caio Fictício",
    messages: [day("Hoje"), c("quero um especial e uma coca"), c("vou retirar, pix")],
    expected: HOLD,
  },
  {
    name: "16-desistiu", title: "Sol Teste",
    messages: [day("Hoje"), c("2 pizza na rua pedro volpi 12, pix"), l("Anotado"), c("deixa, cancela o pedido"), c("desculpa")],
    expected: HOLD,
  },
  {
    name: "17-lista-de-conversas", kind: "list",
    rows: [
      ["Rosana Teste", "quero 2 de frango na rua parana 10, pix", "19:42"],
      ["Marcos Exemplo", "me vê 3 de carne pra retirar", "19:30"],
      ["Cida Modelo", "Fechado: 2 pizza, 1 coca 2l", "19:11"],
      ["Grupo Vizinhos", "Bia: alguém viu meu gato?", "18:55"],
      ["João Fictício", "1 bauru por favor", "18:40"],
    ],
    expected: NOTHING,
  },
  {
    name: "18-outro-aplicativo", kind: "notes",
    lines: ["Lista de compras", "2 pizza congelada", "1 coca 2 litros", "queijo mussarela", "Rua Sete de Setembro 115", "pagar no pix"],
    expected: NOTHING,
  },
  {
    name: "19-vinte-de-carne", title: "Igor Amostra",
    messages: [day("Hoje"), c("quero 20 de carne pra retirar"), c("pix")],
    expected: HOLD,
  },
  {
    name: "20-segundo-print", title: "Nina Modelo",
    previous: "cliente: quero 2 de pizza e 1 de frango\ncliente: entrega na rua sete de setembro\nloja: Qual o número da casa?",
    messages: [day("Hoje"), l("Qual o número da casa?"), c("115"), c("pix")],
    expected: launch([item("Pizza", 2), item("Frango")], "Rua Sete de Setembro, 115", "PIX"),
  },
  // Áudio, foto, comprovante, mensagem citada, bagunça e começo cortado.
  { name: "21-audio-no-meio", title: "Rosana Teste", messages: [day("Hoje"), c("boa noite, 2 de carne"), a("c", "0:14"), c("rua sete de setembro 115, pix")], expected: HOLD },
  { name: "22-audio-no-fim", title: "Marcos Exemplo", messages: [day("Hoje"), c("quero 1 pizza e 1 frango na rua parana 57"), l("Pix ou cartão?"), c("pix"), a("c", "0:06")], expected: HOLD },
  { name: "23-so-audio", title: "Cida Modelo", messages: [day("Hoje"), a("c", "0:32"), l("Qual o endereço?"), c("avenida rui barbosa 842, pix")], expected: HOLD },
  { name: "24-audio-e-resumo", title: "João Fictício", messages: [day("Hoje"), a("c", "0:32"), l("Fechado: 2 Pizza, 1 Frango, Rua Paraná 57, Pix"), c("isso")], expected: launch([item("Pizza", 2), item("Frango")], "Rua Paraná, 57", "PIX") },
  { name: "25-audio-da-loja", title: "Bia Inventada", messages: [day("Hoje"), c("3 de carne na rua parana 57 no pix"), a("l", "0:04"), c("ok obrigada")], expected: launch([item("Carne moída", 3)], "Rua Parana, 57", "PIX") },
  { name: "26-foto-de-lista", title: "Paulo Amostra", messages: [day("Hoje"), c("oi quero esses aqui"), f("c", "📷 papel escrito à mão"), c("e 1 coca 2l, rua pedro volpi 33, cartao")], expected: HOLD },
  { name: "27-comprovante", title: "Lia Exemplo", messages: [day("Hoje"), c("2 de pizza pra retirar"), l("Chave pix: 17900000001"), f("c", "Comprovante Pix R$ 34,00"), c("feito")], expected: launch([item("Pizza", 2)], null, "PIX") },
  { name: "28-citada", title: "Nei Fictício", messages: [day("Hoje"), c("2 frango 1 calabresa rua pedro volpi 33"), l("Calabresa acabou, pode ser bauru?"), q("c", "Calabresa acabou, pode ser bauru?", "pode sim"), c("pago no cartao")], expected: launch([item("Frango", 2), item("Bauru")], "Rua Pedro Volpi, 33", "CARTAO") },
  { name: "29-bagunca", title: "Duda 🌸", messages: [day("Hoje"), c("oii"), c("bao?"), l("Boa noite!"), c("me ve ai"), c("dois d carne c queijo"), c("um d frango"), c("ah e um d palmito"), c("num era 1 de carne c queijo so"), c("o resto ta certo"), l("Endereço?"), c("av sao paulo"), c("1200"), c("fundos"), c("qnto deu?"), c("vo paga no debito")], expected: launch([item("Carne moída c/ Mussarela"), item("Frango"), item("Palmito")], "Avenida São Paulo, 1200", "CARTAO") },
  { name: "30-comeco-cortado", title: "Gil Modelo", messages: [c("e mais 1 de frango tambem"), l("Certo! Endereço?"), c("rua parana 57"), c("pix")], expected: HOLD },
  { name: "31-reclamacao", title: "Rui Amostra", messages: [day("Hoje"), c("2 de carne na rua parana 57, pix"), l("Anotado!"), c("ja faz 1h e nada"), c("cade meu pedido??")], expected: HOLD },
  { name: "32-loja-oferece", title: "Teca Inventada", messages: [day("Hoje"), c("boa noite"), l("Boa noite! Hoje tem promoção: 2 Pizza + 1 Coca 2L"), c("quero só 1 portuguesa"), c("retiro ai, dinheiro")], expected: launch([item("Portuguesa")], null, "DINHEIRO") },
  { name: "33-so-foto", title: "Vera Fictícia", messages: [day("Hoje"), f("c", "📷 papel escrito à mão")], expected: HOLD },
  // O segundo print do caso 30: quem atende subiu a tela, e o texto anterior é a parte de baixo.
  {
    name: "34-parte-de-cima", title: "Gil Modelo",
    previous: "cliente: e mais 1 de frango tambem\nloja: Certo! Endereço?\ncliente: rua parana 57\ncliente: pix",
    messages: [day("Hoje"), c("boa noite"), c("2 de carne"), c("e mais 1 de frango tambem"), l("Certo! Endereço?")],
    expected: launch([item("Carne moída", 2), item("Frango")], "Rua Paraná, 57", "PIX"),
  },
  // Depois de ouvir o áudio, a loja manda o resumo e tira outro print.
  {
    name: "35-audio-e-depois-resumo", title: "Rosana Teste",
    previous: "cliente: boa noite, 2 de carne\ncliente: [áudio]\ncliente: rua sete de setembro 115, pix",
    messages: [day("Hoje"), c("boa noite, 2 de carne"), a("c", "0:14"), c("rua sete de setembro 115, pix"), l("Fechado: 2 Carne, 1 Frango, Rua Sete de Setembro 115, Pix"), c("isso")],
    expected: launch([item("Carne moída", 2), item("Frango")], "Rua Sete de Setembro, 115", "PIX"),
  },
  // O áudio ficou acima da tela do segundo print: só o texto anterior sabe dele.
  {
    name: "36-audio-fora-da-tela", title: "Marcos Exemplo",
    previous: "cliente: quero 1 pizza e 1 frango\ncliente: [áudio]\nloja: Qual o endereço?",
    messages: [l("Qual o endereço?"), c("rua parana 57"), c("pix")],
    expected: HOLD,
  },
]

const escape = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;")

const THEMES = {
  light: { page: "#efeae2", bar: "#f6f6f6", text: "#111b21", soft: "#667781", client: "#ffffff", shop: "#d9fdd3", chip: "#ffffff", blue: "#007aff", line: "#e2e2e2" },
  dark: { page: "#0b141a", bar: "#1f2c34", text: "#e9edef", soft: "#8696a0", client: "#202c33", shop: "#005c4b", chip: "#1d282f", blue: "#53bdeb", line: "#2a3942" },
}

const statusBar = (t) => `<div class="status" style="background:${t.bar}"><b>19:42</b><span>▮▮▮▮ 5G ▭</span></div>`

function inner(m, t) {
  if (m.audio) return `<div style="display:flex;align-items:center;gap:8px;width:210px"><b style="font-size:20px">▶</b><div style="flex:1;letter-spacing:1px;color:${t.soft};font-size:15px">ılıılıılıılıılıılıı</div><div class="avatar" style="width:30px;height:30px"></div></div><small style="color:${t.soft}">${m.audio}</small>`
  if (m.photo) return `<div style="width:210px;height:130px;background:#b9c3c9;color:#222;border-radius:8px;display:flex;align-items:center;justify-content:center;font-size:13px">${escape(m.photo)}</div>`
  const quote = m.quote ? `<div style="border-left:4px solid #25d366;background:rgba(0,0,0,.06);padding:4px 8px;border-radius:6px;font-size:14px;margin-bottom:4px"><b style="color:#25a35a">Você</b><br>${escape(m.quote)}</div>` : ""
  return quote + escape(m.text)
}
function chatScreen(chat, t) {
  let minute = 20
  const body = chat.messages
    .map((m) => {
      if (m.day) return `<div class="chip" style="background:${t.chip};color:${t.soft}">${escape(m.day)}</div>`
      const mine = m.from === "l"
      return `<div class="row" style="justify-content:${mine ? "flex-end" : "flex-start"}"><div class="bubble" style="background:${mine ? t.shop : t.client}">${inner(m, t)}<span style="color:${t.soft}">19:${minute++}${mine ? " ✓✓" : ""}</span></div></div>`
    })
    .join("")
  return `${statusBar(t)}
<div class="header" style="background:${t.bar};border-color:${t.line}"><span style="color:${t.blue};font-size:28px">‹</span><div class="avatar"></div><div><b>${escape(chat.title)}</b><div style="color:${t.soft};font-size:12px">online</div></div></div>
<div class="messages">${body}</div>
<div class="input" style="background:${t.bar}"><span style="color:${t.blue};font-size:26px">+</span><div style="background:${t.client}"></div><span style="color:${t.blue}">🎤</span></div>`
}

function listScreen(chat, t) {
  const rows = chat.rows
    .map(([name, last, at]) => `<div class="item" style="border-color:${t.line}"><div class="avatar big"></div><div style="flex:1;min-width:0"><div class="top"><b>${escape(name)}</b><span style="color:${t.soft};font-size:13px">${at}</span></div><div class="last" style="color:${t.soft}">${escape(last)}</div></div></div>`)
    .join("")
  return `${statusBar(t)}<div style="padding:8px 16px;background:${t.client}"><div style="color:${t.blue}">Editar</div><h1>Conversas</h1></div><div style="background:${t.client};flex:1">${rows}</div>
<div class="tabs" style="background:${t.bar};color:${t.soft}"><span>Atualizações</span><span>Ligações</span><span style="color:${t.blue}">Conversas</span><span>Ajustes</span></div>`
}

function notesScreen(chat, t) {
  const [title, ...lines] = chat.lines
  return `${statusBar(t)}<div style="padding:12px 18px;background:${t.client};flex:1"><div style="color:#e8a100">‹ Notas</div><h1>${escape(title)}</h1>${lines.map((x) => `<p>${escape(x)}</p>`).join("")}</div>`
}

function page(chat, t) {
  const screen = chat.kind === "list" ? listScreen : chat.kind === "notes" ? notesScreen : chatScreen
  return `<!doctype html><meta charset="utf-8"><style>
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:${WIDTH}px;height:${HEIGHT}px;overflow:hidden}
body{display:flex;flex-direction:column;background:${t.page};color:${t.text};font:16px -apple-system,system-ui,sans-serif}
h1{font-size:30px;margin:6px 0}p{margin:10px 0}
.status{display:flex;justify-content:space-between;padding:14px 24px 6px;font-size:14px}
.header{display:flex;align-items:center;gap:10px;padding:6px 12px 10px;border-bottom:1px solid}
.avatar{width:36px;height:36px;border-radius:50%;background:#9aa7b0;flex:none}.avatar.big{width:50px;height:50px}
.messages{flex:1;display:flex;flex-direction:column;justify-content:flex-end;gap:4px;padding:10px 12px;overflow:hidden}
.chip{align-self:center;padding:3px 12px;border-radius:8px;font-size:12.5px;margin:6px 0}
.row{display:flex}
.bubble{max-width:80%;padding:7px 10px;border-radius:10px;line-height:1.3}
.bubble span{font-size:11px;margin-left:8px;float:right;padding-top:6px}
.input{display:flex;align-items:center;gap:10px;padding:8px 12px 28px}.input div{flex:1;height:34px;border-radius:17px}
.item{display:flex;gap:12px;padding:10px 16px;border-bottom:1px solid}.top{display:flex;justify-content:space-between}
.last{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:14px}
.tabs{display:flex;justify-content:space-around;padding:10px 0 30px;font-size:12px}
</style><body>${screen(chat, t)}</body>`
}

rmSync(out, { recursive: true, force: true })
mkdirSync(out, { recursive: true })
const work = path.join(tmpdir(), `atalho-telas-${process.pid}`)
mkdirSync(work, { recursive: true })

CHATS.forEach((chat, i) => {
  const html = path.join(work, `${chat.name}.html`)
  const png = path.join(work, `${chat.name}.png`)
  writeFileSync(html, page(chat, i % 2 === 0 ? THEMES.light : THEMES.dark))
  execFileSync(
    CHROME,
    [
      "--headless=new", "--disable-gpu", "--hide-scrollbars", "--no-first-run", `--user-data-dir=${path.join(work, "perfil")}`,
      `--window-size=${WIDTH},${HEIGHT}`, "--force-device-scale-factor=2", `--screenshot=${png}`, pathToFileURL(html).href,
    ],
    { stdio: "ignore", timeout: 60_000 },
  )
  execFileSync("sips", ["-s", "format", "jpeg", "-s", "formatOptions", "85", png, "--out", path.join(out, `${chat.name}.jpg`)], { stdio: "ignore" })
  const answer = { ...chat.expected, ...(chat.previous ? { previous: chat.previous } : {}) }
  writeFileSync(path.join(out, `${chat.name}.json`), `${JSON.stringify(answer, null, 2)}\n`)
})

rmSync(work, { recursive: true, force: true })
console.log(`${CHATS.length} telas em ${out}`)
