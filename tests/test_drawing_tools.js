/**
 * OmniChart Studio — Drawing Tools Regression Tests
 * Run: node tests/test_drawing_tools.js
 *
 * Covers:
 *  1. Parallel channel / Fib extension 3-click flow — must NOT finalize on 2nd-click mouseup
 *  2. Drag-to-width flow (click, press-drag, release) — must finalize on release
 *  4. Cross-timeframe points resolve by time (not by stale barIndex)
 */
const assert = require('assert');
const ChartPane = require('../web/chart_engine.js');

function makeCandles(count = 120, base = 100, stepSec = 3600) {
  const out = [];
  for (let i = 0; i < count; i++) {
    const t = 1700000000 + i * stepSec;
    const p = base + Math.sin(i * 0.2) * 5;
    out.push({ time: t, open: p, high: p + 1, low: p - 1, close: p + 0.5, volume: 100 });
  }
  return out;
}

function makePane(interval = '1h') {
  const p = Object.create(ChartPane.prototype);
  p.options = { symbol: 'BTCUSDT', interval, scaleMode: 'normal', chartType: 'candles', magnetMode: false };
  p.candles = makeCandles(120, 100, 3600);
  p.indicators = [];
  p.drawings = [];
  p.subpanes = [];
  p._lastSubpaneLayouts = [];
  p._lastMainAreaH = 400;
  p.barSpacing = 8;
  p.barWidth = 5;
  p.scrollOffset = 0;
  p.autoScale = false;
  p.priceScaleY = 1;
  p.priceOffsetY = 0;
  p.selectedDrawing = null;
  p.currentDrawing = null;
  p.waitingForSecondClick = false;
  p.waitingForThirdClick = false;
  p.activeTool = 'cursor';
  p.canvas = { getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 500 }), style: {} };
  p.getChartArea = () => ({ x: 0, y: 0, w: 760, h: 460 });
  p.getActiveCandles = () => p.candles;
  p.getVisibleRange = () => ({ start: 0, end: 119, count: 120 });
  p.getPriceRange = () => ({ min: 80, max: 120, range: 40 });
  p._getSeparatorAt = () => null;
  p._findDrawingAt = () => null;
  p._hideContextMenu = () => {};
  p.render = () => {};
  p.scheduleRender = () => {};
  p.onToolReset = () => {};
  p.onDrawingsUpdated = () => {};
  // Deterministic geometry: x -> barIndex = floor(x / 8); price = 200 - y / 4
  p._resolveChartPoint = (x, y) => ({
    x, y,
    barIndex: Math.floor(x / 8),
    price: 200 - y / 4,
    time: p.barIndexToTime(Math.floor(x / 8)),
    snapped: false
  });
  p.barIndexToX = (i) => i * 8;
  p.priceToY = (price) => (200 - price) * 4;
  return p;
}

function testChannelThreeClickFlow() {
  const p = makePane();
  p.activeTool = 'channel';
  // 1st click — sets the 1st anchor
  p._onMouseDown({ clientX: 80, clientY: 100, button: 0 });
  p._onMouseUp();
  assert.strictEqual(p.waitingForSecondClick, true, 'after 1st click channel must wait for the 2nd click');
  assert.strictEqual(p.drawings.length, 0);

  // 2nd click — a plain click (no drag) must NOT finalize the channel
  p._onMouseDown({ clientX: 240, clientY: 140, button: 0 });
  p._onMouseUp();
  assert.strictEqual(p.drawings.length, 0, 'channel must NOT finalize on 2nd-click mouseup');
  assert.strictEqual(p.waitingForThirdClick, true, 'channel must wait for the 3rd click (width)');

  // 3rd click — sets the channel width and finalizes
  p._onMouseDown({ clientX: 240, clientY: 200, button: 0 });
  p._onMouseUp();
  assert.strictEqual(p.drawings.length, 1, 'channel must finalize on the 3rd click');
  const d = p.drawings[0];
  assert.strictEqual(d.toolType, 'channel');
  assert.strictEqual(d.points.length, 3);
  assert.strictEqual(d.points[2].price, 200 - 200 / 4, '3rd point must use the 3rd click price');
  assert.strictEqual(p.activeTool, 'cursor');
  assert.strictEqual(p.waitingForThirdClick, false);
  console.log('✓ channel 3-click flow (click-click-click) passed');
}

function testChannelDragWidthFlow() {
  const p = makePane();
  p.activeTool = 'channel';
  p._onMouseDown({ clientX: 80, clientY: 100, button: 0 });
  p._onMouseUp();
  p._onMouseDown({ clientX: 240, clientY: 140, button: 0 });
  p._onMouseMove({ clientX: 240, clientY: 200 }); // press-and-drag sets the width
  p._onMouseUp();
  assert.strictEqual(p.drawings.length, 1, 'press-drag on the 2nd point must finalize on release');
  assert.strictEqual(p.drawings[0].points[2].price, 200 - 200 / 4, 'width must come from the drag release position');
  console.log('✓ channel press-drag width flow passed');
}

