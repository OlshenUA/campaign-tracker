"use strict";
// Режим знімків для довідки: index.html?shot=<назва>. Вигадана демо-кампанія очима гравця, без бази й без збереження.
// Знімки — img/help/<назва>.jpg, інструкція в tools/help-shots.md. Новий знімок — гілка в setupShot().
const SHOT = new URLSearchParams(location.search).get('shot');

function demoCampaign(){
  const C = newCampaign('Північ Крайтрену');
  const d = (day, m) => dateToDay(C.calendar, 66, m || 0, day);
  C.now = d(9);
  C.chars = [{id: 'cY', name: 'Ярема', player: 'Оля', color: '#8a1c1c', text: 'Колишній митник із Кратбурга. Рахує все, навіть чужі гріхи.'},
    {id: 'cO', name: 'Ольгерд Сивий', player: 'Тарас', color: '#1f4e8a'}, {id: 'cZ', name: 'Злата', player: 'Ніна', color: '#2f6b2a'}, {id: 'cT', name: 'Брат Тиберій', player: 'Ігор', color: '#5b2a7a'}];
  C.pins = [{id: 'pB', x: 1655, y: 1105, type: 'house', size: 46, label: 'Гнилий Брід'}, {id: 'pT', x: 2050, y: 820, type: 'tower', size: 54, label: 'Сторожова вежа'},
    {id: 'pM', x: 1420, y: 1215, type: 'cave', size: 52, label: 'Стара шахта'}, {id: 'pV', x: 2330, y: 1010, type: 'manor', size: 64, label: 'Маєток Вереса'}, {id: 'pC', x: 1880, y: 930, type: 'camp', size: 50, label: 'Табір мисливців'}];
  C.locs = {pB: {title: 'Гнилий Брід', text: 'Рибальське село на краю болота. Тут усі щось винні старості — і всі мовчать про те, що бачили на трясовині.'},
    pT: {title: 'Сторожова вежа', text: 'Покинута вежа на пагорбі. Звідси видно весь брід — і тих, хто ходить уночі.'},
    pM: {title: 'Стара шахта', text: 'Закрита після обвалу. Двері вхідної штольні хтось нещодавно змастив.'},
    pV: {title: 'Маєток Вереса', text: 'Дім місцевого землевласника.'}, pC: {title: 'Табір мисливців', text: 'Сезонний табір. Мисливці продають шкури й чутки.'}};
  C.sessions = [{id: 'se1', n: 1, title: 'Прибуття', real: '2026-10-04'}, {id: 'se2', n: 2, title: 'Трясовина', real: '2026-10-18'}, {id: 'se3', n: 3, title: 'Вежа', real: '2026-11-01'}];
  C.track = [{id: 'r1', party: 'g1', day: d(2), x: 1655, y: 1105, loc: 'pB'}, {id: 'r2', party: 'g1', day: d(5), x: 1880, y: 930, loc: 'pC'}, {id: 'r3', party: 'g1', day: d(8), x: 2050, y: 820, loc: 'pT'}];
  C.entries = [
    {id: 'e1', day: d(2), session: 'se1', title: 'Прибуття в Гнилий Брід', text: 'Загін дістався села до темряви. Староста Орт пообіцяв нічліг в обмін на допомогу: зник рибалка Мирон.', locs: ['pB'], chars: []},
    {id: 'e2', day: d(3), session: 'se1', title: 'Корчма «Мокра чапля»', text: 'Корчмарка шепнула, що Мирона бачили біля старої шахти. **Ярема** виграв у кості мапу трясовини.', locs: ['pB'], chars: ['cY']},
    {id: 'e3', day: d(5), session: 'se2', title: 'Через трясовину', text: 'Шлях до табору мисливців забрав два дні. Злата помітила на мулі сліди чобіт — свіжі, у бік вежі.', locs: ['pC'], chars: ['cZ']},
    {id: 'e4', day: d(8), session: 'se3', title: 'Вогонь на вежі', text: 'Уночі на покинутій вежі горів вогонь. Загін піднявся нагору й знайшов кинутий плащ із гербом Вереса.', locs: ['pT'], chars: []}];
  C.docs = [{id: 'h1', title: 'Записка з кишені плаща', type: 'text', text: '«Опівночі біля шахти. Принеси те, що обіцяв. — В.»', day: d(8), session: 'se3', loc: 'pT'}];
  C.lore = [{id: 'k1', title: 'Болотяні вогні', section: 'Місцеві легенди', locs: ['pB'], day: d(3), session: 'se1', text: 'Кажуть, вогні над трясовиною — душі тих, хто не сплатив борг старості.'},
    {id: 'k2', title: 'Дім Вереса', section: 'Знать', locs: ['pV'], day: d(8), session: 'se3', text: 'Старий рід, що збіднів після закриття шахти.'}];
  C.news = [{id: 'w1', title: 'Кратбурзький кур\'єр', day: d(6), text: '**Податки на сіль знову зростуть.** Магістрат обіцяє, що востаннє.'}];
  C.status = [{id: 'z1', kind: 'relation', title: 'Село Гнилий Брід', text: 'Вдячні за допомогу, але досі не довіряють чужинцям.', level: 1},
    {id: 'z2', kind: 'relation', rtype: 'person', faction: 'z1', title: 'Староста Орт', text: 'Обіцяв нагороду за Мирона.', level: 1, levels: {cY: -1}},
    {id: 'z3', kind: 'relation', rtype: 'person', title: 'Пан Верес', text: 'Ще не знає, що його плащ у вас.', level: -1},
    {id: 'z4', kind: 'problem', title: 'Борг перед корчмаркою', text: '12 срібняків за кімнати й ель.'},
    {id: 'z5', kind: 'perk', title: 'Мапа трясовини', text: 'Шлях через болото на день коротший.'}];
  return C;
}

