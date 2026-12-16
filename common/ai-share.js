/* AIに共有（全アプリ共通・2026-12-16・けいさんの声）
   ─────────────────────────────────────────────
   アプリの記録を読みやすい文章にまとめて、ふだん使っているAI（ChatGPT・Muse・Gemini・Claude など）に渡す。
   使い方（各アプリ）：
     1) 設定画面のどこかに  <div data-ai-card></div>   （「AIに共有」の欄が自動で入る）
     2) アプリの <script> のいちばん後ろ（</body> の前）に
          <script src="../common/ai-share.js?v=1"></script>
          <script>AIShare.init({ name:'アプリの名前', about:'なにの記録か（1文）', build: o => [ ['見出し', ['行','行']], … ] });</script>
        build の o は { days:日数（0＝ぜんぶ）, since:'YYYY-MM-DD'（ぜんぶのときは ''）, has(日付) , hasMs(ミリ秒) , max:1つの見出しに入れる行の目安 }
   しくみ・決まり：
     ・送るのは本人がボタンを押したときだけ。アプリからどこかへ自動で送ることはない（サーバーもAIの契約もいらない）。
     ・スマホは端末の共有画面（navigator.share）、使えない端末は「コピー」→ AIに貼る。だから、どのAIでも使える。
     ・名前・同期コード・購入コードは build に入れないこと（外のAIに渡る文章なので）。 */
