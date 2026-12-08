"use strict";
// Агенти — лише майстру (C.agents у DM_ONLY, гравцям не публікується). Фракції й особи світу, що діють самі:
// цілі (найближча й глобальна), ресурси, страхи, плани з кроками. План і крок мають стан, дату початку, тривалість у днях,
// дату завершення й умови («артефакт у руках», «загін не втрутився»): поки умову не виконано, дія не може статися.
// Міра часу — «сьогодні в грі» (C.now): від неї рахуються прогрес, терміни й нагадування (agReminders).
// {id:'a…', name, kind:'faction'|'person', status /* id запису статусу */, img, text, goal /* глобальна */, goalNow /* найближча */,
//  resources, fears /* текст, по пункту в рядку */, gone /* вибув: без нагадувань */,
//  plans: [{id:'q…', title, text, goal:'now'|'far'|'', state, start, days, end, heldAt, conds: [{id, text, ok}],
//           steps: [{id, text, note, state, start, days, end, heldAt, conds}]}]}
// state: plan — заплановано, go — у процесі, hold — призупинено (heldAt: з якого дня; при продовженні start зсувається), ok — успіх, fail — провал.

const AG_ST = {plan: {n: 'Заплановано', i: '◌'}, go: {n: 'У процесі', i: '▶'}, hold: {n: 'Призупинено', i: '⏸'}, ok: {n: 'Успіх', i: '✓'}, fail: {n: 'Провал', i: '✕'}};
const AG_GOALS = {now: 'найближча ціль', far: 'глобальна ціль'};
const agState = x => AG_ST[x && x.state] ? x.state : 'plan';
const agNow = () => (T.C && T.C.now) ?? 0;
const agDue = x => x.start != null && +x.days > 0 ? x.start + Math.round(+x.days) : null;
const agUnmet = x => (x.conds || []).filter(c => !c.ok && c.text).map(c => c.text);
const agLines = s => String(s || '').split('\n').map(x => x.replace(/^\s*[-•*]\s*/, '').trim()).filter(Boolean);
const agLive = s => s === 'go' || s === 'hold';
// Прогрес 0…1: за часом від початку до терміну (призупинене стоїть на дні паузи). Без терміну — 0, поки не завершено.
function agProg(x, now){ const s = agState(x); if (s === 'ok') return 1; if (!agLive(s) || x.start == null || !(+x.days > 0)) return 0;
  const t = s === 'hold' && x.heldAt != null ? x.heldAt : now; return Math.max(0, Math.min(.99, (t - x.start) / +x.days)); }   // 100% — лише успіх
// План з кроками: успішні кроки — цілі, кроки в процесі — частково; провалені — нуль.
function planProg(p, now){ const st = p.steps || []; if (agState(p) === 'ok') return 1; if (!st.length) return agProg(p, now);
  return st.reduce((a, x) => a + (agState(x) === 'ok' ? 1 : agProg(x, now)), 0) / st.length; }
// Прогрес до цілі: середнє планів цієї цілі (крім провалених); null — планів немає.
function goalProg(a, g, now){ const ps = (a.plans || []).filter(p => p.goal === g && agState(p) !== 'fail'); return ps.length ? ps.reduce((s, p) => s + planProg(p, now), 0) / ps.length : null; }

function agSetState(x, st, now){ const was = agState(x);
  if (st === 'go'){ if (was === 'hold' && x.heldAt != null && x.start != null) x.start += now - x.heldAt; if (x.start == null) x.start = now; delete x.end; }
  if (st === 'hold') x.heldAt = now; else delete x.heldAt;
  if (st === 'ok' || st === 'fail') x.end = now; else delete x.end;
  x.state = st; }

