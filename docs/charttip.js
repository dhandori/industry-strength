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
  const TARGET = () => (innerWidth < 640 ? 12.5 : 13);
  function fit(root) {
    (root || document).querySelectorAll("#viewMacro svg[viewBox]").forEach((svg) => {
      const vb = svg.viewBox.baseVal, w = svg.getBoundingClientRect().width;
      if (!vb || !vb.width || !w || vb.width < 120) return;   // 작은 아이콘·스파크라인은 그대로
      const k = vb.width / w;
      svg.querySelectorAll("text").forEach((t) => {
        if (!t.dataset.fs) t.dataset.fs = t.getAttribute("font-size") || "12";
        t.setAttribute("font-size", (Math.max(+t.dataset.fs, 12) / 12 * TARGET() * k).toFixed(1));
      });
    });
  }
  let pend = 0;
  const later = () => { if (pend) return; pend = requestAnimationFrame(() => { pend = 0; fit(); }); };
  const start = () => {
    const v = document.getElementById("viewMacro");
    if (v) new MutationObserver(later).observe(v, { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden"] });
    later();
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
  let lw = innerWidth;
  addEventListener("resize", () => { if (innerWidth !== lw) { lw = innerWidth; later(); } });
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

  window.__ct = { attr, mlab, full, fit };
})();
