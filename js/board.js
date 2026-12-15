"use strict";
// Дошка розслідувань (кнопка «🔎 Розслідування» біля журналу, вікно {t:'board'}): спільна для загону й майстра, усі правлять одночасно.
// rooms/<код>/board: i/<id> — картки, l/<id> — нитки, s/<id> — малюнки. Пишуть майстер і members/ — по полях (i/<id>/x), тож двоє можуть
// водночас рухати й підписувати одну картку. Наживо: subBoard → T.board → bdRender (оновлює лише змінене).
//   картка: {t:'hook'|'status'|'doc'|'lore'|'note'|'text', x, y, w, z, by, char, uid, created, done, c /* колір */, fs /* кегль */, text, ref, …}
//     hook — ref на зачіпку (назва й текст живі, title — запас, якщо її приберуть); status — знімок на дату: day, kind, rt, title, text, lv, lvp;
//     doc, lore — ref + title; note — папірець, text — напис без тла.
//   нитка: {a, b, c, label}; малюнок: {k:'pen', p:'x,y x,y…'} | {k:'oval', x, y, w, h} + c, dx, dy (зсув).
// Координати — одиниці дошки (1 = 1px за масштабу 1). Вигляд (BD.x, y, s) — у кожного свій.
const BD = {el: null, x: 0, y: 0, s: 1, ready: false, tool: 'sel', color: '#8a1c1c', sel: new Set(), from: null, pos: new Map(), drag: null, edit: null, undo: [], open: new Set(), ptr: new Map(), key: new Map(), tray: {open: null, tab: 'hook', q: '', day: null}};
const BD_RED = '#8a1c1c', BD_INK = '#2a1b0e';
const BD_COLORS = [[BD_RED, 'червоний'], ['#1f4e8a', 'синій'], ['#2f6b2a', 'зелений'], ['#b8860b', 'жовтий'], [BD_INK, 'чорний']];
const BD_TOOLS = [['sel', '➤', 'Вибір', 'Рухати картки й дошку (V)'], ['link', '🧵', 'Нитка', 'З\'єднати дві картки: клікни одну, потім другу, або протягни (L)'], ['note', '🗒', 'Папірець', 'Приколоти папірець з нотаткою (N)'],
  ['text', 'Т', 'Напис', 'Писати просто на дошці (T)'], ['pen', '✎', 'Олівець', 'Малювати від руки (P)'], ['oval', '◯', 'Обвести', 'Обвести овалом (O)']];
const BD_W = {hook: 210, status: 230, doc: 180, lore: 210, note: 180, text: 240};
const BD_ICON = {hook: '🪝', status: '⚖', doc: '📜', lore: '📖'}, BD_NAME = {hook: 'Зачіпка', status: 'Статус', doc: 'Роздатка', lore: 'Знання'};
const bdI = () => (T.board && T.board.i) || {}, bdL = () => (T.board && T.board.l) || {}, bdS = () => (T.board && T.board.s) || {};
const bdOk = it => !!it && typeof it === 'object' && !!BD_W[it.t] && isFinite(it.x) && isFinite(it.y);   // уламок видаленої картки (чужий запис навздогін) — не картка
const bdTxt = it => it.t === 'note' || it.t === 'text';
// Що можна прикріпити: майстер теж бере з публічної версії, щоб таємне не потрапило на спільну дошку.
const bdView = () => isDM() ? (T.pubCache || (T.pubCache = migrateCampaign(derivePublic(T.C)))) : V();
const bdR = Math.round, bdSmall = () => matchMedia('(max-width:860px)').matches;
const bdNode = id => $(`[data-b="${CSS.escape(id)}"]`, BD.el);

// ---------- дані ----------
function subBoard(){ T.boardErr = false; BD.ready = false; BD.undo = []; BD.open.clear(); if (T.boardUn) try { T.boardUn(); } catch (e){}
  T.boardUn = store.on(roomPath(T.room, 'board'), v => { T.boardErr = false; T.board = v || {}; aiSchedule(); bdRender(); }, e => { console.warn('board', e); T.boardErr = true; bdRender(); });
  T.unsub.push(T.boardUn); }
// map: {'i/<id>/x': 5, 'l/<id>': {…}, 's/<id>': null}. Одразу на екрані; зворотні зміни — у стос «скасувати» (inv — свої, noUndo — не записувати).
async function bdWrite(map, o){ o = o || {}; if (T.boardErr){ toast(RULES_MSG, 6000); return; } const inv = {}, tree = clone(T.board) || {}, up = {};
  for (const k in map){ const p = k.split('/'); if (p.length > 2 && !treeGet(T.board, p.slice(0, 2))) continue;   // картку щойно прибрав хтось інший
    inv[k] = clone(treeGet(tree, p)); treeSet(tree, p, map[k]); up[roomPath(T.room, 'board/' + k)] = map[k] ?? null; }
  T.board = tree; BD.ready = true; if (!o.noUndo){ BD.undo.push(o.inv || inv); if (BD.undo.length > 60) BD.undo.shift(); }
  bdRender(); if (!Object.keys(up).length) return;
  try { await store.update(up); } catch (e){ console.error(e); toast(isPerm(e) ? RULES_MSG : 'Не вдалося зберегти на дошці: ' + (e.message || e), 6000); } }
function bdUndo(){ let inv; while ((inv = BD.undo.pop())){ const m = {}; for (const k in inv){ const p = k.split('/'); if (p.length > 2 && !treeGet(T.board, p.slice(0, 2))) continue; m[k] = inv[k]; }
    if (Object.keys(m).length){ bdWrite(m, {noUndo: true}); return; } } toast('Скасовувати нічого'); }
const bdSign = () => { const o = {uid: store.uid, by: authorName(), created: Date.now()}; if (!isDM() && T.charId) o.char = T.charId; return o; };
const bdTop = () => Math.max(0, ...Object.values(bdI()).map(i => +i.z || 0)) + 1;
function bdAdd(it, pt){ const id = newId('b'), w = BD_W[it.t]; let x, y;
  if (pt){ x = pt[0] - w / 2; y = pt[1] - 14; }
  else { [x, y] = bdCenter(); x -= w / 2; for (let n = 0; n < 40 && Object.values(bdI()).some(o => Math.abs(o.x - x) < 24 && Math.abs(o.y - y) < 24); n++){ x += 28; y += 28; } }
  for (const k in it) if (it[k] == null || it[k] === '') delete it[k];
  bdWrite({['i/' + id]: Object.assign({x: bdR(x), y: bdR(y), w, z: bdTop()}, it, bdSign())}); bdSelect([id]); return id; }
