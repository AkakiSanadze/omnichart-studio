"""
OmniChart Studio (TradingView Personal Analogue) - Local SQLite Storage Engine
100% Private, Local, Zero-Registration Database for Workspaces, Drawings,
Custom Scripts, Paper Trades, Price Alerts, Watchlists, and Custom Datasets.
"""

import json
import math
import os
import sqlite3
from datetime import datetime, timezone

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA_DIR = os.path.join(BASE_DIR, "data")
DB_PATH = os.path.join(DATA_DIR, "tradingview_studio.db")


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def get_db_connection(db_path: str = None) -> sqlite3.Connection:
    target_path = db_path or DB_PATH
    os.makedirs(os.path.dirname(target_path), exist_ok=True)
    conn = sqlite3.connect(target_path, timeout=15.0)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL;")
    conn.execute("PRAGMA foreign_keys=ON;")
    return conn


DEFAULT_THEME = {
    "bgCanvas": "#0b0e14",
    "gridColor": "#171c26",
    "bullCandle": "#10b981",
    "bearCandle": "#ef4444",
    "bullWick": "#10b981",
    "bearWick": "#ef4444",
    "crosshair": "#64748b",
    "textColor": "#94a3b8",
    "vpvrBull": "rgba(16, 185, 129, 0.28)",
    "vpvrBear": "rgba(239, 68, 68, 0.28)",
    "pocColor": "#f7931a"
}

DEFAULT_PANES = [
    {
        "paneIndex": 0,
        "symbol": "BTCUSDT",
        "interval": "1W",
        "chartType": "candles",
        "scaleMode": "normal",
        "showVolume": True,
        "showVpvr": False,
        "showOrderbookWalls": False,
        "showTradeLines": True,
        "indicators": [
            {"id": "gaussian_1", "type": "GAUSSIAN", "overlay": True, "enabled": True, "params": {"period": 144, "poles": 4, "mult": 1.414}},
            {"id": "macd_1", "type": "MACD", "overlay": False, "enabled": True, "params": {"fast": 12, "slow": 26, "signal": 9}},
            {"id": "stoch_rsi_1", "type": "STOCH_RSI", "overlay": False, "enabled": True, "params": {"rsiPeriod": 14, "stochPeriod": 14, "kSmooth": 3, "dSmooth": 3}},
            {"id": "ema_20", "type": "EMA", "overlay": True, "enabled": False, "params": {"length": 20, "color": "#3b82f6", "width": 1.8}},
            {"id": "ema_50", "type": "EMA", "overlay": True, "enabled": False, "params": {"length": 50, "color": "#f59e0b", "width": 1.8}},
            {"id": "ema_200", "type": "EMA", "overlay": True, "enabled": False, "params": {"length": 200, "color": "#a855f7", "width": 2.2}},
            {"id": "bb_20", "type": "BB", "overlay": True, "enabled": False, "params": {"length": 20, "mult": 2.0, "color": "#06b6d4"}},
            {"id": "vwap_1", "type": "VWAP", "overlay": True, "enabled": False, "params": {"color": "#ec4899", "width": 1.8}},
            {"id": "supertrend_1", "type": "SUPERTREND", "overlay": True, "enabled": False, "params": {"atrPeriod": 10, "factor": 3.0}},
            {"id": "pivots_1", "type": "PIVOTS", "overlay": True, "enabled": False, "params": {"leftBars": 10, "rightBars": 10}},
            {"id": "rsi_14", "type": "RSI", "overlay": False, "enabled": False, "params": {"length": 14, "color": "#f7931a", "overbought": 70, "oversold": 30}}
        ]
    },
    {
        "paneIndex": 1,
        "symbol": "ETHUSDT",
        "interval": "4h",
        "chartType": "candles",
        "scaleMode": "normal",
        "showVolume": True,
        "showVpvr": True,
        "showOrderbookWalls": False,
        "showTradeLines": True,
        "indicators": [
            {"id": "ema_20", "type": "EMA", "overlay": True, "enabled": True, "params": {"length": 20, "color": "#3b82f6", "width": 1.8}},
            {"id": "ema_50", "type": "EMA", "overlay": True, "enabled": True, "params": {"length": 50, "color": "#f59e0b", "width": 1.8}},
            {"id": "rsi_14", "type": "RSI", "overlay": False, "enabled": True, "params": {"length": 14, "color": "#10b981", "overbought": 70, "oversold": 30}}
        ]
    },
    {
        "paneIndex": 2,
        "symbol": "SOLUSDT",
        "interval": "15m",
        "chartType": "candles",
        "scaleMode": "normal",
        "showVolume": True,
        "showVpvr": False,
        "showOrderbookWalls": False,
        "showTradeLines": True,
        "indicators": [
            {"id": "bb_20", "type": "BB", "overlay": True, "enabled": True, "params": {"length": 20, "mult": 2.0, "color": "#06b6d4"}}
        ]
    },
    {
        "paneIndex": 3,
        "symbol": "BTCUSDT",
        "interval": "1d",
        "chartType": "heikin",
        "scaleMode": "log",
        "showVolume": True,
        "showVpvr": True,
        "showOrderbookWalls": False,
        "showTradeLines": True,
        "indicators": [
            {"id": "supertrend_1", "type": "SUPERTREND", "overlay": True, "enabled": True, "params": {"atrPeriod": 10, "factor": 3.0}}
        ]
    }
]

