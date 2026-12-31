"""테마 ETF 탭 수집기 검사(네트워크 없음): python -m unittest tests.test_etf"""
import json
import sys
import unittest
from datetime import datetime
from pathlib import Path
from unittest.mock import Mock, patch
from zoneinfo import ZoneInfo

import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import etf_holdings as H   # noqa: E402
import etf_tracker as T   # noqa: E402


def frame(cols):
    return pd.DataFrame(cols)


class Tracker(unittest.TestCase):
    def setUp(self):
        self.days = pd.bdate_range("2022-06-01", "2026-12-29")
        n = len(self.days)
        self.old = pd.Series([100 + i * 0.1 for i in range(n)], index=self.days)
        self.new = self.old.where(self.days >= pd.Timestamp("2026-08-06"))
        self.cfg = {"groups": [{"id": "theme", "name": "테마", "items": [{"t": "OLD", "name": "옛", "en": "Old"}, {"t": "NEW", "name": "새", "en": "New"}]}]}

    def items(self, close, adj, old=None, cut="2026-12-29"):
        body = T.build(self.cfg, close, adj, old or {}, pd.Timestamp(cut))
        return body, {x["t"]: x for x in body["groups"][0]["items"]}

    def test_returns_and_listing(self):
        df = frame({"OLD": self.old, "NEW": self.new})
        body, x = self.items(df, df)
        self.assertEqual(x["OLD"]["since"], [])
        self.assertIsNone(x["OLD"]["listed"])
        base = self.old[:"2025-12-31"].iloc[-1]
        self.assertAlmostEqual(x["OLD"]["ytd"], (self.old.iloc[-1] / base - 1) * 100, places=2)
        self.assertEqual(x["NEW"]["since"], ["ytd", "y1", "y3"])
        self.assertEqual(x["NEW"]["listed"], "2026-08-06")
        self.assertEqual(body["dates"][x["NEW"]["k"]], "2026-08-06")
        self.assertEqual(x["NEW"]["ytd"], x["NEW"]["y3"])

    def test_day_change_uses_close_and_unfinished_day_is_dropped(self):
        adj = frame({"OLD": self.old * 0.5, "NEW": self.new})
        adj.iloc[:-1, 0] *= 0.98   # 마지막 날 배당락: 수정 종가의 하루 등락률은 종가와 다르다
        close = frame({"OLD": self.old, "NEW": self.new})
        _, x = self.items(close, adj)
        self.assertAlmostEqual(x["OLD"]["d1"], (self.old.iloc[-1] / self.old.iloc[-2] - 1) * 100, places=2)
        body, _ = self.items(close, adj, cut="2026-12-28")
        self.assertEqual(body["basis_date"], "2026-12-28")

    def test_gap_is_filled_from_saved_or_left_blank(self):
        df = frame({"OLD": self.old, "NEW": self.new})
        saved, _ = self.items(df, df, cut="2026-12-28")
        hole = df.copy()
        hole.loc["2026-12-28", "OLD"] = float("nan")
        _, x = self.items(hole, hole, saved)
        self.assertAlmostEqual(x["OLD"]["d1"], (self.old.iloc[-1] / self.old.iloc[-2] - 1) * 100, places=1)
        _, x = self.items(hole, hole)
        self.assertIsNone(x["OLD"]["d1"])   # 이틀 치를 하루로 적지 않는다

    def test_blank_last_day_uses_regular_market_price(self):
        day, before = self.days[-1], self.days[-2]
        close = frame({"OLD": self.old, "NEW": self.new, "DIV": self.old, "STALE": self.old})
        close.loc[day] = float("nan")
        tk = {t: Mock(**{"history.return_value": frame({"Dividends": [0.0, 0.5 if t == "DIV" else 0.0]})},
                      history_metadata={"regularMarketPrice": 250.0, "regularMarketVolume": 10,
                                        "regularMarketTime": int((before if t == "STALE" else day).tz_localize("America/New_York").timestamp()) + 16 * 3600}) for t in close}
        with patch("yfinance.Ticker", side_effect=tk.get):
            c, a = T.fill_last(close, close * 0.9, day)
        self.assertEqual((c.at[day, "OLD"], c.at[day, "NEW"]), (250.0, 250.0))
        self.assertAlmostEqual(a.at[day, "OLD"], 225.0)
        self.assertTrue(pd.isna(c.at[day, "DIV"]) and pd.isna(c.at[day, "STALE"]))   # 배당락일과 그날 거래가 없던 종목은 채우지 않는다
        with patch("etf_tracker.last_closed", return_value=day), patch("yfinance.Ticker", side_effect=tk.get):
            out = H.fill_us({"OLD": frame({k: self.old[:-1] for k in ("Open", "High", "Low", "Close", "Volume")})})
        self.assertEqual(list(out["OLD"].loc[day]), [250.0, 250.0, 250.0, 250.0, 10.0])

    def test_korean_prices_are_rounded_and_config_codes_are_valid(self):
        df = frame({"OLD": self.old * 100 + 0.123, "NEW": self.new * 100})
        body = T.build(self.cfg, df, df, {}, pd.Timestamp("2026-12-29"), T.MARKETS["KR"]["nd"])
        c = body["groups"][0]["items"][0]["c"]
        self.assertTrue(all(v == round(v, 1) for v in c))
        for m in T.MARKETS.values():
            items = [x for g in json.loads((T.ROOT / "config" / m["file"]).read_text(encoding="utf-8"))["groups"] for x in g["items"]]
            self.assertEqual(len({x["t"] for x in items}), len(items))
            for x in items:
                self.assertRegex(x["t"], {".KS": r"^\d[0-9A-Z]{5}$", ".T": r"^\d[0-9A-Z]{3}$"}.get(m["suffix"], r"^[A-Z]{2,5}$"))

    def test_japanese_misprint_is_repaired_in_both_columns(self):
        close = pd.DataFrame({"1306": self.old * 4})
        good = close["1306"].copy()
        close.iloc[-30:-28, 0] /= 10   # 야후가 이틀을 1/10 로 찍은 경우
        with patch("aux_sources.naver_foreign", return_value=None):
            fixed, adj = T.repair_jp(close, close * 0.9)
        self.assertLess(((fixed["1306"] / good) - 1).abs().max(), 0.001)
        self.assertLess(((adj["1306"] / (good * 0.9)) - 1).abs().max(), 0.001)

    def test_missing_ticker_keeps_saved_and_same(self):
        df = frame({"OLD": self.old, "NEW": self.new})
        saved, _ = self.items(df, df)
        body, x = self.items(df[["OLD"]], df[["OLD"]], saved)
        self.assertEqual(x["NEW"]["basis"], "2026-12-29")
        self.assertTrue(body["errors"])
        again, _ = self.items(df, df)
        again["groups"][0]["items"][0]["c"][5] += 0.001
        self.assertTrue(T.same({"updated_at": "x", **saved}, again))
        again["groups"][0]["items"][0]["c"][5] += 1
        self.assertFalse(T.same(saved, again))


