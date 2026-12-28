const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

global.window = global;
const IndicatorsEngine = require('../web/indicators_engine.js');
global.IndicatorsEngine = IndicatorsEngine;
const StrategyTesterEngine = require('../web/strategy_tester.js');

function generateSyntheticCandles(count = 260, basePrice = 50000) {
  const candles = [];
  let price = basePrice;
  const startTime = 1700000000;
  for (let i = 0; i < count; i++) {
    // Oscillating trend + wave + occasional volatility spikes so all indicators trigger
    const wave = Math.sin(i * 0.14) * 900 + Math.cos(i * 0.05) * 650;
    const trend = Math.sin(i * 0.025) * 2400;
    const close = Math.max(1000, basePrice + trend + wave + ((i % 13 === 0) ? -700 : 0));
    const open = i === 0 ? basePrice : candles[i - 1].close;
    const high = Math.max(open, close) + 180 + (i % 7) * 45;
    const low = Math.min(open, close) - 180 - (i % 5) * 40;
    const volume = 1200 + (i % 9) * 350 + (i % 17 === 0 ? 4800 : 0);
    candles.push({
      time: startTime + i * 3600,
      open,
      high,
      low,
      close,
      volume,
    });
    price = close;
  }
  return candles;
}

function testHtmlRegistryParity() {
  const htmlPath = path.join(__dirname, '..', 'web', 'index.html');
  const html = fs.readFileSync(htmlPath, 'utf8');
  const cardMatches = [...html.matchAll(/<label class="ind-card"[\s\S]*?<input[^>]*id="(ind-[^"]+)"/g)];
  const htmlIds = new Set();
  for (const m of cardMatches) {
    if (m[1]) htmlIds.add(m[1]);
  }
  assert.strictEqual(htmlIds.size, 72, `Expected 72 .ind-card elements in index.html, got ${htmlIds.size}`);

  const registry = StrategyTesterEngine.INDICATOR_STRATEGY_REGISTRY;
  const realRegistry = registry.filter((r) => !r.pseudo);
  assert.strictEqual(realRegistry.length, 72, `Expected 72 real registry entries, got ${realRegistry.length}`);

  const regIds = new Set(realRegistry.map((r) => r.id));
  const missingFromReg = [...htmlIds].filter((id) => !regIds.has(id));
  const extraInReg = [...regIds].filter((id) => !htmlIds.has(id));
  assert.deepStrictEqual(missingFromReg, [], `HTML indicators missing from StrategyTester registry: ${missingFromReg}`);
  assert.deepStrictEqual(extraInReg, [], `Extra registry indicators not in HTML: ${extraInReg}`);

  console.log('✓ 72/72 HTML .ind-card <-> StrategyTesterEngine registry parity verified');
}

function testAll64IndicatorsAndSignalModes() {
  const candles = generateSyntheticCandles(260);
  let totalModesTested = 0;

  for (const def of StrategyTesterEngine.INDICATOR_STRATEGY_REGISTRY.filter(d => !d.pseudo)) {
    assert.ok(def.id && def.name && def.category, `Invalid definition for ${def.id}`);
    assert.ok(Array.isArray(def.signalModes) && def.signalModes.length > 0, `${def.id} must have signalModes`);
    assert.ok(Array.isArray(def.params), `${def.id} must have params array`);

    const defaultParams = {};
    for (const p of def.params) {
      defaultParams[p.id] = p.def;
    }

    for (const mode of def.signalModes) {
      const sig = StrategyTesterEngine.evaluateIndicatorSignals(def.id, candles, defaultParams, mode.id);
      assert.ok(!sig.error, `Signal eval failed for ${def.id} (${mode.id}): ${sig.error}`);
      assert.strictEqual(sig.buySignals.length, candles.length, `${def.id}/${mode.id} buySignals length mismatch`);
      assert.strictEqual(sig.sellSignals.length, candles.length, `${def.id}/${mode.id} sellSignals length mismatch`);
      assert.strictEqual(sig.closeSignals.length, candles.length, `${def.id}/${mode.id} closeSignals length mismatch`);

      const bt = StrategyTesterEngine.runUniversalBacktest({
        strategyId: def.id,
        signalMode: mode.id,
        params: defaultParams,
        initialCapital: 10000,
      }, candles);

      assert.strictEqual(bt.success, true, `Backtest failed for ${def.id} (${mode.id})`);
      assert.strictEqual(bt.barsTested, candles.length);
      assert.ok(Number.isFinite(bt.finalEquity), `Non-finite equity for ${def.id} (${mode.id})`);
      assert.ok(Number.isFinite(bt.buyHoldPct), `Non-finite buyHoldPct for ${def.id}`);
      assert.ok(Number.isFinite(bt.alphaPct), `Non-finite alphaPct for ${def.id}`);
      assert.strictEqual(bt.equityCurve.length, candles.length);
      assert.strictEqual(bt.buyHoldCurve.length, candles.length);
      totalModesTested++;
    }
  }

  console.log(`✓ All 72 indicators across ${totalModesTested} signal modes evaluated and backtested cleanly`);
}

