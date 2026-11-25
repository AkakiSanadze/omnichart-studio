/**
 * OmniChart Studio - Indicators & Financial Math Unit Tests
 */

const assert = require('assert');
const IndicatorsEngine = require('../web/indicators_engine.js');

console.log('Testing OmniChart Indicators Engine...');

// 1. Test SMA null handling
{
  const series = [null, null, 10, 20, 30, 40, null, 50, 60, 70];
  const sma3 = IndicatorsEngine.sma(series, 3);
  
  // First two are null
  assert.strictEqual(sma3[0], null, 'sma[0] should be null');
  assert.strictEqual(sma3[1], null, 'sma[1] should be null');
  assert.strictEqual(sma3[2], null, 'sma[2] (1st valid) should be null for period 3');
  assert.strictEqual(sma3[3], null, 'sma[3] (2nd valid) should be null for period 3');
  // At index 4: values are 10, 20, 30 -> avg = 20
  assert.strictEqual(sma3[4], 20, 'sma[4] should be 20');
  // At index 5: values are 20, 30, 40 -> avg = 30
  assert.strictEqual(sma3[5], 30, 'sma[5] should be 30');
  // At index 6: null value resets window
  assert.strictEqual(sma3[6], null, 'sma[6] with null should be null');
  assert.strictEqual(sma3[7], null, 'sma[7] (1st valid after null) should be null');
  assert.strictEqual(sma3[8], null, 'sma[8] (2nd valid after null) should be null');
  // At index 9: values are 50, 60, 70 -> avg = 60
  assert.strictEqual(sma3[9], 60, 'sma[9] should be 60');
  console.log('✔ SMA null-handling test passed');
}

// 2. Test Ichimoku calculations & properties
{
  const candles = [];
  for (let i = 0; i < 60; i++) {
    candles.push({
      time: 1700000000 + i * 3600,
      open: 100 + i,
      high: 105 + i,
      low: 95 + i,
      close: 102 + i,
      volume: 1000
    });
  }
  const ichi = IndicatorsEngine.ichimoku(candles, 9, 26, 52, 26);
  assert(ichi.conversion, 'ichi should have conversion');
  assert(ichi.base, 'ichi should have base');
  assert(ichi.spanA, 'ichi should have spanA');
  assert(ichi.spanB, 'ichi should have spanB');
  assert(ichi.lagging, 'ichi should have lagging');
  assert.strictEqual(ichi.displacement, 26, 'displacement should be 26');

  // Verify lagging span at index i - 26 matches close of candle i
  assert.strictEqual(ichi.lagging[0], candles[26].close, 'Chikou span should match close at i + displacement');
  console.log('✔ Ichimoku test passed');
}

// 3. Test VPVR Value Area (70%)
{
  const candles = [
    { low: 100, high: 110, volume: 1000, open: 100, close: 105 },
    { low: 105, high: 115, volume: 2000, open: 105, close: 110 },
    { low: 110, high: 120, volume: 5000, open: 110, close: 115 },
    { low: 115, high: 125, volume: 1500, open: 115, close: 120 },
    { low: 120, high: 130, volume: 500, open: 120, close: 125 }
  ];
  const vpvr = IndicatorsEngine.computeVPVR(candles, 20);
  assert(vpvr, 'vpvr should compute');
  assert(vpvr.pocPrice > 0, 'pocPrice should be positive');
  assert(vpvr.vah !== undefined, 'VAH should be defined');
  assert(vpvr.val !== undefined, 'VAL should be defined');
  assert(vpvr.vah >= vpvr.pocPrice, 'VAH should be >= POC');
  assert(vpvr.val <= vpvr.pocPrice, 'VAL should be <= POC');
  console.log('✔ VPVR Value Area (VAH, VAL, POC) test passed');
}

// 4. Test Sandbox Loop Guard (Infinite loop prevention)
{
  const candles = [
    { time: 100, open: 10, high: 12, low: 9, close: 11, volume: 100 },
    { time: 200, open: 11, high: 13, low: 10, close: 12, volume: 100 }
  ];
  const tStart = Date.now();
  const res = IndicatorsEngine.runCustomScript(`
    let x = 0;
    while(true) {
      x++;
    }
  `, candles);
  const elapsed = Date.now() - tStart;
  assert(!res.success, 'Script with infinite loop must fail');
  assert(res.error.includes('limit exceeded') || res.error.includes('timed out'), 'Error must report loop guard limit');
  assert(elapsed < 2000, `Execution must terminate quickly (took ${elapsed}ms)`);
  console.log(`✔ Sandbox loop guard passed (terminated safely in ${elapsed}ms)`);
}

// 5. Test Backtester Look-Ahead Bias & Fee Deductions
{
  const candles = [];
  for (let i = 0; i < 40; i++) {
    candles.push({
      time: 1700000000 + i * 86400,
      open: 100 + i * 2,
      high: 105 + i * 2,
      low: 98 + i * 2,
      close: 102 + i * 2,
      volume: 1000
    });
  }

  // Script triggers Buy at bar 5 (shape below bar) and Sell at bar 10
  const scriptCode = `
    const buys = new Array(close.length).fill(false);
    const sells = new Array(close.length).fill(false);
    buys[5] = true;
    sells[10] = true;
    plotShape(buys, { location: 'belowbar', text: 'BUY' });
    plotShape(sells, { location: 'abovebar', text: 'SELL' });
  `;

  const backtest = IndicatorsEngine.runStrategyBacktest(scriptCode, candles, {
    initialCapital: 10000,
    tradeSizeUsd: 1000,
    feeRate: 0.001, // 0.1% fee
    slippagePct: 0.0005 // 0.05% slippage
  });

  assert(backtest.success, 'Backtest should succeed');
  assert.strictEqual(backtest.trades.length, 2, 'Should have 2 trades (LONG flipped by SELL at bar 11 + SHORT closed at dataset end)');
  assert.strictEqual(backtest.trades[0].reason, 'Signal Flip');
  assert.strictEqual(backtest.trades[1].side, 'SHORT');
  
  const trade = backtest.trades[0];
  // Look-ahead check:
  // Signal generated at bar 5 close. Entry MUST happen at bar 6 open (candles[6].open = 112) with slippage, NOT candle[5].close (112 vs 110)
  assert(trade.entryPrice > candles[5].close, 'Entry price must be at bar 6 open + slippage, not bar 5 close');
  assert(trade.feePaid > 0, 'Fees must be deducted');
  assert(backtest.profitFactor === Infinity || isFinite(backtest.profitFactor), 'Profit factor must be Infinity or finite number');
  console.log(`✔ Backtester look-ahead & fee verification passed: Trade entered at $${trade.entryPrice.toFixed(2)}, fee paid: $${trade.feePaid}`);
}

// 6. Test HTML escaping logic
{
  function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  const malicious = '<img src=x onerror=alert(1)>';
  const escaped = escapeHtml(malicious);
  assert(!escaped.includes('<img'), 'Must escape <');
  assert(!escaped.includes('>'), 'Must escape >');
  assert.strictEqual(escaped, '&lt;img src=x onerror=alert(1)&gt;');
  console.log('✔ HTML escaping XSS protection test passed');
}

// 7. Test RSI Zero Loss & Zero Gain Edge Cases
{
  // Strictly increasing series: 1, 2, 3, 4, 5, ...
  const upSeries = [];
  for (let i = 1; i <= 25; i++) upSeries.push(i * 10);
  const upRsi = IndicatorsEngine.rsi(upSeries, 14);
  assert.strictEqual(upRsi[14], 100, `RSI for monotonic up series at period must be 100, got ${upRsi[14]}`);
  assert.strictEqual(upRsi[24], 100, `RSI for monotonic up series at end must be 100, got ${upRsi[24]}`);

  // Strictly decreasing series
  const downSeries = [];
  for (let i = 25; i >= 1; i--) downSeries.push(i * 10);
  const downRsi = IndicatorsEngine.rsi(downSeries, 14);
  assert.strictEqual(downRsi[14], 0, `RSI for monotonic down series must be 0, got ${downRsi[14]}`);
  console.log('✔ RSI zero-loss and zero-gain edge cases passed (100.0 / 0.0)');
}

// 8. Test Backtester Continuous Mark-to-Market Drawdown Tracking
{
  // Create scenario where trade enters at $100, price drops to $50 during the trade (50% drawdown),
  // but recovers back to $100 and exits at breakeven.
  // Realized PnL is ~0, but maxDrawdown must capture the ~$500 adverse excursion!
  const candles = [];
  const startTs = 1700000000;
  // Bar 0: initial
  candles.push({ time: startTs, open: 100, high: 100, low: 100, close: 100, volume: 100 });
  // Bar 1: buy signal at close
  candles.push({ time: startTs + 3600, open: 100, high: 100, low: 100, close: 100, volume: 100 });
  // Bar 2: order executes at open ($100), position opened with $1000 size (10 units)
  candles.push({ time: startTs + 7200, open: 100, high: 100, low: 100, close: 100, volume: 100 });
  // Bar 3: huge intra-trade drop to $50
  candles.push({ time: startTs + 10800, open: 100, high: 100, low: 50, close: 50, volume: 100 });
  // Bar 4: still at $50
  candles.push({ time: startTs + 14400, open: 50, high: 55, low: 48, close: 50, volume: 100 });
  // Bar 5: bounce back to $100, exit signal at close
  candles.push({ time: startTs + 18000, open: 80, high: 100, low: 80, close: 100, volume: 100 });
  // Bar 6: exits at open ($100)
  candles.push({ time: startTs + 21600, open: 100, high: 100, low: 100, close: 100, volume: 100 });

  const scriptCode = `
    const buys = new Array(close.length).fill(false);
    const sells = new Array(close.length).fill(false);
    buys[1] = true;
    sells[5] = true;
    plotShape(buys, { location: 'belowbar', text: 'BUY' });
    plotShape(sells, { location: 'abovebar', text: 'SELL' });
  `;

  const bt = IndicatorsEngine.runStrategyBacktest(scriptCode, candles, {
    initialCapital: 10000,
    tradeSizeUsd: 1000,
    feeRate: 0.0,
    slippagePct: 0.0
  });

  assert(bt.success, 'Backtest should succeed');
  assert.strictEqual(bt.trades.length, 2, 'Should have 2 trades (LONG flip at bar 6 + SHORT close at end)');
  // At $50 close on 10 units, floating loss was ($100 - $50) * 10 = $500
  // Mark-to-market drawdown must be approximately $500, NOT $0!
  assert(bt.maxDrawdown >= 490, `Max drawdown must reflect intra-trade floating loss ($500), got ${bt.maxDrawdown}`);
  assert(bt.maxDrawdownPct >= 4.9, `Max drawdown pct must reflect ~5%, got ${bt.maxDrawdownPct}%`);
  console.log(`✔ Backtester intra-trade mark-to-market drawdown tracking passed: DD = $${bt.maxDrawdown} (${bt.maxDrawdownPct}%)`);
}

