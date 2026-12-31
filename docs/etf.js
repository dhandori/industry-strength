/* 테마 ETF 탭 (2026-12-30 사용자 요청)
   데이터: docs/data/etf_tracker.json·etf_tracker_KR.json·etf_tracker_JP.json(scripts/etf_tracker.py, 3년 일봉과 기간별 수익률), docs/data/etf_holdings.json(scripts/etf_holdings.py, 구성 종목).
   미국·한국·일본(2026-12-31)에서 보이고, ETF 목록과 이름은 config 의 같은 이름 파일에 있다. 줄을 누르면 3년 그래프와 구성 종목이 펼쳐지고, 종목을 누르면 종목 상세 창(stock.js)이 열린다. */
(() => {
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const pct = (v, d = 1) => { if (v == null) return "–"; const s = v.toFixed(d); return +s === 0 ? `${(0).toFixed(d)}%` : `${v > 0 ? "+" : ""}${s}%`; };
  const cls = (v) => v == null ? "" : v > 0 ? "up" : v < 0 ? "down" : "";
  const md = (d) => d ? `${+d.slice(5, 7)}/${+d.slice(8, 10)}` : "–";
  const kd = (d) => `${+d.slice(5, 7)}월 ${+d.slice(8, 10)}일`;
  const kdy = (d) => `${d.slice(0, 4)}년 ${kd(d)}`;
  const COLS = [["d1", "당일"], ["d5", "5일"], ["d20", "20일"], ["d60", "60일"], ["ytd", "연초 대비"], ["y1", "1년"], ["y3", "3년"]];
  const RANGES = [["3m", "3개월", 3], ["6m", "6개월", 6], ["1y", "1년", 12], ["3y", "3년", 36]];
  const FIRST = 10;   // 구성 종목은 먼저 10개를 보여 준다
  const MK = {
    US: { file: "etf_tracker.json", at: "미국장", cur: "달러", div: "배당", px: (v) => v.toFixed(v >= 100 ? 1 : 2) },
    KR: { file: "etf_tracker_KR.json", at: "한국장", cur: "원", div: "분배금", px: (v) => Math.round(v).toLocaleString("ko-KR") },
    JP: { file: "etf_tracker_JP.json", at: "일본장", cur: "엔", div: "분배금", px: (v) => v >= 1000 ? Math.round(v).toLocaleString("ko-KR") : v.toFixed(1) },
  };
  const mkOf = (t) => !/^\d/.test(t) ? "US" : t.length === 4 ? "JP" : "KR";   // 한국 ETF는 종목코드 6자리, 일본은 4자리
  const byName = (t) => mkOf(t) !== "US";   // 한국·일본은 코드보다 이름을 앞에 쓴다
  const now = () => { const m = window.__isMarket && window.__isMarket(); return MK[m] ? m : "US"; };
  const st = { mk: "US", all: {}, data: null, hold: null, sort: "d1", range: "3y", sp: "3y", open: null, more: false };

  const get = (f) => fetch(`data/${f}?v=${Date.now()}`, { cache: "no-store" }).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); });
  async function load(force) {
    const mk = st.mk = now();
    $("#krBuy").hidden = mk !== "US";   // 한국 투자자의 미국 주식 순매수 칸은 미국에서만
    if (st.open && mkOf(st.open) !== mk) st.open = null;
    if (force) st.all = {};
    if (!st.all[mk] || !st.hold || force) {
      try {
        const [d, h] = await Promise.all([get(MK[mk].file), get("etf_holdings.json").catch(() => null)]);
        st.all[mk] = d; st.hold = h || st.hold;
        if (st.mk !== mk) return;   // 받는 사이에 시장을 바꿨다
      } catch (e) {
        if (st.mk !== mk) return;
        $("#etfMeta").textContent = "ETF 자료를 불러오지 못했습니다. 잠시 뒤 새로고침해 주세요.";
        $("#etfBody").innerHTML = ""; return;
      }
    }
    st.data = st.all[mk];
    render();
  }
  const find = (t) => { for (const g of st.data.groups) for (const x of g.items) if (x.t === t) return x; return null; };

  // ---------- 표
  // 1년·3년으로 정렬할 때 상장한 지 그만큼 안 된 ETF는 기간이 달라 맨 아래에 둔다
  const short = (x, k) => (x.since || []).includes(k) && k !== "ytd";
  const sorted = (items) => [...items].sort((a, b) => short(a, st.sort) - short(b, st.sort) || (b[st.sort] ?? -1e9) - (a[st.sort] ?? -1e9));

  // 줄 안의 작은 그래프(1년·3년, 2026-12-31 사용자 요청): 모두 같은 기간을 그리고 아래에 시점을 적는다
  const spW = () => innerWidth > 960 ? 168 : innerWidth > 760 ? 80 : innerWidth > 380 ? 72 : 68;
  const ago = (d, m) => new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1 - m, +d.slice(8, 10))).toISOString().slice(0, 10);
  function spark(x) {
    const D = st.data, one = st.sp === "1y", end = D.dates.length - 1, from = ago(D.dates[end], 12);
    let k0 = D.dates.indexOf(D.start);
    if (one) while (k0 < end - 1 && D.dates[k0 + 1] <= from) k0++;
    const n = end - k0, W = spW(), H = 34, step = one ? 1 : 5, p = [], X = (k) => 2 + k / n * (W - 5);
    for (let k = Math.max(k0, x.k); k < x.k + x.c.length; k++) if (x.c[k - x.k] != null && ((k - k0) % step === 0 || k === x.k + x.c.length - 1)) p.push([k - k0, x.c[k - x.k]]);
    if (p.length < 2) return "";
    const lo = Math.min(...p.map((q) => q[1])), hi = Math.max(...p.map((q) => q[1])), Y = (v) => 3 + (1 - (v - lo) / (hi - lo || 1)) * (H - 6);
    // 눈금: 3년은 해가 바뀐 날, 1년은 분기가 바뀐 날. 양 끝 시점과 겹치는 글자는 뺀다
    const ym = (d) => `${d.slice(2, 4)}.${+d.slice(5, 7)}`, tw = (s) => [...s].reduce((a, c) => a + (/[0-9]/.test(c) ? 7.4 : c === "." ? 3.6 : 11.5), 0);
    const L = ym(D.dates[k0]), R = ym(D.dates[end]);
    let g = "", used = tw(L) + 3;
    for (let k = k0 + 1; k <= end; k++) {
      const a = D.dates[k - 1], b = D.dates[k], q = (d) => one ? d.slice(0, 4) + Math.ceil(+d.slice(5, 7) / 3) : d.slice(0, 4);
      if (q(a) === q(b)) continue;
      const m = X(k - k0), s = one && +b.slice(5, 7) !== 1 ? `${+b.slice(5, 7)}월` : `${b.slice(2, 4)}년`, w = tw(s) / 2;
      if (m < 6 || m > W - 6) continue;
      g += `<line x1="${m.toFixed(1)}" x2="${m.toFixed(1)}" y1="0" y2="${H}"/>`;
      if (m - w > used && m + w < W - tw(R) - 3) { g += `<text x="${m.toFixed(1)}" y="${H + 13}" text-anchor="middle">${s}</text>`; used = m + w + 3; }
    }
    g += `<text x="0" y="${H + 13}">${L}</text><text x="${W}" y="${H + 13}" text-anchor="end">${R}</text>`;
    return `<svg class="et-sp" viewBox="0 0 ${W} ${H + 16}" width="${W}" height="${H + 16}" role="img" aria-label="${esc(x.name)} ${kdy(D.dates[k0])}부터 ${kdy(D.dates[end])}까지 주가 흐름">${g}<polyline points="${p.map(([k, v]) => X(k).toFixed(1) + "," + Y(v).toFixed(1)).join(" ")}"/><circle cx="${X(p.at(-1)[0]).toFixed(1)}" cy="${Y(p.at(-1)[1]).toFixed(1)}" r="2"/></svg>`;
  }
  function cell(x, k) {
    const s = k === "d1" ? "" : (x.since || []).includes(k) ? `<small title="${esc(kdy(x.listed || x.basis))} 상장 첫날 종가부터 계산했습니다">상장 후</small>` : "";
    return `<td class="num c${k === st.sort ? " on" : ""}" data-c="${k}"><b class="ret ${cls(x[k])}">${pct(x[k], k === "d1" ? 2 : 1)}</b>${s}</td>`;
  }
  function row(x) {
    if (!x.c) return `<tr><td><b>${esc(x.t)}</b> ${esc(x.name)}</td><td colspan="8" class="muted">가격을 아직 받지 못했습니다.</td></tr>`;
    const on = st.open === x.t, late = x.basis < st.data.basis_date ? `<small class="et-late">${md(x.basis)} 종가</small>` : "";
    return `<tr class="et-row${on ? " open" : ""}" data-t="${esc(x.t)}">
      <td><button type="button" class="et-nm${byName(x.t) ? " kr" : ""}" aria-expanded="${on}">${byName(x.t) ? `<b>${esc(x.name)}</b><span class="et-cd">${esc(x.t)}</span>` : `<b>${esc(x.t)}</b><span>${esc(x.name)}</span>`}</button>${late}${x.en ? `<em class="et-en">${esc(x.en)}</em>` : ""}</td>
      <td class="et-spc">${spark(x)}</td>${COLS.map(([k]) => cell(x, k)).join("")}</tr>${on ? `<tr class="et-dt"><td colspan="9">${detail(x)}</td></tr>` : ""}`;
  }
  // 묶음 한 줄 요약: 오른 ETF 수와 가장 많이 움직인 둘
  function summary(g) {
    const xs = g.items.filter((x) => x.d1 != null && x.basis === st.data.basis_date).sort((a, b) => b.d1 - a.d1);
    if (xs.length < 2) return "";
    const n = xs.length, up = xs.filter((x) => x.d1 > 0).length, dn = xs.filter((x) => x.d1 < 0).length, A = xs[0], Z = xs.at(-1);
    const nm = (x) => `<b>${esc(x.name)}${byName(x.t) ? "" : `(${esc(x.t)})`}</b> ETF`, v = (x) => `${Math.abs(x.d1).toFixed(2)}%`;
    const head = up === n ? `${n}개가 모두 올랐습니다.` : dn === n ? `${n}개가 모두 내렸습니다.` : `${n}개 가운데 ${up}개가 오르고 ${dn}개가 내렸습니다.`;
    const tail = up === n ? `${nm(A)}가 ${v(A)} 올라 상승률이 가장 높았고, ${nm(Z)}는 ${v(Z)} 오르는 데 그쳤습니다.`
      : dn === n ? `${nm(Z)}가 ${v(Z)} 내려 하락률이 가장 컸고, ${nm(A)}는 ${v(A)} 내리는 데 그쳤습니다.`
      : `${nm(A)}가 ${v(A)} 올라 상승률이 가장 높았고, ${nm(Z)}는 ${v(Z)} 내려 하락률이 가장 컸습니다.`;
    return `<p class="et-sum">${kd(st.data.basis_date)} ${MK[st.mk].at}에서는 ${head} ${up || dn ? tail : ""}</p>`;
  }
  function render() {
    const D = st.data;
    $("#etfMeta").textContent = `${D.basis_date} 종가 기준 · 갱신 ${D.updated_at}`;
    const seg = `<div class="seg small et-sort" role="group" aria-label="정렬 기준">${COLS.map(([k, t]) => `<button type="button" data-s="${k}" aria-pressed="${k === st.sort}">${t}</button>`).join("")}</div>`;
    $("#etfBody").innerHTML = D.groups.map((g) => `<section class="card et-card" data-clip-open="1">
      <div class="card-head wrap"><h2>${esc(g.name)} <span class="sub">${g.items.length}개</span></h2>${seg}</div>
      ${summary(g)}
      <table class="et-table"><thead><tr><th>ETF</th><th class="et-spc"><span class="et-spt">그래프</span><span class="seg small et-sps" role="group" aria-label="작은 그래프 기간">${[["1y", "1년"], ["3y", "3년"]].map(([k, t]) => `<button type="button" data-p="${k}" aria-pressed="${k === st.sp}">${t}</button>`).join("")}</span></th>${COLS.map(([k, t]) => `<th class="num c${k === st.sort ? " on" : ""}" data-c="${k}">${t}</th>`).join("")}</tr></thead>
      <tbody>${sorted(g.items).map(row).join("")}</tbody></table>
      <p class="foot-note">당일 등락률은 전날 종가와 비교했습니다. 나머지 수익률과 그래프는 ${MK[st.mk].div}을 반영한 수정 종가로 계산해서 증권사 앱에 나오는 숫자와 조금 다를 수 있습니다. 연초 대비는 작년 마지막 거래일 종가를 기준으로 합니다. ‘상장 후’라고 적힌 칸은 상장한 지 그 기간이 안 된 ETF라서 상장 첫날 종가부터 계산했고, 1년이나 3년 순으로 정렬하면 맨 아래에 둡니다.</p>
      <p class="foot-note">줄 안의 작은 그래프는 모두 같은 기간을 그렸고, 표 머리의 1년이나 3년을 누르면 기간이 바뀝니다. 그래프 아래에는 시작한 달과 끝난 달을 적었습니다. 23.12는 2023년 12월입니다. 최근에 상장한 ETF는 오른쪽에만 선이 있습니다.${st.mk === "US" ? " 하루에 몇백 주만 거래되는 ETF는 마지막으로 거래된 가격이 실제 가치와 벌어지기도 하니, 당일 등락률만 보고 판단하지 않는 편이 좋습니다." : st.mk === "JP" ? " 업종 ETF 중에는 하루 거래대금이 몇억 원밖에 안 되는 것도 많으니, 직접 매매하기보다 업종 흐름을 비교할 때 참고하는 편이 좋습니다." : ""}</p>
    </section>`).join("");
  }

  // ---------- 펼친 줄: 그래프 + 구성 종목
  function detail(x) {
    return `<div class="et-box">
      <div class="et-dh"><h3>${esc(x.name)} <span>${[x.t, x.en].filter(Boolean).map(esc).join(" · ")}</span></h3>
        <div class="seg small et-rng" role="group" aria-label="그래프 기간">${RANGES.map(([k, t]) => `<button type="button" data-r="${k}" aria-pressed="${k === st.range}">${t}</button>`).join("")}</div></div>
      <div class="et-chart">${chart(x)}</div>
      ${holdings(x)}</div>`;
  }
  function sma(a, n) { let s = 0; return a.map((v, k) => { s += v; if (k >= n) s -= a[k - n]; return k >= n - 1 ? s / n : null; }); }
  function chart(x) {
    const D = st.data, dates = [], c = [];
    x.c.forEach((v, k) => { if (v != null) { dates.push(D.dates[x.k + k]); c.push(v); } });
    const m50 = sma(c, 50), m200 = sma(c, 200), last = dates.at(-1), months = RANGES.find(([k]) => k === st.range)[2];
    const from = ago(last, months);
    let k0 = 0; while (k0 < dates.length - 2 && dates[k0 + 1] <= from) k0++;
    const cut = dates[k0] > from;   // 상장한 지 고른 기간이 안 된 ETF
    const d = dates.slice(k0), P = c.slice(k0), A = m50.slice(k0), B = m200.slice(k0);
    if (d.length < 2) return `<p class="muted">상장한 지 얼마 안 돼 그릴 수 있는 날이 부족합니다.</p>`;
    const body = $("#etfBody").clientWidth, W = Math.max(290, Math.min(1100, body - (innerWidth < 640 ? 44 : 72))), H = innerWidth < 640 ? 230 : 300, R = 54, Bt = 24;
    const all = [...P, ...A, ...B].filter((v) => v != null); let lo = Math.min(...all), hi = Math.max(...all); const pad = (hi - lo) * 0.06 || hi * 0.01; lo -= pad; hi += pad;
    const X = (k) => 4 + k / (d.length - 1) * (W - R - 8), Y = (v) => 8 + (1 - (v - lo) / (hi - lo)) * (H - Bt - 14), f = MK[st.mk].px;
    const line = (a, cl) => `<polyline class="${cl}" points="${a.map((v, k) => v == null ? "" : X(k).toFixed(1) + "," + Y(v).toFixed(1)).filter(Boolean).join(" ")}"/>`;
    let g = "";
    for (let i = 0; i <= 4; i++) { const v = lo + (hi - lo) * i / 4; g += `<line class="et-gl" x1="4" x2="${W - R}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}"/><text class="et-ax" x="${W - R + 6}" y="${(Y(v) + 4).toFixed(1)}">${f(v)}</text>`; }
    // 가로축: 달이 바뀐 첫 거래일 가운데 고르게
    const ms = []; d.forEach((s, k) => { if (k && s.slice(0, 7) !== d[k - 1].slice(0, 7)) ms.push(k); });
    const step = [1, 2, 3, 6, 12].find((q) => ms.length / q <= (W < 480 ? 4 : 8)) || 12;
    ms.filter((k) => (+d[k].slice(5, 7) - 1) % step === 0).forEach((k) => { if (X(k) > 20 && X(k) < W - R - 14) g += `<line class="et-gl v" x1="${X(k).toFixed(1)}" x2="${X(k).toFixed(1)}" y1="8" y2="${H - Bt}"/><text class="et-ax" x="${X(k).toFixed(1)}" y="${H - 6}" text-anchor="middle">${window.__ct ? __ct.mlab(d[k]) : d[k].slice(2, 7)}</text>`; });
    const tip = window.__ct ? __ct.attr({ x: d.map((_, k) => X(k)), d, s: [{ n: "종가", c: "var(--price)", t: P.map(f) }, { n: "50일선", c: "var(--ma50)", t: A.map((v) => v == null ? "–" : f(v)) }, { n: "200일선", c: "var(--ma200)", t: B.map((v) => v == null ? "–" : f(v)) }], w: MK[st.mk].cur }) : "";
    const ret = (cut ? x.y3 : { "1y": x.y1, "3y": x.y3 }[st.range]) ?? (P.at(-1) / P[0] - 1) * 100, top = Math.max(...P), kt = P.lastIndexOf(top), gap = (P.at(-1) / top - 1) * 100;
    const lab = RANGES.find(([k]) => k === st.range)[1];
    const say = `${cut ? `${kdy(d[0])}에 상장해서 그날부터 그렸습니다. 상장 첫날부터` : `최근 ${lab} 동안`} <b class="ret ${cls(ret)}">${Math.abs(ret).toFixed(1)}%</b> ${ret < 0 ? "내렸고" : "올랐고"}, ${kt === P.length - 1 ? "마지막 종가가 이 기간 최고가입니다" : `${kdy(d[kt])} 최고가보다는 ${Math.abs(gap).toFixed(1)}% 낮습니다`}.`;
    return `<p class="et-say">${say}</p>
      <div class="chart-legend"><span><i style="background:var(--price)"></i>종가(${MK[st.mk].div} 반영, ${MK[st.mk].cur})</span>${A.some((v) => v != null) ? `<span><i style="background:var(--ma50)"></i>50일선</span>` : ""}${B.some((v) => v != null) ? `<span><i style="background:var(--ma200)"></i>200일선</span>` : ""}</div>
      <svg class="et-big" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(x.name)} ${lab} 주가 그래프"${tip}>${g}${line(B, "et-m200")}${line(A, "et-m50")}${line(P, "et-px")}<circle class="et-dot" cx="${X(P.length - 1).toFixed(1)}" cy="${Y(P.at(-1)).toFixed(1)}" r="3.5"/></svg>`;
  }
  function holdings(x) {
    const H = st.hold && st.hold.etfs[x.t], Q = (st.hold && st.hold.q) || {};
    if (!H) return `<h4 class="et-hh">구성 종목</h4><p class="muted">구성 종목을 아직 받지 못했습니다. 다음 갱신 때 다시 받습니다.</p>`;
    if (!H.rows.length) return `<h4 class="et-hh">구성 종목</h4><p class="et-note">${esc(H.note || "운용사가 공개한 구성 종목이 없습니다.")}</p>`;
    const src = H.full ? `${esc(H.src)} ${md(H.asof)} 공개 자료 · 전체 ${H.n}종목${H.n > H.rows.length ? ` 가운데 비중 상위 ${H.rows.length}개` : ""}, 합계 ${H.sum.toFixed(1)}%`
      : `${esc(H.src)} 자료 · 비중 상위 ${H.rows.length}개, 합계 ${H.sum.toFixed(1)}%`;
    const mx = Math.max(...H.rows.map((r) => r.w)), rows = st.more ? H.rows : H.rows.slice(0, FIRST), via = H.src === "Tema" ? "비상장 투자기구" : "스왑";
    const tr = (r, i) => {
      const q = r.k ? Q[`${r.mk}:${r.k}`] || {} : {};
      const nm = r.k ? `<button type="button" class="lnk sk-name" data-stock="${esc(r.k)}" data-sname="${esc(r.n)}" data-smarket="${esc(r.mk)}" title="${esc(r.n)} 종목 상세">${esc(r.n)}</button><small>${esc(r.k)}</small>` : `<span>${esc(r.n)}</span>${st.mk === "US" ? "<small>비상장</small>" : ""}`;
      return `<tr><td class="et-no">${i + 1}</td><td class="et-hn">${nm}${r.i ? `<em>${via} ${r.i.toFixed(1)}%</em>` : ""}</td>
        <td class="et-w"><b>${r.w.toFixed(2)}%</b><i style="width:${(r.w / mx * 100).toFixed(1)}%"></i></td>
        <td class="num"><span class="ret ${cls(q.d1)}">${pct(q.d1)}</span></td><td class="num"><span class="ret ${cls(q.d20)}">${pct(q.d20)}</span></td><td class="num"><span class="ret ${cls(q.d60)}">${pct(q.d60)}</span></td></tr>`;
    };
    const left = H.rows.length - rows.length;
    const old = H.asof && (Date.parse(x.basis) - Date.parse(H.asof)) / 864e5 > 14;   // 운용사 자료를 오래 못 받은 ETF
    const notes = [old ? `${esc(H.src)} 자료를 새로 받지 못해 ${kd(H.asof)} 자료를 보여 드립니다. 지금 비중과 다를 수 있습니다.` : "",
      H.rows.some((r) => r.i) ? (via === "스왑" ? "‘스왑’은 주식을 직접 사지 않고 증권사와 맺은 계약으로 수익률을 따라가는 몫입니다. 비중에는 이 몫까지 더했습니다." : `이 ETF는 ${esc(H.rows.filter((r) => r.i).map((r) => r.n).join(", "))} 지분을 비상장 투자기구를 거쳐서도 들고 있습니다. 비중에는 이 몫까지 더했습니다.`) : "",
      H.sum > 100.05 && H.rows.some((r) => r.i) ? "스왑과 현금을 함께 쓰는 ETF라서 합계가 100%를 조금 넘습니다." : "",
      H.full ? "" : "전체 명세를 받을 수 없는 ETF라서 비중이 큰 10개만 보여 드립니다.",
      H.rows.some((r) => r.mk && r.mk !== st.mk) ? "등락률은 종목마다 상장된 나라의 마지막 종가로 계산했습니다." : ""].filter(Boolean).join(" ");
    return `<h4 class="et-hh">구성 종목 <span>${src}</span></h4>
      <table class="et-hold"><thead><tr><th></th><th>종목 <small>(누르면 상세)</small></th><th>비중</th><th class="num">당일</th><th class="num">20일</th><th class="num">60일</th></tr></thead><tbody>${rows.map(tr).join("")}</tbody></table>
      ${left > 0 ? `<button type="button" class="chip et-more">나머지 ${left}개 더 보기 ▾</button>` : ""}
      ${notes ? `<p class="et-note">${notes}</p>` : ""}`;
  }

  // ---------- 누르기
  function toggle(t) { st.open = st.open === t ? null : t; st.more = false; render(); if (st.open) $(`.et-row[data-t="${t}"] .et-nm`)?.focus({ preventScroll: true }); }
  document.addEventListener("click", (e) => {
    const box = e.target.closest("#etfBody"); if (!box) return;
    const s = e.target.closest("[data-s]"), r = e.target.closest("[data-r]"), p = e.target.closest("[data-p]");
    if (s) { st.sort = s.dataset.s; render(); return; }
    if (p) { st.sp = st.range = p.dataset.p; render(); return; }   // 펼친 큰 그래프도 같은 기간으로 맞춘다
    if (r) { st.range = r.dataset.r; const x = find(st.open); $(".et-chart", box).innerHTML = chart(x); $$(".et-rng button", box).forEach((b) => b.setAttribute("aria-pressed", b === r)); return; }
    if (e.target.closest(".et-more")) { st.more = true; render(); return; }
    const tr = e.target.closest(".et-row"); if (tr) toggle(tr.dataset.t);
  });
  let rt, lastW = innerWidth;
  addEventListener("resize", () => { if (innerWidth === lastW) return; lastW = innerWidth; clearTimeout(rt); rt = setTimeout(() => { if (st.data && !$("#viewEtf").hidden) render(); }, 200); });

  window.__etf = {
    show: () => load(false),
    reload: () => { if (!$("#viewEtf").hidden) load(true); else st.all = {}; },
    // 종목 상세 창의 'ETF' 칸에서: 이 탭으로 옮겨 그 ETF를 펼친다
    open: async (t) => {
      const mk = mkOf(t);
      if (now() !== mk) $(`.seg[role=tablist] [data-market="${mk}"]`).click();
      st.open = t; st.more = false; $('.view-tabs [data-view="etf"]').click(); await load(false); $(`.et-row[data-t="${t}"]`)?.scrollIntoView({ block: "center" });
    },
  };
})();
