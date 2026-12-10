// Знімок «уже прочитаного» для js/seen-base.js: node tools/seen-base.js <КОД КІМНАТИ>
// Читає лише публічні дані кімнати; у файл ідуть тільки id записів і хеші (коду кімнати й текстів там немає).
const fs = require('fs'), path = require('path'), vm = require('vm'), root = path.join(__dirname, '..'), read = f => fs.readFileSync(path.join(root, f), 'utf8');
(async () => {
  const room = process.argv[2]; if (!room) throw new Error('Вкажи код кімнати');
  const cfg = vm.runInNewContext(read('js/config.js') + ';TRACKER_CONFIG'), core = read('js/editor/core.js').match(/function strHash\(s\)\{.*\}/)[0], un = read('js/unread.js');
  const hash = vm.runInNewContext(core + un.slice(un.indexOf('const URF'), un.indexOf('const UR = ')) + ';urHash');
  const t = Date.now(), raw = await (await fetch(`${cfg.firebase.databaseURL}/rooms/${room}/pub.json`)).json(); if (!raw) throw new Error('Кімнату не знайдено');
  const P = {}; for (const k in raw) P[k] = JSON.parse(raw[k]);
  const s = {}, add = (k, x) => { const key = k + ':' + x.id, h = hash(k, x), o = s[key] = s[key] || []; if (!o.includes(h)) o.push(h); };
  for (const x of P.entries || []) add('e', x); for (const x of P.sessions || []) if (x.text) add('S', x); for (const x of P.lore || []) add('l', x); for (const x of P.docs || []) add('d', x); for (const x of P.news || []) add('w', x);
  for (const x of P.status || []) for (const c of [null, ...(P.chars || []).map(c => c.id)]) add('s', x.levels ? {...x, levels: c && x.levels[c] != null ? {[c]: x.levels[c]} : undefined} : x);   // як у playerView
  const out = Object.fromEntries(Object.entries(s).map(([k, v]) => [k, v.join(' ')]));
  fs.writeFileSync(path.join(root, 'js/seen-base.js'), `"use strict";\n// Що гравці вже бачили до появи «нового» (unread.js): ключ → хеші. Знімок: tools/seen-base.js. t — час знімка (для нотаток і завдань).\nconst SEEN_BASE = ${JSON.stringify({t, s: out})};\n`);
  console.log(Object.keys(out).length, 'записів'); })();
