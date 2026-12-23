"""미국 물가·고용(고통지수) → docs/data/us_econ.json

자료: 세인트루이스 연준 FRED 값(2026-12-19부터 ALFRED 공개 CSV로 받음, API 키 필요 없음).
발표 주기: CPI(매월 중순), 고용보고서·실업률(매월 첫 금요일), PCE(매월 말), 구인건수(JOLTS, 매월 초),
신규·계속 실업수당 청구(매주 목요일). 모두 미국 동부 08:30(한국 21:30~22:30) 발표.
→ .github/workflows/us-econ.yml 이 매일 밤·아침에 돌린다.

python scripts/us_econ.py            # 수집 + 저장
python scripts/us_econ.py --dry-run  # 저장하지 않고 요약만
"""
import csv
import io
import json
import sys
import time
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "docs" / "data" / "us_econ.json"
KST = timezone(timedelta(hours=9))
# FRED는 브라우저인 척하는 User-Agent(Mozilla/…)를 막는다 → 봇 이름 그대로 밝힌다
UA = {"User-Agent": "industry-strength-bot/1.0 (+https://github.com/dhandori/industry-strength)"}
KEEP_FROM = "1990-01-01"   # 월별 지표는 1990년부터(장기로 봐야 함, 2026-10-31). 고통지수는 전체 역사
TREASURY_FROM = "2014-01-01"   # 국채 금리(매일)는 파일이 너무 커지지 않게 2014년부터


def fred(series_id):
    # 2026-11-11: GitHub 서버 쪽 캐시가 10월 CPI 발표(11/10) 뒤 15시간 넘게 9월 파일을 돌려줬다.
    # 주소에 매번 다른 값(_=시각)을 붙이고 no-cache를 요청해 늘 원본을 받는다(FRED는 모르는 값은 무시한다).
    # 2026-12-19부터 fredgraph.csv 가 아카마이 차단(403)으로 막혀, 같은 연준의 ALFRED CSV(버전 지정 없으면 FRED 최신값과 같다)로 받는다.
    url = f"https://alfred.stlouisfed.org/graph/alfredgraph.csv?id={series_id}&_={int(time.time())}"
    for i in range(3):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={**UA, "Cache-Control": "no-cache", "Pragma": "no-cache"}), timeout=60) as r:
                rows = list(csv.reader(io.StringIO(r.read().decode("utf-8"))))
            # 연속 요청이 많으면 FRED가 CSV 대신 차단 화면(HTML)을 준다 → 실패로 보고 다시 받는다
            if not rows or not rows[0] or rows[0][0] != "observation_date":
                raise ValueError(f"{series_id}: CSV가 아님")
            time.sleep(0.4)
            break
        except Exception:  # noqa: BLE001
            if i == 2:
                raise
            time.sleep(5 * (i + 1))
    out = []
    for row in rows[1:]:
        if len(row) != 2:
            continue
        d, v = row
        try:
            out.append((d, float(v)))
        except ValueError:   # 빈 값('.')은 건너뜀
            pass
    return out


EST = set()   # 1년 전 값을 앞뒤 달로 메워 계산한(추정) 날짜


def _month(d, k):
    y, mo = int(d[:4]), int(d[5:7]) + k
    y, mo = y + (mo - 1) // 12, (mo - 1) % 12 + 1
    return f"{y:04d}-{mo:02d}-01"


def yoy(s):
    """월별 지수 → 전년 같은 달 대비 %.
    1년 전 같은 달 값이 없으면(2025년 10월 CPI는 미국 정부 셧다운으로 발표되지 않았다) 앞뒤 달의 기하평균으로 메워 계산하고
    그 날짜를 EST 에 적는다(화면에 '추정'). 2026-11-11: 이 빈칸 때문에 2026년 10월 CPI가 통째로 빠져 있었다."""
    m = dict(s)
    out = []
    for d, v in s:
        y = f"{int(d[:4]) - 1}{d[4:]}"
        base = m.get(y)
        if not base and d[8:] == "01":
            a, b = m.get(_month(y, -1)), m.get(_month(y, 1))
            if a and b:
                base = (a * b) ** 0.5
                EST.add(d)
        if base:
            out.append((d, round((v / base - 1) * 100, 2)))
    return out


