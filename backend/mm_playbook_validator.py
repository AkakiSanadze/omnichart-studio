"""
Market Maker Playbook #11 — 3-Year Empirical & Statistical Validator
Python 3.12 stdlib only (zero external dependencies).

Measures and falsifies two hypotheses from Market Maker Playbook Video #11:
1. Session Window Extremes: Do daily highs/lows cluster inside Asia (20-23 NY),
   London (02-05 NY), and New York (08-11 NY) relative to 37.5% time share?
2. Locked High/Low Fade: Does waiting N minutes (30/60/90) without a new extreme
   before fading toward 1R (1-tick SL, 17:00 NY time exit) beat random entries
   or immediate no-wait fades?

Strictly causal (bar-close only, zero lookahead) and DST-aware via zoneinfo
("America/New_York"). Intended strictly as a statistical measurement tool.
"""

import argparse
import concurrent.futures
import datetime as dt
import json
import math
import os
import random
import sqlite3
import sys
import time
import urllib.parse
import urllib.request
from zoneinfo import ZoneInfo

_BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if _BASE_DIR not in sys.path:
    sys.path.insert(0, _BASE_DIR)

from api._common import _get_ssl_context

USER_AGENT = (
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36"
)

DEFAULT_CACHE_DB = os.path.join(_BASE_DIR, "data", "mm_playbook_cache.db")

TF_SECONDS = {
    "15m": 900,
    "1h": 3600,
}

DEFAULT_TICK_SIZE = {
    "BTCUSDT": 0.01,
    "ETHUSDT": 0.01,
}

# Section 5 validation targets for BTCUSDT (and ETHUSDT subgroup) with +/-3.0% tolerance
VALIDATION_TARGETS = {
    "trading_days": {"expected": 781, "unit": "count", "tol_pct": 3.0, "label": "Trading days (excl. weekends & partial)"},
    "total_extremes": {"expected": 1562, "unit": "count", "tol_pct": 3.0, "label": "Total daily extremes (2x days)"},
    "extremes_in_windows_pct": {"expected": 33.5, "unit": "%", "tol_abs": 3.0, "label": "Daily extremes inside windows (%)"},
    "window_hour_rank_24": {"expected": 16.0, "unit": "/24", "tol_abs": 3.0, "label": "Window rank on 24h distribution"},
    "window_volume_share_pct": {"expected": 41.9, "unit": "%", "tol_abs": 3.0, "label": "Window share of daily volume (%)"},
    "locked_signals_count": {"expected": 1217, "unit": "count", "tol_pct": 10.0, "label": "Locked signals (60m, 20:00-13:00 NY)"},
    "locked_win_rate_pct": {"expected": 44.8, "unit": "%", "tol_abs": 3.0, "label": "Locked fade win rate (%)"},
    "random_win_rate_pct": {"expected": 43.0, "unit": "%", "tol_abs": 3.0, "label": "Random entry benchmark win rate (%)"},
    "nowait_win_rate_pct": {"expected": 35.9, "unit": "%", "tol_abs": 3.0, "label": "No-wait immediate fade win rate (%)"},
    "survival_30m_pct": {"expected": 19.7, "unit": "%", "tol_abs": 3.0, "label": "Lock survival to 17:00 NY (30m)"},
    "survival_60m_pct": {"expected": 24.0, "unit": "%", "tol_abs": 3.0, "label": "Lock survival to 17:00 NY (60m)"},
    "survival_90m_pct": {"expected": 26.5, "unit": "%", "tol_abs": 3.0, "label": "Lock survival to 17:00 NY (90m)"},
    "inside_window_wr_pct": {"expected": 45.2, "unit": "%", "tol_abs": 3.0, "label": "Locked win rate inside windows (%)"},
    "outside_window_wr_pct": {"expected": 44.2, "unit": "%", "tol_abs": 3.0, "label": "Locked win rate outside windows (%)"},
    "eth_locked_wr_pct": {"expected": 41.9, "unit": "%", "tol_abs": 3.0, "label": "ETHUSDT locked fade win rate (%)"},
    "eth_random_wr_pct": {"expected": 43.2, "unit": "%", "tol_abs": 3.0, "label": "ETHUSDT random benchmark win rate (%)"},
}


def _http_get_json(url: str, timeout: float = 10.0):
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Accept": "application/json"})
    with urllib.request.urlopen(req, timeout=timeout, context=_get_ssl_context()) as resp:
        return json.loads(resp.read().decode("utf-8"))


