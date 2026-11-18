"""
OmniChart Studio (TradingView Personal Analogue) - Local SQLite Storage Engine
100% Private, Local, Zero-Registration Database for Workspaces, Drawings,
Custom Scripts, Paper Trades, Price Alerts, Watchlists, and Custom Datasets.
"""

import json
import math
import os
import sqlite3
import uuid
from datetime import datetime, timezone

_UNSET = object()

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA_DIR = os.path.join(BASE_DIR, "data")
DB_PATH = os.path.join(DATA_DIR, "tradingview_studio.db")


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def get_db_connection(db_path: str = None) -> sqlite3.Connection:
    target_path = db_path or os.environ.get("OMNICHART_DB_PATH") or DB_PATH
    os.makedirs(os.path.dirname(target_path), exist_ok=True)
    conn = sqlite3.connect(target_path, timeout=15.0)
    conn.row_factory = sqlite3.Row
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
    ("VVVUSDT", "Venice Token / USDT", "CRYPTO", "BYBIT", 2),
    ("DIEMUSDT", "Diem / USD", "CRYPTO", "COINGECKO", 3),
    ("ETHUSDT", "Ethereum / USDT", "CRYPTO", "BINANCE", 4),
    ("SOLUSDT", "Solana / USDT", "CRYPTO", "BINANCE", 5),
    ("BNBUSDT", "BNB / USDT", "CRYPTO", "BINANCE", 6),
    ("XRPUSDT", "XRP / USDT", "CRYPTO", "BINANCE", 7),
    ("DOGEUSDT", "Dogecoin / USDT", "CRYPTO", "BINANCE", 8),
    ("ADAUSDT", "Cardano / USDT", "CRYPTO", "BINANCE", 9),
    ("AVAXUSDT", "Avalanche / USDT", "CRYPTO", "BINANCE", 10),
    ("LINKUSDT", "Chainlink / USDT", "CRYPTO", "BINANCE", 11),
    ("SUIUSDT", "Sui / USDT", "CRYPTO", "BINANCE", 12),
    ("ATOMUSDT", "Cosmos Hub / USDT", "CRYPTO", "BINANCE", 13),
    ("SPY", "S&P 500 ETF", "STOCKS", "YAHOO", 14),
    ("QQQ", "Nasdaq 100 ETF", "STOCKS", "YAHOO", 15),
    ("NVDA", "NVIDIA Corp", "STOCKS", "YAHOO", 16),
    ("AAPL", "Apple Inc", "STOCKS", "YAHOO", 17),
    ("TSLA", "Tesla Inc", "STOCKS", "YAHOO", 18),
    ("MSFT", "Microsoft Corp", "STOCKS", "YAHOO", 19),
    ("EURUSD=X", "EUR / USD", "FOREX", "YAHOO", 20),
    ("GBPUSD=X", "GBP / USD", "FOREX", "YAHOO", 21),
    ("USDJPY=X", "USD / JPY", "FOREX", "YAHOO", 22),
    ("GC=F", "Gold Futures", "COMMODITIES", "YAHOO", 23),
    ("CL=F", "Crude Oil WTI", "COMMODITIES", "YAHOO", 24)
]

