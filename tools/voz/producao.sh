#!/bin/sh
# Manda os áudios de exemplo para a rota de diagnóstico da voz num servidor (produção ou local).
#
# Uso:
#   sh tools/voz/gerar.sh
#   VOICE_BASE_URL=https://seu-site.vercel.app VOICE_DIAG_TOKEN=... sh tools/voz/producao.sh
#
# Precisa de VOICE_DIAG_TOKEN definido no servidor também (tirar depois do teste).
# Primeiro faz o GET (a chave e o modelo respondem?), depois um POST por áudio.
set -e
: "${VOICE_BASE_URL:?defina VOICE_BASE_URL (ex.: https://...vercel.app)}"
: "${VOICE_DIAG_TOKEN:?defina VOICE_DIAG_TOKEN (o mesmo da Vercel)}"
DIR="$(cd "$(dirname "$0")" && pwd)/audios"
URL="${VOICE_BASE_URL%/}/api/admin/voice-order/diag"

BODY="$(mktemp)"
trap 'rm -f "$BODY"' EXIT

# Mostra a resposta (JSON formatado quando dá) e o status/tempo.
show() {
  python3 -c 'import json,sys; print(json.dumps(json.load(open(sys.argv[1])), ensure_ascii=False, indent=1))' "$BODY" 2>/dev/null || cat "$BODY"
  echo "$1"
}

echo "== GET (teste da chave) =="
show "$(curl -sS -o "$BODY" -w "HTTP %{http_code} · %{time_total}s" -H "x-diag-token: $VOICE_DIAG_TOKEN" "$URL")"

for f in "$DIR"/*.m4a; do
  [ -e "$f" ] || { echo "Sem áudios: rode sh tools/voz/gerar.sh"; exit 1; }
  echo
  echo "== POST $(basename "$f") =="
  show "$(curl -sS -o "$BODY" -w "HTTP %{http_code} · %{time_total}s" \
    -H "x-diag-token: $VOICE_DIAG_TOKEN" \
    -F "audio=@$f;type=audio/mp4" \
    "$URL")"
done
