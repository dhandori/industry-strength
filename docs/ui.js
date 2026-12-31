/* 화면 공통 도우미 (2026-10-28 추가) — 모든 탭에 같이 쓴다. 다른 탭 코드는 건드리지 않는다.
   - 탭 안 바로가기: 지금 보이는 탭의 카드 제목을 모아 위쪽(머리 아래)에 칩으로. 누르면 그 카드로, 읽는 중인 카드는 진하게.
   - 휴대폰: 아래로 내리면 머리(제목·탭)를 접고 바로가기 칩만 남긴다. 위로 올리면 다시 보인다.
   - 맨 위로 단추. */
(() => {
  const top = document.querySelector("header.top");
  if (!top) return;
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const nav = document.createElement("nav");
  nav.className = "sec-nav";
  nav.setAttribute("aria-label", "이 탭 안에서 바로가기");
  nav.hidden = true;
  top.appendChild(nav);
  const up = document.createElement("button");
  up.className = "to-top"; up.type = "button"; up.hidden = true;
  up.setAttribute("aria-label", "맨 위로"); up.textContent = "↑";
  document.body.appendChild(up);
  up.addEventListener("click", () => scrollTo({ top: 0, behavior: "smooth" }));

  // 카드 제목(h2)과 매크로 탭의 나라·묶음 제목
  const SEL = "section.card > .card-head h2, .mx-market-h h2, .mx-group-h h3";
  const mainNow = () => [...document.querySelectorAll("main")].find((m) => !m.hidden);
  const label = (h) => { const c = h.cloneNode(true); c.querySelectorAll(".sub, button, .help, select, input").forEach((x) => x.remove()); return c.textContent.replace(/\s+/g, " ").trim(); };
  let items = [], active = -1;

  // ---------- 탭 안내와 메뉴 묶음 (2026-11-18 사용자 요청: '메뉴가 많은데 처음 보는 사람도 분류 이유를 알게')
  // 탭마다 맨 위에 '이 탭은 무엇을 보고, 카드를 왜 이렇게 나눴는지' 안내 상자를 두고, 칩 줄에는 묶음 이름을 붙인다.
  // cards 는 카드 제목(h2, 부제 뺀 글자)의 앞부분. 어느 묶음에도 없는 카드는 rest:true 묶음으로 간다.
  // 카드 제목을 바꾸면 여기도 같이 바꾼다. 화면 순서도 이 묶음 순서와 같게 맞춰 두었다(index.html·ai.css).
  const TAB_GUIDE = {
    viewStrength: { intro: "지금 어떤 <b>산업</b>이 시장을 이끌고 있는지 순위로 확인합니다. 오늘 나온 신호부터 훑고, 시장 체력, 주도 산업, 순위 변화, 종목 순으로 내려가며 보시면 됩니다.",
      groups: [
        { no: "①", name: "오늘", why: "오늘 새로 나온 신호와 업종별 등락부터 확인합니다.", cards: ["오늘의 신호", "섹터 워치"] },
        { no: "②", name: "시장 체력", why: "일부 산업만 오르는 장인지, 여러 산업이 같이 오르는 장인지 확인합니다. 같이 오르는 장일수록 새로 산 종목이 수익을 내기 쉽습니다.", cards: ["강세 산업 비율", "대분류별 강도", "상승 추세 종목 비중"] },
        { no: "③", name: "주도 산업", why: "세부 산업을 강한 순서로 줄 세웠습니다. 순위가 높을수록 지금 시장을 이끄는 산업입니다.", cards: ["세부 산업 순위"] },
        { no: "④", name: "순위 변화", why: "주도 산업이 언제부터 치고 올라왔고 언제 꺾였는지 확인합니다. 산업 흐름은 5~200일, 순위 흐름은 최근 40거래일, 월별 순위표는 24개월 치입니다.", cards: ["산업 흐름", "순위 흐름", "월별 순위표"] },
        { no: "⑤", name: "종목", why: "강한 산업을 골랐다면 그 안에서 살 만한 종목을 찾습니다.", cards: ["업종 탐색", "RS 강한 종목", "외국인·기관 보유 변화"] },
      ], foot: "계산 방법과 용어는 맨 아래 <b>읽는 법</b>에 정리해 뒀습니다." },
    viewHighs: { intro: "<b>52주 신고가</b>를 낸 종목을 날짜별, 업종별로 모았습니다. 산업 강도 탭이 강한 산업을 찾는 곳이라면, 여기서는 실제로 신고가를 뚫은 종목을 찾습니다.",
      groups: [
        { no: "①", name: "시장 전체", why: "신고가 종목이 늘어나면 여러 종목이 함께 오르는 강한 장으로 봅니다.", cards: ["신고가 종목 수 추이"] },
        { no: "②", name: "업종", why: "요즘 신고가가 어느 업종에서 많이 나오는지 확인합니다.", cards: ["최근 신고가가 자주 나온 업종", "업종별 신고가 달력"] },
        { no: "③", name: "종목 명단", why: "그날 신고가를 낸 종목과, 신고가를 자주 내는 종목을 찾아볼 수 있습니다.", cards: ["날짜별 신고가 종목", "신고가가 자주 나온 종목"] },
      ], foot: "업종 분류는 산업 강도 탭과 기준이 다르며, 자세한 내용은 맨 아래 <b>기준</b>에 있습니다." },
    viewMacro: { noBands: true, noFold: true, groups: [
        { no: "", name: "경기", why: "물가, 고용, 금리로 경기가 어떤 상태인지 확인합니다.", cards: ["경기", "고통지수", "물가", "고용", "금리 (미국"] },
        { no: "", name: "시장 지표", why: "신용, 변동성, 투자 심리 지표로 시장이 얼마나 긴장해 있는지 확인합니다.", cards: ["미국 시장 지표", "한국 시장 지표", "일본 시장 지표", "한국 공포탐욕", "신용", "금리·환율", "주가", "변동성", "투자 심리"] },
        { no: "", name: "외국인 매매", why: "외국인이 일본 주식을 사고 있는지 팔고 있는지 매주 확인합니다.", cards: ["외국인 매매"] },
        { no: "", name: "빚투", why: "투자자들이 빚을 내서 주식을 얼마나 샀는지 봅니다. 과열이나 급락 위험을 판단할 때 씁니다.", cards: ["빚투"] },
      ], intro: "지금 시장이 <b>얼마나 위험한지</b> 점검합니다. 맨 위 종합 위험도를 먼저 보고, 왜 그렇게 나왔는지는 아래 경기, 시장 지표, 빚투에서 확인하시면 됩니다. 주식 비중을 얼마나 공격적으로 가져갈지 정할 때 참고합니다.",
      introJP: "지금 일본 시장이 <b>얼마나 위험한지</b> 점검합니다. 맨 위 종합 위험도를 먼저 보고, 왜 그렇게 나왔는지는 아래 금리, 환율, 주가 지표에서 확인하시면 됩니다. 외국인이 일본 주식을 사고 있는지는 맨 아래에서 볼 수 있습니다." },
    viewAi: { board: true, intro: "AI 투자 아이디어가 맞는지 <b>숫자로 확인</b>합니다. AI 회사 매출이 늘고 있는지, 어느 회사가 앞서는지, 그 돈이 설비투자로 이어지는지 차례로 봅니다.",
      groups: [
        { no: "①", name: "AI 매출", why: "AI 회사들의 매출이 계속 늘고 있는지 확인합니다. 새 보도가 나올 때만 갱신됩니다.", cards: ["전체 ARR", "실제로 번 돈"] },
        { no: "②", name: "점유율 경쟁", why: "어느 회사가 앞서고 있는지 점유율로 확인합니다. 매주 갱신되기 때문에 경쟁 구도가 바뀌면 매출보다 먼저 드러납니다.", cards: ["기업은 어느 회사", "개발자는 어느 회사", "AI 지출은", "싼 모델로", "어떤 모델이"] },
        { no: "③", name: "설비투자와 반도체", why: "AI 회사들이 벌거나 빌린 돈을 데이터센터와 칩에 얼마나 쓰는지 확인합니다. 반도체주와 전력주 실적으로 이어지는 부분입니다.", cards: ["빅테크 투자는", "GPU는 모자란가", "반도체 가격은"] },
        { no: "④", name: "바이오", why: "AI와는 따로 보는 자료입니다. 중국에서 신약 실험에 쓰는 원숭이 값이 오르는지 매달 확인합니다. 조인과 이눠쓰처럼 제약사의 동물실험을 맡아 하는 CRO 실적으로 이어집니다.", cards: ["실험용 원숭이"] },
        { no: "⑤", name: "참고", why: "자료 출처와 용어 풀이를 모았습니다.", cards: ["출처와 갱신 주기", "용어 풀이"] },
      ] },
    viewEtf: { intro: "테마 ETF와 섹터 ETF의 수익률을 나란히 놓고 <b>요즘 어느 테마가 강하고 어느 테마가 약한지</b> 비교합니다.", foot: "ETF를 누르면 3년 그래프와 구성 종목이 펼쳐지고, 구성 종목을 누르면 종목 상세 창이 열립니다." },
    viewPairs: { intro: "두 종목의 주가 비율로 <b>둘 중 무엇이 더 강한지</b> 비교합니다. 시장 전체가 오르내린 영향은 빠지고 상대적인 강도만 남습니다.",
      groups: [
        { no: "①", name: "오늘", why: "오늘 신호가 나온 페어부터 확인합니다.", cards: ["오늘 눈여겨볼 페어"] },
        { no: "②", name: "주제별", why: "비슷한 주제의 페어끼리 묶었습니다.", cards: [], rest: true },
      ] },
    viewPositioning: { noFold: true, intro: "주가만 봐서는 알 수 없는 투자자별 포지션, 즉 <b>누가 얼마나 사 뒀는지</b>를 확인합니다. 글과 판정은 매주 수요일에 새로 쓰고, S&amp;P500 종가는 매 거래일 바뀝니다." },
  };
  const cardIn = (g, t) => g.cards.some((c) => t === c || t.startsWith(c));
  function groupIndex(cfg, t) {
    const i = cfg.groups.findIndex((g) => cardIn(g, t));
    return i >= 0 ? i : cfg.groups.findIndex((g) => g.rest);
  }
  function guideBox(m, cfg, list) {
    let box = m.querySelector(":scope > .tab-guide");
    if (!cfg || cfg.board) { box?.remove(); return; }   // AI 탭은 ai.js 의 '한눈에' 판이 안내를 맡는다
    if (!box) {
      box = document.createElement("section");
      box.className = "tab-guide";
      box.addEventListener("click", () => box.classList.toggle("open"));   // 휴대폰에서는 두 줄만 보이고 누르면 편다
      const anchor = m.querySelector(":scope > .ai-meta, :scope > .mx-meta, :scope > .pr-meta, :scope > .hx-meta");
      const first = m.querySelector(":scope > section.card, :scope > div.two-col");
      if (m.id === "viewStrength" || m.id === "viewHighs") (first ? m.insertBefore(box, first) : m.appendChild(box));
      else if (anchor) anchor.after(box);
      else m.prepend(box);
    }
    // 목차(2026-12-13 사용자 요청): 묶음마다 이 탭에 실제로 있는 카드 이름을 나열하고, 누르면 그 카드로 간다
    const toc = cfg.groups && list && list.length ? `<div class="tg-toc">${cfg.groups.map((g, gi) => {
      const cs = list.map((x, i) => ({ x, i })).filter((o) => o.x.g === gi);
      return cs.length ? `<div class="tg-row"><b>${g.no ? g.no + " " : ""}${esc(g.name)}</b>${cs.map((o) => `<button type="button" class="tg-card" data-i="${o.i}">${esc(o.x.t)}</button>`).join("")}</div>` : "";
    }).join("")}</div>` : "";
    const html = `<p><b>📖 이 탭에서는</b> ${(cfg.introJP && window.__isMarket && window.__isMarket() === "JP" && cfg.introJP) || cfg.intro}${cfg.foot ? ` ${cfg.foot}` : ""}</p>${toc}`;
    if (box._h !== html) {
      box._h = html; box.innerHTML = html;
      box.querySelectorAll(".tg-card").forEach((b) => b.addEventListener("click", (e) => { e.stopPropagation(); go(+b.dataset.i); }));
    }
  }
  // 읽는 법 접기(2026-11-18 가시성 정비): 카드 바로 아래 붙은 회색 설명(p.foot-note)을 카드 끝 '읽는 법 ▸' 하나로 모은다.
  // 화면 코드는 id 로 설명을 채우므로 옮겨도 그대로 갱신된다. 매크로(2026-11-11 사용자: 모두 펼쳐 보이게)와 포지셔닝은 제외.
  function notes(m, cfg) {
    if (!cfg || cfg.noFold) return;
    m.querySelectorAll("section.card").forEach((sec) => {
      if (sec.classList.contains("guide")) return;
      const ps = [...sec.querySelectorAll(":scope > p.foot-note")];
      if (!ps.length) return;
      let d = sec.querySelector(":scope > details.nf");
      if (!d) { d = document.createElement("details"); d.className = "nf"; d.innerHTML = "<summary>읽는 법 · 자세한 설명</summary>"; sec.appendChild(d); }
      ps.forEach((x) => d.appendChild(x));
      if (d !== sec.lastElementChild) sec.appendChild(d);
    });
  }
  // 긴 카드 줄이기(휴대폰): 1,900px 넘는 카드는 앞부분만 보이고 '전체 보기'로 편다. 편 카드는 그대로 둔다.
  function clips(m, cfg) {
    const small = innerWidth < 640;
    m.querySelectorAll("section.card").forEach((sec) => {
      const skip = sec.dataset.clipOpen || sec.classList.contains("cf-shut") || !cfg || cfg.noFold || cfg.board;
      const want = !skip && small && sec.scrollHeight > 1900;
      sec.classList.toggle("clipped", want);
      let b = sec.querySelector(":scope > .clip-more");
      if (want && !b) {
        b = document.createElement("button"); b.type = "button"; b.className = "clip-more"; b.textContent = "전체 보기 ▾";
        b.addEventListener("click", () => { sec.dataset.clipOpen = "1"; sec.classList.toggle("clipped", false); b.hidden = true; });
        sec.appendChild(b);
      }
      // 값이 바뀔 때만 건드린다. 같은 값이라도 다시 넣으면 아래 감시자가 변화로 보고 build 를 또 불러,
      // 0.25초마다 바로가기 줄을 다시 그리며 깜박이던 고리가 생겼다(2026-11-30, 휴대폰에서 미국 탭).
      if (b && b.hidden !== !want) b.hidden = !want;
    });
  }
  // 묶음 띠: 묶음의 첫 카드 바로 위에 '① 이름 — 이유' 한 줄. 카드가 다른 그릇(격자 order)에 있어도 그 카드의 order 를 따라간다.
  function bands(m, cfg) {
    const want = new Map();
    if (cfg && cfg.groups && !cfg.noBands) for (const x of items) if (x.g >= 0 && !want.has(x.g)) want.set(x.g, x.el);
    m.querySelectorAll(".grp-band").forEach((b) => { if (want.get(+b.dataset.g) !== b.nextElementSibling) b.remove(); });
    for (const [gi, el] of want) {
      if (el.previousElementSibling?.classList.contains("grp-band")) continue;
      const g = cfg.groups[gi], b = document.createElement("div");
      b.className = "grp-band"; b.dataset.g = gi;
      b.innerHTML = `<b>${g.no} ${esc(g.name)}</b><span>${g.why}</span>`;
      const o = getComputedStyle(el).order; if (o && o !== "0") b.style.order = o;
      el.before(b);
    }
    items.forEach((x) => { const b = x.el.previousElementSibling; x.band = b && b.classList.contains("grp-band") ? b : null; });
  }


  function setHeaderVar() {
    document.documentElement.style.setProperty("--hdr-h", top.offsetHeight + "px");
    document.documentElement.style.setProperty("--nav-h", (nav.hidden ? 0 : nav.offsetHeight) + "px");
  }
  function build() {
    const m = mainNow();
    const seen = new Set();
    items = m ? [...m.querySelectorAll(SEL)].filter((h) => h.offsetParent && label(h)).map((h) => {
      const el = h.closest(".mx-group-h") || h.closest("section") || h;
      return { el, t: label(h).replace(/^[\u{1F1E6}-\u{1F1FF}]{2}\s*/u, "") };
    }).filter((x) => !seen.has(x.el) && seen.add(x.el))
      // 매크로 탭은 CSS order 로 화면 순서가 코드 순서와 다르다 → 화면 위치 순으로
      .sort((a, b) => a.el.getBoundingClientRect().top - b.el.getBoundingClientRect().top) : [];
    const cfg = m ? TAB_GUIDE[m.id] : null;
    if (cfg && cfg.groups) {
      items.forEach((x, i) => { x.g = groupIndex(cfg, x.t); x.o = i; });
      items.sort((a, b) => (a.g < 0 ? 99 : a.g) - (b.g < 0 ? 99 : b.g) || a.o - b.o);
    }
    if (m) { guideBox(m, cfg, items); bands(m, cfg); notes(m, cfg); clips(m, cfg); }
    nav.hidden = items.length < 3;
    if (!nav.hidden) {
      // 끝에 '모두 펼치기/모두 접기': 지금 탭의 접을 수 있는 카드를 한 번에(2026-11-13)
      const foldable = [...m.querySelectorAll("section.card")].filter((s) => s.querySelector(":scope > .card-head > .cf-btn"));
      const anyShut = foldable.some((s) => s.classList.contains("cf-shut"));
      const gs = cfg && cfg.groups;
      nav.classList.toggle("grouped", !!gs);
      nav.innerHTML = (gs ? gs.map((g, gi) => items.some((x) => x.g === gi) ? `<button type="button" data-g="${gi}" title="${esc(g.why.replace(/<[^>]+>/g, ""))}">${g.no ? g.no + " " : ""}${esc(g.name)}</button>` : "").join("")
        : items.map((x, i) => `<button type="button" data-i="${i}">${esc(x.t)}</button>`).join(""))
        + (foldable.length > 1 ? `<button type="button" class="sn-all">${anyShut ? "모두 펼치기 ▾" : "모두 접기 ▴"}</button>` : "");
      nav.querySelector(".sn-all")?.addEventListener("click", () => { foldable.forEach((s) => setShut(s, !anyShut)); build(); });
      nav.querySelectorAll("button[data-i]").forEach((b) => b.addEventListener("click", () => go(+b.dataset.i)));
      nav.querySelectorAll("button[data-g]").forEach((b) => b.addEventListener("click", () => goGroup(+b.dataset.g)));
    }
    active = -1;
    setHeaderVar();
    spy();
  }
  function goGroup(gi) { const i = items.findIndex((x) => x.g === gi); if (i >= 0) go(i); }
  window.__secnav = { goGroup: (gi) => goGroup(gi) };
  function go(i) {
    const x = items[i];
    if (!x) return;
    // 접힌 카드로 가면 펼쳐서 보여 준다
    if (x.el.classList?.contains("cf-shut")) setShut(x.el, false);
    // 휴대폰에서 아래로 갈 땐 머리가 접히므로 칩 줄 높이만큼만 띄운다
    const r = (x.band || x.el).getBoundingClientRect(), down = r.top > 0;
    const small = innerWidth < 640;
    const off = (small && down ? nav.offsetHeight : top.offsetHeight) + 10;
    if (small) top.classList.toggle("folded", down);
    hold = Date.now() + 900;
    mark(i);
    scrollTo({ top: scrollY + r.top - off, behavior: "smooth" });
  }
  // 읽는 중인 카드: 머리 아래 선을 지난 마지막 카드
  let hold = 0;
  function spy() {
    if (nav.hidden || Date.now() < hold) return;
    const line = top.getBoundingClientRect().bottom + 24;
    let k = 0, best = -Infinity;
    items.forEach((x, i) => { const t = x.el.getBoundingClientRect().top; if (t <= line && t > best) { best = t; k = i; } });
    mark(k);
  }
  function mark(k) {
    if (k === active) return;
    active = k;
    const grouped = nav.classList.contains("grouped"), want = grouped ? String(items[k]?.g) : String(k);
    let on = null;
    nav.querySelectorAll(grouped ? "button[data-g]" : "button[data-i]").forEach((b) => { const hit = (grouped ? b.dataset.g : b.dataset.i) === want; b.classList.toggle("on", hit); if (hit) on = b; });
    if (on) nav.scrollTo({ left: on.offsetLeft - nav.clientWidth / 2 + on.offsetWidth / 2, behavior: "smooth" });
  }


  // 휴대폰: 내리면 머리 접기(바로가기 칩만), 올리면 펴기
  let lastY = scrollY, ticking = false;
  function onScroll() {
    const y = scrollY;
    const small = innerWidth < 640;
    if (Date.now() < hold) { lastY = y; ticking = false; return; }
    const fold = small && !nav.hidden && y > 160 && y > lastY + 4;
    const unfold = !small || y < 160 || y < lastY - 8;
    if (fold) top.classList.add("folded");
    else if (unfold) top.classList.remove("folded");
    lastY = y;
    up.hidden = y < 1400;
    spy();
    ticking = false;
  }
  addEventListener("scroll", () => { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } }, { passive: true });
  addEventListener("resize", () => { setHeaderVar(); top.classList.remove("folded"); });

  // ---------- 카드 접기·펼치기 (2026-11-07): 제목 줄이 있는 카드마다 오른쪽 위에 단추. 처음 상태는 data-fold="closed"면 접힘,
  // 그 외엔 펼침. 사용자가 바꾼 건 기억한다(제목 글자로 구분). 매크로 탭 지표 카드는 접지 않는다(2026-11-11 사용자: 모두 펼쳐 보이게).
  let fmem = {};
  try { fmem = JSON.parse(localStorage.getItem("cfold") || "{}") || {}; } catch (e) {}
  // 기억 열쇠는 '탭 id:제목'(2026-11-13: 다른 탭의 같은 제목과 섞이지 않게). 예전 제목만 쓴 기억도 읽는다.
  const fkey = (sec) => { const h = sec.querySelector(":scope > .card-head h2, :scope > .card-head summary h2"); return h ? (sec.closest("main")?.id || "") + ":" + label(h) : ""; };
  const fget = (k) => k in fmem ? fmem[k] : fmem[k.slice(k.indexOf(":") + 1)];
  const fsave = () => { try { localStorage.setItem("cfold", JSON.stringify(fmem)); } catch (e) {} };
  function setShut(sec, shut) { const k = fkey(sec); if (!k) return; fmem[k] = shut; delete fmem[k.slice(k.indexOf(":") + 1)]; fsave(); paint(sec); }
  function folds() {
    document.querySelectorAll("main section.card").forEach((sec) => {
      const head = sec.querySelector(":scope > .card-head");
      if (!head || sec.classList.contains("guide") || !fkey(sec)) return;
      let b = head.querySelector(":scope > .cf-btn");
      if (!b) { b = document.createElement("button"); b.type = "button"; b.className = "cf-btn"; head.appendChild(b); b.addEventListener("click", () => { setShut(sec, !sec.classList.contains("cf-shut")); later(); }); }
      paint(sec);
    });
  }
  function paint(sec) {
    const k = fkey(sec), v = fget(k), shut = v != null ? v : sec.dataset.fold === "closed";
    sec.classList.toggle("cf-shut", shut);
    const b = sec.querySelector(":scope > .card-head > .cf-btn");
    const t = shut ? "펼치기 ▾" : "접기 ▴";
    if (b && b.textContent !== t) { b.textContent = t; b.setAttribute("aria-expanded", !shut); }
  }

  // 탭을 바꾸거나 내용이 새로 그려지면 다시 만든다
  let t;
  const later = () => { clearTimeout(t); t = setTimeout(() => { folds(); build(); }, 250); };
  // 새로 그려진 카드는 그 자리에서 바로 접힘 상태를 입힌다(잠깐 펼쳐졌다 접히며 화면이 튀던 것, 2026-11-13).
  const mo = new MutationObserver((recs) => { const m = mainNow(); if (m && TAB_GUIDE[m.id] && !m.querySelector(":scope > .tab-guide")) later(); if (recs.some((r) => r.type === "attributes" || [...r.addedNodes].some((n) => n.nodeType === 1 && (n.matches?.(SEL) || n.querySelector?.(SEL))))) { folds(); later(); } });
  // 다른 화면 코드가 접힌 카드를 펼칠 때(바로가기 등)
  window.__cfold = { open: (sec) => { if (sec && sec.classList.contains("cf-shut")) setShut(sec, false); } };
  document.querySelectorAll("main").forEach((m) => mo.observe(m, { attributes: true, attributeFilter: ["hidden"], childList: true, subtree: true }));
  addEventListener("load", later);
  later();
})();
