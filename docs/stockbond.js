/* 매크로 탭 미국 지표 끝 '밸류에이션 (참고)' 묶음: 세계 주식 시총 ÷ 채권 잔액, 버핏 지수 (2026-12-15 사용자 요청)
   자료: data/stock_bond.json (scripts/stock_bond.py), data/buffett.json (scripts/buffett.py), us-econ.yml 이 매일.
   두 지표 모두 위험 단계로 판정하지 않는다(표본이 적고 기준선이 시대마다 달라서). 계산을 바꾸면 스크립트 머리말도 고친다.
   macro.js 는 미국 지표를 그릴 때 window.__sb.cards() 만 부른다. 자료가 오면 매크로 탭을 다시 그린다. */
(() => {
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const st = { sb: null, bf: null, sp: "all" };
  const SP = [["all", "전체"], ["y25", "25년"], ["y10", "10년"]];
  const ym = (m) => `${m.slice(2, 4)}.${+m.slice(5, 7)}`;
  const mon = (m) => `${m.slice(0, 4)}년 ${+m.slice(5, 7)}월`;
  const qd = (d) => `${d.slice(0, 4)}년 ${+d.slice(5, 7)}월 말`;
  const pct = (v) => `${(+v).toFixed(1)}%`;
  const get = (u) => fetch(u + "?v=" + Date.now(), { cache: "no-store" }).then((r) => r.ok ? r.json() : null).catch(() => null);
  Promise.all([get("data/stock_bond.json"), get("data/buffett.json")]).then(([a, b]) => {
    st.sb = a && a.annual ? a : null;
    st.bf = b && b.us ? b : null;
    if (st.sb || st.bf) window.__macro && window.__macro.rerender();
  });
  const small = () => innerWidth < 640;
  const grid = (L, R, W, y, ticks, fmt) => ticks.map((t) => `<line x1="${L}" x2="${W - R}" y1="${y(t).toFixed(1)}" y2="${y(t).toFixed(1)}" stroke="var(--grid)"/><text x="${L - 5}" y="${(y(t) + 4).toFixed(1)}" text-anchor="end" font-size="12" fill="var(--muted)">${fmt(t)}</text>`).join("");

  // ---------- 세계 주식 시총 ÷ 채권 잔액 ----------
  function sbChart(j) {
    const cols = [];
    let gap = false;
    j.annual.forEach((r, i) => {
      if (i && r[0] - j.annual[i - 1][0] > 1) cols.push({ gap: true }), gap = true;
      cols.push({ t: String(r[0]), v: r[3], k: r[0] === j.bond_year ? "last" : "year", tip: `${r[0]}년 말 주식 ${r[1]}조$ ÷ 채권 ${r[2]}조$ = ${pct(r[3])}` });
    });
    j.monthly.forEach((r) => cols.push({ t: ym(r.m), v: r.adj ?? r.raw, raw: r.raw, k: "month", tip: `${mon(r.m)} WFE ${r.eq.toFixed(1)}조$ · 그대로 ${pct(r.raw)} · SIFMA 기준 ${pct(r.adj ?? r.raw)}` }));
    const sm = small(), W = sm ? 360 : 640, H = sm ? 210 : 230, L = 40, R = 8, T = 10, B = 26;
    const lo = 50, hi = Math.max(115, Math.ceil(Math.max(...cols.filter((c) => !c.gap).map((c) => c.v)) / 5) * 5 + 5);
    const y = (v) => T + (H - T - B) * (1 - (v - lo) / (hi - lo));
    const bw = (W - L - R) / cols.length, x = (i) => L + bw * i;
    let g = grid(L, R, W, y, [60, 70, 80, 90, 100, 110].filter((t) => t < hi), (t) => `${t}%`);
    g += `<line x1="${L}" x2="${W - R}" y1="${y(100).toFixed(1)}" y2="${y(100).toFixed(1)}" stroke="var(--ink)" stroke-dasharray="4 3" opacity=".6"/><text x="${L + 4}" y="${(y(100) - 4).toFixed(1)}" font-size="12" fill="var(--muted)">100% = 같은 크기</text>`;
    const C = { year: "var(--mx0)", last: "var(--mx4)", month: "var(--mx4)" };
    cols.forEach((c, i) => {
      if (c.gap) { g += `<text x="${(x(i) + bw / 2).toFixed(1)}" y="${(y(lo) - 6).toFixed(1)}" text-anchor="middle" font-size="12" fill="var(--muted)">…</text>`; return; }
      const yy = y(c.v);
      g += `<rect x="${(x(i) + bw * 0.14).toFixed(1)}" y="${yy.toFixed(1)}" width="${(bw * 0.72).toFixed(1)}" height="${(y(lo) - yy).toFixed(1)}" fill="${C[c.k]}" opacity="${c.k === "last" ? 0.55 : 1}"><title>${esc(c.tip)}</title></rect>`;
      if (c.raw != null && c.raw !== c.v) g += `<line x1="${(x(i) + bw * 0.1).toFixed(1)}" x2="${(x(i) + bw * 0.9).toFixed(1)}" y1="${y(c.raw).toFixed(1)}" y2="${y(c.raw).toFixed(1)}" stroke="var(--ink)" stroke-width="1.5"/>`;
    });
    let xt = "";
    const want = new Set([j.annual[0][0], 2011, 2015, 2019, 2022, j.bond_year].map(String));
    if (j.monthly.length) want.add(ym(j.monthly.at(-1).m));
    cols.forEach((c, i) => { if (!c.gap && want.has(c.t)) xt += `<text x="${(x(i) + bw / 2).toFixed(1)}" y="${H - 8}" text-anchor="middle" font-size="12" fill="var(--muted)">${c.t}</text>`; });
    return `<div class="mx-chart"><div class="mx-chart-t">연말 비율과 ${j.bond_year + 1}년 월말 비율 <span>${gap ? "2007~2010년은 자료 없음" : ""}</span></div>
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="세계 주식 시총 ÷ 채권 잔액">${g}<line x1="${L}" x2="${W - R}" y1="${H - B}" y2="${H - B}" stroke="var(--muted)"/>${xt}</svg>
      <div class="chart-legend"><span><i style="background:var(--mx0)"></i>연말 (SIFMA)</span><span><i style="background:var(--mx4)"></i>${j.bond_year + 1}년 월말 (WFE를 SIFMA 기준으로 환산)</span><span>검은 가로줄 = WFE 값 그대로 나눈 비율</span></div></div>`;
  }

  function sbCard() {
    const j = st.sb;
    if (!j) return "";
    const a = j.annual, ly = a.at(-1), m = j.monthly.at(-1);
    const over = a.filter((r) => r[3] >= 90), fell = over.filter((r) => { const n = a.find((x) => x[0] === r[0] + 1); return n && n[1] < r[1]; });
    const rose = over.map((r) => { const n = a.find((x) => x[0] === r[0] + 1); return n && n[1] >= r[1] ? Object.assign([...r], { g: ((n[1] / r[1] - 1) * 100).toFixed(1) }) : null; }).filter(Boolean);
    const lowGuess = m ? (m.adj ?? m.raw) / (1 + (j.bond_cagr5 || 0) / 100) : null;
    const big = m ? pct(m.adj ?? m.raw) : pct(ly[3]);
    const say = m
      ? `${mon(m.m)} 말 세계 주식 시총은 WFE 집계로 ${m.eq.toFixed(1)}조 달러입니다. ${j.bond_year}년 말 채권 잔액 ${j.bond}조 달러와 그대로 나누면 ${pct(m.raw)}이고, WFE에 없는 거래소까지 SIFMA 방식으로 더해 보면 ${pct(m.adj ?? m.raw)}입니다. ${j.bond_year}년 말 비율 ${pct(ly[3])}는 자료가 있는 해 가운데 가장 높았습니다. 채권 잔액도 해마다 늘기 때문에, 올해 채권이 최근 5년 평균(연 ${j.bond_cagr5}%)만큼 늘었다면 지금 비율은 ${pct(lowGuess)} 안팎으로 내려갈 듯합니다.`
      : `${j.bond_year}년 말 세계 주식 시총은 ${ly[1]}조 달러, 채권 잔액은 ${ly[2]}조 달러로 비율은 ${pct(ly[3])}입니다.`;
    return `<article class="card mx-card pc-card sb-card" style="--c:var(--mx0)">
      <div class="mx-head"><div><div class="mx-name">세계 주식 시총 ÷ 세계 채권 잔액</div><div class="mx-dir">📊 높을수록 주식값이 빚(채권) 규모보다 커졌다는 뜻 · 위험 단계는 매기지 않음</div></div><span class="mx-chip" style="--c:var(--mx0)">참고 지표</span></div>
      <div class="mx-val"><b>${big}</b><span class="ec-date">${m ? `${mon(m.m)} 말 · SIFMA 기준 환산` : `${ly[0]}년 말`}</span>${m ? `<span class="mx-chg flat"><small>WFE 그대로</small>${pct(m.raw)}</span>` : ""}</div>
      <p class="pc-say">${say}</p>
      ${sbChart(j)}
      <div class="pc-edu">
        <h4>무엇을 보나</h4>
        <p>전 세계 상장 주식의 시가총액을 전 세계 채권 발행 잔액으로 나눈 값입니다. 연말 값은 SIFMA 자본시장 팩트북에서 가져오는데, 주식은 세계거래소연맹(WFE), 채권은 국제결제은행(BIS) 자료에 SIFMA 추정을 더한 값입니다. 채권 잔액은 해마다 꾸준히 늘고 주식 시총은 주가에 따라 크게 오르내리기 때문에, 이 비율은 대부분 주가가 채권 잔액보다 빨리 오를 때 올라갑니다. 그래서 버핏 지수처럼 주식이 비싸졌는지를 보는 지표로 읽는 편이 맞습니다.</p>
        <h4>지난 기록</h4>
        <p>비율이 90%를 넘은 해는 ${over.map((r) => `${r[0]}년(${pct(r[3])})`).join(", ")}입니다. 이 가운데 다음 해에 세계 주식 시총이 줄어든 해는 ${fell.map((r) => r[0] + 1 + "년").join(", ")}입니다.${rose.length ? ` 반대로 ${rose.map((r) => `${r[0]}년`).join(", ")}에는 비율이 90%를 넘었는데도 다음 해 시총이 ${rose.map((r) => `${r.g}%`).join(", ")} 더 늘었습니다.` : ""} 사례가 몇 번뿐이고 2018년과 2022년에는 금리 인상이라는 더 직접적인 이유도 있었기 때문에, 90%를 넘으면 조정이 온다는 규칙으로 쓰기는 어렵습니다.</p>
        <h4>읽을 때 주의할 점</h4>
        <ul>
          <li><b>올해 값은 분모가 작년 말에 멈춰 있습니다.</b> 세계 채권 잔액은 1년에 한 번(SIFMA, 8월쯤) 나오기 때문에 올해 월별 비율은 ${j.bond_year}년 말 채권으로 나눕니다. 채권은 ${j.bond_year}년에 ${j.bond_last_growth}%, 최근 5년 평균 연 ${j.bond_cagr5}% 늘었으니 올해 비율은 실제보다 높게 나옵니다.</li>
          <li><b>WFE 월간 값은 SIFMA 연말 값보다 작습니다.</b> 같은 해 12월 WFE 값과 SIFMA 연말 값을 견주면 SIFMA 쪽이 ${Object.entries(j.k).map(([y, k]) => `${y}년 ${((k - 1) * 100).toFixed(1)}%`).join(", ")} 큽니다. WFE 회원이 아닌 거래소를 SIFMA가 추정해 더하기 때문입니다. 막대는 이 비율만큼 늘려 SIFMA 기준으로 맞춘 값이고, 검은 가로줄이 WFE 값을 그대로 나눈 비율입니다.</li>
          <li><b>WFE 월간 대시보드는 호수 이름과 자료 월이 두 달 어긋납니다.</b> 12월호에 실린 시총은 10월 말 값입니다. 여기서는 자료 월로 바꿔 그렸고, WFE가 호를 거른 달(2026년 4월 자료)은 비어 있습니다.</li>
          <li><b>환율이 섞입니다.</b> 모두 달러로 바꾼 값이어서 달러가 약하면 해외 주식과 채권이 함께 커 보입니다. ${j.bond_year}년 채권 잔액이 많이 늘어난 데도 달러 약세가 섞였을 수 있습니다.</li>
          <li>2007~2010년 값은 아직 원문을 찾지 못해 비워 두었습니다. 2000~2006년 값은 SIFMA 옛 자료(2007년 부록)라 지금 판과 집계 범위가 조금 다를 수 있습니다.</li>
        </ul>
      </div>
      <div class="mx-foot">자료 SIFMA Capital Markets Fact Book 2026(2025년 말까지)·Global Addendum 2007(2000~2006년), WFE Focus 월간 대시보드 · 갱신 ${esc(j.updated_at)}</div></article>`;
  }

  // ---------- 버핏 지수 ----------
  function bfChart(j) {
    const yrs = st.sp === "y10" ? 10 : st.sp === "y25" ? 25 : 999;
    const end = j.us.at(-1)[0], from = `${+end.slice(0, 4) - yrs}${end.slice(4)}`;
    const us = j.us.filter((r) => r[0] >= from), w = (j.world || []).filter((r) => `${r[0]}-12-31` >= us[0][0]);
    const now = j.us_now;
    const sm = small(), W = sm ? 360 : 640, H = sm ? 210 : 230, L = 44, R = 10, T = 10, B = 26;
    const t0 = Date.parse(us[0][0]), t1 = Date.parse(now ? now.d : end);
    const x = (d) => L + (W - L - R) * (Date.parse(d) - t0) / Math.max(1, t1 - t0);
    const vals = us.map((r) => r[1]).concat(w.map((r) => r[3]), now ? [now.pct] : []);
    const lo = Math.max(0, Math.floor(Math.min(...vals) / 50) * 50), hi = Math.ceil(Math.max(...vals) / 50) * 50;
    const y = (v) => T + (H - T - B) * (1 - (v - lo) / (hi - lo));
    const step = hi - lo > 200 ? 50 : 25;
    const ticks = []; for (let v = lo; v <= hi; v += step) ticks.push(v);
    let g = grid(L, R, W, y, ticks, (t) => `${t}%`);
    if (lo <= 100 && hi >= 100) g += `<line x1="${L}" x2="${W - R}" y1="${y(100).toFixed(1)}" y2="${y(100).toFixed(1)}" stroke="var(--ink)" stroke-dasharray="4 3" opacity=".5"/>`;
    g += `<polyline fill="none" stroke="var(--mx4)" stroke-width="1.8" points="${us.map((r) => `${x(r[0]).toFixed(1)},${y(r[1]).toFixed(1)}`).join(" ")}"/>`;
    if (now) g += `<line x1="${x(end).toFixed(1)}" x2="${x(now.d).toFixed(1)}" y1="${y(j.us_last.pct).toFixed(1)}" y2="${y(now.pct).toFixed(1)}" stroke="var(--mx4)" stroke-width="1.8" stroke-dasharray="3 3"/><circle cx="${x(now.d).toFixed(1)}" cy="${y(now.pct).toFixed(1)}" r="3.5" fill="var(--mx4)"><title>${now.d} 추정 ${pct(now.pct)}</title></circle>`;
    w.forEach((r) => { g += `<circle cx="${x(`${r[0]}-12-31`).toFixed(1)}" cy="${y(r[3]).toFixed(1)}" r="3" fill="var(--mxfg)"><title>세계 ${r[0]}년 말 ${pct(r[3])}</title></circle>`; });
    let xt = "";
    const y0 = +us[0][0].slice(0, 4), y1 = +(now ? now.d : end).slice(0, 4), span = y1 - y0, ev = span > 50 ? 20 : span > 20 ? 5 : 2;
    for (let yy = Math.ceil(y0 / ev) * ev; yy <= y1; yy += ev) { const xx = x(`${yy}-01-01`); if (xx > L + 10 && xx < W - R - 10) xt += `<text x="${xx.toFixed(1)}" y="${H - 8}" text-anchor="middle" font-size="12" fill="var(--muted)">${yy}</text>`; }
    const mini = `<span class="mx-mini" role="group" aria-label="이 그래프 기간">${SP.map(([k, t]) => `<button type="button" data-bfsp="${k}" aria-pressed="${st.sp === k}">${t}</button>`).join("")}</span>`;
    return `<div class="mx-chart" id="bfChart"><div class="pc-btns"><span></span>${mini}</div><div class="mx-chart-t">주식 시가총액 ÷ 명목 GDP <span>${us[0][0].slice(0, 4)} ~ ${(now ? now.d : end).slice(0, 7).replace("-", ".")}</span></div>
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="버핏 지수">${g}<line x1="${L}" x2="${W - R}" y1="${H - B}" y2="${H - B}" stroke="var(--muted)"/>${xt}</svg>
      <div class="chart-legend"><span><i style="background:var(--mx4)"></i>미국 (분기 말, 점선은 윌셔5000으로 늘린 추정)</span><span><i style="background:var(--mxfg)"></i>세계 (연말)</span><span>점선 가로줄 = 100%</span></div></div>`;
  }

  function bfCard() {
    const j = st.bf;
    if (!j) return "";
    const L0 = j.us_last, now = j.us_now, us = j.us, v = us.map((r) => r[1]);
    const avg = (a) => a.reduce((s, x) => s + x, 0) / a.length;
    const rank = [...v].sort((a, b) => b - a).indexOf(L0.pct) + 1;
    const first100 = us.find((r) => r[1] >= 100), peak00 = us.filter((r) => r[0] < "2003").reduce((a, r) => r[1] > a[1] ? r : a, us[0]);
    const lastBelow = us.filter((r) => r[1] < avg(v)).at(-1);
    const m30 = avg(us.filter((r) => r[0] >= `${+L0.q.slice(0, 4) - 30}`).map((r) => r[1]));
    const wl = (j.world || []).at(-1);
    const say = `${qd(L0.q)} 미국 비금융 기업 주식의 시가총액은 ${L0.eq}조 달러로 GDP ${L0.gdp}조 달러의 ${pct(L0.pct)}입니다. ${us[0][0].slice(0, 4)}년 이후 분기 ${us.length}개 가운데 ${rank === 1 ? "가장 높은" : `${rank}번째로 높은`} 값이고, 2000년 닷컴 고점(${pct(peak00[1])})보다도 높습니다.${now ? ` 그 뒤 ${+now.d.slice(5, 7)}월 ${+now.d.slice(8, 10)}일까지 윌셔5000 지수가 ${Math.abs(now.w5000_chg)}% ${now.w5000_chg < 0 ? "내려" : "올라"}, GDP가 그대로라고 보면 지금은 ${pct(now.pct)} 안팎으로 추정됩니다.` : ""}${wl ? ` 세계 전체로는 ${wl[0]}년 말 ${pct(wl[3])}입니다.` : ""}`;
    return `<article class="card mx-card pc-card bf-card" style="--c:var(--mx0)">
      <div class="mx-head"><div><div class="mx-name">버핏 지수 (주식 시가총액 ÷ GDP)</div><div class="mx-dir">📊 높을수록 경제 규모에 비해 주식값이 비싸다는 뜻 · 위험 단계는 매기지 않음</div></div><span class="mx-chip" style="--c:var(--mx0)">참고 지표</span></div>
      <div class="mx-val"><b>${pct(now ? now.pct : L0.pct)}</b><span class="ec-date">${now ? `미국 · ${+now.d.slice(5, 7)}/${+now.d.slice(8, 10)} 추정` : `미국 · ${qd(L0.q)}`}</span>${now ? `<span class="mx-chg flat"><small>${+L0.q.slice(5, 7)}월 말 확정</small>${pct(L0.pct)}</span>` : ""}</div>
      <p class="pc-say">${say}</p>
      ${bfChart(j)}
      <div class="pc-edu">
        <h4>무엇을 보나</h4>
        <p>한 나라 주식의 시가총액을 그 나라가 1년 동안 만든 명목 GDP로 나눈 값입니다. 워런 버핏이 2001년 포춘 인터뷰에서 주가 수준을 재는 가장 좋은 단일 지표일 것이라고 말해 이 이름이 붙었습니다. 미국 값은 연준 자금순환표(Z.1)의 비금융 기업 주식 시가총액을 쓰고, 세계 값은 SIFMA 세계 주식 시총을 세계은행 세계 GDP로 나눴습니다.</p>
        <h4>한계</h4>
        <ul>
          <li><b>분자와 분모가 다른 것을 잽니다.</b> 시가총액은 기업이 앞으로 벌 이익 전체의 값이고 GDP는 한 해 동안 나라 안에서 만든 부가가치입니다. 미국 대기업은 매출의 상당 부분을 해외에서 벌기 때문에, 해외 이익이 늘수록 GDP와 상관없이 지수가 높아집니다.</li>
          <li><b>금리를 반영하지 않습니다.</b> 금리가 낮으면 같은 이익에도 주식값이 높게 매겨지는 게 자연스러운데, 버핏 지수는 이를 구분하지 못합니다. 금리가 높은 시기와 낮은 시기의 숫자를 그대로 견주기 어렵습니다.</li>
          <li><b>기준선이 시대마다 올라갔습니다.</b> 1947년 이후 평균은 ${pct(avg(v))}인데 최근 30년 평균은 ${pct(m30)}입니다. 미국 지수는 ${first100[0].slice(0, 4)}년에 처음 100%를 넘었고, ${qd(lastBelow[0])} 뒤로는 한 번도 전체 평균 아래로 내려오지 않았습니다. 기업 이익이 GDP에서 차지하는 비중이 커지고 이익률이 높은 플랫폼 기업이 늘어난 영향으로 보입니다. 그래서 예전에 쓰던 '100%면 고평가' 같은 기준은 잘 맞지 않습니다.</li>
          <li><b>시점을 알려 주지 않습니다.</b> 1990년대 후반에는 100%를 넘고도 몇 년 더 올랐고, 2010년대 중반 이후에는 늘 비싼 구간에 있었는데도 주가가 계속 올랐습니다. 비싸다는 건 앞으로 몇 년 기대수익률이 낮을 수 있다는 뜻이지 곧 떨어진다는 뜻이 아닙니다.</li>
          <li><b>상장 구성이 바뀌면 숫자도 바뀝니다.</b> 비상장으로 남는 큰 회사가 늘거나 자사주 매입이 많아지면 시가총액이 줄어 보이고, 상장이 몰리면 늘어 보입니다. Z.1 값은 비금융 기업만 담아 은행·보험 주식은 빠져 있습니다.</li>
          <li><b>최신 값은 추정입니다.</b> Z.1과 GDP는 분기가 끝나고 두세 달 뒤에 나오고 나중에 고쳐지기도 합니다. 그 뒤 값은 윌셔5000 지수 움직임만큼 시가총액을 늘려 잡고 GDP는 그대로 둔 추정치입니다.</li>
          <li>세계 버핏 지수는 나라마다 증시 규모와 상장 문화가 달라 미국과 같은 눈금으로 견주기 어렵습니다. 달러로 바꾼 값이라 환율 영향도 받습니다.</li>
        </ul>
      </div>
      <div class="mx-foot">자료 FRED NCBEILQ027S(연준 Z.1)·GDP, 야후 ^W5000, 세계은행 NY.GDP.MKTP.CD, SIFMA · 갱신 ${esc(j.updated_at)}</div></article>`;
  }

  function cards() {
    const a = bfCard(), b = sbCard();
    if (!a && !b) return "";
    return `<div class="mx-group-h"><h3>밸류에이션 (참고)</h3><span class="sub">주가 수준을 재는 장기 지표 · 위험도 계산에는 넣지 않음</span></div><div class="mx-grid">${a}${b}</div>`;
  }

  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-bfsp]");
    if (!b) return;
    st.sp = b.dataset.bfsp;
    const box = document.getElementById("bfChart");
    if (box && st.bf) box.outerHTML = bfChart(st.bf);
  });

  window.__sb = { cards };
})();
