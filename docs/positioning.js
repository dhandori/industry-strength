/* 💰 포지셔닝 탭
   2026-11-12: 아티팩트 '스마트머니 포지셔닝 레이더'를 상황판 탭으로 옮김.
   2026-11-18 사용자 요청으로 화면을 새로 짰다("한눈에 이해가 안 가고, 자잘하고 복잡하고, 글씨가 작다. 가시성·가독성을 높이고 내용 누락은 없게").
   - 맨 위 한 화면에 결론(제목·판정·핵심 숫자·가격 사다리)을 둔다. 자세한 풀이는 각 구역 아래 '자세히'를 눌러 펼친다.
   - 글씨는 본문 16px 이상, 핵심 숫자 24px 이상. 휴대폰 한 칸, PC 두 칸.
   - 그래프 라이브러리(d3)를 쓰지 않고 HTML 막대와 작은 SVG 로 그린다. 바깥 스크립트를 받지 않는다.
   데이터: docs/data/positioning.json 한 파일(dhandori/global-high-radar 의 예약 작업 '06-1 차트 갱신'이 만든다).
   2026-12-24: '현재 S&P500'과 트리거까지의 거리는 매 거래일 종가(docs/data/spx_close.json, scripts/spx_close.py)로 계산한다.
   보고서 문장은 수요일 보고서 때 종가로 쓴 것이라, 그 뒤 지수가 트리거를 넘나들면 화면이 날짜를 붙여 알린다.
   이 탭은 #po, .po-* 이름만 쓴다(페어 탭이 .pr-* 를 쓴다). */
