"""테마 ETF 탭의 구성 종목 → docs/data/etf_holdings.json, etf_stocks.json, etf_charts/<시장>.json (2026-12-30 사용자 요청)

ETF마다 무엇을 얼마나 담고 있는지 모으고, 종목을 눌렀을 때 상세 창(docs/stock.js)이 쓸 지표와 2년 차트를 만든다.
- 운용사가 전체 명세를 공개하고 자동으로 받을 수 있으면 그 파일을 쓴다(config/etf_holdings.json 의 sources).
  한국 ETF는 네이버 증권이 보여 주는 전체 명세를 쓴다. 나머지와 일본 ETF는 야후 파이낸스의 상위 10개다.
  (일본거래소와 운용사 명세는 다시 게시할 수 없거나 평일 낮에만 열려 쓰지 않는다.) 봇 확인 화면을 띄우는 운용사 사이트는 돌아가지 않는다.
- 스왑으로 든 몫은 원래 종목의 비중에 합치고, 간접 보유 비중을 i 에 따로 적는다. 국채·현금·머니마켓은 뺀다.
- 산업 강도 탭에 있는 종목은 그 자료(<시장>.json, <시장>_stocks.json)를 그대로 쓴다. 없는 종목만 야후에서 받는다.
- 이름·시가총액·업종은 네이버(미국·홍콩·중국·일본·한국), 없으면 야후에서 받아 data/etf_stock_meta.json 에 두고 7일마다 새로 받는다.
- 받지 못한 ETF와 종목은 지난번 자료를 그대로 쓴다. 운용사 자료가 14일 넘게 묵으면 야후 상위 10개로 바꾸고,
  야후에도 종목이 10개가 안 되면(스왑으로 든 QTUP) 지난 자료를 두고 화면에 며칠 자료인지 알린다.
  깃허브 서버에서는 Defiance·VistaShares 사이트가 다른 페이지를 줄 때가 있다(2026-12-30).
  내용이 그대로면 파일을 고치지 않는다.

  etf_holdings.json  {updated_at, etfs: {티커: {name, asof, src, full, n, sum, note, rows: [{k, mk, n, w, i}]}}, q: {"시장:코드": {d1, d5, d20, d60, basis}}}
  etf_stocks.json    {s: {"시장:코드": 산업 강도 구성 종목과 같은 칸 + basis, cur, mcap, ind}}
  etf_charts/<시장>.json  stock_charts.py 의 <시장>_stocks.json 과 같은 모양

python scripts/etf_holdings.py            # 수집 + 저장
python scripts/etf_holdings.py --dry-run  # 저장하지 않고 요약만 출력
"""
from __future__ import annotations

import csv
import io
import json
import math
import re
import sys
import time
import zipfile
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta
from html import unescape
from pathlib import Path
from threading import Lock
from xml.etree import ElementTree
from zoneinfo import ZoneInfo

import pandas as pd
import requests

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
from stock_charts import DAYS, px as fmt_px, sig   # noqa: E402

CFG = ROOT / "config" / "etf_holdings.json"
TRACKERS = [ROOT / "config" / "etf_tracker.json", ROOT / "config" / "etf_tracker_KR.json", ROOT / "config" / "etf_tracker_JP.json"]
KR_CODES = ROOT / "data" / "etf_kr_codes.json"   # 한국 종목 이름 → 코드
DATA = ROOT / "docs" / "data"
META = ROOT / "data" / "etf_stock_meta.json"
TOP = 20          # ETF마다 싣는 종목 수
META_DAYS = 7
STALE_DAYS = 14   # 운용사 자료가 이보다 묵으면 야후로 바꾼다
KST = ZoneInfo("Asia/Seoul")
UA = {"User-Agent": "Mozilla/5.0"}

# 블룸버그 나라 코드 → 야후 접미사. CH·C1·C2 와 TT·KS 는 to_yahoo 에서 따로 정한다.
BBG = {"JP": ".T", "JT": ".T", "GR": ".DE", "GY": ".DE", "FP": ".PA", "LN": ".L", "SS": ".ST", "DC": ".CO", "SW": ".SW", "SE": ".SW", "NA": ".AS",
       "FH": ".HE", "NO": ".OL", "IM": ".MI", "SM": ".MC", "SQ": ".MC", "CN": ".TO", "CT": ".TO", "AU": ".AX", "AT": ".AX", "IT": ".TA", "PW": ".WA",
       "BB": ".BR", "SP": ".SI", "AV": ".VI", "ID": ".IR", "PL": ".LS", "MK": ".KL", "TB": ".BK", "IN": ".NS", "BZ": ".SA"}
