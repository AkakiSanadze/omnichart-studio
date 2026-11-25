#!/usr/bin/env python3
"""
OmniChart Studio - Hermes Agent CLI Tool
100% Private, Local, Zero-Dependency Command Line Interface (Python stdlib only)

Provides complete terminal automation & query control for:
- Workspace & Live Browser State
- Market Data (OHLCV, Depth, Tickers)
- Technical Analysis Engine (RSI, EMA, MACD, ATR, SuperTrend, Bloodbath & Tattoo Sentiment)
- Live Browser Chart Actions (Switch symbol/TF, Layout, Style, Indicators, Drawings, Dock Tabs)
- Paper Trading Terminal (Open, Close, Update, Journal)
- Smart Price Alerts
- Venice.ai Analysis & 1-Click Chart Action Bridge
"""

import argparse
import json
import math
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from typing import Any, Dict, List, Optional

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if BASE_DIR not in sys.path:
    sys.path.insert(0, BASE_DIR)

from backend.database import (
    init_db, get_workspaces, save_workspace,
    save_drawing, delete_drawing,
    get_paper_trades, open_paper_trade,
    update_paper_trade_levels, close_paper_trade, update_paper_trade_journal,
    get_alerts, add_alert, delete_alert,
    reset_studio_data, VALID_RESET_CATEGORIES,
    normalize_symbol, is_valid_symbol, _UNSET
)
from backend.market_data import (
    get_klines, get_orderbook_walls, get_watchlist_tickers,
    get_stock_fundamentals, get_macro_buffett_indicator,
    _get_ssl_context
)
from api.predictions import (
    is_prediction_symbol,
    normalize_prediction_symbol,
    list_prediction_markets,
    fetch_prediction_market_meta,
    get_prediction_confluence,
)

_DEFAULT_PORT = os.environ.get("OMNICHART_PORT") or "8788"
SERVER_BASE_URL = (os.environ.get("OMNICHART_SERVER_URL") or f"http://127.0.0.1:{_DEFAULT_PORT}").rstrip("/")

BUILTIN_AI_PROMPTS = {
    "full_setup": "Perform a comprehensive technical analysis with key support/resistance levels, market structure, and a structured trade setup.",
    "orderbook_whale": "Analyze orderbook depth, bid/ask walls, liquidity imbalance, and likely sweep/reaction zones.",
    "mtf_smc": "Analyze multi-timeframe Smart Money Concepts (Order Blocks, FVG, BOS/CHoCH, liquidity pools) and high-probability entries.",
    "pine_generator": "Generate a clean OmniChart Studio Script Studio JavaScript/Pine-style indicator script with clear inputs and plots.",
    "portfolio_coach": "Review current market risk, open exposure, position sizing, and stop-loss / take-profit risk management.",
    "prediction_edge": "Analyze this prediction contract's implied probability (0-100 scale), orderbook bid/ask liquidity walls, momentum, and whether current odds offer mispriced YES/NO edge.",
}


def _price_precision(price: float) -> int:
    ap = abs(float(price or 0.0))
    if ap == 0:
        return 2
    if ap < 0.0001:
        return 8
    if ap < 0.01:
        return 6
    if ap < 1.0:
        return 4
    if ap < 100.0:
        return 3
    return 2


def _adapt_round(val: float, ref_price: Optional[float] = None) -> float:
    dec = _price_precision(ref_price if ref_price is not None else val)
    return round(float(val), dec)


# --- HTTP Server Communication Helpers ---
def server_request(path: str, method: str = "GET", data: Optional[Dict[str, Any]] = None, timeout: float = 3.0) -> Any:
    url = f"{SERVER_BASE_URL}{path}"
    try:
        req_data = json.dumps(data).encode("utf-8") if data is not None else None
        headers = {"Accept": "application/json"}
        if req_data is not None:
            headers["Content-Type"] = "application/json; charset=utf-8"
        req = urllib.request.Request(url, data=req_data, headers=headers, method=method)
        kwargs = {"timeout": timeout}
        if url.startswith("https://"):
            kwargs["context"] = _get_ssl_context()
        with urllib.request.urlopen(req, **kwargs) as resp:
            return json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        try:
            err_body = json.loads(e.read().decode("utf-8"))
            err_msg = err_body.get("error") or str(e)
        except Exception:
            err_msg = str(e)
        return {"_http_error": e.code, "error": err_msg}
    except Exception:
        return None


def _is_http_error(resp: Any) -> bool:
    return isinstance(resp, dict) and bool(resp.get("_http_error"))


def _mutate_active_workspace(mutator_fn) -> bool:
    """Update the active workspace via live HTTP API if reachable, else direct SQLite."""
    live_wss = server_request("/api/workspaces")
    if isinstance(live_wss, list) and live_wss:
        active_ws = next((w for w in live_wss if w.get("isActive")), live_wss[0])
        mutator_fn(active_ws)
        res = server_request("/api/workspaces", method="POST", data=active_ws)
        if _is_http_error(res):
            print(f"Error: Server rejected workspace update ({res['_http_error']}): {res.get('error', '')}", file=sys.stderr)
            sys.exit(2)
        if res is not None:
            return True
    init_db()
    workspaces = get_workspaces()
    if workspaces:
        active_ws = next((w for w in workspaces if w.get("isActive")), workspaces[0])
        mutator_fn(active_ws)
        save_workspace(active_ws)
    return False


def _ensure_pane_entry(panes: list, pane_idx: int) -> dict:
    for p in panes:
        if p.get("paneIndex") == pane_idx:
            return p
    new_pane = {
        "paneIndex": pane_idx,
        "symbol": "BTCUSDT",
        "interval": "1h",
        "chartType": "candles",
        "scaleMode": "normal",
        "showVolume": True,
        "showVpvr": False,
        "showOrderbookWalls": False,
        "showTradeLines": True,
        "indicators": [],
    }
    panes.append(new_pane)
    return new_pane


def send_browser_command(action: str, params: Optional[Dict[str, Any]] = None) -> bool:
    res = server_request("/api/agent/command", method="POST", data={"action": action, "params": params or {}})
    return bool(res and res.get("ok"))


# --- Pure Python Technical Analysis Engine ---
def calc_ema(values: List[float], period: int) -> List[Optional[float]]:
    if len(values) < period:
        return [None] * len(values)
    res: List[Optional[float]] = [None] * (period - 1)
    k = 2.0 / (period + 1.0)
    sma = sum(values[:period]) / float(period)
    res.append(sma)
    current = sma
    for val in values[period:]:
        current = val * k + current * (1.0 - k)
        res.append(current)
    return res


def calc_rsi(values: List[float], period: int = 14) -> List[Optional[float]]:
    if len(values) <= period:
        return [None] * len(values)
    gains = []
    losses = []
    for i in range(1, len(values)):
        diff = values[i] - values[i - 1]
        gains.append(max(0.0, diff))
        losses.append(max(0.0, -diff))

    avg_gain = sum(gains[:period]) / float(period)
    avg_loss = sum(losses[:period]) / float(period)
    res: List[Optional[float]] = [None] * period

    if avg_loss == 0.0:
        res.append(50.0 if avg_gain == 0.0 else 100.0)
    else:
        rs = avg_gain / avg_loss
        res.append(100.0 - (100.0 / (1.0 + rs)))

    for i in range(period, len(gains)):
        avg_gain = (avg_gain * (period - 1) + gains[i]) / float(period)
        avg_loss = (avg_loss * (period - 1) + losses[i]) / float(period)
        if avg_loss == 0.0:
            res.append(50.0 if avg_gain == 0.0 else 100.0)
        else:
            rs = avg_gain / avg_loss
            res.append(100.0 - (100.0 / (1.0 + rs)))
    return res


def calc_atr(candles: List[Dict[str, Any]], period: int = 14) -> List[Optional[float]]:
    if period <= 0 or len(candles) < period:
        return [None] * len(candles)
    trs = [candles[0]["high"] - candles[0]["low"]]
    for i in range(1, len(candles)):
        h = candles[i]["high"]
        l = candles[i]["low"]
        pc = candles[i - 1]["close"]
        tr = max(h - l, abs(h - pc), abs(l - pc))
        trs.append(tr)

    atr_val = sum(trs[:period]) / float(period)
    res: List[Optional[float]] = [None] * (period - 1)
    res.append(atr_val)
    for tr in trs[period:]:
        atr_val = (atr_val * (period - 1) + tr) / float(period)
        res.append(atr_val)
    return res


def calc_macd(values: List[float], fast: int = 12, slow: int = 26, signal_period: int = 9):
    ema_fast = calc_ema(values, fast)
    ema_slow = calc_ema(values, slow)
    macd_line = []
    for f, s in zip(ema_fast, ema_slow):
        if f is not None and s is not None:
            macd_line.append(f - s)
        else:
            macd_line.append(None)

    valid_macd = [v for v in macd_line if v is not None]
    sig_valid = calc_ema(valid_macd, signal_period)
    offset = len(values) - len(valid_macd)
    signal_line: List[Optional[float]] = [None] * offset
    signal_line.extend(sig_valid)

    hist: List[Optional[float]] = []
    for m, s in zip(macd_line, signal_line):
        if m is not None and s is not None:
            hist.append(m - s)
        else:
            hist.append(None)
    return macd_line, signal_line, hist


def calc_sma(values: List[float], period: int) -> List[Optional[float]]:
    if len(values) < period:
        return [None] * len(values)
    res: List[Optional[float]] = [None] * (period - 1)
    window_sum = sum(values[:period])
    res.append(window_sum / float(period))
    for i in range(period, len(values)):
        window_sum += values[i] - values[i - period]
        res.append(window_sum / float(period))
    return res


def calc_stdev(values: List[float], period: int = 20) -> List[Optional[float]]:
    if len(values) < period:
        return [None] * len(values)
    res: List[Optional[float]] = [None] * (period - 1)
    for i in range(period - 1, len(values)):
        chunk = values[i - period + 1: i + 1]
        mean = sum(chunk) / float(period)
        variance = sum((x - mean) ** 2 for x in chunk) / float(period)
        res.append(math.sqrt(variance))
    return res


