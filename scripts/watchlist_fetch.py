"""와모 차트북: 트레이딩뷰 워치리스트 종목의 1년 일봉을 야후 파이낸스에서 받아 페이지용 자료로 만든다.

사용법: python scripts/watchlist_fetch.py config/watchlist_tabs.json 출력폴더 [이전자료폴더]
- 종목마다 2년 치를 받아 EMA 20/50/200을 계산하고 최근 1년만 저장한다.
- 아직 장이 끝나지 않은 오늘 봉은 뺀다(종가 기준).
- 받지 못한 종목은 이전자료폴더에 있던 어제 자료를 그대로 쓴다.
- RS 등급(rs, 1~99): 지수·매크로 탭과 지수·금리·환율을 뺀 전체 종목 안에서 매긴 상대강도 순위.
- 기간별 RS(rp: 1·3·6·12개월), 52주 저가대비 순위(plr, 상위 %), 지수 약세(bw: 비교 지수가 150일선 아래)도 붙인다.
- 분기 실적(er): 야후 분기 재무를 캐시(er.json)에 쌓아 최근 두 분기의 전년 같은 분기 대비 증가율을 붙인다.
"""
import datetime as dt
import json
import os
import sys
import time

import requests

UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126 Safari/537.36"}
EMAS = (20, 50, 200)
# 추세 딱지(정배열·크로스)를 붙이지 않는 항목: 변동성지수, 금리, 달러인덱스, 환율(=X)
NO_TREND = {"^VIX", "DGS2", "^TNX", "^TYX", "DX-Y.NYB", "T10Y2Y", "KR10Y2Y", "JP10Y2Y"}
HOSTS = ("query1.finance.yahoo.com", "query2.finance.yahoo.com")
# 일봉이 이보다 적으면 '자료 부족'으로 뺀다. 다만 상장 NEW_DAYS일 안의 신규 상장은 일봉 2개부터 차트를 그리고,
# 기간이 모자라 뜻이 없는 정배열·크로스 딱지는 붙이지 않는다(2026-11-26 사용자 요청, 11/19 상장한 Anthropic).
MIN_ROWS, NEW_DAYS = 30, 90


def fetch_raw(sym, session):
    last = None
    for attempt in range(4):
        host = HOSTS[attempt % 2]
        try:
            r = session.get(
                f"https://{host}/v8/finance/chart/{requests.utils.quote(sym)}",
                params={"range": "2y", "interval": "1d"}, headers=UA, timeout=20)
            if r.status_code == 200:
                res = r.json()["chart"]["result"]
                if res:
                    return res[0]
            last = f"HTTP {r.status_code}"
        except Exception as e:  # 네트워크 오류는 잠시 뒤 다시 시도
            last = repr(e)
        time.sleep(2 + 3 * attempt)
    raise RuntimeError(last)

# ── 야후에 없는 금리 자료(2026-12-16 사용자 요청) ──
# 야후 2YY=F(2년 금리선물)가 12월부터 하루치만 돌려줘 매 회차 '자료 부족'으로 빠졌다. 그래서
#  - 미국 2년물은 FRED DGS2(미 재무부 고시 금리), 미국 장단기 금리차는 FRED T10Y2Y(10년 − 2년)로 받는다.
#    FRED 는 하루 늦게 올라오는 날이 많아, FRED 마지막 날 뒤의 날짜만 네이버 채권 시세(로이터 호가)로 채운다.
#    다음 회차에 FRED 값이 올라오면 그 날은 FRED 값으로 바뀐다.
#  - 한국·일본 장단기 금리차(10년 − 2년)는 네이버 채권 시세 두 줄을 같은 날짜끼리 빼서 만든다.
# 종가만 있는 자료라 봉은 '전날 종가 → 오늘 종가'로 그린다(시가 = 전날 종가, 고가·저가 = 둘 중 큰 값·작은 값).
# 2026-12-19부터 fredgraph.csv 가 아카마이 차단(403)으로 막혀, 같은 연준의 ALFRED CSV(버전 지정 없으면 FRED 최신값과 같다)로 받는다.
FRED_CSV = "https://alfred.stlouisfed.org/graph/alfredgraph.csv?id={}&cosd={}"
NAVER_BOND = "https://api.stock.naver.com/marketindex/bond/{}/prices?page={}&pageSize=60"
ALT_DAYS = 760     # 야후 range=2y 와 비슷하게(EMA200 이 1년 차트 첫날부터 자리 잡게)
# FRED 는 브라우저처럼 꾸민 User-Agent 는 연결째 끊고, 직접 지은 이름은 응답을 미뤘다(2026-12-16 확인).
# requests 기본 User-Agent 로는 바로 받혀서 머리말을 따로 붙이지 않는다
FRED_UA = {}


def _get(session, url, timeout=40, headers=UA, tries=3):
    last = None
    for attempt in range(tries):
        try:
            r = session.get(url, headers=headers, timeout=timeout)
            if r.status_code == 200:
                return r
            last = f"HTTP {r.status_code}"
        except Exception as e:
            last = repr(e)
        time.sleep(2 + 3 * attempt)
    raise RuntimeError(last)


def fred_series(sid, session, today):
    """FRED 일별 값 {날짜: 값}. 휴일 빈칸('.' 또는 빈 값)은 뺀다."""
    start = today - dt.timedelta(days=ALT_DAYS)
    out = {}
    for line in _get(session, FRED_CSV.format(sid, start), headers=FRED_UA, timeout=30, tries=2).text.splitlines()[1:]:
        p = line.strip().split(",")
        if len(p) == 2 and p[1] not in ("", "."):
            try:
                out[dt.date.fromisoformat(p[0])] = float(p[1])
            except ValueError:
                pass
    if not out:
        raise RuntimeError(f"FRED {sid} 비어 있음")
    return out


