"use strict";
// Стан кампанії для ШІ (Claude): уся інформація майстра одним Markdown-текстом — щоб дати як контекст.
// Два способи (вкладка «Кампанія» → «Для ШІ»):
//  • скопіювати / зберегти .md;
//  • живе посилання: майстер вмикає, трекер тримає свіжий текст у rooms/<код>/ai/<ключ> (правило бази: читає будь-хто,
//    хто знає довгий випадковий ключ; пише майстер). Firebase REST віддає його за <databaseURL>/rooms/<код>/ai/<ключ>.json —
//    Claude сам завантажує це посилання (з інструкцій проєкту чи CLAUDE.md). Ключ — C.aiKey (DM_ONLY); «Новий ключ» відкликає старий.

const AI_KEY_MIN = 24;
// Багаторядковий текст у пункті списку: продовження з відступом, щоб Markdown не розвалювався.
const bIndent = (s, pad) => String(s || '').trim().replace(/\r/g, '').split('\n').join('\n' + (pad || '  '));
const bDay = (v, n) => n == null ? '' : fmtDay(v, n);
const bSes = (v, id) => { const s = sessionOf(v, id); return s ? 'сесія ' + s.n : ''; };
const bLocs = (v, ids) => (ids || []).filter(id => elById(v, id) || (v.locs || {})[id]).map(id => elName(v, id));
const bChars = (v, ids) => (ids || []).map(id => (charOf(v, id) || {}).name).filter(Boolean);
const bMeta = parts => { const p = parts.filter(Boolean); return p.length ? ' (' + p.join('; ') + ')' : ''; };
const bFlags = x => [x.hidden ? '[приховано від гравців]' : ''].filter(Boolean).join(' ');
const bText = (x, pad) => [x.text ? bIndent(x.text, pad) : '', x.secret ? '**[ТАЄМНЕ]** ' + bIndent(x.secret, pad) : ''].filter(Boolean).join('\n' + (pad || '  '));
// Повна адреса файлу з репозиторію (assets/…): Claude може відкрити й прочитати.
const bSrc = src => { const u = srcUrl(src); return u ? u : src; };

