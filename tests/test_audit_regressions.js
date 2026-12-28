const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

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
  assert.ok(veniceJs.includes('meta.shortName') && !veniceJs.includes('fc.intrinsicValue'), 'Venice Scorecard typo must stay fixed');
  assert.ok(veniceJs.includes('fc.dcfFairValue'), 'Venice Scorecard must reference fc.dcfFairValue');

  // Verify SuperTrend trend_flip mode & trade sizeUsd reporting
  const stRes = StrategyTesterEngine.runUniversalBacktest({
    strategyId: 'ind-supertrend',
    signalMode: 'trend_flip',
    direction: 'both',
    initialCapital: 1000,
    leverage: 1
  }, makeCandles(160, 50000, 3600));
  assert.strictEqual(stRes.success, true);
  assert.ok(stRes.trades.length > 0, 'SuperTrend trend_flip must produce trades');
  assert.ok(stRes.trades.every(t => Number.isFinite(t.sizeUsd) && t.sizeUsd > 0), 'Every trade must record positive sizeUsd');
  assert.ok(!appJs.includes('#dialog-symbol-search .cat-tab.active'), 'Stale .cat-tab selector bug must stay fixed');
  assert.ok(!html.includes('fonts.googleapis.com') && html.includes('/fonts/fonts.css'), 'Self-hosted fonts must be used instead of Google Fonts CDN');
  assert.ok(html.includes('<meta name="color-scheme" content="dark light">'), 'HTML must advertise color-scheme meta');
  console.log('✓ HTML unique IDs, self-hosted fonts, CSS legend/sidebar rules, Venice Scorecard & App contracts passed');

  // App version badge: visible in header + drawer, derived from the app.js ?v= query (single source of truth)
  assert.ok(html.includes('id="app-version-badge"'), 'Header app version badge missing in HTML');
  assert.ok(html.includes('id="drawer-app-version"'), 'Drawer app version badge missing in HTML');
  assert.ok(appJs.includes('applyAppVersionBadge(document)'), 'init must populate the version badge');
  const verStart = appJs.indexOf('// --- App Version helpers (test-extracted) ---');
  const verEnd = appJs.indexOf('// --- /App Version helpers ---');
  assert.ok(verStart !== -1 && verEnd > verStart, 'App version helper block not found in app.js');
  const verSandbox = {};
  vm.createContext(verSandbox);
  vm.runInContext(appJs.slice(verStart, verEnd) + '\n;globalThis.__v = { parseAppVersionFromScripts, applyAppVersionBadge };', verSandbox);
  assert.strictEqual(verSandbox.__v.parseAppVersionFromScripts(['/styles.css?v=77', '/app.js?v=77']), 'v77', 'version must come from app.js?v=');
  assert.strictEqual(verSandbox.__v.parseAppVersionFromScripts([]), 'v?', 'missing script tag must fall back to v?');
  const fakeBadge = { textContent: '' };
  const fakeDrawer = { textContent: '' };
  const fakeDoc = {
    querySelectorAll: () => [{ getAttribute: () => 'app.js?v=88' }],
    getElementById: (id) => id === 'app-version-badge' ? fakeBadge : (id === 'drawer-app-version' ? fakeDrawer : null)
  };
  assert.strictEqual(verSandbox.__v.applyAppVersionBadge(fakeDoc), 'v88');
  assert.strictEqual(fakeBadge.textContent, 'v88');
  assert.strictEqual(fakeDrawer.textContent, 'v88');
  console.log('✓ App version badge wiring & parser passed');
}

