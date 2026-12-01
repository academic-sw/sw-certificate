/**
 * ระบบบันทึกเกียรติบัตรและผลงานรางวัล — โรงเรียนเสาไห้ "วิมลวิทยานุกูล"
 * ส่วนหลังบ้าน (Google Apps Script) — หน้าเว็บอยู่ที่ GitHub Pages
 * =====================================================================
 *  - ข้อมูล: Google Sheet (สร้างอัตโนมัติตอนรัน setup) แท็บ awards / users / students / files
 *  - ไฟล์: Google Drive โฟลเดอร์ ROOT_FOLDER_ID → <หมวด>/<ปีการศึกษา>/ (ไฟล์ที่อัปโหลดแต่ยังไม่บันทึกอยู่ใน _ไฟล์รอบันทึก)
 *  - ผู้ใช้: ทะเบียนกลาง (หน้าเว็บรวม) GET {PORTAL_URL}/api/sync/users — รหัสผ่านเดียวกับทุกระบบ
 *  - นักเรียน: ระบบประเมินสมรรถนะ GET {COMPETENCY_URL}/api/sync/students
 *    (ทั้งสองต้องใช้ Script property SYNC_KEY ค่าเดียวกับ sw-academic / swcompetency)
 *
 *  หน้าเว็บเรียก: POST (Content-Type: text/plain) body = {"p": "/api/...", "m": "GET|POST|PUT|DELETE", "b": {...}, "t": "token"}
 *  ตอบกลับ: {"ok": true, "data": ...} หรือ {"ok": false, "status": 401, "error": "ข้อความ"}
 *
 *  ประหยัดเวลาทำงาน: ข้อมูลผลงานทั้งหมดเก็บเป็น "สำเนาสรุป" ใน CacheService (อ่านชีตครั้งเดียวหลังมีการแก้ไข)
 *  เบราว์เซอร์ขอเฉพาะรายการที่ seq ใหม่กว่าที่ตัวเองมี และเก็บไว้ใน IndexedDB
 *
 *  ติดตั้ง: ดู README.md (วางโค้ด → ตั้ง SYNC_KEY → รัน setup → รัน importLegacy → Deploy)
 */

const CONF = {
  ROOT_FOLDER_ID: '1FfVF6kkZgN6M5mdkL1FuHchUCbpPdqTy',
  LEGACY_SHEET_ID: '1DT9Yu63e5C20H4DLf1Fhz-BrA9x6X7zo2MLu5ybJi78',
  LEGACY_TAB: 'certificates',
  PORTAL_URL: 'https://sw-academic.sw-informationvichakarn.workers.dev',
  COMPETENCY_URL: 'https://swcompetency.chatsudahngokchai.workers.dev',
  DB_NAME: 'ฐานข้อมูล - ระบบบันทึกเกียรติบัตรและผลงานรางวัล',
  PENDING_FOLDER: '_ไฟล์รอบันทึก (ลบอัตโนมัติถ้าไม่ได้บันทึก)',
  MAX_FILE: 12 * 1024 * 1024,
};
const PW_ITER = 10000;
const SHEETS = {
  awards: ['id', 'seq', 'deleted', 'deleted_at', 'title', 'category', 'level', 'result', 'organizer', 'venue', 'date', 'year', 'sem', 'target', 'group_id', 'note', 'link',
    'people', 'files', 'cover', 'verified', 'verified_by', 'pinned', 'created_by', 'created_name', 'updated_name', 'created_at', 'updated_at'],
  users: ['id', 'username', 'password_hash', 'full_name', 'role', 'position', 'active', 'updated_at'],
  students: ['id', 'cls', 'no', 'name'],
  files: ['id', 'award_id', 'name', 'type', 'size', 'w', 'h', 'folder', 'created_by', 'created_at'],
};
const NUM_COLS = { seq: 1, deleted: 1, year: 1, sem: 1, verified: 1, pinned: 1, size: 1, w: 1, h: 1, no: 1, active: 1 };

const DEFAULT_CFG = {
  schoolName: 'โรงเรียนเสาไห้ "วิมลวิทยานุกูล"',
  systemTitle: 'ระบบบันทึกเกียรติบัตรและผลงานรางวัล',
  curYear: 2569, curSem: 2,
  theme: 'emerald',
  publicView: true,          // ผู้ชมทั่วไปดูแดชบอร์ด / ค้นหา / รายละเอียดผลงานได้โดยไม่ต้องเข้าสู่ระบบ
  publicVerifiedOnly: true,  // ผู้ชมทั่วไปเห็นเฉพาะผลงานที่ "ตรวจสอบแล้ว"
  publicHideSurname: false,  // ผู้ชมทั่วไปเห็นนามสกุลนักเรียนแค่ตัวอักษรแรก
  publicStats: true,
  teacherEditAll: false,
  managers: [],
  categories: [
    ['ac', 'วิชาการ', '#2563eb', 'fa-book-open'], ['sci', 'วิทยาศาสตร์และเทคโนโลยี', '#0891b2', 'fa-flask'],
    ['lang', 'ภาษาและวรรณกรรม', '#7c3aed', 'fa-language'], ['art', 'ศิลปะ ดนตรี นาฏศิลป์', '#db2777', 'fa-palette'],
    ['sport', 'กีฬาและนันทนาการ', '#ea580c', 'fa-medal'], ['moral', 'คุณธรรม จริยธรรม', '#059669', 'fa-hand-holding-heart'],
    ['vol', 'จิตอาสา / บำเพ็ญประโยชน์', '#16a34a', 'fa-hands-helping'], ['scout', 'ลูกเสือ เนตรนารี ยุวกาชาด', '#65a30d', 'fa-campground'],
    ['job', 'การงานอาชีพ / ทักษะอาชีพ', '#ca8a04', 'fa-screwdriver-wrench'], ['inno', 'นวัตกรรม / สิ่งประดิษฐ์ / หุ่นยนต์', '#4f46e5', 'fa-lightbulb'],
    ['pro', 'ผลงานครูและบุคลากร', '#0f766e', 'fa-chalkboard-user'], ['other', 'อื่น ๆ', '#64748b', 'fa-star'],
  ].map(x => ({ id: x[0], name: x[1], color: x[2], icon: x[3] })),
  levels: [
    ['l1', 'ระดับโรงเรียน', 1, '#64748b'], ['l2', 'ระดับกลุ่มโรงเรียน / อำเภอ', 2, '#0d9488'], ['l3', 'ระดับเขตพื้นที่การศึกษา', 3, '#0284c7'],
    ['l4', 'ระดับจังหวัด', 4, '#7c3aed'], ['l5', 'ระดับภาค', 5, '#db2777'], ['l6', 'ระดับชาติ', 6, '#ea580c'], ['l7', 'ระดับนานาชาติ', 7, '#dc2626'],
  ].map(x => ({ id: x[0], name: x[1], w: x[2], color: x[3] })),
  results: [
    ['r1', 'ชนะเลิศ', 1], ['r2', 'รองชนะเลิศอันดับ 1', 2], ['r3', 'รองชนะเลิศอันดับ 2', 3], ['r4', 'ชมเชย', 4],
    ['g', 'เหรียญทอง', 1], ['s', 'เหรียญเงิน', 2], ['b', 'เหรียญทองแดง', 3],
    ['p', 'เข้าร่วม / ผ่านเกณฑ์', 5], ['h', 'ได้รับยกย่อง / เชิดชูเกียรติ', 1], ['o', 'อื่น ๆ', 5],
  ].map(x => ({ id: x[0], name: x[1], tier: x[2] })),
};
const DEFAULT_GROUPS = ['ภาษาไทย', 'คณิตศาสตร์', 'วิทยาศาสตร์และเทคโนโลยี', 'สังคมศึกษา ศาสนาและวัฒนธรรม', 'สุขศึกษาและพลศึกษา', 'ศิลปะ', 'การงานอาชีพ', 'ภาษาต่างประเทศ', 'กิจกรรมพัฒนาผู้เรียน', 'งานแนะแนว', 'ฝ่ายบริหาร'];

