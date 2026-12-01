/* ======================================================================
 * admin.js — ตรวจสอบผลงาน, รายชื่อนักเรียน, ผู้ใช้งาน, ถังขยะ,
 *            พื้นที่จัดเก็บ/สำรองข้อมูล, ตั้งค่าระบบ, บัญชีของฉัน
 * ==================================================================== */
'use strict';

/* ---------- ตรวจสอบผลงาน ---------- */
VIEWS.verify = {
  render() {
    const f = S.vf = S.vf || { q: '', year: '' };
    $('#view').innerHTML = pageHead('fa-list-check', 'ตรวจสอบผลงาน', 'ยืนยันความถูกต้องของผลงานที่ครูบันทึก (ผลงานที่ผู้ดูแลบันทึกเองจะผ่านการตรวจสอบอัตโนมัติ)') + `
      <div class="card mb-4 flex flex-wrap items-center gap-2 p-3 sm:p-4 fade-in" id="vf">${searchBox(f)}${filterFields(f, ['year', 'level', 'cat'])}</div>
      <div class="mb-3 flex flex-wrap items-center gap-2"><label class="btn btn-ghost btn-sm"><input type="checkbox" id="vf-all" class="mr-1" style="accent-color:var(--primary)"> เลือกทั้งหมด</label>
        <button class="btn btn-primary btn-sm" data-act="ok"><i class="fa-solid fa-circle-check"></i> ยืนยันที่เลือก</button><span id="vf-count" class="text-sm font-bold text-slate-500"></span></div>
      <div id="vf-out"></div>`;
    const out = () => {
      const list = filterAwards(D.list, { ...f, ver: '0' });
      $('#vf-count').textContent = `รอตรวจสอบ ${nf(list.length)} รายการ`;
      $('#vf-out').innerHTML = list.length ? `<div class="card divide-y divide-slate-100 overflow-hidden">${list.slice(0, 200).map(a => `<div class="flex flex-wrap items-center gap-3 px-3 py-2.5 sm:px-4">
          <input type="checkbox" data-id="${a.id}" class="h-5 w-5" style="accent-color:var(--primary)">
          ${coverOf(a) ? `<img src="${fileUrl(coverOf(a), 1)}" class="h-12 w-16 rounded-lg object-cover" loading="lazy" alt="">` : `<span class="flex h-12 w-16 items-center justify-center rounded-lg bg-slate-100 text-slate-400"><i class="fa-solid fa-image"></i></span>`}
          <a href="#/view?id=${a.id}" class="min-w-[12rem] flex-1"><p class="font-bold text-slate-800 hover:underline">${esc(a.title)}</p><p class="text-xs text-slate-500">${fmtDate(a.date)} · ${esc(lvl(a.level).name)} · ${esc(winners(a).map(p => bareName(p.n)).slice(0, 3).join(', '))}${winners(a).length > 3 ? ' …' : ''} · ไฟล์ ${a.files.length}</p></a>
          <span class="text-xs text-slate-400">บันทึกโดย ${esc(a.created_name || '-')}<br>${ago(a.created_at)}</span>
          <button class="btn btn-soft btn-sm" data-one="${a.id}"><i class="fa-solid fa-check"></i> ยืนยัน</button></div>`).join('')}</div>` : empty('fa-circle-check', 'ไม่มีผลงานรอตรวจสอบ', 'ทุกรายการได้รับการตรวจสอบแล้ว 🎉');
    };
    const send = async ids => {
      if (!ids.length) return toast('ยังไม่ได้เลือกรายการ', 'info');
      await run('กำลังบันทึก...', async () => { await API.post('/api/awards/verify', { ids, verified: true }); await pull(); toast(`ยืนยันแล้ว ${ids.length} รายการ`); paintBadges(); out(); });
    };
    let t; bindFilters($('#vf'), f, () => { clearTimeout(t); t = setTimeout(out, 120); });
    $('#vf-all').onchange = e => $$('#vf-out [data-id]').forEach(c => { c.checked = e.target.checked; });
    $('#view').onclick = e => {
      const one = e.target.closest('[data-one]'); if (one) return send([one.dataset.one]);
      if (e.target.closest('[data-act=ok]')) send($$('#vf-out [data-id]:checked').map(c => c.dataset.id));
    };
    out();
  },
};

