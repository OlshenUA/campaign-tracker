"use strict";
// Історія статусу: коли запис з'явився, змінився чи зник (за датою в грі). Ведеться сама: changed() майстра → stTrack порівнює
// публічну версію C.status з останніми знімками й дописує подію. C.statusLog: [{id:'y…', s: id запису, day, ev, snap}], у порядку подій кожного запису.
//   ev: base — уже був, коли почали вести історію; add — з'явився (або його відкрили гравцям); upd — змінився; del — зник (видалили чи сховали).
//   snap — знімок публічних полів (STL_F) після події; у del — останній перед зникненням.
// Зміни того самого дня зливаються в одну. Таємне й приховане сюди не потрапляє, тож розділ публікується як є; особисте фільтрує playerView.
const STL_F = ['kind', 'rtype', 'faction', 'title', 'text', 'img', 'level', 'levels', 'who', 'loc'];
function stSnap(s){ const o = {}; for (const k of STL_F){ let x = s[k]; if (x == null || x === '' || x === 0 || (Array.isArray(x) && !x.length)) continue;
    if (k === 'levels'){ const y = {}; for (const c of Object.keys(x).sort()) if (x[c] != null) y[c] = x[c]; if (!Object.keys(y).length) continue; x = y; }
    o[k] = x; } return clone(o); }
const stSame = (a, b) => JSON.stringify(stSnap(a || {})) === JSON.stringify(stSnap(b || {}));
const stBase = (status, day) => stripSecrets(status || []).map(s => ({id: newId('y'), s: s.id, day, ev: 'base', snap: stSnap(s)}));
// day — дата зміни в грі; minor — дрібна правка: переписати останній знімок, події не додавати.
function stTrack(C, day, minor){
  if (!Array.isArray(C.statusLog)) C.statusLog = stBase(C.status, day);
  const log = C.statusLog, lastOf = id => { for (let i = log.length - 1; i >= 0; i--) if (log[i].s === id) return log[i]; return null; }, drop = e => log.splice(log.indexOf(e), 1), seen = new Set();
  for (const s of stripSecrets(C.status || [])){ seen.add(s.id); const snap = stSnap(s); let l = lastOf(s.id);
    if (l && l.ev === 'del' && l.day >= day){ drop(l); l = lastOf(s.id); }   // зник і повернувся того самого дня — ніби й не зникав
    if (!l || l.ev === 'del'){ log.push({id: newId('y'), s: s.id, day, ev: 'add', snap}); continue; }
    if (stSame(l.snap, snap)) continue;
    if (minor || (l.day >= day && l.ev !== 'base')){ l.snap = snap; if (l.ev === 'upd'){ const i = log.indexOf(l); let p = null; for (let j = i - 1; j >= 0; j--) if (log[j].s === s.id){ p = log[j]; break; } if (p && p.ev !== 'del' && stSame(p.snap, snap)) drop(l); } }
    else log.push({id: newId('y'), s: s.id, day: Math.max(day, l.day), ev: 'upd', snap}); }
  for (const id of new Set(log.map(e => e.s))){ if (seen.has(id)) continue; const l = lastOf(id); if (l.ev === 'del') continue;
    if (l.ev === 'add' && l.day >= day) drop(l); else log.push({id: newId('y'), s: id, day: Math.max(day, l.day), ev: 'del', snap: l.snap}); } }

// ---------- читання ----------
// Події одного запису; зміни, яких глядач не бачить (чуже особисте ставлення), пропускаються.
function stEvents(v, id){ const out = []; for (const e of v.statusLog || []){ if (e.s !== id) continue; const p = out[out.length - 1]; if (e.ev === 'upd' && p && p.ev !== 'del' && stSame(p.snap, e.snap)) continue; out.push(e); } return out; }
// Статус загону станом на день: останні знімки подій, що сталися не пізніше.
function statusAt(v, day){ const at = new Map(); for (const e of v.statusLog || []) if (e.day <= day) at.set(e.s, e);
  const ord = (v.status || []).map(s => s.id), k = id => { const i = ord.indexOf(id); return i < 0 ? 1e6 : i; };
  return [...at.values()].filter(e => e.ev !== 'del').map(e => Object.assign({id: e.s}, e.snap)).sort((a, b) => k(a.id) - k(b.id)); }
