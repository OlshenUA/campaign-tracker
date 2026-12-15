"use strict";
// Сховище: однаковий інтерфейс для Firebase Realtime Database і локального режиму (IndexedDB у цьому браузері).
//   init() · uid · get(path) · set(path, v) · update({path: v}) · remove(path) · on(path, cb, onErr) → unsubscribe
// Структура бази (правила — database.rules.json):
//   roomKeys/<CODE>            — хеш пароля майстра; ніхто не читає, створюється один раз
//   rooms/<CODE>/meta          — {name, created, v}: відкрито всім, хто знає код
//   rooms/<CODE>/dms/<uid>     — пристрої майстра (запис = хеш пароля); ніхто не читає
//   rooms/<CODE>/pub/<розділ>  — публічна версія кампанії (рядок JSON на розділ); пише лише майстер
//   rooms/<CODE>/dm/<розділ>   — повна версія майстра; лише майстер
//   rooms/<CODE>/pubfiles|dmfiles/<id> — зображення (data URL)
//   rooms/<CODE>/notes/<id>    — спільні нотатки: {uid, author, text, loc, day, created, updated}
//   rooms/<CODE>/tasks/<id>, hooks/<id> — завдання й зачіпки гравців: пише майстер або будь-хто з members/
//   rooms/<CODE>/board/i|l|s/<id> — дошка розслідувань (js/board.js): картки, нитки, малюнки; пишуть усі з members/
//   rooms/<CODE>/mine/<uid>/<id> — особисті нотатки гравця
//   rooms/<CODE>/members/<uid> — {name, seen}
//   rooms/<CODE>/ai/<ключ>     — стан кампанії для ШІ (Markdown, js/brief.js): читає той, хто знає ключ; пише майстер

let store = null;

// ---------- локальний режим ----------
let idbHandle = null;
function idbOpen(){ if (idbHandle) return Promise.resolve(idbHandle); return new Promise((res, rej) => { const r = indexedDB.open('suzerain-tracker', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(idbHandle = r.result); r.onerror = () => rej(r.error); }); }
async function idbGet(k){ const db = await idbOpen(); return new Promise((res, rej) => { const q = db.transaction('kv').objectStore('kv').get(k); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }); }
async function idbSet(k, v){ const db = await idbOpen(); return new Promise((res, rej) => { const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k); t.oncomplete = () => res(); t.onerror = () => rej(t.error); }); }

const splitPath = p => String(p).split('/').filter(Boolean);
function treeGet(t, parts){ let n = t; for (const k of parts){ if (n == null || typeof n !== 'object') return null; n = n[k]; } return n === undefined ? null : n; }
function treeSet(t, parts, v){
  if (v == null){ const stack = []; let n = t; for (const k of parts.slice(0, -1)){ if (!n[k] || typeof n[k] !== 'object') return; stack.push([n, k]); n = n[k]; }
    delete n[parts[parts.length - 1]]; for (let i = stack.length - 1; i >= 0; i--){ const [p, k] = stack[i]; if (Object.keys(p[k]).length) break; delete p[k]; } return; }
  let n = t; for (const k of parts.slice(0, -1)){ if (!n[k] || typeof n[k] !== 'object') n[k] = {}; n = n[k]; } n[parts[parts.length - 1]] = clone(v); }
const related = (a, b) => { const n = Math.min(a.length, b.length); for (let i = 0; i < n; i++) if (a[i] !== b[i]) return false; return true; };
function permErr(){ const e = new Error('PERMISSION_DENIED'); e.code = 'PERMISSION_DENIED'; return e; }

