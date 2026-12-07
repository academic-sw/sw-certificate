/* ฟอร์มบันทึก / แก้ไขผลงาน (ปุ่มบันทึกเดียว) + อัปโหลดไฟล์หลายไฟล์ (ย่อรูปอัตโนมัติ) */
(function () {
  'use strict';
  const A = window.App, { $, $$, esc, nf, fmtD, KIND } = A;
  const norm = A.normName;
  const STU_PREFIX = ['เด็กชาย', 'เด็กหญิง', 'นาย', 'นางสาว'];

  A.page('add', (view, args, q) => form(view, null, q.get('from') ? A.byId.get(q.get('from')) : null));
  A.page('edit', (view, args) => form(view, A.byId.get(args[0])));

  function form(view, rec, tpl) {
    if (!A.canAdd()) { view.innerHTML = `<div class="card">${A.empty(A.me ? 'บัญชีของคุณดูข้อมูลได้อย่างเดียว' : 'ขณะนี้ปิดการบันทึกโดยไม่เข้าสู่ระบบ — <a href="#/login" class="ink b7">เข้าสู่ระบบ</a>', 'lock')}</div>`; return; }
    if (rec && !A.canEdit(rec)) { view.innerHTML = `<div class="card">${A.empty('แก้ไขรายการนี้ไม่ได้ (ไม่ใช่ผู้บันทึก หรือได้รับอนุมัติแล้ว)', 'lock')}</div>`; return; }
    const last = A.LS.get('cert2_last', {});
    const src = rec || tpl;
    const S = {
      id: rec ? rec.id : '', kind: src ? src.kind : last.kind || 's',
      title: src ? src.title : '', award_id: src ? src.award_id : '', award_text: src ? src.award_text : '',
      level_id: src ? src.level_id : '', cat_id: src ? src.cat_id : last.cat_id || '', group_id: src ? src.group_id : last.group_id || '',
      organizer: src ? src.organizer : '', date: rec ? rec.date : tpl ? tpl.date : A.today(), year: rec ? rec.year : '', term: rec ? rec.term : '', manualTerm: false,
      link: src ? src.link : '', note: rec ? rec.note : '',
      people: rec ? rec.people.map(p => ({ ...p })) : [], coaches: src ? src.coaches.map(p => ({ ...p })) : [],
      files: [], existing: rec ? rec.files.slice() : [], split: false,
    };
    if (rec) { const auto = A.termOf(rec.date); S.manualTerm = String(auto.year) !== String(rec.year) || String(auto.term) !== String(rec.term); }
    let dirty = false, pickTab = S.kind === 't' ? 't' : S.kind === 'o' ? 'x' : 's', pickGrp = '', pickQ = '';
    const stu = { pre: A.LS.get('cert2_spre', ''), first: '', last: '', cls: A.LS.get('cert2_scls', '') };
    const rb = Object.assign({ role: '', staff: '', pre: '', first: '', last: '', cls: '' }, A.LS.get('cert2_byx', {}));
    const BY_ROLES = [['exec', 'ผู้บริหาร', 'user-tie'], ['teacher', 'ครู / บุคลากร', 'chalkboard-user'], ['student', 'นักเรียน', 'user-graduate']];
    const byStaff = () => A.staff.filter(x => rb.role === 'exec' ? x.cat === 'ผู้บริหาร' : x.cat !== 'ผู้บริหาร');
    const touch = () => { dirty = true; };
    A.guard = () => !dirty;

    const titles = [...new Set(A.recs.map(r => r.title))].slice(0, 400);
    const orgs = [...new Set(A.recs.map(r => r.organizer).filter(Boolean))].slice(0, 300);
    const sel = (kind, cur, ph) => `<option value="">${ph}</option>` + A.L(kind).concat(cur && !A.L(kind).some(l => l.id === cur) ? [A.lk(cur)] : []).map(l => `<option value="${l.id}" ${l.id === cur ? 'selected' : ''}>${esc(l.name)}</option>`).join('');

    view.innerHTML = `
      ${A.pageH(rec ? 'pen-to-square' : 'circle-plus', rec ? 'แก้ไขผลงาน' : 'บันทึกผลงาน / รางวัล', rec ? `<a href="#/r/${rec.id}" class="btn btn-ghost btn-sm"><i class="fa-solid fa-xmark"></i> ยกเลิก</a>` : '', rec ? esc(rec.title) : 'บันทึกครั้งเดียวได้หลายคน และแนบเกียรติบัตรได้ทีละหลายไฟล์')}
      ${tpl ? `<div class="info mb3"><i class="fa-regular fa-copy"></i> ใช้ข้อมูลจาก "${esc(tpl.title)}" เป็นแบบ — เพิ่มรายชื่อและไฟล์ของรายการใหม่ได้เลย</div>` : ''}
      ${A.me ? '' : `<div class="card sec mb4"><p class="sec-t"><span class="n"><i class="fa-solid fa-pen-nib"></i></span>ผู้บันทึกข้อมูล</p>
        <label class="lbl">ผู้บันทึกเป็น <span class="req">*</span></label>
        <div class="seg mb3" data-byroles></div>
        <div data-bybox></div>
        <p class="sm muted mt2">ไม่ต้องเข้าสู่ระบบ · บันทึกแล้วแก้ไข/ลบเองไม่ได้ หากผิดให้แจ้งผู้ดูแลระบบ</p>
        <input type="text" data-hp tabindex="-1" autocomplete="off" aria-hidden="true" style="position:absolute;left:-9999px;width:1px;height:1px;opacity:0"></div>`}
      <div class="card sec">
        <p class="sec-t"><span class="n">1</span>เป็นผลงานของ</p>
        <div class="flex g3 wrap" data-kinds>${Object.keys(KIND).map(k => `<button type="button" class="kind-card ${S.kind === k ? 'on' : ''}" data-kind="${k}"><span class="lkico" style="background:${KIND[k].color}"><i class="fa-solid fa-${KIND[k].icon}"></i></span><span class="b7">${KIND[k].name}</span></button>`).join('')}</div>
      </div>
      <div class="card sec mt4">
        <p class="sec-t"><span class="n">2</span>รายละเอียดผลงาน</p>
        <div class="grid md-gc2">
          <div class="md-span2"><label class="lbl">ชื่อผลงาน / รายการแข่งขัน / เรื่องที่ได้รับ <span class="req">*</span></label><input class="inp" data-k="title" list="dl-titles" value="${esc(S.title)}" placeholder="เช่น การแข่งขันคัดลายมือภาษาไทย ม.ต้น งานศิลปหัตถกรรมนักเรียน ครั้งที่ 73" maxlength="300"><datalist id="dl-titles">${titles.map(t => `<option value="${esc(t)}">`).join('')}</datalist><div data-dup></div></div>
          <div><label class="lbl">รางวัลที่ได้รับ</label><select class="inp" data-k="award_id">${sel('award', S.award_id, '— เลือกรางวัล —')}</select></div>
          <div><label class="lbl">รายละเอียดรางวัล (ถ้ามี)</label><input class="inp" data-k="award_text" value="${esc(S.award_text)}" placeholder="เช่น เหรียญทอง 92 คะแนน / ตัวแทนไประดับภาค" maxlength="200"></div>
          <div class="md-span2"><label class="lbl">ระดับ <span class="req">*</span></label><div class="lvl-pick" data-levels>${A.L('level').map(l => `<button type="button" data-lv="${l.id}" class="${S.level_id === l.id ? 'on' : ''}" style="--c:${l.color}"><span class="lkico" style="background:${l.color}"><i class="fa-solid fa-${l.icon}"></i></span>${esc(l.name)}</button>`).join('')}</div></div>
          <div><label class="lbl">ประเภทผลงาน <span class="req">*</span></label><select class="inp" data-k="cat_id">${sel('cat', S.cat_id, '— เลือกประเภท —')}</select></div>
          <div><label class="lbl">กลุ่มสาระ / งานที่รับผิดชอบ <span class="req">*</span></label><select class="inp" data-k="group_id">${sel('group', S.group_id, '— เลือกกลุ่มสาระ / งาน —')}</select></div>
          <div><label class="lbl">หน่วยงานที่มอบ / ผู้จัด</label><input class="inp" data-k="organizer" list="dl-orgs" value="${esc(S.organizer)}" placeholder="เช่น สพม.สระบุรี" maxlength="200"><datalist id="dl-orgs">${orgs.map(t => `<option value="${esc(t)}">`).join('')}</datalist></div>
          <div><label class="lbl">วันที่ได้รับรางวัล <span class="req">*</span></label><input type="date" class="inp" data-k="date" value="${esc(S.date)}" max="${A.today()}"><p class="xs b6 mt1 ink" data-term></p></div>
          <div class="md-span2 hide" data-termbox><div class="grid gc2"><select class="inp" data-k="year">${yearOpts(S.year)}</select><select class="inp" data-k="term">${['1', '2', '3'].map(t => `<option value="${t}" ${String(S.term) === t ? 'selected' : ''}>${A.termName(t)}</option>`).join('')}</select></div></div>
          <div><label class="lbl">ลิงก์ข่าว / ผลงาน (ถ้ามี)</label><input class="inp" data-k="link" type="url" value="${esc(S.link)}" placeholder="https://..."></div>
          <div><label class="lbl">หมายเหตุ</label><input class="inp" data-k="note" value="${esc(S.note)}" maxlength="2000"></div>
        </div>
      </div>
      <div class="card sec mt4">
        <p class="sec-t"><span class="n">3</span>ผู้ได้รับรางวัล <span class="badge b-ok" data-pcount>0</span></p>
        <div data-chosen class="flex g2 wrap mb3"></div>
        <div class="seg mb3" data-ptabs></div>
        <div data-picker></div>
        <div data-coachbox class="mt4"></div>
      </div>
      <div class="card sec mt4">
        <p class="sec-t"><span class="n">4</span>เกียรติบัตร / ไฟล์ผลงาน <span class="badge" data-fcount>0</span></p>
        <div data-existing></div>
        <label class="drop" data-drop><input type="file" multiple accept="image/*,application/pdf" hidden data-file>
          <i class="fa-solid fa-cloud-arrow-up big"></i><p class="b7 mt2">ลากไฟล์มาวาง หรือ แตะเพื่อเลือกไฟล์ (เลือกได้หลายไฟล์)</p>
          <p class="xs muted mt1">รูปภาพ JPG / PNG / WEBP หรือ PDF · ไม่เกิน ${esc(A.settings.max_file_mb || 15)} MB ต่อไฟล์ · ระบบย่อรูปให้อัตโนมัติ ประหยัดพื้นที่</p></label>
        <div class="flex g2 wrap mt3 hide" data-ftools><button type="button" class="btn btn-soft btn-sm" data-match><i class="fa-solid fa-wand-magic-sparkles"></i> จับคู่ไฟล์กับรายชื่อตามลำดับ</button><button type="button" class="btn btn-ghost btn-sm" data-fclear><i class="fa-solid fa-trash"></i> ลบไฟล์ที่เลือกทั้งหมด</button></div>
        <div class="thumbs mt3" data-files></div>
      </div>
      <div class="card sec mt4 hide" data-splitbox><label class="flex is g3"><span class="sw mt1"><input type="checkbox" data-split><span></span></span><span><p class="b7">บันทึกแยกเป็นรายคน (1 คน = 1 รายการ)</p><p class="sm muted">เหมาะกับเกียรติบัตรที่แต่ละคนได้รับแยกกัน — ไฟล์ที่ระบุชื่อจะไปอยู่กับรายการของคนนั้น ไฟล์ "ทุกคน" จะแนบให้ทุกรายการ</p></span></label></div>
      <div class="savebar"><button class="btn btn-primary btn-lg" data-save><i class="fa-solid fa-floppy-disk"></i> ${rec ? 'บันทึกการแก้ไข' : 'บันทึกผลงาน'}</button></div>`;

    const v = s => $(s, view);
    // ---------- ส่วนที่ 2 ----------
    const termText = () => {
      const t = A.termOf(S.date);
      if (!S.manualTerm) { S.year = String(t.year); S.term = String(t.term); }
      v('[data-term]').innerHTML = `<i class="fa-regular fa-calendar-check"></i> ปีการศึกษา ${esc(S.year)} ${A.termName(S.term)} <button type="button" class="ink b8" style="text-decoration:underline" data-termedit>${S.manualTerm ? 'ใช้ตามวันที่' : 'เปลี่ยน'}</button>`;
      v('[data-termbox]').classList.toggle('hide', !S.manualTerm);
      if (S.manualTerm) { v('[data-k=year]').innerHTML = yearOpts(S.year); v('[data-k=term]').value = S.term; }
    };
    const dupCheck = () => {
      const t = S.title.trim().toLowerCase(); let html = '';
      if (t.length > 4) {
        const names = new Set(S.people.map(A.pkey));
        const d = A.recs.filter(r => r.id !== S.id && r.title.trim().toLowerCase() === t && (r.date === S.date || r.people.some(p => names.has(A.pkey(p)))));
        if (d.length) html = `<div class="warn mt2"><i class="fa-solid fa-triangle-exclamation"></i> อาจซ้ำกับรายการที่มีอยู่แล้ว: ${d.slice(0, 3).map(r => `<a href="#/r/${r.id}" target="_blank" class="b8" style="text-decoration:underline">${esc(r.title)} (${fmtD(r.date)}, ${esc(r.people.slice(0, 2).map(p => p.n).join(', '))})</a>`).join(' · ')}</div>`;
      }
      v('[data-dup]').innerHTML = html;
    };
    view.addEventListener('input', e => {
      const k = e.target.dataset.k; if (!k) return;
      S[k] = e.target.value; touch();
      if (k === 'date') termText();
      if (k === 'title' || k === 'date') dupCheck();
    });
    view.addEventListener('change', e => { const k = e.target.dataset.k; if (k) { S[k] = e.target.value; touch(); if (k === 'year' || k === 'term') termText(); } });

    // ---------- ส่วนที่ 3 ผู้ได้รับ ----------
    const has = p => S.people.some(x => A.pkey(x) === A.pkey(p));
    const add = p => { if (!has(p)) { S.people.push(p); touch(); } };
    const drawChosen = () => {
      v('[data-pcount]').textContent = S.people.length;
      v('[data-chosen]').innerHTML = S.people.length ? S.people.map((p, i) => `<span class="pchip"><span class="no">${i + 1}</span>${esc(p.n)}${p.t === 's' ? ` <select data-pc="${i}" title="ชั้น / ห้อง" style="border:0;background:transparent;color:inherit;font:inherit;font-size:.75rem;font-weight:600;opacity:.85;cursor:pointer;max-width:5.5rem"><option value="">ชั้น?</option>${A.classes.map(c => `<option ${c === p.c ? 'selected' : ''}>${esc(c)}</option>`).join('')}${p.c && !A.classes.includes(p.c) ? `<option selected>${esc(p.c)}</option>` : ''}</select>` : p.c ? ` <span class="xs" style="opacity:.75">${esc(p.c)}</span>` : ''}<button type="button" data-unpick="${i}" aria-label="เอาออก"><i class="fa-solid fa-xmark"></i></button></span>`).join('') + (S.people.length > 1 ? `<button type="button" class="chip" data-unall style="color:var(--danger)"><i class="fa-solid fa-xmark"></i> ล้างทั้งหมด</button>` : '')
        : '<p class="sm muted"><i class="fa-solid fa-circle-info"></i> ยังไม่ได้เลือกผู้ได้รับรางวัล — ค้นหาแล้วแตะชื่อด้านล่างเพื่อเพิ่ม</p>';
      v('[data-splitbox]').classList.toggle('hide', !!S.id || S.people.length < 2);
      drawFiles(); dupCheck();
    };
    const drawBy = () => {
      const roles = v('[data-byroles]'); if (!roles) return;
      roles.innerHTML = BY_ROLES.map(r => `<button type="button" data-byrole="${r[0]}" class="${rb.role === r[0] ? 'on' : ''}"><i class="fa-solid fa-${r[2]}"></i>${r[1]}</button>`).join('');
      const box = v('[data-bybox]');
      if (!rb.role) { box.innerHTML = '<p class="sm muted"><i class="fa-solid fa-circle-info"></i> เลือกก่อนว่าผู้บันทึกเป็นผู้บริหาร ครู หรือนักเรียน</p>'; return; }
      if (rb.role === 'student') {
        box.innerHTML = `<div class="grid md-gc4" style="gap:.6rem">
          <div><label class="lbl">คำนำหน้า <span class="req">*</span></label><select class="inp" data-bypre><option value="">— เลือก —</option>${STU_PREFIX.map(x => `<option ${x === rb.pre ? 'selected' : ''}>${x}</option>`).join('')}</select></div>
          <div><label class="lbl">ชื่อ <span class="req">*</span></label><input class="inp" data-byfirst value="${esc(rb.first)}" placeholder="ชื่อ (ไม่ต้องใส่คำนำหน้า)" maxlength="40" autocomplete="off"></div>
          <div><label class="lbl">นามสกุล <span class="req">*</span></label><input class="inp" data-bylast value="${esc(rb.last)}" placeholder="นามสกุล" maxlength="40" autocomplete="off"></div>
          <div><label class="lbl">ชั้น / ห้อง <span class="req">*</span></label>${A.classPicker(rb.cls, 'data-bycls')}</div></div>`;
        return;
      }
      const list = byStaff();
      box.innerHTML = `<div class="grid md-gc2"><div><label class="lbl">ชื่อ - สกุล ${rb.role === 'exec' ? 'ผู้บริหาร' : 'ครู / บุคลากร'} <span class="req">*</span></label>
        <input class="inp" data-bystaff list="dl-bystaff" value="${esc(rb.staff)}" placeholder="พิมพ์ค้นหาชื่อ หรือเลือกจากรายการ" maxlength="80" autocomplete="off">
        <datalist id="dl-bystaff">${list.map(x => `<option value="${esc(x.n)}">${esc(x.cat === 'กลุ่มสาระ' ? 'กลุ่มสาระ' + x.g : x.g)}</option>`).join('')}</datalist></div></div>`;
    };
    const byName = () => {
      if (rb.role === 'student') {
        const first = rb.first.replace(/^(เด็กชาย|เด็กหญิง|ด\.ช\.|ด\.ญ\.|นางสาว|น\.ส\.|นาย)\s*/, '').replace(/\s+/g, ' ').trim(), last = rb.last.replace(/\s+/g, ' ').trim(), cls = A.normClass(rb.cls);
        const miss = [!rb.pre && 'คำนำหน้าผู้บันทึก', !first && 'ชื่อผู้บันทึก', !last && 'นามสกุลผู้บันทึก', !cls && 'ชั้น / ห้อง ของผู้บันทึก'].filter(Boolean);
        return miss.length ? { miss } : { name: `${rb.pre}${first} ${last} (นักเรียน ${cls})`.slice(0, 80) };
      }
      if (rb.role) {
        const x = byStaff().find(s => A.normName(s.n) === A.normName(rb.staff));
        return x ? { name: x.n } : { miss: [`ชื่อ${rb.role === 'exec' ? 'ผู้บริหาร' : 'ครู'}ผู้บันทึก (เลือกจากรายการ)`] };
      }
      return { miss: ['ผู้บันทึกเป็นผู้บริหาร / ครู / นักเรียน'] };
    };
    const drawTabs = () => {
      const tabs = [['s', 'นักเรียน', 'user-graduate'], ['t', 'ครู / บุคลากร', 'chalkboard-user'], ['x', 'พิมพ์ชื่อเอง / วางรายชื่อ', 'keyboard']];
      v('[data-ptabs]').innerHTML = tabs.map(t => `<button type="button" data-ptab="${t[0]}" class="${pickTab === t[0] ? 'on' : ''}"><i class="fa-solid fa-${t[2]}"></i>${t[1]}</button>`).join('');
    };
    const drawPicker = (keepFocus) => {
      const box = v('[data-picker]');
      if (pickTab === 'x') {
        box.innerHTML = `${S.kind === 'o' ? `<button type="button" class="btn btn-soft btn-sm mb3" data-addschool><i class="fa-solid fa-building-columns"></i> เพิ่ม "${esc(A.settings.school || 'โรงเรียน')}"</button>` : ''}
          <label class="lbl">พิมพ์หรือวางรายชื่อ (บรรทัดละ 1 ชื่อ) — ระบบจะจับคู่กับรายชื่อนักเรียน/ครูในระบบให้อัตโนมัติ</label>
          <textarea class="inp" data-manual placeholder="เด็กหญิงตัวอย่าง ใจดี&#10;นายตัวอย่าง รักเรียน&#10;ทีมหุ่นยนต์ SH-Robot"></textarea>
          <button type="button" class="btn btn-primary btn-sm mt2" data-addmanual><i class="fa-solid fa-plus"></i> เพิ่มรายชื่อ</button>`;
        return;
      }
      if (pickTab === 's') {
        box.innerHTML = `<div class="grid md-gc4" style="gap:.6rem">
            <div><label class="lbl">คำนำหน้า <span class="req">*</span></label><select class="inp" data-spre><option value="">— เลือก —</option>${STU_PREFIX.map(x => `<option ${x === stu.pre ? 'selected' : ''}>${x}</option>`).join('')}</select></div>
            <div><label class="lbl">ชื่อ <span class="req">*</span></label><input class="inp" data-sfirst value="${esc(stu.first)}" placeholder="ชื่อ (ไม่ต้องใส่คำนำหน้า)" maxlength="60" autocomplete="off"></div>
            <div><label class="lbl">นามสกุล <span class="req">*</span></label><input class="inp" data-slast value="${esc(stu.last)}" placeholder="นามสกุล" maxlength="60" autocomplete="off"></div>
            <div><label class="lbl">ชั้น / ห้อง</label>${A.classPicker(stu.cls, 'data-scls')}</div>
          </div>
          <div class="flex ic g2 wrap mt3"><button type="button" class="btn btn-primary btn-sm" data-addstu><i class="fa-solid fa-user-plus"></i> เพิ่มนักเรียน</button><span class="xs muted">กด Enter เพื่อเพิ่มได้ทันที · คำนำหน้าและชั้นจะจำไว้ให้คนถัดไป</span></div>`;
        if (keepFocus) { const i = v('[data-sfirst]'); if (i) i.focus(); }
        return;
      } else {
        const toks = pickQ.toLowerCase().split(/\s+/).filter(Boolean);
        const inGrp = x => !pickGrp || (pickGrp.startsWith('c:') ? x.cat === pickGrp.slice(2) : x.g === pickGrp.slice(2));
        const list = A.staff.filter(x => inGrp(x) && (!toks.length || toks.every(t => (x.n + ' ' + x.g + ' ' + x.pos).toLowerCase().includes(t))));
        const grpOpts = A.STAFF_CATS.map(c => {
          const gs = [...new Set(A.staff.filter(x => x.cat === c).map(x => x.g))];
          const all = `<option value="c:${esc(c)}" ${pickGrp === 'c:' + c ? 'selected' : ''}>${esc(c)}${gs.length > 1 ? ' (ทั้งหมด)' : ''}</option>`;
          return all + (gs.length > 1 ? `<optgroup label="${esc(c)}">${gs.map(g => `<option value="g:${esc(g)}" ${pickGrp === 'g:' + g ? 'selected' : ''}>${esc(g)}</option>`).join('')}</optgroup>` : '');
        }).join('');
        let lastG = '';
        const rows = list.map(x => {
          const p = A.staffPerson(x);
          const head = x.g !== lastG ? `<p class="nav-lbl" style="padding-left:.8rem;position:sticky;top:0;background:var(--card);z-index:1">${x.cat === 'กลุ่มสาระ' ? 'กลุ่มสาระ' : ''}${esc(x.g)}</p>` : '';
          lastG = x.g;
          const note = x.cat === 'ผู้บริหาร' || /อัตราจ้าง|พนักงาน/.test(x.pos) ? x.pos : '';
          return head + `<div class="pick-it ${has(p) ? 'sel' : ''}" data-pick='${esc(JSON.stringify(p))}'><i class="fa-${has(p) ? 'solid fa-square-check ink' : 'regular fa-square muted'}"></i><span class="f1">${esc(x.n)}</span><span class="xs muted">${esc(note)}</span></div>`;
        }).join('');
        box.innerHTML = `<div class="grid md-gc3" style="gap:.6rem"><select class="inp" data-pgrp><option value="">— ทุกหมวด (ผู้บริหาร / กลุ่มสาระ / อื่น ๆ) —</option>${grpOpts}</select>
          <input class="inp md-span2" data-pq value="${esc(pickQ)}" placeholder="ค้นหาชื่อผู้บริหาร / ครู / บุคลากร..." autocomplete="off"></div>
          <div class="flex g2 wrap mt2">${A.me ? `<button type="button" class="btn btn-ghost btn-sm" data-addme><i class="fa-solid fa-user-plus"></i> เพิ่มตัวฉัน (${esc(A.me.name)})</button>` : ''}${pickGrp && list.length ? `<button type="button" class="btn btn-ghost btn-sm" data-allgrp><i class="fa-solid fa-users"></i> เลือกทั้งหมดในหมวดนี้ (${nf(list.length)} คน)</button>` : ''}</div>
          <div class="pick-list mt2" style="max-height:22rem">${rows || '<p class="sm muted p4 center">ไม่พบรายชื่อ</p>'}</div>`;
      }
      if (keepFocus) { const i = v('[data-pq]'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }
    };
    const drawCoaches = () => {
      const box = v('[data-coachbox]');
      if (S.kind === 't') { box.innerHTML = ''; return; }
      box.innerHTML = `<label class="lbl"><i class="fa-solid fa-person-chalkboard"></i> ครูผู้ฝึกสอน / ครูผู้ควบคุม (ถ้ามี)</label>
        <div class="flex g2 wrap">${S.coaches.map((p, i) => `<span class="pchip" style="background:rgba(139,92,246,.14);color:#7c3aed">${esc(p.n)}<button type="button" data-uncoach="${i}"><i class="fa-solid fa-xmark"></i></button></span>`).join('')}
        <select class="inp" data-coach style="max-width:20rem;min-height:2.2rem;padding:.3rem 2rem .3rem .8rem;font-size:.88rem"><option value="">+ เพิ่มครูผู้ฝึกสอน</option>${[...new Set(A.staff.map(x => x.g))].map(g => `<optgroup label="${esc(g)}">${A.staff.filter(x => x.g === g && !S.coaches.some(c => A.pkey(c) === A.pkey(A.staffPerson(x)))).map(x => `<option value="${esc(x.id)}">${esc(x.n)}</option>`).join('')}</optgroup>`).join('')}</select></div>`;
    };
    const matchName = name => {
      const n = norm(name);
      const s = A.students.filter(x => norm(x.name) === n);
      if (s.length === 1) return { t: 's', id: s[0].id, n: s[0].name, c: s[0].cls };
      const st = A.staff.filter(x => norm(x.n) === n);
      if (st.length === 1) return A.staffPerson(st[0]);
      const u = A.users.filter(x => x.active && norm(x.name) === n);
      if (u.length === 1) return { t: 't', id: u[0].id, n: u[0].name };
      const m = /^(เด็กชาย|เด็กหญิง|ด\.ช\.|ด\.ญ\.)\s*(.+)$/.exec(name.trim());
      if (m) { const full = (m[1] === 'ด.ช.' ? 'เด็กชาย' : m[1] === 'ด.ญ.' ? 'เด็กหญิง' : m[1]) + m[2].replace(/\s+/g, ' '); return { t: 's', id: 'n:' + full, n: full }; }
      return { t: 'x', id: '', n: name.trim() };
    };

    // ---------- ส่วนที่ 4 ไฟล์ ----------
    const maxMb = +A.settings.max_file_mb || 15;
    const whoSel = (cur, idx, existing) => `<select class="inp" data-fwho="${idx}" ${existing ? 'disabled' : ''} style="min-height:1.9rem;padding:.15rem 1.6rem .15rem .5rem;font-size:.72rem;border-radius:.6rem;margin-top:.3rem;background-position:right .4rem center"><option value="-1">ทุกคน</option>${S.people.map((p, i) => `<option value="${i}" ${cur === i ? 'selected' : ''}>${i + 1}. ${esc(p.n)}</option>`).join('')}</select>`;
    function drawFiles() {
      v('[data-fcount]').textContent = S.files.length + S.existing.length;
      v('[data-existing]').innerHTML = S.existing.length ? `<p class="lbl">ไฟล์ที่แนบไว้แล้ว</p><div class="thumbs mb3">${S.existing.map((f, i) => `<div><div class="thumb" data-exlb="${i}">${f.m === 'application/pdf' && A.CFG.FILE_BASE ? '<div class="pdf"><i class="fa-solid fa-file-pdf"></i></div>' : A.imgTag(f, 300)}<button type="button" class="x" data-exdel="${i}" title="ลบไฟล์นี้"><i class="fa-solid fa-trash"></i></button>${f.p >= 0 && S.people[f.p] ? `<span class="who">${esc(S.people[f.p].n)}</span>` : ''}</div></div>`).join('')}</div>` : '';
      v('[data-files]').innerHTML = S.files.map((f, i) => `<div><div class="thumb">${f.type === 'application/pdf' ? `<div class="pdf"><i class="fa-solid fa-file-pdf"></i><span class="xs b7" style="color:var(--fg);padding:0 .3rem;text-align:center;word-break:break-all">${esc(f.name.slice(0, 40))}</span></div>` : `<img src="${f.url}" alt="">`}<button type="button" class="x" data-fdel="${i}" title="เอาออก"><i class="fa-solid fa-xmark"></i></button></div>${S.people.length > 1 ? whoSel(f.p, i) : ''}<p class="xs muted trunc mt1">${(f.size / 1048576).toFixed(1)} MB</p></div>`).join('');
      v('[data-ftools]').classList.toggle('hide', !S.files.length);
      v('[data-match]').classList.toggle('hide', S.people.length < 2 || S.files.length < 2);
    }
    const addFiles = list => {
      let bad = 0;
      [...list].forEach(file => {
        const okType = /^image\//.test(file.type) || file.type === 'application/pdf' || /\.(heic|heif)$/i.test(file.name);
        if (!okType) { bad++; return; }
        if (file.size > maxMb * 1048576 * (file.type === 'application/pdf' ? 1 : 4)) { A.toast(`"${file.name}" ใหญ่เกินไป`, 'err'); return; }
        if (S.files.length >= 100) return;
        S.files.push({ file, name: file.name, type: file.type, size: file.size, url: /^image\//.test(file.type) ? URL.createObjectURL(file) : '', p: -1 });
      });
      if (bad) A.toast(`ข้าม ${bad} ไฟล์ (รองรับเฉพาะรูปภาพและ PDF)`, 'err');
      touch(); drawFiles();
    };
    const drop = v('[data-drop]');
    ['dragenter', 'dragover'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); }));
    ['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('over'); }));
    drop.addEventListener('drop', e => addFiles(e.dataTransfer.files));
    v('[data-file]').addEventListener('change', e => { addFiles(e.target.files); e.target.value = ''; });
    // วางรูปจากคลิปบอร์ด (Ctrl+V)
    const onPaste = e => { if (!view.isConnected) { document.removeEventListener('paste', onPaste); return; } const fs = [...(e.clipboardData || {}).files || []]; if (fs.length) { e.preventDefault(); addFiles(fs); } };
    document.addEventListener('paste', onPaste);

    // ---------- เหตุการณ์คลิก ----------
    view.addEventListener('click', async e => {
      const t = e.target;
      const kd = t.closest('[data-kind]');
      if (kd) { S.kind = kd.dataset.kind; touch(); $$('[data-kind]', view).forEach(b => b.classList.toggle('on', b === kd)); pickTab = S.kind === 't' ? 't' : S.kind === 'o' ? 'x' : 's'; drawTabs(); drawPicker(); drawCoaches(); return; }
      const lv = t.closest('[data-lv]');
      if (lv) { S.level_id = lv.dataset.lv; touch(); $$('[data-lv]', view).forEach(b => b.classList.toggle('on', b === lv)); return; }
      if (t.closest('[data-termedit]')) { S.manualTerm = !S.manualTerm; termText(); return; }
      const pt = t.closest('[data-ptab]'); if (pt) { pickTab = pt.dataset.ptab; pickQ = ''; drawTabs(); drawPicker(); return; }
      const pk = t.closest('[data-pick]');
      if (pk) { const p = JSON.parse(pk.dataset.pick); if (has(p)) { S.people = S.people.filter(x => A.pkey(x) !== A.pkey(p)); fixFileIdx(); } else add(p); drawChosen(); drawPicker(); return; }
      const up = t.closest('[data-unpick]'); if (up) { removePerson(+up.dataset.unpick); return; }
      if (t.closest('[data-unall]')) { if (await A.confirm('ล้างรายชื่อผู้ได้รับทั้งหมด?')) { S.people = []; S.files.forEach(f => { f.p = -1; }); drawChosen(); drawPicker(); } return; }
      const br = t.closest('[data-byrole]'); if (br) { rb.role = br.dataset.byrole; rb.staff = ''; drawBy(); const f = v('[data-bystaff],[data-bypre]'); if (f) f.focus(); return; }
      if (t.closest('[data-addstu]')) { addStudent(); return; }
      if (t.closest('[data-allgrp]')) { $$('[data-pick]', v('[data-picker]')).forEach(el => add(JSON.parse(el.dataset.pick))); drawChosen(); drawPicker(); return; }
      if (t.closest('[data-addme]')) { add({ t: 't', id: A.me.id, n: A.me.name }); drawChosen(); drawPicker(); return; }
      if (t.closest('[data-addschool]')) { add({ t: 'x', id: '', n: A.settings.school || 'โรงเรียน' }); drawChosen(); return; }
      if (t.closest('[data-addmanual]')) {
        const lines = v('[data-manual]').value.split(/\r?\n/).map(s => s.replace(/^\s*\d+[.)]\s*/, '').trim()).filter(Boolean);
        let m = 0; lines.forEach(l => { const p = matchName(l); if (p.t !== 'x') m++; add(p); });
        v('[data-manual]').value = ''; drawChosen();
        A.toast(`เพิ่ม ${lines.length} ชื่อ${m ? ` (จับคู่กับข้อมูลในระบบได้ ${m} คน)` : ''}`); return;
      }
      const uc = t.closest('[data-uncoach]'); if (uc) { S.coaches.splice(+uc.dataset.uncoach, 1); touch(); drawCoaches(); return; }
      const fd = t.closest('[data-fdel]'); if (fd) { const f = S.files.splice(+fd.dataset.fdel, 1)[0]; if (f && f.url) URL.revokeObjectURL(f.url); drawFiles(); return; }
      if (t.closest('[data-fclear]')) { S.files.forEach(f => f.url && URL.revokeObjectURL(f.url)); S.files = []; drawFiles(); return; }
      if (t.closest('[data-match]')) { S.files.forEach((f, i) => { f.p = i < S.people.length ? i : -1; }); touch(); drawFiles(); A.toast('จับคู่ไฟล์ที่ 1 กับคนที่ 1, ไฟล์ที่ 2 กับคนที่ 2 ...', 'info'); return; }
      const exl = t.closest('[data-exlb]'); if (exl && !t.closest('[data-exdel]')) { A.lightbox(S.existing, +exl.dataset.exlb); return; }
      const exd = t.closest('[data-exdel]');
      if (exd) {
        const f = S.existing[+exd.dataset.exdel];
        if (!(await A.confirm(`ลบไฟล์ "${esc(f.n)}" ออกจากผลงานนี้? (ย้ายไปถังขยะของ Drive)`, { danger: true, ok: 'ลบไฟล์' }))) return;
        const res = await A.run('กำลังลบไฟล์...', () => A.api('delfile', { rid: S.id, fid: f.id }));
        A.applyWrite(res); S.existing = S.existing.filter(x => x.id !== f.id); drawFiles(); A.toast('ลบไฟล์แล้ว'); return;
      }
      if (t.closest('[data-save]')) save();
    });
    view.addEventListener('input', e => {
      if (e.target.matches('[data-pq]')) { pickQ = e.target.value; debPick(); }
      if (e.target.matches('[data-bystaff]')) rb.staff = e.target.value;
      if (e.target.matches('[data-byfirst]')) rb.first = e.target.value;
      if (e.target.matches('[data-bylast]')) rb.last = e.target.value;
      if (e.target.matches('[data-bycls]')) rb.cls = e.target.value;
      if (e.target.matches('[data-sfirst]')) stu.first = e.target.value;
      if (e.target.matches('[data-slast]')) stu.last = e.target.value;
      if (e.target.matches('[data-scls]')) stu.cls = e.target.value;
    });
    view.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.closest('[data-sfirst],[data-slast],[data-scls],[data-spre]')) { e.preventDefault(); addStudent(); } });
    function addStudent() {
      stu.pre = v('[data-spre]').value; stu.first = v('[data-sfirst]').value; stu.last = v('[data-slast]').value; stu.cls = v('[data-scls]').value;
      let first = stu.first.replace(/^(เด็กชาย|เด็กหญิง|ด\.ช\.|ด\.ญ\.|นางสาว|น\.ส\.|นาย)\s*/, '').replace(/\s+/g, ' ').trim();
      let last = stu.last.replace(/\s+/g, ' ').trim();
      if (!last && first.includes(' ')) { last = first.slice(first.indexOf(' ') + 1); first = first.slice(0, first.indexOf(' ')); }
      const miss = [!stu.pre && 'คำนำหน้า', !first && 'ชื่อ', !last && 'นามสกุล'].filter(Boolean);
      if (miss.length) { A.toast('กรุณากรอก: ' + miss.join(', '), 'err'); const f = v(!stu.pre ? '[data-spre]' : !first ? '[data-sfirst]' : '[data-slast]'); if (f) f.focus(); return; }
      const c = A.normClass(stu.cls);
      if (stu.cls.trim() && !c) { A.toast('ชั้น / ห้อง ไม่ถูกต้อง — เลือกจากรายการ เช่น ม.1/1', 'err'); const f = v('[data-scls]'); if (f) f.focus(); return; }
      const n = stu.pre + first + ' ' + last;
      const p = { t: 's', id: 'n:' + n, n, c };
      if (has(p)) { A.toast('มีชื่อนี้ในรายการแล้ว', 'err'); return; }
      add(p); A.LS.set('cert2_spre', stu.pre); A.LS.set('cert2_scls', c); stu.cls = c;
      stu.first = ''; stu.last = '';
      drawChosen(); drawPicker(true);
    }
    const debPick = A.debounce(() => drawPicker(true), 150);
    view.addEventListener('change', e => {
      if (e.target.matches('[data-pgrp]')) { pickGrp = e.target.value; drawPicker(); }
      if (e.target.matches('[data-bypre]')) rb.pre = e.target.value;
      if (e.target.matches('[data-pc]')) { const p = S.people[+e.target.dataset.pc]; if (p) { p.c = e.target.value; touch(); } }
      if (e.target.matches('[data-spre]')) { stu.pre = e.target.value; const i = v('[data-sfirst]'); if (i) i.focus(); }
      if (e.target.matches('[data-coach]') && e.target.value) { const x = A.staffById.get(e.target.value); if (x) { S.coaches.push(A.staffPerson(x)); touch(); drawCoaches(); } }
      if (e.target.matches('[data-fwho]')) { S.files[+e.target.dataset.fwho].p = +e.target.value; touch(); }
      if (e.target.matches('[data-split]')) S.split = e.target.checked;
    });
    function fixFileIdx() { // คนถูกเอาออก → ไฟล์ที่ผูกกับคนนั้นกลับเป็น "ทุกคน"
      S.files.forEach(f => { if (f.p >= S.people.length) f.p = -1; });
    }
    function removePerson(i) {
      S.people.splice(i, 1); touch();
      S.files.forEach(f => { if (f.p === i) f.p = -1; else if (f.p > i) f.p--; });
      drawChosen(); drawPicker();
    }

    // ---------- บันทึก ----------
    async function save() {
      const miss = [];
      if (!S.title.trim()) miss.push('ชื่อผลงาน');
      if (!S.level_id) miss.push('ระดับ');
      if (!S.cat_id) miss.push('ประเภทผลงาน');
      if (!S.group_id) miss.push('กลุ่มสาระ / งาน');
      if (!S.date) miss.push('วันที่ได้รับ');
      if (!S.people.length) miss.push('ผู้ได้รับรางวัล');
      const bn = A.me ? { name: '' } : byName();
      const by = bn.name || '';
      if (!A.me && bn.miss) miss.unshift(...bn.miss);
      if (miss.length) { A.toast('กรุณากรอก: ' + miss.join(', '), 'err'); return; }
      if (S.link && !/^https?:\/\//i.test(S.link)) { A.toast('ลิงก์ต้องขึ้นต้นด้วย http:// หรือ https://', 'err'); return; }
      const base = { kind: S.kind, title: S.title.trim(), award_id: S.award_id, award_text: S.award_text, level_id: S.level_id, cat_id: S.cat_id, group_id: S.group_id, organizer: S.organizer, date: S.date, year: S.year, term: S.term, link: S.link, note: S.note, coaches: S.coaches };
      const split = S.split && !S.id && S.people.length > 1;
      const recs = split ? S.people.map(p => ({ ...base, people: [p] })) : [{ ...base, id: S.id || undefined, people: S.people }];
      // งานอัปโหลด: [index ของรายการ, ไฟล์, p ภายในรายการ]
      const jobs = [];
      S.files.forEach(f => {
        if (!split) jobs.push([0, f, f.p]);
        else if (f.p >= 0) jobs.push([f.p, f, 0]);
        else recs.forEach((r, i) => jobs.push([i, f, -1]));
      });
      A.LS.set('cert2_last', { kind: S.kind, cat_id: S.cat_id, group_id: S.group_id });
      let saved, tickets = {};
      try {
        A.busy(split ? `กำลังบันทึก ${recs.length} รายการ...` : 'กำลังบันทึกข้อมูล...', jobs.length ? 3 : null);
        const res = await A.api('save', A.me ? { recs } : { recs, by, hp: v('[data-hp]').value });
        if (by) { A.LS.set('cert2_by', by); A.LS.set('cert2_byx', rb); }
        A.applyWrite(res); saved = res.rows.map(r => String(r[0])); tickets = res.tickets || {};
      } catch (err) { A.busy(false); A.toast(err.message, 'err'); return; }
      // อัปโหลดไฟล์ทีละ 3 ไฟล์พร้อมกัน
      let done = 0; const fails = [];
      const cache = new Map();
      const prep = async f => { if (!cache.has(f)) cache.set(f, compress(f.file).then(toB64)); return cache.get(f); };
      const queue = jobs.slice();
      const worker = async () => {
        while (queue.length) {
          const [ri, f, p] = queue.shift();
          try {
            const { data, type, name } = await prep(f);
            const r = await A.api('upload', { rid: saved[ri], tk: tickets[saved[ri]], name, mime: type, data, p }, { timeout: 180000 });
            A.applyWrite(r);
          } catch (err) { fails.push(f.name + ': ' + err.message); }
          done++; A.busy(`กำลังอัปโหลดไฟล์ ${done}/${jobs.length}...`, 5 + done / jobs.length * 95);
        }
      };
      if (jobs.length) { A.busy(`กำลังอัปโหลดไฟล์ 0/${jobs.length}...`, 5); await Promise.all([worker(), worker(), worker()]); }
      A.busy(false);
      dirty = false; A.guard = null;
      S.files.forEach(f => f.url && URL.revokeObjectURL(f.url));
      if (fails.length) A.modal({ title: 'อัปโหลดไม่สำเร็จบางไฟล์', icon: 'triangle-exclamation', body: `<p class="sm b6">ข้อมูลผลงานบันทึกแล้ว แต่มีไฟล์ที่อัปโหลดไม่สำเร็จ — ${A.me ? 'เข้าไป "แก้ไข" เพื่อแนบใหม่ได้' : 'แจ้งผู้ดูแลระบบเพื่อแนบเพิ่ม'}</p><ul class="sm mt2">${fails.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`, foot: '<button class="btn btn-primary" data-x>ตกลง</button>' });
      A.confetti();
      if (S.id) { A.toast('บันทึกการแก้ไขแล้ว'); location.hash = '#/r/' + S.id; return; }
      const m = A.modal({
        title: 'บันทึกผลงานสำเร็จ 🎉', icon: 'circle-check',
        body: `<p class="b6">บันทึก ${nf(saved.length)} รายการ${jobs.length ? ` พร้อมไฟล์ ${nf(jobs.length - fails.length)} ไฟล์` : ''} เรียบร้อยแล้ว — แสดงในแดชบอร์ดและหน้าค้นหาทันที</p>`,
        foot: `<a class="btn btn-ghost" href="#/r/${saved[0]}" data-x>ดูผลงาน</a><button class="btn btn-primary" data-next><i class="fa-solid fa-forward"></i> บันทึกรายการถัดไป (ใช้ข้อมูลเดิม)</button>`,
      });
      m.$('[data-next]').onclick = () => { m.close(); location.hash = '#/add?from=' + saved[0]; };
    }

    drawBy(); drawTabs(); drawPicker(); drawChosen(); drawCoaches(); termText();
  }

  function yearOpts(cur) {
    const now = A.termOf(A.today()).year, ys = new Set([...A.years(), now, now - 1, now + 1]);
    if (cur) ys.add(+cur);
    return [...ys].sort((a, b) => b - a).map(y => `<option value="${y}" ${String(y) === String(cur) ? 'selected' : ''}>ปีการศึกษา ${y}</option>`).join('');
  }

  /** ย่อรูป: ด้านยาวไม่เกิน 2000px, JPEG 85% (PDF ส่งตามเดิม) */
  async function compress(file) {
    if (file.type === 'application/pdf' || file.type === 'image/gif') return file;
    if (file.type === 'image/jpeg' && file.size < 400 * 1024) return file;
    let img;
    try { img = await createImageBitmap(file); }
    catch (e) {
      img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error(`เปิดรูป "${file.name}" ไม่ได้ (ไฟล์ HEIC ให้แปลงเป็น JPG ก่อน)`)); i.src = URL.createObjectURL(file); });
    }
    const w = img.width, h = img.height, sc = Math.min(1, 2000 / Math.max(w, h));
    const c = document.createElement('canvas'); c.width = Math.round(w * sc); c.height = Math.round(h * sc);
    const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); ctx.drawImage(img, 0, 0, c.width, c.height);
    const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', .85));
    if (!blob || (blob.size >= file.size && /^image\/(jpeg|png|webp)$/.test(file.type))) return file;
    return new File([blob], file.name.replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg' });
  }
  function toB64(file) {
    return new Promise((res, rej) => {
      const r = new FileReader();
      r.onload = () => res({ data: String(r.result).split(',')[1], type: file.type || 'application/octet-stream', name: file.name });
      r.onerror = () => rej(new Error('อ่านไฟล์ไม่ได้'));
      r.readAsDataURL(file);
    });
  }
})();