# 야후 접미사 → (시장, 시간대, 마감 시각). 마감 20분 뒤부터 그날 값을 쓴다.
MARKETS = {"": ("US", "America/New_York", 16, 0), ".T": ("JP", "Asia/Tokyo", 15, 30), ".KS": ("KR", "Asia/Seoul", 15, 30), ".KQ": ("KR", "Asia/Seoul", 15, 30),
           ".HK": ("HK", "Asia/Hong_Kong", 16, 10), ".SS": ("CN", "Asia/Shanghai", 15, 0), ".SZ": ("CN", "Asia/Shanghai", 15, 0),
           ".TW": ("TW", "Asia/Taipei", 13, 30), ".TWO": ("TW", "Asia/Taipei", 13, 30), ".DE": ("DE", "Europe/Berlin", 17, 35), ".PA": ("FR", "Europe/Paris", 17, 35),
           ".L": ("GB", "Europe/London", 16, 35), ".ST": ("SE", "Europe/Stockholm", 17, 30), ".CO": ("DK", "Europe/Copenhagen", 17, 0), ".SW": ("CH", "Europe/Zurich", 17, 30),
           ".AS": ("NL", "Europe/Amsterdam", 17, 35), ".HE": ("FI", "Europe/Helsinki", 18, 30), ".OL": ("NO", "Europe/Oslo", 16, 25), ".MI": ("IT", "Europe/Rome", 17, 35),
           ".MC": ("ES", "Europe/Madrid", 17, 35), ".TO": ("CA", "America/Toronto", 16, 0), ".V": ("CA", "America/Toronto", 16, 0), ".AX": ("AU", "Australia/Sydney", 16, 10),
           ".TA": ("IL", "Asia/Jerusalem", 17, 30), ".WA": ("PL", "Europe/Warsaw", 17, 5), ".BR": ("BE", "Europe/Brussels", 17, 35), ".SI": ("SG", "Asia/Singapore", 17, 16),
           ".VI": ("AT", "Europe/Vienna", 17, 35), ".IR": ("IE", "Europe/Dublin", 16, 30), ".LS": ("PT", "Europe/Lisbon", 16, 35), ".KL": ("MY", "Asia/Kuala_Lumpur", 17, 0),
           ".BK": ("TH", "Asia/Bangkok", 16, 40), ".NS": ("IN", "Asia/Kolkata", 15, 30), ".SA": ("BR", "America/Sao_Paulo", 18, 0)}
BENCH = {"US": ("SPY", "S&P 500"), "KR": ("069500.KS", "코스피200"), "JP": ("1306.T", "TOPIX"), "HK": ("^HSI", "항셍지수"), "CN": ("510300.SS", "CSI 300"),
         "TW": ("^TWII", "대만 가권지수"), "DE": ("^GDAXI", "DAX"), "FR": ("^FCHI", "CAC 40"), "GB": ("^FTSE", "FTSE 100"), "SE": ("^OMX", "OMX 스톡홀름 30"),
         "DK": ("^OMXC25", "OMX 코펜하겐 25"), "CH": ("^SSMI", "SMI"), "NL": ("^AEX", "AEX"), "FI": ("^OMXH25", "OMX 헬싱키 25"), "NO": ("OBX.OL", "OBX"),
         "IT": ("FTSEMIB.MI", "FTSE MIB"), "ES": ("^IBEX", "IBEX 35"), "CA": ("^GSPTSE", "S&P/TSX"), "AU": ("^AXJO", "S&P/ASX 200"), "IL": ("^TA125.TA", "TA-125"),
         "PL": ("WIG20.WA", "WIG20")}
BENCH2 = {"KR": ("229200.KS", "코스닥150"), "US": ("QQQ", "나스닥100")}
SUBUNIT = {"GBp": "GBP", "GBX": "GBP", "ILA": "ILS", "ZAc": "ZAR"}   # 1/100 단위로 호가하는 통화

NOT_STOCK = re.compile(r"treasury|t-bill|government obligations|govt oblig|money market|liquidity|liquid reserves|cash|u\.?s\.? dollar|e-?mini|\bfuts?\b|\bfuture"
                       r"|box spread|contra |pound sterling|\beuro$|trsy oblig|repurchase|\bcall\b|\bput\b", re.I)


def log(*a):
    print("[holdings]", *a, flush=True)


# ---------------------------------------------------------------- 티커
def to_yahoo(t: str) -> str:
    """운용사·야후가 적은 티커 → 야후 티커. 대만은 .TW, 한국은 .KS 로 두고 resolve 에서 .TWO·.KQ 를 가린다."""
    t = re.sub(r"\s+", " ", (t or "").strip().upper())
    m = re.fullmatch(r"([A-Z0-9/.\-]+) ([A-Z][A-Z0-9])(?: EQUITY)?", t)
    if m:
        s, cc = m.groups()
        if cc in ("US", "UN", "UW", "UQ", "UR", "UA"):
            return s.replace("/", "-").replace(".", "-")
        if cc in ("KS", "KP", "KQ"):
            return s + ".KS"
        if cc == "TT":
            return s + ".TW"
        if cc == "HK":
            return s.lstrip("0").zfill(4) + ".HK"
        if cc in ("CH", "C1", "C2", "CG", "CS"):
            return s + (".SS" if s[0] in "69" else ".SZ")
        if cc in BBG:
            return s.replace("/", "-") + BBG[cc]
        return t
    if re.fullmatch(r"\d{5}", t):                     # 야후 상위 10개에 접미사 없이 오는 홍콩 종목(01211)
        return t.lstrip("0").zfill(4) + ".HK"
    if re.fullmatch(r"[0-9A-Z]{6}\.K[SQ]", t):
        return t[:6] + ".KS"
    if "." in t and "." + t.rsplit(".", 1)[1] in MARKETS:
        return t
    return t.replace("/", "-").replace(".", "-")       # BRK.B → BRK-B


def suffix(y: str) -> str:
    return "." + y.rsplit(".", 1)[1] if "." in y else ""


def ident(y: str) -> tuple[str, str]:
    """(시장, 화면 코드). 한국은 6자리, 나머지는 야후 티커."""
    s = suffix(y)
    mk = MARKETS.get(s, ("",))[0]
    return mk, y.rsplit(".", 1)[0] if mk == "KR" else y


