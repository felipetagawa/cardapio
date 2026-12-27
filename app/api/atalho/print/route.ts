import prisma from "@/lib/prisma"
import { authenticateShortcut } from "@/lib/shortcut/keys"
import { NOTICE } from "@/lib/shortcut/notice"
import { receiveSnap } from "@/lib/shortcut/process"
import { inBackground } from "@/lib/whatsapp/background"
import { errorInfo } from "@/lib/whatsapp/store"
import type { VoiceMedia } from "@/lib/voice/gemini"
import { MAX_PRINT_BYTES, mimeOf, PRINT_TYPES } from "@/lib/voice/pipeline"
import { takeVoiceSlot } from "@/lib/voice/rateLimit"

export const dynamic = "force-dynamic"
// A leitura pode continuar depois da resposta: até duas do Gemini (com o print anterior), de 15 s cada.
export const maxDuration = 60

// Entrada do atalho do iPhone. Fica fora de /api/admin: não há cookie, só a chave do aparelho.
// Responde sempre 200 em texto puro, porque o atalho mostra na notificação o que vier.
/** Quanto o iPhone espera pelo resultado. A leitura leva uns 4 s; mais que isto trava quem atende. */
const ANSWER_WITHIN_MS = 8_000
const say = (notice: string) =>
  new Response(notice, { status: 200, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } })

/** O tipo da imagem pelos primeiros bytes: o iPhone nem sempre diz, ou diz errado. */
function sniff(data: Buffer): string | null {
  const ascii = (from: number, to: number) => data.toString("latin1", from, to)
  if (data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) return "image/jpeg"
  if (data[0] === 0x89 && ascii(1, 4) === "PNG") return "image/png"
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "image/webp"
  if (ascii(4, 8) === "ftyp" && /^(hei[cxms]|hev[cx]|mif1|msf1)$/.test(ascii(8, 12))) return "image/heic"
  return null
}

/**
 * O print, ou null se não serve. Vem de dois jeitos do app Atalhos: a imagem como corpo inteiro
 * ("Pedir Corpo: Arquivo", o do guia) ou num formulário, em qualquer campo.
 */
async function readImage(req: Request): Promise<VoiceMedia | null> {
  const type = (req.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase()
  // Só o motivo e o tamanho: ajuda a achar o que falta na montagem do atalho.
  const refuse = (why: string, bytes = 0) => {
    console.info("shortcut-route", { refused: why, type, bytes })
    return null
  }
  if (type === "multipart/form-data") {
    const files = Array.from((await req.formData()).values()).filter((v): v is File => v instanceof File && v.size > 0)
    if (files.length !== 1) return refuse(`${files.length} arquivos no formulário`)
    const [file] = files
    if (!PRINT_TYPES.includes(mimeOf(file))) return refuse("não é imagem", file.size)
    if (file.size > MAX_PRINT_BYTES) return refuse("grande demais", file.size)
    return { data: Buffer.from(await file.arrayBuffer()), mimeType: mimeOf(file) }
  }
  const data = Buffer.from(await req.arrayBuffer())
  if (data.length > MAX_PRINT_BYTES) return refuse("grande demais", data.length)
  const mimeType = sniff(data)
  return mimeType ? { data, mimeType } : refuse("não é imagem", data.length)
}

/** O toque de `keepShortcutAwake`: carrega a rota e abre a conexão com o banco, que é o que demora. */
export async function GET() {
  await prisma.$queryRaw`SELECT 1`.catch((e: unknown) => console.error("shortcut-route", errorInfo(e)))
  return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } })
}

/** O aviso do resultado, ou `late` se ele não vier até `deadline`. */
async function resultBy(deadline: number, reading: Promise<string>, late: string): Promise<string> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const giveUp = new Promise<string>((resolve) => (timer = setTimeout(() => resolve(late), Math.max(0, deadline - Date.now()))))
  return Promise.race([reading, giveUp]).finally(() => clearTimeout(timer))
}

export async function POST(req: Request) {
  const deadline = Date.now() + ANSWER_WITHIN_MS
  try {
    // Antes de ler o corpo: sem chave, a imagem nem é recebida.
    const device = await authenticateShortcut(req.headers.get("authorization"))
    if (!device) return say(NOTICE.failed)

    const image = await readImage(req)
    if (!image) return say(NOTICE.failed)
    if (!takeVoiceSlot(device.deviceId)) return say(NOTICE.limited)
    const { notice, reading } = await receiveSnap(image, device.deviceId)
    if (!reading) return say(notice)
    // Mesmo que o iPhone desista de esperar, a leitura vai até o fim.
    inBackground(reading)
    return say(await resultBy(deadline, reading, notice))
  } catch (e) {
    console.error("shortcut-route", errorInfo(e))
    return say(NOTICE.failed)
  }
}
