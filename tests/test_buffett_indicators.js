const assert = require('assert');
const fs = require('fs');
const path = require('path');

global.window = global;
const IndicatorsEngine = require('../web/indicators_engine.js');
global.IndicatorsEngine = IndicatorsEngine;
const StrategyTesterEngine = require('../web/strategy_tester.js');

function makeEquityCandles(prices, startTs = 1672531200, stepSec = 86400 * 7) {
  return prices.map((close, idx) => ({
    time: startTs + idx * stepSec,
    open: idx === 0 ? close : prices[idx - 1],
    high: close * 1.02,
    low: close * 0.98,
    close,
    volume: 1500000 + idx * 10000,
  }));
}

function makeSampleFundamentals({ symbol = 'AAPL', currency = 'USD', priceScale = 1.0 } = {}) {
  const start = 1672531200;
  const step = 86400 * 45;
  const points = [];
  for (let i = 0; i < 12; i++) {
    const iv = (160 + i * 4) * priceScale;
    const graham = (135 + i * 3) * priceScale;
    const dcf = (175 + i * 5) * priceScale;
    const histPeFair = (155 + i * 4) * priceScale;
    points.push({
      time: start + i * step,
      date: new Date((start + i * step) * 1000).toISOString().slice(0, 10),
      epsTtm: 6.5 * priceScale,
      bvps: 24.0 * priceScale,
      fcfPerShareTtm: 7.0 * priceScale,
      roePct: 28.0,
      debtToEquity: 0.85,
      revGrowthPct: 11.0,
      piotroskiFScore: 8,
      moatScore: 82,
      grahamNumber: graham,
      dcfValue: dcf,
      histPeFairValue: histPeFair,
      compositeFairValue: iv,
      peHistMean: 24.0,
      pbHistMean: 7.5,
      pfcfHistMean: 22.0,
    });
  }
  const lastPt = points[points.length - 1];
  return {
    ok: true,
    symbol,
    isEquity: true,
    currency,
    source: 'TEST_MOCK',
    stale: false,
    meta: { shortName: symbol, sector: 'Technology', industry: 'Consumer Electronics' },
    current: Object.assign({}, lastPt, {
      price: 140 * priceScale,
      pe: 21.5,
      pb: 5.8,
      pfcf: 20.0,
      grahamProduct: 21.5 * 5.8,
      peg: 1.4,
      fcfYieldPct: 5.0,
    }),
    points,
    trailingMultiples: [],
  };
}

function makeWeakFundamentals() {
  const base = makeSampleFundamentals({ symbol: 'TRAP' });
  base.points.forEach(p => {
    p.epsTtm = -2.0;
    p.fcfPerShareTtm = -1.5;
    p.roePct = -12.0;
    p.piotroskiFScore = 2;
    p.moatScore = 22;
  });
  base.current = Object.assign({}, base.points[base.points.length - 1], { price: 80 });
  return base;
}

function makeMacroBuffettData() {
  const start = 1640995200;
  const points = [];
  const ratios = [78, 82, 95, 110, 128, 152, 165, 148, 120, 80, 105, 155];
  for (let i = 0; i < ratios.length; i++) {
    const r = ratios[i];
    const trend = 120 + i * 1.5;
    points.push({
      time: start + i * 86400 * 90,
      date: new Date((start + i * 86400 * 90) * 1000).toISOString().slice(0, 10),
      buffettRatioPct: r,
      trendPct: trend,
      detrendedPct: Number((((r - trend) / trend) * 100).toFixed(2)),
    });
  }
  return {
    ok: true,
    symbol: 'US_MACRO_BUFFETT',
    source: 'TEST_MOCK',
    summary: {
      date: points[points.length - 1].date,
      buffettRatioPct: points[points.length - 1].buffettRatioPct,
      trendPct: points[points.length - 1].trendPct,
      detrendedPct: points[points.length - 1].detrendedPct,
      regime: 'MODESTLY_OVERVALUED',
    },
    points,
  };
}

