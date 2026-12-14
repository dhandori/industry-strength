/* 섹터·분류 팝업(2026-12-14 사용자 요청: 섹터를 누르면 순위표로 이동하지 말고 팝업으로)
   섹터 워치 칸, 섹터 차트의 '세부 산업 순위 보기', 산업 흐름의 분류, 상승 추세 종목 비중의 분류를 누르면 연다.
   - 소속 세부 산업: 지금 순위 순. 누르면 산업 상세 서랍(서랍이 팝업 위에 열리고, 닫으면 팝업으로 돌아온다)
   - 강한 종목: 소속 산업의 구성 종목을 RS 순으로. 종목 이름은 다른 카드와 같은 종목 상세 창 단추(52주 신고가 중이면 🚀)
   - '세부 산업 순위에서 이것만 보기'를 누를 때만 예전처럼 순위표를 거르고 그리로 간다
   window.__grpPop.open({ title, sub, items, market, onFilter }) */
(() => {
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const pct = (v, nd = 1) => v == null ? "–" : `${v > 0 ? "+" : ""}${v.toFixed(nd)}%`;
  const cls = (v) => v == null ? "" : v > 0 ? "up" : v < 0 ? "down" : "";
  const STK = 12;
  let box = null, cur = null, showAll = false, lastFocus = null;

  function shell() {
    if (box) return box;
    box = document.createElement("div");
    box.className = "gp";
    box.hidden = true;
    box.innerHTML = `<div class="gp-back"></div><section class="gp-panel" role="dialog" aria-modal="true" aria-labelledby="gpTitle"><div class="gp-body"></div></section>`;
    document.body.appendChild(box);
    box.querySelector(".gp-back").addEventListener("click", close);
    addEventListener("keydown", (e) => {
      // 서랍·종목 창이 위에 떠 있으면 그쪽이 먼저 닫힌다
      if (e.key !== "Escape" || box.hidden) return;
      const drawer = document.getElementById("drawer");
      if ((drawer && !drawer.hidden) || document.querySelector(".sk:not([hidden])")) return;
      close();
    }, true);   // 서랍·종목 창의 Esc 처리보다 먼저 본다(그쪽이 먼저 닫히면 팝업까지 닫히지 않게)
    return box;
  }

  function stockBtn(m, mk) {
    const code = mk === "KR" ? m.code : (m.ticker || m.code);
    return `<button class="lnk sk-name" type="button" data-stock="${esc(code)}" data-sname="${esc(m.name)}" data-smarket="${mk}" title="${esc(m.name)} 종목 상세">${esc(m.name)}</button>${window.__stock ? window.__stock.highMark(code, mk) : ""}`;
  }

  function draw() {
    const { title, sub, items, market: mk, onFilter, note } = cur;
    const list = items.filter((it) => it).slice().sort((a, b) => (a.rank ?? 1e9) - (b.rank ?? 1e9));
    const nTop = list.filter((it) => it.top).length;
    const seen = new Map();
    for (const it of list) for (const m of it.members || []) {
      if (m.missing) continue;
      const k = m.ticker || m.code;
      if (!seen.has(k)) seen.set(k, { ...m, ind: it.name });
    }
    const stocks = [...seen.values()].sort((a, b) => (b.rs_rating ?? -1) - (a.rs_rating ?? -1) || (b.ret20 ?? -1e9) - (a.ret20 ?? -1e9));
    const shown = showAll ? stocks : stocks.slice(0, STK);
    const body = box.querySelector(".gp-body");
    body.innerHTML = `
      <div class="gp-head">
        <div><h3 id="gpTitle">${esc(title)}</h3>${sub ? `<p class="gp-sub">${sub}</p>` : ""}</div>
        <button type="button" class="gp-x" aria-label="닫기">✕</button>
      </div>
      ${note ? `<p class="gp-note">${note}</p>` : ""}
      <h4>소속 세부 산업 <span>${list.length}개${nTop ? `, 그중 상위 25% ${nTop}개` : ""} · 누르면 산업 상세</span></h4>
      ${list.length ? `<table class="gp-t"><tr><th>순위</th><th class="l">세부 산업</th><th>강도</th><th>당일</th><th>20일</th><th class="l gp-stg">단계</th></tr>
        ${list.map((it) => `<tr class="gp-row" data-id="${esc(it.id)}" tabindex="0"><td class="rk${it.top ? " top" : ""}">${it.rank ?? "–"}</td><td class="l nm">${esc(it.name)}</td><td>${it.score == null ? "–" : Math.round(it.score)}</td><td class="${cls(it.chg1)}">${pct(it.chg1, 2)}</td><td class="${cls(it.ret20)}">${pct(it.ret20)}</td><td class="l gp-stg">${esc(it.stage || "")}</td></tr>`).join("")}</table>`
        : `<p class="gp-none">이 업종에 연결된 세부 산업이 없습니다.</p>`}
      ${stocks.length ? `<h4>강한 종목 <span>소속 산업 구성 종목 ${stocks.length}개 · RS 높은 종목부터 · 누르면 종목 상세</span></h4>
        <table class="gp-t gp-s"><tr><th class="l">종목</th><th>당일</th><th>20일</th><th>60일</th><th>RS</th></tr>
        ${shown.map((m) => `<tr><td class="l nm">${stockBtn(m, mk)}<small>${esc(m.ind)}</small></td><td class="${cls(m.chg1)}">${pct(m.chg1)}</td><td class="${cls(m.ret20)}">${pct(m.ret20)}</td><td class="${cls(m.ret60)}">${pct(m.ret60)}</td><td>${m.rs_rating == null ? "–" : Math.round(m.rs_rating)}</td></tr>`).join("")}</table>
        ${stocks.length > STK ? `<button type="button" class="gp-more">${showAll ? `${STK}개만 보기` : `나머지 ${stocks.length - STK}개 더 보기`}</button>` : ""}` : ""}
      ${onFilter && list.length ? `<button type="button" class="gp-filter">세부 산업 순위에서 이것만 보기</button>` : ""}`;
    body.querySelector(".gp-x").addEventListener("click", close);
    const openInd = (id) => { const b = window.__isBoard && window.__isBoard(); b && b.open(id); };
    body.querySelectorAll(".gp-row").forEach((r) => {
      r.addEventListener("click", () => openInd(r.dataset.id));
      r.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openInd(r.dataset.id); } });
    });
    body.querySelector(".gp-more")?.addEventListener("click", () => { showAll = !showAll; draw(); });
    body.querySelector(".gp-filter")?.addEventListener("click", () => { close(); onFilter(); });
  }

  function open(o) {
    shell();
    cur = o; showAll = false;
    lastFocus = document.activeElement;
    draw();
    box.hidden = false;
    document.body.classList.add("gp-open");
    box.querySelector(".gp-panel").scrollTop = 0;
    box.querySelector(".gp-x").focus({ preventScroll: true });
  }
  function close() {
    if (!box || box.hidden) return;
    box.hidden = true;
    document.body.classList.remove("gp-open");
    if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true });
  }
  window.__grpPop = { open, close };
})();