/* ---------- รายชื่อนักเรียน ---------- */
VIEWS.students = {
  render() {
    const f = S.sf = S.sf || { cls: '', q: '' };
    const classes = uniq(D.students.map(s => s[1])).sort((a, b) => classLevel(a) - classLevel(b) || a.localeCompare(b, 'th', { numeric: true }));
    const cnt = c => D.students.filter(s => s[1] === c).length;
    const manual = String(D.stuVer).startsWith('manual-');
    $('#view').innerHTML = pageHead('fa-user-graduate', 'รายชื่อนักเรียน', 'ดึงจากระบบประเมินสมรรถนะโดยอัตโนมัติทุกชั่วโมง (ใช้สำหรับค้นหาตอนบันทึกผลงาน)',
      `<button class="btn btn-primary btn-sm" data-act="sync"><i class="fa-solid fa-rotate"></i> ซิงค์ตอนนี้</button>${D.me.isAdmin ? '<button class="btn btn-ghost btn-sm" data-act="import"><i class="fa-solid fa-file-import"></i> นำเข้าเอง</button>' : ''}`) + `
      <div class="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">${kpi('fa-user-graduate', 'นักเรียนทั้งหมด', D.students.length, '#0284c7', manual ? 'นำเข้าเอง' : 'จากระบบประเมินสมรรถนะ')}${kpi('fa-people-roof', 'ห้องเรียน', classes.length, '#059669')}
        ${kpi('fa-award', 'นักเรียนที่มีผลงาน', D.students.filter(s => D.byPerson.has('s:' + s[0])).length, '#d97706')}<div class="card p-4"><p class="text-xs font-bold text-slate-500">อัปเดตล่าสุด</p><p class="mt-1 font-extrabold text-slate-800">${D.stuAt ? fmtDT(D.stuAt) : 'ยังไม่เคยซิงค์'}</p></div></div>
      <div class="card mb-4 p-3 sm:p-4 fade-in" id="sf"><div class="flex flex-wrap gap-1.5">${['', ...classes].map(c => `<button data-cls="${esc(c)}" class="chip-sel ${f.cls === c ? 'on' : ''}">${c ? esc(c) + ` <span class="opacity-70">${cnt(c)}</span>` : 'ทุกห้อง'}</button>`).join('')}</div>
        <div class="mt-3">${searchBox(f, 'ค้นหาชื่อนักเรียน')}</div></div><div id="sf-out"></div>`;
    const out = () => {
      const q = normName(f.q);
      const list = D.students.filter(s => (!f.cls || s[1] === f.cls) && (!q || normName(s[3]).includes(q))).slice(0, 400);
      $('#sf-out').innerHTML = list.length ? `<div class="card table-wrap"><table class="tbl"><thead><tr><th>ชั้น</th><th>เลขที่</th><th>ชื่อ-สกุล</th><th class="text-center">ผลงาน</th></tr></thead><tbody>${list.map(s => { const n = (D.byPerson.get('s:' + s[0]) || []).filter(x => x.p.role !== 'c').length; return `<tr class="cursor-pointer" onclick="location.hash='${personHref('s:' + s[0])}'"><td>${esc(s[1])}</td><td>${s[2] || '-'}</td><td class="font-semibold">${esc(s[3])}</td><td class="text-center">${n ? `<span class="badge tb1">${n}</span>` : '<span class="text-slate-300">-</span>'}</td></tr>`; }).join('')}</tbody></table></div>`
        : empty('fa-user-graduate', D.students.length ? 'ไม่พบชื่อ' : 'ยังไม่มีรายชื่อนักเรียน', D.students.length ? '' : 'กด "ซิงค์ตอนนี้" เพื่อดึงจากระบบประเมินสมรรถนะ หรือ "นำเข้าเอง"');
    };
    let t; bindFilters($('#sf'), f, () => { clearTimeout(t); t = setTimeout(out, 150); });
    $('#view').onclick = async e => {
      const c = e.target.closest('[data-cls]'); if (c) { f.cls = c.dataset.cls; $$('#sf [data-cls]').forEach(b => b.classList.toggle('on', b === c)); out(); return; }
      const b = e.target.closest('[data-act]'); if (!b) return;
      if (b.dataset.act === 'sync') {
        const r = await run('กำลังดึงรายชื่อจากระบบประเมินสมรรถนะ...', () => API.post('/api/sync/students'));
        if (!r) return;
        if (!r.ok) return Swal.fire({ icon: 'warning', title: 'ซิงค์ไม่สำเร็จ', text: r.error });
        await pull(); toast(r.unchanged ? 'รายชื่อเป็นปัจจุบันแล้ว' : `ได้รายชื่อ ${nf(r.count)} คน`); this.render();
      }
      if (b.dataset.act === 'import') this.importModal();
    };
    out();
  },
  importModal() {
    openModal({
      title: '<i class="fa-solid fa-file-import text-primary"></i> นำเข้ารายชื่อนักเรียนเอง', size: 'max-w-2xl', submit: 'นำเข้า (แทนที่รายชื่อเดิม)', submitIcon: 'fa-file-import',
      body: `<p class="mb-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-800"><i class="fa-solid fa-triangle-exclamation"></i> ใช้เมื่อยังเชื่อมระบบประเมินสมรรถนะไม่ได้ · ถ้าเชื่อมแล้ว รายชื่อจะถูกแทนที่ด้วยข้อมูลจากระบบประเมินสมรรถนะในรอบซิงค์ถัดไป (ผลงานที่บันทึกไว้ไม่หาย)</p>
        <p class="mb-2 text-sm text-slate-600">คัดลอกจาก Excel 3 คอลัมน์: <b>ชั้น</b> · <b>เลขที่</b> · <b>ชื่อ-สกุล</b> (หรือ 4 คอลัมน์ขึ้นต้นด้วย <b>รหัสนักเรียน</b>)</p>
        <textarea name="t" rows="10" class="inp font-mono text-sm" placeholder="ม.1/1&#9;1&#9;เด็กชายสมชาย ใจดี&#10;ม.1/1&#9;2&#9;เด็กหญิงสมหญิง รักเรียน"></textarea><p id="im-prev" class="mt-2 text-sm font-bold text-slate-500"></p>`,
      onOpen: f => { $('[name=t]', f).oninput = e => { $('#im-prev', f).textContent = `พบ ${parseStu(e.target.value).length} คน`; }; },
      onSubmit: async fd => {
        const rows = parseStu(String(fd.get('t')));
        if (!rows.length) throw new Error('ไม่พบรายชื่อ');
        await API.post('/api/students/import', { rows });
        await pull(); toast(`นำเข้า ${nf(rows.length)} คน`); this.render();
      },
    });
  },
};
function parseStu(t) {
  return t.split(/\r?\n/).map(l => l.split(/\t|,/).map(s => s.trim())).filter(c => c.length >= 3).map((c, i) => {
    if (c.length >= 4 && !/^ม/.test(c[0])) return [c[0], c[1], +c[2] || 0, c.slice(3).join(' ')];
    return ['m' + (i + 1) + '-' + normName(c.slice(2).join(' ')).slice(0, 20), c[0], +c[1] || 0, c.slice(2).join(' ')];
  }).filter(r => r[3]);
}

