"use strict";
// Модель кампанії. C — повний стан майстра; P = derivePublic(C) — те, що бачать гравці.
// Правила приватності (діють і для майбутніх розділів, без окремого коду):
//  • поле `secret` будь-де — лише для майстра;
//  • об'єкт у масиві з `hidden: true` гравцям не потрапляє;
//  • елементи мапи з редактора (фігури, штампи, тексти) ховаються через C.vis[id] = {hidden: true};
//  • розділи з DM_ONLY не публікуються взагалі.
// Кожен верхньорівневий ключ C — окремий «розділ»: зберігається і публікується окремим рядком JSON (див. app.js flush).

const CAMPAIGN_V = 1;
const DM_ONLY = ['vis', 'pick', 'mapSrc', 'agents', 'aiKey'];   // aiKey — ключ живого посилання для ШІ (js/brief.js)
const PARTY_COLORS = ['#8a1c1c', '#1f4e8a', '#2f6b2a', '#7a4a10', '#5b2a7a', '#0f6b6b'];

function newCampaign(name){
  const cal = clone(DEFAULT_CALENDAR);
  return {
    v: CAMPAIGN_V, name: name || 'Нова кампанія',
    map: null,          // мапа з редактора як є (JSON редактора)
    vis: {},            // id елемента мапи → {hidden: true}
    pick: {},           // що майстер вибирає кліком на мапі: ключ виду (pickKey) → true/false; типово — PICK_OFF
    locs: {},           // id місця → {title, text, secret}: опис місця поверх мапи
    pins: [],           // мітки трекера: {id, x, y, type, size, label, layer /* шар мапи; немає — земля */, hidden}. «Мітки → редактор» робить їх штампами мапи з тим самим id
    // kmPer — масштаб мапи: км в одиниці мапи (число; немає — KM_PER з js/ruler.js). Видно гравцям
    minor: {},          // id місця → true: неважливе (гравці його не вибирають, його немає в списках місць). Видно гравцям
    mapSrc: null,       // звідки мапа: {lib: id у бібліотеці редактора (localStorage того ж сайту), updated} — для «Оновити з редактора»
    calendar: cal,
    now: dateToDay(cal, 66, 0, 1),     // «сьогодні» в грі: 1 Лихоночі 66 ЕР
    chars: [],          // {id, name, player, color, text, img /* портрет: assets/… */, secret, hidden}
    parties: [{id: 'g1', name: 'Загін', color: PARTY_COLORS[0]}],
    track: [],          // точки маршруту: {id, party, day, seq, x, y, layer /* шар мапи; немає — земля */, loc, note}
    sessions: [],       // {id, n, title, real, text, secret}
    entries: [],        // журнал: {id, day, seq /* порядок у межах дня */, session, title, text, locs[], chars[], docs[], hidden, secret}
    docs: [],           // роздатки: {id, title, type:'text'|'image', text, file, src, day, session, loc, hidden, secret}
    lore: [],           // знання (вкладка журналу): {id:'k…', title, section, locs: [id місць], day, session, text, src /* assets/….md */, img, to: [id персонажів; порожньо — усім], hidden, secret}
    loreSecs: [],       // порядок секцій знань (назви; '' — «Загальне»); без запису — за першою появою
    news: [],           // газета: {id:'w…', title /* назва газети */, day, src /* зображення */, text, hidden}
    agents: [],         // агенти — лише майстру (DM_ONLY): фракції й особи з цілями, ресурсами, страхами, планами й кроками (js/agents.js)
    statusLog: [],      // історія статусу: {id:'y…', s: id запису, day, ev:'base'|'add'|'upd'|'del', snap} — ведеться сама (js/stlog.js)
    status: [],         // статус загону: {id:'z…', kind:'relation'|'problem'|'region'|'perk', title, text, img, level /* -3…3: ставлення до загону */, levels /* {id персонажа: -3…3} — окремо до персонажа */, who: [id персонажів; порожньо — загін], loc, hidden, secret}
  };
}
// Кампанії, створені ще зі звичайним календарем і без жодної дати, переходять на календар Сюзеренату (лише в майстра).
function upgradeCalendar(C){
  // перша версія календаря Сюзеренату мала повню Сивара 15 Лихоночі; канон — ніч на Новий рік (30 Золотня)
  const siv = C.calendar && Array.isArray(C.calendar.moons) && C.calendar.moons.find(m => m.name === 'Сивар' && m.period === 180 && m.full === 14);
  if (siv){ siv.full = 359; return true; }
  if (JSON.stringify(C.calendar) !== JSON.stringify(PLAIN_CALENDAR)) return false;
  if (C.entries.length || C.track.length || C.docs.length || C.sessions.length) return false;
  const old = dateToDay(PLAIN_CALENDAR, 1000, 0, 1); C.calendar = clone(SUZERAIN_CALENDAR);
  if (C.now === old) C.now = dateToDay(C.calendar, 66, 0, 1); return true; }
