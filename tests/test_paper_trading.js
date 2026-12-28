/**
 * OmniChart Studio — Paper Trading tests
 * Run: node tests/test_paper_trading.js
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const appSource = fs.readFileSync(path.join(__dirname, '..', 'web', 'app.js'), 'utf8');
const cssSource = fs.readFileSync(path.join(__dirname, '..', 'web', 'styles.css'), 'utf8');

const start = appSource.indexOf('// --- Paper Trading helpers (test-extracted) ---');
const end = appSource.indexOf('// --- /Paper Trading helpers ---');
assert.ok(start !== -1 && end > start, 'Paper Trading helper block not found in app.js');
const sandbox = {};
vm.createContext(sandbox);
vm.runInContext(appSource.slice(start, end) + '\n;globalThis.__pt = { computePaperTradePnl, formatPaperPnl };', sandbox);
const { formatPaperPnl } = sandbox.__pt;
// VM-realm objects have a foreign Object.prototype; re-wrap into host realm
// so assert.deepStrictEqual prototype checks pass.
const computePaperTradePnl = (trade, curPrice) => {
  const r = sandbox.__pt.computePaperTradePnl(trade, curPrice);
  return { pnl: r.pnl, pnlPct: r.pnlPct, isLong: r.isLong };
};

function testPnlMath() {
  const t = { side: 'LONG', entry_price: 100, qty: 2, size_usd: 200 };
  assert.deepStrictEqual(computePaperTradePnl(t, 110), { pnl: 20, pnlPct: 10, isLong: true });
  assert.deepStrictEqual(computePaperTradePnl(t, 90), { pnl: -20, pnlPct: -10, isLong: true });
  const s = { side: 'SHORT', entry_price: 100, qty: 2, size_usd: 200 };
  assert.deepStrictEqual(computePaperTradePnl(s, 90), { pnl: 20, pnlPct: 10, isLong: false });
  assert.deepStrictEqual(
    computePaperTradePnl({ side: 'LONG', entry_price: 50, size_usd: 100 }, 60),
    { pnl: 20, pnlPct: 20, isLong: true },
    'qty must fall back to size_usd / entry when trade.qty is missing'
  );
  const tiny = computePaperTradePnl({ side: 'LONG', entry_price: 141.830002, qty: 7.050694, size_usd: 1000 }, 141.83);
  assert.strictEqual(tiny.pnl, 0, 'tiny negative must snap to 0');
  assert.ok(!Object.is(tiny.pnl, -0), 'pnl must never be -0');
  assert.strictEqual(tiny.pnlPct, 0);
  console.log('✓ paper trade PnL math passed');
}

function testPnlFormatting() {
  assert.strictEqual(formatPaperPnl(0), '$0.00');
  assert.strictEqual(formatPaperPnl(-0), '$0.00');
  assert.strictEqual(formatPaperPnl(-0.0000001), '$0.00');
  assert.strictEqual(formatPaperPnl(0.004), '$0.00');
  assert.strictEqual(formatPaperPnl(12.3), '+$12.30');
  assert.strictEqual(formatPaperPnl(-17.56), '-$17.56');
  assert.strictEqual(formatPaperPnl(-0.154), '-$0.15');
  assert.strictEqual(formatPaperPnl(1234.5), '+$1,234.50');
  console.log('✓ paper PnL formatting passed');
}

function testRenderUsesHelpers() {
  assert.ok(/function renderTradesTable\(\)[\s\S]*?computePaperTradePnl\(/.test(appSource), 'renderTradesTable must use computePaperTradePnl');
  assert.ok(/function renderTradesTable\(\)[\s\S]*?formatPaperPnl\(/.test(appSource), 'renderTradesTable must use formatPaperPnl');
  assert.ok(appSource.includes('data-trade-pnl'), 'open trade PnL cell must carry data-trade-pnl');
  assert.ok(/function renderClosedTradesTable\(\)[\s\S]*?formatPaperPnl\(/.test(appSource), 'closed trades table must use formatPaperPnl');
  console.log('✓ paper trading render wiring passed');
}

function testPaperLayoutCss() {
  const tableScroll = cssSource.match(/#panel-paper-trading \.table-scroll\s*\{[^}]*\}/);
  assert.ok(tableScroll, 'styles.css: #panel-paper-trading .table-scroll rule missing');
  assert.ok(/flex:\s*0 0 auto/.test(tableScroll[0]), '.table-scroll must not shrink to 43px (flex: 0 0 auto)');
  assert.ok(/max-height:\s*200px/.test(tableScroll[0]), '.table-scroll needs a 200px cap for long lists');
  assert.ok(/#panel-paper-trading \.order-row\s*\{[^}]*flex-wrap:\s*wrap/.test(cssSource), 'order rows must wrap');
  assert.ok(/#panel-paper-trading \.field\s*\{[^}]*min-width:\s*0/.test(cssSource), 'order fields must be allowed to shrink');
  assert.ok(/#panel-paper-trading \.form-input,\s*#panel-paper-trading \.form-select\s*\{[^}]*width:\s*100%/.test(cssSource), 'order inputs must fit their field');
  console.log('✓ paper trading layout CSS rules passed');
}

function testLivePnlUpdaterWiring() {
  assert.ok(appSource.includes('function updateOpenTradesPnlLive()'), 'updateOpenTradesPnlLive function missing');
  assert.ok(appSource.includes('function resolveTradeCurrentPrice('), 'resolveTradeCurrentPrice helper missing');
  assert.ok(appSource.includes('state._updateOpenTradesPnlLive = updateOpenTradesPnlLive'), 'live PnL updater must be exposed on state for E2E');
  assert.ok(appSource.includes('_lastPaperPnlRenderMs'), 'paper PnL throttle variable missing');
  const hookIdx = appSource.indexOf('updateOpenTradesPnlLive();', appSource.indexOf('function checkLivePriceTriggers'));
  assert.ok(hookIdx > 0, 'checkLivePriceTriggers must call updateOpenTradesPnlLive()');
  const closeIdx = appSource.indexOf('data-close-trade');
  const closeSlice = appSource.slice(closeIdx, closeIdx + 1500);
  assert.ok(closeSlice.includes('resolveTradeCurrentPrice(t)'), 'Close button must use the fresh current price, not the render-time snapshot');
  console.log('✓ live PnL updater wiring passed');
}

function testOrderFormUxGuards() {
  assert.ok(appSource.includes('LIMIT ორდერს სჭირდება ვალიდური Entry Price'), 'LIMIT orders must require a valid entry price');
  const closeIdx = appSource.indexOf('data-close-trade');
  const closeSlice = appSource.slice(closeIdx, closeIdx + 1800);
  assert.ok(closeSlice.includes('ocsConfirm('), 'manual Close must ask confirmation via ocsConfirm');
  assert.ok(appSource.includes('closedAtStr') || appSource.includes('toLocaleString()'), 'closed history must show full date+time');
  console.log('✓ order form UX guards passed');
}

testPnlMath();
testPnlFormatting();
testRenderUsesHelpers();
testPaperLayoutCss();
testLivePnlUpdaterWiring();
testOrderFormUxGuards();
console.log('\nALL PAPER TRADING TESTS PASSED!');