# ---------------------------------------------------------------- 운용사 명세 → [(티커, 식별자, 이름, 비중%, 스왑 여부)]
def get(url, **kw):
    r = requests.get(url, headers=UA, **{"timeout": 30, **kw})
    r.raise_for_status()
    return r


def num(s) -> float | None:
    try:
        return float(str(s).replace("%", "").replace(",", "").strip())
    except ValueError:
        return None


def iso(s: str) -> str | None:
    for f in ("%m/%d/%Y", "%Y-%m-%d", "%B %d, %Y", "%d-%b-%Y"):
        try:
            return datetime.strptime(s.strip(), f).strftime("%Y-%m-%d")
        except ValueError:
            pass
    return None


def swap_id(s: str) -> str | None:
    m = re.match(r"([A-Z0-9]+)(?:[ -]TRS\b)", (s or "").upper())
    return m.group(1) if m else None


def parse_roundhill(text: str) -> dict:
    out: dict = {}
    for r in csv.DictReader(io.StringIO(text.lstrip("\ufeff"))):
        f = out.setdefault(r["Account"], {"asof": iso(r["Date"]), "rows": []})
        sw = swap_id(r["CUSIP"])
        f["rows"].append(("" if sw else r["StockTicker"], sw or r["CUSIP"], r["SecurityName"], num(r["Weightings"]), bool(sw)))
    return out


_RH: dict = {}


def fetch_roundhill(t, cfg):
    if not _RH:
        day = datetime.now(ZoneInfo("America/New_York"))
        for k in range(15):
            d = day - timedelta(days=k)
            r = requests.get(f"https://www.roundhillinvestments.com/assets/data/FilepointRoundhill.40RU.RU_Holdings_{d:%m%d%Y}.csv", headers=UA, timeout=30)
            if r.ok and r.text.lstrip("\ufeff").startswith("Date,"):
                _RH.update(parse_roundhill(r.text))
                break
    return _RH[t]


def parse_defiance(html: str) -> dict:
    asof = re.search(r"as of (\d{1,2}/\d{1,2}/\d{4})", html)
    i = html.find('id="table-full-holdings"')
    if i < 0:
        raise ValueError("구성 종목 표가 없음")
    rows = []
    for tr in re.findall(r"<tr[^>]*>(.*?)</tr>", html[i:html.find("</table", i)], re.S):
        c = [unescape(re.sub(r"<.*?>", "", x)).strip() for x in re.findall(r"<td[^>]*>(.*?)</td>", tr, re.S)]
        if len(c) >= 4:
            sw = swap_id(c[2])
            rows.append(("" if sw else c[0], sw or c[2], c[1], num(c[3]), bool(sw)))
    return {"asof": iso(asof.group(1)) if asof else None, "rows": rows}


def fetch_defiance(t, cfg):
    url = f"https://www.defianceetfs.com/{t.lower()}-full-holdings/"
    try:
        return parse_defiance(get(url).text)
    except ValueError:   # 가끔 표가 빠진 페이지가 온다. 잠시 뒤 한 번만 더 받는다
        time.sleep(3)
        return parse_defiance(get(url).text)


def xlsx_rows(blob: bytes) -> list[list[str]]:
    """첫 시트를 글자 표로 읽는다(openpyxl 없이)."""
    ns = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
    z = zipfile.ZipFile(io.BytesIO(blob))
    shared = []
    if "xl/sharedStrings.xml" in z.namelist():
        shared = ["".join(x.text or "" for x in si.iter(f"{{{ns['m']}}}t")) for si in ElementTree.fromstring(z.read("xl/sharedStrings.xml")).findall("m:si", ns)]
    out = []
    for row in ElementTree.fromstring(z.read("xl/worksheets/sheet1.xml")).iter(f"{{{ns['m']}}}row"):
        cells: dict[int, str] = {}
        for c in row.findall("m:c", ns):
            col = 0
            for ch in re.match(r"[A-Z]+", c.get("r")).group():
                col = col * 26 + ord(ch) - 64
            v = c.find("m:v", ns)
            if c.get("t") == "inlineStr":
                cells[col] = "".join(x.text or "" for x in c.iter(f"{{{ns['m']}}}t"))
            elif v is not None and v.text is not None:
                cells[col] = shared[int(v.text)] if c.get("t") == "s" else v.text
        out.append([cells.get(k, "") for k in range(1, max(cells, default=0) + 1)])
    return out


def parse_ssga(blob: bytes) -> dict:
    asof, head, rows = None, None, []
    for r in xlsx_rows(blob):
        line = " ".join(r)
        m = re.search(r"As of (\d{1,2}-[A-Za-z]{3}-\d{4})", line)
        if m:
            asof = iso(m.group(1))
        if head is None:
            if "Ticker" in r and "Weight" in r:
                head = {n: k for k, n in enumerate(r)}
            continue
        if len(r) > head["Weight"] and num(r[head["Weight"]]) is not None:
            rows.append((r[head["Ticker"]], r[head["Identifier"]], r[head["Name"]], num(r[head["Weight"]]), False))
    return {"asof": asof, "rows": rows}


def fetch_ssga(t, cfg):
    return parse_ssga(get(f"https://www.ssga.com/us/en/intermediary/library-content/products/fund-data/etfs/us/holdings-daily-us-en-{t.lower()}.xlsx").content)


def parse_ark(text: str) -> dict:
    rows, asof = [], None
    for r in csv.DictReader(io.StringIO(text.lstrip("\ufeff"))):
        if r.get("weight (%)") and r.get("fund"):
            asof = asof or iso(r["date"])
            rows.append((r["ticker"] or "", r["cusip"] or "", r["company"], num(r["weight (%)"]), False))
    return {"asof": asof, "rows": rows}