DEFAULT_SCRIPTS = [
    {
        "name": "Adaptive EFV Indicator (AdaptEFV)",
        "overlay": 0,
        "enabled": 0,
        "params": {"length": 21, "shortLength": 9, "longLength": 50},
        "code": (
            "// 1. Adaptive EFV Indicator (AdaptEFV)\n"
            "// Energy, Frequency & Vibration composite with volatility weighting\n"
            "const length = params.length || 21;\n"
            "const shortLen = params.shortLength || 9;\n"
            "const longLen = params.longLength || 50;\n\n"
            "const energy = ta.rsi(close, length);\n"
            "const freq = ta.change(close, length).map(v => Math.abs(v || 0));\n"
            "const normFreq = ta.stoch(freq, freq, freq, length);\n"
            "const vib = ta.stoch(close, high, low, length);\n\n"
            "const atrVals = ta.atr(length);\n"
            "const composite = new Array(candles.length).fill(null);\n"
            "for (let i = 0; i < candles.length; i++) {\n"
            "  const vol = ((atrVals[i] || 1) / (close[i] || 1)) * 100;\n"
            "  const wEnergy = Math.max(0.3, Math.min(0.7, 0.5 + (vol - 2) / 16));\n"
            "  const wFreq = (1 - wEnergy) / 2;\n"
            "  const wVib = wFreq;\n"
            "  composite[i] = wEnergy * (energy[i] || 50) + wFreq * (normFreq[i] || 50) + wVib * (vib[i] || 50);\n"
            "}\n\n"
            "const emaShort = ta.ema(close, shortLen);\n"
            "const emaLong = ta.ema(close, longLen);\n"
            "const trend = close.map((_, i) => emaShort[i] > emaLong[i] ? 1 : (emaShort[i] < emaLong[i] ? -1 : 0));\n\n"
            "const bullSignal = ta.crossover(composite, 30);\n"
            "const bearSignal = ta.crossunder(composite, 70);\n"
            "const strongBull = bullSignal.map((b, i) => b && trend[i] > 0);\n"
            "const strongBear = bearSignal.map((s, i) => s && trend[i] < 0);\n\n"
            "plot(composite, { name: 'Composite', color: '#2563eb', width: 2 });\n"
            "plot(energy, { name: 'Energy', color: '#ef4444', width: 1.2 });\n"
            "plot(normFreq, { name: 'Frequency', color: '#10b981', width: 1.2 });\n"
            "plot(vib, { name: 'Vibration', color: '#a855f7', width: 1.2 });\n\n"
            "hline(70, { color: '#64748b', dashed: true, label: 'Upper Level (70)' });\n"
            "hline(30, { color: '#64748b', dashed: true, label: 'Lower Level (30)' });\n\n"
            "plotshape(strongBull, { location: 'belowbar', color: '#10b981', shape: 'triangleup', text: 'STRONG BUY' });\n"
            "plotshape(strongBear, { location: 'abovebar', color: '#ef4444', shape: 'triangledown', text: 'STRONG SELL' });\n"
        )
    },
    {
        "name": "Advanced Multi-Timeframe Fractal Harmonic Indicator",
        "overlay": 0,
        "enabled": 0,
        "params": {"fastLength": 5, "slowLength": 20, "signalLength": 9},
        "code": (
            "// 2. Advanced Multi-Timeframe Fractal Harmonic Indicator\n"
            "const fastEma = ta.ema(close, params.fastLength || 5);\n"
            "const slowEma = ta.ema(close, params.slowLength || 20);\n"
            "const macd = fastEma.map((v, i) => (v !== null && slowEma[i] !== null) ? v - slowEma[i] : 0);\n"
            "const signal = ta.ema(macd, params.signalLength || 9);\n"
            "const rsiVal = ta.rsi(close, 14);\n"
            "const cciVal = ta.cci(candles, 20);\n"
            "const atrVal = ta.atr(14);\n\n"
            "function getFractalDimension(src, len) {\n"
            "  const res = new Array(src.length).fill(1.5);\n"
            "  for (let i = len - 1; i < src.length; i++) {\n"
            "    let hh = -Infinity, ll = Infinity;\n"
            "    for (let j = 0; j < len; j++) {\n"
            "      if (src[i - j] > hh) hh = src[i - j];\n"
            "      if (src[i - j] < ll) ll = src[i - j];\n"
            "    }\n"
            "    const hl2 = (hh + ll) / 2;\n"
            "    let sum = 0;\n"
            "    for (let j = 0; j < len; j++) sum += Math.abs(src[i - j] - hl2);\n"
            "    if (hh > ll && sum > 0) res[i] = 1 + (Math.log(sum / (hh - ll)) / Math.log(len));\n"
            "  }\n"
            "  return res;\n"
            "}\n\n"
            "const fdClose = getFractalDimension(close, 20);\n"
            "const fdHigh = getFractalDimension(high, 20);\n"
            "const fdLow = getFractalDimension(low, 20);\n\n"
            "const customOsc = new Array(candles.length).fill(0);\n"
            "const buySig = new Array(candles.length).fill(false);\n"
            "const sellSig = new Array(candles.length).fill(false);\n\n"
            "for (let i = 4; i < candles.length; i++) {\n"
            "  const m = macd[i] - (signal[i] || 0);\n"
            "  const a = atrVal[i] > 0 ? atrVal[i] : 1;\n"
            "  const r = rsiVal[i] !== null ? rsiVal[i] : 50;\n"
            "  const c = cciVal[i] !== null ? cciVal[i] : 0;\n"
            "  const osc = (m / a) + ((r - 50) / 10) + (c / 100) + (fdClose[i] - fdHigh[i]);\n"
            "  customOsc[i] = osc;\n"
            "  if (osc > 1 && r < 45 && c < -40 && fdClose[i] > fdHigh[i]) buySig[i] = true;\n"
            "  if (osc < -1 && r > 55 && c > 40 && fdClose[i] < fdLow[i]) sellSig[i] = true;\n"
            "}\n\n"
            "plot(customOsc, { name: 'Custom Oscillator', color: '#2563eb', width: 2 });\n"
            "hline(0, { color: '#64748b', dashed: true, label: 'Zero Line (0)' });\n"
            "plotshape(buySig, { location: 'belowbar', color: '#10b981', shape: 'triangleup', text: 'BUY' });\n"
            "plotshape(sellSig, { location: 'abovebar', color: '#ef4444', shape: 'triangledown', text: 'SELL' });\n"
        )
    },
    {
        "name": "Enhanced Bitcoin Boiling Point Indicator",
        "overlay": 0,
        "enabled": 0,
        "params": {"minAccumulationDays": 240},
        "code": (
            "// 3. Enhanced Bitcoin Boiling Point Indicator\n"
            "const MIN_ACCUMULATION_DAYS = params.minAccumulationDays || 240;\n"
            "const ema14 = ta.ema(close, 14);\n"
            "const priceTrend = close.map((c, i) => ema14[i] ? ((c - ema14[i]) / ema14[i]) * 100 : 0);\n"
            "const volumeMom = ta.rsi(volume, 14);\n"
            "const volumeChange = volume.map((v, i) => (i >= 20 && volume[i - 20]) ? ((v - volume[i - 20]) / volume[i - 20]) * 100 : 0);\n\n"
            "let accumulationDays = 0;\n"
            "const boilingPoint = new Array(candles.length).fill(0);\n"
            "const btcDominance = 55.0;\n\n"
            "for (let i = 0; i < candles.length; i++) {\n"
            "  if (volumeMom[i] > 50 && priceTrend[i] > 0) {\n"
            "    accumulationDays = Math.min(accumulationDays + 1, MIN_ACCUMULATION_DAYS);\n"
            "  } else {\n"
            "    accumulationDays = Math.max(accumulationDays - 1, 0);\n"
            "  }\n"
            "  const accComp = (accumulationDays / MIN_ACCUMULATION_DAYS) * 30;\n"
            "  const volComp = (((volumeMom[i] || 50) / 100 + volumeChange[i] / 100) / 2) * 25;\n"
            "  const priceComp = ((priceTrend[i] + 100) / 200) * 25;\n"
            "  const marketComp = (btcDominance / 100) * 20;\n"
            "  boilingPoint[i] = Math.min(100, Math.max(0, accComp + volComp + priceComp + marketComp));\n"
            "}\n\n"
            "const smaBp = ta.sma(boilingPoint, 50);\n"
            "const stdDev = ta.stdev(boilingPoint, 50);\n"
            "const lowerBound = smaBp.map((v, i) => Math.max(20, (v || 50) - (stdDev[i] || 10)));\n"
            "const upperBound = smaBp.map((v, i) => Math.min(80, (v || 50) + (stdDev[i] || 10)));\n\n"
            "const buySignals = ta.crossover(boilingPoint, lowerBound).map((b, i) => b && priceTrend[i] > 0);\n"
            "const sellSignals = ta.crossunder(boilingPoint, upperBound).map((s, i) => s && priceTrend[i] < 0);\n\n"
            "plot(boilingPoint, { name: 'Boiling Point', color: '#2563eb', width: 2 });\n"
            "plot(lowerBound, { name: 'Lower Bound', color: '#64748b', width: 1 });\n"
            "plot(upperBound, { name: 'Upper Bound', color: '#64748b', width: 1 });\n\n"
            "hline(80, { color: '#ef4444', dashed: true, label: 'სახიფათო ზონა (80)' });\n"
            "hline(60, { color: '#eab308', dashed: true, label: 'დუღილის ზონა (60)' });\n"
            "hline(40, { color: '#10b981', dashed: true, label: 'აკუმულაციის ზონა (40)' });\n\n"
            "plotshape(buySignals, { location: 'belowbar', color: '#10b981', shape: 'triangleup', text: 'ყიდვა (BUY)' });\n"
            "plotshape(sellSignals, { location: 'abovebar', color: '#ef4444', shape: 'triangledown', text: 'გაყიდვა (SELL)' });\n"
        )
    },
    {
        "name": "BTC Confluence Indicator",
        "overlay": 0,
        "enabled": 0,
        "params": {"obLevel": 80, "osLevel": 20},
        "code": (
            "// 4. BTC Confluence Indicator\n"
            "const rsiVal = ta.rsi(close, 14);\n"
            "const macdData = ta.macd(close, 12, 26, 9);\n"
            "const macdNorm = close.map((c, i) => c ? ((macdData.macd[i] - macdData.signal[i]) / c) * 1000 + 50 : 50);\n"
            "const stochK = ta.stoch(close, high, low, 14);\n"
            "const stochRsiVal = ta.stoch(close, close, close, 14);\n"
            "const dmiData = ta.dmi(14);\n"
            "const dmiNorm = dmiData[0].map((p, i) => (p - dmiData[1][i] + 100) / 2);\n\n"
            "const kdjK = ta.sma(stochK, 9);\n"
            "const kdjD = ta.sma(kdjK, 3);\n"
            "const kdjNorm = kdjK.map((k, i) => ((3 * k - 2 * (kdjD[i] || k)) + 100) / 2);\n\n"
            "const adVals = ta.accdist;\n"
            "const adMin = ta.lowest(adVals, 14);\n"
            "const adMax = ta.highest(adVals, 14);\n"
            "const adNorm = adVals.map((v, i) => (adMax[i] !== adMin[i]) ? ((v - adMin[i]) / (adMax[i] - adMin[i])) * 100 : 50);\n\n"
            "const combined = close.map((_, i) => (\n"
            "  (rsiVal[i] || 50) * 0.15 +\n"
            "  (macdNorm[i] || 50) * 0.15 +\n"
            "  (stochK[i] || 50) * 0.15 +\n"
            "  (stochRsiVal[i] || 50) * 0.15 +\n"
            "  (dmiNorm[i] || 50) * 0.15 +\n"
            "  (kdjNorm[i] || 50) * 0.15 +\n"
            "  (adNorm[i] || 50) * 0.10\n"
            "));\n\n"
            "const longSig = ta.crossover(combined, params.osLevel || 20);\n"
            "const shortSig = ta.crossunder(combined, params.obLevel || 80);\n\n"
            "plot(combined, { name: 'Combined Confluence', color: '#2563eb', width: 2 });\n"
            "hline(params.obLevel || 80, { color: '#ef4444', dashed: true, label: 'Overbought (80)' });\n"
            "hline(params.osLevel || 20, { color: '#10b981', dashed: true, label: 'Oversold (20)' });\n"
            "plotshape(longSig, { location: 'belowbar', color: '#10b981', shape: 'triangleup', text: 'LONG' });\n"
            "plotshape(shortSig, { location: 'abovebar', color: '#ef4444', shape: 'triangledown', text: 'SHORT' });\n"
        )
    },
    {
        "name": "BTC Confluence Indicator with Pi Cycle 2",
        "overlay": 0,
        "enabled": 0,
        "params": {"useWeeklyData": True},
        "code": (
            "// 5. BTC Confluence Indicator with Pi Cycle 2\n"
            "const rsiVal = ta.rsi(close, 14);\n"
            "const macdData = ta.macd(close, 12, 26, 9);\n"
            "const macdNorm = close.map((c, i) => c ? ((macdData.macd[i] - macdData.signal[i]) / c) * 1000 + 50 : 50);\n"
            "const stochK = ta.stoch(close, high, low, 14);\n"
            "const stochRsiVal = ta.stoch(close, close, close, 14);\n"
            "const dmiData = ta.dmi(14);\n"
            "const dmiNorm = dmiData[0].map((p, i) => (p - dmiData[1][i] + 100) / 2);\n"
            "const kdjK = ta.sma(stochK, 9);\n"
            "const kdjD = ta.sma(kdjK, 3);\n"
            "const kdjNorm = kdjK.map((k, i) => ((3 * k - 2 * (kdjD[i] || k)) + 100) / 2);\n"
            "const adVals = ta.accdist;\n"
            "const adMin = ta.lowest(adVals, 14);\n"
            "const adMax = ta.highest(adVals, 14);\n"
            "const adNorm = adVals.map((v, i) => (adMax[i] !== adMin[i]) ? ((v - adMin[i]) / (adMax[i] - adMin[i])) * 100 : 50);\n\n"
            "const baseValue = close.map((_, i) => (\n"
            "  (rsiVal[i] || 50) * 0.15 + (macdNorm[i] || 50) * 0.15 + (stochK[i] || 50) * 0.15 +\n"
            "  (stochRsiVal[i] || 50) * 0.15 + (dmiNorm[i] || 50) * 0.15 + (kdjNorm[i] || 50) * 0.15 + (adNorm[i] || 50) * 0.10\n"
            "));\n\n"
            "const ma350 = ta.sma(close, 50);\n"
            "const ma111 = ta.sma(close, 16);\n"
            "const piTop = ta.crossover(ma111, ma350);\n"
            "const piBottom = ta.crossunder(ma111, ma350);\n\n"
            "const piNormalized = close.map((_, i) => {\n"
            "  if (ma111[i] && ma350[i]) {\n"
            "    const ratio = ma111[i] / ma350[i];\n"
            "    return (ratio - 0.9) * 100;\n"
            "  }\n"
            "  return 50;\n"
            "});\n\n"
            "const combined = baseValue.map((bv, i) => bv * 0.8 + (piNormalized[i] || 50) * 0.2);\n"
            "const longSig = ta.crossover(combined, 20).map((b, i) => b && !piTop[i]);\n"
            "const shortSig = ta.crossunder(combined, 80).map((s, i) => s || piTop[i]);\n\n"
            "plot(combined, { name: 'Combined Confluence', color: '#2563eb', width: 2 });\n"
            "plot(piNormalized, { name: 'Pi Cycle Line', color: '#a855f7', width: 1.2 });\n"
            "hline(80, { color: '#ef4444', dashed: true, label: 'Overbought (80)' });\n"
            "hline(20, { color: '#10b981', dashed: true, label: 'Oversold (20)' });\n"
            "plotshape(piTop, { location: 'abovebar', color: '#ef4444', shape: 'triangledown', text: 'PI TOP' });\n"
            "plotshape(piBottom, { location: 'belowbar', color: '#10b981', shape: 'triangleup', text: 'PI BOTTOM' });\n"
            "plotshape(longSig, { location: 'belowbar', color: '#10b981', shape: 'triangleup', text: 'LONG' });\n"
            "plotshape(shortSig, { location: 'abovebar', color: '#ef4444', shape: 'triangledown', text: 'SHORT' });\n"
        )
    },
    {
        "name": "Global Liquidity Index for Crypto",
        "overlay": 0,
        "enabled": 0,
        "params": {"smaLength": 14, "rocLength": 14},
        "code": (
            "// 6. Global Liquidity Index for Crypto\n"
            "const smaInput = params.smaLength || 14;\n"
            "const rocInput = params.rocLength || 14;\n\n"
            "const adjLiq = candles.map((c, i) => {\n"
            "  const t = c.time || (1500000000 + i * 86400);\n"
            "  const yearProg = (t - 1514764800) / (365.25 * 86400);\n"
            "  const cbLiq = 15.0 + 8.0 * Math.sin(Math.min(Math.PI, Math.max(0, (yearProg - 1.5) * 0.8))) + Math.max(0, yearProg - 2.0) * 0.4;\n"
            "  const cryptoFactor = Math.min(3.5, Math.max(0.3, (c.close / 30000) * 1.5));\n"
            "  return cbLiq * cryptoFactor * 0.54;\n"
            "});\n\n"
            "const smaLiq = ta.sma(adjLiq, smaInput);\n"
            "const rocLiq = ta.roc(adjLiq, rocInput);\n"
            "const smaRoc = ta.sma(rocLiq, smaInput);\n"
            "const plotVal = rocInput > 1 ? smaRoc : smaLiq;\n\n"
            "const oscHigh = ta.highest(plotVal, 90);\n"
            "const oscLow = ta.lowest(plotVal, 90);\n"
            "const osc = plotVal.map((v, i) => {\n"
            "  const h = oscHigh[i], l = oscLow[i];\n"
            "  return (h !== null && l !== null && h !== l) ? Math.min(100, Math.max(0, ((v - l) / (h - l)) * 100)) : 50;\n"
            "});\n\n"
            "const longSig = ta.crossover(osc, 20);\n"
            "const shortSig = ta.crossunder(osc, 80);\n\n"
            "plot(plotVal, { name: 'Global Liquidity', color: '#eab308', width: 2 });\n"
            "plot(osc, { name: 'Oscillator', color: '#4169e1', width: 2 });\n\n"
            "hline(100, { color: '#64748b', dashed: true, label: '100' });\n"
            "hline(80, { color: '#ef4444', dashed: true, label: 'Overbought (80)' });\n"
            "hline(20, { color: '#10b981', dashed: true, label: 'Oversold (20)' });\n"
            "hline(0, { color: '#64748b', dashed: true, label: '0' });\n\n"
            "plotshape(longSig, { location: 'belowbar', color: '#10b981', shape: 'triangleup', text: 'BUY' });\n"
            "plotshape(shortSig, { location: 'abovebar', color: '#ef4444', shape: 'triangledown', text: 'SELL' });\n"
        )
    },
    {
        "name": "Global M2 Money Supply (USD) with 10 SMA",
        "overlay": 0,
        "enabled": 0,
        "params": {"smaLength": 10},
        "code": (
            "// 7. Global M2 Money Supply (USD) with 10 SMA\n"
            "const globalM2 = candles.map((c, i) => {\n"
            "  const t = c.time || (1500000000 + i * 86400);\n"
            "  const years = (t - 1483228800) / (365.25 * 86400);\n"
            "  let baseM2 = 75 + years * 3.8;\n"
            "  if (years >= 3.0 && years <= 4.5) {\n"
            "    baseM2 += 8.0 * (1 - Math.cos(((years - 3.0) / 1.5) * Math.PI));\n"
            "  } else if (years > 4.5) {\n"
            "    baseM2 += 16.0 - Math.min(6.0, (years - 4.5) * 3.0) + (years - 5.5) * 4.2;\n"
            "  }\n"
            "  return Math.round(baseM2 * 100) / 100;\n"
            "});\n\n"
            "const sma10 = ta.sma(globalM2, params.smaLength || 10);\n\n"
            "plot(globalM2, { name: 'Global M2 (Trillions USD)', color: '#2563eb', width: 2 });\n"
            "plot(sma10, { name: '10 SMA', color: '#f97316', width: 2 });\n"
            "hline(100, { color: '#64748b', dashed: true, label: '100T USD Baseline' });\n"
        )
    },
    {
        "name": "Undervalued-Overvalued Indicator (UV-OV)",
        "overlay": 0,
        "enabled": 0,
        "params": {"length": 20, "overBought": 70, "overSold": 30},
        "code": (
            "// 8. Undervalued-Overvalued Indicator (UV-OV)\n"
            "const length = params.length || 20;\n"
            "const overBought = params.overBought || 70;\n"
            "const overSold = params.overSold || 30;\n\n"
            "const ma = ta.sma(close, length);\n"
            "const stdev = ta.stdev(close, length);\n"
            "const uv_ov = close.map((c, i) => {\n"
            "  if (!ma[i] || ma[i] <= 0) return 50;\n"
            "  const sd = (stdev[i] && stdev[i] > 0) ? stdev[i] : (ma[i] * 0.03);\n"
            "  const z = (c - ma[i]) / (2 * sd);\n"
            "  return Math.max(0, Math.min(100, 50 + z * 50));\n"
            "});\n\n"
            "plot(uv_ov, { name: 'UV-OV', color: '#2563eb', width: 2 });\n"
            "hline(overBought, { color: '#ef4444', dashed: true, label: `Overbought (${overBought})` });\n"
            "hline(50, { color: '#64748b', dashed: true, label: 'Fair Value (50)' });\n"
            "hline(overSold, { color: '#10b981', dashed: true, label: `Oversold (${overSold})` });\n"
        )
    },
    {
        "name": "Bitcoin Halving Cycle Profit",
        "overlay": 1,
        "enabled": 0,
        "params": {},
        "code": (
            "// 9. Bitcoin Halving Cycle Profit (Overlay)\n"
            "const halvings = [\n"
            "  { time: 1354060800, name: '1st Halving ⛏' },\n"
            "  { time: 1468022400, name: '2nd Halving ⛏⛏' },\n"
            "  { time: 1589155200, name: '3rd Halving ⛏⛏⛏' },\n"
            "  { time: 1713565200, name: '4th Halving ⛏⛏⛏⛏' }\n"
            "];\n\n"
            "const upperZone = new Array(candles.length).fill(null);\n"
            "const lowerZone = new Array(candles.length).fill(null);\n\n"
            "for (let i = 0; i < candles.length; i++) {\n"
            "  const t = candles[i].time;\n"
            "  for (const h of halvings) {\n"
            "    if (t >= h.time + 280 * 86400 && t <= h.time + 560 * 86400) {\n"
            "      upperZone[i] = candles[i].high * 1.02;\n"
            "      lowerZone[i] = candles[i].low * 0.98;\n"
            "      break;\n"
            "    }\n"
            "  }\n"
            "}\n\n"
            "plotBand(upperZone, lowerZone, { name: 'Halving Profit Zone', color: '#10b981', fill: 'rgba(16, 185, 129, 0.12)' });\n"
        )
    },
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
        conn.execute("PRAGMA journal_mode=WAL;")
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

            CREATE TABLE IF NOT EXISTS app_meta (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            );
            """
        )

        now = utc_now_iso()

        # Safe migrations for alerts v2 and paper_trades journal
        schema_migrations = [
            "ALTER TABLE alerts ADD COLUMN alert_type TEXT DEFAULT 'PRICE'",
            "ALTER TABLE alerts ADD COLUMN config_json TEXT DEFAULT '{}'",
            "ALTER TABLE alerts ADD COLUMN repeat_mode TEXT DEFAULT 'ONCE'",
            "ALTER TABLE alerts ADD COLUMN cooldown_sec INTEGER DEFAULT 60",
            "ALTER TABLE alerts ADD COLUMN trigger_count INTEGER DEFAULT 0",
            "ALTER TABLE paper_trades ADD COLUMN setup_tag TEXT DEFAULT ''"
        ]
        for sql in schema_migrations:
            try:
                conn.execute(sql)
            except sqlite3.OperationalError:
                pass

        # Performance indexes
        conn.execute("CREATE INDEX IF NOT EXISTS idx_paper_trades_status_symbol ON paper_trades(status, symbol);")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_alerts_symbol_active ON alerts(symbol, active);")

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

        # Seed watchlist versioned
        seed_row = conn.execute("SELECT value FROM app_meta WHERE key = 'watchlist_seed_version'").fetchone()
        seed_ver = int(seed_row[0]) if (seed_row and str(seed_row[0]).isdigit()) else 0
        if seed_ver < 2:
            wl_count = conn.execute("SELECT COUNT(*) FROM watchlist").fetchone()[0]
            if wl_count == 0:
                conn.executemany(
                    """
                    INSERT OR IGNORE INTO watchlist (symbol, display_name, category, source, sort_order)
                    VALUES (?, ?, ?, ?, ?)
                    """,
                    DEFAULT_WATCHLIST
                )
            else:
                for item in [
                    ("VVVUSDT", "Venice Token / USDT", "CRYPTO", "BYBIT", 2),
                    ("DIEMUSDT", "Diem / USD", "CRYPTO", "COINGECKO", 3),
                ]:
                    conn.execute(
                        """
                        INSERT OR IGNORE INTO watchlist (symbol, display_name, category, source, sort_order)
                        VALUES (?, ?, ?, ?, ?)
                        """,
                        item
                    )
                # Ensure ATOMUSDT is present right after SUIUSDT
                atom_exists = conn.execute("SELECT COUNT(*) FROM watchlist WHERE symbol = 'ATOMUSDT'").fetchone()[0]
                if not atom_exists:
                    sui_row = conn.execute("SELECT sort_order FROM watchlist WHERE symbol = 'SUIUSDT'").fetchone()
                    if sui_row is not None:
                        sui_order = sui_row[0]
                        conn.execute("UPDATE watchlist SET sort_order = sort_order + 1 WHERE sort_order > ?", (sui_order,))
                        conn.execute(
                            "INSERT INTO watchlist (symbol, display_name, category, source, sort_order) VALUES (?, ?, ?, ?, ?)",
                            ("ATOMUSDT", "Cosmos Hub / USDT", "CRYPTO", "BINANCE", sui_order + 1)
                        )
                    else:
                        conn.execute(
                            "INSERT OR IGNORE INTO watchlist (symbol, display_name, category, source, sort_order) VALUES (?, ?, ?, ?, ?)",
                            ("ATOMUSDT", "Cosmos Hub / USDT", "CRYPTO", "BINANCE", 13)
                        )
            conn.execute(
                "INSERT OR REPLACE INTO app_meta (key, value) VALUES ('watchlist_seed_version', '2')"
            )

        # Seed starter custom scripts / ensure default custom scripts exist
        for sc in DEFAULT_SCRIPTS:
            conn.execute(
                """
                INSERT OR IGNORE INTO custom_scripts (name, overlay, code, params_json, enabled, updated_at)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (sc["name"], sc["overlay"], sc["code"], json.dumps(sc["params"]), sc["enabled"], now)
            )

        # Ensure default workspace has non-empty panes_json without overwriting user changes
        default_ws = conn.execute("SELECT id, panes_json FROM workspaces WHERE name = 'Default Pro Workspace'").fetchone()
        if default_ws:
            try:
                pj = json.loads(default_ws["panes_json"] or "[]")
                if not pj:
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


