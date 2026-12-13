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
    return st.by[k] || (st.by[k] = { picks: null, group: null });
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
    const tag = M.partial ? "이번 달(아직 진행 중)" : "이번 달";
    if (cur && prev && cur !== prev) {
      const run = runOf(prev, now - 1, (r) => r === 1);
      lines.push(`${tag} 1위는 ${name(cur)}입니다. ${run >= 2 ? `${run}개월 연속 1위였던 ` : "지난달 1위 "}${jo(prev, "은", "는")} ${at(prev, now) ?? "-"}위로 내려왔습니다.`);
    } else if (cur) {
      const run = runOf(cur, now, (r) => r === 1);
      lines.push(run >= 2 ? `${jo(cur, "이", "가")} ${run}개월째 1위를 지키고 있습니다.` : `${tag} 1위는 ${name(cur)}입니다.`);
    }
    const cut = (t) => Math.max(3, Math.round((M.n[t] || items.length) * 0.25));
    const runs = items.map((it) => ({ id: it.id, k: runOf(it.id, now, (r) => r != null && r <= cut(now)) })).filter((x) => x.k >= 2).sort((a, b) => b.k - a.k);
    if (runs.length) lines.push(`상위 25% 안에 가장 오래 머문 산업은 ${jo(runs[0].id, "으로")} ${runs[0].k}개월째입니다.${runs[1] && runs[1].k >= 3 ? ` 그다음은 ${name(runs[1].id)}(${runs[1].k}개월)입니다.` : ""}`);
    const mv = items.map((it) => ({ id: it.id, c: at(it.id, now - 1) != null && at(it.id, now) != null ? at(it.id, now - 1) - at(it.id, now) : null })).filter((x) => x.c != null);
    const up = mv.slice().sort((a, b) => b.c - a.c)[0], dn = mv.slice().sort((a, b) => a.c - b.c)[0];
    if (up && dn && up.c > 0 && dn.c < 0)
      lines.push(`지난달보다 가장 많이 오른 산업은 ${name(up.id)}(${at(up.id, now - 1)}위 → ${at(up.id, now)}위), 가장 많이 내린 산업은 ${name(dn.id)}(${at(dn.id, now - 1)}위 → ${at(dn.id, now)}위)입니다.`);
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
    const chips = s.picks.map((id, k) => `<span class="mr-pick p${k}"><button type="button" class="mr-x" data-id="${esc(id)}" title="색 끄기">${esc(nm(id))} ✕</button><button type="button" class="mr-go" data-id="${esc(id)}" title="산업 상세 열기">상세</button></span>`).join("");
    return `<div class="mr-ctl">
      <div class="mr-picks">${chips || `<span class="mr-none">칸을 누르면 그 산업이 모든 달에서 켜집니다.</span>`}
        <button type="button" class="mr-reset">지금 상위 5개로</button>${s.picks.length ? `<button type="button" class="mr-clear">모두 끄기</button>` : ""}</div>
      <div class="mr-groups" aria-label="큰 분류 한꺼번에 켜기"><span class="mr-lab">분류 켜기</span>${groups.map((g) => `<button type="button" class="mr-g${s.group === g ? " on" : ""}" data-group="${esc(g)}" aria-pressed="${s.group === g}">${esc(g)}</button>`).join("")}</div>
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
        body += `<tr class="mr-out"><th class="mr-rk">${rows}위<br>밖</th>${out.map((xs, t) => `<td class="${t === T - 1 ? "mr-last" : ""}">${xs.map((x) => `<div class="${colorOf(x.id, d, s)}" data-id="${esc(x.id)}" title="${esc(M.short[x.id])} ${x.r}위"><b>${x.r}</b><span>${esc(M.short[x.id])}</span></div>`).join("")}</td>`).join("")}</tr>`;
    }
    return `<div class="mr-scroll"><table class="mr-t mr-month">${head}${body}</table></div>
      ${nmax > ROWS ? `<button type="button" class="mr-more">${st.all ? `${ROWS}위까지만 보기` : `전체 ${nmax}개 보기`}</button>` : ""}`;
  }

  // ---------- 산업별 길: 이 산업이 어떤 길로 왔나
  function industryTable(d, M, s) {
    const T = M.months.length, now = T - 1;
    const list = d.items.filter((it) => M.rank[it.id]).sort((a, b) => (M.rank[a.id][now] ?? 1e9) - (M.rank[b.id][now] ?? 1e9));
    const shown = st.all ? list : list.slice(0, ROWS);
    const head = `<tr><th class="mr-nm">산업 <small>지금 순위 순</small></th>${M.months.map((m, t) => `<th class="${t === T - 1 ? "mr-lastn" : ""}">${t === T - 1 ? lastLab(M) : monLab(m, t, M)}</th>`).join("")}</tr>`;
    // 순위를 백분위로 바꿔 5단계 색(상위 10%·25%·50%·75%·나머지). 상위 25%가 '상위권'이다.
    const lvl = (r, n) => { const p = (r - 1) / Math.max(1, n - 1); return p < 0.1 ? 1 : p < 0.25 ? 2 : p < 0.5 ? 3 : p < 0.75 ? 4 : 5; };
    const body = shown.map((it) => {
      const c = colorOf(it.id, d, s);
      return `<tr><th class="mr-nm ${c}" data-id="${esc(it.id)}" title="${esc(it.name)} · ${esc(it.group)}"><span>${esc(M.short[it.id] || it.name)}</span></th>${M.rank[it.id].map((r, t) => r == null ? `<td></td>` : `<td class="lv${lvl(r, M.n[t])}">${r}</td>`).join("")}</tr>`;
    }).join("");
    return `<div class="mr-scroll"><table class="mr-t mr-ind">${head}${body}</table></div>
      <div class="mr-legend"><span class="lv1">상위 10%</span><span class="lv2">25%</span><span class="lv3">50%</span><span class="lv4">75%</span><span class="lv5">하위</span></div>
      ${list.length > ROWS ? `<button type="button" class="mr-more">${st.all ? `${ROWS}개까지만 보기` : `전체 ${list.length}개 보기`}</button>` : ""}`;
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
    $(".sub", card).textContent = `${M.months[0].replace("-", ".")} ~ ${M.last_date.replace(/-/g, ".")} · 그 달 종합 순위 평균`;
    const prevScroll = $(".mr-scroll", el);
    const keepLeft = prevScroll && prevScroll.dataset.view === st.view ? prevScroll.scrollLeft : null;
    el.innerHTML = headline(d, M) + controls(d, s) + (st.view === "month" ? monthTable(d, M, s) : industryTable(d, M, s));
    const sc = $(".mr-scroll", el);
    sc.dataset.view = st.view;
    // 처음엔 최근 달이 보이게 오른쪽 끝으로
    sc.scrollLeft = keepLeft ?? sc.scrollWidth;

    const toggle = (id) => {
      const k = s.picks.indexOf(id);
      if (k >= 0) s.picks.splice(k, 1);
      else { if (s.picks.length >= NPICK) s.picks.shift(); s.picks.push(id); }
      render();
    };
    $$(".mr-month td[data-id], .mr-out div[data-id]", el).forEach((c) => c.addEventListener("click", (e) => { e.stopPropagation(); toggle(c.dataset.id); }));
    $$(".mr-ind th[data-id]", el).forEach((c) => c.addEventListener("click", () => toggle(c.dataset.id)));
    $$(".mr-x", el).forEach((b) => b.addEventListener("click", () => toggle(b.dataset.id)));
    $$(".mr-go", el).forEach((b) => b.addEventListener("click", () => window.__isBoard && window.__isBoard().open(b.dataset.id)));
    $(".mr-reset", el).addEventListener("click", () => { s.picks = null; s.group = null; render(); });
    $(".mr-clear", el)?.addEventListener("click", () => { s.picks = []; s.group = null; render(); });
    $$(".mr-g", el).forEach((b) => b.addEventListener("click", () => { s.group = s.group === b.dataset.group ? null : b.dataset.group; render(); }));
    $(".mr-more", el)?.addEventListener("click", () => { st.all = !st.all; render(); });
  }

  $$("#mrSeg button").forEach((b) => b.addEventListener("click", () => {
    st.view = b.dataset.v;
    $$("#mrSeg button").forEach((x) => x.setAttribute("aria-pressed", x === b));
    st.d && render();
  }));
  window.__monthly = { render };
})();
