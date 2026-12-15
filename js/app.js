"use strict";
// Стан застосунку, вхід у кімнату, синхронізація з базою, таймлайн, запуск.
// Майстер редагує T.C → changed() → за 0,7 с flush(): змінені розділи пишуться в rooms/<код>/dm, а derivePublic(T.C) — в pub.
// Гравці підписані на pub і бачать зміни одразу. Нотатки всі пишуть напряму (notes/, mine/<uid>/).

const T = {
  room: null, role: null, name: '', metaName: '', charId: null, quick: {}, news: {open: false, at: null},
  C: null, P: null, pubCache: null, pov: false,
  dmSaved: {}, pubSaved: {}, pubFiles: new Set(), files: {}, view: null, jw: {mode: 'ses', at: null, q: '', tab: 'chron'},
  notes: {}, mine: {}, tasks: {}, hooks: {}, board: {}, boardErr: false, stDay: null, stMinor: false, unsub: [],
  day: 0, sel: null, tab: 'journal', party: 'g1',
  jf: {q: '', ch: '', upto: false}, vf: {q: '', named: false, open: {}}, nf: 'all',
};
const EMPTY_VIEW = migrateCampaign({name: ''});
const isDM = () => T.role === 'dm';
// Гравець бачить особисте лише свого персонажа: роздатки, статус і знання, що стосуються не всього загону, а інших персонажів, сховано.
// (Це фільтр в інтерфейсі: дані pub однакові для всіх гравців.)
let _pv = null;
function playerView(){ const P = T.P, ch = T.charId; if (!P) return EMPTY_VIEW; if (_pv && _pv.P === P && _pv.ch === ch) return _pv.v;
  const n = (P.chars || []).filter(c => !c.hidden).length, ok = l => !Array.isArray(l) || !l.length || l.length >= n || (!!ch && l.includes(ch)),
    own = s => s.levels ? Object.assign({}, s, {levels: ch && s.levels[ch] != null ? {[ch]: s.levels[ch]} : undefined}) : s;   // ставлення — лише до свого персонажа
  const v = Object.assign({}, P, {docs: (P.docs || []).filter(d => ok(d.chars)), status: (P.status || []).filter(s => ok(s.who)).map(own), statusLog: (P.statusLog || []).filter(e => e.snap && ok(e.snap.who)).map(e => e.snap.levels ? Object.assign({}, e, {snap: own(e.snap)}) : e), lore: (P.lore || []).filter(l => !Array.isArray(l.to) || !l.to.length || (!!ch && l.to.includes(ch)))});
  _pv = {P, ch, v}; return v; }
function V(){ if (!isDM()) return playerView(); if (!T.pov) return T.C; return T.pubCache || (T.pubCache = migrateCampaign(derivePublic(T.C))); }
function roomLink(){ return location.origin + location.pathname + '#' + T.room; }
function setStatus(s, err){ const el = $('#status'); el.textContent = s || ''; el.classList.toggle('err', !!err); }

// ================= зміни й збереження =================
let flushTimer = null, flushing = false, flushAgain = false;
function changed(){ T.pubCache = null; if (isDM()){ if (T.C) stTrack(T.C, T.stDay ?? T.C.now ?? 0, T.stMinor); T.stDay = null; T.stMinor = false; scheduleFlush(); } refresh(); }
function scheduleFlush(){ setStatus('Зберігаю…'); clearTimeout(flushTimer); flushTimer = setTimeout(flush, 700); }
async function flush(){
  clearTimeout(flushTimer); flushTimer = null; if (!isDM() || !T.C) return; if (flushing){ flushAgain = true; return; } flushing = true;
  try {
    const R = roomPath(T.room), up = {}, C = T.C;
    for (const k of Object.keys(C)){ const s = JSON.stringify(C[k]); if (s !== T.dmSaved[k]){ up[`${R}/dm/${k}`] = s; T.dmSaved[k] = s; } }
    for (const k of Object.keys(T.dmSaved)) if (!(k in C)){ up[`${R}/dm/${k}`] = null; delete T.dmSaved[k]; }
    const P = derivePublic(C);
    for (const k of Object.keys(P)){ const s = JSON.stringify(P[k]); if (s !== T.pubSaved[k]){ up[`${R}/pub/${k}`] = s; T.pubSaved[k] = s; } }
    for (const k of Object.keys(T.pubSaved)) if (!(k in P)){ up[`${R}/pub/${k}`] = null; delete T.pubSaved[k]; }
    // зображення роздаток публікуються, лише коли роздатка видима гравцям
    const need = new Set(docFileIds(P.docs));
    for (const fid of need) if (!T.pubFiles.has(fid)){ const u = await getFile(fid); if (u){ up[`${R}/pubfiles/${fid}`] = u; T.pubFiles.add(fid); } }
    for (const fid of [...T.pubFiles]) if (!need.has(fid)){ up[`${R}/pubfiles/${fid}`] = null; T.pubFiles.delete(fid); }
    if (C.name !== T.metaName){ up[`${R}/meta/name`] = C.name; T.metaName = C.name; saveSession(); }
    if (Object.keys(up).length) await store.update(up);
    aiSchedule();
    setStatus(store.kind === 'local' ? 'Збережено в цьому браузері' : 'Збережено');
  } catch (e){ console.error(e); setStatus('Не збережено: ' + (e.message || e), true); T.dmSaved = {}; T.pubSaved = {}; T.metaName = ''; }
  finally { flushing = false; if (flushAgain){ flushAgain = false; scheduleFlush(); } } }
