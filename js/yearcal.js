"use strict";
// Календар року (клік по даті таймлайну): усі місяці на одному аркуші. Дні поза тижнем (Середмісяць, Кінцемісяць)
// — смужки на всю ширину тижня. Позначки дня: свято, повня, сесія, записи журналу, «сьогодні в грі», вибраний день.
// Наведення (на телефоні — перший дотик) показує підказку: дата, день тижня, свята, фази місяців, сесія, записи, де був загін.
// Клік (другий дотик) — перейти до дня на таймлайні. Рік гортається ◀ ▶ (і стрілками ← → у вікні).

const WD_SHORT = w => String(w || '').slice(0, 2);

// Що сталося в які дні: записи (за видом), роздатки, знання, новини, завдання; діапазон днів кожної сесії.
function calStats(v){
  const by = new Map(), at = d => { let o = by.get(d); if (!o) by.set(d, o = {ent: [], docs: 0, lore: 0, news: 0, tasks: 0, ses: new Set()}); return o; };
  const span = new Map(), mark = (s, d) => { if (!s || d == null) return; const r = span.get(s); if (!r) span.set(s, [d, d]); else { r[0] = Math.min(r[0], d); r[1] = Math.max(r[1], d); } };
  for (const e of v.entries || []) if (e.day != null){ const o = at(e.day); o.ent.push(e); if (e.session) o.ses.add(e.session); mark(e.session, e.day); }
  for (const d of v.docs || []) if (d.day != null){ at(d.day).docs++; mark(d.session, d.day); }
  for (const l of v.lore || []) if (l.day != null){ at(l.day).lore++; mark(l.session, l.day); }
  for (const n of v.news || []) if (n.day != null) at(n.day).news++;
  for (const t of (typeof allTasks === 'function' ? allTasks(v) : [])) if (t.got && t.got.day != null){ at(t.got.day).tasks++; mark(t.got.session, t.got.day); }
  return {by, span}; }
// Сесії дня: прямо згадані в записах того дня, інакше — ті, чий діапазон днів його охоплює.
function calSessions(v, st, n){ const o = st.by.get(n), ids = new Set(o ? o.ses : []);
  if (!ids.size) for (const [s, [a, b]] of st.span) if (n >= a && n <= b) ids.add(s);
  return [...ids].map(id => sessionOf(v, id)).filter(Boolean).sort((a, b) => (+a.n || 0) - (+b.n || 0)); }

function calDayHtml(v, cal, st, n, d, sp){
  const o = st.by.get(n), hol = holidaysOf(cal, n), full = moonsOf(cal, n).filter(x => x.full), ses = calSessions(v, st, n), cnt = o ? o.ent.length : 0;
  const cls = ['cd', sp ? 'sp' : '', hol.length ? 'hol' : '', ses.length ? 'ses' : '', cnt || (o && (o.docs || o.lore || o.news || o.tasks)) ? 'ev' : '', n === (v.now ?? 0) ? 'now' : '', n === T.day ? 'sel' : ''].filter(Boolean).join(' ');
  const moon = full.length ? `<i class="cm" aria-hidden="true">${full.length > 1 ? '🌕🌕' : '🌕'}</i>` : '';
  const dots = cnt ? `<i class="cdots" aria-hidden="true">${'•'.repeat(Math.min(3, cnt))}</i>` : '';
  if (sp) return `<button type="button" class="${cls}" data-cd="${n}"><b>${d}</b><span class="spn">${esc(sp.name)}${hol.length ? ' · ' + esc(hol.map(h => h.name).join(', ')) : ''}</span>${moon}${dots}</button>`;
  return `<button type="button" class="${cls}" data-cd="${n}" style="grid-column:${(cal.weekdays || []).indexOf(weekdayOf(cal, n)) + 1 || 'auto'}"><b>${d}</b>${moon}${dots}</button>`; }

function calYearHtml(v, y){ const cal = calOf(v), st = calStats(v), wd = cal.weekdays || [], cols = Math.max(1, wd.length);
  const months = cal.months.map((mo, m) => { let h = '';
    for (let d = 1; d <= mDays(mo); d++){ const n = dateToDay(cal, y, m, d); h += calDayHtml(v, cal, st, n, d, specialOf(cal, d)); }
    const cur = dayToDate(cal, T.day), isCur = cur.y === y && cur.m === m;
    return `<section class="cmon ${isCur ? 'cur' : ''}"><h4><span class="cmn">${m + 1}</span>${esc(mo.name)}</h4>${wd.length ? `<div class="cwk" style="--cols:${cols}">${wd.map(w => `<span title="${esc(w)}">${esc(WD_SHORT(w))}</span>`).join('')}</div>` : ''}<div class="cgrid" style="--cols:${cols}">${h}</div></section>`; }).join('');
  return `<div class="cal-year"><button type="button" class="btn solid small" data-cy="-1" title="Попередній рік">◀</button><h3>${esc(fmtYear(cal, y, true))}</h3><button type="button" class="btn solid small" data-cy="1" title="Наступний рік">▶</button></div>
    <div class="cal-months">${months}</div>
    <div class="cal-legend" data-legend><span><i class="lg now"></i>сьогодні в грі</span><span><i class="lg sel"></i>вибраний день</span><span><i class="lg hol">12</i>свято</span><span>🌕 повня</span><span><i class="lg ses"></i>сесія</span><span><i class="cdots">••</i> записи журналу</span></div>`; }