/* ---------- ผู้ใช้งาน ---------- */
VIEWS.users = {
  render() {
    const f = S.uf = S.uf || { q: '' };
    const mg = new Set((cfg().managers || []).map(String));
    const ROLE = { admin: 'ผู้ดูแลระบบ', teacher: 'ครู', head: 'หัวหน้ากลุ่มสาระ', measure: 'งานวัดผล', deputy: 'รองผู้อำนวยการ', director: 'ผู้อำนวยการ' };
    $('#view').innerHTML = pageHead('fa-users-gear', 'ผู้ใช้งาน', 'รายชื่อจากทะเบียนผู้ใช้งานกลาง (หน้าเว็บรวม) — เพิ่ม/แก้ไขผู้ใช้ที่หน้าเว็บรวม',
      '<button class="btn btn-primary btn-sm" data-act="sync"><i class="fa-solid fa-rotate"></i> ซิงค์จากทะเบียนกลาง</button>') + `
      <div class="card mb-4 p-3 fade-in" id="uf">${searchBox(f, 'ค้นหาชื่อ / ตำแหน่ง')}</div>
      <p class="mb-3 rounded-xl bg-sky-50 p-3 text-sm text-sky-800"><i class="fa-solid fa-circle-info"></i> <b>ผู้ดูแลงานเกียรติบัตร</b> = ตรวจสอบ แก้ไข และลบผลงานของทุกคนได้ ดูรายชื่อนักเรียน ถังขยะ (ผู้ดูแลระบบกำหนดได้ที่นี่ ไม่กระทบระบบอื่น)</p>
      <div id="uf-out"></div>`;
    const out = () => {
      const q = normName(f.q);
      const list = D.users.filter(u => !q || normName(u.full_name + u.position + u.username).includes(q));
      $('#uf-out').innerHTML = `<div class="card table-wrap"><table class="tbl"><thead><tr><th>ชื่อ-สกุล</th><th>ชื่อผู้ใช้</th><th>ตำแหน่ง / สิทธิ์</th><th class="text-center">ผลงานที่บันทึก</th><th class="text-center">ผู้ดูแลงานเกียรติบัตร</th></tr></thead><tbody>${list.map(u => {
        const n = D.list.filter(a => sameId(a.created_by, u.id)).length;
        return `<tr class="${u.active ? '' : 'opacity-50'}"><td><a href="${personHref('t:' + u.id)}" class="flex items-center gap-2 font-semibold hover:underline"><span class="flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold text-white" style="background:${avColor(u.full_name)}">${esc(initial(u.full_name))}</span>${esc(u.full_name)}</a></td>
        <td class="text-xs text-slate-500">${esc(u.username)}${u.source === 'portal' ? ' <span class="badge bg-sky-50 text-sky-700">ทะเบียนกลาง</span>' : ' <span class="badge bg-slate-100 text-slate-600">บัญชีในระบบนี้</span>'}${u.active ? '' : ' <span class="badge bg-rose-50 text-rose-600">ปิดใช้งาน</span>'}</td>
        <td class="text-xs">${esc(u.position || '')}<br><span class="text-slate-400">${ROLE[u.role] || u.role}</span></td><td class="text-center">${n || '-'}</td>
        <td class="text-center">${u.role === 'admin' ? '<span class="badge tb1"><i class="fa-solid fa-shield-halved"></i> ผู้ดูแลระบบ</span>' : `<input type="checkbox" data-mg="${u.id}" class="h-5 w-5" style="accent-color:var(--primary)" ${mg.has(String(u.id)) ? 'checked' : ''} ${D.me.isAdmin ? '' : 'disabled'}>`}</td></tr>`; }).join('')}</tbody></table></div>`;
    };
    let t; bindFilters($('#uf'), f, () => { clearTimeout(t); t = setTimeout(out, 150); });
    $('#view').onchange = async e => {
      const c = e.target.closest('[data-mg]'); if (!c) return;
      const set = new Set((cfg().managers || []).map(String)); c.checked ? set.add(String(c.dataset.mg)) : set.delete(String(c.dataset.mg));
      const ok = await run('กำลังบันทึก...', async () => { await API.put('/api/settings', { cfg: { ...cfg(), managers: [...set] } }); await pull(); return true; });
      if (ok) toast('บันทึกแล้ว'); else c.checked = !c.checked;
    };
    $('#view').onclick = async e => {
      if (!e.target.closest('[data-act=sync]')) return;
      const r = await run('กำลังซิงค์ผู้ใช้งาน...', () => API.post('/api/sync/users'));
      if (!r) return;
      if (!r.ok) return Swal.fire({ icon: 'warning', title: 'ซิงค์ไม่สำเร็จ', text: r.error });
      await pull(); toast(`เพิ่ม ${r.added} · อัปเดต ${r.updated} · ปิด ${r.disabled}`); this.render();
    };
    out();
  },
};

