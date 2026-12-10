/**
 * Switch ソフト管理 — 夫婦で共有するための保存先（Google スプレッドシート）
 *
 * 使い方：スプレッドシートの「拡張機能 → Apps Script」にこのコードを貼り、
 * 下の KEY を自分たちだけの合言葉に変えてから、ウェブアプリとしてデプロイします。
 */
const KEY = 'ここを合言葉に変える';

const OWN_HEAD = ['id', 'buy', 'memo', 'updated'];
const CUSTOM_HEAD = ['id', 'title', 'hw', 'date', 'maker', 'updated'];

function doGet(e) {
  if (!e || !e.parameter || e.parameter.key !== KEY) return out_({ error: 'key' });
  return out_(read_());
}

function doPost(e) {
  let body;
  try { body = JSON.parse(e.postData.contents); } catch (err) { return out_({ error: 'body' }); }
  if (body.key !== KEY) return out_({ error: 'key' });
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    apply_(body.ops || []);
  } finally {
    lock.releaseLock();
  }
  return out_(read_());
}

function out_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function sheet_(name, head) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.getRange(1, 1, 1000, head.length).setNumberFormat('@'); // 日付が自動変換されないよう文字列に
    sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}

function rows_(sh, head) {
  const n = sh.getLastRow();
  if (n < 2) return [];
  return sh.getRange(2, 1, n - 1, head.length).getDisplayValues();
}

function read_() {
  const own = {};
  rows_(sheet_('own', OWN_HEAD), OWN_HEAD).forEach(r => { if (r[0]) own[r[0]] = { buy: r[1], memo: r[2] }; });
  const custom = {};
  rows_(sheet_('custom', CUSTOM_HEAD), CUSTOM_HEAD).forEach(r => {
    if (r[0]) custom[r[0]] = { id: r[0], title: r[1], hw: Number(r[2]) || 1, date: r[3], maker: r[4], custom: true };
  });
  return { own: own, custom: custom, time: new Date().toISOString() };
}

function apply_(ops) {
  const now = new Date().toISOString();
  const targets = {
    own: { sh: sheet_('own', OWN_HEAD), head: OWN_HEAD, row: (id, v) => [id, v.buy || '', v.memo || '', now] },
    custom: { sh: sheet_('custom', CUSTOM_HEAD), head: CUSTOM_HEAD, row: (id, v) => [id, v.title || '', String(v.hw || 1), v.date || '', v.maker || '', now] },
  };
  Object.keys(targets).forEach(t => {
    const list = ops.filter(o => o && o.t === t && o.id);
    if (!list.length) return;
    const g = targets[t];
    const data = rows_(g.sh, g.head);
    const index = {};
    data.forEach((r, i) => { if (r[0]) index[r[0]] = i + 2; });
    const del = [];
    list.forEach(o => {
      const id = String(o.id);
      if (o.del) {
        if (index[id]) { del.push(index[id]); delete index[id]; }
        return;
      }
      const values = [g.row(id, o.v || {})];
      if (index[id]) {
        g.sh.getRange(index[id], 1, 1, g.head.length).setValues(values);
      } else {
        const r = g.sh.getLastRow() + 1;
        g.sh.getRange(r, 1, 1, g.head.length).setNumberFormat('@').setValues(values);
        index[id] = r;
      }
    });
    del.sort((a, b) => b - a).forEach(r => g.sh.deleteRow(r));
  });
}
