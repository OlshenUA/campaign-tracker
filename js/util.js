"use strict";
// Дрібні помічники: DOM, id, локальне сховище, діалоги, тости, розмітка тексту, зображення, хеш.
// Увага: рендерер редактора вже займає глобальні імена (data, uid, layer, inside, drawRoutes…) — не перевизначати.

const TR_PREFIX = 'suzerain-tracker-v1:';
const $ = (s, r) => (r || document).querySelector(s);
const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
function esc(s){ return String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'})[c]); }
function clone(v){ return v == null ? v : JSON.parse(JSON.stringify(v)); }
function newId(p){ return p + Date.now().toString(36).slice(-6) + Math.random().toString(36).slice(2, 6); }
const collator = new Intl.Collator('uk', {sensitivity: 'base', numeric: true});

function lsGet(k){ try { return localStorage.getItem(TR_PREFIX + k); } catch (e){ return null; } }
function lsSet(k, v){ try { if (v == null) localStorage.removeItem(TR_PREFIX + k); else localStorage.setItem(TR_PREFIX + k, v); } catch (e){} }
function lsJSON(k, def){ try { const v = JSON.parse(lsGet(k)); return v ?? def; } catch (e){ return def; } }

let toastTimer = null;
function toast(msg, ms){ const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), ms || 2800); }

async function sha256hex(s){ const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)); return Array.from(new Uint8Array(b), x => x.toString(16).padStart(2, '0')).join(''); }

function loadScript(src){ return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('Не вдалося завантажити ' + src)); document.head.appendChild(s); }); }

async function copyText(s){ try { await navigator.clipboard.writeText(s); return true; } catch (e){
  const t = document.createElement('textarea'); t.value = s; document.body.appendChild(t); t.select(); let ok = false; try { ok = document.execCommand('copy'); } catch (e2){} t.remove(); return ok; } }
function downloadBlob(name, blob){ const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000); }
function pickFile(accept){ return new Promise(res => { const i = document.createElement('input'); i.type = 'file'; i.accept = accept || ''; i.onchange = () => res(i.files[0] || null); i.click(); }); }
function fileSafe(name){ return String(name).replace(/[\\/:*?"<>|]+/g, '').trim() || 'kampaniya'; }

// Зображення роздаток: стискаємо до JPEG, щоб влізти в базу (довша сторона ≤ maxSide).
async function compressImage(file, maxSide, q){
  maxSide = maxSide || 1800; q = q || .85;
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('Це не схоже на зображення')); i.src = url; });
    const k = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
    const g = c.getContext('2d'); g.fillStyle = '#efe2bd'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', q);
  } finally { URL.revokeObjectURL(url); }
}

