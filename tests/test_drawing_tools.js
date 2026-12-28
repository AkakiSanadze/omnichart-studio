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
    stroke() {}, fill() {}, setLineDash() {}, fillText() {}, roundRect() {}, fillRect() {}, arc() {}, rect() {}, clip() {},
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

function testFractionalTimeAnchor() {
  const p = makePane('1M');
  const months = [1704067200, 1706745600, 1709251200, 1711929600, 1714521600]; // Jan..May 2024 (irregular)
  p.candles = months.map((t) => ({ time: t, open: 100, high: 101, low: 99, close: 100, volume: 1 }));
  const mid = months[1] + Math.round((months[2] - months[1]) * 0.5);
  const frac = p.resolvePointBarIndex({ barIndex: 0, time: mid });
  assert.ok(frac > 1 && frac < 2, `mid-month time must resolve to a fractional index between bars (got ${frac})`);
  assert.ok(Math.abs(frac - 1.5) < 0.02, `mid-month must sit at ~1.5 (got ${frac})`);
  const xFrac = p.barIndexToX(frac);
  assert.ok(xFrac > p.barIndexToX(1) && xFrac < p.barIndexToX(2), 'fractional index must map between the two bar centres');
  assert.strictEqual(p.resolvePointBarIndex({ time: months[2] }), 2, 'exact candle time still resolves exactly to that bar');
  console.log('✓ fractional (continuous) time anchoring passed');
}

function testChannelHitTestPrecision() {
  const p = makePane();
  delete p._findDrawingAt;
  const ch = {
    id: 'ch_ext_hit', symbol: 'BTCUSDT', toolType: 'channel',
    points: [
      { barIndex: 10, price: 110, time: p.candles[10].time },
      { barIndex: 40, price: 100, time: p.candles[40].time },
      { barIndex: 40, price: 90, time: p.candles[40].time }
    ],
    style: { extendRight: true }
  };
  p.drawings = [ch];
  // (320, 370) lies inside the old bounding box (356..486) but ABOVE both rails (base 400, band 400..440)
  assert.strictEqual(p._findDrawingAt(320, 370), null, 'click above the channel rails must not hit the channel');
  assert.ok(p._findDrawingAt(320, 420), 'click between the rails must hit the channel');
  console.log('✓ channel hit-test uses the rail band, not the bounding box passed');
}

function testSelectedDrawingHitTestPriority() {
  const p = makePane();
  const locked = {
    id: 'ch_locked', symbol: 'BTCUSDT', toolType: 'channel', locked: true,
    points: [
      { barIndex: 10, price: 110, time: p.candles[10].time },
      { barIndex: 40, price: 100, time: p.candles[40].time },
      { barIndex: 40, price: 90, time: p.candles[40].time }
    ],
    style: { color: '#3b82f6', lineWidth: 2, locked: true }
  };
  const unlocked = {
    id: 'ch_unlocked', symbol: 'BTCUSDT', toolType: 'channel',
    points: [
      { barIndex: 10, price: 100, time: p.candles[10].time },
      { barIndex: 40, price: 90, time: p.candles[40].time },
      { barIndex: 40, price: 80, time: p.candles[40].time }
    ],
    style: { color: '#3b82f6', lineWidth: 2 }
  };
  p.drawings = [locked, unlocked];
  delete p._findDrawingAt; // ნამდვილი ჰიტ-ტესტი (makePane მას null-ს უყენებს)
  assert.ok(p._findDrawingAt(200, 420), 'shared rail must be hit-testable');
  p.selectedDrawing = locked;
  p._onMouseDown({ clientX: 200, clientY: 420, button: 0 });
  assert.strictEqual(p.selectedDrawing, locked, 'selected drawing must win the hit-test over an overlapping unlocked one');
  assert.strictEqual(p.isDraggingDrawing, false, 'locked selected drawing must not start a drag');
  const before = JSON.stringify(p.drawings.map(d => d.points));
  p._onMouseMove({ clientX: 200, clientY: 460 });
  p._onMouseUp();
  assert.strictEqual(JSON.stringify(p.drawings.map(d => d.points)), before, 'dragging on a locked selected channel must move neither it nor its neighbour');
  console.log('✓ selected drawing hit-test priority (locked drag blocked) passed');
}

