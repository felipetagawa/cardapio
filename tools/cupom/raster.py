"""Gera lib/printing/logo.ts a partir de tools/cupom/logo-termica.png (1 bit, 320 x 112).

Uso: python3 tools/cupom/raster.py tools/cupom/logo-termica.png lib/printing/logo.ts
O logo-termica.png sai de public/assets/pastelLogo.jpg com:
  python3 tools/cupom/logo.py public/assets/pastelLogo.jpg tools/cupom/logo-termica.png 320
Formato do GS v 0: cada linha tem largura/8 bytes; bit 1 = ponto preto, o bit mais alto à esquerda.
"""
import base64
import sys
from PIL import Image

src, out = sys.argv[1], sys.argv[2]
im = Image.open(src).convert("1")
w, h = im.size
assert w % 8 == 0, "largura precisa ser múltiplo de 8"
px = im.load()
data = bytearray()
for y in range(h):
    for xb in range(w // 8):
        byte = 0
        for bit in range(8):
            if px[xb * 8 + bit, y] == 0:  # preto
                byte |= 0x80 >> bit
        data.append(byte)
b64 = base64.b64encode(bytes(data)).decode()
with open(out, "w") as f:
    f.write("// Gerado por tools/cupom/raster.py a partir de tools/cupom/logo-termica.png. Não editar à mão.\n")
    f.write("// Logo do cupom em 1 bit para o GS v 0: %d x %d pontos, %d bytes.\n" % (w, h, len(data)))
    f.write("export const LOGO = {\n")
    f.write("  widthBytes: %d,\n  height: %d,\n" % (w // 8, h))
    f.write('  data: "%s",\n' % b64)
    f.write("}\n")
print(out, w, h, len(data))
