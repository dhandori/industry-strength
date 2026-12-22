"""종가를 지키는 두 장치 검사(2026-12-22).

1) 상황판: 장이 열린 뒤에는 TradingView 지금 시세로 직전 거래일 종가를 덮어쓰지 않는다.
2) 차트북: 야후가 마지막 거래일을 빈칸으로 줘도 그 봉이 사라지지 않는다."""
import datetime as dt
import os
import sys
import unittest
from unittest import mock
from zoneinfo import ZoneInfo

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "scripts"))
import pandas as pd  # noqa: E402

import aux_sources as aux  # noqa: E402
import update as up  # noqa: E402
import watchlist_fetch as w  # noqa: E402

SEOUL, NY = ZoneInfo("Asia/Seoul"), ZoneInfo("America/New_York")
day = pd.Timestamp


class QuoteSession(unittest.TestCase):
    def pair(self, m, *now, tz=SEOUL):
        t = dt.datetime(*now, tzinfo=tz)
        return aux.last_closed_session(m, t), aux.quote_session(m, t)

    def test_before_open_quote_is_last_close(self):
        a, b = self.pair("KR", 2026, 12, 22, 7, 30)
        self.assertEqual((a, b), (day("2026-12-21"), day("2026-12-21")))

    def test_during_session_quote_is_today(self):
        a, b = self.pair("KR", 2026, 12, 22, 10, 46)
        self.assertEqual((a, b), (day("2026-12-21"), day("2026-12-22")))

    def test_just_after_close_still_waits(self):
        a, b = self.pair("KR", 2026, 12, 22, 15, 35)
        self.assertNotEqual(a, b)

    def test_after_close_and_weekend(self):
        self.assertEqual(*self.pair("KR", 2026, 12, 22, 16, 0))
        self.assertEqual(*self.pair("KR", 2026, 12, 20, 12, 0))

    def test_us(self):
        self.assertNotEqual(*self.pair("US", 2026, 12, 21, 11, 0, tz=NY))
        self.assertEqual(*self.pair("US", 2026, 12, 21, 16, 30, tz=NY))


class TvCheck(unittest.TestCase):
    def run_check(self, live):
        c = pd.DataFrame({"a": [178100.0, 185600.0]}, index=pd.to_datetime(["2026-12-18", "2026-12-21"]))
        with mock.patch.object(aux, "last_closed_session", return_value=day("2026-12-21")), \
                mock.patch.object(aux, "quote_session", return_value=live), \
                mock.patch.object(aux, "tv_quotes", return_value={"KRX:005930": (181000.0, 1.0)}), \
                mock.patch.object(aux, "tv_symbol", return_value="KRX:005930"):
            out, _ = up.tv_check("KR", [{"id": "a", "ticker": "005930.KS", "code": "005930"}], c, c * 0 + 1)
        return out["a"].iloc[-1]

    def test_intraday_price_never_replaces_close(self):
        self.assertEqual(self.run_check(day("2026-12-22")), 185600.0)

    def test_after_close_still_corrects(self):
        self.assertEqual(self.run_check(day("2026-12-21")), 181000.0)


def chart(closes, days, **meta):
    ts = [int(dt.datetime.strptime(d, "%y%m%d").replace(tzinfo=dt.timezone.utc).timestamp()) for d in days]
    return {"meta": {"gmtoffset": 32400, **meta}, "timestamp": ts,
            "indicators": {"quote": [{k: list(closes) for k in ("open", "high", "low", "close", "volume")}]}}


class FillGaps(unittest.TestCase):
    days = ["261216", "261217", "261218", "261221"]
    old = {"d": days, "o": [10, 11, 12, 13], "h": [11, 12, 13, 15], "l": [9, 10, 11, 12], "c": [10, 11, 12, 14], "v": [1, 2, 3, 4]}
    now = int(dt.datetime(2026, 12, 21, 21, 35, tzinfo=dt.timezone.utc).timestamp())

    def test_blank_last_day_comes_from_previous_run(self):
        q = w.fill_gaps(chart([10, 11, 12, None], self.days), self.old, self.now)["indicators"]["quote"][0]
        self.assertEqual([q[k][-1] for k in ("open", "high", "low", "close", "volume")], [13, 15, 12, 14, 4])

    def test_missing_last_row_comes_from_previous_run(self):
        r = w.fill_gaps(chart([10, 11, 12], self.days[:3]), self.old, self.now)
        self.assertEqual(r["indicators"]["quote"][0]["close"], [10, 11, 12, 14])
        self.assertEqual(len(r["timestamp"]), 4)

    def test_split_blocks_previous_bar(self):
        q = w.fill_gaps(chart([5, 5.5, 6, None], self.days), self.old, self.now)["indicators"]["quote"][0]
        self.assertIsNone(q["close"][-1])

    def test_meta_price_used_only_after_close(self):
        at = int(dt.datetime(2026, 12, 21, 6, 30, tzinfo=dt.timezone.utc).timestamp())
        meta = dict(regularMarketPrice=14.5, regularMarketTime=at)
        q = w.fill_gaps(chart([10, 11, 12, None], self.days, **meta), None, self.now)["indicators"]["quote"][0]
        self.assertEqual(q["close"][-1], 14.5)
        live = {"regular": {"start": at - 3600, "end": at + 3600}}
        q = w.fill_gaps(chart([10, 11, 12, None], self.days, currentTradingPeriod=live, **meta), None, at)["indicators"]["quote"][0]
        self.assertIsNone(q["close"][-1])


if __name__ == "__main__":
    unittest.main()