def fetch_ark(t, cfg):
    return parse_ark(get(f"https://assets.ark-funds.com/fund-documents/funds-etf-csv/{cfg['ark_files'][t]}").text)


def parse_tema(text: str) -> dict:
    rows, asof = [], None
    for r in csv.DictReader(io.StringIO(text.lstrip("\ufeff"))):
        asof = asof or iso(r["holdings_date"])
        w = num(r["percent_of_nav"])
        if r["is_cash"] != "1" and w is not None:
            spv = "SPV" in r["proper_name"].upper()
            rows.append(("" if spv else r["ticker"], r["cusip"], r["proper_name"], w * 100, spv))
    return {"asof": asof, "rows": rows}


def fetch_tema(t, cfg):
    m = re.search(rf"[^\"'\s]*/{t}-holdings-\d{{8}}\.csv", get(f"https://temaetfs.com/{t.lower()}").text)
    if not m:
        raise ValueError("구성 종목 파일 주소가 없음")
    return parse_tema(get(requests.compat.urljoin("https://temaetfs.com/", m.group())).text)


def parse_vistashares(text: str) -> dict:
    if "weight" not in text.split("\n", 1)[0]:
        raise ValueError(f"구성 종목 파일이 아님: {text[:60]!r}")
    rows, asof = [], None
    for r in csv.DictReader(io.StringIO(text.lstrip("\ufeff"))):
        if num(r["weight"]) is None:
            continue
        asof = asof or iso(r["as_of"])
        if r["ticker"] not in ("EUR", "USD", "KRW", "JPY", "TWD", "HKD", "CNY", "CNH", "SEK", "CAD", "ILS", "GBP", "CHF", "DKK", "NOK", "AUD"):
            rows.append((r["ticker"], r["ticker"], r["name"], num(r["weight"]), False))
    return {"asof": asof, "rows": rows}


def fetch_vistashares(t, cfg):
    return parse_vistashares(get(f"https://www.vistashares.com/etf/{t.lower()}/holdings.csv").text)


def fetch_yahoo(t, cfg):
    import yfinance as yf
    h = yf.Ticker(t + ".T" if re.fullmatch(r"\d[0-9A-Z]{3}", t) else t).funds_data.top_holdings   # 일본은 종목코드 4자리
    rows = [(s, s, r["Name"], float(r["Holding Percent"]) * 100, False) for s, r in h.iterrows()]
    if not rows:
        raise ValueError("빈 응답")
    return {"asof": None, "rows": rows}


def kr_code(name: str) -> str | None:
    """네이버 종목 검색에서 이름이 똑같은 한국 종목의 코드."""
    r = requests.get("https://ac.stock.naver.com/ac", params={"q": name, "target": "stock"}, headers=UA, timeout=15)
    r.raise_for_status()
    same = [x["code"] for x in r.json().get("items", []) if x.get("nationCode") == "KOR" and x.get("name", "").replace(" ", "") == name.replace(" ", "")]
    return same[0] if same else None


def parse_naver(html: str) -> dict:
    """네이버 증권 ETF 화면(와이즈리포트)의 구성 종목. 종목코드가 없어 이름만 나온다."""
    m = re.search(r"var CU_data\s*=\s*(\{.*?\});", html, re.S)
    grid = json.loads(m.group(1)).get("grid_data") if m else None
    if not grid:
        raise ValueError("구성 종목 자료가 없음")
    rows = [(re.sub(r"\(Reg\.?S\)$", "", x["STK_NM_KOR"]).strip(), x["ETF_WEIGHT"] or 0.0) for x in grid if "현금" not in x["STK_NM_KOR"]]
    return {"asof": iso(grid[0]["TRD_DT"]), "rows": rows}


NAVER_LOCK = Lock()   # 한꺼번에 여러 개를 받으면 연결이 끊긴다(2026-12-30). 하나씩 쉬어 가며 받는다.
# 응답이 없는 날 24개를 차례로 기다리면 8분 제한에 걸려 미국 ETF까지 저장하지 못한다. 두 개가 연달아 안 되면 나머지는 이번 회차에 받지 않는다
NAVER_GIVE_UP = 2


def fetch_naver(t, cfg):
    url = f"https://navercomp.wisereport.co.kr/v2/ETF/index.aspx?cmp_cd={t}"
    with NAVER_LOCK:
        if cfg.get("naver_fail", 0) >= NAVER_GIVE_UP:
            raise RuntimeError("네이버 증권이 응답하지 않아 건너뜀")
        try:
            try:
                html = get(url, timeout=(8, 15)).text
            except requests.ConnectionError:
                time.sleep(5)
                html = get(url, timeout=(8, 15)).text
        except requests.RequestException:
            cfg["naver_fail"] = cfg.get("naver_fail", 0) + 1
            raise
        cfg["naver_fail"] = 0
        time.sleep(0.3)
    d = parse_naver(html)
    codes, out = cfg["kr_codes"], []
    for name, w in d["rows"]:
        if name not in codes:
            try:
                codes[name] = kr_code(name)
            except (requests.RequestException, ValueError):
                pass
        code = codes.get(name)
        out.append((f"{code}.KS" if code else "", name, name, w, False))
    return {"asof": d["asof"], "rows": out, "n": len(out)}   # 비중이 0.00%로 나오는 종목까지 센다


