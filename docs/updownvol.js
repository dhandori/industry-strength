/* 매크로 탭 미국 '주가' 묶음에 붙는 상승·하락 거래량 10:1 카드 (2026-11-24)
   자료: data/updown_vol.json (scripts/updown_vol.py, update.yml 이 미국 마감 갱신 때)
   판정 기준은 scripts/updown_vol.py 머리말과 같다. 한쪽을 바꾸면 다른 쪽도 바꾼다.
   macro.js 는 미국 주가 묶음을 그릴 때 window.__ud.card() 만 부른다. 자료가 오면 매크로 탭을 다시 그린다. */
(() => {
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const col = (lv) => `var(--mx${lv || 0})`;
  const st = { j: null, sp: 120 };
  const SP = [[60, "60일"], [120, "6개월"], [250, "1년"], [750, "3년"]];
  const md = (d) => `${+d.slice(5, 7)}/${+d.slice(8, 10)}`;
  const ymd = (d) => d.replace(/-/g, ".");
  fetch("data/updown_vol.json?v=" + Date.now(), { cache: "no-store" }).then((r) => r.ok ? r.json() : null).then((j) => {
    if (!j || !j.markets || !j.markets.NYSE) return;
    st.j = j;
    window.__macro && window.__macro.rerender();
  }).catch(() => {});

  // 비율 표기: 상승이 많으면 "4.7 : 1", 하락이 많으면 "1 : 6.6"
  const ratioTxt = (u, w) => u >= w ? `${(w > 0 ? u / w : 99).toFixed(1)} : 1` : `1 : ${(u > 0 ? w / u : 99).toFixed(1)}`;
  const lr = (u, w) => Math.log10(Math.max(u, 0.01) / Math.max(w, 0.01));

  function verdict(m, win) {
    const s = m.state;
    if (s === "confirmed") return [5, "확인", `10:1 상승일이 ${md(m.first)}, ${md(m.last)}에 나왔고(모두 ${m.count}번), 그 사이 10:1 하락일은 없었습니다. <b>강한 매수세가 한 번에 그치지 않고 다시 들어온 만큼</b> 미너비니 기준으로는 수급이 매수 우위로 돌아섰다고 봅니다. 이 신호는 마지막 10:1 상승일부터 ${win}거래일 동안 유효합니다(${m.daysLeft}거래일 남음).`];
    if (s === "first") return [4, "확인 대기", `${md(m.last)}에 10:1 상승일이 나왔습니다. 다만 첫 번째 상승일은 과매도 반등이나 숏커버링일 수 있어 아직 신호로 보지 않습니다. <b>앞으로 ${m.daysLeft}거래일 안에 10:1 하락일 없이 10:1 상승일이 한 번 더 나와야</b> 매수세가 확인됐다고 봅니다.`];
    if (s === "down") return [2, "하락 10:1", `${md(m.last)}에 10:1 하락일이 나왔습니다(${m.daysSince}거래일 전). 이날 하락 거래량이 상승 거래량의 ${m.ratio}배에 달할 만큼 매도가 쏟아졌습니다. <b>10:1 상승일이 새로 나올 때까지는 매수세 확인 신호가 나오지 않습니다</b>.`];
    return [0, "신호 없음", `최근 ${win}거래일 동안 매수나 매도가 한꺼번에 몰린 날이 없어 10:1 상승일도, 하락일도 나오지 않았습니다.`];
  }

  function chart(rows, conf) {
    const n = Math.min(st.sp, rows.length), s = rows.slice(-n);
    const small = innerWidth < 640, W = small ? 360 : 600, H = small ? 200 : 220, L = 40, R = 10, T = 10, B = 26;
    const CAP = Math.log10(30), y0 = T + (H - T - B) / 2;
    const y = (v) => y0 - (H - T - B) / 2 * Math.max(-1, Math.min(1, v / CAP));
    const bw = (W - L - R) / n, x = (i) => L + bw * i;
    let g = "";
    [[30, "30:1"], [10, "10:1"], [3, "3:1"], [1, "1:1"], [1 / 3, "1:3"], [0.1, "1:10"], [1 / 30, "1:30"]].forEach(([r, t]) => {
      const yy = y(Math.log10(r)).toFixed(1), key = r === 10 || r === 0.1;
      g += `<line x1="${L}" x2="${W - R}" y1="${yy}" y2="${yy}" stroke="${key ? (r > 1 ? "var(--mx5)" : "var(--mx1)") : "var(--grid)"}"${key ? ' stroke-dasharray="4 3"' : ""}/><text x="${L - 5}" y="${+yy + 4}" text-anchor="end" font-size="12" fill="${key ? (r > 1 ? "var(--mx5)" : "var(--mx1)") : "var(--muted)"}">${t}</text>`;
    });
    const cs = new Set(conf.flatMap((c) => [c.second]));
    s.forEach((r, i) => {
      const v = lr(r[1], r[2]), yy = y(v), hot = Math.abs(v) >= 1;
      const c = v > 0 ? "var(--mx5)" : "var(--mx1)";
      g += `<rect x="${(x(i) + bw * 0.12).toFixed(1)}" y="${Math.min(yy, y0).toFixed(1)}" width="${Math.max(0.8, bw * 0.76).toFixed(1)}" height="${Math.max(0.6, Math.abs(yy - y0)).toFixed(1)}" fill="${c}" opacity="${hot ? 1 : 0.35}"><title>${r[0]} ${ratioTxt(r[1], r[2])}</title></rect>`;
      if (cs.has(r[0])) g += `<text x="${(x(i) + bw / 2).toFixed(1)}" y="${T + 11}" text-anchor="middle" font-size="12" fill="var(--mx5)">★</text>`;
    });
    let xt = "", last = "";
    const every = n > 400 ? 6 : n > 150 ? 2 : 1;
    s.forEach((r, i) => {
      const key = r[0].slice(0, 7);
      if (key === last) return;
      const show = last && (+r[0].slice(5, 7) - 1) % (small ? every * 2 : every) === 0;
      last = key;
      if (show && n > 70) xt += `<text x="${x(i).toFixed(1)}" y="${H - 8}" text-anchor="middle" font-size="12" fill="var(--muted)">${window.__ct ? __ct.mlab(r[0]) : `${r[0].slice(2, 4)}.${r[0].slice(5, 7)}`}</text>`;
    });
    if (n <= 70) for (let i = n - 1; i >= 0; i -= Math.ceil(n / (small ? 4 : 7))) xt += `<text x="${(x(i) + bw / 2).toFixed(1)}" y="${H - 8}" text-anchor="middle" font-size="12" fill="var(--muted)">${md(s[i][0])}</text>`;
    const mini = `<span class="mx-mini" role="group" aria-label="이 그래프 기간">${SP.map(([k, t]) => `<button type="button" data-udsp="${k}" aria-pressed="${st.sp === k}">${t}</button>`).join("")}</span>`;
    return `<div class="mx-chart" id="udChart"><div class="pc-btns"><span></span>${mini}</div><div class="mx-chart-t">NYSE 하루 비율 · 최근 ${n}거래일 <span>${ymd(s[0][0])} ~ ${ymd(s.at(-1)[0])}</span></div>
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="NYSE 상승·하락 거래량 비율"${window.__ct ? __ct.attr({ x: s.map((_, i) => x(i) + bw / 2), d: s.map((r) => r[0]), s: [{ n: "상승:하락", c: "var(--mx5)", t: s.map((r) => ratioTxt(r[1], r[2])) }] }) : ""}>${g}<line x1="${L}" x2="${W - R}" y1="${H - B}" y2="${H - B}" stroke="var(--muted)"/>${xt}</svg>
      <div class="chart-legend"><span><i style="background:var(--mx5)"></i>상승 거래량이 많은 날</span><span><i style="background:var(--mx1)"></i>하락 거래량이 많은 날</span><span>진한 막대 = 10:1을 넘은 날 · ★ = 매수세가 확인된 날</span></div></div>`;
  }

  function card() {
    const j = st.j;
    if (!j) return "";
    const m = j.markets.NYSE, q = j.markets.NASDAQ, win = (j.rule && j.rule.window) || 65;
    const r = m.rows.at(-1), lv = verdict(m, win);
    const qr = q && q.rows.at(-1);
    const evs = m.events.slice(-8).reverse();
    const conf = m.confirms.slice(-6).reverse();
    const ev = evs.map((e) => `<tr><td>${esc(e.d)}</td><td><span class="pc-sw" style="background:${e.k === "U" ? "var(--mx5)" : "var(--mx1)"}"></span><b>${e.k === "U" ? "10:1 상승" : "10:1 하락"}</b></td><td class="num">${e.k === "U" ? `${e.r} : 1` : `1 : ${e.r}`}</td></tr>`).join("");
    const cf = conf.map((c) => `<li>${esc(c.first)} → <b>${esc(c.second)}</b> (${c.gap}거래일 뒤)</li>`).join("");
    const nU = m.events.filter((e) => e.k === "U").length, nD = m.events.length - nU;
    return `<article class="card mx-card pc-card ud-card" style="--c:${col(lv[0])}">
      <div class="mx-head"><div><div class="mx-name">상승·하락 거래량 10:1 (NYSE 매수세 확인)</div><div class="mx-dir">📈 10:1 하락일 없이 10:1 상승일이 두 번 나오면 매수세 확인 · 미너비니</div></div><span class="mx-chip" style="--c:${col(lv[0])}">${lv[1]}</span></div>
      <div class="mx-val"><b>${ratioTxt(r[1], r[2])}</b><span class="ec-date">상승 : 하락 거래량 · ${md(r[0])}</span>${qr ? `<span class="mx-chg flat"><small>나스닥</small>${ratioTxt(qr[1], qr[2])}</span>` : ""}</div>
      <p class="pc-say">${lv[2]}</p>
      ${chart(m.rows, m.confirms)}
      <div class="pc-edu">
        <h4>어떤 지표인가</h4>
        <p>하루 동안 <b>오른 종목의 거래량 합계</b>와 <b>내린 종목의 거래량 합계</b>를 비교합니다. 종목 수가 아니라 거래량을 보기 때문에 큰돈이 한꺼번에 몰렸는지 알 수 있습니다. 상승 거래량이 하락 거래량의 10배 이상이면 10:1 상승일, 반대면 10:1 하락일이라고 부릅니다.</p>
        <h4>왜 10:1인가</h4>
        <p>평소에는 이 비율이 1:1에서 3:1 사이를 오갑니다. 10:1까지 벌어진 날에는 거래량의 90% 이상이 오른 종목에서 나오는데, 기관이 업종을 가리지 않고 한꺼번에 사들일 때 이런 일이 생깁니다. 1년에 몇 번 나오지 않고, 대개 급락 직후에 몰려 나옵니다.</p>
        <h4>왜 두 번 나와야 하나</h4>
        <p>주가가 크게 빠진 뒤에는 공매도 투자자의 숏커버링과 단기 저가 매수가 한꺼번에 몰려 10:1 상승일이 나오기 쉽습니다. 이런 매수는 하루이틀이면 끝나 시장이 다시 밀리곤 하는데, 2009년 3월 바닥 직전에도 10:1 상승일이 몇 번 나왔습니다. 그런데 시장이 며칠 쉬는 동안 10:1 하락일 없이 압도적인 매수가 한 번 더 들어오면 매수세가 계속 이어진다고 볼 수 있습니다. 미너비니는 이때 수급이 매수 우위로 돌아선다고 봅니다. 중간에 10:1 하락일이 끼면 아직 파는 투자자도 많다고 보고 처음부터 다시 셉니다.</p>
        <h4>FTD와 다른 점</h4>
        <p>오닐의 FTD는 지수 하나의 가격과 거래량으로 판정하는데, 이 신호는 시장 전체의 상승 거래량과 하락 거래량 비율로 판정합니다. 두 신호가 같은 시기에 나오면 그만큼 더 믿을 만합니다.</p>
        <h4>활용법과 주의할 점</h4>
        <ul>
          <li><b>바로 사라는 신호는 아닙니다.</b> 이 신호로는 강한 매수세가 이어지는지만 확인할 수 있습니다. 실제 매수는 지수 3조건 회복이나 주도주 돌파까지 함께 확인한 뒤에 하는 편이 낫습니다.</li>
          <li><b>확인 신호가 나오고도 실패한 적이 있습니다.</b> 2007년 11월과 2011년 8월에는 하락 도중에 신호가 나왔고, 시장은 그 뒤 다시 밀렸습니다.</li>
          <li><b>확인 신호 없이 시장이 바닥을 찍기도 합니다.</b> 2025년 4월 9일에는 비율이 70:1까지 치솟았지만, 65거래일 안에 10:1 상승일이 한 번 더 나오지 않아 확인 신호는 없었습니다. 그래도 시장은 그 뒤 크게 올랐습니다.</li>
        </ul>
        <h4>판정 기준</h4>
        <ul>
          <li><b>확인:</b> 첫 10:1 상승일 뒤 ${win}거래일(약 3개월) 안에 10:1 하락일 없이 10:1 상승일이 한 번 더 나오면 매수세가 확인됐다고 봅니다.</li>
          <li><b>무효:</b> 10:1 하락일이 나오면 앞서 나온 상승일은 없던 것으로 하고 처음부터 다시 셉니다.</li>
          <li>미너비니는 '10:1 하락일 없이 10:1 상승일이 두 번' 나오면 더 강한 신호라고 했지만 기간은 정하지 않았습니다. 그래서 비슷한 방식을 먼저 제시한 Zweig의 'double 9-to-1' 기준(3개월, 즉 65거래일 안에 두 번)을 따랐습니다.</li>
          <li>판정에는 NYSE 거래량만 쓰고, 나스닥 비율은 카드 위쪽에 참고로 적어 뒀습니다.</li>
        </ul>
        <h4>최근 10:1 날 (NYSE)</h4>
        <div class="ai-tw"><table class="mem-table pc-tbl"><thead><tr><th>날짜</th><th>구분</th><th class="num">비율</th></tr></thead><tbody>${ev}</tbody></table></div>
        <h4>지난 확인 사례 (최근 6번)</h4>
        <ul>${cf}</ul>
        <p class="muted">${m.rows[0][0].slice(0, 4)}년 이후 10:1 상승일은 ${nU}번, 하락일은 ${nD}번 나왔고, 매수세가 확인된 적은 ${m.confirms.length}번입니다. 2009년 3월, 2020년 4~6월, 2022년 7~10월처럼 주로 큰 하락 뒤 바닥 근처에서 나왔습니다. 하락 도중에 잘못 나온 적도 있으니 지수 추세와 함께 보는 편이 낫습니다.</p>
      </div>
      <div class="mx-foot">자료 TradingView NYSE 상승·하락 거래량(USI:UVOL·DVOL), 나스닥(UVOLQ·DVOLQ) · 마지막 ${esc(r[0])}</div></article>`;
  }

  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-udsp]");
    if (!b) return;
    st.sp = +b.dataset.udsp;
    const box = document.getElementById("udChart"), card0 = box && box.closest("article");
    if (!card0) return;
    const tmp = document.createElement("div"); tmp.innerHTML = card(); const nc = tmp.firstElementChild;
    if (nc) { nc.className = card0.className; card0.replaceWith(nc); }
  });

  window.__ud = { card };
})();
