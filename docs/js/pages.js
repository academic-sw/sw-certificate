/* ======================================================================
 * pages.js — แดชบอร์ด, ค้นหาผลงาน, รายละเอียดผลงาน, คลังเกียรติบัตร,
 *            ทำเนียบเกียรติยศ, แฟ้มสะสมผลงานรายบุคคล, รายงานสรุป
 * ทุกหน้าคำนวณจาก D.list ในเบราว์เซอร์ (ไม่เรียกเซิร์ฟเวอร์เพิ่ม)
 * ==================================================================== */
'use strict';
const ACAD_MONTHS = [5, 6, 7, 8, 9, 10, 11, 12, 1, 2, 3, 4];

/* ---------- ส่วนประกอบที่ใช้ซ้ำ ---------- */
function avatars(a, max = 4) {
  const w = winners(a);
  if (a.target === 'o' && !w.length) return `<span class="text-xs font-bold text-amber-700"><i class="fa-solid fa-school"></i> ${esc(cfg().schoolName || 'โรงเรียน')}</span>`;
  return `<div class="flex min-w-0 items-center gap-1.5"><div class="avs">${w.slice(0, max).map(p => `<span style="background:${avColor(p.n)}" title="${esc(p.n)}">${esc(initial(p.n))}</span>`).join('')}</div>
    <span class="truncate text-xs font-semibold text-slate-600">${w.length === 1 ? esc(bareName(w[0].n)) : `${w.length} คน`}</span></div>`;
}
function awardCard(a, i = 0) {
  const cv = coverOf(a), l = lvl(a.level), nImg = a.files.length;
  return `<article class="card aw-card fade-in" style="animation-delay:${Math.min(i, 12) * 30}ms" onclick="location.hash='#/view?id=${a.id}'">
    <div class="aw-cover">${cv ? `<img src="${fileUrl(cv, 1)}" loading="lazy" alt="">` : `<div class="nofile"><i class="fa-solid ${cat(a.category).icon}"></i></div>`}
      ${nImg ? `<span class="aw-cnt"><i class="fa-solid fa-images"></i> ${nImg}</span>` : ''}${pinCtl(a)}</div>
    <span class="ribbon" style="background:${l.color}">${esc(l.name)}</span>
    <div class="flex flex-1 flex-col gap-2 p-3.5">
      <div class="flex items-start gap-2">${medal(a._tier)}<h4 class="line-2 text-[15px] font-extrabold leading-snug text-slate-800">${esc(a.title)}</h4></div>
      ${a.organizer ? `<p class="truncate text-xs text-slate-500"><i class="fa-solid fa-building-columns"></i> ${esc(a.organizer)}</p>` : ''}
      <div class="flex flex-wrap gap-1">${catBadge(a.category)}${a.verified ? '' : '<span class="badge bg-amber-50 text-amber-700"><i class="fa-solid fa-hourglass-half"></i>รอตรวจสอบ</span>'}</div>
      <div class="mt-auto flex items-center justify-between gap-2 border-t border-slate-100 pt-2">${avatars(a)}<span class="shrink-0 text-[11px] font-semibold text-slate-400">${fmtDate(a.date)}</span></div>
    </div></article>`;
}
/** ปักหมุด: ผู้ดูแลกดสลับได้บนการ์ด · คนอื่นเห็นเป็นป้าย */
const canPin = () => !!D.me?.isManager && !D.me.viewas;
function pinCtl(a) {
  if (canPin()) return `<button type="button" class="pin-btn ${a.pinned ? 'on' : ''}" title="${a.pinned ? 'เลิกปักหมุด' : 'ปักหมุดไว้บนสุดของผลงานล่าสุด'}" onclick="event.stopPropagation();pinAward('${a.id}')"><i class="fa-solid fa-thumbtack"></i>${a.pinned ? ' ปักหมุด' : ''}</button>`;
  return a.pinned ? '<span class="pin-btn on"><i class="fa-solid fa-thumbtack"></i> ปักหมุด</span>' : '';
}
async function pinAward(id) {
  const a = D.awards.get(id); if (!a) return;
  const y = scrollY;
  const ok = await run(a.pinned ? 'กำลังเลิกปักหมุด...' : 'กำลังปักหมุด...', async () => { await API.post(`/api/awards/${id}/pin`, { pinned: !a.pinned }); await pull(); return true; });
  if (!ok) return;
  toast(D.awards.get(id)?.pinned ? 'ปักหมุดแล้ว — แสดงบนสุดของผลงานล่าสุด' : 'เลิกปักหมุดแล้ว');
  await rerender(); setTimeout(() => window.scrollTo(0, y), 60);
}
/** ปุ่ม "แสดงเพิ่มอีก 6" (ใช้ในหน้าแรก) */
const STEP = 6;
const moreBar = (key, shown, total) => total <= STEP ? '' : `<div class="mt-4 flex flex-wrap items-center justify-center gap-2">
  ${shown < total ? `<button class="btn btn-soft" data-more="${key}"><i class="fa-solid fa-angles-down"></i> แสดงเพิ่มอีก ${Math.min(STEP, total - shown)} รายการ</button>` : ''}
  ${shown > STEP ? `<button class="btn btn-ghost btn-sm" data-less="${key}"><i class="fa-solid fa-angles-up"></i> ย่อ</button>` : ''}
  <span class="text-xs font-semibold text-slate-400">แสดง ${nf(Math.min(shown, total))} จาก ${nf(total)} รายการ</span></div>`;
const GRID6 = 'grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3';

function awardRow(a) {
  const w = winners(a);
  return `<tr class="cursor-pointer" onclick="location.hash='#/view?id=${a.id}'"><td class="whitespace-nowrap text-xs text-slate-500">${fmtDate(a.date)}<br>${termLabel(a.sem, a.year)}</td>
    <td><div class="flex items-center gap-2">${medal(a._tier, '!h-7 !w-7 !text-xs')}<div class="min-w-0"><p class="font-bold text-slate-800">${esc(a.title)}</p><p class="truncate text-xs text-slate-500">${esc(a.organizer || '')}</p></div></div></td>
    <td>${lvlBadge(a.level)}</td><td class="text-xs">${esc(cat(a.category).name)}</td>
    <td class="text-xs">${a.target === 'o' && !w.length ? 'โรงเรียน' : esc(w.slice(0, 3).map(p => bareName(p.n)).join(', '))}${w.length > 3 ? ` และอีก ${w.length - 3} คน` : ''}</td>
    <td class="text-center text-xs">${a.files.length || '-'}</td><td>${a.verified ? '<i class="fa-solid fa-circle-check text-emerald-500" title="ตรวจสอบแล้ว"></i>' : '<i class="fa-solid fa-hourglass-half text-amber-500" title="รอตรวจสอบ"></i>'}</td></tr>`;
}
const awardTable = list => `<div class="card table-wrap"><table class="tbl"><thead><tr><th>วันที่</th><th>ผลงาน</th><th>ระดับ</th><th>ประเภท</th><th>ผู้ได้รับรางวัล</th><th>ไฟล์</th><th></th></tr></thead><tbody>${list.map(awardRow).join('')}</tbody></table></div>`;
function awardTimeline(list) {
  let cur = '';
  return `<div class="relative ml-3 border-l-2 border-dashed pl-6" style="border-color:var(--primary-soft)">${list.map(a => {
    const key = `${a.year}-${a.sem}`, head = key !== cur ? `<p class="-ml-6 mb-2 mt-5 first:mt-0"><span class="badge bg-primary text-white">ภาคเรียนที่ ${termLabel(a.sem, a.year)}</span></p>` : '';
    cur = key;
    return `${head}<div class="relative mb-3"><span class="tl-dot" style="background:${lvl(a.level).color}"></span>
      <a href="#/view?id=${a.id}" class="card flex items-center gap-3 p-3 transition hover:-translate-y-0.5">${coverOf(a) ? `<img src="${fileUrl(coverOf(a), 1)}" class="h-14 w-16 shrink-0 rounded-lg object-cover" loading="lazy" alt="">` : medal(a._tier, '!h-12 !w-12 !text-lg')}
      <div class="min-w-0 flex-1"><p class="truncate font-bold text-slate-800">${esc(a.title)}</p><p class="truncate text-xs text-slate-500">${fmtDate(a.date)} · ${esc(lvl(a.level).name)} · ${esc(winners(a).map(p => bareName(p.n)).slice(0, 3).join(', '))}</p></div></a></div>`;
  }).join('')}</div>`;
}

/* ตัวกรองมาตรฐาน */
const F_LABEL = { year: 'ปีการศึกษา', sem: 'ภาคเรียน', target: 'ผู้ได้รับ', level: 'ระดับ', cat: 'ประเภท', tier: 'ผลรางวัล', cls: 'ระดับชั้น', group: 'กลุ่มสาระ/งาน', ver: 'สถานะ', files: 'ไฟล์แนบ' };
function filterFields(f, keys) {
  const o = {
    year: [['', 'ทุกปีการศึกษา'], ...years().map(y => [y, 'ปีการศึกษา ' + y])],
    sem: [['', 'ทุกภาคเรียน'], ['1', 'ภาคเรียนที่ 1'], ['2', 'ภาคเรียนที่ 2']],
    target: [['', 'ผู้ได้รับทั้งหมด'], ...Object.entries(TARGET).map(([k, v]) => [k, v[0]])],
    level: [['', 'ทุกระดับ'], ...(cfg().levels || []).map(x => [x.id, x.name])],
    cat: [['', 'ทุกประเภท'], ...(cfg().categories || []).map(x => [x.id, x.name])],
    tier: [['', 'ทุกผลรางวัล'], ...Object.entries(TIER).map(([k, v]) => [k, 'ระดับ' + v + (k <= 3 ? ` (${['ชนะเลิศ/ทอง', 'รองฯ 1/เงิน', 'รองฯ 2/ทองแดง'][k - 1]})` : '')])],
    cls: [['', 'ทุกระดับชั้น'], ...[1, 2, 3, 4, 5, 6].map(l => [l, 'ม.' + l])],
    group: [['', 'ทุกกลุ่มสาระ/งาน'], ...D.groups.map(g => [g.id, g.name])],
    ver: [['', 'ทุกสถานะ'], ['1', 'ตรวจสอบแล้ว'], ['0', 'รอตรวจสอบ']],
    files: [['', 'ทั้งมี/ไม่มีไฟล์'], ['1', 'มีไฟล์แนบ'], ['0', 'ยังไม่มีไฟล์']],
  };
  return keys.map(k => sel(k, o[k], f[k], `data-f="${k}" aria-label="${F_LABEL[k]}"`)).join('');
}
function bindFilters(root, f, onChange) {
  $$('[data-f]', root).forEach(el => el.addEventListener(el.tagName === 'INPUT' ? 'input' : 'change', () => { f[el.dataset.f] = el.value; onChange(); }));
}
const searchBox = (f, ph = 'ค้นหา ชื่อผลงาน ชื่อนักเรียน ชั้น หน่วยงาน...') => `<div class="relative min-w-[14rem] flex-1"><i class="fa-solid fa-magnifying-glass pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"></i><input data-f="q" class="inp pl-9" placeholder="${ph}" value="${esc(f.q || '')}"></div>`;

