'use strict';
// 単語帳 本体。データはブラウザの localStorage に置く。
const VERSION = '0.2.0';
const KEY_CARDS = 'tango.cards.v1';
const KEY_SET = 'tango.settings.v1';
const DAY = 24 * 60 * 60 * 1000;
// 「覚えた」を押した回数（箱）ごとに、次に出すまでの日数
const INTERVALS = [0, 1, 3, 7, 14, 30, 60];

const $ = (id) => document.getElementById(id);

// ---------- 保存 ----------
let cards = load(KEY_CARDS, []);
let settings = Object.assign({ rate: 0.9, lastDeck: '' }, load(KEY_SET, {}));

function load(key, def) {
  try { const v = JSON.parse(localStorage.getItem(key)); return v ?? def; } catch { return def; }
}
function saveCards() { localStorage.setItem(KEY_CARDS, JSON.stringify(cards)); }
function saveSettings() { localStorage.setItem(KEY_SET, JSON.stringify(settings)); }

function newId() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
function today0() { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); }
function isDue(c) { return (c.due || 0) <= Date.now(); }
function decks() { return [...new Set(cards.map(c => c.deck))].sort((a, b) => a.localeCompare(b, 'ja')); }
function fmtDate(ms) {
  if (!ms) return '';
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function parseDate(s) {
  const m = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/.exec((s || '').trim());
  return m ? new Date(+m[1], +m[2] - 1, +m[3]).getTime() : 0;
}

function toast(msg) {
  const t = $('toast');
  t.textContent = msg; t.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { t.hidden = true; }, 2200);
}

// 同じ科目・同じ表のカードがあれば上書き、なければ追加
function upsert(item) {
  const deck = (item.deck || '').trim() || '未分類';
  const front = (item.front || '').trim();
  if (!front) return 'skip';
  const old = cards.find(c => c.deck === deck && c.front === front);
  if (old) {
    old.back = (item.back ?? old.back).trim();
    old.note = (item.note ?? old.note ?? '').trim();
    if (item.box !== undefined) old.box = item.box;
    if (item.due !== undefined) old.due = item.due;
    return 'update';
  }
  cards.push({
    id: newId(), deck, front, back: (item.back || '').trim(), note: (item.note || '').trim(),
    box: item.box || 0, due: item.due || 0, created: item.created || fmtDate(Date.now()),
  });
  return 'add';
}

// ---------- 画面切りかえ ----------
const TITLES = { study: '学ぶ', add: '追加', list: '一覧', data: 'データ' };
function show(view) {
  document.querySelectorAll('.view').forEach(v => v.classList.toggle('active', v.id === 'v-' + view));
  document.querySelectorAll('.bottom button').forEach(b => b.classList.toggle('active', b.dataset.view === view));
  $('title').textContent = TITLES[view];
  refreshDecks();
  if (view === 'study') renderStudySetup();
  if (view === 'list') renderList();
  window.scrollTo(0, 0);
}
document.querySelectorAll('.bottom button').forEach(b => b.addEventListener('click', () => show(b.dataset.view)));

function refreshDecks() {
  const ds = decks();
  $('deck-list').innerHTML = ds.map(d => `<option value="${esc(d)}">`).join('');
  for (const sel of [$('study-deck'), $('list-deck')]) {
    const keep = sel.value || settings.lastDeck;
    const opts = [['', `すべて（${cards.length}）`]].concat(ds.map(d => {
      const all = cards.filter(c => c.deck === d);
      return [d, `${d}（${all.length}）`];
    }));
    sel.innerHTML = opts.map(([v, t]) => `<option value="${esc(v)}">${esc(t)}</option>`).join('');
    sel.value = ds.includes(keep) ? keep : '';
  }
  for (const id of ['paste-deck', 'one-deck']) {
    if (!$(id).value && settings.lastDeck) $(id).value = settings.lastDeck;
  }
}
function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}

// ---------- 学ぶ ----------
let session = null;

function pool() {
  const d = $('study-deck').value;
  return cards.filter(c => !d || c.deck === d);
}
function renderStudySetup() {
  $('study-setup').hidden = false; $('study-run').hidden = true; $('study-done').hidden = true;
  const p = pool();
  const due = p.filter(isDue).length;
  if (!cards.length) {
    $('study-count').textContent = 'まだカードがありません。「追加」から入れてください。';
  } else {
    $('study-count').textContent = `今日やる分：${due}枚（この科目は全部で${p.length}枚）`;
  }
  $('study-start').disabled = due === 0;
  $('study-all').hidden = p.length === 0 || due === p.length;
}
$('study-deck').addEventListener('change', () => { settings.lastDeck = $('study-deck').value; saveSettings(); renderStudySetup(); });
$('study-dir').addEventListener('change', () => { settings.dir = $('study-dir').value; saveSettings(); });

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
function startStudy(all) {
  const list = shuffle(pool().filter(c => all || isDue(c)));
  if (!list.length) return;
  session = { queue: list.map(c => c.id), total: list.length, done: 0, ok: 0, ng: 0, cur: null };
  $('study-setup').hidden = true; $('study-run').hidden = false; $('study-done').hidden = true;
  nextCard();
}
$('study-start').addEventListener('click', () => startStudy(false));
$('study-all').addEventListener('click', () => startStudy(true));

