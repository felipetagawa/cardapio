import { NextResponse, type NextRequest } from "next/server"
import { readJson, toErrorResponse } from "@/lib/http"
import { authenticateStation, parsePollRequest, pollStation } from "@/lib/printing/station"

export const dynamic = "force-dynamic"

const NO_STORE = { "Cache-Control": "no-store" }

// Consulta da estação: sinal de vida, resultados e o próximo trabalho numa chamada só.
// Fica fora do login do painel; vale o token da estação.
export async function POST(req: NextRequest) {
  try {
    const station = await authenticateStation(req.headers.get("authorization"))
    const parsed = parsePollRequest(await readJson(req))
    return NextResponse.json(await pollStation(station, parsed, req.nextUrl.origin, new Date()), { headers: NO_STORE })
  } catch (e) {
    const res = toErrorResponse(e)
    res.headers.set("Cache-Control", "no-store")
    return res
  }
}