function testEngineSecurityMathAndCausality() {
  const candles = makeCandles(80, 1000, 3600);

  // 1. RegExp-aware sandbox check & 'this' keyword blocking
  const ctorConcatRes = IndicatorsEngine.runCustomScript("const c = (() => {})['const' + 'ructor'];", candles);
  assert.strictEqual(ctorConcatRes.success, false, 'Concatenated blocked property "constructor" must be rejected');
  const ctorRegexDesyncRes = IndicatorsEngine.runCustomScript("const r = /'/; const c = (() => {})['const' + 'ructor'];", candles);
  assert.strictEqual(ctorRegexDesyncRes.success, false, 'RegExp containing unmatched quote must not bypass concatenated constructor block');
  const evalDirectRes = IndicatorsEngine.runCustomScript("const r = /'/; eval('1');", candles);
  assert.strictEqual(evalDirectRes.success, false, 'eval after RegExp with quote must still be caught');
  const thisRes = IndicatorsEngine.runCustomScript("const g = (function(){ return this; })();", candles);
  assert.strictEqual(thisRes.success, false, '"this" access must be blocked in script sandbox');

  // 2. Fractional/zero period clamping (no infinite loop / NaN / infinite warmup)
  const closes = candles.map(c => c.close);
  const emaFrac = IndicatorsEngine.ema(closes, 1.5);
  assert.strictEqual(emaFrac.length, closes.length);
  assert.ok(Number.isFinite(emaFrac[emaFrac.length - 1]), 'Fractional period ema(closes, 1.5) must clamp safely');
  const rsiZero = IndicatorsEngine.rsi(closes, 0);
  assert.strictEqual(rsiZero.length, closes.length);

  // 3. Anchored VWAP (>=20 bars required) & causal bars 1..2 accumulation
  const avwapCandles = candles.slice(0, 30);
  const avwap = IndicatorsEngine.calculateAnchoredVwap(avwapCandles, { lookback: 25 });
  assert.ok(avwap && avwap.success && avwap.highAnchored && avwap.lowAnchored, 'AVWAP must return highAnchored/lowAnchored series');
  const hiIdx = avwap.highAnchored.anchorIdx;
  const loIdx = avwap.lowAnchored.anchorIdx;
  if (hiIdx + 2 < avwapCandles.length) {
    assert.ok(Number.isFinite(avwap.highAnchored.vwap[hiIdx + 1]), 'AVWAP high bar+1 must be finite');
    assert.ok(Number.isFinite(avwap.highAnchored.vwap[hiIdx + 2]), 'AVWAP high bar+2 must be finite');
  }
  if (loIdx + 2 < avwapCandles.length) {
    assert.ok(Number.isFinite(avwap.lowAnchored.vwap[loIdx + 1]), 'AVWAP low bar+1 must be finite');
    assert.ok(Number.isFinite(avwap.lowAnchored.vwap[loIdx + 2]), 'AVWAP low bar+2 must be finite');
  }

  // 4. SMC_PRO full structure event history (>500 bars)
  const bigCandles = makeCandles(650, 20000, 3600);
  const smc = IndicatorsEngine.calculateSmartMoneyConcepts(bigCandles, { swingLength: 5 });
  assert.ok(Array.isArray(smc.allStructureEvents), 'SMC_PRO must expose allStructureEvents');
  assert.ok(smc.allStructureEvents.length >= smc.structureEvents.length, 'allStructureEvents must retain full history');
  if (smc.allStructureEvents.length > 0 && smc.structureEvents.length > 0) {
    assert.ok(smc.allStructureEvents[0].bar <= smc.structureEvents[0].bar, 'allStructureEvents must preserve early bars');
  }

  // 5. Calendar-aligned 1M / 1W causal HTF builder
  const dailyCandles = [];
  let dt = Date.UTC(2025, 0, 15) / 1000; // Jan 15, 2025 -> Feb -> Mar
  for (let i = 0; i < 65; i++) {
    dailyCandles.push({ time: dt + i * 86400, open: 100 + i, high: 102 + i, low: 99 + i, close: 101 + i, volume: 500 });
  }
  const monthlyHtf = IndicatorsEngine.buildCausalHtfCandles(dailyCandles, '1M');
  assert.strictEqual(monthlyHtf.length, 3, '65 days across Jan-Mar 2025 must aggregate into 3 monthly candles');
  assert.strictEqual(monthlyHtf[0].time, Date.UTC(2025, 0, 1) / 1000, 'Month 1 bucket must align to Jan 1 UTC');
  assert.strictEqual(monthlyHtf[1].time, Date.UTC(2025, 1, 1) / 1000, 'Month 2 bucket (28-day Feb!) must align to Feb 1 UTC');
  assert.strictEqual(monthlyHtf[2].time, Date.UTC(2025, 2, 1) / 1000, 'Month 3 bucket must align to Mar 1 UTC');

  // 6. Proxy & Crypto-Only status metadata
  const gl = IndicatorsEngine.calculateGlobalLiquidity(candles, {});
  assert.strictEqual(gl.isSyntheticProxy, true, 'GLOBAL_LIQUIDITY must flag isSyntheticProxy: true');
  const gm2 = IndicatorsEngine.calculateGlobalM2(candles, {});
  assert.strictEqual(gm2.isSyntheticProxy, true, 'GLOBAL_M2 must flag isSyntheticProxy: true');
  assert.strictEqual(IndicatorsEngine.isCryptoLikeSymbol('AAPL'), false);
  assert.strictEqual(IndicatorsEngine.isCryptoLikeSymbol('BTCUSDT'), true);
  const frStock = IndicatorsEngine.calculateFundingRate(candles, [], { symbol: 'AAPL' });
  assert.strictEqual(frStock.unavailable, true, 'FUNDING_RATE on equity must report unavailable: true');
  const frFallback = IndicatorsEngine.calculateFundingRate(candles, [], { symbol: 'BTCUSDT' });
  assert.strictEqual(frFallback.isEstimated, true, 'Empty futures points on crypto must flag isEstimated: true');

  // 7. StrategyTester 1x Short liquidation check (>100% rally liquidates 1x short cleanly)
  const rallyCandles = makeCandles(40, 100, 86400);
  for (let i = 10; i < rallyCandles.length; i++) {
    const p = 100 + (i - 9) * 35; // climbs from 100 past 300+
    rallyCandles[i] = { ...rallyCandles[i], open: p - 5, high: p + 10, low: p - 10, close: p };
  }
  const shortLiq = StrategyTesterEngine.runUniversalBacktest({
    strategyId: 'ind-ema-20',
    signalMode: 'price_cross',
    direction: 'short',
    initialCapital: 1000,
    leverage: 1
  }, rallyCandles);
  assert.strictEqual(shortLiq.success, true);
  assert.ok(shortLiq.finalEquity >= 0, '1x Short equity must stay >= 0');

  console.log('✓ Engine security sandbox, fractional periods, AVWAP, SMC_PRO history, calendar HTF, proxy/crypto flags & 1x Short liquidation passed');
}