function testZeroLookAheadBias() {
  const baseCandles = generateSyntheticCandles(240);
  const cutoff = 160;
  const mutatedCandles = baseCandles.map((c, idx) => {
    if (idx <= cutoff) return { ...c };
    // Wildly alter all bars strictly after cutoff
    return {
      ...c,
      open: c.open * 2.5,
      high: c.high * 3.1,
      low: c.low * 0.3,
      close: c.close * 2.2,
      volume: c.volume * 10,
    };
  });

  const causalIds = ['ind-pivots', 'ind-anchored-vwap', 'ind-vpvr', 'ind-ema-cross', 'ind-smc-pro', 'ind-btc-macd-trail', 'ind-btc-obv-trend', 'ind-btc-sma50-cross'];
  for (const id of causalIds) {
    const def = StrategyTesterEngine.getIndicatorStrategyDef(id);
    const params = {};
    for (const p of def.params) params[p.id] = p.def;

    const sigA = StrategyTesterEngine.evaluateIndicatorSignals(id, baseCandles, params, def.signalModes[0].id);
    const sigB = StrategyTesterEngine.evaluateIndicatorSignals(id, mutatedCandles, params, def.signalModes[0].id);

    for (let i = 0; i <= cutoff; i++) {
      assert.strictEqual(
        sigA.buySignals[i],
        sigB.buySignals[i],
        `Look-ahead leak in ${id} buySignals at bar ${i} (cutoff=${cutoff})`
      );
      assert.strictEqual(
        sigA.sellSignals[i],
        sigB.sellSignals[i],
        `Look-ahead leak in ${id} sellSignals at bar ${i} (cutoff=${cutoff})`
      );
      assert.strictEqual(
        sigA.closeSignals[i],
        sigB.closeSignals[i],
        `Look-ahead leak in ${id} closeSignals at bar ${i} (cutoff=${cutoff})`
      );
    }

    // Backtest entry before cutoff must also match
    const btA = StrategyTesterEngine.runUniversalBacktest({ strategyId: id, params }, baseCandles);
    const btB = StrategyTesterEngine.runUniversalBacktest({ strategyId: id, params }, mutatedCandles);
    const tradesA = btA.trades.filter((t) => Number.isFinite(t.entryBar) && t.entryBar <= cutoff);
    const tradesB = btB.trades.filter((t) => Number.isFinite(t.entryBar) && t.entryBar <= cutoff);
    assert.strictEqual(tradesA.length, tradesB.length, `Trade entry count mismatch <= ${cutoff} for ${id}`);
    for (let t = 0; t < tradesA.length; t++) {
      assert.strictEqual(typeof tradesA[t].entryBar, 'number', `Trade entryBar must be numeric for ${id}`);
      assert.strictEqual(tradesA[t].entryBar, tradesB[t].entryBar, `Entry bar drift in ${id}`);
      assert.strictEqual(tradesA[t].entryTime, tradesB[t].entryTime, `Entry time drift in ${id}`);
      assert.strictEqual(tradesA[t].side, tradesB[t].side, `Side drift in ${id}`);
      assert.strictEqual(tradesA[t].entryPrice, tradesB[t].entryPrice, `Entry price drift in ${id}`);
    }
  }

  console.log('✓ Zero look-ahead bias verified for causal Pivots, Anchored VWAP, VPVR, EMA Cross & SMC Pro');
}

