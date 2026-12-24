/* AI 시장 탭 (2026-10-26 추가)
   데이터: docs/data/ai_market.json — scripts/ai_market.py 가 매일 09:20·18:20 KST에 만든다(.github/workflows/ai-market.yml).
   매출 = Epoch AI(새 보도가 날 때만 늘어남), 토큰 = OpenRouter(주간, 월요일 마감), 토큰 vs 지출 = Vercel AI Gateway(매일).
   다른 탭(app.js·highs.js·macro.js)과 코드를 섞지 않는다. 공유하는 것은 테마 색과 #tip 뿐이다. */
(() => {
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const V = window.__aiviz;   // 공통 그래프(aiviz.js)
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const st = { data: null, loading: null, infra: null, more: new Set() };
  // '자세히 보기' 접기(2026-11-18 가시성 정비): 카드마다 결론 한 줄과 대표 그래프만 보이고 나머지는 접는다. 연 상태는 다시 그려도 유지.
  const more = (key, label, html) => `<details class="ai-more" data-more="${key}"${st.more.has(key) ? " open" : ""}><summary>${label}</summary><div class="ai-more-b">${html}</div></details>`;
  const lead = (html) => `<p class="ai-lead">${html}</p>`;
  const md = (s) => { const [y, m, d] = s.split("-"); return `${+m}/${+d}`; };
  const ymd = (s) => { const [y, m, d] = s.split("-"); return `${y.slice(2)}.${+m}.${+d}`; };
  const won = (usd) => usd >= 1e12 ? `${(usd / 1e12).toFixed(2).replace(/\.?0+$/, "")}조 달러` : `${Math.round(usd / 1e8).toLocaleString()}억 달러`;
  const pct = (v, d = 1) => v == null ? "–" : v.toFixed(d) + "%";
  const TYPE = { "Annualized run rate": "런레이트", "Annual recurring revenue (ARR)": "ARR", target: "연말 목표", s1: "S-1 공시 런레이트" };
  const CONF = { Confident: "확실", Likely: "유력", Speculative: "추측", Filed: "공시" };
  const CO = { Anthropic: { c: "var(--ai-a)", basis: "총액 방식", help: "아마존 같은 클라우드 파트너를 통해 팔린 금액까지 전액 매출로 잡습니다." },
    OpenAI: { c: "var(--ai-o)", basis: "순액 방식", help: "클라우드 파트너를 통해 팔린 금액은 파트너 몫을 빼고 매출로 잡습니다." } };
  const AUTHOR = { deepseek: "DeepSeek", openai: "OpenAI", anthropic: "Anthropic", google: "Google", "x-ai": "xAI", "z-ai": "Z.ai", qwen: "Qwen",
    minimax: "MiniMax", moonshotai: "Moonshot", tencent: "Tencent", nvidia: "NVIDIA", xiaomi: "Xiaomi", stepfun: "StepFun", mistralai: "Mistral",
    "meta-llama": "Meta", meta: "Meta", typesafe: "Typesafe", others: "기타" };
  const an = (a) => AUTHOR[a] || a;

  async function load(force) {
    const box = $("#aiBody");
    if (!st.data || force) {
      if (!st.loading || force) st.loading = fetch("data/ai_market.json?v=" + Date.now(), { cache: "no-store" }).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); });
      // '한눈에' 판의 설비투자 칸용(인프라 카드 자료를 읽기만 한다. 실패해도 그 칸만 빈다)
      fetch("data/ai_infra.json?v=" + Date.now(), { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((j) => { st.infra = j; if (j && st.data && !$("#viewAi").hidden) render(); }).catch(() => {});
      try { st.data = await st.loading; } catch (e) { st.loading = null; $("#aiMeta").textContent = "AI 시장 자료를 불러오지 못했습니다. 잠시 뒤 새로고침해 주십시오."; box.innerHTML = ""; return; }
    }
    render();
  }

  // ---------- 작은 SVG 도구
  function width(el, min = 280) { return Math.max(min, Math.floor(el.clientWidth || 600)); }
  const tipAttr = (t) => `data-tip="${esc(t)}"`;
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

  // ---------- 1) 매출 런레이트 선 그래프
  function revenueChart(rv, W) {
    const H = Math.round(Math.max(220, Math.min(320, W * 0.45)));
    const P = { l: 46, r: 92, t: 14, b: 26 };
    const series = Object.keys(CO).map((c) => ({ c, pts: (rv.companies[c] || []).filter((x) => x.date >= "2024-01-01") }));
    const sup = (rv.supplements || []).filter((x) => CO[x.company]);
    const dd = (a, b) => Math.abs(Date.parse(a) - Date.parse(b)) / 864e5;
    const fresh = (rv.news || []).filter((g) => CO[g.company] && g.metric === "run" && g.kind === "reported" && !g.superseded
      && !(rv.companies[g.company] || []).some((e) => Math.abs(e.usd - g.usd) <= 0.05 * g.usd && (dd(e.date, g.date) <= 30 || dd(e.report_date || e.date, g.date) <= 30))
      && (rv.companies[g.company] || []).every((e) => e.date < g.date));
    const all = series.flatMap((s) => s.pts).concat(sup, fresh);
    if (!all.length) return "<p class='none'>매출 자료가 없습니다.</p>";
    const t0 = Date.parse("2024-01-01"), t1 = Math.max(...all.map((x) => Date.parse(x.date))) + 20 * 864e5;
    const ymax = Math.ceil(Math.max(...all.map((x) => x.usd)) / 1e9 / 10) * 10;
    const X = (d) => P.l + ((Date.parse(d) - t0) / (t1 - t0)) * (W - P.l - P.r);
    const Y = (v) => P.t + (1 - v / 1e9 / ymax) * (H - P.t - P.b);
    let g = "";
    for (let v = 0; v <= ymax; v += ymax <= 40 ? 10 : 20) g += `<line x1="${P.l}" x2="${W - P.r}" y1="${Y(v * 1e9)}" y2="${Y(v * 1e9)}" class="ai-grid"/><text x="${P.l - 6}" y="${Y(v * 1e9) + 4}" text-anchor="end" class="ai-tk">${v ? v * 10 + "억" : "0"}</text>`;
    for (const y of [2024, 2025, 2026, 2027]) { const x = X(`${y}-01-01`); if (x >= P.l && x <= W - P.r) g += `<text x="${x}" y="${H - 8}" class="ai-tk" text-anchor="middle">${y}</text><line x1="${x}" x2="${x}" y1="${P.t}" y2="${H - P.b}" class="ai-grid"/>`; }
    let lines = "", dots = "", labels = "";
    const ends = [];
    for (const s of series) {
      if (!s.pts.length) continue;
      const col = CO[s.c].c;
      lines += `<polyline fill="none" stroke="${col}" stroke-width="2.4" stroke-linejoin="round" points="${s.pts.map((p) => `${X(p.date).toFixed(1)},${Y(p.usd).toFixed(1)}`).join(" ")}"/>`;
      dots += s.pts.map((p) => `<circle cx="${X(p.date).toFixed(1)}" cy="${Y(p.usd).toFixed(1)}" r="4" fill="${col}" stroke="var(--surface)" stroke-width="1.5" ${tipAttr(`${s.c} · ${p.date} 기준 ${won(p.usd)} (${TYPE[p.type] || p.type}, ${CONF[p.confidence] || p.confidence || "–"}) · 보도 ${p.report_date || "–"}`)}/>`).join("");
      const last = s.pts.at(-1);
      ends.push({ c: s.c, col, x: X(last.date), y: Y(last.usd), t: `${s.c} ${won(last.usd)}`, d: md(last.date) });
    }
    for (const x of fresh) {
      const col = CO[x.company].c, cx = X(x.date), cy = Y(x.usd), lr = (series.find((s) => s.c === x.company) || { pts: [] }).pts.at(-1);
      if (lr) lines += `<line x1="${X(lr.date).toFixed(1)}" y1="${Y(lr.usd).toFixed(1)}" x2="${cx.toFixed(1)}" y2="${cy.toFixed(1)}" stroke="${col}" stroke-width="1.6" stroke-dasharray="1 3" stroke-linecap="round"/>`;
      dots += `<path d="M${cx.toFixed(1)} ${(cy - 6).toFixed(1)}l6 6-6 6-6-6z" fill="${col}" stroke="var(--surface)" stroke-width="1.5" ${tipAttr(`${x.company} · 기사 ${x.date} ${won(x.usd)} (${x.manual ? "확인된 보도" : `${x.outlets.length}곳 보도, 미검증`}) · ${x.manual && x.note ? x.note : x.title}`)}/>`;
    }
    // 보충 점(회사가 투자자에게 밝힌 연말 목표 등): 마지막 실제 점에서 점선으로 잇고 속 빈 동그라미
    const sends = [];
    for (const x of sup) {
      const col = CO[x.company].c, lastReal = (series.find((s) => s.c === x.company) || { pts: [] }).pts.at(-1);
      if (lastReal) lines += `<line x1="${X(lastReal.date).toFixed(1)}" y1="${Y(lastReal.usd).toFixed(1)}" x2="${X(x.date).toFixed(1)}" y2="${Y(x.usd).toFixed(1)}" stroke="${col}" stroke-width="1.6" stroke-dasharray="4 4" opacity="0.8"/>`;
      dots += `<circle cx="${X(x.date).toFixed(1)}" cy="${Y(x.usd).toFixed(1)}" r="4.5" fill="var(--surface)" stroke="${col}" stroke-width="2" ${tipAttr(`${x.company} · ${x.label} ${won(x.usd)} · 보도 ${x.report_date} · ${x.note}`)}/>`;
      sends.push({ col, x: X(x.date), y: Y(x.usd), t: `목표 ${won(x.usd)}`, d: x.company });
    }
    const near = (a, b) => Math.abs(a.x - b.x) < 150;
    const allL = [...sends.map((e) => ({ e, s: 1 })), ...ends.map((e) => ({ e, s: 0 }))].sort((a, b) => a.e.y - b.e.y);
    for (let i = 1; i < allL.length; i++) for (let j = 0; j < i; j++) if (near(allL[i].e, allL[j].e) && allL[i].e.y - allL[j].e.y < 30) allL[i].e.y = allL[j].e.y + 30;
    for (const e of sends) labels += `<text x="${e.x + 8}" y="${e.y + 1}" class="ai-end" fill="${e.col}" opacity="0.85">${esc(e.t)}</text><text x="${e.x + 8}" y="${e.y + 15}" class="ai-tk">${e.d} 연말</text>`;
    if (!sends.length) { ends.sort((a, b) => a.y - b.y); for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 30) ends[i].y = ends[i - 1].y + 30; }
    for (const e of ends) labels += `<text x="${e.x + 8}" y="${e.y + 1}" class="ai-end" fill="${e.col}">${esc(e.t)}</text><text x="${e.x + 8}" y="${e.y + 15}" class="ai-tk">${e.d} 기준</text>`;
    return `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" class="ai-svg" role="img" aria-label="OpenAI·Anthropic 런레이트 추이">${g}${lines}${dots}${labels}</svg>`;
  }

  // ---------- 1-1) 전체 ARR: 달마다 두 회사를 쌓은 막대와 숫자 (2026-12-22, 옛 합산·기울기 그래프를 대신함)
  // 보도 날짜가 서로 달라서 달 끝 값으로 맞춘다. 보도가 없는 달은 앞뒤 보도 사이를 로그 보간하고 숫자를 흐리게 쓴다.
  // 한 회사의 마지막 보도 뒤로는 그 값을 그대로 두고 막대를 흐리게 그린다(성장률은 계산하지 않는다).
  const MO = 30.4375 * 864e5, WIN = 90 * 864e5;
  function arrMonths(rv) {
    const cs = Object.keys(CO), S = Object.fromEntries(cs.map((c) => [c, (rv.companies[c] || []).filter((x) => x.usd > 0).map((x) => [Date.parse(x.date), x.usd]).sort((a, b) => a[0] - b[0])]));
    if (cs.some((c) => S[c].length < 2)) return null;
    const val = (c, t) => { const a = S[c]; if (t < a[0][0]) return null; if (t >= a.at(-1)[0]) return a.at(-1)[1];
      const i = a.findIndex((p) => p[0] > t), [t0, v0] = a[i - 1], [t1, v1] = a[i]; return Math.exp(Math.log(v0) + (Math.log(v1) - Math.log(v0)) * (t - t0) / (t1 - t0)); };
    const sum = (t) => { const a = val("Anthropic", t), o = val("OpenAI", t); return a == null || o == null ? null : a + o; };
    const end = Math.max(...cs.map((c) => S[c].at(-1)[0])), both = Math.min(...cs.map((c) => S[c].at(-1)[0])), out = [];
    const E = new Date(end);
    for (let k = 23; k >= 0; k--) {
      const s = Date.UTC(E.getUTCFullYear(), E.getUTCMonth() - k, 1), t = Math.min(Date.UTC(E.getUTCFullYear(), E.getUTCMonth() - k + 1, 0), end), v = sum(t);
      if (v == null) continue;
      // 그달 보도가 있으면 보도된 숫자를 그대로, 없으면 달 끝 추정값을 쓴다
      const last = (c) => S[c].filter((p) => p[0] >= s && p[0] <= t).at(-1), rep = (c) => !!last(c), at = (c) => (last(c) ? last(c)[1] : val(c, t)), carry = cs.filter((c) => t > S[c].at(-1)[0]), v0 = sum(t - WIN);
      out.push({ m: new Date(s).toISOString().slice(0, 7), t, a: at("Anthropic"), o: at("OpenAI"), v: at("Anthropic") + at("OpenAI"), ra: rep("Anthropic"), ro: rep("OpenAI"), carry, g: carry.length || !v0 ? null : (Math.pow(v / v0, 1 / 3) - 1) * 100 });
    }
    // 회사별: 마지막 보도 값과 그 석 달 전 값, 같은 숫자가 이어지면 언제부터인지
    const co = cs.map((c) => { const L = S[c].at(-1), same = S[c].filter((p, i, a) => a.slice(i).every((q) => q[1] === L[1]))[0], b = val(c, L[0] - 91 * 864e5); return { c, v: L[1], t: L[0], ch: b ? (L[1] / b - 1) * 100 : null, since: same[0] < L[0] - 30 * 864e5 ? same[0] : null }; });
    return { co, rows: out, now: sum(end), y1: sum(end - 365 * 864e5), m3: sum(end - 91 * 864e5), end, both };
  }
  const eok = (usd) => (usd == null ? "–" : Math.round(usd / 1e8).toLocaleString());
  const mcol = (m, i) => ({ label: `${+m.slice(5)}월`, sub: i === 0 || m.endsWith("-01") ? `${m.slice(0, 4)}년` : "" });
  const pp1 = (v) => (v == null ? "–" : `${v > 0 ? "+" : ""}${Math.round(v)}%`);
  function arrFig(rv, W) {
    const D = arrMonths(rv); if (!D) return "";
    const R = D.rows.slice(-V.fit(W, 46)), dim = (x) => (x ? "" : "est");
    return V.fig({ W, aria: "Anthropic과 OpenAI 연환산 매출 합계, 월별",
      cols: R.map((r, i) => ({ ...mcol(r.m, i), faded: r.carry.length, tip: `${r.m.replace("-", "년 ")}월 말 · 합계 약 ${won(r.v)} = Anthropic ${won(r.a)} + OpenAI ${won(r.o)}${r.g != null ? ` · 월 성장률 ${r.g.toFixed(1)}%(직전 석 달 평균)` : ""}${r.carry.length ? ` · 새 보도가 없어 직전 수치를 쓴 회사: ${r.carry.join(", ")}` : ""}` })),
      bars: [{ name: "Anthropic", color: "var(--ai-a)", vals: R.map((r) => r.a) }, { name: "OpenAI", color: "var(--ai-o)", vals: R.map((r) => r.o) }],
      totals: R.map((r) => eok(r.v)),
      rows: [{ name: "Anthropic", color: "var(--ai-a)", vals: R.map((r) => eok(r.a)), cls: R.map((r) => dim(r.ra)) }, { name: "OpenAI", color: "var(--ai-o)", vals: R.map((r) => eok(r.o)), cls: R.map((r) => dim(r.ro)) },
        { name: "합계", bold: true, vals: R.map((r) => eok(r.v)) }, { name: "월 성장률", vals: R.map((r) => (r.g == null ? "–" : `${r.g.toFixed(0)}%`)) }] });
  }
  const ARR_MEAN = {
    "가속": "매출 증가세가 더 가팔라져서 빅테크도 AI 투자를 이어 가기가 한결 쉬워졌습니다. 다만 주가가 이런 성장을 이미 반영했을 수 있으니, 아래 설비투자와 GPU 임대료도 함께 오르는지 확인하는 편이 낫습니다.",
    "비슷": "매출이 석 달 전과 비슷한 속도로 꾸준히 늘고 있습니다. AI 수요가 꺾였다고 볼 근거는 아직 없지만, 주가를 새로 끌어올릴 만큼 성장이 빨라지지도 않았습니다.",
    "둔화": "매출은 계속 늘고 있지만 증가세는 둔해졌습니다. 반도체와 데이터센터 주식은 매출 규모보다 성장 속도에 더 민감한 편이라, 월 성장률이 여기서 더 떨어지면 매출이 늘어도 주가는 약세를 보일 수 있습니다.",
  };

  // ---------- 1-1a) 성장 속도(기울기) (2026-11-17 사용자: 미분값으로 성장 둔화 확인)
  // 각 회사 값은 arrMonths 와 같은 로그 보간. 보도 날짜마다 '직전 3개월' 기울기를 잰다(짧은 보도 간격의 튐을 막으려고).
  //  - 월 성장률 = (v(t) / v(t-90일))^(1/3) - 1  → 곡선이 휘는 정도. 이 값이 내려가면 성장 둔화.
  //  - 월 증가액 = (v(t) - v(t-90일)) / 3        → 금액 그래프의 기울기 그대로.
  // 옅은 계단 = 보도와 보도 사이 구간의 기울기(25일보다 짧은 구간은 다음 구간과 합침). 속 빈 점 = 연말 목표에 필요한 속도.
  function slopeData(rv) {
    const cs = Object.keys(CO);
    const S = Object.fromEntries(cs.map((c) => [c, (rv.companies[c] || []).filter((x) => x.usd > 0).map((x) => [Date.parse(x.date), x.usd]).sort((a, b) => a[0] - b[0])]));
    if (cs.some((c) => S[c].length < 2)) return null;
    const val = (c, t) => { const a = S[c]; if (t < a[0][0] || t > a.at(-1)[0]) return null; if (t === a[0][0]) return a[0][1];
      const i = a.findIndex((p) => p[0] >= t); if (a[i][0] === t) return a[i][1]; const [t0, v0] = a[i - 1], [t1, v1] = a[i]; return Math.exp(Math.log(v0) + (Math.log(v1) - Math.log(v0)) * (t - t0) / (t1 - t0)); };
    const rate = (v0, v1, dt) => ({ pct: (Math.pow(v1 / v0, MO / dt) - 1) * 100, usd: (v1 - v0) / (dt / MO) });
    const out = {};
    for (const c of cs) {
      const a = S[c];
      // 보도 사이 구간(짧은 구간은 합침)
      const steps = []; let s = 0;
      for (let i = 1; i < a.length; i++) if (a[i][0] - a[s][0] >= 25 * 864e5 || i === a.length - 1) { if (a[i][0] > a[s][0]) steps.push({ t0: a[s][0], t1: a[i][0], v0: a[s][1], v1: a[i][1], ...rate(a[s][1], a[i][1], a[i][0] - a[s][0]) }); s = i; }
      const pts = a.filter((p) => p[0] - WIN >= a[0][0]).map(([t, v]) => { const v0 = val(c, t - WIN); return { t, v, v0, ...rate(v0, v, WIN) }; });
      const sup = (rv.supplements || []).find((x) => x.company === c && Date.parse(x.date) > a.at(-1)[0]);
      const need = sup ? { t: Date.parse(sup.date), from: a.at(-1)[0], v: sup.usd, label: sup.label, ...rate(a.at(-1)[1], sup.usd, Date.parse(sup.date) - a.at(-1)[0]) } : null;
      out[c] = { steps, pts, need };
    }
    // 합계: 두 회사 모두 보도가 있는 구간 안에서만(한쪽이 멈춘 뒤는 그리지 않는다)
    const lastReal = Math.min(...cs.map((c) => S[c].at(-1)[0])), first = Math.max(...cs.map((c) => S[c][0][0]));
    const sumAt = (t) => { const xs = cs.map((c) => val(c, t)); return xs.some((x) => x == null) ? null : xs.reduce((p, q) => p + q, 0); };
    const ts = [...new Set(cs.flatMap((c) => S[c].map((p) => p[0])))].filter((t) => t - WIN >= first && t <= lastReal).sort((p, q) => p - q);
    out["합계"] = { steps: [], pts: ts.map((t) => { const v = sumAt(t), v0 = sumAt(t - WIN); return { t, v, v0, ...rate(v0, v, WIN) }; }), need: null };
    // 합산 전용 그래프용: 매달 말 + 마지막 공통 보도일, 직전 3개월 기준 회사별 증가액과 합계 성장률
    const grid = [];
    for (let y = 2024, m = 1; ; m++) { if (m > 12) { m = 1; y++; } const t = Date.UTC(y, m, 0); if (t > lastReal) break; if (t - WIN >= first) grid.push(t); }
    if (!grid.length || grid.at(-1) < lastReal) grid.push(lastReal);
    out._sum = grid.map((t) => { const a = val("Anthropic", t), a0 = val("Anthropic", t - WIN), o = val("OpenAI", t), o0 = val("OpenAI", t - WIN);
      return { t, a, o, da: (a - a0) / (WIN / MO), do: (o - o0) / (WIN / MO), v: a + o, v0: a0 + o0, ...rate(a0 + o0, a + o, WIN) }; });
    return out;
  }
  // 최근 값과 약 3개월 전 값 비교 → 가속·둔화
  function slopeRead(sd, c) {
    const p = sd[c].pts; if (!p.length) return null;
    const L = p.at(-1), ref = [...p].reverse().find((x) => x.t <= L.t - 75 * 864e5) || null;
    const dbl = L.pct > 0 ? Math.log(2) / Math.log(1 + L.pct / 100) : null;
    let verdict = "비슷", cls = "flat";
    if (ref) { const d = L.pct - ref.pct; if (d <= -Math.max(1.5, Math.abs(ref.pct) * 0.2)) { verdict = "둔화"; cls = "down"; } else if (d >= Math.max(1.5, Math.abs(ref.pct) * 0.2)) { verdict = "가속"; cls = "up"; } }
    return { L, ref, dbl, verdict, cls, need: sd[c].need };
  }
  function slopeCard(sd, flat) {
    const chips = Object.keys(CO).map((c) => { const r = slopeRead(sd, c); if (!r) return "";
      if (flat && flat[c]) { r.verdict = "최근 제자리"; r.cls = "flat"; }
      const col = c === "합계" ? "var(--ink)" : CO[c].c;
      const needTxt = r.need ? `<em>연말 목표를 채우려면 매달 ${r.need.pct.toFixed(1)}%씩 ${r.need.pct > r.L.pct ? "늘어야 하는데, <b class='up'>지금 속도로는 어렵습니다</b>" : "늘면 되니 <b class='down'>지금 속도면 충분합니다</b>"}</em>` : "";
      return `<div class="ai-slope" style="--c:${col}"><div class="k">${c}</div><div class="v"><b>월 ${r.L.pct.toFixed(1)}%</b> <span class="ai-sv ${r.cls}">${r.verdict}</span></div>
        <em>${md(new Date(r.L.t).toISOString().slice(0, 10))} 기준 직전 3개월 · 월 +${(r.L.usd / 1e8).toFixed(0)}억 달러${r.dbl ? ` · ${r.dbl.toFixed(1)}개월마다 두 배` : ""}</em>
        ${r.ref ? `<em>약 3개월 전(${md(new Date(r.ref.t).toISOString().slice(0, 10))}) 월 ${r.ref.pct.toFixed(1)}% · +${(r.ref.usd / 1e8).toFixed(0)}억 달러</em>` : ""}${needTxt}</div>`; }).join("");
    return `<div class="ai-slopes">${chips}</div>
      <p class="foot-note"><b>월 성장률</b>은 보도가 나온 날마다 직전 석 달의 월평균 증가율을 계산한 수치입니다. 보도가 없는 기간은 매출이 일정한 비율로 늘었다고 가정해 채웠습니다. 약 3개월 전보다 월 성장률이 1.5%p 이상(또는 기존 수치의 20% 이상) 달라졌을 때만 ‘가속’이나 ‘둔화’로 표시합니다.</p>`;
  }

  // ---------- 0) 한눈에 확인할 것 (2026-12-22): 투자 아이디어를 확인하는 순서대로 질문, 숫자, 비교, 판정을 한 줄에 놓는다. 누르면 그 묶음으로.
  function boardCard(d, rv, or, x) {
    const ud = (v, dg = 0) => (v == null ? "–" : `<b class="${v >= 0 ? "up" : "down"}">${v >= 0 ? "+" : ""}${v.toFixed(dg)}%</b>`);
    const row = (g, q, v, sub, chip, cls, on) => `<button type="button" class="ck-r" data-grp="${g}"><span class="ck-q">${q}${on ? `<small>${on} 기준</small>` : ""}</span><span class="ck-m"><b>${v}</b><span>${sub}</span></span><span class="bd-chip ${cls || ""}">${chip}</span></button>`;
    const out = [], D = arrMonths(rv);
    if (D) out.push(row(0, "전체 ARR은 늘고 있나", won(D.now), `3개월 전 ${won(D.m3)}${D.y1 ? `, 1년 전 ${won(D.y1)}` : ""}`, D.now <= D.m3 * 1.01 ? "제자리" : x.sr ? (x.sr.verdict === "둔화" ? "증가세 둔화" : x.sr.verdict === "가속" ? "증가세 가속" : "꾸준히 증가") : "증가", D.now <= D.m3 * 1.01 ? "down" : x.sr && x.sr.verdict === "둔화" ? "" : "up", D.co.map((r) => `${r.c} ${md(new Date(r.t).toISOString().slice(0, 10))}`).join(", ")));
    const RW = (d.ramp && d.ramp.weeks) || [], R = rampSum(d.ramp);
    if (R) {
      const S4 = RCO.map(([k, n]) => ({ n, v: rShare(R.L, "spend", k), d: RW.length > 13 ? rShare(R.L, "spend", k) - rShare(RW.at(-14), "spend", k) : null }));
      out.push(row(1, "기업은 어느 회사에 가장 많이 쓰나", `${R.a > R.o ? "Anthropic" : "OpenAI"} ${Math.max(R.a, R.o).toFixed(1)}%`, S4.filter((s) => s.n !== (R.a > R.o ? "Anthropic" : "OpenAI")).map((s) => `${s.n} ${s.v.toFixed(1)}%`).join(", "), `${R.n}주째 1위`, "", V.day(R.L.e)));
      const up = S4.filter((s) => s.d != null).sort((p, q) => q.d - p.d)[0], dn = S4.filter((s) => s.d != null).sort((p, q) => p.d - q.d)[0];
      if (up) out.push(row(1, "점유율을 가장 많이 늘린 곳은", `${up.n} ${up.d >= 0 ? "+" : ""}${up.d.toFixed(1)}%p`, `기업 지출 점유율, 3개월 전 대비. 가장 많이 잃은 곳은 ${dn.n}(${dn.d.toFixed(1)}%p)`, up.d < 1 ? "큰 변화 없음" : `${up.n} 약진`, up.d < 1 ? "" : "up", V.day(R.L.e)));
    }
    if (x.openNow != null) out.push(row(1, "싼 모델로 옮겨 가나", `토큰의 ${Math.round(x.openNow)}%`, `오픈웨이트 모델 비중${x.cNow ? `. 지출 기준으로는 ${Math.round(x.cNow.v)}%` : ""}`, x.dOpen == null ? "–" : Math.abs(x.dOpen) < 1 ? "전주와 비슷" : `전주 대비 ${x.dOpen > 0 ? "+" : ""}${x.dOpen.toFixed(0)}%p`, "", or.latest && or.latest.week ? `${V.wk(or.latest.week)}` : ""));
    const tot = ((st.infra && st.infra.capex && st.infra.capex.total) || []), nMax = Math.max(0, ...tot.map((t) => t.n || 0)), T = tot.filter((t) => t.n === nMax), t = T.at(-1);
    if (t) {
      const y = T.find((u) => u.q === String(+t.q.slice(0, 4) - 1) + t.q.slice(4)), yoy = y ? (t.usd / y.usd - 1) * 100 : null, c = ((rv.quarterly || {}).combined || []).find((r) => r.q === t.q);
      out.push(row(2, "빅테크 투자는 이어지나", won(t.usd), `${+t.q.slice(-1)}분기 설비투자, 전년 대비 ${ud(yoy)}${c ? `. 같은 분기 Anthropic과 OpenAI 매출은 이 금액의 ${Math.round(c.usd / t.usd * 100)}%` : ""}`, yoy == null ? "–" : yoy >= 50 ? "투자 급증" : yoy >= 10 ? "투자 증가" : yoy >= 0 ? "투자 보합" : "투자 감소", yoy == null ? "" : yoy >= 10 ? "up" : yoy >= 0 ? "" : "down", V.qtr(t.q)));
    }
    const CS = st.infra && st.infra.consensus && window.__infraCons ? window.__infraCons(st.infra.consensus) : null;   // 2026-12-22 컨센서스 줄
    if (CS) {
      const c = st.infra.consensus, rv = CS.rev, mo = CS.mo;
      const sub = `증권가 설비투자 전망치${CS.gr != null ? `, ${c.this_year}년 대비 ${ud(CS.gr)}` : ""}${CS.gr2 != null ? `. ${c.next_year + 1}년은 전년 대비 ${ud(CS.gr2)}` : ""}${mo != null ? `. 한 달 전 전망치보다 ${ud(mo, 1)}` : rv != null ? `. 석 달 전 전망치보다 ${ud(rv, 1)}` : ""}`;
      const d = mo != null ? mo : rv, lim = mo != null ? 1 : 2;
      const chip = d == null ? (CS.gr == null ? "–" : CS.gr >= 10 ? "내년에도 증가" : CS.gr >= 0 ? "내년 보합" : "내년 감소") : Math.abs(d) < lim ? "전망치 유지" : d > 0 ? "전망치 상향" : "전망치 하향";
      out.push(row(2, "빅테크 투자 컨센서스는 어떤가", `${c.next_year}년 ${won(CS.y1 * 1e9)}`, sub, chip, d == null ? (CS.gr != null && CS.gr >= 10 ? "up" : "") : Math.abs(d) < lim ? "" : d > 0 ? "up" : "down", V.day(c.asof)));
    }
    const G = ((st.infra && st.infra.gpu && st.infra.gpu.days) || []).filter((g) => g.vast && g.vast.H100 && g.vast.H100.med);
    if (G.length) {
      const t1 = Date.parse(G.at(-1).d), avg = (end) => { const v = G.filter((g) => { const t = Date.parse(g.d); return t <= end && t > end - 7 * 864e5; }).map((g) => g.vast.H100.med); return v.length >= 3 ? v.reduce((a, b) => a + b, 0) / v.length : null; };
      const now = avg(t1), then = avg(t1 - 30 * 864e5), ch = now && then ? (now / then - 1) * 100 : null, wk = avg(t1 - 7 * 864e5), cw7 = now && wk ? (now / wk - 1) * 100 : null, turn = ch != null && cw7 != null && Math.abs(ch) >= 3 && Math.abs(cw7) >= 3 && ch * cw7 < 0;
      if (now) out.push(row(2, "GPU는 모자란가", `시간당 $${now.toFixed(2)}`, `H100 1장 임대료, 최근 7일 평균${then ? `. 한 달 전 대비 ${ud(ch)}` : ""}${cw7 != null ? `, 전주 대비 ${ud(cw7)}` : ""}`, ch == null ? "–" : turn ? (ch > 0 ? "상승 뒤 반락" : "하락 뒤 반등") : ch >= 3 ? "임대료 상승" : ch <= -3 ? "임대료 하락" : "임대료 보합", ch == null || turn ? "" : ch >= 3 ? "up" : ch <= -3 ? "down" : "", V.day(G.at(-1).d)));
    }
    if (!out.length) return "";
    return `<section class="card ai-board"><div class="bd-h"><b>AI 투자 아이디어, 숫자로 확인하기</b><span>AI 회사 매출이 늘고, 그 돈이 설비투자로 이어지고, GPU 공급이 빠듯해야 AI 투자가 계속됩니다. 항목을 누르면 해당 그래프로 이동합니다.</span></div><div class="ck">${out.join("")}</div></section>`;
  }

  // ---------- 1-2) 두 회사 지출 점유율 (OpenRouter 공식 그래프를 옮긴 값. config/openrouter_wallet_official.json)
  const WAL_COL = { o_s61: "#4b2fa3", o_sol: "#6d50c8", o_luna: "#9077df", o_astra: "#bcaaf3", o_old: "#7d7896",
    a_old: "#9a6a4b", a_haiku: "#f6cf85", a_sonnet: "#f2a65a", a_opus: "#e8772c", a_fable: "#c2410c" };
  const walCol = (k) => WAL_COL[k] || (k.startsWith("a_") ? "var(--ai-a)" : "var(--ai-o)");
  const walA = (w) => Object.entries(w).filter(([k]) => k.startsWith("a_")).reduce((t, [, v]) => t + v, 0);
  const wcol = (wk, i, all) => ({ label: md(wk), sub: i === 0 || wk.slice(0, 4) !== all[i - 1].slice(0, 4) ? `${wk.slice(0, 4)}년` : "" });
  function walletFig(or, W) {
    const R = or.spend.official.weeks.slice(-V.fit(W)), ks = R.map((w) => w.week), a = R.map(walA);
    return V.fig({ W, ymax: 100, H: 120, aria: "OpenRouter 지출 점유율, Anthropic 대 OpenAI",
      cols: ks.map((k, i) => ({ ...wcol(k, i, ks), tip: `${md(k)} 주 · Anthropic ${pct(a[i], 0)}, OpenAI ${pct(100 - a[i], 0)}` })),
      bars: [{ name: "Anthropic", color: "var(--ai-a)", vals: a }, { name: "OpenAI", color: "var(--ai-o)", vals: a.map((v) => 100 - v) }],
      rows: [{ name: "Anthropic", color: "var(--ai-a)", vals: a.map((v) => `${Math.round(v)}%`) }, { name: "OpenAI", color: "var(--ai-o)", vals: a.map((v) => `${100 - Math.round(v)}%`) }] });
  }

  // ---------- 회사별 개발자 지출 비중 (Vercel AI Gateway 연구소별, 매일 · 합 100%. 2026-12-22 사용자 요청)
  const VL = [["anthropic", "Anthropic", "var(--ai-a)"], ["openai", "OpenAI", "var(--ai-o)"], ["google", "Google", "var(--ai-g)"], ["spacexai", "xAI", "var(--ai-x)"],
    ["zai", "Zhipu", "var(--ai-open)"], ["moonshotai", "Moonshot", "var(--ai-cost)"], ["deepseek", "DeepSeek", "var(--ai-d)"], ["_", "기타", "var(--ai-other)"]];
  function vlWeeks(vl) {     // 마지막 날부터 7일씩 끊어 평균(맨 앞 묶음은 7일이 안 되면 버림)
    const H = ((vl && vl.history) || []).filter((h) => h.cost), out = [];
    for (let e = H.length; e - 7 >= 0; e -= 7) {
      const ds = H.slice(e - 7, e), v = {};
      for (const [k] of VL) v[k] = 0;
      for (const h of ds) { let known = 0; for (const [k] of VL) if (k !== "_" && h.cost[k]) { v[k] += h.cost[k]; known += h.cost[k]; } v._ += Math.max(0, 100 - known); }
      for (const [k] of VL) v[k] /= ds.length;
      out.unshift({ s: ds[0].day, e: ds.at(-1).day, v });
    }
    return out;
  }
  function vlFig(vl, W) {
    const R = vlWeeks(vl); if (R.length < 4) return "";
    const L = Math.max(34, Math.min(44, W * 0.08)), T = 8, H = Math.round(Math.max(150, Math.min(230, W * 0.3))), B = T + H, n = R.length;
    const X = (i) => L + (W - L - 4) * (n === 1 ? 0 : i / (n - 1)), Y = (v) => T + (1 - v / 100) * H;
    let g = "", base = R.map(() => 0);
    for (const [k, , c] of VL) {
      const top = R.map((r, i) => base[i] + r.v[k]);
      const pts = top.map((v, i) => `${X(i).toFixed(1)},${Y(v).toFixed(1)}`).concat(base.map((v, i) => `${X(i).toFixed(1)},${Y(v).toFixed(1)}`).reverse());
      g += `<polygon points="${pts.join(" ")}" fill="${c}" stroke="var(--surface)" stroke-width=".6"/>`;
      base = top;
    }
    for (const f of [0, 25, 50, 75, 100]) g += `<line x1="${L}" x2="${W - 4}" y1="${Y(f)}" y2="${Y(f)}" class="ai-grid" style="stroke-opacity:.35"/><text x="${L - 6}" y="${Y(f) + 4}" text-anchor="end" class="ai-tk">${f}%</text>`;
    const step = Math.max(1, Math.ceil(n / Math.max(3, Math.floor(W / 95))));
    for (let i = n - 1; i >= 0; i -= step) g += `<text x="${X(i).toFixed(1)}" y="${B + 16}" text-anchor="${i === n - 1 ? "end" : "middle"}" class="ai-tk">${ymd(R[i].e)}</text>`;
    const leg = VL.map(([, nm, c]) => `<span><i class="ai-dot" style="background:${c}"></i>${nm}</span>`).join("");
    return `<div class="vl-leg">${leg}</div><svg viewBox="0 0 ${W} ${B + 22}" width="100%" role="img" aria-label="Vercel AI Gateway 회사별 지출 비중, 주간 평균">${g}</svg>`;
  }
  function vlSum(vl) {
    const R = vlWeeks(vl); if (R.length < 5) return null;
    const L = R.at(-1), M = R.at(-5), Y = R.length > 52 ? R.at(-53) : R[0];
    const rows = VL.map(([k, nm, c]) => ({ k, nm, c, now: L.v[k], m4: M.v[k], y: Y.v[k] }));
    return { L, M, Y, rows, R };
  }
  function vlBlock(vl) {
    const S = vlSum(vl); if (!S) return "";
    const a = S.rows[0], o = S.rows[1], pk = S.R.reduce((m, r) => (r.v.anthropic > m.v.anthropic ? r : m), S.R[0]);
    const ch = S.rows.filter((r) => r.k !== "_" && r.k !== "anthropic").sort((p, q) => (q.now - q.m4) - (p.now - p.m4))[0];
    const tbl = S.rows.map((r) => `<tr><td><span class="ai-dot" style="background:${r.c}"></span>${r.nm}</td><td class="num"><b>${pct(r.now, 1)}</b></td><td class="num">${pct(r.m4, 1)}</td><td class="num">${pct(r.y, 1)}</td></tr>`).join("");
    const ylab = S.R.length > 52 ? "1년 전" : `${md(S.Y.e)} 주`;
    return `${lead(`${md(S.L.s)}~${md(S.L.e)} 개발자 지출의 <b>${Math.round(a.now)}%는 Anthropic</b>, <b>${Math.round(o.now)}%는 OpenAI</b> 모델에 쓰였습니다. Anthropic 점유율은 ${md(pk.s)}~${md(pk.e)}에 ${Math.round(pk.v.anthropic)}%로 가장 높았습니다.`)}
      ${V.how("개발자들이 Vercel AI Gateway에서 쓴 AI 사용료를 회사별 비중으로 나눴습니다(주간 평균, 합계 100%). 맨 아래 주황색 띠가 Anthropic인데, 얇아질수록 다른 회사에 점유율을 내주고 있다고 보면 됩니다.")}
      <div id="aiVcLab"></div>
      ${V.read(`4주 전 대비 점유율은 Anthropic ${V.chg(a.now - a.m4)}, OpenAI ${V.chg(o.now - o.m4)}입니다.${ch && ch.now - ch.m4 > 0.5 ? `${ch.now - ch.m4 > Math.max(a.now - a.m4, o.now - o.m4) ? ` 같은 기간 점유율이 가장 많이 오른 곳은 ${ch.nm}입니다` : ` 두 회사 말고는 ${ch.nm} 점유율이 가장 많이 올랐습니다`}(${V.chg(ch.now - ch.m4)}).` : ""}`, "아직은 개발자들이 Anthropic에 가장 많은 돈을 쓰고 있습니다. 하지만 Zhipu, Moonshot, DeepSeek 같은 값싼 중국 모델로 더 갈아타면 Anthropic과 OpenAI는 가격을 내리라는 압박을 받게 됩니다. 다만 Vercel 한 곳의 API 지출만 집계한 자료라 회사 전체 매출과는 차이가 있습니다.")}
      ${more("vl", "자세히 보기 · 회사별 비중 표", `<div class="ai-tw"><table class="mem-table ai-rep"><thead><tr><th>회사</th><th class="num">최근 1주</th><th class="num">4주 전</th><th class="num">${ylab}</th></tr></thead><tbody>${tbl}</tbody></table></div>
      <p class="foot-note">자료 출처는 <a href="https://vercel.com/ai-gateway/leaderboards/labs" target="_blank" rel="noopener">Vercel AI Gateway 연구소별 순위</a>이고, 2025년 10월부터 매일 나옵니다. Vercel은 xAI를 'spacexai'로 표기합니다. 비중이 0.05%가 안 되는 회사와 표에 없는 회사는 기타로 묶었습니다.</p>`)}`;
  }

  // ---------- 소비자 AI 구독 지출 (PNC 카드 결제 자료 · a16z 차트. config/consumer_ai.json, 2026-12-22 사용자 요청)
  const CA_COL = { chatgpt: "var(--ai-o)", claude: "var(--ai-a)", gemini: "var(--ai-g)", grok: "var(--ai-x)", other: "var(--ai-other)" };
  const caMon = (m) => `${+m.slice(5, 7)}월`;
  function caFig(ca, W) {
    const ns = ca && ca.new_spend, R = (ns && ns.months) || []; if (!R.length) return "";
    const V5 = ca.vendors, L = 34, T = 6, H = Math.round(Math.max(170, Math.min(240, W * 0.32))), B = T + H, n = R.length;
    const slot = (W - L - 4) / n, bw = Math.min(46, slot * 0.72), Y = (v) => T + (1 - v / 100) * H;
    let g = "";
    for (const f of [0, 25, 50, 75, 100]) g += `<line x1="${L}" x2="${W - 4}" y1="${Y(f)}" y2="${Y(f)}" class="ai-grid" style="stroke-opacity:.35"/><text x="${L - 6}" y="${Y(f) + 4}" text-anchor="end" class="ai-tk">${f}%</text>`;
    R.forEach((r, i) => {
      const x = L + slot * i + (slot - bw) / 2; let base = 0;
      const tip = V5.filter(([k]) => r[k]).map(([k, nm]) => `${nm} ${r[k]}%`).join(", ");
      for (const [k] of V5) {
        const v = r[k] || 0; if (!v) continue;
        const y1 = Y(base + v), h = Y(base) - y1;
        g += `<rect x="${x.toFixed(1)}" y="${y1.toFixed(1)}" width="${bw.toFixed(1)}" height="${h.toFixed(1)}" fill="${CA_COL[k]}" stroke="var(--surface)" stroke-width=".6"><title>${caMon(r.m)} · ${tip}</title></rect>`;
        if (h >= 16 && bw >= 24) g += `<text x="${(x + bw / 2).toFixed(1)}" y="${(y1 + h / 2 + 4).toFixed(1)}" text-anchor="middle" class="ca-v">${v}</text>`;
        base += v;
      }
      g += `<text x="${(x + bw / 2).toFixed(1)}" y="${B + 16}" text-anchor="middle" class="ai-tk">${caMon(r.m)}</text>`;
    });
    const leg = V5.map(([k, nm]) => `<span><i class="ai-dot" style="background:${CA_COL[k]}"></i>${nm}</span>`).join("");
    return `<div class="vl-leg">${leg}</div><svg viewBox="0 0 ${W} ${B + 22}" width="100%" role="img" aria-label="새로 늘어난 소비자 AI 구독 지출의 회사별 비중, 월별">${g}</svg>`;
  }
  function caBlock(ca) {
    const ns = ca && ca.new_spend, R = (ns && ns.months) || []; if (!R.length) return "";
    const V5 = ca.vendors, nm = Object.fromEntries(V5), L = R.at(-1), top = V5.map(([k]) => k).filter((k) => k !== "other").sort((a, b) => (L[b] || 0) - (L[a] || 0))[0];
    const ts = ((ca.total_share || {}).months || []).at(-1), f = ca.facts || {};
    const bar = ts ? `<div class="ca-bar" role="img" aria-label="전체 AI 구독 지출의 회사별 비중">${V5.filter(([k]) => ts[k]).map(([k, n]) => `<span style="width:${ts[k]}%;background:${CA_COL[k]}" title="${n} ${ts[k]}%">${ts[k] >= 20 ? `${n} ${Math.round(ts[k])}%` : ts[k] >= 8 ? `${Math.round(ts[k])}%` : ""}</span>`).join("")}</div>` : "";
    return `${lead(`${caMon(L.m)}에 새로 늘어난 소비자 AI 구독 지출의 <b>${L[top]}%가 ${nm[top]} 구독</b>에서 나왔습니다.${ts ? ` 다만 전체 구독 지출을 놓고 보면 아직 <b>ChatGPT가 ${Math.round(ts.chatgpt)}%</b>를 차지하고, Claude는 ${Math.round(ts.claude)}%, Gemini는 ${Math.round(ts.gemini)}%입니다(${caMon(ts.m)} 기준).` : ""}`)}
      ${V.how("달마다 전월보다 늘어난 AI 구독 지출을 100%로 놓고 회사별로 나눴습니다. 구독자가 조금만 옮겨 다녀도 비중이 크게 달라져서 매달 들쭉날쭉합니다. 아래 가로 막대는 늘어난 금액이 아니라 전체 구독 지출을 나눈 것이라 훨씬 천천히 움직입니다.")}
      <div id="aiCons"></div>
      ${ts ? `<p class="ca-cap">전체 구독 지출의 회사별 비중 · ${caMon(ts.m)}</p>${bar}` : ""}
      ${ca.read ? V.read(esc(ca.read.now), esc(ca.read.mean || "")) : ""}
      <p class="foot-note">자료는 <a href="${esc(ns.u)}" target="_blank" rel="noopener">a16z</a>가 PNC 카드 결제 자료로 그린 그래프와 <a href="${esc((ca.total_share || {}).u || "")}" target="_blank" rel="noopener">PNC Consumer Health Check</a>입니다. PNC 고객의 카드 결제만 집계한 자료라 미국 전체를 대표하지는 않습니다. ${esc(ns.est_note || "")} 매주 월요일에 새 자료가 나왔는지 확인해 반영합니다.</p>`;
  }

  function walletCard(or, vl, ca) {
    const off = (or.spend || {}).official, ws = (off && off.weeks) || [], cb = caBlock(ca), vb = vlBlock(vl) + (cb ? `<h3 class="ai-h3">일반 소비자의 AI 구독 지출 <span class="sub">PNC 카드 결제 · 월간</span></h3>${cb}` : "");
    if (ws.length < 3) return vb ? `<section class="card ai-o-wal"><div class="card-head wrap"><h2>AI 지출은 어느 회사로 가나 <span class="sub">개발자 지출 · 소비자 구독</span></h2></div>${vb}</section>` : "";
    const L = ws.at(-1), aL = walA(L), B = ws.at(-5) || ws[0], stale = (Date.now() - Date.parse(L.week)) / 864e5 > 21;
    const pk = ws.reduce((m, w) => (walA(w) < walA(m) ? w : m), ws[0]);
    const g = (off.groups || []).filter((x) => L[x.k]).sort((p, q) => L[q.k] - L[p.k]);
    const tbl = g.map((x) => `<tr><td><span class="ai-dot" style="background:${walCol(x.k)}"></span>${esc(x.name)}</td><td class="num"><b>${pct(L[x.k], 0)}</b></td><td class="num">${pct(B[x.k] || 0, 0)}</td></tr>`).join("");
    return `<section class="card ai-o-wal">
      <div class="card-head wrap"><h2>AI 지출은 어느 회사로 가나 <span class="sub">Vercel 개발자 지출 · PNC 소비자 구독 · OpenRouter 두 회사 비교</span></h2></div>
      ${vb}
      ${vb ? `<h3 class="ai-h3">Anthropic과 OpenAI만 비교하면 <span class="sub">OpenRouter 지출 점유율</span></h3>` : ""}
      ${lead(`${md(L.week)} 주간 개발자 지출은 <b>Anthropic ${Math.round(aL)}%</b>, <b>OpenAI ${Math.round(100 - aL)}%</b>로 나뉘었습니다.`)}
      ${stale ? `<div class="ai-warn">OpenRouter가 ${md(L.week)} 주간 이후로 새 자료를 내지 않아 그래프도 거기서 멈춰 있습니다. 최근 흐름은 위 Vercel 그래프에서 확인하는 편이 낫습니다.</div>` : ""}
      ${V.how("두 회사에 쓴 금액만 더해 100%로 놓고 주마다 비교했습니다. 주황색 막대가 길수록 Anthropic 점유율이 높습니다.")}
      <div id="aiWal"></div>
      ${V.read(`OpenAI 점유율은 ${md(pk.week)} 주간에 ${Math.round(100 - walA(pk))}%로 가장 높았고, 마지막 자료에서는 ${Math.round(100 - aL)}%입니다.`, "개발자들은 새 모델이 나오면 곧바로 갈아타기 때문에 이 점유율은 회사 매출보다 먼저 움직입니다. 다만 중개 서비스 한 곳의 자료라 이것만 보고 우열을 가리기는 어렵습니다.")}
      ${more("wal", "자세히 보기 · 모델별 비중, 자료 설명", `<h3 class="ai-h3">모델별 지출 비중 <span class="sub">${md(L.week)} 주와 4주 전(${md(B.week)} 주)</span></h3>
      <div class="ai-tw"><table class="mem-table ai-rep"><thead><tr><th>모델</th><th class="num">${md(L.week)} 주</th><th class="num">4주 전</th></tr></thead><tbody>${tbl}</tbody></table></div>
      <p class="foot-note"><a href="${esc(off.url)}" target="_blank" rel="noopener">OpenRouter</a>가 공개한 그래프에서 숫자를 옮겼습니다. 그래프에 숫자가 적혀 있지 않은 칸은 눈금을 보고 읽어서 실제와 1~2%p쯤 다를 수 있습니다. 토큰에 정가를 곱해 매일 추정하던 점선은 캐시 할인을 반영하지 못해 Anthropic이 10~20%p 높게 나오고 변동도 심해서 이 그래프에서 뺐습니다.</p>`)}
    </section>`;
  }

  // ---------- 1-2a) 회사별 토큰 점유율 (OpenRouter 주간, 상위 9개 회사만 공개. 그 아래는 null = 9위 밖)
  const TCO = [["anthropic", "var(--ai-a)"], ["openai", "var(--ai-o)"], ["google", "var(--ai-g)"], ["deepseek", "var(--ai-d)"]];
  const tshare = (w, k) => (w.authors[k] == null ? null : w.authors[k] / w.total * 100);
  function tokPanels(or, W) {
    const ws = (or.weeks || []).filter((w) => !w.partial).slice(-52), L = ws.at(-1), pick = ["anthropic", "openai", "google", "x-ai", "deepseek"];
    for (const [k] of Object.entries(L.authors).filter(([k]) => k !== "others").sort((a, b) => b[1] - a[1])) if (pick.length < 8 && !pick.includes(k)) pick.push(k);
    const col = { ...Object.fromEntries(TCO), "x-ai": "var(--ai-x)" };
    return V.panels(W, pick.map((k) => {
      const v = ws.map((w) => tshare(w, k)), n = v.at(-1), b4 = v.at(-5), b0 = v[0];
      return { name: an(k), aco: k, color: col[k] || "var(--ink-2)", xs: ws.map((w) => w.week), vals: v,
        lines: [n != null && b4 != null ? `4주 전 대비 ${V.chg(n - b4)}` : n != null ? "4주 전에는 9위 밖" : "지금은 9위 밖", b0 != null ? `${ws.length >= 50 ? "약 1년" : `${ws.length}주`} 전 ${pct(b0)}` : `${ws.length >= 50 ? "약 1년" : `${ws.length}주`} 전 9위 밖`] };
    }), { xl: (s) => ymd(s), miss: "9위 밖" });
  }
  function tokFig(or, W) {
    const ws = (or.weeks || []).filter((w) => !w.partial).slice(-V.fit(W)), ks = ws.map((w) => w.week), rest = (w) => w.total - TCO.reduce((s, [k]) => s + (w.authors[k] || 0), 0);
    return V.fig({ W, aria: "OpenRouter 주간 토큰과 회사별 점유율",
      cols: ks.map((k, i) => ({ ...wcol(k, i, ks), tip: `${md(k)} 주 · 전체 ${Math.round(ws[i].total / 1e12)}조 토큰 · ${Object.entries(ws[i].authors).map(([a, v]) => `${an(a)} ${pct(v / ws[i].total * 100)}`).join(", ")}` })),
      bars: [...TCO.map(([k, c]) => ({ name: an(k), color: c, vals: ws.map((w) => (w.authors[k] || 0) / 1e12) })), { name: "나머지", quiet: true, color: "var(--ai-other)", vals: ws.map((w) => rest(w) / 1e12) }],
      totals: ws.map((w) => String(Math.round(w.total / 1e12))),
      rows: [{ name: "전체(조)", bold: true, vals: ws.map((w) => String(Math.round(w.total / 1e12))) }, ...TCO.map(([k, c]) => ({ name: an(k), color: c, vals: ws.map((w) => (tshare(w, k) == null ? "–" : `${tshare(w, k).toFixed(1)}%`)) })), { name: "나머지", color: "var(--ai-other)", vals: ws.map((w) => `${(rest(w) / w.total * 100).toFixed(1)}%`) }] });
  }
  function tokCard(or) {
    const ws = (or.weeks || []).filter((w) => !w.partial); if (ws.length < 6) return "";
    const L = ws.at(-1), P = ws.at(-5), top = Object.entries(L.authors).filter(([k]) => k !== "others").sort((a, b) => b[1] - a[1])[0], US = ["anthropic", "openai", "google"];
    const g = (L.total / P.total - 1) * 100, us = US.reduce((s, k) => s + (tshare(L, k) || 0), 0), usP = US.reduce((s, k) => s + (tshare(P, k) || 0), 0), aoT = (w) => ((w.authors.anthropic || 0) + (w.authors.openai || 0)) / 1e12;
    return `<section class="card ai-o-tok">
      <div class="card-head wrap"><h2>개발자는 어느 회사 모델을 많이 쓰나 <span class="sub">OpenRouter 토큰 점유율 · 주간</span></h2></div>
      ${lead(`${md(L.week)} 주간에 쓰인 토큰의 <b>${pct(top[1] / L.total * 100)}</b>를 <b>${esc(an(top[0]))}</b> 모델이 처리했습니다. OpenAI는 ${pct(tshare(L, "openai"))}, Anthropic은 ${pct(tshare(L, "anthropic"))}, Google은 ${pct(tshare(L, "google"))}였습니다.`)}
      <h3 class="ai-h3">회사별 점유율, 최근 1년</h3>
      ${V.how("작은 회사의 추세도 보이도록 회사마다 세로 눈금을 다르게 잡았습니다. 회사끼리 비교할 때는 선 높이 대신 큰 숫자를 보면 됩니다. 칸을 누르면 그 회사의 자세한 화면이 열립니다.")}
      <div id="aiTokP"></div>
      <h3 class="ai-h3">전체 토큰과 회사별 점유율</h3>
      ${V.how("막대 높이는 그 주에 쓰인 전체 토큰(조 개)이고, 색으로 회사를 구분했습니다. 정확한 점유율은 막대 바로 아래 표에 있습니다.")}
      <div id="aiTokF"></div>
      ${V.read(`전체 토큰은 4주 전보다 <b class="${g >= 0 ? "up" : "down"}">${Math.abs(g).toFixed(0)}%</b> ${g >= 0 ? "늘었습니다" : "줄었습니다"}. 같은 기간 Anthropic, OpenAI, Google의 합산 점유율은 ${pct(usP)}에서 ${pct(us)}로 ${us >= usP ? "올랐고" : "내렸고"}, Anthropic과 OpenAI가 처리한 토큰은 ${aoT(P).toFixed(0)}조 개에서 ${aoT(L).toFixed(0)}조 개로 ${aoT(L) >= aoT(P) ? "늘었습니다" : "줄었습니다"}.`, "토큰 점유율은 사용량 기준이라 매출과는 다릅니다. DeepSeek처럼 값싼 모델은 개발자들이 아무리 많이 써도 벌어들이는 돈은 얼마 되지 않습니다. 그래도 전체 토큰 사용량이 늘면 GPU를 그만큼 더 돌려야 하니 AI 칩 수요에는 보탬이 됩니다.")}
      <p class="av-note">OpenRouter는 주마다 상위 9개 회사만 공개하기 때문에 9위 밖으로 밀린 주는 선이 끊깁니다. OpenAI, Anthropic, Google이 자사 API로 직접 판매한 물량은 빠져 있습니다. 무료로 풀린 모델이 있으면 한두 주 사이에 점유율이 크게 튈 수 있습니다.</p>
    </section>`;
  }

  // ---------- 1-1b) 분기 매출
  function quarterFig(Q, W) {
    const A = Object.fromEntries((Q.companies.Anthropic?.rows || []).map((r) => [r.q, r])), O = Object.fromEntries((Q.companies.OpenAI?.rows || []).map((r) => [r.q, r])), C = Object.fromEntries((Q.combined || []).map((r) => [r.q, r]));
    const qs = [...new Set([...Object.keys(A), ...Object.keys(O)])].sort().slice(-Math.min(8, V.fit(W, 52)));
    if (qs.length < 2) return "";
    return V.fig({ W, inside: "share", aria: "Anthropic과 OpenAI 분기 매출",
      cols: qs.map((q, i) => ({ label: `${q.slice(-1)}분기`, sub: i === 0 || q.endsWith("Q1") ? `${q.slice(0, 4)}년` : "", faded: !C[q], tip: `${q.slice(0, 4)}년 ${q.slice(-1)}분기 · ${[["Anthropic", A[q]], ["OpenAI", O[q]]].map(([n, r]) => (r ? `${n} ${won(r.usd)}(${r.src}${r.qoq != null ? `, 전분기 대비 ${pp1(r.qoq)}` : ""})` : `${n} 자료 없음`)).join(" · ")}` })),
      bars: [{ name: "Anthropic", color: "var(--ai-a)", vals: qs.map((q) => A[q]?.usd || 0) }, { name: "OpenAI", color: "var(--ai-o)", vals: qs.map((q) => O[q]?.usd || 0) }],
      totals: qs.map((q) => (C[q] ? eok(C[q].usd) : "")),
      rows: [{ name: "Anthropic", color: "var(--ai-a)", vals: qs.map((q) => eok(A[q]?.usd)) }, { name: "OpenAI", color: "var(--ai-o)", vals: qs.map((q) => eok(O[q]?.usd)) },
        { name: "합계", bold: true, vals: qs.map((q) => eok(C[q]?.usd)) }, { name: "전분기 대비", vals: qs.map((q) => pp1(C[q]?.qoq)) }] });
  }
  function quarterCard(Q, warns, rv) {
    if (!Q || !Q.companies) return "";
    const ttm = (rows) => { const r = rows.slice(-4); return r.length === 4 && r.every((x, k) => !k || +x.q.slice(0, 4) * 4 + +x.q.at(-1) - (+r[k - 1].q.slice(0, 4) * 4 + +r[k - 1].q.at(-1)) === 1) ? r.reduce((a, x) => a + x.usd, 0) : null; };
    const pc = (v) => v == null ? "–" : `${v > 0 ? "+" : ""}${v.toFixed(0)}%`;
    const box = (co) => {
      const rows = Q.companies[co]?.rows || [];
      const r = rows.at(-1);
      if (!r) return "";
      const hl = r.hl || {}, f = hl.facts || {};
      const auto = [f.qoq && `전분기 대비 ${f.qoq.value}% 성장(${esc(f.qoq.outlet)})`, f.enterprise && `기업 부문: ‘${esc(f.enterprise.text)}’(${esc(f.enterprise.outlet)})`,
        f.loss && `손실 ${Math.round(+f.loss.value * 10).toLocaleString()}억 달러 보도(${esc(f.loss.outlet)})`, f.drivers && f.drivers.length && `언론이 꼽은 성장 동력: ${f.drivers.map(esc).join("·")}`].filter(Boolean);
      const facts = (r.facts || []).map(esc).concat(r.facts && r.facts.length ? [] : auto);
      const heads = (hl.heads || []).slice(0, 4).map((h) => `<li><a href="${esc(h.link)}" target="_blank" rel="noopener noreferrer">${esc(h.title)}</a> <span class="muted">${esc(h.outlet)} · ${ymd(h.date)}</span></li>`).join("");
      const prevQ = rows.at(-2);
      return `<div class="aq-co" style="--c:${CO[co].c}"><div class="aq-h"><span class="ai-dot" style="background:${CO[co].c}"></span><b>${co}</b> <span class="muted">${esc(r.q.replace("Q", "년 ").replace(/^(\d+)년 (\d)$/, "$1년 $2분기"))} · ${esc(r.src)}${r.date ? " · " + ymd(r.date) + " 보도" : ""}</span></div>
        <div class="aq-v"><b>${won(r.usd)}</b><span>전분기 대비 <b class="${(r.qoq ?? 0) >= 0 ? "up" : "down"}">${pc(r.qoq)}</b>${r.qoq_prev != null ? ` <small>(직전 분기 ${pc(r.qoq_prev)})</small>` : ""}${r.yoy != null ? ` · 전년 대비 <b>${pc(r.yoy)}</b>` : ""}</span></div>
        ${prevQ ? `<div class="aq-trend">${rows.slice(-4).map((x) => `${x.q.slice(2).replace("Q", ".")}Q ${Math.round(x.usd / 1e8)}억`).join(" → ")}${ttm(rows) ? ` · 최근 4분기 합계 <b>${won(ttm(rows))}</b>` : ""} · 마지막 분기 × 4 = 연환산 약 ${won(r.usd * 4)}</div>` : ""}
        ${facts.length ? `<ul class="aq-facts">${facts.map((x) => `<li>${x}</li>`).join("")}</ul>` : ""}
        ${heads ? `<details class="aq-heads"><summary>주요 보도 ${(hl.heads || []).length}건</summary><ul>${heads}</ul></details>` : ""}</div>`;
    };
    const C = Q.combined || [], c = C.at(-1);
    // 분기별 표: 한 회사만 있는 분기까지 모두(막대에서 잘린 과거 분기도 여기서 본다)
    const RA = Object.fromEntries((Q.companies.Anthropic?.rows || []).map((r) => [r.q, r])), RO = Object.fromEntries((Q.companies.OpenAI?.rows || []).map((r) => [r.q, r]));
    const CB = Object.fromEntries(C.map((x) => [x.q, x]));
    const allQ = [...new Set([...Object.keys(RA), ...Object.keys(RO)])].sort().reverse();
    const cell = (r) => r ? `${won(r.usd)}${r.qoq != null ? ` <small class="${r.qoq >= 0 ? "up" : "down"}">${pc(r.qoq)}</small>` : ""}${r.src === "S-1 계산" ? "*" : ""}` : "–";
    const rowsT = allQ.map((q) => { const x = CB[q]; return `<tr><td>${esc(q)}</td><td class="num">${cell(RA[q])}</td><td class="num">${cell(RO[q])}</td><td class="num">${x ? `<b>${won(x.usd)}</b>` : "–"}</td><td class="num">${x ? pc(x.qoq) : "–"}</td><td class="num">${x ? `${x.a_share.toFixed(0)} : ${(100 - x.a_share).toFixed(0)}` : "–"}</td></tr>`; }).join("");
    const gap = (warns || []).filter((w) => w.kind === "gap");
    return `<section class="card ai-o-q">
      <div class="card-head wrap"><h2>실제로 번 돈도 늘고 있나 <span class="sub">분기 매출 · 단위 억 달러</span></h2></div>
      ${gap.length ? `<div class="ai-warn aq-gap"><b>⚠️ 보도는 나왔지만 표에 넣지 못한 실적</b><ul>${gap.map((w) => `<li>${esc(w.msg)}</li>`).join("")}</ul></div>` : ""}
      ${c ? lead(`${esc(c.q.slice(-1))}분기 두 회사 매출 합계는 <b>${won(c.usd)}</b>로, 전분기보다 <b class="${(c.qoq ?? 0) >= 0 ? "up" : "down"}">${pc(c.qoq == null ? null : Math.abs(c.qoq)).replace("+", "")}</b> ${(c.qoq ?? 0) >= 0 ? "늘었습니다" : "줄었습니다"}. 이 가운데 ${c.a_share >= 50 ? `${c.a_share.toFixed(0)}%가 Anthropic` : `${(100 - c.a_share).toFixed(0)}%가 OpenAI`} 매출입니다.`) : ""}
      ${V.how("ARR은 최근 매출을 1년 치로 환산한 추정치이고, 이 그래프는 석 달 동안 실제로 벌어들인 매출입니다. 막대 높이가 두 회사 합계, 막대 안 숫자가 회사별 비중입니다. 흐린 막대는 OpenAI 분기 매출이 알려지지 않아 Anthropic만 그린 분기입니다.")}
      <div id="aiQ"></div>
      ${c ? V.read(C.length > 2 && c.qoq != null && C.at(-2).qoq != null ? `합계 매출의 전분기 대비 증가율은 ${pc(C.at(-2).qoq)}에서 ${pc(c.qoq)}로 ${c.qoq < C.at(-2).qoq ? "낮아졌습니다" : "높아졌습니다"}. Anthropic 비중은 ${Math.abs(c.a_share - C.at(-2).a_share) < 1 ? `${c.a_share.toFixed(0)}%로 직전 분기와 비슷합니다` : `${C.at(-2).a_share.toFixed(0)}%에서 ${c.a_share.toFixed(0)}%로 바뀌었습니다`}.` : "", "ARR은 느는데 분기 매출이 따라오지 못하면 ARR이 부풀려졌을 수 있습니다. 둘이 함께 늘어야 실제로 성장하고 있다고 볼 수 있습니다. Anthropic은 클라우드 파트너가 판 금액을 전액 매출로 잡고 OpenAI는 파트너 몫을 빼고 잡기 때문에, 이 그래프에서는 Anthropic이 실제보다 커 보입니다.") : ""}
      ${more("q", "자세히 보기 · 회사별 실적 내용, 상장 서류, 분기별 표", `<div class="aq-cos">${box("OpenAI")}${box("Anthropic")}</div>
      ${s1Box((rv.filings || {}).Anthropic)}
      ${newsQ(rv, Q)}
      ${rowsT ? `<h3 class="ai-h3">분기별 매출과 합계 <span class="sub">작은 글씨는 전분기 대비 증감률 · 비중은 Anthropic : OpenAI 순서 · 합계는 두 회사 매출을 모두 아는 분기만</span></h3><div class="ai-tw"><table class="mem-table ai-rep"><thead><tr><th>분기</th><th class="num">Anthropic</th><th class="num">OpenAI</th><th class="num">합계</th><th class="num">합계 전분기 대비</th><th class="num">비중</th></tr></thead><tbody>${rowsT}</tbody></table></div>` : ""}
      <p class="foot-note">S-1 공시가 있는 분기는 공시 수치를 쓰고, 없는 분기는 여러 매체가 함께 보도한 수치를 씁니다. ‘확인된 보도’는 사람이 출처를 확인해 넣은 수치이고, ‘기사 자동 판독’은 매일 구글 뉴스에서 자동으로 읽어 온 수치입니다. 두 회사는 매출을 잡는 방식(총액·순액)이 달라서 <b>합계는 참고용</b>입니다. 매일 09:20·18:20 KST에 새 분기 실적 보도가 나왔는지 확인해 이 표와 텔레그램 알림에 반영하고, 보도가 나왔는데도 표에 넣지 못했으면 카드 맨 위에 경고를 띄웁니다.</p>`)}
    </section>`;
  }

  // Anthropic S-1(상장 서류) — 2026-11-11 'Anthropic 실제 분기 매출' 카드를 분기 실적 카드로 합치며 옮긴 내용(런레이트·채워질 칸·서류 이력·출처)
  function s1Box(fa) {
    if (!fa) return "";
    const runBox = fa.run_rate ? `<div class="ai-run"><span>S-1 공시 런레이트</span><b>${won(fa.run_rate.usd)}</b><em>${ymd(fa.run_rate.date)} 기준 · 최근 28일 사용료 × 13 + 월 구독료 × 12</em></div>` : "";
    const hist = (fa.history || []).map((h) => `${h.form} ${ymd(h.filed)}`).join(" → ");
    const pend = (fa.pending || []).map((p) => `<li><b>${esc(p.what)}</b> ${esc(p.note)}</li>`).join("");
    const srcs = (fa.sources || []).map((x) => `<a href="${esc(x.u)}" target="_blank" rel="noopener">${esc(x.t)}</a>`).join(", ");
    const est = (fa.quarters || []).filter((q) => q.kind !== "reported").map((q) => `<b>*${esc(q.q)}</b>: ${esc(q.where)}.`).join(" ");
    return `<h3 class="ai-h3">Anthropic 상장 서류(S-1) <span class="sub">${esc(fa.doc)} · 감사받은 공시 수치</span></h3>
      ${runBox}
      <p class="foot-note">Anthropic 막대는 S-1 공시 수치로 그렸습니다(표에서 * 표시가 붙은 수치는 서류에 적힌 문구로 계산). ${est} 매출 인식 기준: ${esc(fa.basis)}.
        ${fa.auto ? `SEC EDGAR에서 <b>매일 자동 확인</b>합니다. 수정 S-1이나 최종 투자설명서가 올라오면 다음 수집 때 바로 반영합니다.${hist ? ` 반영된 서류: ${esc(hist)}.` : ""}` : "SEC 자동 수집에 실패해 직접 입력한 수치를 대신 씁니다."}
        자료: <a href="${esc(fa.url)}" target="_blank" rel="noopener">SEC EDGAR</a>${srcs ? ` · 정리 ${srcs}` : ""}.</p>
      ${pend ? `<div class="ai-warn"><b>수정 S-1에서 채워질 항목</b><ul class="ai-pend">${pend}</ul></div>` : ""}`;
  }
  // 기사에서 읽은 분기 매출(두 회사) — 표의 값과 같은지, 전망인지, 몇 분기인지 못 읽었는지까지 빠짐없이
  function newsQ(rv, Q) {
    const nq = (rv.news || []).filter((g) => CO[g.company] && g.metric === "quarter");
    if (!nq.length) return "";
    const li = nq.map((g) => {
      const t = g.quarter && (Q.companies[g.company]?.rows || []).find((x) => x.q === g.quarter);
      const tag = g.kind === "target" ? "전망" : !g.quarter ? "분기 미상" : t && Math.abs(t.usd - g.usd) <= 0.05 * t.usd ? "표와 같음" : t ? `표 ${won(t.usd)}와 다름` : "새 수치";
      return `<li><span class="ai-dot" style="background:${CO[g.company].c}"></span><b>${g.company} ${g.quarter ? esc(g.quarter) + " " : ""}${won(g.usd)}</b> <span class="ai-ntag ${g.kind}">${tag}</span> ${ymd(g.date)} · ${g.outlets.length}곳 보도${g.corroborated ? ` (+다른 매체 ${g.corroborated.length}곳 확인)` : ""}${g.superseded ? " · 정정됨" : ""} · <a href="${esc(g.link)}" target="_blank" rel="noopener noreferrer" ${tipAttr(g.title + " · " + g.outlets.join(", "))}>${esc(g.outlets[0])} ↗</a></li>`;
    }).join("");
    return `<details class="aq-heads"><summary>기사에서 읽은 분기 매출 ${nq.length}건 <span class="muted">구글 뉴스 자동 판독 · 미검증</span></summary><ul class="ai-nq">${li}</ul></details>`;
  }



  // '오픈/클로즈드로 분류된 몫 중 오픈웨이트 비율'(미분류·10위 밖은 분모에서 뺀다).
  const openRatio = (o, c) => (o != null && c != null && o + c > 0 ? (o / (o + c)) * 100 : null);
  // ---------- 용어 풀이 (2026-11-17 사용자 요청): AI 탭 맨 아래(#aiGloss, 인프라·반도체 카드 뒤). 자료와 무관한 고정 글.
  const GLOSS = [
    ["매출 지표", [
      ["런레이트 (연환산 매출, run rate)", "최근 짧은 기간의 매출을 1년 치로 환산한 수치입니다. 보통 <b>최근 한 달 매출에 12를 곱하고</b>, 회사에 따라 4주 매출 × 13이나 1주 매출 × 52를 쓰기도 합니다. 지난 1년 동안 실제로 번 돈이 아니라 지금 속도가 1년 내내 이어진다고 가정한 매출이라, 런레이트가 810억 달러면 한 달에 약 67억 달러를 벌고 있다고 보면 됩니다. 성장이 빠른 회사일수록 지난 12개월 실제 매출보다 훨씬 크게 나옵니다."],
      ["ARR (연간 반복 매출)", "구독이나 약정처럼 해마다 반복해서 들어오는 매출만 연환산한 수치로, 일회성 매출은 뺍니다. 원래는 런레이트보다 좁은 개념인데, AI 회사들이 API 사용료처럼 쓴 만큼 내는 매출까지 넣다 보니 런레이트와 거의 같은 말로 쓰일 때가 많습니다. 그래서 이 탭은 둘을 한 선에 그리고 표의 ‘종류’ 칸에서 구분합니다."],
      ["S-1 공시 런레이트", "Anthropic이 상장 신고 서류(S-1)에 적은 런레이트로, <b>최근 28일 사용료 × 13 + 월 구독료 × 12</b>로 계산합니다. 회사가 법적 책임을 지고 낸 수치라 언론 보도보다 믿을 만합니다. 그래서 서류에 금액이 실리면 그래프의 마지막 점으로 넣습니다."],
      ["분기 매출 (실적)", "석 달 동안 회계상 실제로 인식한 매출로, 런레이트를 4로 나눈 금액과는 다릅니다. 매출이 계속 늘고 있는 회사는 분기 매출에 4를 곱해도 분기 말 런레이트에 못 미치는데, 그 차이가 클수록 해당 분기에 빠르게 성장했다고 보면 됩니다."],
      ["총액 방식, 순액 방식", "클라우드 파트너(아마존·구글·마이크로소프트)를 통해 팔린 금액을 어디까지 매출로 잡느냐의 차이입니다. <b>총액 방식</b>은 고객이 낸 금액을 전부 매출로 잡고 파트너 몫은 비용으로 처리합니다(Anthropic). <b>순액 방식</b>은 파트너 몫을 뺀 금액만 매출로 잡습니다(OpenAI). 똑같이 팔아도 총액 방식의 매출이 더 크게 나오니, 두 회사를 그대로 비교하거나 더하면 안 됩니다."],
      ["연말 목표", "회사가 투자를 유치하면서 투자자에게 밝힌 연말 런레이트 기대치입니다. 실적이 아닌 전망이라 그래프에서는 속이 빈 점과 점선으로 표시합니다."],
      ["신뢰도 (확실·유력·추측·공시)", "Epoch AI가 수치마다 매긴 신뢰 등급(Confident, Likely, Speculative)을 그대로 옮겼습니다. 회사 발표처럼 출처가 분명하면 <b>확실</b>을 받고, 간접 근거로 추정한 수치일수록 <b>유력</b>, <b>추측</b>으로 내려갑니다. <b>공시</b>는 상장 서류에 실린 수치에 이 탭이 따로 붙이는 등급입니다."],
      ["보간", "보도와 보도 사이에 비어 있는 날의 수치를 추정해 채우는 방법입니다. 두 회사는 보도 날짜가 서로 달라서 합산하려면 날짜부터 맞춰야 합니다. 이 탭은 그 사이에 매출이 <b>매일 같은 비율로 늘었다</b>고 가정합니다(로그 보간)."],
      ["전분기 대비 (QoQ)", "직전 분기보다 몇 % 늘었는지를 나타냅니다. 계절을 타는 업종은 보통 1년 전 같은 분기와 비교(YoY)하지만, AI 회사는 워낙 빠르게 성장해서 전분기와 비교해야 흐름이 더 잘 보입니다."],
    ]],
    ["성장 속도 (기울기)", [
      ["기울기 (미분값)", "그래프가 얼마나 가파르게 오르는지를 숫자로 나타낸 것으로, 이 탭에서는 ‘한 달에 몇 %씩 늘었는지’로 표시합니다. 매출이 계속 늘어도 기울기가 낮아지면 성장이 둔화하고 있다고 봅니다."],
      ["월 성장률", "직전 3개월 동안 매달 평균 몇 %씩 늘었는지를 나타냅니다. <b>(현재 매출 ÷ 3개월 전 매출)의 세제곱근 − 1</b>로 계산하고, 3개월 만에 두 배가 됐다면 월 성장률은 약 26%입니다(1.26 × 1.26 × 1.26 ≈ 2). 보도 간격이 들쭉날쭉해 한 구간만 보면 숫자가 튀기 때문에 3개월 평균을 씁니다."],
      ["월 증가액", "직전 3개월 동안 매출이 한 달에 평균 얼마씩 늘었는지를 금액으로 나타냅니다. 회사가 커지면 성장률이 떨어져도 증가액은 늘 수 있습니다. 성장률이 꺾였는데도 증가액이 버티고 있다면, 비율로는 둔화했어도 금액으로는 아직 견조하게 성장하고 있다고 보면 됩니다."],
      ["두 배 걸리는 기간", "지금의 월 성장률이 그대로 이어질 때 매출이 두 배가 되기까지 걸리는 개월 수입니다. ln 2 ÷ ln(1 + 월 성장률)로 계산하며, 월 12%면 약 6.1개월, 월 26%면 약 3개월입니다."],
      ["가속, 둔화", "최근 월 성장률을 약 3개월 전과 비교해 붙이는 표시입니다. 1.5%p 이상, 또는 기존 수치의 20% 이상 달라졌을 때만 붙이고, 변화가 그보다 작으면 ‘비슷’으로 둡니다."],
    ]],
    ["토큰과 모델", [
      ["토큰", "AI 모델이 글을 읽고 쓰는 단위입니다. 영어는 4글자(단어 0.75개)쯤이 1토큰이고, 한국어는 같은 내용이라도 토큰이 더 많이 듭니다. AI 회사들은 대부분 100만 토큰 단위로 요금을 매깁니다."],
      ["입력, 출력, 캐시 토큰", "<b>입력</b>은 질문이나 자료처럼 모델에 넣는 글이고, <b>출력</b>은 모델이 써 내는 글입니다. 출력은 연산이 더 많이 들어서 보통 입력보다 몇 배 비쌉니다. <b>캐시</b>는 앞에서 이미 읽은 내용을 똑같이 다시 넣을 때 요금을 할인해 주는 토큰입니다."],
      ["오픈웨이트 모델", "학습을 마친 모델의 가중치(모델 본체)를 공개해서 누구나 내려받아 자기 서버에서 돌릴 수 있는 모델입니다. DeepSeek·Qwen·Llama 등이 대표적입니다. 학습 데이터와 코드까지 공개하는 ‘오픈소스’와는 다릅니다. 이 탭은 Hugging Face에 가중치가 올라와 있으면 오픈웨이트로 분류합니다."],
      ["클로즈드 모델", "가중치를 공개하지 않아 만든 회사의 API로만 쓸 수 있는 모델입니다. GPT·Claude·Gemini의 상위 모델이 여기에 들어가고, 대체로 성능이 앞서는 대신 비쌉니다."],
      ["토큰 비중, 지출 비중", "<b>토큰 비중</b>은 사용량 기준, <b>지출 비중</b>은 금액 기준 점유율입니다. 값싼 오픈웨이트는 많이 써도 돈이 별로 들지 않고, 비싼 클로즈드는 조금만 써도 돈이 많이 듭니다. 그래서 두 비중이 벌어질수록 토큰당 가격 차이도 크다고 보면 됩니다."],
      ["OpenRouter · Vercel AI Gateway", "여러 회사의 AI 모델을 한곳에서 골라 쓸 수 있게 해 주는 중개 서비스입니다. 모델별 사용량을 공개해서 개발자들이 어떤 모델을 고르는지 볼 수 있습니다. 다만 OpenAI·Anthropic·구글이 자사 API로 직접 판매한 물량은 빠져 있어 시장 전체를 대표하지는 않습니다."],
      ["무료판", "OpenRouter가 사용량을 제한해 무료로 제공하는 버전입니다. 같은 모델이라도 유료판과 따로 집계하기 때문에 순위에도 따로 나옵니다."],
      ["토큰 가격 지수 (SDLLMTK)", "Silicon Data가 매일 발표하는 LLM 추론 가격 지수로, 단위는 100만 토큰당 달러입니다. <b>전체 혼합</b>은 실제 사용량으로 가중평균한 지수라, 업체가 가격을 내리지 않아도 사용자가 싼 모델로 갈아타면 내려갑니다. 오픈웨이트 지수와 클로즈드 지수를 함께 보면 업체가 가격을 내렸는지, 사용자가 싼 모델로 갈아탔는지 구분할 수 있습니다."],
      ["가격 배수", "클로즈드 지수를 오픈웨이트 지수로 나눈 수치로, 클로즈드 모델이 몇 배 비싼지 알 수 있습니다. 배수가 커지면서 오픈웨이트 비중까지 함께 늘면 사용자들이 싼 모델로 빠르게 갈아타고 있다고 보면 됩니다."],
    ]],
    ["인프라와 반도체", [
      ["설비투자 (capex)", "공장·데이터센터·서버처럼 오래 쓰는 자산을 사들이는 데 쓰는 돈입니다. 이 탭은 빅테크 5사 현금흐름표의 ‘유형자산 취득’ 금액을 씁니다. AI 칩과 데이터센터 수요가 가장 직접 드러나는 지표입니다."],
      ["GPU 시간당 임대료", "AI 칩(GPU) 1장을 1시간 빌리는 가격입니다. 시장 중앙값은 Vast.ai에 올라온 매물 가격의 중앙값이고, 정가는 RunPod와 Shadeform에 올라온 클라우드 업체들이 공개한 가격입니다. 빌릴 수 있는 GPU가 줄면서 임대료가 오르면 공급이 빠듯해지고 있다고 보면 됩니다."],
      ["스팟가", "클라우드 회사가 남는 서버를 싸게 빌려줄 때 받는 가격입니다. 수요가 몰리면 오르고, 회사가 서버를 회수하면 쓰던 도중에 끊길 수도 있습니다. 정가보다 수요 변화에 빨리 반응합니다."],
      ["A100 · H100 · B200", "엔비디아의 데이터센터용 AI 칩입니다. A100(2020년), H100(2022년), B200(2024년 발표) 순으로 나왔고, 최신 세대일수록 빠르고 비쌉니다."],
      ["현물가, 계약가", "<b>현물가</b>는 대리점과 중개상이 그때그때 거래하는 가격이고, <b>계약가</b>는 메모리 회사와 대형 고객이 분기마다 정하는 가격입니다. 현물가가 먼저 움직이고 계약가가 뒤따르는 일이 많아서 현물가를 선행 지표로 봅니다."],
      ["D램(DDR4, DDR5), 낸드", "<b>D램</b>은 컴퓨터가 작업하는 동안 데이터를 잠시 올려 두는 메모리로, DDR5가 최신 규격이고 DDR4가 이전 규격입니다. <b>낸드</b>는 전원을 꺼도 데이터가 남는 저장용 메모리로, SSD에 들어갑니다."],
    ]],
  ];
  function glossary() {
    return `<section class="card ai-gloss" id="aiGlossCard" data-fold="closed">
      <div class="card-head wrap"><h2>용어 풀이 <span class="sub">AI 시장 탭에 나오는 용어와 계산법</span></h2></div>
      <div class="guide-body ai-gl">${GLOSS.map(([g, xs]) => `<div><h3 class="ai-h3">${g}</h3><dl>${xs.map(([t, d]) => `<div><dt>${t}</dt><dd>${d}</dd></div>`).join("")}</dl></div>`).join("")}</div>
    </section>`;
  }

  // ---------- 2-0) 토큰 가격 지수 (Silicon Data, 2026-11-17 사용자 요청): 100만 토큰당 달러, 매일. 공개 페이지에서 쌓은 기록.
  const SDK = { prop: { n: "클로즈드", c: "var(--ai-closed)" }, blend: { n: "전체 혼합", c: "var(--ink)" }, open: { n: "오픈웨이트", c: "var(--ai-open)" } };
  function pricePanels(si, W) {
    const h = (si.history || []).filter((x) => x.blend && x.open && x.prop);
    if (h.length < 2) return "";
    return V.panels(W, Object.entries(SDK).map(([k, s]) => ({ name: s.n, color: s.c, xs: h.map((x) => x.date), vals: h.map((x) => x[k]), fmt: (v) => `$${v.toFixed(2)}`, lines: [`${md(h[0].date)} $${h[0][k].toFixed(2)}`] })), { xl: (s) => md(s) });
  }
  function priceBox(si) {
    const h = ((si && si.history) || []).filter((x) => x.blend && x.open && x.prop);
    if (!h.length) return "";
    const L = h.at(-1), base = h.find((x) => Date.parse(x.date) >= Date.parse(L.date) - 7 * 864e5) || h[0];
    const ch = (k) => { if (base === L) return ""; const d = (L[k] / base[k] - 1) * 100; return ` <b class="${d >= 0 ? "up" : "down"}">${d >= 0 ? "▲" : "▼"}${Math.abs(d).toFixed(1)}%</b>`; };
    const days = Math.round((Date.parse(L.date) - Date.parse(base.date)) / 864e5);
    return `<h3 class="ai-h3">토큰 가격 지수 <span class="sub">Silicon Data · 100만 토큰당 달러 · ${md(L.date)} 기준${days ? ` · 증감은 ${days}일 전 대비` : ""}</span></h3>
      <div class="ai-oc">
        <div class="ai-ock" style="border-left-color:var(--ai-closed)"><span>클로즈드</span><b>$${L.prop.toFixed(2)}</b><small>Proprietary LLM Token Index${ch("prop")}</small></div>
        <div class="ai-ock" style="border-left-color:var(--ai-open)"><span>오픈웨이트</span><b>$${L.open.toFixed(2)}</b><small>Open LLM Token Index${ch("open")}</small></div>
        <div class="ai-ock" style="border-left-color:var(--ink)"><span>전체 혼합(SDLLMTK)</span><b>$${L.blend.toFixed(2)}</b><small>실제 사용량으로 가중평균${ch("blend")}</small></div>
      </div>
      ${V.how("칸마다 세로 눈금이 다릅니다. 선이 내려갈수록 토큰 가격이 싸지고 있습니다.")}
      <div id="aiPrice"></div>
      <p class="foot-note">Silicon Data가 매일 발표하는 LLM 추론 가격 지수입니다. 이 지수로 보면 클로즈드 모델이 오픈웨이트보다 ${(L.prop / L.open).toFixed(1)}배 비쌉니다. <b>전체 혼합</b>은 실제 사용량으로 가중평균해서, 업체가 가격을 내리지 않아도 사용자가 싼 모델로 갈아타면 내려갑니다. 그래서 전체 혼합만 내려가고 나머지 두 지수가 그대로라면 싼 모델로 갈아탄 영향으로 보면 됩니다. 정식 자료(API, 블룸버그 SDLLMTK)는 유료라서 <a href="${esc(si.url)}" target="_blank" rel="noopener">상품 페이지</a>에 공개된 최근 7일 수치를 하루 두 번 받아 모으고 있고, ${ymd(h[0].date)}부터 기록이 있습니다.</p>`;
  }

  // ---------- 2) 오픈웨이트 vs 클로즈드(토큰·지출)
  // 오픈웨이트 vs 클로즈드 한 그래프: 위 줄 = 토큰(OpenRouter 주간, 모든 모델), 아래 줄 = 지출(Vercel 매일을 주 평균).
  // 줄마다 아래 청록이 오픈웨이트, 위 남색이 클로즈드(합 100%). 둘 다 '분류된 몫 중 비율'로 같은 기준이다.
  // 지출은 공개하는 곳이 Vercel뿐이라 그 값을 쓰고, 토큰은 더 넓게 세는 OpenRouter를 쓴다(2026-11-02 사용자: 중복 합치기).
  function costWeeks(vc, weeks) {
    const enough = (o, c) => o != null && c != null && o + c >= 30;   // 분류된 몫이 30% 미만인 날은 튄다(8월~9월 초)
    const days = (vc && vc.history || []).filter((h) => enough(h.open_cost, h.closed_cost));
    return weeks.map((w) => {
      const end = new Date(Date.parse(w + "T00:00:00Z") + 7 * 864e5).toISOString().slice(0, 10);
      const ds = days.filter((h) => h.day >= w && h.day < end);
      return ds.length ? { v: ds.reduce((t, h) => t + openRatio(h.open_cost, h.closed_cost), 0) / ds.length, n: ds.length } : null;
    });
  }
  // 월별 오픈웨이트 비중(2026-11-02 사용자: 시타델 그림처럼 막대 + 선, 축은 0~100% 하나).
  // 막대 = 토큰 비중(OpenRouter 주간을 달로 평균, 실측 주는 실측값), 선 = 지출 비중(Vercel 매일을 달로 평균).
  function openMonths(or, vc) {
    const act = Object.fromEntries((or.open_history || []).map((h) => [h.week, h.open_pct]));
    const M = {};
    const at = (k) => (M[k] = M[k] || { m: k, tok: [], cost: [] });
    for (const e of or.open_est || []) {
      const v = act[e.week] != null ? act[e.week] : e.open_pct;
      if (v != null) at(e.week.slice(0, 7)).tok.push({ v, partial: !!e.partial });
    }
    for (const h of (vc && vc.history) || []) {
      if (h.open_cost == null || h.closed_cost == null || h.open_cost + h.closed_cost < 30) continue;
      at(h.day.slice(0, 7)).cost.push(openRatio(h.open_cost, h.closed_cost));
    }
    const avg = (a) => (a.length ? a.reduce((t, x) => t + x, 0) / a.length : null);
    const ks = Object.keys(M).sort().slice(-13);
    const nowM = new Date(Date.now() + 9 * 36e5).toISOString().slice(0, 7);   // 한국 날짜 기준 이번 달
    return ks.map((k) => {
      const full = M[k].tok.filter((x) => !x.partial);
      const tw = full.length ? full : M[k].tok;   // 진행 중인 주만 있는 달은 그 주 추정값
      return { m: k, tok: avg(tw.map((x) => x.v)), tn: tw.length, cost: avg(M[k].cost), cn: M[k].cost.length, partial: k >= nowM };
    });
  }
  // 오픈웨이트 비중: 토큰(OpenRouter)과 지출(Vercel)을 같은 0~100% 눈금에 두 선으로, 값은 아래 표로. by = "week" | "month"
  function openFig(or, vc, W, by) {
    let R;
    if (by === "month") R = openMonths(or, vc).slice(-V.fit(W, 46)).map((d, i) => ({ c: mcol(d.m, i), tok: d.tok, cost: d.cost }));
    else {
      const est = (or.open_est || []).filter((e) => e.open_pct != null && !e.partial).slice(-V.fit(W)), ks = est.map((e) => e.week), act = Object.fromEntries((or.open_history || []).map((h) => [h.week, h.open_pct])), cost = costWeeks(vc, ks);
      R = est.map((e, i) => ({ c: wcol(e.week, i, ks), tok: act[e.week] ?? e.open_pct, cost: cost[i] ? cost[i].v : null }));
    }
    if (R.length < 2) return "";
    const r0 = (v) => (v == null ? "–" : `${Math.round(v)}%`);
    return V.fig({ W, ymax: 100, unit: "%", H: 150, aria: "오픈웨이트 모델의 토큰 비중과 지출 비중",
      cols: R.map((r) => ({ ...r.c, tip: `${r.c.label}${by === "month" ? "" : " 주"} · 오픈웨이트 토큰 비중 ${r0(r.tok)}, 지출 비중 ${r0(r.cost)}` })),
      lines: [{ name: "토큰", color: "var(--ai-open)", vals: R.map((r) => r.tok) }, { name: "지출", color: "var(--ink)", vals: R.map((r) => r.cost) }],
      rows: [{ name: "토큰", color: "var(--ai-open)", vals: R.map((r) => r0(r.tok)) }, { name: "지출", color: "var(--ink)", vals: R.map((r) => r0(r.cost)) }] });
  }

  // ---------- 3) 상위 모델 순위 변화(범프 차트): 최근 13주, 1~9위 + '9위 밖'
  const RISE_COL = ["#e4572e", "#0f9488", "#7048c4", "#d99a00", "#2a78d6", "#c2185b"];
  // 최근 back주 안에 상위 9개였는데 지금은 빠진 모델(가장 최근 순위)
  function droppedOut(rc) {
    const fw = (rc.weeks || []).filter((w) => !w.partial);
    if (fw.length < 2) return [];
    const now = new Set(fw.at(-1).models.map((m) => m.slug)), out = new Map();
    for (const w of fw.slice(-1 - rc.back, -1)) for (const m of w.models) if (!now.has(m.slug)) out.set(m.slug, { slug: m.slug, rank: m.rank, week: w.week });
    return [...out.values()].sort((a, b) => a.rank - b.rank);
  }
  const RANK_WEEKS = 8;   // 그래프는 최근 8주만(더 길면 모델 교체가 잦아 선이 엉킨다)
  function rankChart(rc, W) {
    const weeks = (rc.weeks || []).filter((w) => !w.partial).slice(-RANK_WEEKS);
    if (weeks.length < 2) return "";
    const last = weeks.at(-1), info = rc.info || {};
    const riseIdx = Object.fromEntries((rc.risers || []).slice(0, RISE_COL.length).map((r, i) => [r.slug, i]));
    const OUT = 10, narrow = W < 520;
    const P = { l: 34, r: Math.round(Math.min(230, W * (narrow ? 0.46 : 0.34))), t: 10, b: 24 };
    const H = P.t + P.b + OUT * (narrow ? 25 : 28);
    const n = weeks.length, X = (i) => P.l + (i / (n - 1)) * (W - P.l - P.r), Y = (r) => P.t + (r - 0.5) * ((H - P.t - P.b) / OUT);
    const rankOf = (w, s) => { const m = w.models.find((x) => x.slug === s); return m || null; };
    let g = "";
    for (let r = 1; r <= OUT; r++) g += `<text x="${P.l - 8}" y="${Y(r) + 4}" text-anchor="end" class="ai-tk">${r === OUT ? "밖" : r + "위"}</text>`;
    g += `<line x1="${P.l}" x2="${W - P.r}" y1="${(Y(9) + Y(10)) / 2}" y2="${(Y(9) + Y(10)) / 2}" class="ai-grid mid"/>`;
    weeks.forEach((w, i) => { if ((n - 1 - i) % (narrow ? 3 : 1) === 0) g += `<text x="${X(i)}" y="${H - 7}" text-anchor="middle" class="ai-tk">${md(w.week)}</text>`; });
    // 지금 상위 9개는 굵게, 최근 몇 주 사이 상위권에서 밀려난 모델만 옅은 점선으로(오래전 것까지 그리면 선이 엉킨다)
    const now = last.models.map((m) => m.slug);
    const gone = droppedOut(rc).map((d) => d.slug);
    const lineOf = (s, col, wd, op, dash) => {
      const pts = weeks.map((w, i) => { const m = rankOf(w, s); return [X(i), Y(m ? m.rank : OUT), m]; });
      // 처음 9위 안에 든 주 바로 전부터 그린다(그 전은 '밖'이 계속 이어져 겹치기만 함)
      const first = pts.findIndex((p) => p[2]);
      const seg = pts.slice(Math.max(0, first - 1));
      const nm = (info[s] || {}).name || s;
      return `<polyline fill="none" stroke="${col}" stroke-width="${wd}" stroke-opacity="${op}" stroke-linejoin="round" stroke-linecap="round"${dash ? ' stroke-dasharray="4 4"' : ""} points="${seg.map((p) => p[0].toFixed(1) + "," + p[1].toFixed(1)).join(" ")}"/>`
        + seg.filter((p) => p[2]).map((p) => `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="${wd + 1.2}" fill="${col}" fill-opacity="${op}" stroke="var(--surface)" stroke-width="1.2" ${tipAttr(`${nm} · ${weeks[pts.indexOf(p)].week} 주 · ${p[2].rank}위 · 전체 토큰의 ${pct(p[2].pct)}`)}/>`).join("");
    };
    let s = gone.map((x) => lineOf(x, "var(--muted)", 1.6, 0.7, true)).join("");
    const order = [...now].sort((a, b) => (a in riseIdx) - (b in riseIdx));   // 뜨는 모델을 맨 위에 그린다
    for (const x of order) s += x in riseIdx ? lineOf(x, RISE_COL[riseIdx[x]], 3, 1) : lineOf(x, "var(--ink-2)", 1.8, 0.55);
    // 오른쪽 이름표
    const maxCh = Math.floor((P.r - 14) / 7.2);
    const cut = (t) => t.length > maxCh ? t.slice(0, maxCh - 1) + "…" : t;
    let lb = "";
    for (const m of last.models) {
      const ri = riseIdx[m.slug], it = info[m.slug] || {};
      const col = ri == null ? "var(--ink-2)" : RISE_COL[ri];
      lb += `<text x="${W - P.r + 8}" y="${Y(m.rank) + 4}" class="ai-rl${ri == null ? "" : " up"}" fill="${col}" ${tipAttr(`${it.name} · ${pct(m.pct)} · ${{ open: "오픈웨이트", closed: "클로즈드" }[it.cls] || "미분류"}`)}>${esc(cut(it.name || m.slug))}</text>`;
    }
    return `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" class="ai-svg" role="img" aria-label="상위 모델 순위 변화">${g}${s}${lb}</svg>`;
  }

  // ---------- 화면
  // ---------- 1-3) 기업 토큰 지출: Ramp AI Index (2026-12-04 사용자 요청, 2026-12-22 회사별 칸 + 월별 숫자표로 다시 만듦)
  // Ramp(미국 기업 카드·청구서 결제 회사) 고객 기업이 AI API에 낸 돈과 쓴 토큰. 주간 지수(Ramp 기준값, 절대 금액은 비공개).
  const RAMP = { metric: "spend", ptype: "all_tokens" };
  const RCO = [["anthropic", "Anthropic", "var(--ai-a)"], ["openai", "OpenAI", "var(--ai-o)"], ["google", "Google", "var(--ai-g)"], ["xai", "xAI", "var(--ai-x)"]];
  const rTot = (o) => Object.values(o || {}).reduce((s, v) => s + v, 0);
  const rShare = (w, k, mk) => { const t = rTot(w[k]); return t ? (w[k][mk] || 0) / t * 100 : null; };
  const rWk = (w) => `${md(w.s)}~${md(w.e)}`;
  function rampPanels(rp, W) {
    const k = RAMP.metric, ws = rp.weeks.slice(-53);
    return V.panels(W, RCO.map(([m, nm, c]) => {
      const v = ws.map((w) => rShare(w, k, m)), n = v.at(-1), at = (b) => v.at(-1 - b);
      return { name: nm, color: c, xs: ws.map((w) => w.e), vals: v, lines: [at(4) != null ? `4주 전 대비 ${V.chg(n - at(4))}` : "", at(13) != null ? `3개월 전 대비 ${V.chg(n - at(13))}` : "", v.length > 52 ? `1년 전 ${pct(v[0])}` : ""].filter(Boolean) };
    }), { xl: (s) => ymd(s) });
  }
  function rampMonths(rp, k) {
    const M = new Map();
    for (const w of rp.weeks) { const m = w.e.slice(0, 7); if (!M.has(m)) M.set(m, []); M.get(m).push(w); }
    const last = rp.weeks.at(-1).e, nx = new Date(Date.parse(last) + 7 * 864e5).toISOString().slice(0, 7);
    return [...M].map(([m, ws]) => { const av = (f) => ws.reduce((s, w) => s + f(w), 0) / ws.length, t = av((w) => rTot(w[k])), v = Object.fromEntries(RCO.map(([c]) => [c, av((w) => w[k][c] || 0)])); return { m, n: ws.length, t, v, etc: t - RCO.reduce((s, [c]) => s + v[c], 0), partial: m === last.slice(0, 7) && nx === m }; });
  }
  function rampFig(rp, W) {
    const R = rampMonths(rp, RAMP.metric).slice(-V.fit(W, 46)), sh = (r, v) => (r.t ? `${(v / r.t * 100).toFixed(1)}%` : "–");
    return V.fig({ W, aria: "미국 기업 AI 지출, 월별 전체 규모와 회사별 비중",
      cols: R.map((r, i) => ({ ...mcol(r.m, i), faded: r.partial, tip: `${r.m.replace("-", "년 ")}월${r.partial ? "(진행 중)" : ""} ${r.n}주 평균 · 지수 ${r.t.toFixed(0)} · ${RCO.map(([c, n]) => `${n} ${sh(r, r.v[c])}`).join(", ")}` })),
      bars: [...RCO.map(([c, n, col]) => ({ name: n, color: col, vals: R.map((r) => r.v[c]) })), { name: "기타", color: "var(--ai-other)", vals: R.map((r) => Math.max(0, r.etc)) }],
      totals: R.map((r) => r.t.toFixed(0)),
      rows: [{ name: "전체 지수", bold: true, vals: R.map((r) => r.t.toFixed(0)) }, ...RCO.map(([c, n, col]) => ({ name: n, color: col, vals: R.map((r) => sh(r, r.v[c])) }))] });
  }
  function rampPricePanels(rp, W) {
    const t = RAMP.ptype, ws = (rp.prices || []).slice(-53);
    return V.panels(W, [["blend", "두 회사 평균", "var(--ink-2)"], ["anthropic", "Anthropic", "var(--ai-a)"], ["openai", "OpenAI", "var(--ai-o)"]].map(([s, n, c]) => {
      const v = ws.map((r) => r[`${s}_${t}`] ?? null), L = v.at(-1), b = v.at(-5);
      return { name: n, color: c, xs: ws.map((r) => r.e), vals: v, fmt: (x) => `$${x.toFixed(2)}`, lines: [L != null && b ? `4주 전 대비 ${V.chg((L / b - 1) * 100, "%", 0)}` : "", v[0] != null ? `1년 전 $${v[0].toFixed(2)}` : ""].filter(Boolean) };
    }), { xl: (s) => ymd(s) });
  }
  function rampAdoptPanels(rp, W) {
    const a = (rp.adoption || []).slice(-25);
    return V.panels(W, [["all", "전체", "var(--ink-2)"], ["Anthropic", "Anthropic", "var(--ai-a)"], ["OpenAI", "OpenAI", "var(--ai-o)"], ["xAI", "xAI", "var(--ai-x)"]].map(([k, n, c]) => {
      const v = a.map((r) => r[k] ?? null), L = v.at(-1), y = v.at(-13), q = v.at(-4);
      return { name: n, color: c, xs: a.map((r) => r.m), vals: v, lines: [q != null ? `3개월 전 대비 ${V.chg(L - q)}` : "", y != null ? `1년 전 ${pct(y)}` : ""].filter(Boolean) };
    }), { xl: (s) => `${s.slice(2, 4)}년 ${+s.slice(5)}월` });
  }
  // 한눈에 판·카드 결론에 쓰는 요약
  function rampSum(rp) {
    const W = (rp && rp.weeks) || []; if (W.length < 5) return null;
    const L = W.at(-1), M = W.at(-5), t = rTot(L.spend);
    const a = rShare(L, "spend", "anthropic"), o = rShare(L, "spend", "openai");
    let n = 0; for (let i = W.length - 1; i >= 0; i--) { const x = rShare(W[i], "spend", "anthropic"), y = rShare(W[i], "spend", "openai"); if ((x > y) === (a > o)) n++; else break; }
    return { L, t, a, o, n, mom: (t / rTot(M.spend) - 1) * 100, yoy: W.length > 52 ? t / rTot(W.at(-53).spend) : null, va: rShare(L, "vol", "anthropic") };
  }
  function drawRamp(rp) {
    if (!rp) return;
    for (const [id, f] of [["#aiRampP", rampPanels], ["#aiRamp", rampFig], ["#aiRampPx", rampPricePanels], ["#aiRampAd", rampAdoptPanels]]) if ($(id)) $(id).innerHTML = f(rp, width($(id)));
  }
  function rampCard(rp) {
    const R = rampSum(rp); if (!R) return "";
    const sg = (v, d = 0) => `<b class="${v >= 0 ? "up" : "down"}">${Math.abs(v).toFixed(d)}%</b> ${v >= 0 ? "늘었습니다" : "줄었습니다"}`;
    const P = (rp.prices || []).at(-1), A = (rp.adoption || []).at(-1), [w1, w2] = R.a > R.o ? ["Anthropic", "OpenAI"] : ["OpenAI", "Anthropic"], g = rShare(R.L, "spend", "google"), x = rShare(R.L, "spend", "xai");
    const seg = (key, cur, opts) => `<div class="seg small" role="group">${opts.map(([v, t]) => `<button type="button" data-aramp="${key}:${v}" aria-pressed="${cur === v}">${t}</button>`).join("")}</div>`;
    const mods = (rp.models || []).map((m, i) => { const co = m.maker === "anthropic" ? "var(--ai-a)" : m.maker === "openai" ? "var(--ai-o)" : m.maker === "google" ? "var(--ai-g)" : m.maker === "xai" ? "var(--ai-x)" : "var(--ai-other)";
      return `<div class="ai-mrow ai-rm"><span class="ai-rk">${i + 1}</span><span class="ai-mn">${esc(m.name)}</span><b class="num">${pct(m.spend)}</b><span class="ai-mbar"><i style="width:${Math.min(100, m.spend / (rp.models[0].spend || 1) * 100)}%;background:${co}"></i></span><span class="ai-rmd">${m.spend_4w == null ? "<em>새로 등장</em>" : `<em>4주 전 ${pct(m.spend_4w)}</em>`} · 토큰 비중 ${pct(m.vol)}</span></div>`; }).join("");
    return `<section class="card ai-o-ramp">
      <div class="card-head wrap"><h2>기업은 어느 회사에 돈을 쓰나 <span class="sub">Ramp AI Index · 미국 기업이 결제한 AI 사용료 · 주간</span></h2></div>
      ${lead(`${rWk(R.L)} 미국 기업의 AI 지출은 <b>Anthropic ${pct(R.a)}</b>, <b>OpenAI ${pct(R.o)}</b>, Google ${pct(g)}, xAI ${pct(x)}로 나뉘었습니다. ${w1}이 ${R.n}주째 1위입니다.`.replace("OpenAI이", "OpenAI가"))}
      <div class="ai-slope-bar">${seg("metric", RAMP.metric, [["spend", "지출액"], ["vol", "토큰 사용량"]])}</div>
      <h3 class="ai-h3">회사별 점유율, 최근 1년</h3>
      ${V.how("점유율이 2%대인 Google과 xAI의 등락도 보이도록 회사마다 세로 눈금을 다르게 잡았습니다. 회사끼리 비교할 때는 선 높이 대신 큰 숫자를 보면 됩니다.")}
      <div id="aiRampP"></div>
      <h3 class="ai-h3">월별 전체 규모와 회사별 비중</h3>
      ${V.how("막대 높이는 기업들의 전체 사용 규모이고, 색으로 회사를 구분했습니다. Ramp가 금액 대신 지수만 공개하기 때문에 달러가 아닌 지수로 그렸습니다. 흐린 막대는 아직 끝나지 않은 달입니다.")}
      <div id="aiRamp"></div>
      ${V.read(`기업들의 AI 지출은 4주 전보다 ${sg(R.mom)}.${R.yoy ? ` 1년 전과 비교하면 ${R.yoy.toFixed(1)}배 규모입니다.` : ""} Anthropic은 토큰 사용량의 ${pct(R.va)}, 지출의 ${pct(R.a)}를 차지하고 있어, 토큰당 가격은 평균${Math.abs(R.a - R.va) < 3 ? "과 비슷합니다" : R.a > R.va ? "보다 비쌉니다" : "보다 쌉니다"}.`, `기업이 직접 결제한 금액이라 이 탭의 점유율 자료 가운데 회사 매출에 가장 가깝습니다. ${w2} 점유율이 몇 달 연속 오르면 1위가 바뀔 수 있습니다. 다만 아마존, 구글, 마이크로소프트 클라우드를 통해 결제한 금액은 빠져 있어서 Google의 실제 비중은 이보다 클 수 있습니다.`)}
      <h3 class="ai-h3">AI를 유료로 쓰는 기업 비율 <span class="sub">${A ? `${A.m.replace("-", "년 ")}월까지 · 월간` : ""}</span></h3>
      ${V.how("Ramp 고객 기업 가운데 그달에 AI 사용료를 결제한 기업의 비율입니다. 여러 회사 모델을 함께 쓰는 기업이 많아 회사별 비율을 더하면 전체보다 커집니다.")}
      <div id="aiRampAd"></div>
      <p class="av-note">Google은 이 자료에 따로 나오지 않습니다.</p>
      ${more("ramp", "자세히 보기 · 모델별 순위, 토큰 단가, 자료 설명", `
        <h3 class="ai-h3">지출 상위 모델 <span class="sub">${rWk(R.L)} 주 · 회색 글씨는 4주 전(${md(rp.models_back || R.L.e)} 주)</span></h3>
        <div class="ai-mlist">${mods}</div>
        <h3 class="ai-h3">100만 토큰당 단가 <span class="sub">실제 결제액 ÷ 사용한 토큰${P ? ` · ${md(P.d)} 기준` : ""}</span></h3>
        <div class="ai-slope-bar">${seg("ptype", RAMP.ptype, [["all_tokens", "전체(캐시 포함)"], ["uncached_input", "입력"], ["output", "출력"]])}</div>
        ${V.how("선이 내려가면 기업이 같은 작업에 내는 비용이 줄어듭니다. 그러면 토큰 사용량이 늘어도 AI 회사 매출은 그만큼 늘지 않을 수 있습니다.")}
        <div id="aiRampPx"></div>
        <p class="foot-note">‘전체’는 할인받는 캐시 토큰까지 넣은 평균이라 정가보다 훨씬 낮습니다. 입력과 출력은 해당 토큰만 따로 계산했습니다.</p>
        <p class="foot-note">자료: <a href="${esc(rp.url)}" target="_blank" rel="noopener">Ramp AI Index</a> · 토요일부터 금요일까지를 한 주로 묶어 매주 갱신합니다. 기업 비율은 한 달 늦게 나옵니다.</p>`)}
    </section>`;
  }

  function render() {
    const d = st.data, box = $("#aiBody");
    if (!d) return;
    const src = d.sources || {};
    const bad = Object.entries(src).filter(([, v]) => !v.ok).map(([k]) => ({ revenue: "매출", openrouter: "OpenRouter", vercel: "Vercel", vercel_labs: "Vercel 회사별", news: "뉴스", sec: "SEC 상장 서류", silicon: "Silicon Data" }[k] || k));
    $("#aiMeta").innerHTML = `갱신 ${esc(d.updated_at)} · 매일 09:20·18:20 KST 자동 수집 · <button type="button" class="lnk" data-aigl>용어 풀이 ↓</button>${bad.length ? ` · <b class="ai-bad">이번 수집 실패: ${bad.join(", ")} (이전 수치 표시)</b>` : ""}`;
    const rv0 = d.revenue || { companies: {}, others: [] }, or = d.openrouter || {}, vc = d.vercel || null;
    // 상장 서류에 런레이트 금액이 실리면 그 회사 선의 마지막 점으로 넣는다(회사 공시라 가장 믿을 만함)
    const rv = { ...rv0, companies: { ...rv0.companies } };
    for (const [co, f] of Object.entries(rv0.filings || {})) {
      if (!f.run_rate || !CO[co]) continue;
      const pts = (rv.companies[co] || []).filter((x) => !(x.date === f.run_rate.date && x.type === "s1"));
      pts.push({ date: f.run_rate.date, usd: f.run_rate.usd, type: "s1", confidence: "Filed", report_date: (f.doc || "").replace(/^Form /, ""), source: f.url, note: "상장 서류(S-1) 공시 런레이트" });
      rv.companies[co] = pts.sort((a, b) => a.date.localeCompare(b.date));
    }
    const lastOf = (c) => (rv.companies[c] || []).at(-1);
    const A = lastOf("Anthropic"), O = lastOf("OpenAI");
    const lt = or.latest || {};
    const cl = (lt.pct && (lt.pct.open + lt.pct.closed)) || 0;
    const openNow = cl ? lt.pct.open / cl * 100 : null;
    const est = (or.open_est || []).filter((e) => !e.partial);
    const prevW = est.length >= 2 ? est[est.length - 2] : null;
    const prevAct = (or.open_history || []).filter((h) => h.week < lt.week).at(-1);
    const prevOpen = prevAct ? prevAct.open_pct : prevW ? prevW.open_pct : null;
    const dOpen = openNow != null && prevOpen != null ? openNow - prevOpen : null;

    const tile = (k, v, sub, c) => `<div class="tile ai-tile" style="--c:${c || "var(--ink)"}"><div class="k">${k}</div><div class="v">${v}</div><div class="d">${sub}</div></div>`;
    const coTile = (c, x) => x ? tile(`${c} 런레이트`, `<b style="color:${CO[c].c}">${won(x.usd)}</b>`, `${ymd(x.date)} 기준 · <span class="ai-basis" ${tipAttr(CO[c].help)}>${CO[c].basis}</span>`) : "";
    let tiles = coTile("Anthropic", A) + coTile("OpenAI", O);
    // 지출 비중: 그래프와 같은 'Vercel 주 평균'의 마지막 주(전주와 비교), 토큰당 값 차이도 같은 주 Vercel 합으로
    const allW = (or.open_est || []).map((e) => e.week);
    const cw = costWeeks(vc, allW).map((c, i) => c && { ...c, week: allW[i], partial: (or.open_est[i] || {}).partial });
    const cHas = cw.filter((c) => c && (!c.partial || c.n >= 4)), cNow = cHas.at(-1), cPrev = cHas.at(-2);
    const dCost = cNow && cPrev ? cNow.v - cPrev.v : null;
    let mult = null;
    if (cNow) {
      const end = new Date(Date.parse(cNow.week + "T00:00:00Z") + 7 * 864e5).toISOString().slice(0, 10);
      const ds = (vc.history || []).filter((h) => h.day >= cNow.week && h.day < end && h.open_tokens > 0 && h.closed_tokens > 0);
      const sum = (k) => ds.reduce((t, h) => t + (h[k] || 0), 0);
      if (ds.length && sum("open_cost") > 0) mult = (sum("closed_cost") / sum("closed_tokens")) / (sum("open_cost") / sum("open_tokens"));
    }
    // Silicon Data 가격 배수(클로즈드 지수 ÷ 오픈웨이트 지수)와 7일 전 값
    const siH = ((d.silicon || {}).history || []).filter((x) => x.open && x.prop), siL = siH.at(-1);
    const siB = siL && siH.find((x) => Date.parse(x.date) >= Date.parse(siL.date) - 7 * 864e5);
    const siM = siL ? { now: siL.prop / siL.open, date: siL.date, old: siB && siB !== siL ? siB.prop / siB.open : null, days: siB ? Math.round((Date.parse(siL.date) - Date.parse(siB.date)) / 864e5) : 0 } : null;
    const chg = (d) => d == null ? "" : `<b class="${d >= 0 ? "up" : "down"}">${d >= 0 ? "▲" : "▼"}${Math.abs(d).toFixed(1)}%p</b>`;
    // 2026-11-17 중복 정리: 오픈웨이트 비중 타일은 아래 '오픈웨이트 vs 클로즈드' 카드와 같아서 빼고, 두 회사 합계 성장 속도로 바꿈
    const sdT = slopeData(rv), sr = sdT && slopeRead(sdT, "합계");
    if (sr) tiles += tile("두 회사 합계 성장 속도", `<b>월 ${sr.L.pct.toFixed(1)}%</b> <span class="ai-sv ${sr.cls}">${sr.verdict}</span>`, `${md(new Date(sr.L.t).toISOString().slice(0, 10))} 기준 직전 3개월 · 월 +${(sr.L.usd / 1e8).toFixed(0)}억 달러${sr.ref ? ` · 3개월 전 월 ${sr.ref.pct.toFixed(1)}%` : ""}`);

    const AM = arrMonths(rv);
    // 매출 카드
    const sumNote = A && O ? `단순히 더하면 약 <b>${won(A.usd + O.usd)}</b>지만, 매출을 잡는 방식(총액·순액)과 기준일(${md(A.date)}·${md(O.date)})이 달라 참고용입니다.` : "";
    const supRows = (rv.supplements || []).filter((x) => CO[x.company]).map((x) => ({ c: x.company, date: x.date, usd: x.usd, type: "target", confidence: "회사 설명(보도)", report_date: x.report_date, source: x.source, note: x.note }));
    const recent = Object.keys(CO).flatMap((c) => (rv.companies[c] || []).map((x) => ({ c, ...x }))).concat(supRows).sort((a, b) => (b.date + b.report_date).localeCompare(a.date + a.report_date)).slice(0, 8);
    const repRow = (x) => `<tr><td class="tnum">${ymd(x.date)}${x.type === "target" ? " <small>(목표)</small>" : ""}</td><td><span class="ai-dot" style="background:${CO[x.c].c}"></span>${x.c}</td><td class="num"><b>${won(x.usd)}</b></td><td>${TYPE[x.type] || esc(x.type)}</td><td>${x.type === "s1" ? "상장 서류(공시)" : x.type === "target" ? "회사 설명(보도)" : `Epoch AI · ${CONF[x.confidence] || esc(x.confidence || "–")}`}</td><td>${x.source ? `<a href="${esc(x.source)}" target="_blank" rel="noopener noreferrer" ${tipAttr(x.note || "")}>출처 ↗</a>` : "–"}</td></tr>`;
    const NK = { run: "런레이트", quarter: "분기 매출" };
    // 2026-11-17 중복 정리: Epoch 보도 표와 기사 자동 판독 표를 한 표로. 같은 숫자(±5%, 30일 이내)가 Epoch에 있으면 기사 줄은 뺀다.
    const ddays = (a, b) => Math.abs(Date.parse(a) - Date.parse(b)) / 864e5;
    const inEpoch = (g) => (rv.companies[g.company] || []).concat((rv.supplements || []).filter((x) => x.company === g.company)).some((e) => Math.abs(e.usd - g.usd) <= 0.05 * g.usd && (ddays(e.date, g.date) <= 30 || ddays(e.report_date || e.date, g.date) <= 30));
    const newsOnly = (rv.news || []).filter((g) => CO[g.company] && g.metric === "run" && !inEpoch(g));
    const allRows = recent.map((x) => ({ k: x.date + (x.report_date || ""), h: repRow(x) }))
      .concat(newsOnly.map((g) => ({ k: g.date + g.date, h: `<tr class="${g.superseded ? "ai-sup" : ""}"><td class="tnum">${ymd(g.date)} <small>(보도일)</small></td><td><span class="ai-dot" style="background:${CO[g.company].c}"></span>${g.company}</td><td class="num"><b>${won(g.usd)}</b></td><td>${NK[g.metric]}${g.kind === "target" ? ' <span class="ai-ntag target">전망</span>' : ""}${g.superseded ? ' <span class="ai-ntag">정정됨</span>' : ""}</td><td>${g.manual ? "확인된 보도" : `기사 자동 판독 · ${g.outlets.length}곳 <small>(미검증)</small>`}</td><td><a href="${esc(g.link)}" target="_blank" rel="noopener noreferrer" ${tipAttr(g.title + " · " + g.outlets.join(", "))}>${esc(g.outlets[0])} ↗</a></td></tr>` })))
      .sort((a, b) => b.k.localeCompare(a.k)).slice(0, 10).map((r) => r.h).join("");
    const others = (rv.others || []).slice(0, 8).map((x) => `<span class="ai-chip" ${tipAttr(`${x.company} · ${x.date} 기준 · ${TYPE[x.type] || x.type || "매출"}`)}>${esc(x.company)} <b>${won(x.usd)}</b><em>${ymd(x.date)}</em></span>`).join("");

    // OpenRouter 카드
    const tops = (lt.top_models || []).slice(0, 10);
    const tmax = Math.max(1, ...tops.map((m) => m.pct));
    const topRows = tops.map((m, i) => `<div class="ai-mrow"><span class="ai-rk">${i + 1}</span><span class="ai-mn"><button type="button" class="lnk ai-mlnk" data-aim="or" data-k="${esc(m.slug)}">${esc(m.name)}</button><small>${esc(an(m.author))}</small></span><span class="ai-tag ${m.cls}">${{ open: "오픈", closed: "클로즈드", unknown: "미분류" }[m.cls]}</span><span class="ai-mbar"><i class="${m.cls}" style="width:${m.pct / tmax * 100}%"></i></span><span class="num">${pct(m.pct)}</span></div>`).join("");

    // 지출 상위 모델(Vercel 하루): 돈을 많이 가져간 모델. 같은 날 토큰 비중을 이름 옆에 작게 붙여 '토큰당 값' 차이가 보이게 한다.
    let costRows = "";
    if (vc) {
      const wk = vc.week && vc.week.models && vc.week.models.length ? vc.week : null;   // 최근 7일 평균(없으면 하루)
      const cm = (wk ? wk.models : vc.models).filter((m) => m.cost).sort((x, y) => y.cost - x.cost).slice(0, 10);
      const cmax = Math.max(1, ...cm.map((m) => m.cost));
      costRows = cm.map((m, i) => `<div class="ai-mrow"><span class="ai-rk">${i + 1}</span><span class="ai-mn"><button type="button" class="lnk ai-mlnk" data-aim="vc" data-k="${esc(m.name)}">${esc(m.name)}</button><small>토큰 비중 ${m.tokens ? pct(m.tokens) : "10위 밖"}</small></span><span class="ai-tag ${m.cls}">${{ open: "오픈", closed: "클로즈드", unknown: "미분류" }[m.cls]}</span><span class="ai-mbar"><i class="${m.cls}" style="width:${m.cost / cmax * 100}%"></i></span><span class="num">${pct(m.cost)}</span></div>`).join("");
    }

    // 순위 변화 카드
    const rc = or.rank_chart || null;
    let rcHtml = "";
    if (rc && (rc.weeks || []).filter((w) => !w.partial).length >= 2) {
      const fw = rc.weeks.filter((w) => !w.partial), lastW = fw.at(-1), baseW = fw[Math.max(0, fw.length - 1 - rc.back)];
      const rs = (rc.risers || []).slice(0, RISE_COL.length), drops = droppedOut(rc);
      const tag = (c) => `<span class="ai-tag ${c}">${{ open: "오픈", closed: "클로즈드", unknown: "미분류" }[c] || "미분류"}</span>`;
      const chips = rs.map((r, i) => `<div class="ai-riser" style="--rc:${RISE_COL[i]}"><b>${esc(r.name)}</b>${tag(r.cls)}<span class="ai-rmove">${r.was ? r.was + "위" : "9위 밖"} → <b>${r.now}위</b></span><span class="ai-rpct">${r.pct_was != null ? pct(r.pct_was) + " → " : ""}${pct(r.pct)}</span></div>`).join("");
      const top1 = rs[0];
      rcHtml = `<section class="card ai-o-rank">
        <div class="card-head wrap"><h2>어떤 모델이 치고 올라오나 <span class="sub">OpenRouter 상위 모델 순위 · 최근 ${Math.min(RANK_WEEKS, fw.length)}주</span></h2></div>
        ${top1 ? lead(`최근 ${rc.back}주 동안 <b>${esc(top1.name)}</b>의 순위가 ${top1.was ? top1.was + "위" : "9위 밖"}에서 <b>${top1.now}위</b>로 가장 많이 올랐습니다.`) : ""}
        ${V.how("위에 있을수록 많이 쓰인 모델입니다. 굵은 색 선은 4주 전보다 순위가 오른 모델이고, 맨 아래 ‘밖’은 9위 안에 들지 못한 주입니다.")}
        <div id="aiRank"></div>
        ${V.read("", "새 모델이 나오면 몇 주 만에 순위가 뒤집힙니다. 회사의 경쟁력을 보려면 모델 하나의 순위보다 같은 회사 모델이 여럿 올라오는지를 확인하는 편이 낫습니다.")}
        <h3 class="ai-h3">${md(baseW.week)} 주 → ${md(lastW.week)} 주(${rc.back}주 사이) 순위가 오른 모델</h3>
        ${chips ? `<div class="ai-risers">${chips}</div>` : `<p class="none">4주 전보다 순위가 오른 모델이 없습니다.</p>`}
        ${more("rank", "자세히 보기 · 밀려난 모델과 읽는 법", `${drops.length ? `<p class="ai-drops"><b>밀려난 모델</b> ${drops.map((x) => `${esc((rc.info[x.slug] || {}).name || x.slug)} <span>(${md(x.week)} 주 ${x.rank}위 → 밖)</span>`).join(" · ")}</p>` : ""}
        <p class="foot-note">OpenRouter는 주마다 <b>상위 9개 모델</b>의 순위를 공개하고, 10위부터는 ‘기타’로 묶습니다. <b>회색 선</b>은 지금 상위 9개 가운데 순위가 오르지 않은 모델이고, <b>점선</b>은 최근 ${rc.back}주 사이 상위 9개에서 밀려난 모델입니다. OpenRouter가 무료판을 유료판과 따로 집계하기 때문에 이름에 (무료)가 붙은 모델은 순위에도 따로 나옵니다. 점에 마우스를 올리거나 손가락을 대면 그 주의 토큰 비중이 나옵니다.</p>`)}
      </section>`;
    }

    box.innerHTML = `
      ${boardCard(d, rv, or, { openNow, dOpen, cNow, mult, siM, sr })}
      <section class="card ai-o-rev">
        <div class="card-head wrap"><h2>전체 ARR은 늘고 있나 <span class="sub">Anthropic + OpenAI 연환산 매출 · 단위 억 달러</span></h2></div>
        ${AM ? lead(`두 회사의 ARR 합계는 약 <b>${won(AM.now)}</b>입니다.${AM.y1 ? ` 1년 전 ${won(AM.y1)}의 <b>${(AM.now / AM.y1).toFixed(1)}배</b>이고,` : ""} 3개월 전보다는 <b class="${AM.now >= AM.m3 ? "up" : "down"}">${Math.abs((AM.now / AM.m3 - 1) * 100).toFixed(0)}%</b> ${AM.now >= AM.m3 ? "늘었습니다" : "줄었습니다"}.`) : ""}
        ${V.how("막대 높이가 두 회사 합계이고, 색으로 회사를 구분했습니다. ARR은 지금의 매출 속도가 1년 내내 이어진다고 가정한 연환산 매출입니다. 흐린 숫자는 그달에 보도가 없어 앞뒤 보도를 이어 추정한 수치이고, 흐린 막대는 새 보도가 없는 회사의 직전 수치를 그대로 넣어 그렸습니다.")}
        <div id="aiArr"></div>
        ${V.read(`${sr ? `${ymd(new Date(sr.L.t).toISOString().slice(0, 10))} 기준으로 두 회사 합계 매출의 월 성장률은 석 달 평균 ${sr.L.pct.toFixed(1)}%${sr.ref ? `로, 약 3개월 전의 ${sr.ref.pct.toFixed(1)}%${sr.verdict === "비슷" ? "와 비슷합니다" : sr.verdict === "둔화" ? "보다 낮아졌습니다" : "보다 높아졌습니다"}` : "입니다"}. ` : ""}${AM ? AM.co.map((r) => { const d8 = (x) => ymd(new Date(x).toISOString().slice(0, 10)); return `${r.c}${r.c === "OpenAI" ? "는" : "은"} ${d8(r.t)} 기준 ${won(r.v)}${r.ch != null ? `로 석 달 동안 ${Math.abs(r.ch).toFixed(0)}% ${r.ch >= 0 ? "늘었" : "줄었"}${r.since ? `지만, ${d8(r.since)} 이후로는 제자리입니다` : "습니다"}` : "입니다"}.`; }).join(" ") : ""}`, sr ? ARR_MEAN[sr.verdict] : "")}
        <p class="av-note">이 자료(Epoch AI)에는 Google의 AI 매출이 따로 나오지 않아 두 회사만 넣었습니다. Google은 아래 기업 지출과 토큰 점유율에서 비교할 수 있습니다.</p>
        ${more("rev", "자세히 보기 · 회사별 성장 속도, 보도된 수치만 모은 그래프, 최근 보도", `<h3 class="ai-h3">회사별 성장 속도 <span class="sub">직전 3개월 평균</span></h3>
        <div id="aiSlope"></div>
        <h3 class="ai-h3">보도된 연환산 매출 <span class="sub">점 하나가 보도 한 건</span></h3>
        ${V.how("추정치 없이 보도된 수치만 표시했습니다. 속이 빈 점과 점선은 회사가 투자자에게 밝힌 연말 목표이고, 마름모는 아직 검증되지 않은 최신 기사 수치입니다.")}
        <div id="aiRev"></div>
        <div class="ai-warn"><b>두 회사 매출은 그대로 비교하거나 더하면 안 됩니다.</b> Anthropic은 아마존 같은 클라우드 파트너를 통해 팔린 금액을 <b>전액</b> 매출로 잡고, OpenAI는 <b>파트너 몫을 뺀 금액</b>만 잡습니다. 그래서 똑같이 팔아도 Anthropic 매출이 더 크게 나옵니다. ${sumNote}</div>
        <h3 class="ai-h3">최근 보도 <span class="sub">Epoch AI 자료 + 아직 Epoch에 없는 기사 수치 · 분기 매출 기사는 아래 분기 매출 카드 참고</span></h3>
        <div class="ai-tw"><table class="mem-table ai-rep"><thead><tr><th>기준일</th><th>회사</th><th class="num">연환산 매출</th><th>종류</th><th>출처·신뢰도</th><th>원문</th></tr></thead><tbody>${allRows}</tbody></table></div>
        <p class="foot-note">‘기사 자동 판독’으로 표시한 금액은 하루 두 번 구글 뉴스 기사 제목에서 자동으로 읽어 온 것이라 아직 <b>검증되지 않았습니다</b>. 두 곳 이상이 똑같이 보도했거나 주요 매체가 보도한 금액만 남겼고, 나중에 정정된 금액에는 줄을 그었습니다. 날짜는 실적 기준일이 아니라 보도일입니다. 같은 내용(금액 차이 5% 이내, 날짜 차이 30일 이내)이 Epoch AI에 이미 있으면 기사는 따로 싣지 않습니다.</p>
        ${others ? `<h3 class="ai-h3">다른 AI 회사의 최근 매출</h3><div class="ai-chips">${others}</div>` : ""}
        <p class="foot-note">자료: <a href="https://epoch.ai/data/ai-companies" target="_blank" rel="noopener">Epoch AI, ‘Data on AI companies’</a>(CC BY 4.0). 언론 보도와 회사 발표를 모은 자료라 <b>새 보도가 나올 때만</b> 점이 늘어납니다(최근에는 2~4주에 한 번). 점에 마우스를 올리거나 손가락을 대면 원문 요약이 나옵니다. 런레이트는 최근 한 달 매출에 12를 곱한 수치이고, ARR은 반복 매출만 연환산한 수치입니다.</p>`)}
      </section>
      ${quarterCard(rv.quarterly, d.warnings, rv)}
      ${d.ramp ? rampCard(d.ramp) : ""}
      ${tokCard(or)}
      ${walletCard(or, d.vercel_labs, d.consumer_ai)}
      ${rcHtml}
      <section class="card ai-o-oc">
        <div class="card-head wrap"><h2>싼 모델로 옮겨 가고 있나 <span class="sub">오픈웨이트 모델 비중 · 주간</span></h2></div>
        ${openNow != null ? lead(`오픈웨이트 모델이 <b>토큰 사용량의 ${Math.round(openNow)}%</b>를 차지${cNow ? `하지만, <b>지출의 ${Math.round(100 - cNow.v)}%</b>는 클로즈드 모델에서 나옵니다` : "합니다"}.${mult ? ` Vercel에서 쓰인 토큰과 지출만 놓고 계산하면 클로즈드 모델의 토큰당 가격은 오픈웨이트의 ${mult.toFixed(1)}배입니다.` : siM ? ` 클로즈드 모델의 토큰당 가격은 오픈웨이트의 ${siM.now.toFixed(1)}배입니다.` : ""}`) : ""}
        ${V.how("오픈웨이트는 누구나 내려받아 쓸 수 있게 공개한 모델이라 대체로 가격이 쌉니다. 오픈웨이트가 전체 토큰에서 차지하는 비중은 청록색 선, 전체 지출에서 차지하는 비중은 검은색 선으로 그렸습니다. 두 선이 벌어질수록 클로즈드 모델과 가격 차이가 큽니다.")}
        <div id="aiWeek"></div>
        ${V.read(openNow != null && cNow ? `오픈웨이트의 지출 비중은 ${Math.round(cNow.v)}%입니다.${dOpen != null && dCost != null ? ` 전주와 비교하면 토큰 비중은 ${V.chg(dOpen)}, 지출 비중은 ${V.chg(dCost)}입니다.` : ""}` : "", "오픈웨이트의 지출 비중까지 오르기 시작하면 Anthropic과 OpenAI가 가격을 내리라는 압박을 더 세게 받게 됩니다. 두 회사 매출에는 악재지만, 가격이 내려 사용량이 늘면 AI 칩 수요에는 꼭 나쁘지만은 않습니다.")}
        ${more("oc", "자세히 보기 · 월별 그래프, 가격 지수, 상위 모델", `<h3 class="ai-h3">월별 오픈웨이트 비중</h3>
        ${V.how("위 그래프를 월평균으로 다시 그렸습니다. 맨 오른쪽 달은 아직 끝나지 않았을 수 있습니다. 지출 비중은 2026년 9월 중순부터 자료가 있습니다.")}
        <div id="aiOpen"></div>
        <p class="foot-note">두 비중 모두 미분류 모델은 빼고, 오픈웨이트와 클로즈드 모델만 더해 100%로 놓고 계산했습니다.</p>
        ${priceBox(d.silicon)}
        <div class="ai-two">
          <div><h3 class="ai-h3">토큰 비중 상위 모델 <span class="sub">OpenRouter · ${lt.week ? md(lt.week) + " 주" : ""}</span></h3>
            <div class="ai-mlist">${topRows}</div></div>
          ${costRows ? `<div><h3 class="ai-h3">지출 비중 상위 모델 <span class="sub">Vercel · ${vc.week && vc.week.models ? `${md(vc.week.from)}~${md(vc.week.to)} ${vc.week.n}일 평균` : md(vc.day) + " 하루"}</span></h3>
            <div class="ai-mlist">${costRows}</div></div>` : ""}
        </div>
        <p class="foot-note"><b>읽는 법</b>: 지출 비중 목록은 하루 수치에 순위가 흔들리지 않도록 최근 7일 평균으로 순위를 매겼습니다(10위 밖으로 밀린 날은 0으로 계산). 이름 아래 적힌 ‘토큰 비중’도 같은 7일 동안의 Vercel 평균입니다.</p>
        <p class="foot-note">자료: 토큰 비중은 <a href="https://openrouter.ai/rankings" target="_blank" rel="noopener">OpenRouter Rankings</a>(모든 모델, 주간), 지출 비중은 <a href="https://vercel.com/ai-gateway/leaderboards" target="_blank" rel="noopener">Vercel AI Gateway</a>입니다. 지출 비중을 공개하는 곳은 Vercel뿐인데, 매일 상위 10개 모델만 공개해서 한 주 평균을 썼습니다. 오픈웨이트인지 클로즈드인지 분류된 모델의 비중이 30%가 안 되는 날은 뺐습니다. 두 곳 모두 API 사용량만 집계하기 때문에 시장 전체보다는 <b>개발자들이 어떤 모델을 고르는지</b>를 보는 데 알맞습니다. Hugging Face에 가중치가 공개돼 있으면 오픈웨이트로 분류했습니다(OpenRouter 미분류 ${pct(lt.pct && lt.pct.unknown)}).</p>`)}
      </section>
      <section class="card ai-src" data-fold="closed">
        <div class="card-head"><h2>출처와 갱신 주기</h2></div>
        <div class="ai-tw"><table class="mem-table"><thead><tr><th>항목</th><th>출처</th><th>원자료 갱신</th><th>이 탭 반영</th></tr></thead><tbody>
          <tr><td>매출 런레이트</td><td><a href="https://epoch.ai/data/ai-companies" target="_blank" rel="noopener">Epoch AI</a></td><td>새 보도가 나올 때(대개 2~4주에 한 번)</td><td>하루 두 번 확인 · 새 보도는 텔레그램 알림</td></tr>
          <tr><td>기사 속 매출 숫자</td><td><a href="https://news.google.com/search?q=Anthropic%20OR%20OpenAI%20%22run%20rate%22" target="_blank" rel="noopener">구글 뉴스</a></td><td>기사가 나올 때</td><td>하루 두 번 자동 판독(두 곳 이상이나 주요 매체가 보도했거나 다른 매체 보도로 확인된 수치만) · 새 분기 실적은 텔레그램 알림</td></tr>
          <tr><td>S-1 분기 매출</td><td><a href="https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&amp;CIK=2130357&amp;type=S-1" target="_blank" rel="noopener">SEC EDGAR</a></td><td>서류가 올라올 때</td><td>하루 두 번 확인 · 새 서류가 나오면 자동 반영</td></tr>
          <tr><td>토큰 점유율</td><td><a href="https://openrouter.ai/rankings" target="_blank" rel="noopener">OpenRouter</a></td><td>주간(월요일 09:00 KST 마감)</td><td>하루 두 번 확인 · 월요일에 주간 요약 알림</td></tr>
          <tr><td>지출 비중</td><td><a href="https://vercel.com/ai-gateway/leaderboards" target="_blank" rel="noopener">Vercel AI Gateway</a></td><td>매일</td><td>매일</td></tr>
          <tr><td>기업 AI 지출·토큰 단가·유료 사용 기업 비율</td><td><a href="https://ramp.com/data/ai-index" target="_blank" rel="noopener">Ramp AI Index</a></td><td>주간(금요일 마감) · 기업 비율은 월간</td><td>하루 두 번 확인</td></tr>
          <tr><td>토큰 가격 지수</td><td><a href="https://www.silicondata.com/products/llm-token-index" target="_blank" rel="noopener">Silicon Data</a></td><td>매일(공개 페이지는 최근 7일)</td><td>하루 두 번 수집해 누적</td></tr>
          <tr><td>실험용 원숭이 값</td><td>입찰 공고를 인용한 기사, 매체 보도, 회사 공시</td><td>새 입찰이나 보도가 나올 때</td><td>매월 21일에 확인해 누적</td></tr>
        </tbody></table></div>
        <p class="foot-note">투자 판단에 참고하는 용도로 만든 자료입니다. 보도된 수치는 회사마다 기준이 달라 그대로 비교하면 안 됩니다.</p>
      </section>`;
    $("#aiRev").innerHTML = revenueChart(rv, width($("#aiRev")));
    $("#aiArr").innerHTML = arrFig(rv, width($("#aiArr")));
    if ($("#aiGloss") && !$("#aiGlossCard")) $("#aiGloss").innerHTML = glossary();
    const am = $("#aiMeta"); if (am && !am._gl) { am._gl = true; am.addEventListener("click", (e) => { if (e.target.closest("[data-aigl]")) $("#aiGlossCard")?.scrollIntoView({ behavior: "smooth", block: "start" }); }); }
    if (sdT) $("#aiSlope").innerHTML = slopeCard(sdT, Object.fromEntries((AM ? AM.co : []).map((r) => [r.c, r.since])));
    $("#aiOpen").innerHTML = openFig(or, vc, width($("#aiOpen")), "month");
    $("#aiWeek").innerHTML = openFig(or, vc, width($("#aiWeek")), "week");
    if ($("#aiPrice")) $("#aiPrice").innerHTML = pricePanels(d.silicon, width($("#aiPrice")));
    if ($("#aiWal")) $("#aiWal").innerHTML = walletFig(or, width($("#aiWal")));
    if ($("#aiVcLab")) $("#aiVcLab").innerHTML = vlFig(d.vercel_labs, width($("#aiVcLab")));
    if ($("#aiCons")) $("#aiCons").innerHTML = caFig(d.consumer_ai, width($("#aiCons")));
    if ($("#aiTokP")) { $("#aiTokP").innerHTML = tokPanels(or, width($("#aiTokP"))); $("#aiTokF").innerHTML = tokFig(or, width($("#aiTokF"))); }
    drawRamp(d.ramp);
    if ($("#aiQ")) $("#aiQ").innerHTML = quarterFig(rv.quarterly, width($("#aiQ")));
    if ($("#aiRank")) $("#aiRank").innerHTML = rankChart(or.rank_chart, width($("#aiRank")));
    stampAll(d, rv, or, vc, AM);
    bindTip(box);
    if (!box._aim) { box._aim = true;
      box.addEventListener("toggle", (e) => {
        const dt = e.target; if (!dt.matches || !dt.matches(".ai-more")) return;
        const k = dt.dataset.more; if (dt.open === st.more.has(k)) return;   // 다시 그릴 때 생기는 toggle 은 무시
        if (dt.open) st.more.add(k); else st.more.delete(k);
        render();   // 접혀 있던 그래프는 폭 0으로 그려졌으니 펼칠 때 다시 그린다
      }, true);
      box.addEventListener("click", (e) => {
      if (!st.data) return;
      const bt = e.target.closest("[data-grp]");
      if (bt) { window.__secnav?.goGroup(+bt.dataset.grp); return; }
      const ra = e.target.closest("[data-aramp]");
      if (ra) { const [k, v] = ra.dataset.aramp.split(":"); RAMP[k] = v;
        $$(`[data-aramp^="${k}:"]`, box).forEach((x) => x.setAttribute("aria-pressed", String(x === ra))); drawRamp(st.data.ramp); return; }
      const b = e.target.closest("[data-aim]"); if (b) return modelPop(b.dataset.aim, b.dataset.k);
      const c = e.target.closest("[data-aco]"); if (c) companyPop(c.dataset.aco);
    }); }
  }

  // 그래프마다 자료 기준일과 수집 시각을 적는다. 기준일은 그 그래프가 실제로 그린 마지막 값의 날짜다.
  function stampAll(d, rv, or, vc, AM) {
    const got = (k) => ((d.sources || {})[k] || {}).fetched_at, full = (a) => (a || []).filter((w) => !w.partial).at(-1), RW = ((d.ramp || {}).weeks || []).at(-1), OR = "OpenRouter";
    const co = AM ? AM.co.map((r) => `${r.c} ${V.day(new Date(r.t).toISOString())}`).join(", ") : "";
    for (const id of ["aiArr", "aiSlope", "aiRev"]) V.asof(id, co, got("revenue"), "Epoch AI, 기사");
    const Q = (((rv.quarterly || {}).combined || []).at(-1) || {}).q;
    if (Q) V.asof("aiQ", V.qtr(Q), got("revenue"), "SEC 공시, 기사");
    if (RW) {
      for (const id of ["aiRampP", "aiRamp"]) V.asof(id, `${V.day(RW.s)}~${V.day(RW.e).slice(5)}`, got("ramp"), "Ramp");
      const P = (d.ramp.prices || []).at(-1), A = (d.ramp.adoption || []).at(-1);
      if (P) V.asof("aiRampPx", V.day(P.d), got("ramp"), "Ramp"); if (A) V.asof("aiRampAd", `${A.m.replace("-", "년 ")}월`, got("ramp"), "Ramp");
    }
    const tw = full(or.weeks), oe = full(or.open_est), pw = (or.open_est || []).at(-1), rk = full((or.rank_chart || {}).weeks), wl = ((((or.spend || {}).official) || {}).weeks || []).at(-1), vd = ((vc || {}).history || []).at(-1);
    if (tw) for (const id of ["aiTokP", "aiTokF"]) V.asof(id, V.wk(tw.week), got("openrouter"), OR);
    if (rk) V.asof("aiRank", V.wk(rk.week), got("openrouter"), OR);
    const cad = d.consumer_ai && ((d.consumer_ai.new_spend || {}).months || []).at(-1); if (cad) V.asof("aiCons", `${cad.m.slice(0, 4)}년 ${+cad.m.slice(5, 7)}월`, "", "PNC 카드 결제");
    const vld = (((d.vercel_labs || {}).history) || []).at(-1); if (vld) V.asof("aiVcLab", V.day(vld.day), got("vercel_labs"), "Vercel AI Gateway");
    if (wl) V.asof("aiWal", V.wk(wl.week), "", `${OR}${(Date.now() - Date.parse(wl.week)) / 864e5 > 21 ? " · 그 뒤로 새 자료 없음" : ""}`);
    if (oe) V.asof("aiWeek", V.wk(oe.week), got("openrouter"), `토큰 ${OR}, 지출 Vercel`);
    if (pw && vd) V.asof("aiOpen", `토큰 ${V.day(pw.week)} 주${pw.partial ? "(진행 중)" : ""}, 지출 ${V.day(vd.day)}`, got("openrouter"), `${OR}, Vercel`);
    const si = ((d.silicon || {}).history || []).at(-1); if (si) V.asof("aiPrice", V.day(si.date), got("silicon"), "Silicon Data");
  }

  // ---------- 모델 팝업: 누른 모델의 토큰 비중(OpenRouter 주간)·토큰/지출 비중(Vercel 매일) 추이 (2026-11-02 사용자 요청)
  const norm = (x) => String(x || "").toLowerCase().replace(/\(.*?\)/g, " ").replace(/[^a-z0-9.]+/g, " ").trim();
  function vcName(vc, name) {           // OpenRouter 이름 → Vercel 이름(같거나, Vercel 이름이 앞부분인 것 중 가장 긴 것)
    const n = norm(name), ks = Object.keys((vc && vc.model_hist) || {});
    return ks.find((k) => norm(k) === n) || ks.filter((k) => n.startsWith(norm(k) + " ")).sort((a, b) => b.length - a.length)[0] || null;
  }
  function orSlug(or, name) {           // Vercel 이름 → OpenRouter 모델(이름이 같으면 그것, 아니면 그 이름으로 시작하는 것 중 최근 비중이 큰 것)
    const n = norm(name), info = or.model_info || {}, H = or.model_hist || {};
    const ks = Object.keys(info).filter((k) => !k.endsWith(":free") && H[k]);
    const last = (k) => { const v = Object.entries(H[k]).sort().at(-1); return v ? [v[0], v[1]] : ["", 0]; };
    const pick = (arr) => arr.sort((a, b) => { const x = last(a), y = last(b); return x[0] !== y[0] ? (y[0] > x[0] ? 1 : -1) : y[1] - x[1]; })[0];
    return pick(ks.filter((k) => norm(info[k].name) === n)) || pick(ks.filter((k) => norm(info[k].name).startsWith(n + " "))) || null;
  }
  function trendChart(xs, series, W, H, xl) {
    const all = series.flatMap((sr) => sr.vals).filter((v) => v != null);
    if (!all.length) return `<p class="none">이 기간에는 자료가 없습니다.</p>`;
    const top = Math.max(5, Math.ceil(Math.max(...all) / 5) * 5), n = xs.length;
    const P = { l: 34, r: 12, t: 10, b: 24 }, X = (i) => P.l + (n === 1 ? 0.5 : i / (n - 1)) * (W - P.l - P.r), Y = (v) => P.t + (1 - v / top) * (H - P.t - P.b);
    let g = "", sv = "", hit = "";
    for (const v of [0, top / 2, top]) g += `<line x1="${P.l}" x2="${W - P.r}" y1="${Y(v)}" y2="${Y(v)}" class="ai-grid"/><text x="${P.l - 5}" y="${Y(v) + 4}" text-anchor="end" class="ai-tk">${+v.toFixed(1)}%</text>`;
    const step = Math.max(1, Math.ceil(n / Math.max(2, Math.floor((W - P.l - P.r) / 62))));
    let ly = ""; xs.forEach((x, i) => { if ((i % step === 0 && X(n - 1) - X(i) > 40) || i === n - 1) g += `<text x="${X(i)}" y="${H - 7}" text-anchor="${i === n - 1 ? "end" : "middle"}" class="ai-tk">${xl(x, ly !== (ly = String(x).slice(0, 4)))}</text>`; });
    for (const sr of series) {
      let seg = [];
      const flush = () => { if (seg.length > 1) sv += `<polyline fill="none" stroke="${sr.color}" stroke-width="${sr.w || 2.2}" stroke-linejoin="round" points="${seg.join(" ")}"/>`; seg = []; };
      sr.vals.forEach((v, i) => { if (v == null) { flush(); return; } seg.push(`${X(i).toFixed(1)},${Y(v).toFixed(1)}`); });
      flush();
      sr.vals.forEach((v, i) => { if (v != null && (n <= (sr.w > 2.2 ? 30 : 60) || sr.vals[i - 1] == null || sr.vals[i + 1] == null)) sv += `<circle cx="${X(i).toFixed(1)}" cy="${Y(v).toFixed(1)}" r="${(n <= 60 ? 2.6 : 2) * (sr.w ? sr.w / 2.2 : 1)}" fill="${sr.color}"/>`; });
      const li = sr.vals.map((v, i) => (v == null ? -1 : i)).filter((i) => i >= 0).at(-1);
      if (li != null && sr.lab !== false) sv += `<text x="${X(li) - 4}" y="${Y(sr.vals[li]) - 7}" text-anchor="end" class="ai-mv" style="fill:${sr.color}">${sr.vals[li].toFixed(1)}%</text>`;
    }
    const bw = (W - P.l - P.r) / Math.max(1, n - 1);
    xs.forEach((x, i) => {
      const t = `${x} · ` + series.filter((sr) => sr.vals[i] != null || sr.miss).map((sr) => `${sr.label} ${sr.vals[i] == null ? sr.miss : pct(sr.vals[i])}`).join(" · ");
      hit += `<rect x="${(X(i) - bw / 2).toFixed(1)}" y="${P.t}" width="${bw.toFixed(1)}" height="${H - P.t - P.b}" fill="transparent" ${tipAttr(t)}/>`;
    });
    return `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" class="ai-svg" role="img">${g}${sv}${hit}</svg>`;
  }
  // Vercel 모델 이름 → 회사(OpenRouter에서 같은 모델을 찾으면 그 회사, 없으면 이름 앞부분으로)
  const VC_CO = [[/^claude/i, "anthropic"], [/^(gpt|o\d|chatgpt|codex)/i, "openai"], [/^grok/i, "x-ai"], [/^glm/i, "z-ai"], [/^deepseek/i, "deepseek"],
    [/^kimi/i, "moonshotai"], [/^(gemini|gemma)/i, "google"], [/^qwen/i, "qwen"], [/^minimax/i, "minimax"], [/^hy\d/i, "tencent"], [/^step/i, "stepfun"],
    [/^mimo/i, "xiaomi"], [/^llama/i, "meta-llama"], [/^(mistral|devstral|codestral)/i, "mistralai"], [/^nemotron/i, "nvidia"]];
  function vcAuthor(or, name) {
    const sl = orSlug(or, name);
    if (sl) return sl.split("/")[0];
    const hit = VC_CO.find(([re]) => re.test(name));
    return hit ? hit[1] : null;
  }
  const trim = (xs, has, min) => { const f = xs.findIndex(has); return f < 0 ? xs : xs.slice(Math.max(0, Math.min(f - 1, xs.length - min))); };
  const LINE = ["#0f9488", "#4f5fd1", "#d2691e", "#7048c4", "#c2185b", "#2e7d32", "#8d6e63", "#0288d1"];
  const stat = (k, v, h) => `<div><div class="k">${k}</div><div class="v">${v}</div>${h ? `<div class="h">${h}</div>` : ""}</div>`;
  const tagOf = (cls) => cls ? `<span class="ai-tag ${cls}">${{ open: "오픈웨이트", closed: "클로즈드", unknown: "미분류" }[cls] || "미분류"}</span>` : "";

  let pop;
  function openPop() {
    if (!pop) {
      pop = document.createElement("div"); pop.className = "sk ai-pop"; pop.hidden = true;
      pop.innerHTML = `<div class="sk-backdrop" data-close></div><article class="sk-panel" role="dialog" aria-modal="true" aria-labelledby="aiPopT">
        <header class="sk-head"><div class="sk-ht"><h3 id="aiPopT"></h3><p class="meta" id="aiPopS"></p></div>
        <button class="icon-btn" data-close aria-label="닫기"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></button></header>
        <div class="ai-ptabs" id="aiPopTabs"></div>
        <div class="sk-body" id="aiPopB"></div></article>`;
      document.body.appendChild(pop);
      pop.addEventListener("click", (e) => {
        if (e.target.closest("[data-close]")) return closePop();
        const t = e.target.closest("[data-ptab]"); if (t) return pop._tabs[t.dataset.ptab]();
        const b = e.target.closest("[data-aim]"); if (b) return modelPop(b.dataset.aim, b.dataset.k);
      });
      addEventListener("keydown", (e) => { if (e.key === "Escape" && !pop.hidden) { e.stopImmediatePropagation(); closePop(); } }, true);
      bindTip(pop);
    }
    if (pop.hidden) { pop._ov = document.body.style.overflow; document.body.style.overflow = "hidden"; }
    pop.hidden = false;
    $(".sk-panel", pop).scrollTop = 0;
  }
  // 탭: 이 모델 / 회사 전체
  function setTabs(model, author, on) {
    const t = [];
    if (model) t.push(`<button type="button" data-ptab="m" class="${on === "m" ? "on" : ""}">이 모델</button>`);
    if (author) t.push(`<button type="button" data-ptab="c" class="${on === "c" ? "on" : ""}">${esc(an(author))} 전체</button>`);
    $("#aiPopTabs", pop).innerHTML = t.length > 1 ? t.join("") : "";
  }
  const popW = () => Math.max(260, Math.min(600, innerWidth) - 40);

  function modelPop(src, key) {
    const d = st.data, or = d.openrouter || {}, vc = d.vercel || null;
    const info = or.model_info || {};
    let slug, vname, name, author, cls;
    if (src === "or") {
      slug = key; const it = info[key] || (or.latest.top_models || []).find((m) => m.slug === key) || {};
      name = it.name || key; author = it.author || key.split("/")[0]; cls = it.cls; vname = vcName(vc, name);
    } else {
      vname = key; slug = orSlug(or, key);
      const vm = ((vc && vc.week && vc.week.models) || []).find((m) => m.name === key) || (vc.models || []).find((m) => m.name === key) || {};
      name = key; cls = vm.cls || (slug && info[slug] ? info[slug].cls : null); author = vcAuthor(or, key);
    }
    openPop();
    pop._tabs = { m: () => modelPop(src, key), c: () => companyPop(author, { src, key }) };
    setTabs(true, author, "m");
    $("#aiPopT", pop).textContent = name;
    $("#aiPopS", pop).innerHTML = [author ? esc(an(author)) : "", tagOf(cls)].filter(Boolean).join(" · ");
    const W = popW();

    const oh = (slug && (or.model_hist || {})[slug]) || {};
    const weeks = trim((or.open_est || []).filter((e) => !e.partial).map((e) => e.week), (w) => oh[w] != null, 8);
    const ov = weeks.map((w) => (oh[w] != null ? oh[w] : null));
    const oPts = weeks.map((w, i) => [w, ov[i]]).filter((x) => x[1] != null);
    const oLast = oPts.at(-1), oMax = oPts.length ? [...oPts].sort((a, b) => b[1] - a[1])[0] : null;
    const vh = (vname && vc && vc.model_hist && vc.model_hist[vname]) || {};
    const days = trim([...new Set(Object.values((vc && vc.model_hist) || {}).flatMap((o) => Object.keys(o)))].sort(), (x) => vh[x], 14);
    const vt = days.map((x) => (vh[x] ? vh[x][0] : null)), vco = days.map((x) => (vh[x] ? vh[x][1] : null));
    const vw = vname && vc && vc.week ? (vc.week.models || []).find((m) => m.name === vname) : null;
    const vr = vc && vc.week ? `${md(vc.week.from)}~${md(vc.week.to)} 평균` : "";

    let html = `<div class="sk-stats">
      ${stat("토큰 비중 · OpenRouter", oLast ? pct(oLast[1]) : "–", oLast ? `${md(oLast[0])} 주` : "상위권 기록 없음")}
      ${stat("최고 토큰 비중 · OpenRouter", oMax ? pct(oMax[1]) : "–", oMax ? `${md(oMax[0])} 주` : "")}
      ${stat("토큰 비중 · Vercel", vw ? pct(vw.tokens) : "–", vw ? vr : "상위 10위 기록 없음")}
      ${stat("지출 비중 · Vercel", vw ? pct(vw.cost) : "–", vw ? vr : "상위 10위 기록 없음")}
    </div>`;
    html += `<h4>토큰 비중 추이 <span class="sub">OpenRouter · 주간 · 전체 토큰에서 차지하는 비중</span></h4>`;
    html += slug && oPts.length ? `<div class="chart-legend"><span><i style="background:var(--ai-tok)"></i>토큰 비중</span></div>${trendChart(weeks, [{ vals: ov, color: "var(--ai-tok)", label: "토큰 비중", miss: "상위권 밖(공개 안 됨)" }], W, 170, md)}`
      : `<p class="none">OpenRouter 상위권에 오른 적이 없거나, 같은 모델을 찾지 못했습니다.</p>`;
    html += `<h4>토큰·지출 비중 추이 <span class="sub">Vercel · 매일 · 전체에서 차지하는 비중</span></h4>`;
    html += vname && (vt.some((v) => v != null) || vco.some((v) => v != null))
      ? `<div class="chart-legend"><span><i style="background:var(--ai-tok)"></i>토큰 비중</span><span><i style="background:var(--ink);height:3px"></i>지출 비중</span></div>${trendChart(days, [{ vals: vt, color: "var(--ai-tok)", label: "토큰 비중", miss: "10위 밖" }, { vals: vco, color: "var(--ink)", label: "지출 비중", miss: "10위 밖" }], W, 190, md)}`
      : `<p class="none">Vercel 상위 10위에 오른 적이 없거나, 같은 모델을 찾지 못했습니다.</p>`;
    html += `<p class="foot-note">OpenRouter가 공개하는 1년 치 기록에는 주마다 상위 9개 모델만 있어서, 9위 밖으로 밀린 주는 선이 끊깁니다(2026년 10월 말부터는 상위 40개까지 따로 모으고 있습니다). Vercel은 매일 토큰과 지출 상위 10개 모델만 공개하기 때문에 10위 밖으로 밀린 날은 비어 있습니다. 같은 모델도 두 곳의 표기가 조금씩 달라서 이름이 비슷한 모델끼리 연결했습니다${src === "or" && vname && norm(vname) !== norm(name) ? `(Vercel ‘${esc(vname)}’)` : src === "vc" && slug && info[slug] && norm(info[slug].name) !== norm(name) ? `(OpenRouter ‘${esc(info[slug].name)}’)` : ""}.${author ? ` 위의 ‘${esc(an(author))} 전체’를 누르면 이 회사의 전체 추이와 모델별 추이가 나옵니다.` : ""}</p>`;
    $("#aiPopB", pop).innerHTML = html;
  }

  // 회사 화면: 회사 합계(굵은 선) + 모델별(가는 선)
  function companyPop(author, back) {
    if (!author) return;
    const d = st.data, or = d.openrouter || {}, vc = d.vercel || null, info = or.model_info || {}, H = or.model_hist || {};
    openPop();
    pop._tabs = back ? { m: () => modelPop(back.src, back.key), c: () => companyPop(author, back) } : { c: () => companyPop(author) };
    setTabs(!!back, author, "c");
    $("#aiPopT", pop).textContent = `${an(author)} 전체`;
    const W = popW();

    // OpenRouter: 회사 합계는 회사별 주간 합계(모든 모델)로 정확히, 모델별은 공개된 상위권 기록으로
    const fw = (or.weeks || []).filter((w) => !w.partial);
    const weeks = fw.map((w) => w.week);
    const coTok = fw.map((w) => (w.total && w.authors[author] != null ? w.authors[author] / w.total * 100 : null));
    const recent = new Set(weeks.slice(-13));
    const inYear = new Set(weeks);
    const slugs = Object.keys(info).filter((k) => info[k].author === author && !k.endsWith(":free") && H[k] && Object.keys(H[k]).some((w) => inYear.has(w)));
    const peak = (k) => Math.max(...Object.entries(H[k]).filter(([w]) => inYear.has(w)).map(([, v]) => v));
    slugs.sort((a, b) => peak(b) - peak(a));
    const showS = slugs.slice(0, LINE.length);
    const cPts = weeks.map((w, i) => [w, coTok[i]]).filter((x) => x[1] != null);
    const cLast = cPts.at(-1), cPrev = cPts.at(-2);
    const cls = { open: 0, closed: 0 };
    for (const k of slugs) if (info[k].cls in cls) cls[info[k].cls]++;
    $("#aiPopS", pop).innerHTML = [`최근 1년 OpenRouter 상위권에 든 모델 ${slugs.length}개`, or.author_open_ratio && or.author_open_ratio[author] != null ? `이 회사 토큰 가운데 오픈웨이트 비중 ${Math.round(or.author_open_ratio[author] * 100)}%` : ""].filter(Boolean).join(" · ");

    // Vercel: 회사 모델(상위 10위 안)의 매일 합계 + 모델별
    const vnames = Object.keys((vc && vc.model_hist) || {}).filter((nm) => vcAuthor(or, nm) === author);
    const allDays = [...new Set(Object.values((vc && vc.model_hist) || {}).flatMap((o) => Object.keys(o)))].sort();
    const days = trim(allDays, (x) => vnames.some((nm) => vc.model_hist[nm][x]), 14);
    const sumOf = (i) => days.map((x) => { let t = 0, any = false; for (const nm of vnames) { const v = vc.model_hist[nm][x]; if (v && v[i] != null) { t += v[i]; any = true; } } return any ? t : null; });
    const vTok = sumOf(0), vCost = sumOf(1);
    const wk = (vc && vc.week && vc.week.models) || [];
    const vwk = wk.filter((m) => vnames.includes(m.name));
    const vSum = (k) => vwk.reduce((t, m) => t + (m[k] || 0), 0);
    const vr = vc && vc.week ? `${md(vc.week.from)}~${md(vc.week.to)} 평균` : "";
    const vOrder = [...vnames].sort((a, b) => ((wk.find((m) => m.name === b) || {}).cost || 0) - ((wk.find((m) => m.name === a) || {}).cost || 0)).slice(0, LINE.length);

    let html = `<div class="sk-stats">
      ${stat("토큰 비중 · OpenRouter", cLast ? pct(cLast[1]) : "–", cLast ? `${md(cLast[0])} 주${cPrev ? ` · 전주 ${pct(cPrev[1])}` : ""}` : "기록 없음")}
      ${stat("1년 전 토큰 비중 · OpenRouter", cPts.length ? pct(cPts[0][1]) : "–", cPts.length ? `${md(cPts[0][0])} 주` : "")}
      ${stat("토큰 비중 · Vercel", vwk.length ? pct(vSum("tokens")) : "–", vwk.length ? `${vr} · 상위 10위 안 모델 합` : "상위 10위 기록 없음")}
      ${stat("지출 비중 · Vercel", vwk.length ? pct(vSum("cost")) : "–", vwk.length ? `${vr} · 상위 10위 안 모델 합` : "상위 10위 기록 없음")}
    </div>`;
    const leg = (arr) => `<div class="chart-legend ai-plg">${arr.map(([c, t, w]) => `<span><i style="background:${c};height:${w || 3}px"></i>${esc(t)}</span>`).join("")}</div>`;
    html += `<h4>토큰 비중 추이 <span class="sub">OpenRouter · 주간 · 전체 토큰에서 차지하는 비중</span></h4>`;
    html += cPts.length ? leg([["var(--ink)", "회사 합계(모든 모델)", 4], ...showS.map((k, i) => [LINE[i], info[k].name])])
      + trendChart(weeks, [{ vals: coTok, color: "var(--ink)", label: "회사 합계", w: 3.2, miss: "" },
          ...showS.map((k, i) => ({ vals: weeks.map((w) => (H[k][w] != null ? H[k][w] : null)), color: LINE[i], label: info[k].name, w: 1.6, lab: false }))], W, 220, md)
      : `<p class="none">OpenRouter 회사별 기록에 이 회사가 없습니다.</p>`;
    html += `<h4>지출 비중 추이 <span class="sub">Vercel · 매일 · 전체 지출에서 차지하는 비중</span></h4>`;
    html += vnames.length ? leg([["var(--ink)", "회사 합계(상위 10위 안 모델)", 4], ...vOrder.map((nm, i) => [LINE[i], nm])])
      + trendChart(days, [{ vals: vCost, color: "var(--ink)", label: "회사 합계", w: 3.2, miss: "" },
          ...vOrder.map((nm, i) => ({ vals: days.map((x) => (vc.model_hist[nm][x] ? vc.model_hist[nm][x][1] : null)), color: LINE[i], label: nm, w: 1.6, lab: false }))], W, 200, md)
      : `<p class="none">Vercel 상위 10위에 오른 이 회사 모델이 없습니다.</p>`;
    html += `<h4>토큰 비중 추이 <span class="sub">Vercel · 매일 · 전체 토큰에서 차지하는 비중</span></h4>`;
    html += vnames.length ? trendChart(days, [{ vals: vTok, color: "var(--ink)", label: "회사 합계", w: 3.2, miss: "" },
          ...vOrder.map((nm, i) => ({ vals: days.map((x) => (vc.model_hist[nm][x] ? vc.model_hist[nm][x][0] : null)), color: LINE[i], label: nm, w: 1.6, lab: false }))], W, 180, md)
      : `<p class="none">Vercel 상위 10위에 오른 이 회사 모델이 없습니다.</p>`;

    // 모델별 표: OpenRouter 모델 + 짝 없는 Vercel 모델
    const used = new Set();
    const rows = slugs.map((k) => {
      const vn = vcName(vc, info[k].name); if (vn) used.add(vn);
      const vm = vn ? wk.find((m) => m.name === vn) : null;
      const lw = Object.entries(H[k]).sort().at(-1);
      return { name: info[k].name, cls: info[k].cls, aim: "or", key: k, or: lw && recent.has(lw[0]) ? lw[1] : null, orw: lw ? lw[0] : null, vt: vm ? vm.tokens : null, vc: vm ? vm.cost : null };
    }).concat(vnames.filter((nm) => !used.has(nm)).map((nm) => {
      const vm = wk.find((m) => m.name === nm);
      return { name: nm, cls: vm ? vm.cls : null, aim: "vc", key: nm, or: null, vt: vm ? vm.tokens : null, vc: vm ? vm.cost : null };
    }));
    rows.sort((a, b) => (b.vc || 0) + (b.or || 0) - ((a.vc || 0) + (a.or || 0)));
    html += `<h4>모델별 <span class="sub">이름을 누르면 그 모델의 추이가 나옴</span></h4>
      <div class="ai-tw"><table class="mem-table ai-cot"><thead><tr><th>모델</th><th class="num">토큰 · OpenRouter</th><th class="num">토큰 · Vercel</th><th class="num">지출 · Vercel</th></tr></thead><tbody>
      ${rows.map((r) => `<tr><td><button type="button" class="lnk ai-mlnk" data-aim="${r.aim}" data-k="${esc(r.key)}">${esc(r.name)}</button> ${tagOf(r.cls)}</td><td class="num">${r.or != null ? `${pct(r.or)}<small> ${md(r.orw)}</small>` : "–"}</td><td class="num">${r.vt ? pct(r.vt) : "10위 밖"}</td><td class="num">${r.vc ? pct(r.vc) : "10위 밖"}</td></tr>`).join("")}
      </tbody></table></div>`;
    html += `<p class="foot-note">OpenRouter 회사 합계에는 그 회사의 모든 모델이 들어 있습니다. 모델별 선은 상위권(1년 치 기록은 상위 9개, 2026년 10월 말부터는 상위 40개)에 든 주만 그리기 때문에 다 더해도 회사 합계보다 작습니다. Vercel은 매일 상위 10개 모델만 공개해서 회사 합계도 10위 안에 든 모델만 더했습니다. 표에서 Vercel 수치는 ${esc(vr)}이고, OpenRouter 수치는 옆에 적힌 주의 비중입니다(최근 13주 동안 상위권에 든 적이 없으면 –). ‘10위 밖’은 그 7일 동안 Vercel 상위 10위에 하루도 들지 못한 모델입니다.</p>`;
    $("#aiPopB", pop).innerHTML = html;
  }
  function closePop() { pop.hidden = true; document.body.style.overflow = pop._ov || ""; $("#tip") && ($("#tip").hidden = true); }

  let rz, lastW = innerWidth;
  addEventListener("resize", () => { if (innerWidth === lastW) return; lastW = innerWidth; clearTimeout(rz); rz = setTimeout(() => { if (st.data && !$("#viewAi").hidden) render(); }, 200); });
  window.__ai = { show: () => load(false), rerender: () => { if (st.data && !$("#viewAi").hidden) render(); }, reload: () => { st.data = null; if (!$("#viewAi").hidden) load(true); } };
})();