class LocalStore {
  constructor(){ this.kind = 'local'; this.tree = {}; this.subs = []; this.saveT = null; }
  async init(){
    try { this.tree = (await idbGet('db')) || {}; } catch (e){ console.warn(e); this.tree = {}; }
    this.uid = lsGet('local-uid'); if (!this.uid){ this.uid = newId('u'); lsSet('local-uid', this.uid); }
    try { this.bc = new BroadcastChannel('suzerain-tracker'); this.bc.onmessage = e => this._apply(e.data.changes, false); } catch (e){}
  }
  // правила як у database.rules.json — щоб локальний режим поводився так само
  _isDM(room){ return treeGet(this.tree, ['rooms', room, 'dms', this.uid]) != null; }
  _canRead(p){ if (p[0] === 'roomKeys') return false; if (p[0] !== 'rooms' || p.length < 2) return p.length > 0 && p[0] === 'rooms' ? false : true;
    const sec = p[2]; if (!sec) return false; if (sec === 'dm' || sec === 'dmfiles') return this._isDM(p[1]); if (sec === 'dms') return false; if (sec === 'mine') return p[3] === this.uid; return true; }
  _canWrite(p, v){ if (p[0] === 'roomKeys') return p.length === 2 && treeGet(this.tree, p) == null;
    if (p[0] !== 'rooms' || p.length < 3) return false; const room = p[1], sec = p[2];
    if (sec === 'dms') return p[3] === this.uid && p.length === 4 && v === treeGet(this.tree, ['roomKeys', room]);
    if (['meta', 'pub', 'dm', 'pubfiles', 'dmfiles', 'ai'].includes(sec)) return this._isDM(room);
    if (sec === 'tasks' || sec === 'hooks' || (sec === 'board' && p.length > 4)) return this._isDM(room) || treeGet(this.tree, ['rooms', room, 'members', this.uid]) != null;
    if (sec === 'mine' || sec === 'members') return p[3] === this.uid;
    if (sec === 'notes'){ if (this._isDM(room)) return true; const old = treeGet(this.tree, p.slice(0, 4)); if (p.length > 4) return !!old && old.uid === this.uid;
      return (!old || old.uid === this.uid) && (v == null || v.uid === this.uid); }
    return false; }
  async get(path){ const p = splitPath(path); if (!this._canRead(p)) throw permErr(); return clone(treeGet(this.tree, p)); }
  async set(path, v){ return this.update({[path]: v}); }
  async remove(path){ return this.update({[path]: null}); }
  async update(map){ const ch = []; for (const k in map){ const p = splitPath(k); if (!this._canWrite(p, map[k])) throw permErr(); ch.push([p, map[k] === undefined ? null : map[k]]); }
    this._apply(ch, true); }
  _apply(changes, local){
    for (const [p, v] of changes) treeSet(this.tree, p, v);
    if (local){ try { this.bc && this.bc.postMessage({changes}); } catch (e){ console.warn(e); } clearTimeout(this.saveT); this.saveT = setTimeout(() => idbSet('db', this.tree).catch(e => { console.error(e); toast('Не вдалося зберегти в браузері: ' + e.message); }), 250); }
    const hit = this.subs.filter(s => changes.some(([p]) => related(p, s.parts)));
    setTimeout(() => { for (const s of hit) if (!s.off) s.cb(clone(treeGet(this.tree, s.parts))); }, 0);
  }
  on(path, cb, onErr){ const parts = splitPath(path); if (!this._canRead(parts)){ setTimeout(() => onErr && onErr(permErr()), 0); return () => {}; }
    const s = {parts, cb, off: false}; this.subs.push(s); setTimeout(() => { if (!s.off) cb(clone(treeGet(this.tree, parts))); }, 0);
    return () => { s.off = true; this.subs = this.subs.filter(x => x !== s); }; }
  flushNow(){ clearTimeout(this.saveT); return idbSet('db', this.tree); }
}