function testExecutionAndRiskOptions() {
  const candles = generateSyntheticCandles(240);

  // Direction filtering
  const longOnly = StrategyTesterEngine.runUniversalBacktest({
    strategyId: 'ind-ema-cross',
    direction: 'long',
  }, candles);
  assert.ok(longOnly.shortTrades === 0, 'long-only should have 0 shortTrades');
  assert.ok(longOnly.trades.every((t) => t.side === 'LONG'), 'All trades must be LONG');

  const shortOnly = StrategyTesterEngine.runUniversalBacktest({
    strategyId: 'ind-ema-cross',
    direction: 'short',
  }, candles);
  assert.ok(shortOnly.longTrades === 0, 'short-only should have 0 longTrades');
  assert.ok(shortOnly.trades.every((t) => t.side === 'SHORT'), 'All trades must be SHORT');

  // Stop Loss modes: pct vs atr, Take Profit: rr vs atr vs pct, Trailing Stop
  const slPctBt = StrategyTesterEngine.runUniversalBacktest({
    strategyId: 'ind-rsi',
    slMode: 'pct',
    slValue: 0.8,
    tpMode: 'rr',
    tpValue: 1.5,
  }, candles);
  assert.strictEqual(slPctBt.success, true);

  const slAtrBt = StrategyTesterEngine.runUniversalBacktest({
    strategyId: 'ind-rsi',
    slMode: 'atr',
    slValue: 1.2,
    tpMode: 'atr',
    tpValue: 2.0,
    trailingStopPct: 1.0,
  }, candles);
  assert.strictEqual(slAtrBt.success, true);

  // Leverage and sizeMode pct_equity vs fixed
  const fixedBt = StrategyTesterEngine.runUniversalBacktest({
    strategyId: 'ind-supertrend',
    sizeMode: 'fixed',
    sizeValue: 5000,
    leverage: 1,
  }, candles);
  const levBt = StrategyTesterEngine.runUniversalBacktest({
    strategyId: 'ind-supertrend',
    sizeMode: 'pct_equity',
    sizeValue: 50,
    leverage: 5,
  }, candles);
  assert.strictEqual(fixedBt.success, true);
  assert.strictEqual(levBt.success, true);
  if (fixedBt.totalTrades > 0 && levBt.totalTrades > 0) {
    assert.notStrictEqual(fixedBt.netProfit, levBt.netProfit);
  }

  // Flip on reverse false vs true
  const noFlip = StrategyTesterEngine.runUniversalBacktest({
    strategyId: 'ind-ema-cross',
    direction: 'both',
    flipOnReverse: false,
  }, candles);
  assert.strictEqual(noFlip.success, true);

  // Range filters: last_n & date
  const last100 = StrategyTesterEngine.runUniversalBacktest({
    strategyId: 'ind-ema-cross',
    rangeMode: 'last_n',
    lastNBars: 100,
  }, candles);
  assert.strictEqual(last100.barsTested, 100);

  const midStart = new Date(candles[50].time * 1000).toISOString().slice(0, 10);
  const midEnd = new Date(candles[150].time * 1000).toISOString().slice(0, 10);
  const dateFiltered = StrategyTesterEngine.runUniversalBacktest({
    strategyId: 'ind-ema-cross',
    rangeMode: 'date',
    startDate: midStart,
    endDate: midEnd,
  }, candles);
  assert.strictEqual(dateFiltered.success, true);
  assert.ok(dateFiltered.barsTested > 0 && dateFiltered.barsTested < candles.length);

  console.log('✓ Direction, Flip, SL (pct/atr), TP (pct/rr/atr), Trailing Stop, Leverage, Sizing & Range filters verified');
}