def _save_workspace_conn(conn: sqlite3.Connection, payload: dict) -> dict:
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

    return {"id": ws_id, "name": name, "updatedAt": now}


def save_workspace(payload: dict, db_path: str = None) -> dict:
    conn = get_db_connection(db_path)
    try:
        res = _save_workspace_conn(conn, payload)
        conn.commit()
        return res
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
        exists = conn.execute("SELECT id FROM workspaces WHERE id = ?", (int(ws_id),)).fetchone()
        if not exists:
            return False
        conn.execute("UPDATE workspaces SET is_active = 0")
        cur = conn.execute("UPDATE workspaces SET is_active = 1 WHERE id = ?", (int(ws_id),))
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

        result = []
        for r in rows:
            style = json.loads(r["style_json"] or "{}")
            result.append({
                "id": r["id"],
                "symbol": r["symbol"],
                "interval": r["interval"],
                "paneIndex": r["pane_index"],
                "toolType": r["tool_type"],
                "type": r["tool_type"],
                "label": style.get("label", ""),
                "text": style.get("text", style.get("label", "")),
                "locked": bool(style.get("locked", False)),
                "points": json.loads(r["points_json"] or "[]"),
                "style": style,
                "createdAt": r["created_at"]
            })
        return result
    finally:
        conn.close()


