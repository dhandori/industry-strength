/* AI 시장 탭 아래 '반도체 가격' 카드 (2026-11-02 추가)
   데이터: docs/data/chip_prices.json — scripts/chip_prices.py 가 평일 12:40·16:40 KST에 만든다(.github/workflows/chip-prices.yml).
   메모리 현물가 = DRAMeXchange 첫 화면 공개 표를 하루 한 줄씩 쌓은 것(2026-11-02부터). 계약가 전망·CPU 인상 = 뉴스 자동 판독 + 수동 확인분.
   ai.js와 코드를 섞지 않는다. ai.js의 window.__ai(show·rerender·reload)에 얹어서 함께 움직인다. */
(() => {
  const V = window.__aiviz;   // 공통 그래프(aiviz.js)
  const $ = (s, el = document) => el.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const tipAttr = (t) => `data-tip="${esc(t)}"`;
  const ymd = (s) => { const [y, m, d] = s.split("-"); return `${y.slice(2)}.${+m}.${+d}`; };
  const md = (s) => { const [, m, d] = s.split("-"); return `${+m}/${+d}`; };
  const usd = (v) => v == null ? "–" : v >= 1000 ? "$" + Math.round(v).toLocaleString() : v >= 100 ? "$" + v.toFixed(1) : "$" + v.toFixed(2);
  const sgn = (v, d = 1) => v == null ? "–" : (v > 0 ? "+" : "") + v.toFixed(d);
  const st = { data: null, loading: null, pick: "dram/DDR5 16Gb (2Gx8) 4800/5600", grp: "dram", off: null, range: 31, ma: true };

  // 품목 이름을 쉬운 말로
  const NAME = {
    "dram/DDR5 16Gb (2Gx8) 4800/5600": ["DDR5 16Gb 칩", "정품 등급 · PC·서버용 최신 D램"],
    "dram/DDR5 16Gb (2Gx8) eTT": ["DDR5 16Gb 칩 (eTT)", "검사를 덜 거친 저가 등급"],
    "dram/DDR4 16Gb (2Gx8) 3200": ["DDR4 16Gb 칩", "정품 등급 · 구형 D램"],
    "dram/DDR4 16Gb (2Gx8) eTT": ["DDR4 16Gb 칩 (eTT)", "검사를 덜 거친 저가 등급"],
    "dram/DDR4 8Gb (1Gx8) 3200": ["DDR4 8Gb 칩", "정품 등급 · 구형 소용량"],
    "dram/DDR4 8Gb (1Gx8) eTT": ["DDR4 8Gb 칩 (eTT)", "검사를 덜 거친 저가 등급"],
    "dram/4Gb 512Mx8 1600/1866": ["DDR3 4Gb 칩", "가전·산업용 구형"],
    "module/DDR5 RDIMM 32GB 4800/5600": ["DDR5 서버 모듈 32GB", "RDIMM · 서버에 꽂는 메모리"],
    "module/DDR5 UDIMM 16GB 4800/5600": ["DDR5 PC 모듈 16GB", "UDIMM · PC용 메모리"],
    "module/DDR5 RDIMM 64GB": ["DDR5 서버 모듈 64GB", "RDIMM · 공개 표에 없어 수동 입력"],
    "module/DDR5 RDIMM 64GB Contract": ["DDR5 서버 모듈 64GB 계약가", "월 단위 · 차트 판독"],
    "module/DDR4 UDIMM 16GB 3200": ["DDR4 PC 모듈 16GB", "UDIMM · 구형 PC용"],
    "wafer/512Gb TLC": ["낸드 512Gb TLC (웨이퍼)", "SSD에 들어가는 저장용 칩"],
    "wafer/256Gb TLC": ["낸드 256Gb TLC (웨이퍼)", "저장용 칩"],
    "wafer/128Gb TLC": ["낸드 128Gb TLC (웨이퍼)", "저장용 칩"],
    "gddr/GDDR6 8Gb": ["GDDR6 8Gb", "그래픽카드용 D램"],
    "gddr/GDDR5 8Gb": ["GDDR5 8Gb", "그래픽카드용 구형 D램"],
  };
  const nm = (k, meta) => (NAME[k] || [meta ? meta.item : k.split("/")[1], ""])[0];
  const TILES = ["dram/DDR5 16Gb (2Gx8) 4800/5600", "dram/DDR4 16Gb (2Gx8) 3200", "module/DDR5 RDIMM 32GB 4800/5600", "wafer/512Gb TLC"];
  const GROUP = { dram: "D램 칩", module: "메모리 모듈", wafer: "낸드", gddr: "그래픽 D램", flash: "구형 낸드 칩" };
  const CO = { Intel: "var(--cp-intel)", AMD: "var(--cp-amd)", Qualcomm: "var(--cp-qc)", Arm: "var(--cp-arm)", "Intel·AMD": "var(--cp-both)" };
  // 수동 입력 값 표시(config/chip_events_manual.json 의 memory_spot)
  const manTag = (r) => r && (r.src === "manual" || r.src === "chart") ? ` <span class="ai-ntag target" ${tipAttr(`${r.src === "chart" ? "차트 이미지에서 읽은 근사값" : "수동 입력"} · ${r.outlet || ""}${r.note ? " · " + r.note : ""}`)}>${r.src === "chart" ? "판독" : "수동"}</span>` : "";
  const SEG = { server: "서버", pc: "PC", all: "전체" };

  function bindTip(el) {
    const tip = $("#tip");
    if (!tip || el._tip) return; el._tip = true;
    el.addEventListener("pointermove", (e) => {
      const c = e.target.closest("[data-tip]");
      if (!c) { tip.hidden = true; return; }
      tip.textContent = c.dataset.tip; tip.hidden = false;
      tip.style.left = Math.min(e.clientX + 12, innerWidth - tip.offsetWidth - 8) + "px"; tip.style.top = (e.clientY - 40) + "px";
    });
    el.addEventListener("pointerleave", () => { tip.hidden = true; });
  }
  const W = (el) => Math.max(280, Math.floor(el.clientWidth || 600));
  function niceStep(span, n) { const raw = span / n, p = 10 ** Math.floor(Math.log10(raw)); return [1, 2, 2.5, 5, 10].map((k) => k * p).find((k) => raw <= k) || 10 * p; }

  // ---------- 메모리 현물가: 블룸버그식 여러 품목 계단선 + 오른쪽 축 + 끝값 꼬리표
  const SC = ["var(--cp-s1)", "var(--cp-s2)", "var(--cp-s3)", "var(--cp-s4)", "var(--cp-s5)", "var(--cp-s6)", "var(--cp-s7)"];
  const GTABS = [["dram", "D램 칩"], ["wafer", "낸드 웨이퍼"], ["module", "메모리 모듈"], ["gddr", "그래픽 D램"], ["flash", "구형 낸드 칩"]];
  const HIDE0 = /eTT|4Gb 512Mx8|SLC/;   // 처음엔 숨기는 품목(저가 등급, 구형)
  const RANGES = [["1개월", 31], ["3개월", 92], ["전체", 1e5]];
  function memChart(series, w) {
    const mobile = w < 520, H = Math.round(Math.max(260, Math.min(400, w * 0.48))), P = { l: 10, r: mobile ? 66 : 78, t: 12, b: 40 };
    const on = series.filter((s) => s.on && s.rows.length);
    if (!on.length) return "<p class='none'>그래프에 표시할 품목을 하나 이상 골라 주십시오.</p>";
    const tEnd = Math.max(...on.map((s) => Date.parse(s.rows.at(-1).d))), tMin = Math.min(...on.map((s) => Date.parse(s.rows[0].d)));
    let t0 = Math.max(tMin, tEnd - st.range * 864e5), t1 = tEnd + Math.max(3, (tEnd - t0) / 864e5 * 0.02) * 864e5;
    if (t1 - t0 < 20 * 864e5) t0 = t1 - 20 * 864e5;
    const vis = on.map((s) => ({ ...s, pts: s.rows.filter((r) => Date.parse(r.d) >= t0) })).map((s) => s.pts.length ? s : { ...s, pts: [s.rows.at(-1)] });
    const vals = vis.flatMap((s) => s.pts.map((r) => r.avg));
    let lo = Math.min(...vals), hi = Math.max(...vals);
    const log = hi / Math.max(lo, 1e-9) > 6;
    const f = log ? Math.log10 : (v) => v;
    let a, b, ticks = [];
    if (log) { a = Math.floor(f(lo) * 4) / 4 - 0.05; b = Math.ceil(f(hi) * 4) / 4 + 0.05; for (let e = Math.floor(a); e <= b; e++) [1, 2, 5].forEach((m) => { const v = m * 10 ** e; if (f(v) >= a && f(v) <= b) ticks.push(v); }); }
    else { const stp = niceStep((hi - lo) || hi * 0.2 || 1, 5); a = Math.max(0, Math.floor((lo - stp * 0.2) / stp) * stp); b = Math.ceil((hi + stp * 0.2) / stp) * stp; for (let v = a; v <= b + 1e-9; v += stp) ticks.push(v); a = f(a); b = f(b); }
    const X = (t) => P.l + (t - t0) / (t1 - t0) * (w - P.l - P.r), Y = (v) => P.t + (1 - (f(v) - a) / (b - a)) * (H - P.t - P.b);
    let g = "";
    ticks.forEach((v) => { g += `<line class="ai-grid" x1="${P.l}" x2="${w - P.r}" y1="${Y(v)}" y2="${Y(v)}"/><text class="ai-tk" x="${w - P.r + 6}" y="${Y(v) + 3.5}">${usd(v)}</text>`; });
    // 가로축: 월 눈금 + 1월에 연도
    const days = (t1 - t0) / 864e5, stepM = days > 600 ? 3 : days > 300 ? (mobile ? 2 : 1) : 1;
    const d = new Date(t0); d.setDate(1); d.setMonth(d.getMonth() + 1); d.setHours(0, 0, 0, 0);
    while (+d <= t1) {
      const x = X(+d), m = d.getMonth();
      if (m % stepM === 0) {
        g += `<line class="ai-grid mid" x1="${x}" x2="${x}" y1="${P.t}" y2="${H - P.b}"/><text class="ai-tk" x="${x}" y="${H - P.b + 14}" text-anchor="middle">${m + 1}월</text>`;
        if (m === 0) g += `<line x1="${x}" x2="${x}" y1="${H - P.b}" y2="${H - 6}" stroke="var(--ink-2)" opacity=".5"/><text x="${x + 4}" y="${H - 6}" font-size="12" font-weight="700" fill="var(--ink-2)">${d.getFullYear()}</text>`;
      }
      d.setMonth(d.getMonth() + 1);
    }
    if (days <= 60) { const dd = new Date(t0); dd.setHours(0, 0, 0, 0); dd.setDate(dd.getDate() + 1); while (+dd <= t1) { if (dd.getDay() === 1) g += `<text class="ai-tk" x="${X(+dd)}" y="${H - P.b + 28}" text-anchor="middle">${dd.getMonth() + 1}/${dd.getDate()}</text>`; dd.setDate(dd.getDate() + 1); } }
    g += `<line class="cp-axis" x1="${P.l}" x2="${w - P.r}" y1="${H - P.b}" y2="${H - P.b}"/><line class="cp-axis" x1="${w - P.r}" x2="${w - P.r}" y1="${P.t}" y2="${H - P.b}"/>`;
    // 계단선(값이 바뀐 날 수직으로 꺾임) + 이동평균
    vis.forEach((s) => {
      const pts = s.pts;
      if (pts.length > 1) {
        let dd = `M${X(Date.parse(pts[0].d))},${Y(pts[0].avg)}`;
        for (let k = 1; k < pts.length; k++) dd += `H${X(Date.parse(pts[k].d))}V${Y(pts[k].avg)}`;
        g += `<path d="${dd}" fill="none" stroke="${s.c}" stroke-width="2.2" stroke-linejoin="round"/>`;
      } else g += `<circle cx="${X(Date.parse(pts[0].d))}" cy="${Y(pts[0].avg)}" r="4" fill="${s.c}"/>`;
      if (st.ma && s.rows.length >= 20) {
        const all = s.rows, ma = [];
        for (let k = 19; k < all.length; k++) if (Date.parse(all[k].d) >= t0) ma.push(`${X(Date.parse(all[k].d))},${Y(all.slice(k - 19, k + 1).reduce((q, x) => q + x.avg, 0) / 20)}`);
        if (ma.length > 1) g += `<polyline points="${ma.join(" ")}" fill="none" stroke="${s.c}" stroke-width="1.3" stroke-dasharray="4 3" opacity=".75"/>`;
      }
    });
    // 오른쪽 끝값 꼬리표(겹치면 위아래로 밀어냄)
    const tags = vis.map((s) => ({ s, y: Y(s.pts.at(-1).avg), v: s.pts.at(-1).avg })).sort((p, q) => p.y - q.y);
    for (let k = 1; k < tags.length; k++) if (tags[k].y - tags[k - 1].y < 17) tags[k].y = tags[k - 1].y + 17;
    const over = tags.length ? tags.at(-1).y - (H - P.b - 8) : 0;
    if (over > 0) tags.forEach((t) => (t.y -= over));
    tags.forEach(({ s, y, v }) => {
      const x = w - P.r + 1, tw = P.r - 4;
      g += `<path d="M${x},${y} l6,-8 h${tw - 6} v16 h-${tw - 6} z" fill="${s.c}"/><text x="${x + 8}" y="${y + 4}" font-size="12" font-weight="700" fill="#fff">${usd(v)}</text>`;
    });
    // 마우스 올리면 그날 값 전부
    const allD = [...new Set(vis.flatMap((s) => s.pts.map((r) => r.d)))].sort();
    allD.forEach((dt, k) => {
      const x = X(Date.parse(dt)), xn = k + 1 < allD.length ? X(Date.parse(allD[k + 1])) : w - P.r, xp = k ? X(Date.parse(allD[k - 1])) : P.l;
      const txt = `${ymd(dt)} · ` + vis.map((s) => { const r = [...s.pts].reverse().find((q) => q.d <= dt); return r ? `${s.name} ${usd(r.avg)}` : null; }).filter(Boolean).join(", ");
      g += `<rect class="cp-hov" x="${(xp + x) / 2}" y="${P.t}" width="${Math.max(1, (x + xn) / 2 - (xp + x) / 2)}" height="${H - P.t - P.b}" ${tipAttr(txt)}/>`;
    });
    if (log) g += `<text class="ai-tk" x="${P.l + 4}" y="${P.t + 10}">로그 눈금</text>`;
    return `<svg class="ai-svg" viewBox="0 0 ${w} ${H}" width="${w}" height="${H}" role="img" aria-label="메모리 현물가 추이">${g}</svg>`;
  }

  // ---------- CPU 인상 타임라인: 회사마다 한 줄, 사건마다 '서버 12%' 같은 이름표를 날짜 자리에 붙인다
  function cpuChart(ev, w) {
    const yr = new Date().getFullYear();
    const t0 = Date.parse(`${yr}-01-01`), t1 = Date.parse(`${yr}-12-31`);
    const list = ev.filter((e) => Date.parse(e.date) >= t0).sort((a, b) => a.date.localeCompare(b.date));
    const LANES = [["Intel", "인텔"], ["AMD", "AMD"], ["Intel·AMD", "인텔·AMD"], ["Qualcomm", "퀄컴"]].filter(([k]) => list.some((e) => e.company === k));
    list.filter((e) => !LANES.some(([k]) => k === e.company)).forEach((e) => { if (!LANES.some(([k]) => k === e.company)) LANES.push([e.company, e.company]); });
    const mobile = w < 520, LW = mobile ? 58 : 76, R = 10, RH = 26, FS = mobile ? 11 : 12;
    const X = (t) => LW + (t - t0) / (t1 - t0) * (w - LW - R);
    const label = (e) => `${e.segment === "all" ? "" : SEG[e.segment] + " "}${e.upto ? "최대 " : ""}${e.pct_lo === e.pct_hi ? +e.pct_hi : +e.pct_lo + "~" + +e.pct_hi}%${e.basis === "ytd" ? " 누적" : ""}`;
    const tw = (t) => [...t].reduce((s, ch) => s + (/[가-힣]/.test(ch) ? FS * 0.95 : FS * 0.6), 0) + 14;
    // 줄마다 이름표가 겹치지 않게 아래로 쌓는다
    let y = 6, body = "";
    const lanes = LANES.map(([k, name]) => {
      const rows = [], pills = [];
      list.filter((e) => e.company === k).forEach((e) => {
        const x = X(Date.parse(e.date)), t = label(e), wd = tw(t);
        let left = Math.min(Math.max(x - wd / 2, LW + 2), w - R - wd);
        let r = rows.findIndex((end) => left > end + 4);
        if (r < 0) { r = rows.length; rows.push(0); }
        rows[r] = left + wd;
        pills.push({ e, x, t, wd, left, r });
      });
      const h = Math.max(1, rows.length) * RH + 12, top = y; y += h;
      return { k, name, pills, top, h };
    });
    const H = y + 30;
    let g = "";
    // 줄 배경과 회사 이름
    lanes.forEach((L, i) => {
      if (i % 2 === 0) g += `<rect x="0" y="${L.top}" width="${w}" height="${L.h}" fill="var(--surface-2)" opacity=".55" rx="6"/>`;
      const two = mobile && L.name.includes("·"), nmv = two ? L.name.split("·") : [L.name];
      g += `<text x="8" y="${L.top + L.h / 2 + 4 - (two ? 7 : 0)}" font-size="${FS + 1}" font-weight="700" fill="${CO[L.k] || "var(--ink)"}">${nmv.map((t, i) => `<tspan x="8" dy="${i ? 15 : 0}">${esc(t)}${two && !i ? "·" : ""}</tspan>`).join("")}</text>`;
    });
    // 월 눈금(가로축)
    for (let m = 0; m < 12; m++) {
      const t = Date.parse(`${yr}-${String(m + 1).padStart(2, "0")}-01`), x = X(t);
      g += `<line class="ai-grid mid" x1="${x}" x2="${x}" y1="4" y2="${y}"/>`;
      if (!mobile || m % 2 === 0) g += `<text class="ai-tk" x="${X(t + 15 * 864e5)}" y="${y + 16}" text-anchor="middle">${m + 1}월</text>`;
    }
    g += `<line class="cp-axis" x1="${LW}" x2="${w - R}" y1="${y}" y2="${y}"/>`;
    // 오늘
    const xn = X(Date.now());
    g += `<line x1="${xn}" x2="${xn}" y1="4" y2="${y}" stroke="var(--ink-2)" stroke-width="1.2" stroke-dasharray="2 3"/><text x="${xn}" y="${y + 28}" font-size="12" fill="var(--ink-2)" text-anchor="middle">오늘</text>`;
    // 이름표
    lanes.forEach((L) => L.pills.forEach(({ e, x, t, wd, left, r }) => {
      const c = CO[e.company] || "var(--ink-2)", py = L.top + 6 + r * RH, done = e.kind !== "plan";
      g += `<g ${tipAttr(`${ymd(e.date)} · ${e.company} ${SEG[e.segment]} · ${rng(e)}${done ? " · 실시" : " · 예정·보도"} · ${e.title}`)} style="cursor:help">
        <line x1="${x}" x2="${x}" y1="${py + 20}" y2="${L.top + L.h}" stroke="${c}" stroke-width="1" opacity=".35"/>
        <rect x="${left}" y="${py}" width="${wd}" height="20" rx="10" fill="${done ? c : "var(--surface)"}" stroke="${c}" stroke-width="1.6" ${done ? "" : 'stroke-dasharray="4 2"'}/>
        <text x="${left + wd / 2}" y="${py + 14}" font-size="${FS}" font-weight="700" text-anchor="middle" fill="${done ? "#fff" : c}">${esc(t)}</text></g>`;
    }));
    return `<svg class="ai-svg" viewBox="0 0 ${w} ${H}" width="${w}" height="${H}" role="img" aria-label="CPU 가격 인상 타임라인">${g}</svg>`;
  }
  const rng = (e) => (e.upto ? "최대 " : "") + (e.pct_lo === e.pct_hi ? `${+e.pct_hi}%` : `${+e.pct_lo}~${+e.pct_hi}%`) + (e.basis === "ytd" ? " (연초 대비 누적)" : "");

  function render() {
    const d = st.data, box = $("#chipBody");
    if (!d || !box) return;
    bindTip(box);
    const mem = d.memory || {}, hist = mem.history || {}, items = mem.items || {}, src = d.sources || {};
    const bad = Object.entries(src).filter(([, v]) => !v.ok).map(([k]) => ({ dram: "메모리 현물가", contract: "계약가 전망", cpu: "CPU 기사" }[k] || k));
    if (!hist[st.pick]) st.pick = Object.keys(hist)[0];

    // 타일
    const tile = (k) => {
      const r = (hist[k] || []).at(-1); if (!r) return "";
      const first = hist[k][0], since = hist[k].length > 1 ? (r.avg / first.avg - 1) * 100 : null;
      return `<button class="tile ai-tile cp-tile${k === st.pick ? " on" : ""}" data-pick="${esc(k)}"><div class="k">${esc(nm(k, items[k]))}</div><div class="v">${usd(r.avg)}</div><div class="d">${ymd(r.d)}${manTag(r)} · 직전 대비 <b class="${r.chg > 0 ? "up" : r.chg < 0 ? "down" : ""}">${sgn(r.chg, 2)}%</b>${since != null ? ` · 집계 시작 대비 <b class="${since >= 0 ? "up" : "down"}">${sgn(since)}%</b>` : ""}</div></button>`;
    };
    const tiles = TILES.map(tile).join("");

    // 전체 품목 표
    const byG = {};
    Object.keys(hist).forEach((k) => { const g = k.split("/")[0]; (byG[g] = byG[g] || []).push(k); });
    const order = ["dram", "module", "wafer", "gddr", "flash"];
    const tbl = order.filter((g) => byG[g]).map((g) => byG[g].map((k, i) => {
      const r = hist[k].at(-1), n = NAME[k];
      return `<tr class="${k === st.pick ? "on" : ""}" data-pick="${esc(k)}"><td>${i === 0 ? `<b>${GROUP[g]}</b>` : ""}</td><td>${esc(nm(k, items[k]))}${n && n[1] ? `<small> ${esc(n[1])}</small>` : ""}</td><td class="num"><b>${usd(r.avg)}</b></td><td class="num ${r.chg > 0 ? "up" : r.chg < 0 ? "down" : ""}">${sgn(r.chg, 2)}%</td><td class="num muted">${r.lo == null ? "–" : `${usd(r.lo)} ~ ${usd(r.hi)}`}</td><td class="tnum muted">${md(r.d)}${manTag(r)}</td><td class="num muted">${hist[k].length}일</td></tr>`;
    }).join("")).join("");
    if (!st.off) st.off = new Set(Object.keys(hist).filter((k) => HIDE0.test(k)));
    const gKeys = Object.keys(hist).filter((k) => k.startsWith(st.grp + "/"));
    const series = gKeys.map((k, i) => ({ k, name: nm(k, items[k]), c: SC[i % SC.length], rows: hist[k], on: !st.off.has(k) }));
    const ago = (rows, n) => { const t = Date.parse(rows.at(-1).d) - n * 864e5; const r = [...rows].reverse().find((q) => Date.parse(q.d) <= t); return r ? (rows.at(-1).avg / r.avg - 1) * 100 : null; };
    const lg = series.map((x) => { const r = x.rows.at(-1), y1 = ago(x.rows, 365), m1 = ago(x.rows, 30);
      return `<button class="cp-lgb${x.on ? "" : " off"}" data-ser="${esc(x.k)}" style="--c:${x.c}"><i></i><span>${esc(x.name)}</span><b>${usd(r.avg)}</b>${m1 != null ? `<em class="${m1 >= 0 ? "up" : "down"}">1개월 ${sgn(m1)}%</em>` : ""}${y1 != null ? `<em class="${y1 >= 0 ? "up" : "down"}">1년 ${sgn(y1)}%</em>` : ""}</button>`; }).join("");
    const gtabs = GTABS.filter(([g]) => Object.keys(hist).some((k) => k.startsWith(g + "/"))).map(([g, t]) => `<button class="toggle" aria-pressed="${g === st.grp}" data-grp="${g}">${t}</button>`).join("");
    const rtabs = RANGES.map(([t, n]) => `<button class="toggle" aria-pressed="${n === st.range}" data-rng="${n}">${t}</button>`).join("");
    const maxLen = Math.max(0, ...series.map((x) => x.rows.length));
    const pr = hist[st.pick] || [], firstDay = Object.keys(hist).filter((k) => k.startsWith("dram/")).flatMap((k) => hist[k]).map((r) => r.d).sort()[0];

    // 계약가 전망
    const mc = (d.memory_contract || []).slice().sort((a, b) => (b.qtr || "").localeCompare(a.qtr || "") || b.date.localeCompare(a.date));
    const mmax = Math.max(20, ...mc.map((x) => Math.abs(x.pct_hi)));
    const mcRows = mc.slice(0, 10).map((x) => `<div class="cp-crow" ${tipAttr(x.title)}><span class="cp-q">${esc((x.qtr || "").replace(/^20(\d\d)Q(\d)$/, "$1년 $2분기") || "–")}</span><span class="cp-prod">${esc(x.product)}</span><span class="cp-cbar"><i style="left:${Math.min(x.pct_lo, x.pct_hi) / mmax * 100}%;width:${Math.max(1.5, Math.abs(x.pct_hi - x.pct_lo) / mmax * 100)}%;background:${x.pct_hi < 0 ? "var(--down)" : "var(--up)"}"></i></span><b class="num ${x.pct_hi < 0 ? "down" : "up"}">${x.pct_lo === x.pct_hi ? sgn(x.pct_hi, 0) : `${sgn(x.pct_lo, 0)}~${Math.abs(x.pct_hi)}`}%</b><a href="${esc(x.link)}" target="_blank" rel="noopener noreferrer">${esc(x.outlets[0])}${x.outlets.length > 1 ? ` 외 ${x.outlets.length - 1}` : ""} ↗</a></div>`).join("");

    // CPU
    const cpu = d.cpu || [];
    const cpuRows = cpu.slice(0, 16).map((e) => `<tr><td class="tnum">${ymd(e.date)}</td><td><span class="ai-dot" style="background:${CO[e.company] || "var(--ink-2)"}"></span>${esc(e.company)}</td><td>${SEG[e.segment]}</td><td class="num"><b class="up">${rng(e)}</b></td><td>${e.kind === "plan" ? '<span class="ai-ntag target">예정·보도</span>' : '<span class="cp-done">실시</span>'}</td><td class="cp-title" ${tipAttr(e.title)}>${esc(e.title)}</td><td><a href="${esc(e.link)}" target="_blank" rel="noopener noreferrer" ${tipAttr(e.outlets.join(", "))}>${esc(e.outlets[0])}${e.outlets.length > 1 ? ` 외 ${e.outlets.length - 1}` : ""} ↗</a></td></tr>`).join("");
    const yr = new Date().getFullYear();
    const thisYr = cpu.filter((e) => e.date.startsWith(String(yr)) && e.kind !== "plan" && e.basis !== "ytd");
    const nIntel = thisYr.filter((e) => e.company.includes("Intel")).length;

    const pm = pr.length ? ago(pr, 30) : null, pName = pr.length ? nm(st.pick, items[st.pick]) : "";
    box.innerHTML = `<section class="card cp-card">
      <div class="card-head wrap"><h2>반도체 가격은 오르고 있나 <span class="sub">메모리 현물가, 계약가 전망, CPU 가격 인상</span></h2></div>
      <p class="ai-meta">갱신 ${esc(d.updated_at)} · 평일 12:40·16:40 KST 자동 수집${bad.length ? ` · <b class="ai-bad">이번 수집 실패: ${bad.join(", ")} (이전 수치 표시)</b>` : ""}</p>

      ${pr.length ? `<p class="ai-lead">${esc(pName)} 현물가는 <b>${usd(pr.at(-1).avg)}</b>${pm != null ? `로 한 달 전보다 <b class="${pm >= 0 ? "up" : "down"}">${Math.abs(pm).toFixed(1)}%</b> ${pm >= 0 ? "올랐습니다" : "내렸습니다"}` : "입니다"}.${mc[0] ? ` 트렌드포스가 전망한 ${esc((mc[0].qtr || "").replace(/^20(\d\d)Q(\d)$/, "$1년 $2분기"))} ${esc(mc[0].product)} 계약가 상승률은 전 분기 대비 <b class="${mc[0].pct_hi < 0 ? "down" : "up"}">${mc[0].pct_lo === mc[0].pct_hi ? sgn(mc[0].pct_hi, 0) : `${sgn(mc[0].pct_lo, 0)}~${Math.abs(mc[0].pct_hi)}`}%</b>입니다.` : ""}</p>` : ""}
      <h3 class="ai-h3">메모리 현물가 <span class="sub">DRAMeXchange 공개 시세 · 칩·모듈 1개 가격(달러)</span></h3>
      <div class="tiles ai-tiles">${tiles}</div>
      <div class="cp-ctl"><div class="cp-tabs">${gtabs}</div><div class="cp-tabs">${rtabs}<button class="toggle" aria-pressed="${st.ma}" data-ma="1">20일 이동평균</button></div></div>
      <div class="cp-lgs">${lg}</div>
      ${V.how("현물가는 시장에서 그때그때 거래되는 메모리 가격입니다. 선 끝에 적힌 숫자가 가장 최근 가격이고, 그래프 위 품목 이름을 누르면 선을 켜고 끌 수 있습니다.")}
      <div id="cpPrice"></div>
      ${V.read("", "현물가는 삼성전자, SK하이닉스, 마이크론이 고객사에 파는 계약가보다 먼저 움직일 때가 많습니다. 계약가 전망이 올라가더라도 현물가가 이미 꺾였다면, 투자자들은 다음 분기 실적보다 그 이후의 가격 하락을 먼저 걱정할 수 있습니다.")}
      <h3 class="ai-h3">메모리 계약가 전망 <span class="sub">트렌드포스 발표 · 전 분기 대비 상승률</span></h3>
      ${mcRows ? `<div class="cp-crows" id="cpContract">${mcRows}</div>` : "<p class='none'>아직 수집된 발표가 없습니다.</p>"}
      <p class="foot-note">삼성전자, SK하이닉스, 마이크론의 실제 판매 가격은 이 계약가를 따라갑니다. 트렌드포스가 새 분기 전망을 발표하면 구글 뉴스에서 자동으로 가져와 추가합니다.</p>

      <details class="ai-more" data-more="chips"${st.more ? " open" : ""}><summary>자세히 보기 · 품목별 표, CPU 가격 인상 타임라인, 자료 기준</summary><div class="ai-more-b">
      <p class="cp-sub">현물가 그래프는 시세가 바뀐 날에만 가격이 움직여 선이 계단 모양으로 그려집니다.${maxLen < 20 ? " 이동평균은 기록이 20일 이상 쌓인 품목부터 나옵니다." : ""}</p>
      <div class="ai-tw"><table class="ai-rep cp-tbl"><thead><tr><th>분류</th><th>품목</th><th class="num">평균가</th><th class="num">직전 대비</th><th class="num">당일 범위</th><th>기준일</th><th class="num">기록 일수</th></tr></thead><tbody>${tbl}</tbody></table></div>
      <p class="foot-note">현물가는 대리점과 중개상이 그때그때 사고파는 가격이라, 대형 고객사가 분기마다 정하는 계약가보다 먼저 움직입니다. DRAMeXchange는 표마다 갱신 주기가 달라 D램 칩은 매일, 모듈과 낸드는 대개 일주일에 한 번 바뀝니다.</p>
      <p class="foot-note">공개 첫 화면에 아직 나오지 않았거나 공개 표에 없는 품목(RDIMM 64GB 등)은 출처를 확인해 직접 입력하고 '수동'으로 표시했습니다. 같은 날짜의 가격이 공개되면 그 가격으로 바뀝니다. '판독'은 차트 이미지(BADONION RESEARCH)의 눈금을 읽어 옮긴 근사값이라 ±2~3% 안팎의 오차가 있습니다. RDIMM 32GB의 2026년 9월 이전 가격과 64GB의 과거 현물가·계약가가 여기에 해당합니다.</p>

      <h3 class="ai-h3">CPU 가격 인상 타임라인 <span class="sub">인텔·AMD·퀄컴 인상 소식 · ${yr}년</span></h3>
      <div class="chart-legend"><span><i class="cp-pill on"></i>인상 실시</span><span><i class="cp-pill"></i>인상 예정·보도</span><span>각 표시에 마우스를 올리거나 누르면 기사 내용이 나옵니다</span></div>
      <div id="cpCpu"></div>
      <p class="foot-note">CPU는 D램처럼 매일 공개되는 시세가 없습니다. 인텔과 AMD가 가격을 정해 고객사에 통보하기 때문에, 가격 인상 기사를 모아 흐름을 파악합니다. 인텔은 올해 확인된 것만 <b>${nIntel}번</b> 가격을 올렸습니다. 그래프에는 기사 날짜에 맞춰 표시했고, 같은 회사 소식이 비슷한 시기에 몰리면 아래로 쌓았습니다.</p>
      <div class="ai-tw"><table class="ai-rep cp-tbl"><thead><tr><th>날짜</th><th>회사</th><th>구분</th><th class="num">인상률</th><th>상태</th><th>내용</th><th>출처</th></tr></thead><tbody>${cpuRows}</tbody></table></div>
      <p class="foot-note">기사는 제목에 회사 이름과 'price·hike', 인상률(%)이 모두 들어 있는 것만 자동으로 가져옵니다. 그중에서도 같은 숫자를 두 곳 이상이 보도했거나 주요 매체가 보도한 기사만 남깁니다. 제목에 숫자가 없는 큰 사건은 출처를 확인해 직접 추가했습니다. 자료: <a href="https://www.dramexchange.com/" target="_blank" rel="noopener">DRAMeXchange</a>, <a href="https://www.trendforce.com/news/" target="_blank" rel="noopener">TrendForce</a>, 구글 뉴스.</p>
      </div></details>
    </section>`;
    $("#cpPrice").innerHTML = memChart(series, W($("#cpPrice")));
    $("#cpCpu").innerHTML = cpuChart(cpu, W($("#cpCpu")));
    // 자료 기준일: 화면에 켜 둔 품목의 마지막 시세 날짜(품목마다 다르면 범위로)
    const dd = series.filter((x) => x.on && x.rows.length).map((x) => x.rows.at(-1).d).sort();
    if (dd.length) V.asof("cpPrice", dd[0] === dd.at(-1) ? V.day(dd[0]) : `${V.day(dd[0])}~${V.day(dd.at(-1)).slice(5)} (품목마다 다름)`, d.updated_at, "DRAMeXchange");
    if (mc.length) V.asof("cpContract", `${V.day(mc.map((x) => x.date).sort().at(-1))} 발표`, d.updated_at, "트렌드포스");
    if (cpu.length) V.asof("cpCpu", `${V.day(cpu.map((x) => x.date).sort().at(-1))} 기사`, d.updated_at, "구글 뉴스");
    box.querySelector('[data-more="chips"]')?.addEventListener("toggle", (e) => { if (e.target.open === !!st.more) return; st.more = e.target.open; render(); });
    box.querySelectorAll("[data-pick]").forEach((el) => el.addEventListener("click", () => { st.pick = el.dataset.pick; st.grp = st.pick.split("/")[0]; st.off.delete(st.pick); render(); }));
    box.querySelectorAll("[data-grp]").forEach((el) => el.addEventListener("click", () => { st.grp = el.dataset.grp; render(); }));
    box.querySelectorAll("[data-rng]").forEach((el) => el.addEventListener("click", () => { st.range = +el.dataset.rng; render(); }));
    box.querySelectorAll("[data-ma]").forEach((el) => el.addEventListener("click", () => { st.ma = !st.ma; render(); }));
    box.querySelectorAll("[data-ser]").forEach((el) => el.addEventListener("click", () => { const k = el.dataset.ser; st.off.has(k) ? st.off.delete(k) : st.off.add(k); render(); }));
  }

  async function load(force) {
    if (!$("#chipBody")) return;
    if (!st.data || force) {
      if (!st.loading || force) st.loading = fetch("data/chip_prices.json?v=" + Date.now(), { cache: "no-store" }).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); });
      try { st.data = await st.loading; } catch (e) { st.loading = null; $("#chipBody").innerHTML = "<p class='ai-meta'>반도체 가격 자료를 불러오지 못했습니다. 잠시 후 새로고침해 주십시오.</p>"; return; }
    }
    render();
  }
  const visible = () => !$("#viewAi").hidden;
  let lastW = innerWidth, rz;
  addEventListener("resize", () => { if (innerWidth === lastW) return; lastW = innerWidth; clearTimeout(rz); rz = setTimeout(() => { if (st.data && visible()) render(); }, 200); });

  // ai.js 의 show·rerender·reload 에 얹는다
  const ai = window.__ai || {};
  window.__ai = {
    show: () => { ai.show && ai.show(); load(false); },
    rerender: () => { ai.rerender && ai.rerender(); if (st.data && visible()) render(); },
    reload: () => { ai.reload && ai.reload(); st.data = null; if (visible()) load(true); },
  };
  if (visible()) load(false);
})();