def ann3(s):
    """월별 지수 → 최근 3개월 변화를 연율로(물가가 지금 얼마나 빨리 오르는지)."""
    return [(s[i][0], round(((s[i][1] / s[i - 3][1]) ** 4 - 1) * 100, 2)) for i in range(3, len(s))]


def diff(s, scale=1):
    return [(s[i][0], round((s[i][1] - s[i - 1][1]) * scale, 1)) for i in range(1, len(s))]


def avg(s, n):
    return [(s[i][0], round(sum(v for _, v in s[i - n + 1:i + 1]) / n, 2)) for i in range(n - 1, len(s))]


def mom_of(s):
    """BLS가 매달 공식 발표하는 전월 대비(계절조정, 소수 한 자리)와 그 달. 1년 전 자료가 없어도 늘 나온다."""
    m = dict(s)
    d, v = s[-1]
    y, mo = int(d[:4]), int(d[5:7]) - 1
    pd = f"{y - (mo == 0):04d}-{(mo - 1) % 12 + 1:02d}-01"
    return {"mom": round((v / m[pd] - 1) * 100, 1), "mom_date": d} if m.get(pd) else {}


# 화면 지표 → 원자료(FRED). 원자료에 새 값이 있는데 지표가 따라가지 못하면 '누락'(2026-11-11 사용자: 지표가 나왔는데 빠지는 일 없게)
SOURCE = {"cpi": ["CPIAUCSL"], "core_cpi": ["CPILFESL"], "core_pce": ["PCEPILFE"],
          "unrate": ["UNRATE", "SAHMREALTIME"], "payrolls": ["PAYEMS"], "claims": ["ICSA"],
          "cont_claims": ["CCSA"], "vu": ["JTSJOL", "UNEMPLOY"]}
# 관측일이 이보다 오래되면 '늦음 의심'(발표가 늦거나 수집이 멈춘 것). 월별 지표는 관측 달 1일 기준이라 넉넉히 잡는다.
# 2026-12-04: CPI는 다음 달 10~15일 발표(관측 달 1일에서 70~75일 뒤)라 50일이면 매달 20일쯤부터 발표일까지 헛경고가 났다 → 80일.
MAX_AGE = {"cpi": 80, "core_cpi": 80, "core_pce": 95, "unrate": 75, "payrolls": 75,
           "claims": 14, "cont_claims": 21, "vu": 100}


def guard(raw, data, today):
    """지표가 원자료보다 뒤처지거나(누락) 너무 오래됐으면(늦음) 경고 목록을 만든다. 누락이 있으면 실행을 실패로 끝낸다."""
    warn, gaps = [], []
    for i in data["indicators"]:
        src = SOURCE.get(i["key"], [])
        newest = min((raw[k][-1][0] for k in src if raw.get(k)), default=None)
        if newest and i["date"] < newest:
            gaps.append(i["key"])
            warn.append({"kind": "gap", "key": i["key"], "msg": f"{i['key']}: 원자료는 {newest}까지 나왔는데, 계산에서 빠져 화면에는 {i['date']} 수치가 그대로 있습니다."})
        age = (today - datetime.strptime(i["date"], "%Y-%m-%d").date()).days
        if age > MAX_AGE.get(i["key"], 120):
            warn.append({"kind": "stale", "key": i["key"], "msg": f"{i['key']}: 마지막 자료가 {i['date']}({age}일 전) 것입니다. 발표가 늦어졌는지, 수집이 멈췄는지 확인해야 합니다."})
    m = data["misery"]
    if m["date"] < min(raw["CPIAUCSL"][-1][0], raw["UNRATE"][-1][0]):
        gaps.append("misery")
        warn.append({"kind": "gap", "key": "misery", "msg": f"고통지수: 원자료는 {min(raw['CPIAUCSL'][-1][0], raw['UNRATE'][-1][0])}까지 나왔는데, 화면에는 {m['date']} 수치가 그대로 있습니다."})
    cc = data.get("cpi_core")
    if not cc:
        warn.append({"kind": "gap", "key": "cpi_core", "msg": "근원 CPI 분석을 만들지 못했습니다."})
        gaps.append("cpi_core")
    elif cc["date"] < raw["CPILFESL"][-1][0]:
        warn.append({"kind": "gap", "key": "cpi_core", "msg": f"근원 CPI 원자료는 {raw['CPILFESL'][-1][0]}까지 나왔는데, 화면의 분석은 {cc['date']} 것이 그대로 있습니다."})
        gaps.append("cpi_core")
    return warn, gaps