DEFAULT_WATCHLIST = [
    ("BTCUSDT", "Bitcoin / USDT", "CRYPTO", "BINANCE", 1),
    ("ETHUSDT", "Ethereum / USDT", "CRYPTO", "BINANCE", 2),
    ("SOLUSDT", "Solana / USDT", "CRYPTO", "BINANCE", 3),
    ("BNBUSDT", "BNB / USDT", "CRYPTO", "BINANCE", 4),
    ("XRPUSDT", "XRP / USDT", "CRYPTO", "BINANCE", 5),
    ("DOGEUSDT", "Dogecoin / USDT", "CRYPTO", "BINANCE", 6),
    ("ADAUSDT", "Cardano / USDT", "CRYPTO", "BINANCE", 7),
    ("AVAXUSDT", "Avalanche / USDT", "CRYPTO", "BINANCE", 8),
    ("LINKUSDT", "Chainlink / USDT", "CRYPTO", "BINANCE", 9),
    ("SUIUSDT", "Sui / USDT", "CRYPTO", "BINANCE", 10),
    ("SPY", "S&P 500 ETF", "STOCKS", "YAHOO", 11),
    ("QQQ", "Nasdaq 100 ETF", "STOCKS", "YAHOO", 12),
    ("NVDA", "NVIDIA Corp", "STOCKS", "YAHOO", 13),
    ("AAPL", "Apple Inc", "STOCKS", "YAHOO", 14),
    ("TSLA", "Tesla Inc", "STOCKS", "YAHOO", 15),
    ("MSFT", "Microsoft Corp", "STOCKS", "YAHOO", 16),
    ("EURUSD=X", "EUR / USD", "FOREX", "YAHOO", 17),
    ("GBPUSD=X", "GBP / USD", "FOREX", "YAHOO", 18),
    ("USDJPY=X", "USD / JPY", "FOREX", "YAHOO", 19),
    ("GC=F", "Gold Futures", "COMMODITIES", "YAHOO", 20),
    ("CL=F", "Crude Oil WTI", "COMMODITIES", "YAHOO", 21)
]

DEFAULT_SCRIPTS = [
    {
        "name": "EMA Crossover + Buy/Sell Signals",
        "overlay": 1,
        "enabled": 0,
        "params": {"fastLen": 9, "slowLen": 21},
        "code": (
            "// სწრაფი და ნელი EMA-ების გადაკვეთა სიგნალებით\n"
            "const fast = ema(close, params.fastLen || 9);\n"
            "const slow = ema(close, params.slowLen || 21);\n\n"
            "plot(fast, { name: 'Fast EMA', color: '#00f5d4', width: 2 });\n"
            "plot(slow, { name: 'Slow EMA', color: '#f7931a', width: 2 });\n\n"
            "const buySig = crossover(fast, slow);\n"
            "const sellSig = crossunder(fast, slow);\n\n"
            "plotShape(buySig, { location: 'belowbar', color: '#10b981', text: 'BUY', shape: 'triangleup' });\n"
            "plotShape(sellSig, { location: 'abovebar', color: '#ef4444', text: 'SELL', shape: 'triangledown' });\n"
        )
    },
    {
        "name": "Keltner Volatility Channel (ATR)",
        "overlay": 1,
        "enabled": 0,
        "params": {"length": 20, "mult": 2.0},
        "code": (
            "// Keltner-ის არხი EMA და ATR-ზე დაყრდნობით\n"
            "const basis = ema(close, params.length || 20);\n"
            "const rangeAtr = atr(params.length || 20);\n"
            "const mult = params.mult || 2.0;\n\n"
            "const upper = basis.map((v, i) => v !== null && rangeAtr[i] !== null ? v + rangeAtr[i] * mult : null);\n"
            "const lower = basis.map((v, i) => v !== null && rangeAtr[i] !== null ? v - rangeAtr[i] * mult : null);\n\n"
            "plot(basis, { name: 'KC Basis', color: '#3b82f6', width: 1.5 });\n"
            "plotBand(upper, lower, { name: 'KC Band', color: '#3b82f6', fill: 'rgba(59, 130, 246, 0.08)' });\n"
        )
    },
    {
        "name": "Custom Momentum Oscillator",
        "overlay": 0,
        "enabled": 0,
        "params": {"rsiLen": 14, "emaLen": 9},
        "code": (
            "// RSI + დაგლუვებული სიგნალის ხაზი ცალკე ქვე-პანელში\n"
            "const r = rsi(close, params.rsiLen || 14);\n"
            "const sig = ema(r, params.emaLen || 9);\n\n"
            "hline(70, { color: '#ef4444', dashed: true, label: 'OB 70' });\n"
            "hline(50, { color: '#475569', dashed: true, label: 'Mid 50' });\n"
            "hline(30, { color: '#10b981', dashed: true, label: 'OS 30' });\n\n"
            "plot(r, { name: 'RSI', color: '#a855f7', width: 2 });\n"
            "plot(sig, { name: 'Signal EMA', color: '#f59e0b', width: 1.5 });\n"
        )
    }
]


