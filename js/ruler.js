"use strict";
// Лінійка (кнопка справа знизу, і гравцям, і майстру): малюєш криву — видно відстань і час у дорозі.
// Крива лише на цьому екрані, ніде не зберігається. Тягнути — вільна крива; клік — пряма до точки; почати біля кінця — продовжити.
// Масштаб — C.kmPer (км в одиниці мапи, змінює майстер на панелі лінійки; публікується), типово KM_PER:
//  • Василісків острів — до 200 км у діаметрі (волт лору) і 736 одиниць завширшки на мапі Крайтрену → 0,27 км;
//  • звірка: перший день загону (10→11 Лихоночі), 226 одиниць дорогою, — 61 км: конвой автокарет із зупинками й пересадками.
const KM_PER = .27;
// km/год у середньому з дрібними зупинками; h — годин руху на добу (24 — їде, пливе чи летить без ночівлі).
const TRAVEL = [
  {name: 'Пішки', v: 4.8, h: 8},
  {name: 'Верхи', v: 7, h: 8},
  {name: 'Вітрильник', v: 9, h: 24},
  {name: 'Автокарета', v: 25, h: 10},
  {name: 'Залізниця', v: 45, h: 24},
  {name: 'Повітроплав', v: 70, h: 24},
];
// segs — шматки кривої (кожен починається з кінця попереднього), cur — той, що малюється; prev — що було до нього
const RL = {on: false, segs: [], cur: null, prev: null};

const kmPer = () => { const v = V(), k = +(v && v.kmPer); return k > 0 ? k : KM_PER; };
const rulerPts = () => (RL.cur ? RL.segs.concat([RL.cur.pts]) : RL.segs).flat();
function rulerLen(pts){ let l = 0; for (let i = 1; i < pts.length; i++) l += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); return l; }
// Тремтіння руки подовжує криву — спрощуємо (Дуглас — Пекер).
function rulerSimplify(pts, eps){ if (pts.length < 3) return pts; const a = pts[0], b = pts[pts.length - 1], dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy; let m = 0, mi = 0;
  for (let i = 1; i < pts.length - 1; i++){ const p = pts[i], t = L2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2)) : 0, d = Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t); if (d > m){ m = d; mi = i; } }
  return m <= eps ? [a, b] : rulerSimplify(pts.slice(0, mi + 1), eps).slice(0, -1).concat(rulerSimplify(pts.slice(mi), eps)); }

function fmtKm(km){ return (km < 10 ? (Math.round(km * 10) / 10).toString().replace('.', ',') : Math.round(km).toLocaleString('uk-UA')) + ' км'; }
function fmtTravel(hours, perDay){
  if (hours < 1) return Math.max(5, Math.round(hours * 12) * 5) === 60 ? '1 год' : Math.max(5, Math.round(hours * 12) * 5) + ' хв';
  if (hours < perDay && hours < 10){ const q = Math.round(hours * 4) / 4, h = Math.floor(q), m = Math.round((q - h) * 60); if (q < perDay) return h + ' год' + (m ? ' ' + m + ' хв' : ''); }
  const all = Math.round(hours), d = Math.floor(all / perDay), h = all - d * perDay;
  const days = perDay === 24 ? plural(d, 'доба', 'доби', 'діб') : plural(d, 'день', 'дні', 'днів');
  return d ? days + (h ? ' ' + h + ' год' : '') : h + ' год'; }

// ---------- малювання на мапі (викликають mvDown / mvMove / mvUp) ----------
function rulerDown(p, e){ const w = mvToWorld(p.x, p.y), pts = rulerPts(), end = pts[pts.length - 1]; RL.prev = RL.segs;
  let near = false; if (end){ const [x, y] = mvToScreen(end[0], end[1]); near = Math.hypot(x - p.x, y - p.y) <= (e.pointerType === 'mouse' ? 16 : 28); }
  RL.cur = {x0: p.x, y0: p.y, at: w, near, moved: false, pts: near ? [end] : []}; }
function rulerMove(p){ const c = RL.cur; if (!c.moved){ if (Math.hypot(p.x - c.x0, p.y - c.y0) <= 5) return; c.moved = true; if (!c.near){ RL.segs = []; c.pts = [c.at]; } }
  const w = mvToWorld(p.x, p.y), l = c.pts[c.pts.length - 1]; if (Math.hypot(w[0] - l[0], w[1] - l[1]) * MV.s < 3) return; c.pts.push(w); rulerNums(); mvDraw(); }
function rulerUp(cancel){ const c = RL.cur; RL.cur = null; if (!c) return;
  if (cancel) RL.segs = RL.prev;
  else if (c.moved){ if (c.pts.length > 1) RL.segs = RL.segs.concat([rulerSimplify(c.pts, 1.5 / MV.s)]); else RL.segs = RL.prev; }
  else if (!c.near){ const pts = rulerPts(), end = pts[pts.length - 1]; RL.segs = RL.segs.concat([end ? [end, c.at] : [c.at]]); }
  renderRuler(); mvDraw(); }