def naver_bond(code, session, today):
    """네이버 채권 일별 종가 {그 시장 날짜: 값}. 한 쪽 60일씩, ALT_DAYS 만큼 거슬러 받는다."""
    start, out = today - dt.timedelta(days=ALT_DAYS), {}
    for page in range(1, 15):
        rows = _get(session, NAVER_BOND.format(code, page), timeout=20).json()
        for r in rows:
            try:
                out[dt.date.fromisoformat(r["localTradedAt"][:10])] = float(r["closePrice"])
            except (KeyError, ValueError, TypeError):
                pass
        if len(rows) < 60 or (out and min(out) <= start):
            break
        time.sleep(0.2)
    if not out:
        raise RuntimeError(f"네이버 {code} 비어 있음")
    return out


def naver_line(codes, session, today):
    """codes 가 하나면 그 값, 둘이면 첫째 − 둘째(같은 날짜만)."""
    a = naver_bond(codes[0], session, today)
    if len(codes) == 1:
        return a
    b = naver_bond(codes[1], session, today)
    return {d: round(a[d] - b[d], 4) for d in a if d in b}


def fetch_alt(src, session, today):
    """item['src'] 로 받은 금리 자료를 야후 chart 응답과 같은 모양으로 바꾼다(build 가 그대로 쓰게)."""
    line = None
    if "fred" in src:
        try:
            line = fred_series(src["fred"], session, today)
        except Exception as e:
            # FRED 가 막히거나 느리면(2026-11-16 시간 초과 전례) 네이버 채권 시세만으로 그린다
            if not src.get("fill"):
                raise
            print("FRED 실패, 네이버로 대신", src["fred"], e, file=sys.stderr)
    if line is not None and src.get("fill"):
        try:
            extra = naver_line(src["fill"], session, today)
            line.update({d: v for d, v in extra.items() if d > max(line)})
        except Exception as e:
            print("네이버 채움 실패", src["fred"], e, file=sys.stderr)
    if line is None:
        line = naver_line(src.get("naver") or src["fill"], session, today)
    days = sorted(d for d in line if d <= today)
    cl = [line[d] for d in days]
    op = [cl[0]] + cl[:-1]
    ts = [int(dt.datetime(d.year, d.month, d.day, tzinfo=dt.timezone.utc).timestamp()) for d in days]
    return {"meta": {"gmtoffset": 0}, "timestamp": ts,
            "indicators": {"quote": [{"open": op, "close": cl, "high": [max(a, b) for a, b in zip(op, cl)],
                                      "low": [min(a, b) for a, b in zip(op, cl)], "volume": [0] * len(cl)}]}}


def ema(values, span):
    k = 2 / (span + 1)
    out, prev = [], None
    for v in values:
        prev = v if prev is None else v * k + prev * (1 - k)
        out.append(prev)
    return out


def trend_flags(sym, closes, emas, hi, lo, new=False):
    """정배열: 종가 > EMA20 > EMA50 > EMA200 (차트에 그린 선 기준). 신규 상장(new)은 EMA200이 설익어 붙이지 않는다."""
    if new or sym in NO_TREND or sym.endswith("=X"):
        return {}
    c = closes[-1]
    al = c > emas[20][-1] > emas[50][-1] > emas[200][-1]
    # 골든·데드크로스(차트에 그린 EMA50과 EMA200 기준)
    #  발생: 최근 5거래일 안에 EMA50이 EMA200을 위로(gc) 또는 아래로(dc) 넘었다.
    #  임박: 아직 안 넘었지만 두 선의 간격이 EMA200의 1.5% 이내이고 5거래일 전보다 좁혀지고 있다(gs·ds).
    x = ""
    if len(closes) > 205:
        d0 = emas[50][-1] - emas[200][-1]
        d5 = emas[50][-6] - emas[200][-6]
        near = abs(d0) <= emas[200][-1] * 0.015
        if d0 > 0 >= d5:
            x = "gc"
        elif d0 < 0 <= d5:
            x = "dc"
        elif d0 < 0 and near and d0 > d5:
            x = "gs"
        elif d0 > 0 and near and d0 < d5:
            x = "ds"
    return {"al": al, "x": x}


def digits(price):
    return 2 if price >= 100 else 3 if price >= 10 else 4


