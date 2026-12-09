"use strict";
// Мапа: готове зображення від рендерера редактора (renderMap), зсув і масштаб (миша, колесо, два пальці),
// вибір місць, приховані елементи (для майстра), маршрути загонів на вибрану дату.
// Глобальна `data` рендерера завжди містить ту мапу, яку зараз видно (майстру — повну, гравцям — публічну).

const MV = {stage: null, cv: null, g: null, dpr: 1, s: .4, ox: 0, oy: 0, minS: .05, auto: true,
  img: null, hasMap: false, mapRef: undefined, mapKey: null, timer: null, raf: 0,
  cache: new Map(), hover: null, ptrs: new Map(), drag: null, pinch: null, mode: 'view', layer: 0 /* шар мапи, який зараз видно */};
const HIDDEN_COL = '#7b3fc4';

function mvInit(){
  MV.stage = $('#stage'); MV.cv = $('#view'); MV.g = MV.cv.getContext('2d');
  new ResizeObserver(() => mvResize()).observe(MV.stage);
  const cv = MV.cv;
  cv.addEventListener('pointerdown', mvDown); cv.addEventListener('pointermove', mvMove);
  cv.addEventListener('pointerup', e => mvUp(e, false)); cv.addEventListener('pointercancel', e => mvUp(e, true));
  cv.addEventListener('pointerleave', () => { if (MV.hover){ MV.hover = null; cv.classList.remove('pointer'); mvDraw(); } });
  cv.addEventListener('wheel', e => { e.preventDefault(); const p = mvLocal(e); mvZoomAt(p.x, p.y, Math.exp(-e.deltaY * (e.deltaMode === 1 ? .05 : .0018))); }, {passive: false});
  cv.addEventListener('contextmenu', e => e.preventDefault());
  $('#zoomIn').onclick = () => mvZoomBy(1.45); $('#zoomOut').onclick = () => mvZoomBy(1 / 1.45); $('#zoomFit').onclick = () => mvFit();
  if (document.fonts) document.fonts.ready.then(() => mvDraw());
}
function mvResize(){ MV.dpr = window.devicePixelRatio || 1; const r = MV.stage.getBoundingClientRect();
  MV.cv.width = Math.max(1, Math.round(r.width * MV.dpr)); MV.cv.height = Math.max(1, Math.round(r.height * MV.dpr));
  if (MV.auto) mvFit(); else mvDraw(); }
function mvBottomPad(){ const b = $('#jBtn'); return b && b.offsetParent ? b.offsetHeight + 24 : 0; }   // кнопка «Журнал» унизу
function mvFit(){ const r = MV.stage.getBoundingClientRect(); const pad = mvBottomPad(); const s = Math.max(.01, Math.min(r.width / W, (r.height - pad) / H) * .97);
  MV.s = s; MV.minS = s * .5; MV.ox = (r.width - W * s) / 2; MV.oy = Math.max(6, (r.height - pad - H * s) / 2); MV.auto = true; mvDraw(); }
function mvLocal(e){ const r = MV.cv.getBoundingClientRect(); return {x: e.clientX - r.left, y: e.clientY - r.top}; }
const mvToWorld = (sx, sy) => [(sx - MV.ox) / MV.s, (sy - MV.oy) / MV.s];
const mvToScreen = (x, y) => [x * MV.s + MV.ox, y * MV.s + MV.oy];
function mvZoomAt(sx, sy, k){ const s2 = Math.max(MV.minS, Math.min(8, MV.s * k)); const [wx, wy] = mvToWorld(sx, sy); MV.s = s2; MV.ox = sx - wx * s2; MV.oy = sy - wy * s2; MV.auto = false; mvDraw(); }
function mvZoomBy(k){ const r = MV.stage.getBoundingClientRect(); mvZoomAt(r.width / 2, (r.height - mvBottomPad()) / 2, k); }
// Показати місце: наблизити (не віддаляючи без потреби) і поставити трохи лівіше центру, щоб справа влізло віконце.
function mvFocus(id){ const b = elBox(V(), id); if (!b) return; mvSetLayer(elLayer(V(), id)); const r = MV.stage.getBoundingClientRect(); const narrow = matchMedia('(max-width:860px)').matches;
  const bw = Math.max(40, b[2] - b[0]), bh = Math.max(40, b[3] - b[1]); const fit = Math.min(r.width * .5 / bw, r.height * .5 / bh);
  MV.s = Math.max(MV.minS, Math.min(Math.max(MV.s, Math.min(fit, .7)), fit * 1.5, 8));
  const cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2; MV.ox = (narrow ? r.width * .5 : r.width * .36) - cx * MV.s; MV.oy = (narrow ? r.height * .26 : (r.height - mvBottomPad()) * .45) - cy * MV.s;
  MV.auto = false; mvDraw(); }