function migrateCampaign(C){
  C = C || {}; const d = newCampaign(C.name);
  if (C.statusLog === undefined && Array.isArray(C.status) && C.status.length) C.statusLog = stBase(C.status, C.now || 0);   // кампанії, де історії ще не вели
  for (const k in d){ if (C[k] === undefined || C[k] === null && k !== 'map') C[k] = d[k]; }
  for (const k of ['pins', 'chars', 'parties', 'track', 'sessions', 'entries', 'docs', 'lore', 'news', 'status', 'statusLog', 'agents']) if (!Array.isArray(C[k])) C[k] = [];
  for (const k of ['vis', 'locs', 'pick']) if (!C[k] || typeof C[k] !== 'object' || Array.isArray(C[k])) C[k] = {};
  if (C.map && Array.isArray(C.map.shapes) && (C.map.layer | 0)) normalizeMap(C.map);
  if (!C.parties.length) C.parties.push({id: 'g1', name: 'Загін', color: PARTY_COLORS[0]});
  for (const e of C.entries){ if (!Array.isArray(e.locs)) e.locs = []; if (!Array.isArray(e.chars)) e.chars = []; if (!Array.isArray(e.docs)) e.docs = []; }
  fixMonthGen(C.calendar); C.v = CAMPAIGN_V; return C;
}

// Мапа з редактора: масиви на місці, у кожного елемента є id (s… — фігури, d… — штампи й тексти).
// Шари (як у редакторі): земля (шар 0) завжди лежить у shapes/stamps/texts, решта — у layers[n] = {shapes, stamps, texts}
// (n > 0 — летючі острови, n < 0 — підземелля). Редактор зберігає активним той шар, де зупинився, тож тут повертаємо землю на місце.
function normalizeMap(m){
  if (!m || !Array.isArray(m.shapes)) throw new Error('Це не мапа редактора: немає shapes');
  if (!Array.isArray(m.stamps)) m.stamps = []; if (!Array.isArray(m.texts)) m.texts = [];
  if (!m.layers || typeof m.layers !== 'object' || Array.isArray(m.layers)) m.layers = {};
  const cur = m.layer | 0;
  if (cur){ m.layers[cur] = {shapes: m.shapes, stamps: m.stamps, texts: m.texts}; const g = m.layers[0] || {}; delete m.layers[0]; m.shapes = g.shapes || []; m.stamps = g.stamps || []; m.texts = g.texts || []; }
  m.layer = 0;
  for (const k of Object.keys(m.layers)){ const o = m.layers[k];
    if (!o || !Number.isInteger(+k) || +k === 0){ delete m.layers[k]; continue; }
    for (const a of ['shapes', 'stamps', 'texts']) if (!Array.isArray(o[a])) o[a] = [];
    if (!o.shapes.length && !o.stamps.length && !o.texts.length) delete m.layers[k]; }
  if (!Object.keys(m.layers).length) delete m.layers;
  if (typeof migrateNature === 'function') migrateNature(m);
  const L = mapLayerNums(m).map(k => mapLayer(m, k));
  let n = 1; const num = id => +String(id || '').slice(1) || 0;
  for (const l of L) for (const o of l.shapes.concat(l.stamps, l.texts)) n = Math.max(n, num(o.id) + 1);
  for (const l of L){ for (const s of l.shapes) if (!s.id) s.id = 's' + (n++); for (const o of l.stamps.concat(l.texts)) if (!o.id) o.id = 'd' + (n++); }
  m.W = Math.round(m.W || 3200); m.H = Math.round(m.H || 1513); return m;
}
function mapLayerNums(m){ const s = new Set([0]); for (const k of Object.keys((m && m.layers) || {})) if (Number.isInteger(+k)) s.add(+k); return [...s].sort((a, b) => b - a); }
function mapLayer(m, n){ if (!m) return {shapes: [], stamps: [], texts: []}; if (!n) return {shapes: m.shapes || [], stamps: m.stamps || [], texts: m.texts || []};
  const o = m.layers && m.layers[n]; return {shapes: (o && o.shapes) || [], stamps: (o && o.stamps) || [], texts: (o && o.texts) || []}; }