function testCrossTimeframeTimeAnchor() {
  const p = makePane('1W');
  p.candles = makeCandles(12, 100, 604800);
  const t1 = p.candles[5].time, t2 = p.candles[9].time;
  assert.strictEqual(p.resolvePointBarIndex({ barIndex: 100, time: t1 }), 5, 'point with time must resolve by time on another timeframe');
  assert.strictEqual(p.resolvePointBarIndex({ barIndex: 140, time: t2 }), 9, 'point with time must resolve by time on another timeframe');
  assert.strictEqual(p.resolvePointBarIndex({ barIndex: 3 }), 3, 'legacy point without time falls back to barIndex');
  console.log('✓ cross-timeframe time-anchored resolution passed');
}

function makeRecordingCtx() {
  const calls = [];
  const ctx = {
    calls,
    save() {}, restore() {}, beginPath() {}, closePath() {},
    moveTo(x, y) { calls.push(['M', x, y]); },
    lineTo(x, y) { calls.push(['L', x, y]); },
    stroke() {}, fill() {}, setLineDash() {}, fillText() {}, roundRect() {}, fillRect() {}, arc() {},
    measureText: () => ({ width: 10 }),
    strokeStyle: '', fillStyle: '', lineWidth: 1, font: '', textAlign: ''
  };
  return ctx;
}

function testChannelExtendRight() {
  const p = makePane();
  p.ctx = makeRecordingCtx();
  const mk = (extend) => ({
    id: 'ch_' + (extend ? 'ext' : 'plain'),
    symbol: 'BTCUSDT',
    toolType: 'channel',
    points: [
      { barIndex: 10, price: 110, time: p.candles[10].time },
      { barIndex: 40, price: 100, time: p.candles[40].time },
      { barIndex: 40, price: 90, time: p.candles[40].time }
    ],
    style: { color: '#3b82f6', lineWidth: 2, extendRight: extend }
  });

  p._drawSingleTool(mk(false), { min: 80, max: 120, range: 40 }, 400, p.candles);
  let maxX = Math.max(...p.ctx.calls.filter(c => c[0] === 'L').map(c => c[1]));
  assert.strictEqual(maxX, 320, 'without extendRight the channel rails must stop at the 2nd point (x=320)');

  p.ctx = makeRecordingCtx();
  const ext = mk(true);
  p._drawSingleTool(ext, { min: 80, max: 120, range: 40 }, 400, p.candles);
  maxX = Math.max(...p.ctx.calls.filter(c => c[0] === 'L').map(c => c[1]));
  assert.strictEqual(maxX, 760, 'extendRight must draw the rails to the chart right edge (x=760)');

  // Hit-test parity: the extended part of the base rail must be selectable
  delete p._findDrawingAt; // use the real prototype hit-test (makePane stubs it for the click-flow tests)
  p.drawings = [ext];
  // base rail: (80,360) -> (320,400); slope 40/240; at x=600 y = 360 + (40/240)*520 ≈ 446.7
  const hit = p._findDrawingAt(600, 447);
  assert.ok(hit && hit.drawing && hit.drawing.id === 'ch_ext', 'extended channel rail must be hit-testable');
  // Same coordinates must NOT hit the non-extended channel
  p.drawings = [mk(false)];
  assert.strictEqual(p._findDrawingAt(600, 447), null, 'non-extended channel must not hit beyond its 2nd point');
  console.log('✓ channel extend-right render + hit-test passed');
}