def calc_williams_r(candles: List[Dict[str, Any]], period: int = 14) -> List[Optional[float]]:
    if len(candles) < period:
        return [None] * len(candles)
    res: List[Optional[float]] = [None] * (period - 1)
    for i in range(period - 1, len(candles)):
        chunk = candles[i - period + 1: i + 1]
        max_h = max(c["high"] for c in chunk)
        min_l = min(c["low"] for c in chunk)
        rng = max_h - min_l
        res.append(-50.0 if rng == 0 else ((max_h - candles[i]["close"]) / rng) * -100.0)
    return res


def calc_mfi(candles: List[Dict[str, Any]], period: int = 14) -> List[Optional[float]]:
    n = len(candles)
    if n <= period:
        return [None] * n
    tp = [(c["high"] + c["low"] + c["close"]) / 3.0 for c in candles]
    res: List[Optional[float]] = [None] * period

    for i in range(period, n):
        pos_flow = 0.0
        neg_flow = 0.0
        for j in range(period):
            idx = i - j
            cur_tp = tp[idx]
            prev_tp = tp[idx - 1]
            raw_mf = cur_tp * float(candles[idx].get("volume", 1.0))
            if cur_tp > prev_tp:
                pos_flow += raw_mf
            elif cur_tp < prev_tp:
                neg_flow += raw_mf

        if neg_flow == 0.0:
            res.append(50.0 if pos_flow == 0.0 else 100.0)
        else:
            mr = pos_flow / neg_flow
            res.append(100.0 - (100.0 / (1.0 + mr)))
    return res


def calc_supertrend(candles: List[Dict[str, Any]], atr_period: int = 10, factor: float = 3.0):
    n = len(candles)
    if n == 0:
        return [], []
    atr_vals = calc_atr(candles, atr_period)
    upper_band: List[float] = [0.0] * n
    lower_band: List[float] = [0.0] * n
    trend: List[Optional[float]] = [None] * n
    direction: List[int] = [1] * n

    for i in range(n):
        if atr_vals[i] is None:
            continue
        c = candles[i]
        mid = (c["high"] + c["low"]) / 2.0
        offset = factor * atr_vals[i]
        basic_upper = mid + offset
        basic_lower = mid - offset

        if i == 0 or upper_band[i - 1] == 0.0:
            upper_band[i] = basic_upper
            lower_band[i] = basic_lower
        else:
            prev_close = candles[i - 1]["close"]
            upper_band[i] = basic_upper if (basic_upper < upper_band[i - 1] or prev_close > upper_band[i - 1]) else upper_band[i - 1]
            lower_band[i] = basic_lower if (basic_lower > lower_band[i - 1] or prev_close < lower_band[i - 1]) else lower_band[i - 1]

        prev_dir = direction[i - 1] if i > 0 else 1
        curr_dir = prev_dir
        if prev_dir == 1 and c["close"] < lower_band[i]:
            curr_dir = -1
        elif prev_dir == -1 and c["close"] > upper_band[i]:
            curr_dir = 1

        direction[i] = curr_dir
        trend[i] = lower_band[i] if curr_dir == 1 else upper_band[i]

    return trend, direction


def calc_sentiment_extreme(candles: List[Dict[str, Any]]) -> float:
    """Calculates Bloodbath & Tattoo Sentiment Index (0 - 100) using 4 spot price/momentum/volume/streak pillars."""
    n = len(candles)
    if n < 30:
        return 50.0

    closes = [c["close"] for c in candles]
    volumes = [float(c.get("volume", 1.0)) for c in candles]

    # Pillar 1: Price Sigma Stretch
    ma20 = calc_sma(closes, 20)
    sd20 = calc_stdev(closes, 20)
    ema50 = calc_ema(closes, 50)
    atr14 = calc_atr(candles, 14)

    # Pillar 2: Multi-Momentum & Money Flow Saturation
    r_fast = calc_rsi(closes, 7)
    r_std = calc_rsi(closes, 14)
    mfi_vals = calc_mfi(candles, 14)
    wr_vals = calc_williams_r(candles, 14)

    # Pillar 3: Volume Climax & Volatility Shock Amplifier
    vol_sma = calc_sma(volumes, 20)
    valid_atr = [a if a is not None else 0.0 for a in atr14]
    atr_sma = calc_sma(valid_atr, 40)

    cur_streak = 0
    for i in range(1, n):
        if closes[i] > closes[i - 1]:
            cur_streak = min(8, max(1, cur_streak + 1))
        elif closes[i] < closes[i - 1]:
            cur_streak = max(-8, min(-1, cur_streak - 1))
        else:
            cur_streak = 0

    i = n - 1
    c = closes[i]
    # 1. Stretch
    z_short = 0.0
    if sd20[i] is not None and sd20[i] > 0 and ma20[i] is not None:
        z_short = (c - ma20[i]) / sd20[i]
    z_med = z_short
    if ema50[i] is not None and atr14[i] is not None and atr14[i] > 0:
        z_med = (c - ema50[i]) / (atr14[i] * 2.5)
    z_comb = 0.6 * z_short + 0.4 * z_med
    stretch_score = max(0.0, min(100.0, 50.0 + (z_comb / 3.0) * 50.0))

    # 2. Momentum
    rf = r_fast[i] if (r_fast[i] is not None) else 50.0
    rs = r_std[i] if (r_std[i] is not None) else 50.0
    mf = mfi_vals[i] if (i < len(mfi_vals) and mfi_vals[i] is not None) else 50.0
    wr = (wr_vals[i] + 100.0) if (i < len(wr_vals) and wr_vals[i] is not None) else 50.0
    mom_score = max(0.0, min(100.0, 0.30 * rf + 0.30 * rs + 0.25 * mf + 0.15 * wr))

    # 3. Volume & Volatility Shock
    rvol = (volumes[i] / vol_sma[i]) if (vol_sma[i] is not None and vol_sma[i] > 0) else 1.0
    ratr = (atr14[i] / atr_sma[i]) if (atr14[i] is not None and atr_sma[i] is not None and atr_sma[i] > 0) else 1.0
    shock = max(-0.5, min(2.5, (rvol - 1.0) * 0.55 + (ratr - 1.0) * 0.45))

    # 4. Streak & Velocity
    past_idx5 = max(0, i - 5)
    vel_atr = ((closes[i] - closes[past_idx5]) / (atr14[i] * 2.5)) if (atr14[i] is not None and atr14[i] > 0) else 0.0
    vel = max(-2.5, min(2.5, vel_atr))
    streak_score = max(0.0, min(100.0, 50.0 + cur_streak * 3.5 + vel * 18.0))

    # Base aggregation
    base_raw = 0.35 * stretch_score + 0.35 * mom_score + 0.30 * streak_score
    dev = base_raw - 50.0
    amp_mult = 1.0 + max(0.0, shock) * 0.25
    raw = 50.0 + (dev * amp_mult)

    # Tail-gate filter
    if raw < 22.0 and (stretch_score > 32.0 or mom_score > 32.0):
        raw = max(16.0, raw)
    if raw > 78.0 and (stretch_score < 68.0 or mom_score < 68.0):
        raw = min(84.0, raw)

    return max(0.0, min(100.0, round(raw, 1)))


# --- Subcommand Handlers ---
def cmd_state(args: argparse.Namespace):
    live_resp = server_request("/api/agent/state")
    if live_resp and live_resp.get("ok"):
        if args.json:
            print(json.dumps(live_resp, indent=2, ensure_ascii=False))
        else:
            ws = live_resp.get("activeWorkspace") or {}
            live = live_resp.get("liveBrowser") or {}
            active_alerts = [a for a in (live_resp.get("alerts") or []) if a.get("active", 1)]
            print("\n=======================================================")
            print("⚡ OmniChart Studio State (Hermes Agent)")
            print("=======================================================")
            print(f"Server Port     : {live_resp.get('serverPort')} (Live Connected ✅)")
            print(f"Active Workspace: {ws.get('name')} (Layout: {ws.get('layout')})")
            if live:
                print(f"Live Browser    : {live.get('symbol')} ({live.get('interval')}) @ ${live.get('lastPrice')} [Style: {live.get('chartType')}]")
            else:
                print("Live Browser    : No active browser session connected")
            print(f"Open Trades     : {len(live_resp.get('openTrades', []))}")
            print(f"Active Alerts   : {len(active_alerts)}")
            print("=======================================================\n")
        return

    # Fallback to direct SQLite read if server is offline
    init_db()
    workspaces = get_workspaces()
    active_ws = next((w for w in workspaces if w.get("isActive")), workspaces[0] if workspaces else None)
    open_trades = get_paper_trades(status="OPEN")
    alerts = get_alerts()
    active_alerts = [a for a in alerts if a.get("active", 1)]
    fallback_data = {
        "ok": True,
        "mode": "offline_db_direct",
        "activeWorkspace": active_ws,
        "openTrades": open_trades,
        "alerts": alerts
    }
    if args.json:
        print(json.dumps(fallback_data, indent=2, ensure_ascii=False))
    else:
        print("\n⚡ OmniChart Studio State [Offline Database Direct Mode]")
        if active_ws:
            print(f"Workspace: {active_ws.get('name')} (Layout: {active_ws.get('layout')})")
        print(f"Open Trades: {len(open_trades)} | Active Alerts: {len(active_alerts)} (Total: {len(alerts)})")


