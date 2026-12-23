/* 월별 순위표 (2026-12-13 사용자 요청: 한규범 Han's Memo 의 월별 업종 순위표처럼)
   자료: <시장>.json 의 monthly (scripts/update.py monthly_ranks). 그 달 종합 순위 백분위 평균으로 다시 매긴 순위.
   - 맨 위 결론 세 줄: 1위 교체, 상위권에 가장 오래 머문 산업, 이번 달 순위가 가장 많이 오르고 내린 산업
   - 월별 순위: 가로 = 달, 세로 = 순위, 칸 = 산업 이름. 고른 산업만 색을 칠한다(기본 = 지금 상위 5개).
     기본 20위까지, 고른 산업이 20위 밖이면 맨 아래 '20위 밖' 줄에 순위와 함께 남긴다.
   - 산업별 길: 세로 = 산업(지금 순위 순), 가로 = 달, 칸 = 순위 숫자(높을수록 진하게) */
(() => {
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const ROWS = 20, NPICK = 6;
  // 시장마다 따로 기억한다(한국에서 고른 산업이 미국에 남지 않게)
  const st = { view: "month", all: false, d: null, by: {} };
  const ms = () => {
    const k = st.d.market;
    return st.by[k] || (st.by[k] = { picks: null, group: null, focus: null });
  };

  const monLab = (m, i, M) => {
    const [y, mm] = m.split("-");
    const first = i === 0 || mm === "01";
    return `${first ? `<small>${y.slice(2)}년</small>` : ""}${+mm}월`;
  };
  const lastLab = (M) => {
    const [, mm] = M.months.at(-1).split("-");
    const dd = +M.last_date.slice(8);
    return M.partial ? `${+mm}월 <small>${dd}일까지</small>` : `${+mm}월`;
  };

  // ---------- 결론 세 줄
  function headline(d, M) {
    const T = M.months.length;
    if (T < 2) return "";
    const items = d.items.filter((it) => M.rank[it.id]);
    const at = (id, t) => (M.rank[id] || [])[t];
    const raw = (id) => (d.items.find((x) => x.id === id) || {}).name || id;
    const name = (id) => `<b>${esc(raw(id))}</b>`;
    // 조사: 마지막 글자 받침에 맞춘다(괄호·영문으로 끝나면 받침 없음으로 본다)
    const jo = (id, a, b) => {
      const w = raw(id).replace(/\s*\(.*?\)\s*$/, ""), c = w.charCodeAt(w.length - 1);
      const has = c >= 0xac00 && c <= 0xd7a3 ? (c - 0xac00) % 28 : 0;
      if (a === "으로") return name(id) + (has && has !== 8 ? "으로" : "로");
      return name(id) + (has ? a : b);
    };
    const top1 = (t) => items.find((it) => at(it.id, t) === 1)?.id;
    const now = T - 1, cur = top1(now), prev = top1(now - 1);
    const runOf = (id, t, ok) => { let k = 0; while (t - k >= 0 && ok(at(id, t - k))) k++; return k; };
    const lines = [];
    const mon = +M.months[now].slice(5);
    const tag = M.partial ? `${mon}월 들어 ${+M.last_date.slice(8)}일까지` : `${mon}월`;
    if (cur && prev && cur !== prev) {
      const run = runOf(prev, now - 1, (r) => r === 1);
      lines.push(`${tag} 1위는 ${name(cur)}입니다. ${run >= 2 ? `${run}개월 연속 1위를 지키던 ` : "지난달 1위였던 "}${jo(prev, "은", "는")} ${at(prev, now) ?? "-"}위로 내려왔습니다.`);
    } else if (cur) {
      const run = runOf(cur, now, (r) => r === 1);
      lines.push(run >= 2 ? `${jo(cur, "이", "가")} ${run}개월째 1위를 지키고 있습니다.` : `${tag} 1위는 ${name(cur)}입니다.`);
    }
    const cut = (t) => Math.max(3, Math.round((M.n[t] || items.length) * 0.25));
    const runs = items.map((it) => ({ id: it.id, k: runOf(it.id, now, (r) => r != null && r <= cut(now)) })).filter((x) => x.k >= 2).sort((a, b) => b.k - a.k);
    if (runs.length) lines.push(runs[1] && runs[1].k === runs[0].k
      ? `${jo(runs[0].id, "과", "와")} ${jo(runs[1].id, "이", "가")} 나란히 ${runs[0].k}개월째 상위 25%를 지키고 있습니다.`
      : runs[1] && runs[1].k >= 3
      ? `${jo(runs[0].id, "이", "가")} ${runs[0].k}개월째 상위 25%를 지키고 있고, ${jo(runs[1].id, "이", "가")} ${runs[1].k}개월째로 뒤를 잇습니다.`
      : `${jo(runs[0].id, "이", "가")} ${runs[0].k}개월째 상위 25%를 지키고 있습니다. 전체 산업 가운데 가장 오래됐습니다.`);
    const mv = items.map((it) => ({ id: it.id, c: at(it.id, now - 1) != null && at(it.id, now) != null ? at(it.id, now - 1) - at(it.id, now) : null })).filter((x) => x.c != null);
    const up = mv.slice().sort((a, b) => b.c - a.c)[0], dn = mv.slice().sort((a, b) => a.c - b.c)[0];
    if (up && dn && up.c > 0 && dn.c < 0)
      lines.push(`지난달과 비교하면 ${jo(up.id, "이", "가")} ${at(up.id, now - 1)}위에서 ${at(up.id, now)}위로 가장 많이 올랐고, ${jo(dn.id, "이", "가")} ${at(dn.id, now - 1)}위에서 ${at(dn.id, now)}위로 가장 많이 밀렸습니다.`);
    return `<div class="mr-head">${lines.map((l) => `<p>${l}</p>`).join("")}</div>`;
  }

  // ---------- 고른 산업과 분류
  function picks(d, M) {
    const s = ms();
    if (!s.picks) {
      const now = M.months.length - 1;
      s.picks = d.items.filter((it) => (M.rank[it.id] || [])[now] != null)
        .sort((a, b) => M.rank[a.id][now] - M.rank[b.id][now]).slice(0, 5).map((it) => it.id);
    }
    return s.picks;
  }
  const colorOf = (id, d, s) => {
    const k = s.picks.indexOf(id);
    if (k >= 0) return `p${k}`;
    if (s.group && (d.items.find((x) => x.id === id) || {}).group === s.group) return "pg";
    return "";
  };
  function controls(d, s) {
    const groups = [...new Set(d.items.map((it) => it.group))];
    const nm = (id) => (d.items.find((x) => x.id === id) || {}).name || id;
    const chips = s.picks.map((id, k) => `<span class="mr-pick p${k}${s.focus === id ? " on" : ""}"><button type="button" class="mr-f" data-id="${esc(id)}" title="구성 종목 보기">${esc(nm(id))}</button><button type="button" class="mr-x" data-id="${esc(id)}" title="색 끄기" aria-label="${esc(nm(id))} 색 끄기">✕</button></span>`).join("");
    return `<div class="mr-ctl">
      <div class="mr-picks">${chips || `<span class="mr-none">칸을 누르면 그 산업이 달마다 같은 색으로 칠해지고 구성 종목이 나옵니다.</span>`}
        <button type="button" class="mr-reset">상위 5개 다시 보기</button>${s.picks.length ? `<button type="button" class="mr-clear">색 모두 지우기</button>` : ""}</div>
      <div class="mr-groups" aria-label="대분류별로 칠하기"><span class="mr-lab">분류별로 칠하기</span>${groups.map((g) => `<button type="button" class="mr-g${s.group === g ? " on" : ""}" data-group="${esc(g)}" aria-pressed="${s.group === g}">${esc(g)}</button>`).join("")}</div>
    </div>`;
  }

  // ---------- 월별 순위(사진과 같은 모양)
  function monthTable(d, M, s) {
    const T = M.months.length, nmax = Math.max(...M.n);
    const rows = st.all ? nmax : Math.min(ROWS, nmax);
    const byRank = M.months.map((_, t) => {
      const a = [];
      for (const [id, v] of Object.entries(M.rank)) if (v[t] != null) a[v[t]] = id;
      return a;
    });
    const head = `<tr><th class="mr-rk">순위</th>${M.months.map((m, t) => `<th class="${t === T - 1 ? "mr-last" : ""}">${t === T - 1 ? lastLab(M) : monLab(m, t, M)}</th>`).join("")}</tr>`;
    const cell = (id, t) => {
      if (!id) return `<td class="${t === T - 1 ? "mr-last" : ""}"></td>`;
      const c = colorOf(id, d, s), it = d.items.find((x) => x.id === id) || {};
      const full = t === T - 1 ? esc(it.name || M.short[id]) : esc(M.short[id] || it.name || id);
      return `<td class="${c}${t === T - 1 ? " mr-last" : ""}" data-id="${esc(id)}" title="${esc(it.name || "")} · ${esc(it.group || "")}"><span>${full}</span></td>`;
    };
    let body = "";
    for (let r = 1; r <= rows; r++) body += `<tr><th class="mr-rk">${r}</th>${M.months.map((_, t) => cell(byRank[t][r], t)).join("")}</tr>`;
    // 고른 산업이 표 아래로 밀려난 달: 이름과 순위를 남긴다
    if (rows < nmax) {
      // 하나씩 고른 산업만(분류 전체를 켜면 줄이 너무 길어진다)
      const lit = s.picks.slice();
      const out = M.months.map((_, t) => lit.map((id) => ({ id, r: M.rank[id][t] })).filter((x) => x.r != null && x.r > rows).sort((a, b) => a.r - b.r));
      if (out.some((x) => x.length))
        body += `<tr class="mr-out"><th class="mr-rk">${rows}위<br>아래</th>${out.map((xs, t) => `<td class="${t === T - 1 ? "mr-last" : ""}">${xs.map((x) => `<div class="${colorOf(x.id, d, s)}" data-id="${esc(x.id)}" title="${esc(M.short[x.id])} ${x.r}위"><b>${x.r}위</b><span>${esc(M.short[x.id])}</span></div>`).join("")}</td>`).join("")}</tr>`;
    }
    return `<div class="mr-scroll"><table class="mr-t mr-month">${head}${body}</table></div>
      ${nmax > ROWS ? `<button type="button" class="mr-more">${st.all ? `${ROWS}위까지만 보기` : `전체 ${nmax}개 보기`}</button>` : ""}`;
  }

  // ---------- 산업별 길: 이 산업이 어떤 길로 왔나
  function industryTable(d, M, s) {
    const T = M.months.length, now = T - 1;
    const list = d.items.filter((it) => M.rank[it.id]).sort((a, b) => (M.rank[a.id][now] ?? 1e9) - (M.rank[b.id][now] ?? 1e9));
    const shown = st.all ? list : list.slice(0, ROWS);
    const head = `<tr><th class="mr-nm">산업 <small>지금 순위대로</small></th>${M.months.map((m, t) => `<th class="${t === T - 1 ? "mr-lastn" : ""}">${t === T - 1 ? lastLab(M) : monLab(m, t, M)}</th>`).join("")}</tr>`;
    // 순위를 백분위로 바꿔 5단계 색(상위 10%·25%·50%·75%·나머지). 상위 25%가 '상위권'이다.
    const lvl = (r, n) => { const p = (r - 1) / Math.max(1, n - 1); return p < 0.1 ? 1 : p < 0.25 ? 2 : p < 0.5 ? 3 : p < 0.75 ? 4 : 5; };
    const body = shown.map((it) => {
      const c = colorOf(it.id, d, s);
      return `<tr><th class="mr-nm ${c}" data-id="${esc(it.id)}" title="${esc(it.name)} · ${esc(it.group)}"><span>${esc(M.short[it.id] || it.name)}</span></th>${M.rank[it.id].map((r, t) => r == null ? `<td></td>` : `<td class="lv${lvl(r, M.n[t])}">${r}</td>`).join("")}</tr>`;
    }).join("");
    return `<div class="mr-scroll"><table class="mr-t mr-ind">${head}${body}</table></div>
      <div class="mr-legend"><span class="lv1">상위 10%</span><span class="lv2">상위 25%</span><span class="lv3">상위 절반</span><span class="lv4">하위 절반</span><span class="lv5">하위 25%</span></div>
      ${list.length > ROWS ? `<button type="button" class="mr-more">${st.all ? `${ROWS}개까지만 보기` : `전체 ${list.length}개 보기`}</button>` : ""}`;
  }

  // ---------- 고른 산업의 구성 종목(다른 카드와 같은 종목 이름 단추: 누르면 종목 상세 창, 52주 신고가 중이면 🚀)
  const pctTxt = (v) => v == null ? "–" : `${v > 0 ? "+" : ""}${v.toFixed(1)}%`;
  const pctCls = (v) => v == null ? "" : v > 0 ? "up" : v < 0 ? "down" : "";
  function members(d, M, s) {
    const it = s.focus && d.items.find((x) => x.id === s.focus);
    if (!it) return "";
    const mk = d.market, now = M.months.length - 1, r = (M.rank[it.id] || [])[now];
    const list = (it.members || []).filter((m) => !m.missing)
      .sort((a, b) => (b.rs_rating ?? -1) - (a.rs_rating ?? -1) || (b.ret20 ?? -1e9) - (a.ret20 ?? -1e9));
    const btn = (m) => {
      const code = mk === "KR" ? m.code : (m.ticker || m.code);
      return `<button class="lnk sk-name" type="button" data-stock="${esc(code)}" data-sname="${esc(m.name)}" data-smarket="${mk}" title="${esc(m.name)} 종목 상세">${esc(m.name)}</button>${window.__stock ? window.__stock.highMark(code, mk) : ""}`;
    };
    const c = colorOf(it.id, d, s);
    return `<div class="mr-mem">
      <div class="mr-mem-h"><span class="mr-dot ${c}"></span><b>${esc(it.name)}</b><span class="mr-mem-sub">구성 종목 ${list.length}개${r ? ` · 이번 달 ${r}위` : ""} · RS 높은 종목부터</span>
        <span class="mr-mem-btns"><button type="button" class="mr-go" data-id="${esc(it.id)}">산업 상세</button><button type="button" class="mr-close" aria-label="구성 종목 닫기">닫기</button></span></div>
      ${list.length ? `<div class="mr-mem-scroll"><table class="mr-mt"><tr><th>종목</th><th>1일</th><th>20일</th><th>60일</th><th>RS</th></tr>
        ${list.map((m) => `<tr><td class="nm">${btn(m)}${m.stale ? '<span class="stale">지연</span>' : ""}</td><td class="${pctCls(m.chg1)}">${pctTxt(m.chg1)}</td><td class="${pctCls(m.ret20)}">${pctTxt(m.ret20)}</td><td class="${pctCls(m.ret60)}">${pctTxt(m.ret60)}</td><td>${m.rs_rating == null ? "–" : Math.round(m.rs_rating)}</td></tr>`).join("")}</table></div>`
        : `<p class="mr-none">가격이 있는 구성 종목이 없습니다.</p>`}
    </div>`;
  }

  // 칸 너비를 표 폭에 딱 맞게 나눈다: 오른쪽 끝(최근 달)에 맞췄을 때 왼쪽 열이 반쯤 잘려 보이지 않게
  function fit(card, sc) {
    const cs = getComputedStyle(card), px = (k) => parseFloat(cs.getPropertyValue(k)) || 0;
    const w = sc.clientWidth;
    if (!w) return;
    if (st.view === "month") {
      const avail = w - px("--mr-rk") - px("--mr-last"), min = px("--mr-min");
      const n = Math.max(1, Math.floor(avail / min));
      card.style.setProperty("--mr-col", `${avail / n}px`);
    } else {
      const avail = w - px("--mr-nm"), min = px("--mr-imin");
      const n = Math.max(1, Math.floor(avail / min));
      card.style.setProperty("--mr-ic", `${avail / n}px`);
    }
  }

  function render(d) {
    if (d) st.d = d;
    d = st.d;
    const el = $("#monthly"), card = el && el.closest(".card");
    if (!el) return;
    const M = d && d.monthly;
    if (!M || !M.months || !M.months.length) { card.hidden = true; return; }
    card.hidden = false;
    const s = ms();
    picks(d, M);
    $(".sub", card).textContent = `${M.months[0].replace("-", ".")} ~ ${M.last_date.replace(/-/g, ".")}`;
    const prevScroll = $(".mr-scroll", el);
    const keepLeft = prevScroll && prevScroll.dataset.view === st.view ? prevScroll.scrollLeft : null;
    const how = st.view === "month"
      ? `세로는 순위, 가로는 달입니다. 같은 색 칸을 오른쪽으로 따라가면 그 산업이 몇 달째 상위권을 지켰는지, 언제 밀려났는지 알 수 있습니다. 칸을 누르면 그 산업이 색으로 칠해지고 구성 종목이 나옵니다.`
      : `산업마다 한 줄에 달별 순위를 적었습니다. 빨간 칸이 길게 이어진 산업은 그동안 상위권을 지켰고, 중간에 파란 칸으로 바뀐 산업은 그달부터 약해졌습니다. 산업 이름을 누르면 구성 종목이 나옵니다.`;
    el.innerHTML = `<p class="mr-how"><b>보는 법</b>${how}</p>` + headline(d, M) + controls(d, s) + members(d, M, s) + (st.view === "month" ? monthTable(d, M, s) : industryTable(d, M, s));
    const sc = $(".mr-scroll", el);
    sc.dataset.view = st.view;
    fit(card, sc);
    // 처음엔 최근 달이 보이게 오른쪽 끝으로
    sc.scrollLeft = keepLeft ?? sc.scrollWidth;

    // 칸을 누르면: 그 산업에 색을 켜고(이미 켜져 있으면 그대로) 구성 종목을 보여 준다. 같은 산업을 다시 누르면 종목 판만 닫는다.
    const focus = (id) => {
      if (!s.picks.includes(id)) { if (s.picks.length >= NPICK) s.picks.shift(); s.picks.push(id); }
      s.focus = s.focus === id ? null : id;
      render();
      const box = $(".mr-mem", el);
      if (box) {
        const r = box.getBoundingClientRect();
        if (r.top < 60 || r.top > innerHeight - 120) box.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    };
    const unpick = (id) => {
      s.picks = s.picks.filter((x) => x !== id);
      if (s.focus === id) s.focus = null;
      render();
    };
    $$(".mr-month td[data-id], .mr-out div[data-id]", el).forEach((c) => c.addEventListener("click", (e) => { e.stopPropagation(); focus(c.dataset.id); }));
    $$(".mr-ind th[data-id]", el).forEach((c) => c.addEventListener("click", () => focus(c.dataset.id)));
    $$(".mr-f", el).forEach((b) => b.addEventListener("click", () => focus(b.dataset.id)));
    $$(".mr-x", el).forEach((b) => b.addEventListener("click", () => unpick(b.dataset.id)));
    $(".mr-close", el)?.addEventListener("click", () => { s.focus = null; render(); });
    $$(".mr-go", el).forEach((b) => b.addEventListener("click", () => window.__isBoard && window.__isBoard().open(b.dataset.id)));
    $(".mr-reset", el).addEventListener("click", () => { s.picks = null; s.group = null; s.focus = null; render(); });
    $(".mr-clear", el)?.addEventListener("click", () => { s.picks = []; s.group = null; s.focus = null; render(); });
    $$(".mr-g", el).forEach((b) => b.addEventListener("click", () => { s.group = s.group === b.dataset.group ? null : b.dataset.group; render(); }));
    $(".mr-more", el)?.addEventListener("click", () => { st.all = !st.all; render(); });
  }

  $$("#mrSeg button").forEach((b) => b.addEventListener("click", () => {
    st.view = b.dataset.v;
    $$("#mrSeg button").forEach((x) => x.setAttribute("aria-pressed", x === b));
    st.d && render();
  }));
  let rt;
  addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(() => st.d && render(), 150); });
  window.__monthly = { render };
})();
