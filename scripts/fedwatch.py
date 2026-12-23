#!/usr/bin/env python3
"""CME FedWatch 방식의 FOMC 회의별 금리 구간 확률 → docs/data/fedwatch.json (2026-12-20 사용자 요청)

CME FedWatch 화면(cmegroup.com)은 자동 접근을 막아서(403) 같은 방식으로 직접 계산한다.
- 선물: 야후 30일 연방기금 선물(ZQ{월코드}{연도}.CBT) 일봉 종가. 가격 = 100 - 그달 평균 실효금리 기대치.
- 출발 금리와 현재 목표 구간: 뉴욕 연준 EFFR API(markets.newyorkfed.org), 실패하면 FRED(EFFR·DFEDTARL·DFEDTARU).
- FOMC 일정: 연준 일정 페이지(federalreserve.gov/monetarypolicy/fomccalendars.htm), 실패하면 config/fomc_dates.json.

계산(CME 설명서와 같은 틀):
1. 회의가 든 달의 평균 금리 = (회의일까지 날수 × 회의 전 금리 + 남은 날수 × 회의 뒤 금리) ÷ 그달 날수.
   회의 전 금리는 직전 회의의 회의 뒤 금리(첫 회의는 최근 EFFR)로 이어 받고, 회의 뒤 금리를 푼다.
   회의 뒤 남은 날이 7일보다 적고 다음 달에 회의가 없으면 다음 달 선물 값을 회의 뒤 금리로 쓴다(남은 날이 적으면 값이 크게 튀어서).
2. 회의 뒤 금리 - 회의 전 금리를 25bp 단위로 나눠, 가까운 두 단계에 나눠 싣는다(예: +21bp → +25bp 84%, 동결 16%).
3. 회의마다 이 확률을 앞 회의 분포에 차례로 곱해(합성곱) 회의별 목표 구간 분포를 만든다.
CME 화면과는 EFFR·선물 값 시점 차이로 1~3%p 어긋날 수 있다. 계산을 바꾸면 docs/fedwatch.js 머리말도 고친다.
"""
import calendar
import csv
import datetime as dt
import io
import json
import math
import re
import sys
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "docs" / "data" / "fedwatch.json"
CFG = ROOT / "config" / "fomc_dates.json"
UA = {"User-Agent": "Mozilla/5.0 (industry-strength fedwatch)"}
KST = dt.timezone(dt.timedelta(hours=9))
MCODE = "FGHJKMNQUVXZ"
STEP = 0.25
HORIZON = 8          # 앞으로 볼 회의 수(약 1년)
SHORT_TAIL = 7       # 회의 뒤 남은 날이 이보다 적으면 다음 달 선물로 회의 뒤 금리를 잡는다
KEEP_HIST = 260      # 날짜별 기록(약 1년)


def get(url, timeout=30, tries=3):
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=timeout) as r:
                return r.read().decode("utf-8", "ignore")
        except Exception:  # noqa: BLE001
            if i == tries - 1:
                raise
            time.sleep(3 * (i + 1))


# ---------- FOMC 일정 ----------
MONTHS = {m: i for i, m in enumerate(calendar.month_name) if m}


