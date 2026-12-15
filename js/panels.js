"use strict";
// Бічна панель (вкладки) і віконце місця на мапі.
// Дії з розмітки: data-act="назва" → ACT[назва](dataset, елемент, подія). Нова кнопка = атрибут + функція в ACT.
// Нова вкладка = запис у TABS: {id, title, dm?, render() → html, mount?(body)}.

const ACT = {};
document.addEventListener('click', e => { const t = e.target.closest('[data-act]'); if (!t || t.disabled) return; const f = ACT[t.dataset.act]; if (!f) return; e.preventDefault(); e.stopPropagation(); f(t.dataset, t, e); });

const TABS = [
  {id: 'journal', title: 'Журнал', render: tabJournal, mount: mountJournal},
  {id: 'docs', title: 'Роздатки', render: tabDocs, mount: mountDocs},
  {id: 'notes', title: 'Нотатки', render: tabNotes, mount: mountNotes},
  {id: 'party', title: 'Загін', render: tabParty},
  {id: 'agents', title: 'Агенти', dm: true, render: () => tabAgents(), badge: () => agAlarm(T.C)},
  {id: 'vis', title: 'Видимість', dm: true, render: tabVis, mount: mountVis},
  {id: 'camp', title: 'Кампанія', dm: true, render: tabCamp},
];
const dmView = () => isDM() && !T.pov;
const fmtReal = t => { try { return new Date(t).toLocaleString('uk-UA', {day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit'}); } catch (e){ return ''; } };
const fmtRealDate = s => { if (!s) return ''; try { return new Date(s + 'T12:00').toLocaleDateString('uk-UA', {day: 'numeric', month: 'long', year: 'numeric'}); } catch (e){ return s; } };

function renderTabs(){ const list = TABS.filter(t => !t.dm || isDM()); if (!list.some(t => t.id === T.tab)) T.tab = list[0].id;
  $('#tabs').innerHTML = list.map(t => `<button class="btn ${t.dm ? 'dmtab' : ''}" role="tab" data-act="tab" data-tab="${t.id}" aria-pressed="${t.id === T.tab}">${esc(t.title)}${t.badge && t.badge() ? `<b class="tbadge">${t.badge()}</b>` : ''}</button>`).join(''); }
function renderTab(){ const t = TABS.find(x => x.id === T.tab) || TABS[0]; const body = $('#tabBody');
  const a = document.activeElement, aid = a && body.contains(a) && a.id, sel = aid && a.selectionStart, st = body.scrollTop;
  body.innerHTML = t.render(); if (t.mount) t.mount(body); body.scrollTop = st;
  if (aid){ const n = document.getElementById(aid); if (n){ n.focus(); try { if (sel != null) n.setSelectionRange(sel, sel); } catch (e){} } } }
ACT.tab = d => { T.tab = d.tab; renderTabs(); renderTab(); $('#tabBody').scrollTop = 0; if (matchMedia('(max-width:860px)').matches) $('#side').classList.add('open'); };

// ---------- дрібні шматки розмітки ----------
function locChip(v, id){ if (!elById(v, id)) return ''; const hid = dmView() && elHidden(T.C, id); return `<button class="chip ${hid ? 'hid' : ''}" data-act="loc" data-id="${esc(id)}" title="Показати на мапі">📍 ${esc(elName(v, id))}</button>`; }
function charChip(v, id){ const c = charOf(v, id); if (!c) return ''; return `<span class="chip static ${c.hidden && dmView() ? 'hid' : ''}"><span class="dot" style="background:${esc(c.color || '#888')}"></span>${esc(c.name)}</span>`; }
function docChip(v, id){ const d = docOf(v, id); if (!d) return ''; return `<button class="chip ${d.hidden && dmView() ? 'hid' : ''}" data-act="doc" data-id="${esc(id)}" data-ud="d:${esc(id)}">${d.type === 'image' ? '🖼' : '📜'} ${esc(d.title || 'Без назви')}</button>`; }
// Записи того самого дня й виду (у досьє — лише цього місця): між ними можна міняти порядок.
// Зачіпки й пам'ятні моменти показуються окремими блоками, тож події переставляються лише між подіями.
const sameDay = (v, en, at) => (v.entries || []).filter(e => (e.day ?? null) === (en.day ?? null) && entryKind(e) === entryKind(en) && (!at || (e.locs || []).includes(at)));
const sameDayCount = (v, en, at) => sameDay(v, en, at).length;
ACT.moveEntry = d => { const C = T.C, en = C.entries.find(e => e.id === d.id); if (!en) return;
  const shown = sameDay(C, en, d.at).sort(byDay), i = shown.indexOf(en), nb = shown[i + (+d.dir)]; if (!nb) return;
  const all = sameDay(C, en).sort(byDay), a = all.indexOf(en), b = all.indexOf(nb); all[a] = nb; all[b] = en;
  all.forEach((e, k) => { e.seq = k + 1; }); changed(); };
function entryHtml(v, en, o){ o = o || {}; const ses = sessionOf(v, en.session), dmv = dmView();
  const locs = (en.locs || []).filter(id => id !== o.at).map(id => locChip(v, id)).join(''), chars = (en.chars || []).map(id => charChip(v, id)).join(''), docs = (en.docs || []).map(id => docChip(v, id)).join('');
  return `<article class="entry k-${entryKind(en)} ${en.done ? 'done' : ''} ${en.hidden ? 'is-hidden' : ''} ${o.later && en.day > T.day ? 'later' : ''}" data-u="e:${esc(en.id)}">
    <div class="emeta"><button class="link" data-act="goDay" data-day="${en.day}" title="Перейти до цієї дати на таймлайні">${esc(fmtDay(v, en.day))}</button>${ses && !o.noSes ? ` · <span>сесія ${esc(ses.n)}</span>` : ''}${en.hidden && dmv ? ' · <span class="sec">приховано</span>' : ''}
    ${en.ph ? hookTools(en) : dmv ? `<span class="etools">${sameDayCount(v, en, o.at) > 1 ? `<button class="btn small" data-act="moveEntry" data-id="${en.id}" data-dir="-1" ${o.at ? `data-at="${esc(o.at)}"` : ''} title="Вище (раніше того ж дня)">↑</button><button class="btn small" data-act="moveEntry" data-id="${en.id}" data-dir="1" ${o.at ? `data-at="${esc(o.at)}"` : ''} title="Нижче (пізніше того ж дня)">↓</button>` : ''}<button class="btn small" data-act="editEntry" data-id="${en.id}" title="Змінити">✎</button></span>` : ''}</div>
    ${kindBadge(en)}${en.title ? `<h5>${esc(en.title)}</h5>` : ''}${en.ph ? hookBy(v, en) : ''}
    ${chars || locs || docs ? `<div class="chips">${chars}${locs}${docs}</div>` : ''}
    ${en.text ? `<div class="md">${md(en.text)}</div>` : ''}
    ${dmv && en.secret ? `<div class="secret md">${md(en.secret)}</div>` : ''}</article>`; }
// Хто написав: персонаж (n.char, з портретом) або підпис author.
function noteAuthor(v, n){ const c = n.char && charOf(v, n.char); return c ? `<button class="nauthor" data-act="charSheet" data-id="${esc(c.id)}" title="Аркуш персонажа">${charFace(c, 'xs')}<b>${esc(c.name)}</b></button>` : `<b>${esc(n.author || 'Гравець')}</b>`; }
function noteHtml(v, n, o){ o = o || {}; const mine = myNote(n), canDel = mine || isDM();
  const meta = [o.noAuthor ? '' : noteAuthor(v, n), n.day != null ? `<button class="link" data-act="goDay" data-day="${n.day}">${esc(fmtDay(v, n.day, true))}</button>` : '', `<span title="Коли написано">${esc(fmtReal(n.updated || n.created))}</span>`, n.about && !o.noAbout && charOf(v, n.about) ? 'про ' + esc(charOf(v, n.about).name) : ''].filter(Boolean).join(' · ');
  return `<div class="note ${mine ? 'mine' : ''} ${n.private ? 'private' : ''}" data-u="n:${esc(n.id)}"><div class="emeta">${meta}${n.private ? ' · <span class="badge">лише для мене</span>' : n.share === 'party' ? ' · <span class="badge">бачить загін</span>' : ''}
    <span class="etools">${mine ? `<button class="btn small" data-act="editNote" data-id="${n.id}" data-priv="${n.private ? 1 : ''}" title="Змінити">✎</button>` : ''}${canDel ? `<button class="btn small" data-act="delNote" data-id="${n.id}" data-priv="${n.private ? 1 : ''}" title="Видалити">🗑</button>` : ''}</span></div>
    ${n.loc && !o.noLoc ? `<div class="chips">${locChip(v, n.loc)}</div>` : ''}<div class="md">${md(n.text)}</div></div>`; }
// Чия нотатка: цього пристрою, або того самого персонажа (з іншого пристрою). Чужі гравцям не показуються і не редагуються.
const myNote = n => n.uid === store.uid && (isDM() || !n.char || !T.charId || n.char === T.charId);
const seeNote = n => isDM() || n.share === 'party' || (n.char ? n.char === T.charId : n.uid === store.uid);
// Хто бачить: 'party' — увесь загін; 'dm' — автор і майстер (notes/); 'me' — лише автор (mine/<uid>, майстер теж не бачить).
const asCharField = (cur, what) => isDM() ? `<label class="field"><span>Від імені — ${what} з'явиться на аркуші персонажа, і гравець її побачить (змінювати зможеш лише ти)</span><select id="asChar"><option value="">Майстер — від себе</option>${(T.C.chars || []).map(c => `<option value="${esc(c.id)}" ${c.id === cur ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>` : '';
const SHARE = [['party', 'Увесь загін'], ['dm', 'Я і майстер'], ['me', 'Лише я']];
const shareOf = (n, priv) => priv ? 'me' : n && n.share === 'party' ? 'party' : 'dm';
const shareRadios = (cur, noParty) => `<div class="field"><span>Хто бачить</span><div class="toolrow share">${SHARE.filter(([k]) => !noParty || k !== 'party').map(([k, t]) => `<label class="check" style="margin:0"><input type="radio" name="nShare" value="${k}" ${k === cur ? 'checked' : ''}> ${esc(t)}</label>`).join('')}</div></div>`;
// Записати нотатку/лист туди, де її бачать ті, кого вибрано (переносить між notes/ і mine/).
async function saveShared(id, wasPriv, share, rec){ const R = roomPath(T.room), up = {}, toPriv = share === 'me';
  if (share === 'party') rec.share = 'party'; else delete rec.share; if (isDM()) rec.dm = Date.now();   // dm — від майстра: для гравців «нове» (unread.js)
  up[`${R}/${toPriv ? 'mine/' + store.uid : 'notes'}/${id}`] = rec; if (wasPriv !== null && wasPriv !== toPriv) up[`${R}/${wasPriv ? 'mine/' + store.uid : 'notes'}/${id}`] = null;
  await store.update(up); }
function allNotes(){ const out = []; for (const id in T.notes || {}){ const n = T.notes[id]; if (n && typeof n === 'object' && !n.desc && !n.letter && seeNote(n)) out.push(Object.assign({id}, n)); } for (const id in T.mine || {}){ const n = T.mine[id]; if (n && typeof n === 'object' && !n.quick && !n.letter && seeNote(n)) out.push(Object.assign({id, private: true}, n)); } return out; }

// ---------- віконце місця ----------
function locCard(id){
  const v = V(), e = elById(v, id); if (!e) return ''; const L = (v.locs || {})[id] || {}, dmv = dmView(), hid = dmv && elHidden(T.C, id);
  let h = `<div class="pophead"><div><div class="kind">${esc(elKind(e))}${hid ? ' · <span class="sec">приховано від гравців</span>' : ''}</div><h3>${esc(elName(v, id))}</h3></div><button class="x" data-act="closePop" aria-label="Закрити">×</button></div>`;
  if (dmv) h += `<div class="poptools"><button class="eye ${hid ? 'off' : ''}" data-act="toggleHidden" data-id="${esc(id)}" title="${hid ? 'Приховано — показати гравцям' : 'Видно гравцям — приховати'}">${hid ? EYE_OFF : EYE_ON}</button>
    <button class="btn solid small" data-act="editLoc" data-id="${esc(id)}">✎ Опис</button><button class="btn solid small" data-act="newEntry" data-loc="${esc(id)}">+ Запис</button>
    <button class="btn solid small" data-act="partyHere" data-id="${esc(id)}" title="Додати точку маршруту загону сюди на ${esc(fmtDay(v, T.day, true))}">⚑ Загін тут</button><button class="btn solid small" data-act="newDoc" data-loc="${esc(id)}">+ Роздатка</button></div>`;
  if (L.text) h += `<div class="md">${md(L.text)}</div>`;
  if (dmv && L.secret) h += `<div class="secret md">${md(L.secret)}</div>`;
  const days = locDays(v, id), sum = locSummary(v, id);
  if (days.length) h += `<h4>Коли тут бували</h4>${dayChips(v, days)}`;
  if (dmv && sum) h += `<p class="muted popsum">${esc(sum)}</p>`;
  if (!L.text && !days.length && !dmv) h += '<p class="muted">Поки що про це місце нічого не відомо.</p>';
  h += `<div class="popfoot"><button class="btn primary small" data-act="dossier" data-id="${esc(id)}">📜 Досьє</button>${dmv ? `<button class="btn solid small" data-act="newNote" data-loc="${esc(id)}">+ Нотатка</button><button class="btn solid small" data-act="journalWin">📖 Журнал</button>` : ''}</div>`;
  return h; }
function renderPop(){ const pop = $('#pop'); if (!T.sel || !elById(V(), T.sel)){ pop.hidden = true; if (T.sel && !elById(V(), T.sel)) T.sel = null; return; }
  const st = pop.scrollTop; pop.innerHTML = locCard(T.sel); pop.hidden = false; pop.scrollTop = st; mvPlacePop(); }
function selectLoc(id, focus){ if (id && elById(V(), id)) mvSetLayer(elLayer(V(), id)); const changedSel = id !== T.sel; T.sel = id || null; if (focus && id) mvFocus(id); renderPop(); if (changedSel) $('#pop').scrollTop = 0; mvDraw();
  if (T.tab === 'notes') renderTab(); }
// Місце з вікна (журнал, досьє, аркуш) — його досьє з поверненням назад; з панелі — віконце на мапі.
ACT.loc = (d, el) => { if (el && el.closest('#viewer') && T.view){ const w = T.view, back = w.t === 'dossier' || w.t === 'doc' || w.t === 'img' ? w.back : w; openView({t: 'dossier', id: d.id, back}); return; }
  selectLoc(d.id, true); if (matchMedia('(max-width:860px)').matches) $('#side').classList.remove('open'); };
ACT.closePop = () => selectLoc(null);
ACT.goDay = d => setDay(+d.day);

// ---------- журнал ----------
function tabJournal(){
  const v = V(), dmv = dmView(), f = T.jf;
  let h = `<div class="toolrow"><input type="search" id="jq" placeholder="Пошук у журналі…" value="${esc(f.q)}"><select id="jch"><option value="">Усі персонажі</option>${(v.chars || []).map(c => `<option value="${c.id}" ${f.ch === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></div>
    <label class="check"><input type="checkbox" id="jupto" ${f.upto ? 'checked' : ''}> Лише до вибраної дати (${esc(fmtDay(v, T.day, true))})</label>`;
  h += `<div class="toolrow"><button class="btn solid small" data-act="journalWin">📖 Відкрити журнал</button>${dmv ? '<button class="btn primary small" data-act="newEntry">+ Запис</button><button class="btn solid small" data-act="newSession">+ Сесія</button>' : ''}</div>`;
  return h + `<div id="jlist">${journalList()}</div>`; }
function mountJournal(b){ const up = () => { $('#jlist', b).innerHTML = journalList(); };
  $('#jq', b).addEventListener('input', e => { T.jf.q = e.target.value; up(); }); $('#jch', b).addEventListener('change', e => { T.jf.ch = e.target.value; up(); });
  $('#jupto', b).addEventListener('change', e => { T.jf.upto = e.target.checked; up(); }); }
function entryMatches(v, en, q){ if (!q) return true; const hay = [en.title, en.text, dmView() ? en.secret : '', ...(en.locs || []).map(id => elName(v, id)), ...(en.chars || []).map(id => (charOf(v, id) || {}).name), en.by || '', fmtDay(v, en.day)].join(' ').toLowerCase(); return hay.includes(q); }
function journalList(){
  const v = V(), f = T.jf, q = f.q.trim().toLowerCase(), dmv = dmView();
  const es = allEntries(v).filter(en => entryMatches(v, en, q) && (!f.ch || (en.chars || []).includes(f.ch)) && (!f.upto || en.day <= T.day)).sort(byDay);
  const ses = (v.sessions || []).slice().sort((a, b) => (+a.n || 0) - (+b.n || 0));
  if (!es.length && !(dmv && ses.length && !q && !f.ch)) return `<p class="hint">${(v.entries || []).length ? 'Нічого не знайдено.' : dmv ? 'Журнал порожній. Додай перший запис: кнопка вище або «+ Запис» у віконці місця на мапі.' : 'Майстер ще нічого не записав.'}</p>`;
  let h = ''; const used = new Set();
  for (const s of ses){ const list = es.filter(en => en.session === s.id); list.forEach(en => used.add(en.id)); if (!list.length && (q || f.ch || f.upto || !dmv)) continue;
    h += `<div class="sesshead"><b>Сесія ${esc(s.n)}${s.title ? ' · ' + esc(s.title) : ''}</b><small>${esc(fmtRealDate(s.real))}</small>${dmv ? `<button class="btn small" data-act="editSession" data-id="${s.id}" title="Змінити сесію">✎</button>` : ''}</div>`;
    if (s.text) h += `<div class="md hint">${md(s.text)}</div>`; if (dmv && s.secret) h += `<div class="secret md">${md(s.secret)}</div>`;
    h += list.map(en => entryHtml(v, en, {noSes: true, later: true})).join('') || '<p class="hint">Записів ще немає.</p>'; }
  const rest = es.filter(en => !used.has(en.id));
  if (rest.length){ if (ses.length) h += `<div class="sesshead"><b>Поза сесіями</b></div>`; h += rest.map(en => entryHtml(v, en, {later: true})).join(''); }
  return h; }

// ---------- роздатки ----------
function tabDocs(){
  const v = V(), dmv = dmView(); const ds = (v.docs || []).slice().sort(byDay);
  let h = dmv ? `<div class="toolrow"><button class="btn primary small" data-act="newDoc" data-type="text">+ Текст</button><button class="btn primary small" data-act="newDoc" data-type="image">+ Зображення</button></div><p class="hint">Нові роздатки приховані, доки не позначиш «Гравці вже знайшли».</p>` : '';
  if (!ds.length) return h + `<p class="hint">${dmv ? 'Роздаток ще немає.' : 'Загін ще нічого не знайшов.'}</p>`;
  return h + docGrid(v, ds); }
function docGrid(v, ds){ const dmv = dmView();
  return '<div class="docs">' + ds.map(d => `<button class="doc ${d.hidden ? 'hid' : ''}" data-act="doc" data-id="${d.id}" data-ud="d:${d.id}"><div class="thumb" ${d.type === 'image' ? `data-thumb="${d.id}"` : ''}>${d.type === 'image' ? '' : esc(String(d.text || (d.src ? '📄 ' + d.src : '')).slice(0, 140))}</div>
    <b>${esc(d.title || 'Без назви')}</b><small>${d.day != null ? esc(fmtDay(v, d.day, true)) : ''}${sessionOf(v, d.session) ? ' · с. ' + esc(sessionOf(v, d.session).n) : ''}${d.loc && elById(v, d.loc) ? ' · ' + esc(elName(v, d.loc)) : ''}${d.hidden && dmv ? ' · <span class="sec">не знайдено</span>' : ''}</small></button>`).join('') + '</div>'; }
function mountDocs(b){ const v = V(); $$('[data-thumb]', b).forEach(el => { const d = docOf(v, el.dataset.thumb); if (d) docImage(d).then(u => { if (u) el.style.backgroundImage = `url("${u}")`; }); }); }

// ---------- нотатки ----------
function tabNotes(){
  const v = V(); const opts = [['all', 'Усі нотатки'], ['mine', 'Мої'], ['private', 'Лише для мене']]; if (T.sel) opts.push(['here', 'Про «' + elName(v, T.sel) + '»']);
  if (T.nf === 'here' && !T.sel) T.nf = 'all';
  let h = `<div class="toolrow"><button class="btn primary small" data-act="newNote">+ Нотатка</button><select id="nf">${opts.map(([k, t]) => `<option value="${k}" ${T.nf === k ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></div>
    <p class="hint">Хто бачить нотатку, гравець вибирає сам: увесь загін, він і майстер (типово) або лише він.${isDM() ? '' : ' Підписано як: <b>' + esc(authorName()) + '</b>.'}</p>`;
  let ns = allNotes(); if (T.nf === 'mine') ns = ns.filter(n => n.uid === store.uid); if (T.nf === 'private') ns = ns.filter(n => n.private); if (T.nf === 'here') ns = ns.filter(n => n.loc === T.sel);
  ns.sort((a, b) => (b.updated || b.created || 0) - (a.updated || a.created || 0));
  return h + (ns.map(n => noteHtml(v, n)).join('') || '<p class="hint">Нотаток ще немає.</p>'); }
function mountNotes(b){ $('#nf', b).addEventListener('change', e => { T.nf = e.target.value; renderTab(); }); }

// ---------- загін ----------
function tabParty(){
  const v = V(), dmv = dmView();
  let h = `<h2>Персонажі ${dmv ? '<button class="btn solid small" data-act="editChar">+ Персонаж</button>' : ''}</h2>`;
  const cs = v.chars || [];
  h += cs.length ? '<div class="list">' + cs.map(c => `<div class="li ${c.hidden && dmv ? 'hid' : ''}">${charFace(c, 'sm')}<div class="grow" style="white-space:normal"><b>${esc(c.name)}</b>${c.player ? ` <span class="sub">· ${esc(c.player)}</span>` : ''}${c.text ? `<div class="md hint" style="margin:2px 0 0">${md(c.text)}</div>` : ''}</div>${dmv ? `<button class="btn small" data-act="editChar" data-id="${c.id}" title="Змінити">✎</button>` : ''}</div>`).join('') + '</div>'
    : `<p class="hint">${dmv ? 'Додай персонажів гравців, щоб позначати в записах, хто був у пригоді.' : 'Майстер ще не додав персонажів.'}</p>`;
  h += `<h2>Маршрути ${dmv ? '<button class="btn solid small" data-act="editParty">+ Загін</button>' : ''}</h2>`;
  for (const p of v.parties || []){ const pts = partyPts(v, p.id), at = partyAt(v, p.id, T.day);
    h += `<div class="sesshead"><span class="swatch" style="background:${esc(p.color)}"></span><b>${esc(p.name)}</b><small>${at ? esc(pointName(v, at)) : 'ще не вирушив'}</small>${dmv ? `<button class="btn small" data-act="editParty" data-id="${p.id}" title="Назва й колір">✎</button>` : ''}</div>`;
    if (dmv) h += `<div class="toolrow"><button class="btn ${MV.mode === 'route' && T.party === p.id ? 'primary' : 'solid'} small" data-act="routeMode" data-id="${p.id}">✎ Маршрут на мапі</button><span class="hint" style="margin:0">точки ставляться на ${esc(fmtDay(v, T.day, true))}</span></div>`;
    h += pts.length ? '<div class="list">' + pts.map(t => `<div class="li ${t.day > T.day ? 'later' : ''}" style="${t.day > T.day ? 'opacity:.5' : ''}"><button class="link sub" data-act="goPoint" data-id="${t.id}">${esc(fmtDay(v, t.day, true))}</button><button class="grow link" style="text-decoration:none" data-act="goPoint" data-id="${t.id}">${esc(pointName(v, t))}${t.note ? ' — <span class="muted">' + esc(t.note) + '</span>' : ''}</button>${dmv ? `<button class="btn small" data-act="editPoint" data-id="${t.id}" title="Змінити точку">✎</button>` : ''}</div>`).join('') + '</div>'
      : `<p class="hint">Маршрут порожній.</p>`; }
  return h; }
ACT.goPoint = d => { const t = (V().track || []).find(x => x.id === d.id); if (!t) return; setDay(t.day); mvSetLayer(t.layer); if (t.loc && elById(V(), t.loc)) selectLoc(t.loc, true); else mvCenterOn(t.x, t.y); };

// ---------- видимість (майстер) ----------
const VIS_GROUPS = [
  ['pins', 'Мітки трекера', e => e.t === 'pin', true], ['stamps', 'Штампи', e => e.t === 'stamp', true],
  ['set', 'Поселення', e => e.t === 'shape' && ['vill', 'town', 'fort'].includes(e.o.kind), true],
  ['routes', 'Шляхи й дороги', e => e.t === 'shape' && ROUTE_KINDS.includes(e.o.kind), true], ['rivers', 'Річки', e => e.t === 'shape' && e.o.kind === 'river', false],
  ['stains', 'Плями', e => e.t === 'shape' && e.o.kind === 'stain', true], ['texts', 'Написи', e => e.t === 'text', false],
  ['nature', 'Ліси, гори, ландшафт', e => e.t === 'shape' && ['forest', 'mountain', 'terrain', 'marsh'].includes(e.o.kind), false],
  ['water', 'Суша й озера', e => e.t === 'shape' && ['land', 'lake'].includes(e.o.kind), false],
];
function visItems(){ const C = T.C, m = mapAll(mapOf(C)), out = [];
  for (const p of C.pins) out.push({t: 'pin', o: p}); for (const s of m.stamps || []) out.push({t: 'stamp', o: s}); for (const s of m.texts || []) out.push({t: 'text', o: s});
  for (const s of m.shapes || []) if (s.kind !== 'region') out.push({t: 'shape', o: s}); return out; }
function tabVis(){
  if (!T.C.map && !T.C.pins.length) return '<p class="hint">Спершу завантаж мапу (вкладка «Кампанія»).</p>';
  return `<p class="hint">Приховане гравці не бачать ні на мапі, ні в списках. На твоїй мапі воно заштриховане фіолетовим. Швидко: віконце місця → око.</p>
    <div class="toolrow"><input type="search" id="vq" placeholder="Знайти місце…" value="${esc(T.vf.q)}"><label class="check" style="margin:0"><input type="checkbox" id="vnamed" ${T.vf.named ? 'checked' : ''}> лише з назвою</label></div>
    <div class="toolrow"><button class="btn ${MV.mode === 'minor' ? 'primary' : 'solid'} small" data-act="minorMode">★ Важливі місця на мапі</button><span class="hint" style="margin:0">☆ у списку — неважливе: гравці його не вибирають і не бачать у списках</span></div>
    <div class="toolrow"><button class="btn solid small" data-act="visAll" data-h="">Показати все</button><button class="btn solid small" data-act="visAll" data-h="1" title="Сховати все, крім суші, озер, річок і природи">Сховати все, крім природи</button></div>
    <div id="vlist">${visList()}</div>`; }
function mountVis(b){ const up = () => { $('#vlist', b).innerHTML = visList(); };
  $('#vq', b).addEventListener('input', e => { T.vf.q = e.target.value; up(); }); $('#vnamed', b).addEventListener('change', e => { T.vf.named = e.target.checked; up(); });
  b.addEventListener('toggle', e => { const d = e.target.closest && e.target.closest('details[data-g]'); if (d) T.vf.open[d.dataset.g] = d.open; }, true); }
function visList(){
  const C = T.C, q = T.vf.q.trim().toLowerCase(); const items = visItems().map(e => ({e, id: e.o.id, name: elName(C, e.o.id), named: elNamed(C, e.o.id)}));
  let h = '';
  for (const [g, title, test, openDef] of VIS_GROUPS){
    const all = items.filter(x => test(x.e)); if (!all.length) continue; const rows = all.filter(x => (!T.vf.named || x.named) && (!q || x.name.toLowerCase().includes(q)));
    const nh = all.filter(x => elHidden(C, x.id)).length; const open = T.vf.open[g] ?? (openDef || !!q);
    rows.sort((a, b) => (b.named - a.named) || collator.compare(a.name, b.name));
    h += `<details data-g="${g}" ${open ? 'open' : ''}><summary class="sesshead" style="cursor:pointer"><b style="font-size:16px">${esc(title)}</b><small>${all.length}${nh ? ` · <span class="sec">приховано ${nh}</span>` : ''}</small></summary>
      <div class="toolrow"><button class="btn small solid" data-act="visGroup" data-g="${g}" data-h="1">Сховати всі</button><button class="btn small solid" data-act="visGroup" data-g="${g}" data-h="">Показати всі</button><button class="btn small solid" data-act="minorGroup" data-g="${g}" data-m="1">☆ Усі неважливі</button><button class="btn small solid" data-act="minorGroup" data-g="${g}" data-m="">★ Усі важливі</button></div>
      <div class="list">${rows.slice(0, 400).map(x => { const hid = elHidden(C, x.id); return `<div class="li ${hid ? 'hid' : ''}"><button class="eye ${hid ? 'off' : ''}" data-act="toggleHidden" data-id="${x.id}" title="${hid ? 'Показати гравцям' : 'Приховати від гравців'}">${hid ? EYE_OFF : EYE_ON}</button><button class="star ${isMinor(C, x.id) ? 'off' : ''}" data-act="toggleMinor" data-id="${x.id}" title="${isMinor(C, x.id) ? 'Неважливе — зробити важливим' : 'Важливе — зробити неважливим'}">${isMinor(C, x.id) ? '☆' : '★'}</button><button class="grow link" style="text-decoration:none" data-act="loc" data-id="${x.id}">${esc(x.name)}${x.named ? '' : ' <span class="muted">· без назви</span>'}</button></div>`; }).join('')}${rows.length > 400 ? `<p class="hint">…ще ${rows.length - 400}, уточни пошук</p>` : ''}${!rows.length ? '<p class="hint">Нічого.</p>' : ''}</div></details>`; }
  return h || '<p class="hint">На мапі немає елементів.</p>'; }
ACT.minorMode = () => { if (!T.C.map) return toast('Спершу завантаж мапу'); setMode(MV.mode === 'minor' ? 'view' : 'minor'); renderTab(); };
ACT.minorAll = async d => { const C = T.C, ids = placeIds(C), refs = refIds(C);
  if (d.m){ const keep = ids.filter(id => hasLocInfo(C, id) || refs.has(id)); if (!(await confirmDialog(`Позначити неважливими ${plural(ids.length - keep.length, 'місце', 'місця', 'місць')}? Важливими лишаться ${keep.length} — ті, де вже є опис, записи, роздатки чи маршрут. Потім клікай по потрібних, щоб зробити їх важливими.`, 'Позначити'))) return;
    for (const id of ids) setMinor(id, !keep.includes(id)); }
  else for (const id of ids) setMinor(id, false);
  changed(); setMode('minor'); };
ACT.toggleMinor = d => { setMinor(d.id, !isMinor(T.C, d.id)); changed(); };
ACT.minorGroup = d => { const grp = VIS_GROUPS.find(x => x[0] === d.g); if (!grp) return; for (const e of visItems()) if (grp[2](e)) setMinor(e.o.id, !!d.m); changed(); };
ACT.toggleHidden = d => { setElHidden(T.C, d.id, !elHidden(T.C, d.id)); changed(); };
ACT.visGroup = d => { const grp = VIS_GROUPS.find(x => x[0] === d.g); if (!grp) return; for (const e of visItems()) if (grp[2](e)) setElHidden(T.C, e.o.id, !!d.h); changed(); };
ACT.visAll = async d => { const keep = new Set(['land', 'lake', 'river', 'forest', 'mountain', 'terrain', 'marsh']);
  if (d.h && !(await confirmDialog('Сховати від гравців усі штампи, поселення, шляхи, плями, написи й мітки? Природа, суша й вода лишаться видимими.', 'Сховати'))) return;
  for (const e of visItems()){ const nature = e.t === 'shape' && keep.has(e.o.kind); setElHidden(T.C, e.o.id, d.h ? !nature : false); } changed(); };

// ---------- кампанія (майстер) ----------
function tabCamp(){
  const C = T.C, cal = calOf(C), m = C.map;
  return `<h2>Кампанія</h2>
    <label class="field"><span>Назва</span><input type="text" id="cName" value="${esc(C.name)}" data-noi18n></label>
    <div class="field"><span>Кімната для гравців</span><div class="toolrow"><b class="codein" style="font-size:18px">${esc(T.room)}</b><button class="btn solid small" data-act="copyLink">Скопіювати посилання</button></div>
      <p class="hint" style="margin:0">Гравці відкривають посилання або вводять код на сайті — без реєстрації. Пароль майстра їм не потрібен.</p></div>
    <h2>Час</h2>
    <div class="field"><span>«Сьогодні» в грі — до цієї дати відкривається таймлайн</span>${dateInput(C, 'cNow', C.now)}</div>
    <div class="toolrow"><button class="btn solid small" data-act="setNow">Застосувати</button><button class="btn solid small" data-act="setNow" data-from="tl">Взяти дату з таймлайну</button></div>
    <p class="hint">Календар: ${cal.months.length} міс., ${calYearLen(cal)} днів у році${cal.weekdays && cal.weekdays.length ? ', тиждень — ' + cal.weekdays.length + ' дн.' : ''}. <button class="link" data-act="calendar">Налаштувати</button></p>
    <h2>Мапа</h2>
    ${m ? `<p class="hint" style="color:var(--text)">${esc(m.name || 'Без назви')} · ${m.W}×${m.H} · ${m.shapes.length} фігур, ${(m.stamps || []).length} штампів</p>` : '<p class="hint">Мапу ще не завантажено.</p>'}
    ${(() => { const e = m && editorMapNow(C); return e ? `<p class="hint">З редактора: «${esc(e.name || 'Без назви')}»${e.newer ? ' — <b style="color:var(--accent)">у редакторі є новіша версія</b>' : ', без змін'}</p>` : ''; })()}
    <div class="toolrow">${m && editorMapNow(C) ? `<button class="btn ${editorMapNow(C).newer ? 'primary' : 'solid'} small" data-act="mapFromEditor" title="Взяти свіжу версію цієї мапи з редактора">⟳ Оновити з редактора</button>` : ''}<button class="btn ${m ? 'solid' : 'primary'} small" data-act="importMap">${m ? 'Інша мапа…' : 'Завантажити мапу'}</button><button class="btn solid small" data-act="addPin">+ Мітка на мапі</button><button class="btn ${MV.mode === 'minor' ? 'primary' : 'solid'} small" data-act="minorMode" title="Позначити, які місця важливі: неважливі гравці не вибирають і не бачать у списках">★ Важливі місця</button>${m && C.pins.length ? `<button class="btn solid small" data-act="pinsToEditor" title="Мітки трекера стануть значками на мапі в редакторі; усі зв'язки збережуться">Мітки → редактор (${C.pins.length})</button>` : ''}<a class="btn solid small" href="${esc(TRACKER_CONFIG.editorUrl)}" target="_blank" rel="noopener">Відкрити редактор ↗</a></div>
    ${m ? pickHtml(C) : ''}
    <h2>Сесії <button class="btn solid small" data-act="newSession">+ Сесія</button></h2>
    ${(C.sessions || []).length ? '<div class="list">' + C.sessions.slice().sort((a, b) => b.n - a.n).map(s => `<div class="li"><b>№${esc(s.n)}</b><span class="grow">${esc(s.title || '')}</span><span class="sub">${esc(fmtRealDate(s.real))}</span><button class="btn small" data-act="editSession" data-id="${s.id}">✎</button></div>`).join('') + '</div>' : '<p class="hint">Сесій ще немає.</p>'}
    ${aiCampHtml(C)}
    <h2>Резервна копія</h2>
    <p class="hint">Уся кампанія з таємницями й зображеннями — в одному файлі .json.</p>
    <div class="toolrow"><button class="btn solid small" data-act="exportBackup">Зберегти у файл</button><button class="btn solid small" data-act="importBackup">Відновити з файлу</button></div>
    <h2>Сховище</h2>
    <p class="hint">${store.kind === 'firebase' ? 'Firebase: зміни одразу бачать усі в кімнаті.' : '<b>Локальний режим</b>: кампанія лише в цьому браузері. Щоб гравці бачили її зі своїх пристроїв, підключи Firebase (див. SETUP.md у репозиторії).'}</p>`; }
function pickHtml(C){
  const v = C, m = mapAll(C.map), cnt = new Map(), add = (t, o) => { const k = pickKey({t, o}); if (k) cnt.set(k, (cnt.get(k) || 0) + 1); };
  for (const s of m.shapes || []) add('shape', s); for (const s of m.stamps || []) add('stamp', s); for (const t of m.texts || []) add('text', t);
  const keys = [...cnt.keys()].sort((a, b) => collator.compare(pickName(a), pickName(b)));
  return `<details class="pickset" ${T.pickOpen ? 'open' : ''}><summary>Що вибирається кліком на мапі</summary>
    <p class="hint">Лише для тебе. Назване, описане, згадане в журналі чи маршруті вибирається завжди; решту видно у вкладці «Видимість». Гравці кліком вибирають лише назване, описане й поселення.</p>
    <div class="pickgrid">${keys.map(k => `<label class="check"><input type="checkbox" data-pick="${esc(k)}" ${canPick(C, k) ? 'checked' : ''}> <span>${esc(pickName(k))} <small class="muted">${cnt.get(k)}</small></span></label>`).join('')}</div></details>`; }
document.addEventListener('toggle', e => { if (e.target.classList && e.target.classList.contains('pickset')) T.pickOpen = e.target.open; }, true);
document.addEventListener('change', e => { const k = e.target.dataset && e.target.dataset.pick; if (k == null || !isDM()) return;
  T.C.pick = Object.assign({}, T.C.pick); if (e.target.checked === !PICK_OFF(k)) delete T.C.pick[k]; else T.C.pick[k] = e.target.checked;
  if (T.sel && !canPick(T.C, k) && pickKey(elById(T.C, T.sel)) === k && !elNamed(T.C, T.sel)) selectLoc(null); changed(); });
document.addEventListener('change', e => { if (e.target.id === 'cName' && isDM()){ T.C.name = e.target.value.trim() || T.C.name; changed(); } });
ACT.copyLink = async () => { const ok = await copyText(roomLink()); toast(ok ? 'Посилання скопійовано: ' + roomLink() : roomLink(), 4000); };
ACT.setNow = d => { const n = d.from === 'tl' ? T.day : readDateInput(T.C, 'cNow'); if (n == null) return toast('Перевір дату'); T.C.now = n; T.day = n; changed(); toast('«Сьогодні» в грі: ' + fmtDay(T.C, n)); };