def fill_gaps(raw, old, now):
    """야후가 빈칸으로 준 최근 봉을 메운다(raw 를 고쳐 돌려준다).

    야후는 아시아장이 끝난 뒤 밤사이에 마지막 거래일 종가를 빈칸으로 주는 날이 많다. 그래서 저녁 회차에 있던 봉이
    다음 날 아침 회차에서 사라져 아시아 종목이 날마다 하루씩 뒤로 갔다(2026-12-22 확인, 12/16~12/21 아침 회차 모두).
    - 이전 회차 자료(old)에 그날 봉이 있으면 그 봉을 쓴다. 겹치는 최근 날의 종가가 1% 넘게 다르면(분할 등) 쓰지 않는다.
    - 없으면 야후 meta 의 정규장 가격이 그날 것이고 장이 끝났을 때 그 값을 쓴다."""
    meta, q = raw["meta"], raw["indicators"]["quote"][0]
    ts, off = raw.get("timestamp") or [], meta.get("gmtoffset", 0)
    if len(ts) < 2:
        return raw
    day = lambda t: dt.datetime.fromtimestamp(t + off, dt.timezone.utc).strftime("%y%m%d")
    days = [day(t) for t in ts]
    was = {d: i for i, d in enumerate((old or {}).get("d") or [])}
    same = [(q["close"][i], old["c"][was[d]]) for i, d in enumerate(days) if q["close"][i] and d in was][-3:]
    trust = bool(same) and all(b and abs(a / b - 1) < 0.01 for a, b in same)
    reg = (meta.get("currentTradingPeriod") or {}).get("regular") or {}
    is_open = bool(reg) and reg.get("start", 0) <= now < reg.get("end", 0)
    price, at = meta.get("regularMarketPrice"), meta.get("regularMarketTime")
    for i in range(max(0, len(ts) - 6), len(ts)):
        if q["close"][i] is not None or days[i] in days[i + 1:]:
            continue
        if trust and days[i] in was:
            j = was[days[i]]
            for k, s in (("open", "o"), ("high", "h"), ("low", "l"), ("close", "c"), ("volume", "v")):
                q[k][i] = old[s][j]
        elif price and at and day(at) == days[i] and not is_open:
            q["close"][i] = price
            for k, s in (("high", "regularMarketDayHigh"), ("low", "regularMarketDayLow"), ("volume", "regularMarketVolume")):
                q[k][i] = q[k][i] if q[k][i] is not None else meta.get(s)
    # 빈칸조차 없이 그날 줄이 빠졌으면 이전 회차의 봉을 뒤에 잇는다
    if trust:
        for d in sorted(d for d in was if d > days[-1]):
            j = was[d]
            ts.append(int(dt.datetime.strptime(d, "%y%m%d").replace(tzinfo=dt.timezone.utc).timestamp()) - off)
            for k, s in (("open", "o"), ("high", "h"), ("low", "l"), ("close", "c"), ("volume", "v")):
                q[k].append(old[s][j])
    return raw


def build(item, raw, now):
    meta, q = raw["meta"], raw["indicators"]["quote"][0]
    off = meta.get("gmtoffset", 0)
    rows = []
    for i, ts in enumerate(raw.get("timestamp") or []):
        o, h, l, c, v = (q[k][i] for k in ("open", "high", "low", "close", "volume"))
        if c is None:
            continue
        o = c if o is None else o
        h = max(o, c) if h is None else h
        l = min(o, c) if l is None else l
        if item["y"].endswith("=X"):
            # 야후 환율 자료에는 튀는 꼬리가 섞여 있어, 몸통에서 2.5% 넘게 벗어난 꼬리는 잘라 낸다
            h = min(h, max(o, c) * 1.025)
            l = max(l, min(o, c) * 0.975)
        rows.append((ts, o, h, l, c, v or 0))
    first = meta.get("firstTradeDate")
    new = bool(first) and now - first < NEW_DAYS * 86400 and len(rows) < MIN_ROWS
    if len(rows) < (2 if new else MIN_ROWS):
        raise RuntimeError("자료 부족")
    # 진행 중인 봉 제거: 정규장이 열려 있고 마지막 봉이 그 장에 속하면 뺀다
    reg = (meta.get("currentTradingPeriod") or {}).get("regular") or {}
    if reg and reg.get("start", 0) <= now < reg.get("end", 0) and rows[-1][0] >= reg["start"]:
        rows.pop()
    if len(rows) < 2:
        raise RuntimeError("자료 부족")
    closes = [r[4] for r in rows]
    emas = {n: ema(closes, n) for n in EMAS}
    last_day = dt.datetime.fromtimestamp(rows[-1][0] + off, dt.timezone.utc).date()
    try:
        cut = last_day.replace(year=last_day.year - 1)
    except ValueError:
        cut = last_day.replace(year=last_day.year - 1, day=28)
    days = [dt.datetime.fromtimestamp(r[0] + off, dt.timezone.utc).date() for r in rows]
    start = next(i for i, d in enumerate(days) if d > cut)
    dg = item.get("dg") or digits(closes[-1])
    rd = lambda xs: [round(x, dg) for x in xs[start:]]
    win = closes[start:]
    hi, lo = max(win), min(win)
    # 금리차(u: bp)는 0 근처를 오가고 음수도 돼 % 변화가 뜻이 없다. 오늘 변화·고점·저점 거리를 bp(0.01%p)로 적는다
    if item.get("u") == "bp":
        chg = round((win[-1] - win[-2]) * 100, 1)
        ph, pl = round((win[-1] - hi) * 100, 1), round((win[-1] - lo) * 100, 1)
    else:
        chg = round((win[-1] / win[-2] - 1) * 100, 2)
        ph, pl = round((win[-1] / hi - 1) * 100, 1), round((win[-1] / lo - 1) * 100, 1)
    return {
        "y": item["y"], "n": item["n"], "b": item.get("b", ""), "t": item.get("t", []), "k": item.get("k", ""), "dg": dg,
        **({"tv": item["tv"]} if item.get("tv") else {}),  # TradingView 기호(카드의 'TV ↗' 단추)
        "d": [d.strftime("%y%m%d") for d in days[start:]],
        "o": rd([r[1] for r in rows]), "h": rd([r[2] for r in rows]),
        "l": rd([r[3] for r in rows]), "c": rd(closes),
        "v": [int(r[5]) for r in rows[start:]],
        "e": {str(n): rd(emas[n]) for n in EMAS},
        "hi": round(hi, dg), "lo": round(lo, dg),
        "ph": ph, "pl": pl, "chg": chg, **({"u": item["u"]} if item.get("u") else {}),
        **({"nl": len(rows)} if new else {}),  # 신규 상장: 상장 뒤 거래일 수
        **trend_flags(item["y"], closes, emas, hi, lo, new),
    }


