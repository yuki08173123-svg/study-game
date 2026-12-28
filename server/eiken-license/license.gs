/**
 * 英検 単熟語アプリ（5級〜準1級の6本）の購入コード 発行・確認サーバー（Google Apps Script）
 * もとは Mindrest 用の server/license/license.gs。級ごとのコードと塾生コードに作り直した（2026-12-04）。
 *
 * やること
 *   1. Stripe の決済のあとに戻ってきたところで、支払いを確かめて、その級のコードを出す（画面とメール）
 *   2. アプリからの「このコードは使える？」に答える
 *   3. 塾生用の無料コード（JK-。どの級でも使える）をまとめて出す
 *
 * 最初にやること（くわしくは SETUP.md）
 *   - スクリプトプロパティに STRIPE_KEY（Stripe の制限付きキー・読み取りだけ）と SUPPORT_EMAIL（問い合わせ先）を入れる
 *   - エディタで setup() を1回実行する（シートができる）
 *   - ウェブアプリとしてデプロイする（アクセスできるユーザー：全員）
 *   - 下の PAYMENT_LINKS に、Stripe の支払いリンクの ID（plink_...）と級の組み合わせを書く
 */

// ===== 設定 =====================================================

/** 1つのコードで使える端末の上限（家族・機種変更・タブレット用） */
var MAX_DEVICES = 5;

/** 塾生コード（JK-・塾生みんなで共通の1つ）で使える端末の上限。漏れたら revokeCode で止めて出し直す */
var MAX_DEVICES_JUKU = 300;

var BASE = 'https://yuki08173123-svg.github.io/study-game/';
var SHOP_URL = BASE + 'eiken/';
var PRODUCT = '英検 単熟語アプリ';

/** 級ごとの名前・コードの頭・アプリの場所 */
var GRADES = {
  'eiken-5':  { name: '英検5級 単熟語',  prefix: 'G5' },
  'eiken-4':  { name: '英検4級 単熟語',  prefix: 'G4' },
  'eiken-3':  { name: '英検3級 単熟語',  prefix: 'G3' },
  'eiken-p2': { name: '英検準2級 単熟語', prefix: 'P2' },
  'eiken-2':  { name: '英検2級 単熟語',  prefix: 'G2' },
  'eiken-p1': { name: '英検準1級 単熟語', prefix: 'P1' }
};

/**
 * Stripe の支払いリンクと級の組み合わせ。支払いリンクを作ったら書き足す。
 * 例： 'plink_1AbCdEf...': 'eiken-3'
 * （支払いリンクの「メタデータ」に grade = eiken-3 を入れてある場合は、そちらも使う）
 */
var PAYMENT_LINKS = {
  'plink_1UixiYFZJ2nn4tb3bBCeH7sh': 'eiken-3',  // 3級（テスト用・2026-12-04）
  'plink_1Uj4kLFZJ2nn4tb38anRjHgh': 'eiken-3',  // 3級（本番・2026-12-05）
  'plink_1UkapXFZJ2nn4tb3A24u1K3W': 'eiken-p2', // 準2級（本番・2026-12-09）
  'plink_1UkaqWFZJ2nn4tb3GC09pCel': 'eiken-2',  // 2級（本番・2026-12-09）
  'plink_1UkarTFZJ2nn4tb3C5OvghRG': 'eiken-4',  // 4級（本番・2026-12-09）
  'plink_1UkasGFZJ2nn4tb3PDWm1I2x': 'eiken-5',  // 5級（本番・2026-12-09）
  'plink_1Ukat3FZJ2nn4tb3o3dHbEZM': 'eiken-p1'  // 準1級（本番・2026-12-09）
};

/** 紛らわしい文字（0/O/1/I）を抜いた32文字。アプリ側（common/eiken-license.js）と必ず同じにする */
var CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
var JUKU_PREFIX = 'JK';

var SHEET_LICENSES = 'licenses';
var SHEET_DEVICES = 'devices';
var SHEET_LOG = 'log';
var SHEET_HITS = 'hits';

/** 人数を数える段階（common/eiken-count.js と同じ）：販売ページを開いた・1日目を始めた・1日目を終えた・購入ボタンを押した */
var HIT_STEPS = ['shop', 'start', 'done', 'buy'];

function prop_(k) { return PropertiesService.getScriptProperties().getProperty(k) || ''; }
function support_() { return prop_('SUPPORT_EMAIL') || '（問い合わせ先が未設定です）'; }
function appUrl_(grade) { return BASE + grade + '/'; }

// ===== 初期設定 =================================================

