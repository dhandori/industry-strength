"""시장 상황판 화면 검사: 탭 9개를 PC·휴대폰 크기로 열어 깨진 곳이 없는지 본다.

저장소에 있는 그날 자료(docs/data)로 돈다. 그래서 종목·숫자를 가정하지 않고, 어느 날 자료로도 지켜져야 하는 것만 본다:
스크립트 오류 없음, 받지 못한 파일 없음, 가로 넘침 없음, 화면에 undefined·NaN 같은 깨진 값 없음, 탭 내용이 비어 있지 않음.
바깥 요청은 통제한다: 매크로 자료(와모 대시보드)는 tests/fixtures/wamo_macro.json, 마켓 브레스(레이더 시장 날씨)는 tests/fixtures/wamo_trend.json(일본 값 없음 → 줄 숨김), GitHub API·방문 집계는 빈 응답.

  python tests/browser_check.py            전부
  python tests/browser_check.py US-ai      이름에 이 글자가 든 화면만
"""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import json
import re
import sys
import threading

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
SHOTS = ROOT / "test-results"
VIEWS = [("KR", v) for v in ("strength", "highs", "macro", "etf")] + \
        [("US", v) for v in ("strength", "highs", "macro", "ai", "etf", "pairs", "positioning")] + [("JP", v) for v in ("strength", "highs", "macro", "etf", "pairs")]
SIZES = [("pc", 1440, 900), ("phone", 390, 844)]
MAIN = {"strength": "#viewStrength"}
# 테마 ETF 검사에서 여는 종목들. 꼬리표를 떼고 찾는지, 중국 종목은 시장을 앞에 붙여 찾는지까지 본다
BIZ_TEXT = "시험용 회사 설명입니다. 제품을 팔아 돈을 법니다."
BIZ_BODY = json.dumps({k: BIZ_TEXT for k in ("005930", "180640", "8035", "6507", "MU", "CN:300308")}, ensure_ascii=False)
BAD = re.compile(r"undefined|NaN|\bnull\b|Infinity|\[object Object\]")