def fomc_dates():
    """회의 결정일(이틀 회의의 둘째 날) 목록. 연준 페이지가 안 되면 저장해 둔 사본."""
    saved = json.loads(CFG.read_text(encoding="utf-8")) if CFG.exists() else {"dates": []}
    try:
        h = get("https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm")
        out = set()
        for ym in re.finditer(r"(\d{4}) FOMC Meetings", h):
            year = int(ym.group(1))
            seg = h[ym.end(): ym.end() + 25000]
            nxt = re.search(r"\d{4} FOMC Meetings", seg)
            seg = seg[: nxt.start()] if nxt else seg
            for mon, days in re.findall(r"fomc-meeting__month[^>]*>\s*<strong>([^<]+)</strong>.*?fomc-meeting__date[^>]*>([^<]+)<", seg, re.S):
                mon = mon.strip().split("/")[-1]          # 'Apr/May' 같은 표기는 뒤 달
                last = re.findall(r"\d+", days)
                if mon not in MONTHS or not last or "notation" in days.lower():
                    continue
                out.add(dt.date(year, MONTHS[mon], int(last[-1])).isoformat())
        dates = sorted(out)
        if len(dates) >= 8:
            if dates != saved.get("dates"):
                CFG.write_text(json.dumps({"source": "federalreserve.gov fomccalendars", "checked": dt.date.today().isoformat(), "dates": dates}, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
            return dates, "federalreserve.gov"
    except Exception as e:  # noqa: BLE001
        print("연준 일정 페이지 실패, 저장본 사용:", e, file=sys.stderr)
    return saved["dates"], "config/fomc_dates.json"


# ---------- EFFR ----------
def effr_series():
    """[(날짜, EFFR, 구간 하단, 구간 상단)] 오래된 것부터."""
    try:
        j = json.loads(get("https://markets.newyorkfed.org/api/rates/unsecured/effr/last/40.json"))
        rows = [(r["effectiveDate"], float(r["percentRate"]), float(r["targetRateFrom"]), float(r["targetRateTo"])) for r in j["refRates"]]
        if rows:
            return sorted(rows), "뉴욕 연준"
    except Exception as e:  # noqa: BLE001
        print("뉴욕 연준 EFFR 실패, FRED 사용:", e, file=sys.stderr)
    since = (dt.date.today() - dt.timedelta(days=60)).isoformat()

    def fred(sid):
        rows = list(csv.reader(io.StringIO(get(f"https://fred.stlouisfed.org/graph/fredgraph.csv?id={sid}&cosd={since}"))))
        return {d: float(v) for d, v in rows[1:] if v not in ("", ".")}
    e, lo, hi = fred("EFFR"), fred("DFEDTARL"), fred("DFEDTARU")
    rows = [(d, e[d], lo[d], hi[d]) for d in sorted(e) if d in lo and d in hi]
    return rows, "FRED"


# ---------- 선물 ----------
def contract(y, m):
    return f"ZQ{MCODE[m - 1]}{y % 100:02d}.CBT"


def futures(months):
    """{(y,m): {날짜: 종가}} · 마지막 거래 시각(UTC epoch)."""
    out, last = {}, 0
    for y, m in months:
        sym = contract(y, m)
        try:
            j = json.loads(get(f"https://query1.finance.yahoo.com/v8/finance/chart/{sym}?range=1mo&interval=1d"))
            r = j["chart"]["result"][0]
            # 야후 일봉 날짜는 거래소(시카고) 날짜로 읽는다
            off = r["meta"].get("gmtoffset", -21600)
            ts, cl = r.get("timestamp") or [], r["indicators"]["quote"][0].get("close") or []
            s = {dt.datetime.fromtimestamp(t + off, dt.timezone.utc).date().isoformat(): c for t, c in zip(ts, cl) if c}
            if s:
                out[(y, m)] = s
                last = max(last, r["meta"].get("regularMarketTime") or 0)
        except Exception as e:  # noqa: BLE001
            print(f"{sym} 실패: {e}", file=sys.stderr)
        time.sleep(0.3)
    return out, last


def month_add(y, m, k):
    i = y * 12 + m - 1 + k
    return i // 12, i % 12 + 1


# ---------- 계산 ----------
def compute(day, meetings, fut, effr):
    """day(시카고 거래일) 종가 기준 회의별 결과. 선물이 모자라면 그 회의에서 멈춘다."""
    px = lambda ym: fut.get(ym, {}).get(day)  # noqa: E731
    e = [r for r in effr if r[0] <= day] or effr[:1]
    _, start, lo, hi = e[-1]
    mtg_months = {(int(d[:4]), int(d[5:7])) for d in meetings}
    dist = {0: 1.0}
    rows = []
    for d in meetings:
        md = dt.date.fromisoformat(d)
        if d <= day:
            continue
        ym = (md.year, md.month)
        p = px(ym)
        if p is None:
            break
        n = calendar.monthrange(*ym)[1]
        pre, post = md.day, n - md.day
        avg = 100 - p
        nx = month_add(*ym, 1)
        if (post < SHORT_TAIL or post == 0) and nx not in mtg_months and px(nx) is not None:
            end = 100 - px(nx)
        elif post > 0:
            # 그달 1일이 오늘보다 앞이면 이미 지난 날도 출발 금리로 본다(그달 안 회의 전까지는 같다)
            end = (avg * n - start * pre) / post
        else:
            break
        move = (end - start) / STEP
        k = math.floor(move)
        frac = move - k
        nd = {}
        for b, q in dist.items():
            for kk, w in ((k, 1 - frac), (k + 1, frac)):
                if w > 1e-9:
                    nd[b + kk] = nd.get(b + kk, 0) + q * w
        dist = nd
        exp_rate = sum((lo + STEP * b) * q for b, q in dist.items())   # 구간 하단 기준 기대값
        rows.append({"date": d, "implied": round(end, 4), "move_bp": round((end - start) * 100, 1),
                     "probs": {str(b): round(q * 100, 2) for b, q in sorted(dist.items()) if q * 100 >= 0.005},
                     "exp_lo": round(exp_rate, 4)})
        start = end
    return {"effr": start if not rows else e[-1][1], "range": [lo, hi], "rows": rows}


def headline(cur, prev, asof):
    """한줄평. 가장 가까운 회의 확률과, 가장 먼 회의의 예상 금리가 하루 새 어떻게 움직였는지."""
    if not cur["rows"]:
        return ""
    pr = {r["date"]: r for r in (prev or {}).get("rows", [])}
    side = lambda r, s: sum(v for k, v in r["probs"].items() if (int(k) > 0 if s > 0 else int(k) < 0))  # noqa: E731

    def mon(d):
        return f"{'내년 ' if d[:4] > asof[:4] else ''}{int(d[5:7])}월"
    r0 = cur["rows"][0]
    s = 1 if side(r0, 1) >= side(r0, -1) else -1
    word = "올릴" if s > 0 else "내릴"
    p = side(r0, s)
    out = f"연준이 다음 FOMC({mon(r0['date'])})에서 금리를 {word} 확률은 {p:.1f}%"
    p0 = pr.get(r0["date"])
    if p0 is None:
        out += "입니다."
    else:
        dv = p - side(p0, s)
        out += "로 하루 전과 거의 같습니다." if abs(dv) < 0.5 else f"로 하루 만에 {abs(dv):.1f}%p {'올랐습니다' if dv > 0 else '떨어졌습니다'}."
    last = cur["rows"][-1]
    pl = pr.get(last["date"])
    if pl and last["date"] != r0["date"]:
        dexp = (last["exp_lo"] - pl["exp_lo"]) * 100
        lm = mon(last["date"])
        if abs(dexp) < 1:
            out += f" {lm} 회의 뒤 예상 금리는 거의 그대로입니다."
        elif dexp > 0:
            out += f" {lm} 회의 뒤 예상 금리는 {dexp:.0f}bp 올라, 투자자들이 전보다 금리를 더 높게 보고 있습니다."
        else:
            out += f" {lm} 회의 뒤 예상 금리는 {abs(dexp):.0f}bp 내려, 투자자들이 전보다 금리를 더 낮게 보고 있습니다."
    return out


def main():
    meetings, msrc = fomc_dates()
    effr, esrc = effr_series()
    if not effr:
        sys.exit("EFFR 자료가 없습니다")
    today = dt.datetime.now(KST).date()
    future = [d for d in meetings if d >= (today - dt.timedelta(days=40)).isoformat()][: HORIZON + 2]
    if not future:
        sys.exit("앞으로 남은 FOMC 일정이 없습니다(config/fomc_dates.json 확인)")
    y0, m0 = today.year, today.month
    ylast, mlast = int(future[-1][:4]), int(future[-1][5:7])
    months, ym = [], (y0, m0)
    while ym <= month_add(ylast, mlast, 1):
        months.append(ym)
        ym = month_add(*ym, 1)
    fut, last_ts = futures(months)
    # 모든 회의 달 선물이 있는 날만 쓴다
    days = sorted(set.intersection(*[set(v) for k, v in fut.items() if k in {(int(d[:4]), int(d[5:7])) for d in future[:HORIZON] if d > today.isoformat()}] or [set()]))
    if len(days) < 2:
        sys.exit(f"선물 자료가 모자랍니다: {sorted(fut)}")
    day, pday = days[-1], days[-2]
    wday = days[-6] if len(days) >= 6 else days[0]
    mt = [d for d in meetings if d > day][:HORIZON]
    cur = compute(day, mt, fut, effr)
    prev = compute(pday, mt, fut, effr)
    week = compute(wday, mt, fut, effr)
    if len(cur["rows"]) < 2:
        sys.exit("계산된 회의가 2개보다 적습니다")
    old = json.loads(OUT.read_text(encoding="utf-8")) if OUT.exists() else {}
    hist = [h for h in old.get("history", []) if h["date"] != day]
    hist.append({"date": day, "range": cur["range"], "rows": [{"date": r["date"], "probs": r["probs"], "exp_lo": r["exp_lo"]} for r in cur["rows"]]})
    hist = sorted(hist, key=lambda h: h["date"])[-KEEP_HIST:]
    data = {
        "updated_at": dt.datetime.now(KST).strftime("%Y-%m-%d %H:%M KST"),
        "asof": day,
        "asof_quote_kst": dt.datetime.fromtimestamp(last_ts, KST).strftime("%Y-%m-%d %H:%M KST") if last_ts else None,
        "effr": {"date": effr[-1][0], "rate": effr[-1][1], "range": [effr[-1][2], effr[-1][3]]},
        "range": cur["range"],
        "headline": headline(cur, prev, day),
        "compare": {"prev": {"date": pday, "rows": prev["rows"]}, "week": {"date": wday, "rows": week["rows"]}},
        "rows": cur["rows"],
        "contracts": {contract(*k): v.get(day) for k, v in sorted(fut.items())},
        "source": {"futures": "Yahoo Finance ZQ(30일 연방기금 선물) 일봉 종가", "effr": esrc, "fomc": msrc,
                   "method": "CME FedWatch 방식 직접 계산(CME 화면과 1~3%p 차이 가능)"},
        "history": hist,
    }
    OUT.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(day, data["headline"])
    for r in cur["rows"]:
        print(r["date"], f"{r['move_bp']:+.1f}bp", {k: round(v, 1) for k, v in r["probs"].items()})


if __name__ == "__main__":
    main()
