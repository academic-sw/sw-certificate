/* ======================================================================
 * form.js — บันทึก / แก้ไขผลงาน
 *  - ผู้ได้รับรางวัล: ค้นหาชื่อ · เลือกทั้งห้อง · วางรายชื่อจาก Excel · เพิ่มชื่อเอง
 *  - ไฟล์: ลากวางได้หลายไฟล์ ย่อรูปในเบราว์เซอร์ (WebP/JPEG ≤ 2000px) + สร้างรูปย่อ แล้วอัปโหลดทีละ 3 ไฟล์
 *  - จับคู่เกียรติบัตรกับรายชื่อตามลำดับ, เลือกภาพปก
 * ==================================================================== */
'use strict';
let FM = null;
let uSeq = 0;
const nu = () => 'u' + (++uSeq);

/* ---------- ย่อรูป ---------- */
async function decodeImg(file) {
  try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { }
  return new Promise((ok, no) => { const u = URL.createObjectURL(file), im = new Image(); im.onload = () => { ok(im); setTimeout(() => URL.revokeObjectURL(u), 1000); }; im.onerror = () => no(new Error('เปิดรูปนี้ไม่ได้ (รองรับ JPG, PNG, WEBP, GIF)')); im.src = u; });
}
async function encodeImg(img, max, q) {
  const w0 = img.width || img.naturalWidth, h0 = img.height || img.naturalHeight, sc = Math.min(1, max / Math.max(w0, h0));
  const cv = document.createElement('canvas'); cv.width = Math.max(1, Math.round(w0 * sc)); cv.height = Math.max(1, Math.round(h0 * sc));
  const ctx = cv.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height); ctx.imageSmoothingQuality = 'high'; ctx.drawImage(img, 0, 0, cv.width, cv.height);
  let b = await new Promise(r => cv.toBlob(r, 'image/webp', q));
  if (!b || b.type !== 'image/webp') b = await new Promise(r => cv.toBlob(r, 'image/jpeg', q + .03));
  return { blob: b, w: cv.width, h: cv.height };
}
async function prepFile(file) {
  const type = (file.type || '').toLowerCase();
  if (type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
    if (file.size > 10 * 1048576) throw new Error('ไฟล์ PDF ใหญ่เกิน 10 MB');
    return { blob: file, type: 'application/pdf', w: 0, h: 0, thumb: null };
  }
  if (!/^image\//.test(type) && !/\.(jpe?g|png|webp|gif|heic|heif)$/i.test(file.name)) throw new Error('รองรับเฉพาะรูปภาพและ PDF');
  const img = await decodeImg(file);
  const w = img.width || img.naturalWidth, h = img.height || img.naturalHeight;
  const thumb = await encodeImg(img, 480, .72);
  let main;
  if (type === 'image/gif' && file.size < 8 * 1048576) main = { blob: file, w, h };
  else if (/^image\/(jpeg|webp)$/.test(type) && file.size <= 450 * 1024 && Math.max(w, h) <= 2200) main = { blob: file, w, h };
  else main = await encodeImg(img, 2000, .82);
  img.close?.();
  return { blob: main.blob, type: main.blob.type || type, w: main.w, h: main.h, thumb: thumb.blob };
}
/** Blob → base64 (ส่งไป Apps Script เป็นข้อความ แล้วบันทึกลง Google Drive) */
const toB64 = blob => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] || ''); r.onerror = () => no(new Error('อ่านไฟล์ไม่สำเร็จ')); r.readAsDataURL(blob); });
let shareWarned = false;
let upActive = 0;
function pumpUploads() {
  while (FM && upActive < 3) {
    const it = FM.files.find(f => f.state === 'wait');
    if (!it) break;
    it.state = 'up'; upActive++;
    (async () => {
      try {
        const p = await prepFile(it.raw);
        const name = it.n.replace(/\.(png|heic|heif|jpe?g|webp|gif)$/i, '') + (p.type === 'image/webp' ? '.webp' : p.type === 'image/jpeg' ? '.jpg' : p.type === 'image/gif' ? '.gif' : p.type === 'application/pdf' ? '.pdf' : '');
        it.prog = .35; paintProg(it);
        const data = await toB64(p.blob);
        it.prog = .6; paintProg(it);
        const r = await API.post('/api/files', { name, type: p.type, data, w: p.w, h: p.h });
        if (r.shared === false && !shareWarned) { shareWarned = true; Swal.fire({ icon: 'warning', title: 'ตั้งค่าแชร์ไฟล์ใน Google Drive ไม่ได้', text: 'โดเมนของโรงเรียนอาจไม่อนุญาตให้แชร์ไฟล์แบบ "ทุกคนที่มีลิงก์" — รูปจะเปิดได้เฉพาะคนที่เข้าสู่ระบบ Google ของโรงเรียน (แจ้งผู้ดูแล Google Workspace)' }); }
        Object.assign(it, { id: r.id, t: r.t, s: r.s, w: r.w, h: r.h, th: r.th, state: 'ok', raw: null, isNew: true });
      } catch (e) { it.state = 'err'; it.err = e.message; }
      finally { upActive--; if (FM) { FM.dirty = true; paintFiles(); paintSide(); pumpUploads(); } }
    })();
  }
}
const paintProg = it => { const el = $(`[data-fu="${it._u}"] .up-prog > i`); if (el) el.style.width = Math.round((it.prog || 0) * 100) + '%'; };

/* ---------- ฟอร์ม ---------- */
function blankAward() {
  const t = termOf(todayISO());
  return { title: '', target: 's', level: '', category: '', result: '', organizer: '', venue: '', date: todayISO(), year: t.year, sem: t.sem, group_id: D.me?.group_id || '', link: '', note: '', submitter: (() => { try { return localStorage.getItem('cert_submitter') || ''; } catch { return ''; } })(), website: '' };
}
function personFromKey(key) {
  const [k, ...r] = String(key || '').split(':'), id = r.join(':');
  if (k === 's') { const s = D.stuMap.get(id); if (s) return { k: 's', id, n: s[3], c: s[1], no: s[2] }; }
  if (k === 't') { const u = userById(id); if (u) return { k: 't', id: String(u.id), n: u.full_name, c: u.position || '' }; }
  const rec = D.byPerson.get(key);
  if (rec?.length) { const p = rec[rec.length - 1].p; return { k: p.k, id: p.id, n: p.n, c: p.c || '', no: p.no }; }
  return null;
}
function initForm(params) {
  let a = blankAward(), people = [], files = [], cover = '', edit = null;
  const src = D.awards.get(params.id || params.copy);
  if (src) {
    a = { ...a, ...Object.fromEntries(Object.keys(a).map(k => [k, src[k] ?? a[k]])) };
    people = src.people.map(p => ({ ...p, _u: nu(), f: params.id ? p.f || [] : [] }));
    if (params.id) {
      edit = src;
      const owner = new Map(); people.forEach(p => (p.f || []).forEach(id => owner.set(id, p._u)));
      files = src.files.map(f => ({ ...f, _u: nu(), state: 'ok', p: owner.get(f.id) || '' }));
      cover = src.cover || '';
    } else { a.title = src.title; a.date = todayISO(); Object.assign(a, termOf(a.date)); }
  } else {
    const me = D.me && userById(D.me.id);
    if (me && me.username !== 'admin') people.push({ _u: nu(), k: 't', id: String(me.id), n: me.full_name, c: me.position || '', role: 'c' });
    const p = personFromKey(params.pk);
    if (p) { people.push({ ...p, _u: nu(), role: 'w' }); if (p.k === 't') { a.target = 't'; people = people.filter(x => x.role !== 'c' || x.id !== p.id); } }
  }
  FM = { a, people, files, cover, edit, mode: winnersF().length > 1 || params.id ? 'many' : 'one', termManual: !!params.id, dirty: false };
  function winnersF() { return people.filter(p => p.role !== 'c'); }
}
const fW = () => FM.people.filter(p => p.role !== 'c');
const fC = () => FM.people.filter(p => p.role === 'c');

