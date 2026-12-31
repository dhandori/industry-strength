"""일본 외국인 매매 → docs/data/jp_flow.json (매크로 지수 탭의 일본 칸, 2026-12-31 사용자 요청)

재무성 '대외 및 대내 증권매매계약 등의 상황'(주간, 지정 보고기관 기준) CSV 에서 두 줄을 뽑는다.
- 외국인(비거주자)의 일본 주식·투자펀드 순매수(대내 증권투자)
- 일본 투자자(거주자)의 해외 중장기채 순매수(대외 증권투자)
단위는 억 엔이고, 한 주는 일요일부터 토요일까지다. 다음 주 목요일 08:50(KST)에 발표한다.
2014년에 투자펀드 분류가 바뀌어 그 전 값과 이어 볼 수 없어서 2014년부터 쓴다.
일본거래소의 투자부문별 매매(매주)와 신용잔고는 이용 약관이 다시 게시하는 것을 막아 쓰지 않는다(2026-12-31 확인).
받지 못하거나 모양이 바뀌면 파일을 그대로 둔다.

python scripts/jp_flow.py            # 수집 + 저장
python scripts/jp_flow.py --dry-run  # 저장하지 않고 요약만 출력
"""
from __future__ import annotations

import csv
import io
import json
import re
import sys
import unicodedata
from datetime import date, datetime
from pathlib import Path
from zoneinfo import ZoneInfo

import requests

URL = "https://www.mof.go.jp/policy/international_policy/reference/itn_transactions_in_securities/week.csv"
OUT = Path(__file__).resolve().parent.parent / "docs" / "data" / "jp_flow.json"
START = "2014-01-01"
BOND, STOCK = 6, 14   # 순매수 칸 자리: 대외 중장기채, 대내 주식·투자펀드


def period(text: str) -> tuple[date, date] | None:
    """'2026．12．13～ 12．19' → (시작일, 끝일). 해를 넘기는 주는 끝나는 해를 적기도, 안 적기도 한다."""
    m = re.fullmatch(r"(\d{4})\.(\d+)\.(\d+)[~-](?:(\d{4})\.)?(\d+)\.(\d+)", re.sub(r"\s", "", unicodedata.normalize("NFKC", text)).replace("〜", "~"))
    if not m:
        return None
    y, m1, d1, y2, m2, d2 = (int(x) if x else None for x in m.groups())
    return date(y, m1, d1), date(y2 or (y + 1 if m2 < m1 else y), m2, d2)


def parse(text: str) -> list[list]:
    """[[주 끝 날짜, 외국인 주식 순매수, 일본인 해외 중장기채 순매수]] 오래된 주부터."""
    rows = list(csv.reader(io.StringIO(text)))
    head = next((r for r in rows if r and any("Equity and investment fund" in c for c in r)), None)
    nets = next((r for r in rows if len(r) > STOCK and r[1] == "Acquisition"), None)
    if not head or not nets or nets[BOND] != "Net" or nets[STOCK] != "Net" or "Long-term debt" not in head[BOND - 2] or "Equity" not in head[STOCK - 2]:
        raise ValueError("재무성 표의 칸 순서가 바뀌었습니다")
    num = lambda s: int(s.replace(",", "").strip())
    out = []
    for r in rows:
        p = period(r[0]) if r and r[0] else None
        if p and len(r) > STOCK and r[STOCK].strip() and p[1].isoformat() >= START:
            out.append([p[1].isoformat(), num(r[STOCK]), num(r[BOND])])
    out.sort()
    gaps = [b[0] for a, b in zip(out, out[1:]) if (date.fromisoformat(b[0]) - date.fromisoformat(a[0])).days != 7]
    if len(out) < 500 or gaps:
        raise ValueError(f"주간 자료가 이어지지 않습니다: {len(out)}주, {gaps[:5]}")
    return out


def main() -> int:
    try:
        r = requests.get(URL, headers={"User-Agent": "Mozilla/5.0"}, timeout=40)
        r.raise_for_status()
        series = parse(r.content.decode("cp932"))
    except (requests.RequestException, ValueError) as e:
        print(f"[jp_flow] 받지 못해 파일을 그대로 둡니다: {e}")
        return 1
    print(f"[jp_flow] {series[0][0]} ~ {series[-1][0]} {len(series)}주 · 최근 {series[-3:]}")
    try:
        old = json.loads(OUT.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        old = {}
    if old.get("series") == series:
        print("[jp_flow] 바뀐 값 없음")
    elif "--dry-run" not in sys.argv:
        stamp = datetime.now(ZoneInfo("Asia/Seoul")).strftime("%Y-%m-%d %H:%M KST")
        OUT.write_text(json.dumps({"updated_at": stamp, "unit": "억 엔", "series": series}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main())