// 9. Test All 9 Custom Pine Indicators
{
  // Generate 120 bars of realistic price data across multi-year period
  const testCandles = [];
  const baseTime = 1589155200; // 2020-05-11 (3rd Halving)
  let p = 9000;
  for (let i = 0; i < 150; i++) {
    const t = baseTime + i * 86400 * 7; // Weekly bars
    const changePct = ((i % 7) - 3) * 0.02;
    p = Math.max(100, p * (1 + changePct));
    const h = p * 1.04;
    const l = p * 0.96;
    const o = (p + l) / 2;
    testCandles.push({
      time: t,
      open: o,
      high: h,
      low: l,
      close: p,
      volume: 10000 + (i % 10) * 1000
    });
  }

  // (1) Adaptive EFV Indicator
  const efv = IndicatorsEngine.calculateAdaptiveEFV(testCandles, { length: 21 });
  assert(efv.success, 'EFV should compute successfully');
  assert.strictEqual(efv.plots.length, 4, 'EFV should have 4 plots (Composite, Energy, Freq, Vib)');
  assert.strictEqual(efv.hlines.length, 2, 'EFV should have 2 hlines (70, 30)');
  assert(efv.plots[0].series.some(v => v !== null && v > 0), 'EFV composite must have positive values');
  assert(efv.plots[0].series.every(v => v === null || (v >= 0 && v <= 100)), 'EFV composite must be clamped [0, 100]');
  assert(efv.plots[3].series.every(v => v === null || (v >= 0 && v <= 100)), 'EFV vibration must be clamped [0, 100]');
  console.log('✔ Custom Indicator 1: Adaptive EFV Indicator passed');

  // (2) Fractal Harmonic Indicator
  const fh = IndicatorsEngine.calculateFractalHarmonic(testCandles, { fastLength: 5, slowLength: 20 });
  assert(fh.success, 'Fractal Harmonic should compute successfully');
  assert.strictEqual(fh.plots.length, 1, 'Fractal Harmonic should have 1 oscillator plot');
  assert(fh.plots[0].series.some(v => v !== null && !isNaN(v)), 'Oscillator must have valid numeric values');
  assert(fh.shapes.length >= 2, 'Fractal Harmonic should have BUY and SELL signal shapes');
  console.log('✔ Custom Indicator 2: Fractal Harmonic Indicator passed');

  // (3) Boiling Point Indicator
  const bp = IndicatorsEngine.calculateBoilingPoint(testCandles, { minAccumulationDays: 240 });
  assert(bp.success, 'Boiling Point should compute successfully');
  assert.strictEqual(bp.plots.length, 3, 'Boiling Point should have 3 plots (BP, Lower, Upper)');
  assert.strictEqual(bp.hlines.length, 3, 'Boiling Point should have 3 hlines (80, 60, 40)');
  assert(bp.fills.length >= 3, 'Boiling Point should have 3 zone fills');
  assert(bp.plots[0].series.every(v => v === null || (v >= 0 && v <= 100)), 'Boiling Point values must be in 0-100 range');
  console.log('✔ Custom Indicator 3: Enhanced Bitcoin Boiling Point passed');

  // (4) BTC Confluence Indicator
  const conf = IndicatorsEngine.calculateBtcConfluence(testCandles);
  assert(conf.success, 'BTC Confluence should compute successfully');
  assert.strictEqual(conf.plots.length, 1, 'BTC Confluence should have 1 combined plot');
  assert.strictEqual(conf.hlines.length, 2, 'BTC Confluence should have 2 hlines (80, 20)');
  assert(conf.plots[0].series.every(v => v === null || (v >= 0 && v <= 100)), 'Confluence values must be clamped in 0-100 range');
  console.log('✔ Custom Indicator 4: BTC Confluence Indicator passed');

  // (5) BTC Confluence with Pi Cycle 2
  const confPi = IndicatorsEngine.calculateBtcConfluencePi(testCandles, { useWeeklyData: true });
  assert(confPi.success, 'BTC Confluence with Pi Cycle should compute successfully');
  assert.strictEqual(confPi.plots.length, 3, 'BTC Confluence Pi should have 3 plots (Combined, Pi Line, Position Size)');
  assert(confPi.shapes.length >= 2, 'BTC Confluence Pi should have signal shapes');
  assert(confPi.plots[2].series.every(v => v === null || (v >= 15 && v <= 100)), 'Position size % must be between 15% and 100%');
  console.log('✔ Custom Indicator 5: BTC Confluence with Pi Cycle 2 passed');

  // (6) Global Liquidity Index
  const liq = IndicatorsEngine.calculateGlobalLiquidity(testCandles);
  assert(liq.success, 'Global Liquidity should compute successfully');
  assert.strictEqual(liq.plots.length, 2, 'Global Liquidity should have 2 plots (Liquidity, Oscillator)');
  assert(liq.plots[0].series.some(v => v !== null && v >= 0 && v <= 100), 'Liquidity index must be within 0-100 range');
  assert(liq.plots[1].series.some(v => v !== null && v >= 0 && v <= 100), 'Oscillator values must be within 0-100 range');
  console.log('✔ Custom Indicator 6: Global Liquidity Index for Crypto passed');

  // (7) Global M2 Money Supply
  const m2 = IndicatorsEngine.calculateGlobalM2(testCandles);
  assert(m2.success, 'Global M2 should compute successfully');
  assert.strictEqual(m2.plots.length, 2, 'Global M2 should have 2 plots (Global M2, 10 SMA)');
  assert(m2.plots[0].series.some(v => v !== null && v > 50), 'Global M2 should be positive in trillions');
  console.log('✔ Custom Indicator 7: Global M2 Money Supply passed');

  // (8) Undervalued-Overvalued Indicator (UV-OV)
  const uvov = IndicatorsEngine.calculateUVOV(testCandles, { length: 20, overBought: 70, overSold: 30 });
  assert(uvov.success, 'UV-OV should compute successfully');
  assert.strictEqual(uvov.plots.length, 1, 'UV-OV should have 1 plot');
  assert.strictEqual(uvov.hlines.length, 3, 'UV-OV should have 3 hlines');
  assert(uvov.plots[0].series.every(v => v === null || (v >= 0 && v <= 100)), 'UV-OV values must be in 0-100 valuation range');
  console.log('✔ Custom Indicator 8: Undervalued-Overvalued Indicator passed');

  // (9) Bitcoin Halving Cycle Profit
  const halving = IndicatorsEngine.calculateHalvingProfit(testCandles);
  assert(halving.success, 'Bitcoin Halving Profit should compute successfully');
  assert.strictEqual(halving.overlay, true, 'Bitcoin Halving Profit must be an overlay indicator');
  assert(halving.lines.length >= 1, 'Halving should have milestone vertical lines');
  assert(halving.labels.length >= 1, 'Halving should have milestone labels');
  assert(halving.bands.length >= 2, 'Halving should have both Profit and DCA bands');
  console.log('✔ Custom Indicator 9: Bitcoin Halving Cycle Profit passed');

  // Custom Indicator 10: Bloodbath & Tattoo Sentiment Index
  const extremeSentiment = IndicatorsEngine.calculateSentimentExtreme(testCandles, { length: 20, rsiLength: 14, bloodLevel: 15, tattooLevel: 85 });
  assert(extremeSentiment.success, 'Sentiment Extreme calculation must succeed');
  assert.strictEqual(extremeSentiment.sentiment.length, testCandles.length, 'Sentiment length must match candles length');
  assert(extremeSentiment.plots.length >= 2, 'Must include at least Sentiment Index and Signal Pulse plots');
  assert(extremeSentiment.hlines.length >= 5, 'Must include 5 tier levels (15, 30, 50, 70, 85)');
  assert(extremeSentiment.shapes.length >= 4, 'Must include sniper triggers and DCA/Trim dots shapes');

  // Verify bounded [0, 100]
  for (let i = 0; i < extremeSentiment.sentiment.length; i++) {
    const v = extremeSentiment.sentiment[i];
    if (v !== null) {
      assert(v >= 0 && v <= 100, `Sentiment at index ${i} (${v}) must be within [0, 100]`);
    }
  }

  // Crash capitulation scenario: 40 flat bars followed by a violent 35% plunge with massive volume shock and lower wick absorption
  const crashCandles = [];
  for (let i = 0; i < 40; i++) {
    crashCandles.push({
      time: 1700000000 + i * 3600,
      open: 100,
      high: 102,
      low: 98,
      close: 100,
      volume: 1000
    });
  }
  // Plunge bars
  crashCandles.push({
    time: 1700000000 + 40 * 3600,
    open: 100,
    high: 100,
    low: 80,
    close: 82,
    volume: 5000
  });
  crashCandles.push({
    time: 1700000000 + 41 * 3600,
    open: 82,
    high: 83,
    low: 65,
    close: 68,
    volume: 8000
  });
  // Climax capitulation bar with heavy lower absorption wick (open 68, high 72, low 50, close 66 -> lower wick = 66-50 = 16 / range 22 = 72.7%)
  crashCandles.push({
    time: 1700000000 + 42 * 3600,
    open: 68,
    high: 72,
    low: 50,
    close: 66,
    volume: 15000
  });
  // Follow-through green bounce candle
  crashCandles.push({
    time: 1700000000 + 43 * 3600,
    open: 66,
    high: 75,
    low: 65,
    close: 74,
    volume: 6000
  });

  const crashRes = IndicatorsEngine.calculateSentimentExtreme(crashCandles, { length: 15, rsiLength: 7, bloodLevel: 25, tattooLevel: 80 });
  const hasBloodbath = crashRes.inBloodbath.some(Boolean);
  assert(hasBloodbath, 'Crash scenario must push indicator into inBloodbath zone (<= 25)');
  const hasBloodBuy = crashRes.signals.bloodBuy.some(Boolean);
  assert(hasBloodBuy, 'Crash scenario with lower absorption wick must trigger 🩸 BLOOD BUY signal');
  console.log('✔ Custom Indicator 10: Bloodbath & Tattoo Sentiment Index passed');

  // (10) Test running user Pine Script source directly through runCustomScript
  const pineScripts = [
    '//@version=5\nindicator("Adaptive EFV Indicator", shorttitle="AdaptEFV", overlay=false)',
    '//@version=5\nindicator("Advanced Multi-Timeframe Fractal Harmonic Indicator", overlay=false)',
    '//@version=5\nindicator("Enhanced Bitcoin Boiling Point Indicator", overlay=false)',
    '//@version=6\nindicator("BTC Confluence Indicator", overlay=false)',
    '//@version=6\nindicator("BTC Confluence Indicator with Pi Cycle 2", overlay=false)',
    '//@version=5\nindicator("Global Liquidity Index for Crypto", overlay=false)',
    '//@version=6\nindicator("Global M2 Money Supply (USD) with 10 SMA", overlay=false)',
    '//@version=5\nindicator("Undervalued-Overvalued Indicator", shorttitle="UV-OV")',
    '//@version=5\nindicator(title="Bitcoin Halving Cycle Profit", overlay=true)',
    '//@version=5\nindicator("Bloodbath & Tattoo Sentiment", overlay=false)'
  ];

  for (let idx = 0; idx < pineScripts.length; idx++) {
    const res = IndicatorsEngine.runCustomScript(pineScripts[idx], testCandles);
    assert(res.success, `Pine Script #${idx + 1} execution must succeed`);
  }
  console.log('✔ Direct Pine Script Execution for all 10 scripts passed');

  // (11) Test Script Studio JS Sandbox with ta.macd and overlay options
  const sandboxScript = `
    const macdData = ta.macd(close, 12, 26, 9);
    const hist = close.map((_, i) => macdData.macd[i] - macdData.signal[i]);
    plot(hist, { name: 'MACD Hist', color: '#10b981' });
    plotBand(close, close, { name: 'Close Band' });
    plotShape(crossover(close, ta.sma(close, 10)), { text: 'CROSS' });
  `;
  const sandboxRes = IndicatorsEngine.runCustomScript(sandboxScript, testCandles, { overlay: true });
  assert(sandboxRes.success, 'Custom JS script execution in sandbox must succeed without error');
  assert.strictEqual(sandboxRes.overlay, true, 'Overlay parameter must be respected in sandbox execution');
  assert.strictEqual(sandboxRes.plots.length, 1, 'Sandbox script should have 1 plot');
  assert.strictEqual(sandboxRes.bands.length, 1, 'Sandbox script should have 1 band');
  assert.strictEqual(sandboxRes.shapes.length, 1, 'Sandbox script should have 1 shape');
  console.log('✔ Script Studio JS Sandbox execution with ta.macd & overlay options passed');

  // (12) Test alertcondition in Custom Script
  const alertScript = `
    const sma20 = ta.sma(close, 20);
    const bullCross = crossover(close, sma20);
    alertcondition(bullCross, 'Bull Cross', 'Price crossed above SMA20');
  `;
  const alertRes = IndicatorsEngine.runCustomScript(alertScript, testCandles);
  assert(alertRes.success, 'Script with alertcondition should succeed');
  assert(Array.isArray(alertRes.alertConditions), 'Script result should contain alertConditions array');
  assert.strictEqual(alertRes.alertConditions.length, 1, 'Should have registered 1 alert condition');
  assert.strictEqual(alertRes.alertConditions[0].title, 'Bull Cross');
  console.log('✔ Script alertcondition unit test passed');

  // (13) Test Crypto Derivatives Metrics (Funding Rate, Open Interest, Long/Short Ratio)
  const dummyCandles = [];
  for (let i = 0; i < 50; i++) {
    dummyCandles.push({
      time: 1700000000 + i * 3600,
      open: 50000 + i * 10,
      high: 50500 + i * 10,
      low: 49500 + i * 10,
      close: 50200 + i * 10,
      volume: 1000
    });
  }

  // Funding Rate calculation
  const fundRes = IndicatorsEngine.calculateFundingRate(dummyCandles);
  assert.strictEqual(fundRes.rates.length, 50, 'Funding rates array length must match candles');
  assert(typeof fundRes.currentRate === 'number', 'currentRate must be a number');
  console.log('✔ calculateFundingRate test passed');

  // Open Interest calculation
  const oiRes = IndicatorsEngine.calculateOpenInterest(dummyCandles);
  assert.strictEqual(oiRes.values.length, 50, 'OI values length must match candles');
  assert.strictEqual(oiRes.usdValues.length, 50, 'OI USD values length must match candles');
  assert(oiRes.currentOI > 0, 'Current OI must be > 0');
  console.log('✔ calculateOpenInterest test passed');

  // Long/Short Ratio calculation
  const lsRes = IndicatorsEngine.calculateLongShortRatio(dummyCandles);
  assert.strictEqual(lsRes.ratios.length, 50, 'L/S ratios length must match candles');
  assert.strictEqual(lsRes.longPcts.length, 50, 'L/S longPcts length must match candles');
  assert.strictEqual(lsRes.shortPcts.length, 50, 'L/S shortPcts length must match candles');
  assert.strictEqual(Math.round((lsRes.longPcts[0] + lsRes.shortPcts[0]) * 100) / 100, 1.0, 'LongPct + ShortPct must sum to 1.0');
  console.log('✔ calculateLongShortRatio test passed');

  // (14) Test Strategy Tester Pro (strategy.entry/close, Sharpe & Sortino ratios, Grid Search Optimizer)
  const stratScript = `
    const fast = ta.ema(close, params.fast || 5);
    const slow = ta.ema(close, params.slow || 15);
    const buyCond = crossover(fast, slow);
    const sellCond = crossunder(fast, slow);
    strategy.entry('Long', strategy.long, buyCond);
    strategy.close('Long', sellCond);
  `;

  const btRes = IndicatorsEngine.runStrategyBacktest(stratScript, dummyCandles, { initialCapital: 10000 });
  assert(btRes.success, 'Backtest with strategy.entry and strategy.close must succeed');
  assert(typeof btRes.sharpeRatio === 'number', 'Sharpe ratio must be computed as a number');
  assert(typeof btRes.sortinoRatio === 'number', 'Sortino ratio must be computed as a number');
  assert(Array.isArray(btRes.trades), 'Trades must be an array');
  console.log(`✔ Strategy Tester Pro: trades=${btRes.totalTrades}, Sharpe=${btRes.sharpeRatio}, Sortino=${btRes.sortinoRatio}`);

  // Test Grid Search Optimizer
  const optGrid = { fast: [3, 5, 8], slow: [12, 15, 20] };
  const optRes = IndicatorsEngine.optimizeStrategy(stratScript, dummyCandles, optGrid, { initialCapital: 10000 });
  assert(optRes.success, 'Optimizer must succeed');
  assert.strictEqual(optRes.totalRuns, 9, '3x3 grid must yield 9 combination runs');
  assert(optRes.best, 'Optimizer must return best parameter set');
  assert(optRes.best.params.fast !== undefined, 'Best params must contain fast parameter');
  console.log(`✔ Strategy Optimizer: best params=${JSON.stringify(optRes.best.params)}, best NetProfit=$${optRes.best.netProfit}`);

  // Test Bloodbath & Tattoo Sentiment backtest execution
  const seBtScript = `
    // @version=5
    // Bloodbath & Tattoo Contrarian Reversal Strategy
    indicator('Bloodbath & Tattoo Sentiment', overlay=false)
  `;
  const seBtRes = IndicatorsEngine.runStrategyBacktest(seBtScript, crashCandles, { initialCapital: 10000 });
  assert(seBtRes.success, 'Bloodbath & Tattoo backtest must execute successfully');
  console.log(`✔ Strategy Tester with Bloodbath & Tattoo Sentiment: trades=${seBtRes.totalTrades}, finalEquity=$${seBtRes.finalEquity}`);

  // Regression tests for Bucket A fixes
  // 1) Flat volume/price MFI must return neutral 50 rather than 100
  const flatCandles = Array.from({ length: 20 }, (_, i) => ({
    time: 1700000000 + i * 3600, open: 100, high: 100, low: 100, close: 100, volume: 0
  }));
  const flatMfi = IndicatorsEngine.mfi(flatCandles, 14);
  assert.strictEqual(flatMfi[19], 50, 'Flat-flow MFI must be neutral 50');

  // 2) wma/stdev/highest/lowest invalid inputs must safely return empty/nulls instead of throwing
  assert.deepStrictEqual(IndicatorsEngine.wma(null, 5), [], 'wma(null) must return empty array');
  assert.deepStrictEqual(IndicatorsEngine.stdev([1, 2, 3], 0), [null, null, null], 'stdev with period<=0 must return nulls');
  assert.deepStrictEqual(IndicatorsEngine.highest([1, 2, 3], -2), [null, null, null], 'highest with period<=0 must return nulls');
  assert.deepStrictEqual(IndicatorsEngine.lowest([1, 2, 3], 0), [null, null, null], 'lowest with period<=0 must return nulls');

  // 3) calculateBtcConfluencePi must respect explicit 0 thresholds
  const piZeroRes = IndicatorsEngine.calculateBtcConfluencePi(dummyCandles, { obLevel: 0, osLevel: 0, useWeeklyData: false });
  assert.strictEqual(piZeroRes.hlines[0].value, 0, 'calculateBtcConfluencePi must preserve explicit 0 obLevel');
  assert.strictEqual(piZeroRes.hlines[2].value, 0, 'calculateBtcConfluencePi must preserve explicit 0 osLevel');

  // 4) runStrategyBacktest shape precedence: explicit BUY/SELL text wins over location
  const shapeScript = `
    const cond = close.map((_, i) => i === 5 || i === 15);
    plotShape(cond, { text: 'SELL NOW', location: 'belowbar' });
  `;
  const shapeTest = IndicatorsEngine.runStrategyBacktest(shapeScript, dummyCandles, { initialCapital: 10000 });
  assert(shapeTest && shapeTest.success, 'Shape precedence backtest must succeed');
  assert(shapeTest.trades.length > 0 && shapeTest.trades[0].side === 'SHORT', 'SELL text must open SHORT despite belowbar location');
  console.log('✔ Bucket A IndicatorsEngine regression tests passed');

  // Phase 3 Regression Tests: Parameter Aliases & Canonical Schemas
  const p3Candles = dummyCandles.slice();
  const ichiCanon = IndicatorsEngine.ichimoku(p3Candles, 9, 26, 52, 26);
  assert(ichiCanon && ichiCanon.tenkan && ichiCanon.kijun, 'Ichimoku canonical computation must succeed');

  const stochCanon = IndicatorsEngine.stochastic(p3Candles, 14, 3, 3);
  assert(stochCanon && stochCanon.k && stochCanon.d, 'Stochastic canonical computation must succeed');

  const kcCanon = IndicatorsEngine.keltnerChannels(p3Candles, 20, 1.5, 10);
  assert(kcCanon && kcCanon.middle && kcCanon.upper && kcCanon.lower, 'Keltner canonical computation must succeed');

  console.log('✔ Phase 3 Parameter Schema & Indicator tests passed');

  // Phase 5 Regression Tests: Sandbox security, ADX Wilder, Gaussian period=1, ta.cci/ta.mfi single arg
  // 1) Sandbox security: globalThis/localStorage/fetch are shadowed as undefined
  global.localStorage = { getItem: () => 'leak_secret_token' };
  global.fetch = () => 'leak_fetch';
  const exploitScript = `
    const isIsolated = (typeof localStorage === 'undefined' || localStorage === null) &&
                       (typeof fetch === 'undefined' || fetch === null) &&
                       (typeof window === 'undefined' || window === null);
    plot(close.map(() => isIsolated ? 1 : 0), { name: 'Isolated' });
  `;
  const secRes = IndicatorsEngine.runCustomScript(exploitScript, dummyCandles);
  assert(secRes.success, 'Sandbox script should run');
  assert.strictEqual(secRes.plots[0].series[0], 1, 'Sandbox MUST shadow window/localStorage/fetch as undefined');
  delete global.localStorage;
  delete global.fetch;

  // 2) ADX Wilder bounds and monotonicity
  const adxRes = IndicatorsEngine.adx(dummyCandles, 14);
  assert(Array.isArray(adxRes.adx), 'ADX must return adx array');
  assert(adxRes.adx.some(v => v !== null && !isNaN(v)), 'ADX must have valid numbers');
  assert(adxRes.adx.every(v => v === null || (v >= 0 && v <= 100)), 'ADX must be bounded in [0, 100]');

  // 3) Gaussian Filter with period=1 must not crash or return constant NaN
  const gfOne = IndicatorsEngine.gaussianFilter(dummyCandles.map(c => c.close), 1, 4);
  assert.strictEqual(gfOne.length, dummyCandles.length, 'Gaussian filter length must match input');
  assert(gfOne.some(v => v !== null && !isNaN(v)), 'Gaussian filter with period=1 must produce valid numbers');

  // 4) Single-argument ta.cci and ta.mfi calls
  const taSingleArgScript = `
    const cciVal = ta.cci(14);
    const mfiVal = ta.mfi(14);
    plot(cciVal, { name: 'CCI' });
    plot(mfiVal, { name: 'MFI' });
  `;
  const taRes = IndicatorsEngine.runCustomScript(taSingleArgScript, dummyCandles);
  assert(taRes.success, 'ta.cci(14) and ta.mfi(14) single argument calls must succeed');
  assert(taRes.plots[0].series.some(v => v !== null && !isNaN(v)), 'ta.cci(14) must output valid series');
  assert(taRes.plots[1].series.some(v => v !== null && !isNaN(v)), 'ta.mfi(14) must output valid series');

  // 5) Strategy optimizer returns truncated flag
  const optGridTrunc = { p1: [1, 2, 3, 4, 5], p2: [1, 2, 3, 4, 5], p3: [1, 2, 3, 4] }; // 100 combinations > 64
  const optResTrunc = IndicatorsEngine.optimizeStrategy("plot(close);", dummyCandles, optGridTrunc);
  assert.strictEqual(optResTrunc.totalCombinations, 100, 'Total combinations must be 100');
  assert.strictEqual(optResTrunc.truncated, true, 'Optimizer must report truncated: true when > 64');
  assert.strictEqual(optResTrunc.totalRuns, 64, 'Total runs must be capped at 64');

  console.log('✔ Phase 5 Sandbox security, ADX Wilder, Gaussian, ta.cci/mfi & Optimizer tests passed');

  // 6) BTC Apex Cycle Adaptive Strategy (Daily & Intraday modes + Optimizer)
  const fs = require('fs');
  const path = require('path');
  const appJsText = fs.readFileSync(path.join(__dirname, '..', 'web', 'app.js'), 'utf8');
  const apexMatch = appJsText.match(/name:\s*"BTC Apex Cycle Adaptive"[\s\S]*?code:\s*\(([\s\S]*?)\),\s*updatedAt:/);
  assert(apexMatch && apexMatch[1], 'BTC Apex Cycle Adaptive script must exist in web/app.js');
  const apexCode = new Function('return (' + apexMatch[1] + ')')();

  // Synthetic 250-bar Daily bull->bear cycle
  const dailyCycle = [];
  for (let i = 0; i < 250; i++) {
    const px = i < 140 ? (10000 + i * 250 + Math.sin(i * 0.25) * 400) : (45000 - (i - 140) * 220 + Math.sin(i * 0.25) * 400);
    dailyCycle.push({
      time: 1700000000 + i * 86400,
      open: px - 80,
      high: px + 260,
      low: px - 260,
      close: px,
      volume: 1000 + (i % 15) * 80
    });
  }
  const apexDailyBt = IndicatorsEngine.runStrategyBacktest(apexCode, dailyCycle, { initialCapital: 10000, feeRate: 0.0006 });
  assert(apexDailyBt.success, 'BTC Apex Cycle Adaptive Daily backtest must succeed');
  assert(apexDailyBt.totalTrades >= 1, 'BTC Apex Cycle Adaptive Daily must generate trades on trend cycle');
  assert(apexDailyBt.netProfit > 0, `BTC Apex Cycle Adaptive Daily should be profitable on clear cycle, got ${apexDailyBt.netProfit}`);
  assert(apexDailyBt.plots.some(p => p.name === 'Apex Fast EMA'), 'Daily mode must plot Apex Fast EMA');

  // Synthetic 260-bar 4H swing cycle
  const swing4h = dailyCycle.concat(dailyCycle.slice(0, 10)).map((c, idx) => ({
    ...c,
    time: 1700000000 + idx * 14400
  }));
  const apex4hBt = IndicatorsEngine.runStrategyBacktest(apexCode, swing4h, { initialCapital: 10000, feeRate: 0.0006 });
  assert(apex4hBt.success, 'BTC Apex Cycle Adaptive 4H backtest must succeed');
  assert(apex4hBt.plots.some(p => p.name === 'Apex HMA'), 'Intraday mode must plot Apex HMA');

  // Optimizer grid check
  const apexOpt = IndicatorsEngine.optimizeStrategy(apexCode, dailyCycle, { fastLen: [14, 16], longTrail: [4.0, 4.5] }, { initialCapital: 10000 });
  assert(apexOpt.success && apexOpt.totalRuns === 4 && apexOpt.best, 'BTC Apex Cycle Adaptive optimizer sweep must succeed');
  console.log(`✔ BTC Apex Cycle Adaptive tests passed (Daily Net=$${apexDailyBt.netProfit}, trades=${apexDailyBt.totalTrades}, 4H success=true)`);

  // 7) Built-in APEX_CYCLE Indicator Engine (calculateApexCycle)
  const apexIndDaily = IndicatorsEngine.calculateApexCycle(dailyCycle);
  assert.strictEqual(apexIndDaily.success, true, 'calculateApexCycle must succeed on daily candles');
  assert.strictEqual(apexIndDaily.mode, '1D+', 'Daily candles must trigger 1D+ mode');
  assert.strictEqual(apexIndDaily.isDailyOrHigher, true, 'isDailyOrHigher must be true for 86400s bars');
  assert(Array.isArray(apexIndDaily.fastEma) && apexIndDaily.fastEma.some(v => v !== null), 'Daily mode must compute fastEma');
  assert(Array.isArray(apexIndDaily.slowEma) && apexIndDaily.slowEma.some(v => v !== null), 'Daily mode must compute slowEma');
  assert(apexIndDaily.buySignals.some(Boolean), 'Daily cycle must emit BUY signal');
  assert(apexIndDaily.trailStop.some(v => v !== null), 'Daily cycle must emit non-null trailStop while in position');
  for (let i = 0; i < dailyCycle.length; i++) {
    if (apexIndDaily.position[i] !== 0) {
      assert(typeof apexIndDaily.trailStop[i] === 'number' && !isNaN(apexIndDaily.trailStop[i]), `Active position at bar ${i} must have numeric trailStop`);
    } else {
      assert.strictEqual(apexIndDaily.trailStop[i], null, `Flat bar ${i} must have null trailStop`);
    }
  }

  const apexInd4h = IndicatorsEngine.calculateApexCycle(swing4h, { allowShort: false, hmaLen: 21 });
  assert.strictEqual(apexInd4h.success, true, 'calculateApexCycle must succeed on 4H candles');
  assert.strictEqual(apexInd4h.mode, '4H', '14400s bars must trigger 4H mode');
  assert.strictEqual(apexInd4h.isDailyOrHigher, false, '4H mode must have isDailyOrHigher=false');
  assert.strictEqual(apexInd4h.fastEma, null, 'Intraday/4H mode uses HMA instead of fastEma');
  assert(Array.isArray(apexInd4h.hmaLine) && apexInd4h.hmaLine.some(v => v !== null), '4H mode must compute hmaLine');
  assert(!apexInd4h.sellSignals.some(Boolean), 'allowShort=false must suppress SHORT signals');

  // Test millisecond timestamps on 1H intraday + gap resilience + PnL stats across all timeframes (1m..1M)
  const tfCases = [
    { sec: 60, expectMode: 'INTRADAY', expectLabel: '1m' },
    { sec: 300, expectMode: 'INTRADAY', expectLabel: '5m' },
    { sec: 900, expectMode: 'INTRADAY', expectLabel: '15m' },
    { sec: 3600, expectMode: 'INTRADAY', expectLabel: '1H' },
    { sec: 14400, expectMode: '4H', expectLabel: '4H' },
    { sec: 86400, expectMode: '1D+', expectLabel: '1D' },
    { sec: 604800, expectMode: '1D+', expectLabel: '1W' },
    { sec: 2592000, expectMode: '1D+', expectLabel: '1M' }
  ];
  for (const tc of tfCases) {
    const tfBars = swing4h.map((c, idx) => ({
      ...c,
      // Inject a synthetic timestamp gap at index 1 to ensure median-dt resists outliers
      time: (idx === 0 ? 1700000000000 : 1700000000000 + (idx + 3) * tc.sec * 1000)
    }));
    const tfRes = IndicatorsEngine.calculateApexCycle(tfBars);
    assert.strictEqual(tfRes.success, true, `TF ${tc.expectLabel} must succeed`);
    assert.strictEqual(tfRes.mode, tc.expectMode, `TF ${tc.expectLabel} mode mismatch`);
    assert.strictEqual(tfRes.tfLabel, tc.expectLabel, `TF label mismatch for ${tc.sec}s`);
    assert(tfRes.stats && typeof tfRes.stats.cumulativePct === 'number', `TF ${tc.expectLabel} must include stats.cumulativePct`);
    assert(Array.isArray(tfRes.trades), `TF ${tc.expectLabel} must include trades array`);
    assert.strictEqual(tfRes.exitPnlByBar.length, tfBars.length, `TF ${tc.expectLabel} exitPnlByBar length mismatch`);
  }

  // Verify PnL statistics invariants & zero-fee vs non-zero-fee impact on Daily cycle
  assert(apexIndDaily.stats.totalTrades >= 1, 'Daily cycle indicator must track >= 1 closed trade');
  assert(apexIndDaily.stats.cumulativePct > 0, `Expected positive compounded PnL on daily uptrend cycle, got ${apexIndDaily.stats.cumulativePct}%`);
  assert(apexIndDaily.stats.winRate >= 0 && apexIndDaily.stats.winRate <= 100, 'winRate must stay within [0, 100]');
  const apexZeroFee = IndicatorsEngine.calculateApexCycle(dailyCycle, { feePct: 0, slippagePct: 0 });
  assert(apexZeroFee.stats.cumulativePct > apexIndDaily.stats.cumulativePct, 'Zero-fee cumulativePct must exceed fee-adjusted cumulativePct');
  for (const tr of apexIndDaily.trades) {
    assert(apexIndDaily.exitPnlByBar[tr.signalExitBar] === tr, 'exitPnlByBar must point to corresponding closed trade on exit signal bar');
  }

  // Short-history 4H slice (e.g. 160 bars < default 200 macroLen) must still compute macroEma without returning empty series
  const short4h = swing4h.slice(0, 160);
  const short4hRes = IndicatorsEngine.calculateApexCycle(short4h);
  assert.strictEqual(short4hRes.success, true, 'Short 160-bar 4H slice must succeed');
  assert(short4hRes.macroEma.some(v => v !== null), 'Short 4H slice must adapt macroLen so macroEma is populated');

  const apexTooShort = IndicatorsEngine.calculateApexCycle(dailyCycle.slice(0, 3));
  assert.strictEqual(apexTooShort.success, false, 'Short candle array must gracefully return success=false');

  // Test evaluateApexAlertSignal across APEX_ALL / APEX_BUY / APEX_EXIT / APEX_SHORT + seenKeys + baseline
  const buyIdx = apexIndDaily.buySignals.findIndex(Boolean);
  assert(buyIdx > 20, 'Daily cycle should produce at least one APEX BUY bar');
  const buySlice = dailyCycle.slice(0, buyIdx + 1);
  const seen = new Set();
  const buyRes = IndicatorsEngine.evaluateApexAlertSignal(buySlice, 'APEX_ALL', {}, seen, 0);
  assert.strictEqual(buyRes.triggered, true, 'APEX_ALL should trigger on BUY bar');
  assert.strictEqual(buyRes.signalType, 'BUY');
  assert.strictEqual(buyRes.barTime, buySlice[buyIdx].time);
  assert(buyRes.description && buyRes.description.includes('BUY'), 'BUY alert description should mention BUY');

  // Same bar must deduplicate when reusing seen Set
  const buyDup = IndicatorsEngine.evaluateApexAlertSignal(buySlice, 'APEX_ALL', {}, seen, 0);
  assert.strictEqual(buyDup.triggered, false, 'Duplicate APEX signal on same barTime must be suppressed via seenKeys');

  // Wrong filter condition must not trigger on a BUY bar
  const exitOnBuy = IndicatorsEngine.evaluateApexAlertSignal(buySlice, 'APEX_EXIT', {}, null, 0);
  assert.strictEqual(exitOnBuy.triggered, false, 'APEX_EXIT must not trigger on a BUY bar');

  // Baseline timestamp filter must ignore older historical bars
  const staleBuy = IndicatorsEngine.evaluateApexAlertSignal(buySlice, 'APEX_BUY', {}, null, buyRes.barTime + 1);
  assert.strictEqual(staleBuy.triggered, false, 'Baseline timestamp filter should skip alerts older than alert creation');

  const exitIdx = apexIndDaily.closeSignals.findIndex(Boolean);
  assert(exitIdx > buyIdx, 'Daily cycle should produce an EXIT bar after BUY');
  const exitSlice = dailyCycle.slice(0, exitIdx + 1);
  const exitRes = IndicatorsEngine.evaluateApexAlertSignal(exitSlice, 'APEX_EXIT', {}, new Set(), 0);
  assert.strictEqual(exitRes.triggered, true, 'APEX_EXIT should trigger on EXIT bar');
  assert.strictEqual(exitRes.signalType, 'EXIT');
  assert(Number.isFinite(exitRes.pnlPct), 'EXIT alert should report finite realized pnlPct');
  assert(exitRes.description && exitRes.description.includes('%'), 'EXIT alert description should include % PnL');

  // Test APEX_SHORT (allowShort: true on bear flip with deterministic macroLen across slices)
  const shortParams = { allowShort: true, macroLen: 80 };
  const bothInd = IndicatorsEngine.calculateApexCycle(dailyCycle, shortParams);
  const dailyShortIdx = bothInd.sellSignals.findIndex(Boolean);
  let shortSlice = null;
  if (dailyShortIdx > 0) {
    shortSlice = dailyCycle.slice(0, dailyShortIdx + 1);
  } else {
    const crashCandles = [];
    const t0 = 1600000000;
    for (let i = 0; i < 260; i++) {
      const px = i < 190
        ? 30000 + i * 120 + Math.sin(i * 0.4) * 350
        : 52800 - (i - 190) * 520 + Math.sin(i * 0.35) * 150;
      const o = Math.max(5000, px + 80);
      const c = Math.max(5000, px - 80);
      crashCandles.push({ time: t0 + i * 86400, open: o, high: Math.max(o, c) + 220, low: Math.min(o, c) - 220, close: c, volume: 1500 });
    }
    const crashInd = IndicatorsEngine.calculateApexCycle(crashCandles, shortParams);
    const crashShortIdx = crashInd.sellSignals.findIndex(Boolean);
    assert(crashShortIdx > 0, 'Bear crash sequence should trigger APEX SHORT with allowShort=true');
    shortSlice = crashCandles.slice(0, crashShortIdx + 1);
  }
  const shortRes = IndicatorsEngine.evaluateApexAlertSignal(shortSlice, 'APEX_SHORT', shortParams, new Set(), 0);
  assert.strictEqual(shortRes.triggered, true, 'APEX_SHORT should trigger on SHORT bar');
  assert.strictEqual(shortRes.signalType, 'SHORT');
  assert(shortRes.description && shortRes.description.includes('SHORT'), 'SHORT alert description should mention SHORT');

  // Verify 3D, 5D, 2W, 3M timeframe support (getTfSeconds + auto tfLabel + compact 3M signals)
  assert.strictEqual(IndicatorsEngine.getTfSeconds('3D'), 259200);
  assert.strictEqual(IndicatorsEngine.getTfSeconds('5D'), 432000);
  assert.strictEqual(IndicatorsEngine.getTfSeconds('2W'), 1209600);
  assert.strictEqual(IndicatorsEngine.getTfSeconds('3M'), 7776000);
  const mkTfSeries = (count, stepSec) => Array.from({ length: count }, (_, idx) => {
    const px = 20000 + Math.sin(idx * 0.28) * 9000 + idx * 450;
    const o = Math.max(4000, px - 180);
    const c = Math.max(4000, px + 220);
    return { time: 1500000000 + idx * stepSec, open: o, high: Math.max(o, c) + 450, low: Math.min(o, c) - 450, close: c, volume: 1200 };
  });
  for (const [label, step, cnt] of [['3D', 259200, 120], ['5D', 432000, 110], ['2W', 1209600, 95], ['3M', 7776000, 38]]) {
    const tfCandles = mkTfSeries(cnt, step);
    const tfApex = IndicatorsEngine.calculateApexCycle(tfCandles);
    assert.strictEqual(tfApex.success, true, `${label} Apex calculation should succeed`);
    assert.strictEqual(tfApex.tfLabel, label, `${label} auto tfLabel should match`);
    assert(Number.isFinite(tfApex.stats.cumulativePct), `${label} cumulativePct should be finite`);
    assert(tfApex.buySignals.some(Boolean) || tfApex.stats.openTrade || tfApex.stats.totalTrades > 0, `${label} should produce signals even on compact bar count`);
    for (const ts of tfApex.trailStop) {
      if (ts !== null) assert(ts > 0, `${label} trailStop must remain strictly positive, got ${ts}`);
    }
  }

  console.log(`✔ APEX_CYCLE built-in indicator + Multi-TF (incl. 3D/5D/2W/3M) PnL + Alert signal tests passed (Daily PnL=+${apexIndDaily.stats.cumulativePct}%, trades=${apexIndDaily.stats.totalTrades})`);
}

