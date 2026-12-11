/* 그래프 날짜 잘 보이게 (2026-12-11 사용자 요청)
   1) 매크로 탭 그래프는 고정 폭(viewBox 360·600·760·1000)으로 그려서 화면 폭에 따라 글씨가 10.7px까지 줄거나 22px까지 커졌다.
      그려진 뒤 실제 폭을 재서 축 글씨가 늘 화면에서 13px(휴대폰 12.5px)로 보이게 맞춘다.
   2) 그래프 위에 손가락을 대거나 마우스를 올리면 세로선과 함께 그 날짜(요일까지)와 값을 띄운다.
      그래프 코드는 svg 에 __ct.attr({ x: [x좌표], d: [날짜], s: [{ n: 이름, c: 색, t: [값 글자] }] }) 로 자료를 붙이기만 한다.
   3) 가로축 달 눈금 글자: '25.01' 이 숫자처럼 읽혀서, 1월은 '2025년', 나머지는 '4월' 로 쓴다(__ct.mlab). */
(() => {
  const WD = ["일", "월", "화", "수", "목", "금", "토"];
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const mlab = (d) => +d.slice(5, 7) === 1 ? `${d.slice(0, 4)}년` : `${+d.slice(5, 7)}월`;
  // 날짜 글자: 매월 자료(1일)는 '2025년 3월', 나머지는 '2025년 3월 14일 (금)'
  const full = (d, monthly) => {
    const y = +d.slice(0, 4), m = +d.slice(5, 7), dd = +d.slice(8, 10);
    if (monthly) return `${y}년 ${m}월`;
    return `${y}년 ${m}월 ${dd}일 (${WD[new Date(Date.UTC(y, m - 1, dd)).getUTCDay()]})`;
  };
  function attr(o) {
    if (!o || !o.x || o.x.length < 2) return "";
    const monthly = o.d.every((d) => d.slice(8, 10) === "01") && o.d.length > 2;
    const j = { x: o.x.map((v) => +v.toFixed(1)), d: o.d, m: monthly ? 1 : 0, s: (o.s || []).filter((s) => s && s.t), w: o.w || "" };
    return ` data-tip="${esc(JSON.stringify(j))}"`;
  }

  // ---- 글씨 크기 맞추기 ----
  const TARGET = () => (innerWidth < 640 ? 12 : 13);   // 휴대폰 12px: 12.5면 '-100%' 같은 왼쪽 눈금이 잘렸다
  function fit(root) {
    (root || document).querySelectorAll("#viewMacro svg[viewBox]").forEach((svg) => {
      const vb = svg.viewBox.baseVal, w = svg.getBoundingClientRect().width;
      if (!vb || !vb.width || !w || vb.width < 120) return;   // 작은 아이콘·스파크라인은 그대로
      const k = vb.width / w;
      if (svg.dataset.fitk === k.toFixed(3)) return;
      svg.dataset.fitk = k.toFixed(3); delete svg.dataset.axfix;
      svg.querySelectorAll("text").forEach((t) => {
        if (t.getAttribute("visibility") === "hidden") t.removeAttribute("visibility");
        if (!t.dataset.fs) t.dataset.fs = t.getAttribute("font-size") || "12";
        t.setAttribute("font-size", (Math.max(+t.dataset.fs, 12) / 12 * TARGET() * k).toFixed(1));
      });
    });
  }
  // ---- 가로축 날짜 눈금 손보기(모든 탭의 SVG 그래프) ----
  // ① 'M/D'·'N월' 눈금은 맨 앞 눈금과 1월 눈금 없이 해가 바뀐 첫 눈금에 '2025년 '(자리가 없으면 '25년 ')을 붙인다.
  //    연도는 '2026년' 같은 눈금이 있으면 그것을, 없으면 맨 오른쪽 눈금을 오늘(한국 날짜) 이전 가장 가까운 날로 보고 왼쪽으로 센다.
  // ② 눈금 글자끼리 겹치면 연도 글자는 남기고 다른 쪽을 숨긴다(예: '1/5' 와 '2026' 이 겹쳐 '1/₂026' 처럼 보이던 것).
  const MD = /^(\d{1,2})\/(\d{1,2})$/, YR = /^(\d{2}|\d{4})년(\s|$)|^\d{4}$/;
  const DATEISH = (t) => MD.test(t) || YR.test(t) || /^\d{1,2}월$/.test(t) || /^오늘$/.test(t);
  const t0 = (t) => t.textContent.trim();
  function axisFix(svg) {
    if (svg.dataset.axfix === "1") return;
    const vb = svg.viewBox && svg.viewBox.baseVal;
    if (!vb || vb.width < 120 || !svg.getBoundingClientRect().width) return;
    svg.dataset.axfix = "1";
    const rows = new Map();
    svg.querySelectorAll("text").forEach((t) => {
      const s = t.textContent.trim(); if (!DATEISH(s) || t.closest(".ct-g")) return;
      const y = Math.round(+t.getAttribute("y") || 0); if (!rows.has(y)) rows.set(y, []); rows.get(y).push(t);
    });
    rows.forEach((ts) => {
      if (ts.length < 2) return;
      ts.sort((a, b) => a.getBBox().x - b.getBBox().x);
      const now = new Date(), gap = vb.width / (svg.getBoundingClientRect().width || vb.width) * 6;
      // ① 연도 붙이기: 'M/D'·'N월' 눈금 앞에 연도가 없으면 맨 앞 눈금과, 1월 눈금 없이 해가 바뀐 첫 눈금에 '2025년 ' 을 붙인다
      const parse = (t) => {
        const s = t.textContent.trim(); let m;
        if ((m = s.match(MD))) return { m: +m[1], d: +m[2] };
        if ((m = s.match(/^(\d{1,2})월$/))) return { m: +m[1], d: 1 };
        if ((m = s.match(/^(\d{4})년?$/))) return { y: +m[1], m: 1, d: 1, anchor: 1 };
        if (s === "오늘") return { skip: 1 };
        return null;
      };
      const P = ts.map(parse);
      if (P.every(Boolean) && P.some((q) => !q.anchor && !q.skip)) {
        const kst = new Date(Date.now() + 9 * 3600e3), nm = kst.getUTCMonth() + 1, nd = kst.getUTCDate();
        const idx = P.map((q, i) => i).filter((i) => !P[i].skip);
        let y = kst.getUTCFullYear(), next = null;
        const last = P[idx.at(-1)];
        if (!last.anchor && (last.m > nm || (last.m === nm && last.d > nd))) y--;
        for (let k = idx.length - 1; k >= 0; k--) {
          const q = P[idx[k]];
          if (q.anchor) y = q.y;
          else if (next && (q.m > next.m || (q.m === next.m && q.d >= next.d))) y--;
          q.y = y; next = q;
        }
        let prevY = null;
        idx.forEach((i, k) => {
          const q = P[i], need = !q.anchor && (k === 0 || q.y !== prevY);
          prevY = q.y;
          if (!need) return;
          const old = t0(ts[i]);
          for (const lab of [`${q.y}년 ${old}`, `${String(q.y).slice(2)}년 ${old}`]) {
            ts[i].textContent = lab;
            const b = ts[i].getBBox(), nx = ts[i + 1] && ts[i + 1].getBBox(), px = ts[i - 1] && ts[i - 1].getBBox();
            if (b.x >= -1 && b.x + b.width <= vb.width + 1 && (!nx || b.x + b.width + gap <= nx.x) && (!px || px.x + px.width + gap <= b.x)) return;
          }
          ts[i].textContent = old;
        });
      }
      // ②
      let prev = null;
      ts.forEach((t) => {
        const b = t.getBBox();
        if (prev) {
          const pb = prev.getBBox();
          if (pb.x + pb.width + gap / 2 > b.x) {
            const keepPrev = YR.test(prev.textContent.trim()) || !YR.test(t.textContent.trim());
            (keepPrev ? t : prev).setAttribute("visibility", "hidden");
            if (!keepPrev) prev = t;
            return;
          }
        }
        prev = t;
      });
    });
  }
  let pend = 0;
  const later = () => { if (pend) return; pend = requestAnimationFrame(() => { pend = 0; fit(); document.querySelectorAll("main svg[viewBox]").forEach(axisFix); }); };
  const start = () => {
    // 날짜 상자(.ct-tip)·세로선(.ct-g)이 바뀔 때는 다시 재지 않는다(마우스를 움직일 때마다 화면 계산을 되풀이하지 않게)
    const mine = (n) => n.nodeType === 1 && (n.classList.contains("ct-g") || n.classList.contains("ct-tip") || n.closest(".ct-tip"));
    new MutationObserver((recs) => { if (recs.some((r) => !mine(r.target) && ![...r.addedNodes, ...r.removedNodes].every(mine))) later(); }).observe(document.body, { childList: true, subtree: true });
    const v = document.getElementById("viewMacro");
    if (v) new MutationObserver(later).observe(v, { attributes: true, subtree: true, attributeFilter: ["hidden"] });
    later();
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
  let lastW = innerWidth;
  addEventListener("resize", () => { if (innerWidth !== lastW) { lastW = innerWidth; later(); } });
  document.addEventListener("click", (e) => { if (e.target.closest("[data-view]")) setTimeout(later, 50); });

  // ---- 날짜·값 띄우기 ----
  let box = null, cur = null;
  const NS = "http://www.w3.org/2000/svg";
  function tipBox() {
    if (box) return box;
    box = document.createElement("div");
    box.className = "ct-tip"; box.hidden = true;
    document.body.appendChild(box);
    return box;
  }
  function hide() {
    if (box) box.hidden = true;
    if (cur) { cur.querySelectorAll(".ct-g").forEach((g) => g.remove()); cur = null; }
  }
  function show(svg, ev) {
    let j = svg._ct;
    if (!j) { try { j = svg._ct = JSON.parse(svg.dataset.tip); } catch (e) { return; } }
    const m = svg.getScreenCTM(); if (!m) return;
    const p = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(m.inverse());
    const xs = j.x;
    if (p.x < xs[0] - 12 || p.x > xs.at(-1) + 12) return hide();
    let lo = 0, hi = xs.length - 1;   // 가장 가까운 점(이분 탐색)
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (xs[mid] < p.x) lo = mid; else hi = mid; }
    const i = Math.abs(xs[lo] - p.x) <= Math.abs(xs[hi] - p.x) ? lo : hi;
    if (cur && cur !== svg) hide();
    cur = svg;
    let g = svg.querySelector(".ct-g");
    if (!g) {
      g = document.createElementNS(NS, "g"); g.setAttribute("class", "ct-g"); g.setAttribute("pointer-events", "none");
      const vb = svg.viewBox.baseVal, ln = document.createElementNS(NS, "line");
      ln.setAttribute("y1", 0); ln.setAttribute("y2", vb.height); ln.setAttribute("stroke", "var(--ink-2)"); ln.setAttribute("stroke-width", (vb.width / svg.getBoundingClientRect().width).toFixed(2)); ln.setAttribute("stroke-dasharray", "3 3");
      g.appendChild(ln); svg.appendChild(g);
    }
    const ln = g.firstChild; ln.setAttribute("x1", xs[i]); ln.setAttribute("x2", xs[i]);
    const rows = j.s.map((s) => s.t[i] == null || s.t[i] === "" ? "" : `<div><i style="background:${esc(s.c || "var(--price)")}"></i>${esc(s.n || "값")} <b>${esc(s.t[i])}</b></div>`).join("");
    const b = tipBox();
    b.innerHTML = `<div class="ct-d">${esc(full(j.d[i], j.m))}${j.w ? ` <small>${esc(j.w)}</small>` : ""}</div>${rows}`;
    b.hidden = false;
    // 손가락에 가리지 않게 그래프 위쪽에, 좌우는 점 옆에
    const r = svg.getBoundingClientRect(), px = new DOMPoint(xs[i], 0).matrixTransform(m).x;
    const bw = b.offsetWidth, bh = b.offsetHeight;
    let left = px + 12; if (left + bw > innerWidth - 6) left = px - bw - 12; left = Math.max(6, left);
    let top = r.top - bh - 6; if (top < 6) top = r.top + 6;
    b.style.left = left + "px"; b.style.top = top + "px";
  }
  const target = (e) => e.target.closest && e.target.closest("svg[data-tip]");
  document.addEventListener("pointermove", (e) => { const s = target(e); if (s) show(s, e); else if (cur && e.pointerType === "mouse") hide(); }, { passive: true });
  document.addEventListener("pointerdown", (e) => { const s = target(e); if (s) show(s, e); else hide(); }, { passive: true });
  addEventListener("scroll", () => { if (cur && box && !box.hidden) hide(); }, { passive: true });

  // ---- Lightweight Charts(산업 강도·종목·52주 신고가·업종 흐름) 날짜 글자 ----
  // 기본값은 눈금이 '15'·'12월'처럼 섞이고, 십자선 날짜가 '11 12월 \'25' 로 나왔다. 눈금은 해 '2025년', 달 '3월', 날 '3/14',
  // 십자선은 '2025년 3월 14일 (금)'(장중 그래프는 '3/14 (금) 10:30').
  const lwParts = (t) => {
    if (typeof t === "string") return { y: +t.slice(0, 4), m: +t.slice(5, 7), d: +t.slice(8, 10) };
    if (typeof t === "object") return { y: t.year, m: t.month, d: t.day };
    const k = new Date(t * 1000);   // 장중(초 단위): 업종 흐름(sectorflow.js)이 한국 시각을 UTC처럼 넣어 둔다
    return { y: k.getUTCFullYear(), m: k.getUTCMonth() + 1, d: k.getUTCDate(), hh: k.getUTCHours(), mm: k.getUTCMinutes() };
  };
  const lwTick = (t, type) => {
    const p = lwParts(t);
    if (type === 0) return `${p.y}년`;
    if (type === 1) return p.m === 1 ? `${p.y}년` : `${p.m}월`;
    if (type === 2) return `${p.m}/${p.d}`;
    return p.hh == null ? `${p.m}/${p.d}` : `${String(p.hh).padStart(2, "0")}:${String(p.mm).padStart(2, "0")}`;
  };
  const lwTime = (t) => {
    const p = lwParts(t), wd = WD[new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay()];
    return p.hh == null ? `${p.y}년 ${p.m}월 ${p.d}일 (${wd})` : `${p.m}/${p.d} (${wd}) ${String(p.hh).padStart(2, "0")}:${String(p.mm).padStart(2, "0")}`;
  };
  // createChart 옵션에 섞어 쓴다: { ...opts, ...__ct.lw(opts) } 대신 __ct.lw(opts) 가 고친 사본을 돌려준다
  const lw = (o) => ({ ...o, timeScale: { tickMarkFormatter: lwTick, ...(o.timeScale || {}) }, localization: { timeFormatter: lwTime, ...(o.localization || {}) } });

  window.__ct = { attr, mlab, full, fit, axisFix, lw, lwTick, lwTime };
})();
