const assert = require('assert');
const fs = require('fs');
const path = require('path');

global.window = global;
const IndicatorsEngine = require('../web/indicators_engine.js');
global.IndicatorsEngine = IndicatorsEngine;
const StrategyTesterEngine = require('../web/strategy_tester.js');
const ChartPane = require('../web/chart_engine.js');

const ROOT = path.join(__dirname, '..');

function makeCandles(count = 200, base = 50000, stepSec = 3600) {
  const out = [];
  let p = base;
  const start = 1700000000;
  for (let i = 0; i < count; i++) {
    const wave = Math.sin(i * 0.15) * (base * 0.03) + Math.cos(i * 0.05) * (base * 0.02);
    const close = Math.max(base * 0.05, p + wave * 0.25);
    const open = i === 0 ? base : out[i - 1].close;
    const high = Math.max(open, close) * 1.008;
    const low = Math.min(open, close) * 0.992;
    out.push({ time: start + i * stepSec, open, high, low, close, volume: 1000 + (i % 7) * 200 });
    p = close;
  }
  return out;
}

function testChartPaneHudAllocationAndMicroPrecision() {
  const fakePane = Object.create(ChartPane.prototype);
  fakePane.options = { symbol: 'VVVUSDT', interval: '1W', scaleMode: 'normal', chartType: 'candles' };
  fakePane.candles = [];
  fakePane._hudFrame = { nextY: 12 };
  fakePane._legendBounds = { left: 10, top: 8, right: 340, bottom: 52 };
  fakePane.getChartArea = () => ({ x: 0, y: 0, w: 500, h: 420 });

  const r1 = fakePane._allocateHudRect(286, 92, { rightInset: 2, plotW: 500, areaH: 420, minPlotW: 310, minAreaH: 150 });
  const r2 = fakePane._allocateHudRect(286, 98, { rightInset: 2, plotW: 500, areaH: 420, minPlotW: 310, minAreaH: 150 });
  assert.ok(r1, 'Expected first HUD rect on 500px split pane');
  assert.ok(r2, 'Expected second HUD rect stacked below first');
  assert.ok(r1.y >= fakePane._legendBounds.bottom + 8, `HUD y (${r1.y}) must clear legend bottom (${fakePane._legendBounds.bottom})`);
  assert.ok(r2.y >= r1.y + r1.h + 8, `Second HUD y (${r2.y}) must not overlap first HUD (${r1.y + r1.h})`);

  // Micro-cap epsilon & Prediction Market formatting
  const microPane = Object.create(ChartPane.prototype);
  microPane.options = { symbol: 'PEPEUSDT', interval: '1D', scaleMode: 'normal', chartType: 'candles' };
  assert.ok(microPane.formatPrice(0.00000123).includes('0.00000123'), 'Micro-cap price precision must be preserved');

  const predPane = Object.create(ChartPane.prototype);
  predPane.options = { symbol: 'POLY:fed-cut', interval: '1h', scaleMode: 'normal', chartType: 'candles' };
  predPane.candles = [
    { time: 1, open: 55, high: 99, low: 2, close: 62, volume: 10 },
    { time: 2, open: 62, high: 105, low: -4, close: 65, volume: 20 }
  ];
  predPane.getActiveCandles = () => predPane.candles;
  predPane.autoScale = true;
  predPane.priceZoom = 1;
  predPane.priceScaleY = 1;
  predPane.priceOffsetY = 0;
  predPane.priceLogOffsetY = 1;
  predPane.replayMode = false;
  predPane.indicators = [];
  predPane.openTrades = [];
  const range = predPane.getPriceRange({ start: 0, end: 1, count: 2 });
  assert.ok(Number.isFinite(range.min) && Number.isFinite(range.max) && range.min >= 0 && range.max <= 100, `Prediction market range [${range.min}, ${range.max}] must stay within [0, 100]`);
  assert.strictEqual(predPane.formatPrice(65.4), '65.4%');
  console.log('✓ ChartPane HUD stacker, micro-cap formatting, and Prediction [0,100] clamping passed');
}