function mvCenterOn(x, y){ const r = MV.stage.getBoundingClientRect(); MV.ox = r.width / 2 - x * MV.s; MV.oy = (r.height - mvBottomPad()) / 2 - y * MV.s; MV.auto = false; mvDraw(); }

// ---------- мапа й рендер ----------
// data рендерера — копія мапи, де активний шар MV.layer (swapLayer з layers.js), кольори — з поправками гравця (lookColors, look.js).
function mvSetMap(map){
  if (map === MV.mapRef) return; MV.mapRef = map;
  if (!map || !mapLayerNums(map).includes(MV.layer)) MV.layer = 0;
  const key = map ? strHash(JSON.stringify(map)) + '|' + MV.layer + '|' + lookKey() : 0; if (key === MV.mapKey) return; MV.mapKey = key;
  const sizeChanged = !map || !MV.hasMap || map.W !== W || map.H !== H;
  data = map ? clone(map) : clone(window.DEFAULT_MAP);
  if (map && (data.layer | 0)) normalizeMap(data);
  ensureIds(); if (MV.layer) swapLayer(MV.layer);
  if (map) data.layerColors = lookColors(map.layerColors);
  MV.hasMap = !!map; MV.img = MV.cache.get(key) || null; if (MV.hover && !elById(V(), MV.hover)) MV.hover = null;
  if (sizeChanged || MV.auto) mvFit(); if (MV.img) mvDraw(); else mvRender(); renderLayerBar(); }
// Перейти на шар n: мапа перемальовується (зображення кешуються), вибране з іншого шару знімається.
function mvSetLayer(n){ n = n | 0; if (n === MV.layer) return; MV.layer = n; MV.mapRef = undefined; MV.hover = null;
  if (T.sel && elLayer(V(), T.sel) !== n){ T.sel = null; renderPop(); }
  mvSetMap(V() && V().map); renderLayerBar(); renderLook(); mvDraw(); }
const onLayer = o => ((o && o.layer) | 0) === MV.layer;
function mvRender(){ clearTimeout(MV.timer); const busy = $('#busy'); if (!MV.hasMap){ busy.style.display = 'none'; mvDraw(); return; }
  busy.style.display = 'block';
  MV.timer = setTimeout(() => requestAnimationFrame(() => { try { MV.img = renderLayered(1); MV.cache.set(MV.mapKey, MV.img); while (MV.cache.size > 3) MV.cache.delete(MV.cache.keys().next().value); } catch (e){ console.error(e); toast('Не вдалося намалювати мапу: ' + e.message); } busy.style.display = 'none'; mvDraw(); }), 40); }

function mvDraw(){ if (MV.raf) return; MV.raf = requestAnimationFrame(() => { MV.raf = 0; mvPaint(); }); }
function mvPaint(){
  const g = MV.g; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, MV.cv.width, MV.cv.height);
  if (!MV.hasMap){ mvPlacePop(); return; }
  const k = MV.dpr * MV.s; g.setTransform(k, 0, 0, k, MV.dpr * MV.ox, MV.dpr * MV.oy);
  if (MV.img){ g.imageSmoothingQuality = 'high'; g.drawImage(MV.img, 0, 0, W, H); } else { g.fillStyle = PAPER; g.fillRect(0, 0, W, H); }
  const px = 1 / MV.s, v = V(), dmv = isDM() && !T.pov;
  try { drawDecor(g); } catch (e){ console.error(e); }
  if (dmv) mvHiddenMarks(g, px, v);
  if (dmv && MV.mode === 'minor') mvMinorMarks(g, px, v);
  mvPins(g, px, v, dmv);
  mvTrack(g, px, v);
  if (MV.hover && MV.hover !== T.sel) mvOutline(g, px, MV.hover, false);
  if (T.sel) mvOutline(g, px, T.sel, true);
  rulerPaint(g, px);
  g.setTransform(1, 0, 0, 1, 0, 0);
  mvPlacePop();
}

