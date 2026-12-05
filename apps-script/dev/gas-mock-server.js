/**
 * เซิร์ฟเวอร์จำลอง Google Apps Script สำหรับทดสอบบนเครื่อง (ไม่ต้องใช้บัญชี Google)
 *   node apps-script/dev/gas-mock-server.js        → http://127.0.0.1:8796
 * - เสิร์ฟหน้าเว็บจาก docs/ และรัน Code.gs จริงใน vm โดยจำลอง SpreadsheetApp / DriveApp / CacheService ฯลฯ
 * - ข้อมูลเก็บใน apps-script/dev/.mock-state.json (ลบไฟล์นี้ = เริ่มใหม่)
 * - ผู้ใช้จำลองจากหน้าเว็บรวม: t1, t2, t3, boss (รหัส pass1234) + admin/admin1234 (บัญชีภายใน)
 */
const http = require('http'), fs = require('fs'), path = require('path'), vm = require('vm'), crypto = require('crypto');

const PORT = Number(process.env.PORT || 8796);
const ROOT = path.join(__dirname, '..', '..', 'docs');
const CODE = path.join(__dirname, '..', 'Code.gs');
const STATE_FILE = path.join(__dirname, '.mock-state.json');

let S = { props: { SYNC_KEY: 'x'.repeat(40) }, cache: {}, sheets: {}, drive: { folders: { '1FfVF6kkZgN6M5mdkL1FuHchUCbpPdqTy': { name: 'ไฟล์เกียรติบัตร (จำลอง)', parent: '' } }, files: {} } };
if (fs.existsSync(STATE_FILE)) S = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
const save = () => fs.writeFileSync(STATE_FILE, JSON.stringify(S));

/* ---------------- bytes ---------------- */
const toSigned = buf => Array.from(buf, b => (b > 127 ? b - 256 : b));
const toBuf = v => Buffer.isBuffer(v) ? v : typeof v === 'string' ? Buffer.from(v, 'utf8') : Buffer.from(v.map(b => b & 255));