// Усі елементи всіх шарів одним списком + шар кожного id. Кешується за посиланням на мапу (мапу міняють цілою копією).
const MAP_ALL = new WeakMap();
function mapAll(m){ if (!m) return {shapes: [], stamps: [], texts: [], lay: new Map()}; let a = MAP_ALL.get(m); if (a) return a;
  a = {shapes: [], stamps: [], texts: [], lay: new Map()};
  for (const n of mapLayerNums(m)){ const l = mapLayer(m, n); for (const k of ['shapes', 'stamps', 'texts']) for (const o of l[k]){ a[k].push(o); a.lay.set(o.id, n); } }
  MAP_ALL.set(m, a); return a; }
// шар місця: мітка — свій layer, елемент мапи — шар, де він лежить
function elLayer(v, id){ if (!id || !v) return 0; const p = (v.pins || []).find(x => x.id === id); if (p) return p.layer | 0; return mapAll(mapOf(v)).lay.get(id) || 0; }

// ================= що бачать гравці =================
function stripSecrets(v){
  if (Array.isArray(v)) return v.filter(x => !(x && typeof x === 'object' && x.hidden === true)).map(stripSecrets);
  if (v && typeof v === 'object'){ const o = {}; for (const k in v){ if (k === 'secret' || k === 'hidden') continue; o[k] = stripSecrets(v[k]); } return o; }
  return v;
}
function elHidden(C, id){ if (!id || !C) return false; const p = (C.pins || []).find(x => x.id === id); if (p) return !!p.hidden; return !!(C.vis && C.vis[id] && C.vis[id].hidden); }
function setElHidden(C, id, h){ const p = C.pins.find(x => x.id === id); if (p){ p.hidden = !!h; return; } if (h) C.vis[id] = {hidden: true}; else delete C.vis[id]; }
function publicMap(C){ const m = C.map, keep = o => !elHidden(C, o.id), o = {};
  for (const k in m){ if (k === 'shapes' || k === 'stamps' || k === 'texts') o[k] = (m[k] || []).filter(keep);
    else if (k === 'layers'){ o.layers = {};   // шар, де все приховано, гравцям не показується зовсім
      for (const n in m.layers){ const l = mapLayer(m, +n), p = {shapes: l.shapes.filter(keep), stamps: l.stamps.filter(keep), texts: l.texts.filter(keep)}; if (p.shapes.length || p.stamps.length || p.texts.length) o.layers[n] = p; } }
    else if (k !== 'exportRect') o[k] = m[k]; }
  return o; }
