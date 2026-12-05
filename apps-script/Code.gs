/**
 * ระบบบันทึกเกียรติบัตรและผลงานรางวัล (รุ่น 2) — โรงเรียนเสาไห้ "วิมลวิทยานุกูล"
 * หลังบ้าน: Google Apps Script (Web app) · ข้อมูล: Google Sheet · ไฟล์: Google Drive
 *
 * ติดตั้ง (ทำครั้งเดียว):
 *  1) วางไฟล์นี้ใน Apps Script → เลือกฟังก์ชัน setup → Run (อนุญาตสิทธิ์ Sheet/Drive/UrlFetch)
 *     (ถ้าลืมรัน ระบบจะสร้างแท็บ/ข้อมูลเริ่มต้นเองเมื่อมีคนเปิดเว็บครั้งแรก แต่ตัวตั้งเวลาซิงค์จะยังไม่ถูกสร้าง)
 *  2) Project Settings → Script properties: SYNC_KEY = ค่าเดียวกับ secret SYNC_KEY ของหน้าเว็บรวม
 *  3) Deploy → Manage deployments → แก้ไข (ดินสอ) → Version: New version → Deploy (ลิงก์เดิม)
 *     ครั้งแรก: Deploy → New deployment → Web app · Execute as: Me · Who has access: Anyone
 *
 * ประหยัดการอ่าน:
 *  - เบราว์เซอร์เก็บข้อมูลทั้งหมดไว้ในเครื่อง แล้วส่ง "เลขรุ่น" (dv/uv/sv) มาเทียบ
 *    ตรงกัน → ตอบ {unchanged} (ไม่อ่าน Sheet เลย) · ต่างไม่มาก → ส่งเฉพาะรายการที่เปลี่ยน (delta)
 *  - ข้อมูลชุดเต็มเก็บใน CacheService ตามเลขรุ่น → อ่าน Sheet แค่ครั้งเดียวต่อการเปลี่ยนแปลง
 *  - โทเคนเข้าสู่ระบบเป็นแบบลงลายมือชื่อ (HMAC) ไม่ต้องอ่านตารางเซสชัน
 */

const CONF = {
  PORTAL_URL: 'https://sw-academic.sw-informationvichakarn.workers.dev',          // ทะเบียนผู้ใช้กลาง + ชั้นเรียน
  COMPETENCY_URL: 'https://swcompetency.chatsudahngokchai.workers.dev',          // รายชื่อนักเรียน
  ROOT_FOLDER_ID: '1FfVF6kkZgN6M5mdkL1FuHchUCbpPdqTy',                            // โฟลเดอร์ Drive เก็บไฟล์ (แก้ได้ในหน้าตั้งค่า)
  SHEET_ID: '1yPQZPhSipCUJzOmN0f973cHQMc5iR7QQufZoLuwh3R4',                      // Google Sheet ฐานข้อมูล (ว่าง = สร้างใหม่ตอน setup)
  SHEET_PROP: 'CERT2_SHEET_ID',                                                   // Script property สำรอง (ใช้เมื่อ SHEET_ID ว่าง)
  TOKEN_HOURS: 12, REMEMBER_DAYS: 30,
  USER_SYNC_MIN: 10,          // ซิงค์ผู้ใช้อัตโนมัติไม่ถี่กว่านี้ (นาที)
  STUDENT_SYNC_HOURS: 6,      // ซิงค์นักเรียนอัตโนมัติไม่ถี่กว่านี้ (ชั่วโมง)
  MAX_FILE_MB: 15,
  // รหัสผ่านเริ่มต้นของบัญชี admin (admin1234) — เปลี่ยนทันทีหลังติดตั้ง
  DEFAULT_ADMIN_HASH: 'pbkdf2s$10000$L+BkMWEZ2j26HwoRwdj9SA==$vNMhqfQ6ECmSOYdux5UKEBu04fiUsMRaMr9wdefl+1g=',
};

const SHEETS = {
  records: ['id', 'year', 'term', 'date', 'title', 'award_id', 'award_text', 'level_id', 'cat_id', 'group_id', 'organizer', 'kind',
    'people', 'coaches', 'files', 'link', 'note', 'status', 'review_note', 'reviewed_by', 'reviewed_at', 'created_by', 'created_at', 'updated_by', 'updated_at', 'submitter'],
  lookups: ['id', 'kind', 'name', 'points', 'color', 'icon', 'sort', 'active'],
  settings: ['key', 'value'],
  users: ['id', 'username', 'full_name', 'position', 'portal_role', 'role', 'hash', 'active', 'source', 'ext_id', 'last_login', 'updated_at'],
  students: ['id', 'cls', 'no', 'name'],
  log: ['at', 'user', 'action', 'detail'],
};
/** ชื่อแท็บใน Google Sheet (ภาษาไทย เปิดดูง่าย และไม่ชนกับแท็บเดิมที่อาจมีอยู่ในไฟล์) */
const TAB = { records: 'ผลงาน', lookups: 'ข้อมูลพื้นฐาน', settings: 'ตั้งค่า', users: 'ผู้ใช้งาน', students: 'นักเรียน', log: 'บันทึกการใช้งาน' };
const INIT_VER = '2';
const KINDS = ['level', 'cat', 'group', 'award'];
const ROLES = ['admin', 'approver', 'teacher', 'viewer'];
const SETTING_KEYS = ['school', 'cur_year', 'cur_term', 'term1_start', 'term2_start', 'allow_guest', 'root_folder', 'max_file_mb', 'motto'];
const DEFAULT_SETTINGS = {
  school: 'โรงเรียนเสาไห้ "วิมลวิทยานุกูล"', cur_year: '', cur_term: '', term1_start: '05-16', term2_start: '11-01',
  allow_guest: '1', root_folder: '', max_file_mb: String(CONF.MAX_FILE_MB), motto: 'รวมทุกความภาคภูมิใจของชาวเสาไห้',
};
const DEFAULT_LOOKUPS = {
  level: [['ระดับโรงเรียน', 1, '#94a3b8', 'school'], ['ระดับอำเภอ / กลุ่มโรงเรียน', 2, '#38bdf8', 'map-pin'], ['ระดับเขตพื้นที่การศึกษา', 3, '#22c55e', 'map'],
    ['ระดับจังหวัด', 3, '#14b8a6', 'city'], ['ระดับภาค', 4, '#f59e0b', 'mountain-sun'], ['ระดับชาติ', 6, '#ef4444', 'flag'], ['ระดับนานาชาติ', 8, '#a855f7', 'earth-asia']],
  cat: [['แข่งขันทักษะวิชาการ', 0, '#3b82f6', 'brain'], ['กีฬา', 0, '#f97316', 'medal'], ['ศิลปะ ดนตรี นาฏศิลป์', 0, '#ec4899', 'palette'],
    ['วิทยาศาสตร์ / นวัตกรรม / โครงงาน', 0, '#06b6d4', 'flask'], ['คุณธรรม จริยธรรม / จิตอาสา', 0, '#10b981', 'hand-holding-heart'],
    ['ครูดีเด่น / รางวัลเชิดชูเกียรติ', 0, '#eab308', 'crown'], ['ผ่านการอบรม / พัฒนาตนเอง', 0, '#8b5cf6', 'graduation-cap'], ['วิทยากร / กรรมการ', 0, '#64748b', 'chalkboard-user'],
    ['รางวัลสถานศึกษา', 0, '#0ea5e9', 'building-columns'], ['อื่น ๆ', 0, '#78716c', 'star']],
  group: [['ภาษาไทย', 0, '#ef4444', 'book'], ['คณิตศาสตร์', 0, '#3b82f6', 'square-root-variable'], ['วิทยาศาสตร์และเทคโนโลยี', 0, '#06b6d4', 'atom'],
    ['สังคมศึกษา ศาสนาและวัฒนธรรม', 0, '#f59e0b', 'landmark'], ['สุขศึกษาและพลศึกษา', 0, '#22c55e', 'person-running'], ['ศิลปะ', 0, '#ec4899', 'palette'],
    ['การงานอาชีพ', 0, '#a16207', 'screwdriver-wrench'], ['ภาษาต่างประเทศ', 0, '#8b5cf6', 'language'], ['กิจกรรมพัฒนาผู้เรียน', 0, '#14b8a6', 'people-group'],
    ['งานวัดและประเมินผล', 0, '#10b981', 'clipboard-check'], ['งานบริหารทั่วไป', 0, '#64748b', 'briefcase']],
  award: [['ชนะเลิศ / เหรียญทอง', 5, '#f59e0b', 'trophy'], ['รองชนะเลิศอันดับ 1 / เหรียญเงิน', 4, '#94a3b8', 'medal'], ['รองชนะเลิศอันดับ 2 / เหรียญทองแดง', 3, '#b45309', 'medal'],
    ['ชมเชย', 2, '#22c55e', 'award'], ['เกียรติบัตรเข้าร่วม / ผ่านการอบรม', 1, '#64748b', 'certificate'], ['รางวัลเชิดชูเกียรติ', 4, '#eab308', 'crown']],
};

/* ================================================================== */
/* Web app entry                                                        */
/* ================================================================== */
function doGet(e) {
  const a = (e && e.parameter && e.parameter.a) || 'ping';
  if (a === 'ping') return out_({ ok: true, app: 'cert2', at: new Date().toISOString() });
  return out_({ ok: false, error: 'ใช้ POST' });
}

function doPost(e) {
  let b = {};
  try { b = JSON.parse((e && e.postData && e.postData.contents) || '{}'); } catch (err) { return out_({ ok: false, error: 'ข้อมูลไม่ถูกต้อง' }); }
  try {
    ensureInit_();
    const res = route_(String(b.a || ''), b);
    return out_(Object.assign({ ok: true }, res));
  } catch (err) {
    const msg = err && err.userMsg ? err.userMsg : 'เกิดข้อผิดพลาดที่เซิร์ฟเวอร์: ' + (err && err.message || err);
    if (!(err && err.userMsg)) console.error(err && err.stack || err);
    return out_({ ok: false, error: msg, code: err && err.code || 500 });
  }
}

function out_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function fail_(msg, code) { const e = new Error(msg); e.userMsg = msg; e.code = code || 400; throw e; }