function nextCard() {
  if (!session.queue.length) return finishStudy();
  const id = session.queue.shift();
  const c = cards.find(x => x.id === id);
  if (!c) return nextCard();
  const dir = $('study-dir').value;
  const flip = dir === 'bf' || (dir === 'mix' && Math.random() < 0.5);
  session.cur = { c, q: flip ? c.back : c.front, a: flip ? c.front : c.back, wasDue: isDue(c) };
  $('flash-deck').textContent = c.deck;
  $('flash-q').textContent = session.cur.q;
  $('flash-a').textContent = session.cur.a;
  $('flash-note').textContent = c.note || '';
  $('flash-a').hidden = true; $('flash-note').hidden = true; $('flash-hint').hidden = false;
  $('judge').hidden = true;
  $('study-left').textContent = `のこり ${session.queue.length + 1} 枚`;
  $('study-bar').style.width = `${Math.round(session.done / session.total * 100)}%`;
}
function reveal() {
  if (!session || !session.cur) return;
  $('flash-a').hidden = false;
  $('flash-note').hidden = !session.cur.c.note;
  $('flash-hint').hidden = true;
  $('judge').hidden = false;
}
$('flash').addEventListener('click', reveal);

function judge(ok) {
  const { c, wasDue } = session.cur;
  if (ok) {
    if (wasDue) {
      c.box = Math.min((c.box || 0) + 1, INTERVALS.length - 1);
      c.due = today0() + INTERVALS[c.box] * DAY;
    }
    session.ok++; session.done++;
  } else {
    c.box = 0; c.due = 0;
    session.ng++;
    session.queue.push(c.id); // 覚えるまでこの回の最後にもう一度
  }
  saveCards();
  nextCard();
}
$('btn-ok').addEventListener('click', () => judge(true));
$('btn-ng').addEventListener('click', () => judge(false));
$('study-quit').addEventListener('click', () => { session = null; renderStudySetup(); });

function finishStudy() {
  $('study-bar').style.width = '100%';
  $('study-run').hidden = true; $('study-done').hidden = false;
  $('study-result').textContent = `${session.total}枚 おわり（「まだ」${session.ng}回）`;
  session = null;
}
$('study-back').addEventListener('click', renderStudySetup);

// ---------- 読み上げ ----------
function speak(text) {
  if (!('speechSynthesis' in window) || !text) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = /[ぁ-んァ-ヶ一-龠々]/.test(text) ? 'ja-JP' : 'en-US';
  u.rate = settings.rate;
  speechSynthesis.speak(u);
}
$('speak-q').addEventListener('click', (e) => { e.stopPropagation(); if (session?.cur) speak(session.cur.q); });
$('speak-a').addEventListener('click', (e) => { e.stopPropagation(); if (session?.cur) { reveal(); speak(session.cur.a); } });

// ---------- 追加：貼り付け ----------
document.querySelectorAll('.tab').forEach(t => t.addEventListener('click', () => {
  document.querySelectorAll('.tab').forEach(x => x.classList.toggle('active', x === t));
  document.querySelectorAll('.sub').forEach(s => s.classList.toggle('active', s.id === 'sub-' + t.dataset.sub));
}));

function promptText(deck) {
  return [
    'この写真から、暗記用の単語カードを作ってください。',
    deck ? `科目：${deck}` : '',
    '',
    '決まり：',
    '・1行に1枚、「表 | 裏 | メモ」の形で書く（メモはなくてよい）',
    '・英単語なら 表＝英単語、裏＝日本語の意味、メモ＝短い英語の例文',
    '・用語なら 表＝用語、裏＝短い説明（40字くらいまで）、メモ＝年号や関連する語',
    '・写真に載っている、覚えるべき語だけを出す',
    '・前置きやまとめは書かず、カードの行だけを出す',
    '・「|」は区切りにだけ使う',
    '・全部の行を1つのコードブロック（```）に入れる（コピーボタンで一度に写せるように）',
  ].filter((l, i) => l || i === 2).join('\n');
}
$('copy-prompt').addEventListener('click', async () => {
  const text = promptText($('paste-deck').value.trim());
  try { await navigator.clipboard.writeText(text); toast('コピーしました。Claude アプリに貼ってください'); }
  catch { $('paste-text').value = text; toast('コピーできなかったので欄に出しました。手でコピーしてください'); }
});