/* ===================================================================== */
/* ตัวช่วยพื้นฐาน                                                          */
/* ===================================================================== */
function HttpError(status, message) { const e = new Error(message); e.httpStatus = status; return e; }
function fail(status, msg) { throw HttpError(status, msg); }
const str = (v, max) => (v == null ? '' : String(v)).trim().slice(0, max || 500);
const int = (v, d) => { const n = parseInt(v, 10); return isFinite(n) ? n : (d || 0); };
const nowISO = () => new Date().toISOString();
const parseJ = (v, d) => { try { const x = JSON.parse(v); return x == null ? d : x; } catch (e) { return d; } };
const chunk = (a, n) => { const o = []; for (let i = 0; i < a.length; i += n) o.push(a.slice(i, i + n)); return o; };
const PROPS = () => PropertiesService.getScriptProperties();
const CACHE = () => CacheService.getScriptCache();
function prop(k, d) { const v = PROPS().getProperty(k); return v == null ? d : v; }
function setProp(k, v) { PROPS().setProperty(k, String(v)); }
const ID_RE = /^[A-Za-z0-9_-]{6,80}$/;
function rid(n) { const a = 'abcdefghijkmnpqrstuvwxyz23456789'; let s = ''; for (let i = 0; i < (n || 12); i++) s += a[Math.floor(Math.random() * a.length)]; return s; }
const b64 = bytes => Utilities.base64Encode(bytes);
const b64url = bytes => Utilities.base64EncodeWebSafe(bytes).replace(/=+$/, '');
const sha256b64 = bytes => b64(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, bytes));
const PREFIX_RE = /^(เด็กชาย|เด็กหญิง|ด\.ช\.|ด\.ญ\.|ดช\.|ดญ\.|นางสาว|น\.ส\.|นาย|นาง|ดร\.|ว่าที่ร้อยตรี|ว่าที่ ร\.ต\.)\s*/;
const bareName = n => String(n || '').trim().replace(PREFIX_RE, '');
const normName = n => bareName(n).replace(/\s+/g, '').toLowerCase();

/** เก็บข้อความยาว ๆ ใน CacheService (ค่าละไม่เกิน 100KB) แบ่งเป็นก้อน */
function cachePutBig(key, text, ttl) {
  const parts = []; // ตัวอักษรไทย 3 ไบต์ → ก้อนละ 25,000 ตัว ≤ 75KB
  for (let i = 0; i < text.length; i += 25000) parts.push(text.slice(i, i + 25000));
  if (!parts.length) parts.push('');
  const obj = {}; parts.forEach((p, i) => { obj[key + ':' + i] = p; });
  obj[key] = String(parts.length);
  for (const c of chunk(Object.keys(obj), 50)) { const o = {}; c.forEach(k => { o[k] = obj[k]; }); CACHE().putAll(o, ttl || 21600); }
}
function cacheGetBig(key) {
  const n = int(CACHE().get(key), -1);
  if (n < 0) return null;
  const keys = []; for (let i = 0; i < n; i++) keys.push(key + ':' + i);
  const got = CACHE().getAll(keys);
  if (keys.some(k => got[k] == null)) return null;
  return keys.map(k => got[k]).join('');
}

/* ===================================================================== */
/* Google Sheet (ฐานข้อมูล)                                                */
/* ===================================================================== */
let SS_ = null;
function ss_() {
  if (SS_) return SS_;
  const id = prop('DB_ID', '');
  if (id) SS_ = SpreadsheetApp.openById(id);
  else { try { SS_ = SpreadsheetApp.getActiveSpreadsheet(); } catch (e) { SS_ = null; } }
  if (!SS_) fail(500, 'ยังไม่ได้ติดตั้งระบบ — เปิด Apps Script แล้วรันฟังก์ชัน setup ก่อน');
  return SS_;
}
function sheet_(name) {
  const ss = ss_();
  let sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    const cols = SHEETS[name];
    sh.getRange(1, 1, Math.max(sh.getMaxRows(), 1000), cols.length).setNumberFormat('@'); // เก็บเป็นข้อความ (กัน Sheet แปลงวันที่/ตัวเลขเอง)
    sh.getRange(1, 1, 1, cols.length).setValues([cols]).setFontWeight('bold').setBackground('#d1fae5');
    sh.setFrozenRows(1);
  }
  return sh;
}
function cellOut_(k, v) {
  if (v instanceof Date) return k === 'date' ? Utilities.formatDate(v, 'Asia/Bangkok', 'yyyy-MM-dd') : v.toISOString();
  if (NUM_COLS[k]) return v === '' || v == null ? 0 : Number(v);
  return v == null ? '' : String(v);
}
/** อ่านทั้งแท็บ → [{คอลัมน์: ค่า, _row: เลขแถว}] */
function readAll_(name) {
  const sh = sheet_(name), last = sh.getLastRow(), cols = SHEETS[name];
  if (last < 2) return [];
  const vals = sh.getRange(2, 1, last - 1, cols.length).getValues();
  const out = [];
  vals.forEach((r, i) => {
    if (r[0] === '' || r[0] == null) return;
    const o = { _row: i + 2 };
    cols.forEach((c, j) => { o[c] = cellOut_(c, r[j]); });
    out.push(o);
  });
  return out;
}
const rowOf_ = (name, o) => SHEETS[name].map(c => (o[c] == null ? '' : typeof o[c] === 'object' ? JSON.stringify(o[c]) : String(o[c])));
/** เขียน/เพิ่มหลายแถวทีเดียว: rows = [{...obj, _row?}] */
function writeRows_(name, rows) {
  if (!rows.length) return;
  const sh = sheet_(name), cols = SHEETS[name];
  let next = Math.max(sh.getLastRow(), 1) + 1;
  const fresh = [];
  rows.forEach(o => { if (o._row) sh.getRange(o._row, 1, 1, cols.length).setValues([rowOf_(name, o)]); else fresh.push(o); });
  if (fresh.length) {
    sh.getRange(next, 1, fresh.length, cols.length).setNumberFormat('@').setValues(fresh.map(o => rowOf_(name, o)));
    fresh.forEach((o, i) => { o._row = next + i; });
  }
}
function findRow_(name, id) {
  const sh = sheet_(name), last = sh.getLastRow();
  if (last < 2) return 0;
  const ids = sh.getRange(2, 1, last - 1, 1).getValues();
  for (let i = 0; i < ids.length; i++) if (String(ids[i][0]) === String(id)) return i + 2;
  return 0;
}
function withLock_(fn) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) fail(503, 'ระบบกำลังบันทึกข้อมูลของผู้ใช้อื่น กรุณาลองใหม่อีกครั้ง');
  try { return fn(); } finally { lock.releaseLock(); }
}

/* ===================================================================== */
/* ตั้งค่า / กลุ่มสาระ / ชั้นเรียน (เก็บใน Script properties)                */
/* ===================================================================== */
function getCfg_() { return Object.assign({}, DEFAULT_CFG, parseJ(prop('cfg', '{}'), {})); }
function getGroups_() {
  let g = parseJ(prop('groups', ''), null);
  if (!g) { g = DEFAULT_GROUPS.map((name, i) => ({ id: i + 1, name })); setProp('groups', JSON.stringify(g)); setProp('groupSeq', g.length); }
  return g;
}
const seq_ = () => int(prop('seq', '0'), 0);
const cfgVer_ = () => int(prop('cfgVer', '1'), 1);
const bumpCfg_ = () => setProp('cfgVer', cfgVer_() + 1);

/* ===================================================================== */
/* ผลงาน: สำเนาสรุปใน Cache                                                */
/* ===================================================================== */
const AW_KEY = 'snap';
function awardOut_(r) {
  const a = {};
  SHEETS.awards.forEach(c => { a[c] = r[c]; });
  a.people = parseJ(r.people, []); a.files = parseJ(r.files, []);
  a.group_id = r.group_id === '' ? null : int(r.group_id, 0) || null;
  a.created_by = r.created_by;
  return a;
}
/** ผลงานทั้งหมด (จาก Cache ถ้าเลข seq ตรงกัน ไม่เช่นนั้นอ่านชีตแล้วเก็บ Cache ใหม่) */
function snapshot_() {
  const seq = seq_();
  const meta = parseJ(CACHE().get(AW_KEY + 'meta'), null);
  if (meta && meta.seq === seq) { const t = cacheGetBig(AW_KEY + seq); if (t) return JSON.parse(t); }
  const list = readAll_('awards').map(awardOut_);
  saveSnap_(list, seq);
  return list;
}
function saveSnap_(list, seq) {
  try { cachePutBig(AW_KEY + seq, JSON.stringify(list)); CACHE().put(AW_KEY + 'meta', JSON.stringify({ seq }), 21600); }
  catch (e) { console.warn('cache', e); }
}
/** บันทึกผลงาน (ต้องอยู่ใน withLock_) — อัปเดตชีต + seq + สำเนาสรุปใน Cache */
function saveAwards_(awards) {
  const seq0 = seq_();
  let cached = null;
  const meta = parseJ(CACHE().get(AW_KEY + 'meta'), null);
  if (meta && meta.seq === seq0) { const t = cacheGetBig(AW_KEY + seq0); if (t) cached = JSON.parse(t); }
  let seq = seq0;
  const rows = awards.map(a => {
    a.seq = ++seq;
    if (!a._row) a._row = findRow_('awards', a.id) || undefined;
    return a;
  });
  writeRows_('awards', rows);
  setProp('seq', seq);
  if (cached) {
    const map = new Map(cached.map(x => [x.id, x]));
    awards.forEach(a => { const o = awardOut_(Object.assign({}, a, { people: JSON.stringify(a.people), files: JSON.stringify(a.files) })); map.set(a.id, o); });
    saveSnap_([...map.values()], seq);
  }
  return seq;
}
function getAward_(id) {
  const row = findRow_('awards', id);
  if (!row) return null;
  const sh = sheet_('awards'), cols = SHEETS.awards, v = sh.getRange(row, 1, 1, cols.length).getValues()[0];
  const o = { _row: row }; cols.forEach((c, j) => { o[c] = cellOut_(c, v[j]); });
  const a = awardOut_(o); a._row = row;
  return a;
}