def search_index(tabs):
    """차트북 검색용 색인: 탭을 열지 않아도 모든 종목을 찾게 한다.
    한 줄 = [야후기호, 이름, 한글 이름, 별칭('|'로 잇기), 딱지(' · '로 잇기), 탭 id, 섹터 이름]."""
    return [[it["y"], it["n"], it.get("kn", ""), "|".join(it.get("al", [])), " · ".join(it.get("t", [])),
             tab["id"], sec["name"]]
            for tab in tabs for sec in tab["sections"] for it in sec["items"]]


def is_stock(tab_id, sym):
    """RS 등급을 매길 대상: 지수·매크로 탭이 아니고, 지수(^)·금리·환율·선물(=)이 아닌 종목."""
    return tab_id != "macro" and not sym.startswith("^") and "=" not in sym and sym not in NO_TREND


# ── RS 등급: 자기 상장 시장 지수보다 얼마나 강한지 (2026-11-20 사용자 요청으로 바꿈) ──
# 예전에는 종목 자체 수익률을 차트북 전체에서 줄 세워 나라 장세가 그대로 묻어났다(그날 한국 평균 37, 미국 57).
# 이제 종목 ÷ 상장 시장 지수(RS선)의 가중 수익률로 매긴다. 비교 지수가 없는 시장(유럽 등)은 매기지 않는다.
BENCH = {"KS": "^KS11", "KQ": "^KQ11", "T": "^N225", "TW": "^TWII", "TWO": "^TWII", "HK": "^HSI",
         "SS": "000001.SS", "SZ": "000001.SS"}
RS_BACK = 20  # RS 변화를 보는 거래일
RS_HIST = 60  # 날짜별 RS 등급을 남기는 거래일 수(2026-11-28: RS 80 이상 20·50거래일 유지 확인용)
RS_KEEP, RS_LONG = 80, 120  # 텔레그램용 유지 일수(rk)는 화면보다 길게 120거래일까지 센다(2026-12-22)
# 화면의 RS선 칸 제목에 쓰는 비교 지수 이름
BENCH_NAME = {"^GSPC": "S&P500", "^KS11": "코스피", "^KQ11": "코스닥", "^N225": "닛케이225", "^TWII": "대만 가권",
              "^HSI": "항셍", "000001.SS": "상하이종합"}


def bench_of(sym):
    """상장 시장의 비교 지수. 접미사가 없으면 미국(S&P500), 표에 없는 시장이면 None."""
    return BENCH.get(sym.rsplit(".", 1)[1]) if "." in sym else "^GSPC"


def rs_line(it, bench):
    """종목 종가 ÷ 같은 날(없으면 직전 거래일) 지수 종가. 날짜 칸이 없으면 끝에서부터 맞춘다."""
    if not bench:
        return None
    if it.get("d") and bench.get("d"):
        out, j = [], -1
        for d, c in zip(it["d"], it["c"]):
            while j + 1 < len(bench["d"]) and bench["d"][j + 1] <= d:
                j += 1
            out.append(c / bench["c"][j] if j >= 0 and c and bench["c"][j] else None)
        return out
    bc = bench["c"][-len(it["c"]):]
    return [c / b if c and b else None for c, b in zip(it["c"][-len(bc):], bc)]


def rs_score(closes):
    """IBD 방식 가중 수익률: 3개월 40%, 6·9·12개월 각 20%. 저장된 1년 치 값으로 계산한다."""
    n = len(closes)
    if n < 64 or not closes[-1]:
        return None
    ret = lambda k: closes[-1] / closes[max(0, n - 1 - k)] - 1 if closes[max(0, n - 1 - k)] else 0
    return 0.4 * ret(63) + 0.2 * ret(126) + 0.2 * ret(189) + 0.2 * ret(n - 1)


def period_ret(ln, k):
    """RS선의 k거래일 변화율. k가 None이면 저장된 첫 값(약 1년 전)부터. 자료가 모자라면 None."""
    pts = [x for x in ln if x]
    if not pts:
        return None
    if k is None:
        return pts[-1] / pts[0] - 1 if len(pts) >= 200 else None
    if len(ln) <= k or not ln[-1 - k]:
        return None
    return ln[-1] / ln[-1 - k] - 1


RS_PERIODS = (21, 63, 126, None)  # 기간별 RS 등급: 1·3·6·12개월(2026-12-04 사용자 요청)
SMA_IDX = 150                      # 지수 약세 판정: 지수 종가가 150일 단순이동평균 아래


def bench_weak(b):
    """비교 지수 마지막 종가가 150일 단순이동평균 아래이면 True. 자료가 모자라면 None."""
    c = [x for x in (b or {}).get("c") or [] if x]
    if len(c) < SMA_IDX:
        return None
    return c[-1] < sum(c[-SMA_IDX:]) / SMA_IDX


def _grade(pairs):
    pairs = sorted((p for p in pairs if p[0] is not None), key=lambda x: x[0])
    n = len(pairs)
    return {id(it): 99 if n == 1 else 1 + round(98 * i / (n - 1)) for i, (_, it) in enumerate(pairs)}


