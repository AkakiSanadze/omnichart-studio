import json
import os
import sys
import tempfile
import unittest
from io import BytesIO
from unittest.mock import patch

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if ROOT_DIR not in sys.path:
    sys.path.insert(0, ROOT_DIR)

from api import yahoo as yf_api
from backend import cli, database as db, market_data as md


def _sample_us_quote_summary(price=150.0, shares=1_000_000_000):
    return {
        "price": {
            "symbol": "TESTUS",
            "shortName": "Test US Corp",
            "quoteType": "EQUITY",
            "currency": "USD",
            "regularMarketPrice": {"raw": price},
            "marketCap": {"raw": price * shares},
        },
        "summaryDetail": {
            "trailingPE": {"raw": 15.0},
            "forwardPE": {"raw": 13.5},
            "priceToBook": {"raw": 3.0},
            "dividendYield": {"raw": 0.015},
        },
        "defaultKeyStatistics": {
            "sharesOutstanding": {"raw": shares},
            "trailingEps": {"raw": 10.0},
            "forwardEps": {"raw": 11.5},
            "bookValue": {"raw": 50.0},
            "pegRatio": {"raw": 1.1},
            "enterpriseToEbitda": {"raw": 10.2},
            "priceToSalesTrailing12Months": {"raw": 3.5},
        },
        "financialData": {
            "financialCurrency": "USD",
            "returnOnEquity": {"raw": 0.24},
            "returnOnAssets": {"raw": 0.14},
            "grossMargins": {"raw": 0.48},
            "operatingMargins": {"raw": 0.28},
            "profitMargins": {"raw": 0.22},
            "debtToEquity": {"raw": 45.0},  # Yahoo returns %, normalized to 0.45
            "currentRatio": {"raw": 2.1},
            "revenueGrowth": {"raw": 0.12},
            "earningsGrowth": {"raw": 0.16},
            "freeCashflow": {"raw": 11_000_000_000},
            "operatingCashflow": {"raw": 13_000_000_000},
        },
        "summaryProfile": {
            "sector": "Technology",
            "industry": "Software",
        },
    }


def _sample_us_timeseries(shares=1_000_000_000):
    dates = [
        "2023-03-31", "2023-06-30", "2023-09-30", "2023-12-31",
        "2024-03-31", "2024-06-30", "2024-09-30", "2024-12-31",
    ]
    def mk(vals, cc="USD"):
        return [{"asOfDate": d, "currencyCode": cc, "reportedValue": {"raw": v}} for d, v in zip(dates, vals)]

    return {
        "quarterlyNetIncome": mk([2.0e9, 2.2e9, 2.3e9, 2.5e9, 2.4e9, 2.6e9, 2.8e9, 3.0e9]),
        "quarterlyTotalRevenue": mk([10e9, 10.5e9, 11e9, 11.5e9, 11.2e9, 11.8e9, 12.5e9, 13.0e9]),
        "quarterlyOperatingIncome": mk([2.6e9, 2.8e9, 3.0e9, 3.2e9, 3.1e9, 3.4e9, 3.6e9, 3.9e9]),
        "quarterlyFreeCashFlow": mk([2.2e9, 2.4e9, 2.5e9, 2.7e9, 2.6e9, 2.9e9, 3.0e9, 3.2e9]),
        "quarterlyOperatingCashFlow": mk([2.5e9, 2.7e9, 2.8e9, 3.1e9, 3.0e9, 3.2e9, 3.4e9, 3.6e9]),
        "quarterlyStockholdersEquity": mk([40e9, 41e9, 43e9, 45e9, 46e9, 47e9, 49e9, 50e9]),
        "quarterlyTotalDebt": mk([28e9, 27e9, 26e9, 25e9, 24e9, 23e9, 22e9, 21e9]),
        "quarterlyCashAndCashEquivalents": mk([12e9] * 8),
        "quarterlyCurrentAssets": mk([25e9] * 8),
        "quarterlyCurrentLiabilities": mk([12e9] * 8),
        "quarterlyTotalAssets": mk([90e9, 91e9, 92e9, 93e9, 94e9, 95e9, 96e9, 98e9]),
        "quarterlyOrdinarySharesNumber": mk([shares] * 8),
        "quarterlyDilutedEPS": mk([2.0, 2.2, 2.3, 2.5, 2.4, 2.6, 2.8, 3.0]),
        "annualDilutedEPS": mk([7.5, 8.2, 9.0, 10.8][-4:] if False else [7.5, 8.2, 9.0, 10.8]),
    }