function testChartPaneAxisUndoAndParamKey() {
  const p = Object.create(ChartPane.prototype);
  p.options = { symbol: 'BTCUSDT', interval: '1h', scaleMode: 'normal', chartType: 'candles' };
  p.candles = makeCandles(50, 50000, 3600);
  p.scrollOffset = 12;
  p.barSpacing = 14;
  p.autoScale = false;
  p.priceScaleY = 1.8;
  p.priceOffsetY = 250;
  p.indicators = [];
  p.openTrades = [];
  p.drawings = [];
  p._lastSubpaneLayouts = [];
  p.getChartArea = () => ({ x: 0, y: 0, w: 600, h: 400 });
  p.canvas = { getBoundingClientRect: () => ({ left: 0, top: 0, width: 672, height: 428 }) };
  let autoScaleCalled = false;
  let fitContentCalled = false;
  p.setAutoScale = (v) => { p.autoScale = v; autoScaleCalled = true; };
  p.fitContent = () => { fitContentCalled = true; };

  // Y-axis double click (x > chartArea.w) calls setAutoScale(true) ONLY without fitContent()
  p._onDoubleClick({ clientX: 620, clientY: 150 });
  assert.strictEqual(autoScaleCalled, true, 'Y-axis double click must reset vertical autoScale');
  assert.strictEqual(fitContentCalled, false, 'Y-axis double click must NOT reset horizontal viewport');
  assert.strictEqual(p.scrollOffset, 12);
  assert.strictEqual(p.barSpacing, 14);

  // Shared tick helpers exist & behave cleanly
  const ticks = p._getPriceTickYs(360);
  assert.ok(Array.isArray(ticks) && ticks.length >= 2);
  assert.ok(Number.isFinite(p._getTimeTickIntervalBars()) && p._getTimeTickIntervalBars() >= 1);

  // Multi-instance indicator key differentiates params
  const k20 = p._getIndParamKey({ type: 'EMA', params: { period: 20 } });
  const k50 = p._getIndParamKey({ type: 'EMA', params: { period: 50 } });
  assert.notStrictEqual(k20, k50, '_getIndParamKey must distinguish EMA 20 from EMA 50');

  // Symbol-isolated undo/redo stacks via _getSymbolHistory, pushDrawingSnapshot, undo & redo
  p.render = () => {};
  p.drawings = [];
  p.pushDrawingSnapshot();
  p.drawings = [{ id: 'btc_1' }];
  assert.strictEqual(p._getSymbolHistory().undo.length, 1, 'BTCUSDT undo stack must have 1 snapshot');
  p.options.symbol = 'ETHUSDT';
  assert.strictEqual(p._getSymbolHistory().undo.length, 0, 'ETHUSDT undo stack must be isolated from BTCUSDT');
  assert.strictEqual(p.undo(), false, 'ETHUSDT undo on empty stack must return false');
  p.options.symbol = 'BTCUSDT';
  assert.strictEqual(p._getSymbolHistory().undo.length, 1, 'BTCUSDT undo stack must remain intact');
  assert.strictEqual(p.undo(), true, 'BTCUSDT undo must revert drawings');
  assert.strictEqual(p.drawings.length, 0);
  assert.strictEqual(p.redo(), true, 'BTCUSDT redo must restore drawing');
  assert.strictEqual(p.drawings[0].id, 'btc_1');

  console.log('✓ ChartPane Y-axis reset, tick helpers, _getIndParamKey & symbol-isolated Undo/Redo passed');
}

(async function main() {
  testChartPaneHudAllocationAndMicroPrecision();
  await testStrategyTesterQuantAndIsolation();
  testHtmlCssUiContracts();
  testEngineSecurityMathAndCausality();
  testChartPaneAxisUndoAndParamKey();
  console.log('\nALL AUDIT REGRESSION JS TESTS PASSED!');
})().catch(err => {
  console.error(err);
  process.exit(1);
});