// ---------- нагадування ----------
// lvl 3 — термін минув / усе зроблено, а результату немає; 2 — немає дії в процесі, мало початися; 1 — дію блокує невиконана умова.
function agReminders(C){ const now = C.now ?? 0, out = [];
  const check = (a, p, x) => { const s = agState(x), due = agDue(x), un = agUnmet(x), what = x === p ? 'План' : 'Крок';
    if (s === 'go' && due != null && due <= now) out.push(Object.assign({lvl: 3, a, p, x, done: true, t: un.length ? `${what}: термін минув ${fmtDay(C, due, true)}, але не виконано: ${un.join(', ')} — успіх чи провал?` : `${what} мав завершитися ${fmtDay(C, due, true)} — вистав результат`}));
    else if (s === 'plan' && x.start != null && x.start <= now) out.push(Object.assign({lvl: 2, a, p, x, start: true, t: `${what} мав початися ${fmtDay(C, x.start, true)}`}));
    else if (s === 'go' && un.length) out.push(Object.assign({lvl: 1, a, p, x, t: `${what} стоїть: не виконано — ${un.join(', ')}`})); };
  for (const a of C.agents || []){ if (a.gone) continue; const ps = a.plans || [];
    if (!ps.some(p => agState(p) === 'go' || (agState(p) === 'plan' && p.start != null && p.start <= now))) out.push({lvl: 2, a, t: ps.some(p => agState(p) === 'hold') ? 'Усі плани призупинені — немає плану в процесі' : 'Немає плану в процесі', newPlan: true, a_: a.id});
    for (const p of ps){ check(a, p, p); if (!agLive(agState(p))) continue; const st = p.steps || [];
      for (const x of st) check(a, p, x);
      if (agState(p) === 'go' && st.length && !st.some(x => agLive(agState(x)))){
        if (st.every(x => ['ok', 'fail'].includes(agState(x)))) out.push({lvl: 3, a, p, x: p, done: true, t: 'Усі кроки плану завершено — вистав результат плану', a_: a.id, p_: p.id});
        else if (!st.some(x => agState(x) === 'plan' && x.start != null && x.start > now)) out.push({lvl: 2, a, p, t: 'Немає кроку в процесі', a_: a.id, p_: p.id}); } } }
  return out.sort((x, y) => y.lvl - x.lvl); }
const agAlarm = C => C && Array.isArray(C.agents) ? agReminders(C).filter(r => r.lvl >= 2).length : 0;

// ---------- розмітка ----------
function agBar(p, o){ o = o || {}; const pc = Math.round(p * 100);
  return `<div class="ag-bar ${o.cls || ''}" title="${o.tip ? esc(o.tip) : pc + '%'}"><i style="width:${pc}%"></i><span>${pc}%</span></div>`; }
function agDates(x, now){ const C = T.C, s = agState(x), due = agDue(x), out = [];
  if (x.start != null) out.push((agLive(s) || s === 'ok' || s === 'fail' ? 'почато ' : 'початок ') + fmtDay(C, x.start, true));
  if (+x.days > 0) out.push(plural(+x.days, 'день', 'дні', 'днів'));
  if (due != null && agLive(s)) out.push(due > now ? `термін ${fmtDay(C, due, true)} (через ${daysBetween(now, due)})` : due === now ? `<b class="ag-late">термін — сьогодні</b>` : `<b class="ag-late">термін минув ${daysBetween(due, now)} тому</b>`);
  if (s === 'hold' && x.heldAt != null) out.push('пауза з ' + fmtDay(C, x.heldAt, true));
  if ((s === 'ok' || s === 'fail') && x.end != null) out.push((s === 'ok' ? 'успіх ' : 'провал ') + fmtDay(C, x.end, true));
  return out.join(' · '); }
function agTools(a, p, x){ const s = agState(x), at = `data-a="${esc(a.id)}" data-p="${esc(p.id)}" data-s="${x === p ? '' : esc(x.id)}"`, b = (st, label, tip) => `<button class="btn small ag-q q-${st}" data-act="agSet" data-st="${st}" ${at} title="${tip}">${label}</button>`;
  return `<span class="ag-tools">${s === 'plan' ? b('go', '▶', 'Почати (з сьогодні в грі)') : ''}${s === 'go' ? b('hold', '⏸', 'Призупинити') : ''}${s === 'hold' ? b('go', '▶', 'Продовжити (термін зсунеться на час паузи)') : ''}`
    + `${agLive(s) ? b('ok', '✓', 'Успіх (сьогодні в грі)') + b('fail', '✕', 'Провал (сьогодні в грі)') : ''}${s === 'ok' || s === 'fail' ? b('go', '↺', 'Знову в процесі') : ''}`
    + `<button class="btn small" data-act="${x === p ? 'agEditPlan' : 'agEditStep'}" ${at} title="Змінити">✎</button></span>`; }