/* ---------- สถิติ ---------- */
function computeStats(list) {
  const st = { awards: list.length, wins: 0, stu: new Set(), tea: new Set(), files: 0, high: 0, tiers: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 }, byLevel: {}, byCat: {}, byMonth: Array(12).fill(0), byCls: Array(7).fill(0), byGroup: {}, pts: new Map(), coach: new Map(), cls: new Map() };
  for (const a of list) {
    st.files += a.files.length;
    if ((lvl(a.level).w || 0) >= 6) st.high++;
    st.byLevel[a.level] = (st.byLevel[a.level] || 0) + 1;
    st.byCat[a.category] = (st.byCat[a.category] || 0) + 1;
    const mo = +String(a.date || '').slice(5, 7); if (mo) st.byMonth[ACAD_MONTHS.indexOf(mo)]++;
    if (a.group_id) st.byGroup[a.group_id] = (st.byGroup[a.group_id] || 0) + 1;
    for (const p of a.people) {
      const k = pkey(p);
      if (p.role === 'c') { const c = st.coach.get(k) || { p, n: 0, pts: 0 }; c.n++; c.pts += lvl(a.level).w || 1; st.coach.set(k, c); continue; }
      st.wins++;
      const t = tierOf(a, p); st.tiers[t]++;
      // ชื่อที่พิมพ์เอง (k = x) นับเป็นนักเรียน/ครูตามประเภทผลงาน
      const isStu = p.k === 's' || (p.k === 'x' && a.target === 's'), isTea = p.k === 't' || (p.k === 'x' && a.target === 't');
      if (isStu) st.stu.add(k); else if (isTea) st.tea.add(k);
      const cl = classLevel(p.c); if (isStu && cl) st.byCls[cl]++;
      const e = st.pts.get(k) || { p, n: 0, pts: 0, t: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } }; e.n++; e.pts += ptsOf(a, p); e.t[t]++; e.p = p; e.stu = e.stu || isStu; e.tea = e.tea || isTea; st.pts.set(k, e);
      if (p.k === 's' && p.c) { const c = st.cls.get(p.c) || { c: p.c, n: 0, pts: 0 }; c.n++; c.pts += ptsOf(a, p); st.cls.set(p.c, c); }
    }
  }
  return st;
}
const rankStudents = st => [...st.pts.entries()].filter(([, v]) => v.stu).map(([k, v]) => ({ k, ...v })).sort((a, b) => b.pts - a.pts || b.n - a.n);
const personHref = k => `#/person?key=${encodeURIComponent(k)}`;
/** ลิงก์ไปแฟ้มสะสมผลงาน — ผู้ชมทั่วไปไม่มีลิงก์ (ต้องเข้าสู่ระบบ) */
const plink = k => `href="${personHref(k)}"`;
const kpi = (icon, label, val, color, sub = '') => `<div class="card relative overflow-hidden p-4 fade-in"><span class="absolute -right-3 -top-3 text-6xl opacity-[.07]" style="color:${color}"><i class="fa-solid ${icon}"></i></span>
  <span class="mb-2 flex h-10 w-10 items-center justify-center rounded-xl text-white shadow" style="background:${color}"><i class="fa-solid ${icon}"></i></span>
  <p class="text-xs font-bold text-slate-500">${label}</p><p class="text-2xl font-extrabold text-slate-800"><span data-count="${val}">0</span></p>${sub ? `<p class="text-[11px] text-slate-400">${sub}</p>` : ''}</div>`;
function medalTally(st) {
  return `<div class="grid grid-cols-5 gap-2">${[1, 2, 3, 4, 5].map(t => `<div class="flex flex-col items-center rounded-2xl bg-slate-50 p-2.5 text-center">${medal(t, '!h-11 !w-11 !text-lg float-y')}<p class="mt-1.5 text-lg font-extrabold text-slate-800" data-count="${st.tiers[t]}">0</p><p class="text-[10.5px] font-bold text-slate-500">${t === 5 ? 'เข้าร่วม/ผ่านเกณฑ์' : 'ระดับ' + TIER[t]}</p></div>`).join('')}</div>`;
}

/* ====================================================================
 * หน้าแรก / แดชบอร์ด
 * ==================================================================== */
