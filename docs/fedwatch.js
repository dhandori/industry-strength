/* 매크로 탭 미국 '신용·금리·유동성' 묶음 맨 위 FOMC 금리 확률표 (CME FedWatch 방식, 2026-12-20 사용자 요청)
   자료: data/fedwatch.json (scripts/fedwatch.py, us-econ.yml 이 매일 07:20·23:50 KST).
   CME 화면은 자동 접근이 막혀 30일 연방기금 선물(야후 ZQ)과 EFFR(뉴욕 연준)로 같은 방식을 직접 계산한다.
   큰 숫자 = 그 회의 뒤 목표 구간 확률(%), 괄호 = 비교 기준 대비 %p. 빨강 = 확률 증가, 파랑 = 감소.
   macro.js 는 미국 신용·금리 묶음을 그릴 때 window.__fw.card() 만 부른다. 자료가 오면 매크로 탭을 다시 그린다. */
(() => {
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const st = { d: null, cmp: "prev" };
  try { st.cmp = localStorage.getItem("fw-cmp") || "prev"; } catch (e) {}
  fetch("data/fedwatch.json?v=" + Date.now(), { cache: "no-store" }).then((r) => r.ok ? r.json() : null).then((j) => {
    if (j && j.rows && j.rows.length) { st.d = j; window.__macro && window.__macro.rerender(); }
  }).catch(() => {});

  const bp = (v) => Math.round(v * 100);
  const md = (d) => `${d.slice(2, 4)}.${d.slice(5, 7)}.${d.slice(8, 10)}`;
  const short = (d) => `'${d.slice(2, 4)}.${+d.slice(5, 7)}.${+d.slice(8, 10)}`;
  const mon = (d, base) => `${d.slice(0, 4) > base.slice(0, 4) ? "'" + d.slice(2, 4) + "년 " : ""}${+d.slice(5, 7)}월 ${+d.slice(8, 10)}일`;

  function table(j) {
    const cmp = j.compare && j.compare[st.cmp];
    const pv = Object.fromEntries(((cmp && cmp.rows) || []).map((r) => [r.date, r.probs]));
    // 오늘이나 비교 기준에 0.05% 이상 나온 구간만 열로 둔다(동결 열은 늘 둔다)
    const ks = new Set([0]);
    j.rows.forEach((r) => {
      Object.entries(r.probs).forEach(([k, v]) => { if (v >= 0.05) ks.add(+k); });
      Object.entries(pv[r.date] || {}).forEach(([k, v]) => { if (v >= 0.05) ks.add(+k); });
    });
    const cols = [...ks].sort((a, b) => a - b);
    const lo = j.range[0];
    const head = cols.map((k) => `<th class="${k === 0 ? "fw-now" : ""}"><b>${bp(lo + 0.25 * k)}-${bp(lo + 0.25 * k + 0.25)}</b><span>${k === 0 ? "동결" : (k > 0 ? "+" : "") + k * 25 + "bp"}</span></th>`).join("");
    const body = j.rows.map((r) => {
      const p0 = pv[r.date];
      const top = Math.max(...Object.values(r.probs));
      const cells = cols.map((k) => {
        const v = r.probs[k] || 0, was = p0 ? (p0[k] || 0) : null, dv = was == null ? null : v - was;
        const a = dv == null ? 0 : Math.min(0.32, Math.abs(dv) / 12 + (Math.abs(dv) >= 0.05 ? 0.06 : 0));
        const bg = dv == null || Math.abs(dv) < 0.05 ? "" : `background:color-mix(in srgb, var(${dv > 0 ? "--up" : "--down"}) ${Math.round(a * 100)}%, transparent)`;
        const ch = dv == null ? "" : `<span class="fw-d ${dv >= 0.05 ? "up" : dv <= -0.05 ? "dn" : ""}">(${dv >= 0.05 ? "+" : ""}${Math.abs(dv) < 0.05 ? "0.0" : dv.toFixed(1)})</span>`;
        return `<td class="${v < 0.05 ? "fw-zero" : ""}${v === top ? " fw-top" : ""}${k === 0 ? " fw-now" : ""}" style="${bg}"><b>${v.toFixed(1)}%</b>${ch}</td>`;
      }).join("");
      const exp = r.exp_lo + 0.125;   // 목표 구간 가운데 값 기준 기대 금리
      return `<tr><th scope="row">${short(r.date)}</th>${cells}<td class="fw-exp">${exp.toFixed(2)}%</td></tr>`;
    }).join("");
    return `<div class="fw-scroll"><table class="fw-t"><thead><tr><th class="fw-c0">회의일</th>${head}<th class="fw-exp">기대<br>금리</th></tr></thead><tbody>${body}</tbody></table></div>`;
  }

  function card() {
    const j = st.d;
    if (!j) return "";
    const cmp = j.compare && j.compare[st.cmp];
    const btn = `<span class="mx-mini" role="group" aria-label="비교 기준">${[["prev", "전일 대비"], ["week", "1주 전 대비"]].filter(([k]) => j.compare && j.compare[k]).map(([k, t]) => `<button type="button" data-fwcmp="${k}" aria-pressed="${st.cmp === k}">${t}</button>`).join("")}</span>`;
    const r0 = j.rows[0], hike = Object.entries(r0.probs).filter(([k]) => +k > 0).reduce((a, [, v]) => a + v, 0), cut = Object.entries(r0.probs).filter(([k]) => +k < 0).reduce((a, [, v]) => a + v, 0);
    const lead = hike >= cut ? `인상 ${hike.toFixed(1)}%` : `인하 ${cut.toFixed(1)}%`;
    return `<div class="card fw-card" id="fwCard">
      <div class="fw-h"><div><h4>FOMC 회의별 금리 확률 <span class="muted">(CME FedWatch 방식)</span></h4>
        <div class="fw-sub">선물 ${md(j.asof)} 종가 · 비교 ${cmp ? md(cmp.date) : "–"} · 현재 목표 구간 ${bp(j.range[0])}-${bp(j.range[1])}bp · EFFR ${j.effr.rate.toFixed(2)}%</div></div>
        <div class="fw-big"><span>다음 회의 ${mon(r0.date, j.asof)}</span><b>${lead}</b></div></div>
      ${btn}
      ${table(j)}
      <p class="fw-line"><b>한줄평</b> ${esc(j.headline)}${st.cmp === "week" ? " (한줄평은 늘 전일 대비입니다)" : ""}</p>
      <p class="foot-note">큰 숫자는 그 회의가 끝난 뒤 정책금리가 각 구간에 있을 확률이고, 괄호는 ${st.cmp === "week" ? "1주(5거래일) 전" : "하루 전"}보다 몇 %p 바뀌었는지입니다. 빨간 칸은 확률이 늘어난 구간, 파란 칸은 줄어든 구간입니다. 굵은 테두리 열이 지금 구간(동결)이고, 그 왼쪽은 인하, 오른쪽은 인상입니다. 기대 금리는 확률로 가중한 구간 가운데 값입니다.
      CME 사이트는 자동으로 읽을 수 없어서, 30일 연방기금 선물 가격(야후)과 뉴욕 연준 실효금리로 CME와 같은 방식을 직접 계산합니다. 그래서 CME 화면과 1~3%p 어긋날 수 있습니다. 회의가 몰린 먼 달은 거래가 적어 값이 몇 달씩 같게 나오기도 합니다.</p>
    </div>`;
  }

  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-fwcmp]");
    if (!b) return;
    st.cmp = b.dataset.fwcmp;
    try { localStorage.setItem("fw-cmp", st.cmp); } catch (er) {}
    const box = document.getElementById("fwCard");
    if (box) box.outerHTML = card();
  });

  window.__fw = { card };
})();
