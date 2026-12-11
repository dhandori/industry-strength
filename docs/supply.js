/* 한국 수급(외국인·기관·개인 순매수) — 산업 강도 탭에 붙는 보조 정보 (2026-10-26)
   자료: data/KR_supply.json (scripts/supply_kr.py, 네이버 투자자별 매매동향 · 순매수 수량 × 종가 추정)
   판정은 여기서 최신 종합 강도와 합쳐 계산한다. 미국은 투자자별 매매가 공개되지 않아 보여 주지 않는다. */
(() => {
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const st = { data: null, loading: null, stamp: Date.now() };

  // 억 원 단위 숫자 → "+1,234억" / "-2.3조"
  const won = (v) => {
    if (v == null) return "–";
    const s = v > 0 ? "+" : v < 0 ? "-" : "", a = Math.abs(v);
    return s + (a >= 10000 ? (a / 10000).toFixed(a >= 100000 ? 0 : 1) + "조" : Math.round(a).toLocaleString("ko-KR") + "억");
  };
  const pct = (v, d = 2) => v == null ? "–" : (v > 0 ? "+" : "") + v.toFixed(d) + "%";
  const cls = (v) => v == null ? "" : v > 0 ? "up" : v < 0 ? "down" : "";
  const md = (d) => d ? `${+d.slice(5, 7)}/${+d.slice(8, 10)}` : "–";

  // 가격(종합 강도) × 수급(산업끼리 비교한 20일 수급 강도) 판정 4칸
  const J = {
    dong: { t: "동행 상승", e: "🔥", tag: "수급 동행", c: "up", help: "가격이 강하고(종합 강도 60점 이상이면서 상승 추세나 상승 전환 시도), 외국인·기관 20일 수급 강도도 산업 가운데 상위 30%에 듭니다. 추세추종으로는 이 모양이 가장 좋습니다." },
    itl: { t: "수급 이탈", e: "⚠️", tag: "수급 이탈", c: "warn", help: "가격은 강한데(종합 강도 60점 이상이면서 상승 추세나 상승 전환 시도) 외국인·기관은 20일 동안 팔고 있고, 20일 수급 강도가 산업 가운데 하위 30%입니다. 개인 매수만으로 버티면 오름세가 힘을 잃기 쉽습니다." },
    mae: { t: "매집 의심", e: "👀", tag: "매집 의심", c: "watch", help: "가격은 약한데(종합 강도 40점 이하이거나 하락 추세) 외국인·기관이 꾸준히 사고 있습니다. 20일 수급 강도가 산업 가운데 상위 30%이면서 최근 5일도 순매수했거나, 5일 이상 연속으로 순매수했습니다. 아직 매수 신호는 아니니 가격이 돌아서는지 지켜보는 편이 낫습니다." },
    yak: { t: "동반 약세", e: "❄️", tag: null, c: "down", help: "가격도 약하고(종합 강도 40점 이하이거나 하락 추세) 외국인·기관도 팔고 있어서(20일 수급 강도 산업 하위 30%) 피하는 편이 낫습니다." },
  };
  function judge(i) {
    const s = i.sup;
    if (!s || s.pct20 == null || i.score == null) return null;
    // 가격 강함: 점수만 높은 게 아니라 실제로 오르는 중(상승 추세·상승 전환 시도)이어야 한다.
    const rising = i.stage === "상승 추세" || i.stage === "상승 전환 시도";
    const strong = i.score >= 60 && rising, weak = !strong && (i.score <= 40 || i.stage === "하락 추세");
    const fin = s.rk20 >= 70 && s.pct20 > 0, fout = s.rk20 <= 30 && s.pct20 < 0;
    if (strong && fin) return "dong";
    if (strong && fout) return "itl";
    if (weak && ((fin && (s.pct5 ?? 0) > 0) || (s.run ?? 0) >= 5)) return "mae";
    if (weak && fout) return "yak";
    return null;
  }
  const chip = (k, small) => k ? `<span class="sup-j ${J[k].c}${small ? " sm" : ""}" title="${esc(J[k].help)}">${J[k].e} ${J[k].t}</span>` : "";
  const streak = (n, who) => !n || Math.abs(n) < 2 ? "" : `<span class="sup-run ${n > 0 ? "up" : "down"}">${who} ${Math.abs(n)}일째 ${n > 0 ? "매수" : "매도"}</span>`;

  async function get() {
    if (st.data) return st.data;
    if (!st.loading) st.loading = fetch(`data/KR_supply.json?v=${st.stamp}`, { cache: "no-store" }).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); });
    try { st.data = await st.loading; } finally { st.loading = null; }
    return st.data;
  }

  // 산업·종목에 수급을 붙이고 신호 꼬리표를 단다. 한국에서만.
  async function attach(d) {
    if (!d || d.market !== "KR" || d._sup) return;
    let S;
    try { S = await get(); } catch (e) { return; }
    if (!S || !S.industries) return;
    for (const i of d.items) {
      i.sup = S.industries[i.id] || null;
      i.sup20 = i.sup ? i.sup.pct20 : null;
      i.supJ = judge(i);
      const tag = i.supJ && J[i.supJ].tag;
      if (tag && !i.tags.includes(tag)) i.tags.push(tag);
      for (const m of i.members || []) m.sup = S.stocks[m.code] || null;
    }
    const ranked = d.items.filter((i) => i.sup20 != null).sort((a, b) => b.sup20 - a.sup20);
    ranked.forEach((i, k) => { i.supRank = k + 1; });
    d._supN = ranked.length;
    d._sup = S;
  }

  // ---------- 세부 산업 순위표의 '수급' 칸
  function tip(i) {
    const s = i.sup;
    if (!s) return "수급 자료 없음";
    return `20일 수급 강도 ${pct(s.pct20)} (산업 중 ${i.supRank ?? "–"}위) · 5일 ${pct(s.pct5)} · 20일 외국인 ${won(s.f20)}, 기관 ${won(s.i20)}, 개인 ${won(s.p20)} · 20일 동안 산 종목 ${s.buy20 ?? "–"}%`;
  }
  function cell(i) {
    const s = i.sup;
    if (!s || s.pct20 == null) return `<span class="rsub">–</span>`;
    return `<div class="sup-cell" title="${esc(tip(i))}"><b class="ret ${cls(s.pct20)}">${pct(s.pct20)}</b><span class="rsub">사는 종목 ${s.buy20 ?? "–"}%</span>${chip(i.supJ, true)}</div>`;
  }
  function card(i) {
    const s = i.sup;
    if (!s || s.pct20 == null) return "";
    return `<div class="rc5"><em>수급 20일</em><b class="ret ${cls(s.pct20)}">${pct(s.pct20)}</b><span class="rc-dist">외국인 <b class="ret ${cls(s.f20)}">${won(s.f20)}</b>, 기관 <b class="ret ${cls(s.i20)}">${won(s.i20)}</b>, 사는 종목 ${s.buy20 ?? "–"}%</span>${chip(i.supJ, true)}</div>`;
  }

  // ---------- 종목 칸 (RS 강한 종목 표, 상세 창 구성 종목 표)
  function stockCell(m) {
    const s = m.sup;
    if (!s || s.pct20 == null) return `<span class="rsub">–</span>`;
    return `<div class="sup-cell" title="20일 외국인 ${won(s.f20)}, 기관 ${won(s.i20)} · 시가총액 대비 ${pct(s.pct20)}${s.blk && s.blk.length ? " · 대량 블록거래일은 강도 계산에서 뺐습니다" : ""}"><b class="ret ${cls(s.pct20)}">${pct(s.pct20)}</b>${streak(s.fs, "외") || streak(s.is, "기")}</div>`;
  }
  const memberHead = () => `<th class="num" title="외국인 최근 5거래일 순매수(억 원, 추정)">외국인 5일</th><th class="num" title="기관 최근 5거래일 순매수(억 원, 추정)">기관 5일</th>`;
  function memberCols(m) {
    const s = m.sup;
    if (!s) return `<td class="num"><span class="rsub">–</span></td><td class="num"><span class="rsub">–</span></td>`;
    const one = (v, run, who) => `<td class="num"><span class="ret ${cls(v)}">${won(v)}</span>${streak(run, who)}</td>`;
    return one(s.f5, s.fs, "") + one(s.i5, s.is, "");
  }
  const blockMark = (m) => m.sup && m.sup.blk && m.sup.blk.length ? `<span class="sup-blk" title="${m.sup.blk.map(md).join(", ")}에 기타법인과 대량으로 주고받은 거래(블록딜·지분 이동)가 있었습니다. 장내에서 사 모은 물량이 아니라서 수급 강도 계산에서는 그날을 뺐습니다.">⚑ 블록거래</span>` : "";

  // ---------- 오늘의 신호에 붙는 줄
  const signalRow = () => ({ title: "수급 신호", groups: [
    { t: "수급 동행", c: "var(--up)", help: J.dong.help },
    { t: "매집 의심", c: "var(--accent)", help: J.mae.help },
    { t: "수급 이탈", c: "var(--down)", help: J.itl.help },
  ] });

  // ---------- 상세 창
  function drawer(it, d) {
    const box = document.getElementById("dSupply");
    if (!box) return;
    const s = it.sup, S = d._sup;
    box.hidden = !(d.market === "KR" && s);
    if (box.hidden) return;
    const row = (name, k, extra = "") => `<tr${extra}><td><b>${name}</b></td>${["1", "5", "20", "60"].map((n) => {
      const v = k === "fi" ? (s["f" + n] == null || s["i" + n] == null ? null : s["f" + n] + s["i" + n]) : s[k + n];
      return `<td class="num"><span class="ret ${cls(v)}">${won(v)}</span></td>`;
    }).join("")}</tr>`;
    const j = it.supJ;
    const runTxt = s.run ? `외국인과 기관을 합쳐 <b>${Math.abs(s.run) >= 2 ? Math.abs(s.run) + "일 연속" : "최근 1일"} ${s.run > 0 ? "순매수" : "순매도"}</b>했습니다` : "";
    const nBuy = s.buy20 == null ? "–" : Math.round(s.buy20 * s.n / 100);
    const blk = (it.members || []).filter((m) => m.sup && m.sup.blk && m.sup.blk.length);
    document.getElementById("dSupHead").innerHTML = `
      <div class="sup-verdict ${j ? J[j].c : ""}">
        <div class="sv-l">${j ? `<b>${J[j].e} ${J[j].t}</b><span>${esc(J[j].help)}</span>` : `<b>뚜렷한 판정 없음</b><span>가격과 수급 중 하나가 중간 수준이라, 아래 숫자와 그래프로 흐름만 확인합니다.</span>`}</div>
        <div class="sv-r">
          <div><em>수급 강도 20일</em><b class="ret ${cls(s.pct20)}">${pct(s.pct20)}</b><small>산업 ${d._supN ?? "–"}개 중 ${it.supRank ?? "–"}위</small></div>
          <div><em>수급 강도 5일</em><b class="ret ${cls(s.pct5)}">${pct(s.pct5)}</b><small>최근 흐름</small></div>
          <div><em>20일 동안 산 종목</em><b>${nBuy} / ${s.n}</b><small>외국인+기관 순매수 종목</small></div>
        </div>
      </div>
      ${runTxt ? `<p class="sup-line">${runTxt}.</p>` : ""}`;
    document.getElementById("dSupTable").innerHTML = `<table class="mem-table sup-table"><thead><tr><th>투자자</th><th class="num">${md(S.basis_date)} 하루</th><th class="num">5일</th><th class="num">20일</th><th class="num">60일</th></tr></thead><tbody>
      ${row("외국인", "f")}${row("기관", "i")}${row("외국인+기관", "fi", ' class="sum"')}${row("개인", "p")}</tbody></table>`;
    document.getElementById("dSupNote").innerHTML = `단위는 억 원이고, 구성 종목을 합친 값입니다. 네이버 순매수 수량에 그날 종가를 곱한 추정치라 실제 금액과 몇 % 다를 수 있습니다. 기준일 ${esc(S.basis_date)}.`
      + (blk.length ? ` <b>⚑ 블록거래</b>: ${blk.map((m) => `${esc(m.name)} ${m.sup.blk.map(md).join(", ")}`).join(" / ")}. 기타법인과 대량으로 주고받은 날이라 합계에는 들어 있지만 수급 강도 계산에서는 뺐습니다.` : "");
    document.getElementById("dSupChart").innerHTML = `<p class="rsub">그래프 준비 중…</p>`;
  }

  // 위: 바구니 지수 + 50일선 / 아래: 외국인·기관·개인 누적 순매수. 날짜축을 같이 쓴다.
  function chart(it, d, series) {
    const el = document.getElementById("dSupChart");
    const S = d._sup, s = it.sup;
    if (!el || !S || !s || !s.daily) return;
    const dates = S.dates, n = dates.length;
    if (n < 10) { el.innerHTML = `<p class="rsub">기록이 ${n}거래일뿐이라 그래프는 조금 더 쌓인 뒤에 보여 드립니다.</p>`; return; }
    const ix = series ? new Map(series.dates.map((t, k) => [t, k])) : new Map();
    const sc = series && series.items[it.id];
    const px = dates.map((t) => { const k = ix.get(t); return sc && k != null ? sc.close[k] : null; });
    const pma = dates.map((t) => { const k = ix.get(t); return sc && k != null ? sc.ma50[k] : null; });
    const cum = (a) => { let c = 0; return a.map((v) => (c += v || 0)); };
    const F = cum(s.daily.f), I = cum(s.daily.i), P = cum(s.daily.p);
    const small = innerWidth < 640;
    const W = small ? 360 : 640, L = small ? 46 : 56, R = 10, T1 = 8, H1 = small ? 96 : 110, GAP = 26, H2 = small ? 130 : 150, B = 24;
    const T2 = T1 + H1 + GAP, H = T2 + H2 + B;
    const x = (k) => L + (W - L - R) * k / (n - 1);
    const rng = (arrs, padR = 0.08) => { const v = arrs.flat().filter((z) => z != null); let lo = Math.min(...v), hi = Math.max(...v); const p = (hi - lo) * padR || Math.abs(hi) * 0.05 || 1; return [lo - p, hi + p]; };
    const [plo, phi] = rng([px, pma]);
    const [clo0, chi0] = rng([F, I, P]);
    const clo = Math.min(clo0, 0), chi = Math.max(chi0, 0);
    const yP = (v) => T1 + H1 * (1 - (v - plo) / (phi - plo));
    const yC = (v) => T2 + H2 * (1 - (v - clo) / (chi - clo));
    const path = (arr, y) => { let p = "", pen = false; arr.forEach((v, k) => { if (v == null) { pen = false; return; } p += (pen ? "L" : "M") + x(k).toFixed(1) + "," + y(v).toFixed(1); pen = true; }); return p; };
    let g = "";
    for (let k = 0; k <= 3; k++) {
      const v = plo + (phi - plo) * k / 3, yy = yP(v).toFixed(1);
      g += `<line x1="${L}" x2="${W - R}" y1="${yy}" y2="${yy}" stroke="var(--grid)"/><text x="${L - 6}" y="${+yy + 3.5}" text-anchor="end" font-size="12" fill="var(--muted)">${v.toFixed(0)}</text>`;
    }
    // 아래 칸 눈금은 0을 지나는 깔끔한 숫자(100억, 500억, 1,000억 …)로
    const raw = (chi - clo) / 4, mag = Math.pow(10, Math.floor(Math.log10(raw || 1)));
    const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((v) => v >= raw) || raw;
    for (let v = Math.ceil(clo / step) * step; v <= chi + 1e-9; v += step) {
      const yy = yC(v).toFixed(1);
      g += `<line x1="${L}" x2="${W - R}" y1="${yy}" y2="${yy}" stroke="var(--grid)"/><text x="${L - 6}" y="${+yy + 3.5}" text-anchor="end" font-size="12" fill="var(--muted)">${Math.abs(v) < step / 1e6 ? "0" : won(v).replace("+", "")}</text>`;
    }
    let xt = "", lastM = "";
    dates.forEach((t, k) => {
      const m = t.slice(0, 7);
      if (m !== lastM && lastM) { const xx = x(k).toFixed(1); xt += `<line x1="${xx}" x2="${xx}" y1="${T1}" y2="${T2 + H2}" stroke="var(--grid)" stroke-dasharray="2 3"/><text x="${xx}" y="${H - 7}" text-anchor="middle" font-size="12" fill="var(--muted)">${+t.slice(5, 7)}월</text>`; }
      lastM = m;
    });
    const zero = yC(0).toFixed(1);
    const C = { f: "var(--sup-f)", i: "var(--sup-i)", p: "var(--sup-p)" };
    el.innerHTML = `<div class="chart-legend sup-lg" id="supLg"></div>
      <svg viewBox="0 0 ${W} ${H}" class="sup-svg" role="img" aria-label="${esc(it.name)} 바구니 지수와 투자자별 누적 순매수">
        ${g}${xt}
        <text x="${L}" y="${T1 + 10}" font-size="12" fill="var(--ink-2)" font-weight="700" dx="4">바구니 지수</text>
        <text x="${L}" y="${T2 + 10}" font-size="12" fill="var(--ink-2)" font-weight="700" dx="4">누적 순매수 (${md(dates[0])}부터)</text>
        <line x1="${L}" x2="${W - R}" y1="${zero}" y2="${zero}" stroke="var(--muted)" stroke-width="1"/>
        <line x1="${L}" x2="${L}" y1="${T1}" y2="${T1 + H1}" stroke="var(--muted)"/><line x1="${L}" x2="${L}" y1="${T2}" y2="${T2 + H2}" stroke="var(--muted)"/>
        <line x1="${L}" x2="${W - R}" y1="${T2 + H2}" y2="${T2 + H2}" stroke="var(--muted)"/>
        <path d="${path(pma, yP)}" fill="none" stroke="var(--ma50)" stroke-width="1.4" stroke-dasharray="5 3"/>
        <path d="${path(px, yP)}" fill="none" stroke="var(--price)" stroke-width="1.8"/>
        <path d="${path(P, yC)}" fill="none" stroke="${C.p}" stroke-width="1.5" stroke-dasharray="4 3"/>
        <path d="${path(I, yC)}" fill="none" stroke="${C.i}" stroke-width="2"/>
        <path d="${path(F, yC)}" fill="none" stroke="${C.f}" stroke-width="2"/>
        <line id="supCur" x1="0" x2="0" y1="${T1}" y2="${T2 + H2}" stroke="var(--ink-2)" stroke-width="1" opacity="0"/>
        <rect x="${L}" y="${T1}" width="${W - L - R}" height="${T2 + H2 - T1}" fill="transparent" id="supHit"/>
      </svg>`;
    const lg = el.querySelector("#supLg"), cur = el.querySelector("#supCur"), svg = el.querySelector("svg");
    const draw = (k) => {
      lg.innerHTML = `<span class="sup-date">${k == null ? "최근" : window.__ct ? __ct.full(dates[k]) : md(dates[k])}</span>`
        + `<span><i style="background:var(--price)"></i>지수 <b class="tnum">${(k == null ? px.filter((v) => v != null).at(-1) : px[k])?.toFixed(1) ?? "–"}</b></span>`
        + `<span><i style="background:var(--ma50)"></i>50일선</span>`
        + [["외국인", F, C.f], ["기관", I, C.i], ["개인", P, C.p]].map(([nm, a, c]) => `<span><i style="background:${c}"></i>${nm} <b class="tnum ret ${cls(a[k ?? n - 1])}">${won(a[k ?? n - 1])}</b></span>`).join("");
    };
    draw(null);
    const move = (e) => {
      const r = svg.getBoundingClientRect(), vx = (e.clientX - r.left) / r.width * W;
      const k = Math.max(0, Math.min(n - 1, Math.round((vx - L) / (W - L - R) * (n - 1))));
      cur.setAttribute("x1", x(k)); cur.setAttribute("x2", x(k)); cur.setAttribute("opacity", ".5"); draw(k);
    };
    const hit = el.querySelector("#supHit");
    hit.addEventListener("pointermove", move);
    hit.addEventListener("pointerdown", move);
    hit.addEventListener("pointerleave", () => { cur.setAttribute("opacity", "0"); draw(null); });
  }

  const tableNote = (d) => d && d._sup ? ` <b>수급</b> 칸의 큰 숫자는 최근 20거래일 외국인+기관 순매수가 시가총액의 몇 %인지(구성 종목 평균) 나타내고, 작은 글씨는 구성 종목 가운데 그 기간에 외국인+기관이 순매수한 종목의 비율입니다. 🔥⚠️👀❄️ 판정은 '읽는 법'의 수급 설명에 나와 있습니다. 수급 기준일 ${esc(d._sup.basis_date)}.` : "";

  // ---------- 외국인·기관 보유 변화 상위 (2026-11-06 사용자: 금액보다 시총 대비·보유비중)
  // 둘 다 시총 대비 순매수(%)로 줄 세우고, 외국인은 보유비중과 그 변화를 옆에 둔다(장외 이동이면 둘이 어긋나 ⚑ 표시).
  const fr = { who: "foreign", mkt: "KOSPI", n: "1" };
  const PERIOD = { "1": "하루", "5": "5일", "20": "20일" };
  const sgn2 = (v, d = 2) => v == null ? "–" : (v > 0 ? "+" : "") + v.toFixed(d);
  function renderForeign(d) {
    const card = document.getElementById("frgnCard");
    if (!card) return;
    const R = d && d.market === "KR" && d._sup && d._sup.rank;
    card.hidden = !(R && R.markets);
    if (card.hidden) return;
    const blk = (R.markets[fr.mkt] || {})[fr.n];
    const btns = (key, opts) => `<div class="seg" role="group">${opts.map(([v, t]) => `<button type="button" data-fr="${key}" data-v="${v}" aria-pressed="${fr[key] === v}">${t}</button>`).join("")}</div>`;
    document.getElementById("frCtrl").innerHTML =
      btns("who", [["foreign", "외국인"], ["inst", "기관"]]) + btns("mkt", [["KOSPI", "코스피"], ["KOSDAQ", "코스닥"]]) + btns("n", [["1", "하루"], ["5", "5일"], ["20", "20일"]]);
    const F = fr.who === "foreign";
    document.getElementById("frSub").textContent = blk ? `${md(blk.from)} 종가 → ${md(R.asof)} 종가 · 시총 대비 순매수 순` : "";
    if (!blk) { document.getElementById("frSum").innerHTML = ""; document.getElementById("frBody").innerHTML = `<p class="rsub">이 기간 자료는 아직 쌓이지 않았습니다.</p>`; return; }
    const sm = blk.summary, who = F ? "외국인" : "기관";
    const tot = F ? sm.f : sm.i, nb = F ? sm.fBuy : sm.iBuy, ns = F ? sm.fSell : sm.iSell;
    document.getElementById("frSum").innerHTML = `<div class="fr-total"><em>${who} ${fr.mkt === "KOSPI" ? "코스피" : "코스닥"} ${PERIOD[fr.n]} 순매수</em><b class="ret ${cls(tot)}">${won(tot)}</b></div>
      <div class="fr-counts">대상 ${sm.n}종목 중 <b class="ret up">순매수 ${nb}</b> · <b class="ret down">순매도 ${ns}</b><br><small>순위는 시총 ${R.minCap.toLocaleString("ko-KR")}억 원 이상 ${sm.ranked}종목만</small></div>`;
    const lists = F ? blk.foreign : blk.inst;
    const key = (r) => F ? r.fp : r.ip;
    const max = Math.max(1e-9, ...[...lists.buy, ...lists.sell].map((r) => Math.abs(key(r) ?? 0)));
    const one = (r, k, side) => {
      const v = key(r), w = Math.min(100, Math.abs(v ?? 0) / max * 100);
      const nm = `<button class="lnk sk-name" type="button" data-stock="${esc(r.code)}" data-sname="${esc(r.name)}" data-smarket="KR" title="${esc(r.name)} 종목 상세">${esc(r.name)}</button>`;
      const sub = [r.ind, r.mcap ? (r.mcap >= 10000 ? `시총 ${(r.mcap / 10000).toFixed(1)}조` : `시총 ${Math.round(r.mcap).toLocaleString("ko-KR")}억`) : ""].filter(Boolean).join(" · ");
      const holdTxt = F && r.hold != null ? `<span class="fr-hold">보유 <b>${r.hold.toFixed(1)}%</b><small class="ret ${cls(r.dh)}">${sgn2(r.dh)}%p${r.off ? ` <span class="fr-off" title="보유비중 변화가 거래소 순매수와 어긋납니다. 블록딜·지분 매각 같은 장외 이동이 있었을 수 있습니다.">⚑장외</span>` : ""}</small></span>` : `<span class="fr-hold"></span>`;
      return `<li class="fr-row"><span class="fr-rk">${k + 1}</span>
        <span class="fr-nm">${nm}${r.blk ? ` <span class="fr-blk" title="이 기간에 기타법인과 대량으로 주고받은 날(블록딜·지분 이동)이 있습니다. 순매수 금액에 그 거래가 섞여 있을 수 있습니다.">⚑블록</span>` : ""}<small>${esc(sub)}</small></span>
        <span class="fr-bar ${side}"><i style="width:${w.toFixed(1)}%"></i></span>
        <b class="fr-v ret ${cls(v)}">${sgn2(v)}%</b>
        ${holdTxt}
        <span class="fr-amt"><b class="ret ${cls(F ? r.f : r.i)}">${won(F ? r.f : r.i)}</b><small class="ret ${cls(r.chg)}">${pct(r.chg, 1)}</small></span></li>`;
    };
    const col = (title, arr, side) => `<div class="fr-col"><h3 class="fr-h ${side}">${title}</h3><ol class="fr-list">${arr.map((r, k) => one(r, k, side)).join("") || `<li class="rsub">없음</li>`}</ol></div>`;
    document.getElementById("frBody").innerHTML = col(`${who}이 시총 대비 많이 산 10`, lists.buy, "up") + col(`${who}이 시총 대비 많이 판 10`, lists.sell, "down");
    document.getElementById("frNote").innerHTML = F
      ? `큰 %는 기간 순매수를 시가총액으로 나눈 값(시총 대비 순매수)이라, 대형주라고 금액만으로 1등이 되지는 않습니다. 외국인이 산 주식 수를 전체 주식 수로 나누면 보유비중이 늘어난 만큼이 나오므로, 원래는 이 값이 보유비중 변화(옆 칸 %p)와 같아야 합니다. 그런데 블록딜·지분 매각 같은 장외 이동은 보유비중에만 잡혀서, 둘이 어긋나면 ⚑장외로 표시했습니다. 보유비중은 네이버 외국인 보유율입니다. 금액은 순매수 수량 × 그날 종가로 계산한 추정치(억 원)이고, 그 아래 작은 %는 같은 기간 주가 등락률입니다. 대상은 코스피 전체와 코스닥 시총 상위 300종목(보통주)입니다. 이름을 누르면 종목 상세가 열립니다.`
      : `기관은 보유비중이 공개되지 않아서 순매수 금액 ÷ 시가총액(%)으로 줄 세웠습니다. 금액은 순매수 수량 × 그날 종가로 계산한 추정치(억 원)이고, 그 아래 작은 %는 같은 기간 주가 등락률입니다. 대상은 코스피 전체와 코스닥 시총 상위 300종목(보통주)입니다.`;
  }
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-fr]");
    if (!b) return;
    fr[b.dataset.fr] = b.dataset.v;
    renderForeign(window.__supplyLast);
  });

  window.__supply = {
    attach, judge, cell, card, stockCell, memberHead, memberCols, blockMark, signalRow, drawer, chart, tableNote,
    renderForeign(d) { window.__supplyLast = d; renderForeign(d); },
    reload() { st.data = null; st.stamp = Date.now(); },
  };
})();