const chipGroup = (name, list, cur, color, extra = '') => `<div class="flex flex-wrap gap-1.5">${list.map(x => `<label class="chip-sel ${cur === x.id ? 'on' : ''}" ${cur === x.id && color ? `style="background:${x.color};border-color:${x.color}"` : ''}><input type="radio" name="${name}" value="${esc(x.id)}" ${cur === x.id ? 'checked' : ''}>${x.icon ? `<i class="fa-solid ${x.icon}"></i>` : ''}${x.tier ? `<i class="fa-solid ${TIER_ICON[x.tier]}"></i>` : ''}${esc(x.name)}</label>`).join('')}${extra}</div>`;

/** ปุ่ม "+ เพิ่ม" ระดับ/ประเภท ในฟอร์ม (เฉพาะผู้ดูแลระบบ) */
const addBtn = (kind, label) => (D.me?.isAdmin ? `<button type="button" data-add="${kind}" class="chip-sel !border-dashed !text-primary"><i class="fa-solid fa-plus"></i>${label}</button>` : '');
/** แอดมินเพิ่ม ระดับ / ประเภท / กลุ่มสาระ จากฟอร์มได้ทันที แล้วเลือกให้อัตโนมัติ (ข้อมูลที่กรอกไว้ไม่หาย) */
function quickAdd(kind) {
  const T = { level: ['ระดับ', 'เช่น ระดับเครือข่ายสหวิทยาเขต'], category: ['ประเภทผลงาน', 'เช่น หุ่นยนต์และโค้ดดิ้ง'], group: ['กลุ่มสาระ / งาน', 'เช่น งานแนะแนว'] }[kind];
  openModal({
    title: `<i class="fa-solid fa-plus text-primary"></i> เพิ่ม${T[0]}`, size: 'max-w-md', submit: 'เพิ่มและเลือก', submitIcon: 'fa-check',
    body: `<label class="lbl">ชื่อ${T[0]}</label><input name="name" class="inp mb-3" maxlength="80" placeholder="${T[1]}" required>
      ${kind === 'level' ? `<label class="lbl">ความสำคัญ (ใช้คิดคะแนนเกียรติยศ)</label><select name="w" class="inp mb-3">${(cfg().levels || []).map(l => `<option value="${l.w}">เท่ากับ ${esc(l.name)} (${l.w})</option>`).join('')}</select>` : ''}
      ${kind !== 'group' ? `<label class="lbl">สี</label><input type="color" name="color" value="#0d9488" class="h-10 w-16 cursor-pointer rounded-lg border border-slate-200">` : ''}
      <p class="mt-3 text-xs text-slate-500"><i class="fa-solid fa-circle-info"></i> แก้ไข/ลบ/เรียงลำดับภายหลังได้ที่เมนู ตั้งค่าระบบ</p>`,
    onSubmit: async fd => {
      const name = String(fd.get('name')).trim();
      if (!name) throw new Error('กรุณากรอกชื่อ');
      loading(true, 'กำลังเพิ่ม...');
      try {
        if (kind === 'group') {
          if (D.groups.some(g => g.name === name)) throw new Error('มีชื่อนี้อยู่แล้ว');
          await API.put('/api/groups', { groups: [...D.groups, { id: 0, name }] });
          await pull();
          FM.a.group_id = D.groups.find(g => g.name === name)?.id || '';
        } else {
          const key = kind === 'level' ? 'levels' : 'categories', c = JSON.parse(JSON.stringify(cfg()));
          if (c[key].some(x => x.name === name)) throw new Error('มีชื่อนี้อยู่แล้ว');
          const id = (kind === 'level' ? 'l' : 'c') + Date.now().toString(36);
          c[key].push(kind === 'level' ? { id, name, w: +fd.get('w') || 1, color: fd.get('color') } : { id, name, color: fd.get('color'), icon: 'fa-star' });
          await API.put('/api/settings', { cfg: c });
          await pull();
          FM.a[kind] = id;
        }
      } finally { loading(false); }
      FM.dirty = true;
      const y = scrollY; renderForm(); window.scrollTo(0, y);
      toast(`เพิ่ม "${name}" แล้ว`);
    },
  });
}

