/* 英検 単熟語アプリの「購入コード」（6つの級で共通）
   2026-12-04 にヒラさんが決めた売り方：
     ・級ごとに 980円（買い切り）。決済は Stripe、コードの発行と確認は Google Apps Script（server/eiken-license/）
     ・買う前に最初の1日分（単語200語・熟語50個）は、カード・一覧・1分解説・テストまで全部無料で使える
     ・塾生は無料のまま（塾生コード JK-。どの級でも使える）

   アプリ側に入れるもの（index.html のメインの <script> の後ろ）：
     <script src="../common/eiken-license.js"></script>
     <script>EIKEN_LIC.install({ grade:'eiken-3', name:'英検3級 単熟語' });</script>

   考え方（Mindrest の server/license/license-gate.js と同じ）
     ・確認は最初の1回だけ。通ったら端末に保存し、以後はオフラインでも使える
     ・30日に1回だけ、裏で再確認する。通信できないときは何もしない
     ・サーバーが「無効」とはっきり答えたときだけ、無料の範囲にもどす
     ・学習の記録には一切さわらない。コードがなくても記録は消えない
     ・LICENSE_URL が空のあいだは、ゲートは何もしない（全部使える）。準備が終わる前に塾生が締め出される事故を防ぐため */
(function () {
  'use strict';

  /** コードの発行・確認をする GAS の URL（…/exec）。デプロイしたら入れる。空のあいだはゲートが働かない */
  var LICENSE_URL = 'https://script.google.com/macros/s/AKfycbyb-6lmMtTwe9GRL9lpx7W1Ba2dsmMcPJvP_S3Vj_neXo-5gDigZPUC54bCtiYWwLoIXA/exec';
  /** 販売ページ（問い合わせ先もここに書く） */
  var SHOP_URL = 'https://yuki08173123-svg.github.io/study-game/eiken/';
  var RECHECK_DAYS = 30;
  var FREE = { w: 200, i: 50 };   // 無料で使える数（1日目の分）

  /** コードに使う32文字（0・O・1・I は入れない）。サーバー側と必ず同じにする */
  var CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  /** 級ごとのコードの頭。JK は塾生コード（どの級でも使える） */
  var PREFIX = { 'eiken-5': 'G5', 'eiken-4': 'G4', 'eiken-3': 'G3', 'eiken-p2': 'P2', 'eiken-2': 'G2', 'eiken-p1': 'P1' };

  var CFG = null;
  var ASK = '購入ページの「お問い合わせ」からご連絡ください。';

  function keyLic() { return 'eiken.lic.' + CFG.grade; }
  function readLic() { try { return JSON.parse(localStorage.getItem(keyLic()) || 'null'); } catch (e) { return null; } }
  function writeLic(o) { try { localStorage.setItem(keyLic(), JSON.stringify(o)); } catch (e) {} }
  function deviceId() {
    var id = null;
    try { id = localStorage.getItem('eiken.dev.v1'); } catch (e) {}
    if (id) return id;
    id = (window.crypto && crypto.randomUUID) ? crypto.randomUUID()
      : 'd-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
    try { localStorage.setItem('eiken.dev.v1', id); } catch (e) {}
    return id;
  }

  /** 入力ゆれ（小文字・全角・ハイフン抜け）を直して「G3-XXXX-XXXX」にする。直せないときは '' */
  function normalize(s) {
    var t = String(s || '').replace(/[！-～]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xFEE0); })
      .toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (t.length !== 10) return '';
    var head = t.slice(0, 2), body = t.slice(2);
    if (head !== 'JK' && head !== PREFIX[CFG.grade]) return '';
    for (var i = 0; i < body.length; i++) if (CODE_CHARS.indexOf(body.charAt(i)) < 0) return '';
    return head + '-' + body.slice(0, 4) + '-' + body.slice(4);
  }

  function verify(code) {
    var url = LICENSE_URL + '?action=verify&grade=' + encodeURIComponent(CFG.grade)
      + '&code=' + encodeURIComponent(code) + '&device=' + encodeURIComponent(deviceId())
      + '&ua=' + encodeURIComponent(navigator.userAgent.slice(0, 120)) + '&t=' + Date.now();
    return fetch(url, { cache: 'no-store' }).then(function (r) { return r.json(); });
  }

  /** 販売の人数を数える（common/eiken-count.js）。読みこめていないときは何もしない */
  function count(step) { if (CFG && window.EIKEN_COUNT) EIKEN_COUNT.hit(step, CFG.grade); }

  function reasonText(reason) {
    if (reason === 'grade') return 'このコードは別の級のものです。' + CFG.name + ' のコード（' + PREFIX[CFG.grade] + '- から始まる）を入れてください。';
    if (reason === 'notfound') return 'そのコードは見つかりませんでした。もう一度ご確認ください。';
    if (reason === 'revoked') return 'このコードは今は使えません。' + ASK;
    if (reason === 'toomany') return 'このコードで使える台数（5台）をこえています。機種変更などのときは' + ASK;
    if (reason === 'busy') return '混み合っています。少し待ってからもう一度お試しください。';
    return 'うまく確認できませんでした。もう一度お試しください。';
  }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  var API = {
    /** 全部使えるか（購入済み・塾生コード・ゲートの準備前） */
    unlocked: function () { if (!LICENSE_URL) return true; var l = readLic(); return !!(l && l.code); },
    freeN: function (book) { return FREE[book] || 0; },

    /** 開こうとした番号（0から）の並びのうち、使える分だけを返す。1つも使えないときは購入の案内を出して null */
    guard: function (ids, book) {
      if (API.unlocked() || !ids) return ids;
      var n = FREE[book] || 0;
      var ok = ids.filter(function (i) { return i < n; });
      if (ok.length) count('start');
      if (ok.length === ids.length) return ids;
      if (!ok.length) { API.showBuy(); return null; }
      if (window.toast) toast('無料の分（' + n + (book === 'i' ? '個' : '語') + 'まで）だけにしました');
      return ok;
    },

    /** 無料の1日分を終えた人に出すカード（テストの結果・「今日」の画面）。o = { free, words, idioms, exam } */
    nextHTML: function (o) {
      if (API.unlocked()) return '';
      count('done');
      return '<div class="card" style="border-color:var(--gold);background:var(--gold-soft);text-align:left"><h3>無料の' + esc(o.free) + 'が終わりました</h3>'
        + '<p style="margin:6px 0 0">' + esc(o.exam) + '続きは、' + esc(CFG.name.replace(/ .*/, '')) + 'の単語' + o.words.toLocaleString() + '語と熟語' + o.idioms + '個が全部使えて <b>980円（税込）</b>。買い切りで、月額はかかりません。</p>'
        + '<p class="dim" style="margin:6px 0 0">いままでの記録は、そのまま残ります。</p>'
        + '<button class="btn" data-el="buy" style="margin-top:12px">続きを使う</button></div>';
    },

    /** 購入の案内とコードの入力 */
    showBuy: function () {
      var bg = window.sheet('<h2>2日目からは購入して使えます</h2>'
        + '<p>' + esc(CFG.name) + ' は、最初の1日分（単語' + FREE.w + '語・熟語' + FREE.i + '個）を無料で使えます。'
        + 'その先を使うには、購入したときに出るコードを入れてください。</p>'
        + '<p class="dim">980円（税込）・買い切り・月額なし。1つのコードで5台まで使えます。いままでの記録はそのまま残ります。</p>'
        + '<a class="btn" href="' + SHOP_URL + CFG.grade.replace('eiken-', '') + '/#' + CFG.grade + '" target="_blank" rel="noopener" style="display:block;text-align:center;text-decoration:none">購入ページを開く</a>'
        + '<div style="margin-top:18px;font-weight:600">コードを持っている人</div>'
        + '<input id="elCode" type="text" inputmode="latin" autocapitalize="characters" autocomplete="off" autocorrect="off" spellcheck="false"'
        + ' placeholder="' + PREFIX[CFG.grade] + '-XXXX-XXXX" maxlength="14" style="width:100%;box-sizing:border-box;margin-top:6px;padding:13px 10px;font-size:18px;text-align:center;letter-spacing:.08em;border-radius:12px;border:1px solid #ccc">'
        + '<button class="btn sub" id="elGo" style="margin-top:8px">コードを確かめる</button>'
        + '<div id="elMsg" class="dim" style="min-height:22px;margin-top:8px"></div>'
        + '<p class="dim" style="font-size:12px">塾生は、塾で配られた JK- から始まるコードを入れてください。</p>');
      var inp = bg.querySelector('#elCode'), go = bg.querySelector('#elGo'), msg = bg.querySelector('#elMsg');
      inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') go.click(); });
      go.onclick = function () {
        var code = normalize(inp.value);
        if (!code) { msg.textContent = PREFIX[CFG.grade] + '- か JK- から始まる12文字のコードを入れてください。'; return; }
        go.disabled = true; msg.textContent = '確かめています…';
        verify(code).then(function (res) {
          if (res && res.ok) {
            writeLic({ code: code, type: res.type, at: Date.now() });
            msg.textContent = 'ありがとうございます。全部の単語と熟語が使えるようになりました。';
            setTimeout(function () { bg.remove(); if (window.renderAll) renderAll(); }, 900);
            return;
          }
          go.disabled = false; msg.textContent = reasonText(res && res.reason);
        }).catch(function () { go.disabled = false; msg.textContent = '通信できませんでした。電波のよい場所でもう一度お試しください。'; });
      };
    },

    /** 設定の画面に足す行（準備前は何も出さない） */
    settingsHTML: function () {
      if (!LICENSE_URL) return '';
      var l = readLic();
      return '<div class="card"><h3>購入コード</h3>'
        + (l && l.code ? '<p>' + (l.type === 'juku' ? '塾生コード' : '購入済み') + '：<b>' + esc(l.code) + '</b>。全部の単語と熟語が使えます。</p>'
          : '<p>いまは最初の1日分（単語' + FREE.w + '語・熟語' + FREE.i + '個）を無料で使えます。</p><button class="btn" data-el="buy">コードを入れる・購入する</button>')
        + '</div>';
    },

    install: function (cfg) {
      CFG = cfg;
      if (cfg.free) FREE = cfg.free;   // 級ごとの1日目の数（例：5級は単語100語・熟語25個）。書かなければ 200語・50個
      if (cfg.off) LICENSE_URL = '';   // 販売を始める前の級は off:true（ゲートは何もしない）。販売開始のときに off を消す
      if (LICENSE_URL) { var sc = document.createElement('script'); sc.src = '../common/eiken-count.js?v=1'; document.head.appendChild(sc); }
      var l = readLic();
      if (LICENSE_URL && l && l.code && Date.now() - (l.at || 0) > RECHECK_DAYS * 86400000) {
        verify(l.code).then(function (res) {
          if (res && res.ok) { l.at = Date.now(); writeLic(l); return; }
          if (res && (res.reason === 'revoked' || res.reason === 'notfound')) {
            try { localStorage.removeItem(keyLic()); } catch (e) {}
            if (window.renderAll) renderAll();
          }
        }).catch(function () {});
      }
      document.addEventListener('click', function (e) {
        if (e.target.closest && e.target.closest('[data-el=buy]')) API.showBuy();
      });
    }
  };

  window.EIKEN_LIC = API;
})();