function bdRemove(ids){ const m = {}; for (const id of ids){ if (bdI()[id]){ m['i/' + id] = null; for (const l in bdL()) if (bdL()[l].a === id || bdL()[l].b === id) m['l/' + l] = null; } if (bdL()[id]) m['l/' + id] = null; if (bdS()[id]) m['s/' + id] = null; }
  BD.sel.clear(); if (Object.keys(m).length) bdWrite(m); }
function bdLink(a, b){ if (!a || !b || a === b) return; if (Object.values(bdL()).some(l => (l.a === a && l.b === b) || (l.a === b && l.b === a))){ toast('Ці картки вже з\'єднано'); return; }
  bdWrite({['l/' + newId('b')]: Object.assign({a, b, c: BD.color}, bdSign())}); }
// готові картки з журналу й статусу
const bdMake = {
  hook(id){ const h = hookOf(bdView(), id); return h && {t: 'hook', ref: id, title: h.title || (h.text || '').slice(0, 80) || 'Зачіпка'}; },
  status(id, day){ const v = bdView(), s = statusAt(v, day).find(x => x.id === id); if (!s) return null;
    const per = isDM() ? [] : relChars(v, s).map(x => ({n: x.c.name, l: x.l}));   // особисте ставлення виносить на загал лише сам гравець
    return {t: 'status', ref: id, day, kind: STATUS_KINDS[s.kind] ? s.kind : 'problem', rt: s.kind === 'relation' ? (s.rtype === 'person' ? 'person' : 'faction') : null, title: s.title || 'Без назви', text: s.text || null, img: s.img || null, lv: s.kind === 'relation' ? relLevel(s) : null, lvp: per.length ? per : null}; },
  doc(id){ const d = docOf(bdView(), id); return d && {t: 'doc', ref: id, title: d.title || 'Без назви'}; },
  lore(id){ const l = loreFor(bdView()).find(x => x.id === id); return l && {t: 'lore', ref: id, title: l.title || 'Без назви'}; } };

// ---------- вікно ----------
function bdOpen(){ const el = $('#viewer'); if (el.dataset.view === 'board' && BD.el && el.contains(BD.el)){ bdRender(); return; }
  if (BD.tray.open == null) BD.tray.open = !bdSmall(); if (BD.edit) BD.edit.end(); const fresh = el.hidden;
  el.className = 'viewer board' + (fresh ? ' in-b' : ''); el.hidden = false; el.dataset.view = 'board'; setTimeout(() => el.classList.remove('in-b'), 380);
  el.innerHTML = `<div class="vhead"><div class="vtitle"><small class="vkind">${esc(V().name || '')}</small><h3>Розслідування</h3></div><button class="x" data-act="closeViewer" aria-label="Закрити">×</button></div>
    <div class="bd-bar"><button class="btn solid small" data-act="bdTray" id="bdTrayBtn" title="Зачіпки, статус і решта матеріалів">☰ <span>Матеріали</span></button>
      <div class="seg" role="group" aria-label="Інструмент">${BD_TOOLS.map(([k, ic, n, t]) => `<button class="btn small" data-act="bdTool" data-t="${k}" title="${esc(t)}" aria-label="${esc(n)}"><i>${ic}</i><span>${n}</span></button>`).join('')}</div>
      <div class="bd-cols" role="group" aria-label="Колір">${BD_COLORS.map(([c, n]) => `<button class="bd-col" data-act="bdColor" data-c="${c}" style="--c:${c}" title="Колір: ${n}" aria-label="Колір: ${n}"></button>`).join('')}</div>
      <span class="spacer"></span><button class="btn solid small" data-act="bdUndo" title="Скасувати свою останню дію (Ctrl+Z)" aria-label="Скасувати">↶</button><button class="btn solid small" data-act="bdFit" title="Уся дошка (0)" aria-label="Уся дошка">⤢</button></div>
    <div class="bd-main"><aside class="bd-tray" id="bdTray"></aside><div class="bd-stage" id="bdStage"><div class="bd-world"><div class="bd-items"></div><svg class="bd-svg" width="1" height="1"><g class="bd-strokes"></g><g class="bd-links"></g><g class="bd-temp"></g></svg></div><div class="bd-hint" hidden></div><div class="bd-ctx" hidden></div></div></div>`;
  BD.el = $('#bdStage', el); BD.key.clear(); BD.pos.clear(); BD.ptr.clear(); BD.drag = null; BD.from = null; BD.sel.clear(); bdBind(BD.el);
  bdTrayDraw(); const was = BD.ready; bdTool(BD.tool); if (was) bdView2(); else if (!BD.ready) bdFit(); }
ACT.boardWin = () => openView({t: 'board'});
ACT.bdTool = d => bdTool(d.t);
ACT.bdUndo = () => bdUndo(); ACT.bdFit = () => bdFit();
ACT.bdTray = () => { BD.tray.open = !BD.tray.open; bdTrayDraw(); };
ACT.bdRetry = () => { subBoard(); toast('Перевіряю…'); };
ACT.bdRules = async () => { try { const t = await (await fetch('database.rules.json', {cache: 'no-cache'})).text(); toast(await copyText(t) ? 'Правила скопійовано — встав їх у Firebase → Realtime Database → Rules і натисни Publish' : 'Не вдалося скопіювати', 6000); } catch (e){ toast('Не вдалося завантажити правила'); } };
// колір: вибране — перефарбувати, і для нового — запам'ятати
ACT.bdColor = d => { BD.color = d.c; const m = {}; for (const id of BD.sel){ if (bdI()[id] && bdTxt(bdI()[id])) m[`i/${id}/c`] = d.c; if (bdL()[id]) m[`l/${id}/c`] = d.c; if (bdS()[id]) m[`s/${id}/c`] = d.c; } if (Object.keys(m).length) bdWrite(m); bdColors(); };
const bdColors = () => $$('.bd-col', $('#viewer')).forEach(b => b.setAttribute('aria-pressed', String(b.dataset.c === BD.color)));
function bdTool(t){ BD.tool = t; BD.from = null; if (t !== 'sel') BD.sel.clear(); if (!BD.el) return; BD.el.dataset.tool = t; $$('[data-act="bdTool"]', $('#viewer')).forEach(b => b.setAttribute('aria-pressed', String(b.dataset.t === t))); bdColors(); bdRender(); }
function bdSelect(ids){ BD.sel = new Set(ids); bdTool('sel'); }

