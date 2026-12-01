/**
 * ทดสอบบนเครื่อง: จำลอง Google Apps Script (Sheet / Drive / Cache / Properties / UrlFetch)
 * แล้วรัน apps-script/Code.gs จริง + เสิร์ฟหน้าเว็บ docs/ ที่ http://127.0.0.1:8796
 *  - API: POST /gas (เหมือน .../exec)   - ไฟล์: GET /file/<id>?sz=w480
 *  - ข้อมูลจำลองเก็บที่ apps-script/dev/.mock-state.json (ลบไฟล์นี้ = เริ่มใหม่)
 *  - ผู้ใช้ทดสอบ: admin / admin1234 (ผู้ดูแล), teacher / teacher1234 (ครู)
 *  - ข้อมูลระบบเดิมจำลอง: apps-script/dev/legacy-sample.json (ถ้ามี)
 * ใช้เฉพาะทดสอบ — ไม่ได้ขึ้น GitHub Pages
 */
const vm = require('vm'), fs = require('fs'), path = require('path'), http = require('http'), crypto = require('crypto');
const ROOT = path.resolve(__dirname, '..', '..');
const STATE_FILE = path.join(__dirname, '.mock-state.json');
const PORT = +process.env.PORT || 8796;

/* ---------- สถานะจำลอง ---------- */
let S = { props: {}, sheets: {}, drive: { folders: {}, files: {} }, nextId: 1 };
try { S = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')); } catch { }
const save = () => fs.writeFileSync(STATE_FILE, JSON.stringify(S));
const cache = new Map();
const newId = p => `${p}${(S.nextId++).toString(36).padStart(6, '0')}x${crypto.randomBytes(8).toString('hex')}`;

/* ---------- byte[] แบบ Java (มีเครื่องหมาย) ---------- */
const toSigned = buf => [...buf].map(b => (b > 127 ? b - 256 : b));
const toBuf = v => (typeof v === 'string' ? Buffer.from(v, 'utf8') : Buffer.from(v.map(b => (b < 0 ? b + 256 : b))));
const Utilities = {
  DigestAlgorithm: { SHA_256: 'sha256' },
  base64Encode: v => toBuf(v).toString('base64'),
  base64EncodeWebSafe: v => toBuf(v).toString('base64').replace(/\+/g, '-').replace(/\//g, '_'),
  base64Decode: s => toSigned(Buffer.from(s, 'base64')),
  base64DecodeWebSafe: s => toSigned(Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64')),
  computeDigest: (alg, v) => toSigned(crypto.createHash(alg).update(toBuf(v)).digest()),
  computeHmacSha256Signature: (v, k) => toSigned(crypto.createHmac('sha256', toBuf(k)).update(toBuf(v)).digest()),
  newBlob: (data, type, name) => { const b = toBuf(typeof data === 'string' ? data : data); return { getBytes: () => toSigned(b), getDataAsString: () => b.toString('utf8'), getContentType: () => type || 'application/octet-stream', getName: () => name || 'blob', _buf: b }; },
  formatDate: (d, tz, f) => new Date(d.getTime() + 7 * 3600e3).toISOString().slice(0, 10),
  getUuid: () => crypto.randomUUID(),
  sleep: () => { },
};
const PropertiesService = { getScriptProperties: () => ({
  getProperty: k => (k in S.props ? S.props[k] : null), setProperty: (k, v) => { S.props[k] = String(v); }, deleteProperty: k => { delete S.props[k]; }, getProperties: () => ({ ...S.props }),
}) };
const CacheService = { getScriptCache: () => ({
  get: k => (cache.has(k) ? cache.get(k) : null), put: (k, v) => { cache.set(k, String(v)); }, remove: k => cache.delete(k),
  putAll: o => Object.entries(o).forEach(([k, v]) => cache.set(k, String(v))), getAll: ks => Object.fromEntries(ks.filter(k => cache.has(k)).map(k => [k, cache.get(k)])),
}) };
const LockService = { getScriptLock: () => ({ tryLock: () => true, waitLock: () => { }, releaseLock: () => { } }) };

/* ---------- Spreadsheet ---------- */
function Range(sh, r, c, nr, nc) {
  const grid = S.sheets[sh].rows;
  const ensure = () => { while (grid.length < r - 1 + nr) grid.push([]); };
  return {
    setValues(v) { ensure(); v.forEach((row, i) => row.forEach((x, j) => { grid[r - 1 + i][c - 1 + j] = x === null || x === undefined ? '' : x; })); return this; },
    setValue(x) { return this.setValues([[x]]); },
    getValues() { const o = []; for (let i = 0; i < nr; i++) { const row = []; for (let j = 0; j < nc; j++) row.push((grid[r - 1 + i] || [])[c - 1 + j] ?? ''); o.push(row); } return o; },
    clearContent() { for (let i = 0; i < nr; i++) if (grid[r - 1 + i]) for (let j = 0; j < nc; j++) grid[r - 1 + i][c - 1 + j] = ''; trim(sh); return this; },
    setNumberFormat() { return this; }, setFontWeight() { return this; }, setBackground() { return this; },
  };
}
function trim(sh) { const g = S.sheets[sh].rows; while (g.length && g[g.length - 1].every(x => x === '' || x == null)) g.pop(); }
function Sheet(name) {
  return {
    getName: () => name, getMaxRows: () => Math.max(1000, S.sheets[name].rows.length),
    getLastRow: () => { trim(name); return S.sheets[name].rows.length; },
    getRange: (r, c, nr = 1, nc = 1) => Range(name, r, c, nr, nc),
    getDataRange() { const g = S.sheets[name].rows; return Range(name, 1, 1, g.length, Math.max(0, ...g.map(x => x.length))); },
    setFrozenRows() { }, deleteRow: r => { S.sheets[name].rows.splice(r - 1, 1); },
  };
}
const SS = { getId: () => 'MOCKDB', getUrl: () => 'https://docs.google.com/spreadsheets/d/MOCKDB',
  getSheetByName: n => (S.sheets[n] ? Sheet(n) : null), insertSheet: n => { S.sheets[n] = { rows: [] }; return Sheet(n); },
  getSheets: () => Object.keys(S.sheets).map(Sheet), deleteSheet: sh => { delete S.sheets[sh.getName()]; } };
let LEGACY = null;
try { const j = JSON.parse(fs.readFileSync(path.join(__dirname, 'legacy-sample.json'), 'utf8')); LEGACY = { rows: [j.headers, ...j.rows.map(r => j.headers.map(h => r[h] ?? ''))] }; } catch { }
const SpreadsheetApp = {
  getActiveSpreadsheet: () => null, create: () => SS,
  openById: id => (id === 'MOCKDB' ? SS : { getSheetByName: () => (LEGACY ? { getDataRange: () => ({ getValues: () => LEGACY.rows }) } : null) }),
};

/* ---------- Drive ---------- */
const PNG = () => { // รูปจำลองสำหรับไฟล์ระบบเดิม (SVG)
  const hue = Math.floor(Math.random() * 360);
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="900" height="640"><rect width="900" height="640" fill="hsl(${hue},70%,92%)"/><rect x="20" y="20" width="860" height="600" fill="none" stroke="hsl(${hue},60%,40%)" stroke-width="14"/><text x="450" y="300" font-size="70" text-anchor="middle" font-family="Sarabun">เกียรติบัตร (ระบบเดิม)</text></svg>`);
};
function Folder(id) {
  const f = S.drive.folders[id] || (S.drive.folders[id] = { name: id === 'ROOT' ? 'root' : id, parent: null });
  return {
    getId: () => id, getName: () => f.name, setName: n => { f.name = n; },
    createFolder: name => { const nid = newId('fo'); S.drive.folders[nid] = { name, parent: id }; return Folder(nid); },
    createFile: blob => { const nid = newId('fi'); S.drive.files[nid] = { name: blob.getName(), type: blob.getContentType(), data: blob._buf.toString('base64'), parent: id, shared: false, trashed: false }; return File(nid); },
  };
}
function File(id) {
  let f = S.drive.files[id];
  if (!f && /^LEG/.test(id)) f = S.drive.files[id] = { name: 'legacy.svg', type: 'image/svg+xml', data: PNG().toString('base64'), parent: 'LEGACY', shared: true, trashed: false };
  if (!f) throw new Error('File not found: ' + id);
  return {
    getId: () => id, getName: () => f.name, setName: n => { f.name = n; }, getMimeType: () => f.type, getSize: () => Buffer.from(f.data, 'base64').length,
    moveTo: folder => { f.parent = folder.getId(); }, setSharing: () => { f.shared = true; }, setTrashed: t => { f.trashed = !!t; },
    makeCopy: (name, folder) => { const nid = newId('fi'); S.drive.files[nid] = { ...f, name, parent: folder.getId() }; return File(nid); },
  };
}
const ROOT_ID = '1FfVF6kkZgN6M5mdkL1FuHchUCbpPdqTy';
const DriveApp = { Access: { ANYONE_WITH_LINK: 1 }, Permission: { VIEW: 1 },
  getFolderById: id => { if (id !== ROOT_ID && !S.drive.folders[id]) throw new Error('no folder'); return Folder(id); },
  getFileById: id => (id === 'MOCKDB' ? { moveTo() { } } : File(id)) };

/* ---------- ทะเบียนกลาง / ประเมินสมรรถนะ จำลอง ---------- */
const hashOf = (pw, salt) => { const key = crypto.pbkdf2Sync(pw, Buffer.from(salt, 'base64'), 10000, 32, 'sha256'); return `pbkdf2s$10000$${salt}$${crypto.createHash('sha256').update(key).digest('base64')}`; };
const SALT1 = 'c2FsdHNhbHRzYWx0c2FsdA==', SALT2 = 'dGVhY2hlcnNhbHRzYWx0MQ==';
S.portalUsers = S.portalUsers || [
  { id: 'p_admin', username: 'admin', password_hash: hashOf('admin1234', SALT1), full_name: 'ผู้ดูแลระบบ (ทดสอบ)', role: 'admin', position: 'ผู้ดูแลระบบ' },
  { id: 'p_t1', username: 'teacher', password_hash: hashOf('teacher1234', SALT2), full_name: 'นางสาวปวินดา ทรงมิตร', role: 'teacher', position: 'ครู' },
];
const STUDENTS = [];
const fn = ['ณัฐศักดิ์', 'อธิษฐ์', 'จักริน', 'ปราณนรินทร์', 'สมชาย', 'สมหญิง', 'กมล', 'ปิยะ'];
for (let l = 1; l <= 6; l++) for (let n = 1; n <= 8; n++) STUDENTS.push([`S${l}${n}`, `ม.${l}/1`, n, `${l >= 4 ? 'นาย' : 'เด็กชาย'}${fn[n - 1]} ทดสอบ${l}${n}`]);
const UrlFetchApp = { fetch(url, opt = {}) {
  const res = (code, obj) => ({ getResponseCode: () => code, getContentText: () => JSON.stringify(obj) });
  if (url.endsWith('/api/sync/users')) return res(200, { users: S.portalUsers, classes: [1, 2, 3, 4, 5, 6].map((l, i) => ({ id: 'c' + l, name: `ม.${l}/1`, sort: i })) });
  if (url.includes('/api/sync/students')) return /v=v1/.test(url) ? res(200, { unchanged: true, ver: 'v1' }) : res(200, { ver: 'v1', students: STUDENTS });
  if (url.endsWith('/api/sync/password')) { const b = JSON.parse(opt.payload); const u = S.portalUsers.find(x => x.id === b.id); if (u) u.password_hash = b.hash; return res(200, { ok: !!u }); }
  return res(404, {});
} };
const ScriptApp = { getProjectTriggers: () => [], deleteTrigger() { }, newTrigger: () => { const c = { timeBased: () => c, everyMinutes: () => c, everyHours: () => c, atHour: () => c, everyDays: () => c, after: () => c, create: () => c }; return c; } };
const ContentService = { MimeType: { JSON: 'json' }, createTextOutput: s => ({ setMimeType() { return this; }, getContent: () => s }) };

/* ---------- โหลด Code.gs ---------- */
const ctx = vm.createContext({ Utilities, PropertiesService, CacheService, LockService, SpreadsheetApp, DriveApp, UrlFetchApp, ScriptApp, ContentService, console, Date, Math, JSON });
vm.runInContext(fs.readFileSync(path.join(ROOT, 'apps-script', 'Code.gs'), 'utf8'), ctx, { filename: 'Code.gs' });
const call = (code, vars = {}) => { Object.assign(ctx, vars); const r = vm.runInContext(code, ctx); save(); return r; };
if (!S.props.DB_ID) { S.props.SYNC_KEY = 'mock-sync-key'; console.log(call('setup()')); }
if (process.argv.includes('--import')) console.log('import', JSON.stringify(call('importLegacy()')));

/* ---------- HTTP ---------- */
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.png': 'image/png', '.json': 'application/json', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };
http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (req.method === 'OPTIONS') { res.writeHead(204, { 'Access-Control-Allow-Origin': '*' }); return res.end(); }
  if (url.pathname === '/gas' && req.method === 'POST') {
    let body = ''; req.setEncoding('utf8');
    req.on('data', d => { body += d; });
    req.on('end', () => {
      const t0 = Date.now();
      let out;
      try { out = call('doPost(__e).getContent()', { __e: { postData: { contents: body } } }); }
      catch (e) { console.error(e); out = JSON.stringify({ ok: false, status: 500, error: String(e) }); }
      const p = (() => { try { return JSON.parse(body).p; } catch { return '?'; } })();
      console.log(`${new Date().toISOString().slice(11, 19)} ${p} ${Date.now() - t0}ms ${out.length}B`);
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
      res.end(out);
    });
    return;
  }
  if (url.pathname.startsWith('/file/')) {
    const f = S.drive.files[url.pathname.slice(6)];
    if (!f || f.trashed) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'Content-Type': f.type, 'Cache-Control': 'max-age=3600' });
    return res.end(Buffer.from(f.data, 'base64'));
  }
  let p = path.join(ROOT, 'docs', decodeURIComponent(url.pathname));
  if (p.endsWith(path.sep) || url.pathname === '/') p = path.join(ROOT, 'docs', 'index.html');
  if (!p.startsWith(path.join(ROOT, 'docs')) || !fs.existsSync(p)) { res.writeHead(404); return res.end('not found'); }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(p)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  fs.createReadStream(p).pipe(res);
}).listen(PORT, '127.0.0.1', () => console.log(`mock Apps Script + site: http://127.0.0.1:${PORT}`));
