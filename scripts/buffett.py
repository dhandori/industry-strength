"""버핏 지수(주식 시가총액 ÷ GDP) → docs/data/buffett.json (2026-12-15 사용자 요청)

미국(분기, 1945~): 연준 자금순환표(Z.1) 비금융 법인 주식 시가총액(FRED NCBEILQ027S, 백만 달러)
  ÷ 명목 GDP(FRED GDP, 연율 십억 달러). Z.1 은 분기가 끝나고 약 10주 뒤에 나온다.
  그 뒤 오늘까지는 윌셔5000 지수(야후 ^W5000)가 분기 말보다 오른 만큼 시가총액을 늘려 잡고 GDP 는
  마지막 분기 값을 그대로 둔다(추정, 화면에 '추정'으로 적는다).
세계(연말): SIFMA 세계 주식 시총(config/stock_bond_annual.json) ÷ 세계은행 세계 명목 GDP(NY.GDP.MKTP.CD).

판정 단계는 내지 않는다. 버핏 지수는 1990년대 이후 구조적으로 높아져 예전 기준선(100%·120%)이 잘 맞지 않는다.
"""
import csv
import io
import json
import time
import urllib.request
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "docs" / "data" / "buffett.json"
CFG = ROOT / "config" / "stock_bond_annual.json"
KST = timezone(timedelta(hours=9))
BOT = {"User-Agent": "industry-strength-bot/1.0 (+https://github.com/dhandori/industry-strength)"}
BROWSER = {"User-Agent": "Mozilla/5.0"}


def get(url, headers):
    for i in range(3):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=headers), timeout=60) as r:
                return r.read().decode("utf-8")
        except Exception:  # noqa: BLE001
            if i == 2:
                raise
            time.sleep(5 * (i + 1))
    return ""


def fred(sid):
    # 2026-12-19부터 fredgraph.csv 가 아카마이 차단(403)으로 막혀, 같은 연준의 ALFRED CSV(버전 지정 없으면 FRED 최신값과 같다)로 받는다.
    rows = list(csv.reader(io.StringIO(get(f"https://alfred.stlouisfed.org/graph/alfredgraph.csv?id={sid}&_={int(time.time())}", BOT))))
    out = {}
    for r in rows[1:]:
        try:
            out[r[0]] = float(r[1])
        except (ValueError, IndexError):
            pass
    return out


def q_end(d):
    """FRED 분기 날짜(분기 첫날) → 그 분기 마지막 날."""
    y, m = int(d[:4]), int(d[5:7]) + 3
    if m > 12:
        y, m = y + 1, m - 12
    return (date(y, m, 1) - timedelta(days=1)).isoformat()


def w5000():
    j = json.loads(get("https://query1.finance.yahoo.com/v8/finance/chart/%5EW5000?range=2y&interval=1d", BROWSER))
    r = j["chart"]["result"][0]
    out = []
    for t, c in zip(r["timestamp"], r["indicators"]["quote"][0]["close"]):
        if c:
            out.append((datetime.fromtimestamp(t, timezone.utc).date().isoformat(), c))
    return out


def main():
    prev = json.loads(OUT.read_text(encoding="utf-8")) if OUT.exists() else {}
    out = {"_note": "scripts/buffett.py. us: [분기 말, %], us_now: 윌셔5000으로 이어 붙인 오늘 추정, world: [연도, 주식 조$, GDP 조$, %]",
           "updated_at": datetime.now(KST).strftime("%Y-%m-%d %H:%M KST")}
    try:
        eq, gdp = fred("NCBEILQ027S"), fred("GDP")
        us = [[q_end(d), round(eq[d] / 1000 / gdp[d] * 100, 1)] for d in sorted(eq) if d in gdp]
        out["us"] = us
        last_q = sorted(d for d in eq if d in gdp)[-1]
        out["us_last"] = {"q": q_end(last_q), "eq": round(eq[last_q] / 1e6, 2), "gdp": round(gdp[last_q] / 1000, 2), "pct": us[-1][1]}
    except Exception as e:  # noqa: BLE001
        print(f"FRED 받지 못함: {e}")
        for k in ("us", "us_last"):
            if k in prev:
                out[k] = prev[k]
    try:
        if "us_last" in out:
            w = w5000()
            qe = out["us_last"]["q"]
            base = [c for d, c in w if d <= qe]
            if base and w[-1][0] > qe:
                g = w[-1][1] / base[-1]
                out["us_now"] = {"d": w[-1][0], "pct": round(out["us_last"]["pct"] * g, 1), "w5000_chg": round((g - 1) * 100, 1)}
    except Exception as e:  # noqa: BLE001
        print(f"윌셔5000 받지 못함: {e}")
        if "us_now" in prev:
            out["us_now"] = prev["us_now"]
    try:
        j = json.loads(get("https://api.worldbank.org/v2/country/WLD/indicator/NY.GDP.MKTP.CD?format=json&per_page=100", BOT))
        wgdp = {int(r["date"]): r["value"] / 1e12 for r in j[1] if r.get("value")}
        years = json.loads(CFG.read_text(encoding="utf-8"))["years"]
        out["world"] = [[y, e, round(wgdp[y], 2), round(e / wgdp[y] * 100, 1)] for y, e, _ in years if y in wgdp]
    except Exception as e:  # noqa: BLE001
        print(f"세계은행 받지 못함: {e}")
        if "world" in prev:
            out["world"] = prev["world"]
    OUT.write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
    print("미국", out.get("us_last"), out.get("us_now"), "· 세계", (out.get("world") or [None])[-1])


if __name__ == "__main__":
    main()
