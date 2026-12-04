"""차트북 분기 실적 검사: 전년 같은 분기 대비 증가율, 흑전·적전, 두 분기와 실적 가속, 캐시 합치기."""
import datetime as dt
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import watchlist_fetch as wf  # noqa: E402

# 디케이티(290550.KQ) 2026-12-04 야후 분기 재무(원). 화면 캡처의 3분기 +41.5%·+168.0%·+69.7%와 같아야 한다
DKT = {"2025-09-30": [105770632750.0, 4808705760.0, 5055756330.0],
       "2025-12-31": [114806593300.0, 6066703300.0, 7994394880.0],
       "2026-03-31": [115647783970.0, 8846163910.0, 13873280540.0],
       "2026-06-30": [147976022850.0, 10049203210.0, 10492094370.0],
       "2026-09-30": [149647877010.0, 12887586190.0, 8578489030.0]}


class ErTest(unittest.TestCase):
    def test_latest_quarter_yoy(self):
        self.assertEqual(wf.er_of(DKT), {"q": "26년 3분기", "s": 41.5, "o": 168.0, "n": 69.7})

    def test_two_quarters_and_acceleration(self):
        q = {**DKT, "2025-06-30": [118.8e9, 8.2e9, 6.0e9]}
        e = wf.er_of(q)
        self.assertEqual(e["p"]["q"], "26년 2분기")
        self.assertEqual((e["p"]["s"], e["p"]["o"]), (24.6, 22.6))
        self.assertTrue(e["ac"])
        slow = {**DKT, "2025-06-30": [80e9, 3e9, 6.0e9]}   # 2분기가 더 빨랐으면 가속이 아니다
        self.assertNotIn("ac", wf.er_of(slow))

    def test_turnaround_words(self):
        self.assertEqual(wf.growth(5, -3), "흑전")
        self.assertEqual(wf.growth(-5, 3), "적전")
        self.assertEqual(wf.growth(-5, -3), "적지")
        self.assertIsNone(wf.growth(None, 3))

    def test_fiscal_month_label(self):
        self.assertEqual(wf.q_label("2026-07-31"), "26년 7월 결산")
        self.assertEqual(wf.q_label("2026-12-31"), "26년 4분기")

    def test_refresh_merges_and_skips_fresh(self):
        today = dt.date(2026, 12, 4)
        cache = {"OLD": {"t": "2026-11-01", "q": {"2025-06-30": [1, 2, 3]}},
                 "NEW": {"t": "2026-12-03", "q": {"2026-09-30": [1, 1, 1]}}}
        calls = []

        def fake(sym, session):
            calls.append(sym)
            return {"2026-09-30": [9, None, 9]}
        orig, wf.fetch_fin = wf.fetch_fin, fake
        try:
            self.assertEqual(wf.refresh_er(["OLD", "NEW"], cache, None, today), (1, 0))
        finally:
            wf.fetch_fin = orig
        self.assertEqual(calls, ["OLD"])
        self.assertEqual(cache["OLD"]["q"], {"2025-06-30": [1, 2, 3], "2026-09-30": [9, None, 9]})
        self.assertEqual(cache["OLD"]["t"], "2026-12-04")

    def test_add_er_only_stocks(self):
        st, ix = {"y": "AAA", "c": [1]}, {"y": "^KS11", "c": [1]}
        n = wf.add_er([("ai", [{"items": [st]}]), ("macro", [{"items": [ix]}])],
                      {"AAA": {"q": DKT}, "^KS11": {"q": DKT}})
        self.assertEqual(n, 1)
        self.assertEqual(st["er"]["s"], 41.5)
        self.assertNotIn("er", ix)


if __name__ == "__main__":
    unittest.main()