def add_rs(tabs_out):
    """종목마다 rs(1~99, 시장 지수 대비 강도), rsd(20거래일 전 등급과의 차이), rsh(RS선이 1년 신고가면 True)를 붙인다.
    화면의 RS선 칸을 위해 rl(RS선, 저장된 첫 값 = 100, 종가와 같은 길이)과 rb(비교 지수 이름)도 붙인다(2026-11-21).
    rg 는 최근 60거래일 날짜별 RS 등급이다(RS 80 이상 유지 일수·RS선 색칠용, 2026-11-28).
    rk 는 RS 80 이상을 며칠째 지키는지(최대 120거래일, 2026-12-22 텔레그램용)다.
    대상이 아닌 항목은 이 칸들을 지운다."""
    bench = {it["y"]: it for tab_id, sections in tabs_out for s in sections for it in s["items"]
             if it["y"] in BENCH.values() or it["y"] == "^GSPC"}
    lines = []
    for tab_id, sections in tabs_out:
        for s in sections:
            for it in s["items"]:
                for k in ("rs", "rsd", "rsh", "rl", "rb", "rg", "rk", "rp", "plr", "bs", "bw"):
                    it.pop(k, None)
                if is_stock(tab_id, it["y"]):
                    ln = rs_line(it, bench.get(bench_of(it["y"])))
                    if ln and ln[-1]:
                        lines.append((ln, it))
    now = _grade((rs_score(ln), it) for ln, it in lines)
    old = _grade((rs_score(ln[:-RS_BACK]), it) for ln, it in lines)
    # 날짜별 등급: k 거래일 전까지의 RS선만으로 그날 전체 종목을 다시 줄 세운다(20일 전 등급과 같은 방식)
    hist = [now] + [_grade((rs_score(ln[:-k]), it) for ln, it in lines if len(ln) > k) for k in range(1, RS_LONG)]
    # 기간별 RS(rp): RS선의 1·3·6·12개월 변화를 각각 전체 종목 안에서 1~99로 줄 세운다. 매길 수 없는 기간은 None
    per = [_grade((period_ret(ln, k), it) for ln, it in lines) for k in RS_PERIODS]
    # 52주 저가대비 순위(plr): 52주 최저 종가 대비 상승률(pl)이 전체 종목 가운데 상위 몇 %인지(작을수록 많이 오름)
    pls = sorted((it["pl"] for _, it in lines if it.get("pl") is not None), reverse=True)
    weak = {b: bench_weak(bench.get(b)) for b in set(bench_of(it["y"]) for _, it in lines)}
    for ln, it in lines:
        if id(it) not in now:
            continue
        it["rs"] = now[id(it)]
        if id(it) in old:
            it["rsd"] = it["rs"] - old[id(it)]
        it["rsh"] = ln[-1] >= max(x for x in ln if x)
        it["rl"] = rs_store(ln, len(it["c"]))
        # rg: 최근 RS_HIST 거래일의 RS 등급(오래된 날 → 오늘, 마지막 값 = rs). 등급을 못 매긴 날은 None
        it["rg"] = [hist[k].get(id(it)) for k in range(min(RS_HIST, len(ln)) - 1, -1, -1)]
        it["rk"] = next((k for k in range(RS_LONG) if (hist[k].get(id(it)) or 0) < RS_KEEP), RS_LONG)
        it["rb"] = BENCH_NAME.get(bench_of(it["y"]), "")
        it["bs"] = bench_of(it["y"])
        rp = [g.get(id(it)) for g in per]
        if any(x is not None for x in rp):
            it["rp"] = rp
        if it.get("pl") is not None and pls:
            # 같은 값이 여럿이면 가장 앞 등수로 본다. 1등이면 상위 0.1%처럼 0보다 크게 남긴다
            k = next(i for i, v in enumerate(pls) if v <= it["pl"])
            it["plr"] = round(max(0.1, (k + 1) / len(pls) * 100), 1)
        if weak.get(it["bs"]):
            it["bw"] = True
    return len(now)


def rs_store(ln, n):
    """RS선을 화면용으로 줄인다: 첫 값을 100으로 맞춰 소수 한 자리, 종가 수(n)에 맞춰 앞을 빈칸(None)으로 채운다."""
    base = next(x for x in ln if x)
    out = [round(x / base * 100, 1) if x else None for x in ln]
    return [None] * (n - len(out)) + out[-n:]


# ── 인더스트리 액션: 종목이 속한 업종이 시장 상황판(docs/data/<시장>.json)에서 상위권인지 본다 ──
# 2026-11-20 사용자 결정. 옛 방식(차트북에 담은 같은 딱지 종목 3개 이상끼리 비교)은 표본이 적어 흔들렸고,
# 지난 8개월 동안 묶음의 평균 48%를 액션으로 잡아 가려내지 못했다. 상황판은 한국·미국·일본 세부 산업을
# 업종마다 여러 종목으로 계산해 매일 순위를 매긴다. 상위권 = 종합 순위 상위 25%(상황판의 top).
# 상황판에 없는 종목(중국·대만 전부, 미국 일부)은 판정하지 않는다(사용자 결정).
FLOW_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "docs", "data")
FLOW_MARKETS = ("KR", "US", "JP")
FLOW_MAX_AGE = 7  # 기준일이 이보다 오래된 시장 자료는 쓰지 않는다(일)
IA_NEW = 5        # 상위권에 든 지 이 거래일 이내면 새로 들어온 것으로 표시


