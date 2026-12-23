/* AI 시장 탭 아래 'AI 인프라 수요' 카드 (2026-11-03 추가: 토큰 총량, 지출, GPU 단가 · 2026-11-17 누적 토큰 그래프는 주간 그래프와 겹쳐 빼고 '최근 52주 합계' 타일로 바꿈)
   데이터: docs/data/ai_infra.json — scripts/ai_infra.py 가 매일 09:40·12:40 KST에 만든다(.github/workflows/ai-infra.yml).
   토큰 = OpenRouter 주간 합계(월요일 09:00 KST 마감), 지출 = 빅테크 설비투자(SEC 분기 공시) + OpenRouter 지출 추정(정가 x 토큰),
   GPU = Vast.ai 공개 마켓 중앙값 + RunPod 공개 정가(매일 한 줄씩 쌓음).
   2026-12-14 사용자 요청: GPU 임대료를 '자세히 보기'에서 꺼내 'GPU 임대료' 카드로 따로 세우고, 출처를 다섯 곳으로 늘림
   (Shadeform 클라우드 정가 모음, AWS 스팟, Azure 정가·스팟). 새 출처는 이날부터 쌓인다.
   ai.js·chips.js와 코드를 섞지 않는다. window.__ai(show·rerender·reload)에 얹어서 함께 움직인다. */