function testChannelExtendInfiniteOnCreation() {
  const p = makePane();
  p.options.channelExtendInfinite = true;
  p.activeTool = 'channel';
  p._onMouseDown({ clientX: 80, clientY: 100, button: 0 });
  p._onMouseUp();
  assert.ok(p.currentDrawing, 'after 1st click the channel preview must exist');
  assert.strictEqual(p.currentDrawing.style.extendLeft, true, 'preview must extend left when the option is on');
  assert.strictEqual(p.currentDrawing.style.extendRight, true, 'preview must extend right when the option is on');
  p._onMouseDown({ clientX: 240, clientY: 140, button: 0 });
  p._onMouseUp();
  p._onMouseDown({ clientX: 240, clientY: 200, button: 0 });
  p._onMouseUp();
  assert.strictEqual(p.drawings.length, 1, 'channel must finalize on the 3rd click');
  assert.strictEqual(p.drawings[0].style.extendLeft, true, 'finished channel must keep extendLeft');
  assert.strictEqual(p.drawings[0].style.extendRight, true, 'finished channel must keep extendRight');

  const p2 = makePane();
  p2.activeTool = 'channel';
  p2._onMouseDown({ clientX: 80, clientY: 100, button: 0 });
  assert.ok(!p2.currentDrawing.style.extendLeft && !p2.currentDrawing.style.extendRight, 'default channel must stay un-extended');
  console.log('✓ channel infinite-extend creation option passed');
}

function testMagnetDragSnaps() {
  const p = makePane();
  p.options.magnetMode = true;
  p.xToBarIndex = (x) => Math.floor(x / 8);
  p.yToPrice = (y) => 200 - y / 4;
  // Magnet snap: price rounded to the nearest 5
  p._resolveChartPoint = (x, y) => ({ x, y, barIndex: Math.floor(x / 8), price: Math.round((200 - y / 4) / 5) * 5, time: p.barIndexToTime(Math.floor(x / 8)), snapped: true });
  const ch = {
    id: 'ch_mag', symbol: 'BTCUSDT', toolType: 'channel',
    points: [
      { barIndex: 10, price: 110, time: p.candles[10].time },
      { barIndex: 40, price: 100, time: p.candles[40].time },
      { barIndex: 40, price: 90, time: p.candles[40].time }
    ],
    style: {}
  };
  p.drawings = [ch];
  delete p._findDrawingAt;
  p._onMouseDown({ clientX: 200, clientY: 400, button: 0 }); // raw 100 → snapped 100
  p._onMouseMove({ clientX: 200, clientY: 414 }); // raw 96.5 → snapped 95 (delta -5, NOT -3.5)
  p._onMouseUp();
  assert.deepStrictEqual(ch.points.map(x => x.price), [105, 95, 85], 'magnet drag must snap the delta to the OHLC level (delta -5)');
  console.log('✓ magnet snapping while dragging a drawing passed');
}