def _save_drawing_conn(conn: sqlite3.Connection, drawing: dict) -> dict:
    now = utc_now_iso()
    d_id = str(drawing.get("id") or f"drw_{int(datetime.now().timestamp() * 1000)}_{uuid.uuid4().hex[:6]}")
    symbol = (drawing.get("symbol") or "BTCUSDT").upper()
    interval = drawing.get("interval") or "ALL"
    pane_index = int(drawing.get("paneIndex") or 0)
    tool_type = drawing.get("toolType") or drawing.get("type") or "trendline"
    points_json = json.dumps(drawing.get("points") or [])
    style = dict(drawing.get("style") or {})
    if "label" in drawing and "label" not in style:
        style["label"] = drawing["label"]
    if "color" in drawing and "color" not in style:
        style["color"] = drawing["color"]
    if "text" in drawing and "text" not in style:
        style["text"] = drawing["text"]
    if "locked" in drawing:
        style["locked"] = bool(drawing["locked"])
    style_json = json.dumps(style)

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
    return {"id": d_id, "symbol": symbol}


def save_drawing(drawing: dict, db_path: str = None) -> dict:
    conn = get_db_connection(db_path)
    try:
        res = _save_drawing_conn(conn, drawing)
        conn.commit()
        return res
    finally:
        conn.close()


