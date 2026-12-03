import sys
from PIL import Image, ImageFilter
src, out, width = sys.argv[1], sys.argv[2], int(sys.argv[3])
im = Image.open(src).convert("RGB")
w, h = im.size
px = im.load()
mask = Image.new("L", (w, h), 255)
m = mask.load()
for y in range(h):
    for x in range(w):
        r, g, b = px[x, y]
        # letra vermelha/rosa: muito vermelho, pouco verde (as faíscas amarelas têm verde alto)
        if r > 180 and g < 120 and r - g > 110:
            m[x, y] = 0
mask = mask.filter(ImageFilter.MinFilter(5)).filter(ImageFilter.MaxFilter(5))
bbox = Image.eval(mask, lambda v: 255 - v).getbbox()
mask = mask.crop(bbox)
ratio = width / mask.size[0]
mask = mask.resize((width, max(1, int(mask.size[1] * ratio))), Image.LANCZOS)
mask = mask.point(lambda v: 0 if v < 140 else 255).convert("1")
mask.save(out)
print(out, mask.size)