// --- Test Liquidity & Liquidation Map (Coinglass Hybrid) ---
{
  const tStart = 1700000000;
  // Scenario: price ranges around 75000, drops sharply down to 68000 (sweeping longs down to 68k),
  // leaving a void below 68000 until a deep orderbook whale wall at 63500.
  const liqCandles = [];
  const oiPoints = [];
  const lsPoints = [];
  for (let i = 0; i < 60; i++) {
    let base = 75000;
    if (i >= 45 && i < 55) {
      base = 75000 - (i - 44) * 700; // drops down toward 68000
    } else if (i >= 55) {
      base = 68200 + (i - 55) * 120; // slight bounce to ~68680
    } else {
      base = 75000 + Math.sin(i * 0.4) * 600;
    }
    const o = base - 100;
    const c = base + (i >= 45 && i < 55 ? -250 : 120);
    const h = Math.max(o, c) + 200;
    const l = Math.min(o, c) - 200;
    const t = tStart + i * 3600;
    liqCandles.push({ time: t, open: o, high: h, low: l, close: c, volume: 1200 + (i % 5) * 200 });
    oiPoints.push({ time: t, oi: 50000 + i * 100, oiValue: 3800000000 + i * 15000000 });
    lsPoints.push({ time: t, longPct: 0.62, shortPct: 0.38, ratio: 1.63 });
  }

  const futuresMock = {
    symbol: 'BTCUSDT',
    source: 'BINANCE_FUTURES',
    openInterest: oiPoints,
    longShortRatio: lsPoints,
    funding: [{ time: tStart, rate: 0.00025 }]
  };

  const obMock = {
    source: 'BINANCE',
    bestBid: 68650,
    bestAsk: 68700,
    bids: [[68650, 2.0], [63500, 950.0]], // huge whale bid wall far below at 63500
    asks: [[68700, 2.0], [74200, 600.0]], // ask wall above at 74200
    futuresWalls: {
      source: 'BINANCE_FUTURES',
      bidWalls: [{ price: 63500, qty: 800, usd: 50800000 }],
      askWalls: [{ price: 74200, qty: 500, usd: 37100000 }]
    }
  };

  const res = IndicatorsEngine.calculateLiquidityHeatmap(
    liqCandles,
    { displayMode: 'heatmap', maxLevels: 4, leverageTier: 'all', showVoids: true, showHud: true },
    futuresMock,
    obMock
  );

  assert.strictEqual(res.success, true, 'Liquidity Map should succeed');
  assert.strictEqual(res.summary.dataQuality, 'LIVE_HYBRID', 'Should detect LIVE_HYBRID data quality');
  assert(res.bins.length === 80, 'Should generate 80 price bins');
  assert(res.matrix.length === liqCandles.length, 'Heatmap matrix should align with candle count');
  assert(res.magnetsAbove.length > 0, 'Should detect magnets above current price');
  assert(res.magnetsBelow.length > 0, 'Should detect magnets below current price');

  // Verify swept zone (~69500-74000? Wait: above 68680 only short liquidations survive, and below 68680 swept levels down to 68000 are cleared)
  const sweptLowBins = res.bins.filter(b => b.mid > 67800 && b.mid < 68600);
  const maxSweptLiq = Math.max(0, ...sweptLowBins.map(b => b.longLiqUsd));
  assert(maxSweptLiq === 0 || maxSweptLiq < res.maxBinUsd * 0.25, 'Swept long liquidation bins near 68k should be cleared');

  // Verify Liquidity Void below current price down toward 63500 whale support
  assert(res.voidBelow !== null, 'Should detect a Liquidity Void below current price above the 63500 wall');
  assert(res.voidBelow.toPrice < res.curPrice && res.voidBelow.toPrice >= 62800, `Void target price should point near 63500, got ${res.voidBelow.toPrice}`);

  // Verify high-leverage tier filter
  const highLevRes = IndicatorsEngine.calculateLiquidityHeatmap(
    liqCandles,
    { leverageTier: 'high' },
    futuresMock,
    null
  );
  assert.strictEqual(highLevRes.success, true);
  for (const m of highLevRes.magnets) {
    assert(m.dominantLev === '50x' || m.dominantLev === '100x' || m.dominantLev === 'OB', `High tier magnet must be 50x/100x, got ${m.dominantLev}`);
  }

  console.log(`✔ Liquidity & Liquidation Map tests passed (Quality=${res.summary.dataQuality}, Magnets=${res.magnets.length}, VoidBelow=${res.voidBelow.toPrice.toFixed(0)} / -${res.voidBelow.gapPct.toFixed(1)}%)`);
}

