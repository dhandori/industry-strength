/* AI 시장 탭 '실험용 원숭이 값은 오르고 있나' 카드 (2026-12-24 사용자 요청: 누적으로 AI 탭에)
   데이터: docs/data/monkey_price.json — Claude 예약 '16 실험용 원숭이 단가 추적'(매월 21일 10:41 KST, wamo_claude_bot routines/16_monkey_price.md)이
   기사와 공시에서 확인한 값을 한 줄씩 더한다. 자동 수집이 아니고, 이미 있는 줄은 지우지 않아서 값이 계속 쌓인다.
   단위: tender.unit·quote.lo·hi 는 만 위안, joinn_gain·results 는 억 위안. results 의 *_cum 은 공시에 나온 그해 누계라서 화면이 앞 분기를 빼 분기 값을 만든다.
   낙찰가는 같은 기관끼리, 호가는 같은 매체끼리만 비교한다. 1년 전 값은 10~15달 앞선 값 가운데 12달에 가장 가까운 것이다(yearAgo).
   변화율과 '지금' 문장은 화면이 계산하고, 판정과 이유는 runs 를 옮겨 쓴다. */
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
  const NAME = { "第一财经": "제일재경", "财联社": "차이롄서", "红星资本局": "훙싱자본국" }, nm = (o) => NAME[o] || o;   // 화면에는 우리말로 읽은 매체 이름을 쓴다
  const org = (x) => x.org.split("(")[0].trim();                                      // '중검원(中检院) 2025년 1차' → '중검원'
  // 증가율 글자. 다섯 배를 넘으면 %가 읽기 어려워 배수로 적는다
  const gr = (r) => { const p = (r - 1) * 100; return Math.abs(p) < 0.5 ? "0%" : r >= 5 ? `${r.toFixed(r < 10 ? 1 : 0)}배` : `${p > 0 ? "+" : ""}${p.toFixed(0)}%`; };
  const pv = (w, r) => (Math.abs(r - 1) < 0.005 ? `${w}과 같음` : `${w} 대비 ${gr(r)}`);
  const gc = (r) => (r == null || Math.abs(r - 1) < 0.005 ? "" : r > 1 ? "up" : "down");
  const ratio = (a, b) => (a == null || b == null || a <= 0 || b <= 0 ? null : a / b);
  const G1 = (r) => (r == null ? "–" : `<b class="${gc(r)}">${gr(r)}</b>`);
  const mon = (d) => +d.slice(0, 4) * 12 + +d.slice(5, 7);
  // 10~15달 앞선 값 가운데 12달에 가장 가까운 것
  const yearAgo = (L, d, k) => L.map((x) => [mon(d) - mon(x[k]), x]).filter(([m]) => m >= 10 && m <= 15).sort((a, b) => Math.abs(a[0] - 12) - Math.abs(b[0] - 12))[0]?.[1];
  const byT = (k) => (a, b) => T(a[k]) - T(b[k]);
  const tenders = (d) => (d.tender || []).filter((x) => x.unit != null).sort(byT("date"));
  const wins = (d) => tenders(d).filter((x) => x.kind === "낙찰");
  const quotes = (d) => (d.quote || []).filter((x) => x.lo != null && x.hi != null).sort(byT("month"));
  // 같은 매체가 낸 값 가운데 더 앞선 달의 가장 가까운 값
  const sameQ = (Q, q) => Q.filter((x) => x.outlet === q.outlet && x.month < q.month), prevQ = (Q, q) => sameQ(Q, q).at(-1);
  const sameW = (W, x) => W.filter((y) => org(y) === org(x) && T(y.date) < T(x.date));
  // 회사별 분기 실적: 누계에서 앞 분기까지의 누계를 빼고, 지난해 같은 분기와 비교한다
  function firm(d, co) {
    const M = Object.fromEntries((d.results || []).filter((x) => x.co === co).map((x) => [x.q, x]));
    const one = (q, k) => { const x = M[q], n = +q.slice(-1); if (!x || x[k] == null) return null; if (n === 1) return x[k]; const p = M[q.slice(0, 5) + (n - 1)]; return p && p[k] != null ? x[k] - p[k] : null; };
    const py = (q) => `${q.slice(0, 4) - 1}${q.slice(4)}`;
    return Object.keys(M).sort().filter((q) => M[py(q)]).map((q) => ({ q, x: M[q], py: M[py(q)], rev: one(q, "rev_cum"), np: one(q, "np_cum"), ord: one(q, "new_cum"), revY: ratio(one(q, "rev_cum"), one(py(q), "rev_cum")), ordY: ratio(one(q, "new_cum"), one(py(q), "new_cum")) }));
  }

  function chart(d, w) {
    // 최근 2년만 그린다. 더 앞선 낙찰가는 아래 중검원 그래프와 접힌 표에 있다
    const end = Math.max(0, ...tenders(d).map((x) => T(x.date)), ...quotes(d).map((q) => T(q.month))), from = end - 730 * 864e5;
    const A = wins(d).filter((x) => T(x.date) >= from), B = tenders(d).filter((x) => x.kind !== "낙찰" && T(x.date) >= from), Q = quotes(d).filter((q) => T(q.month) >= from), outs = [...new Set(Q.map((q) => q.outlet))];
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
        dot(p.x, (y1 + y2) / 2, `${ym(p.m)} 호가 · ${nm(o)} ${rng({ lo: p.lo, hi: p.up })} 위안`, 9);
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
      <div class="vl-leg"><span><i class="mk-ln" style="background:${TC}"></i>낙찰가</span>${B.length ? `<span><i class="mk-dm"></i>입찰 예산</span>` : ""}${outs.map((o, k) => `<span><i class="mk-br" style="background:${COL[k % COL.length]}"></i>${esc(nm(o))} 호가</span>`).join("")}</div>`;
  }

  const qn = (q) => `${q.slice(0, 4)}년 ${q.slice(-1)}분기`;
  const lastQ = (Q) => { const m = Q.at(-1)?.month, L = Q.filter((q) => q.month === m); return L.length ? { m, lo: Math.min(...L.map((q) => q.lo)), hi: Math.max(...L.map((q) => q.hi)), n: new Set(L.map((q) => q.outlet)).size } : null; };

  // 맨 위 숫자 네 칸: 값, 1년 전 대비, 직전 대비
  function tiles(d) {
    const W = wins(d), Q = quotes(d), g = (d.joinn_gain || []).filter((x) => x.net != null), out = [];
    const tile = (k, when, v, unit, r, base, sub) => `<div class="mk-t"><span class="mk-tk">${k}<small>${when}</small></span><b class="mk-tv">${v}<small>${unit}</small></b><p class="mk-ty">${r == null ? "<span class='muted'>1년 전 자료 없음</span>" : `${G1(r)} <span>전년 대비</span>`}</p><small class="mk-ts">${[base, sub].filter(Boolean).join("<br>")}</small></div>`;
    const a = W.at(-1);
    if (a) { const y = yearAgo(sameW(W, a), a.date, "date"), p = sameW(W, a).at(-1); out.push(tile("낙찰가", `${ym(a.date)} · ${esc(org(a))}`, n1(a.unit) + "만", "위안", y ? a.unit / y.unit : null, y ? `${ym(y.date)} ${n1(y.unit)}만` : "", p && p !== y ? pv(ym(p.date), a.unit / p.unit) : "")); }
    // 1년 전 값이 있는 가장 최근 호가
    const q = [...Q].reverse().find((x) => yearAgo(sameQ(Q, x), x.month, "month")) || Q.at(-1);
    if (q) { const y = yearAgo(sameQ(Q, q), q.month, "month"), p = prevQ(Q, q); out.push(tile("시장 호가", `${ym(q.month)} · ${esc(nm(q.outlet))}`, rng(q).replace(/만~/, "~"), "위안", y ? mid(q) / mid(y) : null, y ? `${ym(y.month)} ${rng(y)}` : "", p && p !== y ? pv(ym(p.month), mid(q) / mid(p)) : "")); }
    const z = g.at(-1);
    if (z) { const y = g.find((x) => x.q === `${z.q.slice(0, 4) - 1}${z.q.slice(4)}`), p = g.at(-2); out.push(tile("조인 평가이익", qn(z.q), z.net.toFixed(2) + "억", "위안", y ? ratio(z.net, y.net) : null, y ? `${qn(y.q)} ${y.net.toFixed(2)}억` : "", p && ratio(z.net, p.net) != null ? (Math.abs(z.net / p.net - 1) < 0.005 ? "직전 분기와 같음" : `직전 분기 대비 ${gr(z.net / p.net)}`) : "")); }
    const F = ["조인", "이눠쓰"].map((c) => [c, firm(d, c).filter((x) => x.ord != null).at(-1)]).filter(([, x]) => x);
    if (F.length) out.push(`<div class="mk-t"><span class="mk-tk">신규 수주<small>${qn(F[0][1].q)}, 전년 대비</small></span>${F.map(([c, x]) => `<p class="mk-t2"><span>${c}</span>${G1(x.ordY)}<small>${x.ord.toFixed(1)}억</small></p>`).join("")}</div>`);
    return `<div class="mk-ts4">${out.join("")}</div>`;
  }

  // 그래프 아래 문장. 값이 바뀌면 문장도 갈래에 맞춰 바뀐다
  function nowPrice(d) {
    const a = wins(d).at(-1), q = lastQ(quotes(d)); if (!a || !q) return "";
    const h = `양식장과 제약사가 ${ym(q.m)}에 전한 호가는 ${rng(q)} 위안입니다. `, w = `${ym(a.date)} 낙찰가(${n1(a.unit)}만 위안)`;
    if (q.m <= a.date.slice(0, 7)) return h + `이보다 뒤에 나온 ${w}와 함께 봐야 합니다.`;
    return h + (q.lo > a.unit ? `모두 ${w}보다 비싸서, 다음 입찰에서는 낙찰가가 더 오를 수 있습니다.` : q.hi < a.unit ? `모두 ${w}보다 싸서, 다음 입찰에서는 낙찰가가 내려갈 수 있습니다.` : `${w}와 비슷한 값도 섞여 있어, 다음 입찰 결과를 봐야 방향을 알 수 있습니다.`);
  }
  function nowBid(L) {
    const a = L.at(-1), top = L.slice(0, -1).reduce((m, x) => (!m || x.unit > m.unit ? x : m), null), low = L.reduce((m, x) => (!m || x.unit < m.unit ? x : m), null); if (!a || !top) return "";
    const d = a.unit / top.unit - 1;
    return (low === a ? `중검원은 ${ym(a.date)}에 ${n1(a.unit)}만 위안에 사서, 기록에 있는 입찰 가운데 가장 싸게 샀습니다. ` : `중검원은 ${ym(low.date)}에 한 마리를 ${n1(low.unit)}만 위안에 샀는데, ${ym(a.date)}에는 ${n1(a.unit)}만 위안을 냈습니다. `)
      + (Math.abs(d) < 0.005 ? `지난 최고가였던 ${ym(top.date)}과 같은 값입니다.` : d > 0 ? `지난 최고가였던 ${ym(top.date)}(${n1(top.unit)}만 위안)보다도 비쌉니다.` : `지난 최고가였던 ${ym(top.date)}(${n1(top.unit)}만 위안)보다는 ${Math.abs(d * 100).toFixed(0)}% 쌉니다.`);
  }
  function nowGain(d) {
    const g = (d.joinn_gain || []).filter((x) => x.cum != null).at(-1), f = firm(d, "조인").find((x) => x.q === g?.q); if (!f || f.x.np_cum == null) return "";
    const n = +g.q.slice(-1), per = n === 1 ? "1분기" : n === 4 ? "한 해" : `1~${n * 3}월`, np = f.x.np_cum, y = g.q.slice(0, 4);
    if (np <= 0) return `조인은 ${y}년 ${per}에 순손실 ${Math.abs(np).toFixed(2)}억 위안을 냈습니다.`;
    return g.cum > np ? `조인은 ${y}년 ${per}에 순이익 ${np.toFixed(2)}억 위안을 냈는데, 평가이익(${g.cum.toFixed(2)}억 위안)을 빼면 적자입니다.`
      : g.cum <= 0 ? `조인은 ${y}년 ${per}에 원숭이 평가손실을 내고도 순이익 ${np.toFixed(2)}억 위안을 냈습니다.`
      : `조인은 ${y}년 ${per}에 순이익 ${np.toFixed(2)}억 위안을 냈는데, 이 가운데 ${g.cum.toFixed(2)}억 위안이 원숭이 평가이익입니다. ${g.cum / np >= 0.5 ? "제약사의 시험을 대신해 주고 번 돈은 얼마 되지 않습니다." : "제약사의 시험을 대신해 주고 번 돈이 더 많습니다."}`;
  }
  function nowFirm(d) {
    const F = ["조인", "이눠쓰"].map((c) => [c, firm(d, c).filter((x) => x.ordY != null && x.revY != null).at(-1)]).filter(([, x]) => x);
    if (F.length < 2 || F[0][1].q !== F[1][1].q) return "";
    const up = F.every(([, x]) => x.ordY > 1 && x.revY > 1), q = qn(F[0][1].q);
    if (up) return `두 회사 모두 ${q} 신규 수주와 매출이 지난해보다 늘었습니다. ${F.every(([, x]) => x.ordY > x.revY) ? "수주가 매출보다 빠르게 늘고 있어서, 받아 둔 일감이 앞으로 매출로 잡힐 듯합니다." : "다만 매출이 수주보다 빠르게 늘어난 회사가 있어, 받아 둔 일감이 줄어드는지 확인해야 합니다."}`;
    const dn = F.filter(([, x]) => x.ordY < 1).map(([c]) => c);
    return dn.length ? `${dn.join(", ")}의 ${q} 신규 수주가 지난해보다 줄었습니다. 고객사가 시험을 미루고 있는지 확인해야 합니다.` : `두 회사 모두 ${q} 신규 수주는 지난해보다 늘었지만, 매출이 줄어든 회사가 있습니다. 받아 둔 일감이 언제 매출로 잡히는지 확인해야 합니다.`;
  }

  function render() {
    const d = st.data, box = $("#monkeyBody"); if (!d || !box) return;
    const runs = [...(d.runs || [])].sort((a, b) => a.date.localeCompare(b.date)), R = runs.at(-1), A = tenders(d), W = wins(d), Q = quotes(d);
    const vc = { "오름": "up", "꺾임 신호": "down" };
    const yc = (r, base) => `<td class="num">${G1(r)}${base ? `<small class="mk-s">${base}</small>` : ""}</td>`;
    // 값 칸 아래에는 직전 값과 비교한 변화율을 작게 적는다
    const vcell = (v, r) => `<td class="num"><b>${v}</b>${r == null ? "" : `<small class="mk-s">${pv("직전", r)}</small>`}</td>`;
    const tr1 = [...A].reverse().map((x) => {
      const S = x.kind === "낙찰" ? sameW(W, x) : [], p = S.at(-1), y = yearAgo(S, x.date, "date");
      return `<tr><td>${ym(x.date)}</td><td><b>${esc(org(x))}</b>${x.kind !== "낙찰" ? " <small class='muted'>입찰 예산</small>" : ""}<small class="mk-s">${[x.qty ? `${x.qty}마리` : "", x.spec].filter(Boolean).map(esc).join(", ")}${link(x.src)}</small></td>${vcell(n1(x.unit) + "만", p ? x.unit / p.unit : null)}${yc(y ? x.unit / y.unit : null, y ? `${ym(y.date)} ${n1(y.unit)}만` : "")}</tr>`;
    }).join("");
    const tr2 = [...Q].reverse().map((q) => {
      const p = prevQ(Q, q), y = yearAgo(sameQ(Q, q), q.month, "month");
      return `<tr><td>${ym(q.month)}</td><td><b>${esc(nm(q.outlet))}</b><small class="mk-s">${esc(q.who || "")}${link(q.src)}</small></td>${vcell(rng(q), p ? mid(q) / mid(p) : null)}${yc(y ? mid(q) / mid(y) : null, y ? `${ym(y.month)} ${rng(y)}` : "")}</tr>`;
    }).join("");
    const head = (n) => `<thead><tr><th>시기</th><th>${n}</th><th class="num">한 마리 값</th><th class="num">전년 대비</th></tr></thead>`;
    const tbl = (h, rows) => `<table class="ai-rep mk-tbl">${h}<tbody>${rows}</tbody></table>`;
    const ev = [...(d.events || [])].sort((a, b) => b.date.localeCompare(a.date)), evLi = (L) => `<ul class="cs-v">${L.map((e) => `<li><span class="muted">${V.day(e.date)} ${esc(e.type)}</span> ${esc(e.t)}${link(e.src)}</li>`).join("")}</ul>`;
    const cos = ["조인", "이눠쓰"].map((c) => [c, firm(d, c)]).filter(([, L]) => L.length);
    const bl = cos.map(([c, L]) => { const x = L.filter((y) => y.x.backlog != null).at(-1); return x ? `<tr><td>${c}</td><td>${qn(x.q)} 말${link(x.x.src, "공시")}</td><td class="num"><b>${n1(x.x.backlog)}억</b></td>${yc(ratio(x.x.backlog, x.py.backlog), x.py.backlog != null ? `${qn(x.py.q)} 말 ${n1(x.py.backlog)}억` : "")}</tr>` : ""; }).join("");
    const imp = [...(d.imports || [])].reverse().map((x) => `<tr><td>${esc(x.period.replace(/^(\d{4})-(\d\d)~(\d\d)$/, (_, y, a, b) => `${y}년 ${+a}~${+b}월`).replace(/^(\d{4})-(\d\d)$/, (_, y, a) => `${y}년 ${+a}월`).replace(/^(\d{4})$/, "$1년"))}</td><td>${esc(x.from)}<small class="mk-s">${x.code === "0106111000" ? "번식용 영장류" : x.code === "0106119000" ? "번식용이 아닌 영장류" : x.code ? `품목 ${esc(x.code)}` : "살아 있는 영장류 전체"}${link(x.src)}</small></td><td class="num" colspan="2"><b>${x.qty == null ? "확인 못 함" : x.qty.toLocaleString() + "마리"}</b></td></tr>`).join("");
    const old = runs.slice(0, -1).reverse().map((r) => `<tr><td>${V.day(r.date)}</td><td><b class="${vc[r.verdict] || ""}">${esc(r.verdict)}</b><small class="mk-s">${esc(r.why)}</small></td></tr>`).join("");
    const G = (d.joinn_gain || []).filter((x) => x.net != null), Z = W.filter((x) => org(x) === "중검원"), open = box.querySelector(".ai-more")?.open;
    box.innerHTML = `<section class="card mk-card">
      <div class="card-head wrap"><h2>실험용 원숭이 값은 오르고 있나 <span class="sub">중국 게잡이원숭이 한 마리 값</span></h2></div>
      <p class="ai-meta">${R ? `${V.day(R.date)} 확인 · ` : ""}매월 21일에 입찰 결과와 기사, 공시를 찾아 새 값을 더합니다</p>
      ${R ? `<p class="ai-lead"><b class="${vc[R.verdict] || ""}">${esc(R.verdict)}</b> · ${esc(R.why)}</p>` : ""}
      ${tiles(d)}
      <h3 class="ai-h3">최근 2년 낙찰가와 호가</h3>
      ${V.how("파란 선은 중국 공공기관이 입찰로 사들인 낙찰가이고, 점선은 양식장이나 제약사가 언론에 전한 호가입니다. 세로 막대가 길수록 부르는 값이 제각각입니다. 매체마다 물어본 곳이 달라서 호가는 같은 색끼리 비교해야 합니다.")}
      <div id="mkChart"></div>
      ${V.read(nowPrice(d), "원숭이는 신약을 사람에게 투여하기 전에 안전성을 시험할 때 씁니다. 값이 오르면 원숭이를 직접 기르는 회사가 유리하지만, 신약 개발사가 비싼 시험비를 감당하지 못하면 시험을 미룰 수 있습니다.")}
      ${Z.length > 1 ? `<h3 class="ai-h3">중검원이 사들인 값 <span class="sub">한 마리, 만 위안</span></h3>
      ${V.how("중검원은 의약품을 검정하는 중국 국가기관입니다. 같은 기관이 산 값끼리 비교할 수 있어서 가격 흐름을 보기에 가장 좋습니다. 전년 대비는 10~15개월 전 입찰 가운데 1년에 가장 가까운 것과 비교했습니다.")}
      <div id="mkBid"></div>${V.read(nowBid(Z), "")}` : ""}
      ${G.length ? `<h3 class="ai-h3">조인의 원숭이 평가이익 <span class="sub">분기 순이익에 더해진 금액, 억 위안</span></h3>
      ${V.how("조인은 기르는 원숭이를 시가로 평가해서, 원숭이 값이 오르면 그만큼 이익으로 잡습니다. 회사는 값이 그대로여도 원숭이가 자라면서 분기마다 1억 위안쯤 이익이 난다고 설명합니다. 원숭이 값이 쌌던 2025년 1~3분기에는 이보다 적었습니다. 앞으로 막대가 주황색 선 아래로 내려가면 원숭이 값이 꺾였는지 확인해야 합니다.")}
      <div id="mkGain"></div>${V.read(nowGain(d), "평가이익은 현금으로 들어오지 않고, 원숭이 값이 내리면 평가손실로 바뀝니다. 이눠쓰는 원숭이를 사고 기르는 데 든 돈으로 장부에 적어서, 값이 올라도 평가이익을 내지 않습니다.")}` : ""}
      ${cos.length ? `<h3 class="ai-h3">조인과 이눠쓰의 분기 실적 <span class="sub">억 위안</span></h3>
      ${V.how("두 회사는 제약사를 대신해 동물 시험을 해 줍니다. 막대는 분기마다 새로 따낸 수주이고, 아래 표에서 수주와 매출이 지난해 같은 분기보다 얼마나 늘었는지 볼 수 있습니다.")}
      <div class="mk-co" id="mkCo">${cos.map(([c], i) => `<div><h4>${c}</h4><div id="mkCo${i}"></div></div>`).join("")}</div>
      ${V.read(nowFirm(d), "오른 원숭이 값을 시험비에 얹어 받아야 이익이 늘어납니다. 이눠쓰는 원숭이를 직접 기르면서도 모자란 만큼 밖에서 사 오기 때문에, 시험비를 올리지 못하면 수주가 늘어도 이익이 줄 수 있습니다.")}
      <p class="foot-note">분기 수주는 공시된 누계에서 앞 분기까지를 뺀 값입니다. 조인은 수주를 반올림해 공시하고, 이눠쓰의 2025년 1분기와 3분기 수주는 공시된 증가율로 거꾸로 계산해서 실제와 조금 다를 수 있습니다.</p>
      ${bl ? `<h3 class="ai-h3">수주잔고 <span class="sub">받아 놓고 아직 끝내지 못한 일감, 위안</span></h3>${tbl("<thead><tr><th>회사</th><th>시점</th><th class='num'>수주잔고</th><th class='num'>전년 대비</th></tr></thead>", bl)}` : ""}` : ""}
      ${ev.length ? `<h3 class="ai-h3">수입 정책과 회사 소식</h3>${evLi(ev.slice(0, 4))}` : ""}
      ${R && R.next ? `<p class="av-note"><b>다음 일정</b> ${esc(R.next)}</p>` : ""}
      <details class="ai-more"${open ? " open" : ""}><summary>${["낙찰가와 호가 전체 기록", imp ? "수입량" : "", old ? "지난 판정" : ""].filter(Boolean).join(", ")} 보기</summary><div class="ai-more-b">
        <h3 class="ai-h3">낙찰가</h3>${tbl(head("기관"), tr1)}
        <h3 class="ai-h3">시장 호가</h3>${tbl(head("매체"), tr2)}
        <p class="foot-note">낙찰가는 같은 기관, 호가는 같은 매체가 앞서 전한 값과 비교했고, 호가가 범위로 나오면 가운데 값으로 계산했습니다. 비교할 값이 없으면 비워 두었습니다. 입찰마다 원숭이의 나이와 검사 기준이 달라서 변화율이 실제 시세와 다를 수 있습니다. 중검원이 2022년에 19.4만 위안에 산 입찰은 시기를 확인하지 못해 뺐습니다.</p>
        ${imp ? `<h3 class="ai-h3">중국이 수입한 원숭이</h3>${tbl("<thead><tr><th>기간</th><th>수출국</th><th class='num' colspan='2'>수입량</th></tr></thead>", imp)}` : ""}
        ${ev.length > 4 ? `<h3 class="ai-h3">지난 소식</h3>${evLi(ev.slice(4))}` : ""}
        ${old ? `<h3 class="ai-h3">지난 판정</h3><table class="ai-rep mk-tbl mk-run"><thead><tr><th>확인일</th><th>판정과 이유</th></tr></thead><tbody>${old}</tbody></table>` : ""}
      </div></details>
    </section>`;
    const w = (el) => Math.max(280, Math.floor(el.clientWidth || 600));
    const fitN = (W, c) => (W < 520 ? Math.max(3, Math.min(6, Math.floor((W - 80) / 50))) : V.fit(W, c));   // 휴대폰에서는 '+126%' 가 옆 칸과 붙지 않게 칸을 줄인다
    $("#mkChart").innerHTML = chart(d, w($("#mkChart")));
    const last = [...W.map((x) => x.date), ...Q.map((q) => q.month)].sort().at(-1);
    if (last) V.asof("mkChart", ym(last), "", "입찰 공고와 이를 인용한 기사, 매체 보도");
    const cols = (S, key, lab, sub, tip) => S.map((x, i) => ({ label: lab(x), sub: i === 0 || S[i - 1][key].slice(0, 4) !== x[key].slice(0, 4) ? `${x[key].slice(0, 4)}년` : "", tip: tip(x) }));
    const yrow = (R) => ({ name: "전년 대비", vals: R.map((r) => (r == null ? "–" : gr(r))), cls: R.map(gc) });
    if ($("#mkBid")) {
      const el = $("#mkBid"), S = Z.slice(-fitN(w(el), 56)), Y = S.map((x) => { const y = yearAgo(sameW(W, x), x.date, "date"); return y ? x.unit / y.unit : null; });
      el.innerHTML = V.fig({ W: w(el), H: 130, aria: "중검원 낙찰가와 전년 대비 증가율", cols: cols(S, "date", (x) => `${+x.date.slice(5, 7)}월`, 0, (x) => `${ym(x.date)} 낙찰가 ${n1(x.unit)}만 위안${x.qty ? ` · ${x.qty}마리` : ""}`),
        bars: [{ name: "낙찰가", color: TC, vals: S.map((x) => x.unit) }], rows: [{ name: "낙찰가", color: TC, vals: S.map((x) => n1(x.unit)) }, yrow(Y)] });
      V.asof("mkBid", ym(Z.at(-1).date), "", "입찰 공고와 이를 인용한 기사");
    }
    if (G.length) {
      const el = $("#mkGain"), S = G.slice(-fitN(w(el), 56)), Y = S.map((x) => ratio(x.net, G.find((y) => y.q === `${x.q.slice(0, 4) - 1}${x.q.slice(4)}`)?.net));
      el.innerHTML = V.fig({ W: w(el), H: 140, aria: "조인 분기별 원숭이 평가이익과 전년 대비 증가율", ymax: Math.max(2, Math.ceil(Math.max(...S.map((x) => x.net)) * 1.1)),
        cols: cols(S, "q", (x) => `${x.q.slice(-1)}분기`, 0, (x) => `${qn(x.q)} 평가${x.net < 0 ? "손실" : "이익"} ${Math.abs(x.net).toFixed(2)}억 위안`),
        bars: [{ name: "평가이익", color: TC, vals: S.map((x) => x.net) }], lines: [{ name: "1억 위안", color: "var(--cp-s2)", vals: S.map(() => 1) }],
        rows: [{ name: "평가이익", color: TC, vals: S.map((x) => x.net.toFixed(2)) }, yrow(Y)] });
      V.asof("mkGain", V.qtr(S.at(-1).q), "", "조인 정기보고서");
    }
    cos.forEach(([c, L], i) => {
      const el = $(`#mkCo${i}`), S = L.slice(-fitN(w(el), 40)), f = (v) => (v == null ? "–" : v.toFixed(1)), f2 = (v) => (v == null ? "–" : v.toFixed(2).replace(/^-0\.00$/, "0.00"));
      el.innerHTML = V.fig({ W: w(el), H: 110, aria: `${c} 분기 신규 수주와 매출 증가율`, cols: cols(S, "q", (x) => `${x.q.slice(-1)}분기`, 0, (x) => `${c} ${qn(x.q)} · 신규 수주 ${f(x.ord)}억, 매출 ${f(x.rev)}억, 순이익 ${f2(x.np)}억 위안`),
        bars: [{ name: "신규 수주", color: COL[i ? 2 : 0], vals: S.map((x) => x.ord) }],
        rows: [{ name: "신규 수주", color: COL[i ? 2 : 0], vals: S.map((x) => f(x.ord)) }, yrow(S.map((x) => x.ordY)), { name: "매출", vals: S.map((x) => f(x.rev)) }, yrow(S.map((x) => x.revY)), { name: "순이익", vals: S.map((x) => f2(x.np)), cls: S.map((x) => (x.np < 0 ? "down" : "")) }] });
    });
    if (cos.length) V.asof("mkCo", V.qtr(cos[0][1].at(-1).q), "", "두 회사 정기보고서");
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