/* ---------- ถังขยะ ---------- */
VIEWS.trash = {
  render() {
    $('#view').innerHTML = pageHead('fa-trash-can-arrow-up', 'ถังขยะ', 'ผลงานที่ถูกลบ — กู้คืนได้ภายใน 30 วัน หลังจากนั้นระบบจะลบถาวรพร้อมไฟล์แนบ') +
      (D.trash.length ? `<div class="card divide-y divide-slate-100 overflow-hidden fade-in">${D.trash.map(a => {
        const left = Math.max(0, 30 - Math.floor((Date.now() - new Date(a.deleted_at)) / 864e5));
        return `<div class="flex flex-wrap items-center gap-3 px-4 py-3"><div class="min-w-[12rem] flex-1"><p class="font-bold text-slate-800">${esc(a.title)}</p><p class="text-xs text-slate-500">${fmtDate(a.date)} · ${esc(lvl(a.level).name)} · ${winners(a).length} คน · ไฟล์ ${a.files.length} · ลบโดย ${esc(a.updated_name || '-')} ${ago(a.deleted_at)}</p></div>
          <span class="badge ${left < 7 ? 'bg-rose-50 text-rose-600' : 'bg-slate-100 text-slate-600'}">ลบถาวรใน ${left} วัน</span>
          ${canEdit(a) ? `<button class="btn btn-soft btn-sm" data-restore="${a.id}"><i class="fa-solid fa-rotate-left"></i> กู้คืน</button>` : ''}
          ${D.me.isManager ? `<button class="btn btn-danger btn-sm" data-purge="${a.id}"><i class="fa-solid fa-fire"></i> ลบถาวร</button>` : ''}</div>`; }).join('')}</div>` : empty('fa-trash-can', 'ถังขยะว่าง'));
    $('#view').onclick = async e => {
      const r = e.target.closest('[data-restore]'), p = e.target.closest('[data-purge]');
      if (r) await run('กำลังกู้คืน...', async () => { await API.post(`/api/awards/${r.dataset.restore}/restore`); await pull(); toast('กู้คืนแล้ว'); this.render(); });
      if (p && await confirmBox('ลบถาวร?', 'ผลงานและไฟล์แนบทั้งหมดจะถูกลบและกู้คืนไม่ได้', { danger: true, ok: 'ลบถาวร' }))
        await run('กำลังลบ...', async () => { await API.post(`/api/awards/${p.dataset.purge}/purge`); await pull(); toast('ลบถาวรแล้ว'); this.render(); });
    };
  },
};