/** 最初に1回だけ、エディタから手で実行する。シートと見出しを作る（あれば何もしない） */
function setup() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  ensureSheet_(ss, SHEET_LICENSES, ['code', 'type', 'grade', 'status', 'email', 'stripe_session_id', 'issued_at', 'revoked_at', 'note']);
  ensureSheet_(ss, SHEET_DEVICES, ['code', 'device_id', 'first_seen', 'last_seen', 'user_agent', 'grade']);
  ensureSheet_(ss, SHEET_LOG, ['timestamp', 'action', 'code', 'detail']);
  ensureSheet_(ss, SHEET_HITS, ['timestamp', 'step', 'grade']);

  var key = prop_('STRIPE_KEY');
  if (!key) Logger.log('【未設定】スクリプトプロパティ STRIPE_KEY がありません。購入の確認ができません。');
  else if (key.indexOf('rk_') !== 0) Logger.log('【注意】STRIPE_KEY が制限付きキー（rk_ で始まる）ではありません。読み取りだけのキーにしてください。');
  else Logger.log('STRIPE_KEY は設定済みです（' + (key.indexOf('rk_test_') === 0 ? 'テスト用' : '本番') + '）。');
  if (!prop_('SUPPORT_EMAIL')) Logger.log('【未設定】スクリプトプロパティ SUPPORT_EMAIL（問い合わせ先）がありません。');
  if (!Object.keys(PAYMENT_LINKS).length) Logger.log('【未設定】PAYMENT_LINKS が空です。支払いリンクの ID を書いてください。');
  Logger.log('セットアップが終わりました。');
}

function ensureSheet_(ss, name, headers) {
  var sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}

// ===== 入り口 ===================================================

function doGet(e) {
  var p = (e && e.parameter) || {};
  var action = p.action || '';
  if (action === 'success' || (!action && p.session_id)) return handleSuccess_(p.session_id);
  if (action === 'verify') return jsonOut_(verifyLicense_(p.code, p.grade, p.device, p.ua));
  if (action === 'ping') return jsonOut_({ ok: true });
  return htmlPage_('ページが見つかりません', '<p>お探しの内容は見つかりませんでした。</p>');
}

/** 人数を数える（2026-12-28）。書くのは日時・段階・級だけ。購入の処理とは別の入り口で、鍵（LockService）も使わない */
function doPost(e) {
  var p = (e && e.parameter) || {};
  if (p.action !== 'hit') return jsonOut_({ ok: false });
  var step = String(p.step || ''), grade = String(p.grade || '');
  if (HIT_STEPS.indexOf(step) < 0) return jsonOut_({ ok: false });
  if (grade !== 'top' && Object.keys(GRADES).indexOf(grade) < 0) return jsonOut_({ ok: false });
  sheet_(SHEET_HITS).appendRow([new Date(), step, grade]);
  return jsonOut_({ ok: true });
}

// ===== 購入 → コード発行 =========================================

/** Stripe の Checkout セッションを確かめ、支払い済みならその級のコードを出す。同じ session_id では同じコードを返す */
function handleSuccess_(sessionId) {
  if (!sessionId) return errorPage_('購入の情報が確認できませんでした', '購入のときに届いたメールをご確認のうえ、' + support_() + ' までご連絡ください。');

  var lock = LockService.getScriptLock();
  try { lock.waitLock(20000); }
  catch (err) { return errorPage_('混み合っています', '30秒ほど待ってから、このページを読み込み直してください。'); }

  try {
    var existing = findBySessionId_(sessionId);
    if (existing) return successPage_(existing.code, existing.grade, existing.email, true);

    var session = fetchStripeSession_(sessionId);
    if (!session) {
      logRow_('error', '', 'Stripe への問い合わせに失敗: ' + sessionId);
      return errorPage_('確認に時間がかかっています', '支払いは終わっている可能性があります。二重に払わないよう、もう一度買うのではなく ' + support_() + ' までご連絡ください。すぐにコードをお送りします。');
    }
    if (session.payment_status !== 'paid') {
      logRow_('unpaid', '', sessionId + ' / ' + session.payment_status);
      return errorPage_('支払いが確認できませんでした', '支払いが終わっていないようです。お心当たりがないときは ' + support_() + ' までご連絡ください。');
    }

    var grade = (session.metadata && session.metadata.grade) || PAYMENT_LINKS[session.payment_link] || '';
    if (!GRADES[grade]) {
      logRow_('error', '', '級が分からない: ' + sessionId + ' / ' + session.payment_link);
      return errorPage_('級が確認できませんでした', '支払いは終わっています。お手数ですが ' + support_() + ' までご連絡ください。すぐにコードをお送りします。');
    }

    var email = (session.customer_details && session.customer_details.email) || session.customer_email || '';
    var code = issueCode_('purchase', grade, email, sessionId, '');
    logRow_('issue', code, grade + ' / ' + email);
    if (email) {
      try { sendLicenseMail_(email, code, grade); }
      catch (mailErr) { logRow_('mail_error', code, String(mailErr)); }
    }
    return successPage_(code, grade, email, false);
  } catch (err) {
    logRow_('error', '', String(err));
    return errorPage_('エラーが起きました', 'お手数ですが ' + support_() + ' までご連絡ください。支払いが終わっていれば、すぐにコードをお送りします。');
  } finally {
    lock.releaseLock();
  }
}

