"use strict";
// Елементи поверх мапи (HUD) і їхні вікна:
//  • ліворуч — таймлайн (app.js) і персонажі; клік по персонажу — його аркуш (T.view {t:'char', id}): нотатки, швидкі нотатки, статус;
//  • згори — газета, що виїжджає (C.news); знизу — «Журнал»; праворуч — «Статус» (C.status, вікно {t:'status'});
//  • Знання (C.lore) — вкладка журналу; редактор тут.
// Гравець при вході вибирає персонажа (T.charId, зберігається в сесії); його нотатки підписані цим персонажем (поле char).
// Кому відкрито знання (lore.to) — фільтр на боці гравця, не захист: персонажа вибирають без пароля.

// ---------- персонажі ----------
const myChar = () => !isDM() && T.charId ? charOf(V(), T.charId) : null;
function authorName(){ if (isDM()) return 'Майстер'; const c = myChar(); return c ? c.name : (T.name || 'Гравець'); }
function charFace(c, cls){ const col = esc(c.color || '#8a6a3a');
  return c.img ? `<img class="face ${cls || ''}" src="${esc(srcUrl(c.img))}" alt="" style="border-color:${col}" loading="lazy">`
    : `<span class="face ${cls || ''}" style="border-color:${col};background:${col}26">${esc((c.name || '?').trim().charAt(0).toUpperCase())}</span>`; }
function renderHud(){ $('#app').classList.toggle('player', !dmView()); renderChars(); renderNews(); updateRole(); renderAgBtn(); urHud(); }
// кнопка «Агенти» (лише майстру): червона цифра — нагадування, що чекають рішення
function renderAgBtn(){ const b = $('#agBtn'); if (!b) return; const n = dmView() ? agAlarm(T.C) : 0; b.innerHTML = 'Агенти' + (n ? `<b class="tbadge">${n}</b>` : ''); b.title = n ? `Агенти: ${plural(n, 'нагадування', 'нагадування', 'нагадувань')}` : 'Агенти: плани фракцій і осіб (лише майстру)'; }
// Короткий опис персонажа: якщо гравець його змінив — нотатка notes/d_<id> {desc: true}, інакше c.text від майстра.
const descKey = id => 'd_' + id;
function charDesc(c){ const o = (T.notes || {})[descKey(c.id)]; return (o && o.desc ? o.text || '' : c.text || '').trim(); }
const canEditDesc = id => dmView() || (!isDM() && T.charId === id);
function renderChars(){
  const v = V(), dmv = dmView(), cs = v.chars || [];
  $('#chars').innerHTML = '<div class="chars-in">' + cs.map(c => { const d = charDesc(c);
    return `<button class="charbtn ${c.id === T.charId && !isDM() ? 'me' : ''} ${c.hidden && dmv ? 'hid' : ''}" data-act="charSheet" data-id="${esc(c.id)}" title="${esc(c.name + (c.player ? ' · ' + c.player : '') + (d ? '\n' + d : ''))}">${charFace(c, 'sq')}<span class="cb-t"><b>${esc(c.name)}</b>${c.player ? `<small>${esc(c.player)}</small>` : ''}${d ? `<span class="cb-d">${esc(d)}</span>` : ''}</span></button>`; }).join('')
    + (dmv ? '<button class="charbtn add" data-act="editChar" title="Новий персонаж"><span class="face sq">+</span></button>' : '') + '</div>'; }
ACT.editDesc = d => {
  const v = V(), c = charOf(v, d.id); if (!c || !canEditDesc(c.id)) return; const o = (T.notes || {})[descKey(c.id)], has = o && o.desc;
  openDialog({title: 'Короткий опис · ' + c.name, body: `<label class="field"><span>Видно всім у списку персонажів і на аркуші</span><textarea id="dsT" rows="4" maxlength="600" placeholder="Раса, клас, хто такий — кілька слів">${esc(charDesc(c))}</textarea></label>
      ${dmView() && has ? '<p class="hint">Цей опис змінив гравець. Твоя правка замінить його версію.</p>' : ''}`,
    buttons: [{label: 'Скасувати'}, {label: 'Зберегти', primary: true, onClick: async dlg => { const text = val(dlg, '#dsT').trim();
      if (dmView() && !has){ const cc = T.C.chars.find(x => x.id === c.id); if (cc){ cc.text = text; if (!text) delete cc.text; changed(); } return; }
      const p = roomPath(T.room, 'notes/' + descKey(c.id));
      try { await store.set(p, {uid: has ? o.uid : store.uid, desc: true, char: c.id, text: text || ' ', updated: Date.now()}); }
      catch (e){ toast(has ? 'Опис уже змінено з іншого пристрою — попроси майстра' : 'Не вдалося зберегти: ' + (e.message || e)); return false; } }}]}); };
function updateRole(){ const b = $('#roleBadge'); b.textContent = isDM() ? 'майстер' : authorName(); b.classList.toggle('dm', isDM());
  b.title = isDM() ? '' : 'Змінити персонажа'; if (isDM()) b.removeAttribute('data-act'); else b.dataset.act = 'pickChar'; }
ACT.charSheet = d => { if (T.view && T.view.t === 'char' && T.view.id === d.id){ closeViewAnimated(); return; } openView({t: 'char', id: d.id}); };
ACT.pickChar = () => { if (!isDM()) pickChar(false); };
ACT.playAs = d => setChar(d.id);