/* ===================================================================== */
/* ผู้ใช้งาน (ทะเบียนกลาง) + โทเคนเข้าสู่ระบบ                                  */
/* ===================================================================== */
function users_() {
  const c = cacheGetBig('users');
  if (c) return JSON.parse(c);
  const list = readAll_('users').map(u => { delete u._row; return u; });
  cachePutBig('users', JSON.stringify(list), 3600);
  return list;
}
const adminNames_ = () => prop('ADMIN_USERS', '').split(/[,\s]+/).filter(Boolean).map(s => s.toLowerCase());
const isAdmin_ = u => !!u && (u.role === 'admin' || adminNames_().indexOf(String(u.username).toLowerCase()) >= 0);
const isManager_ = (u, cfg) => !!u && (isAdmin_(u) || (cfg.managers || []).map(String).indexOf(String(u.id)) >= 0);
function publicUser_(u, cfg) {
  return { id: u.id, username: u.username, full_name: u.full_name, role: isAdmin_(u) ? 'admin' : u.role, position: u.position || 'ครู', group_id: null, source: 'portal',
    advisor_classes: '', isAdmin: isAdmin_(u), isManager: isManager_(u, cfg), viewas: null };
}
function secret_() {
  let s = prop('TOKEN_SECRET', '');
  if (!s) { s = Utilities.getUuid() + Utilities.getUuid(); setProp('TOKEN_SECRET', s); }
  return s;
}
function signToken_(payload) {
  const body = b64url(Utilities.newBlob(JSON.stringify(payload)).getBytes());
  return body + '.' + b64url(Utilities.computeHmacSha256Signature(body, secret_()));
}
function readToken_(t) {
  const m = /^([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)$/.exec(String(t || ''));
  if (!m) return null;
  if (b64url(Utilities.computeHmacSha256Signature(m[1], secret_())) !== m[2]) return null;
  const pad = m[1] + '==='.slice((m[1].length + 3) % 4);
  const p = parseJ(Utilities.newBlob(Utilities.base64DecodeWebSafe(pad)).getDataAsString(), null);
  if (!p || p.e < Date.now()) return null;
  return p;
}
/** ลายนิ้วมือรหัสผ่าน — เปลี่ยนรหัสผ่านแล้วโทเคนเก่าใช้ไม่ได้ */
const fp_ = hash => String(hash || '').slice(-12);
function currentUser_(token) {
  const p = readToken_(token);
  if (!p) return null;
  const u = users_().find(x => String(x.id) === String(p.u));
  if (!u || !Number(u.active) || fp_(u.password_hash) !== p.h) return null;
  return u;
}
function verifyKey_(key, stored) {
  if (!/^[A-Za-z0-9+/]{43}=$/.test(key || '')) return false;
  const parts = String(stored || '').split('$');
  return parts[0] === 'pbkdf2s' && sha256b64(Utilities.base64Decode(key)) === parts[3];
}
function fakeSalt_(name) { return b64(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, 'cert-salt:' + String(name).toLowerCase()).slice(0, 16)); }

/** ดึงรายชื่อผู้ใช้จากหน้าเว็บรวม (ทุก 15 นาที / ปุ่มซิงค์) */
function syncUsers() {
  const key = prop('SYNC_KEY', '');
  if (!key) return { ok: false, error: 'ยังไม่ได้ตั้ง Script property SYNC_KEY' };
  const r = UrlFetchApp.fetch(CONF.PORTAL_URL + '/api/sync/users', { headers: { 'X-Sync-Key': key }, muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) return { ok: false, error: 'หน้าเว็บรวมตอบกลับ ' + r.getResponseCode() };
  const j = parseJ(r.getContentText(), {});
  if (!Array.isArray(j.users) || !j.users.length) return { ok: false, error: 'หน้าเว็บรวมยังไม่มีรายชื่อ' };
  const list = j.users.filter(u => u.id && u.username && /^pbkdf2s\$/.test(u.password_hash || '')).map(u => ({
    id: str(u.id, 80), username: str(u.username, 60), password_hash: str(u.password_hash, 200), full_name: str(u.full_name, 160) || u.username,
    role: u.role === 'admin' ? 'admin' : 'teacher', position: str(u.position, 160), active: 1, updated_at: str(u.updated_at, 40),
  }));
  return withLock_(() => {
    const old = readAll_('users');
    const visible = x => JSON.stringify(x.map(u => [u.id, u.username, u.full_name, u.role, u.position, u.active]));
    const sh = sheet_('users');
    if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, SHEETS.users.length).clearContent();
    writeRows_('users', list);
    CACHE().remove('users');
    const classes = (Array.isArray(j.classes) ? j.classes : []).slice().sort((a, b) => (a.sort || 0) - (b.sort || 0)).map(c => str(c.name, 40)).filter(Boolean);
    const clsChanged = JSON.stringify(classes) !== prop('classes', '[]');
    if (clsChanged) setProp('classes', JSON.stringify(classes));
    if (visible(old.map(u => { delete u._row; return u; })) !== visible(list) || clsChanged) bumpCfg_();
    setProp('usersAt', nowISO());
    return { ok: true, total: list.length, added: Math.max(0, list.length - old.length), updated: 0, disabled: 0 };
  });
}

