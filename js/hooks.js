"use strict";
// Зачіпки гравців. Майстрові зачіпки — записи журналу (C.entries, kind:'hook'); гравцеві лежать окремо, як завдання:
// rooms/<код>/hooks/<id> = {uid, by /* ім'я */, char /* персонаж, що додав */, title, text, day, session, loc, done, created, updated}.
// Пише майстер або будь-хто з members/; змінює й видаляє (в інтерфейсі) автор чи майстер, відмітити розкритою може кожен.
// hookEntries() подає їх у вигляді записів журналу (ph: true), allEntries(v) — разом із записами майстра.
let _hk = {src: null, out: []};
function hookEntries(){ if (_hk.src === T.hooks) return _hk.out; const out = [];
  for (const id in T.hooks || {}){ const h = T.hooks[id]; if (!h || typeof h !== 'object' || !h.title) continue;
    out.push({id, ph: true, kind: 'hook', uid: h.uid, by: h.by || 'Гравець', char: h.char || null, title: h.title, text: h.text || '', day: h.day ?? null, session: h.session || null, locs: h.loc ? [h.loc] : [], chars: [], docs: [], done: !!h.done, created: h.created || 0, seq: 1e6 + (h.created || 0) / 1e13}); }
  _hk = {src: T.hooks, out: out.sort((a, b) => a.created - b.created)}; return _hk.out; }
const allEntries = v => (v.entries || []).concat(hookEntries());
const hookOf = (v, id) => allEntries(v).find(e => e.id === id && entryKind(e) === 'hook');
const canEditHook = h => dmView() || h.uid === store.uid || (!!h.char && h.char === T.charId && !isDM());
const hookBy = (v, h) => `<span class="hk-by">додано: ${noteAuthor(v, {char: h.char, author: h.by})}</span>`;
const hookTools = h => `<span class="etools"><button class="btn small" data-act="hookDone" data-id="${esc(h.id)}" title="${h.done ? 'Знову відкрити' : 'Позначити розкритою'}">${h.done ? '↺' : '✓'}</button>${canEditHook(h) ? `<button class="btn small" data-act="editHook" data-id="${esc(h.id)}" title="Змінити">✎</button>` : ''}</span>`;
const RULES_MSG = 'База ще не дозволяє цього: майстру треба оновити правила (database.rules.json → Firebase → Rules → Publish)';
async function saveHook(id, rec){ const keep = T.hooks; T.hooks = Object.assign({}, T.hooks, {[id]: rec}); if (!rec) delete T.hooks[id]; refreshNotes();
  try { await store.set(roomPath(T.room, 'hooks/' + id), rec); return true; }
  catch (e){ console.error(e); T.hooks = keep; refreshNotes(); toast(isPerm(e) ? RULES_MSG : 'Не вдалося зберегти: ' + (e.message || e), 6000); return false; } }
ACT.newHook = d => editHook(null, d.loc ? {loc: d.loc} : null);
ACT.editHook = d => editHook(d.id);
ACT.hookDone = d => { const h = (T.hooks || {})[d.id]; if (h) saveHook(d.id, Object.assign({}, h, {done: !h.done, updated: Date.now()})); };
// after(id) — після збереження (дошка розслідувань кладе на себе нову зачіпку).
function editHook(id, preset, after){
  const v = V(), old = id && (T.hooks || {})[id]; if (id && !old) return; if (old && !canEditHook(Object.assign({id}, old))) return toast('Це зачіпка іншого персонажа');
  const h = old || Object.assign({title: '', text: '', day: T.day, session: lastSesOf(v), loc: null}, preset || {}), ses = (v.sessions || []).slice().sort((a, b) => (+b.n || 0) - (+a.n || 0));
  openDialog({title: '🪝 ' + (old ? 'Зачіпка' : 'Нова зачіпка') + ' · ' + (old ? old.by : authorName()),
    body: `<label class="field"><span>Зачіпка</span><input type="text" id="hkT" maxlength="200" value="${esc(h.title)}" placeholder="Напр.: Чому староста боїться шахти?"></label>
      <label class="field"><span>Подробиці (необов'язково)</span><textarea id="hkX" rows="5" placeholder="Хто сказав, що бачили, на що це схоже…">${esc(h.text || '')}</textarea></label>
      <label class="field"><span>Місце (необов'язково)</span><select id="hkL">${locSelectOptions(v, '— без місця —', h.loc)}</select></label>
      <div class="row"><div class="field"><span>Дата в грі</span>${dateInput(v, 'hkD', h.day ?? T.day)}</div>
        <label class="field"><span>Сесія</span><select id="hkS"><option value="">— без сесії —</option>${ses.map(s => `<option value="${esc(s.id)}" ${s.id === h.session ? 'selected' : ''}>№${esc(s.n)}${s.title ? ' · ' + esc(s.title) : ''}</option>`).join('')}</select></label></div>
      <p class="hint">Зачіпку побачить увесь загін і майстер — з твоїм іменем.</p>`,
    buttons: [old && {label: 'Видалити', danger: true, left: true, onClick: async () => { if (!(await confirmDialog('Видалити зачіпку «' + old.title + '»?', 'Видалити', true))) return false; return saveHook(id, null); }},
      {label: 'Скасувати'}, {label: 'Зберегти', primary: true, onClick: async dlg => { const title = val(dlg, '#hkT').trim(); if (!title){ toast('Сформулюй зачіпку'); return false; }
        const day = readDateInput(v, 'hkD', dlg.el); if (day == null){ toast('Перевір дату'); return false; }
        const rec = {uid: old ? old.uid : store.uid, by: old ? old.by : authorName(), char: old ? old.char || null : T.charId || null, title, text: val(dlg, '#hkX').trim(), day, session: val(dlg, '#hkS') || null, loc: val(dlg, '#hkL') || null,
          done: !!(old && old.done), created: (old && old.created) || Date.now(), updated: Date.now()}, nid = id || newId('hk');
        for (const k of ['char', 'text', 'session', 'loc', 'done']) if (!rec[k]) delete rec[k];
        if (!(await saveHook(nid, rec))) return false; if (after) after(nid); }}]}); }