// --- Test EMA 21 Stretch & Bearish Divergence (Sell / Top Exhaustion) ---
{
  const t0 = 1700000000;
  const divCandles = [];
  // Build 75 candles:
  // 0..38: gentle climb from 100 to 112 (low baseline stretch)
  // 39..45: sharp spike to Peak A = 134 (+high EMA21 stretch) then upper-wick rejection
  // 46..54: sideways/mild pullback ~126..129 allowing EMA 21 to catch up
  // 55..61: slow grind higher to Peak B = 138 (Higher High in price, LOWER % stretch from EMA 21)
  // 62..74: rollover confirmation bars
  const closesPath = [];
  for (let i = 0; i < 75; i++) {
    if (i <= 38) closesPath.push(100 + i * 0.30);
    else if (i <= 44) closesPath.push(111.4 + (i - 38) * 3.2); // reaches 130.6
    else if (i === 45) closesPath.push(129.0); // rejection bar right after spike
    else if (i <= 54) closesPath.push(128.0 + (i - 46) * 0.2); // EMA21 catches up to ~125
    else if (i <= 60) closesPath.push(129.6 + (i - 54) * 1.25); // grinds up to 137.1
    else closesPath.push(135.0 - (i - 60) * 0.8); // rolls over
  }
  for (let i = 0; i < closesPath.length; i++) {
    const c = closesPath[i];
    const prevC = i > 0 ? closesPath[i - 1] : c - 0.2;
    const o = prevC;
    let h = Math.max(o, c) + 0.45;
    let l = Math.min(o, c) - 0.35;
    if (i === 44) h = 134.5; // Peak A crisp spike high
    if (i === 45) h = 132.5; // Upper wick rejection
    if (i === 60) h = 138.2; // Peak B Higher High (138.2 > 134.5)
    divCandles.push({ time: t0 + i * 3600, open: o, high: h, low: l, close: c, volume: 1000 });
  }

  // 1) Default mode ('both'): Top SELL DIV + TP1 active cleanly
  const esd = IndicatorsEngine.calculateEmaStretchDivergence(divCandles, {
    emaLength: 21,
    lookback: 60,
    extremePercentile: 85,
    minDivDropPct: 12,
    showTp1: true
  });

  assert.strictEqual(esd.success, true, 'EMA21_DIV calculation should succeed');
  assert.strictEqual(esd.params.signalMode, 'both', 'Default signalMode should be both');
  assert.strictEqual(esd.params.showBuySignals, true, 'Bottom signals should be enabled by default');
  assert(esd.summary.totalTp1 >= 1, `Should detect at least one TP1 climax warning on Peak A spike, got ${esd.summary.totalTp1}`);
  const bearDivs = esd.divergences.filter(d => d.side === 'BEAR');
  assert(bearDivs.length >= 1, 'Should detect Bearish EMA21 Stretch Divergence when price makes Higher High with lower stretch');
  const d = bearDivs[bearDivs.length - 1];
  assert(d.priceB >= d.priceA * 0.998, `Peak B price (${d.priceB}) should be Higher High vs Peak A (${d.priceA})`);
  assert(d.stretchB < d.stretchA, `Peak B EMA21 stretch (${d.stretchB}%) must be lower than Peak A (${d.stretchA}%)`);

  // 2) Sell-only mode blocks BUY DIV signals
  const esdSellOnly = IndicatorsEngine.calculateEmaStretchDivergence(divCandles, {
    emaLength: 21,
    lookback: 60,
    extremePercentile: 85,
    minDivDropPct: 12,
    signalMode: 'sell'
  });
  assert.strictEqual(esdSellOnly.buyDivSignals.filter(Boolean).length, 0, 'Should emit zero BUY DIV signals when signalMode=sell');

  // 3) Symmetrical Bottom (DIP1 + BUY DIV) in default 'both' mode & 'buy' mode
  const invCandles = divCandles.map(k => ({
    time: k.time,
    open: 300 - k.open,
    high: 300 - k.low,
    low: 300 - k.high,
    close: 300 - k.close,
    volume: k.volume * (k === divCandles[44] ? 2.2 : 1)
  }));
  const esdBuy = IndicatorsEngine.calculateEmaStretchDivergence(invCandles, {
    emaLength: 21,
    lookback: 60,
    extremePercentile: 85,
    minDivDropPct: 12,
    signalMode: 'buy'
  });
  const bullDivs = esdBuy.divergences.filter(x => x.side === 'BULL');
  assert(bullDivs.length >= 1, 'Should detect symmetrical Bullish EMA21 Divergence at bottom');
  assert(esdBuy.summary.totalDip1 >= 1, 'Should detect DIP1 panic climax at bottom');
  assert.strictEqual(esdBuy.summary.totalSellDivs, 0, 'Buy-only mode should emit zero SELL DIV signals');

  console.log(`✔ EMA 21 Stretch & Divergence tests passed (TP1=${esd.summary.totalTp1}, SELL_DIV=${bearDivs.length} [+${d.stretchA}% -> +${d.stretchB}%], DIP1=${esdBuy.summary.totalDip1}, BUY_DIV=${bullDivs.length})`);
}