window.addEventListener('beforeunload', e => { if (flushTimer){ flush(); e.preventDefault(); e.returnValue = ''; } });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && flushTimer) flush(); });

// дані з бази → стан
function applyDM(val, first){
  val = val || {}; if (first){ T.dmSaved = {}; const C = {}; for (const k in val){ try { C[k] = JSON.parse(val[k]); T.dmSaved[k] = val[k]; } catch (e){ console.warn(k, e); } } T.C = migrateCampaign(C); if (upgradeCalendar(T.C) || !('statusLog' in val)) scheduleFlush(); return; }
  let ch = false; for (const k in val){ if (val[k] === T.dmSaved[k]) continue; try { T.C[k] = JSON.parse(val[k]); T.dmSaved[k] = val[k]; ch = true; } catch (e){} }
  if (ch){ migrateCampaign(T.C); T.pubCache = null; refresh(); } }   // зміни з іншого пристрою майстра
function applyPub(val){
  val = val || {}; const P = Object.assign({}, T.P || {}); let ch = !T.P;
  for (const k in val){ if (val[k] === T.pubSaved[k]) continue; try { P[k] = JSON.parse(val[k]); T.pubSaved[k] = val[k]; ch = true; } catch (e){} }
  for (const k of Object.keys(T.pubSaved)) if (!(k in val)){ delete P[k]; delete T.pubSaved[k]; ch = true; }
  if (!ch) return; const wasNow = T.P ? T.P.now : null; T.P = migrateCampaign(P);
  if (wasNow == null || T.day === wasNow) T.day = T.P.now;
  if (!$('#app').hidden) refresh(); }

// ================= кімната =================
function saveSession(left){ if (!T.room) return; lsSet('session', JSON.stringify({room: T.room, role: T.role, name: T.name, charId: T.charId, campName: V().name, left: !!left})); }
function leaveRoom(){ if (BD.edit) BD.edit.end(); setRuler(false); for (const u of T.unsub) try { u(); } catch (e){} T.unsub = []; T.room = null; T.role = null; T.C = T.P = null; T.pubCache = null; T.sel = null; T.pov = false; MV.mode = 'view'; MV.mapRef = undefined; MV.mapKey = null; }
async function enterRoom(code, role, name, meta, charId){
  leaveRoom(); closeAllViews();
  Object.assign(T, {room: code, role, name: name || (role === 'dm' ? 'Майстер' : 'Гравець'), charId: role === 'dm' ? null : charId || null, quick: {}, news: {open: false, at: null}, files: {}, notes: {}, mine: {}, tasks: {}, hooks: {}, board: {}, boardErr: false, stAt: null, dmSaved: {}, pubSaved: {}, pubFiles: new Set(), metaName: (meta && meta.name) || '', sel: null, pov: false});
  const sub = (path, cb) => new Promise((res, rej) => { let first = true; T.unsub.push(store.on(path, v => { cb(v, first); if (first){ first = false; res(); } }, e => { if (first){ first = false; rej(e); } })); });
  if (role === 'dm'){
    await sub(roomPath(code, 'dm'), (v, first) => applyDM(v, first));
    const pub = (await store.get(roomPath(code, 'pub'))) || {}; T.pubSaved = Object.assign({}, pub);
    try { T.pubFiles = new Set(docFileIds(JSON.parse(pub.docs || '[]'))); } catch (e){ T.pubFiles = new Set(); }
  } else await sub(roomPath(code, 'pub'), v => applyPub(v));
  T.unsub.push(store.on(roomPath(code, 'notes'), v => { T.notes = v || {}; refreshNotes(); }));
  T.unsub.push(store.on(roomPath(code, 'mine/' + store.uid), v => { T.mine = v || {}; refreshNotes(); }));
  T.unsub.push(store.on(roomPath(code, 'tasks'), v => { T.tasks = v || {}; refreshNotes(); }, e => console.warn('tasks', e)));
  T.unsub.push(store.on(roomPath(code, 'hooks'), v => { T.hooks = v || {}; refreshNotes(); }, e => console.warn('hooks', e)));
  subBoard();
  if (T.charId && !charOf(V(), T.charId)) T.charId = null; const c = myChar(); if (c) T.name = c.name;
  writeMember();
  T.party = (V().parties[0] || {}).id; T.day = V().now ?? 0;
  saveSession(); history.replaceState(null, '', '#' + code);
  $('#start').hidden = true; $('#app').hidden = false;
  $('#povBtn').hidden = !isDM(); $('#povBtn').setAttribute('aria-pressed', 'false'); $('#roomBtn').textContent = code;
  setStatus(isDM() ? (store.kind === 'local' ? 'Локальний режим' : '') : '');
  MV.auto = true; renderHud(); mvResize(); refresh(); mvFit();
  if (!isDM() && !T.charId){ T.helpAfterPick = true; setTimeout(() => pickChar(true), 300); } else helpFirstTime(); }