function renderForm() {
  const a = FM.a, c = cfg(), edit = FM.edit;
  const prev = (k) => uniq(D.list.map(x => x[k]).filter(Boolean)).slice(0, 300);
  $('#view').innerHTML = pageHead(edit ? 'fa-pen-to-square' : 'fa-circle-plus', edit ? 'แก้ไขผลงาน' : 'บันทึกผลงาน / เกียรติบัตร', edit ? esc(edit.title) : 'กรอกรายละเอียด เพิ่มผู้ได้รับรางวัล แล้วแนบเกียรติบัตรได้ทีละหลายใบ',
    `<button class="btn btn-ghost btn-sm" onclick="history.back()"><i class="fa-solid fa-xmark"></i> ยกเลิก</button>`) + `
    <datalist id="dl-title">${prev('title').map(v => `<option value="${esc(v)}">`).join('')}</datalist>
    <datalist id="dl-org">${prev('organizer').map(v => `<option value="${esc(v)}">`).join('')}</datalist>
    <datalist id="dl-venue">${prev('venue').map(v => `<option value="${esc(v)}">`).join('')}</datalist>
    <div class="grid gap-5 lg:grid-cols-3" id="fm">
      <div class="space-y-5 lg:col-span-2">
        ${D.me ? '' : `<section class="card border-sky-200 bg-sky-50/60 p-4 sm:p-5 fade-in"><label class="lbl"><i class="fa-solid fa-user-pen text-sky-600"></i> ชื่อ-สกุลผู้ส่งข้อมูล <span class="req">*</span> <span class="text-xs font-normal text-slate-500">(ครูผู้บันทึก — ให้ผู้ดูแลติดต่อกลับได้)</span></label>
          <input name="submitter" class="inp" maxlength="120" autocomplete="name" placeholder="เช่น นางสาวปวินดา ทรงมิตร" value="${esc(a.submitter || '')}">
          <input name="website" tabindex="-1" autocomplete="off" class="hidden" aria-hidden="true"></section>`}
        <section class="card p-4 sm:p-5 fade-in"><h3 class="mb-3 font-extrabold text-slate-800"><span class="mr-1 inline-flex h-6 w-6 items-center justify-center rounded-full bg-primary text-xs text-white">1</span> ผลงานนี้เป็นของใคร</h3>
          <div class="seg-pick grid-cols-1 sm:grid-cols-3" id="fm-target">${Object.entries(TARGET).map(([k, [t, i, col]]) => `<label class="${a.target === k ? 'on' : ''}"><input type="radio" name="target" value="${k}" ${a.target === k ? 'checked' : ''}><span class="ico" style="background:${col}"><i class="fa-solid ${i}"></i></span><span><b class="block text-sm text-slate-800">${t}</b><span class="text-[11px] text-slate-500">${k === 's' ? 'นักเรียนได้รับรางวัล' : k === 't' ? 'ครู/บุคลากรได้รับรางวัล' : 'รางวัลในนามโรงเรียน'}</span></span></label>`).join('')}</div></section>

        <section class="card p-4 sm:p-5 fade-in"><h3 class="mb-3 font-extrabold text-slate-800"><span class="mr-1 inline-flex h-6 w-6 items-center justify-center rounded-full bg-primary text-xs text-white">2</span> รายละเอียดผลงาน</h3>
          <div class="grid gap-4 sm:grid-cols-2">
            <div class="sm:col-span-2"><label class="lbl">ชื่อผลงาน / รายการแข่งขัน / ชื่อรางวัล <span class="req">*</span></label><input name="title" list="dl-title" class="inp" maxlength="300" placeholder="เช่น การแข่งขันคัดลายมือภาษาไทย ม.ต้น งานศิลปหัตถกรรมนักเรียน" value="${esc(a.title)}"></div>
            <div class="sm:col-span-2"><label class="lbl">ระดับ <span class="req">*</span></label>${chipGroup('level', c.levels || [], a.level, true, addBtn('level', 'เพิ่มระดับ'))}</div>
            <div class="sm:col-span-2"><label class="lbl">ประเภทผลงาน <span class="req">*</span></label>${chipGroup('category', c.categories || [], a.category, true, addBtn('category', 'เพิ่มประเภท'))}</div>
            <div class="sm:col-span-2"><label class="lbl">ผลรางวัล <span class="text-xs font-normal text-slate-400">(ค่าเริ่มต้นของทุกคน — กำหนดรายคนได้ในตารางผู้ได้รับรางวัล)</span></label>${chipGroup('result', c.results || [], a.result)}</div>
            <div><label class="lbl">วันที่ได้รับรางวัล / วันที่ในเกียรติบัตร <span class="req">*</span></label><input type="date" name="date" class="inp" value="${esc(a.date)}" max="${todayISO().slice(0, 4) * 1 + 1}-12-31"></div>
            <div><label class="lbl">ภาคเรียน / ปีการศึกษา <span class="req">*</span> <span id="fm-auto" class="text-[11px] font-semibold text-emerald-600">${FM.termManual ? '' : '(คำนวณจากวันที่)'}</span></label>
              <div class="flex gap-2"><select name="sem" class="inp">${[[1, 'ภาคเรียนที่ 1'], [2, 'ภาคเรียนที่ 2'], [3, 'ภาคฤดูร้อน']].map(([v, t]) => `<option value="${v}" ${+a.sem === v ? 'selected' : ''}>${t}</option>`).join('')}</select><input type="number" name="year" class="inp w-28" min="2400" max="2700" value="${esc(a.year)}"></div></div>
            <div><label class="lbl">หน่วยงานที่จัด / มอบรางวัล</label><input name="organizer" list="dl-org" class="inp" maxlength="300" placeholder="เช่น สพม.สระบุรี" value="${esc(a.organizer)}"></div>
            <div><label class="lbl">สถานที่</label><input name="venue" list="dl-venue" class="inp" maxlength="300" value="${esc(a.venue)}"></div>
            <div><label class="lbl flex items-center justify-between">กลุ่มสาระ / งานที่รับผิดชอบ${D.me?.isAdmin ? '<button type="button" data-add="group" class="text-xs font-bold text-primary hover:underline"><i class="fa-solid fa-plus"></i> เพิ่ม</button>' : ''}</label><select name="group_id" class="inp"><option value="">— ไม่ระบุ —</option>${D.groups.map(g => `<option value="${g.id}" ${+a.group_id === g.id ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}</select></div>
            <div><label class="lbl">ลิงก์อ้างอิง (ถ้ามี)</label><input name="link" type="url" class="inp" maxlength="500" placeholder="https://..." value="${esc(a.link)}"></div>
            <div class="sm:col-span-2"><label class="lbl">รายละเอียดเพิ่มเติม</label><textarea name="note" rows="3" class="inp" maxlength="3000" placeholder="เช่น ได้คะแนน 92 คะแนน, ได้เป็นตัวแทนเข้าแข่งขันระดับภาค">${esc(a.note)}</textarea></div>
          </div></section>

        <section class="card p-4 sm:p-5 fade-in" id="fm-people"></section>
        <section class="card p-4 sm:p-5 fade-in" id="fm-coach"></section>

        <section class="card p-4 sm:p-5 fade-in"><div class="mb-3 flex flex-wrap items-center justify-between gap-2"><h3 class="font-extrabold text-slate-800"><span class="mr-1 inline-flex h-6 w-6 items-center justify-center rounded-full bg-primary text-xs text-white">5</span> เกียรติบัตร / รูปภาพ / ไฟล์แนบ</h3>
            <button type="button" class="btn btn-soft btn-sm" data-act="automatch"><i class="fa-solid fa-wand-magic-sparkles"></i> จับคู่เกียรติบัตรกับรายชื่อตามลำดับ</button></div>
          <label class="dropzone flex cursor-pointer flex-col items-center justify-center gap-1 px-4 py-7 text-center" id="fm-drop">
            <input type="file" multiple accept="image/*,application/pdf" class="hidden" id="fm-file">
            <span class="flex h-14 w-14 items-center justify-center rounded-2xl bg-primary-light text-2xl text-primary float-y"><i class="fa-solid fa-cloud-arrow-up"></i></span>
            <p class="font-bold text-slate-700">ลากไฟล์มาวาง หรือกดเพื่อเลือก (ได้ทีละหลายไฟล์)</p>
            <p class="text-xs text-slate-500">รูปภาพ JPG / PNG / WEBP / GIF และ PDF · ระบบย่อรูปให้อัตโนมัติก่อนอัปโหลด · วางรูปจากคลิปบอร์ด (Ctrl+V) ได้</p></label>
          <div id="fm-files" class="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4"></div></section>
      </div>
      <aside class="lg:sticky lg:top-28 lg:self-start"><div class="card p-4 sm:p-5" id="fm-side"></div></aside>
      <div class="fixed inset-x-3 bottom-[4.5rem] z-30 lg:hidden"><button type="button" class="btn btn-primary w-full !py-3 shadow-2xl" data-act="save"><i class="fa-solid fa-floppy-disk"></i> ${edit ? 'บันทึกการแก้ไข' : 'บันทึกผลงาน'}</button></div>
    </div>`;
  paintPeople(); paintCoach(); paintFiles(); paintSide();
  bindForm();
}

function paintPeople() {
  const a = FM.a, list = fW(), byStu = a.target !== 't';
  const resOpts = r => `<select data-pr class="inp inp-sm w-auto max-w-[11rem]"><option value="">${a.result ? 'ตามค่าเริ่มต้น (' + esc(res(a.result)?.name || '') + ')' : '— ผลรางวัล —'}</option>${(cfg().results || []).map(x => `<option value="${x.id}" ${r === x.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select>`;
  $('#fm-people').innerHTML = `<div class="mb-3 flex flex-wrap items-center justify-between gap-2"><h3 class="font-extrabold text-slate-800"><span class="mr-1 inline-flex h-6 w-6 items-center justify-center rounded-full bg-primary text-xs text-white">3</span> ผู้ได้รับรางวัล ${a.target === 'o' ? '<span class="text-xs font-normal text-slate-400">(ไม่บังคับ — ผลงานในนามโรงเรียน)</span>' : '<span class="req text-rose-500">*</span>'} <span class="badge bg-primary-light text-primary">${list.length} คน</span></h3>
      <div class="tabs">${[['one', 'fa-user', 'รายคน'], ['many', 'fa-users', 'หลายคน / ทีม']].map(([k, i, t]) => `<button type="button" data-mode="${k}" class="${FM.mode === k ? 'on' : ''}"><i class="fa-solid ${i}"></i> ${t}</button>`).join('')}</div></div>
    <div class="flex flex-wrap gap-2"><div class="relative min-w-[14rem] flex-1"><i class="fa-solid fa-magnifying-glass pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"></i>
        <input id="fm-ps" class="inp pl-9" autocomplete="off" placeholder="${byStu ? (D.students.length ? 'พิมพ์ชื่อนักเรียน หรือชั้น เช่น สมชาย, ม.3/2' : 'ยังไม่มีรายชื่อนักเรียน — พิมพ์ชื่อแล้วกด Enter เพื่อเพิ่มเอง') : 'พิมพ์ชื่อครู/บุคลากร'}"><div id="fm-ac" class="ac-list hidden"></div></div>
      ${byStu && FM.mode === 'many' ? `<button type="button" class="btn btn-ghost btn-sm" data-act="byclass" ${D.students.length ? '' : 'disabled'}><i class="fa-solid fa-people-roof"></i> เลือกจากห้อง</button><button type="button" class="btn btn-ghost btn-sm" data-act="paste"><i class="fa-solid fa-paste"></i> วางรายชื่อ</button>` : ''}
      <button type="button" class="btn btn-ghost btn-sm" data-act="manual"><i class="fa-solid fa-user-plus"></i> เพิ่มชื่อเอง</button></div>
    ${list.length ? `<div class="mt-3 divide-y divide-slate-100 rounded-2xl border border-slate-100">${list.map((p, i) => {
      const pf = FM.files.filter(f => f.p === p._u);
      return `<div class="flex flex-wrap items-center gap-2.5 px-3 py-2.5" data-pu="${p._u}"><span class="w-5 text-center text-xs font-bold text-slate-400">${i + 1}</span>
        <span class="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-bold text-white" style="background:${avColor(p.n)}">${esc(initial(p.n))}</span>
        <div class="min-w-[9rem] flex-1"><p class="truncate text-sm font-bold text-slate-800">${esc(p.n)}</p><p class="truncate text-[11px] text-slate-500">${p.k === 's' ? 'นักเรียน' : p.k === 't' ? 'ครู/บุคลากร' : 'เพิ่มเอง'}${p.c ? ' · ' + esc(p.c) : ''}${p.no ? ' เลขที่ ' + p.no : ''}</p></div>
        ${resOpts(p.r)}
        <div class="flex items-center gap-1">${pf.map(f => `<span class="h-9 w-11 overflow-hidden rounded-md border border-slate-200 bg-slate-50" title="${esc(f.n)}">${f.state === 'ok' && isImg(f) ? `<img src="${fileUrl(f.id, 1)}" class="h-full w-full object-cover" alt="">` : f.url ? `<img src="${f.url}" class="h-full w-full object-cover" alt="">` : '<i class="fa-solid fa-file-pdf m-auto block pt-2 text-center text-rose-500"></i>'}</span>`).join('')}
          <label class="icon-btn cursor-pointer" title="แนบเกียรติบัตรของคนนี้"><i class="fa-solid fa-paperclip"></i><input type="file" multiple accept="image/*,application/pdf" class="hidden" data-pfile></label></div>
        <button type="button" class="icon-btn hover:!text-rose-500" data-prm title="นำออก"><i class="fa-solid fa-xmark"></i></button></div>`; }).join('')}</div>`
      : `<p class="mt-3 rounded-xl bg-slate-50 p-4 text-center text-sm text-slate-400"><i class="fa-solid fa-user-plus"></i> ${a.target === 'o' ? 'ไม่ต้องเพิ่มรายชื่อก็ได้' : 'ยังไม่มีผู้ได้รับรางวัล — ค้นหาชื่อด้านบนเพื่อเพิ่ม'}</p>`}`;
  bindAC($('#fm-ps'), $('#fm-ac'), q => byStu ? searchStudents(q) : searchUsers(q), p => addPerson({ ...p, role: 'w' }), q => q && addPerson({ k: 'x', id: '', n: q.trim(), c: '', role: 'w' }));
}
function paintCoach() {
  const list = fC();
  $('#fm-coach').innerHTML = `<h3 class="mb-3 font-extrabold text-slate-800"><span class="mr-1 inline-flex h-6 w-6 items-center justify-center rounded-full bg-primary text-xs text-white">4</span> ครูผู้ฝึกสอน / ผู้ควบคุม / ที่ปรึกษา <span class="text-xs font-normal text-slate-400">(ไม่บังคับ)</span></h3>
    <div class="flex flex-wrap items-center gap-2">${list.map(p => `<span class="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white py-1 pl-1 pr-2 text-sm font-semibold" data-pu="${p._u}"><span class="flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold text-white" style="background:${avColor(p.n)}">${esc(initial(p.n))}</span>${esc(p.n)}<button type="button" data-prm class="text-slate-400 hover:text-rose-500"><i class="fa-solid fa-xmark"></i></button></span>`).join('')}
      <div class="relative min-w-[13rem] flex-1"><input id="fm-cs" class="inp inp-sm" autocomplete="off" placeholder="+ พิมพ์ชื่อครูเพื่อเพิ่ม"><div id="fm-cac" class="ac-list hidden"></div></div></div>`;
  bindAC($('#fm-cs'), $('#fm-cac'), searchUsers, p => addPerson({ ...p, role: 'c' }), q => q && addPerson({ k: 'x', id: '', n: q.trim(), c: '', role: 'c' }));
}
function paintFiles() {
  if (!$('#fm-files')) return;
  const w = fW();
  $('#fm-files').innerHTML = FM.files.map(f => {
    const img = f.state === 'ok' ? (isImg(f) ? `url('${fileUrl(f.id, 1)}')` : '') : f.url ? `url('${f.url}')` : '';
    return `<div class="up-item fade-in" data-fu="${f._u}">${f.state === 'up' || f.state === 'wait' ? `<div class="up-prog"><i style="width:${Math.round((f.prog || 0) * 100)}%"></i></div>` : ''}
      <div class="up-img" style="background-image:${img || 'none'}">${!img ? '<i class="fa-solid fa-file-pdf text-4xl text-rose-400"></i>' : ''}
        ${f.state === 'err' ? `<div class="absolute inset-0 flex flex-col items-center justify-center bg-rose-600/85 p-2 text-center text-xs font-bold text-white"><i class="fa-solid fa-triangle-exclamation text-xl"></i>${esc(f.err)}</div>` : ''}
        ${f.state === 'wait' || f.state === 'up' ? `<div class="absolute inset-0 flex items-center justify-center bg-white/50 text-sm font-bold text-slate-600"><i class="fa-solid fa-spinner fa-spin mr-1"></i> ${f.state === 'wait' ? 'รอคิว' : 'กำลังอัปโหลด'}</div>` : ''}
        ${f.state === 'ok' && isImg(f) ? `<button type="button" data-cover class="absolute left-1.5 top-1.5 rounded-full px-2 py-0.5 text-[10.5px] font-bold ${FM.cover === f.id || (!FM.cover && FM.files.find(x => x.state === 'ok' && isImg(x)) === f) ? 'bg-amber-400 text-amber-950' : 'bg-black/45 text-white'}"><i class="fa-solid fa-star"></i> ภาพปก</button>` : ''}
        <button type="button" data-frm class="absolute right-1.5 top-1.5 flex h-7 w-7 items-center justify-center rounded-full bg-black/50 text-white hover:bg-rose-600" title="ลบไฟล์"><i class="fa-solid fa-trash text-xs"></i></button></div>
      <div class="space-y-1.5 p-2"><p class="truncate text-[11px] font-semibold text-slate-500" title="${esc(f.n)}">${esc(f.n)}${f.s ? ' · ' + fmtSize(f.s) : ''}</p>
        <select data-fk class="inp inp-sm !py-1 !text-xs">${[['c', 'เกียรติบัตร'], ['p', 'รูปภาพกิจกรรม/ผลงาน'], ['d', 'เอกสารอื่น']].map(([v, t]) => `<option value="${v}" ${(f.k || 'c') === v ? 'selected' : ''}>${t}</option>`).join('')}</select>
        ${w.length ? `<select data-fp class="inp inp-sm !py-1 !text-xs"><option value="">— เป็นของทุกคน / ไม่ระบุ —</option>${w.map(p => `<option value="${p._u}" ${f.p === p._u ? 'selected' : ''}>${esc(bareName(p.n))}</option>`).join('')}</select>` : ''}</div></div>`;
  }).join('');
}
function paintSide() {
  if (!$('#fm-side')) return;
  const a = FM.a, w = fW(), up = FM.files.filter(f => f.state === 'wait' || f.state === 'up').length, err = FM.files.filter(f => f.state === 'err').length;
  const ok = [['ชื่อผลงาน', !!a.title.trim()], ['ระดับ', !!a.level], ['ประเภท', !!a.category], ['วันที่', !!a.date], ['ผู้ได้รับรางวัล', a.target === 'o' || w.length > 0]];
  $('#fm-side').innerHTML = `<h3 class="mb-3 font-extrabold text-slate-800"><i class="fa-solid fa-clipboard-check text-primary"></i> สรุปก่อนบันทึก</h3>
    <div class="space-y-1.5">${ok.map(([t, v]) => `<p class="flex items-center gap-2 text-sm ${v ? 'text-slate-700' : 'text-slate-400'}"><i class="fa-solid ${v ? 'fa-circle-check text-emerald-500' : 'fa-circle text-slate-200'}"></i>${t}</p>`).join('')}</div>
    <div class="my-4 grid grid-cols-3 gap-2 text-center"><div class="rounded-xl bg-slate-50 p-2"><p class="text-lg font-extrabold text-slate-800">${w.length}</p><p class="text-[10.5px] font-bold text-slate-500">ผู้ได้รับ</p></div><div class="rounded-xl bg-slate-50 p-2"><p class="text-lg font-extrabold text-slate-800">${fC().length}</p><p class="text-[10.5px] font-bold text-slate-500">ครูผู้ฝึกสอน</p></div><div class="rounded-xl bg-slate-50 p-2"><p class="text-lg font-extrabold text-slate-800">${FM.files.filter(f => f.state === 'ok').length}</p><p class="text-[10.5px] font-bold text-slate-500">ไฟล์</p></div></div>
    ${up ? `<p class="mb-3 rounded-xl bg-sky-50 p-2.5 text-xs font-bold text-sky-700"><i class="fa-solid fa-spinner fa-spin"></i> กำลังอัปโหลด ${up} ไฟล์...</p>` : ''}
    ${err ? `<p class="mb-3 rounded-xl bg-rose-50 p-2.5 text-xs font-bold text-rose-700"><i class="fa-solid fa-triangle-exclamation"></i> อัปโหลดไม่สำเร็จ ${err} ไฟล์ (ลบออกแล้วลองใหม่)</p>` : ''}
    <button type="button" class="btn btn-primary hidden w-full !py-3 !text-base lg:flex" data-act="save" ${up ? 'disabled' : ''}><i class="fa-solid fa-floppy-disk"></i> ${FM.edit ? 'บันทึกการแก้ไข' : 'บันทึกผลงาน'}</button>
    ${D.me?.isManager ? '' : '<p class="mt-3 rounded-xl bg-amber-50 p-2.5 text-[11.5px] text-amber-800"><i class="fa-solid fa-circle-info"></i> ข้อมูลที่ส่งจะแสดงบนเว็บหลังผู้ดูแลระบบตรวจสอบแล้ว · ส่งแล้วแก้ไขเองไม่ได้ (แจ้งผู้ดูแลระบบให้แก้)</p>'}`;
}

/* ---------- ค้นหารายชื่อ ---------- */
/** ชื่อที่เคยบันทึกไว้ในผลงาน (ใช้แนะนำตอนพิมพ์ — ไม่ต้องมีรายชื่อจากระบบอื่น) */
function knownPeople(kind) {
  const out = new Map();
  for (const [k, arr] of D.byPerson) {
    const { a, p } = arr[arr.length - 1];
    const isStu = p.k === 's' || (p.k === 'x' && a.target === 's' && p.role !== 'c');
    if ((kind === 's') === isStu) out.set(k, p);
  }
  return [...out.values()];
}
function searchStudents(q) {
  const n = normName(q), cq = q.replace(/\s/g, '').replace(/^ม\.?/, '');
  if (!n) return [];
  const have = new Set(FM.people.map(pkey));
  const out = [], seen = new Set();
  const pool = D.students.concat(knownPeople('s').filter(p => !(p.k === 's' && D.stuMap?.has(p.id))).map(p => [p.k === 's' ? p.id : '', p.c || '', p.no || 0, p.n, p.k]));
  for (const s of pool) {
    if (seen.has(s[3])) continue;
    const cls = String(s[1]).replace(/^ม\.?/, '');
    if (normName(s[3]).includes(n) || (/\d/.test(cq) && cls === cq)) { out.push(s); seen.add(s[3]); }
    if (out.length >= 40) break;
  }
  return out.map(s => ({ k: s[0] ? 's' : 'x', id: s[0], n: s[3], c: s[1], no: s[2], dis: have.has(s[0] ? 's:' + s[0] : 'x:' + normName(s[3])), html: `<span class="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white" style="background:${avColor(s[3])}">${esc(initial(s[3]))}</span><span class="min-w-0 flex-1"><b class="block truncate">${esc(s[3])}</b><span class="text-xs text-slate-500">${esc(s[1])} เลขที่ ${s[2] || '-'}</span></span>` }));
}
function searchUsers(q) {
  const n = normName(q); if (!n) return [];
  const have = new Set(FM.people.map(pkey));
  const pool = D.users.filter(u => u.active && u.username !== 'admin').map(u => ({ id: String(u.id), full_name: u.full_name, position: u.position || '', k: 't' }))
    .concat(knownPeople('t').map(p => ({ id: p.k === 't' ? p.id : '', full_name: p.n, position: p.c || '', k: p.k === 't' ? 't' : 'x' })));
  const seen = new Set();
  return pool.filter(u => normName(u.full_name).includes(n) && !seen.has(u.full_name) && seen.add(u.full_name)).slice(0, 20)
    .map(u => ({ k: u.k, id: u.id, n: u.full_name, c: u.position || '', dis: have.has(u.k === 't' ? 't:' + u.id : 'x:' + normName(u.full_name)), html: `<span class="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white" style="background:${avColor(u.full_name)}">${esc(initial(u.full_name))}</span><span class="min-w-0 flex-1"><b class="block truncate">${esc(u.full_name)}</b><span class="text-xs text-slate-500">${esc(u.position || '')}</span></span>` }));
}
function bindAC(inp, box, source, onPick, onFree) {
  let items = [], hl = 0;
  const close = () => box.classList.add('hidden');
  const paint = () => {
    const q = inp.value.trim();
    items = source(q);
    if (!q) { close(); return; }
    box.innerHTML = items.map((x, i) => `<button type="button" data-i="${i}" class="${i === hl ? 'hl' : ''} ${x.dis ? 'opacity-40' : ''}">${x.html}${x.dis ? '<span class="text-[10px] font-bold text-slate-400">เพิ่มแล้ว</span>' : ''}</button>`).join('')
      + `<button type="button" data-free><span class="flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-slate-500"><i class="fa-solid fa-plus"></i></span><span>เพิ่ม “<b>${esc(q)}</b>” เป็นชื่อที่พิมพ์เอง</span></button>`;
    box.classList.remove('hidden');
  };
  const pick = x => { if (!x || x.dis) return; onPick(x); };
  inp.addEventListener('input', () => { hl = 0; paint(); });
  inp.addEventListener('focus', paint);
  inp.addEventListener('blur', () => setTimeout(close, 180));
  inp.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown') { hl = Math.min(items.length - 1, hl + 1); paint(); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { hl = Math.max(0, hl - 1); paint(); e.preventDefault(); }
    else if (e.key === 'Enter') { e.preventDefault(); if (items[hl] && !items[hl].dis) pick(items[hl]); else if (!items.length) onFree(inp.value); }
    else if (e.key === 'Escape') close();
  });
  box.addEventListener('mousedown', e => e.preventDefault());
  box.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.free != null) onFree(inp.value); else pick(items[+b.dataset.i]); });
}
function addPerson(p, quiet) {
  const k = pkey(p);
  if (FM.people.some(x => pkey(x) === k && (x.role === 'c') === (p.role === 'c'))) { if (!quiet) toast('มีชื่อนี้อยู่แล้ว', 'info'); return false; }
  if (p.role !== 'c' && FM.mode === 'one' && fW().length) {
    const old = fW()[0];
    FM.files.forEach(f => { if (f.p === old._u) f.p = ''; });
    FM.people = FM.people.filter(x => x !== old);
  }
  FM.people.push({ ...p, _u: nu(), html: undefined, dis: undefined });
  FM.dirty = true;
  if (!quiet) { paintPeople(); paintCoach(); paintFiles(); paintSide(); setTimeout(() => $(p.role === 'c' ? '#fm-cs' : '#fm-ps')?.focus(), 30); }
  return true;
}

