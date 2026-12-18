"""나라별 국채 금리(10년물·2년물) → docs/data/yields.json (매크로 탭 '국채 금리 한눈에' 카드, 2026-12-18 사용자 요청)

미국·한국·일본·중국의 10년물과 2년물 금리 수준을 한 그래프에 겹쳐 보려고 받는다. 장단기 금리차는 기존
'장단기 금리차 한눈에' 카드가 맡고, 이 카드는 금리 수준과 최근 1·3개월 변화를 본다.

  us10/us2  FRED DGS10·DGS2 (매일, 1962~·1976~)
  jp10/jp2  일본 재무성 국채 금리 jgbcm_all.csv + jgbcm.csv (매일, 1974~)
  kr10/kr2  네이버 증권 채권 시세 KR10YT=RR·KR2YT=RR (매일, 최근 3년쯤)
            kr10 은 그 앞을 FRED IRLTLT01KRM156N(OECD 장기금리, 매월 평균, 2000~)으로 잇는다
  cn10/cn2  네이버 증권 채권 시세 CN10YT=RR·CN2YT=RR (매일, 최근 3년쯤)

네이버는 최근 3년쯤만 주므로, 지난 파일의 값을 버리지 않고 이어 붙여 해마다 길어지게 한다.
파일 모양: series[key] = {"weekly": [[날짜, %]] 전체(주마다 마지막 값), "daily": [[날짜, %]] 최근 약 2년}.
us-econ.yml 이 매일 23:50·07:20 KST 에 돌린다.

python scripts/yields.py
"""
from __future__ import annotations

import csv
import io
import json
import time
import urllib.request
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "docs" / "data" / "yields.json"
KST = timezone(timedelta(hours=9))
BOT = {"User-Agent": "industry-strength-bot/1.0 (+https://github.com/dhandori/industry-strength)"}
BROWSER = {"User-Agent": "Mozilla/5.0"}
DAILY_DAYS = 800   # 2년 화면(매일 값)에 넉넉하게
ERA = {"S": 1925, "H": 1988, "R": 2018}
KEYS = ("us10", "us2", "kr10", "kr2", "jp10", "jp2", "cn10", "cn2")


def get(url, headers, tries=3):
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=headers), timeout=60) as r:
                return r.read()
        except Exception:  # noqa: BLE001
            if i == tries - 1:
                raise
            time.sleep(5 * (i + 1))


def fred(sid):
    rows = list(csv.reader(io.StringIO(get(f"https://fred.stlouisfed.org/graph/fredgraph.csv?id={sid}&_={int(time.time())}",
                                           {**BOT, "Cache-Control": "no-cache"}).decode("utf-8"))))
    out = {}
    for d, v in rows[1:]:
        try:
            out[d] = float(v)
        except ValueError:
            pass
    if len(out) < 100:
        raise RuntimeError(f"FRED {sid} 자료가 너무 적음")
    return out


def mof():
    """재무성 국채 금리(연%). {'2': {날짜: 값}, '10': {...}}. 일본 연호 날짜(R8.11.2)를 바꾼다(macro_jp.py 와 같은 방식)."""
    out = {"2": {}, "10": {}}
    for url in ("https://www.mof.go.jp/jgbs/reference/interest_rate/data/jgbcm_all.csv",
                "https://www.mof.go.jp/jgbs/reference/interest_rate/jgbcm.csv"):
        text = get(url, BROWSER).decode("shift_jis", errors="ignore")
        head = None
        for line in text.splitlines():
            p = [x.strip() for x in line.split(",")]
            if p and p[0] == "基準日":
                head = p
                continue
            if not head or not p or p[0][:1] not in ERA:
                continue
            try:
                y, m, d = p[0][1:].split(".")
                day = date(ERA[p[0][0]] + int(y), int(m), int(d)).isoformat()
            except ValueError:
                continue
            for k in ("2", "10"):
                try:
                    out[k][day] = float(p[head.index(f"{k}年")])
                except (ValueError, IndexError):
                    pass
    if len(out["10"]) < 500:
        raise RuntimeError("재무성 국채 금리 자료가 너무 적음")
    return out