const stFrom = v => (v.statusLog || []).reduce((m, e) => Math.min(m, e.day), Infinity);   // з якого дня ведеться історія
function stWhen(v, id){ const ev = stEvents(v, id); if (!ev.length) return ''; const d = e => esc(fmtDay(v, e.day, true));
  const a = ev.slice().reverse().find(e => e.ev === 'add' || e.ev === 'base'), u = ev[ev.length - 1];
  return [a ? (a.ev === 'base' ? `у статусі щонайменше з ${d(a)}` : `${ev.indexOf(a) ? 'знову з\'явилося' : 'з\'явилося'} ${d(a)}`) : '', u.ev === 'upd' ? `оновлено ${d(u)}` : ''].filter(Boolean).join(' · '); }
// Що змінилося між двома знімками (HTML).
function stDiff(v, a, b){ a = a || {}; b = b || {}; const out = [], nm = id => esc(((v.status || []).find(x => x.id === id) || {}).title || 'інша'), lv = x => relBadge(x || 0);
  if (a.title !== b.title) out.push(`назва: «${esc(a.title || '')}» → «${esc(b.title || '')}»`);
  if ((a.level || 0) !== (b.level || 0)) out.push(`ставлення: ${lv(a.level)} → ${lv(b.level)}`);
  for (const c of new Set([...Object.keys(a.levels || {}), ...Object.keys(b.levels || {})])){ const x = (a.levels || {})[c], y = (b.levels || {})[c], ch = charOf(v, c); if (x === y || !ch) continue;
    out.push(`${esc(ch.name)}: ${x == null ? 'як до загону' : lv(x)} → ${y == null ? 'як до загону' : lv(y)}`); }
  if ((a.faction || '') !== (b.faction || '')) out.push(b.faction ? `фракція: ${nm(b.faction)}` : 'уже без фракції');
  if ((a.kind || '') !== (b.kind || '')) out.push(`тепер це «${esc((STATUS_KINDS[b.kind] || STATUS_KINDS.problem).one)}»`);
  if ((a.who || []).join() !== (b.who || []).join()) out.push('стосується: ' + ((b.who || []).map(c => esc((charOf(v, c) || {}).name || '')).filter(Boolean).join(', ') || 'усього загону'));
  if ((a.loc || '') !== (b.loc || '')) out.push(b.loc && elById(v, b.loc) ? 'місце: ' + esc(elName(v, b.loc)) : 'змінено місце');
  if ((a.text || '') !== (b.text || '')) out.push('змінено опис');
  if ((a.img || '') !== (b.img || '')) out.push('інше зображення');
  return out; }
const STL_EV = {base: ['•', 'уже було'], add: ['＋', 'з\'явилося'], upd: ['✎', 'оновлено'], del: ['✕', 'зникло']};
function stEventHtml(v, e, prev, noTitle){ const [ic, nm] = STL_EV[e.ev] || STL_EV.upd, df = e.ev === 'upd' && prev ? stDiff(v, prev.snap, e.snap) : [];
  const txtCh = e.ev === 'upd' && prev && (prev.snap.text || '') !== (e.snap.text || ''), more = txtCh ? `<div class="stl-c"><div><small>було</small><div class="md notoc">${md(prev.snap.text || '—')}</div></div><div><small>стало</small><div class="md notoc">${md(e.snap.text || '—')}</div></div></div>` : e.ev !== 'upd' && e.snap.text ? `<div class="md notoc">${md(e.snap.text)}</div>` : '';
  const head = `<span class="stl-i ${e.ev}">${ic}</span>${noTitle ? `<b>${esc(fmtDay(v, e.day, true))}</b>` : `<b>${esc(e.snap.title || 'Без назви')}</b>`} <span class="muted">${nm}</span>${df.length ? `<span class="stl-d">${df.join('; ')}</span>` : ''}`;
  const tool = dmView() ? `<button class="btn small" data-act="stlEdit" data-id="${esc(e.id)}" title="Змінити дату або прибрати з історії">✎</button>` : '';
  return `<div class="stl ${e.ev}">${more ? `<details><summary>${head}</summary>${more}</details>` : `<div class="stl-h">${head}</div>`}${tool}</div>`; }
