import { BIG_COLS, COLS, encodeCp850, sanitize, wrap } from "@/lib/printing/text"

export type ReceiptLine = {
  text: string
  size?: "normal" | "big"
  bold?: boolean
  align?: "left" | "center" | "right"
}

export const CONFIRM_COMMAND = [0x1d, 0x72, 0x01]

const ALIGN = { left: 0, center: 1, right: 2 } as const

export function renderEscPos(lines: ReceiptLine[], opts: { feedLines?: number } = {}): Uint8Array {
  const feed = opts.feedLines ?? 4
  const out: number[] = [0x1b, 0x40, 0x1c, 0x2e, 0x1b, 0x74, 0x02]
  for (const line of lines) {
    const big = line.size === "big"
    out.push(0x1b, 0x61, ALIGN[line.align ?? "left"])
    out.push(0x1b, 0x45, line.bold ? 1 : 0)
    out.push(0x1d, 0x21, big ? 0x11 : 0x00)
    for (const physical of wrap(sanitize(line.text), big ? BIG_COLS : COLS)) {
      out.push(...encodeCp850(physical), 0x0a)
    }
  }
  out.push(0x1b, 0x61, 0x00, 0x1b, 0x45, 0x00, 0x1d, 0x21, 0x00)
  for (let i = 0; i < feed; i++) out.push(0x0a)
  out.push(...CONFIRM_COMMAND)
  return Uint8Array.from(out)
}

export function toBase64(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("base64")
}