function route_(a, b) {
  // ---------- ไม่ต้องเข้าสู่ระบบ ----------
  if (a === 'salt') return salt_(b);
  if (a === 'login') return login_(b);
  if (a === 'info') return { school: getSettings_().school, motto: getSettings_().motto };

  // ---------- ดู / บันทึกผลงาน ได้โดยไม่ต้องเข้าสู่ระบบ (มีโทเคนก็ใช้สิทธิ์ของบัญชีนั้น) ----------
  const who = b.t ? auth_(b.t) : null;
  if (a === 'boot') return boot_(who, b);
  if (a === 'save') return saveRecs_(who || guest_(b), b);
  if (a === 'upload') return upload_(who || { id: 'guest', _role: 'guest', full_name: 'ผู้เยี่ยมชม' }, b);

  if (!who) fail_('กรุณาเข้าสู่ระบบ', 401);
  const me = who;
  switch (a) {
    case 'delfile': return delFile_(me, b);
    case 'del': return delRecs_(me, b);
    case 'passwd': return passwd_(me, b);
    case 'logout': log_(me, 'logout', ''); return {};
    // ---------- แอดมิน ----------
    case 'lookup_save': need_(me, 'admin'); return lookupSave_(me, b);
    case 'lookup_del': need_(me, 'admin'); return lookupDel_(me, b);
    case 'lookup_order': need_(me, 'admin'); return lookupOrder_(me, b);
    case 'settings': need_(me, 'admin'); return saveSettings_(me, b);
    case 'user_save': need_(me, 'admin'); return userSave_(me, b);
    case 'sync_users': need_(me, 'admin'); return { r: syncUsers_(true), uv: prop_('uv') };
    case 'sync_students': need_(me, 'admin'); return { r: syncStudents_(true), sv: prop_('sv') };
    case 'logs': need_(me, 'admin'); return logs_(b);
    case 'backup': need_(me, 'admin'); return backup_();
    case 'import': need_(me, 'admin'); return importRecs_(me, b);
    case 'legacy_preview': need_(me, 'admin'); return legacyPreview_();
    case 'legacy_import': need_(me, 'admin'); return legacyImport_(me, b.budget);
  }
  fail_('ไม่พบคำสั่งนี้ (' + a + ')', 404);
}

/* ================================================================== */
/* ติดตั้ง / ตัวตั้งเวลา                                                  */
/* ================================================================== */
/** สร้างแท็บ + ข้อมูลเริ่มต้น (ไม่ลบ/ไม่แตะแท็บอื่นในไฟล์) */
function initCore_() {
  const props = PropertiesService.getScriptProperties();
  const ss = ss_(true);
  Object.keys(SHEETS).forEach(n => { const sh = sh_(n); sh.getRange(1, 1, 1, SHEETS[n].length).setValues([SHEETS[n]]).setFontWeight('bold').setBackground('#d1fae5'); });
  if (!readAll_('lookups').length) {
    const rows = [];
    KINDS.forEach(k => DEFAULT_LOOKUPS[k].forEach((x, i) => rows.push({ id: k[0] + (i + 1), kind: k, name: x[0], points: x[1], color: x[2], icon: x[3], sort: i + 1, active: 1 })));
    writeAll_('lookups', rows);
  }
  if (!readAll_('settings').length) {
    const now = termOf_(new Date(), DEFAULT_SETTINGS);
    const st = Object.assign({}, DEFAULT_SETTINGS, { cur_year: String(now.year), cur_term: String(now.term) });
    writeAll_('settings', Object.keys(st).map(k => ({ key: k, value: st[k] })));
  }
  if (!readAll_('users').some(u => u.source === 'local')) {
    const rows = readAll_('users');
    rows.push({ id: 'admin', username: 'admin', full_name: 'ผู้ดูแลระบบ', position: 'ผู้ดูแลระบบ', portal_role: '', role: 'admin', hash: CONF.DEFAULT_ADMIN_HASH, active: 1, source: 'local', ext_id: '', last_login: '', updated_at: iso_() });
    writeAll_('users', rows);
  }
  if (!props.getProperty('TOKEN_SECRET')) props.setProperty('TOKEN_SECRET', Utilities.getUuid() + Utilities.getUuid());
  ['dv', 'uv', 'sv'].forEach(k => { props.setProperty(k, String(Number(props.getProperty(k) || 0) + 1)); });
  props.deleteProperty('chg');
  props.setProperty('init_v', INIT_VER + '|' + ss.getId());
  return ss;
}
/** เรียกทุกคำขอ: ถ้ายังไม่เคยเตรียม Sheet นี้ → เตรียมให้อัตโนมัติ (อ่านแค่ Script properties) */
function ensureInit_() {
  const want = INIT_VER + '|' + (CONF.SHEET_ID || prop_(CONF.SHEET_PROP));
  if (prop_('init_v') === want) return;
  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    if (prop_('init_v') === INIT_VER + '|' + (CONF.SHEET_ID || prop_(CONF.SHEET_PROP))) return;
    initCore_();
    try { if (!ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === 'cron')) ScriptApp.newTrigger('cron').timeBased().everyMinutes(30).create(); } catch (e) { }
  } finally { lock.releaseLock(); }
}

function setup() {
  const ss = initCore_();
  // ตัวตั้งเวลา: ซิงค์ผู้ใช้/นักเรียนทุก 30 นาที (ลบตัวตั้งเวลาเดิมของโปรเจกต์ทั้งหมดก่อน รวมของรุ่นเก่า)
  ScriptApp.getProjectTriggers().forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('cron').timeBased().everyMinutes(30).create();
  let folderMsg = '';
  try { folderMsg = 'โฟลเดอร์ไฟล์: ' + root_().getName() + ' (แยกเป็น กลุ่มสาระ / ปีการศึกษา อัตโนมัติ)'; } catch (e) { folderMsg = 'เปิดโฟลเดอร์ Drive ไม่ได้ — แก้ CONF.ROOT_FOLDER_ID หรือหน้า "ตั้งค่า"'; }
  let syncMsg = '';
  try { const r = syncUsers_(true); syncMsg += 'ผู้ใช้: ' + (r.msg || ''); } catch (e) { syncMsg += 'ผู้ใช้: ' + e.message; }
  try { const r = syncStudents_(true); syncMsg += ' · นักเรียน: ' + (r.msg || ''); } catch (e) { syncMsg += ' · นักเรียน: ' + e.message; }
  clearCache_();
  const msg = 'ติดตั้งเสร็จ · Sheet: ' + ss.getUrl() + ' (แท็บ: ' + Object.keys(TAB).map(k => TAB[k]).join(', ') + ')\n' + folderMsg + '\n' + syncMsg;
  Logger.log(msg);
  return msg;
}

/** ตัวตั้งเวลา (ทุก 30 นาที) */
function cron() {
  try { syncUsers_(false); } catch (e) { console.error('syncUsers', e); }
  try { syncStudents_(false); } catch (e) { console.error('syncStudents', e); }
  try { trimLog_(); } catch (e) { }
}

/* ================================================================== */
/* Sheet helpers                                                        */
/* ================================================================== */
let _ss = null;
function ss_(create) {
  if (_ss) return _ss;
  const id = CONF.SHEET_ID || PropertiesService.getScriptProperties().getProperty(CONF.SHEET_PROP);
  if (id) {
    try { _ss = SpreadsheetApp.openById(id); } catch (e) { fail_('เปิด Google Sheet ฐานข้อมูลไม่ได้ (id ' + id + ') — ตรวจว่าบัญชีที่ Deploy เป็นเจ้าของหรือแก้ไขไฟล์นี้ได้', 503); }
    return _ss;
  }
  if (!create) fail_('ระบบยังไม่ได้ติดตั้ง — ให้ผู้ดูแลเปิด Apps Script แล้วรันฟังก์ชัน setup', 503);
  _ss = SpreadsheetApp.create('ระบบเกียรติบัตรและผลงานรางวัล (ฐานข้อมูล)');
  PropertiesService.getScriptProperties().setProperty(CONF.SHEET_PROP, _ss.getId());
  return _ss;
}
const _sheets = {};
function sh_(name) {
  if (_sheets[name]) return _sheets[name];
  const ss = ss_();
  const tab = TAB[name] || name;
  let sh = ss.getSheetByName(tab);
  if (!sh) {
    sh = ss.insertSheet(tab);
    const cols = SHEETS[name];
    sh.getRange(1, 1, sh.getMaxRows(), cols.length).setNumberFormat('@');
    sh.getRange(1, 1, 1, cols.length).setValues([cols]).setFontWeight('bold').setBackground('#d1fae5');
    sh.setFrozenRows(1);
  }
  _sheets[name] = sh;
  return sh;
}
function cell_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, 'Asia/Bangkok', 'yyyy-MM-dd');
  return v === null || v === undefined ? '' : String(v);
}
function readAll_(name) {
  const sh = sh_(name), cols = SHEETS[name], n = sh.getLastRow();
  if (n < 2) return [];
  return sh.getRange(2, 1, n - 1, cols.length).getValues().map(r => {
    const o = {}; cols.forEach((c, i) => { o[c] = cell_(r[i]); }); return o;
  });
}
function writeAll_(name, objs) {
  const sh = sh_(name), cols = SHEETS[name], n = sh.getLastRow();
  if (n > 1) sh.getRange(2, 1, n - 1, cols.length).clearContent();
  if (!objs.length) return;
  if (sh.getMaxRows() < objs.length + 1) sh.insertRowsAfter(sh.getMaxRows(), objs.length + 1 - sh.getMaxRows());
  const rng = sh.getRange(2, 1, objs.length, cols.length);
  rng.setNumberFormat('@');
  rng.setValues(objs.map(o => cols.map(c => cell_(o[c]))));
}
/** หาเลขแถวของ id (อ่านเฉพาะคอลัมน์ A) */
function rowIndex_(name) {
  const sh = sh_(name), n = sh.getLastRow(), map = {};
  if (n < 2) return map;
  sh.getRange(2, 1, n - 1, 1).getValues().forEach((r, i) => { if (r[0] !== '') map[String(r[0])] = i + 2; });
  return map;
}
function readRow_(name, row) {
  const cols = SHEETS[name], v = sh_(name).getRange(row, 1, 1, cols.length).getValues()[0], o = {};
  cols.forEach((c, i) => { o[c] = cell_(v[i]); });
  return o;
}
function writeRow_(name, row, o) {
  const cols = SHEETS[name], sh = sh_(name);
  if (row > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), row - sh.getMaxRows());
  const rng = sh.getRange(row, 1, 1, cols.length);
  rng.setNumberFormat('@');
  rng.setValues([cols.map(c => cell_(o[c]))]);
}
function appendRows_(name, objs) {
  if (!objs.length) return;
  const sh = sh_(name), cols = SHEETS[name], start = sh.getLastRow() + 1;
  if (start + objs.length - 1 > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), start + objs.length - 1 - sh.getMaxRows());
  const rng = sh.getRange(start, 1, objs.length, cols.length);
  rng.setNumberFormat('@');
  rng.setValues(objs.map(o => cols.map(c => cell_(o[c]))));
}

/* ================================================================== */
/* Properties / Cache / เลขรุ่น                                         */
/* ================================================================== */
function prop_(k) { return PropertiesService.getScriptProperties().getProperty(k) || ''; }
function setProp_(k, v) { PropertiesService.getScriptProperties().setProperty(k, String(v)); }
function iso_() { return new Date().toISOString(); }
function newId_(p) { return (p || 'r') + Date.now().toString(36) + Utilities.getUuid().replace(/-/g, '').slice(0, 5); }