/* ---------- พื้นที่จัดเก็บ / สำรองข้อมูล ---------- */
VIEWS.storage = {
  async render() {
    $('#view').innerHTML = pageHead('fa-database', 'พื้นที่จัดเก็บ / สำรองข้อมูล', 'ขนาดไฟล์ที่ใช้ และดาวน์โหลดข้อมูลสำรอง') + '<div class="grid gap-4 md:grid-cols-3"><div class="skeleton h-32"></div><div class="skeleton h-32"></div><div class="skeleton h-32"></div></div>';
    const s = await API.get('/api/admin/storage');
    const used = s.files.bytes || 0, lg = s.legacy;
    const link = (href, icon, t) => `<a href="${esc(href)}" target="_blank" rel="noopener" class="btn btn-ghost btn-sm"><i class="${icon}"></i> ${t}</a>`;
    $('#view').innerHTML = pageHead('fa-database', 'พื้นที่จัดเก็บ / สำรองข้อมูล', 'ข้อมูลอยู่ใน Google Sheet · ไฟล์อยู่ใน Google Drive ของโรงเรียน') + `
      <div class="grid gap-4 lg:grid-cols-3">
        <div class="card p-5 lg:col-span-2 fade-in"><h3 class="mb-1 font-extrabold text-slate-800"><i class="fa-brands fa-google-drive text-primary"></i> ไฟล์ใน Google Drive</h3>
          <p class="mb-4 text-xs text-slate-500">แยกโฟลเดอร์ตามหมวด / ปีการศึกษา · ไฟล์ที่ลบไปอยู่ในถังขยะของ Drive 30 วัน</p>
          <p class="text-3xl font-extrabold text-slate-800">${fmtSize(used)}</p>
          <div class="mt-4 grid grid-cols-3 gap-2 text-center"><div class="rounded-xl bg-slate-50 p-3"><p class="text-xl font-extrabold">${nf(s.files.n)}</p><p class="text-xs text-slate-500">ไฟล์ทั้งหมด</p></div><div class="rounded-xl bg-slate-50 p-3"><p class="text-xl font-extrabold">${nf(s.awards.live || 0)}</p><p class="text-xs text-slate-500">ผลงาน</p></div><div class="rounded-xl bg-slate-50 p-3"><p class="text-xl font-extrabold">${nf(s.awards.trash || 0)}</p><p class="text-xs text-slate-500">ในถังขยะ</p></div></div>
          <div class="mt-4 flex flex-wrap gap-2">${link(s.driveUrl, 'fa-brands fa-google-drive', 'เปิดโฟลเดอร์ Drive')}${link(s.sheetUrl, 'fa-solid fa-table', 'เปิด Google Sheet ฐานข้อมูล')}</div>
          ${D.me.isAdmin ? `<div class="mt-4 flex flex-wrap items-center gap-2"><button class="btn btn-ghost btn-sm" data-act="clean"><i class="fa-solid fa-broom"></i> ล้างไฟล์ค้าง / ถังขยะเกิน 30 วัน</button><span class="text-xs text-slate-400">ไฟล์ที่อัปโหลดแต่ไม่ได้บันทึก ${nf(s.files.orphan || 0)} ไฟล์ (ระบบล้างให้อัตโนมัติทุกคืน)</span></div>` : ''}</div>
        <div class="card p-5 fade-in"><h3 class="mb-3 font-extrabold text-slate-800"><i class="fa-solid fa-plug text-primary"></i> การเชื่อมต่อ</h3>
          <p class="flex items-center gap-2 py-1 text-sm"><i class="fa-solid ${s.portal ? 'fa-circle-check text-emerald-500' : 'fa-circle-xmark text-rose-500'}"></i> ทะเบียนผู้ใช้งานกลาง (หน้าเว็บรวม)</p>
          <p class="text-xs text-slate-400">ซิงค์ล่าสุด: ${s.usersAt ? fmtDT(s.usersAt) : '-'}</p>
          <p class="flex items-center gap-2 py-1 text-sm"><i class="fa-solid ${s.competency ? 'fa-circle-check text-emerald-500' : 'fa-circle-xmark text-rose-500'}"></i> ระบบประเมินสมรรถนะ (รายชื่อนักเรียน)</p>
          <p class="text-xs text-slate-400">รายชื่อนักเรียนล่าสุด: ${s.studentsAt ? fmtDT(s.studentsAt) : '-'}</p>
          ${lg ? `<div class="mt-3 rounded-xl bg-slate-50 p-3 text-sm"><p class="font-bold text-slate-700"><i class="fa-solid fa-file-import text-primary"></i> นำเข้าจากระบบเดิม</p><p class="text-xs text-slate-500">${nf(lg.done)} รายการ · คัดลอกไฟล์ ${nf(lg.files)} ไฟล์${lg.fileErrors ? ` · ไฟล์ที่เปิดไม่ได้ ${nf(lg.fileErrors)}` : ''} · ${lg.finished ? 'เสร็จแล้ว' : 'กำลังทำ...'}</p></div>` : ''}</div></div>
      <div class="card mt-4 p-5 fade-in"><h3 class="mb-1 font-extrabold text-slate-800"><i class="fa-solid fa-download text-primary"></i> ดาวน์โหลดข้อมูลสำรอง</h3><p class="mb-3 text-sm text-slate-500">ข้อมูลผลงานทั้งหมด (ไฟล์รูปอยู่ใน Google Drive อยู่แล้ว · Google Sheet มีประวัติเวอร์ชันย้อนหลังให้)</p>
        <div class="flex flex-wrap gap-2"><button class="btn btn-primary btn-sm" data-act="json"><i class="fa-solid fa-file-code"></i> JSON (ทั้งหมด)</button><button class="btn btn-ghost btn-sm" data-act="csv"><i class="fa-solid fa-file-csv text-emerald-600"></i> CSV รายคน (ทุกปี)</button></div></div>`;
    $('#view').onclick = async e => {
      const b = e.target.closest('[data-act]'); if (!b) return;
      if (b.dataset.act === 'json') {
        const blob = new Blob([JSON.stringify({ exported_at: new Date().toISOString(), settings: D.cfg, awards: [...D.awards.values()].map(({ _hay, _tier, ...a }) => a) }, null, 1)], { type: 'application/json' });
        const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `certificate-backup-${todayISO()}.json`; a.click();
      }
      if (b.dataset.act === 'csv') exportCSV(D.list, 'ผลงานทั้งหมด');
      if (b.dataset.act === 'clean') { const r = await run('กำลังล้างข้อมูล...', () => API.post('/api/admin/cleanup')); if (r) { toast(`ลบถาวร ${r.purged} รายการ · ไฟล์ ${r.files} ไฟล์`); await pull(); this.render(); } }
    };
  },
};