// ---------- вигляд ----------
const bdRect = () => BD.el.getBoundingClientRect();
const bdAt = (cx, cy) => { const r = bdRect(); return [(cx - r.left - BD.x) / BD.s, (cy - r.top - BD.y) / BD.s]; };
const bdCenter = () => { const r = bdRect(); return bdAt(r.left + r.width / 2, r.top + r.height * .35); };
function bdView2(){ $('.bd-world', BD.el).style.transform = `translate(${BD.x}px,${BD.y}px) scale(${BD.s})`; BD.el.style.backgroundPosition = `${BD.x}px ${BD.y}px`; BD.el.style.backgroundSize = `${120 * BD.s}px ${120 * BD.s}px`; }
function bdZoom(k, cx, cy){ const r = bdRect(), x = (cx ?? r.left + r.width / 2) - r.left, y = (cy ?? r.top + r.height / 2) - r.top, s = Math.max(.15, Math.min(3, BD.s * k)); BD.x = x - (x - BD.x) * s / BD.s; BD.y = y - (y - BD.y) * s / BD.s; BD.s = s; bdView2(); }
const bdPts = p => String(p || '').split(' ').map(q => q.split(',').map(Number)).filter(q => q.length === 2 && isFinite(q[0]) && isFinite(q[1]));
function bdBox(){ const xs = [], ys = [], add = (x, y) => { xs.push(+x); ys.push(+y); };
  for (const [id, it] of Object.entries(bdI())) if (bdOk(it)){ const n = bdNode(id); add(it.x, it.y - 10); add(+it.x + (+it.w || 200), +it.y + (n ? n.offsetHeight : 120)); }
  for (const s of Object.values(bdS())){ const dx = +s.dx || 0, dy = +s.dy || 0; if (s.k === 'pen') for (const [x, y] of bdPts(s.p)) add(x + dx, y + dy); else if (s.k === 'oval'){ add(+s.x + dx, +s.y + dy); add(+s.x + +s.w + dx, +s.y + +s.h + dy); } }
  return xs.length ? [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] : null; }
function bdFit(){ const b = bdBox(), r = bdRect(); if (!b){ BD.s = 1; BD.x = r.width / 2; BD.y = r.height / 2; }
  else { BD.s = Math.max(.15, Math.min(1, (r.width - 60) / Math.max(1, b[2] - b[0]), (r.height - 110) / Math.max(1, b[3] - b[1]))); BD.x = r.width / 2 - (b[0] + b[2]) / 2 * BD.s; BD.y = (r.height - 40) / 2 - (b[1] + b[3]) / 2 * BD.s; } bdView2(); }
function bdGo(id){ const it = bdI()[id]; if (!bdOk(it)) return; const r = bdRect(); if (BD.s < .6) BD.s = .8; BD.x = r.width / 2 - (+it.x + (+it.w || 200) / 2) * BD.s; BD.y = r.height * .3 - it.y * BD.s; bdView2(); bdSelect([id]); }

// ---------- картки ----------
const bdWho = it => { const c = it.char && charOf(V(), it.char); return c ? c.name : it.by || ''; };
function bdDone(it){ if (it.t === 'hook'){ const h = hookOf(V(), it.ref); if (h && (h.ph || h.done)) return !!h.done; } return !!it.done; }
// Статус відтоді змінився чи зник?
function bdStale(it){ const ev = stEvents(V(), it.ref).filter(e => e.day > it.day), l = ev[ev.length - 1]; return l ? (l.ev === 'del' ? 'зникло' : 'змінилося') + ' ' + fmtDay(V(), l.day, true) : ''; }
function bdCard(id, it){ const v = V(), stamp = bdDone(it) ? '<span class="bd-stamp">закрито</span>' : '', kind = (n, sub) => `<div class="bd-k">${BD_ICON[it.t]} ${esc(n)}${sub ? ` · ${sub}` : ''}</div>`;
  let h = '';
  if (bdTxt(it)) h = `<div class="bd-txt md notoc">${it.text ? md(it.text) : '<p class="bd-ph">порожньо</p>'}</div>${it.t === 'note' && bdWho(it) ? `<div class="bd-f">${esc(bdWho(it))}</div>` : ''}`;
  else if (it.t === 'hook'){ const e = hookOf(v, it.ref);
    h = kind('Зачіпка', e && e.day != null ? esc(fmtDay(v, e.day, true)) : '') + `<h5>${esc((e && e.title) || it.title || '')}</h5>${e && e.text ? `<div class="bd-x md notoc">${md(e.text)}</div>` : ''}${!e ? '<div class="bd-f">прибрано з журналу</div>' : e.ph ? `<div class="bd-f">додано: ${esc(bdWho(e))}</div>` : ''}`; }
  else if (it.t === 'status'){ const st = bdStale(it);
    h = kind((STATUS_KINDS[it.kind] || STATUS_KINDS.problem).one, it.rt ? (it.rt === 'person' ? 'персонаж' : 'фракція') : '') + `${it.img ? `<img class="bd-img" src="${esc(srcUrl(it.img))}" alt="" draggable="false">` : ''}<h5>${esc(it.title || '')}</h5>${it.lv != null ? relBadge(it.lv) : ''}${arrOf(it.lvp).map(x => `<div class="bd-lvp"><small>${esc(x.n)}</small>${relBadge(x.l)}</div>`).join('')}${it.text ? `<div class="bd-x md notoc">${md(it.text)}</div>` : ''}<div class="bd-f">станом на ${esc(fmtDay(v, it.day))}${st ? `<b class="bd-stale">↻ відтоді ${esc(st)}</b>` : ''}</div>`; }
  else { const o = it.t === 'doc' ? docOf(v, it.ref) : loreFor(v).find(l => l.id === it.ref);
    h = kind(BD_NAME[it.t], o && o.day != null ? esc(fmtDay(v, o.day, true)) : '') + (o && it.t === 'doc' && o.type === 'image' ? `<div class="bd-thumb" data-thumb="${esc(o.id)}"></div>` : '') + `<h5>${esc((o && o.title) || it.title || '')}</h5>${o && o.text ? `<div class="bd-x md notoc">${md(o.text)}</div>` : ''}${o ? `<button class="link" data-act="${it.t === 'doc' ? 'doc' : 'loreOpen'}" data-id="${esc(o.id)}">Відкрити</button>` : '<div class="bd-f">твій персонаж цього не бачить</div>'}`; }
  return `<span class="bd-pin" title="Протягни до іншої картки — з'єднати ниткою"></span>${h}${stamp}<span class="bd-rs" title="Змінити ширину"></span>`; }