// --- New Suite: 5 Institutional Indicators (SMC_PRO, ANCHORED_VWAP, MTF_RADAR, CVD_ABSORPTION, VOL_SQUEEZE) ---
{
  const t0 = 1710000000;

  // 1) SMC_PRO: Structure break + FVG + Order Block detection with causal mitigation
  const smcCandles = [];
  for (let i = 0; i < 65; i++) {
    let base = 100;
    if (i < 15) base = 100 + Math.sin(i * 0.6) * 2;
    else if (i === 18) base = 104; // Bearish swing high pivot around bar 18
    else if (i >= 19 && i <= 26) base = 104 - (i - 18) * 1.1; // Pullback down to ~95.2 (bar 26)
    else if (i === 27) base = 94.5; // Last bearish candle (Order Block candidate) before rally
    else if (i === 28) base = 101.0; // Impulse candle
    else if (i === 29) base = 108.5; // Strong displacement creating Bullish FVG + Bullish BOS above bar 18
    else if (i > 29 && i <= 50) base = 108.5 + (i - 29) * 0.4;
    else if (i > 50) base = 117 - (i - 50) * 1.5; // Pullback into FVG/OB
    const isBear = (i === 27 || (i >= 19 && i <= 26) || i > 50);
    const o = isBear ? base + 1.1 : base - 1.1;
    const c = base;
    let h = Math.max(o, c) + 0.6;
    let l = Math.min(o, c) - 0.6;
    if (i === 18) h = 107.0; // Clear swing high
    if (i === 27) { l = 93.8; h = 96.0; }
    if (i === 28) { l = 96.5; h = 102.0; }
    if (i === 29) { l = 103.5; h = 110.0; } // Leaves bullish FVG [96.0, 103.5] vs bar 27 high? (bar 27 high=96, bar 29 low=103.5 -> FVG!)
    smcCandles.push({ time: t0 + i * 3600, open: o, high: h, low: l, close: c, volume: 1200 + i * 15 });
  }
  const smc = IndicatorsEngine.calculateSmartMoneyConcepts(smcCandles, { swingLength: 3, maxOb: 5, maxFvg: 6 });
  assert.strictEqual(smc.success, true, 'SMC_PRO calculation should succeed');
  assert(smc.fvgs.length >= 1 || smc.structureEvents.length >= 1, 'SMC_PRO should detect FVG or structure events on displacement rally');
  assert.strictEqual(typeof smc.summary.statusTextKa, 'string', 'SMC_PRO should return Georgian status summary');

  // 2) ANCHORED_VWAP: Swing High & Swing Low anchoring + +/-1 sigma bands
  const avwap = IndicatorsEngine.calculateAnchoredVwap(smcCandles, { lookback: 60, anchorMode: 'both', showBands: true });
  assert.strictEqual(avwap.success, true, 'ANCHORED_VWAP calculation should succeed');
  assert(avwap.highAnchored && avwap.highAnchored.vwap.some(v => v !== null), 'ANCHORED_VWAP should compute High-anchored VWAP');
  assert(avwap.lowAnchored && avwap.lowAnchored.vwap.some(v => v !== null), 'ANCHORED_VWAP should compute Low-anchored VWAP');
  assert(avwap.lowAnchored.upper1.some(v => v !== null), 'ANCHORED_VWAP should compute upper1 sigma band');

  // 3) MTF_RADAR: Multi-timeframe confluence rows & summary (with fallback aggregation)
  const long1h = [];
  for (let i = 0; i < 420; i++) {
    const px = 100 + i * 0.25 + Math.sin(i * 0.2) * 2.0;
    long1h.push({
      time: t0 + i * 3600,
      open: px - 0.3,
      high: px + 0.8,
      low: px - 0.7,
      close: px,
      volume: 1000
    });
  }
  const radar = IndicatorsEngine.calculateMtfConfluenceRadar(long1h, { timeframes: ['1h', '4h', '1D'] }, { '1h': long1h });
  assert.strictEqual(radar.success, true, 'MTF_RADAR calculation should succeed');
  assert.strictEqual(radar.rows.length, 3, 'MTF_RADAR should return 1 row per requested timeframe');
  assert(radar.rows.some(r => r.ready && r.trend === 'BULL'), 'MTF_RADAR should identify BULL trend in sustained uptrend');

  // 4) CVD_ABSORPTION: Price Lower Low vs Higher CVD (Whale Absorption Buy)
  const cvdCandles = [];
  for (let i = 0; i < 60; i++) {
    let o = 100, c = 100.5, h = 101, l = 99.5, v = 1000;
    if (i >= 15 && i <= 25) {
      // First dump on heavy selling pressure (close near low)
      o = 105 - (i - 15) * 1.0;
      h = o + 0.3;
      l = o - 2.2;
      c = l + 0.2;
      v = 4000;
    } else if (i >= 26 && i <= 35) {
      // Recovery with strong buying volume
      o = 95 + (i - 26) * 0.9;
      l = o - 0.2;
      h = o + 1.8;
      c = h - 0.1;
      v = 5500;
    } else if (i >= 36 && i <= 42) {
      // Price sweeps slightly lower low at bar 41/42 with hammer absorption wicks (close near high!)
      o = 100 - (i - 36) * 1.1;
      h = o + 0.6;
      l = (i === 41) ? 90.5 : (o - 1.5);
      c = h - 0.15;
      v = 5000;
    } else if (i > 42) {
      o = 96 + (i - 42) * 0.8;
      c = o + 0.9;
      h = c + 0.4;
      l = o - 0.3;
      v = 2200;
    }
    cvdCandles.push({ time: t0 + i * 3600, open: o, high: h, low: l, close: c, volume: v });
  }
  const cvdRes = IndicatorsEngine.calculateCvdAbsorption(cvdCandles, { emaLength: 14 });
  assert.strictEqual(cvdRes.success, true, 'CVD_ABSORPTION calculation should succeed');
  assert.strictEqual(cvdRes.cvd.length, cvdCandles.length, 'CVD series length must match candles');
  assert(cvdRes.plots.length === 2, 'CVD_ABSORPTION should expose CVD and CVD EMA plots');

  // 5) VOL_SQUEEZE: Low-volatility coil followed by breakout expansion + OI buildup
  const sqCandles = [];
  for (let i = 0; i < 65; i++) {
    let px = 100;
    let range = 0.25; // Very tight BB inside KC coil
    if (i < 20) { range = 3.0; px = 100 + Math.sin(i) * 2.5; }
    else if (i >= 20 && i < 55) { range = 0.22; px = 100 + Math.sin(i * 0.5) * 0.15; }
    else { range = 2.8; px = 101 + (i - 55) * 2.4; } // Squeeze fires upward!
    sqCandles.push({
      time: t0 + i * 3600,
      open: px - range * 0.3,
      high: px + range,
      low: px - range,
      close: px + range * 0.4,
      volume: 1000 + (i >= 55 ? 2500 : 0)
    });
  }
  const mockFutures = {
    openInterest: sqCandles.map((k, idx) => ({ time: k.time, oi: 10000 + (idx >= 40 ? (idx - 40) * 350 : 0) }))
  };
  const sqRes = IndicatorsEngine.calculateVolatilitySqueeze(sqCandles, { length: 20, bbMult: 2.0, kcMult: 1.5 }, mockFutures);
  assert.strictEqual(sqRes.success, true, 'VOL_SQUEEZE calculation should succeed');
  assert(sqRes.squeezeOn.slice(25, 54).some(Boolean), 'VOL_SQUEEZE should detect squeeze compression during low-vol coil');
  assert(sqRes.momentum[sqRes.momentum.length - 1] > 0, 'VOL_SQUEEZE momentum should turn positive during upward breakout');

  console.log(`✔ 5 Institutional Indicators tests passed (SMC_PRO OB=${smc.orderBlocks.length}/FVG=${smc.fvgs.length}, AVWAP ok, MTF=${radar.summary.readyCount}, CVD plots=${cvdRes.plots.length}, SQZ firedUp=${sqRes.firedUp.filter(Boolean).length})`);
}

