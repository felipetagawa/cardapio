import { RECEIPT_INVERT } from "@/lib/printing/constants"
import { COLS, encodeCp850, sanitize, wrap } from "@/lib/printing/text"

export type TextSize = "normal" | "tall" | "big" | "huge"

export type ReceiptText = {
  text: string
  /** normal; tall = altura dupla (32 colunas); big = 2x2 (16 colunas); huge = 3x3 (10 colunas). */
  size?: TextSize
  bold?: boolean
  align?: "left" | "center" | "right"
  /** Branco no preto (GS B), na largura toda do papel. */
  invert?: boolean
  /** Mantém os espaços do texto (colunas alinhadas, recuo). Se não couber, quebra como texto comum. */
  pre?: boolean
}

/** Imagem 1 bit para o GS v 0 (bit 1 = ponto preto). `data` em base64, `widthBytes` * `height` bytes. */
export type ReceiptImage = { widthBytes: number; height: number; data: string }

export type ReceiptLine = ReceiptText | { image: ReceiptImage }

export const CONFIRM_COMMAND = [0x1d, 0x72, 0x01]

const ALIGN = { left: 0, center: 1, right: 2 } as const
// GS ! n: largura nos bits 4-6, altura nos bits 0-2.
const SIZE_BYTE: Record<TextSize, number> = { normal: 0x00, tall: 0x01, big: 0x11, huge: 0x22 }
export const SIZE_COLS: Record<TextSize, number> = { normal: COLS, tall: COLS, big: COLS / 2, huge: Math.floor(COLS / 3) }

// Limpa cada pedaço do texto, mas mantém as sequências de espaços (o sanitize junta espaços repetidos).
function sanitizeKeepSpaces(text: string): string {
  return text
    .split(/( +)/)
    .map((part) => (part.startsWith(" ") ? part : sanitize(part)))
    .join("")
    .trimEnd()
}

function physicalLines(line: ReceiptText, width: number): string[] {
  if (line.pre) {
    const kept = sanitizeKeepSpaces(line.text)
    if (kept.length <= width) return [kept]
  }
  return wrap(sanitize(line.text), width)
}

function pad(text: string, width: number, align: "left" | "center" | "right"): string {
  const space = Math.max(0, width - text.length)
  if (align === "right") return " ".repeat(space) + text
  if (align === "center") return " ".repeat(Math.floor(space / 2)) + text + " ".repeat(Math.ceil(space / 2))
  return text + " ".repeat(space)
}

/**
 * Monta os bytes do cupom. `invert: false` (padrão: RECEIPT_INVERT) troca o inverso por negrito
 * em tamanho maior, para impressoras que não entendem GS B.
 */
export function renderEscPos(lines: ReceiptLine[], opts: { feedLines?: number; invert?: boolean } = {}): Uint8Array {
  const feed = opts.feedLines ?? 4
  const canInvert = opts.invert ?? RECEIPT_INVERT
  const out: number[] = [0x1b, 0x40, 0x1c, 0x2e, 0x1b, 0x74, 0x02]
  for (const line of lines) {
    if ("image" in line) {
      const { widthBytes, height, data } = line.image
      const bytes = Buffer.from(data, "base64")
      out.push(0x1b, 0x61, ALIGN.center, 0x1d, 0x76, 0x30, 0x00, widthBytes & 0xff, widthBytes >> 8, height & 0xff, height >> 8)
      for (const b of bytes) out.push(b)
      continue
    }
    const inverted = line.invert === true && canInvert
    // Sem inverso: o destaque vira negrito num tamanho acima.
    const size: TextSize = line.invert && !canInvert && (line.size ?? "normal") !== "huge" ? "big" : (line.size ?? "normal")
    const bold = line.bold || (line.invert === true && !canInvert)
    const width = SIZE_COLS[size]
    const align = line.align ?? "left"
    // A faixa preta pega a linha toda: o texto é completado com espaços até a largura (no 3x3 sobram
    // 24 pontos, então a faixa fica centralizada no papel).
    out.push(0x1b, 0x61, ALIGN[inverted ? (size === "huge" ? "center" : "left") : align])
    out.push(0x1b, 0x45, bold ? 1 : 0)
    out.push(0x1d, 0x21, SIZE_BYTE[size])
    if (inverted) out.push(0x1d, 0x42, 0x01)
    for (const physical of physicalLines(line, width)) {
      out.push(...encodeCp850(inverted ? pad(physical, width, align) : physical), 0x0a)
    }
    if (inverted) out.push(0x1d, 0x42, 0x00)
  }
  out.push(0x1b, 0x61, 0x00, 0x1b, 0x45, 0x00, 0x1d, 0x21, 0x00)
  for (let i = 0; i < feed; i++) out.push(0x0a)
  out.push(...CONFIRM_COMMAND)
  return Uint8Array.from(out)
}

export function toBase64(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("base64")
}