function testTimeWindowPreserved() {
  const p = makePane('1h');
  p.rightOffset = 8;
  const win = p.getVisibleTimeWindow();
  assert.ok(win && win.tRight > win.tLeft, 'getVisibleTimeWindow must return the visible time range');
  // simulate a timeframe switch to finer candles spanning the same period
  const sec = 900;
  const first = p.candles[0].time;
  const n = Math.floor((p.candles[119].time - first) / sec) + 1;
  const c2 = [];
  for (let i = 0; i < n; i++) c2.push({ time: first + i * sec, open: 100, high: 101, low: 99, close: 100, volume: 1 });
  p.options.interval = '15m';
  p.candles = c2;
  p.scrollOffset = 0;
  p.barSpacing = 5;
  assert.strictEqual(p.applyTimeWindow(win), true, 'applyTimeWindow must succeed');
  delete p.getVisibleRange; // use the real prototype implementation (makePane stubs it for click tests)
  const vis = p.getVisibleRange();
  const tR = p.barIndexToTime(vis.rightBarIdx);
  const tL = p.barIndexToTime(vis.start);
  assert.ok(Math.abs(tR - win.tRight) <= 2 * sec, `right edge time must be preserved (diff ${tR - win.tRight})`);
  assert.ok(Math.abs(tL - win.tLeft) <= 3 * sec, `left edge time must be preserved (diff ${tL - win.tLeft})`);
  console.log('✓ time window preservation on TF switch passed');
}

function testZOrderLayers() {
  const p = makePane();
  const mk = (id) => ({
    id, symbol: 'BTCUSDT', toolType: 'channel',
    points: [
      { barIndex: 10, price: 110, time: p.candles[10].time },
      { barIndex: 40, price: 100, time: p.candles[40].time },
      { barIndex: 40, price: 90, time: p.candles[40].time }
    ],
    style: {}
  });
  const a = mk('a'), b = mk('b');
  p.drawings = [a, b];
  delete p._findDrawingAt;
  p.selectedDrawing = a;
  assert.strictEqual(p.bringSelectedToFront(), true);
  assert.strictEqual(p.drawings[p.drawings.length - 1], a, 'bringSelectedToFront must move the drawing to the top of the stack');
  assert.strictEqual(p._findDrawingAt(200, 400).drawing, a, 'top-most drawing must be hit first');
  assert.strictEqual(typeof a.style.z, 'number', 'stacking order must be persisted in style.z');
  assert.strictEqual(p.sendSelectedToBack(), true);
  assert.strictEqual(p.drawings[0], a, 'sendSelectedToBack must move the drawing to the bottom of the stack');
  assert.strictEqual(p._findDrawingAt(200, 400).drawing, b, 'after sending a to back, the other drawing must be hit first');
  console.log('✓ drawing z-order (bring to front / send to back) passed');
}

function testHiddenDrawingSkipped() {
  const p = makePane();
  const d = {
    id: 'h1', symbol: 'BTCUSDT', toolType: 'horizontal',
    points: [{ barIndex: 20, price: 100, time: p.candles[20].time }],
    style: { color: '#ef4444', lineWidth: 2, hidden: true }
  };
  p.setDrawings([d]);
  assert.strictEqual(p.drawings[0].hidden, true, 'setDrawings must normalize style.hidden into d.hidden');
  delete p._findDrawingAt;
  p.drawings = [p.drawings[0]];
  assert.strictEqual(p._findDrawingAt(160, 400), null, 'hidden drawing must not be hit-testable');
  p.ctx = makeRecordingCtx();
  p._renderDrawings({ min: 80, max: 120, range: 40 }, 400, p.candles);
  assert.strictEqual(p.ctx.calls.length, 0, 'hidden drawing must not be rendered');
  p.drawings[0].hidden = false;
  assert.ok(p._findDrawingAt(160, 400), 'visible drawing must still hit-test');
  p.ctx = makeRecordingCtx();
  p._renderDrawings({ min: 80, max: 120, range: 40 }, 400, p.candles);
  assert.ok(p.ctx.calls.length > 0, 'visible drawing must render');
  console.log('✓ hidden drawings are skipped by render + hit-test passed');
}

function testHiddenScaleBadgeSkipped() {
  const fs = require('fs');
  const path = require('path');
  const src = fs.readFileSync(path.join(__dirname, '..', 'web', 'chart_engine.js'), 'utf8');
  const i = src.indexOf('Horizontal drawings & AI level price badges on scale');
  assert.ok(i > 0, 'price-scale badge loop not found');
  assert.ok(src.slice(i, i + 700).includes('if (d.hidden) continue;'), 'hidden horizontal line must not draw a price-scale badge');
  console.log('✓ hidden price-scale badge guard present passed');
}