def load_flow(flow_dir=FLOW_DIR, today=None):
    """티커 → [업종 정보] 표. 업종 정보 = {m: 시장, g: 업종 이름, k: 순위, of: 업종 수, d: 상위권 연속 거래일, b: 50일선 위 종목 %}."""
    today = today or dt.date.today()
    out = {}
    for mk in FLOW_MARKETS:
        try:
            data = json.load(open(os.path.join(flow_dir, f"{mk}.json"), encoding="utf-8"))
            if (today - dt.date.fromisoformat(data["basis_date"])).days > FLOW_MAX_AGE:
                print("상황판 자료가 오래됨", mk, data["basis_date"], file=sys.stderr)
                continue
        except Exception as e:
            print("상황판 자료 못 읽음", mk, e, file=sys.stderr)
            continue
        for ind in data["items"]:
            if not ind.get("top") or ind.get("rank") is None:
                continue
            info = {"m": mk, "g": ind["name"], "k": int(ind["rank"]), "of": len(data["items"]),
                    "d": int(ind.get("streak") or 0)}
            if ind.get("breadth50") is not None:
                info["b"] = round(ind["breadth50"])
            for mem in ind.get("members") or []:
                if mem.get("ticker"):
                    out.setdefault(mem["ticker"], []).append(info)
    return out


def add_ia(tabs_out, flow=None):
    """상황판 상위권 업종에 든 종목에 ia(업종 정보, 여러 업종이면 순위가 가장 높은 것)를 붙인다. 붙인 종목 수를 돌려준다."""
    flow = load_flow() if flow is None else flow
    found = 0
    for tab_id, sections in tabs_out:
        for s in sections:
            for it in s["items"]:
                it.pop("ia", None)
                if not is_stock(tab_id, it["y"]) or it["y"] not in flow:
                    continue
                it["ia"] = dict(min(flow[it["y"]], key=lambda x: x["k"]))
                found += 1
    return found


# ── 분기 실적(2026-12-04 사용자 요청): 최근 두 분기의 매출·영업이익·순이익을 1년 전 같은 분기와 비교한다 ──
# 야후 분기 재무(fundamentals-timeseries)는 최근 5개 분기만 줘서 직전 분기의 1년 전 값이 없다.
# 그래서 받은 분기를 캐시(er.json, watchlist-data 브랜치)에 계속 쌓는다. 한 번 실적 시즌을 지나면 두 분기가 다 찬다.
# 실적은 분기에 한 번 바뀌니 종목마다 ER_DAYS일에 한 번만 다시 받고, 한 회차에 ER_CAP개까지만 받는다.
ER_TYPES = ("quarterlyTotalRevenue", "quarterlyOperatingIncome", "quarterlyNetIncome")
ER_DAYS, ER_CAP, ER_KEEP = 7, 700, 12


def fetch_fin(sym, session):
    """야후 분기 재무 → {"YYYY-MM-DD": [매출, 영업이익, 순이익]}(없는 값은 None). 실패하면 예외."""
    now = int(time.time())
    r = session.get(f"https://{HOSTS[1]}/ws/fundamentals-timeseries/v1/finance/timeseries/{requests.utils.quote(sym)}",
                    params={"type": ",".join(ER_TYPES), "period1": now - 86400 * 800, "period2": now},
                    headers=UA, timeout=20)
    r.raise_for_status()
    out = {}
    for res in r.json()["timeseries"]["result"] or []:
        t = (res.get("meta") or {}).get("type", [""])[0]
        if t not in ER_TYPES:
            continue
        for x in res.get(t) or []:
            if x and x.get("asOfDate") and (x.get("reportedValue") or {}).get("raw") is not None:
                out.setdefault(x["asOfDate"], [None, None, None])[ER_TYPES.index(t)] = x["reportedValue"]["raw"]
    return out


def growth(cur, old):
    """전년 같은 분기 대비 증가율(%). 흑자에서 적자로 바뀌면 '적전', 적자에서 흑자로 바뀌면 '흑전', 둘 다 적자면 '적지'."""
    if cur is None or old is None:
        return None
    if old > 0:
        return round((cur / old - 1) * 100, 1) if cur > 0 else "적전"
    if cur > 0:
        return "흑전"
    return "적지" if cur < 0 and old < 0 else None


def q_label(day):
    """분기 이름: 3·6·9·12월 결산이면 '26년 3분기', 아니면 결산 달로 '26년 7월 결산'."""
    y, m = int(day[2:4]), int(day[5:7])
    return f"{y}년 {m // 3}분기" if m % 3 == 0 else f"{y}년 {m}월 결산"


def er_of(quarters):
    """쌓인 분기 값으로 화면용 실적 칸을 만든다. 최근 분기와 직전 분기 각각 1년 전 같은 분기(350~380일 전)와 비교한다.
    두 분기 모두 매출·영업이익 증가율이 숫자이고 둘 다 직전 분기보다 커졌으면 ac(실적 가속) = True."""
    days = sorted(quarters)
    rows = []
    for d in reversed(days):
        t = dt.date.fromisoformat(d)
        base = next((b for b in days if 350 <= (t - dt.date.fromisoformat(b)).days <= 380), None)
        if base is None:
            rows.append({"q": q_label(d)})
        else:
            cur, old = quarters[d], quarters[base]
            rows.append({"q": q_label(d), **{k: g for k, g in zip("son", (growth(cur[i], old[i]) for i in range(3)))
                                             if g is not None}})
        if len(rows) == 2:
            break
    if not rows or len(rows[0]) == 1:
        return None
    out = dict(rows[0])
    if len(rows) > 1 and len(rows[1]) > 1:
        out["p"] = rows[1]
        a, b = rows[0], rows[1]
        num = lambda x: isinstance(x, (int, float))
        if all(num(a.get(k)) and num(b.get(k)) and a[k] > b[k] and a[k] > 0 for k in "so"):
            out["ac"] = True
    return out


