#!/usr/bin/env python3
"""英検アプリの「級ごとの販売ページ」を作る（2026-12-09 ヒラさん「級ごとのページを作る」）。

    python3 tools/eiken_shop_pages.py

元にするのは入口のページ eiken/index.html（デザイン・文言・特商法の表記はそこが正本）。
そこから eiken/<級>/index.html を6つ作る（5 / 4 / 3 / p2 / 2 / p1）。画像は eiken/<級>/img/（tools/shop_shots.sh で撮る）。
販売を始めるときは、下の GRADES の sale を True にして作り直す（False の間は購入ボタンが「準備中」になる）。
"""
import json, os, re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BASE = "https://yuki08173123-svg.github.io/study-game/"

# slug: ページの場所 eiken/<slug>/ ・ app: アプリの場所 ・ sale: 販売中か
GRADES = [
    dict(slug="5",  app="eiken-5",  name="5級",   words=600,  idioms=100, sale=False, link="https://buy.stripe.com/8x24gz1Dy7t6f3u3St9EI0x"),
    dict(slug="4",  app="eiken-4",  name="4級",   words=700,  idioms=150, sale=False, link="https://buy.stripe.com/8x28wPcic6p2bRiex79EI0w"),
    dict(slug="3",  app="eiken-3",  name="3級",   words=1000, idioms=300, sale=True,  link="https://buy.stripe.com/8x23cv4PK7t68F62Op9EI0t"),
    dict(slug="p2", app="eiken-p2", name="準2級", words=1400, idioms=400, sale=True , link="https://buy.stripe.com/aFadR91DycNq4oQcoZ9EI0u"),
    dict(slug="2",  app="eiken-2",  name="2級",   words=1400, idioms=400, sale=True , link="https://buy.stripe.com/7sY7sL5TOcNq5sU60B9EI0v"),
    dict(slug="p1", app="eiken-p1", name="準1級", words=1600, idioms=500, sale=True , link="https://buy.stripe.com/4gMfZhgys28MaNe88J9EI0y"),
]
# 1分解説の見本の音声（単語の番号・熟語の番号。3級は入口のページと同じ find / because of ~）
SAMPLE = {"eiken-3": (5, 117)}


def load(app, name):
    s = open(os.path.join(ROOT, app, name), encoding="utf-8").read()
    s = s[s.index("= [") + 2: s.rindex("]") + 1]
    s = re.sub(r"//[^\n\"]*\n", "\n", s)                      # 行の頭のコメント
    return json.loads(re.sub(r",\s*\]$", "]", s))


def sub(s, old, new, count=1):
    n = s.count(old)
    if n < count: raise SystemExit(f"元のページに見つからない：{old[:60]!r}（{n} か所）")
    return s.replace(old, new)