function agConds(a, p, x){ const cs = (x.conds || []).filter(c => c.text); if (!cs.length) return '';
  return `<div class="ag-conds">${cs.map(c => `<button class="ag-cond ${c.ok ? 'ok' : ''}" data-act="agCond" data-a="${esc(a.id)}" data-p="${esc(p.id)}" data-s="${x === p ? '' : esc(x.id)}" data-c="${esc(c.id)}" title="${c.ok ? 'Виконано — клік: ще ні' : 'Ще не виконано — клік: виконано'}">${c.ok ? '✓' : '✗'} ${esc(c.text)}</button>`).join('')}</div>`; }
const agStBadge = x => { const s = agState(x); return `<span class="ag-st st-${s}">${AG_ST[s].i} ${AG_ST[s].n}</span>`; };
function agItemProg(x, now, pr){ const s = agState(x), un = agUnmet(x), due = agDue(x);
  if (s === 'plan' && pr === 0) return ''; if (s !== 'ok' && !agLive(s) && s !== 'fail') return '';
  const cls = s === 'fail' ? 'fail' : s === 'ok' ? 'ok' : un.length && agLive(s) ? 'blocked' : s === 'hold' ? 'hold' : due != null && due <= now ? 'due' : '';
  return agBar(pr, {cls, tip: un.length && agLive(s) ? 'Стоїть: ' + un.join(', ') : ''}); }
function agPlanHtml(a, p, now){ const s = agState(p), st = p.steps || [], pr = planProg(p, now);
  return `<div class="ag-plan st-${s}" id="ag-${esc(p.id)}"><div class="ag-ph">${agStBadge(p)}<h4>${esc(p.title || 'План без назви')}</h4>${p.goal && AG_GOALS[p.goal] ? `<small class="ag-for">→ ${AG_GOALS[p.goal]}</small>` : ''}${agTools(a, p, p)}</div>
    ${agDates(p, now) ? `<div class="ag-dates">${agDates(p, now)}</div>` : ''}${agItemProg(p, now, pr)}${agConds(a, p, p)}${p.text ? `<div class="md">${md(p.text)}</div>` : ''}
    ${st.length ? `<ol class="ag-steps">${st.map(x => { const xs = agState(x); return `<li class="st-${xs}"><div class="ag-sh"><span class="ag-si" title="${AG_ST[xs].n}">${AG_ST[xs].i}</span><span class="ag-stxt">${esc(x.text || 'Крок')}</span>${agTools(a, p, x)}</div>
      ${agDates(x, now) ? `<div class="ag-dates">${agDates(x, now)}</div>` : ''}${agItemProg(x, now, agProg(x, now))}${agConds(a, p, x)}${x.note ? `<div class="md ag-note">${md(x.note)}</div>` : ''}</li>`; }).join('')}</ol>` : ''}
    <button class="btn solid small ag-addstep" data-act="agEditStep" data-a="${esc(a.id)}" data-p="${esc(p.id)}" data-s="">+ Крок</button></div>`; }
function agGoal(a, g, label, now){ const txt = g === 'now' ? a.goalNow : a.goal, pr = goalProg(a, g, now);
  if (!txt && pr == null) return ''; return `<div class="ag-goal"><small>${label}</small><div class="ag-gt">${txt ? esc(txt) : '<span class="muted">не вказано</span>'}</div>${pr != null ? agBar(pr, {cls: 'goal'}) : '<div class="ag-np muted">немає планів для цієї цілі</div>'}</div>`; }