/** เพิ่มเลขรุ่นข้อมูล + บันทึกว่ารายการไหนเปลี่ยน (ให้เครื่องอื่นดึงเฉพาะส่วนที่เปลี่ยน) */
function bumpData_(changed, deleted, meta) {
  const props = PropertiesService.getScriptProperties();
  const prev = Number(props.getProperty('dv') || 1), dv = prev + 1;
  let chg = [];
  try { chg = JSON.parse(props.getProperty('chg') || '[]'); } catch (e) { chg = []; }
  chg.push([dv, changed || [], deleted || [], meta ? 1 : 0]);
  while (chg.length > 60 || JSON.stringify(chg).length > 8000) chg.shift();
  props.setProperties({ dv: String(dv), chg: JSON.stringify(chg) });
  return { prev: prev, dv: dv };
}
function bump_(k) { const v = Number(prop_(k) || 1) + 1; setProp_(k, v); return v; }

/** CacheService เก็บค่าละไม่เกิน 100KB → แบ่งเป็นก้อน (ตัวอักษรไทย 1 ตัว = 3 ไบต์ จึงตัดก้อนละ 30,000 ตัว) */
function cachePut_(key, str) {
  const c = CacheService.getScriptCache(), size = 30000, parts = {}, n = Math.ceil(str.length / size) || 1;
  if (n > 90) return;
  for (let i = 0; i < n; i++) parts[key + ':' + i] = str.slice(i * size, (i + 1) * size);
  parts[key + ':n'] = String(n);
  try { c.putAll(parts, 21600); } catch (e) { }
}
function cacheGet_(key) {
  const c = CacheService.getScriptCache(), n = Number(c.get(key + ':n') || 0);
  if (!n) return null;
  const keys = []; for (let i = 0; i < n; i++) keys.push(key + ':' + i);
  const got = c.getAll(keys);
  let s = '';
  for (let i = 0; i < n; i++) { if (got[keys[i]] == null) return null; s += got[keys[i]]; }
  return s;
}
function clearCache_() { CacheService.getScriptCache().removeAll(['users:' + prop_('uv') + ':n', 'data:' + prop_('dv') + ':n', 'stu:' + prop_('sv') + ':n']); }

/* ================================================================== */
/* ตั้งค่า / ภาคเรียน                                                    */
/* ================================================================== */
let _settings = null;
function getSettings_() {
  if (_settings) return _settings;
  const c = CacheService.getScriptCache(), key = 'settings:' + prop_('dv'), hit = c.get(key);
  if (hit) { _settings = JSON.parse(hit); return _settings; }
  const s = Object.assign({}, DEFAULT_SETTINGS);
  try { readAll_('settings').forEach(r => { s[r.key] = r.value; }); } catch (e) { if (e.code === 503) throw e; }
  _settings = s;
  c.put(key, JSON.stringify(s), 21600);
  return s;
}
/** วันที่ → ปีการศึกษา (พ.ศ.) / ภาคเรียน ตามวันเริ่มภาคเรียนในหน้าตั้งค่า */
function termOf_(d, s) {
  const md = Utilities.formatDate(d, 'Asia/Bangkok', 'MM-dd'), y = Number(Utilities.formatDate(d, 'Asia/Bangkok', 'yyyy')) + 543;
  const t1 = s.term1_start || '05-16', t2 = s.term2_start || '11-01';
  if (md >= t1 && md < t2) return { year: y, term: 1 };
  if (md >= t2) return { year: y, term: 2 };
  return { year: y - 1, term: 2 };
}

/* ================================================================== */
/* ผู้ใช้ / เข้าสู่ระบบ                                                    */
/* ================================================================== */
let _users = null;
function users_() {
  if (_users) return _users;
  const key = 'users:' + prop_('uv'), hit = cacheGet_(key);
  if (hit) { _users = JSON.parse(hit); return _users; }
  _users = readAll_('users');
  cachePut_(key, JSON.stringify(_users));
  return _users;
}
function roleOf_(u) {
  if (u.role && ROLES.indexOf(u.role) >= 0) return u.role;
  return u.portal_role === 'admin' ? 'admin' : 'teacher';
}
function findUser_(username) {
  const n = String(username || '').trim().toLowerCase();
  if (!n) return null;
  const list = users_().filter(u => String(u.username).toLowerCase() === n && String(u.active) === '1');
  return list.find(u => u.source === 'local') || list[0] || null;
}
function hashParts_(h) { const p = String(h || '').split('$'); return { alg: p[0], iter: Number(p[1]) || 10000, salt: p[2] || '', hash: p[3] || '' }; }
function fakeSalt_(name) { return Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, 'cert2-salt:' + String(name).toLowerCase(), Utilities.Charset.UTF_8).slice(0, 16)); }
function sha256b64_(keyB64) { return Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, Utilities.base64Decode(keyB64))); }
const KEY_RE = /^[A-Za-z0-9+/]{43}=$/;
const SALT_RE = /^[A-Za-z0-9+/]{22}==$/;

function salt_(b) {
  const name = String(b.u || '').slice(0, 80);
  let u = findUser_(name);
  if (!u && name) { try { syncUsers_(false, 60e3); u = findUser_(name); } catch (e) { } }
  const p = u ? hashParts_(u.hash) : null;
  if (p && p.alg === 'pbkdf2s' && p.salt) return { salt: p.salt, iter: p.iter };
  return { salt: fakeSalt_(name), iter: 10000 };
}

function login_(b) {
  const name = String(b.u || '').trim().slice(0, 80), key = String(b.k || '');
  const c = CacheService.getScriptCache(), fk = 'fail:' + name.toLowerCase(), fails = Number(c.get(fk) || 0);
  if (fails >= 8) fail_('เข้าสู่ระบบผิดหลายครั้งเกินไป กรุณารอ 15 นาทีแล้วลองใหม่', 429);
  const u = findUser_(name);
  const p = u ? hashParts_(u.hash) : null;
  if (!u || !p || p.alg !== 'pbkdf2s' || !KEY_RE.test(key) || sha256b64_(key) !== p.hash) {
    c.put(fk, String(fails + 1), 900);
    logRaw_(name || '-', 'login_fail', '');
    fail_('ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง', 401);
  }
  c.remove(fk);
  const ttl = b.remember ? CONF.REMEMBER_DAYS * 864e5 : CONF.TOKEN_HOURS * 3600e3;
  const token = sign_({ u: u.id, e: Date.now() + ttl, h: p.hash.slice(0, 8) });
  log_(u, 'login', '');
  return { token: token, me: meOut_(u), weak: u.hash === CONF.DEFAULT_ADMIN_HASH };
}

function secret_() {
  let s = prop_('TOKEN_SECRET');
  if (!s) { s = Utilities.getUuid() + Utilities.getUuid(); setProp_('TOKEN_SECRET', s); }
  return s;
}
function sign_(payload) {
  const body = Utilities.base64EncodeWebSafe(JSON.stringify(payload));
  return body + '.' + Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(body, secret_()));
}
function auth_(t) {
  const parts = String(t || '').split('.');
  if (parts.length !== 2) fail_('กรุณาเข้าสู่ระบบ', 401);
  const sig = Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(parts[0], secret_()));
  if (sig !== parts[1]) fail_('กรุณาเข้าสู่ระบบใหม่', 401);
  let p;
  try { p = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(parts[0])).getDataAsString()); } catch (e) { fail_('กรุณาเข้าสู่ระบบใหม่', 401); }
  if (!p.e || p.e < Date.now()) fail_('หมดเวลาการใช้งาน กรุณาเข้าสู่ระบบใหม่', 401);
  const u = users_().find(x => x.id === p.u);
  if (!u || String(u.active) !== '1') fail_('บัญชีนี้ถูกปิดการใช้งาน', 401);
  if (hashParts_(u.hash).hash.slice(0, 8) !== p.h) fail_('มีการเปลี่ยนรหัสผ่าน กรุณาเข้าสู่ระบบใหม่', 401);
  u._role = roleOf_(u);
  return u;
}
function need_(me, role) {
  const rank = { viewer: 0, teacher: 1, approver: 2, admin: 3 };
  if ((rank[me._role] || 0) < rank[role]) fail_('ไม่มีสิทธิ์ใช้งานส่วนนี้', 403);
}
function meOut_(u) { return { id: u.id, username: u.username, name: u.full_name, position: u.position, role: roleOf_(u), source: u.source }; }

function passwd_(me, b) {
  const salt = String(b.salt || ''), key = String(b.key || '');
  if (!SALT_RE.test(salt) || !KEY_RE.test(key)) fail_('รูปแบบรหัสผ่านไม่ถูกต้อง');
  if (b.old) { // ยืนยันรหัสเดิม
    const p = hashParts_(me.hash);
    if (!KEY_RE.test(String(b.old)) || sha256b64_(String(b.old)) !== p.hash) fail_('รหัสผ่านเดิมไม่ถูกต้อง', 401);
  } else fail_('กรุณากรอกรหัสผ่านเดิม');
  const hash = 'pbkdf2s$10000$' + salt + '$' + sha256b64_(key);
  // ผู้ใช้จากทะเบียนกลาง: ต้องส่งรหัสใหม่ไปหน้าเว็บรวมให้สำเร็จก่อน (ไม่งั้นรอบซิงค์ถัดไปจะเขียนทับด้วยรหัสเดิม)
  let pushed = false;
  if (me.source === 'portal') {
    if (!me.ext_id || !prop_('SYNC_KEY')) fail_('ยังเชื่อมทะเบียนกลางไม่ได้ — กรุณาเปลี่ยนรหัสผ่านที่หน้าเว็บรวมแทน', 503);
    let code = 0;
    try {
      code = UrlFetchApp.fetch(CONF.PORTAL_URL + '/api/sync/password', {
        method: 'post', contentType: 'application/json', muteHttpExceptions: true,
        headers: { 'X-Sync-Key': prop_('SYNC_KEY') }, payload: JSON.stringify({ id: me.ext_id, hash: hash }),
      }).getResponseCode();
    } catch (e) { }
    if (code !== 200) fail_('ส่งรหัสผ่านใหม่ไปทะเบียนกลางไม่สำเร็จ กรุณาลองใหม่ หรือเปลี่ยนที่หน้าเว็บรวม', 502);
    pushed = true;
  }
  updateUser_(me.id, { hash: hash, updated_at: iso_() });
  log_(me, 'passwd', pushed ? 'ส่งรหัสใหม่ไปทะเบียนกลางแล้ว' : '');
  return { token: sign_({ u: me.id, e: Date.now() + CONF.TOKEN_HOURS * 3600e3, h: hashParts_(hash).hash.slice(0, 8) }), pushed: pushed };
}

function updateUser_(id, patch) {
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const idx = rowIndex_('users'), row = idx[id];
    if (!row) fail_('ไม่พบผู้ใช้');
    const o = Object.assign(readRow_('users', row), patch);
    writeRow_('users', row, o);
    bump_('uv'); _users = null;
    return o;
  } finally { lock.releaseLock(); }
}

