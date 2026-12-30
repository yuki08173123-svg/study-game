# 計画マップ シンプル・問題集マップ・解き直しマップのアイコン（v2）
# 塾生の声「3つのアイコンが似ていて見分けづらい」（2026-12-29）で作り直し。
# 表の絵をやめて、色（緑・紫・黄）と形（カレンダー・本・回る矢印）と文字（計画・問題集・直）を全部変えた。
# 使い方: python3 tools/mkicon_maps.py [出力先]   出力先を省くと、各アプリのフォルダに書く
import glob, math, os, sys, unicodedata
from PIL import Image, ImageDraw, ImageFont
S = 1024
FONT = next(p for p in glob.glob('/System/Library/Fonts/*.ttc') if 'ヒラギノ角ゴシック W8' in unicodedata.normalize('NFC', p))
W = (255, 255, 255)

def text(d, cx, cy, s, size, fill):
    f = ImageFont.truetype(FONT, size)
    a, b, c, e = d.textbbox((0, 0), s, font=f)
    d.text((cx - (a + c) / 2, cy - (b + e) / 2), s, font=f, fill=fill)

def keikaku():   # 緑：とじ具つきのカレンダーに「計画」
    G, K = (18, 140, 84), (9, 92, 54)
    im = Image.new('RGB', (S, S), G); d = ImageDraw.Draw(im)
    d.rounded_rectangle([142, 208, 882, 868], 70, fill=W)
    d.rounded_rectangle([142, 208, 882, 408], 70, fill=K); d.rectangle([142, 330, 882, 408], fill=K)
    for x in (322, 702): d.rounded_rectangle([x - 34, 130, x + 34, 306], 34, fill=W, outline=G, width=14)
    text(d, 512, 636, '計画', 330, K)
    return im

def mondaimap():   # 紫：厚みのある本に「問題集」
    P, K = (112, 58, 190), (66, 26, 128)
    im = Image.new('RGB', (S, S), P); d = ImageDraw.Draw(im)
    d.rounded_rectangle([162, 96, 862, 928], 60, fill=K)               # 裏表紙と背
    d.rectangle([286, 800, 862, 884], fill=W)                          # ページの厚み
    for y in (828, 856): d.line([(298, y), (862, y)], fill=(186, 172, 208), width=9)
    d.rectangle([286, 96, 800, 800], fill=W); d.rounded_rectangle([600, 96, 862, 800], 60, fill=W); d.rectangle([700, 700, 862, 800], fill=W)   # 表紙
    for i, c in enumerate('問題集'): text(d, 574, 226 + i * 222, c, 220, K)
    return im

def tokinaoshi():   # 黄：もう一度の赤い矢印の輪に「直」
    Y, R, K = (255, 209, 26), (214, 40, 34), (34, 30, 24)
    im = Image.new('RGB', (S, S), Y); d = ImageDraw.Draw(im)
    c, r, w = 512, 372, 92
    d.ellipse([c - r, c - r, c + r, c + r], fill=W)
    d.arc([c - r, c - r, c + r, c + r], -30, 280, fill=R, width=w)
    m = r - w / 2; t = math.radians(280); px, py = c + m * math.cos(t), c + m * math.sin(t)
    ux, uy = -math.sin(t), math.cos(t); nx, ny = math.cos(t), math.sin(t)
    d.polygon([(px + nx * 128, py + ny * 128), (px - nx * 128, py - ny * 128), (px + ux * 200, py + uy * 200)], fill=R)
    text(d, c, c + 10, '直', 390, K)
    return im

out = sys.argv[1] if len(sys.argv) > 1 else None
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
for name, fn in (('keikaku', keikaku), ('mondaimap', mondaimap), ('tokinaoshi', tokinaoshi)):
    im = fn(); to = os.path.join(out or root, name); os.makedirs(to, exist_ok=True)
    for n, s in (('icon-192-v2.png', 192), ('icon-512-v2.png', 512), ('apple-touch-icon-v2.png', 180)):
        im.resize((s, s), Image.LANCZOS).save(os.path.join(to, n))
    m = Image.new('RGB', (S, S), im.getpixel((4, 4))); k = 800   # Android は丸く切られるので、ひと回り小さく
    m.paste(im.resize((k, k), Image.LANCZOS), ((S - k) // 2,) * 2)
    m.resize((512, 512), Image.LANCZOS).save(os.path.join(to, 'icon-maskable-v2.png'))