function fetchStripeSession_(sessionId) {
  var key = prop_('STRIPE_KEY');
  if (!key) { logRow_('error', '', 'STRIPE_KEY が未設定です'); return null; }
  if (!/^cs_[A-Za-z0-9_]+$/.test(sessionId)) { logRow_('error', '', '不正な session_id: ' + sessionId); return null; }
  var res = UrlFetchApp.fetch('https://api.stripe.com/v1/checkout/sessions/' + encodeURIComponent(sessionId), {
    method: 'get', headers: { Authorization: 'Bearer ' + key }, muteHttpExceptions: true
  });
  if (res.getResponseCode() !== 200) {
    logRow_('error', '', 'Stripe ' + res.getResponseCode() + ': ' + res.getContentText().slice(0, 300));
    return null;
  }
  return JSON.parse(res.getContentText());
}

// ===== コードの発行・確認 =======================================

function issueCode_(type, grade, email, sessionId, note) {
  var head = type === 'juku' ? JUKU_PREFIX : GRADES[grade].prefix;
  var sh = sheet_(SHEET_LICENSES);
  var used = {};
  var values = sh.getDataRange().getValues();
  for (var i = 1; i < values.length; i++) used[values[i][0]] = true;
  var code = '';
  for (var t = 0; t < 50; t++) { var c = head + '-' + makeBody_(); if (!used[c]) { code = c; break; } }
  if (!code) throw new Error('コードを作れませんでした');
  sh.appendRow([code, type, type === 'juku' ? 'all' : grade, 'active', email || '', sessionId || '', new Date(), '', note || '']);
  return code;
}

function makeBody_() {
  var b = '';
  for (var i = 0; i < 8; i++) b += CODE_CHARS.charAt(Math.floor(Math.random() * CODE_CHARS.length));
  return b.slice(0, 4) + '-' + b.slice(4);
}

/** コードを確かめ、端末を登録する。返り値 { ok:true, type } か { ok:false, reason } */
function verifyLicense_(rawCode, grade, deviceId, ua) {
  var code = normalizeCode_(rawCode);
  if (!code) return { ok: false, reason: 'format' };
  if (!deviceId) return { ok: false, reason: 'nodevice' };
  var row = findByCode_(code);
  if (!row) return { ok: false, reason: 'notfound' };
  if (row.status !== 'active') return { ok: false, reason: 'revoked' };
  if (row.type !== 'juku' && row.grade !== grade) return { ok: false, reason: 'grade' };

  var lock = LockService.getScriptLock();
  try { lock.waitLock(10000); } catch (e) { return { ok: false, reason: 'busy' }; }
  try {
    var sh = sheet_(SHEET_DEVICES);
    var vals = sh.getDataRange().getValues();
    var devices = {}, foundRow = -1;
    for (var i = 1; i < vals.length; i++) {
      if (vals[i][0] !== code) continue;
      devices[vals[i][1]] = true;
      if (vals[i][1] === deviceId && (vals[i][5] || '') === (grade || '')) foundRow = i + 1;
    }
    if (foundRow > 0) { sh.getRange(foundRow, 4).setValue(new Date()); return { ok: true, type: row.type }; }
    // 台数は「端末」で数える（塾生コードを同じ端末の6つの級で使っても1台）
    var n = Object.keys(devices).length;
    var max = row.type === 'juku' ? MAX_DEVICES_JUKU : MAX_DEVICES;
    if (!devices[deviceId] && n >= max) {
      logRow_('device_limit', code, n + '台');
      return { ok: false, reason: 'toomany', max: max };
    }
    sh.appendRow([code, deviceId, new Date(), new Date(), String(ua || '').slice(0, 200), grade || '']);
    logRow_('device_add', code, grade + ' / ' + (devices[deviceId] ? n : n + 1) + '台目');
    return { ok: true, type: row.type };
  } finally {
    lock.releaseLock();
  }
}

