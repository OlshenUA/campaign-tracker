"use strict";
// Ігровий календар. Дата всюди зберігається як ціле число — номер дня (day): 0 = 1-й день 1-го місяця року firstYear.
// Календар кампанії налаштовується, без високосних років. Необов'язкові поля:
//   firstYear — номер року, з якого починається лік (типово 1; у Сюзеренаті 0 ЕР);
//   alt: {era, offset} — другий лік років, напр. ДЧ = ЕР + 1847 → «66 ЕР (1913 ДЧ)»;
//   special: [{d, name}] — дні місяця поза тижнем (Середмісяць 15-го, Кінцемісяць 30-го): у них немає дня тижня;
//   holidays: [{m, d, name, note}] — свята (m — індекс місяця з 0);
//   moons: [{name, gen, period, full}] — місяці-супутники: період у днях і номер дня якоїсь повні.

const SUZERAIN_CALENDAR = {
  months: [
    ['Лихоніч', 'Лихоночі'], ['Темнень', 'Темненя'], ['Зимоспад', 'Зимоспаду'],
    ['Дощень', 'Дощня'], ['Синень', 'Синеня'], ['Блідень', 'Блідня'],
    ['Новосонь', 'Новосоня'], ['Жарень', 'Жарня'], ['Схилень', 'Схилня'],
    ['Сивень', 'Сивня'], ['Світлень', 'Світленя'], ['Золотень', 'Золотня'],
  ].map(([name, gen]) => ({name, gen, days: 30})),
  weekdays: ['Місяцеділок', 'Кравторок', 'Колосереда', 'Сталевер', 'Ярмарниця', 'Віщубота', 'Святоділя'],
  weekStart: 0,
  special: [{d: 15, name: 'Середмісяць'}, {d: 30, name: 'Кінцемісяць'}],
  firstYear: 0, era: 'ЕР', alt: {era: 'ДЧ', offset: 1847},
  moons: [
    {name: 'Лунаріс', gen: 'Лунаріса', period: 30, full: 14},   // повня на Середмісяць
    {name: 'Сивар', gen: 'Сивара', period: 180, full: 359},     // повня в ніч на Новий рік (30 Золотня) і через 180 днів (30 Блідня)
  ],
  holidays: [
    [1, 15, 'День Єдності', 'проголошення Нового Сюзеренату'], [1, 30, 'Спочинок Воїна', 'заборонене'],
    [2, 15, 'День Алутари', 'заборонене'], [2, 30, 'Проводи Зими', 'заборонене'],
    [3, 15, 'Обійми Приди', 'заборонене'], [3, 30, 'Чисті Води', 'заборонене'],
    [4, 15, 'Перша Сівба', 'заборонене'], [4, 30, 'Зелені Клятви', 'заборонене'],
    [5, 15, 'Шлюбний День', 'заборонене'], [5, 30, 'Ніч Прощення', 'заборонене'],
    [6, 15, 'Сонце Свілласа', 'заборонене'], [6, 30, 'Червоний Ранок', 'заборонене'],
    [7, 15, 'Марш Непокірних', 'заборонене'], [7, 30, 'Пробудження Вод', 'заборонене'],
    [8, 15, 'Целестикон', 'заборонене'], [8, 30, 'Магулас', 'заборонене'],
    [9, 15, 'Обіг Монети', 'заборонене'], [9, 30, 'Розділ Жнив', 'заборонене'],
    [10, 15, 'Золота Година', 'заборонене'], [10, 30, 'Кістяне Чування', 'заборонене'],
    [11, 15, 'Мор\'трет Дел', 'заборонене'], [11, 30, 'Ніч Гріха', 'заборонене'],
    [12, 15, 'Драконяче Вогнище', 'заборонене'], [12, 30, 'Кінець Року', 'дозволене, переходить у Дар Часу'],
  ].map(([m, d, name, note]) => ({m: m - 1, d, name, note})),
};
// Перша версія календаря мала хибні відмінки; вони збереглися в кампаніях — виправляє migrateCampaign. Канон форм — волт (Темненя, Синеня, Світленя, але Блідня, Золотня).
const GEN_FIX = {'Темнень': ['Темня', 'Темненя'], 'Синень': ['Синня', 'Синеня'], 'Світлень': ['Світлня', 'Світленя']};
function fixMonthGen(cal){ for (const m of (cal && cal.months) || []){ const f = m && GEN_FIX[m.name]; if (f && m.gen === f[0]) m.gen = f[1]; } }
const PLAIN_CALENDAR = {
  months: [
    ['Січень', 'січня', 31], ['Лютий', 'лютого', 28], ['Березень', 'березня', 31], ['Квітень', 'квітня', 30],
    ['Травень', 'травня', 31], ['Червень', 'червня', 30], ['Липень', 'липня', 31], ['Серпень', 'серпня', 31],
    ['Вересень', 'вересня', 30], ['Жовтень', 'жовтня', 31], ['Листопад', 'листопада', 30], ['Грудень', 'грудня', 31],
  ].map(([name, gen, days]) => ({name, gen, days})),
  weekdays: ['понеділок', 'вівторок', 'середа', 'четвер', 'пʼятниця', 'субота', 'неділя'],
  weekStart: 0,
  era: 'р.',
};
const DEFAULT_CALENDAR = SUZERAIN_CALENDAR;