VIEWS.home = {
  async render() {
    if (!D.me && !D.loaded) return this.landing();
    const u = D.me, c = cfg();
    S.dash = { year: S.dash.year ?? String(c.curYear || ''), sem: S.dash.sem ?? '', target: S.dash.target ?? '' };
    const hour = new Date().getHours(), hi = hour < 12 ? 'สวัสดีตอนเช้า' : hour < 17 ? 'สวัสดีตอนบ่าย' : 'สวัสดีตอนเย็น';
    const sparks = Array.from({ length: 14 }, (_, i) => `<span class="spark" style="left:${(i * 53) % 100}%;top:${(i * 37) % 100}%;width:${4 + (i % 3) * 3}px;height:${4 + (i % 3) * 3}px;animation-delay:${i * .25}s"></span>`).join('');
    // ผู้ชมทั่วไป: ส่วนหัวแบบโรงเรียน + ปุ่มเข้าสู่ระบบ (สำหรับครูที่จะบันทึกผลงาน)
    const hero = u ? `
        <div class="relative max-w-3xl">
          <p class="text-sm font-semibold text-white/85">${hi},</p>
          <h2 class="text-2xl font-extrabold leading-tight sm:text-3xl">${esc(u.full_name)}</h2>
          <p class="mt-1 text-sm text-white/85">${esc(c.systemTitle)} · ${esc(c.schoolName)}</p>
          <div class="mt-4 flex flex-wrap gap-2">${u.viewas ? '' : '<a href="#/new" class="btn btn-white"><i class="fa-solid fa-plus"></i> บันทึกผลงานใหม่</a>'}<a href="#/awards" class="btn btn-glass"><i class="fa-solid fa-magnifying-glass"></i> ค้นหาผลงาน</a><a href="#/hall" class="btn btn-glass"><i class="fa-solid fa-crown"></i> ทำเนียบเกียรติยศ</a></div>
        </div>` : `
        <div class="relative flex max-w-4xl flex-col items-center gap-4 text-center sm:flex-row sm:text-left">
          <div><p class="text-sm font-semibold text-white/85">${esc(c.schoolName)}</p>
            <h2 class="text-2xl font-extrabold leading-tight sm:text-3xl">${esc(c.systemTitle)}</h2>
            <p class="mt-1 text-sm text-white/85">ความภาคภูมิใจของนักเรียน ครู และโรงเรียน${c.curYear ? ` · ภาคเรียนที่ ${termLabel(c.curSem, c.curYear)}` : ''}</p>
            <div class="mt-4 flex flex-wrap justify-center gap-2 sm:justify-start"><a href="#/new" class="btn btn-white"><i class="fa-solid fa-plus"></i> บันทึกผลงาน</a><a href="#/awards" class="btn btn-glass"><i class="fa-solid fa-magnifying-glass"></i> ค้นหาผลงาน</a><a href="#/hall" class="btn btn-glass"><i class="fa-solid fa-crown"></i> ทำเนียบเกียรติยศ</a></div></div>
        </div>`;
    S.dash.recentN = S.dash.recentN || STEP;
    $('#view').innerHTML = `
      <section class="grad-hero relative mb-5 overflow-hidden rounded-[1.6rem] p-5 text-white shadow-xl sm:p-7 fade-in">${sparks}
        <i class="fa-solid fa-trophy float-y pointer-events-none absolute -bottom-6 right-4 text-[9rem] text-white/15 sm:right-10 sm:text-[12rem]"></i><div class="relative grid items-center gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,25rem)]">${hero}<div id="hero-slides"></div></div></section>
      ${u?.defaultPw ? `<a href="#/account" class="card mb-5 flex items-center gap-3 border-rose-200 bg-rose-50 p-3.5 fade-in"><span class="flex h-10 w-10 items-center justify-center rounded-xl bg-rose-500 text-white"><i class="fa-solid fa-key"></i></span><div class="flex-1"><p class="font-extrabold text-rose-900">ยังใช้รหัสผ่านเริ่มต้น (admin1234)</p><p class="text-xs text-rose-700">กดที่นี่เพื่อเปลี่ยนรหัสผ่านทันที — ใครรู้รหัสนี้จะแก้/ลบข้อมูลได้</p></div><i class="fa-solid fa-chevron-right text-rose-500"></i></a>` : ''}
      ${u?.isManager && D.pending ? `<a href="#/verify" class="card mb-5 flex items-center gap-3 border-amber-200 bg-amber-50 p-3.5 fade-in"><span class="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-400 text-white"><i class="fa-solid fa-list-check"></i></span><div class="flex-1"><p class="font-extrabold text-amber-900">มีผลงานรอตรวจสอบ ${nf(D.pending)} รายการ</p><p class="text-xs text-amber-700">กดเพื่อไปหน้าตรวจสอบผลงาน</p></div><i class="fa-solid fa-chevron-right text-amber-500"></i></a>` : ''}
      <div class="card mb-5 flex flex-wrap items-center gap-2 p-3 sm:p-4 fade-in" id="dash-f">
        <span class="mr-1 flex items-center gap-2 text-sm font-bold text-slate-600"><i class="fa-solid fa-filter text-primary"></i> แสดงข้อมูล</span>${filterFields(S.dash, ['year', 'sem', 'target'])}
        <span class="ml-auto text-xs text-slate-400"><i class="fa-solid fa-bolt text-amber-400"></i> อัปเดตล่าสุด ${lastPull ? ago(new Date(lastPull).toISOString()) : '-'}</span></div>
      <div id="dash-body"></div>
      <div class="card mt-5 p-4 sm:p-5 fade-in"><h3 class="mb-4 font-extrabold text-slate-800"><i class="fa-solid fa-grip text-primary"></i> เมนูทั้งหมด</h3><div class="grid grid-cols-4 gap-x-2 gap-y-5 sm:grid-cols-6 lg:grid-cols-9 xl:grid-cols-12">${menuTiles(false)}</div></div>`;
    bindFilters($('#dash-f'), S.dash, () => { S.dash.highN = STEP; S.dash.recentN = STEP; this.body(); });
    $('#view').onclick = e => {
      const m = e.target.closest('[data-more]'), l = e.target.closest('[data-less]');
      if (!m && !l) return;
      const key = (m || l).dataset.more || (m || l).dataset.less, n = key === 'recent' ? 'recentN' : 'highN';
      S.dash[n] = m ? (S.dash[n] || STEP) + STEP : STEP;
      key === 'recent' ? this.recent() : this.high();
      if (l) $(key === 'recent' ? '#dash-recent' : '#dash-high')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
    paintBadges();
    this.slides();
    this.body();
  },
  /** สไลด์ผลงานเด่นในแถบหัว: ที่ปักหมุดก่อน แล้วผลงานระดับภาคขึ้นไปที่มีรูป (ล่าสุด 8 รายการ) เปลี่ยนทุก 5 วินาที */
  slides() {
    const box = $('#hero-slides'); if (!box) return;
    clearInterval(S.slideT);
    const list = D.list.filter(a => coverOf(a) && (a.pinned || (lvl(a.level).w || 0) >= 5))
      .sort((a, b) => (b.pinned || 0) - (a.pinned || 0) || (b.date || '').localeCompare(a.date || '')).slice(0, 8);
    if (!list.length) { box.remove(); return; }
    box.innerHTML = `<div class="hs-box relative aspect-[16/9] lg:aspect-[4/3] overflow-hidden rounded-2xl border-4 border-white/60 bg-white/10 shadow-2xl">
      ${list.map((a, i) => `<a href="#/view?id=${a.id}" class="hs-slide ${i ? '' : 'on'}"><img src="${fileUrl(coverOf(a), 1)}" alt="" ${i ? 'loading="lazy"' : ''}>
        <div class="hs-cap"><div class="flex flex-wrap gap-1"><span class="badge text-white" style="background:${lvl(a.level).color}">${esc(lvl(a.level).name)}</span>${a.pinned ? '<span class="badge bg-amber-400 text-amber-950"><i class="fa-solid fa-thumbtack"></i> ปักหมุด</span>' : ''}</div>
        <p class="mt-1 line-2 text-sm font-extrabold leading-snug">${esc(a.title)}</p><p class="truncate text-xs text-white/80">${esc(winners(a).map(p => bareName(p.n)).slice(0, 3).join(', ') || cfg().schoolName || '')}</p></div></a>`).join('')}
      ${list.length > 1 ? `<div class="absolute right-2 top-2 z-10 flex gap-1">${list.map((a, i) => `<button data-hs="${i}" class="hs-dot ${i ? '' : 'on'}" aria-label="ผลงานที่ ${i + 1}"></button>`).join('')}</div>` : ''}</div>`;
    let i = 0;
    const go = n => { i = (n + list.length) % list.length; $$('.hs-slide', box).forEach((x, k) => x.classList.toggle('on', k === i)); $$('.hs-dot', box).forEach((x, k) => x.classList.toggle('on', k === i)); };
    box.onclick = e => { const d = e.target.closest('[data-hs]'); if (d) { e.preventDefault(); e.stopPropagation(); go(+d.dataset.hs); } };
    if (list.length > 1) S.slideT = setInterval(() => { if (!document.body.contains(box)) return clearInterval(S.slideT); if (!box.matches(':hover')) go(i + 1); }, 5000);
  },
  /** ผลงานล่าสุด (ท้ายหน้าแรก ตามตัวกรองแดชบอร์ด): ที่ปักหมุดก่อน (ปักล่าสุดอยู่บน) แล้วตามวันที่ */
  recent() {
    const box = $('#dash-recent'); if (!box) return;
    const src = this._list || [], pinned = src.filter(a => a.pinned).sort((a, b) => b.pinned - a.pinned);
    const list = pinned.concat(src.filter(a => !a.pinned)), n = S.dash.recentN || STEP;
    box.innerHTML = !list.length ? '' : `<div class="mb-3 flex flex-wrap items-center justify-between gap-2"><h3 class="font-extrabold text-slate-800"><i class="fa-solid fa-clock-rotate-left text-primary"></i> ผลงานล่าสุด${pinned.length ? ` <span class="badge bg-amber-100 text-amber-800"><i class="fa-solid fa-thumbtack"></i> ปักหมุด ${pinned.length}</span>` : ''}</h3>
        <div class="flex items-center gap-3">${canPin() ? '<span class="hidden text-xs text-slate-400 sm:inline"><i class="fa-solid fa-thumbtack"></i> กดหมุดบนการ์ดเพื่อปักไว้บนสุด</span>' : ''}<a href="#/awards" class="text-xs font-bold text-primary">ดูทั้งหมด →</a></div></div>
      <div class="${GRID6}">${list.slice(0, n).map(awardCard).join('')}</div>${moreBar('recent', n, list.length)}`;
  },
  /** ผลงานเด่นระดับภาคขึ้นไป (ตามตัวกรอง) ทีละ 6 */
  high() {
    const box = $('#dash-high'); if (!box) return;
    const list = this._high || [], n = S.dash.highN || STEP;
    box.innerHTML = !list.length ? '' : `<h3 class="mb-3 font-extrabold text-slate-800"><i class="fa-solid fa-star text-amber-500"></i> ผลงานเด่นระดับภาคขึ้นไป <span class="text-sm font-semibold text-slate-400">(${nf(list.length)} รายการ)</span></h3>
      <div class="${GRID6}">${list.slice(0, n).map(awardCard).join('')}</div>${moreBar('high', n, list.length)}`;
  },
  body() {
    const f = S.dash, list = filterAwards(D.list, f), st = computeStats(list), c = cfg();
    if (!D.list.length) { $('#dash-body').innerHTML = empty('fa-trophy', 'ยังไม่มีผลงานในระบบ', 'เริ่มบันทึกเกียรติบัตรและผลงานรางวัลชิ้นแรกได้เลย', !D.me || D.me.viewas ? '' : '<a href="#/new" class="btn btn-primary"><i class="fa-solid fa-plus"></i> บันทึกผลงาน</a>'); return; }
    const ranked = rankStudents(st).slice(0, 5), coachTop = [...st.coach.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, 5);
    this._high = list.filter(a => (lvl(a.level).w || 0) >= 5).sort((a, b) => (lvl(b.level).w - lvl(a.level).w) || a._tier - b._tier || (b.date || '').localeCompare(a.date || ''));
    const prefix = f.year ? `ปีการศึกษา ${f.year}${f.sem ? ' ภาคเรียนที่ ' + f.sem : ''}` : 'ทุกปีการศึกษา';
    $('#dash-body').innerHTML = `
      <div class="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        ${kpi('fa-trophy', 'ผลงาน / รายการ', st.awards, '#059669', prefix)}${kpi('fa-award', 'รางวัล (คน-ครั้ง)', st.wins, '#d97706', 'นับทุกคนที่ได้รับ')}
        ${kpi('fa-user-graduate', 'นักเรียนที่ได้รับรางวัล', st.stu.size, '#0284c7', 'คน (ไม่นับซ้ำ)')}${kpi('fa-chalkboard-user', 'ครูที่ได้รับรางวัล', st.tea.size, '#7c3aed', 'คน (ไม่นับซ้ำ)')}
        ${kpi('fa-images', 'เกียรติบัตร / ไฟล์แนบ', st.files, '#db2777', 'ใบ')}${kpi('fa-flag', 'ระดับชาติขึ้นไป', st.high, '#dc2626', 'รายการ')}</div>
      <div class="mt-4 grid gap-4 lg:grid-cols-5">
        <div class="card p-4 sm:p-5 lg:col-span-2"><h3 class="mb-3 font-extrabold text-slate-800"><i class="fa-solid fa-medal text-amber-500"></i> ตารางเหรียญรางวัล</h3>${medalTally(st)}
          <p class="mt-3 text-[11px] text-slate-400">ทอง = ชนะเลิศ/เหรียญทอง · เงิน = รองชนะเลิศอันดับ 1/เหรียญเงิน · ทองแดง = รองชนะเลิศอันดับ 2/เหรียญทองแดง</p></div>
        <div class="card p-4 sm:p-5 lg:col-span-3"><h3 class="font-extrabold text-slate-800"><i class="fa-solid fa-layer-group text-primary"></i> ผลงานแยกตามระดับ</h3><p class="mb-2 text-xs text-slate-500">กดที่แท่งเพื่อดูรายการ</p><div class="h-64"><canvas id="ch-level"></canvas></div></div></div>
      <div class="mt-4 grid gap-4 lg:grid-cols-2">
        <div class="card p-4 sm:p-5"><h3 class="mb-2 font-extrabold text-slate-800"><i class="fa-solid fa-shapes text-primary"></i> ผลงานแยกตามประเภท</h3><div class="h-72"><canvas id="ch-cat"></canvas></div></div>
        <div class="card p-4 sm:p-5"><h3 class="mb-2 font-extrabold text-slate-800"><i class="fa-solid fa-calendar-days text-primary"></i> จำนวนผลงานรายเดือน (ตามปีการศึกษา)</h3><div class="h-72"><canvas id="ch-month"></canvas></div></div>
        <div class="card p-4 sm:p-5"><h3 class="mb-2 font-extrabold text-slate-800"><i class="fa-solid fa-people-group text-primary"></i> รางวัลของนักเรียนแยกตามระดับชั้น</h3><div class="h-64"><canvas id="ch-cls"></canvas></div></div>
        <div class="card p-4 sm:p-5"><h3 class="mb-2 font-extrabold text-slate-800"><i class="fa-solid fa-chart-line text-primary"></i> เปรียบเทียบแต่ละปีการศึกษา</h3><div class="h-64"><canvas id="ch-year"></canvas></div></div></div>
      <div class="mt-4 grid gap-4 lg:grid-cols-2">
        <div class="card p-4 sm:p-5"><div class="mb-3 flex items-center justify-between"><h3 class="font-extrabold text-slate-800"><i class="fa-solid fa-crown text-amber-500"></i> นักเรียนคะแนนเกียรติยศสูงสุด</h3><a href="#/hall" class="text-xs font-bold text-primary">ดูทั้งหมด →</a></div>
          ${ranked.length ? ranked.map((x, i) => `<a ${plink(x.k)} class="flex items-center gap-3 rounded-xl px-2 py-2 hover:bg-slate-50"><span class="w-6 text-center text-sm font-extrabold ${i < 3 ? 'text-amber-500' : 'text-slate-400'}">${i < 3 ? '<i class="fa-solid fa-crown"></i>' : i + 1}</span><span class="flex h-9 w-9 items-center justify-center rounded-full text-sm font-bold text-white" style="background:${avColor(x.p.n)}">${esc(initial(x.p.n))}</span><div class="min-w-0 flex-1"><p class="truncate text-sm font-bold text-slate-800">${esc(x.p.n)}</p><p class="text-xs text-slate-500">${esc(x.p.c || '')} · ${x.n} รางวัล</p></div><span class="badge tb1">${nf(x.pts)} คะแนน</span></a>`).join('') : '<p class="py-6 text-center text-sm text-slate-400">ยังไม่มีข้อมูล</p>'}</div>
        <div class="card p-4 sm:p-5"><h3 class="mb-3 font-extrabold text-slate-800"><i class="fa-solid fa-person-chalkboard text-primary"></i> ครูผู้ฝึกสอน / ควบคุมมากที่สุด</h3>
          ${coachTop.length ? coachTop.map(([k, x], i) => `<a ${plink(k)} class="flex items-center gap-3 rounded-xl px-2 py-2 hover:bg-slate-50"><span class="w-6 text-center text-sm font-extrabold text-slate-400">${i + 1}</span><span class="flex h-9 w-9 items-center justify-center rounded-full text-sm font-bold text-white" style="background:${avColor(x.p.n)}">${esc(initial(x.p.n))}</span><div class="min-w-0 flex-1"><p class="truncate text-sm font-bold text-slate-800">${esc(x.p.n)}</p></div><span class="badge bg-primary-light text-primary">${x.n} รายการ</span></a>`).join('') : '<p class="py-6 text-center text-sm text-slate-400">ยังไม่มีข้อมูลครูผู้ฝึกสอน</p>'}</div></div>
      <section id="dash-high" class="mt-5"></section>
      <section id="dash-recent" class="mt-5"></section>`;
    this._list = list;
    this.high();
    this.recent();
    countUp($('#dash-body'));
    this.charts(st, list);
  },
  async charts(st) {
    const L = cfg().levels || [], C = (cfg().categories || []).filter(x => st.byCat[x.id]);
    const grid = { color: '#f1f5f9' };
    try {
      await chart('ch-level', { type: 'bar', data: { labels: L.map(l => l.name.replace('ระดับ', '')), datasets: [{ data: L.map(l => st.byLevel[l.id] || 0), backgroundColor: L.map(l => l.color), borderRadius: 8 }] },
        options: { indexAxis: 'y', maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { x: { grid, ticks: { precision: 0 } }, y: { grid: { display: false } } },
          onClick: (e, el) => { if (el[0]) { S.af = { ...S.dash, level: L[el[0].index].id }; location.hash = '#/awards'; } } } });
      chart('ch-cat', { type: 'doughnut', data: { labels: C.map(x => `${x.name} (${nf(st.byCat[x.id])})`), datasets: [{ data: C.map(x => st.byCat[x.id]), backgroundColor: C.map(x => x.color), borderWidth: 2 }] },
        options: { maintainAspectRatio: false, cutout: '58%', plugins: { legend: { position: 'right', labels: { boxWidth: 12, font: { size: 11 } } } } } });
      chart('ch-month', { type: 'bar', data: { labels: ACAD_MONTHS.map(m => TH_M[m - 1]), datasets: [{ data: st.byMonth, backgroundColor: primary(), borderRadius: 6 }] },
        options: { maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { grid, ticks: { precision: 0 } }, x: { grid: { display: false } } } } });
      chart('ch-cls', { type: 'bar', data: { labels: [1, 2, 3, 4, 5, 6].map(l => 'ม.' + l), datasets: [{ data: st.byCls.slice(1), backgroundColor: ['#0ea5e9', '#06b6d4', '#14b8a6', '#8b5cf6', '#a855f7', '#d946ef'], borderRadius: 8 }] },
        options: { maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { grid, ticks: { precision: 0 } }, x: { grid: { display: false } } } } });
      const ys = years().slice().reverse(), byY = y => filterAwards(D.list, { ...S.dash, year: y });
      chart('ch-year', { type: 'line', data: { labels: ys.map(y => 'ปี ' + y), datasets: [
        { label: 'ผลงาน (รายการ)', data: ys.map(y => byY(y).length), borderColor: primary(), backgroundColor: primary() + '33', fill: true, tension: .35 },
        { label: 'รางวัลระดับทอง', data: ys.map(y => computeStats(byY(y)).tiers[1]), borderColor: '#f59e0b', tension: .35 }] },
        options: { maintainAspectRatio: false, plugins: { legend: { labels: { boxWidth: 12 } } }, scales: { y: { grid, beginAtZero: true, ticks: { precision: 0 } }, x: { grid: { display: false } } } } });
    } catch (e) { console.warn(e); }
  },
  /** หน้าแรกก่อนเข้าสู่ระบบ */
  landing() {
    const c = cfg(), sm = S.pub?.summary;
    const feat = (icon, color, t, d) => `<div class="card p-5 fade-in"><span class="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl text-xl text-white shadow-lg" style="background:${color}"><i class="fa-solid ${icon}"></i></span><p class="font-extrabold text-slate-800">${t}</p><p class="mt-1 text-sm text-slate-500">${d}</p></div>`;
    const L = (c.levels || []).filter(l => sm?.levels?.[l.id]), maxL = Math.max(1, ...L.map(l => sm.levels[l.id]));
    $('#view').innerHTML = `
      <section class="hero-bg card relative mb-6 overflow-hidden fade-in">
        <div class="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full opacity-40 blur-3xl" style="background:var(--primary-soft)"></div>
        <i class="fa-solid fa-trophy pointer-events-none absolute -bottom-8 right-6 hidden text-[11rem] text-amber-200/60 lg:block"></i>
        <div class="relative flex flex-col items-center gap-6 px-5 py-9 text-center sm:flex-row sm:px-10 sm:py-12 sm:text-left">
          <img src="assets/school_logo.png" class="logo-float h-36 w-auto shrink-0 object-contain sm:h-44" alt="ตราโรงเรียน">
          <div class="min-w-0 flex-1"><div class="mb-2 flex flex-wrap justify-center gap-1.5 sm:justify-start"><span class="badge" style="background:var(--primary-light);color:var(--primary-hover)"><i class="fa-solid fa-star"></i> กลุ่มบริหารวิชาการ</span>${c.curYear ? `<span class="badge border border-amber-200 bg-amber-50 text-amber-800"><i class="fa-solid fa-calendar-days"></i> ภาคเรียนที่ ${termLabel(c.curSem, c.curYear)}</span>` : ''}</div>
            <h2 class="text-2xl font-extrabold leading-snug sm:text-4xl"><span class="grad-text">${esc(c.systemTitle || 'ระบบบันทึกเกียรติบัตรและผลงานรางวัล')}</span></h2>
            <p class="mt-1 text-base font-bold text-slate-600 sm:text-lg">${esc(c.schoolName || '')}</p>
            <p class="mt-2 text-sm text-slate-500">เก็บเกียรติบัตร ผลงาน และรางวัลของนักเรียน ครู และโรงเรียนไว้ในที่เดียว ค้นหาง่าย สรุปผลอัตโนมัติ พิมพ์แฟ้มสะสมผลงานได้ทันที</p>
            <div class="mt-5 flex flex-wrap justify-center gap-2 sm:justify-start"><button onclick="App.login()" class="btn btn-primary !px-6 !py-3 !text-base"><i class="fa-solid fa-right-to-bracket"></i> เข้าสู่ระบบ</button></div></div>
        </div></section>
      ${sm ? `<div class="grid grid-cols-2 gap-3 lg:grid-cols-4">${kpi('fa-trophy', 'ผลงานทั้งหมด', sm.awards, '#059669', 'รายการ')}${kpi('fa-user-graduate', 'นักเรียนที่ได้รับรางวัล', sm.students, '#0284c7', 'คน')}${kpi('fa-chalkboard-user', 'ครูและบุคลากร', sm.teachers, '#7c3aed', 'คน')}${kpi('fa-images', 'เกียรติบัตรในคลัง', sm.files, '#db2777', 'ใบ')}</div>
        ${L.length ? `<div class="card mt-4 p-5 fade-in"><h3 class="mb-3 font-extrabold text-slate-800"><i class="fa-solid fa-layer-group text-primary"></i> ผลงานแยกตามระดับ</h3>${L.map(l => `<div class="mb-2 flex items-center gap-3"><span class="w-40 shrink-0 truncate text-sm font-semibold text-slate-600 sm:w-56">${esc(l.name)}</span><div class="h-3 flex-1 overflow-hidden rounded-full bg-slate-100"><div class="h-full rounded-full" style="width:${sm.levels[l.id] / maxL * 100}%;background:${l.color}"></div></div><span class="w-10 text-right text-sm font-extrabold text-slate-700">${nf(sm.levels[l.id])}</span></div>`).join('')}</div>` : ''}` : ''}
      <div class="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        ${feat('fa-cloud-arrow-up', '#059669', 'แนบเกียรติบัตรได้ทีละหลายใบ', 'ลากวางรูปหรือ PDF ได้พร้อมกัน ระบบย่อขนาดให้อัตโนมัติ และจับคู่กับรายชื่อได้')}
        ${feat('fa-users', '#0284c7', 'บันทึกรายคน หรือทั้งรายการ', 'เลือกนักเรียนจากรายชื่อ ทั้งห้อง หรือวางรายชื่อจาก Excel ได้ทันที')}
        ${feat('fa-chart-pie', '#d97706', 'แดชบอร์ดและรายงานอัตโนมัติ', 'สรุปตามภาคเรียน/ปีการศึกษา ระดับ ประเภท ระดับชั้น พร้อมพิมพ์และส่งออก')}
        ${feat('fa-id-card-clip', '#7c3aed', 'แฟ้มสะสมผลงานรายบุคคล', 'ดูประวัติรางวัลของนักเรียนแต่ละคน และพิมพ์เป็นแฟ้มสะสมผลงาน (Portfolio)')}</div>`;
    countUp($('#view'));
  },
};