/* ---------------- Utilities ---------------- */
function fmtDate(d, tz, f) {
  const t = new Date(d.getTime() + 7 * 3600e3); // Asia/Bangkok
  const p = n => String(n).padStart(2, '0');
  return f.replace('yyyy', t.getUTCFullYear()).replace('MM', p(t.getUTCMonth() + 1)).replace('dd', p(t.getUTCDate()));
}
const Utilities = {
  DigestAlgorithm: { SHA_256: 'sha256' }, Charset: { UTF_8: 'utf8' },
  base64Encode: v => toBuf(v).toString('base64'),
  base64Decode: s => toSigned(Buffer.from(s, 'base64')),
  base64EncodeWebSafe: v => toBuf(v).toString('base64').replace(/\+/g, '-').replace(/\//g, '_'),
  base64DecodeWebSafe: s => toSigned(Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64')),
  computeDigest: (alg, v) => toSigned(crypto.createHash(alg).update(toBuf(v)).digest()),
  computeHmacSha256Signature: (v, key) => toSigned(crypto.createHmac('sha256', toBuf(key)).update(toBuf(v)).digest()),
  getUuid: () => crypto.randomUUID(),
  formatDate: fmtDate,
  sleep: () => { },
  newBlob: (data, mime, name) => { const b = toBuf(data); return { getDataAsString: () => b.toString('utf8'), getBytes: () => toSigned(b), _buf: b, _mime: mime, _name: name }; },
};

/* ---------------- Properties / Cache / Lock ---------------- */
const PropertiesService = {
  getScriptProperties: () => ({
    getProperty: k => (k in S.props ? S.props[k] : null),
    setProperty: (k, v) => { S.props[k] = String(v); },
    setProperties: o => { Object.keys(o).forEach(k => { S.props[k] = String(o[k]); }); },
    getProperties: () => ({ ...S.props }),
    deleteProperty: k => { delete S.props[k]; },
  }),
};
const big = v => { if (Buffer.byteLength(String(v)) > 100 * 1024) throw new Error('Argument too large: value (เกิน 100KB เหมือน CacheService จริง)'); };
const CacheService = {
  getScriptCache: () => {
    const get = k => { const e = S.cache[k]; if (!e || e.x < Date.now()) return null; return e.v; };
    return {
      get, put: (k, v, t) => { big(v); S.cache[k] = { v: String(v), x: Date.now() + (t || 600) * 1000 }; },
      putAll: (o, t) => { Object.values(o).forEach(big); Object.keys(o).forEach(k => { S.cache[k] = { v: String(o[k]), x: Date.now() + (t || 600) * 1000 }; }); },
      getAll: keys => keys.reduce((o, k) => { const v = get(k); if (v != null) o[k] = v; return o; }, {}),
      remove: k => { delete S.cache[k]; }, removeAll: ks => ks.forEach(k => delete S.cache[k]),
    };
  },
};
const LockService = { getScriptLock: () => ({ waitLock: () => { }, releaseLock: () => { } }) };

/* ---------------- SpreadsheetApp ---------------- */
function sheetObj(ss, name) {
  const d = () => S.sheets[ss].tabs[name];
  const self = {
    getName: () => name,
    getSheetId: () => d().gid || 0,
    getLastColumn: () => d().rows.reduce((m, r) => Math.max(m, (r || []).length), 0),
    getLastRow: () => { const r = d().rows; for (let i = r.length - 1; i >= 0; i--) if (r[i] && r[i].some(v => v !== '' && v != null)) return i + 1; return 0; },
    getMaxRows: () => d().max,
    insertRowsAfter: (a, n) => { d().max += n; },
    setFrozenRows: () => self,
    deleteRow: r => { d().rows.splice(r - 1, 1); },
    deleteRows: (r, n) => { d().rows.splice(r - 1, n); },
    getRange: (r, c, nr = 1, nc = 1) => {
      if (r + nr - 1 > d().max) throw new Error('Range out of bounds (row ' + (r + nr - 1) + ' > ' + d().max + ')');
      const rng = {
        setNumberFormat: () => rng, setFontWeight: () => rng, setBackground: () => rng,
        getValues: () => { const out = []; for (let i = 0; i < nr; i++) { const row = d().rows[r - 1 + i] || []; const o = []; for (let j = 0; j < nc; j++) o.push(row[c - 1 + j] == null ? '' : row[c - 1 + j]); out.push(o); } return out; },
        setValues: v => { if (v.length !== nr || v[0].length !== nc) throw new Error('setValues dimension mismatch'); v.forEach((row, i) => { const t = d().rows[r - 1 + i] || (d().rows[r - 1 + i] = []); row.forEach((x, j) => { t[c - 1 + j] = x; }); }); for (let i = 0; i < d().rows.length; i++) if (!d().rows[i]) d().rows[i] = []; return rng; },
        setValue: x => rng.setValues([[x]]),
        clearContent: () => { for (let i = 0; i < nr; i++) { const t = d().rows[r - 1 + i]; if (t) for (let j = 0; j < nc; j++) t[c - 1 + j] = ''; } return rng; },
      };
      return rng;
    },
  };
  return self;
}
function ssObj(id) {
  const ss = {
    getId: () => id, getUrl: () => 'http://mock/sheet/' + id,
    getSheetByName: n => (S.sheets[id].tabs[n] ? sheetObj(id, n) : null),
    insertSheet: n => { S.sheets[id].tabs[n] = { rows: [], max: 1000 }; return sheetObj(id, n); },
    getSheets: () => Object.keys(S.sheets[id].tabs).map(n => sheetObj(id, n)),
    deleteSheet: sh => { delete S.sheets[id].tabs[sh.getName()]; },
  };
  return ss;
}
const SpreadsheetApp = {
  create: name => { const id = 'ss' + crypto.randomBytes(6).toString('hex'); S.sheets[id] = { name, tabs: { Sheet1: { rows: [], max: 1000 } } }; return ssObj(id); },
  // จำลองว่าไฟล์ Sheet ตาม id มีอยู่แล้ว (เหมือน Sheet ที่ผู้ใช้สร้างไว้) — มีแท็บเดิมของคนอื่นอยู่ 1 แท็บ
  openById: id => { if (!S.sheets[id]) S.sheets[id] = { name: 'mock', tabs: { 'แท็บเดิมของผู้ใช้': { rows: [['ห้ามแตะ']], max: 1000 } } }; return ssObj(id); },
};

/* ---------------- DriveApp ---------------- */
function fileObj(id) {
  const f = S.drive.files[id];
  if (!f) throw new Error('file not found');
  return { getId: () => id, getName: () => f.name, getMimeType: () => f.mime, getSize: () => (fs.existsSync(path.join(__dirname, '.mock-files', id)) ? fs.statSync(path.join(__dirname, '.mock-files', id)).size : 0),
    makeCopy: (n, folder) => { const nid = 'fl' + crypto.randomBytes(8).toString('hex'); fs.copyFileSync(path.join(__dirname, '.mock-files', id), path.join(__dirname, '.mock-files', nid)); S.drive.files[nid] = { name: n, mime: f.mime, folder: folder.getId(), trashed: false }; return fileObj(nid); },
    setTrashed: v => { f.trashed = !!v; }, setSharing: () => { }, setDescription: d => { f.desc = d; }, moveTo: folder => { f.folder = folder.getId(); } };
}
function folderObj(id) {
  const f = S.drive.folders[id];
  if (!f) throw new Error('folder not found');
  return {
    getId: () => id, getName: () => f.name, setName: n => { f.name = n; },
    getFoldersByName: n => { const list = Object.keys(S.drive.folders).filter(k => S.drive.folders[k].parent === id && S.drive.folders[k].name === n); let i = 0; return { hasNext: () => i < list.length, next: () => folderObj(list[i++]) }; },
    createFolder: n => { const nid = 'fd' + crypto.randomBytes(6).toString('hex'); S.drive.folders[nid] = { name: n, parent: id }; return folderObj(nid); },
    createFile: blob => {
      const nid = 'fl' + crypto.randomBytes(8).toString('hex');
      const dir = path.join(__dirname, '.mock-files'); fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, nid), blob._buf);
      S.drive.files[nid] = { name: blob._name, mime: blob._mime, folder: id, trashed: false };
      return fileObj(nid);
    },
  };
}
const DriveApp = { Access: { ANYONE_WITH_LINK: 1, DOMAIN_WITH_LINK: 2 }, Permission: { VIEW: 1 }, getFolderById: folderObj, getFileById: fileObj };