function parsePasted(text) {
  const out = [];
  for (let line of text.split(/\r?\n/)) {
    line = line.trim();
    if (!line || line.startsWith('```')) continue;
    if (/^\|?\s*:?-{2,}/.test(line)) continue;                 // 表の区切り線
    line = line.replace(/^([-*・•]|\d+[.)．])\s*/, '');           // 先頭の「- 」「1. 」
    let parts;
    if (/[|｜\t]/.test(line)) {
      parts = line.replace(/^[|｜]|[|｜]$/g, '').split(/\s*[|｜\t]\s*/);
    } else if (line.includes(',')) {
      parts = parseCSV(line)[0] || [];
    } else continue;
    parts = parts.map(s => s.replace(/\*\*/g, '').trim());
    if (parts.length < 2 || !parts[0] || !parts[1]) continue;
    if (parts[0] === '表' && parts[1] === '裏') continue;        // 見出し行
    out.push({ front: parts[0], back: parts[1], note: parts.slice(2).join(' / ') });
  }
  return out;
}

// クリップボードの中身を貼って、そのまま読み取る
$('paste-clip').addEventListener('click', async () => {
  try {
    const t = await navigator.clipboard.readText();
    if (!t.trim()) { toast('クリップボードが空です'); return; }
    $('paste-text').value = t;
    $('paste-read').click();
  } catch {
    toast('貼れませんでした。欄を長押しして「ペースト」してください');
  }
});

let pending = [];
$('paste-read').addEventListener('click', () => {
  pending = parsePasted($('paste-text').value);
  const box = $('paste-preview');
  if (!pending.length) {
    box.innerHTML = '<p class="muted">読み取れる行がありませんでした。「表 | 裏」の形か確かめてください。</p>';
    return;
  }
  const deck = $('paste-deck').value.trim() || '未分類';
  box.innerHTML = `<p class="muted">${pending.length}枚 見つかりました（科目：${esc(deck)}）。いらないものはチェックを外してください。</p>
    <ul class="list pv">${pending.map((p, i) => {
      const dup = cards.some(c => c.deck === deck && c.front === p.front);
      return `<li><input type="checkbox" data-i="${i}" checked>
        <div><div class="f">${esc(p.front)}${dup ? ' <span class="m">（もうある→上書き）</span>' : ''}</div>
        <div class="b">${esc(p.back)}</div>${p.note ? `<div class="m">${esc(p.note)}</div>` : ''}</div></li>`;
    }).join('')}</ul>
    <button id="paste-add" class="btn primary big">チェックしたものを追加</button>`;
  $('paste-add').addEventListener('click', () => {
    let add = 0, upd = 0;
    box.querySelectorAll('input[type=checkbox]').forEach(cb => {
      if (!cb.checked) return;
      const r = upsert({ ...pending[+cb.dataset.i], deck });
      if (r === 'add') add++; else if (r === 'update') upd++;
    });
    saveCards();
    settings.lastDeck = deck; saveSettings();
    toast(`追加 ${add}枚・上書き ${upd}枚`);
    pending = []; box.innerHTML = ''; $('paste-text').value = '';
    refreshDecks();
  });
});

// ---------- 追加：1枚ずつ ----------
$('one-add').addEventListener('click', () => {
  const item = { deck: $('one-deck').value, front: $('one-front').value, back: $('one-back').value, note: $('one-note').value };
  if (!item.front.trim() || !item.back.trim()) { toast('表と裏を入れてください'); return; }
  const r = upsert(item);
  saveCards();
  settings.lastDeck = item.deck.trim() || '未分類'; saveSettings();
  toast(r === 'update' ? '上書きしました' : '追加しました');
  $('one-front').value = ''; $('one-back').value = ''; $('one-note').value = '';
  $('one-front').focus();
  refreshDecks();
});

// ---------- 一覧・編集 ----------
function renderList() {
  const d = $('list-deck').value;
  const q = $('list-q').value.trim().toLowerCase();
  const items = cards.filter(c => (!d || c.deck === d) &&
    (!q || (c.front + ' ' + c.back + ' ' + (c.note || '')).toLowerCase().includes(q)));
  $('list-count').textContent = `${items.length}枚`;
  $('list').innerHTML = items.map(c => `<li data-id="${c.id}">
    <div class="f">${esc(c.front)}</div><div class="b">${esc(c.back)}</div>
    <div class="m">${esc(c.deck)}・覚えた回数 ${c.box || 0}・次回 ${c.due && c.due > Date.now() ? fmtDate(c.due) : '今日'}</div></li>`).join('');
}
$('list-deck').addEventListener('change', renderList);
$('list-q').addEventListener('input', renderList);