function rulerPaint(g, px){ if (!RL.on) return; const pts = rulerPts(); if (!pts.length) return; const a = pts[0], b = pts[pts.length - 1];
  g.save(); g.lineJoin = g.lineCap = 'round';
  if (pts.length > 1){ const path = pathOf(pts, false); g.strokeStyle = 'rgba(246,238,214,.95)'; g.lineWidth = 7 * px; g.stroke(path); g.strokeStyle = '#1f4e8a'; g.lineWidth = 3 * px; g.stroke(path); }
  for (const p of pts.length > 1 ? [a, b] : [a]){ g.beginPath(); g.arc(p[0], p[1], 5.5 * px, 0, Math.PI * 2); g.fillStyle = '#f6eed6'; g.fill(); g.lineWidth = 2.6 * px; g.strokeStyle = '#1f4e8a'; g.stroke(); }
  if (pts.length > 1){ const t = fmtKm(rulerLen(pts) * kmPer()); g.font = `600 ${14 * px}px Inter, sans-serif`; const w = g.measureText(t).width + 14 * px, h = 22 * px, x = b[0] - w / 2, y = b[1] - h - 12 * px;
    g.fillStyle = '#f6eed6'; g.strokeStyle = '#1f4e8a'; g.lineWidth = 1.2 * px; g.beginPath(); g.rect(x, y, w, h); g.fill(); g.stroke(); g.fillStyle = INK; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, b[0], y + h / 2 + .5 * px); }
  g.restore(); }

// ---------- панель ----------
function rulerRows(){ const km = rulerLen(rulerPts()) * kmPer(), has = km > 0;
  return `<div class="rl-km">${has ? '≈ ' + fmtKm(km) : 'Намалюй шлях на мапі'}</div><dl class="rl-rows">${TRAVEL.map(t => `<div title="${t.h === 24 ? 'У русі цілу добу' : t.h + ' год руху на день, решта — відпочинок'}"><dt>${t.name}<small>${String(t.v).replace('.', ',')} км/год${t.h === 24 ? '' : ' · ' + t.h + ' год/день'}</small></dt><dd>${has ? fmtTravel(km / t.v, t.h) : '—'}</dd></div>`).join('')}</dl>`; }
function rulerNums(){ const el = $('#rlNums'); if (el) el.innerHTML = rulerRows(); }
function renderRuler(){ const p = $('#rulerPanel'), b = $('#rulerBtn'); p.hidden = !RL.on; b.setAttribute('aria-pressed', String(RL.on)); if (!RL.on) return;
  const n = RL.segs.length;
  p.innerHTML = `<div class="lk-head"><b>Відстань і час</b><small></small><button type="button" class="x" data-rl="close" aria-label="Закрити">×</button></div><div id="rlNums">${rulerRows()}</div>
    <div class="toolrow"><button type="button" class="btn solid small" data-rl="undo" ${n ? '' : 'disabled'}>Крок назад</button><button type="button" class="btn solid small" data-rl="clear" ${n ? '' : 'disabled'}>Стерти</button></div>
    <p class="hint">Тягни — крива, клік — пряма до точки. Почни від кінця лінії, щоб продовжити її.</p>
    ${dmView() ? `<label class="rl-scale"><span>Ширина мапи, км</span><input type="number" id="rlScale" min="1" step="1" value="${Math.round(W * kmPer())}" title="Масштаб мапи: діє для всіх гравців. Порожньо — типовий"></label>` : ''}`; }
function setRuler(on){ on = !!on; if (on && !MV.hasMap){ toast('Мапи ще немає'); return; } if (on === RL.on) return;
  RL.on = on; RL.segs = []; RL.cur = null;
  if (on){ if (MV.mode !== 'view'){ setMode('view'); if (dmView()) renderTab(); } if (T.sel) selectLoc(null); MV.hover = null; $('#lookPanel').hidden = true; $('#lookBtn').setAttribute('aria-expanded', 'false'); }
  MV.cv.classList.remove('pointer'); MV.cv.classList.toggle('cross', on || MV.mode !== 'view'); renderRuler(); mvDraw(); }
function bindRuler(){ $('#rulerBtn').addEventListener('click', () => setRuler(!RL.on)); const p = $('#rulerPanel');
  p.addEventListener('click', e => { const b = e.target.closest('[data-rl]'); if (!b) return; const k = b.dataset.rl;
    if (k === 'close') return setRuler(false); RL.segs = k === 'undo' ? RL.segs.slice(0, -1) : []; renderRuler(); mvDraw(); });
  p.addEventListener('change', e => { if (e.target.id !== 'rlScale' || !isDM()) return; const w = parseFloat(e.target.value);
    if (w > 0) T.C.kmPer = +(w / W).toFixed(5); else delete T.C.kmPer; changed(); renderRuler(); }); }
