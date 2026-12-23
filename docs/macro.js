/* 매크로 지수 탭 (2026-10-24 추가)
   데이터: 같은 dhandori.github.io 주소의 WAMO 저장소가 매일 아침 07:05 KST에 만드는 wamo_macro.json
   (비밀값 — 한국은행 ECOS·한투·텔레그램 — 이 그쪽에 있어 계산은 그쪽 자동 실행이 맡는다).
   산업 강도·52주 신고가 탭(app.js·highs.js)과 코드를 섞지 않는다. 공유하는 것은 테마 색뿐이다. */
(() => {
  const SRC = "/wamo-choochoo-dashboard/wamo_macro.json";
  // 일본(2026-11-16): 이 저장소 scripts/macro_jp.py 가 같은 계산법으로 따로 만든다(한국·미국 종합 위험도에 섞지 않으려고)
  const SRC_JP = "data/macro_JP.json";
  const isJP = () => ((window.__isMarket && window.__isMarket()) || "KR") === "JP";
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const LV = { 1: ["🔴", "위기"], 2: ["🟠", "경계"], 3: ["🟡", "주의"], 4: ["🔵", "관심"], 5: ["🟢", "정상"] };
  const col = (lv) => `var(--mx${lv || 0})`;
  const st = { data: null, loading: null };
  // 2026-10-25 쉬운 이름·설명 (WAMO 저장소 wamo_macro.py와 같은 문구 — 데이터가 옛 문구여도 화면은 이 문구로 보인다)
  const TXT = {
    kr_aa: ["우량 회사채 가산금리 (AA- − 국고채 3년)", "AA- 등급 우량 회사채 금리에서 3년 만기 국고채 금리를 뺀 값입니다. 이 차이가 벌어지면 우량 기업도 자금을 구하기 어려워집니다."],
    kr_bbb: ["비우량 회사채 가산금리 (BBB- − 국고채 3년)", "신용등급이 낮은 BBB- 회사채 금리에서 3년 만기 국고채 금리를 뺀 값입니다. 자금 시장이 얼어붙으면 가장 먼저, 가장 크게 벌어집니다."],
    kr_cpcd: ["기업 단기자금 금리차 (CP − CD 91일)", "기업이 단기 자금을 빌릴 때 발행하는 CP 금리에서 은행 CD 금리를 뺀 값이고, 둘 다 91일물입니다. 이 차이가 벌어지면 기업들의 단기 자금 사정이 나빠졌다고 봅니다."],
    kr_curve: ["한국 장단기 금리차 (국고채 10년 − 3년)", "국고채 10년물 금리에서 3년물 금리를 뺀 값입니다. 마이너스로 역전되면 경기 둔화 신호로 보고, 갑자기 크게 벌어져도 시장이 불안하다고 봅니다."],
    us_hy: ["미국 하이일드 스프레드 (저신용 회사채)", "신용등급이 낮은 미국 회사채 금리가 국채보다 얼마나 높은지 나타냅니다. 위기가 오면 다른 지표보다 먼저, 가장 가파르게 오릅니다."],
    us_ig: ["미국 투자등급 스프레드 (우량 회사채)", "미국 우량 회사채 금리가 국채보다 얼마나 높은지 나타냅니다. 하이일드 스프레드보다 느리게 움직여서, 투자등급까지 오르면 불안이 신용시장 전반으로 번졌다고 봐도 됩니다."],
    us_liq: ["미국 순유동성 (시장에 풀린 달러)", "연준이 푼 돈에서 재무부 계좌(TGA)와 역레포(RRP)에 묶인 돈을 뺀 금액입니다. 시장에 실제로 도는 돈이라, 줄어들면 주가가 오르기 어려워집니다."],
    us_curve: ["미국 장단기 금리차 (10년 − 2년)", "미국 국채 10년물 금리에서 2년물 금리를 뺀 값입니다. 마이너스로 역전되면 경기 침체가 올 수 있다는 신호로 봅니다. 과거에는 역전됐던 금리차가 빠르게 다시 벌어지고 나서 곧 침체가 온 적도 많았습니다."],
    vix: ["VIX (미국 주식 공포지수)", "미국 주식시장이 앞으로 한 달 동안 얼마나 출렁일지 옵션 투자자들이 예상한 수치입니다. 20 아래면 평온한 장이고, 30을 넘으면 공포 구간으로 봅니다."],
    vix_ratio: ["VIX ÷ VIX3M (한 달 변동성 ÷ 석 달 변동성)", "앞으로 한 달의 예상 변동성(VIX)을 석 달 예상 변동성(VIX3M)으로 나눈 값입니다. 1을 넘으면 투자자들이 먼 앞날보다 당장의 급등락을 더 걱정한다고 보는데, 주로 급락장에서 이렇게 됩니다."],
    vkospi: ["VKOSPI (한국 주식 공포지수)", "코스피200이 앞으로 한 달 동안 얼마나 출렁일지 옵션 투자자들이 예상한 수치로, 한국판 VIX입니다. 높을수록 한국 시장이 불안하다고 봅니다."],
    fng: ["CNN 공포탐욕지수", "미국 주식시장의 투자 심리를 0~100점으로 매긴 지수입니다. 25점 아래면 공포, 75점 위면 과열 구간으로 봅니다."],
    sp_dd: ["S&P500 고점 대비 낙폭 (최근 1년 최고가 기준)", "S&P500이 최근 1년 최고 종가보다 몇 % 떨어졌는지 나타냅니다. 0이면 신고가이고, 보통 10% 넘게 빠지면 조정장, 20% 넘게 빠지면 약세장이라고 부릅니다."],
    ks_dd: ["코스피 고점 대비 낙폭 (최근 1년 최고가 기준)", "코스피가 최근 1년 최고 종가보다 몇 % 떨어졌는지 나타냅니다. 0이면 신고가이고, 보통 10% 넘게 빠지면 조정장, 20% 넘게 빠지면 약세장이라고 부릅니다."],
  };
  // 고점 대비 낙폭 지표(2026-11-22): 주가를 직접 보는 지표. 0 = 신고가, 내려갈수록 위험
  const isDD = (r) => /_dd$/.test(r.key);
  const nm = (r) => (TXT[r.key] || [])[0] || r.name;
  const short = (r) => nm(r).split(" (")[0];
  // 받침에 맞춰 조사를 고른다. 숫자·영문으로 끝나는 이름(코스피200, S&P500)은 읽는 소리로 본다.
  const batchim = (s) => { const ch = String(s).replace(/[\s)\]'"’”]+$/, "").slice(-1), c = ch.charCodeAt(0); return c >= 0xac00 && c <= 0xd7a3 ? (c - 0xac00) % 28 !== 0 : /\d/.test(ch) ? "013678".includes(ch) : /[lmnr]/i.test(ch); };
  const hp = (r) => (TXT[r.key] || [])[1] || r.help;
  // 어느 쪽으로 움직이면 위험한지 — 카드 이름 옆에 꼬리표로 붙인다
  const DIR = { high: "📈 오를수록 위험", low: "📉 낮아질수록 위험", both: "↕ 지나치게 좁거나 넓으면 위험", fng: "📉 낮을수록 공포" };

  const num = (v, unit) => v == null ? "–" : unit === "x" ? v.toFixed(2)
    : Math.abs(v) >= 100 ? Math.round(v).toLocaleString() : (+v.toFixed(1)).toLocaleString();

  function ma(vals, n) {
    const out = []; let s = 0;
    vals.forEach((v, i) => { s += v; if (i >= n) s -= vals[i - n]; out.push(i >= n - 1 ? s / n : null); });
    return out;
  }

  // 선 그래프 — 기간은 위쪽 버튼(모든 그래프) 또는 그래프마다 붙은 버튼(그 그래프만)으로 고른다. 20·60·200은 거래일.
  // 이동평균(20일·60일)은 전체 자료로 계산한 뒤 자른다. (2026-10-31: 50일 → 60일, 그래프마다 따로 바꾸기)
  const SPANS = [[20, "20일"], [60, "60일"], [200, "200일"], [0, "2년"]];
  // 장기(5년·10년·전체, 매주 값): data/macro_long.json(scripts/macro_long.py, FRED·Yahoo)이 있는 미국 지표만 (2026-10-31)
  const LONG = { y5: [5, "5년"], y10: [10, "10년"], yall: [0, "전체"] };
  // 장기로 봐야 하는 지표는 처음부터 길게. 위쪽 '그래프 기간' 버튼을 누르면 모두 그 기간으로 맞춘다
  const LONG_DEF = { us_curve: "y10", us_liq: "y10", us_hy: "yall", us_ig: "yall" };
  st.cs = { ...LONG_DEF };   // 그래프마다 따로 고른 기간 (지표 key → 거래일 수, 0 = 2년, y5·y10·yall = 장기)
  st.long = null;
  const wkKey = (d) => Math.floor((Date.parse(d) / 864e5 + 3) / 7);   // 월요일 시작 주 번호
  try { const v = +localStorage.getItem("mx-span"); if (SPANS.some(([n]) => n === v)) st.span = v; } catch (e) {}
  if (st.span == null) st.span = 0;
  function chart(r) {
    const full = r.series || [];
    if (full.length < 15) return "";
    const lg = st.long && st.long[r.key];
    let sp = st.cs[r.key] ?? st.span;
    if (typeof sp === "string" && !(lg && LONG[sp])) sp = 0;
    const isLong = typeof sp === "string";
    const small = innerWidth < 640, W = small ? 360 : 600, H = small ? 190 : 200, L = small ? 42 : 48, R = 10, T = 10, B = 26;
    let s, m20, m60, N = 0;
    if (isLong) {
      // 최근 2년(wamo_macro, 매일)을 주마다 마지막 값으로 줄여 장기 자료 뒤에 잇는다
      const wk = []; let last = null;
      full.forEach((p) => { const k = wkKey(p[0]); if (k === last) wk[wk.length - 1] = p; else { wk.push(p); last = k; } });
      const comb = lg.filter((p) => p[0] < full[0][0]).concat(wk);
      const yrs = LONG[sp][0];
      let from = comb[0][0];
      if (yrs) { const e = new Date(comb.at(-1)[0] + "T00:00:00Z"); e.setUTCFullYear(e.getUTCFullYear() - yrs); from = e.toISOString().slice(0, 10); }
      const off = Math.max(0, comb.findIndex((p) => p[0] >= from));
      s = comb.slice(off);
      m20 = ma(comb.map((p) => p[1]), 52).slice(off);   // 52주 평균(약 1년)
      m60 = [];
    } else {
      N = sp && full.length > sp ? sp + 1 : full.length;   // 20일 = 20거래일 전부터 오늘까지
      const off = full.length - N;
      s = full.slice(off);
      const fv = full.map((p) => p[1]);
      m20 = ma(fv, 20).slice(off); m60 = ma(fv, 60).slice(off);
    }
    const months = (Date.parse(s[s.length - 1][0]) - Date.parse(s[0][0])) / 2.63e9;
    const ds = s.map((p) => p[0]), vs = s.map((p) => p[1]);
    const all = vs.concat(m20.filter((v) => v != null), m60.filter((v) => v != null));
    let lo = Math.min(...all), hi = Math.max(...all);
    const pad = (hi - lo) * 0.08 || Math.abs(hi) * 0.05 || 1; lo -= pad; hi += pad;
    if (r.key === "fng") { lo = Math.max(0, lo); hi = Math.min(100, hi); }   // 공포탐욕은 0~100 밖으로 나가지 않게
    const x = (i) => L + (W - L - R) * i / (s.length - 1);
    const y = (v) => T + (H - T - B) * (1 - (v - lo) / (hi - lo));
    const path = (arr) => { let d = "", pen = false; arr.forEach((v, i) => { if (v == null) { pen = false; return; } d += (pen ? "L" : "M") + x(i).toFixed(1) + "," + y(v).toFixed(1); pen = true; }); return d; };
    let g = "";
    for (let k = 0; k <= 4; k++) {
      const v = lo + (hi - lo) * k / 4, yy = y(v).toFixed(1);
      g += `<line x1="${L}" x2="${W - R}" y1="${yy}" y2="${yy}" stroke="var(--grid)"/><text x="${L - 6}" y="${+yy + 3.5}" text-anchor="end" font-size="12" fill="var(--muted)">${num(v, r.unit)}</text>`;
    }
    const tick = (i, label) => { const xx = x(i).toFixed(1), end = W - R - x(i) < 18; return `<line x1="${xx}" x2="${xx}" y1="${H - B}" y2="${H - B + 4}" stroke="var(--muted)"/><text x="${end ? W - R : xx}" y="${H - 8}" text-anchor="${end ? "end" : "middle"}" font-size="12" fill="var(--muted)">${label}</text>`; };
    let xt = "";
    if (s.length <= 80) {
      // 짧은 기간: 날짜(월/일) 눈금을 끝에서부터 고르게
      const stride = Math.max(1, Math.ceil(s.length / (small ? 4 : 7)));
      for (let i = s.length - 1; i >= 0; i -= stride) if (x(i) - L > 14) xt += tick(i, `${+ds[i].slice(5, 7)}/${+ds[i].slice(8, 10)}`);
    } else if (months > 40) {
      // 3년 넘게: 해(年) 눈금 — 길수록 띄엄띄엄
      const yrs = months / 12, every = yrs > 30 ? 10 : yrs > 14 ? (small ? 5 : 2) : yrs > 7 ? (small ? 2 : 1) : 1;
      let lastY = "";
      ds.forEach((d, i) => { const yy = d.slice(0, 4); if (yy === lastY) return; if (lastY && +yy % every === 0) xt += tick(i, yy); lastY = yy; });
    } else {
      const step = months > 15 ? (small ? 6 : 3) : months > 6 ? (small ? 3 : 2) : 1;   // 2년치는 3개월(휴대폰 6개월) 간격
      let lastM = "";
      ds.forEach((d, i) => {
        const m = d.slice(0, 7);
        if (m === lastM) return;
        if (lastM && (+d.slice(5, 7) - 1) % step === 0) xt += tick(i, window.__ct ? __ct.mlab(d) : `${d.slice(2, 4)}.${d.slice(5, 7)}`);
        lastM = m;
      });
    }
    const refs = [];
    if (r.unit === "bp") refs.push(0);
    if (r.key === "vix") refs.push(20, 30);
    if (r.key === "vix_ratio") refs.push(1);
    if (r.key === "fng") refs.push(25, 75);
    if (isDD(r)) refs.push(-10, -20);
    const rf = refs.filter((v) => v > lo && v < hi).map((v) => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="var(--mx2)" stroke-dasharray="2 3" opacity=".7"/>`).join("");
    const span = isLong ? (LONG[sp][0] ? `최근 ${LONG[sp][0]}년 흐름(주간)` : `${ds[0].slice(0, 4)}년 이후 흐름(주간)`) : sp && N === sp + 1 ? `최근 ${sp}거래일 흐름` : months >= 20 ? "최근 2년 흐름" : months >= 10 ? "최근 1년 흐름" : `최근 ${Math.max(1, Math.round(months))}개월 흐름`;
    const fmtD = (d) => d.replace(/-/g, ".");   // 범위는 연도까지(2026-12-11)
    // 기간 처음 → 지금 변화(지표 단위 그대로)
    const dv = vs[vs.length - 1] - vs[0];
    const u = r.unit === "bp" ? "bp" : r.unit === "점" ? "점" : isDD(r) ? "%p" : "";
    const dTxt = `${dv > 0 ? "+" : dv < 0 ? "−" : ""}${num(Math.abs(dv), r.unit)}${u}`;
    const opts = SPANS.concat(lg ? Object.entries(LONG).map(([k, [, t]]) => [k, t]) : []);
    const mini = `<span class="mx-mini" role="group" aria-label="이 그래프 기간">${opts.map(([n, t]) => `<button type="button" data-cspan="${n}" data-key="${esc(r.key)}" aria-pressed="${sp === n}">${t}</button>`).join("")}</span>`;
    const ut = r.unit && r.unit !== "x" ? r.unit : "", ft = (v) => v == null ? "" : num(v, r.unit) + ut;
    const tip = window.__ct ? __ct.attr({ x: s.map((_, i) => x(i)), d: ds, w: isLong ? "그 주 마지막 날 기준" : "", s: [{ n: short(r), c: "var(--price)", t: vs.map(ft) }, { n: isLong ? "52주 평균" : "20일 평균", c: "var(--ma20)", t: m20.map(ft) }].concat(isLong ? [] : [{ n: "60일 평균", c: "var(--ma50)", t: m60.map(ft) }]) }) : "";
    return `<div class="mx-chart">${mini}<div class="mx-chart-t">${span} <span>${fmtD(ds[0])} ~ ${fmtD(ds[ds.length - 1])} · 이 기간 ${num(vs[0], r.unit)} → ${num(vs[vs.length - 1], r.unit)} (${dTxt})</span></div><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(nm(r))} 최근 추이"${tip}>${g}${rf}
      <line x1="${L}" x2="${W - R}" y1="${H - B}" y2="${H - B}" stroke="var(--muted)"/><line x1="${L}" x2="${L}" y1="${T}" y2="${H - B}" stroke="var(--muted)"/>${xt}
      <path d="${path(m60)}" fill="none" stroke="var(--ma50)" stroke-width="1.6" stroke-dasharray="5 3"/>
      <path d="${path(m20)}" fill="none" stroke="var(--ma20)" stroke-width="1.6" stroke-dasharray="4 3"/>
      <path d="${path(vs)}" fill="none" stroke="var(--price)" stroke-width="1.8" stroke-linejoin="round"/>
      ${s.length <= 80 ? vs.map((v, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(v).toFixed(1)}" r="1.8" fill="var(--price)"/>`).join("") : ""}
      <circle cx="${x(s.length - 1)}" cy="${y(vs[vs.length - 1])}" r="4.5" fill="${col(r.level)}" stroke="var(--surface)" stroke-width="2"/></svg>
      <div class="chart-legend">${isLong ? `<span><i style="background:var(--price)"></i>주간 수치</span><span><i style="background:var(--ma20)"></i>52주 평균(약 1년)</span>` : `<span><i style="background:var(--price)"></i>일간 수치</span><span><i style="background:var(--ma20)"></i>20일 평균(약 1개월)</span><span><i style="background:var(--ma50)"></i>60일 평균(약 3개월)</span>`}</div></div>`;
  }
  // 장단기 금리차 한눈에 (2026-12-11 사용자 요청): 미국 10년−2년·10년−3개월, 한국 10년−3년, 일본 10년−2년을 한 그래프에 겹치고
  // 미국 경기침체(NBER) 구간을 회색으로 칠한다. 2년 이하는 매일 값, 그보다 길면 매주 값. 한국·일본은 최근 2년만 있다.
  const CV = [
    { k: "us2", t: "미국 10년−2년", c: "var(--price)" },
    { k: "us3m", t: "미국 10년−3개월", c: "var(--ma20)" },
    { k: "kr", t: "한국 10년−3년", c: "var(--ma50)" },
    { k: "jp", t: "일본 10년−2년", c: "var(--ma200)" },
  ];
  const CV_ON = { US: ["us2", "us3m"], KR: ["kr", "us2"], JP: ["jp", "us2"] };
  const CV_SPANS = [["m3", "3개월", 0.25], ["y1", "1년", 1], ["y2", "2년", 2], ["y5", "5년", 5], ["y10", "10년", 10], ["yall", "전체", 0]];
  st.cv = {};   // 나라별 { span, on: {k: true|false} }
  const ser = (d, key) => ((d && d.indicators.find((r) => r.key === key)) || {}).series || [];
  const toWeekly = (arr) => { const wk = []; let last = null; arr.forEach((p) => { const k = wkKey(p[0]); if (k === last) wk[wk.length - 1] = p; else { wk.push(p); last = k; } }); return wk; };
  function cvLines(daily) {
    const L = st.longAll || {}, ls = L.series || {}, ld = L.daily || {};
    const dd = { us2: ser(st.data, "us_curve"), us3m: ld.us_curve3m || [], kr: ser(st.data, "kr_curve"), jp: ser(st.jp, "jp_curve") };
    if (daily) { if (!dd.us3m.length && ls.us_curve3m) dd.us3m = ls.us_curve3m.slice(-110); return dd; }   // 옛 자료(매일 값 없음)면 매주 값으로
    const lw = (lg, d) => lg && lg.length ? lg.filter((p) => !d.length || p[0] < d[0][0]).concat(toWeekly(d)) : toWeekly(d);
    return { us2: lw(ls.us_curve, dd.us2), us3m: lw(ls.us_curve3m, dd.us3m), kr: toWeekly(dd.kr), jp: toWeekly(dd.jp) };
  }
  // 가장 최근 역전(13주 넘게 0 아래) 구간. 몇 주짜리 잠깐 역전은 세지 않는다: [시작, 끝 또는 null(지금도 역전)]
  function lastInv(w) {
    let run = null, best = null;
    w.forEach((p) => { if (p[1] < 0 || (run && p[1] === 0)) { if (!run) run = [p[0], p[0], 0]; run[1] = p[0]; run[2]++; } else if (run) { if (run[2] >= 13) best = [run[0], p[0]]; run = null; } });
    if (run && run[2] >= 13) best = [run[0], null];
    return best;
  }
  const ym = (d) => `${d.slice(0, 4)}년 ${+d.slice(5, 7)}월`;
  function curveCard(mk) {
    const cfg = st.cv[mk] || (st.cv[mk] = { span: mk === "US" ? "y10" : "y2", on: Object.fromEntries(CV.map((c) => [c.k, CV_ON[mk].includes(c.k)])) });
    let sp = CV_SPANS.find((x) => x[0] === cfg.span) || CV_SPANS[2];
    if (!st.longAll && !(sp[2] && sp[2] <= 2)) sp = CV_SPANS[2];   // 장기 자료가 아직(또는 못) 오면 2년으로 그린다
    const daily = sp[2] && sp[2] <= 2;
    const all = cvLines(daily), wk = cvLines(false);
    const shown = CV.filter((c) => cfg.on[c.k] && all[c.k].length >= 2);
    const ends = shown.map((c) => all[c.k].at(-1)[0]).sort();
    const btns = `<span class="mx-mini" role="group" aria-label="이 그래프 기간">${CV_SPANS.map(([k, t]) => `<button type="button" data-cvspan="${k}" data-mk="${mk}" aria-pressed="${cfg.span === k}">${t}</button>`).join("")}</span>`;
    const chips = `<div class="cv-lines" role="group" aria-label="그릴 금리차">${CV.map((c) => { const a = all[c.k], v = a.length ? a.at(-1)[1] : null; return `<button type="button" class="cv-chip" data-cvline="${c.k}" data-mk="${mk}" aria-pressed="${!!cfg.on[c.k]}" ${v == null ? "disabled" : ""} style="--c:${c.c}"><i></i>${c.t} <b>${v == null ? "–" : `${Math.round(v)}bp`}</b></button>`; }).join("")}</div>`;
    // 미국 두 금리차의 최근 역전 이야기(매주 값 기준)
    const story = ["us2", "us3m"].map((k) => {
      const w = wk[k]; if (w.length < 60) return "";
      const iv = lastInv(w), nm2 = CV.find((c) => c.k === k).t, now = Math.round(w.at(-1)[1]);
      if (!iv) return "";
      return iv[1] ? `${nm2} 금리차는 ${ym(iv[0])}에 역전됐다가 ${ym(iv[1])}에 다시 플러스로 돌아섰고, 지금은 ${now}bp입니다.` : `${nm2} 금리차는 ${ym(iv[0])}부터 지금까지 역전된 상태이고, 현재 ${now}bp입니다.`;
    }).filter(Boolean).join(" ");
    const head = `<div class="mx-head"><div><div class="mx-name">장단기 금리차 한눈에</div><div class="mx-dir">↕ 장단기 금리가 역전되거나, 역전됐다가 금리차가 빠르게 다시 벌어지면 침체 신호로 봅니다</div></div></div>`;
    const foot = `<div class="mx-why"><b>그래프 보는 법</b> 회색으로 칠한 구간이 미국 경기 침체기(NBER 기준)입니다. 과거에는 금리가 역전되고 1~2년 안에 침체가 왔는데, 막상 침체가 시작된 시점은 대개 금리차가 다시 벌어지기 시작한 뒤였습니다. 연준은 10년−3개월을, 시장 참가자들은 10년−2년을 더 많이 봅니다. 한국과 일본은 최근 2년 자료만 있어서 기간을 5년 이상으로 고르면 그래프 오른쪽 끝에만 나옵니다.</div>
      <div class="mx-foot">자료: FRED(T10Y2Y·T10Y3M·USREC), 한국은행 ECOS, 일본 재무성 · 2년 이하는 일간, 그보다 길면 주간 자료${ends.length ? ` · 최신 자료 ${ends.at(-1)}` : ""}</div>`;
    const wrap = (inner) => `<article class="card mx-card cv-card" data-cvcard="${mk}">${head}${story ? `<p class="cv-story">${story}</p>` : ""}${chips}<div class="mx-chart">${btns}${inner}</div>${foot}</article>`;
    if (!shown.length) return wrap(`<div class="mx-empty">${CV.some((c) => cfg.on[c.k]) ? "자료를 불러오는 중입니다." : "위 단추에서 보고 싶은 금리차를 하나 이상 골라 주십시오."}</div>`);
    const tEnd = Date.parse(ends.at(-1));
    let tFrom;
    if (sp[2]) { const e = new Date(tEnd); e.setUTCMonth(e.getUTCMonth() - Math.round(sp[2] * 12)); tFrom = +e; }
    else tFrom = Math.min(...shown.map((c) => Date.parse(all[c.k][0][0])));
    const lines = shown.map((c) => ({ ...c, p: all[c.k].filter((p) => Date.parse(p[0]) >= tFrom) })).filter((l) => l.p.length >= 2);
    const vals = lines.flatMap((l) => l.p.map((p) => p[1])).concat(0);
    let lo = Math.min(...vals), hi = Math.max(...vals);
    const pad = (hi - lo) * 0.08 || 10; lo -= pad; hi += pad;
    const small = innerWidth < 640, W = small ? 360 : 760, H = small ? 220 : 260, L = small ? 42 : 48, R = 10, T = 10, B = 26;
    const x = (t) => L + (W - L - R) * (t - tFrom) / Math.max(1, tEnd - tFrom);
    const y = (v) => T + (H - T - B) * (1 - (v - lo) / (hi - lo));
    let g = "";
    const stp = [10, 20, 25, 50, 100, 200, 250, 500].find((v) => (hi - lo) / v <= 6) || 1000;   // 눈금은 딱 떨어지는 bp로
    for (let v = Math.ceil(lo / stp) * stp; v <= hi; v += stp) { const yy = y(v).toFixed(1); g += `<line x1="${L}" x2="${W - R}" y1="${yy}" y2="${yy}" stroke="var(--grid)"/><text x="${L - 6}" y="${+yy + 3.5}" text-anchor="end" font-size="12" fill="var(--muted)">${v}</text>`; }
    // 침체 음영: USREC 월값이라 끝 달은 그달 말까지 칠한다
    const rec = ((st.longAll || {}).recessions || []).map(([a, b]) => { const s0 = Date.parse(a); let e0 = tEnd; if (b) { const e = new Date(b + "T00:00:00Z"); e.setUTCMonth(e.getUTCMonth() + 1); e0 = +e; } return [Math.max(s0, tFrom), Math.min(e0, tEnd)]; })
      .filter(([a, b]) => b > a).map(([a, b]) => `<rect x="${x(a).toFixed(1)}" y="${T}" width="${Math.max(1.5, x(b) - x(a)).toFixed(1)}" height="${H - T - B}" fill="var(--muted)" opacity=".16"/>`).join("");
    const months = (tEnd - tFrom) / 2.63e9;
    const tick = (t, label) => { const xx = x(t), end = W - R - xx < 18; return `<line x1="${xx.toFixed(1)}" x2="${xx.toFixed(1)}" y1="${H - B}" y2="${H - B + 4}" stroke="var(--muted)"/><text x="${end ? W - R : xx.toFixed(1)}" y="${H - 8}" text-anchor="${end ? "end" : "middle"}" font-size="12" fill="var(--muted)">${label}</text>`; };
    let xt = "";
    const d0 = new Date(tFrom);
    if (months > 40) {
      const yrs = months / 12, every = yrs > 30 ? (small ? 10 : 5) : yrs > 14 ? (small ? 5 : 2) : yrs > 7 ? (small ? 2 : 1) : 1;
      for (let yy = d0.getUTCFullYear() + 1; ; yy++) { const t = Date.UTC(yy, 0, 1); if (t > tEnd) break; if (yy % every === 0 && x(t) - L > 14) xt += tick(t, String(yy)); }
    } else {
      const step = months > 15 ? (small ? 6 : 3) : months > 6 ? (small ? 3 : 2) : 1;
      for (let m = d0.getUTCMonth() + 1, yy = d0.getUTCFullYear(); ; m++) { const t = Date.UTC(yy, m, 1); if (t > tEnd) break; const dt = new Date(t); if (dt.getUTCMonth() % step === 0 && x(t) - L > 14) xt += tick(t, window.__ct ? __ct.mlab(new Date(t).toISOString()) : `${dt.getUTCMonth() + 1}월`); }
    }
    const zero = `<line x1="${L}" x2="${W - R}" y1="${y(0).toFixed(1)}" y2="${y(0).toFixed(1)}" stroke="var(--mx1)" stroke-dasharray="4 3" stroke-width="1.2" opacity=".8"/>`;
    const paths = lines.slice().reverse().map((l) => {
      let dpath = "", prevT = null;
      const gap = daily ? 12 * 864e5 : 30 * 864e5;
      l.p.forEach(([dt, v]) => { const t = Date.parse(dt); dpath += (prevT == null || t - prevT > gap ? "M" : "L") + x(t).toFixed(1) + "," + y(v).toFixed(1); prevT = t; });
      const lp = l.p.at(-1);
      return `<path d="${dpath}" fill="none" stroke="${l.c}" stroke-width="${l.k === "us2" ? 1.9 : 1.6}" stroke-linejoin="round"/><circle cx="${x(Date.parse(lp[0])).toFixed(1)}" cy="${y(lp[1]).toFixed(1)}" r="3.5" fill="${l.c}" stroke="var(--surface)" stroke-width="1.5"/>`;
    }).join("");
    // 날짜·값 띄우기: 모든 선의 날짜를 합쳐 한 줄로, 그 날짜에 값이 없는 선은 빈칸
    const allD = [...new Set(lines.flatMap((l) => l.p.map((p) => p[0])))].sort();
    const maps = lines.map((l) => new Map(l.p.map((p) => [p[0], p[1]])));
    const cvTip = window.__ct ? __ct.attr({ x: allD.map((d) => x(Date.parse(d))), d: allD, w: daily ? "" : "그 주 마지막 날 기준", s: lines.map((l, j) => { let lv = null, ld = 0; return { n: l.t, c: l.c, t: allD.map((d) => {
      // 그날 값이 없으면(휴일·주 마지막 날 차이) 6일 안의 바로 앞 값을 쓴다
      const t = Date.parse(d); if (maps[j].has(d)) { lv = maps[j].get(d); ld = t; } else if (lv == null || t - ld > 6 * 864e5) return "";
      return `${Math.round(lv)}bp`; }) }; }) }) : "";
    const chg = lines.map((l) => { const a = l.p[0][1], b = l.p.at(-1)[1], dv = Math.round(b - a); return `${l.t} ${Math.round(a)} → ${Math.round(b)}bp(${dv > 0 ? "+" : dv < 0 ? "−" : ""}${Math.abs(dv)})`; }).join(" · ");
    const span = sp[2] ? `최근 ${sp[1]} 흐름(${daily ? "일간" : "주간"})` : `${new Date(tFrom).getUTCFullYear()}년 이후 흐름(주간)`;
    return wrap(`<div class="mx-chart-t">${span} <span>${chg}</span></div>
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="장단기 금리차 겹친 그래프"${cvTip}>${rec}${g}${zero}
      <line x1="${L}" x2="${W - R}" y1="${H - B}" y2="${H - B}" stroke="var(--muted)"/><line x1="${L}" x2="${L}" y1="${T}" y2="${H - B}" stroke="var(--muted)"/>${xt}${paths}</svg>
      <div class="chart-legend">${lines.map((l) => `<span><i style="background:${l.c}"></i>${l.t}</span>`).join("")}<span><i style="background:var(--muted);opacity:.35"></i>미국 경기 침체기</span><span><i style="background:var(--mx1)"></i>0bp(밑으로 내려가면 역전)</span></div>`);
  }
  // 국채 금리 한눈에 (2026-12-18 사용자 요청): 미국·한국·일본·중국 10년물(또는 2년물) 금리 수준을 한 그래프에 겹친다.
  // 자료는 data/yields.json(scripts/yields.py). 단추마다 지금 금리와 최근 1개월·3개월 변화(bp)를 붙인다.
  // 2년 이하는 매일 값, 그보다 길면 매주 값. 한국 10년물 2023년 이전은 OECD 월평균, 한국 2년물·중국은 2023년 말부터 있다.
  const YC = [
    { k: "us", t: "미국", c: "var(--price)" },
    { k: "kr", t: "한국", c: "var(--ma50)" },
    { k: "jp", t: "일본", c: "var(--ma200)" },
    { k: "cn", t: "중국", c: "var(--ma20)" },
  ];
  const YC_T = [["10", "10년물"], ["2", "2년물"]];
  st.yc = { tenor: "10", span: "y1", on: { us: true, kr: true, jp: true, cn: true } };
  st.yields = null;
  // 날짜 d 에서 n개월 전 가장 가까운(그 날이나 그 전) 값
  function yAgo(p, months) {
    if (!p.length) return null;
    const e = new Date(p.at(-1)[0] + "T00:00:00Z"); e.setUTCMonth(e.getUTCMonth() - months);
    const t = e.toISOString().slice(0, 10);
    for (let i = p.length - 1; i >= 0; i--) if (p[i][0] <= t) return p[i][1];
    return null;
  }
  const bpTxt = (v) => v == null ? "–" : `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(Math.round(v))}bp`;
  function yieldCard(mk) {
    const cfg = st.yc, Y = (st.yields || {}).series || {};
    let sp = CV_SPANS.find((x) => x[0] === cfg.span) || CV_SPANS[1];
    const daily = sp[2] && sp[2] <= 2;
    const get = (k, d) => ((Y[k + cfg.tenor] || {})[d ? "daily" : "weekly"]) || [];
    const tn = YC_T.find((t) => t[0] === cfg.tenor)[1];
    const info = YC.map((c) => {
      const p = get(c.k, true), now = p.length ? p.at(-1)[1] : null;
      const a1 = yAgo(p, 1), a3 = yAgo(p, 3);
      return { ...c, now, d1: now != null && a1 != null ? (now - a1) * 100 : null, d3: now != null && a3 != null ? (now - a3) * 100 : null };
    });
    const tBtns = `<span class="mx-mini yc-tenor" role="group" aria-label="만기">${YC_T.map(([k, t]) => `<button type="button" data-yctenor="${k}" aria-pressed="${cfg.tenor === k}">${t}</button>`).join("")}</span>`;
    const btns = `<span class="mx-mini" role="group" aria-label="이 그래프 기간">${CV_SPANS.map(([k, t]) => `<button type="button" data-ycspan="${k}" aria-pressed="${cfg.span === k}">${t}</button>`).join("")}</span>`;
    const chips = `<div class="cv-lines yc-lines" role="group" aria-label="그릴 나라">${info.map((c) => `<button type="button" class="cv-chip yc-chip" data-ycline="${c.k}" aria-pressed="${!!cfg.on[c.k]}" ${c.now == null ? "disabled" : ""} style="--c:${c.c}"><i></i>${c.t} <b>${c.now == null ? "–" : c.now.toFixed(2) + "%"}</b><small>1개월 ${bpTxt(c.d1)} · 3개월 ${bpTxt(c.d3)}</small></button>`).join("")}</div>`;
    // 한 달 사이 가장 많이 움직인 나라
    const mv = info.filter((c) => c.d1 != null).sort((a, b) => Math.abs(b.d1) - Math.abs(a.d1))[0];
    // 값에 따라 오를 때·내릴 때·거의 그대로일 때를 따로 쓴다(WRITING.md)
    const story = !mv ? "" : Math.abs(mv.d1) < 5 ? `최근 한 달 동안 네 나라 ${tn} 금리는 모두 5bp 안쪽에서 움직였습니다.`
      : mv.d1 > 0 ? `최근 한 달 동안 ${mv.t} ${tn} 금리가 ${Math.round(mv.d1)}bp 올라, 네 나라 가운데 상승폭이 가장 컸습니다.`
      : `최근 한 달 동안 ${mv.t} ${tn} 금리가 ${Math.abs(Math.round(mv.d1))}bp 내려, 네 나라 가운데 하락폭이 가장 컸습니다.`;
    const head = `<div class="mx-head"><div><div class="mx-name">국채 금리 한눈에</div><div class="mx-dir">📈 금리가 빠르게 오르면 투자자들이 성장주부터 파는 일이 많습니다. 그래서 금리가 몇 %인지보다 한두 달 사이 얼마나 빨리 움직였는지를 먼저 봅니다</div></div></div>`;
    const lastD = YC.map((c) => get(c.k, true)).filter((p) => p.length).map((p) => p.at(-1)[0]).sort().at(-1);
    const foot = `<div class="mx-why"><b>그래프 풀이</b> 회색 칸은 미국 경기침체 기간(NBER)입니다. 10년물 금리는 경기와 물가 전망에 따라, 2년물 금리는 앞으로 1~2년 사이 기준금리 전망에 따라 주로 움직입니다. 나라 단추에 적힌 1개월·3개월 숫자는 그동안 금리가 몇 bp 오르거나 내렸는지 보여 줍니다(1bp는 0.01%p). 한국 10년물은 2023년 이전 구간을 OECD 월평균으로 이었습니다. 한국 2년물과 중국 금리는 2023년 말부터 받을 수 있어서, 날마다 새 값을 더해 가며 기간을 늘립니다.</div>
      <div class="mx-foot">자료: FRED(DGS10·DGS2·IRLTLT01KRM156N·USREC), 일본 재무성, 네이버 증권(한국·중국 국채) · 2년 이하는 매일 값, 그보다 길면 매주 값${lastD ? ` · 마지막 자료 ${lastD}` : ""}</div>`;
    const wrap = (inner) => `<article class="card mx-card cv-card yc-card" data-yccard="${mk}">${head}${story ? `<p class="cv-story">${story}</p>` : ""}${chips}<div class="mx-chart">${tBtns}${btns}${inner}</div>${foot}</article>`;
    const shown = YC.filter((c) => cfg.on[c.k] && get(c.k, daily).length >= 2);
    if (!shown.length) return wrap(`<div class="mx-empty">${st.yields ? "고른 나라가 없습니다. 위 단추에서 하나 이상 골라 주십시오." : "자료를 불러오는 중입니다."}</div>`);
    const all = Object.fromEntries(shown.map((c) => [c.k, get(c.k, daily)]));
    const tEnd = Math.max(...shown.map((c) => Date.parse(all[c.k].at(-1)[0])));
    let tFrom;
    if (sp[2]) { const e = new Date(tEnd); e.setUTCMonth(e.getUTCMonth() - Math.round(sp[2] * 12)); tFrom = +e; }
    else tFrom = Math.min(...shown.map((c) => Date.parse(all[c.k][0][0])));
    const lines = shown.map((c) => ({ ...c, p: all[c.k].filter((p) => Date.parse(p[0]) >= tFrom) })).filter((l) => l.p.length >= 2);
    if (!lines.length) return wrap(`<div class="mx-empty">이 기간에는 자료가 없습니다.</div>`);
    const vals = lines.flatMap((l) => l.p.map((p) => p[1]));
    let lo = Math.min(...vals), hi = Math.max(...vals);
    const pad = (hi - lo) * 0.08 || 0.1; lo -= pad; hi += pad;
    if (lo < 0 && Math.min(...vals) >= 0) lo = Math.max(lo, -0.05);
    const small = innerWidth < 640, W = small ? 360 : 760, H = small ? 220 : 260, L = small ? 42 : 48, R = 10, T = 10, B = 26;
    const x = (t) => L + (W - L - R) * (t - tFrom) / Math.max(1, tEnd - tFrom);
    const y = (v) => T + (H - T - B) * (1 - (v - lo) / (hi - lo));
    let g = "";
    const stp = [0.1, 0.2, 0.25, 0.5, 1, 2, 2.5, 5].find((v) => (hi - lo) / v <= 6) || 10;   // 눈금은 딱 떨어지는 %로
    for (let v = Math.ceil(lo / stp - 1e-9) * stp; v <= hi + 1e-9; v += stp) { const yy = y(v).toFixed(1); g += `<line x1="${L}" x2="${W - R}" y1="${yy}" y2="${yy}" stroke="var(--grid)"/><text x="${L - 6}" y="${+yy + 3.5}" text-anchor="end" font-size="12" fill="var(--muted)">${+v.toFixed(2)}%</text>`; }
    const rec = ((st.longAll || {}).recessions || []).map(([a, b]) => { const s0 = Date.parse(a); let e0 = tEnd; if (b) { const e = new Date(b + "T00:00:00Z"); e.setUTCMonth(e.getUTCMonth() + 1); e0 = +e; } return [Math.max(s0, tFrom), Math.min(e0, tEnd)]; })
      .filter(([a, b]) => b > a).map(([a, b]) => `<rect x="${x(a).toFixed(1)}" y="${T}" width="${Math.max(1.5, x(b) - x(a)).toFixed(1)}" height="${H - T - B}" fill="var(--muted)" opacity=".16"/>`).join("");
    const months = (tEnd - tFrom) / 2.63e9;
    const tick = (t, label) => { const xx = x(t), end = W - R - xx < 18; return `<line x1="${xx.toFixed(1)}" x2="${xx.toFixed(1)}" y1="${H - B}" y2="${H - B + 4}" stroke="var(--muted)"/><text x="${end ? W - R : xx.toFixed(1)}" y="${H - 8}" text-anchor="${end ? "end" : "middle"}" font-size="12" fill="var(--muted)">${label}</text>`; };
    let xt = "";
    const d0 = new Date(tFrom);
    if (months > 40) {
      const yrs = months / 12, every = yrs > 30 ? (small ? 10 : 5) : yrs > 14 ? (small ? 5 : 2) : yrs > 7 ? (small ? 2 : 1) : 1;
      for (let yy = d0.getUTCFullYear() + 1; ; yy++) { const t = Date.UTC(yy, 0, 1); if (t > tEnd) break; if (yy % every === 0 && x(t) - L > 14) xt += tick(t, String(yy)); }
    } else {
      const step = months > 15 ? (small ? 6 : 3) : months > 6 ? (small ? 3 : 2) : 1;
      for (let m = d0.getUTCMonth() + 1, yy = d0.getUTCFullYear(); ; m++) { const t = Date.UTC(yy, m, 1); if (t > tEnd) break; const dt = new Date(t); if (dt.getUTCMonth() % step === 0 && x(t) - L > 14) xt += tick(t, window.__ct ? __ct.mlab(new Date(t).toISOString()) : `${dt.getUTCMonth() + 1}월`); }
    }
    const zero = lo < 0 ? `<line x1="${L}" x2="${W - R}" y1="${y(0).toFixed(1)}" y2="${y(0).toFixed(1)}" stroke="var(--muted)" stroke-dasharray="4 3" opacity=".7"/>` : "";
    const paths = lines.slice().reverse().map((l) => {
      let dpath = "", prevT = null;
      const gap = daily ? 12 * 864e5 : 40 * 864e5;
      l.p.forEach(([dt, v]) => { const t = Date.parse(dt); dpath += (prevT == null || t - prevT > gap ? "M" : "L") + x(t).toFixed(1) + "," + y(v).toFixed(1); prevT = t; });
      const lp = l.p.at(-1);
      return `<path d="${dpath}" fill="none" stroke="${l.c}" stroke-width="${l.k === "us" ? 1.9 : 1.6}" stroke-linejoin="round"/><circle cx="${x(Date.parse(lp[0])).toFixed(1)}" cy="${y(lp[1]).toFixed(1)}" r="3.5" fill="${l.c}" stroke="var(--surface)" stroke-width="1.5"/>`;
    }).join("");
    const allD = [...new Set(lines.flatMap((l) => l.p.map((p) => p[0])))].sort();
    const maps = lines.map((l) => new Map(l.p.map((p) => [p[0], p[1]])));
    const tip = window.__ct ? __ct.attr({ x: allD.map((d) => x(Date.parse(d))), d: allD, w: daily ? "" : "그 주 마지막 값", s: lines.map((l, j) => { let lv = null, ld = 0; return { n: `${l.t} ${tn}`, c: l.c, t: allD.map((d) => {
      const t = Date.parse(d); if (maps[j].has(d)) { lv = maps[j].get(d); ld = t; } else if (lv == null || t - ld > (daily ? 6 : 35) * 864e5) return "";
      return `${lv.toFixed(2)}%`; }) }; }) }) : "";
    const chg = lines.map((l) => { const a = l.p[0][1], b = l.p.at(-1)[1]; return `${l.t} ${a.toFixed(2)} → ${b.toFixed(2)}%(${bpTxt((b - a) * 100)})`; }).join(" · ");
    const span = sp[2] ? `${tn} 최근 ${sp[1]} 흐름(${daily ? "매일" : "매주"})` : `${tn} ${new Date(tFrom).getUTCFullYear()}년부터 흐름(매주)`;
    return wrap(`<div class="mx-chart-t">${span} <span>${chg}</span></div>
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="나라별 국채 ${tn} 금리 겹친 그래프"${tip}>${rec}${g}${zero}
      <line x1="${L}" x2="${W - R}" y1="${H - B}" y2="${H - B}" stroke="var(--muted)"/><line x1="${L}" x2="${L}" y1="${T}" y2="${H - B}" stroke="var(--muted)"/>${xt}${paths}</svg>
      <div class="chart-legend">${lines.map((l) => `<span><i style="background:${l.c}"></i>${l.t} ${tn}</span>`).join("")}<span><i style="background:var(--muted);opacity:.35"></i>미국 경기침체</span></div>`);
  }
  function ycEnsure() {
    if (st.yields || st.ycLoading) return;
    st.ycLoading = fetch("data/yields.json?v=" + Date.now(), { cache: "no-store" }).then((r) => r.ok ? r.json() : null)
      .then((j) => { if (j && j.series) { st.yields = j; if (!$("#viewMacro").hidden) document.querySelectorAll("[data-yccard]").forEach((b) => { b.outerHTML = yieldCard(b.dataset.yccard); }); } else st.ycLoading = null; })
      .catch(() => { st.ycLoading = null; });
  }
  // 겹친 그래프는 미국·한국 자료(wamo_macro)와 일본 자료(macro_JP)를 같이 쓴다. 지금 화면에 없는 쪽을 조용히 받아 다시 그린다
  function cvEnsure() {
    const redraw = () => { if (!$("#viewMacro").hidden) document.querySelectorAll("[data-cvcard]").forEach((b) => { b.outerHTML = curveCard(b.dataset.cvcard); }); };
    // 실패하면 표시를 지워 다음 그리기 때 다시 받는다(자동 새로고침 reload 도 표시를 지운다)
    if (!st.data && !st.cvA) st.cvA = fetch(SRC + "?v=" + Date.now(), { cache: "no-store" }).then((r) => r.ok ? r.json() : null).then((j) => { if (j && !st.data) { st.data = j; redraw(); } else if (!j) st.cvA = null; }).catch(() => { st.cvA = null; });
    if (!st.jp && !st.cvB) st.cvB = fetch(SRC_JP + "?v=" + Date.now(), { cache: "no-store" }).then((r) => r.ok ? r.json() : null).then((j) => { if (j && !st.jp) { st.jp = j; redraw(); } else if (!j) st.cvB = null; }).catch(() => { st.cvB = null; });
  }

  // 그래프 기간 버튼(모든 지표 그래프에 함께 적용)
  function spanBar() {
    return `<div class="mx-span"><span>그래프 기간</span><div class="seg small" role="group" aria-label="그래프 기간">${SPANS.map(([n, t]) => `<button type="button" data-span="${n}" aria-pressed="${st.span === n}">${t}</button>`).join("")}</div><span class="sub">모든 그래프에 한꺼번에 적용됩니다 · 하나만 바꾸려면 그래프 위 버튼을 누르면 됩니다 · 20·60·200일은 거래일 기준</span></div>`;
  }

  function chg(r) {
    if (r.change1m == null) return "";
    const worse = r.risk === "high" ? r.change1m > 0 : r.risk === "low" || r.risk === "fng" ? r.change1m < 0 : (r.speedZ ?? 0) > 0;
    const c = Math.abs(r.change1m) < 1e-9 ? "flat" : worse ? "worse" : "better";
    const word = c === "flat" ? "변화 없음" : worse ? "▲ 악화" : "▼ 개선";
    return `<span class="mx-chg ${c}"><small>한 달 전 대비</small> ${esc(r.changeText)} <em>${word}</em></span>`;
  }

  // 2026-10-25: 초록→빨강 그라데이션 대신 칸 5개(왼쪽 안전 → 오른쪽 위험). 지금 칸만 진하게, 나머지는 흐리게, 위에 '지금' 핀.
  function zoneBar(zones, idx, frac, endL, endR, pinText) {
    const n = zones.length, left = (idx + Math.max(0.06, Math.min(0.94, frac))) / n * 100;
    const boxes = zones.map((z, i) => `<div class="mx-zb-box${i === idx ? " on" : ""}" style="--c:${z.c}"><b>${z.e} ${z.t}</b><small>${z.r}</small></div>`).join("");
    return `<div class="mx-zb"><div class="mx-zb-ends"><span class="good">✅ ${endL}</span><span class="bad">${endR} ⛔</span></div>
      <div class="mx-zb-pinrow"><div class="mx-zb-pin${left > 88 ? " end" : left < 12 ? " start" : ""}" style="left:${left}%;--c:${zones[idx].c}"><span>${pinText}</span></div></div>
      <div class="mx-zb-row" style="grid-template-columns:repeat(${n},minmax(0,1fr))">${boxes}</div></div>`;
  }
  const RISK_ZONES = [[0, 50, 5], [50, 75, 4], [75, 90, 3], [90, 97, 2], [97, 100.0001, 1]];
  function pos(r) {
    if (r.riskPct == null) return "";
    const p = Math.max(0, Math.min(100, r.riskPct));
    const idx = RISK_ZONES.findIndex(([a, b]) => p >= a && p < b), [a, b] = RISK_ZONES[idx];
    const zones = RISK_ZONES.map(([lo, hi, lv]) => ({ c: col(lv), e: LV[lv][0], t: LV[lv][1], r: `${lo}~${Math.min(100, Math.round(hi))}%` }));
    const what = r.risk === "both"
      ? (p >= 99.5 ? `최근 5년 동안 금리차가 지금만큼 <b>평소 수준에서 벗어난 날이 거의 없었습니다</b>` : `최근 5년 가운데 금리차가 지금보다 평소 수준에 가까웠던 날이 <b>${p.toFixed(0)}%</b>입니다`)
      : p >= 99.5 ? `최근 5년 동안 <b>지금보다 위험했던 날이 거의 없었습니다</b>` : `최근 5년 가운데 지금보다 위험도가 낮았던 날이 <b>${p.toFixed(0)}%</b>입니다`;
    const base = LV[RISK_ZONES[idx][2]];
    const floor = r.floor ? `<div class="mx-zb-note">📌 최근 5년과 비교하면 ${base[0]} ${base[1]} 단계지만, 지수가 ${r.floor} 이상이면 무조건 ${r.emoji} ${esc(r.label)} 단계 이상으로 매깁니다. 공포지수가 오랫동안 높으면 웬만큼 높은 수치도 5년 안에서는 흔해져서 실제보다 덜 위험하게 나오기 때문입니다.</div>` : "";
    const note = floor || !r.speedBump || base[1] === r.label ? floor : `<div class="mx-zb-note">⚡ 최근 5년과 비교하면 ${LV[RISK_ZONES[idx][2]][0]} ${LV[RISK_ZONES[idx][2]][1]} 단계지만, 최근 한 달 동안 평소보다 빠르게 나빠져서 ${r.speedBump}단계 높은 ${r.emoji} ${esc(r.label)} 단계로 매겼습니다.</div>`;
    return `<div class="mx-pos"><div class="mx-pos-l"><span>${what}</span></div>${zoneBar(zones, idx, (p - a) / (Math.min(100, b) - a), "안전", "위험", `지금 ${p.toFixed(0)}%`)}${note}</div>`;
  }

  function fng(r) {
    const c = r.compare || {}, p = Math.max(0, Math.min(100, r.value));
    const cell = (k, t) => `<div><b>${c[k] ?? "–"}</b><span>${t}</span></div>`;
    // 왼쪽 안전 → 오른쪽 위험으로 맞추려고 점수는 높은 쪽(탐욕)을 왼쪽에 둔다. 75 이상 과열은 따로 보라색.
    const FZ = [[75, 100.0001, 0, "⚠️", "과열", "var(--mxfg)"], [55, 75, 5], [40, 55, 4], [25, 40, 3], [10, 25, 2], [0, 10, 1]];
    const zones = FZ.map(([lo, hi, lv, e, t, cc]) => ({ c: cc || col(lv), e: e || LV[lv][0], t: t || LV[lv][1], r: `${Math.min(100, Math.round(hi))}~${lo}` }));
    const idx = FZ.findIndex(([a, b]) => p >= a && p < b);
    const lo = FZ[idx][0], hi = Math.min(100, FZ[idx][1]);
    return `<div class="mx-pos"><div class="mx-pos-l"><span>점수가 높을수록 탐욕(과열), 낮을수록 공포입니다</span></div>${zoneBar(zones, idx, (hi - p) / (hi - lo), "탐욕(안심)", "공포(위험)", `지금 ${r.value}점`)}</div>
      <div class="mx-cmp"><div><b>${r.value}</b><span>오늘</span></div>${cell("prev", "어제")}${cell("week_ago", "1주 전")}${cell("month_ago", "한 달 전")}${cell("year_ago", "1년 전")}</div>
      ${r.crossCheck != null ? `<div class="mx-foot">다른 사이트(finhacker.cz)${r.crossCheck === r.value ? `에서도 똑같이 ${r.crossCheck}점으로 나옵니다` : `에서는 ${r.crossCheck}점인데, 갱신 시각이 달라 조금 차이가 납니다`}.</div>` : ""}
      ${(r.series || []).length >= 15 ? chart(r) : `<div class="mx-foot">출처에서 과거 점수를 제공하지 않아 매일 직접 기록하고 있습니다. 3주 치쯤 모이면 그래프가 나옵니다.</div>`}`;
  }

  function card(r) {
    const c = col(r.level);
    const dir = isDD(r) ? "📉 더 내려갈수록 위험" : DIR[r.risk];
    const head = `<div class="mx-head"><div><div class="mx-name">${esc(nm(r))}</div>${dir ? `<div class="mx-dir">${dir}</div>` : ""}</div><span class="mx-chip" style="--c:${c}">${r.emoji} ${esc(r.label)}${r.overheat ? " · ⚠️과열" : ""}</span></div>`;
    if (!r.level) return `<article class="card mx-card" style="--c:${c}">${head}<div class="mx-empty">오늘은 자료를 받지 못했습니다.</div><div class="mx-why">${esc(hp(r))}</div></article>`;
    const unit = r.unit && !["bp", "x", "점"].includes(r.unit) ? `<span class="u">${esc(r.unit === "십억$" ? "십억 달러" : r.unit)}</span>` : "";
    const zone = r.zone ? `<span class="mx-chip" style="--c:${c}">${esc(r.zone)}</span>` : "";
    return `<article class="card mx-card" style="--c:${c}">${head}
      <div class="mx-val"><b>${esc(r.valueText)}</b>${unit}${zone}${chg(r)}</div>
      ${r.key === "fng" ? fng(r) : pos(r) + chart(r)}
      <div class="mx-why"><b>지표 설명</b> ${esc(hp(r))}</div>
      <div class="mx-foot">자료 날짜 ${esc(r.date || "–")}${r.stale ? " · <b>오늘 새 자료를 받지 못해 마지막으로 받은 수치를 표시했습니다</b>" : ""}</div></article>`;
  }

  // 2026-10-25 추가: VIX와 공포탐욕지수를 같은 '겁먹은 정도' 5칸에 나란히 놓고, 어긋나면 이유와 확인할 곳을 알려 준다.
  const TEMP = [["😌", "안심"], ["🙂", "평온"], ["😐", "조금 불안"], ["😟", "불안"], ["😱", "공포"]];
  const TCOL = [5, 4, 3, 2, 1];
  const vixTemp = (v) => v < 15 ? 0 : v < 20 ? 1 : v < 25 ? 2 : v < 30 ? 3 : 4;
  const fngTemp = (v) => v >= 55 ? 0 : v >= 45 ? 1 : v >= 35 ? 2 : v >= 25 ? 3 : 4;
  const VIX_R = ["15 미만", "15~20", "20~25", "25~30", "30 이상"], FNG_R = ["55점 이상", "45~54", "35~44", "25~34", "25점 미만"];

  function duoInfo(d) {
    const vx = d.indicators.find((r) => r.key === "vix" && r.level), fg = d.indicators.find((r) => r.key === "fng" && r.level);
    if (!vx || !fg) return null;
    const a = vixTemp(vx.value), b = fngTemp(fg.value), gap = b - a;
    const kind = Math.abs(gap) <= 1 ? "same" : gap > 0 ? "fngMore" : "vixMore";
    // 공포탐욕지수 안의 VIX 항목은 VIX를 50일 평균과 비교한다 → 같은 계산을 여기서 해 보여 준다
    const s = (vx.series || []).map((p) => p[1]);
    const avg50 = s.length >= 50 ? s.slice(-50).reduce((x, y) => x + y, 0) / 50 : null;
    return { vx, fg, a, b, kind, avg50, ratio: d.indicators.find((r) => r.key === "vix_ratio" && r.level) };
  }

  function duo(d) {
    const o = duoInfo(d);
    if (!o) return "";
    const { vx, fg, a, b, kind, avg50, ratio } = o;
    const row = (title, val, t, ranges) => `<div class="mx-duo-row"><div class="mx-duo-l"><b>${title}</b><span>${val}</span></div>
      <div class="mx-duo-cells">${TEMP.map(([e, w], i) => `<div class="mx-duo-cell${i === t ? " on" : ""}" style="--c:${col(TCOL[i])}"><b>${e} ${w}</b><small>${ranges[i]}</small></div>`).join("")}</div></div>`;
    const head = { same: ["✅ 두 지표가 같은 방향입니다", "var(--mx5)"], fngMore: ["⚠️ 두 지표가 엇갈립니다: 공포탐욕지수의 공포가 훨씬 큽니다", "var(--mx2)"], vixMore: ["⚠️ 두 지표가 엇갈립니다: VIX의 공포가 훨씬 큽니다", "var(--mx2)"] }[kind];
    let body = "";
    if (kind === "same") {
      body = a >= 3 ? "두 지표 모두 투자자들이 크게 불안해하는 수준입니다. 이렇게 두 지표가 일치할 때 신호가 가장 믿을 만합니다."
        : a <= 1 ? "두 지표 모두 평온한 수준이라 시장이 안정돼 있다고 봅니다."
        : "두 지표 모두 중간 수준이라 뚜렷한 신호는 없습니다.";
    } else if (kind === "fngMore") {
      body = `VIX(${vx.valueText})만 보면 크게 불안한 장이 아닌데, 공포탐욕지수(${fg.value}점)는 공포에 가깝습니다. 대개 <b>지수는 버티는데 종목 대부분이 약할 때</b> 이렇게 엇갈립니다. 125일 평균처럼 <b>느리게 움직이는 항목에 지난 하락이 아직 반영돼 있을 때</b>도 그렇습니다.`;
    } else {
      body = `공포탐욕지수(${fg.value}점)는 공포 구간이 아닌데 VIX(${vx.valueText})는 높습니다. 대개 실적 발표, 연준 회의, 선거 같은 <b>큰 일정을 앞두고 투자자들이 헤지용 옵션을 미리 사 둘 때</b> 이렇게 엇갈립니다. <b>급락이 막 시작돼서</b> 느리게 움직이는 항목에는 아직 반영되지 않았을 때도 그렇습니다.`;
      if (ratio) body += ratio.value >= 1
        ? ` 지금 VIX÷VIX3M(${ratio.valueText})이 1을 넘었습니다. 투자자들이 먼 앞날보다 당장의 급등락을 더 걱정하고 있어서 급락 초기일 가능성이 큽니다.`
        : ` 지금 VIX÷VIX3M(${ratio.valueText})은 1 아래라서, 투자자들이 당장의 충격보다 앞으로 있을 일정에 대비하고 있을 가능성이 큽니다.`;
    }
    const inside = avg50 == null ? "" : (() => {
      const pct = (vx.value / avg50 - 1) * 100, up = pct >= 0;
      return `<li>공포탐욕지수는 VIX 수치를 그대로 쓰지 않고 <b>최근 50일 평균과 비교</b>합니다. 지금 VIX(${vx.valueText})는 50일 평균 ${avg50.toFixed(1)}보다 <b>${Math.abs(pct).toFixed(0)}% ${up ? "높아서" : "낮아서"}</b>, 공포탐욕지수의 변동성 점수가 ${Math.abs(pct) < 5 ? "중립에 가깝게" : up ? "‘공포’로" : "‘안심’으로"} 나옵니다.${up && a <= 1 ? " VIX 수치 자체는 낮아도 평소보다는 높은 상태입니다." : ""}</li>`;
    })();
    const check = kind === "fngMore"
      ? `<li><button class="mx-link" data-goview="highs">52주 신고가 탭</button>에서 미국 신고가 종목 수가 줄었는지, 일부 대형주만 버티고 있는지 확인합니다. 신고가 종목은 적은데 지수만 높다면 종목 대부분이 약하다고 보면 됩니다.</li>`
      : kind === "vixMore" ? `<li>이번 달에 실적 발표나 연준 회의, 선거 같은 큰 일정이 있는지, 위 카드의 VIX÷VIX3M이 1을 넘었는지 함께 확인합니다.</li>` : "";
    return `<article class="card mx-duo" style="--c:${head[1]}">
      <div class="mx-head"><div><div class="mx-name">VIX와 공포탐욕지수 함께 보기</div><div class="mx-dir">두 지표를 똑같이 5단계로 나눠 나란히 놓았습니다. 오른쪽으로 갈수록 공포가 큽니다</div></div></div>
      <div class="mx-duo-v" style="color:${head[1]}">${head[0]}</div>
      ${row("VIX", vx.valueText, a, VIX_R)}${row("공포탐욕지수", `${fg.value}점`, b, FNG_R)}
      <p class="mx-duo-p">${body}</p>
      <ul class="mx-duo-ul">${inside}${check}</ul>
      <details class="mx-duo-more"><summary>두 지표가 자주 엇갈리는 이유 5가지</summary>
        <ol>
          <li><b>VIX는 공포탐욕지수를 구성하는 7개 항목 중 하나일 뿐입니다.</b> 비중이 약 14%라서, VIX가 크게 움직여도 나머지 6개가 잠잠하면 공포탐욕지수는 별로 움직이지 않습니다.</li>
          <li><b>비교 기준이 다릅니다.</b> VIX는 수치 자체가 높은지 낮은지를 보지만, 공포탐욕지수는 VIX를 최근 50일 평균과 비교해 점수를 매깁니다. 그래서 VIX가 똑같이 20이어도 14에서 올라왔으면 ‘공포’로, 30에서 내려왔으면 ‘안심’으로 계산됩니다.</li>
          <li><b>반응 속도도 다릅니다.</b> VIX는 옵션 가격으로 바로 계산해서 분 단위로 움직입니다. 공포탐욕지수에는 125일 평균, 52주 신고가처럼 느린 항목이 섞여 있어서, 급락 뒤 반등할 때 VIX가 먼저 내려오고 공포탐욕지수는 한동안 ‘공포’에 머뭅니다. 급락 초기에도 VIX가 먼저 튑니다.</li>
          <li><b>지수만 오르고 종목 대부분이 약한 장에서는 두 지표가 크게 벌어집니다.</b> 일부 대형주가 S&amp;P500을 끌어올리는 동안에는 투자자들이 지수 하락을 별로 걱정하지 않아 VIX가 내려갑니다. 하지만 나머지 종목이 약해서 신고가 종목이 줄고 하락 종목 거래량이 늘면 공포탐욕지수는 떨어집니다.</li>
          <li><b>VIX는 큰 일정을 앞두고 오르기도 합니다.</b> 앞으로 30일의 예상 변동성이라서, 분위기가 좋아도 실적 시즌이나 선거, 연준 회의를 앞두면 오를 수 있습니다. 공포탐욕지수에는 이런 일정이 거의 반영되지 않습니다.</li>
        </ol>
        <div class="mx-duo-t"><b>공포탐욕지수를 구성하는 7개 항목</b> (각각 0~100점으로 매긴 뒤 같은 비중으로 평균)
          <table><tbody>
            <tr><td>주가 모멘텀</td><td>S&amp;P500이 125일 평균보다 얼마나 높은지</td></tr>
            <tr><td>신고가 강도</td><td>52주 신고가 종목 수와 신저가 종목 수 비교</td></tr>
            <tr><td>상승·하락 거래량</td><td>오른 종목 거래량과 내린 종목 거래량 비교</td></tr>
            <tr><td>풋콜레이시오</td><td>풋옵션(하락 베팅)과 콜옵션(상승 베팅)의 거래 비율</td></tr>
            <tr><td>정크본드 수요</td><td>신용등급이 낮은 회사채와 우량 회사채의 금리 차이</td></tr>
            <tr><td>안전자산 수요</td><td>최근 20일 주식 수익률과 채권 수익률 비교</td></tr>
            <tr><td>변동성</td><td>VIX를 50일 평균과 비교</td></tr>
          </tbody></table></div>
        <p class="mx-foot">두 지표가 같은 방향을 가리키면 그 신호는 더 믿을 만합니다. 엇갈릴 때는 둘 중 무엇이 더 나쁜지를 보면 지금 어떤 장인지 짐작할 수 있습니다. VIX만 높으면 투자자들이 큰 일정을 앞두고 헤지를 늘렸을 수 있고, 공포탐욕지수만 낮으면 지수는 멀쩡해 보여도 종목 대부분이 빠지고 있을 가능성이 큽니다.</p>
      </details></article>`;
  }

  // 2026-11-22: 종합을 한데 평균하지 않고 나라별 두 줄(주식시장 충격 / 신용·자금 스트레스)로 낸다.
  // 11/20 급락 때 채권 지표가 조용하다는 이유로 종합이 '경계'에 머문 것을 고쳤다. 옛 자료(markets 없음)는 예전 한 줄 그대로 그린다.
  const market = (r) => /^(jp_|usjp_|usdjpy)/.test(r.key) ? "JP" : r.key === "vkospi" || r.key === "ks_dd" || /^kr_/.test(r.key) || /^한국/.test(r.group) ? "KR" : "US";
  const axisName = (ax, mk) => ax === "stock" ? "주식시장" : mk === "JP" ? "금리·환율" : "신용·자금 시장";
  function axisSentence(m, mk) {
    const s = m.stock && m.stock.level, c = m.credit && m.credit.level;
    if (!s || !c) return "";
    const other = mk === "JP" ? "금리·환율" : "신용·자금 시장", spread = mk === "JP" ? "금리나 환율로는" : "회사채와 자금 시장으로는";
    if (s <= 2 && c <= 2) return `주식시장과 ${other}이 함께 나빠졌습니다. 이렇게 한꺼번에 나빠질 때가 가장 위험합니다.`;
    if (s <= 2) return `주식시장은 ${LV[s][0]}${LV[s][1]} 단계인데 ${other}은 ${LV[c][0]}${LV[c][1]} 단계입니다. 주가가 먼저 크게 흔들렸고, ${spread} 아직 불안이 번지지 않았습니다.`;
    if (c <= 2) return `주식시장은 아직 ${LV[s][0]}${LV[s][1]} 단계인데 ${other}이 먼저 ${LV[c][0]}${LV[c][1]} 단계까지 나빠졌습니다. 이 지표들은 주가보다 먼저 움직일 때가 많아서 주의 깊게 봐야 합니다.`;
    return `주식시장과 ${other} 모두 🟠경계보다 낮은 단계입니다.`;
  }

  function sentence(d, mk) {
    const m = d.markets && d.markets[mk];
    const rows = d.indicators.filter((r) => r.level && (!m || market(r) === mk));
    const bad = rows.filter((r) => r.level <= 2), fast = rows.filter((r) => r.speedBump > 0);
    const out = [bad.length ? `지표 ${rows.length}개 가운데 ${bad.length}개가 🟠경계 이상으로 올라왔습니다.` : `지표 ${rows.length}개 가운데 🟠경계 이상으로 올라온 지표는 없습니다.`];
    if (m) { const a = axisSentence(m, mk); if (a) out.unshift(a); }
    if (fast.length) out.push(`특히 ${fast.map(short).join(", ")}${batchim(short(fast.at(-1))) ? "이" : "가"} 최근 한 달 사이 빠르게 나빠졌습니다.`);
    const f = rows.find((r) => r.key === "fng");
    if (f) out.push(`공포탐욕지수는 ${f.value}점으로 '${f.zone}' 구간입니다.`);
    const o = !m || mk === "US" ? duoInfo(d) : null;
    if (o && o.kind !== "same") out.push(o.kind === "fngMore" ? "VIX는 비교적 낮은데 공포탐욕지수는 공포에 가까워서 두 지표가 엇갈립니다(아래 ‘함께 보기’ 카드 참고)." : "공포탐욕지수는 공포 구간이 아닌데 VIX가 높아서 두 지표가 엇갈립니다(아래 ‘함께 보기’ 카드 참고).");
    return out.join(" ");
  }

  function render() {
    const JP = isJP();
    if (JP && !st.jp) { load(false); return; }
    const d = JP ? st.jp : st.data, c = d.composite, t = new Date(d.asOf);
    $("#mxMeta").textContent = `마지막 갱신 ${t.getMonth() + 1}월 ${t.getDate()}일 ${String(t.getHours()).padStart(2, "0")}:${String(t.getMinutes()).padStart(2, "0")} · 지표 ${c.total}개 중 ${c.available}개 받음 · ${JP ? "평일 일본장 마감 뒤(한국 시간 15:52)와 미국장 마감 뒤에 갱신됩니다 · 자료: 일본 재무성, 야후, FRED" : "매일 아침 7시쯤 자동으로 갱신됩니다"}`;
    // 왼쪽 안전 → 오른쪽 위험 (지표 카드의 칸 막대와 같은 방향)
    const cur = (window.__isMarket && window.__isMarket()) || "KR";
    const mv = d.markets && d.markets[cur];   // 고른 나라의 두 줄 판정(없으면 예전 한 줄)
    const mine = d.indicators.filter((r) => r.level && (!mv || market(r) === cur));
    const cnt = (lv) => mv ? mine.filter((r) => r.level === lv).length : (c.counts[lv] ?? 0);
    const top = mv ? mv.level : c.level;
    const steps = [5, 4, 3, 2, 1].map((lv) => `<div class="mx-step ${lv === top ? "on" : ""}" style="--c:${col(lv)}"><div class="n">${cnt(lv)}</div><div class="t">${LV[lv][0]} ${LV[lv][1]}</div><div class="mx-bar" style="opacity:${cnt(lv) ? .9 : .15}"></div></div>`).join("");
    const alarms = mine.filter((r) => r.level <= 2).map((r) => `<span class="mx-chip" style="--c:${col(r.level)}">${r.emoji} ${esc(short(r))}</span>`).join("");
    const MK = { US: "미국", KR: "한국", JP: "일본" };
    const axRow = (ax) => { const v = mv[ax]; return v && v.level ? `<div class="mx-ax" style="--c:${col(v.level)}"><span>${axisName(ax, cur)} <small>지표 ${v.available}개</small></span><b>${v.emoji} ${esc(v.label)}</b></div>` : ""; };
    const verdict = mv
      ? `<div class="card mx-verdict" style="--c:${col(top)}"><div class="k">오늘 ${MK[cur]} 시장 위험도 (지표 ${mine.length}개를 두 묶음으로 나눠 판정합니다)</div>
        <div class="mx-axes">${axRow("stock")}${axRow("credit")}</div><p>${esc(sentence(d, cur))}</p></div>`
      : `<div class="card mx-verdict" style="--c:${col(c.level)}"><div class="k">오늘 시장 위험도 (${JP ? "일본" : "한국·미국"} 지표 ${c.available}개 종합)</div>
        <div class="big"><b>${c.emoji} ${esc(c.label)}</b><span>5단계 중 ${c.level ?? "–"}단계 · 1단계가 가장 위험</span></div><p>${esc(sentence(d, cur))}</p></div>`;
    let h = `<section class="mx-hero">
      ${verdict}
      <div class="card"><div class="mx-ladder">${steps}</div>${alarms ? `<div class="mx-alarms">${alarms}</div>` : ""}
        <p class="foot-note">칸 안의 숫자는 단계별 지표 개수이고, <b>오른쪽(🔴 위기)으로 갈수록 위험</b>합니다. 🟠경계 이상인 지표가 있으면 칸 바로 밑에 따로 표시합니다. 각 지표의 단계는 최근 5년과 비교해 얼마나 높은지, 최근 한 달 동안 얼마나 빨리 변했는지를 함께 보고 정합니다.</p></div></section>`;
    // 2026-10-25 재배치: 미국 지표를 먼저, 굵은 구분선 뒤에 한국 지표.
    // VKOSPI는 한국 변동성, CNN 공포탐욕지수는 미국 투자 심리로 각 나라 안에 넣는다(원본 group 값은 '변동성'·'심리'라 key로 나눈다).
    const sub = (r) => r.group === "변동성" ? "변동성" : r.group === "심리" ? "투자 심리" : r.group === "주가" ? "주가" : "신용·금리·유동성";
    const SUBS = ["신용·금리·유동성", "주가", "변동성", "투자 심리"];
    const worstOf = (rows) => Math.min(6, ...rows.filter((r) => r.level).map((r) => r.level));
    // 2026-10-25: 위쪽 한국/미국 버튼(52주 신고가 탭과 같은 버튼)에 맞춰 고른 나라 지표만 보여 준다.
    h += spanBar();
    [["US", "🇺🇸", "미국"], ["KR", "🇰🇷", "한국"], ["JP", "🇯🇵", "일본"]].filter(([mk]) => mk === cur).forEach(([mk, flag, title], i) => {
      const rows = d.indicators.filter((r) => market(r) === mk);
      if (!rows.length) return;
      const w = worstOf(rows);
      h += `<section class="mx-market mx-${mk.toLowerCase()}${i ? " mx-after" : ""}" aria-label="${title} 시장 지표">
        <div class="mx-market-h"><h2>${flag} ${title} 시장 지표</h2><span class="sub">지표 ${rows.length}개${w <= 5 ? ` · 가장 높은 위험 단계 ${LV[w][0]} ${LV[w][1]}` : ""}</span></div>`;
      // 한국 공포탐욕지수(krfng.js): 한국 지표 맨 위 따로 묶음 — 바로가기 칩에 이름이 뜬다 (2026-11-04)
      if (mk === "KR" && window.__krfng) { const kf = window.__krfng.card(); if (kf) h += `<div class="mx-group-h"><h3>한국 공포탐욕지수</h3><span class="sub">CNN 방식으로 만든 한국판 · 8개 항목 평균 · 매일 장 마감 뒤 갱신</span></div>${kf}`; }
      SUBS.forEach((s) => {
        const sr = rows.filter((r) => sub(r) === s);
        if (!sr.length) return;
        const sw = worstOf(sr);
        const label = mk === "KR" && s === "신용·금리·유동성" ? "신용·금리" : mk === "JP" && s === "신용·금리·유동성" ? "금리·환율" : s;
        h += `<div class="mx-group-h"><h3>${label}</h3><span class="sub">지표 ${sr.length}개${sw <= 5 ? ` · 가장 높은 위험 단계 ${LV[sw][0]} ${LV[sw][1]}` : ""}</span></div>${mk === "US" && s === "신용·금리·유동성" && window.__fw ? window.__fw.card() : ""}${s === "신용·금리·유동성" ? yieldCard(mk) + curveCard(mk) : ""}<div class="mx-grid">${sr.map(card).join("")}${mk === "US" && s === "투자 심리" && window.__pc ? window.__pc.card() : ""}${mk === "US" && s === "주가" && window.__ud ? window.__ud.card() : ""}</div>`;   // FOMC 금리 확률(fedwatch.js) · 국채 금리 한눈에(yieldCard) · 풋콜레이시오(putcall.js) · 상승·하락 거래량 10:1(updownvol.js)
        if (mk === "US" && s === "투자 심리") h += duo(d);
      });
      if (mk === "US" && window.__sb) h += window.__sb.cards();   // 밸류에이션(참고): 버핏 지수 · 세계 주식÷채권 (stockbond.js, 2026-12-15)
      h += `</section>`;
    });
    $("#mxBody").innerHTML = h;
    cvEnsure(); ycEnsure();
    window.__econ && window.__econ.render(cur);   // 미국이면 아래에 물가·고용(고통지수) 묶음
    $("#mxBody").querySelectorAll("[data-span]").forEach((b) => b.addEventListener("click", () => {
      st.span = +b.dataset.span; st.cs = {};
      try { localStorage.setItem("mx-span", st.span); } catch (e) {}
      const y = scrollY; render(); scrollTo({ top: y });
    }));
    // 그래프 하나만 기간 바꾸기: 그 그래프만 다시 그린다(카드가 펼쳐진 상태 그대로). #mxBody는 그대로라 한 번만 건다
    if (!st.csBound) st.csBound = true, $("#mxBody").addEventListener("click", (e) => {
      const yb = e.target.closest("[data-yctenor],[data-ycspan],[data-ycline]");
      if (yb) {
        const box = yb.closest("[data-yccard]"), c = st.yc;
        if (!box) return;
        if (yb.dataset.yctenor) c.tenor = yb.dataset.yctenor; else if (yb.dataset.ycspan) c.span = yb.dataset.ycspan; else c.on[yb.dataset.ycline] = !c.on[yb.dataset.ycline];
        box.outerHTML = yieldCard(box.dataset.yccard);
        return;
      }
      const cb = e.target.closest("[data-cvspan],[data-cvline]");
      if (cb) {
        const mk = cb.dataset.mk, cfg = st.cv[mk], box = cb.closest("[data-cvcard]");
        if (!cfg || !box) return;
        if (cb.dataset.cvspan) cfg.span = cb.dataset.cvspan; else cfg.on[cb.dataset.cvline] = !cfg.on[cb.dataset.cvline];
        box.outerHTML = curveCard(mk);
        return;
      }
      const b = e.target.closest("[data-cspan]");
      if (!b) return;
      const r = st.data && st.data.indicators.find((x) => x.key === b.dataset.key), box = b.closest(".mx-chart");
      if (!r || !box) return;
      const v = b.dataset.cspan;
      st.cs[r.key] = /^\d+$/.test(v) ? +v : v;
      box.outerHTML = chart(r);
    });
    $("#mxBody").querySelectorAll("[data-goview]").forEach((b) => b.addEventListener("click", () => {
      const t = document.querySelector(`[data-view="${b.dataset.goview}"]`);
      if (t) { t.click(); scrollTo({ top: 0 }); }
    }));
  }

  async function load(force) {
    // 장기 자료는 따로(없어도 2년 그래프는 그대로). 오면 다시 그린다
    if (!st.long && !st.longLoading) st.longLoading = fetch("data/macro_long.json?v=" + Date.now(), { cache: "no-store" }).then((r) => r.ok ? r.json() : null)
      .then((j) => { if (j && j.series) { st.long = j.series; st.longAll = j; if (st.data && !$("#viewMacro").hidden) { const y = scrollY; render(); scrollTo({ top: y }); } } }).catch(() => {});
    if (isJP()) {
      if (st.jp && !force) return render();
      try {
        const r = await fetch(SRC_JP + "?v=" + Date.now(), { cache: "no-store" });
        if (!r.ok) throw new Error(r.status);
        st.jp = await r.json(); render();
      } catch (e) { $("#mxBody").innerHTML = `<div class="mx-empty">일본 매크로 자료를 불러오지 못했습니다. 잠시 뒤 다시 열어 주십시오.</div>`; }
      return;
    }
    if (st.data && !force) return render();
    if (!st.loading) st.loading = fetch(SRC + "?v=" + Date.now(), { cache: "no-store" }).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); });
    try { st.data = await st.loading; render(); }
    catch (e) { $("#mxBody").innerHTML = `<div class="mx-empty">매크로 자료를 불러오지 못했습니다. 잠시 뒤 다시 열어 주십시오.</div>`; }
    finally { st.loading = null; }
  }

  window.__macro = { show: () => load(false), rerender: () => { if ((st.data || isJP()) && !$("#viewMacro").hidden) render(); }, reload: () => { st.data = null; st.jp = null; st.cvA = st.cvB = null; st.yields = null; st.ycLoading = null; if (!$("#viewMacro").hidden) load(true); } };
})();