def cmd_market(args: argparse.Namespace):
    init_db()
    action = args.market_action
    symbol = normalize_symbol(args.symbol or "BTCUSDT") or "BTCUSDT"

    if action == "klines":
        res = get_klines(symbol=symbol, interval=args.tf or "1h", limit=args.limit or 50)
        if args.json:
            print(json.dumps(res, indent=2, ensure_ascii=False))
        else:
            candles = res.get("candles", [])
            print(f"\n📊 Klines for {symbol} ({args.tf or '1h'}) - Source: {res.get('source')} ({len(candles)} bars)")
            for c in candles[-10:]:
                print(f"  O={c['open']:<10} H={c['high']:<10} L={c['low']:<10} C={c['close']:<10} V={c.get('volume', 0):<10}")

    elif action == "orderbook":
        ob_limit = max(1, min(1000, int(args.limit)))
        res = get_orderbook_walls(symbol=symbol, limit=ob_limit)
        if args.json:
            print(json.dumps(res, indent=2, ensure_ascii=False))
        else:
            def _extract_ob_row(row):
                if isinstance(row, dict):
                    return row.get("price", 0), row.get("qty", 0), row.get("totalUsd", row.get("usd", 0))
                elif isinstance(row, (list, tuple)) and len(row) >= 2:
                    p = float(row[0])
                    q = float(row[1])
                    return p, q, round(p * q, 2)
                return 0, 0, 0

            show_n = min(ob_limit, 50)
            print(f"\n🧱 Orderbook Depth for {symbol}")
            print(f"Spread: ${res.get('spread', 0)} ({res.get('spreadPct', 0)}%) | Whale Threshold: ${res.get('whaleThreshold', 0)}")
            print(f"Top Bids ({show_n}):")
            for b in res.get("bids", [])[:show_n]:
                bp, bq, bt = _extract_ob_row(b)
                print(f"  🟢 ${bp:<10} Qty: {bq:<10} Total: ${bt:<12}")
            print(f"Top Asks ({show_n}):")
            for a in res.get("asks", [])[:show_n]:
                ap, aq, at = _extract_ob_row(a)
                print(f"  🔴 ${ap:<10} Qty: {aq:<10} Total: ${at:<12}")

    elif action == "tickers":
        res = get_watchlist_tickers()
        if args.json:
            print(json.dumps(res, indent=2, ensure_ascii=False))
        else:
            print(f"\n📈 Market Tickers ({len(res)} items)")
            for t in res:
                chg = t.get("changePct") or 0.0
                sign = "+" if chg >= 0 else ""
                p = t.get("price")
                p_str = f"${p:<10.4f}" if isinstance(p, (int, float)) else f"${str(p or 0.0):<10}"
                print(f"  {t['symbol']:<12} {p_str} {sign}{chg:.2f}% ({t.get('source', '')})")

    elif action == "analyze":
        tf = args.tf or "1h"
        res = get_klines(symbol=symbol, interval=tf, limit=300)
        candles = res.get("candles", [])
        if len(candles) < 30:
            err_msg = f"Not enough candle data for {symbol} ({len(candles)} bars)"
            if args.json:
                print(json.dumps({"ok": False, "error": err_msg}, ensure_ascii=False))
            else:
                print(f"Error: {err_msg}", file=sys.stderr)
            sys.exit(1)

        closes = [c["close"] for c in candles]
        cur_price = closes[-1]
        prev_close = closes[-2]
        chg_pct = ((cur_price - prev_close) / prev_close) * 100.0 if prev_close else 0.0

        rsi_vals = calc_rsi(closes, 14)
        last_rsi = rsi_vals[-1] if rsi_vals[-1] is not None else 50.0

        e20 = calc_ema(closes, 20)[-1]
        ema20 = e20 if e20 is not None else cur_price
        e50 = calc_ema(closes, 50)[-1]
        ema50 = e50 if e50 is not None else cur_price
        e200 = calc_ema(closes, 200)[-1] if len(closes) >= 200 else None
        ema200 = e200 if e200 is not None else None

        macd_l, macd_s, macd_h = calc_macd(closes, 12, 26, 9)
        last_ml = macd_l[-1] if macd_l[-1] is not None else 0.0
        last_ms = macd_s[-1] if macd_s[-1] is not None else 0.0
        last_mh = macd_h[-1] if macd_h[-1] is not None else 0.0

        st_trend, st_dir = calc_supertrend(candles, 10, 3.0)
        last_st = st_trend[-1] if st_trend[-1] is not None else cur_price
        last_sdir = st_dir[-1]

        sentiment_score = calc_sentiment_extreme(candles)

        # Rating score
        score = 0
        if last_rsi <= 35: score += 1
        elif last_rsi >= 65: score -= 1

        if cur_price > ema20: score += 1
        else: score -= 1

        if ema20 > ema50: score += 1
        else: score -= 1

        if last_mh > 0: score += 1
        else: score -= 1

        if last_sdir == 1: score += 1
        else: score -= 1

        if score >= 4: rating = "STRONG BUY 🟢"
        elif score >= 2: rating = "BUY 🟢"
        elif score <= -4: rating = "STRONG SELL 🔴"
        elif score <= -2: rating = "SELL 🔴"
        else: rating = "NEUTRAL ⚪"

        p_dec = _price_precision(cur_price)
        macd_dec = max(2, p_dec)
        analysis_dict = {
            "symbol": symbol,
            "interval": tf,
            "price": cur_price,
            "changePct": round(chg_pct, 2),
            "rating": rating,
            "score": score,
            "rsi14": round(last_rsi, 1),
            "ema20": _adapt_round(ema20, cur_price),
            "ema50": _adapt_round(ema50, cur_price),
            "ema200": _adapt_round(ema200, cur_price) if ema200 is not None else None,
            "macd": {"line": round(last_ml, macd_dec), "signal": round(last_ms, macd_dec), "hist": round(last_mh, macd_dec)},
            "superTrend": {"value": _adapt_round(last_st, cur_price), "bullish": last_sdir == 1},
            "bloodbathTattooSentiment": sentiment_score
        }

        if args.json:
            print(json.dumps(analysis_dict, indent=2, ensure_ascii=False))
        else:
            print(f"\n=======================================================")
            print(f"🔬 Technical Analysis: {symbol} ({tf})")
            print("=======================================================")
            print(f"Price        : ${cur_price:.{p_dec}f} ({'+' if chg_pct >= 0 else ''}{chg_pct:.2f}%)")
            print(f"Rating       : {rating} (Confluence Score: {score}/5)")
            print(f"RSI (14)     : {last_rsi:.1f} {'⚠️ Overbought' if last_rsi >= 70 else '🟢 Oversold' if last_rsi <= 30 else ''}")
            print(f"EMA 20 / 50  : ${ema20:.{p_dec}f} / ${ema50:.{p_dec}f} ({'Bullish' if ema20 > ema50 else 'Bearish'})")
            if ema200 is not None:
                print(f"EMA 200      : ${ema200:.{p_dec}f} ({'Above Long-term Trend' if cur_price >= ema200 else 'Below Long-term Trend'})")
            print(f"MACD (12,26,9): Line={last_ml:.{macd_dec}f}, Signal={last_ms:.{macd_dec}f}, Hist={last_mh:.{macd_dec}f} ({'🟢 Bull' if last_mh >= 0 else '🔴 Bear'})")
            print(f"SuperTrend   : ${last_st:.{p_dec}f} ({'🟢 Bull Trend' if last_sdir == 1 else '🔴 Bear Trend'})")
            print(f"Bloodbath & Tattoo: {sentiment_score}/100 ({'🩸 Capitulation Buy' if sentiment_score <= 15 else '💀 Tattoo Euphoria Sell' if sentiment_score >= 85 else 'Neutral'})")
            print("=======================================================\n")

    elif action == "fundamentals":
        res = get_stock_fundamentals(symbol, force_refresh=bool(getattr(args, "refresh", False)))
        if args.json:
            print(json.dumps(res, indent=2, ensure_ascii=False))
        else:
            if not res.get("ok"):
                print(f"Fundamentals unavailable for {symbol}: {res.get('error', 'unknown error')}", file=sys.stderr)
                sys.exit(1)
            meta = res.get("meta") or {}
            cur = res.get("current") or {}
            cur_code = res.get("currency") or "USD"
            comp_name = meta.get("shortName") or meta.get("name") or symbol
            dcf_val = cur.get("dcfFairValue") if cur.get("dcfFairValue") is not None else cur.get("dcfValue", "--")
            px = cur.get("price")
            fair = cur.get("compositeFairValue")
            verdict = cur.get("verdict")
            if verdict is None and isinstance(px, (int, float)) and isinstance(fair, (int, float)) and fair > 0:
                mos_pct = ((fair - px) / fair) * 100.0
                verdict = "UNDERVALUED" if mos_pct >= 15.0 else ("OVERVALUED" if mos_pct <= -15.0 else "FAIR")
            graham_prod = cur.get("grahamProduct")
            if graham_prod is None and isinstance(cur.get("pe"), (int, float)) and isinstance(cur.get("pb"), (int, float)):
                graham_prod = round(cur["pe"] * cur["pb"], 2)
            fcf_yield = cur.get("fcfYieldPct")
            if fcf_yield is None and isinstance(cur.get("fcfPerShareTtm"), (int, float)) and isinstance(px, (int, float)) and px > 0:
                fcf_yield = round((cur["fcfPerShareTtm"] / px) * 100.0, 2)
            print(f"\n=======================================================")
            print(f"🏛️ Warren Buffett Fundamentals: {symbol} ({comp_name})")
            print(f"   Sector: {meta.get('sector', '--')} | Currency: {cur_code} | Source: {res.get('source')}")
            print("=======================================================")
            print(f"Price            : {cur.get('price', '--')} {cur_code}")
            print(f"Intrinsic Value  : {cur.get('compositeFairValue', '--')} {cur_code} (Verdict: {verdict or '--'})")
            print(f"Graham Number    : {cur.get('grahamNumber', '--')} {cur_code} | DCF: {dcf_val} {cur_code}")
            print(f"Valuation Multiples: P/E={cur.get('pe', '--')} | P/B={cur.get('pb', '--')} | P/FCF={cur.get('pfcf', '--')} | Graham(PE×PB)={graham_prod if graham_prod is not None else '--'}")
            print(f"Quality & Moat   : Moat={cur.get('moatScore', '--')}/100 | Piotroski F-Score={cur.get('piotroskiFScore', '--')}/9")
            print(f"Profitability    : ROE={cur.get('roePct', '--')}% | FCF Yield={fcf_yield if fcf_yield is not None else '--'}% | D/E={cur.get('debtToEquity', '--')}")
            print("=======================================================\n")

    elif action == "macro-buffett":
        res = get_macro_buffett_indicator(force_refresh=bool(getattr(args, "refresh", False)))
        if args.json:
            print(json.dumps(res, indent=2, ensure_ascii=False))
        else:
            if not res.get("ok"):
                print(f"Macro Buffett Indicator unavailable: {res.get('error', 'unknown error')}", file=sys.stderr)
                sys.exit(1)
            sm = res.get("summary") or {}
            print(f"\n=======================================================")
            print(f"🌐 Macro Buffett Indicator (US Wilshire 5000 / Nominal GDP)")
            print(f"   Source: {res.get('source')} | Updated: {sm.get('date', '--')}")
            print("=======================================================")
            print(f"Market Cap / GDP : {sm.get('buffettRatioPct', '--')}%")
            print(f"Secular Trend    : {sm.get('trendPct', '--')}%")
            print(f"Detrended Spread : {sm.get('detrendedPct', '--')}%")
            print(f"Regime           : {sm.get('regime', '--')}")
            print("=======================================================\n")