async function testStrategyTesterQuantAndIsolation() {
  const sarRes = StrategyTesterEngine.runUniversalBacktest({
    strategyId: 'ind-sar',
    signalMode: 'flip',
    direction: 'both',
    initialCapital: 1000,
    leverage: 1
  }, makeCandles(160, 50000, 3600));
  assert.strictEqual(sarRes.success, true);
  assert.ok(sarRes.trades.length > 0, 'Parabolic SAR strategy must produce trades using .sar series');

  // Short span (< 0.02y ~ 7.3 days) returns null Sharpe & Sortino
  const shortRes = StrategyTesterEngine.runUniversalBacktest({
    strategyId: 'ind-ema-20',
    signalMode: 'price_cross',
    direction: 'long',
    initialCapital: 1000,
    leverage: 1
  }, makeCandles(40, 50000, 3600));
  assert.strictEqual(shortRes.sharpeRatio, null, 'Short sample (<0.02y) Sharpe must be null');
  assert.strictEqual(shortRes.sortinoRatio, null, 'Short sample (<0.02y) Sortino must be null');

  // Isolated margin liquidation under 10x leverage with large crash candle
  const crashCandles = makeCandles(80, 100, 86400);
  for (let i = 30; i < crashCandles.length; i++) {
    crashCandles[i] = { ...crashCandles[i], open: 100, high: 102, low: 50, close: 55 };
  }
  const liqRes = StrategyTesterEngine.runUniversalBacktest({
    strategyId: 'ind-ema-20',
    signalMode: 'price_cross',
    direction: 'long',
    initialCapital: 1000,
    leverage: 10,
    feePct: 0.06
  }, crashCandles);
  assert.ok(liqRes.finalEquity >= 0, 'Equity after isolated liquidation must never go negative');

  // Fee-adjusted pnlPct verification + async sandbox current_editor
  const customRes = await StrategyTesterEngine.runUniversalBacktestAsync({
    strategyId: 'current_editor',
    signalMode: 'custom_shapes',
    direction: 'long',
    initialCapital: 1000,
    feePct: 0.1
  }, makeCandles(120, 1000, 86400), {
    scriptCode: `
      const fast = ema(close, 5);
      const slow = ema(close, 15);
      plot(fast, { name: 'Fast', color: '#10b981' });
      plotShape(crossover(fast, slow), { location: 'belowbar', text: 'BUY', shape: 'triangleup' });
      plotShape(crossunder(fast, slow), { location: 'abovebar', text: 'SELL', shape: 'triangledown' });
    `
  });
  assert.strictEqual(customRes.success, true, 'runUniversalBacktestAsync must execute custom_editor scripts');
  for (const t of customRes.trades) {
    if (t.marginUsed > 0) {
      const expectedPct = (t.pnl / t.marginUsed) * 100;
      assert.ok(Math.abs(t.pnlPct - expectedPct) < 1e-6, 'Trade pnlPct must match fee-adjusted pnl / marginUsed');
    }
  }

  // Unified Optimizer/Comparator works identically
  const cmp = await StrategyTesterEngine.compareIndicatorsAsync(['ind-ema-20', 'ind-rsi'], { initialCapital: 1000 }, makeCandles(120, 50000, 86400));
  assert.strictEqual(cmp.success, true);
  assert.strictEqual(cmp.rows.length, 2, 'Comparator should evaluate requested indicators cleanly');
  console.log('✓ Strategy Tester SAR, short-span N/A Sharpe, fee pnlPct, liquidation, async custom script & comparator passed');
}

function testHtmlCssUiContracts() {
  const html = fs.readFileSync(path.join(ROOT, 'web', 'index.html'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'web', 'styles.css'), 'utf8');
  const appJs = fs.readFileSync(path.join(ROOT, 'web', 'app.js'), 'utf8');
  const veniceJs = fs.readFileSync(path.join(ROOT, 'web', 'venice_ai.js'), 'utf8');

  // Zero duplicate HTML element ids
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]);
  const seen = new Set();
  const dups = [];
  for (const id of ids) {
    if (seen.has(id)) dups.push(id);
    seen.add(id);
  }
  assert.deepStrictEqual(dups, [], `Duplicate HTML id attributes found: ${dups}`);

  assert.ok(html.includes('id="btn-toggle-sidebar"'), 'Desktop collapsible sidebar toggle button missing in HTML');
  assert.ok(html.includes('id="sync-session-only"'), 'Session-only PAT checkbox missing in Cloud Sync modal');
  assert.ok(!/onsubmit\s*=/.test(html), 'Inline onsubmit handlers must not remain in index.html');
  assert.ok(/\.chart-legend\s*\{[^}]*max-width:\s*calc\(100%\s*-\s*84px\)/.test(css), '.chart-legend price-axis protection missing in styles.css');
  assert.ok(css.includes('.studio-sidebar.collapsed'), '.studio-sidebar.collapsed CSS rule missing in styles.css');

  // Verify fixed scorecard & hotkeys
  assert.ok(veniceJs.includes('meta.shortName') && !veniceJs.includes('meta.name || symbol') === false || !veniceJs.includes('fc.intrinsicValue'), 'Venice Scorecard typo must stay fixed');
  assert.ok(veniceJs.includes('fc.dcfFairValue'), 'Venice Scorecard must reference fc.dcfFairValue');
  assert.ok(!appJs.includes('#dialog-symbol-search .cat-tab.active'), 'Stale .cat-tab selector bug must stay fixed');
  console.log('✓ HTML unique IDs, CSS legend/sidebar rules, Venice Scorecard & App contracts passed');
}

(async function main() {
  testChartPaneHudAllocationAndMicroPrecision();
  await testStrategyTesterQuantAndIsolation();
  testHtmlCssUiContracts();
  console.log('\nALL AUDIT REGRESSION JS TESTS PASSED!');
})().catch(err => {
  console.error(err);
  process.exit(1);
});
