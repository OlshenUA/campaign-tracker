"use strict";
// Вікна в #viewer (усередині сцени): досьє місця, журнал (Хроніка / Знання / Роздатки), аркуш персонажа й статус (hud.js) —
// «книги», що лежать поверх мапи (.viewer.float: мапу видно довкола); роздатка й зображення — на весь простір мапи (.viewer.doc).
// T.view — що відкрито: {t:'dossier', id} | {t:'journal'} | {t:'char', id} | {t:'status'} | {t:'doc', id, back} | {t:'img', back}.
// refresh() перемальовує відкрите вікно; відкрите з іншого вікна після закриття повертає до нього (back).

// ---------- види записів журналу ----------
const ENTRY_KINDS = {
  event: {name: 'Подія', icon: ''},
  moment: {name: 'Пам\'ятний момент', icon: '⭐'},
  hook: {name: 'Зачіпка', icon: '🪝'},
};
const entryKind = en => ENTRY_KINDS[en && en.kind] ? en.kind : 'event';
function kindBadge(en){ const k = entryKind(en); if (k === 'event') return '';
  return `<span class="kbadge ${k} ${en.done ? 'done' : ''}">${ENTRY_KINDS[k].icon} ${esc(ENTRY_KINDS[k].name)}${k === 'hook' && en.done ? ' · розкрито' : ''}</span>`; }
const plural = (n, one, few, many) => `${n} ${n % 10 === 1 && n % 100 !== 11 ? one : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? few : many}`;

// ---------- файли з теки assets/ репозиторію (підказки в полях «файл») ----------
const IMG_RE = /\.(jpe?g|png|webp|gif|avif|svg)$/i, TXT_RE = /\.(md|txt)$/i;
let _assets = null;
async function listAssets(){
  if (_assets) return _assets; const repo = TRACKER_CONFIG.repo; if (!repo) return (_assets = []);
  try { const r = await fetch(`https://api.github.com/repos/${repo}/contents/assets`); if (!r.ok) throw new Error(r.status);
    _assets = (await r.json()).filter(f => f.type === 'file' && f.name !== 'README.md').map(f => 'assets/' + f.name).sort((a, b) => collator.compare(a, b)); }
  catch (e){ console.warn('assets', e); _assets = []; } return _assets; }
// Поле з підказками файлів: <input list> + <datalist>, заповнюється в mountAssets.
function assetInput(id, value, placeholder, kind){ return `<input type="text" id="${id}" list="${id}_l" value="${esc(value || '')}" placeholder="${esc(placeholder || '')}" autocomplete="off"><datalist id="${id}_l" data-assets="${kind || ''}"></datalist>`; }
function mountAssets(root){ $$('datalist[data-assets]', root).forEach(async dl => { const k = dl.dataset.assets, re = k === 'img' ? IMG_RE : k === 'txt' ? TXT_RE : null;
  dl.innerHTML = (await listAssets()).filter(x => !re || re.test(x)).map(x => `<option value="${esc(x)}">`).join(''); }); }

// ---------- коли місце було задіяне ----------
function locDays(v, id){
  const m = new Map(), add = (day, sid) => { if (day == null) return; const o = m.get(day) || {day, ses: new Set()}; const s = sessionOf(v, sid); if (s) o.ses.add(s.n); m.set(day, o); };
  for (const en of entriesAt(v, id)) add(en.day, en.session); for (const t of visitsAt(v, id)) add(t.day); for (const d of docsAt(v, id)) add(d.day, d.session); for (const l of loreAt(v, id)) add(l.day, l.session);
  for (const o of m.values()) if (!o.ses.size) for (const en of v.entries || []) if (en.day === o.day){ const s = sessionOf(v, en.session); if (s) o.ses.add(s.n); }
  return [...m.values()].sort((a, b) => a.day - b.day); }
function dayChips(v, days){ return `<div class="chips">${days.map(o => `<button class="chip ${o.day > T.day ? 'later' : ''}" data-act="goDay" data-day="${o.day}" title="Перейти до цієї дати">${esc(fmtDay(v, o.day, true))}${o.ses.size ? ' · сесія ' + [...o.ses].sort((a, b) => a - b).join(', ') : ''}</button>`).join('')}</div>`; }
const locNotes = id => allNotes().filter(n => n.loc === id).sort((a, b) => (a.created || 0) - (b.created || 0));
function locSummary(v, id){
  const es = entriesAt(v, id), n = k => es.filter(en => entryKind(en) === k).length, open = es.filter(en => entryKind(en) === 'hook' && !en.done).length;
  return [n('event') && plural(n('event'), 'подія', 'події', 'подій'), n('moment') && plural(n('moment'), 'пам\'ятний момент', 'пам\'ятні моменти', 'пам\'ятних моментів'),
    n('hook') && plural(n('hook'), 'зачіпка', 'зачіпки', 'зачіпок') + (open && open < n('hook') ? ` (${open} відкрит${open === 1 ? 'а' : 'і'})` : ''),
    docsAt(v, id).length && plural(docsAt(v, id).length, 'роздатка', 'роздатки', 'роздаток'), locNotes(id).length && plural(locNotes(id).length, 'нотатка', 'нотатки', 'нотаток')].filter(Boolean).join(' · '); }

