/* ======================================================================
 * core.js — ตัวช่วยพื้นฐาน, API, แคชข้อมูล (IndexedDB), เมนู, เข้าสู่ระบบ
 * ระบบบันทึกเกียรติบัตรและผลงานรางวัล โรงเรียนเสาไห้ "วิมลวิทยานุกูล"
 *
 * ข้อมูลทั้งหมดอยู่ใน D (โหลดจาก /api/pull เฉพาะส่วนที่เปลี่ยน แล้วเก็บไว้ใน IndexedDB)
 * ค้นหา / แดชบอร์ด / รายงาน คำนวณจาก D ในเบราว์เซอร์ → แทบไม่อ่านฐานข้อมูลซ้ำ
 * ==================================================================== */
'use strict';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nf = n => Number(n || 0).toLocaleString('th-TH');
const pct = (a, b) => (b ? Math.round(a / b * 1000) / 10 : 0);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const uniq = a => [...new Set(a)];
const TH_M = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const TH_MF = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
const fmtDate = (iso, full) => { if (!iso) return '-'; const [y, m, d] = iso.slice(0, 10).split('-').map(Number); return `${d} ${(full ? TH_MF : TH_M)[m - 1]} ${y + 543}`; };
const fmtDT = iso => { if (!iso) return '-'; const d = new Date(iso); return `${fmtDate(d.toISOString().slice(0, 10))} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')} น.`; };
const todayISO = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
const fmtSize = b => b > 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB';
const ago = iso => { const s = (Date.now() - new Date(iso)) / 1000; if (s < 60) return 'เมื่อสักครู่'; if (s < 3600) return Math.floor(s / 60) + ' นาทีที่แล้ว'; if (s < 86400) return Math.floor(s / 3600) + ' ชั่วโมงที่แล้ว'; if (s < 86400 * 30) return Math.floor(s / 86400) + ' วันที่แล้ว'; return fmtDate(iso.slice(0, 10)); };
/** วันที่ → ภาคเรียน/ปีการศึกษา (พ.ค.–ต.ค. = ภาค 1, พ.ย.–เม.ย. = ภาค 2 ของปีการศึกษาที่เริ่มเดือน พ.ค.) */
function termOf(iso) {
  const [y, m] = (iso || todayISO()).split('-').map(Number);
  const be = y + 543;
  if (m >= 5 && m <= 10) return { year: be, sem: 1 };
  if (m >= 11) return { year: be, sem: 2 };
  return { year: be - 1, sem: 2 };
}
const termLabel = (sem, year) => `${sem === 3 ? 'ภาคฤดูร้อน' : sem}/${year}`;

/* ---------- API ---------- */
const CFG = window.CERT_CONFIG || {};
const TOKEN_KEY = 'cert_token';
const API = {
  token() { try { return sessionStorage.getItem(TOKEN_KEY) || localStorage.getItem(TOKEN_KEY) || ''; } catch { return ''; } },
  setToken(t, remember) {
    try {
      sessionStorage.removeItem(TOKEN_KEY); localStorage.removeItem(TOKEN_KEY);
      if (!t) { sessionStorage.removeItem('viewas_info'); return; }
      (remember ? localStorage : sessionStorage).setItem(TOKEN_KEY, t);
    } catch { }
  },
  /** ทุกคำขอส่งไป Google Apps Script แบบ POST text/plain (ไม่ต้องขออนุญาต CORS ก่อน)
   *  body = {p: เส้นทาง API, m: วิธี, b: ข้อมูล, t: โทเคน} → ตอบ {ok, data} หรือ {ok:false, status, error} */
  async req(method, path, body) {
    const tk = API.token();
    let r;
    try { r = await fetch(CFG.API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ p: path, m: method, b: body ?? {}, t: tk }), redirect: 'follow', cache: 'no-store' }); }
    catch { throw new Error('เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ — ตรวจสอบอินเทอร์เน็ต'); }
    const j = await r.json().catch(() => ({ ok: false, status: r.status, error: r.ok ? 'เซิร์ฟเวอร์ตอบกลับไม่ถูกต้อง (ตรวจสอบการ Deploy ของ Apps Script)' : `เกิดข้อผิดพลาด (${r.status})` }));
    if (j.ok) return j.data;
    if (j.status === 401 && tk && !path.startsWith('/api/auth/') && !path.startsWith('/api/me/')) { App.expired(); throw new Error(j.error || 'กรุณาเข้าสู่ระบบใหม่'); }
    throw new Error(j.error || 'เกิดข้อผิดพลาด');
  },
  remembered() { try { return !!localStorage.getItem(TOKEN_KEY); } catch { return false; } },
  get: p => API.req('GET', p),
  post: (p, b) => API.req('POST', p, b ?? {}),
  put: (p, b) => API.req('PUT', p, b ?? {}),
  del: p => API.req('DELETE', p),
};
const b64e = u8 => btoa(String.fromCharCode(...u8));
const b64d = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
async function pbkdf2(pw, saltB64, iter) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveBits']);
  return b64e(new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: b64d(saltB64), iterations: iter }, key, 256)));
}
async function loginKey(username, password) { const s = await API.get('/api/auth/salt?u=' + encodeURIComponent(username)); return pbkdf2(password, s.salt, s.iter || 10000); }
async function newPw(password) { const salt = b64e(crypto.getRandomValues(new Uint8Array(16))); return { salt, key: await pbkdf2(password, salt, 10000) }; }

/* ---------- แคชในเครื่อง (IndexedDB) ---------- */
const IDB = {
  _db: null,
  open() {
    if (this._db) return this._db;
    this._db = new Promise((ok, no) => { try { const r = indexedDB.open('cert-cache', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); } catch (e) { no(e); } });
    return this._db;
  },
  async tx(mode, fn) { const db = await this.open(); return new Promise((ok, no) => { const t = db.transaction('kv', mode); const r = fn(t.objectStore('kv')); t.oncomplete = () => ok(r?.result); t.onerror = () => no(t.error); }); },
  get(k) { return this.tx('readonly', s => s.get(k)).catch(() => null); },
  set(k, v) { return this.tx('readwrite', s => s.put(v, k)).catch(() => null); },
  clear() { return this.tx('readwrite', s => s.clear()).catch(() => null); },
};

