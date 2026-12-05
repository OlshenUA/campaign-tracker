"use strict";
// Діалоги й дії: записи журналу, сесії, персонажі, загони й маршрут, мітки й описи місць, роздатки, нотатки,
// календар, імпорт мапи з редактора, резервна копія. Усе, що змінює кампанію, закінчується changed().

const NATURE_KINDS = new Set(['land', 'lake', 'river', 'forest', 'mountain', 'terrain', 'marsh']);
const isNatureEl = e => (e.t === 'shape' && NATURE_KINDS.has(e.o.kind)) || (e.t === 'stamp' && e.o.type === 'compass');
function todayISO(){ const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
function nextSessionN(){ return Math.max(0, ...T.C.sessions.map(s => +s.n || 0)) + 1; }
function lastSessionId(){ const s = T.C.sessions.slice().sort((a, b) => (+b.n || 0) - (+a.n || 0))[0]; return s ? s.id : null; }
function locSelectOptions(v, first, selId, extraId){
  const hid = id => isDM() && elHidden(T.C, id);
  return `<option value="">${esc(first)}</option>` + locOptions(v, extraId || selId).map(o => `<option value="${esc(o.id)}" ${o.id === selId ? 'selected' : ''}>${esc(o.name)}${o.name !== o.kind ? ' · ' + esc(o.kind) : ''}${hid(o.id) ? ' (приховано)' : ''}</option>`).join(''); }
const val = (dlg, sel) => $(sel, dlg.el).value;
const checked = (dlg, sel) => !!($(sel, dlg.el) || {}).checked;
function tidy(o){ for (const k of ['secret', 'text', 'title', 'note']) if (o[k] === '') delete o[k]; return o; }

// ---------- файли (зображення роздаток) ----------
async function getFile(fid){ if (!fid) return null; if (T.files[fid]) return T.files[fid];
  try { const u = await store.get(roomPath(T.room, (isDM() ? 'dmfiles/' : 'pubfiles/') + fid)); if (u) T.files[fid] = u; return u; } catch (e){ console.warn(e); return null; } }
async function putFile(url){ const fid = newId('f'); await store.set(roomPath(T.room, 'dmfiles/' + fid), url); T.files[fid] = url; return fid; }
// Файл роздатки з репозиторію: шлях відносно сайту (assets/…) або повна адреса.
function srcUrl(src){ src = String(src || '').trim(); if (!src) return ''; try { return new URL(src.replace(/^\/+/, ''), location.href).href; } catch (e){ return ''; } }
async function docImage(d){ return d.src ? srcUrl(d.src) : getFile(d.file); }
const _srcText = {};
async function docText(d){ if (!d.src) return d.text || '';
  const u = srcUrl(d.src); if (u in _srcText) return _srcText[u];
  try { const r = await fetch(u, {cache: 'no-cache'}); if (!r.ok) throw new Error(r.status); return (_srcText[u] = await r.text()); }
  catch (e){ console.warn(e); return null; } }
function dropFile(fid){ if (!fid) return; delete T.files[fid]; store.remove(roomPath(T.room, 'dmfiles/' + fid)).catch(e => console.warn(e)); }

// ---------- записи журналу ----------
ACT.newEntry = d => editEntry(null, Object.assign(d.loc ? {locs: [d.loc]} : {}, d.kind && d.kind !== 'event' ? {kind: d.kind} : {}));
ACT.editEntry = d => editEntry(d.id);
function editEntry(id, preset){
  const C = T.C, old = id && C.entries.find(e => e.id === id); if (id && !old) return;
  const en = old ? clone(old) : Object.assign({id: newId('e'), day: T.day, session: lastSessionId(), title: '', text: '', locs: [], chars: [], docs: [], hidden: false, secret: ''}, preset || {});
  const party = partyOf(C, T.party) || C.parties[0], ses = C.sessions.slice().sort((a, b) => (+b.n || 0) - (+a.n || 0));
  const kind = entryKind(en);
  const body = `<div class="toolrow kinds">${Object.keys(ENTRY_KINDS).map(k => `<label class="check" style="margin:0"><input type="radio" name="enKind" value="${k}" ${k === kind ? 'checked' : ''}> ${ENTRY_KINDS[k].icon} ${esc(ENTRY_KINDS[k].name)}</label>`).join('')}
      <label class="check" id="enDoneBox" style="margin:0 0 0 auto"><input type="checkbox" id="enDone" ${en.done ? 'checked' : ''}> розкрито / відпрацьовано</label></div>
    <label class="field"><span>Заголовок</span><input type="text" id="enTitle" value="${esc(en.title)}" placeholder="Напр.: Засідка біля Порожнього Піку"></label>
    <div class="row"><div class="field"><span>Дата в грі</span>${dateInput(C, 'enDay', en.day)}</div>
      <label class="field"><span>Сесія</span><select id="enSes"><option value="">— без сесії —</option>${ses.map(s => `<option value="${s.id}" ${s.id === en.session ? 'selected' : ''}>№${esc(s.n)}${s.title ? ' · ' + esc(s.title) : ''}</option>`).join('')}<option value="__new">+ нова сесія №${nextSessionN()}</option></select></label></div>
    <div class="field"><span>Місця</span><div class="chips" id="enLocs"></div><select id="enLocAdd">${locSelectOptions(C, '+ додати місце…', null, T.sel)}</select></div>
    ${C.chars.length ? `<div class="field"><span>Хто був</span><div class="checks">${C.chars.map(c => `<label class="check"><input type="checkbox" value="${c.id}" ${en.chars.includes(c.id) ? 'checked' : ''} data-ch><span class="swatch" style="background:${esc(c.color)}"></span>${esc(c.name)}</label>`).join('')}</div></div>` : ''}
    <label class="field"><span>Що сталося</span><textarea id="enText" rows="8" placeholder="**жирний**, *курсив*, порожній рядок — новий абзац, > цитата">${esc(en.text)}</textarea></label>
    ${C.docs.length ? `<div class="field"><span>Роздатки до запису</span><div class="checks">${C.docs.map(d => `<label class="check"><input type="checkbox" value="${d.id}" ${en.docs.includes(d.id) ? 'checked' : ''} data-doc>${esc(d.title || 'Без назви')}</label>`).join('')}</div></div>` : ''}
    <label class="field secret"><span>Таємне — бачить лише майстер</span><textarea id="enSecret" rows="3">${esc(en.secret || '')}</textarea></label>
    <label class="check"><input type="checkbox" id="enHidden" ${en.hidden ? 'checked' : ''}> Приховати весь запис від гравців</label>
    ${old ? '' : `<label class="check"><input type="checkbox" id="enTrack" ${preset && preset.locs ? 'checked' : ''}> Позначити на маршруті: «${esc(party.name)}» у першому місці запису цього дня</label>`}`;
  openDialog({title: old ? 'Запис журналу' : 'Новий запис', body, wide: true,
    buttons: [old && {label: 'Видалити', danger: true, left: true, onClick: async () => { if (!(await confirmDialog('Видалити цей запис журналу?', 'Видалити', true))) return false; C.entries = C.entries.filter(e => e.id !== id); changed(); }},
      {label: 'Скасувати'},
      {label: 'Зберегти', primary: true, onClick: dlg => {
        const day = readDateInput(C, 'enDay', dlg.el); if (day == null){ toast('Перевір дату'); return false; }
        Object.assign(en, {day, title: val(dlg, '#enTitle').trim(), text: val(dlg, '#enText').trim(), secret: val(dlg, '#enSecret').trim(), hidden: checked(dlg, '#enHidden'),
          kind: ($('input[name=enKind]:checked', dlg.el) || {}).value || 'event', done: checked(dlg, '#enDone'),
          chars: $$('[data-ch]:checked', dlg.el).map(x => x.value), docs: $$('[data-doc]:checked', dlg.el).map(x => x.value)});
        if (!en.title && !en.text){ toast('Додай заголовок або текст'); return false; }
        let sv = val(dlg, '#enSes'); if (sv === '__new'){ const s = {id: newId('n'), n: nextSessionN(), title: '', real: todayISO()}; C.sessions.push(s); sv = s.id; } en.session = sv || null;
        if (en.kind === 'event') delete en.kind; if (!en.done || en.kind !== 'hook') delete en.done;
        tidy(en); if (!en.hidden) delete en.hidden;
        if (old){ for (const k of Object.keys(old)) delete old[k]; Object.assign(old, en); } else C.entries.push(en);
        if (!old && checked(dlg, '#enTrack') && en.locs[0]) addTrackPointAt(en.locs[0], day, true);
        changed(); }}],
    onMount(dlg){ const box = $('#enLocs', dlg.el);
      const ks = () => { $('#enDoneBox', dlg.el).hidden = (($('input[name=enKind]:checked', dlg.el) || {}).value !== 'hook'); }; $$('input[name=enKind]', dlg.el).forEach(r => r.addEventListener('change', ks)); ks(); const draw = () => { box.innerHTML = en.locs.map(l => `<span class="chip static">📍 ${esc(elName(C, l))}<button type="button" class="link rm" data-rm="${esc(l)}" aria-label="Прибрати">×</button></span>`).join('') || '<span class="hint" style="margin:0">не вибрано — додай зі списку або спершу клікни місце на мапі</span>'; };
      draw(); box.addEventListener('click', e => { const b = e.target.closest('[data-rm]'); if (b){ en.locs = en.locs.filter(x => x !== b.dataset.rm); draw(); } });
      $('#enLocAdd', dlg.el).addEventListener('change', e => { const v = e.target.value; if (v && !en.locs.includes(v)) en.locs.push(v); e.target.value = ''; draw(); }); } }); }

// ---------- сесії ----------
ACT.newSession = () => editSession(null);
ACT.editSession = d => editSession(d.id);
function editSession(id){
  const C = T.C, old = id && C.sessions.find(s => s.id === id); const s = old ? clone(old) : {id: newId('n'), n: nextSessionN(), title: '', real: todayISO(), text: '', secret: ''};
  openDialog({title: old ? 'Сесія №' + s.n : 'Нова сесія', body: `<div class="row"><label class="field" style="flex:0 0 90px"><span>Номер</span><input type="number" id="sN" value="${esc(s.n)}" min="0"></label><label class="field"><span>Назва (необов'язково)</span><input type="text" id="sTitle" value="${esc(s.title || '')}"></label><label class="field" style="flex:0 0 160px"><span>Коли грали</span><input type="date" id="sReal" value="${esc(s.real || '')}"></label></div>
    <label class="field"><span>Короткий підсумок для гравців</span><textarea id="sText" rows="4">${esc(s.text || '')}</textarea></label>
    <label class="field secret"><span>Таємне — лише майстер (план, нотатки до наступної сесії)</span><textarea id="sSecret" rows="3">${esc(s.secret || '')}</textarea></label>`,
    buttons: [old && {label: 'Видалити', danger: true, left: true, onClick: async () => { if (!(await confirmDialog('Видалити сесію? Записи журналу лишаться, просто без сесії.', 'Видалити', true))) return false; C.sessions = C.sessions.filter(x => x.id !== id); for (const e of C.entries) if (e.session === id) e.session = null; changed(); }},
      {label: 'Скасувати'}, {label: 'Зберегти', primary: true, onClick: dlg => { Object.assign(s, {n: Math.max(0, parseInt(val(dlg, '#sN'), 10) || 0), title: val(dlg, '#sTitle').trim(), real: val(dlg, '#sReal'), text: val(dlg, '#sText').trim(), secret: val(dlg, '#sSecret').trim()}); tidy(s);
        if (old){ for (const k of Object.keys(old)) delete old[k]; Object.assign(old, s); } else C.sessions.push(s); changed(); }}]}); }

// ---------- персонажі й загони ----------
ACT.editChar = d => {
  const C = T.C, old = d.id && C.chars.find(c => c.id === d.id); const c = old ? clone(old) : {id: newId('c'), name: '', player: '', color: PARTY_COLORS[C.chars.length % PARTY_COLORS.length], text: '', img: '', hidden: false};
  openDialog({title: old ? c.name : 'Новий персонаж', wide: true, onMount(dlg){ bindPreview(dlg, '#cImg', '#cPrev'); }, body: `<div class="row"><label class="field"><span>Ім'я персонажа</span><input type="text" id="cN" value="${esc(c.name)}"></label><label class="field"><span>Гравець</span><input type="text" id="cP" value="${esc(c.player || '')}"></label><label class="field" style="flex:0 0 60px"><span>Колір</span><input type="color" id="cC" value="${esc(c.color || '#8a1c1c')}"></label></div>
    <label class="field"><span>Портрет (необов'язково) — файл з assets/</span>${assetInput('cImg', c.img, 'assets/портрет.jpg', 'img')}</label><img class="imgprev" id="cPrev" alt="" ${c.img ? `src="${esc(srcUrl(c.img))}"` : 'hidden'}>
    <label class="field"><span>Коротко (раса, клас, примітки) — видно всім</span><textarea id="cT" rows="3">${esc(c.text || '')}</textarea></label>
    <label class="field secret"><span>Таємне — лише майстер</span><textarea id="cS" rows="2">${esc(c.secret || '')}</textarea></label>
    <label class="check"><input type="checkbox" id="cH" ${c.hidden ? 'checked' : ''}> Приховати від гравців</label>`,
    buttons: [old && {label: 'Видалити', danger: true, left: true, onClick: async () => { if (!(await confirmDialog('Видалити персонажа «' + c.name + '»? З записів журналу його теж буде прибрано.', 'Видалити', true))) return false;
        C.chars = C.chars.filter(x => x.id !== c.id); for (const e of C.entries) e.chars = (e.chars || []).filter(x => x !== c.id);
        for (const o of C.status.concat(C.lore, C.docs)) for (const f of ['who', 'to', 'chars']) if (Array.isArray(o[f])){ o[f] = o[f].filter(x => x !== c.id); if (!o[f].length) delete o[f]; }
        for (const o of C.status) if (o.levels){ delete o.levels[c.id]; if (!Object.keys(o.levels).length) delete o.levels; } changed(); }},
      {label: 'Скасувати'}, {label: 'Зберегти', primary: true, onClick: dlg => { const name = val(dlg, '#cN').trim(); if (!name){ toast('Вкажи ім\'я'); return false; }
        Object.assign(c, {name, player: val(dlg, '#cP').trim(), color: val(dlg, '#cC'), img: cleanSrc(val(dlg, '#cImg')), text: val(dlg, '#cT').trim(), secret: val(dlg, '#cS').trim(), hidden: checked(dlg, '#cH')}); tidy(c); if (!c.hidden) delete c.hidden; if (!c.player) delete c.player; if (!c.img) delete c.img;
        if (old){ for (const k of Object.keys(old)) delete old[k]; Object.assign(old, c); } else C.chars.push(c); changed(); }}]}); };
ACT.editParty = d => {
  const C = T.C, old = d.id && C.parties.find(p => p.id === d.id); const p = old ? clone(old) : {id: newId('g'), name: 'Загін ' + (C.parties.length + 1), color: PARTY_COLORS[C.parties.length % PARTY_COLORS.length]};
  openDialog({title: old ? p.name : 'Новий загін', body: `<p class="hint">Окремий загін — коли партія розділилась або є інша група, чий шлях варто бачити.</p><div class="row"><label class="field"><span>Назва</span><input type="text" id="gN" value="${esc(p.name)}"></label><label class="field" style="flex:0 0 60px"><span>Колір</span><input type="color" id="gC" value="${esc(p.color)}"></label></div>`,
    buttons: [old && C.parties.length > 1 && {label: 'Видалити', danger: true, left: true, onClick: async () => { if (!(await confirmDialog('Видалити загін «' + p.name + '» разом з його маршрутом?', 'Видалити', true))) return false;
        C.parties = C.parties.filter(x => x.id !== p.id); C.track = C.track.filter(t => t.party !== p.id); if (T.party === p.id) T.party = C.parties[0].id; changed(); }},
      {label: 'Скасувати'}, {label: 'Зберегти', primary: true, onClick: dlg => { p.name = val(dlg, '#gN').trim() || p.name; p.color = val(dlg, '#gC'); if (old) Object.assign(old, p); else { C.parties.push(p); T.party = p.id; } changed(); }}]}); };

// ---------- маршрут ----------
ACT.routeMode = d => { if (!T.C.map) return toast('Спершу завантаж мапу'); if (MV.mode === 'route' && T.party === d.id){ setMode('view'); renderTab(); return; } T.party = d.id; selectLoc(null); setMode('route'); renderTab(); };
ACT.setMode = d => { setMode(d.m || 'view'); renderTab(); };
function curParty(){ const C = T.C; if (!partyOf(C, T.party)) T.party = C.parties[0].id; return partyOf(C, T.party); }
function addTrackPoint(c, loc){ const p = curParty(); T.C.track.push({id: newId('t'), party: p.id, day: T.day, seq: Date.now(), x: Math.round(c[0]), y: Math.round(c[1]), loc: loc || null}); changed(); }
function addTrackPointAt(locId, day, quiet){ const c = elCenter(T.C, locId); if (!c) return; const p = curParty();
  const same = T.C.track.find(t => t.party === p.id && t.day === day && t.loc === locId); if (same){ if (!quiet) toast('Ця точка вже є на маршруті'); return; }
  T.C.track.push({id: newId('t'), party: p.id, day, seq: Date.now(), x: Math.round(c[0]), y: Math.round(c[1]), loc: locId}); if (!quiet){ changed(); toast(`«${p.name}» тут: ${fmtDay(T.C, day)}`); } }
ACT.partyHere = d => addTrackPointAt(d.id, T.day, false);
ACT.editPoint = d => editTrackPoint(d.id);
function editTrackPoint(id){
  const C = T.C, t = C.track.find(x => x.id === id); if (!t) return;
  openDialog({title: 'Точка маршруту', body: `${C.parties.length > 1 ? `<label class="field"><span>Загін</span><select id="tP">${C.parties.map(p => `<option value="${p.id}" ${p.id === t.party ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>` : ''}
    <div class="field"><span>Дата</span>${dateInput(C, 'tD', t.day)}</div>
    <label class="field"><span>Місце</span><select id="tL">${locSelectOptions(C, '— точка на мапі без назви —', t.loc)}</select></label>
    <label class="field"><span>Примітка (видно гравцям)</span><input type="text" id="tN" value="${esc(t.note || '')}" placeholder="Напр.: ночівля, засідка, переправа"></label>`,
    buttons: [{label: 'Видалити точку', danger: true, left: true, onClick: () => { C.track = C.track.filter(x => x.id !== id); changed(); }}, {label: 'Скасувати'},
      {label: 'Зберегти', primary: true, onClick: dlg => { const day = readDateInput(C, 'tD', dlg.el); if (day == null){ toast('Перевір дату'); return false; }
        const loc = val(dlg, '#tL') || null; if (loc && loc !== t.loc){ const c = elCenter(C, loc); if (c){ t.x = Math.round(c[0]); t.y = Math.round(c[1]); } }
        if (day !== t.day) t.seq = Date.now(); t.day = day; t.loc = loc; t.note = val(dlg, '#tN').trim(); if (!t.note) delete t.note; const tp = $('#tP', dlg.el); if (tp) t.party = tp.value; changed(); }}]}); }

// ---------- мітки й описи місць ----------
ACT.addPin = () => { if (!T.C.map) return toast('Спершу завантаж мапу'); selectLoc(null); setMode('pin'); };
function addPinAt(x, y){ const p = {id: newId('p'), x: Math.round(x), y: Math.round(y), type: 'poi', size: 30, label: 'Нова мітка', hidden: true}; T.C.pins.push(p); setMode('view'); changed(); selectLoc(p.id); editLoc(p.id, true); }
ACT.editLoc = d => editLoc(d.id);
function editLoc(id, isNew){
  const C = T.C, e = elById(C, id); if (!e) return; const L = Object.assign({title: '', text: '', more: '', img: '', secret: ''}, C.locs[id]); const pin = e.t === 'pin';
  const body = (pin ? `<div class="row"><label class="field"><span>Назва (підпис на мапі)</span><input type="text" id="lpLabel" value="${esc(e.o.label || '')}"></label><label class="field"><span>Значок</span><select id="lpType">${Object.keys(STAMPS).filter(k => k !== 'compass').map(k => `<option value="${k}" ${k === (e.o.type || 'poi') ? 'selected' : ''}>${esc(STAMPS[k].name)}</option>`).join('')}</select></label><label class="field" style="flex:0 0 90px"><span>Розмір</span><input type="number" id="lpSize" value="${e.o.size || 30}" min="12" max="240"></label></div>`
      : `<label class="field"><span>Назва в трекері${e.o.label ? ` (на мапі — «${esc(e.o.label)}»)` : ''}</span><input type="text" id="lTitle" value="${esc(L.title)}" placeholder="${esc(e.o.label || elKind(e))}"></label>`)
    + `<label class="field"><span>Короткий опис — у віконці на мапі</span><textarea id="lText" rows="3" placeholder="Одне-два речення: що загін знає про це місце">${esc(L.text)}</textarea></label>
    <label class="field"><span>Зображення місця для досьє (файл з assets/ або адреса)</span>${assetInput('lImg', L.img, 'assets/порожній-пік.jpg', 'img')}</label><img class="imgprev" id="lPrev" alt="" ${L.img ? `src="${esc(srcUrl(L.img))}"` : 'hidden'}>
    <label class="field"><span>Детальний опис — у досьє</span><textarea id="lMore" rows="8" placeholder="Історія, мешканці, чутки… **жирний**, *курсив*, # заголовок, > цитата">${esc(L.more)}</textarea></label>
    <label class="field secret"><span>Таємне — лише майстер</span><textarea id="lSecret" rows="4" placeholder="Що тут насправді">${esc(L.secret)}</textarea></label>
    <label class="check"><input type="checkbox" id="lVis" ${elHidden(C, id) ? '' : 'checked'}> Видно гравцям</label>`;
  openDialog({title: pin ? (isNew ? 'Нова мітка' : 'Мітка') : elName(C, id), body,
    buttons: [pin && {label: 'Видалити мітку', danger: true, left: true, onClick: async () => { if (!(await confirmDialog('Видалити мітку? Записи журналу лишаться, але без цього місця.', 'Видалити', true))) return false;
        C.pins = C.pins.filter(p => p.id !== id); delete C.locs[id]; for (const en of C.entries) en.locs = (en.locs || []).filter(x => x !== id); for (const d of C.docs) if (d.loc === id) d.loc = null; for (const t of C.track) if (t.loc === id) t.loc = null; T.sel = null; changed(); }},
      {label: 'Скасувати'}, {label: 'Зберегти', primary: true, onClick: dlg => {
        if (pin){ e.o.label = val(dlg, '#lpLabel').trim(); e.o.type = val(dlg, '#lpType'); e.o.size = Math.max(12, Math.min(240, parseInt(val(dlg, '#lpSize'), 10) || 30)); }
        const nl = tidy({title: pin ? '' : val(dlg, '#lTitle').trim(), text: val(dlg, '#lText').trim(), more: val(dlg, '#lMore').trim(), img: val(dlg, '#lImg').trim().replace(/^\/+/, ''), secret: val(dlg, '#lSecret').trim()});
        if (Object.keys(nl).length) C.locs[id] = nl; else delete C.locs[id];
        setElHidden(C, id, !checked(dlg, '#lVis')); changed(); }}],
    onMount(dlg){ mountAssets(dlg.el); const i = $('#lImg', dlg.el), p = $('#lPrev', dlg.el);
      i.addEventListener('change', () => { const s = i.value.trim(); p.hidden = !s; if (s) p.src = srcUrl(s); }); }, wide: true}); }

// ---------- роздатки ----------
ACT.newDoc = d => editDoc(null, {type: d.type || 'text', loc: d.loc || null});
ACT.editDoc = d => { ACT.closeViewer(); editDoc(d.id); };
function editDoc(id, preset){
  const C = T.C, old = id && C.docs.find(x => x.id === id); if (id && !old) return;
  const d = old ? clone(old) : Object.assign({id: newId('h'), title: '', type: 'text', text: '', file: null, src: '', day: T.day, session: lastSessionId(), loc: T.sel && elById(C, T.sel) ? T.sel : null, hidden: true, secret: ''}, preset || {});
  if (preset && preset.loc === null && T.sel) d.loc = T.sel;
  let img = null; // новий data URL
  const body = `<label class="field"><span>Назва</span><input type="text" id="dTitle" value="${esc(d.title || '')}" placeholder="Напр.: Лист барона Вальда"></label>
    <div class="toolrow"><label class="check" style="margin:0"><input type="radio" name="dType" value="text" ${d.type !== 'image' ? 'checked' : ''}> Текст</label><label class="check" style="margin:0"><input type="radio" name="dType" value="image" ${d.type === 'image' ? 'checked' : ''}> Зображення</label></div>
    <div id="dImgBox"><button type="button" class="btn solid small" id="dPick">Вибрати зображення…</button><img class="imgprev" id="dPrev" alt="" hidden><p class="hint">Стиснеться до 1800 px по довшій стороні (JPEG) і збережеться в базі. Або вкажи файл з репозиторію нижче.</p></div>
    <label class="field"><span>Файл у репозиторії (необов'язково)</span>${assetInput('dSrc', d.src, 'assets/лист-барона.md або assets/мапа-шахти.jpg')}</label>
    <p class="hint">Поклади файл у теку <code>assets/</code> трекера й запуш. Текст — <code>.md</code> чи <code>.txt</code> (та сама розмітка, що й у журналі), зображення — будь-яке. Прихована роздатка гравцям не показується, але сам файл у публічному репозиторії може відкрити будь-хто, хто знає шлях, — давай таємним файлам неочевидні назви.</p>
    <label class="field"><span id="dTextLbl">Текст роздатки</span><textarea id="dText" rows="9">${esc(d.text || '')}</textarea></label>
    <div class="row"><div class="field"><span>Коли знайдено</span>${dateInput(C, 'dDay', d.day ?? T.day)}</div><label class="field"><span>Сесія</span><select id="dSes"><option value="">— без сесії —</option>${C.sessions.slice().sort((a, b) => (+b.n || 0) - (+a.n || 0)).map(s => `<option value="${s.id}" ${s.id === d.session ? 'selected' : ''}>№${esc(s.n)}${s.title ? ' · ' + esc(s.title) : ''}</option>`).join('')}<option value="__new">+ нова сесія №${nextSessionN()}</option></select></label></div>
    <label class="field"><span>Де знайдено</span><select id="dLoc">${locSelectOptions(C, '— не вказано —', d.loc)}</select></label>
    <label class="field secret"><span>Таємне — лише майстер</span><textarea id="dSecret" rows="2">${esc(d.secret || '')}</textarea></label>
    <div class="field"><span>Кому дісталась — нікого не вибрано: усьому загону (інакше — на аркуші персонажа)</span>${whoChecks(C, d.chars, 'data-dch')}</div>
    <label class="check"><input type="checkbox" id="dFound" ${d.hidden ? '' : 'checked'}> Гравці вже знайшли — показати їм</label>`;
  openDialog({title: old ? 'Роздатка' : 'Нова роздатка', body, wide: true,
    buttons: [old && {label: 'Видалити', danger: true, left: true, onClick: async () => { if (!(await confirmDialog('Видалити роздатку «' + (d.title || 'Без назви') + '»?', 'Видалити', true))) return false;
        C.docs = C.docs.filter(x => x.id !== id); for (const en of C.entries) en.docs = (en.docs || []).filter(x => x !== id); dropFile(old.file); changed(); }},
      {label: 'Скасувати'},
      {label: 'Зберегти', primary: true, onClick: async dlg => {
        const type = ($('input[name=dType]:checked', dlg.el) || {}).value || 'text', day = readDateInput(C, 'dDay', dlg.el);
        const src = val(dlg, '#dSrc').trim().replace(/^\/+/, '');
        if (type === 'image' && !img && !d.file && !src){ toast('Вибери зображення або вкажи файл'); return false; }
        Object.assign(d, {type, title: val(dlg, '#dTitle').trim(), text: val(dlg, '#dText').trim(), day, loc: val(dlg, '#dLoc') || null, secret: val(dlg, '#dSecret').trim(), hidden: !checked(dlg, '#dFound'), src, chars: $$('[data-dch]:checked', dlg.el).map(x => x.value)});
        let sv = val(dlg, '#dSes'); if (sv === '__new'){ const s = {id: newId('n'), n: nextSessionN(), title: '', real: todayISO()}; C.sessions.push(s); sv = s.id; } d.session = sv || null;
        if (!d.title){ toast('Дай роздатці назву'); return false; }
        if (type === 'image' && img && !src){ const fid = await putFile(img); if (d.file && d.file !== fid) dropFile(d.file); d.file = fid; }
        if ((type === 'text' || src) && d.file){ dropFile(d.file); d.file = null; }
        if (src) delete _srcText[srcUrl(src)];
        tidy(d); if (!d.file) delete d.file; if (!d.src) delete d.src; if (!d.session) delete d.session; if (!d.hidden) delete d.hidden; if (!d.chars.length) delete d.chars;
        if (old){ for (const k of Object.keys(old)) delete old[k]; Object.assign(old, d); } else C.docs.push(d); changed(); }}],
    onMount(dlg){ mountAssets(dlg.el); const prev = $('#dPrev', dlg.el); const sync = () => { const im = ($('input[name=dType]:checked', dlg.el) || {}).value === 'image'; $('#dImgBox', dlg.el).hidden = !im; const hasSrc = !!$('#dSrc', dlg.el).value.trim();
        $('#dTextLbl', dlg.el).textContent = im ? 'Підпис або транскрипція (необов\'язково)' : hasSrc ? 'Текст (не потрібен: береться з файлу)' : 'Текст роздатки'; };
      $('#dSrc', dlg.el).addEventListener('input', sync);
      $('#dSrc', dlg.el).addEventListener('change', () => { const s = $('#dSrc', dlg.el).value.trim(); if (s && /\.(jpe?g|png|webp|gif|avif|svg)$/i.test(s)){ img = null; prev.src = srcUrl(s); prev.hidden = false; } });
      $$('input[name=dType]', dlg.el).forEach(r => r.addEventListener('change', sync)); sync();
      if (d.src && d.type === 'image'){ prev.src = srcUrl(d.src); prev.hidden = false; } else if (d.file) getFile(d.file).then(u => { if (u && !img){ prev.src = u; prev.hidden = false; } });
      $('#dPick', dlg.el).addEventListener('click', async () => { const f = await pickFile('image/*'); if (!f) return; try { img = await compressImage(f); prev.src = img; prev.hidden = false; $('#dSrc', dlg.el).value = ''; if (!$('#dTitle', dlg.el).value) $('#dTitle', dlg.el).value = f.name.replace(/\.[^.]+$/, ''); } catch (e){ toast(e.message); } }); } }); }
async function openDocViewer(id){
  const v = V(), d = docOf(v, id); if (!d) return; const dmv = dmView(), el = $('#viewer'); el.className = 'viewer doc';
  const refs = (v.entries || []).filter(en => (en.docs || []).includes(id)).sort(byDay);
  const meta = [d.day != null ? fmtDay(v, d.day) : '', sessionOf(v, d.session) ? 'сесія ' + sessionOf(v, d.session).n : '', d.loc && elById(v, d.loc) ? elName(v, d.loc) : ''].filter(Boolean).join(' · ');
  const foot = `<div class="vfoot">${d.loc && elById(v, d.loc) ? `<div class="chips">${locChip(v, d.loc)}</div>` : ''}${refs.length ? `<p class="muted">Згадується в журналі:</p>${refs.map(en => entryHtml(v, en)).join('')}` : ''}${dmv && d.secret ? `<div class="secret md">${md(d.secret)}</div>` : ''}${dmv && d.hidden ? '<p class="sec">Гравці цю роздатку ще не бачать.</p>' : ''}</div>`;
  el.innerHTML = `<div class="vhead"><h3>${esc(d.title || 'Без назви')}</h3><span class="vmeta">${esc(meta)}</span>${dmv ? `<button class="btn solid small" data-act="editDoc" data-id="${d.id}">✎ Змінити</button>` : ''}<button class="x" data-act="closeViewer" aria-label="Закрити">×</button></div>
    <div class="vbody" id="vBody">${d.type === 'image' || d.src ? '<p class="muted">Завантаження…</p>' : `<div style="width:100%;max-width:720px"><div class="letter md">${md(d.text) || '<p><i>порожньо</i></p>'}</div>${foot}</div>`}</div>`;
  el.hidden = false;
  if (d.type !== 'image' && d.src){ const t = await docText(d); const b = $('#vBody', el); if (!b) return;
    b.innerHTML = t == null ? `<p class="muted">Не вдалося завантажити файл «${esc(d.src)}».</p>` : `<div style="width:100%;max-width:720px"><div class="letter md">${md(t) || '<p><i>порожньо</i></p>'}</div>${foot}</div>`; }
  if (d.type === 'image'){ const u = await docImage(d); const b = $('#vBody', el); if (!b) return;
    b.innerHTML = u ? `<div class="vimgwrap"><img src="${u}" alt="${esc(d.title || '')}" id="vImg" title="Клік — збільшити">${d.text ? `<div class="letter md" style="font-size:17px;padding:18px 24px">${md(d.text)}</div>` : ''}${foot}</div>` : '<p class="muted">Не вдалося завантажити зображення.</p>';
    const im = $('#vImg', b); if (im) im.addEventListener('click', () => b.classList.toggle('zoom')); b.classList.add('img'); } }

// ---------- нотатки ----------
ACT.newNote = d => d.about ? editNote(null, true, {loc: null, day: null, about: d.about}) : editNote(null, false, Object.assign(d.free ? {loc: null, day: null} : {loc: d.loc || T.sel || null}, d.char ? {char: d.char} : {}));
ACT.editNote = d => { const n = (d.priv ? T.mine : T.notes)[d.id]; if (n && !myNote(n)) return toast('Це нотатка іншого персонажа'); editNote(d.id, !!d.priv); };
ACT.delNote = async d => { const n = (d.priv ? T.mine : T.notes)[d.id]; if (n && !myNote(n) && !isDM()) return toast('Це нотатка іншого персонажа'); if (!(await confirmDialog(((d.priv ? T.mine : T.notes)[d.id] || {}).letter ? 'Видалити лист?' : 'Видалити нотатку?', 'Видалити', true))) return; const p = d.priv ? `mine/${store.uid}/${d.id}` : `notes/${d.id}`;
  try { await store.remove(roomPath(T.room, p)); } catch (e){ toast('Не вдалося видалити: ' + e.message); } };
function editNote(id, priv, preset){
  const v = V(), src = priv ? T.mine : T.notes, old = id && src[id]; if (id && !old) return;
  const n = old ? Object.assign({}, old) : Object.assign({text: '', loc: null, day: T.day}, preset || {});
  const body = `${n.about ? '' : asCharField(n.char, 'нотатка')}<label class="field"><span>Нотатка</span><textarea id="nT" rows="6" placeholder="Підозри, плани, кого розпитати, що купити…">${esc(n.text)}</textarea></label>
    <label class="field"><span>Місце (необов'язково)</span><select id="nL">${locSelectOptions(v, '— без місця —', n.loc)}</select></label>
    <label class="check"><input type="checkbox" id="nDo" ${n.day != null ? 'checked' : ''}> Прив'язати до дати в грі</label><div class="field" id="nDayBox">${dateInput(v, 'nD', n.day ?? T.day)}</div>
    ${shareRadios(old || priv ? shareOf(n, priv) : n.about ? 'me' : 'dm')}`;
  const ab = n.about && charOf(v, n.about), who = ab ? 'про ' + ab.name : old ? (charOf(v, old.char) || {}).name || old.author : authorName();
  openDialog({title: (old ? 'Нотатка' : 'Нова нотатка') + (who ? ' · ' + who : ''), body,
    buttons: [{label: 'Скасувати'}, {label: 'Зберегти', primary: true, onClick: async dlg => {
      const text = val(dlg, '#nT').trim(); if (!text){ toast('Нотатка порожня'); return false; }
      const share = ($('input[name=nShare]:checked', dlg.el) || {}).value || 'dm', nid = id || newId('m');
      const ch = isDM() && $('#asChar', dlg.el) ? val(dlg, '#asChar') || null : old ? old.char : !isDM() ? T.charId : null, c = ch && charOf(v, ch);
      const rec = {uid: store.uid, author: c ? c.name : isDM() ? 'Майстер' : old ? old.author : authorName(), char: ch || null, about: n.about || null, text, loc: val(dlg, '#nL') || null, day: checked(dlg, '#nDo') ? readDateInput(v, 'nD', dlg.el) : null, created: (old && old.created) || Date.now(), updated: Date.now()};
      for (const k of ['loc', 'day', 'char', 'about']) if (rec[k] == null) delete rec[k];
      try { await saveShared(nid, old ? priv : null, share, rec); } catch (e){ toast('Не вдалося зберегти: ' + e.message); return false; } }}],
    onMount(dlg){ const s = () => { $('#nDayBox', dlg.el).hidden = !checked(dlg, '#nDo'); }; $('#nDo', dlg.el).addEventListener('change', s); s(); } }); }

// ---------- календар ----------
ACT.calendar = () => {
  const C = T.C, cal = clone(calOf(C)); if (!Array.isArray(cal.weekdays)) cal.weekdays = [];
  const rows = () => cal.months.map((m, i) => `<div class="monthrow" data-i="${i}"><input type="text" value="${esc(m.name)}" data-k="name" aria-label="Назва місяця" placeholder="Назва"><input type="text" value="${esc(m.gen || '')}" data-k="gen" aria-label="Родовий відмінок" placeholder="(кого? чого?) — березня"><input type="number" min="1" max="999" value="${m.days}" data-k="days" aria-label="Днів"><button type="button" class="btn solid small" data-del="${i}" title="Прибрати місяць">×</button></div>`).join('');
  const wsOpts = () => cal.weekdays.map((w, i) => `<option value="${i}" ${i === (cal.weekStart | 0) ? 'selected' : ''}>${esc(w)}</option>`).join('');
  const dm = n => { const {y, m, d} = dayToDate(cal, n); return `${d}.${m + 1}.${y}`; };
  const txt = {
    special: () => (cal.special || []).map(s => `${s.d} ${s.name}`).join(', '),
    holidays: () => (cal.holidays || []).map(h => `${h.d}.${h.m + 1} ${h.name}${h.note ? ' — ' + h.note : ''}`).join('\n'),
    moons: () => (cal.moons || []).map(mo => `${mo.name}${mo.gen && mo.gen !== mo.name ? ' (' + mo.gen + ')' : ''}, ${mo.period}, ${dm(mo.full | 0)}`).join('\n'),
  };
  const fill = dlg => { $('#calM', dlg.el).innerHTML = rows(); $('#calW', dlg.el).value = cal.weekdays.join(', '); $('#calWs', dlg.el).innerHTML = wsOpts();
    $('#calE', dlg.el).value = cal.era || ''; $('#calY0', dlg.el).value = calY0(cal); $('#calAE', dlg.el).value = (cal.alt && cal.alt.era) || ''; $('#calAO', dlg.el).value = (cal.alt && cal.alt.offset) || '';
    $('#calSp', dlg.el).value = txt.special(); $('#calH', dlg.el).value = txt.holidays(); $('#calMo', dlg.el).value = txt.moons(); };
  openDialog({title: 'Календар кампанії', wide: true, body: `<p class="hint">Дати зберігаються як номер дня, тож після зміни календаря записи просто покажуться в новій системі.</p>
    <div class="toolrow"><span class="hint" style="margin:0">Взяти готовий:</span><button type="button" class="btn solid small" data-preset="suz">Сюзеренат</button><button type="button" class="btn solid small" data-preset="plain">Звичайний</button></div>
    <div class="monthrow hint" style="margin:0"><span>Місяць</span><span>Родовий відмінок (для дат)</span><span>Днів</span><span></span></div><div id="calM">${rows()}</div>
    <div class="toolrow"><button type="button" class="btn solid small" id="calAdd">+ місяць</button></div>
    <label class="field"><span>Дні тижня через кому (порожньо — без тижнів)</span><input type="text" id="calW" value="${esc(cal.weekdays.join(', '))}"></label>
    <div class="row"><label class="field"><span>Дні місяця поза тижнем</span><input type="text" id="calSp" value="${esc(txt.special())}" placeholder="15 Середмісяць, 30 Кінцемісяць"></label><label class="field"><span>Перший звичайний день 1-го року — це</span><select id="calWs">${wsOpts()}</select></label></div>
    <div class="row"><label class="field"><span>Позначка ери</span><input type="text" id="calE" value="${esc(cal.era || '')}" placeholder="ЕР, р.…"></label><label class="field"><span>Лік починається з року</span><input type="number" id="calY0" value="${calY0(cal)}"></label></div>
    <div class="row"><label class="field"><span>Другий лік років (необов'язково)</span><input type="text" id="calAE" value="${esc((cal.alt && cal.alt.era) || '')}" placeholder="ДЧ"></label><label class="field"><span>…більший на (років)</span><input type="number" id="calAO" value="${esc((cal.alt && cal.alt.offset) || '')}" placeholder="1847"></label></div>
    <label class="field"><span>Свята — по одному в рядку: день.місяць Назва — примітка</span><textarea id="calH" rows="6" placeholder="15.1 День Єдності — проголошення Нового Сюзеренату">${esc(txt.holidays())}</textarea></label>
    <label class="field"><span>Місяці на небі — по одному в рядку: Назва (родовий), період у днях, дата якоїсь повні д.м.р</span><textarea id="calMo" rows="2" placeholder="Лунаріс (Лунаріса), 30, 15.1.0">${esc(txt.moons())}</textarea></label>`,
    buttons: [{label: 'Скасувати'}, {label: 'Зберегти', primary: true, onClick: dlg => { const err = read(dlg); if (err){ toast(err); return false; } if (!cal.months.length){ toast('Потрібен хоча б один місяць'); return false; } C.calendar = cal; changed(); }}],
    onMount(dlg){ const box = $('#calM', dlg.el);
      box.addEventListener('click', e => { const b = e.target.closest('[data-del]'); if (!b) return; readMonths(dlg); cal.months.splice(+b.dataset.del, 1); box.innerHTML = rows(); });
      $('#calAdd', dlg.el).addEventListener('click', () => { readMonths(dlg); cal.months.push({name: 'Місяць ' + (cal.months.length + 1), gen: '', days: 30}); box.innerHTML = rows(); });
      $$('[data-preset]', dlg.el).forEach(b => b.addEventListener('click', () => { for (const k of Object.keys(cal)) delete cal[k]; Object.assign(cal, clone(b.dataset.preset === 'suz' ? SUZERAIN_CALENDAR : PLAIN_CALENDAR)); fill(dlg); }));
      $('#calW', dlg.el).addEventListener('change', () => { readMonths(dlg); $('#calWs', dlg.el).innerHTML = wsOpts(); }); } });
  function readMonths(dlg){ cal.months = $$('.monthrow[data-i]', dlg.el).map(r => ({name: $('[data-k=name]', r).value.trim() || 'Місяць', gen: $('[data-k=gen]', r).value.trim(), days: Math.max(1, Math.min(999, parseInt($('[data-k=days]', r).value, 10) || 30))}));
    cal.months.forEach(m => { if (!m.gen) delete m.gen; });
    cal.weekdays = $('#calW', dlg.el).value.split(',').map(s => s.trim()).filter(Boolean); }
  function read(dlg){ readMonths(dlg);
    const ws = $('#calWs', dlg.el); cal.weekStart = ws && ws.value !== '' ? Math.min(+ws.value, Math.max(0, cal.weekdays.length - 1)) : 0;
    cal.era = $('#calE', dlg.el).value.trim();
    const y0 = parseInt($('#calY0', dlg.el).value, 10); if (isFinite(y0) && y0 !== 1) cal.firstYear = y0; else delete cal.firstYear;
    const ae = $('#calAE', dlg.el).value.trim(); if (ae) cal.alt = {era: ae, offset: parseInt($('#calAO', dlg.el).value, 10) || 0}; else delete cal.alt;
    cal.special = $('#calSp', dlg.el).value.split(',').map(s => s.trim().match(/^(\d+)\s+(.+)$/)).filter(Boolean).map(m => ({d: +m[1], name: m[2].trim()}));
    if (!cal.special.length) delete cal.special;
    const hol = [];
    for (const ln of $('#calH', dlg.el).value.split('\n').map(s => s.trim()).filter(Boolean)){
      const m = ln.match(/^(\d+)\.(\d+)\s+(.+?)(?:\s+[—–-]\s+(.+))?$/); if (!m) return 'Не зрозумів рядок свята: «' + ln + '»';
      const mi = +m[2] - 1; if (mi < 0 || mi >= cal.months.length) return 'Немає місяця №' + m[2] + ': «' + ln + '»';
      hol.push(Object.assign({m: mi, d: +m[1], name: m[3].trim()}, m[4] ? {note: m[4].trim()} : {})); }
    if (hol.length) cal.holidays = hol; else delete cal.holidays;
    const moons = [];
    for (const ln of $('#calMo', dlg.el).value.split('\n').map(s => s.trim()).filter(Boolean)){
      const m = ln.match(/^([^,(]+?)\s*(?:\(([^)]+)\))?\s*,\s*(\d+)\s*,\s*(\d+)\.(\d+)\.(-?\d+)$/); if (!m) return 'Не зрозумів рядок місяця: «' + ln + '»';
      const mi = +m[5] - 1; if (mi < 0 || mi >= cal.months.length) return 'Немає місяця №' + m[5] + ': «' + ln + '»';
      moons.push(Object.assign({name: m[1].trim(), period: Math.max(1, +m[3]), full: dateToDay(cal, +m[6], mi, Math.min(+m[4], mDays(cal.months[mi])))}, m[2] ? {gen: m[2].trim()} : {})); }
    if (moons.length) cal.moons = moons; else delete cal.moons;
    return null; } };

// ---------- імпорт мапи ----------
function editorLibrary(){ try { const l = JSON.parse(localStorage.getItem('suzerain-maps-v1:index') || '[]'); return Array.isArray(l) ? l.slice().sort((a, b) => (b.updated || 0) - (a.updated || 0)) : []; } catch (e){ return []; } }
ACT.importMap = () => {
  const C = T.C, cur = C.mapSrc && C.mapSrc.lib, lib = editorLibrary().sort((a, b) => (b.id === cur) - (a.id === cur)); let picked = null, pickedLib = null;
  const body = `${C.map ? '<p class="hint">Мапу буде замінено новою версією. Видимість, описи, записи й маршрути прив\'язані до id елементів — редактор їх не змінює, тож усе збережеться для того, що лишилося на мапі.</p>' : ''}
    <h4 class="hint" style="margin:6px 0">З редактора в цьому браузері</h4>
    ${lib.length ? lib.map(m => { let th = ''; try { th = localStorage.getItem('suzerain-maps-v1:thumb:' + m.id) || ''; } catch (e){} return `<button type="button" class="pickrow" data-lib="${esc(m.id)}">${th ? `<img src="${esc(th)}" alt="">` : '<img alt="">'}<span class="grow" data-noi18n>${esc(m.name || 'Без назви')}${m.id === cur ? ' <b class="sec">← поточна</b>' : ''}<small>${m.W || '?'}×${m.H || '?'}${m.updated ? ' · ' + esc(fmtReal(m.updated)) : ''}</small></span></button>`; }).join('')
      : `<p class="hint">Не знайдено. Мапи редактора видно тут, коли редактор і трекер відкриті з одного сайту (обидва на olshenua.github.io). Інакше збережи мапу в редакторі кнопкою «Зберегти» (.json) і вибери файл.</p>`}
    <h4 class="hint" style="margin:12px 0 6px">Інші джерела</h4>
    <button type="button" class="pickrow" data-src="file">📄 <span class="grow">Файл .json з редактора…</span></button>
    <button type="button" class="pickrow" data-src="example">🗺 <span class="grow">Північний Крайтрен<small>приклад із редактора</small></span></button>
    <p class="hint" id="imSel" style="color:var(--text)"></p>
    ${C.map ? `<label class="check"><input type="checkbox" id="imNew" checked> Нове на мапі (чого не було в попередній версії) — одразу сховати від гравців</label>` : `<label class="check"><input type="checkbox" id="imHide" checked> Сховати від гравців усе, крім природи й води — відкриватимеш місця поступово</label>`}`;
  openDialog({title: C.map ? 'Оновити мапу' : 'Завантажити мапу', body, wide: true, noFocus: true,
    buttons: [{label: 'Скасувати'}, {label: C.map ? 'Оновити' : 'Завантажити', primary: true, onClick: dlg => { if (!picked){ toast('Вибери мапу'); return false; }
      applyImportedMap(picked, {hideAll: checked(dlg, '#imHide'), hideNew: checked(dlg, '#imNew')}, pickedLib); }}],
    onMount(dlg){ const mark = (btn, m, label) => { picked = m; pickedLib = btn.dataset.lib || null; $$('.pickrow', dlg.el).forEach(b => b.classList.toggle('on', b === btn)); $('#imSel', dlg.el).textContent = 'Вибрано: ' + label + ` (${m.W}×${m.H}, фігур: ${m.shapes.length})`; };
      dlg.el.addEventListener('click', async e => { const b = e.target.closest('.pickrow'); if (!b) return;
        try {
          if (b.dataset.lib){ const m = JSON.parse(localStorage.getItem('suzerain-maps-v1:map:' + b.dataset.lib)); normalizeMap(m); mark(b, m, m.name || 'мапа з редактора'); }
          else if (b.dataset.src === 'file'){ const f = await pickFile('.json,application/json'); if (!f) return; const m = JSON.parse(await f.text()); normalizeMap(m); if (!m.name) m.name = f.name.replace(/\.json$/i, ''); mark(b, m, m.name); }
          else if (b.dataset.src === 'example'){ const r = await fetch('maps/kraitren-north-start.json'); const m = await r.json(); normalizeMap(m); m.name = 'Північний Крайтрен'; mark(b, m, m.name); }
        } catch (er){ console.error(er); toast('Не вдалося прочитати мапу: ' + er.message); } }); } }); };
const LIB_KEY = id => 'suzerain-maps-v1:map:' + id;
const mapIds = m => new Set([].concat((m && m.shapes) || [], (m && m.stamps) || [], (m && m.texts) || []).map(x => x.id));
// Місця, до яких щось прив'язано: опис, записи, роздатки, маршрут, знання, статус, нотатки.
function usedLocIds(C){ const s = new Set(); for (const id in C.locs || {}) if (hasLocInfo(C, id)) s.add(id);
  for (const en of C.entries) for (const x of en.locs || []) s.add(x); for (const l of C.lore) for (const x of l.locs || []) s.add(x);
  for (const a of [C.docs, C.track, C.status]) for (const o of a) if (o.loc) s.add(o.loc);
  for (const k in T.notes || {}){ const n = T.notes[k]; if (n && n.loc) s.add(n.loc); } for (const k in T.mine || {}){ const n = T.mine[k]; if (n && n.loc) s.add(n.loc); } return s; }
// Точка, де стояв елемент мапи (для мітки на його місці).
function elPoint(e){ const o = e.o; if (e.t === 'text') return [o.x + (o.w || 0) / 2, o.y + (o.h || 0) / 2]; if (e.t !== 'shape') return [o.x, o.y];
  if (o.shape === 'ellipse') return [o.cx, o.cy]; const p = o.pts || []; if (!p.length) return [0, 0];
  if (o.shape === 'line') return p[Math.floor(p.length / 2)]; return [p.reduce((a, q) => a + q[0], 0) / p.length, p.reduce((a, q) => a + q[1], 0) / p.length]; }
function applyImportedMap(m, o, lib){
  const C = T.C, prev = C.map, prevIds = prev ? mapIds(prev) : null, newIds = mapIds(m), used = usedLocIds(C), kept = [];
  // зникло з мапи, але до місця щось прив'язано — лишаємо міткою трекера з тим самим id, тож усі зв'язки цілі
  if (prev) for (const id of prevIds) if (!newIds.has(id) && used.has(id) && !C.pins.some(p => p.id === id)){ const e = elById(C, id); if (!e) continue;
    const [x, y] = elPoint(e), name = elName(C, id);
    C.pins.push({id, x: Math.round(x), y: Math.round(y), type: e.t === 'stamp' && STAMPS[e.o.type] && e.o.type !== 'compass' ? e.o.type : 'poi', size: e.t === 'stamp' ? Math.round(e.o.size || 30) : 30, label: e.o.label || ((C.locs[id] || {}).title ? '' : name), hidden: elHidden(C, id)});
    delete C.vis[id]; kept.push(name); }
  // мітки, які тепер є на мапі (передані в редактор), стають елементами мапи
  const absorbed = C.pins.filter(p => newIds.has(p.id));
  C.pins = C.pins.filter(p => !newIds.has(p.id)); C.map = m;
  for (const p of absorbed) if (p.hidden) C.vis[p.id] = {hidden: true};
  for (const id in C.vis) if (!elById(C, id)) delete C.vis[id];
  const was = new Set([...(prevIds || []), ...absorbed.map(p => p.id)]);
  for (const e of visItems()){ if (e.t === 'pin' || isNatureEl(e)) continue; if (o.hideAll || (o.hideNew && prev && !was.has(e.o.id))) setElHidden(C, e.o.id, true); }
  if (lib !== undefined){ const ent = editorLibrary().find(x => x.id === lib); C.mapSrc = lib && ent ? {lib, updated: ent.updated || Date.now()} : null; }
  MV.auto = true; changed();
  const msg = [prev ? 'Мапу оновлено' : 'Мапу завантажено', absorbed.length ? plural(absorbed.length, 'мітка тепер на мапі', 'мітки тепер на мапі', 'міток тепер на мапі') : ''].filter(Boolean).join(' · ');
  if (kept.length) alertDialog('Мапу оновлено', `<p>Цих місць більше немає на мапі редактора, але до них прив'язані записи, нотатки чи опис — тому вони лишилися <b>мітками трекера</b> на тому ж місці:</p><p>${kept.map(esc).join(', ')}</p><p class="hint">Якщо місце видалено навмисно — видали мітку (✎ → Видалити). Якщо випадково — відновлювати в редакторі не треба: «Мітки → редактор» поверне його на мапу з усіма зв'язками.</p>`);
  else toast(msg); }
// Одним кліком: та сама мапа з бібліотеки редактора (той самий сайт).
function editorMapNow(C){ const s = C.mapSrc; if (!s || !s.lib) return null; const e = editorLibrary().find(x => x.id === s.lib); return e ? Object.assign({newer: (e.updated || 0) > (s.updated || 0)}, e) : null; }
ACT.mapFromEditor = () => { const C = T.C, e = editorMapNow(C); if (!e) return ACT.importMap();
  let m; try { m = normalizeMap(JSON.parse(localStorage.getItem(LIB_KEY(e.id)))); } catch (er){ return toast('Не вдалося прочитати мапу редактора: ' + er.message); }
  applyImportedMap(m, {hideNew: true}, e.id); };
// Мітки трекера → штампи мапи в редакторі (з тими самими id: досьє, записи й нотатки лишаються прив'язаними).
ACT.pinsToEditor = async () => { const C = T.C; if (!C.pins.length) return toast('Міток трекера немає');
  const st = C.pins.map(p => { const o = {id: p.id, type: p.type || 'poi', x: Math.round(p.x), y: Math.round(p.y), size: p.size || 30, rot: 0}; const lb = (C.locs[p.id] || {}).title || p.label; if (lb && lb !== 'Нова мітка') o.label = lb; return o; });
  const e = editorMapNow(C); let raw = null; try { raw = e && JSON.parse(localStorage.getItem(LIB_KEY(e.id))); } catch (er){}
  if (raw && Array.isArray(raw.shapes)){
    if (!(await confirmDialog(`Додати ${plural(st.length, 'мітку', 'мітки', 'міток')} як значки на мапу «${e.name || 'Без назви'}» у редакторі? Записи, нотатки й описи лишаться прив'язаними. Відкритий редактор у сусідній вкладці підхопить зміни сам.`, 'Додати'))) return;
    if (!Array.isArray(raw.stamps)) raw.stamps = []; const have = new Set(raw.stamps.map(s => s.id)); for (const s of st) if (!have.has(s.id)) raw.stamps.push(s);
    try { localStorage.setItem(LIB_KEY(e.id), JSON.stringify(raw));
      const idx = JSON.parse(localStorage.getItem('suzerain-maps-v1:index') || '[]'), ie = idx.find(x => x.id === e.id); if (ie){ ie.updated = Date.now(); localStorage.setItem('suzerain-maps-v1:index', JSON.stringify(idx)); } }
    catch (er){ return toast('Не вдалося записати в редактор: ' + er.message); }
    applyImportedMap(normalizeMap(clone(raw)), {}, e.id); return; }
  // мапа не з бібліотеки цього сайту — файл, який відкривають у редакторі
  const m = clone(C.map || {}); m.stamps = (m.stamps || []).filter(s => !st.some(x => x.id === s.id)).concat(st);
  downloadBlob(fileSafe(m.name || C.name) + '.json', new Blob([JSON.stringify(m)], {type: 'application/json'}));
  alertDialog('Мітки → редактор', '<p>Збережено файл мапи разом із мітками трекера. Відкрий його в редакторі («Відкрити файл»), а коли закінчиш — тут «Оновити мапу» → цю мапу з бібліотеки редактора. Мітки стануть значками мапи, і всі зв\'язки збережуться.</p><p class="hint">Наступного разу це буде один клік: трекер запам\'ятає, з якої мапи редактора її завантажено.</p>'); };

// ---------- резервна копія ----------
ACT.exportBackup = async () => { const C = T.C, files = {}; for (const fid of new Set(docFileIds(C.docs))){ const u = await getFile(fid); if (u) files[fid] = u; }
  const out = {suzerainTracker: 1, exported: new Date().toISOString(), room: T.room, campaign: C, files};
  downloadBlob(fileSafe(C.name) + '.campaign.json', new Blob([JSON.stringify(out)], {type: 'application/json'})); toast('Резервну копію збережено'); };
ACT.importBackup = async () => { const f = await pickFile('.json,application/json'); if (!f) return; let o; try { o = JSON.parse(await f.text()); } catch (e){ return toast('Не вдалося прочитати файл'); }
  const C2 = o && o.campaign; if (!C2 || !Array.isArray(C2.entries)) return toast('Це не резервна копія трекера');
  if (!(await confirmDialog(`Замінити всю кампанію «${T.C.name}» вмістом файлу («${C2.name || 'без назви'}»)? Поточні записи, видимість і маршрути буде перезаписано.`, 'Замінити', true))) return;
  for (const fid in o.files || {}){ await store.set(roomPath(T.room, 'dmfiles/' + fid), o.files[fid]); T.files[fid] = o.files[fid]; }
  T.C = migrateCampaign(C2); MV.auto = true; changed(); toast('Кампанію відновлено з файлу'); };

// ---------- підказки ----------
ACT.help = () => alertDialog('Як користуватися', `
  <h4 class="hint">Усім</h4><ul class="md" style="padding-left:1.2em">
  <li>Клік по місцю на мапі — віконце з коротким описом і датами, «📜 Досьє» — усе про місце.</li>
  <li>Таймлайн ліворуч згори: перемикай дату (◀ ▶ — день, ⏮ ⏭ — подія) і дивись, де тоді був загін. Клавіші ← → (з Shift — до події).</li>
  <li>Під ним — персонажі. Клік — аркуш персонажа: його нотатки, а на своєму ще «Швидкі нотатки», які бачиш лише ти. Свого персонажа змінюєш кліком по імені вгорі.</li>
  <li>«📖 Журнал» унизу: Хроніка (усе за сесіями чи днями), Знання від майстра, Роздатки. «Статус» праворуч — стосунки, перешкоди, регіони й переваги загону. Новини виїжджають зі стрілки згори.</li>
  <li>Нотатки може писати кожен, вони підписані персонажем. Хто бачить нотатку, вибирає автор: увесь загін, він і майстер або лише він. Роздатки, знання й статус окремого персонажа бачить лише він.</li>
  <li>Мапу тягни мишкою чи пальцем, масштаб — колесо або два пальці.</li></ul>
  ${isDM() ? `<h4 class="hint">Майстру</h4><ul class="md" style="padding-left:1.2em">
  <li>Око у віконці місця або вкладка «Видимість» — сховати від гравців чи показати. Приховане на твоїй мапі заштриховане фіолетовим. Клавіша H — сховати/показати вибране.</li>
  <li>«Очима гравців» — подивитися мапу й журнал так, як їх бачать гравці.</li>
  <li>Записи журналу прив'язуються до місць, дат, сесій і персонажів. Поле «Таємне» гравці не бачать ніколи.</li>
  <li>Маршрут: вкладка «Загін» → «Маршрут на мапі», або «⚑ Загін тут» у віконці місця. Точка ставиться на дату з таймлайну.</li>
  <li>Мапа малюється в редакторі; «Оновити мапу» у вкладці «Кампанія» зберігає всі прив'язки.</li>
  <li>Знання (вкладка журналу), випуски новин й статус загону додаєш кнопками «+» прямо у відповідних вікнах; зображення — файли з <code>assets/</code>.</li>
  <li>Усе зберігається само. Резервна копія — у вкладці «Кампанія».</li></ul>` : ''}`);