/* ---------- ตั้งค่าระบบ ---------- */
/** รายการที่แก้ไขในหน้าตั้งค่า: กลุ่มสาระ/งาน แยกเก็บ (ตาราง learning_groups) นอกนั้นอยู่ใน cfg */
const setList = key => (key === 'groups' ? S.grpDraft : S.cfgDraft[key]);
const ICONS = ['fa-book-open', 'fa-flask', 'fa-language', 'fa-palette', 'fa-medal', 'fa-hand-holding-heart', 'fa-hands-helping', 'fa-campground', 'fa-screwdriver-wrench', 'fa-lightbulb', 'fa-chalkboard-user', 'fa-star', 'fa-music', 'fa-futbol', 'fa-calculator', 'fa-laptop-code', 'fa-robot', 'fa-earth-asia', 'fa-leaf', 'fa-pen-nib', 'fa-masks-theater', 'fa-microphone', 'fa-person-running', 'fa-trophy', 'fa-school', 'fa-heart', 'fa-shield-heart', 'fa-seedling'];
VIEWS.settings = {
  render() {
    const c = S.cfgDraft = JSON.parse(JSON.stringify(cfg()));
    $('#view').innerHTML = pageHead('fa-sliders', 'ตั้งค่าระบบ', 'ข้อมูลโรงเรียน ภาคเรียนปัจจุบัน ประเภท ระดับ และผลรางวัล', '<button class="btn btn-primary" data-act="save"><i class="fa-solid fa-floppy-disk"></i> บันทึกการตั้งค่า</button>') + `
      <div class="grid gap-5 lg:grid-cols-2" id="st">
        <div class="card p-5 fade-in"><h3 class="mb-3 font-extrabold text-slate-800"><i class="fa-solid fa-school text-primary"></i> ข้อมูลทั่วไป</h3>
          <label class="lbl">ชื่อระบบ</label><input class="inp mb-3" data-k="systemTitle" value="${esc(c.systemTitle)}">
          <label class="lbl">ชื่อโรงเรียน</label><input class="inp mb-3" data-k="schoolName" value="${esc(c.schoolName)}">
          <div class="mb-3 grid grid-cols-2 gap-3"><div><label class="lbl">ภาคเรียนปัจจุบัน</label><select class="inp" data-k="curSem"><option value="1" ${c.curSem == 1 ? 'selected' : ''}>1</option><option value="2" ${c.curSem == 2 ? 'selected' : ''}>2</option></select></div><div><label class="lbl">ปีการศึกษา</label><input type="number" class="inp" data-k="curYear" value="${c.curYear}"></div></div>
          <label class="lbl">ธีมสีเริ่มต้น</label><select class="inp mb-3" data-k="theme">${THEMES.map(([k, n]) => `<option value="${k}" ${c.theme === k ? 'selected' : ''}>${n}</option>`).join('')}</select>
          <label class="mb-1 flex items-start gap-2 text-sm font-semibold"><input type="checkbox" data-k="publicView" ${c.publicView ? 'checked' : ''} class="mt-0.5 h-4 w-4" style="accent-color:var(--primary)"> <span>เปิดให้ทุกคนดู <b>แดชบอร์ด / ค้นหาผลงาน / รายละเอียดผลงาน</b> ได้โดยไม่ต้องเข้าสู่ระบบ<span class="block text-xs font-normal text-slate-500">ผู้ชมจะเห็นชื่อ-ชั้นของนักเรียนและรูปเกียรติบัตร (ไม่เห็นรายชื่อนักเรียนทั้งโรงเรียน ถังขยะ หรือเมนูอื่น)</span></span></label>
          <div class="mb-2 ml-6 space-y-1.5 rounded-xl bg-slate-50 p-2.5"><p class="text-xs font-bold text-slate-500"><i class="fa-solid fa-user-shield text-primary"></i> ความเป็นส่วนตัวของนักเรียน (เฉพาะผู้ที่ไม่ได้เข้าสู่ระบบ)</p>
            <label class="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" data-k="publicVerifiedOnly" ${c.publicVerifiedOnly ? 'checked' : ''} class="h-4 w-4" style="accent-color:var(--primary)"> แสดงเฉพาะผลงานที่ "ตรวจสอบแล้ว"</label>
            <label class="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" data-k="publicHideSurname" ${c.publicHideSurname ? 'checked' : ''} class="h-4 w-4" style="accent-color:var(--primary)"> ซ่อนนามสกุลนักเรียน (เช่น ด.ช.สมชาย ใ.)</label></div>
          <label class="mb-2 ml-6 flex items-center gap-2 text-sm font-semibold"><input type="checkbox" data-k="publicStats" ${c.publicStats ? 'checked' : ''} class="h-4 w-4" style="accent-color:var(--primary)"> ถ้าปิดด้านบน: ยังแสดงตัวเลขสรุปที่หน้าแรก (ไม่มีชื่อ)</label>
          <label class="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" data-k="teacherEditAll" ${c.teacherEditAll ? 'checked' : ''} class="h-4 w-4" style="accent-color:var(--primary)"> ครูทุกคนแก้ไขผลงานของคนอื่นได้</label></div>
        <div class="card p-5 fade-in" data-list="levels"></div>
        <div class="card p-5 fade-in" data-list="categories"></div>
        <div class="card p-5 fade-in" data-list="results"></div>
        <div class="card p-5 fade-in" data-list="groups"></div></div>`;
    S.grpDraft = D.groups.map(g => ({ ...g }));
    ['levels', 'categories', 'results', 'groups'].forEach(k => this.paintList(k));
    const root = $('#st');
    root.addEventListener('input', e => {
      const el = e.target;
      if (el.dataset.k) S.cfgDraft[el.dataset.k] = el.type === 'checkbox' ? el.checked : el.type === 'number' || el.dataset.k === 'curSem' ? +el.value : el.value;
      const row = el.closest('[data-i]');
      if (row && el.dataset.f) { const item = setList(row.closest('[data-list]').dataset.list)[+row.dataset.i]; item[el.dataset.f] = el.type === 'number' || el.dataset.f === 'tier' ? +el.value : el.value; if (el.dataset.f === 'icon' || el.dataset.f === 'color') { const ic = $('[data-ic]', row); if (ic) { ic.className = `fa-solid ${item.icon || 'fa-star'}`; ic.parentElement.style.background = item.color; } } }
    });
    $('#view').onclick = async e => {
      const b = e.target.closest('button'); if (!b) return;
      const box = b.closest('[data-list]'), key = box?.dataset.list, list = key && setList(key);
      const i = +b.closest('[data-i]')?.dataset.i;
      if (b.dataset.add) { list.push(key === 'levels' ? { id: 'l' + Date.now().toString(36), name: '', w: 1, color: '#64748b' } : key === 'categories' ? { id: 'c' + Date.now().toString(36), name: '', color: '#64748b', icon: 'fa-star' } : key === 'groups' ? { id: 0, name: '' } : { id: 'r' + Date.now().toString(36), name: '', tier: 5 }); this.paintList(key); $(`[data-list=${key}] [data-i="${list.length - 1}"] input`)?.focus(); }
      if (b.dataset.up && i > 0) { [list[i - 1], list[i]] = [list[i], list[i - 1]]; this.paintList(key); }
      if (b.dataset.rm) {
        const id = list[i].id, field = { levels: 'level', categories: 'category', results: 'result', groups: 'group_id' }[key];
        const used = !id ? 0 : D.list.filter(a => a[field] === id || (key === 'results' && a.people.some(p => p.r === id))).length;
        if (used && !(await confirmBox('รายการนี้ถูกใช้อยู่', `มีผลงาน ${used} รายการที่ใช้ "${list[i].name}" — ถ้าลบ ผลงานเหล่านั้นจะแสดงเป็น "(ถูกลบ)" ต้องการลบหรือไม่?`, { danger: true, ok: 'ลบ' }))) return;
        list.splice(i, 1); this.paintList(key);
      }
      if (b.dataset.act === 'save') {
        const bad = ['levels', 'categories', 'results', 'groups'].find(k => setList(k).some(x => !String(x.name).trim()));
        if (bad) return Swal.fire({ icon: 'warning', title: 'มีรายการที่ยังไม่ได้ตั้งชื่อ' });
        const grpChanged = JSON.stringify(S.grpDraft.map(g => [g.id, g.name.trim()])) !== JSON.stringify(D.groups.map(g => [g.id, g.name]));
        const ok = await run('กำลังบันทึก...', async () => {
          await API.put('/api/settings', { cfg: S.cfgDraft });
          if (grpChanged) await API.put('/api/groups', { groups: S.grpDraft.map(g => ({ id: g.id, name: g.name.trim() })) });
          await pull(); applyBrand(); toast('บันทึกการตั้งค่าแล้ว'); return true;
        });
        if (ok) this.render();
      }
    };
  },
  paintList(key) {
    const list = setList(key), box = $(`[data-list=${key}]`);
    const T = { levels: ['fa-layer-group', 'ระดับของผลงาน', 'น้ำหนัก = ใช้คิดคะแนนเกียรติยศ (โรงเรียน 1 … นานาชาติ 7)'], categories: ['fa-shapes', 'ประเภทผลงาน', 'ไอคอนและสีใช้แสดงบนการ์ด/กราฟ'], results: ['fa-medal', 'ผลรางวัล', 'กลุ่มเหรียญ: ทอง/เงิน/ทองแดง/ชมเชย/เข้าร่วม ใช้ทำตารางเหรียญ'], groups: ['fa-book', 'กลุ่มสาระ / งานที่รับผิดชอบ', 'ใช้เลือกในฟอร์มบันทึกผลงาน และทำรายงานตามกลุ่มสาระ/งาน'] }[key];
    box.innerHTML = `<div class="mb-3 flex items-center justify-between"><div><h3 class="font-extrabold text-slate-800"><i class="fa-solid ${T[0]} text-primary"></i> ${T[1]}</h3><p class="text-xs text-slate-500">${T[2]}</p></div><button class="btn btn-soft btn-sm" data-add="1"><i class="fa-solid fa-plus"></i> เพิ่ม</button></div>
      <div class="space-y-2">${list.map((x, i) => `<div class="flex items-center gap-2" data-i="${i}">
        ${key === 'groups' ? `<span class="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary-light text-primary"><i class="fa-solid fa-book"></i></span>` : key === 'categories' ? `<span class="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-white" style="background:${x.color}"><i data-ic class="fa-solid ${x.icon}"></i></span>` : key === 'levels' ? `<span class="h-9 w-2 shrink-0 rounded-full" style="background:${x.color}"></span>` : medal(x.tier)}
        <input class="inp inp-sm flex-1" data-f="name" value="${esc(x.name)}" placeholder="ชื่อ">
        ${key === 'levels' ? `<input type="number" min="0" max="20" class="inp inp-sm w-16" data-f="w" value="${x.w}" title="น้ำหนัก">` : ''}
        ${key === 'groups' ? '' : key !== 'results' ? `<input type="color" class="h-9 w-10 shrink-0 cursor-pointer rounded-lg border border-slate-200" data-f="color" value="${x.color}">` : `<select class="inp inp-sm w-28" data-f="tier">${Object.entries(TIER).map(([k, v]) => `<option value="${k}" ${+x.tier === +k ? 'selected' : ''}>${v}</option>`).join('')}</select>`}
        ${key === 'categories' ? `<select class="inp inp-sm hidden w-32 sm:block" data-f="icon">${ICONS.map(ic => `<option value="${ic}" ${x.icon === ic ? 'selected' : ''}>${ic.replace('fa-', '')}</option>`).join('')}</select>` : ''}
        <button class="icon-btn" data-up="1" title="เลื่อนขึ้น" ${i ? '' : 'disabled'}><i class="fa-solid fa-arrow-up"></i></button><button class="icon-btn hover:!text-rose-500" data-rm="1" title="ลบ"><i class="fa-solid fa-trash"></i></button></div>`).join('')}</div>`;
    if (key === 'results') $$('[data-f=tier]', box).forEach(s => s.addEventListener('change', () => this.paintList(key)));
  },
};

