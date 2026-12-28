/* 英検アプリの販売の人数を数える（2026-12-28 ヒラさん「人数を数えて」）。
   送るのは「どの段階か」と「どの級か」だけ。名前・メール・端末の番号・学習の記録は送らない。
     shop  … 販売ページを開いた
     start … 無料の1日目を始めた（単語か熟語を1回でも開いた。購入済み・塾生コードの人は数えない）
     done  … 無料の1日目を終えた（start を数えた端末だけ）
     buy   … 購入ボタンを押した
   同じブラウザでは、級ごと・段階ごとに1回だけ数える（スマホとパソコン、Safari とホーム画面のアプリは別に数える）。
   自分の確認を数えたくないときは、販売ページを ?nocount=1 をつけて1回開く（そのブラウザは以後数えない）。
   受けとる側は server/eiken-license/license.gs の doPost、数字はスプレッドシート「英検アプリ 購入コード台帳」の「人数」 */
(function () {
  'use strict';
  var URL_ = 'https://script.google.com/macros/s/AKfycbyb-6lmMtTwe9GRL9lpx7W1Ba2dsmMcPJvP_S3Vj_neXo-5gDigZPUC54bCtiYWwLoIXA/exec';
  var HOST = 'yuki08173123-svg.github.io';   // 手元の確認は数えない
  function key(step, grade) { return 'eiken.cnt.' + grade + '.' + step; }
  function get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }

  try { if (/[?&]nocount=1/.test(location.search)) localStorage.setItem('eiken.nocount', '1'); } catch (e) {}

  function hit(step, grade) {
    try {
      if (location.hostname !== HOST || get('eiken.nocount') || get(key(step, grade)) || navigator.onLine === false) return;
      if (step === 'done' && !get(key('start', grade))) return;
      localStorage.setItem(key(step, grade), '1');   // 書けないブラウザでは、何度も数えないように送らない
      var u = URL_ + '?action=hit&step=' + step + '&grade=' + encodeURIComponent(grade);
      if (navigator.sendBeacon && navigator.sendBeacon(u)) return;
      fetch(u, { method: 'POST', mode: 'no-cors', keepalive: true }).catch(function () {});
    } catch (e) {}
  }
  window.EIKEN_COUNT = { hit: hit };

  // 販売ページ：<script src="…/eiken-count.js" data-shop="eiken-3"></script>
  var me = document.currentScript, shop = me && me.getAttribute('data-shop');
  if (shop) {
    hit('shop', shop);
    document.addEventListener('click', function (e) {
      var a = e.target.closest && e.target.closest('a[data-stripe]');
      if (a) { var box = a.closest('.plan'); hit('buy', (box && box.id) || shop); }
    }, true);
  }
})();