/* ====================================================================
 * ค้นหาผลงาน / ผลงานของฉัน
 * ==================================================================== */
function listPage({ title, icon, sub, stateKey, base }) {
  const f = S[stateKey] = S[stateKey] || { year: '', sort: 'new', mode: 'card', n: 24 };
  Object.assign(f, Object.fromEntries(Object.entries(S.params).filter(([k]) => k in F_LABEL || k === 'q')));
  $('#view').innerHTML = pageHead(icon, title, sub, `${D.me ? '<button class="btn btn-ghost btn-sm" data-csv><i class="fa-solid fa-file-csv text-emerald-600"></i> ส่งออก CSV</button>' : ''}`) + `
    <div class="card mb-4 p-3 sm:p-4 fade-in" id="lf"><div class="flex flex-wrap gap-2">${searchBox(f)}</div>
      <div class="mt-2 flex flex-wrap items-center gap-2">${filterFields(f, ['year', 'sem', 'target', 'level', 'cat', 'tier', 'cls', 'group', 'ver', 'files'])}
        <button class="btn btn-ghost btn-sm" data-clear><i class="fa-solid fa-eraser"></i> ล้างตัวกรอง</button></div></div>
    <div class="mb-3 flex flex-wrap items-center gap-2"><p id="lf-count" class="text-sm font-bold text-slate-600"></p>
      <div class="ml-auto flex flex-wrap gap-2">${sel('sort', [['new', 'ล่าสุดก่อน'], ['old', 'เก่าก่อน'], ['level', 'ระดับสูงก่อน'], ['title', 'ชื่อผลงาน ก-ฮ']], f.sort, 'data-f="sort"')}
      <div class="tabs" id="lf-mode">${[['card', 'fa-grip', 'การ์ด'], ['table', 'fa-table-list', 'ตาราง'], ['timeline', 'fa-timeline', 'ไทม์ไลน์']].map(([k, i, t]) => `<button data-mode="${k}" class="${f.mode === k ? 'on' : ''}"><i class="fa-solid ${i}"></i> <span class="hidden sm:inline">${t}</span></button>`).join('')}</div></div></div>
    <div id="lf-out"></div>`;
  const out = () => {
    let list = filterAwards(base(), f);
    if (f.sort === 'old') list = list.slice().reverse();
    if (f.sort === 'level') list = list.slice().sort((a, b) => (lvl(b.level).w - lvl(a.level).w) || a._tier - b._tier);
    if (f.sort === 'title') list = list.slice().sort((a, b) => a.title.localeCompare(b.title, 'th'));
    S.lastList = list;
    $('#lf-count').innerHTML = `<i class="fa-solid fa-list text-primary"></i> พบ ${nf(list.length)} รายการ · ผู้ได้รับรางวัล ${nf(list.reduce((s, a) => s + winners(a).length, 0))} คน-ครั้ง`;
    if (!list.length) { $('#lf-out').innerHTML = empty('fa-magnifying-glass', 'ไม่พบผลงานตามเงื่อนไข', 'ลองเปลี่ยนคำค้นหาหรือล้างตัวกรอง'); return; }
    const show = list.slice(0, f.n);
    $('#lf-out').innerHTML = (f.mode === 'table' ? awardTable(show) : f.mode === 'timeline' ? awardTimeline(show) : `<div class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">${show.map(awardCard).join('')}</div>`)
      + (list.length > f.n ? `<div class="mt-5 text-center"><button class="btn btn-soft" data-more><i class="fa-solid fa-angles-down"></i> แสดงเพิ่ม (${nf(list.length - f.n)} รายการ)</button></div>` : '');
  };
  let t;
  bindFilters($('#view'), f, () => { f.n = 24; clearTimeout(t); t = setTimeout(out, 120); });
  $('#view').onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.mode) { f.mode = b.dataset.mode; $$('#lf-mode button').forEach(x => x.classList.toggle('on', x === b)); out(); }
    if (b.matches('[data-more]')) { f.n += 48; out(); }
    if (b.matches('[data-clear]')) { Object.keys(F_LABEL).concat('q').forEach(k => { f[k] = ''; }); listPage({ title, icon, sub, stateKey, base }); }
    if (b.matches('[data-csv]')) exportCSV(S.lastList || [], 'ผลงาน');
  };
  out();
}
VIEWS.awards = { render() { listPage({ title: 'ค้นหาผลงาน', icon: 'fa-magnifying-glass', sub: 'เกียรติบัตร ผลงาน และรางวัลทั้งหมดของโรงเรียน', stateKey: 'af', base: () => D.list }); } };
VIEWS.mine = { render() { listPage({ title: 'ผลงานของฉัน', icon: 'fa-user-check', sub: 'ผลงานที่ฉันบันทึก รางวัลที่ฉันได้รับ และที่ฉันเป็นครูผู้ฝึกสอน', stateKey: 'mf', base: () => D.list.filter(isMine) }); } };

/** CSV: 1 แถวต่อผู้ได้รับรางวัล 1 คน (ผลงานโรงเรียนที่ไม่มีรายชื่อ = 1 แถว) */
function exportCSV(list, name) {
  const rows = [['ปีการศึกษา', 'ภาคเรียน', 'วันที่', 'ชื่อผลงาน/รายการ', 'ระดับ', 'ประเภท', 'หน่วยงานที่จัด', 'สถานที่', 'ผู้ได้รับ', 'ชื่อ-สกุล', 'ชั้น', 'บทบาท', 'ผลรางวัล', 'กลุ่มสาระ/งาน', 'ครูผู้ฝึกสอน', 'จำนวนไฟล์', 'สถานะ', 'ผู้บันทึก']];
  for (const a of list) {
    const base = [a.year, a.sem, a.date, a.title, lvl(a.level).name, cat(a.category).name, a.organizer, a.venue], coach = coaches(a).map(p => p.n).join(', ');
    const tail = p => [grp(a.group_id)?.name || '', coach, a.files.length, a.verified ? 'ตรวจสอบแล้ว' : 'รอตรวจสอบ', a.created_name];
    const w = winners(a);
    if (!w.length) rows.push([...base, TARGET[a.target][0], cfg().schoolName, '', 'ผู้ได้รับรางวัล', res(a.result)?.name || '', ...tail()]);
    for (const p of w) rows.push([...base, p.k === 's' ? 'นักเรียน' : p.k === 't' ? 'ครู/บุคลากร' : 'บุคคลอื่น', p.n, p.c || '', 'ผู้ได้รับรางวัล', resOf(a, p)?.name || '', ...tail(p)]);
  }
  downloadCSV(`${name}-${todayISO()}.csv`, rows);
}

/* ====================================================================
 * รายละเอียดผลงาน
 * ==================================================================== */