def is_stock(tick: str, idn: str, name: str) -> bool:
    if NOT_STOCK.search(name or "") or NOT_STOCK.search(tick or "") or tick == "FGXXX":
        return False
    return not re.match(r"912|91282|CASH", (idn or "").upper()) and not re.search(r"INDEX", (idn or "").upper())


def merge(rows, ids: dict, tickers: dict | None = None) -> tuple[list[dict], list[str]]:
    """같은 종목의 현물과 스왑을 합쳐 비중 순으로. 티커를 못 찾은 스왑은 이름만 남기고 두 번째 값으로 알린다."""
    yahoo = lambda t: (tickers or {}).get(t) or to_yahoo(t)
    known = dict(ids)
    known.update({idn: yahoo(tick) for tick, idn, name, _, sw in rows if not sw and tick and idn})
    acc: dict = {}
    lost = []
    for tick, idn, name, w, sw in rows:
        if w is None or not is_stock(tick, idn, name):
            continue
        y = known.get(idn) if sw else yahoo(tick) if tick and tick != "-" else None
        if y is None:
            lost.append(f"{name} ({idn})")
        x = acc.setdefault(y or idn or name, {"y": y, "n": clean_name(name), "w": 0.0, "i": 0.0})
        x["w"] += w
        if sw:
            x["i"] += w
        else:
            x["n"] = clean_name(name)
    out = [x for x in acc.values() if round(x["w"], 2) > 0]
    return sorted(out, key=lambda x: -x["w"]), lost


def clean_name(s: str) -> str:
    s = re.sub(r"[- ]*swap\b.*$", "", unescape(s or ""), flags=re.I).strip(" -")
    s = re.sub(r"\s+(SPV )?EXPOSURE$", "", s, flags=re.I)
    if s.isupper():
        s = " ".join(w if len(w) <= 3 and w not in ("INC", "LTD", "THE", "AND", "NEW") else w.capitalize() for w in s.split())
    return s


# ---------------------------------------------------------------- 종목 이름·시총·업종
def naver_basic(code: str, kr: bool) -> dict | None:
    url = f"https://m.stock.naver.com/api/stock/{code}/basic" if kr else f"https://api.stock.naver.com/stock/{code}/basic"
    r = requests.get(url, headers=UA, timeout=15)
    try:
        d = r.json()
    except ValueError:
        return None
    return d if d.get("stockName") else None


def fetch_meta(y: str) -> dict:
    """{y: 실제 야후 티커, name, cur, shares, ind, nq}. 받지 못한 칸은 없다."""
    import yfinance as yf
    out: dict = {"y": y}
    s, base = suffix(y), y.rsplit(".", 1)[0]
    mk = MARKETS[s][0]
    price = None
    if mk in ("US", "HK", "CN", "JP", "KR"):
        tries = [y, y + ".O", y + ".K", y + ".A"] if mk == "US" else [base if mk == "KR" else y]
        for code in tries:
            d = naver_basic(code.replace("-", "."), mk == "KR")
            if d:
                out["name"] = re.sub(r"\s+", " ", d["stockName"]).strip()
                ind = (d.get("industryCodeType") or {}).get("industryGroupKor")
                if ind:
                    out["ind"] = ind
                if mk == "KR":
                    out["y"] = base + (".KQ" if str(d.get("sosok")) == "1" else ".KS")
                if mk == "US":
                    out["nq"] = code.endswith(".O")
                    if d.get("isEtf"):
                        out["ind"] = "ETF"
                break
    try:
        i = yf.Ticker(out["y"]).info
    except Exception:  # noqa: BLE001  시총이 없어도 나머지는 보여 준다
        i = {}
    if i.get("currency"):
        out["cur"] = i["currency"]
        price = i.get("currentPrice") or i.get("regularMarketPrice")
        if i.get("marketCap") and price:
            out["shares"] = i["marketCap"] / (price * (0.01 if out["cur"] in SUBUNIT else 1))
    for k, v in (("ikey", i.get("industryKey")), ("skey", i.get("sectorKey")), ("en", i.get("longName") or i.get("shortName"))):
        if v:
            out[k] = v
    return out


def load_json(p: Path) -> dict:
    try:
        return json.loads(p.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}


def refresh_meta(ys: list[str], meta: dict, today: str) -> dict:
    limit = (datetime.strptime(today, "%Y-%m-%d") - timedelta(days=META_DAYS)).strftime("%Y-%m-%d")
    todo = [y for y in ys if meta.get(y, {}).get("at", "") <= limit]
    log(f"이름·시총 새로 받을 종목 {len(todo)}개")

    def one(y):
        try:
            return y, fetch_meta(y)
        except Exception as e:  # noqa: BLE001
            log("이름·시총 실패", y, e)
            return y, None
    with ThreadPoolExecutor(5) as ex:
        for y, d in ex.map(one, todo):
            if d and ("cur" in d or "name" in d):
                meta[y] = {**meta.get(y, {}), **d, "at": today}
    return meta


# ---------------------------------------------------------------- 가격·지표
def cut_today(s, y: str, now: datetime | None = None):
    """장이 끝나지 않은 날의 값을 버린다."""
    _, tz, h, m = MARKETS[suffix(y)] if not y.startswith("^") else next((v for v in MARKETS.values() if BENCH.get(v[0], ("",))[0] == y), MARKETS[""])
    n = (now or datetime.now(ZoneInfo("UTC"))).astimezone(ZoneInfo(tz))
    done = (n.hour * 60 + n.minute) >= h * 60 + m + 20
    lim = pd.Timestamp(n.date()) - pd.Timedelta(days=0 if done else 1)
    return s[s.index <= lim]