/* ---------- ข้อมูลกลาง ---------- */
const D = { me: null, cfg: null, cfgVer: -1, users: [], groups: [], classes: [], students: [], stuVer: '', stuAt: '', seq: 0, awards: new Map(), list: [], trash: [], byPerson: new Map(), loaded: false };
const S = { view: 'home', params: {}, dash: {}, pub: null };
const CACHE_KEY = 'data-v1';
// ผู้ชมทั่วไป (ไม่ได้เข้าสู่ระบบ) ใช้แคชแยก — ไม่มีรายชื่อผู้ใช้/นักเรียน
const cacheKey = () => (D.me ? CACHE_KEY : 'data-pub');
let pulling = null, lastPull = 0;
async function loadCache() {
  const c = await IDB.get(cacheKey());
  if (!c || (D.me && c.uid !== D.me.id)) return false;
  Object.assign(D, { cfg: c.cfg, cfgVer: c.cfgVer, users: c.users || [], groups: c.groups || [], classes: c.classes || [], students: c.students || [], stuVer: c.stuVer || '', stuAt: c.stuAt || '', seq: c.seq || 0 });
  D.awards = new Map((c.awards || []).map(a => [a.id, a]));
  derive();
  return true;
}
let saveT;
function saveCache() {
  clearTimeout(saveT);
  const key = cacheKey();
  saveT = setTimeout(() => IDB.set(key, { uid: D.me?.id ?? null, cfg: D.cfg, cfgVer: D.cfgVer, users: D.users, groups: D.groups, classes: D.classes, students: D.students, stuVer: D.stuVer, stuAt: D.stuAt, seq: D.seq, awards: [...D.awards.values()] }), 400);
}
/** ดึงเฉพาะส่วนที่เปลี่ยนจากเซิร์ฟเวอร์ — คืน true ถ้ามีอะไรเปลี่ยน */
function pull() {
  if (pulling) return pulling;
  pulling = (async () => {
    let changed = false, guard = 0;
    for (;;) {
      const r = await API.get(`/api/pull?cfg=${D.cfgVer}&seq=${D.seq}&stu=${encodeURIComponent(D.stuVer)}`);
      D.me = r.me;
      if (r.cfg) { Object.assign(D, { cfg: r.cfg, users: r.users || [], groups: r.groups, classes: r.classes }); changed = true; }
      D.cfgVer = r.cfgVer;
      if (r.students) { D.students = r.students; changed = true; }
      D.stuVer = r.stuVer || ''; D.stuAt = r.stuAt || '';
      if (r.reset) { D.awards.clear(); changed = true; }
      for (const a of r.awards) { if (a.deleted === 2) D.awards.delete(a.id); else D.awards.set(a.id, a); changed = true; }
      D.seq = r.next ?? r.seq;
      if (!r.more || ++guard > 200) { if (!r.more) D.seq = Math.max(D.seq, r.seq); break; }
    }
    lastPull = Date.now();
    D.loaded = true;
    if (changed) { derive(); saveCache(); }
    return changed;
  })().finally(() => { pulling = null; });
  return pulling;
}

/* ---------- ข้อมูลอ้างอิง ---------- */
const cfg = () => D.cfg || S.pub?.brand || {};
const lvl = id => (cfg().levels || []).find(x => x.id === id) || { id, name: id ? '(ระดับที่ถูกลบ)' : '-', w: 1, color: '#94a3b8' };
const cat = id => (cfg().categories || []).find(x => x.id === id) || { id, name: id ? '(ประเภทที่ถูกลบ)' : '-', color: '#94a3b8', icon: 'fa-star' };
const res = id => (cfg().results || []).find(x => x.id === id) || null;
const grp = id => D.groups.find(g => g.id === id);
const sameId = (a, b) => a != null && b != null && String(a) === String(b);
const userById = id => D.users.find(u => sameId(u.id, id));
const TIER = { 1: 'ทอง', 2: 'เงิน', 3: 'ทองแดง', 4: 'ชมเชย', 5: 'เข้าร่วม' };
const TIER_PTS = { 1: 5, 2: 4, 3: 3, 4: 2, 5: 1 };
const TIER_ICON = { 1: 'fa-trophy', 2: 'fa-medal', 3: 'fa-medal', 4: 'fa-award', 5: 'fa-certificate' };
const TARGET = { s: ['นักเรียน', 'fa-user-graduate', '#0284c7'], t: ['ครูและบุคลากร', 'fa-chalkboard-user', '#7c3aed'], o: ['โรงเรียน / หน่วยงาน', 'fa-school', '#d97706'] };
const winners = a => a.people.filter(p => p.role !== 'c');
const coaches = a => a.people.filter(p => p.role === 'c');
const resOf = (a, p) => res(p?.r || a.result);
const tierOf = (a, p) => resOf(a, p)?.tier || 5;
const bestTier = a => Math.min(5, ...winners(a).map(p => tierOf(a, p)), a.result ? tierOf(a) : 5);
const ptsOf = (a, p) => (lvl(a.level).w || 1) * TIER_PTS[tierOf(a, p)];
const classLevel = c => { const m = String(c || '').match(/(\d+)\s*\//); return m ? +m[1] : 0; };
/** ไฟล์อยู่ใน Google Drive (แชร์แบบทุกคนที่มีลิงก์ดูได้) — รูปย่อ/รูปใหญ่ใช้บริการ thumbnail ของ Drive (ใช้ได้ทั้งรูปและ PDF) */
const fileUrl = (id, thumb) => (CFG.FILE_BASE ? CFG.FILE_BASE + encodeURIComponent(id) : `https://drive.google.com/thumbnail?id=${encodeURIComponent(id)}&sz=${thumb ? 'w480' : 'w2000'}`);
const fileDl = id => (CFG.FILE_BASE ? CFG.FILE_BASE + encodeURIComponent(id) : `https://drive.google.com/uc?export=download&id=${encodeURIComponent(id)}`);
const filePreview = id => (CFG.FILE_BASE ? CFG.FILE_BASE + encodeURIComponent(id) : `https://drive.google.com/file/d/${encodeURIComponent(id)}/preview`);
const fileOpen = id => `https://drive.google.com/file/d/${encodeURIComponent(id)}/view`;
const isImg = f => /^image\//.test(f?.t || '');
const coverOf = a => a.cover && a.files.some(f => f.id === a.cover) ? a.cover : (a.files.find(isImg)?.id || '');
const medal = (tier, cls = '') => `<span class="medal t${tier} ${cls}" title="${TIER[tier]}"><i class="fa-solid ${TIER_ICON[tier]}"></i></span>`;
const resBadge = (a, p) => { const r = resOf(a, p); return r ? `<span class="badge tb${r.tier}"><i class="fa-solid ${TIER_ICON[r.tier]}"></i>${esc(r.name)}</span>` : ''; };
const lvlBadge = id => { const l = lvl(id); return `<span class="badge" style="background:${l.color}1a;color:${l.color}"><i class="fa-solid fa-layer-group"></i>${esc(l.name)}</span>`; };
const catBadge = id => { const c = cat(id); return `<span class="badge" style="background:${c.color}1a;color:${c.color}"><i class="fa-solid ${c.icon}"></i>${esc(c.name)}</span>`; };
const AV_COLORS = ['#059669', '#0284c7', '#7c3aed', '#d97706', '#e11d48', '#0d9488', '#4f46e5', '#c026d3', '#65a30d', '#ea580c'];
const avColor = s => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return AV_COLORS[h % AV_COLORS.length]; };
const PREFIX_RE = /^(เด็กชาย|เด็กหญิง|ด\.ช\.|ด\.ญ\.|ดช\.|ดญ\.|นางสาว|น\.ส\.|นาย|นาง|ว่าที่ร้อยตรี|ว่าที่ ร\.ต\.|mr\.?|mrs\.?|miss|ms\.?)\s*/i;
const bareName = n => String(n || '').trim().replace(PREFIX_RE, '');
const initial = n => (bareName(n) || '?').slice(0, 1);
const normName = n => bareName(n).replace(/\s+/g, '').toLowerCase();
const pkey = p => p.k === 'x' || !p.id ? 'x:' + normName(p.n) : p.k + ':' + p.id;
const canEdit = a => !!D.me && !D.me.viewas && (D.me.isManager || sameId(a.created_by, D.me.id) || !!cfg().teacherEditAll);

/** สร้างดัชนี: รายการเรียงตามวันที่, ค้นหา, ผลงานรายบุคคล */
function derive() {
  const all = [...D.awards.values()];
  D.list = all.filter(a => !a.deleted).sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.created_at || '').localeCompare(a.created_at || ''));
  D.trash = all.filter(a => a.deleted === 1).sort((a, b) => (b.deleted_at || '').localeCompare(a.deleted_at || ''));
  D.byPerson = new Map();
  for (const a of D.list) {
    a._hay = [a.title, a.organizer, a.venue, a.note, a.created_name, cat(a.category).name, lvl(a.level).name, ...a.people.map(p => `${p.n} ${bareName(p.n)} ${p.c || ''}`)].join(' ').toLowerCase().replace(/\s+/g, '');
    a._tier = bestTier(a);
    for (const p of a.people) { const k = pkey(p); if (!D.byPerson.has(k)) D.byPerson.set(k, []); D.byPerson.get(k).push({ a, p }); }
  }
  D.stuMap = new Map(D.students.map(s => [s[0], s]));
  D.pending = D.list.filter(a => !a.verified).length;
}
const years = () => uniq([cfg().curYear, ...D.list.map(a => a.year)].filter(Boolean)).sort((a, b) => b - a);
/** ตัวกรองกลาง ใช้ร่วมทุกหน้า */
function filterAwards(list, f = {}) {
  const q = String(f.q || '').toLowerCase().replace(/\s+/g, '');
  return list.filter(a => (!f.year || a.year === +f.year) && (!f.sem || a.sem === +f.sem) && (!f.target || a.target === f.target) && (!f.level || a.level === f.level)
    && (!f.cat || a.category === f.cat) && (!f.tier || a._tier === +f.tier) && (!f.group || a.group_id === +f.group)
    && (!f.cls || a.people.some(p => classLevel(p.c) === +f.cls)) && (f.ver == null || f.ver === '' || String(a.verified ? 1 : 0) === String(f.ver))
    && (!f.files || (f.files === '1' ? a.files.length : !a.files.length)) && (!f.mine || isMine(a)) && (!q || a._hay.includes(q)));
}
const isMine = a => sameId(a.created_by, D.me?.id) || a.people.some(p => p.k === 't' && sameId(p.id, D.me?.id));

