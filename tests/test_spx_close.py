"""포지셔닝 탭이 쓰는 S&P500 종가 파일 검사(2026-12-24)."""
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "scripts"))
import spx_close as s  # noqa: E402


class SpxClose(unittest.TestCase):
    def run_main(self, tmp, yahoo, highs, cut, old=None):
        out = Path(tmp) / "spx_close.json"
        if old is not None:
            out.write_text(json.dumps({"rows": old}))
        with mock.patch.object(s, "OUT", out), mock.patch.object(s, "yahoo", yahoo), \
                mock.patch.object(s, "from_highs", highs), mock.patch.object(s, "last_closed", lambda: cut):
            self.assertEqual(s.main(), 0)
        return json.loads(out.read_text()) if out.exists() else None

    def test_parse_skips_blank_and_uses_new_york_date(self):
        j = {"chart": {"result": [{"timestamp": [1797949800, 1798036200], "indicators": {"quote": [{"close": [7318.0698, None]}]}}]}}
        self.assertEqual(s.parse_yahoo(j), {"2026-12-22": 7318.07})

    def test_intraday_value_is_dropped(self):
        with tempfile.TemporaryDirectory() as t:
            got = self.run_main(t, lambda: {"2026-12-22": 1.0, "2026-12-23": 2.0}, dict, "2026-12-22")
        self.assertEqual((got["date"], got["close"]), ("2026-12-22", 1.0))

    def test_highs_fills_yahoo_gap(self):
        with tempfile.TemporaryDirectory() as t:
            got = self.run_main(t, lambda: {"2026-12-22": 1.0}, lambda: {"2026-12-22": 9.0, "2026-12-23": 2.0}, "2026-12-23")
        self.assertEqual(got["rows"], [["2026-12-22", 1.0], ["2026-12-23", 2.0]])
        self.assertEqual(got["source"], "52주 신고가 자료")

    def test_both_fail_keeps_file(self):
        def boom():
            raise OSError("차단")
        with tempfile.TemporaryDirectory() as t:
            got = self.run_main(t, boom, boom, "2026-12-23", old=[["2026-12-22", 1.0]])
        self.assertEqual(got, {"rows": [["2026-12-22", 1.0]]})


if __name__ == "__main__":
    unittest.main()