let hatchPat = null;
function mvHatch(g, px){ if (!hatchPat){ const c = document.createElement('canvas'); c.width = c.height = 10; const h = c.getContext('2d'); h.strokeStyle = 'rgba(123,63,196,.5)'; h.lineWidth = 1.4;
    h.beginPath(); h.moveTo(-1, 11); h.lineTo(11, -1); h.moveTo(-1, 1); h.lineTo(1, -1); h.moveTo(9, 11); h.lineTo(11, 9); h.stroke(); hatchPat = g.createPattern(c, 'repeat'); }
  try { hatchPat.setTransform(new DOMMatrix().scale(px)); } catch (e){} return hatchPat; }
function mvHiddenMarks(g, px, v){
  g.save(); g.lineJoin = 'round'; g.lineCap = 'round';
  for (const id in T.C.vis){ if (!T.C.vis[id].hidden) continue; const e = elById(v, id); if (!e || e.n !== MV.layer) continue;
    if (e.t === 'shape'){ const s = e.o, pts = shapePts(s), closed = s.shape !== 'line'; if (!pts || pts.length < 2) continue; const path = pathOf(pts, closed);
      if (closed){ g.fillStyle = mvHatch(g, px); g.fill(path); }
      g.setLineDash([7 * px, 5 * px]); g.strokeStyle = HIDDEN_COL; g.lineWidth = (closed ? 1.8 : 3) * px; g.globalAlpha = .9; g.stroke(path); g.setLineDash([]); g.globalAlpha = 1; }
    else { const b = elBox(v, id); g.fillStyle = 'rgba(239,226,189,.55)'; g.setLineDash([6 * px, 4 * px]); g.strokeStyle = HIDDEN_COL; g.lineWidth = 1.8 * px;
      if (e.t === 'text'){ g.fillRect(b[0], b[1], b[2] - b[0], b[3] - b[1]); g.strokeRect(b[0], b[1], b[2] - b[0], b[3] - b[1]); }
      else { const r = (b[2] - b[0]) / 2; g.beginPath(); g.arc(e.o.x, e.o.y, r, 0, Math.PI * 2); g.fill(); g.stroke(); }
      g.setLineDash([]); } }
  g.restore(); }
// ---------- важливі / неважливі місця (режим майстра) ----------
// Місця, які гравець узагалі міг би вибрати: мітки, штампи (крім рози вітрів), написи, поселення, назване чи описане.
function placeIds(v){ const m = mapAll(mapOf(v)), refs = refIds(v), out = [];
  for (const p of v.pins || []) out.push(p.id);
  for (const s of m.stamps || []) if (s.type !== 'compass') out.push(s.id);
  for (const t of m.texts || []) out.push(t.id);
  for (const s of m.shapes || []) if (s.kind !== 'region' && (s.label || hasLocInfo(v, s.id) || refs.has(s.id) || ['vill', 'town', 'fort'].includes(s.kind))) out.push(s.id);
  return out; }
function setMinor(id, on){ const C = T.C; if (!C.minor) C.minor = {}; if (on) C.minor[id] = true; else delete C.minor[id]; }
function minorStats(){ const ids = placeIds(T.C); return {all: ids.length, imp: ids.filter(id => !isMinor(T.C, id)).length}; }
function mvMinorMarks(g, px, v){ g.save(); g.lineJoin = 'round'; g.lineCap = 'round';
  for (const id of placeIds(v)){ const e = elById(v, id); if (!e || e.n !== MV.layer) continue; const minor = isMinor(v, id), col = minor ? 'rgba(90,80,70,.75)' : '#b8860b';
    if (e.t === 'shape'){ const pts = shapePts(e.o), closed = e.o.shape !== 'line'; if (!pts || pts.length < 2) continue; const path = pathOf(pts, closed);
      if (minor && closed){ g.fillStyle = 'rgba(120,110,100,.28)'; g.fill(path); }
      g.setLineDash(minor ? [4 * px, 4 * px] : []); g.strokeStyle = col; g.lineWidth = (minor ? 1.5 : 2.6) * px; g.stroke(path); g.setLineDash([]); }
    else { const b = elBox(v, id), cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2, r = Math.max(10 * px, (b[2] - b[0]) / 2);
      g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); if (minor){ g.fillStyle = 'rgba(120,110,100,.45)'; g.fill(); }
      g.setLineDash(minor ? [4 * px, 3 * px] : []); g.strokeStyle = col; g.lineWidth = (minor ? 1.5 : 2.6) * px; g.stroke(); g.setLineDash([]); } }
  g.restore(); }