function derivePublic(C){
  const P = {};
  for (const k of Object.keys(C)){
    if (DM_ONLY.includes(k)) continue;
    if (k === 'map') P.map = C.map ? publicMap(C) : null;
    else if (k === 'locs'){ P.locs = {}; for (const id in C.locs){ if (elHidden(C, id)) continue; const L = stripSecrets(C.locs[id]); if (L.title || L.text) P.locs[id] = L; } }
    else P[k] = stripSecrets(C[k]);
  }
  return P;
}
function docFileIds(docs){ return (docs || []).filter(d => d.type === 'image' && d.file).map(d => d.file); }

// ================= елементи мапи як місця =================
function mapOf(v){ return (v && v.map) || {shapes: [], stamps: [], texts: []}; }
function elById(v, id){
  if (!id || !v) return null;
  const a = mapAll(mapOf(v)); let o = (v.pins || []).find(p => p.id === id); if (o) return {t: 'pin', o, n: o.layer | 0};
  if ((o = a.shapes.find(s => s.id === id))) return {t: 'shape', o, n: a.lay.get(id) || 0};
  if ((o = a.stamps.find(s => s.id === id))) return {t: 'stamp', o, n: a.lay.get(id) || 0};
  if ((o = a.texts.find(s => s.id === id))) return {t: 'text', o, n: a.lay.get(id) || 0};
  return null;
}
function elKind(e){ const k = elKind0(e); return e && e.n ? k + ' · ' + layerName(e.n) : k; }
function elKind0(e){
  if (!e) return ''; const o = e.o;
  if (e.t === 'pin') return 'Мітка' + (STAMPS[o.type] && o.type !== 'poi' ? ' · ' + STAMPS[o.type].name : '');
  if (e.t === 'stamp') return (STAMPS[o.type] || {}).name || 'Штамп';
  if (e.t === 'text') return 'Напис';
  if (o.kind === 'terrain') return (TERRAINS[o.terrain] || {}).name || 'Ландшафт';
  return KIND_NAME[o.kind] || o.kind;
}
// Вид елемента мапи для налаштування «що вибирається кліком» (лише майстру; назване, описане чи згадане вибирається завжди).
function pickKey(e){ if (!e) return ''; const o = e.o;
  if (e.t === 'stamp') return 'stamp:' + o.type; if (e.t === 'text') return 'text'; if (e.t !== 'shape') return '';
  return o.kind === 'terrain' ? 'terrain:' + (TERRAINS[o.terrain] ? o.terrain : 'steppe') : o.kind; }
function pickName(k){ if (k === 'text') return 'Написи'; const [a, b] = k.split(':');
  if (a === 'stamp') return (STAMPS[b] || {}).name || b; if (a === 'terrain') return (TERRAINS[b] || {}).name || b; return KIND_NAME[a] || a; }
const PICK_OFF = k => k === 'land' || k === 'region' || k === 'marsh' || k.startsWith('terrain:') || k === 'stamp:compass';
function canPick(C, k){ const p = C && C.pick && C.pick[k]; return typeof p === 'boolean' ? p : !PICK_OFF(k); }
function elName(v, id){
  const L = (v.locs || {})[id]; if (L && L.title) return L.title;
  const e = elById(v, id); if (!e) return 'Невідоме місце';
  if (e.o.label) return e.o.label;
  if (e.t === 'text' && e.o.text) return String(e.o.text).split('\n')[0].slice(0, 60);
  return elKind(e);
}
function hasLocInfo(v, id){ const L = (v.locs || {})[id]; return !!(L && (L.title || L.text || L.secret)); }
function elNamed(v, id){ const e = elById(v, id); return !!e && (hasLocInfo(v, id) || !!e.o.label || e.t === 'pin' || (e.t === 'text' && !!e.o.text)); }
function pinStamp(p){ return {x: p.x, y: p.y, type: STAMPS[p.type] ? p.type : 'poi', size: p.size || 30, label: p.label || '', labelSize: p.labelSize || 22, labelPos: p.labelPos, halo: true}; }
function elBox(v, id){ const e = elById(v, id); if (!e) return null; const o = e.o;
  if (e.t === 'pin') return stampBox(pinStamp(o)); if (e.t === 'stamp') return stampBox(o);
  if (e.t === 'text') return [o.x, o.y, o.x + o.w, o.y + o.h];
  return bbox(shapePts(o)); }