function agRemHtml(r, short){ const C = T.C, at = r.x ? `data-a="${esc(r.a.id)}" data-p="${esc(r.p.id)}" data-s="${r.x === r.p ? '' : esc(r.x.id)}"` : '';
  const btns = r.done ? `<button class="btn small ag-q q-ok" data-act="agSet" data-st="ok" ${at}>✓ Успіх</button><button class="btn small ag-q q-fail" data-act="agSet" data-st="fail" ${at}>✕ Провал</button>`
    : r.start ? `<button class="btn small ag-q q-go" data-act="agSet" data-st="go" ${at}>▶ Почати</button>`
    : r.newPlan ? `<button class="btn small" data-act="agEditPlan" data-a="${esc(r.a.id)}" data-p="">+ План</button>`
    : r.p && !r.x ? `<button class="btn small" data-act="agEditStep" data-a="${esc(r.a.id)}" data-p="${esc(r.p.id)}" data-s="">+ Крок</button>` : '';
  const what = r.x && r.x !== r.p ? `${esc(r.p.title || 'план')} → ${esc(r.x.text || 'крок')}` : r.p ? esc(r.p.title || 'план') : '';
  return `<div class="ag-rem lvl${r.lvl}"><button class="link ag-rname" data-act="agentsWin" data-id="${esc(r.a.id)}">${esc(r.a.name || 'Агент')}</button>${what ? `<span class="ag-rwhat">${what}</span>` : ''}<div class="ag-rt">${esc(r.t)}</div>${btns ? `<div class="ag-rb">${btns}</div>` : ''}</div>`; }