function calOf(v){ const c = v && v.calendar; return c && Array.isArray(c.months) && c.months.length ? c : DEFAULT_CALENDAR; }
const mDays = mo => Math.max(1, mo.days | 0);
const calY0 = cal => isFinite(cal.firstYear) ? +cal.firstYear : 1;
function calYearLen(cal){ return cal.months.reduce((a, m) => a + mDays(m), 0) || 1; }
function dateToDay(cal, y, m, d){ let n = (y - calY0(cal)) * calYearLen(cal); for (let i = 0; i < m; i++) n += mDays(cal.months[i]); return n + (d - 1); }
function dayToDate(cal, n){ n = Math.round(n || 0); const yl = calYearLen(cal), yi = Math.floor(n / yl); let r = n - yi * yl, m = 0;
  for (; m < cal.months.length - 1; m++){ const md = mDays(cal.months[m]); if (r < md) break; r -= md; } return {y: yi + calY0(cal), m, d: r + 1}; }

// Дні поза тижнем (Середмісяць, Кінцемісяць) не мають дня тижня й не зсувають тижні.
function specialOf(cal, d){ return (cal.special || []).find(s => s.d === d) || null; }
function ordinaryIn(cal, m, upTo){ const md = mDays(cal.months[m]), lim = upTo == null ? md : Math.min(upTo, md); return lim - (cal.special || []).filter(s => s.d >= 1 && s.d <= lim).length; }
function weekdayOf(cal, n){ const w = cal.weekdays || []; if (!w.length) return '';
  const {m, d} = dayToDate(cal, n); if (specialOf(cal, d)) return '';
  const yl = calYearLen(cal), yi = Math.floor(Math.round(n || 0) / yl); let perYear = 0, before = 0;
  for (let i = 0; i < cal.months.length; i++){ const o = ordinaryIn(cal, i); perYear += o; if (i < m) before += o; }
  const k = yi * perYear + before + ordinaryIn(cal, m, d - 1) + (cal.weekStart | 0);
  return w[((k % w.length) + w.length) % w.length]; }