def pack(key, s, **kw):
    """지표 하나: 최신 값, 직전 값, 1년 전 값, 그래프용 자료."""
    s = [p for p in s if p[1] is not None]
    keep = kw.pop("keep_from", KEEP_FROM)
    last, prev = s[-1], s[-2] if len(s) > 1 else (None, None)
    d = datetime.strptime(last[0], "%Y-%m-%d")
    ago = (d.replace(year=d.year - 1)).strftime("%Y-%m-%d")
    year_ago = next((v for dd, v in reversed(s) if dd <= ago), None)
    return {"key": key, "date": last[0], "value": last[1], "prev": prev[1], "prev_date": prev[0], "year_ago": year_ago,
            "series": [[dd, v] for dd, v in s if dd >= keep], **({"est": True} if kw.pop("yoy_est", False) and last[0] in EST else {}), **kw}


def finra_margin():
    """FINRA 신용융자 잔고(Debit Balances in Customers' Securities Margin Accounts, 백만 달러, 매월).
    엑셀(xlsx)을 표준 라이브러리로 읽는다(zip 안 XML). 반환: [(YYYY-MM-01, 값)] 오래된 순."""
    import re
    import zipfile
    import xml.etree.ElementTree as ET
    url = "https://www.finra.org/sites/default/files/2021-03/margin-statistics.xlsx"
    for i in range(3):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
                raw = r.read()
            break
        except Exception:  # noqa: BLE001
            if i == 2:
                raise
            time.sleep(5 * (i + 1))
    z = zipfile.ZipFile(io.BytesIO(raw))
    ns = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
    shared = []
    if "xl/sharedStrings.xml" in z.namelist():
        for si in ET.fromstring(z.read("xl/sharedStrings.xml")).findall("m:si", ns):
            shared.append("".join(t.text or "" for t in si.iter("{%s}t" % ns["m"])))
    out = []
    for row in ET.fromstring(z.read("xl/worksheets/sheet1.xml")).iter("{%s}row" % ns["m"]):
        cells = {}
        for c in row.findall("m:c", ns):
            col = re.match(r"[A-Z]+", c.get("r")).group()
            v = c.find("m:v", ns)
            if v is None:
                t = c.find("m:is/m:t", ns)
                cells[col] = t.text if t is not None else None
            else:
                cells[col] = shared[int(v.text)] if c.get("t") == "s" else v.text
        ym, debit = cells.get("A"), cells.get("B")
        if ym and re.fullmatch(r"\d{4}-\d{2}", str(ym).strip()) and debit:
            num = lambda k: float(cells[k]) if cells.get(k) not in (None, "") else None  # noqa: E731
            # B 신용융자(빚) · C 현금계좌 여유 현금 · D 신용계좌 여유 현금 (백만 달러)
            out.append((f"{ym.strip()}-01", float(debit), num("C"), num("D")))
    return sorted(out)


