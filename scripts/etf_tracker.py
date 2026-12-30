"""테마 ETF 탭 자료 → docs/data/etf_tracker.json (2026-12-30 사용자 요청)

config/etf_tracker.json 의 미국 상장 ETF마다 3년 일봉과 기간별 수익률을 만든다.
- 당일 등락률은 종가끼리, 그 밖의 수익률과 그래프는 배당을 반영한 수정 종가로 계산한다(운용사·시세 사이트의 연초 대비와 같은 방식).
- 연초 대비는 작년 마지막 거래일 종가가 기준이다. 상장한 지 얼마 안 된 ETF는 상장 첫날 종가부터 계산하고 since 에 그 기간을 적는다.
- 장중에 돌면 아직 끝나지 않은 오늘 값은 버린다.
- 야후가 하루를 빈칸으로 보내면 지난번에 저장한 값으로 채운다. 채우지 못하면 당일 등락률을 비운다(이틀 치를 하루로 적지 않게).
- 받지 못한 ETF는 지난번 자료를 그대로 쓰고, 화면은 그 ETF에만 며칠 종가인지 적는다.
- 내용이 그대로면 파일을 고치지 않는다(빈 커밋 방지).

python scripts/etf_tracker.py            # 수집 + 저장
python scripts/etf_tracker.py --dry-run  # 저장하지 않고 요약만 출력
"""
import json
import sys
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
CFG = ROOT / "config" / "etf_tracker.json"
OUT = ROOT / "docs" / "data" / "etf_tracker.json"
YEARS = 3
WARMUP = 200   # 3년 그래프 첫날부터 200일선이 보이게 앞에 더 싣는 거래일 수


def fetch(tickers):
    """(종가, 수정 종가) 표. 둘 다 날짜 × 티커."""
    import yfinance as yf
    last = None
    for _ in range(2):
        try:
            raw = yf.download(sorted(tickers), period="5y", interval="1d", auto_adjust=False, progress=False, threads=True)
            raw.index = pd.to_datetime(raw.index).tz_localize(None).normalize()
            if len(raw):
                return raw["Close"], raw["Adj Close"]
            last = "빈 응답"
        except Exception as e:  # noqa: BLE001  네트워크 일시 장애: 한 번 더
            last = e
    raise RuntimeError(f"가격 수집 실패: {last}")


def last_closed():
    """마지막으로 끝난 미국 거래일. 달력을 못 읽으면 뉴욕 16:20 뒤에만 오늘 값을 믿는다."""
    try:
        sys.path.insert(0, str(Path(__file__).resolve().parent))
        from aux_sources import last_closed_session
        d = last_closed_session("US")
        if d is not None:
            return d
    except Exception as e:  # noqa: BLE001
        print(f"[etf] 거래일 달력 확인 실패: {e}")
    now = datetime.now(ZoneInfo("America/New_York"))
    today = pd.Timestamp(now.date())
    return today if (now.hour, now.minute) >= (16, 20) else today - pd.Timedelta(days=1)


def saved_series(old):
    """지난번 파일 → {티커: 수정 종가}. 못 읽는 파일이면 빈 사전."""
    dates = pd.to_datetime(old.get("dates") or [])
    out = {}
    for g in old.get("groups") or []:
        for x in g["items"]:
            if x.get("c"):
                s = pd.Series(x["c"], index=dates[x["k"]:x["k"] + len(x["c"])], dtype=float).dropna()
                out[x["t"]] = s
    return out


def fill_gaps(px, adj, old, sessions):
    """빈 거래일을 지난번 자료의 등락률로 이어 채운다. 첫 거래일 전은 상장 전이라 건드리지 않는다."""
    if px.empty:
        return px, adj
    for d in sessions[sessions > px.index[0]].difference(px.index):
        p = px.index[px.index < d][-1]
        if d in old.index and p in old.index:
            r = old[d] / old[p]
            px.loc[d], adj.loc[d] = px[p] * r, adj[p] * r
            px, adj = px.sort_index(), adj.sort_index()
    return px, adj


def returns(px, adj, sessions):
    """기간별 수익률(%)과 상장 첫날부터 계산한 기간 이름."""
    last = adj.index[-1]
    pct = lambda a, b: round((float(b) / float(a) - 1) * 100, 2)
    ses = sessions[sessions <= last]
    out, since = {}, []
    out["d1"] = pct(px.iloc[-2], px.iloc[-1]) if len(px) > 1 and len(ses) > 1 and px.index[-2] == ses[-2] else None
    for key, n in (("d5", 5), ("d20", 20)):
        base = adj[:ses[-1 - n]] if len(ses) > n else adj[:0]
        out[key] = pct(base.iloc[-1], adj.iloc[-1]) if len(base) else None
    for key, start in (("ytd", pd.Timestamp(last.year - 1, 12, 31)), ("y1", last - pd.DateOffset(years=1)), ("y3", last - pd.DateOffset(years=YEARS))):
        base = adj[:start]
        if not len(base):
            since.append(key)
        out[key] = pct(base.iloc[-1] if len(base) else adj.iloc[0], adj.iloc[-1])
    return out, since