def _init_cache_db(db_path: str) -> sqlite3.Connection:
    db_dir = os.path.dirname(db_path)
    if db_dir:
        os.makedirs(db_dir, exist_ok=True)
    conn = sqlite3.connect(db_path, timeout=15.0)
    conn.execute("PRAGMA journal_mode=WAL;")
    conn.execute("PRAGMA synchronous=NORMAL;")
    conn.execute("PRAGMA busy_timeout=15000;")
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS klines_cache (
            symbol TEXT NOT NULL,
            tf TEXT NOT NULL,
            open_time INTEGER NOT NULL,
            open REAL NOT NULL,
            high REAL NOT NULL,
            low REAL NOT NULL,
            close REAL NOT NULL,
            volume REAL NOT NULL,
            PRIMARY KEY (symbol, tf, open_time)
        )
        """
    )
    conn.commit()
    return conn


def _fetch_binance_chunk(symbol: str, tf: str, start_ms: int, end_ms: int) -> list[tuple]:
    """Fetch a single <=1000 candle chunk from Binance Spot (with Bybit fallback)."""
    sym = symbol.upper().strip()
    url = (
        f"https://api.binance.com/api/v3/klines"
        f"?symbol={urllib.parse.quote(sym)}&interval={urllib.parse.quote(tf)}"
        f"&startTime={start_ms}&endTime={end_ms}&limit=1000"
    )
    for attempt in range(3):
        try:
            raw = _http_get_json(url, timeout=12.0)
            if isinstance(raw, list):
                out = []
                for k in raw:
                    out.append((
                        sym,
                        tf,
                        int(k[0]) // 1000,
                        float(k[1]),
                        float(k[2]),
                        float(k[3]),
                        float(k[4]),
                        float(k[5]),
                    ))
                return out
        except Exception:
            time.sleep(0.4 * (attempt + 1))

    # Fallback to Bybit spot v5
    bybit_tf = "15" if tf == "15m" else "60"
    b_url = (
        f"https://api.bybit.com/v5/market/kline?category=spot"
        f"&symbol={urllib.parse.quote(sym)}&interval={bybit_tf}"
        f"&start={start_ms}&end={end_ms}&limit=1000"
    )
    for attempt in range(2):
        try:
            res = _http_get_json(b_url, timeout=12.0)
            rows = ((res or {}).get("result") or {}).get("list") or []
            out = []
            for k in reversed(rows):
                out.append((
                    sym,
                    tf,
                    int(k[0]) // 1000,
                    float(k[1]),
                    float(k[2]),
                    float(k[3]),
                    float(k[4]),
                    float(k[5]),
                ))
            return out
        except Exception:
            if attempt == 0:
                time.sleep(0.4)
    return []


def fetch_historical_klines(
    symbol: str,
    tf: str = "15m",
    start_ts: int | None = None,
    end_ts: int | None = None,
    years: float = 3.0,
    cache_db: str = DEFAULT_CACHE_DB,
    refresh: bool = False,
) -> list[dict]:
    """
    Fetch multi-year OHLCV klines from Binance (cached in SQLite).
    Returns sorted list of dicts: {time, open, high, low, close, volume}.
    """
    if tf not in TF_SECONDS:
        raise ValueError(f"Unsupported timeframe '{tf}'. Supported: {sorted(TF_SECONDS)}")
    step = TF_SECONDS[tf]
    sym = symbol.upper().strip()
    now_ts = int(time.time())
    if end_ts is None:
        # Align to last closed candle boundary
        end_ts = (now_ts // step) * step - step
    if start_ts is None:
        start_ts = end_ts - int(round(years * 365.25 * 86400))
    start_ts = (start_ts // step) * step
    end_ts = (end_ts // step) * step

    conn = _init_cache_db(cache_db)
    try:
        need_fetch = refresh
        if not refresh:
            row = conn.execute(
                """
                SELECT COUNT(*), MIN(open_time), MAX(open_time)
                FROM klines_cache
                WHERE symbol = ? AND tf = ? AND open_time >= ? AND open_time <= ?
                """,
                (sym, tf, start_ts, end_ts),
            ).fetchone()
            expected_approx = max(1, (end_ts - start_ts) // step)
            count, min_t, max_t = row[0] or 0, row[1], row[2]
            # Allow tiny tolerance for rare exchange maintenance downtime
            if (
                count < expected_approx * 0.985
                or min_t is None
                or max_t is None
                or min_t > start_ts + 48 * step
                or max_t < end_ts - 48 * step
            ):
                need_fetch = True

        if need_fetch:
            # Chunk into 1000-candle windows, skipping windows already cached unless refresh=True
            chunk_span = 1000 * step
            windows = []
            cur = start_ts
            while cur <= end_ts:
                w_end = min(end_ts, cur + chunk_span - step)
                if not refresh:
                    w_cnt = conn.execute(
                        "SELECT COUNT(*) FROM klines_cache WHERE symbol = ? AND tf = ? AND open_time >= ? AND open_time <= ?",
                        (sym, tf, cur, w_end),
                    ).fetchone()[0]
                    expected_w = max(1, (w_end - cur) // step + 1)
                    if w_cnt >= expected_w * 0.98:
                        cur += chunk_span
                        continue
                windows.append((cur * 1000, w_end * 1000 + (step * 1000 - 1)))
                cur += chunk_span

            if windows:
                with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
                    futures = [
                        pool.submit(_fetch_binance_chunk, sym, tf, w_s, w_e)
                        for (w_s, w_e) in windows
                    ]
                    for fut in concurrent.futures.as_completed(futures):
                        chunk_rows = fut.result()
                        if chunk_rows:
                            conn.executemany(
                                """
                                INSERT OR REPLACE INTO klines_cache
                                (symbol, tf, open_time, open, high, low, close, volume)
                                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                                """,
                                chunk_rows,
                            )
                    conn.commit()

        cursor = conn.execute(
            """
            SELECT open_time, open, high, low, close, volume
            FROM klines_cache
            WHERE symbol = ? AND tf = ? AND open_time >= ? AND open_time <= ?
            ORDER BY open_time ASC
            """,
            (sym, tf, start_ts, end_ts),
        )
        return [
            {
                "time": int(r[0]),
                "open": float(r[1]),
                "high": float(r[2]),
                "low": float(r[3]),
                "close": float(r[4]),
                "volume": float(r[5]),
            }
            for r in cursor.fetchall()
        ]
    finally:
        conn.close()


def _in_hhmm_window(hhmm: int, start_hhmm: int, end_hhmm: int) -> bool:
    """Half-open interval [start_hhmm, end_hhmm) supporting midnight wrap-around."""
    if start_hhmm < end_hhmm:
        return start_hhmm <= hhmm < end_hhmm
    return hhmm >= start_hhmm or hhmm < end_hhmm


def _classify_session(hhmm: int, sessions: dict) -> str | None:
    for name, (s_start, s_end) in sessions.items():
        if _in_hhmm_window(hhmm, s_start, s_end):
            return name
    return None


def _trading_day_info(ts: int, tz: ZoneInfo, rollover_hour: int = 17) -> tuple[dt.date, int, int]:
    """
    Convert UTC epoch seconds to (trading_day_date, ny_hour, ny_hhmm).
    Trading day starts at rollover_hour:00 NY and ends at rollover_hour:00 NY next calendar day.
    e.g. Sun 17:00 NY .. Mon 16:59 NY -> Monday (weekday=0).
    Fri 17:00 NY .. Sat 16:59 NY -> Saturday (weekday=5, excluded).
    Sat 17:00 NY .. Sun 16:59 NY -> Sunday (weekday=6, excluded).
    """
    d_ny = dt.datetime.fromtimestamp(ts, tz=dt.timezone.utc).astimezone(tz)
    t_date = d_ny.date()
    if d_ny.hour >= rollover_hour:
        t_date = t_date + dt.timedelta(days=1)
    hhmm = d_ny.hour * 100 + d_ny.minute
    return t_date, d_ny.hour, hhmm


def _expected_bars_for_trading_day(t_date: dt.date, tz: ZoneInfo, tf_sec: int, rollover_hour: int = 17) -> int:
    """Exact bar count accounting for US DST 23h spring-forward and 25h fall-back days."""
    prev_date = t_date - dt.timedelta(days=1)
    start_local = dt.datetime(prev_date.year, prev_date.month, prev_date.day, rollover_hour, 0, tzinfo=tz)
    end_local = dt.datetime(t_date.year, t_date.month, t_date.day, rollover_hour, 0, tzinfo=tz)
    span_sec = int(end_local.astimezone(dt.timezone.utc).timestamp() - start_local.astimezone(dt.timezone.utc).timestamp())
    return max(1, span_sec // tf_sec)


def _simulate_single_trade(
    day_bars: list[dict],
    entry_idx: int,
    direction: str,
    sl_price: float,
    target_r: float = 1.0,
) -> dict | None:
    """
    Strictly causal bar-close simulation from entry_idx + 1 through end of trading day (17:00 NY).
    Conservative tie-break: if SL and TP both trigger on same candle, SL hits first.
    """
    entry_bar = day_bars[entry_idx]
    entry_price = entry_bar["close"]
    if direction == "short":
        risk = sl_price - entry_price
        if risk <= 0:
            return None
        tp_price = entry_price - risk * target_r
    elif direction == "long":
        risk = entry_price - sl_price
        if risk <= 0:
            return None
        tp_price = entry_price + risk * target_r
    else:
        raise ValueError(f"Invalid direction: {direction}")

    outcome = "TIME_EXIT"
    exit_price = day_bars[-1]["close"]
    exit_idx = len(day_bars) - 1

    for j in range(entry_idx + 1, len(day_bars)):
        b = day_bars[j]
        if direction == "short":
            sl_hit = b["high"] >= sl_price
            tp_hit = b["low"] <= tp_price
        else:
            sl_hit = b["low"] <= sl_price
            tp_hit = b["high"] >= tp_price

        if sl_hit:
            outcome = "SL"
            exit_price = sl_price
            exit_idx = j
            break
        if tp_hit:
            outcome = "TP"
            exit_price = tp_price
            exit_idx = j
            break

    if outcome == "TP":
        r_mult = float(target_r)
    elif outcome == "SL":
        r_mult = -1.0
    else:
        signed_diff = (entry_price - exit_price) if direction == "short" else (exit_price - entry_price)
        r_mult = signed_diff / risk

    return {
        "entry_idx": entry_idx,
        "exit_idx": exit_idx,
        "entry_time": entry_bar["time"],
        "exit_time": day_bars[exit_idx]["time"],
        "direction": direction,
        "entry_price": entry_price,
        "sl_price": sl_price,
        "tp_price": tp_price,
        "exit_price": exit_price,
        "risk": risk,
        "outcome": outcome,
        "r_mult": r_mult,
    }


def _summarize_trades(trades: list[dict]) -> dict:
    n = len(trades)
    if n == 0:
        return {
            "count": 0,
            "tp_count": 0,
            "sl_count": 0,
            "time_exit_count": 0,
            "win_rate_pct": 0.0,
            "positive_r_rate_pct": 0.0,
            "mean_r": 0.0,
            "total_r": 0.0,
            "profit_factor": 0.0,
        }
    tp_c = sum(1 for t in trades if t["outcome"] == "TP")
    sl_c = sum(1 for t in trades if t["outcome"] == "SL")
    te_c = sum(1 for t in trades if t["outcome"] == "TIME_EXIT")
    pos_c = sum(1 for t in trades if t["r_mult"] > 0)
    total_r = sum(t["r_mult"] for t in trades)
    gross_win = sum(t["r_mult"] for t in trades if t["r_mult"] > 0)
    gross_loss = abs(sum(t["r_mult"] for t in trades if t["r_mult"] < 0))
    pf = (gross_win / gross_loss) if gross_loss > 1e-12 else (99.9 if gross_win > 0 else 0.0)
    return {
        "count": n,
        "tp_count": tp_c,
        "sl_count": sl_c,
        "time_exit_count": te_c,
        "win_rate_pct": round((tp_c / n) * 100.0, 2),
        "positive_r_rate_pct": round((pos_c / n) * 100.0, 2),
        "mean_r": round(total_r / n, 4),
        "total_r": round(total_r, 2),
        "profit_factor": round(pf, 3),
    }


def analyze_mm_playbook(
    candles: list[dict],
    symbol: str = "BTCUSDT",
    tf: str = "15m",
    lock_minutes: int = 60,
    target_r: float = 1.0,
    tick_size: float | None = None,
    tz_name: str = "America/New_York",
    lock_window_start: int = 2000,
    lock_window_end: int = 1300,
    lock_window_mode: str = "confirm_bar",
    rollover_hour: int = 17,
    seed: int = 42,
    mc_runs: int = 25,
) -> dict:
    """
    Run full causal Market Maker Playbook #11 empirical analysis on OHLCV candles.
    """
    if tf not in TF_SECONDS:
        raise ValueError(f"Unsupported tf: {tf}")
    tf_sec = TF_SECONDS[tf]
    tf_min = tf_sec // 60
    tz = ZoneInfo(tz_name)
    if tick_size is None:
        if symbol.upper() in DEFAULT_TICK_SIZE:
            tick_size = DEFAULT_TICK_SIZE[symbol.upper()]
        elif candles:
            mid_p = float(candles[len(candles) // 2].get("close") or 0.0)
            if mid_p <= 0:
                tick_size = 0.01
            elif mid_p < 0.001:
                tick_size = 1e-7
            elif mid_p < 0.1:
                tick_size = 1e-5
            elif mid_p < 10.0:
                tick_size = 1e-3
            else:
                tick_size = 0.01
        else:
            tick_size = 0.01

    sessions = {
        "Asia": (2000, 2300),
        "London": (200, 500),
        "NewYork": (800, 1100),
    }

    # 1. Group bars into NY 17:00->17:00 trading days
    grouped: dict[dt.date, list[dict]] = {}
    for c in candles:
        t_date, ny_hour, ny_hhmm = _trading_day_info(c["time"], tz, rollover_hour=rollover_hour)
        # Weekday check: 0=Mon..4=Fri valid; 5=Sat, 6=Sun excluded (Fri 17:00->Sun 17:00)
        if t_date.weekday() >= 5:
            continue
        item = {
            "time": c["time"],
            "open": c["open"],
            "high": c["high"],
            "low": c["low"],
            "close": c["close"],
            "volume": c["volume"],
            "ny_hour": ny_hour,
            "ny_hhmm": ny_hhmm,
            "session": _classify_session(ny_hhmm, sessions),
            "in_lock_window": _in_hhmm_window(ny_hhmm, lock_window_start, lock_window_end),
        }
        grouped.setdefault(t_date, []).append(item)

    # Filter incomplete trading days
    valid_days: list[tuple[dt.date, list[dict]]] = []
    excluded_incomplete = 0
    for t_date in sorted(grouped.keys()):
        day_bars = sorted(grouped[t_date], key=lambda x: x["time"])
        expected_bars = _expected_bars_for_trading_day(t_date, tz, tf_sec, rollover_hour=rollover_hour)
        if len(day_bars) < expected_bars:
            excluded_incomplete += 1
            continue
        # Verify strictly consecutive spacing
        contiguous = True
        for i in range(1, len(day_bars)):
            if day_bars[i]["time"] - day_bars[i - 1]["time"] != tf_sec:
                contiguous = False
                break
        if not contiguous:
            excluded_incomplete += 1
            continue
        valid_days.append((t_date, day_bars))

    n_days = len(valid_days)
    total_extremes = n_days * 2

    # 2. Session Extremes, 24h Distribution & Volume Share
    extremes_in_windows = 0
    session_extremes = {k: {"highs": 0, "lows": 0, "total": 0} for k in sessions}
    hourly_highs = [0] * 24
    hourly_lows = [0] * 24
    hourly_total = [0] * 24
    total_volume = 0.0
    window_volume = 0.0
    session_volume = {k: 0.0 for k in sessions}

    # 3. Lock Detection, Trade Simulation, Benchmarks & Survival
    lock_bars = max(1, round(lock_minutes / tf_min))
    survival_horizons = [30, 60, 90]
    survival_bars = {m: (m // tf_min if (m >= tf_min and m % tf_min == 0) else None) for m in survival_horizons}
    survival_stats = {m: {"total": 0, "survived": 0} for m in survival_horizons}

    locked_trades: list[dict] = []
    locked_days_with_signal = 0
    nowait_trades: list[dict] = []
    random_trades_single: list[dict] = []

    half_split_idx = n_days // 2
    first_half_trades: list[dict] = []
    second_half_trades: list[dict] = []

    # Store day contexts for multi-seed Monte Carlo random benchmark
    day_contexts: list[dict] = []

    for d_idx, (t_date, day_bars) in enumerate(valid_days):
        # Daily high & low (first occurrence if exact tie)
        hi_idx = 0
        lo_idx = 0
        for i, b in enumerate(day_bars):
            total_volume += b["volume"]
            if b["session"] is not None:
                window_volume += b["volume"]
                session_volume[b["session"]] += b["volume"]
            if b["high"] > day_bars[hi_idx]["high"]:
                hi_idx = i
            if b["low"] < day_bars[lo_idx]["low"]:
                lo_idx = i

        hi_bar = day_bars[hi_idx]
        lo_bar = day_bars[lo_idx]
        hourly_highs[hi_bar["ny_hour"]] += 1
        hourly_lows[lo_bar["ny_hour"]] += 1
        hourly_total[hi_bar["ny_hour"]] += 1
        hourly_total[lo_bar["ny_hour"]] += 1

        if hi_bar["session"] is not None:
            extremes_in_windows += 1
            session_extremes[hi_bar["session"]]["highs"] += 1
            session_extremes[hi_bar["session"]]["total"] += 1
        if lo_bar["session"] is not None:
            extremes_in_windows += 1
            session_extremes[lo_bar["session"]]["lows"] += 1
            session_extremes[lo_bar["session"]]["total"] += 1

        # Causal running tracking for main lock_minutes + survival horizons (30/60/90)
        run_high = day_bars[0]["high"]
        run_high_idx = 0
        bars_since_high = 0
        high_locked_done = False

        run_low = day_bars[0]["low"]
        run_low_idx = 0
        bars_since_low = 0
        low_locked_done = False

        # Survival trackers per horizon
        surv_done = {
            m: {
                "hi_done": False, "hi_price": 0.0, "hi_broken": False,
                "lo_done": False, "lo_price": 0.0, "lo_broken": False,
            }
            for m in survival_horizons
        }

        # Immediate no-wait fade benchmark:
        # Track first new extreme forming inside 20:00-13:00 NY (after day open)
        nowait_hi_done = False
        nowait_lo_done = False
        day_had_locked = False
        day_locked_trades: list[dict] = []

        for i in range(1, len(day_bars)):
            b = day_bars[i]

            # Check survival breach for already-confirmed locks
            for m in survival_horizons:
                st = surv_done[m]
                if st["hi_done"] and not st["hi_broken"] and b["high"] > st["hi_price"]:
                    st["hi_broken"] = True
                if st["lo_done"] and not st["lo_broken"] and b["low"] < st["lo_price"]:
                    st["lo_broken"] = True

            # Update High tracker
            if b["high"] > run_high:
                run_high = b["high"]
                run_high_idx = i
                bars_since_high = 0
                # No-wait immediate fade on first new daily high inside 20:00-13:00 NY
                if not nowait_hi_done and b["in_lock_window"] and i < len(day_bars) - 1:
                    nowait_hi_done = True
                    tr = _simulate_single_trade(day_bars, i, "short", b["high"] + tick_size, target_r=target_r)
                    if tr is not None:
                        nowait_trades.append(tr)
            else:
                bars_since_high += 1

            # Update Low tracker
            if b["low"] < run_low:
                run_low = b["low"]
                run_low_idx = i
                bars_since_low = 0
                if not nowait_lo_done and b["in_lock_window"] and i < len(day_bars) - 1:
                    nowait_lo_done = True
                    tr = _simulate_single_trade(day_bars, i, "long", b["low"] - tick_size, target_r=target_r)
                    if tr is not None:
                        nowait_trades.append(tr)
            else:
                bars_since_low += 1

            # Check survival lock emission for 30/60/90
            for m in survival_horizons:
                lb = survival_bars[m]
                if lb is None:
                    continue
                st = surv_done[m]
                if not st["hi_done"] and bars_since_high == lb:
                    elig = b["in_lock_window"] if lock_window_mode == "confirm_bar" else day_bars[run_high_idx]["in_lock_window"]
                    if elig:
                        st["hi_done"] = True
                        st["hi_price"] = run_high
                if not st["lo_done"] and bars_since_low == lb:
                    elig = b["in_lock_window"] if lock_window_mode == "confirm_bar" else day_bars[run_low_idx]["in_lock_window"]
                    if elig:
                        st["lo_done"] = True
                        st["lo_price"] = run_low

            # Main lock emission
            if not high_locked_done and bars_since_high == lock_bars:
                elig_bar = b if lock_window_mode == "confirm_bar" else day_bars[run_high_idx]
                if elig_bar["in_lock_window"]:
                    high_locked_done = True
                    if i < len(day_bars) - 1:
                        tr = _simulate_single_trade(day_bars, i, "short", run_high + tick_size, target_r=target_r)
                        if tr is not None:
                            tr["inside_window"] = b["session"] is not None
                            tr["session"] = b["session"] or "Outside"
                            tr["date"] = t_date.isoformat()
                            locked_trades.append(tr)
                            day_locked_trades.append(tr)
                            day_had_locked = True
                            if d_idx < half_split_idx:
                                first_half_trades.append(tr)
                            else:
                                second_half_trades.append(tr)

            if not low_locked_done and bars_since_low == lock_bars:
                elig_bar = b if lock_window_mode == "confirm_bar" else day_bars[run_low_idx]
                if elig_bar["in_lock_window"]:
                    low_locked_done = True
                    if i < len(day_bars) - 1:
                        tr = _simulate_single_trade(day_bars, i, "long", run_low - tick_size, target_r=target_r)
                        if tr is not None:
                            tr["inside_window"] = b["session"] is not None
                            tr["session"] = b["session"] or "Outside"
                            tr["date"] = t_date.isoformat()
                            locked_trades.append(tr)
                            day_locked_trades.append(tr)
                            day_had_locked = True
                            if d_idx < half_split_idx:
                                first_half_trades.append(tr)
                            else:
                                second_half_trades.append(tr)

        if day_had_locked:
            locked_days_with_signal += 1

        # Record survival to 17:00 NY
        for m in survival_horizons:
            if survival_bars[m] is None:
                continue
            st = surv_done[m]
            if st["hi_done"]:
                survival_stats[m]["total"] += 1
                if not st["hi_broken"]:
                    survival_stats[m]["survived"] += 1
            if st["lo_done"]:
                survival_stats[m]["total"] += 1
                if not st["lo_broken"]:
                    survival_stats[m]["survived"] += 1

        eligible_indices = [idx for idx in range(1, len(day_bars) - 1) if day_bars[idx]["in_lock_window"]]
        day_contexts.append({
            "day_bars": day_bars,
            "eligible_indices": eligible_indices,
            "locked_trades": day_locked_trades,
        })

    # 4. Random Benchmark (matched trade count & stop risk distance, random bar inside 20:00-13:00 NY & random side)
    mc_win_rates: list[float] = []
    mc_mean_rs: list[float] = []
    for run_i in range(max(1, mc_runs)):
        rng = random.Random(seed + run_i)
        run_trades: list[dict] = []
        for ctx in day_contexts:
            elig = ctx["eligible_indices"]
            if not elig or not ctx["locked_trades"]:
                continue
            day_bars = ctx["day_bars"]
            for lt in ctx["locked_trades"]:
                r_idx = rng.choice(elig)
                r_dir = rng.choice(["long", "short"])
                r_entry = day_bars[r_idx]["close"]
                r_risk = lt["risk"]
                r_sl = (r_entry - r_risk) if r_dir == "long" else (r_entry + r_risk)
                tr = _simulate_single_trade(day_bars, r_idx, r_dir, r_sl, target_r=target_r)
                if tr is not None:
                    run_trades.append(tr)
        summ = _summarize_trades(run_trades)
        mc_win_rates.append(summ["win_rate_pct"])
        mc_mean_rs.append(summ["mean_r"])
        if run_i == 0:
            random_trades_single = run_trades

    # 5. Compute 24h Rank of the 9 window hours
    # Sort 24 hours descending by total daily extremes (rank 1 = highest extremes, rank 24 = lowest)
    window_hours = {20, 21, 22, 2, 3, 4, 8, 9, 10}
    sorted_hours = sorted(range(24), key=lambda h: (-hourly_total[h], h))
    hour_ranks = {h: rank + 1 for rank, h in enumerate(sorted_hours)}
    avg_window_rank = sum(hour_ranks[h] for h in window_hours) / len(window_hours)

    # Also compute rank of the combined 9-hour average vs 24 hours, and rank by extremes/hour
    ext_in_win_pct = (extremes_in_windows / total_extremes * 100.0) if total_extremes else 0.0
    vol_in_win_pct = (window_volume / total_volume * 100.0) if total_volume else 0.0

    locked_summary = _summarize_trades(locked_trades)
    nowait_summary = _summarize_trades(nowait_trades)
    random_single_summary = _summarize_trades(random_trades_single)
    inside_trades = [t for t in locked_trades if t["inside_window"]]
    outside_trades = [t for t in locked_trades if not t["inside_window"]]

    survival_out = {}
    for m in survival_horizons:
        if survival_bars[m] is None:
            survival_out[str(m)] = {
                "total": 0,
                "survived": 0,
                "rate_pct": None,
                "note": f"not_supported_on_{tf}",
            }
            continue
        tot = survival_stats[m]["total"]
        sur = survival_stats[m]["survived"]
        survival_out[str(m)] = {
            "total": tot,
            "survived": sur,
            "rate_pct": round((sur / tot * 100.0) if tot else 0.0, 2),
        }

    return {
        "meta": {
            "symbol": symbol.upper(),
            "tf": tf,
            "timezone": tz_name,
            "lock_minutes": lock_minutes,
            "lock_bars": lock_bars,
            "target_r": target_r,
            "tick_size": tick_size,
            "lock_window_mode": lock_window_mode,
            "date_start": valid_days[0][0].isoformat() if valid_days else None,
            "date_end": valid_days[-1][0].isoformat() if valid_days else None,
            "trading_days": n_days,
            "excluded_incomplete_days": excluded_incomplete,
            "total_extremes": total_extremes,
            "disclaimer": "Empirical measurement instrument only — not a trading signal generator.",
        },
        "metric_1_windows_overview": {
            "extremes_in_windows": extremes_in_windows,
            "total_extremes": total_extremes,
            "extremes_in_windows_pct": round(ext_in_win_pct, 2),
            "time_share_pct": 37.5,
        },
        "metric_2_per_session": {
            name: {
                "highs": vals["highs"],
                "lows": vals["lows"],
                "total": vals["total"],
                "pct_of_extremes": round((vals["total"] / total_extremes * 100.0) if total_extremes else 0.0, 2),
                "volume_pct": round((session_volume[name] / total_volume * 100.0) if total_volume else 0.0, 2),
            }
            for name, vals in session_extremes.items()
        },
        "metric_3_hourly_distribution_ny": [
            {
                "hour": h,
                "in_window": h in window_hours,
                "highs": hourly_highs[h],
                "lows": hourly_lows[h],
                "total": hourly_total[h],
                "pct": round((hourly_total[h] / total_extremes * 100.0) if total_extremes else 0.0, 2),
                "rank_of_24": hour_ranks[h],
            }
            for h in range(24)
        ],
        "metric_3_window_avg_rank_of_24": round(avg_window_rank, 2),
        "metric_4_volume_share": {
            "window_volume_pct": round(vol_in_win_pct, 2),
            "total_volume": round(total_volume, 2),
        },
        "metric_5_locked_signals": {
            "days_with_signal": locked_days_with_signal,
            **locked_summary,
        },
        "metric_6_benchmarks": {
            "random_single_seed": random_single_summary,
            "random_mc_mean_win_rate_pct": round(sum(mc_win_rates) / len(mc_win_rates), 2),
            "random_mc_std_win_rate_pct": round(
                math.sqrt(sum((x - sum(mc_win_rates) / len(mc_win_rates)) ** 2 for x in mc_win_rates) / len(mc_win_rates)),
                2,
            ),
            "random_mc_mean_r": round(sum(mc_mean_rs) / len(mc_mean_rs), 4),
            "immediate_nowait_fade": nowait_summary,
        },
        "metric_7_survival_to_1700_ny": survival_out,
        "metric_8_subgroups": {
            "inside_windows": _summarize_trades(inside_trades),
            "outside_windows": _summarize_trades(outside_trades),
            "first_half": _summarize_trades(first_half_trades),
            "second_half": _summarize_trades(second_half_trades),
        },
    }


def build_validation_comparison(btc_res: dict, eth_res: dict | None = None) -> list[dict]:
    """Compare actual empirical metrics against Section 5 Video #11 targets (+/-3% tolerance)."""
    actual_map = {
        "trading_days": btc_res["meta"]["trading_days"],
        "total_extremes": btc_res["meta"]["total_extremes"],
        "extremes_in_windows_pct": btc_res["metric_1_windows_overview"]["extremes_in_windows_pct"],
        "window_hour_rank_24": btc_res["metric_3_window_avg_rank_of_24"],
        "window_volume_share_pct": btc_res["metric_4_volume_share"]["window_volume_pct"],
        "locked_signals_count": btc_res["metric_5_locked_signals"]["count"],
        "locked_win_rate_pct": btc_res["metric_5_locked_signals"]["win_rate_pct"],
        "random_win_rate_pct": btc_res["metric_6_benchmarks"]["random_mc_mean_win_rate_pct"],
        "nowait_win_rate_pct": btc_res["metric_6_benchmarks"]["immediate_nowait_fade"]["win_rate_pct"],
        "survival_30m_pct": btc_res["metric_7_survival_to_1700_ny"]["30"]["rate_pct"],
        "survival_60m_pct": btc_res["metric_7_survival_to_1700_ny"]["60"]["rate_pct"],
        "survival_90m_pct": btc_res["metric_7_survival_to_1700_ny"]["90"]["rate_pct"],
        "inside_window_wr_pct": btc_res["metric_8_subgroups"]["inside_windows"]["win_rate_pct"],
        "outside_window_wr_pct": btc_res["metric_8_subgroups"]["outside_windows"]["win_rate_pct"],
    }
    if eth_res:
        actual_map["eth_locked_wr_pct"] = eth_res["metric_5_locked_signals"]["win_rate_pct"]
        actual_map["eth_random_wr_pct"] = eth_res["metric_6_benchmarks"]["random_mc_mean_win_rate_pct"]

    rows = []
    for key, spec in VALIDATION_TARGETS.items():
        if key not in actual_map:
            continue
        actual = actual_map[key]
        expected = spec["expected"]
        diff = actual - expected
        if "tol_abs" in spec:
            passed = abs(diff) <= spec["tol_abs"]
            tol_str = f"±{spec['tol_abs']}{spec['unit']}"
        else:
            rel_pct = abs(diff) / expected * 100.0 if expected else 0.0
            passed = rel_pct <= spec["tol_pct"]
            tol_str = f"±{spec['tol_pct']}%"
        rows.append({
            "key": key,
            "label": spec["label"],
            "expected": expected,
            "actual": actual,
            "unit": spec["unit"],
            "diff": round(diff, 2),
            "tolerance": tol_str,
            "status": "PASS" if passed else "CHECK",
        })
    return rows


