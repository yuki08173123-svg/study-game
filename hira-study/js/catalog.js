// 教材の候補。問題数はヒラさんの「高校ルート」（study-game/route/data.js）の範囲から取った。
// 確かめていない教材は足さない。生徒は手入力でも登録できる。
export const CATALOG = [
  { subject: '数学', title: '基礎問題精講 ⅠA', unit: '例題', total: 154 },
  { subject: '数学', title: '基礎問題精講 ⅡB', unit: '例題', total: 183 },
  { subject: '数学', title: '黄チャート ⅠA', unit: '例題', total: 157 },
  { subject: '数学', title: '黄チャート ⅡB', unit: '例題', total: 225 },
  { subject: '英語', title: 'Stock3000', unit: '単語', total: 1528 },
  { subject: '英語', title: 'ランク順 入試英熟語1100', unit: '熟語', total: 1100 },
  { subject: '英語', title: 'The Rules 1', unit: '問題', total: 12 },
  { subject: '英語', title: '英語長文ポラリス1', unit: '問題', total: 12 },
  { subject: '国語', title: '漢文ヤマのヤマ', unit: '項目', total: 66 },
];
export const SUBJECTS = ['英語', '数学', '国語', '理科', '社会', 'その他'];
export const GRADES = ['中1', '中2', '中3', '高1', '高2', '高3', 'その他'];
