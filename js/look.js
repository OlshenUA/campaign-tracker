"use strict";
// Шари мапи й «Вигляд мапи» (шестерня справа знизу).
// Шари — ті самі, що в редакторі (0 земля, >0 небо, <0 підземелля); який шар видно — MV.layer, лише на цьому пристрої.
// Вигляд — особисті кольори суші й води для кожного шару поверх кольорів майстра (data.layerColors з редактора)
// і чи показувати маршрут з інших шарів напівпрозорим. Зберігається лише в цьому браузері: look = {c: {шар: {land, landA, water, waterA}}, ghost}.

const lookGet = () => lsJSON('look', {}) || {};
function lookSet(o){ lsSet('look', JSON.stringify(o)); MV.mapRef = undefined; mvSetMap(V() && V().map); mvDraw(); }
const lookKey = () => { const c = lookGet().c; return c && Object.keys(c).length ? strHash(JSON.stringify(c)) : ''; };
// кольори для рендера: майстрові, а де гравець вибрав своє — його
function lookColors(base){ const c = lookGet().c || {}, out = Object.assign({}, base || {}); for (const n in c) out[n] = c[n]; return out; }

// ---------- перемикач шарів ----------
function renderLayerBar(){ const el = $('#layerBox'); if (!el) return; const v = V(), nums = MV.hasMap && v ? mapLayerNums(v.map) : [0];
  el.hidden = nums.length < 2; if (el.hidden) return; const cur = MV.layer, i = nums.indexOf(cur);
  el.classList.toggle('sky', cur > 0); el.classList.toggle('under', cur < 0);
  el.innerHTML = `<button class="btn solid" data-lay="${nums[i - 1] ?? ''}" title="Шар вище (PageUp)" aria-label="Шар вище" ${i <= 0 ? 'disabled' : ''}>▲</button>`
    + `<button class="btn solid laycur" data-laylist title="Шари мапи" aria-expanded="${!!T.layOpen}">${esc(layerName(cur))}</button>`
    + `<button class="btn solid" data-lay="${nums[i + 1] ?? ''}" title="Шар нижче (PageDown)" aria-label="Шар нижче" ${i >= nums.length - 1 ? 'disabled' : ''}>▼</button>`
    + (T.layOpen ? `<div class="laylist">${nums.map(n => `<button class="btn ${n === cur ? 'on' : ''}" data-lay="${n}" aria-pressed="${n === cur}">${esc(layerName(n))}</button>`).join('')}</div>` : ''); }
function layerStep(dir){ const nums = MV.hasMap ? mapLayerNums(V().map) : [0], i = nums.indexOf(MV.layer), n = nums[i - dir];
  if (n == null || i < 0) return; mvSetLayer(n); toast(layerName(n)); }

// ---------- вигляд мапи ----------
function lookHtml(){ const lk = lookGet(), n = MV.layer, own = (lk.c || {})[n], mine = !!own, base = ((V() && V().map && V().map.layerColors) || {})[n] || {}, cur = own || base;
  const hasL = MV.hasMap && mapLayerNums(V().map).length > 1;
  const part = (key, name, sw) => { const c = (cur[key] || '').toLowerCase(), a = cur[key + 'A'] ?? .4;
    return `<div class="lk-row"><b>${name}</b><div class="lk-sw">${sw.map(([nm, col]) => `<button type="button" class="lk-c" data-lkc="${key}" data-c="${col}" title="${esc(nm)}" aria-label="${esc(nm)}" aria-pressed="${c === col}" style="background:${col}"></button>`).join('')}`
      + `<input type="color" data-lkin="${key}" value="${cur[key] || (key === 'land' ? '#8fae5a' : '#5f8fb4')}" title="Свій колір" aria-label="${esc(name)}: свій колір">`
      + `<button type="button" class="btn solid small" data-lkc="${key}" data-c="" aria-pressed="${!c}">Без кольору</button></div>`
      + (c ? `<label class="lk-a"><span>Насиченість</span><input type="range" min="0.05" max="1" step="0.01" value="${a}" data-lka="${key}"></label>` : '') + `</div>`; };
  return `<div class="lk-head"><b>Вигляд мапи</b><small>лише для тебе</small><button type="button" class="x" data-lkclose aria-label="Закрити">×</button></div>`
    + (hasL ? `<p class="hint">Для шару «${esc(layerName(n))}».</p>` : '')
    + part('land', n < 0 ? 'Печери' : 'Суша', LAND_SWATCHES) + part('water', n === 0 ? 'Вода' : 'Озера', WATER_SWATCHES)
    + `<div class="lk-foot"><button type="button" class="btn solid small" data-lkreset ${mine ? '' : 'disabled'} title="Кольори, які вибрав майстер">Як у майстра</button></div>`
    + (hasL ? `<label class="check"><input type="checkbox" data-lkghost ${lk.ghost !== false ? 'checked' : ''}> Маршрут з інших шарів — напівпрозорим</label>` : ''); }