const bdPos = (id, it) => BD.pos.get(id) || it;
const bdCol = c => /^#[0-9a-f]{6}$/i.test(c || '') ? c : BD_RED;
function bdRender(){ const el = BD.el; if (!el || !T.view || T.view.t !== 'board' || !document.contains(el)) return;
  const box = $('.bd-items', el), data = bdI(), seen = new Set();
  for (const id of [...BD.sel]) if (!data[id] && !bdL()[id] && !bdS()[id]) BD.sel.delete(id);
  for (const id in data){ const it = data[id]; if (!bdOk(it)) continue; seen.add(id);
    let n = bdNode(id); if (!n){ n = document.createElement('article'); n.dataset.b = id; box.appendChild(n); BD.key.delete(id); }
    const p = bdPos(id, it); n.style.left = p.x + 'px'; n.style.top = p.y + 'px'; n.style.width = (p.w || BD_W[it.t]) + 'px'; n.style.zIndex = it.z || 0; n.style.setProperty('--c', it.c ? bdCol(it.c) : BD_INK); n.style.setProperty('--fs', Math.max(10, Math.min(96, +it.fs || (it.t === 'text' ? 22 : 17))) + 'px');
    n.className = `bd-card k-${it.t} ${it.t === 'status' ? 'sk-' + esc(it.kind || '') : ''} ${bdDone(it) ? 'done' : ''} ${BD.sel.has(id) ? 'sel' : ''} ${BD.open.has(id) ? 'open' : ''} ${BD.from === id ? 'from' : ''}`;
    if (BD.edit && BD.edit.id === id) continue;
    const html = bdCard(id, it); if (BD.key.get(id) !== html){ BD.key.set(id, html); n.innerHTML = html; if (it.t === 'doc') mountDocs(n); }
    const x = $('.bd-x', n); if (x && x.scrollHeight > x.clientHeight + 4) n.classList.add('long'); }
  for (const n of [...box.children]) if (!seen.has(n.dataset.b)){ if (BD.edit && BD.edit.id === n.dataset.b) BD.edit = null; BD.key.delete(n.dataset.b); n.remove(); }
  if (!BD.ready && seen.size){ BD.ready = true; bdFit(); }
  bdLines(); bdCtx(); bdHint(); if (BD.tray.open) bdTrayList(); }
// Нитка: від шпильки до шпильки, трохи провисає.
const bdAnchor = id => { const it = bdI()[id]; if (!bdOk(it)) return null; const p = bdPos(id, it); return [+p.x + (+p.w || BD_W[it.t]) / 2, +p.y + 1]; };
function bdCurve(a, b){ const d = Math.hypot(b[0] - a[0], b[1] - a[1]), m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + Math.min(46, d * .1)]; return {d: `M${a[0]} ${a[1]}Q${m[0]} ${m[1]} ${b[0]} ${b[1]}`, m: [(a[0] + b[0] + 2 * m[0]) / 4, (a[1] + b[1] + 2 * m[1]) / 4]}; }
function bdPen(p){ if (!p.length) return ''; let d = `M${p[0][0]} ${p[0][1]}`; if (p.length < 3) return d + p.slice(1).map(q => `L${q[0]} ${q[1]}`).join('') + (p.length === 1 ? 'h.1' : '');
  for (let i = 1; i < p.length - 1; i++) d += `Q${p[i][0]} ${p[i][1]} ${(p[i][0] + p[i + 1][0]) / 2} ${(p[i][1] + p[i + 1][1]) / 2}`; return d + `L${p[p.length - 1].join(' ')}`; }
const bdOvalD = (x, y, w, h) => { const rx = w / 2, ry = h / 2; return `M${x} ${y + ry}a${rx} ${ry} 0 1 1 ${w} 0a${rx} ${ry} 0 1 1 ${-w} 0z`; };
function bdLines(){ if (!BD.el) return;
  $('.bd-links', BD.el).innerHTML = Object.entries(bdL()).map(([id, l]) => { const a = bdAnchor(l.a), b = bdAnchor(l.b); if (!a || !b) return ''; const c = bdCurve(a, b);
    return `<g data-l="${esc(id)}" class="${BD.sel.has(id) ? 'sel' : ''}"><path class="sh" d="${c.d}" transform="translate(2 4)"/><path class="ln" d="${c.d}" stroke="${bdCol(l.c)}"/><path class="hit" d="${c.d}"/>${l.label ? `<text x="${c.m[0]}" y="${c.m[1] + 5}" fill="${bdCol(l.c)}">${esc(l.label)}</text>` : ''}</g>`; }).join('');
  $('.bd-strokes', BD.el).innerHTML = Object.entries(bdS()).map(([id, s]) => { const p = bdPos(id, s), d = s.k === 'pen' ? bdPen(bdPts(s.p)) : s.k === 'oval' ? bdOvalD(+s.x || 0, +s.y || 0, Math.max(1, +s.w || 1), Math.max(1, +s.h || 1)) : ''; if (!d) return '';
    return `<g data-s="${esc(id)}" class="${BD.sel.has(id) ? 'sel' : ''}" transform="translate(${+p.dx || 0} ${+p.dy || 0})"><path class="pn" d="${d}" stroke="${bdCol(s.c)}"/><path class="hit" d="${d}"/></g>`; }).join(''); }
const bdTemp = h => { $('.bd-temp', BD.el).innerHTML = h || ''; };
function bdHint(){ const h = $('.bd-hint', BD.el); let t = '';
  if (T.boardErr) t = isDM() ? `<b>Дошку ще не ввімкнено в базі</b><p>Онови правила Firebase один раз: <a href="https://console.firebase.google.com/project/${esc((TRACKER_CONFIG.firebase || {}).projectId || '_')}/database" target="_blank" rel="noopener">відкрий базу</a> → Rules, встав нові правила замість старих і натисни Publish.</p><button class="btn primary small" data-act="bdRules">Скопіювати правила</button> <button class="btn solid small" data-act="bdRetry">Перевірити ще раз</button>` : '<b>Майстер ще не ввімкнув дошку</b><p>Потрібно один раз оновити правила бази.</p><button class="btn solid small" data-act="bdRetry">Перевірити ще раз</button>';
  else if (!Object.keys(bdI()).length && !Object.keys(bdS()).length) t = '<b>Дошка порожня</b><p>Візьми зачіпку з «Матеріалів», приколи папірець або двічі клікни будь-де й пиши. Щоб з\'єднати картки червоною ниткою, потягни за шпильку.</p>';
  h.hidden = !t; h.classList.toggle('err', !!T.boardErr); if (h.dataset.k !== t){ h.dataset.k = t; h.innerHTML = t; } }
