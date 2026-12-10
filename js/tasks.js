"use strict";
// Завдання (вкладка журналу «Завдання»). Спільні для всього столу: пишуть, змінюють і відмічають і майстер, і гравці.
// Лежать окремо від кампанії: rooms/<код>/tasks/<id> (правило бази: писати може майстер або будь-хто з members/).
// {id, uid /* хто створив */, by /* підпис */, title, text, source /* хто дав: персонаж гравця, НІП… */,
//  got: {day, session} /* отримано */, done: bool, failed: bool /* провалено (done тоді false) */, doneAt: {day, session} /* коли завершено: виконано чи провалено */,
//  reward /* нагорода: пише лише майстер, гравці бачать, коли завдання виконано */,
//  dm: час останньої зміни майстром (за ним завдання «нове» для гравців, unread.js),
//  steps: [{id, text, done, failed}], for: [id персонажів] /* особисте; порожньо — увесь загін */, created, updated}
// Особисте (не для всього загону) бачать лише ці персонажі й майстер і воно стоїть на їхньому аркуші. Фільтр інтерфейсу, як і решта особистого.

const arrOf = x => Array.isArray(x) ? x.filter(v => v != null) : x && typeof x === 'object' ? Object.values(x).filter(v => v != null) : [];
function seeTask(v, t){ if (isDM()) return true; const f = t.for; if (!f.length) return true;
  return f.length >= (v.chars || []).filter(c => !c.hidden).length || (!!T.charId && f.includes(T.charId)); }
function allTasks(v){ const out = [];
  for (const id in T.tasks || {}){ const t = T.tasks[id]; if (!t || typeof t !== 'object' || !t.title) continue;
    const x = Object.assign({}, t, {id, steps: arrOf(t.steps), for: arrOf(t.for)}); if (seeTask(v, x)) out.push(x); }
  const k = w => (w && w.day != null ? w.day : 1e12);
  return out.sort((a, b) => (k(a.got) - k(b.got)) || (a.created || 0) - (b.created || 0)); }
const taskWhen = (v, w) => !w ? '' : [sessionOf(v, w.session) ? 'сесія ' + sessionOf(v, w.session).n : '', w.day != null ? fmtDay(v, w.day, true) : ''].filter(Boolean).join(', ');
const lastSesOf = v => { const s = (v.sessions || []).slice().sort((a, b) => (+b.n || 0) - (+a.n || 0))[0]; return s ? s.id : null; };

// Стан: 0 — відкрите, 1 — виконано (✓), 2 — провалено (✕). Клік по квадратику: ☐ → ✓ → ✕ → ☐.
const stOf = x => x.done ? 1 : x.failed ? 2 : 0;
const setSt = (x, s) => { x.done = s === 1; x.failed = s === 2; if (!x.failed) delete x.failed; };
const ST_TIP = ['Відкрите — клік: виконано', 'Виконано — клік: провалено', 'Провалено — клік: знову відкрите'];
const tbox = (s, attrs, big) => `<button type="button" class="tbox ${big ? 'big ' : ''}${['', 'is-done', 'is-fail'][s]}" ${attrs} data-st="${s}" title="${ST_TIP[s]}" aria-label="${['Відкрите', 'Виконано', 'Провалено'][s]}">${['', '✓', '✕'][s]}</button>`;

