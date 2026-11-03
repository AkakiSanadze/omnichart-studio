#!/usr/bin/env bash
# OmniChart Studio - 1-Click Server Launcher
# 100% Private, Local, Zero Registration TradingView Analogue
# Runs on http://127.0.0.1:8788

set -e
cd "$(dirname "$0")"

echo "=========================================================="
echo "⚡ Starting OmniChart Studio (TradingView Local Analogue)"
echo "📍 URL: http://127.0.0.1:8788"
echo "💾 SQLite DB: data/tradingview_studio.db"
echo "🔒 100% Private, Local & Zero-Auth"
echo "=========================================================="

python3 backend/server.py