// Панелька вибраного
function bdCtx(){ const c = $('.bd-ctx', BD.el), ids = [...BD.sel]; if (!ids.length || BD.edit || (BD.drag && BD.drag.moved)){ c.hidden = true; return; }
  const b = (act, label, title, x) => `<button class="btn solid small" data-act="${act}" title="${esc(title)}" ${x || ''}>${label}</button>`; let h = '';
  const its = ids.map(id => bdI()[id]).filter(bdOk), one = ids.length === 1 ? ids[0] : null, it = one && bdOk(bdI()[one]) ? bdI()[one] : null, txt = its.length && its.every(bdTxt), hk = it && it.t === 'hook' && hookOf(V(), it.ref);
  if (ids.length > 1) h += `<span class="muted">вибрано: ${ids.length}</span>`;
  if (its.length) h += its.every(bdDone) ? b('bdDone', '↺ Відкрити', 'Знову відкрити') : b('bdDone', '✓ Закрито', 'Позначити закритим');
  if (it){ if (txt) h += b('bdEdit', '✎ Текст', 'Редагувати (подвійний клік)'); else if (hk && hk.ph && canEditHook(hk)) h += b('bdEdit', '✎ Змінити', 'Змінити зачіпку');
    if (bdNode(one).classList.contains('long') || BD.open.has(one)) h += b('bdOpenCard', BD.open.has(one) ? '▴ Згорнути' : '▾ Увесь текст', 'Показати весь текст картки'); h += b('bdFrom', '🧵', 'Протягнути нитку до іншої картки', 'aria-label="Нитка"'); }
  if (txt) h += b('bdSize', 'А−', 'Дрібніше', 'data-k="-1"') + b('bdSize', 'А+', 'Більше', 'data-k="1"');
  if (one && bdL()[one]) h += b('bdEdit', '✎ Підпис', 'Підписати нитку');
  h += b('bdDel', '🗑', its.length && !txt ? 'Прибрати з дошки (у журналі лишиться)' : 'Видалити (Delete)', 'aria-label="Прибрати"'); if (c.dataset.k !== h){ c.dataset.k = h; c.innerHTML = h; } c.hidden = false; }
ACT.bdDel = () => bdRemove([...BD.sel]);
ACT.bdDone = () => { const its = [...BD.sel].filter(id => bdOk(bdI()[id])), to = !its.every(id => bdDone(bdI()[id])), m = {};
  for (const id of its){ const it = bdI()[id], h = it.t === 'hook' && hookOf(V(), it.ref); if (bdDone(it) === to) continue;
    if (h && h.ph) ACT.hookDone({id: it.ref}); else if (h && h.done) toast('Цю зачіпку розкрив майстер — відкрити знову може лише він'); else m[`i/${id}/done`] = to || null; }   // зачіпка гравця закривається і в журналі
  if (Object.keys(m).length) bdWrite(m); };
ACT.bdOpenCard = () => { for (const id of BD.sel) BD.open.has(id) ? BD.open.delete(id) : BD.open.add(id); bdRender(); };
ACT.bdSize = d => { const m = {}; for (const id of BD.sel){ const it = bdI()[id]; if (bdOk(it)) m[`i/${id}/fs`] = Math.max(10, Math.min(96, bdR((+it.fs || (it.t === 'text' ? 22 : 17)) * (+d.k > 0 ? 1.25 : .8)))); } bdWrite(m); };
ACT.bdFrom = () => { const id = [...BD.sel][0]; bdTool('link'); BD.from = id; bdRender(); toast('Тепер клікни другу картку'); };
ACT.bdEdit = () => { const id = [...BD.sel][0], it = bdI()[id]; if (bdL()[id]) return bdLabel(id); if (!it) return; if (it.t === 'hook') editHook(it.ref); else bdEdit(id); };
function bdLabel(id){ const l = bdL()[id]; if (!l) return; openDialog({title: 'Підпис на нитці', body: `<label class="field"><span>Як це пов'язано</span><input type="text" id="bdLb" maxlength="120" value="${esc(l.label || '')}" placeholder="Напр.: брат? винен гроші?"></label>`,
  buttons: [{label: 'Скасувати'}, {label: 'Зберегти', primary: true, onClick: dlg => { bdWrite({[`l/${id}/label`]: val(dlg, '#bdLb').trim() || null}); }}]}); }
// Писати просто в картці: збереження на ходу, порожнє зникає.
function bdEdit(id){ const it = bdI()[id], n = bdNode(id); if (!it || !n || (BD.edit && BD.edit.id === id)) return; const was = it.text || ''; BD.edit = {id}; bdCtx();
  n.innerHTML = '<span class="bd-pin"></span><textarea class="bd-ta" maxlength="8000" placeholder="Пиши…"></textarea>'; BD.key.delete(id); const ta = $('textarea', n); ta.value = was; let t = null;
  const fit = () => { ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 2 + 'px'; }, save = () => { clearTimeout(t); t = null; if (bdI()[id] && (bdI()[id].text || '') !== ta.value) bdWrite({[`i/${id}/text`]: ta.value || null}, {noUndo: true}); };
  ta.addEventListener('input', () => { fit(); if (!t) t = setTimeout(save, 500); });
  ta.addEventListener('keydown', e => { if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))){ e.preventDefault(); ta.blur(); } e.stopPropagation(); });
  BD.edit.end = () => { if (!BD.edit || BD.edit.id !== id) return; save(); BD.edit = null; const cur = bdI()[id];
    if (cur && !ta.value.trim()) bdRemove([id]); else { if (cur && was && was !== ta.value) BD.undo.push({[`i/${id}/text`]: was}); bdRender(); } };
  ta.addEventListener('blur', BD.edit.end);
  fit(); ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); }

// ---------- мишка й дотик ----------
// Що під курсором: картка важливіша за нитку й малюнок, що лежать поверх неї.
function bdHit(x, y){ const st = document.elementsFromPoint(x, y).filter(n => BD.el.contains(n)), f = q => { for (const n of st){ const c = n.closest(q); if (c) return c; } return null; };
  const c = f('[data-b]'), l = !c && f('[data-l]'), s = !c && !l && f('[data-s]');
  return {b: c ? c.dataset.b : null, l: l ? l.dataset.l : null, s: s ? s.dataset.s : null, pin: !!c && st.some(n => n.classList.contains('bd-pin') && c.contains(n)), rs: !!c && st.some(n => n.classList.contains('bd-rs') && c.contains(n))}; }