function taskHtml(v, t, o){ o = o || {}; const st = t.steps, nd = st.filter(s => s.done).length, nf = st.filter(s => s.failed && !s.done).length, canDel = isDM() || t.uid === store.uid, ts = stOf(t);
  const meta = [t.source ? 'джерело: <b>' + esc(t.source) + '</b>' : '', taskWhen(v, t.got) ? 'отримано: ' + esc(taskWhen(v, t.got)) : '', ts ? (ts === 2 ? 'провалено' : 'виконано') + (taskWhen(v, t.doneAt) ? ': ' + esc(taskWhen(v, t.doneAt)) : '') : '', st.length ? `кроки: ${nd}/${st.length}${nf ? ', провалено ' + nf : ''}` : ''].filter(Boolean).join(' · ');
  const who = t.for.map(id => charChip(v, id)).join('');
  return `<article class="task ${['', 'done', 'failed'][ts]}" id="tk-${esc(t.id)}" data-u="t:${esc(t.id)}">
    <div class="task-top">${tbox(ts, `data-act="taskDone" data-id="${esc(t.id)}"`, true)}
      <h3 ${o.noToc ? '' : 'class="toc-sub"'} data-title="${esc(t.title)}">${esc(t.title)}</h3>
      <span class="etools"><button class="btn small" data-act="editTask" data-id="${esc(t.id)}" title="Змінити">✎</button>${canDel ? `<button class="btn small" data-act="delTask" data-id="${esc(t.id)}" title="Видалити">🗑</button>` : ''}</span></div>
    ${meta ? `<div class="task-meta">${meta}</div>` : ''}${who ? `<div class="chips">${who}</div>` : ''}
    ${t.text ? `<div class="md">${md(t.text)}</div>` : ''}
    ${t.reward && (ts === 1 || dmView()) ? `<div class="task-reward ${ts === 1 ? '' : 'pending'}"><b>🏆 Нагорода</b>${ts === 1 ? '' : '<small> · гравці побачать, коли завдання буде виконано</small>'}<div class="md">${md(t.reward)}</div></div>` : ''}
    ${st.length ? `<ul class="steps">${st.map(s => `<li class="${['', 'done', 'failed'][stOf(s)]}">${tbox(stOf(s), `data-act="taskStep" data-id="${esc(t.id)}" data-s="${esc(s.id)}"`)}<span>${esc(s.text)}</span></li>`).join('')}</ul>` : ''}</article>`; }

function tasksBody(v){ const ts = allTasks(v), act = ts.filter(t => !stOf(t)), fin = ts.filter(t => stOf(t) === 1), bad = ts.filter(t => stOf(t) === 2);
  if (!ts.length) return '<p class="muted" style="text-align:center">Завдань ще немає. «+ Завдання» вгорі — його може записати і майстер, і будь-хто з гравців.</p>';
  return chapter('tk-act', 'Активні', act.map(t => taskHtml(v, t)).join('') || '<p class="muted">Відкритих завдань немає.</p>', {sub: act.length ? plural(act.length, 'завдання', 'завдання', 'завдань') : ''})
    + (fin.length ? chapter('tk-fin', 'Виконані', fin.map(t => taskHtml(v, t)).join(''), {sub: plural(fin.length, 'завдання', 'завдання', 'завдань')}) : '')
    + (bad.length ? chapter('tk-bad', 'Провалені', bad.map(t => taskHtml(v, t)).join(''), {sub: plural(bad.length, 'завдання', 'завдання', 'завдань')}) : ''); }

// ---------- запис ----------
async function saveTask(id, rec){
  rec = JSON.parse(JSON.stringify(rec)); const was = (T.tasks || {})[id]; if (was && was.dm) rec.dm = was.dm;
  // Нагорода відкритого завдання — ще таємниця: якщо майстер змінив лише її, гравцям не світимо.
  const at = w => [w && w.day != null ? w.day : null, w && w.session || null], seen = t => JSON.stringify([t.title, t.text || '', t.source || '', at(t.got), stOf(t), at(t.doneAt), arrOf(t.steps).map(s => [s.text, stOf(s)]), arrOf(t.for), stOf(t) === 1 ? t.reward || '' : '']);
  if (isDM() && (!was || seen(was) !== seen(rec))) rec.dm = Date.now();
  T.tasks = Object.assign({}, T.tasks, {[id]: rec}); urSeen(['t:' + id], true); renderView();   // одразу на екрані, база підтвердить
  try { await store.set(roomPath(T.room, 'tasks/' + id), rec); }
  catch (e){ console.error(e); toast(isPerm(e) ? (isDM() ? 'База не дозволяє завдання: онови правила (database.rules.json → Firebase → Rules → Publish)' : 'Не вдалося зберегти: майстру треба оновити правила бази') : 'Не вдалося зберегти: ' + (e.message || e)); }
}
const rawTask = id => { const t = (T.tasks || {})[id]; return t ? Object.assign({}, t, {steps: arrOf(t.steps), for: arrOf(t.for)}) : null; };
ACT.taskDone = d => { const t = rawTask(d.id); if (!t) return; const v = V(), s = (stOf(t) + 1) % 3; setSt(t, s);
  if (!s) t.doneAt = null;
  else if (!(t.doneAt && (t.doneAt.day != null || t.doneAt.session))) t.doneAt = {day: T.day, session: lastSesOf(v)};
  t.updated = Date.now(); saveTask(d.id, t); };
