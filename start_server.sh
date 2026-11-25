#!/usr/bin/env bash
# OmniChart Studio - 1-Click Server Launcher
# 100% Private, Local, Zero Registration TradingView Analogue
# Runs on http://127.0.0.1:8788

set -euo pipefail
SOURCE="${BASH_SOURCE[0]}"
while [ -L "$SOURCE" ]; do
  DIR="$(cd -P "$(dirname "$SOURCE")" && pwd)"
  SOURCE="$(readlink "$SOURCE")"
  [[ "$SOURCE" != /* ]] && SOURCE="$DIR/$SOURCE"
done
DIR="$(cd -P "$(dirname "$SOURCE")" && pwd)"
cd "$DIR"

echo "=========================================================="
echo "⚡ Starting OmniChart Studio (TradingView Local Analogue)"
echo "📍 URL: http://127.0.0.1:${OMNICHART_PORT:-8788}"
echo "💾 SQLite DB: ${OMNICHART_DB_PATH:-data/tradingview_studio.db}"
echo "🔒 100% Private, Local & Zero-Auth"
echo "=========================================================="

exec python3 backend/server.py "$@"