// ---------- вікно: спільне ----------
const viewDir = w => w.t === 'status' || w.t === 'agents' ? 'r' : w.t === 'char' ? 'l' : 'b';
// Закрити з анімацією (вікно їде туди, звідки з'явилося); роздатка й зображення закриваються одразу.
function closeViewAnimated(){ const el = $('#viewer'), w = T.view; if (!w || el.hidden || !el.classList.contains('float') || matchMedia('(prefers-reduced-motion: reduce)').matches){ closeAllViews(); return; }
  T.view = null; T.viewAnim = null; el.classList.remove('in-b', 'in-r', 'in-l'); el.classList.add('out-' + viewDir(w)); setTimeout(() => { if (!T.view) closeAllViews(); }, 300); }
const viewKey = w => w.t + ':' + (w.id || '') + (w.t === 'journal' ? ':' + (T.jw.tab || 'chron') : '');
function renderView(){
  const el = $('#viewer'), w = T.view; if (!w || w.t === 'doc' || w.t === 'img') return; if (w.t === 'board'){ bdOpen(); return; }   // дошка малює себе сама (board.js)
  const key = viewKey(w), a = document.activeElement;
  if (a && a.id === 'quickT' && el.contains(a) && el.dataset.view === key) return;   // не перемальовувати, поки гравець пише швидкі нотатки
  const body = $('.vbody', el), st = body ? body.scrollTop : 0, fresh = el.hidden || el.dataset.view !== key;
  if (el.hidden || /\bout-/.test(el.className)) T.viewAnim = 'in-' + viewDir(w);   // з роздатки назад — без анімації   // щойно з'являється — виїжджає
  const html = w.t === 'dossier' ? dossierHtml(w.id) : w.t === 'char' ? charSheetHtml(w.id) : w.t === 'status' ? statusHtml() : w.t === 'agents' ? agentsHtml() : journalWinHtml(); if (html == null){ closeAllViews(); return; }
  el.className = 'viewer float' + (T.viewAnim ? ' ' + T.viewAnim : ''); if (T.viewAnim){ const a = T.viewAnim; setTimeout(() => { el.classList.remove(a); if (T.viewAnim === a) T.viewAnim = null; }, 380); } el.innerHTML = html; el.dataset.view = key; el.hidden = false; const b = $('.vbody', el);
  mountDocs(el); mountToc(el); urMount(el, key); if (w.t === 'char') mountCharSheet(el); const sa = $('#stAt', el); if (sa) sa.addEventListener('change', () => { T.stAt = sa.value === '' ? null : +sa.value; renderView(); });
  const jump = T.jwJumpTo && document.getElementById(T.jwJumpTo); T.jwJumpTo = null;
  if (w.t === 'journal' && (T.jw.tab || 'chron') === 'chron') mountJournalWin(el, fresh);
  else if (jump) b.scrollTop = jump.getBoundingClientRect().top - b.getBoundingClientRect().top - 8;
  else if (!fresh) b.scrollTop = st; }
function openView(w){ T.view = w; $('#viewer').dataset.view = ''; renderView(); }
function closeAllViews(){ if (BD.edit) BD.edit.end(); T.view = null; UR.view = ''; UR.hold.clear(); T.viewAnim = null; const v = $('#viewer'); v.hidden = true; v.innerHTML = ''; v.dataset.view = ''; v.className = 'viewer'; }
ACT.closeViewer = () => { const w = T.view; if (w && w.back){ openView(w.back); return; } closeViewAnimated(); };
ACT.doc = d => { const back = T.view && T.view.t !== 'doc' ? T.view : null; T.view = {t: 'doc', id: d.id, back}; $('#viewer').dataset.view = ''; openDocViewer(d.id); };
ACT.locMap = d => { closeAllViews(); selectLoc(d.id, true); };
ACT.dossier = d => openView({t: 'dossier', id: d.id});
ACT.journalWin = () => { if (T.view && T.view.t === 'journal'){ closeViewAnimated(); return; } openView({t: 'journal'}); };
ACT.zoomImg = (d, el) => el.classList.toggle('zoom');