def naver(code):
    """네이버 증권 채권 시세(매일 마감값). 한 번에 60개까지라 빈 쪽이 나올 때까지 넘긴다."""
    out = {}
    for page in range(1, 40):
        rows = json.loads(get(f"https://api.stock.naver.com/marketindex/bond/{code}/prices?page={page}&pageSize=60", BROWSER))
        if not rows:
            break
        for r in rows:
            try:
                out[r["localTradedAt"][:10]] = float(r["closePrice"])
            except (KeyError, TypeError, ValueError):
                pass
        time.sleep(0.3)
    if len(out) < 100:
        raise RuntimeError(f"네이버 {code} 자료가 너무 적음")
    return out


def weekly(m):
    out, last = [], None
    for d in sorted(m):
        y, w, _ = date.fromisoformat(d).isocalendar()
        if (y, w) == last:
            out[-1] = [d, m[d]]
        else:
            out.append([d, m[d]])
            last = (y, w)
    return out


def main():
    new, err = {}, []

    def run(label, fn):
        try:
            return fn()
        except Exception as e:  # noqa: BLE001 - 하나가 실패해도 나머지는 계속
            err.append(f"{label}: {e}")
            return None

    for k, sid in (("us10", "DGS10"), ("us2", "DGS2")):
        v = run(k, lambda sid=sid: fred(sid))
        if v:
            new[k] = v
    j = run("jp", mof)
    if j:
        new["jp10"], new["jp2"] = j["10"], j["2"]
    for k, code in (("kr10", "KR10YT=RR"), ("kr2", "KR2YT=RR"), ("cn10", "CN10YT=RR"), ("cn2", "CN2YT=RR")):
        v = run(k, lambda code=code: naver(code))
        if v:
            new[k] = v

    old = json.loads(OUT.read_text()) if OUT.exists() else {}
    oS = old.get("series") or {}
    cut = (date.today() - timedelta(days=DAILY_DAYS)).isoformat()
    S, monthly = {}, dict(old.get("monthly_until") or {})
    for k in KEYS:
        o = oS.get(k) or {}
        m = {d: v for d, v in o.get("weekly") or []}       # 지난 파일의 매주 값(네이버처럼 짧게 주는 곳을 이어 붙이려고)
        m.update({d: v for d, v in o.get("daily") or []})
        m.update(new.get(k) or {})
        if not m:
            continue
        S[k] = {"weekly": [[d, round(v, 3)] for d, v in weekly(m)],
                "daily": [[d, round(m[d], 3)] for d in sorted(m) if d >= cut]}

    # 한국 10년물: 네이버 매일 값 앞을 OECD 월평균으로 잇는다(그 구간은 매월 값)
    oecd = run("kr10 OECD", lambda: fred("IRLTLT01KRM156N"))
    if oecd and "kr10" in S:
        first = S["kr10"]["weekly"][0][0]
        add = [[d, round(v, 3)] for d, v in sorted(oecd.items()) if d < first[:7] + "-01"]
        if add:
            S["kr10"]["weekly"] = add + S["kr10"]["weekly"]
            monthly["kr10"] = add[-1][0]

    data = {"_note": "나라별 국채 금리(연%). scripts/yields.py", "updated_at": datetime.now(KST).strftime("%Y-%m-%d %H:%M KST"),
            "series": S, "monthly_until": monthly, "errors": err}
    if any(old.get(k) != data[k] for k in ("series", "monthly_until")) or not OUT.exists():
        OUT.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n")
    print("국채 금리:", ", ".join(f"{k} {v['weekly'][0][0][:4]}~{v['daily'][-1][0] if v['daily'] else ''} {v['daily'][-1][1] if v['daily'] else ''}%"
                                for k, v in S.items()), ("| 실패 " + "; ".join(err)) if err else "")


if __name__ == "__main__":
    main()