def build(g, tpl):
    app, nm, slug = g["app"], g["name"], g["slug"]
    W, I = f"{g['words']:,}", f"{g['idioms']:,}"
    words, idioms = load(app, "words.js"), load(app, "idioms.js")
    wi, ii = SAMPLE.get(app, (5, 17))
    w, i = words[wi - 1], idioms[ii - 1]
    wf, iff = str(wi).zfill(4), str(ii).zfill(3)
    fw, fi = re.search(r"const PERS0 = \{ w:(\d+), i:(\d+) \}", open(os.path.join(ROOT, app, "index.html"), encoding="utf-8").read()).groups()
    s = tpl.replace("単語200語・熟語50個", f"単語{fw}語・熟語{fi}個")   # 無料の1日目の数は級ごとにちがう
    # 頭
    s = sub(s, "<title>英検 単熟語アプリ｜1日目は無料で全部ためせる</title>", f"<title>英検{nm} 単熟語アプリ｜1日目は無料で全部ためせる</title>")
    s = sub(s, '<meta name="description" content="英検5級〜準1級の単語と熟語を、毎日の予定・1分解説の音声・テスト・まちがえた語のくり返しで覚えきるアプリ。各級980円（税込）・買い切り。最初の1日分は無料。">',
            f'<meta name="description" content="英検{nm}の英単語{W}語・英熟語{I}個を、毎日の予定・1分解説の音声・テスト・まちがえた語のくり返しで覚えきるアプリ。980円（税込）・買い切り。最初の1日分は無料。">')
    s = sub(s, '<meta property="og:title" content="英検 単熟語アプリ｜1日目は無料で全部ためせる">', f'<meta property="og:title" content="英検{nm} 単熟語アプリ｜1日目は無料で全部ためせる">')
    s = sub(s, 'content="https://yuki08173123-svg.github.io/study-game/eiken/img/1_today.jpg"', f'content="{BASE}eiken/{slug}/img/1_today.jpg"')
    s = re.sub(r"<!-- 販売ページ（2026-12-04 作成.*?-->", f"<!-- 英検{nm}の販売ページ。tools/eiken_shop_pages.py が eiken/index.html から作る（直接書きかえない）。 -->", s, count=1, flags=re.S)
    # アプリと画像の場所（このページは eiken/<slug>/ にある）
    s = s.replace("../eiken-3/", f"../../{app}/")
    s = s.replace('src="img/', 'src="img/')
    s = sub(s, '<script src="../common/eiken-count.js?v=1" data-shop="top">', f'<script src="../../common/eiken-count.js?v=1" data-shop="{app}">')   # 人数を数える
    # ヒーロー
    s = sub(s, '<a class="brand" href="#top">', '<a class="brand" href="../">')
    s = sub(s, ">英検 単熟語アプリ</a>", f">英検{nm} 単熟語アプリ</a>")
    s = sub(s, '<span class="chip"><i></i>英検5級〜準1級</span>', f'<span class="chip"><i></i>英検{nm}</span>')
    s = sub(s, "<h1>英検の単語と熟語を、<br>", f"<h1>英検{nm}の<br>単語と熟語を、<br>")
    s = sub(s, f'<a class="btn gold" href="../../{app}/">最初の1日分を無料でためす →</a>', f'<a class="btn gold" href="../../{app}/">最初の1日分を無料でためす →</a>')
    s = sub(s, '<div class="price-line"><b>980</b>円（税込）／級・買い切り</div>', '<div class="price-line"><b>980</b>円（税込）・買い切り</div>')
    # 数
    s = sub(s, '<b>1,000<small>語</small></b><span>英単語（3級）</span>', f'<b>{W}<small>語</small></b><span>英単語（{nm}）</span>')
    s = sub(s, '<b>300<small>個</small></b><span>英熟語（3級）</span>', f'<b>{I}<small>個</small></b><span>英熟語（{nm}）</span>')
    s = sub(s, "1日の数（3級なら200語）", "1日の数（はじめは200語）")
    # 1分解説の見本
    s = sub(s, "▼ 英検3級のアプリに入っている音声です", f"▼ 英検{nm}のアプリに入っている音声です")
    s = re.sub(r'<div class="audio"><span class="w">[^<]*</span><span class="m">[^<]*</span><audio controls preload="none" src="[^"]*/w/\d+\.mp3"></audio></div>',
               f'<div class="audio"><span class="w">{w["w"]}</span><span class="m">{w["m"]}</span><audio controls preload="none" src="../../{app}/audio/w/{wf}.mp3"></audio></div>', s, count=1)
    s = re.sub(r'<div class="audio"><span class="w">[^<]*</span><span class="m">[^<]*</span><audio controls preload="none" src="[^"]*/i/\d+\.mp3"></audio></div>',
               f'<div class="audio"><span class="w">{i["w"]}</span><span class="m">{i["m"]}</span><audio controls preload="none" src="../../{app}/audio/i/{iff}.mp3"></audio></div>', s, count=1)
    # 料金（この級だけ）＋ほかの級へのリンク
    buy = (f'<a class="btn blue" href="{g["link"]}" data-stripe="live">購入する</a>' if g["sale"]
           else '<span class="btn blue" style="opacity:.45;pointer-events:none">準備中</span>')
    tag = "販売中" if g["sale"] else "準備中"
    plan = f'''<div class="plan" id="{app}">
        <div class="top">
          <span class="tag">{tag}</span>
          <h3>英検{nm} 単熟語</h3>
          <div class="cnt">英単語{W}語・英熟語{I}個</div>
          <div class="yen"><b>980</b>円（税込）・買い切り</div>
        </div>
        <div class="body">
          <ul class="points">
            <li>全部の単語と熟語に、1分解説の音声</li>
            <li>毎日の予定・テスト・くり返しを自動で</li>
            <li>1つのコードで5台まで</li>
            <li>最初の1日分は無料でためせる</li>
          </ul>
          <div class="row">
            <a class="btn line" href="../../{app}/">無料でためす</a>
            {buy}
          </div>
          <p class="pay">支払いは Stripe（クレジットカード・Apple Pay・Google Pay など）。支払いが終わると、すぐに画面とメールでコードが届きます。</p>
        </div>
      </div>'''
    others = "\n".join(
        f'        <a class="og" href="../{o["slug"]}/" style="text-decoration:none;color:inherit"><div><b>英検{o["name"]} 単熟語</b>'
        f'<span class="c">英単語{o["words"]:,}語・英熟語{o["idioms"]:,}個・980円（税込）</span></div>'
        f'<span class="w">{"販売中 ›" if o["sale"] else "準備中"}</span></a>'
        for o in GRADES if o is not g)
    s = re.sub(r'<div class="pricing">.*?\n    </div>\n  </div>\n</section>',
               f'<div class="pricing">\n      {plan}\n      <div class="others">\n        <h4>ほかの級</h4>\n{others}\n      </div>\n    </div>\n  </div>\n</section>',
               s, count=1, flags=re.S)
    s = sub(s, "<h2>級をえらぶ</h2>", f"<h2>英検{nm} 単熟語</h2>")
    s = sub(s, "<p>1つの級につき980円（税込）を1回払うだけ。月額のお金はかかりません。</p>\n    </div>\n    <div class=\"pricing\">",
            "<p>980円（税込）を1回払うだけ。月額のお金はかかりません。</p>\n    </div>\n    <div class=\"pricing\">")
    # 最後の案内と下の購入バー
    s = sub(s, f'<a class="btn gold" href="../../{app}/">英検3級を無料でためす →</a>', f'<a class="btn gold" href="../../{app}/">英検{nm}を無料でためす →</a>')
    s = s.replace('href="#eiken-3"', f'href="#{app}"')
    if not g["sale"]:                                   # 準備中の間は「購入」の文字を出さない
        s = sub(s, f'<a class="btn ghost" href="#{app}">980円で購入する</a>', f'<a class="btn ghost" href="#{app}">料金を見る</a>')
        s = sub(s, f'<a class="btn blue" href="#{app}">980円で購入</a>', '<span class="btn blue" style="opacity:.45">準備中</span>')
    return s