/** ซิงค์ผู้ใช้จากหน้าเว็บรวม (ทะเบียนกลาง) */
function syncUsers_(force, minGapMs) {
  const key = prop_('SYNC_KEY');
  if (!key) return { ok: false, msg: 'ยังไม่ได้ตั้ง SYNC_KEY (Script properties)' };
  const last = Number(prop_('user_sync_at') || 0), gap = minGapMs || CONF.USER_SYNC_MIN * 60e3;
  if (!force && Date.now() - last < gap) return { ok: true, msg: 'เพิ่งซิงค์ไปเมื่อสักครู่', skipped: true };
  setProp_('user_sync_at', Date.now());
  const r = UrlFetchApp.fetch(CONF.PORTAL_URL + '/api/sync/users', { headers: { 'X-Sync-Key': key }, muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) return { ok: false, msg: 'หน้าเว็บรวมตอบกลับ ' + r.getResponseCode() };
  const data = JSON.parse(r.getContentText());
  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    const rows = readAll_('users'), before = JSON.stringify(rows);
    const localNames = {}; rows.filter(u => u.source === 'local').forEach(u => { localNames[String(u.username).toLowerCase()] = 1; });
    const byExt = {}; rows.filter(u => u.source === 'portal').forEach(u => { byExt[u.ext_id] = u; });
    const seen = {};
    let added = 0, usersChanged = false;
    (data.users || []).forEach(p => {
      const uname = String(p.username || '').trim();
      if (!uname || localNames[uname.toLowerCase()]) return;
      const ext = String(p.id); seen[ext] = 1;
      let u = byExt[ext];
      if (!u) { u = { id: 'p' + ext, ext_id: ext, source: 'portal', role: '', last_login: '' }; rows.push(u); added++; }
      u.username = uname; u.full_name = p.full_name || uname; u.position = p.position || ''; u.portal_role = p.role || 'teacher';
      u.hash = String(p.password_hash || '').indexOf('pbkdf2s$') === 0 ? p.password_hash : u.hash || 'disabled$';
      u.active = 1; u.updated_at = p.updated_at || u.updated_at || '';
    });
    let off = 0;
    rows.forEach(u => { if (u.source === 'portal' && !seen[u.ext_id] && String(u.active) === '1') { u.active = 0; off++; } });
    if (JSON.stringify(rows.map(u => SHEETS.users.reduce((o, c) => (o[c] = cell_(u[c]), o), {}))) !== before) {
      writeAll_('users', rows); bump_('uv'); _users = null; usersChanged = true;
    }
    // ชั้นเรียนจากหน้าเว็บรวม → ใช้เรียงลำดับชั้นในตัวกรอง
    const classes = (data.classes || []).map(c => c.name).filter(Boolean);
    if (classes.length && JSON.stringify(classes) !== prop_('classes')) { setProp_('classes', JSON.stringify(classes)); bump_('sv'); }
    lock.releaseLock();
    if (usersChanged) { try { relinkImported_(); } catch (e) { console.error('relink', e); } }
    return { ok: true, msg: 'ผู้ใช้ ' + (data.users || []).length + ' คน (ใหม่ ' + added + ', ปิด ' + off + ')', added: added };
  } finally { try { lock.releaseLock(); } catch (e) { } }
}

/** ซิงค์รายชื่อนักเรียนจากระบบประเมินสมรรถนะ */
function syncStudents_(force) {
  const key = prop_('SYNC_KEY');
  if (!key) return { ok: false, msg: 'ยังไม่ได้ตั้ง SYNC_KEY (Script properties)' };
  const last = Number(prop_('stu_sync_at') || 0);
  if (!force && Date.now() - last < CONF.STUDENT_SYNC_HOURS * 3600e3) return { ok: true, msg: 'เพิ่งซิงค์ไปเมื่อสักครู่', skipped: true };
  setProp_('stu_sync_at', Date.now());
  const ver = force ? '' : prop_('stu_ver');
  const r = UrlFetchApp.fetch(CONF.COMPETENCY_URL + '/api/sync/students?v=' + encodeURIComponent(ver), { headers: { 'X-Sync-Key': key }, muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) return { ok: false, msg: 'ระบบประเมินสมรรถนะตอบกลับ ' + r.getResponseCode() };
  const data = JSON.parse(r.getContentText());
  if (data.unchanged) return { ok: true, msg: 'รายชื่อนักเรียนไม่เปลี่ยน' };
  const list = (data.students || []).map(s => ({ id: String(s[0]), cls: String(s[1] || ''), no: String(s[2] == null ? '' : s[2]), name: String(s[3] || '') }));
  if (!list.length) return { ok: false, msg: 'ไม่ได้รับรายชื่อนักเรียน' };
  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    writeAll_('students', list);
    setProp_('stu_ver', data.ver || '');
    bump_('sv');
  } finally { lock.releaseLock(); }
  try { relinkImported_(); } catch (e) { console.error('relink', e); }
  return { ok: true, msg: 'นักเรียน ' + list.length + ' คน' };
}

/* ================================================================== */
/* boot — ข้อมูลทั้งหมดที่หน้าเว็บต้องใช้ (ส่งเฉพาะส่วนที่เปลี่ยน)         */
/* ================================================================== */
function recToRow_(r) { return SHEETS.records.map(c => r[c] === undefined ? '' : r[c]); }
function dataPayload_() {
  const dv = prop_('dv') || '1', key = 'data:' + dv, hit = cacheGet_(key);
  if (hit) return JSON.parse(hit);
  const s = getSettings_();
  const p = {
    dv: Number(dv),
    cols: SHEETS.records,
    rows: readAll_('records').map(recToRow_),
    lookups: readAll_('lookups').map(l => [l.id, l.kind, l.name, Number(l.points) || 0, l.color, l.icon, Number(l.sort) || 0, String(l.active) === '1' ? 1 : 0]),
    settings: SETTING_KEYS.reduce((o, k) => (o[k] = s[k] === undefined ? '' : s[k], o), {}),
  };
  cachePut_(key, JSON.stringify(p));
  return p;
}
function usersPayload_(full) {
  return users_().map(u => [u.id, u.full_name, u.position, roleOf_(u), String(u.active) === '1' ? 1 : 0, u.source, full ? u.username : '', full ? u.last_login : '', full ? u.role : '']);
}
function studentsPayload_() {
  const sv = prop_('sv') || '1', key = 'stu:' + sv, hit = cacheGet_(key);
  if (hit) return JSON.parse(hit);
  let classes = [];
  try { classes = JSON.parse(prop_('classes') || '[]'); } catch (e) { }
  const p = { sv: Number(sv), classes: classes, list: readAll_('students').map(s => [s.id, s.cls, Number(s.no) || 0, s.name]) };
  cachePut_(key, JSON.stringify(p));
  return p;
}

function boot_(me, b) {
  const props = PropertiesService.getScriptProperties().getProperties();
  const dv = Number(props.dv || 1), uv = Number(props.uv || 1), sv = Number(props.sv || 1);
  const res = { me: me ? meOut_(me) : null, dv: dv, uv: uv, sv: sv, weak: !!me && me.hash === CONF.DEFAULT_ADMIN_HASH };
  const cdv = Number(b.dv || 0);
  if (cdv !== dv) {
    let delta = null;
    if (cdv > 0 && cdv < dv) {
      let chg = [];
      try { chg = JSON.parse(props.chg || '[]'); } catch (e) { }
      const need = chg.filter(c => c[0] > cdv);
      if (need.length === dv - cdv && !need.some(c => c[3])) {
        const ch = {}, del = {};
        need.forEach(c => { c[1].forEach(id => { ch[id] = 1; delete del[id]; }); c[2].forEach(id => { del[id] = 1; delete ch[id]; }); });
        const full = dataPayload_();
        delta = { rows: full.rows.filter(r => ch[r[0]]), del: Object.keys(del) };
      }
    }
    if (delta) res.delta = delta; else res.data = dataPayload_();
  }
  if (Number(b.uv || 0) !== uv) res.users = usersPayload_(!!me && me._role === 'admin');
  if (Number(b.sv || 0) !== sv) res.students = studentsPayload_();
  return res;
}

/* ================================================================== */
/* บันทึก / แก้ไข / ลบ ผลงาน                                             */
/* ================================================================== */
function str_(v, n) { return String(v == null ? '' : v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, n || 300); }
function cleanPeople_(arr, max) {
  return (Array.isArray(arr) ? arr : []).slice(0, max || 300).map(p => ({
    t: ['s', 't', 'x'].indexOf(p && p.t) >= 0 ? p.t : 'x', id: str_(p.id, 60), n: str_(p.n, 120), c: str_(p.c, 30),
  })).filter(p => p.n);
}
function canEdit_(me, r) {
  if (!me || me._role === 'guest') return false;
  if (me._role === 'admin' || me._role === 'approver') return true;
  return me._role === 'teacher' && r.created_by === me.id;
}
/** ผู้บันทึกที่ไม่ได้เข้าสู่ระบบ: ต้องกรอกชื่อ + กันสแปม (ช่องดักบอท, จำกัดจำนวนครั้ง) */
function guest_(b) {
  if (getSettings_().allow_guest === '0') fail_('ระบบปิดการบันทึกโดยไม่เข้าสู่ระบบ — กรุณาเข้าสู่ระบบก่อน', 401);
  if (b.hp) fail_('ข้อมูลไม่ถูกต้อง');
  const name = str_(b.by, 80);
  if (name.length < 3) fail_('กรุณากรอกชื่อ - สกุล ผู้บันทึก');
  const c = CacheService.getScriptCache(), k1 = 'guest:all', k2 = 'guest:' + name;
  const n1 = Number(c.get(k1) || 0), n2 = Number(c.get(k2) || 0);
  if (n1 >= 60 || n2 >= 20) fail_('มีการบันทึกถี่เกินไป กรุณารอสักครู่แล้วลองใหม่', 429);
  c.put(k1, String(n1 + 1), 600); c.put(k2, String(n2 + 1), 600);
  return { id: 'guest', _role: 'guest', full_name: name, username: '' };
}
/** บัตรอนุญาตแนบไฟล์ให้รายการที่เพิ่งบันทึก (ผู้ไม่ได้เข้าสู่ระบบ) อายุ 3 ชั่วโมง */
function ticket_(rid) {
  const exp = Date.now() + 3 * 3600e3;
  return exp + '.' + Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature('up|' + rid + '|' + exp, secret_()));
}
function ticketOk_(rid, tk) {
  const p = String(tk || '').split('.');
  if (p.length !== 2 || Number(p[0]) < Date.now()) return false;
  return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature('up|' + rid + '|' + p[0], secret_())) === p[1];
}
function lookupIds_() {
  const ids = {}; dataPayload_().lookups.forEach(l => { ids[l[0]] = l[1]; }); return ids;
}