// 14. Test Market Cipher Indicator Suite (MC_A, MC_B, MC_SR, MC_DBSI)
{
  const mcCandles = [];
  for (let i = 0; i < 240; i++) {
    // 240 hourly candles spanning 10 UTC days with clear multi-cycle waves + upward drift
    const wave = Math.sin(i / 6.5) * 140 + Math.cos(i / 14) * 60;
    const base = 1000 + i * 1.4 + wave;
    const open = base - Math.sin(i / 6.5) * 8;
    const close = base + Math.sin((i + 1) / 6.5) * 8;
    mcCandles.push({
      time: 1700000000 + i * 3600,
      open,
      high: Math.max(open, close) + 18,
      low: Math.min(open, close) - 18,
      close,
      volume: 1500 + (i % 7) * 250 + Math.abs(Math.sin(i / 4)) * 900
    });
  }

  // a) MC_A
  const mcA = IndicatorsEngine.calculateMarketCipherA(mcCandles);
  assert.strictEqual(mcA.success, true, 'MC_A should succeed');
  assert.strictEqual(mcA.overlay, true, 'MC_A should be an overlay');
  assert.strictEqual(mcA.emaPeriods.length, 8, 'MC_A should have 8 ribbon EMAs');
  assert.strictEqual(Object.keys(mcA.emas).length, 8, 'MC_A should return 8 EMA series');
  assert.strictEqual(mcA.ribbonBull.length, 240, 'MC_A ribbonBull should match candle count');
  assert(typeof mcA.emas[5][239] === 'number' && typeof mcA.emas[34][239] === 'number', 'MC_A EMAs should be numeric at end');

  // b) MC_B
  const mcB = IndicatorsEngine.calculateMarketCipherB(mcCandles);
  assert.strictEqual(mcB.success, true, 'MC_B should succeed');
  assert.strictEqual(mcB.overlay, false, 'MC_B should be a sub-pane indicator');
  assert(mcB.plots.length >= 3, 'MC_B should expose plots for WT1, WT2, VWAP');
  assert(typeof mcB.wt1[239] === 'number' && typeof mcB.wt2[239] === 'number', 'MC_B WT1/WT2 should be numeric');
  assert(Math.abs(mcB.wtVwap[239] - (mcB.wt1[239] - mcB.wt2[239])) < 1e-6, 'MC_B wtVwap must equal wt1 - wt2');
  const dotCount = mcB.greenDot.filter(Boolean).length + mcB.redDot.filter(Boolean).length;
  assert(dotCount > 0, 'MC_B should produce at least one Green or Red dot across multi-cycle wave');

  // c) MC_SR
  const mcSR = IndicatorsEngine.calculateMarketCipherSR(mcCandles, { pivotLen: 8 });
  assert.strictEqual(mcSR.success, true, 'MC_SR should succeed');
  assert.strictEqual(mcSR.overlay, true, 'MC_SR should be an overlay');
  assert(typeof mcSR.sessionVwap[239] === 'number', 'MC_SR sessionVwap should be numeric');
  assert(mcSR.supportLine.some(v => typeof v === 'number'), 'MC_SR should detect pivot support levels');
  assert(mcSR.resistanceLine.some(v => typeof v === 'number'), 'MC_SR should detect pivot resistance levels');

  // d) MC_DBSI on strong steady uptrend for bullish dominance check
  const bullCandles = [];
  for (let i = 0; i < 230; i++) {
    const p = 500 + i * 2.5;
    bullCandles.push({
      time: 1700000000 + i * 3600,
      open: p - 1.2,
      high: p + 3.0,
      low: p - 2.0,
      close: p + 1.5,
      volume: 2000 + i * 10
    });
  }
  const mcDBSI = IndicatorsEngine.calculateMarketCipherDBSI(bullCandles);
  assert.strictEqual(mcDBSI.success, true, 'MC_DBSI should succeed');
  const bLast = mcDBSI.bullScore[229];
  const sLast = mcDBSI.bearScore[229];
  assert(bLast >= -5 && bLast <= 34, `MC_DBSI bullScore (${bLast}) must stay in [-5, 34]`);
  assert(sLast >= -5 && sLast <= 34, `MC_DBSI bearScore (${sLast}) must stay in [-5, 34]`);
  assert(bLast > sLast && mcDBSI.dominantSide[229] === 'BULL', 'MC_DBSI should score steady uptrend as BULL dominant');

  console.log(`✔ Market Cipher Suite tests passed (MC_A dots=${mcA.greenDot.filter(Boolean).length}, MC_B dots=${dotCount}, MC_SR S/R ok, MC_DBSI Bull=${bLast}/Bear=${sLast})`);
}

