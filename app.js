(() => {
const LS_OWN = 'sw-own-v1', LS_CUSTOM = 'sw-custom-v1', LS_VIEW = 'sw-view-v1', LS_GRID = 'sw-grid-v1', LS_SORT = 'sw-sort-v1';
const PAGE = 120;
const ICON_CHECK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 12.5l5 5L19.5 7"/></svg>';
const ICON_PLUS = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';

let games = [], own = {}, custom = [], updated = '', groups = [], gIndex = {};
let view = 'list', shown = PAGE;
const FACETS = [
  { key: 'own', label: '所持状況', top: 9 },
  { key: 'hw', label: '機種', top: 9 },
  { key: 'genre', label: 'ジャンル', top: 8 },
  { key: 'maker', label: 'メーカー', top: 8, search: true },
  { key: 'year', label: '発売年', top: 6 },
];
const F = Object.fromEntries(FACETS.map(f => [f.key, new Set()]));
const expanded = new Set(); let makerQ = '';
const HW_LABEL = { '1': 'Switchのみ', '2': 'Switch 2のみ', both: 'Switch 1・2' };
const OWN_LABEL = { yes: '持っている', no: '持っていない', nodate: '購入日なし' };
let grid = { cols: 4, rows: 5, title: true };

const $ = id => document.getElementById(id);
const bind = (id, ev, fn) => { const el = $(id); if (el) el[ev] = fn; };
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const store = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
const save = () => { store(LS_OWN, own); store(LS_CUSTOM, custom); queuePush(); };
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; };
const fmt = s => s ? s.replace(/-/g, '/') : '';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const norm = s => String(s || '').normalize('NFKC').toLowerCase()
  .replace(/[ぁ-ゖ]/g, c => String.fromCharCode(c.charCodeAt(0) + 0x60))
  .replace(/[\s・･:：\-ー～~!！?？.。、,'’"”]/g, '');
const baseTitle = t => String(t).replace(/\s*[-－–]?\s*Nintendo Switch\s*2\s*Edition.*$/i, '').trim();
const hwName = h => h == 2 ? 'Switch 2' : 'Switch';
function toast(msg) { const t = $('toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('show'), 1800); }

own = load(LS_OWN, {}); custom = load(LS_CUSTOM, []); view = load(LS_VIEW, 'list'); $('sort').value = load(LS_SORT, 'buy'); grid = { ...grid, ...load(LS_GRID, {}) };

async function init() {
  readShareLink();
  try {
    const r = await fetch('data/games.json?' + Date.now());
    const j = await r.json();
    games = j.items || []; updated = j.updated || '';
  } catch (e) { games = []; }
  build(); setChips(); render();
  syncStatus(); pull();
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
      _t: norm(baseTitle(m[0].title)),
      hwType: m.some(x => x.hw == 1) && m.some(x => x.hw == 2) ? 'both' : String(m[0].hw),
      genres: [...new Set(m.flatMap(x => (x.genre || '').split(/\s+/).filter(Boolean)))],
      makers: [...new Set(m.map(x => x.maker).filter(Boolean))],
      year: dates[0] ? dates[0].slice(0, 4) : '未定',
    };
  });
  gIndex = Object.fromEntries(groups.map(g => [g.key, g]));
  gBigrams = null;
}

const owned = g => g.members.filter(m => own[m.id]);
const recent = d => d && (Date.now() - new Date(d).getTime()) < 14 * 864e5;
const lastBuy = g => owned(g).map(m => own[m.id].buy || '').sort().pop() || '';

function ownStates(g) {
  const o = owned(g), st = [o.length ? 'yes' : 'no'];
  if (o.some(m => !own[m.id].buy)) st.push('nodate');
  return st;
}
function values(g, key) {
  return key === 'own' ? ownStates(g) : key === 'hw' ? [g.hwType] : key === 'genre' ? g.genres : key === 'maker' ? g.makers : [g.year];
}
/* except を指定すると、その項目以外の条件で判定（件数表示用） */
function pass(g, q, except) {
  if (q && !g._n.includes(q)) return false;
  for (const f of FACETS) {
    if (f.key === except || !F[f.key].size) continue;
    if (!values(g, f.key).some(v => F[f.key].has(v))) return false;
  }
  return true;
}
const activeCount = () => FACETS.reduce((n, f) => n + F[f.key].size, 0);
function filtered() {
  const q = norm($('q').value);
  const v = groups.filter(g => pass(g, q));
  const byBuy = dir => (a, b) => {
    const A = lastBuy(a), B = lastBuy(b);
    if (!A !== !B) return A ? -1 : 1;  // 購入日のあるものを先に
    return (dir * A.localeCompare(B)) || (b.date || '').localeCompare(a.date || '');
  };
  const cmp = {
    buy: byBuy(-1), buyAsc: byBuy(1),
    rel: (a, b) => (b.date || '').localeCompare(a.date || ''),
    relAsc: (a, b) => (a.date || '9').localeCompare(b.date || '9'),
    title: (a, b) => a.title.localeCompare(b.title, 'ja'),
  }[$('sort').value] || ((a, b) => 0);
  return v.sort(cmp);
}
function label(key, v) { return key === 'own' ? OWN_LABEL[v] : key === 'hw' ? HW_LABEL[v] : key === 'year' ? (v === '未定' ? '発売日未定' : v + '年') : v; }
function counts(key) {
  const q = norm($('q').value), c = new Map();
  groups.forEach(g => { if (pass(g, q, key)) values(g, key).forEach(v => c.set(v, (c.get(v) || 0) + 1)); });
  return c;
}
function facetOrder(key, c) {
  if (key === 'own') return ['yes', 'no', 'nodate'];
  if (key === 'hw') return ['1', '2', 'both'];
  const all = new Set(groups.flatMap(g => values(g, key)));
  if (key === 'year') return [...all].sort((a, b) => a === '未定' ? 1 : b === '未定' ? -1 : b.localeCompare(a));
  const tot = new Map(); groups.forEach(g => values(g, key).forEach(v => tot.set(v, (tot.get(v) || 0) + 1)));
  return [...all].sort((a, b) => (c.get(b) || 0) - (c.get(a) || 0) || tot.get(b) - tot.get(a) || a.localeCompare(b, 'ja'));
}
function renderFilter() {
  const body = FACETS.map(f => {
    const c = counts(f.key);
    let vals = facetOrder(f.key, c);
    let extra = '';
    if (f.search) {
      extra = `<input type="search" id="mq" placeholder="メーカー名で探す" value="${esc(makerQ)}" style="width:100%;height:38px;border:1px solid var(--line);border-radius:8px;background:var(--bg);padding:0 10px;margin:4px 0">`;
      if (makerQ) { const q = norm(makerQ); vals = vals.filter(v => norm(v).includes(q)); }
    }
    const open = expanded.has(f.key) || (f.search && makerQ);
    let shownVals = open ? vals : vals.slice(0, f.top);
    vals.forEach(v => { if (F[f.key].has(v) && !shownVals.includes(v)) shownVals.push(v); });
    const rows = shownVals.map(v => {
      const n = c.get(v) || 0, on = F[f.key].has(v);
      return `<label class="ck ${n || on ? '' : 'zero'}"><input type="checkbox" data-fk="${f.key}" data-fv="${esc(v)}" ${on ? 'checked' : ''}>${esc(label(f.key, v))} <span class="n">(${n.toLocaleString()})</span></label>`;
    }).join('');
    const more = vals.length > f.top && !(f.search && makerQ)
      ? `<button class="linkbtn" data-more="${f.key}">${open ? '閉じる' : `＋ ほか${vals.length - f.top}件を表示`}</button>` : '';
    return `<div class="fsec"><h3>${f.label}</h3>${extra}${rows || '<div class="note">該当なし</div>'}${more}</div>`;
  }).join('');
  const keepFocus = document.activeElement && document.activeElement.id === 'mq';
  $('fBody').innerHTML = body;
  $('fDone').textContent = `${filtered().length.toLocaleString()}件を表示`;
  const mq = $('mq');
  if (mq) { mq.oninput = () => { makerQ = mq.value; renderFilter(); }; if (keepFocus) { mq.focus(); mq.setSelectionRange(mq.value.length, mq.value.length); } }
}
function renderPills() {
  const pills = [];
  FACETS.forEach(f => F[f.key].forEach(v => pills.push(`<button class="pill" data-pk="${f.key}" data-pv="${esc(v)}">${esc(label(f.key, v))} ×</button>`)));
  $('pills').innerHTML = pills.join('') + (pills.length > 1 ? '<button class="linkbtn" id="pClr">すべて解除</button>' : '');
  const n = activeCount();
  $('fBtn').textContent = n ? `絞り込み (${n})` : '絞り込み';
  $('fBtn').classList.toggle('act', n > 0);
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
  renderPills();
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
  $('ovAdd').classList.remove('show');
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
      if (!confirm(`${n}本の所持データを読み込みます。すでに入っている購入日やメモはそのまま残します。よろしいですか？`)) return;
      Object.entries(j.own).forEach(([id, v]) => {
        const cur = own[id], inc = v || {};
        own[id] = cur ? { buy: cur.buy || inc.buy || '', memo: cur.memo || inc.memo || '' } : { buy: inc.buy || '', memo: inc.memo || '' };
      });
      if (Array.isArray(j.custom)) { const ids = new Set(custom.map(c => c.id)); j.custom.forEach(c => { if (c && c.id && c.title && !ids.has(c.id)) custom.push(c); }); }
      save(); build(); render(); $('ovMenu').classList.remove('show'); toast('読み込みました');
    } catch { alert('このファイルは読み込めませんでした。バックアップのファイルを選んでください。'); }
  };
  r.readAsText(file);
}

