"use strict";
// Ігровий календар. Дата всюди зберігається як ціле число — номер дня (day): 0 = 1-й день 1-го місяця 1-го року.
// Календар кампанії налаштовується (місяці з довжиною, дні тижня, позначка ери), без високосних років.

const DEFAULT_CALENDAR = {
  months: [
    ['Січень', 'січня', 31], ['Лютий', 'лютого', 28], ['Березень', 'березня', 31], ['Квітень', 'квітня', 30],
    ['Травень', 'травня', 31], ['Червень', 'червня', 30], ['Липень', 'липня', 31], ['Серпень', 'серпня', 31],
    ['Вересень', 'вересня', 30], ['Жовтень', 'жовтня', 31], ['Листопад', 'листопада', 30], ['Грудень', 'грудня', 31],
  ].map(([name, gen, days]) => ({name, gen, days})),
  weekdays: ['понеділок', 'вівторок', 'середа', 'четвер', 'пʼятниця', 'субота', 'неділя'],
  weekStart: 0,   // який день тижня припадає на day 0
  era: 'р.',
};

function calOf(v){ const c = v && v.calendar; return c && Array.isArray(c.months) && c.months.length ? c : DEFAULT_CALENDAR; }
function calYearLen(cal){ return cal.months.reduce((a, m) => a + Math.max(1, m.days | 0), 0) || 1; }
function dateToDay(cal, y, m, d){ const yl = calYearLen(cal); let n = (y - 1) * yl; for (let i = 0; i < m; i++) n += Math.max(1, cal.months[i].days | 0); return n + (d - 1); }
function dayToDate(cal, n){ n = Math.round(n || 0); const yl = calYearLen(cal); const y = Math.floor(n / yl) + 1; let r = n - (y - 1) * yl; let m = 0;
  for (; m < cal.months.length - 1; m++){ const md = Math.max(1, cal.months[m].days | 0); if (r < md) break; r -= md; } return {y, m, d: r + 1}; }
function weekdayOf(cal, n){ const w = cal.weekdays || []; if (!w.length) return ''; return w[(((n + (cal.weekStart | 0)) % w.length) + w.length) % w.length]; }
function fmtDay(v, n, short){ if (n == null || isNaN(n)) return 'без дати'; const cal = calOf(v); const {y, m, d} = dayToDate(cal, n); const mo = cal.months[m] || {};
  const mn = mo.gen || mo.name || ''; return short ? `${d} ${mn}` : `${d} ${mn} ${y}${cal.era ? ' ' + cal.era : ''}`; }
function fmtDayLong(v, n){ const cal = calOf(v); const w = weekdayOf(cal, n); return fmtDay(v, n) + (w ? ', ' + w : ''); }
function daysBetween(a, b){ const d = Math.abs(b - a); return d === 1 ? '1 день' : d % 10 >= 2 && d % 10 <= 4 && (d % 100 < 10 || d % 100 >= 20) ? d + ' дні' : (d % 10 === 1 && d % 100 !== 11 ? d + ' день' : d + ' днів'); }

// Поле вводу дати: день, місяць, рік. readDateInput повертає номер дня або null.
function dateInput(v, prefix, n){ const cal = calOf(v); const {y, m, d} = dayToDate(cal, n ?? 0);
  return `<div class="datein" data-date="${prefix}"><input type="number" id="${prefix}_d" min="1" max="99" value="${d}" aria-label="День"><select id="${prefix}_m" aria-label="Місяць">${cal.months.map((mo, i) => `<option value="${i}" ${i === m ? 'selected' : ''}>${esc(mo.name)}</option>`).join('')}</select><input type="number" class="y" id="${prefix}_y" value="${y}" aria-label="Рік"></div>`; }
function readDateInput(v, prefix, root){ const cal = calOf(v); const q = id => (root || document).querySelector('#' + prefix + '_' + id);
  const y = parseInt(q('y').value, 10), m = parseInt(q('m').value, 10); let d = parseInt(q('d').value, 10);
  if (!isFinite(y) || !isFinite(m) || !isFinite(d)) return null; d = Math.max(1, Math.min(d, Math.max(1, cal.months[m].days | 0))); return dateToDay(cal, y, m, d); }
