"""S&P500 매 거래일 종가를 docs/data/spx_close.json 에 쓴다(2026-12-24 사용자 요청).

포지셔닝 탭의 '현재 S&P500' 칸과 CTA 트리거까지의 거리는 원래 수요일 보고서에 적힌 종가를 다음 주까지 그대로 썼다.
그래서 지수가 트리거를 넘어도 화면은 며칠 전 값으로 '아래'라고 적었다. 이제 화면(docs/positioning.js)이 이 파일을 읽는다.

자료: 야후 일봉(^GSPC). 야후를 못 받거나 마지막 거래일이 빈칸이면 52주 신고가 자료(highs.json)의 지수 종가로 채운다.
둘 다 없으면 파일을 그대로 둔다.
장중에 돌면 아직 끝나지 않은 오늘 값은 버린다. 새 거래일이 없으면 파일을 고치지 않는다(빈 커밋 방지).
"""
from __future__ import annotations

import json
import sys
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "docs" / "data" / "spx_close.json"
HIGHS = ROOT / "docs" / "data" / "highs.json"
URL = "https://query1.finance.yahoo.com/v8/finance/chart/%5EGSPC?range=3mo&interval=1d"
KEEP = 60  # 거래일


def parse_yahoo(j: dict) -> dict[str, float]:
    """야후 차트 응답 → {뉴욕 날짜: 종가}. 빈 값은 뺀다."""
    r = j["chart"]["result"][0]
    ny = ZoneInfo("America/New_York")
    return {datetime.fromtimestamp(t, timezone.utc).astimezone(ny).date().isoformat(): round(float(c), 2)
            for t, c in zip(r["timestamp"], r["indicators"]["quote"][0]["close"]) if c}


def yahoo() -> dict[str, float]:
    req = urllib.request.Request(URL, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=20) as f:
        return parse_yahoo(json.load(f))


def from_highs(path: Path = HIGHS) -> dict[str, float]:
    days = json.loads(path.read_text(encoding="utf-8"))["markets"]["US"]["days"]
    return {d["d"]: round(float(d["idx_close"]), 2) for d in days if d.get("idx_close")}


def last_closed() -> str:
    """마지막으로 끝난 미국 거래일(조기 폐장일 포함). 달력을 못 읽으면 뉴욕 16:20 뒤에만 오늘 값을 믿는다."""
    try:
        sys.path.insert(0, str(Path(__file__).resolve().parent))
        from aux_sources import last_closed_session
        d = last_closed_session("US")
        if d is not None:
            return d.date().isoformat()
    except Exception as e:  # noqa: BLE001
        print(f"거래일 달력 확인 실패: {e}")
    now = datetime.now(ZoneInfo("America/New_York"))
    done = (now.hour, now.minute) >= (16, 20)
    return (now.date() if done else now.date() - timedelta(days=1)).isoformat()


def merge(old: list, new: dict[str, float], cut: str) -> list:
    """옛 기록에 새 종가를 덮어쓴다. cut 뒤 날짜(장중 값)는 버린다."""
    m = {d: c for d, c in old}
    m.update(new)
    return [[d, m[d]] for d in sorted(m) if d <= cut][-KEEP:]


def main() -> int:
    old = json.loads(OUT.read_text(encoding="utf-8")).get("rows", []) if OUT.exists() else []
    new, src = {}, {}
    for name, fn in (("52주 신고가 자료", from_highs), ("야후", yahoo)):  # 뒤에 받은 야후 값이 이긴다
        try:
            got = fn()
        except Exception as e:  # noqa: BLE001
            print(f"{name} 받기 실패: {e}")
            continue
        new.update(got)
        src.update(dict.fromkeys(got, name))
    rows = merge(old, new, last_closed())
    if not rows or rows == old:
        print("새 종가 없음 · 파일을 그대로 둡니다")
        return 0
    out = {"updated_at": datetime.now(ZoneInfo("Asia/Seoul")).strftime("%Y-%m-%d %H:%M KST"), "date": rows[-1][0],
           "close": rows[-1][1], "source": src.get(rows[-1][0], "이전 기록"), "_note": "S&P500(^GSPC) 매 거래일 종가. scripts/spx_close.py", "rows": rows}
    OUT.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"S&P500 {rows[-1][0]} 종가 {rows[-1][1]:,.2f} ({out['source']})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
