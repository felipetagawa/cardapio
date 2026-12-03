"""Desenha um cupom ESC/POS (os bytes de verdade que vão para a impressora) como PNG de 384 pontos.

Uso: python3 tools/cupom/render.py cupom.bin cupom.png
Entende o que lib/printing/escpos.ts manda: ESC @, FS ., ESC t, ESC a, ESC E, GS ! , GS B, GS v 0, GS r.
Letra 12 x 24 pontos (fonte A de uma impressora de 58 mm, 32 colunas). É uma prévia, não uma cópia exata.
"""
import sys
from PIL import Image, ImageDraw, ImageFont

WIDTH, CW, CH = 384, 12, 24
FONT_PATHS = ["/System/Library/Fonts/Menlo.ttc", "/System/Library/Fonts/Monaco.ttf", "/Library/Fonts/Courier New.ttf"]

def load_font(size, bold):
    for path in FONT_PATHS:
        try:
            return ImageFont.truetype(path, size, index=1 if bold and path.endswith(".ttc") else 0)
        except Exception:
            continue
    return ImageFont.load_default()

FONT = load_font(20, False)
FONT_B = load_font(20, True)

def glyph(ch, bold, invert):
    cell = Image.new("L", (CW, CH), 0 if invert else 255)
    d = ImageDraw.Draw(cell)
    d.text((0, 1), ch, font=FONT_B if bold else FONT, fill=255 if invert else 0)
    return cell

def render(data):
    rows = []  # (image, align)
    align, bold, sw, sh, invert = 0, False, 1, 1, False
    line = []  # (cell image)
    i = 0
    def flush():
        nonlocal line
        h = max([c.size[1] for c in line] + [CH * sh])
        w = sum(c.size[0] for c in line)
        img = Image.new("L", (WIDTH, h), 255)
        x = {0: 0, 1: (WIDTH - w) // 2, 2: WIDTH - w}[align]
        for c in line:
            img.paste(c, (x, h - c.size[1]))
            x += c.size[0]
        rows.append(img)
        line = []
    while i < len(data):
        b = data[i]
        if b == 0x1B:
            cmd = data[i + 1]
            if cmd == 0x40: i += 2; continue
            if cmd == 0x61: align = data[i + 2]
            elif cmd == 0x45: bold = data[i + 2] == 1
            i += 3; continue
        if b == 0x1C: i += 2; continue
        if b == 0x1D:
            cmd = data[i + 1]
            if cmd == 0x21:
                n = data[i + 2]; sw, sh = (n >> 4) + 1, (n & 0x0F) + 1; i += 3; continue
            if cmd == 0x42: invert = data[i + 2] == 1; i += 3; continue
            if cmd == 0x76:
                wb = data[i + 4] | (data[i + 5] << 8); h = data[i + 6] | (data[i + 7] << 8)
                bits = data[i + 8:i + 8 + wb * h]
                img = Image.new("L", (WIDTH, h), 255)
                x0 = {0: 0, 1: (WIDTH - wb * 8) // 2, 2: WIDTH - wb * 8}[align]
                px = img.load()
                for y in range(h):
                    for xb in range(wb):
                        byte = bits[y * wb + xb]
                        for bit in range(8):
                            if byte & (0x80 >> bit): px[x0 + xb * 8 + bit, y] = 0
                rows.append(img); i += 8 + wb * h; continue
            i += 3; continue
        if b == 0x0A:
            flush(); i += 1; continue
        ch = bytes([b]).decode("cp850")
        line.append(glyph(ch, bold, invert).resize((CW * sw, CH * sh), Image.NEAREST))
        i += 1
    total = sum(r.size[1] for r in rows)
    paper = Image.new("L", (WIDTH, total + 24), 255)
    y = 12
    for r in rows:
        paper.paste(r, (0, y)); y += r.size[1]
    return paper

if __name__ == "__main__":
    data = open(sys.argv[1], "rb").read()
    render(data).convert("1").save(sys.argv[2])
    print(sys.argv[2])