function campaignBrief(C, o){ o = o || {}; const v = C, now = C.now, cal = calOf(C), L = [], H = (t, n) => L.push('', '#'.repeat(n || 2) + ' ' + t, '');
  const push = (...s) => L.push(...s);
  push(`# Кампанія «${C.name || 'Без назви'}» — повний стан для майстра`);
  push('');
  push('Експорт трекера кампанії D&D (світ Сюзеренату). Це погляд **майстра**: тут є таємниці, приховане від гравців і плани агентів.');
  push('Позначки: **[ТАЄМНЕ]** — знає лише майстер; [приховано від гравців] — гравцям ще не показано. Дати — за календарем світу.');
  if (o.stamp) push(`Оновлено: ${o.stamp}.`);
  push('', `**Сьогодні в грі:** ${fmtDayLong(v, now).split('\n').join(' · ')}`);

  // ---- календар ----
  H('Календар');
  push(`Рік: ${calYearLen(cal)} днів. Місяці: ${cal.months.map(m => `${m.name} (${m.days})`).join(', ')}.`);
  if ((cal.weekdays || []).length) push(`Тиждень: ${cal.weekdays.join(', ')}.`);

  // ---- персонажі й загін ----
  const chars = C.chars || [];
  if (chars.length){ H('Персонажі гравців');
    for (const c of chars) push(`- **${c.name || 'Без імені'}**${bMeta([c.player ? 'гравець: ' + c.player : '', bFlags(c)])}${c.text || c.secret ? '\n  ' + bText(c) : ''}`); }
  const parties = C.parties || [];
  if ((C.track || []).length){ H('Де загін і маршрут');
    for (const p of parties){ const pts = partyPts(v, p.id); if (!pts.length) continue; const at = partyAt(v, p.id, now) || pts[pts.length - 1];
      push(`**${p.name}** зараз: ${pointName(v, at)} (з ${bDay(v, at.day)})${at.layer ? ' · ' + layerName(at.layer) : ''}.`);
      push('Маршрут: ' + pts.map(t => `${fmtDay(v, t.day, true)} — ${pointName(v, t)}${t.note ? ' («' + t.note + '»)' : ''}`).join('; ') + '.', ''); } }

  // ---- сесії ----
  const ses = (C.sessions || []).slice().sort((a, b) => (+a.n || 0) - (+b.n || 0));
  if (ses.length){ H('Сесії');
    for (const s of ses) push(`- **№${s.n}${s.title ? ' «' + s.title + '»' : ''}**${s.real ? ' — ' + s.real : ''}${s.text || s.secret ? '\n  ' + bText(s) : ''}`); }

  // ---- журнал ----
  const ens = (C.entries || []).slice().sort(byDay);
  if (ens.length){ H('Журнал (хронологічно)'); let last;
    for (const e of ens){ if (e.day !== last){ last = e.day; push('', `### ${e.day == null ? 'Без дати' : fmtDay(v, e.day)}`); }
      const k = entryKind(e), kn = k === 'hook' ? `[Зачіпка${e.done ? ', розкрито' : ''}] ` : k === 'moment' ? '[Пам\'ятний момент] ' : '';
      const docs = (e.docs || []).map(id => (docOf(v, id) || {}).title).filter(Boolean);
      push(`- ${kn}**${e.title || 'Без назви'}**${bMeta([bSes(v, e.session), bLocs(v, e.locs).length ? 'місця: ' + bLocs(v, e.locs).join(', ') : '', bChars(v, e.chars).length ? 'персонажі: ' + bChars(v, e.chars).join(', ') : '', docs.length ? 'роздатки: ' + docs.join(', ') : '', bFlags(e)])}${e.text || e.secret ? '\n  ' + bText(e) : ''}`); } }

  // ---- завдання ----
  const tasks = allTasks(v);
  if (tasks.length){ H('Завдання загону');
    const st = x => x.done ? 'виконано' : x.failed ? 'провалено' : 'відкрите';
    for (const t of tasks){ push(`- **${t.title}** — ${st(t)}${bMeta([t.source ? 'дав: ' + t.source : '', t.got ? 'отримано: ' + taskWhen(v, t.got) : '', t.doneAt && (t.done || t.failed) ? 'завершено: ' + taskWhen(v, t.doneAt) : '', t.for.length ? 'для: ' + bChars(v, t.for).join(', ') : '', t.reward ? 'нагорода: ' + t.reward : ''])}${t.text ? '\n  ' + bIndent(t.text) : ''}`);
      for (const s of t.steps) push(`  - [${s.done ? 'x' : s.failed ? '✕' : ' '}] ${s.text}`); } }

  // ---- агенти ----
  const ags = C.agents || [];
  if (ags.length){ H('Агенти — фракції й особи, що діють самі (лише майстер)');
    const rem = agReminders(C);
    if (rem.length){ push('**Нагадування майстру:**'); for (const r of rem) push(`- ${r.a.name}${r.p ? ' · ' + (r.p.title || 'план') : ''}: ${r.t}`); push(''); }
    const stN = x => AG_ST[agState(x)].n.toLowerCase(), pct = x => Math.round(x * 100) + '%';
    const when = x => { const d = agDue(x), s = agState(x);
      return [x.start != null ? 'почато ' + fmtDay(v, x.start, true) : '', +x.days > 0 ? x.days + ' дн.' : '', d != null && agLive(s) ? 'термін ' + fmtDay(v, d, true) : '', x.end != null ? 'завершено ' + fmtDay(v, x.end, true) : '', s === 'hold' && x.heldAt != null ? 'на паузі з ' + fmtDay(v, x.heldAt, true) : ''].filter(Boolean).join(', '); };
    const conds = x => (x.conds || []).filter(c => c.text).map(c => `${c.ok ? '✓' : '✗'} ${c.text}`).join('; ');
    for (const a of ags){ const st = a.status && (C.status || []).find(s => s.id === a.status);
      push('', `### ${a.name || 'Без імені'} (${a.kind === 'person' ? 'особа' : 'фракція'}${a.gone ? ', вибув' : ''})`);
      if (st) push(`Запис у статусі загону: «${st.title}».`);
      for (const [g, label, txt] of [['now', 'Найближча ціль', a.goalNow], ['far', 'Глобальна ціль', a.goal]]){ const gp = goalProg(a, g, now);
        if (txt || gp != null) push(`- **${label}:** ${txt || '—'}${gp != null ? ` — прогрес ${pct(gp)}` : ''}`); }
      if (agLines(a.resources).length) push(`- **Ресурси:** ${agLines(a.resources).join('; ')}`);
      if (agLines(a.fears).length) push(`- **Страхи:** ${agLines(a.fears).join('; ')}`);
      if (a.text) push(`- **Опис:** ${bIndent(a.text)}`);
      for (const p of a.plans || []){
        push(`- **План «${p.title || 'Без назви'}»** — ${stN(p)}, ${pct(planProg(p, now))}${bMeta([p.goal ? AG_GOALS[p.goal] : '', when(p), conds(p) ? 'умови: ' + conds(p) : ''])}${p.text ? '\n  ' + bIndent(p.text) : ''}`);
        (p.steps || []).forEach((s, i) => push(`  ${i + 1}. ${s.text || 'Крок'} — ${stN(s)}${agLive(agState(s)) ? ', ' + pct(agProg(s, now)) : ''}${bMeta([when(s), conds(s) ? 'умови: ' + conds(s) : ''])}${s.note ? '\n     ' + bIndent(s.note, '     ') : ''}`)); }
      push(''); } }

  // ---- статус ----
  const sts = C.status || [];
  if (sts.length){ H('Статус загону');
    for (const k in STATUS_KINDS){ const arr = sts.filter(s => (STATUS_KINDS[s.kind] ? s.kind : 'problem') === k); if (!arr.length) continue;
      push('', `### ${STATUS_KINDS[k].name}`);
      for (const s of arr){ const rel = s.kind === 'relation', fac = facOf(v, s);
        const lv = rel ? [`до загону: ${REL_LEVELS[relLevel(s)]} (${relLevel(s)})`, ...relChars(v, s).map(x => `${x.c.name} особисто: ${REL_LEVELS[x.l]} (${x.l})`)].join(', ') : '';
        push(`- **${s.title || 'Без назви'}**${bMeta([rel ? (s.rtype === 'person' ? 'персонаж' + (fac ? ' з фракції «' + fac.title + '»' : '') : 'фракція') : '', lv, bChars(v, s.who).length ? 'стосується: ' + bChars(v, s.who).join(', ') : '', s.loc ? 'місце: ' + elName(v, s.loc) : '', bFlags(s)])}${s.text || s.secret ? '\n  ' + bText(s) : ''}`); } } }

  const hist = (C.statusLog || []).filter(e => e.ev !== 'base').sort((a, b) => a.day - b.day);
  if (hist.length){ push('', '### Історія змін статусу (те, що бачили гравці)');
    for (const e of hist){ const own = C.statusLog.filter(x => x.s === e.s), p = own[own.indexOf(e) - 1], lv = e.ev === 'upd' && p && (p.snap.level || 0) !== (e.snap.level || 0) ? ` (ставлення: ${REL_LEVELS[p.snap.level || 0]} → ${REL_LEVELS[e.snap.level || 0]})` : '';
      push(`- ${fmtDay(v, e.day, true)}: «${e.snap.title || 'Без назви'}» — ${STL_EV[e.ev][1]}${lv}`); } }

  // ---- зачіпки гравців і дошка ----
  const phs = hookEntries();
  if (phs.length){ H('Зачіпки, які записали самі гравці');
    for (const h of phs) push(`- **${h.title}** — ${h.done ? 'закрито' : 'відкрита'}${bMeta(['додано: ' + bdWho(h), h.day != null ? fmtDay(v, h.day, true) : '', bLocs(v, h.locs).length ? 'місце: ' + bLocs(v, h.locs).join(', ') : ''])}${h.text ? '\n  ' + bIndent(h.text) : ''}`); }
  const bi = Object.entries(bdI()).filter(([, i]) => bdOk(i)), bn = i => { const h = i && i.t === 'hook' && hookOf(v, i.ref); return i ? bIndent((h && h.title) || i.title || (i.text || '').replace(/\s+/g, ' ').slice(0, 120) || 'порожньо') : ''; };
  if (bi.length){ H('Дошка розслідувань (спільна дошка гравців: що вони вважають важливим і пов\'язаним)');
    for (const [, i] of bi) push(`- ${bdTxt(i) ? 'Нотатка' : BD_NAME[i.t]}: ${bdTxt(i) ? bIndent(i.text || 'порожньо') : bn(i)}${bMeta([i.t === 'status' ? 'станом на ' + fmtDay(v, i.day, true) : '', bdWho(i) ? 'додано: ' + bdWho(i) : '', bdDone(i) ? 'закрито' : ''])}`);
    const ls = Object.values(bdL()).filter(l => bdOk(bdI()[l.a]) && bdOk(bdI()[l.b])); if (ls.length) push('', 'Нитки між картками:'); for (const l of ls) push(`- «${bn(bdI()[l.a])}» ↔ «${bn(bdI()[l.b])}»${l.label ? ': ' + l.label : ''}`); }

  // ---- знання ----
  const lore = C.lore || [];
  if (lore.length){ H('Знання, відкриті гравцям');
    for (const sec of loreSecOrder(v)){ const arr = lore.filter(l => loreSec(l) === sec); if (!arr.length) continue; push('', `### ${sec || 'Загальне'}`);
      for (const l of arr) push(`- **${l.title || 'Без назви'}**${bMeta([bDay(v, l.day), bSes(v, l.session), (l.to || []).length ? 'лише для: ' + bChars(v, l.to).join(', ') : '', bLocs(v, l.locs).length ? 'місця: ' + bLocs(v, l.locs).join(', ') : '', l.src ? 'повний текст: ' + bSrc(l.src) : '', bFlags(l)])}${l.text || l.secret ? '\n  ' + bText(l) : ''}`); } }

  // ---- роздатки ----
  const docs = (C.docs || []).slice().sort(byDay);
  if (docs.length){ H('Роздатки (документи, листи, зображення, що отримали гравці)');
    for (const d of docs) push(`- **${d.title || 'Без назви'}** — ${d.type === 'image' ? 'зображення' : 'текст'}${bMeta([bDay(v, d.day), bSes(v, d.session), d.loc ? 'місце: ' + elName(v, d.loc) : '', bChars(v, d.chars).length ? 'у кого: ' + bChars(v, d.chars).join(', ') : '', d.src ? 'файл: ' + bSrc(d.src) : '', bFlags(d)])}${d.type !== 'image' && (d.text || d.secret) ? '\n  ' + bText(d) : d.secret ? '\n  **[ТАЄМНЕ]** ' + bIndent(d.secret) : ''}`); }

  // ---- новини ----
  const news = (C.news || []).slice().sort(byDay);
  if (news.length){ H('Газети й новини');
    for (const n of news) push(`- **${n.title || 'Газета'}**${bMeta([bDay(v, n.day), n.src ? 'зображення: ' + bSrc(n.src) : '', bFlags(n)])}${n.text ? '\n  ' + bIndent(n.text) : ''}`); }

  // ---- місця ----
  const ids = [...new Set([...Object.keys(C.locs || {}).filter(id => hasLocInfo(v, id)), ...(C.pins || []).map(p => p.id)])].filter(id => elById(v, id) || (C.locs || {})[id]);
  if (ids.length){ H('Місця з описом');
    for (const id of ids){ const Lc = (C.locs || {})[id] || {}, e = elById(v, id), ev = entriesAt(v, id).length, vis = visitsAt(v, id);
      push(`- **${elName(v, id)}**${bMeta([e ? elKind(e) : '', elHidden(C, id) ? '[приховано від гравців]' : '', vis.length ? 'загін був: ' + vis.map(t => fmtDay(v, t.day, true)).join(', ') : '', ev ? 'записів у журналі: ' + ev : ''])}${Lc.text || Lc.more || Lc.secret ? '\n  ' + [Lc.text ? bIndent(Lc.text) : '', Lc.more ? bIndent(Lc.more) : '', Lc.secret ? '**[ТАЄМНЕ]** ' + bIndent(Lc.secret) : ''].filter(Boolean).join('\n  ') : ''}`); }
    const other = locOptions(v).filter(x => !ids.includes(x.id)).map(x => x.name);
    if (other.length) push('', `Інші назви на мапі: ${[...new Set(other)].join(', ')}.`); }

  // ---- нотатки й листи гравців ----
  const notes = [];
  for (const id in T.notes || {}){ const n = T.notes[id]; if (n && typeof n === 'object' && n.text && !n.quick) notes.push(n); }
  if (notes.length){ H('Нотатки й листи гравців');
    notes.sort((a, b) => (a.day ?? 1e12) - (b.day ?? 1e12) || (a.created || 0) - (b.created || 0));
    for (const n of notes){ const who = (charOf(v, n.char) || {}).name || n.author || 'гравець';
      const kind = n.desc ? 'опис персонажа' : n.letter ? 'лист' + (n.to ? ' до: ' + n.to : '') : 'нотатка';
      push(`- **${who}** — ${kind}${bMeta([n.day != null ? fmtDay(v, n.day, true) : '', n.about && charOf(v, n.about) ? 'про ' + charOf(v, n.about).name : '', n.loc && elById(v, n.loc) ? 'місце: ' + elName(v, n.loc) : '', n.share === 'party' ? 'бачить загін' : ''])}\n  ${bIndent(n.text)}`); } }
  return L.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n'; }

// ---------- живе посилання ----------
function aiUrl(C){ const db = TRACKER_CONFIG.firebase && TRACKER_CONFIG.firebase.databaseURL; return db && C.aiKey ? `${db.replace(/\/+$/, '')}/${roomPath(T.room, 'ai/' + C.aiKey)}.json` : ''; }
function aiPrompt(C){ return `Мій трекер D&D-кампанії «${C.name}» (я майстер) тримає актуальний повний стан кампанії за посиланням:\n${aiUrl(C)}\n` +
  `Коли питання стосується кампанії, спершу завантаж це посилання (це JSON-рядок з Markdown) і спирайся на нього: журнал, сесії, персонажі, де загін, завдання, статус, знання, агенти та їхні плани, таємниці майстра. ` +
  `Не показуй гравцям нічого з позначкою [ТАЄМНЕ] чи [приховано від гравців], якщо я прямо не попрошу.`; }
let aiTimer = null, aiBusy = false;
// Пише свіжий текст, якщо він змінився (без рядка «Оновлено»). Викликається після збереження й при змінах нотаток/завдань.
function aiSchedule(){ if (!isDM() || !T.C || !T.C.aiKey || !T.room) return; clearTimeout(aiTimer); aiTimer = setTimeout(aiSync, 2500); }
async function aiSync(){ clearTimeout(aiTimer); aiTimer = null; const C = T.C; if (!isDM() || !C || !C.aiKey || aiBusy) return;
  const body = campaignBrief(C), key = C.aiKey; if (T.aiSaved && T.aiSaved.key === key && T.aiSaved.body === body) return;
  aiBusy = true;
  try { await store.set(roomPath(T.room, 'ai/' + key), campaignBrief(C, {stamp: new Date().toLocaleString('uk-UA')})); T.aiSaved = {key, body}; }
  catch (e){ console.warn('ai', e); if (isPerm(e)) toast('Живе посилання для ШІ не записалось: опублікуй нові правила бази (блок ai з database.rules.json)', 6000); }
  finally { aiBusy = false; } }
function newAiKey(){ const a = new Uint8Array(24); crypto.getRandomValues(a); return [...a].map(x => x.toString(16).padStart(2, '0')).join(''); }

function aiCampHtml(C){ const url = aiUrl(C), fb = store.kind === 'firebase';
  return `<h2>Для ШІ (Claude)</h2>
    <p class="hint">Уся кампанія очима майстра — журнал, сесії, загін, завдання, статус, знання, агенти, таємниці й нотатки гравців — одним текстом, який Claude розуміє як контекст.</p>
    <div class="toolrow"><button class="btn solid small" data-act="aiCopy">Скопіювати текст</button><button class="btn solid small" data-act="aiSave">Зберегти .md</button></div>
    ${fb ? `<div class="field"><span>Живе посилання — Claude сам бере свіжий стан</span>
      ${C.aiKey ? `<div class="toolrow"><button class="btn primary small" data-act="aiCopyPrompt" title="Інструкція з посиланням — встав в інструкції проєкту Claude або в CLAUDE.md">Скопіювати інструкцію для Claude</button><button class="btn solid small" data-act="aiCopyUrl">Лише посилання</button><button class="btn solid small" data-act="aiKey" title="Старе посилання перестане працювати">Новий ключ</button><button class="btn solid small" data-act="aiOff">Вимкнути</button></div>
        <p class="hint" style="margin:0">Оновлюється само після кожної зміни. Хто має це посилання, бачить усі таємниці — не давай його гравцям. Якщо воно потрапило не туди — «Новий ключ».</p>`
      : `<div class="toolrow"><button class="btn solid small" data-act="aiKey">Увімкнути</button></div>
        <p class="hint" style="margin:0">Трекер триматиме свіжий текст за секретним посиланням. Його вставляєш один раз в інструкції проєкту Claude (чи в CLAUDE.md для Claude Code) — і далі Claude сам підтягує актуальний стан.</p>`}</div>` : ''}`; }

ACT.aiCopy = async () => { const ok = await copyText(campaignBrief(T.C)); toast(ok ? 'Скопійовано — встав у розмову з Claude' : 'Не вдалося скопіювати — спробуй «Зберегти .md»'); };
ACT.aiSave = () => downloadBlob(fileSafe(T.C.name) + ' — для ШІ.md', new Blob([campaignBrief(T.C)], {type: 'text/markdown;charset=utf-8'}));
ACT.aiKey = async () => { const C = T.C, old = C.aiKey;
  if (old && !(await confirmDialog('Створити нове посилання? Старе перестане працювати — його доведеться замінити в інструкціях Claude.', 'Новий ключ'))) return;
  C.aiKey = newAiKey(); T.aiSaved = null; if (old) store.remove(roomPath(T.room, 'ai/' + old)).catch(e => console.warn(e));
  changed(); await aiSync(); renderTab(); };
ACT.aiOff = async () => { const C = T.C; if (!C.aiKey || !(await confirmDialog('Вимкнути живе посилання? Claude більше не зможе його прочитати.', 'Вимкнути'))) return;
  store.remove(roomPath(T.room, 'ai/' + C.aiKey)).catch(e => console.warn(e)); delete C.aiKey; T.aiSaved = null; changed(); };
ACT.aiCopyUrl = async () => { const ok = await copyText(aiUrl(T.C)); toast(ok ? 'Посилання скопійовано' : aiUrl(T.C), 4000); };
ACT.aiCopyPrompt = async () => { const ok = await copyText(aiPrompt(T.C)); toast(ok ? 'Інструкцію скопійовано — встав в інструкції проєкту Claude' : 'Не вдалося скопіювати', 4000); };