def init_db(db_path: str = None) -> None:
    conn = get_db_connection(db_path)
    try:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS workspaces (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT UNIQUE NOT NULL,
                is_active INTEGER DEFAULT 0,
                layout TEXT DEFAULT '1x1',
                sync_crosshair INTEGER DEFAULT 1,
                sync_symbol INTEGER DEFAULT 0,
                sync_timeframe INTEGER DEFAULT 0,
                theme_json TEXT NOT NULL,
                panes_json TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS drawings (
                id TEXT PRIMARY KEY,
                symbol TEXT NOT NULL,
                interval TEXT DEFAULT 'ALL',
                pane_index INTEGER DEFAULT 0,
                tool_type TEXT NOT NULL,
                points_json TEXT NOT NULL,
                style_json TEXT NOT NULL,
                created_at TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_drawings_symbol ON drawings(symbol);

            CREATE TABLE IF NOT EXISTS custom_scripts (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT UNIQUE NOT NULL,
                overlay INTEGER DEFAULT 1,
                code TEXT NOT NULL,
                params_json TEXT DEFAULT '{}',
                enabled INTEGER DEFAULT 0,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS paper_trades (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                symbol TEXT NOT NULL,
                side TEXT NOT NULL,
                order_type TEXT DEFAULT 'MARKET',
                status TEXT DEFAULT 'OPEN',
                entry_price REAL NOT NULL,
                sl_price REAL,
                tp_price REAL,
                size_usd REAL NOT NULL,
                qty REAL NOT NULL,
                exit_price REAL,
                realized_pnl REAL DEFAULT 0.0,
                exit_reason TEXT,
                notes TEXT DEFAULT '',
                opened_at TEXT NOT NULL,
                closed_at TEXT
            );

            CREATE TABLE IF NOT EXISTS alerts (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                symbol TEXT NOT NULL,
                condition TEXT NOT NULL,
                target_price REAL NOT NULL,
                message TEXT DEFAULT '',
                active INTEGER DEFAULT 1,
                triggered INTEGER DEFAULT 0,
                triggered_at TEXT,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS watchlist (
                symbol TEXT PRIMARY KEY,
                display_name TEXT NOT NULL,
                category TEXT NOT NULL,
                source TEXT NOT NULL,
                sort_order INTEGER DEFAULT 0
            );

            CREATE TABLE IF NOT EXISTS custom_datasets (
                symbol TEXT NOT NULL,
                interval TEXT NOT NULL,
                display_name TEXT DEFAULT '',
                candles_json TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                PRIMARY KEY (symbol, interval)
            );
            """
        )

        now = utc_now_iso()

        # Seed default workspace if empty
        ws_count = conn.execute("SELECT COUNT(*) FROM workspaces").fetchone()[0]
        if ws_count == 0:
            conn.execute(
                """
                INSERT INTO workspaces (
                    name, is_active, layout, sync_crosshair, sync_symbol,
                    sync_timeframe, theme_json, panes_json, updated_at
                ) VALUES (?, 1, '1x1', 1, 0, 0, ?, ?, ?)
                """,
                ("Default Pro Workspace", json.dumps(DEFAULT_THEME), json.dumps(DEFAULT_PANES), now)
            )
            conn.execute(
                """
                INSERT INTO workspaces (
                    name, is_active, layout, sync_crosshair, sync_symbol,
                    sync_timeframe, theme_json, panes_json, updated_at
                ) VALUES (?, 0, '2x2', 1, 1, 0, ?, ?, ?)
                """,
                ("Multi-Timeframe Quad (2x2)", json.dumps(DEFAULT_THEME), json.dumps(DEFAULT_PANES), now)
            )

        # Seed watchlist if empty
        wl_count = conn.execute("SELECT COUNT(*) FROM watchlist").fetchone()[0]
        if wl_count == 0:
            conn.executemany(
                """
                INSERT OR IGNORE INTO watchlist (symbol, display_name, category, source, sort_order)
                VALUES (?, ?, ?, ?, ?)
                """,
                DEFAULT_WATCHLIST
            )

        # Seed starter custom scripts if empty
        sc_count = conn.execute("SELECT COUNT(*) FROM custom_scripts").fetchone()[0]
        if sc_count == 0:
            for sc in DEFAULT_SCRIPTS:
                conn.execute(
                    """
                    INSERT OR IGNORE INTO custom_scripts (name, overlay, code, params_json, enabled, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?)
                    """,
                    (sc["name"], sc["overlay"], sc["code"], json.dumps(sc["params"]), sc["enabled"], now)
                )

        # Check and migrate default workspace if using legacy 1h/ema defaults
        default_ws = conn.execute("SELECT id, panes_json FROM workspaces WHERE name = 'Default Pro Workspace'").fetchone()
        if default_ws:
            try:
                pj = json.loads(default_ws["panes_json"] or "[]")
                if pj and (pj[0].get("interval") == "1h" or not any(ind.get("type") == "GAUSSIAN" for ind in pj[0].get("indicators", []))):
                    conn.execute("UPDATE workspaces SET panes_json = ?, updated_at = ? WHERE id = ?", (json.dumps(DEFAULT_PANES), now, default_ws["id"]))
            except Exception:
                pass

        conn.commit()
    finally:
        conn.close()


# --- Workspaces CRUD ---

def get_workspaces(db_path: str = None) -> list:
    conn = get_db_connection(db_path)
    try:
        rows = conn.execute("SELECT * FROM workspaces ORDER BY is_active DESC, id ASC").fetchall()
        result = []
        for r in rows:
            result.append({
                "id": r["id"],
                "name": r["name"],
                "isActive": bool(r["is_active"]),
                "layout": r["layout"],
                "syncCrosshair": bool(r["sync_crosshair"]),
                "syncSymbol": bool(r["sync_symbol"]),
                "syncTimeframe": bool(r["sync_timeframe"]),
                "theme": json.loads(r["theme_json"] or "{}"),
                "panes": json.loads(r["panes_json"] or "[]"),
                "updatedAt": r["updated_at"]
            })
        return result
    finally:
        conn.close()


def save_workspace(payload: dict, db_path: str = None) -> dict:
    conn = get_db_connection(db_path)
    try:
        now = utc_now_iso()
        req_id = payload.get("id")
        name = (payload.get("name") or "Default Pro Workspace").strip()
        layout = payload.get("layout") or "1x1"
        sync_crosshair = 1 if payload.get("syncCrosshair", True) else 0
        sync_symbol = 1 if payload.get("syncSymbol", False) else 0
        sync_timeframe = 1 if payload.get("syncTimeframe", False) else 0
        theme_json = json.dumps(payload.get("theme") or DEFAULT_THEME)
        panes_json = json.dumps(payload.get("panes") or DEFAULT_PANES)
        set_active = 1 if payload.get("isActive", True) else 0

        if set_active:
            conn.execute("UPDATE workspaces SET is_active = 0")

        existing = None
        if req_id:
            existing = conn.execute("SELECT id FROM workspaces WHERE id = ?", (int(req_id),)).fetchone()
        if not existing:
            existing = conn.execute("SELECT id FROM workspaces WHERE name = ?", (name,)).fetchone()

        if existing:
            conn.execute(
                """
                UPDATE workspaces
                SET name = ?, is_active = ?, layout = ?, sync_crosshair = ?, sync_symbol = ?,
                    sync_timeframe = ?, theme_json = ?, panes_json = ?, updated_at = ?
                WHERE id = ?
                """,
                (name, set_active, layout, sync_crosshair, sync_symbol, sync_timeframe,
                 theme_json, panes_json, now, existing["id"])
            )
            ws_id = existing["id"]
        else:
            cur = conn.execute(
                """
                INSERT INTO workspaces (
                    name, is_active, layout, sync_crosshair, sync_symbol,
                    sync_timeframe, theme_json, panes_json, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (name, set_active, layout, sync_crosshair, sync_symbol,
                 sync_timeframe, theme_json, panes_json, now)
            )
            ws_id = cur.lastrowid

        conn.commit()
        return {"id": ws_id, "name": name, "updatedAt": now}
    finally:
        conn.close()


def delete_workspace(ws_id: int, db_path: str = None) -> bool:
    conn = get_db_connection(db_path)
    try:
        cur = conn.execute("DELETE FROM workspaces WHERE id = ?", (ws_id,))
        deleted = cur.rowcount > 0
        rem = conn.execute("SELECT id, is_active FROM workspaces ORDER BY id ASC").fetchall()
        if not rem:
            now = utc_now_iso()
            conn.execute(
                """
                INSERT INTO workspaces (
                    name, is_active, layout, sync_crosshair, sync_symbol,
                    sync_timeframe, theme_json, panes_json, updated_at
                ) VALUES (?, 1, '1x1', 1, 0, 0, ?, ?, ?)
                """,
                ("Default Pro Workspace", json.dumps(DEFAULT_THEME), json.dumps(DEFAULT_PANES), now)
            )
        elif not any(r["is_active"] for r in rem):
            conn.execute("UPDATE workspaces SET is_active = 1 WHERE id = ?", (rem[0]["id"],))
        conn.commit()
        return deleted
    finally:
        conn.close()


def activate_workspace(ws_id: int, db_path: str = None) -> bool:
    conn = get_db_connection(db_path)
    try:
        conn.execute("UPDATE workspaces SET is_active = 0")
        cur = conn.execute("UPDATE workspaces SET is_active = 1 WHERE id = ?", (ws_id,))
        conn.commit()
        return cur.rowcount > 0
    finally:
        conn.close()


# --- Drawings CRUD ---

def get_drawings(symbol: str = None, db_path: str = None) -> list:
    conn = get_db_connection(db_path)
    try:
        if symbol:
            rows = conn.execute(
                "SELECT * FROM drawings WHERE symbol = ? ORDER BY created_at ASC",
                (symbol.upper(),)
            ).fetchall()
        else:
            rows = conn.execute("SELECT * FROM drawings ORDER BY created_at ASC").fetchall()

        return [
            {
                "id": r["id"],
                "symbol": r["symbol"],
                "interval": r["interval"],
                "paneIndex": r["pane_index"],
                "toolType": r["tool_type"],
                "points": json.loads(r["points_json"] or "[]"),
                "style": json.loads(r["style_json"] or "{}"),
                "createdAt": r["created_at"]
            }
            for r in rows
        ]
    finally:
        conn.close()


def save_drawing(drawing: dict, db_path: str = None) -> dict:
    conn = get_db_connection(db_path)
    try:
        now = utc_now_iso()
        d_id = str(drawing.get("id") or f"drw_{int(datetime.now().timestamp() * 1000)}")
        symbol = (drawing.get("symbol") or "BTCUSDT").upper()
        interval = drawing.get("interval") or "ALL"
        pane_index = int(drawing.get("paneIndex") or 0)
        tool_type = drawing.get("toolType") or "trendline"
        points_json = json.dumps(drawing.get("points") or [])
        style_json = json.dumps(drawing.get("style") or {})

        conn.execute(
            """
            INSERT INTO drawings (id, symbol, interval, pane_index, tool_type, points_json, style_json, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
                symbol = excluded.symbol,
                interval = excluded.interval,
                pane_index = excluded.pane_index,
                tool_type = excluded.tool_type,
                points_json = excluded.points_json,
                style_json = excluded.style_json
            """,
            (d_id, symbol, interval, pane_index, tool_type, points_json, style_json, now)
        )
        conn.commit()
        return {"id": d_id, "symbol": symbol}
    finally:
        conn.close()


def delete_drawing(drawing_id: str = None, symbol: str = None, db_path: str = None) -> int:
    conn = get_db_connection(db_path)
    try:
        if drawing_id:
            cur = conn.execute("DELETE FROM drawings WHERE id = ?", (drawing_id,))
        elif symbol:
            cur = conn.execute("DELETE FROM drawings WHERE symbol = ?", (symbol.upper(),))
        else:
            cur = conn.execute("DELETE FROM drawings")
        conn.commit()
        return cur.rowcount
    finally:
        conn.close()


# --- Custom Scripts CRUD ---

def get_custom_scripts(db_path: str = None) -> list:
    conn = get_db_connection(db_path)
    try:
        rows = conn.execute("SELECT * FROM custom_scripts ORDER BY id ASC").fetchall()
        return [
            {
                "id": r["id"],
                "name": r["name"],
                "overlay": bool(r["overlay"]),
                "code": r["code"],
                "params": json.loads(r["params_json"] or "{}"),
                "enabled": bool(r["enabled"]),
                "updatedAt": r["updated_at"]
            }
            for r in rows
        ]
    finally:
        conn.close()


def save_custom_script(payload: dict, db_path: str = None) -> dict:
    conn = get_db_connection(db_path)
    try:
        now = utc_now_iso()
        script_id = payload.get("id")
        name = (payload.get("name") or "Custom Indicator").strip()
        overlay = 1 if payload.get("overlay", True) else 0
        code = payload.get("code") or ""
        params_json = json.dumps(payload.get("params") or {})
        enabled = 1 if payload.get("enabled", False) else 0

        if script_id:
            conn.execute(
                """
                UPDATE custom_scripts
                SET name = ?, overlay = ?, code = ?, params_json = ?, enabled = ?, updated_at = ?
                WHERE id = ?
                """,
                (name, overlay, code, params_json, enabled, now, int(script_id))
            )
            out_id = int(script_id)
        else:
            existing = conn.execute("SELECT id FROM custom_scripts WHERE name = ?", (name,)).fetchone()
            if existing:
                conn.execute(
                    """
                    UPDATE custom_scripts
                    SET overlay = ?, code = ?, params_json = ?, enabled = ?, updated_at = ?
                    WHERE id = ?
                    """,
                    (overlay, code, params_json, enabled, now, existing["id"])
                )
                out_id = existing["id"]
            else:
                cur = conn.execute(
                    """
                    INSERT INTO custom_scripts (name, overlay, code, params_json, enabled, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?)
                    """,
                    (name, overlay, code, params_json, enabled, now)
                )
                out_id = cur.lastrowid

        conn.commit()
        return {"id": out_id, "name": name, "updatedAt": now}
    finally:
        conn.close()


def delete_custom_script(script_id: int, db_path: str = None) -> bool:
    conn = get_db_connection(db_path)
    try:
        cur = conn.execute("DELETE FROM custom_scripts WHERE id = ?", (int(script_id),))
        conn.commit()
        return cur.rowcount > 0
    finally:
        conn.close()


# --- Paper Trades CRUD ---

def get_paper_trades(symbol: str = None, status: str = None, db_path: str = None) -> list:
    conn = get_db_connection(db_path)
    try:
        query = "SELECT * FROM paper_trades WHERE 1=1"
        params = []
        if symbol:
            query += " AND symbol = ?"
            params.append(symbol.upper())
        if status:
            query += " AND status = ?"
            params.append(status.upper())
        query += " ORDER BY id DESC"
        rows = conn.execute(query, params).fetchall()
        return [dict(r) for r in rows]
    finally:
        conn.close()


def open_paper_trade(payload: dict, db_path: str = None) -> dict:
    conn = get_db_connection(db_path)
    try:
        now = utc_now_iso()
        symbol = (payload.get("symbol") or "BTCUSDT").upper().strip()
        raw_side = str(payload.get("side") or "LONG").upper().strip()
        if raw_side in ("BUY", "LONG"):
            side = "LONG"
        elif raw_side in ("SELL", "SHORT"):
            side = "SHORT"
        else:
            raise ValueError(f"Invalid side: '{raw_side}'. Must be LONG or SHORT")
            
        order_type = str(payload.get("orderType") or payload.get("order_type") or "MARKET").upper().strip()
        if order_type not in ("MARKET", "LIMIT", "STOP", "STOP_LIMIT"):
            order_type = "MARKET"

        try:
            entry_price = float(payload.get("entryPrice") or payload.get("entry_price") or 0.0)
        except (ValueError, TypeError):
            raise ValueError("entryPrice must be a valid number > 0")

        if not math.isfinite(entry_price) or entry_price <= 0:
            raise ValueError("entryPrice must be a finite positive number > 0")

        raw_size_usd = payload.get("sizeUsd") if "sizeUsd" in payload else payload.get("size_usd")
        raw_qty = payload.get("qty")
        
        size_usd = 0.0
        if raw_size_usd is not None:
            try:
                size_usd = float(raw_size_usd)
            except (ValueError, TypeError):
                raise ValueError("sizeUsd must be a valid number")
            if not math.isfinite(size_usd) or size_usd <= 0:
                raise ValueError("sizeUsd must be a finite positive number > 0")

        qty = 0.0
        if raw_qty is not None:
            try:
                qty = float(raw_qty)
            except (ValueError, TypeError):
                raise ValueError("qty must be a valid number")
            if not math.isfinite(qty) or qty <= 0:
                raise ValueError("qty must be a finite positive number > 0")
        
        if qty <= 0:
            qty = (size_usd / entry_price) if size_usd > 0 else 1.0
        if size_usd <= 0:
            size_usd = qty * entry_price

        raw_sl = payload.get("slPrice") if "slPrice" in payload else payload.get("sl_price")
        raw_tp = payload.get("tpPrice") if "tpPrice" in payload else payload.get("tp_price")
        
        sl_price = None
        if raw_sl not in (None, "", 0, "0"):
            try:
                sl_price = float(raw_sl)
            except (ValueError, TypeError):
                raise ValueError("slPrice must be a valid number")
            if not math.isfinite(sl_price) or sl_price <= 0:
                raise ValueError("slPrice must be a positive finite number")

        tp_price = None
        if raw_tp not in (None, "", 0, "0"):
            try:
                tp_price = float(raw_tp)
            except (ValueError, TypeError):
                raise ValueError("tpPrice must be a valid number")
            if not math.isfinite(tp_price) or tp_price <= 0:
                raise ValueError("tpPrice must be a positive finite number")

        # Validate initial SL / TP relative to entry price
        if sl_price is not None:
            if side == "LONG" and sl_price > entry_price:
                raise ValueError(f"Initial slPrice ({sl_price}) cannot be greater than entryPrice ({entry_price}) for LONG")
            if side == "SHORT" and sl_price < entry_price:
                raise ValueError(f"Initial slPrice ({sl_price}) cannot be less than entryPrice ({entry_price}) for SHORT")

        if tp_price is not None:
            if side == "LONG" and tp_price < entry_price:
                raise ValueError(f"Initial tpPrice ({tp_price}) cannot be less than entryPrice ({entry_price}) for LONG")
            if side == "SHORT" and tp_price > entry_price:
                raise ValueError(f"Initial tpPrice ({tp_price}) cannot be greater than entryPrice ({entry_price}) for SHORT")

        notes = str(payload.get("notes") or "")

        # Limit orders start as PENDING unless status explicitly provided
        status = payload.get("status") or ("PENDING" if order_type == "LIMIT" else "OPEN")
        if status not in ("OPEN", "PENDING", "CLOSED", "CANCELLED"):
            status = "OPEN"

        cur = conn.execute(
            """
            INSERT INTO paper_trades (
                symbol, side, order_type, status, entry_price, sl_price,
                tp_price, size_usd, qty, notes, opened_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (symbol, side, order_type, status, entry_price, sl_price, tp_price, size_usd, qty, notes, now)
        )
        conn.commit()
        return {
            "id": cur.lastrowid,
            "symbol": symbol,
            "side": side,
            "order_type": order_type,
            "status": status,
            "entry_price": entry_price,
            "size_usd": size_usd,
            "qty": qty,
            "sl_price": sl_price,
            "tp_price": tp_price
        }
    finally:
        conn.close()


def activate_pending_trade(trade_id: int, fill_price: float = None, db_path: str = None) -> bool:
    conn = get_db_connection(db_path)
    try:
        row = conn.execute("SELECT * FROM paper_trades WHERE id = ?", (int(trade_id),)).fetchone()
        if not row:
            return False
        now = utc_now_iso()
        if fill_price and float(fill_price) > 0:
            new_entry = float(fill_price)
            new_qty = float(row["size_usd"]) / new_entry
            cur = conn.execute(
                """
                UPDATE paper_trades
                SET status = 'OPEN', entry_price = ?, qty = ?, opened_at = ?
                WHERE id = ?
                """,
                (new_entry, new_qty, now, int(trade_id))
            )
        else:
            cur = conn.execute(
                "UPDATE paper_trades SET status = 'OPEN', opened_at = ? WHERE id = ?",
                (now, int(trade_id))
            )
        conn.commit()
        return cur.rowcount > 0
    finally:
        conn.close()


def delete_paper_trade(trade_id: int, db_path: str = None) -> bool:
    conn = get_db_connection(db_path)
    try:
        cur = conn.execute("DELETE FROM paper_trades WHERE id = ?", (int(trade_id),))
        conn.commit()
        return cur.rowcount > 0
    finally:
        conn.close()


def update_paper_trade_levels(trade_id: int, entry_price: float = None, sl_price: float = None,
                              tp_price: float = None, db_path: str = None) -> bool:
    conn = get_db_connection(db_path)
    try:
        row = conn.execute("SELECT * FROM paper_trades WHERE id = ?", (int(trade_id),)).fetchone()
        if not row:
            return False

        if entry_price is not None:
            new_entry = float(entry_price)
            if not math.isfinite(new_entry) or new_entry <= 0:
                raise ValueError("entryPrice must be a finite positive number > 0")
        else:
            new_entry = float(row["entry_price"])

        new_qty = row["size_usd"] / new_entry if new_entry > 0 else row["qty"]

        if sl_price is not None:
            new_sl = float(sl_price) if sl_price not in (None, "", 0, "0") else None
            if new_sl is not None and (not math.isfinite(new_sl) or new_sl <= 0):
                raise ValueError("slPrice must be a finite positive number")
        else:
            new_sl = row["sl_price"]

        if tp_price is not None:
            new_tp = float(tp_price) if tp_price not in (None, "", 0, "0") else None
            if new_tp is not None and (not math.isfinite(new_tp) or new_tp <= 0):
                raise ValueError("tpPrice must be a finite positive number")
        else:
            new_tp = row["tp_price"]

        side = row["side"]

        conn.execute(
            """
            UPDATE paper_trades
            SET entry_price = ?, qty = ?, sl_price = ?, tp_price = ?
            WHERE id = ?
            """,
            (new_entry, new_qty, new_sl, new_tp, int(trade_id))
        )
        conn.commit()
        return True
    finally:
        conn.close()


def close_paper_trade(trade_id: int, exit_price: float, reason: str = "Manual Close", db_path: str = None) -> dict:
    conn = get_db_connection(db_path)
    try:
        row = conn.execute("SELECT * FROM paper_trades WHERE id = ?", (int(trade_id),)).fetchone()
        if not row:
            raise ValueError(f"Trade #{trade_id} not found")
        if row["status"] != "OPEN":
            return {
                "id": int(trade_id),
                "realized_pnl": row["realized_pnl"],
                "exit_price": row["exit_price"],
                "status": row["status"],
                "already_closed": True
            }

        try:
            exit_p = float(exit_price)
        except (ValueError, TypeError):
            raise ValueError("exitPrice must be a valid number")
        if not math.isfinite(exit_p) or exit_p <= 0:
            raise ValueError("exitPrice must be a finite positive number > 0")

        entry = float(row["entry_price"])
        qty = float(row["qty"])
        side = row["side"]
        if side in ("LONG", "BUY"):
            pnl = (exit_p - entry) * qty
        else:
            pnl = (entry - exit_p) * qty

        now = utc_now_iso()
        cur = conn.execute(
            """
            UPDATE paper_trades
            SET status = 'CLOSED', exit_price = ?, realized_pnl = ?, exit_reason = ?, closed_at = ?
            WHERE id = ? AND status = 'OPEN'
            """,
            (exit_p, round(pnl, 2), reason, now, int(trade_id))
        )
        conn.commit()
        if cur.rowcount == 0:
            refetched = conn.execute("SELECT * FROM paper_trades WHERE id = ?", (int(trade_id),)).fetchone()
            return {
                "id": int(trade_id),
                "realized_pnl": refetched["realized_pnl"],
                "exit_price": refetched["exit_price"],
                "status": refetched["status"],
                "already_closed": True
            }
        return {"id": int(trade_id), "realized_pnl": round(pnl, 2), "exit_price": exit_p, "status": "CLOSED"}
    finally:
        conn.close()


# --- Alerts CRUD ---

def get_alerts(symbol: str = None, db_path: str = None) -> list:
    conn = get_db_connection(db_path)
    try:
        if symbol:
            rows = conn.execute("SELECT * FROM alerts WHERE symbol = ? ORDER BY id DESC", (symbol.upper(),)).fetchall()
        else:
            rows = conn.execute("SELECT * FROM alerts ORDER BY id DESC").fetchall()
        return [dict(r) for r in rows]
    finally:
        conn.close()


def add_alert(payload: dict, db_path: str = None) -> dict:
    conn = get_db_connection(db_path)
    try:
        now = utc_now_iso()
        symbol = (payload.get("symbol") or "BTCUSDT").upper()
        condition = (payload.get("condition") or "CROSS_ABOVE").upper()
        target_price = float(payload.get("targetPrice") or 0.0)
        message = payload.get("message") or f"{symbol} {condition} {target_price}"
        cur = conn.execute(
            """
            INSERT INTO alerts (symbol, condition, target_price, message, active, triggered, created_at)
            VALUES (?, ?, ?, ?, 1, 0, ?)
            """,
            (symbol, condition, target_price, message, now)
        )
        conn.commit()
        return {"id": cur.lastrowid, "symbol": symbol, "target_price": target_price}
    finally:
        conn.close()


def mark_alert_triggered(alert_id: int, db_path: str = None) -> bool:
    conn = get_db_connection(db_path)
    try:
        now = utc_now_iso()
        cur = conn.execute(
            "UPDATE alerts SET triggered = 1, active = 0, triggered_at = ? WHERE id = ?",
            (now, int(alert_id))
        )
        conn.commit()
        return cur.rowcount > 0
    finally:
        conn.close()


def delete_alert(alert_id: int, db_path: str = None) -> bool:
    conn = get_db_connection(db_path)
    try:
        cur = conn.execute("DELETE FROM alerts WHERE id = ?", (int(alert_id),))
        conn.commit()
        return cur.rowcount > 0
    finally:
        conn.close()


# --- Watchlist & Custom Datasets ---

def get_watchlist(db_path: str = None) -> list:
    conn = get_db_connection(db_path)
    try:
        rows = conn.execute("SELECT * FROM watchlist ORDER BY sort_order ASC, symbol ASC").fetchall()
        return [dict(r) for r in rows]
    finally:
        conn.close()


def add_watchlist_symbol(symbol: str, display_name: str = None, category: str = "CRYPTO",
                         source: str = "BINANCE", db_path: str = None) -> dict:
    conn = get_db_connection(db_path)
    try:
        sym = symbol.strip().upper()
        disp = (display_name or sym).strip()
        conn.execute(
            """
            INSERT INTO watchlist (symbol, display_name, category, source, sort_order)
            VALUES (?, ?, ?, ?, 99)
            ON CONFLICT(symbol) DO UPDATE SET
                display_name = excluded.display_name,
                category = excluded.category,
                source = excluded.source
            """,
            (sym, disp, category.upper(), source.upper())
        )
        conn.commit()
        return {"symbol": sym, "display_name": disp, "category": category.upper(), "source": source.upper()}
    finally:
        conn.close()


def remove_watchlist_symbol(symbol: str, db_path: str = None) -> bool:
    conn = get_db_connection(db_path)
    try:
        cur = conn.execute("DELETE FROM watchlist WHERE symbol = ?", (symbol.strip().upper(),))
        conn.commit()
        return cur.rowcount > 0
    finally:
        conn.close()


def save_custom_dataset(symbol: str, interval: str, candles: list, display_name: str = "", db_path: str = None) -> dict:
    conn = get_db_connection(db_path)
    try:
        now = utc_now_iso()
        sym = symbol.strip().upper()
        tf = interval.strip() or "1d"
        conn.execute(
            """
            INSERT INTO custom_datasets (symbol, interval, display_name, candles_json, updated_at)
            VALUES (?, ?, ?, ?, ?)
            ON CONFLICT(symbol, interval) DO UPDATE SET
                display_name = excluded.display_name,
                candles_json = excluded.candles_json,
                updated_at = excluded.updated_at
            """,
            (sym, tf, display_name or sym, json.dumps(candles), now)
        )
        conn.execute(
            """
            INSERT INTO watchlist (symbol, display_name, category, source, sort_order)
            VALUES (?, ?, 'CUSTOM', 'CUSTOM', 50)
            ON CONFLICT(symbol) DO UPDATE SET
                display_name = excluded.display_name,
                category = 'CUSTOM',
                source = 'CUSTOM'
            """,
            (sym, display_name or f"{sym} (Custom)")
        )
        conn.commit()
        return {"symbol": sym, "interval": tf, "count": len(candles)}
    finally:
        conn.close()


def get_custom_dataset(symbol: str, interval: str = None, db_path: str = None) -> list:
    conn = get_db_connection(db_path)
    try:
        sym = symbol.strip().upper()
        if interval:
            row = conn.execute(
                "SELECT candles_json FROM custom_datasets WHERE symbol = ? AND interval = ?",
                (sym, interval)
            ).fetchone()
            if row:
                return json.loads(row["candles_json"])
        row = conn.execute(
            "SELECT candles_json FROM custom_datasets WHERE symbol = ? ORDER BY updated_at DESC LIMIT 1",
            (sym,)
        ).fetchone()
        return json.loads(row["candles_json"]) if row else []
    finally:
        conn.close()