class TestBuffettSuite(unittest.TestCase):
    def setUp(self):
        self.tmpdir = tempfile.TemporaryDirectory()
        self.db_path = os.path.join(self.tmpdir.name, "test_buffett.db")
        self._old_db_env = os.environ.get("OMNICHART_DB_PATH")
        os.environ["OMNICHART_DB_PATH"] = self.db_path
        db.init_db(self.db_path)
        with yf_api._FUND_CACHE_LOCK:
            yf_api._FUND_CACHE.clear()
        with md._CACHE_LOCK:
            md._CACHE.clear()

    def tearDown(self):
        if self._old_db_env is None:
            os.environ.pop("OMNICHART_DB_PATH", None)
        else:
            os.environ["OMNICHART_DB_PATH"] = self._old_db_env
        self.tmpdir.cleanup()

    def test_us_equity_fundamentals_parsing_and_moat(self):
        with patch.object(yf_api, "_fetch_yahoo_quote_summary", return_value=_sample_us_quote_summary()), \
             patch.object(yf_api, "_fetch_yahoo_timeseries", return_value=_sample_us_timeseries()):
            data = yf_api.get_stock_fundamentals_data("TESTUS", force_refresh=True)

        self.assertTrue(data["ok"])
        self.assertTrue(data["isEquity"])
        self.assertEqual(data["currency"], "USD")
        cur = data["current"]
        self.assertIsNotNone(cur)
        self.assertGreater(cur["grahamNumber"], 0)
        self.assertGreater(cur["compositeFairValue"], 0)
        self.assertGreaterEqual(cur["piotroskiFScore"], 6)
        self.assertLessEqual(cur["piotroskiFScore"], 9)
        self.assertGreaterEqual(cur["moatScore"], 55)
        self.assertLessEqual(cur["moatScore"], 100)
        self.assertEqual(len(data["points"]), 8)

    def test_gbp_pence_normalization_for_lse_stock(self):
        # Simulate BGEO.L: price 4850 GBp (48.50 GBP), 45M shares, marketCap = 2.1825B GBP, statements in GBP
        shares = 45_000_000
        qs = {
            "price": {
                "symbol": "BGEO.L",
                "shortName": "Bank of Georgia Group PLC",
                "quoteType": "EQUITY",
                "currency": "GBp",
                "regularMarketPrice": {"raw": 4850.0},
                "marketCap": {"raw": 48.50 * shares},
            },
            "summaryDetail": {"trailingPE": {"raw": 5.2}, "priceToBook": {"raw": 1.3}},
            "defaultKeyStatistics": {
                "sharesOutstanding": {"raw": shares},
                "trailingEps": {"raw": 9.3},   # 9.30 GBP -> 930 GBp
                "bookValue": {"raw": 37.3},    # 37.30 GBP -> 3730 GBp
            },
            "financialData": {
                "financialCurrency": "GBP",
                "returnOnEquity": {"raw": 0.27},
                "profitMargins": {"raw": 0.35},
                "debtToEquity": {"raw": 35.0},
                "revenueGrowth": {"raw": 0.14},
            },
            "summaryProfile": {"sector": "Financial Services", "industry": "Banks - Regional"},
        }
        ts = {
            "quarterlyNetIncome": [{"asOfDate": "2024-06-30", "currencyCode": "GBP", "reportedValue": {"raw": 105_000_000}},
                                   {"asOfDate": "2024-09-30", "currencyCode": "GBP", "reportedValue": {"raw": 110_000_000}},
                                   {"asOfDate": "2024-12-31", "currencyCode": "GBP", "reportedValue": {"raw": 115_000_000}},
                                   {"asOfDate": "2025-03-31", "currencyCode": "GBP", "reportedValue": {"raw": 120_000_000}}],
            "quarterlyStockholdersEquity": [{"asOfDate": "2025-03-31", "currencyCode": "GBP", "reportedValue": {"raw": 1_680_000_000}}],
            "quarterlyOrdinarySharesNumber": [{"asOfDate": "2025-03-31", "currencyCode": "GBP", "reportedValue": {"raw": shares}}],
        }
        with patch.object(yf_api, "_fetch_yahoo_quote_summary", return_value=qs), \
             patch.object(yf_api, "_fetch_yahoo_timeseries", return_value=ts), \
             patch.object(yf_api, "_get_fx_conversion_rate", return_value=100.0):
            data = yf_api.get_stock_fundamentals_data("BGEO.L", force_refresh=True)

        self.assertTrue(data["ok"])
        self.assertEqual(data["currency"], "GBp")
        cur = data["current"]
        # Graham number and fair value must be scaled into GBp chart units (~thousands, not ~80!)
        self.assertGreater(cur["epsTtm"], 500.0)
        self.assertGreater(cur["bvps"], 2000.0)
        self.assertGreater(cur["grahamNumber"], 2000.0)
        self.assertLess(cur["pe"], 10.0)
        self.assertLess(cur["pb"], 2.5)

    def test_non_equity_and_unavailable_guards(self):
        crypto = yf_api.get_stock_fundamentals_data("BTCUSDT")
        self.assertTrue(crypto["ok"])
        self.assertFalse(crypto["isEquity"])
        self.assertEqual(crypto["source"], "NON_EQUITY")
        self.assertEqual(crypto["points"], [])

        with patch.object(md, "_yf_get_stock_fundamentals", side_effect=RuntimeError("network down")):
            unavail = md.get_stock_fundamentals("NOPEUS", force_refresh=True, db_path=self.db_path, allow_snapshot=False)
        self.assertFalse(unavail["ok"])
        self.assertEqual(unavail["source"], "UNAVAILABLE")
        self.assertEqual(unavail["points"], [])
        self.assertIsNone(unavail["current"])

    def test_sqlite_cache_roundtrip_and_snapshot_fallback(self):
        sample_payload = None
        with patch.object(yf_api, "_fetch_yahoo_quote_summary", return_value=_sample_us_quote_summary()), \
             patch.object(yf_api, "_fetch_yahoo_timeseries", return_value=_sample_us_timeseries()):
            sample_payload = yf_api.get_stock_fundamentals_data("CACHEUS", force_refresh=True)

        with patch.object(md, "_yf_get_stock_fundamentals", return_value=sample_payload):
            fresh = md.get_stock_fundamentals("CACHEUS", force_refresh=True, db_path=self.db_path, allow_snapshot=False)
        self.assertTrue(fresh["ok"])

        with md._CACHE_LOCK:
            md._CACHE.clear()
        with patch.object(md, "_yf_get_stock_fundamentals", side_effect=RuntimeError("offline")):
            from_db = md.get_stock_fundamentals("CACHEUS", force_refresh=False, db_path=self.db_path, allow_snapshot=False)
        self.assertTrue(from_db["ok"])
        self.assertEqual(from_db["symbol"], "CACHEUS")

        # Snapshot fallback when DB cache empty & network fails for AAPL / macro_buffett
        snap_stock = md.get_stock_fundamentals("AAPL", force_refresh=True, db_path=self.db_path, allow_snapshot=True)
        self.assertTrue(snap_stock["ok"])
        self.assertEqual(snap_stock["symbol"], "AAPL")

        with patch.object(md, "_yf_get_macro_buffett", side_effect=RuntimeError("offline")):
            macro_snap = md.get_macro_buffett_indicator(force_refresh=True, db_path=self.db_path, allow_snapshot=True)
        self.assertTrue(macro_snap["ok"])
        self.assertGreater(len(macro_snap["points"]), 10)
        self.assertGreater(macro_snap["summary"]["buffettRatioPct"], 50)

    def test_vercel_wsgi_fundamentals_and_macro_endpoints(self):
        with patch.object(yf_api, "get_stock_fundamentals_data", return_value={"ok": True, "symbol": "AAPL", "isEquity": True, "points": []}):
            status_holder = {}
            def start_resp(status, headers):
                status_holder["status"] = status
            body = b"".join(yf_api.app({
                "REQUEST_METHOD": "GET",
                "PATH_INFO": "/api/yahoo",
                "QUERY_STRING": "fundamentals=AAPL",
            }, start_resp))
            res = json.loads(body.decode("utf-8"))
            self.assertEqual(status_holder["status"], "200 OK")
            self.assertTrue(res["ok"])
            self.assertEqual(res["symbol"], "AAPL")

        with patch.object(yf_api, "get_macro_buffett_data", return_value={"ok": True, "symbol": "US_MACRO_BUFFETT", "points": [{"time": 1700000000, "buffettRatioPct": 185.0}]}):
            status_holder = {}
            def start_resp2(status, headers):
                status_holder["status"] = status
            body = b"".join(yf_api.app({
                "REQUEST_METHOD": "GET",
                "PATH_INFO": "/api/yahoo",
                "QUERY_STRING": "macro_buffett=1",
            }, start_resp2))
            res = json.loads(body.decode("utf-8"))
            self.assertEqual(status_holder["status"], "200 OK")
            self.assertEqual(res["symbol"], "US_MACRO_BUFFETT")

    def test_cli_buffett_commands(self):
        db.init_db()
        with patch.object(cli, "get_stock_fundamentals", return_value={
            "ok": True, "symbol": "AAPL", "currency": "USD", "source": "TEST",
            "meta": {"name": "Apple Inc", "sector": "Technology"},
            "current": {"price": 220, "compositeFairValue": 195, "moatScore": 84, "piotroskiFScore": 8},
            "points": []
        }):
            from io import StringIO
            buf = StringIO()
            with patch.object(sys, "stdout", buf):
                cli.cmd_market(cli.argparse.Namespace(market_action="fundamentals", symbol="AAPL", json=True, refresh=False, tf="1h", limit=50))
            out = json.loads(buf.getvalue())
            self.assertEqual(out["symbol"], "AAPL")
            self.assertEqual(out["current"]["moatScore"], 84)

        with patch.object(cli, "get_macro_buffett_indicator", return_value={
            "ok": True, "symbol": "US_MACRO_BUFFETT", "source": "TEST",
            "summary": {"date": "2026-10-01", "buffettRatioPct": 195.0, "trendPct": 165.0, "detrendedPct": 18.2, "regime": "STRONGLY_OVERVALUED"},
            "points": []
        }):
            from io import StringIO
            buf = StringIO()
            with patch.object(sys, "stdout", buf):
                cli.cmd_market(cli.argparse.Namespace(market_action="macro-buffett", symbol="BTCUSDT", json=True, refresh=False, tf="1h", limit=50))
            out = json.loads(buf.getvalue())
            self.assertEqual(out["summary"]["buffettRatioPct"], 195.0)

        # CLI BUFFETT_VALUE is overlay; STOCK_VALUATION is subpane
        with patch.object(cli, "send_browser_command", return_value=False):
            cli.cmd_chart(cli.argparse.Namespace(chart_action="indicator", indicator_type="BUFFETT_VALUE", off=False, pane=0))
            cli.cmd_chart(cli.argparse.Namespace(chart_action="indicator", indicator_type="STOCK_VALUATION", off=False, pane=0))
        wss = db.get_workspaces()
        pane0 = wss[0]["panes"][0]
        inds = pane0.get("indicators") or []
        by_type = {i["type"]: i for i in inds if isinstance(i, dict)}
        self.assertIn("BUFFETT_VALUE", by_type)
        self.assertTrue(by_type["BUFFETT_VALUE"]["overlay"])
        self.assertIn("STOCK_VALUATION", by_type)
        self.assertFalse(by_type["STOCK_VALUATION"]["overlay"])

    def test_tbcg_gbp_pence_and_yoy_fscore(self):
        # TBCG.L quotes in GBp while statements are GBP (must normalize once by 100x)
        # Also verify YoY matched-quarter profitability/leverage comparison (no reversed sign)
        shares = 55_000_000
        qs = {
            "price": {
                "symbol": "TBCG.L",
                "shortName": "TBC Bank Group PLC",
                "quoteType": "EQUITY",
                "currency": "GBp",
                "regularMarketPrice": {"raw": 3100.0},
                "marketCap": {"raw": 31.0 * shares},
            },
            "summaryDetail": {"trailingPE": {"raw": 5.5}, "priceToBook": {"raw": 1.2}},
            "defaultKeyStatistics": {
                "sharesOutstanding": {"raw": shares},
                "trailingEps": {"raw": 5.6},
                "bookValue": {"raw": 25.8},
            },
            "financialData": {
                "financialCurrency": "GBP",
                "returnOnEquity": {"raw": 0.25},
                "profitMargins": {"raw": 0.34},
                "debtToEquity": {"raw": 30.0},
                "revenueGrowth": {"raw": 0.15},
            },
            "summaryProfile": {"sector": "Financial Services", "industry": "Banks - Regional"},
        }
        ts = {
            "annualNetIncome": [
                {"asOfDate": "2023-12-31", "currencyCode": "GBP", "reportedValue": {"raw": 260_000_000}},
                {"asOfDate": "2024-12-31", "currencyCode": "GBP", "reportedValue": {"raw": 320_000_000}},
            ],
            "annualTotalAssets": [
                {"asOfDate": "2023-12-31", "currencyCode": "GBP", "reportedValue": {"raw": 9_000_000_000}},
                {"asOfDate": "2024-12-31", "currencyCode": "GBP", "reportedValue": {"raw": 9_500_000_000}},
            ],
            "annualOperatingCashFlow": [
                {"asOfDate": "2023-12-31", "currencyCode": "GBP", "reportedValue": {"raw": 310_000_000}},
                {"asOfDate": "2024-12-31", "currencyCode": "GBP", "reportedValue": {"raw": 380_000_000}},
            ],
            "annualLongTermDebt": [
                {"asOfDate": "2023-12-31", "currencyCode": "GBP", "reportedValue": {"raw": 1_200_000_000}},
                {"asOfDate": "2024-12-31", "currencyCode": "GBP", "reportedValue": {"raw": 1_000_000_000}},
            ],
            "annualTotalRevenue": [
                {"asOfDate": "2023-12-31", "currencyCode": "GBP", "reportedValue": {"raw": 750_000_000}},
                {"asOfDate": "2024-12-31", "currencyCode": "GBP", "reportedValue": {"raw": 900_000_000}},
            ],
            "annualGrossProfit": [
                {"asOfDate": "2023-12-31", "currencyCode": "GBP", "reportedValue": {"raw": 500_000_000}},
                {"asOfDate": "2024-12-31", "currencyCode": "GBP", "reportedValue": {"raw": 620_000_000}},
            ],
        }
        with patch.object(yf_api, "_fetch_yahoo_quote_summary", return_value=qs), \
             patch.object(yf_api, "_fetch_yahoo_timeseries", return_value=ts), \
             patch.object(yf_api, "_get_fx_conversion_rate", return_value=100.0):
            data = yf_api.get_stock_fundamentals_data("TBCG.L", force_refresh=True)
        self.assertTrue(data["ok"])
        self.assertEqual(data["currency"], "GBp")
        cur = data["current"]
        self.assertGreater(cur["epsTtm"], 400.0)
        self.assertLess(cur["epsTtm"], 1000.0)
        self.assertGreaterEqual(cur["piotroskiFScore"], 7)


if __name__ == "__main__":
    unittest.main()