// ================= перемальовування =================
function refresh(){
  if (!T.room) return; const v = V();
  $('#campName').textContent = v.name || ''; document.title = (v.name ? v.name + ' — ' : '') + 'Трекер кампанії';
  mvSetMap(v.map); renderEmpty(); renderHud(); if (dmView()){ renderTabs(); renderTab(); } renderPop(); renderTimeline(); mvDraw(); renderView(); }
addEventListener('storage', e => { if (e.key === 'suzerain-maps-v1:index' && T.C && T.C.mapSrc && isDM() && !$('#app').hidden) refresh(); });
function refreshNotes(){ if (!T.room || $('#app').hidden) return; aiSchedule(); renderChars(); urHud(); if (T.tab === 'notes' && dmView()) renderTab(); renderPop(); mvDraw(); renderView(); }
function renderEmpty(){ const el = $('#emptyMap'), v = V(); if (v.map){ el.hidden = true; return; } el.hidden = false;
  el.innerHTML = isDM() && !T.pov ? `<h2>Мапи ще немає</h2><p>Завантаж мапу з редактора «Сюзерен»: прямо з його бібліотеки в цьому браузері або збережений файл .json.</p><button class="btn primary" data-act="importMap">Завантажити мапу</button>`
    : `<h2>${esc(v.name)}</h2><p>Майстер ще не додав мапу. Журнал, роздатки й нотатки — кнопка «Журнал» унизу.</p>`; }
function setPov(on){ T.pov = !!on; $('#povBtn').setAttribute('aria-pressed', String(T.pov)); if (T.pov && MV.mode !== 'view') setMode('view'); T.pubCache = null; refresh(); renderRuler(); }

// ================= таймлайн =================
function setDay(d){ if (!isFinite(d)) return; T.day = Math.round(d); refresh(); if (MV.mode === 'route') setMode('route'); }
function stepEvent(dir){ const ev = eventDays(V()); const d = dir > 0 ? ev.find(x => x > T.day) : ev.slice().reverse().find(x => x < T.day); if (d != null) setDay(d); else toast(dir > 0 ? 'Далі подій немає' : 'Раніше подій немає'); }
function tlRange(){ const v = V(), ev = eventDays(v), now = v.now ?? 0; let lo = Math.min(now, T.day, ev.length ? ev[0] : now), hi = Math.max(now, T.day, ev.length ? ev[ev.length - 1] : now); if (hi - lo < 14) lo = hi - 14; return [lo, hi]; }
function tlWhere(){ const v = V(); return (v.parties || []).map(p => { const at = partyAt(v, p.id, T.day); return at ? `${p.name}: ${pointName(v, at)}` : ''; }).filter(Boolean).join(' · '); }
function tlSub(){ const v = V(), now = v.now ?? 0, rel = T.day === now ? 'сьогодні в грі' : T.day < now ? daysBetween(T.day, now) + ' тому' : 'через ' + daysBetween(T.day, now);
  return [dayNote(v, T.day), rel].filter(Boolean).join(' · '); }
