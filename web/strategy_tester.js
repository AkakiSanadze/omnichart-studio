/**
 * OmniChart Studio - Universal Strategy Tester & Benchmark Engine
 * Supports all 72 catalog indicators + Script Studio custom scripts,
 * selectable signal modes, optional 2nd confirmation filters,
 * full Pro Risk & Execution management, Buy & Hold comparison,
 * universal parameter optimization, and batch indicator benchmarking.
 */
(function (root) {
  'use strict';

  const Engine = (typeof IndicatorsEngine !== 'undefined' && IndicatorsEngine)
    || (typeof require === 'function' ? require('./indicators_engine.js') : null);

  if (!Engine) {
    throw new Error('IndicatorsEngine must be loaded before StrategyTesterEngine');
  }

  // --- Shared Signal Helpers (Strictly Causal) ---

  function makeSignalArrays(n) {
    return {
      buySignals: new Array(n).fill(false),
      sellSignals: new Array(n).fill(false),
      closeSignals: new Array(n).fill(false)
    };
  }

  function applyCrossSignals(seriesA, seriesB, out) {
    const n = out.buySignals.length;
    for (let i = 1; i < n; i++) {
      const a0 = seriesA[i - 1], a1 = seriesA[i];
      const b0 = seriesB[i - 1], b1 = seriesB[i];
      if (a0 == null || a1 == null || b0 == null || b1 == null || isNaN(a0) || isNaN(a1) || isNaN(b0) || isNaN(b1)) continue;
      if (a1 > b1 && a0 <= b0) out.buySignals[i] = true;
      if (a1 < b1 && a0 >= b0) out.sellSignals[i] = true;
    }
  }

  function applyLevelCrossSignals(series, buyLevel, sellLevel, out, mode = 'reversal') {
    const n = out.buySignals.length;
    for (let i = 1; i < n; i++) {
      const prev = series[i - 1], cur = series[i];
      if (prev == null || cur == null || isNaN(prev) || isNaN(cur)) continue;
      if (mode === 'midline') {
        if (cur > buyLevel && prev <= buyLevel) out.buySignals[i] = true;
        if (cur < sellLevel && prev >= sellLevel) out.sellSignals[i] = true;
      } else {
        // Reversal: cross back above oversold / back below overbought
        if (cur > buyLevel && prev <= buyLevel) out.buySignals[i] = true;
        if (cur < sellLevel && prev >= sellLevel) out.sellSignals[i] = true;
      }
    }
  }

  function applySlopeSignals(series, out) {
    const n = out.buySignals.length;
    let prevDir = 0;
    for (let i = 1; i < n; i++) {
      const prev = series[i - 1], cur = series[i];
      if (prev == null || cur == null || isNaN(prev) || isNaN(cur) || cur === prev) continue;
      const dir = cur > prev ? 1 : -1;
      if (prevDir !== 0 && dir !== prevDir) {
        if (dir === 1) out.buySignals[i] = true;
        else out.sellSignals[i] = true;
      }
      prevDir = dir;
    }
  }

  function applyBandSignals(closes, upper, lower, middle, mode, out) {
    const n = closes.length;
    for (let i = 1; i < n; i++) {
      const c0 = closes[i - 1], c1 = closes[i];
      const u0 = upper[i - 1], u1 = upper[i];
      const l0 = lower[i - 1], l1 = lower[i];
      const m0 = middle ? middle[i - 1] : null;
      const m1 = middle ? middle[i] : null;
      if (mode === 'breakout') {
        if (u0 != null && u1 != null && c1 > u1 && c0 <= u0) out.buySignals[i] = true;
        if (l0 != null && l1 != null && c1 < l1 && c0 >= l0) out.sellSignals[i] = true;
      } else if (mode === 'midline_cross' && m0 != null && m1 != null) {
        if (c1 > m1 && c0 <= m0) out.buySignals[i] = true;
        if (c1 < m1 && c0 >= m0) out.sellSignals[i] = true;
      } else {
        // Mean reversion: bounce back inside lower/upper band
        if (l0 != null && l1 != null && c1 > l1 && c0 <= l0) out.buySignals[i] = true;
        if (u0 != null && u1 != null && c1 < u1 && c0 >= u0) out.sellSignals[i] = true;
      }
    }
  }

  function buildCausalHtfCandles(candles, higherTF) {
    if (Engine && typeof Engine.buildCausalHtfCandles === 'function') {
      return Engine.buildCausalHtfCandles(candles, higherTF);
    }
    const raw = String(higherTF || '').trim();
    const low = raw.toLowerCase();
    const tfSec = Engine.getTfSeconds ? Engine.getTfSeconds(higherTF) : 3600;
    const getBucketStart = (t) => {
      if (raw === '1M' || low === '1mo' || low === '1month') {
        const dt = new Date(t * 1000);
        return Math.floor(Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth(), 1) / 1000);
      }
      if (raw === '3M') {
        const dt = new Date(t * 1000);
        return Math.floor(Date.UTC(dt.getUTCFullYear(), Math.floor(dt.getUTCMonth() / 3) * 3, 1) / 1000);
      }
      if (raw === '1W' || low === '1w' || low === 'w') {
        return Math.floor((t + 259200) / 604800) * 604800 - 259200;
      }
      return Math.floor(t / tfSec) * tfSec;
    };
    const buckets = [];
    let curBucket = null;
    let curBucketKey = null;
    for (let i = 0; i < candles.length; i++) {
      const c = candles[i];
      const key = getBucketStart(Number(c.time));
      if (curBucketKey !== key) {
        if (curBucket) buckets.push(curBucket);
        curBucketKey = key;
        curBucket = {
          time: key,
          open: Number(c.open),
          high: Number(c.high),
          low: Number(c.low),
          close: Number(c.close),
          volume: Number(c.volume || 0)
        };
      } else {
        curBucket.high = Math.max(curBucket.high, Number(c.high));
        curBucket.low = Math.min(curBucket.low, Number(c.low));
        curBucket.close = Number(c.close);
        curBucket.volume += Number(c.volume || 0);
      }
    }
    if (curBucket) buckets.push(curBucket);
    return buckets;
  }

  function mapShapeSignals(res, n, out) {
    let found = false;
    if (res && Array.isArray(res.buySignals) && Array.isArray(res.sellSignals)) {
      for (let i = 0; i < n; i++) {
        if (res.buySignals[i]) { out.buySignals[i] = true; found = true; }
        if (res.sellSignals[i]) { out.sellSignals[i] = true; found = true; }
        if (res.closeSignals && res.closeSignals[i]) { out.closeSignals[i] = true; found = true; }
      }
      if (found) return true;
    }
    if (res && Array.isArray(res.shapes)) {
      for (const shp of res.shapes) {
        if (!shp || !Array.isArray(shp.conditions)) continue;
        const txt = String(shp.text || '').toUpperCase();
        const hasBuy = /\b(?:BUY|LONG|BULL|DIP|DCA)\b/.test(txt);
        const hasSell = /\b(?:SELL|SHORT|BEAR|TP\d*|TAKE\s*PROFIT|PROFIT|TATTOO)\b/.test(txt);
        let isBuy = hasBuy && !hasSell;
        let isSell = hasSell && !hasBuy;
        if (!isBuy && !isSell) {
          isBuy = shp.location === 'belowbar' || shp.color === '#10b981';
          isSell = !isBuy && (shp.location === 'abovebar' || shp.color === '#ef4444');
        }
        for (let i = 0; i < n && i < shp.conditions.length; i++) {
          if (shp.conditions[i]) {
            if (isBuy) { out.buySignals[i] = true; found = true; }
            if (isSell) { out.sellSignals[i] = true; found = true; }
          }
        }
      }
    }
    return found;
  }

  function rollingPocSeries(candles, lookback, numBins) {
    const n = candles.length;
    const pocs = new Array(n).fill(null);
    const lb = Math.max(15, Math.min(300, Math.round(Number(lookback) || 60)));
    const bins = Math.max(10, Math.min(60, Math.round(Number(numBins) || 24)));
    for (let i = Math.min(15, n); i < n; i++) {
      const start = Math.max(0, i - lb + 1);
      const slice = candles.slice(start, i + 1);
      const vpvr = Engine.computeVPVR(slice, bins);
      pocs[i] = vpvr ? vpvr.pocPrice : null;
    }
    return pocs;
  }

  // --- Reusable Strategy Builders for All 72 Indicators ---

  function makeMaConfig({ id, name, category = 'overlay', maKind, defaultLen, defaultSlowLen = 50 }) {
    return {
      id,
      mappingId: id,
      type: maKind.toUpperCase(),
      name,
      category,
      signalModes: [
        { id: 'price_cross', label: 'ფასის კვეთა (Price Cross)' },
        { id: 'slope_flip', label: 'დახრილობის შეცვლა (Slope Flip)' },
        { id: 'dual_cross', label: 'Fast / Slow კვეთა (Dual MA)' }
      ],
      params: [
        { id: 'length', label: 'Period', type: 'number', def: defaultLen, min: 2, max: 400, step: 1 },
        { id: 'slowLength', label: 'Slow (Dual)', type: 'number', def: defaultSlowLen, min: 5, max: 500, step: 1 }
      ],
      computeSignals(candles, params, signalMode) {
        const n = candles.length;
        const out = makeSignalArrays(n);
        const closes = Engine.getCloses(candles);
        const len = Math.max(2, Math.round(Number(params.length) || defaultLen));
        const slowLen = Math.max(len + 1, Math.round(Number(params.slowLength) || defaultSlowLen));
        const calcFn = maKind === 'sma' ? Engine.sma : (maKind === 'wma' ? Engine.wma : (maKind === 'hma' ? Engine.hma : Engine.ema));
        const ma = calcFn(closes, len);
        if (signalMode === 'slope_flip') {
          applySlopeSignals(ma, out);
        } else if (signalMode === 'dual_cross') {
          const slowMa = calcFn(closes, slowLen);
          applyCrossSignals(ma, slowMa, out);
        } else {
          applyCrossSignals(closes, ma, out);
        }
        return out;
      }
    };
  }

  function makeOscConfig({ id, name, category = 'oscillator', kind, defaultLen = 14, defaultOs = 30, defaultOb = 70, defaultMid = 50, minVal = 0, maxVal = 100 }) {
    const modes = [
      { id: 'reversal', label: `OS/OB შებრუნება (${defaultOs}/${defaultOb})` },
      { id: 'midline', label: `შუა ხაზის კვეთა (${defaultMid})` }
    ];
    if (kind === 'stoch' || kind === 'stoch_rsi' || kind === 'kdj') {
      modes.unshift({ id: 'signal_cross', label: '%K / %D (Signal) კვეთა' });
    }
    const params = [];
    if (kind === 'stoch_rsi') {
      params.push(
        { id: 'rsiPeriod', label: 'RSI Len', type: 'number', def: 14, min: 2, max: 100, step: 1 },
        { id: 'stochPeriod', label: 'Stoch Len', type: 'number', def: 14, min: 2, max: 100, step: 1 },
        { id: 'kSmooth', label: '%K Smooth', type: 'number', def: 3, min: 1, max: 30, step: 1 },
        { id: 'dSmooth', label: '%D Smooth', type: 'number', def: 3, min: 1, max: 30, step: 1 }
      );
    } else if (kind === 'stoch') {
      params.push(
        { id: 'period', label: 'Period', type: 'number', def: 14, min: 2, max: 100, step: 1 },
        { id: 'smoothK', label: '%K Smooth', type: 'number', def: 3, min: 1, max: 30, step: 1 },
        { id: 'smoothD', label: '%D Smooth', type: 'number', def: 3, min: 1, max: 30, step: 1 }
      );
    } else if (kind === 'kdj') {
      params.push(
        { id: 'period', label: 'Period', type: 'number', def: 9, min: 2, max: 100, step: 1 },
        { id: 'signal', label: 'Signal', type: 'number', def: 3, min: 1, max: 30, step: 1 }
      );
    } else {
      params.push({ id: 'length', label: 'Period', type: 'number', def: defaultLen, min: 2, max: 200, step: 1 });
    }
    params.push(
      { id: 'oversold', label: 'Oversold', type: 'number', def: defaultOs, min: minVal, max: maxVal, step: 5 },
      { id: 'overbought', label: 'Overbought', type: 'number', def: defaultOb, min: minVal, max: maxVal, step: 5 }
    );

    return {
      id,
      mappingId: id,
      type: kind.toUpperCase(),
      name,
      category,
      signalModes: modes,
      params,
      computeSignals(candles, p, signalMode) {
        const n = candles.length;
        const out = makeSignalArrays(n);
        const closes = Engine.getCloses(candles);
        const os = Number(p.oversold !== undefined ? p.oversold : defaultOs);
        const ob = Number(p.overbought !== undefined ? p.overbought : defaultOb);
        let mainSeries = null;
        let sigSeries = null;

        if (kind === 'rsi') {
          mainSeries = Engine.rsi(closes, Math.max(2, Math.round(Number(p.length) || 14)));
        } else if (kind === 'cci') {
          mainSeries = Engine.cci(candles, Math.max(2, Math.round(Number(p.length) || 20)));
        } else if (kind === 'williams_r') {
          mainSeries = Engine.williamsR(candles, Math.max(2, Math.round(Number(p.length) || 14)));
        } else if (kind === 'mfi') {
          mainSeries = Engine.mfi(candles, Math.max(2, Math.round(Number(p.length) || 14)));
        } else if (kind === 'stoch') {
          const res = Engine.stochastic(candles, Math.round(Number(p.period) || 14), Math.round(Number(p.smoothK) || 3), Math.round(Number(p.smoothD) || 3));
          mainSeries = res.k;
          sigSeries = res.d;
        } else if (kind === 'stoch_rsi') {
          const res = Engine.stochRsi(closes, Math.round(Number(p.rsiPeriod) || 14), Math.round(Number(p.stochPeriod) || 14), Math.round(Number(p.kSmooth) || 3), Math.round(Number(p.dSmooth) || 3));
          mainSeries = res.k;
          sigSeries = res.d;
        } else if (kind === 'kdj') {
          const res = Engine.kdj(candles, Math.round(Number(p.period) || 9), Math.round(Number(p.signal) || 3));
          mainSeries = res.j;
          sigSeries = res.d;
        }

        if (!mainSeries) return out;
        if (signalMode === 'signal_cross' && sigSeries) {
          applyCrossSignals(mainSeries, sigSeries, out);
        } else if (signalMode === 'midline') {
          applyLevelCrossSignals(mainSeries, defaultMid, defaultMid, out, 'midline');
        } else {
          applyLevelCrossSignals(mainSeries, os, ob, out, 'reversal');
        }
        return out;
      }
    };
  }

  function makeCustomOscConfig({ id, type, name, calcFn, defaultOs = 25, defaultOb = 75, mid = 50, params = [] }) {
    return {
      id,
      mappingId: id,
      type,
      name,
      category: 'custom',
      signalModes: [
        { id: 'native_or_threshold', label: 'OS/OB ზღვრები + Native სიგნალები' },
        { id: 'thresholds', label: `მორგებული OS/OB ზღვრები (${defaultOs}/${defaultOb})` },
        { id: 'midline', label: `შუა ხაზის (${mid}) კვეთა` },
        { id: 'slope', label: 'იმპულსის მიმართულების ცვლა' }
      ],
      params: [
        ...params,
        { id: 'osLevel', label: 'Oversold', type: 'number', def: defaultOs, min: -10, max: 100, step: 1 },
        { id: 'obLevel', label: 'Overbought', type: 'number', def: defaultOb, min: 0, max: 200, step: 1 }
      ],
      computeSignals(candles, p, signalMode) {
        const n = candles.length;
        const out = makeSignalArrays(n);
        const res = calcFn(candles, p);
        if (!res || res.success === false) return out;

        const mainSeries = res.plots && res.plots[0] ? res.plots[0].series : null;
        const os = Number(p.osLevel !== undefined ? p.osLevel : defaultOs);
        const ob = Number(p.obLevel !== undefined ? p.obLevel : defaultOb);

        if (signalMode === 'thresholds' && mainSeries) {
          applyLevelCrossSignals(mainSeries, os, ob, out, 'reversal');
          return out;
        }
        if (signalMode === 'midline' && mainSeries) {
          applyLevelCrossSignals(mainSeries, mid, mid, out, 'midline');
          return out;
        }
        if (signalMode === 'slope' && mainSeries) {
          applySlopeSignals(mainSeries, out);
          return out;
        }
        const hadShapes = mapShapeSignals(res, n, out);
        if (!hadShapes && mainSeries) {
          applyLevelCrossSignals(mainSeries, os, ob, out, 'reversal');
        }
        return out;
      }
    };
  }

  // --- Full 72-Indicator Strategy Registry ---

  const INDICATOR_STRATEGY_REGISTRY = [
    // === Overlays (34) ===
    {
      id: 'ind-apex-cycle',
      mappingId: 'ind-apex-cycle',
      type: 'APEX_CYCLE',
      name: '⚡ Apex Cycle Adaptive',
      category: 'custom',
      signalModes: [
        { id: 'native', label: 'Adaptive Chandelier / Intraday Signals' }
      ],
      params: [
        { id: 'fastLen', label: 'Fast EMA', type: 'number', def: 16, min: 3, max: 100, step: 1 },
        { id: 'slowLen', label: 'Slow EMA', type: 'number', def: 50, min: 10, max: 300, step: 1 },
        { id: 'longTrail', label: 'Trail ATR', type: 'number', def: 4.5, min: 1.0, max: 12.0, step: 0.5 },
        { id: 'euphoriaTrail', label: 'Mom Trail', type: 'number', def: 5.5, min: 1.0, max: 15.0, step: 0.5 },
        { id: 'shortTrail', label: 'Short ATR', type: 'number', def: 2.8, min: 1.0, max: 10.0, step: 0.2 },
        { id: 'hmaLen', label: 'HMA Len', type: 'number', def: 34, min: 5, max: 150, step: 1 },
        { id: 'allowShort', label: 'Allow Short', type: 'boolean', def: true }
      ],
      computeSignals(candles, p) {
        const n = candles.length;
        const out = makeSignalArrays(n);
        const res = Engine.calculateApexCycle(candles, p);
        if (res && res.success) {
          mapShapeSignals(res, n, out);
        }
        return out;
      }
    },
    {
      id: 'ind-gaussian',
      mappingId: 'ind-gaussian',
      type: 'GAUSSIAN',
      name: 'Gaussian Channel (144, 4, 1.414)',
      category: 'overlay',
      signalModes: [
        { id: 'breakout', label: 'არხის გარღვევა (Band Breakout)' },
        { id: 'trend_flip', label: 'არხის ფერის/მიმართულების ცვლა' },
        { id: 'midline_cross', label: 'შუა ფილტრის კვეთა' }
      ],
      params: [
        { id: 'period', label: 'Period', type: 'number', def: 144, min: 10, max: 400, step: 2 },
        { id: 'poles', label: 'Poles', type: 'select', def: 4, options: [1, 2, 3, 4] },
        { id: 'mult', label: 'TR Mult', type: 'number', def: 1.414, min: 0.2, max: 6, step: 0.1 }
      ],
      computeSignals(candles, p, signalMode) {
        const n = candles.length;
        const out = makeSignalArrays(n);
        const closes = Engine.getCloses(candles);
        const gc = Engine.gaussianChannel(
          candles,
          Math.max(5, Math.round(Number(p.period) || 144)),
          Math.max(1, Math.min(4, Math.round(Number(p.poles) || 4))),
          Number(p.mult) || 1.414
        );
        if (signalMode === 'trend_flip') {
          for (let i = 1; i < n; i++) {
            if (gc.direction[i] === 1 && gc.direction[i - 1] !== 1) out.buySignals[i] = true;
            if (gc.direction[i] === -1 && gc.direction[i - 1] !== -1) out.sellSignals[i] = true;
          }
        } else {
          applyBandSignals(closes, gc.upper, gc.lower, gc.middle, signalMode === 'midline_cross' ? 'midline_cross' : 'breakout', out);
        }
        return out;
      }
    },
    {
      id: 'ind-supertrend',
      mappingId: 'ind-supertrend',
      type: 'SUPERTREND',
      name: 'SuperTrend (10, 3.0)',
      category: 'overlay',
      signalModes: [
        { id: 'trend_flip', label: 'ტრენდის ფლიპი (Direction Flip)' }
      ],
      params: [
        { id: 'atrPeriod', label: 'ATR Period', type: 'number', def: 10, min: 2, max: 100, step: 1 },
        { id: 'factor', label: 'Factor', type: 'number', def: 3.0, min: 0.5, max: 10, step: 0.25 }
      ],
      computeSignals(candles, p) {
        const n = candles.length;
        const out = makeSignalArrays(n);
        const st = Engine.supertrend(candles, Math.max(2, Math.round(Number(p.atrPeriod ?? p.period) || 10)), Number(p.factor) || 3.0);
        for (let i = 1; i < n; i++) {
          if (st.direction[i] === 1 && st.direction[i - 1] === -1) out.buySignals[i] = true;
          if (st.direction[i] === -1 && st.direction[i - 1] === 1) out.sellSignals[i] = true;
        }
        return out;
      }
    },
    {
      id: 'ind-ema-cross',
      mappingId: 'ind-ema-cross',
      type: 'EMA_CROSS',
      name: 'EMA 21/55 სიგნალი',
      category: 'overlay',
      signalModes: [
        { id: 'crossover', label: 'Fast / Slow კვეთა (Golden/Death Cross)' }
      ],
      params: [
        { id: 'fast', label: 'Fast EMA', type: 'number', def: 21, min: 2, max: 200, step: 1 },
        { id: 'slow', label: 'Slow EMA', type: 'number', def: 55, min: 5, max: 500, step: 1 }
      ],
      computeSignals(candles, p) {
        const n = candles.length;
        const out = makeSignalArrays(n);
        const closes = Engine.getCloses(candles);
        const fast = Engine.ema(closes, Math.max(2, Math.round(Number(p.fast) || 21)));
        const slow = Engine.ema(closes, Math.max(3, Math.round(Number(p.slow) || 55)));
        applyCrossSignals(fast, slow, out);
        return out;
      }
    },
    makeMaConfig({ id: 'ind-ema-20', name: 'EMA 20', maKind: 'ema', defaultLen: 20, defaultSlowLen: 50 }),
    makeMaConfig({ id: 'ind-ema-21', name: 'EMA 21', maKind: 'ema', defaultLen: 21, defaultSlowLen: 55 }),
    makeMaConfig({ id: 'ind-ema-50', name: 'EMA 50', maKind: 'ema', defaultLen: 50, defaultSlowLen: 200 }),
    makeMaConfig({ id: 'ind-ema-55', name: 'EMA 55', maKind: 'ema', defaultLen: 55, defaultSlowLen: 200 }),
    makeMaConfig({ id: 'ind-ema-200', name: 'EMA 200', maKind: 'ema', defaultLen: 200, defaultSlowLen: 300 }),
    makeMaConfig({ id: 'ind-sma-20', name: 'SMA 20', maKind: 'sma', defaultLen: 20, defaultSlowLen: 50 }),
    makeMaConfig({ id: 'ind-sma-50', name: 'SMA 50', maKind: 'sma', defaultLen: 50, defaultSlowLen: 200 }),
    makeMaConfig({ id: 'ind-sma-200', name: 'SMA 200', maKind: 'sma', defaultLen: 200, defaultSlowLen: 300 }),
    makeMaConfig({ id: 'ind-wma-20', name: 'WMA 20', maKind: 'wma', defaultLen: 20, defaultSlowLen: 50 }),
    makeMaConfig({ id: 'ind-hma-9', name: 'HMA 9', maKind: 'hma', defaultLen: 9, defaultSlowLen: 34 }),
    {
      id: 'ind-bb-20',
      mappingId: 'ind-bb-20',
      type: 'BB',
      name: 'Bollinger Bands (20, 2.0)',
      category: 'overlay',
      signalModes: [
        { id: 'mean_reversion', label: 'საზღვრიდან ასხლეტა (Mean Reversion)' },
        { id: 'breakout', label: 'საზღვრის გარღვევა (Band Breakout)' },
        { id: 'midline_cross', label: 'შუა SMA კვეთა' }
      ],
      params: [
        { id: 'length', label: 'Period', type: 'number', def: 20, min: 5, max: 200, step: 1 },
        { id: 'mult', label: 'StdDev Mult', type: 'number', def: 2.0, min: 0.5, max: 5, step: 0.25 }
      ],
      computeSignals(candles, p, signalMode) {
        const out = makeSignalArrays(candles.length);
        const closes = Engine.getCloses(candles);
        const bb = Engine.bollingerBands(closes, Math.max(2, Math.round(Number(p.length) || 20)), Number(p.mult) || 2.0);
        applyBandSignals(closes, bb.upper, bb.lower, bb.middle, signalMode, out);
        return out;
      }
    },
    {
      id: 'ind-keltner-20',
      mappingId: 'ind-keltner-20',
      type: 'KELTNER',
      name: 'Keltner Channels (20, 1.5)',
      category: 'overlay',
      signalModes: [
        { id: 'breakout', label: 'არხის გარღვევა (Breakout)' },
        { id: 'mean_reversion', label: 'არხიდან ასხლეტა (Reversion)' },
        { id: 'midline_cross', label: 'შუა EMA კვეთა' }
      ],
      params: [
        { id: 'length', label: 'Period', type: 'number', def: 20, min: 5, max: 200, step: 1 },
        { id: 'mult', label: 'ATR Mult', type: 'number', def: 1.5, min: 0.5, max: 6, step: 0.25 },
        { id: 'atrPeriod', label: 'ATR Period', type: 'number', def: 10, min: 2, max: 100, step: 1 }
      ],
      computeSignals(candles, p, signalMode) {
        const out = makeSignalArrays(candles.length);
        const closes = Engine.getCloses(candles);
        const kc = Engine.keltnerChannels(candles, Math.round(Number(p.length) || 20), Number(p.mult) || 1.5, Math.round(Number(p.atrPeriod) || 10));
        applyBandSignals(closes, kc.upper, kc.lower, kc.middle, signalMode, out);
        return out;
      }
    },
    {
      id: 'ind-donchian-20',
      mappingId: 'ind-donchian-20',
      type: 'DONCHIAN',
      name: 'Donchian Channels (20)',
      category: 'overlay',
      signalModes: [
        { id: 'breakout', label: 'Turtle გარღვევა (High/Low Breakout)' },
        { id: 'midline_cross', label: 'შუა ხაზის კვეთა' }
      ],
      params: [
        { id: 'length', label: 'Period', type: 'number', def: 20, min: 3, max: 200, step: 1 }
      ],
      computeSignals(candles, p, signalMode) {
        const n = candles.length;
        const out = makeSignalArrays(n);
        const closes = Engine.getCloses(candles);
        const dc = Engine.donchianChannels(candles, Math.max(3, Math.round(Number(p.length) || 20)));
        if (signalMode === 'midline_cross') {
          applyCrossSignals(closes, dc.middle, out);
        } else {
          // Turtle breakout: close crosses above previous bar's upper channel or below previous lower channel
          for (let i = 2; i < n; i++) {
            const prevU = dc.upper[i - 1], prevL = dc.lower[i - 1];
            if (prevU != null && closes[i] > prevU && closes[i - 1] <= (dc.upper[i - 2] ?? prevU)) out.buySignals[i] = true;
            if (prevL != null && closes[i] < prevL && closes[i - 1] >= (dc.lower[i - 2] ?? prevL)) out.sellSignals[i] = true;
          }
        }
        return out;
      }
    },
    {
      id: 'ind-vwap',
      mappingId: 'ind-vwap',
      type: 'VWAP',
      name: 'VWAP',
      category: 'overlay',
      signalModes: [
        { id: 'price_cross', label: 'ფასის VWAP კვეთა' },
        { id: 'slope_flip', label: 'VWAP დახრილობის ცვლა' }
      ],
      params: [],
      computeSignals(candles, _p, signalMode) {
        const out = makeSignalArrays(candles.length);
        const closes = Engine.getCloses(candles);
        const v = Engine.vwap(candles);
        if (signalMode === 'slope_flip') applySlopeSignals(v, out);
        else applyCrossSignals(closes, v, out);
        return out;
      }
    },
    {
      id: 'ind-sar',
      mappingId: 'ind-sar',
      type: 'SAR',
      name: 'Parabolic SAR (0.02, 0.2)',
      category: 'overlay',
      signalModes: [
        { id: 'sar_flip', label: 'SAR წერტილების შებრუნება (Trend Flip)' }
      ],
      params: [
        { id: 'step', label: 'Step', type: 'number', def: 0.02, min: 0.005, max: 0.2, step: 0.005 },
        { id: 'maxStep', label: 'Max Step', type: 'number', def: 0.2, min: 0.05, max: 0.8, step: 0.05 }
      ],
      computeSignals(candles, p) {
        const n = candles.length;
        const out = makeSignalArrays(n);
        const sarRaw = Engine.parabolicSar(candles, Number(p.step) || 0.02, Number(p.maxStep) || 0.2);
        const sar = Array.isArray(sarRaw)
          ? sarRaw.map(pt => (pt && typeof pt === 'object' ? pt.sar : pt))
          : [];
        const closes = Engine.getCloses(candles);
        applyCrossSignals(closes, sar, out);
        return out;
      }
    },
    {
      id: 'ind-ichimoku',
      mappingId: 'ind-ichimoku',
      type: 'ICHIMOKU',
      name: 'Ichimoku Cloud (9, 26, 52)',
      category: 'overlay',
      signalModes: [
        { id: 'tk_cross', label: 'Tenkan / Kijun კვეთა (TK Cross)' },
        { id: 'kumo_breakout', label: 'ღრუბლის გარღვევა (Kumo Breakout)' }
      ],
      params: [
        { id: 'conversionPeriods', label: 'Tenkan', type: 'number', def: 9, min: 2, max: 50, step: 1 },
        { id: 'basePeriods', label: 'Kijun', type: 'number', def: 26, min: 5, max: 100, step: 1 },
        { id: 'spanPeriods', label: 'Span B', type: 'number', def: 52, min: 10, max: 200, step: 1 }
      ],
      computeSignals(candles, p, signalMode) {
        const n = candles.length;
        const out = makeSignalArrays(n);
        const ichi = Engine.ichimoku(
          candles,
          Math.round(Number(p.conversionPeriods) || 9),
          Math.round(Number(p.basePeriods) || 26),
          Math.round(Number(p.spanPeriods) || 52),
          Math.round(Number(p.basePeriods) || 26)
        );
        if (signalMode === 'kumo_breakout') {
          const disp = ichi.displacement || 26;
          const closes = Engine.getCloses(candles);
          for (let i = disp + 1; i < n; i++) {
            const a0 = ichi.spanA[i - disp - 1], b0 = ichi.spanB[i - disp - 1];
            const a1 = ichi.spanA[i - disp], b1 = ichi.spanB[i - disp];
            if (a0 == null || b0 == null || a1 == null || b1 == null) continue;
            const top0 = Math.max(a0, b0), bot0 = Math.min(a0, b0);
            const top1 = Math.max(a1, b1), bot1 = Math.min(a1, b1);
            if (closes[i] > top1 && closes[i - 1] <= top0) out.buySignals[i] = true;
            if (closes[i] < bot1 && closes[i - 1] >= bot0) out.sellSignals[i] = true;
          }
        } else {
          applyCrossSignals(ichi.tenkan, ichi.kijun, out);
        }
        return out;
      }
    },
    {
      id: 'ind-pivots',
      mappingId: 'ind-pivots',
      type: 'PIVOTS',
      name: 'Auto Pivot Points (Key S/R)',
      category: 'overlay',
      signalModes: [
        { id: 'causal_breakout', label: 'დადასტურებული Pivot გარღვევა' }
      ],
      params: [
        { id: 'leftBars', label: 'Left Bars', type: 'number', def: 8, min: 2, max: 30, step: 1 },
        { id: 'rightBars', label: 'Right Bars', type: 'number', def: 8, min: 2, max: 30, step: 1 }
      ],
      computeSignals(candles, p) {
        const n = candles.length;
        const out = makeSignalArrays(n);
        const lb = Math.max(2, Math.round(Number(p.leftBars) || 8));
        const rb = Math.max(2, Math.round(Number(p.rightBars) || 8));
        const pivots = Engine.pivotPoints(candles, lb, rb).slice().sort((a, b) => a.index - b.index);
        let pPtr = 0;
        let lastRes = null;
        let lastSup = null;
        for (let i = 1; i < n; i++) {
          while (pPtr < pivots.length && (pivots[pPtr].index + rb) <= i) {
            const pv = pivots[pPtr++];
            if (pv.type === 'HIGH') lastRes = pv.price;
            else if (pv.type === 'LOW') lastSup = pv.price;
          }
          const c0 = Number(candles[i - 1].close), c1 = Number(candles[i].close);
          if (lastRes !== null && c1 > lastRes && c0 <= lastRes) out.buySignals[i] = true;
          if (lastSup !== null && c1 < lastSup && c0 >= lastSup) out.sellSignals[i] = true;
        }
        return out;
      }
    },
    {
      id: 'ind-vpvr',
      mappingId: 'ind-vpvr',
      type: 'VPVR',
      name: 'VPVR (Volume Profile Visible Range)',
      category: 'overlay',
      signalModes: [
        { id: 'poc_cross', label: 'Rolling POC კვეთა (Breakout)' }
      ],
      params: [
        { id: 'lookback', label: 'POC Window', type: 'number', def: 60, min: 20, max: 300, step: 10 },
        { id: 'numBins', label: 'Bins', type: 'number', def: 24, min: 10, max: 50, step: 2 }
      ],
      computeSignals(candles, p) {
        const out = makeSignalArrays(candles.length);
        const closes = Engine.getCloses(candles);
        const pocs = rollingPocSeries(candles, p.lookback || 60, p.numBins || 24);
        applyCrossSignals(closes, pocs, out);
        return out;
      }
    },
    {
      id: 'ind-ob-walls',
      mappingId: 'ind-ob-walls',
      type: 'OB_WALLS',
      name: 'Orderbook Liquidity Walls',
      category: 'overlay',
      signalModes: [
        { id: 'volume_imbalance', label: 'High-Volume Absorption Wall Reversal' }
      ],
      params: [
        { id: 'volMult', label: 'Wall Vol ×', type: 'number', def: 1.8, min: 1.1, max: 5, step: 0.1 },
        { id: 'len', label: 'Avg Len', type: 'number', def: 20, min: 5, max: 100, step: 5 }
      ],
      computeSignals(candles, p) {
        const n = candles.length;
        const out = makeSignalArrays(n);
        const vols = Engine.getVolumes(candles);
        const len = Math.max(5, Math.round(Number(p.len) || 20));
        const mult = Number(p.volMult) || 1.8;
        const volSma = Engine.sma(vols, len);
        for (let i = len; i < n; i++) {
          if (!volSma[i] || vols[i] < volSma[i] * mult) continue;
          const c = candles[i];
          const range = Math.max(1e-9, Number(c.high) - Number(c.low));
          const lowerWick = (Math.min(Number(c.open), Number(c.close)) - Number(c.low)) / range;
          const upperWick = (Number(c.high) - Math.max(Number(c.open), Number(c.close))) / range;
          if (lowerWick >= 0.45 && Number(c.close) >= Number(c.open)) out.buySignals[i] = true;
          else if (upperWick >= 0.45 && Number(c.close) <= Number(c.open)) out.sellSignals[i] = true;
        }
        return out;
      }
    },
    {
      id: 'ind-liquidity-map',
      mappingId: 'ind-liquidity-map',
      type: 'LIQUIDITY_MAP',
      name: '🧲 Liquidity & Liquidation Map',
      category: 'custom',
      signalModes: [
        { id: 'sweep_reversal', label: 'ლიკვიდობის Sweep & Reversal' }
      ],
      params: [
        { id: 'lookbackBars', label: 'Lookback', type: 'number', def: 30, min: 10, max: 180, step: 5 },
        { id: 'wickRatio', label: 'Sweep Wick', type: 'number', def: 0.4, min: 0.15, max: 0.8, step: 0.05 }
      ],
      computeSignals(candles, p) {
        const n = candles.length;
        const out = makeSignalArrays(n);
        const lb = Math.max(10, Math.round(Number(p.lookbackBars) || 30));
        const wickMin = Number(p.wickRatio) || 0.4;
        for (let i = lb; i < n; i++) {
          let prevHi = -Infinity, prevLo = Infinity;
          for (let k = i - lb; k < i; k++) {
            if (Number(candles[k].high) > prevHi) prevHi = Number(candles[k].high);
            if (Number(candles[k].low) < prevLo) prevLo = Number(candles[k].low);
          }
          const c = candles[i];
          const range = Math.max(1e-9, Number(c.high) - Number(c.low));
          const lowerWick = (Math.min(Number(c.open), Number(c.close)) - Number(c.low)) / range;
          const upperWick = (Number(c.high) - Math.max(Number(c.open), Number(c.close))) / range;
          if (Number(c.low) < prevLo && Number(c.close) > prevLo && lowerWick >= wickMin) out.buySignals[i] = true;
          if (Number(c.high) > prevHi && Number(c.close) < prevHi && upperWick >= wickMin) out.sellSignals[i] = true;
        }
        return out;
      }
    },
    {
      id: 'ind-ema21-div',
      mappingId: 'ind-ema21-div',
      type: 'EMA21_DIV',
      name: '🎯 EMA 21 Stretch & Divergence',
      category: 'custom',
      signalModes: [
        { id: 'both', label: 'TP1/SELL DIV + DIP1/BUY DIV (ყველა)' },
        { id: 'div_only', label: 'მხოლოდ დივერგენციები (BUY/SELL DIV)' },
        { id: 'extreme_only', label: 'მხოლოდ ექსტრემუმები (DIP1 / TP1)' }
      ],
      params: [
        { id: 'emaLength', label: 'EMA Len', type: 'number', def: 21, min: 5, max: 100, step: 1 },
        { id: 'lookback', label: 'Lookback', type: 'number', def: 180, min: 40, max: 400, step: 10 },
        { id: 'extremePercentile', label: 'Extreme %', type: 'number', def: 90, min: 70, max: 98, step: 2 },
        { id: 'minDivDropPct', label: 'Div Drop %', type: 'number', def: 12, min: 4, max: 40, step: 2 }
      ],
      computeSignals(candles, p, signalMode) {
        const n = candles.length;
        const out = makeSignalArrays(n);
        const res = Engine.calculateEmaStretchDivergence(candles, p);
        if (!res || !res.success) return out;
        for (let i = 0; i < n; i++) {
          const isDip = !!res.dip1Signals?.[i];
          const isBuyDiv = !!res.buyDivSignals?.[i];
          const isTp1 = !!res.tp1Signals?.[i];
          const isSellDiv = !!res.sellDivSignals?.[i];
          if (signalMode === 'div_only') {
            if (isBuyDiv) out.buySignals[i] = true;
            if (isSellDiv) out.sellSignals[i] = true;
          } else if (signalMode === 'extreme_only') {
            if (isDip) out.buySignals[i] = true;
            if (isTp1) out.sellSignals[i] = true;
          } else {
            if (isDip || isBuyDiv) out.buySignals[i] = true;
            if (isTp1 || isSellDiv) out.sellSignals[i] = true;
          }
        }
        return out;
      }
    },
    {
      id: 'ind-smc-pro',
      mappingId: 'ind-smc-pro',
      type: 'SMC_PRO',
      name: '🏛️ Smart Money Concepts (OB+FVG+BOS)',
      category: 'custom',
      signalModes: [
        { id: 'bos_choch', label: 'BOS + CHoCH სტრუქტურის გარღვევა' },
        { id: 'choch_only', label: 'მხოლოდ CHoCH (ტრენდის შეცვლა)' }
      ],
      params: [
        { id: 'swingLength', label: 'Swing Len', type: 'number', def: 5, min: 2, max: 20, step: 1 }
      ],
      computeSignals(candles, p, signalMode) {
        const n = candles.length;
        const out = makeSignalArrays(n);
        const res = Engine.calculateSmartMoneyConcepts(candles, p);
        const events = Array.isArray(res?.allStructureEvents) ? res.allStructureEvents : res?.structureEvents;
        if (!res || !res.success || !Array.isArray(events)) return out;
        for (const ev of events) {
          if (!ev || ev.toBar == null || ev.toBar < 0 || ev.toBar >= n) continue;
          if (signalMode === 'choch_only' && ev.type !== 'CHoCH') continue;
          if (ev.side === 'BULL') out.buySignals[ev.toBar] = true;
          else if (ev.side === 'BEAR') out.sellSignals[ev.toBar] = true;
        }
        return out;
      }
    },
    {
      id: 'ind-anchored-vwap',
      mappingId: 'ind-anchored-vwap',
      type: 'ANCHORED_VWAP',
      name: '⚓ Auto-Anchored Swing VWAP',
      category: 'custom',
      signalModes: [
        { id: 'vwap_cross', label: 'Causal Swing VWAP კვეთა' }
      ],
      params: [
        { id: 'pivotLen', label: 'Swing Bars', type: 'number', def: 10, min: 3, max: 40, step: 1 }
      ],
      computeSignals(candles, p) {
        const n = candles.length;
        const out = makeSignalArrays(n);
        const pb = Math.max(3, Math.round(Number(p.pivotLen) || 10));
        const pivots = Engine.pivotPoints(candles, pb, pb).slice().sort((a, b) => a.index - b.index);
        let pPtr = 0;
        let cumPV = 0, cumV = 0;
        const avwap = new Array(n).fill(null);
        for (let i = 0; i < n; i++) {
          let resetAnchor = false;
          while (pPtr < pivots.length && (pivots[pPtr].index + pb) <= i) {
            pPtr++;
            resetAnchor = true;
          }
          if (resetAnchor) {
            cumPV = 0;
            cumV = 0;
            const anchorStart = pivots[pPtr - 1].index;
            for (let k = anchorStart; k <= i; k++) {
              const tp = (Number(candles[k].high) + Number(candles[k].low) + Number(candles[k].close)) / 3;
              const v = Math.max(1, Number(candles[k].volume || 1));
              cumPV += tp * v;
              cumV += v;
            }
          } else {
            const tp = (Number(candles[i].high) + Number(candles[i].low) + Number(candles[i].close)) / 3;
            const v = Math.max(1, Number(candles[i].volume || 1));
            cumPV += tp * v;
            cumV += v;
          }
          avwap[i] = cumV > 0 ? cumPV / cumV : null;
        }
        applyCrossSignals(Engine.getCloses(candles), avwap, out);
        return out;
      }
    },
    {
      id: 'ind-mtf-ema',
      mappingId: 'ind-mtf-ema',
      type: 'MTF_EMA',
      name: 'MTF EMA',
      category: 'mtf',
      signalModes: [
        { id: 'price_cross', label: 'ფასის MTF EMA კვეთა' },
        { id: 'slope_flip', label: 'MTF EMA მიმართულების ცვლა' }
      ],
      params: [
        { id: 'period', label: 'EMA Len', type: 'number', def: 50, min: 2, max: 300, step: 1 },
        { id: 'higherTF', label: 'Higher TF', type: 'select', def: '4h', options: ['1h', '4h', '1D', '1W'] }
      ],
      computeSignals(candles, p, signalMode, context) {
        const out = makeSignalArrays(candles.length);
        const htf = String(p.higherTF || '4h');
        const htfCandles = (context?.mtfCandles && context.mtfCandles[htf]) || buildCausalHtfCandles(candles, htf);
        const series = Engine.calculateMtfEma(candles, htfCandles, Math.max(2, Math.round(Number(p.period) || 50)), htf);
        if (!series) return out;
        if (signalMode === 'slope_flip') applySlopeSignals(series, out);
        else applyCrossSignals(Engine.getCloses(candles), series, out);
        return out;
      }
    },
    {
      id: 'ind-mtf-radar',
      mappingId: 'ind-mtf-radar',
      type: 'MTF_RADAR',
      name: '📡 Multi-TF Confluence Radar',
      category: 'mtf',
      signalModes: [
        { id: 'confluence', label: 'მრავალ-TF კონფლუენსი (HTF EMA + RSI)' }
      ],
      params: [
        { id: 'htf1', label: 'TF 1', type: 'select', def: '4h', options: ['1h', '4h', '1D', '1W'] },
        { id: 'htf2', label: 'TF 2', type: 'select', def: '1D', options: ['4h', '1D', '1W', '1M'] }
      ],
      computeSignals(candles, p, _m, context) {
        const n = candles.length;
        const out = makeSignalArrays(n);
        const tf1 = String(p.htf1 || '4h');
        const tf2 = String(p.htf2 || '1D');
        const c1 = (context?.mtfCandles?.[tf1]) || buildCausalHtfCandles(candles, tf1);
        const c2 = (context?.mtfCandles?.[tf2]) || buildCausalHtfCandles(candles, tf2);
        const ema1 = Engine.calculateMtfEma(candles, c1, 20, tf1) || [];
        const ema2 = Engine.calculateMtfEma(candles, c2, 20, tf2) || [];
        const rsi1 = Engine.calculateMtfRsi(candles, c1, 14, tf1) || [];
        let prevState = 0;
        for (let i = 1; i < n; i++) {
          const px = Number(candles[i].close);
          if (ema1[i] == null || ema2[i] == null || rsi1[i] == null) continue;
          const bull = px > ema1[i] && px > ema2[i] && rsi1[i] > 50;
          const bear = px < ema1[i] && px < ema2[i] && rsi1[i] < 50;
          const curState = bull ? 1 : (bear ? -1 : 0);
          if (curState === 1 && prevState !== 1) out.buySignals[i] = true;
          if (curState === -1 && prevState !== -1) out.sellSignals[i] = true;
          prevState = curState;
        }
        return out;
      }
    },
    {
      id: 'ind-mc-a',
      mappingId: 'ind-mc-a',
      type: 'MC_A',
      name: '🔮 Market Cipher A',
      category: 'custom',
      signalModes: [
        { id: 'all', label: 'Green Dot + Blue Triangle / Blood Diamond' },
        { id: 'ribbon_cross', label: 'EMA Ribbon Bull/Bear Flip' }
      ],
      params: [],
      computeSignals(candles, p, signalMode) {
        const n = candles.length;
        const out = makeSignalArrays(n);
        const res = Engine.calculateMarketCipherA(candles, p);
        if (!res || !res.success) return out;
        if (signalMode === 'ribbon_cross') {
          for (let i = 1; i < n; i++) {
            if (res.ribbonBull?.[i] && !res.ribbonBull?.[i - 1]) out.buySignals[i] = true;
            if (!res.ribbonBull?.[i] && res.ribbonBull?.[i - 1]) out.sellSignals[i] = true;
          }
        } else {
          for (let i = 0; i < n; i++) {
            if (res.greenDot?.[i] || res.blueTriangle?.[i]) out.buySignals[i] = true;
            if (res.redDiamond?.[i] || res.bloodDiamond?.[i] || res.yellowX?.[i]) out.sellSignals[i] = true;
          }
        }
        return out;
      }
    },
    {
      id: 'ind-mc-sr',
      mappingId: 'ind-mc-sr',
      type: 'MC_SR',
      name: '📏 Market Cipher SR',
      category: 'custom',
      signalModes: [
        { id: 'sr_bounce', label: 'Support/Resistance + Session VWAP' }
      ],
      params: [
        { id: 'pivotLen', label: 'Pivot Len', type: 'number', def: 8, min: 3, max: 30, step: 1 }
      ],
      computeSignals(candles, p) {
        const n = candles.length;
        const out = makeSignalArrays(n);
        const res = Engine.calculateMarketCipherSR(candles, p);
        if (!res || !res.success) return out;
        const closes = Engine.getCloses(candles);
        applyCrossSignals(closes, res.sessionVwap || [], out);
        return out;
      }
    },
    {
      id: 'ind-mc-dbsi',
      mappingId: 'ind-mc-dbsi',
      type: 'MC_DBSI',
      name: '⚡ Market Cipher DBSI',
      category: 'custom',
      signalModes: [
        { id: 'score_cross', label: 'Bull vs Bear Momentum Score Cross' },
        { id: 'extreme_score', label: 'ძლიერი იმპულსი (Score ≥ Threshold)' }
      ],
      params: [
        { id: 'threshold', label: 'Min Score', type: 'number', def: 12, min: 2, max: 34, step: 2 }
      ],
      computeSignals(candles, p, signalMode) {
        const n = candles.length;
        const out = makeSignalArrays(n);
        const res = Engine.calculateMarketCipherDBSI(candles, p);
        if (!res || !res.success) return out;
        const bull = res.bullScore || [];
        const bear = res.bearScore || [];
        const thr = Number(p.threshold) || 12;
        if (signalMode === 'extreme_score') {
          for (let i = 1; i < n; i++) {
            if (bull[i] >= thr && bull[i - 1] < thr && bull[i] > bear[i]) out.buySignals[i] = true;
            if (bear[i] >= thr && bear[i - 1] < thr && bear[i] > bull[i]) out.sellSignals[i] = true;
          }
        } else {
          applyCrossSignals(bull, bear, out);
        }
        return out;
      }
    },
    {
      id: 'ind-mm-session-lock',
      mappingId: 'ind-mm-session-lock',
      type: 'MM_SESSION_LOCK',
      name: '🔒 MM Playbook #11 — Session Lock',
      category: 'custom',
      signalModes: [
        { id: 'lock_fade', label: 'Session High/Low Lock Reversal' }
      ],
      params: [
        { id: 'lockMinutes', label: 'Lock Min', type: 'select', def: 60, options: [30, 60, 90] },
        { id: 'lockWindowMode', label: 'Window Mode', type: 'select', def: 'confirm_bar', options: ['confirm_bar', 'extreme_bar'] },
        { id: 'targetR', label: 'Target R', type: 'number', def: 1.0, min: 0.5, max: 5, step: 0.25 }
      ],
      computeSignals(candles, p) {
        const n = candles.length;
        const out = makeSignalArrays(n);
        const res = Engine.calculateMMSessionLock(candles, p);
        if (!res || !res.success || !Array.isArray(res.locks)) return out;
        for (const lk of res.locks) {
          if (!lk || lk.bar == null || lk.bar < 0 || lk.bar >= n) continue;
          if (lk.type === 'LOW') out.buySignals[lk.bar] = true;
          else if (lk.type === 'HIGH') out.sellSignals[lk.bar] = true;
        }
        return out;
      }
    },
    {
      id: 'ind-btc-macd-trail',
      mappingId: 'ind-btc-macd-trail',
      type: 'BTC_MACD_TRAIL',
      name: '🏆 BTC #1: MACD (10,26,9) + 20% Trail',
      category: 'custom',
      signalModes: [
        { id: 'native', label: 'MACD + 20% Trail (Long Only ჩემპიონი)' },
        { id: 'raw_cross', label: 'MACD კვეთა (გარე Risk ფილტრით)' }
      ],
      params: [
        { id: 'fast', label: 'Fast', type: 'number', def: 10, min: 2, max: 100, step: 1 },
        { id: 'slow', label: 'Slow', type: 'number', def: 26, min: 5, max: 200, step: 1 },
        { id: 'signal', label: 'Signal', type: 'number', def: 9, min: 2, max: 60, step: 1 },
        { id: 'trailPct', label: 'Trail %', type: 'number', def: 20, min: 0, max: 50, step: 1 }
      ],
      computeSignals(candles, p, signalMode) {
        const n = candles.length;
        const out = makeSignalArrays(n);
        const res = Engine.calculateBtcMacdTrail(candles, p);
        if (!res || !res.success) return out;
        if (signalMode === 'raw_cross') {
          for (let i = 0; i < n; i++) {
            out.buySignals[i] = !!res.rawBuy[i];
            out.sellSignals[i] = !!res.rawSell[i];
          }
        } else {
          // Expose causal crossovers + trailing stop % so StrategyTesterEngine manages state & intra-bar trail fills uniformly
          for (let i = 0; i < n; i++) {
            out.buySignals[i] = !!res.rawBuy[i];
            out.closeSignals[i] = !!res.rawSell[i];
          }
          const trail = Number(p.trailPct !== undefined ? p.trailPct : 20);
          if (trail > 0) out.strategyTrailPct = trail;
        }
        return out;
      }
    },
    {
      id: 'ind-btc-obv-trend',
      mappingId: 'ind-btc-obv-trend',
      type: 'BTC_OBV_TREND',
      name: '🥈 BTC #2: OBV (EMA 18) Momentum',
      category: 'custom',
      signalModes: [
        { id: 'long_only', label: 'OBV / EMA(18) Long Only (მაქს. ზრდა)' },
        { id: 'long_short', label: 'OBV / EMA(18) Long + Short' }
      ],
      params: [
        { id: 'emaLength', label: 'OBV EMA', type: 'number', def: 18, min: 3, max: 100, step: 1 },
        { id: 'trailPct', label: 'Trail %', type: 'number', def: 0, min: 0, max: 50, step: 1 }
      ],
      computeSignals(candles, p, signalMode) {
        const n = candles.length;
        const out = makeSignalArrays(n);
        const res = Engine.calculateBtcObvTrend(candles, Object.assign({}, p, { allowShort: signalMode === 'long_short' }));
        if (!res || !res.success) return out;
        if (signalMode === 'long_short') {
          for (let i = 0; i < n; i++) {
            out.buySignals[i] = !!res.rawBuy[i];
            out.sellSignals[i] = !!res.rawSell[i];
          }
        } else {
          for (let i = 0; i < n; i++) {
            out.buySignals[i] = !!res.rawBuy[i];
            out.closeSignals[i] = !!res.rawSell[i];
          }
        }
        const trail = Number(p.trailPct || 0);
        if (trail > 0) out.strategyTrailPct = trail;
        return out;
      }
    },
    {
      id: 'ind-btc-sma50-cross',
      mappingId: 'ind-btc-sma50-cross',
      type: 'BTC_SMA50_CROSS',
      name: '🥉 BTC #3: SMA 50 (1D Swing Cross)',
      category: 'custom',
      signalModes: [
        { id: 'price_cross', label: 'Close / SMA(50) კვეთა (Long + Short)' },
        { id: 'long_only', label: 'Close / SMA(50) Long Only + Trail' }
      ],
      params: [
        { id: 'length', label: 'SMA Len', type: 'number', def: 50, min: 5, max: 300, step: 5 },
        { id: 'trailPct', label: 'Trail %', type: 'number', def: 0, min: 0, max: 50, step: 1 }
      ],
      computeSignals(candles, p, signalMode) {
        const n = candles.length;
        const out = makeSignalArrays(n);
        const res = Engine.calculateBtcSmaCross(candles, p);
        if (!res || !res.success) return out;
        if (signalMode === 'long_only') {
          for (let i = 0; i < n; i++) {
            out.buySignals[i] = !!res.rawBuy[i];
            out.closeSignals[i] = !!res.rawSell[i];
          }
        } else {
          for (let i = 0; i < n; i++) {
            out.buySignals[i] = !!res.rawBuy[i];
            out.sellSignals[i] = !!res.rawSell[i];
          }
        }
        const trail = Number(p.trailPct || 0);
        if (trail > 0) out.strategyTrailPct = trail;
        return out;
      }
    },
    {
      id: 'ind-halving-profit',
      mappingId: 'ind-halving-profit',
      type: 'HALVING_PROFIT',
      name: 'Bitcoin Halving Cycle Profit',
      category: 'custom',
      signalModes: [
        { id: 'cycle_windows', label: 'Halving DCA (135w) & Profit (40w/80w)' }
      ],
      params: [
        { id: 'profitStartWeeks', label: 'Profit Start W', type: 'number', def: 40, min: 10, max: 120, step: 5 },
        { id: 'profitEndWeeks', label: 'Profit End W', type: 'number', def: 80, min: 20, max: 150, step: 5 },
        { id: 'dcaWeeks', label: 'DCA Weeks', type: 'number', def: 135, min: 60, max: 200, step: 5 }
      ],
      computeSignals(candles, p) {
        const n = candles.length;
        const out = makeSignalArrays(n);
        const res = Engine.calculateHalvingProfit(candles, p);
        if (res && res.success) {
          mapShapeSignals(res, n, out);
        }
        return out;
      }
    },

    // === Oscillators & Custom/Pro (30) ===
    makeOscConfig({ id: 'ind-rsi', name: 'RSI (14)', kind: 'rsi', defaultLen: 14, defaultOs: 30, defaultOb: 70, defaultMid: 50 }),
    makeOscConfig({ id: 'ind-stoch', name: 'Stochastic (14, 3, 3)', kind: 'stoch', defaultOs: 20, defaultOb: 80, defaultMid: 50 }),
    makeOscConfig({ id: 'ind-stoch-rsi', name: 'Stochastic RSI (14, 14, 3, 3)', kind: 'stoch_rsi', defaultOs: 20, defaultOb: 80, defaultMid: 50 }),
    makeOscConfig({ id: 'ind-kdj', name: 'KDJ (9, 3)', kind: 'kdj', defaultOs: 20, defaultOb: 80, defaultMid: 50 }),
    makeOscConfig({ id: 'ind-cci', name: 'CCI (20)', kind: 'cci', defaultLen: 20, defaultOs: -100, defaultOb: 100, defaultMid: 0, minVal: -300, maxVal: 300 }),
    makeOscConfig({ id: 'ind-williams-r', name: 'Williams %R (14)', kind: 'williams_r', defaultLen: 14, defaultOs: -80, defaultOb: -20, defaultMid: -50, minVal: -100, maxVal: 0 }),
    makeOscConfig({ id: 'ind-mfi', name: 'MFI (14) - Money Flow', kind: 'mfi', defaultLen: 14, defaultOs: 20, defaultOb: 80, defaultMid: 50 }),
    {
      id: 'ind-mtf-rsi',
      mappingId: 'ind-mtf-rsi',
      type: 'MTF_RSI',
      name: 'MTF RSI',
      category: 'mtf',
      signalModes: [
        { id: 'reversal', label: 'MTF RSI OS/OB შებრუნება' },
        { id: 'midline', label: 'MTF RSI 50 კვეთა' }
      ],
      params: [
        { id: 'period', label: 'RSI Len', type: 'number', def: 14, min: 2, max: 100, step: 1 },
        { id: 'higherTF', label: 'Higher TF', type: 'select', def: '4h', options: ['1h', '4h', '1D', '1W'] },
        { id: 'oversold', label: 'Oversold', type: 'number', def: 30, min: 5, max: 50, step: 5 },
        { id: 'overbought', label: 'Overbought', type: 'number', def: 70, min: 50, max: 95, step: 5 }
      ],
      computeSignals(candles, p, signalMode, context) {
        const out = makeSignalArrays(candles.length);
        const htf = String(p.higherTF || '4h');
        const htfCandles = (context?.mtfCandles?.[htf]) || buildCausalHtfCandles(candles, htf);
        const series = Engine.calculateMtfRsi(candles, htfCandles, Math.max(2, Math.round(Number(p.period) || 14)), htf);
        if (!series) return out;
        if (signalMode === 'midline') applyLevelCrossSignals(series, 50, 50, out, 'midline');
        else applyLevelCrossSignals(series, Number(p.oversold) || 30, Number(p.overbought) || 70, out, 'reversal');
        return out;
      }
    },
    {
      id: 'ind-macd',
      mappingId: 'ind-macd',
      type: 'MACD',
      name: 'MACD (12, 26, 9)',
      category: 'oscillator',
      signalModes: [
        { id: 'signal_cross', label: 'MACD / Signal კვეთა' },
        { id: 'zero_cross', label: 'ნულოვანი ხაზის კვეთა (Zero Cross)' }
      ],
      params: [
        { id: 'fast', label: 'Fast', type: 'number', def: 12, min: 2, max: 100, step: 1 },
        { id: 'slow', label: 'Slow', type: 'number', def: 26, min: 5, max: 200, step: 1 },
        { id: 'signal', label: 'Signal', type: 'number', def: 9, min: 2, max: 60, step: 1 }
      ],
      computeSignals(candles, p, signalMode) {
        const out = makeSignalArrays(candles.length);
        const closes = Engine.getCloses(candles);
        const m = Engine.macd(closes, Math.round(Number(p.fast) || 12), Math.round(Number(p.slow) || 26), Math.round(Number(p.signal) || 9));
        if (signalMode === 'zero_cross') applyLevelCrossSignals(m.macd, 0, 0, out, 'midline');
        else applyCrossSignals(m.macd, m.signal, out);
        return out;
      }
    },
    {
      id: 'ind-ao',
      mappingId: 'ind-ao',
      type: 'AO',
      name: 'Awesome Oscillator (AO)',
      category: 'oscillator',
      signalModes: [
        { id: 'zero_cross', label: 'Zero Line კვეთა' },
        { id: 'slope_flip', label: 'იმპულსის ფერის ცვლა' }
      ],
      params: [],
      computeSignals(candles, _p, signalMode) {
        const out = makeSignalArrays(candles.length);
        const ao = Engine.awesomeOscillator(candles);
        if (signalMode === 'slope_flip') applySlopeSignals(ao, out);
        else applyLevelCrossSignals(ao, 0, 0, out, 'midline');
        return out;
      }
    },
    {
      id: 'ind-cmf',
      mappingId: 'ind-cmf',
      type: 'CMF',
      name: 'CMF (20) - Chaikin Money Flow',
      category: 'oscillator',
      signalModes: [
        { id: 'zero_cross', label: 'ნულოვანი ხაზის კვეთა' }
      ],
      params: [
        { id: 'length', label: 'Period', type: 'number', def: 20, min: 5, max: 100, step: 1 },
        { id: 'threshold', label: 'Threshold', type: 'number', def: 0, min: -0.3, max: 0.3, step: 0.05 }
      ],
      computeSignals(candles, p) {
        const out = makeSignalArrays(candles.length);
        const cmf = Engine.cmf(candles, Math.max(5, Math.round(Number(p.length) || 20)));
        const thr = Math.abs(Number(p.threshold) || 0);
        applyLevelCrossSignals(cmf, thr, -thr, out, 'midline');
        return out;
      }
    },
    {
      id: 'ind-obv',
      mappingId: 'ind-obv',
      type: 'OBV',
      name: 'OBV - On-Balance Volume',
      category: 'oscillator',
      signalModes: [
        { id: 'ema_cross', label: 'OBV / OBV EMA კვეთა' }
      ],
      params: [
        { id: 'emaLength', label: 'OBV EMA', type: 'number', def: 20, min: 3, max: 100, step: 1 }
      ],
      computeSignals(candles, p) {
        const out = makeSignalArrays(candles.length);
        const obvVals = Engine.obv(candles);
        const obvEma = Engine.ema(obvVals, Math.max(3, Math.round(Number(p.emaLength) || 20)));
        applyCrossSignals(obvVals, obvEma, out);
        return out;
      }
    },
    {
      id: 'ind-adx',
      mappingId: 'ind-adx',
      type: 'ADX',
      name: 'ADX / DMI (14)',
      category: 'oscillator',
      signalModes: [
        { id: 'di_cross', label: '+DI / -DI კვეთა (+ მინ. ADX)' }
      ],
      params: [
        { id: 'length', label: 'Period', type: 'number', def: 14, min: 5, max: 60, step: 1 },
        { id: 'minAdx', label: 'Min ADX', type: 'number', def: 18, min: 0, max: 50, step: 2 }
      ],
      computeSignals(candles, p) {
        const n = candles.length;
        const out = makeSignalArrays(n);
        const res = Engine.adx(candles, Math.max(5, Math.round(Number(p.length) || 14)));
        const minAdx = Number(p.minAdx !== undefined ? p.minAdx : 18);
        for (let i = 1; i < n; i++) {
          const p0 = res.plusDI[i - 1], p1 = res.plusDI[i];
          const m0 = res.minusDI[i - 1], m1 = res.minusDI[i];
          const a1 = res.adx[i];
          if (p0 == null || p1 == null || m0 == null || m1 == null || a1 == null) continue;
          if (a1 < minAdx) continue;
          if (p1 > m1 && p0 <= m0) out.buySignals[i] = true;
          if (m1 > p1 && m0 <= p0) out.sellSignals[i] = true;
        }
        return out;
      }
    },
    {
      id: 'ind-atr',
      mappingId: 'ind-atr',
      type: 'ATR',
      name: 'ATR (14) Volatility Breakout',
      category: 'oscillator',
      signalModes: [
        { id: 'atr_breakout', label: 'ATR იმპულსური გარღვევა' }
      ],
      params: [
        { id: 'length', label: 'ATR Period', type: 'number', def: 14, min: 3, max: 100, step: 1 },
        { id: 'mult', label: 'ATR ×', type: 'number', def: 1.5, min: 0.5, max: 5, step: 0.25 }
      ],
      computeSignals(candles, p) {
        const n = candles.length;
        const out = makeSignalArrays(n);
        const atrVals = Engine.atr(candles, Math.max(3, Math.round(Number(p.length) || 14)));
        const mult = Number(p.mult) || 1.5;
        for (let i = 1; i < n; i++) {
          if (atrVals[i] == null) continue;
          const diff = Number(candles[i].close) - Number(candles[i - 1].close);
          if (diff > atrVals[i] * mult) out.buySignals[i] = true;
          else if (-diff > atrVals[i] * mult) out.sellSignals[i] = true;
        }
        return out;
      }
    },
    {
      id: 'ind-volume',
      mappingId: 'ind-volume',
      type: 'VOLUME',
      name: 'Volume Bars & 20-MA',
      category: 'oscillator',
      signalModes: [
        { id: 'vol_spike', label: 'Volume Spike Candle Direction' }
      ],
      params: [
        { id: 'length', label: 'Vol MA', type: 'number', def: 20, min: 5, max: 100, step: 1 },
        { id: 'mult', label: 'Vol Spike ×', type: 'number', def: 1.8, min: 1.0, max: 5.0, step: 0.1 }
      ],
      computeSignals(candles, p) {
        const n = candles.length;
        const out = makeSignalArrays(n);
        const vols = Engine.getVolumes(candles);
        const vMa = Engine.sma(vols, Math.max(5, Math.round(Number(p.length) || 20)));
        const mult = Number(p.mult) || 1.8;
        for (let i = 1; i < n; i++) {
          if (!vMa[i] || vols[i] < vMa[i] * mult) continue;
          if (Number(candles[i].close) > Number(candles[i].open)) out.buySignals[i] = true;
          else if (Number(candles[i].close) < Number(candles[i].open)) out.sellSignals[i] = true;
        }
        return out;
      }
    },
    {
      id: 'ind-funding-rate',
      mappingId: 'ind-funding-rate',
      type: 'FUNDING_RATE',
      name: 'Perpetual Funding Rate',
      category: 'oscillator',
      signalModes: [
        { id: 'contrarian', label: 'კონტრარიანული ექსტრემუმი (Neg Buy / Pos Sell)' }
      ],
      params: [
        { id: 'negThreshold', label: 'Neg %', type: 'number', def: -0.01, min: -0.2, max: 0, step: 0.005 },
        { id: 'posThreshold', label: 'Pos %', type: 'number', def: 0.03, min: 0.005, max: 0.3, step: 0.005 }
      ],
      computeSignals(candles, p, _m, context) {
        const n = candles.length;
        const out = makeSignalArrays(n);
        const fr = Engine.calculateFundingRate(candles, context?.futuresMetrics?.funding || []);
        const ratesPct = (fr.rates || []).map(r => r * 100);
        const neg = Number(p.negThreshold !== undefined ? p.negThreshold : -0.01);
        const pos = Number(p.posThreshold !== undefined ? p.posThreshold : 0.03);
        for (let i = 1; i < n; i++) {
          if (ratesPct[i] <= neg && ratesPct[i - 1] > neg) out.buySignals[i] = true;
          if (ratesPct[i] >= pos && ratesPct[i - 1] < pos) out.sellSignals[i] = true;
        }
        return out;
      }
    },
    {
      id: 'ind-open-interest',
      mappingId: 'ind-open-interest',
      type: 'OPEN_INTEREST',
      name: 'Open Interest (OI)',
      category: 'oscillator',
      signalModes: [
        { id: 'oi_price_break', label: 'OI ზრდა + ფასის მიმართულება' }
      ],
      params: [
        { id: 'length', label: 'OI MA', type: 'number', def: 14, min: 3, max: 60, step: 1 }
      ],
      computeSignals(candles, p, _m, context) {
        const n = candles.length;
        const out = makeSignalArrays(n);
        const oi = Engine.calculateOpenInterest(candles, context?.futuresMetrics?.openInterest || []);
        const vals = oi.values || [];
        const ma = Engine.sma(vals, Math.max(3, Math.round(Number(p.length) || 14)));
        for (let i = 1; i < n; i++) {
          if (!ma[i] || !ma[i - 1]) continue;
          const oiSurging = vals[i] > ma[i] && vals[i] > vals[i - 1];
          if (!oiSurging) continue;
          if (Number(candles[i].close) > Number(candles[i - 1].close)) out.buySignals[i] = true;
          else if (Number(candles[i].close) < Number(candles[i - 1].close)) out.sellSignals[i] = true;
        }
        return out;
      }
    },
    {
      id: 'ind-ls-ratio',
      mappingId: 'ind-ls-ratio',
      type: 'LS_RATIO',
      name: 'Top Trader Long/Short Ratio',
      category: 'oscillator',
      signalModes: [
        { id: 'contrarian', label: 'კონტრარიანული Sentiment Flip' }
      ],
      params: [
        { id: 'lowRatio', label: 'Low Ratio', type: 'number', def: 0.85, min: 0.3, max: 1.2, step: 0.05 },
        { id: 'highRatio', label: 'High Ratio', type: 'number', def: 1.6, min: 1.1, max: 4.0, step: 0.1 }
      ],
      computeSignals(candles, p, _m, context) {
        const n = candles.length;
        const out = makeSignalArrays(n);
        const lsPoints = context?.futuresMetrics?.longShortRatio || context?.futuresMetrics?.lsRatio || [];
        const ls = Engine.calculateLongShortRatio(candles, lsPoints, { symbol: context?.symbol });
        const ratios = ls.ratios || [];
        const lo = Number(p.lowRatio) || 0.85;
        const hi = Number(p.highRatio) || 1.6;
        for (let i = 1; i < n; i++) {
          if (ratios[i] > lo && ratios[i - 1] <= lo) out.buySignals[i] = true;
          if (ratios[i] < hi && ratios[i - 1] >= hi) out.sellSignals[i] = true;
        }
        return out;
      }
    },
    {
      id: 'ind-cvd-absorption',
      mappingId: 'ind-cvd-absorption',
      type: 'CVD_ABSORPTION',
      name: '🐋 CVD & Whale Absorption',
      category: 'custom',
      signalModes: [
        { id: 'whale_absorption', label: 'Whale Buy / Sell Absorption' },
        { id: 'cvd_ema_cross', label: 'CVD / CVD EMA კვეთა' }
      ],
      params: [
        { id: 'emaLength', label: 'CVD EMA', type: 'number', def: 20, min: 5, max: 100, step: 1 }
      ],
      computeSignals(candles, p, signalMode) {
        const n = candles.length;
        const out = makeSignalArrays(n);
        const res = Engine.calculateCvdAbsorption(candles, p);
        if (!res || !res.success) return out;
        if (signalMode === 'cvd_ema_cross') {
          applyCrossSignals(res.cvd || [], res.cvdEma || [], out);
        } else {
          for (let i = 0; i < n; i++) {
            if (res.whaleBuy?.[i]) out.buySignals[i] = true;
            if (res.whaleSell?.[i]) out.sellSignals[i] = true;
          }
        }
        return out;
      }
    },
    {
      id: 'ind-vol-squeeze',
      mappingId: 'ind-vol-squeeze',
      type: 'VOL_SQUEEZE',
      name: '💥 Volatility Squeeze + OI Radar',
      category: 'custom',
      signalModes: [
        { id: 'squeeze_fire', label: 'Squeeze Release (Fire Up / Down)' },
        { id: 'momentum_zero', label: 'Momentum Zero-Cross' }
      ],
      params: [
        { id: 'length', label: 'Length', type: 'number', def: 20, min: 8, max: 60, step: 2 },
        { id: 'bbMult', label: 'BB Mult', type: 'number', def: 2.0, min: 1.0, max: 4.0, step: 0.25 },
        { id: 'kcMult', label: 'KC Mult', type: 'number', def: 1.5, min: 0.5, max: 3.5, step: 0.25 }
      ],
      computeSignals(candles, p, signalMode, context) {
        const n = candles.length;
        const out = makeSignalArrays(n);
        const res = Engine.calculateVolatilitySqueeze(candles, p, context?.futuresMetrics || null);
        if (!res || !res.success) return out;
        if (signalMode === 'momentum_zero') {
          applyLevelCrossSignals(res.momentum || [], 0, 0, out, 'midline');
        } else {
          for (let i = 0; i < n; i++) {
            if (res.firedUp?.[i]) out.buySignals[i] = true;
            if (res.firedDown?.[i]) out.sellSignals[i] = true;
          }
        }
        return out;
      }
    },
    {
      id: 'ind-mc-b',
      mappingId: 'ind-mc-b',
      type: 'MC_B',
      name: '🌊 Market Cipher B (WaveTrend + MFI)',
      category: 'custom',
      signalModes: [
        { id: 'dots', label: 'Green / Red / Gold Dots (WT Cross)' },
        { id: 'wt_zero', label: 'WaveTrend Zero-Cross' }
      ],
      params: [
        { id: 'wtChannelLen', label: 'WT Channel', type: 'number', def: 9, min: 3, max: 30, step: 1 },
        { id: 'wtAvgLen', label: 'WT Avg', type: 'number', def: 12, min: 3, max: 40, step: 1 },
        { id: 'obLevel', label: 'OB Level', type: 'number', def: 53, min: 20, max: 85, step: 5 },
        { id: 'osLevel', label: 'OS Level', type: 'number', def: -53, min: -85, max: -20, step: 5 }
      ],
      computeSignals(candles, p, signalMode) {
        const n = candles.length;
        const out = makeSignalArrays(n);
        const res = Engine.calculateMarketCipherB(candles, p);
        if (!res || !res.success) return out;
        if (signalMode === 'wt_zero') {
          applyLevelCrossSignals(res.wt1 || [], 0, 0, out, 'midline');
        } else {
          for (let i = 0; i < n; i++) {
            if (res.greenDot?.[i] || res.goldDot?.[i]) out.buySignals[i] = true;
            if (res.redDot?.[i]) out.sellSignals[i] = true;
          }
        }
        return out;
      }
    },
    {
      id: 'ind-sentiment-extreme',
      mappingId: 'ind-sentiment-extreme',
      type: 'SENTIMENT_EXTREME',
      name: '🩸 Bloodbath & Tattoo Sentiment',
      category: 'custom',
      signalModes: [
        { id: 'contrarian', label: 'Bloodbath Buy / Tattoo Sell' }
      ],
      params: [
        { id: 'length', label: 'Period', type: 'number', def: 20, min: 5, max: 100, step: 1 },
        { id: 'rsiLength', label: 'RSI Len', type: 'number', def: 14, min: 3, max: 50, step: 1 },
        { id: 'bloodLevel', label: 'Bloodbath ≤', type: 'number', def: 15, min: 5, max: 40, step: 1 },
        { id: 'tattooLevel', label: 'Tattoo ≥', type: 'number', def: 85, min: 60, max: 95, step: 1 },
        { id: 'wickConfirm', label: 'Wick Confirm', type: 'boolean', def: true }
      ],
      computeSignals(candles, p, _m, context) {
        const n = candles.length;
        const out = makeSignalArrays(n);
        const res = Engine.calculateSentimentExtreme(candles, p, context?.futuresMetrics || null);
        if (res && res.success) {
          mapShapeSignals(res, n, out);
        }
        return out;
      }
    },
    makeCustomOscConfig({
      id: 'ind-adapt-efv',
      type: 'ADAPT_EFV',
      name: 'Adaptive EFV Indicator (AdaptEFV)',
      calcFn: Engine.calculateAdaptiveEFV,
      defaultOs: 30,
      defaultOb: 70,
      mid: 50,
      params: [
        { id: 'length', label: 'Period', type: 'number', def: 21, min: 5, max: 120, step: 1 },
        { id: 'shortLength', label: 'Short EMA', type: 'number', def: 9, min: 2, max: 50, step: 1 },
        { id: 'longLength', label: 'Long EMA', type: 'number', def: 50, min: 15, max: 200, step: 5 }
      ]
    }),
    makeCustomOscConfig({
      id: 'ind-fractal-harmonic',
      type: 'FRACTAL_HARMONIC',
      name: 'Fractal Harmonic Indicator',
      calcFn: Engine.calculateFractalHarmonic,
      defaultOs: -1.5,
      defaultOb: 1.5,
      mid: 0,
      params: [
        { id: 'fastLength', label: 'Fast', type: 'number', def: 5, min: 2, max: 40, step: 1 },
        { id: 'slowLength', label: 'Slow', type: 'number', def: 20, min: 5, max: 100, step: 1 },
        { id: 'signalLength', label: 'Signal', type: 'number', def: 9, min: 2, max: 50, step: 1 }
      ]
    }),
    makeCustomOscConfig({
      id: 'ind-boiling-point',
      type: 'BOILING_POINT',
      name: 'Enhanced Bitcoin Boiling Point',
      calcFn: Engine.calculateBoilingPoint,
      defaultOs: 25,
      defaultOb: 80,
      mid: 50,
      params: [
        { id: 'minAccumulationDays', label: 'Accum Days', type: 'number', def: 240, min: 30, max: 500, step: 30 },
        { id: 'btcDominance', label: 'BTC Dom %', type: 'number', def: 55, min: 30, max: 80, step: 2 }
      ]
    }),
    makeCustomOscConfig({
      id: 'ind-btc-confluence',
      type: 'BTC_CONFLUENCE',
      name: 'BTC Confluence Indicator',
      calcFn: Engine.calculateBtcConfluence,
      defaultOs: 25,
      defaultOb: 75,
      mid: 50,
      params: [
        { id: 'rsiLength', label: 'RSI Len', type: 'number', def: 14, min: 5, max: 50, step: 1 },
        { id: 'stochLength', label: 'Stoch Len', type: 'number', def: 14, min: 5, max: 50, step: 1 }
      ]
    }),
    makeCustomOscConfig({
      id: 'ind-btc-confluence-pi',
      type: 'BTC_CONFLUENCE_PI',
      name: 'BTC Confluence with Pi Cycle 2',
      calcFn: Engine.calculateBtcConfluencePi,
      defaultOs: 20,
      defaultOb: 80,
      mid: 50,
      params: [
        { id: 'rsiLength', label: 'RSI Len', type: 'number', def: 14, min: 5, max: 50, step: 1 }
      ]
    }),
    makeCustomOscConfig({
      id: 'ind-global-liquidity',
      type: 'GLOBAL_LIQUIDITY',
      name: 'Global Liquidity Index for Crypto',
      calcFn: Engine.calculateGlobalLiquidity,
      defaultOs: 20,
      defaultOb: 80,
      mid: 50,
      params: [
        { id: 'smaLength', label: 'SMA Len', type: 'number', def: 14, min: 3, max: 60, step: 1 },
        { id: 'rocLength', label: 'ROC Len', type: 'number', def: 14, min: 3, max: 60, step: 1 }
      ]
    }),
    {
      id: 'ind-global-m2',
      mappingId: 'ind-global-m2',
      type: 'GLOBAL_M2',
      name: 'Global M2 Money Supply with 10 SMA',
      category: 'custom',
      signalModes: [
        { id: 'sma_cross', label: 'Global M2 / SMA კვეთა (Expansion/Contraction)' },
        { id: 'thresholds', label: 'მორგებული OS/OB ზღვრები (95/110)' },
        { id: 'midline', label: 'შუა ხაზის (100T) კვეთა' }
      ],
      params: [
        { id: 'smaLength', label: 'SMA Len', type: 'number', def: 10, min: 3, max: 60, step: 1 },
        { id: 'osLevel', label: 'Oversold', type: 'number', def: 95, min: 0, max: 200, step: 1 },
        { id: 'obLevel', label: 'Overbought', type: 'number', def: 110, min: 0, max: 300, step: 1 }
      ],
      computeSignals(candles, p, signalMode) {
        const n = candles.length;
        const out = makeSignalArrays(n);
        const res = Engine.calculateGlobalM2(candles, p);
        if (!res || !res.success || !res.plots || !res.plots[0]) return out;
        const m2Series = res.plots[0].series;
        const smaSeries = res.plots[1]?.series;
        if (signalMode === 'thresholds') {
          const os = Number(p.osLevel !== undefined ? p.osLevel : 95);
          const ob = Number(p.obLevel !== undefined ? p.obLevel : 110);
          applyLevelCrossSignals(m2Series, os, ob, out, 'reversal');
        } else if (signalMode === 'midline') {
          applyLevelCrossSignals(m2Series, 100, 100, out, 'midline');
        } else if (smaSeries) {
          applyCrossSignals(m2Series, smaSeries, out);
        } else {
          mapShapeSignals(res, n, out);
        }
        return out;
      }
    },
    makeCustomOscConfig({
      id: 'ind-uvov',
      type: 'UVOV',
      name: 'Undervalued-Overvalued (UV-OV)',
      calcFn: Engine.calculateUVOV,
      defaultOs: 30,
      defaultOb: 70,
      mid: 50,
      params: [
        { id: 'length', label: 'SMA Len', type: 'number', def: 20, min: 5, max: 200, step: 5 }
      ]
    }),
    {
      id: 'ind-btc-lth-inflation',
      mappingId: 'ind-btc-lth-inflation',
      type: 'BTC_LTH_INFLATION',
      name: 'BTC LTH Market Inflation Rate',
      category: 'custom',
      signalModes: [
        { id: 'squeeze_distrib', label: 'Net Deflation (<0%) / Distribution (>Nominal)' }
      ],
      params: [
        { id: 'smoothDays', label: 'Smooth Days', type: 'number', def: 365, min: 7, max: 730, step: 15 },
        { id: 'nominalSmaDays', label: 'Nominal SMA', type: 'number', def: 7, min: 1, max: 90, step: 1 }
      ],
      computeSignals(candles, p, _m, context) {
        const n = candles.length;
        const out = makeSignalArrays(n);
        const res = Engine.calculateBtcLthInflation(candles, p, context?.btcLthOnchain || null);
        if (res && res.success) {
          mapShapeSignals(res, n, out);
        }
        return out;
      }
    },
    {
      id: 'ind-buffett-value',
      mappingId: 'ind-buffett-value',
      type: 'BUFFETT_VALUE',
      name: '🏛️ Warren Buffett Intrinsic Value & MOS',
      category: 'custom',
      signalModes: [
        { id: 'mos_signals', label: 'Margin of Safety Buy & Overvalued Trim' },
        { id: 'raw_cross', label: 'Raw MOS / Overvalued Band Crossings' }
      ],
      params: [
        { id: 'model', label: 'Model', type: 'select', def: 'adaptive', options: [
          { value: 'adaptive', label: 'Adaptive Composite' },
          { value: 'graham', label: 'Graham Number' },
          { value: 'dcf_growth', label: 'DCF Growth' },
          { value: 'hist_pe', label: 'Historical P/E' }
        ] },
        { id: 'marginOfSafetyPct', label: 'MOS %', type: 'number', def: 25, min: 5, max: 60, step: 5 },
        { id: 'overvaluedPct', label: 'Overval %', type: 'number', def: 35, min: 10, max: 150, step: 5 },
        { id: 'requireQualityGuard', label: 'Quality Guard', type: 'boolean', def: true },
        { id: 'requireTechConfirm', label: 'Tech Confirm', type: 'boolean', def: true }
      ],
      computeSignals(candles, p, mode, context) {
        const n = candles.length;
        const out = makeSignalArrays(n);
        if (typeof Engine.calculateBuffettValueOverlay !== 'function') return out;
        const res = Engine.calculateBuffettValueOverlay(candles, p, context?.stockFundamentals || null);
        if (!res || !res.success || !res.hasData) return out;
        if (mode === 'raw_cross' && Array.isArray(res.rawBuy) && Array.isArray(res.rawSell)) {
          for (let i = 0; i < n; i++) {
            out.buySignals[i] = !!res.rawBuy[i];
            out.sellSignals[i] = !!res.rawSell[i];
          }
        } else if (Array.isArray(res.rawBuy) && Array.isArray(res.rawSell)) {
          // Long-only MOS accumulation & Overvalued exit via StrategyTesterEngine for synced state
          for (let i = 0; i < n; i++) {
            out.buySignals[i] = !!res.rawBuy[i];
            out.closeSignals[i] = !!res.rawSell[i];
          }
        } else {
          mapShapeSignals(res, n, out);
        }
        return out;
      }
    },
    {
      id: 'ind-stock-valuation',
      mappingId: 'ind-stock-valuation',
      type: 'STOCK_VALUATION',
      name: '📊 Stock Valuation Multiples (P/E, P/B, P/FCF)',
      category: 'custom',
      signalModes: [
        { id: 'sigma_bands', label: 'Valuation Mean -1σ Cheap / +1.5σ Rich' }
      ],
      params: [
        { id: 'primaryMetric', label: 'Metric', type: 'select', def: 'PE', options: [
          { value: 'PE', label: 'P/E Ratio' },
          { value: 'PB', label: 'P/B Ratio' },
          { value: 'PFCF', label: 'P/FCF Ratio' },
          { value: 'GRAHAM_PRODUCT', label: 'Graham (PE×PB)' }
        ] },
        { id: 'bandLookback', label: 'Band Lookback', type: 'number', def: 120, min: 20, max: 500, step: 20 }
      ],
      computeSignals(candles, p, _m, context) {
        const n = candles.length;
        const out = makeSignalArrays(n);
        if (typeof Engine.calculateStockValuationMultiples !== 'function') return out;
        const res = Engine.calculateStockValuationMultiples(candles, p, context?.stockFundamentals || null);
        if (res && res.success && res.hasData) {
          mapShapeSignals(res, n, out);
        }
        return out;
      }
    },
    {
      id: 'ind-buffett-moat',
      mappingId: 'ind-buffett-moat',
      type: 'BUFFETT_MOAT',
      name: '🏰 Buffett Moat & Piotroski Quality Score',
      category: 'custom',
      signalModes: [
        { id: 'moat_regime', label: 'Wide Moat Crossing (Buy) / Weak Moat (Exit)' }
      ],
      params: [
        { id: 'strongMoatLevel', label: 'Strong Moat', type: 'number', def: 70, min: 50, max: 95, step: 5 },
        { id: 'weakMoatLevel', label: 'Weak Moat', type: 'number', def: 40, min: 15, max: 60, step: 5 }
      ],
      computeSignals(candles, p, _m, context) {
        const n = candles.length;
        const out = makeSignalArrays(n);
        if (typeof Engine.calculateBuffettMoatScore !== 'function') return out;
        const res = Engine.calculateBuffettMoatScore(candles, p, context?.stockFundamentals || null);
        if (res && res.success && res.hasData) {
          mapShapeSignals(res, n, out);
        }
        return out;
      }
    },
    {
      id: 'ind-macro-buffett',
      mappingId: 'ind-macro-buffett',
      type: 'MACRO_BUFFETT',
      name: '🌐 Macro Buffett Indicator (US MktCap / GDP %)',
      category: 'custom',
      signalModes: [
        { id: 'macro_zones', label: 'Undervalued Macro Buy / Overvalued Top' }
      ],
      params: [
        { id: 'mode', label: 'Mode', type: 'select', def: 'raw', options: [
          { value: 'raw', label: 'Raw MktCap / GDP (%)' },
          { value: 'detrended', label: 'Detrended vs Trend (%)' }
        ] },
        { id: 'undervaluedLevel', label: 'Undervalued', type: 'number', def: 85, min: -50, max: 150, step: 5 },
        { id: 'overvaluedLevel', label: 'Overvalued', type: 'number', def: 145, min: 0, max: 250, step: 5 }
      ],
      computeSignals(candles, p, _m, context) {
        const n = candles.length;
        const out = makeSignalArrays(n);
        if (typeof Engine.calculateMacroBuffettIndicator !== 'function') return out;
        const res = Engine.calculateMacroBuffettIndicator(candles, p, context?.macroBuffettData || null);
        if (res && res.success && res.hasData) {
          mapShapeSignals(res, n, out);
        }
        return out;
      }
    }
  ];

  // --- Combo (multi-indicator) pseudo-strategy ---
  const COMBO_STRATEGY_ID = 'ind-combo';
  const COMBO_MAX_LEGS = 3;

  function computeComboSignals(candles, params, signalMode, context) {
    const n = candles.length;
    const out = makeSignalArrays(n);
    const cfg = (params && params.combo) || (context && context.combo) || null;
    const legs = (cfg && Array.isArray(cfg.legs) ? cfg.legs : [])
      .filter(l => l && l.strategyId && l.strategyId !== COMBO_STRATEGY_ID)
      .slice(0, COMBO_MAX_LEGS);
    if (legs.length === 0) {
      return Object.assign(out, { error: 'კომბინაციაში მინიმუმ ერთი ინდიკატორი აირჩიეთ' });
    }
    const logic = (signalMode === 'any' || signalMode === 'or') ? 'any' : 'all';
    const legSigs = [];
    const legLookbacks = [];
    for (const leg of legs) {
      const def = getIndicatorStrategyDef(leg.strategyId);
      if (!def || def.pseudo) {
        return Object.assign(out, { error: `უცნობი ინდიკატორი კომბინაციაში: ${leg.strategyId}` });
      }
      const legParams = {};
      (def.params || []).forEach(p => { legParams[p.id] = p.def; });
      Object.assign(legParams, leg.params || {});
      const sig = def.computeSignals(candles, legParams, leg.signalMode || (def.signalModes[0] && def.signalModes[0].id), context);
      if (sig && sig.error) return Object.assign(out, { error: sig.error });
      legSigs.push(sig);
      legLookbacks.push(Math.max(0, Math.min(50, Math.round(Number(leg.lookback) || 0))));
    }
    for (let i = 0; i < n; i++) {
      let buyHit = logic === 'all';
      let sellHit = logic === 'all';
      for (let k = 0; k < legSigs.length; k++) {
        const sig = legSigs[k];
        const lb = legLookbacks[k];
        let b = false;
        let s = false;
        for (let j = Math.max(0, i - lb); j <= i; j++) {
          if (sig.buySignals[j]) b = true;
          if (sig.sellSignals[j]) s = true;
          if (b && s) break;
        }
        if (logic === 'all') { buyHit = buyHit && b; sellHit = sellHit && s; }
        else { buyHit = buyHit || b; sellHit = sellHit || s; }
      }
      if (buyHit) out.buySignals[i] = true;
      if (sellHit) out.sellSignals[i] = true;
    }
    return out;
  }

  INDICATOR_STRATEGY_REGISTRY.push({
    id: COMBO_STRATEGY_ID,
    mappingId: COMBO_STRATEGY_ID,
    type: 'COMBO',
    name: '🧩 ინდიკატორების კომბინაცია (Combo)',
    category: 'custom',
    pseudo: true,
    signalModes: [
      { id: 'all', label: 'AND — ყველა პირობა ერთდროულად' },
      { id: 'any', label: 'OR — ერთი მაინც საკმარისია' }
    ],
    params: [],
    computeSignals(candles, params, signalMode, context) {
      return computeComboSignals(candles, params, signalMode, context);
    }
  });

  const REGISTRY_BY_ID = new Map(INDICATOR_STRATEGY_REGISTRY.map(s => [s.id, s]));

  function getIndicatorStrategyDef(id) {
    return REGISTRY_BY_ID.get(id) || null;
  }

  // --- Secondary Confirmation Filters (Optional) ---

  const CONFIRMATION_FILTERS = [
    {
      id: 'none',
      label: 'ფილტრის გარეშე (Off)',
      params: []
    },
    {
      id: 'trend_ema',
      label: 'EMA ტრენდის ფილტრი (Long > EMA, Short < EMA)',
      params: [
        { id: 'period', label: 'EMA Len', type: 'number', def: 200, min: 10, max: 500, step: 10 }
      ]
    },
    {
      id: 'adx_trend',
      label: 'ADX ტრენდის ძალა (ADX ≥ ზღვარი)',
      params: [
        { id: 'period', label: 'ADX Len', type: 'number', def: 14, min: 5, max: 60, step: 1 },
        { id: 'minAdx', label: 'Min ADX', type: 'number', def: 20, min: 5, max: 50, step: 2 }
      ]
    },
    {
      id: 'rsi_zone',
      label: 'RSI ზონის ფილტრი (No Overbought Long / No Oversold Short)',
      params: [
        { id: 'period', label: 'RSI Len', type: 'number', def: 14, min: 3, max: 60, step: 1 },
        { id: 'maxLong', label: 'Max Long', type: 'number', def: 70, min: 40, max: 95, step: 5 },
        { id: 'minShort', label: 'Min Short', type: 'number', def: 30, min: 5, max: 60, step: 5 }
      ]
    },
    {
      id: 'supertrend_align',
      label: 'SuperTrend თანხვედრა',
      params: [
        { id: 'period', label: 'Period', type: 'number', def: 10, min: 3, max: 60, step: 1 },
        { id: 'factor', label: 'Factor', type: 'number', def: 3.0, min: 0.5, max: 10, step: 0.5 }
      ]
    },
    {
      id: 'gaussian_align',
      label: 'Gaussian Channel მიმართულება',
      params: [
        { id: 'period', label: 'Period', type: 'number', def: 144, min: 20, max: 300, step: 10 }
      ]
    },
    {
      id: 'volume_surge',
      label: 'მოცულობის ფილტრი (Volume ≥ SMA × Mult)',
      params: [
        { id: 'period', label: 'Vol MA', type: 'number', def: 20, min: 5, max: 100, step: 5 },
        { id: 'mult', label: 'Mult ×', type: 'number', def: 1.2, min: 0.5, max: 4.0, step: 0.1 }
      ]
    }
    ,{
      id: 'htf_ema_trend',
      label: 'MTF: უფრო მაღალი TF EMA ტრენდი (Long > EMA, Short < EMA)',
      params: [
        { id: 'higherTF', label: 'Higher TF', type: 'select', options: ['1h', '4h', '1D', '1W'], def: '1D' },
        { id: 'period', label: 'EMA Len', type: 'number', def: 50, min: 5, max: 300, step: 5 }
      ]
    },
    {
      id: 'htf_rsi_zone',
      label: 'MTF: უფრო მაღალი TF RSI ზონა',
      params: [
        { id: 'higherTF', label: 'Higher TF', type: 'select', options: ['1h', '4h', '1D', '1W'], def: '1D' },
        { id: 'period', label: 'RSI Len', type: 'number', def: 14, min: 3, max: 60, step: 1 },
        { id: 'maxLong', label: 'Max Long', type: 'number', def: 70, min: 40, max: 95, step: 5 },
        { id: 'minShort', label: 'Min Short', type: 'number', def: 30, min: 5, max: 60, step: 5 }
      ]
    },
    {
      id: 'htf_supertrend',
      label: 'MTF: უფრო მაღალი TF SuperTrend მიმართულება',
      params: [
        { id: 'higherTF', label: 'Higher TF', type: 'select', options: ['1h', '4h', '1D', '1W'], def: '1D' },
        { id: 'period', label: 'Period', type: 'number', def: 10, min: 3, max: 60, step: 1 },
        { id: 'factor', label: 'Factor', type: 'number', def: 3.0, min: 0.5, max: 10, step: 0.5 }
      ]
    }
  ];

  function _alignHtfIndicator(candles, higherTF, computeHtfSeries) {
    const htfCandles = buildCausalHtfCandles(candles, higherTF);
    if (!htfCandles || htfCandles.length < 2) return new Array(candles.length).fill(null);
    const htfSeries = computeHtfSeries(htfCandles);
    if (Engine && typeof Engine.alignHtfSeries === 'function') {
      return Engine.alignHtfSeries(candles, htfCandles, htfSeries, higherTF);
    }
    return new Array(candles.length).fill(null);
  }

  function computeConfirmationMask(filterConfig, candles) {
    const n = candles.length;
    const allowLong = new Array(n).fill(true);
    const allowShort = new Array(n).fill(true);
    if (!filterConfig || !filterConfig.id || filterConfig.id === 'none') {
      return { allowLong, allowShort };
    }
    const p = filterConfig.params || {};
    const closes = Engine.getCloses(candles);

    if (filterConfig.id === 'trend_ema') {
      const emaLine = Engine.ema(closes, Math.max(5, Math.round(Number(p.period) || 200)));
      for (let i = 0; i < n; i++) {
        if (emaLine[i] == null) { allowLong[i] = false; allowShort[i] = false; continue; }
        allowLong[i] = closes[i] > emaLine[i];
        allowShort[i] = closes[i] < emaLine[i];
      }
    } else if (filterConfig.id === 'adx_trend') {
      const adxRes = Engine.adx(candles, Math.max(5, Math.round(Number(p.period) || 14)));
      const minAdx = Number(p.minAdx !== undefined ? p.minAdx : 20);
      for (let i = 0; i < n; i++) {
        const ok = adxRes.adx[i] != null && adxRes.adx[i] >= minAdx;
        allowLong[i] = ok;
        allowShort[i] = ok;
      }
    } else if (filterConfig.id === 'rsi_zone') {
      const rsiArr = Engine.rsi(closes, Math.max(2, Math.round(Number(p.period) || 14)));
      const maxLong = Number(p.maxLong !== undefined ? p.maxLong : 70);
      const minShort = Number(p.minShort !== undefined ? p.minShort : 30);
      for (let i = 0; i < n; i++) {
        if (rsiArr[i] == null) { allowLong[i] = false; allowShort[i] = false; continue; }
        allowLong[i] = rsiArr[i] <= maxLong;
        allowShort[i] = rsiArr[i] >= minShort;
      }
    } else if (filterConfig.id === 'supertrend_align') {
      const st = Engine.supertrend(candles, Math.max(2, Math.round(Number(p.period) || 10)), Number(p.factor) || 3.0);
      for (let i = 0; i < n; i++) {
        allowLong[i] = st.direction[i] === 1;
        allowShort[i] = st.direction[i] === -1;
      }
    } else if (filterConfig.id === 'gaussian_align') {
      const gc = Engine.gaussianChannel(candles, Math.max(10, Math.round(Number(p.period) || 144)), 4, 1.414);
      for (let i = 0; i < n; i++) {
        allowLong[i] = gc.direction[i] === 1;
        allowShort[i] = gc.direction[i] === -1;
      }
    } else if (filterConfig.id === 'volume_surge') {
      const vols = Engine.getVolumes(candles);
      const ma = Engine.sma(vols, Math.max(3, Math.round(Number(p.period) || 20)));
      const mult = Number(p.mult) || 1.2;
      for (let i = 0; i < n; i++) {
        const ok = ma[i] != null && vols[i] >= ma[i] * mult;
        allowLong[i] = ok;
        allowShort[i] = ok;
      }
    } else if (filterConfig.id === 'htf_ema_trend') {
      const htf = String(p.higherTF || '1D');
      const emaLine = _alignHtfIndicator(candles, htf, (hc) => Engine.ema(Engine.getCloses(hc), Math.max(5, Math.round(Number(p.period) || 50))));
      for (let i = 0; i < n; i++) {
        if (emaLine[i] == null) { allowLong[i] = false; allowShort[i] = false; continue; }
        allowLong[i] = closes[i] > emaLine[i];
        allowShort[i] = closes[i] < emaLine[i];
      }
    } else if (filterConfig.id === 'htf_rsi_zone') {
      const htf = String(p.higherTF || '1D');
      const rsiLine = _alignHtfIndicator(candles, htf, (hc) => Engine.rsi(Engine.getCloses(hc), Math.max(2, Math.round(Number(p.period) || 14))));
      const maxLong = Number(p.maxLong !== undefined ? p.maxLong : 70);
      const minShort = Number(p.minShort !== undefined ? p.minShort : 30);
      for (let i = 0; i < n; i++) {
        if (rsiLine[i] == null) { allowLong[i] = false; allowShort[i] = false; continue; }
        allowLong[i] = rsiLine[i] <= maxLong;
        allowShort[i] = rsiLine[i] >= minShort;
      }
    } else if (filterConfig.id === 'htf_supertrend') {
      const htf = String(p.higherTF || '1D');
      const dirLine = _alignHtfIndicator(candles, htf, (hc) => Engine.supertrend(hc, Math.max(2, Math.round(Number(p.period) || 10)), Number(p.factor) || 3.0).direction);
      for (let i = 0; i < n; i++) {
        allowLong[i] = dirLine[i] === 1;
        allowShort[i] = dirLine[i] === -1;
      }
    }
    return { allowLong, allowShort };
  }

  function evaluateIndicatorSignals(strategyId, candles, params = {}, signalMode = null, context = {}) {
    const n = Array.isArray(candles) ? candles.length : 0;
    if (n < 5) return makeSignalArrays(n);

    if (context && context._precomputedSignals) {
      return context._precomputedSignals;
    }

    if (strategyId === 'current_editor') {
      const code = context?.scriptCode || '';
      if (!code.trim()) {
        return { error: 'Script Editor ცარიელია — ჩაწერეთ სტრატეგია Pine/JS Studio-ში' };
      }
      const scriptRes = Engine.runCustomScript(code, candles, params || {});
      if (!scriptRes.success) {
        return { error: scriptRes.error || 'Script execution failed' };
      }
      const out = makeSignalArrays(n);
      mapShapeSignals(scriptRes, n, out);
      return out;
    }

    const def = getIndicatorStrategyDef(strategyId);
    if (!def) {
      return { error: `Unknown indicator strategy: ${strategyId}` };
    }

    const mergedParams = {};
    (def.params || []).forEach(p => { mergedParams[p.id] = p.def; });
    Object.assign(mergedParams, params || {});
    const mode = signalMode || (def.signalModes[0] && def.signalModes[0].id) || 'default';
    return def.computeSignals(candles, mergedParams, mode, context);
  }

  async function evaluateIndicatorSignalsAsync(strategyId, candles, params = {}, signalMode = null, context = {}) {
    const n = Array.isArray(candles) ? candles.length : 0;
    if (n < 5) return makeSignalArrays(n);
    if (context && context._precomputedSignals) {
      return context._precomputedSignals;
    }
    if (strategyId === 'current_editor') {
      const code = context?.scriptCode || '';
      if (!code.trim()) {
        return { error: 'Script Editor ცარიელია — ჩაწერეთ სტრატეგია Pine/JS Studio-ში' };
      }
      const runner = (typeof Worker !== 'undefined' && typeof Engine.runCustomScriptAsync === 'function')
        ? Engine.runCustomScriptAsync
        : (c, cnd, p) => Promise.resolve(Engine.runCustomScript(c, cnd, p));
      const scriptRes = await runner(code, candles, params || {});
      if (!scriptRes || !scriptRes.success) {
        return { error: scriptRes?.error || 'Script execution failed' };
      }
      const out = makeSignalArrays(n);
      mapShapeSignals(scriptRes, n, out);
      return out;
    }
    return evaluateIndicatorSignals(strategyId, candles, params, signalMode, context);
  }

  // --- Pro Causal Execution & Risk Engine ---

  function resolveRangeBounds(candles, config) {
    const n = candles.length;
    const mode = config.rangeMode || 'all';
    if (mode === 'last_n') {
      const cnt = Math.max(10, Math.round(Number(config.lastNBars) || 300));
      return { startIdx: Math.max(0, n - cnt), endIdx: n - 1 };
    }
    if (mode === 'date' && (config.startDate || config.endDate)) {
      const startSec = config.startDate ? Math.floor(new Date(config.startDate + 'T00:00:00Z').getTime() / 1000) : -Infinity;
      const endSec = config.endDate ? Math.floor(new Date(config.endDate + 'T23:59:59Z').getTime() / 1000) : Infinity;
      let s = 0;
      while (s < n && Number(candles[s].time) < startSec) s++;
      let e = n - 1;
      while (e >= 0 && Number(candles[e].time) > endSec) e--;
      return { startIdx: s, endIdx: e };
    }
    return { startIdx: 0, endIdx: n - 1 };
  }

  function runUniversalBacktest(config = {}, candles = [], context = {}) {
    if (!Array.isArray(candles) || candles.length < 10) {
      return { success: false, error: 'ბექთესტისთვის საჭიროა მინიმუმ 10 სანთელი' };
    }

    const strategyId = config.strategyId || 'ind-ema-cross';
    const rawSignals = evaluateIndicatorSignals(
      strategyId,
      candles,
      config.params || {},
      config.signalMode || null,
      context
    );
    if (rawSignals && rawSignals.error) {
      return { success: false, error: rawSignals.error };
    }

    const { allowLong, allowShort } = (context && context._precomputedFilter)
      ? context._precomputedFilter
      : computeConfirmationMask(config.filter || config.confirmation || { id: 'none' }, candles);

    const direction = config.direction || 'both'; // 'both' | 'long' | 'short'
    const allowDirLong = direction === 'both' || direction === 'long';
    const allowDirShort = direction === 'both' || direction === 'short';
    const flipOnReverse = config.flipOnReverse !== false;

    const initialCapital = Math.max(10, Number(config.initialCapital) || 10000);
    const sizeMode = config.sizeMode === 'pct_equity' ? 'pct_equity' : 'fixed';
    const sizeValue = Math.max(1, Number(config.sizeValue) || (sizeMode === 'pct_equity' ? 100 : 1000));
    const leverage = Math.max(1, Math.min(20, Number(config.leverage) || 1));
    const feeRate = Math.max(0, Number(config.feePct !== undefined ? config.feePct : 0.06)) / 100;
    const slippageRate = Math.max(0, Number(config.slippagePct !== undefined ? config.slippagePct : 0.02)) / 100;

    const slMode = config.slMode || 'off'; // 'off' | 'pct' | 'atr'
    const slValue = Math.max(0, Number(config.slValue) || 0);
    const tpMode = config.tpMode || 'off'; // 'off' | 'pct' | 'rr' | 'atr'
    const tpValue = Math.max(0, Number(config.tpValue) || 0);
    const userTrailPct = Math.max(0, Number(config.trailingStopPct) || 0);
    const trailingPct = userTrailPct > 0 ? userTrailPct : Math.max(0, Number(rawSignals.strategyTrailPct) || 0);

    const needAtr = slMode === 'atr' || tpMode === 'atr';
    const atrArr = needAtr ? ((context && context._precomputedAtr) || Engine.atr(candles, 14)) : null;

    const { startIdx, endIdx } = resolveRangeBounds(candles, config);
    const sliceCount = endIdx - startIdx + 1;
    if (sliceCount < 5 || startIdx > endIdx) {
      return { success: false, error: 'არჩეულ დიაპაზონში არასაკმარისი სანთლებია' };
    }

    let equity = initialCapital;
    let peakEquity = initialCapital;
    let maxDrawdown = 0;
    let maxDrawdownPct = 0;
    const equityCurve = [];
    const mtmValues = [];
    const buyHoldCurve = [];
    const trades = [];

    const bhStartPrice = Math.max(1e-9, Number(candles[startIdx].open || candles[startIdx].close));
    let currentPosition = null;
    let pendingSignal = null; // { type: 'LONG' | 'SHORT' | 'CLOSE' }

    function closePositionAtPrice(rawExitPrice, exitTime, reason, exitBar = null) {
      if (!currentPosition) return;
      const isLong = currentPosition.side === 'LONG';
      const exitPrice = isLong ? rawExitPrice * (1 - slippageRate) : rawExitPrice * (1 + slippageRate);
      const exitFee = exitPrice * currentPosition.qty * feeRate;
      const grossPnl = isLong
        ? (exitPrice - currentPosition.entryPrice) * currentPosition.qty
        : (currentPosition.entryPrice - exitPrice) * currentPosition.qty;
      let netPnl = grossPnl - currentPosition.entryFee - exitFee;
      const marginUsd = currentPosition.marginUsd;
      const canLiquidate = leverage > 1 || (!isLong && leverage >= 1);
      if (canLiquidate && reason === 'Liquidation') {
        netPnl = -marginUsd;
      } else if (canLiquidate && netPnl < -marginUsd) {
        netPnl = -marginUsd;
        reason = 'Liquidation';
      }
      const pnlPct = marginUsd > 0 ? (netPnl / marginUsd) * 100 : 0;

      equity = Math.max(0, equity + netPnl);
      if (equity > peakEquity) peakEquity = equity;
      const dd = peakEquity - equity;
      const ddPct = peakEquity > 0 ? (dd / peakEquity) * 100 : 0;
      if (dd > maxDrawdown) maxDrawdown = dd;
      if (ddPct > maxDrawdownPct) maxDrawdownPct = ddPct;

      trades.push({
        id: trades.length + 1,
        side: currentPosition.side,
        entryPrice: currentPosition.entryPrice,
        exitPrice,
        entryBar: currentPosition.entryBar,
        exitBar,
        entryTime: currentPosition.entryTime,
        exitTime,
        sizeUsd: Math.round(currentPosition.notionalUsd * 100) / 100,
        pnl: Math.round(netPnl * 100) / 100,
        pnlPct: Math.round(pnlPct * 100) / 100,
        feePaid: Math.round((currentPosition.entryFee + exitFee) * 100) / 100,
        equityAfter: Math.round(equity * 100) / 100,
        reason
      });
      currentPosition = null;
    }

    function openPositionAtBar(side, barIdx) {
      if (equity <= 0) return;
      const c = candles[barIdx];
      const isLong = side === 'LONG';
      const rawEntry = Number(c.open);
      const entryPrice = isLong ? rawEntry * (1 + slippageRate) : rawEntry * (1 - slippageRate);
      const marginUsd = sizeMode === 'pct_equity'
        ? Math.min(equity, Math.max(1, equity * Math.min(100, sizeValue) / 100))
        : Math.min(equity, sizeValue);
      const notionalUsd = marginUsd * leverage;
      const qty = notionalUsd / Math.max(1e-12, entryPrice);
      const entryFee = notionalUsd * feeRate;

      // Strictly use closed-bar ATR (barIdx - 1) so bar barIdx future range never leaks into open-bar SL/TP
      const barAtr = atrArr ? (barIdx > 0 && atrArr[barIdx - 1] ? atrArr[barIdx - 1] : entryPrice * 0.02) : 0;
      let slPrice = null;
      if (slMode === 'pct' && slValue > 0) {
        slPrice = isLong ? entryPrice * (1 - slValue / 100) : entryPrice * (1 + slValue / 100);
      } else if (slMode === 'atr' && slValue > 0) {
        slPrice = isLong ? Math.max(1e-12, entryPrice - barAtr * slValue) : entryPrice + barAtr * slValue;
      }

      let tpPrice = null;
      if (tpMode === 'pct' && tpValue > 0) {
        tpPrice = isLong ? entryPrice * (1 + tpValue / 100) : Math.max(1e-12, entryPrice * (1 - tpValue / 100));
      } else if (tpMode === 'atr' && tpValue > 0) {
        tpPrice = isLong ? entryPrice + barAtr * tpValue : Math.max(1e-12, entryPrice - barAtr * tpValue);
      } else if (tpMode === 'rr' && tpValue > 0) {
        const riskDist = slPrice !== null ? Math.abs(entryPrice - slPrice) : (entryPrice * 0.02);
        tpPrice = isLong ? entryPrice + riskDist * tpValue : Math.max(1e-12, entryPrice - riskDist * tpValue);
      }

      const trailDistPct = trailingPct > 0 ? trailingPct / 100 : 0;
      const trailStop = trailDistPct > 0
        ? (isLong ? entryPrice * (1 - trailDistPct) : entryPrice * (1 + trailDistPct))
        : null;

      // Isolated margin liquidation price where grossPnl - entryFee - exitFee == -marginUsd
      let liqPrice = null;
      if (qty > 0 && (leverage > 1 || (!isLong && leverage >= 1))) {
        if (isLong) {
          liqPrice = Math.max(1e-12, (entryPrice * (1 - 1 / leverage) + entryPrice * feeRate) / Math.max(1e-6, (1 - feeRate) * (1 - slippageRate)));
        } else {
          liqPrice = (entryPrice * (1 + 1 / leverage) - entryPrice * feeRate) / ((1 + feeRate) * (1 + slippageRate));
        }
      }

      currentPosition = {
        side,
        entryPrice,
        entryBar: barIdx,
        entryTime: c.time,
        qty,
        marginUsd,
        notionalUsd,
        entryFee,
        slPrice,
        tpPrice,
        liqPrice,
        trailDistPct,
        trailStop,
        bestPrice: entryPrice
      };
    }

    for (let i = startIdx; i <= endIdx; i++) {
      const c = candles[i];

      // 1. Execute pending signal at current bar's OPEN (zero look-ahead)
      if (pendingSignal) {
        if (pendingSignal.type === 'CLOSE' && currentPosition) {
          closePositionAtPrice(Number(c.open), c.time, 'Signal Exit', i);
        } else if (pendingSignal.type === 'LONG') {
          if (currentPosition && currentPosition.side === 'SHORT') {
            closePositionAtPrice(Number(c.open), c.time, flipOnReverse ? 'Signal Flip' : 'Signal Exit', i);
            if (flipOnReverse) openPositionAtBar('LONG', i);
          } else if (!currentPosition) {
            openPositionAtBar('LONG', i);
          }
        } else if (pendingSignal.type === 'SHORT') {
          if (currentPosition && currentPosition.side === 'LONG') {
            closePositionAtPrice(Number(c.open), c.time, flipOnReverse ? 'Signal Flip' : 'Signal Exit', i);
            if (flipOnReverse) openPositionAtBar('SHORT', i);
          } else if (!currentPosition) {
            openPositionAtBar('SHORT', i);
          }
        }
        pendingSignal = null;
      }

      // 2. Intra-bar Conservative Risk Check (Gap/Liquidation -> SL/Trailing Stop -> TP)
      if (currentPosition) {
        const isLong = currentPosition.side === 'LONG';
        const hi = Number(c.high);
        const lo = Number(c.low);
        const op = Number(c.open);

        // Effective protective stop = tighter of fixed SL and trailing stop
        let effStop = currentPosition.slPrice;
        let stopLabel = 'Stop Loss';
        if (currentPosition.trailStop !== null) {
          if (effStop === null) {
            effStop = currentPosition.trailStop;
            stopLabel = 'Trailing Stop';
          } else if (isLong ? (currentPosition.trailStop > effStop) : (currentPosition.trailStop < effStop)) {
            effStop = currentPosition.trailStop;
            stopLabel = 'Trailing Stop';
          }
        }

        const liqHit = currentPosition.liqPrice !== null && ((isLong && lo <= currentPosition.liqPrice) || (!isLong && hi >= currentPosition.liqPrice));
        const stopHit = effStop !== null && ((isLong && lo <= effStop) || (!isLong && hi >= effStop));

        if (liqHit && (!stopHit || (isLong ? (op <= currentPosition.liqPrice || currentPosition.liqPrice > effStop) : (op >= currentPosition.liqPrice || currentPosition.liqPrice < effStop)))) {
          closePositionAtPrice(currentPosition.liqPrice, c.time, 'Liquidation', i);
        } else if (stopHit) {
          const fill = isLong ? Math.min(op, effStop) : Math.max(op, effStop);
          closePositionAtPrice(fill, c.time, stopLabel, i);
        } else if (currentPosition.tpPrice !== null && ((isLong && hi >= currentPosition.tpPrice) || (!isLong && lo <= currentPosition.tpPrice))) {
          const fill = isLong ? Math.max(op, currentPosition.tpPrice) : Math.min(op, currentPosition.tpPrice);
          closePositionAtPrice(fill, c.time, 'Take Profit', i);
        } else if (currentPosition.trailDistPct > 0) {
          // Advance trailing stop at bar close after surviving intra-bar stop check
          if (isLong && hi > currentPosition.bestPrice) {
            currentPosition.bestPrice = hi;
            currentPosition.trailStop = Math.max(currentPosition.trailStop || 0, hi * (1 - currentPosition.trailDistPct));
          } else if (!isLong && lo < currentPosition.bestPrice) {
            currentPosition.bestPrice = lo;
            currentPosition.trailStop = Math.min(currentPosition.trailStop || Infinity, lo * (1 + currentPosition.trailDistPct));
          }
        }
      }

      // 3. Force close at end of test dataset
      if (i === endIdx && currentPosition) {
        closePositionAtPrice(Number(c.close), c.time, 'End of Dataset', i);
      }

      // 4. Evaluate signals on bar close for next bar's open
      if (i < endIdx) {
        const rawBuy = !!rawSignals.buySignals[i];
        const rawSell = !!rawSignals.sellSignals[i];
        const rawClose = !!(rawSignals.closeSignals && rawSignals.closeSignals[i]);

        const filteredBuy = rawBuy && allowLong[i];
        const filteredShort = rawSell && allowShort[i];

        if (currentPosition) {
          if (rawClose) {
            pendingSignal = { type: 'CLOSE' };
          } else if (currentPosition.side === 'LONG' && rawSell) {
            if (allowDirShort && flipOnReverse && filteredShort) {
              pendingSignal = { type: 'SHORT' };
            } else {
              pendingSignal = { type: 'CLOSE' };
            }
          } else if (currentPosition.side === 'SHORT' && rawBuy) {
            if (allowDirLong && flipOnReverse && filteredBuy) {
              pendingSignal = { type: 'LONG' };
            } else {
              pendingSignal = { type: 'CLOSE' };
            }
          }
        } else {
          if (filteredBuy && allowDirLong) {
            pendingSignal = { type: 'LONG' };
          } else if (filteredShort && allowDirShort) {
            pendingSignal = { type: 'SHORT' };
          }
        }
      }

      // 5. Mark-to-market equity & Buy-and-Hold benchmark
      let floatingPnl = 0;
      if (currentPosition) {
        const isLong = currentPosition.side === 'LONG';
        const curPx = isLong ? Number(c.close) * (1 - slippageRate) : Number(c.close) * (1 + slippageRate);
        const exitFee = curPx * currentPosition.qty * feeRate;
        const gross = isLong
          ? (curPx - currentPosition.entryPrice) * currentPosition.qty
          : (currentPosition.entryPrice - curPx) * currentPosition.qty;
        floatingPnl = gross - currentPosition.entryFee - exitFee;
      }
      const curMtm = Math.max(0, equity + floatingPnl);
      if (curMtm > peakEquity) peakEquity = curMtm;
      const dd = peakEquity - curMtm;
      const ddPct = peakEquity > 0 ? (dd / peakEquity) * 100 : 0;
      if (dd > maxDrawdown) maxDrawdown = dd;
      if (ddPct > maxDrawdownPct) maxDrawdownPct = ddPct;

      mtmValues.push(curMtm);
      equityCurve.push({ time: c.time, equity: Math.round(curMtm * 100) / 100 });
      const bhEquity = initialCapital * (Number(c.close) / bhStartPrice);
      buyHoldCurve.push({ time: c.time, equity: Math.round(bhEquity * 100) / 100 });
    }

    const winningTrades = trades.filter(t => t.pnl > 0);
    const losingTrades = trades.filter(t => t.pnl < 0);
    const winRate = trades.length > 0 ? (winningTrades.length / trades.length) * 100 : 0;
    const grossProfit = winningTrades.reduce((s, t) => s + t.pnl, 0);
    const grossLoss = Math.abs(losingTrades.reduce((s, t) => s + t.pnl, 0));
    const profitFactor = grossLoss > 0 ? (grossProfit / grossLoss) : (grossProfit > 0 ? Infinity : 0);
    const netProfit = equity - initialCapital;
    const netProfitPct = (netProfit / initialCapital) * 100;
    const avgWin = winningTrades.length > 0 ? grossProfit / winningTrades.length : 0;
    const avgLoss = losingTrades.length > 0 ? grossLoss / losingTrades.length : 0;
    const expectancy = trades.length > 0 ? netProfit / trades.length : 0;

    const bhEndEq = buyHoldCurve.length > 0 ? buyHoldCurve[buyHoldCurve.length - 1].equity : initialCapital;
    const buyHoldPct = ((bhEndEq - initialCapital) / initialCapital) * 100;
    const alphaPct = netProfitPct - buyHoldPct;

    const returns = [];
    for (let k = 1; k < mtmValues.length; k++) {
      const pEq = mtmValues[k - 1];
      const cEq = mtmValues[k];
      if (pEq > 0) returns.push((cEq - pEq) / pEq);
    }
    const barSeconds = sliceCount > 1
      ? Math.max(1, (Number(candles[endIdx].time) - Number(candles[startIdx].time)) / (sliceCount - 1))
      : 86400;
    const nRet = returns.length;
    const sampleYears = (nRet * barSeconds) / (365 * 24 * 3600);
    let sharpeRatio = null;
    let sortinoRatio = null;
    if (nRet > 1 && sampleYears >= 0.02) {
      const meanR = returns.reduce((a, b) => a + b, 0) / nRet;
      const variance = returns.reduce((a, b) => a + Math.pow(b - meanR, 2), 0) / (nRet - 1);
      const stdR = Math.sqrt(variance);
      const downVar = returns.reduce((a, b) => a + (b < 0 ? Math.pow(b, 2) : 0), 0) / (nRet - 1);
      const downStd = Math.sqrt(downVar);
      const annFactor = Math.sqrt(Math.max(1, Math.min(525600, (365 * 24 * 3600) / barSeconds)));
      sharpeRatio = stdR > 0 ? (meanR / stdR) * annFactor : 0;
      sortinoRatio = downStd > 0 ? (meanR / downStd) * annFactor : 0;
      sharpeRatio = isFinite(sharpeRatio) ? Math.round(sharpeRatio * 100) / 100 : null;
      sortinoRatio = isFinite(sortinoRatio) ? Math.round(sortinoRatio * 100) / 100 : null;
    }

    return {
      success: true,
      strategyId,
      barsTested: sliceCount,
      initialCapital,
      finalEquity: Math.round(equity * 100) / 100,
      netProfit: Math.round(netProfit * 100) / 100,
      netProfitPct: Math.round(netProfitPct * 100) / 100,
      buyHoldPct: Math.round(buyHoldPct * 100) / 100,
      alphaPct: Math.round(alphaPct * 100) / 100,
      winRate: Math.round(winRate * 10) / 10,
      profitFactor: isFinite(profitFactor) ? Math.round(profitFactor * 100) / 100 : Infinity,
      maxDrawdown: Math.round(maxDrawdown * 100) / 100,
      maxDrawdownPct: Math.round(maxDrawdownPct * 10) / 10,
      sharpeRatio,
      sortinoRatio,
      expectancy: Math.round(expectancy * 100) / 100,
      avgWin: Math.round(avgWin * 100) / 100,
      avgLoss: Math.round(avgLoss * 100) / 100,
      totalTrades: trades.length,
      longTrades: trades.filter(t => t.side === 'LONG').length,
      shortTrades: trades.filter(t => t.side === 'SHORT').length,
      winningTradesCount: winningTrades.length,
      losingTradesCount: losingTrades.length,
      trades,
      equityCurve,
      buyHoldCurve
    };
  }

  async function runUniversalBacktestAsync(config = {}, candles = [], context = {}) {
    if (!Array.isArray(candles) || candles.length < 10) {
      return { success: false, error: 'ბექთესტისთვის საჭიროა მინიმუმ 10 სანთელი' };
    }
    const strategyId = config.strategyId || 'ind-ema-cross';
    if (strategyId === 'current_editor' && !(context && context._precomputedSignals)) {
      const preSignals = await evaluateIndicatorSignalsAsync(
        strategyId,
        candles,
        config.params || {},
        config.signalMode || null,
        context
      );
      if (preSignals && preSignals.error) {
        return { success: false, error: preSignals.error };
      }
      return runUniversalBacktest(config, candles, Object.assign({}, context, { _precomputedSignals: preSignals }));
    }
    return runUniversalBacktest(config, candles, context);
  }

  function _sortOptimizerResults(results, sortBy) {
    results.sort((a, b) => {
      if (sortBy === 'minDD') return a.maxDrawdownPct - b.maxDrawdownPct;
      if (sortBy === 'sharpeRatio') return (b.sharpeRatio ?? -Infinity) - (a.sharpeRatio ?? -Infinity);
      if (sortBy === 'winRate') return b.winRate - a.winRate;
      if (sortBy === 'profitFactor') {
        const pa = isFinite(a.profitFactor) ? a.profitFactor : 999;
        const pb = isFinite(b.profitFactor) ? b.profitFactor : 999;
        return pb - pa;
      }
      return b.netProfitPct - a.netProfitPct;
    });
  }

  function _prepareSweepContext(baseConfig, candles, context, paramName) {
    const preCtx = Object.assign({}, context);
    const filterCfg = baseConfig.filter || baseConfig.confirmation || { id: 'none' };
    if (!preCtx._precomputedFilter) {
      preCtx._precomputedFilter = computeConfirmationMask(filterCfg, candles);
    }
    if (!preCtx._precomputedAtr && (baseConfig.slMode === 'atr' || baseConfig.tpMode === 'atr' || paramName === 'slValue' || paramName === 'tpValue')) {
      preCtx._precomputedAtr = Engine.atr(candles, 14);
    }
    const isRiskParam = (paramName === 'slValue' || paramName === 'tpValue' || paramName === 'trailingStopPct');
    if (isRiskParam && !preCtx._precomputedSignals && baseConfig.strategyId !== 'current_editor') {
      const sig = evaluateIndicatorSignals(
        baseConfig.strategyId || 'ind-ema-cross',
        candles,
        baseConfig.params || {},
        baseConfig.signalMode || null,
        preCtx
      );
      if (sig && !sig.error) preCtx._precomputedSignals = sig;
    }
    return preCtx;
  }

  function _buildSweepValues(sweepSpec) {
    const start = Number(sweepSpec.start);
    const end = Number(sweepSpec.end);
    const step = Number(sweepSpec.step);
    if (!isFinite(start) || !isFinite(end) || !isFinite(step) || step <= 0 || start > end) {
      return null;
    }
    const values = [];
    for (let v = start; v <= end + step * 0.001 && values.length < 500; v += step) {
      values.push(Math.round(v * 1000) / 1000);
    }
    return values;
  }

  function _runSingleSweepStep(baseConfig, candles, preCtx, paramName, val) {
    const cfg = structuredClone(baseConfig);
    const legMatch = /^leg(\d+)\.([A-Za-z0-9_]+)$/.exec(String(paramName));
    if (legMatch) {
      const legIdx = Number(legMatch[1]);
      cfg.params = cfg.params || {};
      const combo = cfg.params.combo ? structuredClone(cfg.params.combo) : { legs: [] };
      if (!Array.isArray(combo.legs) || !combo.legs[legIdx]) return null;
      combo.legs[legIdx].params = Object.assign({}, combo.legs[legIdx].params || {}, { [legMatch[2]]: val });
      cfg.params.combo = combo;
    } else if (paramName === 'slValue' || paramName === 'tpValue' || paramName === 'trailingStopPct') {
      cfg[paramName] = val;
      if (paramName === 'slValue' && cfg.slMode === 'off') cfg.slMode = 'pct';
      if (paramName === 'tpValue' && cfg.tpMode === 'off') cfg.tpMode = 'pct';
    } else {
      cfg.params = cfg.params || {};
      cfg.params[paramName] = val;
    }
    const bt = runUniversalBacktest(cfg, candles, preCtx);
    if (!bt.success) return null;
    return {
      paramName,
      paramValue: val,
      params: cfg.params,
      riskPatch: { slValue: cfg.slValue, tpValue: cfg.tpValue, trailingStopPct: cfg.trailingStopPct, slMode: cfg.slMode, tpMode: cfg.tpMode },
      netProfit: bt.netProfit,
      netProfitPct: bt.netProfitPct,
      winRate: bt.winRate,
      profitFactor: bt.profitFactor,
      maxDrawdownPct: bt.maxDrawdownPct,
      sharpeRatio: bt.sharpeRatio,
      totalTrades: bt.totalTrades
    };
  }

  function optimizeUniversalStrategy(baseConfig, candles, sweepSpec = {}, context = {}) {
    const paramName = sweepSpec.paramName || 'length';
    const sortBy = sweepSpec.sortBy || 'netProfitPct';
    const values = _buildSweepValues(sweepSpec);
    if (!values) {
      return { success: false, error: 'Invalid optimization range' };
    }
    const preCtx = _prepareSweepContext(baseConfig, candles, context, paramName);
    const results = [];
    for (const val of values) {
      const row = _runSingleSweepStep(baseConfig, candles, preCtx, paramName, val);
      if (row) results.push(row);
    }
    _sortOptimizerResults(results, sortBy);
    return { success: true, totalRuns: results.length, best: results[0] || null, results };
  }

  async function optimizeUniversalStrategyAsync(baseConfig, candles, sweepSpec = {}, context = {}, opts = {}) {
    const paramName = sweepSpec.paramName || 'length';
    const sortBy = sweepSpec.sortBy || 'netProfitPct';
    const values = _buildSweepValues(sweepSpec);
    if (!values) {
      return { success: false, error: 'Invalid optimization range' };
    }
    const preCtx = _prepareSweepContext(baseConfig, candles, context, paramName);
    const sid = String(baseConfig.strategyId || '');
    const isCustomScript = sid === 'current_editor' || sid.startsWith('CUSTOM:');
    const isRiskParam = paramName === 'slValue' || paramName === 'tpValue' || paramName === 'trailingStopPct';
    if (isCustomScript && isRiskParam) {
      const sig = await evaluateIndicatorSignalsAsync(sid, candles, baseConfig.params || {}, baseConfig.signalMode || null, preCtx);
      if (sig && sig.error) return { success: false, error: sig.error };
      preCtx._precomputedSignals = sig;
    }
    const chunkSize = Math.max(1, Number(opts.chunkSize) || 15);
    const results = [];
    for (let i = 0; i < values.length; i += chunkSize) {
      if (typeof opts.isCancelled === 'function' && opts.isCancelled()) break;
      const endChunk = Math.min(i + chunkSize, values.length);
      for (let k = i; k < endChunk; k++) {
        if (isCustomScript && !isRiskParam) {
          if (typeof opts.isCancelled === 'function' && opts.isCancelled()) break;
          const cfg = structuredClone(baseConfig);
          cfg.params = cfg.params || {};
          cfg.params[paramName] = values[k];
          const stepCtx = Object.assign({}, preCtx, { _precomputedSignals: null });
          const sig = await evaluateIndicatorSignalsAsync(sid, candles, cfg.params, cfg.signalMode || null, stepCtx);
          if (sig && sig.error) continue;
          const row = _runSingleSweepStep(cfg, candles, Object.assign(stepCtx, { _precomputedSignals: sig }), paramName, values[k]);
          if (row) results.push(row);
        } else {
          const row = _runSingleSweepStep(baseConfig, candles, preCtx, paramName, values[k]);
          if (row) results.push(row);
        }
      }
      if (typeof opts.onProgress === 'function') opts.onProgress(endChunk, values.length);
      await new Promise(r => setTimeout(r, 0));
    }
    _sortOptimizerResults(results, sortBy);
    return { success: true, totalRuns: results.length, best: results[0] || null, results };
  }

  function _runSingleCompareStep(def, baseConfig, candles, preCtx) {
    if (!def || def.pseudo) return null;
    const cfg = Object.assign({}, baseConfig, {
      strategyId: def.id,
      signalMode: def.signalModes[0]?.id || null,
      params: {}
    });
    const bt = runUniversalBacktest(cfg, candles, preCtx);
    if (!bt.success) return null;
    return {
      id: def.id,
      name: def.name,
      category: def.category,
      signalMode: cfg.signalMode,
      netProfit: bt.netProfit,
      netProfitPct: bt.netProfitPct,
      buyHoldPct: bt.buyHoldPct,
      alphaPct: bt.alphaPct,
      winRate: bt.winRate,
      profitFactor: bt.profitFactor,
      maxDrawdownPct: bt.maxDrawdownPct,
      sharpeRatio: bt.sharpeRatio,
      totalTrades: bt.totalTrades
    };
  }

  function compareIndicators(strategyIds = [], baseConfig = {}, candles = [], context = {}) {
    const ids = (Array.isArray(strategyIds) && strategyIds.length)
      ? strategyIds
      : INDICATOR_STRATEGY_REGISTRY.filter(s => !s.pseudo).map(s => s.id);
    const preCtx = _prepareSweepContext(baseConfig, candles, context, '');
    delete preCtx._precomputedSignals;
    const rows = [];
    for (const sid of ids) {
      const def = getIndicatorStrategyDef(sid);
      if (!def) continue;
      const row = _runSingleCompareStep(def, baseConfig, candles, preCtx);
      if (row) rows.push(row);
    }
    rows.sort((a, b) => b.netProfitPct - a.netProfitPct);
    return { success: true, rows };
  }

  async function compareIndicatorsAsync(strategyIds = [], baseConfig = {}, candles = [], context = {}, opts = {}) {
    const ids = (Array.isArray(strategyIds) && strategyIds.length)
      ? strategyIds
      : INDICATOR_STRATEGY_REGISTRY.filter(s => !s.pseudo).map(s => s.id);
    const preCtx = _prepareSweepContext(baseConfig, candles, context, '');
    delete preCtx._precomputedSignals;
    const chunkSize = Math.max(1, Number(opts.chunkSize) || 6);
    const rows = [];
    for (let i = 0; i < ids.length; i += chunkSize) {
      if (typeof opts.isCancelled === 'function' && opts.isCancelled()) break;
      const endChunk = Math.min(i + chunkSize, ids.length);
      for (let k = i; k < endChunk; k++) {
        const def = getIndicatorStrategyDef(ids[k]);
        if (!def) continue;
        const row = _runSingleCompareStep(def, baseConfig, candles, preCtx);
        if (row) rows.push(row);
      }
      if (typeof opts.onProgress === 'function') opts.onProgress(endChunk, ids.length);
      await new Promise(r => setTimeout(r, 0));
    }
    rows.sort((a, b) => b.netProfitPct - a.netProfitPct);
    return { success: true, rows };
  }

  const StrategyTesterEngine = {
    INDICATOR_STRATEGY_REGISTRY,
    CONFIRMATION_FILTERS,
    COMBO_STRATEGY_ID,
    COMBO_MAX_LEGS,
    computeComboSignals,
    getIndicatorStrategyDef,
    evaluateIndicatorSignals,
    evaluateIndicatorSignalsAsync,
    computeConfirmationMask,
    runUniversalBacktest,
    runUniversalBacktestAsync,
    optimizeUniversalStrategy,
    optimizeUniversalStrategyAsync,
    compareIndicators,
    compareIndicatorsAsync
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = StrategyTesterEngine;
  } else {
    root.StrategyTesterEngine = StrategyTesterEngine;
  }
})(typeof window !== 'undefined' ? window : globalThis);