def fix_unit(df: pd.DataFrame) -> pd.DataFrame:
    """야후가 옛날 값만 1/100 로 준 종목(2026-05 전의 NXSN.TA)을 지금 단위로 맞춘다. 하루에 60~160배 뛰는 주가는 없다."""
    c = df["Close"]
    ratio = c / c.shift(1)
    cols = ["Open", "High", "Low", "Close"]
    for d in ratio.index[(ratio > 60) & (ratio < 160)]:
        df.loc[df.index < d, cols] *= 100
    for d in ratio.index[(ratio > 1 / 160) & (ratio < 1 / 60)]:
        df.loc[df.index < d, cols] /= 100
    return df


def fix_jp(out: dict) -> dict:
    """야후 일본 자료의 하루이틀 1/10 로 찍힌 값과 반영되지 않은 분할을 고친다. 고·저가에도 종가와 같은 비율을 곱한다."""
    import update as U
    ys = [y for y in out if y.endswith(".T")]
    if not ys:
        return out
    close = pd.DataFrame({y: out[y]["Close"] for y in ys})
    fixed, _ = U.fix_price_glitches("JP", close, pd.DataFrame(index=close.index), {y: y for y in ys})
    for y in ys:
        k = (fixed[y] / close[y]).reindex(out[y].index)
        for c in ("Open", "High", "Low", "Close"):
            out[y][c] = out[y][c] * k
    return out


def fill_us(out: dict) -> dict:
    """야후가 마지막 거래일 일봉을 비워 보낸 미국 종목을 정규장 마지막 가격으로 채운다(etf_tracker.quotes)."""
    from etf_tracker import last_closed, quotes
    miss = [y for y in out if suffix(y) == "" and not y.startswith("^")]
    if not miss:
        return out
    day = last_closed("US")
    miss = [y for y in miss if out[y].index[-1] < day]
    got = quotes(miss, day) if miss else {}
    for y, (p, hi, lo, vol) in got.items():
        out[y].loc[day, ["Open", "High", "Low", "Close", "Volume"]] = [p, hi, lo, p, vol]
    if miss:
        log(f"일봉에 {day:%Y-%m-%d} 값이 없는 미국 종목 {len(miss)}개 가운데 {len(got)}개를 정규장 마지막 가격으로 채움")
    return out


def fetch_prices(ys: list[str]) -> dict:
    """{야후 티커: 고가·저가·종가·거래량 표}"""
    import yfinance as yf
    out: dict = {}
    for a in range(0, len(ys), 100):
        todo = ys[a:a + 100]
        for _ in range(2):
            if not todo:
                break
            try:
                raw = yf.download(todo, period="3y", interval="1d", auto_adjust=False, group_by="ticker", progress=False, threads=True)
            except Exception as e:  # noqa: BLE001
                log("가격 수집 실패", e)
                continue
            for y in todo:
                if y in raw.columns.get_level_values(0):
                    df = raw[y].dropna(subset=["Close"])
                    if len(df):
                        df.index = pd.to_datetime(df.index).tz_localize(None).normalize()
                        out[y] = fix_unit(cut_today(df, y).copy())
            todo = [y for y in todo if y not in out]
    return fill_us(fix_jp(out))


def metric(y: str, df: pd.DataFrame, cal: pd.DatetimeIndex, bench: pd.Series | None, scale: float) -> dict:
    """산업 강도 탭의 구성 종목과 같은 칸·같은 식(update.py)으로 계산한다. RS 지수는 비교할 종목 묶음이 달라 비운다."""
    import update as U
    r = U.r
    c = df["Close"].astype(float) * scale
    last = c.index[-1]
    full = c.reindex(cal[(cal >= c.index[0]) & (cal <= last)])
    chg = lambda n: r((full.iloc[-1] / full.iloc[-1 - n] - 1) * 100) if len(full) > n and pd.notna(full.iloc[-1 - n]) else None
    ma = {n: c.rolling(n, min_periods=n).mean() for n in (50, 150, 200)}
    up200 = len(c) > 220 and bool(ma[200].iloc[-1] > ma[200].iloc[-21])
    hi = c.iloc[-252:].max() if len(c) >= 60 else None
    dist = c.iloc[-1] / hi - 1 if hi else float("nan")
    U.HIGH_LOW[y] = (df["High"].astype(float) * scale, df["Low"].astype(float) * scale)
    atr_v, atr_p = U.atr14(y, c, last)
    rs_up = None
    if bench is not None and len(bench):
        rs = (c / bench.reindex(c.index).ffill()).dropna()
        if len(rs) >= 50:
            rs_up = bool(rs.iloc[-1] > rs.iloc[-50:].mean())
    return {"close": r(c.iloc[-1], 2 if c.iloc[-1] >= 1 else 4), "chg1": chg(1), "ret5": chg(5), "ret20": chg(20), "ret60": chg(60), "ret200": chg(200),
            "dist_high": r(dist * 100) if hi else None, "above50": None if pd.isna(ma[50].iloc[-1]) else bool(c.iloc[-1] > ma[50].iloc[-1]), "rs_up": rs_up,
            "stage": U.stage_of(c.iloc[-1], ma[50].iloc[-1], ma[150].iloc[-1], ma[200].iloc[-1], up200, dist),
            "atr": r(atr_v, 2), "atr_pct": r(atr_p, 2), "adr_pct": r(U.adr20(y, c, last), 2), "basis": f"{last:%Y-%m-%d}"}