/* ---------------- UrlFetchApp (จำลองหน้าเว็บรวม + ระบบประเมินสมรรถนะ) ---------------- */
function mkHash(pw) {
  const salt = crypto.randomBytes(16), k = crypto.pbkdf2Sync(pw, salt, 10000, 32, 'sha256');
  return 'pbkdf2s$10000$' + salt.toString('base64') + '$' + crypto.createHash('sha256').update(k).digest('base64');
}
if (!S.portal) {
  S.portal = {
    users: [
      { id: 'pp1', username: 't1', full_name: 'นางสาวสมใจ ใฝ่เรียน', role: 'teacher', position: 'ครู' },
      { id: 'pp2', username: 't2', full_name: 'นายวีระ กล้าหาญ', role: 'teacher', position: 'ครูชำนาญการ' },
      { id: 'pp3', username: 't3', full_name: 'นางมาลี ศรีสุข', role: 'teacher', position: 'ครูชำนาญการพิเศษ' },
      { id: 'pp4', username: 'boss', full_name: 'นายประเสริฐ บริหารดี', role: 'admin', position: 'รองผู้อำนวยการ' },
    ].map(u => ({ ...u, password_hash: mkHash('pass1234'), updated_at: new Date().toISOString() })),
  };
  const fn = ['ณัฐวุฒิ', 'กิตติพงษ์', 'ปิยะนุช', 'สุภาวดี', 'ธนกร', 'ชนิดา', 'อรรถพล', 'พิมพ์ชนก', 'ศุภกร', 'วรรณา', 'ภูมิพัฒน์', 'กมลชนก', 'ธีรเดช', 'จิราพร', 'ปวีณา', 'อนุชา'];
  const ln = ['ใจดี', 'สุขสันต์', 'รักเรียน', 'ทองคำ', 'แสงทอง', 'มีสุข', 'บุญมา', 'ศรีเสาไห้', 'พรหมมา', 'วงศ์ไทย'];
  const students = []; let n = 1;
  for (let lv = 1; lv <= 6; lv++) for (let rm = 1; rm <= 2; rm++) for (let no = 1; no <= 12; no++) {
    const g = (n % 2 ? 'เด็กชาย' : 'เด็กหญิง'); const pre = lv >= 4 ? (n % 2 ? 'นาย' : 'นางสาว') : g;
    students.push(['s' + String(10000 + n), `ม.${lv}/${rm}`, no, `${pre}${fn[(n * 7) % fn.length]} ${ln[(n * 3) % ln.length]}`]); n++;
  }
  S.portal.students = students;
  S.portal.classes = []; for (let lv = 1; lv <= 6; lv++) for (let rm = 1; rm <= 2; rm++) S.portal.classes.push({ id: 'c' + lv + rm, name: `ม.${lv}/${rm}`, sort: lv * 10 + rm });
}
const UrlFetchApp = {
  fetch: (url, o = {}) => {
    const resp = (code, obj) => ({ getResponseCode: () => code, getContentText: () => JSON.stringify(obj) });
    if ((o.headers || {})['X-Sync-Key'] !== S.props.SYNC_KEY) return resp(401, { error: 'unauthorized' });
    if (url.includes('/api/sync/users')) return resp(200, { users: S.portal.users, classes: S.portal.classes, at: new Date().toISOString() });
    if (url.includes('/api/sync/students')) {
      const rows = JSON.stringify(S.portal.students), ver = crypto.createHash('sha256').update(rows).digest('hex').slice(0, 24);
      return new URL(url).searchParams.get('v') === ver ? resp(200, { unchanged: true, ver }) : resp(200, { ver, students: S.portal.students });
    }
    if (url.includes('/api/sync/password')) {
      const b = JSON.parse(o.payload); const u = S.portal.users.find(x => x.id === b.id); if (u) u.password_hash = b.hash; return resp(200, { ok: !!u });
    }
    return resp(404, {});
  },
};