def margin_pack(rows, gdp=None):
    """빚투(신용융자) 전년 대비 증가율 + 고점 신호(피크아웃) + 순신용 + GDP 대비."""
    debit = [(d, b) for d, b, _, _ in rows]
    g = yoy(debit)
    vals = [v for _, v in g]
    last = g[-1]
    # 최근 12개월 최고 증가율과 그 뒤로 몇 달째 내려오는지
    win = g[-12:]
    peak = max(win, key=lambda p: p[1])
    falls = 0
    for i in range(len(g) - 1, 0, -1):
        if g[i][1] < g[i - 1][1]:
            falls += 1
        else:
            break
    # 과거 큰 고점(증가율 40% 이상에서 앞뒤 6개월 중 최고)
    peaks = []
    for i, (d, v) in enumerate(g):
        if v >= 40 and v == max(x for _, x in g[max(0, i - 6):i + 7]):
            peaks.append([d, v])
    return {**pack("margin", g, keep_from="1998-01-01"),
            "level": debit[-1][1], "level_date": debit[-1][0], "level_year_ago": dict(debit).get(f"{int(last[0][:4]) - 1}{last[0][4:]}"),
            "peak12": peak, "falls": falls, "pct_rank": round(sum(1 for v in vals if v <= last[1]) / len(vals) * 100),
            "past_peaks": peaks,
            # 투자자 순신용 = 여유 현금(현금계좌+신용계좌) − 신용융자. 음수가 클수록 빚이 현금보다 많음(십억 달러)
            "net_credit": [[d, round(((c or 0) + (m or 0) - b) / 1000, 1)] for d, b, c, m in rows if c is not None and m is not None and d >= "1998-01-01"],
            # 신용융자 ÷ 명목 GDP(%): 경제 규모에 비해 빚투가 얼마나 큰지(분기 GDP를 그 분기 달들에 씀)
            "gdp_ratio": gdp_ratio(debit, gdp) if gdp else []}


def gdp_ratio(debit, gdp):
    q = sorted(gdp)
    out = []
    for d, b in debit:
        g = next((v for qd, v in reversed(q) if qd <= d), None)
        if g and d >= "1998-01-01":
            out.append([d, round(b / 1000 / g * 100, 3)])
    return out


# ---------- 한국 빚투: 신용거래융자 잔고·고객예탁금 (네이버 증권 '증시자금동향', 매일, 억 원)
KR_OUT = OUT.parent / "kr_credit.json"


def kr_credit():
    base = "https://stock.naver.com/api/domestic/market/trendDeposit"
    ua = {"User-Agent": "Mozilla/5.0"}
    def page(i):
        with urllib.request.urlopen(urllib.request.Request(f"{base}?startIdx={i}&pageSize=200", headers=ua), timeout=60) as r:
            return json.loads(r.read().decode("utf-8"))["content"]
    prev = json.loads(KR_OUT.read_text(encoding="utf-8")) if KR_OUT.exists() else {}
    have = {r[0]: r for r in prev.get("series") or []}
    # 처음엔 2002년부터 전부(약 31쪽), 그다음부턴 최근 200일만 받아 이어 붙인다
    pages = range(0, 40) if len(have) < 1000 else range(0, 1)
    for i in pages:
        rows = page(i)
        if not rows:
            break
        for x in rows:
            d = f"{x['bizdate'][:4]}-{x['bizdate'][4:6]}-{x['bizdate'][6:]}"
            have[d] = [d, int(x["creditLoan"]), int(x["customerDeposit"])]
        if len(pages) > 1:
            time.sleep(0.4)
    ser = sorted(have.values())
    last = ser[-1]
    d = datetime.strptime(last[0], "%Y-%m-%d")
    def back(days):
        cut = (d - timedelta(days=days)).strftime("%Y-%m-%d")
        return next((r for r in reversed(ser) if r[0] <= cut), None)
    y1 = back(365)
    # 전년 대비 증가율(매일): 365일 전 이전의 마지막 날과 비교
    import bisect
    dates = [r[0] for r in ser]
    yo = []
    for r in ser:
        cut = (datetime.strptime(r[0], "%Y-%m-%d") - timedelta(days=365)).strftime("%Y-%m-%d")
        k = bisect.bisect_right(dates, cut) - 1
        if k >= 0 and ser[k][1]:
            yo.append([r[0], round((r[1] / ser[k][1] - 1) * 100, 1)])
    ath = max(ser, key=lambda r: r[1])
    yv = [v for _, v in yo]
    peak12 = max(yo[-250:], key=lambda p: p[1]) if yo else None
    return {"date": last[0], "credit": last[1], "deposit": last[2], "ratio": round(last[1] / last[2] * 100, 1),
            "d1": back(1), "w1": back(7), "m1": back(30), "y1": y1, "ath": ath,
            "yoy": yo[-1][1] if yo else None, "yoy_peak12": peak12,
            "yoy_rank": round(sum(1 for v in yv if v <= yo[-1][1]) / len(yv) * 100) if yv else None,
            # 전년 대비·비율 흐름은 화면에서 series로 계산한다(파일 크기 줄이기)
            "series": ser}