def refresh_er(syms, cache, session, today, cap=ER_CAP):
    """캐시에서 오래된 종목부터 cap개까지 다시 받는다. 받은 분기는 캐시의 옛 분기와 합친다. 받은 수와 실패 수를 돌려준다."""
    due = [y for y in syms if (cache.get(y) or {}).get("t", "") <= (today - dt.timedelta(days=ER_DAYS)).isoformat()]
    due.sort(key=lambda y: (cache.get(y) or {}).get("t", ""))
    got = bad = 0
    for y in due[:cap]:
        try:
            q = fetch_fin(y, session)
        except Exception as e:
            bad += 1
            print("실적 실패", y, str(e)[:60], file=sys.stderr)
            time.sleep(1)
            continue
        old = (cache.get(y) or {}).get("q") or {}
        merged = {**old, **{d: [v if v is not None else (old.get(d) or [None] * 3)[i] for i, v in enumerate(x)]
                            for d, x in q.items()}}
        cache[y] = {"t": today.isoformat(), "q": {d: merged[d] for d in sorted(merged)[-ER_KEEP:]}}
        got += 1
        time.sleep(0.2)
    return got, bad


def add_er(tabs_out, cache):
    """캐시의 분기 값으로 종목마다 er(실적 칸)을 붙인다. 붙인 종목 수를 돌려준다."""
    n = 0
    for tab_id, sections in tabs_out:
        for s in sections:
            for it in s["items"]:
                it.pop("er", None)
                q = (cache.get(it["y"]) or {}).get("q")
                if is_stock(tab_id, it["y"]) and q:
                    e = er_of(q)
                    if e:
                        it["er"] = e
                        n += 1
    return n


KST = dt.timezone(dt.timedelta(hours=9))


def slot_start(now):
    """갱신 회차의 시작 시각. 아침 회차(06:10 KST, 미국장 마감 뒤)와 저녁 회차(17:40 KST, 아시아장 마감 뒤)."""
    morning = now.replace(hour=6, minute=10, second=0, microsecond=0)
    evening = now.replace(hour=17, minute=40, second=0, microsecond=0)
    if now >= evening:
        return evening
    if now >= morning:
        return morning
    return evening - dt.timedelta(days=1)


def is_fresh(meta, now):
    """이번 회차에 이미 갱신했고 실패가 3개 이하이면 다시 받을 필요가 없다."""
    done = dt.datetime.strptime(meta["updated"], "%Y-%m-%d %H:%M").replace(tzinfo=KST)
    return done >= slot_start(now) and len(meta.get("failed") or []) <= 3


# ── 저장 모양 줄이기(2026-11-24 사용자 요청: 화면이 가볍게) ──
# 자료 파일의 40% 넘게가 EMA 세 줄과 날짜였다. 파일에 쓸 때만 줄이고, 화면(index.html 의 unpack)과
# 다음 회차의 이전자료 읽기(unpack)가 원래 모양으로 되돌린다.
# - EMA: 첫 값만 es 에 남긴다. 나머지는 e[i] = c[i]·k + e[i-1]·(1-k) 로 종가에서 다시 계산된다(k = 2/(n+1)).
# - 날짜: 첫날 d0(YYMMDD)과 그 뒤 날마다 며칠 뒤인지(dd)만 남긴다.
def _ymd(s):
    return dt.date(2000 + int(s[:2]), int(s[2:4]), int(s[4:6]))


def pack(it):
    out = dict(it)
    e, d = out.pop("e", None), out.pop("d", None)
    if e:
        out["es"] = {k: v[0] for k, v in e.items() if v}
    if d:
        days = [_ymd(x) for x in d]
        out["d0"] = d[0]
        out["dd"] = [(b - a).days for a, b in zip(days, days[1:])]
    return out


def unpack(it):
    if "es" in it and "e" not in it:
        e = {}
        for k, v0 in it.pop("es").items():
            a, prev, line = 2 / (int(k) + 1), v0, [v0]
            for c in it["c"][1:]:
                prev = c * a + prev * (1 - a)
                line.append(round(prev, it.get("dg", 2)))
            e[k] = line
        it["e"] = e
    if "d0" in it and "d" not in it:
        day, out = _ymd(it["d0"]), [it.pop("d0")]
        for g in it.pop("dd", []):
            day += dt.timedelta(days=g)
            out.append(day.strftime("%y%m%d"))
        it["d"] = out
    return it


def tab_summary(sections):
    its = [it for s in sections for it in s["items"]]
    return {"al": sum(1 for x in its if x.get("al")),
            "g": sum(1 for x in its if x.get("x") in ("gc", "gs")),
            "d": sum(1 for x in its if x.get("x") in ("dc", "ds")),
            "up": sum(1 for x in its if x.get("u") != "bp" and x.get("chg", 0) >= 5),
            "dn": sum(1 for x in its if x.get("u") != "bp" and x.get("chg", 0) <= -5)}


def telegram_picks(tabs, tabs_out):
    """텔레그램 글 재료(섹터 점검·새 신호·RS 유지 기간). 실패해도 차트 자료는 그대로 올린다."""
    try:
        from watchlist_signals import picks
        return picks(tabs_out, {it["y"]: it.get("kn", "") for tab in tabs for sec in tab["sections"] for it in sec["items"]})
    except Exception as e:  # noqa: BLE001
        print("텔레그램 재료 계산 실패:", type(e).__name__, e, file=sys.stderr)
        return {}