let editing = null;
$('list').addEventListener('click', (e) => {
  const li = e.target.closest('li');
  if (!li) return;
  editing = cards.find(c => c.id === li.dataset.id);
  if (!editing) return;
  $('e-deck').value = editing.deck; $('e-front').value = editing.front;
  $('e-back').value = editing.back; $('e-note').value = editing.note || '';
  $('edit').showModal();
});
$('edit').addEventListener('close', () => {
  const v = $('edit').returnValue;
  if (!editing) return;
  if (v === 'save') {
    editing.deck = $('e-deck').value.trim() || '未分類';
    editing.front = $('e-front').value.trim() || editing.front;
    editing.back = $('e-back').value.trim();
    editing.note = $('e-note').value.trim();
    saveCards(); toast('保存しました');
  } else if (v === 'del') {
    cards = cards.filter(c => c !== editing);
    saveCards(); toast('消しました');
  }
  editing = null;
  refreshDecks(); renderList();
});

// ---------- CSV ----------
function parseCSV(text) {
  const rows = []; let row = []; let f = ''; let q = false;
  text = text.replace(/^﻿/, '');
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; }
      else f += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') { row.push(f); f = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(f); rows.push(row); row = []; f = '';
    } else f += ch;
  }
  if (f || row.length) { row.push(f); rows.push(row); }
  return rows.filter(r => r.some(x => x.trim()));
}
function csvCell(s) {
  s = String(s ?? '');
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

const HEAD = ['科目', '表', '裏', 'メモ', '覚えた回数', '次回', '作成日'];
$('export').addEventListener('click', async () => {
  if (!cards.length) { toast('カードがありません'); return; }
  const lines = [HEAD.join(',')].concat(cards.map(c =>
    [c.deck, c.front, c.back, c.note, c.box || 0, fmtDate(c.due), c.created].map(csvCell).join(',')));
  const name = `単語帳_${fmtDate(Date.now())}.csv`;
  const blob = new Blob(['﻿' + lines.join('\r\n') + '\r\n'], { type: 'text/csv' });
  const file = new File([blob], name, { type: 'text/csv' });
  // iPhone では共有メニューから「ファイルに保存」できる
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: name }); return; }
    catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
});

$('import').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  const rows = parseCSV(await file.text());
  if (!rows.length) { toast('中身が空でした'); return; }
  const h = rows[0].map(s => s.trim());
  const col = (...names) => h.findIndex(x => names.includes(x));
  // 新しい形（科目,表,裏…）と、前の形（単語,意味,例文,タグ）のどちらも読む
  const iDeck = col('科目', 'タグ'), iFront = col('表', '単語'), iBack = col('裏', '意味'),
    iNote = col('メモ', '例文'), iBox = col('覚えた回数'), iDue = col('次回'), iCre = col('作成日');
  const hasHead = iFront >= 0 && iBack >= 0;
  const body = hasHead ? rows.slice(1) : rows;
  const get = (r, i, fb) => (i >= 0 ? r[i] : r[fb]) ?? '';
  let add = 0, upd = 0;
  for (const r of body) {
    const item = {
      deck: hasHead ? get(r, iDeck, -1) : r[0],
      front: hasHead ? get(r, iFront, -1) : r[1],
      back: hasHead ? get(r, iBack, -1) : r[2],
      note: hasHead ? get(r, iNote, -1) : (r[3] ?? ''),
    };
    if (hasHead && iBox >= 0 && r[iBox] !== '') item.box = Math.max(0, parseInt(r[iBox], 10) || 0);
    if (hasHead && iDue >= 0) item.due = parseDate(r[iDue]);
    if (hasHead && iCre >= 0 && r[iCre]) item.created = r[iCre];
    const res = upsert(item);
    if (res === 'add') add++; else if (res === 'update') upd++;
  }
  saveCards(); refreshDecks();
  toast(`取り込み：追加 ${add}枚・上書き ${upd}枚`);
});

// ---------- 設定 ----------
$('rate').value = settings.rate;
$('rate-val').textContent = `×${settings.rate}`;
$('rate').addEventListener('input', () => {
  settings.rate = +$('rate').value; $('rate-val').textContent = `×${settings.rate}`; saveSettings();
});
$('rate').addEventListener('change', () => speak('Hello. こんにちは'));
if (settings.dir) $('study-dir').value = settings.dir;

$('reset-progress').addEventListener('click', () => {
  if (!confirm('覚えた記録を全部消します。カードは残ります。よいですか？')) return;
  cards.forEach(c => { c.box = 0; c.due = 0; });
  saveCards(); toast('記録を消しました');
});
$('wipe').addEventListener('click', () => {
  if (!confirm('カードも記録も全部消します。先に書き出しましたか？')) return;
  if (!confirm('本当に全部消しますか？元に戻せません。')) return;
  cards = []; saveCards(); refreshDecks(); toast('全部消しました');
});
$('ver').textContent = `版 ${VERSION}`;

// ---------- オフラインで動くようにする ----------
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

show('study');