console.log('Testing Stock Fundamental & Warren Buffett Indicator Suite...');

// 1. Buffett Value Overlay (MOS buy on dip + Overvalued trim + Quality Guard against Value Trap)
{
  // Warmup bars around ~140, then dip sharply into strong MOS (<85) and rebound, then surge past overvalued (>200) and roll over
  const prices = [];
  for (let i = 0; i < 80; i++) {
    if (i < 20) prices.push(140 + (i % 2 === 0 ? 2 : -2));
    else if (i < 35) prices.push(140 - (i - 20) * 4.5);
    else if (i < 50) prices.push(73 + (i - 35) * 6.0);
    else if (i < 68) prices.push(165 + (i - 50) * 5.5);
    else prices.push(264 - (i - 68) * 6);
  }
  const candles = makeEquityCandles(prices);
  const fund = makeSampleFundamentals();

  const res = IndicatorsEngine.calculateBuffettValueOverlay(candles, {
    model: 'adaptive',
    marginOfSafetyPct: 25,
    overvaluedPct: 35,
    requireQualityGuard: true,
    requireTechConfirm: true,
  }, fund);

  assert.strictEqual(res.success, true);
  assert.strictEqual(res.hasData, true);
  assert.strictEqual(res.intrinsicValue.length, candles.length);
  assert.ok(res.rawBuy.some(Boolean), 'High-moat stock dipping into MOS & reclaiming must generate Buffett BUY');
  assert.ok(res.rawSell.some(Boolean) || res.closeSignals.some(Boolean), 'Overvalued reversal must generate Buffett TRIM');

  // Quality Guard test: a low-moat, negative-earnings Value Trap must NOT trigger BUY!
  const trapFund = makeWeakFundamentals();
  const trapRes = IndicatorsEngine.calculateBuffettValueOverlay(candles, {
    model: 'adaptive',
    marginOfSafetyPct: 25,
    overvaluedPct: 35,
    requireQualityGuard: true,
    requireTechConfirm: false,
  }, trapFund);
  assert.strictEqual(trapRes.rawBuy.some(Boolean), false, 'Anti-Value-Trap Quality Guard must suppress BUY on weak negative-FCF stock');

  // Non-equity guard: must return hasData=false cleanly
  const nonEq = IndicatorsEngine.calculateBuffettValueOverlay(candles, {}, { ok: true, isEquity: false, points: [] });
  assert.strictEqual(nonEq.hasData, false);
  console.log('✔ BUFFETT_VALUE overlay, MOS signals, Value Trap Quality Guard & non-equity guard passed');
}

// 2. Historical Stock Valuation Multiples (PE, PB, PFCF, GRAHAM_PRODUCT + GBp alignment)
{
  const prices = Array.from({ length: 60 }, (_, i) => 120 + Math.sin(i * 0.25) * 45);
  const candles = makeEquityCandles(prices);
  const fund = makeSampleFundamentals();

  for (const metric of ['PE', 'PB', 'PFCF', 'GRAHAM_PRODUCT']) {
    const valRes = IndicatorsEngine.calculateStockValuationMultiples(candles, {
      primaryMetric: metric,
      showSecondaryPb: true,
      showBands: true,
      bandLookback: 30,
    }, fund);
    assert.strictEqual(valRes.success, true);
    assert.strictEqual(valRes.hasData, true);
    assert.strictEqual(valRes.plots[0].series.length, candles.length);
    assert.ok(valRes.plots[0].series.some(v => v !== null && Number.isFinite(v)), `${metric} must produce finite values`);
  }

  // Test GBp pence chart candles paired with GBp-scaled fundamentals (e.g. BGEO.L at ~4850p)
  const gbpCandles = makeEquityCandles(prices.map(p => p * 35)); // ~4200p
  const gbpFund = makeSampleFundamentals({ symbol: 'BGEO.L', currency: 'GBp', priceScale: 35 });
  const gbpVal = IndicatorsEngine.calculateStockValuationMultiples(gbpCandles, { primaryMetric: 'PE' }, gbpFund);
  const lastPe = gbpVal.peSeries[gbpVal.peSeries.length - 1];
  assert.ok(lastPe > 5 && lastPe < 45, `BGEO.L GBp P/E must stay realistic (~15-30x), got ${lastPe}`);
  console.log('✔ STOCK_VALUATION multiples (PE/PB/PFCF/GRAHAM_PRODUCT + GBp alignment) passed');
}