const fileItems = (a, files) => files.map(f => ({ ...f, title: a.title, sub: (a.people.find(p => p.f?.includes(f.id))?.n || f.cap || f.n || ''), award: a.id }));
VIEWS.view = {
  render({ id }) {
    const a = D.awards.get(id);
    if (!a || a.deleted) { $('#view').innerHTML = empty('fa-circle-question', 'ไม่พบผลงานนี้', 'อาจถูกลบไปแล้ว', '<a href="#/awards" class="btn btn-primary">กลับไปหน้าค้นหา</a>'); return; }
    const l = lvl(a.level), cv = coverOf(a), w = winners(a), co = coaches(a), ed = canEdit(a);
    const imgs = a.files.filter(isImg), docs = a.files.filter(f => !isImg(f)), items = fileItems(a, a.files);
    const g = grp(a.group_id), rec = `${esc(a.created_name || '-')} · ${fmtDT(a.created_at)}${a.updated_at !== a.created_at ? `<br><span class="text-xs text-slate-400">แก้ไขล่าสุด ${esc(a.updated_name || '')} ${fmtDT(a.updated_at)}</span>` : ''}`;
    const info = (icon, k, v) => v ? `<div class="flex gap-3 py-2"><span class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary-light text-primary"><i class="fa-solid ${icon} text-sm"></i></span><div class="min-w-0"><p class="text-[11px] font-bold text-slate-400">${k}</p><p class="text-sm font-semibold text-slate-700">${v}</p></div></div>` : '';
    $('#view').innerHTML = `
      <div class="mb-3 flex flex-wrap items-center gap-2 fade-in"><button class="btn btn-ghost btn-sm" onclick="history.length > 1 ? history.back() : location.hash='#/awards'"><i class="fa-solid fa-arrow-left"></i> ย้อนกลับ</button>
        <div class="ml-auto flex flex-wrap gap-2">
          ${D.me?.isManager && !D.me.viewas ? `<button class="btn ${a.verified ? 'btn-ghost' : 'btn-gold'} btn-sm" data-act="verify"><i class="fa-solid ${a.verified ? 'fa-rotate-left' : 'fa-circle-check'}"></i> ${a.verified ? 'ยกเลิกการตรวจสอบ' : 'ยืนยันตรวจสอบแล้ว'}</button>` : ''}
          ${canPin() ? `<button class="btn ${a.pinned ? 'btn-gold' : 'btn-ghost'} btn-sm" data-act="pin"><i class="fa-solid fa-thumbtack"></i> ${a.pinned ? 'เลิกปักหมุด' : 'ปักหมุด'}</button>` : ''}
          <button class="btn btn-ghost btn-sm" data-act="link"><i class="fa-solid fa-link"></i> คัดลอกลิงก์</button>
          <button class="btn btn-ghost btn-sm" data-act="print"><i class="fa-solid fa-print"></i> พิมพ์</button>
          ${D.me?.viewas ? '' : `<a class="btn btn-ghost btn-sm" href="#/new?copy=${a.id}"><i class="fa-solid fa-copy"></i> คัดลอกเป็นรายการใหม่</a>`}
          ${ed ? `<a class="btn btn-soft btn-sm" href="#/edit?id=${a.id}"><i class="fa-solid fa-pen"></i> แก้ไข</a><button class="btn btn-danger btn-sm" data-act="del"><i class="fa-solid fa-trash"></i> ลบ</button>` : ''}</div></div>
      <section class="relative mb-5 overflow-hidden rounded-[1.6rem] text-white shadow-xl fade-in" style="background:linear-gradient(135deg,#0f172a,${l.color})">
        ${cv ? `<img src="${fileUrl(cv, 1)}" class="absolute inset-0 h-full w-full scale-110 object-cover opacity-25 blur-md" alt="">` : ''}
        <div class="relative flex flex-col gap-5 p-5 sm:flex-row sm:items-center sm:p-7">
          ${cv ? `<button data-lb="${a.files.indexOf(a.files.find(f => f.id === cv))}" class="shrink-0 overflow-hidden rounded-2xl border-4 border-white/70 shadow-2xl transition hover:scale-[1.02] sm:w-72"><img src="${fileUrl(cv, 1)}" class="aspect-[4/3] w-full object-cover" alt=""></button>` : `<span class="flex h-24 w-24 shrink-0 items-center justify-center rounded-3xl bg-white/15 text-5xl"><i class="fa-solid ${cat(a.category).icon}"></i></span>`}
          <div class="min-w-0 flex-1"><div class="mb-2 flex flex-wrap gap-1.5"><span class="badge bg-white/20 text-white"><i class="fa-solid fa-layer-group"></i>${esc(l.name)}</span><span class="badge bg-white/20 text-white"><i class="fa-solid ${cat(a.category).icon}"></i>${esc(cat(a.category).name)}</span><span class="badge bg-white/20 text-white"><i class="fa-solid ${TARGET[a.target][1]}"></i>${TARGET[a.target][0]}</span>
            ${a.verified ? `<span class="badge bg-emerald-400 text-emerald-950"><i class="fa-solid fa-circle-check"></i>ตรวจสอบแล้ว${a.verified_by ? ' โดย ' + esc(a.verified_by) : ''}</span>` : '<span class="badge bg-amber-300 text-amber-950"><i class="fa-solid fa-hourglass-half"></i>รอตรวจสอบ</span>'}</div>
            <h2 class="text-2xl font-extrabold leading-snug sm:text-3xl">${esc(a.title)}</h2>
            ${a.result ? `<p class="mt-2 flex items-center gap-2 text-lg font-bold">${medal(res(a.result)?.tier || 5)} ${esc(res(a.result)?.name || '')}</p>` : ''}
            <p class="mt-2 text-sm text-white/80"><i class="fa-solid fa-calendar-day"></i> ${fmtDate(a.date, true)} · ภาคเรียนที่ ${termLabel(a.sem, a.year)}</p></div></div></section>
      <div class="grid gap-5 lg:grid-cols-3">
        <div class="space-y-5 lg:col-span-2">
          ${w.length ? `<div class="card overflow-hidden fade-in"><div class="flex items-center justify-between border-b border-slate-100 px-4 py-3"><h3 class="font-extrabold text-slate-800"><i class="fa-solid fa-award text-amber-500"></i> ผู้ได้รับรางวัล (${w.length})</h3></div>
            <div class="divide-y divide-slate-100">${w.map(p => { const pf = a.files.filter(f => p.f?.includes(f.id)); return `<div class="flex flex-wrap items-center gap-3 px-4 py-2.5">
              <span class="flex h-10 w-10 shrink-0 items-center justify-center rounded-full font-bold text-white" style="background:${avColor(p.n)}">${esc(initial(p.n))}</span>
              <a ${plink(pkey(p))} class="min-w-0 flex-1 hover:underline"><p class="truncate font-bold text-slate-800">${esc(p.n)}</p><p class="text-xs text-slate-500">${p.k === 's' ? 'นักเรียน' : p.k === 't' ? 'ครู/บุคลากร' : 'บุคคลอื่น'}${p.c ? ' · ' + esc(p.c) : ''}${p.note ? ' · ' + esc(p.note) : ''}</p></a>
              ${resBadge(a, p)}<div class="flex gap-1">${pf.map(f => `<button data-lb="${a.files.indexOf(f)}" class="h-10 w-12 overflow-hidden rounded-lg border border-slate-200">${isImg(f) ? `<img src="${fileUrl(f.id, 1)}" class="h-full w-full object-cover" loading="lazy" alt="">` : '<span class="flex h-full items-center justify-center bg-rose-50 text-rose-500"><i class="fa-solid fa-file-pdf"></i></span>'}</button>`).join('')}</div></div>`; }).join('')}</div></div>` : ''}
          <div class="card p-4 sm:p-5 fade-in"><h3 class="mb-3 font-extrabold text-slate-800"><i class="fa-solid fa-images text-primary"></i> เกียรติบัตรและไฟล์แนบ (${a.files.length})</h3>
            ${imgs.length ? `<div class="masonry !columns-2 sm:!columns-3">${imgs.map(f => `<a href="javascript:void 0" data-lb="${a.files.indexOf(f)}"><img src="${fileUrl(f.id, 1)}" loading="lazy" alt=""><span class="cap">${esc(items[a.files.indexOf(f)].sub)}</span></a>`).join('')}</div>` : ''}
            ${docs.length ? `<div class="mt-2 grid gap-2 sm:grid-cols-2">${docs.map(f => `<button data-lb="${a.files.indexOf(f)}" class="flex items-center gap-3 rounded-xl border border-slate-200 p-3 text-left hover:bg-slate-50"><i class="fa-solid fa-file-pdf text-2xl text-rose-500"></i><div class="min-w-0"><p class="truncate text-sm font-bold">${esc(f.n)}</p><p class="text-xs text-slate-400">${fmtSize(f.s)}</p></div></button>`).join('')}</div>` : ''}
            ${a.files.length ? '' : `<p class="py-6 text-center text-sm text-slate-400">ยังไม่มีไฟล์แนบ${ed ? ` — <a class="font-bold text-primary" href="#/edit?id=${a.id}">เพิ่มไฟล์</a>` : ''}</p>`}</div>
          ${a.note ? `<div class="card p-4 sm:p-5 fade-in"><h3 class="mb-2 font-extrabold text-slate-800"><i class="fa-solid fa-align-left text-primary"></i> รายละเอียด</h3><p class="whitespace-pre-line text-sm leading-relaxed text-slate-600">${esc(a.note)}</p></div>` : ''}
        </div>
        <div class="space-y-5"><div class="card divide-y divide-slate-100 px-4 py-2 fade-in">
          ${info('fa-building-columns', 'หน่วยงานที่จัด / มอบรางวัล', esc(a.organizer))}${info('fa-location-dot', 'สถานที่', esc(a.venue))}
          ${info('fa-book', 'กลุ่มสาระ / งานที่รับผิดชอบ', g ? esc(g.name) : '')}
          ${info('fa-person-chalkboard', 'ครูผู้ฝึกสอน / ผู้ควบคุม', co.map(p => `<a ${plink(pkey(p))} class="hover:underline">${esc(p.n)}</a>`).join('<br>'))}
          ${info('fa-link', 'ลิงก์อ้างอิง', a.link ? `<a href="${esc(a.link)}" target="_blank" rel="noopener" class="break-all text-primary hover:underline">${esc(a.link)}</a>` : '')}
          ${info('fa-user-pen', 'ผู้บันทึก', rec)}</div>
          <div class="card p-4 text-center fade-in"><p class="text-xs font-bold text-slate-400">คะแนนเกียรติยศของรายการนี้</p><p class="text-3xl font-extrabold text-amber-500">${nf(w.reduce((s, p) => s + ptsOf(a, p), 0))}</p><p class="text-[11px] text-slate-400">ระดับ (${l.w}) × ผลรางวัล (ทอง 5 · เงิน 4 · ทองแดง 3 · ชมเชย 2 · เข้าร่วม 1)</p></div></div>
      </div>`;
    $('#view').onclick = async e => {
      const lb = e.target.closest('[data-lb]'); if (lb) { e.preventDefault(); lightbox(items, +lb.dataset.lb); return; }
      const b = e.target.closest('[data-act]'); if (!b) return;
      const act = b.dataset.act;
      if (act === 'link') { const u = location.origin + '/#/view?id=' + a.id; try { await navigator.clipboard.writeText(u); toast('คัดลอกลิงก์แล้ว'); } catch { Swal.fire({ title: 'ลิงก์ผลงาน', input: 'text', inputValue: u }); } }
      if (act === 'print') printAward(a);
      if (act === 'pin') pinAward(a.id);
      if (act === 'verify') { await run('กำลังบันทึก...', async () => { await API.post('/api/awards/verify', { ids: [a.id], verified: !a.verified }); await pull(); toast(a.verified ? 'ยกเลิกแล้ว' : 'ยืนยันตรวจสอบแล้ว'); rerender(); }); }
      if (act === 'del' && await confirmBox('ย้ายผลงานนี้ไปถังขยะ?', 'กู้คืนได้ภายใน 30 วัน (ผู้ดูแลระบบกู้คืนได้ที่เมนูถังขยะ)', { danger: true, ok: 'ย้ายไปถังขยะ' })) {
        await run('กำลังลบ...', async () => { await API.del('/api/awards/' + a.id); await pull(); toast('ย้ายไปถังขยะแล้ว'); location.hash = '#/awards'; });
      }
    };
  },
};
function printAward(a) {
  const w = winners(a), imgs = a.files.filter(isImg);
  const tr = (k, v) => v ? `<tr><th style="width:32%">${k}</th><td>${v}</td></tr>` : '';
  printSheets(`<div class="sheet">${rpHead('รายละเอียดผลงาน / รางวัล', esc(a.title))}
    <table class="rp-tbl">${tr('ชื่อผลงาน / รายการ', esc(a.title))}${tr('ระดับ', esc(lvl(a.level).name))}${tr('ประเภท', esc(cat(a.category).name))}${tr('ผลรางวัล', esc(res(a.result)?.name || ''))}${tr('วันที่ได้รับ', fmtDate(a.date, true) + ` (ภาคเรียนที่ ${termLabel(a.sem, a.year)})`)}
      ${tr('หน่วยงานที่จัด', esc(a.organizer))}${tr('สถานที่', esc(a.venue))}${tr('กลุ่มสาระ / งาน', esc(grp(a.group_id)?.name || ''))}${tr('ครูผู้ฝึกสอน / ผู้ควบคุม', esc(coaches(a).map(p => p.n).join(', ')))}${tr('รายละเอียด', esc(a.note).replace(/\n/g, '<br>'))}</table>
    ${w.length ? `<div class="rp-h">ผู้ได้รับรางวัล ${w.length} คน</div><table class="rp-tbl"><thead><tr><th class="c" style="width:8%">ที่</th><th>ชื่อ-สกุล</th><th style="width:14%">ชั้น</th><th style="width:28%">ผลรางวัล</th></tr></thead><tbody>${w.map((p, i) => `<tr><td class="c">${i + 1}</td><td>${esc(p.n)}</td><td>${esc(p.c || '')}</td><td>${esc(resOf(a, p)?.name || '')}</td></tr>`).join('')}</tbody></table>` : ''}
    <div class="rp-foot">พิมพ์จาก${esc(cfg().systemTitle)} · ${fmtDT(new Date().toISOString())}</div></div>
    ${chunkArr(imgs, 2).map(pair => `<div class="sheet">${pair.map(f => `<div class="pf-cert"><img src="${fileUrl(f.id)}" alt=""><p>${esc(a.people.find(p => p.f?.includes(f.id))?.n || f.cap || '')}</p></div>`).join('')}</div>`).join('')}`);
}
const chunkArr = (a, n) => { const o = []; for (let i = 0; i < a.length; i += n) o.push(a.slice(i, i + n)); return o; };

/* ====================================================================
 * คลังเกียรติบัตร
 * ==================================================================== */