/* ===================================================================== */
/* นักเรียน (ระบบประเมินสมรรถนะ)                                            */
/* ===================================================================== */
function students_() {
  const ver = prop('stuVer', '');
  if (!ver) return [];
  const c = cacheGetBig('stu' + ver);
  if (c) return JSON.parse(c);
  const rows = readAll_('students').map(s => [s.id, s.cls, s.no, s.name]);
  cachePutBig('stu' + ver, JSON.stringify(rows));
  return rows;
}
function saveStudents_(rows, ver) {
  withLock_(() => {
    const sh = sheet_('students');
    if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, SHEETS.students.length).clearContent();
    writeRows_('students', rows.map(r => ({ id: r[0], cls: r[1], no: r[2], name: r[3] })));
    setProp('stuVer', ver); setProp('stuAt', nowISO());
  });
}
function syncStudents(force) {
  const key = prop('SYNC_KEY', '');
  if (!key) return { ok: false, error: 'ยังไม่ได้ตั้ง Script property SYNC_KEY' };
  const cur = prop('stuVer', '');
  const useV = cur && !/^manual-/.test(cur) && force !== true;
  const r = UrlFetchApp.fetch(CONF.COMPETENCY_URL + '/api/sync/students' + (useV ? '?v=' + encodeURIComponent(cur) : ''), { headers: { 'X-Sync-Key': key }, muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) return { ok: false, error: 'ระบบประเมินสมรรถนะตอบกลับ ' + r.getResponseCode() };
  const j = parseJ(r.getContentText(), {});
  if (j.unchanged) return { ok: true, unchanged: true };
  if (!Array.isArray(j.students) || !j.students.length) return { ok: false, error: 'ระบบประเมินสมรรถนะยังไม่มีรายชื่อนักเรียน' };
  const rows = j.students.filter(x => x && x[0] && x[3]).map(x => [str(x[0], 60), str(x[1], 40), int(x[2], 0), str(x[3], 120)]);
  const ver = str(j.ver, 64) || rid(16);
  if (ver === cur) return { ok: true, unchanged: true };
  saveStudents_(rows, ver);
  return { ok: true, count: rows.length };
}

/* ===================================================================== */
/* Google Drive: โฟลเดอร์ตามหมวด / ปีการศึกษา                               */
/* ===================================================================== */
function root_() { return DriveApp.getFolderById(CONF.ROOT_FOLDER_ID); }
function folders_() { return parseJ(prop('folders', '{}'), {}); }
function folderById_(id) { try { return id ? DriveApp.getFolderById(id) : null; } catch (e) { return null; } }
function pendingFolder_() {
  const f = folders_();
  let d = folderById_(f._pending);
  if (!d) { d = root_().createFolder(CONF.PENDING_FOLDER); f._pending = d.getId(); setProp('folders', JSON.stringify(f)); }
  return d;
}
function catFolder_(catId) {
  const f = folders_(), cat = getCfg_().categories.find(c => c.id === catId) || { id: catId, name: 'อื่น ๆ' };
  let d = folderById_(f['c:' + catId]);
  if (!d) { d = root_().createFolder(cat.name); f['c:' + catId] = d.getId(); setProp('folders', JSON.stringify(f)); }
  return d;
}
function catYearFolder_(catId, year) {
  const f = folders_(), k = 'y:' + catId + ':' + year;
  let d = folderById_(f[k]);
  if (!d) { d = catFolder_(catId).createFolder('ปีการศึกษา ' + year); const f2 = folders_(); f2[k] = d.getId(); setProp('folders', JSON.stringify(f2)); }
  return d;
}
function share_(file) { try { file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); return true; } catch (e) { console.warn('share', e); return false; } }
const safeName_ = s => String(s || '').replace(/[\\/:*?"<>|#\n\r]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 90);
/** ย้ายไฟล์ของผลงานไปโฟลเดอร์ <หมวด>/<ปีการศึกษา> และตั้งชื่อไฟล์ให้อ่านง่าย */
function placeFiles_(a, fileRows) {
  const target = catYearFolder_(a.category, a.year), tid = target.getId();
  const owner = {}; a.people.forEach(p => (p.f || []).forEach(id => { owner[id] = p.n; }));
  const changed = [];
  a.files.forEach(f => {
    const row = fileRows[f.id];
    if (!row || (row.folder === tid && row.award_id === a.id)) return;
    try {
      const file = DriveApp.getFileById(f.id);
      if (row.folder !== tid) file.moveTo(target);
      const ext = (String(row.name).match(/\.[A-Za-z0-9]{2,5}$/) || [''])[0] || (/pdf/.test(row.type) ? '.pdf' : '');
      file.setName(safeName_(`${a.date} ${a.title} - ${owner[f.id] || (f.k === 'p' ? 'รูปภาพ' : 'เกียรติบัตร')}`) + ext);
    } catch (e) { console.warn('move', f.id, e); }
    row.folder = tid; row.award_id = a.id;
    changed.push(row);
  });
  if (changed.length) writeRows_('files', changed);
}
function trashFiles_(ids) {
  ids.forEach(id => { try { DriveApp.getFileById(id).setTrashed(true); } catch (e) { } });
  if (!ids.length) return;
  const set = new Set(ids), rows = readAll_('files').filter(r => set.has(r.id)).sort((a, b) => b._row - a._row);
  const sh = sheet_('files');
  rows.forEach(r => sh.deleteRow(r._row));
}
function fileMap_() { const m = {}; readAll_('files').forEach(r => { m[r.id] = r; }); return m; }

/* ===================================================================== */
/* ผลงาน: ตรวจข้อมูลจากฟอร์ม                                                */
/* ===================================================================== */
function cleanAward_(b, cfg) {
  const has = (list, id) => (cfg[list] || []).some(x => x.id === id);
  const title = str(b.title, 300);
  if (!title) fail(400, 'กรุณากรอกชื่อผลงาน / รายการแข่งขัน');
  const target = ['s', 't', 'o'].indexOf(b.target) >= 0 ? b.target : 's';
  const level = str(b.level, 20), category = str(b.category, 20), result = str(b.result, 20);
  if (!has('levels', level)) fail(400, 'กรุณาเลือกระดับของผลงาน');
  if (!has('categories', category)) fail(400, 'กรุณาเลือกประเภทผลงาน');
  if (result && !has('results', result)) fail(400, 'ผลรางวัลไม่ถูกต้อง');
  const date = /^\d{4}-\d{2}-\d{2}$/.test(b.date || '') ? b.date : '';
  if (!date) fail(400, 'กรุณาระบุวันที่ได้รับรางวัล');
  const year = int(b.year, 0), sem = int(b.sem, 0);
  if (year < 2400 || year > 2700 || [1, 2, 3].indexOf(sem) < 0) fail(400, 'ภาคเรียน/ปีการศึกษาไม่ถูกต้อง');
  const people = (Array.isArray(b.people) ? b.people : []).slice(0, 400).map(p => {
    const o = { k: ['s', 't', 'x'].indexOf(p.k) >= 0 ? p.k : 'x', id: str(p.id, 80), n: str(p.n, 160), c: str(p.c, 40), r: has('results', p.r) ? p.r : '', role: p.role === 'c' ? 'c' : 'w',
      f: (Array.isArray(p.f) ? p.f : []).filter(x => ID_RE.test(x)).slice(0, 20) };
    if (int(p.no, 0)) o.no = int(p.no, 0);
    if (str(p.note, 200)) o.note = str(p.note, 200);
    return o;
  }).filter(p => p.n);
  if (target !== 'o' && !people.some(p => p.role === 'w')) fail(400, 'กรุณาเพิ่มผู้ได้รับรางวัลอย่างน้อย 1 คน');
  const files = (Array.isArray(b.files) ? b.files : []).slice(0, 150).filter(f => f && ID_RE.test(f.id || '')).map(f => {
    const o = { id: f.id, k: ['c', 'p', 'd'].indexOf(f.k) >= 0 ? f.k : 'c' }; if (str(f.cap, 160)) o.cap = str(f.cap, 160); return o;
  });
  return {
    title, target, level, category, result, date, year, sem, link: /^https?:\/\//i.test(b.link || '') ? str(b.link, 500) : '',
    organizer: str(b.organizer, 300), venue: str(b.venue, 300), note: str(b.note, 3000),
    group_id: int(b.group_id, 0) || '', people, files, cover: ID_RE.test(b.cover || '') ? b.cover : '',
  };
}
/** ข้อมูลไฟล์จากชีต files (ไม่เชื่อขนาด/ชนิดจากเบราว์เซอร์) — เฉพาะไฟล์ของผลงานนี้ หรือที่ผู้ใช้อัปโหลดเองและยังไม่ผูก */
function attachFiles_(awardId, list, u, mgr, fmap) {
  return list.filter(f => { const m = fmap[f.id]; return m && (m.award_id === awardId || (!m.award_id && (String(m.created_by) === String(u.id) || mgr))); })
    .map(f => { const m = fmap[f.id]; const o = { id: f.id, n: m.name, t: m.type, s: m.size, w: m.w || 0, h: m.h || 0, th: 1, k: f.k }; if (f.cap) o.cap = f.cap; return o; });
}
const canEdit_ = (u, cfg, a) => isManager_(u, cfg) || String(a.created_by) === String(u.id) || !!cfg.teacherEditAll;

/* ===================================================================== */
/* ผู้ชมทั่วไป: ซ่อนข้อมูลตามตั้งค่า                                          */
/* ===================================================================== */
function maskName_(n) {
  const s = String(n || '').trim(), m = PREFIX_RE.exec(s), pre = m ? m[0] : '', parts = s.slice(pre.length).trim().split(/\s+/);
  return parts.length > 1 ? `${pre}${parts[0]} ${parts[1].charAt(0)}.` : s;
}
function forPublic_(a, cfg) {
  if (a.deleted || (cfg.publicVerifiedOnly && !a.verified)) return { id: a.id, seq: a.seq, deleted: 2 };
  if (!cfg.publicHideSurname) return a;
  const o = Object.assign({}, a);
  o.people = a.people.map(p => (p.k === 's' || (p.k === 'x' && a.target === 's') ? Object.assign({}, p, { n: maskName_(p.n) }) : p));
  return o;
}
function summary_(cfg) {
  const key = 'summary' + seq_() + (cfg.publicVerifiedOnly ? 'v' : '');
  const c = CACHE().get(key);
  if (c) return JSON.parse(c);
  const list = snapshot_().filter(a => !a.deleted && (!cfg.publicVerifiedOnly || a.verified));
  const stu = new Set(), tea = new Set(), levels = {};
  let files = 0;
  list.forEach(a => {
    files += a.files.length; levels[a.level] = (levels[a.level] || 0) + 1;
    a.people.forEach(p => { if (p.role === 'c') return; const k = p.k + ':' + (p.id || normName(p.n)); if (p.k === 's' || (p.k === 'x' && a.target === 's')) stu.add(k); else if (p.k === 't' || (p.k === 'x' && a.target === 't')) tea.add(k); });
  });
  const out = { awards: list.length, students: stu.size, teachers: tea.size, files, levels, at: nowISO() };
  CACHE().put(key, JSON.stringify(out), 21600);
  return out;
}

/* ===================================================================== */
/* ทางเข้า HTTP                                                            */
/* ===================================================================== */
function out_(obj) { return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON); }
function handle_(req) {
  try { return { ok: true, data: route_(req) }; }
  catch (err) {
    if (err.httpStatus) return { ok: false, status: err.httpStatus, error: err.message };
    console.error(err && err.stack || err);
    return { ok: false, status: 500, error: 'เกิดข้อผิดพลาดในระบบ: ' + (err && err.message || err) };
  }
}
function doPost(e) {
  const req = parseJ(e && e.postData && e.postData.contents, null);
  if (!req || !req.p) return out_({ ok: false, status: 400, error: 'ข้อมูลไม่ถูกต้อง' });
  return out_(handle_({ p: String(req.p), m: String(req.m || 'GET').toUpperCase(), b: req.b || {}, t: req.t || '' }));
}
function doGet(e) {
  const p = (e && e.parameter) || {};
  if (p.p) return out_(handle_({ p: String(p.p), m: 'GET', b: {}, t: p.t || '' }));
  return out_({ ok: true, data: { name: 'certificate-api', seq: seq_(), time: nowISO() } });
}

function route_(req) {
  const full = req.p, m = req.m, b = req.b || {};
  const qi = full.indexOf('?'), path = (qi >= 0 ? full.slice(0, qi) : full).replace(/\/+$/, '');
  const qs = {}; (qi >= 0 ? full.slice(qi + 1) : '').split('&').filter(Boolean).forEach(kv => { const i = kv.indexOf('='); qs[decodeURIComponent(i < 0 ? kv : kv.slice(0, i))] = decodeURIComponent((i < 0 ? '' : kv.slice(i + 1)).replace(/\+/g, ' ')); });
  const seg = path.split('/').slice(2);
  const cfg = getCfg_();

  /* ---------- สาธารณะ ---------- */
  if (path === '/api/public' && m === 'GET') {
    const brand = { schoolName: cfg.schoolName, systemTitle: cfg.systemTitle, curYear: cfg.curYear, curSem: cfg.curSem, theme: cfg.theme, levels: cfg.levels, publicView: !!cfg.publicView };
    return { brand, summary: cfg.publicStats || cfg.publicView ? summary_(cfg) : null };
  }
  if (path === '/api/auth/salt' && m === 'GET') {
    const name = str(qs.u, 60).toLowerCase();
    const u = users_().find(x => String(x.username).toLowerCase() === name && Number(x.active));
    const parts = u ? String(u.password_hash).split('$') : [];
    return u && parts[2] ? { salt: parts[2], iter: int(parts[1], PW_ITER) } : { salt: fakeSalt_(name), iter: PW_ITER };
  }
  if (path === '/api/auth/login' && m === 'POST') {
    const name = str(b.username, 60).toLowerCase(), fk = 'lf:' + name;
    const fails = int(CACHE().get(fk), 0);
    if (fails >= 10) fail(429, 'เข้าสู่ระบบผิดหลายครั้ง กรุณารอประมาณ 10 นาทีแล้วลองใหม่');
    const u = users_().find(x => String(x.username).toLowerCase() === name && Number(x.active));
    if (!u || !verifyKey_(b.key, u.password_hash)) { CACHE().put(fk, String(fails + 1), 600); fail(401, 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง'); }
    const token = signToken_({ u: u.id, h: fp_(u.password_hash), e: Date.now() + (b.remember ? 30 * 864e5 : 12 * 36e5) });
    return { token, user: publicUser_(u, cfg) };
  }
  if (path === '/api/auth/logout' && m === 'POST') return { ok: true };

  const user = currentUser_(req.t);

  /** ดึงข้อมูลส่วนที่เปลี่ยน — คำขอหลักของทั้งระบบ */
  if (path === '/api/pull' && m === 'GET') {
    if (!user && !cfg.publicView) fail(401, 'กรุณาเข้าสู่ระบบ');
    const seq = seq_(), cv = cfgVer_();
    const out = { me: user ? publicUser_(user, cfg) : null, cfgVer: cv, seq, more: false };
    if (int(qs.cfg, -1) !== cv) {
      const pubCfg = Object.assign({}, cfg); if (!user) delete pubCfg.managers;
      out.cfg = pubCfg; out.groups = getGroups_();
      out.classes = parseJ(prop('classes', '[]'), []).map((name, i) => ({ id: i + 1, name }));
      out.users = user ? users_().map(u => ({ id: u.id, username: u.username, full_name: u.full_name, role: isAdmin_(u) ? 'admin' : u.role, position: u.position, group_id: null, active: Number(u.active), source: 'portal' })) : [];
    }
    if (user) {
      out.stuVer = prop('stuVer', ''); out.stuAt = prop('stuAt', '');
      if (out.stuVer && qs.stu !== out.stuVer) out.students = students_();
    }
    let since = int(qs.seq, 0);
    if (since > seq) { since = 0; out.reset = true; }
    if (since < seq) {
      let list = snapshot_().filter(a => a.seq > since);
      if (!since) list = list.filter(a => (user ? a.deleted < 2 : !a.deleted));
      out.awards = user ? list : list.map(a => forPublic_(a, cfg)).filter(a => since || a.deleted !== 2);
    } else out.awards = [];
    out.next = seq;
    return out;
  }

  if (!user) fail(401, 'กรุณาเข้าสู่ระบบ');
  const mgr = isManager_(user, cfg), admin = isAdmin_(user);
  const needMgr = () => { if (!mgr) fail(403, 'เฉพาะผู้ดูแลระบบ / ผู้ดูแลงานเกียรติบัตร'); };
  const needAdmin = () => { if (!admin) fail(403, 'เฉพาะผู้ดูแลระบบ'); };

  /* ----- บัญชีของฉัน ----- */
  if (path === '/api/me/password' && m === 'POST') {
    if (!verifyKey_(b.old, user.password_hash)) fail(400, 'รหัสผ่านเดิมไม่ถูกต้อง');
    const pw = b.pw || {};
    if (!/^[A-Za-z0-9+/]{22}==$/.test(pw.salt || '') || !/^[A-Za-z0-9+/]{43}=$/.test(pw.key || '')) fail(400, 'รูปแบบรหัสผ่านไม่ถูกต้อง');
    const hash = `pbkdf2s$${PW_ITER}$${pw.salt}$${sha256b64(Utilities.base64Decode(pw.key))}`;
    let pushed = false;
    try {
      const r = UrlFetchApp.fetch(CONF.PORTAL_URL + '/api/sync/password', { method: 'post', contentType: 'application/json', headers: { 'X-Sync-Key': prop('SYNC_KEY', '') }, payload: JSON.stringify({ id: user.id, hash }), muteHttpExceptions: true });
      pushed = r.getResponseCode() === 200 && !!parseJ(r.getContentText(), {}).ok;
    } catch (e) { console.warn(e); }
    if (!pushed) fail(502, 'บันทึกรหัสผ่านที่หน้าเว็บรวมไม่สำเร็จ กรุณาลองใหม่ หรือเปลี่ยนรหัสผ่านที่หน้าเว็บรวม');
    withLock_(() => { const row = findRow_('users', user.id); if (row) sheet_('users').getRange(row, SHEETS.users.indexOf('password_hash') + 1).setValue(hash); CACHE().remove('users'); });
    const u2 = Object.assign({}, user, { password_hash: hash });
    return { ok: true, pushed, token: signToken_({ u: u2.id, h: fp_(hash), e: Date.now() + 12 * 36e5 }) };
  }

  /* ----- อัปโหลดไฟล์ (base64) → Drive โฟลเดอร์รอบันทึก ----- */
  if (path === '/api/files' && m === 'POST') {
    const type = str(b.type, 60).toLowerCase();
    if (!/^(image\/(jpeg|png|webp|gif)|application\/pdf)$/.test(type)) fail(400, 'รองรับเฉพาะรูปภาพ (JPG, PNG, WEBP, GIF) และ PDF');
    const bytes = Utilities.base64Decode(String(b.data || ''));
    if (!bytes.length || bytes.length > CONF.MAX_FILE) fail(413, 'ไฟล์ว่างหรือใหญ่เกิน 12 MB');
    const name = str(b.name, 200) || 'file';
    const file = pendingFolder_().createFile(Utilities.newBlob(bytes, type, name));
    const shared = share_(file);
    const row = { id: file.getId(), award_id: '', name, type, size: bytes.length, w: int(b.w, 0), h: int(b.h, 0), folder: '', created_by: user.id, created_at: nowISO() };
    withLock_(() => writeRows_('files', [row]));
    return { id: row.id, n: name, t: type, s: row.size, w: row.w, h: row.h, th: 1, shared };
  }
  if (seg[0] === 'files' && seg[1] && m === 'DELETE') {
    const f = readAll_('files').find(r => r.id === seg[1]);
    if (!f) return { ok: true };
    if (f.award_id) fail(400, 'ไฟล์นี้ผูกกับผลงานแล้ว — ลบออกจากหน้าแก้ไขผลงานแล้วกดบันทึก');
    if (String(f.created_by) !== String(user.id) && !mgr) fail(403, 'ไม่มีสิทธิ์ลบไฟล์นี้');
    withLock_(() => trashFiles_([f.id]));
    return { ok: true };
  }

  /* ----- ผลงาน ----- */
  if (path === '/api/awards/verify' && m === 'POST') {
    needMgr();
    const ids = (Array.isArray(b.ids) ? b.ids : []).filter(x => ID_RE.test(x)).slice(0, 500), v = b.verified ? 1 : 0;
    return withLock_(() => {
      const set = new Set(ids), rows = readAll_('awards').filter(r => set.has(r.id) && !Number(r.deleted)).map(r => { const a = awardOut_(r); a._row = r._row; a.verified = v; a.verified_by = v ? user.full_name : ''; return a; });
      saveAwards_(rows);
      return { ok: true, n: rows.length };
    });
  }
  if (path === '/api/awards' && m === 'POST') {
    const a = cleanAward_(b, cfg), id = rid(12), ts = nowISO();
    return withLock_(() => {
      const fmap = fileMap_();
      const files = attachFiles_(id, a.files, user, mgr, fmap);
      const cover = files.some(f => f.id === a.cover) ? a.cover : ((files.find(f => /^image\//.test(f.t)) || {}).id || '');
      const rec = Object.assign({ id, deleted: 0, deleted_at: '' }, a, { files, cover, verified: mgr ? 1 : 0, verified_by: mgr ? user.full_name : '', pinned: 0,
        created_by: user.id, created_name: user.full_name, updated_name: user.full_name, created_at: ts, updated_at: ts });
      saveAwards_([rec]);
      placeFiles_(rec, fmap);
      return { id };
    });
  }
  if (seg[0] === 'awards' && seg[1] && seg[1] !== 'verify') {
    return withLock_(() => {
      const cur = getAward_(seg[1]);
      if (!cur || cur.deleted === 2) fail(404, 'ไม่พบผลงานนี้');
      if (!canEdit_(user, cfg, cur)) fail(403, 'แก้ไขได้เฉพาะผลงานที่ตนเองบันทึก (หรือผู้ดูแลระบบ)');
      const ts = nowISO();
      if (!seg[2] && m === 'PUT') {
        if (cur.deleted) fail(400, 'ผลงานนี้อยู่ในถังขยะ — กู้คืนก่อนแก้ไข');
        const a = cleanAward_(b, cfg), fmap = fileMap_();
        const files = attachFiles_(cur.id, a.files, user, mgr, fmap);
        const keep = new Set(files.map(f => f.id)), removed = cur.files.map(f => f.id).filter(x => !keep.has(x));
        const cover = files.some(f => f.id === a.cover) ? a.cover : ((files.find(f => /^image\//.test(f.t)) || {}).id || '');
        const verified = mgr ? (cur.verified ? 1 : 0) : 0;
        const rec = Object.assign({}, cur, a, { files, cover, verified, verified_by: verified ? cur.verified_by : '', updated_name: user.full_name, updated_at: ts });
        if (rec.category !== cur.category || rec.year !== cur.year) files.forEach(f => { if (fmap[f.id]) fmap[f.id].folder = '?'; }); // หมวด/ปีเปลี่ยน → ย้ายโฟลเดอร์
        saveAwards_([rec]);
        placeFiles_(rec, fmap);
        if (removed.length) trashFiles_(removed);
        return { id: cur.id };
      }
      if (!seg[2] && m === 'DELETE') { saveAwards_([Object.assign(cur, { deleted: 1, deleted_at: ts, updated_name: user.full_name, updated_at: ts })]); return { ok: true }; }
      if (seg[2] === 'restore' && m === 'POST') { if (cur.deleted === 1) saveAwards_([Object.assign(cur, { deleted: 0, deleted_at: '', updated_name: user.full_name, updated_at: ts })]); return { ok: true }; }
      if (seg[2] === 'pin' && m === 'POST') {
        needMgr();
        if (cur.deleted) fail(400, 'ผลงานนี้อยู่ในถังขยะ');
        saveAwards_([Object.assign(cur, { pinned: b.pinned ? Date.now() : 0 })]);
        return { ok: true };
      }
      if (seg[2] === 'purge' && m === 'POST') {
        needMgr();
        if (!cur.deleted) fail(400, 'ต้องย้ายไปถังขยะก่อน');
        trashFiles_(cur.files.map(f => f.id));
        saveAwards_([Object.assign(cur, { deleted: 2, people: [], files: [], note: '', cover: '' })]);
        return { ok: true };
      }
      fail(404, 'ไม่พบ API');
    });
  }

  /* ----- ผู้ดูแล ----- */
  if (path === '/api/settings' && m === 'PUT') {
    needAdmin();
    const c = b.cfg || {};
    const list = (arr, fn) => (Array.isArray(arr) ? arr : []).slice(0, 60).map(fn).filter(x => x.id && x.name);
    const sid = v => str(v, 20).replace(/[^A-Za-z0-9_-]/g, '');
    const color = v => (/^#[0-9a-f]{6}$/i.test(v || '') ? v : '#64748b');
    const next = Object.assign({}, cfg, {
      schoolName: str(c.schoolName, 200) || cfg.schoolName, systemTitle: str(c.systemTitle, 200) || cfg.systemTitle,
      curYear: Math.min(2700, Math.max(2400, int(c.curYear, cfg.curYear))), curSem: [1, 2].indexOf(int(c.curSem, 0)) >= 0 ? int(c.curSem, 0) : cfg.curSem,
      theme: str(c.theme, 20) || cfg.theme, publicView: !!c.publicView, publicVerifiedOnly: !!c.publicVerifiedOnly, publicHideSurname: !!c.publicHideSurname,
      publicStats: !!c.publicStats, teacherEditAll: !!c.teacherEditAll,
      managers: (Array.isArray(c.managers) ? c.managers : []).map(x => str(x, 80)).filter(Boolean).slice(0, 100),
      categories: list(c.categories, x => ({ id: sid(x.id), name: str(x.name, 80), color: color(x.color), icon: /^fa-[a-z0-9-]+$/.test(x.icon || '') ? x.icon : 'fa-star' })),
      levels: list(c.levels, x => ({ id: sid(x.id), name: str(x.name, 80), w: Math.min(20, Math.max(0, int(x.w, 1))), color: color(x.color) })),
      results: list(c.results, x => ({ id: sid(x.id), name: str(x.name, 80), tier: Math.min(5, Math.max(1, int(x.tier, 5))) })),
    });
    ['categories', 'levels', 'results'].forEach(k => { if (!next[k].length) fail(400, 'รายการประเภท / ระดับ / ผลรางวัล ต้องมีอย่างน้อย 1 รายการ'); });
    const json = JSON.stringify(next);
    if (json.length > 8500) fail(400, 'การตั้งค่ายาวเกินไป (ลดจำนวนรายการลง)');
    withLock_(() => { setProp('cfg', json); bumpCfg_(); });
    // เปลี่ยนชื่อหมวด → เปลี่ยนชื่อโฟลเดอร์ใน Drive ตาม
    const f = folders_();
    next.categories.forEach(x => { const old = cfg.categories.find(o => o.id === x.id); const d = old && old.name !== x.name && folderById_(f['c:' + x.id]); if (d) try { d.setName(x.name); } catch (e) { } });
    return { ok: true };
  }
  if (path === '/api/groups' && m === 'PUT') {
    needAdmin();
    const list = (Array.isArray(b.groups) ? b.groups : []).slice(0, 100).map(g => ({ id: int(g.id, 0), name: str(g.name, 120) })).filter(g => g.name);
    const names = list.map(g => g.name);
    if (new Set(names).size !== names.length) fail(400, 'มีชื่อกลุ่มสาระ/งานซ้ำกัน');
    return withLock_(() => {
      let s = int(prop('groupSeq', '0'), 0);
      getGroups_().forEach(g => { s = Math.max(s, g.id); });
      list.forEach(g => { if (!g.id) g.id = ++s; });
      setProp('groupSeq', s); setProp('groups', JSON.stringify(list)); bumpCfg_();
      return { ok: true };
    });
  }
  if (path === '/api/sync/users' && m === 'POST') { needMgr(); return syncUsers(); }
  if (path === '/api/sync/students' && m === 'POST') { needMgr(); return syncStudents(true); }
  if (path === '/api/students/import' && m === 'POST') {
    needAdmin();
    const rows = (Array.isArray(b.rows) ? b.rows : []).slice(0, 8000).map((r, i) => [str(r[0], 60) || 'm' + (i + 1), str(r[1], 40), int(r[2], 0), str(r[3], 120)]).filter(r => r[3]);
    if (!rows.length) fail(400, 'ไม่มีรายชื่อนักเรียน');
    saveStudents_(rows, 'manual-' + rid(10));
    return { ok: true, count: rows.length };
  }
  if (path === '/api/admin/storage' && m === 'GET') {
    needMgr();
    const files = readAll_('files'), aw = snapshot_();
    return {
      files: { n: files.length, bytes: files.reduce((s, f) => s + (Number(f.size) || 0), 0), orphan: files.filter(f => !f.award_id).length },
      awards: { live: aw.filter(a => !a.deleted).length, trash: aw.filter(a => a.deleted === 1).length },
      store: 'drive', driveUrl: 'https://drive.google.com/drive/folders/' + CONF.ROOT_FOLDER_ID, sheetUrl: ss_().getUrl(),
      studentsAt: prop('stuAt', ''), usersAt: prop('usersAt', ''), competency: !!prop('SYNC_KEY', ''), portal: !!prop('SYNC_KEY', ''),
      legacy: parseJ(prop('legacyReport', 'null'), null),
    };
  }
  if (path === '/api/admin/cleanup' && m === 'POST') { needAdmin(); return cleanup(); }

  fail(404, 'ไม่พบ API');
}

/* ===================================================================== */
/* งานอัตโนมัติ (ตั้งเวลาใน setup)                                           */
/* ===================================================================== */
function cronQuarter() { console.log('users', JSON.stringify(syncUsers())); }
function cronHourly() { console.log('students', JSON.stringify(syncStudents())); }
/** ถังขยะเกิน 30 วัน → ลบไฟล์ (ไปถังขยะของ Drive) + เหลือแถวสั้น · ไฟล์ที่อัปโหลดแต่ไม่ได้บันทึกเกิน 1 วัน → ลบ */
function cleanup() {
  const old = new Date(Date.now() - 30 * 864e5).toISOString(), day = new Date(Date.now() - 864e5).toISOString();
  return withLock_(() => {
    const gone = readAll_('awards').filter(r => Number(r.deleted) === 1 && r.deleted_at && r.deleted_at < old).slice(0, 200).map(r => { const a = awardOut_(r); a._row = r._row; return a; });
    let n = 0;
    gone.forEach(a => { trashFiles_(a.files.map(f => f.id)); n += a.files.length; Object.assign(a, { deleted: 2, people: [], files: [], note: '', cover: '' }); });
    if (gone.length) saveAwards_(gone);
    const orphan = readAll_('files').filter(f => !f.award_id && f.created_at < day).map(f => f.id).slice(0, 300);
    trashFiles_(orphan);
    return { purged: gone.length, files: n + orphan.length };
  });
}

/* ===================================================================== */
/* ติดตั้งครั้งแรก — กด "เรียกใช้" ฟังก์ชันนี้ใน Apps Script 1 ครั้ง                */
/* ===================================================================== */
function setup() {
  // 1) ฐานข้อมูล Google Sheet
  if (!prop('DB_ID', '')) {
    let ss = null;
    try { ss = SpreadsheetApp.getActiveSpreadsheet(); } catch (e) { }
    if (!ss) { ss = SpreadsheetApp.create(CONF.DB_NAME); DriveApp.getFileById(ss.getId()).moveTo(root_()); }
    setProp('DB_ID', ss.getId());
  }
  SS_ = null;
  Object.keys(SHEETS).forEach(sheet_);
  const ss = ss_(), def = ss.getSheetByName('Sheet1') || ss.getSheetByName('ชีต1');
  if (def && ss.getSheets().length > 1 && def.getLastRow() === 0) ss.deleteSheet(def);
  if (!prop('seq', '')) setProp('seq', 0);
  if (!prop('cfgVer', '')) setProp('cfgVer', 1);
  getGroups_(); secret_();
  // 2) โฟลเดอร์ย่อยตามหมวด (+ โฟลเดอร์รอบันทึก)
  pendingFolder_();
  getCfg_().categories.forEach(c => catFolder_(c.id));
  // 3) ตั้งเวลาทำงานอัตโนมัติ
  ScriptApp.getProjectTriggers().filter(t => ['cronQuarter', 'cronHourly', 'cleanup'].indexOf(t.getHandlerFunction()) >= 0).forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('cronQuarter').timeBased().everyMinutes(15).create();
  ScriptApp.newTrigger('cronHourly').timeBased().everyHours(1).create();
  ScriptApp.newTrigger('cleanup').timeBased().atHour(3).everyDays(1).create();
  // 4) ซิงค์ผู้ใช้ / นักเรียน ครั้งแรก
  const u = syncUsers(), s = syncStudents(true);
  const msg = `ติดตั้งเสร็จ\nฐานข้อมูล: ${ss.getUrl()}\nโฟลเดอร์ไฟล์: https://drive.google.com/drive/folders/${CONF.ROOT_FOLDER_ID}\nผู้ใช้: ${JSON.stringify(u)}\nนักเรียน: ${JSON.stringify(s)}`;
  console.log(msg);
  return msg;
}

/* ===================================================================== */
/* นำเข้าข้อมูลจากระบบเดิม (Sheet "ระบบบันทึกผลงานรางวัล v4" แท็บ certificates)   */
/* รันซ้ำได้ — ข้ามรายการที่นำเข้าแล้ว · ทำงานไม่เกิน ~4.5 นาที/รอบ แล้วตั้งเวลารอบถัดไปเอง  */
/* ไฟล์เดิม "คัดลอก" มาไว้ในโฟลเดอร์ใหม่ตามหมวด (ไฟล์ต้นฉบับไม่ถูกแตะ)               */
/* ===================================================================== */
const LEG_LEVEL = [[/นานาชาติ/, 'l7'], [/ชาติ|ประเทศ/, 'l6'], [/ภาค/, 'l5'], [/จังหวัด/, 'l4'], [/เขตพื้นที่/, 'l3'], [/อำเภอ|กลุ่มโรงเรียน|สหวิทยาเขต/, 'l2'], [/โรงเรียน/, 'l1']];
const LEG_CAT = [
  ['inno', /หุ่นยนต์|robot|\bai\b|prompt|นวัตกรรม|สิ่งประดิษฐ์|โค้ด|coding|maker|อากาศยาน|drone|โดรน|programming|เขียนโปรแกรม/i],
  ['sci', /วิทยาศาสตร์|โครงงาน|smte|จรวด|ดาราศาสตร์|เคมี|ฟิสิกส์|ชีววิทยา|stem|สะเต็ม/i],
  ['sport', /กีฬา|ฟุตบอล|ฟุตซอล|วอลเลย์|แบดมินตัน|วิ่ง|ว่ายน้ำ|เปตอง|เทควันโด|มวย|ตะกร้อ|บาสเกตบอล|ปิงปอง|หมากรุก|หมากล้อม/],
  ['art', /ศิลป|วาด|ดนตรี|ร้องเพลง|ขับร้อง|นาฏ|รำ|ภาพยนตร์|หนังสั้น|ละคร|วงโยธวาทิต|ประติมากรรม|ภาพถ่าย/],
  ['lang', /ภาษา|english|สุนทรพจน์|เรียงความ|คัดลายมือ|กลอน|spelling|speech|story|อ่านออกเสียง|การอ่าน|ยุวบรรณารักษ์|เล่านิทาน|crossword|ครอสเวิร์ด|คำศัพท์|จีน|ญี่ปุ่น|เกาหลี|孔|汉/i],
  ['moral', /คุณธรรม|จริยธรรม|ธรรมะ|มารยาท|พระพุทธ/],
  ['scout', /ลูกเสือ|เนตรนารี|ยุวกาชาด/],
  ['vol', /จิตอาสา|บำเพ็ญ/],
  ['ac', /คณิต|คิดเลข|ซูโดกุ|sudoku|math|ตอบปัญหา|วิชาการ|เอแม็ท|a-math|เกม|olymp|โอลิมปิก/i],
];
function legResult_(t) {
  t = String(t || '');
  if (/ชมเชย/.test(t)) return 'r4';
  if (/รองชนะเลิศ\s*อันดับ\s*(ที่)?\s*1/.test(t)) return 'r2';
  if (/รองชนะเลิศ\s*อันดับ\s*(ที่)?\s*2/.test(t)) return 'r3';
  if (/ชนะเลิศ\s*อันดับ\s*(ที่)?\s*2/.test(t)) return 'r2'; // "ชนะเลิศอันดับที่ 2" = ที่ 2
  if (/ชนะเลิศ\s*อันดับ\s*(ที่)?\s*3/.test(t)) return 'r3';
  if (/ชนะเลิศ/.test(t)) return 'r1';
  if (/เหรียญทองแดง/.test(t)) return 'b';
  if (/เหรียญเงิน/.test(t)) return 's';
  if (/เหรียญทอง/.test(t)) return 'g';
  if (/ถ้วยพระราชทาน|ยกย่อง|เชิดชู|ดีเด่น/.test(t)) return 'h';
  if (/เข้าร่วม|ผ่านเกณฑ์|ผ่านการ/.test(t)) return 'p';
  return 'o';
}
const thDigits_ = s => String(s || '').replace(/[๐-๙]/g, d => '๐๑๒๓๔๕๖๗๘๙'.indexOf(d));
const NAME_PREFIX = '(?:นางสาว|นาย|นาง|เด็กชาย|เด็กหญิง|ด\\.ช\\.|ด\\.ญ\\.|น\\.ส\\.|ดร\\.|ว่าที่ร้อยตรี)';
/** แยกรายชื่อจากช่อง fullName ของระบบเดิม: คั่นด้วย , / "1. ... 2. ..." / เว้นวรรคแล้วขึ้นคำนำหน้าใหม่ · ดึงชั้น "ม. ๕/๒" ออกมา */
function legNames_(text) {
  const out = [];
  String(text || '').replace(/(^|[\s,])\d+\s*\.\s*/g, '$1,').split(/[,、]/).forEach(piece => {
    piece.replace(new RegExp('\\s+(?=' + NAME_PREFIX + '\\S)', 'g'), '|').split('|').forEach(n => {
      let s = n.replace(/^[\s.]+|[\s.]+$/g, '').replace(/\s+/g, ' ');
      let c = '';
      const m = /ม\.?\s*([0-9๐-๙])\s*\/\s*([0-9๐-๙]{1,2})/.exec(s);
      if (m) { c = 'ม.' + thDigits_(m[1]) + '/' + thDigits_(m[2]); s = s.replace(m[0], '').trim(); }
      if (s) out.push({ n: s, c });
    });
  });
  return out;
}
function importLegacy() {
  const t0 = Date.now();
  const src = SpreadsheetApp.openById(CONF.LEGACY_SHEET_ID).getSheetByName(CONF.LEGACY_TAB);
  const vals = src.getDataRange().getValues(), H = vals[0].map(String);
  const col = k => H.indexOf(k);
  const rows = vals.slice(1).filter(r => r[col('id')] !== '');
  const cfg = getCfg_();
  // ระดับ "อื่น ๆ" ของระบบเดิม
  if (!cfg.levels.some(l => l.id === 'l0')) { cfg.levels.push({ id: 'l0', name: 'อื่น ๆ / ไม่ระบุระดับ', w: 1, color: '#94a3b8' }); setProp('cfg', JSON.stringify(cfg)); bumpCfg_(); }
  let groups = getGroups_();
  const groupOf = status => {
    const m = /ครู(?:กลุ่มสาระการเรียนรู้|งาน|ฝ่าย)?\s*(.+)/.exec(status) || (/ผู้บริหาร/.test(status) ? [0, 'ฝ่ายบริหาร'] : null);
    if (!m) return '';
    const name = m[1].trim();
    let g = groups.find(x => x.name === name || x.name.indexOf(name) >= 0 || name.indexOf(x.name) >= 0);
    if (!g && name) { const id = Math.max(0, ...groups.map(x => x.id)) + 1; g = { id, name }; groups = groups.concat([g]); setProp('groups', JSON.stringify(groups)); setProp('groupSeq', id); bumpCfg_(); }
    return g ? g.id : '';
  };
  const stuByName = {}; students_().forEach(s => { stuByName[normName(s[3])] = s; });
  const userByName = {}; users_().forEach(u => { userByName[normName(u.full_name)] = u; });
  const existing = new Set(snapshot_().map(a => a.id));
  const report = parseJ(prop('legacyReport', 'null'), null) || { done: 0, files: 0, fileErrors: 0, skipped: 0 };
  let batch = [], fileRows = [];
  const flush = () => withLock_(() => { if (fileRows.length) writeRows_('files', fileRows); if (batch.length) saveAwards_(batch); batch = []; fileRows = []; });
  for (const r of rows) {
    const g = k => (col(k) >= 0 ? r[col(k)] : '');
    const id = 'L' + String(g('id')).replace(/\D/g, '');
    if (existing.has(id)) continue;
    if (Date.now() - t0 > 270e3) { flush(); setProp('legacyReport', JSON.stringify(report)); ScriptApp.newTrigger('importLegacy').timeBased().after(60 * 1000).create(); console.log('ยังไม่เสร็จ — จะทำต่ออัตโนมัติใน 1 นาที', JSON.stringify(report)); return report; }
    const status = String(g('status')).trim();
    const parsed = legNames_(g('fullName'));
    const isSchool = parsed.length === 1 && /^โรงเรียน/.test(parsed[0].n);
    const target = isSchool ? 'o' : /นักเรียน/.test(status) ? 's' : 't';
    const title = str(g('awardName'), 300).replace(/\s+/g, ' ');
    const levelTxt = String(g('awardLevel'));
    const level = (LEG_LEVEL.find(x => x[0].test(levelTxt)) || [0, 'l0'])[1];
    const notes = String(g('notes') || '').trim(), hay = title + ' ' + notes;
    // เดาหมวดจากชื่อรายการก่อน (ชื่อหน่วยงานเช่น "ม.ศิลปากร" ทำให้เดาผิด) — ไม่เจอค่อยดูหน่วยงาน
    let category = target === 't' && /^(ผลงาน|วิธีปฏิบัติ|ครูดี|ครูผู้มี|รางวัลครู|ผู้บริหาร)/.test(title) ? 'pro'
      : (LEG_CAT.find(x => x[1].test(hay)) || LEG_CAT.find(x => x[1].test(String(g('organizer')))) || ['other'])[0];
    if (target === 't' && category === 'other') category = 'pro';
    const received = str(g('awardReceived'), 300), result = legResult_(received);
    let date = g('awardDate'); date = date instanceof Date ? Utilities.formatDate(date, 'Asia/Bangkok', 'yyyy-MM-dd') : String(date).slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) date = '2025-01-01';
    if (int(date.slice(0, 4), 0) > 2400) date = (int(date.slice(0, 4), 0) - 543) + date.slice(4); // ระบบเดิมบางแถวกรอกปี พ.ศ.
    const mo = int(date.slice(5, 7), 1), year = int(g('academicYear'), 0) || (int(date.slice(0, 4), 2025) + 543 - (mo < 5 ? 1 : 0));
    const sem = mo >= 5 && mo <= 10 ? 1 : 2;
    const names = parsed.map(x => x.n);
    const people = isSchool ? [] : parsed.map(({ n, c }) => {
      if (target === 's') { const s = stuByName[normName(n)]; return s ? { k: 's', id: s[0], n: s[3], c: s[1], no: s[2], r: '', role: 'w', f: [] } : { k: 'x', id: '', n, c, r: '', role: 'w', f: [] }; }
      const u = userByName[normName(n)]; return u ? { k: 't', id: u.id, n: u.full_name, c: u.position || '', r: '', role: 'w', f: [] } : { k: 'x', id: '', n, c: status, r: '', role: 'w', f: [] };
    });
    // ไฟล์: certificateFile = เกียรติบัตร, อื่น ๆ = รูปภาพ
    const files = [], folder = catYearFolder_(category, year);
    [['certificateFile', 'c', 'เกียรติบัตร'], ['trophyFile', 'p', 'ถ้วยรางวัล'], ['medalFile', 'p', 'เหรียญรางวัล'], ['activityFile', 'p', 'ภาพกิจกรรม']].forEach(([k, kind, label]) => {
      const fid = String(g(k) || '').trim(); if (!fid) return;
      try {
        const srcF = DriveApp.getFileById(fid), mime = srcF.getMimeType();
        const ext = (String(srcF.getName()).match(/\.[A-Za-z0-9]{2,5}$/) || [''])[0];
        const copy = srcF.makeCopy(safeName_(`${date} ${title} - ${names.length === 1 ? names[0] : label}`) + ext, folder);
        share_(copy);
        const fr = { id: copy.getId(), award_id: id, name: srcF.getName(), type: mime, size: copy.getSize(), w: 0, h: 0, folder: folder.getId(), created_by: 'legacy', created_at: nowISO() };
        fileRows.push(fr);
        files.push({ id: fr.id, n: fr.name, t: mime, s: fr.size, w: 0, h: 0, th: 1, k: kind, cap: label });
        if (kind === 'c' && people.length === 1) people[0].f.push(fr.id);
        report.files++;
      } catch (e) { report.fileErrors++; console.warn('copy', fid, e); }
    });
    const ts = String(g('createdAt') || nowISO());
    batch.push({
      id, deleted: 0, deleted_at: '', title, category, level, result, organizer: str(g('organizer'), 300), venue: '', date, year, sem, target, group_id: groupOf(status),
      note: ['ผลรางวัลตามเกียรติบัตร: ' + received, notes && notes !== '-' ? notes : ''].filter(Boolean).join('\n'), link: '', people, files,
      cover: (files.find(f => /^image\//.test(f.t)) || {}).id || '', verified: 1, verified_by: 'นำเข้าจากระบบเดิม', pinned: 0,
      created_by: 'legacy', created_name: 'นำเข้าจากระบบเดิม', updated_name: 'นำเข้าจากระบบเดิม', created_at: ts, updated_at: String(g('updatedAt') || ts),
    });
    existing.add(id); report.done++;
    if (batch.length >= 20) flush();
  }
  flush();
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'importLegacy').forEach(t => ScriptApp.deleteTrigger(t));
  report.finished = nowISO();
  setProp('legacyReport', JSON.stringify(report));
  console.log('นำเข้าเสร็จ', JSON.stringify(report));
  return report;
}