// ---------- книга: аркуш із главами й зміст ----------
// Глава — <section class="chapter" id data-title><h2>…</h2>…</section>; підзаголовки .md h3 — пункти змісту другого рівня.
function chapter(id, title, inner, o){ o = o || {};
  return `<section class="chapter ${o.cls || ''}" id="ch-${esc(id)}" ${o.u ? `data-u="${esc(o.u)}"` : ''} data-title="${esc(title)}"><h2>${esc(title)}${o.sub ? `<small>${esc(o.sub)}</small>` : ''}${o.tools || ''}</h2>${inner}</section>`; }
// .toc.fold — глави змісту згортаються (типово згорнуті): клік по закритій розгортає й гортає до неї, по відкритій — згортає; ▸ лише перемикає.
function mountToc(el){
  const toc = $('.toc', el), b = $('.vbody', el); if (!toc || !b) return; let n = 0, h = '<b>Зміст</b>'; const fold = toc.classList.contains('fold'), open = T.tocOpen = T.tocOpen || {};
  for (const s of $$('.page .chapter', el)){ let sub = '';
    for (const h3 of $$('.toc-sub, .md:not(.notoc) h3', s)){ h3.id = h3.id || s.id + '-' + (++n); sub += `<a class="sub" data-to="${h3.id}">${esc(h3.dataset.title || h3.textContent)}</a>`; }
    h += fold && sub ? `<div class="tg${open[s.id] ? ' open' : ''}" data-tg="${s.id}"><a data-to="${s.id}" data-fold><span class="tw" aria-hidden="true">▸</span>${esc(s.dataset.title)}</a><div class="tsubs">${sub}</div></div>` : `<a data-to="${s.id}">${esc(s.dataset.title)}</a>${sub}`; }
  toc.innerHTML = h;
  const setOpen = (g, on) => { g.classList.toggle('open', on); open[g.dataset.tg] = on; };
  let pin = null; for (const ev of ['wheel', 'touchstart', 'keydown']) b.addEventListener(ev, () => { pin = null; }, {passive: true});   // кліком вибрана глава світиться, навіть якщо до неї не докрутити
  toc.addEventListener('click', e => { const a = e.target.closest('[data-to]'); if (!a) return;
    if (a.hasAttribute('data-fold')){ const g = a.parentNode, was = g.classList.contains('open'); setOpen(g, !was); if (was || e.target.closest('.tw')) return; }
    const t = document.getElementById(a.dataset.to); if (!t) return; pin = a.dataset.to; mark();
    b.scrollTo({top: t.getBoundingClientRect().top - b.getBoundingClientRect().top + b.scrollTop - (matchMedia('(max-width:860px)').matches ? toc.offsetHeight + 8 : 8), behavior: 'smooth'}); });
  const mark = () => { const top = b.getBoundingClientRect().top + 60; let cur = null;
    for (const s of $$('.page .chapter', el)) if (s.getBoundingClientRect().top <= top) cur = s.id; if (pin) cur = pin;
    $$('a', toc).forEach(a => a.classList.toggle('on', a.dataset.to === cur));
    const on = $('a.on', toc); if (on && toc.scrollWidth > toc.clientWidth) toc.scrollLeft = on.offsetLeft - (toc.clientWidth - on.offsetWidth) / 2; };   // лише смужка змісту, не сторінка
  b.addEventListener('scroll', mark, {passive: true}); mark(); }