function setChips() {
  document.querySelectorAll('[data-view]').forEach(b => b.classList.toggle('on', b.dataset.view === view));
}

document.addEventListener('click', e => {
  const t = e.target.closest('[data-tg]'); if (t) { e.stopPropagation(); quickToggle(t.dataset.tg); return; }
  const c = e.target.closest('[data-view]');
  if (c) {
    if (c.dataset.view === 'c') { openCustom(); return; }
    view = c.dataset.view; store(LS_VIEW, view);
    shown = PAGE; setChips(); render(); return;
  }
  const pl = e.target.closest('[data-pk]');
  if (pl) { F[pl.dataset.pk].delete(pl.dataset.pv); shown = PAGE; render(); return; }
  if (e.target.id === 'pClr') { FACETS.forEach(f => F[f.key].clear()); shown = PAGE; render(); return; }
  const mo = e.target.closest('[data-more]');
  if (mo) { const k = mo.dataset.more; expanded.has(k) ? expanded.delete(k) : expanded.add(k); renderFilter(); return; }
  const it = e.target.closest('.item'); if (it) { openDetail(it.dataset.key); return; }
  if (e.target.classList.contains('ov')) e.target.classList.remove('show');
});
document.addEventListener('change', e => {
  const cb = e.target.closest('[data-fk]'); if (!cb) return;
  const set = F[cb.dataset.fk];
  cb.checked ? set.add(cb.dataset.fv) : set.delete(cb.dataset.fv);
  shown = PAGE; render(); renderFilter();
});
bind('fBtn', 'onclick', () => { renderFilter(); $('ovFilter').classList.add('show'); });
bind('fDone', 'onclick', () => $('ovFilter').classList.remove('show'));
bind('fClear', 'onclick', () => { FACETS.forEach(f => F[f.key].clear()); makerQ = ''; shown = PAGE; render(); renderFilter(); });
bind('fabAdd', 'onclick', () => $('ovAdd').classList.add('show'));
bind('aClose', 'onclick', () => $('ovAdd').classList.remove('show'));
bind('aPhoto', 'onclick', () => { $('ovAdd').classList.remove('show'); openPhoto(); });
let qt; bind('q', 'oninput', () => { clearTimeout(qt); qt = setTimeout(() => { shown = PAGE; render(); }, 150); });
bind('sort', 'onchange', () => { store(LS_SORT, $('sort').value); shown = PAGE; render(); });
bind('fab', 'onclick', () => $('ovMenu').classList.add('show'));
bind('mClose', 'onclick', () => $('ovMenu').classList.remove('show'));
bind('mAdd', 'onclick', openAdd);
bind('mExport', 'onclick', exportData);
bind('mImport', 'onclick', () => $('fileIn').click());
bind('fileIn', 'onchange', e => { const f = e.target.files[0]; if (f) importData(f); e.target.value = ''; });
let rt; window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => view === 'c' && applyGrid(), 150); });