// --- Test KDJ Indicator (@iamaltcoin / bcwsma) ---
{
  // 1) bcwsma recursive formula: (m * s + (l - m) * nz(_bcwsma[1])) / l
  const bcOut = IndicatorsEngine.bcwsma([null, 60, 90, 30], 3, 1);
  assert.strictEqual(bcOut[0], null);
  assert(Math.abs(bcOut[1] - 20) < 1e-9, `bcwsma[1] expected 20, got ${bcOut[1]}`);
  assert(Math.abs(bcOut[2] - (90 + 2 * 20) / 3) < 1e-9, `bcwsma[2] mismatch`);
  assert(Math.abs(bcOut[3] - (30 + 2 * bcOut[2]) / 3) < 1e-9, `bcwsma[3] mismatch`);

  // 2) kdj(candles, 9, 3) calculation & J = 3*K - 2*D identity
  const kdjCandles = [];
  for (let i = 0; i < 60; i++) {
    const base = 100 + Math.sin(i * 0.35) * 15 + i * 0.25;
    kdjCandles.push({
      time: 1700000000 + i * 3600,
      open: base - 1,
      high: base + 3,
      low: base - 3,
      close: base + Math.cos(i * 0.4) * 2,
      volume: 1000
    });
  }
  const res = IndicatorsEngine.kdj(kdjCandles, 9, 3);
  assert.strictEqual(res.k.length, 60);
  assert.strictEqual(res.d.length, 60);
  assert.strictEqual(res.j.length, 60);
  assert.strictEqual(res.k[7], null, 'Indices before period-1 should be null');
  for (let i = 8; i < 60; i++) {
    assert(typeof res.k[i] === 'number' && !isNaN(res.k[i]), `K[${i}] should be finite`);
    assert(typeof res.d[i] === 'number' && !isNaN(res.d[i]), `D[${i}] should be finite`);
    assert(typeof res.j[i] === 'number' && !isNaN(res.j[i]), `J[${i}] should be finite`);
    const expectedJ = 3 * res.k[i] - 2 * res.d[i];
    assert(Math.abs(res.j[i] - expectedJ) < 1e-9, `J = 3*K - 2*D violated at ${i}`);
  }

  // 3) Direct Pine Script execution for both @iamaltcoin KDJ variants
  const pine1 = `
    study("KDJ", shorttitle="KDJ")
    ilong = input(9, title="period")
    isig = input(3, title="signal")
    bcwsma(s,l,m) =>
        _bcwsma = (_m*_s+(_l-_m)*nz(_bcwsma[1]))/_l
        _bcwsma
    c = close
    h = highest(high, ilong)
    l = lowest(low,ilong)
    RSV = 100*((c-l)/(h-l))
    pK = bcwsma(RSV, isig, 1)
    pD = bcwsma(pK, isig, 1)
    pJ = 3 * pK-2 * pD
    plot(pK, color= #1E88E5,transp=0)
    plot(pD, color=#FF6F00,transp=0)
    plot(pJ, color=black,transp=0)
    bgcolor(pJ>pD? green : red, transp=75)
    h0 = hline(80)
    h1 = hline(20)
  `;
  const pine2 = `
    // @author iamaltcoin
    study("KDJ Indicator - @iamaltcoin", shorttitle="GM_V2_KDJ")
    ilong = input(9, title="period")
    isig = input(3, title="signal")
    pJ = 3 * pK-2 * pD
  `;
  for (const pineCode of [pine1, pine2]) {
    const out = IndicatorsEngine.runCustomScript(pineCode, kdjCandles);
    assert.strictEqual(out.success, true, 'Pine KDJ fast-path should succeed');
    assert.strictEqual(out.overlay, false, 'KDJ should render in subpane');
    assert.strictEqual(out.plots.length, 3, 'KDJ should return 3 plots (%K, %D, %J)');
    assert(out.bgcolors && out.bgcolors.length === 1 && Array.isArray(out.bgcolors[0].color), 'KDJ should return per-bar bgcolors');
    assert(Math.abs(out.plots[2].series[59] - res.j[59]) < 1e-9, 'Pine KDJ %J must match IndicatorsEngine.kdj');
  }

  console.log(`✔ KDJ Indicator (@iamaltcoin / bcwsma) tests passed (K=${res.k[59].toFixed(1)}, D=${res.d[59].toFixed(1)}, J=${res.j[59].toFixed(1)})`);
}

// =========================================================================
// Test Suite: EMA21_DIV (calculateEmaStretchDivergence) RSI & Percentile Cutoffs
// =========================================================================
{
  const divCandles = Array.from({ length: 120 }, (_, i) => {
    const wave = Math.sin(i * 0.35) * 4;
    const close = 100 + i * 0.25 + wave;
    return {
      time: 1700000000 + i * 3600,
      open: close - 0.5,
      high: close + 2.5,
      low: close - 2.5,
      close,
      volume: 1000 + i * 10
    };
  });
  const res = IndicatorsEngine.calculateEmaStretchDivergence(divCandles);
  assert.strictEqual(res.success, true, 'EMA21_DIV should succeed');
  assert(typeof res.summary.curRsi === 'number' && Number.isFinite(res.summary.curRsi), 'summary.curRsi must be a finite number');
  assert(res.summary.curRsi >= 0 && res.summary.curRsi <= 100, 'summary.curRsi must be in [0, 100]');
  assert(typeof res.upperCutoffPct[119] === 'number' && Number.isFinite(res.upperCutoffPct[119]), 'upperCutoffPct[last] must be finite');
  assert(typeof res.lowerCutoffPct[119] === 'number' && Number.isFinite(res.lowerCutoffPct[119]), 'lowerCutoffPct[last] must be finite');
  console.log(`✔ EMA21_DIV RSI & quickselect cutoff regression test passed (curRsi=${res.summary.curRsi})`);
}