/** 入力ゆれ（小文字・全角・空白・ハイフン抜け）を直す。直せないものは '' */
function normalizeCode_(s) {
  if (!s) return '';
  var t = String(s).replace(/[！-～]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xFEE0); })
    .toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (t.length !== 10) return '';
  var head = t.slice(0, 2), body = t.slice(2);
  var heads = [JUKU_PREFIX];
  for (var g in GRADES) heads.push(GRADES[g].prefix);
  if (heads.indexOf(head) < 0) return '';
  for (var i = 0; i < body.length; i++) if (CODE_CHARS.indexOf(body.charAt(i)) < 0) return '';
  return head + '-' + body.slice(0, 4) + '-' + body.slice(4);
}

function findByCode_(code) {
  var vals = sheet_(SHEET_LICENSES).getDataRange().getValues();
  for (var i = 1; i < vals.length; i++) if (vals[i][0] === code) return rowObj_(vals[i], i + 1);
  return null;
}
function findBySessionId_(sessionId) {
  var vals = sheet_(SHEET_LICENSES).getDataRange().getValues();
  for (var i = 1; i < vals.length; i++) if (vals[i][5] === sessionId) return rowObj_(vals[i], i + 1);
  return null;
}
function rowObj_(v, row) { return { row: row, code: v[0], type: v[1], grade: v[2], status: v[3], email: v[4] }; }

// ===== 管理用（エディタから手で実行する） ========================

/** 塾生コードをまとめて出す。count を人数に変えて実行。どの級でも使える */
function issueJukuCodes() {
  var count = 1;              // ←1つ（塾生みんなで共通。端末の上限は MAX_DEVICES_JUKU）
  var note = '塾生特典 2026';  // ←メモ
  var codes = [];
  for (var i = 0; i < count; i++) codes.push(issueCode_('juku', '', '', '', note));
  logRow_('issue_juku', '', count + '件 / ' + note);
  Logger.log(codes.join('\n'));
  return codes;
}

/** コードを止める。target を止めたいコードに変えて実行 */
function revokeCode() {
  var target = 'G3-XXXX-XXXX';
  var code = normalizeCode_(target);
  var row = code && findByCode_(code);
  if (!row) { Logger.log('見つかりません: ' + target); return; }
  var sh = sheet_(SHEET_LICENSES);
  sh.getRange(row.row, 4).setValue('revoked');
  sh.getRange(row.row, 8).setValue(new Date());
  logRow_('revoke', code, '');
  Logger.log('止めました: ' + code);
}

/** 登録端末の多いコード（共有の疑い）を多い順に出す */
function findSuspiciousCodes() {
  var vals = sheet_(SHEET_DEVICES).getDataRange().getValues();
  var dev = {};
  for (var i = 1; i < vals.length; i++) { (dev[vals[i][0]] = dev[vals[i][0]] || {})[vals[i][1]] = true; }
  var list = Object.keys(dev).map(function (c) { return { code: c, n: Object.keys(dev[c]).length }; });
  list.sort(function (a, b) { return b.n - a.n; });
  Logger.log(list.slice(0, 30).map(function (x) { return x.code + ' : ' + x.n + '台'; }).join('\n'));
  return list;
}

/** 売れた数を級ごとに見る */
function showStats() {
  var vals = sheet_(SHEET_LICENSES).getDataRange().getValues();
  var by = {}, juku = 0, revoked = 0;
  for (var i = 1; i < vals.length; i++) {
    if (vals[i][3] === 'revoked') revoked++;
    if (vals[i][1] === 'juku') juku++;
    else by[vals[i][2]] = (by[vals[i][2]] || 0) + 1;
  }
  var lines = Object.keys(GRADES).map(function (g) { return GRADES[g].name + '：' + (by[g] || 0) + '件'; });
  var msg = lines.join('\n') + '\n塾生コード：' + juku + '件\n止めたコード：' + revoked + '件';
  Logger.log(msg);
  return msg;
}

// ===== メール ===================================================

