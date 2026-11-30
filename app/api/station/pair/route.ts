import { NextResponse } from "next/server"
import { readJson, toErrorResponse } from "@/lib/http"
import { pairStation } from "@/lib/printing/station"

export const dynamic = "force-dynamic"

const NO_STORE = { "Cache-Control": "no-store" }

// A estação troca o código de 6 números mostrado no painel por um token só dela. Sem login:
// quem chama é a placa, não um aparelho do painel.
export async function POST(req: Request) {
  try {
    const body = (await readJson(req)) as { code?: unknown; firmware?: unknown } | null
    const firmware = typeof body?.firmware === "string" ? body.firmware : undefined
    return NextResponse.json(await pairStation(String(body?.code ?? ""), { firmware }, new Date()), { headers: NO_STORE })
  } catch (e) {
    const res = toErrorResponse(e)
    res.headers.set("Cache-Control", "no-store")
    return res
  }
}