def delete_drawing(drawing_id: str = None, symbol: str = None, db_path: str = None) -> int:
    if not drawing_id and not symbol:
        return 0
    conn = get_db_connection(db_path)
    try:
        if drawing_id:
            cur = conn.execute("DELETE FROM drawings WHERE id = ?", (drawing_id,))
        else:
            cur = conn.execute("DELETE FROM drawings WHERE symbol = ?", (symbol.upper(),))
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


def _save_custom_script_conn(conn: sqlite3.Connection, payload: dict) -> dict:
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

    return {"id": out_id, "name": name, "updatedAt": now}


def save_custom_script(payload: dict, db_path: str = None) -> dict:
    conn = get_db_connection(db_path)
    try:
        res = _save_custom_script_conn(conn, payload)
        conn.commit()
        return res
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
            "orderType": order_type,
            "status": status,
            "entry_price": entry_price,
            "entryPrice": entry_price,
            "size_usd": size_usd,
            "sizeUsd": size_usd,
            "qty": qty,
            "sl_price": sl_price,
            "slPrice": sl_price,
            "tp_price": tp_price,
            "tpPrice": tp_price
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


def update_paper_trade_levels(trade_id: int, entry_price: float = _UNSET, sl_price: float = _UNSET,
                              tp_price: float = _UNSET, db_path: str = None) -> bool:
    conn = get_db_connection(db_path)
    try:
        row = conn.execute("SELECT * FROM paper_trades WHERE id = ?", (int(trade_id),)).fetchone()
        if not row:
            return False
        if row["status"] == "CLOSED":
            return False

        if entry_price is not _UNSET and entry_price is not None:
            new_entry = float(entry_price)
            if not math.isfinite(new_entry) or new_entry <= 0:
                raise ValueError("entryPrice must be a finite positive number > 0")
        else:
            new_entry = float(row["entry_price"])

        new_qty = row["size_usd"] / new_entry if new_entry > 0 else row["qty"]

        if sl_price is not _UNSET:
            new_sl = float(sl_price) if sl_price not in (None, "", 0, "0") else None
            if new_sl is not None and (not math.isfinite(new_sl) or new_sl <= 0):
                raise ValueError("slPrice must be a finite positive number")
        else:
            new_sl = row["sl_price"]

        if tp_price is not _UNSET:
            new_tp = float(tp_price) if tp_price not in (None, "", 0, "0") else None
            if new_tp is not None and (not math.isfinite(new_tp) or new_tp <= 0):
                raise ValueError("tpPrice must be a finite positive number")
        else:
            new_tp = row["tp_price"]

        side = str(row["side"] or "").upper()
        is_long = side in ("LONG", "BUY")
        is_short = side in ("SHORT", "SELL")
        if new_sl is not None:
            if is_long and new_sl > new_entry:
                raise ValueError(f"slPrice ({new_sl}) cannot be greater than entryPrice ({new_entry}) for LONG")
            if is_short and new_sl < new_entry:
                raise ValueError(f"slPrice ({new_sl}) cannot be less than entryPrice ({new_entry}) for SHORT")
        if new_tp is not None:
            if is_long and new_tp < new_entry:
                raise ValueError(f"tpPrice ({new_tp}) cannot be less than entryPrice ({new_entry}) for LONG")
            if is_short and new_tp > new_entry:
                raise ValueError(f"tpPrice ({new_tp}) cannot be greater than entryPrice ({new_entry}) for SHORT")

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
            already_pnl = float(row["realized_pnl"] or 0)
            already_size = float(row["size_usd"] or 0)
            already_pct = round(((already_pnl / already_size) * 100.0), 2) if already_size > 0 else 0.0
            return {
                "id": int(trade_id),
                "realized_pnl": row["realized_pnl"],
                "realizedPnl": row["realized_pnl"],
                "realized_pnl_pct": already_pct,
                "realizedPnlPct": already_pct,
                "exit_price": row["exit_price"],
                "exitPrice": row["exit_price"],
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

        size_usd_val = float(row["size_usd"] or 0)
        pnl_pct = round(((pnl / size_usd_val) * 100.0), 2) if size_usd_val > 0 else 0.0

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
            ref_pnl = float(refetched["realized_pnl"] or 0)
            ref_size = float(refetched["size_usd"] or 0)
            ref_pct = round(((ref_pnl / ref_size) * 100.0), 2) if ref_size > 0 else 0.0
            return {
                "id": int(trade_id),
                "realized_pnl": refetched["realized_pnl"],
                "realizedPnl": refetched["realized_pnl"],
                "realized_pnl_pct": ref_pct,
                "realizedPnlPct": ref_pct,
                "exit_price": refetched["exit_price"],
                "exitPrice": refetched["exit_price"],
                "status": refetched["status"],
                "already_closed": True
            }
        return {
            "id": int(trade_id),
            "realized_pnl": round(pnl, 2),
            "realizedPnl": round(pnl, 2),
            "realized_pnl_pct": pnl_pct,
            "realizedPnlPct": pnl_pct,
            "exit_price": exit_p,
            "exitPrice": exit_p,
            "status": "CLOSED"
        }
    finally:
        conn.close()


def update_paper_trade_journal(trade_id: int, setup_tag: str = "", notes: str = "", db_path: str = None) -> dict:
    """Updates setup tag and analytical notes for a paper trade entry."""
    conn = get_db_connection(db_path)
    try:
        row = conn.execute("SELECT * FROM paper_trades WHERE id = ?", (int(trade_id),)).fetchone()
        if not row:
            raise ValueError(f"Trade {trade_id} not found")
        conn.execute(
            """
            UPDATE paper_trades
            SET setup_tag = ?, notes = ?
            WHERE id = ?
            """,
            (str(setup_tag or ""), str(notes or ""), int(trade_id))
        )
        conn.commit()
        updated = conn.execute("SELECT * FROM paper_trades WHERE id = ?", (int(trade_id),)).fetchone()
        return dict(updated)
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


def _add_alert_conn(conn: sqlite3.Connection, payload: dict) -> dict:
    now = utc_now_iso()
    symbol = (payload.get("symbol") or "BTCUSDT").upper()
    condition = (payload.get("condition") or "CROSS_ABOVE").upper()
    target_price = float(payload.get("targetPrice") if payload.get("targetPrice") is not None else (payload.get("target_price") or 0.0))
    message = payload.get("message") or f"{symbol} {condition} {target_price}"
    alert_type = (payload.get("alertType") or payload.get("alert_type") or "PRICE").upper()
    repeat_mode = (payload.get("repeatMode") or payload.get("repeat_mode") or "ONCE").upper()
    cooldown_sec = int(payload.get("cooldownSec") or payload.get("cooldown_sec") or 60)
    config_json = json.dumps(payload.get("config") or {}) if isinstance(payload.get("config"), dict) else (payload.get("config_json") or "{}")

    cur = conn.execute(
        """
        INSERT INTO alerts (
            symbol, condition, target_price, message, active, triggered,
            alert_type, config_json, repeat_mode, cooldown_sec, trigger_count, created_at
        ) VALUES (?, ?, ?, ?, 1, 0, ?, ?, ?, ?, 0, ?)
        """,
        (symbol, condition, target_price, message, alert_type, config_json, repeat_mode, cooldown_sec, now)
    )
    return {
        "id": cur.lastrowid,
        "symbol": symbol,
        "target_price": target_price,
        "condition": condition,
        "alert_type": alert_type,
        "repeat_mode": repeat_mode,
        "cooldown_sec": cooldown_sec,
        "active": 1,
        "triggered": 0,
        "trigger_count": 0
    }


def add_alert(payload: dict, db_path: str = None) -> dict:
    conn = get_db_connection(db_path)
    try:
        res = _add_alert_conn(conn, payload)
        conn.commit()
        return res
    finally:
        conn.close()


def mark_alert_triggered(alert_id: int, db_path: str = None) -> bool:
    conn = get_db_connection(db_path)
    try:
        now = utc_now_iso()
        row = conn.execute("SELECT repeat_mode FROM alerts WHERE id = ?", (int(alert_id),)).fetchone()
        if not row:
            return False
        repeat_mode = (row["repeat_mode"] or "ONCE").upper()
        if repeat_mode == "REPEAT":
            cur = conn.execute(
                "UPDATE alerts SET triggered = 1, trigger_count = trigger_count + 1, triggered_at = ? WHERE id = ?",
                (now, int(alert_id))
            )
        else:
            cur = conn.execute(
                "UPDATE alerts SET triggered = 1, active = 0, trigger_count = 1, triggered_at = ? WHERE id = ?",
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


def _add_watchlist_symbol_conn(conn: sqlite3.Connection, symbol: str, display_name: str = None,
                               category: str = "CRYPTO", source: str = "BINANCE", sort_order: int = None) -> dict:
    sym = symbol.strip().upper()
    disp = (display_name or sym).strip()
    if sort_order is not None:
        order_val = int(sort_order)
        conn.execute(
            """
            INSERT INTO watchlist (symbol, display_name, category, source, sort_order)
            VALUES (?, ?, ?, ?, ?)
            ON CONFLICT(symbol) DO UPDATE SET
                display_name = excluded.display_name,
                category = excluded.category,
                source = excluded.source,
                sort_order = excluded.sort_order
            """,
            (sym, disp, category.upper(), source.upper(), order_val)
        )
    else:
        conn.execute(
            """
            INSERT INTO watchlist (symbol, display_name, category, source, sort_order)
            VALUES (?, ?, ?, ?, COALESCE((SELECT MAX(sort_order) FROM watchlist), 0) + 1)
            ON CONFLICT(symbol) DO UPDATE SET
                display_name = excluded.display_name,
                category = excluded.category,
                source = excluded.source
            """,
            (sym, disp, category.upper(), source.upper())
        )
    return {"symbol": sym, "display_name": disp, "category": category.upper(), "source": source.upper()}


def add_watchlist_symbol(symbol: str, display_name: str = None, category: str = "CRYPTO",
                         source: str = "BINANCE", db_path: str = None, sort_order: int = None) -> dict:
    conn = get_db_connection(db_path)
    try:
        res = _add_watchlist_symbol_conn(conn, symbol, display_name, category, source, sort_order=sort_order)
        conn.commit()
        return res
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


def reorder_watchlist(symbols: list, db_path: str = None) -> bool:
    conn = get_db_connection(db_path)
    try:
        with conn:
            for idx, sym in enumerate(symbols):
                if isinstance(sym, str) and sym.strip():
                    conn.execute(
                        "UPDATE watchlist SET sort_order = ? WHERE symbol = ?",
                        (idx, sym.strip().upper())
                    )
        return True
    finally:
        conn.close()



def _save_custom_dataset_conn(conn: sqlite3.Connection, symbol: str, interval: str, candles: list, display_name: str = "") -> dict:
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
    return {"symbol": sym, "interval": tf, "count": len(candles)}


def save_custom_dataset(symbol: str, interval: str, candles: list, display_name: str = "", db_path: str = None) -> dict:
    conn = get_db_connection(db_path)
    try:
        res = _save_custom_dataset_conn(conn, symbol, interval, candles, display_name=display_name)
        conn.commit()
        return res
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


# --- Full Studio Backup & Restore ---

def export_full_backup(db_path: str = None) -> dict:
    conn = get_db_connection(db_path)
    try:
        datasets = [
            dict(r) for r in conn.execute(
                "SELECT symbol, interval, display_name, candles_json, updated_at FROM custom_datasets"
            ).fetchall()
        ]
        for ds in datasets:
            try:
                ds["candles"] = json.loads(ds.pop("candles_json", "[]"))
            except Exception:
                ds["candles"] = []
    finally:
        conn.close()

    return {
        "version": "2.0",
        "exportedAt": utc_now_iso(),
        "workspaces": get_workspaces(db_path=db_path),
        "drawings": get_drawings(db_path=db_path),
        "scripts": get_custom_scripts(db_path=db_path),
        "trades": get_paper_trades(db_path=db_path),
        "alerts": get_alerts(db_path=db_path),
        "watchlist": get_watchlist(db_path=db_path),
        "customDatasets": datasets
    }


def import_full_backup(payload: dict, db_path: str = None) -> dict:
    if not isinstance(payload, dict):
        raise ValueError("Backup payload must be a JSON object")

    counts = {"workspaces": 0, "drawings": 0, "scripts": 0, "trades": 0, "alerts": 0, "watchlist": 0, "datasets": 0}
    conn = get_db_connection(db_path)
    try:
        with conn:
            for ws in payload.get("workspaces") or []:
                if isinstance(ws, dict) and ws.get("name"):
                    _save_workspace_conn(conn, ws)
                    counts["workspaces"] += 1

            for drw in payload.get("drawings") or []:
                if isinstance(drw, dict) and drw.get("symbol"):
                    _save_drawing_conn(conn, drw)
                    counts["drawings"] += 1

            for sc in payload.get("scripts") or []:
                if isinstance(sc, dict) and sc.get("name") and sc.get("code") is not None:
                    _save_custom_script_conn(conn, sc)
                    counts["scripts"] += 1

            for wl in payload.get("watchlist") or []:
                if isinstance(wl, dict) and wl.get("symbol"):
                    _add_watchlist_symbol_conn(
                        conn,
                        wl["symbol"],
                        wl.get("display_name") or wl.get("displayName") or wl["symbol"],
                        wl.get("category", "CRYPTO"),
                        wl.get("source", "BINANCE"),
                        sort_order=wl.get("sort_order") if "sort_order" in wl else wl.get("sortOrder"),
                    )
                    counts["watchlist"] += 1

            for al in payload.get("alerts") or []:
                if isinstance(al, dict) and al.get("symbol"):
                    al_id = al.get("id")
                    if al_id is not None:
                        cfg_val = al.get("config")
                        cfg_str = json.dumps(cfg_val) if isinstance(cfg_val, dict) else (al.get("config_json") or "{}")
                        conn.execute(
                            """
                            INSERT OR REPLACE INTO alerts (
                                id, symbol, condition, target_price, message, active, triggered,
                                triggered_at, alert_type, config_json, repeat_mode, cooldown_sec,
                                trigger_count, created_at
                            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                            """,
                            (
                                int(al_id),
                                str(al.get("symbol")).upper(),
                                str(al.get("condition", "CROSS_ABOVE")).upper(),
                                float(al.get("target_price") if "target_price" in al else al.get("targetPrice", 0.0)),
                                str(al.get("message", "")),
                                int(al.get("active", 1)),
                                int(al.get("triggered", 0)),
                                al.get("triggered_at") or al.get("triggeredAt"),
                                str(al.get("alert_type") or al.get("alertType", "PRICE")).upper(),
                                cfg_str,
                                str(al.get("repeat_mode") or al.get("repeatMode", "ONCE")).upper(),
                                int(al.get("cooldown_sec") or al.get("cooldownSec", 60)),
                                int(al.get("trigger_count") or al.get("triggerCount", 0)),
                                al.get("created_at") or al.get("createdAt") or utc_now_iso()
                            )
                        )
                    else:
                        _add_alert_conn(conn, {
                            "symbol": al.get("symbol"),
                            "condition": al.get("condition", "CROSS_ABOVE"),
                            "targetPrice": al.get("target_price") if "target_price" in al else al.get("targetPrice", 0),
                            "message": al.get("message", ""),
                            "alertType": al.get("alert_type") or al.get("alertType", "PRICE"),
                            "config": al.get("config") or (json.loads(al.get("config_json")) if isinstance(al.get("config_json"), str) else {}),
                            "repeatMode": al.get("repeat_mode") or al.get("repeatMode", "ONCE"),
                            "cooldownSec": al.get("cooldown_sec") or al.get("cooldownSec", 60)
                        })
                    counts["alerts"] += 1

            for tr in payload.get("trades") or []:
                if isinstance(tr, dict) and tr.get("symbol") and tr.get("side"):
                    raw_side = str(tr.get("side") or "").upper()
                    norm_side = "LONG" if raw_side in ("LONG", "BUY") else ("SHORT" if raw_side in ("SHORT", "SELL") else raw_side)
                    conn.execute(
                        """
                        INSERT OR REPLACE INTO paper_trades (
                            id, symbol, side, order_type, entry_price, qty, size_usd,
                            sl_price, tp_price, status, exit_price, realized_pnl,
                            exit_reason, notes, setup_tag, opened_at, closed_at
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                        """,
                        (
                            tr.get("id"),
                            str(tr.get("symbol")).upper(),
                            norm_side,
                            tr.get("order_type", tr.get("orderType", "MARKET")),
                            float(tr.get("entry_price", tr.get("entryPrice", 0.0))),
                            float(tr.get("qty", 1.0)),
                            float(tr.get("size_usd", tr.get("sizeUsd", 1000.0))),
                            tr.get("sl_price", tr.get("slPrice")),
                            tr.get("tp_price", tr.get("tpPrice")),
                            tr.get("status", "OPEN"),
                            tr.get("exit_price", tr.get("exitPrice")),
                            float(tr.get("realized_pnl", tr.get("realizedPnl", 0.0))),
                            tr.get("exit_reason", tr.get("exitReason")),
                            str(tr.get("notes", "")),
                            str(tr.get("setup_tag", tr.get("setupTag", ""))),
                            tr.get("opened_at", tr.get("openedAt")) or utc_now_iso(),
                            tr.get("closed_at", tr.get("closedAt"))
                        )
                    )
                    counts["trades"] += 1

            for ds in payload.get("customDatasets") or []:
                if isinstance(ds, dict) and ds.get("symbol") and isinstance(ds.get("candles"), list):
                    _save_custom_dataset_conn(
                        conn,
                        ds["symbol"],
                        ds.get("interval", "1d"),
                        ds["candles"],
                        display_name=ds.get("display_name", ds["symbol"]),
                    )
                    counts["datasets"] += 1
    finally:
        conn.close()

    return {"success": True, "restored": counts}