function mvPins(g, px, v, dmv){
  for (const p of v.pins || []){ if (!onLayer(p)) continue; const hid = dmv && p.hidden; const st = pinStamp(p); if (hid) g.globalAlpha = .45;
    try { drawStamp(g, st); } catch (e){ console.error(e); } g.globalAlpha = 1;
    if (hid){ const b = stampBox(st); g.save(); g.setLineDash([6 * px, 4 * px]); g.strokeStyle = HIDDEN_COL; g.lineWidth = 1.8 * px; g.beginPath(); g.arc(p.x, p.y, (b[2] - b[0]) / 2, 0, Math.PI * 2); g.stroke(); g.restore(); } } }
function mvPolyPath(pts){ const p = new Path2D(); pts.forEach((t, i) => i ? p.lineTo(t.x, t.y) : p.moveTo(t.x, t.y)); return p; }
function mvArrow(g, x, y, a, px, col){ const s = 6 * px; g.save(); g.translate(x, y); g.rotate(a); g.beginPath(); g.moveTo(s, 0); g.lineTo(-s * .8, -s * .75); g.lineTo(-s * .35, 0); g.lineTo(-s * .8, s * .75); g.closePath();
  g.fillStyle = col; g.fill(); g.lineWidth = 1.2 * px; g.strokeStyle = 'rgba(239,226,189,.9)'; g.stroke(); g.restore(); }