function saveRecs_(me, b) {
  const isGuest = me._role === 'guest';
  if (!isGuest) need_(me, 'teacher');
  const list = Array.isArray(b.recs) ? b.recs.slice(0, isGuest ? 40 : 80) : [];
  if (!list.length) fail_('ไม่มีข้อมูลที่จะบันทึก');
  const s = getSettings_(), lk = lookupIds_(), now = iso_();
  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    const idx = rowIndex_('records');
    const out = [], toAppend = [];
    list.forEach(x => {
      const title = str_(x.title, 300);
      if (!title) fail_('กรุณากรอกชื่อผลงาน / รายการ');
      ['level_id', 'cat_id', 'group_id'].forEach(k => { if (!lk[x[k]]) fail_('กรุณาเลือก ระดับ / ประเภทผลงาน / กลุ่มสาระ ให้ครบ'); });
      const date = /^\d{4}-\d\d-\d\d$/.test(String(x.date || '')) ? String(x.date) : Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy-MM-dd');
      const tm = termOf_(new Date(date + 'T12:00:00+07:00'), s);
      const people = cleanPeople_(x.people, 300);
      if (!people.length) fail_('กรุณาเพิ่มผู้ได้รับรางวัลอย่างน้อย 1 รายการ');
      const r = {
        year: /^\d{4}$/.test(String(x.year || '')) ? String(x.year) : String(tm.year),
        term: ['1', '2', '3'].indexOf(String(x.term)) >= 0 ? String(x.term) : String(tm.term),
        date: date, title: title, award_id: lk[x.award_id] === 'award' ? x.award_id : '', award_text: str_(x.award_text, 200),
        level_id: x.level_id, cat_id: x.cat_id, group_id: x.group_id, organizer: str_(x.organizer, 200),
        kind: ['s', 't', 'o'].indexOf(x.kind) >= 0 ? x.kind : 's',
        people: JSON.stringify(people), coaches: JSON.stringify(cleanPeople_(x.coaches, 30)),
        link: /^https?:\/\//i.test(String(x.link || '')) ? str_(x.link, 500) : '', note: str_(x.note, 2000),
        updated_by: me.id, updated_at: now,
      };
      if (x.id) {
        if (!idx[x.id]) fail_('ไม่พบรายการที่จะแก้ไข (อาจถูกลบไปแล้ว)');
        const old = readRow_('records', idx[x.id]);
        if (!canEdit_(me, old)) fail_('ไม่มีสิทธิ์แก้ไขรายการนี้ (แก้ได้เฉพาะผู้บันทึกที่เข้าสู่ระบบ หรือผู้ดูแล)', 403);
        const moved = old.group_id !== r.group_id || String(old.year) !== String(r.year);
        const o = Object.assign(old, r);
        writeRow_('records', idx[x.id], o);
        if (moved) moveFiles_(o);
        out.push(o);
      } else {
        const o = Object.assign(r, {
          id: newId_('r'), files: '[]', created_by: me.id, created_at: now, review_note: '', reviewed_by: '', reviewed_at: '',
          status: 'approved', submitter: isGuest ? me.full_name : '',
        });
        toAppend.push(o); out.push(o);
      }
    });
    appendRows_('records', toAppend);
    const v = bumpData_(out.map(o => o.id), [], false);
    log_(me, 'save', (isGuest ? '(ไม่ได้เข้าสู่ระบบ) ' : '') + out.length + ' รายการ: ' + out[0].title);
    const tickets = {}; if (isGuest) out.forEach(o => { tickets[o.id] = ticket_(o.id); });
    return Object.assign({ rows: out.map(recToRow_), tickets: tickets }, v);
  } finally { lock.releaseLock(); }
}

/* ---------- ไฟล์ ---------- */
function root_() {
  const id = (getSettings_().root_folder || '').trim() || CONF.ROOT_FOLDER_ID;
  return DriveApp.getFolderById(id);
}
/** โฟลเดอร์ไฟล์: <ROOT>/<กลุ่มสาระ/งาน>/ปีการศึกษา <ปี>/ — จำ id ไว้ใน Script property "folders" */
function safeName_(t) { return String(t || '').replace(/[\\/:*?"<>|#%]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80); }
function folderMap_() { try { return JSON.parse(prop_('folders') || '{}'); } catch (e) { return {}; } }
function folderFor_(groupId, year, groupName) {
  const map = folderMap_(), rootId = (getSettings_().root_folder || '').trim() || CONF.ROOT_FOLDER_ID;
  const gName = safeName_(groupName || dataPayload_().lookups.filter(l => l[0] === groupId).map(l => l[2])[0]) || 'ไม่ระบุกลุ่มสาระ';
  const kG = rootId + '|g|' + (groupId || '-'), kY = kG + '|' + year;
  if (map[kY]) { try { return DriveApp.getFolderById(map[kY]); } catch (e) { } }
  const getSub = (parent, name) => { const it = parent.getFoldersByName(name); return it.hasNext() ? it.next() : parent.createFolder(name); };
  let g = null;
  if (map[kG]) { try { g = DriveApp.getFolderById(map[kG]); } catch (e) { g = null; } }
  if (!g) g = getSub(root_(), gName);
  const y = getSub(g, 'ปีการศึกษา ' + year);
  map[kG] = g.getId(); map[kY] = y.getId();
  setProp_('folders', JSON.stringify(map));
  return y;
}
/** ย้ายไฟล์ของรายการไปโฟลเดอร์ใหม่ (เมื่อแก้กลุ่มสาระ/ปีการศึกษา) */
function moveFiles_(r) {
  const files = JSON.parse(r.files || '[]');
  if (!files.length) return;
  const dest = folderFor_(r.group_id, r.year);
  files.forEach(f => { try { DriveApp.getFileById(f.id).moveTo(dest); } catch (e) { } });
}
/** ชื่อไฟล์อ่านง่าย: วันที่_ชื่อผลงาน_ชื่อคน.นามสกุล */
function fileName_(r, p, orig) {
  const ext = (/\.([a-z0-9]{2,5})$/i.exec(orig) || [])[1] || 'jpg';
  let who = '';
  try { const ps = JSON.parse(r.people || '[]'); who = p >= 0 && ps[p] ? ps[p].n : ps.length === 1 ? ps[0].n : ''; } catch (e) { }
  return [r.date, safeName_(r.title).slice(0, 60), safeName_(who)].filter(Boolean).join('_') + '.' + ext.toLowerCase();
}
function upload_(me, b) {
  const rid = String(b.rid || '');
  const idx0 = rowIndex_('records');
  if (!idx0[rid]) fail_('ไม่พบรายการที่จะแนบไฟล์');
  const rec0 = readRow_('records', idx0[rid]);
  if (!canEdit_(me, rec0) && !ticketOk_(rid, b.tk)) fail_('ไม่มีสิทธิ์แนบไฟล์ในรายการนี้', 403);
  const mime = String(b.mime || 'application/octet-stream');
  if (!/^(image\/(jpeg|png|webp|gif)|application\/pdf)$/.test(mime)) fail_('รองรับเฉพาะไฟล์รูปภาพ (JPG/PNG/WEBP) และ PDF');
  const bytes = Utilities.base64Decode(String(b.data || ''));
  const maxMb = Number(getSettings_().max_file_mb) || CONF.MAX_FILE_MB;
  if (!bytes.length) fail_('ไฟล์ว่างเปล่า');
  if (bytes.length > maxMb * 1048576) fail_('ไฟล์ใหญ่เกิน ' + maxMb + ' MB');
  const name = str_(b.name, 120).replace(/[\\/:*?"<>|]/g, '_') || 'file';
  const file = folderFor_(rec0.group_id, rec0.year).createFile(Utilities.newBlob(bytes, mime, fileName_(rec0, Number(b.p), name)));
  try { file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); }
  catch (e) { try { file.setSharing(DriveApp.Access.DOMAIN_WITH_LINK, DriveApp.Permission.VIEW); } catch (e2) { } }
  file.setDescription(rec0.title);
  const meta = { id: file.getId(), n: name, m: mime, s: bytes.length, p: Number(b.p) >= 0 ? Number(b.p) : -1 };
  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    const idx = rowIndex_('records'), row = idx[rid];
    if (!row) { file.setTrashed(true); fail_('รายการถูกลบไปแล้ว'); }
    const r = readRow_('records', row);
    const files = JSON.parse(r.files || '[]');
    if (files.length >= 200) { file.setTrashed(true); fail_('แนบไฟล์ได้ไม่เกิน 200 ไฟล์ต่อรายการ'); }
    files.push(meta);
    r.files = JSON.stringify(files); r.updated_at = iso_(); r.updated_by = me.id;
    writeRow_('records', row, r);
    const v = bumpData_([rid], [], false);
    return Object.assign({ file: meta, row: recToRow_(r) }, v);
  } finally { lock.releaseLock(); }
}
function delFile_(me, b) {
  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    const idx = rowIndex_('records'), row = idx[String(b.rid || '')];
    if (!row) fail_('ไม่พบรายการ');
    const r = readRow_('records', row);
    if (!canEdit_(me, r)) fail_('ไม่มีสิทธิ์ลบไฟล์นี้', 403);
    const files = JSON.parse(r.files || '[]'), f = files.find(x => x.id === b.fid);
    if (!f) fail_('ไม่พบไฟล์');
    try { DriveApp.getFileById(f.id).setTrashed(true); } catch (e) { }
    r.files = JSON.stringify(files.filter(x => x.id !== b.fid)); r.updated_at = iso_(); r.updated_by = me.id;
    writeRow_('records', row, r);
    const v = bumpData_([r.id], [], false);
    log_(me, 'delfile', r.title + ' · ' + f.n);
    return Object.assign({ row: recToRow_(r) }, v);
  } finally { lock.releaseLock(); }
}
function delRecs_(me, b) {
  const ids = (Array.isArray(b.ids) ? b.ids : [b.id]).map(String).filter(Boolean).slice(0, 200);
  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    const idx = rowIndex_('records'), sh = sh_('records'), rows = [];
    ids.forEach(id => {
      if (!idx[id]) return;
      const r = readRow_('records', idx[id]);
      if (!canEdit_(me, r)) fail_('ไม่มีสิทธิ์ลบรายการ "' + r.title + '"', 403);
      rows.push({ row: idx[id], r: r });
    });
    rows.sort((a, c) => c.row - a.row).forEach(x => {
      JSON.parse(x.r.files || '[]').forEach(f => { try { DriveApp.getFileById(f.id).setTrashed(true); } catch (e) { } });
      sh.deleteRow(x.row);
    });
    const v = bumpData_([], rows.map(x => x.r.id), false);
    log_(me, 'delete', rows.length + ' รายการ' + (rows[0] ? ': ' + rows[0].r.title : ''));
    return Object.assign({ deleted: rows.map(x => x.r.id) }, v);
  } finally { lock.releaseLock(); }
}

/** นำเข้าหลายรายการ (จากไฟล์ CSV ในหน้าแอดมิน) */
function importRecs_(me, b) {
  const list = Array.isArray(b.recs) ? b.recs.slice(0, 500) : [];
  const s = getSettings_(), lk = lookupIds_(), now = iso_(), rows = [];
  list.forEach(x => {
    const title = str_(x.title, 300), people = cleanPeople_(x.people, 300);
    if (!title || !people.length || !lk[x.level_id] || !lk[x.cat_id] || !lk[x.group_id]) return;
    const date = /^\d{4}-\d\d-\d\d$/.test(String(x.date || '')) ? String(x.date) : '';
    const tm = date ? termOf_(new Date(date + 'T12:00:00+07:00'), s) : { year: s.cur_year, term: s.cur_term };
    rows.push({
      id: newId_('i'), year: /^\d{4}$/.test(String(x.year || '')) ? String(x.year) : String(tm.year),
      term: ['1', '2', '3'].indexOf(String(x.term)) >= 0 ? String(x.term) : String(tm.term), date: date, title: title,
      award_id: lk[x.award_id] === 'award' ? x.award_id : '', award_text: str_(x.award_text, 200), level_id: x.level_id, cat_id: x.cat_id, group_id: x.group_id,
      organizer: str_(x.organizer, 200), kind: ['s', 't', 'o'].indexOf(x.kind) >= 0 ? x.kind : 's', people: JSON.stringify(people), coaches: JSON.stringify(cleanPeople_(x.coaches, 30)),
      files: '[]', link: /^https?:\/\//i.test(String(x.link || '')) ? str_(x.link, 500) : '', note: str_(x.note, 2000), status: 'approved', review_note: '', submitter: '',
      reviewed_by: '', reviewed_at: '', created_by: me.id, created_at: now, updated_by: me.id, updated_at: now,
    });
  });
  if (!rows.length) fail_('ไม่มีแถวที่นำเข้าได้ (ตรวจชื่อผลงาน ผู้ได้รับ ระดับ ประเภท กลุ่มสาระ)');
  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    appendRows_('records', rows);
    const v = bumpData_(rows.map(r => r.id), [], false);
    log_(me, 'import', rows.length + ' รายการ');
    return Object.assign({ rows: rows.map(recToRow_), n: rows.length, skipped: list.length - rows.length }, v);
  } finally { lock.releaseLock(); }
}