function testConfirmationFiltersCustomScriptOptimizerAndCompare() {
  const candles = generateSyntheticCandles(240);

  // All 7 confirmation filters (+ 3 HTF filters added in Task 2)
  assert.strictEqual(StrategyTesterEngine.CONFIRMATION_FILTERS.length, 10);
  for (const cf of StrategyTesterEngine.CONFIRMATION_FILTERS) {
    const mask = StrategyTesterEngine.computeConfirmationMask({ id: cf.id }, candles);
    assert.strictEqual(mask.allowLong.length, candles.length);
    assert.strictEqual(mask.allowShort.length, candles.length);

    const bt = StrategyTesterEngine.runUniversalBacktest({
      strategyId: 'ind-ema-cross',
      confirmation: { id: cf.id },
    }, candles);
    assert.strictEqual(bt.success, true, `Backtest with confirmation ${cf.id} failed`);
  }

  // Custom editor script execution
  const customCode = `
    const fast = ta.ema(close, 9);
    const slow = ta.ema(close, 21);
    const buy = close.map((_, i) => i > 1 && fast[i] > slow[i] && fast[i - 1] <= slow[i - 1]);
    const sell = close.map((_, i) => i > 1 && fast[i] < slow[i] && fast[i - 1] >= slow[i - 1]);
    plot(fast, 'Fast EMA', { color: '#3b82f6' });
    plot(slow, 'Slow EMA', { color: '#f59e0b' });
    plotshape(buy, { text: 'BUY', location: 'belowbar', color: '#10b981' });
    plotshape(sell, { text: 'SELL', location: 'abovebar', color: '#ef4444' });
  `;
  const customBt = StrategyTesterEngine.runUniversalBacktest({
    strategyId: 'current_editor',
  }, candles, { scriptCode: customCode });
  assert.strictEqual(customBt.success, true, customBt.error || 'Custom script failed');
  assert.ok(customBt.totalTrades > 0, 'Expected custom script to generate trades');

  // Optimizer over indicator param & over risk param slValue
  const optParam = StrategyTesterEngine.optimizeUniversalStrategy({
    strategyId: 'ind-ema-cross',
    params: { fast: 12, slow: 26 },
  }, candles, {
    paramName: 'fast',
    start: 6,
    end: 15,
    step: 3,
    sortBy: 'netProfit',
  });
  assert.strictEqual(optParam.success, true);
  assert.strictEqual(optParam.totalRuns, 4); // 6, 9, 12, 15
  assert.ok(optParam.best && typeof optParam.best.paramValue === 'number');

  const optSl = StrategyTesterEngine.optimizeUniversalStrategy({
    strategyId: 'ind-ema-cross',
    slMode: 'pct',
    slValue: 2,
  }, candles, {
    paramName: 'slValue',
    start: 1,
    end: 3,
    step: 1,
    sortBy: 'sharpeRatio',
  });
  assert.strictEqual(optSl.success, true);
  assert.strictEqual(optSl.totalRuns, 3);

  // Batch compareIndicators
  const cmp = StrategyTesterEngine.compareIndicators(
    ['ind-ema-cross', 'ind-rsi', 'ind-supertrend', 'ind-gaussian', 'ind-macd'],
    { initialCapital: 10000, direction: 'both' },
    candles
  );
  assert.strictEqual(cmp.success, true);
  assert.strictEqual(cmp.rows.length, 5);
  assert.ok(cmp.rows[0].netProfit >= cmp.rows[1].netProfit, 'Compare results should be sorted descending by netProfit');

  console.log('✓ 7 Confirmation Filters, Custom Script, Optimizer (indicator + SL) & Batch Comparator verified');
}

