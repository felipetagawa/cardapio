export const COLS = 32
export const BIG_COLS = 16

// cp850 0x80-0xFF, gerada com bytes(range(128,256)).decode("cp850")
const CP850_HIGH = "ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜø£Ø×ƒáíóúñÑªº¿®¬½¼¡«»\u2591\u2592\u2593\u2502\u2524ÁÂÀ©\u2563\u2551\u2557\u255d¢¥\u2510\u2514\u2534\u252c\u251c\u2500\u253cãÃ\u255a\u2554\u2569\u2566\u2560\u2550\u256c¤ðÐÊËÈıÍÎÏ\u2518\u250c\u2588\u2584¦Ì\u2580ÓßÔÒõÕµþÞÚÛÙýÝ¯´\u00ad±\u2017¾¶§÷¸°¨·¹³²\u25a0\u00a0"

const HIGH_MAP = new Map<string, number>()
Array.from(CP850_HIGH).forEach((ch, i) => HIGH_MAP.set(ch, 0x80 + i))

function encodeChar(ch: string): number | null {
  const code = ch.codePointAt(0)!
  if (code >= 0x20 && code <= 0x7e) return code
  return HIGH_MAP.get(ch) ?? null
}

export function encodeCp850(text: string): number[] {
  return Array.from(text).map((ch) => encodeChar(ch) ?? 0x3f)
}

export function sanitize(text: string): string {
  const base = text
    .normalize("NFC")
    .replace(/[\u00a0\u1680\u2000-\u200a\u202f\u205f\u3000]/g, " ")
    .replace(/[\u201c\u201d\u201e]/g, '"')
    .replace(/[\u2018\u2019\u201a]/g, "'")
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\u2026/g, "...")
    .replace(/\s/g, " ")
  let out = ""
  for (const ch of base) {
    if (encodeChar(ch) !== null) {
      out += ch
      continue
    }
    const stripped = ch.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    for (const s of stripped) if (encodeChar(s) !== null) out += s
  }
  return out.replace(/ {2,}/g, " ").trim()
}

export function wrap(text: string, width: number): string[] {
  const words = text.split(" ").filter((w) => w.length > 0)
  if (words.length === 0) return [""]
  const lines: string[] = []
  let cur = ""
  for (let word of words) {
    while (word.length > width) {
      if (cur) {
        lines.push(cur)
        cur = ""
      }
      lines.push(word.slice(0, width))
      word = word.slice(width)
    }
    if (!word) continue
    if (!cur) cur = word
    else if (cur.length + 1 + word.length <= width) cur += " " + word
    else {
      lines.push(cur)
      cur = word
    }
  }
  if (cur) lines.push(cur)
  return lines
}