def index_list(tpl):
    """入口のページ eiken/index.html の「ほかの級」を、各級のページへのリンクで作り直す"""
    rows = "\n".join(
        f'        <a class="og" href="{o["slug"]}/" style="text-decoration:none;color:inherit"><div><b>英検{o["name"]} 単熟語</b>'
        f'<span class="c">英単語{o["words"]:,}語・英熟語{o["idioms"]:,}個・980円（税込）</span></div>'
        f'<span class="w">{"販売中 ›" if o["sale"] else "準備中"}</span></a>'
        for o in GRADES if o["slug"] != "3")
    block = f'<!--GRADES-->\n      <div class="others">\n        <h4>ほかの級</h4>\n{rows}\n      </div>\n      <!--/GRADES-->'
    return re.sub(r"<!--GRADES-->.*?<!--/GRADES-->", lambda m: block, tpl, count=1, flags=re.S)


def main():
    p = os.path.join(ROOT, "eiken", "index.html")
    tpl = index_list(open(p, encoding="utf-8").read())
    open(p, "w", encoding="utf-8").write(tpl)
    print("eiken/index.html（入口・ほかの級のリンク）")
    for g in GRADES:
        d = os.path.join(ROOT, "eiken", g["slug"]); os.makedirs(d, exist_ok=True)
        if not os.path.exists(os.path.join(d, "img", "1_today.jpg")):
            print(f"！ eiken/{g['slug']}/img がない → tools/shop_shots.sh {g['slug']} で撮る")
        open(os.path.join(d, "index.html"), "w", encoding="utf-8").write(build(g, tpl))
        print(f"eiken/{g['slug']}/index.html（英検{g['name']}・{'販売中' if g['sale'] else '準備中'}）")


if __name__ == "__main__":
    main()
