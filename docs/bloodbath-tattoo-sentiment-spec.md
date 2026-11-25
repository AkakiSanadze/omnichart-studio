# BUILD SPEC: OmniChart Studio — Bloodbath & Tattoo Extreme Sentiment Index

## Overview
Adds the **Bloodbath & Tattoo Sentiment Index (`SENTIMENT_EXTREME`)** to OmniChart Studio:
a 4-pillar contrarian extreme sentiment oscillator (`0 – 100`) — augmented with live/synthetic derivatives confirmation (Funding Rate + Long/Short Ratio) — designed to pinpoint:
1. **🩸 Bloodbath / Capitulation (`≤ 15`)**: Panic selling climax, statistical dislocation ($Z < -2.2\sigma$), and volume/volatility shock with lower-wick absorption or momentum reversal hook (thresholds: `<= 15` default production trigger, with `< 30` fear accumulation band).
2. **💀 Tattoo Euphoria (`≥ 85`)**: Parabolic mania, multi-oscillator saturation, extreme stretch from averages ($Z > +2.2\sigma$) with upper-wick rejection or momentum rollover hook (thresholds: `>= 85` default production trigger, with `> 70` greed warning band).

## Architecture
- Sub-pane 0–100 oscillator with 5 colored sentiment tiers:
  - 85–100: 💀 Extreme Euphoria / Tattoo Zone (`#ef4444`)
  - 70–85: Greed Warning Zone (`#f97316`)
  - 30–70: Neutral Drift Zone (`#64748b`)
  - 15–30: Fear Accumulation Zone (`#10b981`)
  - 0–15: 🩸 Extreme Panic / Bloodbath Capitulation (`#10b981`)
- Main Chart Projections:
  - Extreme bar background tinting (`rgba(16, 185, 129, 0.08)` / `rgba(239, 68, 68, 0.08)`)
  - High-contrast pill badges on confirmed climax bars: `🩸 BLOOD BUY` and `💀 TATTOO SELL` (including when `SENTIMENT_EXTREME` is placed in the indicators list regardless of overlay toggle state)
- Full Ecosystem Integration:
  - `web/indicators_engine.js`: `calculateSentimentExtreme`
  - `web/chart_engine.js`: Sub-pane rendering & main chart overlay projections
  - `web/index.html`: Indicator modal, Script Studio preset, Strategy Tester, Screener, Alerts
  - `web/app.js`: Settings dialog, CSV export, alerts execution, strategy tester sweep
  - `web/pro_features.js`: Market screener multi-symbol filtering & command palette
