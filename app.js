(() => {
const LS_OWN = 'sw-own-v1', LS_CUSTOM = 'sw-custom-v1', LS_VIEW = 'sw-view-v1', LS_GRID = 'sw-grid-v1';
const PAGE = 120;
const ICON_CHECK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 12.5l5 5L19.5 7"/></svg>';
const ICON_PLUS = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';

let games = [], own = {}, custom = [], updated = '', groups = [], gIndex = {};
let fOwn = 'all', fHw = 'all', view = 'list', shown = PAGE;
let grid = { cols: 4, rows: 5, title: true };

const $ = id => document.getElementById(id);
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const store = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
const save = () => { store(LS_OWN, own); store(LS_CUSTOM, custom); };
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; };
const fmt = s => s ? s.replace(/-/g, '/') : '';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const norm = s => String(s || '').normalize('NFKC').toLowerCase()
  .replace(/[ぁ-ゖ]/g, c => String.fromCharCode(c.charCodeAt(0) + 0x60))
  .replace(/[\s・･:：\-ー～~!！?？.。、,'’"”]/g, '');
const baseTitle = t => String(t).replace(/\s*[-－–]?\s*Nintendo Switch\s*2\s*Edition.*$/i, '').trim();
const hwName = h => h == 2 ? 'Switch 2' : 'Switch';
function toast(msg) { const t = $('toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('show'), 1800); }

own = load(LS_OWN, {}); custom = load(LS_CUSTOM, []); view = load(LS_VIEW, 'list'); grid = { ...grid, ...load(LS_GRID, {}) };

async function init() {
  try {
    const r = await fetch('data/games.json?' + Date.now());
    const j = await r.json();
    games = j.items || []; updated = j.updated || '';
  } catch (e) { games = []; }
  build(); setChips(); render();
}

/* 同じソフトの Switch 版・Switch 2 版（Nintendo Switch 2 Edition 含む）を1つにまとめる */
function build() {
  const map = new Map();
  games.concat(custom).forEach(g => {
    g._n = norm(g.title + ' ' + (g.kana || '') + ' ' + (g.maker || ''));
    const key = g.custom ? 'c:' + g.id : 'g:' + norm(baseTitle(g.title));
    if (!map.has(key)) map.set(key, { key, members: [] });
    map.get(key).members.push(g);
  });
  groups = [...map.values()].map(gr => {
    const seenT = new Set();
    const m = gr.members
      .sort((a, b) => a.hw - b.hw || (/[_-]\d+$/.test(a.id) - /[_-]\d+$/.test(b.id)) || (a.date || '9').localeCompare(b.date || '9'))
      .filter(x => { const k = x.hw + ':' + norm(x.title); if (seenT.has(k) && !own[x.id]) return false; seenT.add(k); return true; });
    gr.members = m;
    const dates = m.map(x => x.date).filter(Boolean).sort();
    return {
      ...gr,
      title: m.length > 1 ? baseTitle(m[0].title) : m[0].title,
      hws: [...new Set(m.map(x => x.hw))].sort(),
      date: dates[0] || '',
      img: (m.find(x => x.img) || {}).img || '',
      added: m.map(x => x.added || '').sort().pop(),
      custom: m.some(x => x.custom),
      _n: m.map(x => x._n).join(' '),
    };
  });
  gIndex = Object.fromEntries(groups.map(g => [g.key, g]));
}

const owned = g => g.members.filter(m => own[m.id]);
const recent = d => d && (Date.now() - new Date(d).getTime()) < 14 * 864e5;
const lastBuy = g => owned(g).map(m => own[m.id].buy || '').sort().pop() || '';

function filtered() {
  const q = norm($('q').value);
  const v = groups.filter(g => {
    const o = owned(g);
    if (fOwn === 'yes' && !o.length) return false;
    if (fOwn === 'no' && o.length) return false;
    if (fOwn === 'nodate' && !o.some(m => !own[m.id].buy)) return false;
    if (fHw !== 'all' && !g.hws.includes(+fHw)) return false;
    if (q && !g._n.includes(q)) return false;
    return true;
  });
  const cmp = {
    rel: (a, b) => (b.date || '').localeCompare(a.date || ''),
    relAsc: (a, b) => (a.date || '9').localeCompare(b.date || '9'),
    title: (a, b) => a.title.localeCompare(b.title, 'ja'),
    buy: (a, b) => lastBuy(b).localeCompare(lastBuy(a)) || (b.date || '').localeCompare(a.date || ''),
  }[$('sort').value];
  return v.sort(cmp);
}

function thumb(g) {
  const ph = `<span class="ph">${esc(g.title.slice(0, 14))}</span>`;
  return g.img ? `<div class="th"><img src="${esc(g.img)}" loading="lazy" alt="" referrerpolicy="no-referrer" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'ph',textContent:this.closest('[data-t]')?.dataset.t||''}))"></div>` : `<div class="th">${ph}</div>`;
}
function hwBadges(hws) { return hws.map(h => `<span class="bd ${h == 2 ? 'sw2' : ''}">${hwName(h)}</span>`).join(''); }
function badges(g) {
  let h = hwBadges(g.hws);
  if (recent(g.added) && !g.custom) h += `<span class="bd new">新着</span>`;
  h += `<span>${fmt(g.date)}</span>`;
  const b = lastBuy(g);
  if (b) h += `<span class="bd buy">購入 ${fmt(b)}</span>`;
  else if (owned(g).length) h += `<span class="bd buy">所持</span>`;
  return h;
}
function hwTag(g) {
  if (g.hws.length > 1) return '<span class="hwtag">Switch 1・2</span>';
  if (g.hws[0] == 2) return '<span class="hwtag">Switch 2</span>';
  return '';
}

function applyGrid() {
  const out = $('out');
  const head = document.querySelector('header').offsetHeight;
  const avail = window.innerHeight - head - 40;
  const gap = 6;
  const ch = Math.max(44, Math.floor((avail - gap * (grid.rows - 1)) / grid.rows));
  const cw = (out.clientWidth - gap * (grid.cols - 1)) / grid.cols;
  out.style.setProperty('--cols', grid.cols);
  out.style.setProperty('--ch', ch + 'px');
  out.style.setProperty('--tg', Math.round(Math.max(22, Math.min(36, Math.min(cw, ch) / 3.2))) + 'px');
  $('cChip').textContent = `カスタム ${grid.cols}×${grid.rows}`;
}

function render() {
  const v = filtered();
  const out = $('out');
  $('cOwn').textContent = groups.filter(g => owned(g).length).length;
  $('cAll').textContent = groups.length;
  $('hit').textContent = `${v.length}件`;
  $('upd').textContent = updated ? `データ更新 ${updated.slice(0, 10).replace(/-/g, '/')}` : '';
  out.className = view === 'list' ? 'list' : 'grid ' + view + (view === 'c' && !grid.title ? ' notitle' : '');
  applyGrid();
  if (!groups.length) { out.innerHTML = '<div class="empty">ソフト一覧を準備中です。<br>自動取得が終わると表示されます。</div>'; return; }
  if (!v.length) { out.innerHTML = '<div class="empty">該当するソフトはありません</div>'; return; }
  const items = v.slice(0, shown).map(g => {
    const on = owned(g).length > 0;
    const tg = `<button class="tg ${on ? 'on' : ''}" data-tg="${esc(g.key)}" aria-label="${on ? '所持を変更' : '持っているに登録'}">${on ? ICON_CHECK : ICON_PLUS}</button>`;
    const attrs = `data-key="${esc(g.key)}" data-t="${esc(g.title)}"`;
    if (view === 'list') return `<div class="item" ${attrs}>${thumb(g)}<div class="info"><div class="t">${esc(g.title)}</div><div class="sub">${badges(g)}</div></div>${tg}</div>`;
    return `<div class="item ${on ? '' : 'no'}" ${attrs}>${thumb(g)}${hwTag(g)}${tg}<div class="t">${esc(g.title)}</div><div class="sub">${badges(g)}</div></div>`;
  }).join('');
  out.innerHTML = items + (v.length > shown ? `<button class="more" id="more">さらに表示（残り${v.length - shown}件）</button>` : '');
  const m = $('more'); if (m) m.onclick = () => { shown += PAGE * 2; render(); };
}

function quickToggle(key) {
  const g = gIndex[key]; if (!g) return;
  if (g.members.length > 1) { openDetail(key); return; }  // 複数機種はどちらの版か選んでもらう
  const id = g.members[0].id;
  if (own[id]) { delete own[id]; toast('所持を外しました'); }
  else { own[id] = { buy: today(), memo: '' }; toast('持っているに登録しました'); }
  save(); render();
}

function openDetail(key) {
  const g = gIndex[key]; if (!g) return;
  const multi = g.members.length > 1;
  const url = (g.members.find(m => m.url) || {}).url;
  const maker = g.members[0].maker, genre = g.members[0].genre;
  const vers = g.members.map(m => {
    const o = own[m.id];
    const label = multi ? `<b>${hwName(m.hw)}版</b>${m.title !== g.title ? `<div class="note">${esc(m.title)}</div>` : ''}` : '<b>所持</b>';
    return `<div class="ver ${o ? 'on' : ''}">
      <div class="vh"><div class="vt">${label}<div class="note">発売日 ${fmt(m.date) || '未定'}</div></div>
      <button class="tg ${o ? 'on' : ''}" data-vt="${esc(m.id)}" aria-label="${o ? '所持を外す' : '持っているに登録'}">${o ? ICON_CHECK : ICON_PLUS}</button></div>
      ${o ? `<div class="field"><label>購入日</label><div class="row"><input type="date" data-buy="${esc(m.id)}" value="${esc(o.buy || '')}"><button class="btn small" data-clr="${esc(m.id)}">空欄にする</button></div></div>
      <div class="field"><label>メモ</label><textarea data-memo="${esc(m.id)}" placeholder="例：中古で購入、クリア済み">${esc(o.memo || '')}</textarea></div>` : ''}
    </div>`;
  }).join('');
  $('detail').innerHTML = `
    <div class="hero">${thumb(g)}<div style="flex:1;min-width:0">
      <h2>${esc(g.title)}</h2>
      <div class="sub">${hwBadges(g.hws)}</div>
      <div class="sub" style="margin-top:6px">${esc(maker || '')}${genre ? ' ・ ' + esc(genre) : ''}</div>
      ${url ? `<a class="link" href="${esc(url)}" target="_blank" rel="noopener">公式ページを見る ↗</a>` : ''}
    </div></div>
    ${multi ? '<p class="note">持っている版をチェックしてください。</p>' : ''}
    ${vers}
    <div class="row" style="margin-top:12px"><button class="btn" id="dClose">閉じる</button>${owned(g).length ? '<button class="btn pri" id="dSave">保存</button>' : ''}</div>
    ${g.custom ? `<div style="margin-top:10px"><button class="btn small" id="dDel">この追加ソフトを削除</button></div>` : ''}`;
  $('ovDetail').classList.add('show');
  const close = () => $('ovDetail').classList.remove('show');
  const keepEdits = () => {
    document.querySelectorAll('[data-buy]').forEach(i => { if (own[i.dataset.buy]) own[i.dataset.buy].buy = i.value; });
    document.querySelectorAll('[data-memo]').forEach(i => { if (own[i.dataset.memo]) own[i.dataset.memo].memo = i.value.trim(); });
  };
  $('detail').querySelectorAll('[data-vt]').forEach(b => b.onclick = () => {
    keepEdits();
    const id = b.dataset.vt;
    if (own[id]) delete own[id]; else own[id] = { buy: today(), memo: '' };
    save(); render(); openDetail(key);
  });
  $('detail').querySelectorAll('[data-clr]').forEach(b => b.onclick = () => { document.querySelector(`[data-buy="${CSS.escape(b.dataset.clr)}"]`).value = ''; });
  $('dClose').onclick = () => { keepEdits(); save(); render(); close(); };
  const sv = $('dSave'); if (sv) sv.onclick = () => { keepEdits(); save(); render(); close(); toast('保存しました'); };
  const d = $('dDel'); if (d) d.onclick = () => {
    if (!confirm('この追加ソフトを削除しますか？')) return;
    const id = g.members[0].id;
    custom = custom.filter(c => c.id !== id); delete own[id]; save(); build(); render(); close();
  };
}

function openAdd() {
  $('ovMenu').classList.remove('show');
  $('detail').innerHTML = `
    <h2>一覧にないソフトを追加</h2>
    <p class="note">限定版や、まだ自動取得されていないソフトを手動で追加できます。</p>
    <div class="field"><label>タイトル</label><input id="aT" placeholder="ソフト名"></div>
    <div class="field"><label>機種</label><select id="aH"><option value="1">Switch</option><option value="2">Switch 2</option></select></div>
    <div class="field"><label>発売日（任意）</label><input type="date" id="aD"></div>
    <div class="field"><label>メーカー（任意）</label><input id="aM"></div>
    <div class="field"><label><input type="checkbox" id="aO" checked style="width:auto"> 持っているに登録する</label></div>
    <p id="aErr" style="color:var(--accent);font-size:13px;display:none">タイトルを入力してください</p>
    <div class="row"><button class="btn" id="aC">閉じる</button><button class="btn pri" id="aS">追加</button></div>`;
  $('ovDetail').classList.add('show');
  $('aT').oninput = () => $('aErr').style.display = 'none';
  $('aC').onclick = () => $('ovDetail').classList.remove('show');
  $('aS').onclick = () => {
    const t = $('aT').value.trim(); if (!t) { $('aErr').style.display = 'block'; return; }
    const id = 'custom-' + Date.now();
    custom.push({ id, title: t, hw: +$('aH').value, date: $('aD').value, maker: $('aM').value.trim(), custom: true });
    if ($('aO').checked) own[id] = { buy: today(), memo: '' };
    save(); build(); render(); $('ovDetail').classList.remove('show'); toast('追加しました');
  };
}

function openCustom() {
  const sync = () => { $('vCols').textContent = grid.cols; $('vRows').textContent = grid.rows; $('vTitle').checked = grid.title; };
  sync();
  document.querySelectorAll('[data-st]').forEach(b => b.onclick = () => {
    const k = b.dataset.st, lim = k === 'cols' ? [1, 8] : [1, 10];
    grid[k] = Math.min(lim[1], Math.max(lim[0], grid[k] + +b.dataset.d)); sync();
  });
  $('vTitle').onchange = () => grid.title = $('vTitle').checked;
  $('cDone').onclick = () => {
    store(LS_GRID, grid); view = 'c'; store(LS_VIEW, view);
    $('ovCustom').classList.remove('show'); shown = PAGE; setChips(); render();
  };
  $('ovCustom').classList.add('show');
}

function exportData() {
  const data = { app: 'switch-soft', version: 1, exported: new Date().toISOString(), own, custom };
  const blob = new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = `switch-soft-backup-${today()}.json`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  toast('バックアップを保存しました');
}
function importData(file) {
  const r = new FileReader();
  r.onload = () => {
    try {
      const j = JSON.parse(r.result);
      if (!j || typeof j.own !== 'object') throw 0;
      const n = Object.keys(j.own).length;
      if (!confirm(`${n}本の所持データを読み込みます。今のデータに上書き（同じソフトは読み込んだ内容を優先）しますか？`)) return;
      own = { ...own, ...j.own };
      if (Array.isArray(j.custom)) { const ids = new Set(custom.map(c => c.id)); j.custom.forEach(c => { if (c && c.id && c.title && !ids.has(c.id)) custom.push(c); }); }
      save(); build(); render(); $('ovMenu').classList.remove('show'); toast('読み込みました');
    } catch { alert('このファイルは読み込めませんでした。バックアップのファイルを選んでください。'); }
  };
  r.readAsText(file);
}

function setChips() {
  document.querySelectorAll('[data-v]').forEach(b => b.classList.toggle('on', b.dataset.v === fOwn));
  document.querySelectorAll('[data-hw]').forEach(b => b.classList.toggle('on', b.dataset.hw === fHw));
  document.querySelectorAll('[data-view]').forEach(b => b.classList.toggle('on', b.dataset.view === view));
}

document.addEventListener('click', e => {
  const t = e.target.closest('[data-tg]'); if (t) { e.stopPropagation(); quickToggle(t.dataset.tg); return; }
  const c = e.target.closest('[data-v],[data-hw],[data-view]');
  if (c) {
    if (c.dataset.v) fOwn = c.dataset.v;
    if (c.dataset.hw) fHw = c.dataset.hw;
    if (c.dataset.view) {
      if (c.dataset.view === 'c') { openCustom(); return; }
      view = c.dataset.view; store(LS_VIEW, view);
    }
    shown = PAGE; setChips(); render(); return;
  }
  const it = e.target.closest('.item'); if (it) { openDetail(it.dataset.key); return; }
  if (e.target.classList.contains('ov')) e.target.classList.remove('show');
});
let qt; $('q').addEventListener('input', () => { clearTimeout(qt); qt = setTimeout(() => { shown = PAGE; render(); }, 150); });
$('sort').onchange = () => { shown = PAGE; render(); };
$('fab').onclick = () => $('ovMenu').classList.add('show');
$('mClose').onclick = () => $('ovMenu').classList.remove('show');
$('mAdd').onclick = openAdd;
$('mExport').onclick = exportData;
$('mImport').onclick = () => $('fileIn').click();
$('fileIn').onchange = e => { const f = e.target.files[0]; if (f) importData(f); e.target.value = ''; };
let rt; window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => view === 'c' && applyGrid(), 150); });

init();
})();
