/**
 * OmniChart Studio - Professional Indicators & Scripting DSL Engine
 * Zero dependencies, pure vanilla JavaScript.
 * Supports built-in indicators and custom Pine-style JS scripts.
 */

const IndicatorsEngine = (function () {
  'use strict';

  // --- Utility Array Extractors ---
  function getCloses(candles) { return candles.map(c => c.close); }
  function getOpens(candles) { return candles.map(c => c.open); }
  function getHighs(candles) { return candles.map(c => c.high); }
  function getLows(candles) { return candles.map(c => c.low); }
  function getVolumes(candles) { return candles.map(c => c.volume); }
  function getHL2(candles) { return candles.map(c => (c.high + c.low) / 2); }
  function getHLC3(candles) { return candles.map(c => (c.high + c.low + c.close) / 3); }
  function getOHLC4(candles) { return candles.map(c => (c.open + c.high + c.low + c.close) / 4); }

  // --- 1. Basic Moving Averages ---
  function sma(series, period) {
    const res = new Array(series.length).fill(null);
    let sum = 0;
    for (let i = 0; i < series.length; i++) {
      const v = series[i];
      if (v === null || isNaN(v)) {
        sum = 0;
        continue;
      }
      sum += v;
      if (i >= period) {
        sum -= series[i - period];
      }
      if (i >= period - 1) {
        res[i] = sum / period;
      }
    }
    return res;
  }

  function ema(series, period) {
    const res = new Array(series.length).fill(null);
    const k = 2 / (period + 1);
    let prevEma = null;

    // Find first valid window for seed
    let sum = 0;
    let count = 0;
    for (let i = 0; i < series.length; i++) {
      const v = series[i];
      if (v === null || isNaN(v)) continue;
      sum += v;
      count++;
      if (count === period) {
        prevEma = sum / period;
        res[i] = prevEma;
      } else if (count > period) {
        prevEma = (v - prevEma) * k + prevEma;
        res[i] = prevEma;
      }
    }
    return res;
  }

  function wma(series, period) {
    const res = new Array(series.length).fill(null);
    const denom = (period * (period + 1)) / 2;
    for (let i = period - 1; i < series.length; i++) {
      let num = 0;
      let valid = true;
      for (let j = 0; j < period; j++) {
        const v = series[i - (period - 1 - j)];
        if (v === null || isNaN(v)) { valid = false; break; }
        num += v * (j + 1);
      }
      if (valid) res[i] = num / denom;
    }
    return res;
  }

  // Standard Deviation
  function stdev(series, period) {
    const ma = sma(series, period);
    const res = new Array(series.length).fill(null);
    for (let i = period - 1; i < series.length; i++) {
      const avg = ma[i];
      if (avg === null) continue;
      let varianceSum = 0;
      for (let j = 0; j < period; j++) {
        const diff = series[i - j] - avg;
        varianceSum += diff * diff;
      }
      res[i] = Math.sqrt(varianceSum / period);
    }
    return res;
  }

  // --- 2. Advanced Overlay Indicators ---

  function bollingerBands(series, period = 20, mult = 2.0) {
    const middle = sma(series, period);
    const sd = stdev(series, period);
    const upper = new Array(series.length).fill(null);
    const lower = new Array(series.length).fill(null);
    for (let i = 0; i < series.length; i++) {
      if (middle[i] !== null && sd[i] !== null) {
        upper[i] = middle[i] + sd[i] * mult;
        lower[i] = middle[i] - sd[i] * mult;
      }
    }
    return { middle, upper, lower };
  }

  function vwap(candles) {
    const res = new Array(candles.length).fill(null);
    let cumVol = 0;
    let cumVolPrice = 0;
    let currentDay = null;

    for (let i = 0; i < candles.length; i++) {
      const c = candles[i];
      const date = new Date(c.time * 1000).getUTCDate();
      if (currentDay === null || date !== currentDay) {
        currentDay = date;
        cumVol = 0;
        cumVolPrice = 0;
      }
      const typ = (c.high + c.low + c.close) / 3;
      const vol = c.volume > 0 ? c.volume : 1;
      cumVol += vol;
      cumVolPrice += typ * vol;
      res[i] = cumVol > 0 ? cumVolPrice / cumVol : typ;
    }
    return res;
  }

  function atr(candles, period = 14) {
    const tr = new Array(candles.length).fill(0);
    for (let i = 0; i < candles.length; i++) {
      const c = candles[i];
      if (i === 0) {
        tr[i] = c.high - c.low;
      } else {
        const prevC = candles[i - 1].close;
        const hl = c.high - c.low;
        const hc = Math.abs(c.high - prevC);
        const lc = Math.abs(c.low - prevC);
        tr[i] = Math.max(hl, hc, lc);
      }
    }
    // Wilder's smoothing for ATR
    const res = new Array(candles.length).fill(null);
    let sum = 0;
    for (let i = 0; i < candles.length; i++) {
      if (i < period) {
        sum += tr[i];
        if (i === period - 1) res[i] = sum / period;
      } else {
        res[i] = (res[i - 1] * (period - 1) + tr[i]) / period;
      }
    }
    return res;
  }

  function supertrend(candles, period = 10, factor = 3.0) {
    const atrVals = atr(candles, period);
    const hl2 = getHL2(candles);
    const upperBand = new Array(candles.length).fill(0);
    const lowerBand = new Array(candles.length).fill(0);
    const supertrend = new Array(candles.length).fill(null);
    const direction = new Array(candles.length).fill(1); // 1 = Bull, -1 = Bear

    for (let i = 0; i < candles.length; i++) {
      if (atrVals[i] === null) continue;
      const mid = hl2[i];
      const offset = factor * atrVals[i];
      let basicUpper = mid + offset;
      let basicLower = mid - offset;

      if (i === 0 || upperBand[i - 1] === 0) {
        upperBand[i] = basicUpper;
        lowerBand[i] = basicLower;
      } else {
        upperBand[i] = (basicUpper < upperBand[i - 1] || candles[i - 1].close > upperBand[i - 1]) ? basicUpper : upperBand[i - 1];
        lowerBand[i] = (basicLower > lowerBand[i - 1] || candles[i - 1].close < lowerBand[i - 1]) ? basicLower : lowerBand[i - 1];
      }

      let prevDir = (i > 0) ? direction[i - 1] : 1;
      let currDir = prevDir;
      if (prevDir === 1 && candles[i].close < lowerBand[i]) {
        currDir = -1;
      } else if (prevDir === -1 && candles[i].close > upperBand[i]) {
        currDir = 1;
      }
      direction[i] = currDir;
      supertrend[i] = (currDir === 1) ? lowerBand[i] : upperBand[i];
    }

    return { supertrend, direction };
  }

  function pivotPoints(candles, leftBars = 8, rightBars = 8) {
    const pivots = [];
    for (let i = leftBars; i < candles.length - rightBars; i++) {
      const curH = candles[i].high;
      const curL = candles[i].low;
      let isHigh = true;
      let isLow = true;
      for (let j = i - leftBars; j <= i + rightBars; j++) {
        if (j === i) continue;
        if (candles[j].high >= curH) isHigh = false;
        if (candles[j].low <= curL) isLow = false;
      }
      if (isHigh) pivots.push({ type: 'HIGH', price: curH, time: candles[i].time, index: i });
      if (isLow) pivots.push({ type: 'LOW', price: curL, time: candles[i].time, index: i });
    }
    return pivots;
  }

  // --- 3. Oscillators / Sub-pane Indicators ---

  function rsi(series, period = 14) {
    const res = new Array(series.length).fill(null);
    let gains = 0;
    let losses = 0;

    for (let i = 1; i < series.length; i++) {
      const diff = series[i] - series[i - 1];
      const g = diff > 0 ? diff : 0;
      const l = diff < 0 ? -diff : 0;

      if (i <= period) {
        gains += g;
        losses += l;
        if (i === period) {
          const avgG = gains / period;
          const avgL = losses / period;
          const rs = avgL === 0 ? 100 : avgG / avgL;
          res[i] = 100 - (100 / (1 + rs));
        }
      } else {
        const prevRes = res[i - 1];
        if (prevRes === null) continue;
        // Smoothed Wilder's method
        gains = (gains * (period - 1) + g) / period;
        losses = (losses * (period - 1) + l) / period;
        const rs = losses === 0 ? 100 : gains / losses;
        res[i] = 100 - (100 / (1 + rs));
      }
    }
    return res;
  }

  function macd(series, fastPeriod = 12, slowPeriod = 26, signalPeriod = 9) {
    const fastEma = ema(series, fastPeriod);
    const slowEma = ema(series, slowPeriod);
    const macdLine = new Array(series.length).fill(null);

    for (let i = 0; i < series.length; i++) {
      if (fastEma[i] !== null && slowEma[i] !== null) {
        macdLine[i] = fastEma[i] - slowEma[i];
      }
    }

    const signalLine = ema(macdLine, signalPeriod);
    const hist = new Array(series.length).fill(null);
    for (let i = 0; i < series.length; i++) {
      if (macdLine[i] !== null && signalLine[i] !== null) {
        hist[i] = macdLine[i] - signalLine[i];
      }
    }
    return { macd: macdLine, signal: signalLine, hist };
  }

  function obv(candles) {
    const res = new Array(candles.length).fill(0);
    let currentObv = 0;
    for (let i = 1; i < candles.length; i++) {
      const curC = candles[i].close;
      const prevC = candles[i - 1].close;
      const vol = candles[i].volume || 0;
      if (curC > prevC) currentObv += vol;
      else if (curC < prevC) currentObv -= vol;
      res[i] = currentObv;
    }
    return res;
  }

  // --- 4. Volume Profile Visible Range (VPVR) ---
  function computeVPVR(candles, numBins = 30) {
    if (!candles || candles.length === 0) return null;
    let minPrice = Infinity;
    let maxPrice = -Infinity;

    for (let i = 0; i < candles.length; i++) {
      if (candles[i].low < minPrice) minPrice = candles[i].low;
      if (candles[i].high > maxPrice) maxPrice = candles[i].high;
    }
    if (minPrice >= maxPrice || minPrice === Infinity) return null;

    const binSize = (maxPrice - minPrice) / numBins;
    const bins = [];
    for (let b = 0; b < numBins; b++) {
      bins.push({
        low: minPrice + b * binSize,
        high: minPrice + (b + 1) * binSize,
        mid: minPrice + (b + 0.5) * binSize,
        bullVol: 0,
        bearVol: 0,
        totalVol: 0
      });
    }

    let grandTotalVol = 0;
    for (let i = 0; i < candles.length; i++) {
      const c = candles[i];
      const vol = c.volume || 1;
      const isBull = c.close >= c.open;
      const barH = c.high;
      const barL = c.low;
      const range = Math.max(barH - barL, binSize * 0.2);

      // Distribute volume proportionally to overlapping bins
      for (let b = 0; b < numBins; b++) {
        const bin = bins[b];
        const overlap = Math.max(0, Math.min(barH, bin.high) - Math.max(barL, bin.low));
        if (overlap > 0) {
          const ratio = overlap / range;
          const assignedVol = vol * ratio;
          if (isBull) bin.bullVol += assignedVol;
          else bin.bearVol += assignedVol;
          bin.totalVol += assignedVol;
          grandTotalVol += assignedVol;
        }
      }
    }

    // Find Point of Control (POC) and Value Area (70%)
    let maxBinVol = 0;
    let pocBin = bins[0];
    for (let b = 0; b < numBins; b++) {
      if (bins[b].totalVol > maxBinVol) {
        maxBinVol = bins[b].totalVol;
        pocBin = bins[b];
      }
    }

    return {
      minPrice,
      maxPrice,
      bins,
      pocPrice: pocBin.mid,
      maxBinVol,
      grandTotalVol
    };
  }

  // --- 5. Pine-Script Style Custom DSL Sandbox ---
  function runCustomScript(code, candles, params = {}) {
    const closes = getCloses(candles);
    const opens = getOpens(candles);
    const highs = getHighs(candles);
    const lows = getLows(candles);
    const volumes = getVolumes(candles);
    const hl2 = getHL2(candles);
    const hlc3 = getHLC3(candles);
    const ohlc4 = getOHLC4(candles);

    const plots = [];
    const hlines = [];
    const bands = [];
    const shapes = [];

    // Helper functions exposed directly inside user scripts
    const sandboxEnv = {
      // Data series
      close: closes,
      open: opens,
      high: highs,
      low: lows,
      volume: volumes,
      hl2: hl2,
      hlc3: hlc3,
      ohlc4: ohlc4,
      candles: candles,
      params: params || {},

      // Built-in calculations
      sma: (series, len) => sma(series, len),
      ema: (series, len) => ema(series, len),
      wma: (series, len) => wma(series, len),
      stdev: (series, len) => stdev(series, len),
      rsi: (series, len) => rsi(series, len),
      atr: (len) => atr(candles, len),
      bb: (series, len, mult) => bollingerBands(series, len, mult),

      highest: (series, len) => {
        const res = new Array(series.length).fill(null);
        for (let i = len - 1; i < series.length; i++) {
          let maxVal = -Infinity;
          for (let j = 0; j < len; j++) {
            if (series[i - j] > maxVal) maxVal = series[i - j];
          }
          res[i] = maxVal;
        }
        return res;
      },

      lowest: (series, len) => {
        const res = new Array(series.length).fill(null);
        for (let i = len - 1; i < series.length; i++) {
          let minVal = Infinity;
          for (let j = 0; j < len; j++) {
            if (series[i - j] < minVal) minVal = series[i - j];
          }
          res[i] = minVal;
        }
        return res;
      },

      crossover: (s1, s2) => {
        const res = new Array(s1.length).fill(false);
        for (let i = 1; i < s1.length; i++) {
          const v1 = s1[i], v1Prev = s1[i - 1];
          const v2 = typeof s2 === 'number' ? s2 : s2[i];
          const v2Prev = typeof s2 === 'number' ? s2 : s2[i - 1];
          if (v1 !== null && v1Prev !== null && v2 !== null && v2Prev !== null) {
            res[i] = v1Prev <= v2Prev && v1 > v2;
          }
        }
        return res;
      },

      crossunder: (s1, s2) => {
        const res = new Array(s1.length).fill(false);
        for (let i = 1; i < s1.length; i++) {
          const v1 = s1[i], v1Prev = s1[i - 1];
          const v2 = typeof s2 === 'number' ? s2 : s2[i];
          const v2Prev = typeof s2 === 'number' ? s2 : s2[i - 1];
          if (v1 !== null && v1Prev !== null && v2 !== null && v2Prev !== null) {
            res[i] = v1Prev >= v2Prev && v1 < v2;
          }
        }
        return res;
      },

      // Plotting outputs
      plot: (series, opts = {}) => {
        plots.push({
          name: opts.name || 'Plot',
          color: opts.color || '#3b82f6',
          width: opts.width || 1.8,
          style: opts.style || 'line',
          series: series
        });
      },

      hline: (val, opts = {}) => {
        hlines.push({
          value: Number(val),
          color: opts.color || '#64748b',
          dashed: opts.dashed !== false,
          label: opts.label || String(val)
        });
      },

      plotBand: (upperSeries, lowerSeries, opts = {}) => {
        bands.push({
          name: opts.name || 'Band',
          upper: upperSeries,
          lower: lowerSeries,
          color: opts.color || '#3b82f6',
          fill: opts.fill || 'rgba(59, 130, 246, 0.1)'
        });
      },

      plotShape: (conditionSeries, opts = {}) => {
        shapes.push({
          location: opts.location || 'belowbar', // 'abovebar' | 'belowbar'
          color: opts.color || '#10b981',
          text: opts.text || '',
          shape: opts.shape || 'triangleup',
          conditions: conditionSeries
        });
      }
    };

    try {
      const keys = Object.keys(sandboxEnv);
      const vals = Object.values(sandboxEnv);
      const scriptFn = new Function(...keys, code);
      scriptFn(...vals);
      return { success: true, plots, hlines, bands, shapes };
    } catch (err) {
      return { success: false, error: err.message, plots: [], hlines: [], bands: [], shapes: [] };
    }
  }

  return {
    sma,
    ema,
    wma,
    stdev,
    bollingerBands,
    vwap,
    atr,
    supertrend,
    pivotPoints,
    rsi,
    macd,
    obv,
    computeVPVR,
    runCustomScript,
    getCloses,
    getHighs,
    getLows
  };
})();

if (typeof module !== 'undefined' && module.exports) {
  module.exports = IndicatorsEngine;
}