// Під записом статусу: коли з'явився й оновився; «історія» розгортає всі події (T.stHist).
function stWhenHtml(v, id){ const w = stWhen(v, id); if (!w) return ''; const ev = stEvents(v, id), open = !!(T.stHist || {})[id];
  return `<div class="st-when"><span>${w}</span>${ev.length > 1 ? `<button class="link" data-act="stHist" data-id="${esc(id)}" aria-expanded="${open}">${open ? 'сховати історію' : 'історія'}</button>` : dmView() ? `<button class="link" data-act="stlEdit" data-id="${esc(ev[0].id)}">дата</button>` : ''}</div>${open && ev.length > 1 ? `<div class="stl-list">${ev.map((e, i) => stEventHtml(v, e, ev[i - 1], true)).join('')}</div>` : ''}`; }
ACT.stHist = d => { T.stHist = T.stHist || {}; T.stHist[d.id] = !T.stHist[d.id]; renderView(); };
ACT.stlEdit = d => stlEdit(d.id);
ACT.stAtNow = () => { T.stAt = null; renderView(); };
// Глава «Історія змін»: за днями, від найновіших; перший знімок — одним рядком.
function stlChapter(v){ const days = new Map(), ids = new Set((v.statusLog || []).map(e => e.s));
  for (const id of ids) stEvents(v, id).forEach((e, i, a) => { if (!days.has(e.day)) days.set(e.day, []); days.get(e.day).push([e, a[i - 1]]); });
  if (!days.size) return '';
  const body = [...days.keys()].sort((a, b) => b - a).map(d => { const arr = days.get(d), bs = arr.filter(x => x[0].ev === 'base'), rest = arr.filter(x => x[0].ev !== 'base');
    return `<div class="stl-day"><h4>${esc(fmtDay(v, d))}</h4>${rest.map(([e, p]) => stEventHtml(v, e, p)).join('')}${bs.length ? `<p class="muted">Звідси ведеться історія: тоді у статусі вже було ${plural(bs.length, 'запис', 'записи', 'записів')}.</p>` : ''}</div>`; }).join('');
  return chapter('st-log', 'Історія змін', body, {sub: 'що з\'явилося, змінилося й зникло'}); }
function stDaySelect(v){ const ds = [...new Set((v.statusLog || []).map(e => e.day))].sort((a, b) => b - a);
  return `<label class="st-at"><span>Стан на</span><select id="stAt"><option value="">зараз</option>${ds.map(d => `<option value="${d}" ${T.stAt === d ? 'selected' : ''}>${esc(fmtDay(v, d))}</option>`).join('')}</select></label>`; }
function stlEdit(id){ const C = T.C, log = C.statusLog, e = log.find(x => x.id === id); if (!e) return; const own = log.filter(x => x.s === e.s), i = own.indexOf(e), lo = i ? own[i - 1].day : -Infinity, hi = own[i + 1] ? own[i + 1].day : Infinity;
  openDialog({title: `${e.snap.title || 'Статус'}: ${(STL_EV[e.ev] || [])[1]}`, noFocus: true,
    body: `<div class="field"><span>Коли це сталося (дата в грі)</span>${dateInput(C, 'stl', e.day)}</div>${e.ev === 'base' ? '<p class="hint">Цей запис уже був, коли трекер почав вести історію. Постав справжню дату — і гравці побачать «з\'явилося …».</p>' : ''}`,
    buttons: [i && e.ev === 'upd' ? {label: 'Прибрати з історії', danger: true, left: true, onClick: () => { const nx = own[i + 1]; if (!nx) own[i - 1].snap = e.snap; log.splice(log.indexOf(e), 1); changed(); }} : null,
      {label: 'Скасувати'}, {label: 'Зберегти', primary: true, onClick: dlg => { const d = readDateInput(C, 'stl', dlg.el); if (d == null){ toast('Перевір дату'); return false; }
        if (d < lo || d > hi){ toast('Дата має бути між сусідніми змінами цього запису'); return false; } if (e.ev === 'base' && d !== e.day) e.ev = 'add'; e.day = d; changed(); }}]}); }
