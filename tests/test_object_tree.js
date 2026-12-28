/**
 * OmniChart Studio — Object Tree (drawings panel) tests
 * Run: node tests/test_object_tree.js
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const appSource = fs.readFileSync(path.join(__dirname, '..', 'web', 'app.js'), 'utf8');
const engineSource = fs.readFileSync(path.join(__dirname, '..', 'web', 'chart_engine.js'), 'utf8');
const htmlSource = fs.readFileSync(path.join(__dirname, '..', 'web', 'index.html'), 'utf8');
const stylesSource = fs.readFileSync(path.join(__dirname, '..', 'web', 'styles.css'), 'utf8');

function extractSnippet(src, startMarker, endMarker) {
  const s = src.indexOf(startMarker);
  assert.notStrictEqual(s, -1, `Could not find start marker: ${startMarker}`);
  const e = src.indexOf(endMarker, s);
  assert.notStrictEqual(e, -1, `Could not find end marker: ${endMarker}`);
  return src.slice(s, e);
}

// 1. სუფთა model builder — ამოღებულია ნამდვილი app.js-დან
const helpersSrc = extractSnippet(
  appSource,
  '// --- Object Tree helpers (test-extracted) ---',
  '// --- /Object Tree helpers ---'
);
const sandbox = {};
vm.createContext(sandbox);
vm.runInContext(helpersSrc + '\n;globalThis.__ot = { buildDrawingTreeModel, drawingDisplayName, resolveDrawingSyncList };', sandbox);

function testModel() {
  const { buildDrawingTreeModel, drawingDisplayName } = sandbox.__ot;
  assert.strictEqual(drawingDisplayName({ toolType: 'channel' }), 'Parallel Channel');
  assert.strictEqual(drawingDisplayName({ toolType: 'horizontal', label: 'Major Support' }), 'Major Support');
  assert.strictEqual(drawingDisplayName({ toolType: 'text', text: 'Breakout' }), 'Breakout');
  assert.strictEqual(drawingDisplayName({ toolType: 'extline' }), 'Extended Line');
  assert.strictEqual(drawingDisplayName({ toolType: 'hray' }), 'Horizontal Ray');
  assert.strictEqual(drawingDisplayName({ toolType: 'crossline' }), 'Crossline');
  assert.strictEqual(drawingDisplayName({ toolType: 'wat' }), 'wat');

  const rows = buildDrawingTreeModel([
    { id: 'a', symbol: 'BTCUSDT', toolType: 'channel', hidden: true, style: { color: '#10b981' } },
    { id: 'b', symbol: 'ETHUSDT', toolType: 'trendline', style: {} },
    { id: 'c', symbol: 'btcusdt', toolType: 'horizontal', label: 'Major Support', style: {} },
    { id: 'd', symbol: 'BTCUSDT', toolType: 'text', text: 'Breakout', style: { locked: true } }
  ], 'BTCUSDT');
  assert.strictEqual(rows.length, 3, 'tree must list only the active symbol drawings');
  assert.deepStrictEqual(rows.map(r => r.id), ['a', 'c', 'd']);
  assert.strictEqual(rows[0].name, 'Parallel Channel');
  assert.strictEqual(rows[0].hidden, true);
  assert.strictEqual(rows[0].color, '#10b981');
  assert.strictEqual(rows[1].name, 'Major Support');
  assert.strictEqual(rows[2].name, 'Breakout');
  assert.strictEqual(rows[2].locked, true);
  assert.strictEqual(buildDrawingTreeModel(null, 'BTCUSDT').length, 0, 'missing drawings array must not throw');
  console.log('✓ object tree model builder passed');
}

function testSyncList() {
  const { resolveDrawingSyncList } = sandbox.__ot;
  const LIVE = [{ id: 'live' }];
  const CAPTURED = [{ id: 'captured' }];
  assert.strictEqual(resolveDrawingSyncList({ options: { symbol: 'BTCUSDT' }, drawings: LIVE }, 'btcusdt', CAPTURED), LIVE,
    'same symbol: batch sync must read the live pane.drawings array (not the stale closure copy)');
  assert.strictEqual(resolveDrawingSyncList({ options: { symbol: 'ETHUSDT' }, drawings: LIVE }, 'BTCUSDT', CAPTURED), CAPTURED,
    'symbol changed: batch sync must keep the captured list of the original symbol');
  assert.strictEqual(resolveDrawingSyncList(null, 'BTCUSDT', CAPTURED), CAPTURED, 'missing pane falls back to captured');
  assert.strictEqual(resolveDrawingSyncList({ options: { symbol: 'BTCUSDT' } }, 'BTCUSDT', null).length, 0, 'missing drawings list yields empty array');
  console.log('✓ batch sync source resolver passed');
}

function testWiring() {
  assert.ok(htmlSource.includes('data-sb="objects"'), 'index.html: sidebar Objects tab missing');
  assert.ok(htmlSource.includes('id="sb-panel-objects"'), 'index.html: sb-panel-objects missing');
  assert.ok(htmlSource.includes('id="sb-drawings-list"'), 'index.html: sb-drawings-list missing');
  assert.ok(htmlSource.includes('id="sb-badge-objects"'), 'index.html: sb-badge-objects missing');
  assert.ok(htmlSource.includes('id="btn-drawings-toggle-all-vis"'), 'index.html: hide-all button missing');
  assert.ok(appSource.includes('function renderDrawingTree('), 'app.js: renderDrawingTree missing');
  assert.ok(appSource.includes("if (tabName === 'objects') renderDrawingTree();"), 'app.js: Objects tab activation hook missing');
  assert.ok(appSource.includes('savedDrw.hidden = !!(payload.hidden'), 'app.js: /api/drawings POST must persist hidden');
  assert.ok(appSource.includes('savedDrw.text = payload.text'), 'app.js: /api/drawings POST must persist text');
  assert.ok(appSource.includes('activePane.renameDrawing(d.id, next)'), 'app.js: rename action missing');
  assert.ok(engineSource.includes('setDrawingHidden('), 'chart_engine.js: setDrawingHidden missing');
  assert.ok(engineSource.includes('deleteDrawingById('), 'chart_engine.js: deleteDrawingById missing');
  assert.ok(appSource.includes('const syncList = resolveDrawingSyncList(pane, sym, drawings);'), 'app.js: batch sync must resolve live drawings via resolveDrawingSyncList');
  assert.ok(appSource.includes("if ((p.drawings || []).length > 0 && typeof p.pushDrawingSnapshot === 'function') p.pushDrawingSnapshot();"), 'app.js: clear-all must push an undo snapshot before clearing');
  assert.ok(stylesSource.includes('#sb-panel-objects .sb-active-ind-list {'), 'styles.css: objects list must not stay capped at 156px');
  assert.ok(htmlSource.includes('id="btn-channel-extend-toggle"'), 'index.html: channel extend toggle missing');
  assert.ok(appSource.includes("localStorage.getItem('ocs.channel_extend_infinite')"), 'app.js: channel extend preference not read from localStorage');
  assert.ok(appSource.includes("localStorage.setItem('ocs.channel_extend_infinite'"), 'app.js: channel extend preference not persisted');
  console.log('✓ object tree wiring passed');
}

testModel();
testSyncList();
testWiring();
console.log('\nALL OBJECT TREE TESTS PASSED!');
