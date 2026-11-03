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
    if (!series || period <= 0) return res;
    let windowVals = [];
    let sum = 0;
    for (let i = 0; i < series.length; i++) {
      const v = series[i];
      if (v === null || v === undefined || isNaN(v)) {
        windowVals = [];
        sum = 0;
        continue;
      }
      windowVals.push(v);
      sum += v;
      if (windowVals.length > period) {
        sum -= windowVals.shift();
      }
      if (windowVals.length === period) {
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
          if (avgL === 0) {
            res[i] = avgG === 0 ? 50 : 100;
          } else if (avgG === 0) {
            res[i] = 0;
          } else {
            const rs = avgG / avgL;
            res[i] = 100 - (100 / (1 + rs));
          }
        }
      } else {
        const prevRes = res[i - 1];
        if (prevRes === null) continue;
        // Smoothed Wilder's method
        gains = (gains * (period - 1) + g) / period;
        losses = (losses * (period - 1) + l) / period;
        if (losses === 0) {
          res[i] = gains === 0 ? 50 : 100;
        } else if (gains === 0) {
          res[i] = 0;
        } else {
          const rs = gains / losses;
          res[i] = 100 - (100 / (1 + rs));
        }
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
    let pocIdx = 0;
    let pocBin = bins[0];
    for (let b = 0; b < numBins; b++) {
      if (bins[b].totalVol > maxBinVol) {
        maxBinVol = bins[b].totalVol;
        pocBin = bins[b];
        pocIdx = b;
      }
    }

    // Value Area: 70% of total volume expanding outward from POC
    const targetVaVol = grandTotalVol * 0.70;
    let currentVaVol = pocBin.totalVol;
    let upIdx = pocIdx;
    let downIdx = pocIdx;

    while (currentVaVol < targetVaVol && (upIdx < numBins - 1 || downIdx > 0)) {
      const nextUpVol = upIdx < numBins - 1 ? bins[upIdx + 1].totalVol : 0;
      const nextDownVol = downIdx > 0 ? bins[downIdx - 1].totalVol : 0;
      if (nextUpVol >= nextDownVol && upIdx < numBins - 1) {
        upIdx++;
        currentVaVol += bins[upIdx].totalVol;
      } else if (downIdx > 0) {
        downIdx--;
        currentVaVol += bins[downIdx].totalVol;
      } else if (upIdx < numBins - 1) {
        upIdx++;
        currentVaVol += bins[upIdx].totalVol;
      } else {
        break;
      }
    }

    for (let b = 0; b < numBins; b++) {
      bins[b].isValueArea = (b >= downIdx && b <= upIdx);
    }

    return {
      minPrice,
      maxPrice,
      bins,
      pocPrice: pocBin.mid,
      vah: bins[upIdx].high,
      val: bins[downIdx].low,
      maxBinVol,
      grandTotalVol
    };
  }

  function _injectSandboxGuards(code, maxIterations = 200000, maxMs = 1500) {
    const header = `
      let __ops = 0;
      const __t0 = Date.now();
      const __loopGuard = () => {
        if (++__ops > ${maxIterations}) {
          throw new Error("Execution limit exceeded (possible infinite loop)");
        }
        if ((__ops & 2047) === 0 && Date.now() - __t0 > ${maxMs}) {
          throw new Error("Script execution timed out (> ${maxMs}ms)");
        }
      };
    `;
    let transformed = code.replace(/\b(for|while)\s*\(([^)]*)\)\s*\{/g, '$1 ($2) { __loopGuard(); ');
    transformed = transformed.replace(/\bdo\s*\{/g, 'do { __loopGuard(); ');
    transformed = transformed.replace(/\b(while|for)\s*\(([^)]+)\)\s*([^{;\n]+;)/g, '$1 ($2) { __loopGuard(); $3 }');
    return header + '\n' + transformed;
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
      gaussianChannel: (len, poles, mult, lag, fast) => gaussianChannel(candles, len, poles, mult, lag, fast),
      gaussianFilter: (series, len, poles, fast) => gaussianFilter(series, len, poles, fast),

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
      const safeCode = _injectSandboxGuards(code);
      const scriptFn = new Function(...keys, safeCode);
      scriptFn(...vals);
      return { success: true, plots, hlines, bands, shapes };
    } catch (err) {
      return { success: false, error: err.message, plots: [], hlines: [], bands: [], shapes: [] };
    }
  }

  function stochRsi(series, rsiPeriod = 14, stochPeriod = 14, kSmooth = 3, dSmooth = 3) {
    const rsiVals = rsi(series, rsiPeriod);
    const rawK = new Array(series.length).fill(null);
    for (let i = stochPeriod - 1; i < series.length; i++) {
      let minRsi = Infinity;
      let maxRsi = -Infinity;
      let valid = true;
      for (let j = 0; j < stochPeriod; j++) {
        const v = rsiVals[i - j];
        if (v === null || isNaN(v)) { valid = false; break; }
        if (v < minRsi) minRsi = v;
        if (v > maxRsi) maxRsi = v;
      }
      if (valid && maxRsi > minRsi) {
        rawK[i] = ((rsiVals[i] - minRsi) / (maxRsi - minRsi)) * 100;
      } else if (valid && maxRsi === minRsi) {
        rawK[i] = 50;
      }
    }
    const k = sma(rawK, kSmooth);
    const d = sma(k, dSmooth);
    return { k, d, rsi: rsiVals };
  }

  function ichimoku(candles, convLen = 9, baseLen = 26, spanBLen = 52, displacement = 26) {
    const len = candles.length;
    const tenkan = new Array(len).fill(null);
    const kijun = new Array(len).fill(null);
    const spanA = new Array(len).fill(null);
    const spanB = new Array(len).fill(null);
    const lagging = new Array(len).fill(null);

    function highestHigh(start, count) {
      let max = -Infinity;
      for (let i = 0; i < count; i++) {
        if (candles[start - i] && candles[start - i].high > max) max = candles[start - i].high;
      }
      return max;
    }
    function lowestLow(start, count) {
      let min = Infinity;
      for (let i = 0; i < count; i++) {
        if (candles[start - i] && candles[start - i].low < min) min = candles[start - i].low;
      }
      return min;
    }

    for (let i = 0; i < len; i++) {
      if (i >= convLen - 1) {
        tenkan[i] = (highestHigh(i, convLen) + lowestLow(i, convLen)) / 2;
      }
      if (i >= baseLen - 1) {
        kijun[i] = (highestHigh(i, baseLen) + lowestLow(i, baseLen)) / 2;
      }
      if (tenkan[i] !== null && kijun[i] !== null) {
        spanA[i] = (tenkan[i] + kijun[i]) / 2;
      }
      if (i >= spanBLen - 1) {
        spanB[i] = (highestHigh(i, spanBLen) + lowestLow(i, spanBLen)) / 2;
      }
      // Chikou Span (Lagging Span): current close shifted backward by displacement
      if (i - displacement >= 0) {
        lagging[i - displacement] = candles[i].close;
      }
    }

    return {
      tenkan,
      kijun,
      conversion: tenkan,
      base: kijun,
      spanA,
      spanB,
      lagging,
      displacement
    };
  }

  // --- 4. Additional Professional Indicators ---

  // Hull Moving Average: WMA(2*WMA(n/2) - WMA(n), sqrt(n))
  function hma(series, period = 9) {
    const halfLen = Math.max(1, Math.floor(period / 2));
    const sqrtLen = Math.max(1, Math.floor(Math.sqrt(period)));
    const wmaHalf = wma(series, halfLen);
    const wmaFull = wma(series, period);
    const diff = new Array(series.length).fill(null);
    for (let i = 0; i < series.length; i++) {
      if (wmaHalf[i] !== null && wmaFull[i] !== null) {
        diff[i] = 2 * wmaHalf[i] - wmaFull[i];
      }
    }
    return wma(diff, sqrtLen);
  }

  // Parabolic SAR (Stop and Reverse)
  function parabolicSar(candles, step = 0.02, maxStep = 0.20) {
    const res = new Array(candles.length).fill(null);
    if (candles.length < 2) return res;

    let isBull = candles[1].close >= candles[0].close;
    let sar = isBull ? candles[0].low : candles[0].high;
    let ep = isBull ? candles[1].high : candles[1].low;
    let af = step;

    res[0] = { sar, isBull };
    for (let i = 1; i < candles.length; i++) {
      const prevSar = sar;
      const prevIsBull = isBull;

      if (prevIsBull) {
        sar = prevSar + af * (ep - prevSar);
        if (i >= 2) sar = Math.min(sar, candles[i - 1].low, candles[i - 2].low);
        else sar = Math.min(sar, candles[i - 1].low);

        if (candles[i].low < sar) {
          isBull = false;
          sar = ep;
          ep = candles[i].low;
          af = step;
        } else {
          if (candles[i].high > ep) {
            ep = candles[i].high;
            af = Math.min(af + step, maxStep);
          }
        }
      } else {
        sar = prevSar + af * (ep - prevSar);
        if (i >= 2) sar = Math.max(sar, candles[i - 1].high, candles[i - 2].high);
        else sar = Math.max(sar, candles[i - 1].high);

        if (candles[i].high > sar) {
          isBull = true;
          sar = ep;
          ep = candles[i].high;
          af = step;
        } else {
          if (candles[i].low < ep) {
            ep = candles[i].low;
            af = Math.min(af + step, maxStep);
          }
        }
      }
      res[i] = { sar, isBull };
    }
    return res;
  }

  // Keltner Channels: Middle = EMA(close, 20), Upper/Lower = Middle +/- mult * ATR(10)
  function keltnerChannels(candles, period = 20, mult = 1.5, atrPeriod = 10) {
    const closes = getCloses(candles);
    const middle = ema(closes, period);
    const atrVals = atr(candles, atrPeriod);
    const upper = new Array(candles.length).fill(null);
    const lower = new Array(candles.length).fill(null);
    for (let i = 0; i < candles.length; i++) {
      if (middle[i] !== null && atrVals[i] !== null) {
        upper[i] = middle[i] + atrVals[i] * mult;
        lower[i] = middle[i] - atrVals[i] * mult;
      }
    }
    return { middle, upper, lower };
  }

  // Donchian Channels: Upper = Highest High(period), Lower = Lowest Low(period), Middle = (Upper+Lower)/2
  function donchianChannels(candles, period = 20) {
    const upper = new Array(candles.length).fill(null);
    const lower = new Array(candles.length).fill(null);
    const middle = new Array(candles.length).fill(null);
    for (let i = period - 1; i < candles.length; i++) {
      let maxH = -Infinity;
      let minL = Infinity;
      for (let j = 0; j < period; j++) {
        const c = candles[i - j];
        if (c.high > maxH) maxH = c.high;
        if (c.low < minL) minL = c.low;
      }
      upper[i] = maxH;
      lower[i] = minL;
      middle[i] = (maxH + minL) / 2;
    }
    return { middle, upper, lower };
  }

  // Gaussian Filter (John Ehlers / DonovanWall)
  function gaussianFilter(series, period = 144, poles = 4, fastResponse = false) {
    const len = series.length;
    if (len === 0) return [];
    const effPeriod = fastResponse ? Math.max(1, period / 2) : Math.max(1, period);
    const safePoles = Math.max(1, Math.min(9, Math.round(poles)));
    const beta = (1 - Math.cos((2 * Math.PI) / effPeriod)) / (Math.pow(1.41421356, 2.0 / safePoles) - 1);
    const alpha = -beta + Math.sqrt(beta * beta + 2 * beta);

    let stage = new Array(len);
    let firstVal = 0;
    for (let i = 0; i < len; i++) {
      if (series[i] !== null && !isNaN(series[i])) {
        firstVal = series[i];
        break;
      }
    }
    for (let i = 0; i < len; i++) {
      stage[i] = (series[i] !== null && !isNaN(series[i])) ? series[i] : firstVal;
    }

    for (let p = 0; p < safePoles; p++) {
      const next = new Array(len);
      let prev = firstVal;
      for (let i = 0; i < len; i++) {
        const val = stage[i];
        prev = alpha * val + (1 - alpha) * prev;
        next[i] = prev;
      }
      stage = next;
    }
    return stage;
  }

  // Gaussian Channel [DW] (DonovanWall multi-pole Gaussian Filter + Filtered True Range bands)
  function gaussianChannel(candles, period = 144, poles = 4, mult = 1.414, lagMode = false, fastResponse = false) {
    const len = candles.length;
    if (len === 0) return { middle: [], upper: [], lower: [], filtTr: [], direction: [] };
    const closes = getCloses(candles);

    // 1. True Range
    const tr = new Array(len).fill(0);
    for (let i = 0; i < len; i++) {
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

    // 2. Optional Lag Reduction Mode
    let src = closes;
    let trSrc = tr;
    if (lagMode) {
      const lagOffset = Math.max(1, Math.floor(period / 2));
      src = new Array(len);
      trSrc = new Array(len);
      for (let i = 0; i < len; i++) {
        const pastIdx = Math.max(0, i - lagOffset);
        src[i] = closes[i] + (closes[i] - closes[pastIdx]);
        trSrc[i] = tr[i] + (tr[i] - tr[pastIdx]);
      }
    }

    // 3. Multi-pole Gaussian filter for Baseline and Volatility (FTR)
    const middle = gaussianFilter(src, period, poles, fastResponse);
    const filtTr = gaussianFilter(trSrc, period, poles, fastResponse);

    // 4. Volatility Channel Bands and Trend Direction
    const upper = new Array(len).fill(null);
    const lower = new Array(len).fill(null);
    const direction = new Array(len).fill(1); // 1 = Bullish, -1 = Bearish

    for (let i = 0; i < len; i++) {
      if (middle[i] !== null && filtTr[i] !== null) {
        const bandWidth = filtTr[i] * mult;
        upper[i] = middle[i] + bandWidth;
        lower[i] = middle[i] - bandWidth;
        direction[i] = closes[i] >= middle[i] ? 1 : -1;
      }
    }

    return { middle, upper, lower, filtTr, direction };
  }

  // Classic Stochastic (%K, %D)
  function stochastic(candles, period = 14, smoothK = 3, smoothD = 3) {
    const rawK = new Array(candles.length).fill(null);
    for (let i = period - 1; i < candles.length; i++) {
      let maxH = -Infinity;
      let minL = Infinity;
      for (let j = 0; j < period; j++) {
        const c = candles[i - j];
        if (c.high > maxH) maxH = c.high;
        if (c.low < minL) minL = c.low;
      }
      const range = maxH - minL;
      rawK[i] = range === 0 ? 50 : ((candles[i].close - minL) / range) * 100;
    }
    const k = sma(rawK, smoothK);
    const d = sma(k, smoothD);
    return { k, d };
  }

  // ADX / DMI (Average Directional Index)
  function adx(candles, period = 14) {
    const n = candles.length;
    const plusDI = new Array(n).fill(null);
    const minusDI = new Array(n).fill(null);
    const adxVals = new Array(n).fill(null);
    if (n < period + 1) return { plusDI, minusDI, adx: adxVals };

    const tr = new Array(n).fill(0);
    const plusDM = new Array(n).fill(0);
    const minusDM = new Array(n).fill(0);

    for (let i = 1; i < n; i++) {
      const up = candles[i].high - candles[i - 1].high;
      const down = candles[i - 1].low - candles[i].low;
      plusDM[i] = (up > down && up > 0) ? up : 0;
      minusDM[i] = (down > up && down > 0) ? down : 0;
      const h_l = candles[i].high - candles[i].low;
      const h_pc = Math.abs(candles[i].high - candles[i - 1].close);
      const l_pc = Math.abs(candles[i].low - candles[i - 1].close);
      tr[i] = Math.max(h_l, h_pc, l_pc);
    }

    const trSmooth = ema(tr, period);
    const plusDMSmooth = ema(plusDM, period);
    const minusDMSmooth = ema(minusDM, period);

    const dx = new Array(n).fill(null);
    for (let i = period; i < n; i++) {
      const trVal = trSmooth[i];
      if (trVal > 0) {
        const pDI = (plusDMSmooth[i] / trVal) * 100;
        const mDI = (minusDMSmooth[i] / trVal) * 100;
        plusDI[i] = pDI;
        minusDI[i] = mDI;
        const sum = pDI + mDI;
        dx[i] = sum === 0 ? 0 : (Math.abs(pDI - mDI) / sum) * 100;
      }
    }
    const adxCalc = ema(dx, period);
    for (let i = 0; i < n; i++) {
      adxVals[i] = adxCalc[i];
    }
    return { plusDI, minusDI, adx: adxVals };
  }

  // CCI (Commodity Channel Index)
  function cci(candles, period = 20) {
    const res = new Array(candles.length).fill(null);
    const tp = candles.map(c => (c.high + c.low + c.close) / 3);
    const tpSma = sma(tp, period);

    for (let i = period - 1; i < candles.length; i++) {
      const avg = tpSma[i];
      if (avg === null) continue;
      let devSum = 0;
      for (let j = 0; j < period; j++) {
        devSum += Math.abs(tp[i - j] - avg);
      }
      const meanDev = devSum / period;
      res[i] = meanDev === 0 ? 0 : (tp[i] - avg) / (0.015 * meanDev);
    }
    return res;
  }

  // Williams %R
  function williamsR(candles, period = 14) {
    const res = new Array(candles.length).fill(null);
    for (let i = period - 1; i < candles.length; i++) {
      let maxH = -Infinity;
      let minL = Infinity;
      for (let j = 0; j < period; j++) {
        const c = candles[i - j];
        if (c.high > maxH) maxH = c.high;
        if (c.low < minL) minL = c.low;
      }
      const range = maxH - minL;
      res[i] = range === 0 ? -50 : ((maxH - candles[i].close) / range) * -100;
    }
    return res;
  }

  // MFI (Money Flow Index)
  function mfi(candles, period = 14) {
    const res = new Array(candles.length).fill(null);
    const tp = candles.map(c => (c.high + c.low + c.close) / 3);

    for (let i = period; i < candles.length; i++) {
      let posFlow = 0;
      let negFlow = 0;
      for (let j = 0; j < period; j++) {
        const idx = i - j;
        const curTP = tp[idx];
        const prevTP = tp[idx - 1];
        const rawMF = curTP * (candles[idx].volume || 1);
        if (curTP > prevTP) posFlow += rawMF;
        else if (curTP < prevTP) negFlow += rawMF;
      }
      if (negFlow === 0) {
        res[i] = 100;
      } else {
        const mr = posFlow / negFlow;
        res[i] = 100 - (100 / (1 + mr));
      }
    }
    return res;
  }

  // Awesome Oscillator (AO): SMA(HL2, 5) - SMA(HL2, 34)
  function awesomeOscillator(candles) {
    const hl2 = candles.map(c => (c.high + c.low) / 2);
    const fast = sma(hl2, 5);
    const slow = sma(hl2, 34);
    const res = new Array(candles.length).fill(null);
    for (let i = 0; i < candles.length; i++) {
      if (fast[i] !== null && slow[i] !== null) {
        res[i] = fast[i] - slow[i];
      }
    }
    return res;
  }

  // Chaikin Money Flow (CMF)
  function cmf(candles, period = 20) {
    const res = new Array(candles.length).fill(null);
    const mfv = new Array(candles.length).fill(0);
    const vols = new Array(candles.length).fill(0);

    for (let i = 0; i < candles.length; i++) {
      const c = candles[i];
      const range = c.high - c.low;
      const vol = c.volume > 0 ? c.volume : 1;
      vols[i] = vol;
      if (range > 0) {
        const mfm = ((c.close - c.low) - (c.high - c.close)) / range;
        mfv[i] = mfm * vol;
      }
    }

    for (let i = period - 1; i < candles.length; i++) {
      let sumMfv = 0;
      let sumVol = 0;
      for (let j = 0; j < period; j++) {
        sumMfv += mfv[i - j];
        sumVol += vols[i - j];
      }
      res[i] = sumVol === 0 ? 0 : sumMfv / sumVol;
    }
    return res;
  }

  function runStrategyBacktest(code, candles, options = {}) {
    if (!candles || candles.length < 2) {
      return { success: false, error: 'Not enough candle data for backtesting (minimum 2 bars required)' };
    }

    const initialCapital = Number(options.initialCapital) || 10000;
    const tradeSizeUsd = Number(options.tradeSizeUsd) || 1000;
    const feeRate = Number(options.feeRate !== undefined ? options.feeRate : 0.0006);
    const slippagePct = Number(options.slippagePct !== undefined ? options.slippagePct : 0.0002);

    // Run script to evaluate signals
    const scriptResult = runCustomScript(code, candles, options.params || {});
    if (!scriptResult.success) {
      return { success: false, error: scriptResult.error };
    }

    const buySignals = new Array(candles.length).fill(false);
    const sellSignals = new Array(candles.length).fill(false);

    for (const shp of scriptResult.shapes) {
      const isBuy = shp.location === 'belowbar' || (shp.text && shp.text.toUpperCase().includes('BUY'));
      const isSell = shp.location === 'abovebar' || (shp.text && shp.text.toUpperCase().includes('SELL'));
      for (let i = 0; i < candles.length; i++) {
        if (shp.conditions[i]) {
          if (isBuy) buySignals[i] = true;
          if (isSell) sellSignals[i] = true;
        }
      }
    }

    let equity = initialCapital;
    let peakEquity = initialCapital;
    let maxDrawdown = 0;
    let maxDrawdownPct = 0;
    const equityCurve = [];
    const trades = [];
    let currentPosition = null;
    let pendingSignal = null; // { action: 'ENTER_LONG' | 'ENTER_SHORT' | 'CLOSE', signalBarIndex: i }

    for (let i = 0; i < candles.length; i++) {
      const c = candles[i];

      // 1. Execute any pending orders from the PREVIOUS bar's close at CURRENT bar's OPEN (no look-ahead)
      if (pendingSignal) {
        if (pendingSignal.action === 'CLOSE' && currentPosition) {
          const rawExit = c.open;
          const isLong = currentPosition.side === 'LONG';
          const exitPrice = isLong ? rawExit * (1 - slippagePct) : rawExit * (1 + slippagePct);
          const tradeVal = exitPrice * currentPosition.qty;
          const exitFee = tradeVal * feeRate;
          const grossPnl = isLong
            ? (exitPrice - currentPosition.entryPrice) * currentPosition.qty
            : (currentPosition.entryPrice - exitPrice) * currentPosition.qty;
          const netPnl = grossPnl - currentPosition.entryFee - exitFee;
          const pnlPct = ((exitPrice - currentPosition.entryPrice) / currentPosition.entryPrice) * (isLong ? 100 : -100);

          equity += netPnl;
          if (equity > peakEquity) peakEquity = equity;
          const dd = peakEquity - equity;
          const ddPct = peakEquity > 0 ? (dd / peakEquity) * 100 : 0;
          if (dd > maxDrawdown) maxDrawdown = dd;
          if (ddPct > maxDrawdownPct) maxDrawdownPct = ddPct;

          trades.push({
            id: trades.length + 1,
            side: currentPosition.side,
            entryPrice: currentPosition.entryPrice,
            exitPrice: exitPrice,
            entryTime: currentPosition.entryTime,
            exitTime: c.time,
            pnl: Math.round(netPnl * 100) / 100,
            pnlPct: Math.round(pnlPct * 100) / 100,
            feePaid: Math.round((currentPosition.entryFee + exitFee) * 100) / 100,
            equityAfter: Math.round(equity * 100) / 100,
            reason: 'Signal Exit'
          });
          currentPosition = null;
        }

        if ((pendingSignal.action === 'ENTER_LONG' || pendingSignal.action === 'ENTER_SHORT') && !currentPosition) {
          const isLong = pendingSignal.action === 'ENTER_LONG';
          const rawEntry = c.open;
          const entryPrice = isLong ? rawEntry * (1 + slippagePct) : rawEntry * (1 - slippagePct);
          const qty = tradeSizeUsd / entryPrice;
          const entryFee = tradeSizeUsd * feeRate;
          currentPosition = {
            side: isLong ? 'LONG' : 'SHORT',
            entryPrice,
            entryTime: c.time,
            qty,
            sizeUsd: tradeSizeUsd,
            entryFee
          };
        }
        pendingSignal = null;
      }

      // 2. If at the very last bar and a position is still open, force close at last bar's close
      if (i === candles.length - 1 && currentPosition) {
        const isLong = currentPosition.side === 'LONG';
        const exitPrice = isLong ? c.close * (1 - slippagePct) : c.close * (1 + slippagePct);
        const tradeVal = exitPrice * currentPosition.qty;
        const exitFee = tradeVal * feeRate;
        const grossPnl = isLong
          ? (exitPrice - currentPosition.entryPrice) * currentPosition.qty
          : (currentPosition.entryPrice - exitPrice) * currentPosition.qty;
        const netPnl = grossPnl - currentPosition.entryFee - exitFee;
        const pnlPct = ((exitPrice - currentPosition.entryPrice) / currentPosition.entryPrice) * (isLong ? 100 : -100);

        equity += netPnl;

        trades.push({
          id: trades.length + 1,
          side: currentPosition.side,
          entryPrice: currentPosition.entryPrice,
          exitPrice: exitPrice,
          entryTime: currentPosition.entryTime,
          exitTime: c.time,
          pnl: Math.round(netPnl * 100) / 100,
          pnlPct: Math.round(pnlPct * 100) / 100,
          feePaid: Math.round((currentPosition.entryFee + exitFee) * 100) / 100,
          equityAfter: Math.round(equity * 100) / 100,
          reason: 'End of Dataset'
        });
        currentPosition = null;
      }

      // 3. Evaluate new signals at current bar's close for execution at next bar's open
      if (i < candles.length - 1) {
        if (currentPosition) {
          const shouldClose = (currentPosition.side === 'LONG' && sellSignals[i]) ||
                              (currentPosition.side === 'SHORT' && buySignals[i]);
          if (shouldClose) {
            pendingSignal = { action: 'CLOSE', signalBarIndex: i };
          }
        } else {
          if (buySignals[i]) {
            pendingSignal = { action: 'ENTER_LONG', signalBarIndex: i };
          } else if (sellSignals[i]) {
            pendingSignal = { action: 'ENTER_SHORT', signalBarIndex: i };
          }
        }
      }

      // 4. Calculate mark-to-market floating equity at bar close & track continuous drawdown
      let floatingPnl = 0;
      if (currentPosition) {
        const isLong = currentPosition.side === 'LONG';
        const curExitPrice = isLong ? c.close * (1 - slippagePct) : c.close * (1 + slippagePct);
        const exitFee = curExitPrice * currentPosition.qty * feeRate;
        const grossFloating = isLong
          ? (curExitPrice - currentPosition.entryPrice) * currentPosition.qty
          : (currentPosition.entryPrice - curExitPrice) * currentPosition.qty;
        floatingPnl = grossFloating - currentPosition.entryFee - exitFee;
      }
      const curMtmEquity = equity + floatingPnl;
      if (curMtmEquity > peakEquity) peakEquity = curMtmEquity;
      const dd = peakEquity - curMtmEquity;
      const ddPct = peakEquity > 0 ? (dd / peakEquity) * 100 : 0;
      if (dd > maxDrawdown) maxDrawdown = dd;
      if (ddPct > maxDrawdownPct) maxDrawdownPct = ddPct;

      equityCurve.push({ time: c.time, equity: Math.round(curMtmEquity * 100) / 100 });
    }

    const winningTrades = trades.filter(t => t.pnl > 0);
    const losingTrades = trades.filter(t => t.pnl < 0);
    const winRate = trades.length > 0 ? (winningTrades.length / trades.length) * 100 : 0;
    const grossProfit = winningTrades.reduce((acc, t) => acc + t.pnl, 0);
    const grossLoss = Math.abs(losingTrades.reduce((acc, t) => acc + t.pnl, 0));
    const profitFactor = grossLoss > 0 ? (grossProfit / grossLoss) : (grossProfit > 0 ? Infinity : 0);
    const netProfit = equity - initialCapital;
    const netProfitPct = (netProfit / initialCapital) * 100;

    return {
      success: true,
      initialCapital,
      finalEquity: Math.round(equity * 100) / 100,
      netProfit: Math.round(netProfit * 100) / 100,
      netProfitPct: Math.round(netProfitPct * 100) / 100,
      totalTrades: trades.length,
      winRate: Math.round(winRate * 10) / 10,
      profitFactor: isFinite(profitFactor) ? Math.round(profitFactor * 100) / 100 : Infinity,
      maxDrawdown: Math.round(maxDrawdown * 100) / 100,
      maxDrawdownPct: Math.round(maxDrawdownPct * 10) / 10,
      winningTradesCount: winningTrades.length,
      losingTradesCount: losingTrades.length,
      trades,
      equityCurve,
      plots: scriptResult.plots,
      shapes: scriptResult.shapes
    };
  }

  return {
    sma,
    ema,
    wma,
    hma,
    stdev,
    bollingerBands,
    keltnerChannels,
    donchianChannels,
    gaussianFilter,
    gaussianChannel,
    vwap,
    atr,
    supertrend,
    parabolicSar,
    pivotPoints,
    rsi,
    stochastic,
    stochRsi,
    macd,
    cci,
    williamsR,
    adx,
    mfi,
    awesomeOscillator,
    cmf,
    obv,
    ichimoku,
    computeVPVR,
    runCustomScript,
    runStrategyBacktest,
    getCloses,
    getHighs,
    getLows
  };
})();

if (typeof module !== 'undefined' && module.exports) {
  module.exports = IndicatorsEngine;
}
