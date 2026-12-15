"""세계 주식 시총 ÷ 세계 채권 잔액 → docs/data/stock_bond.json (2026-12-15 사용자 요청)

연말 값(config/stock_bond_annual.json): SIFMA Capital Markets Fact Book. 주식은 WFE 자료에 SIFMA 추정을 더한 값,
채권은 BIS 자료에 SIFMA 추정을 더한 값이다. 해마다 8월쯤 새 판이 나오면 손으로 더한다.

올해 월별 값: WFE Focus 월간 대시보드(focus.world-exchanges.org/issue/<월>-<연>/dashboard)의 'Market Capitalisation'
(USD millions). 주의할 점 두 가지.
  1) 호수 이름과 자료 월이 다르다. 12월호에 실린 값은 10월 자료다(거래대금 칸이 대시보드가 부르는 구글 시트의
     같은 행과 맞는 것으로 확인, 2026-12-15). 대시보드 거래대금과 같은 값을 시트에서 찾아 자료 월을 정하고, 못 찾으면 '호수 − 2개월'로 둔다.
     WFE가 한 달을 건너뛰기도 한다(2026년 6월호 없음 → 2026년 4월 자료 없음).
  2) WFE 대시보드 값은 SIFMA 연말 값보다 5~6% 작다(SIFMA가 WFE에 없는 거래소를 추정해 더함).
     그래서 같은 해 12월 WFE 값과 SIFMA 연말 값의 비율(k)을 곱해 SIFMA 기준으로 맞춘 값(adj)도 낸다.
분모 채권은 올해 값이 아직 없어 가장 최근 연말 값을 그대로 쓴다. 채권은 해마다 늘기 때문에 올해 비율은 실제보다 높게 나온다.

판정(신호 단계)은 내지 않는다. 비율이 90%를 넘은 해는 다섯 번뿐이라 신호로 쓰기에는 표본이 적다.
"""
import csv
import io
import json
import re
import time
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CFG = ROOT / "config" / "stock_bond_annual.json"
OUT = ROOT / "docs" / "data" / "stock_bond.json"
KST = timezone(timedelta(hours=9))
UA = {"User-Agent": "Mozilla/5.0"}
BASE = "https://focus.world-exchanges.org/issue/{}-{}/dashboard"
MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october",
          "november", "december"]
ABBR = {"Jan": 1, "Feb": 2, "Mar": 3, "Apr": 4, "May": 5, "Jun": 6, "Jul": 7, "Aug": 8, "Sep": 9, "Sept": 9,
        "Oct": 10, "Nov": 11, "Dec": 12}


def get(url, tries=3):
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=40) as r:
                return r.status, r.read().decode("utf-8", "replace")
        except urllib.error.HTTPError as e:  # noqa: PERF203
            if e.code == 404:
                return 404, ""
            if i == tries - 1:
                raise
        except Exception:  # noqa: BLE001
            if i == tries - 1:
                raise
        time.sleep(4 * (i + 1))
    return 0, ""


def shift(y, m, k):
    n = y * 12 + (m - 1) + k
    return n // 12, n % 12 + 1


def sheet_months(html):
    """대시보드가 부르는 구글 시트(지역별 거래대금, 조 달러) → [(YYYY-MM, 합계)]. 못 받으면 빈 목록."""
    m = re.search(r"spreadsheets/d/([\w-]+)/gviz/tq\?sheet=ValueShareTrading", html)
    if not m:
        return []
    try:
        _, text = get(f"https://docs.google.com/spreadsheets/d/{m.group(1)}/gviz/tq?tqx=out:csv&sheet=ValueShareTrading")
    except Exception:  # noqa: BLE001
        return []
    out = []
    for r in csv.reader(io.StringIO(text)):
        lab = re.match(r"([A-Za-z]+)\s*'(\d\d)", (r[0] if r else "").strip())
        if lab and lab.group(1) in ABBR and len(r) > 4:
            try:
                out.append((f"20{lab.group(2)}-{ABBR[lab.group(1)]:02d}", float(r[4])))
            except ValueError:
                pass
    return out


def issue(y, m, cache):
    """한 호를 받아 {'issue','m','eq','pub'} (eq 는 조 달러). 없는 호는 None."""
    slug = f"{MONTHS[m - 1]}-{y}"
    st, html = get(BASE.format(MONTHS[m - 1], y))
    if st != 200:
        return None
    fig = re.search(r'Market Capitalisation.*?<div class="figure">\s*([\d,\.]+)', html, re.S)
    if not fig:
        return None
    eq = float(fig.group(1).replace(",", "")) / 1e6
    pub = re.search(r"Published:\s*([A-Za-z]+ \d{4})", html)
    dy, dm = shift(y, m, -2)
    month, how = f"{dy}-{dm:02d}", "호수-2개월"
    # 자료 월 확인: 대시보드의 거래대금(Value of share trading)과 같은 값이 시트의 어느 달인지 본다
    tv = re.search(r'Value of share trading.*?<div class="figure">\s*([\d,\.]+)', html, re.S)
    if "sheet" not in cache:
        cache["sheet"] = sheet_months(html)
    if tv:
        v = float(tv.group(1).replace(",", "")) / 1e6
        # 시트는 소수 둘째 자리 이하로 반올림돼 있다. 호수-2개월과 그 앞뒤 한 달 안에서 가장 가까운 값을 고른다
        near = {f"{a}-{b:02d}" for a, b in (shift(dy, dm, d) for d in (-1, 0, 1))}
        cand = sorted((abs(t - v), lab) for lab, t in cache["sheet"] if lab in near)
        if cand and cand[0][0] < 0.06 and (len(cand) == 1 or cand[1][0] - cand[0][0] > 0.03):
            month, how = cand[0][1], "거래대금 대조"
    return {"issue": slug, "m": month, "eq": round(eq, 3), "pub": pub.group(1) if pub else None, "how": how}