def board_index() -> dict:
    """산업 강도 탭에 있는 종목 {"시장:코드": (구성 종목 칸, 기준일)}"""
    out = {}
    for mk in ("KR", "US", "JP"):
        d = load_json(DATA / f"{mk}.json")
        for it in d.get("items", []):
            for x in it.get("members", []):
                if not x.get("missing"):
                    out[f"{mk}:{x['code'] if mk == 'KR' else x['ticker']}"] = (x, d["basis_date"])
    return out


def write(path: Path, body: dict, stamp: str | None = None) -> bool:
    old = load_json(path)
    if {k: v for k, v in old.items() if k != "updated_at"} == json.loads(json.dumps(body)):
        return False
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps({**({"updated_at": stamp} if stamp else {}), **body}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    return True


# ---------------------------------------------------------------- 묶기
def collect(cfg, tickers, old) -> tuple[dict, list[str]]:
    etfs, errors = {}, []

    def one(t):
        src = cfg["sources"].get(t) or ("naver" if re.fullmatch(r"\d[0-9A-Z]{5}", t) else "yahoo")
        try:
            return t, src, globals()["fetch_" + src](t, cfg), None
        except Exception as e:  # noqa: BLE001  한 ETF가 막혀도 나머지는 갱신한다
            log(f"{t} 받지 못함: {type(e).__name__}: {str(e)[:120]}")
            return t, src, None, f"{type(e).__name__}: {e}"
    if any(cfg["sources"].get(t) == "roundhill" for t in tickers):
        one(next(t for t in tickers if cfg["sources"].get(t) == "roundhill"))   # 파일 하나에 모두 들어 있어 먼저 한 번만 받는다
    with ThreadPoolExecutor(5) as ex:
        got = list(ex.map(one, tickers))
    for t, src, raw, err in got:
        prev = (old.get("etfs") or {}).get(t)
        if err is None:
            rows, lost = merge(raw["rows"], cfg["ids"], cfg["tickers"])
            if lost:
                log(f"{t} 티커를 못 찾은 종목:", "; ".join(lost))
            if rows or t in cfg["notes"]:
                etfs[t] = {"asof": raw["asof"], "src": cfg["issuers"].get(src, "야후 파이낸스"), "full": src != "yahoo", "n": raw.get("n") or len(rows),
                           "sum": round(sum(x["w"] for x in rows[:TOP]), 2), **({"note": cfg["notes"][t]} if t in cfg["notes"] else {}), "rows": rows[:TOP]}
                continue
            err = "종목이 하나도 없음"
        errors.append(f"{t}: {err}")
        if prev and src != "yahoo" and prev.get("asof") and (datetime.now(KST).date() - datetime.strptime(prev["asof"], "%Y-%m-%d").date()).days > STALE_DAYS:
            try:
                rows, _ = merge(fetch_yahoo(t, cfg)["rows"], cfg["ids"], cfg["tickers"])
            except Exception:  # noqa: BLE001  야후도 안 되면 지난 자료를 둔다
                rows = []
            if len(rows) >= 10:
                prev = {"asof": None, "src": "야후 파이낸스", "full": False, "n": len(rows), "sum": round(sum(x["w"] for x in rows[:TOP]), 2), "rows": rows[:TOP]}
        if prev:
            etfs[t] = {**prev, "rows": [dict(x, y=x.get("y")) for x in prev["rows"]]}
    return etfs, errors


def main() -> int:
    cfg, dry = load_json(CFG), "--dry-run" in sys.argv
    names = {x["t"]: x["name"] for p in TRACKERS for g in load_json(p)["groups"] for x in g["items"]}
    tickers = list(names)
    old, old_st = load_json(DATA / "etf_holdings.json"), load_json(DATA / "etf_stocks.json").get("s", {})
    now = datetime.now(KST)
    board = board_index()
    known = load_json(KR_CODES)
    cfg["kr_codes"] = {**known, **{m["name"]: k[3:] for k, (m, _) in board.items() if k.startswith("KR:")}}
    etfs, errors = collect(cfg, tickers, old)
    if not etfs:
        log("받은 구성 종목이 하나도 없어 파일을 그대로 둡니다", errors)
        return 1

    ys = sorted({x["y"] for e in etfs.values() for x in e["rows"] if x.get("y") and suffix(x["y"]) in MARKETS})
    key = lambda y: ":".join(ident(y))
    extra = [y for y in ys if key(y) not in board]
    log(f"ETF {len(etfs)}개 · 종목 {len(ys)}개 · 산업 강도 탭에 없는 종목 {len(extra)}개")
    meta = refresh_meta(extra, load_json(META), f"{now:%Y-%m-%d}")

    # 대만은 거래소(.TW)와 장외(.TWO), 캐나다는 토론토(.TO)와 벤처(.V)가 갈려 둘 다 받아 자료가 긴 쪽을 쓴다
    ALT = {".TW": ".TWO", ".TO": ".V"}
    real = {y: meta.get(y, {}).get("y", y) for y in extra}
    want = set(real.values()) | {y.rsplit(".", 1)[0] + ALT[suffix(y)] for y in extra if suffix(y) in ALT and not meta.get(y, {}).get("cur")}
    mks = {ident(y)[0] for y in extra}
    want |= {b[mk][0] for b in (BENCH, BENCH2) for mk in mks if mk in b}
    prices = fetch_prices(sorted(want))
    for y in extra:
        alt = y.rsplit(".", 1)[0] + ALT[suffix(y)] if suffix(y) in ALT else None
        if alt and len(prices.get(alt, ())) > len(prices.get(real[y], ())):
            real[y] = alt
            meta[y] = {**meta.get(y, {}), **fetch_meta(alt), "at": f"{now:%Y-%m-%d}"}

    stocks, charts = {}, {}
    for mk in sorted(mks):
        mine = [y for y in extra if ident(y)[0] == mk]
        have = [y for y in mine if real[y] in prices]
        bn = [(b[mk][1], prices[b[mk][0]]["Close"]) if mk in b and b[mk][0] in prices else None for b in (BENCH, BENCH2)]
        days = pd.DatetimeIndex(sorted({d for y in have for d in prices[real[y]].index})) if have else pd.DatetimeIndex([])
        if bn[0] is not None and len(have) < 5:   # 종목이 몇 개뿐인 시장은 지수로 거래일을 채운다
            days = days.union(bn[0][1].index)
        cal = days[-DAYS:]
        ch = {"market": mk, "basis_date": f"{cal[-1]:%Y-%m-%d}" if len(cal) else None, "dates": [f"{d:%Y-%m-%d}" for d in cal], "s": {}}
        for name, b in zip(("", "2"), bn):
            if b is not None:
                ch["bench_name" + name] = b[0]
                ch["bench" + name] = [None if pd.isna(v) else round(float(v), 2) for v in b[1].reindex(cal)]
        for y in mine:
            k, code, mt = key(y), ident(y)[1], meta.get(y, {})
            if y not in have:
                if k in old_st:
                    stocks[k] = old_st[k]
                errors.append(f"{y}: 가격을 받지 못함")
                continue
            df = prices[real[y]]
            cur = mt.get("cur") or ""
            scale = 0.01 if cur in SUBUNIT else 1
            second = bn[1] is not None and (real[y].endswith(".KQ") or bool(mt.get("nq")))
            b = bn[1] if second else bn[0]
            row = metric(real[y], df, days, b[1] if b is not None else None, scale)
            name = cfg["names"].get(k) or mt.get("name") or mt.get("en") or next(x["n"] for e in etfs.values() for x in e["rows"] if x.get("y") == y)
            stocks[k] = {"name": name.replace(" Class ", " "), "code": code, "ticker": code if mk == "KR" else real[y], **row, **({"rs_b2": True} if second else {}), "cur": SUBUNIT.get(cur, cur),
                         "mcap": round(mt["shares"] * row["close"]) if mt.get("shares") else None, "ind": industry(mt, cfg)}
            c = df["Close"].astype(float) * scale
            v = df["Volume"].reindex(cal)
            ch["s"][code] = {"c": [fmt_px(x, mk == "KR") for x in c.reindex(cal)], "v": [sig(float(x)) if pd.notna(x) else None for x in v], **({"b": 1} if second else {})}
        charts[mk] = ch

    q = {}
    for t, e in etfs.items():
        rows = []
        for x in e["rows"]:
            y = x.get("y")
            mk, code = ident(y) if y and suffix(y) in MARKETS else ("", "")
            k = f"{mk}:{code}"
            row = {"n": x["n"], "w": round(x["w"], 2), **({"i": round(x["i"], 2)} if round(x.get("i") or 0, 2) else {}), **({"y": y} if y else {})}
            m, basis = board[k] if k in board else (stocks.get(k), None)
            if m:
                row.update(n=m["name"].replace(" Class ", " "), k=code, mk=mk)
                q[k] = {"d1": m.get("chg1"), "d5": m.get("ret5"), "d20": m.get("ret20"), "d60": m.get("ret60"), "basis": basis or m["basis"]}
            rows.append(row)
        e["rows"], e["name"] = rows, names[t]
        log(f"{t:5} {e['asof'] or '-':10} {e['src']:12} {e['n']:3}종목 상위 {len(rows)}개 {e['sum']}% · {rows[0]['n'] + ' ' + str(rows[0]['w']) if rows else e.get('note', '')[:20]}")
    no_link = sorted({x["n"] for e in etfs.values() for x in e["rows"] if "k" not in x})
    if no_link:
        log("누를 수 없는 종목:", "; ".join(no_link))
    if errors:
        log("확인 필요:", errors)
    if dry:
        return 0
    names_kr = {k: v for k, v in sorted(cfg["kr_codes"].items()) if v and f"KR:{v}" not in board}
    if names_kr != known:
        KR_CODES.write_text(json.dumps(names_kr, ensure_ascii=False, indent=0), encoding="utf-8")
    stamp = now.strftime("%Y-%m-%d %H:%M KST")
    changed = [write(DATA / "etf_holdings.json", {"etfs": etfs, "q": q, "errors": errors}, stamp), write(DATA / "etf_stocks.json", {"s": stocks})]
    for mk, ch in charts.items():
        if ch["s"]:
            changed.append(write(DATA / "etf_charts" / f"{mk}.json", ch))
    write(META, {y: meta[y] for y in sorted(meta) if y in set(extra)})
    log("파일", sum(changed), "개를 새로 썼습니다" if any(changed) else "· 바뀐 값 없음")
    return 0


def industry(mt: dict, cfg: dict) -> str | None:
    return mt.get("ind") or cfg.get("industries", {}).get(mt.get("ikey")) or cfg.get("sectors", {}).get(mt.get("skey"))


if __name__ == "__main__":
    sys.exit(main())