function sendLicenseMail_(email, code, grade) {
  var g = GRADES[grade];
  var body = [
    g.name + ' をお求めいただき、ありがとうございます。',
    '',
    'あなたの購入コードです。',
    '',
    '　　' + code,
    '',
    '── 使いはじめかた ──',
    '1. スマホで次のURLを開きます',
    '   ' + appUrl_(grade),
    '2. 2日目より先の単語を開くと、コードを入れる画面が出ます。上のコードを入れてください',
    '   （設定の「購入コード」からも入れられます）',
    '3. ホーム画面に追加すると、次からアプリのように開けます',
    '',
    '── お願い ──',
    '・このコードはあなた専用です。ほかの方への転送はご遠慮ください',
    '・ご家族や機種変更のため、' + MAX_DEVICES + '台まで使えます',
    '・このメールは大切に保管してください（機種変更のときに必要です）',
    '',
    'わからないことは、このメールにそのまま返信してください。',
    '',
    PRODUCT
  ].join('\n');
  var opt = { to: email, subject: '【' + g.name + '】購入コードのお知らせ', body: body, name: PRODUCT };
  if (prop_('SUPPORT_EMAIL')) opt.replyTo = prop_('SUPPORT_EMAIL');
  MailApp.sendEmail(opt);
}

// ===== 画面 =====================================================

function successPage_(code, grade, email, again) {
  var g = GRADES[grade] || { name: PRODUCT };
  var note = again ? '<p class="muted">このコードはすでに出したものです。同じコードを使ってください。</p>'
    : (email ? '<p class="muted">同じ内容を ' + escapeHtml_(email) + ' にもお送りしました。</p>' : '');
  var body = ''
    + '<p>' + escapeHtml_(g.name) + ' をお求めいただき、ありがとうございます。<br>あなたの購入コードです。</p>'
    + '<div class="code">' + escapeHtml_(code) + '</div>'
    + '<p class="warn">いますぐスクリーンショットを撮るか、メモに控えてください。</p>'
    + note
    + '<a class="btn" href="' + appUrl_(grade) + '">' + escapeHtml_(g.name) + ' を開く</a>'
    + '<h2>使いはじめかた</h2>'
    + '<ol><li>上のボタンでアプリを開く</li>'
    + '<li>2日目より先の単語を開くと出る画面（または 設定 → 購入コード）に、上のコードを入れる</li>'
    + '<li>ホーム画面に追加する</li></ol>'
    + '<p class="muted">ご家族や機種変更のため、' + MAX_DEVICES + '台まで使えます。<br>お困りのときは ' + escapeHtml_(support_()) + ' までご連絡ください。</p>';
  return htmlPage_('購入コード', body);
}

function errorPage_(title, message) { return htmlPage_(title, '<p>' + escapeHtml_(message) + '</p>'); }

function htmlPage_(title, bodyHtml) {
  var html = '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
    + '<title>' + escapeHtml_(title) + ' - ' + PRODUCT + '</title>'
    + '<style>body{margin:0;padding:24px 20px 48px;background:#f6f3ec;color:#1f2a44;'
    + 'font-family:-apple-system,BlinkMacSystemFont,"Hiragino Sans","Yu Gothic",sans-serif;line-height:1.9;max-width:560px;margin-inline:auto;-webkit-text-size-adjust:100%}'
    + 'h1{font-size:20px;margin:0 0 18px}h2{font-size:16px;margin:28px 0 6px}'
    + '.code{font-family:ui-monospace,Menlo,monospace;font-size:28px;letter-spacing:.1em;text-align:center;padding:20px 10px;margin:18px 0;background:#fff;border:2px solid #2b4a8b;border-radius:14px;color:#2b4a8b}'
    + '.warn{background:#fff6dc;border-left:4px solid #e0a800;padding:10px 14px;border-radius:0 8px 8px 0;font-size:14px}'
    + '.muted{color:#5f6b80;font-size:14px}.btn{display:block;text-align:center;background:#2b4a8b;color:#fff;text-decoration:none;padding:15px;border-radius:12px;font-weight:700;margin:18px 0}'
    + 'ol{padding-left:1.3em}li{margin:6px 0}</style>'
    + '<h1>' + escapeHtml_(title) + '</h1>' + bodyHtml;
  return HtmlService.createHtmlOutput(html).addMetaTag('viewport', 'width=device-width, initial-scale=1').setTitle(title + ' - ' + PRODUCT);
}

// ===== 小物 =====================================================

function sheet_(name) {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name);
  if (!sh) throw new Error('シート「' + name + '」がありません。setup() を実行してください。');
  return sh;
}
function jsonOut_(obj) { return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON); }
function logRow_(action, code, detail) {
  try { sheet_(SHEET_LOG).appendRow([new Date(), action, code || '', String(detail || '').slice(0, 500)]); }
  catch (e) { Logger.log('ログを書けませんでした: ' + e); }
}
function escapeHtml_(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
