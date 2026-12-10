"use strict";
// «Нове» для гравців: червоні кружечки на кнопках, вкладках, у змісті та біля самих записів, доки гравець їх не побачить.
// Прочитане пам'ятає цей браузер окремо для кожного персонажа: localStorage seen:<кімната>:<персонаж> = {t0, s: {ключ: відбиток}}.
// Ключ — вид + id (e запис, S підсумок сесії, l знання, d роздатка, s статус, w новини, t завдання, n нотатка чи лист);
// відбиток — хеш видимих гравцю полів (URF), тож і змінений запис знову стає новим. У нотаток, листів і завдань замість хеша — час зміни.
// Новим буває ЛИШЕ записане майстром. Вміст кампанії (pub/) пише тільки він; нотатки, листи й завдання пишуть усі, тож там дивимось
// на позначку dm — час останньої зміни майстром (saveShared, saveTask). Зроблене гравцями не підсвічується нікому.
// Розмітка: data-u="ключ" — сам запис (прочитаний, коли трохи побув на екрані), data-ud="ключі" — лише вказівник з кружечком.
// Перший вхід: усе, що вже є, — прочитане. Для кампаній із SEEN_BASE (seen-base.js) прочитане те, що було на момент його знімка.
// Увага: зміниш набір полів чи їх порядок в URF — для всіх гравців усе знову стане новим.
const URF = {
  e: x => [x.title, x.text, x.day, x.session, x.kind, !!x.done, x.locs, x.chars, x.docs],
  S: x => [x.title, x.text],
  l: x => [x.title, x.section, x.text, x.src, x.img],
  d: x => [x.title, x.type, x.text, x.src, x.file],
  s: x => [x.title, x.kind, x.rtype, x.faction, x.text, x.img, x.level, x.levels],
  w: x => [x.title, x.day, x.text, x.src],
};
// порожнє поле й відсутнє — те саме (база відкидає порожні масиви)
const urHash = (k, x) => strHash(JSON.stringify(URF[k](x).map(f => f == null || f === '' || (Array.isArray(f) && !f.length) ? 0 : f))).toString(36);
const UR = {all: new Map(), src: null, st: null, stKey: '', hold: new Set(), view: '', timer: null, at: {}};

// Усе, що гравець може прочитати: ключ → {h, g: де рахується (chron|tasks|lore|docs|status|news|me), time}
function urAll(){ const v = V(), src = [v, T.notes, T.mine, T.tasks, T.charId]; if (UR.src && src.every((x, i) => x === UR.src[i])) return UR.all; UR.src = src;
  const m = new Map(), add = (k, arr, g) => { for (const x of arr || []) m.set(k + ':' + x.id, {h: urHash(k, x), g}); };
  add('e', v.entries, 'chron'); add('S', (v.sessions || []).filter(s => s.text), 'chron'); add('l', loreFor(v), 'lore'); add('d', v.docs, 'docs'); add('s', v.status, 'status'); add('w', v.news, 'news');
  const timed = (k, x, g, by) => { const t = x.dm || (by === 'Майстер' ? x.created : 0); if (t) m.set(k + ':' + x.id, {h: String(t), time: t, g}); };
  for (const t of allTasks(v)) timed('t', t, 'tasks', t.by);
  for (const n of allNotes()) if (n.uid !== store.uid && !n.private) timed('n', n, 'chron', n.author);
  for (const n of allLetters()) if (n.uid !== store.uid && !n.private) timed('n', n, n.day != null || n.session ? 'chron' : 'me', n.author);
  return (UR.all = m); }
function urState(){ const key = 'seen:' + T.room + ':' + (T.charId || ''); if (UR.st && UR.stKey === key) return UR.st;
  let st = lsJSON(key, null); UR.stKey = key;
  if (!st || !st.s){ const all = urAll(), known = [...all.keys()].some(k => SEEN_BASE.s[k]); st = {t0: known ? SEEN_BASE.t : Date.now(), s: {}};
    for (const [k, it] of all) if (!it.time && (!known || (SEEN_BASE.s[k] || '').split(' ').includes(it.h))) st.s[k] = it.h;
    lsSet(key, JSON.stringify(st)); }
  return (UR.st = st); }
const urOn = () => !!T.room && !isDM() && !!T.P;
function isNew(k){ if (!urOn()) return false; const it = urAll().get(k); if (!it) return false; const s = urState().s[k]; return it.time ? it.time > (+s || urState().t0) : s !== it.h; }
const urAny = keys => String(keys || '').split(' ').some(isNew);
function urCount(g){ if (!urOn()) return 0; let n = 0; for (const [k, it] of urAll()) if (g.includes(it.g) && isNew(k)) n++; return n; }
function urSeen(keys, quiet){ if (!urOn()) return; const all = urAll(), st = urState(); let ch = false;
  for (const k of keys) if (isNew(k)){ st.s[k] = all.get(k).h; if (!quiet) UR.hold.add(k); ch = true; }
  if (ch){ lsSet(UR.stKey, JSON.stringify(st)); urHud(); urMark(); } }