def format_markdown_report(results: dict[str, dict], comparison: list[dict]) -> str:
    lines = [
        "# Market Maker Playbook #11 — 3-Year Empirical Validation Report",
        "",
        "> **Measurement Only:** Statistical falsification instrument — not a trading signal generator.",
        "",
    ]
    for sym, res in results.items():
        m = res["meta"]
        m1 = res["metric_1_windows_overview"]
        m4 = res["metric_4_volume_share"]
        m5 = res["metric_5_locked_signals"]
        m6 = res["metric_6_benchmarks"]
        m7 = res["metric_7_survival_to_1700_ny"]
        m8 = res["metric_8_subgroups"]
        lines.extend([
            f"## {sym} ({m['tf']}, {m['date_start']} → {m['date_end']}, {m['trading_days']} trading days)",
            f"- **Excluded incomplete days:** {m['excluded_incomplete_days']} | **Lock:** {m['lock_minutes']}m ({m['lock_bars']} bars) | **Mode:** `{m['lock_window_mode']}`",
            f"- **Extremes in Windows:** {m1['extremes_in_windows']}/{m1['total_extremes']} (**{m1['extremes_in_windows_pct']}%** vs {m1['time_share_pct']}% time share)",
            f"- **Window Volume Share:** **{m4['window_volume_pct']}%** | **Avg Window Rank (24h):** **{res['metric_3_window_avg_rank_of_24']}/24**",
            f"- **Per Session:** Asia {res['metric_2_per_session']['Asia']['total']} ({res['metric_2_per_session']['Asia']['pct_of_extremes']}%) | "
            f"London {res['metric_2_per_session']['London']['total']} ({res['metric_2_per_session']['London']['pct_of_extremes']}%) | "
            f"New York {res['metric_2_per_session']['NewYork']['total']} ({res['metric_2_per_session']['NewYork']['pct_of_extremes']}%)",
            f"- **Locked Signals:** {m5['count']} signals ({m['trading_days']} days, {m5['days_with_signal']} signal days) | "
            f"Win Rate: **{m5['win_rate_pct']}%** | Mean R: **{m5['mean_r']:+.4f}R** | PF: {m5['profit_factor']}",
            f"- **Benchmarks:** Random MC Mean = **{m6['random_mc_mean_win_rate_pct']}%** (±{m6['random_mc_std_win_rate_pct']}%, {m6['random_mc_mean_r']:+.4f}R) | "
            f"No-Wait Fade = **{m6['immediate_nowait_fade']['win_rate_pct']}%** ({m6['immediate_nowait_fade']['mean_r']:+.4f}R, n={m6['immediate_nowait_fade']['count']})",
            f"- **Survival to 17:00 NY:** 30m = **{m7['30']['rate_pct']}%** | 60m = **{m7['60']['rate_pct']}%** | 90m = **{m7['90']['rate_pct']}%**",
            f"- **Subgroups:** Inside Windows = **{m8['inside_windows']['win_rate_pct']}%** (n={m8['inside_windows']['count']}) | "
            f"Outside Windows = **{m8['outside_windows']['win_rate_pct']}%** (n={m8['outside_windows']['count']}) | "
            f"1st Half = {m8['first_half']['win_rate_pct']}% vs 2nd Half = {m8['second_half']['win_rate_pct']}%",
            "",
        ])

    if comparison:
        lines.extend([
            "## Expected vs Actual Validation Table",
            "",
            "| Metric | Expected (Video #11) | Actual | Diff | Tolerance | Status |",
            "|---|---:|---:|---:|---:|:---:|",
        ])
        for row in comparison:
            lines.append(
                f"| {row['label']} | {row['expected']}{row['unit']} | {row['actual']}{row['unit']} | "
                f"{row['diff']:+.2f}{row['unit']} | {row['tolerance']} | {row['status']} |"
            )
    return "\n".join(lines)


