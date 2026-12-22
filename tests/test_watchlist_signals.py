"""차트북 텔레그램 재료 검사: 섹터 상태, RS 80 이상 유지 기간, 새로 좋아진·버티는·내려온 종목 고르기.
화면 신호와 같은지는 tests/watchlist_check.py 가 같은 자료로 맞대 본다."""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import watchlist_fetch as wf  # noqa: E402
import watchlist_signals as ws  # noqa: E402


def item(y, k="미국", rs=90, rk=30, last=1.0, day="261221", swing=0.01, **kw):
    """1년 내내 오르는 종목. last 는 마지막 날 등락 배수."""
    c = [100 * 1.002 ** i for i in range(250)]
    c[-1] = c[-2] * last
    flat = {x: [v * m for v in c] for x, m in (("20", .99), ("50", .97), ("200", .8))}
    return {"y": y, "n": y, "k": k, "c": c, "o": c, "h": [x * (1 + swing) for x in c], "l": [x * (1 - swing) for x in c],
            "v": [1000] * 250, "e": flat, "d": ["250101"] * 249 + [day], "hi": max(c), "lo": min(c), "al": True,
            "ph": round((c[-1] / max(c) - 1) * 100, 1), "rs": rs, "rk": rk, "rg": [rs] * 60, **kw}


def run(items, sec="보안", names=None):
    return ws.picks([("sw", [{"name": sec, "items": items}])], names or {})


class SignalTest(unittest.TestCase):
    def test_sector_state(self):
        self.assertEqual(ws.sector_state(80, 78, 75, 60), "strong")
        self.assertEqual(ws.sector_state(80, 78, 75, 45), "")           # RS 는 높아도 절반이 50일선 아래
        self.assertEqual(ws.sector_state(49, 29, 32, 56), "up")
        self.assertEqual(ws.sector_state(60, 70, 72, 20), "down")
        self.assertEqual(ws.sector_state(90, 70, 85, 22), "")           # 지수보다 덜 빠져 RS 가 오르는 중이면 밀린 섹터가 아니다
        self.assertEqual(ws.sector_state(50, None, None, 80), "")

    def test_new_and_hold(self):
        p = run([item(f"S{i}", last=1.02) for i in range(5)] + [item("LOW", rs=79, last=1.02)], names={"S0": "세일포인트"})["미국"]
        self.assertEqual([x["n"] for x in p["hold"]][0], "세일포인트")
        self.assertEqual((len(p["hold"]), p["hold"][0]["st"]), (5, 30))
        self.assertNotIn("LOW", [x["y"] for x in p["new"] + p["hold"]])
        self.assertEqual((p["sec"][0]["n"], p["sec"][0]["k"], p["sec"][0]["st"]), (6, 5, "strong"))

    def test_quiet_stock_left_out(self):
        # 인수가에 묶여 하루 변동폭이 거의 없는 종목은 버티는 종목·다지는 종목으로 보지 않는다
        p = run([item("DEAL", swing=0.002)])["미국"]
        self.assertEqual((p["hold"], p["near"], p["new"]), ([], [], []))

    def test_lost_streak(self):
        p = run([item("GONE", rs=78, rk=0, rg=[70] * 10 + [85] * 49 + [78]), item("SHORT", rs=78, rk=0, rg=[70] * 50 + [85] * 9 + [78])])["미국"]
        self.assertEqual([(x["y"], x["st"]) for x in p["lost"]], [("GONE", 49)])

    def test_old_day_stale_and_double_listing(self):
        items = [item("A"), item("OLD", day="261210"), item("BAD", stale=True), item("A"), item("B.TW", k="대만"), item("C.T", k="일본", day="261218")]
        p = run(items)
        self.assertEqual([x["y"] for x in p["미국"]["hold"]], ["A"])
        self.assertEqual(p["아시아"]["days"], {"대만": "261221", "일본": "261218"})   # 나라마다 자기 마지막 거래일
        self.assertEqual(len(p["아시아"]["hold"]), 2)

    def test_long_streak_from_add_rs(self):
        mk = lambda y, g: {"y": y, "c": [100 * (1 + g) ** (i / 250) for i in range(251)]}
        a, b = mk("AAA", .5), mk("BBB", 0)
        wf.add_rs([("macro", [{"items": [mk("^GSPC", 0)]}]), ("ai", [{"items": [a, b]}])])
        self.assertEqual((a["rk"], b["rk"]), (wf.RS_LONG, 0))

    def test_failure_keeps_chart_data(self):
        self.assertEqual(wf.telegram_picks([], [("ai", [{"name": "x", "items": [{"k": "미국", "rs": 90}]}])]), {})


if __name__ == "__main__":
    unittest.main()