VIEWS.gallery = {
  render() {
    const f = S.gf = S.gf || { year: '', n: 40 };
    $('#view').innerHTML = pageHead('fa-images', 'คลังเกียรติบัตร', 'รวมภาพเกียรติบัตร รูปภาพผลงาน และรูปกิจกรรมทั้งหมด') + `
      <div class="card mb-4 flex flex-wrap gap-2 p-3 sm:p-4 fade-in" id="gf">${searchBox(f, 'ค้นหาชื่อนักเรียน / ผลงาน...')}${filterFields(f, ['year', 'sem', 'level', 'cat', 'target'])}
        <div class="tabs">${[['', 'ทั้งหมด'], ['c', 'เกียรติบัตร'], ['p', 'รูปภาพ']].map(([k, t]) => `<button data-k="${k}" class="${(f.kind || '') === k ? 'on' : ''}">${t}</button>`).join('')}</div></div>
      <p id="gf-count" class="mb-3 text-sm font-bold text-slate-600"></p><div id="gf-out"></div>`;
    const out = () => {
      const items = [];
      for (const a of filterAwards(D.list, f)) for (const x of fileItems(a, a.files.filter(isImg))) if (!f.kind || (x.k || 'c') === f.kind) items.push(x);
      $('#gf-count').innerHTML = `<i class="fa-solid fa-images text-primary"></i> ${nf(items.length)} ภาพ`;
      S.gItems = items;
      $('#gf-out').innerHTML = items.length ? `<div class="masonry">${items.slice(0, f.n).map((x, i) => `<a href="javascript:void 0" data-i="${i}" class="fade-in"><img src="${fileUrl(x.id, 1)}" loading="lazy" alt="" ${x.w ? `width="${x.w}" height="${x.h}" style="aspect-ratio:${x.w}/${x.h};height:auto"` : ''}><span class="cap">${esc(x.sub)}<br><span class="font-normal text-white/80">${esc(x.title)}</span></span></a>`).join('')}</div>
        ${items.length > f.n ? `<div class="mt-4 text-center"><button class="btn btn-soft" data-more><i class="fa-solid fa-angles-down"></i> แสดงเพิ่ม</button></div>` : ''}` : empty('fa-image', 'ยังไม่มีภาพตามเงื่อนไข');
    };
    let t; bindFilters($('#gf'), f, () => { f.n = 40; clearTimeout(t); t = setTimeout(out, 120); });
    $('#view').onclick = e => {
      const it = e.target.closest('[data-i]'); if (it) { lightbox(S.gItems, +it.dataset.i); return; }
      const k = e.target.closest('[data-k]'); if (k) { f.kind = k.dataset.k; $$('#gf .tabs button').forEach(b => b.classList.toggle('on', b === k)); out(); }
      if (e.target.closest('[data-more]')) { f.n += 60; out(); }
    };
    out();
  },
};

/* ====================================================================
 * ทำเนียบเกียรติยศ
 * ==================================================================== */