function testDrawingManagementApi() {
  const p = makePane();
  const events = [];
  p.onDrawingsUpdated = (ds, meta) => events.push(meta && meta.action);
  const d = {
    id: 'm1', symbol: 'BTCUSDT', toolType: 'horizontal',
    points: [{ barIndex: 20, price: 100, time: p.candles[20].time }],
    style: {}
  };
  p.drawings = [d];
  delete p._findDrawingAt;

  assert.strictEqual(p.selectDrawingById('nope'), false);
  assert.strictEqual(p.selectedDrawing, null);
  assert.strictEqual(p.selectDrawingById('m1'), true);
  assert.strictEqual(p.selectedDrawing, d);

  // დამალვა: hidden + style.hidden, არჩევა მოიხსნება, hit-test აღარ ხდება
  assert.strictEqual(p.setDrawingHidden('m1', true), true);
  assert.strictEqual(d.hidden, true);
  assert.strictEqual(d.style.hidden, true, 'hidden must be persisted inside style');
  assert.strictEqual(p.selectedDrawing, null, 'hiding a selected drawing must deselect it');
  assert.strictEqual(p._findDrawingAt(160, 400), null);
  assert.strictEqual(events[events.length - 1], 'update');
  assert.strictEqual(p.setDrawingHidden('nope', true), false);

  // ფარული row-ის არჩევა tree-დან ხსნის დამალვას (dead-end არ რჩება)
  assert.strictEqual(p.selectDrawingById('m1'), true);
  assert.strictEqual(d.hidden, false);
  assert.strictEqual(d.style.hidden, false);
  assert.strictEqual(p.selectedDrawing, d);

  assert.strictEqual(p.renameDrawing('m1', 'Major Support'), true);
  assert.strictEqual(d.label, 'Major Support');
  assert.strictEqual(d.style.label, 'Major Support');
  assert.strictEqual(p.renameDrawing('nope', 'x'), false);

  assert.strictEqual(p.setDrawingLocked('m1', true), true);
  assert.strictEqual(d.locked, true);
  assert.strictEqual(d.style.locked, true);
  assert.strictEqual(p.setDrawingLocked('m1', false), true);

  assert.strictEqual(p.deleteDrawingById('m1'), true);
  assert.strictEqual(p.drawings.length, 0);
  assert.strictEqual(p.deleteDrawingById('m1'), false);
  console.log('✓ drawing management API (select/hide/lock/rename/delete) passed');
}

function testHideAllDrawings() {
  const p = makePane();
  const events = [];
  p.onDrawingsUpdated = (ds, meta) => events.push(meta && meta.action);
  const mk = (id) => ({ id, symbol: 'BTCUSDT', toolType: 'horizontal', points: [{ barIndex: 20, price: 100, time: p.candles[20].time }], style: {} });
  p.drawings = [mk('a'), mk('b')];
  delete p._findDrawingAt;
  p.selectedDrawing = p.drawings[0];
  p.setAllDrawingsHidden(true);
  assert.strictEqual(p.drawings.every(x => x.hidden === true && x.style.hidden === true), true);
  assert.strictEqual(p.selectedDrawing, null);
  assert.strictEqual(p._findDrawingAt(160, 400), null);
  assert.strictEqual(events[events.length - 1], 'batch');
  p.setAllDrawingsHidden(false);
  assert.ok(p._findDrawingAt(160, 400));
  assert.strictEqual(p.drawings.every(x => !x.hidden && !x.style.hidden), true);
  console.log('✓ hide-all / show-all drawings passed');
}