// Вибір персонажа гравцем (при вході, якщо ще не вибрано, і кліком по своєму імені вгорі).
function pickChar(first){
  const cs = V().chars || [];
  openDialog({title: first ? 'Хто ти в цій кампанії?' : 'Твій персонаж', noFocus: !!cs.length,
    body: `${cs.length ? `<p class="hint">Вибери свого персонажа — твої нотатки будуть підписані його ім'ям.</p><div class="charpick">${cs.map(c => `<button type="button" class="charpick-i ${c.id === T.charId ? 'on' : ''}" data-c="${esc(c.id)}">${charFace(c, 'lg')}<b>${esc(c.name)}</b>${c.player ? `<small>${esc(c.player)}</small>` : ''}</button>`).join('')}</div>` : '<p class="hint">Майстер ще не додав персонажів.</p>'}
      <label class="field"><span>${cs.length ? 'Або без персонажа — підписуватися як' : 'Як тебе підписувати в нотатках'}</span><input type="text" id="pcName" maxlength="40" value="${esc(T.charId ? '' : (T.name || lsGet('name') || ''))}" placeholder="Ім'я"></label>`,
    buttons: [{label: cs.length ? 'Без персонажа' : 'Готово', primary: !cs.length, onClick: dlg => { const n = val(dlg, '#pcName').trim(); if (!n){ toast('Вибери персонажа або впиши ім\'я'); return false; } setChar(null, n); }}],
    onMount(dlg){ dlg.el.addEventListener('click', e => { const b = e.target.closest('[data-c]'); if (!b) return; setChar(b.dataset.c); dlg.close(); }); } }); }
function setChar(id, name){
  const c = id ? charOf(V(), id) : null; T.charId = c ? c.id : null;
  if (c) T.name = c.name; else if (name){ T.name = name; lsSet('name', name); }
  saveSession(); writeMember(); refresh();
  if (T.helpAfterPick){ T.helpAfterPick = false; helpFirstTime(); } }
function writeMember(){ if (!T.room) return; store.set(roomPath(T.room, 'members/' + store.uid), Object.assign({name: authorName(), role: T.role, seen: Date.now()}, T.charId ? {char: T.charId} : {})).catch(() => {}); }

// ---------- аркуш персонажа ----------
const quickKey = id => 'q_' + id;
// «Особисте»: список персонажів містить цього, але це не весь загін (видимі персонажі).
const partySize = v => (v.chars || []).filter(c => !c.hidden).length;
const personal = (v, list, id) => Array.isArray(list) && list.includes(id) && list.length < partySize(v);
function quickText(id){ return T.quick[id] ?? ((T.mine || {})[quickKey(id)] || {}).text ?? ''; }
function charSheetHtml(id){
  const v = V(), c = charOf(v, id); if (!c) return null; const dmv = dmView(), me = !isDM() && T.charId === id, full = dmv || me;   // чуже особисте гравцям не показуємо
  const ns = allNotes().filter(n => n.char === id && (!n.about || n.about === id)).sort((a, b) => (b.created || 0) - (a.created || 0));
  const mineAbout = me ? [] : allNotes().filter(n => n.about === id && n.uid === store.uid).sort((a, b) => (b.created || 0) - (a.created || 0));
  const st = (v.status || []).filter(s => personal(v, s.who, id)), lore = loreFor(v).filter(l => personal(v, l.to, id));
  const es = (v.entries || []).filter(en => personal(v, en.chars, id)).sort(byDay), ds = (v.docs || []).filter(d => personal(v, d.chars, id)).sort(byDay);
  let ch = '';
  if (me) ch += chapter('quick', 'Швидкі нотатки', `<textarea id="quickT" class="quick" rows="8" placeholder="Що завгодно: імена, підозри, борги, список покупок…">${esc(quickText(id))}</textarea><p class="muted qs" id="quickS">Зберігається само. Бачиш лише ти, на цьому пристрої.</p>`);
  if (full) ch += chapter('notes', 'Нотатки', ns.map(n => noteHtml(v, n, {noAuthor: true})).join('') || `<p class="muted">${me ? 'Ще немає. Нотатку можна прив\'язати до місця чи дати — або ні.' : 'Цей персонаж ще нічого не записав.'}</p>`,
    {tools: me || dmv ? ` <button class="btn solid small" data-act="newNote" data-free="1" ${dmv ? `data-char="${esc(id)}" title="Нотатка від імені ${esc(c.name)}"` : ''}>+ Нотатка</button>` : ''});
  const ls = allLetters().filter(n => n.char === id);
  if (full && (me || dmv || ls.length)) ch += chapter('letters', 'Листи', ls.map(n => letterHtml(v, n)).join('') || '<p class="muted">Листи, які пише персонаж: кому, коли написано, коли надіслано.</p>',
    {tools: me || dmv ? ` <button class="btn solid small" data-act="newLetter" ${dmv ? `data-char="${esc(id)}" title="Лист від імені ${esc(c.name)}"` : ''}>+ Лист</button>` : ''});
  if (!me) ch += chapter('about', 'Мої нотатки про ' + c.name, mineAbout.map(n => noteHtml(v, n, {noAbout: true})).join('') || '<p class="muted">Бачиш лише ти: що думаєш про цього персонажа, що він казав, у чому підозрюєш.</p>',
    {tools: ` <button class="btn solid small" data-act="newNote" data-about="${esc(id)}">+ Нотатка</button>`});
  if (full && es.length) ch += chapter('log', 'Журнал', es.map(en => entryHtml(v, en, {later: true})).join(''), {sub: 'лише з ' + (me ? 'тобою' : 'цим персонажем') + ', не з усім загоном'});
  if (full && st.length) ch += chapter('status', 'Статус', st.map(s => statusItemHtml(v, s)).join(''));
  const tk = allTasks(v).filter(t => personal(v, t.for, id));
  if (full && tk.length) ch += chapter('tasks', 'Завдання', tk.map(t => taskHtml(v, t, {noToc: true})).join(''), {sub: 'лише ' + (me ? 'твої' : 'цього персонажа') + ', не всього загону'});
  if (full && ds.length) ch += chapter('docs', 'Роздатки', docGrid(v, ds));
  if (full && lore.length) ch += chapter('lore', 'Знання', `<div class="chips">${lore.map(l => `<button class="chip" data-act="loreOpen" data-id="${esc(l.id)}" data-ud="l:${esc(l.id)}">📜 ${esc(l.title || 'Без назви')}</button>`).join('')}</div>`);
  if (dmv && c.secret) ch += chapter('secret', 'Таємне', `<div class="secret md">${md(c.secret)}</div>`);
  return `<div class="vhead"><div class="vtitle"><small class="vkind">Персонаж</small><h3>${esc(c.name)}</h3></div>
    ${dmv ? `<button class="btn solid small" data-act="editChar" data-id="${esc(id)}">✎ Персонаж</button>` : ''}${!isDM() && !me ? `<button class="btn solid small" data-act="playAs" data-id="${esc(id)}" title="Підписувати мої нотатки цим персонажем">🎭 Це мій персонаж</button>` : ''}
    <button class="x" data-act="closeViewer" aria-label="Закрити">×</button></div>
  <div class="vbody book"><nav class="toc" aria-label="Зміст"></nav><article class="page">
    <header class="page-title"><div class="vkind">${esc(c.player ? 'гравець: ' + c.player : 'персонаж')}${c.hidden && dmv ? ' · <span class="sec">приховано від гравців</span>' : ''}${me ? ' · <b>це ти</b>' : ''}</div>
      ${c.img ? `<img class="portrait" src="${esc(srcUrl(c.img))}" alt="${esc(c.name)}" data-act="imgOpen" data-src="${esc(c.img)}" data-title="${esc(c.name)}" title="Клік — збільшити" style="border-color:${esc(c.color || '#8a6a3a')}">` : ''}
      <h1>${esc(c.name)}</h1>${charDesc(c).trim() ? `<div class="lead md">${md(charDesc(c))}</div>` : ''}${canEditDesc(id) ? `<button class="btn solid small" data-act="editDesc" data-id="${esc(id)}">✎ Короткий опис</button>` : ''}<div class="orn">❦</div></header>
    ${ch}</article></div>`; }
// ---------- листи персонажа: нотатка {letter: true, to, day /* написано */, sent /* надіслано */, text, share} ----------
// Лист бачить лише його персонаж (з будь-якого пристрою) і майстер; старе share:'party' для листів не діє.
const seeLetter = n => isDM() || (n.char ? n.char === T.charId : n.uid === store.uid);
function allLetters(){ const out = [];
  for (const [src, priv] of [[T.notes, false], [T.mine, true]]) for (const id in src || {}){ const n = src[id]; if (n && n.letter && seeLetter(n)) out.push(Object.assign({id, private: priv}, n)); }
  return out.sort((a, b) => ((a.day ?? 1e12) - (b.day ?? 1e12)) || (a.created || 0) - (b.created || 0)); }
function letterHtml(v, n){ const mine = myNote(n), canDel = mine || isDM(), t = n.text || '', long = t.length > 450 || t.split(String.fromCharCode(10)).length > 7, open = !!(T.openLetters || {})[n.id];
  const dates = [sessionOf(v, n.session) ? 'сесія ' + sessionOf(v, n.session).n : '', n.day != null ? 'написано ' + fmtDay(v, n.day, true) : '', n.sent != null ? 'надіслано ' + fmtDay(v, n.sent, true) : 'не надіслано'].filter(Boolean).join(' · ');
  return `<article class="letter ${n.private ? 'private' : ''} ${long && !open ? 'closed' : ''}" data-u="n:${esc(n.id)}"><div class="emeta"><b>✉ ${n.to ? 'Кому: ' + esc(n.to) : 'Без адресата'}</b> · <span>${esc(dates)}</span>${n.private ? ' · <span class="badge">лише для мене</span>' : ''}
    <span class="etools">${mine ? `<button class="btn small" data-act="editLetter" data-id="${esc(n.id)}" data-priv="${n.private ? 1 : ''}" title="Змінити">✎</button>` : ''}${canDel ? `<button class="btn small" data-act="delNote" data-id="${esc(n.id)}" data-priv="${n.private ? 1 : ''}" title="Видалити">🗑</button>` : ''}</span></div>
    <div class="md ltext">${md(n.text || '')}</div>${long ? `<button class="link ltog" data-act="letterToggle" data-id="${esc(n.id)}">${open ? 'Згорнути ▴' : 'Розгорнути ▾'}</button>` : ''}</article>`; }
// Довгий лист показується згорнутим (кілька рядків); стан — T.openLetters, тож переживає перемальовування.
ACT.letterToggle = (d, el) => { T.openLetters = T.openLetters || {}; const open = T.openLetters[d.id] = !T.openLetters[d.id]; const a = el.closest('.letter'); a.classList.toggle('closed', !open); el.textContent = open ? 'Згорнути ▴' : 'Розгорнути ▾'; };
ACT.newLetter = d => editLetter(null, false, d && d.char);
ACT.editLetter = d => { const n = (d.priv ? T.mine : T.notes)[d.id]; if (n && !myNote(n)) return toast('Це лист іншого персонажа'); editLetter(d.id, !!d.priv); };
function editLetter(id, priv, forChar){
  const v = V(), old = id && (priv ? T.mine : T.notes)[id]; if (id && !old) return;
  const n = old ? Object.assign({}, old) : {to: '', text: '', day: T.day, sent: null, char: forChar || null, session: (typeof lastSessionId === 'function' && isDM()) ? lastSessionId() : null};
  openDialog({title: old ? 'Лист' : 'Новий лист', wide: true,
    body: `${asCharField(n.char, 'лист')}<label class="field"><span>Кому</span><input type="text" id="lTo" value="${esc(n.to || '')}" placeholder="Напр.: Барон Вальд, замок Гнилий Брід"></label>
      <label class="field"><span>Текст листа</span><textarea id="lX" rows="9" placeholder="Шановний…">${esc(n.text || '')}</textarea></label>
      <div class="row"><div class="field"><label class="check" style="margin:0 0 4px"><input type="checkbox" id="lDo" ${n.day != null ? 'checked' : ''}> Коли написано (дата в грі)</label><div id="lDayBox">${dateInput(v, 'lD', n.day ?? T.day)}</div></div>
        <label class="field"><span>Сесія — під нею лист стоїть у хроніці журналу</span><select id="lSes"><option value="">— за датою написання —</option>${(v.sessions || []).slice().sort((a, b) => (+b.n || 0) - (+a.n || 0)).map(s => `<option value="${esc(s.id)}" ${s.id === n.session ? 'selected' : ''}>№${esc(s.n)}${s.title ? ' · ' + esc(s.title) : ''}</option>`).join('')}</select></label>
        <div class="field"><label class="check" style="margin:0 0 4px"><input type="checkbox" id="lSo" ${n.sent != null ? 'checked' : ''}> Надіслано</label><div id="lSentBox">${dateInput(v, 'lS', n.sent ?? n.day ?? T.day)}</div></div></div>
      ${shareRadios(old && priv ? 'me' : 'dm', true)}`,
    buttons: [{label: 'Скасувати'}, {label: 'Зберегти', primary: true, onClick: async dlg => {
      const text = val(dlg, '#lX').trim(); if (!text){ toast('Лист порожній'); return false; }
      const ch = isDM() ? val(dlg, '#asChar') || null : old ? old.char : T.charId, c = ch && charOf(v, ch), share = ($('input[name=nShare]:checked', dlg.el) || {}).value || 'dm';
      const rec = {uid: store.uid, letter: true, author: c ? c.name : isDM() ? 'Майстер' : old ? old.author : authorName(), char: ch || null, to: val(dlg, '#lTo').trim(), text,
        day: checked(dlg, '#lDo') ? readDateInput(v, 'lD', dlg.el) : null, sent: checked(dlg, '#lSo') ? readDateInput(v, 'lS', dlg.el) : null, session: val(dlg, '#lSes') || null, created: (old && old.created) || Date.now(), updated: Date.now()};
      for (const k of ['char', 'day', 'sent', 'session']) if (rec[k] == null) delete rec[k]; if (!rec.to) delete rec.to;
      try { await saveShared(id || newId('l'), old ? priv : null, share, rec); } catch (e){ toast('Не вдалося зберегти: ' + e.message); return false; } }}],
    onMount(dlg){ const s = () => { $('#lDayBox', dlg.el).hidden = !checked(dlg, '#lDo'); $('#lSentBox', dlg.el).hidden = !checked(dlg, '#lSo'); };
      $('#lDo', dlg.el).addEventListener('change', s); $('#lSo', dlg.el).addEventListener('change', s); s(); } }); }
let quickTimer = null;
function mountCharSheet(el){ const t = $('#quickT', el); if (!t) return; const id = T.view.id;
  t.addEventListener('input', () => { T.quick[id] = t.value; $('#quickS', el).textContent = 'Зберігаю…'; clearTimeout(quickTimer); quickTimer = setTimeout(() => saveQuick(id), 700); });
  t.addEventListener('blur', () => { if (quickTimer){ clearTimeout(quickTimer); saveQuick(id); } }); }
async function saveQuick(id){ quickTimer = null; const text = (T.quick[id] ?? '').trim(), p = roomPath(T.room, `mine/${store.uid}/${quickKey(id)}`);
  try { if (text) await store.set(p, {uid: store.uid, quick: true, char: id, text: T.quick[id], updated: Date.now()}); else await store.remove(p);
    const s = $('#quickS'); if (s) s.textContent = 'Збережено. Бачиш лише ти, на цьому пристрої.'; }
  catch (e){ toast('Не вдалося зберегти: ' + (e.message || e)); } }

// ---------- зображення на весь екран (портрет, газета, статус) ----------
ACT.imgOpen = d => openImage(d.src, d.title);
function openImage(src, title){
  if (T.news.open){ T.news.open = false; renderNews(); }
  const back = T.view && T.view.t !== 'doc' && T.view.t !== 'img' ? T.view : T.view && T.view.back; T.view = {t: 'img', back};
  const el = $('#viewer'); el.className = 'viewer doc'; el.dataset.view = '';
  el.innerHTML = `<div class="vhead"><h3>${esc(title || '')}</h3><button class="x" data-act="closeViewer" aria-label="Закрити">×</button></div><div class="vbody img"><div class="vimgwrap"><img src="${esc(srcUrl(src))}" alt="${esc(title || '')}" id="vImg" title="Клік — збільшити"></div></div>`;
  el.hidden = false; const b = $('.vbody', el); $('#vImg', el).addEventListener('click', () => b.classList.toggle('zoom')); }
// Поле «файл з assets/» з прев'ю зображення в діалозі.
function bindPreview(dlg, inSel, prevSel){ mountAssets(dlg.el); const i = $(inSel, dlg.el), p = $(prevSel, dlg.el); if (!i || !p) return;
  const up = () => { const s = i.value.trim(); p.hidden = !s || !(IMG_RE.test(s) || /^https?:/i.test(s)); if (!p.hidden) p.src = srcUrl(s); };
  i.addEventListener('change', up); i.addEventListener('input', up); }
const cleanSrc = s => String(s || '').trim().replace(/^\/+/, '');
function whoChecks(C, sel, attr){ return C.chars.length ? `<div class="checks">${C.chars.map(c => `<label class="check"><input type="checkbox" value="${esc(c.id)}" ${(sel || []).includes(c.id) ? 'checked' : ''} ${attr}><span class="swatch" style="background:${esc(c.color)}"></span>${esc(c.name)}</label>`).join('')}</div>` : '<p class="hint" style="margin:0">Персонажів ще немає.</p>'; }

// ---------- газета ----------
function newsList(v){ return (v.news || []).slice().sort((a, b) => (b.day ?? -1e9) - (a.day ?? -1e9)); }
const NEWS_X = '<button class="x" data-act="newsToggle" title="Закрити новини" aria-label="Закрити новини">×</button>';
function renderNews(){
  const v = V(), ns = newsList(v), dmv = dmView(), el = $('#news'); el.hidden = !ns.length && !dmv; if (el.hidden) return;
  const n = ns.find(x => x.id === T.news.at) || ns[0]; T.news.at = n ? n.id : null; const i = n ? ns.indexOf(n) : -1;
  if (T.news.open && n) urSeen(['w:' + n.id]);
  const newAt = arr => arr.some(x => isNew('w:' + x.id)) ? 'udot' : '';   // непрочитані випуски старіші / новіші за відкритий
  el.classList.toggle('open', !!T.news.open);
  el.innerHTML = `<div class="news-body">${n ? `<div class="news-head"><button class="btn small ${newAt(ns.slice(i + 1))}" data-act="newsStep" data-k="1" ${i >= ns.length - 1 ? 'disabled' : ''} title="Попередній випуск">◀</button>
      <div class="news-t"><b>${esc(n.title || 'Газета')}</b><small>${n.day != null ? esc(fmtDay(v, n.day)) : ''}${n.hidden && dmv ? ' · <span class="sec">гравці ще не бачать</span>' : ''}</small></div>
      <button class="btn small ${newAt(ns.slice(0, i))}" data-act="newsStep" data-k="-1" ${i <= 0 ? 'disabled' : ''} title="Новіший випуск">▶</button>${dmv ? `<button class="btn small" data-act="editNews" data-id="${esc(n.id)}" title="Змінити випуск">✎</button>` : ''}${NEWS_X}</div>
    ${n.src ? `<img class="news-img" src="${esc(srcUrl(n.src))}" alt="${esc(n.title || '')}">` : ''}
    ${n.text ? `<div class="md">${md(n.text)}</div>` : ''}` : `<div class="news-head"><div class="news-t"><b>Новини</b></div>${NEWS_X}</div><p class="muted">Новин ще немає. Майстер: «+ Випуск».</p>`}
    <div class="news-foot">${ns.length > 1 ? `<span class="muted">випуск ${ns.length - i} з ${ns.length}</span>` : ''}<span class="spacer"></span>${dmv ? '<button class="btn solid small" data-act="newNews">+ Випуск</button>' : ''}</div></div>
    <button class="news-tab ${urCount(['news']) ? 'fresh' : ''}" data-act="newsToggle" aria-expanded="${!!T.news.open}" title="${T.news.open ? 'Сховати новини' : 'Новини'}">📰 <span>Новини</span> ${T.news.open ? '▴' : '▾'}</button>`; }
ACT.newsToggle = (d = {}) => { T.news.open = !T.news.open; if (T.news.open){ const x = newsList(V()).find(n => isNew('w:' + n.id)); if (x && !d.keep) T.news.at = x.id; } renderNews(); urWatch(); };
ACT.newsStep = d => { const ns = newsList(V()), j = ns.findIndex(x => x.id === T.news.at) + (+d.k); if (ns[j]){ T.news.at = ns[j].id; renderNews(); } };
ACT.newsOpen = d => { T.news.at = d.id; if (!T.news.open) ACT.newsToggle({keep: true}); else renderNews(); };
ACT.newNews = () => editNews(null);
ACT.editNews = d => editNews(d.id);
function editNews(id){
  const C = T.C, old = id && C.news.find(x => x.id === id); if (id && !old) return;
  const n = old ? clone(old) : {id: newId('w'), title: (newsList(C)[0] || {}).title || '', day: T.day, src: '', text: '', hidden: false};
  const names = [...new Set(C.news.map(x => x.title).filter(Boolean))];
  openDialog({title: old ? 'Випуск газети' : 'Новий випуск газети', wide: true,
    body: `<div class="row"><label class="field"><span>Назва газети</span><input type="text" id="nwT" list="nwTl" value="${esc(n.title)}" placeholder="Напр.: Крайтренський вісник"><datalist id="nwTl">${names.map(x => `<option value="${esc(x)}">`).join('')}</datalist></label>
        <div class="field"><span>Дата випуску в грі</span>${dateInput(C, 'nwD', n.day ?? T.day)}</div></div>
      <label class="field"><span>Зображення газети — файл з assets/</span>${assetInput('nwImg', n.src, 'assets/вісник-66-01.jpg', 'img')}</label><img class="imgprev" id="nwPrev" alt="" ${n.src ? `src="${esc(srcUrl(n.src))}"` : 'hidden'}>
      <label class="field"><span>Текст (необов'язково): головні новини, транскрипція</span><textarea id="nwX" rows="5">${esc(n.text || '')}</textarea></label>
      <label class="check"><input type="checkbox" id="nwV" ${n.hidden ? '' : 'checked'}> Вийшла — показати гравцям</label>
      <p class="hint">Випуск з'являється в газеті згори мапи і в хроніці журналу на свою дату.</p>`,
    buttons: [old && {label: 'Видалити', danger: true, left: true, onClick: async () => { if (!(await confirmDialog('Видалити цей випуск газети?', 'Видалити', true))) return false; C.news = C.news.filter(x => x.id !== id); changed(); }},
      {label: 'Скасувати'}, {label: 'Зберегти', primary: true, onClick: dlg => {
        const day = readDateInput(C, 'nwD', dlg.el); if (day == null){ toast('Перевір дату'); return false; }
        Object.assign(n, {title: val(dlg, '#nwT').trim(), day, src: cleanSrc(val(dlg, '#nwImg')), text: val(dlg, '#nwX').trim(), hidden: !checked(dlg, '#nwV')});
        if (!n.title){ toast('Як називається газета?'); return false; } if (!n.src && !n.text){ toast('Додай зображення або текст'); return false; }
        tidy(n); if (!n.src) delete n.src; if (!n.hidden) delete n.hidden;
        if (old){ for (const k of Object.keys(old)) delete old[k]; Object.assign(old, n); } else C.news.push(n); T.news.at = n.id; changed(); }}],
    onMount(dlg){ bindPreview(dlg, '#nwImg', '#nwPrev'); } }); }

// ---------- статус загону ----------
const STATUS_KINDS = {
  relation: {name: 'Стосунки', one: 'Стосунки', hint: 'Як до загону чи окремих персонажів ставляться фракції й люди з них', ph: 'Напр.: Гільдія Мідного Ключа'},
  problem: {name: 'Перешкоди', one: 'Перешкода', hint: 'Що стоїть на заваді загону', ph: 'Напр.: Борг перед лихварем Ортом'},
  region: {name: 'Регіони', one: 'Регіон', hint: 'Що діється в краях: «У розшуку», «Бандитизм на дорогах»…', ph: 'Напр.: У розшуку'},
  perk: {name: 'Переваги', one: 'Перевага', hint: 'Непрямі ресурси загону: маєтки, зв\'язки, привілеї', ph: 'Напр.: Маєток «Блакитний Мак»'},
};
const REL_LEVELS = {'-3': 'Смертельні вороги', '-2': 'Ворожі', '-1': 'Насторожені', '0': 'Нейтральні', '1': 'Прихильні', '2': 'Дружні', '3': 'Союзники'};
const clampLv = n => Math.max(-3, Math.min(3, Math.round(+n || 0)));
const relLevel = s => clampLv(s.level);
// Окреме ставлення до персонажів; гравець бачить лише своє (інше вже прибрано в playerView).
const relChars = (v, s) => Object.keys(s.levels || {}).filter(id => charOf(v, id)).map(id => ({c: charOf(v, id), l: clampLv(s.levels[id])}));
function relBadges(v, s){ const per = relChars(v, s);
  if (!per.length) return relBadge(relLevel(s));
  return `<div class="rels"><span class="rl" title="Ставлення до всього загону"><small>загін</small>${relBadge(relLevel(s))}</span>${per.map(x => `<span class="rl" title="Ставлення особисто до персонажа"><small>${esc(x.c.name)}</small>${relBadge(x.l)}</span>`).join('')}</div>`; }
function relBadge(n){ const l = clampLv(n), cls = l < 0 ? 'neg' : l > 0 ? 'pos' : 'neu';
  return `<span class="rel ${cls}"><span class="pips">${[-3, -2, -1, 0, 1, 2, 3].map(i => `<i class="${(l < 0 && i >= l && i < 0) || (l > 0 && i <= l && i > 0) || (i === 0 && l === 0) ? 'on' : ''} ${i === 0 ? 'mid' : ''}"></i>`).join('')}</span>${esc(REL_LEVELS[l])}</span>`; }
const isFaction = s => s.kind === 'relation' && s.rtype !== 'person';
const facOf = (v, s) => s.kind === 'relation' && s.rtype === 'person' && s.faction ? (v.status || []).find(x => x.id === s.faction && isFaction(x)) : null;
function statusItemHtml(v, s, o){ o = o || {}; const dmv = dmView(), who = (s.who || []).map(id => charChip(v, id)).join(''), fac = facOf(v, s), rel = s.kind === 'relation', person = rel && s.rtype === 'person';
  const nm = o.members ? o.members.length : 0, open = !!(T.stOpen || {})[s.id];
  const tog = nm ? `<button class="btn small st-tog" data-act="facToggle" data-id="${esc(s.id)}" data-ud="${o.members.map(x => 's:' + esc(x.id)).join(' ')}" aria-expanded="${open}" title="${open ? 'Згорнути' : 'Показати людей фракції'}">${open ? '▾' : '▸'} ${plural(nm, 'персонаж', 'персонажі', 'персонажів')}</button>` : '';
  const chips = `${who || (rel ? '' : '<span class="chip static">увесь загін</span>')}${s.loc && elById(v, s.loc) ? locChip(v, s.loc) : ''}${s.hidden && dmv ? '<span class="chip static sec">приховано від гравців</span>' : ''}`;
  return `<article class="st-item ${o.member ? 'member' : ''} ${person ? 'person' : ''} ${s.hidden && dmv ? 'is-hidden' : ''}" data-u="s:${esc(s.id)}">${s.img ? `<img class="st-img" src="${esc(srcUrl(s.img))}" alt="" data-act="imgOpen" data-src="${esc(s.img)}" data-title="${esc(s.title || '')}" title="Клік — збільшити">` : ''}
    <div class="st-main"><div class="st-top"><h5 ${o.member ? '' : `class="toc-sub" data-title="${esc(s.title || 'Без назви')}"`}>${s.kind === 'relation' && !o.member ? `<small class="st-type">${s.rtype === 'person' ? 'персонаж' + (fac && !o.member ? ' · ' + esc(fac.title) : '') : 'фракція'}</small>` : ''}${esc(s.title || 'Без назви')}</h5>${rel ? relBadges(v, s) : ''}${tog}${dmv && !o.past ? `<button class="btn small" data-act="editStatus" data-id="${esc(s.id)}" title="Змінити">✎</button>` : ''}</div>
      ${chips ? `<div class="chips">${chips}</div>` : ''}
      ${s.text ? `<div class="md">${md(s.text)}</div>` : ''}${dmv && s.secret ? `<div class="secret md">${md(s.secret)}</div>` : ''}${o.past ? '' : stWhenHtml(v, s.id)}</div></article>`; }
function statusHtml(){
  const V0 = V(), past = T.stAt != null, v = past ? Object.assign({}, V0, {status: statusAt(V0, T.stAt)}) : V0, dmv = dmView() && !past, all = v.status || []; let ch = '';   // T.stAt — «стан на дату»
  for (const k in STATUS_KINDS){ const K = STATUS_KINDS[k], arr = all.filter(s => (STATUS_KINDS[s.kind] ? s.kind : 'problem') === k);
    if (k === 'relation') arr.sort((a, b) => relLevel(b) - relLevel(a)); if (!arr.length && !dmv) continue;
    let inner;
    if (k === 'relation'){   // фракція, під нею — її люди (зі своїм ставленням); далі люди без фракції
      const facs = arr.filter(isFaction), loose = arr.filter(s => !isFaction(s) && !facOf(v, s));
      inner = facs.map(f => { const ms = arr.filter(s => facOf(v, s) === f); return statusItemHtml(v, f, {members: ms, past}) + ((T.stOpen || {})[f.id] ? `<div class="st-members">${ms.map(s => statusItemHtml(v, s, {member: true, past})).join('')}</div>` : ''); }).join('') + loose.map(s => statusItemHtml(v, s, {past})).join('');
    } else inner = arr.map(s => statusItemHtml(v, s, {past})).join('');
    ch += chapter('st-' + k, K.name, inner || `<p class="muted">${esc(K.hint)}.</p>`, {tools: dmv ? ` <button class="btn solid small" data-act="newStatus" data-kind="${k}">+ ${esc(K.one)}</button>` : ''}); }
  if (!ch) ch = `<p class="muted" style="text-align:center">${past ? 'Тоді у статусі ще нічого не було.' : 'Майстер ще нічого не записав.'}</p>`;
  if (!past) ch += stlChapter(v);
  return `<div class="vhead"><div class="vtitle"><small class="vkind">${esc(v.name || '')}</small><h3>Статус загону</h3></div>${(V0.statusLog || []).length ? stDaySelect(V0) : ''}<button class="x" data-act="closeViewer" aria-label="Закрити">×</button></div>
    <div class="vbody book"><nav class="toc" aria-label="Зміст"></nav><article class="page"><header class="page-title"><div class="vkind">${esc(v.name || '')}</div><h1>Статус загону</h1>${past ? `<p class="lead">яким він був ${esc(fmtDay(v, T.stAt))}</p><button class="btn solid small" data-act="stAtNow">Повернутися до теперішнього</button>` : ''}<div class="orn">❦</div></header>${ch}</article></div>`; }
ACT.facToggle = d => { T.stOpen = T.stOpen || {}; T.stOpen[d.id] = !T.stOpen[d.id]; renderView(); };
ACT.statusWin = () => { if (T.view && T.view.t === 'status'){ closeViewAnimated(); return; } openView({t: 'status'}); };
ACT.newStatus = d => editStatus(null, d.kind);
ACT.editStatus = d => editStatus(d.id);
function editStatus(id, kind){
  const C = T.C, old = id && C.status.find(s => s.id === id); if (id && !old) return;
  const s = old ? clone(old) : {id: newId('z'), kind: STATUS_KINDS[kind] ? kind : 'problem', title: '', text: '', img: '', level: 0, who: [], hidden: false};
  openDialog({title: old ? s.title || 'Статус' : 'Статус: новий запис', wide: true,
    body: `<div class="toolrow kinds">${Object.keys(STATUS_KINDS).map(k => `<label class="check" style="margin:0"><input type="radio" name="stK" value="${k}" ${k === s.kind ? 'checked' : ''}> ${esc(STATUS_KINDS[k].one)}</label>`).join('')}</div>
      <div class="toolrow" id="stRB"><label class="check" style="margin:0"><input type="radio" name="stR" value="faction" ${s.rtype !== 'person' ? 'checked' : ''}> Фракція</label><label class="check" style="margin:0"><input type="radio" name="stR" value="person" ${s.rtype === 'person' ? 'checked' : ''}> Персонаж світу</label>
        <label class="field" id="stFB" style="margin:0;flex:1 1 200px"><select id="stF"><option value="">— без фракції —</option>${C.status.filter(x => isFaction(x) && x.id !== s.id).map(f => `<option value="${esc(f.id)}" ${f.id === s.faction ? 'selected' : ''}>з фракції: ${esc(f.title)}</option>`).join('')}</select></label></div>
      <div class="row"><label class="field"><span id="stTL">Назва</span><input type="text" id="stT" value="${esc(s.title || '')}"></label>
        <label class="field" id="stLvB"><span>Ставлення до загону</span><select id="stLv">${[3, 2, 1, 0, -1, -2, -3].map(l => `<option value="${l}" ${l === relLevel(s) ? 'selected' : ''}>${l > 0 ? '+' + l : l} · ${esc(REL_LEVELS[l])}</option>`).join('')}</select></label>
        <label class="field" id="stLocB"><span>Де (необов'язково)</span><select id="stLoc">${locSelectOptions(C, '— не прив\'язано до місця —', s.loc)}</select></label></div>
      <div class="field" id="stPerB"><span>Окремо до персонажів — «як до загону», якщо не відрізняється. Гравець бачить лише ставлення до свого персонажа</span><div class="lvrow">${C.chars.map(c => { const has = s.levels && s.levels[c.id] != null;
        return `<label class="field"><span>${esc(c.name)}</span><select data-lvc="${esc(c.id)}"><option value="">як до загону</option>${[3, 2, 1, 0, -1, -2, -3].map(l => `<option value="${l}" ${has && clampLv(s.levels[c.id]) === l ? 'selected' : ''}>${l > 0 ? '+' + l : l} · ${esc(REL_LEVELS[l])}</option>`).join('')}</select></label>`; }).join('') || '<span class="hint">Персонажів ще немає.</span>'}</div></div>
      <div class="field"><span id="stWL">Кого стосується — нікого не вибрано: увесь загін</span>${whoChecks(C, s.who, 'data-who')}</div>
      <label class="field"><span>Зображення (необов'язково) — файл з assets/</span>${assetInput('stImg', s.img, 'assets/блакитний-мак.jpg', 'img')}</label><img class="imgprev" id="stPrev" alt="" ${s.img ? `src="${esc(srcUrl(s.img))}"` : 'hidden'}>
      <label class="field"><span>Опис — що це означає, що дає</span><textarea id="stX" rows="6">${esc(s.text || '')}</textarea></label>
      <label class="field secret"><span>Таємне — лише майстер</span><textarea id="stS" rows="2">${esc(s.secret || '')}</textarea></label>
      <label class="check"><input type="checkbox" id="stV" ${s.hidden ? '' : 'checked'}> Видно гравцям</label>
      <div class="field"><span>${old ? 'Коли це змінилося' : 'Коли з\'явилося'} — дата в грі, для історії статусу</span>${dateInput(C, 'stD', C.now)}</div>
      ${old ? '<label class="check"><input type="checkbox" id="stMin"> Дрібна правка (одрукивка тощо) — не записувати в історію</label>' : ''}`,
    buttons: [old && {label: 'Видалити', danger: true, left: true, onClick: async dlg => { if (!(await confirmDialog('Видалити «' + (s.title || 'запис') + '» зі статусу?' + (isFaction(s) ? ' Її люди лишаться, але без фракції.' : ''), 'Видалити', true))) return false;
        C.status = C.status.filter(x => x.id !== id); for (const x of C.status) if (x.faction === id) delete x.faction; T.stDay = readDateInput(C, 'stD', dlg.el); changed(); }},
      {label: 'Скасувати'}, {label: 'Зберегти', primary: true, onClick: dlg => {
        const k = ($('input[name=stK]:checked', dlg.el) || {}).value || 'problem';
        Object.assign(s, {kind: k, title: val(dlg, '#stT').trim(), text: val(dlg, '#stX').trim(), secret: val(dlg, '#stS').trim(), img: cleanSrc(val(dlg, '#stImg')),
          level: k === 'relation' ? +val(dlg, '#stLv') : 0, loc: val(dlg, '#stLoc') || null,
          rtype: k === 'relation' && ($('input[name=stR]:checked', dlg.el) || {}).value === 'person' ? 'person' : null, faction: null, who: $$('[data-who]:checked', dlg.el).map(x => x.value), hidden: !checked(dlg, '#stV')});
        if (s.rtype === 'person') s.faction = val(dlg, '#stF') || null;
        s.levels = {}; if (k === 'relation') for (const x of $$('[data-lvc]', dlg.el)) if (x.value !== '') s.levels[x.dataset.lvc] = +x.value;
        if (!s.title){ toast('Дай назву'); return false; }
        T.stDay = readDateInput(C, 'stD', dlg.el); T.stMinor = checked(dlg, '#stMin');
        tidy(s); for (const f of ['img', 'loc', 'rtype', 'faction']) if (!s[f]) delete s[f]; if (!s.level) delete s.level; if (!s.who.length) delete s.who; if (!Object.keys(s.levels).length) delete s.levels; if (!s.hidden) delete s.hidden;
        if (old){ for (const x of Object.keys(old)) delete old[x]; Object.assign(old, s); } else C.status.push(s); changed(); }}],
    onMount(dlg){ bindPreview(dlg, '#stImg', '#stPrev');
      const sync = () => { const k = ($('input[name=stK]:checked', dlg.el) || {}).value, person = ($('input[name=stR]:checked', dlg.el) || {}).value === 'person';
        $('#stLvB', dlg.el).hidden = k !== 'relation'; $('#stPerB', dlg.el).hidden = k !== 'relation'; $('#stLocB', dlg.el).hidden = k !== 'region'; $('#stRB', dlg.el).hidden = k !== 'relation'; $('#stFB', dlg.el).hidden = !person;
        $('#stTL', dlg.el).textContent = k === 'relation' ? (person ? 'Ім\'я персонажа' : 'Назва фракції') : 'Назва';
        $('#stT', dlg.el).placeholder = k === 'relation' && person ? 'Напр.: Барон Вальд' : (STATUS_KINDS[k] || {}).ph || '';
        $('#stWL', dlg.el).textContent = k === 'relation' ? 'Кого стосується — бачать лише вони (нікого не вибрано: усі)' : 'Кого стосується — нікого не вибрано: увесь загін'; };
      $$('input[name=stK], input[name=stR]', dlg.el).forEach(r => r.addEventListener('change', sync)); sync(); } }); }

// ---------- знання ----------
// Гравцю — відкрите всім і відкрите його персонажу; майстру (і «очима гравців») — усе.
function loreFor(v){ const all = v.lore || []; if (isDM()) return all; return all.filter(l => !(l.to || []).length || (l.to || []).includes(T.charId)); }
const loreAt = (v, id) => loreFor(v).filter(l => (l.locs || []).includes(id));
const _loreLoading = {};
function srcTextNow(src){ const u = srcUrl(src); if (u in _srcText) return _srcText[u];
  if (!_loreLoading[u]){ _loreLoading[u] = 1; docText({src}).then(t => { if (t == null) _srcText[u] = `*Не вдалося завантажити ${src}.*`; delete _loreLoading[u]; renderView(); }); } return null; }
// Знання групуються за секціями (l.section): секція — глава, знання в ній — підпункти змісту. Без секцій — кожне знання окремою главою.
// Порядок секцій — C.loreSecs (назви; '' — «Загальне»), решта — за першою появою; порядок знань у секції — порядок у C.lore.
const loreSec = l => (l.section || '').trim();
function loreSecOrder(v, ls){ const ord = v.loreSecs || [], all = [...new Set((ls || v.lore || []).map(loreSec))];
  const at = s => { const i = ord.indexOf(s); return i < 0 ? (s ? 1e6 : -1) : i; };   // нова «Загальне» — згори, нові секції — внизу
  return all.map((s, i) => [s, at(s), i]).sort((a, b) => (a[1] - b[1]) || (a[2] - b[2])).map(x => x[0]); }
const loreSections = v => loreSecOrder(v).filter(Boolean);
ACT.moveLoreSec = d => { const C = T.C, list = loreSecOrder(C), i = list.indexOf(d.s), j = i + +d.dir; if (i < 0 || j < 0 || j >= list.length) return;
  [list[i], list[j]] = [list[j], list[i]]; C.loreSecs = list; changed(); };
ACT.moveLore = d => { const C = T.C, i = C.lore.findIndex(l => l.id === d.id); if (i < 0) return; const s = loreSec(C.lore[i]), dir = +d.dir;
  for (let j = i + dir; j >= 0 && j < C.lore.length; j += dir) if (loreSec(C.lore[j]) === s){ [C.lore[i], C.lore[j]] = [C.lore[j], C.lore[i]]; changed(); return; } };
function loreParts(v, l){ const dmv = dmView(), t = l.src ? srcTextNow(l.src) : l.text, to = (l.to || []).map(id => (charOf(v, id) || {}).name).filter(Boolean);
  const meta = [l.day != null ? fmtDay(v, l.day, true) : '', sessionOf(v, l.session) ? 'сесія ' + sessionOf(v, l.session).n : ''].filter(Boolean).join(' · '), locs = (l.locs || []).map(x => locChip(v, x)).join('');
  return {sub: [meta, to.length ? 'для: ' + to.join(', ') : '', l.hidden && dmv ? 'приховано від гравців' : ''].filter(Boolean).join(' · '), locs,
    tools: dmv ? ` <button class="btn solid small" data-act="editLore" data-id="${esc(l.id)}">✎</button>` : '',
    body: `${locs ? `<div class="chips">${locs}</div>` : ''}${l.img ? `<img class="dos-img" src="${esc(srcUrl(l.img))}" alt="" data-act="zoomImg" title="Клік — збільшити">` : ''}${t == null ? '<p class="muted">Завантаження…</p>' : `<div class="md notoc">${md(t)}</div>`}${l.src && l.text ? `<div class="md notoc">${md(l.text)}</div>` : ''}${dmv && l.secret ? `<div class="secret md notoc">${md(l.secret)}</div>` : ''}`}; }
function loreBody(v){ const dmv = dmView(), ls = loreFor(v);
  if (!ls.length) return `<p class="muted" style="text-align:center">${dmv ? 'Тут — довідки про світ, які ти відкриваєш гравцям: усім або окремим персонажам, розкладені по секціях (боги, магія…). «+ Знання» вгорі.' : 'Поки що нічого не відомо.'}</p>`;
  // майстру — ↑ ↓ біля секцій і статей (порядок бачать і гравці)
  const secs = loreSecOrder(v, ls), arrows = (act, attr, i, n, what) => dmv && n > 1 ? `<button class="btn solid small mv" data-act="${act}" ${attr} data-dir="-1" title="${what} вище" ${i === 0 ? 'disabled' : ''}>↑</button><button class="btn solid small mv" data-act="${act}" ${attr} data-dir="1" title="${what} нижче" ${i === n - 1 ? 'disabled' : ''}>↓</button>` : '';
  const tools = (l, arr) => (dmv ? ' ' : '') + arrows('moveLore', `data-id="${esc(l.id)}"`, arr.indexOf(l), arr.length, 'Статтю') + loreParts(v, l).tools;
  if (secs.length === 1 && !secs[0]) return ls.map(l => { const p = loreParts(v, l); return chapter('k' + l.id, l.title || 'Без назви', p.body, {cls: l.hidden && dmv ? 'is-hidden' : '', sub: p.sub, tools: tools(l, ls), u: 'l:' + l.id}); }).join('');
  const item = (l, arr) => { const p = loreParts(v, l);
    return `<article class="lore-item ${l.hidden && dmv ? 'is-hidden' : ''}" id="ch-k${esc(l.id)}" data-u="l:${esc(l.id)}"><h3 class="toc-sub lore-t" data-title="${esc(l.title || 'Без назви')}">${esc(l.title || 'Без назви')}${p.sub ? `<small>${esc(p.sub)}</small>` : ''}${tools(l, arr)}</h3>${p.body}</article>`; };
  return secs.map((s, i) => { const arr = ls.filter(l => loreSec(l) === s);
    return chapter('ks' + (s ? i + 1 : ''), s || 'Загальне', arr.map(l => item(l, arr)).join(''), {sub: plural(arr.length, 'запис', 'записи', 'записів'),
      tools: dmv ? ` ${arrows('moveLoreSec', `data-s="${esc(s)}"`, i, secs.length, 'Секцію')}<button class="btn solid small" data-act="newLore" data-section="${esc(s)}">+ сюди</button>` : ''}); }).join(''); }
ACT.loreOpen = d => { T.jw.tab = 'lore'; T.jwJumpTo = 'ch-k' + d.id; openView({t: 'journal'}); };
ACT.newLore = d => editLore(null, d && d.section);
ACT.editLore = d => editLore(d.id);
function editLore(id, section){
  const C = T.C, old = id && C.lore.find(x => x.id === id); if (id && !old) return;
  const l = old ? clone(old) : {id: newId('k'), title: '', section: section || '', text: '', src: '', img: '', to: [], locs: T.sel && elById(C, T.sel) ? [T.sel] : [], hidden: true};
  if (!Array.isArray(l.locs)) l.locs = [];
  const ses = C.sessions.slice().sort((a, b) => (+b.n || 0) - (+a.n || 0));
  openDialog({title: old ? l.title || 'Знання' : 'Нові знання', wide: true,
    body: `<div class="row"><label class="field"><span>Назва</span><input type="text" id="kT" value="${esc(l.title || '')}" placeholder="Напр.: Орден Сивого Ока"></label>
      <label class="field"><span>Секція — виберіть або впишіть нову (порожньо — «Загальне»)</span><input type="text" id="kSec" list="kSecL" value="${esc(l.section || '')}" placeholder="Напр.: Боги, Магія, Фракції"><datalist id="kSecL">${loreSections(C).map(s => `<option value="${esc(s)}">`).join('')}</datalist></label></div>
      <label class="field"><span>Зображення згори (необов'язково) — файл з assets/</span>${assetInput('kImg', l.img, 'assets/орден.jpg', 'img')}</label><img class="imgprev" id="kPrev" alt="" ${l.img ? `src="${esc(srcUrl(l.img))}"` : 'hidden'}>
      <label class="field"><span>Текст: # заголовок, **жирний**, *курсив*, > цитата, - список; зображення в тексті — ![підпис](assets/файл.jpg)</span><textarea id="kX" rows="14">${esc(l.text || '')}</textarea></label>
      <label class="field"><span>Або текст з файлу .md у assets/ (тоді поле вище — доповнення під ним)</span>${assetInput('kSrc', l.src, 'assets/орден-сивого-ока.md', 'txt')}</label>
      <div class="field"><span>Про які місця — у їхньому досьє з'явиться «Ваші знання про це місце»</span><div class="chips" id="kLocs"></div><select id="kLocAdd">${locSelectOptions(C, '+ додати місце…', null, T.sel)}</select></div>
      <div class="row"><div class="field"><label class="check" style="margin:0 0 4px"><input type="checkbox" id="kDo" ${l.day != null ? 'checked' : ''}> Коли дізналися (дата в грі)</label><div id="kDayBox">${dateInput(C, 'kD', l.day ?? T.day)}</div></div>
        <label class="field"><span>Сесія — тоді знання з'явиться в хроніці журналу</span><select id="kSes"><option value="">— без сесії —</option>${ses.map(s => `<option value="${s.id}" ${s.id === l.session ? 'selected' : ''}>№${esc(s.n)}${s.title ? ' · ' + esc(s.title) : ''}</option>`).join('')}</select></label></div>
      <div class="field"><span>Кому відкрито — нікого не вибрано: усім</span>${whoChecks(C, l.to, 'data-to')}</div>
      <label class="field secret"><span>Таємне — лише майстер</span><textarea id="kS" rows="2">${esc(l.secret || '')}</textarea></label>
      <label class="check"><input type="checkbox" id="kV" ${l.hidden ? '' : 'checked'}> Відкрито гравцям</label>
      <p class="hint">Знання для окремих персонажів інші гравці не бачать у журналі, але це не захист: персонажа вибирають без пароля, а дані кімнати публічні. Справжні таємниці тримай у «Таємному».</p>`,
    buttons: [old && {label: 'Видалити', danger: true, left: true, onClick: async () => { if (!(await confirmDialog('Видалити «' + (l.title || 'знання') + '»?', 'Видалити', true))) return false; C.lore = C.lore.filter(x => x.id !== id); changed(); }},
      {label: 'Скасувати'}, {label: 'Зберегти', primary: true, onClick: dlg => {
        Object.assign(l, {title: val(dlg, '#kT').trim(), section: val(dlg, '#kSec').trim(), text: val(dlg, '#kX').trim(), src: cleanSrc(val(dlg, '#kSrc')), img: cleanSrc(val(dlg, '#kImg')), secret: val(dlg, '#kS').trim(),
          to: $$('[data-to]:checked', dlg.el).map(x => x.value), hidden: !checked(dlg, '#kV'),
          day: checked(dlg, '#kDo') ? readDateInput(C, 'kD', dlg.el) : null, session: val(dlg, '#kSes') || null});
        if (checked(dlg, '#kDo') && l.day == null){ toast('Перевір дату'); return false; }
        if (!l.title){ toast('Дай назву'); return false; } if (!l.text && !l.src){ toast('Додай текст або файл'); return false; }
        if (l.src) delete _srcText[srcUrl(l.src)];
        tidy(l); for (const f of ['src', 'img', 'section', 'session']) if (!l[f]) delete l[f]; if (l.day == null) delete l.day; if (!l.to.length) delete l.to; if (!l.locs.length) delete l.locs; if (!l.hidden) delete l.hidden;
        if (old){ for (const k of Object.keys(old)) delete old[k]; Object.assign(old, l); } else C.lore.push(l); changed(); }}],
    onMount(dlg){ bindPreview(dlg, '#kImg', '#kPrev');
      const dd = () => { $('#kDayBox', dlg.el).hidden = !checked(dlg, '#kDo'); }; $('#kDo', dlg.el).addEventListener('change', dd); dd();
      const box = $('#kLocs', dlg.el), draw = () => { box.innerHTML = l.locs.map(x => `<span class="chip static">📍 ${esc(elName(C, x))}<button type="button" class="link rm" data-rm="${esc(x)}" aria-label="Прибрати">×</button></span>`).join('') || '<span class="hint" style="margin:0">не прив\'язано до місць</span>'; };
      draw(); box.addEventListener('click', e => { const b = e.target.closest('[data-rm]'); if (b){ l.locs = l.locs.filter(x => x !== b.dataset.rm); draw(); } });
      $('#kLocAdd', dlg.el).addEventListener('change', e => { const x = e.target.value; if (x && !l.locs.includes(x)) l.locs.push(x); e.target.value = ''; draw(); }); } }); }