PROBE = """() => {
  const de = document.documentElement, vw = de.clientWidth, over = [];
  for (const el of document.querySelectorAll('body *')) {
    const b = el.getBoundingClientRect();
    if (!(b.width > 0 && b.right > vw + 2) || over.length >= 5) continue;
    let clipped = false;
    for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
      const o = getComputedStyle(a).overflowX;
      if (o === 'auto' || o === 'scroll' || o === 'hidden') { clipped = true; break; }
    }
    if (!clipped) over.push(el.tagName + '.' + String(el.className).slice(0, 40) + ' 오른쪽 ' + Math.round(b.right));
  }
  const shown = [...document.querySelectorAll('main')].filter(m => !m.hidden && m.getBoundingClientRect().height > 0);
  const tiny = [...document.querySelectorAll('main *')].filter(e => e.children.length === 0 && e.textContent.trim()
    && !e.closest('svg') && e.getBoundingClientRect().width > 0 && parseFloat(getComputedStyle(e).fontSize) < 12).length;
  // 묶음 제목이 두 칸 격자의 한 칸에 들어가 카드가 어긋나는지(2026-12-31 '시장 체력')
  const band = [...document.querySelectorAll('main .grp-band')].filter(b => b.offsetParent && b.offsetWidth < b.parentElement.clientWidth * 0.9
    && getComputedStyle(b.parentElement).display.includes('grid')).map(b => b.querySelector('b').textContent);
  return { scrollW: de.scrollWidth, vw, over, tiny, band, mains: shown.map(m => m.id), text: shown.map(m => m.innerText).join('\\n') };
}"""


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def check(page, base, market, view, label):
    problems, errors, missing = [], [], []
    page.on("pageerror", lambda e: errors.append(str(e)[:200]))
    page.on("console", lambda m: errors.append(m.text[:200]) if m.type == "error" and "Failed to load resource" not in m.text else None)
    page.on("response", lambda r: missing.append(f"{r.status} {r.url[:120]}") if r.status >= 400 else None)
    page.goto(f"{base}/#{market}-{view}", wait_until="load", timeout=60000)
    try:
        page.wait_for_load_state("networkidle", timeout=20000)
    except Exception:
        pass
    page.wait_for_timeout(1200)
    got = page.evaluate(PROBE)
    SHOTS.mkdir(exist_ok=True)
    page.screenshot(path=str(SHOTS / f"{market}-{view}-{label}.png"))
    if errors:
        problems.append("스크립트 오류: " + " | ".join(errors[:3]))
    if missing:
        problems.append("받지 못한 파일: " + " | ".join(missing[:3]))
    if got["scrollW"] > got["vw"] + 2:
        problems.append(f"가로 넘침 {got['scrollW']}>{got['vw']}: " + " | ".join(got["over"]))
    if got["band"]:
        problems.append("묶음 제목이 한 줄을 다 쓰지 못해 카드가 어긋남: " + ", ".join(got["band"]))
    if len(got["mains"]) != 1:
        problems.append(f"보이는 화면이 {len(got['mains'])}개: {got['mains']}")
    if len(got["text"]) < 300:
        problems.append(f"탭 내용이 거의 비어 있음({len(got['text'])}자)")
    bad = [m.group(0) for m in re.finditer(r".{0,20}(?:%s).{0,20}" % BAD.pattern, got["text"])][:3]
    if bad:
        problems.append("깨진 값: " + " | ".join(b.replace("\n", " ") for b in bad))
    if got["tiny"]:
        problems.append(f"12px보다 작은 글씨 {got['tiny']}곳")
    # 마켓 브레스 한 줄(2026-11-28): 산업 강도 첫 화면 타일 아래. 한국·미국은 보이고, 값이 없는 일본은 숨는다.
    if view == "strength":
        shown = page.evaluate("() => { const b = document.querySelector('#mbStrip'); return b && !b.hidden ? b.innerText : null; }")
        if market in ("KR", "US") and not (shown and "마켓 브레스" in shown and "ADL" in shown):
            problems.append(f"마켓 브레스 줄이 안 보임: {shown!r}")
        if market == "JP" and shown:
            problems.append("일본에 마켓 브레스 줄이 보임(값이 없어야 함)")
        # 지표 이름을 누르면 풀이 창(#tip)이 뜬다(휴대폰에서도)
        if market in ("KR", "US") and shown:
            page.locator("#mbStrip .mb-k", has_text="ADL").click()
            page.wait_for_timeout(200)
            tiptext = page.evaluate("() => { const t = document.querySelector('#tip'); return t && !t.hidden ? t.textContent : ''; }")
            if "등락주선" not in tiptext:
                problems.append(f"마켓 브레스 ADL을 눌러도 풀이가 안 뜸: {tiptext[:40]!r}")
    # 페어(2026-12-31): 일본 화면에는 일본 페어만, 미국 화면에는 나머지만 나온다
    if view == "pairs":
        ids = page.evaluate("() => [...document.querySelectorAll('#pairsBody .pr-card[data-id]')].map((b) => b.dataset.id)")
        if not ids or any(i.startswith("jp_") != (market == "JP") for i in ids):
            problems.append(f"다른 나라 페어가 섞이거나 비었음: {ids}")
        else:
            page.locator(f'#pairsBody .pr-card[data-id="{ids[0]}"]').click()
            page.wait_for_timeout(200)
            if page.locator("#pairsBody .pr-detail svg").count() < 1:
                problems.append(f"{ids[0]} 페어를 눌러도 큰 차트가 안 보임")
    if view == "macro" and market == "JP" and page.locator("#mxEcon .mx-chart svg").count() != 3:
        problems.append("일본 외국인 매매 그래프 3개가 다 보이지 않음")
    # 테마 ETF(2026-12-30): ETF를 누르면 그래프와 구성 종목이, 종목을 누르면 상세 창과 차트가 나온다.
    # LYTE 의 이노라이트는 산업 강도 탭에 없는 중국 종목이라 따로 만든 자료(etf_stocks.json·etf_charts)로 열린다.
    if view == "etf":
        # 한국 투자자 순매수 칸은 미국에서만 보이고, 펼쳐도 카드 밖으로 넘치지 않는다
        kb = page.locator('#krBuy a.kb-go[href^="https://www.bullmarketsite.com/"]')
        if kb.is_visible() != (market == "US"):
            problems.append("한국 투자자 순매수 칸이 미국에서만 보여야 함")
        if market == "US":
            page.locator("#krBuy summary").nth(1).click()
            if page.evaluate("() => { const c = document.querySelector('#krBuy'); return c.scrollWidth > c.clientWidth || !c.querySelector('table').offsetHeight; }"):
                problems.append("한국 투자자 순매수 표가 안 펼쳐지거나 넘침")
            page.locator("#krBuy summary").nth(1).click()
        # 작은 그래프: 시작과 끝 시점이 적혀 있고, 1년을 누르면 모두 1년으로 바뀐다. 시점 글자끼리 겹치면 안 된다
        LAB = """() => [...document.querySelectorAll('#etfBody .et-sp')].map((s) => { const b = [...s.querySelectorAll('text')].map((x) => x.getBoundingClientRect()).sort((p, q) => p.left - q.left), r = s.getBoundingClientRect();
            return { n: s.querySelectorAll('text').length, a: s.getAttribute('aria-label'), bad: b.some((x, i) => i && x.left < b[i - 1].right) || b[0]?.left < r.left - 1 || b.at(-1)?.right > r.right + 1 }; })"""
        for key in ("1y", "3y"):
            page.locator(f'#etfBody [data-p="{key}"]').first.click()
            labs = page.evaluate(LAB)
            years = {int(re.findall(r"(\d{4})년", x["a"])[1]) - int(re.findall(r"(\d{4})년", x["a"])[0]) for x in labs}
            if not labs or any(x["n"] < 2 or x["bad"] for x in labs) or years != {int(key[0])}:
                problems.append(f"작은 그래프 {key} 시점 표시가 이상함: {years} {[x for x in labs if x['n'] < 2 or x['bad']][:2]}")
        # 한국은 산업 강도 탭에 있는 삼성전자와 없는 한진칼을, 일본은 도쿄일렉트론과 신포니아테크놀로지를 연다.
        for etf, stock in ({"KR": (("069500", "005930"), ("307520", "180640")), "JP": (("200A", "8035.T"), ("513A", "6507.T"))}.get(market, (("DRAM", "MU"), ("LYTE", "300308.SZ")))):
            page.locator(f'.et-row[data-t="{etf}"] .et-nm').click()
            page.wait_for_timeout(200)
            if page.locator(".et-dt svg.et-big").count() != 1:
                problems.append(f"{etf} 를 눌러도 그래프가 안 보임")
            # 카드가 넘친 부분을 가려서 페이지 폭 검사로는 안 잡힌다. 표가 카드 안에 들어가는지 폴드 폭(820px)까지 직접 잰다
            for width in (page.viewport_size["width"], 820) if label == "pc" else (page.viewport_size["width"], 360):
                size = page.viewport_size
                page.set_viewport_size({"width": width, "height": size["height"]})
                page.wait_for_timeout(350)
                over = page.evaluate("""() => Math.max(...[...document.querySelectorAll('#etfBody .et-card')].flatMap((c) => {
                    const r = c.getBoundingClientRect().right; return [...c.querySelectorAll('table, .et-box > *')].map((t) => t.getBoundingClientRect().right - r); }))""")
                if over > 0:
                    problems.append(f"{etf} 표가 카드 밖으로 {over:.0f}px 넘침(폭 {width}px)")
                page.set_viewport_size(size)
            page.wait_for_timeout(300)
            target = page.locator(f'.et-dt [data-stock="{stock}"]')
            if target.count() != 1:
                problems.append(f"{etf} 구성 종목에 {stock} 이 없음")
                continue
            target.click()
            try:
                page.wait_for_selector("#skPrice canvas", timeout=8000)
            except Exception:
                problems.append(f"{stock} 상세 창에 차트가 안 보임")
            detail = page.evaluate("() => document.querySelector('.sk .sk-panel')?.innerText || ''")
            if BIZ_TEXT not in detail:
                problems.append(f"{stock} 상세 창에 회사 설명이 없음")
            if BAD.search(detail) or etf not in detail:
                problems.append(f"{stock} 상세 창 내용이 이상함: {(BAD.search(detail) or [''])[0]!r}")
            wide = page.evaluate("() => { const p = document.querySelector('.sk .sk-panel'); return p.scrollWidth - p.clientWidth; }")
            if wide > 2:
                problems.append(f"{stock} 상세 창 가로 넘침 {wide}px")
            page.screenshot(path=str(SHOTS / f"{market}-etf-{stock}-{label}.png"))
            page.locator(f'#skEtf [data-etf="{etf}"]').click()   # 상세 창에서 ETF로 돌아가기
            page.wait_for_timeout(300)
            if page.locator(".sk").is_visible() or page.locator(f'.et-row.open[data-t="{etf}"]').count() != 1:
                problems.append(f"{stock} 상세 창에서 {etf} 로 돌아가지 못함")
                page.keyboard.press("Escape")
        if errors:
            problems.append("누른 뒤 스크립트 오류: " + " | ".join(errors[:3]))
    selected = page.evaluate("() => [...document.querySelectorAll('.view-tabs [aria-selected=\"true\"]')].map(b => b.dataset.view)")
    if selected != [view]:
        problems.append(f"선택된 탭이 {selected} (기대 {view})")
    return problems


