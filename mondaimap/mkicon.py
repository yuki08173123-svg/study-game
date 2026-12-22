# 問題集マップのアイコン：黒の背景＋紙の表（3列）＋赤（計画）と青（記録）の書きこみ
from PIL import Image, ImageDraw
S = 1024
def make(pad):
    im = Image.new('RGB', (S, S), (25, 25, 25)); d = ImageDraw.Draw(im)
    x0, y0, x1, y1 = 130 + pad, 230 + pad * .7, 894 - pad, 794 - pad * .7
    d.rectangle([x0, y0, x1, y1], fill=(255, 255, 255))
    h = (y1 - y0) / 6; gap = (x1 - x0) * .045; cw = (x1 - x0 - gap * 2) / 3
    d.rectangle([x0, y0, x1, y0 + h], fill=(233, 233, 233))
    for i in range(3):
        a = x0 + i * (cw + gap)
        for r in range(1, 6):
            y = y0 + r * h
            d.line([(a, y), (a + cw, y)], fill=(25, 25, 25), width=12 if r == 1 else 6)
            n = [5, 3, 0][i]
            if r <= n:
                m = y + h / 2
                d.line([(a + cw * .12, m), (a + cw * .44, m)], fill=(214, 58, 46), width=26)
                if i == 0 or r <= 1: d.line([(a + cw * .56, m), (a + cw * .88, m)], fill=(38, 103, 205), width=26)
        if i < 2: d.rectangle([a + cw, y0 + h, a + cw + gap, y1], fill=(25, 25, 25))
    return im
b = make(0)
for n, s in [('icon-192-v1.png', 192), ('icon-512-v1.png', 512), ('apple-touch-icon-v1.png', 180)]: b.resize((s, s), Image.LANCZOS).save(n)
make(90).resize((512, 512), Image.LANCZOS).save('icon-maskable-v1.png')