/* ================================================================== */
/* แอดมิน: ข้อมูลพื้นฐาน / ตั้งค่า / ผู้ใช้                                 */
/* ================================================================== */
function lookupSave_(me, b) {
  const x = b.item || {};
  if (KINDS.indexOf(x.kind) < 0) fail_('ประเภทข้อมูลไม่ถูกต้อง');
  const name = str_(x.name, 150);
  if (!name) fail_('กรุณากรอกชื่อ');
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const rows = readAll_('lookups');
    if (rows.some(r => r.kind === x.kind && r.name === name && r.id !== x.id)) fail_('มีชื่อนี้อยู่แล้ว');
    let r = x.id ? rows.find(o => o.id === x.id) : null;
    if (!r) { r = { id: newId_(x.kind[0]), kind: x.kind, sort: rows.filter(o => o.kind === x.kind).length + 1 }; rows.push(r); }
    if (r.kind === 'group' && r.name && r.name !== name) { // เปลี่ยนชื่อโฟลเดอร์ใน Drive ตาม
      const map = folderMap_();
      Object.keys(map).forEach(k => { if (/\|g\|[^|]+$/.test(k) && k.split('|')[2] === r.id) { try { DriveApp.getFolderById(map[k]).setName(safeName_(name)); } catch (e) { } } });
    }
    r.name = name; r.points = Math.max(0, Math.min(100, Number(x.points) || 0)); r.color = /^#[0-9a-f]{6}$/i.test(String(x.color)) ? x.color : '#10b981';
    r.icon = /^[a-z0-9-]{1,40}$/.test(String(x.icon || '')) ? x.icon : 'star'; r.active = x.active === 0 || x.active === '0' ? 0 : 1;
    writeAll_('lookups', rows);
    const v = bumpData_([], [], true);
    log_(me, 'lookup', r.name);
    return v;
  } finally { lock.releaseLock(); }
}
function lookupDel_(me, b) {
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const rows = readAll_('lookups'), r = rows.find(o => o.id === b.id);
    if (!r) fail_('ไม่พบรายการ');
    const used = readAll_('records').some(x => x.level_id === r.id || x.cat_id === r.id || x.group_id === r.id || x.award_id === r.id);
    if (used) { r.active = 0; writeAll_('lookups', rows); }
    else writeAll_('lookups', rows.filter(o => o.id !== r.id));
    const v = bumpData_([], [], true);
    log_(me, 'lookup_del', r.name + (used ? ' (มีผลงานใช้อยู่ → ซ่อนแทน)' : ''));
    return Object.assign({ hidden: used }, v);
  } finally { lock.releaseLock(); }
}
function lookupOrder_(me, b) {
  const ids = Array.isArray(b.ids) ? b.ids.map(String) : [];
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const rows = readAll_('lookups');
    rows.forEach(r => { const i = ids.indexOf(r.id); if (i >= 0) r.sort = i + 1; });
    writeAll_('lookups', rows);
    return bumpData_([], [], true);
  } finally { lock.releaseLock(); }
}
function saveSettings_(me, b) {
  const inp = b.settings || {}, s = Object.assign({}, getSettings_());
  SETTING_KEYS.forEach(k => { if (inp[k] !== undefined) s[k] = str_(inp[k], 300); });
  if (!/^\d\d-\d\d$/.test(s.term1_start) || !/^\d\d-\d\d$/.test(s.term2_start)) fail_('รูปแบบวันเริ่มภาคเรียนต้องเป็น MM-DD');
  if (s.root_folder) { try { DriveApp.getFolderById(s.root_folder).getName(); } catch (e) { fail_('เปิดโฟลเดอร์ Drive ตาม ID ที่ระบุไม่ได้'); } }
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    writeAll_('settings', Object.keys(s).map(k => ({ key: k, value: s[k] })));
    _settings = null;
    const v = bumpData_([], [], true);
    log_(me, 'settings', '');
    return v;
  } finally { lock.releaseLock(); }
}
function userSave_(me, b) {
  const x = b.user || {};
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const rows = readAll_('users');
    let u = x.id ? rows.find(o => o.id === x.id) : null;
    if (x.id && !u) fail_('ไม่พบผู้ใช้');
    if (!u) { // เพิ่มบัญชีภายใน (สำหรับคนที่ไม่มีในทะเบียนกลาง)
      const uname = str_(x.username, 60);
      if (!/^[A-Za-z0-9._@-]{3,60}$/.test(uname)) fail_('ชื่อผู้ใช้ใช้ได้เฉพาะ A-Z 0-9 . _ - @ (3 ตัวขึ้นไป)');
      if (rows.some(o => String(o.username).toLowerCase() === uname.toLowerCase() && String(o.active) === '1')) fail_('ชื่อผู้ใช้นี้มีอยู่แล้ว');
      u = { id: newId_('u'), username: uname, source: 'local', portal_role: '', ext_id: '', last_login: '', active: 1 };
      rows.push(u);
    }
    if (x.role !== undefined) {
      if (x.role && ROLES.indexOf(x.role) < 0) fail_('บทบาทไม่ถูกต้อง');
      if (u.id === me.id && x.role && x.role !== 'admin') fail_('เปลี่ยนบทบาทของตัวเองไม่ได้');
      u.role = x.role || '';
    }
    if (u.source === 'local') {
      if (x.full_name !== undefined) u.full_name = str_(x.full_name, 120) || u.username;
      if (x.position !== undefined) u.position = str_(x.position, 120);
      if (x.active !== undefined) { if (u.id === me.id && !Number(x.active)) fail_('ปิดบัญชีตัวเองไม่ได้'); u.active = Number(x.active) ? 1 : 0; }
      if (x.salt || x.key) {
        if (!SALT_RE.test(String(x.salt)) || !KEY_RE.test(String(x.key))) fail_('รูปแบบรหัสผ่านไม่ถูกต้อง');
        u.hash = 'pbkdf2s$10000$' + x.salt + '$' + sha256b64_(String(x.key));
      }
      if (!u.hash) fail_('กรุณากำหนดรหัสผ่าน');
    }
    u.updated_at = iso_();
    writeAll_('users', rows); bump_('uv'); _users = null;
    log_(me, 'user', u.username + (x.role !== undefined ? ' → ' + (x.role || 'ตามทะเบียนกลาง') : ''));
    return { users: usersPayload_(true), uv: Number(prop_('uv')) };
  } finally { lock.releaseLock(); }
}

/* ================================================================== */
/* บันทึกการใช้งาน / สำรองข้อมูล                                          */
/* ================================================================== */
function logRaw_(user, action, detail) {
  try { appendRows_('log', [{ at: iso_(), user: user, action: action, detail: String(detail || '').slice(0, 300) }]); } catch (e) { }
}
function log_(me, action, detail) {
  logRaw_(me.full_name || me.username, action, detail);
  if (action === 'login') {
    try { const idx = rowIndex_('users'); if (idx[me.id]) sh_('users').getRange(idx[me.id], SHEETS.users.indexOf('last_login') + 1).setValue(iso_()); } catch (e) { }
  }
}
function logs_(b) {
  const sh = sh_('log'), n = sh.getLastRow() - 1, size = 10, page = Math.max(0, Number(b.page) || 0);
  if (n < 1) return { rows: [], total: 0 };
  const end = n - page * size, start = Math.max(1, end - size + 1);
  if (end < 1) return { rows: [], total: n };
  const v = sh.getRange(start + 1, 1, end - start + 1, 4).getValues().reverse();
  return { rows: v.map(r => [cell_(r[0]), cell_(r[1]), cell_(r[2]), cell_(r[3])]), total: n };
}
function trimLog_() {
  const sh = sh_('log'), n = sh.getLastRow();
  if (n > 20000) sh.deleteRows(2, n - 15000);
}
function backup_() {
  const o = {};
  ['records', 'lookups', 'settings'].forEach(n => { o[n] = readAll_(n); });
  o.users = readAll_('users').map(u => { const c = Object.assign({}, u); delete c.hash; return c; });
  o.at = iso_();
  return { backup: o };
}