function tlText(){ const v = V(); $('#tlD').textContent = fmtDay(v, T.day); $('#tlS').textContent = tlSub(); $('#tlB').title = fmtDayLong(v, T.day) + '\n\nКлік — календар року'; }
function renderTimeline(){
  const v = V(), [lo, hi] = tlRange(), ev = eventDays(v), pct = d => ((d - lo) / Math.max(1, hi - lo) * 100).toFixed(2), now = v.now ?? 0;
  $('#timeline').innerHTML = `<div class="tl-row"><button class="btn" data-act="tlStep" data-k="-ev" title="Попередня подія (Shift+←)">⏮</button><button class="btn" data-act="tlStep" data-k="-1" title="Попередній день (←)">◀</button>
    <button class="tl-date" id="tlB" data-act="tlPick" title="${esc(fmtDayLong(v, T.day))}&#10;&#10;Клік — календар року"><span id="tlD">${esc(fmtDay(v, T.day))}</span><small id="tlS">${esc(tlSub())}</small></button>
    <button class="btn" data-act="tlStep" data-k="1" title="Наступний день (→)">▶</button><button class="btn" data-act="tlStep" data-k="ev" title="Наступна подія (Shift+→)">⏭</button></div>
    <div class="tl-track"><div class="tl-ticks">${ev.map(d => `<i style="left:${pct(d)}%"></i>`).join('')}<i class="now" style="left:${pct(now)}%" title="Сьогодні в грі"></i></div><input type="range" id="tlRange" min="${lo}" max="${hi}" step="1" value="${T.day}" aria-label="Дата в грі"></div>
    <div class="tl-row tl-foot"><span class="tl-where" id="tlW" title="${esc(tlWhere())}">${esc(tlWhere())}</span>
    ${T.day !== now ? `<button class="btn solid small" data-act="tlNow" title="Повернутися до «сьогодні» в грі">Сьогодні</button>${isDM() && !T.pov ? `<button class="btn solid small" data-act="setNow" data-from="tl" title="Зробити цю дату «сьогоднішньою» для всіх">Зробити сьогодні</button>` : ''}` : ''}</div>`;
  const r = $('#tlRange'); let t = null;
  r.addEventListener('input', () => { T.day = +r.value; tlText(); const w = tlWhere(); $('#tlW').textContent = w; mvDraw(); clearTimeout(t); t = setTimeout(() => { renderPop(); if (dmView() && T.tab !== 'vis' && T.tab !== 'camp') renderTab(); }, 120); });
  r.addEventListener('change', () => setDay(+r.value)); }
ACT.tlStep = d => { const k = d.k; if (k === 'ev' || k === '-ev') stepEvent(k === 'ev' ? 1 : -1); else setDay(T.day + (+k)); };
ACT.tlNow = () => setDay(V().now ?? 0);
ACT.tlPick = () => openYearCal();   // календар року — js/yearcal.js