def main():
    cfg = json.loads(CFG.read_text(encoding="utf-8"))
    years = cfg["years"]
    last_y = max(r[0] for r in years)
    prev = {}
    if OUT.exists():
        try:
            j = json.loads(OUT.read_text(encoding="utf-8"))
            keep = ("issue", "m", "eq", "pub", "how")
            prev = {r["issue"]: {x: r.get(x) for x in keep} for r in j.get("hist_monthly", []) + j.get("monthly", [])}
        except Exception:  # noqa: BLE001
            prev = {}
    now = datetime.now(KST)
    cache, rows, fetched = {}, [], 0
    # 최근 연말 해의 1월호(자료는 그 전해 11월)부터 이번 달 호까지. 최근 4개 호는 늘 다시 받는다(값을 고치는 일이 있어서)
    y, m = last_y, 1
    while (y, m) <= (now.year, now.month):
        slug = f"{MONTHS[m - 1]}-{y}"
        recent = (now.year * 12 + now.month) - (y * 12 + m) < 4
        if slug in prev and not recent:
            rows.append(prev[slug])
        else:
            try:
                r = issue(y, m, cache)
                fetched += 1
            except Exception as e:  # noqa: BLE001
                print(f"{slug}: 받지 못함 {e}")
                r = prev.get(slug)
            if r:
                rows.append(r)
        y, m = shift(y, m, 1)
    rows.sort(key=lambda r: r["m"])
    # 같은 자료 월이 두 호에 있으면 늦은 호를 쓴다
    by_m = {}
    for r in rows:
        by_m[r["m"]] = r
    rows = sorted(by_m.values(), key=lambda r: r["m"])

    ann = {r[0]: (r[1], r[2]) for r in years}
    # SIFMA ÷ WFE 12월 값 (해마다)
    k = {}
    for yy, (eq, _) in ann.items():
        dec = by_m.get(f"{yy}-12")
        if dec:
            k[yy] = round(eq / dec["eq"], 4)
    k_use = k.get(last_y) or (list(k.values())[-1] if k else None)
    bond = ann[last_y][1]
    monthly = []
    for r in rows:
        if r["m"] <= f"{last_y}-12":
            continue
        o = dict(r)
        o["raw"] = round(r["eq"] / bond * 100, 1)
        if k_use:
            o["adj"] = round(r["eq"] * k_use / bond * 100, 1)
        monthly.append(o)
    # 2025 이전 월별 값은 연말 비교용으로만 남긴다
    hist = [dict(r) for r in rows if r["m"] <= f"{last_y}-12"]

    ys = sorted(ann)
    cagr5 = None
    if last_y - 5 in ann:
        cagr5 = round(((ann[last_y][1] / ann[last_y - 5][1]) ** (1 / 5) - 1) * 100, 1)
    out = {
        "_note": "scripts/stock_bond.py. annual: [연도, 주식 조$, 채권 조$, 비율%]. monthly: WFE 대시보드 월말 시총(eq, 조$), "
                 "raw = eq ÷ 최근 연말 채권, adj = eq × k ÷ 최근 연말 채권(k = SIFMA 연말 ÷ WFE 12월).",
        "updated_at": now.strftime("%Y-%m-%d %H:%M KST"),
        "annual": [[yy, ann[yy][0], ann[yy][1], round(ann[yy][0] / ann[yy][1] * 100, 1)] for yy in ys],
        "bond_year": last_y,
        "bond": bond,
        "bond_cagr5": cagr5,
        "bond_last_growth": round((ann[last_y][1] / ann[last_y - 1][1] - 1) * 100, 1) if last_y - 1 in ann else None,
        "k": k,
        "k_use": k_use,
        "monthly": monthly,
        "hist_monthly": hist,
        "sources": cfg.get("sources", {}),
    }
    OUT.write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
    last = monthly[-1] if monthly else None
    print(f"받은 호 {fetched}개 · 월별 {len(monthly)}개 · k={k}"
          + (f" · 마지막 {last['m']} raw {last['raw']}% adj {last.get('adj')}%" if last else ""))


if __name__ == "__main__":
    main()
