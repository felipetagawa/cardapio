#!/bin/sh
# Gera áudios de pedido falado (voz Luciana do macOS) em m4a, como o iPhone grava.
# Uso: sh tools/voz/gerar.sh   →   tools/voz/audios/*.m4a
set -e
DIR="$(cd "$(dirname "$0")" && pwd)/audios"
mkdir -p "$DIR"

fala() {
  nome="$1"; texto="$2"
  say -v Luciana -o "$DIR/$nome.aiff" "$texto"
  afconvert -f m4af -d aac "$DIR/$nome.aiff" "$DIR/$nome.m4a"
  rm "$DIR/$nome.aiff"
  echo "$DIR/$nome.m4a"
}

fala entrega-normal "Duas pizza e uma coca dois litros. Entrega na Rua Sete de Setembro, quatrocentos e cinquenta, Centro. Dinheiro, troco pra cem. Nome Maria."
fala camarao "Um pastel de camarão e um de frango com catupiry. Entrega na Rua Sete de Setembro, cento e vinte. Cartão."
fala unicornios "Um calabresa com mussarela. Entrega na Rua dos Unicórnios, noventa e nove. Pix."
fala retirada-pix "Três carne moída com cheddar, vai retirar no balcão. Pix, já pago. Nome João."
fala sem-tomate-troco "Um especial pizza sem tomate e sem cebola, e um samurai. Entrega na Avenida Brasil, mil e vinte. Dinheiro, troco pra cinquenta."
# Nome e pagamento no fim, em frases curtas (o modelo chegou a perder a última frase).
fala nome-pagamento-fim "Dois frango com catupiry. Entrega na Rua Bahia, oitenta e oito. Cartão. Nome Carla."
fala retirada-dinheiro-fim "Uma pizza sem tomate e uma coca lata. Vai retirar no balcão. Dinheiro, troco pra cinquenta. Nome Pedro."