// 3. Buffett Moat & Piotroski Quality Score
{
  const prices = Array.from({ length: 100 }, (_, i) => 150 + i);
  const candles = makeEquityCandles(prices);
  const fund = makeSampleFundamentals();
  // Create a regime shift in moatScore from weak (<40) to strong (>=70) and back
  fund.points.forEach((p, idx) => {
    p.moatScore = idx < 4 ? 35 : (idx < 9 ? 84 : 32);
  });
  const moatRes = IndicatorsEngine.calculateBuffettMoatScore(candles, {
    strongMoatLevel: 70,
    weakMoatLevel: 40,
    showRoe: true,
    showFcfYield: true,
  }, fund);
  assert.strictEqual(moatRes.hasData, true);
  assert.ok(moatRes.buySignals.some(Boolean), 'Crossing >= 70 moat must emit WIDE MOAT signal');
  assert.ok(moatRes.sellSignals.some(Boolean), 'Dropping < 40 moat must emit MOAT WEAK signal');
  console.log('✔ BUFFETT_MOAT quality score & Piotroski F-Score signals passed');
}

// 4. Macro Buffett Indicator (Raw + Detrended)
{
  const start = 1640995200;
  const candles = Array.from({ length: 40 }, (_, i) => ({
    time: start + i * 86400 * 30,
    open: 4000 + i * 30,
    high: 4050 + i * 30,
    low: 3950 + i * 30,
    close: 4020 + i * 30,
    volume: 1000000,
  }));
  const macro = makeMacroBuffettData();
  const rawRes = IndicatorsEngine.calculateMacroBuffettIndicator(candles, { mode: 'raw' }, macro);
  const detRes = IndicatorsEngine.calculateMacroBuffettIndicator(candles, { mode: 'detrended' }, macro);
  assert.strictEqual(rawRes.hasData, true);
  assert.strictEqual(detRes.hasData, true);
  assert.ok(rawRes.ratioSeries.some(v => v !== null && v > 70));
  assert.ok(detRes.detrendedSeries.some(v => v !== null && v < 0));
  console.log('✔ MACRO_BUFFETT (raw & detrended) indicator passed');
}

// 5. Strategy Tester Integration across all 4 new indicators
{
  const prices = [];
  for (let i = 0; i < 70; i++) {
    prices.push(140 + Math.sin(i * 0.22) * 55 + (i > 40 ? 40 : 0));
  }
  const candles = makeEquityCandles(prices);
  const ctx = {
    stockFundamentals: makeSampleFundamentals(),
    macroBuffettData: makeMacroBuffettData(),
    scriptCode: '',
    futuresMetrics: null,
    btcLthOnchain: null,
    orderbook: null,
  };
  for (const sid of ['ind-buffett-value', 'ind-stock-valuation', 'ind-buffett-moat', 'ind-macro-buffett']) {
    const bt = StrategyTesterEngine.runUniversalBacktest({
      strategyId: sid,
      initialCapital: 10000,
    }, candles, ctx);
    assert.strictEqual(bt.success, true, `StrategyTester failed for ${sid}: ${bt.error}`);
    assert.strictEqual(bt.barsTested, candles.length);
    assert.ok(Number.isFinite(bt.finalEquity), `Non-finite equity for ${sid}`);
  }
  console.log('✔ Strategy Tester backtest execution passed for all 4 Buffett strategies');
}

console.log('\nALL BUFFETT & STOCK FUNDAMENTAL TESTS PASSED! 🏛️');