// ================= стартовий екран =================
function openStart(prefill, msg){
  $('#app').hidden = true; const s = $('#start'), sess = lsJSON('session', null), code = prefill || '';
  s.innerHTML = `<div class="inner">
    <h1>Сюзерен · Трекер Кампанії</h1><p class="sub">Спільна мапа, журнал пригод, роздатки й нотатки — для майстра і гравців.</p>
    ${sess && sess.room ? `<div class="box resume"><div class="grow"><b style="font:400 20px Kurale,serif" data-noi18n>${esc(sess.campName || sess.room)}</b><div class="muted">кімната ${esc(sess.room)} · ${sess.role === 'dm' ? 'майстер' : 'гравець «' + esc(sess.name || '') + '»'}</div></div><button class="btn primary" data-act="resume">Продовжити</button></div>` : ''}
    ${msg ? `<p class="err" style="text-align:center">${esc(msg)}</p>` : ''}
    <div class="cols">
      <form class="box" id="fPlayer" autocomplete="off"><h2>Я гравець</h2><p>Введи код кімнати від майстра — і все, без реєстрації. Свого персонажа вибереш усередині.</p>
        <label class="field"><span>Код кімнати</span><input type="text" class="codein" id="pCode" value="${esc(code)}" spellcheck="false" autocapitalize="characters" placeholder="Напр.: K7QX2M"></label>
        <button class="btn primary" type="submit">Увійти</button><p class="err" id="pErr"></p></form>
      <form class="box" id="fDM"><h2>Я майстер</h2><p>Увійти у свою кампанію з будь-якого пристрою.</p>
        <label class="field"><span>Код кімнати</span><input type="text" class="codein" id="dCode" value="${esc(sess && sess.role === 'dm' ? sess.room : code)}" spellcheck="false" autocapitalize="characters" autocomplete="username"></label>
        <label class="field"><span>Пароль майстра</span><input type="password" id="dPass" autocomplete="current-password"></label>
        <button class="btn primary" type="submit">Увійти як майстер</button><p class="err" id="dErr"></p>
        <p style="margin:6px 0 0"><button class="link" type="button" id="showNew">Створити нову кампанію</button></p></form>
    </div>
    <form class="box" id="fNew" hidden style="margin-top:14px"><h2>Нова кампанія</h2><p>Ти станеш її майстром. Пароль потрібен, щоб заходити як майстер з інших пристроїв, — запам'ятай його, відновити не вийде.</p>
      <div class="row"><label class="field"><span>Назва кампанії</span><input type="text" id="nName" placeholder="Уже не ви" maxlength="80"></label><label class="field"><span>Код кімнати (його скажеш гравцям)</span><input type="text" class="codein" id="nCode" value="${genCode()}" spellcheck="false"></label></div>
      <div class="row"><label class="field"><span>Пароль майстра</span><input type="password" id="nPass" autocomplete="new-password"></label><label class="field"><span>Ще раз</span><input type="password" id="nPass2" autocomplete="new-password"></label></div>
      <button class="btn primary" type="submit" style="width:auto">Створити кампанію</button><p class="err" id="nErr"></p></form>
    <p class="modeinfo">${store && store.kind === 'firebase' ? 'Кампанії зберігаються у Firebase: майстер і гравці бачать зміни одразу, з будь-якого пристрою.' : '<b>Локальний режим.</b> Кімнати існують лише в цьому браузері — щоб спробувати. Для гри з друзями підключи Firebase (SETUP.md у репозиторії).'}</p>
    <p class="modeinfo">Мапи малюються в <a href="${esc(TRACKER_CONFIG.editorUrl)}" target="_blank" rel="noopener">редакторі «Сюзерен»</a>.</p></div>`;
  s.hidden = false;
  const busy = async (form, errEl, fn) => { const b = $('button[type=submit]', form); b.disabled = true; $(errEl).textContent = ''; try { await fn(); } catch (e){ console.warn(e); $(errEl).textContent = e.message || String(e); } finally { b.disabled = false; } };
  $('#fPlayer').addEventListener('submit', e => { e.preventDefault(); busy(e.target, '#pErr', async () => { const code = normCode($('#pCode').value);
    if (!code) throw new Error('Введи код кімнати');
    const meta = await roomMeta(code); if (!meta) throw new Error('Кімнату «' + code + '» не знайдено. Перевір код.');
    const s = lsJSON('session', null), same = s && s.room === code && s.role === 'player'; await enterRoom(code, 'player', same ? s.name : lsGet('name') || '', meta, same ? s.charId : null); }); });
  $('#fDM').addEventListener('submit', e => { e.preventDefault(); busy(e.target, '#dErr', async () => { const code = normCode($('#dCode').value), pass = $('#dPass').value;
    if (!code) throw new Error('Введи код кімнати'); const meta = await roomMeta(code); if (!meta) throw new Error('Кімнату «' + code + '» не знайдено.');
    if (!(await claimDM(code, pass))) throw new Error('Невірний пароль майстра'); await enterRoom(code, 'dm', 'Майстер', meta); }); });
  $('#showNew').addEventListener('click', () => { $('#fNew').hidden = false; $('#nName').focus(); $('#fNew').scrollIntoView({behavior: 'smooth', block: 'nearest'}); });
  $('#fNew').addEventListener('submit', e => { e.preventDefault(); busy(e.target, '#nErr', async () => { const name = $('#nName').value.trim(), code = normCode($('#nCode').value), p1 = $('#nPass').value, p2 = $('#nPass2').value;
    if (!name) throw new Error('Як називається кампанія?'); if (code.length < 4) throw new Error('Код — щонайменше 4 символи (латиниця й цифри)');
    if (p1.length < 6) throw new Error('Пароль — щонайменше 6 символів'); if (p1 !== p2) throw new Error('Паролі не збігаються');
    if (await roomMeta(code)) throw new Error('Кімната з таким кодом уже є — вибери інший код');
    const C = newCampaign(name); await createRoom(code, p1, C); await enterRoom(code, 'dm', 'Майстер', {name}); toast('Кампанію створено. Код для гравців: ' + code, 5000); }); });
  for (const id of ['pCode', 'dCode', 'nCode']) $('#' + id).addEventListener('input', e => { const p = e.target.selectionStart, v = normCode(e.target.value); if (v !== e.target.value){ e.target.value = v; try { e.target.setSelectionRange(p, p); } catch (er){} } });
  setTimeout(() => { const f = code ? $('#fPlayer button[type=submit]') : $('#pCode'); if (f) f.focus(); }, 50); }
