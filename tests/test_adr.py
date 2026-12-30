"""시장상황판 종목 상세에 쓰는 ADR(20일) 계산 검사(2026-12-30). 차트북 화면과 같은 식이어야 한다."""
import os
import sys
import unittest

import pandas as pd

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "scripts"))
import update as u  # noqa: E402


class Adr(unittest.TestCase):
    def setUp(self):
        self.addCleanup(u.HIGH_LOW.clear)

    def put(self, ranges):
        idx = pd.bdate_range("2026-11-02", periods=len(ranges))
        low = pd.Series(100.0, index=idx)
        u.HIGH_LOW["T"] = (low * (1 + pd.Series(ranges, index=idx) / 100), low)
        return pd.Series(100.0, index=idx)

    def test_average_of_last_20_days_only(self):
        c = self.put([50] * 10 + [4] * 10 + [6] * 10)
        self.assertAlmostEqual(u.adr20("T", c, c.index[-1]), 5.0)
        self.assertAlmostEqual(u.adr20("T", c, c.index[19]), 27.0)   # 기준일 뒤 날짜는 쓰지 않는다

    def test_missing_or_short_history(self):
        self.assertIsNone(u.adr20("X", pd.Series([1.0], index=pd.bdate_range("2026-11-02", periods=1)), pd.Timestamp("2026-11-02")))
        c = self.put([5] * 9)
        self.assertIsNone(u.adr20("T", c, c.index[-1]))

    def test_atr_unchanged_by_shared_table(self):
        c = self.put([5] * 30)
        atr, pct = u.atr14("T", c, c.index[-1])
        self.assertAlmostEqual(atr, 5.0)
        self.assertAlmostEqual(pct, 5.0)


if __name__ == "__main__":
    unittest.main()
