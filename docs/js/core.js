/* ระบบเกียรติบัตรและผลงานรางวัล — แกนหลัก: ข้อมูล, API, เลย์เอาต์, เราเตอร์, หน้าต่าง/แจ้งเตือน */
(function () {
  'use strict';
  const CFG = window.CERT_CONFIG || {};
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const nf = n => Number(n || 0).toLocaleString('th-TH');
  const MS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
  const ML = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
  const fmtD = (s, long) => { const m = /^(\d{4})-(\d\d)-(\d\d)/.exec(s || ''); if (!m) return '-'; return `${+m[3]} ${(long ? ML : MS)[+m[2] - 1]} ${+m[1] > 2400 ? +m[1] : +m[1] + 543}`; };
  const fmtDT = s => { if (!s) return '-'; const d = new Date(s); if (isNaN(d)) return '-'; return `${d.getDate()} ${MS[d.getMonth()]} ${String(d.getFullYear() + 543).slice(2)} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')} น.`; };
  const ago = s => { const t = (Date.now() - new Date(s)) / 1000; if (!(t >= 0)) return ''; if (t < 60) return 'เมื่อสักครู่'; if (t < 3600) return Math.floor(t / 60) + ' นาทีที่แล้ว'; if (t < 86400) return Math.floor(t / 3600) + ' ชม.ที่แล้ว'; if (t < 30 * 86400) return Math.floor(t / 86400) + ' วันที่แล้ว'; return fmtDT(s); };
  const today = () => { const d = new Date(Date.now() + 7 * 3600e3); return d.toISOString().slice(0, 10); };
  const LS = {
    get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } },
    del(k) { try { localStorage.removeItem(k); } catch (e) { } },
  };
  const initials = n => { const s = String(n || '?').replace(/^(เด็กชาย|เด็กหญิง|ด\.ช\.|ด\.ญ\.|นางสาว|นาย|นาง|น\.ส\.|ว่าที่ร้อยตรี|ดร\.)\s*/, '').trim(); return s.slice(0, 1) || '?'; };
  const hue = s => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };
  const avatarBg = s => `background:linear-gradient(135deg,hsl(${hue(s)},70%,58%),hsl(${(hue(s) + 40) % 360},72%,45%))`;
  const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };

  /* ================================================================ */
  /* สถานะของแอป                                                       */
  /* ================================================================ */
  const A = window.App = {
    CFG, $, $$, esc, nf, fmtD, fmtDT, ago, today, LS, initials, avatarBg, debounce, MS, ML,
    me: null, token: '', dv: 0, uv: 0, sv: 0, ver: 0,
    cols: [], raw: new Map(), recs: [], byId: new Map(),
    lookups: [], lkById: new Map(), settings: {}, users: [], usersById: new Map(),
    students: [], stuById: new Map(), classes: [], pages: {}, guard: null,
  };
  const ROLE_TH = { admin: 'ผู้ดูแลระบบ', approver: 'ผู้จัดการข้อมูล', teacher: 'ครู', viewer: 'ผู้ดูข้อมูล' };
  const KIND = { s: { name: 'นักเรียน', icon: 'user-graduate', color: '#0ea5e9' }, t: { name: 'ครู / บุคลากร', icon: 'chalkboard-user', color: '#8b5cf6' }, o: { name: 'สถานศึกษา', icon: 'building-columns', color: '#f59e0b' } };
  const STATUS = { approved: ['อนุมัติแล้ว', 'b-ok', 'circle-check'], pending: ['รอตรวจสอบ', 'b-wait', 'hourglass-half'], rejected: ['ส่งกลับแก้ไข', 'b-no', 'rotate-left'] };
  Object.assign(A, { ROLE_TH, KIND, STATUS });
  A.can = r => { const rank = { viewer: 0, teacher: 1, approver: 2, admin: 3 }; return !!A.me && (rank[A.me.role] || 0) >= rank[r]; };
  /** บันทึกผลงานได้ไหม: ไม่ได้เข้าสู่ระบบ = ได้ (ถ้าแอดมินไม่ได้ปิด) · เข้าสู่ระบบ = ครูขึ้นไป */
  A.canAdd = () => A.me ? A.can('teacher') : A.settings.allow_guest !== '0';

  /* ---------- lookups ---------- */
  const NONE = { id: '', name: '-', points: 1, color: '#94a3b8', icon: 'circle', sort: 999, active: 1 };
  A.lk = id => A.lkById.get(id) || NONE;
  A.L = (kind, all) => A.lookups.filter(l => l.kind === kind && (all || l.active)).sort((a, b) => a.sort - b.sort);
  A.score = r => (A.lk(r.level_id).points || 1) * Math.max(1, r.award_id ? A.lk(r.award_id).points || 1 : 1);
  A.termName = t => (String(t) === '3' ? 'ภาคฤดูร้อน' : 'ภาคเรียนที่ ' + t);
  A.termOf = date => {
    const s = A.settings, m = /^(\d{4})-(\d\d-\d\d)/.exec(date || today());
    if (!m) return { year: +s.cur_year || new Date().getFullYear() + 543, term: 1 };
    const y = (+m[1] > 2400 ? +m[1] : +m[1] + 543), md = m[2], t1 = s.term1_start || '05-16', t2 = s.term2_start || '11-01';
    if (md >= t1 && md < t2) return { year: y, term: 1 };
    if (md >= t2) return { year: y, term: 2 };
    return { year: y - 1, term: 2 };
  };
  A.years = () => A.memo('years', () => { const set = new Set(A.recs.map(r => +r.year).filter(Boolean)); if (+A.settings.cur_year) set.add(+A.settings.cur_year); return [...set].sort((a, b) => b - a); });

  /* ---------- memo (ล้างเมื่อข้อมูลเปลี่ยน) ---------- */
  let memoVer = -1, memoMap = new Map();
  A.memo = (k, fn) => { if (memoVer !== A.ver) { memoMap = new Map(); memoVer = A.ver; } if (!memoMap.has(k)) memoMap.set(k, fn()); return memoMap.get(k); };

  /* ---------- records ---------- */
  const pj = (s, d) => { try { const v = JSON.parse(s || ''); return Array.isArray(v) ? v : d; } catch (e) { return d; } };
  function toRec(row) {
    const r = {}; A.cols.forEach((c, i) => { r[c] = row[i] == null ? '' : String(row[i]); });
    r.people = pj(r.people, []); r.coaches = pj(r.coaches, []); r.files = pj(r.files, []);
    // วันที่ที่บันทึกเป็น พ.ศ. (จากระบบเดิม เช่น 2568-08-31) → แปลงเป็น ค.ศ. ภายในระบบ เพื่อไม่ให้แสดงเป็นปี 3111
    const dm = /^(\d{4})(-\d\d-\d\d.*)$/.exec(r.date || '');
    if (dm && +dm[1] > 2400) r.date = (+dm[1] - 543) + dm[2];
    r.people = A.fixPeople ? A.fixPeople(r.people, r.kind) : r.people;
    return r;
  }
  A.recText = r => {
    if (r._s) return r._s;
    const parts = [r.title, r.award_text, r.organizer, r.note, r.year, A.lk(r.level_id).name, A.lk(r.cat_id).name, A.lk(r.group_id).name, A.lk(r.award_id).name];
    r.people.forEach(p => parts.push(p.n, p.c)); r.coaches.forEach(p => parts.push(p.n));
    return (r._s = parts.join(' ').toLowerCase());
  };
  function rebuild() {
    A.recs = [...A.raw.values()].map(toRec).sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.created_at || '').localeCompare(a.created_at || ''));
    A.byId = new Map(A.recs.map(r => [r.id, r]));
    A.ver++;
  }
  function setData(d) {
    A.cols = d.cols; A.raw = new Map(d.rows.map(r => [String(r[0]), r]));
    A.lookups = d.lookups.map(l => ({ id: l[0], kind: l[1], name: l[2], points: +l[3] || 0, color: l[4] || '#10b981', icon: l[5] || 'star', sort: +l[6] || 0, active: !!l[7] }));
    A.lkById = new Map(A.lookups.map(l => [l.id, l]));
    A.settings = d.settings || {};
    A.dv = d.dv; rebuild();
  }
  function setUsers(list, uv) {
    A.users = list.map(u => ({ id: u[0], name: u[1], position: u[2], role: u[3], active: !!u[4], source: u[5], username: u[6], last_login: u[7], role_set: u[8] }));
    A.usersById = new Map(A.users.map(u => [u.id, u])); A.uv = uv; A.ver++;
  }
  function setStudents(s) {
    A.students = s.list.map(x => ({ id: String(x[0]), cls: x[1], no: x[2], name: x[3] }));
    A.stuById = new Map(A.students.map(x => [x.id, x]));
    const order = s.classes || [];
    const found = [...new Set(A.students.map(x => x.cls))];
    const key = c => { const m = /(\d+)\s*\/\s*(\d+)/.exec(c); const i = order.indexOf(c); return i >= 0 ? i : m ? 1000 + (+m[1]) * 100 + (+m[2]) : 99999; };
    A.classes = [...new Set([...(A.CLASS_LIST || []), ...order, ...found])].filter(Boolean).sort((a, b) => key(a) - key(b) || a.localeCompare(b, 'th'));
    A.sv = s.sv; A.ver++;
  }
  function saveCache() {
    LS.set('cert2_d', { dv: A.dv, cols: A.cols, rows: [...A.raw.values()], lookups: A.lookups.map(l => [l.id, l.kind, l.name, l.points, l.color, l.icon, l.sort, l.active ? 1 : 0]), settings: A.settings });
  }
  A.userName = id => (A.usersById.get(id) || {}).name || (A.staffById && A.staffById.get(id) || {}).n || (String(id).startsWith('n:') ? String(id).slice(2) : '') || (id === 'admin' ? 'ผู้ดูแลระบบ' : '-');
  A.recBy = r => r.created_by === 'guest' ? (r.submitter || 'ไม่ระบุชื่อ') + ' (ไม่ได้เข้าสู่ระบบ)' : r.created_by === 'import' ? (r.submitter || 'นำเข้าจากระบบเดิม') : A.userName(r.created_by);

  /** ผลจากการบันทึก/แก้ไข → ปรับข้อมูลในเครื่องทันที (ไม่ต้องโหลดใหม่ทั้งชุด) */
  A.applyWrite = res => {
    (res.rows || (res.row ? [res.row] : [])).forEach(r => A.raw.set(String(r[0]), r));
    (res.deleted || []).forEach(id => A.raw.delete(id));
    if (res.prev && res.prev === A.dv) A.dv = res.dv;
    rebuild(); saveCache(); A.updateBadges();
  };

  /* ================================================================ */
  /* API                                                                */
  /* ================================================================ */
  A.api = async (a, body, opt) => {
    opt = opt || {};
    const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), opt.timeout || 90000);
    let res;
    try {
      res = await fetch(CFG.API_URL, { method: 'POST', body: JSON.stringify(Object.assign({ a, t: A.token }, body || {})), headers: { 'Content-Type': 'text/plain;charset=utf-8' }, signal: ctl.signal, redirect: 'follow' });
    } catch (e) {
      throw new Error(e.name === 'AbortError' ? 'เซิร์ฟเวอร์ตอบช้าเกินไป กรุณาลองใหม่' : 'เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ — ตรวจสอบอินเทอร์เน็ต');
    } finally { clearTimeout(tm); }
    let d;
    try { d = await res.json(); } catch (e) { throw new Error('เซิร์ฟเวอร์ตอบกลับไม่ถูกต้อง (' + res.status + ')'); }
    let e0 = false;
    if (!d.ok) {
      if (d.code === 401 && a !== 'login' && a !== 'salt' && A.token) { A.logout(true); toast(d.error, 'err'); e0 = true; }
      const e = new Error(d.error || 'เกิดข้อผิดพลาด'); e.code = d.code; e.loggedOut = e0; throw e;
    }
    return d;
  };
  const b64 = u8 => { let s = ''; u8.forEach(b => { s += String.fromCharCode(b); }); return btoa(s); };
  A.deriveKey = async (pw, saltB64, iter) => {
    const salt = Uint8Array.from(atob(saltB64), c => c.charCodeAt(0));
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveBits']);
    return b64(new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter || 10000 }, key, 256)));
  };
  A.newPassword = async pw => { const salt = b64(crypto.getRandomValues(new Uint8Array(16))); return { salt, key: await A.deriveKey(pw, salt, 10000) }; };

  /* ---------- โหลด/รีเฟรชข้อมูล ---------- */
  let lastRefresh = 0, refreshing = null;
  A.refresh = (force) => {
    if (refreshing) return refreshing;
    refreshing = (async () => {
      try {
        const res = await A.api('boot', force ? {} : { dv: A.dv, uv: A.uv, sv: A.sv });
        lastRefresh = Date.now();
        A.me = res.me || null; LS.set('cert2_me', A.me); A.weak = res.weak;
        let changed = false;
        if (res.data) { setData(res.data); changed = true; }
        else if (res.delta) {
          res.delta.rows.forEach(r => A.raw.set(String(r[0]), r)); res.delta.del.forEach(id => A.raw.delete(id));
          A.dv = res.dv; rebuild(); changed = true;
        }
        if (changed) saveCache();
        if (res.users) { setUsers(res.users, res.uv); LS.set('cert2_u', { uv: res.uv, list: res.users }); changed = true; }
        if (res.students) { setStudents(res.students); LS.set('cert2_s', res.students); changed = true; }
        return changed;
      } finally { refreshing = null; }
    })();
    return refreshing;
  };
  function loadCache() {
    const d = LS.get('cert2_d'), u = LS.get('cert2_u'), s = LS.get('cert2_s');
    if (d && d.cols) setData(d);
    if (u && u.list) setUsers(u.list, u.uv);
    if (s && s.list) setStudents(s);
    return !!(d && d.cols);
  }
  async function bgRefresh() {
    try {
      const changed = await A.refresh();
      if (changed && !A.guard) A.render(true);
      A.updateBadges();
    } catch (e) { if (e.code !== 401) console.warn(e); }
  }

  /* ================================================================ */
  /* UI: toast / busy / modal / confirm / lightbox / confetti          */
  /* ================================================================ */
  function toast(msg, type) {
    const el = document.createElement('div');
    const ic = { ok: 'circle-check', err: 'circle-exclamation', info: 'circle-info' }[type || 'ok'];
    el.className = 'toast ' + (type || 'ok'); el.innerHTML = `<i class="fa-solid fa-${ic}"></i><span class="f1">${esc(msg)}</span>`;
    $('#toasts').appendChild(el);
    setTimeout(() => { el.style.transition = 'opacity .3s'; el.style.opacity = 0; setTimeout(() => el.remove(), 300); }, type === 'err' ? 5000 : 2600);
  }
  A.toast = toast;
  A.busy = (t, pct) => {
    const b = $('#busy');
    if (t === false) { b.classList.remove('on'); return; }
    $('#busy-t').textContent = t || 'กำลังดำเนินการ...'; b.classList.add('on');
    const p = $('#busy-p'); if (pct == null) p.classList.add('hide'); else { p.classList.remove('hide'); p.firstChild.style.width = Math.round(pct) + '%'; }
  };
  A.run = async (t, fn) => { A.busy(t); try { return await fn(); } catch (e) { toast(e.message, 'err'); throw e; } finally { A.busy(false); } };

  A.modal = ({ title, icon, body, foot, wide, cls, onClose }) => {
    const ov = document.createElement('div'); ov.className = 'ov';
    ov.innerHTML = `<div class="md ${wide === 2 ? 'xwide' : wide ? 'wide' : ''} ${cls || ''}" role="dialog">${title != null ? `<div class="md-h">${icon ? `<span class="lkico" style="background:linear-gradient(135deg,var(--accent),#0ea5e9)"><i class="fa-solid fa-${icon}"></i></span>` : ''}<h3 class="f1 b8 lg">${title}</h3><button class="ibtn" data-x aria-label="ปิด"><i class="fa-solid fa-xmark"></i></button></div>` : ''}<div class="md-b">${body || ''}</div>${foot ? `<div class="md-f">${foot}</div>` : ''}</div>`;
    document.body.appendChild(ov); document.body.style.overflow = 'hidden';
    const close = v => { if (!ov.isConnected) return; ov.remove(); if (!$('.ov')) document.body.style.overflow = ''; onClose && onClose(v); };
    ov.addEventListener('mousedown', e => { if (e.target === ov) ov._down = true; });
    ov.addEventListener('click', e => { if (e.target === ov && ov._down) close(); ov._down = false; if (e.target.closest('[data-x]')) close(); });
    ov._close = close;
    return { el: ov, close, $: s => $(s, ov) };
  };
  A.confirm = (msg, o) => new Promise(res => {
    o = o || {};
    const m = A.modal({ title: o.title || 'ยืนยัน', icon: o.danger ? 'triangle-exclamation' : 'circle-question', body: `<p class="b6">${msg}</p>`, foot: `<button class="btn btn-ghost" data-x>ยกเลิก</button><button class="btn ${o.danger ? 'btn-danger' : 'btn-primary'}" data-ok>${o.ok || 'ยืนยัน'}</button>`, onClose: v => res(!!v) });
    m.$('[data-ok]').onclick = () => m.close(true); setTimeout(() => m.$('[data-ok]').focus(), 50);
  });
  A.prompt = (o) => new Promise(res => {
    const m = A.modal({ title: o.title, icon: o.icon || 'pen', body: `${o.msg ? `<p class="b6 mb3">${o.msg}</p>` : ''}<label class="lbl">${o.label || ''}</label>${o.textarea ? `<textarea class="inp" data-v>${esc(o.value || '')}</textarea>` : `<input class="inp" data-v value="${esc(o.value || '')}">`}`, foot: `<button class="btn btn-ghost" data-x>ยกเลิก</button><button class="btn ${o.danger ? 'btn-danger' : 'btn-primary'}" data-ok>${o.ok || 'ตกลง'}</button>`, onClose: v => res(v == null ? null : v) });
    const inp = m.$('[data-v]'); setTimeout(() => inp.focus(), 50);
    m.$('[data-ok]').onclick = () => { if (o.required && !inp.value.trim()) { inp.focus(); return toast('กรุณากรอกข้อมูล', 'err'); } m.close(inp.value.trim()); };
  });

  /* ---------- รูปภาพ / ไฟล์ ---------- */
  A.img = (id, w) => CFG.FILE_BASE ? CFG.FILE_BASE + id : `https://drive.google.com/thumbnail?id=${encodeURIComponent(id)}&sz=w${w || 400}`;
  A.fileUrl = id => CFG.FILE_BASE ? CFG.FILE_BASE + id : `https://drive.google.com/file/d/${encodeURIComponent(id)}/view`;
  A.pdfUrl = id => CFG.FILE_BASE ? CFG.FILE_BASE + id : `https://drive.google.com/file/d/${encodeURIComponent(id)}/preview`;
  A.dlUrl = id => CFG.FILE_BASE ? CFG.FILE_BASE + id : `https://drive.google.com/uc?export=download&id=${encodeURIComponent(id)}`;
  A.imgTag = (f, w, cls) => `<img class="lz ${cls || ''}" loading="lazy" decoding="async" src="${A.img(f.id, w)}" alt="${esc(f.n || '')}" referrerpolicy="no-referrer" onload="this.classList.add('ok')" onerror="App.imgErr(this)">`;
  A.imgErr = el => { const d = document.createElement('div'); d.className = 'pdf'; d.style.cssText = 'position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:1.8rem;color:var(--muted)'; d.innerHTML = '<i class="fa-solid fa-file-image"></i>'; el.replaceWith(d); };
  A.recCover = r => r.files.find(f => /^image\//.test(f.m)) || r.files[0] || null;

  A.lightbox = (items, i0) => {
    if (!items.length) return;
    let i = i0 || 0, z = 1;
    const el = document.createElement('div'); el.id = 'lb';
    document.body.appendChild(el); document.body.style.overflow = 'hidden';
    const draw = () => {
      const f = items[i], pdf = f.m === 'application/pdf';
      el.innerHTML = `<div class="lb-top"><span class="b7 sm f1 trunc">${i + 1} / ${items.length} · ${esc(f.n || '')}</span>
        ${pdf ? '' : '<button class="ibtn" data-z="1" title="ขยาย"><i class="fa-solid fa-magnifying-glass-plus"></i></button>'}
        <a class="ibtn" href="${A.fileUrl(f.id)}" target="_blank" rel="noopener" title="เปิดไฟล์ต้นฉบับ"><i class="fa-solid fa-up-right-from-square"></i></a>
        <a class="ibtn" href="${A.dlUrl(f.id)}" target="_blank" rel="noopener" title="ดาวน์โหลด"><i class="fa-solid fa-download"></i></a>
        <button class="ibtn" data-c title="ปิด (Esc)"><i class="fa-solid fa-xmark"></i></button></div>
        <div class="lb-img">${pdf ? `<iframe src="${A.pdfUrl(f.id)}" title="PDF"></iframe>` : `<img src="${A.img(f.id, 1600)}" referrerpolicy="no-referrer" alt="" style="transform:scale(${z})">`}
        ${items.length > 1 ? '<button class="nav" data-p style="left:.8rem"><i class="fa-solid fa-chevron-left"></i></button><button class="nav" data-n style="right:.8rem"><i class="fa-solid fa-chevron-right"></i></button>' : ''}</div>
        ${f.cap ? `<div class="lb-cap">${f.cap}</div>` : ''}`;
    };
    const go = d => { i = (i + d + items.length) % items.length; z = 1; draw(); };
    const close = () => { el.remove(); document.removeEventListener('keydown', key); if (!$('.ov')) document.body.style.overflow = ''; };
    const key = e => { if (e.key === 'Escape') close(); if (e.key === 'ArrowLeft') go(-1); if (e.key === 'ArrowRight') go(1); };
    el.onclick = e => {
      if (e.target.closest('[data-c]')) close(); else if (e.target.closest('[data-p]')) go(-1); else if (e.target.closest('[data-n]')) go(1);
      else if (e.target.closest('[data-z]') || e.target.tagName === 'IMG') { z = z > 1 ? 1 : 2; const im = $('img', el); if (im) im.style.transform = `scale(${z})`; }
      else if (e.target.classList.contains('lb-img')) close();
    };
    let sx = null;
    el.addEventListener('touchstart', e => { sx = e.touches[0].clientX; }, { passive: true });
    el.addEventListener('touchend', e => { if (sx == null || z > 1) return; const dx = e.changedTouches[0].clientX - sx; if (Math.abs(dx) > 60) go(dx > 0 ? -1 : 1); sx = null; });
    document.addEventListener('keydown', key);
    draw();
  };
  A.recLightbox = (r, i) => A.lightbox(r.files.map(f => ({ ...f, cap: `<b>${esc(r.title)}</b>${f.p >= 0 && r.people[f.p] ? ' · ' + esc(r.people[f.p].n) : ''}` })), i);

  A.confetti = () => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const c = document.createElement('canvas'); c.id = 'confetti'; document.body.appendChild(c);
    const ctx = c.getContext('2d'), W = c.width = innerWidth, H = c.height = innerHeight;
    const cols = ['#f59e0b', '#10b981', '#0ea5e9', '#ec4899', '#a855f7', '#facc15'];
    const ps = Array.from({ length: 140 }, () => ({ x: W / 2 + (Math.random() - .5) * W * .3, y: H * .35, vx: (Math.random() - .5) * 14, vy: -Math.random() * 14 - 4, r: Math.random() * 6 + 4, c: cols[Math.floor(Math.random() * cols.length)], a: Math.random() * 6, va: (Math.random() - .5) * .3 }));
    let t = 0;
    const tick = () => {
      ctx.clearRect(0, 0, W, H); t++;
      ps.forEach(p => { p.x += p.vx; p.y += p.vy; p.vy += .35; p.vx *= .99; p.a += p.va; ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.a); ctx.fillStyle = p.c; ctx.globalAlpha = Math.max(0, 1 - t / 160); ctx.fillRect(-p.r / 2, -p.r / 4, p.r, p.r / 2); ctx.restore(); });
      if (t < 160) requestAnimationFrame(tick); else c.remove();
    };
    tick();
  };

  /** ตัวเลขวิ่ง */
  A.countUp = root => {
    $$('[data-count]', root).forEach(el => {
      const end = +el.dataset.count, t0 = performance.now(), dur = 900;
      if (!end || matchMedia('(prefers-reduced-motion: reduce)').matches) { el.textContent = nf(end); return; }
      const step = now => { const p = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - p, 3); el.textContent = nf(Math.round(end * e)); if (p < 1) requestAnimationFrame(step); };
      requestAnimationFrame(step);
    });
  };

  /* ---------- CSV / พิมพ์ ---------- */
  A.csv = (name, rows) => {
    const cell = v => { let s = String(v == null ? '' : v); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const blob = new Blob(['﻿' + rows.map(r => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  A.download = (name, text, type) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: type || 'application/json' })); a.download = name; a.click(); };
  /** มือถือ / แท็บเล็ต / แอปบนหน้าจอโฮม: window.print() มักใช้ไม่ได้ → เปิดหน้าพิมพ์แยกพร้อมปุ่มพิมพ์ */
  const PRINT_CSS = "@page { size: A4; margin: 12mm; }\nbody { background: #fff; color: #000; font-size: 13px; font-family: 'Sarabun', 'Noto Sans Thai', sans-serif; }\ntable { width: 100%; border-collapse: collapse; } th, td { border: 1px solid #999; padding: 4px 6px; text-align: left; vertical-align: top; }\nth.n, td.n { text-align: center; vertical-align: middle; }\nth { background: #eef7f2; -webkit-print-color-adjust: exact; print-color-adjust: exact; }\n.tw { overflow-x: auto; } .pimgs { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; } .pimgs img { width: 100%; border: 1px solid #ccc; }\nh1 { font-size: 20px; } h2 { font-size: 16px; margin-top: 12px; } .pg { page-break-inside: avoid; } .muted { color: #666; }\n.pbar { position: sticky; top: 0; display: flex; gap: 8px; justify-content: center; padding: 10px; background: #f1f5f9; border-bottom: 1px solid #ddd; margin: -8px -8px 12px; }\n.pbar button { font: inherit; font-weight: 700; font-size: 15px; padding: 10px 18px; border-radius: 999px; border: 0; color: #fff; background: #10b981; }\n.pbar button.g { background: #64748b; }\n@media print { .pbar { display: none !important; } }";
  const printDoc = html => `<!DOCTYPE html><html lang="th"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><base href="${location.href.split('#')[0]}"><title>${(/<h1>([\s\S]*?)<\/h1>/.exec(html) || [])[1] || 'พิมพ์รายงาน'}</title>${[...document.querySelectorAll('link[rel=stylesheet]')].map(l => `<link rel="stylesheet" href="${l.href}">`).join('')}<style>${PRINT_CSS}</style></head><body><div class="pbar"><button type="button" onclick="window.print()">🖨️ พิมพ์ / บันทึกเป็น PDF</button><button type="button" class="g" onclick="window.close()">ปิด</button></div>${html}<script>window.addEventListener('load',function(){setTimeout(function(){try{window.print()}catch(e){}},600)})<\/script></body></html>`;
  A.print = async html => {
    const touch = matchMedia('(pointer: coarse)').matches || matchMedia('(display-mode: standalone)').matches || navigator.standalone;
    if (touch) { const w = window.open('', '_blank'); if (w) { w.document.open(); w.document.write(printDoc(html)); w.document.close(); return; } }
    const p = $('#print'); p.innerHTML = html;
    const imgs = $$('img', p);
    if (imgs.length) { A.busy('กำลังเตรียมภาพสำหรับพิมพ์...'); await Promise.race([Promise.all(imgs.map(im => im.complete ? 0 : new Promise(r => { im.onload = im.onerror = r; }))), new Promise(r => setTimeout(r, 8000))]); A.busy(false); }
    window.print();
  };
  A.recRow = r => [r.year, A.termName(r.term), r.date, r.title, A.lk(r.award_id).id ? A.lk(r.award_id).name : '', r.award_text, A.lk(r.level_id).name, A.lk(r.cat_id).name, A.lk(r.group_id).name, KIND[r.kind] ? KIND[r.kind].name : '', r.people.map(p => p.n + (p.c ? ` (${p.c})` : '')).join(', '), r.coaches.map(p => p.n).join(', '), r.organizer, r.files.length, A.recBy(r)];
  A.recHead = ['ปีการศึกษา', 'ภาคเรียน', 'วันที่', 'ชื่อผลงาน', 'รางวัล', 'รายละเอียดรางวัล', 'ระดับ', 'ประเภทผลงาน', 'กลุ่มสาระ/งาน', 'ผลงานของ', 'ผู้ได้รับ', 'ครูผู้ฝึกสอน', 'หน่วยงานที่มอบ', 'จำนวนไฟล์', 'ผู้บันทึก'];

  /* ================================================================ */
  /* ตัวกรองผลงาน (ใช้ร่วมทุกหน้า)                                      */
  /* ================================================================ */
  A.pkey = p => p.t === 's' && p.id ? 's:' + p.id : p.t === 't' && p.id ? 't:' + p.id : 'x:' + p.n;
  A.plink = p => { const k = A.pkey(p); return '#/p/' + encodeURIComponent(k); };
  /** ตัวแบ่งหน้า หน้าละ 10 รายการ — ปุ่มมี data-pgo="<เลขหน้าเริ่ม 0>" */
  A.PAGE = 10;
  A.pager = (page, total, size) => {
    size = size || A.PAGE; const pages = Math.ceil(total / size); if (pages <= 1) return total ? `<p class="center xs muted mt2">ทั้งหมด ${nf(total)} รายการ</p>` : '';
    const nums = []; for (let k = Math.max(0, page - 2); k <= Math.min(pages - 1, page + 2); k++) nums.push(k);
    const b = (k, html, cls, title) => `<button type="button" class="btn btn-sm ${cls || 'btn-ghost'}" data-pgo="${k}" ${title ? `title="${title}"` : ''}>${html}</button>`;
    return `<div class="flex jc ic g1 wrap">${page ? b(0, '<i class="fa-solid fa-angles-left"></i>', '', 'หน้าแรก') + b(page - 1, '<i class="fa-solid fa-chevron-left"></i> ก่อนหน้า') : ''}
      ${nums.map(k => b(k, k + 1, k === page ? 'btn-primary' : 'btn-ghost')).join('')}
      ${page < pages - 1 ? b(page + 1, 'ถัดไป <i class="fa-solid fa-chevron-right"></i>') + b(pages - 1, '<i class="fa-solid fa-angles-right"></i>', '', 'หน้าสุดท้าย') : ''}</div>
      <p class="center xs muted mt2">หน้าละ ${size} รายการ · หน้า ${page + 1} จาก ${nf(pages)} · ทั้งหมด ${nf(total)} รายการ</p>`;
  };
  A.filter = (f, list) => {
    let out = list || A.recs;
    const q = String(f.q || '').trim().toLowerCase();
    const tokens = q ? q.split(/\s+/) : [];
    return out.filter(r => {
      if (f.y && String(r.year) !== String(f.y)) return false;
      if (f.t && String(r.term) !== String(f.t)) return false;
      if (f.l && r.level_id !== f.l) return false;
      if (f.c && r.cat_id !== f.c) return false;
      if (f.g && r.group_id !== f.g) return false;
      if (f.a && r.award_id !== f.a) return false;
      if (f.k && r.kind !== f.k) return false;
      if (f.st) { if (f.st === 'counted') { if (r.status === 'rejected') return false; } else if (r.status !== f.st) return false; }
      if (f.cls && !r.people.some(p => p.c === f.cls)) return false;
      if (f.lv && !r.people.some(p => String(f.lv) === '0' ? p.t === 's' && !/ม\.\s*\d/.test(p.c || '') : (/ม\.\s*(\d)/.exec(p.c) || [])[1] === String(f.lv))) return false;
      if (f.who && !r.people.some(p => A.pkey(p) === f.who) && !r.coaches.some(p => A.pkey(p) === f.who)) return false;
      if (f.mine && r.created_by !== A.me.id) return false;
      if (f.from && r.date < f.from) return false;
      if (f.to && r.date > f.to) return false;
      if (f.img && !r.files.length) return false;
      if (tokens.length) { const s = A.recText(r); if (!tokens.every(t => s.includes(t))) return false; }
      return true;
    });
  };
  /** สถิติรายบุคคล (นักเรียน/ครู/ชื่ออิสระ) */
  A.peopleStats = (recs) => {
    const m = new Map();
    const add = (p, r, coach) => {
      const k = A.pkey(p); let o = m.get(k);
      if (!o) { o = { key: k, t: p.t, id: p.id, n: p.n, c: p.c, recs: [], coach: 0, score: 0, best: 0 }; m.set(k, o); }
      if (o.recs[o.recs.length - 1] === r) return;
      o.recs.push(r); if (coach) o.coach++;
      const sc = A.score(r); o.score += sc; o.best = Math.max(o.best, A.lk(r.level_id).points || 0);
      if (p.t === 's' && A.stuById.get(p.id)) o.c = A.stuById.get(p.id).cls;
    };
    recs.forEach(r => { r.people.forEach(p => add(p, r)); r.coaches.forEach(p => add(p, r, true)); });
    return [...m.values()];
  };

  /* ================================================================ */
  /* เลย์เอาต์ / เมนู                                                    */
  /* ================================================================ */
  const NAV = [
    ['ภาพรวม'],
    ['dash', 'แดชบอร์ด', 'chart-pie'],
    ['hall', 'หอเกียรติยศ', 'crown'],
    ['ผลงาน'],
    ['list', 'ค้นหาผลงาน', 'magnifying-glass'],
    ['gallery', 'แกลเลอรีเกียรติบัตร', 'images'],
    ['mine', 'ผลงานของฉัน', 'user-check', null, 'teacher'],
    ['แฟ้มสะสมผลงาน'],
    ['people', 'รายบุคคล', 'id-card', 'people'],
    ['classes', 'ตามชั้นเรียน', 'school'],
    ['report', 'รายงานสรุป', 'file-lines', null, 'admin'],
    ['จัดการระบบ', 'admin'],
    ['admin/lookups', 'ข้อมูลพื้นฐาน', 'tags', null, 'admin'],
    ['admin/users', 'ผู้ใช้งาน', 'users-gear', null, 'admin'],
    ['admin/students', 'รายชื่อนักเรียน', 'user-graduate', null, 'admin'],
    ['admin/settings', 'ตั้งค่าระบบ', 'sliders', null, 'admin'],
    ['admin/data', 'นำเข้า / สำรองข้อมูล', 'database', null, 'admin'],
    ['admin/log', 'บันทึกการใช้งาน', 'clock-rotate-left', null, 'admin'],
  ];
  /** เมนูอยู่ด้านบน: จอใหญ่ = แถบเมนู + เมนูย่อยแบบเลื่อนลง · จอเล็ก = ปุ่ม ☰ เปิดแผงเมนูใต้แถบบน */
  const GROUPS = () => {
    const out = []; let g = null, skip = false;
    NAV.forEach(n => {
      if (n.length <= 2) { skip = n[1] && !A.can(n[1]); g = skip ? null : { label: n[0], items: [] }; if (g) out.push(g); return; }
      if (skip || !g || (n[4] && !A.can(n[4]))) return;
      g.items.push({ href: '#/' + n[0], key: n[3] || n[0], label: n[1], icon: n[2] });
    });
    return out.filter(x => x.items.length);
  };
  function shell() {
    const me = A.me, groups = GROUPS();
    const item = it => `<a href="${it.href}" class="nav-a" data-nav="${it.key}"><span class="ni"><i class="fa-solid fa-${it.icon}"></i></span>${it.label}</a>`;
    // กลุ่มแรก (ภาพรวม) แสดงเป็นปุ่มตรง ๆ ที่เหลือเป็นเมนูเลื่อนลง
    const top = groups.map((g, gi) => gi === 0
      ? g.items.map(it => `<a href="${it.href}" class="tn-a" data-nav="${it.key}"><i class="fa-solid fa-${it.icon}"></i>${it.label}</a>`).join('')
      : `<div class="dd" data-dd="${gi}"><button class="tn-a" type="button"><i class="fa-solid fa-${g.items[0].icon}"></i>${g.label}<i class="fa-solid fa-chevron-down xs" style="opacity:.6"></i></button><div class="dd-menu">${g.items.map(item).join('')}</div></div>`).join('');
    $('#app').innerHTML = `
      <header id="top"><div class="top-in">
        <button class="ibtn tn-burger" data-act="side" aria-label="เมนู"><i class="fa-solid fa-bars-staggered"></i></button>
        <a href="#/dash" class="tn-brand"><img src="assets/school_logo.png" alt=""><span class="tn-title"><b>ระบบเกียรติบัตรและผลงานรางวัล</b><small>${esc(A.settings.school || 'โรงเรียนเสาไห้ "วิมลวิทยานุกูล"')}</small></span></a>
        <nav id="tnav" aria-label="เมนูหลัก">${top}</nav>
        <div class="tn-tools">
          <button class="ibtn" data-act="cmdk" title="ค้นหาทุกอย่าง (Ctrl+K)" aria-label="ค้นหา"><i class="fa-solid fa-magnifying-glass"></i></button>
          ${A.canAdd() ? '<a href="#/add" class="btn btn-sm add-top" title="บันทึกผลงาน"><i class="fa-solid fa-circle-plus"></i><span>บันทึกผลงาน</span></a>' : ''}
          <button class="ibtn tn-hide-sm" data-act="mode" title="โหมดมืด/สว่าง"><i class="fa-solid fa-circle-half-stroke"></i></button>
          ${me ? `<div class="dd dd-r"><button type="button" class="tn-user" title="${esc(me.name)}"><span class="avatar" style="${avatarBg(me.name)};width:2.1rem;height:2.1rem;border-radius:.75rem">${esc(initials(me.name))}</span><i class="fa-solid fa-chevron-down xs muted tn-hide-sm"></i></button>
            <div class="dd-menu"><div class="p3" style="border-bottom:1px solid var(--border);margin-bottom:.3rem"><p class="b7 sm">${esc(me.name)}</p><p class="xs muted">${esc(ROLE_TH[me.role] || me.role)}</p></div>
            <a href="#/profile" class="nav-a"><span class="ni"><i class="fa-solid fa-user-gear"></i></span>โปรไฟล์ / รหัสผ่าน</a>
            <button class="nav-a" data-act="logout"><span class="ni"><i class="fa-solid fa-right-from-bracket"></i></span>ออกจากระบบ</button></div></div>`
          : '<a href="#/login" class="btn btn-ghost btn-sm" title="เข้าสู่ระบบ (ผู้ดูแล)"><i class="fa-solid fa-user-shield"></i><span class="tn-hide-sm">เข้าสู่ระบบ</span></a>'}
        </div>
      </div></header>
      <div id="mmenu"><div class="mm-in">${groups.map(g => `<p class="nav-lbl">${g.label}</p><div class="mm-grid">${g.items.map(item).join('')}</div>`).join('')}
        <div class="flex g2 mt3"><button class="btn btn-ghost btn-sm f1" data-act="mode"><i class="fa-solid fa-circle-half-stroke"></i> โหมดมืด/สว่าง</button></div></div></div>
      <main id="main"><div id="view"></div></main>
      <nav id="bnav">
        <a href="#/dash" data-b="dash"><i class="fa-solid fa-chart-pie"></i>ภาพรวม</a>
        <a href="#/list" data-b="list"><i class="fa-solid fa-magnifying-glass"></i>ค้นหา</a>
        ${A.canAdd() ? '<a href="#/add" data-b="add" class="fab-a" aria-label="เพิ่มเกียรติบัตร"><span class="fab"><i class="fa-solid fa-award"></i>เพิ่มเกียรติบัตร</span><b class="spk s1">✦</b><b class="spk s2">✦</b><b class="spk s3">✧</b><b class="spk s4">✦</b></a>' : '<a href="#/gallery" data-b="gallery"><i class="fa-solid fa-images"></i>แกลเลอรี</a>'}
        <a href="#/hall" data-b="hall"><i class="fa-solid fa-crown"></i>เกียรติยศ</a>
        <button data-act="side"><i class="fa-solid fa-grip"></i>เมนู</button>
      </nav>`;
    // เมนูเลื่อนลง: คลิกเปิด/ปิด (ใช้ได้ทั้งเมาส์และจอสัมผัส) + ชี้เมาส์ค้าง
    $$('#top .dd > button').forEach(b => { b.onclick = e => { const dd = b.parentElement, open = !dd.classList.contains('open'); $$('#top .dd.open').forEach(x => x.classList.remove('open')); dd.classList.toggle('open', open); e.stopPropagation(); }; });
  }
  document.addEventListener('click', e => { if (!e.target.closest('#top .dd-menu') || e.target.closest('a,button')) $$('#top .dd.open').forEach(x => x.classList.remove('open')); });
  function markNav(name) {
    const key = name.startsWith('admin') ? name : name === 'p' ? 'people' : name;
    $$('#top .tn-a, #top .nav-a, #mmenu .nav-a').forEach(a => a.classList.toggle('on', a.dataset.nav === key));
    $$('#top .dd').forEach(dd => { const b = $('button.tn-a', dd); if (b) b.classList.toggle('on', !!$('.nav-a.on', dd)); });
    $$('#bnav [data-b]').forEach(a => a.classList.toggle('on', a.dataset.b === name));
  }
  A.updateBadges = () => { };

  /* ---------- ค้นหาทุกอย่าง (Ctrl+K) ---------- */
  function cmdk() {
    if ($('.cmdk')) return;
    const m = A.modal({ cls: 'cmdk', body: '' });
    const md = $('.md', m.el); md.innerHTML = `<div class="flex ic" style="border-bottom:1px solid var(--border);padding-left:1.1rem"><i class="fa-solid fa-magnifying-glass muted"></i><input class="cmdk-in" placeholder="พิมพ์ชื่อผลงาน ชื่อนักเรียน ครู หรือเมนู..." autocomplete="off"><button class="ibtn" data-x style="margin-right:.5rem"><i class="fa-solid fa-xmark"></i></button></div><div data-res style="max-height:65vh;overflow-y:auto;padding:.4rem 0"></div>`;
    const inp = $('.cmdk-in', md), box = $('[data-res]', md);
    let items = [], sel = 0;
    const pages = NAV.filter(n => n.length > 2 && (!n[4] || A.can(n[4]))).map(n => ({ g: 'เมนู', icon: n[2], t: n[1], href: '#/' + n[0] }));
    if (A.canAdd()) pages.unshift({ g: 'เมนู', icon: 'circle-plus', t: 'บันทึกผลงาน', href: '#/add' });
    const draw = () => {
      const q = inp.value.trim().toLowerCase();
      items = [];
      if (!q) items = pages.slice(0, 8);
      else {
        items.push(...pages.filter(p => p.t.toLowerCase().includes(q)));
        const ppl = A.memo('allPeople', () => {
          const m = new Map();
          A.students.forEach(s => m.set('s:' + s.id, { key: 's:' + s.id, n: s.name, sub: s.cls }));
          A.staff.forEach(x => { const p = A.staffPerson(x); m.set(A.pkey(p), { key: A.pkey(p), n: x.n, sub: x.pos }); });
          A.peopleStats(A.recs).forEach(p => { if (!m.has(p.key)) m.set(p.key, { key: p.key, n: p.n, sub: p.c || '' }); });
          return [...m.values()];
        });
        const toks = q.split(/\s+/);
        ppl.filter(p => toks.every(t => (p.n + ' ' + p.sub).toLowerCase().includes(t))).slice(0, 8).forEach(p => items.push({ g: 'บุคคล', icon: p.key[0] === 's' ? 'user-graduate' : 'user-tie', t: p.n, sub: p.sub, href: '#/p/' + encodeURIComponent(p.key) }));
        A.filter({ q }).slice(0, 10).forEach(r => items.push({ g: 'ผลงาน', icon: A.lk(r.level_id).icon, c: A.lk(r.level_id).color, t: r.title, sub: `${A.lk(r.level_id).name} · ${fmtD(r.date)}`, href: '#/r/' + r.id }));
        items.push({ g: 'ค้นหา', icon: 'magnifying-glass', t: `ค้นหา "${inp.value.trim()}" ในผลงานทั้งหมด`, href: '#/list?q=' + encodeURIComponent(inp.value.trim()) });
      }
      sel = 0; let g = '';
      box.innerHTML = items.map((it, i) => (it.g !== g ? `<p class="nav-lbl" style="padding-left:1.1rem">${(g = it.g)}</p>` : '') + `<div class="cmdk-it ${i === sel ? 'sel' : ''}" data-i="${i}"><span class="lkico" style="background:${it.c || 'linear-gradient(135deg,var(--accent),#0ea5e9)'};width:1.9rem;height:1.9rem;font-size:.8rem"><i class="fa-solid fa-${it.icon}"></i></span><span class="f1" style="min-width:0"><p class="b6 sm trunc">${esc(it.t)}</p>${it.sub ? `<p class="xs muted trunc">${esc(it.sub)}</p>` : ''}</span></div>`).join('') || '<div class="empty">ไม่พบ</div>';
    };
    const go = i => { const it = items[i]; if (!it) return; m.close(); location.hash = it.href; };
    inp.oninput = debounce(draw, 120);
    inp.onkeydown = e => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); sel = (sel + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length; $$('.cmdk-it', box).forEach((el, i) => el.classList.toggle('sel', i === sel)); $$('.cmdk-it', box)[sel]?.scrollIntoView({ block: 'nearest' }); }
      if (e.key === 'Enter') go(sel);
      if (e.key === 'Escape') m.close();
    };
    box.onclick = e => { const it = e.target.closest('[data-i]'); if (it) go(+it.dataset.i); };
    draw(); setTimeout(() => inp.focus(), 30);
  }

  /* ================================================================ */
  /* เราเตอร์                                                           */
  /* ================================================================ */
  A.page = (name, fn) => { A.pages[name] = fn; };
  A.route = () => {
    const h = location.hash.replace(/^#\/?/, '') || 'dash';
    const [path, qs] = h.split('?');
    const parts = path.split('/').map(decodeURIComponent);
    let name = parts[0], args = parts.slice(1);
    if (name === 'admin') { name = 'admin/' + (args[0] || 'settings'); args = args.slice(1); }
    return { name, args, q: new URLSearchParams(qs || '') };
  };
  A.setQuery = (obj, replace) => {
    const r = A.route(), q = new URLSearchParams();
    Object.keys(obj).forEach(k => { if (obj[k] !== '' && obj[k] != null && obj[k] !== false) q.set(k, obj[k]); });
    const base = location.hash.split('?')[0] || '#/' + r.name;
    const s = q.toString(), url = base + (s ? '?' + s : '');
    A._silent = true;
    if (replace) history.replaceState(null, '', url); else location.hash = url;
    setTimeout(() => { A._silent = false; }, 0);
  };
  let lastName = '';
  A.render = async (soft) => {
    if (!$('#view')) return;
    const r = A.route(), fn = A.pages[r.name] || A.pages.dash;
    markNav(r.name); document.body.classList.remove('mm-open');
    // หน้าใหม่ทุกครั้ง (ตัวดักเหตุการณ์ของหน้าเก่าหายไปพร้อมกัน)
    const view = document.createElement('div'); $('#view').replaceChildren(view);
    const keepScroll = soft || r.name === lastName;
    const y = scrollY;
    if (r.name !== lastName) A.guard = null;
    lastName = r.name;
    try { await fn(view, r.args, r.q, soft); }
    catch (e) { console.error(e); view.innerHTML = `<div class="card empty"><i class="fa-solid fa-triangle-exclamation"></i>เกิดข้อผิดพลาด: ${esc(e.message)}</div>`; }
    if (keepScroll) scrollTo(0, y); else scrollTo(0, 0);
    A.updateBadges();
  };
  let prevHash = location.hash;
  window.addEventListener('hashchange', () => {
    if (A._silent) { prevHash = location.hash; return; }
    if (A.guard && !A.guard()) {
      if (!confirm('ข้อมูลที่กรอกยังไม่ได้บันทึก ต้องการออกจากหน้านี้หรือไม่?')) { A._silent = true; history.replaceState(null, '', prevHash); setTimeout(() => { A._silent = false; }, 0); return; }
      A.guard = null;
    }
    prevHash = location.hash;
    $$('.ov').forEach(o => o._close ? o._close() : o.remove());
    A.render();
  });
  window.addEventListener('beforeunload', e => { if (A.guard && !A.guard()) { e.preventDefault(); e.returnValue = ''; } });

  /* ---------- คลิกทั่วไป ---------- */
  document.addEventListener('click', e => {
    const el = e.target.closest('[data-act]'); if (!el) return;
    const act = el.dataset.act;
    if (act === 'side') document.body.classList.toggle('mm-open');
    else if (act === 'mode') { const d = document.documentElement.classList.toggle('dark'); try { localStorage.setItem('cert2_mode', d ? 'dark' : 'light'); } catch (x) { } if (A.onTheme) A.onTheme(); }
    else if (act === 'logout') A.confirm('ต้องการออกจากระบบหรือไม่?', { ok: 'ออกจากระบบ' }).then(ok => { if (ok) { A.api('logout').catch(() => { }); A.logout(); } });
    else if (act === 'cmdk') cmdk();
  });
  document.addEventListener('click', e => { if (e.target.id === 'mmenu') document.body.classList.remove('mm-open'); });
  document.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && $('#view')) { e.preventDefault(); cmdk(); }
    if (e.key === 'Escape') { const ov = $$('.ov').pop(); if (ov && ov._close) ov._close(); }
  });

  /* ================================================================ */
  /* เข้าสู่ระบบ                                                         */
  /* ================================================================ */
  A.page('login', view => {
    if (A.me) { view.innerHTML = `<div class="card">${'<div class="empty"><i class="fa-solid fa-circle-check"></i>เข้าสู่ระบบแล้ว</div>'}</div>`; return; }
    view.innerHTML = `<div class="flex jc" style="padding:2vh 0">
      <form class="card login-card fade-in" id="lf" autocomplete="on">
        <div class="center"><img src="assets/school_logo.png" alt="" style="height:4.5rem"><h1 class="xl b8 mt3">เข้าสู่ระบบ</h1><p class="sm muted b6 mt1">สำหรับผู้ดูแลระบบ และครูที่ต้องการแก้ไข/ลบผลงานของตัวเอง</p></div>
        <div class="info sm mt4"><i class="fa-solid fa-circle-info"></i> ดูข้อมูล ค้นหา และบันทึกผลงาน ใช้ได้เลยโดยไม่ต้องเข้าสู่ระบบ</div>
        <div class="mt4"><label class="lbl" for="lu">ชื่อผู้ใช้</label><input id="lu" class="inp" name="username" autocomplete="username" required autocapitalize="off" spellcheck="false"></div>
        <div class="mt3"><label class="lbl" for="lp">รหัสผ่าน</label><div class="rel"><input id="lp" type="password" class="inp" name="password" autocomplete="current-password" required style="padding-right:2.8rem"><button type="button" class="ibtn" id="eye" style="position:absolute;right:.2rem;top:50%;transform:translateY(-50%)" aria-label="แสดงรหัสผ่าน"><i class="fa-regular fa-eye"></i></button></div></div>
        <label class="flex ic g2 mt3 sm b6"><input type="checkbox" class="chk" id="lr" checked> จดจำการเข้าสู่ระบบ 30 วัน</label>
        <button class="btn btn-primary btn-lg w100 mt4" id="lb-btn"><i class="fa-solid fa-right-to-bracket"></i> เข้าสู่ระบบ</button>
        <p class="xs muted center mt4">ใช้ชื่อผู้ใช้และรหัสผ่านเดียวกับระบบงานอื่นของโรงเรียน (หน้าเว็บรวม)</p>
      </form></div>`;
    $('#eye', view).onclick = () => { const p = $('#lp', view); p.type = p.type === 'password' ? 'text' : 'password'; };
    $('#lf', view).onsubmit = async e => {
      e.preventDefault();
      const u = $('#lu', view).value.trim(), pw = $('#lp', view).value, btn = $('#lb-btn', view), remember = $('#lr', view).checked;
      btn.disabled = true; btn.innerHTML = '<span class="spin s" style="border-color:rgba(255,255,255,.4);border-top-color:#fff"></span> กำลังตรวจสอบ...';
      try {
        const s = await A.api('salt', { u });
        const k = await A.deriveKey(pw, s.salt, s.iter);
        const r = await A.api('login', { u, k, remember });
        A.token = r.token;
        if (remember) LS.set('cert2_t', r.token); else { LS.del('cert2_t'); sessionStorage.setItem('cert2_t', r.token); }
        A.me = r.me; LS.set('cert2_me', r.me); A.weak = r.weak;
        A.uv = 0; A.ver++; // โหลดรายชื่อผู้ใช้ใหม่ตามสิทธิ์
        try { await A.refresh(); } catch (x) { }
        shell(); location.hash = '#/dash';
        toast('ยินดีต้อนรับ ' + r.me.name);
      } catch (err) {
        toast(err.message, 'err'); btn.disabled = false; btn.innerHTML = '<i class="fa-solid fa-right-to-bracket"></i> เข้าสู่ระบบ';
      }
    };
    setTimeout(() => { const el = $('#lu', view); if (el) el.focus(); }, 50);
  });

  /** ออกจากระบบ → กลับเป็นโหมดผู้เยี่ยมชม (ยังดู/บันทึกผลงานได้) */
  A.logout = (silent) => {
    A.token = ''; A.me = null; A.weak = false; A.uv = 0; A.ver++;
    LS.del('cert2_t'); LS.del('cert2_me'); try { sessionStorage.removeItem('cert2_t'); } catch (e) { }
    $$('.ov').forEach(o => o.remove()); document.body.style.overflow = '';
    A.guard = null; shell();
    if (/^#\/(admin|profile|mine|edit)/.test(location.hash)) location.hash = '#/dash'; else A.render();
    bgRefresh();
    if (!silent) toast('ออกจากระบบแล้ว', 'info');
  };

  A.start = async () => {
    A.token = LS.get('cert2_t', '') || (() => { try { return sessionStorage.getItem('cert2_t') || ''; } catch (e) { return ''; } })();
    A.me = A.token ? LS.get('cert2_me', null) : null;
    const hasCache = loadCache();
    try {
      if (!hasCache) {
        $('#app').innerHTML = `<div class="login-wrap"><div class="center"><img src="assets/school_logo.png" alt="" style="height:4.5rem"><div class="spin" style="margin:1rem auto 0"></div><p class="b7 muted mt3">กำลังโหลดข้อมูล...</p></div></div>`;
        await A.refresh(true);
      }
      shell();
      if (!location.hash || location.hash === '#/') history.replaceState(null, '', '#/dash');
      prevHash = location.hash;
      await A.render();
      if (hasCache) bgRefresh();
    } catch (e) {
      if (e.loggedOut) return; // โทเคนหมดอายุ → A.logout แสดงหน้าแล้ว
      if (A.cols.length) { shell(); await A.render(); toast('ออฟไลน์: แสดงข้อมูลที่บันทึกไว้ในเครื่อง', 'info'); }
      else { $('#app').innerHTML = `<div class="login-wrap"><div class="card login-card center"><i class="fa-solid fa-wifi xxl muted"></i><p class="b7 mt3">${esc(e.message)}</p><button class="btn btn-primary mt4" onclick="location.reload()">ลองใหม่</button></div></div>`; }
    }
    // ตรวจข้อมูลใหม่ทุก 3 นาทีขณะเปิดหน้าเว็บอยู่ (คำขอเล็กมาก ถ้าไม่มีอะไรเปลี่ยน)
    setInterval(() => { if (document.visibilityState === 'visible' && Date.now() - lastRefresh > 170e3) bgRefresh(); }, 60e3);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && Date.now() - lastRefresh > 60e3) bgRefresh(); });
    if ('serviceWorker' in navigator && !CFG.FILE_BASE) navigator.serviceWorker.register('sw.js').catch(() => { });
  };
})();