ACT.taskStep = d => { const t = rawTask(d.id); if (!t) return; const s = t.steps.find(x => x.id === d.s); if (!s) return; setSt(s, (stOf(s) + 1) % 3); t.updated = Date.now(); saveTask(d.id, t); };
ACT.delTask = async d => { const t = rawTask(d.id); if (!t) return; if (!isDM() && t.uid !== store.uid) return toast('Видалити може той, хто записав, або майстер');
  if (!(await confirmDialog('Видалити завдання «' + t.title + '»?', 'Видалити', true))) return;
  const keep = T.tasks[d.id]; T.tasks = Object.assign({}, T.tasks); delete T.tasks[d.id]; renderView();
  try { await store.remove(roomPath(T.room, 'tasks/' + d.id)); } catch (e){ T.tasks[d.id] = keep; renderView(); toast('Не вдалося видалити: ' + (e.message || e)); } };
ACT.newTask = () => editTask(null);
ACT.editTask = d => editTask(d.id);
ACT.taskOpen = d => { T.jw.tab = 'tasks'; T.jwJumpTo = 'tk-' + d.id; openView({t: 'journal'}); };

// ---------- редактор ----------
function editTask(id){
  const v = V(), old = id && rawTask(id); if (id && !old) return;
  const t = old || {title: '', text: '', source: '', got: {day: T.day, session: lastSesOf(v)}, done: false, doneAt: null, steps: [], for: []};
  const ses = (v.sessions || []).slice().sort((a, b) => (+b.n || 0) - (+a.n || 0));
  const sesSel = (sid, cur) => `<select id="${sid}"><option value="">— без сесії —</option>${ses.map(s => `<option value="${esc(s.id)}" ${s.id === cur ? 'selected' : ''}>№${esc(s.n)}${s.title ? ' · ' + esc(s.title) : ''}</option>`).join('')}</select>`;
  const srcs = [...new Set([...(v.chars || []).filter(c => !c.hidden || isDM()).map(c => c.name), ...(v.status || []).filter(s => s.kind === 'relation').map(s => s.title)].filter(Boolean))];
  const got = t.got || {}, dn = t.doneAt || {};
  const stepRow = s => `<div class="steprow">${tbox(stOf(s), 'data-sd')}<input type="text" class="st" value="${esc(s.text || '')}" data-sid="${esc(s.id || newId('t'))}" placeholder="Що зробити"><button type="button" class="btn small" data-rm title="Прибрати крок">×</button></div>`;
  openDialog({title: old ? 'Завдання' : 'Нове завдання', wide: true,
    body: `<div class="row"><label class="field" style="flex:2 1 260px"><span>Завдання</span><input type="text" id="tT" value="${esc(t.title)}" placeholder="Напр.: Знайти зниклого рибалку"></label>
        <label class="field"><span>Джерело — хто дав: персонаж, НІП…</span><input type="text" id="tSrc" list="tSrcL" value="${esc(t.source || '')}" placeholder="Напр.: староста Гнилого Броду"><datalist id="tSrcL">${srcs.map(s => `<option value="${esc(s)}">`).join('')}</datalist></label></div>
      <label class="field"><span>Опис (необов'язково)</span><textarea id="tX" rows="3">${esc(t.text || '')}</textarea></label>
      <div class="field"><span>Кроки — що треба зробити</span><div id="tSteps">${t.steps.map(stepRow).join('')}</div><button type="button" class="btn solid small" id="tAdd" style="align-self:flex-start">+ Крок</button></div>
      <div class="row"><div class="field"><label class="check"><input type="checkbox" id="tGo" ${got.day != null ? 'checked' : ''}> Отримано (дата в грі)</label><div id="tGoBox">${dateInput(v, 'tGd', got.day ?? T.day)}</div></div>
        <label class="field"><span>Отримано на сесії</span>${sesSel('tGs', got.session)}</label></div>
      <div class="field"><span>Стан</span><div class="toolrow share">${['Відкрите', 'Виконано', 'Провалено'].map((l, i) => `<label class="check"><input type="radio" name="tSt" value="${i}" ${stOf(t) === i ? 'checked' : ''}> ${['☐', '✓', '✕'][i]} ${l}</label>`).join('')}</div></div>
      <div class="row" id="tDoneRow"><div class="field"><label class="check"><input type="checkbox" id="tDo" ${dn.day != null ? 'checked' : ''}> <span id="tDoL">Коли завершено</span> (дата в грі)</label><div id="tDoBox">${dateInput(v, 'tDd', dn.day ?? T.day)}</div></div>
        <label class="field"><span>На сесії</span>${sesSel('tDs', dn.session)}</label></div>
      ${isDM() ? `<label class="field"><span>🏆 Нагорода (необов'язково) — гравці побачать її, коли завдання буде виконано</span><textarea id="tRw" rows="2" placeholder="Напр.: 50 золотих і прихильність старости">${esc(t.reward || '')}</textarea></label>` : ''}
      <div class="field"><span>Особисте — для кого (нікого не вибрано: увесь загін). Особисте бачать лише вони й майстер, і воно є на їхньому аркуші персонажа</span>${whoChecks(v, t.for, 'data-tfor')}</div>`,
    buttons: [{label: 'Скасувати'}, {label: 'Зберегти', primary: true, onClick: dlg => {
      const title = val(dlg, '#tT').trim(); if (!title){ toast('Як називається завдання?'); return false; }
      const steps = $$('.steprow', dlg.el).map(r => { const s = {id: $('.st', r).dataset.sid, text: $('.st', r).value.trim()}; setSt(s, +$('[data-sd]', r).dataset.st); return s; }).filter(s => s.text);
      const stv = +(($('[name=tSt]:checked', dlg.el) || {}).value || 0), done = stv > 0;
      const c = !isDM() && charOf(v, T.charId);
      const rec = {uid: old ? old.uid : store.uid, by: old ? old.by : c ? c.name : isDM() ? 'Майстер' : authorName(), title, text: val(dlg, '#tX').trim(), source: val(dlg, '#tSrc').trim(), reward: isDM() ? val(dlg, '#tRw').trim() : old ? old.reward || '' : '',
        got: {day: checked(dlg, '#tGo') ? readDateInput(v, 'tGd', dlg.el) : null, session: val(dlg, '#tGs') || null},
        done: stv === 1, failed: stv === 2, doneAt: done ? {day: checked(dlg, '#tDo') ? readDateInput(v, 'tDd', dlg.el) : null, session: val(dlg, '#tDs') || null} : null,
        steps, for: $$('[data-tfor]:checked', dlg.el).map(x => x.value), created: old ? old.created || Date.now() : Date.now(), updated: Date.now()};
      for (const k of ['text', 'source', 'failed', 'reward']) if (!rec[k]) delete rec[k];
      saveTask(id || newId('t'), rec); }}],
    onMount(dlg){
      const box = $('#tSteps', dlg.el), add = () => { box.insertAdjacentHTML('beforeend', stepRow({text: ''})); $('.steprow:last-child .st', box).focus(); };
      $('#tAdd', dlg.el).addEventListener('click', add);
      box.addEventListener('click', e => { const b = e.target.closest('[data-rm]'); if (b) b.closest('.steprow').remove();
        const x = e.target.closest('[data-sd]'); if (x) x.outerHTML = tbox((+x.dataset.st + 1) % 3, 'data-sd'); });
      box.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.classList.contains('st')){ e.preventDefault(); add(); } });
      if (!old) add();
      const stv = () => +(($('[name=tSt]:checked', dlg.el) || {}).value || 0);
      const sync = () => { $('#tGoBox', dlg.el).hidden = !checked(dlg, '#tGo'); $('#tDoneRow', dlg.el).hidden = !stv(); $('#tDoBox', dlg.el).hidden = !checked(dlg, '#tDo');
        $('#tDoL', dlg.el).textContent = stv() === 2 ? 'Коли провалено' : 'Коли виконано'; };
      for (const s of ['#tGo', '#tDo']) $(s, dlg.el).addEventListener('change', sync);
      for (const r of $$('[name=tSt]', dlg.el)) r.addEventListener('change', () => { if (stv() && !val(dlg, '#tDs')) $('#tDs', dlg.el).value = lastSesOf(v) || ''; if (stv() && !checked(dlg, '#tDo')) $('#tDo', dlg.el).checked = true; sync(); });
      sync(); } }); }