def cmd_chart(args: argparse.Namespace):
    action = args.chart_action

    if action == "switch":
        sym = normalize_symbol(args.symbol or "BTCUSDT")
        if not is_valid_symbol(sym):
            print(f"Error: Invalid symbol '{args.symbol}'", file=sys.stderr)
            sys.exit(2)
        tf = args.tf or "1h"
        pane = args.pane if args.pane is not None else 0
        if pane < 0 or pane > 3:
            print(f"Error: --pane must be between 0 and 3 (got {pane})", file=sys.stderr)
            sys.exit(2)

        def _mut_switch(ws):
            panes = ws.setdefault("panes", [])
            p = _ensure_pane_entry(panes, pane)
            p["symbol"] = sym
            p["interval"] = tf

        _mutate_active_workspace(_mut_switch)
        sent = send_browser_command("SWITCH_SYMBOL", {"symbol": sym, "interval": tf, "pane": pane})
        status = "Live browser updated ✅" if sent else "Saved to database (Browser offline)"
        print(f"Switched chart {pane} to {sym} ({tf}) -> {status}")

    elif action == "layout":
        l = args.layout_type
        _mutate_active_workspace(lambda ws: ws.__setitem__("layout", l))
        sent = send_browser_command("SET_LAYOUT", {"layout": l})
        print(f"Set layout to {l} -> {'Live browser updated ✅' if sent else 'Saved to DB'}")

    elif action == "style":
        ct = args.style_type
        pane_target = getattr(args, "pane", None)
        if pane_target is not None and (pane_target < 0 or pane_target > 3):
            print(f"Error: --pane must be between 0 and 3 (got {pane_target})", file=sys.stderr)
            sys.exit(2)

        def _mut_style(ws):
            panes = ws.setdefault("panes", [])
            if pane_target is not None:
                _ensure_pane_entry(panes, pane_target)["chartType"] = ct
            else:
                for p in panes:
                    p["chartType"] = ct

        _mutate_active_workspace(_mut_style)
        cmd_params = {"chartType": ct, "pane": pane_target if pane_target is not None else "all"}
        sent = send_browser_command("SET_CHART_TYPE", cmd_params)
        print(f"Set chart style to {ct} -> {'Live browser updated ✅' if sent else 'Saved to DB'}")

    elif action == "indicator":
        ind_type = args.indicator_type.upper().strip()
        enable = not args.off
        pane_idx = args.pane if args.pane is not None else 0
        if pane_idx < 0 or pane_idx > 3:
            print(f"Error: --pane must be between 0 and 3 (got {pane_idx})", file=sys.stderr)
            sys.exit(2)
        subpane_types = {
            "RSI", "STOCH", "STOCH_RSI", "KDJ", "MACD", "CCI", "WILLIAMS_R", "ADX",
            "ATR", "MFI", "AO", "CMF", "OBV", "SENTIMENT_EXTREME", "ADAPT_EFV",
            "FRACTAL_HARMONIC", "BOILING_POINT", "BTC_CONFLUENCE",
            "BTC_CONFLUENCE_PI", "GLOBAL_LIQUIDITY", "GLOBAL_M2", "UVOV",
            "MTF_RSI", "FUNDING_RATE", "OPEN_INTEREST", "LS_RATIO", "VOLUME",
            "CVD_ABSORPTION", "VOL_SQUEEZE", "MC_B", "BTC_LTH_INFLATION",
            "STOCK_VALUATION", "BUFFETT_MOAT", "MACRO_BUFFETT",
        }
        overlay_types = {
            "EMA", "EMA_CROSS", "SMA", "WMA", "HMA", "BB", "KELTNER", "DONCHIAN",
            "GAUSSIAN", "VWAP", "SUPERTREND", "APEX_CYCLE", "BTC_MACD_TRAIL",
            "BTC_OBV_TREND", "BTC_SMA50_CROSS", "SAR", "ICHIMOKU", "PIVOTS",
            "VPVR", "OB_WALLS", "LIQUIDITY_MAP", "EMA21_DIV", "SMC_PRO",
            "ANCHORED_VWAP", "MTF_RADAR", "MC_A", "MC_SR", "MC_DBSI",
            "MM_SESSION_LOCK", "HALVING_PROFIT", "BUFFETT_VALUE", "MTF_EMA",
        }
        valid_indicators = subpane_types | overlay_types
        if ind_type not in valid_indicators:
            print(f"Error: Unknown indicator type '{ind_type}'.", file=sys.stderr)
            sys.exit(2)

        default_params_map = {
            "EMA": {"length": 20, "color": "#3b82f6", "width": 1.8},
            "EMA_CROSS": {"fast": 21, "slow": 55},
            "SMA": {"length": 20, "color": "#06b6d4", "width": 1.8},
            "WMA": {"length": 20, "color": "#14b8a6", "width": 1.8},
            "HMA": {"length": 9, "color": "#8b5cf6", "width": 2.0},
            "BB": {"length": 20, "mult": 2.0, "color": "#06b6d4"},
            "KELTNER": {"length": 20, "mult": 1.5, "atrPeriod": 10, "color": "#3b82f6"},
            "DONCHIAN": {"length": 20, "color": "#f59e0b"},
            "GAUSSIAN": {"period": 144, "poles": 4, "mult": 1.414},
            "VWAP": {"color": "#00e5ff", "width": 1.8},
            "SUPERTREND": {"atrPeriod": 10, "factor": 3.0},
            "APEX_CYCLE": {
                "fastLen": 16, "slowLen": 50, "longTrail": 4.5, "euphoriaTrail": 5.5,
                "euphoriaRsi": 75, "shortTrail": 2.8, "hmaLen": 34, "feePct": 0.06,
                "showEmas": True, "showStatsHud": True, "showTradeLines": True,
            },
            "BTC_MACD_TRAIL": {
                "fast": 10, "slow": 26, "signal": 9, "trailPct": 20,
                "feePct": 0.06, "slippagePct": 0.02, "showHud": True,
                "showTradeLines": True, "showTrail": True,
            },
            "BTC_OBV_TREND": {
                "emaLength": 18, "trailPct": 0, "allowShort": False,
                "feePct": 0.06, "slippagePct": 0.02, "showHud": True,
                "showTradeLines": True, "showRegimeBg": True,
            },
            "BTC_SMA50_CROSS": {
                "length": 50, "allowShort": True, "trailPct": 0,
                "feePct": 0.06, "slippagePct": 0.02, "showHud": True,
                "showTradeLines": True, "showFill": True,
            },
            "SAR": {"step": 0.02, "maxStep": 0.2},
            "ICHIMOKU": {"conversionPeriods": 9, "basePeriods": 26, "spanPeriods": 52, "displacement": 26},
            "PIVOTS": {"leftBars": 8, "rightBars": 8},
            "LIQUIDITY_MAP": {
                "displayMode": "smart", "maxLevels": 4, "leverageTier": "all",
                "showVoids": True, "showHud": True, "lookbackBars": 180,
            },
            "EMA21_DIV": {
                "emaLength": 21, "lookback": 180, "extremePercentile": 90,
                "minDivDropPct": 12, "signalMode": "both", "showTp1": True,
                "showBuySignals": True, "showGlow": True, "showHud": True,
            },
            "SMC_PRO": {
                "swingLength": 5, "maxOb": 5, "maxFvg": 6,
                "showFvg": True, "showOb": True, "showStructure": True, "showHud": True,
            },
            "ANCHORED_VWAP": {
                "lookback": 120, "anchorMode": "both", "showBands": True, "showHud": True,
            },
            "MTF_RADAR": {"timeframes": ["15m", "1h", "4h", "1D", "1W"]},
            "MC_A": {"showRibbon": True, "showHud": True},
            "MC_SR": {"pivotLen": 8, "showHud": True},
            "MC_DBSI": {"showHud": True},
            "MM_SESSION_LOCK": {
                "lockMinutes": 60, "targetR": 1.0, "tickBuffer": 0.01,
                "timezone": "America/New_York", "lockWindowMode": "confirm_bar",
                "showSessions": True, "showTradeLines": True, "showHud": True,
            },
            "RSI": {"length": 14, "color": "#f7931a", "overbought": 70, "oversold": 30},
            "STOCH": {"period": 14, "smoothK": 3, "smoothD": 3},
            "STOCH_RSI": {"rsiPeriod": 14, "stochPeriod": 14, "kSmooth": 3, "dSmooth": 3},
            "KDJ": {
                "period": 9, "signal": 3, "overbought": 80, "oversold": 20,
                "kColor": "#f97316", "dColor": "#84cc16", "jColor": "#d946ef", "showBg": True,
            },
            "MACD": {"fast": 12, "slow": 26, "signal": 9},
            "CCI": {"length": 20},
            "WILLIAMS_R": {"length": 14},
            "ADX": {"length": 14},
            "ATR": {"length": 14},
            "MFI": {"length": 14},
            "CMF": {"length": 20},
            "CVD_ABSORPTION": {"emaLength": 20, "showOnMainChart": True},
            "VOL_SQUEEZE": {"length": 20, "bbMult": 2.0, "kcMult": 1.5, "showOnMainChart": True},
            "MC_B": {
                "wtChannelLen": 9, "wtAvgLen": 12, "wtMaLen": 4,
                "obLevel": 53, "osLevel": -53, "mfiLen": 60, "showOnMainChart": True,
            },
            "OPEN_INTEREST": {"color": "#06b6d4"},
            "HALVING_PROFIT": {"profitStartWeeks": 40, "profitEndWeeks": 80, "dcaWeeks": 135},
            "ADAPT_EFV": {"length": 21, "shortLength": 9, "longLength": 50, "energyType": "RSI", "freqType": "Price Change", "vibType": "Stochastic"},
            "FRACTAL_HARMONIC": {"fastLength": 5, "slowLength": 20, "signalLength": 9, "rsiLength": 14, "cciLength": 20, "atrPeriod": 14},
            "BOILING_POINT": {"minAccumulationDays": 240, "btcDominance": 55.0},
            "BTC_CONFLUENCE": {"rsiLength": 14, "macdFast": 12, "macdSlow": 26, "macdSignal": 9, "stochLength": 14, "obLevel": 75, "osLevel": 25},
            "BTC_CONFLUENCE_PI": {"rsiLength": 14, "useWeeklyData": True, "obLevel": 80, "osLevel": 20},
            "GLOBAL_LIQUIDITY": {"smaLength": 14, "rocLength": 14},
            "GLOBAL_M2": {"smaLength": 10},
            "UVOV": {"length": 20, "overBought": 70, "overSold": 30},
            "SENTIMENT_EXTREME": {"length": 20, "rsiLength": 14, "bloodLevel": 15, "tattooLevel": 85, "wickConfirm": True, "showOnMainChart": True},
            "BTC_LTH_INFLATION": {
                "smoothDays": 365, "nominalSmaDays": 7, "showNominal": True, "showAccum": False,
                "color": "#f97316",
            },
            "BUFFETT_VALUE": {
                "model": "adaptive", "marginOfSafetyPct": 25, "overvaluedPct": 35,
                "requireQualityGuard": True, "requireTechConfirm": True,
                "showZones": True, "showHud": True,
            },
            "STOCK_VALUATION": {
                "primaryMetric": "PE", "showSecondaryPb": True, "showBands": True, "bandLookback": 120,
            },
            "BUFFETT_MOAT": {
                "showRoe": True, "showFcfYield": True, "strongMoatLevel": 70, "weakMoatLevel": 40,
            },
            "MACRO_BUFFETT": {
                "mode": "raw", "smaLength": 20, "undervaluedLevel": 85, "overvaluedLevel": 145,
            },
            "MTF_EMA": {"period": 50, "color": "#f59e0b", "width": 2},
            "MTF_RSI": {"period": 14, "color": "#a78bfa", "width": 1.8, "overbought": 70, "oversold": 30},
        }
        default_params = dict(default_params_map.get(ind_type, {}))

        def _mut_ind(ws):
            panes = ws.setdefault("panes", [])
            p = _ensure_pane_entry(panes, pane_idx)
            if ind_type == "VOLUME":
                p["showVolume"] = enable
                return
            if ind_type == "VPVR":
                p["showVpvr"] = enable
                return
            if ind_type == "OB_WALLS":
                p["showOrderbookWalls"] = enable
                return
            inds = p.get("indicators")
            if isinstance(inds, dict):
                inds[ind_type] = enable
            else:
                if not isinstance(inds, list):
                    inds = []
                    p["indicators"] = inds
                existing = next((item for item in inds if isinstance(item, dict) and str(item.get("type", "")).upper() == ind_type), None)
                if existing is not None:
                    existing["enabled"] = enable
                elif enable:
                    inds.append({
                        "id": f"{ind_type.lower()}_cli",
                        "type": ind_type,
                        "overlay": ind_type not in subpane_types,
                        "enabled": True,
                        "params": default_params
                    })

        _mutate_active_workspace(_mut_ind)
        if ind_type == "VOLUME":
            sent = send_browser_command("SET_CHART_TYPE", {
                "chartType": "VOLUME",
                "enable": enable,
                "pane": pane_idx,
            })
        else:
            sent = send_browser_command("TOGGLE_INDICATOR", {
                "type": ind_type,
                "enable": enable,
                "pane": pane_idx,
                "params": default_params,
            })
        print(f"Toggle indicator {ind_type} (enable={enable}) -> {'Live browser updated ✅' if sent else 'Saved to DB'}")

    elif action == "draw":
        sym = normalize_symbol(args.symbol or "BTCUSDT")
        if not is_valid_symbol(sym):
            print(f"Error: Invalid symbol '{args.symbol}'", file=sys.stderr)
            sys.exit(2)
        drw_type = args.draw_type.lower()
        p1 = float(args.price)
        if not math.isfinite(p1) or p1 <= 0:
            print(f"Error: --price must be a finite positive number (got {args.price})", file=sys.stderr)
            sys.exit(2)
        if args.price2 is not None:
            p2 = float(args.price2)
            if not math.isfinite(p2) or p2 <= 0:
                print(f"Error: --price2 must be a finite positive number (got {args.price2})", file=sys.stderr)
                sys.exit(2)
        label = args.label or f"Level @ {p1}"
        color = args.color or "#38bdf8"

        t1 = 0
        t2 = 0
        if drw_type != "horizontal":
            now_ts = int(time.time())
            t1 = now_ts - 24 * 3600
            t2 = now_ts
            try:
                k_bars = get_klines(sym, "1h", limit=30).get("candles") or []
                if len(k_bars) >= 2:
                    t1 = int(k_bars[max(0, len(k_bars) - 20)]["time"])
                    t2 = int(k_bars[-1]["time"])
            except Exception:
                pass

        points = [{"time": t1, "price": p1}]
        if args.price2 is not None:
            points.append({"time": t2 if drw_type != "horizontal" else 0, "price": float(args.price2)})
        elif drw_type != "horizontal":
            points.append({"time": t2, "price": p1})

        drawing_obj = {
            "id": f"cli_drw_{int(time.time() * 1000)}_{int(os.getpid())}",
            "symbol": sym,
            "type": drw_type,
            "toolType": drw_type,
            "label": label,
            "color": color,
            "lineWidth": 2.0,
            "style": {"color": color, "label": label, "lineWidth": 2.0},
            "points": points
        }
        res_http = server_request("/api/drawings", method="POST", data=drawing_obj)
        if _is_http_error(res_http):
            print(f"Error: {res_http.get('error', '')}", file=sys.stderr)
            sys.exit(2)
        if res_http is None:
            init_db()
            save_drawing(drawing_obj)
        sent = send_browser_command("ADD_DRAWING", {"drawing": drawing_obj, "persisted": True})
        print(f"Drawing added [{drw_type}] {label} @ ${p1} on {sym} -> {'Live browser rendered ✅' if sent else 'Saved to DB'}")

    elif action == "clear-drawings":
        sym = normalize_symbol(args.symbol or "BTCUSDT")
        if not is_valid_symbol(sym):
            print(f"Error: Invalid symbol '{args.symbol}'", file=sys.stderr)
            sys.exit(2)
        res_http = server_request(f"/api/drawings?symbol={urllib.parse.quote(sym, safe='')}", method="DELETE")
        if _is_http_error(res_http):
            print(f"Error: {res_http.get('error', '')}", file=sys.stderr)
            sys.exit(2)
        if res_http is None:
            init_db()
            delete_drawing(symbol=sym)
        sent = send_browser_command("CLEAR_DRAWINGS", {"symbol": sym})
        print(f"Cleared drawings for {sym} -> {'Live browser updated ✅' if sent else 'Saved to DB'}")

    elif action == "tab":
        dock_tab = args.tab_name.lower().strip()
        sent = send_browser_command("OPEN_DOCK_TAB", {"tab": dock_tab})
        print(f"Opened dock tab: {dock_tab} -> {'Live browser updated ✅' if sent else 'Dispatched'}")