// ---------- Firebase ----------
class FirebaseStore {
  constructor(cfg){ this.kind = 'firebase'; this.cfg = cfg; }
  async init(){
    const base = `https://www.gstatic.com/firebasejs/${TRACKER_CONFIG.firebaseSdk}/`;
    for (const f of ['firebase-app-compat.js', 'firebase-auth-compat.js', 'firebase-database-compat.js']) await loadScript(base + f);
    if (!firebase.apps.length) firebase.initializeApp(this.cfg);
    const auth = firebase.auth();
    if (!auth.currentUser){ await new Promise(res => { const un = auth.onAuthStateChanged(() => { un(); res(); }); }); }
    if (!auth.currentUser) await auth.signInAnonymously();   // гравцям не треба входити: анонімний обліковий запис у браузері
    this.uid = auth.currentUser.uid; this.db = firebase.database();
    this.db.ref('.info/connected').on('value', s => { this.online = !!s.val(); window.dispatchEvent(new Event('storeconn')); });
  }
  async get(path){ const s = await this.db.ref(path).get(); return s.exists() ? s.val() : null; }
  set(path, v){ return this.db.ref(path).set(v ?? null); }
  update(map){ return this.db.ref().update(map); }
  remove(path){ return this.db.ref(path).remove(); }
  on(path, cb, onErr){ const r = this.db.ref(path); const h = s => cb(s.val()); r.on('value', h, e => { console.warn(path, e); onErr && onErr(e); }); return () => r.off('value', h); }
  flushNow(){ return Promise.resolve(); }
}

async function initStore(){
  store = TRACKER_CONFIG.firebase ? new FirebaseStore(TRACKER_CONFIG.firebase) : new LocalStore();
  await store.init(); return store;
}

// ---------- кімнати ----------
const CODE_ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function genCode(n){ let s = ''; const a = new Uint32Array(n || 6); crypto.getRandomValues(a); for (const x of a) s += CODE_ABC[x % CODE_ABC.length]; return s; }
// Код набирають і з українською розкладкою: «ЛЩВ» → «KOD» за положенням клавіш.
const UA_KEYS = {'й':'Q','ц':'W','у':'E','к':'R','е':'T','н':'Y','г':'U','ш':'I','щ':'O','з':'P','ф':'A','і':'S','ы':'S','в':'D','а':'F','п':'G','р':'H','о':'J','л':'K','д':'L','я':'Z','ч':'X','с':'C','м':'V','и':'B','т':'N','ь':'M'};
function normCode(s){ return String(s || '').trim().replace(/[А-Яа-яІіЇїЄєҐґ]/g, c => UA_KEYS[c.toLowerCase()] || '').toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 24); }
const roomPath = (code, sub) => `rooms/${code}` + (sub ? '/' + sub : '');
const dmHash = (code, pass) => sha256hex(`suzerain-tracker|${code}|${pass}`);
const isPerm = e => e && (e.code === 'PERMISSION_DENIED' || /permission/i.test(e.message || ''));

async function roomMeta(code){ try { return await store.get(roomPath(code, 'meta')); } catch (e){ if (isPerm(e)) return null; throw e; } }
async function claimDM(code, pass){ try { await store.set(roomPath(code, 'dms/' + store.uid), await dmHash(code, pass)); return true; } catch (e){ if (isPerm(e)) return false; throw e; } }
async function amIDM(code){ try { await store.get(roomPath(code, 'dm/name')); return true; } catch (e){ if (isPerm(e)) return false; throw e; } }
async function createRoom(code, pass, C){
  const h = await dmHash(code, pass);
  try { await store.set('roomKeys/' + code, h); } catch (e){ if (isPerm(e)) throw new Error('Кімната з таким кодом уже існує — вибери інший код'); throw e; }
  await store.set(roomPath(code, 'dms/' + store.uid), h);
  const up = {}; up[roomPath(code, 'meta')] = {name: C.name, created: Date.now(), v: CAMPAIGN_V};
  const P = derivePublic(C); for (const k in C) up[roomPath(code, 'dm/' + k)] = JSON.stringify(C[k]); for (const k in P) up[roomPath(code, 'pub/' + k)] = JSON.stringify(P[k]);
  await store.update(up);
}