function demoPlayerState(C, charId){
  const now = Date.now(), d = (day) => dateToDay(C.calendar, 66, 0, day);
  const notes = {
    n1: {uid: 'uY', author: 'Ярема', char: 'cY', share: 'party', text: 'Староста щось приховує: щоразу, коли питаємо про шахту, міняє тему.', loc: 'pB', day: d(3), created: now - 9e6},
    n2: {uid: 'uZ', author: 'Злата', char: 'cZ', share: 'party', text: 'Сліди чобіт — розмір великий, підбиті цвяхами. Не селянські.', loc: 'pC', day: d(5), created: now - 8e6},
    n3: {uid: 'uY', author: 'Ярема', char: 'cY', share: 'dm', text: 'Хочу непомітно забрати мапу з дому старости.', day: d(4), created: now - 7e6},
    l1: {uid: 'uY', author: 'Ярема', char: 'cY', letter: true, to: 'Сестрі Ганні, Кратбург', text: 'Ганно, я в болотах на півночі. Тут платять за знайдених людей більше, ніж митниця за рік. Не кажи матері.\n\nПоверну борг до зими.', day: d(4), sent: d(4), session: 'se1', created: now - 6e6}};
  const tasks = {
    t1: {uid: 'uY', by: 'Ярема', title: 'Знайти рибалку Мирона', source: 'Староста Орт', text: 'Нагорода — 30 срібняків і човен.', got: {day: d(2), session: 'se1'}, done: false,
      steps: [{id: 's1', text: 'Розпитати в корчмі', done: true}, {id: 's2', text: 'Перейти трясовину до табору', done: true}, {id: 's3', text: 'Дізнатися, хто палив вогонь на вежі', done: true}, {id: 's4', text: 'Обшукати стару шахту', done: false}], created: now - 9e6},
    t2: {uid: 'uY', by: 'Ярема', title: 'Повернути борг сестрі', source: 'Ярема', for: ['cY'], got: {day: d(4), session: 'se1'}, done: false, steps: [{id: 's5', text: 'Зібрати 40 срібняків', done: false}], created: now - 8e6},
    t3: {uid: 'uZ', by: 'Злата', title: 'Викупити шкуру білого вовка', source: 'Мисливець Гнат', got: {day: d(5), session: 'se2'}, failed: true, done: false, doneAt: {day: d(7), session: 'se2'},
      steps: [{id: 's6', text: 'Назбирати 15 срібняків', done: true}, {id: 's7', text: 'Встигнути до від\'їзду купця', failed: true}], created: now - 7e6},
    t4: {uid: 'uO', by: 'Ольгерд Сивий', title: 'Домовитися про нічліг', source: 'Староста Орт', got: {day: d(2), session: 'se1'}, done: true, doneAt: {day: d(2), session: 'se1'}, steps: [], created: now - 9.5e6}};
  const mine = {[quickKey(charId)]: {quick: true, text: 'Орт — староста, бреше\nКорчмарка Леся — 12 срібних\nВерес = «В.» із записки?\nКупити мотузку й ліхтар'}};
  return {notes, tasks, mine};
}

// Місце в центрі, а нижній край мапи — по низу екрана (без порожнього тла під мапою).
function focusFill(id){ selectLoc(id, true); const r = MV.stage.getBoundingClientRect(); MV.oy = Math.max(MV.oy, r.height - V().map.H * MV.s); mvDraw(); }

async function setupShot(name){
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  store = {kind: 'local', uid: 'uY', online: true, get: async () => null, set: async () => {}, update: async () => {}, remove: async () => {}, on: () => () => {}};
  window.flush = () => {}; window.scheduleFlush = () => {}; window.saveSession = () => {}; window.writeMember = () => {};
  const C = demoCampaign(), st = demoPlayerState(C, 'cY'); C.map = await fetch('maps/kraitren-north-start.json').then(r => r.json());
  Object.assign(T, {room: 'DEMO', role: 'player', name: 'Ярема', charId: 'cY', P: migrateCampaign(derivePublic(clone(C))), day: C.now, party: 'g1', notes: st.notes, mine: st.mine, tasks: st.tasks, quick: {}});
  $('#start').hidden = true; $('#app').hidden = false; $('#povBtn').hidden = true; $('#roomBtn').textContent = 'DEMO';
  MV.auto = true; renderHud(); mvResize(); refresh(); mvFit(); await sleep(400);
  if (name === 'map'){ focusFill('pB'); }
  if (name === 'journal'){ T.jw = Object.assign(T.jw || {}, {tab: 'chron'}); openView({t: 'journal'}); await sleep(500); const b = $('#viewer .vbody'); if (b) b.scrollTop = 0; }
  if (name === 'tasks'){ T.jw = Object.assign(T.jw || {}, {tab: 'tasks'}); openView({t: 'journal'}); }
  if (name === 'sheet'){ openView({t: 'char', id: 'cY'}); await sleep(500); const b = $('#viewer .vbody'); if (b) b.scrollTop = 150; }
  if (name === 'status'){ T.stOpen = {z1: true}; openView({t: 'status'}); }
  if (name === 'note'){ focusFill('pB'); await sleep(300); ACT.newNote({loc: 'pB'}); await sleep(200); const t = $('#nT'); if (t) t.value = 'Корчмарка знає більше, ніж каже. Повернутися до неї ввечері, коли піде староста.'; }
  if (name === 'news'){ ACT.newsToggle(); }
  if (name === 'help'){ ACT.help(); }
  await sleep(600); document.body.dataset.shotReady = '1';
}
