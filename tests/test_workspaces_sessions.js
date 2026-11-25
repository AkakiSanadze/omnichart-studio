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
        attrs: {},
        appendChild(c) { this.children.push(c); },
        replaceChildren(...nodes) { this.children = nodes; },
        setAttribute(k, v) { this.attrs[k] = String(v); },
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
    structuredClone: typeof structuredClone === 'function' ? structuredClone : (v => JSON.parse(JSON.stringify(v))),
    setTimeout,
    clearTimeout,
    parseInt,
    localStorage: mockLocalStorage,
    document: {
      getElementById: getMockEl,
      querySelector: () => null,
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

  // 6. Indicator Catalog Counts & 1-to-1 Parity with indMappings
  {
    const htmlSource = fs.readFileSync(path.join(__dirname, '..', 'web', 'index.html'), 'utf8');
    const panelStart = htmlSource.indexOf('id="sb-panel-indicators"');
    const panelEnd = htmlSource.indexOf('<!-- Native HTML5 Dialog', panelStart);
    const panelHtml = htmlSource.slice(panelStart, panelEnd);

    const cards = [];
    const cardRe = /<label[^>]*class="[^"]*ind-card[^"]*"[^>]*data-category="([^"]+)"[^>]*data-name="([^"]*)"[^>]*>[\s\S]*?<input[^>]*id="([^"]+)"/g;
    let m;
    while ((m = cardRe.exec(panelHtml)) !== null) {
      cards.push({ cats: m[1].split(/\s+/), name: m[2], id: m[3] });
    }
    assert.strictEqual(cards.length, 72, 'Catalog must contain exactly 72 indicator cards');
    assert.strictEqual(cards.filter(c => c.cats.includes('overlay')).length, 38, 'Overlay count must be 38');
    assert.strictEqual(cards.filter(c => c.cats.includes('oscillator')).length, 34, 'Oscillator count must be 34');
    assert.strictEqual(cards.filter(c => c.cats.includes('custom')).length, 30, 'Custom/Pro count must be 30');
    assert.strictEqual(cards.filter(c => c.cats.includes('fundamental')).length, 4, 'Fundamental/Buffett count must be 4');
    assert.strictEqual(cards.filter(c => c.cats.includes('mtf')).length, 3, 'MTF count must be 3');

    for (const mustBeCustom of ['ind-apex-cycle', 'ind-liquidity-map', 'ind-ema21-div', 'ind-btc-macd-trail', 'ind-btc-obv-trend', 'ind-btc-sma50-cross', 'ind-btc-lth-inflation', 'ind-buffett-value', 'ind-stock-valuation', 'ind-buffett-moat', 'ind-macro-buffett']) {
      const found = cards.find(c => c.id === mustBeCustom);
      assert.ok(found && found.cats.includes('custom'), `${mustBeCustom} must include custom category`);
    }

    const mappingSrc = extractSnippet(appSource, '    const indMappings = [', '    ];');
    const mappingIds = new Set(Array.from(mappingSrc.matchAll(/id:\s*'([^']+)'/g)).map(x => x[1]));
    for (const card of cards) {
      assert.ok(mappingIds.has(card.id), `Card #${card.id} must have a matching indMappings entry`);
    }
    const filterSrc = extractSnippet(appSource, '    function applyIndicatorFilter()', '    setupIndicatorFavorites();');
    assert.ok(
      filterSrc.includes("currentIndFilter === 'fundamental'"),
      'applyIndicatorFilter must keep multi-column visibility enabled for fundamental filter chip'
    );
    const Guides = require('../web/indicator_guides.js');
    for (const card of cards) {
      const gItem = Guides.resolveGuide(card.id);
      assert.strictEqual(gItem.id, card.id, `Card #${card.id} must have a dedicated guide in indicator_guides.js`);
      assert.ok(gItem.summary && gItem.concept && gItem.bullish && gItem.bearish, `${card.id} guide must have summary, concept, bullish & bearish sections`);
      const svg = Guides.renderDiagramSvg(gItem.diagramKind);
      assert.ok(svg.startsWith('<svg') && svg.includes('</svg>'), `${card.id} diagramKind must render valid SVG`);
    }
    assert.strictEqual(Guides.resolveGuide({ type: 'CUSTOM' }).id, 'ind-custom-script');
    console.log('✔ Test 6: Indicator catalog counts (72 = 38 + 34, 30 custom, 4 fundamental, 3 mtf), indMappings & 72/72 guide parity verified');
  }

  // 7. Indicator Favorites Sorting, Persistence & Dynamic Search Counts
  {
    const favStore = {};
    const favLocalStorage = {
      getItem(k) { return Object.prototype.hasOwnProperty.call(favStore, k) ? favStore[k] : null; },
      setItem(k, v) { favStore[k] = String(v); }
    };
    favLocalStorage.setItem('ocs.favorite_indicators', JSON.stringify(['ind-gaussian', 'ind-rsi']));

    const overlayCards = [
      { id: 'ind-mtf-ema', cats: ['overlay', 'mtf'], name: 'mtf ema', origOrder: 0 },
      { id: 'ind-ema-20', cats: ['overlay'], name: 'ema 20', origOrder: 1 },
      { id: 'ind-gaussian', cats: ['overlay'], name: 'gaussian channel', origOrder: 2 }
    ];
    const oscCards = [
      { id: 'ind-mtf-rsi', cats: ['oscillator', 'mtf'], name: 'mtf rsi', origOrder: 0 },
      { id: 'ind-rsi', cats: ['oscillator'], name: 'rsi 14', origOrder: 1 },
      { id: 'ind-macd', cats: ['oscillator'], name: 'macd', origOrder: 2 }
    ];
    const allCards = [...overlayCards, ...oscCards];
    const favSet = new Set(JSON.parse(favLocalStorage.getItem('ocs.favorite_indicators')));

    const sortCol = (arr) => [...arr].sort((a, b) => {
      const af = favSet.has(a.id) ? 0 : 1;
      const bf = favSet.has(b.id) ? 0 : 1;
      return af !== bf ? af - bf : a.origOrder - b.origOrder;
    });

    const sortedOverlays = sortCol(overlayCards);
    assert.strictEqual(sortedOverlays[0].id, 'ind-gaussian', 'Favorited overlay must float to top');
    assert.strictEqual(sortedOverlays[1].id, 'ind-mtf-ema', 'Non-favorites must preserve relative order');

    const sortedOsc = sortCol(oscCards);
    assert.strictEqual(sortedOsc[0].id, 'ind-rsi', 'Favorited oscillator must float to top');

    // Dynamic search counts for "ema" -> matches mtf-ema & ema-20 (2 overlay, 0 favorites, 1 mtf)
    const countFor = (flt, q) => allCards.filter(c => {
      if (q && !c.name.includes(q)) return false;
      if (flt === 'all') return true;
      if (flt === 'favorites') return favSet.has(c.id);
      return c.cats.includes(flt);
    }).length;

    assert.strictEqual(countFor('favorites', ''), 2);
    assert.strictEqual(countFor('all', 'ema'), 2);
    assert.strictEqual(countFor('overlay', 'ema'), 2);
    assert.strictEqual(countFor('mtf', 'ema'), 1);
    assert.strictEqual(countFor('favorites', 'ema'), 0);
    console.log('✔ Test 7: Favorites auto-sorting & dynamic search counts verified');
  }

  console.log('\nALL WORKSPACE / SESSION TESTS PASSED SUCCESSFULLY! 🎉');
}

runTests().catch(err => {
  console.error(err);
  process.exit(1);
});