def main():
    tabs_path, out_dir = sys.argv[1], sys.argv[2]
    prev_dir = sys.argv[3] if len(sys.argv) > 3 else None
    kst_now = dt.datetime.now(KST)
    # 이번 회차(아침 06:10, 저녁 17:40 KST 이후)에 이미 갱신했다면 다시 받지 않는다. FORCE=1 이면 무조건 받는다.
    if prev_dir and os.environ.get("FORCE") != "1":
        try:
            m = json.load(open(os.path.join(prev_dir, "meta.json"), encoding="utf-8"))
            if is_fresh(m, kst_now):
                print("이미 최신:", m["updated"])
                return
        except (OSError, ValueError, KeyError):
            pass
    os.makedirs(out_dir, exist_ok=True)
    tabs = json.load(open(tabs_path, encoding="utf-8"))
    # 세부 딱지(둘째 이후 딱지) 설명: 딱지 → 한 문장. 섹터마다 그 섹터에 쓰인 것만 붙인다(2026-11-24)
    tags_path = os.path.join(os.path.dirname(tabs_path), "watchlist_tags.json")
    tagdesc = json.load(open(tags_path, encoding="utf-8")) if os.path.exists(tags_path) else {}
    session = requests.Session()
    now = int(time.time())
    failed, summary, total, tabs_out = [], [], 0, []
    for tab in tabs:
        prev = {}
        if prev_dir:
            p = os.path.join(prev_dir, f"{tab['id']}.json")
            if os.path.exists(p):
                for s in json.load(open(p, encoding="utf-8"))["sections"]:
                    prev.update({it["y"]: unpack(it) for it in s["items"]})
        sections = []
        for sec in tab["sections"]:
            items = []
            for item in sec["items"]:
                total += 1
                try:
                    raw = fetch_alt(item["src"], session, kst_now.date()) if item.get("src") else fetch_raw(item["y"], session)
                    items.append(build(item, raw if item.get("src") else fill_gaps(raw, prev.get(item["y"]), now), now))
                except Exception as e:
                    failed.append({"y": item["y"], "n": item["n"], "why": str(e)[:80]})
                    if item["y"] in prev:
                        old = prev[item["y"]]
                        old["stale"] = True
                        old.update({k: item.get(k, d) for k, d in (("n", ""), ("b", ""), ("t", []), ("k", ""))})
                        items.append(old)
                    print("실패", item["y"], e, file=sys.stderr)
                time.sleep(0.25)
            # 하부섹터 묶음 정의(딱지 첫 단어 → 한두 문장). 화면의 '묶음 정의 보기' 표에 쓴다(2026-11-21)
            used = {t for it in sec["items"] for t in (it.get("t") or [])[1:] if t in tagdesc}
            sections.append({"name": sec["name"], "items": items, **({"groups": sec["groups"]} if sec.get("groups") else {}),
                             **({"tagd": {t: tagdesc[t] for t in sorted(used)}} if used else {})})
        tabs_out.append((tab["id"], sections))
    # RS 등급은 모든 탭을 다 받은 뒤 전체 종목 안에서 한 번에 매긴다
    print("RS 등급 대상", add_rs(tabs_out))
    print("인더스트리 액션 종목", add_ia(tabs_out))
    # 분기 실적: 이전 회차 캐시를 이어받아 오래된 종목만 다시 받는다(NO_ER=1 이면 받지 않고 캐시만 쓴다)
    cache = {}
    if prev_dir and os.path.exists(os.path.join(prev_dir, "er.json")):
        try:
            cache = json.load(open(os.path.join(prev_dir, "er.json"), encoding="utf-8"))
        except ValueError:
            cache = {}
    if os.environ.get("NO_ER") != "1":
        syms = [it["y"] for tab_id, sections in tabs_out for s in sections for it in s["items"] if is_stock(tab_id, it["y"])]
        print("실적 받음·실패", refresh_er(list(dict.fromkeys(syms)), cache, session, kst_now.date()))
    print("실적 붙인 종목", add_er(tabs_out, cache))
    with open(os.path.join(out_dir, "er.json"), "w", encoding="utf-8") as f:
        json.dump(cache, f, ensure_ascii=False, separators=(",", ":"))
    for tab, (_, sections) in zip(tabs, tabs_out):
        with open(os.path.join(out_dir, f"{tab['id']}.json"), "w", encoding="utf-8") as f:
            json.dump({"id": tab["id"], "title": tab["title"],
                       "sections": [{**s, "items": [pack(it) for it in s["items"]]} for s in sections]}, f,
                      ensure_ascii=False, separators=(",", ":"))
        summary.append({"id": tab["id"], "title": tab["title"],
                        "count": sum(len(s["items"]) for s in sections), **tab_summary(sections)})
    kst = dt.datetime.now(KST)
    with open(os.path.join(out_dir, "meta.json"), "w", encoding="utf-8") as f:
        json.dump({"updated": kst.strftime("%Y-%m-%d %H:%M"), "tabs": summary,
                   "total": total, "failed": failed, "picks": telegram_picks(tabs, tabs_out),
                   "index": search_index(tabs)}, f, ensure_ascii=False, indent=1)
    print(f"완료: {total}개 중 실패 {len(failed)}개")
    # 절반 넘게 실패하면 갱신 실패로 처리해 어제 페이지를 지키게 한다
    if total and len(failed) > total / 2:
        sys.exit(1)


if __name__ == "__main__":
    main()