def build(cfg, close, adjc, old, cut):
    prev = saved_series(old)
    errors, data = [], {}
    tickers = [x["t"] for g in cfg["groups"] for x in g["items"]]
    for t in tickers:
        px = close[t].dropna()[:cut] if close is not None and t in close else pd.Series(dtype=float)
        adj = adjc[t].reindex(px.index) if len(px) else px
        data[t] = (px, adj.fillna(px))
    sessions = pd.DatetimeIndex(sorted({d for px, _ in data.values() for d in px.index} | {d for s in prev.values() for d in s.index if d <= cut}))
    for t in tickers:
        px, adj = data[t]
        if px.empty:
            errors.append(f"{t}: 새 가격을 받지 못함")
            px = adj = prev.get(t, px)
        data[t] = fill_gaps(px, adj, prev.get(t, pd.Series(dtype=float)), sessions)
    have = [px.index[-1] for px, _ in data.values() if len(px)]
    if not have:
        raise RuntimeError("쓸 수 있는 가격이 하나도 없습니다")
    basis = max(have)
    start = sessions[sessions <= basis - pd.DateOffset(years=YEARS)]
    k0 = sessions.get_loc(start[-1]) if len(start) else 0
    dates = sessions[max(0, k0 - WARMUP):]
    groups = []
    for g in cfg["groups"]:
        items = []
        for x in g["items"]:
            px, adj = data[x["t"]]
            it = {"t": x["t"], "name": x["name"], "en": x["en"]}
            if len(px):
                ret, since = returns(px, adj, sessions)
                a = adj[dates[0]:]
                k = int(dates.get_loc(a.index[0]))
                row = a.reindex(dates[k:dates.get_loc(a.index[-1]) + 1])
                it.update(basis=f"{px.index[-1]:%Y-%m-%d}", close=round(float(px.iloc[-1]), 2), **ret, since=since,
                          listed=f"{adj.index[0]:%Y-%m-%d}" if "y3" in since else None,
                          k=k, c=[None if pd.isna(v) else round(float(v), 3) for v in row])
            items.append(it)
        groups.append({"id": g["id"], "name": g["name"], "items": items})
    return {"basis_date": f"{basis:%Y-%m-%d}", "start": f"{sessions[k0]:%Y-%m-%d}", "dates": [f"{d:%Y-%m-%d}" for d in dates],
            "groups": groups, "errors": errors}


def same(old, body):
    """지난번 파일과 같은가. 야후 수정 종가는 받을 때마다 소수 셋째 자리가 하나씩 달라져서 그만큼은 같은 값으로 본다."""
    def split(d):
        items = [x for g in d.get("groups") or [] for x in g["items"]]
        rest = [{k: v for k, v in x.items() if k != "c"} for x in items]
        return [d.get(k) for k in ("basis_date", "start", "dates", "errors")], rest, [x.get("c") or [] for x in items]
    a, b = split(old), split(body)
    near = lambda u, v: u == v or (u is not None and v is not None and abs(u - v) < 0.0025)
    return a[:2] == b[:2] and all(len(p) == len(q) and all(map(near, p, q)) for p, q in zip(a[2], b[2]))


def main():
    cfg = json.loads(CFG.read_text(encoding="utf-8"))
    try:
        old = json.loads(OUT.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        old = {}
    close = adjc = None
    try:
        close, adjc = fetch({x["t"] for g in cfg["groups"] for x in g["items"]})
    except RuntimeError as e:
        print(f"[etf] {e}")
    try:
        body = build(cfg, close, adjc, old, last_closed())
    except RuntimeError as e:
        print(f"[etf] {e} · 파일을 그대로 둡니다")
        return 1
    for g in body["groups"]:
        for x in g["items"]:
            print(f"[etf] {x['t']:5} {x.get('basis')} 당일 {x.get('d1')} 연초 {x.get('ytd')} 3년 {x.get('y3')} {x.get('listed') or ''}")
    if body["errors"]:
        print("[etf] 확인 필요:", body["errors"])
    if same(old, body):
        print("[etf] 바뀐 값 없음 · 파일을 그대로 둡니다")
    elif "--dry-run" not in sys.argv:
        out = {"updated_at": datetime.now(ZoneInfo("Asia/Seoul")).strftime("%Y-%m-%d %H:%M KST"), **body}
        OUT.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main())