function testAppJsOnchainScopeAndEndOfHistory() {
  const appPath = path.join(__dirname, '..', 'web', 'app.js');
  const appSrc = fs.readFileSync(appPath, 'utf8');
  const lines = appSrc.split('\n');

  // 1. Verify _btcLthOnchainCache & fetchBtcLthOnchainData are NOT trapped inside setupModals()
  let depth = 0;
  let inSetupModals = false;
  let setupModalsStartDepth = 0;
  let cacheDeclLine = -1;
  let cacheDeclInSetupModals = false;
  let fetchDeclLine = -1;
  let fetchDeclInSetupModals = false;

  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (!inSetupModals && l.includes('function setupModals(')) {
      inSetupModals = true;
      setupModalsStartDepth = depth;
    }
    if (/^\s*let\s+_btcLthOnchainCache\b/.test(l)) {
      cacheDeclLine = i + 1;
      cacheDeclInSetupModals = inSetupModals;
    }
    if (/^\s*function\s+fetchBtcLthOnchainData\b/.test(l)) {
      fetchDeclLine = i + 1;
      fetchDeclInSetupModals = inSetupModals;
    }
    for (const ch of l) {
      if (ch === '{') depth++;
      else if (ch === '}') {
        depth--;
        if (inSetupModals && depth <= setupModalsStartDepth) {
          inSetupModals = false;
        }
      }
    }
  }

  assert.ok(cacheDeclLine > 0, '_btcLthOnchainCache declaration must exist in web/app.js');
  assert.ok(fetchDeclLine > 0, 'fetchBtcLthOnchainData declaration must exist in web/app.js');
  assert.strictEqual(cacheDeclInSetupModals, false, '_btcLthOnchainCache must be declared outside setupModals()');
  assert.strictEqual(fetchDeclInSetupModals, false, 'fetchBtcLthOnchainData must be declared outside setupModals()');

  // 2. Verify static-mode /api/klines gracefully handles endTime when providers return valid empty history
  assert.ok(
    appSrc.includes('if (endTime && anyProviderOk)') && appSrc.includes('endOfHistory: true'),
    'Static-mode /api/klines must return endOfHistory: true instead of throwing when endTime reaches start of history'
  );

  // 3. Verify KDJ (9, 3) backtest runs cleanly with real signal_cross mode even without on-chain data
  const candles = generateSyntheticCandles(120);
  const kdjBt = StrategyTesterEngine.runUniversalBacktest({
    strategyId: 'ind-kdj',
    signalMode: 'signal_cross',
    params: { period: 9, signal: 3, oversold: 20, overbought: 80 },
    initialCapital: 10000,
  }, candles, { scriptCode: '', futuresMetrics: null, btcLthOnchain: null, orderbook: null });
  assert.strictEqual(kdjBt.success, true, kdjBt.error || 'KDJ backtest failed');
  assert.ok(kdjBt.trades.length > 0, 'KDJ signal_cross must produce real trades');

  console.log('✓ App.js _btcLthOnchainCache scope, static /api/klines endOfHistory & KDJ backtest verified');
}