def _parse_date_to_ts(date_str: str | None, end_of_day: bool = False) -> int | None:
    if not date_str:
        return None
    d = dt.datetime.strptime(date_str.strip(), "%Y-%m-%d").replace(tzinfo=dt.timezone.utc)
    if end_of_day:
        d = d + dt.timedelta(days=1) - dt.timedelta(seconds=1)
    return int(d.timestamp())


def run_mm_playbook_cli(args: argparse.Namespace) -> None:
    start_ts = _parse_date_to_ts(args.start, end_of_day=False)
    end_ts = _parse_date_to_ts(args.end, end_of_day=True)
    symbols = [s.strip().upper() for s in (args.symbols or "").split(",") if s.strip()]
    if not symbols:
        print("Error: --symbols must contain at least one symbol (e.g. BTCUSDT)", file=sys.stderr)
        sys.exit(2)

    results = {}
    for sym in symbols:
        candles = fetch_historical_klines(
            sym,
            tf=args.tf,
            start_ts=start_ts,
            end_ts=end_ts,
            years=args.years,
            refresh=args.refresh,
        )
        results[sym] = analyze_mm_playbook(
            candles,
            symbol=sym,
            tf=args.tf,
            lock_minutes=args.lock_minutes,
            target_r=args.target_r,
            lock_window_mode=args.lock_window_mode,
            seed=args.seed,
        )

    btc_res = results.get("BTCUSDT")
    eth_res = results.get("ETHUSDT")
    comparison = build_validation_comparison(btc_res, eth_res) if btc_res else []

    if args.json:
        print(json.dumps({"results": results, "validation_comparison": comparison}, indent=2))
    else:
        print(format_markdown_report(results, comparison))