(() => {
  const st = { data: null, close: null, loading: null, built: false };
  const host = () => document.getElementById("viewPositioning");

  // ---------- 작은 도구 ----------
  const esc = (v) => String(v == null ? "" : v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const num = (v) => (v == null || v === "" || isNaN(Number(v)) ? null : Number(v));
  const f0 = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
  const f1 = new Intl.NumberFormat("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const f2 = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const sgn = (v, f) => (v > 0 ? "+" : v < 0 ? "−" : "") + f(Math.abs(v));
  const WD = ["일", "월", "화", "수", "목", "금", "토"];
  const dt = (s) => new Date(String(s).slice(0, 10) + "T00:00:00");
  const md = (s) => { const d = dt(s); return `${d.getMonth() + 1}/${d.getDate()}`; };
  const mdw = (s) => { const d = dt(s); return `${d.getMonth() + 1}월 ${d.getDate()}일(${WD[d.getDay()]})`; };
  const ym = (s) => { const p = String(s).split("-"); return `${Number(p[0])}년 ${Number(p[1])}월`; };
  const todayKST = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  const days = (a, b) => Math.round((dt(b) - dt(a)) / 864e5);
  const usd = (v) => { // 억 달러
    const a = Math.abs(v);
    return (a >= 1000 ? f0.format(Math.round(a)) : a >= 100 ? f0.format(Math.round(a)) : f1.format(a)).replace(/\.0$/, "") + "억 달러";
  };
  const flowTxt = (v) => (v == null ? "자료 없음" : v === 0 ? "0" : `${usd(v)} ${v < 0 ? "매도" : "매수"}`);
  const paras = (t) => String(t || "").split(/\n\s*\n/).map((p) => `<p>${esc(p.trim())}</p>`).join("");

  const STANCE = {
    "팔고 있음": "sell", "사고 있음": "buy", "더 팔 수 있음": "maysell",
    "더 살 수 있음": "maybuy", "평소 수준": "norm", "판정 안 함": "none",
  };
  const stCls = (s) => "po-st-" + (STANCE[s] || "none");
  const pill = (s) => `<span class="po-pill ${stCls(s)}">${esc(s || "판정 안 함")}</span>`;
  const lvlCls = (l) => (/높음/.test(l || "") ? "sell" : /낮음/.test(l || "") ? "buy" : /보통/.test(l || "") ? "maysell" : "none");

  const ds = (name) => ((st.data && st.data.datasets) || {})[name] || [];
  const sec = (id, title, sub, body, extra = "") =>
    `<section class="po-sec ${extra}" id="${id}"><div class="po-sh"><h2>${title}</h2>${sub ? `<p>${sub}</p>` : ""}</div>${body}</section>`;
  const more = (label, body, open = false) => `<details class="po-more"${open ? " open" : ""}><summary>${label}</summary><div class="po-more-b">${body}</div></details>`;
  const terms = (...keys) => {
    const g = ds("glossary").filter((x) => keys.includes(x.sec));
    if (!g.length) return "";
    return more(`📘 이 부분에 나오는 말 ${g.length}개`, `<dl class="po-dl">${g.map((x) => `<dt>${esc(x.term)}</dt><dd>${esc(x.def)}</dd>`).join("")}</dl>`);
  };

  // ---------- 지수 종가: 보고서 때 값(base), 글을 쓴 값(ref), 가장 최근 값(now) ----------
  // 보강 작업이 본문을 더 늦은 종가로 고치면 summary 에 '본문 종가' 줄("2026-12-23 7378.44")을 남긴다. 없으면 보고서 때 종가로 쓴 글이다.
  function spx() {
    const w = ds("weekly"), last = w[w.length - 1] || {};
    const later = (a, b) => a.price != null && a.date && (b.price == null || String(a.date) > String(b.date));
    const base = { date: last.price_date || last.date, price: num(last.spx) };
    const t = String((ds("summary").find((r) => r.key === "본문 종가") || {}).value || "").trim().split(/\s+/);
    const text = { date: t[0], price: num(t[1]) }, c = st.close || {}, live = { date: c.date, price: num(c.close) };
    const ref = later(text, base) ? text : base, now = later(live, ref) ? live : ref;
    return { base, ref, now, moved: now !== ref && ref.price != null };
  }
  // 은행 가격이 지금 지수에서 몇 % 떨어져 있는지. 지수 기준은 최근 종가로 다시 계산하고, 선물 기준은 보고서 때 거리를 지수가 움직인 만큼 옮긴다.
  function distNow(x) {
    const { base, now } = spx(), p = num(x.price), d = num(x.dist);
    if (x.basis === "선물") return d == null || !base.price || !now.price ? d : ((1 + d / 100) * (base.price / now.price) - 1) * 100;
    return p != null && now.price ? (p / now.price - 1) * 100 : d;
  }
  // 글을 쓴 뒤 지수가 이 가격을 넘었으면 1, 밑돌았으면 -1, 그대로면 0
  function crossed(x) {
    const { ref, now, moved } = spx(), p = num(x.price);
    if (!moved || p == null || x.basis === "선물") return 0;
    return (now.price >= p ? 1 : 0) - (ref.price >= p ? 1 : 0);
  }
  const batchim = (w) => { const c = String(w).charCodeAt(String(w).length - 1) - 0xac00; return c >= 0 && c < 11172 && c % 28 > 0; };
  const levelNames = (L) => L.map((x, i) => {
    const t = /트리거$|가격$/.test(x.label) ? x.label : `${x.label} 가격`;
    const name = x.who && !x.label.includes(x.who) ? `${x.who} ${t}` : t;
    const josa = i === L.length - 1 ? (batchim(t) ? "을" : "를") : i === L.length - 2 ? (batchim(t) ? "과" : "와") : ",";
    return `${name}(${f0.format(num(x.price))})${josa}`;
  }).join(" ");
  function closeNote() {
    const { ref, now, moved } = spx();
    if (ref.price == null) return "";
    const out = [`이 탭의 글과 판정은 ${mdw(ref.date)} 종가를 보고 썼습니다.`];
    if (moved) {
      const ch = (now.price / ref.price - 1) * 100;
      out.push(`그 뒤 S&P500은 ${mdw(now.date)} ${f2.format(now.price)}포인트로 마감해 ${Math.abs(ch) < 0.005 ? "거의 그대로입니다" : `${f2.format(Math.abs(ch))}% ${ch > 0 ? "올랐습니다" : "내렸습니다"}`}.`);
      const L = ds("levels"), up = L.filter((x) => crossed(x) > 0), dn = L.filter((x) => crossed(x) < 0);
      if (up.length) out.push(`지수가 ${levelNames(up)} 넘어섰습니다.`);
      if (dn.length) out.push(`지수가 ${levelNames(dn)} 밑돌았습니다.`);
      if (up.length || dn.length) out.push(`은행이 다시 계산할 때마다 이 가격도 바뀌기 때문에, CTA가 실제로 ${up.length && dn.length ? "매매 방향을 바꿨는지는" : up.length ? "매수를 늘렸는지는" : "매도에 나섰는지는"} 새 추정치가 나와야 알 수 있습니다.`);
    }
    return `<p class="po-close${moved && ds("levels").some((x) => crossed(x)) ? " po-close-x" : ""}">${esc(out.join(" "))}</p>`;
  }

  // ---------- 1. 맨 위: 결론 ----------
  function hero() {
    const art = ds("article");
    const head = (art.find((r) => r.part === "headline") || {}).text || "";
    const dek = (art.find((r) => r.part === "dek") || {}).text || "";
    const basis = st.data.basis_date, next = st.data.next_update, today = todayKST();
    const age = days(basis, today);
    const late = next && today > next;
    const ageTxt = age <= 0 ? "오늘 갱신" : `${age}일 전 자료`;
    return `<header class="po-hero">
      <div class="po-stamp${late ? " po-late" : ""}">
        <b>${esc(mdw(basis))} 기준</b><span>${ageTxt}</span><span>매주 수요일 아침 7시쯤 갱신, 수·목·금 낮 12시쯤 보강 · 다음 ${esc(mdw(next))}</span>
        ${late ? "<span class=\"po-warnline\">이번 주 갱신이 아직 들어오지 않아 지난주 숫자를 보여 드립니다.</span>" : ""}
      </div>
      <p class="po-kicker">스마트머니 포지셔닝 · 누가 팔고 있고, 누가 더 살 수 있나</p>
      <h1 class="po-h1">${esc(head)}</h1>
      <p class="po-dek">${esc(dek)}</p>
      ${closeNote()}
    </header>`;
  }

  // ---------- 2. 이번 주 판정(투자자 3곳) ----------
  function verdict() {
    const v = ds("verdict");
    const rows = v.map((r) => `<li class="${stCls(r.level)}"><div class="po-vtop"><b class="po-vwho">${esc(r.group)}</b>${pill(r.level)}</div><p>${esc(r.note || "")}</p></li>`).join("");
    const w = ds("weekly"), last = w[w.length - 1] || {};
    const total = last.total_level ? `<div class="po-total"><span>쏠림 종합</span><b class="po-lv-${lvlCls(last.total_level)}">${esc(last.total_level)}</b><small>펀드매니저 ${esc(last.fm_level || "판정 안 함")} · CTA ${esc(last.cta_level || "판정 안 함")}</small></div>` : "";
    return sec("po-sec-now", "이번 주 판정", "주요 투자자의 매매 상황", `<ul class="po-verdict">${rows}</ul>${total}`, "po-card");
  }

  // ---------- 3. 가격 사다리 ----------
  function ladder() {
    const w = ds("weekly"), last = w[w.length - 1] || {};
    let L = ds("levels").slice();
    if (!L.length && last.cta_mid != null) {
      L = [
        { label: "단기 트리거", price: last.cta_short, who: "골드만삭스", basis: "지수", kind: "sell", what: "지수가 이 가격을 밑돌면 CTA가 일부 매도합니다." },
        { label: "중기 트리거", price: last.cta_mid, who: "골드만삭스", basis: "지수", kind: "sell", what: "지수가 이 가격을 밑돌면 CTA 매도가 본격화합니다." },
        { label: "장기 트리거", price: last.cta_long, who: "골드만삭스", basis: "지수", kind: "deep", what: "지수가 이 가격을 밑돌면 CTA 매도 규모가 가장 커집니다." },
      ].filter((x) => x.price != null);
    }
    if (!L.length || last.spx == null) return "";
    const S = spx(), now = { now: true, price: S.now.price };
    const all = L.map((x) => ({ ...x, price: num(x.price) })).concat([now]).sort((a, b) => b.price - a.price);
    const rows = all.map((x) => {
      if (x.now) return `<li class="po-lad-now"><span class="po-lad-p">${f2.format(x.price)}</span><span class="po-lad-t"><b>현재 S&amp;P500</b><small>${esc(md(S.now.date))} 종가</small></span><span class="po-lad-d">◀ 현재</span></li>`;
      const d = distNow(x), cx = crossed(x);
      const dTxt = d == null ? "" : Math.abs(d) < 0.05 ? "거의 같음" : d > 0 ? `${f1.format(d)}% 위` : `${f1.format(-d)}% 아래`;
      const cTxt = cx ? `<em class="po-lad-x">${esc(md(S.now.date))} 종가가 이 가격을 ${cx > 0 ? "넘었습니다" : "밑돌았습니다"}.</em>` : "";
      return `<li class="po-lad-${x.kind}"><span class="po-lad-p">${f0.format(x.price)}</span><span class="po-lad-t"><b>${esc(x.label)}</b><small>${esc([x.who, x.basis].filter(Boolean).join(" · "))}</small>${x.what ? `<em>${esc(x.what)}</em>` : ""}${cTxt}</span><span class="po-lad-d">${dTxt}</span></li>`;
    }).join("");
    const mixed = L.some((x) => x.basis === "선물") && L.some((x) => x.basis === "지수");
    const foot = mixed ? "<p class=\"po-foot\">'선물'로 표시한 가격은 S&amp;P500 선물 기준이고, 몇 % 떨어져 있는지도 선물 가격으로 계산했습니다. 선물은 지수보다 보통 수십 포인트 높게 거래됩니다." + (S.now.date !== S.base.date ? " 보고서를 쓴 뒤에는 선물도 지수와 같은 비율로 움직였다고 보고 계산했습니다." : "") + "</p>" : "";
    return sec("po-sec-ladder", "CTA 매매가 바뀌는 S&amp;P500 가격", "은행이 계산한 CTA 매매 가격을 가장 최근 S&amp;P500 종가와 비교했습니다. 종가는 매 거래일 바뀝니다",
      `<ol class="po-ladder">${rows}</ol>
       <div class="po-key"><span class="po-k-buy">매수로 돌아서는 가격</span><span class="po-k-stop">매도를 멈추는 가격</span><span class="po-k-sell">매도를 시작하거나 늘리는 가격</span></div>${foot}${terms("cta")}`, "po-card");
  }

  // ---------- 4. 투자자별 카드 ----------
  function parts() {
    const P = ds("participants");
    const order = ["팔고 있음", "더 팔 수 있음", "사고 있음", "더 살 수 있음", "평소 수준", "판정 안 함"];
    const P2 = P.slice().sort((a, b) => order.indexOf(a.stance) - order.indexOf(b.stance));
    const cnt = order.map((s) => [s, P.filter((p) => p.stance === s).length]).filter((x) => x[1]);
    const sum = `<div class="po-tally">${cnt.map(([s, n]) => `<span class="${stCls(s)}"><b>${n}</b>${esc(s)}</span>`).join("")}</div>`;
    const cards = P2.map((p) => `<article class="po-pc ${stCls(p.stance)}">
        <div class="po-pc-top"><h3>${esc(p.who)}</h3>${pill(p.stance)}</div>
        <div class="po-pc-now">${esc(p.now)}</div>
        <div class="po-pc-m">${esc(p.metric)}</div>
        ${p.change ? `<p class="po-pc-ch">${esc(p.change)}</p>` : ""}
        ${more("판정한 이유", `<p>${esc(p.read)}</p>`)}
      </article>`).join("");
    const legend = more("상태 표시 보는 법", `<dl class="po-dl">
        <dt>${pill("팔고 있음")} ${pill("사고 있음")}</dt><dd>이번 주에 실제로 팔거나 사고 있다고 추정될 때 표시합니다.</dd>
        <dt>${pill("더 팔 수 있음")}</dt><dd>아직 판다는 자료는 없지만 이미 주식을 많이 사 둬서, 주가가 흔들리면 매물이 나올 수 있습니다.</dd>
        <dt>${pill("더 살 수 있음")}</dt><dd>주식을 이미 줄였거나 현금이 많아서, 시장이 안정되면 다시 살 수 있습니다.</dd>
        <dt>${pill("평소 수준")}</dt><dd>지난 기록과 비교해 매수나 매도가 특별히 많지 않습니다.</dd>
        <dt>${pill("판정 안 함")}</dt><dd>자료가 오래돼 판정하지 않았습니다.</dd></dl>`);
    return sec("po-sec-participants", "누가 팔고, 누가 살 수 있나", `투자자 유형 ${P.length}가지의 현황과 근거 자료`, sum + `<div class="po-pcs">${cards}</div>` + legend + terms("parts"));
  }

  // ---------- 5. 주가 방향별 CTA 예상 매매 ----------
  function flows() {
    const F = ds("flows");
    if (!F.length) return "";
    const scopes = [...new Set(F.map((r) => r.scope))];
    const max = Math.max(1, ...F.flatMap((r) => [Math.abs(num(r.w1) || 0), Math.abs(num(r.m1) || 0)]));
    const bar = (v) => {
      if (v == null) return `<div class="po-bar po-bar-na">자료 없음</div>`;
      const w = Math.max(2, (Math.abs(v) / max) * 100);
      return `<div class="po-bar ${v < 0 ? "po-bar-s" : "po-bar-b"}"><i style="width:${w.toFixed(1)}%"></i><span>${flowTxt(v)}</span></div>`;
    };
    const SC = ["상승", "횡보", "하락"];
    const blocks = scopes.map((s) => {
      const rows = SC.map((k) => F.find((r) => r.scope === s && r.scenario === k)).filter(Boolean);
      return `<div class="po-flow"><h3>${esc(s)}</h3>
        ${rows.map((r) => `<div class="po-flow-r"><b>주가 ${esc(r.scenario)}</b><div class="po-flow-bs"><div><small>앞으로 1주</small>${bar(num(r.w1))}</div><div><small>앞으로 1개월</small>${bar(num(r.m1))}</div></div></div>`).join("")}</div>`;
    }).join("");
    const w = ds("weekly"), last = w[w.length - 1] || {};
    const src = last.cta_src_date ? `골드만삭스 추정(${md(last.cta_src_date)} 무렵 계산)` : "골드만삭스 추정";
    return sec("po-sec-flows", "주가 방향에 따라 CTA가 사고팔 금액", `${src} · 빨강은 매도, 초록은 매수`, `<div class="po-flows">${blocks}</div>`, "po-card");
  }

  // ---------- 6. 주별 흐름 ----------
  function weekly() {
    const w = ds("weekly").slice().reverse();
    if (!w.length) return "";
    const max = Math.max(1, ...w.map((r) => Math.abs(num(r.w1_flat) || 0)));
    const rows = w.map((r, i) => {
      const spx = num(r.spx), mid = num(r.cta_mid), fl = num(r.w1_flat);
      const gap = spx && mid ? Math.round((spx / mid - 1) * 1000) / 10 : null;
      const gapTxt = gap == null ? "트리거 자료 없음" : `중기 트리거보다 ${f1.format(Math.abs(gap))}% ${gap >= 0 ? "위" : "아래"}`;
      const bw = fl == null ? 0 : Math.max(2, (Math.abs(fl) / max) * 100);
      return `<li>
        <div class="po-wk-h"><b>${esc(md(r.date))}</b><span class="po-wk-tags">${r.cta_level ? `<span class="po-tag po-lv-${lvlCls(r.cta_level)}">CTA 쏠림 ${esc(r.cta_level)}</span>` : ""}${r.fm_level ? `<span class="po-tag po-lv-${lvlCls(r.fm_level)}">펀드매니저 ${esc(r.fm_level)}</span>` : ""}${r.total_level ? `<span class="po-tag po-lv-${lvlCls(r.total_level)}">종합 ${esc(r.total_level)}</span>` : ""}</span></div>
        <div class="po-wk-n"><span>S&amp;P500 ${spx == null ? "—" : f2.format(spx)}${spx != null && r.price_date ? ` <small>${esc(md(r.price_date))} 종가</small>` : ""}</span><span class="${gap != null && gap < 0 ? "po-neg" : ""}">${gapTxt}</span></div>
        <div class="po-bar ${fl == null ? "po-bar-na" : fl < 0 ? "po-bar-s" : "po-bar-b"}">${fl == null ? "1주 예상 매매 자료 없음" : `<i style="width:${bw.toFixed(1)}%"></i><span>횡보 시 1주 ${flowTxt(fl)}</span>`}</div>
        ${r.record ? `<p>${esc(r.record)}</p>` : ""}
        ${i === 0 && r.note ? `<p class="po-wk-note">메모: ${esc(r.note)}</p>` : ""}
      </li>`;
    }).join("");
    return sec("po-sec-weekly", "주별 흐름", "맨 위가 이번 주입니다. 막대는 주가가 횡보할 때 CTA가 1주 동안 사고팔 금액으로, 골드만삭스가 추정했습니다", `<ol class="po-wk">${rows}</ol>${terms("flow-cta")}`, "po-card");
  }

  // ---------- 7. 펀드매니저 설문 ----------
  function fms() {
    const F = ds("fms"), M = ds("fms_monthly").slice().reverse();
    const lead = F.find((r) => r.item === "한눈에");
    const items = F.filter((r) => r.item !== "한눈에");
    const cash = items.find((r) => r.item === "현금 비중");
    let gauge = "";
    if (cash && num(cash.value) != null) {
      const lo = 3, hi = 6, x = (v) => Math.min(100, Math.max(0, ((v - lo) / (hi - lo)) * 100));
      const v = num(cash.value), p = num(cash.prev);
      gauge = `<div class="po-gauge"><div class="po-g-track"><span class="po-g-sell" style="width:${x(4)}%">매도 신호</span><span class="po-g-mid" style="width:${x(5) - x(4)}%">중간</span><span class="po-g-buy" style="width:${100 - x(5)}%">매수 신호</span></div>
        ${p != null ? `<i class="po-g-prev" style="left:${x(p)}%"></i>` : ""}
        <i class="po-g-now" style="left:${x(v)}%"><em>현재 ${f1.format(v)}%</em></i>
        <div class="po-g-ax"><span>3%</span><span style="left:${x(4)}%">4.0%</span><span style="left:${x(5)}%">5.0%</span><span style="right:0;left:auto">6%</span></div>
        <div class="po-g-leg"><span><i class="po-g-k-now"></i>현재 ${f1.format(v)}%</span>${p != null ? `<span><i class="po-g-k-prev"></i>${esc(cash.prev_label || "이전")} ${f1.format(p)}%</span>` : ""}<span>4.0% 이하 매도 신호 · 5.0% 이상 매수 신호(BofA 기준)</span></div></div>`;
    }
    const val = (r) => (typeof r.value === "number" ? `${f1.format(r.value).replace(/\.0$/, "")}${esc(r.unit || "")}` : esc(r.value || "—"));
    const prv = (r) => (r.prev == null ? "" : `${esc(r.prev_label || "이전")} ${typeof r.prev === "number" ? f1.format(r.prev).replace(/\.0$/, "") + esc(r.unit || "") : esc(r.prev)}`);
    const tiles = items.map((r) => `<article class="po-ft">
        <h3>${esc(r.item)}</h3><div class="po-ft-v">${val(r)}</div>${prv(r) ? `<div class="po-ft-p">${prv(r)}</div>` : ""}
        ${r.meaning ? `<p>${esc(r.meaning)}</p>` : ""}
        ${more("자세히", [["항목 설명", r.what], ["시장에 주는 영향", r.market], ["조심할 점", r.caution], ["다음 설문에서 볼 것", r.chance]].filter((x) => x[1]).map(([k, t]) => `<h4>${k}</h4><p>${esc(t)}</p>`).join(""))}
      </article>`).join("");
    const table = M.length ? `<div class="po-tw"><table class="po-t"><thead><tr><th>설문</th><th>현금 비중</th><th>기술주(확대−축소)</th><th>돈이 가장 쏠린 곳</th></tr></thead><tbody>${M.map((r) => `<tr><td>${esc(ym(r.month))}</td><td class="${num(r.cash) != null && r.cash <= 4 ? "po-neg" : ""}">${r.cash == null ? "—" : f1.format(r.cash) + "%"}</td><td>${r.tech_net == null ? "—" : sgn(r.tech_net, f0.format) + "%p"}</td><td>${r.crowded ? esc(r.crowded) + (r.crowded_pct != null ? " " + r.crowded_pct + "%" : "") : "—"}</td></tr>`).join("")}</tbody></table></div>` : "";
    const eq = M.some((r) => r.equity_net != null) ? `<p class="po-foot">주식 전체 비중(확대−축소): ${M.filter((r) => r.equity_net != null).map((r) => `${ym(r.month)} ${sgn(r.equity_net, f0.format)}%p`).join(", ")}.</p>` : "";
    const guide = more("다음 설문에서 확인할 것", `<dl class="po-dl">
      <dt>현금 비중이 4.0%를 넘고, 돈이 가장 쏠린 곳의 응답 비율도 줄었을 때</dt><dd>펀드매니저 매물이 상당 부분 소화되면서 쏠림이 풀리고 있는 것으로 보입니다. 주가가 진정되는지, CTA가 매도를 멈췄는지도 함께 확인합니다.</dd>
      <dt>현금 비중이 여전히 4.0% 이하이고, 돈이 가장 쏠린 곳과 응답 비율도 그대로일 때</dt><dd>펀드매니저들이 급락을 겪고도 주식을 별로 팔지 않아서, 반등하면 매물이 다시 나오기 쉽습니다.</dd>
      <dt>현금 비중이 5.0% 이상으로 뛰었을 때</dt><dd>BofA는 매수 신호로 봅니다. 투자자들이 지나치게 비관할 때가 오히려 살 기회라고 해석하기 때문입니다. 다만 신호가 나온 직후에도 주가가 더 내릴 수 있어, 진정되는지 확인하고 사는 편이 낫습니다.</dd></dl>`);
    const latest = M[0];
    const sub = latest && latest.release ? `BofA 펀드매니저 설문(FMS) · ${esc(ym(latest.month))} 설문, ${esc(mdw(latest.release))} 발표` : "BofA 펀드매니저 설문(FMS) · 한 달에 한 번";
    return sec("po-sec-fms", "펀드매니저는 주식을 얼마나 들고 있나", sub,
      `${lead && lead.meaning ? `<p class="po-lead">${esc(lead.meaning)}</p>` : ""}${gauge}<div class="po-fts">${tiles}</div>${fmsQuestions()}${table}${eq}${guide}${terms("fms", "flow-fms")}`);
  }

  // ---------- 7-1. 설문 문항 한눈에 (2026-11-25 사용자 요청: 다채롭게, 가시성, 무엇보다 한눈에 이해되게) ----------
  // 자료: fms_questions(한 줄 = 어느 달 설문의 한 문항, say = 쉬운 풀이 문장), fms_take(설문 결론·주제별 한 줄 풀이).
  // 순서: ① 결론 한 문장 ② 눈에 띄는 숫자(쉬운 문장 + 그림) ③ 주제별: 한 줄 풀이 → 막대 ④ 문항별 달마다 표(추세선).
  // item 이 '질문: 선택지' 모양이면 한 상자에 순위 막대로 묶고, '(확대−축소)' 같은 괄호는 막대 양 끝 글자로 옮긴다.
  const FQ_GROUPS = ["투자 심리", "자산·지역 비중", "AI·빅테크", "경기·금리", "가장 큰 위험", "가장 쏠린 거래"];
  const FQ_ICON = { "투자 심리": "🌡️", "자산·지역 비중": "🧺", "AI·빅테크": "🤖", "경기·금리": "🏦", "가장 큰 위험": "⚠️", "가장 쏠린 거래": "👥" };
  const FQ_IN_CARDS = ["tech_net", "crowded_semis"]; // 위 카드에 이미 크게 나오는 문항은 타일에서 뺀다
  const fqFmt = (v, u) => (u === "%p" ? sgn(v, (x) => f0.format(x)) + "%p" : u === "점" ? f1.format(v) + "점" : (Number.isInteger(v) ? f0 : f1).format(v) + "%");
  const fqShort = (m) => `${Number(String(m).split("-")[1])}월`;
  const fqRecord = (r) => /역대 최고|역대 최저|처음으로/.test(`${r.say || ""} ${r.note || ""}`);
  const fqSides = (item) => { const m = String(item).match(/\(([^()−]+)−([^()]+)\)\s*$/); return m ? { label: item.slice(0, m.index).trim(), pos: m[1], neg: m[2] } : { label: item, pos: null, neg: null }; };
  function fmsQuestions() {
    const Q = ds("fms_questions").filter((r) => r && r.month && r.key && num(r.value) != null);
    if (!Q.length) return "";
    const months = [...new Set(Q.map((r) => r.month))].sort();
    const last = months[months.length - 1];
    const T = ds("fms_take").filter((r) => r.month === last);
    const take = (g) => (T.find((r) => r.group === g) || {}).text || "";
    const byKey = {};
    Q.forEach((r) => { (byKey[r.key] = byKey[r.key] || {})[r.month] = r; });
    const prevOf = (r) => {
      if (num(r.prev) != null) return { v: num(r.prev), label: r.prev_label || "이전" };
      const ms = months.filter((m) => m < r.month && byKey[r.key][m]);
      const m = ms[ms.length - 1];
      return m ? { v: num(byKey[r.key][m].value), label: fqShort(m) } : null;
    };
    const delta = (r) => { const p = prevOf(r); return p && p.v != null ? num(r.value) - p.v : null; };
    const dTxt = (r, d) => (d == null ? "" : Math.abs(d) < 0.05 ? "변화 없음" : `${d > 0 ? "▲" : "▼"}${r.unit === "점" ? f1.format(Math.abs(d)) + "점" : (Math.abs(d) < 0.95 ? f1 : f0).format(Math.abs(d)) + "%p"}`);
    const big = (r, d) => d != null && (r.unit === "점" ? Math.abs(d) >= 0.5 : Math.abs(d) >= 10);
    const cur = Q.filter((r) => r.month === last);
    const span = Math.max(50, ...cur.filter((r) => r.unit === "%p").map((r) => Math.abs(num(r.value))));
    const bar = (r) => {
      const v = num(r.value);
      if (r.unit === "%p") {
        const s = fqSides(r.item), w = Math.min(50, (Math.abs(v) / span) * 50);
        return `<div class="po-fq-net"><span class="po-fq-end">${esc(s.neg || "−")}</span><div class="po-fq-bar"><i class="${v < 0 ? "po-fq-neg" : ""}" style="${v < 0 ? "right" : "left"}:50%;width:${w}%"></i><b></b></div><span class="po-fq-end">${esc(s.pos || "+")}</span></div>`;
      }
      const w = r.unit === "점" ? Math.min(100, v * 10) : Math.min(100, Math.max(0, v));
      return `<div class="po-fq-bar"><i style="left:0;width:${w}%"></i></div>`;
    };
    // 타일 그림: % 는 10명 중 몇 명, %p 는 줄다리기, 점은 10점 눈금
    const pict = (r) => {
      const v = num(r.value);
      if (r.unit === "%") {
        const n = Math.round(v / 10);
        return `<div class="po-fq-ppl" aria-label="10명 중 ${n}명">${Array.from({ length: 10 }, (_, i) => `<i class="${i < n ? "on" : ""}"></i>`).join("")}<span>10명 중 <b>${n}명</b></span></div>`;
      }
      if (r.unit === "%p") {
        const s = fqSides(r.item);
        return `<div class="po-fq-tug">${bar(r)}<span>${v === 0 ? "두 응답이 같음" : `<b>${esc(v > 0 ? s.pos || "그렇다" : s.neg || "아니다")}</b> 응답이 ${f0.format(Math.abs(v))}%p 많음`}</span></div>`;
      }
      return `<div class="po-fq-tug">${bar(r)}<span>10점 만점에 <b>${f1.format(v)}점</b></span></div>`;
    };

    // ① 결론
    const lead = take("한눈에");
    const leadHtml = lead ? `<div class="po-fq-lead"><span>${esc(fqShort(last))} 설문 한 줄 정리</span><p>${esc(lead)}</p></div>` : "";

    // ② 눈에 띄는 숫자: 기록(역대 최고·처음으로) 먼저, 그다음 지난달보다 크게 바뀐 순, 최대 6개
    const cand = cur.filter((r) => !FQ_IN_CARDS.includes(r.key) && r.unit !== "점");
    const rec = cand.filter(fqRecord);
    const moved = cand.filter((r) => !fqRecord(r) && delta(r) != null).sort((a, b) => Math.abs(delta(b)) - Math.abs(delta(a)));
    const hot = rec.concat(moved).slice(0, 6);
    const tile = (r) => {
      const p = prevOf(r), d = delta(r), s = fqSides(r.item);
      const tag = fqRecord(r) ? `<span class="po-fq-tag po-fq-rec">기록</span>` : d != null ? `<span class="po-fq-tag">${esc(dTxt(r, d))}</span>` : "";
      return `<article class="po-fq-hot"><div class="po-fq-ht"><small>${esc(s.label)}</small>${tag}</div>
        <p class="po-fq-say">${esc(r.say || r.item)}</p>
        <div class="po-fq-hv"><b>${esc(fqFmt(num(r.value), r.unit))}</b>${p ? `<span>${esc(p.label)} ${esc(fqFmt(p.v, r.unit))}에서</span>` : ""}</div>
        ${pict(r)}${r.note ? `<p class="po-fq-n">${esc(r.note)}</p>` : ""}</article>`;
    };
    const hotHtml = hot.length ? `<h4 class="po-fq-sub">이번 달 눈에 띄는 숫자 ${hot.length}개</h4><div class="po-fq-hots">${hot.map(tile).join("")}</div>` : "";

    // ③ 주제별: 한 줄 풀이 → 막대
    const line = (r, label) => {
      const d = delta(r), p = prevOf(r);
      return `<li><div class="po-fq-lh"><span class="po-fq-i">${esc(label)}${fqRecord(r) ? ` <span class="po-fq-tag po-fq-rec">기록</span>` : ""}</span><b class="po-fq-v">${esc(fqFmt(num(r.value), r.unit))}</b></div>
        ${bar(r)}<div class="po-fq-p">${p ? `${esc(p.label)} ${esc(fqFmt(p.v, r.unit))}` : "이전 자료 없음"}${d != null ? ` <em class="${big(r, d) ? "po-fq-big" : ""}">${esc(dTxt(r, d))}</em>` : ""}</div></li>`;
    };
    const groupHtml = (g, rs) => {
      const blocks = [];
      rs.forEach((r) => {
        const i = r.item.indexOf(": ");
        const q = i > 0 ? r.item.slice(0, i) : null;
        const lb = blocks[blocks.length - 1];
        if (q && lb && lb.q === q) lb.rows.push(r); else blocks.push({ q, rows: [r] });
      });
      const body = blocks.map((b) => {
        if (!b.q) return `<ul class="po-fq">${b.rows.map((r) => line(r, fqSides(r.item).label)).join("")}</ul>`;
        const rows = b.rows.slice().sort((a, c) => num(c.value) - num(a.value));
        return `<div class="po-fq-q">${b.q !== g ? `<h4>${esc(b.q)}</h4>` : ""}<ul class="po-fq">${rows.map((r, i) => line(r, `${i + 1}위 ${r.item.slice(b.q.length + 2)}`)).join("")}</ul></div>`;
      }).join("");
      const says = rs.filter((r) => r.say || r.note);
      const srcs = [...new Set(rs.map((r) => r.src).filter(Boolean))];
      const detail = says.length || srcs.length ? more("문항별 설명", `${says.length ? `<ul class="po-fq-says">${says.map((r) => `<li><b>${esc(fqSides(r.item).label)}</b> ${esc(r.say || "")}${r.note ? ` <span>${esc(r.note)}</span>` : ""}</li>`).join("")}</ul>` : ""}${srcs.length ? `<p class="po-fq-src">출처: ${srcs.map(esc).join(" / ")}</p>` : ""}`) : "";
      const t = take(g);
      return `<section class="po-fq-g"><h3><span aria-hidden="true">${FQ_ICON[g] || "•"}</span>${esc(g)}</h3>${t ? `<p class="po-fq-take">${esc(t)}</p>` : ""}${body}${detail}</section>`;
    };
    const groups = FQ_GROUPS.concat([...new Set(cur.map((r) => r.group))].filter((g) => !FQ_GROUPS.includes(g)))
      .map((g) => [g, cur.filter((r) => r.group === g)]).filter(([, rs]) => rs.length)
      .map(([g, rs]) => groupHtml(g, rs)).join("");

    // ④ 문항별 달마다(두 달 이상 기록이 있는 문항만, 최근 6개 달) + 추세선
    const cols = months.slice(-6);
    const keys = Object.keys(byKey).filter((k) => cols.filter((m) => byKey[k][m]).length >= 2);
    const gi = (k) => { const r = byKey[k][last] || Object.values(byKey[k]).pop(); return FQ_GROUPS.indexOf(r.group); };
    const ci = (k) => { const i = cur.indexOf(byKey[k][last]); return i < 0 ? 1e9 : i; };
    keys.sort((a, b) => gi(a) - gi(b) || ci(a) - ci(b));
    const spark = (k) => {
      const pts = cols.map((m, i) => [i, byKey[k][m] ? num(byKey[k][m].value) : null]).filter((p) => p[1] != null);
      const vs = pts.map((p) => p[1]), lo = Math.min(...vs), hi = Math.max(...vs), W = 64, H = 20;
      const xy = pts.map(([i, v]) => [(i / Math.max(1, cols.length - 1)) * (W - 4) + 2, hi === lo ? H / 2 : H - 3 - ((v - lo) / (hi - lo)) * (H - 6)]);
      const lp = xy[xy.length - 1];
      return `<svg class="po-fq-sp" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true"><polyline points="${xy.map((p) => p.map((x) => x.toFixed(1)).join(",")).join(" ")}"/><circle cx="${lp[0].toFixed(1)}" cy="${lp[1].toFixed(1)}" r="2.6"/></svg>`;
    };
    let prevG = null;
    const trs = keys.map((k) => {
      const any = byKey[k][last] || Object.values(byKey[k]).pop();
      const head = any.group !== prevG ? `<tr class="po-fq-tg"><th colspan="${cols.length + 2}">${FQ_ICON[any.group] || ""} ${esc(any.group)}</th></tr>` : "";
      prevG = any.group;
      return `${head}<tr><td>${esc(any.item)}</td><td>${spark(k)}</td>${cols.map((m) => `<td class="${m === last ? "po-fq-last" : ""}">${byKey[k][m] ? esc(fqFmt(num(byKey[k][m].value), byKey[k][m].unit)) : "—"}</td>`).join("")}</tr>`;
    }).join("");
    const hist = keys.length ? more(`📈 문항별 월별 추이 (${keys.length}개 문항, ${fqShort(cols[0])}~${fqShort(last)})`, `<div class="po-tw"><table class="po-t po-fq-t"><thead><tr><th>문항</th><th>추이</th>${cols.map((m) => `<th class="${m === last ? "po-fq-last" : ""}">${esc(fqShort(m))}</th>`).join("")}</tr></thead><tbody>${trs}</tbody></table></div><p class="po-foot">'—'는 그달 기사에서 숫자를 찾지 못했다는 표시입니다. 추이 선의 점이 이번 달입니다.</p>`) : "";

    return `<div class="po-fq-w">
      <div class="po-fq-hd"><h3>📋 설문 문항별 결과</h3><span>${esc(ym(last))} 설문 · ${cur.length}개 문항</span></div>
      ${leadHtml}${hotHtml}
      <h4 class="po-fq-sub">주제별 결과</h4>
      <p class="po-fq-how"><b>%</b>는 그렇게 답한 펀드매니저의 비율입니다. <b>%p</b>는 막대 양 끝에 적힌 두 응답의 비율 차이로, 막대가 뻗은 방향의 응답이 더 많습니다. <b>▲▼</b>는 지난달과 비교한 변화이고, 10%p 이상 바뀌면 굵게 표시합니다.</p>
      <div class="po-fq-gs">${groups}</div>${hist}</div>`;
  }

  // ---------- 8. 선물 포지션(CFTC) ----------
  function cftc() {
    const H = ds("cftc_history").slice();
    const w = ds("weekly"), last = w[w.length - 1] || {};
    if (!H.length && last.cftc_date == null) return "";
    if (last.cftc_date && !H.some((r) => r.date === last.cftc_date)) H.push({ date: last.cftc_date, spx_hf: last.spx_hf, spx_am: last.spx_am, nq_hf: last.nq_hf, nq_am: last.nq_am });
    H.sort((a, b) => (a.date < b.date ? -1 : 1));
    // CFTC 는 2026-12-16부터 주 2회(월·수요일 기준) 발표한다. 백분위와 선은 한 주에 하나(그 주 마지막 값)만 써서 예전 주간 기록과 맞추고,
    // 한 주 변화는 7일 전에 가장 가까운 날과 비교한다.
    const T = (d) => Date.parse(d + "T00:00:00Z") / 864e5;
    const weekOf = (d) => Math.floor((T(d) + 3) / 7); // 월요일 시작
    const W = H.filter((r, i) => i === H.length - 1 || weekOf(H[i + 1].date) !== weekOf(r.date));
    const basis = H.length ? H[H.length - 1].date : last.cftc_date;
    const weekAgo = (k) => H.filter((r) => num(r[k]) != null && T(basis) - T(r.date) >= 4 && T(basis) - T(r.date) <= 10)
      .sort((a, b) => Math.abs(T(basis) - T(a.date) - 7) - Math.abs(T(basis) - T(b.date) - 7))[0] || null;
    const ITEMS = [["nq_hf", "헤지펀드 · 나스닥100 선물"], ["spx_hf", "헤지펀드 · S&P500 선물"], ["spx_am", "자산운용사 · S&P500 선물"], ["nq_am", "자산운용사 · 나스닥100 선물"]];
    const cards = ITEMS.map(([k, name]) => {
      const vals = W.map((r) => num(r[k])).filter((v) => v != null);
      if (!vals.length) return "";
      const v = vals[vals.length - 1];
      const sorted = vals.slice().sort((a, b) => a - b);
      const pct = Math.round((sorted.filter((x) => x <= v).length / sorted.length) * 100);
      const med = sorted[Math.floor(sorted.length / 2)];
      const lo = sorted[0], hi = sorted[sorted.length - 1], x = (t) => (hi === lo ? 50 : ((t - lo) / (hi - lo)) * 100);
      const pr = weekAgo(k), ch = pr ? v - num(pr[k]) : null;
      const pts = vals.map((t, i) => `${((i / Math.max(1, vals.length - 1)) * 100).toFixed(1)},${(30 - (x(t) / 100) * 28 - 1).toFixed(1)}`).join(" ");
      const tone = pct >= 90 ? "po-hi" : pct <= 10 ? "po-lo" : "";
      const ctr = (t) => (t < 0 ? `${f0.format(-t)}계약 순매도` : `${f0.format(t)}계약 순매수`);
      return `<article class="po-cf ${tone}"><h3>${esc(name)}</h3>
        <div class="po-cf-v">${ctr(v)}</div>
        <div class="po-cf-pct"><b>지난 3년 중 ${pct}% 위치</b>${ch != null ? `<span>한 주 ${ch >= 0 ? "+" : "−"}${f0.format(Math.abs(ch))}계약</span>` : ""}</div>
        <div class="po-pbar"><i style="left:${x(med)}%" class="po-pmed"></i><i style="left:${x(v)}%" class="po-pnow"></i></div>
        <div class="po-pax"><span>3년 최저</span><span>중간값 ${f0.format(Math.round(med))}</span><span>최고</span></div>
        <svg class="po-spark" viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true"><line x1="0" x2="100" y1="${(30 - (x(med) / 100) * 28 - 1).toFixed(1)}" y2="${(30 - (x(med) / 100) * 28 - 1).toFixed(1)}" class="po-sp-med"/><polyline points="${pts}" class="po-sp-l"/></svg>
      </article>`;
    }).join("");
    const ty = last.ty_hf != null ? `<p class="po-foot">10년물 국채 선물: 헤지펀드 ${f0.format(last.ty_hf)}계약, 자산운용사 ${f0.format(last.ty_am)}계약(${esc(md(last.cftc_date))} 기준).</p>` : "";
    const first = H.length ? `${dt(H[0].date).getFullYear()}년 ${md(H[0].date)}` : "";
    return sec("po-sec-cftc", "선물 포지션 3년 비교", `미국 선물 감독 기관(CFTC) 자료 · ${basis ? esc(mdw(basis)) + " 기준" : ""} · 3년 이력 ${esc(first)}부터 ${W.length}주`,
      `<p class="po-note">막대의 진한 점은 현재 포지션이고, 흐린 선은 3년 중간값입니다. 지난 3년 주간 기록에서 상위 10%에 들면 평소보다 훨씬 많이 사 둔 상태, 하위 10%에 들면 훨씬 많이 판 상태로 봅니다. 헤지펀드는 평소에도 S&amp;P500 선물을 순매도하기 때문에, 순매도만으로 하락에 베팅했다고 보지 않습니다.</p><div class="po-cfs">${cards}</div>${ty}`);
  }

  // ---------- 9. 해설 ----------
  function article() {
    const A = ds("article");
    const lead = (A.find((r) => r.part === "lead") || {}).text;
    const S = A.filter((r) => r.part === "section");
    return sec("po-sec-story", "해설: 이번 주 수급과 앞으로의 전망", `소제목을 누르면 본문이 펼쳐집니다${spx().ref.price != null ? ` · 지수와 등락률은 ${esc(md(spx().ref.date))} 종가 기준` : ""}`,
      `${lead ? `<p class="po-lead">${esc(lead)}</p>` : ""}<div class="po-story">${S.map((r, i) => more(esc(r.title), paras(r.text), i === 0)).join("")}</div>${terms("story")}`);
  }

  // ---------- 한국 투자자의 미국 주식 순매수: 바깥 사이트 링크만(2026-12-31 사용자 결정) ----------
  // 원자료인 세이브로는 해외 IP를 막아 깃허브에서 못 받고, 불마켓사이트 숫자는 허락 없이 옮겨 실을 수 없어 링크로 둔다.
  // 표의 숫자는 머니투데이 '서학픽'에 실린 월말 무렵 한 주 순매수 상위 10개(2024-01~2026-11, 35주)를 기사 난 날 종가에 샀다고 보고
  // SPY와 비교해 한 번 계산한 고정값이다(야후 수정종가, 중앙값). 자동으로 갱신되지 않는다.
  const KR_AFTER = [["빅테크 7개", "+0.7", "+2.0", "57%"], ["그 밖의 개별주", "+25.4", "-8.5", "39%"], ["상승 레버리지 ETF", "+7.7", "+13.4", "58%"], ["인버스 ETF(11건)", "-21.7", "-50.3", "9%"]];
  const krBuy = () => sec("po-sec-kr", "한국 투자자가 많이 산 미국 주식", "",
    `<p class="po-link-p">한국 투자자가 많이 사고판 미국 주식을 하루치와 최근 5거래일 합계로 볼 수 있습니다. 불마켓사이트가 예탁결제원 세이브로 자료를 매일 아침 정리해 올립니다.</p>
    <a class="po-link" href="https://www.bullmarketsite.com/seohak-net-buying/" target="_blank" rel="noopener" aria-label="순매수 순위 보기, 새 창에서 열림">순매수 순위 보기 <span aria-hidden="true">↗</span></a>
    <div class="po-kr-g"><div><h3>이 순위의 의미</h3>
      <p>한국 투자자가 최근 며칠 동안 어떤 미국 주식을 집중적으로 샀는지 보여 줍니다. 앞으로 오를 종목을 골라 주는 순위는 아닙니다.</p>
      <p>빅테크가 아닌 개별주는 이미 크게 오른 뒤에 추격 매수하는 경우가 많았고, 여섯 달쯤 지나면 S&amp;P500보다 덜 오른 종목이 더 많았습니다. 반대로 상승 레버리지 ETF는 주가가 떨어진 주에 저가 매수하는 경우가 많았습니다.</p>
    </div><div><h3>이렇게 씁니다</h3>
      <ol class="po-kr-ol">
        <li>빅테크, 그 밖의 개별주, 레버리지 ETF, 인버스 ETF로 나눠서 봅니다. 종류에 따라 그 뒤 주가가 많이 달랐습니다.</li>
        <li>처음 보는 개별주가 상위에 올라오면 차트부터 확인합니다. 석 달 사이에 이미 급등했다면 추격 매수는 피하고, 들고 있는 종목이라면 손절가부터 정해 둡니다.</li>
        <li>하루치 순위는 실적 발표나 뉴스 하나로도 크게 바뀝니다. 최근 5거래일 합계에도 올라 있는지 같이 봅니다.</li>
        <li>날짜는 결제일 기준이어서 실제로 사고판 날보다 이틀쯤 늦습니다.</li>
        <li>순위에 올랐다는 이유만으로 사거나 팔지는 않습니다.</li>
      </ol></div></div>
    ${more("많이 산 뒤 주가는 어떻게 됐나", `<p>2024년 1월부터 2026년 11월까지 매달 월말 무렵 한 주의 순매수 상위 10개를 모아, 순위 기사가 나온 날 종가에 샀다고 보고 S&amp;P500 ETF와 비교했습니다. 숫자는 S&amp;P500보다 얼마나 더 올랐는지를 %포인트로 적은 중앙값입니다.</p>
      <div class="po-tw"><table class="po-t po-kr-t"><thead><tr><th>종류</th><th>사기 전<br>60거래일</th><th>산 뒤<br>120거래일</th><th>S&amp;P500을<br>이긴 비율</th></tr></thead><tbody>${KR_AFTER.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join("")}</tr>`).join("")}</tbody></table></div>
      <p>빅테크가 아닌 개별주는 열에 여섯 가까이가 60거래일 안에 고점보다 30% 넘게 떨어졌습니다. 몇 배씩 오른 종목도 있어서 평균만 보면 성적이 좋아 보입니다.</p>
      <p>상승 레버리지 ETF의 성적이 좋았던 데는 이 기간이 대체로 상승장이었던 덕이 큽니다. 한국 투자자가 사지 않은 급등주와는 비교하지 않았기 때문에, 한국 투자자가 많이 사서 주가가 떨어졌다고 볼 수는 없습니다.</p>
      <p><small>순위는 <a href="https://www.mt.co.kr/world/2025/11/03/2025110312511137016" target="_blank" rel="noopener">머니투데이 서학픽</a> 기사, 주가는 야후 파이낸스에서 가져왔습니다. 2026년 12월 31일에 한 번 계산한 결과이고 자동으로 갱신하지 않습니다.</small></p>`)}`, "po-card");

  // ---------- 10. 일정 · 주의 · 참고 ----------
  function calendar() {
    const C = ds("calendar");
    if (!C.length) return "";
    return sec("po-sec-next", "다음에 볼 것", "확인할 일정과 지표", `<ul class="po-cal">${C.map((r) => `<li><div class="po-cal-w">${esc(r.when)}</div><div><b>${esc(r.what)}</b>${r.why ? `<p>${esc(r.why)}</p>` : ""}</div></li>`).join("")}</ul>`, "po-card");
  }
  function notes() {
    const N = ds("notes");
    if (!N.length) return "";
    return `<section class="po-notes" id="po-sec-notes"><h2>⚠️ 자료를 볼 때 주의할 점 ${N.length}가지</h2>${N.map((n) => more(esc(n.title), `<p>${esc(n.text)}</p>`)).join("")}</section>`;
  }
  function refs() {
    const G = ds("glossary"), SRC = ds("sources"), w = ds("weekly"), M = ds("fms_monthly");
    const last = w[w.length - 1] || {}, lm = M[M.length - 1] || {};
    const cftcDate = [last.cftc_date, ...ds("cftc_history").map((r) => r.date)].filter(Boolean).sort().pop();
    const sched = `<div class="po-tw"><table class="po-t"><thead><tr><th>자료</th><th>발표</th><th>현재 반영된 자료</th></tr></thead><tbody>
      <tr><td>CTA 추정(은행)</td><td>은행이 수시로 내며, 기사로 알려질 때 반영</td><td>${last.cta_src_date ? esc(md(last.cta_src_date)) + " 무렵 계산" : "—"}</td></tr>
      <tr><td>CFTC 선물 자료</td><td>매주 수·금요일 오후(한국 목·토요일 새벽), 각각 월·수요일 기준</td><td>${cftcDate ? esc(md(cftcDate)) + " 기준" : "—"}</td></tr>
      <tr><td>BofA 펀드매니저 설문</td><td>한 달에 한 번, 보통 중순 화요일</td><td>${lm.month ? esc(ym(lm.month)) + " 설문" : "—"}</td></tr>
      <tr><td>AAII 개인투자자 설문</td><td>매주 목요일</td><td>${last.aaii_bear != null ? "약세 응답 " + f1.format(last.aaii_bear) + "%" : "—"}</td></tr>
      <tr><td>지수 종가</td><td>매 거래일</td><td>${spx().now.price != null ? esc(md(spx().now.date)) + " 종가" : "—"}</td></tr></tbody></table></div>`;
    const rules = `<dl class="po-dl">
      <dt>이 탭에서 보는 것</dt><dd>다른 탭에서는 주가의 움직임을, 이 탭에서는 누가 주식을 얼마나 들고 있고 누가 더 사거나 팔 수 있는지를 봅니다. 주가가 똑같이 내려도 주식을 많이 들고 있는 투자자가 많으면 하락이 길어지고, 이미 팔 만큼 팔았다면 금방 멈추는 경우가 많습니다.</dd>
      <dt>팔고 있음, 사고 있음</dt><dd>은행이 추정한 CTA의 다음 1주 매매가 매도면 '팔고 있음', 매수면 '사고 있음'입니다. 은행 추정이 엇갈리면 더 최근 추정을 씁니다.</dd>
      <dt>더 팔 수 있음</dt><dd>선물 순매수가 지난 3년 중 90% 위치를 넘거나, 새 설문에서 펀드매니저 현금 비중이 4.0% 이하면 이렇게 판정합니다.</dd>
      <dt>더 살 수 있음</dt><dd>헤지펀드 순 레버리지가 최근 몇 년 중 낮은 수준이거나, 개인투자자 설문(AAII)의 약세 응답이 장기 평균보다 10%p 넘게 높으면 이렇게 판정합니다. 선물 순매수가 3년 중 10% 위치에 못 미치거나, 새 설문에서 현금 비중이 5% 이상일 때도 마찬가지입니다.</dd>
      <dt>평소 수준, 판정 안 함</dt><dd>위 조건에 해당하지 않으면 '평소 수준'입니다. 펀드매니저 설문은 발표 후 14일이 지나면 판정하지 않습니다.</dd>
      <dt>참고</dt><dd>보고서 숫자를 위 기준에 맞춰 판정했으며, 매매 권유가 아닙니다.</dd></dl>`;
    const gl = `<dl class="po-dl">${G.map((x) => `<dt>${esc(x.term)}</dt><dd>${esc(x.def)}</dd>`).join("")}</dl>`;
    const src = `<ol class="po-src">${SRC.map((s) => `<li>${s.url ? `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.label)}</a>` : esc(s.label)}${s.date ? ` <small>${esc(s.date)}</small>` : ""}</li>`).join("")}</ol>`;
    return `<section class="po-sec po-refs" id="po-sec-refs"><div class="po-sh"><h2>참고</h2></div>
      ${more("자료가 나오는 날", sched)}${more("판정 기준", rules)}${more(`용어 풀이 전체(${G.length}개)`, gl)}${more(`출처(${SRC.length}건)`, src)}</section>`;
  }

  function render() {
    const el = host();
    el.innerHTML = `<div id="po">
      ${hero()}
      <div class="po-g2">${verdict()}${ladder()}</div>
      ${krBuy()}
      ${notes()}
      ${parts()}
      <div class="po-g2">${flows()}${weekly()}</div>
      ${fms()}
      ${cftc()}
      ${article()}
      ${calendar()}
      ${refs()}
    </div>`;
  }

  async function show() {
    const el = host();
    if (!st.built) {
      if (!st.loading) st.loading = fetch("data/positioning.json?v=" + Date.now(), { cache: "no-store" }).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); });
      // 종가 파일은 없어도 된다. 못 받으면 보고서 때 종가로 그린다.
      const close = fetch("data/spx_close.json?v=" + Date.now(), { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
      try { st.data = await st.loading; st.close = await close; }
      catch (e) { st.loading = null; el.innerHTML = '<div id="po"><p class="po-fail">포지셔닝 자료를 불러오지 못했습니다. 잠시 뒤 새로고침해 주십시오.</p></div>'; return; }
      try { render(); } catch (e) { console.error("positioning", e); el.innerHTML = '<div id="po"><p class="po-fail">화면을 그리지 못했습니다.</p></div>'; return; }
      st.built = true;
    }
  }
  window.__positioning = { show };
})();