function agentHtml(a, now){ const C = T.C, ps = a.plans || [], st = C.status.find(s => s.id === a.status), res = agLines(a.resources), fear = agLines(a.fears);
  const order = {go: 0, hold: 1, plan: 2, ok: 3, fail: 4}, live = ps.filter(p => !['ok', 'fail'].includes(agState(p))).sort((x, y) => order[agState(x)] - order[agState(y)]), past = ps.filter(p => ['ok', 'fail'].includes(agState(p)));
  return `<div class="ag-card ${a.gone ? 'gone' : ''}">${a.img ? `<img class="ag-img" src="${esc(srcUrl(a.img))}" alt="" data-act="zoomImg">` : ''}
    ${st || a.gone ? `<div class="ag-meta">${[st ? `<span title="Запис статусу загону">статус: ${esc(st.title)}</span>` : '', a.gone ? '<b>вибув</b>' : ''].filter(Boolean).join(' · ')}</div>` : ''}
    <div class="ag-goals">${agGoal(a, 'far', 'Глобальна ціль', now)}${agGoal(a, 'now', 'Найближча ціль', now)}</div>
    ${res.length || fear.length ? `<div class="ag-cols"><div><h5>Ресурси</h5>${res.length ? `<ul>${res.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : '<p class="muted">—</p>'}</div><div><h5>Страхи</h5>${fear.length ? `<ul>${fear.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : '<p class="muted">—</p>'}</div></div>` : ''}
    ${a.text ? `<div class="md">${md(a.text)}</div>` : ''}</div>
    <h3 class="ag-ph3">Плани <button class="btn solid small" data-act="agEditPlan" data-a="${esc(a.id)}" data-p="">+ План</button></h3>
    ${live.map(p => agPlanHtml(a, p, now)).join('') || '<p class="muted">Активних планів немає.</p>'}
    ${past.length ? `<details class="ag-past"><summary>Завершені плани · ${past.length}</summary>${past.map(p => agPlanHtml(a, p, now)).join('')}</details>` : ''}`; }
function agentsHtml(){ if (!isDM() || !T.C) return null; const C = T.C, now = agNow(), ags = C.agents || [], rem = agReminders(C);
  let ch = chapter('ag-rem', 'Нагадування', rem.length ? `<div class="ag-rems">${rem.map(r => agRemHtml(r)).join('')}</div>` : '<p class="muted">Усе під контролем: кожен агент щось робить, термінів, що минули, немає.</p>', {sub: `сьогодні в грі: ${fmtDay(C, now, true)}`});
  for (const a of ags) ch += chapter('ag-' + a.id, a.name || 'Агент', agentHtml(a, now), {cls: a.gone ? 'ag-gone' : '', sub: a.kind === 'person' ? 'особа' : 'фракція', tools: ` <button class="btn solid small" data-act="agEdit" data-id="${esc(a.id)}">✎</button>`});
  if (!ags.length) ch += '<p class="muted" style="text-align:center">Агентів ще немає. «+ Агент» угорі — фракція чи особа, що діє сама: цілі, плани, кроки.</p>';
  return `<div class="vhead"><div class="vtitle"><small class="vkind">лише майстру</small><h3>Агенти</h3></div><span class="spacer"></span><button class="btn primary small" data-act="agEdit" data-id="">+ Агент</button><button class="x" data-act="closeViewer" aria-label="Закрити">×</button></div>
    <div class="vbody book"><nav class="toc" aria-label="Зміст"></nav><article class="page"><header class="page-title"><div class="vkind">${esc(C.name || '')} · лише майстру</div><h1>Агенти</h1><div class="orn">❦</div></header>${ch}</article></div>`; }

// Вкладка майстра: нагадування коротко й агенти з прогресом.
function tabAgents(){ const C = T.C, now = agNow(), rem = agReminders(C), ags = C.agents || [];
  return `<div class="toolrow"><button class="btn primary small" data-act="agentsWin">Книга агентів</button><button class="btn solid small" data-act="agEdit" data-id="">+ Агент</button></div>
    <p class="hint">Міра часу — «сьогодні в грі»: ${esc(fmtDay(C, now))}.</p>
    <h2>Нагадування${rem.length ? ` <small class="muted">${rem.length}</small>` : ''}</h2>${rem.length ? `<div class="ag-rems">${rem.map(r => agRemHtml(r, true)).join('')}</div>` : '<p class="hint">Нагадувань немає.</p>'}
    <h2>Агенти</h2>${ags.length ? ags.map(a => { const live = (a.plans || []).filter(p => agState(p) === 'go');
      return `<div class="ag-row ${a.gone ? 'gone' : ''}"><button class="link" data-act="agentsWin" data-id="${esc(a.id)}">${esc(a.name || 'Агент')}</button> <small class="muted">${a.kind === 'person' ? 'особа' : 'фракція'}</small>
        ${live.map(p => `<div class="ag-rp"><span>${esc(p.title || 'План')}</span>${agBar(planProg(p, now), {cls: agUnmet(p).length ? 'blocked' : ''})}</div>`).join('') || '<div class="hint">немає плану в процесі</div>'}</div>`; }).join('') : '<p class="hint">Агентів ще немає.</p>'}`; }

// ---------- дії ----------
function agFind(d){ const C = T.C, a = (C.agents || []).find(x => x.id === d.a); if (!a) return {}; const p = d.p ? (a.plans || []).find(x => x.id === d.p) : null;
  const x = p && d.s ? (p.steps || []).find(s => s.id === d.s) : p; return {a, p, x}; }
ACT.agentsWin = d => { if (!isDM()) return; if (d && d.id){ T.jwJumpTo = 'ch-ag-' + d.id; openView({t: 'agents'}); return; }
  if (T.view && T.view.t === 'agents'){ closeViewAnimated(); return; } openView({t: 'agents'}); };
ACT.agSet = d => { const {p, x} = agFind(d); if (!x) return; const now = agNow(); agSetState(x, d.st, now);
  // крок успішний — наступний запланований без дати починається сам
  if (x !== p && d.st === 'ok'){ const st = p.steps, i = st.indexOf(x), nx = st[i + 1]; if (nx && agState(nx) === 'plan' && nx.start == null){ agSetState(nx, 'go', now); toast('Наступний крок почато: ' + (nx.text || 'крок')); } }
  if (x === p && d.st === 'go') for (const s of p.steps || []) if (agState(s) === 'go' && s.start == null) s.start = now;
  changed(); };
ACT.agCond = d => { const {x} = agFind(d); if (!x) return; const c = (x.conds || []).find(c => c.id === d.c); if (!c) return; c.ok = !c.ok; changed(); };
ACT.agEdit = d => editAgent(d.id || null);
ACT.agEditPlan = d => editPlan(d.a, d.p || null);
ACT.agEditStep = d => editStep(d.a, d.p, d.s || null);

// ---------- редактори ----------
// дата з галочкою «вказати»: порожньо — null
const agDateField = (v, pre, label, n) => `<div class="field"><label class="check"><input type="checkbox" id="${pre}On" ${n != null ? 'checked' : ''}> ${label}</label><div id="${pre}Box" ${n != null ? '' : 'hidden'}>${dateInput(v, pre, n ?? agNow())}</div></div>`;
const agReadDate = (v, pre, dlg) => checked(dlg, '#' + pre + 'On') ? readDateInput(v, pre, dlg.el) : null;
const agStateSel = (id, s) => `<select id="${id}">${Object.keys(AG_ST).map(k => `<option value="${k}" ${k === s ? 'selected' : ''}>${AG_ST[k].i} ${AG_ST[k].n}</option>`).join('')}</select>`;
const condRow = c => `<div class="steprow"><label class="check" title="Виконано"><input type="checkbox" class="cok" ${c.ok ? 'checked' : ''}></label><input type="text" class="ctx" value="${esc(c.text || '')}" data-cid="${esc(c.id || newId('c'))}" placeholder="Напр.: артефакт у руках; загін не втрутився"><button type="button" class="btn small" data-rm title="Прибрати">×</button></div>`;
const condsField = cs => `<div class="field"><span>Умови — без них дія не станеться (галочка — виконано)</span><div class="cRows">${(cs || []).map(condRow).join('')}</div><button type="button" class="btn solid small cAdd" style="align-self:flex-start">+ Умова</button></div>`;
const readConds = dlg => $$('.cRows .steprow', dlg.el).map(r => ({id: $('.ctx', r).dataset.cid, text: $('.ctx', r).value.trim(), ok: $('.cok', r).checked})).filter(c => c.text);
function agMountForm(dlg, pres){ for (const pre of pres){ const on = $('#' + pre + 'On', dlg.el); if (on) on.addEventListener('change', () => { $('#' + pre + 'Box', dlg.el).hidden = !on.checked; }); }
  dlg.el.addEventListener('click', e => { const rm = e.target.closest('[data-rm]'); if (rm){ rm.closest('.steprow').remove(); return; }
    const ca = e.target.closest('.cAdd'); if (ca){ const box = $('.cRows', dlg.el); box.insertAdjacentHTML('beforeend', condRow({})); $('.steprow:last-child .ctx', box).focus(); }
    const sa = e.target.closest('.sAdd'); if (sa){ const box = $('.sRows', dlg.el); box.insertAdjacentHTML('beforeend', stepRow({})); $('.steprow:last-child .stx', box).focus(); } }); }
// стан і дати разом: «Почато», «Тривалість», «Завершено»
const agTimeFields = (v, x) => `<div class="row"><label class="field"><span>Стан</span>${agStateSel('xSt', agState(x))}</label><label class="field"><span>Тривалість, днів (за скільки станеться, якщо ніщо не завадить)</span><input type="number" id="xDays" min="0" step="1" value="${+x.days > 0 ? +x.days : ''}" placeholder="напр. 7"></label></div>
  <div class="row">${agDateField(v, 'xS', 'Почато (дата в грі)', x.start)}${agDateField(v, 'xE', 'Завершено — успіх чи провал', x.end)}</div>`;
function agReadTime(v, dlg, x){ const st = val(dlg, '#xSt'), days = Math.max(0, Math.round(+val(dlg, '#xDays') || 0));
  x.state = st; x.start = agReadDate(v, 'xS', dlg); x.end = agReadDate(v, 'xE', dlg); if (days) x.days = days; else delete x.days;
  if (agLive(st) && x.start == null) x.start = agNow(); if ((st === 'ok' || st === 'fail') && x.end == null) x.end = agNow();
  if (!(st === 'ok' || st === 'fail')) delete x.end; if (st !== 'hold') delete x.heldAt; else if (x.heldAt == null) x.heldAt = agNow();
  for (const k of ['start', 'end']) if (x[k] == null) delete x[k]; }

function editAgent(id){ const C = T.C, old = id && C.agents.find(a => a.id === id); if (id && !old) return;
  const a = old ? clone(old) : {name: '', kind: 'faction', plans: []}, rels = C.status.filter(s => s.kind === 'relation');
  openDialog({title: old ? 'Агент' : 'Новий агент', wide: true,
    body: `<div class="row"><label class="field" style="flex:2 1 220px"><span>Ім'я / назва</span><input type="text" id="aN" value="${esc(a.name || '')}" placeholder="Напр.: Гільдія Сірої Солі"></label>
        <label class="field"><span>Хто це</span><select id="aK"><option value="faction" ${a.kind !== 'person' ? 'selected' : ''}>Фракція</option><option value="person" ${a.kind === 'person' ? 'selected' : ''}>Особа</option></select></label>
        ${rels.length ? `<label class="field"><span>Запис у статусі загону</span><select id="aS"><option value="">—</option>${rels.map(s => `<option value="${esc(s.id)}" ${s.id === a.status ? 'selected' : ''}>${esc(s.title || 'Без назви')}</option>`).join('')}</select></label>` : ''}</div>
      <div class="row"><label class="field"><span>Глобальна ціль</span><textarea id="aG" rows="2">${esc(a.goal || '')}</textarea></label><label class="field"><span>Найближча ціль</span><textarea id="aGn" rows="2">${esc(a.goalNow || '')}</textarea></label></div>
      <div class="row"><label class="field"><span>Ресурси — по пункту в рядку</span><textarea id="aR" rows="4" placeholder="40 найманців&#10;склади солі в Кратбурзі">${esc(a.resources || '')}</textarea></label><label class="field"><span>Страхи — по пункту в рядку</span><textarea id="aF" rows="4" placeholder="Агбісгвардія&#10;що правда про шахту випливе">${esc(a.fears || '')}</textarea></label></div>
      <label class="field"><span>Опис (необов'язково)</span><textarea id="aX" rows="3">${esc(a.text || '')}</textarea></label>
      <label class="field"><span>Зображення — файл з assets (необов'язково)</span>${assetInput('aI', a.img, 'assets/герб.jpg', 'img')}</label>
      <label class="check"><input type="checkbox" id="aGone" ${a.gone ? 'checked' : ''}> Вибув зі гри (знищений, помер, відійшов) — без нагадувань</label>`,
    buttons: [old ? {label: 'Видалити', danger: true, left: true, onClick: async () => { if (!(await confirmDialog(`Видалити агента «${old.name}» разом з усіма планами?`, 'Видалити', true))) return false; C.agents = C.agents.filter(x => x.id !== id); changed(); }} : null,
      {label: 'Скасувати'}, {label: 'Зберегти', primary: true, onClick: dlg => { const name = val(dlg, '#aN').trim(); if (!name){ toast('Як звати агента?'); return false; }
        Object.assign(a, {name, kind: val(dlg, '#aK'), status: $('#aS', dlg.el) ? val(dlg, '#aS') || null : a.status || null, goal: val(dlg, '#aG').trim(), goalNow: val(dlg, '#aGn').trim(), resources: val(dlg, '#aR').trim(), fears: val(dlg, '#aF').trim(), text: val(dlg, '#aX').trim(), img: val(dlg, '#aI').trim(), gone: checked(dlg, '#aGone')});
        for (const k of ['status', 'goal', 'goalNow', 'resources', 'fears', 'text', 'img', 'gone']) if (!a[k]) delete a[k];
        if (old){ const i = C.agents.findIndex(x => x.id === id); C.agents[i] = a; } else { a.id = newId('a'); C.agents.push(a); T.jwJumpTo = 'ch-ag-' + a.id; }
        changed(); if (!old && !(T.view && T.view.t === 'agents')) openView({t: 'agents'}); }}],
    onMount(dlg){ mountAssets(dlg.el); } }); }

const stepRow = s => `<div class="steprow"><input type="text" class="stx" value="${esc(s.text || '')}" data-sid="${esc(s.id || newId('k'))}" placeholder="Що зробити"><input type="number" class="sdays" min="0" step="1" value="${+s.days > 0 ? +s.days : ''}" placeholder="днів" title="Тривалість кроку в днях" style="width:70px"><button type="button" class="btn small" data-rm title="Прибрати крок">×</button></div>`;
function editPlan(aId, pId){ const C = T.C, v = C, a = C.agents.find(x => x.id === aId); if (!a) return; a.plans = a.plans || [];
  const old = pId && a.plans.find(p => p.id === pId); if (pId && !old) return; const p = old ? clone(old) : {title: '', goal: a.goalNow ? 'now' : '', state: 'plan', steps: [], conds: []};
  openDialog({title: (old ? 'План' : 'Новий план') + ' · ' + (a.name || 'агент'), wide: true,
    body: `<div class="row"><label class="field" style="flex:2 1 240px"><span>План</span><input type="text" id="pT" value="${esc(p.title || '')}" placeholder="Напр.: Захопити соляний тракт"></label>
        <label class="field"><span>До якої цілі веде</span><select id="pG"><option value="">—</option><option value="now" ${p.goal === 'now' ? 'selected' : ''}>Найближча ціль</option><option value="far" ${p.goal === 'far' ? 'selected' : ''}>Глобальна ціль</option></select></label></div>
      <label class="field"><span>Опис (необов'язково)</span><textarea id="pX" rows="2">${esc(p.text || '')}</textarea></label>
      ${agTimeFields(v, p)}
      ${condsField(p.conds)}
      <div class="field"><span>Кроки — по черзі (подробиці кроку: ✎ у книзі агентів). Коли крок успішний, наступний без дати починається сам</span><div class="sRows">${(p.steps || []).map(stepRow).join('')}</div><button type="button" class="btn solid small sAdd" style="align-self:flex-start">+ Крок</button></div>`,
    buttons: [old ? {label: 'Видалити план', danger: true, left: true, onClick: async () => { if (!(await confirmDialog(`Видалити план «${old.title || 'без назви'}»?`, 'Видалити', true))) return false; a.plans = a.plans.filter(x => x.id !== pId); changed(); }} : null,
      {label: 'Скасувати'}, {label: 'Зберегти', primary: true, onClick: dlg => { const title = val(dlg, '#pT').trim(); if (!title){ toast('Як називається план?'); return false; }
        p.title = title; p.goal = val(dlg, '#pG'); p.text = val(dlg, '#pX').trim(); agReadTime(v, dlg, p); p.conds = readConds(dlg);
        const prev = new Map((p.steps || []).map(s => [s.id, s]));
        p.steps = $$('.sRows .steprow', dlg.el).map(r => { const id = $('.stx', r).dataset.sid, text = $('.stx', r).value.trim(), days = Math.round(+$('.sdays', r).value || 0);
          const s = Object.assign({state: 'plan'}, prev.get(id) || {}, {id, text}); if (days) s.days = days; else delete s.days; return s; }).filter(s => s.text);
        if (agState(p) === 'go' && p.steps.length && !p.steps.some(s => agState(s) !== 'plan')) agSetState(p.steps[0], 'go', agNow());   // план почато — перший крок теж
        for (const k of ['goal', 'text']) if (!p[k]) delete p[k];
        if (old){ const i = a.plans.indexOf(old); a.plans[i] = p; } else { p.id = newId('q'); a.plans.push(p); }
        changed(); }}],
    onMount(dlg){ agMountForm(dlg, ['xS', 'xE']); if (!old) $('.sAdd', dlg.el).click(); setTimeout(() => $('#pT', dlg.el).focus(), 40); } }); }
function editStep(aId, pId, sId){ const C = T.C, v = C, a = C.agents.find(x => x.id === aId), p = a && (a.plans || []).find(x => x.id === pId); if (!p) return; p.steps = p.steps || [];
  const old = sId && p.steps.find(s => s.id === sId); if (sId && !old) return; const s = old ? clone(old) : {text: '', state: 'plan', conds: []};
  openDialog({title: (old ? 'Крок' : 'Новий крок') + ' · ' + (p.title || 'план'), wide: true,
    body: `<label class="field"><span>Крок</span><input type="text" id="sT" value="${esc(s.text || '')}" placeholder="Напр.: Підкупити митника в Кратбурзі"></label>
      ${agTimeFields(v, s)}${condsField(s.conds)}
      <label class="field"><span>Нотатка (необов'язково)</span><textarea id="sN" rows="2">${esc(s.note || '')}</textarea></label>`,
    buttons: [old ? {label: 'Видалити крок', danger: true, left: true, onClick: () => { p.steps = p.steps.filter(x => x.id !== sId); changed(); }} : null,
      {label: 'Скасувати'}, {label: 'Зберегти', primary: true, onClick: dlg => { const text = val(dlg, '#sT').trim(); if (!text){ toast('Що це за крок?'); return false; }
        s.text = text; s.note = val(dlg, '#sN').trim(); if (!s.note) delete s.note; agReadTime(v, dlg, s); s.conds = readConds(dlg);
        if (old){ p.steps[p.steps.indexOf(old)] = s; } else { s.id = newId('k'); p.steps.push(s); }
        changed(); }}],
    onMount(dlg){ agMountForm(dlg, ['xS', 'xE']); setTimeout(() => $('#sT', dlg.el).focus(), 40); } }); }