VIEWS.hall = {
  render() {
    const f = S.hf = S.hf || { year: String(cfg().curYear || ''), sem: '' };
    $('#view').innerHTML = pageHead('fa-crown', 'ทำเนียบเกียรติยศ', 'Hall of Fame — นักเรียน ครู และห้องเรียนที่สร้างชื่อเสียงให้โรงเรียน', `<div id="hf" class="flex flex-wrap gap-2">${filterFields(f, ['year', 'sem'])}</div>`) + '<div id="hf-out"></div>';
    bindFilters($('#hf'), f, () => this.out());
    this.out(true);
  },
  out(first) {
    const list = filterAwards(D.list, S.hf), st = computeStats(list), r = rankStudents(st), top = r.slice(0, 3);
    const coachTop = [...st.coach.entries()].sort((a, b) => b[1].pts - a[1].pts || b[1].n - a[1].n).slice(0, 10);
    const teach = [...st.pts.entries()].filter(([, v]) => v.tea).sort((a, b) => b[1].pts - a[1].pts).slice(0, 10);
    const clsTop = [...st.cls.values()].sort((a, b) => b.pts - a.pts).slice(0, 10);
    const nat = list.filter(a => (lvl(a.level).w || 0) >= 6);
    const pod = (x, place) => x ? `<a href="${personHref(x.k)}" class="flex flex-col items-center text-center">
        ${place === 1 ? '<i class="fa-solid fa-crown crown mb-1 text-3xl text-amber-400 drop-shadow"></i>' : ''}
        <span class="flex ${place === 1 ? 'h-20 w-20 text-3xl' : 'h-16 w-16 text-2xl'} items-center justify-center rounded-full border-4 font-extrabold text-white shadow-xl" style="background:${avColor(x.p.n)};border-color:${['', '#fbbf24', '#cbd5e1', '#fb923c'][place]}">${esc(initial(x.p.n))}</span>
        <p class="mt-2 line-2 text-sm font-extrabold text-slate-800">${esc(bareName(x.p.n))}</p><p class="text-xs text-slate-500">${esc(x.p.c || '')}</p>
        <div class="step mt-2 w-full" style="background:${['', 'linear-gradient(180deg,#fbbf24,#b45309)', 'linear-gradient(180deg,#cbd5e1,#64748b)', 'linear-gradient(180deg,#fb923c,#9a3412)'][place]};height:${[0, 7.5, 5.5, 4.2][place]}rem"><span class="text-3xl">${place}</span><br><span class="text-xs font-bold">${nf(x.pts)} คะแนน</span></div></a>` : '<div></div>';
    const row = (k, p, n, pts, i, extra = '') => `<a href="${personHref(k)}" class="flex items-center gap-3 rounded-xl px-2 py-2 hover:bg-slate-50"><span class="w-6 text-center text-sm font-extrabold ${i < 3 ? 'text-amber-500' : 'text-slate-400'}">${i + 1}</span><span class="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-bold text-white" style="background:${avColor(p.n)}">${esc(initial(p.n))}</span><div class="min-w-0 flex-1"><p class="truncate text-sm font-bold text-slate-800">${esc(p.n)}</p><p class="text-xs text-slate-500">${extra}</p></div><span class="badge tb1 shrink-0">${nf(pts)}</span></a>`;
    $('#hf-out').innerHTML = !list.length ? empty('fa-crown', 'ยังไม่มีผลงานในช่วงเวลานี้') : `
      <section class="relative mb-5 overflow-hidden rounded-[1.6rem] p-5 shadow-xl sm:p-8 fade-in" style="background:radial-gradient(800px 300px at 50% 0%,#fef3c7,transparent 70%),linear-gradient(180deg,#fff,#fffbeb)">
        <p class="mb-5 text-center text-lg font-extrabold text-amber-800"><i class="fa-solid fa-star"></i> สุดยอดนักเรียนแห่งเกียรติยศ ${S.hf.year ? 'ปีการศึกษา ' + S.hf.year : ''} <i class="fa-solid fa-star"></i></p>
        <div class="podium mx-auto max-w-xl">${pod(top[1], 2)}${pod(top[0], 1)}${pod(top[2], 3)}</div></section>
      <div class="grid gap-4 lg:grid-cols-2">
        <div class="card p-4 sm:p-5 fade-in"><h3 class="mb-2 font-extrabold text-slate-800"><i class="fa-solid fa-ranking-star text-amber-500"></i> อันดับนักเรียน (20 อันดับแรก)</h3>${r.slice(0, 20).map((x, i) => row(x.k, x.p, x.n, x.pts, i, `${esc(x.p.c || '')} · ${x.n} รางวัล · 🥇${x.t[1]} 🥈${x.t[2]} 🥉${x.t[3]}`)).join('') || '<p class="py-6 text-center text-sm text-slate-400">-</p>'}</div>
        <div class="space-y-4">
          <div class="card p-4 sm:p-5 fade-in"><h3 class="mb-2 font-extrabold text-slate-800"><i class="fa-solid fa-person-chalkboard text-primary"></i> ครูผู้ฝึกสอนดีเด่น</h3>${coachTop.map(([k, x], i) => row(k, x.p, x.n, x.pts, i, `ฝึกสอน/ควบคุม ${x.n} รายการ`)).join('') || '<p class="py-6 text-center text-sm text-slate-400">-</p>'}</div>
          ${teach.length ? `<div class="card p-4 sm:p-5 fade-in"><h3 class="mb-2 font-extrabold text-slate-800"><i class="fa-solid fa-chalkboard-user text-violet-600"></i> ครูและบุคลากรที่ได้รับรางวัล</h3>${teach.map(([k, x], i) => row(k, x.p, x.n, x.pts, i, `${x.n} รางวัล`)).join('')}</div>` : ''}
          <div class="card p-4 sm:p-5 fade-in"><h3 class="mb-2 font-extrabold text-slate-800"><i class="fa-solid fa-people-roof text-sky-600"></i> ห้องเรียนแห่งความภาคภูมิใจ</h3>
            ${clsTop.map((c, i) => `<div class="flex items-center gap-3 px-2 py-1.5"><span class="w-6 text-center text-sm font-extrabold ${i < 3 ? 'text-amber-500' : 'text-slate-400'}">${i + 1}</span><span class="w-16 font-bold text-slate-700">${esc(c.c)}</span><div class="h-2.5 flex-1 overflow-hidden rounded-full bg-slate-100"><div class="h-full rounded-full bg-sky-500" style="width:${c.pts / (clsTop[0].pts || 1) * 100}%"></div></div><span class="w-24 text-right text-xs font-bold text-slate-500">${c.n} รางวัล · ${nf(c.pts)}</span></div>`).join('') || '<p class="py-6 text-center text-sm text-slate-400">-</p>'}</div></div></div>
      ${nat.length ? `<h3 class="mb-3 mt-6 font-extrabold text-slate-800"><i class="fa-solid fa-flag text-rose-500"></i> ผลงานระดับชาติและนานาชาติ (${nat.length})</h3><div class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">${nat.slice(0, 24).map(awardCard).join('')}</div>` : ''}
      <p class="mt-5 text-center text-xs text-slate-400">คะแนนเกียรติยศ = น้ำหนักระดับ (โรงเรียน 1 … นานาชาติ 7) × ผลรางวัล (ทอง 5 · เงิน 4 · ทองแดง 3 · ชมเชย 2 · เข้าร่วม 1)</p>`;
    if (first && top.length) confetti();
  },
};

/* ====================================================================
 * แฟ้มสะสมผลงานรายบุคคล
 * ==================================================================== */
function peopleIndex(tab) {
  const out = new Map();
  if (tab === 's') {
    for (const s of D.students) out.set('s:' + s[0], { k: 's:' + s[0], n: s[3], c: s[1], no: s[2] });
  } else if (tab === 't') {
    for (const u of D.users) if (u.active && u.username !== 'admin') out.set('t:' + u.id, { k: 't:' + u.id, n: u.full_name, c: u.position || '' });
  }
  for (const [k, arr] of D.byPerson) {
    const p = arr[arr.length - 1].p;
    if ((tab === 's' && p.k !== 's') || (tab === 't' && p.k !== 't') || (tab === 'x' && p.k !== 'x')) continue;
    if (!out.has(k)) out.set(k, { k, n: p.n, c: p.c || '', old: p.k === 's' });
  }
  for (const v of out.values()) { const arr = D.byPerson.get(v.k) || []; v.cnt = arr.filter(x => x.p.role !== 'c').length; v.coach = arr.length - v.cnt; v.pts = arr.reduce((s, x) => s + (x.p.role === 'c' ? 0 : ptsOf(x.a, x.p)), 0); v.best = Math.min(5, ...arr.filter(x => x.p.role !== 'c').map(x => tierOf(x.a, x.p))); }
  return [...out.values()];
}
VIEWS.people = {
  render() {
    const f = S.pf = S.pf || { tab: 's', q: '', cls: '', has: '1', n: 60 };
    const clsList = uniq(D.students.map(s => s[1])).sort((a, b) => classLevel(a) - classLevel(b) || a.localeCompare(b, 'th', { numeric: true }));
    $('#view').innerHTML = pageHead('fa-id-card-clip', 'แฟ้มสะสมผลงานรายบุคคล', 'ดูประวัติรางวัลของแต่ละคน และพิมพ์เป็นแฟ้มสะสมผลงาน') + `
      <div class="card mb-4 p-3 sm:p-4 fade-in" id="pf"><div class="mb-3 tabs">${[['s', 'fa-user-graduate', 'นักเรียน'], ['t', 'fa-chalkboard-user', 'ครูและบุคลากร'], ['x', 'fa-user-tag', 'บุคคลอื่น']].map(([k, i, t]) => `<button data-tab="${k}" class="${f.tab === k ? 'on' : ''}"><i class="fa-solid ${i}"></i> ${t}</button>`).join('')}</div>
        <div class="flex flex-wrap gap-2">${searchBox(f, 'พิมพ์ชื่อ หรือชั้น เช่น ม.3/2')}
          ${f.tab === 's' ? sel('cls', [['', 'ทุกห้อง'], ...clsList.map(c => [c, c])], f.cls, 'data-f="cls"') : ''}
          ${sel('has', [['1', 'เฉพาะที่มีผลงาน'], ['', 'แสดงทุกคน']], f.has, 'data-f="has"')}</div>
        ${f.tab === 's' && !D.students.length ? '<p class="mt-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-800"><i class="fa-solid fa-triangle-exclamation"></i> ยังไม่มีรายชื่อนักเรียนจากระบบประเมินสมรรถนะ — แสดงเฉพาะนักเรียนที่มีผลงานในระบบนี้</p>' : ''}</div>
      <p id="pf-count" class="mb-3 text-sm font-bold text-slate-600"></p><div id="pf-out"></div>`;
    const out = () => {
      const q = normName(f.q);
      let list = peopleIndex(f.tab).filter(p => (!f.has || p.cnt + p.coach > 0) && (!f.cls || p.c === f.cls) && (!q || normName(p.n).includes(q) || String(p.c).replace(/\s/g, '').toLowerCase().includes(q)));
      list.sort((a, b) => f.has ? (b.pts - a.pts || b.cnt - a.cnt) : (classLevel(a.c) - classLevel(b.c) || String(a.c).localeCompare(String(b.c), 'th', { numeric: true }) || (a.no || 0) - (b.no || 0) || a.n.localeCompare(b.n, 'th')));
      $('#pf-count').innerHTML = `<i class="fa-solid fa-users text-primary"></i> ${nf(list.length)} คน`;
      $('#pf-out').innerHTML = list.length ? `<div class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">${list.slice(0, f.n).map(p => `<a href="${personHref(p.k)}" class="card flex items-center gap-3 p-3 transition hover:-translate-y-0.5 hover:shadow-lg">
          <span class="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-lg font-extrabold text-white" style="background:${avColor(p.n)}">${esc(initial(p.n))}${p.cnt ? `<span class="absolute -bottom-1 -right-1">${medal(p.best, '!h-6 !w-6 !text-[10px]')}</span>` : ''}</span>
          <div class="min-w-0 flex-1"><p class="truncate font-bold text-slate-800">${esc(p.n)}</p><p class="truncate text-xs text-slate-500">${esc(p.c || '')}${p.no ? ' เลขที่ ' + p.no : ''}${p.old && !D.stuMap?.has(p.k.slice(2)) ? ' · (ไม่อยู่ในรายชื่อปัจจุบัน)' : ''}</p></div>
          <div class="text-right"><p class="text-lg font-extrabold ${p.cnt ? 'text-primary' : 'text-slate-300'}">${p.cnt}</p><p class="text-[10px] font-bold text-slate-400">รางวัล${p.coach ? ` · ฝึกสอน ${p.coach}` : ''}</p></div></a>`).join('')}</div>
        ${list.length > f.n ? `<div class="mt-4 text-center"><button class="btn btn-soft" data-more><i class="fa-solid fa-angles-down"></i> แสดงเพิ่ม (${nf(list.length - f.n)} คน)</button></div>` : ''}` : empty('fa-user', 'ไม่พบรายชื่อ', f.has ? 'ลองเลือก "แสดงทุกคน"' : '');
    };
    let t; bindFilters($('#pf'), f, () => { f.n = 60; clearTimeout(t); t = setTimeout(out, 150); });
    $('#view').onclick = e => {
      const b = e.target.closest('[data-tab]'); if (b) { f.tab = b.dataset.tab; f.cls = ''; this.render(); return; }
      if (e.target.closest('[data-more]')) { f.n += 90; out(); }
    };
    out();
  },
};
function personInfo(key) {
  const [k, ...rest] = key.split(':'), id = rest.join(':');
  const recs = (D.byPerson.get(key) || []).slice().sort((a, b) => (b.a.date || '').localeCompare(a.a.date || ''));
  const last = recs[0]?.p;
  if (k === 's') { const s = D.stuMap.get(id); return { k, id, key, n: s?.[3] || last?.n || 'นักเรียน', c: s?.[1] || last?.c || '', no: s?.[2], recs, type: 'นักเรียน' }; }
  if (k === 't') { const u = userById(id); return { k, id, key, n: u?.full_name || last?.n || 'ครู', c: u?.position || '', recs, type: 'ครูและบุคลากร' }; }
  return { k: 'x', id: '', key, n: last?.n || '-', c: last?.c || '', recs, type: 'บุคคลอื่น' };
}
const personFiles = (a, p) => { const own = a.files.filter(f => p.f?.includes(f.id)); if (own.length) return own; return winners(a).length === 1 && p.role !== 'c' ? a.files.filter(f => isImg(f) && (f.k || 'c') === 'c') : []; };
VIEWS.person = {
  render({ key }) {
    const P = personInfo(key || '');
    const wins = P.recs.filter(x => x.p.role !== 'c'), coach = P.recs.filter(x => x.p.role === 'c');
    const tiers = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 }; wins.forEach(x => tiers[tierOf(x.a, x.p)]++);
    const pts = wins.reduce((s, x) => s + ptsOf(x.a, x.p), 0), topLv = wins.reduce((m, x) => (lvl(x.a.level).w > (m?.w || 0) ? lvl(x.a.level) : m), null);
    const items = []; P.recs.forEach(({ a, p }) => personFiles(a, p).forEach(f => items.push({ ...f, title: a.title, sub: P.n, award: a.id })));
    const byYear = {}; P.recs.forEach(x => (byYear[x.a.year] = byYear[x.a.year] || []).push(x));
    $('#view').innerHTML = `
      <div class="mb-3 flex flex-wrap items-center gap-2 fade-in"><a href="#/people" class="btn btn-ghost btn-sm"><i class="fa-solid fa-arrow-left"></i> รายชื่อทั้งหมด</a>
        <div class="ml-auto flex flex-wrap gap-2">${D.me?.viewas ? '' : `<a href="#/new?pk=${encodeURIComponent(P.key)}" class="btn btn-primary btn-sm"><i class="fa-solid fa-plus"></i> เพิ่มผลงานให้คนนี้</a>`}
        <button class="btn btn-gold btn-sm" data-act="print" ${P.recs.length ? '' : 'disabled'}><i class="fa-solid fa-book-open"></i> พิมพ์แฟ้มสะสมผลงาน</button>
        <button class="btn btn-ghost btn-sm" data-act="csv" ${P.recs.length ? '' : 'disabled'}><i class="fa-solid fa-file-csv text-emerald-600"></i> CSV</button></div></div>
      <section class="grad-hero relative mb-5 overflow-hidden rounded-[1.6rem] p-5 text-white shadow-xl sm:p-7 fade-in">
        <i class="fa-solid fa-award pointer-events-none absolute -bottom-6 right-6 text-[9rem] text-white/15"></i>
        <div class="relative flex flex-col items-center gap-5 text-center sm:flex-row sm:text-left">
          <span class="flex h-24 w-24 shrink-0 items-center justify-center rounded-[1.8rem] border-4 border-white/60 text-4xl font-extrabold shadow-2xl" style="background:${avColor(P.n)}">${esc(initial(P.n))}</span>
          <div class="min-w-0 flex-1"><span class="badge bg-white/20 text-white">${P.type}</span><h2 class="mt-1 text-2xl font-extrabold sm:text-3xl">${esc(P.n)}</h2><p class="text-sm text-white/85">${esc(P.c || '')}${P.no ? ' · เลขที่ ' + P.no : ''}</p>
            ${topLv ? `<p class="mt-1 text-sm font-bold text-amber-100"><i class="fa-solid fa-flag"></i> ระดับสูงสุดที่เคยได้: ${esc(topLv.name)}</p>` : ''}</div>
          <div class="grid grid-cols-3 gap-2 text-center"><div class="rounded-2xl bg-white/15 px-4 py-2"><p class="text-2xl font-extrabold" data-count="${wins.length}">0</p><p class="text-[11px]">รางวัล</p></div><div class="rounded-2xl bg-white/15 px-4 py-2"><p class="text-2xl font-extrabold" data-count="${pts}">0</p><p class="text-[11px]">คะแนน</p></div><div class="rounded-2xl bg-white/15 px-4 py-2"><p class="text-2xl font-extrabold" data-count="${items.length}">0</p><p class="text-[11px]">เกียรติบัตร</p></div></div></div></section>
      ${!P.recs.length ? empty('fa-award', 'ยังไม่มีผลงานในระบบ', 'กด "เพิ่มผลงานให้คนนี้" เพื่อบันทึกผลงานแรก') : `
      <div class="grid gap-5 lg:grid-cols-3">
        <div class="lg:col-span-2"><div class="card p-4 sm:p-5 fade-in"><h3 class="mb-4 font-extrabold text-slate-800"><i class="fa-solid fa-timeline text-primary"></i> เส้นทางแห่งความสำเร็จ</h3>
          ${Object.keys(byYear).sort((a, b) => b - a).map(y => `<p class="mb-2 mt-4 first:mt-0"><span class="badge bg-primary text-white">ปีการศึกษา ${y}</span> <span class="text-xs text-slate-400">${byYear[y].length} รายการ</span></p>
            <div class="relative ml-3 border-l-2 border-dashed pl-6" style="border-color:var(--primary-soft)">${byYear[y].map(({ a, p }) => `<div class="relative mb-3"><span class="tl-dot" style="background:${lvl(a.level).color}"></span>
              <a href="#/view?id=${a.id}" class="flex items-center gap-3 rounded-xl border border-slate-100 p-2.5 transition hover:bg-slate-50">${p.role === 'c' ? '<span class="medal t4"><i class="fa-solid fa-person-chalkboard"></i></span>' : medal(tierOf(a, p))}
                <div class="min-w-0 flex-1"><p class="font-bold text-slate-800">${esc(a.title)}</p><p class="text-xs text-slate-500">${fmtDate(a.date)} · ${esc(lvl(a.level).name)} · ${p.role === 'c' ? 'ครูผู้ฝึกสอน/ผู้ควบคุม' : esc(resOf(a, p)?.name || '')}</p></div>
                ${personFiles(a, p)[0] && isImg(personFiles(a, p)[0]) ? `<img src="${fileUrl(personFiles(a, p)[0].id, 1)}" class="h-12 w-14 shrink-0 rounded-lg object-cover" loading="lazy" alt="">` : ''}</a></div>`).join('')}</div>`).join('')}</div></div>
        <div class="space-y-5"><div class="card p-4 sm:p-5 fade-in"><h3 class="mb-3 font-extrabold text-slate-800"><i class="fa-solid fa-medal text-amber-500"></i> สรุปเหรียญรางวัล</h3>${medalTally({ tiers })}${coach.length ? `<p class="mt-3 text-sm font-semibold text-slate-600"><i class="fa-solid fa-person-chalkboard text-primary"></i> เป็นครูผู้ฝึกสอน/ผู้ควบคุม ${coach.length} รายการ</p>` : ''}</div>
          ${items.length ? `<div class="card p-4 sm:p-5 fade-in"><h3 class="mb-3 font-extrabold text-slate-800"><i class="fa-solid fa-images text-primary"></i> เกียรติบัตร (${items.length})</h3><div class="grid grid-cols-3 gap-2">${items.slice(0, 18).map((x, i) => `<button data-lb="${i}" class="aspect-[4/3] overflow-hidden rounded-lg border border-slate-200">${isImg(x) ? `<img src="${fileUrl(x.id, 1)}" class="h-full w-full object-cover" loading="lazy" alt="">` : '<span class="flex h-full items-center justify-center bg-rose-50 text-rose-500"><i class="fa-solid fa-file-pdf"></i></span>'}</button>`).join('')}</div></div>` : ''}</div></div>`}`;
    countUp($('#view'));
    $('#view').onclick = e => {
      const lb = e.target.closest('[data-lb]'); if (lb) { lightbox(items, +lb.dataset.lb); return; }
      const b = e.target.closest('[data-act]'); if (!b) return;
      if (b.dataset.act === 'csv') exportCSV(P.recs.map(x => x.a), 'ผลงาน-' + bareName(P.n));
      if (b.dataset.act === 'print') printPortfolio(P, wins, coach, tiers, pts, items);
    };
  },
};
function printPortfolio(P, wins, coach, tiers, pts, items) {
  const c = cfg(), ys = uniq(P.recs.map(x => x.a.year)).sort();
  const rows = P.recs.slice().sort((a, b) => (a.a.date || '').localeCompare(b.a.date || ''));
  printSheets(`<div class="sheet"><div class="pf-cover"><img src="assets/school_logo.png" style="height:110px" alt=""><p style="font-size:13pt;font-weight:700;margin-top:10mm;color:#475569">${esc(c.schoolName)}</p>
      <p style="font-size:30pt;font-weight:800;color:#92400e;margin-top:8mm;letter-spacing:.02em">แฟ้มสะสมผลงาน</p><p style="font-size:13pt;color:#b45309">Portfolio · เกียรติบัตรและผลงานรางวัล</p>
      <div style="margin-top:14mm;width:72%;border-top:2px solid #f59e0b;padding-top:8mm"><p style="font-size:20pt;font-weight:800">${esc(P.n)}</p><p style="font-size:13pt;color:#334155">${P.type}${P.c ? ' · ' + esc(P.c) : ''}${P.no ? ' เลขที่ ' + P.no : ''}</p></div>
      <div class="rp-kpis" style="width:80%;margin-top:12mm"><div><span>รางวัลทั้งหมด</span><b>${wins.length}</b></div><div><span>ระดับทอง</span><b>${tiers[1]}</b></div><div><span>ระดับเงิน/ทองแดง</span><b>${tiers[2] + tiers[3]}</b></div><div><span>คะแนนเกียรติยศ</span><b>${nf(pts)}</b></div></div>
      <p style="margin-top:10mm;font-size:11pt;color:#64748b">ปีการศึกษา ${ys[0] || '-'}${ys.length > 1 ? ' – ' + ys[ys.length - 1] : ''}</p></div></div>
    <div class="sheet">${rpHead('บัญชีรายการผลงานและรางวัล', esc(P.n) + (P.c ? ' · ' + esc(P.c) : ''))}
      <table class="rp-tbl"><thead><tr><th class="c" style="width:6%">ที่</th><th style="width:14%">วันที่</th><th>ผลงาน / รายการ</th><th style="width:18%">ระดับ</th><th style="width:20%">ผลรางวัล</th></tr></thead>
      <tbody>${rows.map(({ a, p }, i) => `<tr><td class="c">${i + 1}</td><td>${fmtDate(a.date)}</td><td>${esc(a.title)}${a.organizer ? `<br><span style="color:#64748b;font-size:9pt">${esc(a.organizer)}</span>` : ''}</td><td>${esc(lvl(a.level).name)}</td><td>${p.role === 'c' ? 'ครูผู้ฝึกสอน/ผู้ควบคุม' : esc(resOf(a, p)?.name || '')}</td></tr>`).join('')}</tbody></table>
      <div class="rp-foot">พิมพ์จาก${esc(c.systemTitle)} · ${fmtDT(new Date().toISOString())}</div></div>
    ${chunkArr(items.filter(isImg), 2).map(pair => `<div class="sheet">${pair.map(f => `<div class="pf-cert"><img src="${fileUrl(f.id)}" alt=""><p>${esc(f.title)}</p></div>`).join('')}</div>`).join('')}`);
}