/* ---------------- อื่น ๆ ---------------- */
const ScriptApp = { getProjectTriggers: () => [], deleteTrigger: () => { }, newTrigger: () => { const t = { timeBased: () => t, everyMinutes: () => t, create: () => t }; return t; } };
const ContentService = { MimeType: { JSON: 'json' }, createTextOutput: s => ({ _s: s, setMimeType() { return this; } }) };

function runGas(fn, arg) {
  const ctx = vm.createContext({ Utilities, PropertiesService, CacheService, LockService, SpreadsheetApp, DriveApp, UrlFetchApp, ScriptApp, ContentService, Logger: { log: (...a) => console.log('[Logger]', ...a) }, console, Date, Math, JSON });
  vm.runInContext(fs.readFileSync(CODE, 'utf8') + `\n;globalThis.__r = ${fn}(globalThis.__arg);`, Object.assign(ctx, { __arg: arg }), { filename: 'Code.gs' });
  return ctx.__r;
}

if (!S.props.init_v) { console.log(runGas('setup')); save(); }

/* ---------------- HTTP ---------------- */
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.png': 'image/png', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml' };
http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  if (u.pathname === '/gas' && req.method === 'POST') {
    let body = '';
    req.on('data', c => { body += c; });
    req.on('end', () => {
      const t0 = Date.now();
      let out;
      try { out = runGas('doPost', { postData: { contents: body } })._s; } catch (e) { console.error(e); out = JSON.stringify({ ok: false, error: String(e) }); }
      save();
      let a = ''; try { a = JSON.parse(body).a; } catch (e) { }
      console.log(`${new Date().toLocaleTimeString()} ${a} ${out.length}B ${Date.now() - t0}ms`);
      setTimeout(() => { res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(out); }, 150); // หน่วงเหมือนเซิร์ฟเวอร์จริง
    });
    return;
  }
  // ใส่ข้อมูลระบบเดิมจำลอง: POST {sheetId, gid, rows:[[...header],[...]], files:[{id, name, mime, b64}]}
  if (u.pathname === '/__legacy' && req.method === 'POST') {
    let body = ''; req.on('data', c => { body += c; }); req.on('end', () => {
      const b = JSON.parse(body);
      S.sheets[b.sheetId] = { name: 'legacy', tabs: { 'ชีตเดิม': { rows: b.rows, max: 2000, gid: b.gid } } };
      fs.mkdirSync(path.join(__dirname, '.mock-files'), { recursive: true });
      S.drive.folders[b.folderId] = { name: 'รูปเกียรติบัตรเดิม', parent: '' };
      (b.files || []).forEach(f => { fs.writeFileSync(path.join(__dirname, '.mock-files', f.id), Buffer.from(f.b64, 'base64')); S.drive.files[f.id] = { name: f.name, mime: f.mime, folder: b.folderId, trashed: false }; });
      save(); res.end('ok');
    }); return;
  }
  // เปลี่ยนรายชื่อจำลองของหน้าเว็บรวม/ระบบประเมินสมรรถนะ: POST {users?, students?}
  if (u.pathname === '/__portal' && req.method === 'POST') {
    let body = ''; req.on('data', c => { body += c; }); req.on('end', () => {
      const b = JSON.parse(body);
      if (b.users) S.portal.users = b.users;
      if (b.students) S.portal.students = b.students;
      save(); res.end('ok');
    }); return;
  }
  if (u.pathname === '/__cron') { runGas('cron'); save(); res.end('ok'); return; }
  // ดูโครงสร้างโฟลเดอร์/ไฟล์ใน Drive จำลอง
  if (u.pathname === '/__drive') {
    const kids = pid => Object.keys(S.drive.folders).filter(k => S.drive.folders[k].parent === pid);
    const NL = String.fromCharCode(10);
    const walk = (pid, d) => kids(pid).map(k => '  '.repeat(d) + '📁 ' + S.drive.folders[k].name + NL + Object.keys(S.drive.files).filter(f => S.drive.files[f].folder === k && !S.drive.files[f].trashed).map(f => '  '.repeat(d + 1) + '📄 ' + S.drive.files[f].name + NL).join('') + walk(k, d + 1)).join('');
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end(walk('1FfVF6kkZgN6M5mdkL1FuHchUCbpPdqTy', 0) + NL + 'แท็บใน Sheet: ' + Object.values(S.sheets).map(x => Object.keys(x.tabs).join(', ')).join(' | ')); return;
  }
  if (u.pathname.startsWith('/file/')) {
    const id = u.pathname.slice(6), f = S.drive.files[id], p = path.join(__dirname, '.mock-files', id);
    if (!f || f.trashed || !fs.existsSync(p)) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': f.mime, 'Cache-Control': 'max-age=3600' }); fs.createReadStream(p).pipe(res); return;
  }
  let fp = path.join(ROOT, decodeURIComponent(u.pathname === '/' ? '/index.html' : u.pathname));
  if (!fp.startsWith(ROOT) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) { res.writeHead(404); res.end('not found'); return; }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(fp)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  fs.createReadStream(fp).pipe(res);
}).listen(PORT, '127.0.0.1', () => console.log('mock GAS + docs → http://127.0.0.1:' + PORT));