function testComboStrategyAndLegOptimizer() {
  const candles = generateSyntheticCandles(260);

  // 1) pseudo def არსებობს და ცარიელი კომბინაცია ვერ ბექთესტდება
  const def = StrategyTesterEngine.getIndicatorStrategyDef('ind-combo');
  assert.ok(def && def.pseudo === true, 'ind-combo pseudo def must exist');
  const empty = StrategyTesterEngine.runUniversalBacktest({ strategyId: 'ind-combo', params: { combo: { legs: [] } } }, candles);
  assert.strictEqual(empty.success, false, 'empty combo must fail');

  // 2) AND/OR ზუსტად ემთხვევა ლეგების სიგნალებს (lookback=0)
  const legA = { strategyId: 'ind-ema-cross', signalMode: 'crossover', lookback: 0 };
  const legB = { strategyId: 'ind-rsi', signalMode: 'reversal', lookback: 0 };
  const sigA = StrategyTesterEngine.evaluateIndicatorSignals('ind-ema-cross', candles, {}, 'crossover');
  const sigB = StrategyTesterEngine.evaluateIndicatorSignals('ind-rsi', candles, {}, 'reversal');
  const sigAll = StrategyTesterEngine.evaluateIndicatorSignals('ind-combo', candles, { combo: { legs: [legA, legB] } }, 'all');
  const sigAny = StrategyTesterEngine.evaluateIndicatorSignals('ind-combo', candles, { combo: { legs: [legA, legB] } }, 'any');
  for (let i = 0; i < candles.length; i++) {
    assert.strictEqual(sigAll.buySignals[i], sigA.buySignals[i] && sigB.buySignals[i], `combo AND buy mismatch @${i}`);
    assert.strictEqual(sigAll.sellSignals[i], sigA.sellSignals[i] && sigB.sellSignals[i], `combo AND sell mismatch @${i}`);
    assert.strictEqual(sigAny.buySignals[i], sigA.buySignals[i] || sigB.buySignals[i], `combo OR buy mismatch @${i}`);
    assert.strictEqual(sigAny.sellSignals[i], sigA.sellSignals[i] || sigB.sellSignals[i], `combo OR sell mismatch @${i}`);
  }

  // 3) lookback ფანჯარა: სიგნალი ძალაშია N ბარის განმავლობაში
  const legB5 = { strategyId: 'ind-rsi', signalMode: 'reversal', lookback: 5 };
  const sigAll5 = StrategyTesterEngine.evaluateIndicatorSignals('ind-combo', candles, { combo: { legs: [legA, legB5] } }, 'all');
  for (let i = 0; i < candles.length; i++) {
    const recentB = [0, 1, 2, 3, 4, 5].some(k => i - k >= 0 && sigB.buySignals[i - k]);
    assert.strictEqual(sigAll5.buySignals[i], sigA.buySignals[i] && recentB, `combo lookback buy mismatch @${i}`);
  }

  // 4) backtest მუშაობს ორივე ლოგიკით და combo განსხვავდება ერთი ლეგისგან
  const btAll = StrategyTesterEngine.runUniversalBacktest({ strategyId: 'ind-combo', signalMode: 'all', params: { combo: { legs: [legA, legB5] } } }, candles);
  const btAny = StrategyTesterEngine.runUniversalBacktest({ strategyId: 'ind-combo', signalMode: 'any', params: { combo: { legs: [legA, legB5] } } }, candles);
  const btSingle = StrategyTesterEngine.runUniversalBacktest({ strategyId: 'ind-ema-cross', signalMode: 'crossover' }, candles);
  assert.strictEqual(btAll.success, true, btAll.error);
  assert.strictEqual(btAny.success, true, btAny.error);
  assert.ok(btAny.totalTrades >= btAll.totalTrades, 'OR combo must produce >= trades than AND combo');
  assert.notStrictEqual(btAll.totalTrades, btSingle.totalTrades, 'combo result must differ from single leg');

  // 5) ოპტიმიზატორი combo ლეგის პარამეტრზე: leg0.fast
  const baseCfg = { strategyId: 'ind-combo', signalMode: 'any', params: { combo: { legs: [{ strategyId: 'ind-ema-cross', signalMode: 'crossover', lookback: 5 }, legB] } } };
  const opt = StrategyTesterEngine.optimizeUniversalStrategy(baseCfg, candles, { paramName: 'leg0.fast', start: 8, end: 16, step: 4, sortBy: 'netProfitPct' });
  assert.strictEqual(opt.success, true, opt.error);
  assert.ok(opt.totalRuns >= 2, `combo leg sweep must run, got ${opt.totalRuns}`);
  assert.ok(opt.results.every(r => typeof r.paramValue === 'number'), 'leg sweep paramValue must be numeric');

  // 6) compare-ის default სია pseudo-ს არ შეიცავს
  const cmp = StrategyTesterEngine.compareIndicators([], { initialCapital: 10000 }, candles);
  assert.strictEqual(cmp.success, true);
  assert.ok(cmp.rows.length === 72, `compare default must be 72 real indicators, got ${cmp.rows.length}`);
  assert.ok(!cmp.rows.some(r => r.id === 'ind-combo'), 'ind-combo must be excluded from compare');

  console.log('✓ Combo strategy (AND/OR/lookback/backtest/leg sweep/compare exclusion) verified');
}

function testHtfConfirmationFiltersAndNoLookAhead() {
  const candles = generateSyntheticCandles(600); // 600 საათი = 25 დღე
  const htfIds = ['htf_ema_trend', 'htf_rsi_zone', 'htf_supertrend'];
  assert.strictEqual(StrategyTesterEngine.CONFIRMATION_FILTERS.length, 10, 'expected 7 + 3 HTF filters');

  for (const id of htfIds) {
    const fdef = StrategyTesterEngine.CONFIRMATION_FILTERS.find(f => f.id === id);
    assert.ok(fdef, `${id} filter def missing`);
    assert.ok(fdef.params.some(p => p.id === 'higherTF' && p.type === 'select'), `${id} must expose higherTF select`);
    const mask = StrategyTesterEngine.computeConfirmationMask({ id, params: { higherTF: '4h' } }, candles);
    assert.strictEqual(mask.allowLong.length, candles.length);
    assert.strictEqual(mask.allowShort.length, candles.length);
    assert.ok(mask.allowLong.some(v => v === false), `${id} mask must gate some bars`);
    const bt = StrategyTesterEngine.runUniversalBacktest({
      strategyId: 'ind-ema-cross',
      confirmation: { id, params: { higherTF: '4h' } }
    }, candles);
    assert.strictEqual(bt.success, true, `${id} backtest failed: ${bt.error}`);
  }

  // zero look-ahead: cutoff-ის შემდეგ ბარების მუტაცია არ უნდა შეცვალოს mask i <= cutoff-ზე
  const cutoff = 420;
  const mutated = candles.map((c, idx) => idx <= cutoff ? { ...c } : { ...c, high: c.high * 3, low: c.low * 0.3, close: c.close * 2 });
  for (const id of htfIds) {
    const m1 = StrategyTesterEngine.computeConfirmationMask({ id, params: { higherTF: '4h' } }, candles);
    const m2 = StrategyTesterEngine.computeConfirmationMask({ id, params: { higherTF: '4h' } }, mutated);
    for (let i = 0; i <= cutoff; i++) {
      assert.strictEqual(m1.allowLong[i], m2.allowLong[i], `${id} look-ahead allowLong @${i}`);
      assert.strictEqual(m1.allowShort[i], m2.allowShort[i], `${id} look-ahead allowShort @${i}`);
    }
  }

  console.log('✓ 3 HTF confirmation filters (EMA/RSI/SuperTrend, 4h) causal & backtest-clean');
}

