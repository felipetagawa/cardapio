import { authenticateShortcut } from "@/lib/shortcut/keys"
import { NOTICE } from "@/lib/shortcut/notice"
import { processSnap } from "@/lib/shortcut/process"
import { errorInfo } from "@/lib/whatsapp/store"
import { MAX_PRINT_BYTES, mimeOf, PRINT_TYPES } from "@/lib/voice/pipeline"
import { takeVoiceSlot } from "@/lib/voice/rateLimit"

export const dynamic = "force-dynamic"
// Até duas leituras do Gemini (com o print anterior), de 15 s cada.
export const maxDuration = 60

// Entrada do atalho do iPhone. Fica fora de /api/admin: não há cookie, só a chave do aparelho.
// Responde sempre 200 em texto puro, porque o atalho mostra na notificação o que vier.
const say = (notice: string) =>
  new Response(notice, { status: 200, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } })

export async function POST(req: Request) {
  try {
    // Antes de ler o corpo: sem chave, a imagem nem é recebida.
    const device = await authenticateShortcut(req.headers.get("authorization"))
    if (!device) return say(NOTICE.failed)

    const files = (await req.formData()).getAll("images").filter((v): v is File => v instanceof File && v.size > 0)
    const file = files.length === 1 ? files[0] : null
    if (!file || !PRINT_TYPES.includes(mimeOf(file)) || file.size > MAX_PRINT_BYTES) return say(NOTICE.failed)
    if (!takeVoiceSlot(device.deviceId)) return say(NOTICE.limited)

    const image = { data: Buffer.from(await file.arrayBuffer()), mimeType: mimeOf(file) }
    return say(await processSnap(image, device.deviceId))
  } catch (e) {
    console.error("shortcut-route", errorInfo(e))
    return say(NOTICE.failed)
  }
}
