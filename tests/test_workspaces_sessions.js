/**
 * OmniChart Studio - Workspaces / Sessions Lifecycle & Regression Tests
 * Evaluates the real workspace functions directly from web/app.js in a sandboxed VM.
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const appSource = fs.readFileSync(path.join(__dirname, '..', 'web', 'app.js'), 'utf8');

function extractSnippet(src, startMarker, endMarker) {
  const s = src.indexOf(startMarker);
  assert.notStrictEqual(s, -1, `Could not find start marker: ${startMarker}`);
  const e = src.indexOf(endMarker, s);
  assert.notStrictEqual(e, -1, `Could not find end marker: ${endMarker}`);
  return src.slice(s, e);
}

// Extract real workspace engine + static API workspace routes from web/app.js
const workspaceEngineSrc = extractSnippet(
  appSource,
  '  // --- Sessions / Workspaces Persistence & Manager ---',
  '  let studioDrawerControl ='
);

const staticWsSrc = extractSnippet(
  appSource,
  "      if (path === '/api/workspaces') {",
  "      if (path === '/api/watchlist') {"
);

function createHarness() {
  const store = {};
  const mockLocalStorage = {
    getItem(k) { return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; },
    setItem(k, v) { store[k] = String(v); },
    removeItem(k) { delete store[k]; },
    clear() { Object.keys(store).forEach(k => delete store[k]); }
  };

  const DEFAULT_STATIC_WORKSPACES = [
    {
      id: 1,
      name: 'Default Pro Workspace',
      isActive: true,
      layout: '1x1',
      syncCrosshair: true,
      syncSymbol: false,
      syncTimeframe: false,
      panes: [
        {
          paneIndex: 0,
          symbol: 'BTCUSDT',
          interval: '1W',
          chartType: 'candles',
          scaleMode: 'normal',
          showVolume: true,
          showVpvr: false,
          showOrderbookWalls: false,
          showTradeLines: true,
          indicators: [
            { id: 'gaussian_1', mappingId: 'ind-gaussian', type: 'GAUSSIAN', overlay: true, enabled: true, params: { period: 144 } }
          ]
        }
      ]
    }
  ];

  mockLocalStorage.setItem('ocs.workspaces', JSON.stringify(DEFAULT_STATIC_WORKSPACES));

  const domElements = {};
  function getMockEl(id) {
    if (!domElements[id]) {
      const classes = new Set();
      domElements[id] = {
        id,
        value: '',
        textContent: '',
        checked: false,
        innerHTML: '',
        children: [],
        appendChild(c) { this.children.push(c); },
        classList: {
          add(c) { classes.add(c); },
          remove(c) { classes.delete(c); },
          toggle(c, force) {
            if (force === undefined) {
              if (classes.has(c)) classes.delete(c); else classes.add(c);
            } else if (force) classes.add(c); else classes.delete(c);
          },
          contains(c) { return classes.has(c); }
        }
      };
    }
    return domElements[id];
  }

  function makePane(idx) {
    return {
      idx,
      candles: [{ time: 1700000000, open: 10, high: 12, low: 9, close: 11, volume: 100 }],
      options: {
        symbol: 'BTCUSDT',
        interval: '1W',
        chartType: 'candles',
        scaleMode: 'normal',
        showVolume: true,
        showVpvr: false,
        showOrderbookWalls: false,
        showTradeLines: true,
        hideVolume: false,
        hideVpvr: false,
        hideOrderbookWalls: false
      },
      indicators: [],
      invalidated: 0,
      rendered: 0,
      invalidateIndicatorCache() { this.invalidated++; },
      render() { this.rendered++; }
    };
  }

  const state = {
    layout: '1x1',
    syncCrosshair: true,
    syncSymbol: false,
    syncTimeframe: false,
    activeSlotIndex: 0,
    panes: [makePane(0), makePane(1), makePane(2), makePane(3)],
    paneConfigs: [{}, {}, {}, {}],
    activeWorkspaceId: null,
    activeWorkspaceName: 'Default Pro Workspace',
    workspacesList: [],
    wsAutoSave: false,
    wsDirty: false,
    _isApplyingWorkspace: false,
    _savedWorkspaceFingerprint: null
  };

  const toasts = [];
  const loadPaneCalls = [];

  function safeGetJSON(key, fallback) {
    const raw = mockLocalStorage.getItem(key);
    if (!raw) return fallback;
    try { return JSON.parse(raw); } catch (_) { return fallback; }
  }
  function safeSetItem(key, val) {
    mockLocalStorage.setItem(key, val);
  }
  function makeJsonResponse(data, status = 200) {
    return {
      ok: status >= 200 && status < 300,
      status,
      async json() { return JSON.parse(JSON.stringify(data)); }
    };
  }

  async function apiFetch(url, options = {}) {
    const u = new URL('http://127.0.0.1' + url);
    const pathName = u.pathname;
    const method = (options.method || 'GET').toUpperCase();
    const fn = new Function(
      'path', 'method', 'u', 'options', 'safeGetJSON', 'safeSetItem', 'makeJsonResponse', 'DEFAULT_STATIC_WORKSPACES',
      staticWsSrc
    );
    return fn(pathName, method, u, options, safeGetJSON, safeSetItem, makeJsonResponse, DEFAULT_STATIC_WORKSPACES);
  }

  const context = {
    console,
    JSON,
    String,
    Array,
    Math,
    Date,
    Promise,
    Error,
    setTimeout,
    clearTimeout,
    parseInt,
    localStorage: mockLocalStorage,
    document: {
      getElementById: getMockEl,
      createElement: () => ({ value: '', textContent: '', selected: false })
    },
    state,
    apiFetch,
    DEFAULT_STATIC_WORKSPACES,
    setLayout(l) { state.layout = l; },
    loadPaneData(pane, resetView) { loadPaneCalls.push({ idx: pane.idx, resetView }); },
    disconnectLiveStream() {},
    syncActivePaneHeader() {},
    renderTimeframeBar() {},
    syncIndicatorModalFn() {},
    renderWorkspacesMenu() {},
    showToast(msg, type) { toasts.push({ msg, type }); }
  };

  vm.createContext(context);
  vm.runInContext(workspaceEngineSrc, context);

  return {
    ctx: context,
    state,
    store,
    mockLocalStorage,
    getMockEl,
    toasts,
    loadPaneCalls
  };
}

async function runTests() {
  console.log('Testing OmniChart Workspaces & Sessions Lifecycle...');

  // 1. Core bug regression: create session 1, modify indicators for session 2 -> session 1 must NOT be overwritten
  {
    const h = createHarness();
    const initialList = await (await h.ctx.apiFetch('/api/workspaces')).json();
    h.state.workspacesList = initialList;
    await h.ctx.applyWorkspace(initialList[0]);

    assert.strictEqual(h.state.wsDirty, false, 'Initially applied workspace must be clean');
    assert.strictEqual(h.state.panes[0].indicators[0].type, 'GAUSSIAN');

    // Configure variant A (RSI) and create session "1"
    h.state.panes[0].indicators = [{ id: 'rsi_a', mappingId: 'ind-rsi', type: 'RSI', overlay: false, enabled: true, params: { period: 14 } }];
    h.ctx.saveWorkspacePanesState(); // Auto-Save is OFF by default!
    assert.strictEqual(h.state.wsDirty, true, 'Modifying indicators in Manual mode must mark workspace dirty');
    assert.strictEqual(h.getMockEl('ws-dirty-header-bar').classList.contains('hidden'), false, 'Header dirty pill must be visible');

    // Default Pro Workspace in storage must still have GAUSSIAN untouched
    const storedBefore1 = JSON.parse(h.mockLocalStorage.getItem('ocs.workspaces'));
    assert.strictEqual(storedBefore1[0].indicators?.[0]?.type || storedBefore1[0].panes[0].indicators[0].type, 'GAUSSIAN');

    const ws1 = await h.ctx.createWorkspaceFromCurrent('1');
    assert.ok(ws1 && ws1.id, 'Session 1 must be created');
    assert.strictEqual(h.state.activeWorkspaceName, '1');
    assert.strictEqual(h.state.wsDirty, false, 'Newly created session must be clean');

    // Configure variant B (MACD) and create session "2"
    h.state.panes[0].indicators = [{ id: 'macd_b', mappingId: 'ind-macd', type: 'MACD', overlay: false, enabled: true, params: { fast: 12, slow: 26, signal: 9 } }];
    h.ctx.saveWorkspacePanesState(); // Auto-Save is OFF -> must NOT overwrite session "1"!
    assert.strictEqual(h.state.wsDirty, true);

    const ws2 = await h.ctx.createWorkspaceFromCurrent('2');
    assert.ok(ws2 && ws2.id && ws2.id !== ws1.id, 'Session 2 must have its own distinct ID');

    // Switch back to "1" -> must load RSI, NOT MACD!
    const switched1 = await h.ctx.switchWorkspace(ws1.id);
    assert.strictEqual(switched1, true);
    assert.strictEqual(h.state.activeWorkspaceName, '1');
    assert.strictEqual(h.state.panes[0].indicators.length, 1);
    assert.strictEqual(h.state.panes[0].indicators[0].type, 'RSI', 'Session 1 must preserve RSI independently of Session 2');

    // Switch to "2" -> must load MACD!
    await h.ctx.switchWorkspace(ws2.id);
    assert.strictEqual(h.state.activeWorkspaceName, '2');
    assert.strictEqual(h.state.panes[0].indicators[0].type, 'MACD', 'Session 2 must preserve MACD');

    // Switch to Default Pro Workspace -> must still have GAUSSIAN!
    await h.ctx.switchWorkspace(1);
    assert.strictEqual(h.state.panes[0].indicators[0].type, 'GAUSSIAN', 'Default workspace must remain untouched');
    console.log('✔ Test 1: Creating Session 1 & Session 2 preserves independent indicators');
  }

  // 2. Manual Save updates in-memory workspacesList immediately & Revert restores saved snapshot
  {
    const h = createHarness();
    const list = await (await h.ctx.apiFetch('/api/workspaces')).json();
    h.state.workspacesList = list;
    await h.ctx.applyWorkspace(list[0]);

    // Create session 1 with EMA
    h.state.panes[0].indicators = [{ id: 'ema_1', type: 'EMA', overlay: true, enabled: true, params: { length: 20 } }];
    const ws1 = await h.ctx.createWorkspaceFromCurrent('1');

    // Explicitly save SUPERTREND into session 1
    h.state.panes[0].indicators = [{ id: 'st_1', type: 'SUPERTREND', overlay: true, enabled: true, params: { factor: 3 } }];
    const savedOk = await h.ctx.saveWorkspacePanesState({ force: true, immediate: true });
    assert.strictEqual(savedOk, true);
    assert.strictEqual(h.state.wsDirty, false);

    // Verify in-memory workspacesList was updated immediately
    const memWs1 = h.state.workspacesList.find(w => w.id === ws1.id);
    assert.strictEqual(memWs1.panes[0].indicators[0].type, 'SUPERTREND', 'In-memory workspacesList must stay fresh after save');

    // Experiment with CCI without saving, then Revert!
    h.state.panes[0].indicators = [{ id: 'cci_exp', type: 'CCI', overlay: false, enabled: true, params: { period: 20 } }];
    h.ctx.saveWorkspacePanesState();
    assert.strictEqual(h.state.wsDirty, true);

    await h.ctx.revertActiveWorkspace();
    assert.strictEqual(h.state.wsDirty, false);
    assert.strictEqual(h.state.panes[0].indicators[0].type, 'SUPERTREND', 'Revert must restore last saved state');
    console.log('✔ Test 2: Immediate save updates in-memory list & Revert discards experiment');
  }

  // 3. Auto-Save ON persists after debounce, and switching cancels pending debounce so no cross-overwrite happens
  {
    const h = createHarness();
    const list = await (await h.ctx.apiFetch('/api/workspaces')).json();
    h.state.workspacesList = list;
    await h.ctx.applyWorkspace(list[0]);

    h.state.panes[0].indicators = [{ id: 'ema_1', type: 'EMA', overlay: true, enabled: true, params: { length: 20 } }];
    const ws1 = await h.ctx.createWorkspaceFromCurrent('Alpha');
    h.state.panes[0].indicators = [{ id: 'bb_2', type: 'BB', overlay: true, enabled: true, params: { period: 20 } }];
    const ws2 = await h.ctx.createWorkspaceFromCurrent('Beta');

    // Turn Auto-Save ON while on Beta
    h.state.wsAutoSave = true;
    h.state.panes[0].indicators = [{ id: 'atr_exp', type: 'ATR', overlay: false, enabled: true, params: { period: 14 } }];
    // Start 300ms debounced save (do NOT await) then immediately switch to Alpha!
    h.ctx.saveWorkspacePanesState();
    await h.ctx.switchWorkspace(ws1.id);

    // Wait >350ms to verify cancelled timer did NOT overwrite Alpha!
    await new Promise(r => setTimeout(r, 360));
    assert.strictEqual(h.state.activeWorkspaceId, ws1.id);
    assert.strictEqual(h.state.panes[0].indicators[0].type, 'EMA', 'Pending save timer must be cancelled on switch');

    // Also verify when Auto-Save completes without switching, it persists cleanly
    h.state.panes[0].indicators = [{ id: 'vwap_1', type: 'VWAP', overlay: true, enabled: true, params: {} }];
    await h.ctx.saveWorkspacePanesState();
    const storedAfter = JSON.parse(h.mockLocalStorage.getItem('ocs.workspaces'));
    const storedAlpha = storedAfter.find(w => w.id === ws1.id);
    assert.strictEqual(storedAlpha.panes[0].indicators[0].type, 'VWAP', 'Auto-Save ON must persist after debounce');
    console.log('✔ Test 3: Pending debounce cancelled on switch & Auto-Save ON persists');
  }

  // 4. Duplicate workspace name is rejected cleanly & Static API enforces uniqueness
  {
    const h = createHarness();
    const list = await (await h.ctx.apiFetch('/api/workspaces')).json();
    h.state.workspacesList = list;
    await h.ctx.applyWorkspace(list[0]);

    const dupAttempt = await h.ctx.createWorkspaceFromCurrent('default pro workspace');
    assert.strictEqual(dupAttempt, null, 'Duplicate case-insensitive workspace name must be rejected');

    const badResp = await h.ctx.apiFetch('/api/workspaces', {
      method: 'POST',
      body: JSON.stringify({ name: 'Default Pro Workspace', panes: [] })
    });
    assert.strictEqual(badResp.ok, false, 'Static API must reject duplicate workspace name with 400');
    assert.strictEqual(badResp.status, 400);
    console.log('✔ Test 4: Duplicate workspace names rejected cleanly');
  }

  // 5. Same-symbol/TF workspace switch preserves zoom (resetView=false) & re-renders immediately
  {
    const h = createHarness();
    const list = await (await h.ctx.apiFetch('/api/workspaces')).json();
    h.state.workspacesList = list;
    await h.ctx.applyWorkspace(list[0]);
    h.loadPaneCalls.length = 0;

    h.state.panes[0].indicators = [{ id: 'rsi_1', type: 'RSI', overlay: false, enabled: true, params: {} }];
    const ws1 = await h.ctx.createWorkspaceFromCurrent('SameSym');
    const prevRenders = h.state.panes[0].rendered;
    await h.ctx.switchWorkspace(1);

    assert.ok(h.state.panes[0].rendered > prevRenders, 'Switching same-symbol workspace must re-render immediately');
    assert.strictEqual(h.loadPaneCalls[0].resetView, false, 'Same symbol+TF switch should preserve chart zoom/pan');
    assert.ok(ws1);
    console.log('✔ Test 5: Same-symbol/TF switch renders immediately without resetting zoom');
  }

  console.log('\nALL WORKSPACE / SESSION TESTS PASSED SUCCESSFULLY! 🎉');
}

runTests().catch(err => {
  console.error(err);
  process.exit(1);
});