function calTipHtml(v, n){ const cal = calOf(v), st = calStats(v), o = st.by.get(n), lines = fmtDayLong(v, n).split('\n');
  let h = `<b>${esc(lines[0])}</b>${lines.slice(1).map(l => `<div>${esc(l)}</div>`).join('')}`;
  const ses = calSessions(v, st, n); if (ses.length) h += `<div class="ct-ses">${ses.map(s => `Сесія ${esc(s.n)}${s.title ? ' · ' + esc(s.title) : ''}`).join('<br>')}</div>`;
  if (o){ const k = kind => o.ent.filter(e => entryKind(e) === kind).length, parts = [];
    if (o.ent.length) parts.push(plural(o.ent.length, 'запис у журналі', 'записи в журналі', 'записів у журналі') + (k('hook') || k('moment') ? ` (${[k('hook') ? '🪝 ' + k('hook') : '', k('moment') ? '⭐ ' + k('moment') : ''].filter(Boolean).join(', ')})` : ''));
    if (o.docs) parts.push(plural(o.docs, 'роздатка', 'роздатки', 'роздаток')); if (o.lore) parts.push(plural(o.lore, 'нове знання', 'нові знання', 'нових знань'));
    if (o.news) parts.push(plural(o.news, 'випуск газети', 'випуски газети', 'випусків газети')); if (o.tasks) parts.push(plural(o.tasks, 'нове завдання', 'нові завдання', 'нових завдань'));
    if (parts.length) h += `<div class="ct-ev">${parts.join(' · ')}</div>`;
    const t = o.ent.map(e => e.title).filter(Boolean).slice(0, 3); if (t.length) h += `<ul>${t.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`; }
  const where = (v.parties || []).map(p => { const a = partyAt(v, p.id, n); return a ? `${p.name}: ${pointName(v, a)}` : ''; }).filter(Boolean);
  if (where.length) h += `<div class="ct-where">${where.map(esc).join('<br>')}</div>`;
  return h + `<div class="ct-go">${n === T.day ? 'Цей день вибрано' : 'Клік — перейти до цього дня'}</div>`; }

function openYearCal(){
  const v = V(), cal = calOf(v); let y = dayToDate(cal, T.day).y, tipN = null;
  openDialog({title: 'Календар', wide: true, noFocus: true, buttons: [{label: 'Інша дата…', left: true, onClick: () => { setTimeout(pickDateDialog, 0); }}, {label: 'Закрити'}],
    body: `<div class="ycal"></div><div class="cal-tip" hidden></div>`,
    onMount(dlg){ const card = $('.card', dlg.el), box = $('.ycal', dlg.el), tip = $('.cal-tip', dlg.el); card.classList.add('cal-card');
      const foot = $('.cardfoot', dlg.el);
      const draw = () => { box.innerHTML = calYearHtml(V(), y); tip.hidden = true; tipN = null; const lg = $('[data-legend]', box), old = $('[data-legend]', foot); if (old) old.remove(); if (lg) foot.firstChild.after(lg); };
      const show = el => { const n = +el.dataset.cd; tipN = n; tip.innerHTML = calTipHtml(V(), n); tip.hidden = false;
        const r = el.getBoundingClientRect(), c = card.getBoundingClientRect(), tw = tip.offsetWidth, th = tip.offsetHeight;
        let x = r.right - c.left + 8; if (x + tw > c.width - 8) x = r.left - c.left - tw - 8; x = Math.max(8, Math.min(c.width - tw - 8, x));
        let yy = r.top - c.top - 6; if (yy + th > c.height - 8) yy = c.height - th - 8; tip.style.left = x + 'px'; tip.style.top = Math.max(8, yy) + 'px'; };
      box.addEventListener('pointerover', e => { const el = e.target.closest('[data-cd]'); if (el && e.pointerType !== 'touch') show(el); });
      box.addEventListener('pointerleave', e => { if (e.pointerType !== 'touch'){ tip.hidden = true; tipN = null; } });
      box.addEventListener('focusin', e => { const el = e.target.closest('[data-cd]'); if (el) show(el); });
      let lastTouch = false; box.addEventListener('pointerdown', e => { lastTouch = e.pointerType === 'touch'; });
      box.addEventListener('click', e => { const yb = e.target.closest('[data-cy]'); if (yb){ y += +yb.dataset.cy; draw(); return; }
        const el = e.target.closest('[data-cd]'); if (!el) return; const n = +el.dataset.cd;
        if (lastTouch && tipN !== n){ show(el); return; }   // на дотиковому екрані: перший дотик — підказка, другий — перейти
        setDay(n); dlg.close(); });
      dlg.el.addEventListener('keydown', e => { if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return; y += e.key === 'ArrowLeft' ? -1 : 1; draw(); e.preventDefault(); });
      draw(); const sel = $('.cd.sel', box); if (sel) sel.scrollIntoView({block: 'nearest'}); } }); }
// Точна дата полями (як було раніше): для далеких років.
function pickDateDialog(){ const v = V(); openDialog({title: 'Перейти до дати', body: `<div class="field"><span>Дата в грі</span>${dateInput(v, 'tlP', T.day)}</div>`,
  buttons: [{label: 'Скасувати'}, {label: 'Перейти', primary: true, onClick: dlg => { const n = readDateInput(v, 'tlP', dlg.el); if (n == null){ toast('Перевір дату'); return false; } setDay(n); }}]}); }
