/**
 * OmniChart Studio — Pane controls & double-click maximize tests
 * Run: node tests/test_pane_controls.js
 */
const assert = require('assert');
const ChartPane = require('../web/chart_engine.js');
const fs = require('fs');
const path = require('path');
const engineSource = fs.readFileSync(path.join(__dirname, '..', 'web', 'chart_engine.js'), 'utf8');
const htmlSource = fs.readFileSync(path.join(__dirname, '..', 'web', 'index.html'), 'utf8');
const cssSource = fs.readFileSync(path.join(__dirname, '..', 'web', 'styles.css'), 'utf8');

function makePane() {
  const p = Object.create(ChartPane.prototype);
  p.options = { symbol: 'BTCUSDT', interval: '1W', scaleMode: 'normal', chartType: 'candles' };
  p.canvas = { getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 500 }) };
  p.getChartArea = () => ({ x: 0, y: 0, w: 760, h: 460 });
  p._lastSubpaneLayouts = [];
  p.indicators = [];
  p.customScriptResults = null;
  p.mainPaneMaximized = false;
  p.maximizedSubpaneId = null;
  p.activeTool = 'cursor';
  p.currentDrawing = null;
  p.autoScale = false;
  p.scaleControls = null;
  p._legendBounds = null;
  p._calls = [];
  p.setAutoScale = (v) => { p._calls.push(['setAutoScale', v]); };
  p.fitContent = () => { p._calls.push(['fitContent']); };
  p.render = () => { p._calls.push(['render']); };
  p.onMainPaneMaximizeChange = (v) => p._calls.push(['maximized', v]);
  return p;
}

function testDoubleClickMaximizeMain() {
  const p = makePane();
  p.indicators = [{ id: 'rsi_1', type: 'RSI', enabled: true, overlay: false }];
  p._lastSubpaneLayouts = [{ ind: p.indicators[0], topY: 400, botY: 460, h: 60 }];
  p._onDoubleClick({ clientX: 300, clientY: 200 });
  assert.strictEqual(p.mainPaneMaximized, true, 'double-click on chart body must maximize the main pane');
  assert.deepStrictEqual(p._calls.filter(c => c[0] === 'fitContent'), [], 'must not fitContent when maximizing');
  assert.ok(p._calls.some(c => c[0] === 'maximized' && c[1] === true), 'onMainPaneMaximizeChange must fire');
  p._onDoubleClick({ clientX: 300, clientY: 200 });
  assert.strictEqual(p.mainPaneMaximized, false, 'second double-click must restore the subpanes');
  console.log('✓ double-click chart body toggles maximize main pane passed');
}

function testDoubleClickWithoutSubpanesKeepsFit() {
  const p = makePane();
  p._onDoubleClick({ clientX: 300, clientY: 200 });
  assert.strictEqual(p.mainPaneMaximized, false, 'no subpanes: maximize must not engage');
  assert.ok(p._calls.some(c => c[0] === 'fitContent'), 'no subpanes: double-click keeps legacy fitContent');
  console.log('✓ double-click without subpanes keeps fitContent passed');
}

function testDoubleClickSubpaneMaximizeAndScaleReset() {
  const p = makePane();
  const ind = { id: 'rsi_1', type: 'RSI', enabled: true, overlay: false, scaleY: 2, offsetY: 0.4, autoScale: false };
  p.indicators = [ind];
  p._lastSubpaneLayouts = [{ ind, topY: 400, botY: 460, h: 60 }];
  p.onIndicatorsUpdated = () => p._calls.push(['indsUpdated']);
  p._onDoubleClick({ clientX: 300, clientY: 420 });
  assert.strictEqual(p.maximizedSubpaneId, 'rsi_1', 'double-click on a subpane body must maximize that subpane');
  p._onDoubleClick({ clientX: 300, clientY: 420 });
  assert.strictEqual(p.maximizedSubpaneId, null, 'second double-click must restore the subpane');
  p._onDoubleClick({ clientX: 780, clientY: 420 });
  assert.strictEqual(ind.scaleY, 1.0, 'subpane price-scale double-click must reset scaleY');
  assert.strictEqual(ind.offsetY, 0.0, 'subpane price-scale double-click must reset offsetY');
  assert.strictEqual(ind.autoScale, true, 'subpane price-scale double-click must re-enable autoScale');
  assert.strictEqual(p.maximizedSubpaneId, null, 'price-scale double-click must not toggle maximize');
  console.log('✓ double-click subpane maximize + scale reset passed');
}

