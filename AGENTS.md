# 🤖 Hermes Agent & Autonomous Coding Agent Guide for OmniChart Studio

**OmniChart Studio** is an ultra-private, 100% local, high-performance TradingView Pro analogue built with Vanilla JavaScript, HTML5 Canvas, and a Python 3.12 stdlib multi-threaded backend.

As an agent (Hermes or any CLI/autonomous AI coding agent), you have **100% full-stack access and control** over the entire studio via:
1. **The `./omnichart` CLI tool** (`backend/cli.py`) for direct database and terminal execution.
2. **The Live Browser Command Bridge** (`/api/agent/command` & `/api/agent/state`), which allows you to command a user's open browser in real time.
3. **Venice.ai Integration** for private AI reasoning, multimodal vision, web-search, and automated chart drawing.

---

## ⚡ Quick CLI Cheat-Sheet (`./omnichart`)

The `./omnichart` runner requires **zero external packages** and works whether the backend server is running or offline (direct SQLite fallback).

### 1. Workspace & Live State Inspection
```bash
# Human-readable state (Active Workspace, Panes, Live Browser, Open Trades, Alerts)
./omnichart state

# JSON output for machine parsing
./omnichart state --json
```

### 2. Live Market Data & Technical Analysis
```bash
# Full technical confluence analysis (RSI, EMA 20/50/200, MACD, SuperTrend, Bloodbath & Tattoo Sentiment)
./omnichart market analyze BTCUSDT --tf 1h
./omnichart market analyze SOLUSDT --tf 15m --json

# Read latest OHLCV candles
./omnichart market klines BTCUSDT --tf 4h --limit 50

# Inspect Orderbook depth (Whale walls, Spread, Imbalance)
./omnichart market orderbook BTCUSDT --limit 25

# Stock fundamentals & Warren Buffett valuation / US Market Cap to GDP macro ratio
./omnichart market fundamentals AAPL
./omnichart market macro-buffett

# Prediction Markets (Polymarket & Kalshi, 0–100% odds)
./omnichart predictions list --limit 20
./omnichart predictions open POLY:<slug-or-id>

# MM Playbook #11 empirical statistical validator
./omnichart research mm-playbook --symbols BTCUSDT,ETHUSDT --tf 15m --years 3

# List real-time watchlist tickers & 24h performance
./omnichart market tickers
```

### 3. Live Browser Chart Manipulation
When the user has OmniChart Studio open in their browser (`http://127.0.0.1:8788`), your CLI commands update the live UI within **1.5 seconds**:
```bash
# Switch active chart symbol and timeframe
./omnichart chart switch SOLUSDT --tf 15m
./omnichart chart switch ETHUSDT --tf 1D --pane 0

# Change screen split layout (1x1 single, 1x2 vertical, 2x1 horizontal, 2x2 quad)
./omnichart chart layout 2x2
./omnichart chart layout 1x1

# Change candle style (candles, hollow, heikin, renko, linebreak, line, area)
./omnichart chart style heikin

# Toggle indicators on active pane
./omnichart chart indicator SENTIMENT_EXTREME --on
./omnichart chart indicator RSI --off
./omnichart chart indicator GAUSSIAN --on

# Draw S/R levels or setups directly onto the chart canvas
./omnichart chart draw horizontal --symbol BTCUSDT --price 94500 --label "Major Support" --color "#10b981"
./omnichart chart draw horizontal --symbol BTCUSDT --price 98200 --label "Target TP1" --color "#ef4444"

# Clear all drawings for a symbol
./omnichart chart clear-drawings --symbol BTCUSDT

# Open any bottom dock panel (script-studio, paper-trading, strategy-tester, market-screener, predictions, calendar, trading-journal, portfolio, ai-studio)
./omnichart chart tab ai-studio
./omnichart chart tab paper-trading

# Selective or full studio reset (requires explicit --yes)
./omnichart reset --categories drawings,alerts --yes
```

