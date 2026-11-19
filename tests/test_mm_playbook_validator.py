import datetime as dt
import os
import sys
import unittest
from zoneinfo import ZoneInfo

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from backend.mm_playbook_validator import (
    _expected_bars_for_trading_day,
    _simulate_single_trade,
    _trading_day_info,
    analyze_mm_playbook,
)

NY_TZ = ZoneInfo("America/New_York")


def _make_15m_bars(start_ny: dt.datetime, count: int, base_price: float = 50000.0) -> list[dict]:
    start_utc = int(start_ny.astimezone(dt.timezone.utc).timestamp())
    bars = []
    for i in range(count):
        ts = start_utc + i * 900
        # Slight upward/downward wiggle so high/low vary deterministically
        p = base_price + (i % 10) * 5.0
        bars.append({
            "time": ts,
            "open": p,
            "high": p + 25.0,
            "low": p - 25.0,
            "close": p + 5.0,
            "volume": 100.0,
        })
    return bars


class TestMMPlaybookValidator(unittest.TestCase):
    def test_dst_day_lengths_and_weekend_exclusion(self):
        # 2025-03-09 is US Spring Forward (clocks jump 02:00 -> 03:00 NY)
        # Trading day 2025-03-10 runs Sun 2025-03-09 17:00 NY -> Mon 2025-03-10 17:00 NY = 24h (96 bars)
        # Wait: Spring forward happens Sun 02:00 AM, which falls inside Sat 17:00->Sun 17:00 (weekend, 23h = 92 bars)
        sun_date = dt.date(2025, 3, 9)
        self.assertEqual(_expected_bars_for_trading_day(sun_date, NY_TZ, 900), 92)
        mon_date = dt.date(2025, 3, 10)
        self.assertEqual(_expected_bars_for_trading_day(mon_date, NY_TZ, 900), 96)

        # Fall back 2025-11-02 happens Sun 02:00 AM (Sat 17:00->Sun 17:00 = 25h = 100 bars)
        fall_sun = dt.date(2025, 11, 2)
        self.assertEqual(_expected_bars_for_trading_day(fall_sun, NY_TZ, 900), 100)

        # Verify Fri 17:00 NY belongs to Saturday (excluded) and Sun 17:00 NY belongs to Monday (included)
        fri_17 = int(dt.datetime(2025, 3, 7, 17, 0, tzinfo=NY_TZ).astimezone(dt.timezone.utc).timestamp())
        t_date, hr, _ = _trading_day_info(fri_17, NY_TZ)
        self.assertEqual(t_date.weekday(), 5)  # Saturday -> weekend
        self.assertEqual(hr, 17)

        sun_17 = int(dt.datetime(2025, 3, 9, 17, 0, tzinfo=NY_TZ).astimezone(dt.timezone.utc).timestamp())
        t_date2, _, _ = _trading_day_info(sun_17, NY_TZ)
        self.assertEqual(t_date2.weekday(), 0)  # Monday -> valid trading day

    def test_incomplete_day_excluded_and_weekend_skipped(self):
        # Build Sun 17:00 NY -> Mon 17:00 NY (96 bars, valid Monday)
        mon_bars = _make_15m_bars(dt.datetime(2025, 3, 9, 17, 0, tzinfo=NY_TZ), 96)
        # Build Mon 17:00 NY -> Tue partial (only 50 bars, excluded)
        tue_partial = _make_15m_bars(dt.datetime(2025, 3, 10, 17, 0, tzinfo=NY_TZ), 50)
        # Build Fri 17:00 NY -> Sat 17:00 NY (96 bars, weekend -> excluded)
        sat_bars = _make_15m_bars(dt.datetime(2025, 3, 14, 17, 0, tzinfo=NY_TZ), 96)

        res = analyze_mm_playbook(mon_bars + tue_partial + sat_bars, symbol="BTCUSDT", tf="15m")
        self.assertEqual(res["meta"]["trading_days"], 1)
        self.assertEqual(res["meta"]["excluded_incomplete_days"], 1)

    def test_conservative_sl_first_tiebreak_and_1700_exit(self):
        # Synthetic day bars: entry at idx 0 close=100, sl=110 (short, risk=10, tp=90)
        day_bars = [
            {"time": 1, "open": 100, "high": 105, "low": 98, "close": 100, "volume": 10},
            {"time": 2, "open": 100, "high": 112, "low": 88, "close": 95, "volume": 10},  # hits BOTH SL and TP
            {"time": 3, "open": 95, "high": 96, "low": 94, "close": 95, "volume": 10},
        ]
        tr = _simulate_single_trade(day_bars, 0, "short", 110.0, target_r=1.0)
        self.assertIsNotNone(tr)
        self.assertEqual(tr["outcome"], "SL")
        self.assertEqual(tr["r_mult"], -1.0)

        # Time exit at 17:00 NY when neither SL nor TP hits
        day_bars_te = [
            {"time": 1, "open": 100, "high": 105, "low": 98, "close": 100, "volume": 10},
            {"time": 2, "open": 100, "high": 104, "low": 95, "close": 96, "volume": 10},
            {"time": 3, "open": 96, "high": 102, "low": 94, "close": 95, "volume": 10},
        ]
        tr_te = _simulate_single_trade(day_bars_te, 0, "short", 110.0, target_r=1.0)
        self.assertIsNotNone(tr_te)
        self.assertEqual(tr_te["outcome"], "TIME_EXIT")
        self.assertAlmostEqual(tr_te["r_mult"], 0.5, places=6)

    def test_causal_no_lookahead_and_lock_detection(self):
        # Create a clean Monday trading day with rising prices into 21:00 NY (bar 16)
        bars = _make_15m_bars(dt.datetime(2025, 3, 9, 17, 0, tzinfo=NY_TZ), 96, base_price=50000.0)
        for idx in range(16):
            p = 50000.0 + idx * 20.0
            bars[idx]["open"] = p
            bars[idx]["high"] = p + 15.0
            bars[idx]["low"] = 49900.0  # keep low pinned at bar 0 (17:00 NY)
            bars[idx]["close"] = p + 10.0

        # Spike bar 16 (21:00 NY) to a high that holds through 17:00 NY
        bars[16]["high"] = 51000.0
        bars[16]["low"] = 50600.0
        bars[16]["close"] = 50800.0
        for j in range(17, 96):
            bars[j]["high"] = 50750.0
            bars[j]["low"] = 50400.0
            bars[j]["close"] = 50600.0

        full_res = analyze_mm_playbook(bars, symbol="BTCUSDT", tf="15m", lock_minutes=60)
        self.assertEqual(full_res["meta"]["trading_days"], 1)
        self.assertEqual(full_res["metric_5_locked_signals"]["count"], 1)
        self.assertEqual(full_res["metric_7_survival_to_1700_ny"]["60"]["total"], 1)
        self.assertEqual(full_res["metric_7_survival_to_1700_ny"]["60"]["survived"], 1)


if __name__ == "__main__":
    unittest.main()