/* ---------- UI helpers ---------- */
function loading(on, text = 'กำลังดำเนินการ...') { const el = $('#loading'); $('#loading-text').textContent = text; el.classList.toggle('hidden', !on); el.classList.toggle('flex', on); }
const toast = (title, icon = 'success') => Swal.fire({ toast: true, position: 'top-end', timer: 2300, showConfirmButton: false, icon, title });
const alertErr = e => Swal.fire({ icon: 'error', title: 'ไม่สำเร็จ', text: e?.message || String(e), confirmButtonColor: '#e11d48' });
async function confirmBox(title, text = '', { danger = false, ok = 'ยืนยัน', html } = {}) {
  const r = await Swal.fire({ title, text, html, icon: danger ? 'warning' : 'question', showCancelButton: true, confirmButtonText: ok, cancelButtonText: 'ยกเลิก', confirmButtonColor: danger ? '#e11d48' : getComputedStyle(document.body).getPropertyValue('--primary').trim(), reverseButtons: true });
  return r.isConfirmed;
}
async function run(text, fn) { loading(true, text); try { return await fn(); } catch (e) { alertErr(e); return undefined; } finally { loading(false); } }
const empty = (icon, title, sub = '', btn = '') => `<div class="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-200 bg-white/60 px-6 py-14 text-center fade-in">
  <span class="mb-3 flex h-16 w-16 items-center justify-center rounded-2xl bg-primary-light text-2xl text-primary"><i class="fa-solid ${icon}"></i></span><p class="font-bold text-slate-700">${title}</p><p class="mt-1 text-sm text-slate-500">${sub}</p>${btn ? `<div class="mt-4">${btn}</div>` : ''}</div>`;
const pageHead = (icon, title, sub = '', right = '') => `<div class="mb-5 flex flex-wrap items-end justify-between gap-3 fade-in">
  <div class="flex min-w-0 items-center gap-3"><span class="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-lg text-white shadow-lg" style="background:linear-gradient(135deg,var(--primary),#f59e0b)"><i class="fa-solid ${icon}"></i></span>
  <div class="min-w-0"><h2 class="truncate text-xl font-extrabold text-slate-900 sm:text-2xl">${title}</h2>${sub ? `<p class="text-sm text-slate-500">${sub}</p>` : ''}</div></div><div class="flex flex-wrap gap-2">${right}</div></div>`;