def cmd_trade(args: argparse.Namespace):
    action = args.trade_action

    if action == "list":
        qs_parts = []
        if args.status != "ALL":
            qs_parts.append(f"status={urllib.parse.quote(args.status)}")
        if args.symbol:
            norm_s = normalize_symbol(args.symbol)
            qs_parts.append(f"symbol={urllib.parse.quote(norm_s, safe='')}")
        q_str = ("?" + "&".join(qs_parts)) if qs_parts else ""
        trades = server_request(f"/api/trades{q_str}")
        if trades is None or _is_http_error(trades):
            init_db()
            trades = get_paper_trades(status=args.status if args.status != "ALL" else None, symbol=args.symbol)
        if args.json:
            print(json.dumps(trades, indent=2, ensure_ascii=False))
        else:
            print(f"\n📈 Paper Trades ({len(trades)} records)")
            for t in trades:
                pnl = t.get("realizedPnl", t.get("realized_pnl")) if t.get("status") == "CLOSED" else t.get("status", "OPEN")
                sz = t.get("sizeUsd", t.get("size_usd", 0))
                ep = t.get("entryPrice", t.get("entry_price", 0))
                print(f"  #{t['id']} [{t['status']}] {t['side']} {t['symbol']} | Size: ${sz} | Entry: ${ep} | PnL: {pnl}")

    elif action == "open":
        sym = normalize_symbol(args.symbol or "BTCUSDT")
        if not is_valid_symbol(sym):
            print(f"Error: Invalid symbol '{args.symbol}'", file=sys.stderr)
            sys.exit(2)
        entry_p = float(args.entry) if args.entry is not None else 0.0
        if not entry_p:
            try:
                k = get_klines(sym, "1h", limit=5)
                c = k.get("candles", [])
                if c:
                    entry_p = float(c[-1]["close"])
            except Exception:
                entry_p = 0.0

        payload = {
            "symbol": sym,
            "side": args.side.upper().strip(),
            "orderType": args.order_type.upper().strip(),
            "entryPrice": entry_p,
            "slPrice": float(args.sl) if args.sl is not None else None,
            "tpPrice": float(args.tp) if args.tp is not None else None,
            "sizeUsd": float(args.size) if args.size is not None else 1000.0
        }
        res = server_request("/api/trades/open", method="POST", data=payload)
        if _is_http_error(res):
            print(f"Error: {res.get('error', '')}", file=sys.stderr)
            sys.exit(2)
        if res is None:
            init_db()
            try:
                res = open_paper_trade(payload)
            except ValueError as e:
                print(f"Error: {e}", file=sys.stderr)
                sys.exit(2)
        send_browser_command("RELOAD_ALL")
        ep_val = res.get('entryPrice') if res.get('entryPrice') is not None else res.get('entry_price', entry_p)
        print(f"Opened paper trade #{res.get('id')} on {payload['symbol']} ({payload['side']} @ ${ep_val})")

    elif action == "close":
        exit_p = float(args.exit_price) if args.exit_price is not None else None
        if exit_p is None:
            try:
                all_t = server_request("/api/trades")
                if not isinstance(all_t, list):
                    init_db()
                    all_t = get_paper_trades()
                matched = next((t for t in all_t if t["id"] == int(args.id)), None)
                if matched:
                    sym = matched.get("symbol", "BTCUSDT")
                    k = get_klines(sym, "1h", limit=5)
                    c = k.get("candles", [])
                    if c:
                        exit_p = float(c[-1]["close"])
            except Exception:
                exit_p = 0.0
        if exit_p is None:
            exit_p = 0.0

        reason = args.reason or "CLI Close"
        res = server_request("/api/trades/close", method="POST", data={"id": int(args.id), "exitPrice": exit_p, "reason": reason})
        if _is_http_error(res):
            print(f"Error: {res.get('error', '')}", file=sys.stderr)
            sys.exit(2)
        if res is None:
            init_db()
            try:
                res = close_paper_trade(int(args.id), exit_price=exit_p, reason=reason)
            except ValueError as e:
                print(f"Error: {e}", file=sys.stderr)
                sys.exit(2)
        send_browser_command("RELOAD_ALL")
        pnl = res.get('realizedPnl') if res.get('realizedPnl') is not None else res.get('realized_pnl', 0.0)
        pnl_pct = res.get('realizedPnlPct') if res.get('realizedPnlPct') is not None else res.get('realized_pnl_pct', 0.0)
        print(f"Closed trade #{args.id} -> PnL: ${pnl} ({pnl_pct}%)")

    elif action == "update":
        sl_val = float(args.sl) if args.sl is not None else _UNSET
        tp_val = float(args.tp) if args.tp is not None else _UNSET
        upd_body: Dict[str, Any] = {"id": int(args.id), "allowTrailing": True}
        if sl_val is not _UNSET:
            upd_body["slPrice"] = sl_val
        if tp_val is not _UNSET:
            upd_body["tpPrice"] = tp_val
        res = server_request("/api/trades/update_levels", method="POST", data=upd_body)
        if _is_http_error(res):
            print(f"Error: {res.get('error', '')}", file=sys.stderr)
            sys.exit(2)
        if res is None:
            init_db()
            try:
                ok = update_paper_trade_levels(
                    int(args.id),
                    sl_price=sl_val,
                    tp_price=tp_val,
                    allow_trailing=True,
                )
            except ValueError as e:
                print(f"Error: {e}", file=sys.stderr)
                sys.exit(2)
        else:
            ok = bool(res.get("success"))
        send_browser_command("RELOAD_ALL")
        print(f"Updated trade #{args.id} levels (success={ok})")

    elif action == "journal":
        tag_arg = _UNSET if args.tag is None else args.tag
        notes_arg = _UNSET if args.notes is None else args.notes
        j_body: Dict[str, Any] = {"id": int(args.id)}
        if tag_arg is not _UNSET:
            j_body["setupTag"] = tag_arg
        if notes_arg is not _UNSET:
            j_body["notes"] = notes_arg
        res = server_request("/api/trades/journal", method="POST", data=j_body)
        if _is_http_error(res):
            print(f"Error: {res.get('error', '')}", file=sys.stderr)
            sys.exit(2)
        if res is None:
            init_db()
            try:
                res = update_paper_trade_journal(int(args.id), setup_tag=tag_arg, notes=notes_arg)
            except ValueError as e:
                print(f"Error: {e}", file=sys.stderr)
                sys.exit(2)
        send_browser_command("RELOAD_ALL")
        print(f"Updated journal notes for trade #{args.id}")