/* ===== 写真から登録（Tesseract.js による無料の文字認識） ===== */
const TESS_URL = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
let tessWorker = null, photoRows = [];
const NOISE = /nintendoswitch2?|nintendo|任天堂|switch2?|hac[pｐ]?[a-z0-9]{4,5}|bee[pｐ]?[a-z0-9]{4,5}/g;
const mnorm = s => norm(s).replace(NOISE, '');
const bigrams = s => { const b = new Set(); for (let i = 0; i < s.length - 1; i++) b.add(s.slice(i, i + 2)); return b; };
let gBigrams = null;
function loadScript(src) {
  return new Promise((ok, ng) => { if (window.Tesseract) return ok(); const el = document.createElement('script'); el.src = src; el.onload = ok; el.onerror = ng; document.head.appendChild(el); });
}
/* 読み取った1行と各ソフト名の似ている度合い（0〜1） */
function score(line, lb, g) {
  const tb = gBigrams.get(g.key);
  if (!tb.size || !lb.size) return 0;
  let hit = 0; lb.forEach(x => { if (tb.has(x)) hit++; });
  const dice = 2 * hit / (lb.size + tb.size);
  const cover = tb.size >= 3 ? hit / tb.size : 0;          // ソフト名がどれだけ含まれているか
  const exact = line.includes(g._m) && g._m.length >= 3 ? 1 : 0;
  return Math.max(dice, cover * 0.92, exact);
}
function matchLines(text) {
  if (!gBigrams) gBigrams = new Map(groups.map(g => [g.key, bigrams(g._m = mnorm(baseTitle(g.title)))]));
  const raw = text.split(/\n+/).map(l => mnorm(l)).filter(l => l.length >= 2);
  // 1本の背表紙が2行に分かれることがあるので、隣り合う行をつないだものも試す
  const lines = [...raw]; for (let i = 0; i < raw.length - 1; i++) lines.push(raw[i] + raw[i + 1]);
  const best = new Map();
  lines.forEach(line => {
    const lb = bigrams(line);
    const cands = groups.map(g => [g, score(line, lb, g)]).filter(x => x[1] >= 0.45).sort((a, b) => b[1] - a[1]).slice(0, 3);
    if (!cands.length) return;
    const [g, sc] = cands[0];
    const prev = best.get(g.key);
    if (!prev || prev.score < sc) best.set(g.key, { g, score: sc, line, alts: cands.slice(1).map(x => x[0]) });
  });
  return [...best.values()].sort((a, b) => b.score - a.score);
}
function defaultMember(g) { return (g.members.find(m => own[m.id]) || g.members[0]).id; }
function addRow(g, extra = {}) {
  if (photoRows.some(r => r.g.key === g.key)) return false;
  photoRows.push({ g, id: defaultMember(g), on: true, score: 1, line: '', alts: [], ...extra });
  return true;
}
function openPhoto() {
  photoRows = [];
  $('photo').innerHTML = `
    <h2>写真で登録</h2>
    <p class="note">ケースの背表紙を撮影すると、文字を読み取って一覧と照合します。読み取れなかったソフトは下の検索から追加できます。</p>
    <div class="row" style="margin:10px 0"><button class="btn pri" id="phPick">📷 写真を撮る</button></div>
    <input type="file" id="phIn" accept="image/*" capture="environment" hidden>
    <div id="phView"></div>
    <div id="phStatus" class="note"></div>
    <div id="phRes"></div>
    <div class="field"><label>読み取れなかったソフトを検索して追加</label><input type="search" id="phQ" placeholder="タイトルの一部"><div id="phSug"></div></div>
    <div class="field"><label><input type="checkbox" id="phToday" style="width:auto" checked> 購入日を今日にする（外すと空欄で登録）</label></div>
    <div class="row"><button class="btn" id="phClose">閉じる</button><button class="btn okb" id="phSave">登録</button></div>`;
  $('ovPhoto').classList.add('show');
  $('phPick').onclick = () => $('phIn').click();
  $('phIn').onchange = e => { const f = e.target.files[0]; if (f) runOcr(f); e.target.value = ''; };
  $('phClose').onclick = () => $('ovPhoto').classList.remove('show');
  $('phSave').onclick = savePhoto;
  $('phQ').oninput = () => {
    const q = norm($('phQ').value);
    $('phSug').innerHTML = q.length < 1 ? '' : groups.filter(g => g._n.includes(q)).slice(0, 8)
      .map(g => `<button class="btn small" style="display:block;width:100%;text-align:left;margin-top:6px" data-add="${esc(g.key)}">＋ ${esc(g.title)}</button>`).join('');
    $('phSug').querySelectorAll('[data-add]').forEach(b => b.onclick = () => {
      if (addRow(gIndex[b.dataset.add])) toast('追加しました'); else toast('すでに入っています');
      $('phQ').value = ''; $('phSug').innerHTML = ''; renderRows();
    });
  };
  renderRows();
}
async function shrink(file) {
  const img = await createImageBitmap(file);
  const k = Math.min(1, 2000 / Math.max(img.width, img.height));
  const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  const x = c.getContext('2d'); x.filter = 'grayscale(1) contrast(1.3)'; x.drawImage(img, 0, 0, c.width, c.height);
  return c;
}
async function runOcr(file) {
  const st = $('phStatus');
  $('phView').innerHTML = `<img class="prev" src="${URL.createObjectURL(file)}" alt=""><div class="bar2"><i id="phBar"></i></div>`;
  const bar = p => { const b = $('phBar'); if (b) b.style.width = Math.round(p * 100) + '%'; };
  try {
    st.textContent = '文字認識の準備中…（初回は辞書の読み込みに少し時間がかかります）';
    await loadScript(TESS_URL);
    if (!tessWorker) tessWorker = await Tesseract.createWorker(['jpn_vert', 'jpn'], 1, {
      logger: m => { if (m.status === 'recognizing text') { bar(m.progress); st.textContent = '読み取り中…'; } else if (m.progress != null) bar(m.progress * 0.5); },
    });
    const canvas = await shrink(file);
    const { data } = await tessWorker.recognize(canvas);
    bar(1);
    const found = matchLines(data.text || '');
    let added = 0;
    found.forEach(f => { if (addRow(f.g, { score: f.score, line: f.line, alts: f.alts, on: f.score >= 0.6 })) added++; });
    st.textContent = added ? `${added}本の候補が見つかりました。内容を確認して「登録」を押してください。` : '候補が見つかりませんでした。背表紙に近づいて撮るか、下の検索から追加してください。';
    renderRows();
  } catch (e) {
    st.textContent = '文字認識を始められませんでした。通信状態を確認して、もう一度お試しください。';
  }
}
function renderRows() {
  const box = $('phRes'); if (!box) return;
  box.innerHTML = photoRows.map((r, i) => {
    const g = r.g, already = owned(g).length > 0;
    const ver = g.members.length > 1 ? `<select data-ri="${i}">${g.members.map(m => `<option value="${esc(m.id)}" ${m.id === r.id ? 'selected' : ''}>${hwName(m.hw)}版</option>`).join('')}</select>` : `<span class="bd ${g.hws[0] == 2 ? 'sw2' : ''}">${hwName(g.hws[0])}</span>`;
    const alts = r.alts.length ? `<div class="note">別の候補：${r.alts.map((a, j) => `<button class="linkbtn" data-alt="${i}:${j}">${esc(a.title)}</button>`).join(' / ')}</div>` : '';
    return `<div class="res"><input type="checkbox" data-rc="${i}" ${r.on ? 'checked' : ''}>
      <div class="rt"><div>${esc(g.title)}${already ? ' <span class="bd buy">登録済み</span>' : ''}</div>${r.line ? `<div class="ocr">読み取り：${esc(r.line.slice(0, 30))}${r.score < 0.6 ? '（自信なし）' : ''}</div>` : ''}${alts}</div>${ver}</div>`;
  }).join('');
  box.querySelectorAll('[data-rc]').forEach(c => c.onchange = () => { photoRows[c.dataset.rc].on = c.checked; updSave(); });
  box.querySelectorAll('[data-ri]').forEach(c => c.onchange = () => { photoRows[c.dataset.ri].id = c.value; });
  box.querySelectorAll('[data-alt]').forEach(b => b.onclick = () => {
    const [i, j] = b.dataset.alt.split(':').map(Number), r = photoRows[i], a = r.alts[j];
    if (photoRows.some(x => x.g.key === a.key)) { toast('すでに入っています'); return; }
    r.alts[j] = r.g; r.g = a; r.id = defaultMember(a); r.on = true; renderRows();
  });
  updSave();
}
function updSave() { const n = photoRows.filter(r => r.on).length; const b = $('phSave'); if (b) b.textContent = n ? `${n}本を登録` : '登録'; }
function savePhoto() {
  const rows = photoRows.filter(r => r.on);
  if (!rows.length) { toast('登録するソフトにチェックを入れてください'); return; }
  const d = $('phToday').checked ? today() : '';
  let n = 0;
  rows.forEach(r => { if (!own[r.id]) { own[r.id] = { buy: d, memo: '' }; n++; } });
  save(); render(); $('ovPhoto').classList.remove('show');
  toast(n ? `${n}本を登録しました` : 'すべて登録済みでした');
}