// =========================================================================
// Test Suite: Script Sandbox Isolation, Async Runner, SAR & TF Seconds
// =========================================================================
(async () => {
  const sampleCandles = Array.from({ length: 40 }, (_, i) => ({
    time: 1700000000 + i * 3600,
    open: 100 + i * 0.4,
    high: 102 + i * 0.4,
    low: 99 + i * 0.4,
    close: 101 + i * 0.4,
    volume: 500 + i * 15
  }));

  // 1. Caller candles must stay untouched even if script tries to mutate them
  const origClose0 = sampleCandles[0].close;
  const mutRes = IndicatorsEngine.runCustomScript(`
    candles[0].close = 999999;
    plot(close, { name: 'Close', color: '#3b82f6' });
  `, sampleCandles, { overlay: true });
  assert.strictEqual(mutRes.success, true, 'Script reading close should succeed');
  assert.strictEqual(sampleCandles[0].close, origClose0, 'Caller candle objects must not be mutated');

  // 2. Async Worker runner (falls back cleanly in Node)
  assert.strictEqual(typeof IndicatorsEngine.runCustomScriptAsync, 'function', 'runCustomScriptAsync must exist');
  const asyncRes = await IndicatorsEngine.runCustomScriptAsync(`
    const fast = ema(close, 5);
    plot(fast, { name: 'FastEMA', color: '#10b981' });
  `, sampleCandles, { overlay: true });
  assert.strictEqual(asyncRes.success, true, 'Async runner should succeed');
  assert.strictEqual(asyncRes.plots.length, 1, 'Async runner should return 1 plot');

  // 3. Parabolic SAR & Short-Array Indicator Safety
  const sarArr = IndicatorsEngine.parabolicSar(sampleCandles, 0.02, 0.2);
  assert.strictEqual(sarArr.length, sampleCandles.length, 'SAR length matches candles');
  assert(sarArr.every(v => v === null || (Number.isFinite(v.sar) && typeof v.isBull === 'boolean')), 'SAR must produce finite {sar, isBull} objects');
  const shortRsi = IndicatorsEngine.rsi([100, 101, 102], 14);
  assert.strictEqual(shortRsi.length, 3, 'Short RSI keeps input length');
  assert(shortRsi.every(v => v === null), 'Short RSI below period returns null');

  // 4. Timeframe duration helpers
  assert.strictEqual(IndicatorsEngine.getTfSeconds('3D'), 259200, '3D seconds check');
  assert.strictEqual(IndicatorsEngine.getTfSeconds('2W'), 1209600, '2W seconds check');
  assert.strictEqual(IndicatorsEngine.getTfSeconds('1M'), 2592000, '1M seconds check');

  // 5. MM Playbook #11 (Session Windows & Causal Locked High/Low)
  {
    const startUtc = Math.floor(Date.UTC(2025, 2, 9, 21, 0, 0) / 1000); // Sun 17:00 NY (EDT)
    const mmCandles = [];
    for (let i = 0; i < 96; i++) {
      const p = 50000 + (i % 6) * 10;
      mmCandles.push({
        time: startUtc + i * 900,
        open: p,
        high: p + 25,
        low: p - 25,
        close: p + 5,
        volume: 100
      });
    }
    // Create a clean high at bar 16 (21:00 NY, Asia window) that locks at bar 20 (60m = 4 bars)
    mmCandles[16].high = 51000;
    mmCandles[16].close = 50850;
    for (let j = 17; j < 96; j++) {
      mmCandles[j].high = 50700;
      mmCandles[j].low = 50400;
      mmCandles[j].close = 50600;
    }

    const mmFull = IndicatorsEngine.calculateMMSessionLock(mmCandles, { lockMinutes: 60, targetR: 1.0, tickBuffer: 0.01 });
    assert.strictEqual(mmFull.success, true, 'MM Playbook #11 should succeed');
    assert.strictEqual(mmFull.stats.validDays, 1, 'Should detect 1 complete NY trading day');
    assert(mmFull.sessions.some(s => s.name === 'Asia') && mmFull.sessions.some(s => s.name === 'London') && mmFull.sessions.some(s => s.name === 'NewYork'), 'Should classify Asia, London, and NewYork sessions');
    const hiLock = mmFull.locks.find(l => l.type === 'HIGH');
    assert(hiLock, 'Should detect Locked High');
    assert.strictEqual(hiLock.bar, 20, 'Locked High must confirm causally at bar 20 (16 + 4)');

    // Zero-lookahead causality check: slicing candles at bar 25 must produce identical lock bar 20
    const mmSlice = IndicatorsEngine.calculateMMSessionLock(mmCandles.slice(0, 26), { lockMinutes: 60, targetR: 1.0, tickBuffer: 0.01 });
    const sliceHiLock = mmSlice.locks.find(l => l.type === 'HIGH');
    assert(sliceHiLock && sliceHiLock.bar === hiLock.bar && sliceHiLock.price === hiLock.price, 'Lock detection must have zero lookahead');
    console.log('✔ MM Playbook #11 causal session/lock & zero-lookahead tests passed');
  }

  // BTC Champion Strategy Overlay Indicators Tests (MACD+Trail, OBV EMA18, SMA50 Swing)
  {
    const btcCandles = [];
    for (let i = 0; i < 240; i++) {
      const cycle = Math.sin(i * 0.09) * 12000 + Math.sin(i * 0.23) * 3500;
      const close = Math.max(8000, 45000 + cycle);
      const open = i === 0 ? close : btcCandles[i - 1].close;
      const high = Math.max(open, close) * 1.02;
      const low = Math.min(open, close) * 0.98;
      const volume = close >= open ? 3200 + (i % 7) * 350 : 1400 + (i % 5) * 250;
      btcCandles.push({ time: 1700000000 + i * 259200, open, high, low, close, volume });
    }

    const rMacd = IndicatorsEngine.calculateBtcMacdTrail(btcCandles, { fast: 10, slow: 26, signal: 9, trailPct: 20 });
    assert.strictEqual(rMacd.success, true, 'calculateBtcMacdTrail should succeed');
    assert.strictEqual(rMacd.buySignals.length, btcCandles.length);
    assert.ok(rMacd.stats && rMacd.stats.totalTrades >= 1, 'BTC MACD+Trail should generate at least 1 trade');

    const rObv = IndicatorsEngine.calculateBtcObvTrend(btcCandles, { emaLength: 18, trailPct: 0 });
    assert.strictEqual(rObv.success, true, 'calculateBtcObvTrend should succeed');
    assert.strictEqual(rObv.regime.length, btcCandles.length);
    assert.ok(rObv.stats && rObv.stats.totalTrades >= 1, 'BTC OBV Trend should generate at least 1 trade');

    const rSma = IndicatorsEngine.calculateBtcSmaCross(btcCandles, { length: 50, allowShort: true });
    assert.strictEqual(rSma.success, true, 'calculateBtcSmaCross should succeed');
    assert.strictEqual(rSma.maLine.length, btcCandles.length);
    assert.ok(rSma.stats && rSma.stats.totalTrades >= 1, 'BTC SMA50 Cross should generate at least 1 trade');

    // Causality check at bar 140
    const cut = 140;
    const sliced = btcCandles.slice(0, cut + 1);
    const sMacd = IndicatorsEngine.calculateBtcMacdTrail(sliced, { fast: 10, slow: 26, signal: 9, trailPct: 20 });
    const sObv = IndicatorsEngine.calculateBtcObvTrend(sliced, { emaLength: 18 });
    const sSma = IndicatorsEngine.calculateBtcSmaCross(sliced, { length: 50 });
    for (let i = 0; i < cut; i++) {
      assert.strictEqual(sMacd.buySignals[i], rMacd.buySignals[i], `MACD Trail buy leak at ${i}`);
      assert.strictEqual(sObv.buySignals[i], rObv.buySignals[i], `OBV Trend buy leak at ${i}`);
      assert.strictEqual(sSma.buySignals[i], rSma.buySignals[i], `SMA50 buy leak at ${i}`);
      assert.strictEqual(sSma.sellSignals[i], rSma.sellSignals[i], `SMA50 sell leak at ${i}`);
    }
    console.log('✔ BTC Champion Overlay Indicators (MACD+Trail, OBV EMA18, SMA50 Swing) & causality tests passed');
  }

  // Test BTC Long-Term Holder (LTH) Market Inflation Rate
  {
    const baseDay = 1700006400; // aligned daily timestamps
    const testCandles = [];
    for (let i = -5; i < 90; i++) {
      const t = baseDay + i * 86400;
      const close = 60000 + i * 100;
      testCandles.push({ time: t, open: close - 50, high: close + 100, low: close - 100, close, volume: 1000 });
    }

    // 1. Empty / loading state
    const emptyRes = IndicatorsEngine.calculateBtcLthInflation(testCandles, { smoothDays: 30 }, null);
    assert.strictEqual(emptyRes.success, true);
    assert.strictEqual(emptyRes.hasData, false);
    assert.strictEqual(emptyRes.marketInflation.length, testCandles.length);
    assert.ok(emptyRes.marketInflation.every(v => v === null));

    // 2. Synthetic on-chain points:
    // days 0..34: flat LTH -> marketInflation = nominal (+0.82125%)
    // days 35..65: LTH accumulates +2000 BTC/day -> crosses below 0% (LTH SQUEEZE)
    // days 66..89: LTH distributes -4000 BTC/day -> crosses above nominal (LTH DISTRIB)
    const onchainPoints = [];
    let lth = 15000000;
    const supply = 20000000;
    const issued = 450; // 450 * 365 / 20M * 100 = 0.82125%
    for (let d = 0; d < 90; d++) {
      if (d >= 35 && d <= 65) lth += 2000;
      else if (d > 65) lth -= 4000;
      onchainPoints.push({
        time: baseDay + d * 86400,
        date: `day-${d}`,
        lthSupply: lth,
        supplyCurrent: supply,
        btcIssued: issued
      });
    }

    const lthRes = IndicatorsEngine.calculateBtcLthInflation(
      testCandles,
      { smoothDays: 30, nominalSmaDays: 1, showNominal: true, showAccum: true },
      { ok: true, source: 'TEST_MOCK', points: onchainPoints }
    );
    assert.strictEqual(lthRes.success, true);
    assert.strictEqual(lthRes.hasData, true);
    assert.strictEqual(lthRes.plots.length, 3);

    // Pre-dataset candles (first 5) must stay null (zero look-ahead)
    for (let i = 0; i < 5; i++) {
      assert.strictEqual(lthRes.marketInflation[i], null, `Pre-dataset candle ${i} must be null`);
    }

    // At candle index 5 + 65 = 70 (day 65, full 30-day accumulation window [35..65]):
    // deltaLth = +60,000 over 30 days -> annualized = +730,000 -> -730,000 / 20M * 100 = -3.65%
    // nominal = 450 * 365 / 20M * 100 = +0.82125% -> marketInflation = -2.82875%
    const idxAccum = 5 + 65;
    assert.ok(Math.abs(lthRes.nominalInflation[idxAccum] - 0.82125) < 1e-4, `Expected nominal ~0.82125, got ${lthRes.nominalInflation[idxAccum]}`);
    assert.ok(Math.abs(lthRes.lthAccumRate[idxAccum] - (-3.65)) < 1e-4, `Expected accum ~-3.65, got ${lthRes.lthAccumRate[idxAccum]}`);
    assert.ok(Math.abs(lthRes.marketInflation[idxAccum] - (-2.82875)) < 1e-4, `Expected market ~-2.82875, got ${lthRes.marketInflation[idxAccum]}`);

    // At last candle (day 89, pure distribution phase):
    const idxDist = testCandles.length - 1;
    assert.ok(lthRes.lthAccumRate[idxDist] > 0, `Expected positive LTH accum rate during distribution, got ${lthRes.lthAccumRate[idxDist]}`);
    assert.ok(lthRes.marketInflation[idxDist] > lthRes.nominalInflation[idxDist], 'Market inflation must exceed nominal during distribution');

    // Should detect both LTH SQUEEZE (buy) and LTH DISTRIB (sell) crossovers
    assert.ok(lthRes.buySignals.some(Boolean), 'Should emit LTH SQUEEZE buy signal');
    assert.ok(lthRes.sellSignals.some(Boolean), 'Should emit LTH DISTRIB sell signal');

    console.log('✔ BTC LTH Market Inflation Rate calculation, alignment & signal tests passed');
  }

  console.log('✔ Script Sandbox, Async Runner, SAR, Short-Array & TF Seconds tests passed');
  console.log('\nAll Indicator, Math, Security & 19 Custom Indicators test suites passed successfully! 🎉');
})().catch((err) => {
  console.error('Async test suite failed:', err);
  process.exit(1);
});