/* ====================================================================
 * รายงานสรุป
 * ==================================================================== */
VIEWS.reports = {
  render() {
    const f = S.rf = S.rf || { year: String(cfg().curYear || ''), sem: '', target: '', tab: 'level' };
    $('#view').innerHTML = pageHead('fa-file-lines', 'รายงานสรุปผลงานและรางวัล', 'สรุปตามระดับ ประเภท ระดับชั้น กลุ่มสาระ — พิมพ์เป็นรายงาน A4 หรือส่งออก CSV',
      `<button class="btn btn-gold btn-sm" data-act="print"><i class="fa-solid fa-print"></i> พิมพ์รายงาน</button><button class="btn btn-ghost btn-sm" data-act="csv"><i class="fa-solid fa-file-csv text-emerald-600"></i> CSV รายคน</button>`) + `
      <div class="card mb-4 flex flex-wrap items-center gap-2 p-3 sm:p-4 fade-in" id="rf">${filterFields(f, ['year', 'sem', 'target', 'level', 'cat'])}</div>
      <div class="mb-4 tabs" id="rf-tab">${[['level', 'ตามระดับ'], ['cat', 'ตามประเภท'], ['cls', 'ตามระดับชั้น/ห้อง'], ['group', 'ตามกลุ่มสาระ/งาน'], ['list', 'รายการทั้งหมด']].map(([k, t]) => `<button data-tab="${k}" class="${f.tab === k ? 'on' : ''}">${t}</button>`).join('')}</div>
      <div id="rf-out"></div>`;
    bindFilters($('#rf'), f, () => this.out());
    $('#view').onclick = e => {
      const t = e.target.closest('[data-tab]'); if (t) { f.tab = t.dataset.tab; $$('#rf-tab button').forEach(b => b.classList.toggle('on', b === t)); this.out(); return; }
      const b = e.target.closest('[data-act]'); if (!b) return;
      const list = filterAwards(D.list, f);
      if (b.dataset.act === 'csv') exportCSV(list, 'รายงานผลงาน');
      if (b.dataset.act === 'print') this.print(list);
    };
    this.out();
  },
  /** ตาราง แถว × ระดับเหรียญ (นับคน-ครั้ง) + จำนวนรายการ */
  matrix(list, keyOf, rowsDef) {
    const m = new Map(rowsDef.map(([k]) => [k, { aw: new Set(), t: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 }, n: 0 }]));
    for (const a of list) {
      const ws = winners(a);
      const add = (k, t) => { if (!m.has(k)) return; const r = m.get(k); r.aw.add(a.id); if (t) { r.t[t]++; r.n++; } };
      if (!ws.length) keyOf(a, null).forEach(k => add(k, a.result ? tierOf(a) : 0));
      for (const p of ws) keyOf(a, p).forEach(k => add(k, tierOf(a, p)));
    }
    return rowsDef.map(([k, name]) => ({ k, name, ...m.get(k), aw: m.get(k).aw.size })).filter(r => r.aw || r.n);
  },
  tables(list) {
    const C = cfg();
    const defs = {
      level: ['ระดับ', (a) => [a.level], (C.levels || []).map(x => [x.id, x.name])],
      cat: ['ประเภทผลงาน', (a) => [a.category], (C.categories || []).map(x => [x.id, x.name])],
      cls: ['ระดับชั้น', (a, p) => (p ? [p.k === 's' && classLevel(p.c) ? 'ม.' + classLevel(p.c) : p.k === 't' ? 'ครู' : 'อื่น ๆ'] : ['โรงเรียน']), [...[1, 2, 3, 4, 5, 6].map(l => ['ม.' + l, 'มัธยมศึกษาปีที่ ' + l]), ['ครู', 'ครูและบุคลากร'], ['อื่น ๆ', 'บุคคลอื่น'], ['โรงเรียน', 'โรงเรียน / หน่วยงาน']]],
      group: ['กลุ่มสาระ / งาน', (a) => [a.group_id || 0], [...D.groups.map(g => [g.id, g.name]), [0, '(ไม่ระบุ)']]],
    };
    return Object.fromEntries(Object.entries(defs).map(([k, [h, fn, rows]]) => [k, { h, rows: this.matrix(list, fn, rows) }]));
  },
  tableHTML({ h, rows }, cls = 'tbl') {
    const sum = rows.reduce((s, r) => { s.aw += r.aw; s.n += r.n; [1, 2, 3, 4, 5].forEach(t => { s.t[t] += r.t[t]; }); return s; }, { aw: 0, n: 0, t: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } });
    const head = `<thead><tr><th>${h}</th><th class="c text-center">รายการ</th>${[1, 2, 3, 4, 5].map(t => `<th class="c text-center">${t === 5 ? 'เข้าร่วม' : TIER[t]}</th>`).join('')}<th class="c text-center">รวม (คน-ครั้ง)</th></tr></thead>`;
    const tr = r => `<tr><td>${esc(r.name)}</td><td class="c text-center">${nf(r.aw)}</td>${[1, 2, 3, 4, 5].map(t => `<td class="c text-center">${r.t[t] || '-'}</td>`).join('')}<td class="c text-center font-bold">${nf(r.n)}</td></tr>`;
    return `<table class="${cls}">${head}<tbody>${rows.map(tr).join('') || `<tr><td colspan="8" class="c text-center text-slate-400">ไม่มีข้อมูล</td></tr>`}</tbody>${rows.length ? `<tfoot><tr class="rp-sum font-bold"><td>รวม</td><td class="c text-center">${nf(sum.aw)}</td>${[1, 2, 3, 4, 5].map(t => `<td class="c text-center">${sum.t[t]}</td>`).join('')}<td class="c text-center">${nf(sum.n)}</td></tr></tfoot>` : ''}</table>`;
  },
  out() {
    const f = S.rf, list = filterAwards(D.list, f), st = computeStats(list);
    const head = `<div class="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">${kpi('fa-trophy', 'ผลงาน / รายการ', st.awards, '#059669')}${kpi('fa-award', 'รางวัล (คน-ครั้ง)', st.wins, '#d97706')}${kpi('fa-user-graduate', 'นักเรียน (คน)', st.stu.size, '#0284c7')}${kpi('fa-images', 'ไฟล์แนบ', st.files, '#db2777')}</div>`;
    if (f.tab === 'list') {
      $('#rf-out').innerHTML = head + (list.length ? awardTable(list) : empty('fa-file', 'ไม่มีข้อมูล'));
    } else if (f.tab === 'cls') {
      const T = this.tables(list).cls, byRoom = new Map();
      list.forEach(a => winners(a).forEach(p => { if (p.k === 's' && p.c) { const r = byRoom.get(p.c) || { c: p.c, n: 0, stu: new Set(), g: 0 }; r.n++; r.stu.add(pkey(p)); if (tierOf(a, p) === 1) r.g++; byRoom.set(p.c, r); } }));
      const rooms = [...byRoom.values()].sort((a, b) => classLevel(a.c) - classLevel(b.c) || a.c.localeCompare(b.c, 'th', { numeric: true }));
      $('#rf-out').innerHTML = head + `<div class="card table-wrap mb-4 fade-in">${this.tableHTML(T)}</div>
        <div class="card table-wrap fade-in"><table class="tbl"><thead><tr><th>ห้อง</th><th class="text-center">นักเรียนที่ได้รับรางวัล (คน)</th><th class="text-center">รางวัล (คน-ครั้ง)</th><th class="text-center">ระดับทอง</th></tr></thead><tbody>${rooms.map(r => `<tr><td class="font-bold">${esc(r.c)}</td><td class="text-center">${r.stu.size}</td><td class="text-center">${r.n}</td><td class="text-center">${r.g}</td></tr>`).join('') || '<tr><td colspan="4" class="text-center text-slate-400">ไม่มีข้อมูล</td></tr>'}</tbody></table></div>`;
    } else {
      $('#rf-out').innerHTML = head + `<div class="card table-wrap fade-in">${this.tableHTML(this.tables(list)[f.tab])}</div><p class="mt-2 text-xs text-slate-400">"รายการ" = จำนวนผลงาน · คอลัมน์เหรียญนับเป็นคน-ครั้ง (ผลงานทีม 5 คน = 5)</p>`;
    }
    countUp($('#rf-out'));
  },
  print(list) {
    const f = S.rf, st = computeStats(list), T = this.tables(list), c = cfg();
    const sub = `${f.year ? 'ปีการศึกษา ' + f.year : 'ทุกปีการศึกษา'}${f.sem ? ' ภาคเรียนที่ ' + f.sem : ''}${f.target ? ' · ' + TARGET[f.target][0] : ''}`;
    printSheets(`<div class="sheet">${rpHead('รายงานสรุปผลงานและรางวัล', sub)}
      <div class="rp-kpis"><div><span>ผลงาน / รายการ</span><b>${nf(st.awards)}</b></div><div><span>รางวัล (คน-ครั้ง)</span><b>${nf(st.wins)}</b></div><div><span>นักเรียนที่ได้รับรางวัล</span><b>${nf(st.stu.size)} คน</b></div><div><span>ระดับชาติขึ้นไป</span><b>${nf(st.high)}</b></div></div>
      ${['level', 'cat', 'cls', 'group'].map(k => `<div class="rp-h">สรุป${T[k].h}</div>${this.tableHTML(T[k], 'rp-tbl')}`).join('')}
      <div class="rp-foot">พิมพ์จาก${esc(c.systemTitle)} · ${fmtDT(new Date().toISOString())}</div></div>
      <div class="sheet">${rpHead('รายการผลงานและรางวัล', sub)}<table class="rp-tbl"><thead><tr><th class="c" style="width:5%">ที่</th><th style="width:12%">วันที่</th><th>ผลงาน / รายการ</th><th style="width:16%">ระดับ</th><th style="width:30%">ผู้ได้รับรางวัล</th></tr></thead>
      <tbody>${list.slice().reverse().map((a, i) => `<tr><td class="c">${i + 1}</td><td>${fmtDate(a.date)}</td><td>${esc(a.title)}${a.organizer ? `<br><span style="color:#64748b;font-size:9pt">${esc(a.organizer)}</span>` : ''}</td><td>${esc(lvl(a.level).name)}</td>
        <td style="font-size:9pt">${winners(a).map(p => `${esc(p.n)}${p.c ? ` (${esc(p.c)})` : ''} – ${esc(resOf(a, p)?.name || '')}`).join('<br>') || 'โรงเรียน'}</td></tr>`).join('')}</tbody></table>
      <div class="rp-foot">พิมพ์จาก${esc(c.systemTitle)} · ${fmtDT(new Date().toISOString())}</div></div>`);
  },
};