function testNewLineTools() {
  // hray — ერთი კლიკით სრულდება
  let p = makePane();
  p.activeTool = 'hray';
  p._onMouseDown({ clientX: 80, clientY: 200, button: 0 });
  assert.strictEqual(p.drawings.length, 1, 'horizontal ray must finalize on the first click');
  assert.strictEqual(p.drawings[0].toolType, 'hray');
  assert.strictEqual(p.drawings[0].points.length, 1);
  assert.strictEqual(p.activeTool, 'cursor');

  // crossline — ერთი კლიკით
  p = makePane();
  p.activeTool = 'crossline';
  p._onMouseDown({ clientX: 80, clientY: 200, button: 0 });
  assert.strictEqual(p.drawings.length, 1, 'crossline must finalize on the first click');
  assert.strictEqual(p.drawings[0].toolType, 'crossline');

  // extline — ორი კლიკი
  p = makePane();
  p.activeTool = 'extline';
  p._onMouseDown({ clientX: 80, clientY: 200, button: 0 });
  p._onMouseUp();
  assert.strictEqual(p.drawings.length, 0, 'extline must wait for the 2nd click');
  assert.strictEqual(p.waitingForSecondClick, true);
  p._onMouseMove({ clientX: 320, clientY: 300 });
  p._onMouseDown({ clientX: 320, clientY: 300, button: 0 });
  p._onMouseUp();
  assert.strictEqual(p.drawings.length, 1, 'extline must finalize on the 2nd click');
  assert.strictEqual(p.drawings[0].points.length, 2);
  const ext = p.drawings[0];

  // extline ხატავს მთელ სიგანეზე: (80,200)->(320,300), x=0-ზე y=200-100/3*... (slope 5/12)
  p.ctx = makeRecordingCtx();
  p._drawSingleTool(ext, { min: 80, max: 120, range: 40 }, 400, p.candles);
  const xs = p.ctx.calls.filter(c => c[0] === 'M' || c[0] === 'L').map(c => c[1]);
  assert.strictEqual(Math.min(...xs), 0, 'extended line must start at the left chart edge');
  assert.strictEqual(Math.max(...xs), 760, 'extended line must reach the right chart edge');

  // hit-test: extline-ის ანკერებს მიღმა, უსასრულო ხაზზე — x=680 -> y=200+(680-80)*5/12=450
  delete p._findDrawingAt;
  p.drawings = [ext];
  assert.ok(p._findDrawingAt(680, 450), 'extended line must be hit-testable beyond its anchors');
  p.drawings = [{ id: 'hr', symbol: 'BTCUSDT', toolType: 'hray', points: [{ barIndex: 10, price: 150, time: p.candles[10].time }], style: {} }];
  assert.ok(p._findDrawingAt(700, 200), 'horizontal ray must hit right of its anchor');
  assert.strictEqual(p._findDrawingAt(20, 200), null, 'horizontal ray must not hit left of its anchor');
  p.drawings = [{ id: 'cl', symbol: 'BTCUSDT', toolType: 'crossline', points: [{ barIndex: 10, price: 150, time: p.candles[10].time }], style: {} }];
  assert.ok(p._findDrawingAt(80, 100), 'crossline vertical arm must be hit-testable');
  assert.ok(p._findDrawingAt(500, 200), 'crossline horizontal arm must be hit-testable');
  console.log('✓ extended line / horizontal ray / crossline passed');
}

testChannelThreeClickFlow();
testChannelDragWidthFlow();
testChannelExtendRight();
testChannelExtendLeft();
testCrossTimeframeTimeAnchor();
testCopyPasteKeepsGeometry();
testDragChannelPreservesGeometry();
testInAppDialogsWired();
testFractionalTimeAnchor();
testChannelHitTestPrecision();
testMagnetDragSnaps();
testTimeWindowPreserved();
testZOrderLayers();
testHiddenDrawingSkipped();
testHiddenScaleBadgeSkipped();
testDrawingManagementApi();
testHideAllDrawings();
testNewLineTools();
testSelectedDrawingHitTestPriority();
testChannelExtendInfiniteOnCreation();
console.log('\nALL DRAWING TOOLS TESTS PASSED!');
