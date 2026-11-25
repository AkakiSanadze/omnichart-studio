/**
 * OmniChart Studio - Professional Indicators & Scripting DSL Engine
 * Zero dependencies, pure vanilla JavaScript.
 * Supports built-in indicators and custom Pine-style JS scripts.
 */

const _OMNI_INDICATORS_SCRIPT_SRC = (
  typeof document !== 'undefined' && document.currentScript && document.currentScript.src
)
  ? document.currentScript.src
  : (typeof location !== 'undefined' && location.origin ? `${location.origin}/indicators_engine.js?v=68` : '');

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
  function _normPeriod(period) {
    const p = Math.floor(Number(period));
    return (Number.isFinite(p) && p > 0) ? p : 0;
  }

  function sma(series, period) {
    if (!series || !series.length) return [];
    const n = series.length;
    const res = new Array(n).fill(null);
    const p = _normPeriod(period);
    if (p <= 0) return res;
    const buffer = new Float64Array(p);
    let bufIndex = 0;
    let validCount = 0;
    let sum = 0;
    for (let i = 0; i < n; i++) {
      const v = series[i];
      if (v === null || v === undefined || isNaN(v)) {
        bufIndex = 0;
        validCount = 0;
        sum = 0;
        continue;
      }
      if (validCount < p) {
        buffer[bufIndex] = v;
        sum += v;
        validCount++;
      } else {
        sum += v - buffer[bufIndex];
        buffer[bufIndex] = v;
      }
      bufIndex = (bufIndex + 1) % p;
      if (validCount === p) {
        res[i] = sum / p;
      }
    }
    return res;
  }

  function ema(series, period) {
    if (!series || !series.length) return [];
    const n = series.length;
    const res = new Array(n).fill(null);
    const p = _normPeriod(period);
    if (p <= 0) return res;
    const k = 2 / (p + 1);
    let prevEma = null;

    // Find first valid window for seed
    let sum = 0;
    let count = 0;
    for (let i = 0; i < n; i++) {
      const v = series[i];
      if (v === null || v === undefined || isNaN(v)) continue;
      sum += v;
      count++;
      if (count === p) {
        prevEma = sum / p;
        res[i] = prevEma;
      } else if (count > p) {
        prevEma = (v - prevEma) * k + prevEma;
        res[i] = prevEma;
      }
    }
    return res;
  }

  function wma(series, period) {
    if (!series || !series.length) return [];
    const n = series.length;
    const res = new Array(n).fill(null);
    const p = _normPeriod(period);
    if (p <= 0) return res;
    const denom = (p * (p + 1)) / 2;
    let plainSum = 0;
    let weightedSum = 0;
    let validCount = 0;
    for (let i = 0; i < n; i++) {
      const v = series[i];
      if (v === null || v === undefined || isNaN(v)) {
        plainSum = 0;
        weightedSum = 0;
        validCount = 0;
        continue;
      }
      if (validCount < p) {
        validCount++;
        plainSum += v;
        weightedSum += v * validCount;
        if (validCount === p) {
          res[i] = weightedSum / denom;
        }
      } else {
        const drop = series[i - p];
        weightedSum = weightedSum - plainSum + v * p;
        plainSum = plainSum - drop + v;
        res[i] = weightedSum / denom;
      }
    }
    return res;
  }

  // Standard Deviation (two-pass window for numerical stability)
  function stdev(series, period) {
    if (!series || !series.length) return [];
    const n = series.length;
    const res = new Array(n).fill(null);
    const p = _normPeriod(period);
    if (p <= 0) return res;
    const ma = sma(series, p);
    for (let i = p - 1; i < n; i++) {
      const avg = ma[i];
      if (avg === null) continue;
      let varianceSum = 0;
      for (let j = 0; j < p; j++) {
        const diff = series[i - j] - avg;
        varianceSum += diff * diff;
      }
      res[i] = Math.sqrt(varianceSum / p);
    }
    return res;
  }

  function highest(series, len) {
    if (!series || !series.length) return [];
    const n = series.length;
    const res = new Array(n).fill(null);
    const p = _normPeriod(len);
    if (p <= 0) return res;
    const deque = [];
    for (let i = 0; i < n; i++) {
      while (deque.length > 0 && deque[0] <= i - p) deque.shift();
      const v = series[i];
      if (v !== null && v !== undefined && !isNaN(v)) {
        while (deque.length > 0 && series[deque[deque.length - 1]] <= v) deque.pop();
        deque.push(i);
      }
      if (i >= p - 1 && deque.length > 0) {
        res[i] = series[deque[0]];
      }
    }
    return res;
  }

  function lowest(series, len) {
    if (!series || !series.length) return [];
    const n = series.length;
    const res = new Array(n).fill(null);
    const p = _normPeriod(len);
    if (p <= 0) return res;
    const deque = [];
    for (let i = 0; i < n; i++) {
      while (deque.length > 0 && deque[0] <= i - p) deque.shift();
      const v = series[i];
      if (v !== null && v !== undefined && !isNaN(v)) {
        while (deque.length > 0 && series[deque[deque.length - 1]] >= v) deque.pop();
        deque.push(i);
      }
      if (i >= p - 1 && deque.length > 0) {
        res[i] = series[deque[0]];
      }
    }
    return res;
  }

  function change(series, length = 1) {
    if (!series || !series.length) return [];
    const res = new Array(series.length).fill(null);
    const p = _normPeriod(length);
    if (p <= 0) return res;
    for (let i = p; i < series.length; i++) {
      const cur = series[i];
      const prev = series[i - p];
      if (cur !== null && prev !== null && !isNaN(cur) && !isNaN(prev)) {
        res[i] = cur - prev;
      }
    }
    return res;
  }

  function crossover(s1, s2) {
    if (!s1 || !s1.length) return [];
    const res = new Array(s1.length).fill(false);
    const isNum = typeof s2 === 'number';
    if (!isNum && (!s2 || !s2.length)) return res;
    for (let i = 1; i < s1.length; i++) {
      const v1 = s1[i], v1Prev = s1[i - 1];
      const v2 = isNum ? s2 : s2[i];
      const v2Prev = isNum ? s2 : s2[i - 1];
      if (v1 !== null && v1 !== undefined && v1Prev !== null && v1Prev !== undefined &&
          v2 !== null && v2 !== undefined && v2Prev !== null && v2Prev !== undefined) {
        res[i] = v1Prev <= v2Prev && v1 > v2;
      }
    }
    return res;
  }

  function crossunder(s1, s2) {
    if (!s1 || !s1.length) return [];
    const res = new Array(s1.length).fill(false);
    const isNum = typeof s2 === 'number';
    if (!isNum && (!s2 || !s2.length)) return res;
    for (let i = 1; i < s1.length; i++) {
      const v1 = s1[i], v1Prev = s1[i - 1];
      const v2 = isNum ? s2 : s2[i];
      const v2Prev = isNum ? s2 : s2[i - 1];
      if (v1 !== null && v1 !== undefined && v1Prev !== null && v1Prev !== undefined &&
          v2 !== null && v2 !== undefined && v2Prev !== null && v2Prev !== undefined) {
        res[i] = v1Prev >= v2Prev && v1 < v2;
      }
    }
    return res;
  }

  function cross(s1, s2) {
    const over = crossover(s1, s2);
    const under = crossunder(s1, s2);
    return over.map((v, i) => v || under[i]);
  }

  function stoch(src, highSeries, lowSeries, length = 14) {
    const n = src.length;
    const res = new Array(n).fill(null);
    const p = _normPeriod(length);
    if (p <= 0) return res;
    const highs = Array.isArray(highSeries) ? highSeries : src;
    const lows = Array.isArray(lowSeries) ? lowSeries : src;
    for (let i = 0; i < n; i++) {
      if (i < p - 1) {
        res[i] = null;
        continue;
      }
      let maxH = -Infinity;
      let minL = Infinity;
      let valid = true;
      for (let j = 0; j < p; j++) {
        const h = highs[i - j];
        const l = lows[i - j];
        if (h === null || l === null || isNaN(h) || isNaN(l)) {
          valid = false;
          break;
        }
        if (h > maxH) maxH = h;
        if (l < minL) minL = l;
      }
      const s = src[i];
      if (!valid || s === null || isNaN(s)) {
        res[i] = null;
      } else if (maxH <= minL) {
        res[i] = 50;
      } else {
        res[i] = Math.min(100, Math.max(0, ((s - minL) / (maxH - minL)) * 100));
      }
    }
    return res;
  }

  function pivothigh(series, left = 5, right = 5) {
    const n = series.length;
    const res = new Array(n).fill(null);
    for (let i = left + right; i < n; i++) {
      const pivotIdx = i - right;
      const pivotVal = series[pivotIdx];
      if (pivotVal === null || isNaN(pivotVal)) continue;
      let isHigh = true;
      for (let j = pivotIdx - left; j <= pivotIdx + right; j++) {
        if (j === pivotIdx) continue;
        const val = series[j];
        if (val !== null && val >= pivotVal) {
          isHigh = false;
          break;
        }
      }
      if (isHigh) res[i] = pivotVal;
    }
    return res;
  }

  function pivotlow(series, left = 5, right = 5) {
    const n = series.length;
    const res = new Array(n).fill(null);
    for (let i = left + right; i < n; i++) {
      const pivotIdx = i - right;
      const pivotVal = series[pivotIdx];
      if (pivotVal === null || isNaN(pivotVal)) continue;
      let isLow = true;
      for (let j = pivotIdx - left; j <= pivotIdx + right; j++) {
        if (j === pivotIdx) continue;
        const val = series[j];
        if (val !== null && val <= pivotVal) {
          isLow = false;
          break;
        }
      }
      if (isLow) res[i] = pivotVal;
    }
    return res;
  }

  function accdist(candles) {
    const n = candles.length;
    const res = new Array(n).fill(0);
    let prevAd = 0;
    for (let i = 0; i < n; i++) {
      const c = candles[i];
      const range = c.high - c.low;
      const vol = c.volume > 0 ? c.volume : 1;
      let clv = 0;
      if (range > 0) {
        clv = ((c.close - c.low) - (c.high - c.close)) / range;
      }
      prevAd += clv * vol;
      res[i] = prevAd;
    }
    return res;
  }

  function roc(series, period = 14) {
    if (!series || !series.length) return [];
    const res = new Array(series.length).fill(null);
    if (!Number.isFinite(period) || period <= 0) return res;
    const p = Math.floor(period);
    for (let i = p; i < series.length; i++) {
      const cur = series[i];
      const prev = series[i - p];
      if (cur !== null && prev !== null && prev !== 0 && !isNaN(cur) && !isNaN(prev)) {
        res[i] = ((cur - prev) / prev) * 100;
      } else {
        res[i] = null;
      }
    }
    return res;
  }

  function correlation(s1, s2, period = 30) {
    const n = s1.length;
    const res = new Array(n).fill(null);
    const p = _normPeriod(period);
    if (p <= 0) return res;
    for (let i = p - 1; i < n; i++) {
      let sum1 = 0, sum2 = 0;
      let valid = true;
      for (let j = 0; j < p; j++) {
        const v1 = s1[i - j], v2 = s2[i - j];
        if (v1 === null || v2 === null || isNaN(v1) || isNaN(v2)) { valid = false; break; }
        sum1 += v1;
        sum2 += v2;
      }
      if (!valid) continue;
      const mean1 = sum1 / p;
      const mean2 = sum2 / p;
      let num = 0, den1 = 0, den2 = 0;
      for (let j = 0; j < p; j++) {
        const d1 = s1[i - j] - mean1;
        const d2 = s2[i - j] - mean2;
        num += d1 * d2;
        den1 += d1 * d1;
        den2 += d2 * d2;
      }
      const den = Math.sqrt(den1 * den2);
      res[i] = den === 0 ? 0 : Math.max(-1, Math.min(1, num / den));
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
    if (!candles || candles.length === 0) return res;
    let cumVol = 0;
    let cumVolPrice = 0;

    let avgStep = 0;
    if (candles.length > 1) {
      avgStep = (candles[candles.length - 1].time - candles[0].time) / (candles.length - 1);
    }

    let lastPeriodKey = null;

    for (let i = 0; i < candles.length; i++) {
      const c = candles[i];
      const dt = new Date(c.time * 1000);
      let periodKey;
      if (avgStep >= 86400 * 28) {
        periodKey = `${dt.getUTCFullYear()}`;
      } else if (avgStep >= 86400) {
        periodKey = `${dt.getUTCFullYear()}-${dt.getUTCMonth()}`;
      } else {
        periodKey = `${dt.getUTCFullYear()}-${dt.getUTCMonth()}-${dt.getUTCDate()}`;
      }

      if (lastPeriodKey === null || periodKey !== lastPeriodKey) {
        lastPeriodKey = periodKey;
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
    if (!Array.isArray(candles) || candles.length === 0) return [];
    const n = candles.length;
    const res = new Array(n).fill(null);
    if (!Number.isFinite(period) || period <= 0) return res;
    const p = Math.floor(period);
    const tr = new Array(n).fill(0);
    for (let i = 0; i < n; i++) {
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
    let sum = 0;
    for (let i = 0; i < n; i++) {
      if (i < p) {
        sum += tr[i];
        if (i === p - 1) res[i] = sum / p;
      } else {
        res[i] = (res[i - 1] * (p - 1) + tr[i]) / p;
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

    return {
      supertrend,
      direction,
      trend: supertrend,
      [Symbol.iterator]: function* () {
        yield supertrend;
        yield direction;
      }
    };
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
    if (!series || !series.length) return [];
    const n = series.length;
    const res = new Array(n).fill(null);
    const p = _normPeriod(period);
    if (p <= 0) return res;

    // Find first contiguous block of (p + 1) valid finite values
    let runLen = 0;
    let firstValidIdx = -1;
    for (let k = 0; k < n; k++) {
      const v = series[k];
      if (v !== null && v !== undefined && !isNaN(v)) {
        runLen++;
        if (runLen === p + 1) {
          firstValidIdx = k - p;
          break;
        }
      } else {
        runLen = 0;
      }
    }
    if (firstValidIdx === -1) {
      return res;
    }

    let gains = 0;
    let losses = 0;
    const startIdx = firstValidIdx + 1;
    const initialEnd = firstValidIdx + p;

    for (let i = startIdx; i <= initialEnd; i++) {
      const diff = series[i] - series[i - 1];
      gains += diff > 0 ? diff : 0;
      losses += diff < 0 ? -diff : 0;
    }

    let avgG = gains / p;
    let avgL = losses / p;

    if (avgL === 0) {
      res[initialEnd] = avgG === 0 ? 50 : 100;
    } else if (avgG === 0) {
      res[initialEnd] = 0;
    } else {
      const rs = avgG / avgL;
      res[initialEnd] = 100 - (100 / (1 + rs));
    }

    for (let i = initialEnd + 1; i < series.length; i++) {
      const val = series[i];
      const prevVal = series[i - 1];
      if (val === null || isNaN(val) || prevVal === null || isNaN(prevVal)) {
        res[i] = res[i - 1];
        continue;
      }
      const diff = val - prevVal;
      const g = diff > 0 ? diff : 0;
      const l = diff < 0 ? -diff : 0;

      // Smoothed Wilder's method
      avgG = (avgG * (p - 1) + g) / p;
      avgL = (avgL * (p - 1) + l) / p;

      if (avgL === 0) {
        res[i] = avgG === 0 ? 50 : 100;
      } else if (avgG === 0) {
        res[i] = 0;
      } else {
        const rs = avgG / avgL;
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
      const range = barH - barL;

      if (range <= 0) {
        let b = Math.floor((c.close - minPrice) / binSize);
        b = Math.max(0, Math.min(numBins - 1, b));
        const bin = bins[b];
        if (isBull) bin.bullVol += vol;
        else bin.bearVol += vol;
        bin.totalVol += vol;
        grandTotalVol += vol;
        continue;
      }

      const startBin = Math.max(0, Math.floor((barL - minPrice) / binSize));
      const endBin = Math.min(numBins - 1, Math.floor((barH - minPrice) / binSize));
      for (let b = startBin; b <= endBin; b++) {
        const bin = bins[b];
        const overlap = Math.max(0, Math.min(barH, bin.high) - Math.max(barL, bin.low));
        if (overlap > 0) {
          const assignedVol = vol * (overlap / range);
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

  function _isRegexStart(src, slashIdx) {
    let j = slashIdx - 1;
    while (j >= 0 && /\s/.test(src[j])) j--;
    if (j < 0) return true;
    const prev = src[j];
    if (prev === '+' || prev === '-') {
      return !(j > 0 && src[j - 1] === prev);
    }
    if ('([{,;:=?!~&|^*/%<>'.includes(prev)) return true;
    if (/[A-Za-z_$]/.test(prev)) {
      let end = j + 1;
      while (j >= 0 && /[A-Za-z0-9_$]/.test(src[j])) j--;
      const word = src.slice(j + 1, end);
      return ['return', 'throw', 'case', 'delete', 'void', 'typeof', 'in', 'instanceof', 'new', 'else', 'do', 'await', 'yield', 'of'].includes(word);
    }
    return false;
  }

  function _scanRegexLiteralEnd(src, slashIdx) {
    let k = slashIdx + 1;
    let inClass = false;
    const len = src.length;
    while (k < len) {
      const ch = src[k];
      if (ch === '\\') { k += 2; continue; }
      if (ch === '[') { inClass = true; k++; continue; }
      if (ch === ']' && inClass) { inClass = false; k++; continue; }
      if (ch === '/' && !inClass) {
        k++;
        while (k < len && /[a-z]/i.test(src[k])) k++;
        return k;
      }
      if (ch === '\n' || ch === '\r') return k;
      k++;
    }
    return len;
  }

  function _hasBlockedEscapeToken(code) {
    const raw = String(code || '');
    // 1) Strip comments while preserving code, strings, regex literals, and template ${...} expressions
    let noComments = '';
    let i = 0;
    const n = raw.length;
    while (i < n) {
      const ch = raw[i];
      if (ch === '/' && raw[i + 1] === '/') {
        const nl = raw.indexOf('\n', i + 2);
        noComments += ' ';
        i = nl === -1 ? n : nl;
        continue;
      }
      if (ch === '/' && raw[i + 1] === '*') {
        const endC = raw.indexOf('*/', i + 2);
        noComments += ' ';
        i = endC === -1 ? n : endC + 2;
        continue;
      }
      if (ch === '/' && _isRegexStart(raw, i)) {
        const rxEnd = _scanRegexLiteralEnd(raw, i);
        noComments += raw.slice(i, rxEnd);
        i = rxEnd;
        continue;
      }
      if (ch === '"' || ch === "'") {
        const q = ch;
        noComments += ch;
        i++;
        while (i < n) {
          noComments += raw[i];
          if (raw[i] === '\\' && i + 1 < n) {
            i++;
            noComments += raw[i];
            i++;
            continue;
          }
          if (raw[i] === q) { i++; break; }
          i++;
        }
        continue;
      }
      noComments += ch;
      i++;
    }

    // 2) Replace string literal & regex literal bodies while preserving template ${...} expressions
    function stripPlainStrings(src) {
      let out = '';
      let k = 0;
      const len = src.length;
      while (k < len) {
        const c = src[k];
        if (c === '/' && _isRegexStart(src, k)) {
          const rxEnd = _scanRegexLiteralEnd(src, k);
          out += '/(?:)/';
          k = rxEnd;
          continue;
        }
        if (c === '"' || c === "'") {
          const q = c;
          out += '""';
          k++;
          while (k < len) {
            if (src[k] === '\\') { k += 2; continue; }
            if (src[k] === q) { k++; break; }
            k++;
          }
          continue;
        }
        if (c === '`') {
          out += ' ';
          k++;
          while (k < len) {
            if (src[k] === '\\') { k += 2; continue; }
            if (src[k] === '$' && src[k + 1] === '{') {
              out += ' ';
              k += 2;
              let depth = 1;
              const exprStart = k;
              while (k < len && depth > 0) {
                const ec = src[k];
                if (ec === '"' || ec === "'") {
                  const q = ec;
                  k++;
                  while (k < len) {
                    if (src[k] === '\\') { k += 2; continue; }
                    if (src[k] === q) { k++; break; }
                    k++;
                  }
                  continue;
                }
                if (ec === '{') depth++;
                else if (ec === '}') depth--;
                if (depth === 0) break;
                k++;
              }
              out += stripPlainStrings(src.slice(exprStart, k)) + ' ';
              if (k < len && src[k] === '}') k++;
              continue;
            }
            if (src[k] === '`') { k++; break; }
            k++;
          }
          continue;
        }
        out += c;
        k++;
      }
      return out;
    }

    // Extract decoded string literals and join concatenated adjacent literals (without concatenating bare identifiers)
    function extractJoinedStrings(src) {
      const decodeLit = (body) => body
        .replace(/\\u\{([0-9a-fA-F]+)\}/g, (_, h) => String.fromCodePoint(parseInt(h, 16)))
        .replace(/\\u([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
        .replace(/\\x([0-9a-fA-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
        .replace(/\\(["'`\\])/g, '$1');
      let out = '';
      let k = 0;
      const len = src.length;
      while (k < len) {
        const c = src[k];
        if (c === '/' && _isRegexStart(src, k)) {
          k = _scanRegexLiteralEnd(src, k);
          continue;
        }
        if (c === '"' || c === "'" || c === '`') {
          let buf = '';
          while (k < len && (src[k] === '"' || src[k] === "'" || src[k] === '`')) {
            const q = src[k++];
            const start = k;
            while (k < len) {
              if (src[k] === '\\') { k += 2; continue; }
              if (src[k] === q) break;
              k++;
            }
            buf += decodeLit(src.slice(start, k));
            if (k < len && src[k] === q) k++;
            let j = k;
            while (j < len && /\s/.test(src[j])) j++;
            if (j < len && src[j] === '+') {
              j++;
              while (j < len && /\s/.test(src[j])) j++;
              if (j < len && (src[j] === '"' || src[j] === "'" || src[j] === '`')) {
                k = j;
                continue;
              }
            }
            break;
          }
          out += ' ' + buf + ' ';
          continue;
        }
        k++;
      }
      return out;
    }

    const stripped = stripPlainStrings(noComments);
    const decodedStrings = extractJoinedStrings(noComments);

    const blockedPropRe = /\b(?:constructor|__proto__|prototype|getPrototypeOf|setPrototypeOf|defineProperty|getOwnPropertyDescriptor)\b/;
    if (blockedPropRe.test(stripped) || /(?:constructor|__proto__|prototype|getPrototypeOf|setPrototypeOf|defineProperty|getOwnPropertyDescriptor)/.test(decodedStrings)) {
      return 'Access to constructor/__proto__/prototype is blocked in sandbox';
    }
    if (/\bthis\b/.test(stripped)) {
      return 'Access to "this" is blocked in sandbox';
    }
    if (/\b(?:Reflect|eval|Function|AsyncFunction|GeneratorFunction)\b/.test(stripped)) {
      return 'Access to dynamic code execution / Reflect is blocked in sandbox';
    }
    if (/\bimport\s*\(/.test(stripped)) {
      return 'Dynamic import() is blocked in sandbox';
    }
    return null;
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

    function transformBody(src) {
      let out = '';
      let i = 0;
      const len = src.length;
      const loopRe = /(?:for|while)\s*\(/y;
      const doRe = /do(?=\s*\{|\s+[^\s]|\s*;)/y;

      function findStatementEnd(s, startPos) {
        let p = startPos;
        const slen = s.length;
        let braceDepth = 0;
        let parenDepth = 0;
        let bracketDepth = 0;
        while (p < slen) {
          const c = s[p];
          if (c === '/' && s[p + 1] === '/') {
            const nl = s.indexOf('\n', p + 2);
            p = nl === -1 ? slen : nl + 1;
            continue;
          }
          if (c === '/' && s[p + 1] === '*') {
            const endC = s.indexOf('*/', p + 2);
            p = endC === -1 ? slen : endC + 2;
            continue;
          }
          if (c === '/' && _isRegexStart(s, p)) {
            p = _scanRegexLiteralEnd(s, p);
            continue;
          }
          if (c === '"' || c === "'" || c === '`') {
            const q = c;
            p++;
            while (p < slen) {
              if (s[p] === '\\') { p += 2; continue; }
              if (s[p] === q) { p++; break; }
              p++;
            }
            continue;
          }
          if (c === '(') { parenDepth++; p++; continue; }
          if (c === ')') { if (parenDepth > 0) parenDepth--; p++; continue; }
          if (c === '[') { bracketDepth++; p++; continue; }
          if (c === ']') { if (bracketDepth > 0) bracketDepth--; p++; continue; }
          if (c === '{') { braceDepth++; p++; continue; }
          if (c === '}') {
            if (braceDepth > 0) {
              braceDepth--;
              p++;
              if (braceDepth === 0 && parenDepth === 0 && bracketDepth === 0) {
                // Check for trailing `else ...` if this statement started with `if`
                let look = p;
                while (look < slen && /\s/.test(s[look])) look++;
                if (s.slice(look, look + 4) === 'else' && !/[A-Za-z0-9_$]/.test(s[look + 4] || '')) {
                  p = look + 4;
                  continue;
                }
                return p;
              }
              continue;
            }
            return p;
          }
          if (c === ';' && braceDepth === 0 && parenDepth === 0 && bracketDepth === 0) {
            return p + 1;
          }
          p++;
        }
        return slen;
      }

      while (i < len) {
        const ch = src[i];
        // Line comment
        if (ch === '/' && src[i + 1] === '/') {
          const nextNl = src.indexOf('\n', i + 2);
          if (nextNl === -1) {
            out += src.slice(i);
            break;
          }
          out += src.slice(i, nextNl + 1);
          i = nextNl + 1;
          continue;
        }
        // Block comment
        if (ch === '/' && src[i + 1] === '*') {
          const endComment = src.indexOf('*/', i + 2);
          if (endComment === -1) {
            out += src.slice(i);
            break;
          }
          out += src.slice(i, endComment + 2);
          i = endComment + 2;
          continue;
        }
        // RegExp literal
        if (ch === '/' && _isRegexStart(out, out.length)) {
          const endRegex = _scanRegexLiteralEnd(src, i);
          out += src.slice(i, endRegex);
          i = endRegex;
          continue;
        }
        // Single/double quoted strings
        if (ch === '"' || ch === "'") {
          const quote = ch;
          out += quote;
          i++;
          while (i < len) {
            const sc = src[i];
            out += sc;
            i++;
            if (sc === '\\' && i < len) {
              out += src[i];
              i++;
            } else if (sc === quote) {
              break;
            }
          }
          continue;
        }
        // Template literals (recurse into ${...} interpolations so loops inside backticks are guarded)
        if (ch === '`') {
          out += '`';
          i++;
          while (i < len) {
            const tc = src[i];
            if (tc === '\\' && i + 1 < len) {
              out += tc + src[i + 1];
              i += 2;
              continue;
            }
            if (tc === '$' && src[i + 1] === '{') {
              out += '${';
              i += 2;
              let exprDepth = 1;
              const exprStart = i;
              while (i < len && exprDepth > 0) {
                const ec = src[i];
                if (ec === '"' || ec === "'") {
                  const q = ec;
                  i++;
                  while (i < len) {
                    if (src[i] === '\\') { i += 2; continue; }
                    if (src[i] === q) { i++; break; }
                    i++;
                  }
                  continue;
                }
                if (ec === '{') exprDepth++;
                else if (ec === '}') exprDepth--;
                if (exprDepth === 0) break;
                i++;
              }
              out += transformBody(src.slice(exprStart, i));
              if (i < len && src[i] === '}') {
                out += '}';
                i++;
              }
              continue;
            }
            out += tc;
            i++;
            if (tc === '`') break;
          }
          continue;
        }

        const prevBoundary = i === 0 || !/[A-Za-z0-9_$.]/.test(src[i - 1]);
        if (prevBoundary) {
          loopRe.lastIndex = i;
          const match = loopRe.exec(src);
          if (match) {
            out += match[0];
            i += match[0].length;
            let depth = 1;
            while (i < len && depth > 0) {
              const lc = src[i];
              if (lc === '"' || lc === "'" || lc === '`') {
                const q = lc;
                out += q;
                i++;
                while (i < len) {
                  const sc = src[i];
                  out += sc;
                  i++;
                  if (sc === '\\' && i < len) {
                    out += src[i];
                    i++;
                  } else if (sc === q) {
                    break;
                  }
                }
                continue;
              }
              if (lc === '(') depth++;
              else if (lc === ')') depth--;
              if (depth === 0) break;
              out += lc;
              i++;
            }
            if (depth === 0 && i < len) {
              out += ')';
              i++;
              let k = i;
              while (k < len && /\s/.test(src[k])) k++;
              if (k < len && src[k] === '{') {
                out += src.slice(i, k + 1) + ' __loopGuard(); ';
                i = k + 1;
              } else if (k < len && src[k] !== ';') {
                const stmtEnd = findStatementEnd(src, k);
                out += src.slice(i, k) + ' { __loopGuard(); ' + transformBody(src.slice(k, stmtEnd)) + ' } ';
                i = stmtEnd;
              } else if (k < len && src[k] === ';') {
                out += src.slice(i, k) + ' { __loopGuard(); }';
                i = k + 1;
              }
            }
            continue;
          }

          doRe.lastIndex = i;
          const doMatch = doRe.exec(src);
          if (doMatch) {
            let k = i + doMatch[0].length;
            while (k < len && /\s/.test(src[k])) k++;
            if (k < len && src[k] === '{') {
              out += 'do { __loopGuard(); ';
              i = k + 1;
              continue;
            } else if (k < len && src[k] === ';') {
              out += 'do { __loopGuard(); }';
              i = k + 1;
              continue;
            } else if (k < len) {
              const stmtEnd = findStatementEnd(src, k);
              out += 'do { __loopGuard(); ' + transformBody(src.slice(k, stmtEnd)) + ' } ';
              i = stmtEnd;
              continue;
            }
          }
        }

        out += ch;
        i++;
      }
      return out;
    }

    let transformed = String(code || '');
    try {
      transformed = transformBody(transformed);
    } catch (e) {
      // Keep fallback
    }
    return header + '\n' + transformed;
  }

  function _resolveSupertrendArgs(candles, args) {
    let c = candles, period = 10, factor = 3.0;
    if (args.length === 2) {
      factor = Number(args[0]) || 3.0;
      period = Number(args[1]) || 10;
    } else if (args.length >= 3) {
      c = Array.isArray(args[0]) ? args[0] : candles;
      period = Number(args[1]) || 10;
      factor = Number(args[2]) || 3.0;
    } else if (args.length === 1 && typeof args[0] === 'number') {
      period = Number(args[0]) || 10;
    }
    return supertrend(c, period, factor);
  }

  function _matchBuiltinPine(trimmed, candles, params) {
    const isPineScript = trimmed.includes('//@version') || trimmed.includes('// @version') || trimmed.startsWith('indicator(') || trimmed.includes('study(');
    if (!isPineScript) return null;
    if (trimmed.includes('GM_V2_KDJ') || trimmed.includes('study("KDJ') || trimmed.includes("study('KDJ") || (trimmed.includes('bcwsma') && trimmed.includes('pJ'))) {
      return calculateKDJ(candles, params);
    }
    if (trimmed.includes('Adaptive EFV Indicator') || trimmed.includes('AdaptEFV')) {
      return calculateAdaptiveEFV(candles, params);
    }
    if (trimmed.includes('Advanced Multi-Timeframe Fractal Harmonic Indicator')) {
      return calculateFractalHarmonic(candles, params);
    }
    if (trimmed.includes('Enhanced Bitcoin Boiling Point Indicator')) {
      return calculateBoilingPoint(candles, params);
    }
    if (trimmed.includes('BTC Confluence Indicator with Pi Cycle 2')) {
      return calculateBtcConfluencePi(candles, params);
    }
    if (trimmed.includes('BTC Confluence Indicator')) {
      return calculateBtcConfluence(candles, params);
    }
    if (trimmed.includes('Global Liquidity Index for Crypto')) {
      return calculateGlobalLiquidity(candles, params);
    }
    if (trimmed.includes('Global M2 Money Supply (USD) with 10 SMA')) {
      return calculateGlobalM2(candles, params);
    }
    if (trimmed.includes('Undervalued-Overvalued Indicator') || trimmed.includes('UV-OV')) {
      return calculateUVOV(candles, params);
    }
    if (trimmed.includes('Bitcoin Halving Cycle Profit') || trimmed.includes('drawHalving')) {
      return calculateHalvingProfit(candles, params);
    }
    if (trimmed.includes('Bloodbath & Tattoo Sentiment') || trimmed.includes('SENTIMENT_EXTREME')) {
      return calculateSentimentExtreme(candles, params);
    }
    if (trimmed.includes('APEX_CYCLE') || trimmed.includes('Apex Cycle Adaptive')) {
      return calculateApexCycle(candles, params);
    }
    return null;
  }

  function _inferTimeframeInfo(candles) {
    if (!candles || candles.length < 2) {
      return { period: 'D', multiplier: 1, isintraday: false, isdaily: true, isweekly: false, ismonthly: false, isminutes: false, isseconds: false };
    }
    const diffs = [];
    const lim = Math.min(candles.length, 30);
    for (let i = 1; i < lim; i++) {
      const d = Number(candles[i].time) - Number(candles[i - 1].time);
      if (Number.isFinite(d) && d > 0) diffs.push(d);
    }
    if (!diffs.length) {
      return { period: 'D', multiplier: 1, isintraday: false, isdaily: true, isweekly: false, ismonthly: false, isminutes: false, isseconds: false };
    }
    diffs.sort((a, b) => a - b);
    const med = diffs[Math.floor(diffs.length / 2)];
    if (med >= 25 * 86400) {
      const months = Math.max(1, Math.round(med / (30.4375 * 86400)));
      return { period: months === 1 ? 'M' : `${months}M`, multiplier: months, isintraday: false, isdaily: false, isweekly: false, ismonthly: true, isminutes: false, isseconds: false };
    }
    if (med >= 6 * 86400) {
      const weeks = Math.max(1, Math.round(med / 604800));
      return { period: weeks === 1 ? 'W' : `${weeks}W`, multiplier: weeks, isintraday: false, isdaily: false, isweekly: true, ismonthly: false, isminutes: false, isseconds: false };
    }
    if (med >= 86400) {
      const days = Math.max(1, Math.round(med / 86400));
      return { period: days === 1 ? 'D' : `${days}D`, multiplier: days, isintraday: false, isdaily: true, isweekly: false, ismonthly: false, isminutes: false, isseconds: false };
    }
    const mins = Math.max(1, Math.round(med / 60));
    return { period: String(mins), multiplier: mins, isintraday: true, isdaily: false, isweekly: false, ismonthly: false, isminutes: true, isseconds: false };
  }

  function _formatPineNumber(val, fmt) {
    if (val === null || val === undefined || (typeof val === 'number' && !Number.isFinite(val))) return '';
    if (typeof val !== 'number') return String(val);
    const f = String(fmt || '').trim();
    if (f === 'format.percent') return `${val.toFixed(2)}%`;
    if (f === 'format.volume') {
      const av = Math.abs(val);
      if (av >= 1e9) return `${(val / 1e9).toFixed(2)}B`;
      if (av >= 1e6) return `${(val / 1e6).toFixed(2)}M`;
      if (av >= 1e3) return `${(val / 1e3).toFixed(2)}K`;
      return Number.isInteger(val) ? String(val) : val.toFixed(2);
    }
    if (f === 'format.mintick') {
      const av = Math.abs(val);
      if (av > 0 && av < 0.01) return val.toFixed(6).replace(/\.?0+$/, '');
      if (av > 0 && av < 1) return val.toFixed(4).replace(/\.?0+$/, '');
      return val.toFixed(2);
    }
    const hashMatch = f.match(/^#*\.(#+|0+)$/);
    if (hashMatch) {
      return val.toFixed(hashMatch[1].length);
    }
    if (Number.isInteger(val)) return String(val);
    const av = Math.abs(val);
    if (av > 0 && av < 1) return Number(val.toFixed(6)).toString();
    return Number(val.toFixed(4)).toString();
  }

  // --- 5. Pine-Script Style Custom DSL Sandbox ---
  function runCustomScript(code, candles, params = {}, timeoutMs = 1500) {
    if (!candles || candles.length === 0) {
      return { success: true, overlay: false, plots: [], hlines: [], bands: [], shapes: [], lines: [], labels: [], fills: [], bgcolors: [], alertConditions: [], buySignals: [], sellSignals: [], closeSignals: [] };
    }

    const rawCode = String(code || '');
    const trimmed = rawCode.trim();

    // Fast-path dispatcher for built-in Pine Script indicators
    const builtinRes = _matchBuiltinPine(trimmed, candles, params);
    if (builtinRes) return builtinRes;

    const escapeErr = _hasBlockedEscapeToken(rawCode);
    if (escapeErr) {
      return { success: false, error: escapeErr, plots: [], hlines: [], bands: [], shapes: [], lines: [], labels: [], fills: [], bgcolors: [], alertConditions: [], buySignals: [], sellSignals: [], closeSignals: [] };
    }

    const frozenCandles = candles.map(c => Object.freeze({
      time: c.time, open: c.open, high: c.high, low: c.low, close: c.close, volume: c.volume
    }));

    const closes = getCloses(candles);
    const opens = getOpens(candles);
    const highs = getHighs(candles);
    const lows = getLows(candles);
    const volumes = getVolumes(candles);
    const hl2 = getHL2(candles);
    const hlc3 = getHLC3(candles);
    const ohlc4 = getOHLC4(candles);
    const timestamps = candles.map(c => c.time);

    const plots = [];
    const hlines = [];
    const bands = [];
    const shapes = [];
    const lines = [];
    const labels = [];
    const fills = [];
    const bgcolors = [];
    const alertConditions = [];
    const buySignals = new Array(candles.length).fill(false);
    const sellSignals = new Array(candles.length).fill(false);
    const closeSignals = new Array(candles.length).fill(false);

    const colorDef = {
      blue: '#2563eb',
      red: '#ef4444',
      green: '#10b981',
      purple: '#a855f7',
      yellow: '#eab308',
      orange: '#f97316',
      lime: '#84cc16',
      fuchsia: '#d946ef',
      white: '#ffffff',
      gray: '#64748b',
      rgb: (r, g, b, a = 1) => `rgba(${r}, ${g}, ${b}, ${a > 1 ? a / 100 : a})`,
      new: (c, transp = 0) => {
        const opacity = transp > 1 ? Math.max(0, (100 - transp) / 100) : Math.max(0, (1 - transp));
        if (typeof c !== 'string') return `rgba(100, 116, 139, ${opacity})`;
        let colorStr = c.trim();
        if (colorStr.startsWith('#')) {
          let hex = colorStr.slice(1);
          if (hex.length === 3) {
            hex = hex.split('').map(x => x + x).join('');
          }
          if (hex.length === 6) {
            const r = parseInt(hex.slice(0, 2), 16);
            const g = parseInt(hex.slice(2, 4), 16);
            const b = parseInt(hex.slice(4, 6), 16);
            return `rgba(${r}, ${g}, ${b}, ${opacity})`;
          }
        }
        if (colorStr.startsWith('rgb(')) {
          return colorStr.replace('rgb(', 'rgba(').replace(')', `, ${opacity})`);
        }
        if (colorStr.startsWith('rgba(')) {
          return colorStr.replace(/[\d.]+\)$/, `${opacity})`);
        }
        const known = colorDef[colorStr.toLowerCase()];
        if (known && typeof known === 'string' && known.startsWith('#')) {
          return colorDef.new(known, transp);
        }
        return colorStr;
      }
    };

    const mathDef = {
      sum: (src, len) => {
        const res = new Array(src.length).fill(0);
        for (let i = len - 1; i < src.length; i++) {
          let s = 0;
          for (let j = 0; j < len; j++) s += src[i - j] || 0;
          res[i] = s;
        }
        return res;
      }
    };
    for (const k of Object.getOwnPropertyNames(Math)) {
      if (!(k in mathDef)) {
        mathDef[k] = typeof Math[k] === 'function' ? Math[k].bind(Math) : Math[k];
      }
    }

    const taDef = {
      rsi: (s, len) => rsi(s, len),
      ema: (s, len) => ema(s, len),
      sma: (s, len) => sma(s, len),
      wma: (s, len) => wma(s, len),
      hma: (s, len) => hma(s, len),
      stdev: (s, len) => stdev(s, len),
      atr: (len) => atr(candles, len),
      macd: (s, fast, slow, signal) => {
        const res = macd(s, fast, slow, signal);
        const arr = [res.macd, res.signal, res.hist];
        arr.macd = res.macd;
        arr.signal = res.signal;
        arr.hist = res.hist;
        return arr;
      },
      stoch: (src, h, l, len) => stoch(src, h, l, len),
      stochastic: (candlesSrc, len, k, d) => stochastic(candlesSrc && candlesSrc.length && candlesSrc[0].high ? candlesSrc : candles, len || 14, k || 3, d || 3),
      stochrsi: (s, rsiLen, stochLen, k, d) => stochRsi(s, rsiLen, stochLen, k, d),
      stochRsi: (s, rsiLen, stochLen, k, d) => stochRsi(s, rsiLen, stochLen, k, d),
      bcwsma: (s, len, m) => bcwsma(s, len, m),
      kdj: (period, signal) => kdj(candles, period || 9, signal || 3),
      cci: (src, len) => {
        if (typeof src === 'number') return cci(candles, src);
        if (Array.isArray(src) && src.length && src[0] && typeof src[0].high === 'number') return cci(src, len || 20);
        if (Array.isArray(src)) {
          const p = len || 20;
          const ma = sma(src, p);
          const out = new Array(src.length).fill(null);
          for (let i = p - 1; i < src.length; i++) {
            const avg = ma[i];
            if (avg === null) continue;
            let devSum = 0;
            for (let j = 0; j < p; j++) devSum += Math.abs(src[i - j] - avg);
            const md = devSum / p;
            out[i] = md === 0 ? 0 : (src[i] - avg) / (0.015 * md);
          }
          return out;
        }
        return cci(candles, len || 20);
      },
      mfi: (src, len) => mfi(Array.isArray(src) && src.length && src[0] && typeof src[0].high === 'number' ? src : candles, typeof src === 'number' ? src : (len || 14)),
      change: (s, len) => change(s, len),
      crossover: (s1, s2) => crossover(s1, s2),
      crossunder: (s1, s2) => crossunder(s1, s2),
      cross: (s1, s2) => cross(s1, s2),
      highest: (s, len) => highest(s, len),
      lowest: (s, len) => lowest(s, len),
      pivothigh: (s, left, right) => pivothigh(s, left, right),
      pivotlow: (s, left, right) => pivotlow(s, left, right),
      dmi: (len) => {
        const res = adx(candles, len);
        const arr = [res.plusDI, res.minusDI, res.adx];
        arr.plusDI = res.plusDI;
        arr.minusDI = res.minusDI;
        arr.adx = res.adx;
        return arr;
      },
      roc: (s, len) => roc(s, len),
      correlation: (s1, s2, len) => correlation(s1, s2, len),
      supertrend: (...args) => _resolveSupertrendArgs(candles, args)
    };
    let _lazyAccdist = null;
    Object.defineProperty(taDef, 'accdist', {
      enumerable: true,
      get() {
        if (_lazyAccdist === null) _lazyAccdist = accdist(candles);
        return _lazyAccdist;
      }
    });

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
      time: timestamps,
      bar_index: candles.map((_, i) => i),
      candles: frozenCandles,
      params: params || {},

      // Namespaces
      ta: taDef,
      math: mathDef,
      color: colorDef,

      // Built-in calculations
      sma: (series, len) => sma(series, len),
      ema: (series, len) => ema(series, len),
      wma: (series, len) => wma(series, len),
      hma: (series, len) => hma(series, len),
      stdev: (series, len) => stdev(series, len),
      rsi: (series, len) => rsi(series, len),
      atr: (len) => atr(candles, len),
      bb: (series, len, mult) => bollingerBands(series, len, mult),
      gaussianChannel: (len, poles, mult, lag, fast) => gaussianChannel(candles, len, poles, mult, lag, fast),
      gaussianFilter: (series, len, poles, fast) => gaussianFilter(series, len, poles, fast),
      highest: (series, len) => highest(series, len),
      lowest: (series, len) => lowest(series, len),
      crossover: (s1, s2) => crossover(s1, s2),
      crossunder: (s1, s2) => crossunder(s1, s2),
      cross: (s1, s2) => cross(s1, s2),
      stoch: (src, h, l, len) => stoch(src, h, l, len),
      bcwsma: (s, len, m) => bcwsma(s, len, m),
      kdj: (period, signal) => kdj(candles, period || 9, signal || 3),
      change: (s, len) => change(s, len),
      accdist: () => accdist(candles),
      roc: (s, len) => roc(s, len),
      correlation: (s1, s2, len) => correlation(s1, s2, len),
      supertrend: (...args) => _resolveSupertrendArgs(candles, args),

      // Trading Strategy API (Pine strategy.entry / strategy.close + buy() / sell())
      strategy: {
        long: 'long',
        short: 'short',
        entry: (id, direction, when = true) => {
          const isLong = direction === 'long' || direction === 'LONG' || direction === 'buy' || direction === 'BUY';
          if (Array.isArray(when)) {
            for (let i = 0; i < candles.length; i++) {
              if (when[i]) {
                if (isLong) buySignals[i] = true;
                else sellSignals[i] = true;
              }
            }
          } else if (when) {
            if (isLong) buySignals[buySignals.length - 1] = true;
            else sellSignals[sellSignals.length - 1] = true;
          }
        },
        close: (id, when = true) => {
          if (Array.isArray(when)) {
            for (let i = 0; i < candles.length; i++) {
              if (when[i]) closeSignals[i] = true;
            }
          } else if (when) {
            closeSignals[closeSignals.length - 1] = true;
          }
        }
      },
      buy: (when = true) => {
        if (Array.isArray(when)) {
          for (let i = 0; i < candles.length; i++) if (when[i]) buySignals[i] = true;
        } else if (when) {
          buySignals[buySignals.length - 1] = true;
        }
      },
      sell: (when = true) => {
        if (Array.isArray(when)) {
          for (let i = 0; i < candles.length; i++) if (when[i]) sellSignals[i] = true;
        } else if (when) {
          sellSignals[sellSignals.length - 1] = true;
        }
      },

      // Input helper
      input: {
        int: (def, title) => (params && params[title] !== undefined ? Number(params[title]) : def),
        float: (def, title) => (params && params[title] !== undefined ? Number(params[title]) : def),
        string: (def, title) => (params && params[title] !== undefined ? String(params[title]) : def),
        bool: (def, title) => (params && params[title] !== undefined ? Boolean(params[title]) : def),
        color: (def, title) => (params && params[title] !== undefined ? params[title] : def),
        source: (def) => def
      },

      // Array helper
      array: {
        new_float: (size, init = 0) => new Array(size).fill(init),
        set: (arr, idx, val) => { if (arr && idx >= 0) arr[idx] = val; },
        get: (arr, idx) => (arr && idx >= 0 ? arr[idx] : 0)
      },

      // Line / Label / Request helpers
      line: {
        new: (x1, y1, x2, y2, ...args) => {
          const lObj = { x1, y1, x2, y2, color: '#f97316', width: 2, style: 'dashed' };
          lines.push(lObj);
          return lObj;
        }
      },
      label: {
        new: (x, y, text, ...args) => {
          const lbObj = { barIndex: x, price: y, text: String(text || ''), color: '#2563eb' };
          labels.push(lbObj);
          return lbObj;
        },
        delete: () => {}
      },
      request: {
        security: (ticker, tf, expr) => {
          const htfTf = String(tf || '1D').trim() || '1D';
          const htfCandles = buildCausalHtfCandles(candles, htfTf);
          if (!htfCandles.length) return new Array(candles.length).fill(null);
          if (typeof expr === 'function') {
            const hCloses = getCloses(htfCandles);
            const hCtx = {
              candles: htfCandles,
              close: hCloses,
              open: getOpens(htfCandles),
              high: getHighs(htfCandles),
              low: getLows(htfCandles),
              volume: getVolumes(htfCandles),
              hl2: getHL2(htfCandles),
              hlc3: getHLC3(htfCandles),
              ohlc4: getOHLC4(htfCandles),
              ta: {
                sma: (s, l) => sma(s, l),
                ema: (s, l) => ema(s, l),
                rsi: (s, l = 14) => rsi(s, l),
                highest: (s, l) => highest(s, l),
                lowest: (s, l) => lowest(s, l)
              }
            };
            const out = expr(hCtx);
            return Array.isArray(out) ? alignHtfSeries(candles, htfCandles, out, htfTf) : out;
          }
          if (Array.isArray(expr)) {
            if (expr.length === htfCandles.length) {
              return alignHtfSeries(candles, htfCandles, expr, htfTf);
            }
            if (expr.length === candles.length) {
              const hSeries = new Array(htfCandles.length).fill(null);
              let hi = 0;
              for (let j = 0; j < candles.length && hi < htfCandles.length; j++) {
                const ct = Number(candles[j].time);
                while (hi + 1 < htfCandles.length && ct >= _getBarEndTime(htfCandles[hi].time, htfTf)) {
                  hi++;
                }
                if (ct >= htfCandles[hi].time && ct < _getBarEndTime(htfCandles[hi].time, htfTf)) {
                  hSeries[hi] = expr[j];
                }
              }
              return alignHtfSeries(candles, htfCandles, hSeries, htfTf);
            }
            return expr;
          }
          const key = String(expr || 'close').toLowerCase();
          let hSeries;
          if (key === 'rsi') hSeries = rsi(getCloses(htfCandles), 14);
          else if (key === 'open') hSeries = getOpens(htfCandles);
          else if (key === 'high') hSeries = getHighs(htfCandles);
          else if (key === 'low') hSeries = getLows(htfCandles);
          else if (key === 'volume') hSeries = getVolumes(htfCandles);
          else if (key === 'hl2') hSeries = getHL2(htfCandles);
          else if (key === 'hlc3') hSeries = getHLC3(htfCandles);
          else if (key === 'ohlc4') hSeries = getOHLC4(htfCandles);
          else hSeries = getCloses(htfCandles);
          return alignHtfSeries(candles, htfCandles, hSeries, htfTf);
        }
      },
      timeframe: _inferTimeframeInfo(candles),
      timestamp: (y, m, d, hr = 0, mn = 0, sec = 0) => Math.floor(Date.UTC(y, m - 1, d, hr, mn, sec) / 1000),
      str: {
        tostring: (val, fmt) => _formatPineNumber(val, fmt)
      },

      // Plotting outputs
      plot: (series, titleOrOpts = {}, color = null) => {
        let opts = {};
        if (typeof titleOrOpts === 'string') {
          opts = { name: titleOrOpts, color: color || '#2563eb' };
        } else {
          opts = titleOrOpts || {};
        }
        plots.push({
          name: opts.name || opts.title || 'Plot',
          color: opts.color || color || '#2563eb',
          width: opts.width || opts.linewidth || 1.8,
          style: opts.style || 'line',
          series: series
        });
      },

      hline: (val, titleOrOpts = {}, color = null) => {
        let opts = {};
        if (typeof titleOrOpts === 'string') {
          opts = { label: titleOrOpts, color: color || '#64748b' };
        } else {
          opts = titleOrOpts || {};
        }
        const entry = {
          value: Number(val),
          color: opts.color || color || '#64748b',
          dashed: opts.dashed !== false,
          label: opts.label || opts.title || String(val)
        };
        hlines.push(entry);
        return entry;
      },

      plotBand: (upperSeries, lowerSeries, opts = {}) => {
        bands.push({
          name: opts.name || 'Band',
          upper: upperSeries,
          lower: lowerSeries,
          color: opts.color || '#2563eb',
          fill: opts.fill || 'rgba(37, 99, 235, 0.1)'
        });
      },

      plotShape: (conditionSeries, opts = {}) => {
        shapes.push({
          location: opts.location || 'belowbar',
          color: opts.color || '#10b981',
          text: opts.text || '',
          shape: opts.shape || opts.style || 'triangleup',
          conditions: conditionSeries
        });
      },

      plotshape: (conditionSeries, titleOrOpts = {}, shape = 'triangleup', location = 'belowbar', color = '#10b981') => {
        let opts = {};
        if (typeof titleOrOpts === 'string') {
          opts = { text: titleOrOpts, shape, location, color };
        } else {
          opts = titleOrOpts || {};
        }
        shapes.push({
          location: opts.location || location || 'belowbar',
          color: opts.color || color || '#10b981',
          text: opts.text || opts.title || '',
          shape: opts.shape || opts.style || shape || 'triangleup',
          conditions: conditionSeries
        });
      },

      fill: (h1, h2, opts = {}) => {
        fills.push({
          from: typeof h1 === 'number' ? h1 : (h1 && h1.value !== undefined ? h1.value : 80),
          to: typeof h2 === 'number' ? h2 : (h2 && h2.value !== undefined ? h2.value : 60),
          color: opts.color || 'rgba(37, 99, 235, 0.08)'
        });
      },

      bgcolor: (colorVal, opts = {}) => {
        bgcolors.push({ color: colorVal, opts });
      },

      alertcondition: (condSeries, title = 'Script Alert', message = '') => {
        const arr = Array.isArray(condSeries) ? condSeries : new Array(candles.length).fill(!!condSeries);
        alertConditions.push({
          title: String(title || 'Script Alert'),
          message: String(message || title || 'Script Alert Triggered'),
          conditions: arr,
          triggeredOnLastBar: !!arr[arr.length - 1]
        });
      }
    };

    try {
      const guardMs = Math.max(100, Math.min(30000, Number(timeoutMs) || 1500));
      const safeCode = _injectSandboxGuards(rawCode, 200000, guardMs);
      // Bind the sandbox through a `with` scope instead of function parameters.
      // As parameters, any script declaring `const buy` / `const sell` collided
      // with the sandbox's own buy()/sell() helpers: "Identifier 'buy' has
      // already been declared" killed the whole Strategy Tester.
      const BLOCKED_GLOBALS = [
        'window', 'globalThis', 'self', 'top', 'parent', 'frames',
        'document', 'localStorage', 'sessionStorage', 'indexedDB',
        'caches', 'fetch', 'XMLHttpRequest', 'WebSocket', 'navigator',
        'cookieStore', 'eval', 'Function', 'AsyncFunction', 'GeneratorFunction',
        'Proxy', 'Reflect', 'Worker', 'importScripts', 'location', 'open',
        'postMessage', 'global', 'process', 'require'
      ];
      const scriptFn = new Function(
        '__sandbox',
        ...BLOCKED_GLOBALS,
        'with (__sandbox) {\n' + safeCode + '\n}'
      );
      scriptFn.call(Object.create(null), sandboxEnv);
      const isOverlay = params.overlay !== undefined
        ? !!params.overlay
        : (rawCode.includes('overlay: true') || rawCode.includes('overlay=true') || rawCode.includes('overlay = true'));
      return { success: true, overlay: isOverlay, plots, hlines, bands, shapes, lines, labels, fills, bgcolors, alertConditions, buySignals, sellSignals, closeSignals };
    } catch (err) {
      return { success: false, error: err.message, plots: [], hlines: [], bands: [], shapes: [], lines: [], labels: [], fills: [], bgcolors: [], alertConditions: [], buySignals: [], sellSignals: [], closeSignals: [] };
    }
  }

  // --- Isolated Browser Blob Web Worker Execution ---
  let _scriptWorker = null;
  let _scriptWorkerSeq = 0;
  let _scriptWorkerBlobUrl = null;
  const _scriptWorkerPending = new Map();

  function _emptyScriptError(reason) {
    return {
      success: false,
      error: reason || 'Script worker terminated',
      plots: [], hlines: [], bands: [], shapes: [], lines: [], labels: [], fills: [], bgcolors: [], alertConditions: [], buySignals: [], sellSignals: [], closeSignals: []
    };
  }

  function _resetScriptWorker(reason, targetId = null) {
    if (_scriptWorker) {
      try { _scriptWorker.terminate(); } catch (_) {}
      _scriptWorker = null;
    }
    if (_scriptWorkerBlobUrl) {
      try { URL.revokeObjectURL(_scriptWorkerBlobUrl); } catch (_) {}
      _scriptWorkerBlobUrl = null;
    }
    const requeue = [];
    for (const [entryId, entry] of _scriptWorkerPending) {
      clearTimeout(entry.timer);
      if (targetId !== null && entryId !== targetId) {
        requeue.push(entry);
      } else {
        entry.resolve(_emptyScriptError(reason));
      }
    }
    _scriptWorkerPending.clear();
    if (requeue.length > 0) {
      const freshW = _ensureScriptWorker();
      for (const item of requeue) {
        if (!freshW) {
          item.resolve(_emptyScriptError(reason));
          continue;
        }
        const id = ++_scriptWorkerSeq;
        const timer = setTimeout(() => {
          if (_scriptWorkerPending.has(id)) {
            _resetScriptWorker(`Script execution timed out (> ${item.timeoutMs}ms)`, id);
          }
        }, item.timeoutMs);
        _scriptWorkerPending.set(id, { ...item, timer });
        try {
          freshW.postMessage({ id, code: item.code, candles: item.candles, params: item.params, timeoutMs: item.timeoutMs });
        } catch (postErr) {
          clearTimeout(timer);
          _scriptWorkerPending.delete(id);
          item.resolve(_emptyScriptError(postErr?.message || 'Worker postMessage failed'));
        }
      }
    }
  }

  function _ensureScriptWorker() {
    if (_scriptWorker) return _scriptWorker;
    if (typeof Worker === 'undefined' || typeof Blob === 'undefined' || typeof URL === 'undefined' || !_OMNI_INDICATORS_SCRIPT_SRC) {
      return null;
    }
    try {
      const workerBootstrap = [
        `importScripts(${JSON.stringify(_OMNI_INDICATORS_SCRIPT_SRC)});`,
        `(function(){`,
        `  var __postMsg = self.postMessage.bind(self);`,
        `  ['fetch','XMLHttpRequest','WebSocket','EventSource','BroadcastChannel','importScripts','navigator','caches','indexedDB','localStorage','sessionStorage','Worker','SharedWorker','WebAssembly','postMessage'].forEach(function(k){`,
        `    try { Object.defineProperty(self, k, { value: undefined, configurable: false, writable: false }); } catch (e) { try { self[k] = undefined; } catch (e2) {} }`,
        `  });`,
        `  self.onmessage = function(ev) {`,
        `    var d = ev.data || {};`,
        `    try {`,
        `      var res = IndicatorsEngine.runCustomScript(d.code, d.candles, d.params || {}, d.timeoutMs || 1500);`,
        `      __postMsg({ id: d.id, res: res });`,
        `    } catch (err) {`,
        `      __postMsg({ id: d.id, res: { success: false, error: (err && err.message) ? err.message : String(err), plots: [], hlines: [], bands: [], shapes: [], lines: [], labels: [], fills: [], bgcolors: [], alertConditions: [], buySignals: [], sellSignals: [], closeSignals: [] } });`,
        `    }`,
        `  };`,
        `})();`
      ].join('\n');
      const blob = new Blob([workerBootstrap], { type: 'application/javascript' });
      const blobUrl = URL.createObjectURL(blob);
      let w;
      try {
        w = new Worker(blobUrl);
      } catch (workerErr) {
        try { URL.revokeObjectURL(blobUrl); } catch (_) {}
        throw workerErr;
      }
      _scriptWorkerBlobUrl = blobUrl;
      w.onmessage = (ev) => {
        if (_scriptWorkerBlobUrl) {
          try { URL.revokeObjectURL(_scriptWorkerBlobUrl); } catch (_) {}
          _scriptWorkerBlobUrl = null;
        }
        const msg = ev.data || {};
        const pending = _scriptWorkerPending.get(msg.id);
        if (!pending) return;
        clearTimeout(pending.timer);
        _scriptWorkerPending.delete(msg.id);
        pending.resolve(msg.res);
      };
      w.onerror = (err) => {
        _resetScriptWorker((err && err.message) ? err.message : 'Worker execution error');
      };
      _scriptWorker = w;
      return w;
    } catch (_) {
      return null;
    }
  }

  function runCustomScriptAsync(code, candles, params = {}, timeoutMs = 1500) {
    if (!candles || candles.length === 0) {
      return Promise.resolve({ success: true, overlay: false, plots: [], hlines: [], bands: [], shapes: [], lines: [], labels: [], fills: [], bgcolors: [], alertConditions: [], buySignals: [], sellSignals: [], closeSignals: [] });
    }
    const rawCode = String(code || '');
    const trimmed = rawCode.trim();
    const builtinRes = _matchBuiltinPine(trimmed, candles, params);
    if (builtinRes) return Promise.resolve(builtinRes);

    const escapeErr = _hasBlockedEscapeToken(rawCode);
    if (escapeErr) {
      return Promise.resolve(_emptyScriptError(escapeErr));
    }

    const w = _ensureScriptWorker();
    if (!w) {
      if (typeof window !== 'undefined' && typeof Worker !== 'undefined') {
        return Promise.resolve(_emptyScriptError('Web Worker sandbox unavailable in browser'));
      }
      return Promise.resolve(runCustomScript(rawCode, candles, params, timeoutMs));
    }

    return new Promise((resolve) => {
      const id = ++_scriptWorkerSeq;
      const timer = setTimeout(() => {
        if (_scriptWorkerPending.has(id)) {
          _resetScriptWorker(`Script execution timed out (> ${timeoutMs}ms)`, id);
        }
      }, timeoutMs);
      _scriptWorkerPending.set(id, { resolve, timer, code: rawCode, candles, params, timeoutMs });
      try {
        w.postMessage({ id, code: rawCode, candles, params, timeoutMs });
      } catch (err) {
        clearTimeout(timer);
        _scriptWorkerPending.delete(id);
        if (typeof window !== 'undefined' && typeof Worker !== 'undefined') {
          resolve(_emptyScriptError((err && err.message) ? `Worker dispatch failed: ${err.message}` : 'Worker dispatch failed'));
        } else {
          resolve(runCustomScript(rawCode, candles, params, timeoutMs));
        }
      }
    });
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

  /**
   * Computes Ichimoku Cloud components.
   * Note: spanA/spanB are projected forward by `displacement`, whereas `lagging` (Chikou Span)
   * is stored unshifted at the current bar index (shifted back only at draw time) to avoid future lookahead.
   */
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
    if (!candles || candles.length < 2) return res;

    let isBull = candles[0].close >= candles[0].open;
    let sar = isBull ? candles[0].low : candles[0].high;
    let ep = isBull ? candles[0].high : candles[0].low;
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
          sar = Math.max(ep, candles[i].high, candles[i - 1].high);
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
          sar = Math.min(ep, candles[i].low, candles[i - 1].low);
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
    period = _normPeriod(period, 20);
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
    const effPeriod = fastResponse ? Math.max(2, period / 2) : Math.max(2, period);
    const safePoles = Math.max(1, Math.min(9, Math.round(poles)));
    const beta = (1 - Math.cos((2 * Math.PI) / effPeriod)) / (Math.pow(1.41421356, 2.0 / safePoles) - 1);
    const alpha = -beta + Math.sqrt(beta * beta + 2 * beta);

    let firstValidIdx = -1;
    for (let i = 0; i < len; i++) {
      if (series[i] !== null && series[i] !== undefined && !isNaN(series[i])) {
        firstValidIdx = i;
        break;
      }
    }
    if (firstValidIdx === -1) return new Array(len).fill(null);

    let stage = new Array(len).fill(null);
    let lastValid = series[firstValidIdx];
    for (let i = firstValidIdx; i < len; i++) {
      if (series[i] !== null && series[i] !== undefined && !isNaN(series[i])) {
        lastValid = series[i];
      }
      stage[i] = lastValid;
    }

    for (let p = 0; p < safePoles; p++) {
      const next = new Array(len).fill(null);
      let prev = stage[firstValidIdx];
      for (let i = firstValidIdx; i < len; i++) {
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
        trSrc[i] = Math.max(0, tr[i] + (tr[i] - tr[pastIdx]));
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
        const bandWidth = Math.max(0, filtTr[i]) * mult;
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

  // BitcoinWisdom / Chinese-style Weighted Moving Average (bcwsma)
  function bcwsma(series, length = 3, weight = 1) {
    if (!series || !series.length) return [];
    const n = series.length;
    const res = new Array(n).fill(null);
    const l = Math.max(1, Number(length) || 3);
    const m = (weight !== undefined && weight !== null && !isNaN(Number(weight))) ? Number(weight) : 1;
    let prev = 0;
    for (let i = 0; i < n; i++) {
      const v = series[i];
      if (v === null || v === undefined || isNaN(v)) {
        res[i] = null;
        continue;
      }
      const cur = (m * v + (l - m) * prev) / l;
      res[i] = cur;
      prev = cur;
    }
    return res;
  }

  // KDJ Indicator (@iamaltcoin / BitcoinWisdom style)
  function kdj(candles, period = 9, signal = 3) {
    if (!candles || !candles.length) return { k: [], d: [], j: [], rsv: [] };
    const n = candles.length;
    const p = Math.max(1, Number(period) || 9);
    const s = Math.max(1, Number(signal) || 3);
    const rsv = new Array(n).fill(null);
    for (let i = p - 1; i < n; i++) {
      let maxH = -Infinity;
      let minL = Infinity;
      for (let j = 0; j < p; j++) {
        const c = candles[i - j];
        if (c.high > maxH) maxH = c.high;
        if (c.low < minL) minL = c.low;
      }
      const range = maxH - minL;
      rsv[i] = range === 0 ? 50 : 100 * ((candles[i].close - minL) / range);
    }
    const k = bcwsma(rsv, s, 1);
    const d = bcwsma(k, s, 1);
    const j = new Array(n).fill(null);
    for (let i = 0; i < n; i++) {
      if (k[i] !== null && d[i] !== null) {
        j[i] = 3 * k[i] - 2 * d[i];
      }
    }
    return { k, d, j, rsv };
  }

  function calculateKDJ(candles, params = {}) {
    if (!candles || candles.length === 0) {
      return { success: true, overlay: false, k: [], d: [], j: [], rsv: [], plots: [], hlines: [], bands: [], shapes: [], lines: [], labels: [], fills: [], bgcolors: [], alertConditions: [], buySignals: [], sellSignals: [], closeSignals: [] };
    }
    const period = Number(params.period || params.length || params.ilong) || 9;
    const signal = Number(params.signal || params.smooth || params.isig) || 3;
    const { k, d, j, rsv } = kdj(candles, period, signal);
    const bgcolors = candles.map((_, i) => {
      if (j[i] !== null && d[i] !== null) {
        return j[i] > d[i] ? 'rgba(16, 185, 129, 0.14)' : 'rgba(239, 68, 68, 0.14)';
      }
      return null;
    });
    const buySignals = crossover(j, d);
    const sellSignals = crossunder(j, d);
    return {
      success: true,
      overlay: false,
      k, d, j, rsv,
      plots: [
        { name: '%K', color: params.kColor || '#f97316', width: 1.6, series: k },
        { name: '%D', color: params.dColor || '#84cc16', width: 1.5, series: d },
        { name: '%J', color: params.jColor || '#d946ef', width: 1.8, series: j }
      ],
      hlines: [
        { value: Number(params.overbought) || 80, color: '#ef4444', dashed: true, label: '80' },
        { value: 50, color: '#475569', dashed: true, label: '50' },
        { value: Number(params.oversold) || 20, color: '#10b981', dashed: true, label: '20' }
      ],
      bands: [],
      shapes: [],
      lines: [],
      labels: [],
      fills: [],
      bgcolors: [{ color: bgcolors }],
      alertConditions: [],
      buySignals,
      sellSignals,
      closeSignals: new Array(candles.length).fill(false)
    };
  }

  // Internal Wilder RMA (Running Moving Average)
  function rma(series, period) {
    if (!Array.isArray(series) || series.length === 0) return [];
    const n = series.length;
    const res = new Array(n).fill(null);
    if (!Number.isFinite(Number(period)) || Number(period) <= 0) return res;
    period = _normPeriod(period, 14);
    if (n < period) return res;

    let count = 0;
    let sum = 0;
    for (let i = 0; i < n; i++) {
      const v = series[i];
      if (v !== null && !isNaN(v)) {
        sum += v;
        count++;
        if (count === period) {
          let prev = sum / period;
          res[i] = prev;
          for (let j = i + 1; j < n; j++) {
            const val = series[j];
            if (val !== null && !isNaN(val)) {
              prev = (prev * (period - 1) + val) / period;
              res[j] = prev;
            } else {
              res[j] = null;
            }
          }
          break;
        }
      } else {
        count = 0;
        sum = 0;
      }
    }
    return res;
  }

  // ADX / DMI (Average Directional Index - Wilder's RMA)
  function adx(candles, period = 14) {
    period = _normPeriod(period, 14);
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

    const trSmooth = rma(tr.slice(1), period);
    const plusDMSmooth = rma(plusDM.slice(1), period);
    const minusDMSmooth = rma(minusDM.slice(1), period);

    const dx = new Array(n).fill(null);
    for (let i = 1; i < n; i++) {
      const sIdx = i - 1;
      const trVal = trSmooth[sIdx];
      if (trVal !== null && trVal > 0) {
        const pDI = (plusDMSmooth[sIdx] / trVal) * 100;
        const mDI = (minusDMSmooth[sIdx] / trVal) * 100;
        plusDI[i] = pDI;
        minusDI[i] = mDI;
        const sum = pDI + mDI;
        dx[i] = sum === 0 ? 0 : (Math.abs(pDI - mDI) / sum) * 100;
      }
    }

    const validDxIdx = dx.findIndex(v => v !== null && !isNaN(v));
    if (validDxIdx !== -1 && n - validDxIdx >= period) {
      const dxSlice = dx.slice(validDxIdx);
      const adxSmooth = rma(dxSlice, period);
      for (let j = 0; j < adxSmooth.length; j++) {
        if (adxSmooth[j] !== null) {
          adxVals[validDxIdx + j] = adxSmooth[j];
        }
      }
    }

    return { plusDI, minusDI, adx: adxVals };
  }

  // CCI (Commodity Channel Index)
  function cci(candles, period = 20) {
    period = _normPeriod(period, 20);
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
    period = _normPeriod(period, 14);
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
    period = _normPeriod(period, 14);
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
        res[i] = posFlow === 0 ? 50 : 100;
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
    period = _normPeriod(period, 20);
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

  // =========================================================================
  // --- 5. Custom Pine Indicators (Ported & Optimized) ---
  // =========================================================================

  // 1. Adaptive EFV Indicator (overlay=false)
  function calculateAdaptiveEFV(candles, params = {}) {
    if (!candles || candles.length === 0) return { success: true, overlay: false, plots: [], hlines: [], shapes: [] };
    const len = params.length || 21;
    const shortLen = params.shortLength || 9;
    const longLen = params.longLength || 50;
    const energyType = params.energyType || 'RSI';
    const freqType = params.freqType || 'Price Change';
    const vibType = params.vibType || 'Stochastic';

    const closes = getCloses(candles);
    const highs = getHighs(candles);
    const lows = getLows(candles);
    const volumes = getVolumes(candles);
    const n = candles.length;

    // Energy calculation (0 - 100)
    const rawEnergy = energyType === 'RSI' ? rsi(closes, len) : mfi(candles, len);
    const energy = rawEnergy.map(v => v !== null ? Math.max(0, Math.min(100, v)) : 50);

    // Frequency calculation (0 - 100)
    const chg = change(closes, len);
    const freq = new Array(n).fill(0);
    for (let i = 0; i < n; i++) {
      freq[i] = freqType === 'Price Change' ? Math.abs(chg[i] || 0) : (volumes[i] || 1);
    }
    const rawFreq = stoch(freq, freq, freq, len);
    const normFreq = rawFreq.map(v => v !== null ? Math.max(0, Math.min(100, v)) : 50);

    // Vibration calculation (0 - 100)
    let vib;
    if (vibType === 'Stochastic') {
      const rawVib = stoch(closes, highs, lows, len);
      vib = rawVib.map(v => v !== null ? Math.max(0, Math.min(100, v)) : 50);
    } else {
      const cciVals = cci(candles, len);
      vib = cciVals.map(v => v !== null ? Math.max(0, Math.min(100, (v + 150) / 3)) : 50);
    }

    // Adaptive weighting based on volatility
    const atrVals = atr(candles, len);
    const composite = new Array(n).fill(50);
    for (let i = 0; i < n; i++) {
      const c = closes[i] || 1;
      const a = atrVals[i] !== null ? atrVals[i] : (highs[i] - lows[i]);
      const vol = (a / c) * 100;
      const wEnergy = Math.max(0.3, Math.min(0.7, 0.5 + (vol - 2) / 16));
      const wFreq = (1 - wEnergy) / 2;
      const wVib = wFreq;
      const e = energy[i];
      const f = normFreq[i];
      const v = vib[i];
      composite[i] = Math.max(0, Math.min(100, wEnergy * e + wFreq * f + wVib * v));
    }

    // Trend determination
    const emaShort = ema(closes, shortLen);
    const emaLong = ema(closes, longLen);
    const trend = new Array(n).fill(0);
    for (let i = 0; i < n; i++) {
      if (emaShort[i] !== null && emaLong[i] !== null) {
        trend[i] = emaShort[i] > emaLong[i] ? 1 : (emaShort[i] < emaLong[i] ? -1 : 0);
      }
    }

    // Signals
    const bullSig = new Array(n).fill(false);
    const bearSig = new Array(n).fill(false);
    const strongBull = new Array(n).fill(false);
    const strongBear = new Array(n).fill(false);

    const crossOver30 = crossover(composite, 30);
    const crossUnder70 = crossunder(composite, 70);
    const crossEmaShortLong = crossover(emaShort, emaLong);
    const crossEmaLongShort = crossunder(emaShort, emaLong);

    for (let i = 1; i < n; i++) {
      const bSig = crossOver30[i] || (composite[i] < 35 && crossEmaShortLong[i]);
      const sSig = crossUnder70[i] || (composite[i] > 65 && crossEmaLongShort[i]);
      bullSig[i] = bSig;
      bearSig[i] = sSig;
      strongBull[i] = bSig && trend[i] > 0;
      strongBear[i] = sSig && trend[i] < 0;
    }

    // Regular Divergence Detection with swing pivot tracking
    const pivHComposite = pivothigh(composite, 4, 4);
    const pivLComposite = pivotlow(composite, 4, 4);
    const pivHPrice = pivothigh(highs, 4, 4);
    const pivLPrice = pivotlow(lows, 4, 4);

    const bullDiv = new Array(n).fill(false);
    const bearDiv = new Array(n).fill(false);
    const lPivots = [];
    const hPivots = [];

    for (let i = 8; i < n; i++) {
      if (pivLPrice[i] !== null || pivLComposite[i] !== null) {
        const pLow = pivLPrice[i] !== null ? pivLPrice[i] : lows[i - 4];
        const cVal = pivLComposite[i] !== null ? pivLComposite[i] : composite[i - 4];
        if (lPivots.length > 0) {
          const prev = lPivots[lPivots.length - 1];
          if (i - prev.idx >= 3 && i - prev.idx <= 60) {
            if (pLow < prev.price && cVal > prev.comp && cVal < 45) {
              bullDiv[i] = true;
            }
          }
        }
        lPivots.push({ idx: i, price: pLow, comp: cVal });
      }
      if (pivHPrice[i] !== null || pivHComposite[i] !== null) {
        const pHigh = pivHPrice[i] !== null ? pivHPrice[i] : highs[i - 4];
        const cVal = pivHComposite[i] !== null ? pivHComposite[i] : composite[i - 4];
        if (hPivots.length > 0) {
          const prev = hPivots[hPivots.length - 1];
          if (i - prev.idx >= 3 && i - prev.idx <= 60) {
            if (pHigh > prev.price && cVal < prev.comp && cVal > 55) {
              bearDiv[i] = true;
            }
          }
        }
        hPivots.push({ idx: i, price: pHigh, comp: cVal });
      }
    }

    const regularBull = bullSig.map((b, i) => b && !strongBull[i]);
    const regularBear = bearSig.map((s, i) => s && !strongBear[i]);

    return {
      success: true,
      overlay: false,
      plots: [
        { name: 'Composite', color: '#2563eb', width: 2.2, series: composite },
        { name: 'Energy', color: '#ef4444', width: 1.2, series: energy },
        { name: 'Frequency', color: '#10b981', width: 1.2, series: normFreq },
        { name: 'Vibration', color: '#a855f7', width: 1.2, series: vib }
      ],
      hlines: [
        { value: 70, color: '#64748b', dashed: true, label: '70' },
        { value: 30, color: '#64748b', dashed: true, label: '30' }
      ],
      shapes: [
        { conditions: strongBull, location: 'belowbar', color: '#10b981', shape: 'triangleup', text: 'STRONG BUY' },
        { conditions: strongBear, location: 'abovebar', color: '#ef4444', shape: 'triangledown', text: 'STRONG SELL' },
        { conditions: regularBull, location: 'belowbar', color: '#10b981', shape: 'circle', text: 'BUY' },
        { conditions: regularBear, location: 'abovebar', color: '#ef4444', shape: 'circle', text: 'SELL' },
        { conditions: bullDiv, location: 'belowbar', color: '#84cc16', shape: 'diamond', text: 'BULL DIV' },
        { conditions: bearDiv, location: 'abovebar', color: '#d946ef', shape: 'diamond', text: 'BEAR DIV' }
      ],
      bands: [],
      fills: [
        { from: 70, to: 30, color: 'rgba(37, 99, 235, 0.05)' }
      ]
    };
  }

  // 2. Advanced Multi-Timeframe Fractal Harmonic Indicator (overlay=false)
  function calculateFractalHarmonic(candles, params = {}) {
    if (!candles || candles.length === 0) return { success: true, overlay: false, plots: [], hlines: [], shapes: [] };
    const fastLen = params.fastLength || 5;
    const slowLen = params.slowLength || 20;
    const sigLen = params.signalLength || 9;
    const rsiLen = params.rsiLength || 14;
    const cciLen = params.cciLength || 20;
    const atrPer = params.atrPeriod || 14;
    const fib1 = params.fibLevel1 || 0.236;
    const fib2 = params.fibLevel2 || 0.382;
    const fib3 = params.fibLevel3 || 0.618;

    const closes = getCloses(candles);
    const highs = getHighs(candles);
    const lows = getLows(candles);
    const n = candles.length;

    function getFractalDimension(series, length) {
      const res = new Array(series.length).fill(1.5);
      for (let i = length - 1; i < series.length; i++) {
        let hh = -Infinity, ll = Infinity;
        for (let j = 0; j < length; j++) {
          const v = series[i - j];
          if (v > hh) hh = v;
          if (v < ll) ll = v;
        }
        let pathLength = 0;
        for (let j = 0; j < length - 1; j++) {
          pathLength += Math.abs(series[i - j] - series[i - j - 1]);
        }
        const range = hh - ll;
        if (range > 0 && pathLength > 0) {
          const normL = pathLength / range;
          const fd = 1 + (Math.log(normL) + Math.log(2)) / Math.log(2 * length);
          res[i] = Math.max(1.0, Math.min(2.0, isNaN(fd) ? 1.5 : fd));
        } else {
          res[i] = 1.5;
        }
      }
      return res;
    }

    const fastEma = ema(closes, fastLen);
    const slowEma = ema(closes, slowLen);
    const macdLine = new Array(n).fill(null);
    for (let i = 0; i < n; i++) {
      if (fastEma[i] !== null && slowEma[i] !== null) {
        macdLine[i] = fastEma[i] - slowEma[i];
      }
    }
    const signal = ema(macdLine, sigLen);
    const rsiVals = rsi(closes, rsiLen);
    const cciVals = cci(candles, cciLen);
    const atrVals = atr(candles, atrPer);

    const fdClose = getFractalDimension(closes, 20);
    const fdHigh = getFractalDimension(highs, 20);
    const fdLow = getFractalDimension(lows, 20);

    const customOsc = new Array(n).fill(0);
    const buySignals = new Array(n).fill(false);
    const sellSignals = new Array(n).fill(false);

    for (let i = 4; i < n; i++) {
      const a = atrVals[i] > 0 ? atrVals[i] : 1;
      const m = (macdLine[i] !== null && signal[i] !== null) ? macdLine[i] - signal[i] : 0;
      const r = rsiVals[i] !== null ? rsiVals[i] : 50;
      const c = cciVals[i] !== null ? cciVals[i] : 0;
      const fdc = fdClose[i] !== null ? fdClose[i] : 1.5;
      const fdh = fdHigh[i] !== null ? fdHigh[i] : 1.5;
      const fdl = fdLow[i] !== null ? fdLow[i] : 1.5;

      const osc = (m / a) + ((r - 50) / 10) + (c / 100) + (fdc - fdh);
      customOsc[i] = osc;

      // Harmonic swing pattern detection (Bullish & Bearish separation)
      const legXA = highs[i - 3] - lows[i - 4];
      const legAB = highs[i - 3] - lows[i - 2];
      const legBC = highs[i - 1] - lows[i - 2];
      const legCD = highs[i - 1] - closes[i];

      let isBullish = false;
      let isBearish = false;
      if (Math.abs(legXA) > 0 && Math.abs(legAB) > 0 && Math.abs(legBC) > 0) {
        const abRatio = Math.abs(legAB / legXA);
        const bcRatio = Math.abs(legBC / legAB);
        const cdRatio = Math.abs(legCD / legBC);
        isBullish = (legXA > 0 && legAB > 0 && legBC > 0 && legCD > 0) &&
          (abRatio >= fib2 && abRatio <= fib3) &&
          (bcRatio >= fib1 && bcRatio <= fib3) &&
          (cdRatio >= fib2 && cdRatio <= fib3);
      }

      const invXA = lows[i - 3] - highs[i - 4];
      const invAB = lows[i - 3] - highs[i - 2];
      const invBC = lows[i - 1] - highs[i - 2];
      const invCD = lows[i - 1] - closes[i];
      if (Math.abs(invXA) > 0 && Math.abs(invAB) > 0 && Math.abs(invBC) > 0) {
        const invAbRatio = Math.abs(invAB / invXA);
        const invBcRatio = Math.abs(invBC / invAB);
        const invCdRatio = Math.abs(invCD / invBC);
        isBearish = (invXA < 0 && invAB < 0 && invBC < 0 && invCD < 0) &&
          (invAbRatio >= fib2 && invAbRatio <= fib3) &&
          (invBcRatio >= fib1 && invBcRatio <= fib3) &&
          (invCdRatio >= fib2 && invCdRatio <= fib3);
      }

      if ((osc > 1 && r < 45 && c < -30 && fdc > fdh) || (osc > 0.8 && isBullish)) {
        buySignals[i] = true;
      }
      if ((osc < -1 && r > 55 && c > 30 && fdc < fdl) || (osc < -0.8 && isBearish)) {
        sellSignals[i] = true;
      }
    }

    return {
      success: true,
      overlay: false,
      plots: [
        { name: 'Harmonic Oscillator', color: '#2563eb', width: 2, series: customOsc }
      ],
      hlines: [
        { value: 2.0, color: '#ef4444', dashed: true, label: '+2 OB' },
        { value: 0, color: '#64748b', dashed: true, label: '0' },
        { value: -2.0, color: '#10b981', dashed: true, label: '-2 OS' }
      ],
      shapes: [
        { conditions: buySignals, location: 'belowbar', color: '#10b981', shape: 'triangleup', text: 'BUY' },
        { conditions: sellSignals, location: 'abovebar', color: '#ef4444', shape: 'triangledown', text: 'SELL' }
      ],
      bands: [],
      fills: []
    };
  }

  // 3. Enhanced Bitcoin Boiling Point Indicator (overlay=false)
  function calculateBoilingPoint(candles, params = {}) {
    if (!candles || candles.length === 0) return { success: true, overlay: false, plots: [], hlines: [], shapes: [] };
    const minAccDays = params.minAccumulationDays || 240;
    const closes = getCloses(candles);
    const volumes = getVolumes(candles);
    const n = candles.length;

    const ema14 = ema(closes, 14);
    const priceTrend = new Array(n).fill(0);
    for (let i = 0; i < n; i++) {
      priceTrend[i] = (ema14[i] && ema14[i] > 0) ? ((closes[i] - ema14[i]) / ema14[i]) * 100 : 0;
    }

    const volMom = rsi(volumes, 14);
    const volChg = new Array(n).fill(0);
    for (let i = 0; i < n; i++) {
      volChg[i] = (i >= 20 && volumes[i - 20] > 0) ? ((volumes[i] - volumes[i - 20]) / volumes[i - 20]) * 100 : 0;
    }

    let accDays = 0;
    const boilingPoint = new Array(n).fill(0);
    const accWeight = 30, volWeight = 25, priceWeight = 25, marketWeight = 20;
    const btcDom = params.btcDominance || 55.0;

    const barDays = (n >= 2 && candles[1].time && candles[0].time)
      ? Math.max(1 / 24, Math.abs(candles[1].time - candles[0].time) / 86400)
      : 1;

    for (let i = 0; i < n; i++) {
      const vm = volMom[i] !== null ? volMom[i] : 50;
      const pt = priceTrend[i];
      if (vm > 50 && pt > 0) {
        accDays = Math.min(accDays + barDays, minAccDays);
      } else {
        accDays = Math.max(accDays - barDays * 0.5, 0);
      }

      const accComp = Math.max(0, Math.min(accWeight, (accDays / minAccDays) * accWeight));
      const volNorm = Math.max(0, Math.min(1, (volChg[i] + 50) / 100));
      const volComp = Math.max(0, Math.min(volWeight, (((vm / 100) + volNorm) / 2) * volWeight));
      const ptNorm = Math.max(0, Math.min(1, (pt + 20) / 40));
      const priceComp = Math.max(0, Math.min(priceWeight, ptNorm * priceWeight));
      const marketComp = Math.max(0, Math.min(marketWeight, (btcDom / 100) * marketWeight));

      const tot = accComp + volComp + priceComp + marketComp;
      boilingPoint[i] = Math.min(100, Math.max(0, tot));
    }

    const smaBp = sma(boilingPoint, 50);
    const stdDev = stdev(boilingPoint, 50);
    const lowerBound = new Array(n).fill(30);
    const upperBound = new Array(n).fill(70);
    const longSignals = new Array(n).fill(false);
    const shortSignals = new Array(n).fill(false);

    for (let i = 0; i < n; i++) {
      if (smaBp[i] !== null && stdDev[i] !== null) {
        lowerBound[i] = Math.max(20, smaBp[i] - stdDev[i]);
        upperBound[i] = Math.min(80, smaBp[i] + stdDev[i]);
      }
    }

    const crossOverLower = crossover(boilingPoint, lowerBound);
    const crossUnderUpper = crossunder(boilingPoint, upperBound);
    for (let i = 1; i < n; i++) {
      if (crossOverLower[i] && priceTrend[i] > 0) longSignals[i] = true;
      if (crossUnderUpper[i] && priceTrend[i] < 0) shortSignals[i] = true;
    }

    return {
      success: true,
      overlay: false,
      plots: [
        { name: 'Boiling Point', color: '#2563eb', width: 2, series: boilingPoint },
        { name: 'Lower Bound', color: '#64748b', width: 1, series: lowerBound },
        { name: 'Upper Bound', color: '#64748b', width: 1, series: upperBound }
      ],
      hlines: [
        { value: 80, color: 'rgba(239, 68, 68, 0.7)', dashed: true, label: 'სახიფათო ზონა (80)' },
        { value: 60, color: 'rgba(234, 179, 8, 0.7)', dashed: true, label: 'დუღილის ზონა (60)' },
        { value: 40, color: 'rgba(16, 185, 129, 0.7)', dashed: true, label: 'აკუმულაციის ზონა (40)' }
      ],
      fills: [
        { from: 80, to: 60, color: 'rgba(239, 68, 68, 0.10)' },
        { from: 60, to: 40, color: 'rgba(234, 179, 8, 0.10)' },
        { from: 40, to: 0, color: 'rgba(16, 185, 129, 0.10)' }
      ],
      shapes: [
        { conditions: longSignals, location: 'belowbar', color: '#10b981', shape: 'triangleup', text: 'BUY' },
        { conditions: shortSignals, location: 'abovebar', color: '#ef4444', shape: 'triangledown', text: 'SELL' }
      ],
      bands: []
    };
  }

  // 4. BTC Confluence Indicator (overlay=false)
  function calculateBtcConfluence(candles, params = {}) {
    if (!candles || candles.length === 0) return { success: true, overlay: false, plots: [], hlines: [], shapes: [] };
    const closes = getCloses(candles);
    const n = candles.length;

    const rsiVals = rsi(closes, params.rsiLength || 14);
    const macdData = macd(closes, params.macdFast || 12, params.macdSlow || 26, params.macdSignal || 9);
    const macdNorm = new Array(n).fill(50);
    for (let i = 0; i < n; i++) {
      if (macdData.macd[i] !== null && macdData.signal[i] !== null && closes[i] > 0) {
        const diff = macdData.macd[i] - macdData.signal[i];
        const scaled = (diff / (closes[i] * 0.03)) * 50;
        macdNorm[i] = Math.max(0, Math.min(100, 50 + scaled));
      }
    }

    const stochK = stochastic(candles, params.stochLength || 14, params.stochK || 3, params.stochD || 3).k;
    const stochRsiData = stochRsi(closes, params.stochRsiLength || 14, 14, 3, 3).k;
    const dmiData = adx(candles, params.dmiLength || 14);
    const dmiNorm = new Array(n).fill(50);
    for (let i = 0; i < n; i++) {
      if (dmiData.plusDI[i] !== null && dmiData.minusDI[i] !== null) {
        dmiNorm[i] = Math.max(0, Math.min(100, (dmiData.plusDI[i] - dmiData.minusDI[i] + 100) / 2));
      }
    }

    // Unbiased KDJ J line: J = 3*K - 2*D clamped to [0, 100]
    const kdjK = sma(stochK, params.kdjLength || 9);
    const kdjD = sma(kdjK, params.kdjKPeriod || 3);
    const kdjNorm = new Array(n).fill(50);
    for (let i = 0; i < n; i++) {
      if (kdjK[i] !== null && kdjD[i] !== null) {
        const j = 3 * kdjK[i] - 2 * kdjD[i];
        kdjNorm[i] = Math.max(0, Math.min(100, j));
      }
    }

    const adVals = accdist(candles);
    const adMin = lowest(adVals, 14);
    const adMax = highest(adVals, 14);
    const adNorm = new Array(n).fill(50);
    for (let i = 0; i < n; i++) {
      if (adMax[i] !== null && adMin[i] !== null && adMax[i] !== adMin[i]) {
        adNorm[i] = Math.max(0, Math.min(100, ((adVals[i] - adMin[i]) / (adMax[i] - adMin[i])) * 100));
      }
    }

    const wRsi = 0.15, wMacd = 0.15, wStoch = 0.15, wStochRsi = 0.15, wDmi = 0.15, wKdj = 0.15, wAd = 0.10;
    const combined = new Array(n).fill(50);
    for (let i = 0; i < n; i++) {
      const r = rsiVals[i] !== null ? rsiVals[i] : 50;
      const m = macdNorm[i] !== null ? macdNorm[i] : 50;
      const s = stochK[i] !== null ? stochK[i] : 50;
      const sr = stochRsiData[i] !== null ? stochRsiData[i] : 50;
      const d = dmiNorm[i] !== null ? dmiNorm[i] : 50;
      const k = kdjNorm[i] !== null ? kdjNorm[i] : 50;
      const a = adNorm[i] !== null ? adNorm[i] : 50;

      const raw = r * wRsi + m * wMacd + s * wStoch + sr * wStochRsi + d * wDmi + k * wKdj + a * wAd;
      combined[i] = Math.max(0, Math.min(100, 50 + (raw - 50) * 1.35));
    }

    const signalLine = ema(combined, 5);
    const osLevel = params.osLevel !== undefined ? params.osLevel : 25;
    const obLevel = params.obLevel !== undefined ? params.obLevel : 75;

    const longSignals = new Array(n).fill(false);
    const shortSignals = new Array(n).fill(false);
    const crossSigLong = crossover(combined, signalLine);
    const crossOsLong = crossover(combined, osLevel);
    const crossSigShort = crossunder(combined, signalLine);
    const crossObShort = crossunder(combined, obLevel);

    for (let i = 1; i < n; i++) {
      if ((crossSigLong[i] && combined[i] <= osLevel + 10) || crossOsLong[i]) {
        longSignals[i] = true;
      }
      if ((crossSigShort[i] && combined[i] >= obLevel - 10) || crossObShort[i]) {
        shortSignals[i] = true;
      }
    }

    return {
      success: true,
      overlay: false,
      plots: [
        { name: 'Combined Confluence', color: '#2563eb', width: 2, series: combined }
      ],
      hlines: [
        { value: obLevel, color: '#ef4444', dashed: true, label: `Overbought (${obLevel})` },
        { value: osLevel, color: '#10b981', dashed: true, label: `Oversold (${osLevel})` }
      ],
      shapes: [
        { conditions: longSignals, location: 'belowbar', color: '#10b981', shape: 'triangleup', text: 'LONG' },
        { conditions: shortSignals, location: 'abovebar', color: '#ef4444', shape: 'triangledown', text: 'SHORT' }
      ],
      bands: [],
      fills: [
        { from: obLevel, to: osLevel, color: 'rgba(37, 99, 235, 0.05)' }
      ]
    };
  }

  // 5. BTC Confluence Indicator with Pi Cycle 2 (overlay=false)
  function calculateBtcConfluencePi(candles, params = {}) {
    if (!candles || candles.length === 0) return { success: true, overlay: false, plots: [], hlines: [], shapes: [] };
    const confRes = calculateBtcConfluence(candles, params);
    const baseValue = confRes.plots[0].series;
    const closes = getCloses(candles);
    const n = candles.length;

    const tfMult = (n >= 2 && candles[1].time && candles[0].time)
      ? Math.max(0.04, Math.abs(candles[1].time - candles[0].time) / 86400)
      : (params.useWeeklyData !== false ? 7 : 1);
    const ma350Len = Math.max(2, Math.round(350 / tfMult));
    const ma111Len = Math.max(2, Math.round(111 / tfMult));

    const ma350 = sma(closes, ma350Len);
    const ma111 = sma(closes, ma111Len);
    const ma350x2 = ma350.map(v => v !== null ? v * 2 : null);
    const ma350Bottom = ma350.map(v => v !== null ? v * 0.75 : null);

    const piNormalized = new Array(n).fill(50);
    const combined = new Array(n).fill(50);
    const positionSize = new Array(n).fill(100);

    const piTopSignal = crossover(ma111, ma350x2);
    const piBottomSignal = crossunder(ma111, ma350Bottom);

    for (let i = 0; i < n; i++) {
      if (ma111[i] !== null && ma350x2[i] !== null && ma350x2[i] > 0) {
        const piRatio = ma111[i] / ma350x2[i];
        const piNorm = Math.max(0, Math.min(100, piRatio * 100));
        piNormalized[i] = piNorm;

        const bv = baseValue[i] !== null ? baseValue[i] : 50;
        const comb = bv * 0.75 + piNorm * 0.25;
        combined[i] = Math.max(0, Math.min(100, comb));

        const riskScore = Math.max(comb, piNorm);
        positionSize[i] = piTopSignal[i] ? 15 : Math.max(15, Math.min(100, Math.round(100 - Math.max(0, riskScore - 65) * 2.2)));
      } else {
        combined[i] = baseValue[i] !== null ? baseValue[i] : 50;
      }
    }

    const obLevel = params.obLevel !== undefined ? params.obLevel : 80;
    const osLevel = params.osLevel !== undefined ? params.osLevel : 20;
    const crossOverOS = crossover(combined, osLevel);
    const crossUnderOB = crossunder(combined, obLevel);
    const longSignals = new Array(n).fill(false);
    const shortSignals = new Array(n).fill(false);

    for (let i = 0; i < n; i++) {
      longSignals[i] = (crossOverOS[i] || piBottomSignal[i]) && !piTopSignal[i];
      shortSignals[i] = crossUnderOB[i] || piTopSignal[i];
    }

    return {
      success: true,
      overlay: false,
      plots: [
        { name: 'Combined Confluence', color: '#2563eb', width: 2, series: combined },
        { name: 'Pi Cycle Line', color: '#a855f7', width: 1.2, series: piNormalized },
        { name: 'Position Size %', color: '#eab308', width: 1, series: positionSize }
      ],
      hlines: [
        { value: obLevel, color: '#ef4444', dashed: true, label: `Overbought (${obLevel})` },
        { value: 50, color: 'rgba(100, 116, 139, 0.4)', dashed: true, label: 'Neutral (50)' },
        { value: osLevel, color: '#10b981', dashed: true, label: `Oversold (${osLevel})` }
      ],
      shapes: [
        { conditions: piTopSignal, location: 'abovebar', color: '#ef4444', shape: 'triangledown', text: 'PI TOP' },
        { conditions: piBottomSignal, location: 'belowbar', color: '#10b981', shape: 'triangleup', text: 'PI BOTTOM' },
        { conditions: longSignals, location: 'belowbar', color: '#10b981', shape: 'triangleup', text: 'LONG' },
        { conditions: shortSignals, location: 'abovebar', color: '#ef4444', shape: 'triangledown', text: 'SHORT' }
      ],
      bands: [],
      fills: []
    };
  }

  // 6. Global Liquidity Index for Crypto (overlay=false)
  function calculateGlobalLiquidity(candles, params = {}) {
    if (!candles || candles.length === 0) return { success: true, overlay: false, plots: [], hlines: [], shapes: [] };
    const smaLen = params.smaLength || 14;
    const rocLen = params.rocLength || 14;
    const n = candles.length;
    const closes = getCloses(candles);
    const adjLiq = new Array(n).fill(null);

    for (let i = 0; i < n; i++) {
      const t = candles[i].time || (1500000000 + i * 86400);
      const yearProg = (t - 1514764800) / (365.25 * 86400);
      const cbLiq = 20.0 + 10.0 * Math.sin((yearProg / 4.0) * 2 * Math.PI - 1.2) + yearProg * 1.8;
      const c = closes[i] || 1;
      const refScale = closes[Math.max(0, i - 90)] || c;
      const relPrice = Math.max(0.4, Math.min(2.5, c / refScale));
      adjLiq[i] = cbLiq * relPrice;
    }

    const rocVal = roc(adjLiq, rocLen);
    const smaRoc = sma(rocVal, smaLen);

    const liqHigh = highest(adjLiq, 90);
    const liqLow = lowest(adjLiq, 90);
    const normLiq = new Array(n).fill(50);
    for (let i = 0; i < n; i++) {
      if (liqHigh[i] !== null && liqLow[i] !== null && liqHigh[i] !== liqLow[i]) {
        normLiq[i] = Math.max(0, Math.min(100, ((adjLiq[i] - liqLow[i]) / (liqHigh[i] - liqLow[i])) * 100));
      }
    }

    const oscHigh = highest(smaRoc, 90);
    const oscLow = lowest(smaRoc, 90);
    const osc = new Array(n).fill(50);
    for (let i = 0; i < n; i++) {
      if (smaRoc[i] !== null && oscHigh[i] !== null && oscLow[i] !== null && oscHigh[i] !== oscLow[i]) {
        osc[i] = Math.max(0, Math.min(100, ((smaRoc[i] - oscLow[i]) / (oscHigh[i] - oscLow[i])) * 100));
      }
    }

    const longSignals = crossover(osc, 25);
    const shortSignals = crossunder(osc, 75);

    return {
      success: true,
      overlay: false,
      isSyntheticProxy: true,
      sourceTag: 'SYNTHETIC_PROXY',
      plots: [
        { name: 'Global Liquidity Index', color: '#eab308', width: 2, series: normLiq },
        { name: 'Liquidity Oscillator', color: '#4169e1', width: 1.5, series: osc }
      ],
      hlines: [
        { value: 80, color: 'rgba(239, 68, 68, 0.6)', dashed: true, label: 'Overbought (80)' },
        { value: 50, color: 'rgba(100, 116, 139, 0.4)', dashed: true, label: 'Neutral (50)' },
        { value: 20, color: 'rgba(16, 185, 129, 0.6)', dashed: true, label: 'Oversold (20)' }
      ],
      fills: [
        { from: 80, to: 20, color: 'rgba(100, 116, 139, 0.08)' }
      ],
      shapes: [
        { conditions: longSignals, location: 'belowbar', color: '#10b981', shape: 'triangleup', text: 'LIQ EXPANSION' },
        { conditions: shortSignals, location: 'abovebar', color: '#ef4444', shape: 'triangledown', text: 'LIQ CONTRACTION' }
      ],
      bands: []
    };
  }

  // 7. Global M2 Money Supply (USD) with 10 SMA (overlay=false)
  function calculateGlobalM2(candles, params = {}) {
    if (!candles || candles.length === 0) return { success: true, overlay: false, plots: [], hlines: [], shapes: [] };
    const n = candles.length;
    const m2Scaled = new Array(n).fill(null);

    for (let i = 0; i < n; i++) {
      const t = candles[i].time || (1500000000 + i * 86400);
      const years = (t - 1483228800) / (365.25 * 86400);
      let baseM2 = 75.0 + years * 3.5;
      if (years >= 3.0 && years <= 4.5) {
        baseM2 += 12.0 * Math.sin(((years - 3.0) / 1.5) * (Math.PI / 2));
      } else if (years > 4.5 && years <= 6.5) {
        const qtYears = years - 4.5;
        baseM2 += 12.0 - qtYears * 3.0;
      } else if (years > 6.5) {
        const expYears = years - 6.5;
        baseM2 += 6.0 + expYears * 4.2;
      }
      m2Scaled[i] = Math.round(baseM2 * 100) / 100;
    }

    const smaLen = params.smaLength || 10;
    const sma10 = sma(m2Scaled, smaLen);

    const bullCross = crossover(m2Scaled, sma10);
    const bearCross = crossunder(m2Scaled, sma10);

    return {
      success: true,
      overlay: false,
      isSyntheticProxy: true,
      sourceTag: 'SYNTHETIC_PROXY',
      plots: [
        { name: 'Global M2 (Trillions USD)', color: '#2563eb', width: 2, series: m2Scaled },
        { name: `${smaLen} SMA`, color: '#f97316', width: 2, series: sma10 }
      ],
      hlines: [
        { value: 100, color: 'rgba(100, 116, 139, 0.6)', dashed: true, label: '100T USD Baseline' }
      ],
      shapes: [
        { conditions: bullCross, location: 'belowbar', color: '#10b981', shape: 'triangleup', text: 'M2 EXPANSION' },
        { conditions: bearCross, location: 'abovebar', color: '#ef4444', shape: 'triangledown', text: 'M2 CONTRACTION' }
      ],
      bands: [],
      fills: []
    };
  }

  // 8. Undervalued-Overvalued Indicator (overlay=false)
  function calculateUVOV(candles, params = {}) {
    if (!candles || candles.length === 0) return { success: true, overlay: false, plots: [], hlines: [], shapes: [] };
    const len = params.length || 20;
    const ob = params.overBought !== undefined ? params.overBought : 70;
    const os = params.overSold !== undefined ? params.overSold : 30;

    const closes = getCloses(candles);
    const ma = sma(closes, len);
    const stdevVals = stdev(closes, len);
    const n = candles.length;
    const uvov = new Array(n).fill(50);

    for (let i = 0; i < n; i++) {
      if (ma[i] !== null && ma[i] > 0) {
        const sd = (stdevVals[i] !== null && stdevVals[i] > 0) ? stdevVals[i] : (ma[i] * 0.03);
        const z = (closes[i] - ma[i]) / (2 * sd);
        uvov[i] = Math.max(0, Math.min(100, 50 + z * 50));
      }
    }

    const longSignals = crossover(uvov, os);
    const shortSignals = crossunder(uvov, ob);

    return {
      success: true,
      overlay: false,
      plots: [
        { name: 'UV-OV', color: '#2563eb', width: 2, series: uvov }
      ],
      hlines: [
        { value: ob, color: '#ef4444', dashed: true, label: `Overbought (${ob})` },
        { value: 50, color: '#64748b', dashed: true, label: 'Fair Value (50)' },
        { value: os, color: '#10b981', dashed: true, label: `Oversold (${os})` }
      ],
      fills: [
        { from: 100, to: ob, color: 'rgba(239, 68, 68, 0.12)' },
        { from: os, to: 0, color: 'rgba(16, 185, 129, 0.12)' }
      ],
      shapes: [
        { conditions: longSignals, location: 'belowbar', color: '#10b981', shape: 'triangleup', text: 'BUY (UV)' },
        { conditions: shortSignals, location: 'abovebar', color: '#ef4444', shape: 'triangledown', text: 'SELL (OV)' }
      ],
      bands: []
    };
  }

  // 9. Bitcoin Halving Cycle Profit (overlay=true)
  function calculateHalvingProfit(candles, params = {}) {
    if (!candles || candles.length === 0) return { success: true, overlay: true, plots: [], lines: [], labels: [], bands: [] };
    const n = candles.length;
    const halvings = [
      { year: 2012, month: 11, day: 28, time: 1354060800, title: '1st Halving ⛏' },
      { year: 2016, month: 7, day: 9, time: 1468022400, title: '2nd Halving ⛏⛏' },
      { year: 2020, month: 5, day: 11, time: 1589155200, title: '3rd Halving ⛏⛏⛏' },
      { year: 2024, month: 4, day: 19, time: 1713565200, title: '4th Halving ⛏⛏⛏⛏' },
      { year: 2028, month: 4, day: 17, time: 1839542400, title: '5th Halving ⛏⛏⛏⛏⛏' }
    ];

    const lines = [];
    const labels = [];
    const bands = [];
    const daySecs = 86400;

    const barIntervalSecs = (n >= 2 && candles[1].time && candles[0].time)
      ? Math.abs(candles[1].time - candles[0].time)
      : daySecs;
    const matchTol = Math.max(daySecs * 14, barIntervalSecs * 0.9);

    const profitStartWeeks = params.profitStartWeeks || 40;
    const profitEndWeeks = params.profitEndWeeks || 80;
    const dcaWeeks = params.dcaWeeks || 135;

    for (const h of halvings) {
      let closestIdx = -1;
      let minDiff = Infinity;
      for (let i = 0; i < n; i++) {
        const diff = Math.abs(candles[i].time - h.time);
        if (diff < minDiff && diff <= matchTol) {
          minDiff = diff;
          closestIdx = i;
        }
      }

      if (closestIdx !== -1) {
        // Halving Vertical Milestone Line
        lines.push({
          barIndex: closestIdx,
          time: candles[closestIdx].time,
          color: '#f97316',
          width: 2.5,
          style: 'dashed'
        });
        labels.push({
          barIndex: closestIdx,
          time: candles[closestIdx].time,
          price: candles[closestIdx].high,
          text: `⛏ ${h.title}\n${h.month}/${h.day}/${h.year}`,
          color: '#f97316',
          location: 'abovebar'
        });
      }

      // Milestones (drawn whenever they fall inside chart range, even if halving preceded candles[0])
      const profitStartTime = h.time + profitStartWeeks * 7 * daySecs;
      const profitEndTime = h.time + profitEndWeeks * 7 * daySecs;
      const dcaStartTime = h.time + dcaWeeks * 7 * daySecs;

      let pStartIdx = -1, pEndIdx = -1, dcaIdx = -1;
      let minDiffStart = Infinity, minDiffEnd = Infinity, minDiffDca = Infinity;

      for (let i = 0; i < n; i++) {
        const dStart = Math.abs(candles[i].time - profitStartTime);
        const dEnd = Math.abs(candles[i].time - profitEndTime);
        const dDca = Math.abs(candles[i].time - dcaStartTime);

        if (dStart < minDiffStart && dStart <= matchTol) { minDiffStart = dStart; pStartIdx = i; }
        if (dEnd < minDiffEnd && dEnd <= matchTol) { minDiffEnd = dEnd; pEndIdx = i; }
        if (dDca < minDiffDca && dDca <= matchTol) { minDiffDca = dDca; dcaIdx = i; }
      }

      if (pStartIdx !== -1) {
        lines.push({
          barIndex: pStartIdx,
          time: candles[pStartIdx].time,
          color: '#10b981',
          width: 2,
          style: 'dotted'
        });
        labels.push({
          barIndex: pStartIdx,
          time: candles[pStartIdx].time,
          price: candles[pStartIdx].high,
          text: `Profit START 🟢\n(${profitStartWeeks}w post-halving)`,
          color: '#10b981',
          location: 'abovebar'
        });
      }

      if (pEndIdx !== -1) {
        lines.push({
          barIndex: pEndIdx,
          time: candles[pEndIdx].time,
          color: '#ef4444',
          width: 2,
          style: 'dotted'
        });
        labels.push({
          barIndex: pEndIdx,
          time: candles[pEndIdx].time,
          price: candles[pEndIdx].high,
          text: `Profit END 🔴\n(${profitEndWeeks}w post-halving)`,
          color: '#ef4444',
          location: 'abovebar'
        });
      }

      if (dcaIdx !== -1) {
        labels.push({
          barIndex: dcaIdx,
          time: candles[dcaIdx].time,
          price: candles[dcaIdx].low,
          text: `→ DCA 🟡\n(${dcaWeeks}w post-halving)`,
          color: '#eab308',
          location: 'belowbar'
        });
      }
    }

    // Shaded profit taking zone between profitStartWeeks and profitEndWeeks + DCA zone
    const upperProfit = new Array(n).fill(null);
    const lowerProfit = new Array(n).fill(null);
    const upperDca = new Array(n).fill(null);
    const lowerDca = new Array(n).fill(null);

    const pStartSec = profitStartWeeks * 7 * daySecs;
    const pEndSec = profitEndWeeks * 7 * daySecs;
    const dcaStartSec = (dcaWeeks - 15) * 7 * daySecs;
    const dcaEndSec = (dcaWeeks + 15) * 7 * daySecs;

    for (let i = 0; i < n; i++) {
      const t = candles[i].time;
      let inProfit = false;
      let inDca = false;
      for (const h of halvings) {
        if (t >= h.time + pStartSec && t <= h.time + pEndSec) {
          inProfit = true;
          break;
        }
        if (t >= h.time + dcaStartSec && t <= h.time + dcaEndSec) {
          inDca = true;
          break;
        }
      }
      if (inProfit) {
        upperProfit[i] = candles[i].high * 1.02;
        lowerProfit[i] = candles[i].low * 0.98;
      }
      if (inDca) {
        upperDca[i] = candles[i].high * 1.02;
        lowerDca[i] = candles[i].low * 0.98;
      }
    }

    bands.push({
      name: 'Halving Profit Zone',
      upper: upperProfit,
      lower: lowerProfit,
      color: '#10b981',
      fill: 'rgba(16, 185, 129, 0.12)'
    });
    bands.push({
      name: 'DCA Accumulation Zone',
      upper: upperDca,
      lower: lowerDca,
      color: '#eab308',
      fill: 'rgba(234, 179, 8, 0.10)'
    });

    return {
      success: true,
      overlay: true,
      plots: [],
      lines,
      labels,
      bands,
      hlines: [],
      shapes: []
    };
  }

  // 10. Bloodbath & Tattoo Sentiment Index (overlay=false with optional main-chart projections)
  function calculateSentimentExtreme(candles, params = {}, futuresMetrics = null) {
    if (!candles || candles.length === 0) {
      return {
        success: true,
        overlay: false,
        showOnMainChart: true,
        bloodLevel: 15,
        tattooLevel: 85,
        inBloodbath: [],
        inTattoo: [],
        bloodBuy: [],
        tattooSell: [],
        buySignals: [],
        sellSignals: [],
        plots: [],
        hlines: [],
        fills: [],
        shapes: [],
        bands: []
      };
    }

    const effParams = params || {};
    const effFutures = futuresMetrics || effParams.futuresMetrics || null;
    const length = Number(effParams.length) || 20;
    const rsiLen = Number(effParams.rsiLength) || 14;
    const bloodLevel = Number(effParams.bloodLevel !== undefined ? effParams.bloodLevel : 15);
    const tattooLevel = Number(effParams.tattooLevel !== undefined ? effParams.tattooLevel : 85);
    const wickConfirm = effParams.wickConfirm !== false;
    const showOnMainChart = effParams.showOnMainChart !== false;
    const useDerivatives = effParams.useDerivatives !== false;

    const n = candles.length;
    const closes = getCloses(candles);
    const opens = getOpens(candles);
    const highs = getHighs(candles);
    const lows = getLows(candles);
    const volumes = getVolumes(candles);

    // --- Pillar 1: Price Sigma Stretch (SMA20 Z-score + EMA50 ATR distance) ---
    const ma20 = sma(closes, length);
    const sd20 = stdev(closes, length);
    const ema50 = ema(closes, Math.max(30, Math.round(length * 2.5)));
    const atr14 = atr(candles, 14);

    // --- Pillar 2: Multi-Momentum & Money Flow Saturation ---
    const rFast = rsi(closes, Math.max(4, Math.round(rsiLen / 2)));
    const rStd = rsi(closes, rsiLen);
    const mfiVals = mfi(candles, rsiLen);
    const wrVals = williamsR(candles, rsiLen);

    // --- Pillar 3: Volume Climax & Volatility Shock Amplifier ---
    const volSma = sma(volumes, length);
    const atrSma = sma(atr14, Math.max(20, Math.round(length * 2)));

    // --- Pillar 5 (Optional): Funding rate modifier ---
    let fundingSeries = null;
    if (useDerivatives && effFutures && Array.isArray(effFutures.funding) && effFutures.funding.length > 0) {
      const frRes = calculateFundingRate(candles, effFutures.funding);
      fundingSeries = frRes.rates;
    } else if (useDerivatives && Array.isArray(effParams.fundingRates) && effParams.fundingRates.length === n) {
      fundingSeries = effParams.fundingRates;
    }

    // Sentiment index arrays
    const sentiment = new Array(n).fill(50);
    const inBloodbath = new Array(n).fill(false);
    const inTattoo = new Array(n).fill(false);
    const bloodBuy = new Array(n).fill(false);
    const tattooSell = new Array(n).fill(false);
    const dcaBuyDots = new Array(n).fill(false);
    const trimSellDots = new Array(n).fill(false);

    let curStreak = 0;
    let lastBuyBar = -999;
    let lastSellBar = -999;

    for (let i = 0; i < n; i++) {
      // 1. Price stretch score (0..100)
      const c = closes[i];
      let zShort = 0;
      if (sd20[i] !== null && sd20[i] > 0 && ma20[i] !== null) {
        zShort = (c - ma20[i]) / sd20[i];
      }
      let zMed = zShort;
      if (ema50[i] !== null && atr14[i] !== null && atr14[i] > 0) {
        zMed = (c - ema50[i]) / (atr14[i] * 2.5);
      }
      const zComb = 0.6 * zShort + 0.4 * zMed;
      const stretchScore = Math.max(0, Math.min(100, 50 + (zComb / 3.0) * 50));

      // 2. Momentum saturation score (0..100)
      const rf = rFast[i] !== null ? rFast[i] : 50;
      const rs = rStd[i] !== null ? rStd[i] : 50;
      const mf = mfiVals[i] !== null ? mfiVals[i] : 50;
      const wr = wrVals[i] !== null ? wrVals[i] + 100 : 50;
      const momScore = Math.max(0, Math.min(100, 0.30 * rf + 0.30 * rs + 0.25 * mf + 0.15 * wr));

      // 3. Volume and volatility shock factor
      const rvol = (volSma[i] !== null && volSma[i] > 0 && volumes[i] !== null) ? (volumes[i] / volSma[i]) : 1.0;
      const ratr = (atrSma[i] !== null && atrSma[i] > 0 && atr14[i] !== null) ? (atr14[i] / atrSma[i]) : 1.0;
      const shock = Math.max(-0.5, Math.min(2.5, (rvol - 1.0) * 0.55 + (ratr - 1.0) * 0.45));

      // 4. Streak & Velocity score (0..100)
      if (i > 0) {
        if (closes[i] > closes[i - 1]) curStreak = Math.min(8, Math.max(1, curStreak + 1));
        else if (closes[i] < closes[i - 1]) curStreak = Math.max(-8, Math.min(-1, curStreak - 1));
        else curStreak = 0;
      }
      const pastIdx5 = Math.max(0, i - 5);
      const velAtr = (atr14[i] !== null && atr14[i] > 0) ? (closes[i] - closes[pastIdx5]) / (atr14[i] * 2.5) : 0;
      const vel = Math.max(-2.5, Math.min(2.5, velAtr));
      const streakScore = Math.max(0, Math.min(100, 50 + curStreak * 3.5 + vel * 18));

      // 5. Derivatives Shift (-8..+8)
      let derivShift = 0;
      if (fundingSeries && fundingSeries[i] !== undefined) {
        const fr = fundingSeries[i];
        if (fr < -0.0001) {
          derivShift = Math.max(-7.0, (fr / 0.0005) * 4.0); // Extreme short panic pushes index lower
        } else if (fr > 0.0003) {
          derivShift = Math.min(7.0, (fr / 0.0010) * 4.0); // Extreme long greed pushes index higher
        }
      }

      // Base aggregation
      const baseRaw = 0.35 * stretchScore + 0.35 * momScore + 0.30 * streakScore;
      const dev = baseRaw - 50;
      const ampMult = 1.0 + Math.max(0, shock) * 0.25;
      let raw = 50 + (dev * ampMult) + derivShift;

      // Tail-gate Confluence Filter:
      // Require multi-pillar stretch before breaching sub-16 or above-84
      if (raw < 22 && (stretchScore > 32 || momScore > 32)) {
        raw = Math.max(16, raw);
      }
      if (raw > 78 && (stretchScore < 68 || momScore < 68)) {
        raw = Math.min(84, raw);
      }

      const clampedVal = Math.max(0, Math.min(100, Math.round(raw * 10) / 10));
      sentiment[i] = clampedVal;
      inBloodbath[i] = clampedVal <= bloodLevel;
      inTattoo[i] = clampedVal >= tattooLevel;
    }

    // Smoothed signal pulse (EMA 5)
    const signalLine = ema(sentiment, 5);

    // Microstructure confirmation & sniper triggers
    for (let i = 0; i < n; i++) {
      const sVal = sentiment[i];
      const barH = highs[i], barL = lows[i], barO = opens[i], barC = closes[i];
      const barRange = Math.max(barH - barL, (barC || 1) * 0.0001);

      const lowerWick = Math.min(barO, barC) - barL;
      const lowerWickRatio = lowerWick / barRange;
      const upperWick = barH - Math.max(barO, barC);
      const upperWickRatio = upperWick / barRange;

      const bullWickConfirm = lowerWickRatio >= 0.30 && barC >= (barL + 0.35 * barRange);
      const bearWickConfirm = upperWickRatio >= 0.30 && barC <= (barH - 0.35 * barRange);

      const bullHook = i >= 1 && (sentiment[i - 1] <= bloodLevel || sVal <= bloodLevel) && (sVal > sentiment[i - 1] + 1.0) && barC >= barO;
      const bearHook = i >= 1 && (sentiment[i - 1] >= tattooLevel || sVal >= tattooLevel) && (sVal < sentiment[i - 1] - 1.0) && barC <= barO;

      const canBuy = (i - lastBuyBar) >= 4;
      const canSell = (i - lastSellBar) >= 4;

      if (wickConfirm) {
        if (canBuy && ((inBloodbath[i] && bullWickConfirm) || bullHook)) {
          bloodBuy[i] = true;
          lastBuyBar = i;
        }
        if (canSell && ((inTattoo[i] && bearWickConfirm) || bearHook)) {
          tattooSell[i] = true;
          lastSellBar = i;
        }
      } else {
        if (canBuy && i >= 1 && sVal <= bloodLevel && sentiment[i - 1] > bloodLevel) {
          bloodBuy[i] = true;
          lastBuyBar = i;
        }
        if (canSell && i >= 1 && sVal >= tattooLevel && sentiment[i - 1] < tattooLevel) {
          tattooSell[i] = true;
          lastSellBar = i;
        }
      }

      if (inBloodbath[i] && !bloodBuy[i] && sVal <= Math.max(3, bloodLevel - 3)) {
        dcaBuyDots[i] = true;
      }
      if (inTattoo[i] && !tattooSell[i] && sVal >= Math.min(97, tattooLevel + 3)) {
        trimSellDots[i] = true;
      }
    }

    return {
      success: true,
      overlay: false,
      showOnMainChart,
      bloodLevel,
      tattooLevel,
      sentiment,
      signalLine,
      inBloodbath,
      inTattoo,
      bloodBuy,
      tattooSell,
      signals: {
        bloodBuy,
        tattooSell,
        dcaBuyDots,
        trimSellDots
      },
      buySignals: bloodBuy,
      sellSignals: tattooSell,
      plots: [
        { name: 'Sentiment Index', color: '#ec4899', width: 2.2, series: sentiment },
        { name: 'Signal Pulse', color: '#38bdf8', width: 1.3, series: signalLine }
      ],
      hlines: [
        { value: tattooLevel, color: '#ef4444', dashed: true, label: `💀 Tattoo (${tattooLevel})` },
        { value: 70, color: 'rgba(249, 115, 22, 0.5)', dashed: true, label: 'Greed (70)' },
        { value: 50, color: 'rgba(100, 116, 139, 0.4)', dashed: true, label: 'Neutral (50)' },
        { value: 30, color: 'rgba(16, 185, 129, 0.5)', dashed: true, label: 'Fear (30)' },
        { value: bloodLevel, color: '#10b981', dashed: true, label: `🩸 Bloodbath (${bloodLevel})` }
      ],
      fills: [
        { from: 100, to: tattooLevel, color: 'rgba(239, 68, 68, 0.18)' },
        { from: tattooLevel, to: 70, color: 'rgba(249, 115, 22, 0.07)' },
        { from: 30, to: bloodLevel, color: 'rgba(16, 185, 129, 0.07)' },
        { from: bloodLevel, to: 0, color: 'rgba(16, 185, 129, 0.18)' }
      ],
      shapes: [
        { conditions: bloodBuy, location: 'belowbar', color: '#10b981', shape: 'triangleup', text: '🩸 BLOOD BUY' },
        { conditions: tattooSell, location: 'abovebar', color: '#ef4444', shape: 'triangledown', text: '💀 TATTOO SELL' },
        { conditions: dcaBuyDots, location: 'belowbar', color: '#34d399', shape: 'circle', text: 'DCA' },
        { conditions: trimSellDots, location: 'abovebar', color: '#f87171', shape: 'circle', text: 'TRIM' }
      ],
      bands: []
    };
  }

  // --- 10. Crypto Derivatives Financial Metrics ---

  function isCryptoLikeSymbol(symbol) {
    const raw = String(symbol || '').trim();
    if (!raw) return true;
    const up = raw.toUpperCase();
    if (up.startsWith('POLY:') || up.startsWith('PM:') || up.startsWith('KALSHI:') || up.startsWith('KL:') || up.startsWith('DEX:')) return false;
    if (up.includes('.') || up.startsWith('^') || up.includes('=')) return false;
    if (/^[A-Z0-9]{2,12}-(USD|USDT|USDC|EUR|GBP|BTC|ETH)$/.test(up)) return true;
    if (/(USDT|USDC|BUSD|FDUSD|TUSD|USDE|PERP)$/.test(up) && up.length >= 6) return true;
    if (/(BTC|ETH|SOL|BNB)$/.test(up) && up.length >= 6 && !/^(NYSE|NASDAQ|AMEX)/.test(up)) return true;
    return false;
  }

  function calculateFundingRate(candles, fundingPoints = [], opts = {}) {
    if (!candles || candles.length === 0) return { rates: [], currentRate: null, unavailable: false, isEstimated: false };
    const sym = opts && typeof opts === 'object' ? opts.symbol : '';
    if (sym && !isCryptoLikeSymbol(sym)) {
      return {
        rates: new Array(candles.length).fill(null),
        currentRate: null,
        unavailable: true,
        reason: 'CRYPTO_ONLY',
        isEstimated: false
      };
    }
    const n = candles.length;
    const rates = new Array(n).fill(0.0001);
    let isEstimated = false;

    if (Array.isArray(fundingPoints) && fundingPoints.length > 0) {
      let fIdx = 0;
      for (let i = 0; i < n; i++) {
        const cTime = candles[i].time;
        while (fIdx < fundingPoints.length - 1 && fundingPoints[fIdx + 1].time <= cTime) {
          fIdx++;
        }
        if (fundingPoints[fIdx] && cTime >= fundingPoints[fIdx].time) {
          const parsed = typeof fundingPoints[fIdx].rate === 'number'
            ? fundingPoints[fIdx].rate
            : parseFloat(fundingPoints[fIdx].rate);
          rates[i] = Number.isFinite(parsed) ? parsed : 0.0001;
        }
      }
    } else {
      isEstimated = true;
      // Deterministic synthetic funding rate (mean 0.01%, 8h cycle oscillations)
      for (let i = 0; i < n; i++) {
        rates[i] = 0.0001 + 0.00015 * Math.sin(i / 6.0);
      }
    }

    return {
      rates,
      currentRate: rates[n - 1] ?? 0.0001,
      unavailable: false,
      isEstimated
    };
  }

  function calculateOpenInterest(candles, oiPoints = [], opts = {}) {
    if (!candles || candles.length === 0) return { values: [], usdValues: [], currentOI: null, currentUsd: null, unavailable: false, isEstimated: false };
    const sym = opts && typeof opts === 'object' ? opts.symbol : '';
    if (sym && !isCryptoLikeSymbol(sym)) {
      return {
        values: new Array(candles.length).fill(null),
        usdValues: new Array(candles.length).fill(null),
        currentOI: null,
        currentUsd: null,
        unavailable: true,
        reason: 'CRYPTO_ONLY',
        isEstimated: false
      };
    }
    const n = candles.length;
    const values = new Array(n).fill(0);
    const usdValues = new Array(n).fill(0);
    let isEstimated = false;

    if (Array.isArray(oiPoints) && oiPoints.length > 0) {
      let oIdx = 0;
      for (let i = 0; i < n; i++) {
        const cTime = candles[i].time;
        while (oIdx < oiPoints.length - 1 && oiPoints[oIdx + 1].time <= cTime) {
          oIdx++;
        }
        if (oiPoints[oIdx] && cTime >= oiPoints[oIdx].time) {
          const parsedOi = typeof oiPoints[oIdx].oi === 'number' ? oiPoints[oIdx].oi : parseFloat(oiPoints[oIdx].oi);
          const oiVal = Number.isFinite(parsedOi) ? parsedOi : 0;
          const parsedUsd = typeof oiPoints[oIdx].oiValue === 'number' ? oiPoints[oIdx].oiValue : parseFloat(oiPoints[oIdx].oiValue);
          const usdVal = Number.isFinite(parsedUsd) ? parsedUsd : (oiVal * candles[i].close);
          values[i] = oiVal;
          usdValues[i] = usdVal;
        }
      }
    } else {
      isEstimated = true;
      const base = 25000;
      for (let i = 0; i < n; i++) {
        const oiVal = base * (1.0 + 0.15 * Math.sin(i / 8.0) + 0.05 * Math.cos(i / 3.0));
        values[i] = oiVal;
        usdValues[i] = oiVal * candles[i].close;
      }
    }

    return {
      values,
      usdValues,
      currentOI: values[n - 1] ?? 0,
      currentUsd: usdValues[n - 1] ?? 0,
      unavailable: false,
      isEstimated
    };
  }

  function calculateLongShortRatio(candles, lsPoints = [], opts = {}) {
    if (!candles || candles.length === 0) return { ratios: [], longPcts: [], shortPcts: [], currentRatio: null, unavailable: false, isEstimated: false };
    const sym = opts && typeof opts === 'object' ? opts.symbol : '';
    if (sym && !isCryptoLikeSymbol(sym)) {
      return {
        ratios: new Array(candles.length).fill(null),
        longPcts: new Array(candles.length).fill(null),
        shortPcts: new Array(candles.length).fill(null),
        currentRatio: null,
        unavailable: true,
        reason: 'CRYPTO_ONLY',
        isEstimated: false
      };
    }
    const n = candles.length;
    const ratios = new Array(n).fill(1.0);
    const longPcts = new Array(n).fill(0.5);
    const shortPcts = new Array(n).fill(0.5);
    let isEstimated = false;

    if (Array.isArray(lsPoints) && lsPoints.length > 0) {
      let lIdx = 0;
      for (let i = 0; i < n; i++) {
        const cTime = candles[i].time;
        while (lIdx < lsPoints.length - 1 && lsPoints[lIdx + 1].time <= cTime) {
          lIdx++;
        }
        if (lsPoints[lIdx] && cTime >= lsPoints[lIdx].time) {
          const rRaw = typeof lsPoints[lIdx].ratio === 'number' ? lsPoints[lIdx].ratio : parseFloat(lsPoints[lIdx].ratio);
          const lpRaw = typeof lsPoints[lIdx].longPct === 'number' ? lsPoints[lIdx].longPct : parseFloat(lsPoints[lIdx].longPct);
          const spRaw = typeof lsPoints[lIdx].shortPct === 'number' ? lsPoints[lIdx].shortPct : parseFloat(lsPoints[lIdx].shortPct);
          ratios[i] = Number.isFinite(rRaw) ? rRaw : 1.0;
          longPcts[i] = Number.isFinite(lpRaw) ? lpRaw : 0.5;
          shortPcts[i] = Number.isFinite(spRaw) ? spRaw : 0.5;
        }
      }
    } else {
      isEstimated = true;
      for (let i = 0; i < n; i++) {
        const r = 1.20 + 0.25 * Math.sin(i / 10.0);
        const lp = r / (r + 1.0);
        ratios[i] = r;
        longPcts[i] = lp;
        shortPcts[i] = 1.0 - lp;
      }
    }

    return {
      ratios,
      longPcts,
      shortPcts,
      currentRatio: ratios[n - 1] ?? 1.0,
      unavailable: false,
      isEstimated
    };
  }

  /**
   * Hybrid Coinglass-style Liquidity & Liquidation Map Engine.
   * Combines:
   * 1. Causal leveraged liquidation pools (10x/25x/50x/100x) derived from Binance Futures
   *    Open Interest, Long/Short ratio, Funding Rate & Volume, with automatic sweep clearing
   *    when price trades through a level.
   * 2. Live Spot + Futures Orderbook depth & whale walls.
   * 3. Liquidity Void ("Empty Space") detection below/above current price.
   */
  function calculateLiquidityHeatmap(candles, params = {}, futuresMetrics = null, orderbook = null) {
    const emptyRes = {
      success: false,
      overlay: true,
      bins: [],
      magnets: [],
      voidBelow: null,
      voidAbove: null,
      matrix: [],
      startIdx: 0,
      summary: null
    };
    if (!candles || candles.length < 5) return emptyRes;

    const n = candles.length;
    const displayMode = (params.displayMode || 'smart').toLowerCase() === 'heatmap' ? 'heatmap' : 'smart';
    const maxLevels = Math.max(1, Math.min(10, parseInt(params.maxLevels, 10) || 4));
    const leverageTier = (params.leverageTier || 'all').toLowerCase();
    const showVoids = params.showVoids !== undefined ? Boolean(params.showVoids) : true;
    const showHud = params.showHud !== undefined ? Boolean(params.showHud) : true;
    const lookbackBars = Math.max(20, Math.min(500, parseInt(params.lookbackBars, 10) || 180));
    const numBins = Math.max(40, Math.min(120, parseInt(params.bins, 10) || 80));

    const startIdx = Math.max(0, n - lookbackBars);
    const curPrice = candles[n - 1].close;
    if (!isFinite(curPrice) || curPrice <= 0) return emptyRes;

    // 1. Determine price grid bounds (wide enough for 10x/25x/50x/100x pools + nearby walls)
    let rawMin = Infinity;
    let rawMax = -Infinity;
    let volSum = 0;
    let quoteVolSum = 0;
    for (let i = startIdx; i < n; i++) {
      const c = candles[i];
      if (!c) continue;
      if (c.low < rawMin) rawMin = c.low;
      if (c.high > rawMax) rawMax = c.high;
      volSum += Math.max(0, c.volume || 0);
      quoteVolSum += Math.max(0, (c.volume || 0) * (c.close || 0));
    }
    if (!isFinite(rawMin) || !isFinite(rawMax) || rawMax <= rawMin) {
      rawMin = curPrice * 0.9;
      rawMax = curPrice * 1.1;
    }

    const span = rawMax - rawMin;
    const padLow = Math.max(span * 0.14, curPrice * 0.08);
    const padHigh = Math.max(span * 0.14, curPrice * 0.08);
    const gridMin = Math.max(curPrice * 0.0001, rawMin - padLow);
    const gridMax = rawMax + padHigh;
    const binSize = (gridMax - gridMin) / numBins;
    if (binSize <= 0) return emptyRes;

    const avgVol = volSum / Math.max(1, n - startIdx);
    const avgQuoteVol = quoteVolSum / Math.max(1, n - startIdx);

    const priceToBin = (p) => {
      if (p < gridMin || p > gridMax) return -1;
      const idx = Math.floor((p - gridMin) / binSize);
      return idx >= numBins ? numBins - 1 : (idx < 0 ? 0 : idx);
    };

    // 2. Select leverage tiers & realistic distribution weights
    const ALL_TIERS = [
      { lev: 100, dist: 0.0092, weight: 0.22 },
      { lev: 50,  dist: 0.0185, weight: 0.34 },
      { lev: 25,  dist: 0.0375, weight: 0.28 },
      { lev: 10,  dist: 0.0940, weight: 0.16 }
    ];
    let activeTiers = ALL_TIERS;
    if (leverageTier === 'high') {
      activeTiers = ALL_TIERS.filter(t => t.lev >= 50);
    } else if (leverageTier === 'medium') {
      activeTiers = ALL_TIERS.filter(t => t.lev <= 25);
    }
    const weightSum = activeTiers.reduce((a, t) => a + t.weight, 0) || 1;
    const tiers = activeTiers.map(t => ({ ...t, weight: t.weight / weightSum }));

    // 3. Align Binance Futures Open Interest, Long/Short Ratio & Funding Rate
    const hasRealFutures = Boolean(
      futuresMetrics &&
      futuresMetrics.source === 'BINANCE_FUTURES' &&
      Array.isArray(futuresMetrics.openInterest) &&
      futuresMetrics.openInterest.length > 0
    );
    const oiList = Array.isArray(futuresMetrics?.openInterest) ? futuresMetrics.openInterest : [];
    const lsList = Array.isArray(futuresMetrics?.longShortRatio) ? futuresMetrics.longShortRatio : [];
    const frList = Array.isArray(futuresMetrics?.funding) ? futuresMetrics.funding : [];

    // Estimate USD scale factor so volume-estimated older bars match real OI magnitude
    const latestRealOi = oiList.length > 0 ? Number(oiList[oiList.length - 1].oiValue || 0) : 0;
    const volToOiScale = (latestRealOi > 0 && avgQuoteVol > 0)
      ? Math.min(2.0, Math.max(0.02, (latestRealOi * 0.0045) / avgQuoteVol))
      : 0.14;

    const longLiqUsd = new Float64Array(numBins);
    const shortLiqUsd = new Float64Array(numBins);
    const longLevAccum = Array.from({ length: numBins }, () => ({ 10: 0, 25: 0, 50: 0, 100: 0 }));
    const shortLevAccum = Array.from({ length: numBins }, () => ({ 10: 0, 25: 0, 50: 0, 100: 0 }));
    const matrix = [];

    let oiPtr = 0;
    let lsPtr = 0;
    let frPtr = 0;
    let prevOiVal = null;

    const minOiTime = oiList.length > 0 ? oiList[0].time : Infinity;

    for (let i = startIdx; i < n; i++) {
      const c = candles[i];
      if (!c) {
        matrix.push(new Float64Array(numBins));
        continue;
      }
      const cTime = c.time || 0;

      while (oiPtr + 1 < oiList.length && oiList[oiPtr + 1].time <= cTime) oiPtr++;
      while (lsPtr + 1 < lsList.length && lsList[lsPtr + 1].time <= cTime) lsPtr++;
      while (frPtr + 1 < frList.length && frList[frPtr + 1].time <= cTime) frPtr++;

      // A. Causal Sweep: clear existing liquidation pools touched by bar i's [low, high]
      for (let b = 0; b < numBins; b++) {
        const bLow = gridMin + b * binSize;
        const bHigh = bLow + binSize;
        const bMid = (bLow + bHigh) * 0.5;

        if (longLiqUsd[b] > 0) {
          if (c.low <= bLow) {
            longLiqUsd[b] = 0;
            longLevAccum[b][10] *= 0.1;
            longLevAccum[b][25] *= 0.1;
            longLevAccum[b][50] *= 0.1;
            longLevAccum[b][100] *= 0.1;
          } else if (c.low <= bMid) {
            longLiqUsd[b] *= 0.25;
          } else if (i - startIdx > 80) {
            longLiqUsd[b] *= 0.995;
          }
        }

        if (shortLiqUsd[b] > 0) {
          if (c.high >= bHigh) {
            shortLiqUsd[b] = 0;
            shortLevAccum[b][10] *= 0.1;
            shortLevAccum[b][25] *= 0.1;
            shortLevAccum[b][50] *= 0.1;
            shortLevAccum[b][100] *= 0.1;
          } else if (c.high >= bMid) {
            shortLiqUsd[b] *= 0.25;
          } else if (i - startIdx > 80) {
            shortLiqUsd[b] *= 0.995;
          }
        }
      }

      // B. Compute new leveraged positions opened at bar i
      const quoteVol = Math.max(0, (c.volume || 0) * c.close);
      const relVol = avgVol > 0 ? Math.min(2.6, Math.max(0.35, (c.volume || 0) / avgVol)) : 1.0;

      // Causal local swing high/low check using bar i-2, i-1, i (no i+1 lookahead)
      const prev2 = i >= 2 ? candles[i - 2] : null;
      const prev1 = i >= 1 ? candles[i - 1] : null;
      const isSwingPivot = Boolean(
        prev2 && prev1 &&
        ((prev1.high >= prev2.high && prev1.high >= c.high) || (prev1.low <= prev2.low && prev1.low <= c.low))
      );
      const pivotBoost = isSwingPivot ? 1.45 : 1.0;

      let barBudgetUsd = quoteVol * volToOiScale * pivotBoost;
      if (hasRealFutures && cTime >= minOiTime && oiList[oiPtr]) {
        const curOiVal = Number(oiList[oiPtr].oiValue || 0);
        if (curOiVal > 0) {
          const oiDelta = prevOiVal !== null ? Math.max(0, curOiVal - prevOiVal) : 0;
          barBudgetUsd = (curOiVal * 0.0042 * relVol + oiDelta * 0.5) * pivotBoost;
          prevOiVal = curOiVal;
        }
      }

      // Directional Long vs Short share
      let longShare = 0.5;
      if (lsList.length > 0 && lsList[lsPtr] && cTime >= lsList[0].time) {
        const lp = Number(lsList[lsPtr].longPct);
        if (isFinite(lp) && lp > 0.05 && lp < 0.95) longShare = lp;
      }
      if (c.close >= c.open) longShare += 0.05;
      else longShare -= 0.05;

      if (frList.length > 0 && frList[frPtr] && cTime >= frList[0].time) {
        const fr = Number(frList[frPtr].rate || 0);
        if (fr > 0.00015) longShare += 0.04;
        else if (fr < -0.00015) longShare -= 0.04;
      }
      longShare = Math.min(0.74, Math.max(0.26, longShare));
      const shortShare = 1.0 - longShare;

      const longEntry = (c.low + c.close) * 0.5;
      const shortEntry = (c.high + c.close) * 0.5;

      for (const t of tiers) {
        const pLong = longEntry * (1 - t.dist);
        if (pLong < c.low) {
          const bL = priceToBin(pLong);
          if (bL >= 0) {
            const addUsd = barBudgetUsd * longShare * t.weight;
            longLiqUsd[bL] += addUsd;
            longLevAccum[bL][t.lev] += addUsd;
          }
        }

        const pShort = shortEntry * (1 + t.dist);
        if (pShort > c.high) {
          const bS = priceToBin(pShort);
          if (bS >= 0) {
            const addUsd = barBudgetUsd * shortShare * t.weight;
            shortLiqUsd[bS] += addUsd;
            shortLevAccum[bS][t.lev] += addUsd;
          }
        }
      }

      const col = new Float64Array(numBins);
      for (let b = 0; b < numBins; b++) {
        col[b] = longLiqUsd[b] + shortLiqUsd[b];
      }
      matrix.push(col);
    }

    // 4. Merge Live Orderbook Depth (Spot + Futures Walls) into active bins
    const obUsd = new Float64Array(numBins);
    const hasLiveOb = Boolean(
      orderbook &&
      orderbook.source &&
      orderbook.source !== 'SYNTHETIC' &&
      ((Array.isArray(orderbook.bids) && orderbook.bids.length > 0) ||
       (Array.isArray(orderbook.asks) && orderbook.asks.length > 0))
    );

    if (orderbook) {
      const addOrderLevels = (levels, weight = 1.0) => {
        if (!Array.isArray(levels)) return;
        for (const lv of levels) {
          const p = Array.isArray(lv) ? Number(lv[0]) : Number(lv.price);
          const q = Array.isArray(lv) ? Number(lv[1]) : Number(lv.qty);
          const usd = (lv && !Array.isArray(lv) && lv.usd !== undefined)
            ? Number(lv.usd)
            : (p * q);
          if (!isFinite(p) || !isFinite(usd) || usd <= 0) continue;
          const b = priceToBin(p);
          if (b >= 0) {
            obUsd[b] += usd * weight;
          }
        }
      };

      addOrderLevels(orderbook.bids, 1.0);
      addOrderLevels(orderbook.asks, 1.0);
      if (orderbook.futuresWalls) {
        addOrderLevels(orderbook.futuresWalls.bidWalls, 1.0);
        addOrderLevels(orderbook.futuresWalls.askWalls, 1.0);
      }
    }

    // 5. Build final bin profiles
    const bins = [];
    let maxBinUsd = 0;
    let matrixMaxUsd = 0;

    for (let b = 0; b < numBins; b++) {
      const low = gridMin + b * binSize;
      const high = low + binSize;
      const mid = (low + high) * 0.5;
      // Only keep active pools on the appropriate side of current price
      const longActive = mid < curPrice ? longLiqUsd[b] : 0;
      const shortActive = mid > curPrice ? shortLiqUsd[b] : 0;
      const liqUsd = longActive + shortActive;
      const totalUsd = liqUsd + obUsd[b];

      if (totalUsd > maxBinUsd) maxBinUsd = totalUsd;

      let dominantLev = 'OB';
      if (liqUsd >= obUsd[b] * 0.5) {
        const sideAccum = longActive >= shortActive ? longLevAccum[b] : shortLevAccum[b];
        let bestLev = 50;
        let bestVal = -1;
        for (const levKey of [100, 50, 25, 10]) {
          if (sideAccum[levKey] > bestVal) {
            bestVal = sideAccum[levKey];
            bestLev = levKey;
          }
        }
        dominantLev = bestVal > 0 ? `${bestLev}x` : 'OB';
      }

      bins.push({
        index: b,
        low,
        high,
        mid,
        longLiqUsd: longActive,
        shortLiqUsd: shortActive,
        liqUsd,
        obUsd: obUsd[b],
        totalUsd,
        dominantLev,
        intensity: 0
      });
    }

    if (maxBinUsd > 0) {
      for (const bin of bins) {
        bin.intensity = bin.totalUsd / maxBinUsd;
      }
    }

    if (matrix.length > 0) {
      const lastCol = matrix[matrix.length - 1];
      for (let b = 0; b < numBins; b++) {
        lastCol[b] += obUsd[b];
      }
      for (let cIdx = 0; cIdx < matrix.length; cIdx++) {
        const col = matrix[cIdx];
        for (let b = 0; b < numBins; b++) {
          if (col[b] > matrixMaxUsd) matrixMaxUsd = col[b];
        }
      }
    }

    // 6. Cluster Top Magnet Zones Above & Below current price
    const extractMagnets = (side) => {
      const isAbove = side === 'ABOVE';
      const candidates = [];
      for (let b = 0; b < numBins; b++) {
        const bin = bins[b];
        if (isAbove ? bin.mid <= curPrice : bin.mid >= curPrice) continue;
        if (bin.totalUsd <= 0) continue;

        const prevUsd = b > 0 ? bins[b - 1].totalUsd : 0;
        const nextUsd = b + 1 < numBins ? bins[b + 1].totalUsd : 0;
        const smoothed = prevUsd * 0.22 + bin.totalUsd * 0.56 + nextUsd * 0.22;
        if (smoothed < maxBinUsd * 0.14) continue;

        candidates.push({ b, smoothed, bin });
      }

      candidates.sort((a, b) => b.smoothed - a.smoothed);

      const picked = [];
      for (const cand of candidates) {
        if (picked.length >= maxLevels) break;
        const tooClose = picked.some(p => Math.abs(p.binIndex - cand.b) < 3);
        if (tooClose) continue;

        // Aggregate 3-bin cluster USD around the peak
        const b0 = Math.max(0, cand.b - 1);
        const b1 = Math.min(numBins - 1, cand.b + 1);
        let clusterUsd = 0;
        let clusterLiq = 0;
        let clusterOb = 0;
        for (let k = b0; k <= b1; k++) {
          if (isAbove ? bins[k].mid > curPrice : bins[k].mid < curPrice) {
            clusterUsd += bins[k].totalUsd;
            clusterLiq += bins[k].liqUsd;
            clusterOb += bins[k].obUsd;
          }
        }
        const distPct = ((cand.bin.mid - curPrice) / curPrice) * 100;
        picked.push({
          binIndex: cand.b,
          price: cand.bin.mid,
          low: bins[b0].low,
          high: bins[b1].high,
          usd: clusterUsd,
          liqUsd: clusterLiq,
          obUsd: clusterOb,
          side,
          dominantLev: cand.bin.dominantLev,
          distPct,
          strength: maxBinUsd > 0 ? Math.min(1, cand.bin.totalUsd / maxBinUsd) : 0
        });
      }
      return picked;
    };

    const magnetsAbove = extractMagnets('ABOVE');
    const magnetsBelow = extractMagnets('BELOW');
    const magnets = [...magnetsAbove, ...magnetsBelow];

    // 7. Detect Liquidity Voids ("Empty Space") immediately above/below current price
    const curBin = priceToBin(curPrice);
    const strongThreshold = Math.max(maxBinUsd * 0.24, 1);

    const detectVoid = (direction) => {
      if (curBin < 0 || maxBinUsd <= 0) return null;
      const step = direction === 'BELOW' ? -1 : 1;
      let targetBin = -1;
      for (let b = curBin + step; b >= 0 && b < numBins; b += step) {
        if (bins[b].totalUsd >= strongThreshold) {
          targetBin = b;
          break;
        }
      }
      if (targetBin < 0) return null;

      const gapBins = Math.abs(targetBin - curBin) - 1;
      if (gapBins < 3) return null;

      let sumRatio = 0;
      const startB = Math.min(curBin, targetBin) + 1;
      const endB = Math.max(curBin, targetBin) - 1;
      for (let b = startB; b <= endB; b++) {
        sumRatio += bins[b].intensity;
      }
      const avgRatio = sumRatio / gapBins;
      const targetPrice = direction === 'BELOW' ? bins[targetBin].high : bins[targetBin].low;
      const gapPct = Math.abs((targetPrice - curPrice) / curPrice) * 100;

      if (gapPct < 1.0 || avgRatio >= 0.18) return null;

      return {
        direction,
        fromPrice: curPrice,
        toPrice: targetPrice,
        gapPct,
        avgDensityRatio: avgRatio,
        severity: avgRatio < 0.08 ? 'HIGH' : 'MODERATE',
        nextMagnetUsd: bins[targetBin].totalUsd
      };
    };

    const voidBelow = showVoids ? detectVoid('BELOW') : null;
    const voidAbove = showVoids ? detectVoid('ABOVE') : null;

    // 8. Build Summary for HUD & Legend
    let totalAboveUsd = 0;
    let totalBelowUsd = 0;
    for (const bin of bins) {
      if (bin.mid > curPrice) totalAboveUsd += bin.totalUsd;
      else if (bin.mid < curPrice) totalBelowUsd += bin.totalUsd;
    }

    const nearestAbove = magnetsAbove.length > 0
      ? magnetsAbove.reduce((best, m) => (m.price < best.price ? m : best), magnetsAbove[0])
      : null;
    const nearestBelow = magnetsBelow.length > 0
      ? magnetsBelow.reduce((best, m) => (m.price > best.price ? m : best), magnetsBelow[0])
      : null;
    const strongestAbove = magnetsAbove[0] || null;
    const strongestBelow = magnetsBelow[0] || null;

    let magnetBias = 'BALANCED';
    if (totalAboveUsd > totalBelowUsd * 1.15) magnetBias = 'UP';
    else if (totalBelowUsd > totalAboveUsd * 1.15) magnetBias = 'DOWN';

    let dataQuality = 'ESTIMATED';
    if (hasRealFutures && hasLiveOb) dataQuality = 'LIVE_HYBRID';
    else if (hasRealFutures) dataQuality = 'FUTURES_LIVE';
    else if (hasLiveOb) dataQuality = 'ORDERBOOK_LIVE';

    return {
      success: true,
      overlay: true,
      params: { displayMode, maxLevels, leverageTier, showVoids, showHud, lookbackBars, numBins },
      curPrice,
      gridMin,
      gridMax,
      binSize,
      maxBinUsd,
      matrixMaxUsd: Math.max(matrixMaxUsd, maxBinUsd),
      startIdx,
      bins,
      matrix,
      magnets,
      magnetsAbove,
      magnetsBelow,
      voidBelow,
      voidAbove,
      summary: {
        curPrice,
        nearestAbove,
        nearestBelow,
        strongestAbove,
        strongestBelow,
        totalAboveUsd,
        totalBelowUsd,
        magnetBias,
        voidBelow,
        voidAbove,
        dataQuality
      }
    };
  }

  // --- 11. Multi-Timeframe (MTF) Indicators Engine ---

  function getTfSeconds(tf) {
    const raw = String(tf || '').trim();
    if (raw === '1M' || raw.toLowerCase() === '1mo' || raw.toLowerCase() === '1month') return 2592000;
    if (raw === '3M') return 7776000;
    if (raw === '6M') return 15552000;
    if (raw === '1Y' || raw.toLowerCase() === '1y') return 31536000;
    const s = raw.toLowerCase();
    if (s === '1m') return 60;
    if (s === '3m') return 180;
    if (s === '5m') return 300;
    if (s === '15m') return 900;
    if (s === '30m') return 1800;
    if (s === '45m') return 2700;
    if (s === '1h') return 3600;
    if (s === '2h') return 7200;
    if (s === '3h') return 10800;
    if (s === '4h') return 14400;
    if (s === '6h') return 21600;
    if (s === '12h') return 43200;
    if (s === '1d') return 86400;
    if (s === '3d') return 259200;
    if (s === '5d') return 432000;
    if (s === '1w') return 604800;
    if (s === '2w') return 1209600;
    return 3600;
  }

  function _getBucketStartTime(barTimeSec, higherTF) {
    const raw = String(higherTF || '').trim();
    const low = raw.toLowerCase();
    const t = Number(barTimeSec);
    if (raw === '1M' || low === '1mo' || low === '1month') {
      const dt = new Date(t * 1000);
      return Math.floor(Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth(), 1) / 1000);
    }
    if (raw === '3M') {
      const dt = new Date(t * 1000);
      const qm = Math.floor(dt.getUTCMonth() / 3) * 3;
      return Math.floor(Date.UTC(dt.getUTCFullYear(), qm, 1) / 1000);
    }
    if (raw === '6M') {
      const dt = new Date(t * 1000);
      const hm = Math.floor(dt.getUTCMonth() / 6) * 6;
      return Math.floor(Date.UTC(dt.getUTCFullYear(), hm, 1) / 1000);
    }
    if (raw === '1Y' || low === '1y') {
      const dt = new Date(t * 1000);
      return Math.floor(Date.UTC(dt.getUTCFullYear(), 0, 1) / 1000);
    }
    if (raw === '1W' || low === '1w' || low === 'w') {
      // Monday 00:00 UTC (epoch t=0 is Thursday 1970-01-01, so t=345600 is Mon 1970-01-05)
      return Math.floor((t + 259200) / 604800) * 604800 - 259200;
    }
    const sec = Math.max(60, getTfSeconds(higherTF));
    return Math.floor(t / sec) * sec;
  }

  function buildCausalHtfCandles(candles, higherTF) {
    if (!Array.isArray(candles) || candles.length === 0) return [];
    const htfCandles = [];
    let cur = null;
    for (let i = 0; i < candles.length; i++) {
      const c = candles[i];
      const bucket = _getBucketStartTime(c.time, higherTF);
      if (!cur || cur.time !== bucket) {
        if (cur) htfCandles.push(cur);
        cur = {
          time: bucket,
          open: c.open,
          high: c.high,
          low: c.low,
          close: c.close,
          volume: c.volume || 0
        };
      } else {
        if (c.high > cur.high) cur.high = c.high;
        if (c.low < cur.low) cur.low = c.low;
        cur.close = c.close;
        cur.volume += (c.volume || 0);
      }
    }
    if (cur) htfCandles.push(cur);
    return htfCandles;
  }

  function _getBarEndTime(barTimeSec, higherTF) {
    const raw = String(higherTF || '').trim();
    const low = raw.toLowerCase();
    const t = Number(barTimeSec);
    if (raw === '1M' || low === '1mo' || low === '1month') {
      const dt = new Date(t * 1000);
      return Math.floor(Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + 1, 1) / 1000);
    }
    if (raw === '3M') {
      const dt = new Date(t * 1000);
      const qm = Math.floor(dt.getUTCMonth() / 3) * 3;
      return Math.floor(Date.UTC(dt.getUTCFullYear(), qm + 3, 1) / 1000);
    }
    if (raw === '6M') {
      const dt = new Date(t * 1000);
      const hm = Math.floor(dt.getUTCMonth() / 6) * 6;
      return Math.floor(Date.UTC(dt.getUTCFullYear(), hm + 6, 1) / 1000);
    }
    if (raw === '1Y' || low === '1y') {
      const dt = new Date(t * 1000);
      return Math.floor(Date.UTC(dt.getUTCFullYear() + 1, 0, 1) / 1000);
    }
    return t + getTfSeconds(higherTF);
  }

  function alignHtfSeries(chartCandles, htfCandles, htfSeries, higherTF) {
    if (!chartCandles || !chartCandles.length || !htfCandles || !htfCandles.length || !htfSeries || !htfSeries.length) {
      return new Array(chartCandles ? chartCandles.length : 0).fill(null);
    }
    const res = new Array(chartCandles.length).fill(null);
    let k = -1;
    for (let j = 0; j < chartCandles.length; j++) {
      const t = chartCandles[j].time;
      while (k + 1 < htfCandles.length && _getBarEndTime(htfCandles[k + 1].time, higherTF) <= t) {
        k++;
      }
      res[j] = (k >= 0 && k < htfSeries.length) ? htfSeries[k] : null;
    }
    return res;
  }

  function calculateMtfEma(chartCandles, htfCandles, period = 50, higherTF = '1h') {
    if (!chartCandles || !chartCandles.length || !htfCandles || !htfCandles.length) return null;
    const htfCloses = getCloses(htfCandles);
    const htfEma = ema(htfCloses, period);
    return alignHtfSeries(chartCandles, htfCandles, htfEma, higherTF);
  }

  function calculateMtfRsi(chartCandles, htfCandles, period = 14, higherTF = '1h') {
    if (!chartCandles || !chartCandles.length || !htfCandles || !htfCandles.length) return null;
    const htfCloses = getCloses(htfCandles);
    const htfRsiVals = rsi(htfCloses, period);
    return alignHtfSeries(chartCandles, htfCandles, htfRsiVals, higherTF);
  }

  /**
   * Computes the adaptive Apex Cycle overlay indicator.
   * Automatically switches between Daily+ trend-following (EMA 16/50 + Euphoria ATR Chandelier)
   * and Intraday/4H momentum-following (HMA 34 + MACD + ADX + Macro EMA).
   */
  function calculateApexCycle(candles, params = {}) {
    const n = candles ? candles.length : 0;
    if (n < 5) {
      return {
        success: false,
        overlay: true,
        mode: '1D+',
        isDailyOrHigher: true,
        isSwing4h: false,
        fastEma: [], slowEma: [], macroEma: [], hmaLine: [],
        trailStop: [], position: [], euphoriaActive: [], adx: [],
        buySignals: [], sellSignals: [], closeSignals: [],
        plots: [], shapes: []
      };
    }

    const toSec = (t) => (t > 1e11 ? t / 1000 : t);
    const diffs = [];
    const sampleLim = Math.min(n, 25);
    for (let k = 1; k < sampleLim; k++) {
      const d = Math.round(Math.abs(toSec(candles[k].time) - toSec(candles[k - 1].time)));
      if (d > 0) diffs.push(d);
    }
    diffs.sort((a, b) => a - b);
    const dt = diffs.length > 0 ? Math.max(60, diffs[Math.floor(diffs.length / 2)]) : 86400;
    const isDailyOrHigher = dt >= 86400;
    const isSwing4h = dt >= 14400 && dt < 86400;
    const mode = isDailyOrHigher ? '1D+' : (isSwing4h ? '4H' : 'INTRADAY');

    const formatTfLabel = (sec) => {
      if (sec >= 28000000) return '1Y';
      if (sec >= 13000000) return '6M';
      if (sec >= 6900000) return '3M';
      if (sec >= 2419200) return '1M';
      if (sec >= 604800) return `${Math.round(sec / 604800)}W`;
      if (sec >= 86400) return `${Math.round(sec / 86400)}D`;
      if (sec >= 3600) return `${Math.round(sec / 3600)}H`;
      return `${Math.max(1, Math.round(sec / 60))}m`;
    };
    const tfLabel = (typeof params.interval === 'string' && params.interval.trim())
      ? params.interval.trim()
      : formatTfLabel(dt);

    const rawFastLen = Math.max(2, Number(params.fastLen) || 16);
    const rawSlowLen = Math.max(3, Number(params.slowLen) || 50);
    const useCompactDailyLens = (dt >= 2419200 && n < 70) || n <= rawSlowLen;
    const fastLen = useCompactDailyLens ? Math.min(rawFastLen, Math.max(3, Math.floor(n * 0.12))) : rawFastLen;
    const slowLen = useCompactDailyLens ? Math.min(rawSlowLen, Math.max(6, Math.floor(n * 0.28))) : rawSlowLen;
    const rawMacroLen = Math.max(10, Number(params.macroLen) || (isDailyOrHigher ? 120 : (isSwing4h ? 200 : 100)));
    const macroLen = (useCompactDailyLens || !params.macroLen) ? Math.min(rawMacroLen, Math.max(12, Math.floor(n * 0.45))) : rawMacroLen;
    const auxLen = useCompactDailyLens ? Math.max(6, Math.min(14, Math.floor(n * 0.2))) : 14;
    const adxMin = params.adxMin !== undefined && params.adxMin !== null ? Number(params.adxMin) : (isDailyOrHigher ? 15 : 18);
    const longTrail = params.longTrail !== undefined && params.longTrail !== null ? Number(params.longTrail) : 4.5;
    const euphoriaTrail = params.euphoriaTrail !== undefined && params.euphoriaTrail !== null ? Number(params.euphoriaTrail) : 5.5;
    const euphoriaRsi = params.euphoriaRsi !== undefined && params.euphoriaRsi !== null ? Number(params.euphoriaRsi) : 75;
    const shortTrail = params.shortTrail !== undefined && params.shortTrail !== null ? Number(params.shortTrail) : 2.8;
    const hmaLen = Math.max(4, Number(params.hmaLen) || 34);
    const atrMult = params.atrMult !== undefined && params.atrMult !== null ? Number(params.atrMult) : (isSwing4h ? 2.5 : 3.5);
    const allowShort = params.allowShort !== undefined ? Boolean(params.allowShort) : (isDailyOrHigher || isSwing4h);
    const showEmas = params.showEmas !== undefined ? Boolean(params.showEmas) : true;

    const opens = getOpens(candles);
    const highs = getHighs(candles);
    const lows = getLows(candles);
    const closes = getCloses(candles);

    const atrArr = atr(candles, auxLen);
    const dmiRes = adx(candles, auxLen);
    const adxArr = dmiRes.adx;
    const pdi = dmiRes.plusDI;
    const mdi = dmiRes.minusDI;
    const macroEma = ema(closes, macroLen);

    const trailStop = new Array(n).fill(null);
    const position = new Array(n).fill(0);
    const euphoriaActive = new Array(n).fill(false);
    const buySignals = new Array(n).fill(false);
    const sellSignals = new Array(n).fill(false);
    const closeSignals = new Array(n).fill(false);

    let fastEma = null;
    let slowEma = null;
    let hmaLine = null;

    const clampLongStop = (refPx, rawDist) => {
      const maxPct = dt >= 2419200 ? 0.42 : 0.90;
      const dist = Math.min(rawDist, Math.max(0, refPx * maxPct));
      return Math.max(1e-8, refPx - dist);
    };

    if (isDailyOrHigher) {
      fastEma = ema(closes, fastLen);
      slowEma = ema(closes, slowLen);
      const r = rsi(closes, auxLen);
      const dailyWarmup = useCompactDailyLens ? Math.max(slowLen, auxLen * 2 - 1) : Math.max(slowLen, 30);
      let pos = 0, trail = 0, pending = 0, peakRsi = 0;

      for (let i = 1; i < n; i++) {
        if (pending === 9) {
          pos = 0;
          trail = 0;
          peakRsi = 0;
        } else if (pending === 1 && pos === 0) {
          pos = 1;
          trail = clampLongStop(opens[i], (atrArr[i] || 0) * longTrail);
          peakRsi = r[i] !== null ? r[i] : 50;
        } else if (pending === -1 && pos === 0) {
          pos = -1;
          trail = opens[i] + (atrArr[i] || 0) * shortTrail;
          peakRsi = r[i] !== null ? r[i] : 50;
        }
        pending = 0;

        if (i < dailyWarmup || fastEma[i] === null || slowEma[i] === null || atrArr[i] === null || adxArr[i] === null || r[i] === null) {
          position[i] = pos;
          continue;
        }

        const a = atrArr[i];
        const macroVal = macroEma[i] !== null ? macroEma[i] : slowEma[i];

        if (pos === 1) {
          if (r[i] > peakRsi) peakRsi = r[i];
          const isEuph = peakRsi >= euphoriaRsi;
          euphoriaActive[i] = isEuph;
          const mult = isEuph ? euphoriaTrail : longTrail;
          trail = Math.max(trail, clampLongStop(highs[i], a * mult));
          position[i] = 1;
          trailStop[i] = trail;
          const crossDn = fastEma[i] < slowEma[i] && fastEma[i - 1] >= slowEma[i - 1];
          if (closes[i] < trail || crossDn) {
            closeSignals[i] = true;
            pending = 9;
          }
        } else if (pos === -1) {
          if (r[i] < peakRsi) peakRsi = r[i];
          const isEuph = peakRsi <= (100 - euphoriaRsi);
          euphoriaActive[i] = isEuph;
          const mult = isEuph ? euphoriaTrail : shortTrail;
          trail = Math.min(trail, lows[i] + a * mult);
          position[i] = -1;
          trailStop[i] = trail;
          const crossUp = fastEma[i] > slowEma[i] && fastEma[i - 1] <= slowEma[i - 1];
          if (closes[i] > trail || crossUp || closes[i] > macroVal) {
            closeSignals[i] = true;
            pending = 9;
          }
        } else {
          position[i] = 0;
          const bullTrend = fastEma[i] > slowEma[i] && closes[i] > slowEma[i] && adxArr[i] >= adxMin && pdi[i] > mdi[i];
          const bearTrend = allowShort && fastEma[i] < slowEma[i] && closes[i] < slowEma[i] && closes[i] < macroVal && adxArr[i] >= (adxMin + 4) && mdi[i] > pdi[i];
          if (bullTrend) {
            buySignals[i] = true;
            pending = 1;
          } else if (bearTrend) {
            sellSignals[i] = true;
            pending = -1;
          }
        }
      }
    } else {
      hmaLine = hma(closes, hmaLen);
      const macdRes = macd(closes, 12, 26, 9);
      let pos = 0, trail = 0, pending = 0;

      for (let i = 2; i < n; i++) {
        if (pending === 9) {
          pos = 0;
          trail = 0;
        } else if (pending === 1 && pos === 0) {
          pos = 1;
          trail = clampLongStop(opens[i], (atrArr[i] || 0) * atrMult);
        } else if (pending === -1 && pos === 0) {
          pos = -1;
          trail = opens[i] + (atrArr[i] || 0) * atrMult;
        }
        pending = 0;

        if (i < macroLen || hmaLine[i] === null || hmaLine[i - 1] === null || hmaLine[i - 2] === null || macroEma[i] === null || macdRes.hist[i] === null || atrArr[i] === null || adxArr[i] === null) {
          position[i] = pos;
          continue;
        }

        const a = atrArr[i];
        const hTurnUp = hmaLine[i] > hmaLine[i - 1] && hmaLine[i - 1] <= hmaLine[i - 2];
        const hTurnDn = hmaLine[i] < hmaLine[i - 1] && hmaLine[i - 1] >= hmaLine[i - 2];

        if (pos === 1) {
          trail = Math.max(trail, clampLongStop(highs[i], a * atrMult));
          position[i] = 1;
          trailStop[i] = trail;
          if (closes[i] < trail || (hmaLine[i] < hmaLine[i - 1] && macdRes.hist[i] < 0)) {
            closeSignals[i] = true;
            pending = 9;
          }
        } else if (pos === -1) {
          trail = Math.min(trail, lows[i] + a * atrMult);
          position[i] = -1;
          trailStop[i] = trail;
          if (closes[i] > trail || (hmaLine[i] > hmaLine[i - 1] && macdRes.hist[i] > 0)) {
            closeSignals[i] = true;
            pending = 9;
          }
        } else {
          position[i] = 0;
          if (hTurnUp && closes[i] > macroEma[i] && macdRes.hist[i] > 0 && adxArr[i] >= adxMin) {
            buySignals[i] = true;
            pending = 1;
          } else if (allowShort && hTurnDn && closes[i] < macroEma[i] && macdRes.hist[i] < 0 && adxArr[i] >= adxMin) {
            sellSignals[i] = true;
            pending = -1;
          }
        }
      }
    }

    const slip = (params.slippagePct !== undefined && params.slippagePct !== null ? Math.max(0, Number(params.slippagePct)) : 0.02) / 100;
    const feePct = params.feePct !== undefined && params.feePct !== null ? Math.max(0, Number(params.feePct)) : 0.06;
    const feeRate = feePct / 100;
    const showStatsHud = params.showStatsHud !== undefined ? Boolean(params.showStatsHud) : true;
    const showTradeLines = params.showTradeLines !== undefined ? Boolean(params.showTradeLines) : true;

    // Causal trade P&L reconstruction (executes next-bar open, identical to runStrategyBacktest)
    const trades = [];
    const exitPnlByBar = new Array(n).fill(null);
    let activeTrade = null;
    let pendingAction = 0; // 1 = enter LONG, -1 = enter SHORT, 9 = exit
    let pendingSignalBar = -1;
    let equityMult = 1.0;
    let peakMult = 1.0;
    let maxDrawdownPct = 0;
    let wins = 0;
    let losses = 0;
    let grossWinPct = 0;
    let grossLossAbsPct = 0;
    let sumPct = 0;
    let bestTradePct = null;
    let worstTradePct = null;

    const recordClosedTrade = (tr, exitBarIdx, rawExitPrice, signalExitBarIdx, isPendingExit) => {
      if (!(tr.entryPrice > 0)) return;
      const isLong = tr.side === 'LONG';
      const exitPrice = isLong ? rawExitPrice * (1 - slip) : rawExitPrice * (1 + slip);
      const grossRet = isLong
        ? (exitPrice - tr.entryPrice) / tr.entryPrice
        : (tr.entryPrice - exitPrice) / tr.entryPrice;
      const feeDrag = feeRate + (exitPrice / tr.entryPrice) * feeRate;
      const netRet = grossRet - feeDrag;
      const grossPct = Math.round(grossRet * 10000) / 100;
      const netPct = Math.round(netRet * 10000) / 100;

      equityMult = Math.max(0.0001, equityMult * (1 + netRet));
      if (equityMult > peakMult) peakMult = equityMult;
      const ddPct = peakMult > 0 ? ((peakMult - equityMult) / peakMult) * 100 : 0;
      if (ddPct > maxDrawdownPct) maxDrawdownPct = ddPct;

      if (netPct > 0) {
        wins++;
        grossWinPct += netPct;
      } else {
        losses++;
        grossLossAbsPct += Math.abs(netPct);
      }
      sumPct += netPct;
      if (bestTradePct === null || netPct > bestTradePct) bestTradePct = netPct;
      if (worstTradePct === null || netPct < worstTradePct) worstTradePct = netPct;

      const closed = {
        id: trades.length + 1,
        side: tr.side,
        signalEntryBar: tr.signalEntryBar,
        entryBar: tr.entryBar,
        entryPrice: tr.entryPrice,
        signalExitBar: signalExitBarIdx,
        exitBar: exitBarIdx,
        exitPrice,
        grossPct,
        netPct,
        isPendingExit: !!isPendingExit
      };
      trades.push(closed);
      if (signalExitBarIdx >= 0 && signalExitBarIdx < n) {
        exitPnlByBar[signalExitBarIdx] = closed;
      }
    };

    for (let i = 0; i < n; i++) {
      if (pendingAction === 9 && activeTrade) {
        recordClosedTrade(activeTrade, i, opens[i], pendingSignalBar, false);
        activeTrade = null;
      } else if (pendingAction === 1 && !activeTrade) {
        activeTrade = {
          side: 'LONG',
          signalEntryBar: pendingSignalBar,
          entryBar: i,
          entryPrice: opens[i] * (1 + slip)
        };
      } else if (pendingAction === -1 && !activeTrade) {
        activeTrade = {
          side: 'SHORT',
          signalEntryBar: pendingSignalBar,
          entryBar: i,
          entryPrice: opens[i] * (1 - slip)
        };
      }
      pendingAction = 0;
      pendingSignalBar = -1;

      if (closeSignals[i] && activeTrade) {
        pendingAction = 9;
        pendingSignalBar = i;
      } else if (buySignals[i] && !activeTrade) {
        pendingAction = 1;
        pendingSignalBar = i;
      } else if (sellSignals[i] && !activeTrade) {
        pendingAction = -1;
        pendingSignalBar = i;
      }

      // Track intra-trade worst mark-to-market drawdown on open positions
      if (activeTrade && activeTrade.entryPrice > 0) {
        const isLong = activeTrade.side === 'LONG';
        const worstRaw = isLong ? lows[i] : highs[i];
        const worstExit = isLong ? worstRaw * (1 - slip) : worstRaw * (1 + slip);
        const worstGross = isLong
          ? (worstExit - activeTrade.entryPrice) / activeTrade.entryPrice
          : (activeTrade.entryPrice - worstExit) / activeTrade.entryPrice;
        const worstFee = feeRate + (worstExit / activeTrade.entryPrice) * feeRate;
        const mtmMult = Math.max(0.0001, equityMult * (1 + worstGross - worstFee));
        const mtmDd = peakMult > 0 ? ((peakMult - mtmMult) / peakMult) * 100 : 0;
        if (mtmDd > maxDrawdownPct) maxDrawdownPct = mtmDd;
      }
    }

    // If an exit signal fired on the final forming/closed bar, preview its mark-to-market exit PnL
    if (pendingAction === 9 && activeTrade) {
      recordClosedTrade(activeTrade, n - 1, closes[n - 1], pendingSignalBar, true);
      activeTrade = null;
    }

    let openTrade = null;
    if (activeTrade && activeTrade.entryPrice > 0) {
      const curClose = closes[n - 1];
      const isLong = activeTrade.side === 'LONG';
      const estExitPrice = isLong ? curClose * (1 - slip) : curClose * (1 + slip);
      const grossRet = isLong
        ? (estExitPrice - activeTrade.entryPrice) / activeTrade.entryPrice
        : (activeTrade.entryPrice - estExitPrice) / activeTrade.entryPrice;
      const feeDrag = feeRate + (estExitPrice / activeTrade.entryPrice) * feeRate;
      const unrealizedPct = Math.round((grossRet - feeDrag) * 10000) / 100;
      openTrade = {
        side: activeTrade.side,
        signalEntryBar: activeTrade.signalEntryBar,
        entryBar: activeTrade.entryBar,
        entryPrice: activeTrade.entryPrice,
        currentPrice: curClose,
        unrealizedPct,
        barsHeld: Math.max(1, (n - 1) - activeTrade.entryBar + 1)
      };
    }

    const totalTrades = trades.length;
    const stats = {
      totalTrades,
      wins,
      losses,
      winRate: totalTrades > 0 ? Math.round((wins / totalTrades) * 1000) / 10 : 0,
      cumulativePct: Math.round((equityMult - 1) * 10000) / 100,
      sumPct: Math.round(sumPct * 100) / 100,
      profitFactor: grossLossAbsPct > 0
        ? Math.round((grossWinPct / grossLossAbsPct) * 100) / 100
        : (grossWinPct > 0 ? 99.9 : 0),
      maxDrawdownPct: Math.round(maxDrawdownPct * 100) / 100,
      bestTradePct: bestTradePct !== null ? bestTradePct : 0,
      worstTradePct: worstTradePct !== null ? worstTradePct : 0,
      feePct,
      openTrade
    };

    const shapes = [];
    for (let i = 0; i < n; i++) {
      if (buySignals[i]) shapes.push({ index: i, text: 'BUY', location: 'belowbar', color: '#10b981', shape: 'triangleup' });
      else if (sellSignals[i]) shapes.push({ index: i, text: 'SHORT', location: 'abovebar', color: '#ef4444', shape: 'triangledown' });
      if (closeSignals[i]) {
        const ep = exitPnlByBar[i];
        const pnlText = ep ? `${ep.netPct >= 0 ? '+' : ''}${ep.netPct.toFixed(2)}%` : 'EXIT';
        const pnlColor = ep ? (ep.netPct >= 0 ? '#10b981' : '#ef4444') : '#f59e0b';
        shapes.push({ index: i, text: pnlText, location: 'abovebar', color: pnlColor, shape: 'circle' });
      }
    }

    return {
      success: true,
      overlay: true,
      mode,
      tfLabel,
      dt,
      isDailyOrHigher,
      isSwing4h,
      allowShort,
      params: { fastLen, slowLen, macroLen, adxMin, longTrail, euphoriaTrail, euphoriaRsi, shortTrail, hmaLen, atrMult, allowShort, showEmas, feePct, showStatsHud, showTradeLines },
      fastEma,
      slowEma,
      macroEma,
      hmaLine,
      trailStop,
      position,
      euphoriaActive,
      adx: adxArr,
      buySignals,
      sellSignals,
      closeSignals,
      trades,
      exitPnlByBar,
      stats,
      plots: [
        { name: 'Apex Trail Stop', series: trailStop, color: '#10b981', lineWidth: 2.2 },
        ...(isDailyOrHigher ? [
          { name: `Fast EMA (${fastLen})`, series: fastEma, color: '#10b981', lineWidth: 1.4 },
          { name: `Slow EMA (${slowLen})`, series: slowEma, color: '#f59e0b', lineWidth: 1.4 }
        ] : [
          { name: `HMA (${hmaLen})`, series: hmaLine, color: '#22d3ee', lineWidth: 1.6 }
        ]),
        { name: `Macro EMA (${macroLen})`, series: macroEma, color: '#6366f1', lineWidth: 1.4 }
      ],
      shapes
    };
  }

  /**
   * Evaluates whether the latest bars triggered an Apex Cycle alert
   * ('APEX_ALL', 'APEX_BUY', 'APEX_SHORT', 'APEX_EXIT') with optional per-bar deduplication.
   */
  function evaluateApexAlertSignal(candles, condition = 'APEX_ALL', params = {}, seenKeys = null, baselineBarTime = 0) {
    const cond = String(condition || 'APEX_ALL').toUpperCase().trim();
    const apex = calculateApexCycle(candles, params);
    if (!apex || !apex.success || !candles || candles.length < 2) {
      return { triggered: false, apex };
    }
    const n = candles.length;
    const toSec = (t) => (t > 1e11 ? Math.floor(t / 1000) : Math.floor(t));
    const fmtPx = (v) => {
      const num = Number(v);
      if (!isFinite(num)) return String(v);
      if (Math.abs(num) >= 100) return num.toFixed(2);
      if (Math.abs(num) >= 1) return num.toFixed(3);
      return num.toFixed(5);
    };

    const checkIndices = [n - 1, n - 2];
    for (const idx of checkIndices) {
      if (idx < 0) continue;
      const barTime = toSec(candles[idx].time);
      if (baselineBarTime > 0 && barTime < baselineBarTime) continue;

      const candidates = [];
      if ((cond === 'APEX_ALL' || cond === 'APEX_EXIT') && apex.closeSignals[idx]) {
        const ep = apex.exitPnlByBar ? apex.exitPnlByBar[idx] : null;
        candidates.push({
          type: 'EXIT',
          price: candles[idx].close,
          trail: apex.trailStop[idx],
          pnlPct: ep ? ep.netPct : null,
          side: ep ? ep.side : null
        });
      }
      if ((cond === 'APEX_ALL' || cond === 'APEX_BUY') && apex.buySignals[idx]) {
        candidates.push({ type: 'BUY', price: candles[idx].close, trail: apex.trailStop[idx] });
      }
      if ((cond === 'APEX_ALL' || cond === 'APEX_SHORT') && apex.sellSignals[idx]) {
        candidates.push({ type: 'SHORT', price: candles[idx].close, trail: apex.trailStop[idx] });
      }

      for (const sig of candidates) {
        const dedupKey = `${barTime}:${sig.type}`;
        if (seenKeys && seenKeys.has(dedupKey)) continue;
        if (seenKeys) seenKeys.add(dedupKey);
        const tf = apex.tfLabel || apex.mode || '';
        const trailStr = sig.trail ? ` | Trail $${fmtPx(sig.trail)}` : '';
        let description = '';
        if (sig.type === 'BUY') {
          description = `⚡ Apex (${tf}) BUY ▲ @ $${fmtPx(sig.price)}${trailStr}`;
        } else if (sig.type === 'SHORT') {
          description = `⚡ Apex (${tf}) SHORT ▼ @ $${fmtPx(sig.price)}${trailStr}`;
        } else {
          const pnlStr = typeof sig.pnlPct === 'number'
            ? ` (${sig.pnlPct >= 0 ? '+' : ''}${sig.pnlPct.toFixed(2)}%)`
            : '';
          description = `⚡ Apex (${tf}) EXIT ✕${pnlStr} @ $${fmtPx(sig.price)}`;
        }
        return {
          triggered: true,
          signalType: sig.type,
          barIndex: idx,
          barTime,
          dedupKey,
          price: sig.price,
          trail: sig.trail,
          pnlPct: sig.pnlPct !== undefined ? sig.pnlPct : null,
          tfLabel: tf,
          description,
          apex
        };
      }
    }
    return { triggered: false, apex };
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
    const closeSignals = new Array(candles.length).fill(false);

    let hasDirectSignals = false;
    if (Array.isArray(scriptResult.buySignals) && Array.isArray(scriptResult.sellSignals)) {
      for (let i = 0; i < candles.length; i++) {
        if (scriptResult.buySignals[i]) { buySignals[i] = true; hasDirectSignals = true; }
        if (scriptResult.sellSignals[i]) { sellSignals[i] = true; hasDirectSignals = true; }
        if (scriptResult.closeSignals && scriptResult.closeSignals[i]) { closeSignals[i] = true; hasDirectSignals = true; }
      }
    }

    if (!hasDirectSignals && Array.isArray(scriptResult.shapes)) {
      for (const shp of scriptResult.shapes) {
        const txt = shp.text ? shp.text.toUpperCase() : '';
        const hasBuyText = txt.includes('BUY') || txt.includes('LONG');
        const hasSellText = txt.includes('SELL') || txt.includes('SHORT');
        let isBuy = false;
        let isSell = false;
        if (hasBuyText && !hasSellText) {
          isBuy = true;
        } else if (hasSellText && !hasBuyText) {
          isSell = true;
        } else if (!hasBuyText && !hasSellText) {
          isBuy = shp.location === 'belowbar';
          isSell = !isBuy && shp.location === 'abovebar';
        }
        if ((isBuy || isSell) && Array.isArray(shp.conditions)) {
          for (let i = 0; i < candles.length; i++) {
            if (shp.conditions[i]) {
              if (isBuy) buySignals[i] = true;
              if (isSell) sellSignals[i] = true;
            }
          }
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
        const shouldClose = currentPosition && (
          pendingSignal.action === 'CLOSE' ||
          (pendingSignal.action === 'ENTER_LONG' && currentPosition.side === 'SHORT') ||
          (pendingSignal.action === 'ENTER_SHORT' && currentPosition.side === 'LONG')
        );
        if (shouldClose) {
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
            reason: pendingSignal.action === 'CLOSE' ? 'Signal Exit' : 'Signal Flip'
          });
          currentPosition = null;
        }

        if ((pendingSignal.action === 'ENTER_LONG' || pendingSignal.action === 'ENTER_SHORT') && !currentPosition && equity > 0) {
          const isLong = pendingSignal.action === 'ENTER_LONG';
          const rawEntry = c.open;
          const entryPrice = isLong ? rawEntry * (1 + slippagePct) : rawEntry * (1 - slippagePct);
          const effectiveSize = Math.min(tradeSizeUsd, equity);
          const qty = effectiveSize / entryPrice;
          const entryFee = effectiveSize * feeRate;
          currentPosition = {
            side: isLong ? 'LONG' : 'SHORT',
            entryPrice,
            entryTime: c.time,
            qty,
            sizeUsd: effectiveSize,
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
          if (currentPosition.side === 'LONG') {
            if (sellSignals[i]) pendingSignal = { action: 'ENTER_SHORT', signalBarIndex: i };
            else if (closeSignals[i]) pendingSignal = { action: 'CLOSE', signalBarIndex: i };
          } else {
            if (buySignals[i]) pendingSignal = { action: 'ENTER_LONG', signalBarIndex: i };
            else if (closeSignals[i]) pendingSignal = { action: 'CLOSE', signalBarIndex: i };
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

    // Calculate Sharpe and Sortino Ratios from daily/bar returns
    const returns = [];
    for (let k = 1; k < equityCurve.length; k++) {
      const prevEq = equityCurve[k - 1].equity;
      const curEq = equityCurve[k].equity;
      if (prevEq > 0) {
        returns.push((curEq - prevEq) / prevEq);
      }
    }
    // Per-bar returns: annualise by the real bar spacing (1h bars ≠ 1d bars)
    const barSeconds = (candles.length > 1)
      ? Math.max(1, (candles[candles.length - 1].time - candles[0].time) / (candles.length - 1))
      : 86400;
    const nRet = returns.length;
    // Annualised ratios are meaningless on a sample far shorter than a year
    // (e.g. 1000 one-minute bars = 16 hours), so report nothing instead of -74.
    const sampleYears = (nRet * barSeconds) / (365 * 24 * 3600);
    const hasEnoughSample = sampleYears >= 0.02;
    let sharpeRatio = 0.0;
    let sortinoRatio = 0.0;
    if (nRet > 1 && hasEnoughSample) {
      const meanR = returns.reduce((a, b) => a + b, 0) / nRet;
      const variance = returns.reduce((a, b) => a + Math.pow(b - meanR, 2), 0) / (nRet - 1);
      const stdR = Math.sqrt(variance);
      const downsideVariance = returns.reduce((a, b) => a + (b < 0 ? Math.pow(b, 2) : 0), 0) / (nRet - 1);
      const downsideStd = Math.sqrt(downsideVariance);
      const annFactor = Math.sqrt(Math.max(1, Math.min(525600, (365 * 24 * 3600) / barSeconds)));
      if (stdR > 0) sharpeRatio = (meanR / stdR) * annFactor;
      if (downsideStd > 0) sortinoRatio = (meanR / downsideStd) * annFactor;
    }

    const finalSharpe = isFinite(sharpeRatio) ? Math.round(sharpeRatio * 100) / 100 : 0.0;
    const finalSortino = isFinite(sortinoRatio) ? Math.round(sortinoRatio * 100) / 100 : 0.0;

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
      sharpeRatio: finalSharpe,
      sortinoRatio: finalSortino,
      winningTradesCount: winningTrades.length,
      losingTradesCount: losingTrades.length,
      trades,
      equityCurve,
      plots: scriptResult.plots,
      shapes: scriptResult.shapes
    };
  }

  // --- 11. Grid Search Parameter Optimizer ---

  function optimizeStrategy(code, candles, paramGrid = {}, options = {}) {
    if (!candles || candles.length < 2) {
      return { success: false, error: 'Not enough candle data for optimization' };
    }

    const keys = Object.keys(paramGrid);
    if (keys.length === 0) {
      return { success: false, error: 'Parameter grid is empty' };
    }

    const CAP = 64;
    let totalCombinations = 1;
    for (const k of keys) {
      const vals = Array.isArray(paramGrid[k]) ? paramGrid[k] : [paramGrid[k]];
      totalCombinations *= Math.max(1, vals.length);
    }

    // Bounded Cartesian product of parameter values (never allocates > CAP objects)
    const combinations = [];
    function cartesian(keyIdx = 0, current = {}) {
      if (combinations.length >= CAP) return;
      if (keyIdx === keys.length) {
        combinations.push(Object.assign({}, current));
        return;
      }
      const key = keys[keyIdx];
      const values = Array.isArray(paramGrid[key]) ? paramGrid[key] : [paramGrid[key]];
      for (const val of values) {
        if (combinations.length >= CAP) break;
        current[key] = val;
        cartesian(keyIdx + 1, current);
      }
    }

    cartesian();
    const maxCombinations = combinations.length;
    const results = [];

    for (let c = 0; c < maxCombinations; c++) {
      const params = combinations[c];
      const runOpts = Object.assign({}, options, { params });
      const bt = runStrategyBacktest(code, candles, runOpts);
      if (bt.success) {
        results.push({
          params,
          netProfit: bt.netProfit,
          netProfitPct: bt.netProfitPct,
          winRate: bt.winRate,
          profitFactor: bt.profitFactor,
          maxDrawdownPct: bt.maxDrawdownPct,
          sharpeRatio: bt.sharpeRatio,
          sortinoRatio: bt.sortinoRatio,
          totalTrades: bt.totalTrades
        });
      }
    }

    // Sort by Net Profit descending
    results.sort((a, b) => b.netProfit - a.netProfit);

    return {
      success: true,
      totalRuns: results.length,
      totalCombinations,
      truncated: totalCombinations > CAP,
      best: results[0] || null,
      results
    };
  }

  // =========================================================================
  // EMA 21 STRETCH & BEARISH DIVERGENCE INDICATOR (Sell / Top Exhaustion Finder)
  // =========================================================================
  // Measures how stretched price is from EMA 21 (normalized in % and ATR across
  // any timeframe). Triggers Tier-1 TP1 Climax warnings on extreme stretch +
  // rejection wicks, and Tier-2 SELL DIV when price makes a Higher High while
  // EMA 21 stretch makes a Lower High (momentum exhaustion).
  function calculateEmaStretchDivergence(candles, params = {}) {
    if (!Array.isArray(candles) || candles.length < 30) {
      return { success: false, error: 'Insufficient candles (need at least 30)' };
    }

    const n = candles.length;
    const emaLength = Math.max(5, Math.min(200, parseInt(params.emaLength ?? 21, 10) || 21));
    const lookback = Math.max(40, Math.min(400, parseInt(params.lookback ?? 180, 10) || 180));
    const extremePercentile = Math.max(60, Math.min(99, Number(params.extremePercentile ?? 90) || 90));
    const minDivDropPct = Math.max(5, Math.min(60, Number(params.minDivDropPct ?? 12) || 12));
    const showTp1 = params.showTp1 !== false;
    const rawMode = String(params.signalMode || '').toLowerCase();
    const signalMode = (rawMode === 'both' || rawMode === 'sell' || rawMode === 'buy')
      ? rawMode
      : (params.showBuySignals === false ? 'sell' : 'both');
    const showSellSignals = signalMode === 'both' || signalMode === 'sell';
    const showBuySignals = signalMode === 'both' || signalMode === 'buy';
    const showGlow = params.showGlow !== false;
    const showHud = params.showHud !== false;

    const opens = candles.map(c => Number(c.open));
    const highs = candles.map(c => Number(c.high));
    const lows = candles.map(c => Number(c.low));
    const closes = getCloses(candles);
    const vols = getVolumes(candles);

    const emaArr = ema(closes, emaLength);
    const atrArr = atr(candles, 14);
    const rsiArr = rsi(closes, 14);
    const volSmaArr = sma(vols, 20);

    const highStretchPct = new Array(n).fill(null);
    const closeStretchPct = new Array(n).fill(null);
    const lowStretchPct = new Array(n).fill(null);
    const highStretchAtr = new Array(n).fill(null);
    const lowStretchAtr = new Array(n).fill(null);
    const upperCutoffPct = new Array(n).fill(null);
    const lowerCutoffPct = new Array(n).fill(null);
    const upperExtremeBand = new Array(n).fill(null);
    const lowerExtremeBand = new Array(n).fill(null);
    const tension = new Array(n).fill(0); // +0..+100 upward stretch, -0..-100 downward stretch

    const upBuf = new Float64Array(Math.max(1, lookback));
    const dnBuf = new Float64Array(Math.max(1, lookback));
    const percentileFromBuf = (buf, len, pct) => {
      if (len <= 0) return 0;
      const targetIdx = Math.min(len - 1, Math.max(0, Math.floor((pct / 100) * (len - 1))));
      let left = 0;
      let right = len - 1;
      while (left < right) {
        const pivot = buf[(left + right) >> 1];
        let l = left;
        let r = right;
        while (l <= r) {
          while (buf[l] < pivot) l++;
          while (buf[r] > pivot) r--;
          if (l <= r) {
            const tmp = buf[l];
            buf[l] = buf[r];
            buf[r] = tmp;
            l++;
            r--;
          }
        }
        if (targetIdx <= r) right = r;
        else if (targetIdx >= l) left = l;
        else break;
      }
      return buf[targetIdx];
    };

    for (let i = 0; i < n; i++) {
      const e = emaArr[i];
      if (e === null || !Number.isFinite(e) || e <= 0) continue;
      const a = (atrArr[i] !== null && atrArr[i] > 0) ? atrArr[i] : Math.max(e * 0.004, 1e-8);
      const atrPctFloor = (a / e) * 100 * 1.65;

      const hPct = ((highs[i] - e) / e) * 100;
      const cPct = ((closes[i] - e) / e) * 100;
      const lPct = ((e - lows[i]) / e) * 100;

      highStretchPct[i] = hPct;
      closeStretchPct[i] = cPct;
      lowStretchPct[i] = lPct;
      highStretchAtr[i] = (highs[i] - e) / a;
      lowStretchAtr[i] = (e - lows[i]) / a;

      const wStart = Math.max(0, i - lookback + 1);
      let upCount = 0;
      let dnCount = 0;
      for (let j = wStart; j <= i; j++) {
        const hVal = highStretchPct[j];
        if (hVal !== null && hVal > 0) upBuf[upCount++] = hVal;
        const lVal = lowStretchPct[j];
        if (lVal !== null && lVal > 0) dnBuf[dnCount++] = lVal;
      }

      const upCut = Math.max(atrPctFloor, upCount >= 12 ? percentileFromBuf(upBuf, upCount, extremePercentile) : atrPctFloor * 1.35);
      const dnCut = Math.max(atrPctFloor, dnCount >= 12 ? percentileFromBuf(dnBuf, dnCount, extremePercentile) : atrPctFloor * 1.35);

      upperCutoffPct[i] = upCut;
      lowerCutoffPct[i] = dnCut;
      upperExtremeBand[i] = e * (1 + upCut / 100);
      lowerExtremeBand[i] = e * (1 - dnCut / 100);

      if (cPct >= 0 || hPct > Math.max(0, lPct)) {
        const refStretch = Math.max(0, cPct * 0.55 + Math.max(0, hPct) * 0.45);
        tension[i] = Math.min(100, Math.round((refStretch / Math.max(upCut, 0.05)) * 90));
      } else {
        const cDnPct = ((e - closes[i]) / e) * 100;
        const refStretch = Math.max(0, cDnPct * 0.55 + Math.max(0, lPct) * 0.45);
        tension[i] = -Math.min(100, Math.round((refStretch / Math.max(dnCut, 0.05)) * 90));
      }
    }

    const tp1Signals = new Array(n).fill(null);
    const sellDivSignals = new Array(n).fill(null);
    const dip1Signals = new Array(n).fill(null);
    const buyDivSignals = new Array(n).fill(null);
    const divergences = [];

    const bearPeaks = [];
    const bullTroughs = [];
    let lastTp1Bar = -999;
    let lastSellDivBar = -999;
    let lastDip1Bar = -999;
    let lastBuyDivBar = -999;

    const startIdx = Math.max(emaLength + 5, 10);
    for (let i = startIdx; i < n; i++) {
      if (emaArr[i] === null || upperCutoffPct[i] === null) continue;

      const range = Math.max(0, highs[i] - lows[i]);
      const upperWick = highs[i] - Math.max(opens[i], closes[i]);
      const lowerWick = Math.min(opens[i], closes[i]) - lows[i];
      const isBearCandle = closes[i] < opens[i];
      const isBullCandle = closes[i] > opens[i];

      const p = i - 2;

      // 1) Top / SELL Signals (TP1 Climax + Bearish Divergence)
      if (showSellSignals) {
        if (showTp1 && i - lastTp1Bar >= 6) {
          const prevHStretch = highStretchPct[i - 1] ?? 0;
          const curHStretch = highStretchPct[i] ?? 0;
          const peakStretch = Math.max(curHStretch, prevHStretch);
          const peakAtr = Math.max(highStretchAtr[i] ?? 0, highStretchAtr[i - 1] ?? 0);
          const hitExtreme = peakStretch >= upperCutoffPct[i] && peakAtr >= 1.65;
          const hasRejection = (range > 0 && upperWick >= range * 0.30) || (isBearCandle && curHStretch > 0);
          if (hitExtreme && hasRejection) {
            const markIdx = (prevHStretch > curHStretch && highs[i - 1] > highs[i]) ? (i - 1) : i;
            tp1Signals[i] = {
              bar: i,
              peakBar: markIdx,
              price: highs[markIdx],
              stretchPct: Math.round((highStretchPct[markIdx] ?? peakStretch) * 100) / 100,
              stretchAtr: Math.round((highStretchAtr[markIdx] ?? peakAtr) * 100) / 100
            };
            lastTp1Bar = i;
          }
        }

        // 2) Causal Pivot High confirmation at p = i - 2 (2 right bars + 4 left bars)
        if (p >= startIdx - 2 && highStretchPct[p] !== null) {
          let isPivotHigh = highs[p] > highs[p + 1] && highs[p] > highs[p + 2];
          if (isPivotHigh) {
            for (let k = p - 4; k < p; k++) {
              if (k >= 0 && highs[k] > highs[p]) {
                isPivotHigh = false;
                break;
              }
            }
          }
          if (isPivotHigh && highStretchPct[p] > 0) {
            const peakB = {
              bar: p,
              price: highs[p],
              stretchPct: highStretchPct[p],
              stretchAtr: highStretchAtr[p] ?? 0,
              cutoffPct: upperCutoffPct[p] ?? 1
            };

            let matchedA = null;
            for (let k = bearPeaks.length - 1; k >= 0; k--) {
              const candA = bearPeaks[k];
              const dist = peakB.bar - candA.bar;
              if (dist < 4) continue;
              if (dist > 55) break;
              if (candA.stretchPct < candA.cutoffPct * 0.78 || candA.stretchAtr < 1.35) continue;
              if (peakB.price < candA.price * 0.998) continue;
              const dropRatio = (candA.stretchPct - peakB.stretchPct) / Math.max(candA.stretchPct, 0.01);
              if (dropRatio < minDivDropPct / 100) continue;

              let higherBetween = false;
              for (let m = candA.bar + 1; m < peakB.bar; m++) {
                if (highs[m] > peakB.price * 1.001) {
                  higherBetween = true;
                  break;
                }
              }
              if (higherBetween) continue;

              if (!matchedA || candA.stretchPct > matchedA.stretchPct) {
                matchedA = candA;
              }
            }

            if (matchedA && i - lastSellDivBar >= 6 && peakB.stretchPct > 0.25) {
              const dropPct = Math.round(((matchedA.stretchPct - peakB.stretchPct) / Math.max(matchedA.stretchPct, 0.01)) * 1000) / 10;
              const divObj = {
                side: 'BEAR',
                barA: matchedA.bar,
                priceA: matchedA.price,
                stretchA: Math.round(matchedA.stretchPct * 10) / 10,
                barB: peakB.bar,
                priceB: peakB.price,
                stretchB: Math.round(peakB.stretchPct * 10) / 10,
                confirmBar: i,
                dropPct
              };
              divergences.push(divObj);
              sellDivSignals[i] = divObj;
              lastSellDivBar = i;
            }

            bearPeaks.push(peakB);
            if (bearPeaks.length > 24) bearPeaks.shift();
          }
        }
      }

      // 3) Bottom / BUY Signals (Panic Capitulation Absorption DIP1 + Bullish Stretch Divergence)
      if (showBuySignals) {
        if (showTp1 && i - lastDip1Bar >= 6) {
          const prevLStretch = lowStretchPct[i - 1] ?? 0;
          const curLStretch = lowStretchPct[i] ?? 0;
          const peakLStretch = Math.max(curLStretch, prevLStretch);
          const peakLAtr = Math.max(lowStretchAtr[i] ?? 0, lowStretchAtr[i - 1] ?? 0);
          const hitExtremeDn = peakLStretch >= lowerCutoffPct[i] && peakLAtr >= 1.65;
          const hasBullRej = (range > 0 && lowerWick >= range * 0.28) || (isBullCandle && curLStretch > 0);
          const avgVol = volSmaArr[i] && volSmaArr[i] > 0 ? volSmaArr[i] : 0;
          const curVol = Math.max(vols[i] || 0, vols[i - 1] || 0);
          const isPanicVol = avgVol > 0 && curVol >= avgVol * 1.35;
          if (hitExtremeDn && (hasBullRej || isPanicVol)) {
            const markIdx = (prevLStretch > curLStretch && lows[i - 1] < lows[i]) ? (i - 1) : i;
            dip1Signals[i] = {
              bar: i,
              peakBar: markIdx,
              price: lows[markIdx],
              stretchPct: Math.round((lowStretchPct[markIdx] ?? peakLStretch) * 100) / 100,
              stretchAtr: Math.round((lowStretchAtr[markIdx] ?? peakLAtr) * 100) / 100,
              isPanicVol
            };
            lastDip1Bar = i;
          }
        }

        if (p >= startIdx - 2 && lowStretchPct[p] !== null) {
          let isPivotLow = lows[p] < lows[p + 1] && lows[p] < lows[p + 2];
          if (isPivotLow) {
            for (let k = p - 4; k < p; k++) {
              if (k >= 0 && lows[k] < lows[p]) {
                isPivotLow = false;
                break;
              }
            }
          }
          if (isPivotLow && lowStretchPct[p] > 0) {
            const troughB = {
              bar: p,
              price: lows[p],
              stretchPct: lowStretchPct[p],
              stretchAtr: lowStretchAtr[p] ?? 0,
              cutoffPct: lowerCutoffPct[p] ?? 1
            };

            let matchedA = null;
            for (let k = bullTroughs.length - 1; k >= 0; k--) {
              const candA = bullTroughs[k];
              const dist = troughB.bar - candA.bar;
              if (dist < 4) continue;
              if (dist > 55) break;
              if (candA.stretchPct < candA.cutoffPct * 0.78 || candA.stretchAtr < 1.35) continue;
              if (troughB.price > candA.price * 1.002) continue;
              const dropRatio = (candA.stretchPct - troughB.stretchPct) / Math.max(candA.stretchPct, 0.01);
              if (dropRatio < minDivDropPct / 100) continue;

              let lowerBetween = false;
              for (let m = candA.bar + 1; m < troughB.bar; m++) {
                if (lows[m] < troughB.price * 0.999) {
                  lowerBetween = true;
                  break;
                }
              }
              if (lowerBetween) continue;
              if (!matchedA || candA.stretchPct > matchedA.stretchPct) matchedA = candA;
            }

            if (matchedA && i - lastBuyDivBar >= 6 && troughB.stretchPct > 0.25) {
              const dropPct = Math.round(((matchedA.stretchPct - troughB.stretchPct) / Math.max(matchedA.stretchPct, 0.01)) * 1000) / 10;
              const divObj = {
                side: 'BULL',
                barA: matchedA.bar,
                priceA: matchedA.price,
                stretchA: Math.round(matchedA.stretchPct * 10) / 10,
                barB: troughB.bar,
                priceB: troughB.price,
                stretchB: Math.round(troughB.stretchPct * 10) / 10,
                confirmBar: i,
                dropPct
              };
              divergences.push(divObj);
              buyDivSignals[i] = divObj;
              lastBuyDivBar = i;
            }

            bullTroughs.push(troughB);
            if (bullTroughs.length > 24) bullTroughs.shift();
          }
        }
      }
    }

    // Live developing divergence & current status summary for HUD
    const last = n - 1;
    const curClose = closes[last];
    const curEma = emaArr[last];
    const curStretchPct = closeStretchPct[last] ?? 0;
    const curHighStretchPct = highStretchPct[last] ?? 0;
    const curLowStretchPct = lowStretchPct[last] ?? 0;
    const curHighAtr = highStretchAtr[last] ?? 0;
    const curLowAtr = lowStretchAtr[last] ?? 0;
    const curTension = tension[last] ?? 0;
    const curUpperCut = upperCutoffPct[last] ?? 0;
    const curLowerCut = lowerCutoffPct[last] ?? 0;
    const curRsi = rsiArr[last] !== null ? Math.round(rsiArr[last] * 10) / 10 : null;

    let developingBearDiv = null;
    if (showSellSignals) {
      for (let k = bearPeaks.length - 1; k >= 0; k--) {
        const candA = bearPeaks[k];
        const dist = last - candA.bar;
        if (dist < 3) continue;
        if (dist > 45) break;
        if (candA.stretchPct >= candA.cutoffPct * 0.78 &&
            highs[last] >= candA.price * 0.998 &&
            curHighStretchPct > 0 &&
            curHighStretchPct <= candA.stretchPct * (1 - minDivDropPct / 100)) {
          developingBearDiv = {
            barA: candA.bar,
            priceA: candA.price,
            stretchA: Math.round(candA.stretchPct * 10) / 10,
            stretchNow: Math.round(curHighStretchPct * 10) / 10
          };
          break;
        }
      }
    }

    let developingBullDiv = null;
    if (showBuySignals) {
      for (let k = bullTroughs.length - 1; k >= 0; k--) {
        const candA = bullTroughs[k];
        const dist = last - candA.bar;
        if (dist < 3) continue;
        if (dist > 45) break;
        if (candA.stretchPct >= candA.cutoffPct * 0.78 &&
            lows[last] <= candA.price * 1.002 &&
            curLowStretchPct > 0 &&
            curLowStretchPct <= candA.stretchPct * (1 - minDivDropPct / 100)) {
          developingBullDiv = {
            barA: candA.bar,
            priceA: candA.price,
            stretchA: Math.round(candA.stretchPct * 10) / 10,
            stretchNow: Math.round(curLowStretchPct * 10) / 10
          };
          break;
        }
      }
    }

    // Count signals across lookback / visible history
    let totalSellDivs = 0;
    let totalTp1 = 0;
    let lastSellDiv = null;
    let totalBuyDivs = 0;
    let totalDip1 = 0;
    let lastBuyDiv = null;
    for (let i = 0; i < n; i++) {
      if (sellDivSignals[i]) { totalSellDivs++; lastSellDiv = sellDivSignals[i]; }
      if (tp1Signals[i]) totalTp1++;
      if (buyDivSignals[i]) { totalBuyDivs++; lastBuyDiv = buyDivSignals[i]; }
      if (dip1Signals[i]) totalDip1++;
    }

    const recentSellActive = showSellSignals && lastSellDiv && (last - lastSellDiv.confirmBar <= 5);
    const recentBuyActive = showBuySignals && lastBuyDiv && (last - lastBuyDiv.confirmBar <= 5);
    let statusCode = 'NORMAL';
    let statusTextKa = '⚪ ნორმალური დაშორება EMA21-დან';
    if (recentBuyActive && (!recentSellActive || lastBuyDiv.confirmBar >= lastSellDiv.confirmBar)) {
      statusCode = 'BUY_DIV';
      statusTextKa = `🟢 BUY დივერგენცია (-${lastBuyDiv.stretchA}%➔-${lastBuyDiv.stretchB}%)`;
    } else if (recentSellActive) {
      statusCode = 'SELL_DIV';
      statusTextKa = `🔴 SELL დივერგენცია (+${lastSellDiv.stretchA}%➔+${lastSellDiv.stretchB}%)`;
    } else if (developingBullDiv) {
      statusCode = 'DEVELOPING_BUY_DIV';
      statusTextKa = `💎 ფსკერის დივ. მზადდება (-${developingBullDiv.stretchA}%➔-${developingBullDiv.stretchNow}%)`;
    } else if (developingBearDiv) {
      statusCode = 'DEVELOPING_DIV';
      statusTextKa = `🟠 მწვერვალის დივ. მზადდება (+${developingBearDiv.stretchA}%➔+${developingBearDiv.stretchNow}%)`;
    } else if (showSellSignals && curTension >= 85) {
      statusCode = 'EXTREME_STRETCH';
      statusTextKa = '⚠️ გადახურებული ზონა (TP1)';
    } else if (showBuySignals && curTension <= -85) {
      statusCode = 'OVERSOLD_STRETCH';
      statusTextKa = '💎 პანიკური ფსკერი (DIP1 ზონა)';
    } else if (showBuySignals && curTension <= -60) {
      statusCode = 'ELEVATED_DOWN';
      statusTextKa = '💠 მომატებული ქვედა დაჭიმვა';
    } else if (showSellSignals && curTension >= 60) {
      statusCode = 'ELEVATED';
      statusTextKa = '🟡 მომატებული ზედა დაჭიმვა';
    }

    const shapes = [];
    for (let i = 0; i < n; i++) {
      if (showSellSignals && tp1Signals[i]) {
        shapes.push({ index: i, text: `TP1 +${tp1Signals[i].stretchPct.toFixed(1)}%`, location: 'abovebar', color: '#f59e0b', shape: 'triangledown' });
      }
      if (showSellSignals && sellDivSignals[i]) {
        shapes.push({ index: i, text: `SELL DIV (+${sellDivSignals[i].stretchA}%->+${sellDivSignals[i].stretchB}%)`, location: 'abovebar', color: '#ef4444', shape: 'triangledown' });
      }
      if (showBuySignals && dip1Signals[i]) {
        shapes.push({ index: i, text: `DIP1 -${dip1Signals[i].stretchPct.toFixed(1)}%`, location: 'belowbar', color: '#38bdf8', shape: 'triangleup' });
      }
      if (showBuySignals && buyDivSignals[i]) {
        shapes.push({ index: i, text: `BUY DIV (-${buyDivSignals[i].stretchA}%->-${buyDivSignals[i].stretchB}%)`, location: 'belowbar', color: '#10b981', shape: 'triangleup' });
      }
    }

    return {
      success: true,
      overlay: true,
      params: { emaLength, lookback, extremePercentile, minDivDropPct, signalMode, showTp1, showSellSignals, showBuySignals, showGlow, showHud },
      ema: emaArr,
      upperExtremeBand,
      lowerExtremeBand,
      highStretchPct,
      closeStretchPct,
      lowStretchPct,
      highStretchAtr,
      lowStretchAtr,
      upperCutoffPct,
      lowerCutoffPct,
      tension,
      tp1Signals,
      sellDivSignals,
      dip1Signals,
      buyDivSignals,
      divergences,
      shapes,
      summary: {
        curClose,
        curEma: curEma !== null ? Math.round(curEma * 1000000) / 1000000 : null,
        curStretchPct: Math.round(curStretchPct * 100) / 100,
        curHighStretchPct: Math.round(curHighStretchPct * 100) / 100,
        curLowStretchPct: Math.round(curLowStretchPct * 100) / 100,
        curHighAtr: Math.round(curHighAtr * 100) / 100,
        curLowAtr: Math.round(curLowAtr * 100) / 100,
        curCutoffPct: Math.round(curUpperCut * 100) / 100,
        curLowerCutoffPct: Math.round(curLowerCut * 100) / 100,
        curTension,
        curRsi,
        totalSellDivs,
        totalTp1,
        totalBuyDivs,
        totalDip1,
        developingBearDiv,
        developingBullDiv,
        lastSellDiv,
        lastBuyDiv,
        statusCode,
        statusTextKa
      }
    };
  }

  // =========================================================================
  // 1. SMART MONEY CONCEPTS (SMC_PRO): Order Blocks, FVG & BOS/CHoCH
  // =========================================================================
  function calculateSmartMoneyConcepts(candles, params = {}) {
    if (!Array.isArray(candles) || candles.length < 25) {
      return { success: false, error: 'Insufficient candles (need at least 25)' };
    }
    const n = candles.length;
    const swingLength = Math.max(2, Math.min(15, parseInt(params.swingLength ?? 5, 10) || 5));
    const maxOb = Math.max(1, Math.min(8, parseInt(params.maxOb ?? 5, 10) || 5));
    const maxFvg = Math.max(1, Math.min(10, parseInt(params.maxFvg ?? 6, 10) || 6));
    const showFvg = params.showFvg !== false;
    const showOb = params.showOb !== false;
    const showStructure = params.showStructure !== false;
    const showHud = params.showHud !== false;

    const opens = candles.map(c => Number(c.open));
    const highs = candles.map(c => Number(c.high));
    const lows = candles.map(c => Number(c.low));
    const closes = getCloses(candles);
    const atrArr = atr(candles, 14);

    let trend = 0; // 1 bull, -1 bear
    let lastSwingHigh = null;
    let lastSwingLow = null;
    let activeOrderBlocks = [];
    let activeFvgs = [];
    const structureEvents = [];

    for (let i = swingLength * 2; i < n; i++) {
      // 1) Causal pivot confirmation at p = i - swingLength
      const p = i - swingLength;
      let isPH = true;
      let isPL = true;
      for (let k = p - swingLength; k <= p + swingLength; k++) {
        if (k === p || k < 0 || k >= n) continue;
        if (highs[k] >= highs[p]) isPH = false;
        if (lows[k] <= lows[p]) isPL = false;
        if (!isPH && !isPL) break;
      }
      if (isPH) {
        lastSwingHigh = { bar: p, price: highs[p], broken: false };
      }
      if (isPL) {
        lastSwingLow = { bar: p, price: lows[p], broken: false };
      }

      // 2) Mitigate active Order Blocks & FVGs causally at bar i (O(active) instead of O(all))
      const nextObs = [];
      for (const ob of activeOrderBlocks) {
        if (i > ob.bar + 1) {
          if (ob.side === 'BULL' && lows[i] < ob.bottom) continue;
          if (ob.side === 'BEAR' && highs[i] > ob.top) continue;
        }
        nextObs.push(ob);
      }
      activeOrderBlocks = nextObs;

      const nextFvgs = [];
      for (const gap of activeFvgs) {
        if (i > gap.bar + 1) {
          if (gap.side === 'BULL') {
            if (lows[i] <= gap.bottom) continue;
            if (lows[i] < gap.top) gap.top = lows[i];
          } else {
            if (highs[i] >= gap.top) continue;
            if (highs[i] > gap.bottom) gap.bottom = highs[i];
          }
        }
        nextFvgs.push(gap);
      }
      activeFvgs = nextFvgs;

      // 3) Structure Break (BOS / CHoCH) + Order Block Formation (checking intermediate mitigation obIdx+1..i)
      if (lastSwingHigh && !lastSwingHigh.broken && closes[i] > lastSwingHigh.price) {
        lastSwingHigh.broken = true;
        const evType = trend === -1 ? 'CHoCH' : 'BOS';
        trend = 1;
        structureEvents.push({
          type: evType,
          side: 'BULL',
          fromBar: lastSwingHigh.bar,
          toBar: i,
          price: lastSwingHigh.price
        });
        let obIdx = -1;
        const searchStart = Math.max(0, lastSwingHigh.bar);
        for (let m = i - 1; m >= searchStart; m--) {
          if (closes[m] < opens[m]) { obIdx = m; break; }
        }
        if (obIdx < 0) {
          let minL = Infinity;
          for (let m = searchStart; m < i; m++) {
            if (lows[m] < minL) { minL = lows[m]; obIdx = m; }
          }
        }
        if (obIdx >= 0) {
          const top = Math.max(opens[obIdx], highs[obIdx]);
          const bottom = lows[obIdx];
          let mitigated = false;
          for (let m = obIdx + 2; m <= i; m++) {
            if (lows[m] < bottom) { mitigated = true; break; }
          }
          if (!mitigated) {
            activeOrderBlocks.push({ side: 'BULL', bar: obIdx, top, bottom, mitigated: false, mid: (top + bottom) / 2 });
          }
        }
      }

      if (lastSwingLow && !lastSwingLow.broken && closes[i] < lastSwingLow.price) {
        lastSwingLow.broken = true;
        const evType = trend === 1 ? 'CHoCH' : 'BOS';
        trend = -1;
        structureEvents.push({
          type: evType,
          side: 'BEAR',
          fromBar: lastSwingLow.bar,
          toBar: i,
          price: lastSwingLow.price
        });
        let obIdx = -1;
        const searchStart = Math.max(0, lastSwingLow.bar);
        for (let m = i - 1; m >= searchStart; m--) {
          if (closes[m] > opens[m]) { obIdx = m; break; }
        }
        if (obIdx < 0) {
          let maxH = -Infinity;
          for (let m = searchStart; m < i; m++) {
            if (highs[m] > maxH) { maxH = highs[m]; obIdx = m; }
          }
        }
        if (obIdx >= 0) {
          const top = highs[obIdx];
          const bottom = Math.min(opens[obIdx], lows[obIdx]);
          let mitigated = false;
          for (let m = obIdx + 2; m <= i; m++) {
            if (highs[m] > top) { mitigated = true; break; }
          }
          if (!mitigated) {
            activeOrderBlocks.push({ side: 'BEAR', bar: obIdx, top, bottom, mitigated: false, mid: (top + bottom) / 2 });
          }
        }
      }

      // 4) 3-Candle Fair Value Gap (FVG) Detection
      if (i >= 2) {
        const refAtr = atrArr[i] || (closes[i] * 0.005);
        const minGap = Math.max(closes[i] * 0.0005, refAtr * 0.15);
        if (lows[i] > highs[i - 2] && (lows[i] - highs[i - 2]) >= minGap) {
          activeFvgs.push({
            side: 'BULL',
            bar: i - 1,
            bottom: highs[i - 2],
            top: lows[i],
            mitigated: false
          });
        } else if (highs[i] < lows[i - 2] && (lows[i - 2] - highs[i]) >= minGap) {
          activeFvgs.push({
            side: 'BEAR',
            bar: i - 1,
            bottom: highs[i],
            top: lows[i - 2],
            mitigated: false
          });
        }
      }
    }

    const curPrice = closes[n - 1];
    const activeBullObs = activeOrderBlocks.filter(b => b.side === 'BULL')
      .sort((a, b) => Math.abs(curPrice - a.mid) - Math.abs(curPrice - b.mid))
      .slice(0, maxOb);
    const activeBearObs = activeOrderBlocks.filter(b => b.side === 'BEAR')
      .sort((a, b) => Math.abs(curPrice - a.mid) - Math.abs(curPrice - b.mid))
      .slice(0, maxOb);
    const activeObs = [...activeBullObs, ...activeBearObs];

    const activeBullFvgs = activeFvgs.filter(g => g.side === 'BULL')
      .sort((a, b) => b.bar - a.bar)
      .slice(0, maxFvg);
    const activeBearFvgs = activeFvgs.filter(g => g.side === 'BEAR')
      .sort((a, b) => b.bar - a.bar)
      .slice(0, maxFvg);
    const selectedFvgs = [...activeBullFvgs, ...activeBearFvgs];

    const recentEvents = structureEvents.slice(-14);
    const lastEv = recentEvents.length > 0 ? recentEvents[recentEvents.length - 1] : null;
    const statusTextKa = trend === 1
      ? `🟢 Bullish სტრუქტურა (${lastEv ? lastEv.type : 'BOS'})`
      : (trend === -1 ? `🔴 Bearish სტრუქტურა (${lastEv ? lastEv.type : 'BOS'})` : '⚪ ნეიტრალური სტრუქტურა');

    return {
      success: true,
      overlay: true,
      params: { swingLength, maxOb, maxFvg, showFvg, showOb, showStructure, showHud },
      trend,
      orderBlocks: activeObs,
      fvgs: selectedFvgs,
      structureEvents: recentEvents,
      allStructureEvents: structureEvents,
      summary: {
        trend,
        curPrice,
        bullObsCount: activeBullObs.length,
        bearObsCount: activeBearObs.length,
        bullFvgsCount: activeBullFvgs.length,
        bearFvgsCount: activeBearFvgs.length,
        nearestBullOb: activeBullObs[0] || null,
        nearestBearOb: activeBearObs[0] || null,
        lastEvent: lastEv,
        statusTextKa
      }
    };
  }

  // =========================================================================
  // 2. AUTO-ANCHORED VWAP (ANCHORED_VWAP): Swing High / Low + Sigma Bands
  // =========================================================================
  function calculateAnchoredVwap(candles, params = {}) {
    if (!Array.isArray(candles) || candles.length < 20) {
      return { success: false, error: 'Insufficient candles (need at least 20)' };
    }
    const n = candles.length;
    const lookback = Math.max(25, Math.min(400, parseInt(params.lookback ?? 120, 10) || 120));
    const showBands = params.showBands !== false;
    const anchorMode = String(params.anchorMode || 'both').toLowerCase();
    const showHud = params.showHud !== false;

    const searchStart = Math.max(0, n - lookback);
    const searchEnd = Math.max(searchStart + 1, n - 2);
    let hiIdx = searchStart;
    let loIdx = searchStart;
    for (let i = searchStart; i <= searchEnd; i++) {
      if (Number(candles[i].high) > Number(candles[hiIdx].high)) hiIdx = i;
      if (Number(candles[i].low) < Number(candles[loIdx].low)) loIdx = i;
    }

    const computeFromAnchor = (anchorIdx) => {
      const vwapLine = new Array(n).fill(null);
      const upper1 = new Array(n).fill(null);
      const lower1 = new Array(n).fill(null);
      const upper2 = new Array(n).fill(null);
      const lower2 = new Array(n).fill(null);
      // Weighted Welford's online algorithm avoids IEEE-754 catastrophic cancellation
      let cumV = 0;
      let mean = 0;
      let m2 = 0;
      for (let i = anchorIdx; i < n; i++) {
        const c = candles[i];
        const tp = (Number(c.high) + Number(c.low) + Number(c.close)) / 3;
        const vol = Math.max(1e-8, Number(c.volume) || 1);
        cumV += vol;
        const delta = tp - mean;
        mean += (vol / cumV) * delta;
        m2 += vol * delta * (tp - mean);
        const variance = cumV > 0 ? Math.max(0, m2 / cumV) : 0;
        const sd = Math.sqrt(variance);
        vwapLine[i] = mean;
        upper1[i] = mean + sd;
        lower1[i] = mean - sd;
        upper2[i] = mean + sd * 2;
        lower2[i] = mean - sd * 2;
      }
      return { anchorIdx, anchorPrice: null, vwap: vwapLine, upper1, lower1, upper2, lower2 };
    };

    const highAnchored = (anchorMode === 'both' || anchorMode === 'high') ? computeFromAnchor(hiIdx) : null;
    if (highAnchored) highAnchored.anchorPrice = Number(candles[hiIdx].high);

    const lowAnchored = (anchorMode === 'both' || anchorMode === 'low') ? computeFromAnchor(loIdx) : null;
    if (lowAnchored) lowAnchored.anchorPrice = Number(candles[loIdx].low);

    // Causal Bounce / Rejection Signals (zero lookahead: anchored strictly to rolling swing known prior to bar i)
    const bounceSignals = new Array(n).fill(false);
    const rejectSignals = new Array(n).fill(false);
    const causalStep = (state, c) => {
      const tp = (Number(c.high) + Number(c.low) + Number(c.close)) / 3;
      const vol = Math.max(1e-8, Number(c.volume) || 1);
      state.cumV += vol;
      state.mean += (vol / state.cumV) * (tp - state.mean);
      return state.mean;
    };
    let causalHiVal = -Infinity;
    let causalLoVal = Infinity;
    let causalHiState = null;
    let causalLoState = null;
    let barsSinceHi = 0;
    let barsSinceLo = 0;
    for (let i = searchStart; i < n; i++) {
      const c = candles[i];
      const hi = Number(c.high);
      const lo = Number(c.low);
      const cl = Number(c.close);
      const op = Number(c.open);
      // Advance causal VWAP states on every bar > anchor (including bars 1..2), gate signals on barsSince >= 3
      const vLo = (causalLoState && barsSinceLo >= 1 && (anchorMode === 'both' || anchorMode === 'low'))
        ? causalStep(causalLoState, c)
        : null;
      const vHi = (causalHiState && barsSinceHi >= 1 && (anchorMode === 'both' || anchorMode === 'high'))
        ? causalStep(causalHiState, c)
        : null;
      if (i >= searchStart + 3) {
        if (vLo !== null && barsSinceLo >= 3) {
          if (lo <= vLo * 1.003 && cl > vLo && cl > op && Number(candles[i - 1].close) >= vLo * 0.992) {
            bounceSignals[i] = true;
          }
        }
        if (vHi !== null && barsSinceHi >= 3) {
          if (hi >= vHi * 0.997 && cl < vHi && cl < op && Number(candles[i - 1].close) <= vHi * 1.008) {
            rejectSignals[i] = true;
          }
        }
      }
      // Update causal anchor state on bar i close for future bars
      if (hi >= causalHiVal || !causalHiState) {
        causalHiVal = hi;
        causalHiState = { cumV: 0, mean: 0 };
        causalStep(causalHiState, c);
        barsSinceHi = 0;
      } else {
        barsSinceHi++;
      }
      if (lo <= causalLoVal || !causalLoState) {
        causalLoVal = lo;
        causalLoState = { cumV: 0, mean: 0 };
        causalStep(causalLoState, c);
        barsSinceLo = 0;
      } else {
        barsSinceLo++;
      }
    }

    const last = n - 1;
    const curClose = Number(candles[last].close);
    const hiNow = highAnchored ? highAnchored.vwap[last] : null;
    const loNow = lowAnchored ? lowAnchored.vwap[last] : null;
    const distHighPct = hiNow ? Math.round(((curClose - hiNow) / hiNow) * 10000) / 100 : null;
    const distLowPct = loNow ? Math.round(((curClose - loNow) / loNow) * 10000) / 100 : null;

    let statusTextKa = '⚓ ფასი VWAP დერეფანშია';
    if (hiNow && loNow) {
      if (curClose > hiNow && curClose > loNow) statusTextKa = '🟢 ფასი ორივე VWAP-ის ზემოთაა (Bullish კონტროლი)';
      else if (curClose < hiNow && curClose < loNow) statusTextKa = '🔴 ფასი ორივე VWAP-ის ქვემოთაა (Bearish წნეხი)';
    }

    return {
      success: true,
      overlay: true,
      params: { lookback, showBands, anchorMode, showHud },
      highAnchored,
      lowAnchored,
      bounceSignals,
      rejectSignals,
      summary: {
        curClose,
        hiAnchorBar: hiIdx,
        hiAnchorPrice: Number(candles[hiIdx].high),
        hiVwapNow: hiNow,
        distHighPct,
        loAnchorBar: loIdx,
        loAnchorPrice: Number(candles[loIdx].low),
        loVwapNow: loNow,
        distLowPct,
        statusTextKa
      }
    };
  }

  // =========================================================================
  // 3. MULTI-TIMEFRAME CONFLUENCE RADAR (MTF_RADAR): 15m • 1h • 4h • 1D • 1W
  // =========================================================================
  function _aggregateCandlesToTf(candles, targetTf) {
    const tfSec = getTfSeconds(targetTf);
    if (!Array.isArray(candles) || candles.length < 10 || !tfSec) return [];
    const baseSec = candles.length >= 2 ? Math.max(60, Number(candles[1].time) - Number(candles[0].time)) : 3600;
    if (tfSec < baseSec) return [];
    if (tfSec === baseSec) return candles;
    const isWeekly = String(targetTf || '').toLowerCase() === '1w';
    const weekOffset = 4 * 86400; // 1970-01-05 Monday 00:00 UTC
    const grouped = [];
    let cur = null;
    for (const c of candles) {
      const t = Number(c.time);
      const bucket = isWeekly
        ? Math.floor(Math.max(0, t - weekOffset) / tfSec) * tfSec + weekOffset
        : Math.floor(t / tfSec) * tfSec;
      if (!cur || cur.time !== bucket) {
        if (cur) grouped.push(cur);
        cur = {
          time: bucket,
          open: Number(c.open),
          high: Number(c.high),
          low: Number(c.low),
          close: Number(c.close),
          volume: Number(c.volume) || 0
        };
      } else {
        cur.high = Math.max(cur.high, Number(c.high));
        cur.low = Math.min(cur.low, Number(c.low));
        cur.close = Number(c.close);
        cur.volume += Number(c.volume) || 0;
      }
    }
    if (cur) grouped.push(cur);
    return grouped;
  }

  function calculateMtfConfluenceRadar(candles, params = {}, mtfCandlesMap = {}) {
    if (!Array.isArray(candles) || candles.length < 25) {
      return { success: false, error: 'Insufficient candles (need at least 25)' };
    }
    const tfs = Array.isArray(params.timeframes) && params.timeframes.length > 0
      ? params.timeframes
      : ['15m', '1h', '4h', '1D', '1W'];
    const currentInterval = String(params.currentInterval || '').trim();

    const rows = [];
    let bullCount = 0;
    let bearCount = 0;
    let overheatedCount = 0;
    let oversoldCount = 0;

    for (const tf of tfs) {
      let tfCandles = null;
      let source = 'LIVE';
      if (mtfCandlesMap && Array.isArray(mtfCandlesMap[tf]) && mtfCandlesMap[tf].length >= 25) {
        tfCandles = mtfCandlesMap[tf];
      } else if (currentInterval && currentInterval.toLowerCase() === tf.toLowerCase()) {
        tfCandles = candles;
        source = 'CHART';
      } else {
        const agg = _aggregateCandlesToTf(candles, tf);
        if (agg.length >= 25) {
          tfCandles = agg;
          source = 'AGG';
        }
      }

      if (!tfCandles || tfCandles.length < 25) {
        rows.push({
          tf,
          ready: false,
          source: 'WAIT',
          trend: 'WAIT',
          rsi: null,
          stretchPct: null,
          tension: 0,
          signalText: 'იტვირთება...'
        });
        continue;
      }

      const tfCloses = getCloses(tfCandles);
      const e21 = ema(tfCloses, 21);
      const e50 = ema(tfCloses, Math.min(50, Math.max(25, tfCloses.length - 1)));
      const r14 = rsi(tfCloses, 14);
      const idx = tfCandles.length - 1;
      const cNow = tfCloses[idx];
      const e21Now = e21[idx];
      const e50Now = e50[idx];
      const rsiNow = r14[idx] !== null ? Math.round(r14[idx] * 10) / 10 : null;

      let trend = 'MIXED';
      if (e21Now !== null && e50Now !== null) {
        if (cNow > e21Now && e21Now >= e50Now) trend = 'BULL';
        else if (cNow < e21Now && e21Now <= e50Now) trend = 'BEAR';
        else if (cNow > e21Now) trend = 'REBOUND';
        else trend = 'PULLBACK';
      }
      if (trend === 'BULL') bullCount++;
      else if (trend === 'BEAR') bearCount++;

      const esd = tfCandles.length >= 30
        ? calculateEmaStretchDivergence(tfCandles, { emaLength: 21, lookback: 150, extremePercentile: 90, signalMode: 'both' })
        : null;
      const stretchPct = esd?.success ? esd.summary.curStretchPct : (e21Now ? Math.round(((cNow - e21Now) / e21Now) * 10000) / 100 : 0);
      const tension = esd?.success ? esd.summary.curTension : 0;
      const stCode = esd?.success ? esd.summary.statusCode : 'NORMAL';

      if (tension >= 80 || stCode === 'SELL_DIV' || stCode === 'DEVELOPING_DIV') overheatedCount++;
      if (tension <= -80 || stCode === 'BUY_DIV' || stCode === 'DEVELOPING_BUY_DIV') oversoldCount++;

      let signalText = trend === 'BULL' ? '🟢 Bull' : (trend === 'BEAR' ? '🔴 Bear' : '🟡 Mix');
      if (stCode === 'SELL_DIV') signalText = '🔴 SELL DIV';
      else if (stCode === 'DEVELOPING_DIV') signalText = '🟠 DIV მზადდ.';
      else if (stCode === 'EXTREME_STRETCH') signalText = '⚠️ TP1 ზონა';
      else if (stCode === 'BUY_DIV') signalText = '🟢 BUY DIV';
      else if (stCode === 'DEVELOPING_BUY_DIV') signalText = '💎 BUY მზადდ.';
      else if (stCode === 'OVERSOLD_STRETCH') signalText = '💎 DIP1 ზონა';

      rows.push({
        tf,
        ready: true,
        source,
        trend,
        rsi: rsiNow,
        stretchPct,
        tension,
        statusCode: stCode,
        signalText
      });
    }

    const readyCount = rows.filter(r => r.ready).length;
    let biasKa = '⚖️ შერეული ფონი';
    if (overheatedCount >= 2) biasKa = `🔴 გადახურება ${overheatedCount} TF-ზე!`;
    else if (oversoldCount >= 2) biasKa = `💎 ფსკერი ${oversoldCount} TF-ზე!`;
    else if (bullCount >= Math.max(3, Math.ceil(readyCount * 0.6))) biasKa = `🟢 მყარი Bull კონფლუენსი (${bullCount}/${readyCount})`;
    else if (bearCount >= Math.max(3, Math.ceil(readyCount * 0.6))) biasKa = `🔴 მყარი Bear კონფლუენსი (${bearCount}/${readyCount})`;

    return {
      success: true,
      overlay: true,
      params: { timeframes: tfs },
      rows,
      summary: {
        readyCount,
        bullCount,
        bearCount,
        overheatedCount,
        oversoldCount,
        biasKa
      }
    };
  }

  // =========================================================================
  // 4. CVD & WHALE ABSORPTION (CVD_ABSORPTION): Sub-pane + Main Badges
  // =========================================================================
  function calculateCvdAbsorption(candles, params = {}) {
    if (!Array.isArray(candles) || candles.length < 20) {
      return { success: false, error: 'Insufficient candles (need at least 20)' };
    }
    const n = candles.length;
    const emaLength = Math.max(5, Math.min(100, parseInt(params.emaLength ?? 20, 10) || 20));
    const showOnMainChart = params.showOnMainChart !== false;

    const opens = candles.map(c => Number(c.open));
    const highs = candles.map(c => Number(c.high));
    const lows = candles.map(c => Number(c.low));
    const closes = getCloses(candles);
    const vols = getVolumes(candles);
    const volSma = sma(vols, 20);

    const delta = new Array(n).fill(0);
    const cvd = new Array(n).fill(0);
    let runningCvd = 0;

    for (let i = 0; i < n; i++) {
      const rng = Math.max(0, highs[i] - lows[i]);
      const v = Math.max(0, vols[i] || 0);
      const buyFrac = rng > 0
        ? Math.max(0.05, Math.min(0.95, (closes[i] - lows[i]) / rng))
        : (closes[i] >= opens[i] ? 0.65 : 0.35);
      const d = v * (2 * buyFrac - 1);
      delta[i] = d;
      runningCvd += d;
      cvd[i] = runningCvd;
    }

    const cvdEma = ema(cvd, emaLength);
    const whaleBuy = new Array(n).fill(false);
    const whaleSell = new Array(n).fill(false);

    // Causal Pivot-based CVD Divergence + High-Volume Absorption Detection
    const swingHighs = [];
    const swingLows = [];
    let lastBuyBar = -999;
    let lastSellBar = -999;

    for (let i = 10; i < n; i++) {
      const rng = Math.max(1e-8, highs[i] - lows[i]);
      const lowerWick = Math.min(opens[i], closes[i]) - lows[i];
      const upperWick = highs[i] - Math.max(opens[i], closes[i]);
      const avgV = volSma[i] && volSma[i] > 0 ? volSma[i] : vols[i];
      const volRatio = avgV > 0 ? vols[i] / avgV : 1;

      // Absorption candle: huge volume + strong opposing wick + delta disagrees with candle direction or strong absorption
      if (i - lastBuyBar >= 6 && volRatio >= 1.45 && lowerWick >= rng * 0.38 && delta[i] > 0) {
        whaleBuy[i] = true;
        lastBuyBar = i;
      } else if (i - lastSellBar >= 6 && volRatio >= 1.45 && upperWick >= rng * 0.38 && delta[i] < 0) {
        whaleSell[i] = true;
        lastSellBar = i;
      }

      // Causal 2-bar pivot CVD divergence
      const p = i - 2;
      if (p >= 6) {
        const isPH = highs[p] > highs[p - 1] && highs[p] > highs[p - 2] && highs[p] > highs[p + 1] && highs[p] > highs[p + 2];
        const isPL = lows[p] < lows[p - 1] && lows[p] < lows[p - 2] && lows[p] < lows[p + 1] && lows[p] < lows[p + 2];
        if (isPH) {
          for (let k = swingHighs.length - 1; k >= 0; k--) {
            const prev = swingHighs[k];
            const dist = p - prev.bar;
            if (dist < 4) continue;
            if (dist > 45) break;
            if (highs[p] >= prev.price * 0.998 && cvd[p] < prev.cvd && i - lastSellBar >= 6) {
              whaleSell[i] = true;
              lastSellBar = i;
              break;
            }
          }
          swingHighs.push({ bar: p, price: highs[p], cvd: cvd[p] });
          if (swingHighs.length > 16) swingHighs.shift();
        }
        if (isPL) {
          for (let k = swingLows.length - 1; k >= 0; k--) {
            const prev = swingLows[k];
            const dist = p - prev.bar;
            if (dist < 4) continue;
            if (dist > 45) break;
            if (lows[p] <= prev.price * 1.002 && cvd[p] > prev.cvd && i - lastBuyBar >= 6) {
              whaleBuy[i] = true;
              lastBuyBar = i;
              break;
            }
          }
          swingLows.push({ bar: p, price: lows[p], cvd: cvd[p] });
          if (swingLows.length > 16) swingLows.shift();
        }
      }
    }

    const last = n - 1;
    const netDeltaPct = Math.round(((delta[last] || 0) / Math.max(1e-8, volSma[last] || vols[last] || 1)) * 100);
    const cvdTrend = (cvdEma[last] !== null && cvd[last] >= cvdEma[last]) ? 'BULL' : 'BEAR';

    return {
      success: true,
      overlay: false,
      params: { emaLength, showOnMainChart },
      cvd,
      delta,
      cvdEma,
      whaleBuy,
      whaleSell,
      plots: [
        { name: 'CVD', series: cvd, color: '#06b6d4', width: 2.0 },
        { name: 'CVD EMA', series: cvdEma, color: '#f59e0b', width: 1.3 }
      ],
      hlines: [],
      shapes: [
        { conditions: whaleBuy, shape: 'triangleup', location: 'bottom', color: '#10b981', text: 'WHALE BUY' },
        { conditions: whaleSell, shape: 'triangledown', location: 'top', color: '#ef4444', text: 'WHALE SELL' }
      ],
      summary: {
        curCvd: cvd[last],
        curDelta: delta[last],
        netDeltaPct,
        cvdTrend,
        totalWhaleBuys: whaleBuy.filter(Boolean).length,
        totalWhaleSells: whaleSell.filter(Boolean).length
      }
    };
  }

  // =========================================================================
  // 5. VOLATILITY SQUEEZE & OI EXPLOSION RADAR (VOL_SQUEEZE)
  // =========================================================================
  function calculateVolatilitySqueeze(candles, params = {}, futuresMetrics = null) {
    if (!Array.isArray(candles) || candles.length < 30) {
      return { success: false, error: 'Insufficient candles (need at least 30)' };
    }
    const n = candles.length;
    const length = Math.max(10, Math.min(50, parseInt(params.length ?? 20, 10) || 20));
    const bbMult = Number(params.bbMult ?? 2.0) || 2.0;
    const kcMult = Number(params.kcMult ?? 1.5) || 1.5;
    const showOnMainChart = params.showOnMainChart !== false;

    const highs = candles.map(c => Number(c.high));
    const lows = candles.map(c => Number(c.low));
    const closes = getCloses(candles);

    const bb = bollingerBands(closes, length, bbMult);
    const kc = keltnerChannels(candles, length, kcMult, length);
    const hh = highest(highs, length);
    const ll = lowest(lows, length);
    const smaC = sma(closes, length);

    const rawDiff = new Array(n).fill(null);
    for (let i = 0; i < n; i++) {
      if (hh[i] === null || ll[i] === null || smaC[i] === null) continue;
      const mid = (((hh[i] + ll[i]) / 2) + smaC[i]) / 2;
      rawDiff[i] = closes[i] - mid;
    }

    // Linear regression value at end of window of length `length` (normalized % of price)
    const momentum = new Array(n).fill(null);
    for (let i = length * 2; i < n; i++) {
      let sumX = 0, sumY = 0, sumXY = 0, sumXX = 0, cnt = 0;
      for (let k = 0; k < length; k++) {
        const y = rawDiff[i - length + 1 + k];
        if (y === null || isNaN(y)) continue;
        sumX += k;
        sumY += y;
        sumXY += k * y;
        sumXX += k * k;
        cnt++;
      }
      if (cnt >= Math.floor(length * 0.7)) {
        const denom = cnt * sumXX - sumX * sumX;
        const slope = denom !== 0 ? (cnt * sumXY - sumX * sumY) / denom : 0;
        const intercept = (sumY - slope * sumX) / cnt;
        const val = intercept + slope * (length - 1);
        momentum[i] = Math.round(((val / Math.max(1e-8, closes[i])) * 100) * 1000) / 1000;
      }
    }

    const squeezeOn = new Array(n).fill(false);
    const firedUp = new Array(n).fill(false);
    const firedDown = new Array(n).fill(false);
    let consecSqueeze = 0;
    const consecSeries = new Array(n).fill(0);

    for (let i = length; i < n; i++) {
      const bU = bb.upper[i], bL = bb.lower[i];
      const kU = kc.upper[i], kL = kc.lower[i];
      if (bU !== null && bL !== null && kU !== null && kL !== null) {
        const inSq = bL > kL && bU < kU;
        squeezeOn[i] = inSq;
        if (inSq) {
          consecSqueeze++;
        } else {
          if (i > 0 && squeezeOn[i - 1] && consecSqueeze >= 3 && momentum[i] !== null) {
            if (momentum[i] >= 0) firedUp[i] = true;
            else firedDown[i] = true;
          }
          consecSqueeze = 0;
        }
        consecSeries[i] = consecSqueeze;
      }
    }

    // Futures Open Interest buildup check during active squeeze
    let oiChangePct = null;
    let oiBuildup = false;
    const oiList = futuresMetrics && Array.isArray(futuresMetrics.openInterest) ? futuresMetrics.openInterest : [];
    if (oiList.length >= 10) {
      const recentOi = Number(oiList[oiList.length - 1].oi || oiList[oiList.length - 1].oiValue || 0);
      const lookIdx = Math.max(0, oiList.length - 1 - Math.max(6, Math.min(24, consecSeries[n - 1] || 10)));
      const prevOi = Number(oiList[lookIdx].oi || oiList[lookIdx].oiValue || 0);
      if (recentOi > 0 && prevOi > 0) {
        oiChangePct = Math.round(((recentOi - prevOi) / prevOi) * 10000) / 100;
        if (oiChangePct >= 1.5 && squeezeOn[n - 1]) oiBuildup = true;
      }
    }

    const last = n - 1;
    const isSqNow = squeezeOn[last];
    const momNow = momentum[last] ?? 0;
    const sqBarsNow = consecSeries[last] || 0;
    let statusTextKa = isSqNow
      ? (oiBuildup ? `💣 SUPER SQUEEZE (${sqBarsNow} ბარი • OI +${oiChangePct}%)` : `🔥 ზამბარა იკუმშება (${sqBarsNow} ბარი)`)
      : (firedUp[last] ? '🚀 SQUEEZE გასროლა ზემოთ!' : (firedDown[last] ? '💥 SQUEEZE გასროლა ქვემოთ!' : (momNow >= 0 ? '🟢 იმპულსი ზემოთ' : '🔴 იმპულსი ქვემოთ')));

    return {
      success: true,
      overlay: false,
      params: { length, bbMult, kcMult, showOnMainChart },
      squeezeOn,
      consecSeries,
      momentum,
      firedUp,
      firedDown,
      oiBuildup,
      oiChangePct,
      plots: [{ name: 'Momentum', series: momentum, color: '#38bdf8', width: 1.5 }],
      hlines: [{ value: 0, color: '#64748b', label: '0', dashed: true }],
      shapes: [
        { conditions: firedUp, shape: 'triangleup', location: 'top', color: '#10b981', text: 'SQUEEZE UP' },
        { conditions: firedDown, shape: 'triangledown', location: 'bottom', color: '#ef4444', text: 'SQUEEZE DOWN' }
      ],
      summary: {
        squeezeNow: isSqNow,
        squeezeBars: sqBarsNow,
        momNow,
        oiBuildup,
        oiChangePct,
        statusTextKa
      }
    };
  }

  // =========================================================================
  // MARKET CIPHER SUITE: MC_A, MC_B, MC_SR, MC_DBSI
  // =========================================================================
  function _calcCipherMfiWave(candles, mfiLen = 60, mfiMult = 150, posY = 2.5) {
    const raw = candles.map(c => {
      const hi = Number(c.high), lo = Number(c.low), op = Number(c.open), cl = Number(c.close);
      const rng = Math.max(1e-12, hi - lo);
      return ((cl - op) / rng) * mfiMult;
    });
    const sm = sma(raw, mfiLen);
    return sm.map(v => (v !== null && !isNaN(v)) ? (v - posY) : null);
  }

  function _calcWaveTrendCore(candles, chLen = 9, avgLen = 12, maLen = 4) {
    const hlc3 = getHLC3(candles);
    const esa = ema(hlc3, chLen);
    const absDiff = hlc3.map((v, i) => (esa[i] !== null ? Math.abs(v - esa[i]) : null));
    const de = ema(absDiff, chLen);
    const ci = hlc3.map((v, i) => {
      if (esa[i] === null || de[i] === null || de[i] <= 1e-12) return 0;
      return (v - esa[i]) / (0.015 * de[i]);
    });
    const wt1 = ema(ci, avgLen);
    const wt2 = sma(wt1, maLen);
    return { wt1, wt2 };
  }

  function calculateMarketCipherA(candles, params = {}) {
    if (!Array.isArray(candles) || candles.length < 40) {
      return { success: false, overlay: true, error: 'Not enough candles for Market Cipher A' };
    }
    const showRibbon = params.showRibbon !== false;
    const showHud = params.showHud !== false;
    const closes = getCloses(candles);
    const n = candles.length;
    const emaPeriods = [5, 11, 15, 18, 21, 25, 29, 34];
    const emas = {};
    for (const p of emaPeriods) emas[p] = ema(closes, p);

    const { wt1, wt2 } = _calcWaveTrendCore(candles, 9, 12, 3);
    const rsi14 = rsi(closes, 14);
    const mfiWave = _calcCipherMfiWave(candles, 60, 150, 2.5);

    const ribbonBull = new Array(n).fill(true);
    const greenDot = new Array(n).fill(false);
    const blueTriangle = new Array(n).fill(false);
    const redDiamond = new Array(n).fill(false);
    const yellowX = new Array(n).fill(false);
    const bloodDiamond = new Array(n).fill(false);

    for (let i = 1; i < n; i++) {
      const e5 = emas[5][i], e11 = emas[11][i], e21 = emas[21][i], e34 = emas[34][i];
      const pe5 = emas[5][i - 1], pe11 = emas[11][i - 1];
      if (e5 !== null && e34 !== null) {
        ribbonBull[i] = e5 >= e34;
      }

      const w1 = wt1[i], w2 = wt2[i], pw1 = wt1[i - 1], pw2 = wt2[i - 1];
      const wtUp = w1 !== null && w2 !== null && pw1 !== null && pw2 !== null && pw1 <= pw2 && w1 > w2;
      const wtDn = w1 !== null && w2 !== null && pw1 !== null && pw2 !== null && pw1 >= pw2 && w1 < w2;
      const mf = mfiWave[i] ?? 0;
      const prevMf = mfiWave[i - 1] ?? mf;
      const rVal = rsi14[i] ?? 50;

      // Yellow X: Overextended euphoria / whale manipulation warning (upper wick exhaustion or MFI divergence)
      const c = candles[i];
      const rng = Math.max(1e-12, c.high - c.low);
      const upWickRatio = (c.high - Math.max(c.open, c.close)) / rng;
      const isYellowX = (rVal >= 66 && (w2 ?? 0) >= 42 && (mf < prevMf || upWickRatio >= 0.38)) ||
                        (rVal >= 74 && (w1 ?? 0) >= 53);
      yellowX[i] = isYellowX;

      // Red Diamond: Bearish cross in elevated zone; Blood Diamond if paired with Yellow X / negative MFI
      if (wtDn && (w2 ?? 0) >= 20) {
        if (isYellowX || yellowX[i - 1] || rVal >= 64 || mf < 0) {
          bloodDiamond[i] = true;
        } else {
          redDiamond[i] = true;
        }
      } else if (isYellowX && e5 !== null && pe5 !== null && e5 < pe5 && (w2 ?? 0) >= 35) {
        bloodDiamond[i] = true;
      }

      // Blue Triangle: Oversold bearish momentum slowing & turning upward
      if (wtUp && (w2 ?? 0) <= -20 && e5 !== null && pe5 !== null && c.close >= c.open) {
        blueTriangle[i] = true;
      }

      // Green Dot: Bullish continuation or EMA ribbon cross-up with supportive Money Flow
      const ema5CrossUp11 = e5 !== null && e11 !== null && pe5 !== null && pe11 !== null && pe5 <= pe11 && e5 > e11;
      if ((ema5CrossUp11 && (mf > -2 || (w2 ?? 0) < 25)) || (wtUp && (w2 ?? 0) <= 5 && e21 !== null && e34 !== null && e21 >= e34 && mf > 0)) {
        if (!blueTriangle[i]) greenDot[i] = true;
      }
    }

    const last = n - 1;
    let lastSignal = 'ნეიტრალური';
    for (let i = last; i >= Math.max(0, last - 25); i--) {
      if (bloodDiamond[i]) { lastSignal = '🩸♦️ Blood Diamond'; break; }
      if (yellowX[i]) { lastSignal = '⚠️ Yellow X (Whale Danger)'; break; }
      if (redDiamond[i]) { lastSignal = '♦️ Red Diamond'; break; }
      if (blueTriangle[i]) { lastSignal = '🔷 Blue Triangle'; break; }
      if (greenDot[i]) { lastSignal = '🟢 Green Dot'; break; }
    }
    const curBull = ribbonBull[last];
    const biasKa = curBull ? '🟢 Bullish EMA ლენტი' : '🔴 Bearish EMA ლენტი';

    return {
      success: true,
      overlay: true,
      params: { showRibbon, showHud },
      emaPeriods,
      emas,
      ribbonBull,
      greenDot,
      blueTriangle,
      redDiamond,
      yellowX,
      bloodDiamond,
      wt1,
      wt2,
      mfiWave,
      summary: {
        curRibbonBull: curBull,
        lastSignalText: lastSignal,
        biasKa,
        totalBloodDiamonds: bloodDiamond.filter(Boolean).length,
        totalYellowX: yellowX.filter(Boolean).length,
        totalGreenDots: greenDot.filter(Boolean).length
      }
    };
  }

  function calculateMarketCipherB(candles, params = {}) {
    if (!Array.isArray(candles) || candles.length < 35) {
      return { success: false, overlay: false, error: 'Not enough candles for Market Cipher B' };
    }
    const wtChannelLen = Math.max(3, Number(params.wtChannelLen || 9));
    const wtAvgLen = Math.max(3, Number(params.wtAvgLen || 12));
    const wtMaLen = Math.max(2, Number(params.wtMaLen || 4));
    const obLevel = params.obLevel !== undefined && params.obLevel !== null ? Number(params.obLevel) : 53;
    const osLevel = params.osLevel !== undefined && params.osLevel !== null ? Number(params.osLevel) : -53;
    const mfiLen = Math.max(10, Number(params.mfiLen || 60));
    const showOnMainChart = params.showOnMainChart !== false;

    const n = candles.length;
    const closes = getCloses(candles);
    const { wt1, wt2 } = _calcWaveTrendCore(candles, wtChannelLen, wtAvgLen, wtMaLen);
    const wtVwap = wt1.map((v, i) => (v !== null && wt2[i] !== null) ? (v - wt2[i]) : null);
    const mfiWave = _calcCipherMfiWave(candles, mfiLen, 150, 2.5);
    const srsi = stochRsi(closes, 14, 14, 3, 3);
    // Center StochRSI around 0 (-50..+50) * 1.2 so it shares WaveTrend coordinate space smoothly
    const stochKCentered = srsi.k.map(v => (v !== null && !isNaN(v)) ? (v - 50) * 1.2 : null);
    const stochDCentered = srsi.d.map(v => (v !== null && !isNaN(v)) ? (v - 50) * 1.2 : null);

    const greenDot = new Array(n).fill(false);
    const redDot = new Array(n).fill(false);
    const goldDot = new Array(n).fill(false);
    const divergences = [];

    // Track confirmed WT2 pivots for causal Bullish/Bearish divergences
    const swing = 4;
    let lastWtLow = null;
    let lastWtHigh = null;
    let recentAnchorBar = -100;
    let recentAnchorVal = 0;

    for (let i = 1; i < n; i++) {
      const w1 = wt1[i], w2 = wt2[i], pw1 = wt1[i - 1], pw2 = wt2[i - 1];
      if (w2 !== null && w2 <= -60) {
        recentAnchorBar = i;
        recentAnchorVal = w2;
      }

      if (w1 !== null && w2 !== null && pw1 !== null && pw2 !== null) {
        const crossUp = pw1 <= pw2 && w1 > w2;
        const crossDn = pw1 >= pw2 && w1 < w2;
        const mf = mfiWave[i] ?? 0;

        if (crossUp && w2 <= osLevel) {
          greenDot[i] = true;
          // Gold Dot: Anchor wave + Trigger cross OR green dot with Money Flow confluence
          if ((i - recentAnchorBar <= 18 && w2 > recentAnchorVal && w2 <= -15) || mf > 0) {
            goldDot[i] = true;
          }
        } else if (crossUp && (i - recentAnchorBar <= 18) && w2 > recentAnchorVal && w2 <= -15 && mf > -4) {
          // Trigger Wave Gold Buy above anchor
          goldDot[i] = true;
        }

        if (crossDn && w2 >= obLevel) {
          redDot[i] = true;
        }
      }

      // Causal WT2 Divergence confirmation at p = i - swing
      const p = i - swing;
      if (p >= swing + 10 && wt2[p] !== null) {
        let isL = true, isH = true;
        for (let k = p - swing; k <= p + swing; k++) {
          if (k === p) continue;
          if (wt2[k] === null) { isL = false; isH = false; break; }
          if (wt2[k] < wt2[p]) isL = false;
          if (wt2[k] > wt2[p]) isH = false;
        }
        if (isL && wt2[p] <= -20) {
          if (lastWtLow && (p - lastWtLow.bar) >= 5 && (p - lastWtLow.bar) <= 55) {
            if (candles[p].low < lastWtLow.priceLow && wt2[p] > lastWtLow.wtVal) {
              divergences.push({ side: 'BULL', barA: lastWtLow.bar, valA: lastWtLow.wtVal, barB: p, valB: wt2[p], confirmBar: i });
              if (greenDot[i] || (wt1[i] !== null && wt2[i] !== null && wt1[i] > wt2[i])) goldDot[i] = true;
            }
          }
          lastWtLow = { bar: p, wtVal: wt2[p], priceLow: candles[p].low };
        }
        if (isH && wt2[p] >= 20) {
          if (lastWtHigh && (p - lastWtHigh.bar) >= 5 && (p - lastWtHigh.bar) <= 55) {
            if (candles[p].high > lastWtHigh.priceHigh && wt2[p] < lastWtHigh.wtVal) {
              divergences.push({ side: 'BEAR', barA: lastWtHigh.bar, valA: lastWtHigh.wtVal, barB: p, valB: wt2[p], confirmBar: i });
            }
          }
          lastWtHigh = { bar: p, wtVal: wt2[p], priceHigh: candles[p].high };
        }
      }
    }

    const last = n - 1;
    const curMfi = mfiWave[last] ?? 0;
    const curWt1 = wt1[last] ?? 0;
    const curWt2 = wt2[last] ?? 0;
    const curVwap = wtVwap[last] ?? 0;
    const statusTextKa = goldDot[last]
      ? '🌟 GOLD BUY (Anchor+MFI კონფლუენსი!)'
      : (greenDot[last] ? '🟢 Green Dot (შემობრუნება ქვემოდან)' : (redDot[last] ? '🔴 Red Dot (გადახურება!)' : (curMfi >= 0 ? '💚 Money Flow შემოდინება' : '❤️ Money Flow გადინება')));

    return {
      success: true,
      overlay: false,
      params: { wtChannelLen, wtAvgLen, wtMaLen, obLevel, osLevel, mfiLen, showOnMainChart },
      wt1,
      wt2,
      wtVwap,
      mfiWave,
      stochK: srsi.k,
      stochD: srsi.d,
      stochKCentered,
      stochDCentered,
      greenDot,
      redDot,
      goldDot,
      divergences: divergences.slice(-10),
      plots: [
        { name: 'WT1', series: wt1, color: '#7dd3fc', width: 1.8 },
        { name: 'WT2', series: wt2, color: '#2563eb', width: 1.5 },
        { name: 'VWAP', series: wtVwap, color: '#facc15', width: 1.3 }
      ],
      hlines: [
        { value: 60, color: 'rgba(239, 68, 68, 0.55)', label: '+60', dashed: true },
        { value: obLevel, color: 'rgba(239, 68, 68, 0.35)', label: `+${obLevel}`, dashed: true },
        { value: 0, color: 'rgba(148, 163, 184, 0.45)', label: '0', dashed: true },
        { value: osLevel, color: 'rgba(16, 185, 129, 0.35)', label: `${osLevel}`, dashed: true },
        { value: -60, color: 'rgba(16, 185, 129, 0.55)', label: '-60', dashed: true }
      ],
      shapes: [
        { conditions: goldDot, shape: 'diamond', location: 'bottom', color: '#facc15', text: 'GOLD BUY' },
        { conditions: greenDot, shape: 'circle', location: 'bottom', color: '#10b981', text: 'GREEN DOT' },
        { conditions: redDot, shape: 'circle', location: 'top', color: '#ef4444', text: 'RED DOT' }
      ],
      summary: {
        curWt1,
        curWt2,
        curVwap,
        curMfi,
        totalGreenDots: greenDot.filter(Boolean).length,
        totalRedDots: redDot.filter(Boolean).length,
        totalGoldDots: goldDot.filter(Boolean).length,
        statusTextKa
      }
    };
  }

  function calculateMarketCipherSR(candles, params = {}) {
    if (!Array.isArray(candles) || candles.length < 25) {
      return { success: false, overlay: true, error: 'Not enough candles for Market Cipher SR' };
    }
    const pivotLen = Math.max(3, Math.min(20, Number(params.pivotLen || 8)));
    const showHud = params.showHud !== false;
    const n = candles.length;

    // 1. Session VWAP (resets on daily UTC boundary)
    const sessionVwap = new Array(n).fill(null);
    let cumPv = 0;
    let cumV = 0;
    let curDay = null;
    for (let i = 0; i < n; i++) {
      const c = candles[i];
      const t = Number(c.time || 0);
      const dayBucket = t > 0 ? Math.floor(t / 86400) : 0;
      if (curDay === null || dayBucket !== curDay) {
        curDay = dayBucket;
        cumPv = 0;
        cumV = 0;
      }
      const typ = (Number(c.high) + Number(c.low) + Number(c.close)) / 3;
      const vol = Math.max(0, Number(c.volume) || 1);
      cumPv += typ * vol;
      cumV += vol;
      sessionVwap[i] = cumV > 0 ? (cumPv / cumV) : typ;
    }

    // 2. Causal stepped Support & Resistance lines (updates at i = p + pivotLen)
    const supportLine = new Array(n).fill(null);
    const resistanceLine = new Array(n).fill(null);
    let curSup = null;
    let curRes = null;
    const supportLevels = [];
    const resistanceLevels = [];

    for (let i = 0; i < n; i++) {
      const p = i - pivotLen;
      if (p >= pivotLen) {
        let isL = true, isH = true;
        for (let k = p - pivotLen; k <= p + pivotLen; k++) {
          if (k === p) continue;
          if (candles[k].low < candles[p].low) isL = false;
          if (candles[k].high > candles[p].high) isH = false;
        }
        if (isL) {
          curSup = candles[p].low;
          supportLevels.push({ bar: p, price: curSup });
        }
        if (isH) {
          curRes = candles[p].high;
          resistanceLevels.push({ bar: p, price: curRes });
        }
      }
      supportLine[i] = curSup;
      resistanceLine[i] = curRes;
    }

    const lastClose = candles[n - 1].close;
    const curVwap = sessionVwap[n - 1];
    const aboveVwap = curVwap !== null && lastClose >= curVwap;
    const statusTextKa = aboveVwap
      ? '🟢 Session VWAP-ის ზემოთ (Bullish დღე)'
      : '🔴 Session VWAP-ის ქვემოთ (Bearish დღე)';

    return {
      success: true,
      overlay: true,
      params: { pivotLen, showHud },
      sessionVwap,
      supportLine,
      resistanceLine,
      supportLevels: supportLevels.slice(-4),
      resistanceLevels: resistanceLevels.slice(-4),
      summary: {
        curVwap,
        curSupport: curSup,
        curResistance: curRes,
        aboveVwap,
        statusTextKa
      }
    };
  }

  function calculateMarketCipherDBSI(candles, params = {}) {
    if (!Array.isArray(candles) || candles.length < 60) {
      return { success: false, overlay: true, error: 'Not enough candles for Market Cipher DBSI' };
    }
    const showHud = params.showHud !== false;
    const n = candles.length;
    const closes = getCloses(candles);
    const highs = getHighs(candles);
    const lows = getLows(candles);
    const vols = getVolumes(candles);

    const ema5 = ema(closes, 5), ema9 = ema(closes, 9), ema13 = ema(closes, 13);
    const ema21 = ema(closes, 21), ema34 = ema(closes, 34), ema50 = ema(closes, 50);
    const ema100 = ema(closes, 100), ema200 = ema(closes, 200);
    const sma10 = sma(closes, 10), sma20 = sma(closes, 20), sma50 = sma(closes, 50);
    const rsi7 = rsi(closes, 7), rsi14 = rsi(closes, 14), rsi21 = rsi(closes, 21);
    const macdFast = macd(closes, 6, 13, 5);
    const macdStd = macd(closes, 12, 26, 9);
    const stoch14 = stochastic(candles, 14, 3, 3);
    const srsi = stochRsi(closes, 14, 14, 3, 3);
    const cci14 = cci(candles, 14), cci20 = cci(candles, 20);
    const wr14 = williamsR(candles, 14);
    const adx14 = adx(candles, 14);
    const mfi14 = mfi(candles, 14);
    const cmf20 = cmf(candles, 20);
    const ao = awesomeOscillator(candles);
    const roc5 = roc(closes, 5), roc12 = roc(closes, 12);
    const obvLine = obv(candles), obvEma = ema(obvLine, 20);
    const { wt1, wt2 } = _calcWaveTrendCore(candles, 9, 12, 4);
    const mfiWave = _calcCipherMfiWave(candles, 60, 150, 2.5);
    const volSma = sma(vols, 20);

    const bullScore = new Array(n).fill(0);
    const bearScore = new Array(n).fill(0);
    const dominantSide = new Array(n).fill('NEUTRAL');

    for (let i = 1; i < n; i++) {
      let b = 0, s = 0;
      const cl = closes[i], pcl = closes[i - 1];
      const op = candles[i].open;

      // 34 core momentum/trend indicators evaluated inline (zero per-bar array allocation)
      if (cl > op) b++; else if (cl < op) s++;
      if (cl > pcl) b++; else if (cl < pcl) s++;
      if (ema5[i] !== null) { if (cl > ema5[i]) b++; else if (cl < ema5[i]) s++; }
      if (ema9[i] !== null) { if (cl > ema9[i]) b++; else if (cl < ema9[i]) s++; }
      if (ema13[i] !== null) { if (cl > ema13[i]) b++; else if (cl < ema13[i]) s++; }
      if (ema21[i] !== null) { if (cl > ema21[i]) b++; else if (cl < ema21[i]) s++; }
      if (ema34[i] !== null) { if (cl > ema34[i]) b++; else if (cl < ema34[i]) s++; }
      if (ema50[i] !== null) { if (cl > ema50[i]) b++; else if (cl < ema50[i]) s++; }
      if (ema5[i] !== null && ema21[i] !== null) { if (ema5[i] > ema21[i]) b++; else if (ema5[i] < ema21[i]) s++; }
      if (ema9[i] !== null && ema34[i] !== null) { if (ema9[i] > ema34[i]) b++; else if (ema9[i] < ema34[i]) s++; }
      if (ema21[i] !== null && ema50[i] !== null) { if (ema21[i] > ema50[i]) b++; else if (ema21[i] < ema50[i]) s++; }
      if (sma10[i] !== null) { if (cl > sma10[i]) b++; else if (cl < sma10[i]) s++; }
      if (sma20[i] !== null) { if (cl > sma20[i]) b++; else if (cl < sma20[i]) s++; }
      if (sma50[i] !== null) { if (cl > sma50[i]) b++; else if (cl < sma50[i]) s++; }
      if (ema100[i] !== null) { if (cl > ema100[i]) b++; else if (cl < ema100[i]) s++; }
      if (ema200[i] !== null) { if (cl > ema200[i]) b++; else if (cl < ema200[i]) s++; }
      const r7 = rsi7[i] ?? 50; if (r7 > 52) b++; else if (r7 < 48) s++;
      const r14 = rsi14[i] ?? 50; if (r14 > 52) b++; else if (r14 < 48) s++;
      const r21 = rsi21[i] ?? 50; if (r21 > 51) b++; else if (r21 < 49) s++;
      if (rsi14[i] !== null && rsi14[i - 1] !== null) { if (rsi14[i] > rsi14[i - 1]) b++; else if (rsi14[i] < rsi14[i - 1]) s++; }
      const mhStd = macdStd.hist[i] ?? 0; if (mhStd > 0) b++; else if (mhStd < 0) s++;
      const mlStd = macdStd.macd[i] ?? 0, msStd = macdStd.signal[i] ?? 0;
      if (mlStd > msStd) b++; else if (mlStd < msStd) s++;
      const mhFast = macdFast.hist[i] ?? 0; if (mhFast > 0) b++; else if (mhFast < 0) s++;
      const sk14 = stoch14.k[i] ?? 50, sd14 = stoch14.d[i] ?? 50;
      if (sk14 > sd14) b++; else if (sk14 < sd14) s++;
      const srk = srsi.k[i] ?? 50, srd = srsi.d[i] ?? 50;
      if (srk > srd) b++; else if (srk < srd) s++;
      const c14 = cci14[i] ?? 0; if (c14 > 0) b++; else if (c14 < 0) s++;
      const c20 = cci20[i] ?? 0; if (c20 > 0) b++; else if (c20 < 0) s++;
      const w14 = wr14[i] ?? -50; if (w14 > -45) b++; else if (w14 < -55) s++;
      if (adx14.plusDI[i] !== null && adx14.minusDI[i] !== null) {
        if (adx14.plusDI[i] > adx14.minusDI[i]) b++;
        else if (adx14.minusDI[i] > adx14.plusDI[i]) s++;
      }
      const m14 = mfi14[i] ?? 50; if (m14 > 52) b++; else if (m14 < 48) s++;
      const cm20 = cmf20[i] ?? 0; if (cm20 > 0) b++; else if (cm20 < 0) s++;
      const aoVal = ao[i] ?? 0; if (aoVal > 0) b++; else if (aoVal < 0) s++;
      const r5 = roc5[i] ?? 0, r12 = roc12[i] ?? 0;
      if (r5 > 0 && r12 > 0) b++; else if (r5 < 0 && r12 < 0) s++;
      const wtA = wt1[i] ?? 0, wtB = wt2[i] ?? 0;
      if (wtA > wtB && (mfiWave[i] ?? -1) > 0) b++;
      if (wtA < wtB && (mfiWave[i] ?? 1) < 0) s++;

      // Bonus / negative baseline shift (-5..34 scale matching official DBSI)
      const obvBull = obvLine[i] > (obvEma[i] ?? obvLine[i]) && vols[i] >= (volSma[i] || 0) * 0.85;
      const obvBear = obvLine[i] < (obvEma[i] ?? obvLine[i]) && vols[i] >= (volSma[i] || 0) * 0.85;
      if (obvBear && b < 10) b -= 3;
      if (obvBull && s < 10) s -= 3;
      if (highs[i] > highs[i - 1] && cl < lows[i - 1]) b -= 2;
      if (lows[i] < lows[i - 1] && cl > highs[i - 1]) s -= 2;

      bullScore[i] = Math.max(-5, Math.min(34, b));
      bearScore[i] = Math.max(-5, Math.min(34, s));
      dominantSide[i] = bullScore[i] > bearScore[i] ? 'BULL' : (bearScore[i] > bullScore[i] ? 'BEAR' : 'NEUTRAL');
    }

    const last = n - 1;
    const curBull = bullScore[last];
    const curBear = bearScore[last];
    const dom = dominantSide[last];
    const statusTextKa = `DBSI: Bull ${curBull} vs Bear ${curBear} (${dom === 'BULL' ? '🟡 Bull დომინანტი' : (dom === 'BEAR' ? '🟡 Bear დომინანტი' : '⚪ თანაბარი')})`;

    return {
      success: true,
      overlay: true,
      params: { showHud },
      bullScore,
      bearScore,
      dominantSide,
      summary: {
        curBull,
        curBear,
        dominant: dom,
        statusTextKa
      }
    };
  }

  // =========================================================================
  // MARKET MAKER PLAYBOOK #11 — SESSION WINDOWS & LOCKED EXTREMES (CAUSAL)
  // Empirical measurement tool (no lookahead, DST-aware America/New_York).
  // =========================================================================
  function calculateMMSessionLock(candles, params = {}) {
    if (!candles || candles.length < 4) {
      return { success: false, error: 'Need at least 4 candles' };
    }
    const lockMinutes = [30, 60, 90].includes(Number(params.lockMinutes)) ? Number(params.lockMinutes) : 60;
    const targetR = Math.max(0.25, Number(params.targetR) || 1.0);
    const tickBuffer = Math.max(1e-8, Number(params.tickBuffer) || 0.01);
    const timezone = String(params.timezone || 'America/New_York');
    const lockWindowMode = params.lockWindowMode === 'extreme_bar' ? 'extreme_bar' : 'confirm_bar';
    const rolloverHour = Number.isFinite(Number(params.rolloverHour)) ? Number(params.rolloverHour) : 17;
    const seed = Number.isFinite(Number(params.seed)) ? Number(params.seed) : 42;

    // Infer timeframe in seconds from median candle step
    const diffs = [];
    for (let i = 1; i < Math.min(candles.length, 60); i++) {
      const dt = Number(candles[i].time) - Number(candles[i - 1].time);
      if (dt > 0) diffs.push(dt);
    }
    diffs.sort((a, b) => a - b);
    const tfSec = diffs.length ? diffs[Math.floor(diffs.length / 2)] : 900;
    const tfMin = Math.max(1, Math.round(tfSec / 60));
    const lockBars = Math.max(1, Math.round(lockMinutes / tfMin));
    const b30 = Math.max(1, Math.round(30 / tfMin));
    const b60 = Math.max(1, Math.round(60 / tfMin));
    const b90 = Math.max(1, Math.round(90 / tfMin));

    let dtf;
    try {
      dtf = new Intl.DateTimeFormat('en-US', {
        timeZone: timezone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        weekday: 'short',
        hourCycle: 'h23'
      });
    } catch (_) {
      dtf = new Intl.DateTimeFormat('en-US', {
        timeZone: 'America/New_York',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        weekday: 'short',
        hourCycle: 'h23'
      });
    }

    const wdMap = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
    function getNyMeta(epochSec) {
      const parts = dtf.formatToParts(new Date(epochSec * 1000));
      let yr = 0, mo = 0, dy = 0, hr = 0, mn = 0, wd = 0;
      for (let k = 0; k < parts.length; k++) {
        const pt = parts[k];
        if (pt.type === 'year') yr = parseInt(pt.value, 10);
        else if (pt.type === 'month') mo = parseInt(pt.value, 10);
        else if (pt.type === 'day') dy = parseInt(pt.value, 10);
        else if (pt.type === 'hour') hr = parseInt(pt.value, 10) % 24;
        else if (pt.type === 'minute') mn = parseInt(pt.value, 10);
        else if (pt.type === 'weekday') wd = wdMap[pt.value] ?? 0;
      }
      // Compute trading day calendar date (17:00 NY -> 17:00 NY)
      const utcBase = new Date(Date.UTC(yr, mo - 1, dy));
      if (hr >= rolloverHour) utcBase.setUTCDate(utcBase.getUTCDate() + 1);
      const tYr = utcBase.getUTCFullYear();
      const tMo = utcBase.getUTCMonth() + 1;
      const tDy = utcBase.getUTCDate();
      const tWd = utcBase.getUTCDay();
      const dayKey = `${tYr}-${String(tMo).padStart(2, '0')}-${String(tDy).padStart(2, '0')}`;
      const isWeekend = (tWd === 0 || tWd === 6);
      const hhmm = hr * 100 + mn;
      return { dayKey, isWeekend, hr, hhmm };
    }

    function getNyRolloverUtcSec(yr, mo, dy) {
      // Exact UTC epoch for NY rolloverHour:00 on civil date (yr, mo, dy)
      let guess = Math.floor(Date.UTC(yr, mo - 1, dy, rolloverHour + 4, 0, 0) / 1000);
      for (let iter = 0; iter < 3; iter++) {
        const parts = dtf.formatToParts(new Date(guess * 1000));
        let py = 0, pm = 0, pd = 0, ph = 0, pmn = 0;
        for (let k = 0; k < parts.length; k++) {
          const pt = parts[k];
          if (pt.type === 'year') py = parseInt(pt.value, 10);
          else if (pt.type === 'month') pm = parseInt(pt.value, 10);
          else if (pt.type === 'day') pd = parseInt(pt.value, 10);
          else if (pt.type === 'hour') ph = parseInt(pt.value, 10) % 24;
          else if (pt.type === 'minute') pmn = parseInt(pt.value, 10);
        }
        const dayDiff = Math.round((Date.UTC(yr, mo - 1, dy) - Date.UTC(py, pm - 1, pd)) / 86400000);
        const minDiff = dayDiff * 1440 + (rolloverHour - ph) * 60 - pmn;
        if (minDiff === 0) break;
        guess += minDiff * 60;
      }
      return guess;
    }

    function expectedBarsForNyDay(dayKeyStr) {
      const [yStr, mStr, dStr] = dayKeyStr.split('-');
      const yr = parseInt(yStr, 10);
      const mo = parseInt(mStr, 10);
      const dy = parseInt(dStr, 10);
      const prev = new Date(Date.UTC(yr, mo - 1, dy - 1));
      const dayOpenUtcSec = getNyRolloverUtcSec(prev.getUTCFullYear(), prev.getUTCMonth() + 1, prev.getUTCDate());
      const dayCloseUtcSec = getNyRolloverUtcSec(yr, mo, dy);
      return Math.max(4, Math.round((dayCloseUtcSec - dayOpenUtcSec) / tfSec));
    }

    function inWindow(hhmm, start, end) {
      return start < end ? (hhmm >= start && hhmm < end) : (hhmm >= start || hhmm < end);
    }

    function classifySession(hhmm) {
      if (inWindow(hhmm, 2000, 2300)) return 'Asia';
      if (inWindow(hhmm, 200, 500)) return 'London';
      if (inWindow(hhmm, 800, 1100)) return 'NewYork';
      return null;
    }

    // Group bars by NY trading day
    const dayOrder = [];
    const dayMap = new Map();
    const barMeta = new Array(candles.length);
    const sessions = [];
    let activeSess = null;

    for (let i = 0; i < candles.length; i++) {
      const c = candles[i];
      const meta = getNyMeta(Number(c.time));
      const sess = classifySession(meta.hhmm);
      const inLockWin = inWindow(meta.hhmm, 2000, 1300);
      barMeta[i] = { ...meta, sess, inLockWin };

      if (!meta.isWeekend) {
        if (!dayMap.has(meta.dayKey)) {
          dayMap.set(meta.dayKey, []);
          dayOrder.push(meta.dayKey);
        }
        dayMap.get(meta.dayKey).push(i);

        if (sess) {
          if (!activeSess || activeSess.name !== sess || activeSess.dayKey !== meta.dayKey || activeSess.endBar !== i - 1) {
            activeSess = {
              name: sess,
              dayKey: meta.dayKey,
              startBar: i,
              endBar: i,
              high: c.high,
              low: c.low
            };
            sessions.push(activeSess);
          } else {
            activeSess.endBar = i;
            if (c.high > activeSess.high) activeSess.high = c.high;
            if (c.low < activeSess.low) activeSess.low = c.low;
          }
        }
      }
    }

    // Determine complete vs partial trading days (allow 23h/25h DST days; exclude short boundary days)
    const minCompleteBars = Math.max(4, Math.floor((23 * 3600) / tfSec));
    const locks = [];
    const trades = [];
    const nowaitTrades = [];
    const randomTrades = [];
    const hourlyTotal = new Array(24).fill(0);
    const sessionExtremes = { Asia: 0, London: 0, NewYork: 0 };
    let validDays = 0;
    let excludedDays = 0;
    let extInWin = 0;
    let totalVol = 0;
    let winVol = 0;
    const surv = {
      30: { total: 0, survived: 0 },
      60: { total: 0, survived: 0 },
      90: { total: 0, survived: 0 }
    };

    let rngState = Math.max(1, Math.abs(Math.floor(seed))) >>> 0;
    function nextRand() {
      rngState = (Math.imul(rngState, 1664525) + 1013904223) >>> 0;
      return rngState / 4294967296;
    }

    function simTrade(indices, posInDay, dir, slPrice) {
      const entryBarIdx = indices[posInDay];
      const entryPrice = candles[entryBarIdx].close;
      const risk = dir === 'short' ? (slPrice - entryPrice) : (entryPrice - slPrice);
      if (!(risk > 0)) return null;
      const tpPrice = dir === 'short' ? (entryPrice - risk * targetR) : (entryPrice + risk * targetR);

      let outcome = 'TIME_EXIT';
      let exitBarIdx = indices[indices.length - 1];
      let exitPrice = candles[exitBarIdx].close;

      for (let j = posInDay + 1; j < indices.length; j++) {
        const bi = indices[j];
        const b = candles[bi];
        const slHit = dir === 'short' ? (b.high >= slPrice) : (b.low <= slPrice);
        const tpHit = dir === 'short' ? (b.low <= tpPrice) : (b.high >= tpPrice);
        if (slHit) {
          outcome = 'SL';
          exitPrice = slPrice;
          exitBarIdx = bi;
          break;
        }
        if (tpHit) {
          outcome = 'TP';
          exitPrice = tpPrice;
          exitBarIdx = bi;
          break;
        }
      }

      const rMult = outcome === 'TP'
        ? targetR
        : (outcome === 'SL'
          ? -1.0
          : ((dir === 'short' ? (entryPrice - exitPrice) : (exitPrice - entryPrice)) / risk));

      return {
        dir,
        entryBar: entryBarIdx,
        exitBar: exitBarIdx,
        entryPrice,
        slPrice,
        tpPrice,
        exitPrice,
        risk,
        outcome,
        rMult
      };
    }

    // Causal per-day analysis (also emits visual locks/trades on the current partial day,
    // while keeping summary stats strictly on completed days)
    for (let dIdx = 0; dIdx < dayOrder.length; dIdx++) {
      const key = dayOrder[dIdx];
      const indices = dayMap.get(key);
      if (!indices || indices.length < 2) {
        excludedDays++;
        continue;
      }
      // Verify contiguous spacing
      let contiguous = true;
      for (let k = 1; k < indices.length; k++) {
        if (candles[indices[k]].time - candles[indices[k - 1]].time !== tfSec) {
          contiguous = false;
          break;
        }
      }
      const isComplete = contiguous && indices.length >= expectedBarsForNyDay(key);
      if (isComplete) {
        validDays++;
        let hiPos = 0;
        let loPos = 0;
        for (let k = 0; k < indices.length; k++) {
          const bi = indices[k];
          const c = candles[bi];
          const vol = Number(c.volume || 0);
          totalVol += vol;
          if (barMeta[bi].sess) winVol += vol;
          if (c.high > candles[indices[hiPos]].high) hiPos = k;
          if (c.low < candles[indices[loPos]].low) loPos = k;
        }
        const hiMeta = barMeta[indices[hiPos]];
        const loMeta = barMeta[indices[loPos]];
        hourlyTotal[hiMeta.hr]++;
        hourlyTotal[loMeta.hr]++;
        if (hiMeta.sess) {
          extInWin++;
          sessionExtremes[hiMeta.sess]++;
        }
        if (loMeta.sess) {
          extInWin++;
          sessionExtremes[loMeta.sess]++;
        }
      } else {
        excludedDays++;
      }

      // Causal lock tracker inside this day
      let runHigh = candles[indices[0]].high;
      let runHighPos = 0;
      let barsSinceHigh = 0;
      let hiLockDone = false;

      let runLow = candles[indices[0]].low;
      let runLowPos = 0;
      let barsSinceLow = 0;
      let loLockDone = false;

      let nwHiDone = false;
      let nwLoDone = false;

      const sTrack = {
        30: { hiDone: false, hiPx: 0, hiBroke: false, loDone: false, loPx: 0, loBroke: false },
        60: { hiDone: false, hiPx: 0, hiBroke: false, loDone: false, loPx: 0, loBroke: false },
        90: { hiDone: false, hiPx: 0, hiBroke: false, loDone: false, loPx: 0, loBroke: false }
      };
      const survBars = { 30: b30, 60: b60, 90: b90 };
      const dayLockedTrades = [];

      for (let k = 1; k < indices.length; k++) {
        const bi = indices[k];
        const b = candles[bi];
        const m = barMeta[bi];

        for (const hz of [30, 60, 90]) {
          const st = sTrack[hz];
          if (st.hiDone && !st.hiBroke && b.high > st.hiPx) st.hiBroke = true;
          if (st.loDone && !st.loBroke && b.low < st.loPx) st.loBroke = true;
        }

        if (b.high > runHigh) {
          runHigh = b.high;
          runHighPos = k;
          barsSinceHigh = 0;
          if (isComplete && !nwHiDone && m.inLockWin && k < indices.length - 1) {
            nwHiDone = true;
            const tr = simTrade(indices, k, 'short', b.high + tickBuffer);
            if (tr) nowaitTrades.push(tr);
          }
        } else {
          barsSinceHigh++;
        }

        if (b.low < runLow) {
          runLow = b.low;
          runLowPos = k;
          barsSinceLow = 0;
          if (isComplete && !nwLoDone && m.inLockWin && k < indices.length - 1) {
            nwLoDone = true;
            const tr = simTrade(indices, k, 'long', b.low - tickBuffer);
            if (tr) nowaitTrades.push(tr);
          }
        } else {
          barsSinceLow++;
        }

        const hiElig = lockWindowMode === 'confirm_bar' ? m.inLockWin : barMeta[indices[runHighPos]].inLockWin;
        const loElig = lockWindowMode === 'confirm_bar' ? m.inLockWin : barMeta[indices[runLowPos]].inLockWin;

        if (isComplete) {
          for (const hz of [30, 60, 90]) {
            const st = sTrack[hz];
            if (!st.hiDone && barsSinceHigh === survBars[hz] && hiElig) {
              st.hiDone = true;
              st.hiPx = runHigh;
            }
            if (!st.loDone && barsSinceLow === survBars[hz] && loElig) {
              st.loDone = true;
              st.loPx = runLow;
            }
          }
        }

        if (!hiLockDone && barsSinceHigh === lockBars && hiElig) {
          hiLockDone = true;
          locks.push({
            type: 'HIGH',
            bar: bi,
            extremeBar: indices[runHighPos],
            price: runHigh,
            inWindow: !!m.sess,
            session: m.sess || 'Outside',
            dayKey: key
          });
          if (k < indices.length - 1) {
            const tr = simTrade(indices, k, 'short', runHigh + tickBuffer);
            if (tr) {
              tr.inWindow = !!m.sess;
              tr.isCompleteDay = isComplete;
              trades.push(tr);
              if (isComplete) dayLockedTrades.push(tr);
            }
          }
        }

        if (!loLockDone && barsSinceLow === lockBars && loElig) {
          loLockDone = true;
          locks.push({
            type: 'LOW',
            bar: bi,
            extremeBar: indices[runLowPos],
            price: runLow,
            inWindow: !!m.sess,
            session: m.sess || 'Outside',
            dayKey: key
          });
          if (k < indices.length - 1) {
            const tr = simTrade(indices, k, 'long', runLow - tickBuffer);
            if (tr) {
              tr.inWindow = !!m.sess;
              tr.isCompleteDay = isComplete;
              trades.push(tr);
              if (isComplete) dayLockedTrades.push(tr);
            }
          }
        }
      }

      if (isComplete) {
        for (const hz of [30, 60, 90]) {
          const st = sTrack[hz];
          if (st.hiDone) {
            surv[hz].total++;
            if (!st.hiBroke) surv[hz].survived++;
          }
          if (st.loDone) {
            surv[hz].total++;
            if (!st.loBroke) surv[hz].survived++;
          }
        }
        const eligPos = [];
        for (let k = 1; k < indices.length - 1; k++) {
          if (barMeta[indices[k]].inLockWin) eligPos.push(k);
        }
        if (eligPos.length > 0 && dayLockedTrades.length > 0) {
          for (let ltIdx = 0; ltIdx < dayLockedTrades.length; ltIdx++) {
            const lt = dayLockedTrades[ltIdx];
            const rp = eligPos[Math.floor(nextRand() * eligPos.length)];
            const rDir = nextRand() >= 0.5 ? 'long' : 'short';
            const rEntry = candles[indices[rp]].close;
            const rSl = rDir === 'long' ? (rEntry - lt.risk) : (rEntry + lt.risk);
            const rTr = simTrade(indices, rp, rDir, rSl);
            if (rTr) randomTrades.push(rTr);
          }
        }
      }
    }

    function summarize(list) {
      const n = list.length;
      if (!n) return { count: 0, wins: 0, winRatePct: 0, meanR: 0 };
      let wins = 0;
      let sumR = 0;
      for (let i = 0; i < n; i++) {
        if (list[i].outcome === 'TP') wins++;
        sumR += list[i].rMult;
      }
      return {
        count: n,
        wins,
        winRatePct: Math.round((wins / n) * 1000) / 10,
        meanR: Math.round((sumR / n) * 1000) / 1000
      };
    }

    const completeTrades = trades.filter(t => t.isCompleteDay);
    const insideTrades = completeTrades.filter(t => t.inWindow);
    const outsideTrades = completeTrades.filter(t => !t.inWindow);
    const lockedStats = summarize(completeTrades);
    const randomStats = summarize(randomTrades);
    const nowaitStats = summarize(nowaitTrades);
    const insideStats = summarize(insideTrades);
    const outsideStats = summarize(outsideTrades);

    const winHours = [20, 21, 22, 2, 3, 4, 8, 9, 10];
    const sortedHrs = Array.from({ length: 24 }, (_, h) => h).sort((a, b) => (hourlyTotal[b] - hourlyTotal[a]) || (a - b));
    const hrRanks = {};
    sortedHrs.forEach((h, idx) => { hrRanks[h] = idx + 1; });
    const avgWindowRank24 = Math.round((winHours.reduce((s, h) => s + hrRanks[h], 0) / winHours.length) * 10) / 10;

    const totalExt = validDays * 2;
    const extInWinPct = totalExt > 0 ? Math.round((extInWin / totalExt) * 1000) / 10 : 0;
    const volInWinPct = totalVol > 0 ? Math.round((winVol / totalVol) * 1000) / 10 : 0;

    const lastIdx = candles.length - 1;
    const lastLock = locks.length ? locks[locks.length - 1] : null;
    const lastTrade = trades.length ? trades[trades.length - 1] : null;

    return {
      success: true,
      overlay: true,
      params: { lockMinutes, targetR, tickBuffer, timezone, lockWindowMode },
      sessions,
      locks,
      trades,
      hourlyTotal,
      stats: {
        validDays,
        excludedDays,
        totalExtremes: totalExt,
        extremesInWindows: extInWin,
        extremesInWindowsPct: extInWinPct,
        sessionExtremes,
        windowVolumePct: volInWinPct,
        avgWindowRank24,
        locked: lockedStats,
        random: randomStats,
        nowait: nowaitStats,
        inside: insideStats,
        outside: outsideStats,
        survival: {
          30: surv[30].total ? Math.round((surv[30].survived / surv[30].total) * 1000) / 10 : 0,
          60: surv[60].total ? Math.round((surv[60].survived / surv[60].total) * 1000) / 10 : 0,
          90: surv[90].total ? Math.round((surv[90].survived / surv[90].total) * 1000) / 10 : 0
        },
        lastLockBar: lastLock ? lastLock.bar : -1,
        lastLockType: lastLock ? lastLock.type : null,
        lastTradeExitBar: lastTrade ? lastTrade.exitBar : -1,
        lastTradeOutcome: lastTrade ? lastTrade.outcome : null,
        curBarIdx: lastIdx
      }
    };
  }

  /**
   * Shared causal overlay strategy simulator (zero look-ahead: bar i signals execute at bar i+1 open;
   * trailing stop checked intra-bar on low/high and advances at bar close).
   */
  function _simulateBtcOverlayStrategy(candles, rawBuy, rawSell, opts = {}) {
    const n = candles ? candles.length : 0;
    const allowShort = !!opts.allowShort;
    const trailPct = Math.max(0, Number(opts.trailPct) || 0);
    const feeRate = Math.max(0, Number(opts.feePct !== undefined ? opts.feePct : 0.06)) / 100;
    const slipRate = Math.max(0, Number(opts.slippagePct !== undefined ? opts.slippagePct : 0.02)) / 100;

    const position = new Array(n).fill(0);
    const trailStop = new Array(n).fill(null);
    const buySignals = new Array(n).fill(false);
    const sellSignals = new Array(n).fill(false);
    const closeSignals = new Array(n).fill(false);
    const exitPnlByBar = new Array(n).fill(null);
    const trades = [];

    if (n < 5) {
      return {
        position, trailStop, buySignals, sellSignals, closeSignals, exitPnlByBar, trades,
        stats: { totalTrades: 0, wins: 0, losses: 0, winRate: 0, cumulativePct: 0, maxDrawdownPct: 0, profitFactor: 0, feePct: feeRate * 100, openTrade: null }
      };
    }

    const opens = getOpens(candles);
    const highs = getHighs(candles);
    const lows = getLows(candles);
    const closes = getCloses(candles);

    let pos = null; // { side: 1|-1, entryBar, entryPrice, trail, bestPrice }
    let pending = null; // 'LONG' | 'SHORT' | 'CLOSE'
    let equityMult = 1.0;
    let peakMult = 1.0;
    let maxDrawdownPct = 0;
    let grossWin = 0;
    let grossLoss = 0;
    let wins = 0;
    let losses = 0;

    const recordClose = (exitBar, rawExitPrice, reason) => {
      if (!pos || !(pos.entryPrice > 0)) { pos = null; return; }
      const isLong = pos.side === 1;
      const exitFill = isLong ? rawExitPrice * (1 - slipRate) : rawExitPrice * (1 + slipRate);
      const rawRet = isLong
        ? (exitFill - pos.entryPrice) / pos.entryPrice
        : (pos.entryPrice - exitFill) / pos.entryPrice;
      // Approximate round-trip fee impact on leveraged equity (1x spot compounding)
      const netRet = (1 + rawRet) * (1 - feeRate) / (1 + feeRate) - 1;
      const netPct = Math.round(netRet * 10000) / 100;

      equityMult = Math.max(0.0001, equityMult * (1 + netRet));
      if (equityMult > peakMult) peakMult = equityMult;
      const ddPct = peakMult > 0 ? ((peakMult - equityMult) / peakMult) * 100 : 0;
      if (ddPct > maxDrawdownPct) maxDrawdownPct = ddPct;

      if (netRet > 0) { wins++; grossWin += netRet; }
      else { losses++; grossLoss += Math.abs(netRet); }

      const sideStr = isLong ? 'LONG' : 'SHORT';
      trades.push({
        entryBar: pos.entryBar,
        exitBar,
        side: sideStr,
        entryPrice: pos.entryPrice,
        exitPrice: exitFill,
        netPct,
        reason
      });
      exitPnlByBar[exitBar] = { side: sideStr, netPct, reason };
      pos = null;
    };

    const openPos = (side, barIdx) => {
      const isLong = side === 1;
      const rawOpen = opens[barIdx];
      const entryFill = isLong ? rawOpen * (1 + slipRate) : rawOpen * (1 - slipRate);
      const trail = trailPct > 0
        ? (isLong ? entryFill * (1 - trailPct / 100) : entryFill * (1 + trailPct / 100))
        : null;
      pos = { side, entryBar: barIdx, entryPrice: entryFill, trail, bestPrice: entryFill };
    };

    for (let i = 1; i < n; i++) {
      // 1. Execute pending signal at bar i open (zero look-ahead)
      if (pending) {
        if (pending === 'CLOSE' && pos) {
          recordClose(i, opens[i], 'Signal Exit');
        } else if (pending === 'LONG') {
          if (pos && pos.side === -1) recordClose(i, opens[i], 'Signal Flip');
          if (!pos) openPos(1, i);
        } else if (pending === 'SHORT') {
          if (pos && pos.side === 1) recordClose(i, opens[i], 'Signal Flip');
          if (!pos && allowShort) openPos(-1, i);
        }
        pending = null;
      }

      // 2. Intra-bar trailing stop check
      let exitedIntraBar = false;
      if (pos && pos.trail !== null && trailPct > 0) {
        const isLong = pos.side === 1;
        if ((isLong && lows[i] <= pos.trail) || (!isLong && highs[i] >= pos.trail)) {
          const fill = isLong ? Math.min(opens[i], pos.trail) : Math.max(opens[i], pos.trail);
          closeSignals[i] = true;
          recordClose(i, fill, 'Trailing Stop');
          exitedIntraBar = true;
        } else {
          if (isLong && highs[i] > pos.bestPrice) {
            pos.bestPrice = highs[i];
            pos.trail = Math.max(pos.trail, highs[i] * (1 - trailPct / 100));
          } else if (!isLong && lows[i] < pos.bestPrice) {
            pos.bestPrice = lows[i];
            pos.trail = Math.min(pos.trail, lows[i] * (1 + trailPct / 100));
          }
        }
      }

      position[i] = pos ? pos.side : 0;
      trailStop[i] = pos && pos.trail !== null ? pos.trail : null;

      // Intra-trade mark-to-market drawdown check on open bar extremes
      if (pos && pos.entryPrice > 0) {
        const isLong = pos.side === 1;
        const worstRaw = isLong ? lows[i] : highs[i];
        const worstExit = isLong ? worstRaw * (1 - slipRate) : worstRaw * (1 + slipRate);
        const rawRet = isLong
          ? (worstExit - pos.entryPrice) / pos.entryPrice
          : (pos.entryPrice - worstExit) / pos.entryPrice;
        const netRet = (1 + rawRet) * (1 - feeRate) / (1 + feeRate) - 1;
        const mtmMult = Math.max(0.0001, equityMult * (1 + netRet));
        const mtmDd = peakMult > 0 ? ((peakMult - mtmMult) / peakMult) * 100 : 0;
        if (mtmDd > maxDrawdownPct) maxDrawdownPct = mtmDd;
      }

      // 3. Evaluate bar i close signals for bar i+1 open
      if (i < n - 1 && !exitedIntraBar) {
        const b = !!rawBuy[i];
        const s = !!rawSell[i];
        if (pos) {
          if (pos.side === 1 && s) {
            if (allowShort) {
              sellSignals[i] = true;
              pending = 'SHORT';
            } else {
              closeSignals[i] = true;
              pending = 'CLOSE';
            }
          } else if (pos.side === -1 && b) {
            buySignals[i] = true;
            pending = 'LONG';
          }
        } else {
          if (b) {
            buySignals[i] = true;
            pending = 'LONG';
          } else if (s && allowShort) {
            sellSignals[i] = true;
            pending = 'SHORT';
          }
        }
      }
    }

    const totalTrades = trades.length;
    const winRate = totalTrades > 0 ? Math.round((wins / totalTrades) * 1000) / 10 : 0;
    const cumulativePct = Math.round((equityMult - 1) * 10000) / 100;
    const profitFactor = grossLoss > 0 ? Math.round((grossWin / grossLoss) * 100) / 100 : (grossWin > 0 ? 99.9 : 0);

    let openTrade = null;
    if (pos && pos.entryPrice > 0) {
      const curPx = closes[n - 1];
      const isLong = pos.side === 1;
      const unrealRet = isLong
        ? (curPx - pos.entryPrice) / pos.entryPrice
        : (pos.entryPrice - curPx) / pos.entryPrice;
      openTrade = {
        side: isLong ? 'LONG' : 'SHORT',
        entryBar: pos.entryBar,
        entryPrice: pos.entryPrice,
        currentPrice: curPx,
        unrealizedPct: Math.round(unrealRet * 10000) / 100,
        trailStop: pos.trail
      };
    }

    return {
      position,
      trailStop,
      buySignals,
      sellSignals,
      closeSignals,
      exitPnlByBar,
      trades,
      stats: {
        totalTrades,
        wins,
        losses,
        winRate,
        cumulativePct,
        maxDrawdownPct: Math.round(maxDrawdownPct * 100) / 100,
        profitFactor,
        feePct: Math.round(feeRate * 10000) / 100,
        openTrade
      }
    };
  }

  /**
   * BTC #1 Champion Strategy Indicator:
   * MACD (10, 26, 9) + 20% Trailing Stop (Long Only, optimized for 3D BTCUSDT).
   */
  function calculateBtcMacdTrail(candles, params = {}) {
    const n = candles ? candles.length : 0;
    const fast = Math.max(2, Math.round(Number(params.fast) || 10));
    const slow = Math.max(fast + 1, Math.round(Number(params.slow) || 26));
    const signal = Math.max(2, Math.round(Number(params.signal) || 9));
    const trailPct = params.trailPct !== undefined ? Math.max(0, Number(params.trailPct)) : 20;
    const feePct = params.feePct !== undefined ? Math.max(0, Number(params.feePct)) : 0.06;
    const slippagePct = params.slippagePct !== undefined ? Math.max(0, Number(params.slippagePct)) : 0.02;

    if (n < 5) {
      return { success: false, overlay: true, params, buySignals: [], sellSignals: [], closeSignals: [], trailStop: [], position: [], trades: [] };
    }

    const closes = getCloses(candles);
    const m = macd(closes, fast, slow, signal);
    const rawBuy = new Array(n).fill(false);
    const rawSell = new Array(n).fill(false);

    for (let i = 1; i < n; i++) {
      const m0 = m.macd[i - 1], m1 = m.macd[i];
      const s0 = m.signal[i - 1], s1 = m.signal[i];
      if (m0 == null || m1 == null || s0 == null || s1 == null || isNaN(m0) || isNaN(m1) || isNaN(s0) || isNaN(s1)) continue;
      if (m1 > s1 && m0 <= s0) rawBuy[i] = true;
      if (m1 < s1 && m0 >= s0) rawSell[i] = true;
    }

    const sim = _simulateBtcOverlayStrategy(candles, rawBuy, rawSell, {
      allowShort: false,
      trailPct,
      feePct,
      slippagePct
    });

    return {
      success: true,
      overlay: true,
      kind: 'BTC_MACD_TRAIL',
      title: `🏆 BTC #1: MACD (${fast},${slow},${signal}) + ${trailPct}% Trail`,
      params: Object.assign({ fast, slow, signal, trailPct, feePct, slippagePct, showHud: true, showTradeLines: true, showTrail: true }, params),
      macd: m.macd,
      signalLine: m.signal,
      histogram: m.hist,
      rawBuy,
      rawSell,
      ...sim
    };
  }

  /**
   * BTC #2 Max-Growth Strategy Indicator:
   * OBV / OBV EMA(18) Momentum Accumulator (Long Only, 3D BTCUSDT).
   */
  function calculateBtcObvTrend(candles, params = {}) {
    const n = candles ? candles.length : 0;
    const emaLength = Math.max(3, Math.round(Number(params.emaLength) || 18));
    const trailPct = params.trailPct !== undefined ? Math.max(0, Number(params.trailPct)) : 0;
    const allowShort = params.allowShort !== undefined ? Boolean(params.allowShort) : false;
    const feePct = params.feePct !== undefined ? Math.max(0, Number(params.feePct)) : 0.06;
    const slippagePct = params.slippagePct !== undefined ? Math.max(0, Number(params.slippagePct)) : 0.02;

    if (n < 5) {
      return { success: false, overlay: true, params, buySignals: [], sellSignals: [], closeSignals: [], trailStop: [], position: [], trades: [] };
    }

    const obvVals = obv(candles);
    const obvEma = ema(obvVals, emaLength);
    const rawBuy = new Array(n).fill(false);
    const rawSell = new Array(n).fill(false);
    const regime = new Array(n).fill(0);

    for (let i = 0; i < n; i++) {
      const o1 = obvVals[i], e1 = obvEma[i];
      if (o1 != null && e1 != null && !isNaN(o1) && !isNaN(e1)) {
        regime[i] = o1 >= e1 ? 1 : -1;
      }
      if (i >= 1) {
        const o0 = obvVals[i - 1], e0 = obvEma[i - 1];
        if (o0 == null || o1 == null || e0 == null || e1 == null || isNaN(o0) || isNaN(o1) || isNaN(e0) || isNaN(e1)) continue;
        if (o1 > e1 && o0 <= e0) rawBuy[i] = true;
        if (o1 < e1 && o0 >= e0) rawSell[i] = true;
      }
    }

    const sim = _simulateBtcOverlayStrategy(candles, rawBuy, rawSell, {
      allowShort,
      trailPct,
      feePct,
      slippagePct
    });

    return {
      success: true,
      overlay: true,
      kind: 'BTC_OBV_TREND',
      title: `🥈 BTC #2: OBV (EMA ${emaLength})${trailPct > 0 ? ` + ${trailPct}% Trail` : ''}`,
      params: Object.assign({ emaLength, trailPct, allowShort, feePct, slippagePct, showHud: true, showTradeLines: true, showRegimeBg: true }, params),
      obv: obvVals,
      obvEma,
      regime,
      rawBuy,
      rawSell,
      ...sim
    };
  }

  /**
   * BTC #3 Daily Swing Strategy Indicator:
   * SMA 50 Price Cross (Long + Short Trend Flip, optimized for 1D BTCUSDT).
   */
  function calculateBtcSmaCross(candles, params = {}) {
    const n = candles ? candles.length : 0;
    const length = Math.max(2, Math.round(Number(params.length) || 50));
    const allowShort = params.allowShort !== undefined ? Boolean(params.allowShort) : true;
    const trailPct = params.trailPct !== undefined ? Math.max(0, Number(params.trailPct)) : 0;
    const feePct = params.feePct !== undefined ? Math.max(0, Number(params.feePct)) : 0.06;
    const slippagePct = params.slippagePct !== undefined ? Math.max(0, Number(params.slippagePct)) : 0.02;

    if (n < 5) {
      return { success: false, overlay: true, params, maLine: [], buySignals: [], sellSignals: [], closeSignals: [], trailStop: [], position: [], trades: [] };
    }

    const closes = getCloses(candles);
    const maLine = sma(closes, length);
    const rawBuy = new Array(n).fill(false);
    const rawSell = new Array(n).fill(false);
    const regime = new Array(n).fill(0);

    for (let i = 0; i < n; i++) {
      if (maLine[i] != null && !isNaN(maLine[i])) {
        regime[i] = closes[i] >= maLine[i] ? 1 : -1;
      }
      if (i >= 1) {
        const c0 = closes[i - 1], c1 = closes[i];
        const m0 = maLine[i - 1], m1 = maLine[i];
        if (m0 == null || m1 == null || isNaN(m0) || isNaN(m1)) continue;
        if (c1 > m1 && c0 <= m0) rawBuy[i] = true;
        if (c1 < m1 && c0 >= m0) rawSell[i] = true;
      }
    }

    const sim = _simulateBtcOverlayStrategy(candles, rawBuy, rawSell, {
      allowShort,
      trailPct,
      feePct,
      slippagePct
    });

    return {
      success: true,
      overlay: true,
      kind: 'BTC_SMA50_CROSS',
      title: `🥉 BTC #3: SMA ${length} Swing`,
      params: Object.assign({ length, allowShort, trailPct, feePct, slippagePct, showHud: true, showTradeLines: true, showFill: true }, params),
      maLine,
      regime,
      rawBuy,
      rawSell,
      ...sim
    };
  }

  /**
   * Bitcoin Long-Term Holder (LTH) Market Inflation Rate (overlay=false).
   * Formula:
   *   Nominal Inflation Rate (%) = (SMA(btcIssued, nominalSmaDays) * 365 / supplyCurrent) * 100
   *   LTH Accumulation Rate (%)  = -(((lthSupply[t] - lthSupply[t - smoothDays]) / dtDays) * 365 / supplyCurrent) * 100
   *   LTH Market Inflation Rate (%) = Nominal Inflation Rate + LTH Accumulation Rate
   */
  function calculateBtcLthInflation(candles, params = {}, onchainData = null) {
    const n = Array.isArray(candles) ? candles.length : 0;
    const smoothDays = Math.max(7, Math.min(730, Math.round(Number(params.smoothDays) || 365)));
    const nominalSmaDays = Math.max(1, Math.min(90, Math.round(Number(params.nominalSmaDays) || 7)));
    const showNominal = params.showNominal !== false;
    const showAccum = params.showAccum === true;
    const lineColor = params.color || '#f97316';

    const emptyMarket = new Array(n).fill(null);
    const emptyNominal = new Array(n).fill(null);
    const emptyAccum = new Array(n).fill(null);
    const emptySig = new Array(n).fill(false);

    const sourceData = onchainData || params.onchainData || null;
    const rawPoints = Array.isArray(sourceData?.points) ? sourceData.points : [];

    if (n === 0 || rawPoints.length === 0) {
      const plots = [{ name: 'LTH Market Inflation (%)', color: lineColor, width: 2.2, series: emptyMarket }];
      if (showNominal) plots.push({ name: 'Nominal Inflation (%)', color: '#eab308', width: 1.5, series: emptyNominal });
      if (showAccum) plots.push({ name: 'LTH Accum Rate (%)', color: '#38bdf8', width: 1.3, series: emptyAccum });
      return {
        success: true,
        overlay: false,
        hasData: false,
        source: sourceData?.source || 'LOADING',
        stale: Boolean(sourceData?.stale),
        plots,
        hlines: [{ value: 0, color: 'rgba(148, 163, 184, 0.7)', dashed: true, label: '0% Equilibrium' }],
        fills: [],
        shapes: [],
        bands: [],
        marketInflation: emptyMarket,
        nominalInflation: emptyNominal,
        lthAccumRate: emptyAccum,
        buySignals: emptySig,
        sellSignals: emptySig
      };
    }

    // Ensure points are sorted ascending by unix timestamp (seconds)
    let pts = rawPoints;
    let needsSort = false;
    for (let i = 1; i < rawPoints.length; i++) {
      if (Number(rawPoints[i].time) < Number(rawPoints[i - 1].time)) {
        needsSort = true;
        break;
      }
    }
    if (needsSort) {
      pts = rawPoints.slice().sort((a, b) => Number(a.time) - Number(b.time));
    }

    const m = pts.length;
    const dailyNominal = new Array(m).fill(null);
    const dailyAccum = new Array(m).fill(null);
    const dailyMarket = new Array(m).fill(null);

    const targetSec = smoothDays * 86400;
    const minDtDays = smoothDays * 0.8;
    const issuedBuf = [];
    let issuedSum = 0;
    let kPtr = 0;

    for (let j = 0; j < m; j++) {
      const pt = pts[j];
      const t = Number(pt.time);
      const lth = Number(pt.lthSupply);
      const sup = Number(pt.supplyCurrent);
      const issued = Number(pt.btcIssued);
      if (!Number.isFinite(t) || !Number.isFinite(lth) || !Number.isFinite(sup) || sup <= 0) continue;

      if (Number.isFinite(issued) && issued >= 0) {
        issuedBuf.push(issued);
        issuedSum += issued;
        if (issuedBuf.length > nominalSmaDays) {
          issuedSum -= issuedBuf.shift();
        }
        const issuedAvg = issuedSum / issuedBuf.length;
        dailyNominal[j] = (issuedAvg * 365.0 / sup) * 100.0;
      } else if (Number.isFinite(Number(pt.nominalInflationPct))) {
        dailyNominal[j] = Number(pt.nominalInflationPct);
      }

      const targetT = t - targetSec;
      while (kPtr + 1 < j && Number(pts[kPtr + 1].time) <= targetT) {
        kPtr++;
      }

      if (j > 0 && Number(pts[kPtr].time) <= targetT + 2 * 86400) {
        const dtDays = (t - Number(pts[kPtr].time)) / 86400.0;
        const prevLth = Number(pts[kPtr].lthSupply);
        if (dtDays >= minDtDays && Number.isFinite(prevLth)) {
          const annDeltaLth = ((lth - prevLth) / dtDays) * 365.0;
          // Inverted: net LTH accumulation is negative, net distribution is positive
          dailyAccum[j] = -(annDeltaLth / sup) * 100.0;
          if (dailyNominal[j] !== null) {
            dailyMarket[j] = dailyNominal[j] + dailyAccum[j];
          }
        }
      }
    }

    // Align daily series to active chart candles (causal forward-fill, zero look-ahead)
    const marketSeries = new Array(n).fill(null);
    const nominalSeries = new Array(n).fill(null);
    const accumSeries = new Array(n).fill(null);
    const buySignals = new Array(n).fill(false);
    const sellSignals = new Array(n).fill(false);

    const firstTime = Number(pts[0].time);
    let ptr = 0;
    for (let i = 0; i < n; i++) {
      const ct = Number(candles[i].time);
      if (!Number.isFinite(ct) || ct < firstTime) continue;
      while (ptr + 1 < m && Number(pts[ptr + 1].time) <= ct) {
        ptr++;
      }
      marketSeries[i] = dailyMarket[ptr];
      nominalSeries[i] = dailyNominal[ptr];
      accumSeries[i] = dailyAccum[ptr];

      if (i > 0 && marketSeries[i] !== null && marketSeries[i - 1] !== null) {
        if (marketSeries[i] < 0 && marketSeries[i - 1] >= 0) {
          buySignals[i] = true;
        }
        if (
          nominalSeries[i] !== null &&
          nominalSeries[i - 1] !== null &&
          marketSeries[i] > nominalSeries[i] &&
          marketSeries[i - 1] <= nominalSeries[i - 1]
        ) {
          sellSignals[i] = true;
        }
      }
    }

    const plots = [
      { name: 'LTH Market Inflation (%)', color: lineColor, width: 2.2, series: marketSeries }
    ];
    if (showNominal) {
      plots.push({ name: 'Nominal Inflation (%)', color: '#eab308', width: 1.5, series: nominalSeries });
    }
    if (showAccum) {
      plots.push({ name: 'LTH Accum Rate (%)', color: '#38bdf8', width: 1.3, series: accumSeries });
    }

    return {
      success: true,
      overlay: false,
      hasData: true,
      source: sourceData?.source || 'BGEOMETRICS',
      stale: Boolean(sourceData?.stale),
      smoothDays,
      plots,
      hlines: [
        { value: 0, color: 'rgba(148, 163, 184, 0.7)', dashed: true, label: '0% Equilibrium' }
      ],
      fills: [],
      shapes: [
        { conditions: buySignals, location: 'belowbar', color: '#10b981', shape: 'triangleup', text: 'LTH SQUEEZE' },
        { conditions: sellSignals, location: 'abovebar', color: '#ef4444', shape: 'triangledown', text: 'LTH DISTRIB' }
      ],
      bands: [],
      marketInflation: marketSeries,
      nominalInflation: nominalSeries,
      lthAccumRate: accumSeries,
      buySignals,
      sellSignals
    };
  }

  // --- Stock Fundamentals & Warren Buffett "Intelligent Investor" Suite ---

  function _sortTimedPointsAsc(rawPoints) {
    if (!Array.isArray(rawPoints) || rawPoints.length === 0) return [];
    let needsSort = false;
    for (let i = 1; i < rawPoints.length; i++) {
      if (Number(rawPoints[i].time) < Number(rawPoints[i - 1].time)) {
        needsSort = true;
        break;
      }
    }
    return needsSort ? rawPoints.slice().sort((a, b) => Number(a.time) - Number(b.time)) : rawPoints;
  }

  function _computeIntrinsicValueFromSnapshot(pt, curSummary, model, isFinancial) {
    if (!pt && !curSummary) {
      return { intrinsic: null, graham: null, dcf: null, histPeFair: null };
    }
    const useCurFallback = !pt;
    const epsRaw = pt ? pt.epsTtm : curSummary?.epsTtm;
    const bvpsRaw = pt ? pt.bvps : curSummary?.bvps;
    const fcfRaw = pt ? pt.fcfPerShareTtm : curSummary?.fcfPerShareTtm;
    const epsGRaw = pt ? pt.epsGrowthPct : curSummary?.epsGrowthPct;
    const histMeanRaw = (pt && pt.histMeanPe !== undefined && pt.histMeanPe !== null)
      ? pt.histMeanPe
      : (useCurFallback ? curSummary?.histMeanPe : 18.0);

    const eps = (epsRaw !== null && epsRaw !== undefined) ? Number(epsRaw) : NaN;
    const bvps = (bvpsRaw !== null && bvpsRaw !== undefined) ? Number(bvpsRaw) : NaN;
    const fcfPs = (fcfRaw !== null && fcfRaw !== undefined) ? Number(fcfRaw) : NaN;
    const epsG = (epsGRaw !== null && epsGRaw !== undefined) ? Number(epsGRaw) : 7.0;
    const histMeanPe = Number(histMeanRaw ?? 18.0);

    const graham = (Number.isFinite(eps) && eps > 0 && Number.isFinite(bvps) && bvps > 0)
      ? Math.sqrt(22.5 * eps * bvps)
      : null;

    const gClamped = Number.isFinite(epsG) ? Math.max(0, Math.min(18, epsG)) : 7.0;
    let baseCf = Number.isFinite(eps) ? eps : NaN;
    if (Number.isFinite(fcfPs) && fcfPs > 0 && Number.isFinite(eps) && eps > 0) {
      baseCf = 0.6 * eps + 0.4 * fcfPs;
    } else if (Number.isFinite(fcfPs) && fcfPs > 0 && (!Number.isFinite(eps) || eps <= 0)) {
      baseCf = fcfPs;
    }
    const dcf = (Number.isFinite(baseCf) && baseCf > 0)
      ? baseCf * (8.5 + 2.0 * gClamped) * (4.4 / 4.8)
      : null;

    const histPeFair = (Number.isFinite(eps) && eps > 0 && Number.isFinite(histMeanPe) && histMeanPe > 0)
      ? eps * histMeanPe
      : null;

    let intrinsic = null;
    const m = String(model || 'adaptive').toLowerCase();
    if (m === 'graham') {
      intrinsic = graham;
    } else if (m === 'dcf_growth') {
      intrinsic = dcf;
    } else if (m === 'hist_pe') {
      intrinsic = histPeFair;
    } else {
      const parts = [];
      if (graham !== null) parts.push([graham, isFinancial ? 0.55 : 0.15]);
      if (dcf !== null) parts.push([dcf, isFinancial ? 0.20 : 0.50]);
      if (histPeFair !== null) parts.push([histPeFair, isFinancial ? 0.25 : 0.35]);
      if (parts.length > 0) {
        let wSum = 0;
        let vSum = 0;
        for (const [val, w] of parts) {
          vSum += val * w;
          wSum += w;
        }
        intrinsic = wSum > 0 ? vSum / wSum : null;
      }
    }

    return { intrinsic, graham, dcf, histPeFair };
  }

  /**
   * 1. Warren Buffett & Benjamin Graham "Intelligent Investor" Main Chart Overlay (overlay=true).
   */
  function calculateBuffettValueOverlay(candles, params = {}, fundamentalsData = null) {
    const n = Array.isArray(candles) ? candles.length : 0;
    const model = String(params.model || 'adaptive').toLowerCase();
    const marginOfSafetyPct = Math.max(5, Math.min(60, Number(params.marginOfSafetyPct !== undefined ? params.marginOfSafetyPct : 25)));
    const overvaluedPct = Math.max(10, Math.min(150, Number(params.overvaluedPct !== undefined ? params.overvaluedPct : 35)));
    const requireQualityGuard = params.requireQualityGuard !== false;
    const requireTechConfirm = params.requireTechConfirm !== false;
    const showZones = params.showZones !== false;
    const showHud = params.showHud !== false;

    const src = fundamentalsData || params.fundamentalsData || null;
    const isEquity = src ? (src.isEquity !== false) : true;
    const rawPts = _sortTimedPointsAsc(src?.points || []);
    const curSummary = src?.current || null;

    const emptyArr = () => new Array(n).fill(null);
    const emptyBool = () => new Array(n).fill(false);

    if (n < 5 || !src || !isEquity || (rawPts.length === 0 && !curSummary)) {
      return {
        success: true,
        overlay: true,
        kind: 'BUFFETT_VALUE',
        hasData: false,
        isEquity,
        symbol: src?.symbol || '',
        currency: src?.currency || 'USD',
        source: src?.source || (src ? 'NO_DATA' : 'LOADING'),
        stale: Boolean(src?.stale),
        params: Object.assign({ model, marginOfSafetyPct, overvaluedPct, requireQualityGuard, requireTechConfirm, showZones, showHud }, params),
        intrinsicValue: emptyArr(),
        mosLine: emptyArr(),
        overvaluedLine: emptyArr(),
        grahamSeries: emptyArr(),
        discountPct: emptyArr(),
        regime: new Array(n).fill(0),
        buySignals: emptyBool(),
        sellSignals: emptyBool(),
        closeSignals: emptyBool(),
        trailStop: emptyArr(),
        position: new Array(n).fill(0),
        trades: [],
        stats: null,
        summary: curSummary,
        meta: src?.meta || null
      };
    }

    const sector = String(src?.meta?.sector || '').toLowerCase();
    const industry = String(src?.meta?.industry || '').toLowerCase();
    const isFinancial = sector.includes('financial') || industry.includes('bank') ||
      (curSummary && curSummary.pb !== null && curSummary.pb < 3.5 && (!curSummary.fcfPerShareTtm || curSummary.fcfPerShareTtm <= 0));

    const closes = getCloses(candles);
    const rsi14 = rsi(closes, 14);
    const ema21 = ema(closes, 21);

    const intrinsicValue = new Array(n).fill(null);
    const mosLine = new Array(n).fill(null);
    const overvaluedLine = new Array(n).fill(null);
    const grahamSeries = new Array(n).fill(null);
    const discountPct = new Array(n).fill(null);
    const regime = new Array(n).fill(0);
    const moatAligned = new Array(n).fill(null);
    const qualityOkSeries = new Array(n).fill(false);

    const m = rawPts.length;
    const firstTime = m > 0 ? Number(rawPts[0].time) : 0;
    let ptr = 0;

    for (let i = 0; i < n; i++) {
      const ct = Number(candles[i].time);
      let pt = null;
      if (m > 0) {
        if (Number.isFinite(ct) && ct >= firstTime) {
          while (ptr + 1 < m && Number(rawPts[ptr + 1].time) <= ct) {
            ptr++;
          }
          pt = rawPts[ptr];
        } else {
          continue; // Zero look-ahead prior to earliest filing
        }
      } else {
        pt = curSummary;
      }

      const vals = _computeIntrinsicValueFromSnapshot(m > 0 ? pt : null, curSummary, model, isFinancial);
      if (vals.intrinsic !== null && Number.isFinite(vals.intrinsic) && vals.intrinsic > 0) {
        const iv = vals.intrinsic;
        const mos = iv * (1 - marginOfSafetyPct / 100);
        const ov = iv * (1 + overvaluedPct / 100);
        intrinsicValue[i] = iv;
        mosLine[i] = mos;
        overvaluedLine[i] = ov;
        grahamSeries[i] = vals.graham;

        const c = closes[i];
        discountPct[i] = ((iv - c) / iv) * 100;
        if (c <= mos) regime[i] = 2; // Strong Buy / Margin of Safety
        else if (c < iv) regime[i] = 1; // Undervalued
        else if (c >= ov) regime[i] = -1; // Overvalued
        else regime[i] = 0; // Fair Value Zone

        const ptEps = m > 0 ? pt?.epsTtm : curSummary?.epsTtm;
        const ptFcf = m > 0 ? pt?.fcfPerShareTtm : curSummary?.fcfPerShareTtm;
        const ptMoat = (m > 0 ? pt?.moatScore : curSummary?.moatScore) ?? 50;
        moatAligned[i] = ptMoat;
        const hasEarningsOrCash = (ptEps !== null && ptEps !== undefined && ptEps > 0) || (ptFcf !== null && ptFcf !== undefined && ptFcf > 0);
        qualityOkSeries[i] = hasEarningsOrCash && ptMoat >= 40;
      }
    }

    const rawBuy = new Array(n).fill(false);
    const rawSell = new Array(n).fill(false);

    for (let i = 1; i < n; i++) {
      const iv = intrinsicValue[i];
      const mos = mosLine[i];
      const ov = overvaluedLine[i];
      if (iv === null || mos === null || ov === null) continue;

      const c = closes[i];
      const pc = closes[i - 1];
      const qualPass = !requireQualityGuard || qualityOkSeries[i];
      const inMos = c <= mos;
      const inDiscount = c <= iv * (1 - (marginOfSafetyPct * 0.5) / 100);

      if (requireTechConfirm) {
        const rCur = rsi14[i];
        const rPrev = rsi14[i - 1];
        const eCur = ema21[i];
        const ePrev = ema21[i - 1];
        const rsiHookUp = rCur !== null && rPrev !== null && rCur > rPrev && rPrev <= 42 && rCur >= 28;
        const emaReclaim = eCur !== null && ePrev !== null && c > eCur && pc <= ePrev;
        const enteredMos = mosLine[i - 1] !== null && c <= mos && pc > mosLine[i - 1] && rCur !== null && rCur <= 45;
        if (qualPass && ((inMos && (rsiHookUp || emaReclaim)) || (inDiscount && emaReclaim) || enteredMos)) {
          rawBuy[i] = true;
        }
        const rsiHookDown = rCur !== null && rPrev !== null && rCur < rPrev && rPrev >= 68;
        const emaLose = eCur !== null && ePrev !== null && c < eCur && pc >= ePrev;
        if (c >= ov && (rsiHookDown || emaLose)) {
          rawSell[i] = true;
        }
      } else {
        const prevMos = mosLine[i - 1];
        const prevOv = overvaluedLine[i - 1];
        if (qualPass && inMos && (prevMos === null || pc > prevMos)) {
          rawBuy[i] = true;
        }
        if (c >= ov && (prevOv === null || pc < prevOv)) {
          rawSell[i] = true;
        }
      }
    }

    const sim = _simulateBtcOverlayStrategy(candles, rawBuy, rawSell, {
      allowShort: false,
      trailPct: 0,
      feePct: 0.05,
      slippagePct: 0.02
    });

    const lastIdx = n - 1;
    const lastPrice = closes[lastIdx];
    const lastIv = intrinsicValue[lastIdx] ?? curSummary?.compositeFairValue ?? null;
    const lastMos = lastIv !== null ? lastIv * (1 - marginOfSafetyPct / 100) : null;
    const lastOv = lastIv !== null ? lastIv * (1 + overvaluedPct / 100) : null;
    const lastDiscount = (lastIv && lastIv > 0) ? ((lastIv - lastPrice) / lastIv) * 100 : null;
    const lastQualOk = qualityOkSeries[lastIdx] || ((curSummary?.moatScore ?? 50) >= 40 && ((curSummary?.epsTtm ?? 0) > 0 || (curSummary?.fcfPerShareTtm ?? 0) > 0));

    let verdict = 'FAIR VALUE';
    if (lastIv !== null) {
      if (!lastQualOk && lastPrice <= lastMos) verdict = 'VALUE TRAP RISK';
      else if (lastPrice <= lastMos) verdict = 'STRONG BUY (MOS)';
      else if (lastPrice < lastIv * 0.95) verdict = 'UNDERVALUED';
      else if (lastPrice >= lastOv) verdict = 'OVERVALUED';
      else if (lastPrice > lastIv * 1.1) verdict = 'SLIGHTLY EXPENSIVE';
    }

    return {
      success: true,
      overlay: true,
      kind: 'BUFFETT_VALUE',
      hasData: true,
      isEquity: true,
      symbol: src.symbol || '',
      currency: src.currency || 'USD',
      source: src.source || 'YAHOO_FUNDAMENTALS',
      stale: Boolean(src.stale),
      params: Object.assign({ model, marginOfSafetyPct, overvaluedPct, requireQualityGuard, requireTechConfirm, showZones, showHud }, params),
      intrinsicValue,
      mosLine,
      overvaluedLine,
      grahamSeries,
      discountPct,
      regime,
      rawBuy,
      rawSell,
      ...sim,
      summary: Object.assign({}, curSummary || {}, {
        activeFairValue: lastIv,
        activeMosTarget: lastMos,
        activeOvervaluedTarget: lastOv,
        discountPct: lastDiscount,
        qualityOk: lastQualOk,
        verdict
      }),
      meta: src.meta || null
    };
  }

  /**
   * 2. Historical Stock Valuation Multiples Subpane (P/E, P/B, P/FCF, Graham Product ±1σ/2σ).
   */
  function calculateStockValuationMultiples(candles, params = {}, fundamentalsData = null) {
    const n = Array.isArray(candles) ? candles.length : 0;
    const primaryMetric = String(params.primaryMetric || 'PE').toUpperCase();
    const showSecondaryPb = params.showSecondaryPb !== false;
    const showBands = params.showBands !== false;
    const bandLookback = Math.max(20, Math.min(500, Math.round(Number(params.bandLookback) || 120)));

    const src = fundamentalsData || params.fundamentalsData || null;
    const isEquity = src ? (src.isEquity !== false) : true;
    const rawPts = _sortTimedPointsAsc(src?.points || []);
    const curSummary = src?.current || null;

    const emptyArr = () => new Array(n).fill(null);
    const emptyBool = () => new Array(n).fill(false);

    if (n === 0 || !src || !isEquity || (rawPts.length === 0 && !curSummary)) {
      return {
        success: true,
        overlay: false,
        hasData: false,
        isEquity,
        source: src?.source || (src ? 'NO_DATA' : 'LOADING'),
        stale: Boolean(src?.stale),
        plots: [{ name: primaryMetric, color: '#38bdf8', width: 2.0, series: emptyArr() }],
        hlines: [{ value: 15, color: 'rgba(16, 185, 129, 0.65)', dashed: true, label: 'Graham P/E 15' }],
        fills: [],
        shapes: [],
        bands: [],
        peSeries: emptyArr(),
        pbSeries: emptyArr(),
        pfcfSeries: emptyArr(),
        grahamProdSeries: emptyArr(),
        buySignals: emptyBool(),
        sellSignals: emptyBool(),
        summary: curSummary
      };
    }

    const closes = getCloses(candles);
    const peSeries = new Array(n).fill(null);
    const pbSeries = new Array(n).fill(null);
    const pfcfSeries = new Array(n).fill(null);
    const grahamProdSeries = new Array(n).fill(null);
    const primarySeries = new Array(n).fill(null);

    const m = rawPts.length;
    const firstTime = m > 0 ? Number(rawPts[0].time) : 0;
    let ptr = 0;

    for (let i = 0; i < n; i++) {
      const ct = Number(candles[i].time);
      let pt = null;
      if (m > 0) {
        if (!Number.isFinite(ct) || ct < firstTime) continue;
        while (ptr + 1 < m && Number(rawPts[ptr + 1].time) <= ct) {
          ptr++;
        }
        pt = rawPts[ptr];
      } else {
        pt = curSummary;
      }

      const c = closes[i];
      const eps = m > 0 ? pt?.epsTtm : curSummary?.epsTtm;
      const bvps = m > 0 ? pt?.bvps : curSummary?.bvps;
      const fcfPs = m > 0 ? pt?.fcfPerShareTtm : curSummary?.fcfPerShareTtm;

      if (eps !== null && eps !== undefined && eps > 0) {
        peSeries[i] = Math.min(250, c / eps);
      }
      if (bvps !== null && bvps !== undefined && bvps > 0) {
        pbSeries[i] = Math.min(150, c / bvps);
      }
      if (fcfPs !== null && fcfPs !== undefined && fcfPs > 0) {
        pfcfSeries[i] = Math.min(250, c / fcfPs);
      }
      if (peSeries[i] !== null && pbSeries[i] !== null) {
        grahamProdSeries[i] = Math.min(500, peSeries[i] * pbSeries[i]);
      }

      if (primaryMetric === 'PB') primarySeries[i] = pbSeries[i];
      else if (primaryMetric === 'PFCF') primarySeries[i] = pfcfSeries[i];
      else if (primaryMetric === 'GRAHAM_PRODUCT') primarySeries[i] = grahamProdSeries[i];
      else primarySeries[i] = peSeries[i];
    }

    // Compute rolling historical mean & ±1σ/2σ bands on primarySeries
    const meanSeries = new Array(n).fill(null);
    const upper1Sigma = new Array(n).fill(null);
    const lower1Sigma = new Array(n).fill(null);
    const upper2Sigma = new Array(n).fill(null);
    const lower2Sigma = new Array(n).fill(null);

    if (showBands) {
      for (let i = 0; i < n; i++) {
        if (primarySeries[i] === null) continue;
        const start = Math.max(0, i - bandLookback + 1);
        let sum = 0;
        let cnt = 0;
        for (let k = start; k <= i; k++) {
          const v = primarySeries[k];
          if (v !== null && Number.isFinite(v)) {
            sum += v;
            cnt++;
          }
        }
        if (cnt >= 10) {
          const mean = sum / cnt;
          let sq = 0;
          for (let k = start; k <= i; k++) {
            const v = primarySeries[k];
            if (v !== null && Number.isFinite(v)) {
              sq += (v - mean) * (v - mean);
            }
          }
          const sd = Math.sqrt(sq / cnt);
          meanSeries[i] = mean;
          upper1Sigma[i] = mean + sd;
          lower1Sigma[i] = Math.max(0, mean - sd);
          upper2Sigma[i] = mean + 2 * sd;
          lower2Sigma[i] = Math.max(0, mean - 2 * sd);
        }
      }
    }

    const buySignals = new Array(n).fill(false);
    const sellSignals = new Array(n).fill(false);
    for (let i = 2; i < n; i++) {
      const cur = primarySeries[i];
      const prev = primarySeries[i - 1];
      const lo1 = lower1Sigma[i];
      const hi1 = upper1Sigma[i];
      if (cur === null || prev === null) continue;

      const prev2 = primarySeries[i - 2];
      const cheapThresh = primaryMetric === 'PB' ? 1.5 : (primaryMetric === 'GRAHAM_PRODUCT' ? 22.5 : 15);
      const expThresh = primaryMetric === 'PB' ? 8.0 : (primaryMetric === 'GRAHAM_PRODUCT' ? 90 : 35);

      if ((lo1 !== null && prev <= lo1 && cur > prev) || (prev2 !== null && prev <= cheapThresh && cur > prev && i > 5 && prev2 > prev)) {
        buySignals[i] = true;
      }
      if ((hi1 !== null && prev2 !== null && cur >= hi1 && cur < prev && prev >= prev2) || (cur >= expThresh && cur < prev && prev >= (upper2Sigma[i] || expThresh))) {
        sellSignals[i] = true;
      }
    }

    const metricLabel = primaryMetric === 'PB' ? 'P/B Ratio' : (primaryMetric === 'PFCF' ? 'P/FCF Ratio' : (primaryMetric === 'GRAHAM_PRODUCT' ? 'Graham (P/E × P/B)' : 'P/E Ratio (TTM)'));
    const plots = [{ name: metricLabel, color: '#38bdf8', width: 2.1, series: primarySeries }];
    if (showSecondaryPb && primaryMetric !== 'PB') {
      plots.push({ name: 'P/B (Book)', color: '#a855f7', width: 1.5, series: pbSeries });
    }
    if (showBands) {
      plots.push({ name: 'Hist Mean', color: 'rgba(250, 204, 21, 0.85)', width: 1.2, series: meanSeries });
    }

    const hlines = [];
    if (primaryMetric === 'PE' || primaryMetric === 'PFCF') {
      hlines.push({ value: 15, color: 'rgba(16, 185, 129, 0.65)', dashed: true, label: 'Graham Value (15x)' });
      hlines.push({ value: 30, color: 'rgba(239, 68, 68, 0.55)', dashed: true, label: 'Rich (30x)' });
    } else if (primaryMetric === 'PB') {
      hlines.push({ value: 1.5, color: 'rgba(16, 185, 129, 0.65)', dashed: true, label: 'Graham Book (1.5x)' });
    } else if (primaryMetric === 'GRAHAM_PRODUCT') {
      hlines.push({ value: 22.5, color: 'rgba(16, 185, 129, 0.75)', dashed: true, label: 'Graham Max (22.5)' });
    }

    const bands = showBands ? [
      { upper: upper1Sigma, lower: lower1Sigma, color: 'rgba(56, 189, 248, 0.10)' },
      { upper: upper2Sigma, lower: lower2Sigma, color: 'rgba(239, 68, 68, 0.05)' }
    ] : [];

    return {
      success: true,
      overlay: false,
      hasData: true,
      isEquity: true,
      primaryMetric,
      source: src.source || 'YAHOO_FUNDAMENTALS',
      stale: Boolean(src.stale),
      plots,
      hlines,
      fills: [],
      bands,
      shapes: [
        { conditions: buySignals, location: 'belowbar', color: '#10b981', shape: 'triangleup', text: 'CHEAP VAL' },
        { conditions: sellSignals, location: 'abovebar', color: '#ef4444', shape: 'triangledown', text: 'RICH VAL' }
      ],
      peSeries,
      pbSeries,
      pfcfSeries,
      grahamProdSeries,
      meanSeries,
      upper1Sigma,
      lower1Sigma,
      buySignals,
      sellSignals,
      summary: curSummary
    };
  }

  /**
   * 3. Buffett Financial Moat, ROE, FCF Yield & Piotroski F-Score Oscillator (overlay=false).
   */
  function calculateBuffettMoatScore(candles, params = {}, fundamentalsData = null) {
    const n = Array.isArray(candles) ? candles.length : 0;
    const showRoe = params.showRoe !== false;
    const showFcfYield = params.showFcfYield !== false;
    const strongMoatLevel = Math.max(50, Math.min(95, Number(params.strongMoatLevel) || 70));
    const weakMoatLevel = Math.max(15, Math.min(55, Number(params.weakMoatLevel) || 40));

    const src = fundamentalsData || params.fundamentalsData || null;
    const isEquity = src ? (src.isEquity !== false) : true;
    const rawPts = _sortTimedPointsAsc(src?.points || []);
    const curSummary = src?.current || null;

    const emptyArr = () => new Array(n).fill(null);
    const emptyBool = () => new Array(n).fill(false);

    if (n === 0 || !src || !isEquity || (rawPts.length === 0 && !curSummary)) {
      return {
        success: true,
        overlay: false,
        hasData: false,
        isEquity,
        source: src?.source || (src ? 'NO_DATA' : 'LOADING'),
        stale: Boolean(src?.stale),
        plots: [{ name: 'Buffett Moat (0-100)', color: '#10b981', width: 2.2, series: emptyArr() }],
        hlines: [
          { value: strongMoatLevel, color: 'rgba(16, 185, 129, 0.7)', dashed: true, label: `Wide Moat (${strongMoatLevel})` },
          { value: weakMoatLevel, color: 'rgba(239, 68, 68, 0.7)', dashed: true, label: `Weak / Risk (${weakMoatLevel})` }
        ],
        fills: [],
        shapes: [],
        bands: [],
        moatScoreSeries: emptyArr(),
        piotroskiSeries: emptyArr(),
        roeSeries: emptyArr(),
        fcfYieldSeries: emptyArr(),
        debtToEqSeries: emptyArr(),
        buySignals: emptyBool(),
        sellSignals: emptyBool(),
        summary: curSummary
      };
    }

    const closes = getCloses(candles);
    const moatScoreSeries = new Array(n).fill(null);
    const piotroskiSeries = new Array(n).fill(null);
    const roeSeries = new Array(n).fill(null);
    const fcfYieldSeries = new Array(n).fill(null);
    const debtToEqSeries = new Array(n).fill(null);

    const m = rawPts.length;
    const firstTime = m > 0 ? Number(rawPts[0].time) : 0;
    let ptr = 0;

    for (let i = 0; i < n; i++) {
      const ct = Number(candles[i].time);
      let pt = null;
      if (m > 0) {
        if (!Number.isFinite(ct) || ct < firstTime) continue;
        while (ptr + 1 < m && Number(rawPts[ptr + 1].time) <= ct) {
          ptr++;
        }
        pt = rawPts[ptr];
      } else {
        pt = curSummary;
      }

      const moat = m > 0 ? pt?.moatScore : curSummary?.moatScore;
      const fSc = m > 0 ? pt?.piotroskiFScore : curSummary?.piotroskiFScore;
      const roe = m > 0 ? pt?.roePct : curSummary?.roePct;
      const fcfPs = m > 0 ? pt?.fcfPerShareTtm : curSummary?.fcfPerShareTtm;
      const de = m > 0 ? pt?.debtToEquity : curSummary?.debtToEquity;

      moatScoreSeries[i] = (moat !== null && moat !== undefined) ? Number(moat) : null;
      piotroskiSeries[i] = (fSc !== null && fSc !== undefined) ? Number(fSc) : null;
      roeSeries[i] = (roe !== null && roe !== undefined) ? Math.max(-50, Math.min(120, Number(roe))) : null;
      debtToEqSeries[i] = (de !== null && de !== undefined) ? Number(de) : null;
      if (fcfPs !== null && fcfPs !== undefined && closes[i] > 0) {
        fcfYieldSeries[i] = Math.max(-30, Math.min(40, (Number(fcfPs) / closes[i]) * 100));
      }
    }

    const buySignals = new Array(n).fill(false);
    const sellSignals = new Array(n).fill(false);
    for (let i = 1; i < n; i++) {
      const mCur = moatScoreSeries[i];
      const mPrev = moatScoreSeries[i - 1];
      if (mCur === null || mPrev === null) continue;
      if (mCur >= strongMoatLevel && mPrev < strongMoatLevel) {
        buySignals[i] = true;
      }
      if (mCur < weakMoatLevel && mPrev >= weakMoatLevel) {
        sellSignals[i] = true;
      }
    }

    const plots = [{ name: 'Buffett Moat (0-100)', color: '#10b981', width: 2.2, series: moatScoreSeries }];
    if (showRoe) {
      plots.push({ name: 'ROE (%)', color: '#38bdf8', width: 1.5, series: roeSeries });
    }
    if (showFcfYield) {
      plots.push({ name: 'FCF Yield (%)', color: '#f59e0b', width: 1.5, series: fcfYieldSeries });
    }

    return {
      success: true,
      overlay: false,
      hasData: true,
      isEquity: true,
      source: src.source || 'YAHOO_FUNDAMENTALS',
      stale: Boolean(src.stale),
      plots,
      hlines: [
        { value: strongMoatLevel, color: 'rgba(16, 185, 129, 0.7)', dashed: true, label: `Wide Moat (${strongMoatLevel})` },
        { value: weakMoatLevel, color: 'rgba(239, 68, 68, 0.7)', dashed: true, label: `Weak / Risk (${weakMoatLevel})` },
        { value: 15, color: 'rgba(56, 189, 248, 0.45)', dashed: true, label: 'Min ROE 15%' }
      ],
      fills: [],
      bands: [],
      shapes: [
        { conditions: buySignals, location: 'belowbar', color: '#10b981', shape: 'triangleup', text: 'WIDE MOAT' },
        { conditions: sellSignals, location: 'abovebar', color: '#ef4444', shape: 'triangledown', text: 'MOAT WEAK' }
      ],
      moatScoreSeries,
      piotroskiSeries,
      roeSeries,
      fcfYieldSeries,
      debtToEqSeries,
      buySignals,
      sellSignals,
      summary: curSummary
    };
  }

  /**
   * 4. Macro Buffett Indicator (US Total Market Cap / Nominal GDP %, overlay=false).
   */
  function calculateMacroBuffettIndicator(candles, params = {}, macroBuffettData = null) {
    const n = Array.isArray(candles) ? candles.length : 0;
    const mode = String(params.mode || 'raw').toLowerCase(); // 'raw' | 'detrended'
    const smaLength = Math.max(2, Math.min(200, Math.round(Number(params.smaLength) || 20)));
    const undervaluedLevel = Number(params.undervaluedLevel !== undefined ? params.undervaluedLevel : (mode === 'detrended' ? -15 : 85));
    const overvaluedLevel = Number(params.overvaluedLevel !== undefined ? params.overvaluedLevel : (mode === 'detrended' ? 15 : 145));

    const src = macroBuffettData || params.macroBuffettData || null;
    const rawPts = _sortTimedPointsAsc(src?.points || []);

    const emptyArr = () => new Array(n).fill(null);
    const emptyBool = () => new Array(n).fill(false);

    if (n === 0 || rawPts.length === 0) {
      return {
        success: true,
        overlay: false,
        hasData: false,
        mode,
        source: src?.source || 'LOADING',
        stale: Boolean(src?.stale),
        plots: [{ name: mode === 'detrended' ? 'Buffett Detrended (%)' : 'US MktCap/GDP (%)', color: '#f59e0b', width: 2.2, series: emptyArr() }],
        hlines: [
          { value: undervaluedLevel, color: 'rgba(16, 185, 129, 0.7)', dashed: true, label: `Undervalued (${undervaluedLevel}%)` },
          { value: overvaluedLevel, color: 'rgba(239, 68, 68, 0.7)', dashed: true, label: `Overvalued (${overvaluedLevel}%)` }
        ],
        fills: [],
        shapes: [],
        bands: [],
        ratioSeries: emptyArr(),
        trendSeries: emptyArr(),
        detrendedSeries: emptyArr(),
        smaSeries: emptyArr(),
        buySignals: emptyBool(),
        sellSignals: emptyBool(),
        summary: src?.summary || null
      };
    }

    const ratioSeries = new Array(n).fill(null);
    const trendSeries = new Array(n).fill(null);
    const detrendedSeries = new Array(n).fill(null);
    const primarySeries = new Array(n).fill(null);

    const m = rawPts.length;
    const firstTime = Number(rawPts[0].time);
    let ptr = 0;

    for (let i = 0; i < n; i++) {
      const ct = Number(candles[i].time);
      if (!Number.isFinite(ct) || ct < firstTime) continue;
      while (ptr + 1 < m && Number(rawPts[ptr + 1].time) <= ct) {
        ptr++;
      }
      const pt = rawPts[ptr];
      const r = Number(pt.buffettRatioPct);
      const tr = Number(pt.trendPct);
      const dt = Number(pt.detrendedPct);
      if (Number.isFinite(r)) ratioSeries[i] = r;
      if (Number.isFinite(tr)) trendSeries[i] = tr;
      if (Number.isFinite(dt)) detrendedSeries[i] = dt;
      primarySeries[i] = mode === 'detrended' ? detrendedSeries[i] : ratioSeries[i];
    }

    const smaSeries = sma(primarySeries, smaLength);
    const buySignals = new Array(n).fill(false);
    const sellSignals = new Array(n).fill(false);

    for (let i = 1; i < n; i++) {
      const c = primarySeries[i];
      const p = primarySeries[i - 1];
      if (c === null || p === null) continue;
      if (c <= undervaluedLevel && p > undervaluedLevel) buySignals[i] = true;
      if (c >= overvaluedLevel && p < overvaluedLevel) sellSignals[i] = true;
    }

    const plots = [
      {
        name: mode === 'detrended' ? 'Buffett Detrended (%)' : 'US MktCap / GDP (%)',
        color: '#f59e0b',
        width: 2.2,
        series: primarySeries
      },
      {
        name: mode === 'detrended' ? `SMA (${smaLength})` : 'Secular Trend (%)',
        color: '#38bdf8',
        width: 1.5,
        series: mode === 'detrended' ? smaSeries : trendSeries
      }
    ];

    const hlines = mode === 'detrended'
      ? [
        { value: 0, color: 'rgba(148, 163, 184, 0.7)', dashed: true, label: '0% Fair Trend' },
        { value: undervaluedLevel, color: 'rgba(16, 185, 129, 0.7)', dashed: true, label: `Cheap (${undervaluedLevel}%)` },
        { value: overvaluedLevel, color: 'rgba(239, 68, 68, 0.7)', dashed: true, label: `Bubble (+${overvaluedLevel}%)` }
      ]
      : [
        { value: undervaluedLevel, color: 'rgba(16, 185, 129, 0.7)', dashed: true, label: `Undervalued (${undervaluedLevel}%)` },
        { value: 115, color: 'rgba(148, 163, 184, 0.65)', dashed: true, label: 'Fair Value (115%)' },
        { value: overvaluedLevel, color: 'rgba(239, 68, 68, 0.7)', dashed: true, label: `Overvalued (${overvaluedLevel}%)` }
      ];

    return {
      success: true,
      overlay: false,
      hasData: true,
      mode,
      source: src.source || 'WILSHIRE5000_WORLDBANK',
      stale: Boolean(src.stale),
      plots,
      hlines,
      fills: [],
      bands: [],
      shapes: [
        { conditions: buySignals, location: 'belowbar', color: '#10b981', shape: 'triangleup', text: 'MACRO BUY' },
        { conditions: sellSignals, location: 'abovebar', color: '#ef4444', shape: 'triangledown', text: 'MACRO TOP' }
      ],
      ratioSeries,
      trendSeries,
      detrendedSeries,
      smaSeries,
      buySignals,
      sellSignals,
      summary: src.summary || null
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
    bcwsma,
    kdj,
    calculateKDJ,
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
    runCustomScriptAsync,
    runStrategyBacktest,
    optimizeStrategy,
    // Custom Pine Indicators (Ported)
    calculateAdaptiveEFV,
    calculateFractalHarmonic,
    calculateBoilingPoint,
    calculateBtcConfluence,
    calculateBtcConfluencePi,
    calculateGlobalLiquidity,
    calculateGlobalM2,
    calculateUVOV,
    calculateHalvingProfit,
    calculateSentimentExtreme,
    calculateApexCycle,
    evaluateApexAlertSignal,
    calculateEmaStretchDivergence,
    // Institutional Smart Money, VWAP, MTF & Volatility Engines
    calculateSmartMoneyConcepts,
    calculateAnchoredVwap,
    calculateMtfConfluenceRadar,
    calculateCvdAbsorption,
    calculateVolatilitySqueeze,
    // Market Cipher Suite (A, B, SR, DBSI)
    calculateMarketCipherA,
    calculateMarketCipherB,
    calculateMarketCipherSR,
    calculateMarketCipherDBSI,
    calculateMMSessionLock,
    // BTC Champion Strategy Overlays
    calculateBtcMacdTrail,
    calculateBtcObvTrend,
    calculateBtcSmaCross,
    // Crypto Derivatives Financial Metrics
    calculateFundingRate,
    calculateOpenInterest,
    calculateLongShortRatio,
    calculateLiquidityHeatmap,
    // Bitcoin On-Chain Metrics
    calculateBtcLthInflation,
    // Stock Fundamental & Warren Buffett "Intelligent Investor" Suite
    calculateBuffettValueOverlay,
    calculateStockValuationMultiples,
    calculateBuffettMoatScore,
    calculateMacroBuffettIndicator,
    // Multi-Timeframe (MTF) Indicators
    calculateMtfEma,
    calculateMtfRsi,
    mtfEma: calculateMtfEma,
    mtfRsi: calculateMtfRsi,
    calculateRSI: rsi,
    calculateMACD: macd,
    calculateEMA: ema,
    calculateSMA: sma,
    calculateBollingerBands: bollingerBands,
    calculateSuperTrend: supertrend,
    calculateGaussianChannel: gaussianChannel,
    alignHtfSeries,
    buildCausalHtfCandles,
    isCryptoLikeSymbol,
    getTfSeconds,
    // Math & Indicator Helpers
    highest,
    lowest,
    change,
    crossover,
    crossunder,
    cross,
    stoch,
    pivothigh,
    pivotlow,
    accdist,
    roc,
    correlation,
    getCloses,
    getHighs,
    getLows,
    getOpens,
    getVolumes,
    getHL2,
    getHLC3,
    getOHLC4
  };
})();

if (typeof module !== 'undefined' && module.exports) {
  module.exports = IndicatorsEngine;
}
