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
// Абзаци через порожній рядок, # заголовок, > цитата, - список, **жирний**, *курсив*, посилання http(s), ![підпис](файл) — зображення.
function mdInline(s){
  const imgs = [];   // ![підпис](assets/файл.jpg) — зображення в тексті
  s = String(s).replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (m, alt, src) => { imgs.push(`<img class="mdimg" src="${esc(typeof srcUrl === 'function' ? srcUrl(src.trim()) : src.trim())}" alt="${esc(alt)}" title="${esc(alt)}" loading="lazy">`); return '\u0000' + (imgs.length - 1) + '\u0000'; });
  s = esc(s);
  s = s.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/(^|[^*\w])\*(?!\s)(.+?)\*(?![*\w])/g, '$1<i>$2</i>');
  s = s.replace(/(https?:\/\/[^\s<]+[^\s<.,;:!?)\]'"])/g, '<a href="$1" target="_blank" rel="noopener">$1</a>');
  return s.replace(/\u0000(\d+)\u0000/g, (m, i) => imgs[+i]);
}
function md(text){
  const blocks = String(text || '').replace(/\r/g, '').replace(/^(#{1,3}\s.*)$/gm, '\n$1\n').split(/\n\s*\n/); let out = '';   // заголовок — завжди окремий блок
  for (const b of blocks){ const lines = b.split('\n').filter(l => l.trim() !== ''); if (!lines.length) continue;
    if (lines.length === 1 && /^#{1,3}\s/.test(lines[0])){ out += `<h3>${mdInline(lines[0].replace(/^#+\s*/, ''))}</h3>`; continue; }
    if (lines.every(l => /^>\s?/.test(l))){ out += `<blockquote>${lines.map(l => mdInline(l.replace(/^>\s?/, ''))).join('<br>')}</blockquote>`; continue; }
    if (lines.every(l => /^[-•]\s/.test(l))){ out += `<ul>${lines.map(l => `<li>${mdInline(l.replace(/^[-•]\s/, ''))}</li>`).join('')}</ul>`; continue; }
    out += `<p>${lines.map(mdInline).join('<br>')}</p>`; }
  return out;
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