/* ================================================================== */
/* นำเข้าข้อมูลจากระบบเดิม "ระบบบันทึกผลงานรางวัล v4"                    */
/*  - อ่านจาก Sheet เดิม (อ่านอย่างเดียว) · คัดลอกรูปจาก Drive เดิม (ไม่ย้าย/ไม่ลบของเดิม)  */
/*  - รายการที่นำเข้าแล้วมี id = "L" + id เดิม → รันซ้ำได้ ไม่ซ้ำ                         */
/*  - ใช้ได้จากหน้าเว็บ (แอดมิน > นำเข้า/สำรองข้อมูล) หรือรัน legacyPreview / legacyImport ในตัวแก้ไข */
/* ================================================================== */
const LEGACY = {
  SHEET_ID: '1DT9Yu63e5C20H4DLf1Fhz-BrA9x6X7zo2MLu5ybJi78',
  GID: 705394785,
  FOLDER_ID: '1dmD-Y7AuZAijkv0Bz0NfBwHHNoF43tp_',
  FILE_COLS: [['certificateFile', 'เกียรติบัตร'], ['medalFile', 'เหรียญรางวัล'], ['trophyFile', 'ถ้วยรางวัล'], ['activityFile', 'ภาพกิจกรรม']],
};
const GROUP_KEYS = [
  ['ภาษาไทย', /ภาษาไทย|คัดลายมือ|เรียงความ|กลอน|กาพย์|ร้อยกรอง|อ่านออกเสียง|อาขยาน|เล่านิทาน|คำขวัญ|วรรณคดี|วรรณกรรม|เขียนเรื่อง|ย่อความ|แต่งคำประพันธ์|ภาษาถิ่น/],
  ['คณิตศาสตร์', /คณิต|math|เอแม็ท|a-?math|คิดเลข|ซูโดกุ|sudoku|คำนวณ|เรขาคณิต|ตัวเลข/i],
  ['ภาษาต่างประเทศ', /ภาษาอังกฤษ|english|ภาษาจีน|ภาษาญี่ปุ่น|ภาษาเกาหลี|ภาษาฝรั่งเศส|spelling|crossword|ครอสเวิร์ด|speech|story ?telling|skit|ภาษาต่างประเทศ/i],
  ['วิทยาศาสตร์', /วิทยาศาสตร์|โครงงาน|จรวด|หุ่นยนต์|robot|\bai\b|prompt|ปัญญาประดิษฐ์|คอมพิวเตอร์|โปรแกรม|coding|เทคโนโลยี|สะเต็ม|stem|ดาราศาสตร์|ฟิสิกส์|เคมี|ชีววิทยา|นวัตกรรม|อพวช/i],
  ['สังคม', /สังคม|ประวัติศาสตร์|ภูมิศาสตร์|sdg|พระพุทธ|ศาสนา|ธรรมะ|ประชาธิปไตย|พลเมือง|เศรษฐกิจพอเพียง|มารยาท/i],
  ['พลศึกษา', /กีฬา|ฟุตบอล|ฟุตซอล|วอลเลย์|บาสเกตบอล|แบดมินตัน|เปตอง|กรีฑา|ว่ายน้ำ|เทควันโด|ตะกร้อ|มวย|ยูโด|ปิงปอง|เทเบิลเทนนิส|ชักเย่อ|สุขศึกษา|พลศึกษา|หมากรุก|หมากล้อม/],
  ['ศิลปะ', /ศิลปะ|วาดภาพ|ระบายสี|จิตรกรรม|ดนตรี|ร้องเพลง|ขับร้อง|นาฏศิลป์|รำ|ประติมากรรม|โยธวาทิต|ลูกทุ่ง|การ์ตูน|วงดนตรี|ดนตรีไทย|ปั้น|ภาพยนตร์|หนังสั้น/],
  ['การงานอาชีพ', /การงานอาชีพ|อาชีพ|อาหาร|ขนม|ประดิษฐ์|งานช่าง|เกษตร|แกะสลัก|จัดดอกไม้|มาลัย|พับผ้า|ธุรกิจ/],
  ['กิจกรรมพัฒนาผู้เรียน', /ลูกเสือ|เนตรนารี|ยุวกาชาด|จิตอาสา|ชุมนุม|แนะแนว|สภานักเรียน/],
];
const CAT_KEYS = [
  ['อบรม', /อบรม|สัมมนา|ประชุมเชิงปฏิบัติการ|พัฒนาตนเอง|ผ่านการทดสอบ|ศึกษาดูงาน/],
  ['วิทยากร', /วิทยากร|กรรมการตัดสิน|คณะกรรมการ|ผู้ตัดสิน/],
  ['ครูดีเด่น', /ครูดีเด่น|เชิดชู|ยกย่อง|ผู้บริหารดีเด่น|ครูผู้สอนนักเรียน|ครูผู้ฝึกสอน|ครูผู้ควบคุม|ครูต้นแบบ|ครูผู้สอนดีเด่น/],
  ['กีฬา', GROUP_KEYS[5][1]],
  ['ศิลปะ', GROUP_KEYS[6][1]],
  ['วิทยาศาสตร์', /โครงงาน|นวัตกรรม|วิทยาศาสตร์|หุ่นยนต์|robot|จรวด|\bai\b|prompt|ปัญญาประดิษฐ์|stem|สะเต็ม|สิ่งประดิษฐ์/i],
  ['คุณธรรม', /คุณธรรม|จิตอาสา|ความดี|เยาวชนดีเด่น|ต้นแบบ/],
  ['แข่งขัน', /แข่งขัน|ตอบปัญหา|ทักษะ|ประกวด|โอลิมปิก|สอบ|เหรียญ|ชนะเลิศ/],
];
const normName_ = s => String(s || '').replace(/^\s*(เด็กชาย|เด็กหญิง|ด\.ช\.|ด\.ญ\.|นางสาว|นาย|นาง|น\.ส\.|ว่าที่\s*ร\.?\s*ต\.?\s*(หญิง)?|ดร\.)\s*/, '').replace(/\s+/g, '').toLowerCase();
const cleanName_ = s => String(s || '').replace(/\s+/g, ' ').trim();

function legacyRows_() {
  const ss = SpreadsheetApp.openById(LEGACY.SHEET_ID);
  const sh = ss.getSheets().filter(s => s.getSheetId() === LEGACY.GID)[0] || ss.getSheets()[0];
  const n = sh.getLastRow(), c = sh.getLastColumn();
  if (n < 2) return [];
  const v = sh.getRange(1, 1, n, c).getValues(), H = v[0].map(h => String(h).trim());
  return v.slice(1).map(r => { const o = {}; H.forEach((h, i) => { o[h] = cell_(r[i]).trim(); }); return o; }).filter(o => o.id && o.awardName);
}

/** ตัวช่วยจับคู่ (ใช้ข้อมูลพื้นฐานปัจจุบัน + สร้างรายการใหม่ถ้าจำเป็น) */
function legacyCtx_(dry) {
  const lks = readAll_('lookups');
  const students = readAll_('students'), users = users_();
  const stuBy = {}, stuDup = {};
  students.forEach(s => { const k = normName_(s.name); if (stuBy[k]) stuDup[k] = 1; stuBy[k] = s; });
  const usrBy = {}; users.filter(u => String(u.active) === '1' && u.source === 'portal').forEach(u => { usrBy[normName_(u.full_name)] = u; });
  const created = [];
  const find = (kind, test) => { const l = lks.filter(x => x.kind === kind && String(x.active) === '1').sort((a, b) => Number(a.sort) - Number(b.sort)).filter(x => test(x.name))[0]; return l ? l.id : ''; };
  const ensure = (kind, name, points, color, icon) => {
    const id = find(kind, n => n.replace(/\s+/g, '') === name.replace(/\s+/g, ''));
    if (id) return id;
    const l = { id: (dry ? 'new_' + kind + '_' + lks.length : newId_(kind[0])), kind: kind, name: name, points: points, color: color, icon: icon, sort: lks.filter(x => x.kind === kind).length + 1, active: 1 };
    lks.push(l); created.push(l);
    return l.id;
  };
  return { lks, find, ensure, created, stuBy, stuDup, usrBy, lkName: id => (lks.filter(x => x.id === id)[0] || {}).name || '' };
}
function legacyAward_(t, ctx) {
  t = String(t || '').replace(/\s+/g, ' ').replace(/อันดับที่/g, 'อันดับ');
  const has = s => n => n.indexOf(s) >= 0;
  const gold = () => ctx.find('award', n => n.indexOf('ชนะเลิศ') >= 0 && n.indexOf('รอง') < 0) || ctx.find('award', has('เหรียญทอง'));
  const silver = () => ctx.find('award', has('อันดับ 1')) || ctx.find('award', has('เหรียญเงิน'));
  const bronze = () => ctx.find('award', has('อันดับ 2')) || ctx.find('award', has('ทองแดง'));
  if (/ชมเชย/.test(t)) return ctx.find('award', has('ชมเชย'));
  if (/รองชนะเลิศ ?อันดับ ?1|รองชนะเลิศ ?อันดับ ?หนึ่ง/.test(t)) return silver();
  if (/รองชนะเลิศ ?อันดับ ?2|รองชนะเลิศ ?อันดับ ?สอง/.test(t)) return bronze();
  if (/รองชนะเลิศ/.test(t)) return silver();
  if (/ชนะเลิศ|ถ้วยพระราชทาน/.test(t)) return gold();
  if (/ทองแดง/.test(t)) return bronze();
  if (/เหรียญเงิน/.test(t)) return silver();
  if (/เหรียญทอง/.test(t)) return gold();
  if (/เชิดชู|ยกย่อง|ดีเด่น/.test(t)) return ctx.find('award', has('เชิดชู'));
  if (/เข้าร่วม|ผ่านการ|ผ่านเข้ารอบ|คัดเลือก|อบรม/.test(t)) return ctx.find('award', n => /เข้าร่วม|อบรม/.test(n));
  return '';
}
function legacyGroupGuess_(text, ctx) {
  let best = null, bestN = 0;
  GROUP_KEYS.forEach(g => { const m = text.match(new RegExp(g[1].source, 'g' + (g[1].flags || ''))); const n = m ? m.length : 0; if (n > bestN) { bestN = n; best = g[0]; } });
  return best ? ctx.find('group', n => n.indexOf(best) >= 0) : '';
}
/** แปลง 1 แถวของระบบเดิม → รายการผลงาน (ยังไม่เขียน) */
function legacyMap_(o, ctx) {
  const text = [o.awardName, o.awardReceived, o.notes, o.organizer].join(' ');
  // ระดับ
  const lvName = cleanName_(o.awardLevel) || 'อื่น ๆ';
  const level_id = ctx.find('level', n => n.replace(/\s+/g, '') === lvName.replace(/\s+/g, '')) || ctx.ensure('level', lvName, 1, '#78716c', 'circle');
  // ผลงานของ + กลุ่มสาระ
  const st = cleanName_(o.status);
  let kind = 's', group_id = '';
  if (/นักเรียน/.test(st) && !/ครู/.test(st)) kind = 's';
  else if (/สถานศึกษา|โรงเรียน/.test(st)) kind = 'o';
  else kind = 't';
  const m = /กลุ่มสาระ(?:การเรียนรู้)?\s*(.+)$/.exec(st);
  if (m) { const g = m[1].trim(); group_id = ctx.find('group', n => n.indexOf(g) >= 0 || g.indexOf(n.split(/\s|และ/)[0]) >= 0) || ctx.ensure('group', g, 0, '#64748b', 'book'); }
  else if (/ผู้บริหาร/.test(st)) group_id = ctx.find('group', n => n.indexOf('บริหาร') >= 0) || ctx.ensure('group', 'งานบริหารทั่วไป', 0, '#64748b', 'briefcase');
  else if (/งาน\s*(.+)$/.test(st) && kind === 't') { const g = 'งาน' + /งาน\s*(.+)$/.exec(st)[1].trim(); group_id = ctx.find('group', n => n.replace(/\s+/g, '') === g.replace(/\s+/g, '')) || ctx.ensure('group', g, 0, '#14b8a6', 'people-group'); }
  if (!group_id) group_id = legacyGroupGuess_(text, ctx) || ctx.ensure('group', 'ไม่ระบุกลุ่มสาระ', 0, '#94a3b8', 'circle-question');
  // ประเภทผลงาน
  let cat_id = '';
  for (let i = 0; i < CAT_KEYS.length && !cat_id; i++) if (CAT_KEYS[i][1].test(text)) cat_id = ctx.find('cat', n => n.indexOf(CAT_KEYS[i][0]) >= 0);
  if (!cat_id) cat_id = ctx.find('cat', n => n.indexOf('อื่น') >= 0) || ctx.ensure('cat', 'อื่น ๆ', 0, '#78716c', 'star');
  // ผู้ได้รับ
  const names = String(o.fullName || '').split(/\s*[,،\n]\s*/).map(cleanName_).filter(Boolean);
  let matched = 0;
  const people = names.map(n => {
    const k = normName_(n);
    if (kind !== 't' && ctx.stuBy[k] && !ctx.stuDup[k]) { matched++; const s = ctx.stuBy[k]; return { t: 's', id: s.id, n: s.name, c: s.cls }; }
    if (ctx.usrBy[k]) { matched++; const u = ctx.usrBy[k]; return { t: 't', id: u.id, n: u.full_name, c: '' }; }
    if (kind === 't' || kind === 'o') return { t: 'x', id: '', n: n, c: '' };
    return { t: 'x', id: '', n: n, c: '' };
  });
  if (!people.length) people.push({ t: 'x', id: '', n: kind === 'o' ? (getSettings_().school || 'โรงเรียน') : 'ไม่ระบุชื่อ', c: '' });
  // วันที่ / ปีการศึกษา
  const date = /^\d{4}-\d\d-\d\d$/.test(o.awardDate) ? o.awardDate : '';
  const tm = date ? termOf_(new Date(date + 'T12:00:00+07:00'), getSettings_()) : null;
  const year = /^\d{4}$/.test(o.academicYear) ? o.academicYear : tm ? String(tm.year) : String(getSettings_().cur_year || '');
  // ไฟล์ (รหัสไฟล์ Drive จากคอลัมน์ หรือจาก fileUrls)
  let urls = {}; try { urls = JSON.parse(o.fileUrls || '{}'); } catch (e) { }
  const files = [];
  LEGACY.FILE_COLS.forEach(fc => {
    let ids = String(o[fc[0]] || '').split(/[\s,;]+/).filter(x => /^[\w-]{20,}$/.test(x));
    if (!ids.length && urls[fc[0]]) ids = String(urls[fc[0]]).match(/[-\w]{25,}/g) || [];
    ids.forEach(id => { if (!files.some(f => f.src === id)) files.push({ src: id, label: fc[1] }); });
  });
  const note = /^-?$/.test(o.notes) ? '' : o.notes;
  const now = iso_();
  const rec = {
    id: 'L' + String(o.id).replace(/\W/g, ''), year: year, term: tm ? String(tm.term) : '1', date: date, title: str_(o.awardName, 300),
    award_id: legacyAward_(o.awardReceived, ctx), award_text: /^-?$/.test(o.awardReceived) ? '' : str_(o.awardReceived, 200),
    level_id: level_id, cat_id: cat_id, group_id: group_id, organizer: /^-?$/.test(o.organizer) ? '' : str_(o.organizer, 200), kind: kind,
    people: JSON.stringify(people), coaches: '[]', files: '[]', link: '', note: str_(note, 2000), status: 'approved', review_note: '', reviewed_by: '', reviewed_at: '',
    created_by: 'import', created_at: /^\d{4}-\d\d-\d\dT/.test(o.createdAt) ? o.createdAt : now, updated_by: 'import', updated_at: now, submitter: 'นำเข้าจากระบบเดิม (v4)',
  };
  return { rec: rec, files: files, matched: matched, names: names.length };
}