function testDoubleClickAxisAndToolGuard() {
  const p = makePane();
  p.indicators = [{ id: 'rsi_1', type: 'RSI', enabled: true, overlay: false }];
  p._lastSubpaneLayouts = [{ ind: p.indicators[0], topY: 400, botY: 460, h: 60 }];
  p._onDoubleClick({ clientX: 780, clientY: 200 });
  assert.ok(p._calls.some(c => c[0] === 'setAutoScale' && c[1] === true), 'price axis double-click must reset auto-scale');
  assert.strictEqual(p.mainPaneMaximized, false);
  p._onDoubleClick({ clientX: 300, clientY: 470 });
  assert.ok(p._calls.some(c => c[0] === 'fitContent'), 'time axis double-click must reset zoom/pan');
  assert.strictEqual(p.mainPaneMaximized, false, 'time axis double-click must not toggle maximize');
  p.activeTool = 'channel';
  p._onDoubleClick({ clientX: 300, clientY: 200 });
  assert.strictEqual(p.mainPaneMaximized, false, 'double-click while a drawing tool is active must not toggle maximize');
  p.activeTool = undefined;
  p._onDoubleClick({ clientX: 300, clientY: 200 });
  assert.strictEqual(p.mainPaneMaximized, true, 'pane without an activeTool field must behave as cursor');
  console.log('✓ double-click axes + drawing-tool guard passed');
}

function testMaximizeControlWiring() {
  assert.ok(engineSource.includes('btn-scale-max'), 'chart_engine.js: chart scale-controls maximize button missing');
  assert.ok(engineSource.includes('_syncMaximizeControls'), 'chart_engine.js: maximize control sync helper missing');
  assert.ok(!engineSource.includes('data-legend-action="toggle-maximize-main"'), 'legend duplicate maximize button must be removed');
  assert.ok(!engineSource.includes('legend-max-main-btn'), 'legend maximize button markup must be removed');
  console.log('✓ maximize control wiring passed');
}

function testSyncMaximizeButtonState() {
  const p = makePane();
  const fakeBtn = {
    textContent: '',
    title: '',
    cls: new Set(),
    classList: { toggle(c, v) { if (v) fakeBtn.cls.add(c); else fakeBtn.cls.delete(c); } }
  };
  p.scaleControls = { querySelector: (sel) => sel === '.btn-scale-max' ? fakeBtn : null };
  p.setMainPaneMaximized(true);
  assert.strictEqual(fakeBtn.textContent, '❐', 'maximized: button glyph must switch to restore');
  assert.ok(fakeBtn.cls.has('active'), 'maximized: button must get active class');
  p.setMainPaneMaximized(false);
  assert.strictEqual(fakeBtn.textContent, '⛶', 'restored: button glyph must be back to maximize');
  assert.ok(!fakeBtn.cls.has('active'), 'restored: active class must be removed');
  console.log('✓ maximize control state sync passed');
}

function testHeaderAndFilterLayoutWiring() {
  assert.ok(htmlSource.includes('id="header-actions"'), 'index.html: pinned header actions container missing');
  const hi = htmlSource.indexOf('id="header-actions"');
  const mi = htmlSource.indexOf('id="btn-maximize-chart"');
  assert.ok(hi !== -1 && mi > hi, 'maximize-chart button must live inside the pinned header-actions container');
  assert.ok(!htmlSource.includes('header-spacer-divider'), 'stale header spacer divider must be removed');
  assert.ok(htmlSource.includes('id="btn-screenshot"'), 'screenshot button must survive the header move');
  assert.ok(/\.header-actions\s*\{/.test(cssSource), 'styles.css: .header-actions rule missing');
  assert.ok(/\.watchlist-filter\s*\{[^}]*overflow-x:\s*auto/.test(cssSource), 'styles.css: watchlist filter must scroll horizontally instead of clipping tabs');
  console.log('✓ header actions + watchlist filter layout wiring passed');
}

testMaximizeControlWiring();
testSyncMaximizeButtonState();
testHeaderAndFilterLayoutWiring();
testDoubleClickMaximizeMain();
testDoubleClickWithoutSubpanesKeepsFit();
testDoubleClickSubpaneMaximizeAndScaleReset();
testDoubleClickAxisAndToolGuard();
console.log('\nALL PANE CONTROLS TESTS PASSED!');