// ---------- досьє місця ----------
// Титул (зображення, короткий опис, коли тут бували), далі глави: детальний опис (кожен «# заголовок» — нова глава),
// Журнал, Пам'ятні моменти, Зачіпки, Роздатки, Таємне (майстру), Додаткові нотатки.
function descChapters(text){ const out = []; let cur = {title: 'Опис', lines: []};
  for (const ln of String(text || '').replace(/\r/g, '').split('\n')){ const m = ln.match(/^#\s+(.+)$/);
    if (m){ if (cur.lines.join('').trim()) out.push(cur); cur = {title: m[1].trim(), lines: []}; } else cur.lines.push(ln); }
  if (cur.lines.join('').trim() || cur.title !== 'Опис') out.push(cur); return out.map(c => ({title: c.title, text: c.lines.join('\n').trim()})); }
// Плитка зачіпки / пам'ятного моменту: дата, назва, текст обрізано — клік по плитці розгортає її на весь рядок (T.tileOpen).
function tileHtml(v, en, at){ const dmv = dmView(), ses = sessionOf(v, en.session);
  const chips = (en.chars || []).map(id => charChip(v, id)).join('') + (en.locs || []).filter(id => id !== at).map(id => locChip(v, id)).join('') + (en.docs || []).map(id => docChip(v, id)).join('');
  return `<article class="entry tile k-${entryKind(en)} ${en.done ? 'done' : ''} ${en.hidden ? 'is-hidden' : ''} ${(T.tileOpen || {})[en.id] ? 'open' : ''}" data-tile="${esc(en.id)}" data-u="e:${esc(en.id)}">
    <div class="emeta"><button class="link" data-act="goDay" data-day="${en.day}" title="Перейти до цієї дати на таймлайні">${esc(fmtDay(v, en.day, true))}</button>${ses ? ` · с. ${esc(ses.n)}` : ''}${en.hidden && dmv ? ' · <span class="sec">приховано</span>' : ''}${entryKind(en) === 'hook' && en.done ? ' · розкрито' : ''}
      ${en.ph ? hookTools(en) : dmv ? `<span class="etools"><button class="btn small" data-act="editEntry" data-id="${en.id}" title="Змінити">✎</button></span>` : ''}</div>
    ${en.title ? `<h5>${esc(en.title)}</h5>` : ''}${en.ph ? hookBy(v, en) : ''}<div class="tbody">${chips ? `<div class="chips">${chips}</div>` : ''}${en.text ? `<div class="md">${md(en.text)}</div>` : ''}${dmv && en.secret ? `<div class="secret md">${md(en.secret)}</div>` : ''}</div></article>`; }
document.addEventListener('click', e => { const t = e.target.closest('.tile[data-tile]'); if (!t || e.target.closest('a,button,input')) return;
  const o = T.tileOpen = T.tileOpen || {}, id = t.dataset.tile; o[id] = !o[id]; t.classList.toggle('open', !!o[id]); });
function dossierHtml(id){
  const v = V(), e = elById(v, id); if (!e) return null; const L = (v.locs || {})[id] || {}, dmv = dmView(), hid = dmv && elHidden(T.C, id);
  const es = entriesAt(v, id), of = k => es.filter(en => entryKind(en) === k), ds = docsAt(v, id), ns = locNotes(id), days = locDays(v, id);
  const hooks = of('hook').sort((a, b) => (!!a.done - !!b.done) || byDay(a, b));
  const add = (k, t) => !dmv && k === 'hook' ? ` <button class="btn solid small" data-act="newHook" data-loc="${esc(id)}">+ Зачіпка</button>` : dmv ? ` <button class="btn solid small" data-act="newEntry" data-loc="${esc(id)}" data-kind="${k}">+ ${t}</button>` : '';
  const list = (arr, empty) => arr.map(en => entryHtml(v, en, {at: id})).join('') || `<p class="muted">${empty}</p>`;
  let ch = '';
  descChapters(L.more).forEach((c, i) => { ch += chapter('d' + i, c.title, `<div class="md">${md(c.text)}</div>`); });
  const kn = loreAt(v, id);
  if (kn.length) ch += chapter('lore', dmv ? 'Знання про це місце' : 'Ваші знання про це місце', kn.map(l => { const p = loreParts(v, l);
    return `<article class="lore-item ${l.hidden && dmv ? 'is-hidden' : ''}" data-u="l:${esc(l.id)}"><h3 class="toc-sub lore-t" data-title="${esc(l.title || 'Без назви')}">${esc(l.title || 'Без назви')}${p.sub ? `<small>${esc(p.sub)}</small>` : ''}${p.tools}</h3>${p.body.replace(/^<div class="chips">[\s\S]*?<\/div>/, '')}</article>`; }).join(''));
  if (es.length || dmv) ch += chapter('log', 'Журнал', list(of('event'), 'Тут ще нічого не сталося.'), {tools: add('event', 'Подія')});
  // зачіпки ліворуч, пам'ятні моменти праворуч — плитками (на вузькому екрані одна під одною)
  const ms = of('moment'), col = (k, title, arr, sub, btn) => arr.length || dmv || k === 'hook' ? `<div class="hm-col k-${k}"><h4>${ENTRY_KINDS[k].icon} ${title}${sub ? `<small>${esc(sub)}</small>` : ''}${add(k, btn)}</h4>${arr.length ? `<div class="tiles">${arr.map(en => tileHtml(v, en, id)).join('')}</div>` : '<p class="muted">Ще немає.</p>'}</div>` : '';
  ch += chapter('hm', dmv || ms.length ? 'Зачіпки й пам\'ятні моменти' : 'Зачіпки',
    `<div class="hm-grid">${col('hook', 'Зачіпки', hooks, hooks.length ? `${hooks.filter(x => !x.done).length} відкрито` : '', 'Зачіпка')}${col('moment', 'Пам\'ятні моменти', ms, '', 'Момент')}</div>`);
  if (ds.length || dmv) ch += chapter('docs', 'Роздатки', ds.length ? docGrid(v, ds) : '<p class="muted">Тут ще нічого не знайшли.</p>', {tools: dmv ? ` <button class="btn solid small" data-act="newDoc" data-loc="${esc(id)}">+ Роздатка</button>` : ''});
  if (dmv && L.secret) ch += chapter('secret', 'Таємне', `<div class="secret md">${md(L.secret)}</div>`);
  ch += chapter('notes', 'Додаткові нотатки', ns.map(n => noteHtml(v, n, {noLoc: true})).join('') || '<p class="muted">Нотаток ще немає — додай першу.</p>', {tools: ` <button class="btn solid small" data-act="newNote" data-loc="${esc(id)}">+ Нотатка</button>`});
  return `<div class="vhead"><div class="vtitle"><small class="vkind">Досьє</small><h3>${esc(elName(v, id))}</h3></div>
    ${dmv ? `<button class="btn solid small" data-act="editLoc" data-id="${esc(id)}">✎ Досьє</button>` : ''}<button class="btn solid small" data-act="locMap" data-id="${esc(id)}">📍 На мапі</button><button class="btn solid small" data-act="journalWin">📖 Журнал</button><button class="x" data-act="closeViewer" aria-label="Закрити">×</button></div>
  <div class="vbody book"><nav class="toc" aria-label="Зміст"></nav><article class="page">
    <header class="page-title"><div class="vkind">${esc(elKind(e))}${hid ? ' · <span class="sec">приховано від гравців</span>' : ''}</div><h1>${esc(elName(v, id))}</h1>
      ${L.img ? `<img class="dos-img" src="${esc(srcUrl(L.img))}" alt="${esc(elName(v, id))}" data-act="zoomImg" title="Клік — збільшити">` : ''}
      ${L.text ? `<p class="lead">${esc(L.text)}</p>` : !L.more && !es.length ? `<p class="lead">${dmv ? 'Опису ще немає — «✎ Досьє» вгорі.' : 'Поки що про це місце нічого не відомо.'}</p>` : ''}
      ${days.length ? dayChips(v, days) : ''}<div class="orn">❦</div></header>
    ${ch}</article></div>`; }

// ---------- загальний журнал ----------
// Усі записи, нотатки й знайдені роздатки в хронологічному порядку; глави — сесії або дні.
function jwGroups(v){
  const jw = T.jw, q = (jw.q || '').trim().toLowerCase(), items = [];
  for (const en of allEntries(v)) if (entryMatches(v, en, q)) items.push({day: en.day, ses: en.session, o: 0, c: en.seq || 0, t: 'entry', x: en});
  for (const n of allNotes()) if (!q || [n.text, n.author, (charOf(v, n.char) || {}).name, n.loc ? elName(v, n.loc) : ''].join(' ').toLowerCase().includes(q)) items.push({day: n.day ?? null, o: 2, c: n.created || 0, t: 'note', x: n});
  for (const d of v.docs || []) if (d.day != null && (!q || (d.title || '').toLowerCase().includes(q))) items.push({day: d.day, ses: d.session || null, o: 1, t: 'doc', x: d});
  for (const l of loreFor(v)) if ((l.day != null || l.session) && (!q || [l.title, l.section, l.text].join(' ').toLowerCase().includes(q))) items.push({day: l.day ?? null, ses: l.session || null, o: 1, t: 'lore', x: l});
  for (const n of allLetters()) if ((n.day != null || n.session) && (!q || [n.to, n.text, n.author].join(' ').toLowerCase().includes(q))) items.push({day: n.day ?? null, ses: n.session || null, o: 2, c: n.created || 0, t: 'letter', x: n});
  for (const t of allTasks(v)) if (!q || [t.title, t.text, t.source].join(' ').toLowerCase().includes(q)){
    const g = t.got || {}, d = t.doneAt || {};
    if (g.day != null || g.session) items.push({day: g.day ?? null, ses: g.session || null, o: 1, t: 'task', k: 'got', x: t});
    if ((t.done || t.failed) && (d.day != null || d.session)) items.push({day: d.day ?? null, ses: d.session || null, o: 1, t: 'task', k: 'done', x: t}); }
  for (const n of v.news || []) if (n.day != null && (!q || [n.title, n.text].join(' ').toLowerCase().includes(q))) items.push({day: n.day, o: 1, t: 'news', x: n});
  const sesOfDay = new Map(); for (const en of (v.entries || []).slice().sort(byDay)) if (en.session && !sesOfDay.has(en.day)) sesOfDay.set(en.day, en.session);
  for (const it of items) if (it.t !== 'entry' && !it.ses) it.ses = it.day != null ? sesOfDay.get(it.day) || null : null;
  items.sort((a, b) => ((a.day ?? Infinity) - (b.day ?? Infinity)) || (a.o - b.o) || ((a.c || 0) - (b.c || 0)));
  const groups = new Map();
  if (jw.mode === 'day'){
    for (const it of items){ const k = it.day == null ? 'none' : String(it.day); if (!groups.has(k)) groups.set(k, {key: k, day: it.day, items: []}); groups.get(k).items.push(it); }
    for (const g of groups.values()){ const ns = [...new Set(g.items.map(i => (sessionOf(v, i.ses) || {}).n).filter(x => x != null))].sort((a, b) => a - b);
      g.title = g.day == null ? 'Без дати' : fmtDay(v, g.day); g.sub = [g.day != null ? dayNote(v, g.day) : '', ns.length ? 'сесія ' + ns.join(', ') : ''].filter(Boolean).join(' · ');
      g.label = g.day == null ? 'Без дати' : fmtDay(v, g.day, true) + (ns.length ? ' · с. ' + ns.join(', ') : ''); }
  } else {
    for (const s of (v.sessions || []).slice().sort((a, b) => (+a.n || 0) - (+b.n || 0))) groups.set(s.id, {key: s.id, s, items: []});
    for (const it of items){ const k = it.ses && groups.has(it.ses) ? it.ses : 'none'; if (!groups.has(k)) groups.set(k, {key: k, items: []}); groups.get(k).items.push(it); }
    if (groups.has('none')){ const g = groups.get('none'); groups.delete('none'); groups.set('none', g); }
    for (const g of groups.values()){ const s = g.s, ds = g.items.filter(i => i.day != null).map(i => i.day), lo = Math.min(...ds), hi = Math.max(...ds);
      const span = ds.length ? (lo === hi ? fmtDay(v, lo, true) : fmtDay(v, lo, true) + ' — ' + fmtDay(v, hi, true)) : '';
      g.day = ds.length ? lo : null; g.title = s ? `Сесія ${s.n}${s.title ? ' · ' + s.title : ''}` : 'Поза сесіями';
      g.sub = [span, s && s.real ? 'зіграно ' + fmtRealDate(s.real) : ''].filter(Boolean).join(' · '); g.label = s ? `Сесія ${s.n}${span ? ' · ' + span : ''}` : 'Поза сесіями'; } }
  return [...groups.values()].filter(g => g.items.length || (g.s && !q && (dmView() || g.s.text || g.s.title))); }
function jwItemHtml(v, it){
  if (it.t === 'entry') return entryHtml(v, it.x, {noSes: T.jw.mode === 'ses', later: true});
  if (it.t === 'note') return noteHtml(v, it.x);
  if (it.t === 'letter') return letterHtml(v, it.x);
  if (it.t === 'task'){ const t = it.x, w = it.k === 'done' ? t.doneAt : t.got; return `<div class="jw-found"><span class="muted">${w && w.day != null ? esc(fmtDay(v, w.day, true)) + ' · ' : ''}${it.k === 'done' ? (t.failed && !t.done ? 'провалено завдання' : 'виконано завдання') : 'отримано завдання'}${t.source && it.k !== 'done' ? ' від ' + esc(t.source) : ''}:</span> <button class="chip" data-act="taskOpen" data-id="${esc(t.id)}" data-ud="t:${esc(t.id)}">${t.done ? '✓' : t.failed ? '✕' : '☐'} ${esc(t.title)}</button></div>`; }
  if (it.t === 'lore'){ const l = it.x; return `<div class="jw-found ${l.hidden && dmView() ? 'is-hidden' : ''}"><span class="muted">${l.day != null ? esc(fmtDay(v, l.day, true)) + ' · ' : ''}нові знання:</span> <button class="chip" data-act="loreOpen" data-id="${esc(l.id)}" data-ud="l:${esc(l.id)}">📜 ${esc(l.title || 'Без назви')}</button>${(l.locs || []).map(x => locChip(v, x)).join('')}</div>`; }
  if (it.t === 'news'){ const n = it.x; return `<div class="jw-found ${n.hidden && dmView() ? 'is-hidden' : ''}"><span class="muted">${esc(fmtDay(v, n.day, true))} · новини:</span> <button class="chip" data-act="newsOpen" data-id="${esc(n.id)}" data-ud="w:${esc(n.id)}">📰 ${esc(n.title || 'Газета')}</button></div>`; }
  const d = it.x; return `<div class="jw-found ${d.hidden && dmView() ? 'is-hidden' : ''}"><span class="muted">${esc(fmtDay(v, d.day, true))} · знайдено:</span> ${docChip(v, d.id)}${d.loc && elById(v, d.loc) ? ' ' + locChip(v, d.loc) : ''}</div>`; }
// Глава хроніки: події, нотатки й листи — по порядку; зачіпки, пам'ятні моменти (плитками), знайдене (роздатки, знання) і решта (завдання, новини) —
// у згорнутих блоках унизу (<details>; що розгорнуто — T.jw.open[ключ групи:блок]; під час пошуку розгорнуто все).
const URK = {entry: 'e', doc: 'd', lore: 'l', task: 't', news: 'w', note: 'n', letter: 'n'};   // ключі «нового» (unread.js)
const JW_FOLD = [['hook', '🪝 Зачіпки'], ['moment', '⭐ Пам\'ятні моменти'], ['found', '📜 Знайдено'], ['other', '📋 Завдання й новини']];
const jwFold = it => it.t === 'entry' ? (entryKind(it.x) === 'event' ? '' : entryKind(it.x)) : it.t === 'doc' || it.t === 'lore' ? 'found' : it.t === 'task' || it.t === 'news' ? 'other' : '';
function jwGroupBody(v, g){ const main = g.items.filter(it => !jwFold(it)), open = T.jw.open || {};
  return main.map(it => jwItemHtml(v, it)).join('') + JW_FOLD.map(([k, t]) => { const arr = g.items.filter(it => jwFold(it) === k); if (!arr.length) return '';
    const key = g.key + ':' + k, isOpen = !!(T.jw.q || '').trim() || open[key];
    const sub = k === 'hook' ? (n => n ? ` · відкрито ${n}` : ' · усі розкрито')(arr.filter(it => !it.x.done).length) : '';
    const inner = k === 'hook' || k === 'moment' ? `<div class="tiles">${arr.map(it => tileHtml(v, it.x)).join('')}</div>` : arr.map(it => jwItemHtml(v, it)).join('');
    return `<details class="jw-fold k-${k}" data-jo="${esc(key)}" ${isOpen ? 'open' : ''}><summary data-ud="${arr.map(it => URK[it.t] + ':' + esc(it.x.id)).join(' ')}">${t} <small>${arr.length}${sub}</small></summary><div class="jw-fold-in">${inner}</div></details>`; }).join(''); }
const JW_TABS = [['chron', 'Хроніка'], ['tasks', 'Завдання'], ['lore', 'Знання'], ['docs', 'Роздатки']];
function jwHead(tab, extra){ return `<div class="vhead jw-head"><div class="bigtabs" role="tablist" aria-label="Журнал">${JW_TABS.map(([k, t]) => `<button class="bigtab" role="tab" data-act="jwTab" data-t="${k}" aria-pressed="${tab === k}">${t}</button>`).join('')}</div><span class="spacer"></span>${extra || ''}<button class="x" data-act="closeViewer" aria-label="Закрити">×</button></div>`; }
function bookPage(kind, title, body, tocCls){ return `<div class="vbody book"><nav class="toc${tocCls ? ' ' + tocCls : ''}" aria-label="Зміст"></nav><article class="page"><header class="page-title"><div class="vkind">${esc(kind)}</div><h1>${esc(title)}</h1><div class="orn">❦</div></header>${body}</article></div>`; }
// Роздатки: глави — сесії, у яких їх знайшли.
function docsBody(v){ const ds = (v.docs || []).slice().sort(byDay);
  if (!ds.length) return `<p class="muted" style="text-align:center">${dmView() ? 'Роздаток ще немає. Нові приховані, доки не позначиш «Гравці вже знайшли».' : 'Загін ще нічого не знайшов.'}</p>`;
  const gs = new Map(); for (const d of ds){ const s = sessionOf(v, d.session), k = s ? s.id : ''; if (!gs.has(k)) gs.set(k, {s, ds: []}); gs.get(k).ds.push(d); }
  const arr = [...gs.values()].sort((a, b) => (a.s ? +a.s.n || 0 : 1e9) - (b.s ? +b.s.n || 0 : 1e9));
  return arr.map((g, i) => chapter('hd' + i, g.s ? `Сесія ${g.s.n}${g.s.title ? ' · ' + g.s.title : ''}` : arr.length > 1 ? 'Поза сесіями' : 'Усі роздатки', docGrid(v, g.ds))).join(''); }
ACT.jwTab = d => { T.jw.tab = d.t; renderView(); };
function journalWinHtml(){
  const v = V(), jw = T.jw, tab = jw.tab || 'chron', dmv = dmView();
  if (tab === 'tasks') return jwHead(tab, '<button class="btn primary small" data-act="newTask">+ Завдання</button>') + bookPage(v.name || '', 'Завдання', tasksBody(v));
  if (tab === 'lore') return jwHead(tab, dmv ? '<button class="btn primary small" data-act="newLore">+ Знання</button>' : '') + bookPage(v.name || '', 'Знання', loreBody(v), 'fold');
  if (tab === 'docs') return jwHead(tab, dmv ? '<button class="btn primary small" data-act="newDoc" data-type="text">+ Текст</button><button class="btn primary small" data-act="newDoc" data-type="image">+ Зображення</button>' : '') + bookPage(v.name || '', 'Роздатки', docsBody(v));
  const gs = jwGroups(v); T.jwGroups = gs;
  if (!gs.some(g => g.key === jw.at)) jw.at = jwGroupFor(gs, T.day);
  const opts = gs.map(g => `<option value="${esc(g.key)}" ${g.key === jw.at ? 'selected' : ''}>${esc(g.label)}</option>`).join('');
  const body = gs.map(g => `<section class="chapter jw-group" id="ch-g${esc(g.key)}" data-g="${esc(g.key)}" data-title="${esc(g.label)}"><h2>${esc(g.title)}${g.sub ? `<small>${esc(g.sub)}</small>` : ''}${g.s && dmView() ? `<button class="btn solid small" data-act="editSession" data-id="${g.s.id}" title="Змінити сесію">✎</button>` : ''}</h2>
      ${g.s && g.s.text ? `<div class="md" data-u="S:${esc(g.s.id)}">${md(g.s.text)}</div>` : ''}${g.s && dmView() && g.s.secret ? `<div class="secret md">${md(g.s.secret)}</div>` : ''}
      ${jwGroupBody(v, g) || (g.s && g.s.text ? '' : '<p class="muted">Записів ще немає.</p>')}</section>`).join('') || `<p class="muted">${jw.q ? 'Нічого не знайдено.' : 'Журнал поки порожній.'}</p>`;
  return jwHead(tab) + `<div class="vtools">
    <div class="seg" role="group" aria-label="Групувати"><button class="btn small" data-act="jwMode" data-m="ses" aria-pressed="${jw.mode !== 'day'}">Сесії</button><button class="btn small" data-act="jwMode" data-m="day" aria-pressed="${jw.mode === 'day'}">Дні</button></div>
    <div class="jw-nav"><button class="btn small" data-act="jwStep" data-k="-1" title="Попередня">◀</button><select id="jwAt" aria-label="Перейти до">${opts}</select><button class="btn small" data-act="jwStep" data-k="1" title="Наступна">▶</button></div>
    <input type="search" id="jwQ" placeholder="Пошук…" value="${esc(jw.q || '')}">
    <span class="spacer"></span>${dmView() ? '<button class="btn primary small" data-act="newEntry">+ Запис</button>' : '<button class="btn solid small" data-act="newHook">+ Зачіпка</button>'}<button class="btn solid small" data-act="newNote">+ Нотатка</button></div>
  ` + bookPage(v.name || '', 'Журнал кампанії', body); }
function jwGroupFor(gs, day){ let best = gs.length ? gs[0].key : null; for (const g of gs) if (g.day != null && g.day <= day) best = g.key; return best; }
function jwScrollTo(el, key, smooth){ const s = $(`.jw-group[data-g="${CSS.escape(key)}"]`, el), b = $('.vbody', el); if (s && b) b.scrollTo({top: s.getBoundingClientRect().top - b.getBoundingClientRect().top + b.scrollTop - 8, behavior: smooth ? 'smooth' : 'auto'}); }
function mountJournalWin(el, fresh){
  const b = $('.vbody', el), sel = $('#jwAt', el), q = $('#jwQ', el);
  b.addEventListener('toggle', e => { const d = e.target.closest && e.target.closest('details[data-jo]'); if (!d || (T.jw.q || '').trim()) return; (T.jw.open = T.jw.open || {})[d.dataset.jo] = d.open; }, true);
  if (fresh || T.jwJump){ T.jwJump = false; jwScrollTo(el, T.jw.at); } else b.scrollTop = T.jwScroll || 0;
  sel.addEventListener('change', () => { T.jw.at = sel.value; jwScrollTo(el, sel.value, true); });
  q.addEventListener('input', () => { T.jw.q = q.value; T.jwJump = true; renderView(); const n = $('#jwQ'); if (n){ n.focus(); n.setSelectionRange(n.value.length, n.value.length); } });
  b.addEventListener('scroll', () => { T.jwScroll = b.scrollTop; const top = b.getBoundingClientRect().top + 60; let cur = null;
    for (const s of $$('.jw-group', b)) if (s.getBoundingClientRect().top <= top) cur = s.dataset.g;
    if (cur && cur !== T.jw.at){ T.jw.at = cur; sel.value = cur; } }, {passive: true}); }
ACT.jwMode = d => { T.jw.mode = d.m; T.jw.at = jwGroupFor(jwGroups(V()), T.day); T.jwJump = true; renderView(); };
ACT.jwStep = d => { const gs = T.jwGroups || [], i = gs.findIndex(g => g.key === T.jw.at), j = Math.max(0, Math.min(gs.length - 1, i + (+d.k))); if (!gs[j]) return;
  T.jw.at = gs[j].key; const el = $('#viewer'); $('#jwAt', el).value = T.jw.at; jwScrollTo(el, T.jw.at, true); };