function addFiles(list, owner = '') {
  const arr = [...list].slice(0, 100);
  if (!arr.length) return;
  for (const file of arr) {
    const it = { _u: nu(), n: file.name || 'รูปภาพ', raw: file, state: 'wait', k: /pdf/i.test(file.type) ? 'd' : 'c', p: owner, prog: 0 };
    if (/^image\//.test(file.type)) it.url = URL.createObjectURL(file);
    FM.files.push(it);
  }
  FM.dirty = true;
  paintFiles(); paintPeople(); paintSide();
  pumpUploads();
}

/* ---------- เลือกนักเรียนจากห้อง / วางรายชื่อ ---------- */
function pickByClass() {
  const classes = uniq(D.students.map(s => s[1])).sort((a, b) => classLevel(a) - classLevel(b) || a.localeCompare(b, 'th', { numeric: true }));
  const have = new Set(FM.people.map(pkey));
  const listOf = c => D.students.filter(s => s[1] === c).sort((a, b) => (a[2] || 0) - (b[2] || 0));
  const { form } = openModal({
    title: '<i class="fa-solid fa-people-roof text-primary"></i> เลือกนักเรียนจากห้อง', size: 'max-w-2xl', submit: 'เพิ่มที่เลือก', submitIcon: 'fa-user-plus',
    body: `<div class="mb-3 flex flex-wrap gap-2"><select id="pc-cls" class="inp w-auto">${classes.map(c => `<option>${esc(c)}</option>`).join('')}</select><label class="btn btn-ghost btn-sm"><input type="checkbox" id="pc-all" class="mr-1"> เลือกทั้งห้อง</label><input id="pc-q" class="inp inp-sm min-w-[10rem] flex-1" placeholder="กรองชื่อ"></div><div id="pc-list" class="grid gap-1 sm:grid-cols-2"></div>`,
    onOpen: f => {
      const paint = () => {
        const q = normName($('#pc-q', f).value);
        $('#pc-list', f).innerHTML = listOf($('#pc-cls', f).value).filter(s => !q || normName(s[3]).includes(q)).map(s => `<label class="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-slate-50 ${have.has('s:' + s[0]) ? 'opacity-50' : ''}"><input type="checkbox" name="s" value="${esc(s[0])}" ${have.has('s:' + s[0]) ? 'disabled checked' : ''} style="accent-color:var(--primary)"><span class="w-6 text-right text-xs text-slate-400">${s[2] || ''}</span>${esc(s[3])}</label>`).join('');
      };
      $('#pc-cls', f).onchange = () => { $('#pc-all', f).checked = false; paint(); };
      $('#pc-q', f).oninput = paint;
      $('#pc-all', f).onchange = e => $$('input[name=s]:not(:disabled)', f).forEach(i => { i.checked = e.target.checked; });
      paint();
    },
    onSubmit: () => {
      const ids = $$('input[name=s]:checked:not(:disabled)', form).map(i => i.value);
      if (!ids.length) throw new Error('ยังไม่ได้เลือกนักเรียน');
      ids.forEach(id => { const s = D.stuMap.get(id); addPerson({ k: 's', id, n: s[3], c: s[1], no: s[2], role: 'w' }, true); });
      paintPeople(); paintFiles(); paintSide(); toast(`เพิ่ม ${ids.length} คน`);
    },
  });
}
/** จับคู่ข้อความ 1 บรรทัดกับนักเรียน (ไม่สนคำนำหน้า/ช่องว่าง/เลขที่) */
function matchLine(line) {
  const cells = line.split(/\t|,|;/).map(s => s.trim()).filter(Boolean);
  const text = cells.filter(c => !/^\d+$/.test(c)).join(' ').replace(/^\d+[.)\s]+/, '');
  const n = normName(text);
  if (!n) return null;
  const clsHit = cells.find(c => /^ม?\.?\s*\d\s*\/\s*\d+$/.test(c))?.replace(/\s/g, '').replace(/^ม?\.?/, 'ม.');
  let c = D.students.filter(s => normName(s[3]) === n);
  if (!c.length) c = D.students.filter(s => { const sn = normName(s[3]); return sn.length > 4 && n.includes(sn); }).sort((a, b) => b[3].length - a[3].length);
  if (c.length > 1 && clsHit) c = c.filter(s => s[1] === clsHit).concat(c.filter(s => s[1] !== clsHit));
  return { text: text || line, s: c[0] || null, dup: c.length > 1 };
}
function pasteNames() {
  openModal({
    title: '<i class="fa-solid fa-paste text-primary"></i> วางรายชื่อ (คัดลอกจาก Excel / Word / LINE)', size: 'max-w-3xl', submit: 'เพิ่มรายชื่อ', submitIcon: 'fa-user-plus',
    body: `<p class="mb-2 text-sm text-slate-500">วาง 1 ชื่อต่อ 1 บรรทัด (มีคำนำหน้า เลขที่ หรือชั้นปนมาก็ได้) ระบบจะจับคู่กับรายชื่อนักเรียนให้อัตโนมัติ</p>
      <textarea id="pn-t" rows="7" class="inp font-mono text-sm" placeholder="1  เด็กชายสมชาย ใจดี  ม.2/1&#10;2  เด็กหญิงสมหญิง รักเรียน"></textarea>
      <div id="pn-out" class="mt-3"></div>`,
    onOpen: f => {
      const paint = () => {
        const lines = $('#pn-t', f).value.split(/\r?\n/).map(s => s.trim()).filter(Boolean).slice(0, 300);
        S.pn = lines.map(matchLine).filter(Boolean);
        const okN = S.pn.filter(x => x.s).length;
        $('#pn-out', f).innerHTML = S.pn.length ? `<p class="mb-2 text-sm font-bold"><span class="text-emerald-600"><i class="fa-solid fa-circle-check"></i> พบในรายชื่อ ${okN}</span> · <span class="text-amber-600"><i class="fa-solid fa-circle-question"></i> ไม่พบ ${S.pn.length - okN}</span></p>
          <div class="max-h-64 overflow-y-auto rounded-xl border border-slate-100">${S.pn.map((x, i) => `<label class="flex items-center gap-2 border-b border-slate-50 px-3 py-1.5 text-sm"><input type="checkbox" data-pn="${i}" checked style="accent-color:var(--primary)">${x.s ? `<i class="fa-solid fa-circle-check text-emerald-500"></i><span class="flex-1">${esc(x.s[3])} <span class="text-xs text-slate-500">${esc(x.s[1])}${x.dup ? ' · มีชื่อซ้ำหลายคน ตรวจสอบห้อง' : ''}</span></span>` : `<i class="fa-solid fa-circle-question text-amber-500"></i><span class="flex-1">${esc(x.text)} <span class="text-xs text-amber-600">(เพิ่มเป็นชื่อที่พิมพ์เอง)</span></span>`}</label>`).join('')}</div>` : '';
      };
      $('#pn-t', f).oninput = paint;
    },
    onSubmit: (fd, form) => {
      const pick = (S.pn || []).filter((x, i) => $(`[data-pn="${i}"]`, form)?.checked);
      if (!pick.length) throw new Error('ยังไม่มีรายชื่อ');
      let n = 0;
      pick.forEach(x => { if (addPerson(x.s ? { k: 's', id: x.s[0], n: x.s[3], c: x.s[1], no: x.s[2], role: 'w' } : { k: 'x', id: '', n: x.text, c: '', role: 'w' }, true)) n++; });
      paintPeople(); paintFiles(); paintSide(); toast(`เพิ่ม ${n} คน`);
    },
  });
}
function manualPerson() {
  const t = FM.a.target;
  openModal({
    title: '<i class="fa-solid fa-user-plus text-primary"></i> เพิ่มชื่อเอง', size: 'max-w-md', submit: 'เพิ่ม', submitIcon: 'fa-plus',
    body: `<p class="mb-3 rounded-xl bg-slate-50 p-2.5 text-xs text-slate-500">ใช้เมื่อไม่พบชื่อในรายชื่อ เช่น นักเรียนที่จบแล้ว บุคคลภายนอก หรือชื่อทีม</p>
      <label class="lbl">ชื่อ-สกุล / ชื่อทีม</label><input name="n" class="inp mb-3" maxlength="160" required>
      <label class="lbl">${t === 't' ? 'ตำแหน่ง / หน่วยงาน' : 'ชั้น (ถ้ามี) เช่น ม.3/2'}</label><input name="c" class="inp" maxlength="40">`,
    onSubmit: fd => { const n = String(fd.get('n')).trim(); if (!n) throw new Error('กรุณากรอกชื่อ'); addPerson({ k: 'x', id: '', n, c: String(fd.get('c')).trim(), role: 'w' }); },
  });
}

