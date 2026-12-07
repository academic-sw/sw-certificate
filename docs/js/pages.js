/* หน้าแสดงผล: แดชบอร์ด, ค้นหา, รายละเอียด, รายบุคคล, ชั้นเรียน, หอเกียรติยศ, แกลเลอรี, รายงาน, ผลงานของฉัน */
(function () {
  'use strict';
  const A = window.App, { $, $$, esc, nf, fmtD, fmtDT, ago, KIND, STATUS } = A;
  const css = v => getComputedStyle(document.documentElement).getPropertyValue(v).trim();

  /* ================================================================ */
  /* Chart.js (โหลดเมื่อใช้) + ปลั๊กอินแสดงตัวเลขบนกราฟ                  */
  /* ================================================================ */
  const VALS = {
    id: 'vals',
    afterDatasetsDraw(ch) {
      if (ch.options.plugins && ch.options.plugins.vals === false) return;
      const ctx = ch.ctx, type = ch.config.type, horiz = ch.options.indexAxis === 'y';
      const stacked = !!(ch.options.scales && ch.options.scales.x && ch.options.scales.x.stacked);
      const fg = css('--fg') || '#1e293b';
      ctx.save(); ctx.textBaseline = 'middle';
      ch.data.datasets.forEach((ds, di) => {
        const meta = ch.getDatasetMeta(di); if (meta.hidden) return;
        const total = ds.data.reduce((a, b) => a + (+b || 0), 0);
        meta.data.forEach((el, i) => {
          const v = +ds.data[i]; if (!v) return;
          if (type === 'doughnut' || type === 'pie') {
            if (v / total < .045) return;
            const p = el.tooltipPosition(); ctx.fillStyle = '#fff'; ctx.textAlign = 'center';
            ctx.font = '800 13px Sarabun'; ctx.fillText(nf(v), p.x, p.y - 6);
            ctx.font = '600 10px Sarabun'; ctx.fillText(Math.round(v / total * 100) + '%', p.x, p.y + 8);
          } else if (stacked) {
            const pr = el.getProps(['x', 'y', 'base'], true), size = horiz ? Math.abs(pr.x - pr.base) : Math.abs(pr.base - pr.y);
            if (size < 18) return;
            const sum = ch.data.datasets.reduce((a, d, k) => a + (ch.getDatasetMeta(k).hidden ? 0 : +d.data[i] || 0), 0);
            if (v === sum) return; // มีชุดเดียวในแท่งนี้ → แสดงเฉพาะยอดรวมบนหัวแท่ง
            ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.font = '700 11px Sarabun';
            ctx.fillText(nf(v), horiz ? (pr.x + pr.base) / 2 : pr.x, horiz ? pr.y : (pr.y + pr.base) / 2);
          } else if (type === 'bar') {
            ctx.fillStyle = fg; ctx.font = '800 12px Sarabun';
            if (horiz) { ctx.textAlign = 'left'; ctx.fillText(nf(v), el.x + 6, el.y); }
            else { ctx.textAlign = 'center'; ctx.fillText(nf(v), el.x, el.y - 9); }
          } else if (type === 'line') {
            ctx.fillStyle = fg; ctx.textAlign = 'center'; ctx.font = '800 11px Sarabun'; ctx.fillText(nf(v), el.x, el.y - 12);
          }
        });
      });
      if (stacked && type === 'bar') { // ยอดรวมบนหัวแท่ง
        const n = ch.data.labels.length, sc = horiz ? ch.scales.x : ch.scales.y;
        ctx.fillStyle = fg; ctx.font = '800 12px Sarabun';
        for (let i = 0; i < n; i++) {
          let sum = 0, el = null;
          ch.data.datasets.forEach((ds, di) => { if (!ch.getDatasetMeta(di).hidden) { sum += +ds.data[i] || 0; el = ch.getDatasetMeta(di).data[i]; } });
          if (!sum || !el) continue;
          if (horiz) { ctx.textAlign = 'left'; ctx.fillText(nf(sum), sc.getPixelForValue(sum) + 6, el.y); }
          else { ctx.textAlign = 'center'; ctx.fillText(nf(sum), el.x, sc.getPixelForValue(sum) - 9); }
        }
      }
      ctx.restore();
    },
  };
  let chartP = null;
  A.loadChart = () => chartP || (chartP = new Promise((res, rej) => {
    if (window.Chart) { res(window.Chart); return; }
    const s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/chart.js@4.4.1/dist/chart.umd.js';
    s.onload = () => { Chart.register(VALS); Chart.defaults.font.family = 'Sarabun'; Chart.defaults.font.size = 12; res(Chart); };
    s.onerror = () => { chartP = null; rej(new Error('โหลดไลบรารีกราฟไม่ได้')); };
    document.head.appendChild(s);
  }));
  A._charts = [];
  const killCharts = () => { A._charts.forEach(c => { try { c.destroy(); } catch (e) { } }); A._charts = []; };
  async function chart(canvas, cfg, onClick) {
    if (!canvas) return;
    const Chart = await A.loadChart();
    if (!canvas.isConnected) return;
    const fg = css('--muted'), grid = css('--border');
    const o = cfg.options = cfg.options || {};
    o.responsive = true; o.maintainAspectRatio = false;
    o.animation = { duration: 700 };
    o.layout = { padding: { top: 22, right: cfg.options.indexAxis === 'y' ? 36 : 8, left: 4, bottom: 0 } };
    o.plugins = Object.assign({ legend: { display: false, labels: { color: fg, usePointStyle: true, boxWidth: 8, font: { weight: 600 } } }, tooltip: { padding: 10, cornerRadius: 10, titleFont: { weight: 800 }, callbacks: { label: c => ` ${c.dataset.label ? c.dataset.label + ': ' : ''}${nf(c.parsed.y != null && cfg.options.indexAxis !== 'y' && cfg.type !== 'doughnut' ? c.parsed.y : c.parsed.x != null && cfg.type !== 'doughnut' ? c.parsed.x : c.parsed)} รายการ` } } }, o.plugins || {});
    if (cfg.type === 'bar' || cfg.type === 'line') {
      o.scales = o.scales || {};
      ['x', 'y'].forEach(ax => { o.scales[ax] = Object.assign({ ticks: { color: fg, font: { weight: 600 }, precision: 0 }, grid: { color: grid, drawTicks: false }, border: { display: false }, beginAtZero: true }, o.scales[ax] || {}); });
      const cat = o.indexAxis === 'y' ? 'y' : 'x'; o.scales[cat].grid = { display: false };
      if (o.indexAxis === 'y') o.scales.y.ticks.callback = function (v) { const l = this.getLabelForValue(v), n = this.chart.width < 420 ? 13 : 22; return l.length > n ? l.slice(0, n - 1) + '…' : l; };
    }
    if (cfg.type === 'doughnut') { o.cutout = '58%'; o.plugins.legend = { display: true, position: 'bottom', labels: { color: fg, usePointStyle: true, boxWidth: 8, padding: 12, font: { weight: 600, size: 11 } } }; }
    if (onClick) { o.onClick = (e, els) => { if (els[0]) onClick(els[0].index, els[0].datasetIndex); }; o.onHover = (e, els) => { e.native.target.style.cursor = els[0] ? 'pointer' : 'default'; }; }
    const c = new Chart(canvas, cfg); A._charts.push(c); return c;
  }
  A.chart = chart;
  A.onTheme = () => { if (A._charts.length) A.render(true); };

  /* ================================================================ */
  /* ส่วนประกอบ                                                          */
  /* ================================================================ */
  const lvTag = r => { const l = A.lk(r.level_id); return `<span class="lvl-tag" style="background:${l.color}"><i class="fa-solid fa-${l.icon}"></i>${esc(l.name)}</span>`; };
  const awBadge = r => { const a = A.lk(r.award_id); return r.award_id ? `<span class="badge" style="background:${a.color}22;color:${a.color}"><i class="fa-solid fa-${a.icon}"></i>${esc(a.name)}</span>` : ''; };
  const stBadge = r => r.status === 'approved' ? '' : `<span class="badge ${STATUS[r.status][1]}"><i class="fa-solid fa-${STATUS[r.status][2]}"></i>${STATUS[r.status][0]}</span>`;
  const whoText = (r, n) => { n = n || 2; const ps = r.people; if (!ps.length) return ''; return ps.slice(0, n).map(p => esc(p.n)).join(', ') + (ps.length > n ? ` และอีก ${ps.length - n} คน` : ''); };
  A.lvTag = lvTag; A.awBadge = awBadge; A.stBadge = stBadge;
  A.recCard = r => {
    const cov = A.recCover(r), l = A.lk(r.level_id);
    return `<a href="#/r/${r.id}" class="card rc fade-in">
      <div class="th">${cov ? (cov.m === 'application/pdf' && A.CFG.FILE_BASE ? `<div class="ph" style="background:linear-gradient(135deg,${l.color},#0f172a)"><i class="fa-solid fa-file-pdf"></i></div>` : A.imgTag(cov, 480)) : `<div class="ph" style="background:linear-gradient(135deg,${l.color},${A.lk(r.cat_id).color})"><i class="fa-solid fa-${A.lk(r.cat_id).icon}"></i></div>`}
        <span class="tag">${lvTag(r)}</span>${r.files.length ? `<span class="nf"><i class="fa-regular fa-images"></i> ${r.files.length}</span>` : ''}</div>
      <div class="p4 f1 flex col"><div class="flex g1 wrap">${awBadge(r)}${stBadge(r)}</div>
        <h3 class="b7 clamp2 mt1" style="line-height:1.35">${esc(r.title)}</h3>
        <p class="xs muted mt1 clamp2"><i class="fa-solid fa-${(KIND[r.kind] || KIND.s).icon}"></i> ${whoText(r)}</p>
        <p class="xs muted mt1" style="margin-top:auto;padding-top:.4rem"><i class="fa-regular fa-calendar"></i> ${fmtD(r.date)} · ${esc(A.lk(r.group_id).name)}</p></div></a>`;
  };
  A.recLine = (r, sel) => {
    const cov = A.recCover(r), l = A.lk(r.level_id);
    return `<div class="rrow" data-go="${r.id}">${sel ? `<input type="checkbox" class="chk" data-sel="${r.id}">` : ''}
      <div class="rt" style="background:${l.color}">${cov && !(cov.m === 'application/pdf' && A.CFG.FILE_BASE) ? A.imgTag(cov, 160) : `<i class="fa-solid fa-${l.icon}"></i>`}</div>
      <div class="f1" style="min-width:0"><p class="b7 trunc">${esc(r.title)}</p><p class="xs muted trunc">${whoText(r, 3)}</p>
        <div class="flex g1 wrap mt1"><span class="badge" style="background:${l.color}22;color:${l.color}">${esc(l.name)}</span>${awBadge(r)}${stBadge(r)}</div></div>
      <div class="right xs muted sh0" style="max-width:7rem">${fmtD(r.date)}<br>${r.files.length ? `<i class="fa-regular fa-images"></i> ${r.files.length}` : ''}</div></div>`;
  };
  const empty = (t, icon) => `<div class="empty"><i class="fa-solid fa-${icon || 'box-open'}"></i>${t}</div>`;
  const pageH = (icon, title, right, sub) => `<div class="page-h"><div><h1><span class="hi"><i class="fa-solid fa-${icon}"></i></span>${title}</h1>${sub ? `<p class="sm muted b6 mt1">${sub}</p>` : ''}</div><div class="flex g2 wrap">${right || ''}</div></div>`;
  A.pageH = pageH; A.empty = empty;
  const yearChips = (cur, href, opt) => {
    opt = opt || {};
    const ys = A.years();
    return `<div class="flex g2 scroll-x" style="padding:.2rem 0">${opt.noAll ? '' : `<a class="chip ${cur === 'all' ? 'on' : ''}" href="${href('all')}">ทุกปี</a>`}${ys.map(y => `<a class="chip ${String(cur) === String(y) ? 'on' : ''}" href="${href(y)}">ปีการศึกษา ${y}</a>`).join('')}</div>`;
  };
  // ค่าเริ่มต้น: ปีการศึกษาปัจจุบัน ถ้าปีนั้นยังไม่มีผลงาน → ปีล่าสุดที่มีผลงาน (ไม่มีเลย → ทุกปี)
  const curYear = q => {
    const y = q.get('y'); if (y != null) return y;
    const cy = +A.settings.cur_year, has = A.memo('yearsWithData', () => [...new Set(A.recs.map(r => +r.year).filter(Boolean))].sort((a, b) => b - a));
    if (cy && has.includes(cy)) return String(cy);
    return has.length ? String(has[0]) : String(cy || 'all');
  };
  const qs = o => { const p = new URLSearchParams(); Object.keys(o).forEach(k => { if (o[k] !== '' && o[k] != null) p.set(k, o[k]); }); const s = p.toString(); return s ? '?' + s : ''; };
  const isHigh = r => /ชาติ/.test(A.lk(r.level_id).name);
  const avatar = (n, size) => `<span class="avatar" style="${A.avatarBg(n)};${size ? `width:${size}rem;height:${size}rem;font-size:${size / 2.4}rem;border-radius:${size / 2.6}rem` : ''}">${esc(A.initials(n))}</span>`;
  A.avatar = avatar;
  const goList = f => { location.hash = '#/list' + qs(f); };

  /* ================================================================ */
  /* แดชบอร์ด                                                            */
  /* ================================================================ */
  A.page('dash', async (view, args, q) => {
    killCharts();
    const y = curYear(q), t = q.get('t') || '';
    const st = 'counted';
    const f = { y: y === 'all' ? '' : y, t, st };
    const recs = A.filter(f);
    const prev = y !== 'all' ? A.filter({ y: String(+y - 1), t, st }) : null;
    const ppl = A.peopleStats(recs);
    const stu = ppl.filter(p => p.t === 's' && p.recs.length > p.coach), tch = ppl.filter(p => p.t === 't' && p.recs.length > p.coach);
    const files = recs.reduce((a, r) => a + r.files.length, 0), score = recs.reduce((a, r) => a + A.score(r), 0);
    const high = recs.filter(isHigh).length;
    const pstat = prev ? (() => { const pp = A.peopleStats(prev); return { n: prev.length, s: pp.filter(p => p.t === 's' && p.recs.length > p.coach).length, t: pp.filter(p => p.t === 't' && p.recs.length > p.coach).length, h: prev.filter(isHigh).length, f: prev.reduce((a, r) => a + r.files.length, 0), sc: prev.reduce((a, r) => a + A.score(r), 0) }; })() : null;
    const delta = (cur, old) => { if (old == null) return ''; if (!old) return cur ? '<p class="kd up"><i class="fa-solid fa-arrow-trend-up"></i> ใหม่ในปีนี้</p>' : '<p class="kd muted">&nbsp;</p>'; const d = Math.round((cur - old) / old * 100); return `<p class="kd ${d >= 0 ? 'up' : 'down'}"><i class="fa-solid fa-arrow-${d >= 0 ? 'up' : 'down'}"></i> ${Math.abs(d)}% จากปีก่อน (${nf(old)})</p>`; };
    const kpi = (icon, c, label, v, d) => `<div class="card kpi fade-in" style="color:${c}"><div class="ki" style="background:linear-gradient(135deg,${c},${c}cc)"><i class="fa-solid fa-${icon}"></i></div><p class="kv" style="color:var(--fg)" data-count="${v}">0</p><p class="kl">${label}</p>${d || ''}</div>`;
    const hour = new Date().getHours(), greet = hour < 12 ? 'สวัสดีตอนเช้า' : hour < 17 ? 'สวัสดีตอนบ่าย' : 'สวัสดีตอนเย็น';
    const href = (yy, tt) => '#/dash' + qs({ y: yy, t: tt });
    view.innerHTML = `
      ${A.weak ? `<div class="warn mb4 flex ic g3"><i class="fa-solid fa-shield-halved xl"></i><span class="f1">บัญชีนี้ยังใช้รหัสผ่านเริ่มต้น (admin1234) — กรุณาเปลี่ยนรหัสผ่านทันที</span><a href="#/profile" class="btn btn-gold btn-sm">เปลี่ยนรหัสผ่าน</a></div>` : ''}
      <section class="hero fade-in">
        <span class="orb" style="width:16rem;height:16rem;right:-5rem;top:-7rem"></span><span class="orb" style="width:8rem;height:8rem;right:9rem;bottom:-4rem;opacity:.6"></span>
        <i class="fa-solid fa-trophy float" style="right:2rem;top:1rem"></i><i class="fa-solid fa-medal float" style="right:9rem;top:3.5rem;font-size:3rem;animation-delay:-3s"></i>
        <p class="sub sm">${greet}${A.me ? ', ' + esc(A.me.name) : ''} 👋</p>
        <h1 class="mt1">แดชบอร์ดผลงานและรางวัล</h1>
        <p class="sub sm mt1">${esc(A.settings.motto || '')} · ${esc(A.settings.school || '')}</p>
        <div class="mt4 rel">${yearChips(y, yy => href(yy, ''))}</div>
        <div class="flex g2 wrap mt2 rel ic">
          ${y !== 'all' ? ['', '1', '2'].map(tt => `<a class="chip ${t === tt ? 'on' : ''}" href="${href(y, tt)}">${tt ? 'ภาคเรียนที่ ' + tt : 'ทั้งปีการศึกษา'}</a>`).join('') : ''}
        </div>
      </section>
      <div class="grid gc2 md-gc3 xl-gc6 mt4">
        ${kpi('trophy', '#f59e0b', 'ผลงาน / รางวัลทั้งหมด', recs.length, pstat && delta(recs.length, pstat.n))}
        ${kpi('user-graduate', '#0ea5e9', 'นักเรียนที่ได้รับรางวัล (คน)', stu.length, pstat && delta(stu.length, pstat.s))}
        ${kpi('chalkboard-user', '#8b5cf6', 'ครูที่ได้รับรางวัล (คน)', tch.length, pstat && delta(tch.length, pstat.t))}
        ${kpi('flag', '#ef4444', 'ระดับชาติขึ้นไป', high, pstat && delta(high, pstat.h))}
        ${kpi('images', '#10b981', 'ไฟล์เกียรติบัตร / ผลงาน', files, pstat && delta(files, pstat.f))}
        ${kpi('star', '#eab308', 'คะแนนผลงานรวม', score, pstat && delta(score, pstat.sc))}
      </div>
      ${recs.length ? `
      <div class="grid md-gc2 xl-gc3 mt4">
        <div class="card md-span2 xl-span2"><div class="card-h"><p class="card-t"><i class="fa-solid fa-chart-column"></i>${y === 'all' ? 'ผลงานรายปีการศึกษา' : 'ผลงานรายเดือน'} <span class="xs muted b6">(แยกตามผลงานของ)</span></p></div><div class="chart-box"><canvas id="c-month"></canvas></div></div>
        <div class="card"><div class="card-h"><p class="card-t"><i class="fa-solid fa-chart-pie"></i>สัดส่วนตามระดับ</p></div><div class="chart-box"><canvas id="c-level"></canvas></div></div>
        <div class="card"><div class="card-h"><p class="card-t"><i class="fa-solid fa-users"></i>ผลงานของ</p></div><div class="chart-box"><canvas id="c-kind"></canvas></div></div>
        <div class="card md-span2 xl-span2"><div class="card-h"><p class="card-t"><i class="fa-solid fa-layer-group"></i>ตามประเภทผลงาน</p></div><div class="chart-box tall"><canvas id="c-cat"></canvas></div></div>
        <div class="card md-span2 xl-span2"><div class="card-h"><p class="card-t"><i class="fa-solid fa-book-open"></i>ตามกลุ่มสาระ / งานที่รับผิดชอบ</p></div><div class="chart-box tall"><canvas id="c-group"></canvas></div></div>
        <div class="card"><div class="card-h"><p class="card-t"><i class="fa-solid fa-medal"></i>รางวัลที่ได้รับ</p></div><div class="chart-box tall"><canvas id="c-award"></canvas></div></div>
        <div class="card"><div class="card-h"><p class="card-t"><i class="fa-solid fa-school"></i>นักเรียนได้รางวัล ตามระดับชั้น</p></div><div class="chart-box"><canvas id="c-grade"></canvas></div></div>
        <div class="card md-span2 xl-span2"><div class="card-h"><p class="card-t"><i class="fa-solid fa-chart-simple"></i>เปรียบเทียบรายปีการศึกษา (แยกตามระดับ)</p></div><div class="chart-box"><canvas id="c-years"></canvas></div></div>
      </div>
      <div class="grid md-gc2 xl-gc3 mt4">
        <div class="card p4"><p class="card-t mb2"><i class="fa-solid fa-user-graduate"></i>นักเรียนดีเด่น</p>${miniLb(stu)}<a href="#/hall${qs({ y })}" class="btn btn-soft btn-sm w100 mt2">ดูหอเกียรติยศ</a></div>
        <div class="card p4"><p class="card-t mb2"><i class="fa-solid fa-chalkboard-user"></i>ครูดีเด่น</p>${miniLb(tch)}<a href="#/people?t=t${y !== 'all' ? '&y=' + y : ''}" class="btn btn-soft btn-sm w100 mt2">ดูทั้งหมด</a></div>
        <div class="card p4 md-span2 xl-span2" style="grid-column:auto"><p class="card-t mb2"><i class="fa-solid fa-person-chalkboard"></i>ครูผู้ฝึกสอน / ควบคุม</p>${miniLb(ppl.filter(p => p.coach), true)}</div>
      </div>
      <div class="flex ic jb mt5 mb3"><h2 class="lg b8"><i class="fa-solid fa-bolt ink"></i> ผลงานล่าสุด</h2><a href="#/list${qs({ y: y === 'all' ? '' : y, t })}" class="btn btn-ghost btn-sm">ดูทั้งหมด <i class="fa-solid fa-arrow-right"></i></a></div>
      <div class="grid gauto">${recs.slice(0, 8).map(A.recCard).join('')}</div>`
      : `<div class="card mt4">${empty(`ยังไม่มีผลงานใน${y === 'all' ? 'ระบบ' : 'ปีการศึกษา ' + y}${A.canAdd() ? '<br><a href="#/add" class="btn btn-primary mt4"><i class="fa-solid fa-circle-plus"></i> บันทึกผลงาน</a>' : ''}`, 'trophy')}</div>`}`;
    A.countUp(view);
    if (!recs.length) return;
    const fy = y === 'all' ? '' : y;
    const base = { y: fy, t };
    const kinds = ['s', 't', 'o'];
    // 1) รายเดือน / รายปี
    if (y === 'all') {
      const ys = A.years().slice().reverse();
      chart($('#c-month', view), { type: 'bar', data: { labels: ys.map(v => 'ปี ' + v), datasets: kinds.map(k => ({ label: KIND[k].name, data: ys.map(v => recs.filter(r => +r.year === v && r.kind === k).length), backgroundColor: KIND[k].color, borderRadius: 6, maxBarThickness: 44 })) }, options: { scales: { x: { stacked: true }, y: { stacked: true } }, plugins: { legend: { display: true, position: 'bottom' } } } }, i => goList({ ...base, y: ys[i] }));
    } else {
      const months = [4, 5, 6, 7, 8, 9, 10, 11, 0, 1, 2, 3];
      const mOf = r => +(r.date || '').slice(5, 7) - 1;
      chart($('#c-month', view), { type: 'bar', data: { labels: months.map(m => A.MS[m]), datasets: kinds.map(k => ({ label: KIND[k].name, data: months.map(m => recs.filter(r => mOf(r) === m && r.kind === k).length), backgroundColor: KIND[k].color, borderRadius: 6, maxBarThickness: 40 })) }, options: { scales: { x: { stacked: true }, y: { stacked: true } }, plugins: { legend: { display: true, position: 'bottom' } } } }, i => {
        const m = months[i], yr = +y - 543 + (m < 4 ? 1 : 0), mm = String(m + 1).padStart(2, '0');
        goList({ ...base, from: `${yr}-${mm}-01`, to: `${yr}-${mm}-31` });
      });
    }
    // 2) ระดับ
    const lvls = A.L('level', true).filter(l => recs.some(r => r.level_id === l.id));
    chart($('#c-level', view), { type: 'doughnut', data: { labels: lvls.map(l => l.name), datasets: [{ data: lvls.map(l => recs.filter(r => r.level_id === l.id).length), backgroundColor: lvls.map(l => l.color), borderWidth: 2, borderColor: css('--card') }] } }, i => goList({ ...base, l: lvls[i].id }));
    // 3) ผลงานของ
    chart($('#c-kind', view), { type: 'doughnut', data: { labels: kinds.map(k => KIND[k].name), datasets: [{ data: kinds.map(k => recs.filter(r => r.kind === k).length), backgroundColor: kinds.map(k => KIND[k].color), borderWidth: 2, borderColor: css('--card') }] } }, i => goList({ ...base, k: kinds[i] }));
    // 4) ประเภท / กลุ่มสาระ / รางวัล (แท่งแนวนอน เรียงมากไปน้อย)
    const hbar = (id, kind, key, fkey) => {
      const ls = A.L(kind, true).map(l => ({ l, n: recs.filter(r => r[key] === l.id).length })).filter(x => x.n).sort((a, b) => b.n - a.n);
      const box = $('#' + id, view).parentElement; box.style.height = Math.max(240, ls.length * 34 + 40) + 'px';
      chart($('#' + id, view), { type: 'bar', data: { labels: ls.map(x => x.l.name), datasets: [{ data: ls.map(x => x.n), backgroundColor: ls.map(x => x.l.color), borderRadius: 7, maxBarThickness: 26 }] }, options: { indexAxis: 'y' } }, i => goList({ ...base, [fkey]: ls[i].l.id }));
    };
    hbar('c-cat', 'cat', 'cat_id', 'c'); hbar('c-group', 'group', 'group_id', 'g'); hbar('c-award', 'award', 'award_id', 'a');
    // 5) ระดับชั้น
    const gOf = p => (/ม\.\s*(\d)/.exec(p.c || '') || [])[1] || '0';
    const gcount = g => recs.reduce((a, r) => a + r.people.filter(p => p.t === 's' && gOf(p) === String(g)).length, 0);
    const grades = [1, 2, 3, 4, 5, 6].concat(gcount(0) ? [0] : []);
    chart($('#c-grade', view), { type: 'bar', data: { labels: grades.map(g => g ? 'ม.' + g : 'ไม่ระบุชั้น'), datasets: [{ data: grades.map(gcount), backgroundColor: ['#38bdf8', '#22c55e', '#f59e0b', '#ec4899', '#8b5cf6', '#ef4444', '#94a3b8'], borderRadius: 8, maxBarThickness: 42 }] } }, i => goList({ ...base, lv: grades[i] }));
    // 6) เปรียบเทียบรายปี
    const ys = A.years().slice(0, 6).reverse(), all = A.filter({ t, st });
    const lv2 = A.L('level', true).filter(l => all.some(r => r.level_id === l.id));
    chart($('#c-years', view), { type: 'bar', data: { labels: ys.map(v => 'ปี ' + v), datasets: lv2.map(l => ({ label: l.name, data: ys.map(v => all.filter(r => +r.year === v && r.level_id === l.id).length), backgroundColor: l.color, borderRadius: 5, maxBarThickness: 48 })) }, options: { scales: { x: { stacked: true }, y: { stacked: true } }, plugins: { legend: { display: true, position: 'bottom' } } } }, (i, di) => goList({ y: ys[i], l: lv2[di].id, t }));
  });
  function miniLb(list, coach) {
    const top = list.slice().sort((a, b) => coach ? b.coach - a.coach || b.score - a.score : b.score - a.score || b.recs.length - a.recs.length).slice(0, 5);
    if (!top.length) return '<p class="sm muted center p4">ยังไม่มีข้อมูล</p>';
    const max = coach ? top[0].coach : top[0].score;
    return top.map((p, i) => `<a href="#/p/${encodeURIComponent(p.key)}" class="lb"><span class="rank r${i + 1}">${i + 1}</span>${avatar(p.n)}<span class="f1" style="min-width:0"><p class="b7 sm trunc">${esc(p.n)}</p><p class="xs muted">${p.c ? esc(p.c) + ' · ' : ''}${coach ? `ฝึกสอน ${nf(p.coach)} รายการ` : `${nf(p.recs.length - p.coach)} รางวัล · ${nf(p.score)} คะแนน`}</p><div class="bar mt1"><i style="width:${Math.round((coach ? p.coach : p.score) / max * 100)}%"></i></div></span></a>`).join('');
  }

  /* ================================================================ */
  /* ค้นหาผลงาน                                                          */
  /* ================================================================ */
  const FKEYS = ['q', 'y', 't', 'l', 'c', 'g', 'a', 'k', 'st', 'cls', 'lv', 'from', 'to', 'who', 'img', 's'];
  A.page('list', async (view, args, q) => {
    const f = {}; FKEYS.forEach(k => { f[k] = q.get(k) || ''; });
    let mode = A.LS.get('cert2_view', 'grid'), shown = 24, selMode = false;
    const opt = (list, cur, all) => `<option value="">${all}</option>` + list.map(x => `<option value="${esc(x[0])}" ${String(cur) === String(x[0]) ? 'selected' : ''}>${esc(x[1])}</option>`).join('');
    const lkOpt = (kind, cur, all) => opt(A.L(kind, true).map(l => [l.id, l.name]), cur, all);
    const adv = ['a', 'k', 'cls', 'lv', 'from', 'to', 'img'].some(k => f[k]);
    view.innerHTML = pageH('magnifying-glass', 'ค้นหาผลงาน', `<button class="btn btn-ghost btn-sm" data-csv><i class="fa-solid fa-file-csv"></i> ส่งออก CSV</button><button class="btn btn-ghost btn-sm" data-print><i class="fa-solid fa-print"></i> พิมพ์</button>${A.can('approver') ? '<button class="btn btn-ghost btn-sm" data-selmode><i class="fa-regular fa-square-check"></i> เลือกเพื่อลบหลายรายการ</button>' : ''}`) + `
      <div class="card p4">
        <div class="rel"><i class="fa-solid fa-magnifying-glass muted" style="position:absolute;left:1rem;top:50%;transform:translateY(-50%)"></i><input class="inp" data-f="q" value="${esc(f.q)}" placeholder="ค้นหา ชื่อผลงาน ชื่อนักเรียน/ครู ชั้น หน่วยงาน... (พิมพ์หลายคำได้)" style="padding-left:2.6rem;min-height:3rem;font-size:1rem"></div>
        <div class="grid gc2 md-gc4 mt3" style="gap:.6rem">
          <select class="inp" data-f="y">${opt(A.years().map(v => [v, 'ปีการศึกษา ' + v]), f.y, 'ทุกปีการศึกษา')}</select>
          <select class="inp" data-f="t">${opt([['1', 'ภาคเรียนที่ 1'], ['2', 'ภาคเรียนที่ 2'], ['3', 'ภาคฤดูร้อน']], f.t, 'ทุกภาคเรียน')}</select>
          <select class="inp" data-f="l">${lkOpt('level', f.l, 'ทุกระดับ')}</select>
          <select class="inp" data-f="c">${lkOpt('cat', f.c, 'ทุกประเภทผลงาน')}</select>
          <select class="inp md-span2" data-f="g">${lkOpt('group', f.g, 'ทุกกลุ่มสาระ / งาน')}</select>
          <select class="inp" data-f="s">${opt([['new', 'เรียง: ล่าสุด'], ['old', 'เรียง: เก่าสุด'], ['score', 'เรียง: คะแนนสูงสุด'], ['title', 'เรียง: ชื่อ ก-ฮ']], f.s || 'new', '').replace('<option value="">', '<option value="" hidden>')}</select>
          <button class="btn btn-ghost" data-adv><i class="fa-solid fa-sliders"></i> ตัวกรองเพิ่มเติม</button>
        </div>
        <div class="grid gc2 md-gc4 mt3 ${adv ? '' : 'hide'}" data-advbox style="gap:.6rem">
          <select class="inp" data-f="a">${lkOpt('award', f.a, 'ทุกรางวัล')}</select>
          <select class="inp" data-f="k">${opt(Object.keys(KIND).map(k => [k, 'ผลงาน' + KIND[k].name]), f.k, 'ผลงานของทุกกลุ่ม')}</select>
          <select class="inp" data-f="cls">${opt(A.classes.map(c => [c, 'ชั้น ' + c]), f.cls, 'ทุกชั้นเรียน')}</select>
          <select class="inp" data-f="lv">${opt([1, 2, 3, 4, 5, 6].map(v => [v, 'ระดับชั้น ม.' + v]), f.lv, 'ทุกระดับชั้น')}</select>
          <label class="flex ic g2"><span class="xs b7 muted nowrap">ตั้งแต่</span><input type="date" class="inp" data-f="from" value="${esc(f.from)}"></label>
          <label class="flex ic g2"><span class="xs b7 muted nowrap">ถึง</span><input type="date" class="inp" data-f="to" value="${esc(f.to)}"></label>
          <label class="flex ic g2 b6 sm"><input type="checkbox" class="chk" data-f="img" ${f.img ? 'checked' : ''}> เฉพาะที่มีไฟล์แนบ</label>
        </div>
        ${f.who ? `<div class="info mt3 flex ic g2"><i class="fa-solid fa-user"></i><span class="f1">เฉพาะผลงานของ: ${esc(whoName(f.who))}</span><button class="btn btn-ghost btn-sm" data-clrwho>ยกเลิก</button></div>` : ''}
      </div>
      <div class="flex ic jb wrap g2 mt4 mb3"><p class="sm b6 muted" data-sum></p>
        <div class="flex g2 ic"><button class="btn btn-ghost btn-sm" data-clear><i class="fa-solid fa-eraser"></i> ล้างตัวกรอง</button>
        <div class="seg"><button data-mode="grid" class="${mode === 'grid' ? 'on' : ''}" title="การ์ด"><i class="fa-solid fa-grip"></i></button><button data-mode="rows" class="${mode === 'rows' ? 'on' : ''}" title="รายการ"><i class="fa-solid fa-list"></i></button></div></div></div>
      <div class="hide warn mb3 flex ic g2 wrap" data-bulk><span class="f1"><b data-nsel>0</b> รายการที่เลือก</span><button class="btn btn-ghost btn-sm" data-selall>เลือกทั้งหมดที่แสดง</button><button class="btn btn-danger btn-sm" data-bulkdel><i class="fa-solid fa-trash"></i> ลบ</button></div>
      <div data-res></div><div class="center mt4" data-more></div>`;
    let list = [];
    const sel = new Set();
    const sortFn = { new: null, old: (a, b) => (a.date || '').localeCompare(b.date || ''), score: (a, b) => A.score(b) - A.score(a) || (b.date || '').localeCompare(a.date || ''), title: (a, b) => a.title.localeCompare(b.title, 'th') };
    const draw = () => {
      list = A.filter(f); if (sortFn[f.s]) list = list.slice().sort(sortFn[f.s]);
      const stu = new Set(), fl = list.reduce((a, r) => { r.people.forEach(p => { if (p.t === 's') stu.add(A.pkey(p)); }); return a + r.files.length; }, 0);
      $('[data-sum]', view).innerHTML = `พบ <b class="ink">${nf(list.length)}</b> รายการ · นักเรียน ${nf(stu.size)} คน · ไฟล์ ${nf(fl)} ไฟล์`;
      const part = list.slice(0, shown);
      $('[data-res]', view).innerHTML = !list.length ? `<div class="card">${empty('ไม่พบผลงานตามเงื่อนไข', 'magnifying-glass')}</div>`
        : mode === 'grid' && !selMode ? `<div class="grid gauto">${part.map(A.recCard).join('')}</div>` : `<div class="card" style="overflow:hidden">${part.map(r => A.recLine(r, selMode)).join('')}</div>`;
      $$('[data-sel]', view).forEach(c => { c.checked = sel.has(c.dataset.sel); });
      $('[data-more]', view).innerHTML = list.length > shown ? `<button class="btn btn-ghost" data-showmore>แสดงเพิ่ม (${nf(list.length - shown)} รายการ)</button>` : '';
    };
    const sync = A.debounce(() => { shown = 24; A.setQuery(f, true); draw(); }, 200);
    view.addEventListener('input', e => { const el = e.target.closest('[data-f]'); if (!el) return; f[el.dataset.f] = el.type === 'checkbox' ? (el.checked ? '1' : '') : el.value; el.dataset.f === 'q' ? sync() : (shown = 24, A.setQuery(f, true), draw()); });
    view.addEventListener('change', e => { const c = e.target.closest('[data-sel]'); if (c) { c.checked ? sel.add(c.dataset.sel) : sel.delete(c.dataset.sel); $('[data-nsel]', view).textContent = sel.size; } });
    view.addEventListener('click', async e => {
      const t = e.target;
      if (t.closest('[data-sel]')) return;
      const go = t.closest('[data-go]'); if (go && !selMode) { location.hash = '#/r/' + go.dataset.go; return; }
      if (go && selMode) { const c = $('[data-sel]', go); c.checked = !c.checked; c.dispatchEvent(new Event('change', { bubbles: true })); return; }
      if (t.closest('[data-adv]')) $('[data-advbox]', view).classList.toggle('hide');
      if (t.closest('[data-mode]')) { mode = t.closest('[data-mode]').dataset.mode; A.LS.set('cert2_view', mode); $$('[data-mode]', view).forEach(b => b.classList.toggle('on', b.dataset.mode === mode)); draw(); }
      if (t.closest('[data-showmore]')) { shown += 48; draw(); }
      if (t.closest('[data-clear]')) { location.hash = '#/list'; }
      if (t.closest('[data-clrwho]')) { f.who = ''; A.setQuery(f, true); A.render(true); }
      if (t.closest('[data-csv]')) A.csv(`ผลงาน_${A.today()}.csv`, [A.recHead, ...list.map(A.recRow)]);
      if (t.closest('[data-print]')) printList(list, 'ทะเบียนผลงานและรางวัล');
      if (t.closest('[data-selmode]')) { selMode = !selMode; sel.clear(); $('[data-bulk]', view).classList.toggle('hide', !selMode); $('[data-nsel]', view).textContent = 0; draw(); }
      if (t.closest('[data-selall]')) { list.slice(0, shown).forEach(r => sel.add(r.id)); $('[data-nsel]', view).textContent = sel.size; draw(); }
      if (t.closest('[data-bulkdel]') && sel.size) { if (await A.confirm(`ลบ ${sel.size} รายการ พร้อมไฟล์แนบทั้งหมด? (ไฟล์จะย้ายไปถังขยะของ Drive กู้คืนได้ภายใน 30 วัน)`, { danger: true, ok: 'ลบ' })) { const r = await A.run('กำลังลบ...', () => A.api('del', { ids: [...sel] })); A.applyWrite(r); sel.clear(); A.toast('ลบแล้ว'); draw(); } }
    });
    draw();
  });
  function whoName(key) { const [t, ...rest] = key.split(':'); const id = rest.join(':'); if (t === 's') return (A.stuById.get(id) || {}).name || personFromRecs(key) || id; if (t === 't') return A.userName(id); return id; }
  function personFromRecs(key) { for (const r of A.recs) { const p = r.people.concat(r.coaches).find(x => A.pkey(x) === key); if (p) return p.n; } return ''; }
  function printList(list, title, sub) {
    A.print(`<h1>${esc(title)}</h1><p>${esc(A.settings.school || '')}${sub ? ' · ' + esc(sub) : ''} · พิมพ์เมื่อ ${fmtDT(new Date().toISOString())} · จำนวน ${nf(list.length)} รายการ</p>
      <table class="mt3"><thead><tr><th>#</th><th>วันที่</th><th>ชื่อผลงาน / รางวัล</th><th>ระดับ</th><th>ผู้ได้รับ</th><th>ครูผู้ฝึกสอน</th></tr></thead><tbody>
      ${list.map((r, i) => `<tr><td>${i + 1}</td><td style="white-space:nowrap">${fmtD(r.date)}</td><td><b>${esc(r.title)}</b><br>${esc([A.lk(r.award_id).id ? A.lk(r.award_id).name : '', r.award_text].filter(Boolean).join(' · '))}${r.organizer ? '<br><small>' + esc(r.organizer) + '</small>' : ''}</td><td>${esc(A.lk(r.level_id).name)}</td><td>${r.people.map(p => esc(p.n) + (p.c ? ` (${esc(p.c)})` : '')).join('<br>')}</td><td>${r.coaches.map(p => esc(p.n)).join('<br>')}</td></tr>`).join('')}</tbody></table>`);
  }
  A.printList = printList;

  /* ================================================================ */
  /* รายละเอียดผลงาน                                                      */
  /* ================================================================ */
  A.canEdit = r => !!A.me && (A.can('approver') || (A.me.role === 'teacher' && r.created_by === A.me.id));
  A.page('r', async (view, args) => {
    const r = A.byId.get(args[0]);
    if (!r) { view.innerHTML = `<div class="card">${empty('ไม่พบผลงานนี้ (อาจถูกลบไปแล้ว)', 'circle-question')}<div class="center pb4" style="padding-bottom:1.5rem"><a href="#/list" class="btn btn-primary">ไปหน้าค้นหา</a></div></div>`; return; }
    const l = A.lk(r.level_id), c = A.lk(r.cat_id), g = A.lk(r.group_id), canE = A.canEdit(r);
    const filesOf = i => r.files.filter(f => f.p === i).length;
    const person = (p, i, coach) => `<a href="${A.plink(p)}" class="lb">${avatar(p.n)}<span class="f1" style="min-width:0"><p class="b7 sm trunc">${esc(p.n)}</p><p class="xs muted">${coach ? 'ครูผู้ฝึกสอน / ควบคุม' : p.t === 's' ? 'นักเรียน' + (p.c ? ' ชั้น ' + esc(p.c) : '') : p.t === 't' ? 'ครู / บุคลากร' : 'บุคคล / ทีม'}${!coach && filesOf(i) ? ` · <i class="fa-regular fa-image"></i> ${filesOf(i)}` : ''}</p></span><i class="fa-solid fa-chevron-right xs muted"></i></a>`;
    const row = (k, v) => v ? `<div class="flex g3 p3" style="border-bottom:1px solid var(--border)"><span class="sm muted b6" style="width:7.5rem;flex-shrink:0">${k}</span><span class="sm b6 f1" style="word-break:break-word">${v}</span></div>` : '';
    view.innerHTML = `
      <div class="flex ic g2 mb3 wrap"><button class="btn btn-ghost btn-sm" onclick="history.length > 1 ? history.back() : (location.hash='#/list')"><i class="fa-solid fa-arrow-left"></i> ย้อนกลับ</button><span class="f1"></span>
        <button class="btn btn-ghost btn-sm" data-copy title="คัดลอกลิงก์"><i class="fa-solid fa-link"></i></button>
        <button class="btn btn-ghost btn-sm" data-print><i class="fa-solid fa-print"></i> พิมพ์</button>
        ${A.canAdd() ? `<a class="btn btn-ghost btn-sm" href="#/add?from=${r.id}" title="สร้างรายการใหม่โดยใช้ข้อมูลนี้เป็นแบบ"><i class="fa-regular fa-copy"></i> ใช้เป็นแบบ</a>` : ''}
        ${canE ? `<a class="btn btn-soft btn-sm" href="#/edit/${r.id}"><i class="fa-solid fa-pen"></i> แก้ไข</a><button class="btn btn-danger btn-sm" data-del><i class="fa-solid fa-trash"></i></button>` : ''}</div>
      <section class="hero fade-in" style="background:linear-gradient(120deg,${l.color},${c.color});color:#fff">
        <span class="orb" style="width:14rem;height:14rem;right:-4rem;top:-6rem"></span><i class="fa-solid fa-${l.icon} float" style="right:1.6rem;top:1rem;opacity:.25"></i>
        <div class="flex g2 wrap rel"><span class="lvl-tag" style="background:rgba(0,0,0,.25)"><i class="fa-solid fa-${l.icon}"></i>${esc(l.name)}</span>${r.award_id ? `<span class="lvl-tag" style="background:rgba(255,255,255,.25)"><i class="fa-solid fa-${A.lk(r.award_id).icon}"></i>${esc(A.lk(r.award_id).name)}</span>` : ''}<span class="lvl-tag" style="background:rgba(0,0,0,.18)"><i class="fa-solid fa-${(KIND[r.kind] || KIND.s).icon}"></i>ผลงาน${(KIND[r.kind] || KIND.s).name}</span></div>
        <h1 class="mt3" style="color:#fff">${esc(r.title)}</h1>
        ${r.award_text ? `<p class="lg b7 mt1 rel">${esc(r.award_text)}</p>` : ''}
        <p class="sm b6 mt2 rel" style="opacity:.92"><i class="fa-regular fa-calendar"></i> ${fmtD(r.date, true)} · ปีการศึกษา ${esc(r.year)} ${A.termName(r.term)}${r.organizer ? ` · <i class="fa-solid fa-building"></i> ${esc(r.organizer)}` : ''}</p>
      </section>
      <div class="grid xl-gc3 mt4">
        <div class="card p4 xl-span2">
          <p class="card-t mb3"><i class="fa-solid fa-images"></i>เกียรติบัตร / ไฟล์ผลงาน <span class="badge">${r.files.length}</span></p>
          ${r.files.length ? `<div class="thumbs">${r.files.map((f, i) => `<div class="thumb" data-lb="${i}">${f.m === 'application/pdf' ? `${A.CFG.FILE_BASE ? '' : A.imgTag(f, 300)}<div class="pdf" style="${A.CFG.FILE_BASE ? '' : 'background:rgba(255,255,255,.0);justify-content:flex-end;padding-bottom:.4rem;font-size:1.1rem'}"><i class="fa-solid fa-file-pdf"></i></div>` : A.imgTag(f, 300)}${f.p >= 0 && r.people[f.p] ? `<span class="who">${esc(r.people[f.p].n)}</span>` : ''}</div>`).join('')}</div>`
          : `<p class="sm muted center p4">ไม่มีไฟล์แนบ${canE ? ` — <a href="#/edit/${r.id}" class="ink b7">แนบไฟล์</a>` : ''}</p>`}
        </div>
        <div class="card p4">
          <p class="card-t mb2"><i class="fa-solid fa-user-group"></i>ผู้ได้รับรางวัล <span class="badge">${r.people.length}</span></p>
          <div style="max-height:22rem;overflow:auto">${r.people.map((p, i) => person(p, i)).join('')}</div>
          ${r.coaches.length ? `<p class="card-t mb2 mt3"><i class="fa-solid fa-person-chalkboard"></i>ครูผู้ฝึกสอน / ควบคุม</p>${r.coaches.map(p => person(p, -1, true)).join('')}` : ''}
        </div>
      </div>
      <div class="card mt4" style="overflow:hidden">
        <div class="card-h" style="padding-bottom:.6rem"><p class="card-t"><i class="fa-solid fa-circle-info"></i>ข้อมูลผลงาน</p></div>
        ${row('ประเภทผลงาน', `<span class="flex ic g2"><span class="lkdot" style="background:${c.color}"></span>${esc(c.name)}</span>`)}
        ${row('กลุ่มสาระ / งาน', `<span class="flex ic g2"><span class="lkdot" style="background:${g.color}"></span>${esc(g.name)}</span>`)}
        ${row('ระดับ', esc(l.name))}${row('คะแนนผลงาน', `${nf(A.score(r))} คะแนน <span class="xs muted">(ระดับ ${l.points} × รางวัล ${r.award_id ? A.lk(r.award_id).points : 1})</span>`)}
        ${row('หน่วยงานที่มอบ', esc(r.organizer))}
        ${row('ลิงก์', r.link ? `<a href="${esc(r.link)}" target="_blank" rel="noopener" class="ink" style="word-break:break-all">${esc(r.link)}</a>` : '')}
        ${row('หมายเหตุ', esc(r.note).replace(/\n/g, '<br>'))}
        ${row('บันทึกโดย', `${esc(A.recBy(r))} · ${fmtDT(r.created_at)}`)}
        ${r.updated_at && r.updated_at !== r.created_at ? row('แก้ไขล่าสุด', `${esc(A.userName(r.updated_by))} · ${fmtDT(r.updated_at)}`) : ''}
      </div>`;
    view.onclick = async e => {
      const t = e.target;
      const lb = t.closest('[data-lb]'); if (lb) return A.recLightbox(r, +lb.dataset.lb);
      if (t.closest('[data-copy]')) { try { await navigator.clipboard.writeText(location.href); A.toast('คัดลอกลิงก์แล้ว'); } catch (x) { A.toast('คัดลอกไม่ได้', 'err'); } }
      if (t.closest('[data-print]')) printRec(r);
      if (t.closest('[data-del]')) {
        if (!(await A.confirm(`ลบผลงาน "${esc(r.title)}" พร้อมไฟล์แนบ ${r.files.length} ไฟล์?<br><span class="sm muted">ไฟล์จะย้ายไปถังขยะของ Google Drive (กู้คืนได้ภายใน 30 วัน)</span>`, { danger: true, ok: 'ลบผลงาน' }))) return;
        const res = await A.run('กำลังลบ...', () => A.api('del', { ids: [r.id] })); A.applyWrite(res); A.toast('ลบแล้ว'); location.hash = '#/list';
      }
    };
  });
  function printRec(r) {
    const imgs = r.files.filter(f => /^image\//.test(f.m));
    A.print(`<h1>${esc(r.title)}</h1><p>${esc(A.settings.school || '')}</p>
      <table class="mt3 pg"><tbody>
        <tr><th style="width:28%">รางวัล</th><td>${esc([A.lk(r.award_id).id ? A.lk(r.award_id).name : '', r.award_text].filter(Boolean).join(' · ') || '-')}</td></tr>
        <tr><th>ระดับ</th><td>${esc(A.lk(r.level_id).name)}</td></tr><tr><th>ประเภทผลงาน</th><td>${esc(A.lk(r.cat_id).name)}</td></tr>
        <tr><th>กลุ่มสาระ / งาน</th><td>${esc(A.lk(r.group_id).name)}</td></tr><tr><th>วันที่ได้รับ</th><td>${fmtD(r.date, true)} (ปีการศึกษา ${esc(r.year)} ${A.termName(r.term)})</td></tr>
        <tr><th>หน่วยงานที่มอบ</th><td>${esc(r.organizer || '-')}</td></tr>
        <tr><th>ผู้ได้รับ</th><td>${r.people.map((p, i) => `${i + 1}. ${esc(p.n)}${p.c ? ` (${esc(p.c)})` : ''}`).join('<br>')}</td></tr>
        ${r.coaches.length ? `<tr><th>ครูผู้ฝึกสอน</th><td>${r.coaches.map(p => esc(p.n)).join('<br>')}</td></tr>` : ''}
      </tbody></table>
      ${imgs.length ? `<h2>เกียรติบัตร / ภาพผลงาน</h2><div class="pimgs">${imgs.map(f => `<img src="${A.img(f.id, 1000)}" referrerpolicy="no-referrer">`).join('')}</div>` : ''}`);
  }

  /* ================================================================ */
  /* รายบุคคล                                                            */
  /* ================================================================ */
  A.page('people', async (view, args, q) => {
    const tab = q.get('t') || 's', y = q.get('y') || '', cls = q.get('cls') || '';
    let qq = q.get('q') || '', all = q.get('all') === '1', shown = 60;
    const stats = A.peopleStats(A.filter({ y, st: 'counted' }));
    const tabs = [['s', 'นักเรียน', 'user-graduate'], ['t', 'ครู / บุคลากร', 'chalkboard-user'], ['x', 'บุคคลอื่น / ทีม', 'people-group']];
    const href = o => '#/people' + qs(Object.assign({ t: tab, y, cls, all: all ? 1 : '' }, o));
    view.innerHTML = pageH('id-card', 'แฟ้มสะสมผลงานรายบุคคล', '', 'คลิกชื่อเพื่อดูแฟ้มผลงาน เกียรติบัตรทั้งหมด และพิมพ์แฟ้มสะสมผลงาน') + `
      <div class="seg mb3">${tabs.map(t => `<a href="${href({ t: t[0], cls: '' })}" class="${tab === t[0] ? 'on' : ''}" style="padding:.5rem 1rem;border-radius:.8rem;font-weight:700;font-size:.9rem;color:${tab === t[0] ? 'var(--accent-ink)' : 'var(--muted)'};${tab === t[0] ? 'background:var(--card);box-shadow:0 4px 12px -6px rgba(0,0,0,.25)' : ''}"><i class="fa-solid fa-${t[2]}"></i> ${t[1]}</a>`).join('')}</div>
      <div class="card p4"><div class="grid md-gc4" style="gap:.6rem">
        <input class="inp md-span2" data-q value="${esc(qq)}" placeholder="ค้นหาชื่อ...">
        <select class="inp" data-y><option value="">ทุกปีการศึกษา</option>${A.years().map(v => `<option ${String(v) === y ? 'selected' : ''}>${v}</option>`).join('')}</select>
        ${tab === 's' ? `<select class="inp" data-cls><option value="">ทุกชั้นเรียน</option>${A.classes.map(c => `<option ${c === cls ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>` : '<span></span>'}
      </div>${tab !== 'x' ? `<label class="flex ic g2 sm b6 mt3"><input type="checkbox" class="chk" data-all ${all ? 'checked' : ''}> แสดงทุกคน (รวมคนที่ยังไม่มีผลงาน)</label>` : ''}</div>
      <p class="sm muted b6 mt4 mb3" data-sum></p><div class="grid gauto" data-res></div><div class="center mt4" data-more></div>`;
    const base = () => {
      const m = new Map(stats.filter(p => p.t === tab).map(p => [p.key, p]));
      if (all && tab === 's') A.students.forEach(s => { if (!m.has('s:' + s.id)) m.set('s:' + s.id, { key: 's:' + s.id, t: 's', id: s.id, n: s.name, c: s.cls, recs: [], coach: 0, score: 0 }); });
      if (all && tab === 't') A.staff.forEach(x => { const p = A.staffPerson(x), k = A.pkey(p); if (!m.has(k)) m.set(k, { key: k, t: 't', id: p.id, n: x.n, c: x.pos, recs: [], coach: 0, score: 0 }); });
      if (tab === 't') m.forEach(p => { p.c = (A.staffOf(p.id, p.n) || {}).pos || (A.usersById.get(p.id) || {}).position || p.c || ''; });
      let list = [...m.values()];
      if (cls) list = list.filter(p => p.c === cls);
      if (qq) { const toks = qq.toLowerCase().split(/\s+/); list = list.filter(p => toks.every(t => (p.n + ' ' + (p.c || '')).toLowerCase().includes(t))); }
      return list.sort((a, b) => b.score - a.score || b.recs.length - a.recs.length || a.n.localeCompare(b.n, 'th'));
    };
    const draw = () => {
      const list = base();
      $('[data-sum]', view).innerHTML = `${nf(list.length)} คน`;
      $('[data-res]', view).innerHTML = list.length ? list.slice(0, shown).map((p, i) => `<a href="#/p/${encodeURIComponent(p.key)}" class="card p4 flex ic g3 rc" style="flex-direction:row">${avatar(p.n, 3)}<span class="f1" style="min-width:0"><p class="b7 trunc">${esc(p.n)}</p><p class="xs muted trunc">${esc(p.c || '')}</p>
        <div class="flex g1 wrap mt1"><span class="badge b-ok"><i class="fa-solid fa-trophy"></i>${nf(p.recs.length - p.coach)} รางวัล</span>${p.coach ? `<span class="badge" style="background:rgba(139,92,246,.14);color:#7c3aed">ฝึกสอน ${nf(p.coach)}</span>` : ''}${p.score ? `<span class="badge b-wait"><i class="fa-solid fa-star"></i>${nf(p.score)}</span>` : ''}</div></span>${i < 3 && p.score && !qq ? `<span class="rank r${i + 1}">${i + 1}</span>` : ''}</a>`).join('') : `<div class="card" style="grid-column:1/-1">${empty('ไม่พบรายชื่อ', 'user-slash')}</div>`;
      $('[data-more]', view).innerHTML = list.length > shown ? `<button class="btn btn-ghost" data-showmore>แสดงเพิ่ม (${nf(list.length - shown)} คน)</button>` : '';
    };
    const upd = () => A.setQuery({ t: tab, y, cls, q: qq, all: all ? 1 : '' }, true);
    $('[data-q]', view).oninput = A.debounce(e => { qq = e.target.value.trim(); shown = 60; upd(); draw(); }, 200);
    view.onchange = e => {
      if (e.target.matches('[data-y]')) { location.hash = href({ y: e.target.value, q: qq }); }
      if (e.target.matches('[data-cls]')) { location.hash = href({ cls: e.target.value, q: qq }); }
      if (e.target.matches('[data-all]')) { all = e.target.checked; upd(); draw(); }
    };
    view.onclick = e => { if (e.target.closest('[data-showmore]')) { shown += 120; draw(); } };
    draw();
  });

  /* ---------- แฟ้มผลงานรายบุคคล ---------- */
  A.page('p', async (view, args, q) => {
    killCharts();
    const key = args.join('/'), y = q.get('y') || '';
    const [t, ...rest] = key.split(':'), id = rest.join(':');
    const allRecs = A.filter({ who: key });
    const recs = y ? allRecs.filter(r => String(r.year) === y) : allRecs;
    const stu = t === 's' ? A.stuById.get(id) : null, usr = t === 't' ? A.usersById.get(id) : null;
    const name = (stu && stu.name) || (usr && usr.name) || personFromRecs(key) || (A.staffById.get(id) || {}).n || (id.startsWith('n:') ? id.slice(2) : id);
    const stf = t === 't' ? A.staffOf(id, name) : null;
    const sub = stu ? `นักเรียนชั้น ${stu.cls} เลขที่ ${stu.no}` : stf ? stf.pos : usr ? (usr.position || 'ครู') : t === 's' ? 'นักเรียน' : t === 't' ? 'ครู / บุคลากร' : 'บุคคล / ทีม';
    const own = recs.filter(r => r.people.some(p => A.pkey(p) === key)), coached = recs.filter(r => !r.people.some(p => A.pkey(p) === key));
    const score = own.reduce((a, r) => a + A.score(r), 0);
    const best = own.slice().sort((a, b) => (A.lk(b.level_id).points - A.lk(a.level_id).points))[0];
    const myFiles = []; own.forEach(r => { const idx = r.people.findIndex(p => A.pkey(p) === key); r.files.forEach((f, i) => { if (f.p === idx || f.p < 0 || f.p == null) myFiles.push({ r, f, i }); }); });
    const lvCount = A.L('level', true).map(l => ({ l, n: own.filter(r => r.level_id === l.id).length })).filter(x => x.n);
    const maxLv = Math.max(1, ...lvCount.map(x => x.n));
    const byYear = {}; recs.forEach(r => { (byYear[r.year] = byYear[r.year] || []).push(r); });
    const yrs = [...new Set(allRecs.map(r => r.year))].sort((a, b) => b - a);
    view.innerHTML = `
      <div class="flex ic g2 mb3 wrap"><button class="btn btn-ghost btn-sm" onclick="history.back()"><i class="fa-solid fa-arrow-left"></i> ย้อนกลับ</button><span class="f1"></span>
        <a class="btn btn-ghost btn-sm" href="#/list?who=${encodeURIComponent(key)}"><i class="fa-solid fa-list"></i> ดูแบบรายการ</a>
        <button class="btn btn-primary btn-sm" data-print><i class="fa-solid fa-print"></i> พิมพ์แฟ้มผลงาน</button></div>
      <section class="hero fade-in"><span class="orb" style="width:15rem;height:15rem;right:-4rem;top:-6rem"></span><i class="fa-solid fa-award float" style="right:2rem;top:1rem"></i>
        <div class="flex ic g4 wrap rel">${avatar(name, 5)}<div class="f1" style="min-width:12rem"><p class="sub sm">${t === 's' ? 'แฟ้มสะสมผลงานนักเรียน' : t === 't' ? 'แฟ้มสะสมผลงานครู' : 'แฟ้มสะสมผลงาน'}</p><h1>${esc(name)}</h1><p class="sub sm">${esc(sub)}</p></div></div>
        <div class="grid gc2 md-gc4 mt4 rel" style="gap:.6rem">
          ${[['trophy', 'รางวัล', own.length], ['star', 'คะแนนผลงาน', score], ['images', 'เกียรติบัตร', myFiles.length], [t === 't' ? 'person-chalkboard' : 'flag', t === 't' ? 'ฝึกสอนนักเรียน' : 'ระดับสูงสุด', t === 't' ? coached.length : null]].map(k => `<div style="background:rgba(255,255,255,.5);border-radius:1rem;padding:.7rem .9rem" class="dark-glass"><p class="xs b7" style="opacity:.75"><i class="fa-solid fa-${k[0]}"></i> ${k[1]}</p><p class="xl b8">${k[2] == null ? esc(best ? A.lk(best.level_id).name : '-') : `<span data-count="${k[2]}">0</span>`}</p></div>`).join('')}
        </div></section>
      ${yrs.length > 1 ? `<div class="flex g2 scroll-x mt3"><a class="chip ${!y ? 'on' : ''}" href="#/p/${encodeURIComponent(key)}">ทุกปี</a>${yrs.map(v => `<a class="chip ${y === String(v) ? 'on' : ''}" href="#/p/${encodeURIComponent(key)}?y=${v}">ปีการศึกษา ${v}</a>`).join('')}</div>` : ''}
      ${recs.length ? `<div class="grid md-gc3 mt4">
        <div class="card p4"><p class="card-t mb3"><i class="fa-solid fa-signal"></i>รางวัลตามระดับ</p>${lvCount.map(x => `<div class="mb3"><div class="flex jb sm b6"><span class="flex ic g2"><span class="lkdot" style="background:${x.l.color}"></span>${esc(x.l.name)}</span><b>${nf(x.n)}</b></div><div class="bar mt1"><i style="width:${x.n / maxLv * 100}%;background:${x.l.color}"></i></div></div>`).join('') || '<p class="sm muted">-</p>'}</div>
        <div class="card p4 md-span2"><p class="card-t mb3"><i class="fa-solid fa-images"></i>เกียรติบัตร <span class="badge">${myFiles.length}</span></p>${myFiles.length ? `<div class="thumbs">${myFiles.slice(0, 60).map((x, i) => `<div class="thumb" data-pf="${i}">${x.f.m === 'application/pdf' && A.CFG.FILE_BASE ? '<div class="pdf"><i class="fa-solid fa-file-pdf"></i></div>' : A.imgTag(x.f, 300)}<span class="who">${esc(x.r.title)}</span></div>`).join('')}</div>` : '<p class="sm muted center p4">ยังไม่มีไฟล์เกียรติบัตร</p>'}</div>
      </div>
      <h2 class="lg b8 mt5 mb3"><i class="fa-solid fa-timeline ink"></i> เส้นทางความสำเร็จ</h2>
      ${Object.keys(byYear).sort((a, b) => b - a).map(yr => `<div class="card mb3" style="overflow:hidden"><div class="card-h" style="padding-bottom:.7rem;border-bottom:1px solid var(--border)"><p class="card-t"><i class="fa-solid fa-calendar"></i>ปีการศึกษา ${esc(yr)}</p><span class="badge b-ok">${byYear[yr].length} รายการ</span></div>${byYear[yr].map(r => A.recLine(r)).join('')}</div>`).join('')}`
      : `<div class="card mt4">${empty('ยังไม่มีผลงาน', 'trophy')}</div>`}`;
    A.countUp(view);
    view.onclick = e => {
      const go = e.target.closest('[data-go]'); if (go) { location.hash = '#/r/' + go.dataset.go; return; }
      const pf = e.target.closest('[data-pf]'); if (pf) A.lightbox(myFiles.map(x => ({ ...x.f, cap: `<b>${esc(x.r.title)}</b> · ${esc(A.lk(x.r.level_id).name)} · ${fmtD(x.r.date)}` })), +pf.dataset.pf);
      if (e.target.closest('[data-print]')) A.print(`<h1>แฟ้มสะสมผลงาน: ${esc(name)}</h1><p>${esc(sub)} · ${esc(A.settings.school || '')}${y ? ' · ปีการศึกษา ' + esc(y) : ''}</p>
        <p class="mt1">รวม ${nf(own.length)} รางวัล · คะแนนผลงาน ${nf(score)} · ${lvCount.map(x => `${esc(x.l.name)} ${x.n}`).join(' · ')}</p>
        <table class="mt3"><thead><tr><th>#</th><th>ปีการศึกษา</th><th>วันที่</th><th>ผลงาน / รางวัล</th><th>ระดับ</th><th>หน่วยงาน</th></tr></thead><tbody>${recs.map((r, i) => `<tr><td>${i + 1}</td><td>${esc(r.year)}/${esc(r.term)}</td><td style="white-space:nowrap">${fmtD(r.date)}</td><td><b>${esc(r.title)}</b>${r.award_id || r.award_text ? '<br>' + esc([A.lk(r.award_id).id ? A.lk(r.award_id).name : '', r.award_text].filter(Boolean).join(' · ')) : ''}${!r.people.some(p => A.pkey(p) === key) ? '<br><i>(ครูผู้ฝึกสอน)</i>' : ''}</td><td>${esc(A.lk(r.level_id).name)}</td><td>${esc(r.organizer || '')}</td></tr>`).join('')}</tbody></table>
        ${myFiles.some(x => /^image\//.test(x.f.m)) ? `<h2>เกียรติบัตร</h2><div class="pimgs">${myFiles.filter(x => /^image\//.test(x.f.m)).map(x => `<img src="${A.img(x.f.id, 1000)}" referrerpolicy="no-referrer">`).join('')}</div>` : ''}`);
    };
  });

  /* ================================================================ */
  /* ตามชั้นเรียน                                                         */
  /* ================================================================ */
  A.page('classes', async (view, args, q) => {
    const y = curYear(q);
    const recs = A.filter({ y: y === 'all' ? '' : y, st: 'counted' });
    const m = new Map(A.classes.map(c => [c, { c, n: 0, stu: new Set(), score: 0, high: 0 }]));
    recs.forEach(r => r.people.forEach(p => {
      if (p.t !== 's') return; const cls = (A.stuById.get(p.id) || {}).cls || p.c; if (!cls) return;
      if (!m.has(cls)) m.set(cls, { c: cls, n: 0, stu: new Set(), score: 0, high: 0 });
      const o = m.get(cls); o.n++; o.stu.add(A.pkey(p)); o.score += A.score(r); if (isHigh(r)) o.high++;
    }));
    const total = {}; A.students.forEach(s => { total[s.cls] = (total[s.cls] || 0) + 1; });
    const list = [...m.values()], grades = {};
    list.forEach(o => { const g = (/ม\.\s*(\d)/.exec(o.c) || [])[1] || 'อื่น ๆ'; (grades[g] = grades[g] || []).push(o); });
    const maxScore = Math.max(1, ...list.map(o => o.score));
    const top = list.slice().sort((a, b) => b.score - a.score)[0];
    view.innerHTML = pageH('school', 'ผลงานตามชั้นเรียน', '', 'จำนวนรางวัลของนักเรียน (นับตามคน) และคะแนนผลงานรวมของแต่ละห้อง') + yearChips(y, v => '#/classes?y=' + v) +
      (top && top.score ? `<div class="info mt3 flex ic g2"><i class="fa-solid fa-crown" style="color:#f59e0b"></i>ห้องที่มีคะแนนผลงานสูงสุด: <b>${esc(top.c)}</b> (${nf(top.score)} คะแนน, ${nf(top.n)} รางวัล)</div>` : '') +
      Object.keys(grades).sort().map(g => `<h2 class="lg b8 mt5 mb3">${g === 'อื่น ๆ' ? 'อื่น ๆ' : 'มัธยมศึกษาปีที่ ' + g}</h2><div class="grid gauto-s">${grades[g].map(o => `<a href="#/people?t=s&cls=${encodeURIComponent(o.c)}${y !== 'all' ? '&y=' + y : ''}" class="card p4 rc" style="cursor:pointer">
        <div class="flex ic jb"><p class="xl b8">${esc(o.c)}</p>${o === top && o.score ? '<i class="fa-solid fa-crown" style="color:#f59e0b"></i>' : ''}</div>
        <p class="sm b6 mt1"><i class="fa-solid fa-trophy" style="color:#f59e0b"></i> ${nf(o.n)} รางวัล</p>
        <p class="xs muted">${nf(o.stu.size)}${total[o.c] ? ' / ' + nf(total[o.c]) : ''} คนได้รับรางวัล${o.high ? ` · ระดับชาติ ${o.high}` : ''}</p>
        <div class="bar mt2"><i style="width:${o.score / maxScore * 100}%"></i></div><p class="xs b7 ink mt1">${nf(o.score)} คะแนน</p></a>`).join('')}</div>`).join('') +
      (!list.length ? `<div class="card mt4">${empty('ยังไม่มีข้อมูลชั้นเรียน — ให้ผู้ดูแลซิงค์รายชื่อนักเรียน', 'school')}</div>` : '');
  });

  /* ================================================================ */
  /* หอเกียรติยศ                                                          */
  /* ================================================================ */
  A.page('hall', async (view, args, q) => {
    const y = curYear(q);
    const recs = A.filter({ y: y === 'all' ? '' : y, st: 'counted' });
    const ppl = A.peopleStats(recs);
    const rankBy = (list, fn) => list.slice().sort((a, b) => fn(b) - fn(a) || b.recs.length - a.recs.length).filter(p => fn(p) > 0);
    const stu = rankBy(ppl.filter(p => p.t === 's' && p.recs.length > p.coach), p => p.score);
    const tch = rankBy(ppl.filter(p => p.t === 't' && p.recs.length > p.coach), p => p.score);
    const coach = rankBy(ppl.filter(p => p.coach), p => p.coach);
    const groups = A.L('group', true).map(g => ({ g, n: recs.filter(r => r.group_id === g.id).length, sc: recs.filter(r => r.group_id === g.id).reduce((a, r) => a + A.score(r), 0) })).filter(x => x.n).sort((a, b) => b.sc - a.sc);
    const high = recs.filter(isHigh).sort((a, b) => A.score(b) - A.score(a));
    const pod = stu.slice(0, 3);
    const lbList = (list, val, unit) => list.slice(0, 10).map((p, i) => `<a href="#/p/${encodeURIComponent(p.key)}" class="lb"><span class="rank r${i + 1}">${i + 1}</span>${avatar(p.n)}<span class="f1" style="min-width:0"><p class="b7 sm trunc">${esc(p.n)}</p><p class="xs muted trunc">${esc(p.c || (A.usersById.get(p.id) || {}).position || '')}</p></span><b class="ink tnum">${nf(val(p))}</b><span class="xs muted">${unit}</span></a>`).join('') || '<p class="sm muted center p4">ยังไม่มีข้อมูล</p>';
    view.innerHTML = `
      <section class="hero fade-in" style="background:linear-gradient(120deg,#fde68a,#f59e0b 55%,#b45309);color:#3b2300">
        <span class="orb" style="width:18rem;height:18rem;right:-5rem;top:-8rem"></span><i class="fa-solid fa-crown float" style="right:2rem;top:.8rem;opacity:.3"></i><i class="fa-solid fa-star float" style="right:10rem;top:4rem;font-size:2.4rem;opacity:.3;animation-delay:-2s"></i>
        <p class="sub sm">ร่วมยินดีกับความสำเร็จ</p><h1>หอเกียรติยศ ${esc(A.settings.school || '')}</h1><p class="sub sm mt1">จัดอันดับจาก "คะแนนผลงาน" = คะแนนระดับ × คะแนนรางวัล</p>
        <div class="mt4 rel">${yearChips(y, v => '#/hall?y=' + v)}</div></section>
      ${pod.length ? `<div class="card mt4"><div class="card-h"><p class="card-t"><i class="fa-solid fa-ranking-star"></i>สุดยอดนักเรียน${y !== 'all' ? ' ปีการศึกษา ' + y : ''}</p></div>
        <div class="podium">${[1, 0, 2].map(i => pod[i] ? `<a href="#/p/${encodeURIComponent(pod[i].key)}" class="pod p${i + 1}"><div class="pa">${i === 0 ? '<i class="fa-solid fa-crown cr"></i>' : ''}${esc(A.initials(pod[i].n))}</div><p class="b8 sm clamp2">${esc(pod[i].n)}</p><p class="xs muted">${esc(pod[i].c || '')}</p><div class="pb mt2"><p class="xxl">${i + 1}</p><p class="xs">${nf(pod[i].score)} คะแนน</p><p class="xs">${nf(pod[i].recs.length)} รางวัล</p></div></a>` : '<div class="pod"></div>').join('')}</div></div>` : ''}
      <div class="grid md-gc2 xl-gc3 mt4">
        <div class="card p4"><p class="card-t mb2"><i class="fa-solid fa-user-graduate"></i>นักเรียน 10 อันดับ</p>${lbList(stu, p => p.score, 'คะแนน')}</div>
        <div class="card p4"><p class="card-t mb2"><i class="fa-solid fa-chalkboard-user"></i>ครู 10 อันดับ</p>${lbList(tch, p => p.score, 'คะแนน')}</div>
        <div class="card p4"><p class="card-t mb2"><i class="fa-solid fa-person-chalkboard"></i>ครูผู้ฝึกสอนดีเด่น</p>${lbList(coach, p => p.coach, 'รายการ')}</div>
        <div class="card p4 md-span2 xl-span2"><p class="card-t mb2"><i class="fa-solid fa-book-open"></i>กลุ่มสาระ / งาน ที่สร้างผลงานมากที่สุด</p>${groups.slice(0, 10).map((x, i) => `<a href="#/list?g=${x.g.id}${y !== 'all' ? '&y=' + y : ''}" class="lb"><span class="rank r${i + 1}">${i + 1}</span><span class="lkico" style="background:${x.g.color}"><i class="fa-solid fa-${x.g.icon}"></i></span><span class="f1"><p class="b7 sm">${esc(x.g.name)}</p><div class="bar mt1"><i style="width:${x.sc / groups[0].sc * 100}%;background:${x.g.color}"></i></div></span><b class="ink tnum">${nf(x.n)}</b><span class="xs muted">รายการ</span></a>`).join('') || '<p class="sm muted center p4">ยังไม่มีข้อมูล</p>'}</div>
        <div class="card p4"><p class="card-t mb2"><i class="fa-solid fa-school"></i>ห้องเรียนดีเด่น</p>${(() => { const m = {}; stu.forEach(p => { if (p.c) m[p.c] = (m[p.c] || 0) + p.score; }); const l = Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, 8); return l.map((x, i) => `<a href="#/people?t=s&cls=${encodeURIComponent(x[0])}" class="lb"><span class="rank r${i + 1}">${i + 1}</span><span class="f1 b7">${esc(x[0])}</span><b class="ink tnum">${nf(x[1])}</b><span class="xs muted">คะแนน</span></a>`).join('') || '<p class="sm muted center p4">ยังไม่มีข้อมูล</p>'; })()}</div>
      </div>
      ${high.length ? `<div class="flex ic jb mt5 mb3"><h2 class="lg b8"><i class="fa-solid fa-flag" style="color:#ef4444"></i> ผลงานระดับชาติ / นานาชาติ</h2><span class="badge b-no">${high.length} รายการ</span></div><div class="grid gauto">${high.slice(0, 12).map(A.recCard).join('')}</div>` : ''}`;
  });

  /* ================================================================ */
  /* แกลเลอรี                                                             */
  /* ================================================================ */
  A.page('gallery', async (view, args, q) => {
    const y = curYear(q), c = q.get('c') || '', k = q.get('k') || '';
    const recs = A.filter({ y: y === 'all' ? '' : y, c, k, st: 'counted' });
    const items = []; recs.forEach(r => r.files.forEach((f, i) => items.push({ r, f, i })));
    let shown = 0;
    view.innerHTML = pageH('images', 'แกลเลอรีเกียรติบัตร', '', `${nf(items.length)} ไฟล์ จาก ${nf(recs.length)} ผลงาน`) + yearChips(y, v => '#/gallery' + qs({ y: v, c, k })) +
      `<div class="flex g2 scroll-x mt2"><a class="chip ${!c ? 'on' : ''}" href="#/gallery${qs({ y, k })}">ทุกประเภท</a>${A.L('cat', true).filter(l => recs.some(r => r.cat_id === l.id) || c === l.id).map(l => `<a class="chip ${c === l.id ? 'on' : ''}" href="#/gallery${qs({ y, k, c: l.id })}"><i class="fa-solid fa-${l.icon}" style="color:${c === l.id ? '#fff' : l.color}"></i>${esc(l.name)}</a>`).join('')}</div>
      <div class="flex g2 mt2 wrap">${['', 's', 't', 'o'].map(x => `<a class="chip ${k === x ? 'on' : ''}" href="#/gallery${qs({ y, c, k: x })}">${x ? KIND[x].name : 'ทุกกลุ่ม'}</a>`).join('')}</div>
      <div class="gal mt4" data-gal></div><div data-sent style="height:1px"></div>${items.length ? '' : `<div class="card mt4">${empty('ยังไม่มีไฟล์เกียรติบัตร', 'images')}</div>`}`;
    const gal = $('[data-gal]', view);
    const more = () => {
      const part = items.slice(shown, shown + 40); shown += part.length;
      gal.insertAdjacentHTML('beforeend', part.map((x, j) => `<div class="gi" data-gi="${shown - part.length + j}">${x.f.m === 'application/pdf' && A.CFG.FILE_BASE ? '<div class="center p5" style="font-size:2.5rem;color:var(--danger)"><i class="fa-solid fa-file-pdf"></i></div>' : A.imgTag(x.f, 420)}<div class="cap">${esc(x.r.title)}${x.f.p >= 0 && x.r.people[x.f.p] ? '<br>' + esc(x.r.people[x.f.p].n) : ''}</div></div>`).join(''));
    };
    more();
    const io = new IntersectionObserver(es => { if (es[0].isIntersecting && shown < items.length) more(); }, { rootMargin: '600px' });
    io.observe($('[data-sent]', view));
    view.onclick = e => { const gi = e.target.closest('[data-gi]'); if (gi) A.lightbox(items.slice(0, shown).map(x => ({ ...x.f, cap: `<b>${esc(x.r.title)}</b> · ${esc(A.lk(x.r.level_id).name)}${x.f.p >= 0 && x.r.people[x.f.p] ? ' · ' + esc(x.r.people[x.f.p].n) : ''} · <a href="#/r/${x.r.id}" style="color:#6ee7b7" onclick="document.getElementById('lb').remove();document.body.style.overflow=''">ดูผลงาน</a>` })), +gi.dataset.gi); };
  });

  /* ================================================================ */
  /* รายงานสรุป                                                           */
  /* ================================================================ */
  A.page('report', async (view, args, q) => {
    const y = curYear(q), t = q.get('t') || '';
    const recs = A.filter({ y: y === 'all' ? '' : y, t, st: 'counted' });
    const lv = A.L('level', true).filter(l => recs.some(r => r.level_id === l.id));
    const kinds = ['s', 't', 'o'];
    const cnt = fn => recs.filter(fn).length;
    const ppl = A.peopleStats(recs);
    const nStu = ppl.filter(p => p.t === 's' && p.recs.length > p.coach).length, nTch = ppl.filter(p => p.t === 't' && p.recs.length > p.coach).length;
    const period = (y === 'all' ? 'ทุกปีการศึกษา' : `ปีการศึกษา ${y}`) + (t ? ' ' + A.termName(t) : '');
    const totalStu = A.students.length;
    const highN = recs.filter(isHigh).length;
    const topCat = A.L('cat', true).map(c => ({ c, n: cnt(r => r.cat_id === c.id) })).sort((a, b) => b.n - a.n).filter(x => x.n);
    const sar = recs.length ? `ใน${period} ${A.settings.school || 'โรงเรียน'} มีผลงานและรางวัลที่ได้รับทั้งสิ้น ${nf(recs.length)} รายการ แบ่งเป็นผลงานของนักเรียน ${nf(cnt(r => r.kind === 's'))} รายการ ผลงานของครูและบุคลากร ${nf(cnt(r => r.kind === 't'))} รายการ และผลงานของสถานศึกษา ${nf(cnt(r => r.kind === 'o'))} รายการ มีนักเรียนได้รับรางวัลจำนวน ${nf(nStu)} คน${totalStu ? ` คิดเป็นร้อยละ ${(nStu / totalStu * 100).toFixed(2)} ของนักเรียนทั้งหมด (${nf(totalStu)} คน)` : ''} และครูได้รับรางวัล ${nf(nTch)} คน จำแนกตามระดับได้แก่ ${lv.map(l => `${l.name} ${nf(cnt(r => r.level_id === l.id))} รายการ`).join(' ')}${highN ? ` โดยมีผลงานระดับชาติขึ้นไปถึง ${nf(highN)} รายการ` : ''} ประเภทผลงานที่โดดเด่นที่สุดคือ ${topCat.slice(0, 3).map(x => `${x.c.name} (${nf(x.n)} รายการ)`).join(' ')} ซึ่งสะท้อนถึงคุณภาพผู้เรียนและการส่งเสริมศักยภาพของสถานศึกษาอย่างต่อเนื่อง` : '';
    const tbl = (head, rows, foot) => `<div class="tw"><table class="tbl"><thead><tr>${head.map((h, i) => `<th class="${i ? 'n' : ''}">${h}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map((c, i) => `<td class="${i ? 'n' : ''}">${i && typeof c === 'number' ? (c ? nf(c) : '<span class="muted">-</span>') : c}</td>`).join('')}</tr>`).join('')}</tbody>${foot ? `<tfoot><tr>${foot.map((c, i) => `<td class="${i ? 'n' : ''}">${typeof c === 'number' ? nf(c) : c}</td>`).join('')}</tr></tfoot>` : ''}</table></div>`;
    const t1 = tbl(['ระดับ', ...kinds.map(k => KIND[k].name), 'รวม'], lv.map(l => [esc(l.name), ...kinds.map(k => cnt(r => r.level_id === l.id && r.kind === k)), cnt(r => r.level_id === l.id)]), ['รวม', ...kinds.map(k => cnt(r => r.kind === k)), recs.length]);
    const gs = A.L('group', true).filter(g => recs.some(r => r.group_id === g.id));
    const t2 = tbl(['กลุ่มสาระ / งาน', ...lv.map(l => esc(l.name)), 'รวม'], gs.map(g => [esc(g.name), ...lv.map(l => cnt(r => r.group_id === g.id && r.level_id === l.id)), cnt(r => r.group_id === g.id)]), ['รวม', ...lv.map(l => cnt(r => r.level_id === l.id)), recs.length]);
    const t3 = tbl(['ประเภทผลงาน', 'จำนวน', 'ร้อยละ'], topCat.map(x => [esc(x.c.name), x.n, (x.n / recs.length * 100).toFixed(2)]), ['รวม', recs.length, '100.00']);
    const aw = A.L('award', true).filter(a => recs.some(r => r.award_id === a.id));
    const t4 = tbl(['รางวัล', ...kinds.map(k => KIND[k].name), 'รวม'], aw.map(a => [esc(a.name), ...kinds.map(k => cnt(r => r.award_id === a.id && r.kind === k)), cnt(r => r.award_id === a.id)]));
    view.innerHTML = pageH('file-lines', 'รายงานสรุปผลงาน', `<button class="btn btn-ghost btn-sm" data-csv><i class="fa-solid fa-file-csv"></i> ส่งออก CSV</button><button class="btn btn-primary btn-sm" data-print><i class="fa-solid fa-print"></i> พิมพ์รายงาน</button>`, 'ใช้ประกอบรายงานการประเมินตนเอง (SAR) และรายงานผู้บริหาร') +
      yearChips(y, v => '#/report' + qs({ y: v })) +
      `<div class="flex g2 wrap mt2">${y !== 'all' ? ['', '1', '2'].map(tt => `<a class="chip ${t === tt ? 'on' : ''}" href="#/report${qs({ y, t: tt })}">${tt ? 'ภาคเรียนที่ ' + tt : 'ทั้งปีการศึกษา'}</a>`).join('') : ''}</div>
      <div class="grid gc2 md-gc4 mt4">${[['trophy', '#f59e0b', 'ผลงานทั้งหมด', recs.length], ['user-graduate', '#0ea5e9', 'นักเรียนได้รับรางวัล', nStu], ['chalkboard-user', '#8b5cf6', 'ครูได้รับรางวัล', nTch], ['flag', '#ef4444', 'ระดับชาติขึ้นไป', highN]].map(k => `<div class="card kpi" style="color:${k[1]}"><div class="ki" style="background:${k[1]}"><i class="fa-solid fa-${k[0]}"></i></div><p class="kv" style="color:var(--fg)">${nf(k[3])}</p><p class="kl">${k[2]}</p></div>`).join('')}</div>
      ${recs.length ? `
      <div class="card p4 mt4"><div class="flex ic jb mb2"><p class="card-t"><i class="fa-solid fa-wand-magic-sparkles"></i>ข้อความสรุปสำหรับ SAR (สร้างอัตโนมัติ)</p><button class="btn btn-soft btn-sm" data-copy><i class="fa-regular fa-copy"></i> คัดลอก</button></div><p class="sm" style="line-height:1.9;text-indent:2.5rem" data-sar>${esc(sar)}</p></div>
      <div class="grid md-gc2 mt4">
        <div class="card p4"><p class="card-t mb3"><i class="fa-solid fa-table"></i>ตารางที่ 1 จำนวนผลงานจำแนกตามระดับ</p>${t1}</div>
        <div class="card p4"><p class="card-t mb3"><i class="fa-solid fa-table"></i>ตารางที่ 2 จำแนกตามประเภทผลงาน</p>${t3}</div>
        <div class="card p4 md-span2"><p class="card-t mb3"><i class="fa-solid fa-table"></i>ตารางที่ 3 จำแนกตามกลุ่มสาระ / งาน และระดับ</p>${t2}</div>
        <div class="card p4 md-span2"><p class="card-t mb3"><i class="fa-solid fa-table"></i>ตารางที่ 4 จำแนกตามรางวัลที่ได้รับ</p>${t4}</div>
      </div>` : `<div class="card mt4">${empty('ไม่มีข้อมูลในช่วงที่เลือก', 'file-circle-xmark')}</div>`}`;
    view.onclick = async e => {
      if (e.target.closest('[data-copy]')) { try { await navigator.clipboard.writeText(sar); A.toast('คัดลอกข้อความแล้ว'); } catch (x) { A.toast('คัดลอกไม่ได้', 'err'); } }
      if (e.target.closest('[data-csv]')) A.csv(`รายงานผลงาน_${y}.csv`, [A.recHead, ...recs.map(A.recRow)]);
      if (e.target.closest('[data-print]')) A.print(`<h1>รายงานสรุปผลงานและรางวัล ${esc(period)}</h1><p>${esc(A.settings.school || '')} · พิมพ์เมื่อ ${fmtDT(new Date().toISOString())}</p>
        <p style="text-indent:2.5em;line-height:1.8;margin-top:8px">${esc(sar)}</p>
        <h2>ตารางที่ 1 จำนวนผลงานจำแนกตามระดับ</h2>${t1}<h2>ตารางที่ 2 จำแนกตามประเภทผลงาน</h2>${t3}<h2>ตารางที่ 3 จำแนกตามกลุ่มสาระ / งาน และระดับ</h2>${t2}<h2>ตารางที่ 4 จำแนกตามรางวัล</h2>${t4}
        <h2>ทะเบียนผลงาน</h2><table><thead><tr><th>#</th><th>วันที่</th><th>ผลงาน</th><th>ระดับ</th><th>ผู้ได้รับ</th></tr></thead><tbody>${recs.map((r, i) => `<tr><td>${i + 1}</td><td style="white-space:nowrap">${fmtD(r.date)}</td><td>${esc(r.title)}${r.award_text ? ' — ' + esc(r.award_text) : ''}</td><td>${esc(A.lk(r.level_id).name)}</td><td>${r.people.map(p => esc(p.n)).join(', ')}</td></tr>`).join('')}</tbody></table>`);
    };
  });

  /* ================================================================ */
  /* ผลงานของฉัน                                                          */
  /* ================================================================ */
  A.page('mine', async (view, args, q) => {
    if (!A.me) { location.hash = '#/login'; return; }
    const tab = q.get('tab') || 'all';
    const mine = A.recs.filter(r => r.created_by === A.me.id);
    const meKey = 't:' + A.me.id;
    const got = A.filter({ who: meKey });
    const tabs = [['all', 'ที่ฉันบันทึก', mine.length], ['got', 'ผลงานที่มีชื่อฉัน', got.length]];
    const list = tab === 'got' ? got : mine;
    view.innerHTML = pageH('user-check', 'ผลงานของฉัน', `<a href="#/p/${encodeURIComponent(meKey)}" class="btn btn-ghost btn-sm"><i class="fa-solid fa-id-card"></i> แฟ้มผลงานของฉัน</a>`) +
      `<div class="flex g2 scroll-x mb4">${tabs.map(t => `<a class="chip ${tab === t[0] ? 'on' : ''}" href="#/mine?tab=${t[0]}">${t[1]} <span class="badge" style="${tab === t[0] ? 'background:rgba(255,255,255,.25);color:#fff' : ''}">${t[2]}</span></a>`).join('')}</div>` +
      (list.length ? `<div class="card" style="overflow:hidden">${list.map(r => A.recLine(r)).join('')}</div>` : `<div class="card">${empty(tab === 'got' ? 'ยังไม่มีผลงานที่มีชื่อคุณเป็นผู้ได้รับหรือครูผู้ฝึกสอน' : 'ยังไม่มีรายการ', 'folder-open')}</div>`);
    view.onclick = e => { const go = e.target.closest('[data-go]'); if (go) location.hash = '#/r/' + go.dataset.go; };
  });
})();