function bdBind(st){
  st.addEventListener('wheel', e => { if (e.target.closest('textarea')) return; e.preventDefault(); bdZoom(Math.exp(-e.deltaY * (e.deltaMode ? .05 : .0015)), e.clientX, e.clientY); }, {passive: false});
  st.addEventListener('contextmenu', e => e.preventDefault());
  st.addEventListener('mousedown', e => { if (!e.target.closest('button,a,textarea,input')) e.preventDefault(); });   // інакше дотик одразу забирає фокус у щойно створеного напису
  st.addEventListener('dblclick', e => { if (e.target.closest('button,a,textarea,.bd-ctx,.bd-hint') || BD.edit) return; const h = bdHit(e.clientX, e.clientY);
    if (h.l) return bdLabel(h.l); if (h.b){ const it = bdI()[h.b]; if (!it) return; if (bdTxt(it)) bdEdit(h.b); else { bdSelect([h.b]); ACT.bdOpenCard(); } return; }
    if (BD.tool === 'sel' && !h.s) bdNew('text', bdAt(e.clientX, e.clientY)); });
  st.addEventListener('pointerdown', bdDown); st.addEventListener('pointermove', bdMove); st.addEventListener('pointerup', bdUp); st.addEventListener('pointercancel', bdUp); }
function bdNew(t, p){ if (T.boardErr) return toast(RULES_MSG, 6000); const id = newId('b'), w = BD_W[t]; BD.undo.push({['i/' + id]: null});
  bdWrite({['i/' + id]: Object.assign({t, x: bdR(p[0] - (t === 'note' ? w / 2 : 8)), y: bdR(p[1] - 14), w, z: bdTop(), c: t === 'note' ? '#b8860b' : BD.color === BD_RED ? BD_INK : BD.color}, bdSign())}, {noUndo: true}); bdSelect([id]); bdEdit(id); }
function bdDown(e){ if (e.target.closest('button,a,textarea,.bd-ctx,.bd-hint')) return; if (BD.edit) BD.edit.end();
  BD.ptr.set(e.pointerId, [e.clientX, e.clientY]);
  if (BD.ptr.size === 2){ bdEnd(); const [a, b] = [...BD.ptr.values()]; BD.drag = {k: 'pinch', d: Math.hypot(a[0] - b[0], a[1] - b[1]), m: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]}; return; } if (BD.ptr.size > 2) return;
  const p = bdAt(e.clientX, e.clientY), h = bdHit(e.clientX, e.clientY), base = {id: e.pointerId, sx: e.clientX, sy: e.clientY, p, moved: false}, t = BD.tool, pan = o => Object.assign(base, {k: 'pan', ox: BD.x, oy: BD.y}, o);
  if (e.button === 1 || e.button === 2){ BD.drag = pan(); return; }
  if (t === 'pen'){ BD.drag = Object.assign(base, {k: 'pen', pts: [[bdR(p[0]), bdR(p[1])]]}); return; }
  if (t === 'oval'){ BD.drag = Object.assign(base, {k: 'oval'}); return; }
  if (t === 'link'){ BD.drag = h.b ? Object.assign(base, {k: 'link', a: h.b}) : pan({cancel: true}); return; }
  if ((t === 'note' || t === 'text') && !h.b){ BD.drag = pan({make: t}); return; }
  if (h.pin){ BD.drag = Object.assign(base, {k: 'link', a: h.b}); return; }
  if (h.rs){ BD.drag = Object.assign(base, {k: 'size', b: h.b, w: +bdI()[h.b].w || BD_W[bdI()[h.b].t]}); return; }
  const id = h.b || h.l || h.s; if (!id){ BD.drag = pan({clear: !e.shiftKey}); return; }
  if (e.shiftKey){ BD.sel.has(id) ? BD.sel.delete(id) : BD.sel.add(id); } else if (!BD.sel.has(id)) BD.sel = new Set([id]);
  bdTool('sel'); const o = new Map(); for (const x of BD.sel){ if (bdOk(bdI()[x])) o.set(x, Object.assign({}, bdI()[x])); else if (bdS()[x]) o.set(x, {dx: +bdS()[x].dx || 0, dy: +bdS()[x].dy || 0}); }
  BD.drag = Object.assign(base, {k: 'move', o, last: 0}); }
function bdMove(e){ if (!BD.ptr.has(e.pointerId)) return; BD.ptr.set(e.pointerId, [e.clientX, e.clientY]); const D = BD.drag; if (!D) return;
  if (D.k === 'pinch'){ const [a, b] = [...BD.ptr.values()]; if (!b) return; const d = Math.hypot(a[0] - b[0], a[1] - b[1]), m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; BD.x += m[0] - D.m[0]; BD.y += m[1] - D.m[1]; bdZoom(d / Math.max(1, D.d), m[0], m[1]); D.d = d; D.m = m; return; }
  if (e.pointerId !== D.id) return; const dx = e.clientX - D.sx, dy = e.clientY - D.sy;
  if (!D.moved){ if (Math.hypot(dx, dy) < (e.pointerType === 'touch' ? 8 : 4)) return; D.moved = true; try { BD.el.setPointerCapture(e.pointerId); } catch (er){} bdCtx(); }
  const p = bdAt(e.clientX, e.clientY), wx = dx / BD.s, wy = dy / BD.s;
  if (D.k === 'pan'){ BD.x = D.ox + dx; BD.y = D.oy + dy; bdView2(); }
  else if (D.k === 'move'){ for (const [id, o] of D.o){ if (!o.t){ BD.pos.set(id, {dx: bdR(o.dx + wx), dy: bdR(o.dy + wy)}); continue; }
      const q = {x: bdR(+o.x + wx), y: bdR(+o.y + wy), w: o.w}, n = bdNode(id); BD.pos.set(id, q); if (n){ n.style.left = q.x + 'px'; n.style.top = q.y + 'px'; } } bdLines();
    const now = Date.now(); if (now - D.last > 130){ D.last = now; bdSend(bdMoveMap(D)); } }   // решта бачить рух наживо
  else if (D.k === 'size'){ const it = bdI()[D.b]; if (it){ BD.pos.set(D.b, {x: it.x, y: it.y, w: Math.max(90, Math.min(900, bdR(D.w + wx)))}); bdRender(); } }
  else if (D.k === 'link'){ const a = bdAnchor(D.a); if (a) bdTemp(`<path class="ln" d="${bdCurve(a, p).d}" stroke="${BD.color}"/>`); }
  else if (D.k === 'pen'){ const l = D.pts[D.pts.length - 1]; if (Math.hypot(p[0] - l[0], p[1] - l[1]) > 4 / Math.min(1, BD.s) && D.pts.length < 900){ D.pts.push([bdR(p[0]), bdR(p[1])]); bdTemp(`<path class="pn" d="${bdPen(D.pts)}" stroke="${BD.color}"/>`); } }
  else if (D.k === 'oval') bdTemp(`<path class="pn" d="${bdOvalD(Math.min(p[0], D.p[0]), Math.min(p[1], D.p[1]), Math.max(1, Math.abs(p[0] - D.p[0])), Math.max(1, Math.abs(p[1] - D.p[1])))}" stroke="${BD.color}"/>`); }
