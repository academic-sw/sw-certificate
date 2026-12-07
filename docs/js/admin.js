/* ส่วนจัดการ: รอตรวจสอบ, ข้อมูลพื้นฐาน, ผู้ใช้งาน, นักเรียน, ตั้งค่า, นำเข้า/สำรอง, บันทึกการใช้งาน, โปรไฟล์ */
(function () {
  'use strict';
  const A = window.App, { $, $$, esc, nf, fmtD, fmtDT, ago, KIND, STATUS } = A;
  /** วางตัวแบ่งหน้าไว้ท้ายตารางในหน้านั้น */
  const pagerAt = (view, page, total) => { let el = $('[data-pgr]', view); if (!el) { view.insertAdjacentHTML('beforeend', '<div class="mt4" data-pgr></div>'); el = $('[data-pgr]', view); } el.innerHTML = A.pager(page, total); };
  const deny = view => { view.innerHTML = `<div class="card">${A.empty('ไม่มีสิทธิ์เข้าถึงหน้านี้', 'lock')}</div>`; };

  /* ================================================================ */
  /* ข้อมูลพื้นฐาน (ระดับ / ประเภท / กลุ่มสาระ / รางวัล)                 */
  /* ================================================================ */
  const KINDS = {
    level: ['ระดับ', 'signal', 'คะแนนระดับ ใช้คำนวณ "คะแนนผลงาน" (ระดับ × รางวัล) สำหรับจัดอันดับ — ชื่อที่มีคำว่า "ชาติ" นับเป็นผลงานระดับชาติขึ้นไป', true],
    cat: ['ประเภทผลงาน', 'layer-group', 'ใช้จัดกลุ่มผลงานในแดชบอร์ด แกลเลอรี และรายงาน', false],
    group: ['กลุ่มสาระ / งานที่รับผิดชอบ', 'book-open', 'กลุ่มสาระการเรียนรู้ หรือ งาน/ฝ่าย ที่เป็นเจ้าของผลงาน', false],
    award: ['รางวัล', 'medal', 'คะแนนรางวัล ใช้คูณกับคะแนนระดับ (เช่น ชนะเลิศ 5, เข้าร่วม 1)', true],
  };
  const ICONS = ['star', 'trophy', 'medal', 'award', 'crown', 'certificate', 'flag', 'earth-asia', 'school', 'building-columns', 'city', 'map', 'map-pin', 'mountain-sun', 'brain', 'flask', 'atom', 'book', 'book-open', 'pen-nib', 'palette', 'music', 'masks-theater', 'futbol', 'person-running', 'volleyball', 'chess', 'robot', 'microchip', 'laptop-code', 'calculator', 'square-root-variable', 'language', 'landmark', 'leaf', 'seedling', 'hand-holding-heart', 'heart', 'people-group', 'chalkboard-user', 'graduation-cap', 'user-tie', 'briefcase', 'clipboard-check', 'screwdriver-wrench', 'utensils', 'camera', 'microphone', 'lightbulb', 'rocket', 'gem', 'shield-halved', 'circle'];
  const COLORS = ['#ef4444', '#f97316', '#f59e0b', '#eab308', '#84cc16', '#22c55e', '#10b981', '#14b8a6', '#06b6d4', '#0ea5e9', '#3b82f6', '#6366f1', '#8b5cf6', '#a855f7', '#d946ef', '#ec4899', '#f43f5e', '#78716c', '#64748b', '#94a3b8'];
  A.page('admin/lookups', (view, args, q) => {
    if (!A.can('admin')) return deny(view);
    const kind = KINDS[q.get('k')] ? q.get('k') : 'level', K = KINDS[kind];
    const list = A.L(kind, true);
    const used = id => A.recs.filter(r => r.level_id === id || r.cat_id === id || r.group_id === id || r.award_id === id).length;
    view.innerHTML = A.pageH('tags', 'ข้อมูลพื้นฐาน', `<button class="btn btn-primary btn-sm" data-add><i class="fa-solid fa-plus"></i> เพิ่ม${K[0]}</button>`, 'แอดมินเพิ่ม / แก้ไข / ซ่อน / เรียงลำดับได้เอง — ใช้ในฟอร์มบันทึกผลงานทันที') +
      `<div class="flex g2 scroll-x mb3">${Object.keys(KINDS).map(k => `<a class="chip ${k === kind ? 'on' : ''}" href="#/admin/lookups?k=${k}"><i class="fa-solid fa-${KINDS[k][1]}"></i>${KINDS[k][0]} <span class="badge" style="${k === kind ? 'background:rgba(255,255,255,.25);color:#fff' : ''}">${A.L(k, true).length}</span></a>`).join('')}</div>
      <p class="info mb3"><i class="fa-solid fa-circle-info"></i> ${K[2]}</p>
      <div class="card" style="overflow:hidden"><div class="tw"><table class="tbl"><thead><tr><th style="width:5rem">ลำดับ</th><th>ชื่อ</th>${K[3] ? '<th class="n">คะแนน</th>' : ''}<th class="n">ใช้งาน</th><th>สถานะ</th><th></th></tr></thead><tbody>
      ${list.map((l, i) => `<tr style="${l.active ? '' : 'opacity:.55'}"><td><button class="ibtn" data-up="${i}" ${i ? '' : 'disabled'} style="width:1.8rem;height:1.8rem"><i class="fa-solid fa-chevron-up xs"></i></button><button class="ibtn" data-down="${i}" ${i < list.length - 1 ? '' : 'disabled'} style="width:1.8rem;height:1.8rem"><i class="fa-solid fa-chevron-down xs"></i></button></td>
        <td><span class="flex ic g2"><span class="lkico" style="background:${l.color}"><i class="fa-solid fa-${l.icon}"></i></span><b>${esc(l.name)}</b></span></td>${K[3] ? `<td class="n b8">${l.points}</td>` : ''}<td class="n">${nf(used(l.id))}</td>
        <td>${l.active ? '<span class="badge b-ok">แสดง</span>' : '<span class="badge">ซ่อน</span>'}</td>
        <td class="right nowrap"><button class="btn btn-ghost btn-sm" data-edit="${l.id}"><i class="fa-solid fa-pen"></i></button> <button class="btn btn-danger btn-sm" data-del="${l.id}"><i class="fa-solid fa-trash"></i></button></td></tr>`).join('') || `<tr><td colspan="6">${A.empty('ยังไม่มีข้อมูล')}</td></tr>`}
      </tbody></table></div></div>`;
    const edit = l => {
      const it = l ? { ...l } : { kind, name: '', points: kind === 'level' || kind === 'award' ? 1 : 0, color: COLORS[list.length % COLORS.length], icon: KINDS[kind][1], active: true };
      const m = A.modal({
        title: (l ? 'แก้ไข' : 'เพิ่ม') + K[0], icon: K[1], wide: true,
        body: `<div class="grid md-gc2"><div class="md-span2"><label class="lbl">ชื่อ <span class="req">*</span></label><input class="inp" data-n value="${esc(it.name)}" maxlength="150"></div>
          ${K[3] ? `<div><label class="lbl">คะแนน (0–100)</label><input class="inp" type="number" min="0" max="100" data-pt value="${it.points}"></div>` : ''}
          <label class="flex ic g2 b6 ${K[3] ? '' : 'md-span2'}" style="align-self:end;padding-bottom:.6rem"><span class="sw"><input type="checkbox" data-ac ${it.active ? 'checked' : ''}><span></span></span> แสดงในฟอร์มบันทึก</label>
          <div class="md-span2"><label class="lbl">สี</label><div class="flex g2 wrap ic">${COLORS.map(c => `<button type="button" data-c="${c}" style="width:2rem;height:2rem;border-radius:.7rem;background:${c};${c === it.color ? 'box-shadow:0 0 0 3px var(--card),0 0 0 5px ' + c : ''}"></button>`).join('')}<input type="color" data-cc value="${it.color}" style="width:2.4rem;height:2.2rem;border:0;background:none;cursor:pointer"></div></div>
          <div class="md-span2"><label class="lbl">ไอคอน</label><div class="flex g1 wrap" style="max-height:11rem;overflow:auto">${ICONS.map(ic => `<button type="button" class="ibtn" data-ic="${ic}" style="${ic === it.icon ? 'background:var(--accent-soft);color:var(--accent-ink)' : ''}"><i class="fa-solid fa-${ic}"></i></button>`).join('')}</div></div>
          <div class="md-span2 flex ic g3 p3" style="background:var(--hover);border-radius:1rem"><span class="sm muted b6">ตัวอย่าง:</span><span data-prev></span></div></div>`,
        foot: '<button class="btn btn-ghost" data-x>ยกเลิก</button><button class="btn btn-primary" data-sv><i class="fa-solid fa-floppy-disk"></i> บันทึก</button>',
      });
      const prev = () => { m.$('[data-prev]').innerHTML = `<span class="flex ic g2"><span class="lkico" style="background:${it.color}"><i class="fa-solid fa-${it.icon}"></i></span><b>${esc(m.$('[data-n]').value || 'ชื่อ')}</b></span>`; };
      m.el.addEventListener('click', e => {
        const c = e.target.closest('[data-c]'); if (c) { it.color = c.dataset.c; $$('[data-c]', m.el).forEach(b => { b.style.boxShadow = b === c ? `0 0 0 3px var(--card),0 0 0 5px ${it.color}` : ''; }); prev(); }
        const ic = e.target.closest('[data-ic]'); if (ic) { it.icon = ic.dataset.ic; $$('[data-ic]', m.el).forEach(b => { b.style.cssText = b === ic ? 'background:var(--accent-soft);color:var(--accent-ink)' : ''; }); prev(); }
      });
      m.$('[data-cc]').oninput = e => { it.color = e.target.value; prev(); };
      m.$('[data-n]').oninput = prev; prev(); setTimeout(() => m.$('[data-n]').focus(), 50);
      m.$('[data-sv]').onclick = async () => {
        it.name = m.$('[data-n]').value.trim(); if (!it.name) return A.toast('กรุณากรอกชื่อ', 'err');
        if (K[3]) it.points = +m.$('[data-pt]').value || 0;
        it.active = m.$('[data-ac]').checked ? 1 : 0;
        await A.run('กำลังบันทึก...', async () => { await A.api('lookup_save', { item: it }); await A.refresh(); });
        m.close(); A.toast('บันทึกแล้ว'); A.render(true);
      };
    };
    view.onclick = async e => {
      if (e.target.closest('[data-add]')) return edit(null);
      const ed = e.target.closest('[data-edit]'); if (ed) return edit(A.lk(ed.dataset.edit));
      const del = e.target.closest('[data-del]');
      if (del) {
        const l = A.lk(del.dataset.del), n = used(l.id);
        if (!(await A.confirm(n ? `"${esc(l.name)}" มีผลงานใช้อยู่ ${n} รายการ — ระบบจะ "ซ่อน" แทนการลบ (ผลงานเดิมยังแสดงชื่อนี้)` : `ลบ "${esc(l.name)}"?`, { danger: !n, ok: n ? 'ซ่อน' : 'ลบ' }))) return;
        await A.run('กำลังบันทึก...', async () => { await A.api('lookup_del', { id: l.id }); await A.refresh(); });
        A.toast(n ? 'ซ่อนแล้ว' : 'ลบแล้ว'); A.render(true);
      }
      const mv = e.target.closest('[data-up],[data-down]');
      if (mv && !mv.disabled) {
        const i = +(mv.dataset.up || mv.dataset.down), j = mv.dataset.up != null ? i - 1 : i + 1, ids = list.map(l => l.id);
        [ids[i], ids[j]] = [ids[j], ids[i]];
        await A.run('กำลังเรียงลำดับ...', async () => { await A.api('lookup_order', { ids }); await A.refresh(); });
        A.render(true);
      }
    };
  });

  /* ================================================================ */
  /* ผู้ใช้งาน                                                            */
  /* ================================================================ */
  A.page('admin/users', (view, args, q) => {
    if (!A.can('admin')) return deny(view);
    let qq = q.get('q') || '', upage = 0;
    view.addEventListener('click', e => { const g = e.target.closest('[data-pgo]'); if (g) { upage = +g.dataset.pgo; draw(); } });
    view.innerHTML = A.pageH('users-gear', 'ผู้ใช้งาน', `<button class="btn btn-ghost btn-sm" data-sync><i class="fa-solid fa-rotate"></i> ซิงค์จากหน้าเว็บรวม</button><button class="btn btn-primary btn-sm" data-add><i class="fa-solid fa-user-plus"></i> เพิ่มบัญชีภายใน</button>`, 'รายชื่อมาจากทะเบียนผู้ใช้งานกลาง (หน้าเว็บรวม) อัตโนมัติทุก 30 นาที — แก้ชื่อ/รหัสผ่านที่หน้าเว็บรวม ส่วนบทบาทในระบบนี้กำหนดได้ที่นี่') +
      `<div class="grid gc2 md-gc4 mb4">${['admin', 'approver', 'teacher', 'viewer'].map(r => `<div class="card p4"><p class="xs b7 muted">${A.ROLE_TH[r]}</p><p class="xl b8">${nf(A.users.filter(u => u.active && u.role === r).length)}</p></div>`).join('')}</div>
      <div class="info mb3 sm"><b>บทบาท:</b> ผู้ดูแลระบบ = ทุกอย่าง · ผู้จัดการข้อมูล = แก้ไข/ลบได้ทุกรายการ · ครู = บันทึก และแก้ไข/ลบรายการของตัวเอง · ผู้ดูข้อมูล = ดูอย่างเดียว</div>
      <div class="card p3 mb3"><input class="inp" data-q value="${esc(qq)}" placeholder="ค้นหาชื่อ / ชื่อผู้ใช้ / ตำแหน่ง..."></div>
      <div class="card" style="overflow:hidden"><div class="tw"><table class="tbl"><thead><tr><th>ชื่อ - สกุล</th><th>ชื่อผู้ใช้</th><th>ที่มา</th><th>บทบาทในระบบนี้</th><th>เข้าใช้ล่าสุด</th><th class="n">บันทึก</th><th></th></tr></thead><tbody data-rows></tbody></table></div></div>`;
    const draw = () => {
      const toks = qq.toLowerCase().split(/\s+/).filter(Boolean);
      const all = A.users.filter(u => !toks.length || toks.every(t => (u.name + ' ' + u.username + ' ' + u.position).toLowerCase().includes(t))).sort((a, b) => b.active - a.active || a.name.localeCompare(b.name, 'th'));
      if (upage * A.PAGE >= all.length) upage = 0;
      const list = all.slice(upage * A.PAGE, upage * A.PAGE + A.PAGE);
      pagerAt(view, upage, all.length);
      const cnt = {}; A.recs.forEach(r => { cnt[r.created_by] = (cnt[r.created_by] || 0) + 1; });
      $('[data-rows]', view).innerHTML = list.map(u => `<tr style="${u.active ? '' : 'opacity:.5'}"><td><span class="flex ic g2">${A.avatar(u.name)}<span><b>${esc(u.name)}</b><br><span class="xs muted">${esc(u.position || '')}</span></span></span></td><td class="sm">${esc(u.username)}</td>
        <td>${u.source === 'portal' ? '<span class="badge b-ok">ทะเบียนกลาง</span>' : '<span class="badge" style="background:rgba(139,92,246,.14);color:#7c3aed">บัญชีภายใน</span>'}${u.active ? '' : ' <span class="badge b-no">ปิดใช้งาน</span>'}</td>
        <td><select class="inp" data-role="${u.id}" style="min-height:2.1rem;padding:.25rem 2rem .25rem .6rem;font-size:.85rem;min-width:10rem" ${u.id === A.me.id ? 'disabled' : ''}>${u.source === 'portal' ? `<option value="" ${!u.role_set ? 'selected' : ''}>ตามทะเบียนกลาง (${A.ROLE_TH[u.role_set ? '' : u.role] || ''})</option>` : ''}${['admin', 'approver', 'teacher', 'viewer'].map(r => `<option value="${r}" ${u.role_set === r ? 'selected' : ''}>${A.ROLE_TH[r]}</option>`).join('')}</select></td>
        <td class="xs muted nowrap">${u.last_login ? ago(u.last_login) : '-'}</td><td class="n">${nf(cnt[u.id] || 0)}</td>
        <td class="right nowrap">${u.source === 'local' ? `<button class="btn btn-ghost btn-sm" data-edit="${u.id}"><i class="fa-solid fa-pen"></i></button>` : ''}</td></tr>`).join('') || `<tr><td colspan="7">${A.empty('ไม่พบผู้ใช้')}</td></tr>`;
    };
    const saveUser = async user => { const r = await A.run('กำลังบันทึก...', () => A.api('user_save', { user })); A.LS.set('cert2_u', { uv: r.uv, list: r.users }); await A.refresh(); A.toast('บันทึกแล้ว'); A.render(true); };
    const editLocal = u => {
      const m = A.modal({
        title: u ? 'แก้ไขบัญชีภายใน' : 'เพิ่มบัญชีภายใน', icon: 'user-plus',
        body: `<p class="info sm mb3">สำหรับผู้ที่ไม่มีในทะเบียนกลาง (เช่น ผู้บริหารภายนอก เจ้าหน้าที่ชั่วคราว) — ถ้าเป็นครูของโรงเรียน ให้เพิ่มที่หน้าเว็บรวมแทน</p>
          <div class="grid md-gc2"><div><label class="lbl">ชื่อผู้ใช้ <span class="req">*</span></label><input class="inp" data-u value="${esc(u ? u.username : '')}" ${u ? 'disabled' : ''} placeholder="A-Z 0-9 . _ - @"></div>
          <div><label class="lbl">บทบาท</label><select class="inp" data-r>${['viewer', 'teacher', 'approver', 'admin'].map(r => `<option value="${r}" ${(u ? u.role_set || u.role : 'viewer') === r ? 'selected' : ''}>${A.ROLE_TH[r]}</option>`).join('')}</select></div>
          <div><label class="lbl">ชื่อ - สกุล <span class="req">*</span></label><input class="inp" data-n value="${esc(u ? u.name : '')}"></div>
          <div><label class="lbl">ตำแหน่ง</label><input class="inp" data-p value="${esc(u ? u.position : '')}"></div>
          <div class="md-span2"><label class="lbl">${u ? 'ตั้งรหัสผ่านใหม่ (เว้นว่าง = ไม่เปลี่ยน)' : 'รหัสผ่าน <span class="req">*</span>'}</label><input class="inp" type="password" data-pw autocomplete="new-password" placeholder="อย่างน้อย 8 ตัวอักษร"></div>
          ${u && u.id !== A.me.id ? `<label class="flex ic g2 b6 md-span2"><span class="sw"><input type="checkbox" data-ac ${u.active ? 'checked' : ''}><span></span></span> เปิดใช้งานบัญชี</label>` : ''}</div>`,
        foot: '<button class="btn btn-ghost" data-x>ยกเลิก</button><button class="btn btn-primary" data-sv><i class="fa-solid fa-floppy-disk"></i> บันทึก</button>',
      });
      m.$('[data-sv]').onclick = async () => {
        const pw = m.$('[data-pw]').value, user = { id: u ? u.id : '', username: m.$('[data-u]').value.trim(), full_name: m.$('[data-n]').value.trim(), position: m.$('[data-p]').value.trim(), role: m.$('[data-r]').value };
        if (!user.full_name) return A.toast('กรุณากรอกชื่อ - สกุล', 'err');
        if (!u && pw.length < 8) return A.toast('รหัสผ่านอย่างน้อย 8 ตัวอักษร', 'err');
        if (pw && pw.length < 8) return A.toast('รหัสผ่านอย่างน้อย 8 ตัวอักษร', 'err');
        if (pw) Object.assign(user, await A.newPassword(pw));
        if (m.$('[data-ac]')) user.active = m.$('[data-ac]').checked ? 1 : 0;
        m.close(); saveUser(user);
      };
    };
    $('[data-q]', view).oninput = A.debounce(e => { qq = e.target.value.trim(); A.setQuery({ q: qq }, true); draw(); }, 150);
    view.onchange = e => { const r = e.target.closest('[data-role]'); if (r) saveUser({ id: r.dataset.role, role: r.value }); };
    view.onclick = async e => {
      if (e.target.closest('[data-add]')) return editLocal(null);
      const ed = e.target.closest('[data-edit]'); if (ed) return editLocal(A.usersById.get(ed.dataset.edit));
      if (e.target.closest('[data-sync]')) {
        const r = await A.run('กำลังซิงค์ผู้ใช้จากหน้าเว็บรวม...', () => A.api('sync_users'));
        A.toast(r.r.msg, r.r.ok ? 'ok' : 'err'); await A.refresh(); A.render(true);
      }
    };
    draw();
  });

  /* ================================================================ */
  /* รายชื่อนักเรียน                                                       */
  /* ================================================================ */
  A.page('admin/students', (view, args, q) => {
    if (!A.can('admin')) return deny(view);
    let cls = q.get('cls') || '', qq = '', spage = 0;
    view.addEventListener('click', e => { const g = e.target.closest('[data-pgo]'); if (g) { spage = +g.dataset.pgo; draw(); } });
    const byCls = {}; A.students.forEach(s => { byCls[s.cls] = (byCls[s.cls] || 0) + 1; });
    view.innerHTML = A.pageH('user-graduate', 'รายชื่อนักเรียน', `<button class="btn btn-primary btn-sm" data-sync><i class="fa-solid fa-rotate"></i> ซิงค์จากระบบประเมินสมรรถนะ</button>`, `ดึงอัตโนมัติจากระบบประเมินสมรรถนะทุก 6 ชั่วโมง · ทั้งหมด ${nf(A.students.length)} คน ${A.classes.length} ห้อง`) +
      `<div class="flex g2 wrap mb3">${A.classes.map(c => `<button class="chip ${c === cls ? 'on' : ''}" data-cls="${esc(c)}">${esc(c)} <span class="badge" style="${c === cls ? 'background:rgba(255,255,255,.25);color:#fff' : ''}">${byCls[c] || 0}</span></button>`).join('')}</div>
      <div class="card p3 mb3"><input class="inp" data-q placeholder="ค้นหาชื่อ / เลขประจำตัว..."></div>
      <div class="card" style="overflow:hidden"><div class="tw" style="max-height:70vh"><table class="tbl"><thead><tr><th>เลขประจำตัว</th><th>ชื่อ - สกุล</th><th>ชั้น</th><th class="n">เลขที่</th><th class="n">รางวัล</th></tr></thead><tbody data-rows></tbody></table></div></div>`;
    const stats = new Map(A.peopleStats(A.recs).filter(p => p.t === 's').map(p => [p.id, p.recs.length]));
    const draw = () => {
      const toks = qq.toLowerCase().split(/\s+/).filter(Boolean);
      const list = A.students.filter(s => (!cls || s.cls === cls) && (!toks.length || toks.every(t => (s.name + ' ' + s.id).toLowerCase().includes(t))));
      if (spage * A.PAGE >= list.length) spage = 0;
      pagerAt(view, spage, list.length);
      $('[data-rows]', view).innerHTML = list.slice(spage * A.PAGE, spage * A.PAGE + A.PAGE).map(s => `<tr><td class="sm">${esc(s.id)}</td><td><a class="b6 ink" href="#/p/s:${encodeURIComponent(s.id)}">${esc(s.name)}</a></td><td>${esc(s.cls)}</td><td class="n">${s.no}</td><td class="n">${stats.get(s.id) ? `<span class="badge b-ok">${stats.get(s.id)}</span>` : '-'}</td></tr>`).join('') + (list.length > 300 ? `<tr><td colspan="5" class="center muted sm">แสดง 300 จาก ${nf(list.length)} คน — ค้นหาเพื่อจำกัดผล</td></tr>` : '') || `<tr><td colspan="5">${A.empty('ไม่พบนักเรียน — กดปุ่มซิงค์', 'user-graduate')}</td></tr>`;
    };
    $('[data-q]', view).oninput = A.debounce(e => { qq = e.target.value.trim(); spage = 0; draw(); }, 150);
    view.onclick = async e => {
      const c = e.target.closest('[data-cls]'); if (c) { cls = cls === c.dataset.cls ? '' : c.dataset.cls; $$('[data-cls]', view).forEach(b => b.classList.toggle('on', b.dataset.cls === cls)); draw(); }
      if (e.target.closest('[data-sync]')) { const r = await A.run('กำลังซิงค์รายชื่อนักเรียน...', () => A.api('sync_students')); A.toast(r.r.msg, r.r.ok ? 'ok' : 'err'); await A.refresh(); A.render(true); }
    };
    draw();
  });

  /* ================================================================ */
  /* ตั้งค่าระบบ                                                           */
  /* ================================================================ */
  A.page('admin/settings', (view) => {
    if (!A.can('admin')) return deny(view);
    const s = A.settings;
    const f = (k, label, ph, help, type) => `<div><label class="lbl">${label}</label><input class="inp" data-s="${k}" value="${esc(s[k] || '')}" placeholder="${esc(ph || '')}" type="${type || 'text'}">${help ? `<p class="xs muted mt1">${help}</p>` : ''}</div>`;
    const sw = (k, label, help) => `<label class="flex is g3 p3" style="background:var(--hover);border-radius:1rem"><span class="sw mt1"><input type="checkbox" data-s="${k}" ${s[k] === '1' ? 'checked' : ''}><span></span></span><span><p class="b7">${label}</p><p class="sm muted">${help}</p></span></label>`;
    view.innerHTML = A.pageH('sliders', 'ตั้งค่าระบบ') + `
      <div class="card sec"><p class="sec-t"><span class="n"><i class="fa-solid fa-school"></i></span>ข้อมูลโรงเรียน</p><div class="grid md-gc2">
        ${f('school', 'ชื่อโรงเรียน')}${f('motto', 'คำขวัญ / ข้อความบนแดชบอร์ด')}</div></div>
      <div class="card sec mt4"><p class="sec-t"><span class="n"><i class="fa-solid fa-calendar"></i></span>ปีการศึกษา / ภาคเรียน</p><div class="grid md-gc2">
        ${f('cur_year', 'ปีการศึกษาปัจจุบัน (พ.ศ.)', '2569', 'ค่าเริ่มต้นของแดชบอร์ดและรายงาน', 'number')}
        <div><label class="lbl">ภาคเรียนปัจจุบัน</label><select class="inp" data-s="cur_term">${['1', '2', '3'].map(t => `<option value="${t}" ${s.cur_term === t ? 'selected' : ''}>${A.termName(t)}</option>`).join('')}</select></div>
        ${f('term1_start', 'วันเริ่มภาคเรียนที่ 1 (เดือน-วัน)', '05-16', 'ใช้คำนวณปีการศึกษา/ภาคเรียนจากวันที่ได้รับรางวัลอัตโนมัติ')}
        ${f('term2_start', 'วันเริ่มภาคเรียนที่ 2 (เดือน-วัน)', '11-01')}</div></div>
      <div class="card sec mt4"><p class="sec-t"><span class="n"><i class="fa-solid fa-door-open"></i></span>การเข้าใช้งาน</p><div class="grid">
        ${sw('allow_guest', 'ให้บันทึกผลงานได้โดยไม่ต้องเข้าสู่ระบบ', 'ผู้บันทึกต้องกรอกชื่อ - สกุล · บันทึกแล้วแก้ไข/ลบเองไม่ได้ (ผู้ดูแลแก้ได้) · ปิดสวิตช์ = ต้องเข้าสู่ระบบก่อนบันทึก · การดูแดชบอร์ด/ค้นหา เปิดให้ทุกคนเสมอ')}</div></div>
      <div class="card sec mt4"><p class="sec-t"><span class="n"><i class="fa-brands fa-google-drive"></i></span>ไฟล์</p><div class="grid md-gc2">
        ${f('root_folder', 'ID โฟลเดอร์ Google Drive ที่เก็บไฟล์', 'เว้นว่าง = ใช้ค่าในโค้ด', 'ไฟล์จัดเก็บเป็น ผลงานนักเรียน|ผลงานครู|ผลงานสถานศึกษา / ปีการศึกษา อัตโนมัติ')}
        ${f('max_file_mb', 'ขนาดไฟล์สูงสุด (MB)', '15', 'รูปภาพถูกย่อขนาดก่อนส่งอยู่แล้ว', 'number')}</div></div>
      <div class="savebar"><button class="btn btn-primary btn-lg" data-save><i class="fa-solid fa-floppy-disk"></i> บันทึกการตั้งค่า</button></div>`;
    view.onclick = async e => {
      if (!e.target.closest('[data-save]')) return;
      const out = {}; $$('[data-s]', view).forEach(el => { out[el.dataset.s] = el.type === 'checkbox' ? (el.checked ? '1' : '0') : el.value.trim(); });
      await A.run('กำลังบันทึก...', async () => { await A.api('settings', { settings: out }); await A.refresh(); });
      A.toast('บันทึกการตั้งค่าแล้ว'); A.render(true);
    };
  });

  /* ================================================================ */
  /* นำเข้า / สำรองข้อมูล                                                  */
  /* ================================================================ */
  const IMP_COLS = ['ปีการศึกษา', 'ภาคเรียน', 'วันที่ได้รับ', 'ชื่อผลงาน', 'รางวัล', 'รายละเอียดรางวัล', 'ระดับ', 'ประเภทผลงาน', 'กลุ่มสาระ/งาน', 'ผลงานของ', 'ผู้ได้รับ', 'ครูผู้ฝึกสอน', 'หน่วยงานที่มอบ', 'ลิงก์', 'หมายเหตุ'];
  function parseCSV(text) {
    const rows = []; let row = [], cell = '', q = false;
    text = text.replace(/^﻿/, '');
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
      else if (c === '"') q = true; else if (c === ',') { row.push(cell); cell = ''; } else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; } else cell += c;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    return rows.filter(r => r.some(x => x.trim()));
  }
  function parseDate(s) {
    s = String(s || '').trim(); let m;
    if ((m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s))) { let y = +m[1]; if (y > 2400) y -= 543; return `${y}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`; }
    if ((m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/.exec(s))) { let y = +m[3]; if (y < 100) y += 2500; if (y > 2400) y -= 543; return `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`; }
    return '';
  }
  A.page('admin/data', (view) => {
    if (!A.can('admin')) return deny(view);
    view.innerHTML = A.pageH('database', 'นำเข้า / สำรองข้อมูล') + `
      <div class="grid md-gc2">
        <div class="card sec"><p class="sec-t"><span class="n"><i class="fa-solid fa-download"></i></span>สำรองข้อมูล</p>
          <p class="sm muted mb3">ข้อมูลหลักอยู่ใน Google Sheet และไฟล์อยู่ใน Google Drive ของบัญชีผู้ติดตั้งอยู่แล้ว — ดาวน์โหลดสำเนาเก็บไว้เพิ่มได้</p>
          <div class="flex g2 wrap"><button class="btn btn-primary" data-backup><i class="fa-solid fa-file-code"></i> ดาวน์โหลดสำรอง (JSON)</button><button class="btn btn-ghost" data-csvall><i class="fa-solid fa-file-csv"></i> ส่งออกผลงานทั้งหมด (CSV)</button></div></div>
        <div class="card sec"><p class="sec-t"><span class="n"><i class="fa-solid fa-upload"></i></span>นำเข้าผลงานจากไฟล์ CSV</p>
          <p class="sm muted mb3">เหมาะกับการย้ายข้อมูลเก่าจาก Excel — บันทึกเป็น CSV (UTF-8) ตามแบบฟอร์ม · ชื่อ ระดับ/ประเภท/กลุ่มสาระ/รางวัล ต้องตรงกับข้อมูลพื้นฐาน · ผู้ได้รับหลายคนคั่นด้วย , หรือ ; · รายการที่นำเข้าจะอนุมัติทันที (แนบไฟล์ภายหลังได้ที่ "แก้ไข")</p>
          <div class="flex g2 wrap"><button class="btn btn-ghost" data-tpl><i class="fa-solid fa-file-arrow-down"></i> ดาวน์โหลดแบบฟอร์ม</button><label class="btn btn-primary"><i class="fa-solid fa-file-import"></i> เลือกไฟล์ CSV<input type="file" accept=".csv,text/csv" hidden data-imp></label></div></div>
        <div class="card sec md-span2"><p class="sec-t"><span class="n"><i class="fa-solid fa-clock-rotate-left"></i></span>นำเข้าจากระบบเดิม (ระบบบันทึกผลงานรางวัล v4)</p>
          <p class="sm muted mb3">อ่านข้อมูลจาก Google Sheet เดิม และ<b>คัดลอก</b>รูปเกียรติบัตร/เหรียญ/ถ้วย/ภาพกิจกรรมจากโฟลเดอร์เดิมมาไว้ในโฟลเดอร์ใหม่ (แยกกลุ่มสาระ/ปีการศึกษา) — ของเดิมไม่ถูกแก้หรือลบ · รันซ้ำได้ รายการที่นำเข้าแล้วจะถูกข้าม · ระบบเดาประเภทผลงาน/กลุ่มสาระ/รางวัลจากข้อความ แก้ภายหลังได้ที่หน้าแก้ไขผลงาน</p>
          <div class="flex g2 wrap"><button class="btn btn-ghost" data-lgprev><i class="fa-solid fa-magnifying-glass-chart"></i> ตรวจสอบก่อนนำเข้า</button><button class="btn btn-primary" data-lgimp><i class="fa-solid fa-file-import"></i> เริ่มนำเข้า</button></div>
          <div data-lgout class="mt3"></div></div>
      </div><div data-prev class="mt4"></div>`;
    let ready = [];
    const lgTable = obj => `<div class="tw"><table class="tbl"><tbody>${Object.entries(obj).sort((a, b) => b[1] - a[1]).map(x => `<tr><td>${esc(x[0])}</td><td class="n b7">${nf(x[1])}</td></tr>`).join('')}</tbody></table></div>`;
    view.onclick = async e => {
      if (e.target.closest('[data-lgprev]')) {
        const r = await A.run('กำลังอ่านข้อมูลระบบเดิม...', () => A.api('legacy_preview', {}, { timeout: 300000 }));
        const s = r.summary, box = $('[data-lgout]', view);
        box.innerHTML = `<div class="${r.folderOk ? 'info' : 'warn'} mb3">พบ <b>${nf(r.total)}</b> รายการ · นำเข้าแล้ว ${nf(r.done)} · รอนำเข้า <b>${nf(r.todo)}</b> · ไฟล์ที่จะคัดลอก ${nf(r.files)} ไฟล์ · ชื่อที่จับคู่กับรายชื่อในระบบได้ ${nf(r.matched)} / ${nf(r.names)} ชื่อ${r.folderOk ? '' : ' · ⚠️ เปิดโฟลเดอร์รูปเดิมไม่ได้ (ตรวจสิทธิ์บัญชีที่ Deploy)'}</div>
          ${r.created.length ? `<p class="sm mb3"><b>จะเพิ่มข้อมูลพื้นฐานใหม่:</b> ${r.created.map(x => esc(x.name)).join(', ')}</p>` : ''}
          ${r.todo ? `<div class="grid md-gc2">${[['ระดับ', s.level], ['ผลงานของ', s.kind], ['กลุ่มสาระ / งาน', s.group], ['ประเภทผลงาน', s.cat], ['รางวัล', s.award]].map(x => `<div><p class="lbl">${x[0]}</p>${lgTable(x[1])}</div>`).join('')}</div>
          <p class="lbl mt3">ตัวอย่าง (✓ = จับคู่กับรายชื่อในระบบได้)</p><div class="tw"><table class="tbl"><thead><tr><th>ผลงาน</th><th>ระดับ</th><th>กลุ่มสาระ</th><th>ประเภท</th><th>ผู้ได้รับ</th><th>ไฟล์</th></tr></thead><tbody>${r.samples.map(x => `<tr><td>${esc(x.title)}<br><span class="xs muted">${esc(x.award)}</span></td><td>${esc(x.level)}</td><td>${esc(x.group)}</td><td>${esc(x.cat)}</td><td class="sm">${esc(x.people)}</td><td class="xs">${esc(x.files)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="info">นำเข้าครบทุกรายการแล้ว</p>'}`;
      }
      if (e.target.closest('[data-lgimp]')) {
        if (!(await A.confirm('เริ่มนำเข้าข้อมูลจากระบบเดิม? (ทำเป็นรอบ ๆ รอบละประมาณ 1 นาที ระหว่างนี้อย่าปิดหน้าเว็บ — ถ้าหลุดกลางทาง กดเริ่มใหม่ได้ ระบบจะทำต่อจากเดิม)', { ok: 'เริ่มนำเข้า' }))) return;
        let n = 0, c = 0, errs = [], r = { remaining: 1, total: 0 };
        A.guard = () => false;
        try {
          while (r.remaining) {
            A.busy(`กำลังนำเข้าจากระบบเดิม... ${nf(n)} รายการ · ไฟล์ ${nf(c)}`, r.total ? n / Math.max(1, n + r.remaining) * 100 : 2);
            r = await A.api('legacy_import', { budget: 50 }, { timeout: 300000 });
            n += r.imported; c += r.copied; errs = errs.concat(r.errors || []);
            if (!r.imported && r.remaining) throw new Error('นำเข้าไม่คืบหน้า — ลองกดเริ่มนำเข้าอีกครั้ง');
          }
          A.busy('กำลังโหลดข้อมูลใหม่...'); await A.refresh(true);
          A.busy(false); A.confetti();
          $('[data-lgout]', view).innerHTML = `<div class="info">นำเข้าเสร็จ ${nf(n)} รายการ · คัดลอกไฟล์ ${nf(c)} ไฟล์</div>${errs.length ? `<div class="warn mt2"><b>ไฟล์ที่คัดลอกไม่ได้ ${errs.length} ไฟล์</b> (ข้อมูลผลงานนำเข้าแล้ว แนบไฟล์เพิ่มได้ที่หน้าแก้ไข)<ul class="sm">${errs.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>` : ''}`;
        } catch (err) { A.busy(false); A.toast(err.message + (n ? ` (นำเข้าไปแล้ว ${n} รายการ)` : ''), 'err'); }
        finally { A.guard = null; }
      }
      if (e.target.closest('[data-backup]')) { const r = await A.run('กำลังเตรียมข้อมูล...', () => A.api('backup')); A.download(`สำรอง_เกียรติบัตร_${A.today()}.json`, JSON.stringify(r.backup, null, 1)); }
      if (e.target.closest('[data-csvall]')) A.csv(`ผลงานทั้งหมด_${A.today()}.csv`, [A.recHead, ...A.recs.map(A.recRow)]);
      if (e.target.closest('[data-tpl]')) A.csv('แบบฟอร์มนำเข้าผลงาน.csv', [IMP_COLS, ['', '', '15/08/2569', 'การแข่งขันคัดลายมือ ม.ต้น', A.L('award')[0]?.name || '', 'เหรียญทอง', A.L('level')[0]?.name || '', A.L('cat')[0]?.name || '', A.L('group')[0]?.name || '', 'นักเรียน', 'เด็กหญิงตัวอย่าง ใจดี; เด็กชายตัวอย่าง รักเรียน', A.me.name, 'สพม.สระบุรี', '', '']]);
      if (e.target.closest('[data-doimp]') && ready.length) {
        let n = 0;
        for (let i = 0; i < ready.length; i += 200) {
          A.busy(`กำลังนำเข้า ${i}/${ready.length}...`, i / ready.length * 100);
          try { const r = await A.api('import', { recs: ready.slice(i, i + 200) }); A.applyWrite(r); n += r.n; } catch (err) { A.busy(false); A.toast(err.message, 'err'); return; }
        }
        A.busy(false); A.confetti(); A.toast(`นำเข้า ${n} รายการแล้ว`); ready = []; $('[data-prev]', view).innerHTML = '';
      }
    };
    view.onchange = async e => {
      if (!e.target.matches('[data-imp]')) return;
      const file = e.target.files[0]; e.target.value = ''; if (!file) return;
      const rows = parseCSV(await file.text());
      const head = rows.shift() || [], ix = n => head.findIndex(h => h.trim() === n);
      const byName = kind => { const m = new Map(); A.L(kind, true).forEach(l => m.set(l.name.trim().toLowerCase(), l.id)); return s => m.get(String(s || '').trim().toLowerCase()) || ''; };
      const lv = byName('level'), ct = byName('cat'), gp = byName('group'), aw = byName('award');
      const kindOf = s => /ครู|บุคลากร/.test(s) ? 't' : /สถาน|โรงเรียน/.test(s) ? 'o' : 's';
      const split = s => String(s || '').split(/[;,\n]/).map(x => x.trim()).filter(Boolean);
      const matchP = n => { const k = n.replace(/\s+/g, ' ').trim(); const s = A.students.find(x => x.name.replace(/\s+/g, ' ') === k); if (s) return { t: 's', id: s.id, n: s.name, c: s.cls }; const u = A.users.find(x => x.name.replace(/\s+/g, ' ') === k); if (u) return { t: 't', id: u.id, n: u.name }; return { t: 'x', id: '', n: k }; };
      const get = (r, n) => (r[ix(n)] || '').trim();
      const out = rows.map(r => {
        const rec = { year: get(r, 'ปีการศึกษา'), term: get(r, 'ภาคเรียน'), date: parseDate(get(r, 'วันที่ได้รับ')), title: get(r, 'ชื่อผลงาน'), award_id: aw(get(r, 'รางวัล')), award_text: get(r, 'รายละเอียดรางวัล'), level_id: lv(get(r, 'ระดับ')), cat_id: ct(get(r, 'ประเภทผลงาน')), group_id: gp(get(r, 'กลุ่มสาระ/งาน')), kind: kindOf(get(r, 'ผลงานของ')), people: split(get(r, 'ผู้ได้รับ')).map(matchP), coaches: split(get(r, 'ครูผู้ฝึกสอน')).map(matchP), organizer: get(r, 'หน่วยงานที่มอบ'), link: get(r, 'ลิงก์'), note: get(r, 'หมายเหตุ') };
        const err = []; if (!rec.title) err.push('ชื่อผลงาน'); if (!rec.level_id) err.push('ระดับ'); if (!rec.cat_id) err.push('ประเภท'); if (!rec.group_id) err.push('กลุ่มสาระ'); if (!rec.people.length) err.push('ผู้ได้รับ'); if (!rec.date && !/^\d{4}$/.test(rec.year)) err.push('วันที่/ปี');
        return { rec, err };
      });
      ready = out.filter(x => !x.err.length).map(x => x.rec);
      $('[data-prev]', view).innerHTML = `<div class="card p4"><div class="flex ic jb wrap g2 mb3"><p class="b7">ตรวจไฟล์ "${esc(file.name)}": พร้อมนำเข้า <span class="ink">${ready.length}</span> · มีปัญหา <span class="danger">${out.length - ready.length}</span> แถว</p>${ready.length ? `<button class="btn btn-primary" data-doimp><i class="fa-solid fa-file-import"></i> นำเข้า ${ready.length} รายการ</button>` : ''}</div>
        <div class="tw" style="max-height:50vh"><table class="tbl"><thead><tr><th>#</th><th>ชื่อผลงาน</th><th>ผู้ได้รับ</th><th>วันที่</th><th>ผลตรวจ</th></tr></thead><tbody>${out.slice(0, 500).map((x, i) => `<tr><td>${i + 2}</td><td>${esc(x.rec.title)}</td><td class="sm">${x.rec.people.map(p => `${esc(p.n)}${p.t !== 'x' ? ' <i class="fa-solid fa-link xs ink" title="จับคู่กับข้อมูลในระบบแล้ว"></i>' : ''}`).join(', ')}</td><td class="nowrap">${x.rec.date ? fmtD(x.rec.date) : '-'}</td><td>${x.err.length ? `<span class="badge b-no">ไม่พบ/ไม่ตรง: ${x.err.join(', ')}</span>` : '<span class="badge b-ok">พร้อม</span>'}</td></tr>`).join('')}</tbody></table></div></div>`;
    };
  });

  /* ================================================================ */
  /* บันทึกการใช้งาน                                                       */
  /* ================================================================ */
  const ACT = { login: ['เข้าสู่ระบบ', 'right-to-bracket', '#10b981'], login_fail: ['เข้าสู่ระบบไม่สำเร็จ', 'triangle-exclamation', '#e11d48'], logout: ['ออกจากระบบ', 'right-from-bracket', '#64748b'], save: ['บันทึกผลงาน', 'floppy-disk', '#0ea5e9'], delete: ['ลบผลงาน', 'trash', '#e11d48'], delfile: ['ลบไฟล์', 'file-circle-minus', '#f97316'], lookup: ['แก้ข้อมูลพื้นฐาน', 'tags', '#f59e0b'], lookup_del: ['ลบข้อมูลพื้นฐาน', 'tags', '#f97316'], settings: ['ตั้งค่าระบบ', 'sliders', '#64748b'], user: ['แก้ผู้ใช้งาน', 'users-gear', '#6366f1'], passwd: ['เปลี่ยนรหัสผ่าน', 'key', '#14b8a6'], import: ['นำเข้าข้อมูล', 'file-import', '#0ea5e9'] };
  A.page('admin/log', async (view, args, q) => {
    if (!A.can('admin')) return deny(view);
    const page = +(q.get('p') || 0);
    view.innerHTML = A.pageH('clock-rotate-left', 'บันทึกการใช้งาน') + '<div class="card p4"><div class="sk" style="height:18rem"></div></div>';
    let r;
    try { r = await A.api('logs', { page }); } catch (e) { view.innerHTML = `<div class="card">${A.empty(esc(e.message), 'triangle-exclamation')}</div>`; return; }
    const pages = Math.ceil(r.total / 10);
    const pg = n => `#/admin/log?p=${n}`;
    const nums = []; for (let k = Math.max(0, page - 2); k <= Math.min(pages - 1, page + 2); k++) nums.push(k);
    view.innerHTML = A.pageH('clock-rotate-left', 'บันทึกการใช้งาน', '', `ทั้งหมด ${nf(r.total)} รายการ (ล่าสุดก่อน) · แสดงทีละ 10 รายการ`) +
      `<div class="card" style="overflow:hidden">${r.rows.map(x => { const a = ACT[x[2]] || [x[2], 'circle', '#94a3b8']; return `<div class="flex ic g3 p3" style="border-bottom:1px solid var(--border)"><span class="lkico" style="background:${a[2]}"><i class="fa-solid fa-${a[1]}"></i></span><span class="f1" style="min-width:0"><p class="sm"><b>${esc(x[1])}</b> · ${esc(a[0])}</p>${x[3] ? `<p class="xs muted trunc">${esc(x[3])}</p>` : ''}</span><span class="xs muted nowrap" title="${esc(fmtDT(x[0]))}">${ago(x[0])}</span></div>`; }).join('') || A.empty('ยังไม่มีบันทึก')}</div>
      ${pages > 1 ? `<div class="flex jc ic g1 mt4 wrap">
        <a class="btn btn-ghost btn-sm ${page ? '' : 'hide'}" href="${pg(0)}" title="หน้าแรก"><i class="fa-solid fa-angles-left"></i></a>
        <a class="btn btn-ghost btn-sm ${page ? '' : 'hide'}" href="${pg(page - 1)}"><i class="fa-solid fa-chevron-left"></i> ก่อนหน้า</a>
        ${nums.map(k => `<a class="btn btn-sm ${k === page ? 'btn-primary' : 'btn-ghost'}" href="${pg(k)}">${k + 1}</a>`).join('')}
        <a class="btn btn-ghost btn-sm ${page < pages - 1 ? '' : 'hide'}" href="${pg(page + 1)}">ถัดไป <i class="fa-solid fa-chevron-right"></i></a>
        <a class="btn btn-ghost btn-sm ${page < pages - 1 ? '' : 'hide'}" href="${pg(pages - 1)}" title="หน้าสุดท้าย"><i class="fa-solid fa-angles-right"></i></a></div>
        <p class="center xs muted mt2">หน้าละ 10 รายการ · หน้า ${page + 1} จาก ${nf(pages)}</p>` : ''}`;
  });

  /* ================================================================ */
  /* โปรไฟล์                                                              */
  /* ================================================================ */
  A.page('profile', (view) => {
    if (!A.me) { location.hash = '#/login'; return; }
    const me = A.me, mine = A.recs.filter(r => r.created_by === me.id);
    view.innerHTML = `
      <section class="hero fade-in"><span class="orb" style="width:14rem;height:14rem;right:-4rem;top:-6rem"></span>
        <div class="flex ic g4 wrap rel">${A.avatar(me.name, 4.5)}<div><p class="sub sm">${esc(A.ROLE_TH[me.role] || me.role)}</p><h1>${esc(me.name)}</h1><p class="sub sm">${esc(me.position || '')} · ชื่อผู้ใช้ ${esc(me.username)}</p></div></div>
        <div class="flex g2 wrap mt4 rel"><span class="chip"><i class="fa-solid fa-floppy-disk"></i> บันทึกแล้ว ${nf(mine.length)} รายการ</span><a class="chip" href="#/p/${encodeURIComponent('t:' + me.id)}"><i class="fa-solid fa-id-card"></i> แฟ้มผลงานของฉัน</a></div></section>
      <div class="grid md-gc2 mt4">
        <form class="card sec" data-pw><p class="sec-t"><span class="n"><i class="fa-solid fa-key"></i></span>เปลี่ยนรหัสผ่าน</p>
          ${me.source === 'portal' ? '<p class="info sm mb3"><i class="fa-solid fa-rotate"></i> รหัสใหม่จะถูกส่งไปทะเบียนกลาง — ใช้ได้กับทุกระบบของโรงเรียน</p>' : ''}
          ${A.weak ? '<p class="warn sm mb3"><i class="fa-solid fa-triangle-exclamation"></i> คุณยังใช้รหัสผ่านเริ่มต้น กรุณาเปลี่ยนทันที</p>' : ''}
          <input type="text" name="username" value="${esc(me.username)}" autocomplete="username" hidden>
          <label class="lbl">รหัสผ่านปัจจุบัน</label><input class="inp" type="password" data-old autocomplete="current-password" required>
          <label class="lbl mt3">รหัสผ่านใหม่ (อย่างน้อย 8 ตัวอักษร)</label><input class="inp" type="password" data-new autocomplete="new-password" required minlength="8">
          <label class="lbl mt3">ยืนยันรหัสผ่านใหม่</label><input class="inp" type="password" data-new2 autocomplete="new-password" required>
          <button class="btn btn-primary w100 mt4"><i class="fa-solid fa-floppy-disk"></i> เปลี่ยนรหัสผ่าน</button></form>
        <div class="card sec"><p class="sec-t"><span class="n"><i class="fa-solid fa-gear"></i></span>การใช้งานบนเครื่องนี้</p>
          <div class="grid"><button class="btn btn-ghost" data-act="mode"><i class="fa-solid fa-circle-half-stroke"></i> สลับโหมดมืด / สว่าง</button>
          <button class="btn btn-ghost" data-reload><i class="fa-solid fa-rotate"></i> โหลดข้อมูลใหม่ทั้งหมด</button>
          <button class="btn btn-ghost" data-act="cmdk"><i class="fa-solid fa-keyboard"></i> ค้นหาด่วน (Ctrl + K)</button>
          <button class="btn btn-danger" data-act="logout"><i class="fa-solid fa-right-from-bracket"></i> ออกจากระบบ</button></div>
          <p class="xs muted mt3">ระบบเก็บข้อมูลไว้ในเครื่อง ทำให้เปิดเร็วและใช้ข้อมูลอินเทอร์เน็ตน้อย — จะดึงเฉพาะส่วนที่เปลี่ยนจากเซิร์ฟเวอร์ทุก 3 นาที</p></div>
      </div>`;
    $('[data-pw]', view).onsubmit = async e => {
      e.preventDefault();
      const o = $('[data-old]', view).value, n = $('[data-new]', view).value, n2 = $('[data-new2]', view).value;
      if (n.length < 8) return A.toast('รหัสผ่านใหม่อย่างน้อย 8 ตัวอักษร', 'err');
      if (n !== n2) return A.toast('ยืนยันรหัสผ่านไม่ตรงกัน', 'err');
      if (n === o) return A.toast('รหัสผ่านใหม่ต้องไม่ซ้ำรหัสเดิม', 'err');
      const r = await A.run('กำลังเปลี่ยนรหัสผ่าน...', async () => {
        const s = await A.api('salt', { u: me.username });
        const old = await A.deriveKey(o, s.salt, s.iter);
        return A.api('passwd', Object.assign({ old }, await A.newPassword(n)));
      });
      A.token = r.token; if (A.LS.get('cert2_t')) A.LS.set('cert2_t', r.token); else sessionStorage.setItem('cert2_t', r.token);
      A.weak = false; e.target.reset();
      A.toast(r.pushed ? 'เปลี่ยนรหัสผ่านแล้ว (ใช้ได้กับทุกระบบของโรงเรียน)' : 'เปลี่ยนรหัสผ่านแล้ว');
    };
    view.onclick = async e => { if (e.target.closest('[data-reload]')) { await A.run('กำลังโหลดข้อมูลใหม่...', () => A.refresh(true)); A.toast('โหลดข้อมูลใหม่แล้ว'); } };
  });
})();
