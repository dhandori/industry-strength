/* 매크로 탭 '미국 물가·고용(고통지수)' 묶음 (2026-10-27 추가)
   자료: data/us_econ.json — scripts/us_econ.py 가 FRED 공개 자료로 만든다(.github/workflows/us-econ.yml).
   매크로 탭에서 '미국'을 골랐을 때만 #mxEcon 에 그린다. macro.js 는 render 끝에 window.__econ.render(시장) 만 부른다.
   2026-10-30: 고통지수는 경기 묶음의 첫 카드(맨 위에 따로 두니 튀어서 옮김). */
(() => {
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const col = (lv) => `var(--mx${lv || 0})`;
  const st = { data: null, loading: null, span: 60 };
  const SPANS = [[24, "2년"], [60, "5년"], [120, "10년"], [0, "전체"]];
  try { const v = localStorage.getItem("ec-span"); if (v != null && SPANS.some(([n]) => n === +v)) st.span = +v; } catch (e) {}
  const ym = (d) => `${d.slice(0, 4)}.${+d.slice(5, 7)}`;
  const ymK = (d) => `${+d.slice(0, 4)}년 ${+d.slice(5, 7)}월`;
  const mdK = (d) => `${+d.slice(5, 7)}/${+d.slice(8, 10)}`;

  // 지표 설명: 이름, 무엇인가, 단위 표시, 상태 판정(값 → [단계, 꼬리표]), 기준선, 막대 그래프 여부
  const MAN = (v) => v >= 1e6 ? `${(v / 1e4).toFixed(1)}만` : `${(v / 1e4).toFixed(1)}만`;
  const DEF = {
    cpi: { n: "소비자물가 상승률 (CPI, 전년 대비)", g: "물가", f: (v) => v.toFixed(1) + "%", ref: [2],
      why: "소비자가 사는 물건과 서비스 가격이 1년 전보다 몇 % 올랐는지 나타냅니다. 연준 목표가 2% 근처라서, 이보다 높을수록 연준이 금리를 내리기 어렵습니다.",
      lv: (v) => v <= 2.5 ? [5, "목표 근처"] : v <= 3.5 ? [3, "목표보다 높음"] : v <= 5 ? [2, "높음"] : [1, "매우 높음"], extra: (x) => `최근 3개월 연율 ${x.toFixed(1)}%` },
    core_cpi: { n: "근원 소비자물가 (식품·에너지 제외 CPI)", g: "물가", f: (v) => v.toFixed(1) + "%", ref: [2],
      why: "가격 변동이 심한 식품과 에너지를 뺀 물가입니다. 물가의 기본 흐름을 볼 수 있어서 연준이 더 중요하게 봅니다.",
      lv: (v) => v <= 2.5 ? [5, "목표 근처"] : v <= 3.5 ? [3, "목표보다 높음"] : v <= 5 ? [2, "높음"] : [1, "매우 높음"], extra: (x) => `최근 3개월 연율 ${x.toFixed(1)}%` },
    core_pce: { n: "근원 PCE 물가 (연준이 가장 중시하는 물가)", g: "물가", f: (v) => v.toFixed(1) + "%", ref: [2],
      why: "PCE 물가에서 가격 변동이 심한 식품과 에너지를 뺀 수치입니다. 연준의 2% 목표는 전체 PCE 물가가 기준이지만, 물가의 기본 흐름을 판단할 때는 이 수치를 가장 중요하게 봅니다. CPI보다 늦게 나옵니다.",
      lv: (v) => v <= 2.3 ? [5, "목표 근처"] : v <= 3 ? [3, "목표보다 높음"] : v <= 4 ? [2, "높음"] : [1, "매우 높음"], extra: (x) => `최근 3개월 연율 ${x.toFixed(1)}%` },
    unrate: { n: "실업률", g: "고용", f: (v) => v.toFixed(1) + "%", ref: [],
      why: "일하고 싶어도 일자리를 구하지 못한 사람의 비율입니다. 경기가 침체로 가는지 판단하려면 실업률 자체보다 최근 1년 최저치에서 얼마나 올랐는지를 봐야 합니다. 그래서 많이 쓰는 기준이 '삼의 법칙'인데, 실업률 3개월 평균이 지난 1년 최저치보다 0.5%p 넘게 올랐을 때는 과거에 거의 늘 침체가 시작됐습니다.",
      // 삼의 법칙(2026-11-12 사용자 결정: 따로 카드 대신 이 카드의 보조 줄). 0.3 이상이면 표시를 붙인다.
      lv: (v, i) => i.extra == null || i.extra < 0.3 ? null : i.extra < 0.5 ? [3, "삼의 법칙 경계 근접"] : [1, "삼의 법칙 침체 경보"],
      extra: (x) => `삼의 법칙 ${x.toFixed(2)}%p (0.5%p를 넘으면 침체 경보)` },
    payrolls: { n: "비농업 고용 증감 (한 달 동안 늘어난 일자리)", g: "고용", f: (v) => `${v >= 0 ? "+" : ""}${(v / 10).toFixed(1)}만 명`, ref: [0], bars: true,
      why: "농업을 뺀 미국 일자리가 한 달 동안 얼마나 늘었는지 나타냅니다. 매달 10만 개 넘게 꾸준히 늘면 고용이 탄탄하다고 봅니다. 마이너스로 나온 달은 일자리가 줄어든 것입니다.",
      lv: (v, i) => { const a = i.extra; return a > 100 ? [5, "탄탄"] : a > 30 ? [4, "둔화"] : a > 0 ? [3, "크게 둔화"] : [1, "감소"]; }, extra: (x) => `최근 3개월 평균 ${x >= 0 ? "+" : ""}${(x / 10).toFixed(1)}만 명` },
    claims: { n: "신규 실업수당 청구 (주간)", g: "고용", f: (v) => `${MAN(v)} 건`, ref: [], daily: true,
      why: "한 주 동안 실업수당을 새로 신청한 사람 수입니다. 해고가 늘면 고용 지표 가운데 가장 먼저 오릅니다. 주마다 들쭉날쭉해서 보통 4주 평균으로 흐름을 봅니다.",
      lv: (v, i) => { const a = i.extra; return a < 230000 ? [5, "낮음(해고 적음)"] : a < 270000 ? [4, "보통"] : a < 320000 ? [3, "증가세"] : [2, "높음"]; }, extra: (x) => `4주 평균 ${MAN(x)} 건` },
    cont_claims: { n: "계속 실업수당 청구 (주간)", g: "고용", f: (v) => `${MAN(v)} 명`, ref: [], daily: true,
      why: "실업수당을 계속 받고 있는 사람 수입니다. 늘어나면 일자리를 잃은 사람들이 재취업에 애를 먹고 있다고 볼 수 있습니다.",
      lv: (v, i) => { const y = i.year_ago ? v / i.year_ago - 1 : 0; return y > 0.15 ? [2, "1년 새 크게 증가"] : y > 0.05 ? [3, "증가세"] : [5, "안정"]; } },
    vu: { n: "구인 건수 ÷ 실업자 수", g: "고용", f: (v) => v.toFixed(2) + "배", ref: [1],
      why: "실업자 한 명당 빈 일자리가 몇 개인지 나타냅니다. 1을 넘으면 사람보다 일자리가 많아 임금이 오르기 쉽고, 1 아래로 내려가면 노동시장이 식고 있다고 봅니다.",
      lv: (v) => v >= 1.2 ? [4, "일손 부족(임금 상승 압력)"] : v >= 1 ? [5, "균형"] : v >= 0.8 ? [3, "둔화"] : [2, "부진"] },
  };

  // ---------- 그래프 (월별·주별·일별 공통)
  function chart(series, opt) {
    let s = series;
    if (opt.days) {
      // 거래일 기준: 매일 자료는 마지막 N+1개, 매주 자료는 N거래일 ≈ N×7/5 달력일
      if (opt.weekly) { const e = new Date(s.at(-1)[0] + "T00:00:00Z"); e.setUTCDate(e.getUTCDate() - Math.round(opt.days * 7 / 5)); const from = e.toISOString().slice(0, 10); s = s.filter((p) => p[0] >= from); }
      else s = s.slice(-(opt.days + 1));
    }
    if (opt.months) { const end = s.at(-1)[0]; const y = +end.slice(0, 4), m = +end.slice(5, 7) - opt.months; const from = `${y + Math.floor((m - 1) / 12)}-${String(((m - 1) % 12 + 12) % 12 + 1).padStart(2, "0")}-01`; s = s.filter((p) => p[0] >= from); }
    if (s.length < 2) return "";
    const small = innerWidth < 640, W = small ? 360 : (opt.W || 600), H = opt.h || (small ? 170 : 180), L = small ? 40 : 46, R = 10, T = 10, B = 24;
    const lines = opt.lines || [{ v: s.map((p) => p[1]), c: "var(--price)", w: 1.8 }];
    if (opt.lines) lines.forEach((ln) => { ln.v = ln.v.slice(-s.length); });
    const vals = lines.flatMap((ln) => ln.v).concat(opt.ref || []).filter((v) => v != null);
    let lo = Math.min(...vals), hi = Math.max(...vals);
    if (opt.bars) lo = Math.min(lo, 0);
    const pad = (hi - lo) * 0.08 || 1; lo -= pad; hi += pad;
    // 2026-11-21: 눈금을 딱 떨어지는 값(1·2·2.5·5×10ⁿ 간격)에 둔다. 예전엔 범위를 4등분한 7.8·9.7 같은 자리에
    // 반올림한 글자(8·10)를 붙여 선이 실제와 다른 값으로 읽혔다(1년 고통지수 8.05가 '8' 선 위로 보임).
    let ticks = [];
    for (const m of [1, 2, 2.5, 5, 10, 20, 25, 50]) {
      const step = m * 10 ** Math.floor(Math.log10((hi - lo) / 4));
      if ((hi - lo) / step > 6) continue;
      const a = Math.floor(lo / step) * step, b = Math.ceil(hi / step) * step;
      const t = []; for (let v = a; v <= b + step / 2; v += step) t.push(+v.toFixed(10));
      if (new Set(t.map((v) => opt.ax(v))).size === t.length) { ticks = t; break; }   // 글자가 겹치면(0.5 간격에 소수 0자리) 더 넓게
    }
    if (ticks.length > 1) { lo = ticks[0]; hi = ticks.at(-1); }
    // 매일 자료를 거래일 수로 자른 경우(days)만 순서대로, 나머지는 날짜 간격대로 놓는다(빠진 달이 있어도 간격이 맞게)
    const t0 = Date.parse(s[0][0]), tN = Date.parse(s.at(-1)[0]);
    const x = opt.days ? (i) => L + (W - L - R) * i / (s.length - 1) : (i) => L + (W - L - R) * (Date.parse(s[i][0]) - t0) / (tN - t0);
    const y = (v) => T + (H - T - B) * (1 - (v - lo) / (hi - lo));
    let g = "";
    for (const v of ticks) { const yy = y(v).toFixed(1); g += `<line x1="${L}" x2="${W - R}" y1="${yy}" y2="${yy}" stroke="var(--grid)"/><text x="${L - 6}" y="${+yy + 3.5}" text-anchor="end" font-size="12" fill="var(--muted)">${opt.ax(v)}</text>`; }
    if (opt.zone != null && opt.zone < hi) g += `<rect x="${L}" y="${T}" width="${W - L - R}" height="${Math.max(0, y(opt.zone) - T).toFixed(1)}" fill="var(--mx1)" opacity=".07"/>`;   // 위험 구간 칠하기
    (opt.ref || []).filter((v) => v > lo && v < hi).forEach((v) => { g += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="${opt.refC || "var(--mx2)"}" stroke-dasharray="3 3"/>`; });
    // 가로축: 기간 길이에 맞춰 해(年) 또는 달
    const span = (Date.parse(s.at(-1)[0]) - Date.parse(s[0][0])) / 3.156e10;
    const every = span > 40 ? 10 : span > 15 ? 5 : span > 6 ? 2 : span > 2.5 ? 1 : 0;
    let xt = "", last = "";
    const tk = (i, t) => { const xx = x(i).toFixed(1), end = W - R - x(i) < 18; return `<line x1="${xx}" x2="${xx}" y1="${H - B}" y2="${H - B + 4}" stroke="var(--muted)"/><text x="${end ? W - R : xx}" y="${H - 7}" text-anchor="${end ? "end" : "middle"}" font-size="12" fill="var(--muted)">${t}</text>`; };
    // 반년이 안 되는 짧은 기간(20·60거래일 등): 날짜(월/일) 눈금을 끝에서부터 고르게
    if (span < 0.5) { const st2 = Math.max(1, Math.ceil(s.length / (small ? 4 : 6))); for (let i = s.length - 1; i >= 0; i -= st2) if (x(i) - L > 14) xt += tk(i, `${+s[i][0].slice(5, 7)}/${+s[i][0].slice(8, 10)}`); }
    else s.forEach((p, i) => {
      const yr = +p[0].slice(0, 4), mo = +p[0].slice(5, 7);
      const key = every ? String(yr) : p[0].slice(0, 7);
      if (key === last) return;
      // 1년 안팎은 달마다(휴대폰은 두 달마다), 2년 안팎은 석 달마다(2026-11-21: 1년 그래프에 눈금이 두 개뿐이었다)
      const mstep = span <= 1.3 ? (small ? 2 : 1) : (small ? 6 : 3);
      const show = every ? (last && yr % every === 0) : (last && (mo - 1) % mstep === 0);
      last = key;
      if (!show) return;
      xt += tk(i, every ? yr : window.__ct ? __ct.mlab(p[0]) : ym(p[0]));   // 오른쪽 끝 글자는 잘리지 않게 끝에 맞춤
    });
    let body = "";
    if (opt.bars) {
      const bw = Math.max(1, (W - L - R) / s.length - 1);
      body = s.map((p, i) => `<rect x="${(x(i) - bw / 2).toFixed(1)}" y="${Math.min(y(p[1]), y(0)).toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.abs(y(p[1]) - y(0)).toFixed(1)}" fill="${p[1] >= 0 ? "var(--up)" : "var(--down)"}" opacity=".75"/>`).join("");
      if (opt.avg) body += `<path d="${opt.avg.slice(-s.length).map((v, i) => (i ? "L" : "M") + x(i).toFixed(1) + "," + y(v).toFixed(1)).join("")}" fill="none" stroke="var(--ink)" stroke-width="1.6"/>`;
    }
    for (const ln of lines.slice(opt.bars ? 1 : 0)) {
      let d = "", pen = false;
      ln.v.forEach((v, i) => { if (v == null) { pen = false; return; } d += (pen ? "L" : "M") + x(i).toFixed(1) + "," + y(v).toFixed(1); pen = true; });
      body += `<path d="${d}" fill="none" stroke="${ln.c}" stroke-width="${ln.w || 1.6}"${ln.dash ? ` stroke-dasharray="${ln.dash}"` : ""} stroke-linejoin="round"/>`;
    }
    // 점이 적으면(1년 월별 등) 주인공 선에 달마다 점을 찍어 어느 달 값인지 보이게
    if (!opt.bars && s.length <= 30) lines[0].v.forEach((v, i) => { if (v != null && i < s.length - 1) body += `<circle cx="${x(i).toFixed(1)}" cy="${y(v).toFixed(1)}" r="2.6" fill="${lines[0].c}" stroke="var(--surface)" stroke-width="1"/>`; });
    // 표시할 점(예: 과거 고점) [날짜, 값, 글자]
    (opt.marks || []).forEach(([d, v, t, below]) => {
      const i = s.findIndex((p) => p[0] === d);
      if (i < 0) return;
      const xx = x(i), yy = y(v), right = xx > W - 60;
      body += `<circle cx="${xx.toFixed(1)}" cy="${yy.toFixed(1)}" r="3.5" fill="var(--mx1)" stroke="var(--surface)" stroke-width="1.5"/><text x="${(xx + (right ? -6 : 0)).toFixed(1)}" y="${(below ? yy + 16 : yy - 7).toFixed(1)}" text-anchor="${right ? "end" : "middle"}" font-size="12" font-weight="700" fill="var(--mx1)" paint-order="stroke" stroke="var(--surface)" stroke-width="3">${esc(t)}</text>`;
    });
    const lv = lines[0].v.at(-1);
    if (!opt.bars && lv != null) body += `<circle cx="${x(s.length - 1)}" cy="${y(lv)}" r="4.5" fill="${opt.dot || "var(--price)"}" stroke="var(--surface)" stroke-width="2"/>`;
    // 날짜·값 띄우기(charttip.js): 주인공 선과 이름 붙은 선만. 값 글자는 opt.tf(없으면 축 글자 방식)
    const tf = opt.tf || opt.ax, tl = lines.filter((ln, k) => k === 0 || ln.n);
    const tip = window.__ct ? __ct.attr({ x: s.map((_, i) => x(i)), d: s.map((p) => p[0]), s: (opt.bars && !opt.lines ? [{ n: opt.name, c: "var(--price)", t: s.map((p) => tf(p[1])) }] : tl.map((ln, k) => ({ n: ln.n || (k === 0 ? opt.name : ""), c: ln.c, t: ln.v.map((v) => v == null ? "" : tf(v)) }))) }) : "";
    return `<svg viewBox="0 0 ${W} ${H}" role="img"${tip}>${g}<line x1="${L}" x2="${W - R}" y1="${H - B}" y2="${H - B}" stroke="var(--muted)"/>${xt}${body}</svg>`;
  }
  // 그래프마다 기간 단추 (2026-10-31). 매일·매주 자료 = 20·60·200거래일 + 2년·5년·전체, 매월 자료 = 1년·2년·5년·10년·20년·전체
  // (매월 자료는 한 달에 점 하나라 20·60거래일로는 그릴 게 없다). 위쪽 '그래프 기간' 버튼을 누르면 모두 그 기간으로 돌아간다.
  const DSP = [[20, "20일"], [60, "60일"], [200, "200일"], ["m24", "2년"], ["m60", "5년"], ["m0", "전체"]];
  const MSP = [["m12", "1년"], ["m24", "2년"], ["m60", "5년"], ["m120", "10년"], ["m240", "20년"], ["m0", "전체"]];
  // 장기로 봐야 하는 지표는 처음부터 길게(2026-10-31). 위쪽 '그래프 기간' 버튼을 누르면 모두 그 기간으로 맞춘다
  // (일자리 증감·실업수당 청구는 2020년 코로나 때 값이 수십 배로 튀어 길게 보면 나머지가 납작해지므로 묶음 기본값 그대로)
  const ECON_DEF = { misery: "m0", household: "m0", treasury: "m0", cpi: "m120", core_cpi: "m120", core_pce: "m120", unrate: "m120", vu: "m120", kr_credit: "m0", kr_ratio: "m0" };
  st.cs = { ...ECON_DEF };
  const spOf = (key, daily, def) => st.cs[key] ?? def ?? (daily ? (st.span === 24 ? "m24" : st.span === 0 ? "m0" : "m60") : `m${st.span}`);
  const spOpt = (key, daily, def) => { const v = spOf(key, daily, def); return typeof v === "number" ? { days: v } : { months: +v.slice(1) }; };
  const pick = (key, daily, def) => { const v = spOf(key, daily, def); return `<span class="mx-mini" role="group" aria-label="이 그래프 기간">${(daily ? DSP : MSP).map(([n, t]) => `<button type="button" data-ecs="${key}" data-v="${n}" aria-pressed="${v === n}">${t}</button>`).join("")}</span>`; };

  // ---------- 카드
  function card(i) {
    const D = DEF[i.key];
    const lv = D.lv(i.value, i);
    const dateTxt = D.daily ? `${mdK(i.date)}` : ymK(i.date);
    const ch = i.prev == null ? "" : (() => {
      const dv = i.value - i.prev;
      if (i.key === "payrolls") return "";
      // 변화 폭: %는 %p로, 나머지는 같은 단위로
      const amt = D.f(Math.abs(dv)).replace(/^[+-]/, "").replace(/%$/, "%p").replace(/%p p$/, "%p");
      return `<span class="ec-ch">${D.daily ? "전주 대비" : "전월 대비"} <b class="${dv > 0 ? "up" : dv < 0 ? "down" : ""}">${dv > 0 ? "▲" : dv < 0 ? "▼" : ""}${dv === 0 ? "변화 없음" : amt}</b></span>`;
    })();
    const ya = i.year_ago == null || i.key === "payrolls" ? "" : `<span class="ec-ch">1년 전 ${D.f(i.year_ago)}</span>`;
    const ex = D.extra && i.extra != null ? `<span class="ec-ch">${D.extra(i.extra)}</span>` : "";
    let avg = null;
    if (i.key === "payrolls") { const v = i.series.map((p) => p[1]); avg = v.map((_, k) => k < 2 ? null : (v[k] + v[k - 1] + v[k - 2]) / 3); }
    if (i.key === "claims") { const v = i.series.map((p) => p[1]); avg = v.map((_, k) => k < 3 ? null : (v[k] + v[k - 1] + v[k - 2] + v[k - 3]) / 4); }
    const ax = i.key === "claims" || i.key === "cont_claims" ? (v) => (v / 1e4).toFixed(0) + "만" : i.key === "payrolls" ? (v) => (v / 10).toFixed(0) + "만" : (v) => v.toFixed(1);
    const wk = i.key === "claims" || i.key === "cont_claims";
    const svg = chart(i.series, { ...spOpt(i.key, D.daily), weekly: wk, ref: D.ref, ax, tf: D.f, name: D.n.split(" (")[0], bars: D.bars, avg: D.bars ? avg : null, dot: lv ? col(lv[0]) : null,
      lines: !D.bars && avg ? [{ v: i.series.map((p) => p[1]), c: "var(--muted)", w: 1.2 }, { v: avg, c: "var(--price)", w: 2 }] : D.bars ? [{ v: i.series.map((p) => p[1]) }] : null });
    const legend = i.key === "claims" ? `<div class="chart-legend"><span><i style="background:var(--muted)"></i>주간 수치</span><span><i style="background:var(--price)"></i>4주 평균</span>${D.ref.length ? "" : ""}</div>`
      : i.key === "payrolls" ? `<div class="chart-legend"><span><i style="background:var(--up)"></i>증가한 달</span><span><i style="background:var(--down)"></i>감소한 달</span><span><i style="background:var(--ink)"></i>3개월 평균</span></div>`
      : D.ref.length ? `<div class="chart-legend"><span><i style="background:var(--mx2)"></i>기준선 ${D.ref.map((r) => i.key === "vu" ? r + "배" : r + "%(연준 목표)").join(", ")}</span></div>` : "";
    return `<article class="card mx-card ec-card" style="--c:${lv ? col(lv[0]) : "var(--line)"}">
      <div class="mx-head"><div><div class="mx-name">${esc(D.n)}</div></div>${lv ? `<span class="mx-chip" style="--c:${col(lv[0])}">${esc(lv[1])}</span>` : ""}</div>
      <div class="mx-val"><b>${D.f(i.value)}</b><span class="ec-date">${dateTxt}</span>${i.est ? `<span class="ec-est" title="미국 정부 셧다운으로 2025년 10월 물가를 조사하지 못해, BLS가 이달의 전년 대비 상승률을 발표하지 않았습니다. 그래서 2025년 9월과 11월 지수의 평균을 1년 전 수치로 넣어 직접 계산했습니다.">추정</span>` : ""}</div>
      ${i.mom != null ? `<div class="ec-mom">전월 대비 <b class="${i.mom > 0 ? "up" : i.mom < 0 ? "down" : ""}">${i.mom > 0 ? "+" : ""}${i.mom.toFixed(1)}%</b><span class="ec-off">BLS 공식</span><small>${ymK(i.mom_date)} · 계절조정</small></div>` : ""}
      <div class="ec-chs">${ch}${ex}${ya}</div>
      <div class="mx-chart">${pick(i.key, D.daily)}${svg}${legend}</div>
      <div class="mx-why"><b>지표 설명</b> ${esc(D.why)}</div></article>`;
  }

  function hero(m) {
    const lv = m.value < 7 ? [5, "낮음"] : m.value < 10 ? [4, "보통"] : m.value < 13 ? [3, "높음"] : m.value < 17 ? [2, "매우 높음"] : [1, "극심"];
    const s = m.series, ago3 = s.length > 3 ? s[s.length - 4][1] : null;
    const dir = ago3 == null ? "" : m.value > ago3 + 0.2 ? `고통지수는 석 달 전(${ago3.toFixed(1)})보다 <b class="up">높아졌습니다</b>. ` : m.value < ago3 - 0.2 ? `고통지수는 석 달 전(${ago3.toFixed(1)})보다 <b class="down">낮아졌습니다</b>. ` : `고통지수는 석 달 전(${ago3.toFixed(1)})과 비슷합니다. `;
    const cpiS = (st.data.indicators.find((x) => x.key === "cpi") || {}).series || [];
    const unS = (st.data.indicators.find((x) => x.key === "unrate") || {}).series || [];
    const months = spOpt("misery", false).months;
    // 물가·실업률 선은 날짜로 맞춰 붙인다(두 자료는 2014년부터만 있어서 '전체'에서는 고통지수만)
    const cm = Object.fromEntries(cpiS), um = Object.fromEntries(unS);
    const sub = s.filter((p) => p[0] >= (cpiS[0] || [""])[0]);
    const lines = months && cpiS.length
      ? [{ v: sub.map((p) => p[1]), c: "var(--price)", w: 2.4, n: "고통지수" }, { v: sub.map((p) => cm[p[0]] ?? null), c: "var(--ma20)", w: 1.4, dash: "4 3", n: "물가" }, { v: sub.map((p) => um[p[0]] ?? null), c: "var(--ma50)", w: 1.4, dash: "4 3", n: "실업률" }]
      : null;
    const svg = chart(lines ? sub : s, { months, ref: [m.avg], refC: "var(--muted)", ax: (v) => v.toFixed(0), tf: (v) => v.toFixed(1), name: "고통지수", dot: col(lv[0]), lines, h: innerWidth < 640 ? 190 : 210 });
    // 2026-10-30: 맨 위 따로 튀던 큰 카드 → 경기 묶음 첫 카드(다른 지표 카드와 같은 모양, 접으면 값·구성만)
    return `<article class="card mx-card ec-hero" style="--c:${col(lv[0])}">
      <div class="mx-head"><div><div class="mx-name">미국 고통지수 (Misery Index)</div><div class="mx-dir">물가 상승률 + 실업률 · 높을수록 체감 경기가 나쁩니다</div></div><span class="mx-chip" style="--c:${col(lv[0])}">${lv[1]}</span></div>
      <div class="mx-val"><b>${m.value.toFixed(1)}</b><span class="ec-date">${ymK(m.date)}</span>${m.est ? `<span class="ec-est" title="미국 정부 셧다운으로 2025년 10월 물가를 조사하지 못해, BLS가 이달의 전년 대비 상승률을 발표하지 않았습니다. 그래서 2025년 9월과 11월 지수의 평균을 1년 전 수치로 넣어 직접 계산했습니다.">추정</span>` : ""}<span class="ec-formula">= 물가 <b>${m.cpi.toFixed(1)}%</b> + 실업 <b>${m.unrate.toFixed(1)}%</b></span></div>
      <div class="ec-hero-b">
        <div class="ec-hero-l"><p>${dir}1948년 이후를 통틀어 보면 지금보다 낮았던 달이 전체의 <b>${m.pct_rank}%</b>입니다. 역대 평균은 ${m.avg.toFixed(1)}이고, 최근 5년 동안은 ${m.five_lo.toFixed(1)}에서 ${m.five_hi.toFixed(1)} 사이를 오갔습니다. 역대 최고치는 ${ymK(m.peak[0])}에 나온 ${m.peak[1].toFixed(1)}입니다.</p>
          <p class="ec-why"><b>지표 설명</b> 물가 상승률과 실업률을 더한 지수입니다. 높을수록 서민들이 살림살이가 팍팍하다고 느낀다고 보면 됩니다. 그러면 소비가 줄기 쉽고 선거와 정책에도 영향을 줍니다. 10을 넘으면 높은 편, 7 아래면 낮은 편으로 봅니다.</p></div>
        <div class="ec-hero-r"><div class="mx-chart">${pick("misery", false)}${svg}<div class="chart-legend"><span><i style="background:var(--price)"></i>고통지수</span>${lines ? `<span><i style="background:var(--ma20)"></i>물가 상승률</span><span><i style="background:var(--ma50)"></i>실업률</span>` : ""}<span><i style="background:var(--muted)"></i>역대 평균 ${m.avg.toFixed(1)}</span></div></div></div>
      </div>
    </article>`;
  }

  // ---------- 가계 생활비 부담 지수 (2026-11-21 추가, 웰스파고 'household misery index'를 공개 자료로 따라 만든 것)
  function household(h) {
    if (!h || !h.series || h.series.length < 24) return "";
    const v = h.value;
    const lv = v < 90 ? [5, "낮음"] : v < 110 ? [4, "보통"] : v < 125 ? [3, "높음"] : v < 140 ? [2, "매우 높음"] : [1, "극심"];
    const s = h.series, since10 = s.filter((p) => p[0] >= "2010-01-01");
    const higher = since10.filter((p) => p[1] > v).length;
    const rankTxt = higher === 0 ? "2010년 이후 <b>가장 높습니다</b>" : `2010년 이후 이보다 높았던 달은 <b>${higher}번</b>뿐이고, 역대 최고치는 ${ymK(h.peak[0])}에 나온 ${h.peak[1].toFixed(0)}입니다`;
    const dir = h.ago3 == null ? "" : v > h.ago3 + 2 ? `석 달 전(${h.ago3.toFixed(0)})보다 <b class="up">높아졌습니다</b>. ` : v < h.ago3 - 2 ? `석 달 전(${h.ago3.toFixed(0)})보다 <b class="down">낮아졌습니다</b>. ` : `석 달 전(${h.ago3.toFixed(0)})과 비슷합니다. `;
    const svg = chart(s, { ...spOpt("household", false), ref: [100], refC: "var(--muted)", ax: (x) => x.toFixed(0), dot: col(lv[0]), h: innerWidth < 640 ? 190 : 210,
      lines: [{ v: s.map((p) => p[1]), c: "var(--price)", w: 2.4 }, { v: s.map((p) => p[2]), c: "var(--ma20)", w: 1.4, dash: "4 3" }, { v: s.map((p) => p[3]), c: "var(--ma50)", w: 1.4, dash: "4 3" }] });
    const est = h.house_est && h.house_est.length ? `<span class="ec-est" title="집값(케이스-실러)은 두 달 늦게 나옵니다. 그래서 ${h.house_est.map(ymK).join(", ")} 지수는 마지막으로 발표된 집값에 새 대출 금리와 주급을 넣어 계산했습니다.">집값 추정</span>` : "";
    return `<article class="card mx-card ec-hero ec-hh" style="--c:${col(lv[0])}">
      <div class="mx-head"><div><div class="mx-name">가계 생활비 부담 지수 (웰스파고식 고통지수)</div><div class="mx-dir">휘발유 가격 + 주택 구입 부담 · 2010~2025년 평균 = 100 · 높을수록 살림이 빠듯합니다</div></div><span class="mx-chip" style="--c:${col(lv[0])}">${lv[1]}</span></div>
      <div class="mx-val"><b>${v.toFixed(0)}</b><span class="ec-date">${ymK(h.date)}</span>${est}<span class="ec-formula">= 휘발유 <b>${h.gas_idx.toFixed(0)}</b>($${h.gas.toFixed(2)}) · 주택 구입 부담 <b>${h.house_idx.toFixed(0)}</b>(30년 대출 ${h.rate.toFixed(2)}%)의 평균</span></div>
      <div class="ec-hero-b">
        <div class="ec-hero-l"><p>${dir}${rankTxt}. 1년 전에는 ${h.year_ago != null ? h.year_ago.toFixed(0) : "–"} 수준이었습니다.</p>
          <p class="ec-why"><b>지표 설명</b> 미국 가계가 매달 가장 크게 체감하는 기름값과 집값 부담을 하나로 묶은 지수입니다. 2010~2025년 평균이 100이고, 150이면 가계가 평균보다 절반쯤 더 부담하고 있다고 보면 됩니다. 위의 고통지수는 물가 상승률과 실업률로 계산하지만, 이 지수는 실제로 내야 하는 가격으로 계산합니다. 그래서 물가 상승이 멈춰도 쉽게 내려오지 않습니다.</p>
          <p class="ec-why"><b>만든 방법</b> 웰스파고 투자연구소가 EIA 휘발유 가격과 NAR 주택구입능력지수로 만든 지수를 본떴습니다. 웰스파고가 계산식을 공개하지 않은 데다 NAR 과거 자료는 유료라서, 주택 구입 부담은 직접 계산했습니다. 케이스-실러 집값으로 30년 고정금리 대출을 받았을 때 매달 갚아야 할 돈을 평균 주급으로 나누는 방식입니다. 웰스파고 그래프와는 평균 5포인트쯤 차이가 나는데, 2026년 10월에는 둘 다 150으로 같았습니다.</p></div>
        <div class="ec-hero-r"><div class="mx-chart">${pick("household", false)}${svg}<div class="chart-legend"><span><i style="background:var(--price)"></i>생활비 부담 지수</span><span><i style="background:var(--ma20)"></i>휘발유</span><span><i style="background:var(--ma50)"></i>주택 구입 부담</span><span><i style="background:var(--muted)"></i>평균 100</span></div></div></div>
      </div>
    </article>`;
  }

  // ---------- 미국 국채 금리 2년·10년·30년 (매일)
  const TR = [["2년", "var(--ma20)", "연준 기준금리 전망에 가장 민감합니다. 2년물 금리가 내려가면 시장이 금리 인하를 더 기대하고 있다고 봅니다."],
    ["10년", "var(--price)", "주택담보대출과 회사채 금리의 기준이 되는 대표 금리입니다. 금리가 오르면 주가가 눌리고, 특히 성장주가 많이 빠지기 쉽습니다."],
    ["30년", "var(--ma200)", "만기가 가장 긴 국채입니다. 투자자들이 재정 적자나 장기 물가를 걱정하기 시작하면 금리가 많이 오릅니다."]];
  function treasury(t) {
    if (!t || !t.series || t.series.length < 30) return "";
    const s = t.series, f = (v) => v == null ? "–" : v.toFixed(2) + "%";
    const bp = (a, b) => { if (a == null || b == null) return `<span class="muted">–</span>`; const v = Math.round((a - b) * 100); return `<b class="${v > 0 ? "up" : v < 0 ? "down" : ""}">${v > 0 ? "+" : ""}${v}bp</b>`; };
    const row = (k) => `<tr><td><i class="ec-dot" style="background:${TR[k][1]}"></i><b>${TR[k][0]}</b></td><td class="num"><b>${f(t.now[k])}</b></td>
      <td class="num">${bp(t.now[k], t.w1 && t.w1[k + 1])}</td><td class="num">${bp(t.now[k], t.m1 && t.m1[k + 1])}</td><td class="num">${bp(t.now[k], t.y1 && t.y1[k + 1])}</td></tr>`;
    const svg = chart(s.map((r) => [r[0], r[2]]), { ...spOpt("treasury", true), ax: (v) => v.toFixed(1), h: innerWidth < 640 ? 200 : 230,
      tf: (v) => v.toFixed(2) + "%",
      lines: [{ v: s.map((r) => r[2]), c: TR[1][1], w: 2, n: TR[1][0] }, { v: s.map((r) => r[1]), c: TR[0][1], w: 1.6, n: TR[0][0] }, { v: s.map((r) => r[3]), c: TR[2][1], w: 1.6, n: TR[2][0] }] });
    const sp = (a, b) => Math.round((a - b) * 100);
    const c102 = sp(t.now[1], t.now[0]), c3010 = sp(t.now[2], t.now[1]);
    const curve = c102 < 0 ? `10년 금리가 2년 금리보다 <b>${-c102}bp 낮은 역전 상태입니다</b>. 과거에는 경기 침체를 앞두고 이렇게 역전되는 일이 많았습니다.` : `10년 금리가 2년 금리보다 <b>${c102}bp 높${c102 < 30 ? "지만</b> 차이가 작아서 수익률 곡선이 거의 평평합니다" : "습니다</b>"}.`;
    return `<article class="card mx-card ec-tr" style="--c:var(--accent)">
      <div class="mx-head"><div><div class="mx-name">미국 국채 금리 (2년·10년·30년)</div></div><span class="ec-date">${+t.date.slice(5, 7)}/${+t.date.slice(8, 10)} 기준</span></div>
      <div class="ec-tr-grid">
        <div><table class="mem-table ec-tr-t"><thead><tr><th>만기</th><th class="num">현재</th><th class="num">1주</th><th class="num">1개월</th><th class="num">1년</th></tr></thead><tbody>${[0, 1, 2].map(row).join("")}</tbody></table>
          <p class="ec-tr-note">${curve} 30년 금리는 10년 금리보다 ${c3010}bp 높습니다. 표의 1주, 1개월, 1년 칸에는 그때와 비교해 금리가 얼마나 변했는지 적었습니다(1bp = 0.01%p).</p></div>
        <div class="mx-chart">${pick("treasury", true)}${svg}<div class="chart-legend">${[1, 0, 2].map((k) => `<span><i style="background:${TR[k][1]}"></i>${TR[k][0]}</span>`).join("")}</div></div>
      </div>
      <div class="mx-why"><b>지표 설명</b> 미국 정부가 2년, 10년, 30년 만기로 돈을 빌릴 때 내는 금리입니다. ${TR.map(([n, , w]) => `<b>${n}</b>: ${w}`).join(" ")}</div></article>`;
  }

  // ---------- 빚투(신용융자 잔고 증가율) — FINRA, 매월
  const MPEAK = { "1998": "LTCM 위기", "2000": "닷컴 버블 정점", "2007": "금융위기 직전", "2010": "유럽 위기", "2021": "2022년 하락장 직전" };
  function margin(m) {
    if (!m || !m.series || m.series.length < 24) return "";
    const p12 = m.peak12, pk = p12[1], v = m.value;
    const peakOut = pk >= 40 && v <= pk - 10 && m.falls >= 2;
    const lv = peakOut ? [1, "피크아웃 경고"] : v >= 50 ? [2, "과열(역대 고점 수준)"] : v >= 30 ? [3, "높음"] : v >= 0 ? [5, "보통"] : [4, "빚투 감소"];
    const won = (x) => x >= 1e6 ? `${(x / 1e6).toFixed(2)}조 달러` : `${Math.round(x / 1e3).toLocaleString()}억 달러`;
    const lvl = m.level ? `${won(m.level)}${m.level_year_ago ? ` (1년 전 ${won(m.level_year_ago)})` : ""}` : "";
    const peaks = (m.past_peaks || []).filter((p) => p[0] !== p12[0]);
    const marks = peaks.map((p) => [p[0], p[1], p[0].slice(0, 4)]);
    if (pk >= 40) marks.push([p12[0], pk, `이번 ${pk.toFixed(0)}%`, true]);
    const svg = chart(m.series, { ...spOpt("margin", false, "m0"), ref: [0, 50], zone: 50, ax: (x) => x.toFixed(0) + "%", dot: col(lv[0]), marks, W: 1000, h: innerWidth < 640 ? 210 : 300 });
    const story = peakOut
      ? `빚투 증가율은 ${ymK(p12[0])}에 <b>${pk.toFixed(0)}%</b>로 정점을 찍은 뒤 <b>${m.falls}개월 연속 떨어져</b> 지금은 ${v.toFixed(0)}%입니다. 과거에도 증가율이 이렇게 <b>정점을 찍고 꺾일 무렵</b>이면 주가가 고점 부근일 때가 많았습니다.`
      : v >= 50 ? `빚투 잔고가 1년 새 ${v.toFixed(0)}% 늘었습니다. 증가율이 역대 고점 수준(50% 이상)이라, 여기서 꺾이기 시작하면 주가 고점 신호로 봅니다.`
      : `빚투 증가율은 ${v.toFixed(0)}%입니다. 앞으로 50%를 넘었다가 꺾이는지 지켜봐야 합니다.`;
    return `<article class="card mx-card ec-mg" style="--c:${col(lv[0])}">
      <div class="mx-head"><div><div class="mx-name">미국 빚투 (신용융자 잔고, 전년 대비 증가율)</div><div class="mx-dir">📈 50%를 넘었다가 꺾이면 위험</div></div><span class="mx-chip" style="--c:${col(lv[0])}">${lv[1]}</span></div>
      <div class="mx-val"><b>${v.toFixed(1)}%</b><span class="ec-date">${ymK(m.date)}</span></div>
      <div class="ec-chs"><span class="ec-ch">최근 12개월 최고 <b>${pk.toFixed(1)}%</b>(${ym(p12[0])}) → 현재 <b>${v.toFixed(1)}%</b></span>${m.falls ? `<span class="ec-ch"><b class="down">${m.falls}개월 연속 둔화</b></span>` : ""}<span class="ec-ch">1998년 이후 지금보다 낮았던 달은 전체의 ${m.pct_rank}%</span>${lvl ? `<span class="ec-ch">잔고 ${lvl}</span>` : ""}</div>
      <p class="ec-story">${story}</p>
      <div class="mx-chart">${pick("margin", false, "m0")}<div class="mx-chart-t">1998년 이후 흐름 <span>빨간 배경 = 50%를 넘는 과열 구간 · 빨간 점 = 과거 주요 고점</span></div>${svg}</div>
      ${peaks.length ? `<div class="ec-peaks">${peaks.map((p) => `<span><b>${p[0].slice(0, 4)}.${+p[0].slice(5, 7)}</b> ${p[1].toFixed(0)}%${MPEAK[p[0].slice(0, 4)] ? ` · ${MPEAK[p[0].slice(0, 4)]}` : ""}</span>`).join("")}</div>` : ""}
      <div class="mx-why"><b>지표 설명</b> 미국 투자자들이 증권사에서 돈을 빌려 산 주식 금액(신용융자 잔고)이 1년 전보다 몇 % 늘었는지 나타냅니다. 빚투가 빠르게 늘면 시장이 과열됐다고 봅니다. 증가세가 정점에서 꺾이면 투자자들이 빚을 더 내서 사기 어려워졌다고 볼 수 있어, 주가 고점 신호가 되곤 했습니다. 자료: FINRA 신용거래 통계(매월, 다음 달 셋째 주쯤 발표).</div></article>`;
  }

  // ---------- 빚투 보조: 투자자 순신용, 빚투 ÷ GDP (미국, 매월)
  function miniCard(o) {
    return `<article class="card mx-card" style="--c:${col(o.lv[0])}">
      <div class="mx-head"><div><div class="mx-name">${esc(o.n)}</div>${o.dir ? `<div class="mx-dir">${o.dir}</div>` : ""}</div><span class="mx-chip" style="--c:${col(o.lv[0])}">${esc(o.lv[1])}</span></div>
      <div class="mx-val"><b>${o.v}</b><span class="ec-date">${o.date}</span></div>
      <div class="ec-chs">${o.chs.map((c) => `<span class="ec-ch">${c}</span>`).join("")}</div>
      <div class="mx-chart">${o.pick || ""}${o.title ? `<div class="mx-chart-t">${o.title}</div>` : ""}${o.svg}${o.legend || ""}</div>
      <div class="mx-why"><b>지표 설명</b> ${o.why}</div></article>`;
  }
  function marginExtra(m) {
    const out = [];
    const nc = m.net_credit || [];
    if (nc.length > 24) {
      const v = nc.at(-1)[1], low = nc.reduce((a, p) => (p[1] < a[1] ? p : a));
      const lower = Math.round(nc.filter((p) => p[1] < v).length / nc.length * 100);   // 지금보다 빚이 더 많았던 달 비율
      const lv = lower <= 3 ? [1, "역대 최저 수준(빚 최대)"] : lower <= 15 ? [2, "빚이 현금보다 훨씬 많음"] : lower <= 40 ? [3, "빚이 많은 편"] : [5, "보통"];
      const jo = (x) => `${x < 0 ? "−" : "+"}${(Math.abs(x) / 1000).toFixed(2)}조 달러`;
      out.push(miniCard({ n: "투자자 순신용 (여유 현금 − 빚투)", dir: "📉 마이너스가 클수록 위험", lv, v: jo(v), date: ymK(nc.at(-1)[0]),
        chs: [`${nc[0][0].slice(0, 4)}년 이후 지금보다 낮았던 달은 전체의 ${lower}%`, `역대 최저 ${jo(low[1])}(${ym(low[0])})`],
        pick: pick("netcredit", false, "m0"), svg: chart(nc, { ...spOpt("netcredit", false, "m0"), ref: [0], ax: (x) => (x / 1000).toFixed(1) + "조", dot: col(lv[0]), W: 600 }), title: `${nc[0][0].slice(0, 4)}년 이후 흐름(FINRA가 여유 현금을 공개하기 시작한 때부터)`,
        why: "투자자들이 증권계좌에 넣어 둔 여유 현금에서 신용융자(빚)를 뺀 금액입니다. 마이너스가 클수록 현금보다 빚이 많고, 이럴 때 시장이 흔들리면 반대매매까지 나와 주가가 더 크게 떨어질 수 있습니다. 자료: FINRA." }));
    }
    const gr = m.gdp_ratio || [];
    if (gr.length > 24) {
      const v = gr.at(-1)[1], hi = gr.reduce((a, p) => (p[1] > a[1] ? p : a));
      const rank = Math.round(gr.filter((p) => p[1] <= v).length / gr.length * 100);
      const lv = rank >= 97 ? [1, "역대 최고 수준"] : rank >= 85 ? [2, "매우 높음"] : rank >= 65 ? [3, "높음"] : [5, "보통"];
      const marks = (m.past_peaks || []).map((p) => { const g = gr.find((x) => x[0] === p[0]); return g ? [g[0], g[1], g[0].slice(0, 4)] : null; }).filter(Boolean);
      out.push(miniCard({ n: "빚투 ÷ 미국 GDP", dir: "📈 오를수록 위험", lv, v: v.toFixed(2) + "%", date: ymK(gr.at(-1)[0]),
        chs: [`1998년 이후 지금보다 낮았던 달은 전체의 ${rank}%`, `역대 최고 ${hi[1].toFixed(2)}%(${ym(hi[0])})`],
        pick: pick("gdpratio", false, "m0"), svg: chart(gr, { ...spOpt("gdpratio", false, "m0"), ax: (x) => x.toFixed(1) + "%", dot: col(lv[0]), marks, W: 600 }), title: "1998년 이후 흐름 · 빨간 점 = 빚투 증가율이 정점이던 때",
        why: "신용융자 잔고를 미국 명목 GDP로 나눈 비율입니다. 물가가 오르고 경제가 커지면 빚투 금액도 자연히 늘기 때문에, 과열됐는지 보려면 경제 규모와 비교해야 합니다. 자료: FINRA·FRED(GDP, 분기)." }));
    }
    return out.length ? `<div class="mx-grid">${out.join("")}</div>` : "";
  }

  // ---------- 한국 빚투: 신용거래융자 잔고·고객예탁금 (네이버 증권, 매일)
  function krCredit(k) {
    const S = k.series || [];
    if (S.length < 300) return "";
    const dates = S.map((r) => r[0]);
    const idxBefore = (cut) => { let lo = 0, hi = dates.length - 1, a = -1; while (lo <= hi) { const mid = (lo + hi) >> 1; if (dates[mid] <= cut) { a = mid; lo = mid + 1; } else hi = mid - 1; } return a; };
    const yo = [];   // 2010년부터(2000년대 중반은 잔고가 작아 증가율이 수백~천 %로 튀어 그림을 망친다)
    S.forEach((r) => { const d = new Date(r[0] + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() - 365); const j = idxBefore(d.toISOString().slice(0, 10)); if (j >= 0 && S[j][1] && r[0] >= "2010-01-01") yo.push([r[0], Math.round((r[1] / S[j][1] - 1) * 1000) / 10]); });
    const yoRank = Math.round(yo.filter((p) => p[1] <= k.yoy).length / yo.length * 100);
    const ratio = S.map((r) => [r[0], Math.round(r[1] / r[2] * 1000) / 10]);
    const jo = (x) => `${(x / 10000).toFixed(1)}조`;
    const chg = (a, b, t) => { if (!b) return ""; const dv = a - b[1], pc = (a / b[1] - 1) * 100; return `${t} <b class="${dv > 0 ? "up" : dv < 0 ? "down" : ""}">${dv > 0 ? "+" : dv < 0 ? "−" : ""}${Math.abs(dv) >= 10000 ? (Math.abs(dv) / 10000).toFixed(1) + "조" : Math.round(Math.abs(dv)).toLocaleString() + "억"} (${pc > 0 ? "+" : ""}${pc.toFixed(1)}%)</b>`; };
    const pk = k.yoy_peak12, fromAth = (k.credit / k.ath[1] - 1) * 100;
    const peakOut = pk && pk[1] >= 40 && k.yoy <= pk[1] - 15 && fromAth <= -10;
    const lv = peakOut ? [1, "피크아웃(빚투 감소 중)"] : k.yoy >= 50 ? [2, "과열"] : k.yoy >= 25 ? [3, "높음"] : k.yoy >= 0 ? [5, "보통"] : [4, "빚투 감소"];
    // 과거 큰 고점(전년 대비 60% 이상, 앞뒤 약 반년 중 최고)
    const marks = [];
    yo.forEach((p, i) => { if (p[1] >= 60 && p[1] === Math.max(...yo.slice(Math.max(0, i - 120), i + 121).map((x) => x[1])) && !marks.some((m) => m[0].slice(0, 4) === p[0].slice(0, 4))) marks.push([p[0], p[1], p[0].slice(0, 4)]); });
    const story = peakOut
      ? `빚투 잔고는 ${ymK(k.ath[0])}에 <b>${jo(k.ath[1])} 원</b>으로 사상 최고치를 찍은 뒤 <b>${Math.abs(fromAth).toFixed(0)}% 줄었습니다</b>. 전년 대비 증가율도 ${ymK(pk[0])} ${pk[1].toFixed(0)}%에서 지금은 ${k.yoy.toFixed(0)}%로 떨어졌습니다. 과거에도 빚투가 정점을 찍고 꺾이면 개인들이 주식을 덜 살 때가 많았습니다.`
      : k.yoy >= 50 ? `빚투가 1년 새 ${k.yoy.toFixed(0)}% 늘었습니다. 증가율이 과열 구간(50% 이상)이라, 여기서 꺾이면 주가 고점 신호로 봅니다.`
      : `빚투 잔고는 ${jo(k.credit)} 원이고, 1년 전 대비 증가율은 ${k.yoy.toFixed(0)}%입니다.`;
    const lvSvg = chart(S.map((r) => [r[0], r[1]]), { ...spOpt("kr_credit", true), ax: (x) => (x / 10000).toFixed(0) + "조", dot: col(lv[0]), W: 1000, h: innerWidth < 640 ? 200 : 260,
      lines: [{ v: S.map((r) => r[1]), c: "var(--price)", w: 2 }, { v: S.map((r) => r[2] * 0.25), c: "var(--ma50)", w: 1.3, dash: "4 3" }] });
    const yoSvg = chart(yo, { ...spOpt("kr_yoy", true, "m0"), ref: [0, 50], zone: 50, ax: (x) => x.toFixed(0) + "%", dot: col(lv[0]), marks, W: 600 });
    const rtSvg = chart(ratio, { ...spOpt("kr_ratio", true), ax: (x) => x.toFixed(0) + "%", dot: "var(--price)", W: 600 });
    const rr = ratio.map((p) => p[1]), rRank = Math.round(rr.filter((v) => v <= k.ratio).length / rr.length * 100);
    return `<section class="mx-market ec-sec ec-kr" aria-label="한국 빚투">
      <div class="mx-market-h"><h2>🇰🇷 빚투 (신용거래융자)</h2><span class="sub">네이버 증권 증시자금동향 · ${esc(k.date)} 기준 · 2002년부터 매일</span></div>
      <div class="mx-span"><span>그래프 기간</span><div class="seg small" role="group" aria-label="빚투 그래프 기간">${SPANS.map(([n, t]) => `<button type="button" data-ecspan="${n}" aria-pressed="${st.span === n}">${t}</button>`).join("")}</div></div>
      <article class="card mx-card ec-mg" style="--c:${col(lv[0])}">
        <div class="mx-head"><div><div class="mx-name">한국 신용거래융자 잔고 (빚내서 주식을 산 금액)</div><div class="mx-dir">📈 크게 늘었다가 꺾이면 위험</div></div><span class="mx-chip" style="--c:${col(lv[0])}">${lv[1]}</span></div>
        <div class="mx-val"><b>${jo(k.credit)} 원</b><span class="ec-date">${+k.date.slice(5, 7)}/${+k.date.slice(8, 10)}</span></div>
        <div class="ec-chs"><span class="ec-ch">${chg(k.credit, k.w1, "1주")}</span><span class="ec-ch">${chg(k.credit, k.m1, "1개월")}</span><span class="ec-ch">${chg(k.credit, k.y1, "1년")}</span><span class="ec-ch">사상 최고 ${jo(k.ath[1])}(${ym(k.ath[0])}) 대비 <b class="${fromAth < 0 ? "down" : "up"}">${fromAth.toFixed(1)}%</b></span></div>
        <p class="ec-story">${story}</p>
        <div class="mx-chart">${pick("kr_credit", true)}<div class="mx-chart-t">신용융자 잔고와 고객예탁금 <span>예탁금은 비교하기 쉽게 4분의 1로 줄여 그렸습니다</span></div>${lvSvg}
          <div class="chart-legend"><span><i style="background:var(--price)"></i>신용융자 잔고</span><span><i style="background:var(--ma50)"></i>고객예탁금 × ¼ (실제 잔고 ${jo(k.deposit)} 원)</span></div></div>
        <div class="mx-why"><b>지표 설명</b> 개인이 증권사에서 돈을 빌려 산 주식 금액입니다. 빚투가 빠르게 늘면 시장이 과열됐다고 봅니다. 이런 때 주가가 떨어지면 반대매매(강제 처분)가 나와 하락이 더 커질 수 있습니다. 고객예탁금은 주식을 사려고 증권계좌에 넣어 둔 현금입니다.</div>
      </article>
      <div class="mx-grid">
        ${miniCard({ n: "한국 빚투 증가율 (전년 대비)", dir: "📈 50%를 넘었다가 꺾이면 위험", lv, v: (k.yoy > 0 ? "+" : "") + k.yoy.toFixed(1) + "%", date: `${+k.date.slice(5, 7)}/${+k.date.slice(8, 10)}`,
          chs: [pk ? `최근 1년 최고 ${pk[1].toFixed(0)}%(${ym(pk[0])})` : "", `2010년 이후 지금보다 낮았던 날은 전체의 ${yoRank}%`].filter(Boolean),
          pick: pick("kr_yoy", true, "m0"), svg: yoSvg, title: "2010년 이후 흐름 · 빨간 배경 = 50%를 넘는 과열 구간", why: "신용융자 잔고가 1년 전보다 몇 % 늘었는지 나타냅니다. 미국 빚투 증가율과 계산 방식이 같고, 증가율이 정점을 찍고 꺾이면 주가 고점 신호로 봅니다." })}
        ${miniCard({ n: "신용융자 ÷ 고객예탁금", dir: "📈 높을수록 빚 비중이 큼", lv: rRank >= 90 ? [2, "빚 비중 높음"] : rRank >= 70 ? [3, "높은 편"] : [5, "보통"], v: k.ratio.toFixed(1) + "%", date: `${+k.date.slice(5, 7)}/${+k.date.slice(8, 10)}`,
          chs: [`2002년 이후 지금보다 낮았던 날은 전체의 ${rRank}%`, `예탁금 ${jo(k.deposit)} · 1년 전 ${k.y1 ? jo(k.y1[2]) : "–"}`],
          pick: pick("kr_ratio", true), svg: rtSvg, title: "", why: "신용융자 잔고를 고객예탁금으로 나눈 비율입니다. 높을수록 개인들이 증권 계좌에 넣어 둔 현금에 비해 빚을 많이 내서 주식을 샀다고 볼 수 있어, 악재가 나오면 시장이 크게 흔들리기 쉽습니다. 특히 예탁금이 줄면서 이 비율이 오르면 더 위험합니다." })}
      </div>
    </section>`;
  }

  // ---------- 일본 외국인 매매: 재무성 대내·대외 증권투자 (매주 목요일, scripts/jp_flow.py, 2026-12-31)
  function jpFlow(J) {
    const S = J.series || [], n = S.length;
    if (n < 120) return "";
    const amt = (x) => { const a = Math.abs(x); return a >= 10000 ? `${(a / 10000).toFixed(1)}조 엔` : `${a.toLocaleString("ko-KR")}억 엔`; };
    const ax = (x) => x === 0 ? "0" : Math.abs(x) >= 10000 ? `${+(x / 10000).toFixed(1)}조` : `${Math.round(x / 1000) / 10}조`;
    const tf = (x) => x === 0 ? "0" : `${amt(x)} ${x > 0 ? "순매수" : "순매도"}`;
    const act = (x) => x >= 0 ? "순매수" : "순매도", cl = (x) => x > 0 ? "up" : x < 0 ? "down" : "";
    const sum = (k, w, end = n) => S.slice(end - w, end).reduce((a, r) => a + r[k], 0);
    const roll = (k, w) => S.slice(w - 1).map((r, i) => [r[0], sum(k, w, i + w)]);
    const last = S.at(-1), e = new Date(last[0] + "T00:00:00Z"), b = new Date(e); b.setUTCDate(b.getUTCDate() - 6);
    const wk = `${b.getUTCMonth() + 1}월 ${b.getUTCDate()}일~${e.getUTCMonth() === b.getUTCMonth() ? "" : `${e.getUTCMonth() + 1}월 `}${e.getUTCDate()}일`;
    // 같은 방향이 이어진 주 수
    const run = (end) => { let c = 0; while (end - c > 0 && (S[end - 1 - c][1] >= 0) === (S[end - 1][1] >= 0)) c++; return c; };
    const r1 = run(n), r0 = run(n - r1), s4 = sum(1, 4), s52 = sum(1, 52), f4 = roll(1, 4).map((p) => p[1]).sort((x, y) => x - y);
    const lv = s4 >= f4[Math.floor(f4.length * 0.8)] ? [5, "대량 순매수"] : s4 >= 0 ? [5, "순매수"] : s4 <= f4[Math.floor(f4.length * 0.1)] ? [1, "대량 순매도"] : [3, "순매도"];
    const story = (r1 >= 2 ? `외국인은 일본 주식을 <b>${r1}주 연속 ${act(last[1])}</b>했습니다. ${r1}주 동안 ${act(last[1])}한 금액은 모두 ${amt(sum(1, r1))}입니다.`
      : `외국인은 ${wk}에 일본 주식을 <b>${amt(last[1])} ${act(last[1])}</b>했습니다. ${r0 >= 2 ? `그 전에는 ${r0}주 연속 ${act(-last[1])}했습니다.` : `바로 전 주에는 ${amt(S[n - 2][1])} ${act(S[n - 2][1])}했습니다.`}`)
      + ` 최근 1년을 모두 더하면 ${amt(s52)}을 ${act(s52)}했습니다.`;
    const ch = (x, t) => `${t} <b class="${cl(x)}">${amt(x)} ${act(x)}</b>`;
    const weekly = (key, def) => ({ ...spOpt(key, true, def), weekly: true, ax, tf });
    const avg = S.map((_, i) => i < 3 ? null : sum(1, 4, i + 1) / 4);
    const main = chart(S.map((r) => [r[0], r[1]]), { ...weekly("jp_stock", "m24"), bars: true, avg, name: "외국인", W: 1000, h: innerWidth < 640 ? 200 : 260 });
    const y1 = roll(1, 52), b1 = roll(2, 52), bn = b1.at(-1)[1], b4 = sum(2, 4), dt = mdK(last[0]);
    const ext = (a, f) => a.reduce((x, p) => f(p[1], x[1]) ? p : x);
    const hi = ext(y1, (p, q) => p > q), lo = ext(y1, (p, q) => p < q);
    return `<section class="mx-market ec-sec ec-kr" aria-label="일본 외국인 매매">
      <div class="mx-market-h"><h2>🇯🇵 외국인 매매</h2><span class="sub">재무성 증권매매 통계 · ${wk} 주 기준 · 매주 목요일 발표</span></div>
      <article class="card mx-card ec-mg" style="--c:${col(lv[0])}">
        <div class="mx-head"><div><div class="mx-name">외국인 일본 주식 순매수 (주간)</div><div class="mx-dir">📉 순매도가 여러 주 이어지면 주의</div></div><span class="mx-chip" style="--c:${col(lv[0])}">최근 4주 ${lv[1]}</span></div>
        <div class="mx-val"><b class="${cl(last[1])}">${last[1] > 0 ? "+" : last[1] < 0 ? "−" : ""}${amt(last[1])}</b><span class="ec-date">${wk}</span></div>
        <div class="ec-chs"><span class="ec-ch">${ch(s4, "최근 4주")}</span><span class="ec-ch">${ch(sum(1, 13), "최근 13주")}</span><span class="ec-ch">${ch(s52, "최근 1년")}</span></div>
        <p class="ec-story">${story}</p>
        <div class="mx-chart">${pick("jp_stock", true, "m24")}<div class="mx-chart-t">매주 순매수 금액 <span>빨간 막대 = 순매수, 파란 막대 = 순매도, 검은 선 = 4주 평균</span></div>${main}</div>
        <div class="mx-why"><b>지표 설명</b> 도쿄 증시는 거래대금의 절반 이상을 외국인이 차지해서, 외국인이 사고파는 방향에 따라 지수가 크게 움직입니다. 한 주만 봐서는 들쭉날쭉하니 4주 평균과 몇 주째 이어지는지를 함께 보는 편이 좋습니다. 재무성이 주요 금융회사의 보고를 모아 발표하는 금액이라 투자펀드가 들어 있고, 일본거래소가 발표하는 외국인 순매수와는 금액이 다릅니다.</div>
      </article>
      <div class="mx-grid">
        ${miniCard({ n: "외국인 일본 주식 1년 누적 순매수", dir: "📈 늘어날수록 자금 유입", lv: s52 >= 0 ? [5, "1년간 순매수"] : [3, "1년간 순매도"], v: `${s52 > 0 ? "+" : s52 < 0 ? "−" : ""}${amt(s52)}`, date: dt,
          chs: [`가장 많이 샀을 때 ${amt(hi[1])}(${ym(hi[0])})`, `${lo[1] < 0 ? "가장 많이 팔았을 때" : "가장 적게 샀을 때"} ${amt(lo[1])}(${ym(lo[0])})`],
          pick: pick("jp_stock52", true, "m0"), svg: chart(y1, { ...weekly("jp_stock52", "m0"), ref: [0], dot: "var(--price)", W: 600, name: "1년 누적" }), title: "직전 52주 순매수를 더한 금액의 흐름",
          why: "직전 52주 동안의 순매수를 모두 더한 금액입니다. 주간 숫자의 등락을 걷어 내고 외국인이 일본 주식 비중을 늘리는지 줄이는지 큰 흐름을 볼 수 있습니다." })}
        ${miniCard({ n: "일본 투자자의 해외 채권 1년 누적 순매수", dir: "📉 순매도로 돌아서면 미국 금리와 엔화에 영향", lv: bn >= 0 ? [5, "1년간 순매수"] : [3, "1년간 순매도"], v: `${bn > 0 ? "+" : bn < 0 ? "−" : ""}${amt(bn)}`, date: dt,
          chs: [ch(last[2], "최근 한 주"), ch(b4, "최근 4주")],
          pick: pick("jp_bond52", true, "m0"), svg: chart(b1, { ...weekly("jp_bond52", "m0"), ref: [0], dot: "var(--price)", W: 600, name: "1년 누적" }), title: "직전 52주 순매수를 더한 금액의 흐름",
          why: "일본의 생명보험사, 은행, 연기금 등이 해외 중장기 채권을 얼마나 사고팔았는지 보여 줍니다. 일본은 미국 국채를 가장 많이 들고 있는 나라입니다. 일본 금리가 올라 이들이 해외 채권을 팔고 자금을 일본으로 가져오면 미국 국채 금리가 오르고 엔화가 강세로 갈 수 있습니다." })}
      </div>
      <p class="foot-note">자료: 일본 재무성 ‘대외 및 대내 증권매매계약 등의 상황(주간, 지정 보고기관 기준)’을 가공했습니다. 투자펀드 분류가 바뀐 2014년부터 그렸습니다.</p>
    </section>`;
  }

  // ---------- 근원 CPI 해부 (2026-11-11 사용자: CPI가 나오면 근원 위주로 어디가 문제였고 지속될지 점검) — scripts/cpi_core.py
  function coreCard(c) {
    const o = c.official, LV = { hi: 1, mid: 3, lo: 5 }[c.level] || 0;
    const sg = (v, d = 1) => v == null ? "–" : `${v > 0 ? "+" : ""}${v.toFixed(d)}%`;
    const cl = (v) => v == null ? "" : v > 0 ? "up" : v < 0 ? "down" : "";
    const tile = (k, v, sub) => `<div class="cc-tile"><em>${k}</em><b class="${cl(v)}">${sg(v)}</b><small>${sub}</small></div>`;
    const drv = new Set(c.drivers), eas = new Set(c.easing);
    const mx = Math.max(0.5, ...c.rows.filter((r) => !r.missing && !r.volatile).flatMap((r) => r.mom.filter((v) => v != null).map(Math.abs)));   // 항공료처럼 튀는 품목은 빼고 높이를 맞춘다(넘치면 잘림)
    const bars = (r) => `<span class="cc-bars">${r.mom.map((v, k) => `<i class="${v == null ? "na" : v >= 0 ? "pos" : "neg"}" style="height:${v == null ? 2 : Math.min(24, Math.max(2, Math.abs(v) / mx * 22))}px" title="${esc(ymK(c.months[k]))} ${v == null ? "자료 없음" : sg(v, 2)}"></i>`).join("")}</span>`;
    const GN = { core: "", svc: "서비스", goods: "상품" };
    let g0 = null;
    const rows = c.rows.map((r) => {
      const head = r.group !== g0 && GN[r.group] ? `<tr class="cc-g"><td colspan="6">${GN[r.group]}</td></tr>` : "";
      g0 = r.group;
      if (r.missing) return head + `<tr><td>${esc(r.name)}</td><td colspan="5" class="muted">이번 달 자료가 없습니다</td></tr>`;
      const tag = drv.has(r.key) ? `<span class="cc-tag up">평소보다 높음</span>` : eas.has(r.key) ? `<span class="cc-tag down">평소보다 낮음</span>` : "";
      return head + `<tr class="${drv.has(r.key) ? "cc-hot" : eas.has(r.key) ? "cc-cool" : ""}${r.key === "core" ? " cc-core" : ""}">
        <td>${esc(r.name)}${r.volatile ? ' <small class="muted" title="매달 등락이 큰 품목">변동 큼</small>' : ""}${tag}</td>
        <td>${bars(r)}</td><td class="num"><b class="${cl(r.now)}">${sg(r.now, 2)}</b></td><td class="num muted">${sg(r.norm, 2)}</td>
        <td class="num">${sg(r.ann3)}</td><td class="num">${sg(r.ann6)}</td></tr>`;
    }).join("");
    const fed = (c.fed || []).filter((f) => !f.missing).map((f) => `<tr><td>${esc(f.name)}</td><td class="num">${sg(f.m1)}</td><td class="num"><b>${sg(f.m3)}</b></td><td class="num">${sg(f.yoy)}</td></tr>`).join("");
    return `<article class="card mx-card ec-card cc-card" style="--c:${col(LV)}">
      <div class="mx-head"><div><div class="mx-name">🔎 근원 CPI 자세히 보기 (${ymK(c.date)})</div><div class="mx-dir">무엇이 올랐는지, 물가 상승이 오래갈지 살펴봅니다</div></div><span class="mx-chip" style="--c:${col(LV)}">${esc(c.verdict)} ${c.score}/${c.checks.length}</span></div>
      <div class="cc-tiles">${tile("헤드라인 전월 대비", o.headline_mom, `직전 달 ${sg(o.headline_prev)} · BLS 공식`)}${tile("근원 전월 대비", o.core_mom, `직전 달 ${sg(o.core_prev)} · ${c.streak ? `${c.streak}개월 연속 0.3% 이상` : "BLS 공식"}`)}${tile("근원 3개월 연율", o.core_ann3, "최근 석 달 상승률을 1년으로 환산")}${tile("근원 6개월 연율", o.core_ann6, "최근 반년 상승률을 1년으로 환산")}</div>
      <div class="cc-say">${c.lines.map((l) => `<p>${esc(l)}</p>`).join("")}</div>
      <h4 class="cc-h">항목별 전월 대비 상승률 <span class="sub">계절조정 · 막대는 최근 6개월 · 평소는 직전 12개월의 중앙값 · 평소보다 많이 오른 항목은 빨간색으로 표시</span></h4>
      <div class="table-wrap"><table class="mem-table cc-tbl"><thead><tr><th>항목</th><th>최근 6개월</th><th class="num">이번 달</th><th class="num">평소</th><th class="num">3개월 연율</th><th class="num">6개월 연율</th></tr></thead><tbody>${rows}</tbody></table></div>
      <h4 class="cc-h">물가 상승이 오래갈까? <span class="sub">해당하는 조건에 ✔ 표시 · 5개 이상이면 지속될 위험 큼, 3~4개면 지켜봐야 함</span></h4>
      <ul class="cc-checks">${c.checks.map((k) => `<li class="${k.on ? "on" : ""}"><i>${k.on ? "✔" : "·"}</i><div><b>${esc(k.t)}</b> <span class="muted">${esc(k.v)}</span><small>${esc(k.why)}</small></div></li>`).join("")}</ul>
      ${fed ? `<h4 class="cc-h">연준이 보는 기조적 물가 <span class="sub">연율 % · 일부 품목의 급등락을 걸러 내고 물가의 큰 흐름을 보는 지표</span></h4>
      <div class="table-wrap"><table class="mem-table cc-tbl cc-fed"><thead><tr><th>지표</th><th class="num">이번 달</th><th class="num">최근 3개월 평균</th><th class="num">전년 대비</th></tr></thead><tbody>${fed}</tbody></table></div>` : ""}
      <div class="mx-why"><b>계산 방법</b> 전월 대비 상승률은 BLS 공식 발표와 같은 계절조정 기준으로 FRED 지수에서 계산했습니다(반올림 때문에 ±0.1%p 차이가 날 수 있습니다). 평소보다 많이 오른 항목은 이번 달 상승률을 지난 12개월의 보통 상승률과 비교해 골랐습니다. 물가 상승이 오래갈지는 연속 상승 여부, 상승 속도, 주거 제외 서비스, 경직성 물가, 중위 물가, 오른 항목의 비율, 변동이 큰 품목의 영향 이렇게 7가지로 판단했습니다. 경직성 물가는 애틀랜타 연준, 중위·절사평균 CPI는 클리블랜드 연준 자료입니다.</div></article>`;
  }
  function warnBox(w) {
    if (!w || !w.length) return "";
    const gap = w.filter((x) => x.kind === "gap");
    return `<div class="ec-warn ${gap.length ? "gap" : ""}"><b>${gap.length ? "⚠️ 새 발표가 반영되지 않은 지표가 있습니다" : "⏳ 자료가 늦어지는 지표가 있습니다"}</b><ul>${w.map((x) => `<li>${esc(String(x.msg).replace(/^([a-z_0-9]+): /, (m, k) => (typeof DEF !== "undefined" && DEF[k] ? DEF[k].n.split(" (")[0] : k) + ": ").replace(" — ", ". "))}</li>`).join("")}</ul></div>`;
  }

  function render(market) {
    const box = $("#mxEcon"), top = $("#mxTop");
    if (!box) return;
    if (top) top.innerHTML = "";
    if (market === "JP") {
      if (!st.jp) { loadJP(); box.innerHTML = ""; return; }
      box.innerHTML = jpFlow(st.jp);
      bindSpan(box, market);
      return;
    }
    if (market !== "US") {
      if (!st.kr) { loadKR(); box.innerHTML = ""; return; }
      box.innerHTML = krCredit(st.kr);
      bindSpan(box, market);
      return;
    }
    if (!st.data) { load(); return; }
    const d = st.data, I = Object.fromEntries(d.indicators.map((i) => [i.key, i]));
    const grp = (g) => d.indicators.filter((i) => DEF[i.key] && DEF[i.key].g === g).map(card).join("");
    // 2026-10-30 순서 정비: 경기(물가·고용·국채 금리)와 빚투를 따로 묶는다. 화면 순서는 macro.css 의 order 가 정한다
    // (고통지수 → 시장 위험도 → 경기 → 시장 지표 → 빚투). 그래프 기간 버튼은 두 묶음에 같이 둔다.
    const spanBar = (lab) => `<div class="mx-span"><span>그래프 기간</span><div class="seg small" role="group" aria-label="${lab} 그래프 기간">${SPANS.map(([n, t]) => `<button type="button" data-ecspan="${n}" aria-pressed="${st.span === n}">${t}</button>`).join("")}</div><span class="sub">모든 그래프에 한꺼번에 적용됩니다 · 하나만 바꾸려면 그래프 위 버튼을 누르면 됩니다 · 20·60·200일은 거래일 기준</span></div>`;
    box.innerHTML = `<section class="mx-market mx-us ec-sec ec-a" aria-label="미국 경기">
      <div class="mx-market-h"><h2>🇺🇸 경기 (물가·고용·금리)</h2><span class="sub">물가, 고용, 국채 금리 · 자료 FRED · 갱신 ${esc(d.updated_at)}</span></div>
      ${warnBox(d.warnings)}
      ${spanBar("경기")}
      <div class="mx-group-h"><h3>고통지수</h3><span class="sub">물가, 실업률, 기름값, 집값으로 서민 체감 경기를 확인합니다 · 매월</span></div>${hero(d.misery)}${household(d.household)}
      <div class="mx-group-h"><h3>물가 (인플레이션)</h3><span class="sub">연준 목표 2%와 비교</span></div><div class="mx-grid">${grp("물가")}</div>${d.cpi_core ? coreCard(d.cpi_core) : ""}
      <div class="mx-group-h"><h3>고용 (실업)</h3><span class="sub">고용이 둔화되고 있는지 봅니다</span></div><div class="mx-grid">${grp("고용")}</div>
      <div class="mx-group-h"><h3>금리 (미국 국채)</h3><span class="sub">매일 갱신</span></div>${treasury(d.treasury)}
      <p class="foot-note">자료: 세인트루이스 연준 FRED (DGS2·DGS10·DGS30·CPIAUCSL·CPILFESL·PCEPILFE·UNRATE·SAHMREALTIME·PAYEMS·ICSA·CCSA·JTSJOL·UNEMPLOY·GASREGW·MORTGAGE30US·CSUSHPINSA·CES0500000011). 발표 주기: CPI 매월 중순, 고용보고서(실업률·일자리) 매월 첫 금요일, PCE 매월 말, 구인 건수 매월 초, 실업수당 청구 매주 목요일, 국채 금리 매일. 대부분 한국 시간 밤 9시 반~10시 반에 나오고(구인 건수는 밤 11시~자정), 이 화면에는 밤 11시 50분과 아침 7시 20분에 반영됩니다. 새 수치가 나왔는데 반영되지 않으면 맨 위에 경고가 뜹니다. 고통지수 = CPI 전년 대비 상승률 + 실업률(같은 달). 가계 생활비 부담 지수 = 휘발유 월평균 가격과 주택 구입 부담(집값 × 30년 대출 상환 계수 ÷ 평균 주급)을 각각 2010~2025년 평균이 100이 되도록 맞춘 뒤 반반씩 평균한 지수입니다.</p>
    </section>${d.margin ? `<section class="mx-market mx-us ec-sec ec-b" aria-label="미국 빚투">
      <div class="mx-market-h"><h2>🇺🇸 빚투 (신용융자)</h2><span class="sub">빚투가 과열됐는지, 꺾이기 시작했는지 봅니다 · 매월 · 자료 FINRA 신용거래 통계</span></div>
      ${spanBar("빚투")}
      ${margin(d.margin)}${marginExtra(d.margin)}
    </section>` : ""}`;
    bindSpan(box, market);
  }

  function bindSpan(box, market) {
    $$("[data-ecs]", box).forEach((b) => b.addEventListener("click", () => {
      const v = b.dataset.v;
      st.cs[b.dataset.ecs] = /^\d+$/.test(v) ? +v : v;
      const y = scrollY; render(market); scrollTo({ top: y });
    }));
    $$("[data-ecspan]", box).forEach((b) => b.addEventListener("click", () => {
      st.span = +b.dataset.ecspan; st.cs = {};
      try { localStorage.setItem("ec-span", st.span); } catch (e) {}
      const y = scrollY; render(market); scrollTo({ top: y });
    }));
  }
  async function loadKR() {
    if (st.krLoading) return;
    st.krLoading = true;
    try { const r = await fetch("data/kr_credit.json?v=" + Date.now(), { cache: "no-store" }); if (r.ok) st.kr = await r.json(); } catch (e) {}
    st.krLoading = false;
    if (st.kr) render((window.__isMarket && window.__isMarket()) || "KR");
  }
  async function loadJP() {
    if (st.jpLoading) return;
    st.jpLoading = true;
    try { const r = await fetch("data/jp_flow.json?v=" + Date.now(), { cache: "no-store" }); if (r.ok) st.jp = await r.json(); } catch (e) {}
    st.jpLoading = false;
    if (st.jp) render((window.__isMarket && window.__isMarket()) || "KR");
  }
  async function load() {
    if (!st.loading) st.loading = fetch("data/us_econ.json?v=" + Date.now(), { cache: "no-store" }).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); });
    try { st.data = await st.loading; } catch (e) { const b = $("#mxEcon"); if (b) b.innerHTML = `<div class="mx-empty">미국 물가·고용 자료를 불러오지 못했습니다.</div>`; return; } finally { st.loading = null; }
    render((window.__isMarket && window.__isMarket()) || "KR");
  }

  window.__econ = { render, reload: () => { st.data = null; st.kr = null; st.jp = null; } };
})();