// ---------- кнопки поверх мапи ----------
const urBadge = n => n ? `<b class="tbadge new" aria-label="нового: ${n}">${n > 99 ? '99+' : n}</b>` : '';
function urHud(){ for (const [id, g] of [['#jBtn', ['chron', 'tasks', 'lore', 'docs']], ['#stBtn', ['status']]]){ const b = $(id); if (!b) continue; const o = $('.tbadge', b); if (o) o.remove(); b.insertAdjacentHTML('beforeend', urBadge(urCount(g))); }
  const tab = $('#news .news-tab'); if (tab) tab.classList.toggle('fresh', urCount(['news']) > 0);
  const me = urOn() && [...urAll()].some(([k, it]) => k.startsWith('n:') && isNew(k) && ((T.notes[k.slice(2)] || {}).char === T.charId) && T.notes[k.slice(2)].share !== 'party');
  const c = $('#chars .charbtn.me'); if (c) c.classList.toggle('udot', !!me); }

// ---------- відкрите вікно ----------
const UR_WIN = {chron: 'chron', tasks: 'tasks', lore: 'lore', docs: 'docs'};
const urWin = () => { const w = T.view; return !w ? '' : w.t === 'status' ? 'status' : w.t === 'journal' ? UR_WIN[T.jw.tab || 'chron'] : ''; };
// Підсвітити нове у вікні. Прочитане щойно (hold) ще світиться саме по собі, доки вікно не закриють, але кружечків у змісті вже не дає.
function urMark(){ const el = $('#viewer'); if (el.hidden || !urOn() || !el.classList.contains('float')) return;
  for (const x of $$('[data-u]', el)){ const n = urAny(x.dataset.u); x.classList.toggle('is-new', n || UR.hold.has(x.dataset.u)); x.classList.toggle('unread', n); }
  for (const x of $$('[data-ud]', el)) x.classList.toggle('udot', urAny(x.dataset.ud));
  const jw = T.view && T.view.t === 'journal', sel = '[data-u].unread, .doc.udot, .st-tog.udot' + (jw ? '' : ', .chip.udot');
  for (const a of $$('.toc a[data-to]', el)){ const t = document.getElementById(a.dataset.to); if (!t) continue; const box = t.matches('.chapter') ? t : t.closest('[data-u]') || t; a.classList.toggle('udot', (box.matches(sel)) || !!$(sel, box)); }
  for (const b of $$('.bigtab[data-t]', el)){ const o = $('.tbadge', b); if (o) o.remove(); b.insertAdjacentHTML('beforeend', urBadge(urCount([UR_WIN[b.dataset.t]]))); }
  const g = urWin(), n = g ? urCount([g]) : 0, all = $('.ur-all', el); if (all) all.classList.toggle('off', !n); }
function urMount(el, key){ if (UR.view !== key){ UR.view = key; UR.hold.clear(); } if (!urOn()) return;
  const g = urWin(), head = $('.page-title', el); if (g && head && urCount([g])) head.insertAdjacentHTML('beforeend', '<button class="btn solid small ur-all" data-act="urAll">✓ Позначити все тут прочитаним</button>');
  urMark(); urWatch(); }
ACT.urAll = () => { const g = urWin(); if (g) urSeen([...urAll()].filter(([, it]) => it.g === g).map(([k]) => k)); };
// Запис прочитано, коли його видно понад секунду (у відкритому вікні, без діалогу чи газети зверху).
function urWatch(){ if (UR.timer || !$('#viewer [data-u].unread')) return; UR.at = {};
  UR.timer = setInterval(() => { const el = $('#viewer'), b = $('.vbody', el), xs = el.hidden || !b ? [] : $$('[data-u].unread', b); if (!xs.length){ clearInterval(UR.timer); UR.timer = null; return; }
    if (document.visibilityState === 'hidden' || openDialogs.length || T.news.open){ UR.at = {}; return; }
    const r = b.getBoundingClientRect(), toc = $('.toc', b), top = r.top + (toc && matchMedia('(max-width:860px)').matches ? toc.offsetHeight : 0), at = {}, done = [];
    for (const x of xs){ const q = x.getBoundingClientRect(), vis = Math.min(q.bottom, r.bottom) - Math.max(q.top, top); if (!q.height || vis < Math.min(90, q.height * .7)) continue;
      at[x.dataset.u] = (UR.at[x.dataset.u] || 0) + 1; if (at[x.dataset.u] >= 4) done.push(x.dataset.u); }
    UR.at = at; if (done.length) urSeen(done); }, 350); }