def cmd_alert(args: argparse.Namespace):
    action = args.alert_action

    if action == "list":
        q_str = f"?symbol={urllib.parse.quote(normalize_symbol(args.symbol), safe='')}" if args.symbol else ""
        alerts = server_request(f"/api/alerts{q_str}")
        if alerts is None or _is_http_error(alerts):
            init_db()
            alerts = get_alerts(symbol=args.symbol)
        if args.json:
            print(json.dumps(alerts, indent=2, ensure_ascii=False))
        else:
            print(f"\n🔔 Price Alerts ({len(alerts)} records)")
            for a in alerts:
                target_p = a.get("targetPrice", a.get("target_price", 0))
                print(f"  #{a['id']} {a['symbol']} [{a['condition']}] @ ${target_p} ({a.get('message', '')})")

    elif action == "add":
        sym = normalize_symbol(args.symbol or "BTCUSDT")
        if not is_valid_symbol(sym):
            print(f"Error: Invalid symbol '{args.symbol}'", file=sys.stderr)
            sys.exit(2)
        cond = (args.condition or "PRICE_CROSS").strip().upper()
        is_indicator = cond.startswith(("APEX_", "RSI_", "EMA_", "MACD_", "SUPERTREND_", "BLOODBATH_", "TATTOO_", "BUFFETT_", "MOAT_", "MM_"))
        is_apex = cond.startswith("APEX_")
        if not is_indicator and args.price is None:
            print("Error: --price is required for price-based alert conditions", file=sys.stderr)
            sys.exit(2)
        tf = (getattr(args, "tf", "") or "").strip()
        repeat_mode = args.repeat or ("REPEAT" if is_apex else "ONCE")
        payload = {
            "symbol": sym,
            "condition": cond,
            "targetPrice": float(args.price) if args.price is not None else 0.0,
            "alertType": "INDICATOR" if is_indicator else "PRICE",
            "repeatMode": repeat_mode,
            "cooldownSec": 2 if is_apex else 60,
            "message": args.message if args.message is not None else ("" if is_apex else "CLI Alert"),
        }
        if tf:
            payload["config"] = {"interval": tf}
        res = server_request("/api/alerts", method="POST", data=payload)
        if _is_http_error(res):
            print(f"Error: {res.get('error', '')}", file=sys.stderr)
            sys.exit(2)
        if res is None:
            init_db()
            res = add_alert(payload)
        send_browser_command("RELOAD_ALL")
        if is_indicator:
            tf_tag = f" {tf}" if tf else ""
            print(f"Created indicator alert #{res.get('id')} for {payload['symbol']} [{cond}{tf_tag}] ({repeat_mode})")
        else:
            print(f"Created alert #{res.get('id')} for {payload['symbol']} @ ${payload['targetPrice']}")

    elif action == "delete":
        res = server_request(f"/api/alerts?id={int(args.id)}", method="DELETE")
        if _is_http_error(res):
            print(f"Error: {res.get('error', '')}", file=sys.stderr)
            sys.exit(2)
        if res is None:
            init_db()
            ok = delete_alert(int(args.id))
        else:
            ok = bool(res.get("success"))
        send_browser_command("RELOAD_ALL")
        print(f"Deleted alert #{args.id} (success={ok})")


def cmd_ai(args: argparse.Namespace):
    init_db()
    api_key = args.api_key or os.getenv("VENICE_API_KEY")

    action = args.ai_action

    if action == "models":
        headers = {"Accept": "application/json"}
        if api_key:
            headers["Authorization"] = f"Bearer {api_key}"
        req = urllib.request.Request("https://api.venice.ai/api/v1/models?type=text", headers=headers)
        try:
            with urllib.request.urlopen(req, timeout=10.0, context=_get_ssl_context()) as resp:
                data = json.loads(resp.read().decode("utf-8"))
                models = data.get("data", [])
                if args.json:
                    print(json.dumps(models, indent=2, ensure_ascii=False))
                else:
                    print(f"\n🤖 Venice.ai Models ({len(models)} available):")
                    for m in models:
                        spec = m.get("model_spec", {})
                        caps = spec.get("capabilities", {})
                        flags = []
                        if caps.get("supportsVision"): flags.append("Vision 👁")
                        if caps.get("supportsReasoning"): flags.append("Reasoning 🧠")
                        if caps.get("supportsWebSearch"): flags.append("WebSearch 🌐")
                        print(f"  • {m['id']:<26} | {spec.get('name', m['id']):<24} [{', '.join(flags)}]")
        except Exception as e:
            print(f"Error fetching Venice models: {e}", file=sys.stderr)
            sys.exit(1)

    elif action == "analyze":
        sym = (args.symbol or "BTCUSDT").upper().strip()
        tf = args.tf or "1h"
        model = args.model or "gemini-3-8-flash"

        # If browser bridge is open, we can ask browser directly (it uses local browser API key)
        if args.browser:
            sent = send_browser_command("RUN_AI_ANALYSIS", {
                "prompt": args.prompt,
                "symbol": sym,
                "timeframe": tf,
                "interval": tf,
                "tf": tf,
                "model": model
            })
            print(f"Dispatched AI analysis to live browser ({sym}) -> {'Success ✅' if sent else 'Failed'}")
            if not sent:
                sys.exit(1)
            return

        if not api_key:
            print("Error: Venice API Key required. Set VENICE_API_KEY environment variable or pass --api-key.", file=sys.stderr)
            sys.exit(1)

        # Prepare context from market data
        res = get_klines(symbol=sym, interval=tf, limit=100)
        candles = res.get("candles", [])
        last_c = candles[-1] if candles else None
        sentiment = calc_sentiment_extreme(candles) if candles else 50.0

        extra_pred_ctx = ""
        if is_prediction_symbol(sym):
            pmeta = res.get("meta") or fetch_prediction_market_meta(sym)
            if pmeta:
                extra_pred_ctx = (
                    f" Prediction Contract: \"{pmeta.get('question')}\" ({pmeta.get('provider')}, Category: {pmeta.get('category')}, "
                    f"Yes={pmeta.get('yesPct')}%, No={pmeta.get('noPct')}%, Vol24h=${pmeta.get('volume24h')}, Ends={pmeta.get('endDate')}). "
                    f"All price levels are on 0-100 probability scale."
                )
        else:
            try:
                conf = get_prediction_confluence(sym)
                items = (conf.get("assetSpecific") or [])[:3] + (conf.get("macro") or [])[:2]
                if items:
                    snippets = [f"[{m.get('provider')}] {m.get('question')} => Yes {m.get('yesPct')}%" for m in items]
                    extra_pred_ctx = " Prediction Markets Confluence: " + " | ".join(snippets)
            except Exception:
                pass

        px_label = f"{last_c['close']}%" if (last_c and is_prediction_symbol(sym)) else f"${last_c['close'] if last_c else 'N/A'}"
        ctx_str = f"Symbol: {sym}, TF: {tf}, Price: {px_label}, Bloodbath & Tattoo Sentiment: {sentiment}/100.{extra_pred_ctx}"

        raw_prompt = (args.prompt or "").strip()
        if raw_prompt in BUILTIN_AI_PROMPTS:
            user_prompt = BUILTIN_AI_PROMPTS[raw_prompt]
        elif raw_prompt:
            user_prompt = raw_prompt
        else:
            user_prompt = f"Perform a comprehensive technical analysis on {sym} ({tf}) with support/resistance levels and trade plan."

        req_body = {
            "model": model,
            "messages": [
                {
                    "role": "system",
                    "content": "You are a professional financial & crypto technical analyst. Answer in structured Georgian. At the end, include an <omnichart-actions> JSON block with key support/resistance levels."
                },
                {
                    "role": "user",
                    "content": f"{ctx_str}\n\nUser Request:\n{user_prompt}"
                }
            ],
            "temperature": 0.4
        }

        print(f"\n🚀 Sending request to Venice.ai ({model})...\n")
        req = urllib.request.Request(
            "https://api.venice.ai/api/v1/chat/completions",
            data=json.dumps(req_body).encode("utf-8"),
            headers={"Content-Type": "application/json", "Authorization": f"Bearer {api_key}"},
            method="POST"
        )
        try:
            with urllib.request.urlopen(req, timeout=30.0, context=_get_ssl_context()) as resp:
                resp_json = json.loads(resp.read().decode("utf-8"))
                choices = resp_json.get("choices") or []
                reply = (choices[0].get("message") or {}).get("content", "") if choices else ""
                print(reply)
        except Exception as e:
            print(f"Error querying Venice AI: {e}", file=sys.stderr)
            sys.exit(1)

        # Draw on chart if requested (parse last <omnichart-actions> block safely)
        if args.draw:
            matches = re.findall(r"<omnichart-actions>([\s\S]*?)</omnichart-actions>", reply, re.IGNORECASE)
            if matches:
                part = matches[-1].strip()
                part = re.sub(r"^```(?:json)?\s*|\s*```$", "", part, flags=re.IGNORECASE).strip()
                try:
                    actions = json.loads(part)
                except Exception as parse_err:
                    print(f"Warning: Could not parse <omnichart-actions> JSON: {parse_err}", file=sys.stderr)
                    return
                if not isinstance(actions, dict):
                    print("Warning: <omnichart-actions> JSON must be an object", file=sys.stderr)
                    return
                raw_levels = actions.get("levels")
                if not isinstance(raw_levels, list):
                    raw_levels = []
                now_ts = int(time.time())
                drawn_count = 0
                for idx, lvl in enumerate(raw_levels):
                    if not isinstance(lvl, dict):
                        continue
                    try:
                        p = float(lvl["price"])
                    except (KeyError, TypeError, ValueError):
                        continue
                    if not math.isfinite(p) or p <= 0:
                        continue
                    lbl = lvl.get("label", "AI Level")
                    col = lvl.get("color", "#38bdf8")
                    drw = {
                        "id": f"ai_lvl_{idx}_{now_ts}",
                        "symbol": sym,
                        "type": "horizontal",
                        "toolType": "horizontal",
                        "label": lbl,
                        "color": col,
                        "lineWidth": 2.0,
                        "style": {"color": col, "label": lbl, "lineWidth": 2.0},
                        "points": [{"time": 0, "price": p}]
                    }
                    save_drawing(drw)
                    send_browser_command("ADD_DRAWING", {"drawing": drw, "persisted": True})
                    drawn_count += 1
                print(f"\n📐 Drew {drawn_count} AI levels onto {sym} chart!")