class Holdings(unittest.TestCase):
    def test_to_yahoo(self):
        for a, b in {"000660 KS": "000660.KS", "005930.KQ": "005930.KS", "2408 TT": "2408.TW", "425 HK": "0425.HK", "01211": "1211.HK", "601100 C1": "601100.SS",
                     "300124 C2": "300124.SZ", "285A JP": "285A.T", "IFX GR": "IFX.DE", "ROP SW": "ROP.SW", "BRK.B": "BRK-B", "MAERSK-B.CO": "MAERSK-B.CO", "NVDA": "NVDA", "MDA CN": "MDA.TO"}.items():
            self.assertEqual(H.to_yahoo(a), b, a)
        self.assertEqual(H.ident("000660.KS"), ("KR", "000660"))
        self.assertEqual(H.ident("0700.HK"), ("HK", "0700.HK"))

    def test_roundhill_swaps_are_added_and_cash_is_dropped(self):
        text = "\n".join(["Date,Account,StockTicker,CUSIP,SecurityName,Weightings",
                          "12/30/2026,X,MU,595112103,Micron Technology Inc,1.84%",
                          '12/30/2026,X,595112103 TRS 011928 NM,595112103 TRS 011928 NM,"MICRON TECHNOLOGY, INC.-SWAP-NMRA-L",13.89%',
                          "12/30/2026,X,BTMTQT8 TRS 011828 NM,BTMTQT8 TRS 011828 NM,CXMT CORPORATION-SWAP-NMRA-L,1.13%",
                          "12/30/2026,X,ZZZ9999 TRS 011828 NM,ZZZ9999 TRS 011828 NM,UNKNOWN CO-SWAP-NMRA-L,0.50%",
                          "12/30/2026,X,912797VU8,912797VU8,United States Treasury Bill 01/28/2027,6.96%",
                          "12/30/2026,X,FGXXX,31846V336,First American Government Obligations Fund 12/01/2031,8.21%",
                          "12/30/2026,X,KRW,CASHKRW,SOUTH KOREA WON,0.30%",
                          "12/30/2026,X,Cash&Other,Cash&Other,Cash & Other,-45.06%"])
        f = H.parse_roundhill(text)["X"]
        self.assertEqual(f["asof"], "2026-12-30")
        rows, lost = H.merge(f["rows"], {"BTMTQT8": "688825.SS"})
        self.assertEqual([(r["y"], round(r["w"], 2), round(r["i"], 2)) for r in rows], [("MU", 15.73, 13.89), ("688825.SS", 1.13, 1.13), (None, 0.5, 0.5)])
        self.assertEqual(len(lost), 1)

    def test_defiance_index_swap_is_not_a_stock(self):
        td = lambda *c: "<tr>" + "".join(f"<td>{x}</td>" for x in c) + "</tr>"
        html = 'as of 12/30/2026 <table id="table-full-holdings">' + td("BAICLIINDEX-TRS-08/25/31-L", "Bita Index-swap-gold-l", "BAICLIINDEX-TRS-08/25/31-L", "100.21%", "1") \
            + td("74768A104-TRS-03/31/33-L-QTUP", "Quantinuum Inc.-swap-nmra-l", "74768A104-TRS-03/31/33-L-QTUP", "14.03%", "1") + td("QNT", "Quantinuum Inc", "74768A104", "7.51%", "1") + "</table>"
        rows, lost = H.merge(H.parse_defiance(html)["rows"], {})
        self.assertEqual([(r["y"], round(r["w"], 2)) for r in rows], [("QNT", 21.54)])

    def test_defiance_retries_once_when_table_is_missing(self):
        good = '<table id="table-full-holdings"><tr><td>QNT</td><td>Quantinuum Inc</td><td>74768A104</td><td>7.51%</td></tr></table>'
        with patch.object(H, "get", side_effect=[Mock(text="<html></html>"), Mock(text=good)]) as g, patch.object(H.time, "sleep"):
            self.assertEqual(len(H.fetch_defiance("QTUP", {})["rows"]), 1)
        self.assertEqual(g.call_count, 2)

    def test_tema_spv(self):
        text = "holdings_date,ticker,cusip,proper_name,percent_of_nav,is_cash\n2026-12-29,SPACEX SPV,SPACEX SPV,SPACEX SPV EXPOSURE,0.1965,0\n2026-12-29,SPCX,84615Q103,SPACE EXPLORATION TECHNOLOGIES CORP,0.0465,0\n2026-12-29,,,CASH & CASH EQUIVALENTS,8e-4,1\n"
        rows, _ = H.merge(H.parse_tema(text)["rows"], {"SPACEX SPV": "SPCX"})
        self.assertEqual([(r["y"], round(r["w"], 2), round(r["i"], 2)) for r in rows], [("SPCX", 24.3, 19.65)])

    def test_naver_names_become_codes(self):
        grid = '[{"TRD_DT":"2026-12-29","STK_NM_KOR":"삼성전자","ETF_WEIGHT":30.96},{"TRD_DT":"2026-12-29","STK_NM_KOR":"SK","ETF_WEIGHT":1.2},' \
            '{"TRD_DT":"2026-12-29","STK_NM_KOR":"어떤회사(Reg.S)","ETF_WEIGHT":0.4},{"TRD_DT":"2026-12-29","STK_NM_KOR":"원화현금","ETF_WEIGHT":1.31}]'
        html = 'var CU_data = {"grid_data":' + grid + '};\nvar other = {};'
        cfg = {"kr_codes": {"삼성전자": "005930"}}
        with patch.object(H, "get", return_value=Mock(text=html)), patch.object(H, "kr_code", side_effect=lambda n: {"SK": "034730"}.get(n)):
            d = H.fetch_naver("069500", cfg)
        rows, lost = H.merge(d["rows"], {})
        self.assertEqual(d["asof"], "2026-12-29")
        self.assertEqual([(r["y"], r["n"]) for r in rows][:2], [("005930.KS", "삼성전자"), ("034730.KS", "SK")])
        self.assertEqual((rows[2]["y"], len(rows), len(lost)), (None, 3, 1))
        with self.assertRaises(ValueError):
            H.parse_naver("<html></html>")

    def test_naver_gives_up_after_two_failures(self):
        cfg = {"sources": {}, "issuers": {}, "ids": {}, "tickers": {}, "notes": {}, "kr_codes": {}}
        codes = ["069500", "229200", "396500", "455850", "462900"]
        old = {"etfs": {t: {"asof": f"{datetime.now(H.KST):%Y-%m-%d}", "src": "네이버 증권", "rows": [{"n": "가", "w": 1.0, "y": "005930.KS"}]} for t in codes}}
        with patch.object(H, "get", side_effect=H.requests.ConnectTimeout("끊김")) as g, patch.object(H.time, "sleep"):
            etfs, errors = H.collect(cfg, codes, old)
        self.assertEqual(g.call_count, 4)   # 두 개를 한 번씩 다시 시도하고 멈춘다
        self.assertEqual((len(etfs), len(errors)), (5, 5))

    def test_cut_today_and_unit(self):
        s = pd.DataFrame({"Open": [2.8, 2.85, 292.5], "High": [2.8, 2.85, 292.5], "Low": [2.8, 2.85, 292.5], "Close": [2.8, 2.85, 292.5]}, index=pd.to_datetime(["2026-12-28", "2026-12-29", "2026-12-30"]))
        at = lambda h: datetime(2026, 12, 30, h, 0, tzinfo=ZoneInfo("Asia/Hong_Kong"))
        self.assertEqual(len(H.cut_today(s, "0700.HK", at(15))), 2)
        self.assertEqual(len(H.cut_today(s, "0700.HK", at(17))), 3)
        self.assertAlmostEqual(H.fix_unit(s.copy())["Close"].iloc[0], 280)

    def test_failed_source_keeps_last_rows(self):
        cfg = {"sources": {"AAA": "nope"}, "issuers": {}, "ids": {}, "tickers": {}, "notes": {}}
        etfs, errors = H.collect(cfg, ["AAA"], {"etfs": {"AAA": {"asof": "2026-12-28", "rows": [{"n": "가", "w": 1.0, "y": "MU"}]}}})
        self.assertEqual(etfs["AAA"]["rows"][0]["y"], "MU")
        self.assertEqual(len(errors), 1)

    def test_stale_source_falls_back_to_yahoo_only_when_it_has_ten_stocks(self):
        cfg = {"sources": {"AAA": "nope"}, "issuers": {}, "ids": {}, "tickers": {}, "notes": {}}
        for asof, n, src in (("2020-01-02", 10, "야후 파이낸스"), ("2020-01-02", 7, "운용사"), (f"{datetime.now(H.KST):%Y-%m-%d}", 10, "운용사")):
            old = {"etfs": {"AAA": {"asof": asof, "src": "운용사", "rows": [{"n": "가", "w": 1.0, "y": "MU"}]}}}
            yahoo = {"asof": None, "rows": [(f"T{chr(65 + i)}", "", f"회사{i}", 5.0, False) for i in range(n)]}
            with patch.object(H, "fetch_yahoo", return_value=yahoo):
                etfs, errors = H.collect(cfg, ["AAA"], old)
            self.assertEqual((etfs["AAA"]["src"], len(errors)), (src, 1))


if __name__ == "__main__":
    unittest.main()