function renderLook(){ const p = $('#lookPanel'); if (p && !p.hidden) p.innerHTML = lookHtml(); }
// змінити свої кольори поточного шару (перший дотик копіює майстрові, щоб не загубити другий колір)
function lookEdit(fn){ const lk = lookGet(), n = MV.layer; lk.c = lk.c || {};
  const base = ((V() && V().map && V().map.layerColors) || {})[n] || {}; const c = lk.c[n] || (lk.c[n] = Object.assign({}, base));
  fn(c); for (const k of ['land', 'water']) if (!c[k]){ delete c[k]; delete c[k + 'A']; } lookSet(lk); }

function bindLook(){
  const box = $('#layerBox'), btn = $('#lookBtn'), pan = $('#lookPanel');
  box.addEventListener('click', e => { const b = e.target.closest('button'); if (!b || b.disabled) return;
    if (b.hasAttribute('data-laylist')){ T.layOpen = !T.layOpen; renderLayerBar(); return; }
    if (b.dataset.lay !== ''){ T.layOpen = false; mvSetLayer(+b.dataset.lay); renderLook(); } });
  btn.addEventListener('click', () => { pan.hidden = !pan.hidden; btn.setAttribute('aria-expanded', String(!pan.hidden)); renderLook(); });
  pan.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return;
    if (b.hasAttribute('data-lkclose')){ pan.hidden = true; btn.setAttribute('aria-expanded', 'false'); return; }
    if (b.hasAttribute('data-lkreset')){ const lk = lookGet(); if (lk.c) delete lk.c[MV.layer]; lookSet(lk); renderLook(); return; }
    const k = b.dataset.lkc; if (k){ lookEdit(c => { if (b.dataset.c){ c[k] = b.dataset.c; if (c[k + 'A'] == null) c[k + 'A'] = .4; } else delete c[k]; }); renderLook(); } });
  let t = 0;   // повзунок і палітра — перемальовуємо мапу не частіше, ніж раз на 150 мс
  pan.addEventListener('input', e => { const x = e.target, k = x.dataset.lkin || x.dataset.lka; if (!k) return; clearTimeout(t);
    t = setTimeout(() => lookEdit(c => { if (x.dataset.lkin){ c[k] = x.value; if (c[k + 'A'] == null) c[k + 'A'] = .4; } else c[k + 'A'] = +x.value; }), 150); });
  pan.addEventListener('change', e => { if (e.target.dataset.lkin) setTimeout(renderLook, 200);
    if (e.target.hasAttribute('data-lkghost')){ const lk = lookGet(); lk.ghost = e.target.checked; lookSet(lk); } });
  document.addEventListener('pointerdown', e => { if (!pan.hidden && !e.target.closest('#lookPanel, #lookBtn')){ pan.hidden = true; btn.setAttribute('aria-expanded', 'false'); }
    if (T.layOpen && !e.target.closest('#layerBox')){ T.layOpen = false; renderLayerBar(); } });
  // PageUp / PageDown — шари. Перехоплюємо раніше, ніж обробник редактора з layers.js (він для інтерфейсу редактора).
  window.addEventListener('keydown', e => { if (e.key !== 'PageUp' && e.key !== 'PageDown') return; e.stopImmediatePropagation();
    if (e.target.closest && e.target.closest('input, textarea, select, [contenteditable]')) return;
    if (openDialogs.length || !$('#viewer').hidden || !T.room || !MV.hasMap) return;
    e.preventDefault(); layerStep(e.key === 'PageUp' ? 1 : -1); }, true);
}
