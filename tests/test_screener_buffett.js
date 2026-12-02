/**
 * OmniChart Studio — Market Screener 🎩 Buffett Value filter regression tests.
 * Covers the exact helpers used by PRO screener:
 *  - buildScreenerBuffettEntry (engine → compact screener row)
 *  - matchScreenerBuffettPreset (filter predicates)
 *  - isBuffettScreenerPreset (filter registration)
 */

const assert = require('assert');
const path = require('path');

global.window = global;
const IndicatorsEngine = require('../web/indicators_engine.js');
global.IndicatorsEngine = IndicatorsEngine;
require(path.join(__dirname, '..', 'web', 'pro_features.js'));

const pro = global.OmniProFeatures;
assert.ok(pro, 'OmniProFeatures must be exported to window');

function makeEquityCandles(prices, startTs = 1672531200, stepSec = 86400 * 7) {
  return prices.map((close, idx) => ({
    time: startTs + idx * stepSec,
    open: idx === 0 ? close : prices[idx - 1],
    high: close * 1.02,
    low: close * 0.98,
    close,
    volume: 1500000 + idx * 10000
  }));
}

function makeSampleFundamentals({ symbol = 'AAPL', currency = 'USD', weak = false } = {}) {
  const start = 1672531200;
  const step = 86400 * 45;
  const points = [];
  for (let i = 0; i < 12; i++) {
    points.push({
      time: start + i * step,
      date: new Date((start + i * step) * 1000).toISOString().slice(0, 10),
      epsTtm: weak ? -2.0 : 6.5,
      bvps: 24.0,
      fcfPerShareTtm: weak ? -1.5 : 7.0,
      roePct: weak ? -12.0 : 28.0,
      debtToEquity: 0.85,
      revGrowthPct: 11.0,
      piotroskiFScore: weak ? 2 : 8,
      moatScore: weak ? 22 : 82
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
      price: 140,
      pe: 21.5,
      pb: 5.8,
      pfcf: 20.0,
      compositeFairValue: weak ? 204 : 190
    }),
    points,
    trailingMultiples: []
  };
}

function candlesAt(price, count = 60) {
  return makeEquityCandles(new Array(count).fill(price));
}

console.log('Testing Market Screener 🎩 Buffett Value filters...');

// 1. Preset registration
{
  const presets = ['BUFFETT_MOS', 'BUFFETT_UNDERVALUED', 'BUFFETT_FAIR', 'BUFFETT_OVER', 'BUFFETT_TRAP', 'BUFFETT_DISCOUNT', 'BUFFETT_WIDE_MOAT'];
  presets.forEach(p => assert.strictEqual(pro.isBuffettScreenerPreset(p), true, `${p} must be recognized`));
  assert.strictEqual(pro.isBuffettScreenerPreset('ALL'), false);
  assert.strictEqual(pro.isBuffettScreenerPreset('RSI_OVERSOLD'), false);
  assert.strictEqual(pro.isBuffettScreenerPreset(null), false);
  console.log('✔ Buffett preset registration passed');
}

// 2. Margin of Safety / Undervalued entry (price far below intrinsic value)
{
  const fund = makeSampleFundamentals();
  const entry = pro.buildScreenerBuffettEntry(candlesAt(80), fund);
  assert.ok(entry, 'MOS entry must be produced');
  assert.strictEqual(entry.verdict, 'STRONG BUY (MOS)');
  assert.ok(entry.discountPct > 25, `MOS discount must exceed 25% (got ${entry.discountPct})`);
  assert.ok(entry.fairValue > 0, 'Fair value must be positive');
  assert.strictEqual(entry.moatScore, 82);
  assert.strictEqual(entry.piotroskiFScore, 8);
  assert.strictEqual(pro.matchScreenerBuffettPreset(entry, 'BUFFETT_MOS'), true);
  assert.strictEqual(pro.matchScreenerBuffettPreset(entry, 'BUFFETT_UNDERVALUED'), true);
  assert.strictEqual(pro.matchScreenerBuffettPreset(entry, 'BUFFETT_DISCOUNT'), true);
  assert.strictEqual(pro.matchScreenerBuffettPreset(entry, 'BUFFETT_OVER'), false);
  assert.strictEqual(pro.matchScreenerBuffettPreset(entry, 'BUFFETT_FAIR'), false);
  assert.strictEqual(pro.matchScreenerBuffettPreset(entry, 'BUFFETT_TRAP'), false);
  console.log('✔ MOS / Undervalued screener entry passed');
}