/** ตรวจก่อนนำเข้า: ไม่เขียนอะไร */
function legacyPreview_() {
  const rows = legacyRows_(), ctx = legacyCtx_(true), idx = rowIndex_('records');
  const sum = { level: {}, kind: {}, group: {}, cat: {}, award: {} };
  let done = 0, files = 0, names = 0, matched = 0;
  const add = (k, v) => { sum[k][v] = (sum[k][v] || 0) + 1; };
  const samples = [];
  rows.forEach(o => {
    const m = legacyMap_(o, ctx);
    if (idx[m.rec.id]) { done++; return; }
    add('level', ctx.lkName(m.rec.level_id)); add('kind', { s: 'นักเรียน', t: 'ครู/บุคลากร', o: 'สถานศึกษา' }[m.rec.kind]);
    add('group', ctx.lkName(m.rec.group_id)); add('cat', ctx.lkName(m.rec.cat_id)); add('award', ctx.lkName(m.rec.award_id) || '(ไม่ระบุ — เก็บข้อความเดิมไว้)');
    files += m.files.length; names += m.names; matched += m.matched;
    if (samples.length < 8) samples.push({ title: m.rec.title, award: m.rec.award_text, level: ctx.lkName(m.rec.level_id), group: ctx.lkName(m.rec.group_id), cat: ctx.lkName(m.rec.cat_id), people: JSON.parse(m.rec.people).map(p => p.n + (p.t !== 'x' ? ' ✓' : '')).join(', '), files: m.files.map(f => f.label).join(', ') });
  });
  let folderOk = true; try { DriveApp.getFolderById(LEGACY.FOLDER_ID).getName(); } catch (e) { folderOk = false; }
  return { total: rows.length, done: done, todo: rows.length - done, files: files, names: names, matched: matched, created: ctx.created.map(l => ({ kind: l.kind, name: l.name })), summary: sum, samples: samples, folderOk: folderOk };
}

/** นำเข้าทีละชุดภายในเวลาที่กำหนด (วินาที) — เรียกซ้ำจนกว่า remaining = 0 */
function legacyImport_(me, budgetSec) {
  const t0 = Date.now(), budget = Math.max(10, Math.min(300, Number(budgetSec) || 60)) * 1000;
  const rows = legacyRows_(), ctx = legacyCtx_(false);
  const idx = rowIndex_('records');
  const todo = rows.filter(o => !idx['L' + String(o.id).replace(/\W/g, '')]);
  let imported = 0, copied = 0; const errors = [];
  const lock = LockService.getScriptLock();
  for (let i = 0; i < todo.length; i++) {
    if (Date.now() - t0 > budget) break;
    const m = legacyMap_(todo[i], ctx);
    if (ctx.created.length) { // บันทึกข้อมูลพื้นฐานที่สร้างใหม่ก่อน
      lock.waitLock(30000);
      try { appendRows_('lookups', ctx.created.splice(0)); } finally { lock.releaseLock(); }
    }
    const metas = [];
    if (m.files.length) {
      const folder = folderFor_(m.rec.group_id, m.rec.year, ctx.lkName(m.rec.group_id));
      m.files.forEach(f => {
        try {
          const src = DriveApp.getFileById(f.src), mime = src.getMimeType();
          const ext = (/\.([a-z0-9]{2,5})$/i.exec(src.getName()) || [])[1] || (mime === 'application/pdf' ? 'pdf' : 'jpg');
          const name = fileName_(m.rec, -1, 'x.' + ext).replace(/(\.[a-z0-9]+)$/i, '_' + f.label + '$1');
          const cp = src.makeCopy(name, folder);
          try { cp.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (e) { try { cp.setSharing(DriveApp.Access.DOMAIN_WITH_LINK, DriveApp.Permission.VIEW); } catch (e2) { } }
          metas.push({ id: cp.getId(), n: f.label + '.' + ext, m: mime, s: src.getSize(), p: -1 });
          copied++;
        } catch (e) { errors.push(m.rec.title.slice(0, 40) + ' · ' + f.label + ': เปิดไฟล์เดิมไม่ได้'); }
      });
    }
    m.rec.files = JSON.stringify(metas);
    lock.waitLock(30000);
    try {
      if (!rowIndex_('records')[m.rec.id]) appendRows_('records', [m.rec]);
    } finally { lock.releaseLock(); }
    imported++;
  }
  const remaining = todo.length - imported;
  if (imported) {
    lock.waitLock(30000);
    try { bumpData_([], [], true); _settings = null; } finally { lock.releaseLock(); }
    log_(me, 'import', 'ระบบเดิม v4: ' + imported + ' รายการ, ไฟล์ ' + copied + (remaining ? ' (เหลือ ' + remaining + ')' : ' (ครบแล้ว)'));
  }
  return { imported: imported, copied: copied, remaining: remaining, total: rows.length, errors: errors.slice(0, 50) };
}

/** รันในตัวแก้ไข Apps Script ได้โดยตรง (ดูผลใน Execution log) */
function legacyPreview() { const r = legacyPreview_(); Logger.log(JSON.stringify(r, null, 1)); return r; }
function legacyImport() {
  let r = { remaining: 1 }, n = 0, c = 0;
  const t0 = Date.now();
  while (r.remaining && Date.now() - t0 < 300000) { r = legacyImport_({ full_name: 'ผู้ดูแล (ตัวแก้ไข Apps Script)', username: 'admin' }, 60); n += r.imported; c += r.copied; if (!r.imported) break; }
  const msg = 'นำเข้า ' + n + ' รายการ ไฟล์ ' + c + ' ไฟล์ · เหลือ ' + r.remaining + (r.remaining ? ' (กด Run อีกครั้งเพื่อทำต่อ)' : ' — ครบแล้ว') + (r.errors && r.errors.length ? '\nไฟล์ที่คัดลอกไม่ได้:\n' + r.errors.join('\n') : '');
  Logger.log(msg); return msg;
}

/** ผลงานที่นำเข้าจากระบบเดิม: ชื่อที่ยังจับคู่ไม่ได้ → ลองจับคู่กับรายชื่อนักเรียน/ครูล่าสุด (เรียกอัตโนมัติหลังซิงค์รายชื่อ) */
function relinkImported_() {
  const recs = readAll_('records').filter(r => r.created_by === 'import');
  if (!recs.length) return 0;
  const ctx = legacyCtx_(true);
  const changed = [];
  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    const idx = rowIndex_('records');
    recs.forEach(r => {
      let ps; try { ps = JSON.parse(r.people || '[]'); } catch (e) { return; }
      let ch = false;
      ps = ps.map(p => {
        if (p.t !== 'x') return p;
        const k = normName_(p.n);
        if (r.kind !== 't' && ctx.stuBy[k] && !ctx.stuDup[k]) { ch = true; const s = ctx.stuBy[k]; return { t: 's', id: s.id, n: s.name, c: s.cls }; }
        if (ctx.usrBy[k]) { ch = true; const u = ctx.usrBy[k]; return { t: 't', id: u.id, n: u.full_name, c: '' }; }
        return p;
      });
      if (ch && idx[r.id]) { r.people = JSON.stringify(ps); writeRow_('records', idx[r.id], r); changed.push(r.id); }
    });
    if (changed.length) bumpData_(changed.length > 40 ? [] : changed, [], changed.length > 40);
  } finally { lock.releaseLock(); }
  return changed.length;
}
/** รันในตัวแก้ไขได้: จับคู่ชื่อผลงานที่นำเข้าจากระบบเดิมใหม่ */
function relinkPeople() { const n = relinkImported_(); Logger.log('จับคู่ชื่อเพิ่ม ' + n + ' รายการ'); return n; }