function mvToken(g, x, y, px, col, name){ const r = 12 * px; g.save();
  g.beginPath(); g.arc(x, y, r + 3 * px, 0, Math.PI * 2); g.fillStyle = 'rgba(239,226,189,.92)'; g.fill();
  g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fillStyle = col; g.fill(); g.lineWidth = 1.6 * px; g.strokeStyle = INK; g.stroke();
  g.fillStyle = '#fff'; g.font = `600 ${13 * px}px Inter, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText((String(name || '?').trim()[0] || '?').toUpperCase(), x, y + .6 * px); g.restore(); }
// Маршрут на шарах: відрізок, обидва кінці якого на поточному шарі, — як завжди; решта (інші шари й переходи між ними) —
// напівпрозоро, якщо в «Вигляді мапи» ввімкнено «Маршрут з інших шарів», інакше не малюється.
const GHOST_A = .3;
function mvTrack(g, px, v){
  const day = T.day, edit = MV.mode === 'route' && isDM(), ghost = lookGet().ghost !== false;
  const segA = (a, b) => onLayer(a) && onLayer(b) ? 1 : ghost ? GHOST_A : 0, ptA = t => onLayer(t) ? 1 : ghost ? GHOST_A : 0;
  // відрізки поспіль з тією ж прозорістю — одна лінія (щоб пунктир ішов рівно)
  const runs = pts => { const out = []; for (let i = 1; i < pts.length; i++){ const a = segA(pts[i - 1], pts[i]); if (!a) continue; const r = out[out.length - 1];
    if (r && r.a === a && r.end === i - 1){ r.pts.push(pts[i]); r.end = i; } else out.push({a, pts: [pts[i - 1], pts[i]], end: i}); } return out; };
  (v.parties || []).forEach((party, pi) => {
    const pts = partyPts(v, party.id); if (!pts.length) return; const col = party.color || PARTY_COLORS[pi % PARTY_COLORS.length];
    const past = pts.filter(t => t.day <= day); g.save(); g.lineJoin = 'round'; g.lineCap = 'round';
    if (edit && pts.length > past.length) for (const r of runs(pts.slice(Math.max(0, past.length - 1)))){ g.globalAlpha = .4 * r.a; g.strokeStyle = col; g.lineWidth = 2 * px; g.setLineDash([3 * px, 5 * px]); g.stroke(mvPolyPath(r.pts)); g.setLineDash([]); g.globalAlpha = 1; }
    for (const r of runs(past)){ const path = mvPolyPath(r.pts); g.globalAlpha = r.a; g.strokeStyle = 'rgba(239,226,189,.85)'; g.lineWidth = 6.5 * px; g.stroke(path);
      g.strokeStyle = col; g.lineWidth = 2.8 * px; g.setLineDash([10 * px, 6 * px]); g.stroke(path); g.setLineDash([]);
      if (r.a === 1) for (let i = 1; i < r.pts.length; i++){ const a = r.pts[i - 1], b = r.pts[i]; if (Math.hypot(b.x - a.x, b.y - a.y) / px < 70) continue; mvArrow(g, (a.x + b.x) / 2, (a.y + b.y) / 2, Math.atan2(b.y - a.y, b.x - a.x), px, col); }
      g.globalAlpha = 1; }
    const last = past[past.length - 1];
    for (const t of (edit ? pts : past)){ if (t === last) continue; const a = ptA(t); if (!a) continue; g.globalAlpha = (t.day > day ? .45 : 1) * a; g.beginPath(); g.arc(t.x, t.y, (edit ? 5.5 : 3.6) * px, 0, Math.PI * 2); g.fillStyle = col; g.fill(); g.lineWidth = 1.6 * px; g.strokeStyle = '#efe2bd'; g.stroke(); g.globalAlpha = 1; }
    if (last && ptA(last)){ g.globalAlpha = onLayer(last) ? 1 : .5; mvToken(g, last.x + pi * 5 * px, last.y - pi * 5 * px, px, col, party.name); g.globalAlpha = 1; }
    g.restore(); }); }
function mvOutline(g, px, id, sel){
  const v = V(), e = elById(v, id); if (!e || e.n !== MV.layer) return; g.save(); g.lineJoin = 'round'; const col = sel ? '#d39a4a' : 'rgba(211,154,74,.75)';
  if (e.t === 'shape'){ const pts = shapePts(e.o), closed = e.o.shape !== 'line'; if (pts && pts.length > 1){ const path = pathOf(pts, closed);
      g.strokeStyle = 'rgba(28,25,21,.55)'; g.lineWidth = (sel ? 5.5 : 4) * px; g.stroke(path); g.strokeStyle = col; g.lineWidth = (sel ? 2.6 : 1.7) * px; g.stroke(path); } }
  else { const b = elBox(v, id); g.strokeStyle = col; g.lineWidth = (sel ? 2.6 : 1.7) * px; g.setLineDash(sel ? [] : [5 * px, 4 * px]);
    if (e.t === 'text') g.strokeRect(b[0] - 3 * px, b[1] - 3 * px, b[2] - b[0] + 6 * px, b[3] - b[1] + 6 * px);
    else { g.beginPath(); g.arc(e.o.x, e.o.y, (b[2] - b[0]) / 2 + 3 * px, 0, Math.PI * 2); g.stroke(); } }
  g.restore(); }

// ---------- вибір мишкою ----------
function refIds(v){ const s = new Set(); for (const e of v.entries || []) for (const id of e.locs || []) s.add(id); for (const d of v.docs || []) if (d.loc) s.add(d.loc);
  for (const t of v.track || []) if (t.loc) s.add(t.loc); for (const n of allNotes()) if (n.loc) s.add(n.loc); return s; }
function mvHit(x, y){
  const v = V(), px = 1 / MV.s, dmv = isDM() && !T.pov; let refs = null; const rich = id => hasLocInfo(v, id) || (refs || (refs = refIds(v))).has(id);
  const off = (t, o) => dmv && !o.label && !rich(o.id) && !canPick(T.C, pickKey({t, o}));   // вид вимкнено в «Що вибирається кліком»
  const mn = id => !dmv && isMinor(v, id);   // неважливе гравцям не вибирається
  const pins = v.pins || []; for (let i = pins.length - 1; i >= 0; i--){ const p = pins[i]; if (mn(p.id) || !onLayer(p)) continue; if (Math.hypot(x - p.x, y - p.y) <= Math.max((p.size || 30) * .55, 12 * px)) return p.id; }
  const st = data.stamps || []; for (let i = st.length - 1; i >= 0; i--){ const s = st[i]; if (s.type === 'compass' || off('stamp', s) || mn(s.id)) continue; if (Math.hypot(x - s.x, y - s.y) <= Math.max(s.size * .5, 10 * px)) return s.id; }
  const tx = data.texts || []; for (let i = tx.length - 1; i >= 0; i--){ const t = tx[i]; if (off('text', t) || mn(t.id)) continue; if (x >= t.x && x <= t.x + t.w && y >= t.y && y <= t.y + t.h) return t.id; }
  let best = null, bd = Infinity;
  for (const s of data.shapes){ if (s.shape !== 'line' || !s.pts || s.pts.length < 2) continue; if (!dmv && !s.label && !rich(s.id)) continue; if (off('shape', s) || mn(s.id)) continue;
    const tol = Math.max(7 * px, (s.width || 3) / 2 + 3 * px); const d = polyEdgeDist(x, y, s.pts, false); if (d <= tol && d < bd){ bd = d; best = s.id; } }
  if (best) return best;
  let ba = Infinity;
  for (const s of data.shapes){ if (s.shape === 'line' || s.kind === 'region') continue;
    const named = !!s.label || rich(s.id); if (!dmv && !named && !['vill', 'town', 'fort'].includes(s.kind)) continue; if (off('shape', s) || mn(s.id)) continue;
    if (!inside(s, x, y)) continue; const a = s.shape === 'ellipse' ? Math.PI * s.rx * s.ry : polyArea(s.pts); if (a < ba){ ba = a; best = s.id; } }
  return best; }
// Точка маршруту «прилипає» лише до справжніх місць, а не до безіменного лісу чи снігу.
function mvSnapPlace(x, y){ const id = mvHit(x, y), v = V(), e = elById(v, id); if (!e) return null;
  const ok = e.t === 'pin' || (e.t === 'stamp' && e.o.type !== 'compass') || elNamed(v, id) || (e.t === 'shape' && ['vill', 'town', 'fort'].includes(e.o.kind)); return ok ? id : null; }
function mvHitTrack(sx, sy){ let best = null, bd = 12; for (const t of T.C.track){ if (!onLayer(t)) continue; const [x, y] = mvToScreen(t.x, t.y); const d = Math.hypot(x - sx, y - sy); if (d < bd){ bd = d; best = t; } } return best; }

function mvDown(e){
  try { MV.cv.setPointerCapture(e.pointerId); } catch (er){}
  const p = mvLocal(e); MV.ptrs.set(e.pointerId, p);
  if (MV.ptrs.size === 2){ rulerUp(true); const [a, b] = [...MV.ptrs.values()]; MV.pinch = {d: Math.max(10, Math.hypot(a.x - b.x, a.y - b.y)), s: MV.s, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, ox: MV.ox, oy: MV.oy}; MV.drag = null; return; }
  if (e.pointerType === 'mouse' && e.button !== 0){ if (RL.on) MV.drag = {x0: p.x, y0: p.y, ox: MV.ox, oy: MV.oy, moved: true}; return; }   // з лінійкою мапу рухає права кнопка
  if (RL.on){ rulerDown(p, e); return; }
  const pt = MV.mode === 'route' && isDM() ? mvHitTrack(p.x, p.y) : null;
  MV.drag = {x0: p.x, y0: p.y, ox: MV.ox, oy: MV.oy, moved: false, pt}; }
function mvMove(e){
  const p = mvLocal(e); if (MV.ptrs.has(e.pointerId)) MV.ptrs.set(e.pointerId, p);
  if (MV.pinch && MV.ptrs.size >= 2){ const [a, b] = [...MV.ptrs.values()]; const k = Math.hypot(a.x - b.x, a.y - b.y) / MV.pinch.d; const pi = MV.pinch;
    const s2 = Math.max(MV.minS, Math.min(8, pi.s * k)); const wx = (pi.mx - pi.ox) / pi.s, wy = (pi.my - pi.oy) / pi.s; const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    MV.s = s2; MV.ox = mx - wx * s2; MV.oy = my - wy * s2; MV.auto = false; mvDraw(); return; }
  if (RL.cur){ rulerMove(p); return; }
  const d = MV.drag;
  if (d){ if (!d.moved && Math.hypot(p.x - d.x0, p.y - d.y0) > 5) d.moved = true;
    if (d.moved){ if (d.pt){ const [x, y] = mvToWorld(p.x, p.y); d.pt.x = Math.round(x); d.pt.y = Math.round(y); }
      else { MV.ox = d.ox + p.x - d.x0; MV.oy = d.oy + p.y - d.y0; MV.auto = false; MV.cv.classList.add('grab'); } mvDraw(); }
    return; }
  if (e.pointerType === 'mouse' && MV.hasMap && !RL.on){ const [x, y] = mvToWorld(p.x, p.y);
    const h = MV.mode === 'route' ? (mvHitTrack(p.x, p.y) ? '__pt' : mvHit(x, y)) : MV.mode === 'pin' ? null : mvHit(x, y);
    const id = h === '__pt' ? null : h; MV.cv.classList.toggle('pointer', !!h && MV.mode === 'view'); MV.cv.classList.toggle('cross', MV.mode !== 'view');
    if (id !== MV.hover){ MV.hover = id; mvDraw(); } } }
function mvUp(e, cancel){
  MV.ptrs.delete(e.pointerId);
  if (MV.pinch){ if (MV.ptrs.size < 2) MV.pinch = null; MV.drag = null; return; }
  if (RL.cur){ rulerUp(cancel); return; }
  const d = MV.drag; MV.drag = null; MV.cv.classList.remove('grab'); if (!d || cancel) return;
  if (d.pt && d.moved){ const hit = mvSnapPlace(d.pt.x, d.pt.y); if (hit){ const c = elCenter(V(), hit); d.pt.x = Math.round(c[0]); d.pt.y = Math.round(c[1]); d.pt.loc = hit; } else d.pt.loc = null; changed(); return; }
  if (!d.moved) mvClick(d.x0, d.y0, d.pt); }
function mvClick(sx, sy, pt){
  if (!MV.hasMap) return; const [x, y] = mvToWorld(sx, sy);
  if (MV.mode === 'route' && isDM()){ if (pt){ editTrackPoint(pt.id); return; } const hit = mvSnapPlace(x, y); const c = hit ? elCenter(V(), hit) : [x, y]; addTrackPoint(c, hit); return; }
  if (MV.mode === 'pin' && isDM()){ addPinAt(x, y); return; }
  if (MV.mode === 'minor' && isDM()){ const id = mvHit(x, y); if (id){ setMinor(id, !isMinor(T.C, id)); changed(); setMode('minor'); } return; }
  const hit = mvHit(x, y); if (hit && T.view && T.view.t === 'dossier'){ openView({t: 'dossier', id: hit, back: T.view.back}); return; }   // досьє відкрите — показати досьє клікнутого місця
  selectLoc(hit); }

// ---------- режими (для майстра) ----------
function setMode(m){ MV.mode = m || 'view'; if (MV.mode !== 'view') setRuler(false); if (MV.mode !== 'view' && T.pov) setPov(false); const chip = $('#modeChip');
  if (MV.mode === 'view'){ chip.hidden = true; MV.cv.classList.remove('cross'); }
  else { const party = partyOf(T.C, T.party) || T.C.parties[0];
    chip.innerHTML = MV.mode === 'minor' ? `<span>Важливі місця: клік по місцю — перемкнути. Сірі — неважливі (гравці їх не вибирають і не бачать у списках), золоті — важливі. Важливих: ${minorStats().imp} з ${minorStats().all}</span><button class="btn solid small" data-act="minorAll" data-m="1" title="Позначити неважливими всі місця, крім тих, де вже є опис, записи чи нотатки">Решту — неважливими</button><button class="btn solid small" data-act="minorAll" data-m="">Усі важливі</button><button class="btn primary small" data-act="setMode">Готово</button>`
      : MV.mode === 'route' ? `<span>Маршрут «${esc(party ? party.name : '')}» на ${esc(fmtDay(T.C, T.day, true))}: клік — нова точка, перетягни — зсунути, клік по точці — змінити</span><button class="btn primary small" data-act="setMode">Готово</button>`
      : `<span>Клікни на мапі, де поставити мітку</span><button class="btn solid small" data-act="setMode">Скасувати</button>`;
    chip.hidden = false; MV.cv.classList.add('cross'); }
  mvDraw(); }

// ---------- віконце місця ----------
function mvPlacePop(){ const pop = $('#pop'); if (pop.hidden || !T.sel) return;
  if (matchMedia('(max-width:860px)').matches){ pop.style.left = ''; pop.style.top = ''; return; }
  const b = elBox(V(), T.sel); if (!b) return; const [x1, y1] = mvToScreen(b[0], b[1]), [x2, y2] = mvToScreen(b[2], b[3]);
  const r = MV.stage.getBoundingClientRect(), pw = pop.offsetWidth, ph = pop.offsetHeight, bottom = r.height - mvBottomPad();
  let left = x2 + 22; if (left + pw > r.width - 10) left = x1 - pw - 22; if (left < 10) left = Math.max(10, Math.min(r.width - pw - 10, (x1 + x2) / 2 - pw / 2));
  let top = Math.min((y1 + y2) / 2 - 70, bottom - ph); top = Math.max(10, top);
  pop.style.left = Math.round(left) + 'px'; pop.style.top = Math.round(top) + 'px'; }