// 3. Overvalued entry (price far above intrinsic value)
{
  const fund = makeSampleFundamentals();
  const entry = pro.buildScreenerBuffettEntry(candlesAt(300), fund);
  assert.ok(entry, 'Overvalued entry must be produced');
  assert.strictEqual(entry.verdict, 'OVERVALUED');
  assert.ok(entry.discountPct < 0, 'Overvalued discount must be negative');
  assert.strictEqual(pro.matchScreenerBuffettPreset(entry, 'BUFFETT_OVER'), true);
  assert.strictEqual(pro.matchScreenerBuffettPreset(entry, 'BUFFETT_MOS'), false);
  assert.strictEqual(pro.matchScreenerBuffettPreset(entry, 'BUFFETT_DISCOUNT'), false);
  console.log('✔ Overvalued screener entry passed');
}

// 4. Fair value entry, rebuilt at the engine's own fair-value price
{
  const fund = makeSampleFundamentals();
  const base = pro.buildScreenerBuffettEntry(candlesAt(100), fund);
  assert.ok(base && Number.isFinite(base.fairValue));
  const entry = pro.buildScreenerBuffettEntry(candlesAt(base.fairValue), fund);
  assert.ok(entry);
  assert.strictEqual(entry.verdict, 'FAIR VALUE');
  assert.ok(Math.abs(entry.discountPct) < 1, `Fair value discount must be ~0 (got ${entry.discountPct})`);
  assert.strictEqual(pro.matchScreenerBuffettPreset(entry, 'BUFFETT_FAIR'), true);
  assert.strictEqual(pro.matchScreenerBuffettPreset(entry, 'BUFFETT_MOS'), false);
  console.log('✔ Fair value screener entry passed');
}

// 5. Value Trap Risk entry (weak moat, negative earnings & FCF while price is deep below book fair value)
{
  const fund = makeSampleFundamentals({ weak: true });
  const entry = pro.buildScreenerBuffettEntry(candlesAt(80), fund);
  assert.ok(entry, 'Trap entry must be produced');
  assert.strictEqual(entry.verdict, 'VALUE TRAP RISK');
  assert.strictEqual(entry.qualityOk, false);
  assert.strictEqual(pro.matchScreenerBuffettPreset(entry, 'BUFFETT_TRAP'), true);
  assert.strictEqual(pro.matchScreenerBuffettPreset(entry, 'BUFFETT_MOS'), false);
  assert.strictEqual(pro.matchScreenerBuffettPreset(entry, 'BUFFETT_WIDE_MOAT'), false);
  console.log('✔ Value Trap Risk screener entry passed');
}

// 6. Guard rails: non-equity, missing data and short candle history must not create rows
{
  const fund = makeSampleFundamentals();
  assert.strictEqual(pro.buildScreenerBuffettEntry(candlesAt(80), null), null);
  assert.strictEqual(pro.buildScreenerBuffettEntry(candlesAt(80), { ok: true, isEquity: false, points: [] }), null);
  assert.strictEqual(pro.buildScreenerBuffettEntry(candlesAt(80), Object.assign({}, fund, { ok: false })), null);
  assert.strictEqual(pro.buildScreenerBuffettEntry(makeEquityCandles([100, 101, 102]), fund), null);
  assert.strictEqual(pro.buildScreenerBuffettEntry([], fund), null);
  assert.strictEqual(pro.matchScreenerBuffettPreset(null, 'BUFFETT_MOS'), false);
  console.log('✔ Non-equity / missing-data guard rails passed');
}

// 7. Wide Moat + Piotroski preset predicate
{
  const mk = (moatScore, piotroskiFScore) => ({ verdict: 'FAIR VALUE', moatScore, piotroskiFScore, discountPct: 0 });
  assert.strictEqual(pro.matchScreenerBuffettPreset(mk(75, 7), 'BUFFETT_WIDE_MOAT'), true);
  assert.strictEqual(pro.matchScreenerBuffettPreset(mk(70, 9), 'BUFFETT_WIDE_MOAT'), true);
  assert.strictEqual(pro.matchScreenerBuffettPreset(mk(69, 9), 'BUFFETT_WIDE_MOAT'), false);
  assert.strictEqual(pro.matchScreenerBuffettPreset(mk(75, 6), 'BUFFETT_WIDE_MOAT'), false);
  assert.strictEqual(pro.matchScreenerBuffettPreset(mk(75, null), 'BUFFETT_WIDE_MOAT'), false);
  console.log('✔ Wide Moat + F-Score preset predicate passed');
}

// 8. Buffet discount threshold boundary
{
  const mk = (discountPct) => ({ verdict: 'UNDERVALUED', discountPct });
  assert.strictEqual(pro.matchScreenerBuffettPreset(mk(25), 'BUFFETT_DISCOUNT'), true);
  assert.strictEqual(pro.matchScreenerBuffettPreset(mk(24.99), 'BUFFETT_DISCOUNT'), false);
  assert.strictEqual(pro.matchScreenerBuffettPreset(mk(null), 'BUFFETT_DISCOUNT'), false);
  console.log('✔ Discount threshold boundary passed');
}

console.log('\nALL MARKET SCREENER 🎩 BUFFETT VALUE TESTS PASSED!');