/* ---------- บัญชีของฉัน ---------- */
VIEWS.account = {
  render() {
    const u = D.me, mine = D.list.filter(a => sameId(a.created_by, u.id)).length, got = (D.byPerson.get('t:' + u.id) || []).length;
    $('#view').innerHTML = pageHead('fa-user-gear', 'บัญชีของฉัน') + `
      <div class="grid gap-5 lg:grid-cols-2">
        <div class="card p-5 fade-in"><div class="flex items-center gap-4"><span class="flex h-16 w-16 items-center justify-center rounded-2xl bg-primary text-2xl font-extrabold text-white">${esc(initial(u.full_name))}</span>
          <div><p class="text-lg font-extrabold text-slate-800">${esc(u.full_name)}</p><p class="text-sm text-slate-500">${esc(u.position || '')} · ${esc(u.username)}</p><p class="mt-1 text-xs">${u.isAdmin ? '<span class="badge tb1">ผู้ดูแลระบบ</span>' : u.isManager ? '<span class="badge tb1">ผู้ดูแลงานเกียรติบัตร</span>' : '<span class="badge bg-slate-100 text-slate-600">ครู</span>'}</p></div></div>
          <div class="mt-5 grid grid-cols-2 gap-3"><a href="#/mine" class="rounded-2xl bg-slate-50 p-4 text-center hover:bg-slate-100"><p class="text-2xl font-extrabold text-primary">${mine}</p><p class="text-xs font-bold text-slate-500">ผลงานที่ฉันบันทึก</p></a><a href="${personHref('t:' + u.id)}" class="rounded-2xl bg-slate-50 p-4 text-center hover:bg-slate-100"><p class="text-2xl font-extrabold text-amber-500">${got}</p><p class="text-xs font-bold text-slate-500">รางวัล/การเป็นครูผู้ฝึกสอน</p></a></div>
          <button class="btn btn-ghost btn-sm mt-4" data-act="reload"><i class="fa-solid fa-arrows-rotate"></i> ล้างข้อมูลในเครื่องแล้วโหลดใหม่ทั้งหมด</button></div>
        <form class="card p-5 fade-in" id="pw-form"><h3 class="mb-3 font-extrabold text-slate-800"><i class="fa-solid fa-key text-primary"></i> เปลี่ยนรหัสผ่าน</h3>
          ${u.source === 'portal' ? '<p class="mb-3 rounded-xl bg-sky-50 p-2.5 text-xs text-sky-800"><i class="fa-solid fa-circle-info"></i> รหัสผ่านใหม่ใช้ได้กับ<b>ทุกระบบ</b>ที่เชื่อมกับหน้าเว็บรวม</p>' : ''}
          <label class="lbl">รหัสผ่านเดิม</label><input type="password" name="old" class="inp mb-3" autocomplete="current-password" required>
          <label class="lbl">รหัสผ่านใหม่ (อย่างน้อย 8 ตัว)</label><input type="password" name="pw" class="inp mb-3" autocomplete="new-password" minlength="8" required>
          <label class="lbl">ยืนยันรหัสผ่านใหม่</label><input type="password" name="pw2" class="inp mb-4" autocomplete="new-password" required>
          <button class="btn btn-primary" ${u.viewas ? 'disabled' : ''}><i class="fa-solid fa-floppy-disk"></i> เปลี่ยนรหัสผ่าน</button></form></div>`;
    $('#pw-form').onsubmit = async e => {
      e.preventDefault();
      const fd = new FormData(e.target), old = String(fd.get('old')), pw = String(fd.get('pw'));
      if (pw.length < 8) return Swal.fire({ icon: 'warning', title: 'รหัสผ่านใหม่ต้องมีอย่างน้อย 8 ตัวอักษร' });
      if (pw !== fd.get('pw2')) return Swal.fire({ icon: 'warning', title: 'รหัสผ่านใหม่ไม่ตรงกัน' });
      const r = await run('กำลังเปลี่ยนรหัสผ่าน...', async () => API.post('/api/me/password', { old: await loginKey(u.username, old), pw: await newPw(pw) }));
      if (r) { if (r.token) API.setToken(r.token, API.remembered()); e.target.reset(); Swal.fire({ icon: 'success', title: 'เปลี่ยนรหัสผ่านแล้ว', text: r.pushed ? 'ใช้รหัสผ่านใหม่ได้ทุกระบบ' : '' }); }
    };
    $('#view').onclick = async e => {
      if (!e.target.closest('[data-act=reload]')) return;
      await run('กำลังโหลดข้อมูลใหม่...', async () => { await IDB.clear(); Object.assign(D, { cfgVer: -1, seq: 0, stuVer: '', awards: new Map() }); await pull(); toast('โหลดข้อมูลใหม่แล้ว'); });
    };
  },
};