def main(argv):
    only = argv[0] if argv else ""
    site = ROOT / "docs"
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(Quiet, directory=str(site)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{server.server_port}"
    macro = (ROOT / "tests/fixtures/wamo_macro.json").read_text(encoding="utf-8")
    trend = (ROOT / "tests/fixtures/wamo_trend.json").read_text(encoding="utf-8")
    failed = 0
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        for label, width, height in SIZES:
            for market, view in VIEWS:
                name = f"{market}-{view}"
                if only and only not in name:
                    continue
                context = browser.new_context(viewport={"width": width, "height": height}, locale="ko-KR",
                                              timezone_id="Asia/Seoul", is_mobile=label == "phone", has_touch=label == "phone")
                context.route("**/wamo-choochoo-dashboard/wamo_macro.json*",
                              lambda route: route.fulfill(status=200, content_type="application/json", body=macro))
                context.route("**/wamo-choochoo-dashboard/wamo_trend.json*",
                              lambda route: route.fulfill(status=200, content_type="application/json", body=trend))
                # 회사 설명은 레이더 저장소 파일이라 어느 종목을 열어도 같은 시험 글을 준다
                context.route("**/wamo-choochoo-dashboard/taxonomy/company_biz/*.json*",
                              lambda route: route.fulfill(status=200, content_type="application/json", body=BIZ_BODY))
                context.route("https://api.github.com/**", lambda route: route.fulfill(status=200, content_type="application/json", body='{"workflow_runs":[]}'))
                context.route(re.compile(r"goatcounter|gc\.zgo\.at"), lambda route: route.fulfill(status=200, content_type="text/javascript", body=""))
                page = context.new_page()
                problems = check(page, base, market, view, label)
                context.close()
                print(f"{'FAIL' if problems else 'PASS'} {name} {label}" + "".join(f"\n   - {p}" for p in problems), flush=True)
                failed += bool(problems)
        browser.close()
    server.shutdown()
    print(f"화면 검사: 실패 {failed}건")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