/* ---------- ผูกเหตุการณ์ ---------- */
function bindForm() {
  const root = $('#fm');
  root.addEventListener('input', e => {
    const el = e.target, a = FM.a;
    if (['title', 'organizer', 'venue', 'link', 'note', 'submitter', 'website'].includes(el.name)) { a[el.name] = el.value; FM.dirty = true; if (el.name === 'title') paintSide(); }
    if (el.name === 'year') { a.year = +el.value; FM.termManual = true; $('#fm-auto').textContent = ''; FM.dirty = true; }
  });
  root.addEventListener('change', e => {
    const el = e.target, a = FM.a;
    if (['level', 'category', 'result', 'target'].includes(el.name)) {
      a[el.name] = el.value; FM.dirty = true;
      const grpEl = el.closest('.flex, .seg-pick');
      $$(`input[name=${el.name}]`, root).forEach(i => { const lab = i.closest('label'); lab.classList.toggle('on', i.checked); lab.style.background = ''; lab.style.borderColor = ''; });
      if (el.name === 'level' || el.name === 'category') { const x = (cfg()[el.name === 'level' ? 'levels' : 'categories'] || []).find(v => v.id === el.value); const lab = el.closest('label'); if (x) { lab.style.background = x.color; lab.style.borderColor = x.color; } }
      void grpEl;
      if (el.name === 'target') { if (a.target === 't') FM.people = FM.people.filter(p => p.role === 'c' || p.k !== 's'); paintPeople(); paintFiles(); }
      if (el.name === 'result') paintPeople();
      paintSide();
    }
    if (el.name === 'date') { a.date = el.value; if (!FM.termManual && el.value) { Object.assign(a, termOf(el.value)); $('[name=sem]', root).value = a.sem; $('[name=year]', root).value = a.year; } FM.dirty = true; paintSide(); }
    if (el.name === 'sem') { a.sem = +el.value; FM.termManual = true; $('#fm-auto').textContent = ''; }
    if (el.name === 'group_id') a.group_id = el.value;
    if (el.matches('[data-pr]')) { const p = FM.people.find(x => x._u === el.closest('[data-pu]').dataset.pu); p.r = el.value; FM.dirty = true; }
    if (el.matches('[data-pfile]')) { addFiles(el.files, el.closest('[data-pu]').dataset.pu); el.value = ''; }
    if (el.id === 'fm-file') { addFiles(el.files); el.value = ''; }
    if (el.matches('[data-fk]')) { FM.files.find(f => f._u === el.closest('[data-fu]').dataset.fu).k = el.value; FM.dirty = true; }
    if (el.matches('[data-fp]')) { FM.files.find(f => f._u === el.closest('[data-fu]').dataset.fu).p = el.value; FM.dirty = true; paintPeople(); }
  });
  root.addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.mode) {
      if (b.dataset.mode === 'one' && fW().length > 1 && !(await confirmBox('เปลี่ยนเป็นแบบรายคน?', `ตอนนี้มี ${fW().length} คน — ระบบจะเก็บไว้เฉพาะคนแรก`))) return;
      FM.mode = b.dataset.mode;
      if (FM.mode === 'one') { const keep = fW()[0]; FM.people = FM.people.filter(p => p.role === 'c' || p === keep); FM.files.forEach(f => { if (f.p && !FM.people.some(p => p._u === f.p)) f.p = ''; }); }
      paintPeople(); paintFiles(); paintSide(); return;
    }
    if (b.matches('[data-prm]')) { const u = b.closest('[data-pu]').dataset.pu; FM.people = FM.people.filter(p => p._u !== u); FM.files.forEach(f => { if (f.p === u) f.p = ''; }); FM.dirty = true; paintPeople(); paintCoach(); paintFiles(); paintSide(); return; }
    if (b.matches('[data-frm]')) {
      const it = FM.files.find(f => f._u === b.closest('[data-fu]').dataset.fu);
      FM.files = FM.files.filter(f => f !== it); FM.dirty = true;
      if (it.isNew && it.id) API.del('/api/files/' + it.id).catch(() => { });
      if (FM.cover === it.id) FM.cover = '';
      paintFiles(); paintPeople(); paintSide(); return;
    }
    if (b.matches('[data-cover]')) { FM.cover = FM.files.find(f => f._u === b.closest('[data-fu]').dataset.fu).id; FM.dirty = true; paintFiles(); return; }
    if (b.dataset.add) { quickAdd(b.dataset.add); return; }
    const act = b.dataset.act;
    if (act === 'byclass') pickByClass();
    if (act === 'paste') pasteNames();
    if (act === 'manual') manualPerson();
    if (act === 'automatch') {
      const w = fW(), certs = FM.files.filter(f => (f.k || 'c') === 'c');
      if (!w.length || !certs.length) { toast('ต้องมีทั้งรายชื่อและไฟล์เกียรติบัตร', 'info'); return; }
      certs.forEach((f, i) => { f.p = w[i]?._u || ''; });
      FM.dirty = true; paintFiles(); paintPeople();
      toast(certs.length === w.length ? 'จับคู่ครบทุกคนแล้ว' : `จับคู่ ${Math.min(certs.length, w.length)} ใบ (เกียรติบัตร ${certs.length} ใบ / รายชื่อ ${w.length} คน)`, certs.length === w.length ? 'success' : 'info');
    }
    if (act === 'save') saveForm();
  });
  const dz = $('#fm-drop');
  ['dragenter', 'dragover'].forEach(ev => dz.addEventListener(ev, e => { e.preventDefault(); dz.classList.add('over'); }));
  ['dragleave', 'drop'].forEach(ev => dz.addEventListener(ev, e => { e.preventDefault(); dz.classList.remove('over'); }));
  dz.addEventListener('drop', e => addFiles(e.dataTransfer.files));
}
function onPaste(e) {
  if (!FM || !['new', 'edit'].includes(S.view)) return;
  const fs = [...(e.clipboardData?.files || [])].filter(f => /^image\//.test(f.type));
  if (fs.length) { e.preventDefault(); addFiles(fs.map((f, i) => new File([f], `วางจากคลิปบอร์ด-${Date.now()}-${i + 1}.png`, { type: f.type }))); }
}
document.addEventListener('paste', onPaste);
window.addEventListener('beforeunload', e => { if (FM?.dirty && ['new', 'edit'].includes(S.view)) { e.preventDefault(); e.returnValue = ''; } });

async function saveForm() {
  const a = FM.a, w = fW();
  if (FM.files.some(f => f.state === 'wait' || f.state === 'up')) return toast('รออัปโหลดไฟล์ให้เสร็จก่อน', 'info');
  const miss = !D.me && !String(a.submitter || '').trim() ? 'ชื่อผู้ส่งข้อมูล' : !a.title.trim() ? 'ชื่อผลงาน' : !a.level ? 'ระดับ' : !a.category ? 'ประเภทผลงาน' : !a.date ? 'วันที่' : (a.target !== 'o' && !w.length) ? 'ผู้ได้รับรางวัล' : '';
  if (miss) { Swal.fire({ icon: 'warning', title: 'ข้อมูลยังไม่ครบ', text: `กรุณาระบุ ${miss}` }); return; }
  if (!FM.edit) {
    const t = normName(a.title), dup = D.list.find(x => normName(x.title) === t && x.date === a.date && x.people.some(p => w.some(q => pkey(q) === pkey(p))));
    if (dup && !(await confirmBox('อาจบันทึกซ้ำ', `มีผลงาน "${dup.title}" วันที่ ${fmtDate(dup.date)} ของคนเดียวกันอยู่แล้ว — ต้องการบันทึกต่อหรือไม่?`, { ok: 'บันทึกต่อ' }))) return;
  }
  const okFiles = FM.files.filter(f => f.state === 'ok');
  const payload = {
    ...a, title: a.title.trim(),
    people: FM.people.map(p => ({ k: p.k, id: p.id, n: p.n, c: p.c, no: p.no, r: p.role === 'c' ? '' : p.r || '', role: p.role, note: p.note, f: p.role === 'c' ? [] : okFiles.filter(f => f.p === p._u).map(f => f.id) })),
    files: okFiles.map(f => ({ id: f.id, k: f.k || 'c', cap: f.cap })), cover: FM.cover,
  };
  const r = await run('กำลังบันทึก...', async () => {
    const res2 = FM.edit ? await API.put('/api/awards/' + FM.edit.id, payload) : await API.post('/api/awards', payload);
    await pull();
    return res2;
  });
  if (!r) return;
  FM.dirty = false;
  if (!D.me) try { localStorage.setItem('cert_submitter', String(FM.a.submitter || '').trim()); } catch { }
  if (!D.me && !r.verified && cfg().publicVerifiedOnly) {
    await Swal.fire({ icon: 'success', title: 'ส่งข้อมูลเรียบร้อยแล้ว', html: 'ขอบคุณครับ ผลงานจะแสดงบนเว็บ<b>หลังผู้ดูแลระบบตรวจสอบ</b><br>ถ้าต้องการแก้ไข กรุณาแจ้งผู้ดูแลระบบ', confirmButtonText: 'บันทึกผลงานอื่นต่อ', showDenyButton: true, denyButtonText: 'กลับหน้าแรก', confirmButtonColor: primary() })
      .then(x => { location.hash = x.isConfirmed ? '#/new?t=' + Date.now() : '#/home'; });
    return;
  }
  Swal.fire({ icon: 'success', title: FM.edit ? 'บันทึกการแก้ไขแล้ว' : 'บันทึกผลงานแล้ว', timer: 1400, showConfirmButton: false });
  if (!FM.edit && lvl(a.level).w >= 5) confetti(90);
  location.hash = '#/view?id=' + r.id;
}

function formView(params) {
  if (D.me?.viewas) { $('#view').innerHTML = empty('fa-eye', 'โหมดดูอย่างเดียว', 'บันทึกหรือแก้ไขข้อมูลไม่ได้'); return; }
  if (params.id) { const a = D.awards.get(params.id); if (!a || a.deleted) { $('#view').innerHTML = empty('fa-circle-question', 'ไม่พบผลงานนี้'); return; } if (!canEdit(a)) { $('#view').innerHTML = empty('fa-lock', 'ไม่มีสิทธิ์แก้ไข', 'แก้ไขได้เฉพาะผลงานที่ตนเองบันทึก หรือผู้ดูแลระบบ'); return; } }
  initForm(params);
  renderForm();
  S.leave = async () => !FM?.dirty || await confirmBox('ยังไม่ได้บันทึก', 'ต้องการออกจากหน้านี้โดยไม่บันทึกหรือไม่?', { danger: true, ok: 'ออกโดยไม่บันทึก' });
}
VIEWS.new = { render: formView };
VIEWS.edit = { render: formView };