def cmd_predictions(args: argparse.Namespace):
    init_db()
    action = args.predictions_action

    if action == "list":
        res = list_prediction_markets(
            provider=args.provider,
            category=args.category,
            query=args.query or "",
            sort=args.sort,
            limit=args.limit,
            force_refresh=args.refresh,
        )
        if args.json:
            print(json.dumps(res, indent=2, ensure_ascii=False))
        else:
            mkts = res.get("markets") or []
            print(f"\n🎲 Prediction Markets ({len(mkts)} / {res.get('totalMatched', len(mkts))} matched)")
            for m in mkts:
                chg = m.get("change24hPct") or 0.0
                sign = "+" if chg >= 0 else ""
                print(
                    f"  {m['symbol']:<28} | {m['provider']:<10} | {m['category']:<8} | "
                    f"Yes {m['yesPct']:>5.1f}% ({sign}{chg:.1f}%) | Vol24h ${m['volume24h']:>10,.0f} | {m['question'][:72]}"
                )
            print()

    elif action == "confluence":
        sym = (args.symbol or "BTCUSDT").upper().strip()
        res = get_prediction_confluence(sym)
        if args.json:
            print(json.dumps(res, indent=2, ensure_ascii=False))
        else:
            print(f"\n🎲 Prediction Market Confluence for {sym}")
            for grp, title in (("assetSpecific", "Asset-Specific Markets"), ("macro", "Macro & Policy Odds"), ("topMovers", "Top 24h Movers")):
                items = res.get(grp) or []
                print(f"\n  [{title}]")
                if not items:
                    print("    (none)")
                for m in items:
                    print(f"    • {m['symbol']:<26} Yes {m['yesPct']:>5.1f}% | Vol24h ${m['volume24h']:>9,.0f} | {m['question'][:75]}")
            print()

    elif action == "open":
        sym = normalize_prediction_symbol(args.symbol)
        if not is_prediction_symbol(sym):
            print("Error: Symbol must start with POLY: / PM: or KALSHI: / KL:", file=sys.stderr)
            sys.exit(2)
        tf = args.tf or "1h"
        pane = args.pane if args.pane is not None else 0
        if pane < 0 or pane > 3:
            print(f"Error: --pane must be between 0 and 3 (got {pane})", file=sys.stderr)
            sys.exit(2)

        def _mut_pred(ws):
            panes = ws.setdefault("panes", [])
            p = _ensure_pane_entry(panes, pane)
            p["symbol"] = sym
            p["interval"] = tf

        _mutate_active_workspace(_mut_pred)
        sent_sym = send_browser_command("SWITCH_SYMBOL", {"symbol": sym, "interval": tf, "pane": pane})
        send_browser_command("OPEN_DOCK_TAB", {"tab": "predictions"})
        print(f"Opened prediction contract {sym} ({tf}) -> {'Live browser updated ✅' if sent_sym else 'Saved to DB'}")


def cmd_research(args: argparse.Namespace):
    if args.research_action == "mm-playbook":
        from backend.mm_playbook_validator import run_mm_playbook_cli
        run_mm_playbook_cli(args)


def cmd_reset(args: argparse.Namespace):
    if not args.yes:
        print("Error: --yes flag is required to confirm data reset.", file=sys.stderr)
        sys.exit(2)

    if args.all:
        categories = ["all"]
    elif args.categories:
        categories = [c.strip().lower() for c in args.categories.split(",") if c.strip()]
    else:
        print(
            f"Error: Specify --all or --categories ({', '.join(VALID_RESET_CATEGORIES)}).",
            file=sys.stderr,
        )
        sys.exit(2)

    invalid = [c for c in categories if c != "all" and c not in VALID_RESET_CATEGORIES]
    if invalid:
        print(
            f"Error: Invalid categories {invalid}. Valid: {', '.join(VALID_RESET_CATEGORIES)}, all",
            file=sys.stderr,
        )
        sys.exit(2)

    res = server_request("/api/reset", method="POST", data={"categories": categories, "confirm": True})
    if isinstance(res, dict) and res.get("_http_error"):
        print(f"Error: Server rejected reset ({res['_http_error']}): {res.get('error', '')}", file=sys.stderr)
        sys.exit(1)
    if res is None:
        res = reset_studio_data(categories)
    else:
        send_browser_command("RELOAD_ALL")

    if args.json:
        print(json.dumps(res, indent=2))
    else:
        reset_map = res.get("reset", {})
        reseeded = res.get("reseeded", [])
        summary = ", ".join(f"{k}={v}" for k, v in reset_map.items())
        print(f"🧹 Studio data reset complete ({summary}).")
        if reseeded:
            print(f"🌱 Re-seeded defaults: {', '.join(reseeded)}")