function testInAppDialogsWired() {
  const fs = require('fs');
  const path = require('path');
  const root = path.join(__dirname, '..', 'web');
  const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
  const engine = fs.readFileSync(path.join(root, 'chart_engine.js'), 'utf8');
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.ok(html.includes('id="dialog-ocs-prompt"'), 'index.html must contain the generic in-app dialog');
  assert.ok(app.includes('window.ocsPrompt ='), 'app.js must expose window.ocsPrompt');
  assert.ok(app.includes('window.ocsConfirm ='), 'app.js must expose window.ocsConfirm');
  assert.ok(app.includes('await ocsConfirm('), 'Clear All must use the in-app confirm');
  assert.ok(!/if \(confirm\(`Clear all drawings/.test(app), 'Clear All must not block on window.confirm');
  assert.ok(!/const textVal = prompt\(/.test(engine), 'Text tool must use window.ocsPrompt (prompt() only as fallback)');
  assert.ok(!/const newText = prompt\('Edit annotation text/.test(engine), 'Edit-text must use window.ocsPrompt (prompt() only as fallback)');
  console.log('✓ in-app dialog wiring (ocsConfirm/ocsPrompt) passed');
}

function testChannelExtendLeft() {
  const p = makePane();
  p.ctx = makeRecordingCtx();
  const mk = (extendL) => ({
    id: 'ch_' + (extendL ? 'left' : 'plain'),
    symbol: 'BTCUSDT',
    toolType: 'channel',
    points: [
      { barIndex: 10, price: 110, time: p.candles[10].time },
      { barIndex: 40, price: 100, time: p.candles[40].time },
      { barIndex: 40, price: 90, time: p.candles[40].time }
    ],
    style: { color: '#3b82f6', lineWidth: 2, extendLeft: extendL }
  });

  p._drawSingleTool(mk(true), { min: 80, max: 120, range: 40 }, 400, p.candles);
  const minX = Math.min(...p.ctx.calls.filter(c => c[0] === 'L').map(c => c[1]));
  assert.strictEqual(minX, 0, 'extendLeft must draw the rails to the chart left edge (x=0)');

  // Hit-test parity: the extended-left part of the base rail must be selectable
  delete p._findDrawingAt;
  p.drawings = [mk(true)];
  // base rail: (80,360) -> (320,400), slope 40/240; at x=20 y = 360 + (40/240)*(20-80) = 350
  assert.ok(p._findDrawingAt(20, 350), 'extended-left rail must be hit-testable');
  p.drawings = [mk(false)];
  assert.strictEqual(p._findDrawingAt(20, 350), null, 'non-extended channel must not hit left of its 1st point');
  console.log('✓ channel extend-left render + hit-test passed');
}

function testCopyPasteKeepsGeometry() {
  const p = makePane();
  const orig = {
    id: 'ch_orig',
    symbol: 'BTCUSDT',
    toolType: 'channel',
    points: [
      { barIndex: 10, price: 110, time: p.candles[10].time },
      { barIndex: 40, price: 100, time: p.candles[40].time },
      { barIndex: 40, price: 90, time: p.candles[40].time }
    ],
    style: { color: '#3b82f6', lineWidth: 2, extendRight: true }
  };
  p.drawings = [orig];
  p.selectedDrawing = orig;
  assert.strictEqual(p.copySelectedDrawing(), true, 'copySelectedDrawing must copy the selected drawing');
  const clone = p.pasteDrawing();
  assert.ok(clone && clone.id !== orig.id, 'paste must create a new drawing with a fresh id');
  assert.strictEqual(p.drawings.length, 2);
  assert.strictEqual(p.selectedDrawing, clone, 'pasted copy must be selected for immediate dragging');
  assert.strictEqual(clone.points.length, orig.points.length);
  const offset = clone.points[0].barIndex - orig.points[0].barIndex;
  assert.ok(offset > 0, 'paste must offset the copy so it does not sit exactly on the original');
  for (let i = 0; i < orig.points.length; i++) {
    assert.strictEqual(clone.points[i].barIndex - orig.points[i].barIndex, offset, 'every point shifts by the same bar delta');
    assert.strictEqual(clone.points[i].price, orig.points[i].price, 'price anchors must stay identical (same width & angle)');
  }
  const slope = (d) => (d.points[1].price - d.points[0].price) / (d.points[1].barIndex - d.points[0].barIndex);
  assert.strictEqual(slope(clone), slope(orig), 'pasted channel must keep the exact same slope');
  assert.strictEqual(clone.style.extendRight, true, 'style flags (extend) must be copied');
  console.log('✓ copy/paste keeps channel geometry passed');
}

function testDragChannelPreservesGeometry() {
  const p = makePane();
  p.candles = makeCandles(120, 100, 3600);
  p.xToBarIndex = (x) => Math.floor(x / 8);
  p.yToPrice = (y) => 200 - y / 4;
  const ch = {
    id: 'ch_drag', symbol: 'BTCUSDT', toolType: 'channel',
    points: [
      { barIndex: 10, price: 110, time: p.candles[10].time },
      { barIndex: 40, price: 100, time: p.candles[40].time },
      { barIndex: 40, price: 90, time: p.candles[40].time }
    ],
    style: { color: '#3b82f6', lineWidth: 2 }
  };
  p.drawings = [ch];
  delete p._findDrawingAt; // real hit-test: (200,400) sits on the channel midline
  p._onMouseDown({ clientX: 200, clientY: 400, button: 0 });
  assert.strictEqual(p.selectedDrawing, ch, 'clicking inside the channel body must select it');
  assert.strictEqual(p.isDraggingDrawing, true, 'body click must start a whole-drawing drag');
  p._onMouseMove({ clientX: 200, clientY: 440 }); // drag straight down by 40px (= -10 price)
  p._onMouseUp();
  assert.strictEqual(ch.points[0].price, 100, 'p0 must move by the drag delta');
  assert.strictEqual(ch.points[1].price, 90, 'p1 must move by the drag delta');
  assert.strictEqual(ch.points[2].price, 80, 'p2 must move by the drag delta');
  assert.deepStrictEqual(ch.points.map(x => x.barIndex), [10, 40, 40], 'vertical drag must not change bar indexes');
  console.log('✓ dragging a channel body moves it rigidly (angle & width preserved) passed');
}

testChannelThreeClickFlow();
testChannelDragWidthFlow();
testChannelExtendRight();
testChannelExtendLeft();
testCrossTimeframeTimeAnchor();
testCopyPasteKeepsGeometry();
testDragChannelPreservesGeometry();
testInAppDialogsWired();
console.log('\nALL DRAWING TOOLS TESTS PASSED!');
