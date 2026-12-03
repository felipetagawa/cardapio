import { currentDevice, unauthorized } from "@/lib/auth/requireSession"
import { handleVoiceUpload } from "@/lib/voice/pipeline"

export const dynamic = "force-dynamic"
// O Gemini pode levar até 15 s; a função precisa de folga para isso.
export const maxDuration = 30

// Pedido falado → itens e campos conferidos contra o cardápio (painel logado).
export async function POST(req: Request) {
  const device = await currentDevice({ renew: true })
  if (!device) return unauthorized()
  return handleVoiceUpload(req, device.id)
}
