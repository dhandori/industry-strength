/* AI 시장 탭 공통 그래프 (2026-12-22 사용자 요청: 추세와 자세한 숫자를 동시에, 작은 회사도 보이게, 그래프마다 무슨 뜻인지)
   ai.js·infra.js·chips.js 가 같이 쓴다. 그래프 모양은 두 가지뿐이다.
   1) fig    = 막대(또는 선) + 바로 아래 같은 칸에 줄 맞춘 숫자. 추세와 값을 한눈에 본다.
   2) panels = 회사마다 칸 하나. 세로 눈금을 칸마다 따로 둬서 몫이 2%인 회사도 오르내림이 보인다.
   그래프 위에는 how(보는 법), 아래에는 read(지금 / 의미)를 붙인다. */
(() => {
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const tip = (t) => (t ? ` data-tip="${esc(t)}"` : "");
  const how = (t) => `<p class="av-how"><b>보는 법</b>${t}</p>`;
  const read = (now, mean) => `<div class="av-read">${now ? `<p><b>지금</b><span>${now}</span></p>` : ""}${mean ? `<p><b>의미</b><span>${mean}</span></p>` : ""}</div>`;
  const chg = (v, unit = "%p", d = 1) => {
    if (v == null || !isFinite(v)) return "";
    if (Math.abs(v) < 0.5 * 10 ** -d) return `<span class="av-c">변화 없음</span>`;
    return `<b class="av-c ${v > 0 ? "up" : "down"}">${v > 0 ? "▲" : "▼"}${Math.abs(v).toFixed(d)}${unit}</b>`;
  };
  // 이 폭에 숫자가 겹치지 않고 들어가는 칸 수
  const LEFT = (W) => (W < 520 ? 78 : 94);
  const fit = (W, cell = 44, max = 12) => Math.max(3, Math.min(max, Math.floor((W - LEFT(W) - 2) / (W < 520 ? Math.min(cell, 42) : cell + 6))));

  /* fig({ W, cols:[{ label, sub, faded, tip }], bars:[{ name, color, vals }], totals:[글자], inside:"share",
           lines:[{ name, color, vals }], ref:{ v, name }(기준선), ymax, strip:{ name, color, vals, fmt }, rows:[{ name, color, vals:[글자], bold, cls:[…] }], H, aria }) */
  function fig(o) {
    const { W, cols } = o, n = cols.length, L = LEFT(W), cw = (W - L - 2) / n, X = (i) => L + cw * (i + 0.5);
    const bars = o.bars || [], lines = o.lines || [], T = 20;
    const plot = bars.length || lines.length ? o.H || Math.round(Math.max(130, Math.min(200, W * 0.28))) : 0;
    const sums = cols.map((_, i) => bars.reduce((s, b) => s + (b.vals[i] || 0), 0));
    const ymax = o.ymax || Math.max(...sums, ...lines.flatMap((l) => l.vals.filter((v) => v != null)), 1e-9) * 1.02;
    const y0 = T + plot, Y = (v) => T + (1 - v / ymax) * plot;
    let g = "", y = y0;
    if (plot) {
      for (const f of lines.length ? [0, 0.5, 1] : [0]) {
        g += `<line x1="${L}" x2="${W}" y1="${Y(ymax * f)}" y2="${Y(ymax * f)}" class="ai-grid"${f ? "" : ' style="stroke:var(--ink-2);stroke-opacity:.5"'}/>`;
        if (lines.length) g += `<text x="${L - 8}" y="${Y(ymax * f) + 4}" text-anchor="end" class="ai-tk">${Math.round(ymax * f)}${o.unit || ""}</text>`;
      }
      // 기준선 하나: 막대 위에 점을 찍지 않고 가는 선만 긋고, 값은 왼쪽 빈칸에 적는다
      if (o.ref) g += `<text x="${L - 8}" y="${Y(o.ref.v) + 4}" text-anchor="end" class="ai-tk">${esc(o.ref.name)}</text>`;
      const bw = Math.min(46, cw * 0.74);
      cols.forEach((c, i) => {
        let acc = 0;
        const segs = bars.filter((b) => b.vals[i] > 0);
        segs.forEach((b, k) => {
          const v = b.vals[i], top = Y(acc + v), h = Math.max(0.8, Y(acc) - top - (k < segs.length - 1 ? 1.5 : 0)), yy = Y(acc) - h;
          g += `<rect x="${(X(i) - bw / 2).toFixed(1)}" y="${yy.toFixed(1)}" width="${bw.toFixed(1)}" height="${h.toFixed(1)}" rx="${k === segs.length - 1 ? 3 : 0}" fill="${b.color}"${c.faded ? ' opacity=".45"' : ""}/>`;
          const sh = sums[i] ? v / sums[i] * 100 : 0;
          if (o.inside === "share" && h >= 17 && bw >= 26 && segs.length > 1 && !b.quiet) g += `<text x="${X(i).toFixed(1)}" y="${(yy + h / 2 + 4).toFixed(1)}" text-anchor="middle" class="av-in">${Math.round(sh)}%</text>`;
          acc += v;
        });
        if (o.totals && o.totals[i]) g += `<text x="${X(i).toFixed(1)}" y="${(Y(acc) - 6).toFixed(1)}" text-anchor="middle" class="av-tot${i === n - 1 ? " last" : ""}">${esc(o.totals[i])}</text>`;
      });
      if (o.ref) g += `<line x1="${L}" x2="${W}" y1="${Y(o.ref.v)}" y2="${Y(o.ref.v)}" stroke="var(--ink-2)" stroke-width="1.4"/>`;
      for (const l of lines) {
        const p = l.vals.map((v, i) => (v == null ? null : [X(i), Y(v)])).filter(Boolean);
        if (p.length > 1) g += `<polyline fill="none" stroke="${l.color}" stroke-width="2.4" stroke-linejoin="round" points="${p.map((q) => q.map((z) => z.toFixed(1)).join(",")).join(" ")}"/>`;
        p.forEach((q, k) => { g += `<circle cx="${q[0].toFixed(1)}" cy="${q[1].toFixed(1)}" r="${k === p.length - 1 ? 5 : 3.2}" fill="${l.color}" stroke="var(--surface)" stroke-width="1.5"/>`; });
      }
    }
    // 칸 이름(달·주·분기), 해가 바뀌는 칸 아래에 연도
    const hasSub = cols.some((c) => c.sub);
    cols.forEach((c, i) => {
      g += `<text x="${X(i).toFixed(1)}" y="${y + 16}" text-anchor="middle" class="ai-tk${i === n - 1 ? " av-now" : ""}">${esc(c.label)}</text>`;
      if (c.sub) g += `<text x="${X(i).toFixed(1)}" y="${y + 30}" text-anchor="middle" class="ai-tk">${esc(c.sub)}</text>`;
    });
    y += hasSub ? 38 : 24;
    // 얇은 선 띠: 성장률처럼 막대와 단위가 다른 값은 겹치지 않고 따로 그린다
    if (o.strip) {
      const s = o.strip, v = s.vals.filter((x) => x != null), hi = Math.max(...v, 0), lo = Math.min(...v, 0), h = 40, yy = (x) => y + 8 + (1 - (x - lo) / (hi - lo || 1)) * h;
      g += `<text x="0" y="${y + 24}" class="av-rl">${esc(s.name)}</text><line x1="${L}" x2="${W}" y1="${yy(0)}" y2="${yy(0)}" class="ai-grid"/>`;
      const p = s.vals.map((x, i) => (x == null ? null : [X(i), yy(x)])).filter(Boolean);
      if (p.length > 1) g += `<polyline fill="none" stroke="${s.color}" stroke-width="2.2" stroke-linejoin="round" points="${p.map((q) => q.map((z) => z.toFixed(1)).join(",")).join(" ")}"/>`;
      p.forEach((q) => { g += `<circle cx="${q[0].toFixed(1)}" cy="${q[1].toFixed(1)}" r="3" fill="${s.color}"/>`; });
      y += h + 14;
    }
    const RH = 25;
    for (const r of o.rows || []) {
      g += `<line x1="0" x2="${W}" y1="${y}" y2="${y}" class="ai-grid"/>`;
      if (r.color) g += `<rect x="0" y="${y + 8}" width="9" height="9" rx="2" fill="${r.color}"/>`;
      g += `<text x="${r.color ? 14 : 0}" y="${y + 17}" class="av-rl${r.bold ? " b" : ""}">${esc(r.name)}</text>`;
      r.vals.forEach((v, i) => { g += `<text x="${X(i).toFixed(1)}" y="${y + 17}" text-anchor="middle" class="av-n${r.bold || i === n - 1 ? " b" : ""} ${(r.cls && r.cls[i]) || ""}">${esc(v ?? "–")}</text>`; });
      y += RH;
    }
    cols.forEach((c, i) => { if (c.tip) g += `<rect class="cp-hov" x="${(X(i) - cw / 2).toFixed(1)}" y="0" width="${cw.toFixed(1)}" height="${y}"${tip(c.tip)}/>`; });
    return `<svg width="${W}" height="${y + 2}" viewBox="0 0 ${W} ${y + 2}" class="ai-svg" data-axfix="1" role="img" aria-label="${esc(o.aria || "")}">${g}</svg>`;
  }

  /* panels(W, [{ name, tag, color, xs:[날짜], vals:[수|null], fmt, lines:[글자] }], { xl }) */
  const nice = (v) => { const p = 10 ** Math.floor(Math.log10(v || 1)); return [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].map((k) => k * p).find((k) => v <= k + 1e-9); };
  function panels(W, list, o = {}) {
    const nc = W < 520 ? 2 : W < 900 ? Math.min(4, list.length % 3 === 0 ? 3 : 4) : Math.min(4, list.length), gap = 8, pw = Math.floor((W - gap * (nc - 1)) / nc), w = pw - 22, H = 92;
    const one = (s) => {
      const n = s.vals.length, has = s.vals.filter((v) => v != null), top = nice(Math.max(...has, 0.1)), f = s.fmt || ((v) => v.toFixed(1) + "%");
      const l = 2, r = 6, t = 14, b = 18, X = (i) => l + (n < 2 ? 0.5 : i / (n - 1)) * (w - l - r), Y = (v) => t + (1 - v / top) * (H - t - b);
      let g = `<line x1="0" x2="${w}" y1="${Y(top)}" y2="${Y(top)}" class="ai-grid"/><text x="0" y="${Y(top) - 3}" class="ai-tk">${f(top).replace(/\.0(?=\D|$)/, "")}</text><line x1="0" x2="${w}" y1="${Y(0)}" y2="${Y(0)}" class="ai-grid" style="stroke:var(--ink-2);stroke-opacity:.5"/>`;
      let seg = []; const flush = () => { if (seg.length > 1) g += `<polygon points="${seg[0][0]},${Y(0)} ${seg.map((q) => q.join(",")).join(" ")} ${seg.at(-1)[0]},${Y(0)}" fill="${s.color}" opacity=".13"/><polyline points="${seg.map((q) => q.join(",")).join(" ")}" fill="none" stroke="${s.color}" stroke-width="2.2" stroke-linejoin="round"/>`; else if (seg.length) g += `<circle cx="${seg[0][0]}" cy="${seg[0][1]}" r="2" fill="${s.color}"/>`; seg = []; };
      s.vals.forEach((v, i) => { if (v == null) flush(); else seg.push([+X(i).toFixed(1), +Y(v).toFixed(1)]); }); flush();
      const li = s.vals.reduce((m, v, i) => (v == null ? m : i), -1);
      if (li >= 0) g += `<circle cx="${X(li)}" cy="${Y(s.vals[li])}" r="4" fill="${s.color}" stroke="var(--surface-2)" stroke-width="1.5"/>`;
      g += `<text x="0" y="${H - 4}" class="ai-tk">${esc(o.xl(s.xs[0]))}</text><text x="${w}" y="${H - 4}" text-anchor="end" class="ai-tk">${esc(o.xl(s.xs[n - 1]))}</text>`;
      const bw = (w - l - r) / Math.max(1, n - 1);
      s.vals.forEach((v, i) => { g += `<rect x="${(X(i) - bw / 2).toFixed(1)}" y="0" width="${bw.toFixed(1)}" height="${H}" fill="transparent"${tip(`${o.xl(s.xs[i])} · ${s.name} ${v == null ? o.miss || "자료 없음" : f(v)}`)}/>`; });
      return `<div class="av-p" style="--c:${s.color}"${s.aco ? ` data-aco="${esc(s.aco)}" role="button" tabindex="0"` : ""}><div class="av-ph"><i></i><b>${esc(s.name)}</b>${s.tag || ""}</div><div class="av-pv">${li >= 0 && li === n - 1 ? f(s.vals[li]) : o.miss || "–"}</div><svg width="${w}" height="${H}" viewBox="0 0 ${w} ${H}" class="ai-svg" data-axfix="1" role="img" aria-label="${esc(s.name)} 추이">${g}</svg>${(s.lines || []).map((x) => `<small>${x}</small>`).join("")}</div>`;
    };
    return `<div class="av-ps" style="grid-template-columns:repeat(${nc},minmax(0,1fr))">${list.map(one).join("")}</div>`;
  }
  /* 기준일 줄: 그래프 바로 위 같은 자리에 '언제 자료인지'와 '언제 받아 왔는지'를 적는다(2026-12-22 사용자 요청) */
  const day = (x) => String(x || "").slice(0, 10).replace(/-/g, ".");                       // 2026-12-18 → 2026.12.18
  const wk = (x) => `${day(x)}~${new Date(Date.parse(x) + 6 * 864e5).toISOString().slice(5, 10).replace("-", ".")}`;   // 월요일 → 월~일
  const qtr = (q) => `${q.slice(0, 4)}년 ${q.slice(-1)}분기(${q.slice(-1) * 3 - 2}~${q.slice(-1) * 3}월)`;
  function asof(id, basis, got, src) {
    const el = document.getElementById(id); if (!el || !basis) return;
    if (el.previousElementSibling && el.previousElementSibling.classList.contains("av-asof")) el.previousElementSibling.remove();
    el.insertAdjacentHTML("beforebegin", `<p class="av-asof"><b>자료 기준 ${basis}</b><span>${[got ? `${day(got)}${String(got).slice(10, 16)} KST 수집` : "", src ? `출처 ${src}` : ""].filter(Boolean).join(" · ")}</span></p>`);
  }
  window.__aiviz = { fig, fit, panels, how, read, chg, asof, day, wk, qtr };
})();
