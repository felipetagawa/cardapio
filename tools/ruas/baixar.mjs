// Baixa uma vez os nomes das ruas de José Bonifácio-SP do OpenStreetMap (Overpass API) e grava
// lib/maps/streets.json (versionado). Rodar de novo só quando a cidade ganhar ruas novas:
//   node tools/ruas/baixar.mjs
import { writeFileSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../lib/maps/streets.json")
const ENDPOINT = "https://overpass-api.de/api/interpreter"

// Vias com nome dentro do limite do município (admin_level 8, estado de São Paulo).
const QUERY = `
[out:json][timeout:90];
area["name"="São Paulo"]["admin_level"="4"]->.sp;
area["name"="José Bonifácio"]["admin_level"="8"]["boundary"="administrative"](area.sp)->.city;
way(area.city)["highway"]["name"];
out tags;
`

const TYPES = ["Anel Viário", "Rua", "Avenida", "Alameda", "Travessa", "Estrada", "Rodovia", "Praça", "Viela", "Largo", "Via", "Marginal", "Acesso", "Vicinal"]

// Nomes que estão errados no OpenStreetMap, conferidos com quem mora na cidade.
const FIXES = {
  "Rua Marchese Celeste Manfre": "Rua Marchese Celeste Manfredi",
}
// Trechos com nome que não são rua (postos na rodovia).
const NOT_STREET = /^posto\b/i

// "Rua Marchese Celeste Manfredi" → { type: "Rua", name: "Marchese Celeste Manfredi" }
function split(full) {
  const spaced = full.replace(/\s+/g, " ").trim()
  const clean = (FIXES[spaced] ?? spaced).replace(/^Av\.?\s+/i, "Avenida ").replace(/^R\.\s+/i, "Rua ")
  const type = TYPES.find((t) => clean.toLowerCase().startsWith(`${t.toLowerCase()} `))
  return type ? { type, name: clean.slice(type.length + 1).trim() } : { type: "", name: clean }
}

const res = await fetch(ENDPOINT, {
  method: "POST",
  headers: { "Content-Type": "application/x-www-form-urlencoded", "User-Agent": "cardapio-ruas/1.0" },
  body: new URLSearchParams({ data: QUERY }),
})
if (!res.ok) throw new Error(`Overpass ${res.status}: ${(await res.text()).slice(0, 300)}`)
const { elements } = await res.json()

const seen = new Map()
for (const el of elements) {
  const full = el.tags?.name
  if (!full || NOT_STREET.test(full.trim())) continue
  const street = split(full)
  const key = `${street.type}|${street.name}`.toLowerCase()
  if (!seen.has(key)) seen.set(key, street)
}
const streets = [...seen.values()].sort((a, b) => a.name.localeCompare(b.name, "pt-BR") || a.type.localeCompare(b.type, "pt-BR"))
writeFileSync(OUT, `${JSON.stringify({ source: "OpenStreetMap (ODbL), Overpass API", fetchedAt: new Date().toISOString().slice(0, 10), streets }, null, 1)}\n`)
console.log(`${streets.length} ruas em ${path.relative(process.cwd(), OUT)} (de ${elements.length} trechos)`)