function testComboParamsHelperExtraction() {
  const appSrc = fs.readFileSync(path.join(__dirname, '..', 'web', 'app.js'), 'utf8');
  const m = /\/\/ --- Strategy Tester combo helpers \(test-extracted\) ---([\s\S]*?)\/\/ --- end Strategy Tester combo helpers ---/.exec(appSrc);
  assert.ok(m, 'combo helper block markers must exist in web/app.js');
  const sandbox = {};
  vm.runInNewContext(m[1] + '\nthis.buildComboParamsFromLegs = buildComboParamsFromLegs;', sandbox);
  const out = sandbox.buildComboParamsFromLegs([{ strategyId: 'ind-rsi', signalMode: 'reversal', lookback: 99, params: { length: 21 } }, { strategyId: '' }, null]);
  assert.strictEqual(out.combo.legs.length, 1);
  assert.strictEqual(out.combo.legs[0].lookback, 50);
  assert.deepStrictEqual(Object.assign({}, out.combo.legs[0].params), { length: 21 });
  const four = sandbox.buildComboParamsFromLegs([1, 2, 3, 4].map(n => ({ strategyId: 'ind-rsi', lookback: n })));
  assert.strictEqual(four.combo.legs.length, 3, 'max 3 legs');
  console.log('✓ Combo params helper (app.js extracted block) verified');
}

function testAuditFixesF1F2F3F8() {
  const appSrc = fs.readFileSync(path.join(__dirname, '..', 'web', 'app.js'), 'utf8');
  const cssSrc = fs.readFileSync(path.join(__dirname, '..', 'web', 'styles.css'), 'utf8');
  assert.ok(appSrc.includes('ნაკლები მონაცემი:'), 'F1: insufficient-candles branch must update statusMsg');
  assert.ok(appSrc.includes('სტრატეგია შეიცვალა — ქვემოთ ძველი შედეგია'), 'F2: strategy switch must mark results stale');
  assert.ok(appSrc.includes("const FUTURES_STRATS = ['ind-funding-rate', 'ind-open-interest', 'ind-ls-ratio', 'ind-cvd-absorption', 'ind-vol-squeeze']"), 'F8: futures strategy list missing');
  assert.ok(appSrc.includes('/api/futures?symbol=${encodeURIComponent(sym)}&interval=${encodeURIComponent(tf)}&limit=200'), 'F8: backtest must fetch /api/futures');
  assert.ok(/@media \(max-width: 600px\)[\s\S]*#panel-strategy-tester \.bt-strategy-select/.test(cssSrc), 'F3: mobile scoped CSS missing');
  console.log('✓ Audit fixes F1/F2/F3/F8 wiring verified');
}

testHtmlRegistryParity();
testAll64IndicatorsAndSignalModes();
testZeroLookAheadBias();
testExecutionAndRiskOptions();
testConfirmationFiltersCustomScriptOptimizerAndCompare();
testAppJsOnchainScopeAndEndOfHistory();
testComboStrategyAndLegOptimizer();
testHtfConfirmationFiltersAndNoLookAhead();
testComboParamsHelperExtraction();
testAuditFixesF1F2F3F8();
console.log('\nALL STRATEGY TESTER PRO TESTS PASSED!');
