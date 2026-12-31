"""일본 외국인 매매 수집기 검사(네트워크 없음): python -m unittest tests.test_jp_flow"""
import sys
import unittest
from datetime import date, timedelta
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import jp_flow as F   # noqa: E402

A = ["Equity and investment fund shares", "", "", "Long-term debt securities", "", "", "Subtotal", "Short-term debt securities", "", "", "Total"]
B = ["Acquisition", "Disposition", "Net", "Acquisition", "Disposition", "Net", "Net", "Acquisition", "Disposition", "Net", "Net"]


def table(weeks, head=A, skip=None):
    line = lambda cells: ",".join(f'"{c}"' for c in cells)
    out = [line([""] + head + head), line([""] + B + B)]
    d = date(2013, 12, 29)
    for i in range(weeks):
        e = d + timedelta(days=6)
        if i != skip:
            v = [f"{(i * 100 + k):,} " for k in range(22)]
            v[13] = f"-{i + 1:,} "
            out.append(line([f"{d.year}．{d.month}．{d.day}～ {e.month}．{e.day}"] + v))
        d += timedelta(days=7)
    return "\n".join(out)


class Flow(unittest.TestCase):
    def test_period(self):
        self.assertEqual(F.period("2026．12．13～ 12．19"), (date(2026, 12, 13), date(2026, 12, 19)))
        self.assertEqual(F.period("2025．12．28～ 1．3"), (date(2025, 12, 28), date(2026, 1, 3)))
        self.assertEqual(F.period("2025．12．28～ 2026．1．3"), (date(2025, 12, 28), date(2026, 1, 3)))
        self.assertIsNone(F.period("（備考）"))

    def test_columns_and_sign(self):
        s = F.parse(table(520))
        self.assertEqual((s[0], len(s)), (["2014-01-04", -1, 5], 520))
        self.assertEqual(s[-1][1:], [-520, 51905])

    def test_broken_table_is_rejected(self):
        for bad in (table(520, skip=300), table(100), table(520, head=A[3:] + A[:3]), ""):
            with self.assertRaises(ValueError):
                F.parse(bad)


if __name__ == "__main__":
    unittest.main()