### 4. Paper Trading Terminal Automation
```bash
# View open positions or trade history
./omnichart trade list --status OPEN
./omnichart trade list --status CLOSED --json

# Open a new paper trade (MARKET, LIMIT, STOP, or STOP_LIMIT with optional SL and TP)
./omnichart trade open --symbol BTCUSDT --side BUY --size 1000 --order-type LIMIT --entry 80200 --sl 78500 --tp 84000
./omnichart trade open --symbol SOLUSDT --side SELL --size 500 --order-type MARKET

# Close an open trade by ID
./omnichart trade close --id 1 --exit-price 82500 --reason "Take Profit Hit"

# Update Stop Loss / Take Profit on active position
./omnichart trade update --id 1 --sl 79500 --tp 86000

# Add analytical trading journal notes
./omnichart trade journal --id 1 --tag Breakout --notes "Entered on 1h Bullish SuperTrend flip"
```

### 5. Smart Price Alerts
```bash
# List all active alerts
./omnichart alert list

# Add new alert (PRICE_CROSS, CROSS_ABOVE, CROSS_BELOW, RSI_ABOVE, RSI_BELOW, MM_LOCK_HIGH, MM_LOCK_LOW, etc., optional --tf and --repeat)
./omnichart alert add --symbol BTCUSDT --condition CROSS_ABOVE --price 85000 --tf 1h --repeat REPEAT --message "BTC 85k Breakout"

# Delete alert by ID
./omnichart alert delete --id 1
```

### 6. Venice.ai AI Studio Integration
```bash
# List available Venice models
./omnichart ai models

# Run AI technical analysis from terminal (with optional auto-drawing of S/R levels onto chart!)
export VENICE_API_KEY="vapi_..."
./omnichart ai analyze BTCUSDT --tf 1h --model gemini-3-8-flash --draw

# Trigger AI analysis directly inside the open browser UI
./omnichart ai analyze BTCUSDT --browser
```

---

## 🔒 Security & Architecture Rules for Agents
- **Local API Key Isolation**: Venice API keys reside **only** on the user's client machine (`__venice_local_api_key` in `localStorage` or `__venice_session_api_key` in `sessionStorage`). They are **never** included in cloud backups, GitHub Gist sync payloads, or committed repository files.
- **Cloud Sync Privacy Guard**: GitHub Gist Cloud Sync (`setupCloudSync`) filters secret-like storage keys (`SECRET_KEY_RE`), supports session-only GitHub PATs (`#sync-session-only` in `sessionStorage`), excludes `ocs.ai_chat_history` by default unless the user opts in via `#sync-include-ai-history`, performs `updated_at` conflict detection + `__sqliteBackup ↔ ocs.*` bidirectional sync, and preserves `ocs.sync_gist_id` on `404`.
- **Python stdlib only**: Any additions to `backend/` and `api/` must use standard Python 3.12 libraries. No third-party pip dependencies are required to start the local server (`./start_server.sh`) or run tests (`requirements.txt` lists `pywebpush==2.0.1` solely as an optional Vercel serverless Web Push dependency).
- **Worker-Sandboxed Script Execution**: Custom Pine/JS indicators in the browser execute via `IndicatorsEngine.runCustomScriptAsync` inside an isolated Blob Web Worker with a timeout; `IndicatorsEngine.runCustomScript` freezes candle inputs for synchronous/Node contexts.
- **Browser State Synchronization & Hotkeys**: Whenever a command is issued via `./omnichart chart ...`, the bridge persists state to SQLite *and* queues a command for the browser poller (`/api/agent/poll`, including immediate `visibilitychange` polls and `SET_CHART_TYPE` `VOLUME`/`all` support). Desktop UI supports collapsible right sidebar (`#btn-toggle-sidebar` / `Alt+B`) and non-conflicting `Alt+<key>` drawing shortcuts.