def main():
    parser = argparse.ArgumentParser(description="OmniChart Studio - Hermes Agent CLI")
    subparsers = parser.add_subparsers(dest="command", help="Command namespace")

    # 1. state
    p_state = subparsers.add_parser("state", help="Inspect workspace and live browser status")
    p_state.add_argument("--json", action="store_true", help="Output raw JSON")

    # 2. market
    p_market = subparsers.add_parser("market", help="Market data and technical indicators")
    p_market.add_argument("market_action", choices=["klines", "orderbook", "tickers", "analyze", "fundamentals", "macro-buffett"], help="Market action")
    p_market.add_argument("symbol", nargs="?", default="BTCUSDT", help="Asset symbol")
    p_market.add_argument("--tf", default="1h", help="Timeframe (1m, 5m, 15m, 1h, 4h, 1D, 3D, 5D, 1W, 2W, 1M, 3M)")
    p_market.add_argument("--limit", type=int, default=50, help="Number of records")
    p_market.add_argument("--refresh", action="store_true", help="Force refresh cache for fundamentals")
    p_market.add_argument("--json", action="store_true", help="Output raw JSON")

    # 3. chart
    p_chart = subparsers.add_parser("chart", help="Live browser chart control")
    sub_chart = p_chart.add_subparsers(dest="chart_action", help="Chart command")

    p_c_switch = sub_chart.add_parser("switch", help="Switch symbol and timeframe")
    p_c_switch.add_argument("symbol", help="Asset symbol (e.g. SOLUSDT)")
    p_c_switch.add_argument("--tf", default="1h", help="Timeframe")
    p_c_switch.add_argument("--pane", type=int, default=0, help="Pane slot index (0 to 3)")

    p_c_layout = sub_chart.add_parser("layout", help="Change split layout")
    p_c_layout.add_argument("layout_type", choices=["1x1", "1x2", "2x1", "2x2"], help="Grid layout")

    p_c_style = sub_chart.add_parser("style", help="Change chart candle style")
    p_c_style.add_argument("style_type", choices=["candles", "hollow", "heikin", "renko", "linebreak", "line", "area"], help="Style")
    p_c_style.add_argument("--pane", type=int, default=None, help="Pane slot index (defaults to all panes)")

    p_c_ind = sub_chart.add_parser("indicator", help="Toggle technical indicator on active pane")
    p_c_ind.add_argument("indicator_type", help="Indicator type (e.g. RSI, KDJ, MACD, SUPERTREND, APEX_CYCLE, MM_SESSION_LOCK, LIQUIDITY_MAP, EMA21_DIV, SMC_PRO, ANCHORED_VWAP, MTF_RADAR, CVD_ABSORPTION, VOL_SQUEEZE, MC_A, MC_B, MC_SR, MC_DBSI, SENTIMENT_EXTREME, BTC_LTH_INFLATION, BUFFETT_VALUE, STOCK_VALUATION, BUFFETT_MOAT, MACRO_BUFFETT, BB, GAUSSIAN, VOLUME)")
    ind_grp = p_c_ind.add_mutually_exclusive_group()
    ind_grp.add_argument("--on", action="store_true", help="Turn on (default)")
    ind_grp.add_argument("--off", action="store_true", help="Turn off")
    p_c_ind.add_argument("--pane", type=int, default=0, help="Pane slot index")

    p_c_draw = sub_chart.add_parser("draw", help="Add vector drawing to chart")
    p_c_draw.add_argument("draw_type", choices=["horizontal", "trendline", "fib", "rect", "long", "short"], help="Drawing tool type")
    p_c_draw.add_argument("--symbol", default="BTCUSDT", help="Asset symbol")
    p_c_draw.add_argument("--price", required=True, type=float, help="Target price")
    p_c_draw.add_argument("--price2", type=float, help="Second price for ranges/sl")
    p_c_draw.add_argument("--label", help="Drawing text label")
    p_c_draw.add_argument("--color", help="Hex color code (e.g. #10b981)")

    p_c_clear = sub_chart.add_parser("clear-drawings", help="Clear all drawings on symbol")
    p_c_clear.add_argument("--symbol", default="BTCUSDT", help="Symbol")

    p_c_tab = sub_chart.add_parser("tab", help="Open bottom dock tab in browser")
    p_c_tab.add_argument("tab_name", choices=["script-studio", "paper-trading", "strategy-tester", "market-screener", "predictions", "calendar", "trading-journal", "portfolio", "ai-studio"], help="Dock tab name")

    # 4. trade
    p_trade = subparsers.add_parser("trade", help="Paper trading terminal operations")
    sub_trade = p_trade.add_subparsers(dest="trade_action", help="Trade action")

    p_t_list = sub_trade.add_parser("list", help="List paper trades")
    p_t_list.add_argument("--status", choices=["OPEN", "CLOSED", "PENDING", "ALL"], default="ALL")
    p_t_list.add_argument("--symbol", help="Filter by symbol")
    p_t_list.add_argument("--json", action="store_true")

    p_t_open = sub_trade.add_parser("open", help="Open new paper trade")
    p_t_open.add_argument("--symbol", default="BTCUSDT")
    p_t_open.add_argument("--side", choices=["BUY", "SELL", "LONG", "SHORT"], default="BUY")
    p_t_open.add_argument("--size", type=float, default=1000.0)
    p_t_open.add_argument("--order-type", choices=["MARKET", "LIMIT", "STOP", "STOP_LIMIT"], default="MARKET")
    p_t_open.add_argument("--entry", type=float)
    p_t_open.add_argument("--sl", type=float)
    p_t_open.add_argument("--tp", type=float)

    p_t_close = sub_trade.add_parser("close", help="Close open paper trade")
    p_t_close.add_argument("--id", required=True, type=int)
    p_t_close.add_argument("--exit-price", type=float)
    p_t_close.add_argument("--reason", default="CLI Close")

    p_t_upd = sub_trade.add_parser("update", help="Update SL/TP of trade")
    p_t_upd.add_argument("--id", required=True, type=int)
    p_t_upd.add_argument("--sl", type=float)
    p_t_upd.add_argument("--tp", type=float)

    p_t_jour = sub_trade.add_parser("journal", help="Add analytical notes to closed trade")
    p_t_jour.add_argument("--id", required=True, type=int)
    p_t_jour.add_argument("--tag", help="Setup tag (Breakout, Pullback, etc.)")
    p_t_jour.add_argument("--notes", help="Analytical note")

    # 5. alert
    p_alert = subparsers.add_parser("alert", help="Smart price alerts")
    sub_alert = p_alert.add_subparsers(dest="alert_action", help="Alert action")

    p_a_list = sub_alert.add_parser("list", help="List alerts")
    p_a_list.add_argument("--symbol")
    p_a_list.add_argument("--json", action="store_true")

    p_a_add = sub_alert.add_parser("add", help="Add alert")
    p_a_add.add_argument("--symbol", default="BTCUSDT")
    p_a_add.add_argument("--condition", default="PRICE_CROSS", help="Condition (e.g. PRICE_CROSS, APEX_ALL, APEX_BUY, APEX_SHORT, APEX_EXIT)")
    p_a_add.add_argument("--price", type=float, default=None, help="Target price (required for price alerts; optional for indicator alerts)")
    p_a_add.add_argument("--tf", default="", help="Timeframe for indicator alerts (e.g. 15m, 1h, 4h, 1D, 3D, 5D, 1W, 2W, 1M, 3M)")
    p_a_add.add_argument("--repeat", choices=["ONCE", "REPEAT"], default=None)
    p_a_add.add_argument("--message", default=None, help="Note")

    p_a_del = sub_alert.add_parser("delete", help="Delete alert")
    p_a_del.add_argument("--id", required=True, type=int)

    # 6. ai
    p_ai = subparsers.add_parser("ai", help="Venice.ai analysis integration")
    sub_ai = p_ai.add_subparsers(dest="ai_action", help="AI action")

    p_ai_m = sub_ai.add_parser("models", help="List available Venice models")
    p_ai_m.add_argument("--api-key", help="Venice API Key")
    p_ai_m.add_argument("--json", action="store_true")

    p_ai_an = sub_ai.add_parser("analyze", help="Analyze asset with Venice AI")
    p_ai_an.add_argument("symbol", nargs="?", default="BTCUSDT", help="Symbol")
    p_ai_an.add_argument("--tf", default="1h")
    p_ai_an.add_argument("--model", default="gemini-3-8-flash")
    p_ai_an.add_argument("--prompt", help="Custom prompt or builtin id")
    p_ai_an.add_argument("--draw", action="store_true", help="Draw identified levels directly onto chart")
    p_ai_an.add_argument("--browser", action="store_true", help="Trigger analysis inside live browser UI")
    p_ai_an.add_argument("--api-key", help="Venice API Key")

    # 7. research
    p_res = subparsers.add_parser("research", help="Empirical & statistical research backtesters")
    sub_res = p_res.add_subparsers(dest="research_action", help="Research action")
    p_mm = sub_res.add_parser("mm-playbook", help="Market Maker Playbook #11 3-year statistical validator")
    p_mm.add_argument("--symbols", default="BTCUSDT,ETHUSDT", help="Comma-separated symbols")
    p_mm.add_argument("--tf", default="15m", choices=["15m", "1h"])
    p_mm.add_argument("--years", type=float, default=3.0)
    p_mm.add_argument("--start", default=None, help="UTC start date YYYY-MM-DD")
    p_mm.add_argument("--end", default=None, help="UTC end date YYYY-MM-DD")
    p_mm.add_argument("--lock-minutes", type=int, default=60, choices=[30, 60, 90])
    p_mm.add_argument("--target-r", type=float, default=1.0)
    p_mm.add_argument("--lock-window-mode", default="confirm_bar", choices=["confirm_bar", "extreme_bar"])
    p_mm.add_argument("--seed", type=int, default=42)
    p_mm.add_argument("--refresh", action="store_true")
    p_mm.add_argument("--json", action="store_true")

    # 8. predictions
    p_pred = subparsers.add_parser("predictions", help="Polymarket & Kalshi prediction markets")
    sub_pred = p_pred.add_subparsers(dest="predictions_action", help="Predictions action")

    p_pr_list = sub_pred.add_parser("list", help="List active prediction markets")
    p_pr_list.add_argument("--provider", choices=["all", "polymarket", "kalshi"], default="all")
    p_pr_list.add_argument("--category", choices=["all", "crypto", "macro", "politics", "tech", "sports", "other"], default="all")
    p_pr_list.add_argument("--query", default="", help="Search keyword")
    p_pr_list.add_argument("--sort", choices=["volume", "liquidity", "odds", "change", "ending"], default="volume")
    p_pr_list.add_argument("--limit", type=int, default=20)
    p_pr_list.add_argument("--refresh", action="store_true")
    p_pr_list.add_argument("--json", action="store_true")

    p_pr_conf = sub_pred.add_parser("confluence", help="Macro & asset-linked prediction odds")
    p_pr_conf.add_argument("--symbol", default="BTCUSDT", help="Reference asset symbol")
    p_pr_conf.add_argument("--json", action="store_true")

    p_pr_open = sub_pred.add_parser("open", help="Open prediction contract on live chart")
    p_pr_open.add_argument("symbol", help="POLY:<id> or KALSHI:<ticker>")
    p_pr_open.add_argument("--tf", default="1h")
    p_pr_open.add_argument("--pane", type=int, default=0)

    # 9. reset
    p_rst = subparsers.add_parser("reset", help="Selectively or fully reset studio SQLite data")
    p_rst.add_argument(
        "--categories",
        help=f"Comma-separated categories ({', '.join(VALID_RESET_CATEGORIES)})",
    )
    p_rst.add_argument("--all", action="store_true", help="Reset all categories (factory reset)")
    p_rst.add_argument("--yes", action="store_true", help="Confirm destructive reset")
    p_rst.add_argument("--json", action="store_true", help="Output raw JSON")

    args = parser.parse_args()

    if not args.command:
        parser.print_help()
        return

    if args.command == "state":
        cmd_state(args)
    elif args.command == "market":
        cmd_market(args)
    elif args.command == "chart":
        if not args.chart_action:
            p_chart.print_help()
            sys.exit(2)
        cmd_chart(args)
    elif args.command == "trade":
        if not args.trade_action:
            p_trade.print_help()
            sys.exit(2)
        cmd_trade(args)
    elif args.command == "alert":
        if not args.alert_action:
            p_alert.print_help()
            sys.exit(2)
        cmd_alert(args)
    elif args.command == "ai":
        if not args.ai_action:
            p_ai.print_help()
            sys.exit(2)
        cmd_ai(args)
    elif args.command == "research":
        if not args.research_action:
            p_res.print_help()
            sys.exit(2)
        cmd_research(args)
    elif args.command == "predictions":
        if not args.predictions_action:
            p_pred.print_help()
            sys.exit(2)
        cmd_predictions(args)
    elif args.command == "reset":
        cmd_reset(args)


if __name__ == "__main__":
    main()