async function resumeSession(sess, silent){
  try {
    if (sess.role === 'dm'){ if (await amIDM(sess.room)){ const meta = await roomMeta(sess.room); await enterRoom(sess.room, 'dm', 'Майстер', meta); return true; }
      if (!silent){ openStart(sess.room, 'Цей пристрій більше не має прав майстра — введи пароль ще раз.'); $('#dCode').value = sess.room; $('#dPass').focus(); } return false; }
    const meta = await roomMeta(sess.room); if (!meta){ if (!silent) openStart(sess.room, 'Кімнату не знайдено.'); return false; }
    await enterRoom(sess.room, 'player', sess.name, meta, sess.charId); return true;
  } catch (e){ console.error(e); if (!silent) openStart(sess.room, 'Не вдалося увійти: ' + (e.message || e)); return false; } }
ACT.resume = () => { const s = lsJSON('session', null); if (s) resumeSession(s, false); };

// ================= запуск =================
function bindUI(){
  $('#povBtn').addEventListener('click', () => setPov(!T.pov));
  $('#roomBtn').addEventListener('click', () => ACT.copyLink());
  $('#helpBtn').addEventListener('click', () => ACT.help());
  $('#leaveBtn').addEventListener('click', async () => { if (flushTimer) await flush(); saveSession(true); const code = T.room; leaveRoom(); history.replaceState(null, '', location.pathname); openStart(code); });
  $('#sideBtn').addEventListener('click', () => $('#side').classList.toggle('open')); $('#sideX').addEventListener('click', () => $('#side').classList.remove('open'));
  window.addEventListener('storeconn', () => { if (store.kind === 'firebase' && T.room) setStatus(store.online ? '' : 'Немає з\'єднання — зміни збережуться, коли воно повернеться', !store.online); });
  window.addEventListener('hashchange', () => { const c = normCode(location.hash.slice(1)); if (c && c !== T.room){ if (flushTimer) flush(); leaveRoom(); openStart(c); } });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape'){ if (openDialogs.length){ openDialogs[openDialogs.length - 1].close(); return; } if (T.news.open){ ACT.newsToggle(); return; } if (!$('#viewer').hidden){ ACT.closeViewer(); return; } }
    if (e.target.closest && e.target.closest('input, textarea, select, [contenteditable]')) return;
    if (openDialogs.length || !$('#viewer').hidden || !T.room) return;
    if (e.key === 'Escape'){ if (RL.on) setRuler(false); else if (MV.mode !== 'view'){ setMode('view'); renderTab(); } else if (T.sel) selectLoc(null); else $('#side').classList.remove('open'); }
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight'){ const dir = e.key === 'ArrowLeft' ? -1 : 1; if (e.shiftKey) stepEvent(dir); else setDay(T.day + dir); e.preventDefault(); }
    else if ((e.code === 'KeyH') && dmView() && T.sel && !e.ctrlKey && !e.metaKey){ ACT.toggleHidden({id: T.sel}); }
    else if (e.key === '+' || e.key === '='){ mvZoomBy(1.3); } else if (e.key === '-'){ mvZoomBy(1 / 1.3); } else if (e.key === '0'){ mvFit(); } });
}
async function boot(){
  bindUI(); mvInit(); bindLook(); bindRuler();
  if (SHOT){ setupShot(SHOT); return; }
  try { await initStore(); }
  catch (e){ console.error(e); openStart('', 'Не вдалося підключитися до сховища: ' + (e.message || e)); return; }
  const code = normCode(location.hash.slice(1)), sess = lsJSON('session', null);
  if (sess && sess.room && !sess.left && (!code || code === sess.room) && await resumeSession(sess, true)) return;
  openStart(code || '');
}
boot();