const sel = (name, opts, cur, extra = '') => `<select name="${name}" class="inp inp-sm w-auto" ${extra}>${opts.map(([v, t]) => `<option value="${esc(v)}" ${String(v) === String(cur ?? '') ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>`;

function openModal({ title, body, size = 'max-w-lg', submit = 'บันทึก', submitIcon = 'fa-floppy-disk', onSubmit, onOpen, footer, noFooter }) {
  const el = document.createElement('div');
  el.className = 'fixed inset-0 z-[70] flex items-end justify-center sm:items-center sm:p-4';
  el.innerHTML = `<div class="absolute inset-0 bg-slate-900/50 backdrop-blur-sm" data-x></div>
    <form class="modal-panel relative flex max-h-[94vh] w-full ${size} flex-col overflow-hidden rounded-t-[1.6rem] bg-white shadow-2xl sm:rounded-[1.4rem]" novalidate>
      <div class="flex items-center gap-2 border-b border-slate-100 px-5 py-3.5"><h3 class="min-w-0 flex-1 truncate text-base font-extrabold text-slate-800">${title}</h3><button type="button" class="icon-btn" data-x aria-label="ปิด"><i class="fa-solid fa-xmark"></i></button></div>
      <div class="min-h-0 flex-1 overflow-y-auto px-5 py-4" data-body>${body}</div>
      ${noFooter ? '' : `<div class="safe-bottom flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 bg-slate-50/70 px-5 py-3">${footer ?? ''}<button type="button" class="btn btn-ghost" data-x>ปิด</button>${onSubmit ? `<button class="btn btn-primary" type="submit"><i class="fa-solid ${submitIcon}"></i> ${submit}</button>` : ''}</div>`}
    </form>`;
  const close = () => { el.remove(); document.removeEventListener('keydown', onKey); };
  const onKey = e => { if (e.key === 'Escape' && !$('#lightbox')) close(); };
  document.addEventListener('keydown', onKey);
  el.addEventListener('click', e => { if (e.target.closest('[data-x]')) close(); });
  const form = $('form', el);
  form.addEventListener('submit', async e => {
    e.preventDefault();
    if (!onSubmit) return;
    const btn = $('button[type=submit]', form); btn.disabled = true;
    try { if ((await onSubmit(new FormData(form), form, close)) !== false) close(); }
    catch (err) { alertErr(err); }
    finally { btn.disabled = false; }
  });
  $('#modal-root').appendChild(el);
  onOpen?.(form, close);
  setTimeout(() => $('input:not([type=hidden]):not([type=checkbox]):not([type=radio]),textarea', form)?.focus({ preventScroll: true }), 60);
  return { el, form, close };
}

/* ---------- กราฟ (โหลด Chart.js เมื่อจำเป็น) ---------- */
/** แสดงตัวเลขบนกราฟ (แทนปลั๊กอิน datalabels — ไม่ต้องโหลดไฟล์เพิ่ม)
 *  แท่ง: ปลายแท่ง · โดนัท: กลางแต่ละส่วน (ส่วนที่เล็กมากข้าม) + ยอดรวมตรงกลาง · เส้น: เหนือจุด
 *  ปิดรายกราฟได้ด้วย options.plugins.valueLabels = false */
const valueLabels = {
  id: 'valueLabels',
  afterDatasetsDraw(ch, args, opts) {
    if (opts === false || opts?.display === false) return;
    const { ctx } = ch, type = ch.config.type, horiz = ch.options.indexAxis === 'y';
    ctx.save();
    ctx.font = '700 11.5px Sarabun';
    ch.data.datasets.forEach((ds, di) => {
      const meta = ch.getDatasetMeta(di);
      if (meta.hidden || !ch.isDatasetVisible(di)) return;
      const total = ds.data.reduce((sum, v) => sum + (+v || 0), 0);
      meta.data.forEach((el, i) => {
        const v = +ds.data[i];
        if (!v) return;
        const txt = nf(v);
        if (type === 'doughnut' || type === 'pie') {
          if (v / total < 0.045) return;
          const p = el.tooltipPosition();
          ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(15,23,42,.35)'; ctx.strokeText(txt, p.x, p.y);
          ctx.fillStyle = '#fff'; ctx.fillText(txt, p.x, p.y);
        } else if (horiz) {
          ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#334155'; ctx.fillText(txt, el.x + 6, el.y);
        } else {
          ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
          ctx.fillStyle = type === 'line' ? (ds.borderColor || '#334155') : '#334155';
          ctx.fillText(txt, el.x, el.y - 5);
        }
      });
      if ((type === 'doughnut' || type === 'pie') && di === 0 && meta.data[0]) {
        const { x, y } = meta.data[0];
        ctx.textAlign = 'center'; ctx.fillStyle = '#0f172a'; ctx.textBaseline = 'bottom';
        ctx.font = '800 22px Sarabun'; ctx.fillText(nf(total), x, y + 4);
        ctx.font = '600 11px Sarabun'; ctx.fillStyle = '#64748b'; ctx.textBaseline = 'top'; ctx.fillText('รวม', x, y + 6);
      }
    });
    ctx.restore();
  },
};
let chartP;
const needChart = () => chartP || (chartP = new Promise((ok, no) => { if (window.Chart) return ok(); const s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/chart.js@4.4.1/dist/chart.umd.js'; s.onload = () => { Chart.defaults.font.family = 'Sarabun'; Chart.defaults.color = '#64748b'; Chart.register(valueLabels); ok(); }; s.onerror = () => { chartP = null; no(new Error('โหลดกราฟไม่สำเร็จ')); }; document.head.appendChild(s); }));
const CH = {};
async function chart(id, cfgc) {
  await needChart(); CH[id]?.destroy();
  const el = document.getElementById(id); if (!el) return null;
  // เว้นที่ด้านบน/ขวาให้ตัวเลขบนแท่งไม่ถูกตัด
  const o = cfgc.options = cfgc.options || {};
  if (cfgc.type !== 'doughnut') o.layout = { ...o.layout, padding: { top: 22, right: o.indexAxis === 'y' ? 40 : 8, ...(o.layout?.padding || {}) } };
  CH[id] = new Chart(el, cfgc); return CH[id];
}
const primary = () => getComputedStyle(document.body).getPropertyValue('--primary').trim() || '#059669';

/* ตัวเลขวิ่ง + พลุกระดาษ */
function countUp(root = document) {
  $$('[data-count]', root).forEach(el => {
    const to = +el.dataset.count || 0, t0 = performance.now(), dur = 900 + Math.min(900, to * 4);
    if (matchMedia('(prefers-reduced-motion: reduce)').matches || !to) { el.textContent = nf(to); return; }
    const step = t => { const k = Math.min(1, (t - t0) / dur); el.textContent = nf(Math.round(to * (1 - Math.pow(1 - k, 3)))); if (k < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  });
}
function confetti(n = 70) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const colors = ['#f59e0b', '#fde68a', primary(), '#e11d48', '#0284c7', '#7c3aed', '#fff'];
  for (let i = 0; i < n; i++) {
    const c = document.createElement('i');
    c.className = 'confetti';
    c.style.cssText = `left:${Math.random() * 100}vw;background:${colors[i % colors.length]};animation-delay:${Math.random() * .8}s;animation-duration:${2.2 + Math.random() * 1.6}s;transform:rotate(${Math.random() * 360}deg)`;
    document.body.appendChild(c);
    setTimeout(() => c.remove(), 4800);
  }
}

/* ---------- ดูรูปขนาดใหญ่ (lightbox) ---------- */
function lightbox(items, start = 0) {
  if (!items.length) return;
  let i = start, z = 1;
  const el = document.createElement('div');
  el.id = 'lightbox';
  const paint = () => {
    const it = items[i];
    z = 1;
    const isPdf = it.t === 'application/pdf';
    el.innerHTML = `<div class="flex items-center gap-2 px-3 py-2.5 text-white">
        <div class="min-w-0 flex-1"><p class="truncate text-sm font-bold">${esc(it.title || it.n || '')}</p><p class="truncate text-xs text-white/60">${esc(it.sub || '')} · ${i + 1} / ${items.length}</p></div>
        ${it.award ? `<button class="lb-btn" data-go title="เปิดผลงาน"><i class="fa-solid fa-arrow-up-right-from-square"></i></button>` : ''}
        ${isPdf ? '' : `<button class="lb-btn" data-zoom title="ขยาย"><i class="fa-solid fa-magnifying-glass-plus"></i></button>`}
        ${CFG.FILE_BASE ? '' : `<a class="lb-btn" href="${fileOpen(it.id)}" target="_blank" rel="noopener" title="เปิดใน Google Drive"><i class="fa-brands fa-google-drive"></i></a>`}<a class="lb-btn" href="${fileDl(it.id)}" target="_blank" rel="noopener" title="ดาวน์โหลด"><i class="fa-solid fa-download"></i></a>
        <button class="lb-btn" data-close title="ปิด"><i class="fa-solid fa-xmark"></i></button></div>
      <div class="lb-stage">${isPdf ? `<iframe src="${filePreview(it.id)}" class="h-full w-full max-w-5xl rounded-xl bg-white"></iframe>` : `<img src="${fileUrl(it.id)}" alt="">`}
        ${items.length > 1 ? `<button class="lb-btn lb-nav left-2" data-prev><i class="fa-solid fa-chevron-left"></i></button><button class="lb-btn lb-nav right-2" data-next><i class="fa-solid fa-chevron-right"></i></button>` : ''}</div>
      ${items.length > 1 ? `<div class="flex gap-1.5 overflow-x-auto px-3 py-2">${items.map((x, k) => `<button data-k="${k}" class="h-12 w-16 shrink-0 overflow-hidden rounded-lg border-2 ${k === i ? 'border-amber-400' : 'border-transparent opacity-60'}">${x.t === 'application/pdf' ? '<span class="flex h-full items-center justify-center bg-rose-100 text-rose-600"><i class="fa-solid fa-file-pdf"></i></span>' : `<img src="${fileUrl(x.id, 1)}" class="h-full w-full object-cover" loading="lazy" alt="">`}</button>`).join('')}</div>` : ''}`;
    $(`[data-k="${i}"]`, el)?.scrollIntoView({ inline: 'center', block: 'nearest' });
  };
  const go = d => { i = (i + d + items.length) % items.length; paint(); };
  const close = () => { el.remove(); document.removeEventListener('keydown', key); };
  const key = e => { if (e.key === 'Escape') close(); if (e.key === 'ArrowRight') go(1); if (e.key === 'ArrowLeft') go(-1); };
  el.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) { if (e.target.classList.contains('lb-stage')) close(); return; }
    if (b.matches('[data-close]')) close(); else if (b.matches('[data-next]')) go(1); else if (b.matches('[data-prev]')) go(-1);
    else if (b.dataset.k) { i = +b.dataset.k; paint(); }
    else if (b.matches('[data-go]')) { const a = items[i].award; close(); location.hash = '#/view?id=' + a; }
    else if (b.matches('[data-zoom]')) { z = z >= 3 ? 1 : z + 1; $('.lb-stage img', el).style.transform = `scale(${z})`; }
  });
  let sx = null;
  el.addEventListener('touchstart', e => { sx = e.touches.length === 1 ? e.touches[0].clientX : null; }, { passive: true });
  el.addEventListener('touchend', e => { if (sx == null || z > 1) return; const dx = e.changedTouches[0].clientX - sx; if (Math.abs(dx) > 50) go(dx < 0 ? 1 : -1); sx = null; });
  document.addEventListener('keydown', key);
  document.body.appendChild(el);
  paint();
}

/* ---------- ส่งออก CSV (UTF-8 BOM + กันสูตร Excel) ---------- */
function downloadCSV(name, rows) {
  const cell = v => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const blob = new Blob(['﻿' + rows.map(r => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
/** พิมพ์ (A4) — รอรูปโหลดครบก่อน */
async function printSheets(html) {
  const root = $('#print-root');
  root.innerHTML = html;
  await Promise.all($$('img', root).map(im => im.complete ? 0 : new Promise(r => { im.onload = im.onerror = r; })));
  document.body.classList.add('printing');
  await sleep(80);
  window.print();
  setTimeout(() => { document.body.classList.remove('printing'); root.innerHTML = ''; }, 500);
}
const rpHead = (title, sub = '') => `<div class="rp-head"><img src="assets/school_logo.png" class="rp-logo" alt=""><div><div class="rp-sub" style="font-weight:700">${esc(cfg().schoolName)}</div><div class="rp-title">${title}</div>${sub ? `<div class="rp-sub">${sub}</div>` : ''}</div></div>`;

/* ====================================================================
 * เมนู / โครงหน้า
 * ==================================================================== */
const VIEWS = {};
const MENU = [
  { id: 'home', label: 'แดชบอร์ด', short: 'หน้าแรก', icon: 'fa-gauge-high', pub: true },
  { id: 'awards', label: 'ค้นหาผลงาน', short: 'ผลงาน', icon: 'fa-magnifying-glass', pub: true },
  { id: 'new', label: 'บันทึกผลงาน', short: 'บันทึก', icon: 'fa-circle-plus', write: true },
  { id: 'mine', label: 'ผลงานของฉัน', short: 'ของฉัน', icon: 'fa-user-check' },
  { id: 'people', label: 'แฟ้มสะสมผลงานรายบุคคล', short: 'รายบุคคล', icon: 'fa-id-card-clip' },
  { id: 'gallery', label: 'คลังเกียรติบัตร', short: 'คลังภาพ', icon: 'fa-images' },
  { id: 'hall', label: 'ทำเนียบเกียรติยศ', short: 'เกียรติยศ', icon: 'fa-crown' },
  { id: 'reports', label: 'รายงานสรุป', short: 'รายงาน', icon: 'fa-file-lines' },
  { id: 'verify', label: 'ตรวจสอบผลงาน', short: 'ตรวจสอบ', icon: 'fa-list-check', sec: 'admin', mgr: true, badge: true },
  { id: 'students', label: 'รายชื่อนักเรียน', short: 'นักเรียน', icon: 'fa-user-graduate', sec: 'admin', mgr: true },
  { id: 'users', label: 'ผู้ใช้งาน', short: 'ผู้ใช้', icon: 'fa-users-gear', sec: 'admin', mgr: true },
  { id: 'trash', label: 'ถังขยะ', short: 'ถังขยะ', icon: 'fa-trash-can-arrow-up', sec: 'admin', mgr: true },
  { id: 'storage', label: 'พื้นที่จัดเก็บ / สำรองข้อมูล', short: 'สำรอง', icon: 'fa-database', sec: 'admin', mgr: true },
  { id: 'settings', label: 'ตั้งค่าระบบ', short: 'ตั้งค่า', icon: 'fa-sliders', sec: 'admin', admin: true },
  { id: 'account', label: 'บัญชีของฉัน', short: 'บัญชี', icon: 'fa-user-gear', sec: 'me' },
];
const HIDDEN_VIEWS = ['view', 'edit', 'person'];
const ICON_COLORS = ['#059669', '#0284c7', '#e11d48', '#7c3aed', '#d97706', '#db2777', '#ca8a04', '#0d9488', '#4f46e5', '#0891b2', '#475569', '#be123c', '#65a30d', '#64748b', '#2563eb'];
/** ผู้ชมทั่วไป (ไม่ได้เข้าสู่ระบบ) ใช้ได้เฉพาะเมนู pub + หน้ารายละเอียดผลงาน เมื่อแอดมินเปิด "ดูได้โดยไม่ต้องเข้าสู่ระบบ" (D.loaded) */
const PUBLIC_HIDDEN = ['view'];
const isPublic = () => !D.me && D.loaded;
const allowed = m => (D.me ? (!m.mgr || D.me.isManager) && (!m.admin || D.me.isAdmin) && (!m.write || !D.me.viewas) : !!m.pub && D.loaded);
const myMenu = () => MENU.filter(allowed);

const THEMES = [['emerald', 'เขียวมรกต', '#059669'], ['teal', 'เขียวน้ำทะเล', '#0d9488'], ['blue', 'น้ำเงินคลาสสิก', '#2563eb'], ['violet', 'ม่วงลาเวนเดอร์', '#7c3aed'], ['rose', 'ชมพูกุหลาบ', '#e11d48'], ['amber', 'ทองเหลืองอร่าม', '#d97706']];
function applyTheme() {
  let t = cfg().theme || 'emerald';
  try { t = localStorage.getItem('cert_theme') || t; } catch { }
  document.body.dataset.theme = t;
  $('meta[name=theme-color]').content = (THEMES.find(x => x[0] === t) || THEMES[0])[2];
  $('#theme-menu').innerHTML = `<p class="px-3 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">เลือกธีมสี</p>` + THEMES.map(([k, n, c]) =>
    `<button onclick="App.setTheme('${k}')" class="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-slate-50 ${k === t ? 'font-bold text-slate-900' : 'text-slate-600'}"><span class="dot" style="background:${c};width:.85rem;height:.85rem"></span>${n}${k === t ? '<i class="fa-solid fa-check ml-auto text-xs text-primary"></i>' : ''}</button>`).join('') +
    `<button onclick="App.setTheme('')" class="mt-1 w-full border-t border-slate-100 px-3 pt-2 text-left text-xs text-slate-500 hover:text-slate-800">ใช้ธีมเริ่มต้นของโรงเรียน</button>`;
}
function applyBrand() {
  const c = cfg();
  $$('.side-title').forEach(e => { e.textContent = c.systemTitle || 'ระบบบันทึกเกียรติบัตรและผลงานรางวัล'; });
  $$('.side-school').forEach(e => { e.textContent = c.schoolName || ''; });
  $$('.side-term').forEach(e => { e.textContent = c.curYear ? `ภาคเรียนที่ ${termLabel(c.curSem, c.curYear)}` : ''; });
  document.title = `${c.systemTitle || 'ระบบบันทึกเกียรติบัตร'} | ${c.schoolName || ''}`;
  applyTheme();
}
function renderShell() {
  const u = D.me, pub = isPublic();
  $('#topbar').classList.toggle('hidden', !u && !pub);
  $('#dock').classList.toggle('hidden', !u && !pub);
  $('#top-menu').classList.toggle('hidden', !u);
  $('#top-login').classList.toggle('hidden', !!u);
  $('#top-user').classList.toggle('hidden', !u);
  if (!u) {
    App.sheet(false);
    if (!pub) return;
    // ผู้ชมทั่วไป: เมนูหน้าแรก + ค้นหาผลงาน + ปุ่มเข้าสู่ระบบ
    const cur = S.view;
    $('#top-nav').innerHTML = myMenu().map(m => `<a href="#/${m.id}" class="top-link ${cur === m.id ? 'active' : ''}"><i class="fa-solid ${m.icon} text-[13px]"></i>${m.label}</a>`).join('');
    $('#dock-items').innerHTML = myMenu().map(m => `<a href="#/${m.id}" class="dock-item flex flex-1 items-center justify-center text-slate-500 ${cur === m.id ? 'active' : ''}" aria-label="${m.label}"><span class="dock-ico flex h-[2rem] w-[2.6rem] items-center justify-center rounded-full"><i class="fa-solid ${m.icon} text-[16px]"></i></span></a>`).join('')
      + `<button onclick="App.login()" class="dock-item flex flex-1 items-center justify-center text-primary" aria-label="เข้าสู่ระบบ"><span class="dock-ico flex h-[2rem] items-center justify-center gap-1.5 rounded-full px-3 text-sm font-bold whitespace-nowrap"><i class="fa-solid fa-right-to-bracket"></i>เข้าสู่ระบบ</span></button>`;
    return;
  }
  const items = myMenu();
  const cur = HIDDEN_VIEWS.includes(S.view) ? '' : S.view;
  const badge = m => (m.badge ? '<span data-badge class="nav-badge hidden"></span>' : '');
  const link = m => `<a href="#/${m.id}" class="top-link ${cur === m.id ? 'active' : ''}"><i class="fa-solid ${m.icon} text-[13px]"></i><span class="2xl:hidden">${m.short}</span><span class="hidden 2xl:inline">${m.label}</span></a>`;
  const ddItem = m => `<a href="#/${m.id}" class="nav-item ${cur === m.id ? 'active' : ''}"><span class="nav-ico"><i class="fa-solid ${m.icon}"></i></span>${m.label}${badge(m)}</a>`;
  const main = items.filter(m => !m.sec), admin = items.filter(m => m.sec === 'admin'), mine = items.filter(m => m.sec === 'me');
  $('#top-nav').innerHTML = main.map(link).join('') + (admin.length ? `<details class="top-dd relative"><summary class="top-link ${admin.some(m => m.id === cur) ? 'active' : ''}"><i class="fa-solid fa-shield-halved text-[13px]"></i>ผู้ดูแลระบบ<span data-badge class="nav-badge hidden"></span><i class="fa-solid fa-chevron-down text-[10px] opacity-70"></i></summary>
    <div class="dd-panel grid gap-0.5 sm:w-[30rem] sm:grid-cols-2">${admin.map(ddItem).join('')}</div></details>` : '');
  const roleTxt = u.isAdmin ? '<i class="fa-solid fa-shield-halved text-amber-500"></i> ผู้ดูแลระบบ' : u.isManager ? '<i class="fa-solid fa-star text-amber-500"></i> ผู้ดูแลงานเกียรติบัตร' : esc(u.position || 'ครู');
  $('#top-user').innerHTML = `<summary class="flex cursor-pointer list-none items-center gap-2 rounded-xl px-1.5 py-1 hover:bg-slate-100"><span class="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary text-sm font-bold text-white">${esc(initial(u.full_name))}</span>
      <span class="hidden min-w-0 max-w-[11rem] text-left leading-tight md:block"><span class="block truncate text-sm font-extrabold text-slate-800">${esc(u.full_name)}</span><span class="block truncate text-[11px] font-semibold text-slate-500">${roleTxt}</span></span><i class="fa-solid fa-chevron-down hidden text-[10px] text-slate-400 md:block"></i></summary>
    <div class="dd-panel"><div class="mb-1 border-b border-slate-100 px-3 pb-2 pt-1 md:hidden"><p class="truncate text-sm font-extrabold text-slate-800">${esc(u.full_name)}</p><p class="text-[11px] text-slate-500">${roleTxt}</p></div>
      ${mine.map(ddItem).join('')}
      <button onclick="App.logout()" class="nav-item w-full text-rose-500 hover:!bg-rose-50 hover:!text-rose-600"><span class="nav-ico !bg-rose-50 !text-rose-500"><i class="fa-solid fa-right-from-bracket"></i></span>ออกจากระบบ</button></div>`;
  const d = id => MENU.find(m => m.id === id);
  const dk = m => `<a href="#/${m.id}" class="dock-item flex flex-1 items-center justify-center text-slate-500 ${cur === m.id ? 'active' : ''}" title="${m.label}" aria-label="${m.label}"><span class="dock-ico flex h-[2rem] w-[2.6rem] items-center justify-center rounded-full transition"><i class="fa-solid ${m.icon} text-[16px]"></i></span></a>`;
  $('#dock-items').innerHTML = dk(d('home')) + dk(d('awards')) + (u.viewas ? dk(d('people')) : `<a href="#/new" class="flex flex-1 items-center justify-center" aria-label="บันทึกผลงาน"><span class="dock-plus flex items-center justify-center"><i class="fa-solid fa-plus text-lg"></i></span></a>`) + dk(d('gallery')) +
    `<button onclick="App.sheet(true)" class="dock-item flex flex-1 items-center justify-center text-slate-500" aria-label="เมนูทั้งหมด"><span class="dock-ico relative flex h-[2rem] w-[2.6rem] items-center justify-center rounded-full"><i class="fa-solid fa-grip text-[16px]"></i><span data-badge class="dot-badge hidden"></span></span></button>`;
  $('#app-sheet-grid').innerHTML = menuTiles(true);
  paintBadges();
}
function menuTiles(inSheet) {
  const close = inSheet ? ' onclick="App.sheet(false)"' : '';
  return myMenu().map((m, i) => `<a href="#/${m.id}"${close} class="group flex flex-col items-center gap-1.5 text-center"><span class="relative flex h-14 w-14 items-center justify-center rounded-2xl text-xl text-white shadow-md transition group-hover:-translate-y-1 group-hover:shadow-lg" style="background:${ICON_COLORS[i % ICON_COLORS.length]}"><i class="fa-solid ${m.icon}"></i>${m.badge ? '<span data-badge class="dot-badge hidden"></span>' : ''}</span><span class="text-[11px] font-semibold leading-tight text-slate-600 sm:text-xs">${inSheet ? m.short : m.label}</span></a>`).join('') +
    `<button onclick="${inSheet ? 'App.sheet(false);' : ''}App.logout()" class="group flex flex-col items-center gap-1.5"><span class="flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-500 text-xl text-white shadow-md transition group-hover:-translate-y-1"><i class="fa-solid fa-right-from-bracket"></i></span><span class="text-[11px] font-semibold text-slate-600 sm:text-xs">ออกจากระบบ</span></button>`;
}
function paintBadges() {
  const n = D.me?.isManager ? D.pending || 0 : 0;
  $$('[data-badge]').forEach(b => { b.textContent = n > 99 ? '99+' : n; b.classList.toggle('hidden', !n); b.title = `ผลงานรอตรวจสอบ ${n} รายการ`; });
}

/* ---------- Router ---------- */
function parseHash() {
  const h = location.hash.replace(/^#\/?/, '');
  const [v, q] = h.split('?');
  return { view: v || 'home', params: Object.fromEntries(new URLSearchParams(q || '')) };
}
let routeN = 0;
async function route() {
  const { view, params } = parseHash();
  const item = MENU.find(m => m.id === view);
  if (view !== 'home') {
    const ok = D.me ? HIDDEN_VIEWS.includes(view) || (item && allowed(item)) : isPublic() && (PUBLIC_HIDDEN.includes(view) || (item && allowed(item)));
    if (!ok) {
      location.hash = '#/home';
      if (!D.me && (item || HIDDEN_VIEWS.includes(view))) setTimeout(() => { if (!$('#modal-root').children.length) App.login(); }, 80); // เมนูที่ต้องเข้าสู่ระบบ
      return;
    }
  }
  if (S.leave && location.hash !== S.hash) {
    if (!(await S.leave())) { history.replaceState(null, '', S.hash); return; }
  }
  S.leave = null; S.hash = location.hash;
  S.view = view; S.params = params; document.body.dataset.view = view;
  App.sheet(false);
  $$('#top-nav details, #top-user').forEach(d => d.removeAttribute('open'));
  renderShell();
  Object.values(CH).forEach(c => c.destroy()); for (const k in CH) delete CH[k];
  const n = ++routeN;
  $('#view').innerHTML = '';
  $('#view').onclick = null;
  window.scrollTo({ top: 0 });
  try { await VIEWS[view].render(params); }
  catch (e) { console.error(e); if (n === routeN) $('#view').innerHTML = empty('fa-triangle-exclamation', 'เกิดข้อผิดพลาด', esc(e.message || e)); }
}
const rerender = () => { if (VIEWS[S.view]?.render) VIEWS[S.view].render(S.params); };

/* ---------- เข้าสู่ระบบ ---------- */
const RKEY = 'cert_remember';
function loginModal() {
  let rem = null; try { rem = JSON.parse(localStorage.getItem(RKEY) || 'null'); } catch { }
  openModal({
    title: '<i class="fa-solid fa-right-to-bracket text-primary"></i> เข้าสู่ระบบ', size: 'max-w-sm', submit: 'เข้าสู่ระบบ', submitIcon: 'fa-arrow-right-to-bracket',
    body: `<div class="mb-4 flex flex-col items-center text-center"><img src="assets/school_logo.png" class="mb-2 h-16 w-16 object-contain" alt=""><p class="text-sm font-bold text-slate-700">${esc(cfg().systemTitle || '')}</p><p class="text-xs text-slate-500">สำหรับครูและบุคลากร</p></div>
      <label class="lbl">ชื่อผู้ใช้ (Username)</label><input name="username" class="inp mb-3" autocomplete="username" required value="${esc(rem?.username || '')}">
      <label class="lbl">รหัสผ่าน (Password)</label>
      <div class="relative mb-3"><input name="password" type="password" class="inp pr-10" autocomplete="current-password" required><button type="button" class="absolute inset-y-0 right-2 px-2 text-slate-400 hover:text-slate-700" onclick="const i=this.previousElementSibling;i.type=i.type==='password'?'text':'password'"><i class="fa-solid fa-eye"></i></button></div>
      <label class="flex cursor-pointer items-center gap-2 text-sm font-semibold text-slate-600"><input type="checkbox" name="remember" class="h-4 w-4 rounded" style="accent-color:var(--primary)" ${rem ? 'checked' : ''}> จดจำการเข้าสู่ระบบบนเครื่องนี้ (30 วัน)</label>
      <p class="mt-3 rounded-xl bg-slate-50 p-2.5 text-[11.5px] leading-relaxed text-slate-500"><i class="fa-solid fa-circle-info text-sky-500"></i> ใช้ชื่อผู้ใช้และรหัสผ่านเดียวกับ <b>หน้าเว็บรวม (ทะเบียนผู้ใช้งานกลาง)</b> และระบบ ส.ว. อื่น ๆ</p>`,
    onSubmit: async fd => {
      const username = String(fd.get('username')).trim(), password = String(fd.get('password')), remember = !!fd.get('remember');
      if (!username || !password) throw new Error('กรุณากรอกชื่อผู้ใช้และรหัสผ่าน');
      loading(true, 'กำลังเข้าสู่ระบบ...');
      try {
        const r = await API.post('/api/auth/login', { username, key: await loginKey(username, password), remember });
        API.setToken(r.token, remember);
        try { if (remember) localStorage.setItem(RKEY, JSON.stringify({ username })); else localStorage.removeItem(RKEY); } catch { }
        D.me = r.user;
        // ข้อมูลของผู้ชมทั่วไปไม่มีรายชื่อผู้ใช้/นักเรียน/ถังขยะ → ถ้าไม่มีแคชของผู้ใช้คนนี้ โหลดใหม่ทั้งหมด
        if (!(await loadCache())) Object.assign(D, { cfgVer: -1, stuVer: '', seq: 0, awards: new Map() });
        loading(true, 'กำลังโหลดข้อมูลผลงาน...');
        await pull();
      } finally { loading(false); }
      applyBrand();
      toast(`ยินดีต้อนรับ ${D.me.full_name}`);
      route(); // อยู่หน้าเดิม (เช่น หน้าค้นหา) ต่อได้เลย
    },
  });
}
/** โหมดผู้ชมทั่วไป: โหลดผลงานได้ถ้าแอดมินเปิด "ดูได้โดยไม่ต้องเข้าสู่ระบบ" ไม่เช่นนั้นแสดงหน้าแรกพร้อมปุ่มเข้าสู่ระบบ */
async function startPublic() {
  Object.assign(D, { me: null, cfg: null, cfgVer: -1, stuVer: '', stuAt: '', seq: 0, awards: new Map(), users: [], students: [], list: [], trash: [], loaded: false });
  const cached = await loadCache();
  if (!cached) loading(true, 'กำลังโหลดข้อมูลผลงาน...');
  try { await pull(); } catch { D.loaded = false; if (cached) { IDB.set('data-pub', null); D.cfg = null; } }
  finally { loading(false); }
  if (!D.loaded) S.pub = await API.get('/api/public').catch(() => null);
}
async function logout(ask = true) {
  if (ask && !(await confirmBox('ออกจากระบบ?', 'ข้อมูลที่เก็บไว้ในเครื่องนี้จะถูกล้าง', { ok: 'ออกจากระบบ' }))) return;
  await API.post('/api/auth/logout').catch(() => { });
  API.setToken(null);
  await IDB.clear();
  await startPublic();
  applyBrand();
  location.hash = '#/home'; route();
}

/* ---------- App ---------- */
const App = {
  login: loginModal, logout,
  async expired() {
    if (!D.me || S.booting) return; // ตอนเปิดเว็บ boot() จัดการเอง
    API.setToken(null); await IDB.clear();
    Swal.fire({ icon: 'info', title: 'หมดเวลาการเข้าสู่ระบบ', text: 'กรุณาเข้าสู่ระบบใหม่อีกครั้ง' });
    await startPublic(); applyBrand(); location.hash = '#/home'; route();
  },
  sheet(on) { $('#app-sheet').classList.toggle('hidden', !on); },
  setTheme(t) { try { t ? localStorage.setItem('cert_theme', t) : localStorage.removeItem('cert_theme'); } catch { } applyTheme(); $('#theme-menu').classList.add('hidden'); Object.values(CH).forEach(c => c.update?.()); },
  /** ดึงข้อมูลล่าสุดแล้ววาดหน้าใหม่ถ้ามีการเปลี่ยน */
  async refresh(force) {
    if (!D.loaded || (!force && Date.now() - lastPull < 60e3)) return;
    try { if (await pull()) { paintBadges(); if (!['new', 'edit'].includes(S.view)) rerender(); } } catch (e) { console.warn(e); }
  },
};

async function boot() {
  document.addEventListener('click', e => {
    if (e.target.closest('[data-close-sheet]')) App.sheet(false);
    if (e.target.closest('#btn-theme')) $('#theme-menu').classList.toggle('hidden');
    else if (!e.target.closest('#theme-menu')) $('#theme-menu').classList.add('hidden');
    if (!e.target.closest('details.top-dd')) $$('details.top-dd[open]').forEach(d => d.removeAttribute('open'));
  });
  window.addEventListener('hashchange', route);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') App.refresh(); });
  setInterval(() => { if (document.visibilityState === 'visible') App.refresh(); }, 300e3);
  applyTheme();
  S.booting = true;
  if (API.token()) {
    try {
      // ใช้ข้อมูลที่เก็บไว้ในเครื่อง แล้วดึงเฉพาะส่วนที่เปลี่ยน (ข้อมูลผลงานทุกคนเห็นเหมือนกัน จึงใช้แคชร่วมกันได้)
      const c = await IDB.get(CACHE_KEY);
      if (c?.uid) { D.me = { id: c.uid }; await loadCache(); }
      if (!D.cfg) loading(true, 'กำลังโหลดข้อมูลผลงาน...');
      await pull();
    } catch (e) { console.warn(e); if (!D.me?.full_name) { D.me = null; API.setToken(null); } }
    finally { loading(false); }
  }
  if (!D.me?.full_name) await startPublic();
  S.booting = false;
  applyBrand();
  route();
}
document.addEventListener('DOMContentLoaded', boot);
