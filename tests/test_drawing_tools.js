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

testChannelThreeClickFlow();
testChannelDragWidthFlow();
testCrossTimeframeTimeAnchor();
console.log('\nALL DRAWING TOOLS TESTS PASSED!');