// Точка «всередині» місця: для зон — найглибша точка (щоб маркер загону не опинився поза зоною).
function elCenter(v, id){ const e = elById(v, id); if (!e) return null; const o = e.o;
  if (e.t === 'pin' || e.t === 'stamp') return [o.x, o.y];
  if (e.t === 'text') return [o.x + o.w / 2, o.y + o.h / 2];
  if (o.shape === 'line'){ const p = o.pts; return p[Math.floor(p.length / 2)].slice(); }
  const b = bbox(shapePts(o)); let best = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2], bd = -1;
  for (let i = 1; i < 16; i++) for (let j = 1; j < 16; j++){ const x = b[0] + (b[2] - b[0]) * i / 16, y = b[1] + (b[3] - b[1]) * j / 16; if (!inside(o, x, y)) continue; const d = depthIn(o, x, y); if (d > bd){ bd = d; best = [x, y]; } }
  return best; }
// Список місць для вибору у формах: усе, що має назву або опис, плюс мітки.
const isMinor = (v, id) => !!(v && v.minor && v.minor[id]);
function locOptions(v, extraId){
  const out = [], seen = new Set(); const add = id => { if (seen.has(id) || !elById(v, id) || (isMinor(v, id) && id !== extraId)) return; seen.add(id); out.push({id, name: elName(v, id), kind: elKind(elById(v, id))}); };
  for (const p of v.pins || []) add(p.id);
  const m = mapAll(mapOf(v)); for (const o of m.stamps.concat(m.texts, m.shapes)) if (o.type !== 'compass' && elNamed(v, o.id)) add(o.id);
  for (const id in v.locs || {}) add(id);
  if (extraId) add(extraId);
  return out.sort((a, b) => collator.compare(a.name, b.name));
}

// ================= запити =================
const byDay = (a, b) => (a.day ?? -1e9) - (b.day ?? -1e9) || (a.seq || 0) - (b.seq || 0);
function entriesAt(v, id){ return allEntries(v).filter(e => (e.locs || []).includes(id)).sort(byDay); }
function docsAt(v, id){ return (v.docs || []).filter(d => d.loc === id).sort(byDay); }
function visitsAt(v, id){ return (v.track || []).filter(t => t.loc === id).sort(byDay); }
function partyPts(v, pid){ return (v.track || []).filter(t => t.party === pid).sort(byDay); }
function partyAt(v, pid, day){ let last = null; for (const t of partyPts(v, pid)){ if (t.day <= day) last = t; else break; } return last; }
function charOf(v, id){ return (v.chars || []).find(c => c.id === id); }
function docOf(v, id){ return (v.docs || []).find(d => d.id === id); }
function sessionOf(v, id){ return id ? (v.sessions || []).find(s => s.id === id) : null; }
function partyOf(v, id){ return (v.parties || []).find(p => p.id === id); }
function eventDays(v){ const s = new Set(); for (const e of v.entries || []) if (e.day != null) s.add(e.day); for (const t of v.track || []) s.add(t.day); for (const d of v.docs || []) if (d.day != null) s.add(d.day);
  return [...s].sort((a, b) => a - b); }
// Найближче назване місце до точки (для підпису «загін біля …»).
function placeNear(v, x, y, maxD){ let best = null, bd = maxD || 160;
  for (const o of locOptions(v)){ const c = elCenter(v, o.id); if (!c) continue; const d = Math.hypot(c[0] - x, c[1] - y); if (d < bd){ bd = d; best = o; } } return best; }
function pointName(v, t){ if (t.loc && elById(v, t.loc)) return elName(v, t.loc); const n = placeNear(v, t.x, t.y); return n ? 'біля: ' + n.name : 'у дорозі'; }