def household_misery(today):
    """가계 생활비 부담 지수(웰스파고 투자연구소 'household misery index'를 공개 자료로 따라 만든 것, 2026-11-21 추가).
    웰스파고는 정확한 계산식을 공개하지 않았고 출처만 EIA(휘발유 값)와 NAR(주택구입능력지수)로 밝혔다.
    NAR 지수 과거치는 유료라서 같은 뜻의 '집 사는 부담'을 FRED 공개 자료로 직접 계산한다.
      휘발유 = GASREGW(EIA 주간 보통 휘발유 소매가)의 월평균
      집 사는 부담 = 케이스-실러 전국 집값(CSUSHPINSA) × 30년 고정 대출 월 상환 계수(MORTGAGE30US) ÷ 평균 주급(CES0500000011)
    두 요소를 각각 2010~2025년 평균 = 100으로 맞춘 뒤 반반 평균한다(높을수록 생활비 부담이 큼).
    웰스파고 그래프(2010-01~2026-10)와 견줘 보면 오차가 평균 5~6포인트이고 2026년 10월은 150으로 같다.
    집값은 두 달 늦게 나오므로 아직 안 나온 달은 마지막 집값을 그대로 쓰고 house_est 로 표시한다."""
    raw = {k: fred(k) for k in ["GASREGW", "MORTGAGE30US", "CSUSHPINSA", "CES0500000011"]}
    cur = today.strftime("%Y-%m-01")   # 이번 달은 아직 끝나지 않았으니 지난달까지만

    def mon(s):
        m = {}
        for d, v in s:
            m.setdefault(d[:7] + "-01", []).append(v)
        return {k: sum(v) / len(v) for k, v in m.items() if k < cur}
    gas, rate = mon(raw["GASREGW"]), mon(raw["MORTGAGE30US"])
    hp, inc = dict(raw["CSUSHPINSA"]), dict(raw["CES0500000011"])
    rows, est, lp, li = [], [], None, None
    for m in sorted(gas):
        if m < "2006-03-01" or m not in rate:   # 평균 주급 자료가 2006년 3월부터
            continue
        if m in hp:
            lp = hp[m]
        elif lp:
            est.append(m)
        li = inc.get(m, li)
        if not lp or not li:
            continue
        i = rate[m] / 1200
        rows.append((m, gas[m], rate[m], lp * i / (1 - (1 + i) ** -360) / li))
    base = [r for r in rows if "2010-01-01" <= r[0] < "2026-01-01"]
    bg = sum(r[1] for r in base) / len(base)
    bh = sum(r[3] for r in base) / len(base)
    ser = [[m, round((g / bg + h / bh) * 50, 1), round(g / bg * 100, 1), round(h / bh * 100, 1)] for m, g, _, h in rows]
    last, vals = ser[-1], [r[1] for r in ser if r[0] >= "2010-01-01"]
    ago3 = ser[-4][1] if len(ser) > 3 else None
    d = datetime.strptime(last[0], "%Y-%m-%d")
    ya = next((r[1] for r in reversed(ser) if r[0] <= d.replace(year=d.year - 1).strftime("%Y-%m-%d")), None)
    peak = max((r for r in ser if r[0] >= "2010-01-01"), key=lambda r: r[1])
    return {"date": last[0], "value": last[1], "gas_idx": last[2], "house_idx": last[3],
            "gas": round(rows[-1][1], 2), "rate": round(rows[-1][2], 2), "ago3": ago3, "year_ago": ya,
            "pct_rank": round(sum(1 for v in vals if v <= last[1]) / len(vals) * 100), "peak": peak[:2],
            "house_est": [m for m in est if m <= last[0]], "series": ser}