(() => {
  const V = window.__aiviz;   // 공통 그래프(aiviz.js)
  const $ = (s, el = document) => el.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const tipAttr = (t) => `data-tip="${esc(t)}"`;
  const ymd = (s) => { const [y, m, d] = s.split("-"); return `${y.slice(2)}.${+m}.${+d}`; };
  const md = (s) => { const [, m, d] = s.split("-"); return `${+m}/${+d}`; };
  const sgn = (v, d = 0) => (v > 0 ? "+" : "") + v.toFixed(d);
  // 토큰 수: 조(10^12)·경(10^16) / 달러: 억·조 달러
  const tok = (v) => v >= 1e16 ? `${(v / 1e16).toFixed(2)}경` : v >= 1e12 ? `${(v / 1e12).toLocaleString(undefined, { maximumFractionDigits: v >= 1e14 ? 0 : 1 })}조` : `${Math.round(v / 1e8).toLocaleString()}억`;
  const dol = (v) => v >= 1e12 ? `${(v / 1e12).toFixed(2)}조 달러` : v >= 1e9 ? `${Math.round(v / 1e8).toLocaleString()}억 달러` : v >= 1e8 ? `${(v / 1e8).toFixed(1)}억 달러` : `${Math.round(v / 1e4).toLocaleString()}만 달러`;
  const bn = (v) => `${Math.round(v / 1e8).toLocaleString()}억 달러`;   // 2026-11-18: 탭 전체를 억 달러로 맞춤(예전 $B)
  const bnAx = (v) => `${Math.round(v / 1e8).toLocaleString()}억`;
  const hr = (v) => v == null ? "–" : `$${v.toFixed(2)}`;
  const st = { data: null, loading: null, tlog: false, crange: "5y", gpuOff: new Set(["A100"]), gsel: "H100", srcOff: new Set(["azod"]) };
  const CO = [["Amazon", "아마존", "var(--cp-s2)"], ["Alphabet", "구글", "var(--cp-s3)"], ["Microsoft", "마이크로소프트", "var(--cp-s1)"], ["Meta", "메타", "var(--cp-s4)"], ["Oracle", "오라클", "var(--cp-s5)"]];
  const GPU = [["B300", "var(--cp-s5)"], ["B200", "var(--cp-s4)"], ["H200", "var(--cp-s2)"], ["H100", "var(--cp-s1)"], ["A100", "var(--cp-s6)"]];
  // 출처: [키, 이름, 그래프 꼬리표, 색, 하루 기록에서 값 꺼내기, 성격]
  const SRC = [
    ["vast", "Vast 시장 중앙값", "Vast", "var(--cp-s1)", (d, k) => d.vast?.[k]?.med, "개인과 소형 업체가 내놓은 매물"],
    ["shade", "클라우드 정가 중앙값", "클라우드", "var(--cp-s2)", (d, k) => d.shade?.[k]?.med, "Shadeform에 등록된 클라우드 업체 정가"],
    ["aws", "AWS 스팟", "AWS", "var(--cp-s3)", (d, k) => d.aws?.[k]?.med, "AWS 유휴 서버 경매가, 지역 중앙값"],
    ["azsp", "Azure 스팟", "Azure", "var(--cp-s4)", (d, k) => d.azure?.[k]?.spot, "Azure 유휴 서버 할인가, 지역 중앙값"],
    ["runpod", "RunPod 정가", "RunPod", "var(--cp-s5)", (d, k) => d.runpod?.[k]?.secure, "RunPod 데이터센터 정가"],
    ["azod", "Azure 정가", "Azure정가", "var(--cp-s7)", (d, k) => d.azure?.[k]?.od, "대형 클라우드 정가, 미국 동부"],
  ];
  const DAY = 864e5;
  // 기록 [{d, v}]에서 lag일 전(그날 또는 그 전 가장 가까운 날) 값과 비교한 변화율. 기록이 그만큼 오래되지 않았으면 null
  function chgAt(pts, lag) {
    if (pts.length < 2) return null;
    const last = pts.at(-1), cut = Date.parse(last.d) - lag * DAY;
    const old = pts.filter((p) => Date.parse(p.d) <= cut).at(-1);
    return old && old.v ? (last.v / old.v - 1) * 100 : null;
  }
  // 최근 7일 평균을 lag일 전 7일 평균과 비교(하루치 매물 변동을 누그러뜨림)
  function chgAvg(pts, lag) {
    if (!pts.length) return null;
    const t1 = Date.parse(pts.at(-1).d), win = (end) => pts.filter((p) => { const t = Date.parse(p.d); return t <= end && t > end - 7 * DAY; }).map((p) => p.v);
    const a = win(t1), b = win(t1 - lag * DAY);
    if (a.length < 3 || b.length < 3) return null;
    const m = (v) => v.reduce((s, x) => s + x, 0) / v.length;
    return { now: m(a), then: m(b), pct: (m(a) / m(b) - 1) * 100 };
  }
  const chg = (pts, lag) => { const a = chgAvg(pts, lag); return a ? a.pct : null; };
  const pctTd = (v) => `<td class="num ${v == null ? "muted" : v >= 0 ? "up" : "down"}">${v == null ? "집계 중" : sgn(v, 1) + "%"}</td>`;
  const tagW = (t) => [...t].reduce((s, ch) => s + (ch.charCodeAt(0) > 255 ? 12.5 : 7.4), 0);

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
  function yScale(lo, hi, log) {          // 눈금 목록과 변환 함수
    if (log) {
      const a = Math.log10(lo) - 0.08, b = Math.log10(hi) + 0.08, ticks = [];
      for (let e = Math.floor(a); e <= b; e++) [1, 2, 5].forEach((m) => { const v = m * 10 ** e; if (Math.log10(v) >= a && Math.log10(v) <= b) ticks.push(v); });
      return { ticks, f: (v) => (Math.log10(Math.max(v, 10 ** a)) - a) / (b - a) };
    }
    const stp = niceStep(hi || 1, 5), top = Math.ceil(hi * 1.08 / stp) * stp, ticks = [];
    for (let v = 0; v <= top + 1e-9; v += stp) ticks.push(v);
    return { ticks, f: (v) => v / top };
  }
  const ma = (vals, n) => vals.map((_, i) => i + 1 < n ? null : vals.slice(i + 1 - n, i + 1).reduce((s, v) => s + v, 0) / n);

  // ---------- 막대 + 이동평균선 (주간 토큰, 분기 설비투자, 주간 지출이 같은 틀)
  // cats: [{label, sub(연도 표시), stack:[{v,c,name}], faded, tip}], line: [값|null], fmt: 눈금 글자
  function barChart(cats, w, o) {
    const mobile = w < 520, H = o.H || Math.round(Math.max(230, Math.min(330, w * 0.42))), P = { l: 8, r: mobile ? 52 : 62, t: 14, b: 40 };
    const tot = cats.map((c) => c.stack.reduce((s, x) => s + x.v, 0));
    const vals = [...tot, ...(o.line || []).filter((v) => v != null)].filter((v) => v > 0);
    if (!vals.length) return "<p class='none'>아직 자료가 없습니다.</p>";
    const S = yScale(Math.min(...vals), Math.max(...vals), o.log);
    const iw = w - P.l - P.r, bw = iw / cats.length, Y = (v) => P.t + (1 - S.f(v)) * (H - P.t - P.b);
    let g = "";
    S.ticks.forEach((v) => { g += `<line class="ai-grid" x1="${P.l}" x2="${w - P.r}" y1="${Y(v)}" y2="${Y(v)}"/><text class="ai-tk" x="${w - P.r + 6}" y="${Y(v) + 3.5}">${o.fmt(v)}</text>`; });
    const every = Math.max(1, Math.ceil(cats.length / (mobile ? 6 : 12) / (o.tickEvery || 1)) * (o.tickEvery || 1));
    cats.forEach((c, i) => {
      const x = P.l + i * bw, gap = Math.min(bw * 0.22, 6);
      let base = o.log ? null : 0;
      c.stack.forEach((s, k) => {
        if (o.log) {   // 로그 눈금에서는 합계 막대 하나만
          if (k) return;
          const y = Y(tot[i]);
          g += `<rect x="${x + gap / 2}" y="${y}" width="${Math.max(1, bw - gap)}" height="${H - P.b - y}" fill="${s.c}" opacity="${c.faded ? 0.35 : 0.85}" rx="1.5"/>`;
          return;
        }
        const y0 = Y(base), y1 = Y(base + s.v);
        g += `<rect x="${x + gap / 2}" y="${y1}" width="${Math.max(1, bw - gap)}" height="${Math.max(0, y0 - y1)}" fill="${s.c}" opacity="${c.faded ? 0.35 : 0.88}"/>`;
        base += s.v;
      });
      if (c.label && (o.sparse || i % every === 0 || c.sub)) g += `<text class="ai-tk" x="${x + bw / 2}" y="${H - P.b + 14}" text-anchor="middle">${esc(c.label)}</text>`;
      if (c.sub) g += `<line x1="${x}" x2="${x}" y1="${H - P.b}" y2="${H - 6}" stroke="var(--ink-2)" opacity=".5"/><text x="${x + 4}" y="${H - 6}" font-size="12" font-weight="700" fill="var(--ink-2)">${esc(c.sub)}</text>`;
      g += `<rect class="cp-hov" x="${x}" y="${P.t}" width="${bw}" height="${H - P.t - P.b}" ${tipAttr(c.tip)}/>`;
    });
    if (o.line) {
      const pts = o.line.map((v, i) => v == null ? null : `${P.l + (i + 0.5) * bw},${Y(v)}`).filter(Boolean);
      if (pts.length > 1) g += `<polyline points="${pts.join(" ")}" fill="none" stroke="var(--ink)" stroke-width="2.2" stroke-dasharray="${o.lineDash || "0"}" stroke-linejoin="round" pointer-events="none"/>`;
    }
    g += `<line class="cp-axis" x1="${P.l}" x2="${w - P.r}" y1="${H - P.b}" y2="${H - P.b}"/><line class="cp-axis" x1="${w - P.r}" x2="${w - P.r}" y1="${P.t}" y2="${H - P.b}"/>`;
    if (o.log) g += `<text class="ai-tk" x="${P.l + 4}" y="${P.t + 10}">로그 눈금</text>`;
    // 마지막 값 꼬리표
    const lv = tot[tot.length - 1 - (cats.at(-1).faded ? 1 : 0)];
    if (lv) { const y = Y(lv), x = w - P.r + 1, tw = P.r - 4; g += `<path d="M${x},${y} l6,-8 h${tw - 6} v16 h-${tw - 6} z" fill="var(--ink)"/><text x="${x + 8}" y="${y + 4}" font-size="12" font-weight="700" fill="var(--surface)">${o.fmt(lv)}</text>`; }
    return `<svg class="ai-svg" viewBox="0 0 ${w} ${H}" width="${w}" height="${H}" role="img" aria-label="${esc(o.aria)}">${g}</svg>`;
  }


  // ---------- 날짜별 선 그래프(GPU 임대료·물량). series: [{tag, c, pts:[{d,v}]}], days: 날짜 목록
  // o.fmt 눈금 글자, o.tagFmt 꼬리표 값, o.ma 이동평균 점선, o.tip(날짜) 풍선 글
  function lineChart(series, days, w, o) {
    const mobile = w < 520, H = Math.round(Math.max(240, Math.min(340, w * 0.42)));
    const on = series.filter((s) => s.pts.length);
    if (!on.length) return `<p class='none'>${o.empty || "그래프에 표시할 항목을 하나 이상 골라 주십시오."}</p>`;
    const tagTxt = (s) => `${s.tag} ${o.tagFmt(s.pts.at(-1).v)}`;
    const P = { l: 8, r: Math.max(mobile ? 56 : 62, Math.ceil(Math.max(...on.map((s) => tagW(tagTxt(s))))) + 16), t: 14, b: 40 };
    // 하루만 튄 값(그 선 중앙값의 2.5배 넘음)은 눈금 계산에서 빼고 그래프 위 끝에 ▲로 붙인다(풍선에는 실제 값)
    const medOf = (v) => { const a = [...v].sort((x, y) => x - y); return a[Math.floor(a.length / 2)]; };
    on.forEach((s) => { const m = medOf(s.pts.map((p) => p.v)); s.cap = m * 2.5; });
    const all = on.flatMap((s) => s.pts.filter((p) => p.v <= s.cap).map((p) => p.v)), hi = Math.max(...all);
    const S = yScale(0, hi, false), top = S.ticks.at(-1), cv = (s, v) => Math.min(v, Math.max(top, hi));
    const t1 = Date.parse(days.at(-1)), t0 = Math.min(Date.parse(days[0]), t1 - 13 * DAY), tEnd = t1 + DAY;
    const X = (d) => P.l + (Date.parse(d) - t0) / (tEnd - t0) * (w - P.l - P.r), Y = (v) => P.t + (1 - S.f(v)) * (H - P.t - P.b);
    let g = "";
    S.ticks.forEach((v) => { g += `<line class="ai-grid" x1="${P.l}" x2="${w - P.r}" y1="${Y(v)}" y2="${Y(v)}"/><text class="ai-tk" x="${w - P.r + 6}" y="${Y(v) + 3.5}">${o.fmt(v)}</text>`; });
    const span = (tEnd - t0) / DAY, dd = new Date(t0); dd.setHours(0, 0, 0, 0);
    while (+dd <= tEnd) {
      const iso = `${dd.getFullYear()}-${String(dd.getMonth() + 1).padStart(2, "0")}-${String(dd.getDate()).padStart(2, "0")}`;
      if (span <= 70 ? dd.getDay() === 1 : dd.getDate() === 1) g += `<text class="ai-tk" x="${X(iso)}" y="${H - P.b + 14}" text-anchor="middle">${span <= 70 ? md(iso) : dd.getMonth() + 1 + "월"}</text>`;
      dd.setDate(dd.getDate() + 1);
    }
    on.forEach((s) => {
      if (s.pts.length > 1) g += `<polyline points="${s.pts.map((p) => `${X(p.d)},${Y(cv(s, p.v))}`).join(" ")}" fill="none" stroke="${s.c}" stroke-width="2.2" stroke-linejoin="round"/>`;
      s.pts.forEach((p) => { g += `<circle cx="${X(p.d)}" cy="${Y(cv(s, p.v))}" r="${s.pts.length > 30 ? 0 : 3.2}" fill="${s.c}"/>`; });
      s.pts.filter((p) => p.v > Math.max(top, hi)).forEach((p) => { g += `<text x="${X(p.d)}" y="${P.t + 9}" text-anchor="middle" font-size="11" font-weight="700" fill="${s.c}">▲${esc(o.tagFmt(p.v))}</text>`; });
      if (o.ma && s.pts.length >= 7) {
        const m = ma(s.pts.map((p) => p.v), 7);
        const pts = s.pts.map((p, i) => m[i] == null ? null : `${X(p.d)},${Y(cv(s, m[i]))}`).filter(Boolean);
        if (pts.length > 1) g += `<polyline points="${pts.join(" ")}" fill="none" stroke="${s.c}" stroke-width="1.3" stroke-dasharray="4 3" opacity=".75"/>`;
      }
    });
    const tags = on.map((s) => ({ s, y: Y(cv(s, s.pts.at(-1).v)) })).sort((a, b) => a.y - b.y);
    for (let k = 1; k < tags.length; k++) if (tags[k].y - tags[k - 1].y < 17) tags[k].y = tags[k - 1].y + 17;
    const over = tags.length ? tags.at(-1).y - (H - P.b - 8) : 0;
    if (over > 0) tags.forEach((t) => (t.y -= over));
    tags.forEach(({ s, y }) => { const x = w - P.r + 1, tw = P.r - 4; g += `<path d="M${x},${y} l6,-8 h${tw - 6} v16 h-${tw - 6} z" fill="${s.c}"/><text x="${x + 8}" y="${y + 4}" font-size="12" font-weight="700" fill="#fff">${esc(tagTxt(s))}</text>`; });
    days.forEach((d, i) => {
      const x = X(d), xp = i ? (X(days[i - 1]) + x) / 2 : P.l, xn = i < days.length - 1 ? (x + X(days[i + 1])) / 2 : w - P.r;
      g += `<rect class="cp-hov" x="${xp}" y="${P.t}" width="${Math.max(2, xn - xp)}" height="${H - P.t - P.b}" ${tipAttr(o.tip(d))}/>`;
    });
    g += `<line class="cp-axis" x1="${P.l}" x2="${w - P.r}" y1="${H - P.b}" y2="${H - P.b}"/><line class="cp-axis" x1="${w - P.r}" x2="${w - P.r}" y1="${P.t}" y2="${H - P.b}"/>`;
    return `<svg class="ai-svg" viewBox="0 0 ${w} ${H}" width="${w}" height="${H}" role="img" aria-label="${esc(o.aria)}">${g}</svg>`;
  }

  // ---------- GPU 임대료 카드(2026-12-14 'AI 인프라 수요'의 '자세히 보기'에서 꺼냄)
  // ---------- 빅테크 설비투자 컨센서스 (2026-12-22 사용자 요청) ----------
  // 자료: ai_infra.json 의 consensus = config/capex_consensus.json(손으로 적는 자료, 실적 시즌마다 Claude 예약 작업이 고침).
  // 숫자 단위는 10억 달러. 화면에서는 억 달러로 바꿔 쓴다. ai.js 한눈에 판도 window.__infraCons 로 같은 계산을 쓴다.
  function consSum(c) {
    if (!c || !c.companies) return null;
    const rows = CO.map(([k, n, col]) => ({ k, n, col, ...(c.companies[k] || {}) })).filter((r) => r.y1 && r.y1.v != null);
    if (!rows.length) return null;
    const y1 = rows.reduce((a, r) => a + r.y1.v, 0), y0 = rows.every((r) => r.y0 && r.y0.v != null) ? rows.reduce((a, r) => a + r.y0.v, 0) : null;
    const H = (c.history || []).filter((h) => h.y1 != null).sort((a, b) => a.asof.localeCompare(b.asof)), last = H.at(-1);
    const cut = last ? Date.parse(last.asof) - 75 * DAY : 0, old = H.filter((h) => Date.parse(h.asof) <= cut).at(-1);
    const rev = old ? (y1 / old.y1 - 1) * 100 : null;
    // 한 달 전: 마지막 기록보다 25일 넘게 앞선 기록 가운데 가장 늦은 것(석 달 전과 같은 기록이면 따로 보이지 않는다)
    const mcut = last ? Date.parse(last.asof) - 25 * DAY : 0, mfar = last ? Date.parse(last.asof) - 45 * DAY : 0, mon = H.filter((h) => Date.parse(h.asof) <= mcut).at(-1);
    const mo = mon && mon !== old && Date.parse(mon.asof) >= mfar ? (y1 / mon.y1 - 1) * 100 : null;
    // 그다음 해(y2): 회사별 값이 다 있으면 더하고, 없으면 c.agg_y2(다른 곳의 합계 전망)를 쓴다
    const all2 = rows.every((r) => r.y2 && r.y2.v != null), y2 = all2 ? rows.reduce((a, r) => a + r.y2.v, 0) : null;
    const gr2 = y2 != null ? (y2 / y1 - 1) * 100 : c.agg_y2 && c.agg_y2.gr != null ? c.agg_y2.gr : null;
    return { rows, y1, y0, gr: y0 ? (y1 / y0 - 1) * 100 : null, old, rev, mon, mo, y2, gr2, all2, n: rows.length };
  }
  function consCard(d) {
    const c = d.consensus, S = consSum(c);
    if (!S) return "";
    const Y0 = c.this_year, Y1 = c.next_year, b = (v) => bn(v * 1e9);
    const kind = { guide: "가이던스", cons: "컨센서스", actual: "실적" };
    const tr = S.rows.map((r) => {
      const g = r.y0 && r.y0.v ? (r.y1.v / r.y0.v - 1) * 100 : null;
      return `<tr><td><span class="ai-dot" style="background:${r.col}"></span>${r.n}${r.basis ? `<small class="muted"> ${esc(r.basis)}</small>` : ""}</td>
        <td class="num">${r.y0 && r.y0.v != null ? `${b(r.y0.v)}<small class="muted"> ${kind[r.y0.kind] || ""}</small>` : "–"}</td>
        <td class="num"><b>${b(r.y1.v)}</b></td><td class="num ${g == null ? "" : g >= 0 ? "up" : "down"}">${g == null ? "–" : sgn(g) + "%"}</td>
        ${S.all2 ? `<td class="num cs-y2" data-l="${c.next_year + 1}년 예상">${b(r.y2.v)}<small class="${r.y2.v >= r.y1.v ? "up" : "down"}"> ${sgn((r.y2.v / r.y1.v - 1) * 100)}%</small></td>` : ""}
        <td class="cs-g">${esc(r.guide || "")}${r.guide_date ? ` <span class="muted">(${ymd(r.guide_date)})</span>` : ""}</td></tr>`;
    }).join("");
    const revTxt = S.rev == null ? "" : Math.abs(S.rev) < 2 ? ` 석 달 전(${ymd(S.old.asof)}) 예상치 ${b(S.old.y1)}와 비교하면 거의 바뀌지 않았습니다.` : ` 석 달 전(${ymd(S.old.asof)}) 예상치 ${b(S.old.y1)}와 비교하면 <b class="${S.rev > 0 ? "up" : "down"}">${Math.abs(S.rev).toFixed(1)}%</b> ${S.rev > 0 ? "높아졌습니다" : "낮아졌습니다"}.`;
    const moTxt = S.mo == null ? "" : ` 한 달 전(${ymd(S.mon.asof)})보다는 ${Math.abs(S.mo) < 1 ? "거의 달라지지 않았습니다" : `<b class="${S.mo > 0 ? "up" : "down"}">${Math.abs(S.mo).toFixed(1)}%</b> ${S.mo > 0 ? "높아졌습니다" : "낮아졌습니다"}`}.`;
    const g2 = c.agg_y2 || {}, y2Txt = S.gr2 == null ? "" : ` ${Y1 + 1}년 설비투자는 ${S.y2 != null ? `${b(S.y2)}로 ` : ""}${Y1}년보다 <b class="${S.gr2 >= 0 ? "up" : "down"}">${Math.abs(S.gr2).toFixed(0)}%</b> ${S.gr2 >= 0 ? "늘어날" : "줄어들"} 것으로 예상합니다${!S.all2 && g2.src ? `(${esc(g2.src)})` : ""}.${S.gr != null && S.gr2 < S.gr / 2 ? ` 다만 증가율은 ${Y1}년의 절반에도 못 미칩니다.` : ""}`;
    // 신호 세기 네 단계: 막대 세 칸이 차오른다. 옛 자료의 아직·주의·경고도 읽는다
    const SLV = [["신호 없음", "이 신호에 해당하는 소식이 없습니다."], ["조짐", "확인되지 않은 보도가 나왔거나 변화가 아직 작습니다."], ["일부 확인", "실제로 나타났지만 일부 회사나 제품에 그칩니다."], ["뚜렷함", "여러 회사로 번졌거나 하락 폭이 커서 분명합니다."]];
    const sLv = (v) => { const i = SLV.findIndex((x) => x[0] === v); return i >= 0 ? i : ({ "아직": 0, "주의": 2, "경고": 3 }[v] ?? -1); };   // 모르는 값은 -1: 신호가 조용히 사라지지 않게 "확인 필요"로 보인다
    const sBar = (n) => `<span class="cs-bar cs-v${n}" aria-hidden="true"><i></i><i></i><i></i></span>`;
    const sLeg = `<div class="cs-leg">${SLV.map((x, n) => `<div>${sBar(n)}<b class="cs-v${n}">${x[0]}</b><span>${x[1]}</span></div>`).join("")}</div>`;
    // 신호 점검 표 두 개: g 가 "side" 면 순서와 상관없이 보는 신호, 나머지는 먼저 나오는 순서대로 적은 신호. z 는 과거 사례 구간, src 는 출처 여러 개(옛 자료는 u 하나)
    const sigRows = (L) => L.map((x) => {
      const ln = (x.src && x.src.length ? x.src : (x.u ? [{ t: "출처", u: x.u }] : [])).map((v) => `<a href="${esc(v.u)}" target="_blank" rel="noopener">${esc(v.t)}</a>`).join(", ");
      return `<tr><td>${esc(x.k)}${x.z ? `<small class="cs-z">${esc(x.z)}</small>` : ""}</td><td class="cs-s">${sBar(sLv(x.s))}<b class="cs-v${sLv(x.s)}">${(SLV[sLv(x.s)] || ["확인 필요"])[0]}</b></td><td class="cs-g">${esc(x.t)}${ln ? `<span class="cs-src">출처: ${ln}</span>` : ""}</td></tr>`;
    }).join("");
    const sigTbl = (L) => `<div class="ai-tw"><table class="ai-rep cs-sig"><thead><tr><th>신호</th><th>신호 세기</th><th>최근 상황</th></tr></thead><tbody>${sigRows(L)}</tbody></table></div>`;
    const sOrd = (c.signals || []).filter((x) => x.g !== "side"), sSide = (c.signals || []).filter((x) => x.g === "side"), sAs = c.signals_asof ? `<span class="sub">${ymd(c.signals_asof)} 기준</span>` : "";
    const sigs = (sOrd.length ? `<h3 class="ai-h3">투자가 꺾일 때 먼저 나오는 신호부터 ${sAs}</h3>
      ${c.signals_lead ? `<p class="cs-sl">${esc(c.signals_lead)}</p>` : ""}
      <p class="cs-sl muted">표에는 먼저 나오는 신호를 위에 적었습니다. 신호 이름 옆의 구간은 과거 사례에서 그 신호가 주로 나온 때입니다. 막대가 많이 찰수록 투자가 꺾인다는 신호가 강합니다.</p>
      ${sLeg}
      ${sigTbl(sOrd)}
      <p class="foot-note">구간은 주가가 오르기 시작해 바닥을 찍고 공급사가 감산에 나설 때까지를 여덟 단계로 나눈 것입니다. 주가는 4구간부터 꺾이고 6구간에서 가장 빠르게 떨어집니다. 과거 사례 14건을 날짜로 비교해 보면 고객사 주문 축소, 공급사 가이던스 하향, 증권사 투자의견 하향, 공급사 감산 순서로 나온 경우가 많았습니다. 다만 고객사 주문이 줄었다는 소식이 끝내 나오지 않은 사례도 14건 가운데 7건이나 돼서, 이 소식이 없다고 안심할 수는 없습니다. 공급사 감산은 대체로 주가가 한 차례 저점을 찍은 뒤에 나왔습니다.</p>` : "")
      + (sSide.length ? `<h3 class="ai-h3">빅테크의 투자 계획과 자금 사정</h3>
      <p class="cs-sl muted">나오는 순서가 정해져 있지 않은 신호는 따로 모았습니다. 과거 고객사들은 주문을 끊기 직전까지도 상황이 좋다고 말했기 때문에, 여기에 나쁜 소식이 없더라도 위의 표를 함께 확인해야 합니다.</p>
      ${sigTbl(sSide)}
      <p class="foot-note">빅테크는 반도체와 전력기기 회사의 고객사입니다. 과거 사례를 보면 컨센서스는 주가보다 늦게 내려왔습니다. 두 표에는 회사 발표뿐 아니라 언론 보도를 인용한 내용도 있습니다.</p>` : "");
    const views = (c.views || []).map((v) => `<li>${esc(v.t)}${v.u ? ` <a href="${esc(v.u)}" target="_blank" rel="noopener">출처</a>` : ""}</li>`).join("");
    const src = [...new Map(S.rows.flatMap((r) => r.src || []).map((x) => [x.u, x])).values()].map((x) => `<a href="${esc(x.u)}" target="_blank" rel="noopener">${esc(x.t)}</a>`).join(", ");
    return `<section class="card in-card cs-card" id="inCons">
      <div class="card-head wrap"><h2>빅테크 설비투자 컨센서스는 어떤가 <span class="sub">${Y1}년 예상 · 단위 억 달러</span></h2></div>
      <p class="ai-meta">기준 ${ymd(c.asof)} · 매주 기사와 회사 발표를 확인해 갱신${c.next ? ` · 다음 갱신 ${esc(c.next)}` : ""}</p>
      <p class="ai-lead">증권가는 빅테크 ${S.n}곳의 ${Y1}년 설비투자 합계를 <b>${b(S.y1)}</b>로 예상합니다.${S.gr != null ? ` ${Y0}년 ${b(S.y0)}보다 <b class="${S.gr >= 0 ? "up" : "down"}">${Math.abs(S.gr).toFixed(0)}%</b> ${S.gr >= 0 ? "많은" : "적은"} 규모입니다.` : ""}${revTxt}${moTxt}${y2Txt}</p>
      ${V.how(`${Y0}년부터 ${S.all2 ? Y1 + 1 : Y1}년까지 회사별 설비투자 예상치를 정리했습니다. 증권사 예상치를 평균한 숫자이고, 회계연도가 다른 회사도 1월~12월 기준으로 맞췄습니다. 맨 오른쪽은 회사가 실적 발표에서 직접 밝힌 가이던스인데, 금융리스를 포함하거나 자사 회계연도로 발표하는 곳이 있어 컨센서스와 조금 다를 수 있습니다.`)}
      <div class="ai-tw"><table class="ai-rep cp-tbl"><thead><tr><th>회사</th><th class="num">${Y0}년</th><th class="num">${Y1}년 예상</th><th class="num">증가율</th>${S.all2 ? `<th class="num cs-y2">${c.next_year + 1}년 예상</th>` : ""}<th>회사 가이던스</th></tr></thead><tbody>${tr}</tbody>
        <tfoot><tr><th>합계</th><th class="num">${S.y0 != null ? b(S.y0) : "–"}</th><th class="num"><b>${b(S.y1)}</b></th><th class="num ${S.gr == null ? "" : S.gr >= 0 ? "up" : "down"}">${S.gr == null ? "–" : sgn(S.gr) + "%"}</th>${S.all2 ? `<th class="num cs-y2" data-l="${c.next_year + 1}년 예상">${b(S.y2)}<small class="${S.gr2 >= 0 ? "up" : "down"}"> ${sgn(S.gr2)}%</small></th>` : ""}<th></th></tr></tfoot></table></div>
      ${c.read && c.read.now ? V.read(esc(c.read.now), esc(c.read.mean || "")) : V.read(`${S.gr != null ? `증권가는 내년에도 투자가 ${S.gr >= 30 ? "크게 " : ""}늘어날 것으로 봅니다. ` : ""}${S.rev != null ? (Math.abs(S.rev) < 2 ? "최근 석 달 동안 예상치는 거의 바뀌지 않았습니다." : S.rev > 0 ? "최근 석 달 동안 예상치를 높이면서 투자 규모를 더 크게 보기 시작했습니다." : "다만 최근 석 달 동안 예상치를 낮추면서 투자 증가세가 꺾일 가능성을 반영하기 시작했습니다.") : "예상치가 얼마나 바뀌었는지는 다음 기록부터 비교합니다."}`,
        "엔비디아와 메모리, 전력기기 회사의 내년 매출이 빅테크 설비투자에 달려 있습니다. 다만 컨센서스가 높아질수록 기대가 이미 주가에 반영됐을 가능성도 커서, 실제 투자가 예상보다 덜 늘면 관련주가 먼저 흔들릴 수 있습니다. 빅테크도 늘어난 투자를 몇 년에 걸쳐 감가상각비로 떠안으면서 이익이 줄어듭니다.")}
      ${sigs}
      ${views ? `<h3 class="ai-h3">다른 기관의 전망</h3><ul class="cs-v">${views}</ul>` : ""}
      ${c.notes ? `<p class="foot-note">${esc(c.notes)}</p>` : ""}
      ${src ? `<p class="foot-note">출처: ${src}</p>` : ""}
    </section>`;
  }
  function gpuCard(d) {
    const gd = d.gpu?.days || [], gl = gd.at(-1);
    if (!gl) return "";
    const k = st.gsel, days = gd.map((x) => x.d);
    const ser = (fn, kk = k) => gd.map((x) => ({ d: x.d, v: fn(x, kk) })).filter((p) => p.v);
    const ERR = { vast: "Vast", runpod: "RunPod", shade: "Shadeform", aws: "AWS", azure: "Azure" };
    const errs = (d.gpu?.errors || []).map((e) => ERR[e] || e);

    // 한 줄 결론: Vast(기록이 가장 긴 출처)의 최근 7일 평균을 30일 전 7일 평균과 비교 + 물량 + 다른 출처 확인
    const vp = ser(SRC[0][4]), vq = ser((x, kk) => x.vast?.[kk]?.gpus);
    const pc = chgAvg(vp, 30), qc = chgAvg(vq, 30);
    let lead = "";
    if (pc) {
      const pTxt = Math.abs(pc.pct) < 3 ? `30일 전(${hr(pc.then)})과 거의 같습니다` : `30일 전 ${hr(pc.then)}보다 <b class="${pc.pct >= 0 ? "up" : "down"}">${Math.abs(pc.pct).toFixed(1)}%</b> ${pc.pct >= 0 ? "올랐습니다" : "내렸습니다"}`;
      lead = `${k} 시장가(Vast 중앙값, 최근 7일 평균)는 <b>${hr(pc.now)}</b>로 ${pTxt}.`;
      if (qc) lead += ` 빌릴 수 있는 ${k}은 하루 평균 ${Math.round(qc.now).toLocaleString()}장으로 같은 기간 ${Math.abs(qc.pct) < 5 ? "거의 변화가 없습니다" : `<b class="${qc.pct >= 0 ? "up" : "down"}">${Math.abs(qc.pct).toFixed(0)}%</b> ${qc.pct >= 0 ? "늘었습니다" : "줄었습니다"}`}.`;
      if (qc && pc.pct >= 3 && qc.pct <= -5) lead += " 한 달 전보다 가격은 오르고 물량은 줄어 공급이 빠듯해진 것으로 보입니다.";
      else if (qc && pc.pct <= -3 && qc.pct >= 5) lead += " 한 달 전보다 가격은 내리고 물량은 늘어 공급에 여유가 생긴 것으로 보입니다.";
    }
    const wk = SRC.filter(([sk]) => ["vast", "shade", "aws", "azsp"].includes(sk)).map(([sk, n, , , fn]) => ({ n, v: chg(ser(fn), 7) })).filter((x) => x.v != null);
    if (wk.length >= 2) {
      const up = wk.filter((x) => x.v >= 2).length, dn = wk.filter((x) => x.v <= -2).length;
      lead += !up && !dn ? ` 지난주와 비교하면 시세 출처 ${wk.length}곳 모두 변동 폭이 2%를 넘지 않았습니다.`
        : ` 지난주와 비교하면 시세 출처 ${wk.length}곳 가운데 ${up && dn ? `${up}곳은 오르고 ${dn}곳은 내렸습니다` : up ? `${up}곳이 올랐고 내린 곳은 없습니다` : `${dn}곳이 내렸고 오른 곳은 없습니다`}${up >= 2 && !dn ? ". 여러 곳이 함께 올라 시장 전반의 임대료가 오르는 것으로 보입니다" : dn >= 2 && !up ? ". 여러 곳이 함께 내려 시장 전반의 임대료가 내리는 것으로 보입니다" : ". 아직 시장 전체가 한 방향으로 움직인다고 보기는 어렵습니다"}.`;
    } else {
      const since = gd.find((x) => x.shade || x.aws || x.azure)?.d;
      if (since) lead += ` 다른 출처 네 곳은 ${+since.slice(5, 7)}월 ${+since.slice(8)}일부터 집계하기 시작했습니다. 2주가 지나면 지난주와 비교해 가격이 같은 방향으로 움직이는지 함께 확인합니다.`;
    }

    const gTabs = GPU.slice().reverse().map(([g]) => `<button class="toggle" aria-pressed="${g === k}" data-gsel="${g}">${g}</button>`).join("");
    const sBtns = SRC.map(([sk, n, , c, fn]) => { const v = fn(gl, k); return v ? `<button class="cp-lgb${st.srcOff.has(sk) ? " off" : ""}" data-src="${sk}" style="--c:${c}"><i></i><span>${n}</span><b>${hr(v)}</b></button>` : ""; }).join("");
    const sRows = SRC.map(([sk, n, , c, fn, about]) => {
      const pts = ser(fn);
      if (!pts.length) return "";
      const lastD = pts.at(-1).d;
      return `<tr><td><span class="ai-dot" style="background:${c}"></span><b>${n}</b><br><small class="muted">${about}${lastD !== gl.d ? ` · ${ymd(lastD)} 기준` : ""}</small></td><td class="num"><b>${hr(pts.at(-1).v)}</b></td>${pctTd(chg(pts, 7))}${pctTd(chg(pts, 30))}</tr>`;
    }).join("");
    const sh = gl.shade?.[k];
    const shTxt = sh?.clouds ? `Shadeform에 ${k}을 올린 클라우드 업체 ${sh.clouds}곳 가운데 지금 바로 빌릴 수 있는 곳은 <b>${sh.avail}곳</b>${sh.low ? `이고, 그중 가장 싼 곳은 시간당 ${hr(sh.low)}입니다` : "입니다"}.` : "";
    const gRows = GPU.slice().reverse().map(([g, c]) => {
      const v = gl.vast?.[g] || {};
      return `<tr><td><span class="ai-dot" style="background:${c}"></span><b>${g}</b></td><td class="num"><b>${hr(v.med)}</b><br><small class="muted">${v.p25 ? `${hr(v.p25)} ~ ${hr(v.p75)}` : ""}</small></td><td class="num muted">${v.gpus ? v.gpus.toLocaleString() + "장" : "매물 없음"}</td>${pctTd(chg(ser(SRC[0][4], g), 30))}</tr>`;
    }).join("");
    const gBtns = GPU.slice().reverse().map(([g, c]) => `<button class="cp-lgb${st.gpuOff.has(g) ? " off" : ""}" data-gpu="${g}" style="--c:${c}"><i></i><span>${g}</span><b>${hr(gl.vast?.[g]?.med)}</b></button>`).join("");

    return `<section class="card in-card gp-card">
      <div class="card-head wrap"><h2>GPU는 모자란가 <span class="sub">GPU 임대료 · AI 칩 1장을 1시간 빌리는 가격</span></h2></div>
      <p class="ai-meta">${ymd(gl.d)} 기준 · 매일 09:40·12:40 KST 자동 수집${errs.length ? ` · <b class="ai-bad">이번 수집 실패: ${errs.join(", ")} (이전 수치 표시)</b>` : ""}</p>
      <div class="cp-tabs gp-tabs">${gTabs}</div>
      ${lead ? `<p class="ai-lead">${lead}</p>` : ""}
      <h3 class="ai-h3">출처별 임대료 <span class="sub">${k} 1장 · 시간당 달러</span></h3>
      <div class="cp-lgs">${sBtns}</div>
      ${V.how("출처마다 선 하나로 그렸습니다. 수요가 바뀌면 스팟과 Vast 가격이 먼저 움직이고, 클라우드 정가는 뒤늦게 따라옵니다. 여러 선이 함께 오르면 GPU가 부족하다고 봅니다.")}
      <div id="gpSrc"></div>
      ${V.read("", "임대료가 오르면 GPU 수요가 공급을 웃돈다고 볼 수 있어 엔비디아와 GPU 임대 회사에 유리합니다. 반대로 임대료가 내리는데도 빅테크가 투자를 계속 늘리면 GPU가 남아돌 수 있습니다.")}
      <p class="cp-sub">이름표를 누르면 선을 켜고 끌 수 있습니다.${gl.azure?.[k]?.od ? " Azure 정가는 다른 출처보다 훨씬 비싸서 처음에는 꺼 뒀습니다." : ""}</p>
      <div class="ai-tw"><table class="ai-rep cp-tbl gp-tbl"><thead><tr><th>출처</th><th class="num">현재</th><th class="num">지난주 대비</th><th class="num">한 달 전 대비</th></tr></thead><tbody>${sRows}</tbody></table></div>
      <h3 class="ai-h3">빌릴 수 있는 물량 <span class="sub">${k} · 지금 Vast에 올라와 있는 GPU 수</span></h3>
      <div id="gpQty"></div>
      <p class="cp-sub">${shTxt}</p>
      <h3 class="ai-h3">GPU 모델별 시장가 <span class="sub">Vast 중앙값 · 점선은 7일 이동평균</span></h3>
      <div class="cp-lgs">${gBtns}</div>
      <div id="gpAll"></div>
      <div class="ai-tw"><table class="ai-rep cp-tbl gp-tbl"><thead><tr><th>GPU</th><th class="num">시장 중앙값</th><th class="num">매물 수</th><th class="num">한 달 전 대비</th></tr></thead><tbody>${gRows}</tbody></table></div>
      <p class="foot-note">임대료는 출처마다 움직이는 시점이 다릅니다. 유휴 서버를 경매로 파는 스팟 가격과 개인·소형 업체의 매물 가격(Vast)이 수요 변화에 가장 먼저 반응하고, 클라우드 정가는 몇 주에서 몇 달 뒤에 따라옵니다. 그래서 스팟과 매물 가격이 함께 오르면서 물량이 줄어들면 공급이 빠듯해지기 시작했다고 봅니다. 한 곳만 움직였다면 그 회사 사정일 수 있으니, 두 곳 이상이 같은 방향으로 움직이는지 확인합니다.</p>
      <p class="foot-note">Vast 가격은 지금 빌릴 수 있는 매물의 1장당 가격을 GPU 수로 가중한 중앙값이고, 표에서 그 아래 적힌 작은 글씨는 매물의 가운데 절반이 몰려 있는 가격대입니다. H100 매물은 하루 수십 장 정도라 몇 건만 빠져도 가격이 흔들립니다. 그래서 표의 변화율은 하루 가격 대신 최근 7일 평균을 지난주와 한 달 전의 7일 평균과 비교해 계산했습니다. 하루만 크게 튄 가격은 그래프 맨 위에 ▲와 함께 실제 가격을 적었습니다.</p>
      <p class="foot-note">클라우드 정가 중앙값은 Shadeform에 등록된 Lambda, Crusoe, Hyperstack 같은 업체에서 가장 싼 1장당 정가를 하나씩 뽑아 구했습니다. AWS 스팟은 8장짜리 서버(H100은 p5, H200은 p5e·p5en, B200·B300은 p6, A100은 p4de)의 스팟 가격을 8로 나눠 지역별로 구한 뒤 그 중앙값을 썼고, Azure도 8장짜리 VM 가격을 8로 나눴습니다. Azure H200은 스팟 할인이 없어 정가만 나옵니다. RunPod 정가는 회사가 공개한 정찰가라 자주 바뀌지 않습니다. 이 정가가 오르면 가격 인상이 확정됐다고 보면 됩니다.</p>
      <p class="foot-note">과거 시세를 공개하는 곳이 없어 Vast와 RunPod는 2026년 11월 3일부터, 나머지 세 곳은 2026년 12월 14일부터 매일 직접 기록하고 있습니다. 공개된 보도에 따르면 H100의 1년 계약 가격은 2025년 10월 시간당 1.70달러에서 2026년 3월 2.35달러로 약 40% 올랐습니다(SemiAnalysis). 자료: <a href="https://vast.ai/" target="_blank" rel="noopener">Vast.ai</a>, <a href="https://www.shadeform.ai/" target="_blank" rel="noopener">Shadeform</a>, <a href="https://aws.amazon.com/ec2/spot/pricing/" target="_blank" rel="noopener">AWS 스팟 가격</a>, <a href="https://azure.microsoft.com/pricing/details/virtual-machines/linux/" target="_blank" rel="noopener">Azure 가격</a>, <a href="https://www.runpod.io/pricing" target="_blank" rel="noopener">RunPod</a>.</p>
    </section>`;
  }
  function gpuDraw(d) {
    const gd = d.gpu?.days || [];
    if (!gd.length || !$("#gpSrc")) return;
    const k = st.gsel, days = gd.map((x) => x.d), byD = Object.fromEntries(gd.map((x) => [x.d, x]));
    const ser = (fn, kk = k) => gd.map((x) => ({ d: x.d, v: fn(x, kk) })).filter((p) => p.v);
    const on = SRC.filter(([sk]) => !st.srcOff.has(sk)).map(([sk, n, tag, c, fn]) => ({ n, tag, c, fn, pts: ser(fn) }));
    $("#gpSrc").innerHTML = lineChart(on, days, W($("#gpSrc")), { fmt: (v) => `$${v}`, tagFmt: (v) => v.toFixed(2), aria: `${k} 출처별 시간당 임대료`,
      tip: (dd) => `${ymd(dd)} · ` + on.map((s) => { const v = s.fn(byD[dd], k); return v ? `${s.tag} ${hr(v)}` : null; }).filter(Boolean).join(", ") });
    const q = [{ tag: k, c: "var(--cp-s1)", pts: ser((x, kk) => x.vast?.[kk]?.gpus) }];
    $("#gpQty").innerHTML = lineChart(q, days, W($("#gpQty")), { fmt: (v) => `${v.toLocaleString()}`, tagFmt: (v) => `${v.toLocaleString()}장`, aria: `${k} 빌릴 수 있는 GPU 수`, ma: true, empty: "아직 자료가 없습니다.",
      tip: (dd) => `${ymd(dd)} · ${k} ${(byD[dd].vast?.[k]?.gpus ?? 0).toLocaleString()}장${byD[dd].shade?.[k]?.clouds ? ` · 재고가 있는 클라우드 ${byD[dd].shade[k].avail}/${byD[dd].shade[k].clouds}곳` : ""}` });
    const all = GPU.filter(([g]) => !st.gpuOff.has(g)).map(([g, c]) => ({ tag: g, c, pts: ser(SRC[0][4], g) }));
    $("#gpAll").innerHTML = lineChart(all, days, W($("#gpAll")), { fmt: (v) => `$${v}`, tagFmt: (v) => v.toFixed(2), aria: "GPU 모델별 시간당 임대료 추이", ma: true, empty: "그래프에 표시할 GPU를 하나 이상 골라 주십시오.",
      tip: (dd) => `${ymd(dd)} · ` + all.map((s) => byD[dd].vast?.[s.tag]?.med ? `${s.tag} ${hr(byD[dd].vast[s.tag].med)}` : null).filter(Boolean).join(", ") });
  }

  function render() {
    const d = st.data, box = $("#infraBody");
    if (!d || !box) return;
    bindTip(box);
    const src = d.sources || {}, NAMES = { tokens: "토큰 총량", spend: "지출 추정", capex: "설비투자", gpu: "GPU 임대료" };
    const bad = Object.entries(src).filter(([, v]) => !v.ok).map(([k]) => NAMES[k] || k);

    // 토큰
    const tw = (d.tokens?.weeks || []);
    const done = tw.filter((h) => !h.partial), last = done.at(-1), first = done[0];
    const mult = last && first ? last.total / first.total : null, weeksSpan = last && first ? Math.round((Date.parse(last.week) - Date.parse(first.week)) / 6048e5) : 0;
    const prev4 = done.length > 4 ? done.at(-5) : null;
    // 최근 52주 합계(2026-11-17: 시작점이 의미 없는 '누적 토큰'을 대신함). 52주가 다 차야 보여 준다.
    const y52 = done.length >= 52 ? { sum: done.slice(-52).reduce((t, h) => t + h.total, 0), from: done.at(-52).week } : null;
    const tCats = tw.map((h, i) => ({ label: md(h.week), sub: i && h.week.slice(0, 4) !== tw[i - 1].week.slice(0, 4) ? h.week.slice(0, 4) : "", faded: h.partial,
      stack: [{ v: h.total, c: "var(--ai-tok)" }], tip: `${ymd(h.week)} 주 · ${tok(h.total)} 토큰${h.partial ? " (아직 집계 중)" : ""}` }));
    const tLine = ma(tw.map((h) => h.total), 4).map((v, i) => tw[i].partial ? null : v);

    // 설비투자
    const cx = d.capex || {}, ctot = (cx.total || []).filter((t) => t.n === CO.length);
    const cFrom = st.crange === "all" ? "" : `${new Date().getFullYear() - (st.crange === "5y" ? 5 : 3)}Q`;
    const cShow = ctot.filter((t) => t.q >= cFrom);
    const cLast = ctot.at(-1), cYoY = ctot.length > 4 ? (cLast.usd / ctot.at(-5).usd - 1) * 100 : null, cYoYp = ctot.length > 5 ? (ctot.at(-2).usd / ctot.at(-6).usd - 1) * 100 : null;
    const c4 = ma(ctot.map((t) => t.usd), 4), c4map = Object.fromEntries(ctot.map((t, i) => [t.q, c4[i]]));
    const ann = ctot.length >= 4 ? ctot.slice(-4).reduce((s, t) => s + t.usd, 0) : null;
    const cCats = cShow.map((t, i) => ({ label: t.q.endsWith("Q1") ? `${t.q.slice(0, 4)}` : "", sub: "",
      stack: CO.map(([k, , c]) => ({ v: cx.companies?.[k]?.[t.q]?.usd || 0, c })),
      tip: `${t.q.slice(0, 4)}년 ${t.q.slice(-1)}분기 · 합계 ${bn(t.usd)} · ` + CO.map(([k, n]) => `${n} ${bn(cx.companies?.[k]?.[t.q]?.usd || 0)}`).join(", ") }));
    const cTbl = CO.map(([k, n, c]) => {
      const s = cx.companies?.[k] || {}, qs = Object.keys(s).sort(), q = qs.at(-1), v = s[q]?.usd, y = s[qs.at(-5)]?.usd;
      return `<tr><td><span class="ai-dot" style="background:${c}"></span>${n}</td><td class="tnum">${q ? `${q.slice(2, 4)}년 ${q.slice(-1)}분기` : "–"}</td><td class="num"><b>${v ? bn(v) : "–"}</b></td><td class="num ${v && y ? (v >= y ? "up" : "down") : ""}">${v && y ? sgn((v / y - 1) * 100) + "%" : "–"}</td><td class="num muted">${qs.length >= 4 ? bn(qs.slice(-4).reduce((a, k2) => a + s[k2].usd, 0)) : "–"}</td><td class="tnum muted">${s[q]?.filed ? ymd(s[q].filed) : ""}</td></tr>`;
    }).join("");

    // 지출 추정
    const sp = d.spend || {}, sw = sp.weeks || [], sl = sw.at(-1) || sp.latest_seen || {};
    const sCats = sw.map((h) => ({ label: md(h.week), sub: "", stack: [{ v: h.usd, c: "var(--ai-cost)" }], tip: `${ymd(h.week)} 주 · 추정 ${dol(h.usd)} · 100만 토큰당 $${h.usd_per_m}${h.approx ? " (근사값)" : ""}` }));
    const sTop = (sl.top || []).slice(0, 8).map((t, i) => `<tr><td class="num muted">${i + 1}</td><td>${esc(t.name)}</td><td class="num"><b>${dol(t.usd)}</b></td><td class="num muted">${sl.usd ? (t.usd / sl.usd * 100).toFixed(1) + "%" : ""}</td><td class="num muted">${tok(t.tokens)}</td><td class="num muted">$${(t.usd / t.tokens * 1e6).toFixed(2)}</td></tr>`).join("");

    const tile = (k, v, sub) => `<div class="tile ai-tile"><div class="k">${k}</div><div class="v">${v}</div><div class="d">${sub}</div></div>`;
    box.innerHTML = `<section class="card in-card">
      <div class="card-head wrap"><h2>빅테크 투자는 이어지나 <span class="sub">설비투자 · 단위 억 달러</span></h2></div>
      <p class="ai-meta">갱신 ${esc(d.updated_at)} · 매일 09:40·12:40 KST 자동 수집${bad.length ? ` · <b class="ai-bad">이번 수집 실패: ${bad.join(", ")} (이전 수치 표시)</b>` : ""}</p>
      ${cLast ? `<p class="ai-lead">빅테크 5사가 ${cLast.q.slice(2, 4)}년 ${cLast.q.slice(-1)}분기 데이터센터와 서버에 투자한 돈은 <b>${bn(cLast.usd)}</b>${cYoY != null ? `로, 1년 전보다 <b class="${cYoY >= 0 ? "up" : "down"}">${Math.abs(cYoY).toFixed(0)}%</b> ${cYoY >= 0 ? "늘었습니다" : "줄었습니다"}` : "입니다"}.${mult ? ` OpenRouter에서 쓰인 주간 토큰은 ${weeksSpan}주 만에 <b>${mult.toFixed(1)}배</b>로 늘었습니다.` : ""}</p>` : ""}
      ${V.how("빅테크 다섯 곳이 분기마다 데이터센터와 서버, GPU에 투자한 금액을 막대로 쌓았습니다. 회사는 색으로 구분했고, 맨 아래 줄에는 1년 전 같은 분기 대비 증가율을 적었습니다.")}
      <div id="inCapN"></div>
      ${V.read(`${ann ? `최근 4개 분기 투자액을 합치면 <b>${dol(ann)}</b>입니다. ` : ""}${cYoY != null && cYoYp != null ? `전년 동기 대비 증가율은 직전 분기 ${sgn(cYoYp)}%에서 이번 분기 ${sgn(cYoY)}%로 ${cYoY >= cYoYp ? "높아졌습니다" : "낮아졌습니다"}.` : ""}`, "빅테크가 투자한 돈은 엔비디아와 메모리, 전력기기 회사의 매출이 됩니다. 그래서 투자액이 늘더라도 증가율이 꺾이면 관련주가 먼저 흔들릴 수 있습니다. 빅테크도 투자를 늘린 만큼 나중에 감가상각비가 불어나 이익이 줄어듭니다.")}
      <details class="ai-more" data-more="infra"${st.more ? " open" : ""}><summary>자세히 보기 · 설비투자 장기 추이, 토큰 총량, 회사별 표, 지출 추정</summary><div class="ai-more-b">
      <h3 class="ai-h3">설비투자 장기 추이 <span class="sub">점선은 4분기 이동평균</span></h3>
      <div class="cp-ctl"><div class="chart-legend">${CO.map(([, n, c]) => `<span><i style="background:${c}"></i>${n}</span>`).join("")}</div>
        <div class="cp-tabs">${[["3y", "3년"], ["5y", "5년"], ["all", "전체"]].map(([k, t]) => `<button class="toggle" aria-pressed="${st.crange === k}" data-cr="${k}">${t}</button>`).join("")}</div></div>
      <div id="inCap"></div>
      <div class="tiles ai-tiles">
        ${last ? tile("지난주 토큰 (OpenRouter)", tok(last.total), `${ymd(last.week)} 주${mult ? ` · ${weeksSpan}주 전의 <b class="up">${mult.toFixed(1)}배</b>` : ""}`) : ""}
        ${y52 ? tile("최근 52주 합계", tok(y52.sum), `${ymd(y52.from)} 주 ~ ${ymd(last.week)} 주`) : ""}
        ${cLast ? tile("빅테크 5사 설비투자", bn(cLast.usd), `${cLast.q.slice(2, 4)}년 ${cLast.q.slice(-1)}분기${cYoY != null ? ` · 1년 전보다 <b class="${cYoY >= 0 ? "up" : "down"}">${sgn(cYoY)}%</b>` : ""}`) : ""}
      </div>

      <h3 class="ai-h3">주간 토큰 총량 <span class="sub">OpenRouter에서 쓰인 입력·출력 토큰 합계</span></h3>
      <div class="cp-ctl"><div class="chart-legend"><span><i style="background:var(--ai-tok)"></i>주간 합계</span><span><i style="background:var(--ink);height:3px"></i>4주 이동평균</span><span><i style="background:var(--ai-tok);opacity:.35"></i>진행 중인 주</span></div>
        <div class="cp-tabs"><button class="toggle" aria-pressed="${st.tlog}" data-tlog="1">로그 눈금</button></div></div>
      <div id="inTok"></div>
      <p class="cp-sub">${prev4 && last ? `4주 전(${ymd(prev4.week)} 주 ${tok(prev4.total)})보다 <b class="${last.total >= prev4.total ? "up" : "down"}">${Math.abs((last.total / prev4.total - 1) * 100).toFixed(1)}%</b> ${last.total >= prev4.total ? "늘었습니다" : "줄었습니다"}. ` : ""}로그 눈금을 켜면 같은 비율로 늘어난 구간이 같은 높이로 그려져, 증가세가 빨라지는지 느려지는지 쉽게 알 수 있습니다.</p>
      <p class="foot-note">OpenRouter는 여러 회사의 AI 모델을 한곳에서 파는 중개 서비스라, 시장 전체 가운데 일부만 집계됩니다. OpenAI, 구글, Anthropic이 자체 API로 직접 판 토큰은 빠져 있고, 값싼 중국 모델의 비중이 높습니다. 그래도 매주 같은 기준으로 집계하기 때문에 수요가 얼마나 빠르게 늘어나는지 파악하기에는 충분합니다. 1조는 10<sup>12</sup>, 1경은 10<sup>16</sup>입니다.</p>

      <div class="ai-tw"><table class="ai-rep cp-tbl"><thead><tr><th>회사</th><th>최근 분기</th><th class="num">설비투자</th><th class="num">1년 전 대비</th><th class="num">최근 4분기 합</th><th>공시일</th></tr></thead><tbody>${cTbl}</tbody></table></div>
      <p class="foot-note">SEC에 제출된 분기·연간 보고서의 현금흐름표에서 '유형자산 취득' 금액을 가져왔습니다(아마존은 '생산 자산 취득'). 분기 보고서에는 연초부터 누적된 금액이 실리기 때문에 앞 분기까지의 금액을 빼서 분기 투자액을 구했습니다. 회계연도가 다른 마이크로소프트와 오라클은 분기 말이 가장 가까운 달력 분기에 맞췄습니다. 리스로 빌린 데이터센터는 포함되지 않아 실제 투자 규모는 이보다 큽니다.</p>

      <h3 class="ai-h3">토큰 지출 추정 <span class="sub">OpenRouter 주간 · 모델별 토큰 × 정가</span></h3>
      ${sl.usd ? `<div class="ai-run"><span>${sl.week ? `${ymd(sl.week)} 주` : "최근 7일"} 추정 지출</span><b>${dol(sl.usd)}</b><em>유료 토큰 100만 개당 평균 $${sl.usd_per_m}${sl.approx ? " · 월요일 확정 전 근사값" : ""}</em></div>` : ""}
      ${sw.length > 1 ? `<div id="inSpend"></div>` : `<p class="cp-sub">지출 추정은 2026년 11월 첫 주부터 집계하기 시작했습니다. 매주 월요일 09:40에 지난주 금액이 추가되고, 4주 치가 모이면 이동평균선도 함께 나옵니다.</p>`}
      <div class="ai-tw"><table class="ai-rep cp-tbl"><thead><tr><th class="num">#</th><th>모델</th><th class="num">추정 지출</th><th class="num">비중</th><th class="num">토큰</th><th class="num">100만 토큰당</th></tr></thead><tbody>${sTop}</tbody></table></div>
      <p class="foot-note">OpenRouter는 지출 총액을 공개하지 않습니다. 그래서 모델마다 그 주에 쓰인 입력·출력·캐시 토큰에 OpenRouter 정가를 곱해 더했습니다. 무료 모델은 0원으로 계산했고, 대량 할인이나 개인 키(BYOK) 정산 차이는 반영하지 못해 실제 금액과는 차이가 있습니다. 개발자들은 토큰을 값싼 모델에서 많이 쓰지만, 돈은 대부분 비싼 상위 모델에 씁니다.</p>

      <p class="foot-note">자료: <a href="https://openrouter.ai/rankings" target="_blank" rel="noopener">OpenRouter</a>(CC BY 4.0), <a href="https://www.sec.gov/edgar" target="_blank" rel="noopener">SEC EDGAR</a>. 투자 참고용 자료입니다.</p>
      </div></details>
    </section>${consCard(d)}${gpuCard(d)}`;
    if (tw.length) $("#inTok").innerHTML = barChart(tCats, W($("#inTok")), { line: tLine, log: st.tlog, fmt: tok, aria: "OpenRouter 주간 토큰 총량" });
    if (ctot.length > 5) {
      const el = $("#inCapN"), R = ctot.slice(-Math.min(V.fit(W(el), 48), ctot.length - 4)), v = (k, q) => cx.companies?.[k]?.[q]?.usd || 0, e8 = (x) => Math.round(x / 1e8).toLocaleString();
      const yy = R.map((t) => { const b = ctot[ctot.indexOf(t) - 4]; return b ? sgn((t.usd / b.usd - 1) * 100) + "%" : "–"; });
      el.innerHTML = V.fig({ W: W(el), aria: "빅테크 5사 분기 설비투자", totals: R.map((t) => e8(t.usd)),
        cols: R.map((t, i) => ({ label: `${t.q.slice(-1)}분기`, sub: i === 0 || t.q.endsWith("Q1") ? `${t.q.slice(0, 4)}년` : "", tip: `${t.q.slice(0, 4)}년 ${t.q.slice(-1)}분기 · 합계 ${bn(t.usd)} · ${CO.map(([k, n]) => `${n} ${bn(v(k, t.q))}`).join(", ")}` })),
        bars: CO.map(([k, n, c]) => ({ name: n, color: c, vals: R.map((t) => v(k, t.q)) })),
        rows: [...CO.map(([k, n, c]) => ({ name: n === "마이크로소프트" ? "MS" : n, color: c, vals: R.map((t) => e8(v(k, t.q))) })), { name: "합계", bold: true, vals: R.map((t) => e8(t.usd)) }, { name: "1년 전 대비", vals: yy }] });
    }
    if (cShow.length) $("#inCap").innerHTML = barChart(cCats, W($("#inCap")), { line: cShow.map((t) => c4map[t.q]), lineDash: "5 3", fmt: bnAx, aria: "빅테크 5사 분기 설비투자", sparse: true });
    if ($("#inSpend")) $("#inSpend").innerHTML = barChart(sCats, W($("#inSpend")), { line: ma(sw.map((h) => h.usd), 4), fmt: (v) => !v ? "0" : v >= 1e8 ? `${+(v / 1e8).toFixed(2)}억` : `${Math.round(v / 1e4).toLocaleString("ko-KR")}만`, aria: "OpenRouter 주간 지출 추정", H: 220 });
    gpuDraw(d);
    // 그래프마다 자료 기준일과 수집 시각
    const got = (k) => ((d.sources || {})[k] || {}).fetched_at, gd = (d.gpu?.days || []).at(-1)?.d;
    if (cLast) { const f = CO.map(([k]) => cx.companies?.[k]?.[cLast.q]?.filed).filter(Boolean).sort().at(-1); for (const id of ["inCapN", "inCap"]) V.asof(id, `${V.qtr(cLast.q)}${f ? `, 마지막 공시 ${V.day(f)}` : ""}`, got("capex"), "SEC"); }
    if (tw.length) V.asof("inTok", `${V.day(tw.at(-1).week)} 주${tw.at(-1).partial ? "(진행 중)" : ""}`, got("tokens"), "OpenRouter");
    if (sw.length) V.asof("inSpend", V.wk(sw.at(-1).week), got("spend"), "OpenRouter");
    if (gd) { V.asof("gpSrc", V.day(gd), got("gpu"), "Vast, Shadeform, AWS, Azure, RunPod"); for (const id of ["gpQty", "gpAll"]) V.asof(id, V.day(gd), got("gpu"), "Vast"); }
    box.querySelector('[data-more="infra"]')?.addEventListener("toggle", (e) => { if (e.target.open === !!st.more) return; st.more = e.target.open; render(); });
    box.querySelectorAll("[data-tlog]").forEach((el) => el.addEventListener("click", () => { st.tlog = !st.tlog; render(); }));
    box.querySelectorAll("[data-cr]").forEach((el) => el.addEventListener("click", () => { st.crange = el.dataset.cr; render(); }));
    box.querySelectorAll("[data-gsel]").forEach((el) => el.addEventListener("click", () => { st.gsel = el.dataset.gsel; render(); }));
    box.querySelectorAll("[data-src]").forEach((el) => el.addEventListener("click", () => { const k = el.dataset.src; st.srcOff.has(k) ? st.srcOff.delete(k) : st.srcOff.add(k); render(); }));
    box.querySelectorAll("[data-gpu]").forEach((el) => el.addEventListener("click", () => { const k = el.dataset.gpu; st.gpuOff.has(k) ? st.gpuOff.delete(k) : st.gpuOff.add(k); render(); }));
  }

  async function load(force) {
    if (!$("#infraBody")) return;
    if (!st.data || force) {
      if (!st.loading || force) st.loading = fetch("data/ai_infra.json?v=" + Date.now(), { cache: "no-store" }).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); });
      try { st.data = await st.loading; } catch (e) { st.loading = null; $("#infraBody").innerHTML = "<p class='ai-meta'>AI 인프라 수요 자료를 불러오지 못했습니다. 잠시 후 새로고침해 주십시오.</p>"; return; }
    }
    render();
  }
  const visible = () => !$("#viewAi").hidden;
  let lastW = innerWidth, rz;
  addEventListener("resize", () => { if (innerWidth === lastW) return; lastW = innerWidth; clearTimeout(rz); rz = setTimeout(() => { if (st.data && visible()) render(); }, 200); });

  window.__infraCons = consSum;   // ai.js 한눈에 판 '빅테크 투자 컨센서스는 어떤가' 줄이 같은 계산을 쓴다
  const ai = window.__ai || {};
  window.__ai = {
    show: () => { ai.show && ai.show(); load(false); },
    rerender: () => { ai.rerender && ai.rerender(); if (st.data && visible()) render(); },
    reload: () => { ai.reload && ai.reload(); st.data = null; if (visible()) load(true); },
  };
  if (visible()) load(false);
})();