def main():
    parser = argparse.ArgumentParser(description="Market Maker Playbook #11 — 3-Year Statistical Validator")
    parser.add_argument("--symbols", default="BTCUSDT,ETHUSDT", help="Comma-separated symbols (default: BTCUSDT,ETHUSDT)")
    parser.add_argument("--tf", default="15m", choices=["15m", "1h"], help="Timeframe (default: 15m)")
    parser.add_argument("--years", type=float, default=3.0, help="Rolling years when --start is omitted (default: 3.0)")
    parser.add_argument("--start", default=None, help="Optional UTC start date YYYY-MM-DD")
    parser.add_argument("--end", default=None, help="Optional UTC end date YYYY-MM-DD")
    parser.add_argument("--lock-minutes", type=int, default=60, choices=[30, 60, 90], help="Lock duration in minutes")
    parser.add_argument("--target-r", type=float, default=1.0, help="Target R multiple (default: 1.0)")
    parser.add_argument("--lock-window-mode", default="confirm_bar", choices=["confirm_bar", "extreme_bar"])
    parser.add_argument("--seed", type=int, default=42, help="PRNG seed for random benchmark")
    parser.add_argument("--refresh", action="store_true", help="Force re-fetch from Binance API")
    parser.add_argument("--json", action="store_true", help="Print JSON output")
    args = parser.parse_args()
    run_mm_playbook_cli(args)


if __name__ == "__main__":
    main()