# 2026-11-12 사용자 결정: 10년 기대인플레(T10YIE)는 중요도가 낮아 뺐다(물가는 CPI·근원 CPI·근원 PCE로 본다).
# 삼의 법칙(SAHMREALTIME)은 따로 카드를 두지 않고 실업률 카드의 보조 줄(extra)로 넣는다.


def main():
    dry = "--dry-run" in sys.argv
    raw = {k: fred(k) for k in ["CPIAUCSL", "CPILFESL", "PCEPILFE", "UNRATE", "UNEMPLOY", "ICSA", "CCSA",
                                 "PAYEMS", "SAHMREALTIME", "JTSJOL", "DGS2", "DGS10", "DGS30"]}
    cpi = yoy(raw["CPIAUCSL"])
    un = dict(raw["UNRATE"])
    misery = [(d, round(v + un[d], 2)) for d, v in cpi if d in un]
    mv = [v for _, v in misery]
    last = misery[-1][1]
    pct_rank = round(sum(1 for v in mv if v <= last) / len(mv) * 100)
    peak = max(misery, key=lambda p: p[1])
    five = [v for d, v in misery if d >= f"{int(misery[-1][0][:4]) - 5}{misery[-1][0][4:]}"]

    # 구인건수 ÷ 실업자 수: 1보다 크면 일자리가 사람보다 많음(노동시장 빡빡)
    unemp = dict(raw["UNEMPLOY"])
    vu = [(d, round(v / unemp[d], 2)) for d, v in raw["JTSJOL"] if d in unemp and unemp[d]]

    claims4 = avg(raw["ICSA"], 4)
    nfp = diff(raw["PAYEMS"])            # 천 명
    nfp3 = avg(nfp, 3)

    # 미국 국채 금리(매일): 2년·10년·30년을 같은 날짜끼리 묶는다
    y2, y10, y30 = (dict(raw[k]) for k in ("DGS2", "DGS10", "DGS30"))
    tr = [[d, y2[d], v, y30[d]] for d, v in raw["DGS10"] if d in y2 and d in y30 and d >= TREASURY_FROM]

    def ago(n=None, days=None):
        """n거래일 전(또는 days일 전 이전의 마지막 날) 값."""
        if n is not None:
            return tr[-1 - n] if len(tr) > n else None
        cut = (datetime.strptime(tr[-1][0], "%Y-%m-%d") - timedelta(days=days)).strftime("%Y-%m-%d")
        return next((r for r in reversed(tr) if r[0] <= cut), None)
    treasury = {"date": tr[-1][0], "now": tr[-1][1:], "w1": ago(5), "m1": ago(days=30), "y1": ago(days=365),
                "series": tr}

    try:
        margin = margin_pack(finra_margin(), fred("GDP"))
        print(f"빚투 {margin['date']}: 전년 대비 {margin['value']}% (최근 12개월 최고 {margin['peak12']}, {margin['falls']}개월째 둔화)")
    except Exception as e:  # noqa: BLE001  FINRA가 막혀도 나머지는 갱신
        print(f"빚투 실패: {type(e).__name__}: {e}")
        margin = (json.loads(OUT.read_text(encoding="utf-8")).get("margin") if OUT.exists() else None)

    data = {
        "updated_at": datetime.now(KST).strftime("%Y-%m-%d %H:%M KST"),
        "source": "FRED (St. Louis Fed)",
        "misery": {**pack("misery", misery, keep_from="1948-01-01"),
                   "cpi": cpi[-1][1], "unrate": un[misery[-1][0]], **({"est": True} if misery[-1][0] in EST else {}),
                   "pct_rank": pct_rank, "avg": round(sum(mv) / len(mv), 2),
                   "peak": peak, "five_lo": min(five), "five_hi": max(five)},
        "treasury": treasury,
        "margin": margin,
        "indicators": [
            pack("cpi", cpi, yoy_est=True, extra=ann3(raw["CPIAUCSL"])[-1][1], **mom_of(raw["CPIAUCSL"])),
            pack("core_cpi", yoy(raw["CPILFESL"]), yoy_est=True, extra=ann3(raw["CPILFESL"])[-1][1], **mom_of(raw["CPILFESL"])),
            pack("core_pce", yoy(raw["PCEPILFE"]), yoy_est=True, extra=ann3(raw["PCEPILFE"])[-1][1]),
            pack("unrate", raw["UNRATE"], extra=raw["SAHMREALTIME"][-1][1], sahm_date=raw["SAHMREALTIME"][-1][0]),
            pack("payrolls", nfp, extra=nfp3[-1][1]),
            pack("claims", raw["ICSA"], extra=claims4[-1][1], keep_from="2000-01-01"),
            pack("cont_claims", raw["CCSA"], keep_from="2000-01-01"),
            pack("vu", vu),
        ],
    }
    try:
        from cpi_core import analyze
        data["cpi_core"] = analyze(fred)
        cc = data["cpi_core"]
        print(f"근원 CPI 분석 {cc['date']}: 근원 {cc['official']['core_mom']:+.1f}% · 헤드라인 {cc['official']['headline_mom']:+.1f}% · {cc['verdict']}({cc['score']}/{len(cc['checks'])}) · 주도 {', '.join(cc['drivers'])}")
    except Exception as e:  # noqa: BLE001
        print(f"근원 CPI 분석 실패: {type(e).__name__}: {e}")
    try:
        data["household"] = household_misery(datetime.now(KST).date())
        h = data["household"]
        print(f"가계 생활비 부담 지수 {h['date']}: {h['value']} (휘발유 {h['gas_idx']} · 집 사는 부담 {h['house_idx']} · 30년 금리 {h['rate']}%)"
              + (f" · 집값 추정 {', '.join(h['house_est'])}" if h["house_est"] else ""))
    except Exception as e:  # noqa: BLE001  실패해도 나머지는 갱신하고 지난 값을 유지
        print(f"::warning::가계 생활비 부담 지수 실패: {type(e).__name__}: {e}")
        old = json.loads(OUT.read_text(encoding="utf-8")) if OUT.exists() else {}
        if old.get("household"):
            data["household"] = old["household"]
    data["warnings"], gaps = guard(raw, data, datetime.now(KST).date())
    for w in data["warnings"]:
        print(("::error::" if w["kind"] == "gap" else "::warning::") + w["msg"])
    print(f"국채 {tr[-1][0]}: 2년 {tr[-1][1]} · 10년 {tr[-1][2]} · 30년 {tr[-1][3]} ({len(tr)}일)")
    print(f"고통지수 {misery[-1][0]}: {last} (CPI {cpi[-1][1]} + 실업률 {un[misery[-1][0]]}) · 역사 백분위 {pct_rank}%")
    for i in data["indicators"]:
        print(f"  {i['key']:12} {i['date']} {i['value']}{' (추정)' if i.get('est') else ''}{f' · 전월 대비 {i["mom"]:+.1f}%' if i.get('mom') is not None else ''} (직전 {i['prev']}, 1년 전 {i['year_ago']}) {len(i['series'])}점")
    try:
        kr = kr_credit()
        kr["updated_at"] = data["updated_at"]
        print(f"한국 빚투 {kr['date']}: 신용융자 {kr['credit']:,}억 · 예탁금 {kr['deposit']:,}억 · 비율 {kr['ratio']}% · 전년 대비 {kr['yoy']}% ({len(kr['series'])}일)")
        if not dry:
            KR_OUT.write_text(json.dumps(kr, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    except Exception as e:  # noqa: BLE001
        print(f"한국 빚투 실패: {type(e).__name__}: {e}")
    if dry:
        return
    OUT.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"저장: {OUT} ({OUT.stat().st_size // 1024}KB)")
    if gaps:   # 빠진 지표가 있으면 실행을 실패로 끝내 알림이 가게 한다(파일은 위에서 이미 저장)
        sys.exit(f"누락된 지표: {', '.join(gaps)}")


if __name__ == "__main__":
    main()