const bdMoveMap = D => { const m = {}; for (const [id, o] of D.o){ const q = BD.pos.get(id); if (!q) continue; if (o.t){ if (!bdI()[id]) continue; m[`i/${id}/x`] = q.x; m[`i/${id}/y`] = q.y; } else if (bdS()[id]){ m[`s/${id}/dx`] = q.dx; m[`s/${id}/dy`] = q.dy; } } return m; };
// проміжне положення під час руху — лише в базу, без «скасувати» й перемальовування
function bdSend(map){ if (T.boardErr) return; const up = {}; for (const k in map) up[roomPath(T.room, 'board/' + k)] = map[k]; if (Object.keys(up).length) store.update(up).catch(() => {}); }
const bdMoveInv = D => { const m = {}; for (const [id, o] of D.o){ if (o.t){ m[`i/${id}/x`] = o.x; m[`i/${id}/y`] = o.y; } else { m[`s/${id}/dx`] = o.dx; m[`s/${id}/dy`] = o.dy; } } return m; };
function bdUp(e){ BD.ptr.delete(e.pointerId); const D = BD.drag; if (!D) return; if (D.k === 'pinch'){ if (BD.ptr.size < 2) BD.drag = null; return; } if (e.pointerId !== D.id) return;
  if (e.type === 'pointercancel'){ bdEnd(); return; } const p = bdAt(e.clientX, e.clientY); BD.drag = null;
  if (D.k === 'move'){ if (!D.moved){ bdRender(); return; } const m = bdMoveMap(D), z = bdTop(); if (D.o.size === 1) for (const [id, o] of D.o) if (o.t && bdI()[id] && (+o.z || 0) < z - 1) m[`i/${id}/z`] = z; BD.pos.clear(); bdWrite(m, {inv: bdMoveInv(D)}); return; }
  if (D.k === 'size'){ const q = BD.pos.get(D.b); BD.pos.clear(); if (q) bdWrite({[`i/${D.b}/w`]: q.w}); return; }
  if (D.k === 'pan'){ if (!D.moved){ if (D.make) return bdNew(D.make, p); if (D.cancel) BD.from = null; if (D.clear) BD.sel.clear(); } bdRender(); return; }
  if (D.k === 'link'){ bdTemp(); const from = BD.from;
    if (D.moved){ const b = bdHit(e.clientX, e.clientY).b; BD.from = null; if (b && b !== D.a) bdLink(D.a, b); }
    else if (BD.tool !== 'link') BD.sel = new Set([D.a]);
    else if (from && from !== D.a){ BD.from = null; bdLink(from, D.a); } else BD.from = from ? null : D.a;
    bdRender(); return; }
  bdTemp(); const s = Object.assign({c: BD.color}, bdSign());
  if (D.k === 'pen' && D.pts.length > 1) bdWrite({['s/' + newId('b')]: Object.assign(s, {k: 'pen', p: D.pts.map(q => q.join(',')).join(' ')})});
  else if (D.k === 'oval' && D.moved && Math.abs(p[0] - D.p[0]) > 8 && Math.abs(p[1] - D.p[1]) > 8) bdWrite({['s/' + newId('b')]: Object.assign(s, {k: 'oval', x: bdR(Math.min(p[0], D.p[0])), y: bdR(Math.min(p[1], D.p[1])), w: bdR(Math.abs(p[0] - D.p[0])), h: bdR(Math.abs(p[1] - D.p[1]))})}); }
// перервати дію (Esc, другий палець): рух повертається на місце
function bdEnd(){ const D = BD.drag; BD.drag = null; bdTemp(); BD.pos.clear(); if (D && D.k === 'move' && D.moved) bdWrite(bdMoveInv(D), {noUndo: true}); else bdRender(); }
document.addEventListener('keydown', e => { if (!T.view || T.view.t !== 'board' || openDialogs.length || !BD.el || (e.target.closest && e.target.closest('input,textarea,select'))) return;
  const eat = () => { e.preventDefault(); e.stopImmediatePropagation(); };
  if (e.key === 'Escape'){ if (T.news.open) return; if (BD.drag){ bdEnd(); eat(); } else if (BD.tool !== 'sel'){ bdTool('sel'); eat(); } else if (BD.sel.size){ BD.sel.clear(); bdRender(); eat(); } return; }
  if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ' && !e.shiftKey){ bdUndo(); return eat(); } if (e.ctrlKey || e.metaKey || e.altKey) return;
  if ((e.key === 'Delete' || e.key === 'Backspace') && BD.sel.size){ bdRemove([...BD.sel]); return eat(); }
  const t = {KeyV: 'sel', KeyL: 'link', KeyN: 'note', KeyT: 'text', KeyP: 'pen', KeyO: 'oval'}[e.code]; if (t){ bdTool(t); return eat(); }
  if (e.key === '+' || e.key === '='){ bdZoom(1.25); eat(); } else if (e.key === '-'){ bdZoom(.8); eat(); } else if (e.key === '0'){ bdFit(); eat(); } }, true);

