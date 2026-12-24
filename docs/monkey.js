/* AI 시장 탭 '실험용 원숭이 값은 오르고 있나' 카드 (2026-12-24 사용자 요청: 누적으로 AI 탭에)
   데이터: docs/data/monkey_price.json — Claude 예약 '16 실험용 원숭이 단가 추적'(매월 21일 10:41 KST, wamo_claude_bot routines/16_monkey_price.md)이
   기사와 공시에서 확인한 값을 한 줄씩 더한다. 자동 수집이 아니고, 이미 있는 줄은 지우지 않아서 값이 계속 쌓인다.
   단위: tender.unit·quote.lo·hi 는 만 위안, joinn_gain·orders 는 억 위안.
   호가는 같은 매체끼리만 비교한다(매체마다 문의한 곳이 다름). 변화율과 '지금' 문장은 화면이 계산하고, 판정과 이유는 runs 를 옮겨 쓴다. */
(() => {
  const V = window.__aiviz;
  const $ = (s, el = document) => el.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const st = { data: null, loading: null };
  const COL = ["var(--cp-s2)", "var(--cp-s4)", "var(--cp-s3)", "var(--cp-s5)", "var(--cp-s7)", "var(--cp-s6)"], TC = "var(--cp-s1)";
  const T = (d) => Date.parse(d.length === 7 ? d + "-15" : d);                       // 달만 아는 값은 그달 가운데에 찍는다
  const ym = (d) => `${d.slice(0, 4)}년 ${+d.slice(5, 7)}월`;
  const n1 = (v) => (+v.toFixed(2)).toString();
  const rng = (q) => (q.lo === q.hi ? `${n1(q.lo)}만` : `${n1(q.lo)}만~${n1(q.hi)}만`);
  const mid = (q) => (q.lo + q.hi) / 2;
  const link = (u, t = "출처") => (/^https?:\/\//.test(u || "") ? ` <a href="${esc(u)}" target="_blank" rel="noopener">${t}</a>` : "");
  const pctCell = (v) => (v == null ? `<td class="num muted">–</td>` : Math.abs(v) < 0.5 ? `<td class="num">같음</td>` : `<td class="num ${v > 0 ? "up" : "down"}">${v > 0 ? "+" : ""}${v.toFixed(0)}%</td>`);
  const byT = (k) => (a, b) => T(a[k]) - T(b[k]);
  const tenders = (d) => (d.tender || []).filter((x) => x.unit != null).sort(byT("date"));
  const wins = (d) => tenders(d).filter((x) => x.kind === "낙찰");
  const quotes = (d) => (d.quote || []).filter((x) => x.lo != null && x.hi != null).sort(byT("month"));
  // 같은 매체가 낸 값 가운데 더 앞선 달의 가장 가까운 값
  const prevQ = (Q, q) => Q.filter((x) => x.outlet === q.outlet && x.month < q.month).at(-1);

  function chart(d, w) {
    const A = wins(d), B = tenders(d).filter((x) => x.kind !== "낙찰"), Q = quotes(d), outs = [...new Set(Q.map((q) => q.outlet))];
    const all = [...A, ...B].map((x) => T(x.date)).concat(Q.map((q) => T(q.month)));
    if (!all.length) return "<p class='none'>아직 자료가 없습니다.</p>";
    const DAY = 864e5, H = Math.round(Math.max(250, Math.min(330, w * 0.42))), P = { l: 40, r: 14, t: 18, b: 40 };
    const t0 = Math.min(...all) - 20 * DAY, t1 = Math.max(...all) + 25 * DAY;
    const hi = Math.max(...A.map((x) => x.unit), ...B.map((x) => x.unit), ...Q.map((q) => q.hi)), step = hi > 60 ? 20 : hi > 30 ? 10 : 5, top = Math.ceil(hi * 1.05 / step) * step;
    const X = (t) => P.l + (t - t0) / (t1 - t0) * (w - P.l - P.r), Y = (v) => P.t + (1 - v / top) * (H - P.t - P.b);
    let g = "", hit = "";
    for (let v = 0; v <= top; v += step) g += `<line class="ai-grid" x1="${P.l}" x2="${w - P.r}" y1="${Y(v)}" y2="${Y(v)}"/><text class="ai-tk" x="${P.l - 6}" y="${Y(v) + 4}" text-anchor="end">${v ? v + "만" : 0}</text>`;
    // 달 눈금: 칸이 넉넉하도록 1·2·3·6·12달 간격 가운데 고른다
    const s = new Date(t0), e = new Date(t1), nM = (e.getFullYear() - s.getFullYear()) * 12 + e.getMonth() - s.getMonth() + 1, ev = [1, 2, 3, 6, 12].find((k) => nM / k <= (w - P.l) / 46) || 12;
    let yr = "";
    for (let i = 0; i <= nM; i++) {
      const m = new Date(s.getFullYear(), s.getMonth() + i, 15); if (+m < t0 || +m > t1 || m.getMonth() % ev) continue;
      g += `<text class="ai-tk" x="${X(+m)}" y="${H - P.b + 16}" text-anchor="middle">${m.getMonth() + 1}월</text>`;
      if (String(m.getFullYear()) !== yr) { yr = String(m.getFullYear()); g += `<text class="ai-tk" x="${X(+m)}" y="${H - P.b + 31}" text-anchor="middle" style="font-weight:700">${yr}년</text>`; }
    }
    const dot = (x, y, tip, r = 11) => { hit += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r}" fill="transparent" data-tip="${esc(tip)}"/>`; };
    outs.forEach((o, k) => {
      const c = COL[k % COL.length], dx = (k - (outs.length - 1) / 2) * 7, L = Q.filter((q) => q.outlet === o), ms = [...new Set(L.map((q) => q.month))];
      const pts = ms.map((m) => { const a = L.filter((q) => q.month === m), lo = Math.min(...a.map((q) => q.lo)), up = Math.max(...a.map((q) => q.hi)); return { m, lo, up, x: X(T(m)) + dx }; });
      if (pts.length > 1) g += `<polyline points="${pts.map((p) => `${p.x.toFixed(1)},${Y((p.lo + p.up) / 2).toFixed(1)}`).join(" ")}" fill="none" stroke="${c}" stroke-width="1.6" stroke-dasharray="5 4" opacity=".7"/>`;
      pts.forEach((p) => {
        const y1 = Y(p.up), y2 = Y(p.lo);
        g += y2 - y1 < 4 ? `<circle cx="${p.x.toFixed(1)}" cy="${((y1 + y2) / 2).toFixed(1)}" r="4" fill="var(--surface)" stroke="${c}" stroke-width="2.2"/>` : `<rect x="${(p.x - 3.5).toFixed(1)}" y="${y1.toFixed(1)}" width="7" height="${(y2 - y1).toFixed(1)}" rx="3.5" fill="${c}"/>`;
        dot(p.x, (y1 + y2) / 2, `${ym(p.m)} 호가 · ${o} ${rng({ lo: p.lo, hi: p.up })} 위안`, 9);
      });
    });
    if (A.length > 1) g += `<polyline points="${A.map((x) => `${X(T(x.date)).toFixed(1)},${Y(x.unit).toFixed(1)}`).join(" ")}" fill="none" stroke="${TC}" stroke-width="2.6" stroke-linejoin="round"/>`;
    B.forEach((x) => { const px = X(T(x.date)), py = Y(x.unit); g += `<rect x="${px - 4}" y="${py - 4}" width="8" height="8" transform="rotate(45 ${px} ${py})" fill="var(--surface)" stroke="${TC}" stroke-width="1.8"/>`; dot(px, py, `${ym(x.date)} 입찰 예산 · ${x.org} ${n1(x.unit)}만 위안`, 9); });
    A.forEach((x, i) => {
      const px = X(T(x.date)), py = Y(x.unit), near = i < A.length - 1 && X(T(A[i + 1].date)) - px < 40;
      g += `<circle cx="${px}" cy="${py}" r="5" fill="${TC}" stroke="var(--surface)" stroke-width="1.5"/><text class="ai-mv" x="${px - (near ? 7 : 0)}" y="${py + (near ? -5 : i && i === A.length - 1 ? 20 : -10)}" text-anchor="${near ? "end" : "middle"}" style="fill:${TC}">${n1(x.unit)}만</text>`;
      dot(px, py, `${ym(x.date)} 낙찰가 · ${x.org}${x.qty ? ` ${x.qty}마리` : ""} ${n1(x.unit)}만 위안`);
    });
    return `<svg class="ai-svg" viewBox="0 0 ${w} ${H}" width="${w}" height="${H}" data-axfix="1" role="img" aria-label="실험용 원숭이 낙찰가와 호가">${g}${hit}</svg>
      <div class="vl-leg"><span><i class="mk-ln" style="background:${TC}"></i>낙찰가</span>${B.length ? `<span><i class="mk-dm"></i>입찰 예산</span>` : ""}${outs.map((o, k) => `<span><i class="mk-br" style="background:${COL[k % COL.length]}"></i>${esc(o)}</span>`).join("")}</div>`;
  }

  // '지금' 문장: 마지막 낙찰가와 조인의 마지막 분기 평가이익을 직전 값과 비교한다
  function nowText(d) {
    const A = wins(d), a = A.at(-1), b = A.at(-2), G = (d.joinn_gain || []).filter((x) => x.net != null), g = G.at(-1), h = G.at(-2), out = [];
    const mv = (v, up, dn, same) => (Math.abs(v) < 0.5 ? same : `<b class="${v > 0 ? "up" : "down"}">${Math.abs(v).toFixed(0)}%</b> ${v > 0 ? up : dn}`);
    if (a) out.push(`가장 최근 낙찰가는 ${ym(a.date)}의 ${n1(a.unit)}만 위안입니다.${b ? ` 직전 입찰이 있었던 ${ym(b.date)}(${n1(b.unit)}만 위안)${Math.abs((a.unit / b.unit - 1) * 100) < 0.5 ? "과 같습니다" : `보다 ${mv((a.unit / b.unit - 1) * 100, "올랐습니다", "내렸습니다", "")}`}.` : ""}`);
    if (g) {
      const q = (x) => `${x.q.slice(0, 4)}년 ${x.q.slice(-1)}분기`;
      out.push(g.net < 0 ? `조인은 ${q(g)}에 원숭이 평가손실 ${Math.abs(g.net).toFixed(2)}억 위안을 냈습니다.`
        : `조인은 ${q(g)}에 원숭이 평가이익 ${g.net.toFixed(2)}억 위안을 냈습니다.${h && h.net > 0 ? ` 직전 분기의 ${h.net.toFixed(2)}억 위안${Math.abs((g.net / h.net - 1) * 100) < 0.5 ? "과 거의 같습니다" : `보다 ${mv((g.net / h.net - 1) * 100, "늘었습니다", "줄었습니다", "")}`}.` : ""}${g.net < 1 ? " 값이 그대로일 때 나오는 1억 위안에도 못 미칩니다." : ""}`);
    }
    return out.join(" ");
  }

  function render() {
    const d = st.data, box = $("#monkeyBody"); if (!d || !box) return;
    const runs = [...(d.runs || [])].sort((a, b) => a.date.localeCompare(b.date)), R = runs.at(-1), A = tenders(d), W = wins(d), Q = quotes(d);
    const vc = { "오름": "up", "꺾임 신호": "down" };
    const tr1 = [...A].reverse().map((x) => {
      const p = x.kind === "낙찰" ? W[W.indexOf(x) - 1] : null;
      return `<tr><td>${ym(x.date)}</td><td><b>${esc(x.org)}</b>${x.kind !== "낙찰" ? " <small class='muted'>입찰 예산</small>" : ""}<small class="mk-s">${[x.qty ? `${x.qty}마리` : "", x.spec].filter(Boolean).map(esc).join(", ")}${link(x.src)}</small></td><td class="num"><b>${n1(x.unit)}만</b></td>${pctCell(p ? (x.unit / p.unit - 1) * 100 : null)}</tr>`;
    }).join("");
    const qr = [...Q].reverse().map((q) => {
      const p = prevQ(Q, q);
      return `<tr><td>${ym(q.month)}</td><td><b>${esc(q.outlet)}</b><small class="mk-s">${esc(q.who || "")}${link(q.src)}</small></td><td class="num"><b>${rng(q)}</b></td>${pctCell(p ? (mid(q) / mid(p) - 1) * 100 : null)}</tr>`;
    });
    const head = (n) => `<thead><tr><th>시기</th><th>${n}</th><th class="num">한 마리 값</th><th class="num">직전 대비</th></tr></thead>`;
    const tbl = (h, rows) => `<table class="ai-rep mk-tbl">${h}<tbody>${rows}</tbody></table>`;
    const ev = [...(d.events || [])].sort((a, b) => b.date.localeCompare(a.date)), evLi = (L) => `<ul class="cs-v">${L.map((e) => `<li><span class="muted">${V.day(e.date)} ${esc(e.type)}</span> ${esc(e.t)}${link(e.src)}</li>`).join("")}</ul>`;
    const ord = [...(d.orders || [])].sort((a, b) => b.date.localeCompare(a.date)).map((o) => `<tr><td>${esc(o.co)}</td><td>${esc(o.period)}${link(o.src)}</td><td class="num">${o.new == null ? "–" : o.new + "억"}</td><td class="num">${o.backlog == null ? "–" : o.backlog + "억"}</td></tr>`).join("");
    const imp = [...(d.imports || [])].reverse().map((x) => `<tr><td>${esc(x.period.replace(/^(\d{4})-(\d\d)~(\d\d)$/, (_, y, a, b) => `${y}년 ${+a}~${+b}월`).replace(/^(\d{4})-(\d\d)$/, (_, y, a) => `${y}년 ${+a}월`).replace(/^(\d{4})$/, "$1년"))}</td><td>${esc(x.from)}<small class="mk-s">${x.code === "0106111000" ? "번식용 영장류" : x.code === "0106119000" ? "번식용이 아닌 영장류" : x.code ? `품목 ${esc(x.code)}` : "살아 있는 영장류 전체"}${link(x.src)}</small></td><td class="num" colspan="2"><b>${x.qty == null ? "확인 못 함" : x.qty.toLocaleString() + "마리"}</b></td></tr>`).join("");
    const old = runs.slice(0, -1).reverse().map((r) => `<tr><td>${V.day(r.date)}</td><td><b class="${vc[r.verdict] || ""}">${esc(r.verdict)}</b><small class="mk-s">${esc(r.why)}</small></td></tr>`).join("");
    const G = (d.joinn_gain || []).filter((x) => x.net != null), open = box.querySelector(".ai-more")?.open;
    box.innerHTML = `<section class="card mk-card">
      <div class="card-head wrap"><h2>실험용 원숭이 값은 오르고 있나 <span class="sub">중국 게잡이원숭이 · 한 마리 값, 위안</span></h2></div>
      <p class="ai-meta">${R ? `확인일 ${V.day(R.date)} · ` : ""}매월 21일에 입찰 결과와 보도, 공시를 확인해 새 값을 더합니다</p>
      ${R ? `<p class="ai-lead"><b class="${vc[R.verdict] || ""}">${esc(R.verdict)}</b> · ${esc(R.why)}</p>` : ""}
      ${V.how("파란 선은 중국 공공기관이 입찰로 산 값이고, 점선과 막대는 언론과 조사 매체가 양식장이나 제약사에서 들은 호가입니다. 막대가 길면 부르는 값의 폭이 넓다는 뜻입니다. 호가는 매체마다 물어본 곳이 달라서 같은 색끼리만 비교해야 합니다.")}
      <div id="mkChart"></div>
      ${V.read(nowText(d), "조인은 기르는 원숭이를 시가로 평가해서 값이 오르면 평가이익이 늘지만, 현금이 들어오는 이익은 아니고 값이 꺾이면 평가손실로 바뀝니다. 이눠쓰는 취득원가로 적기 때문에 평가이익 없이 원숭이를 사는 비용만 늘어납니다. 두 회사 모두 오른 값을 고객사에 넘길 수 있는지가 중요한데, 신약 개발사가 비용을 감당하지 못하면 수주가 줄어들 수 있습니다.")}
      <h3 class="ai-h3">입찰 가격 <span class="sub">중검원은 중국식품약품검정연구원</span></h3>
      ${tbl(head("기관"), tr1)}
      <h3 class="ai-h3">시장 호가</h3>
      ${tbl(head("매체"), qr.slice(0, 6).join(""))}
      <p class="foot-note">직전 대비는 낙찰가는 바로 앞 낙찰가와, 호가는 같은 매체의 앞선 달 값과 비교한 변화율이고, 범위로 나온 값은 가운데 값으로 계산했습니다. 입찰마다 원숭이의 나이와 검사 기준이 다르고 매체가 문의한 양식장도 매번 달라서, 변화율은 참고로만 봐야 합니다.</p>
      ${G.length ? `<h3 class="ai-h3">조인의 분기별 원숭이 평가이익 <span class="sub">억 위안, 순이익 기준</span></h3>
      ${V.how("막대는 분기마다 순이익에 더해진 평가이익입니다. 조인은 원숭이 값이 그대로여도 기르는 동안 가치가 올라 분기마다 1억 위안 정도 평가이익을 냅니다. 막대가 주황색 선(1억 위안)보다 낮아지면 원숭이 값이 꺾였는지 확인해야 합니다.")}
      <div id="mkGain"></div>` : ""}
      ${ev.length ? `<h3 class="ai-h3">수입 정책과 회사 소식</h3>${evLi(ev.slice(0, 4))}` : ""}
      <details class="ai-more"${open ? " open" : ""}><summary>자세히 보기 · ${[qr.length > 6 ? "이전 호가" : "", "신규 수주와 수주잔고", "수입량", old ? "지난 판정" : ""].filter(Boolean).join(", ")}</summary><div class="ai-more-b">
        ${qr.length > 6 ? `<h3 class="ai-h3">이전 호가</h3>${tbl(head("매체"), qr.slice(6).join(""))}` : ""}
        ${ord ? `<h3 class="ai-h3">신규 수주와 수주잔고 <span class="sub">위안</span></h3>${tbl("<thead><tr><th>회사</th><th>기간</th><th class='num'>신규 수주</th><th class='num'>수주잔고</th></tr></thead>", ord)}` : ""}
        ${imp ? `<h3 class="ai-h3">중국이 수입한 원숭이</h3>${tbl("<thead><tr><th>기간</th><th>수출국</th><th class='num' colspan='2'>수입량</th></tr></thead>", imp)}` : ""}
        ${ev.length > 4 ? `<h3 class="ai-h3">지난 소식</h3>${evLi(ev.slice(4))}` : ""}
        ${old ? `<h3 class="ai-h3">지난 판정</h3><table class="ai-rep mk-tbl mk-run"><thead><tr><th>확인일</th><th>판정과 이유</th></tr></thead><tbody>${old}</tbody></table>` : ""}
      </div></details>
      ${R && R.next ? `<p class="av-note"><b>다음 일정</b> ${esc(R.next)}</p>` : ""}
    </section>`;
    const w = (el) => Math.max(280, Math.floor(el.clientWidth || 600));
    $("#mkChart").innerHTML = chart(d, w($("#mkChart")));
    const last = [...W.map((x) => x.date), ...Q.map((q) => q.month)].sort().at(-1);
    if (last) V.asof("mkChart", ym(last), "", "입찰 공고를 인용한 기사, 매체 보도");
    if (G.length) {
      const el = $("#mkGain"), S = G.slice(-V.fit(w(el), 56));
      el.innerHTML = V.fig({ W: w(el), H: 140, aria: "조인 분기별 생물자산 평가이익", ymax: Math.max(2, Math.ceil(Math.max(...S.map((x) => x.net)) * 1.1)),
        cols: S.map((x, i) => ({ label: `${x.q.slice(-1)}분기`, sub: i === 0 || x.q.endsWith("Q1") ? `${x.q.slice(0, 4)}년` : "", tip: `${x.q.slice(0, 4)}년 ${x.q.slice(-1)}분기 · ${x.net.toFixed(2)}억 위안` })),
        bars: [{ name: "평가이익", color: TC, vals: S.map((x) => x.net) }], lines: [{ name: "1억 위안", color: "var(--cp-s2)", vals: S.map(() => 1) }],
        rows: [{ name: "평가이익", color: TC, vals: S.map((x) => x.net.toFixed(2)), cls: S.map((x) => (x.net < 1 ? "down" : "")) }] });
      V.asof("mkGain", V.qtr(S.at(-1).q), "", "조인 정기보고서");
    }
  }

  async function load(force) {
    if (!$("#monkeyBody")) return;
    if (!st.data || force) {
      if (!st.loading || force) st.loading = fetch("data/monkey_price.json?v=" + Date.now(), { cache: "no-store" }).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); });
      try { st.data = await st.loading; } catch (e) { st.loading = null; $("#monkeyBody").innerHTML = "<p class='ai-meta'>실험용 원숭이 자료를 불러오지 못했습니다. 잠시 후 새로고침해 주십시오.</p>"; return; }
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