function holidaysOf(cal, n){ const {m, d} = dayToDate(cal, n); return (cal.holidays || []).filter(h => h.m === m && h.d === d); }
const MOON_ICONS = ['🌕', '🌖', '🌗', '🌘', '🌑', '🌒', '🌓', '🌔'];
const MOON_PHASES = ['повня', 'спадний', 'остання чверть', 'старий серп', 'молодик', 'молодий серп', 'перша чверть', 'зростаючий'];
function moonsOf(cal, n){ return (cal.moons || []).filter(mo => mo.period > 0).map(mo => {
  const p = ((((n - (mo.full | 0)) % mo.period) + mo.period) % mo.period), i = Math.round(p / mo.period * 8) % 8;
  return {name: mo.name, gen: mo.gen || mo.name, full: p === 0, phase: MOON_PHASES[i], icon: MOON_ICONS[i]}; }); }

function fmtYear(cal, y, withAlt){ let s = `${y}${cal.era ? ' ' + cal.era : ''}`;
  if (withAlt && cal.alt && cal.alt.era) s += ` (${y + (+cal.alt.offset || 0)} ${cal.alt.era})`; return s; }
function fmtDay(v, n, short){ if (n == null || isNaN(n)) return 'без дати'; const cal = calOf(v); const {y, m, d} = dayToDate(cal, n); const mo = cal.months[m] || {};
  const mn = mo.gen || mo.name || ''; return short ? `${d} ${mn}` : `${d} ${mn} ${fmtYear(cal, y)}`; }
// Коротка примітка до дня: день тижня або Середмісяць, свято, повня.
function dayNote(v, n){ const cal = calOf(v), {d} = dayToDate(cal, n), sp = specialOf(cal, d);
  return [sp ? sp.name : weekdayOf(cal, n), ...holidaysOf(cal, n).map(h => h.name), ...moonsOf(cal, n).filter(x => x.full).map(x => '🌕 повня ' + x.gen)].filter(Boolean).join(' · '); }
function fmtDayLong(v, n){ if (n == null || isNaN(n)) return 'без дати'; const cal = calOf(v), {y, m, d} = dayToDate(cal, n), mo = cal.months[m] || {};
  const lines = [`${d} ${mo.gen || mo.name || ''} ${fmtYear(cal, y, true)}`], sp = specialOf(cal, d), w = weekdayOf(cal, n);
  if (sp || w) lines.push(sp ? sp.name : w);
  for (const h of holidaysOf(cal, n)) lines.push(h.name + (h.note ? ' — ' + h.note : ''));
  for (const x of moonsOf(cal, n)) lines.push(`${x.icon} ${x.name}: ${x.phase}`);
  return lines.join('\n'); }
function daysBetween(a, b){ const d = Math.abs(b - a); return d === 1 ? '1 день' : d % 10 >= 2 && d % 10 <= 4 && (d % 100 < 10 || d % 100 >= 20) ? d + ' дні' : (d % 10 === 1 && d % 100 !== 11 ? d + ' день' : d + ' днів'); }

// Поле вводу дати: день, місяць, рік. readDateInput повертає номер дня або null.
function dateInput(v, prefix, n){ const cal = calOf(v); const {y, m, d} = dayToDate(cal, n ?? 0);
  return `<div class="datein" data-date="${prefix}"><input type="number" id="${prefix}_d" min="1" max="99" value="${d}" aria-label="День"><select id="${prefix}_m" aria-label="Місяць">${cal.months.map((mo, i) => `<option value="${i}" ${i === m ? 'selected' : ''}>${esc(mo.name)}</option>`).join('')}</select><input type="number" class="y" id="${prefix}_y" value="${y}" aria-label="Рік${cal.era ? ' (' + esc(cal.era) + ')' : ''}" title="Рік${cal.era ? ', ' + esc(cal.era) : ''}"></div>`; }
function readDateInput(v, prefix, root){ const cal = calOf(v); const q = id => (root || document).querySelector('#' + prefix + '_' + id);
  const y = parseInt(q('y').value, 10), m = parseInt(q('m').value, 10); let d = parseInt(q('d').value, 10);
  if (!isFinite(y) || !isFinite(m) || !isFinite(d)) return null; d = Math.max(1, Math.min(d, mDays(cal.months[m]))); return dateToDay(cal, y, m, d); }