// ---------- матеріали: що прикріпити ----------
const BD_TABS = [['hook', 'Зачіпки'], ['status', 'Статус'], ['doc', 'Роздатки'], ['lore', 'Знання']];
function bdTrayDraw(){ const t = $('#bdTray'), o = BD.tray; $('#bdTrayBtn').setAttribute('aria-pressed', String(!!o.open)); t.hidden = !o.open; if (!o.open) return; const v = bdView(), day = o.day ?? v.now ?? 0, from = stFrom(v);
  t.innerHTML = `<div class="bd-tabs" role="group" aria-label="Матеріали">${BD_TABS.map(([k, n]) => `<button class="btn small" data-act="bdTab" data-t="${k}" aria-pressed="${k === o.tab}">${n}</button>`).join('')}<button class="x" data-act="bdTray" aria-label="Сховати матеріали">×</button></div>
    ${o.tab === 'hook' ? '<button class="btn primary small bd-new" data-act="bdNewHook">+ Нова зачіпка</button>' : ''}
    ${o.tab === 'status' ? `<div class="field"><span>Статус загону станом на</span>${dateInput(v, 'bdD', day)}</div>${isFinite(from) ? `<p class="hint">Історія статусу ведеться з ${esc(fmtDay(v, from))}.</p>` : ''}` : ''}
    <input type="search" id="bdQ" placeholder="Пошук…" aria-label="Пошук у матеріалах" value="${esc(o.q)}"><p class="hint bd-tip">Перетягни на дошку або просто клікни.</p><div class="bd-list" id="bdList"></div>`;
  $('#bdQ', t).addEventListener('input', e => { o.q = e.target.value; bdTrayList(); });
  const di = $('.datein', t); if (di) di.addEventListener('change', () => { const d = readDateInput(v, 'bdD', t); if (d != null){ o.day = d; bdTrayList(); } });
  bdTrayDrag($('#bdList', t)); bdTrayList(); }
function bdTrayItems(){ const o = BD.tray, v = bdView(), q = o.q.trim().toLowerCase(), ok = (...s) => !q || s.join(' ').toLowerCase().includes(q), day = o.day ?? v.now ?? 0, j = (...a) => a.filter(Boolean).join(' · '), PRIV = 'особисте — на дошці назву побачать усі';
  if (o.tab === 'hook') return allEntries(v).filter(e => entryKind(e) === 'hook' && ok(e.title, e.text, e.by)).sort((a, b) => (!!a.done - !!b.done) || byDay(b, a)).map(e => ({id: e.id, done: e.done, title: e.title || (e.text || '').slice(0, 60), sub: j(e.day != null ? fmtDay(v, e.day, true) : '', e.ph ? 'додано: ' + bdWho(e) : '', e.done ? 'розкрито' : '')}));
  if (o.tab === 'status'){ const st = statusAt(v, day).filter(s => ok(s.title, s.text)); return Object.keys(STATUS_KINDS).flatMap(k => st.filter(s => (STATUS_KINDS[s.kind] ? s.kind : 'problem') === k).map(s => ({id: s.id, day, title: s.title, sub: j(STATUS_KINDS[k].one, k === 'relation' ? REL_LEVELS[relLevel(s)] : '', (s.who || []).length || (!isDM() && relChars(v, s).length) ? 'особисте — на дошці побачать усі' : '')}))); }
  if (o.tab === 'doc') return (v.docs || []).filter(d => ok(d.title, d.text)).sort((a, b) => byDay(b, a)).map(d => ({id: d.id, title: d.title || 'Без назви', sub: j(d.day != null ? fmtDay(v, d.day, true) : '', (d.chars || []).length ? PRIV : '')}));
  return loreFor(v).filter(l => ok(l.title, l.section, l.text)).map(l => ({id: l.id, title: l.title || 'Без назви', sub: j(l.section, (l.to || []).length ? PRIV : '')})); }
function bdTrayList(){ const box = $('#bdList'); if (!box) return; const o = BD.tray, on = x => Object.entries(bdI()).find(([, i]) => i.t === o.tab && i.ref === x.id && (o.tab !== 'status' || i.day === x.day));
  const h = bdTrayItems().map(x => { const a = on(x); return `<button class="bd-ti ${x.done ? 'done' : ''} ${a ? 'on' : ''}" data-id="${esc(x.id)}" ${x.day != null ? `data-day="${x.day}"` : ''} ${a ? `data-go="${esc(a[0])}" title="Уже на дошці — показати"` : 'title="Прикріпити на дошку"'}><b>${BD_ICON[o.tab]} ${esc(x.title)}</b>${x.sub || a ? `<small>${esc(x.sub)}${a ? `${x.sub ? ' · ' : ''}<em>на дошці</em>` : ''}</small>` : ''}</button>`; }).join('') || `<p class="muted">${o.q ? 'Нічого не знайдено.' : o.tab === 'status' ? 'На цю дату у статусі нічого не записано.' : 'Тут поки порожньо.'}</p>`;
  if (box.dataset.k !== h){ const st = box.scrollTop; box.dataset.k = h; box.innerHTML = h; box.scrollTop = st; } }
function bdPut(b, pt){ const hide = () => { if (bdSmall()){ BD.tray.open = false; bdTrayDraw(); } }; if (b.dataset.go && !pt){ hide(); return bdGo(b.dataset.go); } if (T.boardErr) return toast(RULES_MSG, 6000);
  const it = bdMake[BD.tray.tab](b.dataset.id, +b.dataset.day); if (!it) return toast('Цього вже немає'); hide(); bdAdd(it, pt); }
// мишкою картку тягнуть на дошку; пальцем — лише дотик (список гортається)
function bdTrayDrag(box){
  box.addEventListener('pointerdown', e => { const b = e.target.closest('.bd-ti'); if (!b || e.button || e.pointerType === 'touch') return; const ox = e.clientX, oy = e.clientY; let n = null;
    const mv = ev => { if (!n){ if (Math.hypot(ev.clientX - ox, ev.clientY - oy) < 5) return; n = b.cloneNode(true); n.classList.add('bd-ghost'); document.body.appendChild(n); } n.style.left = ev.clientX + 'px'; n.style.top = ev.clientY + 'px'; };
    const up = ev => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); if (!n) return; n.remove(); box.dataset.drag = '1'; setTimeout(() => { delete box.dataset.drag; }, 0);
      const t = document.elementFromPoint(ev.clientX, ev.clientY); if (ev.type === 'pointerup' && t && BD.el.contains(t)) bdPut(b, bdAt(ev.clientX, ev.clientY)); };
    addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', up); });
  box.addEventListener('click', e => { const b = e.target.closest('.bd-ti'); if (b && !box.dataset.drag) bdPut(b); }); }
ACT.bdTab = d => { BD.tray.tab = d.t; bdTrayDraw(); };
ACT.bdNewHook = () => { const add = id => { if (!T.boardErr && BD.el && T.view && T.view.t === 'board') bdAdd({t: 'hook', ref: id, title: (hookOf(V(), id) || {}).title || 'Зачіпка'}); };
  if (dmView()) editEntry(null, {kind: 'hook'}, id => { if (hookOf(bdView(), id)) add(id); else toast('Зачіпка прихована від гравців — на спільну дошку не кладу'); }); else editHook(null, null, add); };