(function(){
  'use strict';
  var C = null;
  var OKEY = 'aishare_opt';
  var RANGES = [[1, '今日'], [7, '7日'], [30, '30日'], [0, 'ぜんぶ']];
  var ASKS = [
    ['mem', '覚えておいて', 'これは私が使っている学習アプリの記録です。内容を覚えて、これからの相談や計画の管理に使ってください。まず、読みとれたことを短くまとめてください。'],
    ['next', '次にやること', 'これは私が使っている学習アプリの記録です。これを読んで、次にやることを優先順位の高い順に3つ、理由といっしょに教えてください。記録に書いていないことは決めつけず、足りない情報があれば質問してください。'],
    ['look', '振り返り', 'これは私が使っている学習アプリの記録です。これを読んで、できていること・直したほうがいいことを、記録のどこを見てそう思ったかといっしょに教えてください。記録に書いていないことは決めつけないでください。'],
    ['none', '記録だけ', '']
  ];
  var LINKS = [['ChatGPT', 'https://chatgpt.com/'], ['Muse', 'https://muse.ai/'], ['Gemini', 'https://gemini.google.com/'], ['Claude', 'https://claude.ai/']];
  var LIMIT = 12000;   // これより長いと、貼れないAIがあるので切る

  var opt = { days:7, ask:'mem' };
  try{ var j = JSON.parse(localStorage.getItem(OKEY) || 'null'); if(j){ if(RANGES.some(function(r){ return r[0] === j.days; })) opt.days = j.days; if(ASKS.some(function(a){ return a[0] === j.ask; })) opt.ask = j.ask; } }catch(e){}
  function saveOpt(){ try{ localStorage.setItem(OKEY, JSON.stringify(opt)); }catch(e){} }

  function esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return { '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]; }); }
  function p2(n){ return String(n).padStart(2, '0'); }
  function iso(d){ return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()); }

  function makeText(){
    var now = new Date(), since = '';
    if(opt.days){ var s = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (opt.days - 1)); since = iso(s); }
    var o = {
      days: opt.days, since: since, max: opt.days ? 60 : 200,
      has: function(d){ return !!d && (!since || String(d).slice(0, 10) >= since); },
      hasMs: function(ms){ return !!ms && (!since || iso(new Date(ms)) >= since); }
    };
    var secs = [], failed = false;
    try{ secs = (C.build(o) || []).filter(function(x){ return x && x[1] && x[1].length; }); }catch(e){ failed = true; try{ console.error('AIに共有：まとめられませんでした', e); }catch(_){} }
    if(failed) return { text:'', err:'記録をまとめられませんでした。アプリを開き直して、もう一度試してください。' };
    if(!secs.length) return { text:'', err:'この期間の記録はまだありません。期間を変えてみてください。' };
    var body = secs.map(function(x){
      var ls = x[1].filter(Boolean), more = ls.length - o.max;
      if(more > 0) ls = ls.slice(0, o.max).concat('（ほか ' + more + '件）');
      return '■ ' + x[0] + '\n' + ls.join('\n');
    }).join('\n\n');
    if(body.length > LIMIT) body = body.slice(0, LIMIT) + '\n（長いので、ここまで。期間を短くすると全部入ります）';
    var ask = ASKS.filter(function(a){ return a[0] === opt.ask; })[0][2];
    var range = opt.days === 1 ? '今日（' + since + '）' : opt.days ? since + ' 〜 ' + iso(now) : 'これまで全部';
    return { text: (ask ? ask + '\n\n' : '') + '【' + C.name + 'の記録】\n' + (C.about ? C.about + '\n' : '') + '期間：' + range + '\n送った日：' + iso(now) + '\n\n' + body + '\n' };
  }

  /* ---- 渡す ---- */
  function oldCopy(t){
    var ta = document.createElement('textarea'); ta.value = t; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
    document.body.appendChild(ta); ta.select(); ta.setSelectionRange(0, t.length);
    var ok = false; try{ ok = document.execCommand('copy'); }catch(e){}
    ta.remove(); return ok;
  }
  function copy(t){
    if(navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(t).then(function(){ return true; }, function(){ return oldCopy(t); });
    return Promise.resolve(oldCopy(t));
  }

  /* ---- 画面 ---- */
  var css = '.ais-row{display:flex;align-items:center;gap:10px;width:100%;box-sizing:border-box;text-align:left;padding:14px 16px;border-radius:14px;border:1px solid rgba(127,127,127,.35);background:transparent;color:inherit;font:inherit;cursor:pointer;margin:0 0 12px}'
    + '.ais-row b{font-weight:700}.ais-row small{display:block;font-size:12.5px;opacity:.75;font-weight:400;margin-top:2px}.ais-row .ais-ar{margin-left:auto;opacity:.6;font-size:18px}'
    + '.ais-bg{position:fixed;inset:0;z-index:2147483000;background:rgba(20,16,10,.45);display:flex;align-items:flex-end;justify-content:center}'
    + '.ais-sh{box-sizing:border-box;background:#FBF8F2;color:#1F1A16;width:100%;max-width:560px;border-radius:22px 22px 0 0;padding:16px 18px calc(18px + env(safe-area-inset-bottom));font-family:"BIZ UDPGothic",system-ui,sans-serif;font-size:16px;line-height:1.6;max-height:90vh;overflow-y:auto;text-align:left}'
    + '.ais-sh h2{margin:2px 0 4px;font-size:19px;color:#1F1A16}.ais-sh p{margin:6px 0;font-size:13.5px;color:#5A5046}'
    + '.ais-l{font-size:13px;font-weight:700;color:#5A5046;margin:12px 0 6px}'
    + '.ais-chips{display:flex;flex-wrap:wrap;gap:6px}.ais-chips button,.ais-chips a{padding:8px 14px;border-radius:999px;border:0;background:#EAE2D2;color:#5A5046;font-weight:700;font-size:14.5px;font-family:inherit;line-height:1.4;cursor:pointer;text-decoration:none}.ais-chips button.on{background:#2B3A67;color:#fff}'
    + '.ais-pre{box-sizing:border-box;white-space:pre-wrap;overflow-wrap:anywhere;background:#fff;border:1px solid #DCD2BF;border-radius:12px;padding:10px 12px;font-size:13px;line-height:1.65;max-height:30vh;overflow-y:auto;color:#1F1A16;user-select:text;-webkit-user-select:text}'
    + '.ais-b{display:block;width:100%;padding:13px;border-radius:14px;border:0;font-weight:700;font-size:16px;font-family:inherit;cursor:pointer;margin-top:10px;background:#EAE2D2;color:#1F1A16}.ais-b.pri{background:#2B3A67;color:#fff}.ais-b:disabled{opacity:.4;cursor:default}'
    + '.ais-msg{min-height:1.6em;margin:8px 0 0!important;font-weight:700;color:#2B3A67!important;text-align:center}';
  function addCSS(){ if(document.getElementById('ais-css')) return; var s = document.createElement('style'); s.id = 'ais-css'; s.textContent = css; (document.head || document.documentElement).appendChild(s); }

  function open(){
    if(!C) return;
    addCSS();
    var canShare = !!navigator.share, cur = null;
    var bg = document.createElement('div'); bg.className = 'ais-bg';
    bg.innerHTML = '<div class="ais-sh" role="dialog" aria-label="AIに共有"><h2>📤 AIに共有</h2>'
      + '<p>' + esc(C.name) + 'の記録を文章にまとめて、ふだん使っているAIに渡せます。</p>'
      + '<div class="ais-l">いつの記録？</div><div class="ais-chips" data-r>' + RANGES.map(function(r){ return '<button type="button" data-days="' + r[0] + '">' + r[1] + '</button>'; }).join('') + '</div>'
      + '<div class="ais-l">AIへのお願い</div><div class="ais-chips" data-q>' + ASKS.map(function(a){ return '<button type="button" data-ask="' + a[0] + '">' + a[1] + '</button>'; }).join('') + '</div>'
      + '<div class="ais-l">送る文章（送る前に確かめてね）</div><div class="ais-pre"></div>'
      + (canShare ? '<button type="button" class="ais-b pri" data-share>AIのアプリをえらんで送る</button>' : '')
      + '<button type="button" class="ais-b' + (canShare ? '' : ' pri') + '" data-copy>文章をコピーする</button>'
      + '<p class="ais-msg" aria-live="polite"></p>'
      + '<div class="ais-l">コピーしてAIを開く（開いたら貼りつけて送る）</div><div class="ais-chips" data-l>' + LINKS.map(function(l){ return '<a href="' + l[1] + '" target="_blank" rel="noopener">' + l[0] + '</a>'; }).join('') + '</div>'
      + '<p>' + (canShare ? '送る画面に使いたいAIが出ないときは、コピーして貼りつけてください。<br>' : '') + '名前や同期コードは入りません。自分で書いた文はそのまま入るので、人に見せたくないことが入っていないか確かめてください。写真は送られません。</p>'
      + '<button type="button" class="ais-b" data-close>閉じる</button></div>';
    document.body.appendChild(bg);
    var q = function(s){ return bg.querySelector(s); }, msg = q('.ais-msg');
    function draw(){
      Array.prototype.forEach.call(bg.querySelectorAll('[data-days]'), function(b){ b.classList.toggle('on', Number(b.getAttribute('data-days')) === opt.days); });
      Array.prototype.forEach.call(bg.querySelectorAll('[data-ask]'), function(b){ b.classList.toggle('on', b.getAttribute('data-ask') === opt.ask); });
      cur = makeText();
      q('.ais-pre').textContent = cur.text || cur.err; q('.ais-pre').scrollTop = 0;
      q('[data-copy]').disabled = !cur.text; if(q('[data-share]')) q('[data-share]').disabled = !cur.text;
      msg.textContent = '';
    }
    function doCopy(){ return copy(cur.text).then(function(ok){ msg.textContent = ok ? 'コピーしました。AIに貼りつけて送ってください' : 'コピーできませんでした。上の文章を長押ししてコピーしてください'; return ok; }); }
    var close = function(){ bg.remove(); };
    bg.addEventListener('click', function(e){
      e.stopPropagation();
      if(e.target === bg){ close(); return; }
      var b = e.target.closest('button,a'); if(!b) return;
      if(b.hasAttribute('data-days')){ opt.days = Number(b.getAttribute('data-days')); saveOpt(); draw(); }
      else if(b.hasAttribute('data-ask')){ opt.ask = b.getAttribute('data-ask'); saveOpt(); draw(); }
      else if(b.hasAttribute('data-close')) close();
      else if(b.hasAttribute('data-copy')) doCopy();
      else if(b.hasAttribute('data-share')) navigator.share({ text: cur.text }).catch(function(e){ if(!(e && e.name === 'AbortError')) doCopy(); });
      else if(b.tagName === 'A' && cur.text) doCopy();   // 開くのはリンクにまかせる
    });
    draw();
  }

  function paint(){
    if(!C) return;
    Array.prototype.forEach.call(document.querySelectorAll('[data-ai-card]'), function(c){
      if(c.firstChild) return;
      addCSS();
      c.innerHTML = '<button type="button" class="ais-row"><span style="font-size:22px">📤</span><span><b>AIに共有</b><small>記録を ChatGPT・Muse など、使っているAIに渡せます</small></span><span class="ais-ar">›</span></button>';
      c.firstChild.onclick = function(e){ e.stopPropagation(); open(); };
    });
  }
  // アプリが画面を描きなおしても、目印（data-ai-card）があれば入れなおす
  var pending = false;
  function schedule(){ if(pending) return; pending = true; setTimeout(function(){ pending = false; paint(); }, 0); }
  function init(cfg){
    C = cfg; paint();
    try{ new MutationObserver(schedule).observe(document.body, { childList:true, subtree:true }); }catch(e){}
  }
  window.AIShare = { init: init, open: open, _text: function(days, ask){ if(days != null) opt.days = days; if(ask) opt.ask = ask; return makeText(); } };
})();