// ================= простий текст із розміткою =================
// Підмножина Markdown (і для полів, і для .md з assets/): абзаци (рядки всередині — через <br>), # / ## заголовок (h3, у змісті), ### і глибше (h4),
// > цитата, - * • список, 1. нумерований, | таблиця |, --- риска; **жирний** / __жирний__, *курсив* / _курсив_, ~~закреслений~~, `код`,
// [текст](посилання), посилання http(s), ![підпис](файл) — зображення.
function mdInline(s){
  const keep = [], put = h => '\u0000' + (keep.push(h) - 1) + '\u0000';
  s = String(s).replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (m, alt, src) => put(`<img class="mdimg" src="${esc(typeof srcUrl === 'function' ? srcUrl(src.trim()) : src.trim())}" alt="${esc(alt)}" title="${esc(alt)}" loading="lazy">`))
    .replace(/`([^`]+)`/g, (m, c) => put(`<code>${esc(c)}</code>`));
  s = esc(s).replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+|assets\/[^)]+)\)/g, (m, t, u) => put(`<a href="${u.startsWith('assets/') && typeof srcUrl === 'function' ? esc(srcUrl(u)) : u}" target="_blank" rel="noopener">${t}</a>`));
  s = s.replace(/(https?:\/\/[^\s<]+[^\s<.,;:!?)\]'"])/g, (m, u) => put(`<a href="${u}" target="_blank" rel="noopener">${u}</a>`));
  s = s.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/(^|[^\p{L}\p{N}_])__(?!\s)(.+?)__(?![\p{L}\p{N}_])/gu, '$1<b>$2</b>')
    .replace(/(^|[^*\p{L}\p{N}])\*(?!\s)(.+?)\*(?![*\p{L}\p{N}])/gu, '$1<i>$2</i>').replace(/(^|[^\p{L}\p{N}_])_(?!\s)(.+?)_(?![\p{L}\p{N}_])/gu, '$1<i>$2</i>')
    .replace(/~~(.+?)~~/g, '<s>$1</s>');
  return s.replace(/\u0000(\d+)\u0000/g, (m, i) => keep[+i]);
}
function mdTable(rows){
  const cells = r => r.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(c => c.trim());
  const sepRe = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/, hasHead = rows.length > 1 && sepRe.test(rows[1]);
  const al = hasHead ? cells(rows[1]).map(c => c.startsWith(':') && c.endsWith(':') ? 'center' : c.endsWith(':') ? 'right' : '') : [];
  const td = (tag, c, i) => `<${tag}${al[i] ? ` style="text-align:${al[i]}"` : ''}>${mdInline(c)}</${tag}>`;
  const body = (hasHead ? rows.slice(2) : rows).filter(r => !sepRe.test(r));
  return `<div class="mdtable"><table>${hasHead ? `<thead><tr>${cells(rows[0]).map((c, i) => td('th', c, i)).join('')}</tr></thead>` : ''}<tbody>${body.map(r => `<tr>${cells(r).map((c, i) => td('td', c, i)).join('')}</tr>`).join('')}</tbody></table></div>`; }
function md(text){
  const lines = String(text || '').replace(/\r/g, '').split('\n'); let out = '', para = [];
  const flush = () => { if (para.length) out += `<p>${para.map(mdInline).join('<br>')}</p>`; para = []; };
  const UL = /^\s*[-*•]\s+/, OL = /^\s*(\d+)[.)]\s+/;
  for (let i = 0; i < lines.length; i++){ const l = lines[i];
    const take = re => { const a = []; while (i < lines.length && re.test(lines[i])) a.push(lines[i++]); i--; return a; };
    if (!l.trim()){ flush(); continue; }
    let m = l.match(/^\s*(#{1,6})\s+(.*?)\s*#*\s*$/);
    if (m){ flush(); out += m[1].length <= 2 ? `<h3>${mdInline(m[2])}</h3>` : `<h4>${mdInline(m[2])}</h4>`; continue; }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(l)){ flush(); out += '<hr>'; continue; }
    if (/^\s*\|/.test(l)){ flush(); out += mdTable(take(/^\s*\|/)); continue; }
    if (/^\s*>/.test(l)){ flush(); out += `<blockquote>${md(take(/^\s*>/).map(x => x.replace(/^\s*>\s?/, '')).join('\n'))}</blockquote>`; continue; }
    if (UL.test(l)){ flush(); out += `<ul>${take(UL).map(x => `<li>${mdInline(x.replace(UL, ''))}</li>`).join('')}</ul>`; continue; }
    if ((m = l.match(OL))){ flush(); out += `<ol${+m[1] !== 1 ? ` start="${+m[1]}"` : ''}>${take(OL).map(x => `<li>${mdInline(x.replace(OL, ''))}</li>`).join('')}</ol>`; continue; }
    para.push(l.trim()); }
  flush(); return out;
}

// ================= діалоги =================
// buttons: [{label, primary?, danger?, left?, onClick(dlg) → false, щоб не закривати}]
const openDialogs = [];
function openDialog(o){
  const wrap = document.createElement('div'); wrap.className = 'modal';
  wrap.innerHTML = `<div class="card ${o.wide ? 'wide' : ''}" role="dialog" aria-modal="true"><div class="cardhead"><h3></h3><button class="x" data-close aria-label="Закрити">×</button></div><div class="cardbody">${o.body || ''}</div><div class="cardfoot"></div></div>`;
  wrap.querySelector('.cardhead h3').textContent = o.title || '';
  const foot = wrap.querySelector('.cardfoot'); const dlg = {el: wrap, body: wrap.querySelector('.cardbody'), closed: false,
    close(){ if (dlg.closed) return; dlg.closed = true; wrap.remove(); const i = openDialogs.indexOf(dlg); if (i >= 0) openDialogs.splice(i, 1); if (o.onClose) o.onClose(); }};
  const btns = (o.buttons || [{label: 'Закрити'}]).filter(Boolean);
  let spacerAdded = false;
  for (const b of btns){
    if (!b.left && !spacerAdded){ const s = document.createElement('div'); s.className = 'spacer'; foot.appendChild(s); spacerAdded = true; }
    const el = document.createElement('button'); el.className = 'btn ' + (b.primary ? 'primary' : 'solid') + (b.danger ? ' danger' : ''); el.textContent = b.label;
    el.addEventListener('click', async () => { if (el.disabled) return; let r; el.disabled = true; try { r = b.onClick ? await b.onClick(dlg) : undefined; } catch (e){ console.error(e); toast('Помилка: ' + (e.message || e)); r = false; } finally { el.disabled = false; } if (r !== false) dlg.close(); });
    foot.appendChild(el); }
  wrap.querySelector('[data-close]').addEventListener('click', () => dlg.close());
  document.body.appendChild(wrap); openDialogs.push(dlg);
  if (o.onMount) o.onMount(dlg);
  const f = wrap.querySelector('[autofocus]') || wrap.querySelector('.cardbody input:not([type=checkbox]):not([type=radio]), .cardbody textarea'); if (f && !o.noFocus) setTimeout(() => f.focus(), 30);
  return dlg;
}
function confirmDialog(msg, okLabel, danger){ return new Promise(res => { let v = false; openDialog({title: 'Підтвердження', body: `<p>${esc(msg)}</p>`, noFocus: true, onClose: () => res(v),
  buttons: [{label: 'Скасувати'}, {label: okLabel || 'Так', primary: !danger, danger: !!danger, onClick: () => { v = true; }}]}); }); }
function alertDialog(title, html){ openDialog({title, body: html, buttons: [{label: 'Зрозуміло', primary: true}]}); }

const EYE_ON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
const EYE_OFF = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3l18 18"/><path d="M10.6 5.1A10.8 10.8 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4.2M6.6 6.6C3.9 8.4 2 12 2 12s3.5 7 10 7a9.7 9.7 0 0 0 5.4-1.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>';
