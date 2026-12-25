# 計画マップ シンプルのアイコン：黒の背景＋紙の計画マップ（上4日・下3日＋週目標）＋赤い線（終わった予定）
from PIL import Image, ImageDraw
S = 1024
K = (25, 25, 25)
def make(pad):
    im = Image.new('RGB', (S, S), K); d = ImageDraw.Draw(im)
    x0, x1 = 120 + pad, 904 - pad
    y0 = 180 + pad * .8; H = S - 2 * y0; gap = 26; h = (H - gap) / 2; cw = (x1 - x0) / 4
    for t in range(2):
        y = y0 + t * (h + gap)
        d.rectangle([x0, y, x1, y + h], fill=(255, 255, 255))
        d.rectangle([x0, y, x1, y + h * .2], fill=(222, 222, 218))
        for c in range(1, 4): d.line([(x0 + c * cw, y), (x0 + c * cw, y + h)], fill=K, width=8)
        for c in range(4):
            for r in range(3):
                yy = y + h * (.38 + r * .22); done = t == 0 and c < 3 or t == 0 and r < 1
                goal = t == 1 and c == 3
                d.line([(x0 + c * cw + cw * .16, yy), (x0 + c * cw + cw * (.84 if not goal else .7), yy)], fill=(200, 54, 45) if done else (120, 120, 118), width=22)
    return im
b = make(0)
for n, s in [('icon-192-v1.png', 192), ('icon-512-v1.png', 512), ('apple-touch-icon-v1.png', 180)]: b.resize((s, s), Image.LANCZOS).save(n)
make(100).resize((512, 512), Image.LANCZOS).save('icon-maskable-v1.png')