/* ===== 夫婦で共有（Google スプレッドシート） ===== */
const LS_SYNC = 'sw-sync-v1', LS_SNAP = 'sw-snap-v1';
let syncCfg = load(LS_SYNC, null);           // { url, key }
let snap = load(LS_SNAP, null);              // 最後にサーバーと一致していた状態 { own:{}, custom:{} }
let syncState = 'off', syncBusy = false, lastSync = '';
const cmap = arr => Object.fromEntries(arr.map(c => [c.id, { id: c.id, title: c.title, hw: c.hw, date: c.date || '', maker: c.maker || '', custom: true }]));
const ownN = v => v ? { buy: v.buy || '', memo: v.memo || '' } : undefined;
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

async function api(method, body) {
  const u = syncCfg.url + (method === 'GET' ? `?key=${encodeURIComponent(syncCfg.key)}&t=${Date.now()}` : '');
  const r = await fetch(u, method === 'GET' ? {} : { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ key: syncCfg.key, ...body }) });
  const j = await r.json();
  if (j.error === 'key') throw new Error('key');
  if (!j.own) throw new Error('bad');
  return j;
}
/* 3者マージ：自分が変えていない項目は相手（サーバー）の内容、自分が変えた項目は自分の内容 */
function merge3(base, local, remote) {
  const out = {};
  new Set([...Object.keys(base), ...Object.keys(local), ...Object.keys(remote)]).forEach(id => {
    const v = same(local[id], base[id]) ? remote[id] : local[id];
    if (v !== undefined) out[id] = v;
  });
  return out;
}
function adopt(remote, base) {
  const lo = Object.fromEntries(Object.entries(own).map(([k, v]) => [k, ownN(v)]));
  const lc = cmap(custom);
  const before = JSON.stringify(own) + JSON.stringify(custom);
  own = merge3(base.own, lo, remote.own);
  custom = Object.values(merge3(base.custom, lc, remote.custom));
  snap = { own: remote.own, custom: remote.custom };
  store(LS_SNAP, snap); store(LS_OWN, own); store(LS_CUSTOM, custom);
  lastSync = new Date().toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' });
  if (JSON.stringify(own) + JSON.stringify(custom) !== before) { build(); render(); }
}
function diffOps() {
  if (!snap) return [];
  const ops = [];
  Object.entries(own).forEach(([id, v]) => { if (!same(ownN(v), snap.own[id])) ops.push({ t: 'own', id, v: ownN(v) }); });
  Object.keys(snap.own).forEach(id => { if (!own[id]) ops.push({ t: 'own', id, del: true }); });
  const lc = cmap(custom);
  Object.entries(lc).forEach(([id, v]) => { if (!same(v, snap.custom[id])) ops.push({ t: 'custom', id, v }); });
  Object.keys(snap.custom).forEach(id => { if (!lc[id]) ops.push({ t: 'custom', id, del: true }); });
  return ops;
}
function queuePush() { if (!syncCfg) return; clearTimeout(queuePush.t); queuePush.t = setTimeout(push, 500); }
async function push() {
  if (!syncCfg || !snap || syncBusy) { if (syncBusy) queuePush(); return; }
  const ops = diffOps(); if (!ops.length) return;
  syncBusy = true; syncStatus('saving');
  const base = snap;
  try { const st = await api('POST', { ops }); adopt(st, base); syncStatus('ok'); }
  catch (e) { syncStatus(e.message === 'key' ? 'key' : 'error'); }
  finally { syncBusy = false; }
  if (diffOps().length) queuePush();
}
async function pull() {
  if (!syncCfg || syncBusy) return;
  syncBusy = true; syncStatus('loading');
  try {
    const st = await api('GET');
    adopt(st, snap || { own: {}, custom: {} });
    syncStatus('ok');
  } catch (e) { syncStatus(e.message === 'key' ? 'key' : 'error'); }
  finally { syncBusy = false; }
  if (diffOps().length) push();
}
function syncStatus(st) {
  if (st) syncState = st;
  if (!syncCfg) syncState = 'off';
  const el = $('syncBadge'); if (!el) return;
  const map = { off: '', loading: '同期中…', saving: '保存中…', ok: '共有中', error: '同期できません', key: '合言葉が違います' };
  el.textContent = map[syncState] || '';
  el.className = 'sync ' + syncState;
  el.style.display = syncState === 'off' ? 'none' : '';
}
/* 初めてつなぐとき：両方のデータを合わせる（購入日・メモは入っている方を残す） */
async function connect(url, key) {
  syncCfg = { url: url.trim(), key: key.trim() };
  syncStatus('loading');
  try {
    const st = await api('GET');
    const mo = { ...st.own };
    Object.entries(own).forEach(([id, v]) => {
      const r = mo[id];
      mo[id] = r ? { buy: r.buy || v.buy || '', memo: r.memo || v.memo || '' } : ownN(v);
    });
    own = mo;
    const mc = { ...st.custom, ...cmap(custom) };
    custom = Object.values(mc);
    snap = { own: st.own, custom: st.custom };
    store(LS_SYNC, syncCfg); store(LS_SNAP, snap); store(LS_OWN, own); store(LS_CUSTOM, custom);
    build(); render(); syncStatus('ok');
    await push();
    return true;
  } catch (e) {
    syncCfg = null; syncStatus('off');
    alert(e.message === 'key' ? '合言葉が違います。Apps Script に書いた合言葉と同じものを入れてください。' : 'つなげませんでした。URLが正しいか、デプロイのアクセス設定が「全員」になっているか確認してください。');
    return false;
  }
}
function disconnect() {
  if (!confirm('共有をやめますか？この端末のデータはそのまま残ります。')) return;
  syncCfg = null; snap = null;
  try { localStorage.removeItem(LS_SYNC); localStorage.removeItem(LS_SNAP); } catch {}
  syncStatus('off'); openShare();
}
const b64e = s => btoa(unescape(encodeURIComponent(s)));
const b64d = s => decodeURIComponent(escape(atob(s)));
function shareLink() { return location.origin + location.pathname + '#share=' + encodeURIComponent(b64e(JSON.stringify(syncCfg))); }
function readShareLink() {
  const m = location.hash.match(/share=([^&]+)/); if (!m) return;
  history.replaceState(null, '', location.pathname + location.search);
  try {
    const c = JSON.parse(b64d(decodeURIComponent(m[1])));
    if (c.url && c.key && (!syncCfg || syncCfg.url !== c.url)) {
      setTimeout(async () => { if (await connect(c.url, c.key)) toast('共有をはじめました'); }, 300);
    }
  } catch {}
}
function openShare() {
  $('ovMenu').classList.remove('show');
  if (!syncCfg) {
    $('share').innerHTML = `
      <h2>夫婦で共有</h2>
      <p class="note">Googleスプレッドシートを保存先にして、2台のスマホで同じ所持データを使います。準備の手順は「設定手順」を見てください。</p>
      <div class="field"><label>ウェブアプリのURL</label><input id="shUrl" type="url" placeholder="https://script.google.com/macros/s/…/exec"></div>
      <div class="field"><label>合言葉</label><input id="shKey" type="text" autocomplete="off"></div>
      <p id="shErr" style="color:var(--accent);font-size:13px;display:none"></p>
      <div class="row"><button class="btn" id="shClose">閉じる</button><button class="btn pri" id="shGo">つなぐ</button></div>
      <p class="note" style="margin-top:12px"><a class="link" href="https://github.com/shakeourhands19-maker/switch_soft/blob/main/SETUP.md" target="_blank" rel="noopener">設定手順を見る ↗</a></p>`;
    $('shGo').onclick = async () => {
      const u = $('shUrl').value.trim(), k = $('shKey').value.trim(), er = $('shErr');
      if (!/^https:\/\/script\.google(usercontent)?\.com\//.test(u)) { er.textContent = 'Apps Script のウェブアプリURL（https://script.google.com/…）を入れてください'; er.style.display = 'block'; return; }
      if (!k) { er.textContent = '合言葉を入れてください'; er.style.display = 'block'; return; }
      $('shGo').textContent = 'つないでいます…';
      if (await connect(u, k)) { toast('共有をはじめました'); openShare(); } else $('shGo').textContent = 'つなぐ';
    };
    [$('shUrl'), $('shKey')].forEach(i => i.oninput = () => $('shErr').style.display = 'none');
  } else {
    $('share').innerHTML = `
      <h2>夫婦で共有</h2>
      <p class="note">状態：<b>${esc({ ok: '共有中', loading: '同期中', saving: '保存中', error: '同期できません（通信を確認してください）', key: '合言葉が違います' }[syncState] || '')}</b>${lastSync ? `（最終同期 ${lastSync}）` : ''}</p>
      <p class="note">もう1台には、下のボタンで送るリンクを開いてもらうだけで共有がはじまります。リンクには合言葉が含まれるので、夫婦の間だけで送ってください。</p>
      <button class="btn pri" id="shSend" style="width:100%;margin:6px 0">もう1台に共有リンクを送る</button>
      <button class="btn" id="shNow" style="width:100%;margin:6px 0">今すぐ同期</button>
      <div class="row" style="margin-top:6px"><button class="btn" id="shClose">閉じる</button><button class="btn" id="shOff">共有をやめる</button></div>`;
    $('shSend').onclick = async () => {
      const url = shareLink();
      if (navigator.share) { try { await navigator.share({ title: 'Switch ソフト管理（共有）', url }); return; } catch (e) { if (e.name === 'AbortError') return; } }
      try { await navigator.clipboard.writeText(url); toast('リンクをコピーしました'); } catch { prompt('このリンクを送ってください', url); }
    };
    $('shNow').onclick = async () => { await pull(); openShare(); toast(syncState === 'ok' ? '同期しました' : '同期できませんでした'); };
    $('shOff').onclick = disconnect;
  }
  $('shClose').onclick = () => $('ovShare').classList.remove('show');
  $('ovShare').classList.add('show');
}
window.addEventListener('hashchange', readShareLink);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') pull(); });
bind('mShare', 'onclick', openShare);
bind('syncBadge', 'onclick', openShare);

init();
})();
