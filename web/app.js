/**
 * OmniChart Studio - Main Application Controller
 * Manages Multi-Chart Workspace, Live WebSocket Streams, Indicators,
 * Vector Drawings, Bar Replay, Script Studio & Paper Trading Terminal.
 * 100% Vanilla JS (Zero external libraries).
 */

(function () {
  'use strict';

  // --- Storage helpers ---
  // Migrate legacy un-namespaced storage keys once on boot while keeping Cloud Sync compatible.
  (function migrateLegacyStorageKeys() {
    const keyMap = {
      omnichart_theme: 'ocs.theme',
      ocs_dock_height: 'ocs.dock_height',
      ocs_sidebar_width: 'ocs.sidebar_width'
    };
    for (const [oldKey, newKey] of Object.entries(keyMap)) {
      try {
        const legacyVal = localStorage.getItem(oldKey);
        if (legacyVal !== null) {
          if (localStorage.getItem(newKey) === null) {
            localStorage.setItem(newKey, legacyVal);
          }
          localStorage.removeItem(oldKey);
        }
      } catch (_) {}
    }
  })();

  // A single corrupt or truncated localStorage value used to abort init
  // (empty watchlist, no scripts). Writes can also throw when the quota is full.
  window.safeGetJSON = function (key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (raw === null || raw === '') return fallback;
      const parsed = JSON.parse(raw);
      return (parsed === null || parsed === undefined) ? fallback : parsed;
    } catch (e) {
      console.warn(`[storage] "${key}" is corrupt — using fallback`, e && e.name);
      return fallback;
    }
  };

  window.safeSetItem = function (key, value) {
    try {
      localStorage.setItem(key, value);
      return true;
    } catch (e) {
      console.warn(`[storage] write failed for "${key}"`, e && e.name);
      return false;
    }
  };

  window.safeSetJSON = function (key, value) {
    try {
      return window.safeSetItem(key, JSON.stringify(value));
    } catch (e) {
      console.warn(`[storage] JSON serialize failed for "${key}"`, e && e.name);
      return false;
    }
  };

  function _intervalToSec(tf) {
    if (typeof IndicatorsEngine !== 'undefined' && typeof IndicatorsEngine.getTfSeconds === 'function') {
      return IndicatorsEngine.getTfSeconds(tf);
    }
    const s = String(tf || '').trim();
    const m = s.match(/^(\d+)([mMhHdDwWyY])$/);
    if (!m) return 14400;
    const n = parseInt(m[1], 10);
    const u = m[2];
    if (u === 'M') return n * 2592000;
    if (u === 'm') return n * 60;
    if (u === 'h' || u === 'H') return n * 3600;
    if (u === 'd' || u === 'D') return n * 86400;
    if (u === 'w' || u === 'W') return n * 604800;
    if (u === 'y' || u === 'Y') return n * 31536000;
    return 14400;
  }

  function normalizeTimeframe(tf) {
    const raw = String(tf || '1h').trim();
    if (!raw) return '1h';
    const lower = raw.toLowerCase();
    if (raw === '1M' || lower === '1mo' || lower === '1month') return '1M';
    if (raw === '3M' || lower === '3mo' || lower === '3month') return '3M';
    if (raw === '6M' || lower === '6mo' || lower === '6month') return '6M';
    if (lower === '1d') return '1D';
    if (lower === '3d') return '3D';
    if (lower === '5d') return '5D';
    if (lower === '1w') return '1W';
    if (lower === '2w') return '2W';
    if (lower === '1y' || lower === '1yr') return '1Y';
    return lower;
  }

  const DEFAULT_PINNED_TFS = ['1m', '15m', '1h', '4h', '1D', '1W', '3M'];

  function getInitialPinnedTfs() {
    const saved = safeGetJSON('ocs.pinned_tfs', null);
    if (!Array.isArray(saved) || saved.length === 0) return [...DEFAULT_PINNED_TFS];
    return saved;
  }

  // --- Global App State ---
  const state = {
    layout: '1x1', // '1x1' | '1x2' | '2x1' | '2x2'
    activeSlotIndex: 0,
    symbolSearchMode: null,
    syncCrosshair: true,
    syncSymbol: false,
    syncTimeframe: false,
    panes: [], // Array of ChartPane instances
    paneConfigs: [
      {
        symbol: 'BTCUSDT',
        interval: '1W',
        chartType: 'candles',
        showVolume: true,
        showVpvr: false,
        showOrderbookWalls: false,
        indicators: [
          { id: 'gaussian_1', mappingId: 'ind-gaussian', type: 'GAUSSIAN', overlay: true, enabled: true, params: { period: 144, poles: 4, mult: 1.414 } },
          { id: 'macd_1', mappingId: 'ind-macd', type: 'MACD', overlay: false, enabled: true, params: { fast: 12, slow: 26, signal: 9 } },
          { id: 'stoch_rsi_1', mappingId: 'ind-stoch-rsi', type: 'STOCH_RSI', overlay: false, enabled: true, params: { rsiPeriod: 14, stochPeriod: 14, kSmooth: 3, dSmooth: 3 } }
        ]
      },
      { symbol: 'ETHUSDT', interval: '4h', chartType: 'candles' },
      { symbol: 'SOLUSDT', interval: '15m', chartType: 'candles' },
      { symbol: 'BTCUSDT', interval: '1d', chartType: 'heikin' }
    ],
    watchlist: [],
    binanceTickers: [],
    pinnedTfs: getInitialPinnedTfs(),
    activeWorkspaceId: null,
    activeWorkspaceName: 'Default Pro Workspace',
    workspacesList: [],
    wsAutoSave: localStorage.getItem('ocs.ws_autosave') === 'true',
    wsDirty: false,
    _isApplyingWorkspace: false,
    _savedWorkspaceFingerprint: null,
    obMode: 'split', // 'split' | 'bids' | 'asks' | 'walls'
    obVenue: 'spot', // 'spot' | 'futures' | 'all'
    obTickSize: 'auto',
    obTickSymbol: null,
    openTrades: [],
    pendingTrades: [],
    alerts: [],
    customScripts: [],
    activeWebSockets: {},
    replayTimer: null,
    replaySpeed: 1000, // ms per bar
    currentTheme: localStorage.getItem('ocs.theme') || 'dark'
  };

  // --- Sound Effects using Web Audio API (Lazy initialization to prevent browser autoplay warnings) ---
  let _audioCtx = null;
  function getAudioContext() {
    if (!_audioCtx) {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (AudioContextClass) {
        _audioCtx = new AudioContextClass();
      }
    }
    if (_audioCtx && _audioCtx.state === 'suspended') {
      _audioCtx.resume().catch(() => {});
    }
    return _audioCtx;
  }

  function playAudioPing(type = 'alert') {
    const ctx = getAudioContext();
    if (!ctx) return;
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);

      if (type === 'alert') {
        osc.frequency.setValueAtTime(880, ctx.currentTime); // A5
        osc.frequency.exponentialRampToValueAtTime(1320, ctx.currentTime + 0.18);
        gain.gain.setValueAtTime(0.2, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.25);
        osc.start();
        osc.stop(ctx.currentTime + 0.25);
      } else if (type === 'order') {
        osc.frequency.setValueAtTime(523.25, ctx.currentTime); // C5
        osc.frequency.exponentialRampToValueAtTime(783.99, ctx.currentTime + 0.15); // G5
        gain.gain.setValueAtTime(0.18, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.2);
        osc.start();
        osc.stop(ctx.currentTime + 0.2);
      }
    } catch (e) {
      // Audio not permitted without interaction
    }
  }

  // Global HTML escaping utility to prevent Stored & Reflected XSS
  function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function sanitizeHexColor(val, fallback = '#3b82f6') {
    const s = String(val || '').trim();
    if (/^#[0-9a-fA-F]{6}$/.test(s) || /^#[0-9a-fA-F]{3}$/.test(s)) return s;
    return fallback;
  }

  // --- Object Tree helpers (test-extracted) ---
  const DRAWING_TYPE_NAMES = {
    trendline: 'Trend Line', ray: 'Ray', horizontal: 'Horizontal Line', vertical: 'Vertical Line',
    channel: 'Parallel Channel', fib: 'Fib Retracement', fibext: 'Fib Extension',
    avwap: 'Anchored VWAP', rect: 'Rectangle', long: 'Long Position', short: 'Short Position',
    ruler: 'Measure Ruler', brush: 'Brush', text: 'Text',
    extline: 'Extended Line', hray: 'Horizontal Ray', crossline: 'Crossline'
  };

  function drawingDisplayName(d) {
    const custom = String((d && (d.label || d.text)) || '').trim();
    if (custom) return custom;
    const t = (d && (d.toolType || d.type)) || '';
    return DRAWING_TYPE_NAMES[t] || t || 'Drawing';
  }

  function buildDrawingTreeModel(drawings, symbol) {
    const list = Array.isArray(drawings) ? drawings : [];
    const symUp = String(symbol || '').toUpperCase();
    return list
      .filter(d => d && (!d.symbol || !symUp || String(d.symbol).toUpperCase() === symUp))
      .map(d => ({
        id: d.id,
        name: drawingDisplayName(d),
        type: d.toolType || d.type || '',
        color: (d.style && d.style.color) || d.color || '#3b82f6',
        hidden: !!(d.hidden ?? (d.style && d.style.hidden)),
        locked: !!(d.locked || (d.style && d.style.locked))
      }));
  }

  // ბაჩ-სინქისთვის: ცოცხალი pane.drawings უნდა წაიკითხოს მაშინ, როცა 350ms-იანი timer რეალურად ირთვება,
  // სხვა შემთხვევაში ამ დროში წაშლილი ნახაზი ძველი (stale) array-დან ისევ ჩაიწერება საცავში.
  function resolveDrawingSyncList(pane, symbol, capturedDrawings) {
    const liveSym = String((pane && pane.options && pane.options.symbol) || 'BTCUSDT').toUpperCase();
    if (pane && liveSym === String(symbol || '').toUpperCase() && Array.isArray(pane.drawings)) return pane.drawings;
    return Array.isArray(capturedDrawings) ? capturedDrawings : [];
  }
  // --- /Object Tree helpers ---

  // --- App Version helpers (test-extracted) ---
  function parseAppVersionFromScripts(scripts) {
    const list = Array.isArray(scripts) ? scripts : [];
    for (const src of list) {
      const m = String(src || '').match(/app\.js\?v=([0-9A-Za-z._-]+)/);
      if (m) return 'v' + m[1];
    }
    return 'v?';
  }

  function applyAppVersionBadge(doc) {
    const scripts = doc && typeof doc.querySelectorAll === 'function'
      ? Array.from(doc.querySelectorAll('script[src]')).map(s => s.getAttribute('src') || s.src || '')
      : [];
    const ver = parseAppVersionFromScripts(scripts);
    ['app-version-badge', 'drawer-app-version'].forEach(id => {
      const el = doc && typeof doc.getElementById === 'function' ? doc.getElementById(id) : null;
      if (el) el.textContent = ver;
    });
    return ver;
  }
  // --- /App Version helpers ---

  // --- Paper Trading helpers (test-extracted) ---
  function computePaperTradePnl(trade, curPrice) {
    const entry = parseFloat(trade && trade.entry_price) || 0;
    const sizeUsd = parseFloat(trade && trade.size_usd) || 0;
    const qty = parseFloat(trade && trade.qty) || (entry > 0 ? (sizeUsd || 1000) / entry : 0);
    const price = parseFloat(curPrice);
    const isLong = String((trade && trade.side) || 'LONG').toUpperCase() === 'LONG' || String((trade && trade.side) || '').toUpperCase() === 'BUY';
    if (!entry || !Number.isFinite(price)) return { pnl: 0, pnlPct: 0, isLong };
    const raw = isLong ? (price - entry) * qty : (entry - price) * qty;
    const pnl = Math.round(raw * 100) / 100;
    const pct = sizeUsd > 0 ? Math.round((pnl / sizeUsd) * 10000) / 100 : 0;
    return {
      pnl: Object.is(pnl, -0) ? 0 : pnl,
      pnlPct: Object.is(pct, -0) ? 0 : pct,
      isLong
    };
  }

  function formatPaperPnl(pnl) {
    const n = Math.round((parseFloat(pnl) || 0) * 100) / 100;
    const v = Object.is(n, -0) ? 0 : n;
    if (v === 0) return '$0.00';
    const [intPart, fracPart] = Math.abs(v).toFixed(2).split('.');
    const withSep = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return `${v > 0 ? '+' : '-'}$${withSep}.${fracPart}`;
  }
  // --- /Paper Trading helpers ---

  function renderDrawingTree() {
    const listEl = document.getElementById('sb-drawings-list');
    if (!listEl) return;
    const activePane = state.panes[state.activeSlotIndex];
    const sym = (activePane && activePane.options && activePane.options.symbol) || '';
    const model = buildDrawingTreeModel(activePane ? activePane.drawings : [], sym);
    const countEl = document.getElementById('sb-drawings-count');
    const badgeEl = document.getElementById('sb-badge-objects');
    const eyeAllBtn = document.getElementById('btn-drawings-toggle-all-vis');
    if (countEl) countEl.textContent = String(model.length);
    if (badgeEl) { badgeEl.textContent = String(model.length); badgeEl.classList.toggle('hidden', model.length === 0); }
    const anyVisible = model.some(m => !m.hidden);
    if (eyeAllBtn) {
      eyeAllBtn.classList.toggle('is-dim', model.length > 0 && !anyVisible);
      eyeAllBtn.title = anyVisible ? 'ყველას დამალვა' : 'ყველას გამოჩენა';
    }
    if (model.length === 0) {
      listEl.innerHTML = '<div class="sb-active-ind-empty">ნახაზები არ არის — აირჩიეთ ხელსაწყო მარცხენა პანელიდან</div>';
      return;
    }
    const eyeOnSvg = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>';
    const eyeOffSvg = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"/><path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"/><path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61"/><line x1="2" y1="2" x2="22" y2="22"/></svg>';
    const selectedId = activePane && activePane.selectedDrawing ? activePane.selectedDrawing.id : null;
    listEl.innerHTML = model.map(m => `
      <div class="sb-active-ind-item ${m.hidden ? 'is-hidden' : ''} ${m.id === selectedId ? 'is-selected' : ''}" data-drawing-id="${escapeHtml(m.id)}" style="margin-bottom:4px;">
        <div class="sb-active-ind-left" title="${escapeHtml(m.name)}">
          <span class="sb-active-ind-dot" style="background:${escapeHtml(sanitizeHexColor(m.color))}"></span>
          <span class="sb-active-ind-name">${escapeHtml(m.name)}</span>
          <span class="sb-active-ind-tag">${escapeHtml(m.type)}</span>
        </div>
        <div class="sb-active-ind-btns">
          <button type="button" class="sb-ind-btn" data-drawing-action="vis" title="${m.hidden ? 'გამოჩენა' : 'დამალვა'}">${m.hidden ? eyeOffSvg : eyeOnSvg}</button>
          <button type="button" class="sb-ind-btn" data-drawing-action="lock" title="${m.locked ? 'განბლოკვა' : 'დაბლოკვა'}">${m.locked ? '🔒' : '🔓'}</button>
          <button type="button" class="sb-ind-btn sb-ind-btn-del" data-drawing-action="delete" title="წაშლა">✕</button>
        </div>
      </div>
    `).join('');
  }

  function getSharedSyncToken() {
    let sessTok = '';
    try { sessTok = sessionStorage.getItem('ocs.sync_token') || ''; } catch (_) {}
    return (sessTok || localStorage.getItem('ocs.sync_token') || '').trim();
  }

  function parseDatasetStorageKey(key) {
    if (!key || typeof key !== 'string') return null;
    const m = key.match(/^ocs\.dataset\.(.+)\.([0-9]+[mMhHdDwWyY])$/);
    if (!m) return null;
    return { symbol: m[1], interval: m[2] };
  }

  function findDatasetKeyForSymbol(sym, interval = '') {
    const up = String(sym || '').toUpperCase().trim();
    if (!up) return null;
    if (interval) {
      const exact = `ocs.dataset.${up}.${interval}`;
      if (localStorage.getItem(exact) !== null) return exact;
    }
    const legacy = `ocs.dataset.${up}`;
    if (localStorage.getItem(legacy) !== null) return legacy;
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      const parsed = parseDatasetStorageKey(k);
      if (parsed && parsed.symbol.toUpperCase() === up) return k;
    }
    return null;
  }

  function formatAssetPrice(val) {
    if (val === null || val === undefined || isNaN(val)) return '--';
    const num = Number(val);
    const abs = Math.abs(num);
    let dec = 2;
    if (abs === 0) dec = 2;
    else if (abs >= 100) dec = 2;
    else if (abs >= 1) dec = 4;
    else if (abs >= 0.01) dec = 4;
    else if (abs >= 0.0001) dec = 6;
    else dec = 8;
    return num.toFixed(dec);
  }

  function cryptoToYahooSymbol(sym) {
    if (!sym) return 'BTC-USD';
    const s = sym.toUpperCase().trim();
    if (s.endsWith('USDT')) return `${s.slice(0, -4)}-USD`;
    if (s.endsWith('USDC')) return `${s.slice(0, -4)}-USD`;
    if (s.endsWith('BUSD')) return `${s.slice(0, -4)}-USD`;
    if (s.endsWith('FDUSD')) return `${s.slice(0, -5)}-USD`;
    if (s.endsWith('BTC') && s !== 'BTC') return `${s.slice(0, -3)}-BTC`;
    return `${s}-USD`;
  }

  // --- Multi-venue crypto providers: Bybit spot + Binance USDⓈ-M futures ---
  // Binance spot does not list every token (e.g. VVVUSDT). Without these
  // fallbacks /api/klines returned 502 and the header badge flipped to "Delayed".
  const BYBIT_INTERVAL_MAP = {
    '1m': '1', '3m': '3', '5m': '5', '15m': '15', '30m': '30',
    '1h': '60', '2h': '120', '4h': '240', '6h': '360', '12h': '720',
    '1d': 'D', '1D': 'D', '3d': 'D', '3D': 'D', '5d': 'D', '5D': 'D',
    '1w': 'W', '1W': 'W', '2w': 'W', '2W': 'W',
    '1M': 'M', '3M': 'M', '6M': 'M', '1y': 'M', '1Y': 'M'
  };
  const FUTURES_INTERVAL_MAP = {
    '1m': '1m', '3m': '3m', '5m': '5m', '15m': '15m', '30m': '30m',
    '1h': '1h', '2h': '2h', '4h': '4h', '6h': '6h', '12h': '12h',
    '1d': '1d', '1D': '1d', '3d': '3d', '3D': '3d', '5d': '1d', '5D': '1d',
    '1w': '1w', '1W': '1w', '2w': '1w', '2W': '1w',
    '1M': '1M', '3M': '1M', '6M': '1M', '1y': '1M', '1Y': '1M'
  };
  const AGGREGATABLE_SOURCES = ['BINANCE', 'BINANCE_FUTURES', 'BYBIT'];
  const LIVE_STREAM_SOURCES = ['BINANCE', 'BINANCE_FUTURES', 'BYBIT', 'GECKOTERMINAL', 'COINGECKO'];

  // --- Toast Notifications ---
  function showToast(message, type = 'info', duration = 3000) {
    const container = document.getElementById('toast-container');
    if (!container) return;
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    toast.textContent = message;
    container.appendChild(toast);
    setTimeout(() => {
      toast.style.opacity = '0';
      setTimeout(() => toast.remove(), 250);
    }, duration);
  }

  // --- Promise-based In-App Dialogs (replaces blocking window.confirm / window.prompt) ---
  let _ocsDialogPending = null;
  function _ocsDialog({ title = 'დადასტურება', message = '', defaultValue = null, okText = 'OK', cancelText = 'გაუქმება' }) {
    return new Promise(resolve => {
      const dlg = document.getElementById('dialog-ocs-prompt');
      if (!dlg) {
        resolve(defaultValue === null ? confirm(message || title) : prompt(title, defaultValue));
        return;
      }
      if (_ocsDialogPending) _ocsDialogPending(null);
      const titleEl = document.getElementById('ocs-prompt-title');
      const msgEl = document.getElementById('ocs-prompt-message');
      const input = document.getElementById('ocs-prompt-input');
      const okBtn = document.getElementById('ocs-prompt-ok');
      const cancelBtn = document.getElementById('ocs-prompt-cancel');
      const hasInput = defaultValue !== null;
      if (titleEl) titleEl.textContent = title;
      if (msgEl) { msgEl.textContent = message || ''; msgEl.style.display = message ? '' : 'none'; }
      if (input) { input.style.display = hasInput ? '' : 'none'; input.value = hasInput ? String(defaultValue) : ''; }
      if (okBtn) okBtn.textContent = okText;
      if (cancelBtn) cancelBtn.textContent = cancelText;

      let settled = false;
      const finish = (val) => {
        if (settled) return;
        settled = true;
        _ocsDialogPending = null;
        if (dlg.open) dlg.close();
        resolve(val);
      };
      _ocsDialogPending = finish;
      if (okBtn) okBtn.onclick = () => finish(hasInput ? input.value : true);
      if (cancelBtn) cancelBtn.onclick = () => finish(null);
      dlg.oncancel = (e) => { e.preventDefault(); finish(null); };
      if (input) input.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); if (okBtn) okBtn.click(); } };
      if (!dlg.open) dlg.showModal();
      if (hasInput && input) { input.focus(); input.select(); }
    });
  }
  function ocsConfirm(message, okText = 'კი') {
    return _ocsDialog({ title: 'დადასტურება', message, defaultValue: null, okText, cancelText: 'გაუქმება' }).then(v => v === true);
  }
  function ocsPrompt(title, defaultValue = '') {
    return _ocsDialog({ title, message: '', defaultValue: String(defaultValue ?? ''), okText: 'OK', cancelText: 'გაუქმება' }).then(v => (v === null ? null : String(v)));
  }
  window.ocsConfirm = ocsConfirm;
  window.ocsPrompt = ocsPrompt;

  // --- Static Mode & Central API Adapter ---
  let STATIC_MODE = false;
  const _nativeFetch = window.fetch ? window.fetch.bind(window) : (typeof fetch !== 'undefined' ? fetch : null);
  window._nativeFetch = _nativeFetch;

  const DEFAULT_STATIC_WORKSPACES = [{
    id: 1,
    name: "Default Pro Workspace",
    isActive: true,
    layout: "1x1",
    syncCrosshair: true,
    syncSymbol: false,
    syncTimeframe: false,
    theme: {
      bgCanvas: "#0b0e14",
      gridColor: "#171c26",
      bullCandle: "#10b981",
      bearCandle: "#ef4444",
      bullWick: "#10b981",
      bearWick: "#ef4444",
      crosshair: "#64748b",
      textColor: "#94a3b8",
      vpvrBull: "rgba(16, 185, 129, 0.28)",
      vpvrBear: "rgba(239, 68, 68, 0.28)",
      pocColor: "#f7931a"
    },
    panes: [
      {
        paneIndex: 0,
        symbol: "BTCUSDT",
        interval: "1W",
        chartType: "candles",
        scaleMode: "normal",
        showVolume: true,
        showVpvr: false,
        showOrderbookWalls: false,
        showTradeLines: true,
        indicators: [
          { id: "gaussian_1", mappingId: "ind-gaussian", type: "GAUSSIAN", overlay: true, enabled: true, params: { period: 144, poles: 4, mult: 1.414 } },
          { id: "macd_1", mappingId: "ind-macd", type: "MACD", overlay: false, enabled: true, params: { fast: 12, slow: 26, signal: 9 } },
          { id: "stoch_rsi_1", mappingId: "ind-stoch-rsi", type: "STOCH_RSI", overlay: false, enabled: true, params: { rsiPeriod: 14, stochPeriod: 14, kSmooth: 3, dSmooth: 3 } }
        ]
      },
      {
        paneIndex: 1,
        symbol: "ETHUSDT",
        interval: "4h",
        chartType: "candles",
        scaleMode: "normal",
        showVolume: true,
        showVpvr: true,
        showOrderbookWalls: false,
        showTradeLines: true,
        indicators: [
          { id: "ema_20", type: "EMA", overlay: true, enabled: true, params: { length: 20, color: "#3b82f6", width: 1.8 } },
          { id: "rsi_14", type: "RSI", overlay: false, enabled: true, params: { length: 14, color: "#10b981", overbought: 70, oversold: 30 } }
        ]
      },
      {
        paneIndex: 2,
        symbol: "SOLUSDT",
        interval: "15m",
        chartType: "candles",
        scaleMode: "normal",
        showVolume: true,
        showVpvr: false,
        showOrderbookWalls: false,
        showTradeLines: true,
        indicators: [
          { id: "bb_20", type: "BB", overlay: true, enabled: true, params: { length: 20, mult: 2.0, color: "#06b6d4" } }
        ]
      },
      {
        paneIndex: 3,
        symbol: "BTCUSDT",
        interval: "1d",
        chartType: "heikin",
        scaleMode: "log",
        showVolume: true,
        showVpvr: true,
        showOrderbookWalls: false,
        showTradeLines: true,
        indicators: [
          { id: "supertrend_1", type: "SUPERTREND", overlay: true, enabled: true, params: { atrPeriod: 10, factor: 3.0 } }
        ]
      }
    ],
    updatedAt: new Date().toISOString()
  }];

  const DEFAULT_STATIC_WATCHLIST = [
    { symbol: "BTCUSDT", display_name: "Bitcoin / USDT", category: "CRYPTO", source: "BINANCE", sort_order: 1 },
    { symbol: "VVVUSDT", display_name: "Venice Token / USDT", category: "CRYPTO", source: "BYBIT", sort_order: 2 },
    { symbol: "DIEMUSDT", display_name: "Diem / USD", category: "CRYPTO", source: "COINGECKO", sort_order: 3 },
    { symbol: "ETHUSDT", display_name: "Ethereum / USDT", category: "CRYPTO", source: "BINANCE", sort_order: 4 },
    { symbol: "SOLUSDT", display_name: "Solana / USDT", category: "CRYPTO", source: "BINANCE", sort_order: 5 },
    { symbol: "BNBUSDT", display_name: "BNB / USDT", category: "CRYPTO", source: "BINANCE", sort_order: 6 },
    { symbol: "XRPUSDT", display_name: "XRP / USDT", category: "CRYPTO", source: "BINANCE", sort_order: 7 },
    { symbol: "DOGEUSDT", display_name: "Dogecoin / USDT", category: "CRYPTO", source: "BINANCE", sort_order: 8 },
    { symbol: "ADAUSDT", display_name: "Cardano / USDT", category: "CRYPTO", source: "BINANCE", sort_order: 9 },
    { symbol: "AVAXUSDT", display_name: "Avalanche / USDT", category: "CRYPTO", source: "BINANCE", sort_order: 10 },
    { symbol: "LINKUSDT", display_name: "Chainlink / USDT", category: "CRYPTO", source: "BINANCE", sort_order: 11 },
    { symbol: "SUIUSDT", display_name: "Sui / USDT", category: "CRYPTO", source: "BINANCE", sort_order: 12 },
    { symbol: "ATOMUSDT", display_name: "Cosmos Hub / USDT", category: "CRYPTO", source: "BINANCE", sort_order: 13 },
    // Georgian Companies on London Stock Exchange (LSE)
    { symbol: "BGEO.L", display_name: "Bank of Georgia Group PLC", category: "STOCKS", source: "YAHOO", sort_order: 14 },
    { symbol: "TBCG.L", display_name: "TBC Bank Group PLC", category: "STOCKS", source: "YAHOO", sort_order: 15 },
    { symbol: "CGEO.L", display_name: "Georgia Capital PLC", category: "STOCKS", source: "YAHOO", sort_order: 16 },
    // US Major ETFs & Tech Titans
    { symbol: "SPY", display_name: "S&P 500 ETF", category: "STOCKS", source: "YAHOO", sort_order: 17 },
    { symbol: "QQQ", display_name: "Nasdaq 100 ETF", category: "STOCKS", source: "YAHOO", sort_order: 18 },
    { symbol: "NVDA", display_name: "NVIDIA Corp", category: "STOCKS", source: "YAHOO", sort_order: 19 },
    { symbol: "AAPL", display_name: "Apple Inc", category: "STOCKS", source: "YAHOO", sort_order: 20 },
    { symbol: "TSLA", display_name: "Tesla Inc", category: "STOCKS", source: "YAHOO", sort_order: 21 },
    { symbol: "MSFT", display_name: "Microsoft Corp", category: "STOCKS", source: "YAHOO", sort_order: 22 },
    // US Mega-Caps & Sector Leaders (20)
    { symbol: "AMZN", display_name: "Amazon.com Inc", category: "STOCKS", source: "YAHOO", sort_order: 23 },
    { symbol: "GOOGL", display_name: "Alphabet Inc", category: "STOCKS", source: "YAHOO", sort_order: 24 },
    { symbol: "META", display_name: "Meta Platforms Inc", category: "STOCKS", source: "YAHOO", sort_order: 25 },
    { symbol: "BRK-B", display_name: "Berkshire Hathaway Inc", category: "STOCKS", source: "YAHOO", sort_order: 26 },
    { symbol: "LLY", display_name: "Eli Lilly and Co", category: "STOCKS", source: "YAHOO", sort_order: 27 },
    { symbol: "AVGO", display_name: "Broadcom Inc", category: "STOCKS", source: "YAHOO", sort_order: 28 },
    { symbol: "JPM", display_name: "JPMorgan Chase & Co", category: "STOCKS", source: "YAHOO", sort_order: 29 },
    { symbol: "V", display_name: "Visa Inc", category: "STOCKS", source: "YAHOO", sort_order: 30 },
    { symbol: "WMT", display_name: "Walmart Inc", category: "STOCKS", source: "YAHOO", sort_order: 31 },
    { symbol: "MA", display_name: "Mastercard Inc", category: "STOCKS", source: "YAHOO", sort_order: 32 },
    { symbol: "XOM", display_name: "Exxon Mobil Corp", category: "STOCKS", source: "YAHOO", sort_order: 33 },
    { symbol: "UNH", display_name: "UnitedHealth Group", category: "STOCKS", source: "YAHOO", sort_order: 34 },
    { symbol: "COST", display_name: "Costco Wholesale", category: "STOCKS", source: "YAHOO", sort_order: 35 },
    { symbol: "HD", display_name: "Home Depot Inc", category: "STOCKS", source: "YAHOO", sort_order: 36 },
    { symbol: "PG", display_name: "Procter & Gamble Co", category: "STOCKS", source: "YAHOO", sort_order: 37 },
    { symbol: "NFLX", display_name: "Netflix Inc", category: "STOCKS", source: "YAHOO", sort_order: 38 },
    { symbol: "AMD", display_name: "Advanced Micro Devices", category: "STOCKS", source: "YAHOO", sort_order: 39 },
    { symbol: "ORCL", display_name: "Oracle Corp", category: "STOCKS", source: "YAHOO", sort_order: 40 },
    { symbol: "CRM", display_name: "Salesforce Inc", category: "STOCKS", source: "YAHOO", sort_order: 41 },
    { symbol: "PLTR", display_name: "Palantir Technologies", category: "STOCKS", source: "YAHOO", sort_order: 42 },
    // Chinese Giants (6)
    { symbol: "BABA", display_name: "Alibaba Group", category: "STOCKS", source: "YAHOO", sort_order: 43 },
    { symbol: "PDD", display_name: "PDD Holdings (Temu)", category: "STOCKS", source: "YAHOO", sort_order: 44 },
    { symbol: "BIDU", display_name: "Baidu Inc", category: "STOCKS", source: "YAHOO", sort_order: 45 },
    { symbol: "JD", display_name: "JD.com Inc", category: "STOCKS", source: "YAHOO", sort_order: 46 },
    { symbol: "TCEHY", display_name: "Tencent Holdings", category: "STOCKS", source: "YAHOO", sort_order: 47 },
    { symbol: "BYDDY", display_name: "BYD Company", category: "STOCKS", source: "YAHOO", sort_order: 48 },
    // Global Tech & Industry Titans (9)
    { symbol: "TSM", display_name: "TSMC (Taiwan Semi)", category: "STOCKS", source: "YAHOO", sort_order: 49 },
    { symbol: "ASML", display_name: "ASML Holding", category: "STOCKS", source: "YAHOO", sort_order: 50 },
    { symbol: "ARM", display_name: "Arm Holdings", category: "STOCKS", source: "YAHOO", sort_order: 51 },
    { symbol: "SAP", display_name: "SAP SE", category: "STOCKS", source: "YAHOO", sort_order: 52 },
    { symbol: "NVO", display_name: "Novo Nordisk", category: "STOCKS", source: "YAHOO", sort_order: 53 },
    { symbol: "SONY", display_name: "Sony Group Corp", category: "STOCKS", source: "YAHOO", sort_order: 54 },
    { symbol: "TM", display_name: "Toyota Motor Corp", category: "STOCKS", source: "YAHOO", sort_order: 55 },
    { symbol: "SHEL", display_name: "Shell PLC", category: "STOCKS", source: "YAHOO", sort_order: 56 },
    { symbol: "AZN", display_name: "AstraZeneca PLC", category: "STOCKS", source: "YAHOO", sort_order: 57 },
    // US AI Hardware, Semiconductors & Cooling (9)
    { symbol: "SMCI", display_name: "Super Micro Computer", category: "STOCKS", source: "YAHOO", sort_order: 58 },
    { symbol: "MRVL", display_name: "Marvell Technology", category: "STOCKS", source: "YAHOO", sort_order: 59 },
    { symbol: "QCOM", display_name: "Qualcomm Inc", category: "STOCKS", source: "YAHOO", sort_order: 60 },
    { symbol: "INTC", display_name: "Intel Corp", category: "STOCKS", source: "YAHOO", sort_order: 61 },
    { symbol: "MU", display_name: "Micron Technology", category: "STOCKS", source: "YAHOO", sort_order: 62 },
    { symbol: "VRT", display_name: "Vertiv Holdings", category: "STOCKS", source: "YAHOO", sort_order: 63 },
    { symbol: "ANET", display_name: "Arista Networks", category: "STOCKS", source: "YAHOO", sort_order: 64 },
    { symbol: "DELL", display_name: "Dell Technologies", category: "STOCKS", source: "YAHOO", sort_order: 65 },
    { symbol: "HPE", display_name: "Hewlett Packard Enterprise", category: "STOCKS", source: "YAHOO", sort_order: 66 },
    // US AI Software, Agents, Cloud, Security & Robotics (12)
    { symbol: "SNOW", display_name: "Snowflake Inc", category: "STOCKS", source: "YAHOO", sort_order: 67 },
    { symbol: "MDB", display_name: "MongoDB Inc", category: "STOCKS", source: "YAHOO", sort_order: 68 },
    { symbol: "NOW", display_name: "ServiceNow Inc", category: "STOCKS", source: "YAHOO", sort_order: 69 },
    { symbol: "CRWD", display_name: "CrowdStrike Holdings", category: "STOCKS", source: "YAHOO", sort_order: 70 },
    { symbol: "PANW", display_name: "Palo Alto Networks", category: "STOCKS", source: "YAHOO", sort_order: 71 },
    { symbol: "AI", display_name: "C3.ai Inc", category: "STOCKS", source: "YAHOO", sort_order: 72 },
    { symbol: "PATH", display_name: "UiPath Inc", category: "STOCKS", source: "YAHOO", sort_order: 73 },
    { symbol: "SOUN", display_name: "SoundHound AI Inc", category: "STOCKS", source: "YAHOO", sort_order: 74 },
    { symbol: "BBAI", display_name: "BigBear.ai Holdings", category: "STOCKS", source: "YAHOO", sort_order: 75 },
    { symbol: "SYM", display_name: "Symbotic Inc", category: "STOCKS", source: "YAHOO", sort_order: 76 },
    { symbol: "ESTC", display_name: "Elastic N.V.", category: "STOCKS", source: "YAHOO", sort_order: 77 },
    { symbol: "APP", display_name: "AppLovin Corp", category: "STOCKS", source: "YAHOO", sort_order: 78 },
    // Chinese AI, Autonomous Driving & Datacenters (9)
    { symbol: "BILI", display_name: "Bilibili Inc", category: "STOCKS", source: "YAHOO", sort_order: 79 },
    { symbol: "LI", display_name: "Li Auto Inc", category: "STOCKS", source: "YAHOO", sort_order: 80 },
    { symbol: "XPEV", display_name: "XPeng Inc", category: "STOCKS", source: "YAHOO", sort_order: 81 },
    { symbol: "GDS", display_name: "GDS Holdings Ltd", category: "STOCKS", source: "YAHOO", sort_order: 82 },
    { symbol: "VNET", display_name: "VNET Group Inc", category: "STOCKS", source: "YAHOO", sort_order: 83 },
    { symbol: "KC", display_name: "Kingsoft Cloud Holdings", category: "STOCKS", source: "YAHOO", sort_order: 84 },
    { symbol: "TME", display_name: "Tencent Music Entertainment", category: "STOCKS", source: "YAHOO", sort_order: 85 },
    { symbol: "WB", display_name: "Weibo Corp", category: "STOCKS", source: "YAHOO", sort_order: 86 },
    { symbol: "KWEB", display_name: "KraneShares China Internet / AI", category: "STOCKS", source: "YAHOO", sort_order: 87 },
    // Recent AI & Space Tech IPOs (2)
    { symbol: "SPCX", display_name: "Space Exploration Technologies (SpaceX)", category: "STOCKS", source: "YAHOO", sort_order: 146 },
    { symbol: "ANT", display_name: "Anthropic, PBC", category: "STOCKS", source: "YAHOO", sort_order: 147 },
    // Forex
    { symbol: "EURUSD=X", display_name: "EUR / USD", category: "FOREX", source: "YAHOO", sort_order: 88 },
    { symbol: "GBPUSD=X", display_name: "GBP / USD", category: "FOREX", source: "YAHOO", sort_order: 89 },
    { symbol: "USDJPY=X", display_name: "USD / JPY", category: "FOREX", source: "YAHOO", sort_order: 90 },
    // Georgian Lari (GEL) Forex Pairs — Official NBG 42 Currencies + Inverse USD
    { symbol: "USDGEL=X", display_name: "USD / GEL (US Dollar)", category: "FOREX", source: "YAHOO", sort_order: 91 },
    { symbol: "EURGEL=X", display_name: "EUR / GEL (Euro)", category: "FOREX", source: "YAHOO", sort_order: 92 },
    { symbol: "GBPGEL=X", display_name: "GBP / GEL (British Pound)", category: "FOREX", source: "YAHOO", sort_order: 93 },
    { symbol: "CHFGEL=X", display_name: "CHF / GEL (Swiss Franc)", category: "FOREX", source: "YAHOO", sort_order: 94 },
    { symbol: "TRYGEL=X", display_name: "TRY / GEL (Turkish Lira)", category: "FOREX", source: "YAHOO", sort_order: 95 },
    { symbol: "RUBGEL=X", display_name: "100 RUB / GEL (Russian Ruble)", category: "FOREX", source: "YAHOO", sort_order: 96 },
    { symbol: "AZNGEL=X", display_name: "AZN / GEL (Azerbaijani Manat)", category: "FOREX", source: "YAHOO", sort_order: 97 },
    { symbol: "AMDGEL=X", display_name: "1000 AMD / GEL (Armenian Dram)", category: "FOREX", source: "YAHOO", sort_order: 98 },
    { symbol: "UAHGEL=X", display_name: "10 UAH / GEL (Ukrainian Hryvnia)", category: "FOREX", source: "YAHOO", sort_order: 99 },
    { symbol: "CNYGEL=X", display_name: "10 CNY / GEL (Chinese Yuan)", category: "FOREX", source: "YAHOO", sort_order: 100 },
    { symbol: "JPYGEL=X", display_name: "100 JPY / GEL (Japanese Yen)", category: "FOREX", source: "YAHOO", sort_order: 101 },
    { symbol: "GELUSD=X", display_name: "GEL / USD (Georgian Lari)", category: "FOREX", source: "YAHOO", sort_order: 102 },
    { symbol: "CADGEL=X", display_name: "CAD / GEL (Canadian Dollar)", category: "FOREX", source: "YAHOO", sort_order: 103 },
    { symbol: "AUDGEL=X", display_name: "AUD / GEL (Australian Dollar)", category: "FOREX", source: "YAHOO", sort_order: 104 },
    { symbol: "NZDGEL=X", display_name: "NZD / GEL (New Zealand Dollar)", category: "FOREX", source: "YAHOO", sort_order: 105 },
    { symbol: "SGDGEL=X", display_name: "SGD / GEL (Singapore Dollar)", category: "FOREX", source: "YAHOO", sort_order: 106 },
    { symbol: "HKDGEL=X", display_name: "10 HKD / GEL (Hong Kong Dollar)", category: "FOREX", source: "YAHOO", sort_order: 107 },
    { symbol: "AEDGEL=X", display_name: "10 AED / GEL (UAE Dirham)", category: "FOREX", source: "YAHOO", sort_order: 108 },
    { symbol: "QARGEL=X", display_name: "10 QAR / GEL (Qatari Riyal)", category: "FOREX", source: "YAHOO", sort_order: 109 },
    { symbol: "KWDGEL=X", display_name: "KWD / GEL (Kuwaiti Dinar)", category: "FOREX", source: "YAHOO", sort_order: 110 },
    { symbol: "ILSGEL=X", display_name: "10 ILS / GEL (Israeli Shekel)", category: "FOREX", source: "YAHOO", sort_order: 111 },
    { symbol: "PLNGEL=X", display_name: "10 PLN / GEL (Polish Zloty)", category: "FOREX", source: "YAHOO", sort_order: 112 },
    { symbol: "NOKGEL=X", display_name: "10 NOK / GEL (Norwegian Krone)", category: "FOREX", source: "YAHOO", sort_order: 113 },
    { symbol: "SEKGEL=X", display_name: "10 SEK / GEL (Swedish Krona)", category: "FOREX", source: "YAHOO", sort_order: 114 },
    { symbol: "DKKGEL=X", display_name: "10 DKK / GEL (Danish Krone)", category: "FOREX", source: "YAHOO", sort_order: 115 },
    { symbol: "CZKGEL=X", display_name: "10 CZK / GEL (Czech Koruna)", category: "FOREX", source: "YAHOO", sort_order: 116 },
    { symbol: "HUFGEL=X", display_name: "100 HUF / GEL (Hungarian Forint)", category: "FOREX", source: "YAHOO", sort_order: 117 },
    { symbol: "RONGEL=X", display_name: "10 RON / GEL (Romanian Leu)", category: "FOREX", source: "YAHOO", sort_order: 118 },
    { symbol: "ISKGEL=X", display_name: "100 ISK / GEL (Icelandic Krona)", category: "FOREX", source: "YAHOO", sort_order: 119 },
    { symbol: "RSDGEL=X", display_name: "100 RSD / GEL (Serbian Dinar)", category: "FOREX", source: "YAHOO", sort_order: 120 },
    { symbol: "MDLGEL=X", display_name: "10 MDL / GEL (Moldovan Leu)", category: "FOREX", source: "YAHOO", sort_order: 121 },
    { symbol: "BYNGEL=X", display_name: "BYN / GEL (Belarusian Ruble)", category: "FOREX", source: "YAHOO", sort_order: 122 },
    { symbol: "KZTGEL=X", display_name: "100 KZT / GEL (Kazakhstani Tenge)", category: "FOREX", source: "YAHOO", sort_order: 123 },
    { symbol: "UZSGEL=X", display_name: "1000 UZS / GEL (Uzbekistani Som)", category: "FOREX", source: "YAHOO", sort_order: 124 },
    { symbol: "KGSGEL=X", display_name: "100 KGS / GEL (Kyrgyzstani Som)", category: "FOREX", source: "YAHOO", sort_order: 125 },
    { symbol: "TJSGEL=X", display_name: "10 TJS / GEL (Tajikistani Somoni)", category: "FOREX", source: "YAHOO", sort_order: 126 },
    { symbol: "TMTGEL=X", display_name: "10 TMT / GEL (Turkmenistani Manat)", category: "FOREX", source: "YAHOO", sort_order: 127 },
    { symbol: "INRGEL=X", display_name: "100 INR / GEL (Indian Rupee)", category: "FOREX", source: "YAHOO", sort_order: 128 },
    { symbol: "KRWGEL=X", display_name: "1000 KRW / GEL (South Korean Won)", category: "FOREX", source: "YAHOO", sort_order: 129 },
    { symbol: "BRLGEL=X", display_name: "BRL / GEL (Brazilian Real)", category: "FOREX", source: "YAHOO", sort_order: 130 },
    { symbol: "ZARGEL=X", display_name: "10 ZAR / GEL (South African Rand)", category: "FOREX", source: "YAHOO", sort_order: 131 },
    { symbol: "EGPGEL=X", display_name: "10 EGP / GEL (Egyptian Pound)", category: "FOREX", source: "YAHOO", sort_order: 132 },
    { symbol: "IRRGEL=X", display_name: "10000 IRR / GEL (Iranian Rial)", category: "FOREX", source: "YAHOO", sort_order: 133 },
    // Commodities
    { symbol: "GC=F", display_name: "Gold Futures", category: "COMMODITIES", source: "YAHOO", sort_order: 134 },
    { symbol: "SI=F", display_name: "Silver Futures", category: "COMMODITIES", source: "YAHOO", sort_order: 135 },
    { symbol: "CL=F", display_name: "Crude Oil WTI", category: "COMMODITIES", source: "YAHOO", sort_order: 136 },
    { symbol: "BZ=F", display_name: "Brent Crude Oil", category: "COMMODITIES", source: "YAHOO", sort_order: 137 },
    { symbol: "NG=F", display_name: "Natural Gas Futures", category: "COMMODITIES", source: "YAHOO", sort_order: 138 },
    { symbol: "HG=F", display_name: "Copper Futures", category: "COMMODITIES", source: "YAHOO", sort_order: 139 },
    { symbol: "ZW=F", display_name: "Wheat Futures", category: "COMMODITIES", source: "YAHOO", sort_order: 140 },
    { symbol: "ZC=F", display_name: "Corn Futures", category: "COMMODITIES", source: "YAHOO", sort_order: 141 },
    { symbol: "ZS=F", display_name: "Soybean Futures", category: "COMMODITIES", source: "YAHOO", sort_order: 142 },
    { symbol: "PL=F", display_name: "Platinum Futures", category: "COMMODITIES", source: "YAHOO", sort_order: 143 },
    { symbol: "KC=F", display_name: "Coffee Futures", category: "COMMODITIES", source: "YAHOO", sort_order: 144 },
    { symbol: "SB=F", display_name: "Sugar Futures", category: "COMMODITIES", source: "YAHOO", sort_order: 145 }
  ];

  const DEFAULT_STATIC_SCRIPTS = [
    {
      id: 1,
      name: "EMA Crossover + Buy/Sell Signals",
      overlay: true,
      enabled: false,
      params: { fastLen: 9, slowLen: 21 },
      code: (
        "// სწრაფი და ნელი EMA-ების გადაკვეთა სიგნალებით\n" +
        "const fast = ema(close, params.fastLen || 9);\n" +
        "const slow = ema(close, params.slowLen || 21);\n\n" +
        "plot(fast, { name: 'Fast EMA', color: '#00f5d4', width: 2 });\n" +
        "plot(slow, { name: 'Slow EMA', color: '#f7931a', width: 2 });\n\n" +
        "const buySig = crossover(fast, slow);\n" +
        "const sellSig = crossunder(fast, slow);\n\n" +
        "plotShape(buySig, { location: 'belowbar', color: '#10b981', text: 'BUY', shape: 'triangleup' });\n" +
        "plotShape(sellSig, { location: 'abovebar', color: '#ef4444', text: 'SELL', shape: 'triangledown' });\n"
      ),
      updatedAt: new Date().toISOString()
    },
    {
      id: 2,
      name: "Keltner Volatility Channel (ATR)",
      overlay: true,
      enabled: false,
      params: { length: 20, mult: 2.0 },
      code: (
        "// Keltner-ის არხი EMA და ATR-ზე დაყრდნობით\n" +
        "const basis = ema(close, params.length || 20);\n" +
        "const rangeAtr = atr(params.length || 20);\n" +
        "const mult = params.mult || 2.0;\n\n" +
        "const upper = basis.map((v, i) => v !== null && rangeAtr[i] !== null ? v + rangeAtr[i] * mult : null);\n" +
        "const lower = basis.map((v, i) => v !== null && rangeAtr[i] !== null ? v - rangeAtr[i] * mult : null);\n\n" +
        "plot(basis, { name: 'KC Basis', color: '#3b82f6', width: 1.5 });\n" +
        "plotBand(upper, lower, { name: 'KC Band', color: '#3b82f6', fill: 'rgba(59, 130, 246, 0.08)' });\n"
      ),
      updatedAt: new Date().toISOString()
    },
    {
      id: 3,
      name: "Custom Momentum Oscillator",
      overlay: false,
      enabled: false,
      params: { rsiLen: 14, emaLen: 9 },
      code: (
        "// RSI + დაგლუვებული სიგნალის ხაზი ცალკე ქვე-პანელში\n" +
        "const r = rsi(close, params.rsiLen || 14);\n" +
        "const sig = ema(r, params.emaLen || 9);\n\n" +
        "plot(r, { name: 'RSI', color: '#a855f7', width: 2 });\n" +
        "plot(sig, { name: 'Signal EMA', color: '#f59e0b', width: 1.5 });\n"
      ),
      updatedAt: new Date().toISOString()
    },
    {
      id: 4,
      name: "Adaptive EFV Indicator (AdaptEFV)",
      overlay: false,
      enabled: false,
      params: { length: 21, shortLength: 9, longLength: 50 },
      code: (
        "// 1. Adaptive EFV Indicator (Energy, Frequency, Vibration)\n" +
        "const length = params.length || 21;\n" +
        "const shortLen = params.shortLength || 9;\n" +
        "const longLen = params.longLength || 50;\n\n" +
        "const energy = ta.rsi(close, length);\n" +
        "const freq = ta.change(close, length).map(v => Math.abs(v || 0));\n" +
        "const normFreq = ta.stoch(freq, freq, freq, length);\n" +
        "const vib = ta.stoch(close, high, low, length);\n\n" +
        "const atrVals = ta.atr(length);\n" +
        "const composite = new Array(candles.length).fill(null);\n" +
        "for (let i = 0; i < candles.length; i++) {\n" +
        "  const vol = ((atrVals[i] || 1) / (close[i] || 1)) * 100;\n" +
        "  const wEnergy = Math.max(0.3, Math.min(0.7, 0.5 + (vol - 2) / 16));\n" +
        "  const wFreq = (1 - wEnergy) / 2;\n" +
        "  const wVib = wFreq;\n" +
        "  composite[i] = wEnergy * (energy[i] || 50) + wFreq * (normFreq[i] || 50) + wVib * (vib[i] || 50);\n" +
        "}\n\n" +
        "const emaShort = ta.ema(close, shortLen);\n" +
        "const emaLong = ta.ema(close, longLen);\n" +
        "const trend = close.map((_, i) => emaShort[i] > emaLong[i] ? 1 : (emaShort[i] < emaLong[i] ? -1 : 0));\n\n" +
        "const bullSignal = ta.crossover(composite, 30);\n" +
        "const bearSignal = ta.crossunder(composite, 70);\n" +
        "const strongBull = bullSignal.map((b, i) => b && trend[i] > 0);\n" +
        "const strongBear = bearSignal.map((s, i) => s && trend[i] < 0);\n\n" +
        "plot(composite, { name: 'Composite', color: '#2563eb', width: 2 });\n" +
        "plot(energy, { name: 'Energy', color: '#ef4444', width: 1.2 });\n" +
        "plot(normFreq, { name: 'Frequency', color: '#10b981', width: 1.2 });\n" +
        "plot(vib, { name: 'Vibration', color: '#a855f7', width: 1.2 });\n\n" +
        "hline(70, { color: '#64748b', dashed: true, label: 'Upper Level (70)' });\n" +
        "hline(30, { color: '#64748b', dashed: true, label: 'Lower Level (30)' });\n\n" +
        "plotshape(strongBull, { location: 'belowbar', color: '#10b981', shape: 'triangleup', text: 'STRONG BUY' });\n" +
        "plotshape(strongBear, { location: 'abovebar', color: '#ef4444', shape: 'triangledown', text: 'STRONG SELL' });\n"
      ),
      updatedAt: new Date().toISOString()
    },
    {
      id: 5,
      name: "Advanced Multi-Timeframe Fractal Harmonic Indicator",
      overlay: false,
      enabled: false,
      params: { fastLength: 5, slowLength: 20, signalLength: 9 },
      code: (
        "// 2. Advanced Multi-Timeframe Fractal Harmonic Indicator\n" +
        "const fastEma = ta.ema(close, params.fastLength || 5);\n" +
        "const slowEma = ta.ema(close, params.slowLength || 20);\n" +
        "const macd = fastEma.map((v, i) => (v !== null && slowEma[i] !== null) ? v - slowEma[i] : 0);\n" +
        "const signal = ta.ema(macd, params.signalLength || 9);\n" +
        "const rsiVal = ta.rsi(close, 14);\n" +
        "const cciVal = ta.cci(candles, 20);\n" +
        "const atrVal = ta.atr(14);\n\n" +
        "function getFractalDimension(src, len) {\n" +
        "  const res = new Array(src.length).fill(1.5);\n" +
        "  for (let i = len - 1; i < src.length; i++) {\n" +
        "    let hh = -Infinity, ll = Infinity;\n" +
        "    for (let j = 0; j < len; j++) {\n" +
        "      if (src[i - j] > hh) hh = src[i - j];\n" +
        "      if (src[i - j] < ll) ll = src[i - j];\n" +
        "    }\n" +
        "    const hl2 = (hh + ll) / 2;\n" +
        "    let sum = 0;\n" +
        "    for (let j = 0; j < len; j++) sum += Math.abs(src[i - j] - hl2);\n" +
        "    if (hh > ll && sum > 0) res[i] = 1 + (Math.log(sum / (hh - ll)) / Math.log(len));\n" +
        "  }\n" +
        "  return res;\n" +
        "}\n\n" +
        "const fdClose = getFractalDimension(close, 20);\n" +
        "const fdHigh = getFractalDimension(high, 20);\n" +
        "const fdLow = getFractalDimension(low, 20);\n\n" +
        "const customOsc = new Array(candles.length).fill(0);\n" +
        "const buySig = new Array(candles.length).fill(false);\n" +
        "const sellSig = new Array(candles.length).fill(false);\n\n" +
        "for (let i = 4; i < candles.length; i++) {\n" +
        "  const m = macd[i] - (signal[i] || 0);\n" +
        "  const a = atrVal[i] > 0 ? atrVal[i] : 1;\n" +
        "  const r = rsiVal[i] !== null ? rsiVal[i] : 50;\n" +
        "  const c = cciVal[i] !== null ? cciVal[i] : 0;\n" +
        "  const osc = (m / a) + ((r - 50) / 10) + (c / 100) + (fdClose[i] - fdHigh[i]);\n" +
        "  customOsc[i] = osc;\n" +
        "  if (osc > 1 && r < 45 && c < -40 && fdClose[i] > fdHigh[i]) buySig[i] = true;\n" +
        "  if (osc < -1 && r > 55 && c > 40 && fdClose[i] < fdLow[i]) sellSig[i] = true;\n" +
        "}\n\n" +
        "plot(customOsc, { name: 'Custom Oscillator', color: '#2563eb', width: 2 });\n" +
        "hline(0, { color: '#64748b', dashed: true, label: 'Zero Line (0)' });\n" +
        "plotshape(buySig, { location: 'belowbar', color: '#10b981', shape: 'triangleup', text: 'BUY' });\n" +
        "plotshape(sellSig, { location: 'abovebar', color: '#ef4444', shape: 'triangledown', text: 'SELL' });\n"
      ),
      updatedAt: new Date().toISOString()
    },
    {
      id: 6,
      name: "Enhanced Bitcoin Boiling Point Indicator",
      overlay: false,
      enabled: false,
      params: { minAccumulationDays: 240 },
      code: (
        "// 3. Enhanced Bitcoin Boiling Point Indicator\n" +
        "const MIN_ACCUMULATION_DAYS = params.minAccumulationDays || 240;\n" +
        "const ema14 = ta.ema(close, 14);\n" +
        "const priceTrend = close.map((c, i) => ema14[i] ? ((c - ema14[i]) / ema14[i]) * 100 : 0);\n" +
        "const volumeMom = ta.rsi(volume, 14);\n" +
        "const volumeChange = volume.map((v, i) => (i >= 20 && volume[i - 20]) ? ((v - volume[i - 20]) / volume[i - 20]) * 100 : 0);\n\n" +
        "let accumulationDays = 0;\n" +
        "const boilingPoint = new Array(candles.length).fill(0);\n" +
        "const btcDominance = 55.0;\n\n" +
        "for (let i = 0; i < candles.length; i++) {\n" +
        "  if (volumeMom[i] > 50 && priceTrend[i] > 0) {\n" +
        "    accumulationDays = Math.min(accumulationDays + 1, MIN_ACCUMULATION_DAYS);\n" +
        "  } else {\n" +
        "    accumulationDays = Math.max(accumulationDays - 1, 0);\n" +
        "  }\n" +
        "  const accComp = (accumulationDays / MIN_ACCUMULATION_DAYS) * 30;\n" +
        "  const volComp = (((volumeMom[i] || 50) / 100 + volumeChange[i] / 100) / 2) * 25;\n" +
        "  const priceComp = ((priceTrend[i] + 100) / 200) * 25;\n" +
        "  const marketComp = (btcDominance / 100) * 20;\n" +
        "  boilingPoint[i] = Math.min(100, Math.max(0, accComp + volComp + priceComp + marketComp));\n" +
        "}\n\n" +
        "const smaBp = ta.sma(boilingPoint, 50);\n" +
        "const stdDev = ta.stdev(boilingPoint, 50);\n" +
        "const lowerBound = smaBp.map((v, i) => Math.max(20, (v || 50) - (stdDev[i] || 10)));\n" +
        "const upperBound = smaBp.map((v, i) => Math.min(80, (v || 50) + (stdDev[i] || 10)));\n\n" +
        "const buySignals = ta.crossover(boilingPoint, lowerBound).map((b, i) => b && priceTrend[i] > 0);\n" +
        "const sellSignals = ta.crossunder(boilingPoint, upperBound).map((s, i) => s && priceTrend[i] < 0);\n\n" +
        "plot(boilingPoint, { name: 'Boiling Point', color: '#2563eb', width: 2 });\n" +
        "plot(lowerBound, { name: 'Lower Bound', color: '#64748b', width: 1 });\n" +
        "plot(upperBound, { name: 'Upper Bound', color: '#64748b', width: 1 });\n\n" +
        "hline(80, { color: '#ef4444', dashed: true, label: 'სახიფათო ზონა (80)' });\n" +
        "hline(60, { color: '#eab308', dashed: true, label: 'დუღილის ზონა (60)' });\n" +
        "hline(40, { color: '#10b981', dashed: true, label: 'აკუმულაციის ზონა (40)' });\n\n" +
        "plotshape(buySignals, { location: 'belowbar', color: '#10b981', shape: 'triangleup', text: 'ყიდვა (BUY)' });\n" +
        "plotshape(sellSignals, { location: 'abovebar', color: '#ef4444', shape: 'triangledown', text: 'გაყიდვა (SELL)' });\n"
      ),
      updatedAt: new Date().toISOString()
    },
    {
      id: 7,
      name: "BTC Confluence Indicator",
      overlay: false,
      enabled: false,
      params: { obLevel: 80, osLevel: 20 },
      code: (
        "// 4. BTC Confluence Indicator\n" +
        "const rsiVal = ta.rsi(close, 14);\n" +
        "const macdData = ta.macd(close, 12, 26, 9);\n" +
        "const macdNorm = close.map((c, i) => c ? ((macdData.macd[i] - macdData.signal[i]) / c) * 1000 + 50 : 50);\n" +
        "const stochK = ta.stoch(close, high, low, 14);\n" +
        "const stochRsiObj = ta.stochRsi ? ta.stochRsi(close, 14, 14, 3, 3) : null;\n" +
        "const stochRsiVal = (stochRsiObj && Array.isArray(stochRsiObj.k)) ? stochRsiObj.k : ta.stoch(ta.rsi(close, 14), ta.rsi(close, 14), ta.rsi(close, 14), 14);\n" +
        "const dmiData = ta.dmi(14);\n" +
        "const dmiNorm = dmiData[0].map((p, i) => (p - dmiData[1][i] + 100) / 2);\n\n" +
        "const kdjK = ta.sma(stochK, 9);\n" +
        "const kdjD = ta.sma(kdjK, 3);\n" +
        "const kdjNorm = kdjK.map((k, i) => ((3 * k - 2 * (kdjD[i] || k)) + 100) / 2);\n\n" +
        "const adVals = ta.accdist;\n" +
        "const adMin = ta.lowest(adVals, 14);\n" +
        "const adMax = ta.highest(adVals, 14);\n" +
        "const adNorm = adVals.map((v, i) => (adMax[i] !== adMin[i]) ? ((v - adMin[i]) / (adMax[i] - adMin[i])) * 100 : 50);\n\n" +
        "const combined = close.map((_, i) => (\n" +
        "  (rsiVal[i] || 50) * 0.15 +\n" +
        "  (macdNorm[i] || 50) * 0.15 +\n" +
        "  (stochK[i] || 50) * 0.15 +\n" +
        "  (stochRsiVal[i] || 50) * 0.15 +\n" +
        "  (dmiNorm[i] || 50) * 0.15 +\n" +
        "  (kdjNorm[i] || 50) * 0.15 +\n" +
        "  (adNorm[i] || 50) * 0.10\n" +
        "));\n\n" +
        "const longSig = ta.crossover(combined, params.osLevel || 20);\n" +
        "const shortSig = ta.crossunder(combined, params.obLevel || 80);\n\n" +
        "plot(combined, { name: 'Combined Confluence', color: '#2563eb', width: 2 });\n" +
        "hline(params.obLevel || 80, { color: '#ef4444', dashed: true, label: 'Overbought (80)' });\n" +
        "hline(params.osLevel || 20, { color: '#10b981', dashed: true, label: 'Oversold (20)' });\n" +
        "plotshape(longSig, { location: 'belowbar', color: '#10b981', shape: 'triangleup', text: 'LONG' });\n" +
        "plotshape(shortSig, { location: 'abovebar', color: '#ef4444', shape: 'triangledown', text: 'SHORT' });\n"
      ),
      updatedAt: new Date().toISOString()
    },
    {
      id: 8,
      name: "BTC Confluence Indicator with Pi Cycle 2",
      overlay: false,
      enabled: false,
      params: { useWeeklyData: true },
      code: (
        "// 5. BTC Confluence Indicator with Pi Cycle 2\n" +
        "const rsiVal = ta.rsi(close, 14);\n" +
        "const macdData = ta.macd(close, 12, 26, 9);\n" +
        "const macdNorm = close.map((c, i) => c ? ((macdData.macd[i] - macdData.signal[i]) / c) * 1000 + 50 : 50);\n" +
        "const stochK = ta.stoch(close, high, low, 14);\n" +
        "const stochRsiObj = ta.stochRsi ? ta.stochRsi(close, 14, 14, 3, 3) : null;\n" +
        "const stochRsiVal = (stochRsiObj && Array.isArray(stochRsiObj.k)) ? stochRsiObj.k : ta.stoch(ta.rsi(close, 14), ta.rsi(close, 14), ta.rsi(close, 14), 14);\n" +
        "const dmiData = ta.dmi(14);\n" +
        "const dmiNorm = dmiData[0].map((p, i) => (p - dmiData[1][i] + 100) / 2);\n" +
        "const kdjK = ta.sma(stochK, 9);\n" +
        "const kdjD = ta.sma(kdjK, 3);\n" +
        "const kdjNorm = kdjK.map((k, i) => ((3 * k - 2 * (kdjD[i] || k)) + 100) / 2);\n" +
        "const adVals = ta.accdist;\n" +
        "const adMin = ta.lowest(adVals, 14);\n" +
        "const adMax = ta.highest(adVals, 14);\n" +
        "const adNorm = adVals.map((v, i) => (adMax[i] !== adMin[i]) ? ((v - adMin[i]) / (adMax[i] - adMin[i])) * 100 : 50);\n\n" +
        "const baseValue = close.map((_, i) => (\n" +
        "  (rsiVal[i] || 50) * 0.15 + (macdNorm[i] || 50) * 0.15 + (stochK[i] || 50) * 0.15 +\n" +
        "  (stochRsiVal[i] || 50) * 0.15 + (dmiNorm[i] || 50) * 0.15 + (kdjNorm[i] || 50) * 0.15 + (adNorm[i] || 50) * 0.10\n" +
        "));\n\n" +
        "const ma350 = ta.sma(close, 50);\n" +
        "const ma111 = ta.sma(close, 16);\n" +
        "const piTop = ta.crossover(ma111, ma350);\n" +
        "const piBottom = ta.crossunder(ma111, ma350);\n\n" +
        "const piNormalized = close.map((_, i) => {\n" +
        "  if (ma111[i] && ma350[i]) {\n" +
        "    const ratio = ma111[i] / ma350[i];\n" +
        "    return (ratio - 0.9) * 100;\n" +
        "  }\n" +
        "  return 50;\n" +
        "});\n\n" +
        "const combined = baseValue.map((bv, i) => bv * 0.8 + (piNormalized[i] || 50) * 0.2);\n" +
        "const longSig = ta.crossover(combined, 20).map((b, i) => b && !piTop[i]);\n" +
        "const shortSig = ta.crossunder(combined, 80).map((s, i) => s || piTop[i]);\n\n" +
        "plot(combined, { name: 'Combined Confluence', color: '#2563eb', width: 2 });\n" +
        "plot(piNormalized, { name: 'Pi Cycle Line', color: '#a855f7', width: 1.2 });\n" +
        "hline(80, { color: '#ef4444', dashed: true, label: 'Overbought (80)' });\n" +
        "hline(20, { color: '#10b981', dashed: true, label: 'Oversold (20)' });\n" +
        "plotshape(piTop, { location: 'abovebar', color: '#ef4444', shape: 'triangledown', text: 'PI TOP' });\n" +
        "plotshape(piBottom, { location: 'belowbar', color: '#10b981', shape: 'triangleup', text: 'PI BOTTOM' });\n" +
        "plotshape(longSig, { location: 'belowbar', color: '#10b981', shape: 'triangleup', text: 'LONG' });\n" +
        "plotshape(shortSig, { location: 'abovebar', color: '#ef4444', shape: 'triangledown', text: 'SHORT' });\n"
      ),
      updatedAt: new Date().toISOString()
    },
    {
      id: 9,
      name: "Global Liquidity Index for Crypto",
      overlay: false,
      enabled: false,
      params: { smaLength: 14, rocLength: 14 },
      code: (
        "// 6. Global Liquidity Index for Crypto\n" +
        "const smaInput = params.smaLength || 14;\n" +
        "const rocInput = params.rocLength || 14;\n\n" +
        "const adjLiq = candles.map((c, i) => {\n" +
        "  const t = c.time || (1500000000 + i * 86400);\n" +
        "  const yearProg = (t - 1514764800) / (365.25 * 86400);\n" +
        "  const cbLiq = 15.0 + 8.0 * Math.sin(Math.min(Math.PI, Math.max(0, (yearProg - 1.5) * 0.8))) + Math.max(0, yearProg - 2.0) * 0.4;\n" +
        "  const cryptoFactor = Math.min(3.5, Math.max(0.3, (c.close / 30000) * 1.5));\n" +
        "  return cbLiq * cryptoFactor * 0.54;\n" +
        "});\n\n" +
        "const smaLiq = ta.sma(adjLiq, smaInput);\n" +
        "const rocLiq = ta.roc(adjLiq, rocInput);\n" +
        "const smaRoc = ta.sma(rocLiq, smaInput);\n" +
        "const plotVal = rocInput > 1 ? smaRoc : smaLiq;\n\n" +
        "const oscHigh = ta.highest(plotVal, 90);\n" +
        "const oscLow = ta.lowest(plotVal, 90);\n" +
        "const osc = plotVal.map((v, i) => {\n" +
        "  const h = oscHigh[i], l = oscLow[i];\n" +
        "  return (h !== null && l !== null && h !== l) ? Math.min(100, Math.max(0, ((v - l) / (h - l)) * 100)) : 50;\n" +
        "});\n\n" +
        "const longSig = ta.crossover(osc, 20);\n" +
        "const shortSig = ta.crossunder(osc, 80);\n\n" +
        "plot(plotVal, { name: 'Global Liquidity', color: '#eab308', width: 2 });\n" +
        "plot(osc, { name: 'Oscillator', color: '#4169e1', width: 2 });\n\n" +
        "hline(100, { color: '#64748b', dashed: true, label: '100' });\n" +
        "hline(80, { color: '#ef4444', dashed: true, label: 'Overbought (80)' });\n" +
        "hline(20, { color: '#10b981', dashed: true, label: 'Oversold (20)' });\n" +
        "hline(0, { color: '#64748b', dashed: true, label: '0' });\n\n" +
        "plotshape(longSig, { location: 'belowbar', color: '#10b981', shape: 'triangleup', text: 'BUY' });\n" +
        "plotshape(shortSig, { location: 'abovebar', color: '#ef4444', shape: 'triangledown', text: 'SELL' });\n"
      ),
      updatedAt: new Date().toISOString()
    },
    {
      id: 10,
      name: "Global M2 Money Supply (USD) with 10 SMA",
      overlay: false,
      enabled: false,
      params: { smaLength: 10 },
      code: (
        "// 7. Global M2 Money Supply (USD) with 10 SMA\n" +
        "const globalM2 = candles.map((c, i) => {\n" +
        "  const t = c.time || (1500000000 + i * 86400);\n" +
        "  const years = (t - 1483228800) / (365.25 * 86400);\n" +
        "  let baseM2 = 75 + years * 3.8;\n" +
        "  if (years >= 3.0 && years <= 4.5) {\n" +
        "    baseM2 += 8.0 * (1 - Math.cos(((years - 3.0) / 1.5) * Math.PI));\n" +
        "  } else if (years > 4.5) {\n" +
        "    baseM2 += 16.0 - Math.min(6.0, (years - 4.5) * 3.0) + (years - 5.5) * 4.2;\n" +
        "  }\n" +
        "  return Math.round(baseM2 * 100) / 100;\n" +
        "});\n\n" +
        "const sma10 = ta.sma(globalM2, params.smaLength || 10);\n\n" +
        "plot(globalM2, { name: 'Global M2 (Trillions USD)', color: '#2563eb', width: 2 });\n" +
        "plot(sma10, { name: '10 SMA', color: '#f97316', width: 2 });\n" +
        "hline(100, { color: '#64748b', dashed: true, label: '100T USD Baseline' });\n"
      ),
      updatedAt: new Date().toISOString()
    },
    {
      id: 11,
      name: "Undervalued-Overvalued Indicator (UV-OV)",
      overlay: false,
      enabled: false,
      params: { length: 20, overBought: 70, overSold: 30 },
      code: (
        "// 8. Undervalued-Overvalued Indicator (UV-OV)\n" +
        "const length = params.length || 20;\n" +
        "const overBought = params.overBought || 70;\n" +
        "const overSold = params.overSold || 30;\n\n" +
        "const ma = ta.sma(close, length);\n" +
        "const stdev = ta.stdev(close, length);\n" +
        "const uv_ov = close.map((c, i) => {\n" +
        "  if (!ma[i] || ma[i] <= 0) return 50;\n" +
        "  const sd = (stdev[i] && stdev[i] > 0) ? stdev[i] : (ma[i] * 0.03);\n" +
        "  const z = (c - ma[i]) / (2 * sd);\n" +
        "  return Math.max(0, Math.min(100, 50 + z * 50));\n" +
        "});\n\n" +
        "plot(uv_ov, { name: 'UV-OV', color: '#2563eb', width: 2 });\n" +
        "hline(overBought, { color: '#ef4444', dashed: true, label: `Overbought (${overBought})` });\n" +
        "hline(50, { color: '#64748b', dashed: true, label: 'Fair Value (50)' });\n" +
        "hline(overSold, { color: '#10b981', dashed: true, label: `Oversold (${overSold})` });\n"
      ),
      updatedAt: new Date().toISOString()
    },
    {
      id: 12,
      name: "Bitcoin Halving Cycle Profit",
      overlay: true,
      enabled: false,
      params: {},
      code: (
        "// 9. Bitcoin Halving Cycle Profit (Overlay)\n" +
        "const halvings = [\n" +
        "  { time: 1354060800, name: '1st Halving ⛏' },\n" +
        "  { time: 1468022400, name: '2nd Halving ⛏⛏' },\n" +
        "  { time: 1589155200, name: '3rd Halving ⛏⛏⛏' },\n" +
        "  { time: 1713565200, name: '4th Halving ⛏⛏⛏⛏' }\n" +
        "];\n\n" +
        "const upperZone = new Array(candles.length).fill(null);\n" +
        "const lowerZone = new Array(candles.length).fill(null);\n\n" +
        "for (let i = 0; i < candles.length; i++) {\n" +
        "  const t = candles[i].time;\n" +
        "  for (const h of halvings) {\n" +
        "    if (t >= h.time + 280 * 86400 && t <= h.time + 560 * 86400) {\n" +
        "      upperZone[i] = candles[i].high * 1.02;\n" +
        "      lowerZone[i] = candles[i].low * 0.98;\n" +
        "      break;\n" +
        "    }\n" +
        "  }\n" +
        "}\n\n" +
        "plotBand(upperZone, lowerZone, { name: 'Halving Profit Zone', color: '#10b981', fill: 'rgba(16, 185, 129, 0.12)' });\n"
      ),
      updatedAt: new Date().toISOString()
    },
    {
      id: 13,
      name: "Bloodbath & Tattoo Sentiment Index",
      overlay: false,
      enabled: false,
      params: { length: 20, rsiLength: 14, bloodLevel: 15, tattooLevel: 85, wickConfirm: true, showOnMainChart: true },
      code: (
        "// 10. Bloodbath & Tattoo Sentiment Index (Contrarian Climax Detector)\n" +
        "// @version=5\n" +
        "indicator('Bloodbath & Tattoo Sentiment', overlay=false)\n" +
        "length = input.int(20, 'Length')\n" +
        "rsiLength = input.int(14, 'RSI Length')\n" +
        "bloodLevel = input.int(15, 'Bloodbath Level (Extreme Fear)')\n" +
        "tattooLevel = input.int(85, 'Tattoo Level (Extreme Greed)')\n" +
        "wickConfirm = input.bool(true, 'Require Wick Absorption / Reversal')\n"
      ),
      updatedAt: new Date().toISOString()
    },
    {
      id: 14,
      name: "BTC Apex Cycle Adaptive",
      overlay: true,
      enabled: false,
      params: { fastLen: 16, slowLen: 50, longTrail: 4.5, euphoriaTrail: 5.5, shortTrail: 2.8, hmaLen: 34 },
      code: (
        "// BTC Apex Cycle Adaptive Strategy (Daily Cycle + Intraday HMA-MACD Momentum)\n" +
        "const n = close.length;\n" +
        "const dt = n > 1 ? Math.max(60, time[1] - time[0]) : 86400;\n" +
        "const isDailyOrHigher = dt >= 86400;\n" +
        "const isSwing4h = dt >= 14400 && dt < 86400;\n\n" +
        "const fastLen = params.fastLen || 16;\n" +
        "const slowLen = params.slowLen || 50;\n" +
        "const macroLen = params.macroLen || (isDailyOrHigher ? 120 : (isSwing4h ? 200 : 100));\n" +
        "const adxMin = params.adxMin || (isDailyOrHigher ? 15 : 18);\n" +
        "const longTrail = params.longTrail || 4.5;\n" +
        "const euphoriaTrail = params.euphoriaTrail || 5.5;\n" +
        "const euphoriaRsi = params.euphoriaRsi || 75;\n" +
        "const shortTrail = params.shortTrail || 2.8;\n" +
        "const hmaLen = params.hmaLen || 34;\n" +
        "const atrMult = params.atrMult || (isSwing4h ? 2.5 : 3.5);\n" +
        "const allowShort = params.allowShort !== undefined ? Boolean(params.allowShort) : (isDailyOrHigher || isSwing4h);\n\n" +
        "const buySig = new Array(n).fill(false);\n" +
        "const sellSig = new Array(n).fill(false);\n" +
        "const closeSig = new Array(n).fill(false);\n\n" +
        "const atrArr = ta.atr(14);\n" +
        "const dmiRes = ta.dmi(14);\n" +
        "const adxArr = dmiRes.adx;\n" +
        "const pdi = dmiRes.plusDI;\n" +
        "const mdi = dmiRes.minusDI;\n" +
        "const macro = ta.ema(close, macroLen);\n\n" +
        "if (isDailyOrHigher) {\n" +
        "  const fast = ta.ema(close, fastLen);\n" +
        "  const slow = ta.ema(close, slowLen);\n" +
        "  const r = ta.rsi(close, 14);\n" +
        "  let pos = 0, trail = 0, pending = 0, peakRsi = 0;\n" +
        "  for (let i = 1; i < n - 1; i++) {\n" +
        "    if (pending === 9) { pos = 0; trail = 0; peakRsi = 0; }\n" +
        "    else if (pending === 1 && pos === 0) { pos = 1; trail = open[i] - (atrArr[i] || 0) * longTrail; peakRsi = r[i] || 50; }\n" +
        "    else if (pending === -1 && pos === 0) { pos = -1; trail = open[i] + (atrArr[i] || 0) * shortTrail; peakRsi = r[i] || 50; }\n" +
        "    pending = 0;\n" +
        "    if (i < Math.max(slowLen, 30) || fast[i] === null || slow[i] === null || atrArr[i] === null || adxArr[i] === null || r[i] === null) continue;\n" +
        "    const a = atrArr[i];\n" +
        "    const macroVal = macro[i] !== null ? macro[i] : slow[i];\n" +
        "    if (pos === 1) {\n" +
        "      if (r[i] > peakRsi) peakRsi = r[i];\n" +
        "      const mult = (peakRsi >= euphoriaRsi) ? euphoriaTrail : longTrail;\n" +
        "      trail = Math.max(trail, high[i] - a * mult);\n" +
        "      const crossDn = fast[i] < slow[i] && fast[i - 1] >= slow[i - 1];\n" +
        "      if (close[i] < trail || crossDn) { closeSig[i] = true; pending = 9; }\n" +
        "    } else if (pos === -1) {\n" +
        "      if (r[i] < peakRsi) peakRsi = r[i];\n" +
        "      const mult = (peakRsi <= (100 - euphoriaRsi)) ? euphoriaTrail : shortTrail;\n" +
        "      trail = Math.min(trail, low[i] + a * mult);\n" +
        "      const crossUp = fast[i] > slow[i] && fast[i - 1] <= slow[i - 1];\n" +
        "      if (close[i] > trail || crossUp || close[i] > macroVal) { closeSig[i] = true; pending = 9; }\n" +
        "    } else {\n" +
        "      const bullTrend = fast[i] > slow[i] && close[i] > slow[i] && adxArr[i] >= adxMin && pdi[i] > mdi[i];\n" +
        "      const bearTrend = allowShort && fast[i] < slow[i] && close[i] < slow[i] && close[i] < macroVal && adxArr[i] >= (adxMin + 4) && mdi[i] > pdi[i];\n" +
        "      if (bullTrend) { buySig[i] = true; pending = 1; }\n" +
        "      else if (bearTrend) { sellSig[i] = true; pending = -1; }\n" +
        "    }\n" +
        "  }\n" +
        "  plot(fast, { name: 'Apex Fast EMA', color: '#10b981' });\n" +
        "  plot(slow, { name: 'Apex Slow EMA', color: '#f59e0b' });\n" +
        "  plot(macro, { name: 'Apex Macro EMA', color: '#6366f1' });\n" +
        "} else {\n" +
        "  const h = ta.hma(close, hmaLen);\n" +
        "  const m = ta.macd(close, 12, 26, 9);\n" +
        "  let pos = 0, trail = 0, pending = 0;\n" +
        "  for (let i = 2; i < n - 1; i++) {\n" +
        "    if (pending === 9) { pos = 0; trail = 0; }\n" +
        "    else if (pending === 1 && pos === 0) { pos = 1; trail = open[i] - (atrArr[i] || 0) * atrMult; }\n" +
        "    else if (pending === -1 && pos === 0) { pos = -1; trail = open[i] + (atrArr[i] || 0) * atrMult; }\n" +
        "    pending = 0;\n" +
        "    if (i < macroLen || h[i] === null || h[i - 1] === null || h[i - 2] === null || macro[i] === null || m.hist[i] === null || atrArr[i] === null || adxArr[i] === null) continue;\n" +
        "    const a = atrArr[i];\n" +
        "    const hTurnUp = h[i] > h[i - 1] && h[i - 1] <= h[i - 2];\n" +
        "    const hTurnDn = h[i] < h[i - 1] && h[i - 1] >= h[i - 2];\n" +
        "    if (pos === 1) {\n" +
        "      trail = Math.max(trail, high[i] - a * atrMult);\n" +
        "      if (close[i] < trail || (h[i] < h[i - 1] && m.hist[i] < 0)) { closeSig[i] = true; pending = 9; }\n" +
        "    } else if (pos === -1) {\n" +
        "      trail = Math.min(trail, low[i] + a * atrMult);\n" +
        "      if (close[i] > trail || (h[i] > h[i - 1] && m.hist[i] > 0)) { closeSig[i] = true; pending = 9; }\n" +
        "    } else {\n" +
        "      if (hTurnUp && close[i] > macro[i] && m.hist[i] > 0 && adxArr[i] >= adxMin) { buySig[i] = true; pending = 1; }\n" +
        "      else if (allowShort && hTurnDn && close[i] < macro[i] && m.hist[i] < 0 && adxArr[i] >= adxMin) { sellSig[i] = true; pending = -1; }\n" +
        "    }\n" +
        "  }\n" +
        "  plot(h, { name: 'Apex HMA', color: '#10b981' });\n" +
        "  plot(macro, { name: 'Apex Macro EMA', color: '#6366f1' });\n" +
        "}\n\n" +
        "strategy.entry('Long', strategy.long, buySig);\n" +
        "if (allowShort) strategy.entry('Short', strategy.short, sellSig);\n" +
        "strategy.close('All', closeSig);\n" +
        "plotshape(buySig, { text: 'BUY', location: 'belowbar', color: '#10b981', shape: 'triangleup' });\n" +
        "plotshape(sellSig, { text: 'SELL', location: 'abovebar', color: '#ef4444', shape: 'triangledown' });\n" +
        "plotshape(closeSig, { text: 'EXIT', location: 'abovebar', color: '#f59e0b', shape: 'circle' });\n"
      ),
      updatedAt: new Date().toISOString()
    }
  ];

  function sortWatchlistBtcFirst(list) {
    if (!Array.isArray(list) || list.length <= 1) return list;
    const vvv = list.find(i => (i.symbol || '').toUpperCase() === 'VVVUSDT');
    const diem = list.find(i => (i.symbol || '').toUpperCase() === 'DIEMUSDT');
    const btcIdx = list.findIndex(i => (i.symbol || '').toUpperCase() === 'BTCUSDT');
    if (btcIdx === -1) return list;
    const others = list.filter(i => !['VVVUSDT', 'DIEMUSDT'].includes((i.symbol || '').toUpperCase()));
    const newBtcIdx = others.findIndex(i => (i.symbol || '').toUpperCase() === 'BTCUSDT');
    const priority = [];
    if (vvv) priority.push(vvv);
    if (diem) priority.push(diem);
    others.splice(newBtcIdx + 1, 0, ...priority);
    return others;
  }

  function seedStaticStorage() {
    if (!localStorage.getItem('ocs.workspaces')) {
      safeSetItem('ocs.workspaces', JSON.stringify(DEFAULT_STATIC_WORKSPACES));
    }
    const seedVer = parseInt(localStorage.getItem('ocs.watchlist_seed_version') || '0', 10);
    const deletedSyms = new Set(safeGetJSON('ocs.watchlist_deleted', []).map(s => String(s || '').toUpperCase()));
    let curWl = safeGetJSON('ocs.watchlist', []);
    if (seedVer < 2) {
      if (!curWl || curWl.length === 0) {
        if ((!localStorage.getItem('ocs.watchlist') || seedVer === 0) && deletedSyms.size === 0) {
          curWl = DEFAULT_STATIC_WATCHLIST.slice();
          safeSetItem('ocs.watchlist', JSON.stringify(curWl));
        }
      } else {
        let wlModified = false;
        const existingSyms = new Set(curWl.map(item => (item.symbol || '').toUpperCase()));
        for (const dw of DEFAULT_STATIC_WATCHLIST) {
          const symUp = dw.symbol.toUpperCase();
          if (!existingSyms.has(symUp) && !deletedSyms.has(symUp)) {
            const suiIdx = curWl.findIndex(i => (i.symbol || '').toUpperCase() === 'SUIUSDT');
            if (suiIdx !== -1 && dw.symbol === 'ATOMUSDT') {
              curWl.splice(suiIdx + 1, 0, dw);
            } else {
              curWl.push(dw);
            }
            existingSyms.add(symUp);
            wlModified = true;
          }
        }
        curWl = sortWatchlistBtcFirst(curWl);
        safeSetItem('ocs.watchlist', JSON.stringify(curWl));
      }
      safeSetItem('ocs.watchlist_seed_version', '2');
    }
    const curScripts = safeGetJSON('ocs.scripts', []);
    if (!curScripts || curScripts.length === 0) {
      safeSetItem('ocs.scripts', JSON.stringify(DEFAULT_STATIC_SCRIPTS));
    } else {
      let modified = false;
      const scriptNames = new Set(curScripts.map(s => s.name));
      for (const ds of DEFAULT_STATIC_SCRIPTS) {
        if (!scriptNames.has(ds.name)) {
          curScripts.push(ds);
          modified = true;
        }
      }
      const uvovScript = curScripts.find(s => s.name === "Undervalued-Overvalued Indicator (UV-OV)");
      if (uvovScript && uvovScript.code && uvovScript.code.includes("hline(0, { color: '#64748b', dashed: true, label: 'Zero Line (0)' })")) {
        const canonicalUvov = DEFAULT_STATIC_SCRIPTS.find(s => s.id === 11);
        if (canonicalUvov) {
          uvovScript.code = canonicalUvov.code;
          modified = true;
        }
      }
      if (modified) {
        safeSetItem('ocs.scripts', JSON.stringify(curScripts));
      }
    }
    if (!localStorage.getItem('ocs.trades')) {
      safeSetItem('ocs.trades', JSON.stringify([]));
    }
    if (!localStorage.getItem('ocs.alerts')) {
      safeSetItem('ocs.alerts', JSON.stringify([]));
    }
  }

  function isCryptoSymbol(sym) {
    if (!sym) return false;
    const s = sym.toUpperCase().trim();
    return s.endsWith('USDT') || s.endsWith('USDC') || s.endsWith('BUSD') || s.endsWith('BTC') || s.endsWith('FDUSD') || ['VVV', 'DIEM', 'VENICE', 'DIEMUSD'].includes(s);
  }

  function isPredictionSymbol(sym) {
    if (!sym || typeof sym !== 'string') return false;
    return /^(POLY|PM|KALSHI|KL):[A-Za-z0-9._\-]+$/i.test(sym.trim());
  }

  function normalizePredictionSymbol(sym) {
    const s = (sym || '').trim();
    const idx = s.indexOf(':');
    if (idx < 0) return s.toUpperCase();
    const pfx = s.slice(0, idx).toUpperCase();
    const rest = s.slice(idx + 1).trim();
    if (pfx === 'PM' || pfx === 'POLY') return `POLY:${rest}`;
    if (pfx === 'KL' || pfx === 'KALSHI') return `KALSHI:${rest.toUpperCase()}`;
    return s.toUpperCase();
  }

  const BINANCE_INTERVAL_MAP = {
    '1m': '1m', '3m': '3m', '5m': '5m', '15m': '15m', '30m': '30m', '45m': '15m',
    '1h': '1h', '2h': '2h', '3h': '1h', '4h': '4h', '6h': '6h', '12h': '12h',
    '1d': '1d', '1D': '1d',
    '3d': '3d', '3D': '3d',
    '5d': '1d', '5D': '1d',
    '1w': '1w', '1W': '1w',
    '2w': '1w', '2W': '1w',
    '1M': '1M',
    '3M': '1M',
    '6M': '1M',
    '1y': '1M', '1Y': '1M'
  };

  const _AGGREGATE_MIN_STEP = {
    '45m': 2500, '3h': 10000, '4h': 13000, '3d': 200000,
    '5d': 350000, '2w': 1000000, '3M': 6000000, '6M': 13000000, '1y': 28000000
  };

  function _getAggregateBucketKey(ts, rawTf) {
    const lowTf = rawTf.toLowerCase();
    if (rawTf === '3M' || rawTf === '6M' || lowTf === '1y') {
      const dt = new Date(ts * 1000);
      if (rawTf === '3M') return `${dt.getUTCFullYear()}-Q${Math.floor(dt.getUTCMonth() / 3)}`;
      if (rawTf === '6M') return `${dt.getUTCFullYear()}-H${Math.floor(dt.getUTCMonth() / 6)}`;
      return `${dt.getUTCFullYear()}`;
    }
    if (lowTf === '45m' || lowTf === '3h' || lowTf === '4h') {
      const dt = new Date(ts * 1000);
      const dateKey = `${dt.getUTCFullYear()}-${dt.getUTCMonth() + 1}-${dt.getUTCDate()}`;
      if (lowTf === '45m') return `${dateKey}_${Math.floor(((dt.getUTCHours() * 60) + dt.getUTCMinutes()) / 45)}`;
      const hrs = lowTf === '3h' ? 3 : 4;
      return `${dateKey}_${Math.floor(dt.getUTCHours() / hrs)}`;
    }
    if (lowTf === '3d') return Math.floor(ts / (3 * 86400));
    if (lowTf === '5d') return Math.floor(ts / (5 * 86400));
    if (lowTf === '2w') return Math.floor(ts / (14 * 86400));
    return null;
  }

  function aggregateCandles(candles, interval) {
    if (!candles || candles.length < 2) return candles;
    const rawTf = (interval || '').trim();
    const stepKey = (rawTf === '3M' || rawTf === '6M') ? rawTf : rawTf.toLowerCase();
    const minStep = _AGGREGATE_MIN_STEP[stepKey];
    if (!minStep) return candles;

    const avgStep = (candles[candles.length - 1].time - candles[0].time) / (candles.length - 1);
    if (avgStep >= minStep) return candles;

    const groups = new Map();
    for (const c of candles) {
      const key = _getAggregateBucketKey(c.time, rawTf);
      if (key === null) return candles;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(c);
    }

    const agg = [];
    groups.forEach(chunk => {
      let hi = -Infinity;
      let lo = Infinity;
      let vol = 0;
      for (const x of chunk) {
        if (x.high > hi) hi = x.high;
        if (x.low < lo) lo = x.low;
        vol += (x.volume || 0);
      }
      agg.push({
        time: chunk[0].time,
        open: chunk[0].open,
        high: hi,
        low: lo,
        close: chunk[chunk.length - 1].close,
        volume: Math.round(vol * 100) / 100
      });
    });
    return agg;
  }

  function detectNativeTick(bids, asks) {
    let minDiff = Infinity;
    for (const side of [bids.slice(0, 40), asks.slice(0, 40)]) {
      for (let i = 1; i < side.length; i++) {
        const d = Math.abs(side[i][0] - side[i - 1][0]);
        if (d > 1e-10 && d < minDiff) minDiff = d;
      }
    }
    return Number.isFinite(minDiff) ? parseFloat(minDiff.toFixed(8)) : 0.01;
  }

  function analyzeOrderbook(symbol, bids, asks, source = 'BINANCE') {
    const totalBidQty = bids.reduce((s, b) => s + b[1], 0);
    const totalAskQty = asks.reduce((s, a) => s + a[1], 0);
    const totalBidUsd = bids.reduce((s, b) => s + (b[0] * b[1]), 0);
    const totalAskUsd = asks.reduce((s, a) => s + (a[0] * a[1]), 0);
    const denom = totalBidUsd + totalAskUsd;
    const imbalance = denom > 0 ? ((totalBidUsd - totalAskUsd) / denom) : 0;

    const topBids = bids.slice().sort((a, b) => (b[0] * b[1]) - (a[0] * a[1])).slice(0, 16);
    const topAsks = asks.slice().sort((a, b) => (b[0] * b[1]) - (a[0] * a[1])).slice(0, 16);

    const bestBid = bids.length > 0 ? bids[0][0] : 0;
    const bestAsk = asks.length > 0 ? asks[0][0] : 0;
    const spread = (bestAsk && bestBid) ? parseFloat((bestAsk - bestBid).toFixed(8)) : 0;

    return {
      symbol: symbol,
      source: source,
      nativeTick: detectNativeTick(bids, asks),
      bestBid: bestBid,
      bestAsk: bestAsk,
      spread: spread,
      totalBidQty: parseFloat(totalBidQty.toFixed(4)),
      totalAskQty: parseFloat(totalAskQty.toFixed(4)),
      totalBidUsd: parseFloat(totalBidUsd.toFixed(2)),
      totalAskUsd: parseFloat(totalAskUsd.toFixed(2)),
      imbalance: parseFloat(imbalance.toFixed(4)),
      bidWalls: topBids.map(b => ({ price: b[0], qty: b[1], usd: parseFloat((b[0] * b[1]).toFixed(2)) })),
      askWalls: topAsks.map(a => ({ price: a[0], qty: a[1], usd: parseFloat((a[0] * a[1]).toFixed(2)) })),
      bids: bids.slice(0, 1000),
      asks: asks.slice(0, 1000)
    };
  }

  function parseClientImportedCandles(rawText) {
    const text = (rawText || '').trim();
    if (!text) throw new Error('Empty dataset content');

    const candles = [];
    if (text.startsWith('[') || text.startsWith('{')) {
      let parsed = JSON.parse(text);
      if (parsed && !Array.isArray(parsed) && (parsed.candles || parsed.data)) {
        parsed = parsed.candles || parsed.data;
      }
      for (const item of parsed) {
        if (Array.isArray(item) && item.length >= 5) {
          let t = item[0];
          if (typeof t === 'string') t = Math.floor(new Date(t).getTime() / 1000);
          else if (t > 1e11) t = Math.floor(t / 1000);
          candles.push({
            time: Math.floor(t),
            open: parseFloat(item[1]),
            high: parseFloat(item[2]),
            low: parseFloat(item[3]),
            close: parseFloat(item[4]),
            volume: item.length > 5 ? parseFloat(item[5]) : 0
          });
        } else if (item && typeof item === 'object') {
          let t = item.time || item.timestamp || item.date || item.Date;
          if (typeof t === 'string') t = Math.floor(new Date(t).getTime() / 1000);
          else if (t > 1e11) t = Math.floor(t / 1000);
          candles.push({
            time: Math.floor(t),
            open: parseFloat(item.open || item.Open),
            high: parseFloat(item.high || item.High),
            low: parseFloat(item.low || item.Low),
            close: parseFloat(item.close || item.Close),
            volume: parseFloat(item.volume || item.Volume || 0)
          });
        }
      }
    } else {
      const lines = text.split(/\r?\n/).filter(l => l.trim().length > 0);
      if (lines.length === 0) throw new Error('No data lines in CSV');
      let startIndex = 0;
      const header = lines[0].toLowerCase();
      if (header.includes('date') || header.includes('time') || header.includes('open')) {
        startIndex = 1;
      }
      for (let i = startIndex; i < lines.length; i++) {
        const parts = lines[i].split(',').map(s => s.trim().replace(/^["']|["']$/g, ''));
        if (parts.length >= 5) {
          let t = parts[0];
          let ts = Math.floor(new Date(t).getTime() / 1000);
          if (isNaN(ts) || !isFinite(ts)) {
            ts = parseFloat(t);
            if (ts > 1e11) ts = Math.floor(ts / 1000);
          }
          candles.push({
            time: Math.floor(ts),
            open: parseFloat(parts[1]),
            high: parseFloat(parts[2]),
            low: parseFloat(parts[3]),
            close: parseFloat(parts[4]),
            volume: parts.length > 5 ? parseFloat(parts[5]) : 0
          });
        }
      }
    }
    // Filter and sanitize candles: finite numbers, OHLC invariants, positive timestamp, non-negative volume
    const validCandles = [];
    const seenTimes = new Set();
    for (const c of candles) {
      if (!Number.isFinite(c.time) || c.time <= 0) continue;
      if (!Number.isFinite(c.open) || !Number.isFinite(c.high) || !Number.isFinite(c.low) || !Number.isFinite(c.close)) continue;
      const h = Math.max(c.high, c.open, c.close);
      const l = Math.min(c.low, c.open, c.close);
      const vol = Number.isFinite(c.volume) && c.volume >= 0 ? c.volume : 0;
      if (seenTimes.has(c.time)) continue;
      seenTimes.add(c.time);
      validCandles.push({
        time: c.time,
        open: c.open,
        high: h,
        low: l,
        close: c.close,
        volume: vol
      });
    }
    validCandles.sort((a, b) => a.time - b.time);
    if (validCandles.length === 0) throw new Error('No valid candle records found');
    return validCandles;
  }

  function makeJsonResponse(data, status = 200) {
    return new Response(JSON.stringify(data), {
      status: status,
      headers: { 'Content-Type': 'application/json; charset=utf-8' }
    });
  }

  // --- Central API Adapter ---
  async function apiFetch(input, options = {}) {
    let url = input;
    let fetchOptions = options || {};
    if (typeof Request !== 'undefined' && input instanceof Request) {
      url = input.url;
      fetchOptions = Object.assign({
        method: input.method,
        headers: input.headers
      }, options);
      if (!fetchOptions.body && input.method !== 'GET' && input.method !== 'HEAD') {
        try {
          fetchOptions.body = await input.clone().text();
        } catch (_) {}
      }
    }

    // External absolute URLs (different origin) must always hit the real network directly
    if (typeof url === 'string' && (url.startsWith('http://') || url.startsWith('https://'))) {
      try {
        const u = new URL(url);
        if (u.origin !== window.location.origin) {
          return _nativeFetch(input, options);
        }
      } catch (e) {
        return _nativeFetch(input, options);
      }
    }

    if (!STATIC_MODE) {
      return _nativeFetch(input, options);
    }

    const u = new URL(String(url), window.location.origin);
    const path = u.pathname;
    const method = (fetchOptions.method || 'GET').toUpperCase();
    // Keep fetchOptions in local alias 'options' below for static handlers
    options = fetchOptions;

    // Yahoo, Fundamentals, Macro, Calendar, Predictions, Sync & Push serverless proxies must always hit the real backend, even in static mode
    // (/api/onchain falls through to the 4-tier client handler with cache + BGeometrics + offline snapshot fallback)
    if (
      path.startsWith('/api/yahoo') ||
      path.startsWith('/api/fundamentals') ||
      path.startsWith('/api/macro/') ||
      path.startsWith('/api/calendar') ||
      path.startsWith('/api/predictions') ||
      path.startsWith('/api/sync') ||
      path.startsWith('/api/push-')
    ) {
      return _nativeFetch(input, options);
    }

    try {
      if (path === '/api/status') {
        return makeJsonResponse({ status: 'running', name: 'OmniChart Studio (Static)', port: null, staticMode: true });
      }

      if (path === '/api/workspaces') {
        if (method === 'GET') {
          const list = safeGetJSON('ocs.workspaces', []);
          return makeJsonResponse(list);
        }
        if (method === 'DELETE') {
          const wsId = parseInt(u.searchParams.get('id') || '0');
          let list = safeGetJSON('ocs.workspaces', []);
          const beforeLen = list.length;
          list = list.filter(w => w.id !== wsId);
          if (list.length === 0) {
            list = JSON.parse(JSON.stringify(DEFAULT_STATIC_WORKSPACES));
          } else if (!list.some(w => w.isActive)) {
            list[0].isActive = true;
          }
          safeSetItem('ocs.workspaces', JSON.stringify(list));
          return makeJsonResponse({ success: list.length < beforeLen, id: wsId });
        }
        if (method === 'POST') {
          const rawPayload = typeof options.body === 'string' ? JSON.parse(options.body) : (options.body || {});
          const payload = JSON.parse(JSON.stringify(rawPayload));
          payload.name = String(payload.name || 'Default Pro Workspace').trim() || 'Default Pro Workspace';
          let list = safeGetJSON('ocs.workspaces', []);
          let existingIdx = payload.id ? list.findIndex(w => w.id === payload.id) : -1;
          if (existingIdx < 0 && !payload.id) {
            const dup = list.find(w => (w.name || '').trim().toLowerCase() === payload.name.toLowerCase());
            if (dup) {
              return makeJsonResponse({ error: `Workspace name '${payload.name}' already exists` }, 400);
            }
          } else if (existingIdx >= 0) {
            const conflict = list.find((w, i) => i !== existingIdx && (w.name || '').trim().toLowerCase() === payload.name.toLowerCase());
            if (conflict) {
              return makeJsonResponse({ error: `Workspace name '${payload.name}' already exists` }, 400);
            }
          }
          if (payload.isActive) {
            list.forEach(w => w.isActive = false);
          }
          let savedWs;
          if (existingIdx >= 0) {
            list[existingIdx] = { ...list[existingIdx], ...payload, updatedAt: new Date().toISOString() };
            savedWs = list[existingIdx];
          } else if (payload.id) {
            savedWs = { ...payload, updatedAt: new Date().toISOString() };
            list.push(savedWs);
          } else {
            const newId = list.length > 0 ? Math.max(...list.map(w => w.id || 0)) + 1 : 1;
            savedWs = { ...payload, id: newId, updatedAt: new Date().toISOString() };
            list.push(savedWs);
          }
          safeSetItem('ocs.workspaces', JSON.stringify(list));
          return makeJsonResponse(JSON.parse(JSON.stringify(savedWs)));
        }
      }

      if (path === '/api/workspaces/activate' && method === 'POST') {
        const payload = typeof options.body === 'string' ? JSON.parse(options.body) : (options.body || {});
        const wsId = parseInt(payload.id);
        let list = safeGetJSON('ocs.workspaces', []);
        list.forEach(w => { w.isActive = (w.id === wsId); });
        safeSetItem('ocs.workspaces', JSON.stringify(list));
        return makeJsonResponse({ success: true, id: wsId });
      }

      if (path === '/api/watchlist') {
        if (method === 'GET') {
          const wl = safeGetJSON('ocs.watchlist', []);
          return makeJsonResponse(wl);
        }
        if (method === 'POST') {
          const payload = typeof options.body === 'string' ? JSON.parse(options.body) : (options.body || {});
          let wl = safeGetJSON('ocs.watchlist', []);
          const sym = (payload.symbol || '').toUpperCase().trim();
          const existingIdx = wl.findIndex(item => item.symbol === sym);
          const disp = payload.displayName || payload.display_name || sym;
          const isPred = isPredictionSymbol(sym);
          const defaultCat = isPred ? 'PREDICTIONS' : (isCryptoSymbol(sym) ? 'CRYPTO' : 'STOCKS');
          const defaultSrc = isPred ? (sym.startsWith('KALSHI:') || sym.startsWith('KL:') ? 'KALSHI' : 'POLYMARKET') : (isCryptoSymbol(sym) ? 'BINANCE' : 'YAHOO');
          const item = {
            symbol: sym,
            display_name: disp,
            displayName: disp,
            category: (payload.category || defaultCat).toUpperCase(),
            source: (payload.source || defaultSrc).toUpperCase(),
            sort_order: 99
          };
          if (existingIdx >= 0) {
            wl[existingIdx] = { ...wl[existingIdx], ...item };
          } else {
            wl.push(item);
          }
          safeSetItem('ocs.watchlist', JSON.stringify(wl));
          const delList = safeGetJSON('ocs.watchlist_deleted', []).filter(s => String(s || '').toUpperCase() !== sym);
          safeSetJSON('ocs.watchlist_deleted', delList);
          return makeJsonResponse(item);
        }
        if (method === 'DELETE') {
          const sym = (u.searchParams.get('symbol') || '').toUpperCase().trim();
          let wl = safeGetJSON('ocs.watchlist', []);
          wl = wl.filter(item => item.symbol !== sym);
          safeSetItem('ocs.watchlist', JSON.stringify(wl));
          if (sym) {
            const delSet = new Set(safeGetJSON('ocs.watchlist_deleted', []).map(s => String(s || '').toUpperCase()));
            delSet.add(sym);
            safeSetJSON('ocs.watchlist_deleted', Array.from(delSet));
          }
          return makeJsonResponse({ success: true });
        }
      }

      if (path === '/api/watchlist/reorder' && method === 'POST') {
        const payload = typeof options.body === 'string' ? JSON.parse(options.body) : (options.body || {});
        const symbols = payload.symbols || [];
        let wl = safeGetJSON('ocs.watchlist', []);
        const symbolMap = new Map(wl.map(item => [item.symbol, item]));
        const reordered = [];
        for (const sym of symbols) {
          if (symbolMap.has(sym)) {
            reordered.push(symbolMap.get(sym));
            symbolMap.delete(sym);
          }
        }
        for (const rem of symbolMap.values()) {
          reordered.push(rem);
        }
        safeSetItem('ocs.watchlist', JSON.stringify(reordered));
        safeSetItem('ocs.watchlist_order', JSON.stringify(symbols));
        return makeJsonResponse({ success: true });
      }

      if (path === '/api/tickers' && method === 'GET') {
        const wl = safeGetJSON('ocs.watchlist', []);
        const nonBinanceCryptoSet = new Set(['VVVUSDT', 'VVV', 'VENICE', 'DIEMUSDT', 'DIEM', 'DIEMUSD']);
        const predItems = wl.filter(item => isPredictionSymbol(item.symbol));
        const cryptoItems = wl.filter(item => !isPredictionSymbol(item.symbol) && (isCryptoSymbol(item.symbol) || item.source === 'BINANCE') && !nonBinanceCryptoSet.has(item.symbol));
        const specialCryptoItems = wl.filter(item => nonBinanceCryptoSet.has(item.symbol));
        const nonCryptoItems = wl.filter(item => !isPredictionSymbol(item.symbol) && !isCryptoSymbol(item.symbol) && item.source !== 'BINANCE' && !nonBinanceCryptoSet.has(item.symbol));
        const binanceMap = {};
        const specialMap = {};
        const yahooMap = {};
        const predMap = {};

        if (cryptoItems.length > 0) {
          try {
            if (!window._nonBinanceTickerSet) window._nonBinanceTickerSet = new Set();
            const cryptoSyms = Array.from(new Set(cryptoItems.map(i => i.symbol)))
              .filter(s => !window._nonBinanceTickerSet.has(s));
            if (cryptoSyms.length > 0) {
              const binanceUrl = cryptoSyms.length <= 50
                ? `https://api.binance.com/api/v3/ticker/24hr?symbols=${encodeURIComponent(JSON.stringify(cryptoSyms))}`
                : 'https://api.binance.com/api/v3/ticker/24hr';
              let resp = await _nativeFetch(binanceUrl);
              if (resp.status === 400 && cryptoSyms.length <= 50) {
                resp = await _nativeFetch('https://api.binance.com/api/v3/ticker/24hr');
                if (resp.ok) {
                  const fullList = await resp.json();
                  const knownSet = new Set((Array.isArray(fullList) ? fullList : [fullList]).map(t => t?.symbol).filter(Boolean));
                  cryptoSyms.forEach(s => { if (!knownSet.has(s)) window._nonBinanceTickerSet.add(s); });
                  const filtered = (Array.isArray(fullList) ? fullList : [fullList]);
                  const cryptoSymSet = new Set(cryptoSyms);
                  filtered.forEach(t => {
                    if (t && cryptoSymSet.has(t.symbol)) {
                      binanceMap[t.symbol] = {
                        price: parseFloat(t.lastPrice || 0),
                        changePct: parseFloat(t.priceChangePercent || 0),
                        high24h: parseFloat(t.highPrice || 0),
                        low24h: parseFloat(t.lowPrice || 0),
                        volume24h: parseFloat(t.quoteVolume || 0)
                      };
                    }
                  });
                }
              } else if (resp.ok) {
                const resData = await resp.json();
                const allTickers = Array.isArray(resData) ? resData : [resData];
                const cryptoSymSet = new Set(cryptoSyms);
                allTickers.forEach(t => {
                  if (t && cryptoSymSet.has(t.symbol)) {
                    binanceMap[t.symbol] = {
                      price: parseFloat(t.lastPrice || 0),
                      changePct: parseFloat(t.priceChangePercent || 0),
                      high24h: parseFloat(t.highPrice || 0),
                      low24h: parseFloat(t.lowPrice || 0),
                      volume24h: parseFloat(t.quoteVolume || 0)
                    };
                  }
                });
              }
            }
          } catch (e) {
            console.warn('Binance 24hr tickers fetch error in static mode:', e);
          }

          // Bybit spot fallback: tokens that trade on Bybit but not on Binance spot
          // (e.g. MNTUSDT) otherwise showed a null price while their chart worked.
          const unpriced = cryptoItems
            .map(i => i.symbol)
            .filter(s => !binanceMap[s]);
          for (const sym of unpriced.slice(0, 12)) {
            try {
              const bResp = await _nativeFetch(`https://api.bybit.com/v5/market/tickers?category=spot&symbol=${encodeURIComponent(sym)}`);
              if (!bResp.ok) continue;
              const bData = await bResp.json();
              const t = bData && bData.result && bData.result.list && bData.result.list[0];
              if (t && parseFloat(t.lastPrice || 0) > 0) {
                binanceMap[sym] = {
                  price: parseFloat(t.lastPrice || 0),
                  changePct: parseFloat(t.price24hPcnt || 0) * 100,
                  high24h: parseFloat(t.highPrice24h || 0),
                  low24h: parseFloat(t.lowPrice24h || 0),
                  volume24h: parseFloat(t.turnover24h || 0)
                };
              }
            } catch (e) {
              console.warn('Bybit ticker fallback failed for', sym, e);
            }
          }
        }

        if (specialCryptoItems.length > 0) {
          for (const item of specialCryptoItems) {
            if (['VVVUSDT', 'VVV', 'VENICE'].includes(item.symbol)) {
              try {
                const bResp = await _nativeFetch('https://api.bybit.com/v5/market/tickers?category=spot&symbol=VVVUSDT');
                if (bResp.ok) {
                  const bData = await bResp.json();
                  const t = (bData.result && bData.result.list && bData.result.list[0]);
                  if (t) {
                    specialMap[item.symbol] = {
                      price: parseFloat(t.lastPrice || 0),
                      changePct: parseFloat(t.price24hPcnt || 0) * 100,
                      high24h: parseFloat(t.highPrice24h || 0),
                      low24h: parseFloat(t.lowPrice24h || 0),
                      volume24h: parseFloat(t.turnover24h || 0)
                    };
                  }
                }
              } catch (_) {}
            } else if (['DIEMUSDT', 'DIEM', 'DIEMUSD'].includes(item.symbol)) {
              try {
                const dResp = await _nativeFetch('https://api.dexscreener.com/latest/dex/tokens/0xf4d97f2da56e8c3098f3a8d538db630a2606a024');
                if (dResp.ok) {
                  const dData = await dResp.json();
                  const pairs = dData.pairs || [];
                  if (pairs.length > 0) {
                    const best = pairs.reduce((prev, cur) => (parseFloat(cur.liquidity && cur.liquidity.usd || 0) > parseFloat(prev.liquidity && prev.liquidity.usd || 0) ? cur : prev), pairs[0]);
                    const p = parseFloat(best.priceUsd || 0);
                    const chg = parseFloat(best.priceChange && best.priceChange.h24 || 0);
                    specialMap[item.symbol] = {
                      price: p,
                      changePct: chg,
                      high24h: p * (1 + Math.abs(chg) / 200),
                      low24h: p * (1 - Math.abs(chg) / 200),
                      volume24h: parseFloat(best.volume && best.volume.h24 || 0)
                    };
                  }
                }
              } catch (_) {}
            }
          }
        }

        if (nonCryptoItems.length > 0) {
          const CHUNK_SIZE = 30;
          const chunks = [];
          for (let i = 0; i < nonCryptoItems.length; i += CHUNK_SIZE) {
            chunks.push(nonCryptoItems.slice(i, i + CHUNK_SIZE));
          }
          await Promise.all(chunks.map(async (chunk) => {
            try {
              const symbolsStr = chunk.map(i => i.symbol).join(',');
              const yahooUrl = new URL(`/api/yahoo?quote=${encodeURIComponent(symbolsStr)}`, window.location.origin).toString();
              const resp = await _nativeFetch(yahooUrl);
              if (resp.ok) {
                const quotes = await resp.json();
                if (Array.isArray(quotes)) {
                  quotes.forEach(q => {
                    if (q && q.symbol) {
                      yahooMap[q.symbol] = {
                        price: q.price,
                        changePct: q.changePercent,
                        high24h: q.high24h ?? null,
                        low24h: q.low24h ?? null,
                        volume24h: q.volume24h ?? null
                      };
                    }
                  });
                }
              }
            } catch (e) {
              console.warn('Yahoo quote fetch error in static mode:', e);
            }
          }));
        }

        if (predItems.length > 0) {
          try {
            const pSyms = predItems.map(i => i.symbol).join(',');
            const pResp = await _nativeFetch(new URL(`/api/predictions?action=quote&symbols=${encodeURIComponent(pSyms)}`, window.location.origin).toString());
            if (pResp.ok) {
              const pQuotes = await pResp.json();
              if (Array.isArray(pQuotes)) {
                pQuotes.forEach(pq => {
                  if (pq && pq.symbol) {
                    predMap[pq.symbol] = pq;
                    if (pq.predictionMeta) {
                      window.OmniPredictionMeta = window.OmniPredictionMeta || {};
                      window.OmniPredictionMeta[pq.symbol] = pq.predictionMeta;
                    }
                  }
                });
              }
            }
          } catch (e) {
            console.warn('Prediction quotes fetch error in static mode:', e);
          }
        }

        const results = wl.map(item => {
          const sym = item.symbol;
          if (predMap[sym]) {
            return { ...item, ...predMap[sym] };
          }
          if (binanceMap[sym]) {
            return { ...item, ...binanceMap[sym] };
          }
          if (specialMap[sym]) {
            return { ...item, ...specialMap[sym] };
          }
          if (yahooMap[sym]) {
            return { ...item, ...yahooMap[sym] };
          }
          const customKey = findDatasetKeyForSymbol(sym);
          const custom = customKey ? safeGetJSON(customKey, null) : null;
          if (Array.isArray(custom) && custom.length >= 2) {
            const lastC = custom[custom.length - 1].close;
            const prevC = custom[custom.length - 2].close;
            const chg = prevC ? ((lastC - prevC) / prevC * 100) : 0;
            return {
              ...item,
              price: lastC,
              changePct: parseFloat(chg.toFixed(2)),
              high24h: custom[custom.length - 1].high,
              low24h: custom[custom.length - 1].low,
              volume24h: custom[custom.length - 1].volume || 0
            };
          }
          return {
            ...item,
            price: null,
            changePct: null,
            high24h: null,
            low24h: null,
            volume24h: null
          };
        });
        return makeJsonResponse(results);
      }

      if (path === '/api/klines' && method === 'GET') {
        const sym = (u.searchParams.get('symbol') || 'BTCUSDT').toUpperCase().trim();
        const interval = u.searchParams.get('interval') || '1h';
        const limit = parseInt(u.searchParams.get('limit') || '400');
        const endTime = u.searchParams.get('endTime') || u.searchParams.get('end_time') || null;

        // Check custom dataset (without duplicating interval-less copies)
        const dsKey = findDatasetKeyForSymbol(sym, interval);
        let customCandles = dsKey ? safeGetJSON(dsKey, null) : null;
        if (Array.isArray(customCandles) && customCandles.length > 0) {
          if (endTime) {
            const endSec = Math.floor(parseInt(endTime, 10) / 1000);
            customCandles = customCandles.filter(c => c && c.time <= endSec);
          }
          return makeJsonResponse({
            symbol: sym,
            interval: interval,
            source: 'CUSTOM_DB',
            candles: customCandles.slice(-limit)
          });
        }

        // Prediction Markets (Polymarket / Kalshi) via /api/predictions
        if (isPredictionSymbol(sym)) {
          const pUrl = new URL(
            `/api/predictions?action=klines&symbol=${encodeURIComponent(sym)}&interval=${encodeURIComponent(interval)}&limit=${encodeURIComponent(limit)}${endTime ? '&endTime=' + encodeURIComponent(endTime) : ''}`,
            window.location.origin
          ).toString();
          const pResp = await _nativeFetch(pUrl);
          if (!pResp.ok) throw new Error(`Predictions proxy error: ${pResp.status}`);
          return makeJsonResponse(await pResp.json());
        }

        // Crypto with automatic fallback chain (Binance -> Yahoo Proxy)
        if (isCryptoSymbol(sym)) {
          let candles = null;
          let source = 'BINANCE';
          let anyProviderOk = false;
          let lastOkSource = null;

          // 1. Try Binance Direct
          try {
            const binanceTf = BINANCE_INTERVAL_MAP[interval] || '1h';
            if ((interval === '5d' || interval === '5D') && !endTime) {
              // Fetch up to 3 batches of 1000 daily candles from Binance (3000 daily = 600 5D candles, 8+ years)
              let allRaw = [];
              let curEnd = null;
              for (let b = 0; b < 3; b++) {
                let bUrl = `https://api.binance.com/api/v3/klines?symbol=${encodeURIComponent(sym)}&interval=1d&limit=1000`;
                if (curEnd) bUrl += `&endTime=${curEnd}`;
                const bResp = await _nativeFetch(bUrl);
                if (!bResp.ok) break;
                const bData = await bResp.json();
                if (Array.isArray(bData)) {
                  anyProviderOk = true;
                  lastOkSource = lastOkSource || 'BINANCE';
                }
                if (!Array.isArray(bData) || bData.length === 0) break;
                allRaw = [...bData, ...allRaw];
                if (bData.length < 1000) break;
                curEnd = bData[0][0] - 1;
              }
              if (allRaw.length > 0) {
                candles = allRaw.map(k => ({
                  time: Math.floor(k[0] / 1000),
                  open: parseFloat(k[1]),
                  high: parseFloat(k[2]),
                  low: parseFloat(k[3]),
                  close: parseFloat(k[4]),
                  volume: parseFloat(k[5])
                }));
                source = 'BINANCE';
              }
            } else {
              const bLimit = 1000;
              let binanceUrl = `https://api.binance.com/api/v3/klines?symbol=${encodeURIComponent(sym)}&interval=${binanceTf}&limit=${bLimit}`;
              if (endTime) {
                binanceUrl += `&endTime=${encodeURIComponent(endTime)}`;
              }
              const resp = await _nativeFetch(binanceUrl);
              if (resp.ok) {
                const raw = await resp.json();
                if (Array.isArray(raw)) {
                  anyProviderOk = true;
                  lastOkSource = lastOkSource || 'BINANCE';
                  if (raw.length > 0) {
                    candles = raw.map(k => ({
                      time: Math.floor(k[0] / 1000),
                      open: parseFloat(k[1]),
                      high: parseFloat(k[2]),
                      low: parseFloat(k[3]),
                      close: parseFloat(k[4]),
                      volume: parseFloat(k[5])
                    }));
                    source = 'BINANCE';
                  }
                }
              }
            }
          } catch (e) {
            console.warn(`Binance klines failed for ${sym}, attempting fallback...`, e);
          }

          // 2. Fallback to Bybit spot (tokens not listed on Binance spot, e.g. VVVUSDT)
          if (!candles || candles.length === 0) {
            try {
              const bybitTf = BYBIT_INTERVAL_MAP[interval] || '60';
              let bybitUrl = `https://api.bybit.com/v5/market/kline?category=spot&symbol=${encodeURIComponent(sym)}&interval=${bybitTf}&limit=${Math.min(Math.max(limit || 500, 10), 1000)}`;
              if (endTime) bybitUrl += `&end=${encodeURIComponent(endTime)}`;
              const bResp = await _nativeFetch(bybitUrl);
              if (bResp && bResp.ok) {
                const bData = await bResp.json();
                if (bData && bData.retCode === 0 && bData.result && Array.isArray(bData.result.list)) {
                  anyProviderOk = true;
                  lastOkSource = lastOkSource || 'BYBIT';
                }
                const list = (bData && bData.result && bData.result.list) || [];
                if (list.length > 0) {
                  candles = list.map(k => ({
                    time: Math.floor(parseInt(k[0]) / 1000),
                    open: parseFloat(k[1]),
                    high: parseFloat(k[2]),
                    low: parseFloat(k[3]),
                    close: parseFloat(k[4]),
                    volume: parseFloat(k[5])
                  })).reverse();
                  source = 'BYBIT';
                }
              }
            } catch (e) {
              console.warn(`Bybit klines failed for ${sym}:`, e);
            }
          }

          // 3. Fallback to Binance USDⓈ-M perpetual futures (perp-only listings)
          if (!candles || candles.length === 0) {
            try {
              const futTf = FUTURES_INTERVAL_MAP[interval] || '1h';
              let futUrl = `https://fapi.binance.com/fapi/v1/klines?symbol=${encodeURIComponent(sym)}&interval=${futTf}&limit=${Math.min(Math.max(limit || 500, 10), 1000)}`;
              if (endTime) futUrl += `&endTime=${encodeURIComponent(endTime)}`;
              const fResp = await _nativeFetch(futUrl);
              if (fResp && fResp.ok) {
                const fRaw = await fResp.json();
                if (Array.isArray(fRaw)) {
                  anyProviderOk = true;
                  lastOkSource = lastOkSource || 'BINANCE_FUTURES';
                  if (fRaw.length > 0) {
                    candles = fRaw.map(k => ({
                      time: Math.floor(k[0] / 1000),
                      open: parseFloat(k[1]),
                      high: parseFloat(k[2]),
                      low: parseFloat(k[3]),
                      close: parseFloat(k[4]),
                      volume: parseFloat(k[5])
                    }));
                    source = 'BINANCE_FUTURES';
                  }
                }
              }
            } catch (e) {
              console.warn(`Binance futures klines failed for ${sym}:`, e);
            }
          }

          // 4. Fallback to Yahoo Finance Proxy (/api/yahoo)
          if (!candles || candles.length === 0) {
            try {
              const yfSym = cryptoToYahooSymbol(sym);
              let yahooUrl = new URL(`/api/yahoo?symbol=${encodeURIComponent(yfSym)}&interval=${encodeURIComponent(interval)}`, window.location.origin).toString();
              if (endTime) {
                const endSec = Math.floor(parseInt(endTime) / 1000);
                yahooUrl += `&period2=${endSec}`;
              }
              const yahooResp = await _nativeFetch(yahooUrl);
              if (yahooResp.ok) {
                const yahooData = await yahooResp.json();
                if (yahooData && Array.isArray(yahooData.candles)) {
                  anyProviderOk = true;
                  lastOkSource = lastOkSource || 'YAHOO_FALLBACK';
                }
                if (yahooData.candles && yahooData.candles.length > 0) {
                  candles = yahooData.candles.map(c => ({
                    time: c[0],
                    open: c[1],
                    high: c[2],
                    low: c[3],
                    close: c[4],
                    volume: c[5]
                  }));
                  source = 'YAHOO_FALLBACK';
                }
              }
            } catch (e) {
              console.warn(`Yahoo fallback failed for ${sym}:`, e);
            }
          }

          if (candles && candles.length > 0) {
            if (AGGREGATABLE_SOURCES.includes(source)) {
              candles = aggregateCandles(candles, interval);
            }
            const returnLimit = Math.max(limit, 1000);
            return makeJsonResponse({
              symbol: sym,
              interval: interval,
              source: source,
              candles: candles.slice(-returnLimit)
            });
          }

          if (endTime && anyProviderOk) {
            return makeJsonResponse({
              symbol: sym,
              interval: interval,
              source: lastOkSource || 'BINANCE',
              candles: [],
              endOfHistory: true
            });
          }

          throw new Error(`Data fetch failed for ${sym} across all data providers (Binance spot, Bybit, Binance Futures & Yahoo proxy)`);
        }

        // Stocks / Forex / Commodities via /api/yahoo serverless proxy
        let yahooUrl = new URL(`/api/yahoo?symbol=${encodeURIComponent(sym)}&interval=${encodeURIComponent(interval)}`, window.location.origin).toString();
        if (endTime) {
          const endSec = Math.floor(parseInt(endTime) / 1000);
          yahooUrl += `&period2=${endSec}`;
        }
        const yahooResp = await _nativeFetch(yahooUrl);
        if (!yahooResp.ok) {
          throw new Error(`Yahoo proxy error: ${yahooResp.status}`);
        }
        const yahooData = await yahooResp.json();
        let candles = (yahooData.candles || []).map(c => ({
          time: c[0],
          open: c[1],
          high: c[2],
          low: c[3],
          close: c[4],
          volume: c[5]
        }));
        // api/yahoo already aggregates grouped intervals (4h, 3d, 5d, 2w, 3M, 6M, 1y).
        // aggregateCandles will safely pass through via avgStep guard.
        candles = aggregateCandles(candles, interval);
        const returnLimit = Math.max(limit, 1000);
        return makeJsonResponse({
          symbol: sym,
          interval: interval,
          source: 'YAHOO',
          candles: candles.slice(-returnLimit),
          meta: yahooData.meta
        });
      }

      if (path === '/api/orderbook' && method === 'GET') {
        const sym = (u.searchParams.get('symbol') || 'BTCUSDT').toUpperCase().trim();
        const limit = parseInt(u.searchParams.get('limit') || '1000');

        const fetchFuturesWalls = async () => {
          try {
            const fResp = await _nativeFetch(`https://fapi.binance.com/fapi/v1/depth?symbol=${encodeURIComponent(sym)}&limit=1000`);
            if (fResp.ok) {
              const fRaw = await fResp.json();
              const fBids = (fRaw.bids || []).map(b => [parseFloat(b[0]), parseFloat(b[1])]);
              const fAsks = (fRaw.asks || []).map(a => [parseFloat(a[0]), parseFloat(a[1])]);
              if (fBids.length && fAsks.length) {
                const topB = [...fBids].sort((a, b) => (b[0] * b[1]) - (a[0] * a[1])).slice(0, 24);
                const topA = [...fAsks].sort((a, b) => (b[0] * b[1]) - (a[0] * a[1])).slice(0, 24);
                return {
                  source: 'BINANCE_FUTURES',
                  bestBid: fBids[0][0],
                  bestAsk: fAsks[0][0],
                  totalBidUsd: Math.round(fBids.reduce((s, b) => s + b[0] * b[1], 0) * 100) / 100,
                  totalAskUsd: Math.round(fAsks.reduce((s, a) => s + a[0] * a[1], 0) * 100) / 100,
                  bidWalls: topB.map(([p, q]) => ({ price: p, qty: q, usd: Math.round(p * q * 100) / 100 })),
                  askWalls: topA.map(([p, q]) => ({ price: p, qty: q, usd: Math.round(p * q * 100) / 100 })),
                  bids: fBids.slice(0, 1000),
                  asks: fAsks.slice(0, 1000),
                  rawBids: fBids,
                  rawAsks: fAsks
                };
              }
            }
          } catch (e) {}
          return null;
        };

        const attachFuturesWalls = (obData, futWalls) => {
          if (!futWalls) return obData;
          obData.futuresWalls = {
            source: futWalls.source,
            bestBid: futWalls.bestBid,
            bestAsk: futWalls.bestAsk,
            totalBidUsd: futWalls.totalBidUsd,
            totalAskUsd: futWalls.totalAskUsd,
            bidWalls: futWalls.bidWalls,
            askWalls: futWalls.askWalls,
            bids: futWalls.bids,
            asks: futWalls.asks
          };
          return obData;
        };

        if (isPredictionSymbol(sym)) {
          const obUrl = new URL(`/api/predictions?action=orderbook&symbol=${encodeURIComponent(sym)}&limit=${encodeURIComponent(limit)}`, window.location.origin).toString();
          const obResp = await _nativeFetch(obUrl);
          if (obResp.ok) {
            return makeJsonResponse(await obResp.json());
          }
        }

        if (isCryptoSymbol(sym)) {
          const futPromise = limit >= 100 ? fetchFuturesWalls() : Promise.resolve(null);
          try {
            const bLimit = limit >= 500 ? 1000 : 500;
            const resp = await _nativeFetch(`https://api.binance.com/api/v3/depth?symbol=${encodeURIComponent(sym)}&limit=${bLimit}`);
            if (resp.ok) {
              const raw = await resp.json();
              const bids = (raw.bids || []).map(b => [parseFloat(b[0]), parseFloat(b[1])]);
              const asks = (raw.asks || []).map(a => [parseFloat(a[0]), parseFloat(a[1])]);
              const obData = analyzeOrderbook(sym, bids, asks, 'BINANCE');
              return makeJsonResponse(attachFuturesWalls(obData, await futPromise));
            }
          } catch (e) {
            console.warn('Binance depth error in static mode:', e);
          }

          // Bybit spot depth (tokens not listed on Binance spot, e.g. VVVUSDT)
          try {
            const byResp = await _nativeFetch(`https://api.bybit.com/v5/market/orderbook?category=spot&symbol=${encodeURIComponent(sym)}&limit=200`);
            if (byResp.ok) {
              const byRaw = await byResp.json();
              const byRes = (byRaw && byRaw.result) || {};
              if (Array.isArray(byRes.b) && byRes.b.length > 0) {
                const bids = byRes.b.map(b => [parseFloat(b[0]), parseFloat(b[1])]);
                const asks = byRes.a.map(a => [parseFloat(a[0]), parseFloat(a[1])]);
                const obData = analyzeOrderbook(sym, bids, asks, 'BYBIT');
                return makeJsonResponse(attachFuturesWalls(obData, await futPromise));
              }
            }
          } catch (e) {
            console.warn('Bybit depth error in static mode:', e);
          }

          const futOnly = await futPromise;
          if (futOnly && futOnly.rawBids && futOnly.rawAsks) {
            const obData = analyzeOrderbook(sym, futOnly.rawBids, futOnly.rawAsks, futOnly.source);
            return makeJsonResponse(attachFuturesWalls(obData, futOnly));
          }
        }

        // Synthetic depth
        let mid = 100.0;
        const wlItem = state.watchlist.find(w => w.symbol === sym);
        if (wlItem && wlItem.price) {
          mid = wlItem.price;
        } else {
          for (const p of state.panes) {
            if (p.options.symbol === sym && p.candles.length > 0) {
              mid = p.candles[p.candles.length - 1].close;
              break;
            }
          }
        }
        const step = Math.max(mid * 0.0004, 0.0001);
        const bids = [];
        const asks = [];
        const dec = mid < 1 ? 6 : (mid < 10 ? 4 : 2);
        for (let i = 0; i < 100; i++) {
          bids.push([parseFloat((mid - (i + 1) * step).toFixed(dec)), parseFloat((1.2 + (i % 9) * 1.8 + (i % 12 === 0 ? 15 : 0)).toFixed(3))]);
          asks.push([parseFloat((mid + (i + 1) * step).toFixed(dec)), parseFloat((1.1 + (i % 8) * 1.7 + (i % 13 === 0 ? 14 : 0)).toFixed(3))]);
        }
        return makeJsonResponse(analyzeOrderbook(sym, bids, asks, 'SYNTHETIC'));
      }

      if (path === '/api/drawings') {
        if (method === 'GET') {
          const sym = u.searchParams.get('symbol');
          let result = [];
          if (sym) {
            const raw = localStorage.getItem(`ocs.drawings.${sym.toUpperCase().trim()}`);
            result = raw ? JSON.parse(raw) : [];
          } else {
            for (let i = 0; i < localStorage.length; i++) {
              const key = localStorage.key(i);
              if (key && key.startsWith('ocs.drawings.')) {
                try {
                  const list = safeGetJSON(key, []);
                  result = result.concat(list);
                } catch (e) {}
              }
            }
          }
          return makeJsonResponse(result);
        }
        if (method === 'POST') {
          const payload = typeof options.body === 'string' ? JSON.parse(options.body) : (options.body || {});
          const sym = (payload.symbol || 'BTCUSDT').toUpperCase().trim();
          const key = `ocs.drawings.${sym}`;
          let list = [];
          try {
            list = safeGetJSON(key, []);
          } catch (e) {}
          const savedDrw = {
            id: payload.id || `drw_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
            symbol: sym,
            interval: payload.interval || 'ALL',
            paneIndex: payload.paneIndex || 0,
            toolType: payload.toolType || 'trendline',
            points: payload.points || [],
            style: payload.style || {},
            createdAt: payload.createdAt || new Date().toISOString()
          };
          if (payload.text) savedDrw.text = payload.text;
          if (payload.label) savedDrw.label = payload.label;
          savedDrw.locked = !!(payload.locked ?? savedDrw.style.locked);
          savedDrw.hidden = !!(payload.hidden ?? savedDrw.style.hidden);
          const existingIdx = list.findIndex(d => d.id === savedDrw.id);
          if (existingIdx >= 0) {
            list[existingIdx] = savedDrw;
          } else {
            list.push(savedDrw);
          }
          safeSetItem(key, JSON.stringify(list));
          return makeJsonResponse(savedDrw);
        }
        if (method === 'DELETE') {
          const sym = u.searchParams.get('symbol');
          const id = u.searchParams.get('id');
          let count = 0;
          if (sym) {
            const key = `ocs.drawings.${sym.toUpperCase().trim()}`;
            const raw = localStorage.getItem(key);
            if (raw) {
              const list = JSON.parse(raw);
              count = list.length;
              localStorage.removeItem(key);
            }
          } else if (id) {
            for (let i = 0; i < localStorage.length; i++) {
              const key = localStorage.key(i);
              if (key && key.startsWith('ocs.drawings.')) {
                try {
                  let list = safeGetJSON(key, []);
                  const filtered = list.filter(d => d.id !== id);
                  if (filtered.length !== list.length) {
                    count += (list.length - filtered.length);
                    safeSetItem(key, JSON.stringify(filtered));
                  }
                } catch (e) {}
              }
            }
          }
          return makeJsonResponse({ deleted: count });
        }
      }

      if (path === '/api/scripts') {
        if (method === 'GET') {
          const scripts = safeGetJSON('ocs.scripts', []);
          return makeJsonResponse(scripts);
        }
        if (method === 'POST') {
          const payload = typeof options.body === 'string' ? JSON.parse(options.body) : (options.body || {});
          let scripts = safeGetJSON('ocs.scripts', []);
          let savedScript;
          const scriptName = (payload.name || 'Custom Script').trim();
          const existingIdx = scripts.findIndex(s => (payload.id && s.id === payload.id) || s.name === scriptName);
          if (existingIdx >= 0) {
            savedScript = {
              ...scripts[existingIdx],
              ...payload,
              id: scripts[existingIdx].id,
              updatedAt: new Date().toISOString()
            };
            scripts[existingIdx] = savedScript;
          } else {
            const newId = scripts.length > 0 ? Math.max(...scripts.map(s => s.id || 0)) + 1 : 1;
            savedScript = {
              id: newId,
              name: scriptName,
              overlay: !!payload.overlay,
              code: payload.code || '',
              params: payload.params || {},
              enabled: !!payload.enabled,
              updatedAt: new Date().toISOString()
            };
            scripts.push(savedScript);
          }
          safeSetItem('ocs.scripts', JSON.stringify(scripts));
          return makeJsonResponse(savedScript);
        }
        if (method === 'DELETE') {
          const id = parseInt(u.searchParams.get('id') || '0');
          let scripts = safeGetJSON('ocs.scripts', []);
          scripts = scripts.filter(s => s.id !== id);
          safeSetItem('ocs.scripts', JSON.stringify(scripts));
          return makeJsonResponse({ success: true });
        }
      }

      if (path === '/api/trades') {
        if (method === 'GET') {
          const statusParam = u.searchParams.get('status');
          const symbolParam = u.searchParams.get('symbol');
          let trades = safeGetJSON('ocs.trades', []);
          if (statusParam) {
            trades = trades.filter(t => (t.status || 'OPEN').toUpperCase() === statusParam.toUpperCase());
          }
          if (symbolParam) {
            trades = trades.filter(t => t.symbol === symbolParam.toUpperCase());
          }
          return makeJsonResponse(trades);
        }
        if (method === 'DELETE') {
          const id = parseInt(u.searchParams.get('id') || '0');
          let trades = safeGetJSON('ocs.trades', []);
          trades = trades.filter(t => t.id !== id);
          safeSetItem('ocs.trades', JSON.stringify(trades));
          return makeJsonResponse({ success: true, id });
        }
      }

      if (path === '/api/trades/open' && method === 'POST') {
        const payload = typeof options.body === 'string' ? JSON.parse(options.body) : (options.body || {});
        let trades = safeGetJSON('ocs.trades', []);
        const entryP = parseFloat(payload.entryPrice || 0);
        const sizeUsd = parseFloat(payload.sizeUsd || 1000);
        const qty = entryP > 0 ? parseFloat((sizeUsd / entryP).toFixed(6)) : 0;
        const newId = trades.length > 0 ? Math.max(...trades.map(t => t.id || 0)) + 1 : 1;
        const oType = (payload.orderType || 'MARKET').toUpperCase();
        const side = (payload.side || 'LONG').toUpperCase();
        const normSide = (side === 'BUY' || side === 'LONG') ? 'LONG' : 'SHORT';
        const newTrade = {
          id: newId,
          symbol: (payload.symbol || 'BTCUSDT').toUpperCase(),
          side: normSide,
          order_type: oType,
          status: oType === 'LIMIT' ? 'PENDING' : 'OPEN',
          entry_price: entryP,
          sl_price: payload.slPrice ? parseFloat(payload.slPrice) : null,
          tp_price: payload.tpPrice ? parseFloat(payload.tpPrice) : null,
          size_usd: sizeUsd,
          qty: qty,
          exit_price: null,
          realized_pnl: 0.0,
          exit_reason: null,
          notes: '',
          opened_at: new Date().toISOString(),
          closed_at: null
        };
        trades.unshift(newTrade);
        safeSetItem('ocs.trades', JSON.stringify(trades));
        return makeJsonResponse(newTrade);
      }

      if (path === '/api/trades/activate' && method === 'POST') {
        const payload = typeof options.body === 'string' ? JSON.parse(options.body) : (options.body || {});
        const tradeId = parseInt(payload.id);
        const fillP = parseFloat(payload.fillPrice || 0);
        let trades = safeGetJSON('ocs.trades', []);
        const tr = trades.find(t => t.id === tradeId);
        if (tr) {
          tr.status = 'OPEN';
          if (fillP > 0) {
            const origEntry = parseFloat(tr.entry_price || 0);
            if (origEntry > 0 && fillP !== origEntry) {
              const isLong = (tr.side || 'LONG').toUpperCase() === 'LONG' || (tr.side || '').toUpperCase() === 'BUY';
              const scale = fillP / origEntry;
              if (tr.sl_price) {
                if ((isLong && fillP <= tr.sl_price) || (!isLong && fillP >= tr.sl_price)) {
                  tr.sl_price = parseFloat((tr.sl_price * scale).toFixed(8));
                }
              }
              if (tr.tp_price) {
                if ((isLong && fillP >= tr.tp_price) || (!isLong && fillP <= tr.tp_price)) {
                  tr.tp_price = parseFloat((tr.tp_price * scale).toFixed(8));
                }
              }
            }
            tr.entry_price = fillP;
            if (tr.size_usd > 0) {
              tr.qty = parseFloat((tr.size_usd / fillP).toFixed(6));
            }
          }
          safeSetItem('ocs.trades', JSON.stringify(trades));
        }
        return makeJsonResponse(tr || { success: false });
      }

      if (path === '/api/trades/update_levels' && method === 'POST') {
        const payload = typeof options.body === 'string' ? JSON.parse(options.body) : (options.body || {});
        const tradeId = parseInt(payload.id);
        let trades = safeGetJSON('ocs.trades', []);
        const tr = trades.find(t => t.id === tradeId);
        if (tr) {
          if (payload.entryPrice !== undefined && payload.entryPrice !== null) {
            tr.entry_price = parseFloat(payload.entryPrice);
            if (tr.entry_price > 0 && tr.size_usd > 0) {
              tr.qty = parseFloat((tr.size_usd / tr.entry_price).toFixed(6));
            }
          }
          if (payload.slPrice !== undefined) {
            tr.sl_price = (payload.slPrice !== null && payload.slPrice !== "") ? parseFloat(payload.slPrice) : null;
          }
          if (payload.tpPrice !== undefined) {
            tr.tp_price = (payload.tpPrice !== null && payload.tpPrice !== "") ? parseFloat(payload.tpPrice) : null;
          }
          safeSetItem('ocs.trades', JSON.stringify(trades));
        }
        return makeJsonResponse({ success: !!tr });
      }

      if (path === '/api/trades/close' && method === 'POST') {
        const payload = typeof options.body === 'string' ? JSON.parse(options.body) : (options.body || {});
        const tradeId = parseInt(payload.id);
        const exitP = parseFloat(payload.exitPrice || 0);
        const reason = payload.reason || 'Manual Close';
        let trades = safeGetJSON('ocs.trades', []);
        const tr = trades.find(t => t.id === tradeId);
        if (tr) {
          if (tr.status === 'CLOSED') {
            return makeJsonResponse({ ...tr, already_closed: true });
          }
          tr.status = 'CLOSED';
          tr.exit_price = exitP;
          tr.exit_reason = reason;
          tr.closed_at = new Date().toISOString();
          const isLong = tr.side === 'LONG' || tr.side === 'BUY';
          tr.realized_pnl = parseFloat((isLong ? (exitP - tr.entry_price) * tr.qty : (tr.entry_price - exitP) * tr.qty).toFixed(2));
          safeSetItem('ocs.trades', JSON.stringify(trades));
        }
        return makeJsonResponse(tr || { success: false });
      }

      if (path === '/api/trades/journal' && method === 'POST') {
        const payload = typeof options.body === 'string' ? JSON.parse(options.body) : (options.body || {});
        const tradeId = parseInt(payload.id);
        const setupTag = payload.setupTag || '';
        const notes = payload.notes || '';
        let trades = safeGetJSON('ocs.trades', []);
        const tr = trades.find(t => t.id === tradeId);
        if (tr) {
          tr.setup_tag = setupTag;
          tr.notes = notes;
          safeSetItem('ocs.trades', JSON.stringify(trades));
        }
        return makeJsonResponse(tr || { success: false });
      }

      if (path === '/api/alerts') {
        if (method === 'GET') {
          const sym = u.searchParams.get('symbol');
          let alerts = safeGetJSON('ocs.alerts', []);
          if (sym) {
            alerts = alerts.filter(a => a.symbol === sym.toUpperCase());
          }
          return makeJsonResponse(alerts);
        }
        if (method === 'POST') {
          const payload = typeof options.body === 'string' ? JSON.parse(options.body) : (options.body || {});
          let alerts = safeGetJSON('ocs.alerts', []);
          const newId = alerts.length > 0 ? Math.max(...alerts.map(a => a.id || 0)) + 1 : 1;
          const newAlert = {
            id: newId,
            symbol: (payload.symbol || 'BTCUSDT').toUpperCase(),
            condition: (payload.condition || 'CROSS_ABOVE').toUpperCase(),
            target_price: parseFloat(payload.targetPrice || 0),
            message: payload.message || '',
            alert_type: (payload.alertType || payload.alert_type || 'PRICE').toUpperCase(),
            repeat_mode: (payload.repeatMode || payload.repeat_mode || 'ONCE').toUpperCase(),
            cooldown_sec: parseInt(payload.cooldownSec || payload.cooldown_sec || 60),
            config_json: typeof payload.config === 'object' ? JSON.stringify(payload.config) : (payload.config_json || '{}'),
            active: 1,
            triggered: 0,
            trigger_count: 0,
            triggered_at: null,
            created_at: new Date().toISOString()
          };
          alerts.unshift(newAlert);
          safeSetItem('ocs.alerts', JSON.stringify(alerts));
          return makeJsonResponse(newAlert);
        }
        if (method === 'DELETE') {
          const alertId = parseInt(u.searchParams.get('id') || '0');
          let alerts = safeGetJSON('ocs.alerts', []);
          alerts = alerts.filter(a => a.id !== alertId);
          safeSetItem('ocs.alerts', JSON.stringify(alerts));
          return makeJsonResponse({ success: true });
        }
      }

      if (path === '/api/alerts/trigger' && method === 'POST') {
        const payload = typeof options.body === 'string' ? JSON.parse(options.body) : (options.body || {});
        const alertId = parseInt(payload.id);
        let alerts = safeGetJSON('ocs.alerts', []);
        const alt = alerts.find(a => a.id === alertId);
        if (alt) {
          alt.triggered = 1;
          alt.trigger_count = (alt.trigger_count || 0) + 1;
          alt.triggered_at = new Date().toISOString();
          if ((alt.repeat_mode || 'ONCE').toUpperCase() !== 'REPEAT') {
            alt.active = 0;
          }
          safeSetItem('ocs.alerts', JSON.stringify(alerts));
        }
        return makeJsonResponse({ success: !!alt });
      }

      if (path === '/api/datasets/import' && method === 'POST') {
        const payload = typeof options.body === 'string' ? JSON.parse(options.body) : (options.body || {});
        const sym = (payload.symbol || 'CUSTOM_SET').toUpperCase().trim();
        const interval = (payload.interval || '1d').trim();
        const rawData = payload.data || '';
        const candles = parseClientImportedCandles(rawData);
        const key = `ocs.dataset.${sym}.${interval}`;
        const savedOk = safeSetItem(key, JSON.stringify(candles));
        if (!savedOk) {
          return makeJsonResponse({ error: 'Local storage quota exceeded while saving dataset' }, 507);
        }

        let wl = safeGetJSON('ocs.watchlist', []);
        if (!wl.some(item => item.symbol === sym)) {
          wl.push({
            symbol: sym,
            display_name: payload.displayName || sym,
            category: 'CUSTOM',
            source: 'CUSTOM_DB',
            sort_order: 99
          });
          safeSetItem('ocs.watchlist', JSON.stringify(wl));
        }
        return makeJsonResponse({ symbol: sym, interval: interval, count: candles.length, success: true });
      }

      if (path === '/api/backup' && method === 'GET') {
        const drawings = [];
        const customDatasets = [];
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (k && k.startsWith('ocs.drawings.')) {
            try { drawings.push(...safeGetJSON(k, [])); } catch (e) {}
          } else {
            const dsMeta = parseDatasetStorageKey(k);
            if (dsMeta) {
              try {
                customDatasets.push({
                  symbol: dsMeta.symbol,
                  interval: dsMeta.interval,
                  display_name: dsMeta.symbol,
                  candles: safeGetJSON(k, [])
                });
              } catch (e) {}
            }
          }
        }
        return makeJsonResponse({
          version: '2.0',
          exportedAt: new Date().toISOString(),
          workspaces: safeGetJSON('ocs.workspaces', []),
          drawings,
          scripts: safeGetJSON('ocs.scripts', []),
          trades: safeGetJSON('ocs.trades', []),
          alerts: safeGetJSON('ocs.alerts', []),
          watchlist: safeGetJSON('ocs.watchlist', []),
          customDatasets
        });
      }

      if (path === '/api/restore' && method === 'POST') {
        const payload = typeof options.body === 'string' ? JSON.parse(options.body) : (options.body || {});
        if (!payload || typeof payload !== 'object') {
          return makeJsonResponse({ error: 'Invalid backup payload' }, 400);
        }
        const counts = { workspaces: 0, drawings: 0, scripts: 0, trades: 0, alerts: 0, watchlist: 0, datasets: 0 };
        if (Array.isArray(payload.workspaces)) {
          safeSetItem('ocs.workspaces', JSON.stringify(payload.workspaces));
          counts.workspaces = payload.workspaces.length;
        }
        if (Array.isArray(payload.scripts)) {
          safeSetItem('ocs.scripts', JSON.stringify(payload.scripts));
          counts.scripts = payload.scripts.length;
        }
        if (Array.isArray(payload.trades)) {
          safeSetItem('ocs.trades', JSON.stringify(payload.trades));
          counts.trades = payload.trades.length;
        }
        if (Array.isArray(payload.alerts)) {
          safeSetItem('ocs.alerts', JSON.stringify(payload.alerts));
          counts.alerts = payload.alerts.length;
        }
        if (Array.isArray(payload.watchlist)) {
          safeSetItem('ocs.watchlist', JSON.stringify(payload.watchlist));
          counts.watchlist = payload.watchlist.length;
        }
        if (Array.isArray(payload.drawings)) {
          for (let i = localStorage.length - 1; i >= 0; i--) {
            const k = localStorage.key(i);
            if (k && k.startsWith('ocs.drawings.')) localStorage.removeItem(k);
          }
          const bySym = {};
          payload.drawings.forEach(d => {
            const s = (d.symbol || 'BTCUSDT').toUpperCase();
            if (!bySym[s]) bySym[s] = [];
            bySym[s].push(d);
          });
          Object.keys(bySym).forEach(s => {
            safeSetItem(`ocs.drawings.${s}`, JSON.stringify(bySym[s]));
          });
          counts.drawings = payload.drawings.length;
        }
        if (Array.isArray(payload.customDatasets)) {
          for (let i = localStorage.length - 1; i >= 0; i--) {
            const k = localStorage.key(i);
            if (k && k.startsWith('ocs.dataset.')) localStorage.removeItem(k);
          }
          payload.customDatasets.forEach(ds => {
            if (ds && ds.symbol && Array.isArray(ds.candles)) {
              safeSetItem(`ocs.dataset.${ds.symbol}.${ds.interval || '1d'}`, JSON.stringify(ds.candles));
              counts.datasets++;
            }
          });
        }
        return makeJsonResponse({ success: true, restored: counts });
      }

      if (path === '/api/reset' && method === 'POST') {
        const payload = typeof options.body === 'string' ? JSON.parse(options.body) : (options.body || {});
        if (!payload || payload.confirm !== true || !Array.isArray(payload.categories) || payload.categories.length === 0) {
          return makeJsonResponse({ error: 'Explicit confirm=true and non-empty categories list required' }, 400);
        }
        const validCats = ['drawings', 'trades', 'alerts', 'workspaces', 'watchlist', 'scripts', 'datasets'];
        let cats = payload.categories.map(c => String(c || '').trim().toLowerCase()).filter(Boolean);
        if (cats.includes('all')) cats = validCats.slice();
        const invalid = cats.filter(c => !validCats.includes(c));
        if (invalid.length > 0) {
          return makeJsonResponse({ error: `Unsupported reset category: ${invalid[0]}` }, 400);
        }
        const resetCounts = {};
        const reseeded = [];
        for (const cat of cats) {
          if (cat === 'drawings') {
            let removed = 0;
            for (let i = localStorage.length - 1; i >= 0; i--) {
              const k = localStorage.key(i);
              if (k && k.startsWith('ocs.drawings.')) {
                removed += safeGetJSON(k, []).length;
                localStorage.removeItem(k);
              }
            }
            resetCounts.drawings = removed;
          } else if (cat === 'trades') {
            resetCounts.trades = safeGetJSON('ocs.trades', []).length;
            safeSetItem('ocs.trades', JSON.stringify([]));
          } else if (cat === 'alerts') {
            resetCounts.alerts = safeGetJSON('ocs.alerts', []).length;
            safeSetItem('ocs.alerts', JSON.stringify([]));
          } else if (cat === 'workspaces') {
            resetCounts.workspaces = safeGetJSON('ocs.workspaces', []).length;
            safeSetItem('ocs.workspaces', JSON.stringify(DEFAULT_STATIC_WORKSPACES));
            reseeded.push('workspaces');
          } else if (cat === 'watchlist') {
            resetCounts.watchlist = safeGetJSON('ocs.watchlist', []).length;
            safeSetItem('ocs.watchlist', JSON.stringify(DEFAULT_STATIC_WATCHLIST));
            safeSetItem('ocs.watchlist_seed_version', '2');
            localStorage.removeItem('ocs.watchlist_deleted');
            reseeded.push('watchlist');
          } else if (cat === 'datasets') {
            let removedDs = 0;
            for (let i = localStorage.length - 1; i >= 0; i--) {
              const k = localStorage.key(i);
              if (k && k.startsWith('ocs.dataset.')) {
                localStorage.removeItem(k);
                removedDs++;
              }
            }
            if (!cats.includes('watchlist')) {
              const wl = safeGetJSON('ocs.watchlist', []).filter(w => w.source !== 'CUSTOM_DB');
              safeSetItem('ocs.watchlist', JSON.stringify(wl));
            }
            resetCounts.datasets = removedDs;
          } else if (cat === 'scripts') {
            resetCounts.scripts = safeGetJSON('ocs.scripts', []).length;
            safeSetItem('ocs.scripts', JSON.stringify(DEFAULT_STATIC_SCRIPTS));
            reseeded.push('scripts');
          }
        }
        return makeJsonResponse({ success: true, reset: resetCounts, reseeded });
      }

      if (path === '/api/futures' && method === 'GET') {
        const sym = (u.searchParams.get('symbol') || 'BTCUSDT').toUpperCase().trim();
        const metric = (u.searchParams.get('metric') || 'all').toLowerCase().trim();
        const interval = u.searchParams.get('interval') || '1h';
        const limit = Math.max(10, Math.min(500, parseInt(u.searchParams.get('limit') || '100')));
        const nowTs = Math.floor(Date.now() / 1000);
        const result = { symbol: sym, source: 'BINANCE_FUTURES', interval };

        const secMap = { '1m': 60, '3m': 180, '5m': 300, '15m': 900, '30m': 1800, '1h': 3600, '2h': 7200, '4h': 14400, '6h': 21600, '12h': 43200, '1d': 86400, '1w': 604800 };
        const stepSec = secMap[interval] || 3600;

        // Try direct Binance fetch, with seamless synthetic fallback
        if (metric === 'all' || metric === 'funding') {
          let fundingData = [];
          try {
            const fResp = await _nativeFetch(`https://fapi.binance.com/fapi/v1/fundingRate?symbol=${encodeURIComponent(sym)}&limit=${limit}`);
            if (fResp.ok) {
              const raw = await fResp.json();
              if (Array.isArray(raw) && raw.length > 0) {
                fundingData = raw.map(item => ({
                  time: Math.floor(parseInt(item.fundingTime) / 1000),
                  rate: parseFloat(item.fundingRate || 0),
                  markPrice: parseFloat(item.markPrice || 0)
                }));
              }
            }
          } catch (e) {}

          if (fundingData.length === 0) {
            result.source = 'SYNTHETIC_ESTIMATE';
            const fundingStep = 8 * 3600;
            const startTs = nowTs - (limit * fundingStep);
            for (let i = 0; i < limit; i++) {
              const t = startTs + i * fundingStep;
              const rate = 0.0001 + 0.00015 * Math.sin(i / 6.0);
              fundingData.push({ time: t, rate: parseFloat(rate.toFixed(6)), markPrice: 0 });
            }
          }
          result.funding = fundingData;
        }

        if (metric === 'all' || metric === 'oi' || metric === 'open_interest') {
          let oiData = [];
          try {
            const periodMap = { '1m': '5m', '3m': '5m', '5m': '5m', '15m': '15m', '30m': '30m', '45m': '15m', '1h': '1h', '2h': '2h', '3h': '1h', '4h': '4h', '6h': '6h', '12h': '12h', '1d': '1d', '1D': '1d', '3d': '1d', '3D': '1d', '5d': '1d', '5D': '1d', '1w': '1d', '1W': '1d', '2w': '1d', '2W': '1d', '1M': '1d' };
            const period = periodMap[interval] || periodMap[interval.toLowerCase()] || '1h';
            const oiResp = await _nativeFetch(`https://fapi.binance.com/futures/data/openInterestHist?symbol=${encodeURIComponent(sym)}&period=${period}&limit=${limit}`);
            if (oiResp.ok) {
              const raw = await oiResp.json();
              if (Array.isArray(raw) && raw.length > 0) {
                oiData = raw.map(item => ({
                  time: Math.floor(parseInt(item.timestamp) / 1000),
                  oi: parseFloat(item.sumOpenInterest || 0),
                  oiValue: parseFloat(item.sumOpenInterestValue || 0)
                }));
              }
            }
          } catch (e) {}

          if (oiData.length === 0) {
            result.source = 'SYNTHETIC_ESTIMATE';
            const startTs = nowTs - (limit * stepSec);
            const baseOi = sym.includes('BTC') ? 20000 : (sym.includes('ETH') ? 150000 : 500000);
            for (let i = 0; i < limit; i++) {
              const t = startTs + i * stepSec;
              const oiVal = baseOi * (1.0 + 0.15 * Math.sin(i / 8.0) + 0.05 * Math.cos(i / 3.0));
              const usdVal = oiVal * (sym.includes('BTC') ? 65000 : (sym.includes('ETH') ? 3500 : 100));
              oiData.push({ time: t, oi: parseFloat(oiVal.toFixed(2)), oiValue: parseFloat(usdVal.toFixed(2)) });
            }
          }
          result.openInterest = oiData;
        }

        if (metric === 'all' || metric === 'ls_ratio' || metric === 'long_short') {
          let lsData = [];
          try {
            const periodMap = { '1m': '5m', '3m': '5m', '5m': '5m', '15m': '15m', '30m': '30m', '45m': '15m', '1h': '1h', '2h': '2h', '3h': '1h', '4h': '4h', '6h': '6h', '12h': '12h', '1d': '1d', '1D': '1d', '3d': '1d', '3D': '1d', '5d': '1d', '5D': '1d', '1w': '1d', '1W': '1d', '2w': '1d', '2W': '1d', '1M': '1d' };
            const period = periodMap[interval] || periodMap[interval.toLowerCase()] || '1h';
            const lsResp = await _nativeFetch(`https://fapi.binance.com/futures/data/topLongShortAccountRatio?symbol=${encodeURIComponent(sym)}&period=${period}&limit=${limit}`);
            if (lsResp.ok) {
              const raw = await lsResp.json();
              if (Array.isArray(raw) && raw.length > 0) {
                lsData = raw.map(item => ({
                  time: Math.floor(parseInt(item.timestamp) / 1000),
                  longPct: parseFloat(item.longAccount || 0.5),
                  shortPct: parseFloat(item.shortAccount || 0.5),
                  ratio: parseFloat(item.longShortRatio || 1.0)
                }));
              }
            }
          } catch (e) {}

          if (lsData.length === 0) {
            result.source = 'SYNTHETIC_ESTIMATE';
            const startTs = nowTs - (limit * stepSec);
            for (let i = 0; i < limit; i++) {
              const t = startTs + i * stepSec;
              const ratio = 1.20 + 0.25 * Math.sin(i / 10.0);
              const longPct = ratio / (ratio + 1.0);
              const shortPct = 1.0 - longPct;
              lsData.push({
                time: t,
                longPct: parseFloat(longPct.toFixed(4)),
                shortPct: parseFloat(shortPct.toFixed(4)),
                ratio: parseFloat(ratio.toFixed(4))
              });
            }
          }
          result.longShortRatio = lsData;
        }

        return makeJsonResponse(result);
      }

      if (path === '/api/onchain/btc-lth-inflation') {
        const forceRefresh = u.searchParams.get('refresh') === '1';
        const cacheKey = 'ocs.onchain.btc_lth_v1';
        const nowSec = Math.floor(Date.now() / 1000);
        const ttlSec = 12 * 3600;
        const cached = safeGetJSON(cacheKey, null);
        if (!forceRefresh && cached && Array.isArray(cached.points) && cached.points.length > 0 && cached.source !== 'BGEOMETRICS_SNAPSHOT' && (nowSec - (cached.updatedAt || 0)) < ttlSec) {
          return makeJsonResponse({
            ok: true,
            symbol: 'BTC',
            source: 'BGEOMETRICS_CACHE',
            stale: false,
            updatedAt: cached.updatedAt,
            count: cached.points.length,
            points: cached.points
          });
        }

        // 1. Try Vercel Serverless proxy (/api/onchain/btc-lth-inflation) first (CDN cached, avoids browser CORS/IP rate-limit)
        try {
          const proxyResp = await _nativeFetch(input, options);
          if (proxyResp && proxyResp.ok) {
            const ct = (proxyResp.headers.get('content-type') || '').toLowerCase();
            if (ct.includes('application/json')) {
              const pData = await proxyResp.json();
              if (pData && pData.ok && Array.isArray(pData.points) && pData.points.length > 0) {
                if (pData.source !== 'BGEOMETRICS_SNAPSHOT') {
                  safeSetJSON(cacheKey, { updatedAt: pData.updatedAt || nowSec, source: pData.source || 'BGEOMETRICS', points: pData.points });
                }
                return makeJsonResponse(pData);
              }
            }
          }
        } catch (_) {}

        // 2. Try direct BGeometrics API from browser
        let lastErr = 'BGeometrics upstream error';
        try {
          const [lthR, supR, issR] = await Promise.all([
            _nativeFetch('https://api.bitcoin-data.com/v1/long-term-hodler-supply-btc'),
            _nativeFetch('https://api.bitcoin-data.com/v1/supply-current'),
            _nativeFetch('https://api.bitcoin-data.com/v1/btc-issued')
          ]);
          if (!lthR.ok || !supR.ok || !issR.ok) {
            throw new Error(`BGeometrics HTTP ${lthR.status}/${supR.status}/${issR.status}`);
          }
          const [lthArr, supArr, issArr] = await Promise.all([lthR.json(), supR.json(), issR.json()]);
          const byDate = new Map();
          for (const row of (Array.isArray(lthArr) ? lthArr : [])) {
            if (row && row.d && row.unixTs != null && row.longTermHodlerSupplyBtc != null) {
              byDate.set(row.d, { time: Number(row.unixTs), date: String(row.d), lthSupply: Number(row.longTermHodlerSupplyBtc) });
            }
          }
          for (const row of (Array.isArray(supArr) ? supArr : [])) {
            const pt = row && row.d ? byDate.get(row.d) : null;
            if (pt && row.supplyCurrent != null) pt.supplyCurrent = Number(row.supplyCurrent);
          }
          for (const row of (Array.isArray(issArr) ? issArr : [])) {
            const pt = row && row.d ? byDate.get(row.d) : null;
            if (pt && row.btcIssued != null) pt.btcIssued = Number(row.btcIssued);
          }
          const points = Array.from(byDate.values())
            .filter(pt => pt.lthSupply > 0 && pt.supplyCurrent > 0 && pt.btcIssued != null)
            .sort((a, b) => a.time - b.time);
          if (points.length === 0) throw new Error('Empty BGeometrics merged dataset');
          safeSetJSON(cacheKey, { updatedAt: nowSec, source: 'BGEOMETRICS', points });
          return makeJsonResponse({
            ok: true,
            symbol: 'BTC',
            source: 'BGEOMETRICS',
            stale: false,
            updatedAt: nowSec,
            count: points.length,
            points
          });
        } catch (err) {
          lastErr = err?.message || lastErr;
        }

        // 3. Fallback to stale localStorage cache
        if (cached && Array.isArray(cached.points) && cached.points.length > 0) {
          return makeJsonResponse({
            ok: true,
            symbol: 'BTC',
            source: 'BGEOMETRICS_STALE_CACHE',
            stale: true,
            updatedAt: cached.updatedAt || nowSec,
            count: cached.points.length,
            points: cached.points,
            warning: lastErr
          });
        }

        // 4. Fallback to bundled static historical snapshot (/data/btc_lth_daily.json)
        try {
          const snapResp = await _nativeFetch('/data/btc_lth_daily.json');
          if (snapResp && snapResp.ok) {
            const snap = await snapResp.json();
            if (snap && Array.isArray(snap.points) && snap.points.length > 0) {
              return makeJsonResponse({
                ok: true,
                symbol: 'BTC',
                source: 'BGEOMETRICS_SNAPSHOT',
                stale: true,
                updatedAt: snap.updatedAt || nowSec,
                count: snap.points.length,
                points: snap.points,
                warning: lastErr
              });
            }
          }
        } catch (_) {}

        return makeJsonResponse({ ok: false, symbol: 'BTC', source: 'UNAVAILABLE', points: [], error: lastErr });
      }

      return makeJsonResponse({ error: `Not found in static mode: ${path}` }, 404);
    } catch (e) {
      console.error(`Static mode error handling ${path}:`, e);
      return makeJsonResponse({ error: e.message }, 502);
    }
  }

  function isLocalOrLanHostname(host) {
    const h = String(host || '').toLowerCase().replace(/^\[|\]$/g, '');
    if (!h) return false;
    if (h === 'localhost' || h === '127.0.0.1' || h === '::1') return true;
    if (h.endsWith('.local')) return true;
    if (/^10\./.test(h) || /^192\.168\./.test(h)) return true;
    if (/^172\.(1[6-9]|2\d|3[01])\./.test(h)) return true;
    if (/^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(h)) return true;
    return false;
  }

  // Probe Backend on Startup
  async function probeBackend() {
    const isLocalHostOrLan = isLocalOrLanHostname(window.location.hostname);
    const badge = document.getElementById('static-mode-badge');

    if (!isLocalHostOrLan) {
      // Vercel / Cloud deployment: Client-Side Engine + Vercel Serverless
      STATIC_MODE = true;
      if (badge) {
        badge.className = 'static-mode-badge cloud-mode';
        badge.innerHTML = '<span class="status-dot"></span> Live';
        badge.title = 'პირდაპირი ეთერი (Live): ბაზრის მონაცემები მოედინება რეალურ დროში, პარამეტრები დაცულია ბრაუზერში';
      }
      seedStaticStorage();
      return;
    }

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 800);
      const resp = await _nativeFetch('/api/status', { signal: controller.signal });
      clearTimeout(timeoutId);
      if (resp.ok) {
        const ct = (resp.headers.get('content-type') || '').toLowerCase();
        if (ct.includes('application/json')) {
          const st = await resp.json();
          STATIC_MODE = !(st && (st.status === 'running' || st.ok === true));
        } else {
          STATIC_MODE = true;
        }
      } else {
        STATIC_MODE = true;
      }
    } catch (e) {
      STATIC_MODE = true;
    }

    if (badge) {
      badge.className = 'static-mode-badge cloud-mode';
      badge.innerHTML = '<span class="status-dot"></span> Live';
      badge.title = STATIC_MODE
        ? 'Live რეჟიმი: ბაზრის ფასები პირდაპირ ეთერშია, მონაცემები ინახება ბრაუზერში'
        : 'Live რეჟიმი: ლოკალური სერვერი დაკავშირებულია';
    }

    if (STATIC_MODE) {
      seedStaticStorage();
    }
  }

  // Network connection listeners
  window.addEventListener('offline', () => {
    const badge = document.getElementById('static-mode-badge');
    if (badge) {
      badge.className = 'static-mode-badge offline-mode';
      badge.innerHTML = '🔴 Offline';
      badge.title = 'ინტერნეტთან კავშირი შეწყვეტილია';
    }
  });

  window.addEventListener('online', () => {
    const badge = document.getElementById('static-mode-badge');
    if (badge) {
      badge.className = 'static-mode-badge cloud-mode';
      badge.innerHTML = '<span class="status-dot"></span> Live';
      badge.title = 'პირდაპირი ეთერი (Live) აქტიურია';
    }
  });

  // Hook global fetch to ensure any /api/ requests use apiFetch
  window.apiFetch = apiFetch;
  window.probeBackend = probeBackend;
  window.fetch = function (input, init) {
    if (typeof input === 'string') {
      if (input.startsWith('/api/') || input.startsWith(window.location.origin + '/api/')) {
        return apiFetch(input, init);
      }
    } else if (typeof Request !== 'undefined' && input instanceof Request) {
      if (input.url.startsWith('/api/') || input.url.startsWith(window.location.origin + '/api/')) {
        return apiFetch(input, init);
      }
    }
    return _nativeFetch(input, init);
  };

  // --- Theme Switcher Management ---
  const THEME_METAS = {
    auto: { name: 'Auto (სისტემური)', icon: '🌓', isAuto: true },
    dark: { name: 'Dark Pro', icon: '🌙', themeColor: '#0b0e14' },
    light: { name: 'Light Pro', icon: '☀️', themeColor: '#ffffff' },
    oled: { name: 'OLED Black', icon: '🖤', themeColor: '#000000' },
    cyberpunk: { name: 'Cyberpunk', icon: '⚡', themeColor: '#070b19' },
    bloomberg: { name: 'Bloomberg', icon: '🏛️', themeColor: '#0a1226' },
    emerald: { name: 'Emerald', icon: '🌲', themeColor: '#0f1715' }
  };

  function resolveTheme(themeKey) {
    if (themeKey === 'auto') {
      const prefersLight = typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches;
      return prefersLight ? 'light' : 'dark';
    }
    return THEME_METAS[themeKey] ? themeKey : 'dark';
  }

  function applyAppTheme(themeKey) {
    if (themeKey !== 'auto' && !THEME_METAS[themeKey]) themeKey = 'dark';
    state.currentTheme = themeKey;
    try {
      safeSetItem('ocs.theme', themeKey);
    } catch (e) {}

    const resolvedKey = resolveTheme(themeKey);

    document.body.setAttribute('data-theme', resolvedKey);
    document.body.setAttribute('data-theme-mode', themeKey);

    const metaColorScheme = document.querySelector('meta[name="color-scheme"]');
    if (metaColorScheme) {
      metaColorScheme.setAttribute('content', resolvedKey === 'light' ? 'light' : 'dark');
    }

    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme && THEME_METAS[resolvedKey]?.themeColor) {
      metaTheme.setAttribute('content', THEME_METAS[resolvedKey].themeColor);
    }

    const lblIcon = document.getElementById('lbl-theme-icon');
    const lblName = document.getElementById('lbl-theme-name');
    if (lblIcon) {
      lblIcon.textContent = themeKey === 'auto' ? '🌓' : (THEME_METAS[themeKey]?.icon || '🌙');
    }
    if (lblName) {
      if (themeKey === 'auto') {
        const activeName = resolvedKey === 'light' ? 'Light' : 'Dark';
        lblName.textContent = `Auto (${activeName})`;
      } else {
        lblName.textContent = THEME_METAS[themeKey]?.name || themeKey;
      }
    }

    document.querySelectorAll('#menu-theme-switcher .theme-option').forEach(opt => {
      opt.classList.toggle('active', opt.dataset.theme === themeKey);
    });

    if (state.panes && state.panes.length > 0) {
      state.panes.forEach(p => {
        if (p && typeof p.setTheme === 'function') {
          p.setTheme(resolvedKey);
        }
      });
    }
  }

  let systemThemeWatcherInitialized = false;
  function setupSystemThemeWatcher() {
    if (systemThemeWatcherInitialized) return;
    if (typeof window === 'undefined' || !window.matchMedia) return;
    try {
      const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
      const handleSystemThemeChange = () => {
        if (state.currentTheme === 'auto') {
          applyAppTheme('auto');
        }
      };
      if (mediaQuery.addEventListener) {
        mediaQuery.addEventListener('change', handleSystemThemeChange);
      } else if (mediaQuery.addListener) {
        mediaQuery.addListener(handleSystemThemeChange);
      }
      systemThemeWatcherInitialized = true;
    } catch (e) {
      console.warn('System theme listener error:', e);
    }
  }

  function setupThemeSwitcher() {
    setupSystemThemeWatcher();
    const menuSwitcher = document.getElementById('menu-theme-switcher');
    applyAppTheme(state.currentTheme);
    if (!menuSwitcher) return;

    menuSwitcher.querySelectorAll('.theme-option').forEach(opt => {
      opt.addEventListener('click', (e) => {
        e.stopPropagation();
        const themeKey = opt.dataset.theme;
        if (themeKey) {
          applyAppTheme(themeKey);
          const toastName = themeKey === 'auto'
            ? `ავტომატური (${resolveTheme('auto') === 'light' ? 'Light' : 'Dark'})`
            : (THEME_METAS[themeKey]?.name || themeKey);
          showToast(`თემა: ${toastName}`, 'info', 1800);
        }
        // NOTE: do NOT hide the theme list here — it's a static settings-drawer list now,
        // hiding it made every further theme pick impossible until reload.
      });
    });
  }

  // --- Modern Web Interest-Triggered Educational Tooltips (WCAG 2.1 SC 1.4.13) ---
  function setupRichTooltips() {
    // Only enable rich tooltips on devices with fine pointer (mouse/trackpad) and hover support
    // On touch devices (smartphones/tablets), emulated hover creates sticky tooltips that block the UI
    if (!window.matchMedia || !window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
      return;
    }

    const tooltip = document.getElementById('ocs-rich-tooltip');
    const titleEl = document.getElementById('ocs-tooltip-title');
    const bodyEl = document.getElementById('ocs-tooltip-body');
    if (!tooltip || !titleEl || !bodyEl) return;

    let activeTrigger = null;
    let hideTimer = null;

    function showTooltip(el) {
      if (hideTimer) clearTimeout(hideTimer);
      const title = el.getAttribute('data-tooltip-title');
      const body = el.getAttribute('data-tooltip-body');
      if (!title && !body) return;

      activeTrigger = el;
      titleEl.textContent = title || '';
      titleEl.style.display = title ? 'flex' : 'none';
      bodyEl.textContent = body || '';

      tooltip.classList.remove('hidden');
      tooltip.setAttribute('aria-hidden', 'false');

      const rect = el.getBoundingClientRect();
      const tipW = 280;
      let left = rect.left + rect.width / 2 - tipW / 2;
      let top = rect.bottom + 8;

      if (left < 10) left = 10;
      if (left + tipW > window.innerWidth - 10) {
        left = window.innerWidth - tipW - 10;
      }
      if (top + 120 > window.innerHeight && rect.top > 120) {
        top = Math.max(10, rect.top - 8 - tooltip.offsetHeight);
      }

      tooltip.style.left = `${left}px`;
      tooltip.style.top = `${top}px`;
      tooltip.style.width = `${tipW}px`;
    }

    function scheduleHide() {
      if (hideTimer) clearTimeout(hideTimer);
      hideTimer = setTimeout(() => {
        tooltip.classList.add('hidden');
        tooltip.setAttribute('aria-hidden', 'true');
        activeTrigger = null;
      }, 180);
    }

    document.addEventListener('mouseover', (e) => {
      const trigger = e.target.closest('[data-tooltip-title], [data-tooltip-body]');
      if (trigger) {
        showTooltip(trigger);
      } else if (!e.target.closest('#ocs-rich-tooltip')) {
        scheduleHide();
      }
    });

    document.addEventListener('focusin', (e) => {
      const trigger = e.target.closest('[data-tooltip-title], [data-tooltip-body]');
      if (trigger) showTooltip(trigger);
    });

    document.addEventListener('focusout', (e) => {
      if (!e.relatedTarget || !e.relatedTarget.closest('#ocs-rich-tooltip')) {
        scheduleHide();
      }
    });

    tooltip.addEventListener('mouseenter', () => {
      if (hideTimer) clearTimeout(hideTimer);
    });

    tooltip.addEventListener('mouseleave', () => {
      scheduleHide();
    });

    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        tooltip.classList.add('hidden');
        tooltip.setAttribute('aria-hidden', 'true');
        activeTrigger = null;
      }
    });
  }

  // --- 1. Initialization ---
  async function init() {
    setupSystemThemeWatcher();
    applyAppTheme(state.currentTheme);
    applyAppVersionBadge(document);
    await probeBackend();

    registerServiceWorker();
    setupPwaInstallPrompt();
    setupMobileNavigation();

    setupLayoutGrid();
    setupStudioDrawer();
    setupTopToolbar();
    setupDrawingToolbar();
    setupBottomDock();
    setupStrategyTester();
    setupSidebar();
    setupModals();
    setupResetDataModal();
    setupHorizontalMouseScrollers();
    setupRichTooltips();
    setupKeyboardShortcuts();
    setupTypeOnChart();
    setupMobileSwipeToDismiss();
    setupCloudSync();
    setupHermesAgentBridge();

    // Load initial data in parallel from local SQLite backend or localStorage in Static mode
    await Promise.all([
      loadWatchlist(),
      loadTrades(),
      loadAlerts(),
      loadWorkspaces()
    ]);

    // Start background poller for watchlist tickers & open trades evaluation
    startPollingLoops();

    function syncMaximizeChartBtn() {
      const btn = document.getElementById('btn-maximize-chart');
      const activePane = state.panes[state.activeSlotIndex];
      if (btn) {
        btn.classList.toggle('active', !!(activePane && activePane.mainPaneMaximized));
      }
    }

    function toggleMaximizeMainChart() {
      const activePane = state.panes[state.activeSlotIndex];
      if (!activePane || typeof activePane.toggleMaximizeMainPane !== 'function') return;
      activePane.toggleMaximizeMainPane();
      syncMaximizeChartBtn();
    }

    state._syncMaximizeChartBtn = syncMaximizeChartBtn;
    state._toggleMaximizeMainChart = toggleMaximizeMainChart;

    // Hook global app interface for pro_features.js
    window.OmniStudioApp = {
      state,
      apiFetch,
      safeSetItem,
      safeGetJSON,
      safeSetJSON,
      showToast,
      playAudioPing,
      escapeHtml,
      formatPrice: formatAssetPrice,
      closeStudioDrawer,
      toggleSidebar: (forceCollapsed) => typeof state._toggleSidebar === 'function' ? state._toggleSidebar(forceCollapsed) : false,
      openDockTab: (tab) => {
        if (window.OmniProFeatures?.openDockTab) {
          return window.OmniProFeatures.openDockTab(tab);
        }
        const dock = document.getElementById('bottom-dock');
        if (dock) {
          dock.classList.remove('collapsed');
          if (window.innerWidth <= 900) {
            dock.classList.add('mobile-open');
            document.getElementById('mobile-sheet-backdrop')?.classList.add('active');
          }
        }
        document.querySelectorAll('.dock-tab-btn').forEach(b => b.classList.toggle('active', b.dataset.dock === tab));
        document.querySelectorAll('.dock-panel').forEach(p => p.classList.toggle('active', p.id === `panel-${tab}`));
      },
      loadWatchlist,
      loadTrades,
      updateOpenTradesPnlLive,
      loadAlerts,
      loadWorkspaces,
      toggleMaximizeMainChart,
      openSymbolSearchModal: (opts) => openSymbolSearchModal(opts),
      setLayout: (layout, opts) => setLayout(layout, opts),
      openCreateAlertDialog: (sym, price) => openCreateAlertDialog(sym, price),
      openQuickOrderDialog: (sym, side, price) => openQuickOrderDialog(sym, side, price),
      isPredictionSymbol,
      syncActivePaneHeader: (p) => syncActivePaneHeader(p || state.panes[state.activeSlotIndex]),
      clearCompareSeries: () => {
        const p = state.panes[state.activeSlotIndex];
        if (p && typeof p.clearCompareSeries === 'function') {
          p.clearCompareSeries();
          window.OmniProFeatures?.updateCompareBadge?.();
          showToast('შედარებითი გრაფიკები გასუფთავდა', 'info', 1800);
        }
      },
      switchSymbolOnActivePane: (sym, tf) => {
        const p = state.panes[state.activeSlotIndex];
        if (!p) return;
        const cleanSym = sym ? (isPredictionSymbol(sym) ? normalizePredictionSymbol(sym) : String(sym).toUpperCase().trim()) : '';
        if (tf) p.options.interval = normalizeTimeframe(tf);
        if (cleanSym) {
          switchSymbol(cleanSym);
          if (tf) renderTimeframeBar();
        } else if (tf) {
          switchTimeframe(normalizeTimeframe(tf));
        }
      },
      switchIntervalOnActivePane: (tf) => {
        if (!tf) return;
        switchTimeframe(normalizeTimeframe(tf));
      },
      setChartType: (type) => {
        const activePane = state.panes[state.activeSlotIndex];
        if (!activePane || !type) return;
        activePane.options.chartType = type;
        syncActivePaneHeader(activePane);
    window.OmniProFeatures?.updatePredictionControlsState?.();
        activePane.render();
        saveWorkspacePanesState();
      },
      saveWorkspaceState: () => saveWorkspacePanesState(),
      reloadActivePane: () => {
        const p = state.panes[state.activeSlotIndex];
        if (p) loadPaneData(p, true);
      },
      loadAndRenderCalendar: (force = false) => {
        if (typeof loadAndRenderCalendar === 'function') return loadAndRenderCalendar(force);
      },
      renderPortfolio: () => {
        if (typeof renderPortfolioDashboard === 'function') renderPortfolioDashboard();
      },
      applyAppTheme,
      resolveTheme
    };
    if (window.OmniProFeatures && typeof window.OmniProFeatures.init === 'function') {
      window.OmniProFeatures.init(window.OmniStudioApp);
    }
    if (window.OmniVeniceAI && typeof window.OmniVeniceAI.init === 'function') {
      window.OmniVeniceAI.init(window.OmniStudioApp);
    }

    // Resize on window change
    window.addEventListener('resize', () => {
      state.panes.forEach(p => p && p.resize());
    });
  }

  // --- 2. Multi-Chart Workspace Grid Management ---
  function setupLayoutGrid() {
    const grid = document.getElementById('chart-grid');
    const slotElements = [
      document.getElementById('pane-slot-0'),
      document.getElementById('pane-slot-1'),
      document.getElementById('pane-slot-2'),
      document.getElementById('pane-slot-3')
    ];

    if (Array.isArray(state.panes)) {
      state.panes.forEach(p => {
        if (p && p._drawingSyncTimeout) clearTimeout(p._drawingSyncTimeout);
        if (p && typeof p.destroy === 'function') p.destroy();
      });
    }
    state.panes = [];

    // Create 4 ChartPane instances
    for (let i = 0; i < 4; i++) {
      const cfg = state.paneConfigs[i];
      const pane = new ChartPane(slotElements[i], {
        paneIndex: i,
        symbol: cfg.symbol,
        interval: cfg.interval,
        chartType: cfg.chartType,
        scaleMode: cfg.scaleMode || 'normal',
        theme: (typeof ChartPane !== 'undefined' && ChartPane.THEMES) ? (ChartPane.THEMES[resolveTheme(state.currentTheme)] || ChartPane.THEMES.dark) : undefined,
        showVolume: cfg.showVolume !== undefined ? !!cfg.showVolume : true,
        showVpvr: !!cfg.showVpvr,
        showOrderbookWalls: !!cfg.showOrderbookWalls,
        showTradeLines: true,
        channelExtendInfinite: (() => { try { return localStorage.getItem('ocs.channel_extend_infinite') === '1'; } catch (_) { return false; } })(),
        indicators: cfg.indicators ? structuredClone(cfg.indicators) : []
      });

      // Crosshair sync across panes
      pane.onCrosshairSync = (sourcePane, ch) => {
        if (!state.syncCrosshair || state.layout === '1x1') return;
        if (!sourcePane || !sourcePane.canvas || sourcePane.canvas.clientWidth <= 0 || sourcePane.canvas.clientHeight <= 0) return;

        state.panes.forEach((otherPane, idx) => {
          if (idx !== sourcePane.options.paneIndex && otherPane && otherPane.canvas && otherPane.canvas.clientWidth > 0 && otherPane.canvas.clientHeight > 0) {
            if (!ch || !ch.active) {
              if (otherPane.crosshair && otherPane.crosshair.synced) {
                otherPane.crosshair = { ...otherPane.crosshair, active: false, synced: false };
                otherPane.render();
              }
              return;
            }

            const otherCandles = otherPane.getActiveCandles();
            if (!otherCandles || otherCandles.length === 0) return;

            // Find corresponding bar in other pane by timestamp
            let syncX = -1;
            let bestIdx = -1;

            if (ch.time > 0) {
              const firstTime = otherCandles[0].time;
              const lastTime = otherCandles[otherCandles.length - 1].time;
              const intervalSec = otherCandles.length > 1 ? Math.max(1, otherCandles[1].time - otherCandles[0].time) : 60;

              // Check if ch.time is within reasonable range of otherPane's loaded history
              if (ch.time >= (firstTime - intervalSec * 2) && ch.time <= (lastTime + intervalSec * 2)) {
                let minDiff = Infinity;
                for (let k = 0; k < otherCandles.length; k++) {
                  const diff = Math.abs(otherCandles[k].time - ch.time);
                  if (diff < minDiff) { minDiff = diff; bestIdx = k; }
                }
                if (bestIdx >= 0) {
                  syncX = otherPane.barIndexToX(bestIdx);
                }
              }
            }

            const otherMainH = otherPane._getMainAreaH ? otherPane._getMainAreaH() : otherPane.getChartArea().h;
            const sameSymbol = (sourcePane.options.symbol || '').toUpperCase() === (otherPane.options.symbol || '').toUpperCase();

            // If same symbol, use exact price to derive Y; otherwise keep ch.y
            let syncY = ch.y;
            let syncPrice = ch.price;
            if (sameSymbol && ch.price > 0) {
              syncY = otherPane.priceToY(ch.price, otherPane.getPriceRange(otherPane.getVisibleRange()), otherMainH);
            } else {
              syncPrice = otherPane.yToPrice(ch.y, otherPane.getPriceRange(otherPane.getVisibleRange()), otherMainH);
            }

            otherPane.crosshair = {
              active: true,
              synced: true,
              x: syncX,
              y: syncY,
              barIndex: bestIdx,
              price: syncPrice,
              time: bestIdx >= 0 ? otherCandles[bestIdx].time : ch.time,
              snapped: ch.snapped
            };
            otherPane.render();
          }
        });
      };

      // Auto save drawings to backend SQLite / localStorage & sync sibling panes showing same symbol
      const syncSiblingPaneDrawings = (symUpper, nextDrawings) => {
        if (!Array.isArray(nextDrawings)) return;
        const visCount = state.layout === '1x1' ? 1 : (state.layout === '2x2' ? 4 : 2);
        state.panes.forEach((otherPane, idx) => {
          if (!otherPane || otherPane === pane) return;
          if (idx < visCount && (otherPane.options.symbol || '').toUpperCase() === symUpper) {
            otherPane.setDrawings(nextDrawings);
          }
        });
      };

      pane.onDrawingsUpdated = async (drawings, meta) => {
        renderDrawingTree();
        const sym = (pane.options.symbol || 'BTCUSDT').toUpperCase();
        syncSiblingPaneDrawings(sym, drawings);
        try {
          if (meta && meta.action === 'delete' && meta.id) {
            await apiFetch(`/api/drawings?id=${encodeURIComponent(meta.id)}`, { method: 'DELETE' });
            return;
          }
          if (meta && meta.action === 'clear') {
            await apiFetch(`/api/drawings?symbol=${encodeURIComponent(meta.symbol || sym)}`, { method: 'DELETE' });
            return;
          }
          if (meta && (meta.action === 'add' || meta.action === 'update') && meta.drawing) {
            await apiFetch('/api/drawings', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(meta.drawing)
            });
            return;
          }

          // Debounced batch sync for undo / redo / multiple items
          if (pane._drawingSyncTimeout) clearTimeout(pane._drawingSyncTimeout);
          pane._drawingSyncTimeout = setTimeout(async () => {
            if (pane._destroyed) return;
            const syncList = resolveDrawingSyncList(pane, sym, drawings);
            try {
              const res = await apiFetch(`/api/drawings?symbol=${encodeURIComponent(sym)}`);
              const remoteList = await res.json();
              if (Array.isArray(remoteList)) {
                const currentIds = new Set(syncList.map(d => d.id));
                for (const r of remoteList) {
                  if (!currentIds.has(r.id)) {
                    await apiFetch(`/api/drawings?id=${encodeURIComponent(r.id)}`, { method: 'DELETE' });
                  }
                }
              }
              for (const d of syncList) {
                await apiFetch('/api/drawings', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify(d)
                });
              }
            } catch (err) {
              console.warn('Batch drawing sync error:', err);
            }
          }, 350);
        } catch (err) {
          console.error('Failed to update drawing:', err);
        }
      };

      // Real-time drag-to-modify TP/SL level sync
      pane.onTradeLevelUpdated = async (tradeId, levels) => {
        try {
          await apiFetch('/api/trades/update_levels', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: tradeId, tpPrice: levels.tp_price, slPrice: levels.sl_price })
          });
          playAudioPing('order');
          showToast(`Trade #${tradeId} levels updated: TP ${levels.tp_price ? '$' + levels.tp_price : '--'}, SL ${levels.sl_price ? '$' + levels.sl_price : '--'}`, 'success');
          await loadTrades();
        } catch (e) {
          showToast('Failed to save trade level', 'error');
        }
      };

      // Infinite scroll: fetch older historical candles
      pane.onRequestMoreHistory = async (oldestTime) => {
        if (pane.isLoadingHistory || pane.noMoreHistory) return;
        const reqSym = pane.options.symbol;
        const reqTf = pane.options.interval;
        const reqLoadId = pane._loadReqId || 0;
        pane.isLoadingHistory = true;
        try {
          const endTimeMs = (oldestTime * 1000) - 1;
          const url = `/api/klines?symbol=${encodeURIComponent(reqSym)}&interval=${encodeURIComponent(reqTf)}&limit=400&endTime=${endTimeMs}`;
          const res = await apiFetch(url);
          const data = res && typeof res.json === 'function' ? await res.json() : res;
          if (pane._destroyed || pane.options.symbol !== reqSym || pane.options.interval !== reqTf || (pane._loadReqId || 0) !== reqLoadId) {
            return;
          }
          if (data && Array.isArray(data.candles) && data.candles.length > 0) {
            pane.prependCandles(data.candles);
          } else {
            pane.noMoreHistory = true;
          }
        } catch (err) {
          if (pane._destroyed || pane.options.symbol !== reqSym || pane.options.interval !== reqTf || (pane._loadReqId || 0) !== reqLoadId) {
            return;
          }
          console.warn('Failed to load older historical klines:', err);
          pane.noMoreHistory = true;
        } finally {
          pane.isLoadingHistory = false;
        }
      };

      // Legend indicator settings modal
      pane.onIndicatorSettings = (ind, targetPane) => {
        openIndicatorSettingsDialog(ind, targetPane);
      };
      pane.onIndicatorInfo = (ind) => {
        openIndicatorGuideModal(ind);
      };

      // Save indicators update
      pane.onIndicatorsUpdated = (indicators) => {
        if (state.paneConfigs[i]) {
          state.paneConfigs[i].indicators = indicators;
          saveWorkspacePanesState();
        }
        if (i === state.activeSlotIndex) {
          syncIndicatorModalWithActivePane();
        }
      };

      // Context menu action handler (Add Alert, Buy/Long, Sell/Short)
      pane.onContextMenuAction = (action, price) => {
        if (action === 'add_alert') {
          openCreateAlertDialog(pane.options.symbol, price);
        } else if (action === 'trade_long' || action === 'trade_short') {
          openQuickOrderDialog(pane.options.symbol, action === 'trade_long' ? 'BUY' : 'SELL', price);
        }
      };

      // Reset left toolbar tool when drawing completed
      pane.onToolReset = () => {
        document.querySelectorAll('#drawing-toolbar .tool-btn[data-tool]').forEach(b => b.classList.remove('active'));
        const cursorBtn = document.querySelector('#drawing-toolbar .tool-btn[data-tool="cursor"]');
        if (cursorBtn) cursorBtn.classList.add('active');
        const btnMagnet = document.getElementById('btn-magnet-toggle');
        if (btnMagnet) btnMagnet.classList.toggle('active', !!pane.options.magnetMode);
      };

      // Sync header maximize button when toggled from chart legend
      pane.onMainPaneMaximizeChange = () => {
        if (typeof state._syncMaximizeChartBtn === 'function') {
          state._syncMaximizeChartBtn();
        }
      };

      // Reset replay controls when exitReplay called
      pane.onReplayExit = () => {
        const replayActiveBar = document.getElementById('replay-active-bar');
        if (replayActiveBar) replayActiveBar.classList.add('hidden');
        const btnReplayPlay = document.getElementById('btn-replay-play');
        if (btnReplayPlay) btnReplayPlay.textContent = '▶';
        document.getElementById('btn-replay-toggle')?.classList.remove('active');
        clearInterval(state.replayTimer);
        state.replayTimer = null;
      };

      pane.onActivate = () => {
        setActiveSlot(i);
      };

      // Slot Click Handler to set active pane
      slotElements[i].addEventListener('click', () => {
        setActiveSlot(i);
      });
      slotElements[i].addEventListener('pointerdown', () => {
        if (state.activeSlotIndex !== i) {
          setActiveSlot(i);
        }
      });

      state.panes.push(pane);
    }

    setLayout('1x1', { skipLoad: true });
  }

  function syncActivePaneHeader(activePane) {
    if (!activePane) return;
    const sym = activePane.options.symbol || '';
    const predMeta = window.OmniPredictionMeta?.[sym.toUpperCase()];
    const symEl = document.getElementById('hdr-active-symbol');
    if (symEl) {
      symEl.textContent = sym;
      symEl.title = predMeta?.question ? `${predMeta.question} (${predMeta.yesPct}% Yes)` : sym;
    }
    const mobileSymEl = document.getElementById('lbl-mobile-symbol');
    if (mobileSymEl) mobileSymEl.textContent = sym;
    const wlItem = state.watchlist.find(w => w.symbol === sym);
    const defaultSrc = isPredictionSymbol(sym)
      ? (sym.toUpperCase().startsWith('KALSHI:') ? 'KALSHI' : 'POLYMARKET')
      : (isCryptoSymbol(sym) ? 'BINANCE' : 'YAHOO');
    const source = wlItem?.source || predMeta?.provider || defaultSrc;
    const sourceBadge = document.getElementById('hdr-active-source');
    if (sourceBadge) {
      sourceBadge.textContent = source;
      sourceBadge.title = predMeta?.question || source;
    }

    const ct = activePane.options.chartType || 'candles';
    const lblChartType = document.getElementById('lbl-chart-type');
    if (lblChartType) lblChartType.textContent = ct.toUpperCase();
    document.querySelectorAll('#menu-chart-type button').forEach(b => {
      b.classList.toggle('active', b.dataset.type === ct);
    });
    const orderSym = document.getElementById('order-symbol');
    if (orderSym) orderSym.value = activePane.options.symbol;
    window.OmniProFeatures?.updateCompareBadge?.();
  }

  function setActiveSlot(index, opts = {}) {
    const force = !!(opts && opts.force);
    if (!force && index === state.activeSlotIndex && state._activeSlotInitialized) {
      return;
    }
    state._activeSlotInitialized = true;
    state.activeSlotIndex = index;
    document.querySelectorAll('.chart-pane-slot').forEach((slot, i) => {
      slot.classList.toggle('active', i === index);
    });

    const activePane = state.panes[index];
    if (activePane) {
      syncActivePaneHeader(activePane);
      window.OmniProFeatures?.updatePredictionControlsState?.();
      renderTimeframeBar();

      const btnMagnet = document.getElementById('btn-magnet-toggle');
      if (btnMagnet) btnMagnet.classList.toggle('active', !!activePane.options.magnetMode);
      const btnChExt = document.getElementById('btn-channel-extend-toggle');
      if (btnChExt) btnChExt.classList.toggle('active', !!activePane.options.channelExtendInfinite);
      document.querySelectorAll('#drawing-toolbar .tool-btn[data-tool]').forEach(b => {
        b.classList.toggle('active', b.dataset.tool === (activePane.activeTool || 'cursor'));
      });

      if (activePane.orderbook) {
        updateOrderbookUI(activePane.orderbook);
      } else {
        fetchActiveOrderbook(activePane);
      }

      syncIndicatorModalWithActivePane();
      renderDrawingTree();
      if (typeof state._pushAgentState === 'function') state._pushAgentState();
    }
  }

  // --- Sessions / Workspaces Persistence & Manager ---
  let _saveWsTimeout = null;
  let _saveWsResolve = null;

  function cancelPendingWorkspaceSave() {
    if (_saveWsTimeout) {
      clearTimeout(_saveWsTimeout);
      _saveWsTimeout = null;
    }
    if (_saveWsResolve) {
      const resolvePending = _saveWsResolve;
      _saveWsResolve = null;
      resolvePending(false);
    }
  }

  function buildWorkspaceSnapshot() {
    const layout = state.layout || '1x1';
    const visCount = layout === '1x1' ? 1 : (layout === '2x2' ? 4 : 2);
    const panesData = state.panes.slice(0, visCount).map((p, idx) => {
      const cfg = state.paneConfigs[idx] || {};
      const opts = p?.options || {};
      const inds = Array.isArray(p?.indicators) ? p.indicators : (Array.isArray(cfg.indicators) ? cfg.indicators : []);
      return {
        paneIndex: idx,
        symbol: opts.symbol || cfg.symbol || 'BTCUSDT',
        interval: opts.interval || cfg.interval || '1W',
        chartType: opts.chartType || cfg.chartType || 'candles',
        scaleMode: opts.scaleMode || cfg.scaleMode || 'normal',
        showVolume: opts.showVolume !== undefined ? !!opts.showVolume : (cfg.showVolume !== undefined ? !!cfg.showVolume : true),
        showVpvr: opts.showVpvr !== undefined ? !!opts.showVpvr : !!cfg.showVpvr,
        showOrderbookWalls: opts.showOrderbookWalls !== undefined ? !!opts.showOrderbookWalls : !!cfg.showOrderbookWalls,
        showTradeLines: opts.showTradeLines !== undefined ? !!opts.showTradeLines : (cfg.showTradeLines !== undefined ? !!cfg.showTradeLines : true),
        indicators: JSON.parse(JSON.stringify(inds))
      };
    });

    return {
      layout,
      syncCrosshair: !!state.syncCrosshair,
      syncSymbol: !!state.syncSymbol,
      syncTimeframe: !!state.syncTimeframe,
      panes: panesData
    };
  }

  function serializeWorkspaceSnapshot(snap) {
    if (!snap) return '';
    const normPanes = (snap.panes || []).map((p, idx) => ({
      paneIndex: idx,
      symbol: String(p.symbol || 'BTCUSDT').toUpperCase(),
      interval: String(p.interval || '1W'),
      chartType: String(p.chartType || 'candles'),
      scaleMode: String(p.scaleMode || 'normal'),
      showVolume: !!p.showVolume,
      showVpvr: !!p.showVpvr,
      showOrderbookWalls: !!p.showOrderbookWalls,
      showTradeLines: p.showTradeLines !== undefined ? !!p.showTradeLines : true,
      indicators: (Array.isArray(p.indicators) ? p.indicators : [])
        .filter(ind => ind && ind.enabled !== false)
        .map(ind => ({
          mappingId: ind.mappingId || null,
          type: String(ind.type || '').toUpperCase(),
          name: ind.name || null,
          overlay: ind.overlay !== false,
          hidden: !!ind.hidden,
          params: ind.params || {}
        }))
    }));
    return JSON.stringify({
      layout: snap.layout || '1x1',
      syncCrosshair: !!snap.syncCrosshair,
      syncSymbol: !!snap.syncSymbol,
      syncTimeframe: !!snap.syncTimeframe,
      panes: normPanes
    });
  }

  function updateWorkspaceDirtyState() {
    if (state._isApplyingWorkspace) {
      state.wsDirty = false;
    } else if (state._savedWorkspaceFingerprint === null) {
      state.wsDirty = false;
    } else {
      const curFp = serializeWorkspaceSnapshot(buildWorkspaceSnapshot());
      state.wsDirty = (curFp !== state._savedWorkspaceFingerprint);
    }

    const showUnsaved = !!(state.wsDirty && !state.wsAutoSave);
    const hdrBar = document.getElementById('ws-dirty-header-bar');
    const hdrLbl = document.getElementById('lbl-hdr-dirty-ws');
    if (hdrBar) hdrBar.classList.toggle('hidden', !showUnsaved);
    if (hdrLbl) hdrLbl.textContent = state.activeWorkspaceName || 'Workspace';

    const dirtyBadge = document.getElementById('ws-dirty-badge');
    if (dirtyBadge) dirtyBadge.classList.toggle('hidden', !showUnsaved);

    const btnDrawerSave = document.getElementById('btn-ws-save-current');
    if (btnDrawerSave) btnDrawerSave.classList.toggle('is-ws-dirty', showUnsaved);

    const btnDrawerRevert = document.getElementById('btn-ws-revert');
    if (btnDrawerRevert) btnDrawerRevert.classList.toggle('hidden', !showUnsaved);

    const btnSbSave = document.getElementById('btn-sb-ws-save');
    if (btnSbSave) btnSbSave.classList.toggle('is-ws-dirty', showUnsaved);

    const btnSbRevert = document.getElementById('btn-sb-ws-revert');
    if (btnSbRevert) btnSbRevert.classList.toggle('hidden', !showUnsaved);

    const toggleAuto = document.getElementById('toggle-ws-autosave');
    const hintAuto = document.getElementById('lbl-ws-autosave-hint');
    if (toggleAuto) toggleAuto.checked = !!state.wsAutoSave;
    if (hintAuto) {
      hintAuto.textContent = state.wsAutoSave
        ? 'ჩართულია — ყველა ცვლილება ავტომატურად იწერება აქტიურ სესიაში'
        : 'გამორთულია — ექსპერიმენტები არ გადაეწერება სესიას';
    }
  }

  function upsertWorkspaceInList(savedWs) {
    if (!savedWs || !savedWs.id) return;
    const clone = JSON.parse(JSON.stringify(savedWs));
    clone.isActive = true;
    const list = Array.isArray(state.workspacesList) ? state.workspacesList : [];
    list.forEach(w => { w.isActive = false; });
    const idx = list.findIndex(w => w.id === clone.id);
    if (idx >= 0) {
      list[idx] = clone;
    } else {
      list.push(clone);
    }
    state.workspacesList = list;
  }

  async function persistActiveWorkspaceNow() {
    const snap = buildWorkspaceSnapshot();
    const payload = {
      id: state.activeWorkspaceId,
      name: state.activeWorkspaceName || 'Default Pro Workspace',
      ...snap,
      isActive: true
    };
    const resp = await apiFetch('/api/workspaces', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!resp.ok) {
      const errBody = await resp.json().catch(() => ({}));
      throw new Error(errBody.error || `Save failed (${resp.status})`);
    }
    const res = await resp.json();
    const savedId = res?.id || state.activeWorkspaceId;
    const savedName = res?.name || payload.name;
    state.activeWorkspaceId = savedId;
    state.activeWorkspaceName = savedName;
    const label = document.getElementById('active-workspace-label');
    if (label) label.textContent = savedName;

    upsertWorkspaceInList({
      id: savedId,
      name: savedName,
      isActive: true,
      updatedAt: res?.updatedAt || new Date().toISOString(),
      ...snap
    });
    state._savedWorkspaceFingerprint = serializeWorkspaceSnapshot(snap);
    updateWorkspaceDirtyState();
    renderWorkspacesMenu();
    return res;
  }

  function saveWorkspacePanesState(opts = {}) {
    const force = !!opts.force;
    const immediate = !!opts.immediate;
    if (state._isApplyingWorkspace) return Promise.resolve(false);

    updateWorkspaceDirtyState();
    if (!force && !state.wsAutoSave) {
      return Promise.resolve(false);
    }

    cancelPendingWorkspaceSave();
    if (immediate) {
      return persistActiveWorkspaceNow()
        .then(() => true)
        .catch(e => {
          console.error('Save workspace error:', e);
          if (force) showToast(`სესიის შენახვა ვერ მოხერხდა: ${e.message}`, 'error');
          return false;
        });
    }

    return new Promise((resolve) => {
      _saveWsResolve = resolve;
      _saveWsTimeout = setTimeout(async () => {
        _saveWsTimeout = null;
        const finish = _saveWsResolve;
        _saveWsResolve = null;
        if (state._isApplyingWorkspace) return finish ? finish(false) : resolve(false);
        try {
          await persistActiveWorkspaceNow();
          if (finish) finish(true);
        } catch (e) {
          console.warn('Auto-save workspace error:', e);
          if (finish) finish(false);
        }
      }, 300);
    });
  }

  async function switchWorkspace(wsId) {
    cancelPendingWorkspaceSave();
    try {
      await apiFetch('/api/workspaces/activate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: wsId })
      });
      // Always fetch fresh snapshots from storage so switching never uses stale memory
      const resp = await apiFetch('/api/workspaces');
      const freshList = await resp.json();
      if (Array.isArray(freshList) && freshList.length > 0) {
        state.workspacesList = freshList;
      }
      const target = (state.workspacesList || []).find(w => String(w.id) === String(wsId));
      if (!target) {
        showToast('არჩეული სესია ვერ მოიძებნა', 'error');
        return false;
      }
      await applyWorkspace(target);
      renderWorkspacesMenu();
      showToast(`სესია გადაირთო: ${target.name}`, 'info', 2000);
      return true;
    } catch (err) {
      console.error('Switch workspace error:', err);
      showToast('სესიაზე გადართვა ვერ მოხერხდა', 'error');
      return false;
    }
  }

  async function createWorkspaceFromCurrent(rawName) {
    const name = String(rawName || '').trim();
    if (!name) {
      showToast('გთხოვთ შეიყვანოთ სესიის სახელი', 'error');
      return null;
    }
    const existsDup = (state.workspacesList || []).some(
      w => String(w.name || '').trim().toLowerCase() === name.toLowerCase()
    );
    if (existsDup) {
      showToast(`სესია სახელით "${name}" უკვე არსებობს — სცადეთ სხვა სახელი`, 'error', 3000);
      return null;
    }

    // Cancel any pending debounce so the previous session is never overwritten
    cancelPendingWorkspaceSave();
    const snap = buildWorkspaceSnapshot();
    try {
      const resp = await apiFetch('/api/workspaces', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          ...snap,
          isActive: true
        })
      });
      const body = await resp.json();
      if (!resp.ok) {
        throw new Error(body.error || `HTTP ${resp.status}`);
      }
      const listResp = await apiFetch('/api/workspaces');
      const freshList = await listResp.json();
      if (Array.isArray(freshList) && freshList.length > 0) {
        state.workspacesList = freshList;
      } else {
        upsertWorkspaceInList({ id: body.id, name: body.name || name, isActive: true, ...snap });
      }
      state.activeWorkspaceId = body.id;
      state.activeWorkspaceName = body.name || name;
      const label = document.getElementById('active-workspace-label');
      if (label) label.textContent = state.activeWorkspaceName;
      state._savedWorkspaceFingerprint = serializeWorkspaceSnapshot(snap);
      updateWorkspaceDirtyState();
      renderWorkspacesMenu();
      showToast(`ახალი სესია "${state.activeWorkspaceName}" შეიქმნა!`, 'success', 2200);
      return body;
    } catch (err) {
      console.error('Error creating workspace:', err);
      showToast(`სესიის შექმნა ვერ მოხერხდა: ${err.message}`, 'error', 3000);
      return null;
    }
  }

  async function revertActiveWorkspace() {
    cancelPendingWorkspaceSave();
    try {
      const resp = await apiFetch('/api/workspaces');
      const freshList = await resp.json();
      if (Array.isArray(freshList) && freshList.length > 0) {
        state.workspacesList = freshList;
      }
      const saved = (state.workspacesList || []).find(w => String(w.id) === String(state.activeWorkspaceId))
        || (state.workspacesList || []).find(w => w.isActive)
        || state.workspacesList[0];
      if (!saved) return false;
      await applyWorkspace(saved);
      renderWorkspacesMenu();
      showToast(`↩ დაბრუნდა შენახული სესია: ${saved.name}`, 'info', 2000);
      return true;
    } catch (err) {
      console.error('Revert workspace error:', err);
      showToast('სესიის დაბრუნება ვერ მოხერხდა', 'error');
      return false;
    }
  }

  function syncSidebarWorkspaceSelect() {
    const sel = document.getElementById('sb-workspace-select');
    if (!sel) return;
    sel.innerHTML = '';
    (state.workspacesList || []).forEach(ws => {
      const opt = document.createElement('option');
      opt.value = String(ws.id);
      opt.textContent = ws.name || 'Workspace';
      if (ws.id === state.activeWorkspaceId) opt.selected = true;
      sel.appendChild(opt);
    });
  }

  async function applyWorkspace(ws) {
    if (!ws) return;
    cancelPendingWorkspaceSave();
    state._isApplyingWorkspace = true;
    try {
      state.activeWorkspaceId = ws.id;
      state.activeWorkspaceName = ws.name || 'Default Pro Workspace';

      const label = document.getElementById('active-workspace-label');
      if (label) label.textContent = state.activeWorkspaceName;

      state.syncCrosshair = ws.syncCrosshair !== undefined ? !!ws.syncCrosshair : true;
      state.syncSymbol = ws.syncSymbol !== undefined ? !!ws.syncSymbol : false;
      state.syncTimeframe = ws.syncTimeframe !== undefined ? !!ws.syncTimeframe : false;

      const chkCrosshair = document.getElementById('sync-crosshair');
      if (chkCrosshair) chkCrosshair.checked = state.syncCrosshair;
      const chkSymbol = document.getElementById('sync-symbol');
      if (chkSymbol) chkSymbol.checked = state.syncSymbol;
      const chkTF = document.getElementById('sync-tf');
      if (chkTF) chkTF.checked = state.syncTimeframe;

      const wsPanes = Array.isArray(ws.panes) ? ws.panes : [];
      const visCount = (ws.layout || '1x1') === '1x1' ? 1 : ((ws.layout || '1x1') === '2x2' ? 4 : 2);
      const maxSlots = Math.max(4, state.panes.length, state.paneConfigs.length);
      for (let idx = 0; idx < maxSlots; idx++) {
        const p = wsPanes[idx];
        if (p) {
          if (!state.paneConfigs[idx]) state.paneConfigs[idx] = {};
          state.paneConfigs[idx].symbol = p.symbol || 'BTCUSDT';
          state.paneConfigs[idx].interval = p.interval || '1W';
          state.paneConfigs[idx].chartType = p.chartType || 'candles';
          state.paneConfigs[idx].scaleMode = p.scaleMode || 'normal';
          state.paneConfigs[idx].showVolume = p.showVolume !== undefined ? !!p.showVolume : true;
          state.paneConfigs[idx].showVpvr = p.showVpvr !== undefined ? !!p.showVpvr : false;
          state.paneConfigs[idx].showOrderbookWalls = p.showOrderbookWalls !== undefined ? !!p.showOrderbookWalls : false;
          state.paneConfigs[idx].showTradeLines = p.showTradeLines !== undefined ? !!p.showTradeLines : true;
          state.paneConfigs[idx].indicators = JSON.parse(JSON.stringify(Array.isArray(p.indicators) ? p.indicators : []));
        } else {
          // Clear unused/stale slots from previous workspaces
          state.paneConfigs[idx] = {
            symbol: 'BTCUSDT',
            interval: '1W',
            chartType: 'candles',
            scaleMode: 'normal',
            showVolume: true,
            showVpvr: false,
            showOrderbookWalls: false,
            showTradeLines: true,
            indicators: []
          };
        }
      }

      setLayout(ws.layout || '1x1', { skipLoad: true });

      state.panes.forEach((pane, idx) => {
        const cfg = state.paneConfigs[idx];
        if (cfg) {
          const prevSym = pane.options.symbol;
          const prevTf = pane.options.interval;
          pane.options.symbol = cfg.symbol || pane.options.symbol;
          pane.options.interval = cfg.interval || pane.options.interval;
          pane.options.chartType = cfg.chartType || pane.options.chartType;
          pane.options.scaleMode = cfg.scaleMode || pane.options.scaleMode;
          pane.options.showVolume = cfg.showVolume !== undefined ? !!cfg.showVolume : pane.options.showVolume;
          pane.options.showVpvr = cfg.showVpvr !== undefined ? !!cfg.showVpvr : pane.options.showVpvr;
          pane.options.showOrderbookWalls = cfg.showOrderbookWalls !== undefined ? !!cfg.showOrderbookWalls : pane.options.showOrderbookWalls;
          pane.options.showTradeLines = cfg.showTradeLines !== undefined ? !!cfg.showTradeLines : pane.options.showTradeLines;
          pane.options.hideVolume = false;
          pane.options.hideVpvr = false;
          pane.options.hideOrderbookWalls = false;
          pane.indicators = Array.isArray(cfg.indicators) ? JSON.parse(JSON.stringify(cfg.indicators)) : [];
          if (typeof pane.invalidateIndicatorCache === 'function') {
            pane.invalidateIndicatorCache();
          }
          if (idx < visCount) {
            const symOrTfChanged = (prevSym !== pane.options.symbol || prevTf !== pane.options.interval || !pane.candles || pane.candles.length === 0);
            if (!symOrTfChanged && pane.candles?.length) {
              pane.render();
            }
            loadPaneData(pane, symOrTfChanged);
          } else {
            disconnectLiveStream(pane);
            if (typeof pane.setCandles === 'function' && idx >= wsPanes.length) {
              pane._loadedSymbol = null;
              pane._loadedInterval = null;
              pane.setCandles([], true);
            }
          }
        }
      });

      const activePane = state.panes[state.activeSlotIndex] || state.panes[0];
      if (activePane) {
        syncActivePaneHeader(activePane);
        if (typeof window !== 'undefined') window.OmniProFeatures?.updatePredictionControlsState?.();
        document.getElementById('btn-ob-chart-walls')?.classList.toggle('active', !!activePane.options.showOrderbookWalls);
      }
      if (typeof state._syncMaximizeChartBtn === 'function') {
        state._syncMaximizeChartBtn();
      }
      renderTimeframeBar();
      syncSidebarWorkspaceSelect();
      if (typeof syncIndicatorModalFn === 'function') {
        syncIndicatorModalFn();
      }
    } finally {
      state._isApplyingWorkspace = false;
      state._savedWorkspaceFingerprint = serializeWorkspaceSnapshot(buildWorkspaceSnapshot());
      updateWorkspaceDirtyState();
    }
  }

  let studioDrawerControl = { open: () => {}, close: () => {} };
  function closeStudioDrawer(immediate = false) {
    studioDrawerControl.close(immediate);
  }

  function setupStudioDrawer() {
    const drawer = document.getElementById('dialog-studio-drawer');
    const openBtn = document.getElementById('btn-studio-drawer-open');
    const closeBtn = document.getElementById('btn-studio-drawer-close');
    if (!drawer || !openBtn) return;

    const scroller = drawer.querySelector('.studio-drawer-scroller');
    const sheet = drawer.querySelector('.studio-drawer-sheet');
    if (!scroller || !sheet) return;

    const supportsInitialTarget = typeof CSS !== 'undefined' && CSS.supports && CSS.supports('scroll-initial-target', 'nearest');
    const supportsScrollAnim = typeof CSS !== 'undefined' && CSS.supports && CSS.supports('animation-timeline: scroll()');

    if (!supportsScrollAnim) {
      scroller.addEventListener('scroll', () => {
        const w = sheet.offsetWidth || 1;
        const ratio = Math.max(0, Math.min(1, 1 - scroller.scrollLeft / w));
        drawer.style.setProperty('--drawer-backdrop', String(ratio));
      }, { passive: true });
    }

    async function openDrawer() {
      if (drawer.open) return;
      closeAllDropdowns();
      renderWorkspacesMenu();
      drawer.showModal();
      if (!supportsInitialTarget) {
        scroller.scrollTo({ left: scroller.offsetWidth, behavior: 'instant' });
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      }
      scroller.scrollTo({ left: 0, behavior: 'auto' });
    }

    function closeDrawer(immediate = false) {
      if (!drawer.open) return;
      if (immediate) {
        drawer.close();
        openBtn.setAttribute('aria-expanded', 'false');
        return;
      }
      scroller.scrollTo({ left: scroller.offsetWidth, behavior: 'auto' });
    }

    studioDrawerControl = { open: openDrawer, close: closeDrawer };

    const visibleThreshold = Math.max(0.001, 1 / Math.max(320, window.innerWidth || 1024));
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[entries.length - 1];
        if (!entry) return;
        if (entry.intersectionRatio < visibleThreshold && drawer.open) {
          drawer.close();
          openBtn.setAttribute('aria-expanded', 'false');
        } else if (entry.intersectionRatio >= 0.99 && drawer.open) {
          openBtn.setAttribute('aria-expanded', 'true');
        }
      },
      { root: drawer, threshold: [visibleThreshold, 0.99] }
    );
    observer.observe(sheet);

    openBtn.addEventListener('click', openDrawer);
    if (closeBtn) closeBtn.addEventListener('click', () => closeDrawer(false));

    drawer.addEventListener('click', (event) => {
      if (!sheet.contains(event.target)) {
        closeDrawer(false);
      }
    });

    drawer.addEventListener('cancel', (event) => {
      if (event.cancelable) {
        event.preventDefault();
        closeDrawer(false);
      }
    });

    drawer.addEventListener('close', () => {
      openBtn.setAttribute('aria-expanded', 'false');
    });
  }

  function setupHorizontalMouseScrollers() {
    const scrollers = document.querySelectorAll('.dock-tabs, .header-controls, .sidebar-tabs, .sb-ind-presets-list, .bt-subtabs');
    const supportsScrollAnim = typeof CSS !== 'undefined' && CSS.supports && CSS.supports('animation-timeline', 'scroll()');

    scrollers.forEach((el) => {
      if (!el || el.dataset.hScrollBound === '1') return;
      el.dataset.hScrollBound = '1';

      // Translate vertical mouse wheel into smooth horizontal scrolling on overflowed bars
      el.addEventListener('wheel', (e) => {
        if (el.scrollWidth <= el.clientWidth + 1) return;
        if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && e.deltaY !== 0) {
          e.preventDefault();
          el.scrollLeft += e.deltaY;
        }
      }, { passive: false });

      // Mouse click-and-drag horizontal panning without breaking normal button clicks
      let dragging = false;
      let moved = false;
      let startX = 0;
      let startScroll = 0;
      let suppressClickUntil = 0;

      const onPointerMove = (e) => {
        if (!dragging) return;
        const dx = e.clientX - startX;
        if (!moved && Math.abs(dx) > 6) {
          moved = true;
          el.classList.add('is-h-dragging');
        }
        if (moved) {
          el.scrollLeft = startScroll - dx;
        }
      };

      const endDrag = () => {
        if (!dragging) return;
        dragging = false;
        el.classList.remove('is-h-dragging');
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', endDrag);
        window.removeEventListener('pointercancel', endDrag);
        if (moved) {
          suppressClickUntil = Date.now() + 140;
          moved = false;
        }
      };

      el.addEventListener('pointerdown', (e) => {
        if (e.pointerType !== 'mouse' || e.button !== 0) return;
        if (e.target.closest('input, select, textarea')) return;
        if (el.scrollWidth <= el.clientWidth + 1) return;
        dragging = true;
        moved = false;
        startX = e.clientX;
        startScroll = el.scrollLeft;
        window.addEventListener('pointermove', onPointerMove);
        window.addEventListener('pointerup', endDrag);
        window.addEventListener('pointercancel', endDrag);
      });

      el.addEventListener('click', (e) => {
        if (Date.now() < suppressClickUntil) {
          e.preventDefault();
          e.stopPropagation();
        }
      }, true);

      // Fallback scrollability fade classes when scroll-driven animations are unavailable
      if (!supportsScrollAnim && el.classList.contains('h-scroll-fade')) {
        const updateFadeHints = () => {
          const maxScroll = el.scrollWidth - el.clientWidth;
          el.classList.toggle('more-start', maxScroll > 4 && el.scrollLeft > 4);
          el.classList.toggle('more-end', maxScroll > 4 && el.scrollLeft < maxScroll - 4);
        };
        el.addEventListener('scroll', updateFadeHints, { passive: true });
        if (typeof ResizeObserver !== 'undefined') {
          new ResizeObserver(updateFadeHints).observe(el);
        }
        updateFadeHints();
      }
    });
  }

  function setupResetDataModal() {
    const openBtn = document.getElementById('btn-open-reset-modal');
    const dialog = document.getElementById('dialog-reset-data');
    if (!dialog) return;

    const checks = Array.from(dialog.querySelectorAll('.reset-category-check'));
    const includeSecrets = document.getElementById('reset-include-secrets');
    const backupFirst = document.getElementById('reset-backup-first');
    const confirmWrap = document.getElementById('reset-confirm-wrap');
    const confirmInput = document.getElementById('input-reset-confirm');
    const btnSelectAll = document.getElementById('btn-reset-select-all');
    const btnClearAll = document.getElementById('btn-reset-clear-all');
    const btnConfirm = document.getElementById('btn-confirm-reset-data');

    function refreshResetState() {
      const checkedCats = checks.filter(c => c.checked).map(c => c.dataset.category);
      const secretsChecked = !!(includeSecrets && includeSecrets.checked);
      const isFactoryAll = checkedCats.length === checks.length;
      const needsKeyword = isFactoryAll || secretsChecked;

      if (confirmWrap) confirmWrap.classList.toggle('hidden', !needsKeyword);

      const keywordOk = !needsKeyword || ((confirmInput?.value || '').trim().toUpperCase() === 'RESET');
      const totalSelected = checkedCats.length + (secretsChecked ? 1 : 0);

      if (btnConfirm) {
        btnConfirm.disabled = !(totalSelected > 0 && keywordOk);
        btnConfirm.textContent = isFactoryAll
          ? '🔥 სრული Factory Reset'
          : `🗑️ არჩეულის დარესეტება (${totalSelected})`;
      }
    }

    function openResetModal() {
      closeStudioDrawer(true);
      checks.forEach(c => { c.checked = false; });
      if (includeSecrets) includeSecrets.checked = false;
      if (backupFirst) backupFirst.checked = true;
      if (confirmInput) confirmInput.value = '';
      refreshResetState();
      if (typeof dialog.showModal === 'function') {
        dialog.showModal();
      } else {
        dialog.setAttribute('open', '');
      }
    }

    if (openBtn) {
      openBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        openResetModal();
      });
    }

    checks.forEach(c => c.addEventListener('change', refreshResetState));
    if (includeSecrets) includeSecrets.addEventListener('change', refreshResetState);
    if (confirmInput) confirmInput.addEventListener('input', refreshResetState);

    if (btnSelectAll) {
      btnSelectAll.addEventListener('click', () => {
        checks.forEach(c => { c.checked = true; });
        refreshResetState();
      });
    }

    if (btnClearAll) {
      btnClearAll.addEventListener('click', () => {
        checks.forEach(c => { c.checked = false; });
        if (includeSecrets) includeSecrets.checked = false;
        if (confirmInput) confirmInput.value = '';
        refreshResetState();
      });
    }

    dialog.addEventListener('close', () => {
      if (confirmInput) confirmInput.value = '';
    });

    if (btnConfirm) {
      btnConfirm.addEventListener('click', async () => {
        const selected = checks.filter(c => c.checked).map(c => c.dataset.category);
        const wipeSecrets = !!(includeSecrets && includeSecrets.checked);
        if (selected.length === 0 && !wipeSecrets) return;

        const originalText = btnConfirm.textContent;
        btnConfirm.disabled = true;
        btnConfirm.textContent = '⏳ იწმინდება...';

        try {
          if (backupFirst && backupFirst.checked) {
            const bkResp = await apiFetch('/api/backup');
            if (bkResp.ok) {
              const bkData = await bkResp.json();
              const blob = new Blob([JSON.stringify(bkData, null, 2)], { type: 'application/json' });
              const url = URL.createObjectURL(blob);
              const a = document.createElement('a');
              a.href = url;
              a.download = `omnichart_pre_reset_backup_${new Date().toISOString().slice(0, 10)}.json`;
              document.body.appendChild(a);
              a.click();
              document.body.removeChild(a);
              URL.revokeObjectURL(url);
            }
          }

          const dbCatSet = new Set();
          selected.forEach((cat) => {
            if (['drawings', 'trades', 'alerts', 'workspaces', 'scripts'].includes(cat)) {
              dbCatSet.add(cat);
            } else if (cat === 'watchlist') {
              dbCatSet.add('watchlist');
              dbCatSet.add('datasets');
            }
          });

          if (dbCatSet.size > 0) {
            const resp = await apiFetch('/api/reset', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ categories: Array.from(dbCatSet), confirm: true })
            });
            if (!resp.ok) {
              const errBody = await resp.json().catch(() => ({}));
              throw new Error(errBody.error || `Reset HTTP ${resp.status}`);
            }
          }

          // Clear matching browser storage keys
          if (selected.includes('drawings')) {
            for (let i = localStorage.length - 1; i >= 0; i--) {
              const k = localStorage.key(i);
              if (k && k.startsWith('ocs.drawings.')) localStorage.removeItem(k);
            }
          }
          if (selected.includes('trades')) {
            localStorage.removeItem('ocs.trades');
          }
          if (selected.includes('alerts')) {
            ['ocs.alerts', 'ocs.alert_history', 'ocs.apex_alert_seen'].forEach(k => localStorage.removeItem(k));
          }
          if (selected.includes('workspaces')) {
            ['ocs.workspaces', 'ocs.default_btc_1w_v3'].forEach(k => localStorage.removeItem(k));
          }
          if (selected.includes('watchlist')) {
            ['ocs.watchlist', 'ocs.watchlist_deleted', 'ocs.watchlist_order', 'ocs.watchlist_seed_version'].forEach(k => localStorage.removeItem(k));
            for (let i = localStorage.length - 1; i >= 0; i--) {
              const k = localStorage.key(i);
              if (k && k.startsWith('ocs.dataset.')) localStorage.removeItem(k);
            }
          }
          if (selected.includes('scripts')) {
            ['ocs.scripts', 'ocs.indicator_presets'].forEach(k => localStorage.removeItem(k));
          }
          if (selected.includes('ai')) {
            ['ocs.ai_chat_history', 'ocs.ai_custom_prompts', 'ocs.ai_selected_model'].forEach(k => localStorage.removeItem(k));
          }
          if (selected.includes('ui')) {
            [
              'ocs.theme',
              'omnichart_theme',
              'ocs.timezone_offset',
              'ocs.pinned_tfs',
              'ocs.dock_height',
              'ocs.sidebar_width',
              'ocs.sidebar_collapsed',
              'ocs.pwa_dismissed_at',
              'ocs.ws_autosave',
              'ocs.favorite_indicators'
            ].forEach(k => localStorage.removeItem(k));
          }
          if (wipeSecrets) {
            [
              '__venice_local_api_key',
              '__venice_storage_mode',
              'ocs.sync_token',
              'ocs.sync_token_session_only',
              'ocs.sync_gist_id',
              'ocs.sync_last',
              'ocs.sync_remote_updated_at',
              'ocs.sync_auto',
              'ocs.push_subs',
              'ocs.push_subs_all'
            ].forEach(k => localStorage.removeItem(k));
            try {
              sessionStorage.removeItem('__venice_session_api_key');
              sessionStorage.removeItem('ocs.sync_token');
            } catch (_) {}
          }

          if (dialog.open) dialog.close();
          showToast('🧹 მონაცემები წარმატებით დარესეტდა! გვერდი ახლდება…', 'success', 2000);
          setTimeout(() => window.location.reload(), 450);
        } catch (err) {
          console.error('Data reset failed:', err);
          showToast(`რესეტი ვერ მოხერხდა: ${err.message}`, 'error', 3500);
          btnConfirm.disabled = false;
          btnConfirm.textContent = originalText;
        }
      });
    }
  }

  function setupWorkspacesManager() {
    const menu = document.getElementById('menu-workspaces');
    if (!menu) return;

    const btnSaveCurrent = document.getElementById('btn-ws-save-current');
    if (btnSaveCurrent) {
      btnSaveCurrent.addEventListener('click', async (e) => {
        e.stopPropagation();
        const ok = await saveWorkspacePanesState({ force: true, immediate: true });
        if (ok) {
          showToast(`სესია "${state.activeWorkspaceName}" წარმატებით შეინახა!`, 'success');
          closeStudioDrawer();
        }
      });
    }

    const btnHdrSave = document.getElementById('btn-hdr-ws-save');
    if (btnHdrSave) {
      btnHdrSave.addEventListener('click', async (e) => {
        e.stopPropagation();
        const ok = await saveWorkspacePanesState({ force: true, immediate: true });
        if (ok) {
          showToast(`სესია "${state.activeWorkspaceName}" წარმატებით შეინახა!`, 'success', 1800);
        }
      });
    }

    const btnDrawerRevert = document.getElementById('btn-ws-revert');
    if (btnDrawerRevert) {
      btnDrawerRevert.addEventListener('click', async (e) => {
        e.stopPropagation();
        await revertActiveWorkspace();
        closeStudioDrawer();
      });
    }

    const btnHdrRevert = document.getElementById('btn-hdr-ws-revert');
    if (btnHdrRevert) {
      btnHdrRevert.addEventListener('click', async (e) => {
        e.stopPropagation();
        await revertActiveWorkspace();
      });
    }

    const toggleAutoSave = document.getElementById('toggle-ws-autosave');
    if (toggleAutoSave) {
      toggleAutoSave.checked = !!state.wsAutoSave;
      toggleAutoSave.addEventListener('change', async () => {
        state.wsAutoSave = !!toggleAutoSave.checked;
        safeSetItem('ocs.ws_autosave', state.wsAutoSave ? 'true' : 'false');
        if (state.wsAutoSave && state.wsDirty) {
          await saveWorkspacePanesState({ force: true, immediate: true });
        } else {
          updateWorkspaceDirtyState();
        }
        showToast(
          state.wsAutoSave
            ? 'ავტო-შენახვა ჩაირთო'
            : 'ავტო-შენახვა გამოირთო — შეგიძლიათ უსაფრთხოდ ექსპერიმენტირება',
          'info',
          2200
        );
      });
    }
    updateWorkspaceDirtyState();

    const btnCreateNew = document.getElementById('btn-ws-create-new');
    const inputNew = document.getElementById('input-new-ws-name');
    if (btnCreateNew && inputNew) {
      const handleCreate = async (e) => {
        e.stopPropagation();
        const created = await createWorkspaceFromCurrent(inputNew.value);
        if (created) {
          inputNew.value = '';
          closeStudioDrawer();
        }
      };

      btnCreateNew.addEventListener('click', handleCreate);
      inputNew.addEventListener('keydown', (e) => {
        if (e.isComposing || e.keyCode === 229) return;
        if (e.key === 'Enter') handleCreate(e);
      });
    }
  }

  function renderWorkspacesMenu() {
    syncSidebarWorkspaceSelect();
    const listEl = document.getElementById('ws-menu-list');
    if (!listEl) return;
    listEl.innerHTML = '';

    (state.workspacesList || []).forEach(ws => {
      const item = document.createElement('div');
      item.className = 'ws-item' + (ws.id === state.activeWorkspaceId ? ' active' : '');
      item.setAttribute('role', 'button');
      item.setAttribute('tabindex', '0');
      const safeName = escapeHtml(ws.name || 'Workspace');
      item.innerHTML = `
        <span class="ws-item-name" title="${safeName}">${safeName}</span>
        <div class="ws-item-actions">
          <button class="ws-btn-icon btn-rename-ws" type="button" title="სახელის გადარქმევა">✏️</button>
          ${state.workspacesList.length > 1 ? '<button class="ws-btn-icon btn-delete-ws" type="button" title="სესიის წაშლა">🗑️</button>' : ''}
        </div>
      `;

      item.addEventListener('click', async (e) => {
        if (e.target.closest('.ws-item-actions, button')) return;
        if (ws.id !== state.activeWorkspaceId) {
          await switchWorkspace(ws.id);
        }
        closeStudioDrawer();
      });

      item.addEventListener('keydown', (e) => {
        if (e.target.closest('.ws-item-actions, button')) return;
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          item.click();
        }
      });

      const btnRename = item.querySelector('.btn-rename-ws');
      if (btnRename) {
        btnRename.addEventListener('click', async (e) => {
          e.stopPropagation();
          const newName = prompt('შეიყვანეთ ახალი სახელი სესიისთვის:', ws.name);
          const trimmed = newName ? newName.trim() : '';
          if (trimmed && trimmed !== ws.name) {
            const dup = (state.workspacesList || []).some(
              other => other.id !== ws.id && String(other.name || '').trim().toLowerCase() === trimmed.toLowerCase()
            );
            if (dup) {
              showToast(`სესია სახელით "${trimmed}" უკვე არსებობს`, 'error');
              return;
            }
            cancelPendingWorkspaceSave();
            try {
              const resp = await apiFetch('/api/workspaces', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ ...ws, name: trimmed, id: ws.id, isActive: ws.id === state.activeWorkspaceId })
              });
              if (!resp.ok) {
                const errBody = await resp.json().catch(() => ({}));
                throw new Error(errBody.error || `HTTP ${resp.status}`);
              }
              ws.name = trimmed;
              if (ws.id === state.activeWorkspaceId) {
                state.activeWorkspaceName = trimmed;
                const label = document.getElementById('active-workspace-label');
                if (label) label.textContent = trimmed;
                updateWorkspaceDirtyState();
              }
              renderWorkspacesMenu();
              showToast('სესიის სახელი განახლდა', 'success');
            } catch (err) {
              console.error('Rename error:', err);
              showToast(`სახელის შეცვლა ვერ მოხერხდა: ${err.message}`, 'error');
            }
          }
        });
      }

      const btnDelete = item.querySelector('.btn-delete-ws');
      if (btnDelete) {
        btnDelete.addEventListener('click', async (e) => {
          e.stopPropagation();
          if (confirm(`დარწმუნებული ხართ რომ გსურთ წაშალოთ სესია "${ws.name}"?`)) {
            cancelPendingWorkspaceSave();
            try {
              await apiFetch(`/api/workspaces?id=${ws.id}`, { method: 'DELETE' });
              const listResp = await apiFetch('/api/workspaces');
              const freshList = await listResp.json();
              if (Array.isArray(freshList) && freshList.length > 0) {
                state.workspacesList = freshList;
              }
              if (ws.id === state.activeWorkspaceId) {
                const nextActive = (state.workspacesList || []).find(w => w.isActive) || state.workspacesList[0];
                if (nextActive) await applyWorkspace(nextActive);
              }
              renderWorkspacesMenu();
              showToast('სესია წაიშალა', 'info');
            } catch (err) {
              console.error('Delete error:', err);
            }
          }
        });
      }

      listEl.appendChild(item);
    });
  }

  // --- VAPID Helper (Phase E) ---
  function urlB64ToUint8Array(base64String) {
    const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
    const base64 = (base64String + padding)
      .replace(/-/g, '+')
      .replace(/_/g, '/');
    const rawData = window.atob(base64);
    const outputArray = new Uint8Array(rawData.length);
    for (let i = 0; i < rawData.length; ++i) {
      outputArray[i] = rawData.charCodeAt(i);
    }
    return outputArray;
  }

  // --- Cloud Sync via GitHub Gist (Phase D) ---
  function setupCloudSync() {
    const dialog = document.getElementById('dialog-sync');
    const tokenForm = document.getElementById('form-sync-token');
    const tokenInput = document.getElementById('sync-token-input');
    const sessionOnlyCheck = document.getElementById('sync-session-only');
    const autoCheckbox = document.getElementById('sync-auto');
    const statusEl = document.getElementById('sync-status');
    const btnPush = document.getElementById('btn-sync-push');
    const btnPull = document.getElementById('btn-sync-pull');
    const btnOpenSync = document.getElementById('btn-open-sync');
    const btnPushEnable = document.getElementById('btn-push-enable');
    const pushStatusEl = document.getElementById('push-status');

    function isSyncSessionOnly() {
      return localStorage.getItem('ocs.sync_token_session_only') === 'true';
    }

    function getSyncToken() {
      let sess = '';
      try { sess = sessionStorage.getItem('ocs.sync_token') || ''; } catch (_) {}
      const pers = localStorage.getItem('ocs.sync_token') || '';
      return (isSyncSessionOnly() ? (sess || pers) : (pers || sess)).trim();
    }

    function setSyncToken(rawVal) {
      const val = String(rawVal || '').trim();
      if (isSyncSessionOnly()) {
        try {
          if (val) sessionStorage.setItem('ocs.sync_token', val);
          else sessionStorage.removeItem('ocs.sync_token');
        } catch (_) {}
        localStorage.removeItem('ocs.sync_token');
      } else {
        if (val) safeSetItem('ocs.sync_token', val);
        else localStorage.removeItem('ocs.sync_token');
        try { sessionStorage.removeItem('ocs.sync_token'); } catch (_) {}
      }
    }

    if (tokenForm) {
      tokenForm.addEventListener('submit', (e) => e.preventDefault());
    }

    function formatTime(date = new Date()) {
      const hh = String(date.getHours()).padStart(2, '0');
      const mm = String(date.getMinutes()).padStart(2, '0');
      return `${hh}:${mm}`;
    }

    function updateDialogFields() {
      if (sessionOnlyCheck) {
        sessionOnlyCheck.checked = isSyncSessionOnly();
      }
      if (tokenInput) {
        tokenInput.value = getSyncToken();
      }
      if (autoCheckbox) {
        autoCheckbox.checked = localStorage.getItem('ocs.sync_auto') === 'true';
      }
      if (statusEl) {
        const last = localStorage.getItem('ocs.sync_last');
        if (last) {
          statusEl.textContent = last.startsWith('ბოლო სინქრონი:') ? last : `ბოლო სინქრონი: ${last}`;
          statusEl.style.color = 'var(--text-muted, #94a3b8)';
        } else {
          statusEl.textContent = '';
        }
      }
      if (pushStatusEl) {
        let hasLocalSub = false;
        try {
          const subs = safeGetJSON('ocs.push_subs', []);
          hasLocalSub = Array.isArray(subs) && subs.length > 0;
        } catch (e) {}
        if (hasLocalSub) {
          pushStatusEl.textContent = 'ჩართულია ✅';
          pushStatusEl.style.color = '#10b981';
        } else {
          pushStatusEl.textContent = '';
        }
      }
    }

    if (tokenInput) {
      tokenInput.addEventListener('input', () => {
        setSyncToken(tokenInput.value);
      });
    }

    if (sessionOnlyCheck) {
      sessionOnlyCheck.checked = isSyncSessionOnly();
      sessionOnlyCheck.addEventListener('change', () => {
        const curTok = (tokenInput?.value || getSyncToken()).trim();
        safeSetItem('ocs.sync_token_session_only', sessionOnlyCheck.checked ? 'true' : 'false');
        setSyncToken(curTok);
      });
    }

    if (autoCheckbox) {
      autoCheckbox.addEventListener('change', () => {
        safeSetItem('ocs.sync_auto', autoCheckbox.checked ? 'true' : 'false');
      });
    }

    if (btnOpenSync) {
      btnOpenSync.addEventListener('click', (e) => {
        e.stopPropagation();
        closeStudioDrawer(true);
        updateDialogFields();
        if (dialog) {
          if (typeof dialog.showModal === 'function') {
            dialog.showModal();
          } else {
            dialog.setAttribute('open', '');
          }
        }
      });
    }

    const SECRET_KEY_RE = /venice|api_key|sync_token|secret|password|token/i;
    const includeAiCheck = document.getElementById('sync-include-ai-history');
    if (includeAiCheck) {
      includeAiCheck.checked = localStorage.getItem('ocs.sync_include_ai_history') === 'true';
      includeAiCheck.addEventListener('change', () => {
        safeSetItem('ocs.sync_include_ai_history', includeAiCheck.checked ? 'true' : 'false');
      });
    }

    function mergePushSubsAll(remoteAll) {
      const local = safeGetJSON('ocs.push_subs', []);
      const existingAll = safeGetJSON('ocs.push_subs_all', []);
      const map = new Map();
      if (Array.isArray(remoteAll)) {
        remoteAll.forEach(s => s && s.endpoint && map.set(s.endpoint, s));
      }
      if (Array.isArray(existingAll)) {
        existingAll.forEach(s => s && s.endpoint && map.set(s.endpoint, s));
      }
      if (Array.isArray(local)) {
        local.forEach(s => s && s.endpoint && map.set(s.endpoint, s));
      }
      if (map.size > 0) {
        safeSetItem('ocs.push_subs_all', JSON.stringify(Array.from(map.values())));
      }
    }

    function buildStaticBackupFromStorage() {
      const drawings = [];
      const customDatasets = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith('ocs.drawings.')) {
          const list = safeGetJSON(k, []);
          if (Array.isArray(list)) drawings.push(...list);
        } else {
          const dsMeta = parseDatasetStorageKey(k);
          if (dsMeta) {
            customDatasets.push({
              symbol: dsMeta.symbol,
              interval: dsMeta.interval,
              display_name: dsMeta.symbol,
              candles: safeGetJSON(k, [])
            });
          }
        }
      }
      return {
        version: '2.0',
        exportedAt: new Date().toISOString(),
        workspaces: safeGetJSON('ocs.workspaces', []),
        drawings,
        scripts: safeGetJSON('ocs.scripts', []),
        trades: safeGetJSON('ocs.trades', []),
        alerts: safeGetJSON('ocs.alerts', []),
        watchlist: safeGetJSON('ocs.watchlist', []),
        customDatasets
      };
    }

    function syncLocalStorageFromBackup(backup) {
      if (!backup || typeof backup !== 'object') return;
      if (Array.isArray(backup.workspaces)) safeSetItem('ocs.workspaces', JSON.stringify(backup.workspaces));
      if (Array.isArray(backup.scripts)) safeSetItem('ocs.scripts', JSON.stringify(backup.scripts));
      if (Array.isArray(backup.trades)) safeSetItem('ocs.trades', JSON.stringify(backup.trades));
      if (Array.isArray(backup.alerts)) safeSetItem('ocs.alerts', JSON.stringify(backup.alerts));
      if (Array.isArray(backup.watchlist)) safeSetItem('ocs.watchlist', JSON.stringify(backup.watchlist));
      if (Array.isArray(backup.drawings)) {
        for (let i = localStorage.length - 1; i >= 0; i--) {
          const k = localStorage.key(i);
          if (k && k.startsWith('ocs.drawings.')) localStorage.removeItem(k);
        }
        const bySym = {};
        backup.drawings.forEach(d => {
          if (!d) return;
          const s = String(d.symbol || 'BTCUSDT').toUpperCase();
          if (!bySym[s]) bySym[s] = [];
          bySym[s].push(d);
        });
        Object.keys(bySym).forEach(s => {
          safeSetItem(`ocs.drawings.${s}`, JSON.stringify(bySym[s]));
        });
      }
      if (Array.isArray(backup.customDatasets)) {
        for (let i = localStorage.length - 1; i >= 0; i--) {
          const k = localStorage.key(i);
          if (k && k.startsWith('ocs.dataset.')) localStorage.removeItem(k);
        }
        backup.customDatasets.forEach(ds => {
          if (ds && ds.symbol && Array.isArray(ds.candles)) {
            safeSetItem(`ocs.dataset.${ds.symbol}.${ds.interval || '1d'}`, JSON.stringify(ds.candles));
          }
        });
      }
    }

    function synthesizeBackupFromPayload(payloadObj) {
      if (!payloadObj || typeof payloadObj !== 'object') return null;
      const parseMaybe = (v) => {
        if (typeof v === 'string') {
          try { return JSON.parse(v); } catch (_) { return null; }
        }
        return v;
      };
      const out = { version: '2.0', exportedAt: new Date().toISOString() };
      let hasAny = false;
      const mapFields = {
        'ocs.workspaces': 'workspaces',
        'ocs.scripts': 'scripts',
        'ocs.trades': 'trades',
        'ocs.alerts': 'alerts',
        'ocs.watchlist': 'watchlist'
      };
      Object.entries(mapFields).forEach(([k, dest]) => {
        if (payloadObj[k] !== undefined) {
          const parsed = parseMaybe(payloadObj[k]);
          if (Array.isArray(parsed)) {
            out[dest] = parsed;
            hasAny = true;
          }
        }
      });
      const drawings = [];
      const customDatasets = [];
      Object.entries(payloadObj).forEach(([k, rawV]) => {
        if (k.startsWith('ocs.drawings.')) {
          const list = parseMaybe(rawV);
          if (Array.isArray(list)) {
            drawings.push(...list);
            hasAny = true;
          }
        } else {
          const dsMeta = parseDatasetStorageKey(k);
          if (dsMeta) {
            const candles = parseMaybe(rawV);
            if (Array.isArray(candles)) {
              customDatasets.push({
                symbol: dsMeta.symbol,
                interval: dsMeta.interval,
                display_name: dsMeta.symbol,
                candles
              });
              hasAny = true;
            }
          }
        }
      });
      if (drawings.length) out.drawings = drawings;
      if (customDatasets.length) out.customDatasets = customDatasets;
      return hasAny ? out : null;
    }

    function getPayload() {
      const payload = {};
      const includeAiHistory = includeAiCheck ? includeAiCheck.checked : (localStorage.getItem('ocs.sync_include_ai_history') === 'true');
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (!key) continue;
        if (SECRET_KEY_RE.test(key)) continue;
        if (!includeAiHistory && key === 'ocs.ai_chat_history') continue;
        if (key.startsWith('ocs.')) {
          payload[key] = localStorage.getItem(key);
        }
      }
      const theme = localStorage.getItem('ocs.theme') || localStorage.getItem('omnichart_theme');
      if (theme !== null && payload['ocs.theme'] === undefined) {
        payload['ocs.theme'] = theme;
      }
      return payload;
    }

    let _syncInFlight = false;

    async function pushSync(silent = false) {
      if (_syncInFlight) return false;
      _syncInFlight = true;
      try {
        return await _pushSyncInner(silent);
      } finally {
        _syncInFlight = false;
      }
    }

    async function _pushSyncInner(silent = false) {
      const token = (tokenInput?.value || getSyncToken()).trim();
      if (!token) {
        const err = 'არასწორი ტოკენი';
        if (statusEl) {
          statusEl.textContent = `სინქრონი ვერ მოხდა: ${err}`;
          statusEl.style.color = '#ef4444';
        }
        if (!silent) showToast(`სინქრონი ვერ მოხდა: ${err}`, 'error');
        return false;
      }
      setSyncToken(token);

      let gistId = (localStorage.getItem('ocs.sync_gist_id') || '').trim();
      let remotePushSubs = [];
      let createNewOn404 = false;

      // Inspect remote gist before pushing: detect newer remote state & preserve remote push subscriptions
      if (gistId) {
        try {
          const preResp = await apiFetch('/api/sync', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json; charset=utf-8' },
            body: JSON.stringify({ action: 'pull', token, gistId })
          });
          if (preResp.status === 404) {
            if (!silent && confirm(`შენახული GitHub Gist (${gistId}) ვერ მოიძებნა (404). შეიქმნას ახალი Gist?`)) {
              createNewOn404 = true;
            } else {
              throw new Error('შენახული GitHub Gist ვერ მოიძებნა (404)');
            }
          } else if (preResp.ok) {
            const preData = await preResp.json().catch(() => null);
            if (preData && preData.ok) {
              if (preData.payload && preData.payload['ocs.push_subs_all']) {
                let rawAll = preData.payload['ocs.push_subs_all'];
                if (typeof rawAll === 'string') {
                  try { rawAll = JSON.parse(rawAll); } catch (_) {}
                }
                if (Array.isArray(rawAll)) remotePushSubs = rawAll;
              }
              const remoteUpdatedAt = preData.updatedAt || '';
              const lastKnownRemote = localStorage.getItem('ocs.sync_remote_updated_at') || '';
              if (remoteUpdatedAt && lastKnownRemote) {
                const remMs = Date.parse(remoteUpdatedAt);
                const locMs = Date.parse(lastKnownRemote);
                if (Number.isFinite(remMs) && Number.isFinite(locMs) && remMs > locMs) {
                  if (silent) {
                    return false; // Avoid silent overwrite of newer remote changes
                  }
                  const overwrite = confirm(`ღრუბელში არსებული Gist უფრო ახალია (${remoteUpdatedAt}). გსურთ მაინც გადააწეროთ ლოკალური ვერსია?`);
                  if (!overwrite) {
                    throw new Error('სინქრონი გაუქმდა: ღრუბელში უფრო ახალი მონაცემებია');
                  }
                }
              }
            }
          }
        } catch (preErr) {
          if (preErr.message && (preErr.message.includes('404') || preErr.message.includes('კონფლიქტ') || preErr.message.includes('გაუქმდა'))) {
            throw preErr;
          }
          console.warn('Pre-push conflict/subscription check failed:', preErr);
        }
      }

      // Merge remote & local push_subs_all before building payload
      try {
        mergePushSubsAll(remotePushSubs);
      } catch (e) {}

      const payload = getPayload();
      let backupObj = null;
      try {
        const bkResp = await apiFetch('/api/backup');
        if (bkResp && bkResp.ok) {
          backupObj = await bkResp.json();
        }
      } catch (bkErr) {
        console.warn('Backup export during cloud push failed:', bkErr);
      }
      if (!backupObj && STATIC_MODE) {
        backupObj = buildStaticBackupFromStorage();
      }
      if (backupObj && typeof backupObj === 'object') {
        payload.__sqliteBackup = backupObj;
        // Bidirectional translation: mirror DB records into ocs.* keys so static-only clients always stay in sync
        if (Array.isArray(backupObj.workspaces)) payload['ocs.workspaces'] = JSON.stringify(backupObj.workspaces);
        if (Array.isArray(backupObj.scripts)) payload['ocs.scripts'] = JSON.stringify(backupObj.scripts);
        if (Array.isArray(backupObj.trades)) payload['ocs.trades'] = JSON.stringify(backupObj.trades);
        if (Array.isArray(backupObj.alerts)) payload['ocs.alerts'] = JSON.stringify(backupObj.alerts);
        if (Array.isArray(backupObj.watchlist)) payload['ocs.watchlist'] = JSON.stringify(backupObj.watchlist);
      }

      const pushGistId = createNewOn404 ? '' : gistId;
      let resp = await apiFetch('/api/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
        body: JSON.stringify({
          action: 'push',
          token,
          gistId: pushGistId,
          payload
        })
      });

      let data = null;
      try {
        data = await resp.json();
      } catch (e) {
        throw new Error(`Server returned status ${resp.status}`);
      }

      if (!resp.ok || !data || !data.ok) {
        const errMsg = (data && data.error) ? data.error : `HTTP ${resp.status}`;
        throw new Error(errMsg);
      }

      if (data.gistId) {
        safeSetItem('ocs.sync_gist_id', data.gistId);
      }
      if (data.updatedAt) {
        safeSetItem('ocs.sync_remote_updated_at', data.updatedAt);
      }

      const timeStr = formatTime();
      safeSetItem('ocs.sync_last', timeStr);
      if (statusEl) {
        statusEl.textContent = `ბოლო სინქრონი: ${timeStr}`;
        statusEl.style.color = 'var(--text-muted, #94a3b8)';
      }
      if (!silent) {
        showToast('სინქრონირებულია', 'success');
      }
      return true;
    }

    async function pullSync() {
      const token = (tokenInput?.value || getSyncToken()).trim();
      if (!token) {
        const err = 'არასწორი ტოკენი';
        if (statusEl) {
          statusEl.textContent = `სინქრონი ვერ მოხდა: ${err}`;
          statusEl.style.color = '#ef4444';
        }
        showToast(`სინქრონი ვერ მოხდა: ${err}`, 'error');
        return;
      }
      setSyncToken(token);

      let gistId = (localStorage.getItem('ocs.sync_gist_id') || '').trim();
      if (!gistId) {
        const entered = prompt('შეიყვანეთ GitHub Gist ID:');
        if (entered && entered.trim()) {
          gistId = entered.trim();
          safeSetItem('ocs.sync_gist_id', gistId);
        } else {
          const err = 'Gist ID არ არის მითითებული';
          if (statusEl) {
            statusEl.textContent = `სინქრონი ვერ მოხდა: ${err}`;
            statusEl.style.color = '#ef4444';
          }
          showToast(`სინქრონი ვერ მოხდა: ${err}`, 'error');
          return;
        }
      }

      const resp = await apiFetch('/api/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
        body: JSON.stringify({
          action: 'pull',
          token,
          gistId
        })
      });

      let data = null;
      try {
        data = await resp.json();
      } catch (e) {
        throw new Error(`Server returned status ${resp.status}`);
      }

      // Preserve ocs.sync_gist_id on 404/failure during pull so user never loses reference
      if (!resp.ok || !data || !data.ok) {
        const errMsg = (data && data.error) ? data.error : `HTTP ${resp.status}`;
        throw new Error(errMsg);
      }

      if (data.payload && typeof data.payload === 'object') {
        const backupObj = (data.payload.__sqliteBackup && typeof data.payload.__sqliteBackup === 'object')
          ? data.payload.__sqliteBackup
          : synthesizeBackupFromPayload(data.payload);

        if (backupObj) {
          const rsResp = await apiFetch('/api/restore', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json; charset=utf-8' },
            body: JSON.stringify(backupObj)
          });
          if (!rsResp || !rsResp.ok) {
            const rsErr = await rsResp?.json?.().catch(() => ({})) || {};
            throw new Error(rsErr.error || `SQLite/Storage restore failed (HTTP ${rsResp?.status || 0})`);
          }
        }

        const legacyMap = {
          omnichart_theme: 'ocs.theme',
          ocs_dock_height: 'ocs.dock_height',
          ocs_sidebar_width: 'ocs.sidebar_width'
        };
        for (const [key, val] of Object.entries(data.payload)) {
          if (key === '__sqliteBackup') continue;
          if (SECRET_KEY_RE.test(key)) continue;
          if (!(key.startsWith('ocs.') || key === 'omnichart_theme')) continue;
          const targetKey = legacyMap[key] || key;
          if (targetKey === 'ocs.ai_chat_history' && !includeAiHistory?.checked) continue;
          if (targetKey === 'ocs.push_subs_all') {
            let parsedRemoteSubs = val;
            if (typeof parsedRemoteSubs === 'string') {
              try { parsedRemoteSubs = JSON.parse(parsedRemoteSubs); } catch (_) { parsedRemoteSubs = null; }
            }
            if (Array.isArray(parsedRemoteSubs)) mergePushSubsAll(parsedRemoteSubs);
            continue;
          }
          const strVal = typeof val === 'string' ? val : JSON.stringify(val);
          safeSetItem(targetKey, strVal);
        }

        // Ensure ocs.* keys reflect restored __sqliteBackup even if remote payload omitted explicit ocs.* mirrors
        if (data.payload.__sqliteBackup && typeof data.payload.__sqliteBackup === 'object') {
          syncLocalStorageFromBackup(data.payload.__sqliteBackup);
        }
      }

      if (data.updatedAt) {
        safeSetItem('ocs.sync_remote_updated_at', data.updatedAt);
      }
      const timeStr = formatTime();
      safeSetItem('ocs.sync_last', timeStr);
      if (statusEl) {
        statusEl.textContent = `ბოლო სინქრონი: ${timeStr}`;
        statusEl.style.color = 'var(--text-muted, #94a3b8)';
      }
      showToast('სინქრონირებულია', 'success');

      setTimeout(() => {
        location.reload();
      }, 400);
    }

    if (btnPush) {
      btnPush.addEventListener('click', async () => {
        btnPush.disabled = true;
        if (btnPull) btnPull.disabled = true;
        btnPush.textContent = 'ატვირთვა ღრუბელში…';
        try {
          await pushSync(false);
        } catch (err) {
          const msg = err.message || 'შეცდომა';
          if (statusEl) {
            statusEl.textContent = `სინქრონი ვერ მოხდა: ${msg}`;
            statusEl.style.color = '#ef4444';
          }
          showToast(`სინქრონი ვერ მოხდა: ${msg}`, 'error');
        } finally {
          btnPush.disabled = false;
          if (btnPull) btnPull.disabled = false;
          btnPush.textContent = 'ატვირთვა ღრუბელში';
        }
      });
    }

    if (btnPull) {
      btnPull.addEventListener('click', async () => {
        btnPull.disabled = true;
        if (btnPush) btnPush.disabled = true;
        btnPull.textContent = 'ჩამოტვირთვა ღრუბლიდან…';
        try {
          await pullSync();
        } catch (err) {
          const msg = err.message || 'შეცდომა';
          if (statusEl) {
            statusEl.textContent = `სინქრონი ვერ მოხდა: ${msg}`;
            statusEl.style.color = '#ef4444';
          }
          showToast(`სინქრონი ვერ მოხდა: ${msg}`, 'error');
        } finally {
          btnPull.disabled = false;
          if (btnPush) btnPush.disabled = false;
          btnPull.textContent = 'ჩამოტვირთვა ღრუბლიდან';
        }
      });
    }

    // --- Web Push Alerts Registration (Phase E) ---
    async function enablePushNotifications() {
      if (pushStatusEl) pushStatusEl.textContent = '';

      if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
        if (pushStatusEl) {
          pushStatusEl.textContent = 'Push მხარდაჭერილი არ არის';
          pushStatusEl.style.color = '#ef4444';
        }
        showToast('Push მხარდაჭერილი არ არის ამ ბრაუზერში', 'warn');
        return;
      }

      let perm = Notification.permission;
      if (perm !== 'granted') {
        try {
          perm = await Notification.requestPermission();
        } catch (e) {
          perm = 'denied';
        }
      }

      if (perm !== 'granted') {
        if (pushStatusEl) {
          pushStatusEl.textContent = 'უარყოფილია';
          pushStatusEl.style.color = '#ef4444';
        }
        return;
      }

      if (btnPushEnable) btnPushEnable.disabled = true;

      try {
        const vapidResp = await apiFetch('/api/push-vapid');
        if (!vapidResp.ok) throw new Error('VAPID not configured');
        const vapidData = await vapidResp.json();
        if (!vapidData || !vapidData.publicKey) throw new Error('VAPID not configured');

        const reg = await navigator.serviceWorker.ready;
        const applicationServerKey = urlB64ToUint8Array(vapidData.publicKey);
        let sub = null;
        try {
          sub = await reg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: applicationServerKey
          });
        } catch (subErr) {
          sub = await reg.pushManager.getSubscription();
          if (!sub) throw subErr;
        }
        const subJson = sub.toJSON();

        // Store JSON in ocs.push_subs (array, dedupe by endpoint)
        let localSubs = [];
        try {
          localSubs = safeGetJSON('ocs.push_subs', []);
        } catch (e) { localSubs = []; }
        if (!Array.isArray(localSubs)) localSubs = [];
        localSubs = localSubs.filter(s => s && s.endpoint !== subJson.endpoint);
        localSubs.push(subJson);
        safeSetItem('ocs.push_subs', JSON.stringify(localSubs));

        // Token check
        const token = (tokenInput?.value || getSyncToken()).trim();
        if (!token) {
          showToast('ჯერ შეავსე სინქრონის ტოკენი', 'warn');
          if (pushStatusEl) {
            pushStatusEl.textContent = 'ჩართულია ✅';
            pushStatusEl.style.color = '#10b981';
          }
          return;
        }

        // Merge into the gist: pull via EXISTING /api/sync flow, union of gist key ocs.push_subs_all and local ocs.push_subs, push back
        let gistId = (localStorage.getItem('ocs.sync_gist_id') || '').trim();
        let gistSubsAll = [];
        if (gistId) {
          try {
            const pullResp = await apiFetch('/api/sync', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json; charset=utf-8' },
              body: JSON.stringify({ action: 'pull', token, gistId })
            });
            if (pullResp.ok) {
              const pullData = await pullResp.json();
              if (pullData && pullData.payload) {
                let rawAll = pullData.payload['ocs.push_subs_all'];
                if (typeof rawAll === 'string') {
                  try { rawAll = JSON.parse(rawAll); } catch (e) {}
                }
                if (Array.isArray(rawAll)) gistSubsAll = rawAll;
              }
            }
          } catch (pullErr) {
            console.warn('Gist pull during push enable error:', pullErr);
          }
        }

        // Union of gist key ocs.push_subs_all and local ocs.push_subs
        const mergedMap = new Map();
        gistSubsAll.forEach(s => s && s.endpoint && mergedMap.set(s.endpoint, s));
        localSubs.forEach(s => s && s.endpoint && mergedMap.set(s.endpoint, s));
        const mergedSubs = Array.from(mergedMap.values());
        safeSetItem('ocs.push_subs_all', JSON.stringify(mergedSubs));

        // Push back
        await pushSync(true);

        if (pushStatusEl) {
          pushStatusEl.textContent = 'ჩართულია ✅';
          pushStatusEl.style.color = '#10b981';
        }
        showToast('შეტყობინებები ჩაირთო', 'success');
      } catch (err) {
        console.error('enablePushNotifications error:', err);
        if (pushStatusEl) {
          pushStatusEl.textContent = `შეცდომა: ${err.message || err}`;
          pushStatusEl.style.color = '#ef4444';
        }
        showToast(`შეტყობინებების ჩართვა ვერ მოხდა: ${err.message || err}`, 'error');
      } finally {
        if (btnPushEnable) btnPushEnable.disabled = false;
      }
    }

    if (btnPushEnable) {
      btnPushEnable.addEventListener('click', enablePushNotifications);
    }

    // Initial check of dialog fields
    updateDialogFields();

    // Auto-sync: every 5 minutes push silently if sync_auto is enabled and token + gistId exist
    setInterval(async () => {
      const isAuto = localStorage.getItem('ocs.sync_auto') === 'true';
      const token = getSharedSyncToken();
      const gistId = (localStorage.getItem('ocs.sync_gist_id') || '').trim();
      if (!isAuto || !token || !gistId) return;

      try {
        await pushSync(true);
      } catch (e) {
        console.warn('Auto-sync silent push error:', e);
      }
    }, 5 * 60 * 1000);
  }

  // --- Live Hermes Agent Bridge (Terminal CLI to Live Browser) ---
  function setupHermesAgentBridge() {
    if (STATIC_MODE) return; // Only active when backend server is running

    let isPolling = false;
    let isPushingState = false;

    async function pushAgentState() {
      if (isPushingState) return;
      isPushingState = true;
      try {
        const activePane = state.panes[state.activeSlotIndex];
        const lastCandle = activePane?.candles?.[activePane.candles.length - 1];
        const liveSnapshot = {
          symbol: activePane?.options?.symbol || 'BTCUSDT',
          interval: activePane?.options?.interval || '1h',
          chartType: activePane?.options?.chartType || 'candles',
          lastPrice: lastCandle ? lastCandle.close : null,
          layout: state.layout,
          activeSlotIndex: state.activeSlotIndex,
          panesCount: state.panes.length,
          openTradesCount: (state.openTrades || []).length,
          alertsCount: (state.alerts || []).length,
          timestamp: Date.now()
        };

        await apiFetch('/api/agent/state', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(liveSnapshot)
        });
      } catch (e) {
        // silent fail
      } finally {
        isPushingState = false;
      }
    }
    state._pushAgentState = pushAgentState;

    async function pollAgentCommands() {
      if (document.hidden || isPolling) return;
      isPolling = true;
      try {
        const resp = await apiFetch('/api/agent/poll');
        if (resp.ok) {
          const data = await resp.json();
          const commands = data.commands || [];
          for (const cmd of commands) {
            await executeAgentCommand(cmd);
          }
          if (commands.length > 0) {
            await pushAgentState();
          }
        }
      } catch (err) {
        // silent catch
      } finally {
        isPolling = false;
      }
    }

    async function executeAgentCommand(cmd) {
      if (!cmd || !cmd.action) return;
      const action = String(cmd.action).toUpperCase().trim();
      const p = cmd.params || {};

      try {
        if (action === 'SWITCH_SYMBOL') {
          const rawSym = String(p.symbol || 'BTCUSDT').trim();
          const sym = isPredictionSymbol(rawSym) ? normalizePredictionSymbol(rawSym) : rawSym.toUpperCase();
          const tf = p.interval || p.tf;
          const slot = p.pane !== undefined ? parseInt(p.pane) : state.activeSlotIndex;
          const targetPane = state.panes[slot] || state.panes[state.activeSlotIndex];
          if (targetPane) {
            if (tf) targetPane.options.interval = typeof normalizeTimeframe === 'function' ? normalizeTimeframe(tf) : tf;
            targetPane.options.symbol = sym;
            if (targetPane === state.panes[state.activeSlotIndex]) {
              syncActivePaneHeader(targetPane);
              if (tf) renderTimeframeBar();
            }
            await loadPaneData(targetPane, true);
            if (typeof saveWorkspacePanesState === 'function') saveWorkspacePanesState();
            showToast(`🤖 Hermes: ჩარტი -> ${sym} (${targetPane.options.interval})`, 'info', 2500);
          }
        } else if (action === 'SET_LAYOUT') {
          const l = p.layout || '1x1';
          if (typeof setLayout === 'function') {
            setLayout(l);
            if (typeof saveWorkspacePanesState === 'function') saveWorkspacePanesState();
            showToast(`🤖 Hermes: განლაგება -> ${l}`, 'info', 2000);
          }
        } else if (action === 'SET_CHART_TYPE') {
          const ct = String(p.chartType || p.type || 'candles').trim();
          const visCount = state.layout === '1x1' ? 1 : (state.layout === '2x2' ? 4 : 2);
          const applyAll = String(p.pane || '').toLowerCase() === 'all' || !!p.all;
          const targets = applyAll
            ? state.panes.slice(0, visCount).filter(Boolean)
            : [state.panes[p.pane !== undefined ? parseInt(p.pane, 10) : state.activeSlotIndex] || state.panes[state.activeSlotIndex]].filter(Boolean);
          if (targets.length > 0) {
            targets.forEach(targetPane => {
              if (ct.toUpperCase() === 'VOLUME') {
                targetPane.options.showVolume = p.enable !== undefined ? !!p.enable : !targetPane.options.showVolume;
                targetPane.options.hideVolume = !targetPane.options.showVolume;
              } else {
                targetPane.options.chartType = ct.toLowerCase();
              }
              if (targetPane === state.panes[state.activeSlotIndex]) {
                syncActivePaneHeader(targetPane);
                window.OmniProFeatures?.updatePredictionControlsState?.();
              }
              targetPane.render();
            });
            syncIndicatorModalWithActivePane();
            if (typeof saveWorkspacePanesState === 'function') saveWorkspacePanesState();
            showToast(`🤖 Hermes: სტილი -> ${ct.toUpperCase()}`, 'info', 2000);
          }
        } else if (action === 'TOGGLE_INDICATOR') {
          const targetType = (p.type || '').toUpperCase().trim();
          const enable = p.enable !== undefined ? !!p.enable : true;
          const slot = p.pane !== undefined ? parseInt(p.pane, 10) : state.activeSlotIndex;
          const targetPane = state.panes[slot] || state.panes[state.activeSlotIndex];
          if (targetPane && targetType) {
            if (targetType === 'VOLUME') {
              targetPane.options.showVolume = enable;
              targetPane.options.hideVolume = !enable;
            } else if (targetType === 'VPVR') {
              targetPane.options.showVpvr = enable;
              targetPane.options.hideVpvr = !enable;
            } else if (targetType === 'OB_WALLS') {
              targetPane.options.showOrderbookWalls = enable;
              targetPane.options.hideOrderbookWalls = !enable;
              if (targetPane === state.panes[state.activeSlotIndex]) {
                document.getElementById('btn-ob-chart-walls')?.classList.toggle('active', enable);
              }
            } else {
              const isSubpaneType = [
                'RSI', 'MTF_RSI', 'MACD', 'STOCH_RSI', 'KDJ', 'ATR', 'OBV', 'STOCH', 'CCI',
                'WILLIAMS_R', 'ADX', 'MFI', 'AO', 'CMF', 'FUNDING_RATE', 'OPEN_INTEREST',
                'LS_RATIO', 'ADAPT_EFV', 'FRACTAL_HARMONIC', 'BOILING_POINT',
                'BTC_CONFLUENCE', 'BTC_CONFLUENCE_PI', 'GLOBAL_LIQUIDITY', 'GLOBAL_M2',
                'UVOV', 'SENTIMENT_EXTREME', 'CVD_ABSORPTION', 'VOL_SQUEEZE', 'MC_B',
                'BTC_LTH_INFLATION', 'STOCK_VALUATION', 'BUFFETT_MOAT', 'MACRO_BUFFETT'
              ].includes(targetType);
              const isOverlay = p.overlay !== undefined ? !!p.overlay : !isSubpaneType;
              let ind = (targetPane.indicators || []).find(i =>
                i && ((p.mappingId && i.mappingId === p.mappingId) || String(i.type || '').toUpperCase() === targetType)
              );
              if (ind) {
                ind.enabled = enable;
                if (enable) ind.hidden = false;
                if (p.params && typeof p.params === 'object') {
                  ind.params = Object.assign({}, ind.params || {}, p.params);
                }
              } else if (enable) {
                ind = {
                  id: `${targetType.toLowerCase()}_${Date.now()}`,
                  mappingId: p.mappingId || undefined,
                  type: targetType,
                  overlay: isOverlay,
                  enabled: true,
                  params: p.params || {}
                };
                targetPane.indicators.push(ind);
              }
            }
            if (typeof targetPane.invalidateIndicatorCache === 'function') {
              targetPane.invalidateIndicatorCache();
            }
            if (enable && ['FUNDING_RATE', 'OPEN_INTEREST', 'LS_RATIO', 'SENTIMENT_EXTREME', 'LIQUIDITY_MAP', 'VOL_SQUEEZE'].includes(targetType)) {
              const sym = targetPane.options.symbol;
              const tf = targetPane.options.interval;
              if (!targetPane._futuresMetrics || targetPane._futuresMetrics.symbol !== sym || targetPane._futuresMetrics.interval !== tf) {
                apiFetch(`/api/futures?symbol=${encodeURIComponent(sym)}&interval=${tf}&limit=200`)
                  .then(r => r.json())
                  .then(m => {
                    if (typeof targetPane.setFuturesMetrics === 'function') targetPane.setFuturesMetrics(m);
                    else { targetPane._futuresMetrics = m; targetPane.render(); }
                  })
                  .catch(() => {});
              }
              if (targetType === 'LIQUIDITY_MAP') {
                fetchActiveOrderbook(targetPane);
              }
            }
            if (enable && (targetType === 'MTF_EMA' || targetType === 'MTF_RSI')) {
              const higherTF = p.params?.higherTF || getNextHigherTF(targetPane.options.interval);
              getHigherTfCandlesSync(targetPane.options.symbol, higherTF, () => {
                targetPane.invalidateIndicatorCache();
                targetPane.render();
              });
            }
            if (enable && targetType === 'BTC_LTH_INFLATION') {
              fetchBtcLthOnchainData(targetPane);
            }
            if (enable && ['BUFFETT_VALUE', 'STOCK_VALUATION', 'BUFFETT_MOAT'].includes(targetType)) {
              fetchStockFundamentalsData(targetPane);
            }
            if (enable && targetType === 'MACRO_BUFFETT') {
              fetchMacroBuffettData(targetPane);
            }
            if (enable && targetType === 'MTF_RADAR') {
              const radTfs = (Array.isArray(p.params?.timeframes) && p.params.timeframes.length) ? p.params.timeframes : ['15m', '1h', '4h', '1D', '1W'];
              radTfs.forEach(htf => {
                getHigherTfCandlesSync(targetPane.options.symbol, htf, () => {
                  targetPane.invalidateIndicatorCache();
                  targetPane.render();
                });
              });
            }
            targetPane.render();
            syncIndicatorModalWithActivePane();
            if (typeof saveWorkspacePanesState === 'function') saveWorkspacePanesState();
            showToast(`🤖 Hermes: ინდიკატორი ${targetType} -> ${enable ? 'ჩაირთო' : 'გამოირთო'}`, 'info', 2500);
          }
        } else if (action === 'ADD_DRAWING') {
          const slot = p.pane !== undefined ? parseInt(p.pane, 10) : state.activeSlotIndex;
          const targetPane = state.panes[slot] || state.panes[state.activeSlotIndex];
          if (targetPane && p.drawing) {
            const drw = Object.assign({}, p.drawing);
            if (!drw.toolType && drw.type) drw.toolType = drw.type;
            if (!drw.type && drw.toolType) drw.type = drw.toolType;
            if (!drw.id) drw.id = `drw_agent_${Date.now()}`;
            const explicitSym = drw.symbol ? String(drw.symbol).toUpperCase().trim() : '';
            drw.symbol = explicitSym || String(targetPane.options.symbol || 'BTCUSDT').toUpperCase();
            if (!drw.label && drw.style?.label) drw.label = drw.style.label;

            const visCount = state.layout === '1x1' ? 1 : (state.layout === '2x2' ? 4 : 2);
            let addedOnAnyPane = false;
            state.panes.slice(0, visCount).forEach(pane => {
              if (!pane || !pane.options) return;
              const paneSym = String(pane.options.symbol || '').toUpperCase();
              if (paneSym === drw.symbol) {
                const nextDrawings = (pane.drawings || []).filter(d => d.id !== drw.id);
                nextDrawings.push(Object.assign({}, drw));
                if (typeof pane.setDrawings === 'function') {
                  pane.setDrawings(nextDrawings);
                } else {
                  pane.drawings = nextDrawings;
                  pane.render();
                }
                addedOnAnyPane = true;
              }
            });

            if (!p.persisted) {
              await apiFetch('/api/drawings', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(drw)
              });
            }
            const symNote = addedOnAnyPane ? drw.symbol : `${drw.symbol} (შენახულია)`;
            showToast(`🤖 Hermes: ნახაზი დაემატა (${drw.type || drw.toolType || 'drawing'} · ${symNote})`, 'info', 2200);
          }
        } else if (action === 'CLEAR_DRAWINGS') {
          const sym = (p.symbol || state.panes[state.activeSlotIndex]?.options?.symbol || 'BTCUSDT').toUpperCase();
          state.panes.forEach(pane => {
            if (pane && (!sym || String(pane.options.symbol || '').toUpperCase() === sym)) {
              if (typeof pane.setDrawings === 'function') {
                pane.setDrawings([]);
              } else {
                pane.drawings = [];
                pane.render();
              }
            }
          });
          await apiFetch(`/api/drawings?symbol=${encodeURIComponent(sym)}`, { method: 'DELETE' });
          showToast(`🤖 Hermes: ნახაზები გასუფთავდა (${sym})`, 'info', 2000);
        } else if (action === 'OPEN_DOCK_TAB') {
          const tab = p.tab || p.dock || 'ai-studio';
          if (window.OmniStudioApp?.openDockTab) {
            window.OmniStudioApp.openDockTab(tab);
          }
          showToast(`🤖 Hermes: გაიხსნა ტაბი ${tab}`, 'info', 2000);
        } else if (action === 'RUN_BACKTEST') {
          if (window.OmniStudioApp?.openDockTab) {
            window.OmniStudioApp.openDockTab('strategy-tester');
          }
          const btnRunBt = document.getElementById('btn-run-backtest');
          if (btnRunBt) btnRunBt.click();
        } else if (action === 'RUN_AI_ANALYSIS') {
          const activePane = state.panes[state.activeSlotIndex];
          const rawReqSym = p.symbol ? String(p.symbol).trim() : null;
          const reqSym = rawReqSym ? (isPredictionSymbol(rawReqSym) ? normalizePredictionSymbol(rawReqSym) : rawReqSym.toUpperCase()) : null;
          const reqTf = (p.interval || p.tf) ? normalizeTimeframe(p.interval || p.tf) : null;
          if (activePane && ((reqSym && reqSym !== activePane.options.symbol) || (reqTf && reqTf !== activePane.options.interval))) {
            if (reqSym) activePane.options.symbol = reqSym;
            if (reqTf) activePane.options.interval = reqTf;
            syncActivePaneHeader(activePane);
    window.OmniProFeatures?.updatePredictionControlsState?.();
            if (reqTf) renderTimeframeBar();
            await loadPaneData(activePane, true);
          }
          if (window.OmniVeniceAI) {
            window.OmniVeniceAI.openTab();
            window.OmniVeniceAI.runAnalysis(p.prompt || null, {
              symbol: reqSym,
              interval: reqTf,
              model: p.model || null
            });
          }
        } else if (action === 'RELOAD_ALL') {
          await Promise.all([
            loadWatchlist(),
            loadTrades(),
            loadAlerts(),
            loadWorkspaces()
          ]);
          await loadDataForActivePanes();
        }
      } catch (cmdErr) {
        console.error('executeAgentCommand error:', cmdErr);
      }
    }

    // Initial state push
    setTimeout(pushAgentState, 2000);

    // Immediate poll when browser tab regains focus
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) pollAgentCommands();
    });

    // Polling interval (every 1500ms)
    setInterval(pollAgentCommands, 1500);
  }

  // --- Web Push Alerts Engine (Phase E) ---
  let _pushGistSubsCache = null;
  let _pushGistSubsCacheTime = 0;

  async function firePushAlerts(title, body) {
    try {
      const token = getSharedSyncToken();
      const gistId = (localStorage.getItem('ocs.sync_gist_id') || '').trim();

      // Read device's own subscriptions from ocs.push_subs
      let localSubs = [];
      try {
        localSubs = safeGetJSON('ocs.push_subs', []);
      } catch (e) { localSubs = []; }
      if (!Array.isArray(localSubs)) localSubs = [];

      const ownEndpoints = new Set(localSubs.map(s => s && s.endpoint).filter(Boolean));

      // Fetch gist ocs.push_subs_all (cached in-memory 60s)
      const now = Date.now();
      let gistSubsAll = _pushGistSubsCache;
      if (!gistSubsAll || (now - _pushGistSubsCacheTime) > 60000) {
        if (token && gistId) {
          try {
            const pullResp = await apiFetch('/api/sync', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json; charset=utf-8' },
              body: JSON.stringify({ action: 'pull', token, gistId })
            });
            if (pullResp.ok) {
              const pullData = await pullResp.json();
              if (pullData && pullData.payload) {
                let rawAll = pullData.payload['ocs.push_subs_all'];
                if (typeof rawAll === 'string') {
                  try { rawAll = JSON.parse(rawAll); } catch (e) {}
                }
                if (Array.isArray(rawAll)) {
                  gistSubsAll = rawAll;
                  _pushGistSubsCache = rawAll;
                  _pushGistSubsCacheTime = now;
                }
              }
            }
          } catch (pullErr) {
            console.warn('firePushAlerts: Gist pull cache refresh failed:', pullErr);
          }
        }
      }

      // If gistSubsAll is still null, fallback to local ocs.push_subs_all
      if (!gistSubsAll) {
        try {
          const storedAll = safeGetJSON('ocs.push_subs_all', []);
          if (Array.isArray(storedAll)) gistSubsAll = storedAll;
        } catch (e) {}
      }
      if (!Array.isArray(gistSubsAll)) gistSubsAll = [];

      // Build recipient list: local ocs.push_subs + gist ocs.push_subs_all,
      // dedupe by endpoint, EXCLUDE the device's own endpoint (match by comparing endpoint strings with ocs.push_subs)
      const recipientMap = new Map();
      [...localSubs, ...gistSubsAll].forEach(sub => {
        if (sub && sub.endpoint && !ownEndpoints.has(sub.endpoint)) {
          recipientMap.set(sub.endpoint, sub);
        }
      });

      const subscriptions = Array.from(recipientMap.values());
      if (subscriptions.length === 0 || !token) {
        return;
      }

      const sendResp = await apiFetch('/api/push-send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
        body: JSON.stringify({
          token,
          subscriptions,
          title: title || 'OmniChart Studio',
          body: body || '',
          url: '/'
        })
      });

      if (sendResp.ok) {
        let sendData = null;
        try {
          sendData = await sendResp.json();
        } catch (e) {}

        if (sendData && Array.isArray(sendData.expired) && sendData.expired.length > 0) {
          const expiredSet = new Set(sendData.expired);

          // Prune expired endpoints from local ocs.push_subs
          localSubs = localSubs.filter(s => s && !expiredSet.has(s.endpoint));
          safeSetItem('ocs.push_subs', JSON.stringify(localSubs));

          // Prune from ocs.push_subs_all (in localStorage & memory cache)
          const updatedAll = gistSubsAll.filter(s => s && !expiredSet.has(s.endpoint));
          _pushGistSubsCache = updatedAll;
          safeSetItem('ocs.push_subs_all', JSON.stringify(updatedAll));
        }
      }
    } catch (err) {
      // Fire-and-forget, never throws into the alert engine
      console.warn('firePushAlerts failed (fire-and-forget):', err);
    }
  }

  window.firePushAlerts = firePushAlerts;

  function setLayout(layout, opts = {}) {
    state.layout = layout;
    const grid = document.getElementById('chart-grid');
    grid.className = `chart-grid layout-${layout}`;

    const syncGroup = document.getElementById('sync-group');
    if (syncGroup) {
      syncGroup.classList.toggle('sync-disabled-1x1', layout === '1x1');
    }

    document.querySelectorAll('#layout-selector button').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.layout === layout);
    });

    // Update layout mode badge and show non-intrusive toast
    const layoutBadge = document.getElementById('layout-mode-badge');
    if (layoutBadge) {
      layoutBadge.textContent = layout;
    }
    if (!opts.skipLoad) {
      showToast(`განლაგება: ${layout}`, 'info', 2000);
    }

    // Clamp activeSlotIndex to visible pane count and disconnect live WebSockets on hidden panes
    const visCount = layout === '1x1' ? 1 : (layout === '2x2' ? 4 : 2);
    if (state.activeSlotIndex >= visCount) {
      setActiveSlot(0, { force: true });
    }
    state.panes.forEach((p, idx) => {
      if (p && idx >= visCount) {
        disconnectLiveStream(p);
      }
    });

    // Respect wsAutoSave when persisting layout to workspace storage
    if (!opts.skipLoad && !opts.skipSave && state.wsAutoSave) {
      saveWorkspacePanesState();
    }

    // Multi-stage re-measure to guarantee exact geometry after CSS layout reflow
    requestAnimationFrame(() => {
      state.panes.forEach(p => p && p.resize());
    });
    setTimeout(() => {
      state.panes.forEach(p => p && p.resize());
      if (!opts.skipLoad) {
        loadDataForActivePanes();
      }
    }, 60);
    setTimeout(() => {
      state.panes.forEach(p => p && p.resize());
    }, 250);
    window.OmniProFeatures?.updatePredictionControlsState?.();
    if (typeof state._pushAgentState === 'function') state._pushAgentState();
  }

  async function loadDataForActivePanes() {
    const count = state.layout === '1x1' ? 1 : (state.layout === '2x2' ? 4 : 2);
    const activePanes = [];
    for (let i = 0; i < count; i++) {
      const pane = state.panes[i];
      if (pane) activePanes.push(pane);
    }
    await Promise.all(activePanes.map(pane => loadPaneData(pane)));
  }

  function getNextHigherTF(currentTF) {
    const raw = (currentTF || '1h').trim();
    const isMonth = raw.endsWith('M') || raw === '1M' || raw === '3M' || raw === '6M';
    const isYear = raw.toUpperCase() === '1Y';
    const norm = isYear ? '1Y' : (isMonth ? raw.toUpperCase() : raw.toLowerCase());
    const tfSecMap = {
      '1m': 60, '3m': 180, '5m': 300, '15m': 900, '30m': 1800, '45m': 2700,
      '1h': 3600, '2h': 7200, '3h': 10800, '4h': 14400, '6h': 21600, '12h': 43200,
      '1d': 86400, '3d': 259200, '5d': 432000,
      '1w': 604800, '2w': 1209600, '1M': 2592000, '3M': 7776000, '6M': 15552000, '1Y': 31536000, '1y': 31536000
    };
    const curSec = tfSecMap[norm] || tfSecMap[raw.toLowerCase()] || 3600;
    const list = [
      { tf: '15m', sec: 900 },
      { tf: '1h', sec: 3600 },
      { tf: '4h', sec: 14400 },
      { tf: '1D', sec: 86400 },
      { tf: '3D', sec: 259200 },
      { tf: '1W', sec: 604800 },
      { tf: '2W', sec: 1209600 },
      { tf: '1M', sec: 2592000 },
      { tf: '3M', sec: 7776000 },
      { tf: '6M', sec: 15552000 },
      { tf: '1Y', sec: 31536000 }
    ];
    for (const item of list) {
      if (item.sec > curSec) return item.tf;
    }
    return '1Y';
  }

  async function fetchCandles(symbol, interval) {
    let candles = [];
    let source = '';
    if (!isPredictionSymbol(symbol) && (symbol.includes(':') || (symbol.includes('/') && !symbol.startsWith('^')))) {
      const parts = symbol.includes(':') ? symbol.split(':') : symbol.split('/');
      const s1 = parts[0].trim();
      const s2 = parts[1].trim();
      const [r1, r2] = await Promise.all([
        apiFetch(`/api/klines?symbol=${encodeURIComponent(s1)}&interval=${interval}&limit=1000`).then(r => r.json()),
        apiFetch(`/api/klines?symbol=${encodeURIComponent(s2)}&interval=${interval}&limit=1000`).then(r => r.json())
      ]);
      if (r1.candles && r2.candles) {
        const map2 = new Map(r2.candles.map(c => [c.time, c]));
        candles = [];
        for (const c1 of r1.candles) {
          const c2 = map2.get(c1.time);
          if (c2 && c2.close > 0) {
            candles.push({
              time: c1.time,
              open: c1.open / c2.open,
              high: c1.high / c2.low,
              low: c1.low / c2.high,
              close: c1.close / c2.close,
              volume: (c1.volume || 0) + (c2.volume || 0)
            });
          }
        }
        source = `RATIO (${s1}/${s2})`;
      }
    } else {
      const resp = await apiFetch(`/api/klines?symbol=${encodeURIComponent(symbol)}&interval=${interval}&limit=1000`);
      const data = await resp.json();
      candles = data.candles || [];
      source = data.source;
      if (data.meta && isPredictionSymbol(symbol)) {
        window.OmniPredictionMeta = window.OmniPredictionMeta || {};
        window.OmniPredictionMeta[symbol.toUpperCase()] = data.meta;
      }
    }
    return { candles, source };
  }

  // Multi-Timeframe in-memory cache (Map with 60s TTL)
  const mtfCandleCache = new Map();
  const mtfPendingRequests = new Map();

  function getHigherTfCandlesSync(symbol, higherTF, onLoaded) {
    const key = `${symbol}_${higherTF}`;
    const now = Date.now();
    const entry = mtfCandleCache.get(key);
    if (entry && (now - entry.time < 60000)) {
      return entry.candles;
    }

    if (!mtfPendingRequests.has(key)) {
      const listeners = new Set();
      if (onLoaded) listeners.add(onLoaded);
      mtfPendingRequests.set(key, listeners);

      fetchCandles(symbol, higherTF).then(({ candles }) => {
        mtfCandleCache.set(key, { candles: candles || [], time: Date.now() });
        const callbacks = mtfPendingRequests.get(key);
        mtfPendingRequests.delete(key);
        if (callbacks) {
          callbacks.forEach(cb => {
            try { cb(); } catch (e) {}
          });
        }
      }).catch(err => {
        console.warn(`Higher-TF fetch failed for ${key}:`, err);
        mtfCandleCache.set(key, { candles: [], time: Date.now() });
        mtfPendingRequests.delete(key);
      });
    } else {
      if (onLoaded) {
        mtfPendingRequests.get(key).add(onLoaded);
      }
    }
    return null;
  }
  window.getHigherTfCandlesSync = getHigherTfCandlesSync;

  async function fetchActiveOrderbook(pane) {
    if (!pane || !pane.options) return null;
    const symbol = pane.options.symbol;
    const reqId = (pane._obReqId = (pane._obReqId || 0) + 1);
    try {
      const resp = await apiFetch(`/api/orderbook?symbol=${encodeURIComponent(symbol)}&limit=1000`);
      if (pane._obReqId !== reqId || pane.options.symbol !== symbol) return null;
      if (resp.ok) {
        const obData = await resp.json();
        if (pane._obReqId !== reqId || pane.options.symbol !== symbol) return null;
        pane.setOrderbook(obData);
        if (pane === state.panes[state.activeSlotIndex]) {
          updateOrderbookUI(obData);
        }
        return obData;
      }
    } catch (e) {
      console.warn(`Failed to fetch orderbook for ${symbol}:`, e);
    }
    return null;
  }
  window.fetchActiveOrderbook = fetchActiveOrderbook;

  let _btcLthOnchainCache = null;
  let _btcLthOnchainPromise = null;

  function fetchBtcLthOnchainData(activePane, forceRefresh = false) {
    if (!forceRefresh && _btcLthOnchainCache && _btcLthOnchainCache.ok) {
      if (activePane) {
        if (typeof activePane.setBtcLthOnchainData === 'function') activePane.setBtcLthOnchainData(_btcLthOnchainCache);
        else { activePane._btcLthOnchain = _btcLthOnchainCache; activePane.render(); }
      }
      return Promise.resolve(_btcLthOnchainCache);
    }
    if (!forceRefresh && _btcLthOnchainPromise) {
      return _btcLthOnchainPromise.then(data => {
        if (activePane && data) {
          if (typeof activePane.setBtcLthOnchainData === 'function') activePane.setBtcLthOnchainData(data);
          else { activePane._btcLthOnchain = data; activePane.render(); }
        }
        return data;
      });
    }
    const url = `/api/onchain/btc-lth-inflation${forceRefresh ? '?refresh=1' : ''}`;
    _btcLthOnchainPromise = apiFetch(url)
      .then(r => r.json())
      .then(data => {
        _btcLthOnchainPromise = null;
        if (data && data.ok) {
          _btcLthOnchainCache = data;
          if (data.stale && data.source !== 'BGEOMETRICS_SNAPSHOT') {
            showToast('⚠️ BGeometrics API დროებით მიუწვდომელია — გამოყენებულია დაკეშირებული on-chain მონაცემები', 'warn', 4500);
          }
        } else if (data && data.error) {
          showToast(`⚠️ BTC LTH On-Chain შეცდომა: ${data.error}`, 'warn', 5000);
        }
        (state.panes || []).forEach(p => {
          if (p && (p.indicators || []).some(i => i && i.type === 'BTC_LTH_INFLATION' && i.enabled)) {
            if (typeof p.setBtcLthOnchainData === 'function') p.setBtcLthOnchainData(data);
            else { p._btcLthOnchain = data; p.render(); }
          }
        });
        return data;
      })
      .catch(() => {
        _btcLthOnchainPromise = null;
        return null;
      });
    return _btcLthOnchainPromise;
  }

  const _stockFundamentalsCache = new Map();
  const _stockFundamentalsPromises = new Map();
  let _fundamentalsSnapshotPromise = null;

  function _loadFundamentalsSnapshot() {
    if (!_fundamentalsSnapshotPromise) {
      _fundamentalsSnapshotPromise = _nativeFetch('/data/stock_fundamentals_snapshot.json')
        .then(r => (r && r.ok ? r.json() : null))
        .catch(() => null);
    }
    return _fundamentalsSnapshotPromise;
  }

  function _cacheStockFundamentals(sym, data) {
    if (_stockFundamentalsCache.size >= 64) {
      const oldestKey = _stockFundamentalsCache.keys().next().value;
      if (oldestKey !== undefined) _stockFundamentalsCache.delete(oldestKey);
    }
    _stockFundamentalsCache.set(sym, data);
  }

  function fetchStockFundamentalsData(activePane, forceRefresh = false) {
    const sym = String(activePane?.options?.symbol || '').toUpperCase().trim();
    if (!sym) return Promise.resolve(null);

    if (!forceRefresh && _stockFundamentalsCache.has(sym)) {
      const cached = _stockFundamentalsCache.get(sym);
      if (activePane) {
        if (typeof activePane.setStockFundamentalsData === 'function') activePane.setStockFundamentalsData(cached);
        else { activePane._stockFundamentals = cached; activePane.render(); }
      }
      return Promise.resolve(cached);
    }

    if (!forceRefresh && _stockFundamentalsPromises.has(sym)) {
      return _stockFundamentalsPromises.get(sym).then(data => {
        if (activePane && data && String(activePane.options?.symbol || '').toUpperCase().trim() === sym) {
          if (typeof activePane.setStockFundamentalsData === 'function') activePane.setStockFundamentalsData(data);
          else { activePane._stockFundamentals = data; activePane.render(); }
        }
        return data;
      });
    }

    const url = `/api/yahoo?fundamentals=${encodeURIComponent(sym)}${forceRefresh ? '&refresh=1' : ''}`;
    const prom = apiFetch(url)
      .then(async (r) => {
        if (!r || !r.ok) throw new Error(`HTTP ${r?.status || 0}`);
        return r.json();
      })
      .catch(async () => {
        const snap = await _loadFundamentalsSnapshot();
        const entry = snap?.stocks?.[sym];
        return entry ? Object.assign({ stale: true, source: 'OFFLINE_SNAPSHOT' }, entry) : null;
      })
      .then(data => {
        _stockFundamentalsPromises.delete(sym);
        if (data && data.ok) {
          _cacheStockFundamentals(sym, data);
        } else if (data && data.error) {
          showToast(`⚠️ ფუნდამენტური მონაცემების შეცდომა (${sym}): ${data.error}`, 'warn', 4500);
        }
        (state.panes || []).forEach(p => {
          if (!p) return;
          const pSym = String(p.options?.symbol || '').toUpperCase().trim();
          if (pSym === sym) {
            if (typeof p.setStockFundamentalsData === 'function') p.setStockFundamentalsData(data);
            else { p._stockFundamentals = data; p.render(); }
          }
        });
        return data;
      })
      .catch(() => {
        _stockFundamentalsPromises.delete(sym);
        return null;
      });

    _stockFundamentalsPromises.set(sym, prom);
    return prom;
  }
  window.fetchStockFundamentalsData = fetchStockFundamentalsData;
  window._stockFundamentalsCache = _stockFundamentalsCache;

  let _macroBuffettCache = null;
  let _macroBuffettPromise = null;

  function fetchMacroBuffettData(activePane, forceRefresh = false) {
    if (!forceRefresh && _macroBuffettCache && _macroBuffettCache.ok) {
      if (activePane) {
        if (typeof activePane.setMacroBuffettData === 'function') activePane.setMacroBuffettData(_macroBuffettCache);
        else { activePane._macroBuffettData = _macroBuffettCache; activePane.render(); }
      }
      return Promise.resolve(_macroBuffettCache);
    }
    if (!forceRefresh && _macroBuffettPromise) {
      return _macroBuffettPromise.then(data => {
        if (activePane && data) {
          if (typeof activePane.setMacroBuffettData === 'function') activePane.setMacroBuffettData(data);
          else { activePane._macroBuffettData = data; activePane.render(); }
        }
        return data;
      });
    }
    const url = `/api/yahoo?macro_buffett=1${forceRefresh ? '&refresh=1' : ''}`;
    _macroBuffettPromise = apiFetch(url)
      .then(async (r) => {
        if (!r || !r.ok) throw new Error(`HTTP ${r?.status || 0}`);
        return r.json();
      })
      .catch(async () => {
        const snap = await _loadFundamentalsSnapshot();
        return snap?.macroBuffett ? Object.assign({ stale: true, source: 'OFFLINE_SNAPSHOT' }, snap.macroBuffett) : null;
      })
      .then(data => {
        _macroBuffettPromise = null;
        if (data && data.ok) {
          _macroBuffettCache = data;
        }
        (state.panes || []).forEach(p => {
          if (p && (p.indicators || []).some(i => i && i.type === 'MACRO_BUFFETT' && i.enabled)) {
            if (typeof p.setMacroBuffettData === 'function') p.setMacroBuffettData(data);
            else { p._macroBuffettData = data; p.render(); }
          }
        });
        return data;
      })
      .catch(() => {
        _macroBuffettPromise = null;
        return null;
      });
    return _macroBuffettPromise;
  }
  window.fetchMacroBuffettData = fetchMacroBuffettData;

  async function loadPaneData(pane, resetView = false) {
    const reqId = (pane._loadReqId = (pane._loadReqId || 0) + 1);
    const symbol = pane.options.symbol;
    const interval = pane.options.interval;
    const prevSymbol = pane._loadedSymbol;
    const symbolChanged = !prevSymbol || prevSymbol !== symbol;
    // Timeframe switch: remember the visible time range NOW (before any await/layout change)
    // so the same dates stay on screen after the new candles arrive.
    let pendingTimeWindow = null;
    if (resetView && pane._loadedInterval && pane._loadedInterval !== interval &&
        Array.isArray(pane.candles) && pane.candles.length > 0 &&
        typeof pane.getVisibleTimeWindow === 'function') {
      pendingTimeWindow = pane.getVisibleTimeWindow();
    }

    if (symbolChanged && typeof pane.setOrderbook === 'function') {
      pane.setOrderbook(null);
    }

    // Stop any previous symbol/TF live socket and stale retry handler before loading
    disconnectLiveStream(pane);
    if (pane._retryHandler && pane.canvas) {
      pane.canvas.removeEventListener('click', pane._retryHandler);
      pane._retryHandler = null;
    }

    try {
      // 1. Fetch klines (with synthetic ratio pairs support e.g. ETHUSDT:BTCUSDT or ETH/BTC)
      const { candles, source } = await fetchCandles(symbol, interval);
      if (pane._loadReqId !== reqId || pane.options.symbol !== symbol || pane.options.interval !== interval) return;

      if (candles.length > 0) {
        pane.setCandles(candles, resetView);
        if (pendingTimeWindow && typeof pane.applyTimeWindow === 'function') {
          pane.applyTimeWindow(pendingTimeWindow);
        }
        pane._loadedSymbol = symbol;
        pane._loadedInterval = interval;
      } else if (pane._loadedSymbol !== symbol || pane._loadedInterval !== interval) {
        pane.setCandles([], true);
        pane._loadedSymbol = symbol;
        pane._loadedInterval = interval;
      }

      // Remember which venue served this symbol so the live stream + orderbook
      // pick the matching backend (Binance spot / Bybit spot / Binance futures)
      if (!state.dataSources) state.dataSources = {};
      state.dataSources[symbol.toUpperCase()] = source;
      pane._dataSource = source;

      // Update source badge and Live status badge accurately
      if (pane === state.panes[state.activeSlotIndex]) {
        syncActivePaneHeader(pane);
        if (typeof state._pushAgentState === 'function') state._pushAgentState();
        const sourceBadge = document.getElementById('hdr-active-source');
        if (sourceBadge) {
          sourceBadge.textContent = source || (isPredictionSymbol(symbol) ? (symbol.toUpperCase().startsWith('KALSHI:') ? 'KALSHI' : 'POLYMARKET') : (isCryptoSymbol(symbol) ? 'BINANCE' : 'YAHOO'));
        }

        const liveBadge = document.getElementById('static-mode-badge');
        if (liveBadge) {
          const isLiveCrypto = isCryptoSymbol(symbol) && LIVE_STREAM_SOURCES.includes(source);
          if (isLiveCrypto) {
            const venueLabel = source === 'BINANCE_FUTURES' ? 'Live · Futures' : 'Live';
            liveBadge.className = 'static-mode-badge cloud-mode';
            liveBadge.innerHTML = `<span class="status-dot"></span> ${venueLabel}`;
            liveBadge.title = `${source} პირდაპირი ნაკადი აქტიურია`;
          } else if (isPredictionSymbol(symbol) && (source === 'POLYMARKET' || source === 'KALSHI')) {
            liveBadge.className = 'static-mode-badge cloud-mode';
            liveBadge.innerHTML = `<span class="status-dot" style="background: #a855f7;"></span> Odds (0–100%)`;
            liveBadge.title = `${source} პრედიქშენ მარკეტის ალბათობა (0–100% შკალა)`;
          } else if (source === 'YAHOO_FALLBACK') {
            liveBadge.className = 'static-mode-badge cloud-mode';
            liveBadge.innerHTML = '<span class="status-dot" style="background: #f59e0b;"></span> Fallback';
            liveBadge.title = 'Binance შეზღუდულია: გამოიყენება Yahoo Finance სარეზერვო ნაკადი';
          } else if (!source) {
            liveBadge.className = 'static-mode-badge';
            liveBadge.innerHTML = '<span class="status-dot" style="background: #6b7280;"></span> No data';
            liveBadge.title = `მონაცემები ვერ ჩაიტვირთა (${symbol}) — შეამოწმე სიმბოლო`;
          } else {
            liveBadge.className = 'static-mode-badge cloud-mode';
            liveBadge.innerHTML = '<span class="status-dot" style="background: #3b82f6;"></span> Delayed';
            liveBadge.title = 'დაგვიანებული ნაკადი (Delayed / Polling)';
          }
        }
      }

      // 2. Fetch drawings for this symbol only when symbol changed (or not yet loaded)
      if (symbolChanged || !Array.isArray(pane.drawings)) {
        const drwResp = await apiFetch(`/api/drawings?symbol=${encodeURIComponent(symbol)}`);
        if (pane._loadReqId !== reqId || pane.options.symbol !== symbol || pane.options.interval !== interval) return;
        const drawings = await drwResp.json();
        if (pane._loadReqId !== reqId) return;
        pane.setDrawings(drawings);
        if (pane === state.panes[state.activeSlotIndex]) renderDrawingTree();
      }

      // 3. Fetch orderbook if symbol changed (or orderbook missing) and panel/walls active
      const isActiveSlot = (pane === state.panes[state.activeSlotIndex]);
      const hasLiquidityMap = (pane.indicators || []).some(ind => ind && ind.type === 'LIQUIDITY_MAP' && ind.enabled);
      if ((symbolChanged || !pane.orderbook) && (isActiveSlot || pane.options.showOrderbookWalls || hasLiquidityMap)) {
        await fetchActiveOrderbook(pane);
        if (pane._loadReqId !== reqId) return;
      }

      // 4. Update open trade lines
      pane.setOpenTrades(state.openTrades);
      pane.setAlerts(state.alerts);

      // 4b. Fetch crypto derivatives futures metrics if active on pane
      const hasFuturesInd = (pane.indicators || []).some(ind => ['FUNDING_RATE', 'OPEN_INTEREST', 'LS_RATIO', 'SENTIMENT_EXTREME', 'LIQUIDITY_MAP', 'VOL_SQUEEZE'].includes(ind.type) && ind.enabled);
      if (hasFuturesInd && (!pane._futuresMetrics || pane._futuresMetrics.symbol !== symbol || pane._futuresMetrics.interval !== interval)) {
        try {
          const fResp = await apiFetch(`/api/futures?symbol=${encodeURIComponent(symbol)}&interval=${interval}&limit=200`);
          if (pane._loadReqId !== reqId) return;
          if (fResp.ok) {
            const metrics = await fResp.json();
            if (typeof pane.setFuturesMetrics === 'function') pane.setFuturesMetrics(metrics);
            else { pane._futuresMetrics = metrics; pane.render(); }
            // Never let fabricated derivatives data pass as the real thing
            if (metrics && metrics.source === 'SYNTHETIC_ESTIMATE') {
              showToast('⚠️ ბირჟის futures მონაცემები მიუწვდომელია — გრაფიკზე ნაჩვენებია სინთეტიკური შეფასება (ESTIMATED)', 'warn', 6000);
            }
          }
        } catch (e) {}
      }

      // 4b-2. Fetch BTC LTH on-chain inflation metrics if active on pane
      const hasBtcLthInd = (pane.indicators || []).some(ind => ind && ind.type === 'BTC_LTH_INFLATION' && ind.enabled);
      if (hasBtcLthInd && !pane._btcLthOnchain) {
        fetchBtcLthOnchainData(pane);
      }

      // 4b-3. Fetch Stock Fundamentals & Macro Buffett if active on pane
      const hasStockFundInd = (pane.indicators || []).some(ind => ind && ind.enabled && ['BUFFETT_VALUE', 'STOCK_VALUATION', 'BUFFETT_MOAT'].includes(ind.type));
      if (hasStockFundInd) {
        const curFundSym = String(pane._stockFundamentals?.symbol || '').toUpperCase();
        if (curFundSym !== String(symbol || '').toUpperCase()) {
          if (typeof pane.setStockFundamentalsData === 'function') pane.setStockFundamentalsData(null);
          else pane._stockFundamentals = null;
          fetchStockFundamentalsData(pane);
        }
      }
      const hasMacroBuffettInd = (pane.indicators || []).some(ind => ind && ind.type === 'MACRO_BUFFETT' && ind.enabled);
      if (hasMacroBuffettInd && !pane._macroBuffettData) {
        fetchMacroBuffettData(pane);
      }

      // 4c. Pre-fetch higher-TF candles for any enabled MTF indicators
      const mtfInds = (pane.indicators || []).filter(ind => ind && ind.enabled && (ind.type === 'MTF_EMA' || ind.type === 'MTF_RSI' || ind.type === 'MTF_RADAR'));
      const prefetchedTfs = new Set();
      for (const mtfInd of mtfInds) {
        if (mtfInd.type === 'MTF_RADAR') {
          ['15m', '1h', '4h', '1D', '1W'].forEach(htf => {
            if (!prefetchedTfs.has(htf)) {
              prefetchedTfs.add(htf);
              getHigherTfCandlesSync(symbol, htf, () => {
                if (pane._loadReqId === reqId) {
                  pane.invalidateIndicatorCache();
                  pane.render();
                }
              });
            }
          });
        } else {
          const higherTF = mtfInd.params?.higherTF || getNextHigherTF(interval);
          if (!prefetchedTfs.has(higherTF)) {
            prefetchedTfs.add(higherTF);
            getHigherTfCandlesSync(symbol, higherTF, () => {
              if (pane._loadReqId === reqId) pane.render();
            });
          }
        }
      }

      // 5. Connect Binance Live WebSocket stream for crypto
      if (pane._loadReqId === reqId) {
        connectLiveStream(pane);
      }
    } catch (err) {
      if (pane._loadReqId !== reqId) return;
      console.error(`Failed to load data for ${symbol}:`, err);
      showToast(`ჩარტის ჩატვირთვა ვერ მოხერხდა (${symbol}): ${err.message}`, 'error', 4000);
      if (pane.canvas) {
        const ctx = pane.canvas.getContext('2d');
        if (ctx) {
          const dpr = (typeof window !== 'undefined' && window.devicePixelRatio) ? window.devicePixelRatio : 1;
          const logicalW = pane.canvas.width / dpr;
          const logicalH = pane.canvas.height / dpr;
          ctx.save();
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          ctx.fillStyle = 'rgba(239, 68, 68, 0.12)';
          ctx.fillRect(0, 0, logicalW, logicalH);
          ctx.fillStyle = '#ef4444';
          ctx.font = 'bold 13px -apple-system, BlinkMacSystemFont, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(`⚠️ ვერ ჩაიტვირთა: ${symbol}`, logicalW / 2, logicalH / 2 - 12);
          ctx.fillStyle = '#94a3b8';
          ctx.font = '11px -apple-system, BlinkMacSystemFont, sans-serif';
          ctx.fillText('დააწკაპუნეთ აქ ხელახლა საცდელად (Retry)', logicalW / 2, logicalH / 2 + 12);
          ctx.restore();
          if (pane._retryHandler) {
            pane.canvas.removeEventListener('click', pane._retryHandler);
          }
          pane._retryHandler = () => {
            if (pane._retryHandler) {
              pane.canvas.removeEventListener('click', pane._retryHandler);
              pane._retryHandler = null;
            }
            loadPaneData(pane);
          };
          pane.canvas.addEventListener('click', pane._retryHandler, { once: true });
        }
      }
    }
  }

  // --- 3. Live WebSocket Data Stream (Binance Direct) ---
  function disconnectLiveStream(pane) {
    if (!pane || !pane.options) return;
    const prevWs = state.activeWebSockets[pane.options.paneIndex];
    if (!prevWs) return;
    prevWs._isManualClose = true;
    if (prevWs._reconnectTimer) {
      clearTimeout(prevWs._reconnectTimer);
      prevWs._reconnectTimer = null;
    }
    if (prevWs._pingTimer) {
      clearInterval(prevWs._pingTimer);
      prevWs._pingTimer = null;
    }
    try {
      if (prevWs.readyState === WebSocket.CONNECTING) {
        prevWs.onopen = () => { try { prevWs.close(); } catch (_) {} };
      } else {
        prevWs.close();
      }
    } catch (e) {}
    delete state.activeWebSockets[pane.options.paneIndex];
  }

  function connectLiveStream(pane) {
    const symbol = pane.options.symbol.toLowerCase();
    const interval = pane.options.interval;

    if (!isCryptoSymbol(symbol)) {
      disconnectLiveStream(pane);
      return; // Not a Binance crypto symbol (Stocks / Forex / Custom)
    }

    const BINANCE_WS_STREAM_MAP = {
      '1m': '1m', '3m': '3m', '5m': '5m', '15m': '15m', '30m': '30m', '45m': '15m',
      '1h': '1h', '2h': '2h', '3h': '1h', '4h': '4h', '6h': '6h', '12h': '12h',
      '1d': '1d', '1D': '1d',
      '3d': '3d', '3D': '3d',
      '5d': '1d', '5D': '1d',
      '1w': '1w', '1W': '1w',
      '2w': '1w', '2W': '1w',
      '1M': '1M',
      '3M': '1M',
      '6M': '1M',
      '1y': '1M', '1Y': '1M'
    };
    const wsInterval = BINANCE_WS_STREAM_MAP[interval] || '1h';
    const provider = (state.dataSources && state.dataSources[pane.options.symbol.toUpperCase()]) || pane._dataSource || 'BINANCE';
    const bybitTopic = `kline.${BYBIT_INTERVAL_MAP[interval] || '60'}.${pane.options.symbol.toUpperCase()}`;
    const binanceStream = `${symbol}@kline_${wsInterval}`;
    const streamKey = provider === 'BYBIT' ? `bybit:${bybitTopic}` : `${provider}:${binanceStream}`;

    // No live venue for delayed sources (e.g. Yahoo fallback) — skip the dead socket
    if (provider === 'YAHOO_FALLBACK' || provider === 'YAHOO') {
      disconnectLiveStream(pane);
      return;
    }

    // If stream is already active and healthy for this pane & symbol, keep it
    const existingWs = state.activeWebSockets[pane.options.paneIndex];
    if (existingWs && existingWs._streamKey === streamKey && (existingWs.readyState === WebSocket.OPEN || existingWs.readyState === WebSocket.CONNECTING)) {
      return;
    }

    disconnectLiveStream(pane);

    try {
      const wsUrl = provider === 'BYBIT'
        ? 'wss://stream.bybit.com/v5/public/spot'
        : (provider === 'BINANCE_FUTURES'
          ? `wss://fstream.binance.com/ws/${binanceStream}`
          : `wss://stream.binance.com:9443/ws/${binanceStream}`);
      const ws = new WebSocket(wsUrl);
      ws._streamKey = streamKey;
      ws._isManualClose = false;
      ws._retryCount = pane._wsRetryCount || 0;
      ws._lastSubCandleT = null;
      ws._lastSubCandleVol = 0;

      ws.onopen = () => {
        if (ws._isManualClose || state.activeWebSockets[pane.options.paneIndex] !== ws) {
          try { ws.close(); } catch (_) {}
          return;
        }
        pane._wsRetryCount = 0;
        if (provider === 'BYBIT') {
          try { ws.send(JSON.stringify({ op: 'subscribe', args: [bybitTopic] })); } catch (e) {}
          if (ws._pingTimer) clearInterval(ws._pingTimer);
          ws._pingTimer = setInterval(() => {
            if (ws.readyState === WebSocket.OPEN && !ws._isManualClose) {
              try { ws.send(JSON.stringify({ op: 'ping' })); } catch (_) {}
            }
          }, 20000);
        }
      };

      ws.onmessage = (event) => {
        if (ws._isManualClose || pane._destroyed || state.activeWebSockets[pane.options.paneIndex] !== ws) return;
        if (!pane.options || pane.options.symbol.toLowerCase() !== symbol || pane.options.interval !== interval) return;
        try {
          let msg = JSON.parse(event.data);
          // Normalise Bybit v5 kline pushes to the Binance kline shape
          if (provider === 'BYBIT') {
            if (!msg || msg.op === 'pong' || msg.ret_msg === 'pong') return;
            if (typeof msg.topic !== 'string' || msg.topic !== bybitTopic) return;
            if (!Array.isArray(msg.data) || msg.data.length === 0) return;
            const d = msg.data[0];
            msg = { e: 'kline', k: { t: d.start, o: d.open, h: d.high, l: d.low, c: d.close, v: d.volume } };
          }
          if (msg.e === 'kline' && msg.k) {
            const k = msg.k;
            if (k.s && String(k.s).toLowerCase() !== symbol) return;
            const liveHigh = parseFloat(k.h);
            const liveLow = parseFloat(k.l);
            const liveClose = parseFloat(k.c);
            const liveVol = parseFloat(k.v) || 0;

            const candles = pane.candles;
            if (candles.length > 0) {
              const last = candles[candles.length - 1];
              const isNative1to1 = ['1m', '3m', '5m', '15m', '30m', '1h', '2h', '4h', '6h', '8h', '12h', '1d', '1D', '3d', '3D', '1w', '1W', '1M'].includes(interval)
                && !(provider === 'BYBIT' && (interval === '3d' || interval === '3D'));
              const kTime = Math.floor(k.t / 1000);
              if (isNative1to1) {
                if (last.time === kTime) {
                  candles[candles.length - 1] = {
                    time: kTime,
                    open: parseFloat(k.o),
                    high: liveHigh,
                    low: liveLow,
                    close: liveClose,
                    volume: liveVol
                  };
                } else if (kTime > last.time) {
                  candles.push({
                    time: kTime,
                    open: parseFloat(k.o),
                    high: liveHigh,
                    low: liveLow,
                    close: liveClose,
                    volume: liveVol
                  });
                }
              } else {
                // Aggregated timeframe (45m, 3h, 5d, 2w, 3M, 6M, 1Y, and Bybit 3D): apply volume delta only
                const volDelta = (ws._lastSubCandleT === kTime)
                  ? Math.max(0, liveVol - (ws._lastSubCandleVol || 0))
                  : liveVol;
                ws._lastSubCandleT = kTime;
                ws._lastSubCandleVol = liveVol;

                const step = (typeof IndicatorsEngine !== 'undefined' && IndicatorsEngine.getTfSeconds)
                  ? IndicatorsEngine.getTfSeconds(interval)
                  : ((interval === '5d' || interval === '5D') ? 5 * 86400 : (interval === '2w' || interval === '2W' ? 14 * 86400 : 2592000));
                if (kTime - last.time >= step) {
                  candles.push({
                    time: kTime,
                    open: parseFloat(k.o),
                    high: liveHigh,
                    low: liveLow,
                    close: liveClose,
                    volume: liveVol
                  });
                } else {
                  last.close = liveClose;
                  if (liveHigh > last.high) last.high = liveHigh;
                  if (liveLow < last.low) last.low = liveLow;
                  last.volume = (last.volume || 0) + volDelta;
                }
              }
              pane.render();

              // Check price alerts & open trades against current live price
              checkLivePriceTriggers(pane.options.symbol, liveClose);
            }
          }
        } catch (e) {
          // ignore stream parse errors
        }
      };

      ws.onclose = () => {
        if (ws._pingTimer) {
          clearInterval(ws._pingTimer);
          ws._pingTimer = null;
        }
        if (ws._isManualClose) return;
        if (!pane || !pane.options) return;
        if (pane.options.symbol.toLowerCase() !== symbol || pane.options.interval !== interval) return;
        const retryCount = (pane._wsRetryCount || 0) + 1;
        pane._wsRetryCount = retryCount;
        const delay = Math.min(1000 * Math.pow(2, retryCount - 1), 10000);
        ws._reconnectTimer = setTimeout(() => {
          if (pane.options.symbol.toLowerCase() === symbol && pane.options.interval === interval) {
            connectLiveStream(pane);
          }
        }, delay);
      };

      ws.onerror = () => ws.close();
      state.activeWebSockets[pane.options.paneIndex] = ws;
    } catch (e) {
      console.warn('WebSocket stream error:', e);
    }
  }

  // --- Dropdown Management & Body Portaling for Mobile/PWA ---
  let syncIndicatorModalFn = null;
  function syncIndicatorModalWithActivePane() {
    if (typeof syncIndicatorModalFn === 'function') {
      syncIndicatorModalFn();
    }
  }

  function closeAllDropdowns(exceptMenu = null) {
    document.querySelectorAll('.dropdown-menu').forEach(m => {
      if (m !== exceptMenu) m.classList.add('hidden');
    });
  }

  function portalDropdownMenusToBody() {
    ['menu-tf-dropdown', 'menu-chart-type'].forEach(id => {
      const el = document.getElementById(id);
      if (el && el.parentElement !== document.body) {
        document.body.appendChild(el);
      }
    });

    document.addEventListener('pointerdown', (e) => {
      if (
        !e.target.closest('.dropdown-menu') &&
        !e.target.closest('.dropdown-wrapper') &&
        !e.target.closest('#btn-tf-dropdown') &&
        !e.target.closest('#btn-chart-type')
      ) {
        closeAllDropdowns();
      }
    }, { passive: true });
  }

  function setupMobileTapReliability() {
    const starts = new Map(); // touch identifier -> {x, y, t, sc, sTop, sLeft}
    let _dispatchingSynthClick = false;
    let _lastSynthTap = null;

    function findScrollableAncestor(node) {
      let cur = node && node.nodeType === 1 ? node : node?.parentElement;
      while (cur && cur !== document.body && cur !== document.documentElement) {
        const st = getComputedStyle(cur);
        const canScrollY = (st.overflowY === 'auto' || st.overflowY === 'scroll') && cur.scrollHeight > cur.clientHeight;
        const canScrollX = (st.overflowX === 'auto' || st.overflowX === 'scroll') && cur.scrollWidth > cur.clientWidth;
        if (canScrollY || canScrollX) return cur;
        cur = cur.parentElement;
      }
      return null;
    }

    // Intercept delayed browser ghost-clicks following synthetic touchend activation
    document.addEventListener('click', (e) => {
      if (_dispatchingSynthClick || !e.isTrusted) return;
      if (_lastSynthTap && (Date.now() - _lastSynthTap.ts) < 420) {
        const dx = Math.abs((e.clientX || 0) - _lastSynthTap.x);
        const dy = Math.abs((e.clientY || 0) - _lastSynthTap.y);
        if (e.target === _lastSynthTap.target || _lastSynthTap.target.contains?.(e.target) || (dx < 24 && dy < 24)) {
          _lastSynthTap = null;
          e.stopImmediatePropagation();
          e.preventDefault();
        }
      }
    }, true);

    document.addEventListener('touchstart', (e) => {
      _lastSynthTap = null;
      const t = e.changedTouches && e.changedTouches[0];
      if (!t) return;
      const sc = findScrollableAncestor(e.target);
      starts.set(t.identifier, {
        x: t.clientX,
        y: t.clientY,
        t: Date.now(),
        sc,
        sTop: sc ? sc.scrollTop : 0,
        sLeft: sc ? sc.scrollLeft : 0
      });
    }, { passive: true });

    document.addEventListener('touchcancel', (e) => {
      const t = e.changedTouches && e.changedTouches[0];
      if (t) starts.delete(t.identifier);
    }, { passive: true });

    document.addEventListener('touchend', (e) => {
      const t = e.changedTouches && e.changedTouches[0];
      if (!t) return;
      const s = starts.get(t.identifier);
      starts.delete(t.identifier);
      if (!s) return;

      const interactiveSelector = [
        'button',
        'input[type="checkbox"]',
        'input[type="radio"]',
        '[role="button"]',
        '.wl-item',
        '.sr-item',
        '.ind-card',
        '.tf-menu-row',
        '.ws-item',
        '.cmd-palette-item',
        '.ob-row',
        '.sb-active-ind-left',
        '.legend-symbol',
        '.legend-ind-row',
        '.subpane-title-badge',
        '.cmenu-item'
      ].join(', ');

      let el = e.target && e.target.closest ? e.target.closest(interactiveSelector) : null;
      if (!el || el.disabled) return;
      const labelEl = (el.tagName !== 'BUTTON') ? el.closest('label') : null;
      if (labelEl) {
        const ctrl = labelEl.control || (labelEl.htmlFor && document.getElementById(labelEl.htmlFor)) || null;
        if (!ctrl || (ctrl.type !== 'checkbox' && ctrl.type !== 'radio')) return;
        el = ctrl;
      }
      if (el.tagName === 'INPUT' && el.type !== 'checkbox' && el.type !== 'radio') return;
      if (s.sc && (Math.abs(s.sc.scrollTop - s.sTop) >= 5 || Math.abs(s.sc.scrollLeft - s.sLeft) >= 5)) return;

      const dist = Math.hypot(t.clientX - s.x, t.clientY - s.y);
      const dt = Date.now() - s.t;
      if (dist < 10 && dt < 550) {
        if (e.cancelable) e.preventDefault();
        _lastSynthTap = { ts: Date.now(), x: t.clientX, y: t.clientY, target: el };
        _dispatchingSynthClick = true;
        try {
          el.click();
        } finally {
          _dispatchingSynthClick = false;
        }
      }
    }, { passive: false });

    // Reposition open menus when the top toolbar is horizontally scrolled instead of snapping them shut
    const hc = document.querySelector('.header-controls');
    if (hc) {
      let lastScrollLeft = hc.scrollLeft;
      hc.addEventListener('scroll', () => {
        if (Math.abs(hc.scrollLeft - lastScrollLeft) > 2) {
          lastScrollLeft = hc.scrollLeft;
          window.dispatchEvent(new CustomEvent('ocs-reposition-dropdowns'));
        }
      }, { passive: true });
    }
  }

  function activateSidebarTab(tabName) {
    const targetTab = document.querySelector(`.sb-tab[data-sb="${tabName}"]`);
    const targetPanel = document.getElementById(`sb-panel-${tabName}`);
    if (!targetTab || !targetPanel) return;

    const sidebarEl = document.getElementById('studio-sidebar');
    if (sidebarEl && sidebarEl.classList.contains('collapsed') && window.innerWidth > 900) {
      if (typeof state._toggleSidebar === 'function') state._toggleSidebar(false);
    }

    document.querySelectorAll('.sb-tab').forEach(t => t.classList.remove('active'));
    document.querySelectorAll('.sb-panel').forEach(p => p.classList.remove('active'));
    targetTab.classList.add('active');
    targetPanel.classList.add('active');
    if (tabName === 'objects') renderDrawingTree();

    const mobileTitleMap = {
      watchlist: '📋 Watchlist',
      indicators: 'ƒx ინდიკატორები და სესიები',
      orderbook: '🧱 Order Book & Walls',
      alerts: '🔔 Smart Alerts',
      objects: '🧩 Objects (ნახაზები)',
      import: '📁 CSV / JSON იმპორტი'
    };
    const mobileTitleEl = document.getElementById('sidebar-mobile-title');
    if (mobileTitleEl) {
      mobileTitleEl.textContent = mobileTitleMap[tabName] || targetTab.textContent.trim();
    }

    if (tabName === 'orderbook') {
      const activePane = state.panes[state.activeSlotIndex];
      if (activePane) {
        if (activePane.orderbook) updateOrderbookUI(activePane.orderbook);
        fetchActiveOrderbook(activePane);
      }
    } else if (tabName === 'indicators') {
      syncIndicatorModalWithActivePane();
      syncSidebarWorkspaceSelect();
    }
  }

  function openIndicatorsModal(opts = {}) {
    closeAllDropdowns();
    const sidebar = document.getElementById('studio-sidebar');
    if (sidebar) sidebar.classList.remove('collapsed');

    const isMobile = window.innerWidth <= 900;
    const isAlreadyIndTab = document.getElementById('sb-panel-indicators')?.classList.contains('active');
    const isMobileOpen = sidebar?.classList.contains('mobile-open');

    if (isMobile && opts.toggle && isMobileOpen && isAlreadyIndTab) {
      sidebar.classList.remove('mobile-open');
      document.getElementById('mobile-sheet-backdrop')?.classList.remove('active');
      document.querySelectorAll('.mb-nav-item').forEach(item => {
        item.classList.toggle('active', item.dataset.nav === 'chart');
      });
      return;
    }

    activateSidebarTab('indicators');

    if (isMobile && sidebar) {
      document.getElementById('drawing-toolbar')?.classList.remove('mobile-open');
      document.getElementById('bottom-dock')?.classList.remove('mobile-open');
      document.getElementById('bottom-dock')?.classList.add('collapsed');
      sidebar.classList.add('mobile-open');
      document.getElementById('mobile-sheet-backdrop')?.classList.add('active');
      document.querySelectorAll('.mb-nav-item').forEach(item => {
        item.classList.toggle('active', item.dataset.nav === 'indicators');
      });
    } else {
      if (sidebar && sidebar.classList.contains('collapsed') && typeof state._toggleSidebar === 'function') {
        state._toggleSidebar(false);
      }
      if (opts.focusSearch) {
        const searchEl = document.getElementById('input-search-indicators');
        if (searchEl) setTimeout(() => searchEl.focus(), 40);
      }
    }
  }

  const DEFAULT_SYMBOL_SEARCH_PLACEHOLDER = 'Search Bitcoin, NVDA, AAPL, EURUSD...';

  function openSymbolSearchModal(opts = {}) {
    closeAllDropdowns();
    const modal = document.getElementById('dialog-symbol-search');
    const titleEl = modal?.querySelector('.modal-header h3');
    const input = document.getElementById('input-search-symbol');
    state.symbolSearchMode = opts?.mode === 'compare' ? 'compare' : null;
    if (titleEl) {
      titleEl.textContent = state.symbolSearchMode === 'compare' ? '⚖ Compare Symbol' : '🔍 Search Symbol';
    }
    if (input) {
      input.placeholder = state.symbolSearchMode === 'compare'
        ? 'შესადარებელი სიმბოლო (მაგ. ETHUSDT, BTCUSDT, SPY)...'
        : DEFAULT_SYMBOL_SEARCH_PLACEHOLDER;
      input.value = '';
    }
    if (modal && !modal.open) {
      modal.showModal();
      if (input) input.focus();
      const activeCat = document.querySelector('#dialog-symbol-search .search-category-tabs .btn-tab.active')?.dataset.searchCat || 'ALL';
      renderSearchResults('', activeCat);
    }
  }

  // --- 4. Top Toolbar Handlers ---
  function setupTopToolbar() {
    portalDropdownMenusToBody();
    setupMobileTapReliability();

    // Symbol Search Modal Triggers (Desktop Sidebar + Mobile Header Pill)
    document.getElementById('btn-symbol-search')?.addEventListener('click', openSymbolSearchModal);
    document.getElementById('btn-mobile-symbol-pill')?.addEventListener('click', openSymbolSearchModal);

    // Pinned Timeframe Bar & TV Dropdown
    renderTimeframeBar();
    setupTimeframeDropdown();

    // Chart Type dropdown
    const btnChartType = document.getElementById('btn-chart-type');
    const menuChartType = document.getElementById('menu-chart-type');

    function positionChartTypeMenu() {
      const rect = btnChartType.getBoundingClientRect();
      const menuW = Math.min(200, window.innerWidth - 16);
      menuChartType.style.maxWidth = `${menuW}px`;
      menuChartType.style.top = `${Math.min(window.innerHeight - 140, rect.bottom + 4)}px`;
      if (window.innerWidth <= 600) {
        menuChartType.style.left = `${Math.max(8, Math.min(rect.left, window.innerWidth - menuW - 8))}px`;
      } else {
        menuChartType.style.left = `${Math.max(8, Math.min(rect.left, window.innerWidth - 170))}px`;
      }
      menuChartType.style.right = 'auto';
    }

    btnChartType.addEventListener('click', (e) => {
      e.stopPropagation();
      const isHidden = menuChartType.classList.contains('hidden');
      closeAllDropdowns(menuChartType);

      if (isHidden) {
        positionChartTypeMenu();
        menuChartType.classList.remove('hidden');
      } else {
        menuChartType.classList.add('hidden');
      }
    });

    window.addEventListener('click', (e) => {
      if (!menuChartType.contains(e.target) && !btnChartType.contains(e.target)) {
        menuChartType.classList.add('hidden');
      }
    });

    const repositionChartType = () => {
      if (!menuChartType.classList.contains('hidden')) {
        positionChartTypeMenu();
      }
    };
    window.addEventListener('resize', repositionChartType);
    window.addEventListener('ocs-reposition-dropdowns', repositionChartType);

    menuChartType.querySelectorAll('button').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const type = btn.dataset.type;
        const activePane = state.panes[state.activeSlotIndex];
        if (activePane) {
          activePane.options.chartType = type;
          syncActivePaneHeader(activePane);
    window.OmniProFeatures?.updatePredictionControlsState?.();
          activePane.render();
          saveWorkspacePanesState();
        }
        menuChartType.classList.add('hidden');
      });
    });

    // Theme Switcher Menu
    setupThemeSwitcher();

    // Layout selector buttons
    document.querySelectorAll('#layout-selector button').forEach(btn => {
      btn.addEventListener('click', () => {
        setLayout(btn.dataset.layout);
        saveWorkspacePanesState();
      });
    });

    // Workspaces Manager Dropdown
    setupWorkspacesManager();

    // Sync Checkboxes
    const chkCrosshair = document.getElementById('sync-crosshair');
    if (chkCrosshair) {
      chkCrosshair.addEventListener('change', () => {
        state.syncCrosshair = chkCrosshair.checked;
        saveWorkspacePanesState();
      });
    }

    const chkSymbol = document.getElementById('sync-symbol');
    if (chkSymbol) {
      chkSymbol.addEventListener('change', () => {
        state.syncSymbol = chkSymbol.checked;
        if (state.syncSymbol && state.layout !== '1x1') {
          const activePane = state.panes[state.activeSlotIndex];
          if (activePane) {
            const sym = activePane.options.symbol;
            const visCount = state.layout === '2x2' ? 4 : 2;
            state.panes.forEach((p, idx) => {
              if (idx !== state.activeSlotIndex) {
                p.options.symbol = sym;
                if (idx < visCount) loadPaneData(p, true);
              }
            });
          }
        }
        saveWorkspacePanesState();
      });
    }

    const chkTF = document.getElementById('sync-tf');
    if (chkTF) {
      chkTF.addEventListener('change', () => {
        state.syncTimeframe = chkTF.checked;
        if (state.syncTimeframe && state.layout !== '1x1') {
          const activePane = state.panes[state.activeSlotIndex];
          if (activePane) {
            const tf = activePane.options.interval;
            const visCount = state.layout === '2x2' ? 4 : 2;
            state.panes.forEach((p, idx) => {
              if (idx !== state.activeSlotIndex) {
                p.options.interval = tf;
                if (idx < visCount) loadPaneData(p, true);
              }
            });
          }
        }
        saveWorkspacePanesState();
      });
    }

    // Bar Replay Controls (Drawer trigger + contextual header mini-bar)
    const btnReplayToggle = document.getElementById('btn-replay-toggle');
    const replayActiveBar = document.getElementById('replay-active-bar');
    const btnReplayStep = document.getElementById('btn-replay-step');
    const btnReplayPlay = document.getElementById('btn-replay-play');
    const btnReplayJump = document.getElementById('btn-replay-jump');
    const btnReplayExit = document.getElementById('btn-replay-exit');

    function exitReplayAll() {
      const visCount = state.layout === '1x1' ? 1 : (state.layout === '2x2' ? 4 : 2);
      state.panes.slice(0, visCount).forEach(p => { if (p && p.replayMode) p.exitReplay(); });
      if (replayActiveBar) replayActiveBar.classList.add('hidden');
      if (btnReplayPlay) btnReplayPlay.textContent = '▶';
      btnReplayToggle?.classList.remove('active');
      clearInterval(state.replayTimer);
      state.replayTimer = null;
    }

    if (btnReplayToggle) {
      btnReplayToggle.addEventListener('click', () => {
        const activePane = state.panes[state.activeSlotIndex];
        if (!activePane) return;
        const visCount = state.layout === '1x1' ? 1 : (state.layout === '2x2' ? 4 : 2);
        if (activePane.replayMode) {
          exitReplayAll();
        } else {
          state.panes.slice(0, visCount).forEach(p => {
            if (!p) return;
            p.enterReplay();
            if (p !== activePane && activePane.candles?.length && p.candles?.length) {
              const targetTime = activePane.candles[activePane.replayIndex]?.time;
              if (targetTime) p.setReplayIndex(p.timeToBarIndex(targetTime));
            }
          });
          if (replayActiveBar) replayActiveBar.classList.remove('hidden');
          btnReplayToggle.classList.add('active');
          closeStudioDrawer();
          showToast('⏪ Bar Replay ჩაირთო — გამოიყენეთ ზედა პანელის კონტროლები', 'info', 2200);
        }
      });
    }

    if (btnReplayExit) {
      btnReplayExit.addEventListener('click', exitReplayAll);
    }

    if (btnReplayJump) {
      btnReplayJump.addEventListener('click', () => {
        const activePane = state.panes[state.activeSlotIndex];
        if (!activePane) return;
        activePane.startJumpToBar();
        showToast('✂️ დააჭირეთ სასურველ სანთელს რეპლეის დასაწყებად', 'info', 2500);
      });
    }

    btnReplayStep.addEventListener('click', () => {
      const activePane = state.panes[state.activeSlotIndex];
      if (activePane && activePane.replayMode) {
        const visCount = state.layout === '1x1' ? 1 : (state.layout === '2x2' ? 4 : 2);
        state.panes.slice(0, visCount).forEach(p => {
          if (p && p.replayMode) p.stepReplayForward();
        });
      }
    });

    btnReplayPlay.addEventListener('click', () => {
      const activePane = state.panes[state.activeSlotIndex];
      if (!activePane || !activePane.replayMode) return;
      if (state.replayTimer) {
        clearInterval(state.replayTimer);
        state.replayTimer = null;
        btnReplayPlay.textContent = '▶';
      } else {
        btnReplayPlay.textContent = '⏸';
        const visCount = state.layout === '1x1' ? 1 : (state.layout === '2x2' ? 4 : 2);
        state.replayTimer = setInterval(() => {
          state.panes.slice(0, visCount).forEach(p => {
            if (p && p.replayMode) p.stepReplayForward();
          });
          if (activePane.replayIndex >= activePane.candles.length - 1) {
            clearInterval(state.replayTimer);
            state.replayTimer = null;
            btnReplayPlay.textContent = '▶';
          }
        }, state.replaySpeed);
      }
    });

    // Magnet mode toggle
    const btnMagnet = document.getElementById('btn-magnet-toggle');
    btnMagnet.addEventListener('click', () => {
      const activePane = state.panes[state.activeSlotIndex];
      if (activePane) {
        const nextState = !activePane.options.magnetMode;
        state.panes.forEach(p => {
          if (p) p.options.magnetMode = nextState;
        });
        btnMagnet.classList.toggle('active', nextState);
        showToast(`Magnet mode ${nextState ? 'ENABLED (Snap to OHLC)' : 'DISABLED'}`, 'info', 1200);
      }
    });

    // Channel infinite-extend toggle (applies to NEW channels only)
    const btnChannelExtend = document.getElementById('btn-channel-extend-toggle');
    if (btnChannelExtend) {
      const initialExtend = state.panes.some(p => p && p.options && p.options.channelExtendInfinite);
      btnChannelExtend.classList.toggle('active', initialExtend);
      btnChannelExtend.addEventListener('click', () => {
        const nextState = !state.panes.some(p => p && p.options && p.options.channelExtendInfinite);
        state.panes.forEach(p => { if (p) p.options.channelExtendInfinite = nextState; });
        try { localStorage.setItem('ocs.channel_extend_infinite', nextState ? '1' : '0'); } catch (_) {}
        btnChannelExtend.classList.toggle('active', nextState);
        showToast(nextState ? 'არხები: უსასრულო გაგრძელება ჩართულია (ახალი არხებისთვის)' : 'არხები: უსასრულო გაგრძელება გამორთულია', 'info', 1600);
      });
    }

    // Screenshot export & native share sheet
    document.getElementById('btn-screenshot').addEventListener('click', async () => {
      const activePane = state.panes[state.activeSlotIndex];
      if (!activePane || !activePane.canvas) return;

      const sym = activePane.options.symbol || 'BTCUSDT';
      const interval = activePane.options.interval || '1D';
      const filename = `omnichart-${sym}-${interval}.png`;
      const shareText = `OmniChart Studio — ${sym} ${interval}`;

      const fallbackDownload = (dataUrl) => {
        const link = document.createElement('a');
        link.download = filename;
        link.href = dataUrl;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        showToast('Chart image exported!', 'success');
      };

      try {
        const dataUrl = activePane.canvas.toDataURL('image/png');
        // Synchronously convert DataURL to Blob to preserve user activation gesture
        const arr = dataUrl.split(',');
        const mime = (arr[0].match(/:(.*?);/) || [])[1] || 'image/png';
        const bstr = atob(arr[1]);
        let n = bstr.length;
        const u8arr = new Uint8Array(n);
        while (n--) {
          u8arr[n] = bstr.charCodeAt(n);
        }
        const blob = new Blob([u8arr], { type: mime });
        const file = new File([blob], filename, { type: 'image/png' });

        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          try {
            await navigator.share({
              files: [file],
              text: shareText
            });
          } catch (shareErr) {
            if (shareErr && shareErr.name !== 'AbortError') {
              fallbackDownload(dataUrl);
            }
          }
        } else {
          fallbackDownload(dataUrl);
        }
      } catch (err) {
        console.error('Snapshot share/export error:', err);
        showToast('Snapshot export failed', 'error');
      }
    });

    // Maximize Main Chart Pane (collapse bottom indicator subpanes, keep overlay indicators & UI)
    const maxChartBtn = document.getElementById('btn-maximize-chart');
    if (maxChartBtn) {
      maxChartBtn.addEventListener('click', () => {
        if (typeof state._toggleMaximizeMainChart === 'function') {
          state._toggleMaximizeMainChart();
        }
      });
    }

    // Fullscreen toggle
    document.getElementById('btn-fullscreen').addEventListener('click', () => {
      if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen?.().catch(() => {});
      } else {
        document.exitFullscreen?.().catch(() => {});
      }
    });
  }

  // --- 5. Left Drawing Toolbar Handlers ---
  function setupDrawingToolbar() {
    const toolbar = document.getElementById('drawing-toolbar');
    toolbar.querySelectorAll('.tool-btn[data-tool]').forEach(btn => {
      btn.addEventListener('click', () => {
        const tool = btn.dataset.tool;
        toolbar.querySelectorAll('.tool-btn[data-tool]').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');

        const activePane = state.panes[state.activeSlotIndex];
        if (activePane) {
          activePane.activeTool = tool;
        }

        // On mobile view, auto-close toolbar and backdrop so user can draw immediately
        if (window.innerWidth <= 900) {
          toolbar.classList.remove('mobile-open');
          const backdrop = document.getElementById('mobile-sheet-backdrop');
          if (backdrop) backdrop.classList.remove('active');
          document.querySelectorAll('.mb-nav-item').forEach(b => {
            b.classList.toggle('active', b.dataset.nav === 'chart');
          });
        }
      });
    });

    // Clear drawings button
    document.getElementById('btn-clear-drawings').addEventListener('click', async () => {
      const activePane = state.panes[state.activeSlotIndex];
      if (!activePane) return;
      const sym = (activePane.options.symbol || '').toUpperCase();
      const okToClear = (typeof ocsConfirm === 'function')
        ? await ocsConfirm(`წავშალოთ ყველა ნახაზი ${sym}-ზე?`)
        : confirm(`Clear all drawings on ${sym}?`);
      if (okToClear) {
        try {
          await apiFetch(`/api/drawings?symbol=${encodeURIComponent(sym)}`, { method: 'DELETE' });
          state.panes.forEach(p => {
            if (p && String(p.options.symbol || '').toUpperCase() === sym) {
              if ((p.drawings || []).length > 0 && typeof p.pushDrawingSnapshot === 'function') p.pushDrawingSnapshot();
              p.setDrawings([]);
            }
          });
          renderDrawingTree();
          showToast('Drawings cleared.', 'info');
        } catch (err) {
          console.error('Failed to clear drawings:', err);
        }
      }
    });
  }

  // --- 6. Bottom Collapsible Dock (Script Studio & Paper Trading) ---
  function setupBottomDock() {
    const dock = document.getElementById('bottom-dock');
    const toggleBtn = document.getElementById('btn-toggle-bottom-dock');
    const maximizeBtn = document.getElementById('btn-maximize-bottom-dock');

    // Draggable Dock Resizer
    const dockResizeHandle = document.getElementById('dock-resize-handle');
    if (dockResizeHandle && dock) {
      const savedH = localStorage.getItem('ocs.dock_height');
      if (savedH) {
        const parsedH = parseInt(savedH, 10);
        if (parsedH >= 140 && parsedH <= window.innerHeight * 0.78) {
          dock.style.height = `${parsedH}px`;
        }
      }

      let isDraggingDock = false;
      let startY = 0;
      let startH = 0;
      let dockResizeRaf = null;

      const onDockMouseMove = (e) => {
        if (!isDraggingDock) return;
        const clientY = e.touches ? e.touches[0].clientY : e.clientY;
        const delta = startY - clientY;
        let newH = startH + delta;
        const minH = 140;
        const maxH = Math.floor(window.innerHeight * 0.78);
        if (newH < minH) newH = minH;
        if (newH > maxH) newH = maxH;
        dock.style.height = `${newH}px`;
        if (!dockResizeRaf) {
          dockResizeRaf = requestAnimationFrame(() => {
            dockResizeRaf = null;
            state.panes.forEach(p => p && p.resize());
          });
        }
      };

      const onDockMouseUp = () => {
        if (!isDraggingDock) return;
        isDraggingDock = false;
        if (dockResizeRaf) {
          cancelAnimationFrame(dockResizeRaf);
          dockResizeRaf = null;
        }
        dock.classList.remove('is-resizing');
        document.removeEventListener('mousemove', onDockMouseMove);
        document.removeEventListener('mouseup', onDockMouseUp);
        document.removeEventListener('touchmove', onDockMouseMove);
        document.removeEventListener('touchend', onDockMouseUp);
        const currentH = parseInt(dock.style.height, 10);
        if (currentH) {
          safeSetItem('ocs.dock_height', String(currentH));
        }
        state.panes.forEach(p => p && p.resize());
      };

      dockResizeHandle.addEventListener('dblclick', (e) => {
        e.stopPropagation();
        dock.style.height = '340px';
        localStorage.removeItem('ocs.dock_height');
        state.panes.forEach(p => p && p.resize());
      });

      const startDockDrag = (e) => {
        if (dock.classList.contains('collapsed') || dock.classList.contains('maximized')) return;
        isDraggingDock = true;
        startY = e.touches ? e.touches[0].clientY : e.clientY;
        startH = dock.offsetHeight;
        dock.classList.add('is-resizing');
        document.addEventListener('mousemove', onDockMouseMove, { passive: true });
        document.addEventListener('mouseup', onDockMouseUp);
        document.addEventListener('touchmove', onDockMouseMove, { passive: true });
        document.addEventListener('touchend', onDockMouseUp);
      };

      dockResizeHandle.addEventListener('mousedown', startDockDrag);
      dockResizeHandle.addEventListener('touchstart', startDockDrag, { passive: true });
    }

    if (maximizeBtn) {
      maximizeBtn.addEventListener('click', () => {
        if (dock.classList.contains('collapsed')) {
          dock.classList.remove('collapsed');
          toggleBtn.textContent = '▼';
        }
        dock.classList.toggle('maximized');
        const isMax = dock.classList.contains('maximized');
        maximizeBtn.textContent = isMax ? '❐' : '⛶';
        maximizeBtn.title = isMax ? 'ჩვეულებრივი ზომა (Restore)' : 'გადიდება / Fullscreen (⛶)';
        setTimeout(() => state.panes.forEach(p => p && p.resize()), 210);
      });
    }

    toggleBtn.addEventListener('click', () => {
      if (dock.classList.contains('maximized')) {
        dock.classList.remove('maximized');
        if (maximizeBtn) {
          maximizeBtn.textContent = '⛶';
          maximizeBtn.title = 'გადიდება / Fullscreen (⛶)';
        }
      }
      if (window.innerWidth <= 900) {
        if (dock.classList.contains('mobile-open') || !dock.classList.contains('collapsed')) {
          closeAllMobileSheets();
        } else {
          dock.classList.remove('collapsed');
          dock.classList.add('mobile-open');
          document.getElementById('mobile-sheet-backdrop')?.classList.add('active');
        }
        toggleBtn.textContent = dock.classList.contains('collapsed') ? '▲' : '▼';
        return;
      }
      dock.classList.toggle('collapsed');
      toggleBtn.textContent = dock.classList.contains('collapsed') ? '▲' : '▼';
      setTimeout(() => state.panes.forEach(p => p && p.resize()), 210);
    });

    document.querySelector('.dock-header')?.addEventListener('dblclick', (e) => {
      if (e.target.closest('button') || e.target.closest('.dock-tab-btn')) return;
      maximizeBtn?.click();
    });

    // Tabs switching
    document.querySelectorAll('.dock-tab-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.dock-tab-btn').forEach(b => b.classList.remove('active'));
        document.querySelectorAll('.dock-panel').forEach(p => p.classList.remove('active'));
        btn.classList.add('active');
        document.getElementById(`panel-${btn.dataset.dock}`).classList.add('active');
        if (btn.dataset.dock === 'paper-trading') {
          renderTradesTable();
          renderPendingTradesTable();
          renderClosedTradesTable();
        }
        if (btn.dataset.dock === 'portfolio') {
          renderPortfolioDashboard();
        }
        if (btn.dataset.dock === 'calendar') {
          loadAndRenderCalendar();
        }
        if (btn.dataset.dock === 'predictions') {
          window.OmniProFeatures?.loadPredictionMarkets?.();
        }
        if (btn.dataset.dock === 'ai-studio') {
          window.OmniVeniceAI?.onTabOpened?.();
        }
        if (dock.classList.contains('collapsed')) {
          dock.classList.remove('collapsed');
          toggleBtn.textContent = '▼';
          setTimeout(() => state.panes.forEach(p => p && p.resize()), 210);
        }
      });
    });

    // --- Script Studio Logic ---
    const scriptEditor = document.getElementById('script-editor');
    const selectPreset = document.getElementById('select-script-preset');
    const inputScriptName = document.getElementById('input-script-name');
    const checkOverlay = document.getElementById('check-script-overlay');
    const dockStatus = document.getElementById('dock-status-msg');

    const presetIdMap = {
      ema_cross: 1,
      keltner: 2,
      momentum: 3,
      adapt_efv: 4,
      fractal_harmonic: 5,
      boiling_point: 6,
      btc_confluence: 7,
      btc_confluence_pi: 8,
      global_liquidity: 9,
      global_m2: 10,
      uvov: 11,
      halving_profit: 12,
      sentiment_extreme: 13,
      btc_apex_adaptive: 14
    };

    const presets = {};
    for (const [key, id] of Object.entries(presetIdMap)) {
      const match = DEFAULT_STATIC_SCRIPTS.find(s => s.id === id);
      presets[key] = match ? match.code : "";
    }
    presets.uv_ov = presets.uvov;

    scriptEditor.value = presets.ema_cross;

    async function refreshUserSavedScriptPresets(selectedValue = null) {
      if (!selectPreset) return;
      try {
        const resp = await apiFetch('/api/scripts');
        if (!resp.ok) return;
        const savedList = await resp.json();
        state.customScripts = Array.isArray(savedList) ? savedList : [];
        let userGroup = selectPreset.querySelector('optgroup[data-user-scripts="1"]');
        if (userGroup) userGroup.remove();
        const savedCustom = state.customScripts.filter(s => s && s.id && !presetIdMap[s.id] && !DEFAULT_STATIC_SCRIPTS.some(d => d.name === s.name));
        if (savedCustom.length > 0) {
          userGroup = document.createElement('optgroup');
          userGroup.label = '💾 შენახული სკრიპტები';
          userGroup.dataset.userScripts = '1';
          savedCustom.forEach(s => {
            const opt = document.createElement('option');
            opt.value = `user_script_${s.id}`;
            opt.textContent = s.name || `Script #${s.id}`;
            presets[opt.value] = s.code || '';
            presets[`__meta_${opt.value}`] = s;
            userGroup.appendChild(opt);
          });
          selectPreset.appendChild(userGroup);
        }
        if (selectedValue) selectPreset.value = selectedValue;
      } catch (_) {}
    }
    refreshUserSavedScriptPresets();

    selectPreset.addEventListener('change', () => {
      const code = presets[selectPreset.value];
      if (code !== undefined) {
        scriptEditor.value = code;
        const meta = presets[`__meta_${selectPreset.value}`];
        inputScriptName.value = meta ? meta.name : selectPreset.options[selectPreset.selectedIndex].text;
        checkOverlay.checked = meta
          ? !!meta.overlay
          : (selectPreset.value === 'ema_cross' || selectPreset.value === 'keltner' || selectPreset.value === 'halving_profit' || selectPreset.value === 'btc_apex_adaptive');
      }
    });

    let scriptRunSeq = 0;
    document.getElementById('btn-run-script').addEventListener('click', async () => {
      const activePane = state.panes[state.activeSlotIndex];
      if (!activePane) return;
      const runSeq = ++scriptRunSeq;
      const runBtn = document.getElementById('btn-run-script');
      const code = scriptEditor.value;
      const candles = activePane.getActiveCandles();
      const opts = { overlay: checkOverlay.checked };

      if (runBtn) runBtn.disabled = true;
      dockStatus.textContent = 'Running script...';
      dockStatus.style.color = 'var(--text-muted)';

      try {
        const res = typeof IndicatorsEngine.runCustomScriptAsync === 'function'
          ? await IndicatorsEngine.runCustomScriptAsync(code, candles, opts)
          : IndicatorsEngine.runCustomScript(code, candles, opts);

        if (runSeq !== scriptRunSeq) return;
        if (state.panes[state.activeSlotIndex] !== activePane) {
          showToast('Active pane changed while running script', 'info');
          return;
        }

        if (res.success) {
          activePane.setCustomScriptResults(res);
          dockStatus.textContent = `Script executed: ${res.plots.length} plots, ${res.shapes.length} signals`;
          dockStatus.style.color = '#10b981';
          showToast('Custom script applied to chart!', 'success');
        } else {
          dockStatus.textContent = `Error: ${res.error}`;
          dockStatus.style.color = '#ef4444';
          showToast(`Script syntax error: ${res.error}`, 'error');
        }
      } catch (err) {
        if (runSeq !== scriptRunSeq) return;
        dockStatus.textContent = `Error: ${err?.message || err}`;
        dockStatus.style.color = '#ef4444';
        showToast(`Script error: ${err?.message || err}`, 'error');
      } finally {
        if (runBtn && runSeq === scriptRunSeq) runBtn.disabled = false;
      }
    });

    document.getElementById('btn-save-script').addEventListener('click', async () => {
      const name = inputScriptName.value.trim() || 'Custom Script';
      const code = scriptEditor.value;
      const overlay = checkOverlay.checked;

      try {
        const resp = await apiFetch('/api/scripts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name, code, overlay, enabled: 1 })
        });
        const saved = await resp.json();
        await refreshUserSavedScriptPresets(`user_script_${saved.id}`);
        showToast(`Script "${saved.name}" saved to database!`, 'success');
      } catch (err) {
        showToast('Failed to save script', 'error');
      }
    });

    document.getElementById('btn-reset-script').addEventListener('click', () => {
      const activePane = state.panes[state.activeSlotIndex];
      if (activePane) {
        activePane.setCustomScriptResults(null);
        dockStatus.textContent = 'Script cleared';
        dockStatus.style.color = 'var(--text-sub)';
      }
    });

    // --- Paper Trading Form & Terminal ---
    let orderSide = 'BUY';
    const btnBuy = document.getElementById('btn-side-buy');
    const btnSell = document.getElementById('btn-side-sell');

    btnBuy.addEventListener('click', () => {
      orderSide = 'BUY';
      btnBuy.className = 'btn-side active-buy';
      btnSell.className = 'btn-side';
    });

    btnSell.addEventListener('click', () => {
      orderSide = 'SELL';
      btnSell.className = 'btn-side active-sell';
      btnBuy.className = 'btn-side';
    });

      const activeEl = document.getElementById('btn-submit-order');
      const orderSymInput = document.getElementById('order-symbol');
      if (orderSymInput && !orderSymInput._clearBound) {
        orderSymInput._clearBound = true;
        orderSymInput.addEventListener('change', () => {
          const ep = document.getElementById('order-entry-price');
          const sp = document.getElementById('order-sl-price');
          const tp = document.getElementById('order-tp-price');
          if (ep) ep.value = '';
          if (sp) sp.value = '';
          if (tp) tp.value = '';
        });
      }

    activeEl?.addEventListener('click', async () => {
      const activePane = state.panes[state.activeSlotIndex];
      const rawOrderSym = (document.getElementById('order-symbol').value.trim() || 'BTCUSDT');
      const symbol = isPredictionSymbol(rawOrderSym) ? normalizePredictionSymbol(rawOrderSym) : rawOrderSym.toUpperCase();
      const orderType = (document.getElementById('order-type').value || 'MARKET').toUpperCase();

      let marketPrice = null;
      if (activePane && activePane.options.symbol.toUpperCase() === symbol.toUpperCase() && activePane.candles?.length) {
        marketPrice = activePane.candles[activePane.candles.length - 1].close;
      } else {
        const matchingPane = state.panes.find(p => p && p.options && p.options.symbol.toUpperCase() === symbol.toUpperCase() && p.candles?.length);
        if (matchingPane) {
          marketPrice = matchingPane.candles[matchingPane.candles.length - 1].close;
        } else if (_lastSymbolPrices.has(symbol.toUpperCase())) {
          marketPrice = _lastSymbolPrices.get(symbol.toUpperCase());
        } else {
          const item = (state.watchlist || []).find(w => w.symbol.toUpperCase() === symbol.toUpperCase());
          if (item && item.price) marketPrice = parseFloat(item.price);
          else {
            const ticker = (state.binanceTickers || []).find(t => t.symbol.toUpperCase() === symbol.toUpperCase());
            if (ticker && ticker.price) marketPrice = parseFloat(ticker.price);
          }
        }
      }
      if (!marketPrice || !Number.isFinite(marketPrice) || marketPrice <= 0) {
        showToast(`Live market price for ${symbol} is not loaded yet`, 'warn');
        return;
      }

      const entryInputEl = document.getElementById('order-entry-price');
      const rawEntry = parseFloat(entryInputEl ? entryInputEl.value : '');
      if (orderType !== 'MARKET' && (!Number.isFinite(rawEntry) || rawEntry <= 0)) {
        showToast('LIMIT ორდერს სჭირდება ვალიდური Entry Price ($)', 'warn');
        if (entryInputEl && typeof entryInputEl.focus === 'function') entryInputEl.focus();
        return;
      }
      const entryPrice = orderType === 'MARKET' ? marketPrice : rawEntry;

      const rawSl = document.getElementById('order-sl-price').value.trim();
      const rawTp = document.getElementById('order-tp-price').value.trim();
      const slPrice = rawSl !== '' ? parseFloat(rawSl) : null;
      const tpPrice = rawTp !== '' ? parseFloat(rawTp) : null;
      const sizeUsd = parseFloat(document.getElementById('order-size-usd').value);

      if (!Number.isFinite(sizeUsd) || sizeUsd <= 0) {
        showToast('მიუთითეთ ვალიდური პოზიციის ზომა ($ > 0)', 'warn');
        return;
      }
      const isBuy = orderSide === 'BUY' || orderSide === 'LONG';
      if (slPrice !== null && (!Number.isFinite(slPrice) || slPrice <= 0 || (isBuy ? slPrice >= entryPrice : slPrice <= entryPrice))) {
        showToast(isBuy ? 'LONG SL უნდა იყოს Entry ფასზე დაბალი' : 'SHORT SL უნდა იყოს Entry ფასზე მაღალი', 'warn');
        return;
      }
      if (tpPrice !== null && (!Number.isFinite(tpPrice) || tpPrice <= 0 || (isBuy ? tpPrice <= entryPrice : tpPrice >= entryPrice))) {
        showToast(isBuy ? 'LONG TP უნდა იყოს Entry ფასზე მაღალი' : 'SHORT TP უნდა იყოს Entry ფასზე დაბალი', 'warn');
        return;
      }

      try {
        const resp = await apiFetch('/api/trades/open', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            symbol,
            side: orderSide,
            orderType,
            entryPrice,
            slPrice,
            tpPrice,
            sizeUsd
          })
        });
        const trade = await resp.json();
        if (!resp.ok || trade?.error) {
          showToast(trade?.error || `Failed to place order (${resp.status})`, 'error');
          return;
        }
        playAudioPing('order');
        showToast(`Paper ${orderSide} trade #${trade.id} placed at $${formatAssetPrice(entryPrice)}`, 'success');
        await loadTrades();
      } catch (err) {
        showToast('Error opening trade', 'error');
      }
    });

    initCalendar();
  }

  // --- 7. Sidebar Panels: Watchlist, Orderbook & CSV Datasets ---
  function setupSidebar() {
    const btnCloseMobileSidebar = document.getElementById('btn-close-mobile-sidebar');
    if (btnCloseMobileSidebar) {
      btnCloseMobileSidebar.addEventListener('click', (e) => {
        e.stopPropagation();
        closeAllMobileSheets();
      });
    }

    // Draggable Sidebar Resizer & Desktop Collapse/Expand Toggle
    const sidebar = document.getElementById('studio-sidebar');
    const sidebarResizeHandle = document.getElementById('sidebar-resize-handle');
    const btnToggleSidebar = document.getElementById('btn-toggle-sidebar');

    const applySidebarCollapsed = (collapsed) => {
      if (!sidebar) return;
      const isCol = !!collapsed;
      sidebar.classList.toggle('collapsed', isCol);
      if (btnToggleSidebar) btnToggleSidebar.classList.toggle('active', !isCol);
      safeSetItem('ocs.sidebar_collapsed', isCol ? 'true' : 'false');
      requestAnimationFrame(() => state.panes.forEach(p => p && p.resize()));
      setTimeout(() => state.panes.forEach(p => p && p.resize()), 200);
    };
    state._toggleSidebar = (forceCollapsed) => {
      if (!sidebar) return false;
      const next = typeof forceCollapsed === 'boolean' ? forceCollapsed : !sidebar.classList.contains('collapsed');
      applySidebarCollapsed(next);
      return next;
    };
    if (btnToggleSidebar) {
      btnToggleSidebar.addEventListener('click', () => {
        state._toggleSidebar();
      });
    }
    if (sidebar && localStorage.getItem('ocs.sidebar_collapsed') === 'true') {
      applySidebarCollapsed(true);
    }

    if (sidebarResizeHandle && sidebar) {
      const savedW = localStorage.getItem('ocs.sidebar_width');
      if (savedW) {
        const parsedW = parseInt(savedW, 10);
        if (parsedW >= 220 && parsedW <= 480) {
          sidebar.style.width = `${parsedW}px`;
        }
      }

      let isDraggingSidebar = false;
      let startX = 0;
      let startW = 0;
      let sidebarResizeRaf = null;

      const onSidebarMouseMove = (e) => {
        if (!isDraggingSidebar) return;
        const clientX = e.touches ? e.touches[0].clientX : e.clientX;
        const delta = startX - clientX;
        let newW = startW + delta;
        const minW = 220;
        const maxW = 480;
        if (newW < minW) newW = minW;
        if (newW > maxW) newW = maxW;
        sidebar.style.width = `${newW}px`;
        if (!sidebarResizeRaf) {
          sidebarResizeRaf = requestAnimationFrame(() => {
            sidebarResizeRaf = null;
            state.panes.forEach(p => p && p.resize());
          });
        }
      };

      const onSidebarMouseUp = () => {
        if (!isDraggingSidebar) return;
        isDraggingSidebar = false;
        if (sidebarResizeRaf) {
          cancelAnimationFrame(sidebarResizeRaf);
          sidebarResizeRaf = null;
        }
        sidebar.classList.remove('is-resizing');
        document.removeEventListener('mousemove', onSidebarMouseMove);
        document.removeEventListener('mouseup', onSidebarMouseUp);
        document.removeEventListener('touchmove', onSidebarMouseMove);
        document.removeEventListener('touchend', onSidebarMouseUp);
        const currentW = parseInt(sidebar.style.width, 10);
        if (currentW) {
          safeSetItem('ocs.sidebar_width', String(currentW));
        }
        state.panes.forEach(p => p && p.resize());
      };

      sidebarResizeHandle.addEventListener('dblclick', () => {
        sidebar.style.width = '310px';
        safeSetItem('ocs.sidebar_width', '310');
        state.panes.forEach(p => p && p.resize());
      });

      const startSidebarDrag = (e) => {
        isDraggingSidebar = true;
        startX = e.touches ? e.touches[0].clientX : e.clientX;
        startW = sidebar.offsetWidth;
        sidebar.classList.add('is-resizing');
        document.addEventListener('mousemove', onSidebarMouseMove, { passive: true });
        document.addEventListener('mouseup', onSidebarMouseUp);
        document.addEventListener('touchmove', onSidebarMouseMove, { passive: true });
        document.addEventListener('touchend', onSidebarMouseUp);
      };

      sidebarResizeHandle.addEventListener('mousedown', startSidebarDrag);
      sidebarResizeHandle.addEventListener('touchstart', startSidebarDrag, { passive: true });
    }

    // Sidebar Tabs
    document.querySelectorAll('.sb-tab').forEach(tab => {
      tab.addEventListener('click', () => {
        activateSidebarTab(tab.dataset.sb);
      });
    });

    // Object Tree (drawings panel) actions
    const drawingsList = document.getElementById('sb-drawings-list');
    if (drawingsList) {
      drawingsList.addEventListener('click', (e) => {
        const activePane = state.panes[state.activeSlotIndex];
        if (!activePane) return;
        const row = e.target.closest('[data-drawing-id]');
        if (!row) return;
        const id = row.dataset.drawingId;
        const btn = e.target.closest('[data-drawing-action]');
        if (btn) {
          const action = btn.dataset.drawingAction;
          const d = (activePane.drawings || []).find(x => x.id === id);
          if (!d) return;
          if (action === 'vis') activePane.setDrawingHidden(id, !d.hidden);
          else if (action === 'lock') activePane.setDrawingLocked(id, !d.locked);
          else if (action === 'delete') activePane.deleteDrawingById(id);
          renderDrawingTree();
          return;
        }
        activePane.selectDrawingById(id);
        renderDrawingTree();
      });
      drawingsList.addEventListener('dblclick', async (e) => {
        const row = e.target.closest('[data-drawing-id]');
        if (!row) return;
        const activePane = state.panes[state.activeSlotIndex];
        const d = activePane && (activePane.drawings || []).find(x => x.id === row.dataset.drawingId);
        if (!d) return;
        const current = d.label || d.text || drawingDisplayName(d);
        const next = (typeof window.ocsPrompt === 'function')
          ? await window.ocsPrompt('ნახაზის სახელი', current)
          : prompt('Drawing name:', current);
        if (next === null || next === undefined) return;
        activePane.renameDrawing(d.id, next);
        renderDrawingTree();
      });
    }
    const btnDrawingsToggleAllVis = document.getElementById('btn-drawings-toggle-all-vis');
    if (btnDrawingsToggleAllVis) {
      btnDrawingsToggleAllVis.addEventListener('click', () => {
        const activePane = state.panes[state.activeSlotIndex];
        if (!activePane) return;
        const anyVisible = (activePane.drawings || []).some(d => !d.hidden);
        activePane.setAllDrawingsHidden(anyVisible);
        renderDrawingTree();
      });
    }

    // Watchlist Category Filters
    document.querySelectorAll('.watchlist-filter .btn-filter').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.watchlist-filter .btn-filter').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        renderWatchlist(btn.dataset.cat);
      });
    });

    // Order Book Mode, Venue & Controls
    document.querySelectorAll('.ob-mode-toggle [data-ob-mode]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.obMode = btn.dataset.obMode || 'split';
        document.querySelectorAll('.ob-mode-toggle [data-ob-mode]').forEach(b => b.classList.toggle('active', b === btn));
        const activePane = state.panes[state.activeSlotIndex];
        if (activePane && activePane.orderbook) updateOrderbookUI(activePane.orderbook);
      });
    });

    document.querySelectorAll('#ob-venue-toggle [data-venue]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.obVenue = btn.dataset.venue || 'spot';
        document.querySelectorAll('#ob-venue-toggle [data-venue]').forEach(b => b.classList.toggle('active', b === btn));
        _smoothedImbalanceRatio = null;
        if (typeof _prevObRowUsd !== 'undefined') _prevObRowUsd.clear();
        const activePane = state.panes[state.activeSlotIndex];
        if (activePane && activePane.orderbook) updateOrderbookUI(activePane.orderbook);
      });
    });

    const selectObTick = document.getElementById('ob-tick-group');
    if (selectObTick) {
      selectObTick.addEventListener('change', (e) => {
        state.obTickSize = e.target.value;
        const activePane = state.panes[state.activeSlotIndex];
        if (activePane && activePane.orderbook) updateOrderbookUI(activePane.orderbook);
      });
    }

    const spreadBarEl = document.getElementById('ob-spread');
    if (spreadBarEl) {
      spreadBarEl.addEventListener('click', () => {
        const ladder = document.getElementById('ob-ladder-container');
        if (!ladder) return;
        const targetScroll = spreadBarEl.offsetTop - (ladder.clientHeight / 2) + (spreadBarEl.offsetHeight / 2);
        ladder.scrollTo({ top: Math.max(0, targetScroll), behavior: 'smooth' });
      });
    }

    const btnObChartWalls = document.getElementById('btn-ob-chart-walls');
    if (btnObChartWalls) {
      btnObChartWalls.addEventListener('click', () => {
        const activePane = state.panes[state.activeSlotIndex];
        if (!activePane) return;
        activePane.options.showOrderbookWalls = !activePane.options.showOrderbookWalls;
        if (activePane.options.showOrderbookWalls) activePane.options.hideOrderbookWalls = false;
        btnObChartWalls.classList.toggle('active', activePane.options.showOrderbookWalls);
        const indCheck = document.getElementById('ind-ob-walls');
        if (indCheck) indCheck.checked = activePane.options.showOrderbookWalls;
        activePane.render();
        syncIndicatorModalWithActivePane();
        saveWorkspacePanesState();
        showToast(`ორდერ ბუქის კედლები ჩარტზე: ${activePane.options.showOrderbookWalls ? 'ჩართულია' : 'გამორთულია'}`, 'info', 1800);
      });
    }

    // Add Symbol to Watchlist Button
    document.getElementById('btn-add-watchlist').addEventListener('click', async () => {
      const sym = prompt('Enter symbol ticker to add (e.g. ADAUSDT, TSLA, POLY:3215008):');
      if (sym && sym.trim()) {
        const cleanSym = isPredictionSymbol(sym) ? normalizePredictionSymbol(sym) : sym.trim().toUpperCase();
        const isPred = isPredictionSymbol(cleanSym);
        const isCrypto = !isPred && (typeof isCryptoSymbol === 'function' ? isCryptoSymbol(cleanSym) : cleanSym.endsWith('USDT'));
        const cat = isPred ? 'PREDICTIONS' : (isCrypto ? 'CRYPTO' : 'STOCKS');
        const src = isPred ? (cleanSym.startsWith('KALSHI:') ? 'KALSHI' : 'POLYMARKET') : (isCrypto ? 'BINANCE' : 'YAHOO');
        try {
          const resp = await apiFetch('/api/watchlist', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              symbol: cleanSym,
              displayName: window.OmniPredictionMeta?.[cleanSym]?.question || cleanSym,
              category: cat,
              source: src
            })
          });
          if (!resp.ok) {
            const errData = await resp.json().catch(() => ({}));
            showToast(errData?.error || `Failed to add symbol (${resp.status})`, 'error');
            return;
          }
          await loadWatchlist();
          showToast(`Added ${cleanSym} to Watchlist`, 'success');
        } catch (err) {
          showToast('Failed to add symbol', 'error');
        }
      }
    });

    // CSV Dataset Import
    document.getElementById('btn-submit-import').addEventListener('click', async () => {
      const sym = document.getElementById('import-symbol').value.trim() || 'CUSTOM_SET';
      const interval = document.getElementById('import-interval').value.trim() || '1h';
      const fileInput = document.getElementById('file-import-csv');
      const rawText = document.getElementById('import-raw-text').value;

      let content = rawText;
      if (fileInput.files.length > 0) {
        content = await fileInput.files[0].text();
      }

      if (!content || !content.trim()) {
        showToast('Please upload a file or paste CSV/JSON text', 'warn');
        return;
      }

      try {
        const resp = await apiFetch('/api/datasets/import', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            symbol: sym,
            interval: interval,
            data: content
          })
        });
        const res = await resp.json();
        showToast(`Successfully imported ${res.count} candles for ${res.symbol}!`, 'success');
        await loadWatchlist();
        switchSymbol(res.symbol);
      } catch (err) {
        showToast(`Import error: ${err.message}`, 'error');
      }
    });
  }

  // --- 8. Modals (Symbol Search, Indicators, Alerts) ---
  function setupModals() {
    // Close buttons on all native dialogs
    document.querySelectorAll('[data-close]').forEach(btn => {
      btn.addEventListener('click', () => {
        const modalId = btn.dataset.close;
        const modal = document.getElementById(modalId);
        if (modal) modal.close();
      });
    });

    // Dismiss native dialogs only when pointer starts AND ends outside dialog/modal-box bounds (ignoring keyboard synthetic clicks)
    document.querySelectorAll('dialog.native-modal').forEach(dialog => {
      let pointerDownOutside = false;
      dialog.addEventListener('pointerdown', (e) => {
        const box = dialog.querySelector('.modal-box') || dialog;
        const rect = box.getBoundingClientRect();
        pointerDownOutside = (
          e.clientY < rect.top || e.clientY > rect.top + rect.height ||
          e.clientX < rect.left || e.clientX > rect.left + rect.width
        );
      });
      dialog.addEventListener('click', (e) => {
        if (e.detail === 0) return;
        const box = dialog.querySelector('.modal-box') || dialog;
        const rect = box.getBoundingClientRect();
        const isInDialog = (
          rect.top <= e.clientY && e.clientY <= rect.top + rect.height &&
          rect.left <= e.clientX && e.clientX <= rect.left + rect.width
        );
        if (!isInDialog && pointerDownOutside) {
          dialog.close();
        }
        pointerDownOutside = false;
      });
    });

    // Symbol Search Input filtering & Compare mode cleanup on dialog close
    const searchModalEl = document.getElementById('dialog-symbol-search');
    const searchInput = document.getElementById('input-search-symbol');
    searchInput.addEventListener('input', () => {
      const activeCat = document.querySelector('#dialog-symbol-search .search-category-tabs .btn-tab.active')?.dataset.searchCat || 'ALL';
      renderSearchResults(searchInput.value.trim(), activeCat);
    });
    searchModalEl?.addEventListener('close', () => {
      if (state.symbolSearchMode) state.symbolSearchMode = null;
      const titleEl = searchModalEl.querySelector('.modal-header h3');
      if (titleEl) titleEl.textContent = '🔍 Search Symbol';
      if (searchInput) searchInput.placeholder = DEFAULT_SYMBOL_SEARCH_PLACEHOLDER;
    });

    document.querySelectorAll('.search-category-tabs .btn-tab').forEach(tab => {
      tab.addEventListener('click', () => {
        document.querySelectorAll('.search-category-tabs .btn-tab').forEach(t => t.classList.remove('active'));
        tab.classList.add('active');
        renderSearchResults(searchInput.value.trim(), tab.dataset.searchCat);
      });
    });

    // All 32 Indicators Checkbox Mappings & Synchronizer
    const indMappings = [
      // Overlays (19)
      { id: 'ind-ema-20', type: 'EMA', overlay: true, params: { length: 20, color: '#3b82f6', width: 1.8 } },
      { id: 'ind-ema-21', type: 'EMA', overlay: true, params: { length: 21, color: '#38bdf8', width: 2.0 } },
      { id: 'ind-ema-50', type: 'EMA', overlay: true, params: { length: 50, color: '#f59e0b', width: 1.8 } },
      { id: 'ind-ema-55', type: 'EMA', overlay: true, params: { length: 55, color: '#f59e0b', width: 2.0 } },
      { id: 'ind-ema-200', type: 'EMA', overlay: true, params: { length: 200, color: '#a855f7', width: 2.2 } },
      { id: 'ind-ema-cross', type: 'EMA_CROSS', overlay: true, params: { fast: 21, slow: 55 } },
      { id: 'ind-sma-20', type: 'SMA', overlay: true, params: { length: 20, color: '#06b6d4', width: 1.8 } },
      { id: 'ind-sma-50', type: 'SMA', overlay: true, params: { length: 50, color: '#ec4899', width: 1.8 } },
      { id: 'ind-sma-200', type: 'SMA', overlay: true, params: { length: 200, color: '#eab308', width: 2.2 } },
      { id: 'ind-wma-20', type: 'WMA', overlay: true, params: { length: 20, color: '#14b8a6', width: 1.8 } },
      { id: 'ind-hma-9', type: 'HMA', overlay: true, params: { length: 9, color: '#8b5cf6', width: 2.0 } },
      { id: 'ind-bb-20', type: 'BB', overlay: true, params: { length: 20, mult: 2.0, color: '#06b6d4' } },
      { id: 'ind-keltner-20', type: 'KELTNER', overlay: true, params: { length: 20, mult: 1.5, atrPeriod: 10, color: '#3b82f6' } },
      { id: 'ind-donchian-20', type: 'DONCHIAN', overlay: true, params: { length: 20, color: '#f59e0b' } },
      { id: 'ind-gaussian', type: 'GAUSSIAN', overlay: true, params: { period: 144, poles: 4, mult: 1.414 } },
      { id: 'ind-vwap', type: 'VWAP', overlay: true, params: { color: '#00e5ff', width: 1.8 } },
      { id: 'ind-supertrend', type: 'SUPERTREND', overlay: true, params: { atrPeriod: 10, factor: 3.0 } },
      { id: 'ind-apex-cycle', type: 'APEX_CYCLE', overlay: true, params: { fastLen: 16, slowLen: 50, longTrail: 4.5, euphoriaTrail: 5.5, euphoriaRsi: 75, shortTrail: 2.8, hmaLen: 34, feePct: 0.06, showEmas: true, showStatsHud: true, showTradeLines: true } },
      { id: 'ind-btc-macd-trail', type: 'BTC_MACD_TRAIL', overlay: true, params: { fast: 10, slow: 26, signal: 9, trailPct: 20, feePct: 0.06, slippagePct: 0.02, showHud: true, showTradeLines: true, showTrail: true } },
      { id: 'ind-btc-obv-trend', type: 'BTC_OBV_TREND', overlay: true, params: { emaLength: 18, trailPct: 0, allowShort: false, feePct: 0.06, slippagePct: 0.02, showHud: true, showTradeLines: true, showRegimeBg: true } },
      { id: 'ind-btc-sma50-cross', type: 'BTC_SMA50_CROSS', overlay: true, params: { length: 50, allowShort: true, trailPct: 0, feePct: 0.06, slippagePct: 0.02, showHud: true, showTradeLines: true, showFill: true } },
      { id: 'ind-sar', type: 'SAR', overlay: true, params: { step: 0.02, maxStep: 0.2 } },
      { id: 'ind-ichimoku', type: 'ICHIMOKU', overlay: true, params: { conversionPeriods: 9, basePeriods: 26, spanPeriods: 52, displacement: 26 } },
      { id: 'ind-pivots', type: 'PIVOTS', overlay: true, params: { leftBars: 8, rightBars: 8 } },
      { id: 'ind-vpvr', special: 'vpvr' },
      { id: 'ind-ob-walls', special: 'obWalls' },
      { id: 'ind-liquidity-map', type: 'LIQUIDITY_MAP', overlay: true, params: { displayMode: 'smart', maxLevels: 4, leverageTier: 'all', showVoids: true, showHud: true, lookbackBars: 180 } },
      { id: 'ind-ema21-div', type: 'EMA21_DIV', overlay: true, params: { emaLength: 21, lookback: 180, extremePercentile: 90, minDivDropPct: 12, signalMode: 'both', showTp1: true, showBuySignals: true, showGlow: true, showHud: true } },
      { id: 'ind-smc-pro', type: 'SMC_PRO', overlay: true, params: { swingLength: 5, maxOb: 5, maxFvg: 6, showFvg: true, showOb: true, showStructure: true, showHud: true } },
      { id: 'ind-anchored-vwap', type: 'ANCHORED_VWAP', overlay: true, params: { lookback: 120, anchorMode: 'both', showBands: true, showHud: true } },
      { id: 'ind-mtf-radar', type: 'MTF_RADAR', overlay: true, params: { timeframes: ['15m', '1h', '4h', '1D', '1W'] } },
      { id: 'ind-mc-a', type: 'MC_A', overlay: true, params: { showRibbon: true, showHud: true } },
      { id: 'ind-mc-sr', type: 'MC_SR', overlay: true, params: { pivotLen: 8, showHud: true } },
      { id: 'ind-mc-dbsi', type: 'MC_DBSI', overlay: true, params: { showHud: true } },
      { id: 'ind-mm-session-lock', type: 'MM_SESSION_LOCK', overlay: true, params: { lockMinutes: 60, targetR: 1.0, tickBuffer: 0.01, timezone: 'America/New_York', lockWindowMode: 'confirm_bar', showSessions: true, showTradeLines: true, showHud: true } },

      // Sub-pane Oscillators (16)
      { id: 'ind-rsi', type: 'RSI', overlay: false, params: { length: 14, color: '#f7931a', overbought: 70, oversold: 30 } },
      { id: 'ind-stoch', type: 'STOCH', overlay: false, params: { period: 14, smoothK: 3, smoothD: 3 } },
      { id: 'ind-stoch-rsi', type: 'STOCH_RSI', overlay: false, params: { rsiPeriod: 14, stochPeriod: 14, kSmooth: 3, dSmooth: 3 } },
      { id: 'ind-kdj', type: 'KDJ', overlay: false, params: { period: 9, signal: 3, overbought: 80, oversold: 20, kColor: '#f97316', dColor: '#84cc16', jColor: '#d946ef', showBg: true } },
      { id: 'ind-macd', type: 'MACD', overlay: false, params: { fast: 12, slow: 26, signal: 9 } },
      { id: 'ind-cci', type: 'CCI', overlay: false, params: { length: 20 } },
      { id: 'ind-williams-r', type: 'WILLIAMS_R', overlay: false, params: { length: 14 } },
      { id: 'ind-adx', type: 'ADX', overlay: false, params: { length: 14 } },
      { id: 'ind-atr', type: 'ATR', overlay: false, params: { length: 14 } },
      { id: 'ind-mfi', type: 'MFI', overlay: false, params: { length: 14 } },
      { id: 'ind-ao', type: 'AO', overlay: false },
      { id: 'ind-cmf', type: 'CMF', overlay: false, params: { length: 20 } },
      { id: 'ind-obv', type: 'OBV', overlay: false },
      { id: 'ind-cvd-absorption', type: 'CVD_ABSORPTION', overlay: false, params: { emaLength: 20, showOnMainChart: true } },
      { id: 'ind-vol-squeeze', type: 'VOL_SQUEEZE', overlay: false, params: { length: 20, bbMult: 2.0, kcMult: 1.5, showOnMainChart: true } },
      { id: 'ind-mc-b', type: 'MC_B', overlay: false, params: { wtChannelLen: 9, wtAvgLen: 12, wtMaLen: 4, obLevel: 53, osLevel: -53, mfiLen: 60, showOnMainChart: true } },
      { id: 'ind-volume', special: 'volume' },

      // Crypto Derivatives Metrics (3)
      { id: 'ind-funding-rate', type: 'FUNDING_RATE', overlay: false },
      { id: 'ind-open-interest', type: 'OPEN_INTEREST', overlay: false, params: { color: '#06b6d4' } },
      { id: 'ind-ls-ratio', type: 'LS_RATIO', overlay: false },

      // Custom Pine Indicators (9)
      { id: 'ind-halving-profit', type: 'HALVING_PROFIT', overlay: true, params: { profitStartWeeks: 40, profitEndWeeks: 80, dcaWeeks: 135 } },
      { id: 'ind-adapt-efv', type: 'ADAPT_EFV', overlay: false, params: { length: 21, shortLength: 9, longLength: 50, energyType: 'RSI', freqType: 'Price Change', vibType: 'Stochastic' } },
      { id: 'ind-fractal-harmonic', type: 'FRACTAL_HARMONIC', overlay: false, params: { fastLength: 5, slowLength: 20, signalLength: 9, rsiLength: 14, cciLength: 20, atrPeriod: 14 } },
      { id: 'ind-boiling-point', type: 'BOILING_POINT', overlay: false, params: { minAccumulationDays: 240, btcDominance: 55.0 } },
      { id: 'ind-btc-confluence', type: 'BTC_CONFLUENCE', overlay: false, params: { rsiLength: 14, macdFast: 12, macdSlow: 26, macdSignal: 9, stochLength: 14, obLevel: 75, osLevel: 25 } },
      { id: 'ind-btc-confluence-pi', type: 'BTC_CONFLUENCE_PI', overlay: false, params: { rsiLength: 14, useWeeklyData: true, obLevel: 80, osLevel: 20 } },
      { id: 'ind-global-liquidity', type: 'GLOBAL_LIQUIDITY', overlay: false, params: { smaLength: 14, rocLength: 14 } },
      { id: 'ind-global-m2', type: 'GLOBAL_M2', overlay: false, params: { smaLength: 10 } },
      { id: 'ind-uvov', type: 'UVOV', overlay: false, params: { length: 20, overBought: 70, overSold: 30 } },
      { id: 'ind-sentiment-extreme', type: 'SENTIMENT_EXTREME', overlay: false, params: { length: 20, rsiLength: 14, bloodLevel: 15, tattooLevel: 85, wickConfirm: true, showOnMainChart: true } },
      { id: 'ind-btc-lth-inflation', type: 'BTC_LTH_INFLATION', overlay: false, params: { smoothDays: 365, nominalSmaDays: 7, showNominal: true, showAccum: false, color: '#f97316' } },

      // Stock Fundamental & Warren Buffett "Intelligent Investor" Suite (4)
      { id: 'ind-buffett-value', type: 'BUFFETT_VALUE', overlay: true, params: { model: 'adaptive', marginOfSafetyPct: 25, overvaluedPct: 35, requireQualityGuard: true, requireTechConfirm: true, showZones: true, showHud: true } },
      { id: 'ind-stock-valuation', type: 'STOCK_VALUATION', overlay: false, params: { primaryMetric: 'PE', showSecondaryPb: true, showBands: true, bandLookback: 120 } },
      { id: 'ind-buffett-moat', type: 'BUFFETT_MOAT', overlay: false, params: { showRoe: true, showFcfYield: true, strongMoatLevel: 70, weakMoatLevel: 40 } },
      { id: 'ind-macro-buffett', type: 'MACRO_BUFFETT', overlay: false, params: { mode: 'raw', smaLength: 20, undervaluedLevel: 85, overvaluedLevel: 145 } },

      // Multi-Timeframe Indicators (2)
      { id: 'ind-mtf-ema', type: 'MTF_EMA', overlay: true, params: { period: 50, color: '#f59e0b', width: 2 } },
      { id: 'ind-mtf-rsi', type: 'MTF_RSI', overlay: false, params: { period: 14, color: '#a78bfa', width: 1.8, overbought: 70, oversold: 30 } }
    ];

    function matchesIndicator(ind, mapping) {
      if (!ind || !mapping) return false;
      if (ind.mappingId && ind.mappingId === mapping.id) return true;
      if (ind.type !== mapping.type) return false;
      if (mapping.params && typeof mapping.params.length !== 'undefined') {
        return ind.params && ind.params.length === mapping.params.length;
      }
      if (mapping.params && typeof mapping.params.period !== 'undefined') {
        return ind.params && ind.params.period === mapping.params.period;
      }
      return true;
    }

    function fetchExtrasForIndicator(activePane, type) {
      if (!activePane) return;
      const t = String(type || '').toUpperCase();
      if (t === 'MTF_EMA' || t === 'MTF_RSI') {
        const higherTF = getNextHigherTF(activePane.options.interval);
        getHigherTfCandlesSync(activePane.options.symbol, higherTF, () => activePane.render());
      } else if (t === 'MTF_RADAR') {
        ['15m', '1h', '4h', '1D', '1W'].forEach(htf => {
          getHigherTfCandlesSync(activePane.options.symbol, htf, () => {
            activePane.invalidateIndicatorCache();
            activePane.render();
          });
        });
      }
      if (['FUNDING_RATE', 'OPEN_INTEREST', 'LS_RATIO', 'SENTIMENT_EXTREME', 'LIQUIDITY_MAP', 'VOL_SQUEEZE'].includes(t)) {
        const sym = activePane.options.symbol;
        const tf = activePane.options.interval;
        if (!activePane._futuresMetrics || activePane._futuresMetrics.symbol !== sym || activePane._futuresMetrics.interval !== tf) {
          apiFetch(`/api/futures?symbol=${encodeURIComponent(sym)}&interval=${tf}&limit=200`)
            .then(r => r.json())
            .then(m => {
              if (typeof activePane.setFuturesMetrics === 'function') activePane.setFuturesMetrics(m);
              else { activePane._futuresMetrics = m; activePane.render(); }
            })
            .catch(() => {});
        }
        if (t === 'LIQUIDITY_MAP') {
          fetchActiveOrderbook(activePane);
        }
      }
      if (t === 'BTC_LTH_INFLATION') {
        fetchBtcLthOnchainData(activePane);
      }
      if (['BUFFETT_VALUE', 'STOCK_VALUATION', 'BUFFETT_MOAT'].includes(t)) {
        fetchStockFundamentalsData(activePane);
      }
      if (t === 'MACRO_BUFFETT') {
        fetchMacroBuffettData(activePane);
      }
    }
    state._fetchExtrasForIndicator = fetchExtrasForIndicator;

    function getIndicatorDisplayInfo(ind) {
      const p = ind.params || {};
      const type = String(ind.type || ind.id || 'Indicator').toUpperCase();
      const defaultColors = {
        EMA: '#3b82f6',
        EMA_CROSS: '#38bdf8',
        SMA: '#06b6d4',
        WMA: '#14b8a6',
        HMA: '#8b5cf6',
        BB: '#06b6d4',
        KELTNER: '#3b82f6',
        DONCHIAN: '#f59e0b',
        GAUSSIAN: '#10b981',
        VWAP: '#00e5ff',
        SUPERTREND: '#10b981',
        APEX_CYCLE: '#f59e0b',
        BTC_MACD_TRAIL: '#22d3ee',
        BTC_OBV_TREND: '#10b981',
        BTC_SMA50_CROSS: '#ec4899',
        SAR: '#eab308',
        ICHIMOKU: '#38bdf8',
        PIVOTS: '#94a3b8',
        LIQUIDITY_MAP: '#facc15',
        EMA21_DIV: '#ef4444',
        SMC_PRO: '#10b981',
        ANCHORED_VWAP: '#38bdf8',
        MTF_RADAR: '#f59e0b',
        MC_A: '#06b6d4',
        MC_SR: '#facc15',
        MC_DBSI: '#10b981',
        MM_SESSION_LOCK: '#38bdf8',
        MC_B: '#38bdf8',
        HALVING_PROFIT: '#f97316',
        MTF_EMA: '#f59e0b',
        MTF_RSI: '#a78bfa',
        RSI: '#f7931a',
        STOCH: '#38bdf8',
        STOCH_RSI: '#a855f7',
        KDJ: '#d946ef',
        MACD: '#3b82f6',
        SENTIMENT_EXTREME: '#ef4444',
        CVD_ABSORPTION: '#06b6d4',
        VOL_SQUEEZE: '#f97316',
        BTC_LTH_INFLATION: '#f97316',
        BUFFETT_VALUE: '#f59e0b',
        STOCK_VALUATION: '#38bdf8',
        BUFFETT_MOAT: '#10b981',
        MACRO_BUFFETT: '#f59e0b'
      };
      const friendlyNames = {
        GAUSSIAN: `Gaussian (${p.period || 144})`,
        EMA_CROSS: `EMA ${p.fast || 21}/${p.slow || 55}`,
        APEX_CYCLE: 'Apex Cycle Adaptive',
        BTC_MACD_TRAIL: `🏆 BTC #1 MACD(${p.fast || 10},${p.slow || 26},${p.signal || 9}) + ${p.trailPct !== undefined ? p.trailPct : 20}% Trail`,
        BTC_OBV_TREND: `🥈 BTC #2 OBV (EMA ${p.emaLength || 18})`,
        BTC_SMA50_CROSS: `🥉 BTC #3 SMA ${p.length || 50} Swing`,
        LIQUIDITY_MAP: 'Liquidity Map',
        EMA21_DIV: `EMA ${p.emaLength || 21} Stretch & Div`,
        SMC_PRO: 'SMC Pro (OB/FVG/BOS)',
        ANCHORED_VWAP: 'Auto-Anchored VWAP',
        MTF_RADAR: 'MTF Confluence Radar',
        MC_A: 'Market Cipher A',
        MC_SR: 'Market Cipher SR',
        MC_DBSI: 'Market Cipher DBSI',
        MM_SESSION_LOCK: `MM Playbook #11 (${p.lockMinutes || 60}m)`,
        MC_B: 'Market Cipher B',
        HALVING_PROFIT: 'Halving Cycle Profit',
        ADAPT_EFV: 'Adaptive EFV',
        FRACTAL_HARMONIC: 'Fractal Harmonic',
        BOILING_POINT: 'Boiling Point',
        BTC_CONFLUENCE: 'BTC Confluence',
        BTC_CONFLUENCE_PI: 'BTC Confluence + Pi 2',
        BTC_LTH_INFLATION: `BTC LTH Market Inflation (${p.smoothDays || 365}d)`,
        BUFFETT_VALUE: `🎩 Intelligent Investor (${String(p.model || 'adaptive').toUpperCase()})`,
        STOCK_VALUATION: `📊 Valuation (${p.primaryMetric || 'PE'})`,
        BUFFETT_MOAT: '🏰 Buffett Moat & F-Score',
        MACRO_BUFFETT: `🌍 Macro Buffett (${p.mode === 'detrended' ? 'Detrend' : 'GDP%'})`,
        GLOBAL_LIQUIDITY: 'Global Liquidity',
        GLOBAL_M2: 'Global M2 Supply',
        UVOV: 'UV-OV Index',
        SENTIMENT_EXTREME: 'Bloodbath & Tattoo',
        CVD_ABSORPTION: 'CVD & Whale Absorption',
        VOL_SQUEEZE: 'Volatility Squeeze + OI',
        FUNDING_RATE: 'Funding Rate (8h)',
        OPEN_INTEREST: 'Open Interest (OI)',
        LS_RATIO: 'Long / Short Ratio',
        MTF_EMA: `MTF EMA (${p.period || 50})`,
        MTF_RSI: `MTF RSI (${p.period || 14})`,
        STOCH_RSI: 'Stoch RSI',
        KDJ: `KDJ (${p.period || p.length || 9}, ${p.signal || p.smooth || 3})`,
        WILLIAMS_R: 'Williams %R'
      };
      let label = friendlyNames[type];
      if (!label) {
        const len = p.length || p.period || p.atrPeriod || '';
        const baseName = ind.name || ind.title || type;
        label = len ? `${baseName} (${len})` : baseName;
      }
      return {
        label,
        color: ind.color || p.color || defaultColors[type] || '#3b82f6',
        tag: ind.overlay !== false ? 'OV' : 'PANE'
      };
    }

    indMappings.forEach(mapping => {
      const el = document.getElementById(mapping.id);
      if (el) {
        el.addEventListener('change', () => {
          const activePane = state.panes[state.activeSlotIndex];
          if (!activePane) return;

          if (mapping.special === 'vpvr') {
            activePane.options.showVpvr = el.checked;
            if (el.checked) activePane.options.hideVpvr = false;
          } else if (mapping.special === 'obWalls') {
            activePane.options.showOrderbookWalls = el.checked;
            if (el.checked) activePane.options.hideOrderbookWalls = false;
            const btnObWalls = document.getElementById('btn-ob-chart-walls');
            if (btnObWalls) btnObWalls.classList.toggle('active', el.checked);
          } else if (mapping.special === 'volume') {
            activePane.options.showVolume = el.checked;
            if (el.checked) activePane.options.hideVolume = false;
          } else {
            let existing = activePane.indicators.find(ind => matchesIndicator(ind, mapping));
            if (existing) {
              existing.enabled = el.checked;
              if (el.checked) existing.hidden = false;
            } else if (el.checked) {
              const defHigherTF = getNextHigherTF(activePane.options.interval);
              activePane.indicators.push({
                id: `${mapping.type.toLowerCase()}_${Date.now()}`,
                mappingId: mapping.id,
                type: mapping.type,
                overlay: mapping.overlay,
                enabled: true,
                params: Object.assign({
                  higherTF: (mapping.type === 'MTF_EMA' || mapping.type === 'MTF_RSI') ? defHigherTF : undefined
                }, mapping.params || {})
              });
            }

            if (el.checked) {
              fetchExtrasForIndicator(activePane, mapping.type);
            }
          }
          activePane.render();
          renderActiveIndicatorsSidebarList();
          saveWorkspacePanesState();
        });
      }
    });

    function renderActiveIndicatorsSidebarList() {
      const activePane = state.panes[state.activeSlotIndex];
      const listEl = document.getElementById('sb-active-indicators-list');
      const countEl = document.getElementById('indicators-active-count');
      const badgeEl = document.getElementById('sb-badge-indicators');
      const eyeAllBtn = document.getElementById('btn-ind-toggle-all-vis');

      const entries = [];
      if (activePane) {
        (activePane.indicators || []).forEach(ind => {
          if (!ind || ind.enabled === false) return;
          const info = getIndicatorDisplayInfo(ind);
          const indTypeUpper = (ind.type || '').toUpperCase();
          const hasSettings = !!(ind.params && Object.keys(ind.params).length > 0) || ['MTF_EMA', 'MTF_RSI', 'MTF_RADAR', 'EMA_CROSS', 'LIN_REG_SLOPE', 'LIQUIDITY_MAP', 'ORDERBOOK_WALLS'].includes(indTypeUpper);
          entries.push({
            kind: 'indicator',
            id: String(ind.id || ind.name || ind.type),
            ind,
            label: info.label,
            color: info.color,
            tag: info.tag,
            hidden: !!ind.hidden,
            hasSettings
          });
        });

        if (activePane.options.showVpvr) {
          entries.push({
            kind: 'special',
            special: 'vpvr',
            label: 'VPVR (Volume Profile)',
            color: '#3b82f6',
            tag: 'OV',
            hidden: !!activePane.options.hideVpvr,
            hasSettings: false
          });
        }
        if (activePane.options.showOrderbookWalls) {
          entries.push({
            kind: 'special',
            special: 'obWalls',
            label: 'Orderbook Walls',
            color: '#06b6d4',
            tag: 'OV',
            hidden: !!activePane.options.hideOrderbookWalls,
            hasSettings: false
          });
        }
        if (activePane.options.showVolume) {
          entries.push({
            kind: 'special',
            special: 'volume',
            label: 'Volume Bars & 20-MA',
            color: '#10b981',
            tag: 'VOL',
            hidden: !!activePane.options.hideVolume,
            hasSettings: false
          });
        }
      }

      const count = entries.length;
      if (countEl) countEl.textContent = String(count);
      if (badgeEl) {
        badgeEl.textContent = String(count);
        badgeEl.classList.toggle('hidden', count === 0);
      }

      const anyVisible = entries.some(e => !e.hidden);
      if (eyeAllBtn) {
        eyeAllBtn.classList.toggle('is-dim', count > 0 && !anyVisible);
        eyeAllBtn.title = anyVisible ? 'ყველას დამალვა' : 'ყველას გამოჩენა';
      }

      if (!listEl) return;
      if (entries.length === 0) {
        listEl.innerHTML = '<div class="sb-active-ind-empty">აქტიური ინდიკატორები არ არის — ჩართეთ ქვემოთ სიიდან</div>';
        return;
      }

      const eyeOnSvg = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>';
      const eyeOffSvg = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"/><path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"/><path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61"/><line x1="2" y1="2" x2="22" y2="22"/></svg>';

      listEl.innerHTML = entries.map(entry => {
        const keyAttr = entry.kind === 'special'
          ? `data-special="${entry.special}"`
          : `data-ind-id="${escapeHtml(entry.id)}"`;
        return `
          <div class="sb-active-ind-item ${entry.hidden ? 'is-hidden' : ''}" ${keyAttr}>
            <div class="sb-active-ind-left" title="${entry.hidden ? 'დააკლიკეთ გამოსაჩენად' : (entry.hasSettings ? 'დააკლიკეთ პარამეტრებისთვის' : escapeHtml(entry.label))}">
              <span class="sb-active-ind-dot" style="background:${escapeHtml(entry.color)}"></span>
              <span class="sb-active-ind-name">${escapeHtml(entry.label)}</span>
              <span class="sb-active-ind-tag">${escapeHtml(entry.tag)}</span>
            </div>
            <div class="sb-active-ind-btns">
              <button type="button" class="sb-ind-btn" data-sb-ind-action="info" title="როგორ მუშაობს?">ℹ</button>
              <button type="button" class="sb-ind-btn" data-sb-ind-action="toggle-vis" title="${entry.hidden ? 'გამოჩენა' : 'დამალვა'}">${entry.hidden ? eyeOffSvg : eyeOnSvg}</button>
              ${entry.hasSettings ? '<button type="button" class="sb-ind-btn" data-sb-ind-action="settings" title="პარამეტრები">⚙</button>' : ''}
              <button type="button" class="sb-ind-btn sb-ind-btn-del" data-sb-ind-action="remove" title="გამორთვა">✕</button>
            </div>
          </div>
        `;
      }).join('');
    }

    // Active indicators list click delegation
    const sbActiveList = document.getElementById('sb-active-indicators-list');
    if (sbActiveList) {
      sbActiveList.addEventListener('click', (e) => {
        const activePane = state.panes[state.activeSlotIndex];
        if (!activePane) return;
        const row = e.target.closest('.sb-active-ind-item');
        if (!row) return;

        const btn = e.target.closest('[data-sb-ind-action]');
        const action = btn ? btn.dataset.sbIndAction : null;
        const special = row.dataset.special;
        const indId = row.dataset.indId;

        if (special) {
          if (action === 'info') {
            openIndicatorGuideModal(special);
            return;
          }
          if (action === 'toggle-vis' || (!action && row.classList.contains('is-hidden'))) {
            if (special === 'vpvr') activePane.options.hideVpvr = !activePane.options.hideVpvr;
            else if (special === 'obWalls') activePane.options.hideOrderbookWalls = !activePane.options.hideOrderbookWalls;
            else if (special === 'volume') activePane.options.hideVolume = !activePane.options.hideVolume;
          } else if (action === 'remove') {
            if (special === 'vpvr') {
              activePane.options.showVpvr = false;
              activePane.options.hideVpvr = false;
            } else if (special === 'obWalls') {
              activePane.options.showOrderbookWalls = false;
              activePane.options.hideOrderbookWalls = false;
              document.getElementById('btn-ob-chart-walls')?.classList.remove('active');
            } else if (special === 'volume') {
              activePane.options.showVolume = false;
              activePane.options.hideVolume = false;
            }
          }
          activePane.render();
          _applyActivePaneToIndicatorModal();
          saveWorkspacePanesState();
          return;
        }

        const ind = (activePane.indicators || []).find(i => String(i.id || i.name || i.type) === indId);
        if (!ind) return;

        if (action === 'info') {
          openIndicatorGuideModal(ind);
        } else if (action === 'toggle-vis') {
          ind.hidden = !ind.hidden;
          activePane.render();
          renderActiveIndicatorsSidebarList();
          saveWorkspacePanesState();
        } else if (action === 'settings') {
          openIndicatorSettingsDialog(ind, activePane);
        } else if (action === 'remove') {
          activePane.indicators = activePane.indicators.filter(i => String(i.id || i.name || i.type) !== indId);
          activePane.render();
          _applyActivePaneToIndicatorModal();
          saveWorkspacePanesState();
        } else {
          if (ind.hidden) {
            ind.hidden = false;
            activePane.render();
            renderActiveIndicatorsSidebarList();
            saveWorkspacePanesState();
          } else {
            openIndicatorSettingsDialog(ind, activePane);
          }
        }
      });
    }

    // Group actions on Active Indicators Header
    const btnIndToggleAllVis = document.getElementById('btn-ind-toggle-all-vis');
    if (btnIndToggleAllVis) {
      btnIndToggleAllVis.addEventListener('click', () => {
        const activePane = state.panes[state.activeSlotIndex];
        if (!activePane) return;
        const activeInds = (activePane.indicators || []).filter(ind => ind && ind.enabled !== false);
        const anyVisible = activeInds.some(ind => !ind.hidden) ||
          (activePane.options.showVpvr && !activePane.options.hideVpvr) ||
          (activePane.options.showOrderbookWalls && !activePane.options.hideOrderbookWalls) ||
          (activePane.options.showVolume && !activePane.options.hideVolume);

        activeInds.forEach(ind => { ind.hidden = anyVisible; });
        if (activePane.options.showVpvr) activePane.options.hideVpvr = anyVisible;
        if (activePane.options.showOrderbookWalls) activePane.options.hideOrderbookWalls = anyVisible;
        if (activePane.options.showVolume) activePane.options.hideVolume = anyVisible;

        activePane.render();
        renderActiveIndicatorsSidebarList();
        saveWorkspacePanesState();
      });
    }

    const btnIndClearAll = document.getElementById('btn-ind-clear-all');
    if (btnIndClearAll) {
      btnIndClearAll.addEventListener('click', () => {
        const activePane = state.panes[state.activeSlotIndex];
        if (!activePane) return;
        const hasAny = (activePane.indicators || []).some(i => i && i.enabled !== false) ||
          activePane.options.showVpvr || activePane.options.showOrderbookWalls || activePane.options.showVolume;
        if (!hasAny) return;
        activePane.indicators = [];
        activePane.options.showVpvr = false;
        activePane.options.hideVpvr = false;
        activePane.options.showOrderbookWalls = false;
        activePane.options.hideOrderbookWalls = false;
        activePane.options.showVolume = false;
        activePane.options.hideVolume = false;
        document.getElementById('btn-ob-chart-walls')?.classList.remove('active');
        activePane.render();
        _applyActivePaneToIndicatorModal();
        saveWorkspacePanesState();
        showToast('ყველა ინდიკატორი გამოირთო', 'info', 1800);
      });
    }

    const btnSbActiveCollapse = document.getElementById('btn-sb-active-collapse');
    const sbActiveBox = document.getElementById('sb-active-indicators-box');
    if (btnSbActiveCollapse && sbActiveBox) {
      btnSbActiveCollapse.addEventListener('click', () => {
        const isCollapsed = sbActiveBox.classList.toggle('collapsed');
        btnSbActiveCollapse.textContent = isCollapsed ? '▸' : '▾';
      });
    }

    // Sidebar Global Sessions (Workspaces) Quick Controls
    const sbWsSelect = document.getElementById('sb-workspace-select');
    if (sbWsSelect) {
      sbWsSelect.addEventListener('change', async () => {
        const targetId = sbWsSelect.value;
        if (String(targetId) !== String(state.activeWorkspaceId)) {
          await switchWorkspace(targetId);
        }
      });
    }

    const btnSbWsSave = document.getElementById('btn-sb-ws-save');
    if (btnSbWsSave) {
      btnSbWsSave.addEventListener('click', async () => {
        const ok = await saveWorkspacePanesState({ force: true, immediate: true });
        if (ok) {
          showToast(`სესია "${state.activeWorkspaceName}" შენახულია!`, 'success', 1800);
        }
      });
    }

    const btnSbWsRevert = document.getElementById('btn-sb-ws-revert');
    if (btnSbWsRevert) {
      btnSbWsRevert.addEventListener('click', async () => {
        await revertActiveWorkspace();
      });
    }

    const btnSbWsNew = document.getElementById('btn-sb-ws-new');
    if (btnSbWsNew) {
      btnSbWsNew.addEventListener('click', async () => {
        const name = prompt('შეიყვანეთ ახალი სესიის სახელი:');
        if (!name || !name.trim()) return;
        await createWorkspaceFromCurrent(name);
      });
    }

    // Indicator Presets (Built-in + Custom Saved Sets)
    const BUILTIN_INDICATOR_PRESETS = [
      {
        id: 'builtin_cipher',
        name: '🔮 Cipher',
        builtin: true,
        mappingIds: ['ind-mc-a', 'ind-mc-sr', 'ind-mc-dbsi', 'ind-mc-b', 'ind-volume']
      },
      {
        id: 'builtin_smc',
        name: '🏛️ SMC',
        builtin: true,
        mappingIds: ['ind-smc-pro', 'ind-liquidity-map', 'ind-anchored-vwap', 'ind-volume']
      },
      {
        id: 'builtin_scalp',
        name: '⚡ Scalp',
        builtin: true,
        mappingIds: ['ind-ema-cross', 'ind-vwap', 'ind-rsi', 'ind-vol-squeeze', 'ind-volume']
      },
      {
        id: 'builtin_macro',
        name: '🏆 Macro',
        builtin: true,
        mappingIds: ['ind-gaussian', 'ind-macd', 'ind-stoch-rsi', 'ind-halving-profit', 'ind-volume']
      },
      {
        id: 'builtin_mm_playbook',
        name: '🔒 MM #11',
        builtin: true,
        mappingIds: ['ind-mm-session-lock', 'ind-volume']
      },
      {
        id: 'builtin_btc_top3',
        name: '🏆 BTC Top 3',
        builtin: true,
        mappingIds: ['ind-btc-macd-trail', 'ind-btc-obv-trend', 'ind-btc-sma50-cross', 'ind-volume']
      },
      {
        id: 'builtin_buffett',
        name: '🎩 Buffett Value',
        builtin: true,
        mappingIds: ['ind-buffett-value', 'ind-stock-valuation', 'ind-buffett-moat', 'ind-volume']
      }
    ];

    function loadCustomIndicatorPresets() {
      return safeGetJSON('ocs.indicator_presets', []);
    }

    function saveCustomIndicatorPresets(list) {
      safeSetItem('ocs.indicator_presets', JSON.stringify(list));
    }

    function applyIndicatorPreset(preset) {
      const activePane = state.panes[state.activeSlotIndex];
      if (!activePane || !preset) return;

      activePane.indicators = [];
      activePane.options.showVpvr = false;
      activePane.options.hideVpvr = false;
      activePane.options.showOrderbookWalls = false;
      activePane.options.hideOrderbookWalls = false;
      activePane.options.showVolume = false;
      activePane.options.hideVolume = false;

      if (Array.isArray(preset.mappingIds)) {
        preset.mappingIds.forEach((mid, idx) => {
          const mapping = indMappings.find(m => m.id === mid);
          if (!mapping) return;
          if (mapping.special === 'vpvr') activePane.options.showVpvr = true;
          else if (mapping.special === 'obWalls') activePane.options.showOrderbookWalls = true;
          else if (mapping.special === 'volume') activePane.options.showVolume = true;
          else {
            const defHigherTF = getNextHigherTF(activePane.options.interval);
            activePane.indicators.push({
              id: `${mapping.type.toLowerCase()}_${Date.now()}_${idx}`,
              mappingId: mapping.id,
              type: mapping.type,
              overlay: mapping.overlay,
              enabled: true,
              params: Object.assign({
                higherTF: (mapping.type === 'MTF_EMA' || mapping.type === 'MTF_RSI') ? defHigherTF : undefined
              }, mapping.params || {})
            });
            fetchExtrasForIndicator(activePane, mapping.type);
          }
        });
      } else {
        activePane.options.showVpvr = !!preset.showVpvr;
        activePane.options.showOrderbookWalls = !!preset.showOrderbookWalls;
        activePane.options.showVolume = preset.showVolume !== undefined ? !!preset.showVolume : true;
        activePane.indicators = JSON.parse(JSON.stringify(preset.indicators || []));
        activePane.indicators.forEach(ind => {
          if (ind && ind.enabled !== false) {
            fetchExtrasForIndicator(activePane, ind.type);
          }
        });
      }

      document.getElementById('btn-ob-chart-walls')?.classList.toggle('active', !!activePane.options.showOrderbookWalls);
      activePane.invalidateIndicatorCache();
      activePane.render();
      _applyActivePaneToIndicatorModal();
      saveWorkspacePanesState();
      showToast(`ინდიკატორების სეტი ჩაირთო: ${preset.name}`, 'success', 2000);
    }

    function renderIndicatorPresetsBar() {
      const container = document.getElementById('sb-ind-presets-list');
      if (!container) return;
      const customPresets = loadCustomIndicatorPresets();
      const allPresets = [...BUILTIN_INDICATOR_PRESETS, ...customPresets];

      container.innerHTML = '';
      allPresets.forEach(preset => {
        const chip = document.createElement('div');
        chip.className = 'sb-preset-chip' + (preset.builtin ? '' : ' is-custom');
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'sb-preset-btn';
        btn.textContent = preset.name;
        btn.title = `სეტის გააქტიურება: ${preset.name}`;
        btn.addEventListener('click', () => applyIndicatorPreset(preset));
        chip.appendChild(btn);

        if (!preset.builtin) {
          const delBtn = document.createElement('button');
          delBtn.type = 'button';
          delBtn.className = 'sb-preset-del';
          delBtn.textContent = '×';
          delBtn.title = 'სეტის წაშლა';
          delBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            const next = loadCustomIndicatorPresets().filter(p => p.id !== preset.id);
            saveCustomIndicatorPresets(next);
            renderIndicatorPresetsBar();
            showToast(`სეტი "${preset.name}" წაიშალა`, 'info', 1600);
          });
          chip.appendChild(delBtn);
        }
        container.appendChild(chip);
      });
    }

    const btnSaveIndPreset = document.getElementById('btn-sb-preset-save');
    if (btnSaveIndPreset) {
      btnSaveIndPreset.addEventListener('click', () => {
        const activePane = state.panes[state.activeSlotIndex];
        if (!activePane) return;
        const name = prompt('შეიყვანეთ ინდიკატორების სეტის სახელი:');
        if (!name || !name.trim()) return;
        const list = loadCustomIndicatorPresets();
        list.push({
          id: `custom_${Date.now()}`,
          name: name.trim(),
          builtin: false,
          showVolume: !!activePane.options.showVolume,
          showVpvr: !!activePane.options.showVpvr,
          showOrderbookWalls: !!activePane.options.showOrderbookWalls,
          indicators: JSON.parse(JSON.stringify((activePane.indicators || []).filter(i => i && i.enabled !== false)))
        });
        saveCustomIndicatorPresets(list);
        renderIndicatorPresetsBar();
        showToast(`სეტი "${name.trim()}" შეინახა!`, 'success', 2000);
      });
    }

    // Synchronize Indicator Checkboxes & Active List with the active pane
    function _applyActivePaneToIndicatorModal() {
      const activePane = state.panes[state.activeSlotIndex];
      if (!activePane) return;
      indMappings.forEach(mapping => {
        const el = document.getElementById(mapping.id);
        if (!el) return;
        if (mapping.special === 'vpvr') {
          el.checked = !!activePane.options.showVpvr;
        } else if (mapping.special === 'obWalls') {
          el.checked = !!activePane.options.showOrderbookWalls;
        } else if (mapping.special === 'volume') {
          el.checked = !!activePane.options.showVolume;
        } else {
          const found = activePane.indicators.find(ind => matchesIndicator(ind, mapping));
          el.checked = !!(found && found.enabled);
        }
      });
      renderActiveIndicatorsSidebarList();
    }

    // Indicator Search, Favorites & Filter Chips Controls
    const indSearchInput = document.getElementById('input-search-indicators');
    const indClearSearchBtn = document.getElementById('btn-clear-ind-search');
    const indFilterChips = document.querySelectorAll('#sb-panel-indicators .chip-filter');
    const indCards = Array.from(document.querySelectorAll('#sb-panel-indicators .ind-card'));
    const indCols = document.querySelectorAll('#sb-panel-indicators .indicator-group-col');
    const indEmptyState = document.getElementById('indicators-empty-state');

    let currentIndFilter = 'all';

    function loadFavoriteIndicators() {
      const arr = safeGetJSON('ocs.favorite_indicators', []);
      return new Set(Array.isArray(arr) ? arr.map(String) : []);
    }

    function saveFavoriteIndicators(favSet) {
      safeSetItem('ocs.favorite_indicators', JSON.stringify(Array.from(favSet)));
    }

    const favoriteIndicators = loadFavoriteIndicators();

    function syncFavoriteButtonsAndClasses() {
      indCards.forEach(card => {
        const indId = card.dataset.indId;
        const isFav = !!(indId && favoriteIndicators.has(indId));
        card.classList.toggle('is-favorite', isFav);
        const btn = card.querySelector('.btn-ind-fav');
        if (btn) {
          btn.classList.toggle('active', isFav);
          btn.textContent = isFav ? '⭐' : '☆';
          btn.setAttribute('aria-pressed', isFav ? 'true' : 'false');
          btn.title = isFav ? 'ფავორიტებიდან წაშლა' : 'ფავორიტებში დამატება';
        }
      });
    }

    function sortIndicatorCardsByFavorites() {
      indCols.forEach(col => {
        const cards = Array.from(col.querySelectorAll('.ind-card'));
        cards.sort((a, b) => {
          const aFav = a.classList.contains('is-favorite') ? 0 : 1;
          const bFav = b.classList.contains('is-favorite') ? 0 : 1;
          if (aFav !== bFav) return aFav - bFav;
          return (parseInt(a.dataset.origOrder || '0', 10)) - (parseInt(b.dataset.origOrder || '0', 10));
        });
        cards.forEach(c => col.appendChild(c));
      });
    }

    function setupIndicatorFavorites() {
      indCards.forEach((card, idx) => {
        card.dataset.origOrder = String(idx);
        const inputEl = card.querySelector('input[type="checkbox"]');
        if (inputEl && inputEl.id) {
          card.dataset.indId = inputEl.id;
        }
        const tagEl = card.querySelector('.ind-tag');
        let rightWrap = card.querySelector('.ind-card-right');
        if (!rightWrap) {
          rightWrap = document.createElement('div');
          rightWrap.className = 'ind-card-right';
          if (tagEl && tagEl.parentElement === card) {
            card.insertBefore(rightWrap, tagEl);
            rightWrap.appendChild(tagEl);
          } else {
            card.appendChild(rightWrap);
          }
        }
        if (!rightWrap.querySelector('.btn-ind-info')) {
          const infoBtn = document.createElement('button');
          infoBtn.type = 'button';
          infoBtn.className = 'btn-ind-info';
          infoBtn.textContent = 'ℹ';
          infoBtn.title = 'როგორ მუშაობს ეს ინდიკატორი?';
          infoBtn.setAttribute('aria-label', 'ინდიკატორის ახსნა');
          infoBtn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            if (card.dataset.indId) {
              openIndicatorGuideModal(card.dataset.indId);
            }
          });
          rightWrap.appendChild(infoBtn);
        }
        if (!rightWrap.querySelector('.btn-ind-fav')) {
          const favBtn = document.createElement('button');
          favBtn.type = 'button';
          favBtn.className = 'btn-ind-fav';
          favBtn.setAttribute('aria-label', 'ფავორიტებში დამატება');
          favBtn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            const indId = card.dataset.indId;
            if (!indId) return;
            if (favoriteIndicators.has(indId)) {
              favoriteIndicators.delete(indId);
            } else {
              favoriteIndicators.add(indId);
            }
            saveFavoriteIndicators(favoriteIndicators);
            syncFavoriteButtonsAndClasses();
            sortIndicatorCardsByFavorites();
            applyIndicatorFilter();
            window.dispatchEvent(new CustomEvent('ocs-favorites-updated'));
          });
          rightWrap.appendChild(favBtn);
        }
      });
      syncFavoriteButtonsAndClasses();
      sortIndicatorCardsByFavorites();
    }

    function cardMatchesFilter(card, flt) {
      if (flt === 'all') return true;
      if (flt === 'favorites') return card.classList.contains('is-favorite');
      const cat = card.dataset.category || '';
      return cat === flt || cat.split(' ').includes(flt);
    }

    function updateIndicatorCatalogCounts(query = '') {
      const q = String(query || '').toLowerCase().trim();
      indFilterChips.forEach(chip => {
        const flt = chip.dataset.filter || 'all';
        const baseLabel = chip.dataset.label || chip.textContent.replace(/\s*\(\d+\)\s*$/, '').trim();
        let count = 0;
        indCards.forEach(card => {
          const name = (card.dataset.name || card.textContent || '').toLowerCase();
          if (q && !name.includes(q)) return;
          if (cardMatchesFilter(card, flt)) {
            count++;
          }
        });
        chip.textContent = `${baseLabel} (${count})`;
      });
    }

    function applyIndicatorFilter() {
      const query = (indSearchInput?.value || '').toLowerCase().trim();
      if (indClearSearchBtn) {
        indClearSearchBtn.style.display = query ? 'block' : 'none';
      }

      updateIndicatorCatalogCounts(query);

      let totalVisible = 0;
      indCards.forEach(card => {
        const name = (card.dataset.name || card.textContent || '').toLowerCase();

        const matchesCategory = cardMatchesFilter(card, currentIndFilter);
        const matchesSearch = !query || name.includes(query);

        const isVisible = (matchesCategory && matchesSearch);
        card.style.display = isVisible ? 'flex' : 'none';
        if (isVisible) totalVisible++;
      });

      const isFiltered = (currentIndFilter !== 'all') || !!query;
      indCols.forEach(col => {
        const colCat = col.dataset.col || '';
        const matchesCategory = (
          currentIndFilter === 'all' ||
          currentIndFilter === 'favorites' ||
          currentIndFilter === 'fundamental' ||
          currentIndFilter === 'custom' ||
          currentIndFilter === 'mtf'
        ) || (colCat === currentIndFilter);
        const colCards = col.querySelectorAll('.ind-card');
        let visibleCount = 0;
        colCards.forEach(c => {
          if (c.style.display !== 'none') visibleCount++;
        });
        const badge = col.querySelector('.col-badge');
        if (badge) {
          const unit = badge.dataset.unit || (colCat === 'oscillator' ? 'ოსცილატორი' : 'ინდიკატორი');
          badge.textContent = isFiltered ? `${visibleCount} / ${colCards.length} ${unit}` : `${colCards.length} ${unit}`;
        }
        col.style.display = (matchesCategory && visibleCount > 0) ? 'flex' : 'none';
      });

      if (indEmptyState) {
        indEmptyState.style.display = (totalVisible === 0) ? 'flex' : 'none';
        if (totalVisible === 0) {
          const emptyH4 = indEmptyState.querySelector('h4');
          const emptyP = indEmptyState.querySelector('p');
          if (currentIndFilter === 'favorites' && !query) {
            if (emptyH4) emptyH4.textContent = 'ფავორიტი ინდიკატორები ჯერ არ გაქვთ';
            if (emptyP) emptyP.textContent = 'დააჭირეთ ☆ ვარსკვლავს ნებისმიერ ინდიკატორზე, რომ აქ გამოჩნდეს.';
          } else {
            if (emptyH4) emptyH4.textContent = 'შესატყვისი ინდიკატორი ვერ მოიძებნა';
            if (emptyP) emptyP.textContent = 'სცადეთ სხვა საძიებო სიტყვა (მაგ. RSI, EMA, Bollinger, Volume...)';
          }
        }
      }
    }

    setupIndicatorFavorites();
    applyIndicatorFilter();

    const btnOpenGuide = document.getElementById('btn-open-indicator-guide');
    if (btnOpenGuide) {
      btnOpenGuide.addEventListener('click', () => {
        const activePane = state.panes[state.activeSlotIndex];
        const firstActive = (activePane?.indicators || []).find(i => i && i.enabled !== false);
        openIndicatorGuideModal(firstActive || 'ind-buffett-value');
      });
    }

    if (indSearchInput) {
      indSearchInput.addEventListener('input', applyIndicatorFilter);
    }

    if (indClearSearchBtn) {
      indClearSearchBtn.addEventListener('click', () => {
        if (indSearchInput) indSearchInput.value = '';
        applyIndicatorFilter();
        if (indSearchInput) indSearchInput.focus();
      });
    }

    indFilterChips.forEach(chip => {
      chip.addEventListener('click', () => {
        indFilterChips.forEach(c => c.classList.remove('active'));
        chip.classList.add('active');
        currentIndFilter = chip.dataset.filter || 'all';
        applyIndicatorFilter();
      });
    });

    syncIndicatorModalFn = () => {
      _applyActivePaneToIndicatorModal();
    };

    const btnOpenInd = document.getElementById('btn-open-indicators');
    if (btnOpenInd) {
      btnOpenInd.addEventListener('click', () => {
        openIndicatorsModal({ focusSearch: true });
      });
    }

    // Initial sync of indicator checkboxes, active list & presets
    _applyActivePaneToIndicatorModal();
    renderIndicatorPresetsBar();
    syncSidebarWorkspaceSelect();

    // Feature 3: Export Indicator values as CSV
    const btnExportIndCsv = document.getElementById('btn-export-indicators-csv');
    if (btnExportIndCsv) {
      btnExportIndCsv.addEventListener('click', async () => {
        const activePane = state.panes[state.activeSlotIndex];
        if (!activePane || !activePane.candles || activePane.candles.length === 0) {
          showToast('მონაცემები არ არის ხელმისაწვდომი', 'warn');
          return;
        }

        const candles = activePane.getActiveCandles ? activePane.getActiveCandles() : activePane.candles;
        if (!candles || candles.length === 0) {
          showToast('მონაცემები არ არის ხელმისაწვდომი', 'warn');
          return;
        }

        const closes = IndicatorsEngine.getCloses(candles);
        const visibleInds = (activePane.indicators || []).filter(ind => ind && ind.enabled !== false && !ind.hidden);

        const indColumns = [];

        for (const ind of visibleInds) {
          const type = String(ind.type || ind.id || '').toUpperCase();
          const params = ind.params || {};

          if (type === 'MTF_EMA') {
            const higherTF = params.higherTF || '1h';
            const period = params.period || params.length || 50;
            const htfCandles = activePane._getMtfCandles ? activePane._getMtfCandles(activePane.options.symbol, higherTF) : [];
            const series = (htfCandles && htfCandles.length > 0)
              ? IndicatorsEngine.calculateMtfEma(candles, htfCandles, period, higherTF)
              : new Array(candles.length).fill(null);
            indColumns.push({ label: `MTF EMA(${period}, ${higherTF})`, values: series });
          } else if (type === 'MTF_RSI') {
            const higherTF = params.higherTF || '1h';
            const period = params.period || params.length || 14;
            const htfCandles = activePane._getMtfCandles ? activePane._getMtfCandles(activePane.options.symbol, higherTF) : [];
            const series = (htfCandles && htfCandles.length > 0)
              ? IndicatorsEngine.calculateMtfRsi(candles, htfCandles, period, higherTF)
              : new Array(candles.length).fill(null);
            indColumns.push({ label: `MTF RSI(${period}, ${higherTF})`, values: series });
          } else if (type === 'EMA') {
            const p = params.length || 20;
            indColumns.push({ label: `EMA(${p})`, values: IndicatorsEngine.ema(closes, p) });
          } else if (type === 'EMA_CROSS') {
            const f = params.fast || 21;
            const s = params.slow || 55;
            indColumns.push({ label: `EMA Fast(${f})`, values: IndicatorsEngine.ema(closes, f) });
            indColumns.push({ label: `EMA Slow(${s})`, values: IndicatorsEngine.ema(closes, s) });
          } else if (type === 'SMA') {
            const p = params.length || 20;
            indColumns.push({ label: `SMA(${p})`, values: IndicatorsEngine.sma(closes, p) });
          } else if (type === 'WMA') {
            const p = params.length || 20;
            indColumns.push({ label: `WMA(${p})`, values: IndicatorsEngine.wma(closes, p) });
          } else if (type === 'HMA') {
            const p = params.length || 9;
            indColumns.push({ label: `HMA(${p})`, values: IndicatorsEngine.hma(closes, p) });
          } else if (type === 'VWAP') {
            indColumns.push({ label: 'VWAP', values: IndicatorsEngine.vwap(candles) });
          } else if (type === 'RSI') {
            const p = params.length || 14;
            indColumns.push({ label: `RSI(${p})`, values: IndicatorsEngine.rsi(closes, p) });
          } else if (type === 'MACD') {
            const fast = params.fast || 12;
            const slow = params.slow || 26;
            const sig = params.signal || 9;
            const res = IndicatorsEngine.macd(closes, fast, slow, sig);
            indColumns.push({ label: `MACD(${fast}, ${slow}, ${sig})`, values: res.macd });
            indColumns.push({ label: `MACD Signal(${fast}, ${slow}, ${sig})`, values: res.signal });
            indColumns.push({ label: `MACD Hist(${fast}, ${slow}, ${sig})`, values: res.hist });
          } else if (type === 'BB') {
            const len = params.length || 20;
            const mult = params.mult || 2.0;
            const res = IndicatorsEngine.bollingerBands(closes, len, mult);
            indColumns.push({ label: `BB Middle(${len}, ${mult})`, values: res.middle });
            indColumns.push({ label: `BB Upper(${len}, ${mult})`, values: res.upper });
            indColumns.push({ label: `BB Lower(${len}, ${mult})`, values: res.lower });
          } else if (type === 'STOCH') {
            const p = params.period || params.length || params.kPeriod || 14;
            const kSm = params.smoothK || params.smooth || 3;
            const dSm = params.smoothD || params.dPeriod || 3;
            const res = IndicatorsEngine.stochastic(candles, p, kSm, dSm);
            indColumns.push({ label: `Stoch %K(${p})`, values: res.k });
            indColumns.push({ label: `Stoch %D(${p})`, values: res.d });
          } else if (type === 'STOCH_RSI') {
            const rP = params.rsiPeriod || 14;
            const sP = params.stochPeriod || 14;
            const k = params.kSmooth || 3;
            const d = params.dSmooth || 3;
            const res = IndicatorsEngine.stochRsi(closes, rP, sP, k, d);
            indColumns.push({ label: `Stoch RSI %K(${rP})`, values: res.k });
            indColumns.push({ label: `Stoch RSI %D(${rP})`, values: res.d });
          } else if (type === 'KDJ') {
            const p = params.period || params.length || 9;
            const s = params.signal || params.smooth || 3;
            const res = IndicatorsEngine.kdj(candles, p, s);
            indColumns.push({ label: `KDJ %K(${p},${s})`, values: res.k });
            indColumns.push({ label: `KDJ %D(${p},${s})`, values: res.d });
            indColumns.push({ label: `KDJ %J(${p},${s})`, values: res.j });
          } else if (type === 'ATR') {
            const p = params.length || 14;
            indColumns.push({ label: `ATR(${p})`, values: IndicatorsEngine.atr(candles, p) });
          } else if (type === 'OBV') {
            indColumns.push({ label: 'OBV', values: IndicatorsEngine.obv(candles) });
          } else if (type === 'CCI') {
            const p = params.length || params.period || 20;
            indColumns.push({ label: `CCI(${p})`, values: IndicatorsEngine.cci(candles, p) });
          } else if (type === 'WILLIAMS' || type === 'WILLIAMS_R') {
            const p = params.length || 14;
            indColumns.push({ label: `Williams %R(${p})`, values: IndicatorsEngine.williamsR(candles, p) });
          } else if (type === 'ADX') {
            const p = params.length || 14;
            const res = IndicatorsEngine.adx(candles, p);
            indColumns.push({ label: `ADX(${p})`, values: res.adx });
            indColumns.push({ label: `ADX +DI(${p})`, values: res.plusDI });
            indColumns.push({ label: `ADX -DI(${p})`, values: res.minusDI });
          } else if (type === 'MFI') {
            const p = params.length || 14;
            indColumns.push({ label: `MFI(${p})`, values: IndicatorsEngine.mfi(candles, p) });
          } else if (type === 'AO') {
            indColumns.push({ label: 'Awesome Oscillator', values: IndicatorsEngine.awesomeOscillator(candles) });
          } else if (type === 'CMF') {
            const p = params.length || 20;
            indColumns.push({ label: `CMF(${p})`, values: IndicatorsEngine.cmf(candles, p) });
          } else if (type === 'GAUSSIAN') {
            const p = params.period || params.length || 144;
            const poles = params.poles || 4;
            indColumns.push({ label: `Gaussian Filter(${p}, ${poles})`, values: IndicatorsEngine.gaussianFilter(closes, p, poles) });
          } else if (type === 'SUPERTREND') {
            const p = params.atrPeriod || params.period || 10;
            const f = params.factor || 3.0;
            const st = IndicatorsEngine.supertrend(candles, p, f);
            indColumns.push({ label: `SuperTrend(${p}, ${f})`, values: st.supertrend });
          } else if (type === 'SAR') {
            const sarData = IndicatorsEngine.parabolicSar(candles, params.step || 0.02, params.maxStep || 0.20);
            indColumns.push({ label: 'Parabolic SAR', values: sarData.map(s => s ? s.sar : null) });
          } else if (type === 'KELTNER') {
            const len = params.length || params.period || 20;
            const mult = params.mult || 1.5;
            const res = IndicatorsEngine.keltnerChannels(candles, len, mult, params.atrPeriod || 10);
            indColumns.push({ label: `Keltner Middle(${len})`, values: res.middle });
            indColumns.push({ label: `Keltner Upper(${len})`, values: res.upper });
            indColumns.push({ label: `Keltner Lower(${len})`, values: res.lower });
          } else if (type === 'DONCHIAN') {
            const len = params.length || 20;
            const res = IndicatorsEngine.donchianChannels(candles, len);
            indColumns.push({ label: `Donchian Middle(${len})`, values: res.middle });
            indColumns.push({ label: `Donchian Upper(${len})`, values: res.upper });
            indColumns.push({ label: `Donchian Lower(${len})`, values: res.lower });
          } else if (type === 'HALVING_PROFIT') {
            const res = IndicatorsEngine.calculateHalvingProfit(candles, params);
            if (res && res.plots) {
              res.plots.forEach(pl => {
                indColumns.push({ label: `Halving ${pl.name || 'Cycle'}`, values: pl.series });
              });
            }
          } else if (type === 'MM_SESSION_LOCK') {
            const res = IndicatorsEngine.calculateMMSessionLock(candles, params);
            if (res && res.success) {
              const lockArr = new Array(candles.length).fill(null);
              (res.locks || []).forEach(lk => { lockArr[lk.bar] = lk.type === 'HIGH' ? 1 : -1; });
              indColumns.push({ label: `MM Playbook Lock (${params.lockMinutes || 60}m)`, values: lockArr });
            }
          } else if (type === 'SENTIMENT_EXTREME') {
            const res = IndicatorsEngine.calculateSentimentExtreme(candles, params, activePane._futuresMetrics);
            if (res && res.plots) {
              res.plots.forEach(pl => {
                indColumns.push({ label: `Sentiment Extreme ${pl.name || 'Index'}`, values: pl.series });
              });
            }
          } else if (type === 'APEX_CYCLE') {
            const res = IndicatorsEngine.calculateApexCycle(candles, params);
            if (res && res.success) {
              indColumns.push({ label: 'Apex Cycle Trail Stop', values: res.trailStop });
              indColumns.push({ label: 'Apex Cycle Position', values: res.position });
              indColumns.push({ label: 'Apex Cycle Macro EMA', values: res.macroEma });
              indColumns.push({
                label: 'Apex Cycle Exit PnL (%)',
                values: (res.exitPnlByBar || []).map(ep => (ep ? ep.netPct : null))
              });
            }
          } else {
            const indName = String(ind.name || ind.title || ind.type || 'Indicator');
            const pLen = params.length || params.period || params.fast || '';
            const label = pLen ? `${indName}(${pLen})` : indName;
            if (typeof ind.compute === 'function') {
              const computed = ind.compute(candles);
              if (Array.isArray(computed)) {
                indColumns.push({ label, values: computed });
              } else if (computed && typeof computed === 'object') {
                Object.entries(computed).forEach(([k, val]) => {
                  if (Array.isArray(val) && val.length === candles.length) {
                    indColumns.push({ label: `${label} ${k}`, values: val });
                  }
                });
              }
            } else if (ind.code) {
              const res = typeof IndicatorsEngine.runCustomScriptAsync === 'function'
                ? await IndicatorsEngine.runCustomScriptAsync(ind.code, candles, params)
                : IndicatorsEngine.runCustomScript(ind.code, candles, params);
              if (res && res.plots && res.plots.length > 0) {
                res.plots.forEach(pl => {
                  indColumns.push({ label: pl.name ? `${label} ${pl.name}` : label, values: pl.series });
                });
              }
            } else if (typeof IndicatorsEngine.computeById === 'function' && ind.id) {
              const computed = IndicatorsEngine.computeById(ind.id, candles, params);
              if (Array.isArray(computed)) {
                indColumns.push({ label, values: computed });
              } else if (computed && typeof computed === 'object') {
                Object.entries(computed).forEach(([k, val]) => {
                  if (Array.isArray(val) && val.length === candles.length) {
                    indColumns.push({ label: `${label} ${k}`, values: val });
                  }
                });
              }
            }
          }
        }

        const headers = ['time', 'open', 'high', 'low', 'close', 'volume', ...indColumns.map(col => `"${col.label.replace(/"/g, '""')}"`)];
        const rows = [];

        for (let i = 0; i < candles.length; i++) {
          const c = candles[i];
          const timeMs = c.time > 1e11 ? c.time : c.time * 1000;
          const timeIso = new Date(timeMs).toISOString();
          const row = [
            timeIso,
            c.open !== undefined ? c.open : '',
            c.high !== undefined ? c.high : '',
            c.low !== undefined ? c.low : '',
            c.close !== undefined ? c.close : '',
            c.volume !== undefined ? c.volume : 0
          ];

          for (const col of indColumns) {
            const val = col.values ? col.values[i] : null;
            if (val !== null && val !== undefined && !isNaN(val) && isFinite(val)) {
              row.push(typeof val === 'number' ? Number(val.toFixed(6)) : `"${String(val).replace(/"/g, '""')}"`);
            } else {
              row.push('');
            }
          }
          rows.push(row.join(','));
        }

        const csvContent = [headers.join(','), ...rows].join('\n');
        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const filename = `omnichart-${activePane.options.symbol}-${activePane.options.interval}-indicators.csv`;

        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);

        showToast('CSV ჩამოიტვირთა', 'success');
      });
    }

    // Alert Modal Submit
    document.getElementById('btn-open-alert-modal').addEventListener('click', () => {
      const activePane = state.panes[state.activeSlotIndex];
      const sym = activePane ? activePane.options.symbol : 'BTCUSDT';
      const lastCandle = activePane?.candles[activePane.candles.length - 1];
      const curPrice = lastCandle ? lastCandle.close : 0;
      openCreateAlertDialog(sym, curPrice > 0 ? curPrice * 1.005 : curPrice);
    });

    const quickApexBtn = document.getElementById('btn-quick-apex-alert');
    if (quickApexBtn) {
      quickApexBtn.addEventListener('click', async () => {
        const activePane = state.panes[state.activeSlotIndex];
        const sym = activePane ? activePane.options.symbol : 'BTCUSDT';
        const tf = activePane ? activePane.options.interval : '4h';
        const already = (state.alerts || []).find(a =>
          a.active && a.symbol === sym && a.condition === 'APEX_ALL' &&
          (parseAlertConfig(a).interval || tf).toLowerCase() === tf.toLowerCase()
        );
        if (already) {
          showToast(`⚡ ${sym} (${tf}) Apex ყიდვა/გაყიდვის ალერტი უკვე ჩართულია`, 'info');
          return;
        }
        try {
          if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
            Notification.requestPermission().catch(() => {});
          }
          await apiFetch('/api/alerts', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              symbol: sym,
              condition: 'APEX_ALL',
              targetPrice: 0,
              message: '',
              alertType: 'INDICATOR',
              repeatMode: 'REPEAT',
              cooldownSec: 5,
              config: { interval: tf, indParams: getActiveApexParams(activePane, sym) }
            })
          });
          playAudioPing('order');
          showToast(`⚡ ჩართულია Apex სიგნალები (BUY / SHORT / EXIT): ${sym} (${tf})`, 'success', 3500);
          await loadAlerts();
        } catch (err) {
          showToast('Apex ალერტის შექმნა ვერ მოხერხდა', 'error');
        }
      });
    }

    document.getElementById('btn-create-alert-submit').addEventListener('click', async () => {
      const symbol = document.getElementById('alert-symbol').value;
      const condition = document.getElementById('alert-condition').value;
      const priceInput = document.getElementById('alert-price');
      const targetPrice = parseFloat(priceInput ? priceInput.value : 0) || 0;
      const repeatSelect = document.getElementById('alert-repeat-mode');
      const repeatMode = repeatSelect ? repeatSelect.value : 'ONCE';
      const cooldownInput = document.getElementById('alert-cooldown-sec');
      const cooldownSec = parseInt(cooldownInput ? cooldownInput.value : 60) || 60;
      const tfSelect = document.getElementById('alert-timeframe');
      const activePane = state.panes[state.activeSlotIndex];
      const alertTf = (tfSelect && tfSelect.value) ? tfSelect.value : (activePane?.options?.interval || '4h');
      const isPriceCross = condition === 'PRICE_CROSS' || condition === 'CROSS_ABOVE' || condition === 'CROSS_BELOW' || condition === 'DRAWING_CROSS';
      const isIndicator = condition.startsWith('RSI_') || condition.startsWith('EMA_') || condition.startsWith('MACD_') || condition.startsWith('SUPERTREND_') || condition.startsWith('APEX_') || condition.startsWith('MM_') || condition.startsWith('BUFFETT_') || condition === 'MOAT_STRONG' || condition === 'BLOODBATH_BUY' || condition === 'TATTOO_SELL';
      const alertType = isPriceCross ? (condition === 'DRAWING_CROSS' ? 'DRAWING' : 'PRICE') : (isIndicator ? 'INDICATOR' : 'SCRIPT');

      if (isPriceCross && (!targetPrice || targetPrice <= 0)) {
        showToast('მიუთითეთ სამიზნე ფასი ($)', 'warn');
        return;
      }

      const rawMsgInput = (document.getElementById('alert-message').value || '').trim();
      const isApex = condition.startsWith('APEX_');
      const defaultMsg = isApex
        ? ''
        : (isPriceCross ? `${symbol} ${condition} $${targetPrice.toFixed(2)}` : `${symbol} ${condition} ${targetPrice > 0 ? targetPrice : ''}`.trim());
      const message = rawMsgInput || defaultMsg;
      const indParams = isApex ? getActiveApexParams(activePane, symbol) : null;

      try {
        await apiFetch('/api/alerts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            symbol,
            condition,
            targetPrice,
            message,
            alertType,
            repeatMode,
            cooldownSec,
            config: isIndicator ? { interval: alertTf, ...(indParams ? { indParams } : {}) } : {}
          })
        });
        document.getElementById('dialog-alert').close();
        playAudioPing('order');
        showToast(`ალერტი დაყენებულია: ${symbol} (${condition}${isIndicator ? ' ' + alertTf : ''})`, 'success');
        await loadAlerts();
      } catch (err) {
        showToast('ალერტის შექმნა ვერ მოხერხდა', 'error');
      }
    });
  }

  // --- 9. Data Loaders & Renderers ---

  function formatWatchlistPrice(val, symbol) {
    if (val === null || val === undefined || isNaN(val)) return '--';
    const num = Number(val);
    const abs = Math.abs(num);
    const symUp = (symbol && typeof symbol === 'string') ? symbol.toUpperCase() : '';
    if (isPredictionSymbol(symUp)) {
      return num.toFixed(1) + '%';
    }
    if (symUp.endsWith('GEL=X') || symUp === 'GEL=X') {
      const fxDec = abs >= 100 ? 2 : 4;
      const fxFmt = num.toLocaleString(undefined, { minimumFractionDigits: fxDec, maximumFractionDigits: fxDec });
      return '₾' + fxFmt;
    }
    if (symUp.endsWith('=X')) {
      const fxDec = symUp.endsWith('JPY=X') ? 2 : 4;
      const fxFmt = num.toLocaleString(undefined, { minimumFractionDigits: fxDec, maximumFractionDigits: fxDec });
      return symUp.endsWith('USD=X') ? ('$' + fxFmt) : fxFmt;
    }
    let dec = 2;
    if (abs >= 1000) dec = 2;
    else if (abs >= 1) dec = 2;
    else if (abs >= 0.01) dec = 4;
    else if (abs >= 0.0001) dec = 6;
    else dec = 8;
    const formatted = num.toLocaleString(undefined, { minimumFractionDigits: dec, maximumFractionDigits: dec });
    if (symUp.endsWith('.L')) {
      return formatted + 'p';
    }
    return '$' + formatted;
  }

  async function loadWatchlist() {
    // Instant initial render from localStorage to ensure 0ms initial delay
    if (!state.watchlist || state.watchlist.length === 0) {
      try {
        const deletedSyms = new Set(safeGetJSON('ocs.watchlist_deleted', []).map(s => String(s || '').toUpperCase()));
        let cached = safeGetJSON('ocs.watchlist', []);
        if (cached && cached.length > 0) {
          const cachedSyms = new Set(cached.map(w => (w.symbol || '').toUpperCase()));
          let changed = false;
          for (const d of DEFAULT_STATIC_WATCHLIST) {
            const symUp = d.symbol.toUpperCase();
            if (!cachedSyms.has(symUp) && !deletedSyms.has(symUp)) {
              cached.push({ ...d });
              changed = true;
            }
          }
          if (changed) safeSetItem('ocs.watchlist', JSON.stringify(cached));
          cached = sortWatchlistBtcFirst(cached);
          state.watchlist = cached;
          renderWatchlist();
        } else if (deletedSyms.size === 0) {
          state.watchlist = sortWatchlistBtcFirst([...DEFAULT_STATIC_WATCHLIST]);
          renderWatchlist();
        }
      } catch (e) {}
    }

    try {
      const resp = await apiFetch('/api/tickers');
      let data = await resp.json();
      if (Array.isArray(data) && data.length > 0) {
        const customOrder = safeGetJSON('ocs.watchlist_order', null);
        if (Array.isArray(customOrder) && customOrder.length > 0) {
          const map = new Map(data.map(i => [i.symbol, i]));
          const reordered = [];
          for (const s of customOrder) {
            if (map.has(s)) {
              reordered.push(map.get(s));
              map.delete(s);
            }
          }
          for (const rem of map.values()) {
            reordered.push(rem);
          }
          data = reordered;
        } else {
          data = sortWatchlistBtcFirst(data);
        }
        state.watchlist = data;
        safeSetItem('ocs.watchlist', JSON.stringify(data));
        renderWatchlist();
        // Check background price triggers for all symbols in watchlist
        data.forEach(item => {
          if (item && item.symbol && typeof item.price === 'number' && item.price > 0) {
            checkLivePriceTriggers(item.symbol, item.price);
          }
        });
      }
    } catch (err) {
      console.error('Failed to load watchlist:', err);
    }
  }

  let activeWatchlistCategory = 'ALL';
  const prevWatchlistPrices = new Map();
  let watchlistQuickSearchBound = false;
  let draggedWlSymbol = null;

  function _bindWatchlistDelegation(container) {
    if (!container || container.dataset.wlDelegated === '1') return;
    container.dataset.wlDelegated = '1';

    container.addEventListener('dragstart', (e) => {
      const row = e.target.closest('.wl-item');
      if (!row) return;
      const sym = row.dataset.symbol;
      draggedWlSymbol = sym;
      if (e.dataTransfer) {
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', sym);
      }
      setTimeout(() => row.classList.add('is-dragging'), 0);
    });

    container.addEventListener('dragend', () => {
      container.querySelectorAll('.wl-item').forEach(el => {
        el.classList.remove('is-dragging', 'drag-over-above', 'drag-over-below');
      });
      draggedWlSymbol = null;
    });

    container.addEventListener('dragover', (e) => {
      const row = e.target.closest('.wl-item');
      if (!row) return;
      const tgtSym = row.dataset.symbol;
      if (!draggedWlSymbol || draggedWlSymbol === tgtSym) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
      const rect = row.getBoundingClientRect();
      const isAbove = e.clientY - rect.top < rect.height / 2;
      row.classList.toggle('drag-over-above', isAbove);
      row.classList.toggle('drag-over-below', !isAbove);
    });

    container.addEventListener('dragleave', (e) => {
      const row = e.target.closest('.wl-item');
      if (row && !row.contains(e.relatedTarget)) {
        row.classList.remove('drag-over-above', 'drag-over-below');
      }
    });

    container.addEventListener('drop', async (e) => {
      const row = e.target.closest('.wl-item');
      if (!row) return;
      e.preventDefault();
      row.classList.remove('drag-over-above', 'drag-over-below');
      const srcSym = draggedWlSymbol || (e.dataTransfer ? e.dataTransfer.getData('text/plain') : '');
      const tgtSym = row.dataset.symbol;
      if (!srcSym || !tgtSym || srcSym === tgtSym) return;

      const srcIdx = state.watchlist.findIndex(w => w.symbol === srcSym);
      const tgtIdx = state.watchlist.findIndex(w => w.symbol === tgtSym);
      if (srcIdx === -1 || tgtIdx === -1) return;

      const rect = row.getBoundingClientRect();
      const isAbove = e.clientY - rect.top < rect.height / 2;

      const [movedItem] = state.watchlist.splice(srcIdx, 1);
      const newTargetIdx = state.watchlist.findIndex(w => w.symbol === tgtSym);
      const insertIdx = isAbove ? newTargetIdx : newTargetIdx + 1;
      state.watchlist.splice(insertIdx, 0, movedItem);

      const newOrder = state.watchlist.map(w => w.symbol);
      safeSetItem('ocs.watchlist_order', JSON.stringify(newOrder));
      safeSetItem('ocs.watchlist', JSON.stringify(state.watchlist));
      renderWatchlist();

      try {
        await apiFetch('/api/watchlist/reorder', {
          method: 'POST',
          body: JSON.stringify({ symbols: newOrder })
        });
      } catch (err) {
        console.warn('Watchlist reorder sync warning:', err);
      }
    });

    container.addEventListener('click', async (e) => {
      const delBtn = e.target.closest('.wl-del-btn');
      if (delBtn) {
        e.stopPropagation();
        const delSym = delBtn.dataset.delSymbol || delBtn.closest('.wl-item')?.dataset.symbol;
        if (!delSym) return;
        try {
          const resp = await apiFetch(`/api/watchlist?symbol=${encodeURIComponent(delSym)}`, { method: 'DELETE' });
          if (!resp || !resp.ok) throw new Error(`HTTP ${resp?.status || 0}`);
          const delSet = new Set(safeGetJSON('ocs.watchlist_deleted', []).map(s => String(s || '').toUpperCase()));
          delSet.add(String(delSym || '').toUpperCase());
          safeSetJSON('ocs.watchlist_deleted', Array.from(delSet));
          state.watchlist = state.watchlist.filter(w => w.symbol !== delSym);
          safeSetJSON('ocs.watchlist', state.watchlist);
          renderWatchlist();
          showToast(`Removed ${delSym} from watchlist`, 'info');
        } catch (err) {
          console.error('Failed to delete symbol:', err);
        }
        return;
      }
      if (draggedWlSymbol) return;
      if (e.target.closest('.wl-drag-handle')) return;
      const row = e.target.closest('.wl-item');
      if (row && row.dataset.symbol) {
        switchSymbol(row.dataset.symbol);
      }
    });
  }

  function renderWatchlist(catFilter = null) {
    if (catFilter !== null) activeWatchlistCategory = catFilter;
    const cat = activeWatchlistCategory;
    const container = document.getElementById('watchlist-container');
    if (!container) return;
    _bindWatchlistDelegation(container);

    // Quick search input binding
    const searchInput = document.getElementById('watchlist-quick-search');
    if (searchInput && !watchlistQuickSearchBound) {
      watchlistQuickSearchBound = true;
      searchInput.addEventListener('input', () => {
        renderWatchlist();
      });
    }
    const query = searchInput ? searchInput.value.trim().toUpperCase() : '';

    const activePane = state.panes[state.activeSlotIndex];
    const currentActiveSymbol = activePane ? activePane.options.symbol : null;

    const filtered = state.watchlist.filter(item => {
      const matchCat = cat === 'ALL' || item.category === cat;
      if (!matchCat) return false;
      if (!query) return true;
      const sym = (item.symbol || '').toUpperCase();
      const name = (item.display_name || item.displayName || item.name || '').toUpperCase();
      return sym.includes(query) || name.includes(query);
    });

    const existingRows = Array.from(container.children);
    const canPatchInPlace =
      !draggedWlSymbol &&
      existingRows.length === filtered.length &&
      existingRows.every((el, idx) => el.dataset && el.dataset.symbol === filtered[idx].symbol);

    const computeRowMeta = (item) => {
      const chg = item.changePct;
      const chgStr = chg !== null && chg !== undefined ? `${chg >= 0 ? '+' : ''}${chg.toFixed(2)}%` : '--%';
      const chgCls = chg > 0 ? 'bull' : (chg < 0 ? 'bear' : '');
      let flashClass = '';
      const currentPrice = typeof item.price === 'number' ? item.price : parseFloat(item.price);
      if (!isNaN(currentPrice)) {
        if (prevWatchlistPrices.has(item.symbol)) {
          const prevPrice = prevWatchlistPrices.get(item.symbol);
          if (currentPrice > prevPrice) flashClass = ' price-flash-up';
          else if (currentPrice < prevPrice) flashClass = ' price-flash-down';
        }
        prevWatchlistPrices.set(item.symbol, currentPrice);
      }
      return { chgStr, chgCls, flashClass, isActive: item.symbol === currentActiveSymbol };
    };

    if (canPatchInPlace) {
      filtered.forEach((item, idx) => {
        const row = existingRows[idx];
        const { chgStr, chgCls, flashClass, isActive } = computeRowMeta(item);
        row.classList.toggle('active', isActive);
        const priceEl = row.querySelector('.wl-price');
        if (priceEl) {
          priceEl.textContent = formatWatchlistPrice(item.price, item.symbol);
          priceEl.className = `wl-price${flashClass}`;
        }
        const chgEl = row.querySelector('.wl-chg');
        if (chgEl) {
          chgEl.textContent = chgStr;
          chgEl.className = `wl-chg${chgCls ? ' ' + chgCls : ''}`;
        }
      });
      return;
    }

    const frag = document.createDocumentFragment();
    filtered.forEach(item => {
      const row = document.createElement('div');
      const { chgStr, chgCls, flashClass, isActive } = computeRowMeta(item);
      row.className = `wl-item${isActive ? ' active' : ''}`;
      row.setAttribute('draggable', 'true');
      row.dataset.symbol = item.symbol;
      row.innerHTML = `
        <div class="wl-drag-handle" title="Drag to reorder" draggable="false">
          <svg width="10" height="14" viewBox="0 0 10 14" fill="currentColor">
            <circle cx="2.5" cy="2.5" r="1.3"/>
            <circle cx="7.5" cy="2.5" r="1.3"/>
            <circle cx="2.5" cy="7" r="1.3"/>
            <circle cx="7.5" cy="7" r="1.3"/>
            <circle cx="2.5" cy="11.5" r="1.3"/>
            <circle cx="7.5" cy="11.5" r="1.3"/>
          </svg>
        </div>
        <div class="wl-sym-col">
          <div class="wl-sym-title">${escapeHtml(item.symbol)}</div>
          <div class="wl-sub">${escapeHtml(item.display_name || item.displayName || item.category || '')}</div>
        </div>
        <div class="wl-price-col">
          <div class="wl-price${flashClass}">${escapeHtml(formatWatchlistPrice(item.price, item.symbol))}</div>
          <div class="wl-chg ${chgCls}">${escapeHtml(chgStr)}</div>
        </div>
        <button class="wl-del-btn" title="Remove from watchlist" data-del-symbol="${escapeHtml(item.symbol)}">✕</button>
      `;
      frag.appendChild(row);
    });
    container.replaceChildren(frag);
  }

  function switchSymbol(symbol) {
    const cleanSym = isPredictionSymbol(symbol) ? normalizePredictionSymbol(symbol) : String(symbol || '').toUpperCase().trim();
    if (!cleanSym) return;
    const visCount = state.layout === '1x1' ? 1 : (state.layout === '2x2' ? 4 : 2);
    if (state.syncSymbol) {
      state.panes.forEach((p, idx) => {
        p.options.symbol = cleanSym;
        if (idx < visCount) loadPaneData(p, true);
      });
    } else {
      const activePane = state.panes[state.activeSlotIndex];
      if (activePane) {
        activePane.options.symbol = cleanSym;
        loadPaneData(activePane, true);
      }
    }
    setActiveSlot(state.activeSlotIndex, { force: true });
    saveWorkspacePanesState();
    renderWatchlist();
    if (typeof state._pushAgentState === 'function') state._pushAgentState();
  }

  // --- Timeframe System & Pinned Bar ---
  const ALL_TIMEFRAMES = [
    { group: 'Minutes', items: ['1m', '3m', '5m', '15m', '30m', '45m'] },
    { group: 'Hours', items: ['1h', '2h', '3h', '4h', '6h', '12h'] },
    { group: 'Days', items: ['1D', '3D', '5D'] },
    { group: 'Weeks', items: ['1W', '2W'] },
    { group: 'Months', items: ['1M', '3M', '6M', '1Y'] }
  ];

  function switchTimeframe(tf) {
    const visCount = state.layout === '1x1' ? 1 : (state.layout === '2x2' ? 4 : 2);
    if (state.syncTimeframe) {
      state.panes.forEach((p, idx) => {
        p.options.interval = tf;
        if (idx < visCount) loadPaneData(p, true);
      });
    } else {
      const activePane = state.panes[state.activeSlotIndex];
      if (activePane) {
        activePane.options.interval = tf;
        loadPaneData(activePane, true);
      }
    }
    renderTimeframeBar();
    saveWorkspacePanesState();
    if (typeof state._pushAgentState === 'function') state._pushAgentState();
  }

  function renderTimeframeBar() {
    const activePane = state.panes[state.activeSlotIndex];
    const currentTf = activePane ? activePane.options.interval : '1h';
    const normCur = currentTf.toUpperCase();

    const lblActiveTf = document.getElementById('lbl-active-tf');
    if (lblActiveTf) {
      lblActiveTf.textContent = currentTf.toUpperCase();
    }

    const tfGroup = document.getElementById('tf-selector');
    if (!tfGroup) return;
    tfGroup.innerHTML = '';

    const tfsToRender = [...state.pinnedTfs];
    const hasCurrent = tfsToRender.some(t => t.toUpperCase() === normCur);
    if (!hasCurrent) {
      tfsToRender.push(currentTf);
    }

    tfsToRender.forEach(tf => {
      const btn = document.createElement('button');
      btn.className = 'btn btn-tf';
      if (tf.toUpperCase() === normCur) btn.classList.add('active');
      btn.dataset.tf = tf;
      btn.textContent = tf;
      btn.addEventListener('click', () => {
        switchTimeframe(tf);
      });
      tfGroup.appendChild(btn);
    });

    renderTimeframeDropdownMenu();
  }

  function renderTimeframeDropdownMenu() {
    const menu = document.getElementById('menu-tf-dropdown');
    if (!menu) return;
    menu.innerHTML = '';
    const activePane = state.panes[state.activeSlotIndex];
    const currentTf = activePane ? activePane.options.interval : '1h';
    const normCur = currentTf.toUpperCase();

    ALL_TIMEFRAMES.forEach(grp => {
      const hdr = document.createElement('div');
      hdr.className = 'tf-group-header';
      hdr.textContent = grp.group;
      menu.appendChild(hdr);

      grp.items.forEach(tf => {
        const row = document.createElement('div');
        row.className = 'tf-menu-row';
        row.setAttribute('role', 'button');
        row.setAttribute('tabindex', '0');
        if (tf.toUpperCase() === normCur) row.classList.add('active');

        const isPinned = state.pinnedTfs.some(p => p.toUpperCase() === tf.toUpperCase());
        row.innerHTML = `
          <span>${tf}</span>
          <button type="button" class="btn-pin-tf ${isPinned ? 'pinned' : ''}" title="${isPinned ? 'Unpin' : 'Pin to bar'}">${isPinned ? '★' : '☆'}</button>
        `;

        row.addEventListener('click', (e) => {
          if (e.target.closest('.btn-pin-tf')) return;
          switchTimeframe(tf);
          menu.classList.add('hidden');
        });

        row.addEventListener('keydown', (e) => {
          if (e.target.closest('.btn-pin-tf')) return;
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            switchTimeframe(tf);
            menu.classList.add('hidden');
          }
        });

        row.querySelector('.btn-pin-tf').addEventListener('click', (e) => {
          e.stopPropagation();
          const pIndex = state.pinnedTfs.findIndex(p => p.toUpperCase() === tf.toUpperCase());
          if (pIndex >= 0) {
            state.pinnedTfs.splice(pIndex, 1);
          } else {
            state.pinnedTfs.push(tf);
          }
          safeSetItem('ocs.pinned_tfs', JSON.stringify(state.pinnedTfs));
          renderTimeframeBar();
        });

        menu.appendChild(row);
      });
    });
  }

  function setupTimeframeDropdown() {
    const btn = document.getElementById('btn-tf-dropdown');
    const menu = document.getElementById('menu-tf-dropdown');
    if (!btn || !menu) return;

    function positionMenu() {
      const rect = btn.getBoundingClientRect();
      const menuW = Math.min(220, window.innerWidth - 16);
      menu.style.maxWidth = `${menuW}px`;
      let left = rect.left;
      let top = Math.min(window.innerHeight - 160, rect.bottom + 4);
      if (left + menuW > window.innerWidth - 8) {
        left = window.innerWidth - menuW - 8;
      }
      if (left < 8) left = 8;
      menu.style.top = `${top}px`;
      menu.style.left = `${left}px`;
      menu.style.right = 'auto';
    }

    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const isHidden = menu.classList.contains('hidden');
      closeAllDropdowns(menu);
      if (isHidden) {
        renderTimeframeDropdownMenu();
        positionMenu();
        menu.classList.remove('hidden');
      } else {
        menu.classList.add('hidden');
      }
    });

    window.addEventListener('click', (e) => {
      if (menu && !menu.contains(e.target) && !btn.contains(e.target)) {
        menu.classList.add('hidden');
      }
    });

    const repositionIfOpen = () => {
      if (!menu.classList.contains('hidden')) positionMenu();
    };
    window.addEventListener('resize', repositionIfOpen);
    window.addEventListener('ocs-reposition-dropdowns', repositionIfOpen);
  }

  // --- Binance Live Tickers & Symbol Search ---
  async function ensureBinanceTickersLoaded() {
    if (state.binanceTickers && state.binanceTickers.length > 0) return;
    try {
      const resp = await _nativeFetch('https://api.binance.com/api/v3/ticker/24hr');
      if (resp.ok) {
        const raw = await resp.json();
        if (Array.isArray(raw)) {
          state.binanceTickers = raw.map(t => ({
            symbol: t.symbol,
            displayName: t.symbol,
            price: parseFloat(t.lastPrice || 0),
            change24h: parseFloat(t.priceChangePercent || 0),
            volume: parseFloat(t.quoteVolume || 0),
            source: 'BINANCE',
            category: 'CRYPTO'
          }));
        }
      }
    } catch (e) {
      console.warn('Could not load live Binance tickers:', e);
    }
  }

  function renderSearchResults(query, catFilter = 'ALL') {
    const list = document.getElementById('search-results-list');
    list.innerHTML = '';
    const q = (query || '').toLowerCase().trim();

    // 1. Matches from existing watchlist
    let matches = state.watchlist.filter(item => {
      const matchCat = catFilter === 'ALL' || item.category === catFilter;
      const sym = (item.symbol || '').toLowerCase();
      const disp = (item.display_name || item.displayName || '').toLowerCase();
      const matchQuery = !q || sym.includes(q) || disp.includes(q);
      return matchCat && matchQuery;
    });

    // 2. Matches from live Binance tickers
    if (catFilter === 'ALL' || catFilter === 'CRYPTO') {
      if (!state.binanceTickers || state.binanceTickers.length === 0) {
        ensureBinanceTickersLoaded().then(() => {
          if (q) renderSearchResults(q, catFilter);
        });
      }

      if (state.binanceTickers && state.binanceTickers.length > 0) {
        const existingSyms = new Set(matches.map(m => m.symbol.toUpperCase()));
        const bMatches = state.binanceTickers
          .filter(t => !existingSyms.has(t.symbol) && (!q || t.symbol.toLowerCase().includes(q)))
          .sort((a, b) => b.volume - a.volume)
          .slice(0, 30);
        matches = matches.concat(bMatches);
      }
    }

    // Curated suggestions for Venice Token & Diem
    const SPECIAL_SEARCH_TOKENS = [
      {
        symbol: 'VVVUSDT',
        displayName: 'Venice Token / USDT (Bybit / Base DEX)',
        source: 'BYBIT',
        category: 'CRYPTO',
        aliases: ['VVV', 'VENICE', 'VENICE-TOKEN']
      },
      {
        symbol: 'DIEMUSDT',
        displayName: 'Diem / USD (Base DEX / CoinGecko)',
        source: 'COINGECKO',
        category: 'CRYPTO',
        aliases: ['DIEM', 'DIEMUSD', 'DIEM-TOKEN']
      }
    ];

    if (q && (catFilter === 'ALL' || catFilter === 'CRYPTO')) {
      SPECIAL_SEARCH_TOKENS.forEach(st => {
        const match = st.symbol.toLowerCase().includes(q) ||
                      st.displayName.toLowerCase().includes(q) ||
                      st.aliases.some(a => a.toLowerCase().includes(q));
        if (match && !matches.some(m => m.symbol.toUpperCase() === st.symbol)) {
          matches.unshift(st);
        }
      });
    }

    // Curated catalog for Commodities with Georgian and English search aliases
    const COMMODITY_CATALOG = [
      { symbol: 'GC=F', displayName: 'Gold Futures', source: 'YAHOO', category: 'COMMODITIES', aliases: ['gold', 'ოქრო', 'ოქროს ფიუჩერსი', 'gc', 'gc=f'] },
      { symbol: 'SI=F', displayName: 'Silver Futures', source: 'YAHOO', category: 'COMMODITIES', aliases: ['silver', 'ვერცხლი', 'ვერცხლის ფიუჩერსი', 'si', 'si=f'] },
      { symbol: 'CL=F', displayName: 'Crude Oil WTI', source: 'YAHOO', category: 'COMMODITIES', aliases: ['crude', 'oil', 'wti', 'ნავთობი', 'cl', 'cl=f'] },
      { symbol: 'BZ=F', displayName: 'Brent Crude Oil', source: 'YAHOO', category: 'COMMODITIES', aliases: ['brent', 'crude', 'oil', 'ნავთობი', 'ბრენტი', 'bz', 'bz=f'] },
      { symbol: 'NG=F', displayName: 'Natural Gas Futures', source: 'YAHOO', category: 'COMMODITIES', aliases: ['natural gas', 'gas', 'გაზი', 'ბუნებრივი აირი', 'ng', 'ng=f'] },
      { symbol: 'HG=F', displayName: 'Copper Futures', source: 'YAHOO', category: 'COMMODITIES', aliases: ['copper', 'სპილენძი', 'სპილენძის ფიუჩერსი', 'hg', 'hg=f'] },
      { symbol: 'ZW=F', displayName: 'Wheat Futures', source: 'YAHOO', category: 'COMMODITIES', aliases: ['wheat', 'ხორბალი', 'ხორბლის ფიუჩერსი', 'zw', 'zw=f'] },
      { symbol: 'ZC=F', displayName: 'Corn Futures', source: 'YAHOO', category: 'COMMODITIES', aliases: ['corn', 'სიმინდი', 'სიმინდის ფიუჩერსი', 'zc', 'zc=f'] },
      { symbol: 'ZS=F', displayName: 'Soybean Futures', source: 'YAHOO', category: 'COMMODITIES', aliases: ['soybean', 'soy', 'სოიო', 'სოიოს ფიუჩერსი', 'zs', 'zs=f'] },
      { symbol: 'PL=F', displayName: 'Platinum Futures', source: 'YAHOO', category: 'COMMODITIES', aliases: ['platinum', 'პლატინა', 'პლატინის ფიუჩერსი', 'pl', 'pl=f'] },
      { symbol: 'KC=F', displayName: 'Coffee Futures', source: 'YAHOO', category: 'COMMODITIES', aliases: ['coffee', 'ყავა', 'ყავის ფიუჩერსი', 'kc', 'kc=f'] },
      { symbol: 'SB=F', displayName: 'Sugar Futures', source: 'YAHOO', category: 'COMMODITIES', aliases: ['sugar', 'შაქარი', 'შაქრის ფიუჩერსი', 'sb', 'sb=f'] }
    ];

    if (catFilter === 'ALL' || catFilter === 'COMMODITIES') {
      COMMODITY_CATALOG.forEach(com => {
        const match = !q ||
                      com.symbol.toLowerCase().includes(q) ||
                      com.displayName.toLowerCase().includes(q) ||
                      com.aliases.some(a => a.toLowerCase().includes(q));
        if (match) {
          const existingIdx = matches.findIndex(m => (m.symbol || '').toUpperCase() === com.symbol);
          if (existingIdx >= 0) {
            if (!matches[existingIdx].displayName && !matches[existingIdx].display_name) {
              matches[existingIdx].displayName = com.displayName;
            }
          } else {
            const wlItem = (state.watchlist || []).find(w => (w.symbol || '').toUpperCase() === com.symbol);
            matches.push({
              symbol: com.symbol,
              displayName: com.displayName,
              source: com.source,
              category: com.category,
              price: wlItem ? wlItem.price : null,
              changePct: wlItem ? (wlItem.changePct ?? wlItem.change24h) : null
            });
          }
        }
      });
    }

    // Curated catalog for Major Stocks with Georgian and English search aliases
    const STOCK_CATALOG = [
      // Georgian LSE
      { symbol: 'BGEO.L', displayName: 'Bank of Georgia Group PLC', source: 'YAHOO', category: 'STOCKS', aliases: ['საქართველოს ბანკი', 'საქბანკი', 'ბანკი', 'bgeo', 'bgeo.l', 'bank of georgia'] },
      { symbol: 'TBCG.L', displayName: 'TBC Bank Group PLC', source: 'YAHOO', category: 'STOCKS', aliases: ['თიბისი', 'თიბისი ბანკი', 'tbc', 'tbcg', 'tbcg.l', 'tbc bank'] },
      { symbol: 'CGEO.L', displayName: 'Georgia Capital PLC', source: 'YAHOO', category: 'STOCKS', aliases: ['საქართველოს კაპიტალი', 'ჯორჯია კაპიტალი', 'cgeo', 'cgeo.l', 'georgia capital'] },
      // US Major ETFs & Tech Titans
      { symbol: 'SPY', displayName: 'S&P 500 ETF', source: 'YAHOO', category: 'STOCKS', aliases: ['ესენპი', 'სპაი', 'spy', 's&p', 's&p 500'] },
      { symbol: 'QQQ', displayName: 'Nasdaq 100 ETF', source: 'YAHOO', category: 'STOCKS', aliases: ['ნასდაკი', 'ქიუქიუქიუ', 'qqq', 'nasdaq'] },
      { symbol: 'NVDA', displayName: 'NVIDIA Corp', source: 'YAHOO', category: 'STOCKS', aliases: ['ენვიდია', 'ნვიდია', 'nvidia', 'nvda'] },
      { symbol: 'AAPL', displayName: 'Apple Inc', source: 'YAHOO', category: 'STOCKS', aliases: ['ეფლი', 'ეპლი', 'apple', 'aapl'] },
      { symbol: 'TSLA', displayName: 'Tesla Inc', source: 'YAHOO', category: 'STOCKS', aliases: ['ტესლა', 'tesla', 'tsla'] },
      { symbol: 'MSFT', displayName: 'Microsoft Corp', source: 'YAHOO', category: 'STOCKS', aliases: ['მაიკროსოფტი', 'microsoft', 'msft'] },
      // US Mega-Caps & Sector Leaders (20)
      { symbol: 'AMZN', displayName: 'Amazon.com Inc', source: 'YAHOO', category: 'STOCKS', aliases: ['ამაზონი', 'amazon', 'amzn'] },
      { symbol: 'GOOGL', displayName: 'Alphabet Inc', source: 'YAHOO', category: 'STOCKS', aliases: ['გუგლი', 'ალფაბეტი', 'google', 'alphabet', 'googl'] },
      { symbol: 'META', displayName: 'Meta Platforms Inc', source: 'YAHOO', category: 'STOCKS', aliases: ['მეტა', 'ფეისბუქი', 'meta', 'facebook'] },
      { symbol: 'BRK-B', displayName: 'Berkshire Hathaway Inc', source: 'YAHOO', category: 'STOCKS', aliases: ['ბერკშირი', 'ბაფეტი', 'berkshire', 'hathaway', 'brk'] },
      { symbol: 'LLY', displayName: 'Eli Lilly and Co', source: 'YAHOO', category: 'STOCKS', aliases: ['ილი ლილი', 'lilly', 'eli lilly', 'lly'] },
      { symbol: 'AVGO', displayName: 'Broadcom Inc', source: 'YAHOO', category: 'STOCKS', aliases: ['ბროდკომი', 'broadcom', 'avgo'] },
      { symbol: 'JPM', displayName: 'JPMorgan Chase & Co', source: 'YAHOO', category: 'STOCKS', aliases: ['ჯეიპი მორგანი', 'ჯპ მორგანი', 'jpmorgan', 'jpm'] },
      { symbol: 'V', displayName: 'Visa Inc', source: 'YAHOO', category: 'STOCKS', aliases: ['ვიზა', 'visa'] },
      { symbol: 'WMT', displayName: 'Walmart Inc', source: 'YAHOO', category: 'STOCKS', aliases: ['ვოლმარტი', 'walmart', 'wmt'] },
      { symbol: 'MA', displayName: 'Mastercard Inc', source: 'YAHOO', category: 'STOCKS', aliases: ['მასტერქარდი', 'mastercard', 'ma'] },
      { symbol: 'XOM', displayName: 'Exxon Mobil Corp', source: 'YAHOO', category: 'STOCKS', aliases: ['ექსონი', 'exxon', 'exxonmobil', 'xom'] },
      { symbol: 'UNH', displayName: 'UnitedHealth Group', source: 'YAHOO', category: 'STOCKS', aliases: ['იუნაითედჰელთი', 'unitedhealth', 'unh'] },
      { symbol: 'COST', displayName: 'Costco Wholesale', source: 'YAHOO', category: 'STOCKS', aliases: ['კოსტკო', 'costco', 'cost'] },
      { symbol: 'HD', displayName: 'Home Depot Inc', source: 'YAHOO', category: 'STOCKS', aliases: ['ჰოუმ დეპო', 'home depot', 'hd'] },
      { symbol: 'PG', displayName: 'Procter & Gamble Co', source: 'YAHOO', category: 'STOCKS', aliases: ['პროქტერი', 'procter', 'gamble', 'pg'] },
      { symbol: 'NFLX', displayName: 'Netflix Inc', source: 'YAHOO', category: 'STOCKS', aliases: ['ნეტფლიქსი', 'netflix', 'nflx'] },
      { symbol: 'AMD', displayName: 'Advanced Micro Devices', source: 'YAHOO', category: 'STOCKS', aliases: ['აემდე', 'amd'] },
      { symbol: 'ORCL', displayName: 'Oracle Corp', source: 'YAHOO', category: 'STOCKS', aliases: ['ორაკლი', 'oracle', 'orcl'] },
      { symbol: 'CRM', displayName: 'Salesforce Inc', source: 'YAHOO', category: 'STOCKS', aliases: ['სეილსფორსი', 'salesforce', 'crm'] },
      { symbol: 'PLTR', displayName: 'Palantir Technologies', source: 'YAHOO', category: 'STOCKS', aliases: ['პალანტირი', 'palantir', 'pltr'] },
      // Chinese Giants (6)
      { symbol: 'BABA', displayName: 'Alibaba Group', source: 'YAHOO', category: 'STOCKS', aliases: ['ალიბაბა', 'alibaba', 'baba'] },
      { symbol: 'PDD', displayName: 'PDD Holdings (Temu)', source: 'YAHOO', category: 'STOCKS', aliases: ['ტემუ', 'პინდუოდუო', 'temu', 'pinduoduo', 'pdd'] },
      { symbol: 'BIDU', displayName: 'Baidu Inc', source: 'YAHOO', category: 'STOCKS', aliases: ['ბაიდუ', 'baidu', 'bidu'] },
      { symbol: 'JD', displayName: 'JD.com Inc', source: 'YAHOO', category: 'STOCKS', aliases: ['ჯეიდი', 'jd', 'jd.com'] },
      { symbol: 'TCEHY', displayName: 'Tencent Holdings', source: 'YAHOO', category: 'STOCKS', aliases: ['ტენსენტი', 'ტენცენტი', 'tencent', 'tcehy'] },
      { symbol: 'BYDDY', displayName: 'BYD Company', source: 'YAHOO', category: 'STOCKS', aliases: ['ბივაიდი', 'ბიდი', 'byd', 'byddy'] },
      // Global Tech & Industry Titans (9)
      { symbol: 'TSM', displayName: 'TSMC (Taiwan Semi)', source: 'YAHOO', category: 'STOCKS', aliases: ['ტაივან სემიკონდაქტორი', 'ტსმც', 'tsmc', 'tsm'] },
      { symbol: 'ASML', displayName: 'ASML Holding', source: 'YAHOO', category: 'STOCKS', aliases: ['ასმლ', 'asml'] },
      { symbol: 'ARM', displayName: 'Arm Holdings', source: 'YAHOO', category: 'STOCKS', aliases: ['არმი', 'arm'] },
      { symbol: 'SAP', displayName: 'SAP SE', source: 'YAHOO', category: 'STOCKS', aliases: ['საპი', 'sap'] },
      { symbol: 'NVO', displayName: 'Novo Nordisk', source: 'YAHOO', category: 'STOCKS', aliases: ['ნოვო ნორდისკი', 'novo nordisk', 'nvo'] },
      { symbol: 'SONY', displayName: 'Sony Group Corp', source: 'YAHOO', category: 'STOCKS', aliases: ['სონი', 'sony'] },
      { symbol: 'TM', displayName: 'Toyota Motor Corp', source: 'YAHOO', category: 'STOCKS', aliases: ['ტოიოტა', 'toyota', 'tm'] },
      { symbol: 'SHEL', displayName: 'Shell PLC', source: 'YAHOO', category: 'STOCKS', aliases: ['შელი', 'shell', 'shel'] },
      { symbol: 'AZN', displayName: 'AstraZeneca PLC', source: 'YAHOO', category: 'STOCKS', aliases: ['ასტრაზენეკა', 'astrazeneca', 'azn'] },
      // US AI Hardware, Semiconductors & Cooling (9)
      { symbol: 'SMCI', displayName: 'Super Micro Computer', source: 'YAHOO', category: 'STOCKS', aliases: ['სუპერ მიკრო', 'სუპერმიკრო', 'smci', 'supermicro', 'ai server'] },
      { symbol: 'MRVL', displayName: 'Marvell Technology', source: 'YAHOO', category: 'STOCKS', aliases: ['მარველი', 'marvell', 'mrvl', 'ai chip'] },
      { symbol: 'QCOM', displayName: 'Qualcomm Inc', source: 'YAHOO', category: 'STOCKS', aliases: ['ქუალკომი', 'კვალკომი', 'qualcomm', 'qcom', 'npu'] },
      { symbol: 'INTC', displayName: 'Intel Corp', source: 'YAHOO', category: 'STOCKS', aliases: ['ინტელი', 'intel', 'intc', 'gaudi'] },
      { symbol: 'MU', displayName: 'Micron Technology', source: 'YAHOO', category: 'STOCKS', aliases: ['მაიკრონი', 'მიკრონი', 'micron', 'mu', 'hbm'] },
      { symbol: 'VRT', displayName: 'Vertiv Holdings', source: 'YAHOO', category: 'STOCKS', aliases: ['ვერტივი', 'vertiv', 'vrt', 'liquid cooling', 'ai cooling'] },
      { symbol: 'ANET', displayName: 'Arista Networks', source: 'YAHOO', category: 'STOCKS', aliases: ['არისტა', 'arista', 'anet', 'ai network'] },
      { symbol: 'DELL', displayName: 'Dell Technologies', source: 'YAHOO', category: 'STOCKS', aliases: ['დელი', 'dell', 'ai factory'] },
      { symbol: 'HPE', displayName: 'Hewlett Packard Enterprise', source: 'YAHOO', category: 'STOCKS', aliases: ['ჰიულეტ პაკარდი', 'ჰპე', 'hpe', 'cray'] },
      // US AI Software, Agents, Cloud, Security & Robotics (12)
      { symbol: 'SNOW', displayName: 'Snowflake Inc', source: 'YAHOO', category: 'STOCKS', aliases: ['სნოუფლეიკი', 'snowflake', 'snow', 'cortex ai'] },
      { symbol: 'MDB', displayName: 'MongoDB Inc', source: 'YAHOO', category: 'STOCKS', aliases: ['მონგო', 'მონგოდიბი', 'mongodb', 'mdb', 'vector database'] },
      { symbol: 'NOW', displayName: 'ServiceNow Inc', source: 'YAHOO', category: 'STOCKS', aliases: ['სერვისნაუ', 'servicenow', 'now', 'generative ai'] },
      { symbol: 'CRWD', displayName: 'CrowdStrike Holdings', source: 'YAHOO', category: 'STOCKS', aliases: ['კრაუდსტრაიკი', 'crowdstrike', 'crwd', 'charlotte ai'] },
      { symbol: 'PANW', displayName: 'Palo Alto Networks', source: 'YAHOO', category: 'STOCKS', aliases: ['პალო ალტო', 'palo alto', 'panw', 'precision ai'] },
      { symbol: 'AI', displayName: 'C3.ai Inc', source: 'YAHOO', category: 'STOCKS', aliases: ['სი3', 'ც3', 'c3.ai', 'c3ai', 'ai'] },
      { symbol: 'PATH', displayName: 'UiPath Inc', source: 'YAHOO', category: 'STOCKS', aliases: ['იუაიპასი', 'იუაიფათი', 'uipath', 'path', 'ai agent', 'rpa'] },
      { symbol: 'SOUN', displayName: 'SoundHound AI Inc', source: 'YAHOO', category: 'STOCKS', aliases: ['საუნდჰაუნდი', 'soundhound', 'soun', 'voice ai'] },
      { symbol: 'BBAI', displayName: 'BigBear.ai Holdings', source: 'YAHOO', category: 'STOCKS', aliases: ['ბიგბეარი', 'bigbear', 'bbai', 'defense ai'] },
      { symbol: 'SYM', displayName: 'Symbotic Inc', source: 'YAHOO', category: 'STOCKS', aliases: ['სიმბოტიკი', 'symbotic', 'sym', 'ai robotics'] },
      { symbol: 'ESTC', displayName: 'Elastic N.V.', source: 'YAHOO', category: 'STOCKS', aliases: ['ელასტიკი', 'elastic', 'estc', 'vector search'] },
      { symbol: 'APP', displayName: 'AppLovin Corp', source: 'YAHOO', category: 'STOCKS', aliases: ['აპლოინი', 'applovin', 'app', 'axon'] },
      // Chinese AI, Autonomous Driving & Datacenters (9)
      { symbol: 'BILI', displayName: 'Bilibili Inc', source: 'YAHOO', category: 'STOCKS', aliases: ['ბილიბილი', 'bilibili', 'bili', 'ai video'] },
      { symbol: 'LI', displayName: 'Li Auto Inc', source: 'YAHOO', category: 'STOCKS', aliases: ['ლი აუტო', 'ლი მოტორსი', 'li auto', 'li', 'autonomous driving'] },
      { symbol: 'XPEV', displayName: 'XPeng Inc', source: 'YAHOO', category: 'STOCKS', aliases: ['ექსპენგი', 'იქსპენგი', 'xpeng', 'xpev', 'humanoid'] },
      { symbol: 'GDS', displayName: 'GDS Holdings Ltd', source: 'YAHOO', category: 'STOCKS', aliases: ['ჯიდიესი', 'gds', 'ai datacenter'] },
      { symbol: 'VNET', displayName: 'VNET Group Inc', source: 'YAHOO', category: 'STOCKS', aliases: ['ვნეტი', 'vnet', 'ai cloud'] },
      { symbol: 'KC', displayName: 'Kingsoft Cloud Holdings', source: 'YAHOO', category: 'STOCKS', aliases: ['კინგსოფტი', 'kingsoft', 'kc', 'xiaomi cloud'] },
      { symbol: 'TME', displayName: 'Tencent Music Entertainment', source: 'YAHOO', category: 'STOCKS', aliases: ['ტენსენტ მიუზიკი', 'tme', 'ai music'] },
      { symbol: 'WB', displayName: 'Weibo Corp', source: 'YAHOO', category: 'STOCKS', aliases: ['ვეიბო', 'weibo', 'wb'] },
      { symbol: 'KWEB', displayName: 'KraneShares China Internet / AI', source: 'YAHOO', category: 'STOCKS', aliases: ['ჩინეთის ინტერნეტი', 'ქრენშეარზი', 'kweb', 'china ai'] },
      // Recent AI & Space Tech IPOs
      { symbol: 'SPCX', displayName: 'Space Exploration Technologies (SpaceX)', source: 'YAHOO', category: 'STOCKS', aliases: ['სფეისიქსი', 'სპეისიქსი', 'სტარლინკი', 'ილონ მასკი', 'spacex', 'spcx', 'space x', 'starlink', 'elon musk'] },
      { symbol: 'ANT', displayName: 'Anthropic, PBC', source: 'YAHOO', category: 'STOCKS', aliases: ['ანთროპიკი', 'ანტროპიკი', 'კლოდი', 'ხელოვნური ინტელექტი', 'anthropic', 'ant', 'claude', 'ai'] }
    ];

    if (catFilter === 'ALL' || catFilter === 'STOCKS') {
      STOCK_CATALOG.forEach(stk => {
        const match = !q ||
                      stk.symbol.toLowerCase().includes(q) ||
                      stk.displayName.toLowerCase().includes(q) ||
                      stk.aliases.some(a => a.toLowerCase().includes(q));
        if (match) {
          const existingIdx = matches.findIndex(m => (m.symbol || '').toUpperCase() === stk.symbol);
          if (existingIdx >= 0) {
            if (!matches[existingIdx].displayName && !matches[existingIdx].display_name) {
              matches[existingIdx].displayName = stk.displayName;
            }
          } else {
            const wlItem = (state.watchlist || []).find(w => (w.symbol || '').toUpperCase() === stk.symbol);
            matches.push({
              symbol: stk.symbol,
              displayName: stk.displayName,
              source: stk.source,
              category: stk.category,
              price: wlItem ? wlItem.price : null,
              changePct: wlItem ? (wlItem.changePct ?? wlItem.change24h) : null
            });
          }
        }
      });
    }

    // Curated catalog for Forex & Georgian Lari (GEL) pairs with bilingual search aliases
    const FOREX_CATALOG = [
      { symbol: 'USDGEL=X', displayName: 'USD / GEL (US Dollar)', source: 'YAHOO', category: 'FOREX', aliases: ['usd', 'gel', 'lari', 'dollar', 'ლარი', 'დოლარი', 'usd/gel', 'usdgel'] },
      { symbol: 'EURGEL=X', displayName: 'EUR / GEL (Euro)', source: 'YAHOO', category: 'FOREX', aliases: ['eur', 'gel', 'lari', 'euro', 'ლარი', 'ევრო', 'eur/gel', 'eurgel'] },
      { symbol: 'GBPGEL=X', displayName: 'GBP / GEL (British Pound)', source: 'YAHOO', category: 'FOREX', aliases: ['gbp', 'gel', 'pound', 'sterling', 'ლარი', 'ფუნტი', 'სტერლინგი', 'gbp/gel', 'gbpgel'] },
      { symbol: 'CHFGEL=X', displayName: 'CHF / GEL (Swiss Franc)', source: 'YAHOO', category: 'FOREX', aliases: ['chf', 'gel', 'franc', 'swiss', 'ლარი', 'ფრანკი', 'შვეიცარიული', 'chf/gel', 'chfgel'] },
      { symbol: 'TRYGEL=X', displayName: 'TRY / GEL (Turkish Lira)', source: 'YAHOO', category: 'FOREX', aliases: ['try', 'gel', 'lira', 'turkey', 'ლარი', 'ლირა', 'თურქული', 'try/gel', 'trygel'] },
      { symbol: 'RUBGEL=X', displayName: '100 RUB / GEL (Russian Ruble)', source: 'YAHOO', category: 'FOREX', aliases: ['rub', 'gel', 'ruble', 'russia', 'ლარი', 'რუბლი', 'რუსული', 'rub/gel', 'rubgel'] },
      { symbol: 'AZNGEL=X', displayName: 'AZN / GEL (Azerbaijani Manat)', source: 'YAHOO', category: 'FOREX', aliases: ['azn', 'gel', 'manat', 'azerbaijan', 'ლარი', 'მანათი', 'აზერბაიჯანული', 'azn/gel', 'azngel'] },
      { symbol: 'AMDGEL=X', displayName: '1000 AMD / GEL (Armenian Dram)', source: 'YAHOO', category: 'FOREX', aliases: ['amd', 'gel', 'dram', 'armenia', 'ლარი', 'დრამი', 'სომხური', 'amd/gel', 'amdgel'] },
      { symbol: 'UAHGEL=X', displayName: '10 UAH / GEL (Ukrainian Hryvnia)', source: 'YAHOO', category: 'FOREX', aliases: ['uah', 'gel', 'hryvnia', 'ukraine', 'ლარი', 'გრივნა', 'უკრაინული', 'uah/gel', 'uahgel'] },
      { symbol: 'CNYGEL=X', displayName: '10 CNY / GEL (Chinese Yuan)', source: 'YAHOO', category: 'FOREX', aliases: ['cny', 'gel', 'yuan', 'rmb', 'china', 'ლარი', 'იუანი', 'ჩინური', 'cny/gel', 'cnygel'] },
      { symbol: 'JPYGEL=X', displayName: '100 JPY / GEL (Japanese Yen)', source: 'YAHOO', category: 'FOREX', aliases: ['jpy', 'gel', 'yen', 'japan', 'ლარი', 'იენი', 'იაპონური', 'jpy/gel', 'jpygel'] },
      { symbol: 'GELUSD=X', displayName: 'GEL / USD (Georgian Lari)', source: 'YAHOO', category: 'FOREX', aliases: ['gel', 'usd', 'lari', 'ლარი', 'დოლარი', 'gel/usd', 'gelusd'] },
      { symbol: 'CADGEL=X', displayName: 'CAD / GEL (Canadian Dollar)', source: 'YAHOO', category: 'FOREX', aliases: ['cad', 'gel', 'canada', 'ლარი', 'კანადური დოლარი', 'cadgel'] },
      { symbol: 'AUDGEL=X', displayName: 'AUD / GEL (Australian Dollar)', source: 'YAHOO', category: 'FOREX', aliases: ['aud', 'gel', 'australia', 'ლარი', 'ავსტრალიური დოლარი', 'audgel'] },
      { symbol: 'NZDGEL=X', displayName: 'NZD / GEL (New Zealand Dollar)', source: 'YAHOO', category: 'FOREX', aliases: ['nzd', 'gel', 'new zealand', 'ლარი', 'ახალზელანდიური', 'nzdgel'] },
      { symbol: 'SGDGEL=X', displayName: 'SGD / GEL (Singapore Dollar)', source: 'YAHOO', category: 'FOREX', aliases: ['sgd', 'gel', 'singapore', 'ლარი', 'სინგაპურული', 'sgdgel'] },
      { symbol: 'HKDGEL=X', displayName: '10 HKD / GEL (Hong Kong Dollar)', source: 'YAHOO', category: 'FOREX', aliases: ['hkd', 'gel', 'hong kong', 'ლარი', 'ჰონკონგური', 'hkdgel'] },
      { symbol: 'AEDGEL=X', displayName: '10 AED / GEL (UAE Dirham)', source: 'YAHOO', category: 'FOREX', aliases: ['aed', 'gel', 'dirham', 'uae', 'dubai', 'ლარი', 'დირჰამი', 'საამიროები', 'aedgel'] },
      { symbol: 'QARGEL=X', displayName: '10 QAR / GEL (Qatari Riyal)', source: 'YAHOO', category: 'FOREX', aliases: ['qar', 'gel', 'qatar', 'riyal', 'ლარი', 'კატარული', 'qargel'] },
      { symbol: 'KWDGEL=X', displayName: 'KWD / GEL (Kuwaiti Dinar)', source: 'YAHOO', category: 'FOREX', aliases: ['kwd', 'gel', 'kuwait', 'dinar', 'ლარი', 'ქუვეითური', 'kwdgel'] },
      { symbol: 'ILSGEL=X', displayName: '10 ILS / GEL (Israeli Shekel)', source: 'YAHOO', category: 'FOREX', aliases: ['ils', 'gel', 'shekel', 'israel', 'ლარი', 'შეკელი', 'ისრაელი', 'ilsgel'] },
      { symbol: 'PLNGEL=X', displayName: '10 PLN / GEL (Polish Zloty)', source: 'YAHOO', category: 'FOREX', aliases: ['pln', 'gel', 'zloty', 'poland', 'ლარი', 'ზლოტი', 'პოლონური', 'plngel'] },
      { symbol: 'NOKGEL=X', displayName: '10 NOK / GEL (Norwegian Krone)', source: 'YAHOO', category: 'FOREX', aliases: ['nok', 'gel', 'norway', 'krone', 'ლარი', 'ნორვეგიული', 'nokgel'] },
      { symbol: 'SEKGEL=X', displayName: '10 SEK / GEL (Swedish Krona)', source: 'YAHOO', category: 'FOREX', aliases: ['sek', 'gel', 'sweden', 'krona', 'ლარი', 'შვედური', 'sekgel'] },
      { symbol: 'DKKGEL=X', displayName: '10 DKK / GEL (Danish Krone)', source: 'YAHOO', category: 'FOREX', aliases: ['dkk', 'gel', 'denmark', 'krone', 'ლარი', 'დანიური', 'dkkgel'] },
      { symbol: 'CZKGEL=X', displayName: '10 CZK / GEL (Czech Koruna)', source: 'YAHOO', category: 'FOREX', aliases: ['czk', 'gel', 'czech', 'koruna', 'ლარი', 'ჩეხური', 'czkgel'] },
      { symbol: 'HUFGEL=X', displayName: '100 HUF / GEL (Hungarian Forint)', source: 'YAHOO', category: 'FOREX', aliases: ['huf', 'gel', 'hungary', 'forint', 'ლარი', 'უნგრული', 'ფორინტი', 'hufgel'] },
      { symbol: 'RONGEL=X', displayName: '10 RON / GEL (Romanian Leu)', source: 'YAHOO', category: 'FOREX', aliases: ['ron', 'gel', 'romania', 'leu', 'ლარი', 'რუმინული', 'rongel'] },
      { symbol: 'ISKGEL=X', displayName: '100 ISK / GEL (Icelandic Krona)', source: 'YAHOO', category: 'FOREX', aliases: ['isk', 'gel', 'iceland', 'ლარი', 'ისლანდიური', 'iskgel'] },
      { symbol: 'RSDGEL=X', displayName: '100 RSD / GEL (Serbian Dinar)', source: 'YAHOO', category: 'FOREX', aliases: ['rsd', 'gel', 'serbia', 'dinar', 'ლარი', 'სერბიული', 'rsdgel'] },
      { symbol: 'MDLGEL=X', displayName: '10 MDL / GEL (Moldovan Leu)', source: 'YAHOO', category: 'FOREX', aliases: ['mdl', 'gel', 'moldova', 'ლარი', 'მოლდოვური', 'mdlgel'] },
      { symbol: 'BYNGEL=X', displayName: 'BYN / GEL (Belarusian Ruble)', source: 'YAHOO', category: 'FOREX', aliases: ['byn', 'gel', 'belarus', 'ლარი', 'ბელარუსული', 'byngel'] },
      { symbol: 'KZTGEL=X', displayName: '100 KZT / GEL (Kazakhstani Tenge)', source: 'YAHOO', category: 'FOREX', aliases: ['kzt', 'gel', 'tenge', 'kazakhstan', 'ლარი', 'ტენგე', 'ყაზახური', 'kztgel'] },
      { symbol: 'UZSGEL=X', displayName: '1000 UZS / GEL (Uzbekistani Som)', source: 'YAHOO', category: 'FOREX', aliases: ['uzs', 'gel', 'uzbekistan', 'ლარი', 'უზბეკური', 'uzsgel'] },
      { symbol: 'KGSGEL=X', displayName: '100 KGS / GEL (Kyrgyzstani Som)', source: 'YAHOO', category: 'FOREX', aliases: ['kgs', 'gel', 'kyrgyzstan', 'ლარი', 'ყირგიზული', 'kgsgel'] },
      { symbol: 'TJSGEL=X', displayName: '10 TJS / GEL (Tajikistani Somoni)', source: 'YAHOO', category: 'FOREX', aliases: ['tjs', 'gel', 'tajikistan', 'ლარი', 'ტაჯიკური', 'tjsgel'] },
      { symbol: 'TMTGEL=X', displayName: '10 TMT / GEL (Turkmenistani Manat)', source: 'YAHOO', category: 'FOREX', aliases: ['tmt', 'gel', 'turkmenistan', 'ლარი', 'თურქმენული', 'tmtgel'] },
      { symbol: 'INRGEL=X', displayName: '100 INR / GEL (Indian Rupee)', source: 'YAHOO', category: 'FOREX', aliases: ['inr', 'gel', 'india', 'rupee', 'ლარი', 'ინდური', 'რუპია', 'inrgel'] },
      { symbol: 'KRWGEL=X', displayName: '1000 KRW / GEL (South Korean Won)', source: 'YAHOO', category: 'FOREX', aliases: ['krw', 'gel', 'korea', 'won', 'ლარი', 'კორეული', 'ვონი', 'krwgel'] },
      { symbol: 'BRLGEL=X', displayName: 'BRL / GEL (Brazilian Real)', source: 'YAHOO', category: 'FOREX', aliases: ['brl', 'gel', 'brazil', 'real', 'ლარი', 'ბრაზილიური', 'brlgel'] },
      { symbol: 'ZARGEL=X', displayName: '10 ZAR / GEL (South African Rand)', source: 'YAHOO', category: 'FOREX', aliases: ['zar', 'gel', 'south africa', 'rand', 'ლარი', 'რანდი', 'zargel'] },
      { symbol: 'EGPGEL=X', displayName: '10 EGP / GEL (Egyptian Pound)', source: 'YAHOO', category: 'FOREX', aliases: ['egp', 'gel', 'egypt', 'ლარი', 'ეგვიპტური', 'egpgel'] },
      { symbol: 'IRRGEL=X', displayName: '10000 IRR / GEL (Iranian Rial)', source: 'YAHOO', category: 'FOREX', aliases: ['irr', 'gel', 'iran', 'rial', 'ლარი', 'ირანული', 'რიალი', 'irrgel'] },
      { symbol: 'EURUSD=X', displayName: 'EUR / USD', source: 'YAHOO', category: 'FOREX', aliases: ['eur', 'usd', 'euro', 'dollar', 'ევრო', 'დოლარი', 'eurusd'] },
      { symbol: 'GBPUSD=X', displayName: 'GBP / USD', source: 'YAHOO', category: 'FOREX', aliases: ['gbp', 'usd', 'pound', 'dollar', 'ფუნტი', 'დოლარი', 'gbpusd'] },
      { symbol: 'USDJPY=X', displayName: 'USD / JPY', source: 'YAHOO', category: 'FOREX', aliases: ['usd', 'jpy', 'yen', 'dollar', 'იენი', 'დოლარი', 'usdjpy'] }
    ];

    if (catFilter === 'ALL' || catFilter === 'FOREX') {
      FOREX_CATALOG.forEach(fx => {
        const match = !q ||
                      fx.symbol.toLowerCase().includes(q) ||
                      fx.displayName.toLowerCase().includes(q) ||
                      fx.aliases.some(a => a.toLowerCase().includes(q));
        if (match) {
          const existingIdx = matches.findIndex(m => (m.symbol || '').toUpperCase() === fx.symbol);
          if (existingIdx >= 0) {
            if (!matches[existingIdx].displayName && !matches[existingIdx].display_name) {
              matches[existingIdx].displayName = fx.displayName;
            }
          } else {
            const wlItem = (state.watchlist || []).find(w => (w.symbol || '').toUpperCase() === fx.symbol);
            matches.push({
              symbol: fx.symbol,
              displayName: fx.displayName,
              source: fx.source,
              category: fx.category,
              price: wlItem ? wlItem.price : null,
              changePct: wlItem ? (wlItem.changePct ?? wlItem.change24h) : null
            });
          }
        }
      });
    }

    // Curated & live Prediction Markets catalog from OmniPredictionMeta
    if (catFilter === 'ALL' || catFilter === 'PREDICTIONS') {
      const predMetaMap = window.OmniPredictionMeta || {};
      const predItems = Object.values(predMetaMap);
      if (predItems.length === 0 && !state._predSearchFetchInFlight) {
        state._predSearchFetchInFlight = true;
        apiFetch('/api/predictions?action=list&limit=60')
          .then(r => r.ok ? r.json() : null)
          .then(d => {
            if (d && Array.isArray(d.markets)) {
              window.OmniPredictionMeta = window.OmniPredictionMeta || {};
              d.markets.forEach(m => { if (m && m.symbol) window.OmniPredictionMeta[m.symbol.toUpperCase()] = m; });
              if (document.getElementById('dialog-symbol-search')?.open) {
                renderSearchResults(document.getElementById('input-search-symbol')?.value || '', catFilter);
              }
            }
          })
          .catch(() => {})
          .finally(() => { state._predSearchFetchInFlight = false; });
      }
      predItems.forEach(pm => {
        if (!pm || !pm.symbol) return;
        const match = !q ||
          pm.symbol.toLowerCase().includes(q) ||
          (pm.question || '').toLowerCase().includes(q) ||
          (pm.category || '').toLowerCase().includes(q) ||
          (pm.provider || '').toLowerCase().includes(q);
        if (match && !matches.some(m => (m.symbol || '').toUpperCase() === pm.symbol.toUpperCase())) {
          matches.push({
            symbol: pm.symbol,
            displayName: pm.question || pm.symbol,
            source: pm.provider || 'POLYMARKET',
            category: 'PREDICTIONS',
            price: pm.yesPct,
            changePct: pm.change24hPct
          });
        }
      });
    }

    // 3. Fallback direct match if user typed a specific symbol not yet in results
    if (q) {
      const upperQ = isPredictionSymbol(q) ? normalizePredictionSymbol(q) : q.toUpperCase();
      const isPred = isPredictionSymbol(upperQ);
      const guessedCrypto = !isPred && isCryptoSymbol(upperQ);
      const isCommodity = COMMODITY_CATALOG.some(c => c.symbol === upperQ);
      const isStock = STOCK_CATALOG.some(c => c.symbol === upperQ);
      const isForex = FOREX_CATALOG.some(f => f.symbol === upperQ) || upperQ.endsWith('=X');
      const guessedCat = isPred ? 'PREDICTIONS' : (isCommodity ? 'COMMODITIES' : (isForex ? 'FOREX' : (isStock ? 'STOCKS' : (guessedCrypto ? 'CRYPTO' : 'STOCKS'))));
      const guessedSrc = isPred ? (upperQ.startsWith('KALSHI:') ? 'KALSHI' : 'POLYMARKET') : (guessedCrypto ? 'BINANCE' : 'YAHOO');
      if ((catFilter === 'ALL' || catFilter === guessedCat) && !matches.some(m => m.symbol.toUpperCase() === upperQ)) {
        matches.unshift({
          symbol: upperQ,
          displayName: isPred ? 'Direct Prediction Lookup' : 'Direct Lookup',
          source: guessedSrc,
          category: guessedCat,
          price: null
        });
      }
    }

    if (matches.length === 0) {
      list.innerHTML = '<div style="padding: 1.5rem; text-align: center; color: var(--text-muted);">No matching symbols found.</div>';
      return;
    }

    matches.forEach(item => {
      const isPinnedInWatchlist = state.watchlist.some(w => w.symbol.toUpperCase() === item.symbol.toUpperCase());
      const div = document.createElement('div');
      div.className = 'sr-item';

      const chg = item.changePct ?? item.change24h ?? item.change_24h;
      const chgStr = chg !== null && chg !== undefined && !isNaN(chg) ? `${chg >= 0 ? '+' : ''}${Number(chg).toFixed(2)}%` : '';
      const chgCls = chg > 0 ? 'bull' : (chg < 0 ? 'bear' : '');

      div.innerHTML = `
        <div style="display: flex; align-items: center; gap: 6px;">
          <button class="sr-star-btn ${isPinnedInWatchlist ? 'pinned' : ''}" title="${isPinnedInWatchlist ? 'Remove from Watchlist' : 'Add to Watchlist'}">${isPinnedInWatchlist ? '★' : '☆'}</button>
          <div>
            <span style="font-weight: 700; color: var(--text-main);">${escapeHtml(item.symbol)}</span>
            <span style="font-size: 0.72rem; color: var(--text-muted); margin-left: 0.5rem;">${escapeHtml(item.display_name || item.displayName || '')}</span>
          </div>
        </div>
        <div style="display: flex; align-items: center; gap: 8px;">
          ${item.price ? `<span style="font-family: var(--font-mono); font-size: 0.78rem; color: var(--text-main);">${formatWatchlistPrice(item.price, item.symbol)}</span>` : ''}
          ${chgStr ? `<span class="wl-chg ${chgCls}" style="font-size: 0.72rem;">${chgStr}</span>` : ''}
          <div style="font-size: 0.7rem; background: var(--color-accent-soft); color: var(--color-accent); padding: 2px 6px; border-radius: 4px;">
            ${escapeHtml(item.source || 'BINANCE')}
          </div>
        </div>
      `;

      // Click star to add/remove from watchlist
      const starBtn = div.querySelector('.sr-star-btn');
      starBtn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const curPinned = state.watchlist.some(w => w.symbol.toUpperCase() === item.symbol.toUpperCase());
        if (curPinned) {
          try {
            await apiFetch(`/api/watchlist?symbol=${encodeURIComponent(item.symbol)}`, { method: 'DELETE' });
            state.watchlist = state.watchlist.filter(w => w.symbol.toUpperCase() !== item.symbol.toUpperCase());
            const delSet = new Set(safeGetJSON('ocs.watchlist_deleted', []).map(s => String(s || '').toUpperCase()));
            delSet.add(item.symbol.toUpperCase());
            safeSetJSON('ocs.watchlist_deleted', Array.from(delSet));
            safeSetJSON('ocs.watchlist', state.watchlist);
            starBtn.classList.remove('pinned');
            starBtn.textContent = '☆';
            renderWatchlist();
            showToast(`Removed ${item.symbol} from Watchlist`, 'info');
          } catch (_) {}
        } else {
          try {
            await apiFetch('/api/watchlist', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                symbol: item.symbol,
                category: item.category || 'CRYPTO',
                source: item.source || 'BINANCE',
                display_name: item.displayName || item.symbol
              })
            });
            state.watchlist.push({
              symbol: item.symbol,
              category: item.category || 'CRYPTO',
              source: item.source || 'BINANCE',
              display_name: item.displayName || item.symbol,
              price: item.price || 0,
              change_24h: item.change24h || 0
            });
            const delList = safeGetJSON('ocs.watchlist_deleted', []).filter(s => String(s || '').toUpperCase() !== item.symbol.toUpperCase());
            safeSetJSON('ocs.watchlist_deleted', delList);
            safeSetJSON('ocs.watchlist', state.watchlist);
            starBtn.classList.add('pinned');
            starBtn.textContent = '★';
            renderWatchlist();
            showToast(`Added ${item.symbol} to Watchlist`, 'success');
          } catch (_) {}
        }
      });

      div.addEventListener('click', async () => {
        if (state.symbolSearchMode === 'compare') {
          state.symbolSearchMode = null;
          document.getElementById('dialog-symbol-search')?.close();
          const activePane = state.panes[state.activeSlotIndex];
          if (!activePane) return;
          const compareSym = String(item.symbol || '').trim().toUpperCase();
          try {
            const resp = await apiFetch(`/api/klines?symbol=${encodeURIComponent(compareSym)}&interval=${encodeURIComponent(activePane.options.interval)}&limit=1000`);
            if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
            const data = await resp.json();
            if (data.candles && data.candles.length > 0) {
              const palette = ['#f59e0b', '#a855f7', '#06b6d4', '#ec4899'];
              const existingCount = Array.isArray(activePane.compareSeries) ? activePane.compareSeries.length : 0;
              const color = palette[existingCount % palette.length];
              activePane.addCompareSeries(compareSym, data.candles, { color, lineWidth: 1.8 });
              window.OmniProFeatures?.updateCompareBadge?.();
              showToast(`შედარებითი გრაფიკი დაემატა: ${compareSym} (Shift+Click ⚖ გასასუფთავებლად)`, 'success');
            } else {
              showToast(`მონაცემები ვერ მოიძებნა: ${compareSym}`, 'error');
            }
          } catch (e) {
            showToast(`შედარების შეცდომა: ${e.message}`, 'error');
          }
          return;
        }
        switchSymbol(item.symbol);
        document.getElementById('dialog-symbol-search').close();
      });

      list.appendChild(div);
    });
  }

  // --- Type-on-Chart & Mobile Gesture Utilities ---
  function setupTypeOnChart() {
    window.addEventListener('keydown', (e) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)) return;
      const openDialog = document.querySelector('dialog[open]');
      if (openDialog && openDialog.id !== 'dialog-symbol-search') return;

      if (e.key && e.key.length === 1 && /[a-zA-Z0-9]/.test(e.key)) {
        const modal = document.getElementById('dialog-symbol-search');
        const input = document.getElementById('input-search-symbol');
        if (modal && input) {
          if (!modal.open) {
            modal.showModal();
            input.value = e.key.toUpperCase();
            renderSearchResults(input.value);
            setTimeout(() => {
              input.focus();
              input.setSelectionRange(1, 1);
            }, 20);
            e.preventDefault();
          }
        }
      }
    });
  }

  function closeAllMobileSheets() {
    const sidebar = document.getElementById('studio-sidebar');
    const drawingToolbar = document.getElementById('drawing-toolbar');
    const bottomDock = document.getElementById('bottom-dock');
    const backdrop = document.getElementById('mobile-sheet-backdrop');

    if (sidebar) sidebar.classList.remove('mobile-open');
    if (drawingToolbar) drawingToolbar.classList.remove('mobile-open');
    if (bottomDock) {
      bottomDock.classList.remove('mobile-open');
      bottomDock.classList.add('collapsed');
    }
    if (backdrop) backdrop.classList.remove('active');
    document.querySelectorAll('.mb-nav-item').forEach(item => {
      item.classList.toggle('active', item.dataset.nav === 'chart');
    });
  }

  function setupMobileSwipeToDismiss() {
    function attachVerticalSwipeDismiss(el) {
      if (!el) return;
      let startX = 0;
      let startY = 0;
      el.addEventListener('touchstart', (e) => {
        const t = e.touches && e.touches[0];
        if (t) {
          startX = t.clientX;
          startY = t.clientY;
        }
      }, { passive: true });
      el.addEventListener('touchend', (e) => {
        if (window.innerWidth > 900) return;
        const t = e.changedTouches && e.changedTouches[0];
        if (!t) return;
        const dx = t.clientX - startX;
        const dy = t.clientY - startY;
        if (dy > 55 && dy > Math.abs(dx) * 1.4) {
          closeAllMobileSheets();
        }
      }, { passive: true });
    }

    // Swipe down on Bottom Dock header/grabber or Sidebar grabber/tabs cleanly closes open mobile sheet
    attachVerticalSwipeDismiss(document.querySelector('.dock-header'));
    attachVerticalSwipeDismiss(document.querySelector('.bottom-dock .sheet-grabber'));
    attachVerticalSwipeDismiss(document.querySelector('.studio-sidebar .sheet-grabber'));
    attachVerticalSwipeDismiss(document.querySelector('.studio-sidebar .sidebar-tabs'));
  }

  function openCreateAlertDialog(symbol, price) {
    const dialog = document.getElementById('dialog-alert');
    if (!dialog) return;
    const symInput = document.getElementById('alert-symbol');
    const priceInput = document.getElementById('alert-price');
    const condSelect = document.getElementById('alert-condition');
    const targetSym = String(symbol || state.panes[state.activeSlotIndex]?.options?.symbol || 'BTCUSDT').trim();
    const targetUp = targetSym.toUpperCase();
    if (symInput) symInput.value = targetSym;

    const matchingPane = state.panes.find(p => p && p.options && String(p.options.symbol || '').toUpperCase() === targetUp && p.candles?.length);
    let curPrice = matchingPane ? matchingPane.candles[matchingPane.candles.length - 1].close : 0;
    if (!curPrice && _lastSymbolPrices.has(targetUp)) curPrice = _lastSymbolPrices.get(targetUp);
    if (!curPrice && Array.isArray(state.watchlist)) {
      const wItem = state.watchlist.find(w => String(w.symbol || '').toUpperCase() === targetUp);
      if (wItem && Number(wItem.price) > 0) curPrice = Number(wItem.price);
    }

    const targetP = (price !== undefined && price !== null && Number.isFinite(Number(price))) ? Number(price) : curPrice;
    if (condSelect) {
      if (curPrice > 0 && targetP > curPrice) {
        condSelect.value = 'CROSS_ABOVE';
      } else if (curPrice > 0 && targetP < curPrice) {
        condSelect.value = 'CROSS_BELOW';
      } else {
        condSelect.value = 'PRICE_CROSS';
      }
      condSelect.dispatchEvent(new Event('change'));
    }
    if (priceInput) priceInput.value = targetP > 0 ? formatAssetPrice(targetP) : '';
    dialog.showModal();
  }

  function openQuickOrderDialog(symbol, side, price) {
    const symInput = document.getElementById('order-symbol');
    const typeSelect = document.getElementById('order-type');
    const entryInput = document.getElementById('order-entry-price');
    const sideBuy = document.getElementById('btn-side-buy') || document.querySelector('.btn-side[data-side="BUY"]');
    const sideSell = document.getElementById('btn-side-sell') || document.querySelector('.btn-side[data-side="SELL"]');
    const targetSym = String(symbol || 'BTCUSDT').trim();
    const targetUp = targetSym.toUpperCase();
    if (symInput) symInput.value = targetSym;
    const pNum = price !== undefined && price !== null ? Number(price) : NaN;
    if (entryInput) entryInput.value = Number.isFinite(pNum) && pNum > 0 ? formatAssetPrice(pNum) : '';
    if (typeSelect) {
      const mPane = state.panes.find(p => p && p.options && String(p.options.symbol || '').toUpperCase() === targetUp && p.candles?.length);
      const curPx = mPane ? mPane.candles[mPane.candles.length - 1].close : (_lastSymbolPrices.get(targetUp) || 0);
      if (Number.isFinite(pNum) && pNum > 0 && curPx > 0 && Math.abs(pNum - curPx) / curPx > 0.0005) {
        typeSelect.value = 'LIMIT';
      }
    }
    if (side === 'BUY' && sideBuy) sideBuy.click();
    else if (side === 'SELL' && sideSell) sideSell.click();
    const paperTab = document.querySelector('.dock-tab-btn[data-dock="paper-trading"]');
    if (paperTab) paperTab.click();
  }

  let _guideModalBound = false;
  let _guideState = { selectedId: 'ind-buffett-value', cat: 'all', query: '' };

  function openIndicatorGuideModal(targetKeyOrInd) {
    const dialog = document.getElementById('dialog-indicator-guide');
    const guidesMod = (typeof window !== 'undefined' && window.OmniIndicatorGuides) || null;
    if (!dialog || !guidesMod) return;

    const resolved = guidesMod.resolveGuide(targetKeyOrInd);
    _guideState.selectedId = resolved ? resolved.id : 'ind-buffett-value';

    const listEl = document.getElementById('ind-guide-list');
    const contentEl = document.getElementById('ind-guide-content');
    const searchEl = document.getElementById('ind-guide-search');
    const catChipsEl = document.getElementById('ind-guide-cat-chips');

    function isGuideActiveOnChart(guide) {
      const pane = state.panes[state.activeSlotIndex];
      if (!pane || !guide) return { active: false, ind: null };
      if (guide.id === 'ind-vpvr') return { active: !!pane.options?.showVpvr, special: 'vpvr' };
      if (guide.id === 'ind-ob-walls') return { active: !!pane.options?.showOrderbookWalls, special: 'obWalls' };
      if (guide.id === 'ind-volume') return { active: pane.options?.showVolume !== false, special: 'volume' };
      const cb = document.getElementById(guide.id);
      const found = (pane.indicators || []).find(i => i && i.enabled !== false && (
        i.mappingId === guide.id ||
        i.id === guide.id ||
        (i.type && i.type.toUpperCase() === String(guide.type || '').toUpperCase() && !['EMA', 'SMA'].includes(i.type.toUpperCase())) ||
        (i.type === 'EMA' && `ind-ema-${i.params?.length}` === guide.id) ||
        (i.type === 'SMA' && `ind-sma-${i.params?.length}` === guide.id)
      ));
      return { active: !!(found || (cb && cb.checked)), ind: found || null };
    }

    function renderGuideContent(guide) {
      if (!contentEl || !guide) return;
      const pane = state.panes[state.activeSlotIndex];
      const actStatus = isGuideActiveOnChart(guide);
      const hasBacktest = !!(typeof StrategyTesterEngine !== 'undefined' &&
        StrategyTesterEngine.INDICATOR_STRATEGY_REGISTRY?.some(s => s.id === guide.id));
      const catLabel = guidesMod.CATEGORY_LABELS[guide.category] || guide.badge || '';
      const diagramHtml = guidesMod.renderDiagramSvg ? guidesMod.renderDiagramSvg(guide.diagramKind) : '';

      const anatomyRows = (guide.visualAnatomy || []).map(a => `
        <div class="ind-guide-anatomy-row">
          <span class="ind-guide-color-swatch" style="background:${escapeHtml(a.color.split('/')[0].trim())};"></span>
          <div><strong>${escapeHtml(a.label)}:</strong> ${escapeHtml(a.meaning)}</div>
        </div>
      `).join('');

      const paramsRows = (guide.paramsGuide || []).map(pr => `
        <div style="font-size:0.73rem;line-height:1.45;">
          <strong style="color:var(--text-main);">• ${escapeHtml(pr.name)}:</strong>
          <span style="color:var(--text-muted);">${escapeHtml(pr.desc)}</span>
        </div>
      `).join('');

      contentEl.innerHTML = `
        <div class="ind-guide-hero">
          <div>
            <h4 class="ind-guide-hero-title">${escapeHtml(guide.title)}</h4>
            <div class="ind-guide-badges">
              <span class="ind-guide-pill">${escapeHtml(catLabel)}</span>
              <span class="ind-guide-pill">⏱️ ${escapeHtml(guide.bestTimeframes)}</span>
              <span class="ind-guide-pill">🎯 ${escapeHtml(guide.style)}</span>
              <span class="ind-guide-pill ${actStatus.active ? 'is-active-pill' : ''}">${actStatus.active ? '✓ ჩართულია ჩარტზე' : 'გამორთულია'}</span>
            </div>
          </div>
          <div class="ind-guide-actions">
            ${guide.id !== 'ind-custom-script' ? `<button type="button" class="btn btn-sm ${actStatus.active ? 'btn-secondary' : 'btn-primary'}" id="btn-guide-toggle-chart">${actStatus.active ? '✕ გამორთვა' : '⚡ ჩართვა ჩარტზე'}</button>` : ''}
            ${actStatus.ind ? `<button type="button" class="btn btn-sm btn-secondary" id="btn-guide-open-settings">⚙️ პარამეტრები</button>` : ''}
            ${hasBacktest ? `<button type="button" class="btn btn-sm btn-secondary" id="btn-guide-run-bt">🧪 ბექთესტი</button>` : ''}
            <button type="button" class="btn btn-sm btn-secondary" id="btn-guide-ask-ai">🤖 AI ახსნა</button>
          </div>
        </div>

        <p class="ind-guide-summary-lead">${escapeHtml(guide.summary)}</p>

        <div class="ind-guide-top-grid">
          <div class="ind-guide-card">
            <h4>🧠 რა არის და როგორ მუშაობს?</h4>
            <p>${escapeHtml(guide.concept)}</p>
            <div style="margin-top:0.55rem;padding-top:0.45rem;border-top:1px solid var(--border-color);font-size:0.71rem;color:var(--text-muted);">
              <strong>საუკეთესო კომბინაცია:</strong> ${escapeHtml(guide.bestCombo)}
            </div>
          </div>
          <div class="ind-guide-diagram-box">
            ${diagramHtml}
          </div>
        </div>

        ${anatomyRows ? `
          <div class="ind-guide-card">
            <h4>🎨 რას ვხედავთ გრაფიკზე? (Visual Anatomy)</h4>
            <div class="ind-guide-anatomy-list">${anatomyRows}</div>
          </div>
        ` : ''}

        <div class="ind-guide-signal-grid">
          <div class="ind-guide-signal-box bull">
            <span class="ind-guide-signal-title" style="color:#10b981;">🟢 ყიდვა / Bullish</span>
            ${escapeHtml(guide.bullish)}
          </div>
          <div class="ind-guide-signal-box bear">
            <span class="ind-guide-signal-title" style="color:#ef4444;">🔴 გაყიდვა / Bearish</span>
            ${escapeHtml(guide.bearish)}
          </div>
          <div class="ind-guide-signal-box warn">
            <span class="ind-guide-signal-title" style="color:#f59e0b;">⚠️ ყურადღება / Anti-Trap</span>
            ${escapeHtml(guide.warning)}
          </div>
        </div>

        <details class="ind-guide-details">
          <summary>📐 ფორმულა და პარამეტრების მნიშვნელობა</summary>
          <div style="margin-top:0.45rem;display:flex;flex-direction:column;gap:0.35rem;">
            ${guide.formula ? `<code class="ind-guide-formula-code">${escapeHtml(guide.formula)}</code>` : ''}
            ${paramsRows || '<div style="font-size:0.72rem;color:var(--text-muted);">ეს ინდიკატორი იყენებს სტანდარტულ ავტომატურ პარამეტრებს.</div>'}
          </div>
        </details>
      `;

      const toggleBtn = contentEl.querySelector('#btn-guide-toggle-chart');
      if (toggleBtn) {
        toggleBtn.addEventListener('click', () => {
          const cb = document.getElementById(guide.id);
          if (cb) {
            cb.checked = !cb.checked;
            cb.dispatchEvent(new Event('change', { bubbles: true }));
            renderGuideList();
            renderGuideContent(guide);
          }
        });
      }

      const setBtn = contentEl.querySelector('#btn-guide-open-settings');
      if (setBtn && actStatus.ind && pane) {
        setBtn.addEventListener('click', () => {
          dialog.close();
          openIndicatorSettingsDialog(actStatus.ind, pane);
        });
      }

      const btBtn = contentEl.querySelector('#btn-guide-run-bt');
      if (btBtn) {
        btBtn.addEventListener('click', () => {
          dialog.close();
          const stTab = document.querySelector('.dock-tab-btn[data-dock="strategy-tester"]');
          if (stTab) stTab.click();
          const sel = document.getElementById('select-backtest-strategy');
          if (sel) {
            sel.value = guide.id;
            sel.dispatchEvent(new Event('change', { bubbles: true }));
          }
          setTimeout(() => {
            document.getElementById('btn-run-backtest')?.click();
          }, 80);
        });
      }

      const aiBtn = contentEl.querySelector('#btn-guide-ask-ai');
      if (aiBtn) {
        aiBtn.addEventListener('click', () => {
          dialog.close();
          const curStatus = isGuideActiveOnChart(guide);
          if (!curStatus.active && guide.id !== 'ind-custom-script') {
            const cb = document.getElementById(guide.id);
            if (cb) {
              cb.checked = true;
              cb.dispatchEvent(new Event('change', { bubbles: true }));
            }
          }
          if (window.OmniVeniceAI && typeof window.OmniVeniceAI.runAnalysis === 'function') {
            if (typeof window.OmniVeniceAI.openTab === 'function') window.OmniVeniceAI.openTab();
            const sym = pane?.options?.symbol || 'აქტიური სიმბოლო';
            const promptTxt = `ახსენი დეტალურად და პრაქტიკულად, რას აჩვენებს ახლა ინდიკატორი "${guide.title}" სიმბოლოზე ${sym} მიმდინარე ჩარტის მონაცემებით: არის თუ არა ყიდვის/გაყიდვის/ლოდინის სიგნალი, რა დონეებს უნდა დავაკვირდეთ და როგორ შეესაბამება ფასსა და სხვა ინდიკატორებს.`;
            window.OmniVeniceAI.runAnalysis(promptTxt);
          } else {
            showToast('AI Studio ამჟამად მიუწვდომელია', 'warn');
          }
        });
      }
    }

    function renderGuideList() {
      if (!listEl) return;
      const all = guidesMod.getCatalogGuides();
      const q = (_guideState.query || '').toLowerCase().trim();
      const cat = _guideState.cat || 'all';
      const filtered = all.filter(item => {
        if (cat !== 'all' && item.category !== cat) return false;
        if (!q) return true;
        const hay = `${item.title} ${item.type} ${item.badge} ${item.summary}`.toLowerCase();
        return hay.includes(q);
      });

      if (filtered.length === 0) {
        listEl.innerHTML = '<div style="padding:1rem;text-align:center;font-size:0.74rem;color:var(--text-muted);">ინდიკატორი ვერ მოიძებნა</div>';
        return;
      }

      listEl.innerHTML = filtered.map(item => {
        const isSel = item.id === _guideState.selectedId;
        const isAct = isGuideActiveOnChart(item).active;
        return `
          <button type="button" class="ind-guide-list-item ${isSel ? 'active' : ''}" data-guide-id="${escapeHtml(item.id)}">
            <span class="ind-guide-item-title">${escapeHtml(item.title)}</span>
            <span class="ind-guide-item-sub">
              <span>${escapeHtml(item.badge || '')}</span>
              ${isAct ? '<span style="color:#10b981;font-weight:700;">● ON</span>' : ''}
            </span>
          </button>
        `;
      }).join('');

      const activeRow = listEl.querySelector('.ind-guide-list-item.active');
      if (activeRow && typeof activeRow.scrollIntoView === 'function') {
        activeRow.scrollIntoView({ block: 'nearest' });
      }
    }

    if (!_guideModalBound) {
      _guideModalBound = true;
      if (searchEl) {
        searchEl.addEventListener('input', () => {
          _guideState.query = searchEl.value || '';
          renderGuideList();
        });
      }
      if (catChipsEl) {
        catChipsEl.addEventListener('click', (e) => {
          const btn = e.target.closest('[data-guide-cat]');
          if (!btn) return;
          catChipsEl.querySelectorAll('[data-guide-cat]').forEach(c => c.classList.remove('active'));
          btn.classList.add('active');
          _guideState.cat = btn.dataset.guideCat || 'all';
          renderGuideList();
        });
      }
      if (listEl) {
        listEl.addEventListener('click', (e) => {
          const row = e.target.closest('[data-guide-id]');
          if (!row) return;
          _guideState.selectedId = row.dataset.guideId;
          const gItem = guidesMod.resolveGuide(_guideState.selectedId);
          renderGuideList();
          renderGuideContent(gItem);
        });
      }
      // Fallback for light-dismiss where <dialog closedby="any"> is unsupported
      if (typeof HTMLDialogElement !== 'undefined' && !('closedBy' in HTMLDialogElement.prototype)) {
        const isOutsideDialog = (ev) => {
          const r = dialog.getBoundingClientRect();
          return ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom;
        };
        let pressedOutside = false;
        dialog.addEventListener('pointerdown', (ev) => { pressedOutside = isOutsideDialog(ev); });
        dialog.addEventListener('pointerup', (ev) => { if (pressedOutside && isOutsideDialog(ev)) dialog.close(); });
      }
    }

    // Reset filter if current resolved guide wouldn't be visible under old filter
    if (resolved && _guideState.cat !== 'all' && resolved.category !== _guideState.cat) {
      _guideState.cat = 'all';
      if (catChipsEl) {
        catChipsEl.querySelectorAll('[data-guide-cat]').forEach(c => {
          c.classList.toggle('active', c.dataset.guideCat === 'all');
        });
      }
    }
    if (searchEl && _guideState.query && resolved && !`${resolved.title} ${resolved.type}`.toLowerCase().includes(_guideState.query.toLowerCase())) {
      _guideState.query = '';
      searchEl.value = '';
    }

    renderGuideList();
    renderGuideContent(resolved);
    if (!dialog.open) dialog.showModal();
  }

  function openIndicatorSettingsDialog(ind, targetPane) {
    let dialog = document.getElementById('dialog-ind-settings');
    if (!dialog) {
      dialog = document.createElement('dialog');
      dialog.className = 'native-modal';
      dialog.id = 'dialog-ind-settings';
      dialog.addEventListener('click', (e) => {
        if (e.target === dialog) dialog.close();
      });
      document.body.appendChild(dialog);
    }

    if (!ind.params) ind.params = {};
    const p = ind.params;
    const type = (ind.type || '').toUpperCase();
    const indName = (ind.name || ind.type || 'Indicator').toUpperCase();

    let fieldsHtml = '';

    if (type === 'GAUSSIAN') {
      fieldsHtml += `
        <div class="field">
          <label>Period (Length)</label>
          <input type="number" id="ind-set-period" class="form-input" min="1" max="500" value="${p.period || 144}">
        </div>
        <div class="field">
          <label>Poles (Filter Order)</label>
          <select id="ind-set-poles" class="form-select">
            <option value="1" ${p.poles === 1 ? 'selected' : ''}>1 Pole</option>
            <option value="2" ${p.poles === 2 ? 'selected' : ''}>2 Poles</option>
            <option value="3" ${p.poles === 3 ? 'selected' : ''}>3 Poles</option>
            <option value="4" ${(p.poles || 4) === 4 ? 'selected' : ''}>4 Poles (Standard)</option>
          </select>
        </div>
        <div class="field">
          <label>True Range Multiplier</label>
          <input type="number" id="ind-set-mult" class="form-input" step="0.1" min="0.1" max="10" value="${p.mult || 1.414}">
        </div>
      `;
    } else if (type === 'MACD') {
      fieldsHtml += `
        <div class="field">
          <label>Fast Period</label>
          <input type="number" id="ind-set-fast" class="form-input" min="1" max="100" value="${p.fast || 12}">
        </div>
        <div class="field">
          <label>Slow Period</label>
          <input type="number" id="ind-set-slow" class="form-input" min="1" max="200" value="${p.slow || 26}">
        </div>
        <div class="field">
          <label>Signal Period</label>
          <input type="number" id="ind-set-signal" class="form-input" min="1" max="100" value="${p.signal || 9}">
        </div>
      `;
    } else if (type === 'STOCH_RSI') {
      fieldsHtml += `
        <div class="field">
          <label>RSI Length</label>
          <input type="number" id="ind-set-rsi-len" class="form-input" min="1" max="100" value="${p.rsiPeriod || 14}">
        </div>
        <div class="field">
          <label>Stochastic Length</label>
          <input type="number" id="ind-set-stoch-len" class="form-input" min="1" max="100" value="${p.stochPeriod || 14}">
        </div>
        <div class="field">
          <label>%K Smoothing</label>
          <input type="number" id="ind-set-k-smooth" class="form-input" min="1" max="50" value="${p.kSmooth || 3}">
        </div>
        <div class="field">
          <label>%D Smoothing</label>
          <input type="number" id="ind-set-d-smooth" class="form-input" min="1" max="50" value="${p.dSmooth || 3}">
        </div>
      `;
    } else if (type === 'ADAPT_EFV') {
      fieldsHtml += `
        <div class="field">
          <label>Calculation Length (Period)</label>
          <input type="number" id="ind-set-efv-len" class="form-input" min="1" max="200" value="${p.length || 21}">
        </div>
        <div class="field">
          <label>Short Trend EMA</label>
          <input type="number" id="ind-set-efv-short" class="form-input" min="1" max="100" value="${p.shortLength || 9}">
        </div>
        <div class="field">
          <label>Long Trend EMA</label>
          <input type="number" id="ind-set-efv-long" class="form-input" min="1" max="300" value="${p.longLength || 50}">
        </div>
        <div class="field">
          <label>Energy Type</label>
          <select id="ind-set-efv-energy" class="form-select">
            <option value="RSI" ${(p.energyType || 'RSI') === 'RSI' ? 'selected' : ''}>RSI</option>
            <option value="MFI" ${p.energyType === 'MFI' ? 'selected' : ''}>MFI (Money Flow)</option>
          </select>
        </div>
        <div class="field">
          <label>Vibration Type</label>
          <select id="ind-set-efv-vib" class="form-select">
            <option value="Stochastic" ${(p.vibType || 'Stochastic') === 'Stochastic' ? 'selected' : ''}>Stochastic</option>
            <option value="CCI" ${p.vibType === 'CCI' ? 'selected' : ''}>CCI</option>
          </select>
        </div>
      `;
    } else if (type === 'FRACTAL_HARMONIC') {
      fieldsHtml += `
        <div class="field">
          <label>Fast EMA Period</label>
          <input type="number" id="ind-set-fh-fast" class="form-input" min="1" max="100" value="${p.fastLength || 5}">
        </div>
        <div class="field">
          <label>Slow EMA Period</label>
          <input type="number" id="ind-set-fh-slow" class="form-input" min="1" max="200" value="${p.slowLength || 20}">
        </div>
        <div class="field">
          <label>Signal Period</label>
          <input type="number" id="ind-set-fh-sig" class="form-input" min="1" max="100" value="${p.signalLength || 9}">
        </div>
        <div class="field">
          <label>RSI Length</label>
          <input type="number" id="ind-set-fh-rsi" class="form-input" min="1" max="100" value="${p.rsiLength || 14}">
        </div>
        <div class="field">
          <label>CCI Length</label>
          <input type="number" id="ind-set-fh-cci" class="form-input" min="1" max="100" value="${p.cciLength || 20}">
        </div>
      `;
    } else if (type === 'BOILING_POINT') {
      fieldsHtml += `
        <div class="field">
          <label>Min Accumulation Days</label>
          <input type="number" id="ind-set-bp-acc" class="form-input" min="10" max="1000" value="${p.minAccumulationDays || 240}">
        </div>
        <div class="field">
          <label>BTC Dominance (%)</label>
          <input type="number" id="ind-set-bp-dom" class="form-input" step="0.5" min="1" max="100" value="${p.btcDominance || 55.0}">
        </div>
      `;
    } else if (type === 'BTC_CONFLUENCE') {
      fieldsHtml += `
        <div class="field">
          <label>RSI Length</label>
          <input type="number" id="ind-set-conf-rsi" class="form-input" min="1" max="100" value="${p.rsiLength || 14}">
        </div>
        <div class="field">
          <label>Stochastic Length</label>
          <input type="number" id="ind-set-conf-stoch" class="form-input" min="1" max="100" value="${p.stochLength || 14}">
        </div>
        <div class="field">
          <label>Overbought Level (OB)</label>
          <input type="number" id="ind-set-conf-ob" class="form-input" min="50" max="95" value="${p.obLevel || 75}">
        </div>
        <div class="field">
          <label>Oversold Level (OS)</label>
          <input type="number" id="ind-set-conf-os" class="form-input" min="5" max="50" value="${p.osLevel || 25}">
        </div>
      `;
    } else if (type === 'BTC_CONFLUENCE_PI') {
      fieldsHtml += `
        <div class="field">
          <label>Overbought Level (OB)</label>
          <input type="number" id="ind-set-pi-ob" class="form-input" min="50" max="95" value="${p.obLevel || 80}">
        </div>
        <div class="field">
          <label>Oversold Level (OS)</label>
          <input type="number" id="ind-set-pi-os" class="form-input" min="5" max="50" value="${p.osLevel || 20}">
        </div>
        <div class="field" style="display: flex; align-items: center; gap: 8px;">
          <input type="checkbox" id="ind-set-pi-weekly" ${p.useWeeklyData !== false ? 'checked' : ''}>
          <label for="ind-set-pi-weekly" style="margin:0;">Weekly Timeframe Scaling</label>
        </div>
      `;
    } else if (type === 'GLOBAL_LIQUIDITY') {
      fieldsHtml += `
        <div class="field">
          <label>SMA Period</label>
          <input type="number" id="ind-set-liq-sma" class="form-input" min="1" max="100" value="${p.smaLength || 14}">
        </div>
        <div class="field">
          <label>ROC Period</label>
          <input type="number" id="ind-set-liq-roc" class="form-input" min="1" max="100" value="${p.rocLength || 14}">
        </div>
      `;
    } else if (type === 'GLOBAL_M2') {
      fieldsHtml += `
        <div class="field">
          <label>M2 SMA Period</label>
          <input type="number" id="ind-set-m2-sma" class="form-input" min="1" max="100" value="${p.smaLength || 10}">
        </div>
      `;
    } else if (type === 'UVOV') {
      fieldsHtml += `
        <div class="field">
          <label>SMA Length</label>
          <input type="number" id="ind-set-uvov-len" class="form-input" min="1" max="500" value="${p.length || 20}">
        </div>
        <div class="field">
          <label>Overbought Threshold</label>
          <input type="number" id="ind-set-uvov-ob" class="form-input" min="50" max="95" value="${p.overBought || 70}">
        </div>
        <div class="field">
          <label>Oversold Threshold</label>
          <input type="number" id="ind-set-uvov-os" class="form-input" min="5" max="50" value="${p.overSold || 30}">
        </div>
      `;
    } else if (type === 'HALVING_PROFIT') {
      fieldsHtml += `
        <div class="field">
          <label>Profit Start (Weeks post-halving)</label>
          <input type="number" id="ind-set-halv-start" class="form-input" min="1" max="150" value="${p.profitStartWeeks || 40}">
        </div>
        <div class="field">
          <label>Profit End (Weeks post-halving)</label>
          <input type="number" id="ind-set-halv-end" class="form-input" min="1" max="200" value="${p.profitEndWeeks || 80}">
        </div>
        <div class="field">
          <label>DCA Milestone (Weeks post-halving)</label>
          <input type="number" id="ind-set-halv-dca" class="form-input" min="50" max="300" value="${p.dcaWeeks || 135}">
        </div>
      `;
    } else if (type === 'MM_SESSION_LOCK') {
      fieldsHtml += `
        <div class="field">
          <label>Lock Duration (Minutes)</label>
          <select id="ind-set-mm-lock" class="form-select">
            <option value="30" ${Number(p.lockMinutes) === 30 ? 'selected' : ''}>30 Minutes</option>
            <option value="60" ${!p.lockMinutes || Number(p.lockMinutes) === 60 ? 'selected' : ''}>60 Minutes (Default)</option>
            <option value="90" ${Number(p.lockMinutes) === 90 ? 'selected' : ''}>90 Minutes</option>
          </select>
        </div>
        <div class="field">
          <label>20:00–13:00 NY Window Check</label>
          <select id="ind-set-mm-mode" class="form-select">
            <option value="confirm_bar" ${p.lockWindowMode !== 'extreme_bar' ? 'selected' : ''}>Lock Confirmation Bar</option>
            <option value="extreme_bar" ${p.lockWindowMode === 'extreme_bar' ? 'selected' : ''}>Extreme Bar</option>
          </select>
        </div>
        <div class="field">
          <label>Target Multiple (R)</label>
          <input type="number" id="ind-set-mm-r" class="form-input" min="0.25" max="10" step="0.25" value="${p.targetR || 1.0}">
        </div>
        <div class="field">
          <label>Stop Buffer Outside Extreme (Price Units)</label>
          <input type="number" id="ind-set-mm-tick" class="form-input" min="0.0001" step="0.01" value="${p.tickBuffer || 0.01}">
        </div>
        <div class="field">
          <label>Session Timezone (IANA)</label>
          <input type="text" id="ind-set-mm-tz" class="form-input" value="${escapeHtml(p.timezone || 'America/New_York')}">
        </div>
        <div class="field" style="display: flex; align-items: center; gap: 8px;">
          <input type="checkbox" id="ind-set-mm-sess" ${p.showSessions !== false ? 'checked' : ''}>
          <label for="ind-set-mm-sess" style="margin:0;">Show Session Boxes (Asia / London / NY)</label>
        </div>
        <div class="field" style="display: flex; align-items: center; gap: 8px;">
          <input type="checkbox" id="ind-set-mm-lines" ${p.showTradeLines !== false ? 'checked' : ''}>
          <label for="ind-set-mm-lines" style="margin:0;">Show Simulated SL / TP Lines</label>
        </div>
        <div class="field" style="display: flex; align-items: center; gap: 8px;">
          <input type="checkbox" id="ind-set-mm-hud" ${p.showHud !== false ? 'checked' : ''}>
          <label for="ind-set-mm-hud" style="margin:0;">Show Measurement Stats HUD</label>
        </div>
      `;
    } else if (type === 'SENTIMENT_EXTREME') {
      fieldsHtml += `
        <div class="field">
          <label>Calculation Length (Period)</label>
          <input type="number" id="ind-set-se-len" class="form-input" min="5" max="200" value="${p.length || 20}">
        </div>
        <div class="field">
          <label>RSI Length</label>
          <input type="number" id="ind-set-se-rsi" class="form-input" min="2" max="100" value="${p.rsiLength || 14}">
        </div>
        <div class="field">
          <label>Bloodbath Level (Extreme Fear / Entry ≤)</label>
          <input type="number" id="ind-set-se-blood" class="form-input" min="5" max="40" value="${p.bloodLevel || 15}">
        </div>
        <div class="field">
          <label>Tattoo Level (Extreme Greed / Exit ≥)</label>
          <input type="number" id="ind-set-se-tattoo" class="form-input" min="60" max="95" value="${p.tattooLevel || 85}">
        </div>
        <div class="field" style="display: flex; align-items: center; gap: 8px;">
          <input type="checkbox" id="ind-set-se-wick" ${p.wickConfirm !== false ? 'checked' : ''}>
          <label for="ind-set-se-wick" style="margin:0;">Require Candle Wick / Reversal Confirmation</label>
        </div>
        <div class="field" style="display: flex; align-items: center; gap: 8px;">
          <input type="checkbox" id="ind-set-se-main" ${p.showOnMainChart !== false ? 'checked' : ''}>
          <label for="ind-set-se-main" style="margin:0;">Project Signals & Tint on Main Chart</label>
        </div>
      `;
    } else if (type === 'BTC_LTH_INFLATION') {
      fieldsHtml += `
        <div class="field">
          <label>LTH Change Smoothing Window (Days)</label>
          <input type="number" id="ind-set-lth-smooth" class="form-input" min="7" max="730" value="${p.smoothDays || 365}">
        </div>
        <div class="field">
          <label>Nominal Issuance SMA (Days)</label>
          <input type="number" id="ind-set-lth-nomsma" class="form-input" min="1" max="90" value="${p.nominalSmaDays || 7}">
        </div>
        <div class="field">
          <label>Main Line Color</label>
          <input type="color" id="ind-set-lth-color" class="form-input" value="${sanitizeHexColor(p.color, '#f97316')}" style="height: 36px; padding: 2px;">
        </div>
        <div class="field" style="display: flex; align-items: center; gap: 8px;">
          <input type="checkbox" id="ind-set-lth-nominal" ${p.showNominal !== false ? 'checked' : ''}>
          <label for="ind-set-lth-nominal" style="margin:0;">Show Nominal Miner Inflation Line (%)</label>
        </div>
        <div class="field" style="display: flex; align-items: center; gap: 8px;">
          <input type="checkbox" id="ind-set-lth-accum" ${p.showAccum === true ? 'checked' : ''}>
          <label for="ind-set-lth-accum" style="margin:0;">Show Inverted LTH Accumulation Rate (%)</label>
        </div>
      `;
    } else if (type === 'BUFFETT_VALUE') {
      const curModel = String(p.model || 'adaptive').toLowerCase();
      fieldsHtml += `
        <div class="field">
          <label>შეფასების მოდელი (Intrinsic Value Model)</label>
          <select id="ind-set-bv-model" class="form-select">
            <option value="adaptive" ${curModel === 'adaptive' ? 'selected' : ''}>Adaptive Hybrid (Graham + DCF + Hist P/E)</option>
            <option value="graham" ${curModel === 'graham' ? 'selected' : ''}>Classic Graham Number √(22.5×EPS×BVPS)</option>
            <option value="dcf_growth" ${curModel === 'dcf_growth' ? 'selected' : ''}>Graham-Buffett Growth &amp; Owner Earnings</option>
            <option value="hist_pe" ${curModel === 'hist_pe' ? 'selected' : ''}>Historical Mean P/E Fair Value</option>
          </select>
        </div>
        <div class="field">
          <label>Margin of Safety ფასდაკლება (%)</label>
          <input type="number" id="ind-set-bv-mos" class="form-input" min="5" max="60" value="${p.marginOfSafetyPct !== undefined ? p.marginOfSafetyPct : 25}">
        </div>
        <div class="field">
          <label>Overvalued ზღვარი (+% Fair Value-ს ზემოთ)</label>
          <input type="number" id="ind-set-bv-ov" class="form-input" min="10" max="150" value="${p.overvaluedPct !== undefined ? p.overvaluedPct : 35}">
        </div>
        <div class="field" style="display:flex;align-items:center;gap:8px;margin-top:6px;">
          <input type="checkbox" id="ind-set-bv-qual" ${p.requireQualityGuard !== false ? 'checked' : ''}>
          <label for="ind-set-bv-qual" style="margin:0;cursor:pointer;">Anti-Value-Trap Quality Guard (EPS/FCF &gt; 0 &amp; Moat ≥ 40)</label>
        </div>
        <div class="field" style="display:flex;align-items:center;gap:8px;">
          <input type="checkbox" id="ind-set-bv-tech" ${p.requireTechConfirm !== false ? 'checked' : ''}>
          <label for="ind-set-bv-tech" style="margin:0;cursor:pointer;">ტექნიკური შემობრუნების ფილტრი (RSI/EMA21)</label>
        </div>
        <div class="field" style="display:flex;align-items:center;gap:8px;">
          <input type="checkbox" id="ind-set-bv-zones" ${p.showZones !== false ? 'checked' : ''}>
          <label for="ind-set-bv-zones" style="margin:0;cursor:pointer;">Margin of Safety &amp; Overvalued ზონების შეფერადება</label>
        </div>
        <div class="field" style="display:flex;align-items:center;gap:8px;">
          <input type="checkbox" id="ind-set-bv-hud" ${p.showHud !== false ? 'checked' : ''}>
          <label for="ind-set-bv-hud" style="margin:0;cursor:pointer;">Buffett Scorecard HUD პანელი</label>
        </div>
      `;
    } else if (type === 'STOCK_VALUATION') {
      const curPM = String(p.primaryMetric || 'PE').toUpperCase();
      fieldsHtml += `
        <div class="field">
          <label>მთავარი კოეფიციენტი (Primary Multiple)</label>
          <select id="ind-set-sv-metric" class="form-select">
            <option value="PE" ${curPM === 'PE' ? 'selected' : ''}>P/E Ratio (Price / Earnings)</option>
            <option value="PB" ${curPM === 'PB' ? 'selected' : ''}>P/B Ratio (Book-to-Value)</option>
            <option value="PFCF" ${curPM === 'PFCF' ? 'selected' : ''}>P/FCF (Price / Free Cash Flow)</option>
            <option value="GRAHAM_PRODUCT" ${curPM === 'GRAHAM_PRODUCT' ? 'selected' : ''}>Graham Product (P/E × P/B ≤ 22.5)</option>
          </select>
        </div>
        <div class="field">
          <label>±1σ/2σ ზონების ფანჯარა (Lookback Bars)</label>
          <input type="number" id="ind-set-sv-lb" class="form-input" min="20" max="500" value="${p.bandLookback || 120}">
        </div>
        <div class="field" style="display:flex;align-items:center;gap:8px;margin-top:6px;">
          <input type="checkbox" id="ind-set-sv-pb" ${p.showSecondaryPb !== false ? 'checked' : ''}>
          <label for="ind-set-sv-pb" style="margin:0;cursor:pointer;">მეორადი P/B (Book-to-Value) ხაზის ჩვენება</label>
        </div>
        <div class="field" style="display:flex;align-items:center;gap:8px;">
          <input type="checkbox" id="ind-set-sv-bands" ${p.showBands !== false ? 'checked' : ''}>
          <label for="ind-set-sv-bands" style="margin:0;cursor:pointer;">ისტორიული საშუალო და ±1σ/2σ ზონები</label>
        </div>
      `;
    } else if (type === 'BUFFETT_MOAT') {
      fieldsHtml += `
        <div class="field">
          <label>Wide Moat ზღვარი (0–100, Default: 70)</label>
          <input type="number" id="ind-set-bm-strong" class="form-input" min="50" max="95" value="${p.strongMoatLevel || 70}">
        </div>
        <div class="field">
          <label>Weak / Risk ზღვარი (0–100, Default: 40)</label>
          <input type="number" id="ind-set-bm-weak" class="form-input" min="15" max="55" value="${p.weakMoatLevel || 40}">
        </div>
        <div class="field" style="display:flex;align-items:center;gap:8px;margin-top:6px;">
          <input type="checkbox" id="ind-set-bm-roe" ${p.showRoe !== false ? 'checked' : ''}>
          <label for="ind-set-bm-roe" style="margin:0;cursor:pointer;">ROE (%) ხაზის ჩვენება</label>
        </div>
        <div class="field" style="display:flex;align-items:center;gap:8px;">
          <input type="checkbox" id="ind-set-bm-fcf" ${p.showFcfYield !== false ? 'checked' : ''}>
          <label for="ind-set-bm-fcf" style="margin:0;cursor:pointer;">FCF Yield (%) ხაზის ჩვენება</label>
        </div>
      `;
    } else if (type === 'MACRO_BUFFETT') {
      const curMode = String(p.mode || 'raw').toLowerCase();
      fieldsHtml += `
        <div class="field">
          <label>ჩვენების რეჟიმი</label>
          <select id="ind-set-mb-mode" class="form-select">
            <option value="raw" ${curMode === 'raw' ? 'selected' : ''}>Raw US Market Cap / GDP (%)</option>
            <option value="detrended" ${curMode === 'detrended' ? 'selected' : ''}>Detrended (გადახრა სეკულარული ტრენდიდან %)</option>
          </select>
        </div>
        <div class="field">
          <label>SMA პერიოდი</label>
          <input type="number" id="ind-set-mb-sma" class="form-input" min="2" max="200" value="${p.smaLength || 20}">
        </div>
      `;
    } else if (type === 'MTF_EMA') {
      const curTf = normalizeTimeframe(p.higherTF || '1h');
      const mtfChoices = ['15m', '30m', '1h', '4h', '1D', '3D', '5D', '1W', '2W', '1M'];
      const curW = Math.round(Number(p.width ?? ind.width ?? 2));
      fieldsHtml += `
        <div class="field">
          <label>Period (Length)</label>
          <input type="number" id="ind-set-period" class="form-input" min="1" max="500" value="${p.period || 50}">
        </div>
        <div class="field">
          <label>Higher Timeframe</label>
          <select id="ind-set-highertf" class="form-select">
            ${mtfChoices.map(tf => `<option value="${tf}" ${curTf === tf ? 'selected' : ''}>${tf}</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label>Color</label>
          <input type="color" id="ind-set-color" class="form-input" style="height: 36px; padding: 2px 4px;" value="${sanitizeHexColor(p.color, '#f59e0b')}">
        </div>
        <div class="field">
          <label>Line Thickness</label>
          <select id="ind-set-width" class="form-select">
            <option value="1" ${curW === 1 ? 'selected' : ''}>1px (Thin)</option>
            <option value="2" ${curW === 2 ? 'selected' : ''}>2px (Normal)</option>
            <option value="3" ${curW === 3 ? 'selected' : ''}>3px (Bold)</option>
            <option value="4" ${curW === 4 ? 'selected' : ''}>4px (Extra Bold)</option>
          </select>
        </div>
      `;
    } else if (type === 'MTF_RSI') {
      const curTf = normalizeTimeframe(p.higherTF || '1h');
      const mtfChoices = ['15m', '30m', '1h', '4h', '1D', '3D', '5D', '1W', '2W', '1M'];
      const curW = Math.round(Number(p.width ?? ind.width ?? 2));
      fieldsHtml += `
        <div class="field">
          <label>RSI Length (Period)</label>
          <input type="number" id="ind-set-period" class="form-input" min="1" max="200" value="${p.period || 14}">
        </div>
        <div class="field">
          <label>Higher Timeframe</label>
          <select id="ind-set-highertf" class="form-select">
            ${mtfChoices.map(tf => `<option value="${tf}" ${curTf === tf ? 'selected' : ''}>${tf}</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label>Overbought Level</label>
          <input type="number" id="ind-set-ob" class="form-input" min="50" max="95" value="${p.overbought || 70}">
        </div>
        <div class="field">
          <label>Oversold Level</label>
          <input type="number" id="ind-set-os" class="form-input" min="5" max="50" value="${p.oversold || 30}">
        </div>
        <div class="field">
          <label>Color</label>
          <input type="color" id="ind-set-color" class="form-input" style="height: 36px; padding: 2px 4px;" value="${sanitizeHexColor(p.color, '#a78bfa')}">
        </div>
        <div class="field">
          <label>Line Thickness</label>
          <select id="ind-set-width" class="form-select">
            <option value="1" ${curW === 1 ? 'selected' : ''}>1px (Thin)</option>
            <option value="2" ${curW === 2 ? 'selected' : ''}>2px (Normal)</option>
            <option value="3" ${curW === 3 ? 'selected' : ''}>3px (Bold)</option>
            <option value="4" ${curW === 4 ? 'selected' : ''}>4px (Extra Bold)</option>
          </select>
        </div>
      `;
    } else if (type === 'MTF_RADAR') {
      const tfs = Array.isArray(p.timeframes) && p.timeframes.length ? p.timeframes.join(', ') : '15m, 1h, 4h, 1D, 1W';
      fieldsHtml += `
        <div class="field">
          <label>Radar Timeframes (comma-separated)</label>
          <input type="text" id="ind-set-radar-tfs" class="form-input" value="${escapeHtml(tfs)}" placeholder="15m, 1h, 4h, 1D, 1W">
        </div>
      `;
    } else if (type === 'SUPERTREND') {
      fieldsHtml += `
        <div class="field">
          <label>ATR Period</label>
          <input type="number" id="ind-set-st-period" class="form-input" min="1" max="100" value="${p.atrPeriod || p.period || 10}">
        </div>
        <div class="field">
          <label>Factor (Multiplier)</label>
          <input type="number" id="ind-set-st-factor" class="form-input" step="0.1" min="0.1" max="20" value="${p.factor || p.mult || 3.0}">
        </div>
      `;
    } else if (type === 'APEX_CYCLE') {
      fieldsHtml += `
        <div class="field">
          <label>Fast EMA Period (1D+)</label>
          <input type="number" id="ind-set-apex-fast" class="form-input" min="2" max="100" value="${p.fastLen || 16}">
        </div>
        <div class="field">
          <label>Slow EMA Period (1D+)</label>
          <input type="number" id="ind-set-apex-slow" class="form-input" min="5" max="200" value="${p.slowLen || 50}">
        </div>
        <div class="field">
          <label>Macro EMA Period (Auto if empty)</label>
          <input type="number" id="ind-set-apex-macro" class="form-input" min="10" max="500" placeholder="Auto (120/200/100)" value="${p.macroLen || ''}">
        </div>
        <div class="field">
          <label>Long ATR Trail Multiplier</label>
          <input type="number" id="ind-set-apex-ltrail" class="form-input" step="0.1" min="0.5" max="15" value="${p.longTrail !== undefined ? p.longTrail : 4.5}">
        </div>
        <div class="field">
          <label>Euphoria ATR Trail Multiplier</label>
          <input type="number" id="ind-set-apex-etrail" class="form-input" step="0.1" min="0.5" max="15" value="${p.euphoriaTrail !== undefined ? p.euphoriaTrail : 5.5}">
        </div>
        <div class="field">
          <label>Euphoria RSI Threshold</label>
          <input type="number" id="ind-set-apex-ersi" class="form-input" min="50" max="95" value="${p.euphoriaRsi !== undefined ? p.euphoriaRsi : 75}">
        </div>
        <div class="field">
          <label>Short ATR Trail Multiplier</label>
          <input type="number" id="ind-set-apex-strail" class="form-input" step="0.1" min="0.5" max="15" value="${p.shortTrail !== undefined ? p.shortTrail : 2.8}">
        </div>
        <div class="field">
          <label>HMA Period (Intraday / 4H)</label>
          <input type="number" id="ind-set-apex-hma" class="form-input" min="5" max="200" value="${p.hmaLen || 34}">
        </div>
        <div class="field">
          <label>Exchange Fee % (per side)</label>
          <input type="number" id="ind-set-apex-fee" class="form-input" step="0.01" min="0" max="1" value="${p.feePct !== undefined ? p.feePct : 0.06}">
        </div>
        <div class="field">
          <label>Direction Mode</label>
          <select id="ind-set-apex-shortmode" class="form-select">
            <option value="auto" ${p.allowShort === undefined ? 'selected' : ''}>Auto (Long Only &lt;4H, Both 4H/1D+)</option>
            <option value="both" ${p.allowShort === true ? 'selected' : ''}>Long &amp; Short (All Timeframes)</option>
            <option value="long" ${p.allowShort === false ? 'selected' : ''}>Long Only (All Timeframes)</option>
          </select>
        </div>
        <div class="field" style="display:flex;align-items:center;gap:8px;margin-top:6px;">
          <input type="checkbox" id="ind-set-apex-showemas" ${p.showEmas !== false ? 'checked' : ''}>
          <label for="ind-set-apex-showemas" style="margin:0;cursor:pointer;">Show EMA / HMA Trend Lines</label>
        </div>
        <div class="field" style="display:flex;align-items:center;gap:8px;">
          <input type="checkbox" id="ind-set-apex-showhud" ${p.showStatsHud !== false ? 'checked' : ''}>
          <label for="ind-set-apex-showhud" style="margin:0;cursor:pointer;">Show On-Chart Performance HUD</label>
        </div>
        <div class="field" style="display:flex;align-items:center;gap:8px;">
          <input type="checkbox" id="ind-set-apex-tradelines" ${p.showTradeLines !== false ? 'checked' : ''}>
          <label for="ind-set-apex-tradelines" style="margin:0;cursor:pointer;">Show Trade Entry → Exit Connectors</label>
        </div>
      `;
    } else if (type === 'BTC_MACD_TRAIL') {
      fieldsHtml += `
        <div class="field">
          <label>MACD Fast Period</label>
          <input type="number" id="ind-set-btcm-fast" class="form-input" min="2" max="100" value="${p.fast || 10}">
        </div>
        <div class="field">
          <label>MACD Slow Period</label>
          <input type="number" id="ind-set-btcm-slow" class="form-input" min="5" max="200" value="${p.slow || 26}">
        </div>
        <div class="field">
          <label>MACD Signal Period</label>
          <input type="number" id="ind-set-btcm-sig" class="form-input" min="2" max="60" value="${p.signal || 9}">
        </div>
        <div class="field">
          <label>Trailing Stop % (0 = Off)</label>
          <input type="number" id="ind-set-btcm-trail" class="form-input" step="1" min="0" max="50" value="${p.trailPct !== undefined ? p.trailPct : 20}">
        </div>
        <div class="field" style="display:flex;align-items:center;gap:8px;margin-top:6px;">
          <input type="checkbox" id="ind-set-btcm-hud" ${p.showHud !== false ? 'checked' : ''}>
          <label for="ind-set-btcm-hud" style="margin:0;cursor:pointer;">Show Performance HUD</label>
        </div>
        <div class="field" style="display:flex;align-items:center;gap:8px;">
          <input type="checkbox" id="ind-set-btcm-lines" ${p.showTradeLines !== false ? 'checked' : ''}>
          <label for="ind-set-btcm-lines" style="margin:0;cursor:pointer;">Show Trade Connectors</label>
        </div>
      `;
    } else if (type === 'BTC_OBV_TREND') {
      fieldsHtml += `
        <div class="field">
          <label>OBV EMA Length</label>
          <input type="number" id="ind-set-btco-len" class="form-input" min="3" max="100" value="${p.emaLength || 18}">
        </div>
        <div class="field">
          <label>Trailing Stop % (0 = Off)</label>
          <input type="number" id="ind-set-btco-trail" class="form-input" step="1" min="0" max="50" value="${p.trailPct !== undefined ? p.trailPct : 0}">
        </div>
        <div class="field" style="display:flex;align-items:center;gap:8px;margin-top:6px;">
          <input type="checkbox" id="ind-set-btco-short" ${p.allowShort ? 'checked' : ''}>
          <label for="ind-set-btco-short" style="margin:0;cursor:pointer;">Allow Short Signals (Long + Short)</label>
        </div>
        <div class="field" style="display:flex;align-items:center;gap:8px;">
          <input type="checkbox" id="ind-set-btco-hud" ${p.showHud !== false ? 'checked' : ''}>
          <label for="ind-set-btco-hud" style="margin:0;cursor:pointer;">Show Performance HUD</label>
        </div>
      `;
    } else if (type === 'BTC_SMA50_CROSS') {
      fieldsHtml += `
        <div class="field">
          <label>SMA Length</label>
          <input type="number" id="ind-set-btcs-len" class="form-input" min="2" max="300" value="${p.length || 50}">
        </div>
        <div class="field">
          <label>Trailing Stop % (0 = Off)</label>
          <input type="number" id="ind-set-btcs-trail" class="form-input" step="1" min="0" max="50" value="${p.trailPct !== undefined ? p.trailPct : 0}">
        </div>
        <div class="field" style="display:flex;align-items:center;gap:8px;margin-top:6px;">
          <input type="checkbox" id="ind-set-btcs-short" ${p.allowShort !== false ? 'checked' : ''}>
          <label for="ind-set-btcs-short" style="margin:0;cursor:pointer;">Allow Short Flip (Long + Short)</label>
        </div>
        <div class="field" style="display:flex;align-items:center;gap:8px;">
          <input type="checkbox" id="ind-set-btcs-hud" ${p.showHud !== false ? 'checked' : ''}>
          <label for="ind-set-btcs-hud" style="margin:0;cursor:pointer;">Show Performance HUD</label>
        </div>
      `;
    } else if (type === 'LIQUIDITY_MAP') {
      const curMode = (p.displayMode || 'smart').toLowerCase();
      const curTier = (p.leverageTier || 'all').toLowerCase();
      fieldsHtml += `
        <div class="field">
          <label>ჩვენების რეჟიმი (Display Mode)</label>
          <select id="ind-set-liq-mode" class="form-select">
            <option value="smart" ${curMode === 'smart' ? 'selected' : ''}>Smart Zones (სუფთა — ჩარტს არ ტვირთავს)</option>
            <option value="heatmap" ${curMode === 'heatmap' ? 'selected' : ''}>Full Heatmap (სრული Coinglass რუკა)</option>
          </select>
        </div>
        <div class="field">
          <label>მაგნიტური დონეების რაოდენობა (თითო მხარეს)</label>
          <input type="number" id="ind-set-liq-levels" class="form-input" min="1" max="10" value="${p.maxLevels || 4}">
        </div>
        <div class="field">
          <label>ლევერიჯის ჯგუფი (Leverage Tier)</label>
          <select id="ind-set-liq-tier" class="form-select">
            <option value="all" ${curTier === 'all' ? 'selected' : ''}>ყველა (10x - 100x)</option>
            <option value="high" ${curTier === 'high' ? 'selected' : ''}>მაღალი ლევერიჯი (50x - 100x)</option>
            <option value="medium" ${curTier === 'medium' ? 'selected' : ''}>საშუალო ლევერიჯი (10x - 25x)</option>
          </select>
        </div>
        <div class="field">
          <label>ისტორიული სიღრმე (Lookback Bars)</label>
          <input type="number" id="ind-set-liq-lookback" class="form-input" min="30" max="500" value="${p.lookbackBars || 180}">
        </div>
        <div class="field" style="display:flex;align-items:center;gap:8px;margin-top:6px;">
          <input type="checkbox" id="ind-set-liq-voids" ${p.showVoids !== false ? 'checked' : ''}>
          <label for="ind-set-liq-voids" style="margin:0;cursor:pointer;">„სიცარიელის“ (Liquidity Void) ზონების ჩვენება</label>
        </div>
        <div class="field" style="display:flex;align-items:center;gap:8px;">
          <input type="checkbox" id="ind-set-liq-hud" ${p.showHud !== false ? 'checked' : ''}>
          <label for="ind-set-liq-hud" style="margin:0;cursor:pointer;">კუთხის საინფორმაციო დაფა (HUD)</label>
        </div>
      `;
    } else if (type === 'EMA21_DIV') {
      const curSigMode = String(p.signalMode || (p.showBuySignals === false ? 'sell' : 'both')).toLowerCase();
      fieldsHtml += `
        <div class="field">
          <label>სიგნალების რეჟიმი (Top &amp; Bottom)</label>
          <select id="ind-set-ema21-mode" class="form-select">
            <option value="both" ${curSigMode === 'both' ? 'selected' : ''}>🔴+🟢 ორივე: მწვერვალი (SELL) + ფსკერი (BUY)</option>
            <option value="sell" ${curSigMode === 'sell' ? 'selected' : ''}>🔴 მხოლოდ მწვერვალი (SELL / TP1)</option>
            <option value="buy" ${curSigMode === 'buy' ? 'selected' : ''}>🟢 მხოლოდ ფსკერი (BUY / DIP1)</option>
          </select>
        </div>
        <div class="field">
          <label>EMA პერიოდი (Default: 21)</label>
          <input type="number" id="ind-set-ema21-len" class="form-input" min="5" max="200" value="${p.emaLength || 21}">
        </div>
        <div class="field">
          <label>გადაჭიმვის ზღვარი პერცენტილში (60–99%)</label>
          <input type="number" id="ind-set-ema21-pct" class="form-input" min="60" max="99" value="${p.extremePercentile || 90}">
        </div>
        <div class="field">
          <label>დივერგენციის მინ. კლება (%) (Default: 12%)</label>
          <input type="number" id="ind-set-ema21-drop" class="form-input" min="5" max="60" value="${p.minDivDropPct || 12}">
        </div>
        <div class="field">
          <label>ისტორიული ფანჯარა (TF კალიბრაცია, Bars)</label>
          <input type="number" id="ind-set-ema21-lb" class="form-input" min="40" max="400" value="${p.lookback || 180}">
        </div>
        <div class="field" style="display:flex;align-items:center;gap:8px;margin-top:6px;">
          <input type="checkbox" id="ind-set-ema21-tp1" ${p.showTp1 !== false ? 'checked' : ''}>
          <label for="ind-set-ema21-tp1" style="margin:0;cursor:pointer;">⚠️/💎 ადრეული კლიმაქს-გაფრთხილებები (TP1 / DIP1)</label>
        </div>
        <div class="field" style="display:flex;align-items:center;gap:8px;">
          <input type="checkbox" id="ind-set-ema21-glow" ${p.showGlow !== false ? 'checked' : ''}>
          <label for="ind-set-ema21-glow" style="margin:0;cursor:pointer;">გადაჭიმვის მსუბუქი ნათება (Stretch Glow)</label>
        </div>
        <div class="field" style="display:flex;align-items:center;gap:8px;">
          <input type="checkbox" id="ind-set-ema21-hud" ${p.showHud !== false ? 'checked' : ''}>
          <label for="ind-set-ema21-hud" style="margin:0;cursor:pointer;">კუთხის საინფორმაციო დაფა (HUD)</label>
        </div>
      `;
    } else if (type === 'SMC_PRO') {
      fieldsHtml += `
        <div class="field">
          <label>Swing სიგრძე (Pivot Bars, Default: 5)</label>
          <input type="number" id="ind-set-smc-swing" class="form-input" min="2" max="20" value="${p.swingLength || 5}">
        </div>
        <div class="field">
          <label>მაქს. Order Block-ები თითო მხარეს (1–12)</label>
          <input type="number" id="ind-set-smc-ob" class="form-input" min="1" max="12" value="${p.maxOb || 5}">
        </div>
        <div class="field">
          <label>მაქს. Fair Value Gap (FVG) ზონები (1–15)</label>
          <input type="number" id="ind-set-smc-fvg" class="form-input" min="1" max="15" value="${p.maxFvg || 6}">
        </div>
        <div class="field" style="display:flex;align-items:center;gap:8px;margin-top:6px;">
          <input type="checkbox" id="ind-set-smc-show-ob" ${p.showOb !== false ? 'checked' : ''}>
          <label for="ind-set-smc-show-ob" style="margin:0;cursor:pointer;">Order Block (OB) ზონების ჩვენება</label>
        </div>
        <div class="field" style="display:flex;align-items:center;gap:8px;">
          <input type="checkbox" id="ind-set-smc-show-fvg" ${p.showFvg !== false ? 'checked' : ''}>
          <label for="ind-set-smc-show-fvg" style="margin:0;cursor:pointer;">Fair Value Gap (FVG) ჩვენება</label>
        </div>
        <div class="field" style="display:flex;align-items:center;gap:8px;">
          <input type="checkbox" id="ind-set-smc-show-str" ${p.showStructure !== false ? 'checked' : ''}>
          <label for="ind-set-smc-show-str" style="margin:0;cursor:pointer;">BOS / CHoCH სტრუქტურული ხაზები</label>
        </div>
        <div class="field" style="display:flex;align-items:center;gap:8px;">
          <input type="checkbox" id="ind-set-smc-hud" ${p.showHud !== false ? 'checked' : ''}>
          <label for="ind-set-smc-hud" style="margin:0;cursor:pointer;">სტრუქტურის HUD პანელი</label>
        </div>
      `;
    } else if (type === 'ANCHORED_VWAP') {
      const curMode = String(p.anchorMode || 'both');
      fieldsHtml += `
        <div class="field">
          <label>ანკორების ფანჯარა (Lookback Bars, Default: 120)</label>
          <input type="number" id="ind-set-avwap-lb" class="form-input" min="30" max="400" value="${p.lookback || 120}">
        </div>
        <div class="field">
          <label>ანკორის რეჟიმი</label>
          <select id="ind-set-avwap-mode" class="form-select">
            <option value="both" ${curMode === 'both' ? 'selected' : ''}>ორივე: Swing High + Swing Low</option>
            <option value="high" ${curMode === 'high' ? 'selected' : ''}>მხოლოდ Swing High AVWAP</option>
            <option value="low" ${curMode === 'low' ? 'selected' : ''}>მხოლოდ Swing Low AVWAP</option>
          </select>
        </div>
        <div class="field" style="display:flex;align-items:center;gap:8px;margin-top:6px;">
          <input type="checkbox" id="ind-set-avwap-bands" ${p.showBands !== false ? 'checked' : ''}>
          <label for="ind-set-avwap-bands" style="margin:0;cursor:pointer;">±1σ სტანდარტული გადახრის არხები</label>
        </div>
        <div class="field" style="display:flex;align-items:center;gap:8px;">
          <input type="checkbox" id="ind-set-avwap-hud" ${p.showHud !== false ? 'checked' : ''}>
          <label for="ind-set-avwap-hud" style="margin:0;cursor:pointer;">კუთხის HUD პანელი</label>
        </div>
      `;
    } else if (type === 'CVD_ABSORPTION') {
      fieldsHtml += `
        <div class="field">
          <label>CVD EMA გლუვი პერიოდი (Default: 20)</label>
          <input type="number" id="ind-set-cvd-len" class="form-input" min="5" max="100" value="${p.emaLength || 20}">
        </div>
        <div class="field" style="display:flex;align-items:center;gap:8px;margin-top:6px;">
          <input type="checkbox" id="ind-set-cvd-main" ${p.showOnMainChart !== false ? 'checked' : ''}>
          <label for="ind-set-cvd-main" style="margin:0;cursor:pointer;">🐋 WHALE BUY / SELL ნიშნების ჩვენება მთავარ ჩარტზე</label>
        </div>
      `;
    } else if (type === 'VOL_SQUEEZE') {
      fieldsHtml += `
        <div class="field">
          <label>Squeeze პერიოდი (Default: 20)</label>
          <input type="number" id="ind-set-sqz-len" class="form-input" min="8" max="60" value="${p.length || 20}">
        </div>
        <div class="field">
          <label>Bollinger Band გამრავლება (Default: 2.0)</label>
          <input type="number" step="0.1" id="ind-set-sqz-bb" class="form-input" min="0.5" max="4.0" value="${p.bbMult || 2.0}">
        </div>
        <div class="field">
          <label>Keltner Channel გამრავლება (Default: 1.5)</label>
          <input type="number" step="0.1" id="ind-set-sqz-kc" class="form-input" min="0.5" max="4.0" value="${p.kcMult || 1.5}">
        </div>
        <div class="field" style="display:flex;align-items:center;gap:8px;margin-top:6px;">
          <input type="checkbox" id="ind-set-sqz-main" ${p.showOnMainChart !== false ? 'checked' : ''}>
          <label for="ind-set-sqz-main" style="margin:0;cursor:pointer;">🚀 SQZ UP / 💥 SQZ DN ნიშნების ჩვენება მთავარ ჩარტზე</label>
        </div>
      `;
    } else if (type === 'MC_A') {
      fieldsHtml += `
        <div class="field" style="display:flex;align-items:center;gap:8px;margin-top:6px;">
          <input type="checkbox" id="ind-set-mca-ribbon" ${p.showRibbon !== false ? 'checked' : ''}>
          <label for="ind-set-mca-ribbon" style="margin:0;cursor:pointer;">8-EMA Trend Ribbon-ის ჩვენება (5..34)</label>
        </div>
        <div class="field" style="display:flex;align-items:center;gap:8px;margin-top:6px;">
          <input type="checkbox" id="ind-set-mca-hud" ${p.showHud !== false ? 'checked' : ''}>
          <label for="ind-set-mca-hud" style="margin:0;cursor:pointer;">🔮 Cipher A HUD პანელის ჩვენება</label>
        </div>
      `;
    } else if (type === 'MC_B') {
      fieldsHtml += `
        <div class="field">
          <label>WaveTrend Channel Length (Default: 9)</label>
          <input type="number" id="ind-set-mcb-ch" class="form-input" min="3" max="30" value="${p.wtChannelLen || 9}">
        </div>
        <div class="field">
          <label>WaveTrend Average Length (Default: 12)</label>
          <input type="number" id="ind-set-mcb-avg" class="form-input" min="3" max="40" value="${p.wtAvgLen || 12}">
        </div>
        <div class="field">
          <label>WaveTrend Signal Length (Default: 4)</label>
          <input type="number" id="ind-set-mcb-ma" class="form-input" min="2" max="15" value="${p.wtMaLen || 4}">
        </div>
        <div class="field">
          <label>Money Flow პერიოდი (Default: 60)</label>
          <input type="number" id="ind-set-mcb-mfi" class="form-input" min="14" max="150" value="${p.mfiLen || 60}">
        </div>
        <div class="field" style="display:flex;align-items:center;gap:8px;margin-top:6px;">
          <input type="checkbox" id="ind-set-mcb-main" ${p.showOnMainChart !== false ? 'checked' : ''}>
          <label for="ind-set-mcb-main" style="margin:0;cursor:pointer;">🌟/🟢/🔴 მარკერების ჩვენება მთავარ ჩარტზე</label>
        </div>
      `;
    } else if (type === 'MC_SR') {
      fieldsHtml += `
        <div class="field">
          <label>Pivot S/R Lookback (Default: 8)</label>
          <input type="number" id="ind-set-mcsr-pivot" class="form-input" min="3" max="40" value="${p.pivotLen || 8}">
        </div>
        <div class="field" style="display:flex;align-items:center;gap:8px;margin-top:6px;">
          <input type="checkbox" id="ind-set-mcsr-hud" ${p.showHud !== false ? 'checked' : ''}>
          <label for="ind-set-mcsr-hud" style="margin:0;cursor:pointer;">📏 Session VWAP & S/R HUD ჩვენება</label>
        </div>
      `;
    } else if (type === 'MC_DBSI') {
      fieldsHtml += `
        <div class="field" style="display:flex;align-items:center;gap:8px;margin-top:6px;">
          <input type="checkbox" id="ind-set-mcdbsi-hud" ${p.showHud !== false ? 'checked' : ''}>
          <label for="ind-set-mcdbsi-hud" style="margin:0;cursor:pointer;">⚡ DBSI Bull/Bear ქულის HUD ჩვენება</label>
        </div>
      `;
    } else if (type === 'ICHIMOKU') {
      fieldsHtml += `
        <div class="field">
          <label>Conversion Line Periods (Tenkan)</label>
          <input type="number" id="ind-set-ichi-conv" class="form-input" min="1" max="100" value="${p.conversionPeriods || p.convPeriod || 9}">
        </div>
        <div class="field">
          <label>Base Line Periods (Kijun)</label>
          <input type="number" id="ind-set-ichi-base" class="form-input" min="1" max="200" value="${p.basePeriods || p.basePeriod || 26}">
        </div>
        <div class="field">
          <label>Leading Span B Periods (Senkou Span B)</label>
          <input type="number" id="ind-set-ichi-span" class="form-input" min="1" max="500" value="${p.spanPeriods || p.spanBPeriod || 52}">
        </div>
        <div class="field">
          <label>Displacement</label>
          <input type="number" id="ind-set-ichi-disp" class="form-input" min="1" max="100" value="${p.displacement || 26}">
        </div>
      `;
    } else if (type === 'SAR') {
      fieldsHtml += `
        <div class="field">
          <label>Step (Acceleration Factor)</label>
          <input type="number" id="ind-set-sar-step" class="form-input" step="0.005" min="0.001" max="0.5" value="${p.step || 0.02}">
        </div>
        <div class="field">
          <label>Maximum Step</label>
          <input type="number" id="ind-set-sar-max" class="form-input" step="0.01" min="0.01" max="1.0" value="${p.maxStep || 0.20}">
        </div>
      `;
    } else if (type === 'PIVOTS') {
      const curType = (p.type || 'TRADITIONAL').toUpperCase();
      const curTf = (p.timeframe || 'AUTO').toUpperCase();
      fieldsHtml += `
        <div class="field">
          <label>Pivot Type</label>
          <select id="ind-set-piv-type" class="form-select">
            <option value="TRADITIONAL" ${curType === 'TRADITIONAL' ? 'selected' : ''}>Traditional</option>
            <option value="FIBONACCI" ${curType === 'FIBONACCI' ? 'selected' : ''}>Fibonacci</option>
            <option value="WOODIE" ${curType === 'WOODIE' ? 'selected' : ''}>Woodie</option>
            <option value="CLASSIC" ${curType === 'CLASSIC' ? 'selected' : ''}>Classic</option>
            <option value="CAMARILLA" ${curType === 'CAMARILLA' ? 'selected' : ''}>Camarilla</option>
          </select>
        </div>
        <div class="field">
          <label>Calculation Timeframe</label>
          <select id="ind-set-piv-tf" class="form-select">
            <option value="AUTO" ${curTf === 'AUTO' ? 'selected' : ''}>Auto</option>
            <option value="1D" ${curTf === '1D' ? 'selected' : ''}>Daily (1D)</option>
            <option value="1W" ${curTf === '1W' ? 'selected' : ''}>Weekly (1W)</option>
            <option value="1M" ${curTf === '1M' ? 'selected' : ''}>Monthly (1M)</option>
          </select>
        </div>
      `;
    } else if (type === 'STOCH') {
      fieldsHtml += `
        <div class="field">
          <label>%K Period</label>
          <input type="number" id="ind-set-stoch-k" class="form-input" min="1" max="100" value="${p.period || p.kPeriod || 14}">
        </div>
        <div class="field">
          <label>%K Smoothing</label>
          <input type="number" id="ind-set-stoch-ksm" class="form-input" min="1" max="50" value="${p.smoothK || p.smooth || 3}">
        </div>
        <div class="field">
          <label>%D Smoothing</label>
          <input type="number" id="ind-set-stoch-dsm" class="form-input" min="1" max="50" value="${p.smoothD || p.dPeriod || 3}">
        </div>
      `;
    } else if (type === 'KDJ') {
      fieldsHtml += `
        <div class="field">
          <label>Period (ilong)</label>
          <input type="number" id="ind-set-kdj-period" class="form-input" min="1" max="100" value="${p.period || p.length || 9}">
        </div>
        <div class="field">
          <label>Signal Smoothing (isig)</label>
          <input type="number" id="ind-set-kdj-signal" class="form-input" min="1" max="50" value="${p.signal || p.smooth || 3}">
        </div>
        <div class="field">
          <label>Overbought Level</label>
          <input type="number" id="ind-set-kdj-ob" class="form-input" min="50" max="100" value="${p.overbought ?? 80}">
        </div>
        <div class="field">
          <label>Oversold Level</label>
          <input type="number" id="ind-set-kdj-os" class="form-input" min="0" max="50" value="${p.oversold ?? 20}">
        </div>
        <div class="field">
          <label style="display:flex;align-items:center;gap:8px;cursor:pointer;">
            <input type="checkbox" id="ind-set-kdj-bg" ${p.showBg !== false ? 'checked' : ''}>
            <span>Show J &gt; D Background</span>
          </label>
        </div>
        <div class="field" style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;">
          <div>
            <label>%K Color</label>
            <input type="color" id="ind-set-kdj-kcol" class="form-input" value="${sanitizeHexColor(p.kColor, '#f97316')}" style="padding:2px;height:34px;">
          </div>
          <div>
            <label>%D Color</label>
            <input type="color" id="ind-set-kdj-dcol" class="form-input" value="${sanitizeHexColor(p.dColor, '#84cc16')}" style="padding:2px;height:34px;">
          </div>
          <div>
            <label>%J Color</label>
            <input type="color" id="ind-set-kdj-jcol" class="form-input" value="${sanitizeHexColor(p.jColor, '#d946ef')}" style="padding:2px;height:34px;">
          </div>
        </div>
      `;
    } else if (type === 'EMA_CROSS') {
      fieldsHtml += `
        <div class="field">
          <label>Fast EMA</label>
          <input type="number" id="ind-set-cross-fast" class="form-input" min="2" max="200" value="${p.fast || 21}">
        </div>
        <div class="field">
          <label>Slow EMA</label>
          <input type="number" id="ind-set-cross-slow" class="form-input" min="5" max="500" value="${p.slow || 55}">
        </div>
      `;
    } else {
      if (p.length !== undefined || ind.length !== undefined) {
        fieldsHtml += `
          <div class="field">
            <label>Length / Period</label>
            <input type="number" id="ind-set-length" class="form-input" min="1" max="500" value="${p.length || ind.length || 14}">
          </div>
        `;
      }
      if (p.mult !== undefined) {
        fieldsHtml += `
          <div class="field">
            <label>Multiplier</label>
            <input type="number" id="ind-set-mult" class="form-input" step="0.1" min="0.1" max="10" value="${p.mult || 2.0}">
          </div>
        `;
      }
      if (type === 'KELTNER') {
        fieldsHtml += `
          <div class="field">
            <label>ATR Period</label>
            <input type="number" id="ind-set-keltner-atr" class="form-input" min="1" max="100" value="${p.atrPeriod || 10}">
          </div>
        `;
      }
      if (p.color || ind.color) {
        fieldsHtml += `
          <div class="field">
            <label>Color</label>
            <input type="color" id="ind-set-color" class="form-input" style="height: 36px; padding: 2px 4px;" value="${sanitizeHexColor(p.color || ind.color, '#3b82f6')}">
          </div>
        `;
      }
      if (p.width !== undefined || ind.width !== undefined || ind.lineWidth !== undefined) {
        const curW = Math.round(Number(p.width ?? ind.width ?? ind.lineWidth ?? 2));
        fieldsHtml += `
          <div class="field">
            <label>Line Thickness</label>
            <select id="ind-set-width" class="form-select">
              <option value="1" ${curW === 1 ? 'selected' : ''}>1px (Thin)</option>
              <option value="2" ${curW === 2 ? 'selected' : ''}>2px (Normal)</option>
              <option value="3" ${curW === 3 ? 'selected' : ''}>3px (Bold)</option>
              <option value="4" ${curW === 4 ? 'selected' : ''}>4px (Extra Bold)</option>
            </select>
          </div>
        `;
      }
    }

    const guidesMod = (typeof window !== 'undefined' && window.OmniIndicatorGuides) || null;
    const setGuide = guidesMod ? guidesMod.resolveGuide(ind) : null;
    const settingsCheatHtml = setGuide ? `
      <details class="ind-settings-guide-box">
        <summary>📖 როგორ მუშაობს ეს ინდიკატორი?</summary>
        <div class="ind-settings-guide-body">
          <div>${escapeHtml(setGuide.summary)}</div>
          <div class="ind-settings-guide-meta">
            <span>🟢 ${escapeHtml(setGuide.bullish)}</span>
            <span>🔴 ${escapeHtml(setGuide.bearish)}</span>
          </div>
          <div>
            <button type="button" class="btn btn-sm btn-secondary" id="btn-settings-open-full-guide" style="font-size:0.7rem;padding:0.2rem 0.55rem;">📖 სრული გზამკვლევი &amp; სქემა</button>
          </div>
        </div>
      </details>
    ` : '';

    dialog.innerHTML = `
      <div class="modal-box" style="max-width: 440px;">
        <div class="modal-header">
          <h3>⚙️ ${escapeHtml(indName)} პარამეტრები</h3>
          <button class="btn-close-dialog" id="btn-close-ind-settings">✕</button>
        </div>
        <div class="modal-body">
          ${settingsCheatHtml}
          ${fieldsHtml}
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-secondary" id="btn-cancel-ind-settings">გაუქმება</button>
          <button type="button" class="btn btn-primary" id="btn-save-ind-settings">შენახვა</button>
        </div>
      </div>
    `;

    dialog.showModal();

    const close = () => dialog.close();
    dialog.querySelector('#btn-close-ind-settings').addEventListener('click', close);
    dialog.querySelector('#btn-cancel-ind-settings').addEventListener('click', close);
    const fullGuideBtn = dialog.querySelector('#btn-settings-open-full-guide');
    if (fullGuideBtn) {
      fullGuideBtn.addEventListener('click', () => {
        dialog.close();
        openIndicatorGuideModal(ind);
      });
    }

    dialog.querySelector('#btn-save-ind-settings').addEventListener('click', () => {
      if (type === 'GAUSSIAN') {
        const per = parseInt(dialog.querySelector('#ind-set-period')?.value);
        const pol = parseInt(dialog.querySelector('#ind-set-poles')?.value);
        const mul = parseFloat(dialog.querySelector('#ind-set-mult')?.value);
        if (!isNaN(per)) p.period = per;
        if (!isNaN(pol)) p.poles = pol;
        if (!isNaN(mul)) p.mult = mul;
      } else if (type === 'MACD') {
        const f = parseInt(dialog.querySelector('#ind-set-fast')?.value);
        const s = parseInt(dialog.querySelector('#ind-set-slow')?.value);
        const sig = parseInt(dialog.querySelector('#ind-set-signal')?.value);
        if (!isNaN(f)) p.fast = f;
        if (!isNaN(s)) p.slow = s;
        if (!isNaN(sig)) p.signal = sig;
      } else if (type === 'STOCH_RSI') {
        const rsiL = parseInt(dialog.querySelector('#ind-set-rsi-len')?.value);
        const stochL = parseInt(dialog.querySelector('#ind-set-stoch-len')?.value);
        const kS = parseInt(dialog.querySelector('#ind-set-k-smooth')?.value);
        const dS = parseInt(dialog.querySelector('#ind-set-d-smooth')?.value);
        if (!isNaN(rsiL)) p.rsiPeriod = rsiL;
        if (!isNaN(stochL)) p.stochPeriod = stochL;
        if (!isNaN(kS)) p.kSmooth = kS;
        if (!isNaN(dS)) p.dSmooth = dS;
      } else if (type === 'ADAPT_EFV') {
        const l = parseInt(dialog.querySelector('#ind-set-efv-len')?.value);
        const s = parseInt(dialog.querySelector('#ind-set-efv-short')?.value);
        const lo = parseInt(dialog.querySelector('#ind-set-efv-long')?.value);
        const e = dialog.querySelector('#ind-set-efv-energy')?.value;
        const v = dialog.querySelector('#ind-set-efv-vib')?.value;
        if (!isNaN(l)) p.length = l;
        if (!isNaN(s)) p.shortLength = s;
        if (!isNaN(lo)) p.longLength = lo;
        if (e) p.energyType = e;
        if (v) p.vibType = v;
      } else if (type === 'FRACTAL_HARMONIC') {
        const f = parseInt(dialog.querySelector('#ind-set-fh-fast')?.value);
        const sl = parseInt(dialog.querySelector('#ind-set-fh-slow')?.value);
        const sig = parseInt(dialog.querySelector('#ind-set-fh-sig')?.value);
        const r = parseInt(dialog.querySelector('#ind-set-fh-rsi')?.value);
        const c = parseInt(dialog.querySelector('#ind-set-fh-cci')?.value);
        if (!isNaN(f)) p.fastLength = f;
        if (!isNaN(sl)) p.slowLength = sl;
        if (!isNaN(sig)) p.signalLength = sig;
        if (!isNaN(r)) p.rsiLength = r;
        if (!isNaN(c)) p.cciLength = c;
      } else if (type === 'BOILING_POINT') {
        const acc = parseInt(dialog.querySelector('#ind-set-bp-acc')?.value);
        const dom = parseFloat(dialog.querySelector('#ind-set-bp-dom')?.value);
        if (!isNaN(acc)) p.minAccumulationDays = acc;
        if (!isNaN(dom)) p.btcDominance = dom;
      } else if (type === 'BTC_CONFLUENCE') {
        const r = parseInt(dialog.querySelector('#ind-set-conf-rsi')?.value);
        const st = parseInt(dialog.querySelector('#ind-set-conf-stoch')?.value);
        const ob = parseInt(dialog.querySelector('#ind-set-conf-ob')?.value);
        const os = parseInt(dialog.querySelector('#ind-set-conf-os')?.value);
        if (!isNaN(r)) p.rsiLength = r;
        if (!isNaN(st)) p.stochLength = st;
        if (!isNaN(ob)) p.obLevel = ob;
        if (!isNaN(os)) p.osLevel = os;
      } else if (type === 'BTC_CONFLUENCE_PI') {
        const ob = parseInt(dialog.querySelector('#ind-set-pi-ob')?.value);
        const os = parseInt(dialog.querySelector('#ind-set-pi-os')?.value);
        const w = dialog.querySelector('#ind-set-pi-weekly')?.checked;
        if (!isNaN(ob)) p.obLevel = ob;
        if (!isNaN(os)) p.osLevel = os;
        p.useWeeklyData = !!w;
      } else if (type === 'GLOBAL_LIQUIDITY') {
        const smaL = parseInt(dialog.querySelector('#ind-set-liq-sma')?.value);
        const rocL = parseInt(dialog.querySelector('#ind-set-liq-roc')?.value);
        if (!isNaN(smaL)) p.smaLength = smaL;
        if (!isNaN(rocL)) p.rocLength = rocL;
      } else if (type === 'GLOBAL_M2') {
        const smaL = parseInt(dialog.querySelector('#ind-set-m2-sma')?.value);
        if (!isNaN(smaL)) p.smaLength = smaL;
      } else if (type === 'UVOV') {
        const l = parseInt(dialog.querySelector('#ind-set-uvov-len')?.value);
        const ob = parseInt(dialog.querySelector('#ind-set-uvov-ob')?.value);
        const os = parseInt(dialog.querySelector('#ind-set-uvov-os')?.value);
        if (!isNaN(l)) p.length = l;
        if (!isNaN(ob)) p.overBought = ob;
        if (!isNaN(os)) p.overSold = os;
      } else if (type === 'HALVING_PROFIT') {
        const st = parseInt(dialog.querySelector('#ind-set-halv-start')?.value);
        const en = parseInt(dialog.querySelector('#ind-set-halv-end')?.value);
        const dca = parseInt(dialog.querySelector('#ind-set-halv-dca')?.value);
        if (!isNaN(st)) p.profitStartWeeks = st;
        if (!isNaN(en)) p.profitEndWeeks = en;
        if (!isNaN(dca)) p.dcaWeeks = dca;
      } else if (type === 'MM_SESSION_LOCK') {
        const lm = parseInt(dialog.querySelector('#ind-set-mm-lock')?.value, 10);
        const md = dialog.querySelector('#ind-set-mm-mode')?.value;
        const tr = parseFloat(dialog.querySelector('#ind-set-mm-r')?.value);
        const tk = parseFloat(dialog.querySelector('#ind-set-mm-tick')?.value);
        const tz = (dialog.querySelector('#ind-set-mm-tz')?.value || '').trim();
        p.lockMinutes = [30, 60, 90].includes(lm) ? lm : 60;
        p.lockWindowMode = md === 'extreme_bar' ? 'extreme_bar' : 'confirm_bar';
        if (!isNaN(tr) && tr >= 0.25) p.targetR = tr;
        if (!isNaN(tk) && tk > 0) p.tickBuffer = tk;
        if (tz) p.timezone = tz;
        p.showSessions = !!dialog.querySelector('#ind-set-mm-sess')?.checked;
        p.showTradeLines = !!dialog.querySelector('#ind-set-mm-lines')?.checked;
        p.showHud = !!dialog.querySelector('#ind-set-mm-hud')?.checked;
      } else if (type === 'SENTIMENT_EXTREME') {
        const l = parseInt(dialog.querySelector('#ind-set-se-len')?.value);
        const rsiL = parseInt(dialog.querySelector('#ind-set-se-rsi')?.value);
        const bl = parseInt(dialog.querySelector('#ind-set-se-blood')?.value);
        const tl = parseInt(dialog.querySelector('#ind-set-se-tattoo')?.value);
        const wick = dialog.querySelector('#ind-set-se-wick')?.checked;
        const main = dialog.querySelector('#ind-set-se-main')?.checked;
        if (!isNaN(l)) p.length = l;
        if (!isNaN(rsiL)) p.rsiLength = rsiL;
        if (!isNaN(bl)) p.bloodLevel = bl;
        if (!isNaN(tl)) p.tattooLevel = tl;
        if (wick !== undefined) p.wickConfirm = wick;
        if (main !== undefined) p.showOnMainChart = main;
      } else if (type === 'BTC_LTH_INFLATION') {
        const sm = parseInt(dialog.querySelector('#ind-set-lth-smooth')?.value, 10);
        const nom = parseInt(dialog.querySelector('#ind-set-lth-nomsma')?.value, 10);
        const col = sanitizeHexColor(dialog.querySelector('#ind-set-lth-color')?.value, '#f97316');
        const showNom = dialog.querySelector('#ind-set-lth-nominal')?.checked;
        const showAcc = dialog.querySelector('#ind-set-lth-accum')?.checked;
        if (!isNaN(sm) && sm >= 7 && sm <= 730) p.smoothDays = sm;
        if (!isNaN(nom) && nom >= 1 && nom <= 90) p.nominalSmaDays = nom;
        p.color = col; ind.color = col;
        if (showNom !== undefined) p.showNominal = showNom;
        if (showAcc !== undefined) p.showAccum = showAcc;
      } else if (type === 'BUFFETT_VALUE') {
        const md = dialog.querySelector('#ind-set-bv-model')?.value;
        const mos = parseFloat(dialog.querySelector('#ind-set-bv-mos')?.value);
        const ov = parseFloat(dialog.querySelector('#ind-set-bv-ov')?.value);
        if (md) p.model = md;
        if (!isNaN(mos) && mos >= 5 && mos <= 60) p.marginOfSafetyPct = mos;
        if (!isNaN(ov) && ov >= 10 && ov <= 150) p.overvaluedPct = ov;
        p.requireQualityGuard = !!dialog.querySelector('#ind-set-bv-qual')?.checked;
        p.requireTechConfirm = !!dialog.querySelector('#ind-set-bv-tech')?.checked;
        p.showZones = !!dialog.querySelector('#ind-set-bv-zones')?.checked;
        p.showHud = !!dialog.querySelector('#ind-set-bv-hud')?.checked;
      } else if (type === 'STOCK_VALUATION') {
        const pm = dialog.querySelector('#ind-set-sv-metric')?.value;
        const lb = parseInt(dialog.querySelector('#ind-set-sv-lb')?.value, 10);
        if (pm) p.primaryMetric = pm;
        if (!isNaN(lb) && lb >= 20 && lb <= 500) p.bandLookback = lb;
        p.showSecondaryPb = !!dialog.querySelector('#ind-set-sv-pb')?.checked;
        p.showBands = !!dialog.querySelector('#ind-set-sv-bands')?.checked;
      } else if (type === 'BUFFETT_MOAT') {
        const st = parseInt(dialog.querySelector('#ind-set-bm-strong')?.value, 10);
        const wk = parseInt(dialog.querySelector('#ind-set-bm-weak')?.value, 10);
        if (!isNaN(st) && st >= 50 && st <= 95) p.strongMoatLevel = st;
        if (!isNaN(wk) && wk >= 15 && wk <= 55) p.weakMoatLevel = wk;
        p.showRoe = !!dialog.querySelector('#ind-set-bm-roe')?.checked;
        p.showFcfYield = !!dialog.querySelector('#ind-set-bm-fcf')?.checked;
      } else if (type === 'MACRO_BUFFETT') {
        const md = dialog.querySelector('#ind-set-mb-mode')?.value;
        const sm = parseInt(dialog.querySelector('#ind-set-mb-sma')?.value, 10);
        if (md) {
          p.mode = md;
          p.undervaluedLevel = md === 'detrended' ? -15 : 85;
          p.overvaluedLevel = md === 'detrended' ? 15 : 145;
        }
        if (!isNaN(sm) && sm >= 2 && sm <= 200) p.smaLength = sm;
      } else if (type === 'MTF_EMA') {
        const per = parseInt(dialog.querySelector('#ind-set-period')?.value);
        const htf = dialog.querySelector('#ind-set-highertf')?.value;
        const rawCol = dialog.querySelector('#ind-set-color')?.value;
        const w = parseInt(dialog.querySelector('#ind-set-width')?.value);
        if (!isNaN(per)) p.period = per;
        if (htf) p.higherTF = htf;
        if (rawCol) { const col = sanitizeHexColor(rawCol, '#f59e0b'); p.color = col; ind.color = col; }
        if (!isNaN(w)) { p.width = w; ind.width = w; ind.lineWidth = w; }
        getHigherTfCandlesSync(targetPane.options.symbol, p.higherTF, () => targetPane.render());
      } else if (type === 'MTF_RSI') {
        const per = parseInt(dialog.querySelector('#ind-set-period')?.value);
        const htf = dialog.querySelector('#ind-set-highertf')?.value;
        const ob = parseInt(dialog.querySelector('#ind-set-ob')?.value);
        const os = parseInt(dialog.querySelector('#ind-set-os')?.value);
        const rawCol = dialog.querySelector('#ind-set-color')?.value;
        const w = parseInt(dialog.querySelector('#ind-set-width')?.value);
        if (!isNaN(per)) p.period = per;
        if (htf) p.higherTF = htf;
        if (!isNaN(ob)) p.overbought = ob;
        if (!isNaN(os)) p.oversold = os;
        if (rawCol) { const col = sanitizeHexColor(rawCol, '#a78bfa'); p.color = col; ind.color = col; }
        if (!isNaN(w)) { p.width = w; ind.width = w; ind.lineWidth = w; }
        getHigherTfCandlesSync(targetPane.options.symbol, p.higherTF, () => targetPane.render());
      } else if (type === 'MTF_RADAR') {
        const rawTfs = (dialog.querySelector('#ind-set-radar-tfs')?.value || '')
          .split(',')
          .map(s => normalizeTimeframe(s.trim()))
          .filter(Boolean);
        if (rawTfs.length > 0) {
          p.timeframes = Array.from(new Set(rawTfs)).slice(0, 8);
          p.timeframes.forEach(tf => {
            getHigherTfCandlesSync(targetPane.options.symbol, tf, () => {
              if (typeof targetPane.invalidateIndicatorCache === 'function') targetPane.invalidateIndicatorCache();
              targetPane.render();
            });
          });
        }
      } else if (type === 'SUPERTREND') {
        const per = parseInt(dialog.querySelector('#ind-set-st-period')?.value);
        const fac = parseFloat(dialog.querySelector('#ind-set-st-factor')?.value);
        if (!isNaN(per)) { p.atrPeriod = per; p.period = per; }
        if (!isNaN(fac)) { p.factor = fac; p.mult = fac; }
      } else if (type === 'APEX_CYCLE') {
        const fast = parseInt(dialog.querySelector('#ind-set-apex-fast')?.value);
        const slow = parseInt(dialog.querySelector('#ind-set-apex-slow')?.value);
        const macroRaw = dialog.querySelector('#ind-set-apex-macro')?.value?.trim();
        const lTrail = parseFloat(dialog.querySelector('#ind-set-apex-ltrail')?.value);
        const eTrail = parseFloat(dialog.querySelector('#ind-set-apex-etrail')?.value);
        const eRsi = parseInt(dialog.querySelector('#ind-set-apex-ersi')?.value);
        const sTrail = parseFloat(dialog.querySelector('#ind-set-apex-strail')?.value);
        const hmaL = parseInt(dialog.querySelector('#ind-set-apex-hma')?.value);
        const feePctVal = parseFloat(dialog.querySelector('#ind-set-apex-fee')?.value);
        const shortMode = dialog.querySelector('#ind-set-apex-shortmode')?.value;
        const showEmas = dialog.querySelector('#ind-set-apex-showemas')?.checked;
        const showHud = dialog.querySelector('#ind-set-apex-showhud')?.checked;
        const showTradeLines = dialog.querySelector('#ind-set-apex-tradelines')?.checked;
        if (!isNaN(fast)) p.fastLen = fast;
        if (!isNaN(slow)) p.slowLen = slow;
        if (macroRaw) {
          const macro = parseInt(macroRaw);
          if (!isNaN(macro)) p.macroLen = macro;
        } else {
          delete p.macroLen;
        }
        if (!isNaN(lTrail)) p.longTrail = lTrail;
        if (!isNaN(eTrail)) p.euphoriaTrail = eTrail;
        if (!isNaN(eRsi)) p.euphoriaRsi = eRsi;
        if (!isNaN(sTrail)) p.shortTrail = sTrail;
        if (!isNaN(hmaL)) p.hmaLen = hmaL;
        if (!isNaN(feePctVal)) p.feePct = feePctVal;
        if (shortMode === 'both') p.allowShort = true;
        else if (shortMode === 'long') p.allowShort = false;
        else if (shortMode === 'auto') delete p.allowShort;
        if (showEmas !== undefined) p.showEmas = showEmas;
        if (showHud !== undefined) p.showStatsHud = showHud;
        if (showTradeLines !== undefined) p.showTradeLines = showTradeLines;
      } else if (type === 'BTC_MACD_TRAIL') {
        const fast = parseInt(dialog.querySelector('#ind-set-btcm-fast')?.value, 10);
        const slow = parseInt(dialog.querySelector('#ind-set-btcm-slow')?.value, 10);
        const sig = parseInt(dialog.querySelector('#ind-set-btcm-sig')?.value, 10);
        const trail = parseFloat(dialog.querySelector('#ind-set-btcm-trail')?.value);
        if (!isNaN(fast)) p.fast = Math.max(2, fast);
        if (!isNaN(slow)) p.slow = Math.max(p.fast + 1, slow);
        if (!isNaN(sig)) p.signal = Math.max(2, sig);
        if (!isNaN(trail)) p.trailPct = Math.max(0, Math.min(50, trail));
        p.showHud = !!dialog.querySelector('#ind-set-btcm-hud')?.checked;
        p.showTradeLines = !!dialog.querySelector('#ind-set-btcm-lines')?.checked;
      } else if (type === 'BTC_OBV_TREND') {
        const len = parseInt(dialog.querySelector('#ind-set-btco-len')?.value, 10);
        const trail = parseFloat(dialog.querySelector('#ind-set-btco-trail')?.value);
        if (!isNaN(len)) p.emaLength = Math.max(3, len);
        if (!isNaN(trail)) p.trailPct = Math.max(0, Math.min(50, trail));
        p.allowShort = !!dialog.querySelector('#ind-set-btco-short')?.checked;
        p.showHud = !!dialog.querySelector('#ind-set-btco-hud')?.checked;
      } else if (type === 'BTC_SMA50_CROSS') {
        const len = parseInt(dialog.querySelector('#ind-set-btcs-len')?.value, 10);
        const trail = parseFloat(dialog.querySelector('#ind-set-btcs-trail')?.value);
        if (!isNaN(len)) p.length = Math.max(2, len);
        if (!isNaN(trail)) p.trailPct = Math.max(0, Math.min(50, trail));
        p.allowShort = !!dialog.querySelector('#ind-set-btcs-short')?.checked;
        p.showHud = !!dialog.querySelector('#ind-set-btcs-hud')?.checked;
      } else if (type === 'LIQUIDITY_MAP') {
        const modeVal = dialog.querySelector('#ind-set-liq-mode')?.value;
        const levelsVal = parseInt(dialog.querySelector('#ind-set-liq-levels')?.value);
        const tierVal = dialog.querySelector('#ind-set-liq-tier')?.value;
        const lookbackVal = parseInt(dialog.querySelector('#ind-set-liq-lookback')?.value);
        const voidsVal = dialog.querySelector('#ind-set-liq-voids')?.checked;
        const hudVal = dialog.querySelector('#ind-set-liq-hud')?.checked;
        if (modeVal) p.displayMode = modeVal;
        if (!isNaN(levelsVal)) p.maxLevels = Math.max(1, Math.min(10, levelsVal));
        if (tierVal) p.leverageTier = tierVal;
        if (!isNaN(lookbackVal)) p.lookbackBars = Math.max(30, Math.min(500, lookbackVal));
        if (voidsVal !== undefined) p.showVoids = voidsVal;
        if (hudVal !== undefined) p.showHud = hudVal;
      } else if (type === 'EMA21_DIV') {
        const modeVal = dialog.querySelector('#ind-set-ema21-mode')?.value;
        const lenVal = parseInt(dialog.querySelector('#ind-set-ema21-len')?.value, 10);
        const pctVal = parseFloat(dialog.querySelector('#ind-set-ema21-pct')?.value);
        const dropVal = parseFloat(dialog.querySelector('#ind-set-ema21-drop')?.value);
        const lbVal = parseInt(dialog.querySelector('#ind-set-ema21-lb')?.value, 10);
        const tp1Val = dialog.querySelector('#ind-set-ema21-tp1')?.checked;
        const glowVal = dialog.querySelector('#ind-set-ema21-glow')?.checked;
        const hudVal = dialog.querySelector('#ind-set-ema21-hud')?.checked;
        if (modeVal) {
          p.signalMode = modeVal;
          p.showBuySignals = (modeVal === 'both' || modeVal === 'buy');
        }
        if (!isNaN(lenVal)) p.emaLength = Math.max(5, Math.min(200, lenVal));
        if (!isNaN(pctVal)) p.extremePercentile = Math.max(60, Math.min(99, pctVal));
        if (!isNaN(dropVal)) p.minDivDropPct = Math.max(5, Math.min(60, dropVal));
        if (!isNaN(lbVal)) p.lookback = Math.max(40, Math.min(400, lbVal));
        if (tp1Val !== undefined) p.showTp1 = tp1Val;
        if (glowVal !== undefined) p.showGlow = glowVal;
        if (hudVal !== undefined) p.showHud = hudVal;
      } else if (type === 'SMC_PRO') {
        const sw = parseInt(dialog.querySelector('#ind-set-smc-swing')?.value, 10);
        const mo = parseInt(dialog.querySelector('#ind-set-smc-ob')?.value, 10);
        const mf = parseInt(dialog.querySelector('#ind-set-smc-fvg')?.value, 10);
        const sob = dialog.querySelector('#ind-set-smc-show-ob')?.checked;
        const sfvg = dialog.querySelector('#ind-set-smc-show-fvg')?.checked;
        const sstr = dialog.querySelector('#ind-set-smc-show-str')?.checked;
        const shud = dialog.querySelector('#ind-set-smc-hud')?.checked;
        if (!isNaN(sw)) p.swingLength = Math.max(2, Math.min(20, sw));
        if (!isNaN(mo)) p.maxOb = Math.max(1, Math.min(12, mo));
        if (!isNaN(mf)) p.maxFvg = Math.max(1, Math.min(15, mf));
        if (sob !== undefined) p.showOb = sob;
        if (sfvg !== undefined) p.showFvg = sfvg;
        if (sstr !== undefined) p.showStructure = sstr;
        if (shud !== undefined) p.showHud = shud;
      } else if (type === 'ANCHORED_VWAP') {
        const lb = parseInt(dialog.querySelector('#ind-set-avwap-lb')?.value, 10);
        const mode = dialog.querySelector('#ind-set-avwap-mode')?.value;
        const bands = dialog.querySelector('#ind-set-avwap-bands')?.checked;
        const hud = dialog.querySelector('#ind-set-avwap-hud')?.checked;
        if (!isNaN(lb)) p.lookback = Math.max(30, Math.min(400, lb));
        if (mode) p.anchorMode = mode;
        if (bands !== undefined) p.showBands = bands;
        if (hud !== undefined) p.showHud = hud;
      } else if (type === 'CVD_ABSORPTION') {
        const len = parseInt(dialog.querySelector('#ind-set-cvd-len')?.value, 10);
        const mainCh = dialog.querySelector('#ind-set-cvd-main')?.checked;
        if (!isNaN(len)) p.emaLength = Math.max(5, Math.min(100, len));
        if (mainCh !== undefined) p.showOnMainChart = mainCh;
      } else if (type === 'VOL_SQUEEZE') {
        const len = parseInt(dialog.querySelector('#ind-set-sqz-len')?.value, 10);
        const bb = parseFloat(dialog.querySelector('#ind-set-sqz-bb')?.value);
        const kc = parseFloat(dialog.querySelector('#ind-set-sqz-kc')?.value);
        const mainCh = dialog.querySelector('#ind-set-sqz-main')?.checked;
        if (!isNaN(len)) p.length = Math.max(8, Math.min(60, len));
        if (!isNaN(bb)) p.bbMult = Math.max(0.5, Math.min(4.0, bb));
        if (!isNaN(kc)) p.kcMult = Math.max(0.5, Math.min(4.0, kc));
        if (mainCh !== undefined) p.showOnMainChart = mainCh;
      } else if (type === 'MC_A') {
        const rib = dialog.querySelector('#ind-set-mca-ribbon')?.checked;
        const hud = dialog.querySelector('#ind-set-mca-hud')?.checked;
        if (rib !== undefined) p.showRibbon = rib;
        if (hud !== undefined) p.showHud = hud;
      } else if (type === 'MC_B') {
        const ch = parseInt(dialog.querySelector('#ind-set-mcb-ch')?.value, 10);
        const avg = parseInt(dialog.querySelector('#ind-set-mcb-avg')?.value, 10);
        const ma = parseInt(dialog.querySelector('#ind-set-mcb-ma')?.value, 10);
        const mfi = parseInt(dialog.querySelector('#ind-set-mcb-mfi')?.value, 10);
        const mainCh = dialog.querySelector('#ind-set-mcb-main')?.checked;
        if (!isNaN(ch)) p.wtChannelLen = Math.max(3, Math.min(30, ch));
        if (!isNaN(avg)) p.wtAvgLen = Math.max(3, Math.min(40, avg));
        if (!isNaN(ma)) p.wtMaLen = Math.max(2, Math.min(15, ma));
        if (!isNaN(mfi)) p.mfiLen = Math.max(14, Math.min(150, mfi));
        if (mainCh !== undefined) p.showOnMainChart = mainCh;
      } else if (type === 'MC_SR') {
        const piv = parseInt(dialog.querySelector('#ind-set-mcsr-pivot')?.value, 10);
        const hud = dialog.querySelector('#ind-set-mcsr-hud')?.checked;
        if (!isNaN(piv)) p.pivotLen = Math.max(3, Math.min(40, piv));
        if (hud !== undefined) p.showHud = hud;
      } else if (type === 'MC_DBSI') {
        const hud = dialog.querySelector('#ind-set-mcdbsi-hud')?.checked;
        if (hud !== undefined) p.showHud = hud;
      } else if (type === 'ICHIMOKU') {
        const c = parseInt(dialog.querySelector('#ind-set-ichi-conv')?.value);
        const b = parseInt(dialog.querySelector('#ind-set-ichi-base')?.value);
        const s = parseInt(dialog.querySelector('#ind-set-ichi-span')?.value);
        const d = parseInt(dialog.querySelector('#ind-set-ichi-disp')?.value);
        if (!isNaN(c)) { p.conversionPeriods = c; p.convPeriod = c; }
        if (!isNaN(b)) { p.basePeriods = b; p.basePeriod = b; }
        if (!isNaN(s)) { p.spanPeriods = s; p.spanBPeriod = s; }
        if (!isNaN(d)) p.displacement = d;
      } else if (type === 'SAR') {
        const st = parseFloat(dialog.querySelector('#ind-set-sar-step')?.value);
        const mst = parseFloat(dialog.querySelector('#ind-set-sar-max')?.value);
        if (!isNaN(st)) p.step = st;
        if (!isNaN(mst)) p.maxStep = mst;
      } else if (type === 'PIVOTS') {
        const pt = dialog.querySelector('#ind-set-piv-type')?.value;
        const tf = dialog.querySelector('#ind-set-piv-tf')?.value;
        if (pt) p.type = pt;
        if (tf) p.timeframe = tf;
      } else if (type === 'STOCH') {
        const per = parseInt(dialog.querySelector('#ind-set-stoch-k')?.value);
        const k = parseInt(dialog.querySelector('#ind-set-stoch-ksm')?.value);
        const d = parseInt(dialog.querySelector('#ind-set-stoch-dsm')?.value);
        if (!isNaN(per)) { p.period = per; p.kPeriod = per; }
        if (!isNaN(k)) { p.smoothK = k; p.smooth = k; }
        if (!isNaN(d)) { p.smoothD = d; p.dPeriod = d; }
      } else if (type === 'KDJ') {
        const per = parseInt(dialog.querySelector('#ind-set-kdj-period')?.value);
        const sig = parseInt(dialog.querySelector('#ind-set-kdj-signal')?.value);
        const ob = parseFloat(dialog.querySelector('#ind-set-kdj-ob')?.value);
        const os = parseFloat(dialog.querySelector('#ind-set-kdj-os')?.value);
        const bgEl = dialog.querySelector('#ind-set-kdj-bg');
        const kCol = sanitizeHexColor(dialog.querySelector('#ind-set-kdj-kcol')?.value, '#f97316');
        const dCol = sanitizeHexColor(dialog.querySelector('#ind-set-kdj-dcol')?.value, '#84cc16');
        const jCol = sanitizeHexColor(dialog.querySelector('#ind-set-kdj-jcol')?.value, '#d946ef');
        if (!isNaN(per)) { p.period = per; p.length = per; }
        if (!isNaN(sig)) { p.signal = sig; p.smooth = sig; }
        if (!isNaN(ob)) p.overbought = ob;
        if (!isNaN(os)) p.oversold = os;
        if (bgEl) p.showBg = !!bgEl.checked;
        p.kColor = kCol;
        p.dColor = dCol;
        p.jColor = jCol;
      } else if (type === 'EMA_CROSS') {
        const f = parseInt(dialog.querySelector('#ind-set-cross-fast')?.value);
        const s = parseInt(dialog.querySelector('#ind-set-cross-slow')?.value);
        if (!isNaN(f)) p.fast = f;
        if (!isNaN(s)) p.slow = s;
      } else {
        const lenInput = dialog.querySelector('#ind-set-length');
        if (lenInput) {
          const val = parseInt(lenInput.value);
          if (!isNaN(val)) {
            p.length = val;
            p.period = val;
            ind.length = val;
            ind.period = val;
          }
        }
        if (type === 'KELTNER') {
          const atrInput = dialog.querySelector('#ind-set-keltner-atr');
          if (atrInput) {
            const val = parseInt(atrInput.value);
            if (!isNaN(val)) p.atrPeriod = val;
          }
        }
        const multInput = dialog.querySelector('#ind-set-mult');
        if (multInput) {
          const val = parseFloat(multInput.value);
          if (!isNaN(val)) p.mult = val;
        }
        const colInput = dialog.querySelector('#ind-set-color');
        if (colInput) {
          const safeCol = sanitizeHexColor(colInput.value, sanitizeHexColor(p.color || ind.color, '#3b82f6'));
          p.color = safeCol;
          ind.color = safeCol;
        }
        const widthSelect = dialog.querySelector('#ind-set-width');
        if (widthSelect) {
          const w = parseInt(widthSelect.value);
          p.width = w;
          ind.width = w;
          ind.lineWidth = w;
        }
      }

      close();
      targetPane._indCache = { key: '', closes: null, overlays: new Map(), subpanes: new Map(), vpvr: null, vpvrKey: '' };
      targetPane.render();
      if (targetPane.onIndicatorsUpdated) {
        targetPane.onIndicatorsUpdated(targetPane.indicators);
      }
      saveWorkspacePanesState();
      showToast(`${indName} პარამეტრები განახლდა`, 'success');
    });
  }

  function getTickDecimals(tick) {
    if (!tick || !Number.isFinite(tick) || tick <= 0) return 2;
    if (tick >= 1) return 0;
    const s = tick.toExponential();
    const match = s.match(/e-(\d+)/i);
    if (match) return Math.min(8, parseInt(match[1], 10));
    const parts = String(tick).split('.');
    return parts[1] ? Math.min(8, parts[1].length) : 2;
  }

  function getPriceDecimals(price, tickVal) {
    const tick = (tickVal && tickVal !== 'auto') ? parseFloat(tickVal) : null;
    if (tick && Number.isFinite(tick) && tick > 0) {
      const tDec = getTickDecimals(tick);
      if (price >= 100 && tDec === 0) return 0;
      return Math.max(tDec, price < 1 ? 4 : 2);
    }
    if (!price || !Number.isFinite(price)) return 2;
    if (price < 0.001) return 6;
    if (price < 0.05) return 5;
    if (price < 1) return 4;
    if (price < 20) return 3;
    return 2;
  }

  function fillOrderbookPriceToInputs(price, nativeTick = null) {
    const dec = getPriceDecimals(price, nativeTick);
    const pStr = typeof price === 'number' ? price.toFixed(dec) : String(price);
    const orderPriceInput = document.getElementById('order-entry-price');
    if (orderPriceInput) {
      orderPriceInput.value = pStr;
      const orderTypeSelect = document.getElementById('order-type');
      if (orderTypeSelect) orderTypeSelect.value = 'LIMIT';
    }
    const alertPriceInput = document.getElementById('alert-price');
    if (alertPriceInput) {
      alertPriceInput.value = pStr;
    }
    showToast(`ფასი $${pStr} გადატანილია ორდერისა და ალერტის ველებში`, 'info', 1800);
  }

  let _smoothedImbalanceRatio = null;
  let _lastObSymbol = null;
  const _prevObRowUsd = new Map();

  function buildNiceTickSteps(minTick, maxTick) {
    const steps = [];
    const safeMin = Math.max(minTick || 1e-6, 1e-8);
    const safeMax = Math.max(maxTick || safeMin * 1000, safeMin * 10);
    const startExp = Math.floor(Math.log10(safeMin)) - 1;
    const endExp = Math.ceil(Math.log10(safeMax)) + 1;
    const bases = [1, 2, 2.5, 5];
    for (let exp = startExp; exp <= endExp; exp++) {
      const pow = Math.pow(10, exp);
      for (const b of bases) {
        const val = parseFloat((b * pow).toPrecision(6));
        if (val + 1e-12 >= safeMin && val <= safeMax * 1.5) {
          steps.push(val);
        }
      }
    }
    return steps;
  }

  function getAutoTickSize(midPrice, rawBids = [], rawAsks = [], nativeTick = null, targetRows = 14) {
    if (!midPrice || midPrice <= 0) return nativeTick || 1;
    const minTick = Math.max(nativeTick || (midPrice < 1 ? 0.00001 : 0.01), 1e-8);
    const bidSpan = rawBids.length > 1 ? Math.abs(rawBids[0].price - rawBids[rawBids.length - 1].price) : 0;
    const askSpan = rawAsks.length > 1 ? Math.abs(rawAsks[rawAsks.length - 1].price - rawAsks[0].price) : 0;
    const validSpan = (bidSpan > 0 && askSpan > 0) ? Math.min(bidSpan, askSpan) : Math.max(bidSpan, askSpan);

    if (validSpan > 0) {
      const ideal = Math.max(minTick, validSpan / Math.max(8, targetRows));
      const steps = buildNiceTickSteps(minTick, Math.max(ideal * 4, minTick * 100));
      let bestStep = steps.length > 0 ? steps[0] : minTick;
      for (let i = 0; i < steps.length; i++) {
        if ((validSpan / steps[i]) >= targetRows) {
          bestStep = steps[i];
        } else {
          break;
        }
      }
      return bestStep;
    }

    if (midPrice >= 10000) return Math.max(minTick, 5);
    if (midPrice >= 1000) return Math.max(minTick, 1);
    if (midPrice >= 100) return Math.max(minTick, 0.25);
    if (midPrice >= 10) return Math.max(minTick, 0.05);
    if (midPrice >= 1) return Math.max(minTick, 0.01);
    if (midPrice >= 0.1) return Math.max(minTick, 0.001);
    return Math.max(minTick, 0.0001);
  }

  function syncObTickOptions(symbol, midPrice, nativeTick, rawBids, rawAsks) {
    const select = document.getElementById('ob-tick-group');
    if (!select) return;
    const scopeKey = `${symbol}:${state.obVenue}`;
    if (state.obTickSymbol === scopeKey && select.options.length > 2) return;

    const lastColon = state.obTickSymbol ? state.obTickSymbol.lastIndexOf(':') : -1;
    const prevSymbolOnly = lastColon > 0 ? state.obTickSymbol.slice(0, lastColon) : null;
    if (prevSymbolOnly && prevSymbolOnly !== symbol) {
      state.obTickSize = 'auto';
    }
    state.obTickSymbol = scopeKey;

    const minTick = Math.max(nativeTick || (midPrice < 1 ? 0.00001 : 0.01), 1e-8);
    const autoTick = getAutoTickSize(midPrice, rawBids, rawAsks, minTick, 14);
    const startSearch = Math.max(minTick, autoTick / 50);
    const endSearch = Math.max(autoTick * 10, minTick * 100);
    const candidateSteps = buildNiceTickSteps(startSearch, endSearch);

    const picked = [minTick];
    for (const st of candidateSteps) {
      if (st > picked[picked.length - 1] * 1.6) {
        picked.push(st);
      }
      if (picked.length >= 9) break;
    }
    if (!picked.includes(autoTick)) {
      picked.push(autoTick);
      picked.sort((a, b) => a - b);
    }

    select.innerHTML = '';
    const autoOpt = document.createElement('option');
    autoOpt.value = 'auto';
    autoOpt.textContent = `Auto (${autoTick})`;
    select.appendChild(autoOpt);

    for (const val of picked) {
      const opt = document.createElement('option');
      opt.value = String(val);
      opt.textContent = String(val);
      select.appendChild(opt);
    }

    if (state.obTickSize !== 'auto' && Array.from(select.options).some(o => o.value === String(state.obTickSize))) {
      select.value = String(state.obTickSize);
    } else {
      state.obTickSize = 'auto';
      select.value = 'auto';
    }
  }

  function formatObPrice(p, tickVal) {
    if (typeof p !== 'number' || isNaN(p)) return '0.00';
    const dec = getPriceDecimals(p, tickVal);
    if (p >= 1000) {
      return p.toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec });
    }
    return p.toFixed(dec);
  }

  function formatObQty(q) {
    if (typeof q !== 'number' || isNaN(q)) return '0.00';
    if (q >= 1e6) return `${(q / 1e6).toFixed(2)}M`;
    if (q >= 1000) return q.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    if (q >= 10) return q.toFixed(2);
    if (q >= 1) return q.toFixed(3);
    return q.toFixed(4);
  }

  function formatUsdShort(v) {
    if (typeof v !== 'number' || isNaN(v)) return '$0';
    if (v >= 1e9) return `$${(v / 1e9).toFixed(2)}B`;
    if (v >= 1e6) return `$${(v / 1e6).toFixed(2)}M`;
    if (v >= 1e3) return `$${(v / 1e3).toFixed(1)}K`;
    return `$${Math.round(v)}`;
  }

  function getVenueOrderbookData(ob, venue) {
    const spotBids = (ob.bids || []).map(b => ({ price: b[0], qty: b[1], usd: b[0] * b[1] }));
    const spotAsks = (ob.asks || []).map(a => ({ price: a[0], qty: a[1], usd: a[0] * a[1] }));
    const fut = ob.futuresWalls;
    const hasFut = !!(fut && Array.isArray(fut.bids) && fut.bids.length > 0 && Array.isArray(fut.asks) && fut.asks.length > 0);

    if (venue === 'futures' && hasFut) {
      const rawBids = fut.bids.map(b => ({ price: b[0], qty: b[1], usd: b[0] * b[1] }));
      const rawAsks = fut.asks.map(a => ({ price: a[0], qty: a[1], usd: a[0] * a[1] }));
      return {
        rawBids,
        rawAsks,
        bestBid: fut.bestBid || rawBids[0]?.price || 0,
        bestAsk: fut.bestAsk || rawAsks[0]?.price || 0,
        sourceLabel: fut.source === 'BYBIT_FUTURES' ? 'BYBIT PERP' : 'PERP',
        pillClass: 'perp',
        nativeTick: detectNativeTick(fut.bids, fut.asks)
      };
    }

    if (venue === 'all' && hasFut) {
      const spotBestBid = ob.bestBid || spotBids[0]?.price || 0;
      const spotBestAsk = ob.bestAsk || spotAsks[0]?.price || 0;
      const spotMid = (spotBestBid && spotBestAsk) ? ((spotBestBid + spotBestAsk) / 2) : (spotBestBid || spotBestAsk);
      const futBestBid = fut.bestBid || fut.bids[0]?.[0] || spotBestBid;
      const futBestAsk = fut.bestAsk || fut.asks[0]?.[0] || spotBestAsk;
      const futMid = (futBestBid && futBestAsk) ? ((futBestBid + futBestAsk) / 2) : spotMid;
      // Align futures levels by spot-perp basis so combined book never crosses spread
      const basis = (spotMid > 0 && futMid > 0) ? (spotMid - futMid) : 0;
      const nTick = ob.nativeTick || 0.01;

      const mergeSide = (spotList, futRawList, isAsk) => {
        const map = new Map();
        for (const item of spotList) {
          const key = item.price.toFixed(8);
          map.set(key, { price: item.price, qty: item.qty, usd: item.usd });
        }
        for (const f of futRawList) {
          let p = f[0] + basis;
          if (nTick > 0) {
            p = Math.round(p / nTick) * nTick;
          }
          if (isAsk && spotBestAsk > 0 && p < spotBestAsk) p = spotBestAsk;
          if (!isAsk && spotBestBid > 0 && p > spotBestBid) p = spotBestBid;
          const q = f[1];
          const key = p.toFixed(8);
          if (!map.has(key)) map.set(key, { price: p, qty: 0, usd: 0 });
          const e = map.get(key);
          e.qty += q;
          e.usd += p * q;
        }
        return Array.from(map.values()).sort((a, b) => isAsk ? a.price - b.price : b.price - a.price);
      };
      const rawBids = mergeSide(spotBids, fut.bids, false);
      const rawAsks = mergeSide(spotAsks, fut.asks, true);
      const bestBid = rawBids[0]?.price || spotBestBid;
      const bestAsk = rawAsks[0]?.price || spotBestAsk;
      return {
        rawBids,
        rawAsks,
        bestBid,
        bestAsk,
        sourceLabel: 'SPOT+PERP',
        pillClass: 'all',
        nativeTick: nTick
      };
    }

    const src = ob.source || 'SPOT';
    const isSynth = src === 'SYNTHETIC';
    const isPerpSrc = src.includes('FUTURES');
    return {
      rawBids: spotBids,
      rawAsks: spotAsks,
      bestBid: ob.bestBid || spotBids[0]?.price || 0,
      bestAsk: ob.bestAsk || spotAsks[0]?.price || 0,
      sourceLabel: isSynth ? 'SYNTH' : (isPerpSrc ? 'PERP' : (src === 'BYBIT' ? 'BYBIT' : 'SPOT')),
      pillClass: isSynth ? 'synth' : (isPerpSrc ? 'perp' : ''),
      nativeTick: ob.nativeTick || 0.01
    };
  }

  function renderOrderbookDepthCanvas(rawBids, rawAsks, midPrice, nativeTick) {
    const canvas = document.getElementById('ob-depth-canvas');
    if (!canvas || !rawBids || !rawAsks || rawBids.length === 0 || rawAsks.length === 0) return;
    const rect = canvas.getBoundingClientRect();
    const width = rect.width || 280;
    const height = rect.height || 92;
    const dpr = window.devicePixelRatio || 1;

    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }
    const ctx = canvas.getContext('2d');
    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, width, height);

    // Symmetric depth range around midPrice using deep levels
    const bidsFull = rawBids.slice(0, 300);
    const asksFull = rawAsks.slice(0, 300);
    const maxBidDist = bidsFull.length > 0 ? Math.max(0, midPrice - bidsFull[bidsFull.length - 1].price) : 0;
    const maxAskDist = asksFull.length > 0 ? Math.max(0, asksFull[asksFull.length - 1].price - midPrice) : 0;
    const halfSpan = (maxBidDist > 0 && maxAskDist > 0)
      ? Math.min(maxBidDist, maxAskDist)
      : Math.max(maxBidDist, maxAskDist, midPrice * 0.01);

    if (halfSpan <= 0) {
      ctx.restore();
      return;
    }

    const minPrice = midPrice - halfSpan;
    const maxPrice = midPrice + halfSpan;
    const priceRange = maxPrice - minPrice;

    let cumB = 0;
    const depthBids = [];
    for (const b of bidsFull) {
      if (b.price < minPrice) break;
      cumB += b.usd;
      const qtySum = (depthBids.length > 0 ? depthBids[depthBids.length - 1].cumQty : 0) + b.qty;
      depthBids.push({ price: b.price, cumUsd: cumB, cumQty: qtySum });
    }

    let cumA = 0;
    const depthAsks = [];
    for (const a of asksFull) {
      if (a.price > maxPrice) break;
      cumA += a.usd;
      const qtySum = (depthAsks.length > 0 ? depthAsks[depthAsks.length - 1].cumQty : 0) + a.qty;
      depthAsks.push({ price: a.price, cumUsd: cumA, cumQty: qtySum });
    }

    const maxCum = Math.max(cumB, cumA, 1);
    const bottomY = height - 16;
    const topY = 6;
    const chartHeight = bottomY - topY;

    const xForPrice = p => Math.max(0, Math.min(width, ((p - minPrice) / priceRange) * width));
    const yForCum = c => bottomY - (c / maxCum) * chartHeight;

    canvas._depthData = { depthBids, depthAsks, minPrice, maxPrice, priceRange, midPrice, maxCum, nativeTick };

    if (!canvas._hasListeners) {
      canvas._hasListeners = true;
      const tooltip = document.getElementById('ob-depth-tooltip');
      canvas.addEventListener('pointermove', (e) => {
        const cRect = canvas.getBoundingClientRect();
        const mouseX = e.clientX - cRect.left;
        if (!canvas._depthData) return;
        const d = canvas._depthData;
        const hoverP = d.minPrice + (mouseX / cRect.width) * d.priceRange;

        const isBid = hoverP <= d.midPrice;
        const searchList = isBid ? d.depthBids : d.depthAsks;
        let closest = null;
        for (const pt of searchList) {
          if (!closest || Math.abs(pt.price - hoverP) < Math.abs(closest.price - hoverP)) {
            closest = pt;
          }
        }

        if (closest && tooltip) {
          const distPct = d.midPrice > 0 ? (((closest.price - d.midPrice) / d.midPrice) * 100) : 0;
          const distStr = `${distPct >= 0 ? '+' : ''}${distPct.toFixed(2)}%`;
          tooltip.style.display = 'block';
          const sideColor = isBid ? '#10b981' : '#ef4444';
          const sideText = isBid ? 'BID' : 'ASK';
          tooltip.innerHTML = `<span style="color: ${sideColor}; font-weight: 700;">${sideText}</span> $${formatObPrice(closest.price, d.nativeTick)} (${distStr}) · <strong>${formatUsdShort(closest.cumUsd)}</strong>`;
          const tipLeft = Math.min(Math.max(4, cRect.width - 195), Math.max(4, mouseX - 80));
          tooltip.style.left = `${tipLeft}px`;
          tooltip.style.top = '3px';
          canvas._hoveredPrice = closest.price;
          canvas._hoveredNativeTick = d.nativeTick;
        }
      });
      canvas.addEventListener('pointerleave', () => {
        if (tooltip) tooltip.style.display = 'none';
        canvas._hoveredPrice = null;
      });
      canvas.addEventListener('click', () => {
        if (canvas._hoveredPrice) {
          fillOrderbookPriceToInputs(canvas._hoveredPrice, canvas._hoveredNativeTick);
        }
      });
    }

    const midX = xForPrice(midPrice);

    // 1. Draw Bids Mountain Area (Green, left half)
    if (depthBids.length > 0) {
      ctx.beginPath();
      ctx.moveTo(midX, bottomY);
      ctx.lineTo(xForPrice(depthBids[0].price), yForCum(depthBids[0].cumUsd));
      for (let i = 1; i < depthBids.length; i++) {
        ctx.lineTo(xForPrice(depthBids[i].price), yForCum(depthBids[i].cumUsd));
      }
      ctx.lineTo(0, yForCum(depthBids[depthBids.length - 1].cumUsd));
      ctx.lineTo(0, bottomY);
      ctx.closePath();

      const gradBid = ctx.createLinearGradient(0, topY, 0, bottomY);
      gradBid.addColorStop(0, 'rgba(16, 185, 129, 0.45)');
      gradBid.addColorStop(1, 'rgba(16, 185, 129, 0.04)');
      ctx.fillStyle = gradBid;
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(midX, yForCum(depthBids[0].cumUsd));
      for (let i = 0; i < depthBids.length; i++) {
        ctx.lineTo(xForPrice(depthBids[i].price), yForCum(depthBids[i].cumUsd));
      }
      ctx.lineTo(0, yForCum(depthBids[depthBids.length - 1].cumUsd));
      ctx.strokeStyle = '#10b981';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    // 2. Draw Asks Mountain Area (Red, right half)
    if (depthAsks.length > 0) {
      ctx.beginPath();
      ctx.moveTo(midX, bottomY);
      ctx.lineTo(xForPrice(depthAsks[0].price), yForCum(depthAsks[0].cumUsd));
      for (let i = 1; i < depthAsks.length; i++) {
        ctx.lineTo(xForPrice(depthAsks[i].price), yForCum(depthAsks[i].cumUsd));
      }
      ctx.lineTo(width, yForCum(depthAsks[depthAsks.length - 1].cumUsd));
      ctx.lineTo(width, bottomY);
      ctx.closePath();

      const gradAsk = ctx.createLinearGradient(0, topY, 0, bottomY);
      gradAsk.addColorStop(0, 'rgba(239, 68, 68, 0.45)');
      gradAsk.addColorStop(1, 'rgba(239, 68, 68, 0.04)');
      ctx.fillStyle = gradAsk;
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(midX, yForCum(depthAsks[0].cumUsd));
      for (let i = 0; i < depthAsks.length; i++) {
        ctx.lineTo(xForPrice(depthAsks[i].price), yForCum(depthAsks[i].cumUsd));
      }
      ctx.lineTo(width, yForCum(depthAsks[depthAsks.length - 1].cumUsd));
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    // 3. Center Mid-Price Reference Line
    ctx.beginPath();
    ctx.setLineDash([3, 3]);
    ctx.moveTo(midX, topY);
    ctx.lineTo(midX, bottomY);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.setLineDash([]);

    // 4. Symmetric Axis Labels
    ctx.font = '9px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    ctx.fillStyle = '#64748b';
    ctx.textAlign = 'left';
    ctx.fillText(`$${formatObPrice(minPrice, nativeTick)}`, 4, height - 3);
    ctx.textAlign = 'center';
    ctx.fillText(`$${formatObPrice(midPrice, nativeTick)}`, midX, height - 3);
    ctx.textAlign = 'right';
    ctx.fillText(`$${formatObPrice(maxPrice, nativeTick)}`, width - 4, height - 3);

    ctx.restore();
  }

  async function createObQuickAlert(symbol, price, side, nativeTick) {
    const dec = getPriceDecimals(price, nativeTick);
    const pFormatted = parseFloat(price.toFixed(dec));
    const condition = side === 'ask' ? 'CROSS_ABOVE' : 'CROSS_BELOW';
    const sideTitle = side === 'ask' ? 'Ask Wall Break' : 'Bid Support Touch';
    try {
      await apiFetch('/api/alerts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          symbol,
          condition,
          targetPrice: pFormatted,
          message: `🧱 ${symbol} ${sideTitle} @ $${pFormatted}`,
          alertType: 'PRICE',
          repeatMode: 'ONCE',
          cooldownSec: 30,
          config: {}
        })
      });
      if (typeof playAudioPing === 'function') playAudioPing('order');
      showToast(`🔔 ალერტი დაყენდა: ${symbol} @ $${pFormatted}`, 'success', 2200);
      if (typeof loadAlerts === 'function') await loadAlerts();
      const activePane = state.panes[state.activeSlotIndex];
      if (activePane && activePane.orderbook) updateOrderbookUI(activePane.orderbook);
    } catch (err) {
      showToast('ალერტის შექმნა ვერ მოხერხდა', 'error');
    }
  }

  async function drawObLevelOnChart(symbol, price, side, usd, nativeTick) {
    const activePane = state.panes[state.activeSlotIndex];
    if (!activePane) return;
    const dec = getPriceDecimals(price, nativeTick);
    const pExact = parseFloat(price.toFixed(dec));
    const drw = {
      id: `drw_ob_${Date.now()}`,
      symbol,
      type: 'horizontal',
      toolType: 'horizontal',
      label: `OB ${side === 'bid' ? 'Bid' : 'Ask'} ${formatUsdShort(usd)}`,
      color: side === 'bid' ? '#10b981' : '#ef4444',
      lineWidth: 1.5,
      points: [{ time: 0, price: pExact }]
    };
    if (typeof activePane.setDrawings === 'function') {
      activePane.setDrawings([...(activePane.drawings || []), drw]);
    } else {
      activePane.drawings.push(drw);
      activePane.render();
    }
    try {
      await apiFetch('/api/drawings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(drw)
      });
      showToast(`📏 დონე $${pExact} დაიხაზა ჩარტზე`, 'success', 2000);
    } catch (err) {
      showToast('ხაზის შენახვა ვერ მოხერხდა', 'warn');
    }
  }

  function buildUserPriceMarkers(symbol, bidRows, askRows, effectiveTick) {
    const markers = new Map(); // key: `${side}:${priceKey}` -> array of { cls, text, title }
    const allItems = [];
    const trades = [...(state.openTrades || []), ...(state.pendingTrades || [])];
    for (const t of trades) {
      if (!t || (t.symbol || '').toUpperCase() !== symbol) continue;
      const entryP = parseFloat(t.entryPrice ?? t.entry_price ?? 0);
      const tpP = parseFloat(t.tpPrice ?? t.tp_price ?? t.takeProfit ?? 0);
      const slP = parseFloat(t.slPrice ?? t.sl_price ?? t.stopLoss ?? 0);
      if (entryP > 0) allItems.push({ price: entryP, cls: 'entry', text: '🎯', title: `Entry $${entryP}` });
      if (tpP > 0) allItems.push({ price: tpP, cls: 'tp', text: 'TP', title: `Take Profit $${tpP}` });
      if (slP > 0) allItems.push({ price: slP, cls: 'sl', text: 'SL', title: `Stop Loss $${slP}` });
    }
    for (const a of (state.alerts || [])) {
      if (!a || a.isTriggered || a.triggered || a.active === 0 || (a.symbol || '').toUpperCase() !== symbol) continue;
      const aType = String(a.alertType || a.alert_type || 'PRICE').toUpperCase();
      const targetP = parseFloat(a.targetPrice ?? a.target_price ?? 0);
      if (aType === 'PRICE' && targetP > 0) {
        allItems.push({ price: targetP, cls: 'alert', text: '🔔', title: a.message || `Alert $${targetP}` });
      }
    }
    if (allItems.length === 0) return markers;

    const maxDist = Math.max(effectiveTick * 1.5, 1e-8);
    for (const item of allItems) {
      let bestRow = null;
      let bestSide = null;
      let bestDiff = Infinity;
      for (const b of bidRows) {
        const diff = Math.abs(b.price - item.price);
        if (diff <= maxDist && diff < bestDiff) {
          bestDiff = diff;
          bestRow = b;
          bestSide = 'bid';
        }
      }
      for (const a of askRows) {
        const diff = Math.abs(a.price - item.price);
        if (diff <= maxDist && diff < bestDiff) {
          bestDiff = diff;
          bestRow = a;
          bestSide = 'ask';
        }
      }
      if (bestRow && bestSide) {
        const k = `${bestSide}:${bestRow.price.toFixed(8)}`;
        if (!markers.has(k)) markers.set(k, []);
        markers.get(k).push(item);
      }
    }
    return markers;
  }

  function updateObHoverHud(side, rowData, midPrice, effectiveTick, nativeTick) {
    const hud = document.getElementById('ob-hover-hud');
    const ladder = document.getElementById('ob-ladder-container');
    if (ladder) {
      ladder.querySelectorAll('.ob-row.in-hover-range').forEach(el => el.classList.remove('in-hover-range'));
    }
    if (!hud) return;
    if (!rowData) {
      hud.className = 'ob-hover-hud';
      hud.innerHTML = '<span class="ob-hover-hint">მიიტანეთ მაუსი — VWAP, ჯამი &amp; 1-კლიკი</span>';
      return;
    }

    const vwap = rowData.cumQty > 0 ? (rowData.cumUsd / rowData.cumQty) : rowData.price;
    const distPct = midPrice > 0 ? (((rowData.price - midPrice) / midPrice) * 100) : 0;
    const distStr = `${distPct >= 0 ? '+' : ''}${distPct.toFixed(2)}%`;
    hud.className = `ob-hover-hud ${side === 'bid' ? 'active-bid' : 'active-ask'}`;
    hud.innerHTML = `<span>Avg: <strong>$${formatObPrice(vwap, nativeTick || effectiveTick)}</strong></span><span>Σ <strong>${formatUsdShort(rowData.cumUsd)}</strong> (${distStr})</span>`;

    // Highlight cumulative rows from spread up to hovered row
    const listEl = document.getElementById(side === 'bid' ? 'ob-bids' : 'ob-asks');
    if (listEl) {
      const targetIdx = rowData.cumIdx;
      Array.from(listEl.children).forEach(el => {
        const idx = parseInt(el.dataset.cumIdx || '-1', 10);
        if (idx >= 0 && idx <= targetIdx) {
          el.classList.add('in-hover-range');
        }
      });
    }
  }

  function renderObSideRows(container, rows, side, maxRowCumUsd, totalSideUsd, effectiveTick, nativeTick, markerMap, symbol, midPrice) {
    if (!container) return;

    if (!container._obDelegated) {
      container._obDelegated = true;
      container.addEventListener('click', (e) => {
        const actBtn = e.target.closest('.ob-act-btn');
        const rowEl = e.target.closest('.ob-row');
        if (!rowEl) return;
        const price = parseFloat(rowEl.dataset.price);
        const usd = parseFloat(rowEl.dataset.usd || '0');
        const rowSide = rowEl.dataset.side || side;
        const rowSymbol = rowEl.dataset.symbol || symbol;
        const rowNativeTick = parseFloat(rowEl.dataset.nativeTick || '0') || null;
        if (!Number.isFinite(price)) return;

        if (actBtn) {
          e.stopPropagation();
          const action = actBtn.dataset.action;
          if (action === 'alert') {
            createObQuickAlert(rowSymbol, price, rowSide, rowNativeTick);
          } else if (action === 'line') {
            drawObLevelOnChart(rowSymbol, price, rowSide, usd, rowNativeTick);
          }
          return;
        }
        fillOrderbookPriceToInputs(price, rowNativeTick);
      });

      container.addEventListener('mouseover', (e) => {
        const rowEl = e.target.closest('.ob-row');
        if (!rowEl) return;
        const price = parseFloat(rowEl.dataset.price);
        const cumUsd = parseFloat(rowEl.dataset.cumUsd || '0');
        const cumQty = parseFloat(rowEl.dataset.cumQty || '0');
        const cumIdx = parseInt(rowEl.dataset.cumIdx || '0', 10);
        const curMid = parseFloat(container.dataset.midPrice || '0');
        const curTick = parseFloat(container.dataset.effectiveTick || '0');
        const curNative = parseFloat(container.dataset.nativeTick || '0') || null;
        updateObHoverHud(side, { price, cumUsd, cumQty, cumIdx }, curMid, curTick, curNative);
      });

      container.addEventListener('mouseleave', () => {
        updateObHoverHud(null, null);
      });
    }

    container.dataset.midPrice = String(midPrice);
    container.dataset.effectiveTick = String(effectiveTick);
    container.dataset.nativeTick = String(nativeTick || '');

    if (rows.length === 0) {
      container.innerHTML = `<div class="ob-empty-state">${state.obMode === 'walls' ? '🐋 დიდი კედელი არ მოიძებნა ამ დიაპაზონში' : 'მონაცემები ცარიელია'}</div>`;
      return;
    }

    // Clear empty state placeholder if present
    if (container.firstElementChild && container.firstElementChild.classList.contains('ob-empty-state')) {
      container.innerHTML = '';
    }

    // In-place DOM patching to eliminate flicker and keep hover active
    while (container.children.length > rows.length) {
      container.removeChild(container.lastElementChild);
    }

    const whaleThresh = totalSideUsd * 0.12;
    const activePrevKeys = new Set();
    rows.forEach((r, idx) => {
      let row = container.children[idx];
      if (!row) {
        row = document.createElement('div');
        row.innerHTML = `
          <span class="ob-p"></span>
          <span class="ob-q"></span>
          <span class="ob-t"></span>
          <div class="ob-row-actions">
            <button type="button" class="ob-act-btn" data-action="alert" title="1-კლიკით ალერტის დაყენება ამ ფასზე">🔔</button>
            <button type="button" class="ob-act-btn" data-action="line" title="1-კლიკით ჰორიზონტალური ხაზის გავლება ჩარტზე">📏</button>
          </div>
          <div class="ob-depth-bar ${side}"></div>
        `;
        container.appendChild(row);
      }

      const prevKey = `${symbol}:${side}:${r.price.toFixed(6)}`;
      activePrevKeys.add(prevKey);
      const prevUsd = _prevObRowUsd.get(prevKey);
      let flashClass = '';
      if (prevUsd !== undefined && prevUsd > 0) {
        const changeRatio = (r.usd - prevUsd) / prevUsd;
        if (changeRatio > 0.12) flashClass = 'flash-up';
        else if (changeRatio < -0.12) flashClass = 'flash-down';
      }
      _prevObRowUsd.set(prevKey, r.usd);

      row.className = `ob-row ob-row-${side}${flashClass ? ' ' + flashClass : ''}`;
      row.dataset.price = String(r.price);
      row.dataset.usd = String(r.usd);
      row.dataset.cumUsd = String(r.cumUsd);
      row.dataset.cumQty = String(r.cumQty);
      row.dataset.cumIdx = String(r.cumIdx);
      row.dataset.side = side;
      row.dataset.symbol = symbol;
      row.dataset.nativeTick = String(nativeTick || '');

      const depthPct = Math.min(100, Math.max(4, (r.cumUsd / maxRowCumUsd) * 100));
      const isWhale = r.usd > whaleThresh && r.usd > 0;
      const mList = markerMap.get(`${side}:${r.price.toFixed(8)}`) || [];
      const markerHtml = mList.map(m => `<span class="ob-user-marker ${m.cls}" title="${escapeHtml(m.title)}">${m.text}</span>`).join('');
      const whaleHtml = isWhale ? '<span class="whale-wall-badge" title="დიდი ლიკვიდურობის კედელი">🐋</span>' : '';

      const pEl = row.querySelector('.ob-p');
      const qEl = row.querySelector('.ob-q');
      const tEl = row.querySelector('.ob-t');
      const barEl = row.querySelector('.ob-depth-bar');

      const priceHtml = `${escapeHtml(formatObPrice(r.price, effectiveTick))}${whaleHtml}${markerHtml}`;
      if (pEl && pEl.innerHTML !== priceHtml) pEl.innerHTML = priceHtml;
      const qtyText = formatObQty(r.qty);
      if (qEl && qEl.textContent !== qtyText) qEl.textContent = qtyText;
      const totText = formatUsdShort(r.cumUsd);
      if (tEl && tEl.textContent !== totText) tEl.textContent = totText;
      if (barEl) {
        barEl.className = `ob-depth-bar ${side}`;
        barEl.style.width = `${depthPct.toFixed(1)}%`;
      }
    });

    if (_prevObRowUsd.size > 400) {
      const prefix = `${symbol}:${side}:`;
      for (const k of _prevObRowUsd.keys()) {
        if (!k.startsWith(prefix) || !activePrevKeys.has(k)) {
          _prevObRowUsd.delete(k);
        }
      }
    }
  }

  function updateOrderbookUI(ob) {
    const imbalanceEl = document.getElementById('ob-imbalance-badge');
    const sourcePillEl = document.getElementById('ob-source-pill');
    const spreadEl = document.getElementById('ob-spread');
    const asksList = document.getElementById('ob-asks');
    const bidsList = document.getElementById('ob-bids');
    const bidPctEl = document.getElementById('ob-bid-pct');
    const askPctEl = document.getElementById('ob-ask-pct');
    const bidUsdEl = document.getElementById('ob-bid-usd');
    const askUsdEl = document.getElementById('ob-ask-usd');
    const fillBidEl = document.getElementById('ob-pressure-bid');
    const fillAskEl = document.getElementById('ob-pressure-ask');
    const btnWallsChart = document.getElementById('btn-ob-chart-walls');

    const activePane = state.panes[state.activeSlotIndex];
    if (btnWallsChart && activePane) {
      btnWallsChart.classList.toggle('active', !!activePane.options.showOrderbookWalls);
    }

    if (!ob) return;
    const symbol = (ob.symbol || activePane?.options?.symbol || 'BTCUSDT').toUpperCase();
    if (_lastObSymbol && _lastObSymbol !== symbol) {
      _smoothedImbalanceRatio = null;
      _prevObRowUsd.clear();
    }
    _lastObSymbol = symbol;

    // 1. Venue Selection (Spot / Futures / All)
    const venueData = getVenueOrderbookData(ob, state.obVenue || 'spot');
    const { rawBids, rawAsks, bestBid, bestAsk, sourceLabel, pillClass, nativeTick } = venueData;

    if (sourcePillEl) {
      sourcePillEl.textContent = sourceLabel;
      sourcePillEl.className = `ob-source-pill${pillClass ? ' ' + pillClass : ''}`;
      const hasFut = !!(ob.futuresWalls && ob.futuresWalls.bids && ob.futuresWalls.bids.length);
      sourcePillEl.title = hasFut
        ? `წყარო: ${sourceLabel} (Futures სიღრმე ხელმისაწვდომია)`
        : `წყარო: ${sourceLabel}`;
    }

    const totalBidUsd = rawBids.reduce((s, b) => s + b.usd, 0);
    const totalAskUsd = rawAsks.reduce((s, a) => s + a.usd, 0);
    const sumUsd = totalBidUsd + totalAskUsd;

    // 2. EMA-Smoothed Imbalance
    const rawRatio = sumUsd > 0 ? (totalBidUsd / sumUsd) : 0.5;
    if (_smoothedImbalanceRatio === null) {
      _smoothedImbalanceRatio = rawRatio;
    } else {
      _smoothedImbalanceRatio = (_smoothedImbalanceRatio * 0.72) + (rawRatio * 0.28);
    }
    const bidPct = Math.min(99, Math.max(1, Math.round(_smoothedImbalanceRatio * 100)));
    const askPct = 100 - bidPct;

    if (imbalanceEl) {
      if (bidPct > 53) {
        imbalanceEl.textContent = `🟢 მყიდველები ${bidPct}%`;
        imbalanceEl.style.color = '#10b981';
        imbalanceEl.style.background = 'rgba(16, 185, 129, 0.15)';
      } else if (bidPct < 47) {
        imbalanceEl.textContent = `🔴 გამყიდველები ${askPct}%`;
        imbalanceEl.style.color = '#ef4444';
        imbalanceEl.style.background = 'rgba(239, 68, 68, 0.15)';
      } else {
        imbalanceEl.textContent = `⚖️ ${bidPct}% / ${askPct}%`;
        imbalanceEl.style.color = '#94a3b8';
        imbalanceEl.style.background = 'rgba(148, 163, 184, 0.12)';
      }
      imbalanceEl.title = `ბიდები: ${formatUsdShort(totalBidUsd)} (${bidPct}%) | ასკები: ${formatUsdShort(totalAskUsd)} (${askPct}%)`;
    }

    // 3. Spread, Mid Price & Adaptive Tick Options
    const mid = (bestBid && bestAsk) ? ((bestBid + bestAsk) / 2) : (rawBids[0]?.price || rawAsks[0]?.price || 1);
    const mode = state.obMode || 'split';
    const rowLimit = (mode === 'bids' || mode === 'asks') ? 24 : 14;

    syncObTickOptions(symbol, mid, nativeTick, rawBids, rawAsks);
    const effectiveTick = state.obTickSize === 'auto'
      ? getAutoTickSize(mid, rawBids, rawAsks, nativeTick, rowLimit)
      : parseFloat(state.obTickSize);

    if (spreadEl) {
      const sp = Math.abs((bestAsk || mid) - (bestBid || mid));
      const spPct = mid > 0 ? ((sp / mid) * 100).toFixed(3) : '0.000';
      spreadEl.innerHTML = `<span>Mid: <strong>$${formatObPrice(mid, nativeTick)}</strong></span><span>Spread: $${formatObPrice(sp, nativeTick)} (${spPct}%)</span>`;
    }

    // 4. Pressure Bar totals
    if (bidPctEl) bidPctEl.textContent = `${bidPct}%`;
    if (askPctEl) askPctEl.textContent = `${askPct}%`;
    if (bidUsdEl) bidUsdEl.textContent = formatUsdShort(totalBidUsd);
    if (askUsdEl) askUsdEl.textContent = formatUsdShort(totalAskUsd);
    if (fillBidEl) fillBidEl.style.width = `${bidPct}%`;
    if (fillAskEl) fillAskEl.style.width = `${askPct}%`;

    // 5. Tick Aggregation
    function aggregateLevels(levels, tick, isAsk) {
      if (!tick || isNaN(tick) || tick <= 0) return levels;
      const map = new Map();
      levels.forEach(l => {
        const p = isAsk ? Math.ceil(l.price / tick) * tick : Math.floor(l.price / tick) * tick;
        const key = p.toFixed(8);
        if (!map.has(key)) map.set(key, { price: p, qty: 0, usd: 0 });
        const entry = map.get(key);
        entry.qty += l.qty;
        entry.usd += l.usd;
      });
      return Array.from(map.values()).sort((a, b) => isAsk ? a.price - b.price : b.price - a.price);
    }

    let displayBids = aggregateLevels(rawBids, effectiveTick, false);
    let displayAsks = aggregateLevels(rawAsks, effectiveTick, true);

    if (mode === 'walls') {
      const avgBidUsd = displayBids.length > 0 ? totalBidUsd / displayBids.length : 1;
      const avgAskUsd = displayAsks.length > 0 ? totalAskUsd / displayAsks.length : 1;
      displayBids = displayBids.filter(b => b.usd >= avgBidUsd * 1.5).slice(0, 14);
      displayAsks = displayAsks.filter(a => a.usd >= avgAskUsd * 1.5).slice(0, 14);
    } else {
      displayBids = displayBids.slice(0, rowLimit);
      displayAsks = displayAsks.slice(0, rowLimit);
    }

    // 6. Cumulative calculations outward from spread
    let cumAskUsd = 0;
    let cumAskQty = 0;
    const askRowsWithCum = displayAsks.map((a, idx) => {
      cumAskUsd += a.usd;
      cumAskQty += a.qty;
      return { ...a, cumUsd: cumAskUsd, cumQty: cumAskQty, cumIdx: idx };
    });

    let cumBidUsd = 0;
    let cumBidQty = 0;
    const bidRowsWithCum = displayBids.map((b, idx) => {
      cumBidUsd += b.usd;
      cumBidQty += b.qty;
      return { ...b, cumUsd: cumBidUsd, cumQty: cumBidQty, cumIdx: idx };
    });

    const maxRowCumUsd = Math.max(1, cumAskUsd, cumBidUsd);
    const markerMap = buildUserPriceMarkers(symbol, bidRowsWithCum, askRowsWithCum, effectiveTick);

    // 7. Visibility by View Mode (Split / Bids / Asks / Walls)
    if (asksList) asksList.style.display = (mode === 'bids') ? 'none' : '';
    if (bidsList) bidsList.style.display = (mode === 'asks') ? 'none' : '';

    if (asksList && mode !== 'bids') {
      const askRenderList = askRowsWithCum.slice().reverse();
      renderObSideRows(asksList, askRenderList, 'ask', maxRowCumUsd, totalAskUsd, effectiveTick, nativeTick, markerMap, symbol, mid);
    }
    if (bidsList && mode !== 'asks') {
      renderObSideRows(bidsList, bidRowsWithCum, 'bid', maxRowCumUsd, totalBidUsd, effectiveTick, nativeTick, markerMap, symbol, mid);
    }

    // 8. Render Symmetric Mountain Depth Chart Canvas
    renderOrderbookDepthCanvas(rawBids, rawAsks, mid, nativeTick);
  }

  async function loadTrades() {
    try {
      const resp = await apiFetch('/api/trades');
      const allTrades = await resp.json();
      const rows = Array.isArray(allTrades) ? allTrades : [];
      state.openTrades = rows.filter(t => String(t.status || '').toUpperCase() === 'OPEN');
      state.pendingTrades = rows.filter(t => String(t.status || '').toUpperCase() === 'PENDING');
      state.closedTrades = rows.filter(t => String(t.status || '').toUpperCase() === 'CLOSED');

      const dockBadge = document.getElementById('dock-badge-trades');
      if (dockBadge) {
        const openCount = state.openTrades.length;
        dockBadge.textContent = openCount;
        dockBadge.classList.toggle('hidden', openCount === 0);
      }
      state.panes.forEach(p => p && p.setOpenTrades(state.openTrades));

      const dockEl = document.getElementById('bottom-dock');
      const isDockOpen = dockEl && (!dockEl.classList.contains('collapsed') || dockEl.classList.contains('mobile-open'));
      const isPaperActive = isDockOpen && document.getElementById('panel-paper-trading')?.classList.contains('active');
      const isPortfolioActive = isDockOpen && document.getElementById('panel-portfolio')?.classList.contains('active');

      if (isPaperActive) {
        renderTradesTable();
        renderPendingTradesTable();
        renderClosedTradesTable();
      }
      if (isPortfolioActive) {
        renderPortfolioDashboard();
      }
    } catch (err) {
      console.error('Failed to load trades:', err);
    }
  }

  async function loadOpenTrades() {
    try {
      const resp = await apiFetch('/api/trades?status=OPEN');
      state.openTrades = await resp.json();
      renderTradesTable();
      state.panes.forEach(p => p && p.setOpenTrades(state.openTrades));
    } catch (err) {
      console.error('Failed to load open trades:', err);
    }
  }

  async function loadPendingTrades() {
    try {
      const resp = await apiFetch('/api/trades?status=PENDING');
      state.pendingTrades = await resp.json();
      renderPendingTradesTable();
    } catch (e) {
      console.error('Failed to load pending trades:', e);
    }
  }

  async function loadClosedTrades() {
    try {
      const resp = await apiFetch('/api/trades?status=CLOSED');
      state.closedTrades = await resp.json();
      renderClosedTradesTable();
    } catch (e) {
      console.error('Failed to load closed trades:', e);
    }
  }

  function resolveTradeCurrentPrice(t) {
    const symUp = String((t && t.symbol) || '').toUpperCase();
    const pane = state.panes.find(p => p && p.options && String(p.options.symbol || '').toUpperCase() === symUp && p.candles && p.candles.length > 0);
    if (pane) return pane.candles[pane.candles.length - 1].close;
    const wl = (state.watchlist || []).find(w => w && String(w.symbol || '').toUpperCase() === symUp);
    if (wl && wl.price) return parseFloat(wl.price);
    if (_lastSymbolPrices && _lastSymbolPrices.has(symUp)) return _lastSymbolPrices.get(symUp);
    return null;
  }

  function updateOpenTradesPnlLive() {
    const tbody = document.getElementById('tbody-open-trades');
    const totalPnlEl = document.getElementById('total-paper-pnl');
    if (!tbody || !totalPnlEl) return false;
    const list = state.openTrades || [];
    const cells = tbody.querySelectorAll('[data-trade-pnl]');
    if (list.length === 0 || cells.length !== list.length) {
      renderTradesTable();
      return true;
    }
    let total = 0;
    for (const t of list) {
      const curPrice = resolveTradeCurrentPrice(t) || t.entry_price;
      const { pnl, pnlPct } = computePaperTradePnl(t, curPrice);
      total += pnl;
      const idStr = String(t.id);
      const cell = tbody.querySelector(`[data-trade-pnl="${idStr.replace(/"/g, '\\"')}"]`);
      if (cell) {
        cell.className = pnl > 0 ? 'bull' : (pnl < 0 ? 'bear' : '');
        cell.innerHTML = `<b>${formatPaperPnl(pnl)} (${pnlPct.toFixed(2)}%)</b>`;
      }
    }
    const totalRounded = Math.round(total * 100) / 100;
    totalPnlEl.textContent = formatPaperPnl(totalRounded);
    totalPnlEl.style.color = totalRounded > 0 ? '#10b981' : (totalRounded < 0 ? '#ef4444' : 'var(--text-main)');
    return true;
  }
  state._updateOpenTradesPnlLive = updateOpenTradesPnlLive;

  function renderTradesTable() {
    const tbody = document.getElementById('tbody-open-trades');
    const countEl = document.getElementById('open-trades-count');
    const totalPnlEl = document.getElementById('total-paper-pnl');
    if (!tbody || !countEl || !totalPnlEl) return;

    countEl.textContent = state.openTrades.length;
    const dockBadge = document.getElementById('dock-badge-trades');
    if (dockBadge) {
      const openCount = state.openTrades ? state.openTrades.length : 0;
      dockBadge.textContent = openCount;
      if (openCount > 0) dockBadge.classList.remove('hidden');
      else dockBadge.classList.add('hidden');
    }
    if (state.openTrades.length === 0) {
      tbody.innerHTML = '<tr><td colspan="9" class="text-center text-muted" style="padding: 1rem;">No open positions.</td></tr>';
      totalPnlEl.textContent = '$0.00';
      totalPnlEl.style.color = 'var(--text-main)';
      return;
    }

    tbody.innerHTML = '';
    let totalPnl = 0;

    state.openTrades.forEach(t => {
      let curPrice = null;
      const matchingPane = state.panes.find(p => p.options.symbol === t.symbol && p.candles.length > 0);
      if (matchingPane) {
        curPrice = matchingPane.candles[matchingPane.candles.length - 1].close;
      }
      if (!curPrice) {
        const wlItem = state.watchlist.find(w => w.symbol === t.symbol);
        if (wlItem && wlItem.price) curPrice = wlItem.price;
      }
      if (!curPrice) curPrice = t.entry_price;

      const { pnl, pnlPct, isLong } = computePaperTradePnl(t, curPrice);
      totalPnl += pnl;

      const pnlCls = pnl > 0 ? 'bull' : (pnl < 0 ? 'bear' : '');

      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td>#${escapeHtml(t.id)}</td>
        <td><b>${escapeHtml(t.symbol)}</b></td>
        <td><span style="color: ${isLong ? '#10b981' : '#ef4444'}; font-weight: 700;">${escapeHtml(t.side)}</span></td>
        <td>$${(t.size_usd || 0).toFixed(0)}</td>
        <td>$${formatAssetPrice(t.entry_price || 0)}</td>
        <td>${t.sl_price ? '$' + formatAssetPrice(t.sl_price) : '--'}</td>
        <td>${t.tp_price ? '$' + formatAssetPrice(t.tp_price) : '--'}</td>
        <td class="${pnlCls}" data-trade-pnl="${escapeHtml(t.id)}"><b>${formatPaperPnl(pnl)} (${pnlPct.toFixed(2)}%)</b></td>
        <td>
          <button class="btn btn-outline btn-danger-soft" style="padding: 2px 6px; font-size: 0.7rem;" data-close-trade="${escapeHtml(t.id)}">Close</button>
        </td>
      `;

      tr.querySelector('[data-close-trade]').addEventListener('click', async () => {
        const exitPx = resolveTradeCurrentPrice(t) || t.entry_price;
        const okClose = (typeof ocsConfirm === 'function')
          ? await ocsConfirm(`დავხუროთ პოზიცია #${t.id} ${t.symbol} ${t.side} ფასით $${formatAssetPrice(exitPx)}?`)
          : confirm(`Close trade #${t.id} ${t.symbol} at $${formatAssetPrice(exitPx)}?`);
        if (!okClose) return;
        try {
          const resp = await apiFetch('/api/trades/close', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: t.id, exitPrice: exitPx, reason: 'Manual Close' })
          });
          if (!resp.ok) {
            const errData = await resp.json().catch(() => ({}));
            showToast(errData?.error || `Failed to close trade (${resp.status})`, 'error');
            return;
          }
          playAudioPing('order');
          showToast(`Trade #${t.id} closed at $${formatAssetPrice(exitPx)} (PnL: ${formatPaperPnl(pnl)})`, 'success');
          await loadTrades();
        } catch (e) {
          showToast('Failed to close trade', 'error');
        }
      });

      tbody.appendChild(tr);
    });

    const totalRounded = Math.round(totalPnl * 100) / 100;
    totalPnlEl.textContent = formatPaperPnl(totalRounded);
    totalPnlEl.style.color = totalRounded > 0 ? '#10b981' : (totalRounded < 0 ? '#ef4444' : 'var(--text-main)');
  }

  function renderPendingTradesTable() {
    const tbody = document.getElementById('tbody-pending-trades');
    const countEl = document.getElementById('pending-trades-count');
    if (!tbody || !countEl) return;

    const list = state.pendingTrades || [];
    countEl.textContent = list.length;

    if (list.length === 0) {
      tbody.innerHTML = '<tr><td colspan="8" class="text-center text-muted" style="padding: 0.75rem;">No pending limit orders.</td></tr>';
      return;
    }

    tbody.innerHTML = '';
    list.forEach(t => {
      const isLong = (t.side || 'LONG').toUpperCase() === 'LONG' || (t.side || '').toUpperCase() === 'BUY';
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td>#${escapeHtml(t.id)}</td>
        <td><b>${escapeHtml(t.symbol)}</b></td>
        <td><span style="color: ${isLong ? '#10b981' : '#ef4444'}; font-weight: 700;">LIMIT ${escapeHtml(t.side)}</span></td>
        <td>$${(t.size_usd || 0).toFixed(0)}</td>
        <td>$${formatAssetPrice(t.entry_price || 0)}</td>
        <td>${t.sl_price ? '$' + formatAssetPrice(t.sl_price) : '--'}</td>
        <td>${t.tp_price ? '$' + formatAssetPrice(t.tp_price) : '--'}</td>
        <td>
          <button class="btn btn-outline btn-danger-soft" style="padding: 2px 6px; font-size: 0.7rem;" data-cancel-order="${escapeHtml(t.id)}">Cancel</button>
        </td>
      `;
      tr.querySelector('[data-cancel-order]').addEventListener('click', async () => {
        try {
          await apiFetch(`/api/trades?id=${t.id}`, { method: 'DELETE' });
          showToast(`Limit order #${t.id} canceled`, 'info');
          await loadTrades();
        } catch (e) {
          showToast('Failed to cancel order', 'error');
        }
      });
      tbody.appendChild(tr);
    });
  }

  function renderClosedTradesTable() {
    const tbody = document.getElementById('tbody-closed-trades');
    const countEl = document.getElementById('closed-trades-count');
    if (!tbody || !countEl) return;

    const list = state.closedTrades || [];
    countEl.textContent = list.length;

    if (list.length === 0) {
      tbody.innerHTML = '<tr><td colspan="7" class="text-center text-muted" style="padding: 0.75rem;">No trade history yet.</td></tr>';
      return;
    }

    tbody.innerHTML = '';
    list.slice(0, 50).forEach(t => {
      const isLong = (t.side || 'LONG').toUpperCase() === 'LONG' || (t.side || '').toUpperCase() === 'BUY';
      const pnl = t.realized_pnl || 0;
      const tr = document.createElement('tr');
      const closeTime = t.closed_at ? new Date(t.closed_at).toLocaleString() : '--';
      tr.innerHTML = `
        <td>#${escapeHtml(t.id)}</td>
        <td><b>${escapeHtml(t.symbol)}</b></td>
        <td><span style="color: ${isLong ? '#10b981' : '#ef4444'};">${escapeHtml(t.side)}</span></td>
        <td>$${escapeHtml(formatAssetPrice(t.entry_price || 0))}</td>
        <td>$${escapeHtml(formatAssetPrice(t.exit_price || 0))}</td>
        <td style="color: ${pnl > 0 ? '#10b981' : (pnl < 0 ? '#ef4444' : 'var(--text-main)')}; font-weight: 700;">${formatPaperPnl(pnl)}</td>
        <td style="color: var(--text-muted); font-size: 0.75rem;">${escapeHtml(closeTime)} (${escapeHtml(t.exit_reason || 'Manual')})</td>
      `;
      tbody.appendChild(tr);
    });
  }

  // --- Portfolio Dashboard Controller ---
  function getTradeCurrentPrice(trade) {
    if (!trade) return 0;
    let curPrice = null;
    const matchingPane = state.panes.find(p => p && p.options && p.options.symbol === trade.symbol && p.candles && p.candles.length > 0);
    if (matchingPane) {
      curPrice = matchingPane.candles[matchingPane.candles.length - 1].close;
    }
    if (!curPrice && state.watchlist) {
      const wlItem = state.watchlist.find(w => w.symbol === trade.symbol);
      if (wlItem && typeof wlItem.price === 'number') curPrice = wlItem.price;
    }
    if (!curPrice) curPrice = trade.entry_price || 0;
    return curPrice;
  }

  function renderPortfolioSparkline(closedTrades) {
    const canvas = document.getElementById('portfolio-equity-sparkline');
    const emptyEl = document.getElementById('portfolio-equity-empty');
    const lastValEl = document.getElementById('portfolio-sparkline-last-val');
    if (!canvas || !emptyEl) return;

    if (!closedTrades || closedTrades.length === 0) {
      canvas.style.display = 'none';
      emptyEl.style.display = 'flex';
      if (lastValEl) lastValEl.textContent = '';
      return;
    }

    canvas.style.display = 'block';
    emptyEl.style.display = 'none';

    // Chronological order: oldest closed first
    const sorted = closedTrades.slice().sort((a, b) => {
      const tA = new Date(a.closed_at || a.opened_at || 0).getTime();
      const tB = new Date(b.closed_at || b.opened_at || 0).getTime();
      return tA - tB;
    });

    let cum = 0;
    const cumVals = [0];
    for (const t of sorted) {
      cum += Number(t.realized_pnl || 0);
      cumVals.push(cum);
    }

    const rect = canvas.parentElement ? canvas.parentElement.getBoundingClientRect() : canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const w = Math.max(200, Math.floor(rect.width || canvas.offsetWidth || 400));
    const h = 80;
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;

    const ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);

    // Background according to theme
    const isLight = document.body.getAttribute('data-theme') === 'light' || (typeof resolveTheme === 'function' && resolveTheme(state?.currentTheme) === 'light');
    ctx.fillStyle = isLight ? '#f8fafc' : '#0b1120';
    ctx.fillRect(0, 0, w, h);

    const minVal = Math.min(...cumVals);
    const maxVal = Math.max(...cumVals);
    const padTop = 14;
    const padBot = 14;
    const drawH = h - padTop - padBot;
    const range = Math.max(1, maxVal - minVal);

    const getY = (val) => padTop + drawH - ((val - minVal) / range) * drawH;

    // Zero baseline
    const yZero = getY(0);
    ctx.strokeStyle = isLight ? '#cbd5e1' : '#1e293b';
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(0, yZero);
    ctx.lineTo(w, yZero);
    ctx.stroke();
    ctx.setLineDash([]);

    // Gradient fill under the green line
    const grad = ctx.createLinearGradient(0, padTop, 0, h);
    grad.addColorStop(0, 'rgba(16, 185, 129, 0.28)');
    grad.addColorStop(1, 'rgba(16, 185, 129, 0.0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (let i = 0; i < cumVals.length; i++) {
      const x = (i / (cumVals.length - 1)) * w;
      const y = getY(cumVals[i]);
      ctx.lineTo(x, y);
    }
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fill();

    // Green line plot
    ctx.strokeStyle = '#10b981';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i < cumVals.length; i++) {
      const x = (i / (cumVals.length - 1)) * w;
      const y = getY(cumVals[i]);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // Last value label
    const lastVal = cumVals[cumVals.length - 1];
    const lastX = w;
    const lastY = getY(lastVal);
    const sign = lastVal >= 0 ? '+' : '-';
    const lastValStr = `${sign}$${Math.abs(lastVal).toFixed(2)}`;

    // Dot at the end of the line
    ctx.fillStyle = '#10b981';
    ctx.beginPath();
    ctx.arc(lastX - 4, lastY, 3.5, 0, Math.PI * 2);
    ctx.fill();

    // Canvas label
    ctx.font = 'bold 11px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, monospace';
    ctx.textAlign = 'right';
    ctx.fillStyle = lastVal >= 0 ? '#10b981' : '#ef4444';
    const textY = Math.max(12, Math.min(h - 4, lastY > h / 2 ? lastY - 6 : lastY + 14));
    ctx.fillText(lastValStr, w - 12, textY);

    if (lastValEl) {
      lastValEl.textContent = lastValStr;
      lastValEl.style.color = lastVal >= 0 ? '#10b981' : '#ef4444';
    }
  }

  function renderPortfolioDashboard() {
    const panel = document.getElementById('panel-portfolio');
    if (!panel) return;

    const openTrades = state.openTrades || [];
    const closedTrades = state.closedTrades || [];

    // 1. Stats Row (4 Stat Cards)
    const winRateEl = document.getElementById('portfolio-stat-winrate');
    const closedCountEl = document.getElementById('portfolio-stat-closed-count');
    const bestEl = document.getElementById('portfolio-stat-best');
    const worstEl = document.getElementById('portfolio-stat-worst');

    const totalClosed = closedTrades.length;
    if (totalClosed === 0) {
      if (winRateEl) winRateEl.textContent = '0%';
      if (closedCountEl) closedCountEl.textContent = '0';
      if (bestEl) { bestEl.textContent = '$0.00'; bestEl.style.color = 'var(--text-main)'; }
      if (worstEl) { worstEl.textContent = '$0.00'; worstEl.style.color = 'var(--text-main)'; }
    } else {
      const wins = closedTrades.filter(t => (t.realized_pnl || 0) > 0).length;
      const winRate = ((wins / totalClosed) * 100).toFixed(1);
      if (winRateEl) winRateEl.textContent = `${winRate}%`;
      if (closedCountEl) closedCountEl.textContent = String(totalClosed);

      const pnls = closedTrades.map(t => Number(t.realized_pnl || 0));
      const bestPnl = Math.max(...pnls);
      const worstPnl = Math.min(...pnls);

      if (bestEl) {
        bestEl.textContent = `${bestPnl >= 0 ? '+' : ''}$${bestPnl.toFixed(2)}`;
        bestEl.style.color = bestPnl > 0 ? '#10b981' : 'var(--text-main)';
      }
      if (worstEl) {
        worstEl.textContent = `${worstPnl <= 0 ? '-' : '+'}$${Math.abs(worstPnl).toFixed(2)}`;
        worstEl.style.color = worstPnl < 0 ? '#ef4444' : 'var(--text-main)';
      }
    }

    // 2. Equity Sparkline
    renderPortfolioSparkline(closedTrades);

    // 3. Open Positions Table & Totals Bar
    const tbody = document.getElementById('tbody-portfolio-positions');
    const totalsEl = document.getElementById('portfolio-totals-bar');

    if (openTrades.length === 0) {
      if (tbody) {
        tbody.innerHTML = `<tr><td colspan="7" class="text-center text-muted" style="padding: 1.5rem;">ღია პოზიციები არ არის</td></tr>`;
      }
      if (totalsEl) {
        totalsEl.textContent = 'ჯამური P&L: $0.00 (+0.00%)';
        totalsEl.className = 'portfolio-totals-bar';
      }
      return;
    }

    let totalPnl = 0;
    let totalSizeUsd = 0;
    let rowsHtml = '';

    openTrades.forEach(t => {
      const curPrice = getTradeCurrentPrice(t);
      const isLong = (t.side || 'LONG').toUpperCase() === 'LONG' || (t.side || '').toUpperCase() === 'BUY';
      const entryPrice = Number(t.entry_price || 0);
      const sizeUsd = Number(t.size_usd || 1000);
      const qty = Number(t.qty || (entryPrice > 0 ? sizeUsd / entryPrice : 0));
      const pnl = isLong ? (curPrice - entryPrice) * qty : (entryPrice - curPrice) * qty;
      const pnlPct = sizeUsd > 0 ? ((pnl / sizeUsd) * 100) : 0;

      totalPnl += pnl;
      totalSizeUsd += sizeUsd;

      const pnlColor = pnl >= 0 ? '#10b981' : '#ef4444';
      const pnlSign = pnl >= 0 ? '+' : '';
      const pctSign = pnlPct >= 0 ? '+' : '';
      const dirCell = isLong ? '🟢 LONG' : '🔴 SHORT';
      const volStr = `$${sizeUsd.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;

      rowsHtml += `
        <tr data-symbol="${escapeHtml(t.symbol)}" style="cursor: pointer;">
          <td><b>${escapeHtml(t.symbol)}</b></td>
          <td><span style="font-weight: 600;">${dirCell}</span></td>
          <td>${volStr}</td>
          <td>$${formatAssetPrice(entryPrice)}</td>
          <td>$${formatAssetPrice(curPrice)}</td>
          <td style="color: ${pnlColor}; font-weight: 700;">${pnlSign}$${pnl.toFixed(2)}</td>
          <td style="color: ${pnlColor}; font-weight: 700;">${pctSign}${pnlPct.toFixed(2)}%</td>
        </tr>
      `;
    });

    if (tbody) {
      tbody.innerHTML = rowsHtml;
      tbody.querySelectorAll('tr[data-symbol]').forEach(tr => {
        tr.addEventListener('click', () => {
          const sym = tr.dataset.symbol;
          if (sym) {
            switchSymbol(sym);
            const paperTabBtn = document.querySelector('.dock-tab-btn[data-dock="paper-trading"]');
            if (paperTabBtn) paperTabBtn.click();
          }
        });
      });
    }

    const totalPct = totalSizeUsd > 0 ? (totalPnl / totalSizeUsd) * 100 : 0;
    const isTotalProfit = totalPnl >= 0;
    if (totalsEl) {
      const totSign = totalPnl >= 0 ? '+' : '';
      const totPctSign = totalPct >= 0 ? '+' : '';
      totalsEl.textContent = `ჯამური P&L: ${totSign}$${totalPnl.toFixed(2)} (${totPctSign}${totalPct.toFixed(2)}%)`;
      totalsEl.className = `portfolio-totals-bar ${isTotalProfit ? 'bull' : 'bear'}`;
    }
  }

  // --- Economic Calendar Controller ---
  const CALENDAR_WEEKDAYS = ['კვი', 'ორშ', 'სამ', 'ოთხ', 'ხუთ', 'პარ', 'შაბ'];
  const CALENDAR_MONTHS = ['იან', 'თებ', 'მარ', 'აპრ', 'მაი', 'ივნ', 'ივლ', 'აგვ', 'სექ', 'ოქტ', 'ნოე', 'დეკ'];

  let _calendarCache = null;
  let _calendarLastFetched = 0;
  let _calendarIsLoading = false;

  function initCalendar() {
    const refreshBtn = document.getElementById('btn-calendar-refresh');
    if (refreshBtn) {
      refreshBtn.addEventListener('click', () => {
        loadAndRenderCalendar(true);
      });
    }

    // Auto-refresh every 10 minutes (only while the panel is active)
    setInterval(() => {
      const panel = document.getElementById('panel-calendar');
      const dock = document.getElementById('bottom-dock');
      const isActive = panel && panel.classList.contains('active') && dock && !dock.classList.contains('collapsed');
      if (isActive && !document.hidden) {
        loadAndRenderCalendar(true);
      }
    }, 10 * 60 * 1000);
  }

  async function loadAndRenderCalendar(force = false) {
    const container = document.getElementById('calendar-content');
    const refreshBtn = document.getElementById('btn-calendar-refresh');
    if (!container) return;

    const now = Date.now();
    if (!force && _calendarCache && (now - _calendarLastFetched < 60000)) {
      renderCalendarEvents(_calendarCache);
      return;
    }

    if (_calendarIsLoading) return;
    _calendarIsLoading = true;

    if (refreshBtn) {
      refreshBtn.disabled = true;
      refreshBtn.style.opacity = '0.6';
    }

    try {
      const resp = await apiFetch('/api/calendar');
      if (!resp.ok) {
        throw new Error(`Calendar fetch failed with status: ${resp.status}`);
      }
      const data = await resp.json();
      if (!Array.isArray(data) || data.length === 0) {
        _calendarCache = null;
        container.innerHTML = '<div class="calendar-empty-state">კალენდარი დროებით მიუწვდომელია</div>';
        return;
      }
      _calendarCache = data;
      _calendarLastFetched = Date.now();
      renderCalendarEvents(data);
    } catch (err) {
      console.warn('Calendar loading error:', err);
      if (!_calendarCache || _calendarCache.length === 0) {
        container.innerHTML = '<div class="calendar-empty-state">კალენდარი დროებით მიუწვდომელია</div>';
      } else {
        renderCalendarEvents(_calendarCache);
      }
    } finally {
      _calendarIsLoading = false;
      if (refreshBtn) {
        refreshBtn.disabled = false;
        refreshBtn.style.opacity = '1';
      }
    }
  }

  function renderCalendarEvents(events) {
    const container = document.getElementById('calendar-content');
    if (!container) return;

    if (!Array.isArray(events) || events.length === 0) {
      container.innerHTML = '<div class="calendar-empty-state">კალენდარი დროებით მიუწვდომელია</div>';
      return;
    }

    const now = new Date();
    const nowMs = now.getTime();

    // Start of current week (Sunday 00:00:00)
    const startOfWeek = new Date(now);
    startOfWeek.setDate(now.getDate() - now.getDay());
    startOfWeek.setHours(0, 0, 0, 0);

    // End of current week (Next Sunday 00:00:00)
    const endOfWeek = new Date(startOfWeek);
    endOfWeek.setDate(startOfWeek.getDate() + 7);

    // Only show the current week's events
    const weekEvents = events.filter(item => {
      if (!item || !item.date) return false;
      const d = new Date(item.date);
      if (isNaN(d.getTime())) return false;
      return d >= startOfWeek && d < endOfWeek;
    });

    if (weekEvents.length === 0) {
      container.innerHTML = '<div class="calendar-empty-state">კალენდარი დროებით მიუწვდომელია</div>';
      return;
    }

    const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

    // Group events by local day key
    const dayGroups = {};
    for (const item of weekEvents) {
      const d = new Date(item.date);
      const dayKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      if (!dayGroups[dayKey]) {
        dayGroups[dayKey] = {
          date: d,
          dayKey,
          isToday: (dayKey === todayKey),
          events: []
        };
      }
      dayGroups[dayKey].events.push(item);
    }

    // Sorting: ascending by time within each day; days ascending
    const sortedDayKeys = Object.keys(dayGroups).sort();
    for (const k of sortedDayKeys) {
      dayGroups[k].events.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
    }

    let html = '';
    for (const dayKey of sortedDayKeys) {
      const grp = dayGroups[dayKey];
      let headerText = '';
      if (grp.isToday) {
        headerText = 'დღეს';
      } else {
        const d = grp.date;
        const dayName = CALENDAR_WEEKDAYS[d.getDay()];
        const dd = String(d.getDate()).padStart(2, '0');
        const monthName = CALENDAR_MONTHS[d.getMonth()];
        headerText = `${dayName}, ${dd} ${monthName}`;
      }

      const groupClasses = ['calendar-day-group'];
      if (grp.isToday) groupClasses.push('calendar-today');

      html += `<div class="${groupClasses.join(' ')}" data-date="${dayKey}">`;
      html += `<div class="calendar-day-header">${headerText}</div>`;
      html += '<div class="calendar-events-list">';

      for (const item of grp.events) {
        const itemDate = new Date(item.date);
        const itemMs = itemDate.getTime();
        const diffMs = itemMs - nowMs;
        const isSoon = diffMs >= 0 && diffMs <= 60 * 60 * 1000;
        const isPast = itemMs < nowMs;

        const hh = String(itemDate.getHours()).padStart(2, '0');
        const mm = String(itemDate.getMinutes()).padStart(2, '0');
        const timeStr = `${hh}:${mm}`;
        const countryStr = escapeHtml(item.country || '');
        const titleStr = escapeHtml(item.title || '');

        // Impact badge: High -> red dot მაღალი, Medium -> orange dot საშუალო, Low -> gray dot დაბალი, Holiday -> gray უქმე
        const imp = (item.impact || '').trim().toLowerCase();
        let impactHtml = '';
        if (imp === 'high') {
          impactHtml = '<span class="calendar-impact-badge impact-high"><span class="impact-dot"></span>მაღალი</span>';
        } else if (imp === 'medium') {
          impactHtml = '<span class="calendar-impact-badge impact-medium"><span class="impact-dot"></span>საშუალო</span>';
        } else if (imp === 'holiday') {
          impactHtml = '<span class="calendar-impact-badge impact-holiday"><span class="impact-dot"></span>უქმე</span>';
        } else {
          impactHtml = '<span class="calendar-impact-badge impact-low"><span class="impact-dot"></span>დაბალი</span>';
        }

        // Forecast / Previous
        const f = (item.forecast !== undefined && item.forecast !== null) ? String(item.forecast).trim() : '';
        const p = (item.previous !== undefined && item.previous !== null) ? String(item.previous).trim() : '';
        let metaHtml = '';
        if (f && p) {
          metaHtml = `<div class="calendar-event-meta">პროგნოზი: ${escapeHtml(f)} | წინა: ${escapeHtml(p)}</div>`;
        } else if (f) {
          metaHtml = `<div class="calendar-event-meta">პროგნოზი: ${escapeHtml(f)}</div>`;
        } else if (p) {
          metaHtml = `<div class="calendar-event-meta">წინა: ${escapeHtml(p)}</div>`;
        }

        const rowClasses = ['calendar-event-row'];
        if (isSoon) rowClasses.push('calendar-event-soon');
        if (isPast) rowClasses.push('calendar-event-past');

        const soonSuffix = isSoon ? '<span class="calendar-soon-badge">მალე</span>' : '';

        html += `<div class="${rowClasses.join(' ')}">`;
        html += `<div class="calendar-event-time">${timeStr}</div>`;
        html += `<div class="calendar-country-badge">${countryStr}</div>`;
        html += '<div class="calendar-event-main">';
        html += `<div class="calendar-event-title-line"><span class="calendar-event-title" title="${titleStr}">${titleStr}</span>${soonSuffix}</div>`;
        if (metaHtml) html += metaHtml;
        html += '</div>';
        html += `<div class="calendar-event-impact">${impactHtml}</div>`;
        html += '</div>';
      }

      html += '</div></div>';
    }

    container.innerHTML = html;
  }

  function parseAlertConfig(a) {
    if (!a) return {};
    if (a.config && typeof a.config === 'object') return a.config;
    if (typeof a.config_json === 'string' && a.config_json.trim()) {
      try { return JSON.parse(a.config_json); } catch (_) { return {}; }
    }
    return {};
  }

  function getActiveApexParams(pane, symbol) {
    const targetPane = pane || state.panes.find(p => p && p.options?.symbol === symbol);
    const ind = targetPane?.indicators?.find(i => i && (i.type || '').toUpperCase() === 'APEX_CYCLE');
    return ind?.params ? { ...ind.params } : null;
  }

  const _bgAlertCandlesCache = new Map();
  const _apexAlertSeenCache = new Map();

  function _getApexSeenSet(alertId) {
    if (_apexAlertSeenCache.has(alertId)) return _apexAlertSeenCache.get(alertId);
    const stored = safeGetJSON('ocs.apex_alert_seen', {});
    const arr = Array.isArray(stored[String(alertId)]) ? stored[String(alertId)] : [];
    const set = new Set(arr);
    _apexAlertSeenCache.set(alertId, set);
    return set;
  }

  function _saveApexSeenSet(alertId, set) {
    try {
      const stored = safeGetJSON('ocs.apex_alert_seen', {});
      stored[String(alertId)] = Array.from(set).slice(-24);
      const keys = Object.keys(stored);
      if (keys.length > 60) {
        keys.slice(0, keys.length - 60).forEach(k => delete stored[k]);
      }
      safeSetItem('ocs.apex_alert_seen', JSON.stringify(stored));
    } catch (_) {}
  }

  async function loadAlerts() {
    try {
      const resp = await apiFetch('/api/alerts');
      state.alerts = await resp.json();
      renderAlertsUI();
      state.panes.forEach(p => p && p.setAlerts(state.alerts));
    } catch (err) {
      console.error('Failed to load alerts:', err);
    }
  }

  function renderAlertsUI() {
    const container = document.getElementById('alerts-container');
    if (!container) return;
    container.innerHTML = '';

    const activeList = state.alerts.filter(a => a.active);
    const sbBadge = document.getElementById('sb-badge-alerts');
    if (sbBadge) {
      sbBadge.textContent = activeList.length;
      if (activeList.length > 0) sbBadge.classList.remove('hidden');
      else sbBadge.classList.add('hidden');
    }
    if (activeList.length === 0) {
      container.innerHTML = '<div style="padding: 1rem; color: var(--text-muted); text-align: center; font-size: 0.78rem;">No active alerts. Click "+ New Smart Alert" above.</div>';
      return;
    }

    activeList.forEach(a => {
      const div = document.createElement('div');
      div.className = 'wl-item';
      let condLabel = a.condition;
      const targetP = typeof a.target_price === 'number' ? a.target_price : parseFloat(a.target_price || 0);
      const cfg = parseAlertConfig(a);
      const tfTag = cfg.interval ? ` (${cfg.interval})` : '';
      if (a.condition === 'PRICE_CROSS') condLabel = `✕ $${formatAssetPrice(targetP)}`;
      else if (a.condition === 'CROSS_ABOVE') condLabel = `▲ $${formatAssetPrice(targetP)}`;
      else if (a.condition === 'CROSS_BELOW') condLabel = `▼ $${formatAssetPrice(targetP)}`;
      else if (a.condition === 'RSI_ABOVE') condLabel = `RSI ≥ ${targetP || 70}${tfTag}`;
      else if (a.condition === 'RSI_BELOW') condLabel = `RSI ≤ ${targetP || 30}${tfTag}`;
      else if (a.condition === 'EMA_CROSS_BULL') condLabel = `EMA Bullish Cross${tfTag}`;
      else if (a.condition === 'EMA_CROSS_BEAR') condLabel = `EMA Bearish Cross${tfTag}`;
      else if (a.condition === 'MACD_BULL_CROSS') condLabel = `MACD Bull Cross${tfTag}`;
      else if (a.condition === 'MACD_BEAR_CROSS') condLabel = `MACD Bear Cross${tfTag}`;
      else if (a.condition === 'SUPERTREND_BULL') condLabel = `SuperTrend 🟢 Bull${tfTag}`;
      else if (a.condition === 'SUPERTREND_BEAR') condLabel = `SuperTrend 🔴 Bear${tfTag}`;
      else if (a.condition === 'APEX_ALL') condLabel = `⚡ Apex BUY/SHORT/EXIT${tfTag}`;
      else if (a.condition === 'APEX_BUY') condLabel = `⚡ Apex ▲ BUY${tfTag}`;
      else if (a.condition === 'APEX_SHORT') condLabel = `⚡ Apex ▼ SHORT${tfTag}`;
      else if (a.condition === 'APEX_EXIT') condLabel = `⚡ Apex ✕ EXIT${tfTag}`;
      else if (a.condition === 'BLOODBATH_BUY') condLabel = `🩸 Bloodbath Buy${tfTag}`;
      else if (a.condition === 'TATTOO_SELL') condLabel = `💀 Tattoo Sell${tfTag}`;
      else if (a.condition === 'MM_LOCK_HIGH') condLabel = `🔒 MM Lock High${tfTag}`;
      else if (a.condition === 'MM_LOCK_LOW') condLabel = `🔒 MM Lock Low${tfTag}`;
      else if (a.condition === 'MM_TP_HIT') condLabel = `🔒 MM 1R Target Hit${tfTag}`;
      else if (a.condition === 'MM_SL_HIT') condLabel = `🔒 MM Stop Hit${tfTag}`;
      else if (a.condition === 'BUFFETT_BUY') condLabel = `🎩 Buffett Margin of Safety BUY${tfTag}`;
      else if (a.condition === 'BUFFETT_OVERVALUED') condLabel = `🎩 Buffett Overvalued TRIM${tfTag}`;
      else if (a.condition === 'MOAT_STRONG') condLabel = `🏰 Wide Moat (≥ 70)${tfTag}`;
      else if (a.condition === 'DRAWING_CROSS') condLabel = `Drawing Cross $${formatAssetPrice(targetP)}`;
      else if (a.condition === 'SCRIPT_ALERT') condLabel = `Script Alert`;

      const repeatBadge = (a.repeat_mode || 'ONCE').toUpperCase() === 'REPEAT'
        ? '<span style="font-size: 0.65rem; background: var(--color-accent-soft); color: var(--color-accent); padding: 1px 4px; border-radius: 3px; margin-left: 4px;">REPEAT</span>'
        : '';

      const countInfo = a.trigger_count > 0 ? `<span style="color: #f59e0b; font-size: 0.7rem; margin-left: 4px;">(${a.trigger_count}x)</span>` : '';
      let subText = (a.message || '').trim();
      if (a.condition && a.condition.startsWith('APEX_') && (!subText || subText === `${a.symbol} ${a.condition} 0.0` || subText === `${a.symbol} ${a.condition} 0` || subText === `${a.symbol} ${a.condition}`)) {
        const modeTxt = a.condition === 'APEX_ALL' ? 'BUY / SHORT / EXIT' : a.condition.replace('APEX_', '');
        subText = `⚡ Auto ${modeTxt}${tfTag} + Net PnL%`;
      }

      div.innerHTML = `
        <div style="flex: 1; overflow: hidden; padding-right: 6px;">
          <div class="wl-sym-title" style="display: flex; align-items: center; gap: 4px; flex-wrap: wrap;">
            <span>${escapeHtml(a.symbol)}</span>
            <span style="color: var(--color-accent); font-size: 0.75rem;">${escapeHtml(condLabel)}</span>
            ${repeatBadge}
            ${countInfo}
          </div>
          <div class="wl-sub" style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${escapeHtml(subText)}</div>
        </div>
        <button class="btn btn-danger-soft" style="padding: 2px 6px; font-size: 0.7rem; align-self: center;" data-del-alert="${escapeHtml(a.id)}" title="Delete Alert">✕</button>
      `;

      div.querySelector('[data-del-alert]').addEventListener('click', async () => {
        await apiFetch(`/api/alerts?id=${a.id}`, { method: 'DELETE' });
        await loadAlerts();
      });

      container.appendChild(div);
    });
  }

  const _inFlightTradeCloses = new Set();
  const _inFlightAlertTriggers = new Set();
  const _inFlightOrderActivations = new Set();
  const _lastAlertTriggerTimestamps = new Map();
  const _lastAlertBarTimes = new Map();
  const _lastSymbolPrices = new Map();
  const _lastAlertPrices = new Map();
  const _alertEvalThrottle = new Map();
  const _BAR_SCOPED_IND_CONDS = new Set([
    'EMA_CROSS_BULL', 'EMA_CROSS_BEAR', 'MACD_BULL_CROSS', 'MACD_BEAR_CROSS',
    'SUPERTREND_BULL', 'SUPERTREND_BEAR', 'BLOODBATH_BUY', 'TATTOO_SELL',
    'MM_LOCK_HIGH', 'MM_LOCK_LOW', 'MM_TP_HIT', 'MM_SL_HIT'
  ]);
  let _lastPortfolioRenderMs = 0;
  let _lastPaperPnlRenderMs = 0;

  async function sendLocalAlertNotification(title, body) {
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    try {
      if (navigator.serviceWorker && navigator.serviceWorker.ready) {
        const reg = await navigator.serviceWorker.ready;
        if (reg && typeof reg.showNotification === 'function') {
          return reg.showNotification(title, {
            body,
            icon: 'icons/icon-192.png',
            badge: 'icons/icon-192.png',
            vibrate: [200, 100, 200],
            tag: 'omnichart-alert-' + Date.now()
          });
        }
      }
      new Notification(title, {
        body,
        icon: 'icons/icon-192.png'
      });
    } catch (err) {
      console.warn('Local notification error:', err);
    }
  }

  // Check live price triggers for alerts, paper trade TP/SL, and pending limit orders
  async function checkLivePriceTriggers(symbol, curPrice) {
    if (typeof curPrice !== 'number' || isNaN(curPrice) || curPrice <= 0) return;
    const symUpper = String(symbol || '').toUpperCase();
    if (!symUpper) return;
    const nowMs = Date.now();

    // 1. Smart Alerts 2.0
    for (const a of [...(state.alerts || [])]) {
      if (!a || !a.active || String(a.symbol || '').toUpperCase() !== symUpper || _inFlightAlertTriggers.has(a.id)) continue;

      // Baseline per alert: the first tick after creation only records the price,
      // so an alert whose target is already passed no longer fires on creation.
      const prevAlertPrice = _lastAlertPrices.has(a.id) ? _lastAlertPrices.get(a.id) : null;
      _lastAlertPrices.set(a.id, curPrice);

      const condUpper = String(a.condition || '').toUpperCase().trim();
      const isApexCond = condUpper.startsWith('APEX_');
      const isRepeat = (a.repeat_mode || 'ONCE').toUpperCase() === 'REPEAT';
      const rawCooldownMs = (parseInt(a.cooldown_sec) || 60) * 1000;
      const cooldownMs = isApexCond ? Math.min(rawCooldownMs, 2000) : rawCooldownMs;
      const lastTriggered = _lastAlertTriggerTimestamps.get(a.id) || (a.triggered_at ? new Date(a.triggered_at).getTime() : 0);
      if (isRepeat && lastTriggered > 0 && (nowMs - lastTriggered) < cooldownMs) {
        continue; // In active cooldown
      }

      let triggered = false;
      let triggerDesc = '';
      let evalBarTime = 0;
      const targetP = typeof a.target_price === 'number' ? a.target_price : parseFloat(a.target_price || 0);
      const cfg = parseAlertConfig(a);
      const targetTfRaw = (cfg.interval || '').trim();
      const targetTf = targetTfRaw ? normalizeTimeframe(targetTfRaw) : '';

      let pane = state.panes.find(p =>
        p && p.options && String(p.options.symbol || '').toUpperCase() === symUpper &&
        Array.isArray(p.candles) && p.candles.length >= 2 &&
        (!targetTf || normalizeTimeframe(p.options.interval || '') === targetTf)
      );
      if (!pane && !targetTf) {
        pane = state.panes.find(p => p && p.options && String(p.options.symbol || '').toUpperCase() === symUpper && Array.isArray(p.candles) && p.candles.length >= 2);
      }

      let candles = pane ? pane.candles : null;
      if (!candles) {
        if (targetTf) {
          const cached = _bgAlertCandlesCache.get(`${symUpper}:${targetTf}`);
          if (cached && Array.isArray(cached.candles) && cached.candles.length >= 2) {
            candles = cached.candles;
          }
        } else {
          const fallbackTf = normalizeTimeframe(pane?.options?.interval || '') || '1h';
          let cached = _bgAlertCandlesCache.get(`${symUpper}:${fallbackTf}`);
          if (!cached) {
            const symPrefix = `${symUpper}:`;
            for (const [k, v] of _bgAlertCandlesCache.entries()) {
              if (k.startsWith(symPrefix) && v && Array.isArray(v.candles) && v.candles.length >= 2) {
                cached = v;
                break;
              }
            }
          }
          if (cached && Array.isArray(cached.candles) && cached.candles.length >= 2) {
            candles = cached.candles;
          }
        }
      }

      if (condUpper === 'PRICE_CROSS') {
        if (targetP > 0 && prevAlertPrice !== null && ((curPrice >= targetP && prevAlertPrice < targetP) || (curPrice <= targetP && prevAlertPrice > targetP))) {
          triggered = true;
          triggerDesc = `გადაკვეთა $${formatAssetPrice(targetP)}`;
        }
      } else if (condUpper === 'CROSS_ABOVE') {
        if (targetP > 0 && prevAlertPrice !== null && curPrice >= targetP && prevAlertPrice < targetP) {
          triggered = true;
          triggerDesc = `გადაკვეთა ზემოთ $${formatAssetPrice(targetP)}`;
        }
      } else if (condUpper === 'CROSS_BELOW') {
        if (targetP > 0 && prevAlertPrice !== null && curPrice <= targetP && prevAlertPrice > targetP) {
          triggered = true;
          triggerDesc = `გადაკვეთა ქვემოთ $${formatAssetPrice(targetP)}`;
        }
      } else if (condUpper === 'DRAWING_CROSS') {
        if (targetP > 0 && prevAlertPrice !== null) {
          if ((curPrice >= targetP && prevAlertPrice < targetP) || (curPrice <= targetP && prevAlertPrice > targetP)) {
            triggered = true;
            triggerDesc = `ფასმა გადაკვეთა ნახაზის დონე $${formatAssetPrice(targetP)}`;
          }
        }
      } else if (candles && typeof IndicatorsEngine !== 'undefined') {
        const lastC = candles[candles.length - 1];
        evalBarTime = lastC ? Number(lastC.time || 0) : 0;
        const evalKey = `${a.id}:${candles.length}:${lastC ? lastC.time : 0}:${lastC ? lastC.close : 0}`;
        const prevEval = _alertEvalThrottle.get(a.id);
        if (prevEval && prevEval.key === evalKey && (nowMs - prevEval.ts) < 1000) {
          continue;
        }
        _alertEvalThrottle.set(a.id, { key: evalKey, ts: nowMs });
        const closes = IndicatorsEngine.getCloses(candles);
        if (condUpper === 'RSI_ABOVE') {
          const rsi = IndicatorsEngine.rsi(closes, 14);
          const val = rsi[rsi.length - 1];
          const threshold = targetP > 0 ? targetP : 70;
          if (val !== null && val >= threshold) {
            triggered = true;
            triggerDesc = `RSI მიაღწია ${val.toFixed(1)}-ს (>= ${threshold})`;
          }
        } else if (condUpper === 'RSI_BELOW') {
          const rsi = IndicatorsEngine.rsi(closes, 14);
          const val = rsi[rsi.length - 1];
          const threshold = targetP > 0 ? targetP : 30;
          if (val !== null && val <= threshold) {
            triggered = true;
            triggerDesc = `RSI ჩამოვიდა ${val.toFixed(1)}-მდე (<= ${threshold})`;
          }
        } else if (condUpper === 'EMA_CROSS_BULL') {
          const emaFast = IndicatorsEngine.ema(closes, 9);
          const emaSlow = IndicatorsEngine.ema(closes, 21);
          const cross = IndicatorsEngine.crossover(emaFast, emaSlow);
          if (cross[cross.length - 1]) {
            triggered = true;
            triggerDesc = `EMA 9-მ გადაკვეთა EMA 21 ზემოთ (Bullish Cross)`;
          }
        } else if (condUpper === 'EMA_CROSS_BEAR') {
          const emaFast = IndicatorsEngine.ema(closes, 9);
          const emaSlow = IndicatorsEngine.ema(closes, 21);
          const cross = IndicatorsEngine.crossunder(emaFast, emaSlow);
          if (cross[cross.length - 1]) {
            triggered = true;
            triggerDesc = `EMA 9-მ გადაკვეთა EMA 21 ქვემოთ (Bearish Cross)`;
          }
        } else if (condUpper === 'MACD_BULL_CROSS') {
          const m = IndicatorsEngine.macd(closes, 12, 26, 9);
          const cross = IndicatorsEngine.crossover(m.macd, m.signal);
          if (cross[cross.length - 1]) {
            triggered = true;
            triggerDesc = `MACD-მ გადაკვეთა Signal ხაზი ზემოთ (Bullish Cross)`;
          }
        } else if (condUpper === 'MACD_BEAR_CROSS') {
          const m = IndicatorsEngine.macd(closes, 12, 26, 9);
          const cross = IndicatorsEngine.crossunder(m.macd, m.signal);
          if (cross[cross.length - 1]) {
            triggered = true;
            triggerDesc = `MACD-მ გადაკვეთა Signal ხაზი ქვემოთ (Bearish Cross)`;
          }
        } else if (condUpper === 'SUPERTREND_BULL') {
          const st = IndicatorsEngine.supertrend(candles, 10, 3);
          const dir = st.direction;
          if (dir[dir.length - 1] === 1 && dir[dir.length - 2] === -1) {
            triggered = true;
            triggerDesc = `SuperTrend შეიცვალა Bullish-ად (🟢 Green)`;
          }
        } else if (condUpper === 'SUPERTREND_BEAR') {
          const st = IndicatorsEngine.supertrend(candles, 10, 3);
          const dir = st.direction;
          if (dir[dir.length - 1] === -1 && dir[dir.length - 2] === 1) {
            triggered = true;
            triggerDesc = `SuperTrend შეიცვალა Bearish-ად (🔴 Red)`;
          }
        } else if (isApexCond && typeof IndicatorsEngine.evaluateApexAlertSignal === 'function') {
          const apexParams = Object.assign({}, cfg.indParams || getActiveApexParams(pane, symbol) || {});
          const seenSet = _getApexSeenSet(a.id);
          const createdSec = a.created_at ? Math.floor(new Date(a.created_at).getTime() / 1000) : 0;
          const trigSec = a.triggered_at ? Math.floor(new Date(a.triggered_at).getTime() / 1000) : 0;
          const tfSec = _intervalToSec(targetTf || pane?.options?.interval || '');
          const refSec = Math.max(createdSec, trigSec);
          const baselineBarTime = refSec > 0 ? Math.max(0, refSec - tfSec) : 0;
          const apexEval = IndicatorsEngine.evaluateApexAlertSignal(candles, condUpper, apexParams, seenSet, baselineBarTime);
          if (apexEval && apexEval.triggered) {
            _saveApexSeenSet(a.id, seenSet);
            triggered = true;
            triggerDesc = apexEval.description;
          }
        } else if (condUpper === 'BLOODBATH_BUY') {
          const se = IndicatorsEngine.calculateSentimentExtreme(candles, { length: 20, rsiLength: 14, bloodLevel: targetP > 0 ? targetP : 15, tattooLevel: 85 }, pane?._futuresMetrics);
          const sig = se.signals;
          if (sig.bloodBuy[sig.bloodBuy.length - 1]) {
            const lastVal = se.sentiment[se.sentiment.length - 1];
            triggered = true;
            triggerDesc = `🩸 Bloodbath Capitulation Climax! სენტიმენტი: ${lastVal !== null ? lastVal.toFixed(1) : '<= 15'}`;
          }
        } else if (condUpper === 'TATTOO_SELL') {
          const se = IndicatorsEngine.calculateSentimentExtreme(candles, { length: 20, rsiLength: 14, bloodLevel: 15, tattooLevel: targetP > 0 ? targetP : 85 }, pane?._futuresMetrics);
          const sig = se.signals;
          if (sig.tattooSell[sig.tattooSell.length - 1]) {
            const lastVal = se.sentiment[se.sentiment.length - 1];
            triggered = true;
            triggerDesc = `💀 Tattoo Euphoria Climax! სენტიმენტი: ${lastVal !== null ? lastVal.toFixed(1) : '>= 85'}`;
          }
        } else if (condUpper.startsWith('MM_') && typeof IndicatorsEngine.calculateMMSessionLock === 'function') {
          const mm = IndicatorsEngine.calculateMMSessionLock(candles, Object.assign({}, cfg.indParams || {}));
          if (mm && mm.success && mm.stats) {
            const lastBar = candles.length - 1;
            const st = mm.stats;
            if (condUpper === 'MM_LOCK_HIGH' && st.lastLockBar === lastBar && st.lastLockType === 'HIGH') {
              triggered = true;
              triggerDesc = `🔒 MM Locked High (${mm.params.lockMinutes}m) confirmed`;
            } else if (condUpper === 'MM_LOCK_LOW' && st.lastLockBar === lastBar && st.lastLockType === 'LOW') {
              triggered = true;
              triggerDesc = `🔒 MM Locked Low (${mm.params.lockMinutes}m) confirmed`;
            } else if (condUpper === 'MM_TP_HIT' && st.lastTradeExitBar === lastBar && st.lastTradeOutcome === 'TP') {
              triggered = true;
              triggerDesc = `🔒 MM ${mm.params.targetR}R Target Hit`;
            } else if (condUpper === 'MM_SL_HIT' && st.lastTradeExitBar === lastBar && st.lastTradeOutcome === 'SL') {
              triggered = true;
              triggerDesc = `🔒 MM Stop Loss Hit`;
            }
          }
        } else if ((condUpper === 'BUFFETT_BUY' || condUpper === 'BUFFETT_OVERVALUED' || condUpper === 'MOAT_STRONG') && typeof IndicatorsEngine.calculateBuffettValueOverlay === 'function') {
          let fundData = (pane && pane._stockFundamentals && String(pane._stockFundamentals.symbol || '').toUpperCase() === symUpper && pane._stockFundamentals.ok)
            ? pane._stockFundamentals
            : (_stockFundamentalsCache.get(symUpper) || null);
          if (!fundData) {
            _inFlightAlertTriggers.add(a.id);
            try {
              fundData = await fetchStockFundamentalsData(pane || { options: { symbol: symUpper } }).catch(() => null);
            } finally {
              _inFlightAlertTriggers.delete(a.id);
            }
          }
          if (fundData && fundData.ok && fundData.isEquity !== false) {
            const lastBar = candles.length - 1;
            if (condUpper === 'MOAT_STRONG' && typeof IndicatorsEngine.calculateBuffettMoatScore === 'function') {
              const moatRes = IndicatorsEngine.calculateBuffettMoatScore(candles, Object.assign({}, cfg.indParams || {}), fundData);
              const lastMoat = moatRes?.moatScoreSeries?.[lastBar] ?? moatRes?.summary?.moatScore;
              const threshold = targetP > 0 ? targetP : 70;
              if (moatRes && moatRes.hasData && lastMoat !== null && lastMoat !== undefined && Number(lastMoat) >= threshold) {
                triggered = true;
                const fSc = moatRes.summary?.piotroskiFScore;
                triggerDesc = `🏰 Strong Moat Score ${Number(lastMoat).toFixed(0)}/100 (>= ${threshold})${fSc !== null && fSc !== undefined ? ` | F-Score ${fSc}/9` : ''}`;
              }
            } else {
              const bvRes = IndicatorsEngine.calculateBuffettValueOverlay(candles, Object.assign({}, cfg.indParams || {}), fundData);
              if (bvRes && bvRes.hasData) {
                const sm = bvRes.summary || {};
                const mosTarget = sm.activeMosTarget;
                const ovTarget = sm.activeOvervaluedTarget;
                const discStr = Number.isFinite(sm.discountPct) ? `${sm.discountPct.toFixed(1)}%` : '--';
                if (condUpper === 'BUFFETT_BUY' && (bvRes.buySignals?.[lastBar] || (mosTarget > 0 && curPrice <= mosTarget && sm.qualityOk !== false))) {
                  triggered = true;
                  triggerDesc = `🏛️ Buffett Margin of Safety Buy (Discount ${discStr}, Moat ${sm.moatScore ?? '--'}/100)`;
                } else if (condUpper === 'BUFFETT_OVERVALUED' && (bvRes.closeSignals?.[lastBar] || bvRes.rawSell?.[lastBar] || (ovTarget > 0 && curPrice >= ovTarget))) {
                  triggered = true;
                  triggerDesc = `⚠️ Buffett Overvalued Trim Zone (Premium/Discount ${discStr})`;
                }
              }
            }
          }
        } else if (condUpper === 'SCRIPT_ALERT') {
          if (pane && pane._lastScriptResult && Array.isArray(pane._lastScriptResult.alertConditions)) {
            const triggeredCond = pane._lastScriptResult.alertConditions.find(ac => ac.triggered);
            if (triggeredCond) {
              triggered = true;
              triggerDesc = `${triggeredCond.title}: ${triggeredCond.message}`;
            }
          }
        }
      }

      if (triggered && isRepeat && _BAR_SCOPED_IND_CONDS.has(condUpper) && evalBarTime > 0) {
        if (_lastAlertBarTimes.get(a.id) === evalBarTime) {
          continue;
        }
      }

      if (triggered) {
        if (_inFlightAlertTriggers.has(a.id)) continue;
        _inFlightAlertTriggers.add(a.id);
        const prevActive = a.active;
        const prevTriggered = a.triggered;
        const prevCount = a.trigger_count;
        const prevTrigAt = a.triggered_at;
        const prevTs = _lastAlertTriggerTimestamps.get(a.id);
        const prevBarTime = _lastAlertBarTimes.get(a.id);

        _lastAlertTriggerTimestamps.set(a.id, Date.now());
        if (_BAR_SCOPED_IND_CONDS.has(condUpper) && evalBarTime > 0) {
          _lastAlertBarTimes.set(a.id, evalBarTime);
        }
        if (!isRepeat) {
          a.active = 0;
        }
        a.triggered = 1;
        a.trigger_count = (a.trigger_count || 0) + 1;
        a.triggered_at = new Date().toISOString();

        playAudioPing('alert');
        const customNote = (a.message || '').trim();
        const isGenericMsg = !customNote || customNote.includes('APEX_') || customNote === 'CLI Alert';
        const alertMsg = isApexCond
          ? (isGenericMsg ? `${a.symbol} ${triggerDesc}` : `${a.symbol} ${triggerDesc} (${customNote})`)
          : (customNote || `${a.symbol} ${triggerDesc}`);
        showToast(`🔔 ${alertMsg}`, 'warn', 5500);

        // Native / ServiceWorker Local Notification + Remote Web Push
        sendLocalAlertNotification(`🔔 OmniChart Alert: ${a.symbol}`, alertMsg);
        if (typeof firePushAlerts === 'function') {
          firePushAlerts(`🔔 OmniChart Alert: ${a.symbol}`, alertMsg);
        }

        // Pro Features Alert History Logger
        if (window.OmniProFeatures && typeof window.OmniProFeatures.logTriggeredAlert === 'function') {
          window.OmniProFeatures.logTriggeredAlert(a, alertMsg);
        }

        renderAlertsUI();

        try {
          const trigResp = await apiFetch('/api/alerts/trigger', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: a.id })
          });
          if (!trigResp || !trigResp.ok) throw new Error(`HTTP ${trigResp?.status || 0}`);
          await loadAlerts();
        } catch (e) {
          console.error('Error triggering alert:', e);
          a.active = prevActive;
          a.triggered = prevTriggered;
          a.trigger_count = prevCount;
          a.triggered_at = prevTrigAt;
          if (prevTs !== undefined) _lastAlertTriggerTimestamps.set(a.id, prevTs);
          else _lastAlertTriggerTimestamps.delete(a.id);
          if (prevBarTime !== undefined) _lastAlertBarTimes.set(a.id, prevBarTime);
          else _lastAlertBarTimes.delete(a.id);
          renderAlertsUI();
        } finally {
          _inFlightAlertTriggers.delete(a.id);
        }
      }
    }

    _lastSymbolPrices.set(symUpper, curPrice);

    // 2. Paper Trades TP / SL
    for (const t of [...(state.openTrades || [])]) {
      if (!t || t._processing) continue;
      if (String(t.symbol || '').toUpperCase() === symUpper && t.status !== 'CLOSED' && !_inFlightTradeCloses.has(t.id)) {
        let closeReason = null;
        const isLong = (t.side || 'LONG').toUpperCase() === 'LONG' || (t.side || '').toUpperCase() === 'BUY';
        if (isLong) {
          if (t.tp_price && curPrice >= t.tp_price) closeReason = 'Take Profit Hit';
          if (t.sl_price && curPrice <= t.sl_price) closeReason = 'Stop Loss Hit';
        } else {
          if (t.tp_price && curPrice <= t.tp_price) closeReason = 'Take Profit Hit';
          if (t.sl_price && curPrice >= t.sl_price) closeReason = 'Stop Loss Hit';
        }

        if (closeReason) {
          const prevStatus = t.status;
          t._processing = true;
          _inFlightTradeCloses.add(t.id);
          t.status = 'CLOSED';
          try {
            const closeResp = await apiFetch('/api/trades/close', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ id: t.id, exitPrice: curPrice, reason: closeReason })
            });
            if (!closeResp || !closeResp.ok) throw new Error(`HTTP ${closeResp?.status || 0}`);
            playAudioPing('alert');
            showToast(`Trade #${t.id} AUTO-CLOSED: ${closeReason} at $${formatAssetPrice(curPrice)}`, 'success');
            await loadTrades();
          } catch (e) {
            console.error('Error auto-closing trade:', e);
            t.status = prevStatus;
            t._processing = false;
          } finally {
            _inFlightTradeCloses.delete(t.id);
          }
        }
      }
    }

    // 3. Pending Limit Orders activation
    if (state.pendingTrades && state.pendingTrades.length > 0) {
      for (const pt of [...state.pendingTrades]) {
        if (!pt || pt._processing) continue;
        if (String(pt.symbol || '').toUpperCase() === symUpper && pt.status === 'PENDING' && !_inFlightOrderActivations.has(pt.id)) {
          const isLong = (pt.side || 'LONG').toUpperCase() === 'LONG' || (pt.side || '').toUpperCase() === 'BUY';
          let triggered = false;
          if (isLong && curPrice <= pt.entry_price) triggered = true;
          if (!isLong && curPrice >= pt.entry_price) triggered = true;
          if (triggered) {
            const prevStatus = pt.status;
            pt._processing = true;
            _inFlightOrderActivations.add(pt.id);
            pt.status = 'OPEN';
            try {
              const actResp = await apiFetch('/api/trades/activate', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ id: pt.id, fillPrice: pt.entry_price })
              });
              if (!actResp || !actResp.ok) throw new Error(`HTTP ${actResp?.status || 0}`);
              playAudioPing('order');
              showToast(`Pending Limit Order #${pt.id} FILLED at $${formatAssetPrice(pt.entry_price)}!`, 'success');
              await loadTrades();
            } catch (e) {
              console.error('Error activating pending trade:', e);
              pt.status = prevStatus;
              pt._processing = false;
            } finally {
              _inFlightOrderActivations.delete(pt.id);
            }
          }
        }
      }
    }

    // 4. Update Portfolio Dashboard if active & visible (throttled)
    const portPanel = document.getElementById('panel-portfolio');
    const bottomDock = document.getElementById('bottom-dock');
    if (portPanel && portPanel.classList.contains('active') && (!bottomDock || !bottomDock.classList.contains('collapsed'))) {
      if ((nowMs - _lastPortfolioRenderMs) >= 400) {
        _lastPortfolioRenderMs = nowMs;
        renderPortfolioDashboard();
      }
    }

    // 5. Live PnL refresh for the Paper Trading Terminal (in-place, throttled)
    const paperPanel = document.getElementById('panel-paper-trading');
    if (paperPanel && paperPanel.classList.contains('active') && bottomDock && !bottomDock.classList.contains('collapsed')) {
      if ((nowMs - _lastPaperPnlRenderMs) >= 500) {
        _lastPaperPnlRenderMs = nowMs;
        updateOpenTradesPnlLive();
      }
    }
  }

  async function loadWorkspaces() {
    try {
      const resp = await apiFetch('/api/workspaces');
      let list = await resp.json();
      if (!Array.isArray(list) || list.length === 0) {
        list = JSON.parse(JSON.stringify(DEFAULT_STATIC_WORKSPACES));
      }

      // One-time migration: ensure BTC 1W with Gaussian + MACD + Stoch RSI is set as default
      const hasMigrated = localStorage.getItem('ocs.default_btc_1w_v3');
      if (!hasMigrated) {
        const defaultWs = list.find(w => w.name === 'Default Pro Workspace' || w.name === 'ნაგულისხმევი სამუშაო სივრცე') || list[0];
        if (defaultWs && defaultWs.panes && defaultWs.panes[0]) {
          defaultWs.panes[0].symbol = 'BTCUSDT';
          defaultWs.panes[0].interval = '1W';
          defaultWs.panes[0].showVpvr = false;
          defaultWs.panes[0].showOrderbookWalls = false;
          defaultWs.panes[0].showVolume = true;
          defaultWs.panes[0].indicators = [
            { id: "gaussian_1", mappingId: "ind-gaussian", type: "GAUSSIAN", overlay: true, enabled: true, params: { period: 144, poles: 4, mult: 1.414 } },
            { id: "macd_1", mappingId: "ind-macd", type: "MACD", overlay: false, enabled: true, params: { fast: 12, slow: 26, signal: 9 } },
            { id: "stoch_rsi_1", mappingId: "ind-stoch-rsi", type: "STOCH_RSI", overlay: false, enabled: true, params: { rsiPeriod: 14, stochPeriod: 14, kSmooth: 3, dSmooth: 3 } }
          ];
        }
        if (!state.pinnedTfs.some(t => t.toUpperCase() === '1W')) {
          state.pinnedTfs.push('1W');
          safeSetItem('ocs.pinned_tfs', JSON.stringify(state.pinnedTfs));
        }
        safeSetItem('ocs.workspaces', JSON.stringify(list));
        safeSetItem('ocs.default_btc_1w_v3', '1');
      }

      state.workspacesList = list;
      const active = list.find(w => w.isActive) || list[0];
      await applyWorkspace(active);
      renderWorkspacesMenu();
    } catch (e) {
      console.error('Workspaces load error:', e);
    }
  }

  // --- 10. Global Keyboard Shortcuts ---
  function setupKeyboardShortcuts() {
    window.addEventListener('keydown', (e) => {
      const activeEl = document.activeElement;
      const isInput = activeEl && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA' || activeEl.tagName === 'SELECT' || activeEl.isContentEditable);
      const isOpenDialog = !!document.querySelector('dialog[open]');

      // Alt+S: Quick Symbol Search Modal (Ctrl+K is reserved for Command Palette)
      if (e.altKey && !e.ctrlKey && !e.metaKey && (e.code === 'KeyS' || e.key === 's' || e.key === 'S')) {
        e.preventDefault();
        openSymbolSearchModal();
        return;
      }

      // Alt+F: Maximize / Restore Main Chart Pane (collapse bottom indicator subpanes)
      if (e.altKey && !e.ctrlKey && !e.metaKey && (e.code === 'KeyF' || e.key === 'f' || e.key === 'F')) {
        e.preventDefault();
        if (typeof state._toggleMaximizeMainChart === 'function') {
          state._toggleMaximizeMainChart();
        }
        return;
      }

      // Alt+B: Toggle Right Studio Sidebar collapse/expand (desktop)
      if (e.altKey && !e.ctrlKey && !e.metaKey && (e.code === 'KeyB' || e.key === 'b' || e.key === 'B')) {
        e.preventDefault();
        if (typeof state._toggleSidebar === 'function') {
          state._toggleSidebar();
        }
        return;
      }

      if (isInput || isOpenDialog) return; // Don't intercept typing/selecting or open modal dialogs

      const activePane = state.panes[state.activeSlotIndex];

      // Ctrl+C / Cmd+C: copy the selected drawing to the internal clipboard
      if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.code === 'KeyC' || e.key === 'c' || e.key === 'C') && activePane && activePane.selectedDrawing) {
        e.preventDefault();
        if (typeof activePane.copySelectedDrawing === 'function' && activePane.copySelectedDrawing()) {
          showToast('ნახაზი დაკოპირდა — Ctrl+V ჩასასმელად', 'info', 1500);
        }
        return;
      }

      // Ctrl+V / Cmd+V: paste the copied drawing (same size & angle, selected for dragging)
      if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.code === 'KeyV' || e.key === 'v' || e.key === 'V') && activePane) {
        if (typeof activePane.pasteDrawing === 'function') {
          const pasted = activePane.pasteDrawing();
          if (pasted) {
            e.preventDefault();
            showToast('ნახაზი ჩაისვა — გადაათრიე სასურველ ადგილას', 'info', 2000);
            return;
          }
        }
      }

      // Escape: reset tool / deselect, close dropdowns, or restore maximized main chart pane
      if (e.key === 'Escape') {
        closeAllDropdowns();
        if (activePane && activePane.mainPaneMaximized && activePane.activeTool === 'cursor' && !activePane.selectedDrawing) {
          activePane.setMainPaneMaximized(false);
          if (typeof state._syncMaximizeChartBtn === 'function') state._syncMaximizeChartBtn();
          return;
        }
        if (activePane) {
          activePane.activeTool = 'cursor';
          activePane.currentDrawing = null;
          activePane.selectedDrawing = null;
          if (activePane.onToolReset) activePane.onToolReset();
          activePane.render();
        }
        return;
      }

      // Space: Step 1 bar forward in Bar Replay across all visible replay panes
      if (e.code === 'Space' && activePane && activePane.replayMode) {
        e.preventDefault();
        const visCount = state.layout === '1x1' ? 1 : (state.layout === '2x2' ? 4 : 2);
        state.panes.slice(0, visCount).forEach(p => {
          if (p && p.replayMode) p.stepReplayForward();
        });
        return;
      }

      // Ctrl+Z: Undo last drawing
      if ((e.ctrlKey || e.metaKey) && (e.code === 'KeyZ' || e.key === 'z' || e.key === 'Z') && !e.shiftKey && activePane) {
        e.preventDefault();
        const ok = activePane.undo();
        if (ok) showToast('Drawing reverted (Undo ↶)', 'info', 1200);
        else showToast('Nothing to undo', 'info', 1000);
        return;
      }

      // Ctrl+Y or Ctrl+Shift+Z: Redo last drawing
      if ((((e.ctrlKey || e.metaKey) && (e.code === 'KeyY' || e.key === 'y' || e.key === 'Y')) ||
           ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.code === 'KeyZ' || e.key === 'z' || e.key === 'Z'))) && activePane) {
        e.preventDefault();
        const ok = activePane.redo();
        if (ok) showToast('Drawing restored (Redo ↷)', 'info', 1200);
        else showToast('Nothing to redo', 'info', 1000);
        return;
      }

      // Delete or Backspace: delete selected drawing
      if ((e.key === 'Delete' || e.key === 'Backspace') && activePane && activePane.selectedDrawing) {
        e.preventDefault();
        const ok = activePane.deleteSelectedDrawing();
        if (ok) showToast('Drawing removed', 'info');
        return;
      }

      // Drawing tool shortcuts use Alt+<key> so Type-on-Chart owns plain typing
      if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;

      const codeToolMap = {
        'KeyM': '__magnet__',
        'KeyT': 'trendline',
        'KeyH': 'horizontal',
        'KeyV': 'vertical',
        'KeyG': 'fib',
        'KeyR': 'rect',
        'KeyL': 'long',
        'KeyK': 'short',
        'KeyU': 'ruler',
        'KeyE': 'extline',
        'KeyJ': 'hray',
        'KeyX': 'crossline'
      };
      const lowerKey = (e.key || '').toLowerCase();
      const keyToolMap = {
        'm': '__magnet__',
        't': 'trendline',
        'h': 'horizontal',
        'v': 'vertical',
        'g': 'fib',
        'r': 'rect',
        'l': 'long',
        'k': 'short',
        'u': 'ruler',
        'e': 'extline',
        'j': 'hray',
        'x': 'crossline'
      };
      const mappedAction = codeToolMap[e.code] || keyToolMap[lowerKey];
      if (mappedAction === '__magnet__') {
        e.preventDefault();
        const magBtn = document.getElementById('btn-magnet-toggle');
        if (magBtn) magBtn.click();
        return;
      }

      if (mappedAction && activePane) {
        e.preventDefault();
        const toolName = mappedAction;
        activePane.activeTool = toolName;
        document.querySelectorAll('#drawing-toolbar .tool-btn[data-tool]').forEach(b => {
          b.classList.toggle('active', b.dataset.tool === toolName);
        });
        showToast(`TOOL: ${toolName.toUpperCase()}`, 'info', 1200);
      }
    });
  }

  // --- 11. PWA & Native Mobile Features ---
  function registerServiceWorker() {
    if ('serviceWorker' in navigator) {
      window.addEventListener('load', () => {
        navigator.serviceWorker.register('/sw.js')
          .then(reg => {
            console.log('OmniChart PWA Service Worker registered:', reg.scope);
          })
          .catch(err => {
            console.warn('PWA Service Worker registration failed:', err);
          });
      });
    }
  }

  let deferredInstallPrompt = null;
  const PWA_DISMISS_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000;
  function isPwaBannerAllowed() {
    if ((window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator?.standalone === true) {
      return false;
    }
    try {
      const dismissedAt = parseInt(localStorage.getItem('ocs.pwa_dismissed_at') || '0', 10);
      return !Number.isFinite(dismissedAt) || (Date.now() - dismissedAt) > PWA_DISMISS_COOLDOWN_MS;
    } catch (_) {
      return true;
    }
  }

  function setupPwaInstallPrompt() {
    const banner = document.getElementById('pwa-install-banner');
    const btnInstall = document.getElementById('btn-pwa-install');
    const btnDismiss = document.getElementById('btn-pwa-dismiss');

    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      deferredInstallPrompt = e;
      if (banner && isPwaBannerAllowed()) {
        banner.classList.remove('hidden');
      }
    });

    if (btnInstall) {
      btnInstall.addEventListener('click', async () => {
        if (!deferredInstallPrompt) return;
        banner.classList.add('hidden');
        deferredInstallPrompt.prompt();
        const { outcome } = await deferredInstallPrompt.userChoice;
        if (outcome === 'accepted') {
          showToast('OmniChart Pro installed successfully!', 'success');
        }
        deferredInstallPrompt = null;
      });
    }

    if (btnDismiss) {
      btnDismiss.addEventListener('click', () => {
        if (banner) banner.classList.add('hidden');
        safeSetItem('ocs.pwa_dismissed_at', String(Date.now()));
      });
    }

    window.addEventListener('appinstalled', () => {
      if (banner) banner.classList.add('hidden');
      deferredInstallPrompt = null;
      showToast('OmniChart Pro installed on your device', 'success');
    });
  }

  function setupMobileNavigation() {
    const bottomNav = document.getElementById('mobile-bottom-nav');
    const backdrop = document.getElementById('mobile-sheet-backdrop');
    const sidebar = document.getElementById('studio-sidebar');
    const drawingToolbar = document.getElementById('drawing-toolbar');
    const bottomDock = document.getElementById('bottom-dock');
    let lastStudioTab = 'ai-studio';

    document.querySelectorAll('.dock-tab-btn').forEach(b => {
      b.addEventListener('click', () => {
        if (b.dataset.dock && b.dataset.dock !== 'paper-trading') {
          lastStudioTab = b.dataset.dock;
        }
      });
    });

    if (backdrop) {
      backdrop.addEventListener('click', closeAllMobileSheets);
    }

    if (bottomNav) {
      bottomNav.querySelectorAll('.mb-nav-item').forEach(btn => {
        btn.addEventListener('click', () => {
          if (navigator.vibrate) {
            try { navigator.vibrate(6); } catch (_) {}
          }

          const nav = btn.dataset.nav;

          if (nav === 'chart') {
            closeAllMobileSheets();
            return;
          }

          if (nav === 'indicators') {
            const wasOpenOnInd = sidebar?.classList.contains('mobile-open') &&
              document.getElementById('sb-panel-indicators')?.classList.contains('active');
            closeAllMobileSheets();
            if (!wasOpenOnInd) {
              openIndicatorsModal({ toggle: false });
            }
            return;
          }

          document.querySelectorAll('.mb-nav-item').forEach(b => b.classList.remove('active'));
          btn.classList.add('active');

          if (nav === 'markets') {
            const isIndActive = document.getElementById('sb-panel-indicators')?.classList.contains('active');
            const willOpen = !sidebar?.classList.contains('mobile-open') || isIndActive;
            closeAllMobileSheets();
            if (willOpen && sidebar) {
              activateSidebarTab('watchlist');
              btn.classList.add('active');
              sidebar.classList.add('mobile-open');
              if (backdrop) backdrop.classList.add('active');
            }
          } else if (nav === 'draw') {
            const willOpen = !drawingToolbar?.classList.contains('mobile-open');
            closeAllMobileSheets();
            if (willOpen && drawingToolbar) {
              btn.classList.add('active');
              drawingToolbar.classList.add('mobile-open');
              if (backdrop) backdrop.classList.add('active');
            }
          } else if (nav === 'trade') {
            const isTradeOpen = bottomDock?.classList.contains('mobile-open') &&
              !bottomDock?.classList.contains('collapsed') &&
              document.getElementById('panel-paper-trading')?.classList.contains('active');
            closeAllMobileSheets();
            if (!isTradeOpen && bottomDock) {
              if (window.OmniProFeatures?.openDockTab) {
                window.OmniProFeatures.openDockTab('paper-trading');
              } else {
                btn.classList.add('active');
                bottomDock.classList.remove('collapsed');
                bottomDock.classList.add('mobile-open');
                document.querySelectorAll('.dock-tab-btn').forEach(b => b.classList.toggle('active', b.dataset.dock === 'paper-trading'));
                document.querySelectorAll('.dock-panel').forEach(p => p.classList.toggle('active', p.id === 'panel-paper-trading'));
                if (backdrop) backdrop.classList.add('active');
              }
            }
          } else if (nav === 'studio') {
            const isStudioOpen = bottomDock?.classList.contains('mobile-open') &&
              !bottomDock?.classList.contains('collapsed') &&
              !document.getElementById('panel-paper-trading')?.classList.contains('active');
            closeAllMobileSheets();
            if (!isStudioOpen && bottomDock) {
              if (window.OmniProFeatures?.openDockTab) {
                window.OmniProFeatures.openDockTab(lastStudioTab);
              } else {
                btn.classList.add('active');
                bottomDock.classList.remove('collapsed');
                bottomDock.classList.add('mobile-open');
                document.querySelectorAll('.dock-tab-btn').forEach(b => b.classList.toggle('active', b.dataset.dock === lastStudioTab));
                document.querySelectorAll('.dock-panel').forEach(p => p.classList.toggle('active', p.id === `panel-${lastStudioTab}`));
                if (backdrop) backdrop.classList.add('active');
              }
            }
          }
        });
      });
    }

    function handleHashNavigation() {
      const hash = (window.location.hash || '').toLowerCase().replace('#', '').trim();
      if (!hash) return;
      const isMobileViewport = window.innerWidth <= 900;
      if (hash === 'chart') {
        closeAllMobileSheets();
      } else if (hash === 'markets' || hash === 'watchlist') {
        closeAllMobileSheets();
        activateSidebarTab('watchlist');
        if (isMobileViewport && sidebar) {
          sidebar.classList.add('mobile-open');
          if (backdrop) backdrop.classList.add('active');
        } else if (!isMobileViewport && typeof state._toggleSidebar === 'function') {
          state._toggleSidebar(false);
        }
      } else if (hash === 'draw') {
        closeAllMobileSheets();
        if (isMobileViewport && drawingToolbar) {
          drawingToolbar.classList.add('mobile-open');
          if (backdrop) backdrop.classList.add('active');
        }
      } else if (hash === 'trade' || hash === 'trades' || hash === 'paper-trading') {
        closeAllMobileSheets();
        if (window.OmniProFeatures?.openDockTab) {
          window.OmniProFeatures.openDockTab('paper-trading');
        } else if (bottomDock) {
          bottomDock.classList.remove('collapsed');
          document.querySelectorAll('.dock-tab-btn').forEach(b => b.classList.toggle('active', b.dataset.dock === 'paper-trading'));
          document.querySelectorAll('.dock-panel').forEach(p => p.classList.toggle('active', p.id === 'panel-paper-trading'));
          if (isMobileViewport) {
            bottomDock.classList.add('mobile-open');
            if (backdrop) backdrop.classList.add('active');
          }
        }
      } else if (hash === 'studio' || hash === 'strategy-tester') {
        closeAllMobileSheets();
        if (window.OmniProFeatures?.openDockTab) {
          window.OmniProFeatures.openDockTab('strategy-tester');
        }
      } else if (hash === 'indicators') {
        closeAllMobileSheets();
        openIndicatorsModal();
      } else if (hash === 'ai' || hash === 'ai-studio') {
        closeAllMobileSheets();
        if (window.OmniProFeatures?.openDockTab) {
          window.OmniProFeatures.openDockTab('ai-studio');
        }
      }
    }

    window.addEventListener('hashchange', handleHashNavigation);
    if (window.location.hash) {
      setTimeout(handleHashNavigation, 150);
    }
  }

  // --- 12. Strategy Tester Controller ---
  function setupStrategyTester() {
    const ST = window.StrategyTesterEngine;
    const btnRun = document.getElementById('btn-run-backtest');
    const selectStrategy = document.getElementById('select-backtest-strategy');
    const selectSignalMode = document.getElementById('select-backtest-signal-mode');
    const selectTf = document.getElementById('select-backtest-tf');
    const searchIndInput = document.getElementById('input-bt-ind-search');
    const statusMsg = document.getElementById('backtest-status-msg');

    const netProfitEl = document.getElementById('bt-net-profit');
    const buyHoldCmpEl = document.getElementById('bt-buy-hold-cmp');
    const winRateEl = document.getElementById('bt-win-rate');
    const profitFactorEl = document.getElementById('bt-profit-factor');
    const maxDdEl = document.getElementById('bt-max-dd');
    const totalTradesEl = document.getElementById('bt-total-trades');
    const expectancyEl = document.getElementById('bt-expectancy');
    const sharpeEl = document.getElementById('bt-sharpe-ratio');

    const canvas = document.getElementById('equity-curve-canvas');
    const btnToggleTrades = document.getElementById('btn-toggle-backtest-trades');
    const btnApplyToChart = document.getElementById('btn-apply-bt-to-chart');
    const btnExportCsv = document.getElementById('btn-export-backtest-csv');
    const btnToggleOptions = document.getElementById('btn-toggle-bt-options');
    const advOptionsPanel = document.getElementById('bt-advanced-options');

    const settingsBar = document.getElementById('strategy-settings-bar');
    const optParamSelect = document.getElementById('select-optimizer-param');
    const optRangeStart = document.getElementById('input-opt-range-start');
    const optRangeEnd = document.getElementById('input-opt-range-end');
    const optRangeStep = document.getElementById('input-opt-range-step');
    const optSortSelect = document.getElementById('select-opt-sort');
    const btnRunOpt = document.getElementById('btn-start-optimization');
    const btnCancelOpt = document.getElementById('btn-cancel-optimization');
    const optProgressLine = document.getElementById('opt-progress-line');
    const optTableContainer = document.getElementById('optimizer-table-container');
    const optTbody = document.getElementById('optimizer-results-tbody');

    const tradesTbody = document.getElementById('bt-trades-tbody');
    const tradesTabBtn = document.getElementById('bt-tab-btn-trades');

    const compareScopeSelect = document.getElementById('select-bt-compare-scope');
    const btnStartCompare = document.getElementById('btn-start-bt-compare');
    const btnCancelCompare = document.getElementById('btn-cancel-bt-compare');
    const compareProgressEl = document.getElementById('bt-compare-progress');
    const compareTableContainer = document.getElementById('bt-compare-table-container');
    const compareTbody = document.getElementById('bt-compare-tbody');

    const filterSelect = document.getElementById('bt-opt-filter');
    const filterParamsWrap = document.getElementById('bt-opt-filter-params');
    const rangeModeSelect = document.getElementById('bt-opt-range-mode');

    if (!btnRun || !ST) return;

    let lastBacktestResult = null;
    let lastTestedCandlesInfo = null;
    const COMBO_MAX_LEGS = 3;
    let comboLegs = [
      { strategyId: 'ind-ema-cross', signalMode: 'crossover', lookback: 0 },
      { strategyId: 'ind-rsi', signalMode: 'reversal', lookback: 10 }
    ];
    // --- Strategy Tester combo helpers (test-extracted) ---
    function buildComboParamsFromLegs(legs) {
      const clean = (Array.isArray(legs) ? legs : [])
        .filter(l => l && l.strategyId)
        .slice(0, 3)
        .map(l => {
          const out = {
            strategyId: String(l.strategyId),
            signalMode: l.signalMode ? String(l.signalMode) : null,
            lookback: Math.max(0, Math.min(50, Math.round(Number(l.lookback) || 0)))
          };
          if (l.params && typeof l.params === 'object') out.params = Object.assign({}, l.params);
          return out;
        });
      return { combo: { legs: clean } };
    }
    // --- end Strategy Tester combo helpers ---
    let showingTradesOnChart = false;
    let isOptimizing = false;
    let optCancelRequested = false;
    let isComparing = false;
    let compareCancelRequested = false;

    function getFavoriteIdSet() {
      const arr = safeGetJSON('ocs.favorite_indicators', []);
      return new Set(Array.isArray(arr) ? arr.map(String) : []);
    }

    function populateStrategySelect(preserveValue = true) {
      if (!selectStrategy) return;
      const prevVal = preserveValue && selectStrategy.value ? selectStrategy.value : 'ind-apex-cycle';
      const query = (searchIndInput?.value || '').toLowerCase().trim();
      const favSet = getFavoriteIdSet();
      const allDefs = ST.INDICATOR_STRATEGY_REGISTRY || [];

      const matchesQ = (def) => !query || def.name.toLowerCase().includes(query) || def.id.toLowerCase().includes(query) || def.type.toLowerCase().includes(query);

      const favDefs = allDefs.filter(d => favSet.has(d.id) && matchesQ(d));
      const customDefs = allDefs.filter(d => d.category === 'custom' && matchesQ(d));
      const overlayDefs = allDefs.filter(d => d.category === 'overlay' && matchesQ(d));
      const oscDefs = allDefs.filter(d => d.category === 'oscillator' && matchesQ(d));
      const mtfDefs = allDefs.filter(d => d.category === 'mtf' && matchesQ(d));

      selectStrategy.innerHTML = '';

      function addGroup(label, items) {
        if (!items.length) return;
        const grp = document.createElement('optgroup');
        grp.label = label;
        items.forEach(def => {
          const opt = document.createElement('option');
          opt.value = def.id;
          opt.textContent = favSet.has(def.id) ? `⭐ ${def.name}` : def.name;
          grp.appendChild(opt);
        });
        selectStrategy.appendChild(grp);
      }

      addGroup(`⭐ ფავორიტები (${favDefs.length})`, favDefs);
      addGroup(`🏆 Pro & Custom (${customDefs.length})`, customDefs);
      addGroup(`📈 გრაფიკის ფენები (${overlayDefs.length})`, overlayDefs);
      addGroup(`📉 ოსცილატორები (${oscDefs.length})`, oscDefs);
      addGroup(`📡 Multi-TF (${mtfDefs.length})`, mtfDefs);

      if (!query || 'script studio editor custom'.includes(query)) {
        const scriptGrp = document.createElement('optgroup');
        scriptGrp.label = '💻 Custom Pine / JS';
        const opt = document.createElement('option');
        opt.value = 'current_editor';
        opt.textContent = '💻 Script from Studio Editor';
        scriptGrp.appendChild(opt);
        selectStrategy.appendChild(scriptGrp);
      }

      const hasPrev = Array.from(selectStrategy.options).some(o => o.value === prevVal);
      if (hasPrev) {
        selectStrategy.value = prevVal;
      } else if (selectStrategy.options.length > 0) {
        selectStrategy.value = selectStrategy.options[0].value;
      }
    }

    function renderSignalModes(strategyId) {
      if (!selectSignalMode) return;
      selectSignalMode.innerHTML = '';
      if (strategyId === 'current_editor') {
        const opt = document.createElement('option');
        opt.value = 'script';
        opt.textContent = 'Script buy() / sell() სიგნალები';
        selectSignalMode.appendChild(opt);
        return;
      }
      const def = ST.getIndicatorStrategyDef(strategyId);
      const modes = def?.signalModes || [{ id: 'default', label: 'Standard Signals' }];
      modes.forEach(m => {
        const opt = document.createElement('option');
        opt.value = m.id;
        opt.textContent = m.label;
        selectSignalMode.appendChild(opt);
      });
    }

    function renderStrategySettingsBar(strategyId) {
      if (!settingsBar) return;
      settingsBar.innerHTML = '';
      if (strategyId === 'ind-combo') {
        renderComboBuilder();
        return;
      }
      if (strategyId === 'current_editor') return;
      const def = ST.getIndicatorStrategyDef(strategyId);
      if (!def || !Array.isArray(def.params) || def.params.length === 0) return;

      def.params.forEach(s => {
        const wrap = document.createElement('div');
        wrap.className = 'field-inline';
        wrap.style.fontSize = '0.74rem';
        if (s.type === 'select') {
          wrap.innerHTML = `
            <label style="color: var(--text-muted);">${escapeHtml(s.label)}:</label>
            <select id="strat-setting-${s.id}" class="form-select" style="padding: 2px 6px; font-size: 0.74rem;">
              ${(s.options || []).map(v => {
                const optVal = (v && typeof v === 'object') ? v.value : v;
                const optLbl = (v && typeof v === 'object') ? (v.label ?? v.value) : v;
                return `<option value="${escapeHtml(String(optVal))}" ${String(optVal) === String(s.def) ? 'selected' : ''}>${escapeHtml(String(optLbl))}</option>`;
              }).join('')}
            </select>
          `;
        } else if (s.type === 'boolean') {
          wrap.innerHTML = `
            <label class="bt-check-lbl" style="font-size: 0.74rem;">
              <input type="checkbox" id="strat-setting-${s.id}" ${s.def ? 'checked' : ''}>
              <span>${escapeHtml(s.label)}</span>
            </label>
          `;
        } else {
          wrap.innerHTML = `
            <label style="color: var(--text-muted);">${escapeHtml(s.label)}:</label>
            <input type="number" id="strat-setting-${s.id}" class="form-input" style="width: 60px; padding: 2px 4px; font-size: 0.74rem;" value="${s.def}" min="${s.min ?? -999}" max="${s.max ?? 9999}" step="${s.step ?? 1}">
          `;
        }
        settingsBar.appendChild(wrap);
      });
    }

    function renderComboBuilder() {
      if (!settingsBar) return;
      settingsBar.innerHTML = '';
      const allDefs = (ST.INDICATOR_STRATEGY_REGISTRY || []).filter(d => !d.pseudo);
      comboLegs.forEach((leg, idx) => {
        const wrap = document.createElement('div');
        wrap.className = 'field-inline combo-leg-row';
        wrap.dataset.legIndex = String(idx);
        const def = ST.getIndicatorStrategyDef(leg.strategyId);
        const modes = def?.signalModes || [];
        wrap.innerHTML = `
          <span style="color: var(--text-muted); font-size: 0.72rem;">${idx + 1})</span>
          <select id="combo-leg-${idx}-strategy" class="form-select" style="max-width: 250px; padding: 2px 6px; font-size: 0.74rem;">${allDefs.map(d => `<option value="${d.id}" ${d.id === leg.strategyId ? 'selected' : ''}>${escapeHtml(d.name)}</option>`).join('')}</select>
          <select id="combo-leg-${idx}-mode" class="form-select" style="padding: 2px 6px; font-size: 0.74rem;">${modes.map(m => `<option value="${m.id}" ${m.id === leg.signalMode ? 'selected' : ''}>${escapeHtml(m.label)}</option>`).join('')}</select>
          <label style="color: var(--text-muted);">ფანჯარა:</label>
          <input type="number" id="combo-leg-${idx}-lookback" class="form-input" style="width: 54px; padding: 2px 4px; font-size: 0.74rem;" value="${leg.lookback}" min="0" max="50" step="1" title="სიგნალი ძალაშია ამდენი ბარის განმავლობაში (0 = ზუსტად სიგნალის ბარზე)">
          <button type="button" id="combo-leg-${idx}-remove" class="btn btn-toolbar btn-sm" title="ლეგის წაშლა">✕</button>
        `;
        settingsBar.appendChild(wrap);
        wrap.querySelector(`#combo-leg-${idx}-strategy`)?.addEventListener('change', (e) => {
          leg.strategyId = e.target.value;
          const newDef = ST.getIndicatorStrategyDef(leg.strategyId);
          leg.signalMode = newDef?.signalModes?.[0]?.id || null;
          renderComboBuilder();
        });
        wrap.querySelector(`#combo-leg-${idx}-mode`)?.addEventListener('change', (e) => { leg.signalMode = e.target.value; });
        wrap.querySelector(`#combo-leg-${idx}-lookback`)?.addEventListener('change', (e) => {
          leg.lookback = Math.max(0, Math.min(50, parseInt(e.target.value || '0', 10) || 0));
        });
        wrap.querySelector(`#combo-leg-${idx}-remove`)?.addEventListener('click', () => {
          if (comboLegs.length <= 1) { showToast('კომბინაციაში მინიმუმ ერთი ლეგი საჭიროა', 'warn'); return; }
          comboLegs.splice(idx, 1);
          renderComboBuilder();
        });
      });
      const addBtn = document.createElement('button');
      addBtn.type = 'button';
      addBtn.id = 'btn-combo-add-leg';
      addBtn.className = 'btn btn-toolbar btn-sm';
      addBtn.textContent = '➕ ლეგის დამატება';
      addBtn.disabled = comboLegs.length >= COMBO_MAX_LEGS;
      addBtn.addEventListener('click', () => {
        if (comboLegs.length >= COMBO_MAX_LEGS) return;
        comboLegs.push({ strategyId: 'ind-rsi', signalMode: 'reversal', lookback: 0 });
        renderComboBuilder();
      });
      settingsBar.appendChild(addBtn);
    }

    function getStrategySettingsParams(strategyId) {
      if (strategyId === 'ind-combo') {
        return buildComboParamsFromLegs(comboLegs);
      }
      const params = {};
      const def = ST.getIndicatorStrategyDef(strategyId);
      if (!def || !Array.isArray(def.params)) return params;
      def.params.forEach(s => {
        const el = document.getElementById(`strat-setting-${s.id}`);
        if (!el) {
          params[s.id] = s.def;
          return;
        }
        if (s.type === 'boolean') {
          params[s.id] = !!el.checked;
        } else if (s.type === 'select') {
          const num = Number(el.value);
          params[s.id] = (!isNaN(num) && typeof s.def === 'number') ? num : el.value;
        } else {
          const v = parseFloat(el.value);
          params[s.id] = !isNaN(v) ? v : s.def;
        }
      });
      return params;
    }

    function setStrategySettingsParams(strategyId, newParams) {
      if (!newParams) return;
      const def = ST.getIndicatorStrategyDef(strategyId);
      if (!def || !Array.isArray(def.params)) return;
      def.params.forEach(s => {
        if (newParams[s.id] === undefined) return;
        const el = document.getElementById(`strat-setting-${s.id}`);
        if (!el) return;
        if (s.type === 'boolean') el.checked = !!newParams[s.id];
        else el.value = newParams[s.id];
      });
    }

    function renderOptimizerParamSelector(strategyId) {
      if (!optParamSelect) return;
      optParamSelect.innerHTML = '';
      const def = strategyId === 'current_editor' ? null : ST.getIndicatorStrategyDef(strategyId);
      const numericParams = strategyId === 'ind-combo'
        ? comboLegs.flatMap((leg, idx) => {
            const ld = ST.getIndicatorStrategyDef(leg.strategyId);
            return (ld?.params || []).filter(p => p.type === 'number').map(p => ({
              id: `leg${idx}.${p.id}`, label: `${idx + 1}) ${ld.name} · ${p.label}`, def: p.def, min: p.min, max: p.max, step: p.step
            }));
          })
        : (def?.params || []).filter(p => p.type === 'number');
      const sweepChoices = [
        ...numericParams.map(p => {
          const base = Number(p.def) || 10;
          const step = Number(p.step) || 1;
          const span = Math.max(step * 5, base * 0.6);
          const start = Math.max(p.min ?? 0.1, Math.round((base - span) * 1000) / 1000);
          const end = Math.min(p.max ?? base * 3, Math.round((base + span) * 1000) / 1000);
          return { id: p.id, label: `${p.label} (${def.name})`, start, end: Math.max(start + step, end), step };
        }),
        { id: 'slValue', label: 'Stop Loss % (Risk)', start: 0.5, end: 8.0, step: 0.5 },
        { id: 'tpValue', label: 'Take Profit % / R (Risk)', start: 1.0, end: 12.0, step: 0.5 },
        { id: 'trailingStopPct', label: 'Trailing Stop % (Risk)', start: 0.5, end: 6.0, step: 0.5 }
      ];

      sweepChoices.forEach(opt => {
        const el = document.createElement('option');
        el.value = opt.id;
        el.textContent = opt.label;
        el.dataset.start = String(opt.start);
        el.dataset.end = String(opt.end);
        el.dataset.step = String(opt.step);
        optParamSelect.appendChild(el);
      });

      if (sweepChoices.length > 0) {
        optParamSelect.value = sweepChoices[0].id;
        if (optRangeStart) optRangeStart.value = sweepChoices[0].start;
        if (optRangeEnd) optRangeEnd.value = sweepChoices[0].end;
        if (optRangeStep) optRangeStep.value = sweepChoices[0].step;
      }
    }

    function renderFilterOptions() {
      if (!filterSelect) return;
      filterSelect.innerHTML = '';
      (ST.CONFIRMATION_FILTERS || []).forEach(f => {
        const opt = document.createElement('option');
        opt.value = f.id;
        opt.textContent = f.label;
        filterSelect.appendChild(opt);
      });
      renderFilterParams();
    }

    function renderFilterParams() {
      if (!filterParamsWrap || !filterSelect) return;
      filterParamsWrap.innerHTML = '';
      const def = (ST.CONFIRMATION_FILTERS || []).find(f => f.id === filterSelect.value);
      if (!def || !Array.isArray(def.params)) return;
      def.params.forEach(p => {
        const lbl = document.createElement('label');
        if (p.type === 'select') {
          lbl.innerHTML = `
            ${escapeHtml(p.label)}:
            <select id="bt-filter-param-${p.id}" class="form-select">
              ${(p.options || []).map(v => `<option value="${escapeHtml(String(v))}" ${String(v) === String(p.def) ? 'selected' : ''}>${escapeHtml(String(v))}</option>`).join('')}
            </select>
          `;
        } else {
          lbl.innerHTML = `
            ${escapeHtml(p.label)}:
            <input type="number" id="bt-filter-param-${p.id}" class="form-input" value="${p.def}" min="${p.min ?? 1}" max="${p.max ?? 999}" step="${p.step ?? 1}">
          `;
        }
        filterParamsWrap.appendChild(lbl);
      });
    }

    function getFilterConfig() {
      const fid = filterSelect ? filterSelect.value : 'none';
      const def = (ST.CONFIRMATION_FILTERS || []).find(f => f.id === fid);
      const params = {};
      if (def && Array.isArray(def.params)) {
        def.params.forEach(p => {
          const inp = document.getElementById(`bt-filter-param-${p.id}`);
          if (p.type === 'select') {
            params[p.id] = inp ? inp.value : p.def;
          } else {
            const val = parseFloat(inp?.value);
            params[p.id] = !isNaN(val) ? val : p.def;
          }
        });
      }
      return { id: fid, params };
    }

    function buildBacktestConfig() {
      const strategyId = selectStrategy ? selectStrategy.value : 'ind-ema-cross';
      return {
        strategyId,
        signalMode: selectSignalMode ? selectSignalMode.value : null,
        params: getStrategySettingsParams(strategyId),
        direction: document.getElementById('bt-opt-direction')?.value || 'both',
        flipOnReverse: document.getElementById('bt-opt-flip')?.checked !== false,
        initialCapital: parseFloat(document.getElementById('bt-opt-capital')?.value) || 10000,
        sizeMode: document.getElementById('bt-opt-size-mode')?.value || 'fixed',
        sizeValue: parseFloat(document.getElementById('bt-opt-size-val')?.value) || 1000,
        leverage: parseFloat(document.getElementById('bt-opt-leverage')?.value) || 1,
        feePct: parseFloat(document.getElementById('bt-opt-fee')?.value ?? '0.06'),
        slippagePct: parseFloat(document.getElementById('bt-opt-slippage')?.value ?? '0.02'),
        slMode: document.getElementById('bt-opt-sl-mode')?.value || 'off',
        slValue: parseFloat(document.getElementById('bt-opt-sl-val')?.value) || 0,
        tpMode: document.getElementById('bt-opt-tp-mode')?.value || 'off',
        tpValue: parseFloat(document.getElementById('bt-opt-tp-val')?.value) || 0,
        trailingStopPct: parseFloat(document.getElementById('bt-opt-trailing')?.value) || 0,
        rangeMode: rangeModeSelect?.value || 'all',
        lastNBars: parseInt(document.getElementById('bt-opt-last-n')?.value || '300', 10),
        startDate: document.getElementById('bt-opt-start-date')?.value || '',
        endDate: document.getElementById('bt-opt-end-date')?.value || '',
        filter: getFilterConfig()
      };
    }

    async function getCandlesForBacktest(fetchAllExternal = false) {
      const activePane = state.panes[state.activeSlotIndex];
      if (!activePane) return null;
      const sym = activePane.options.symbol || 'BTCUSDT';
      const chosenTf = selectTf ? selectTf.value : 'active';
      const tf = (chosenTf && chosenTf !== 'active') ? chosenTf : (activePane.options.interval || '1h');
      let candles = null;
      if (chosenTf === 'active' || normalizeTimeframe(tf) === normalizeTimeframe(activePane.options.interval)) {
        candles = activePane.getActiveCandles();
      } else {
        if (statusMsg) {
          statusMsg.textContent = `იტვირთება ${sym} (${tf}) სანთლები...`;
          statusMsg.style.color = 'var(--text-muted)';
        }
        const fetched = await fetchCandles(sym, tf);
        candles = fetched?.candles || [];
      }
      const selStratId = selectStrategy ? selectStrategy.value : '';
      let btcLthOnchain = activePane._btcLthOnchain || _btcLthOnchainCache || null;
      if (!btcLthOnchain && (fetchAllExternal || selStratId === 'ind-btc-lth-inflation')) {
        btcLthOnchain = await fetchBtcLthOnchainData(activePane).catch(() => null);
      }
      let stockFundamentals = (activePane._stockFundamentals?.symbol === sym.toUpperCase())
        ? activePane._stockFundamentals
        : (_stockFundamentalsCache.get(sym.toUpperCase()) || null);
      const isEquitySym = !isCryptoSymbol(sym) && !isPredictionSymbol(sym) && !sym.includes('=') && !sym.startsWith('^');
      if (!stockFundamentals && (selStratId && ['ind-buffett-value', 'ind-stock-valuation', 'ind-buffett-moat'].includes(selStratId) || (fetchAllExternal && isEquitySym))) {
        const resF = await apiFetch(`/api/yahoo?fundamentals=${encodeURIComponent(sym)}`).then(r => r.json()).catch(() => null);
        if (resF && resF.ok) {
          stockFundamentals = resF;
          _stockFundamentalsCache.set(sym.toUpperCase(), resF);
        }
      }
      let macroBuffettData = activePane._macroBuffettData || _macroBuffettCache || null;
      if (!macroBuffettData && (fetchAllExternal || selStratId === 'ind-macro-buffett')) {
        macroBuffettData = await fetchMacroBuffettData(activePane).catch(() => null);
      }
      const FUTURES_STRATS = ['ind-funding-rate', 'ind-open-interest', 'ind-ls-ratio', 'ind-cvd-absorption', 'ind-vol-squeeze'];
      let futuresMetrics = activePane._futuresMetrics || null;
      if ((!futuresMetrics || futuresMetrics.symbol !== sym || futuresMetrics.interval !== tf) && (fetchAllExternal || FUTURES_STRATS.includes(selStratId))) {
        try {
          const fRes = await apiFetch(`/api/futures?symbol=${encodeURIComponent(sym)}&interval=${encodeURIComponent(tf)}&limit=200`);
          if (fRes && fRes.ok) {
            futuresMetrics = await fRes.json();
            if (typeof activePane.setFuturesMetrics === 'function') activePane.setFuturesMetrics(futuresMetrics);
            else activePane._futuresMetrics = futuresMetrics;
            if (futuresMetrics && futuresMetrics.source === 'SYNTHETIC_ESTIMATE') {
              showToast('⚠️ Binance Futures მონაცემები მიუწვდომელია — ბექთესტი სინთეტიკური შეფასებით მიდის', 'warn', 5000);
            }
          }
        } catch (e) { /* keep existing/null */ }
      }
      return {
        candles,
        symbol: sym,
        interval: tf,
        context: {
          scriptCode: document.getElementById('script-editor')?.value || '',
          futuresMetrics: futuresMetrics,
          btcLthOnchain,
          stockFundamentals,
          macroBuffettData,
          orderbook: activePane.orderbook || null
        }
      };
    }

    function renderTradeListTable(trades) {
      if (tradesTabBtn) tradesTabBtn.textContent = `📋 ტრეიდები (${trades?.length || 0})`;
      if (!tradesTbody) return;
      if (!Array.isArray(trades) || trades.length === 0) {
        tradesTbody.innerHTML = '<tr><td colspan="8" class="text-center text-muted" style="padding: 1rem;">ამ კონფიგურაციით ტრეიდები არ დაიდო</td></tr>';
        return;
      }
      tradesTbody.innerHTML = trades.slice().reverse().map(t => {
        const dtIn = t.entryTime ? new Date(t.entryTime * 1000).toISOString().slice(0, 16).replace('T', ' ') : '';
        const dtOut = t.exitTime ? new Date(t.exitTime * 1000).toISOString().slice(0, 16).replace('T', ' ') : '';
        const pnlColor = t.pnl >= 0 ? '#10b981' : '#ef4444';
        const sign = t.pnl >= 0 ? '+' : '';
        const rLower = String(t.reason || '').toLowerCase();
        const rCls = rLower.includes('take') ? 'tp' : (rLower.includes('stop') && !rLower.includes('trail') ? 'sl' : (rLower.includes('trail') ? 'trail' : ''));
        return `
          <tr>
            <td>${t.id}</td>
            <td style="font-weight:700; color:${t.side === 'LONG' ? '#10b981' : '#ef4444'};">${t.side}</td>
            <td>$${formatAssetPrice(t.entryPrice)} <small style="color:var(--text-muted)">${dtIn}</small></td>
            <td>$${formatAssetPrice(t.exitPrice)} <small style="color:var(--text-muted)">${dtOut}</small></td>
            <td>$${Number(t.sizeUsd || 0).toFixed(0)}</td>
            <td style="color:${pnlColor}; font-weight:700;">${sign}$${t.pnl.toFixed(2)}</td>
            <td style="color:${pnlColor};">${sign}${t.pnlPct.toFixed(2)}%</td>
            <td><span class="bt-reason-pill ${rCls}">${escapeHtml(t.reason || 'Signal')}</span></td>
          </tr>
        `;
      }).join('');
    }

    function applyBacktestResultToUI(res, info, showNotification = true) {
      lastBacktestResult = res;
      lastTestedCandlesInfo = info;

      if (statusMsg) {
        statusMsg.textContent = `${res.barsTested} ბარი • ${info.symbol} (${info.interval}) • Long: ${res.longTrades} / Short: ${res.shortTrades}`;
        statusMsg.style.color = '#10b981';
      }

      const npSign = res.netProfit >= 0 ? '+' : '';
      if (netProfitEl) {
        netProfitEl.textContent = `${npSign}$${res.netProfit.toFixed(2)} (${npSign}${res.netProfitPct.toFixed(2)}%)`;
        netProfitEl.className = `metric-value ${res.netProfit >= 0 ? 'positive' : 'negative'}`;
      }
      if (buyHoldCmpEl) {
        const bhSign = res.buyHoldPct >= 0 ? '+' : '';
        const alSign = res.alphaPct >= 0 ? '+' : '';
        buyHoldCmpEl.textContent = `B&H: ${bhSign}${res.buyHoldPct.toFixed(1)}% (Alpha ${alSign}${res.alphaPct.toFixed(1)}%)`;
        buyHoldCmpEl.style.color = res.alphaPct >= 0 ? '#10b981' : '#f59e0b';
      }
      if (winRateEl) winRateEl.textContent = `${res.winRate.toFixed(1)}%`;
      if (profitFactorEl) profitFactorEl.textContent = (!isFinite(res.profitFactor) || res.profitFactor >= 99) ? '∞' : res.profitFactor.toFixed(2);
      if (maxDdEl) {
        maxDdEl.textContent = `-${Math.abs(res.maxDrawdownPct).toFixed(2)}%`;
        maxDdEl.className = 'metric-value negative';
      }
      if (totalTradesEl) {
        totalTradesEl.textContent = `${res.totalTrades} (${res.winningTradesCount}W / ${res.losingTradesCount}L)`;
      }
      if (expectancyEl) {
        const exSign = res.expectancy >= 0 ? '+' : '';
        expectancyEl.textContent = `${exSign}$${res.expectancy.toFixed(2)}`;
        expectancyEl.className = `metric-value ${res.expectancy >= 0 ? 'positive' : 'negative'}`;
      }
      if (sharpeEl) {
        const shStr = res.sharpeRatio != null ? res.sharpeRatio.toFixed(2) : 'N/A';
        const soStr = res.sortinoRatio != null ? res.sortinoRatio.toFixed(2) : 'N/A';
        sharpeEl.textContent = `${shStr} / ${soStr}`;
      }

      const summaryEl = document.getElementById('equity-curve-summary');
      if (summaryEl) {
        summaryEl.textContent = `Final: $${res.finalEquity.toFixed(2)} | B&H: ${res.buyHoldPct >= 0 ? '+' : ''}${res.buyHoldPct.toFixed(1)}%`;
      }

      renderEquityCurveCanvas(canvas, res.equityCurve, res.initialCapital, res.buyHoldCurve);
      renderTradeListTable(res.trades);

      const activePane = state.panes[state.activeSlotIndex];
      if (showingTradesOnChart && activePane) {
        activePane.setBacktestTrades(res.trades);
      }

      if (showNotification) {
        playAudioPing('alert');
        showToast(`Backtest: ${npSign}${res.netProfitPct.toFixed(2)}% (${res.totalTrades} ტრეიდი, WR ${res.winRate.toFixed(0)}%)`, 'success');
      }
    }

    async function runSingleBacktest(configOverride = null, showNotification = true) {
      try {
        const data = await getCandlesForBacktest();
        if (!data || !data.candles || data.candles.length < 15) {
          const got = data && data.candles ? data.candles.length : 0;
          if (statusMsg) {
            statusMsg.textContent = `ნაკლები მონაცემი: ${data?.symbol || ''} (${data?.interval || ''}) — ${got} ბარი (მინ. 15). აირჩიეთ სხვა TF ან სიმბოლო.`;
            statusMsg.style.color = '#f59e0b';
          }
          showToast('ბექთესტისთვის საკმარისი სანთლები ვერ მოიძებნა (მინ. 15)', 'warn');
          return null;
        }
        const cfg = configOverride || buildBacktestConfig();
        const runner = typeof ST.runUniversalBacktestAsync === 'function' ? ST.runUniversalBacktestAsync : ST.runUniversalBacktest;
        const res = await runner(cfg, data.candles, data.context);
        if (!res || !res.success) {
          if (statusMsg) {
            statusMsg.textContent = `Error: ${res?.error || 'Failed'}`;
            statusMsg.style.color = '#ef4444';
          }
          showToast(`Backtest შეცდომა: ${res?.error || 'Failed'}`, 'error');
          return null;
        }
        applyBacktestResultToUI(res, data, showNotification);
        return res;
      } catch (err) {
        console.error('Strategy Tester backtest error:', err);
        if (statusMsg) {
          statusMsg.textContent = `Error: ${err?.message || 'Failed'}`;
          statusMsg.style.color = '#ef4444';
        }
        showToast(`Backtest შეცდომა: ${err?.message || 'Unexpected error'}`, 'error');
        return null;
      }
    }

    // Sub-Tabs Switching
    document.querySelectorAll('#bt-subtabs .bt-subtab').forEach(btn => {
      btn.addEventListener('click', () => {
        const target = btn.dataset.btTab;
        document.querySelectorAll('#bt-subtabs .bt-subtab').forEach(b => b.classList.toggle('active', b === btn));
        document.querySelectorAll('#panel-strategy-tester .bt-subpanel').forEach(p => {
          p.classList.toggle('active', p.id === `bt-subpanel-${target}`);
        });
        if (target === 'overview' && lastBacktestResult) {
          renderEquityCurveCanvas(canvas, lastBacktestResult.equityCurve, lastBacktestResult.initialCapital, lastBacktestResult.buyHoldCurve);
        }
      });
    });

    if (btnToggleOptions && advOptionsPanel) {
      btnToggleOptions.addEventListener('click', () => {
        const isHidden = advOptionsPanel.classList.toggle('hidden');
        btnToggleOptions.textContent = isHidden ? '⚙️ Risk & Filter ▾' : '⚙️ Risk & Filter ▴';
      });
    }

    if (rangeModeSelect) {
      rangeModeSelect.addEventListener('change', () => {
        const m = rangeModeSelect.value;
        document.getElementById('bt-opt-last-n-wrap')?.classList.toggle('hidden', m !== 'last_n');
        document.getElementById('bt-opt-date-start-wrap')?.classList.toggle('hidden', m !== 'date');
        document.getElementById('bt-opt-date-end-wrap')?.classList.toggle('hidden', m !== 'date');
      });
    }

    if (filterSelect) {
      filterSelect.addEventListener('change', renderFilterParams);
    }

    if (searchIndInput) {
      searchIndInput.addEventListener('input', () => {
        const prev = selectStrategy?.value;
        populateStrategySelect(true);
        if (selectStrategy && selectStrategy.value !== prev) {
          renderSignalModes(selectStrategy.value);
          renderStrategySettingsBar(selectStrategy.value);
          renderOptimizerParamSelector(selectStrategy.value);
        }
      });
    }

    if (selectStrategy) {
      selectStrategy.addEventListener('change', () => {
        const sid = selectStrategy.value;
        renderSignalModes(sid);
        renderStrategySettingsBar(sid);
        renderOptimizerParamSelector(sid);
        if (optTableContainer) optTableContainer.style.display = 'none';
        if (optProgressLine) optProgressLine.style.display = 'none';
        if (lastBacktestResult && lastBacktestResult.strategyId !== sid && statusMsg) {
          statusMsg.textContent = 'სტრატეგია შეიცვალა — ქვემოთ ძველი შედეგია, დააჭირეთ Run Backtest';
          statusMsg.style.color = 'var(--text-muted)';
        }
      });
    }

    if (optParamSelect) {
      optParamSelect.addEventListener('change', () => {
        const selOpt = optParamSelect.options[optParamSelect.selectedIndex];
        if (!selOpt) return;
        if (optRangeStart && selOpt.dataset.start !== undefined) optRangeStart.value = selOpt.dataset.start;
        if (optRangeEnd && selOpt.dataset.end !== undefined) optRangeEnd.value = selOpt.dataset.end;
        if (optRangeStep && selOpt.dataset.step !== undefined) optRangeStep.value = selOpt.dataset.step;
      });
    }

    window.addEventListener('ocs-favorites-updated', () => populateStrategySelect(true));

    btnRun.addEventListener('click', () => { runSingleBacktest(); });

    if (btnToggleTrades) {
      btnToggleTrades.addEventListener('click', () => {
        const activePane = state.panes[state.activeSlotIndex];
        if (!activePane) return;
        if (!lastBacktestResult || !Array.isArray(lastBacktestResult.trades) || lastBacktestResult.trades.length === 0) {
          showToast('ჯერ გაუშვით ბექთესტი ტრეიდების სანახავად', 'warn');
          return;
        }
        showingTradesOnChart = !showingTradesOnChart;
        if (showingTradesOnChart) {
          activePane.setBacktestTrades(lastBacktestResult.trades);
          btnToggleTrades.textContent = '📍 Hide Trades';
          btnToggleTrades.classList.add('btn-primary-soft');
          showToast(`ჩარტზე ნაჩვენებია ${lastBacktestResult.trades.length} ტრეიდი`, 'success');
        } else {
          activePane.clearBacktestTrades();
          btnToggleTrades.textContent = '📍 Trades';
          btnToggleTrades.classList.remove('btn-primary-soft');
        }
      });
    }

    if (btnApplyToChart) {
      btnApplyToChart.addEventListener('click', () => {
        const activePane = state.panes[state.activeSlotIndex];
        if (!activePane) return;
        const sid = selectStrategy ? selectStrategy.value : '';
        if (sid === 'ind-combo') {
          showToast('კომბინირებული სტრატეგია ჩარტზე ვერ გადავა — გამოიყენეთ ლეგები ცალკე', 'warn', 2600);
          return;
        }
        if (sid === 'current_editor') {
          document.getElementById('btn-run-script')?.click();
          return;
        }
        const def = ST.getIndicatorStrategyDef(sid);
        if (!def) return;
        const params = getStrategySettingsParams(sid);

        if (sid === 'ind-vpvr') {
          activePane.options.showVpvr = true;
          activePane.options.hideVpvr = false;
        } else if (sid === 'ind-ob-walls') {
          activePane.options.showOrderbookWalls = true;
          activePane.options.hideOrderbookWalls = false;
          document.getElementById('btn-ob-chart-walls')?.classList.add('active');
        } else if (sid === 'ind-volume') {
          activePane.options.showVolume = true;
          activePane.options.hideVolume = false;
        } else {
          const isSubpaneType = def.category === 'oscillator' || [
            'MTF_RSI', 'MACD', 'STOCH_RSI', 'KDJ', 'ATR', 'OBV', 'STOCH', 'CCI',
            'WILLIAMS_R', 'ADX', 'MFI', 'AO', 'CMF', 'FUNDING_RATE', 'OPEN_INTEREST',
            'LS_RATIO', 'ADAPT_EFV', 'FRACTAL_HARMONIC', 'BOILING_POINT',
            'BTC_CONFLUENCE', 'BTC_CONFLUENCE_PI', 'GLOBAL_LIQUIDITY', 'GLOBAL_M2',
            'UVOV', 'SENTIMENT_EXTREME', 'CVD_ABSORPTION', 'VOL_SQUEEZE', 'MC_B',
            'BTC_LTH_INFLATION', 'STOCK_VALUATION', 'BUFFETT_MOAT', 'MACRO_BUFFETT'
          ].includes(def.type);
          const existing = (activePane.indicators || []).find(i => i && (i.mappingId === sid || i.type === def.type));
          if (existing) {
            existing.enabled = true;
            existing.hidden = false;
            existing.params = Object.assign({}, existing.params || {}, params);
          } else {
            activePane.indicators.push({
              id: `${def.type.toLowerCase()}_${Date.now()}`,
              mappingId: sid,
              type: def.type,
              overlay: !isSubpaneType,
              enabled: true,
              params
            });
          }
        }
        if (lastBacktestResult && Array.isArray(lastBacktestResult.trades) && lastBacktestResult.trades.length > 0) {
          showingTradesOnChart = true;
          activePane.setBacktestTrades(lastBacktestResult.trades);
          if (btnToggleTrades) {
            btnToggleTrades.textContent = '📍 Hide Trades';
            btnToggleTrades.classList.add('btn-primary-soft');
          }
        }
        if (typeof state._fetchExtrasForIndicator === 'function') {
          state._fetchExtrasForIndicator(activePane, def.type);
        }
        activePane.invalidateIndicatorCache();
        activePane.render();
        syncIndicatorModalWithActivePane();
        saveWorkspacePanesState();
        showToast(`📌 ${def.name} გადატანილია ჩარტზე`, 'success', 2200);
      });
    }

    if (btnExportCsv) {
      btnExportCsv.addEventListener('click', () => {
        if (!lastBacktestResult || !Array.isArray(lastBacktestResult.trades) || lastBacktestResult.trades.length === 0) {
          showToast('ჯერ გაუშვით ბექთესტი ექსპორტისთვის', 'warn');
          return;
        }
        const sym = lastTestedCandlesInfo?.symbol || 'BTCUSDT';
        const headers = ['Trade #', 'Side', 'Entry Time', 'Entry Price', 'Exit Time', 'Exit Price', 'Size USD', 'Net PnL ($)', 'Return (%)', 'Fee Paid ($)', 'Reason'];
        const rows = lastBacktestResult.trades.map(t => [
          t.id,
          t.side,
          t.entryTime ? new Date(t.entryTime * 1000).toISOString() : '',
          formatAssetPrice(Number(t.entryPrice || 0)),
          t.exitTime ? new Date(t.exitTime * 1000).toISOString() : '',
          formatAssetPrice(Number(t.exitPrice || 0)),
          Number(t.sizeUsd || 0).toFixed(2),
          t.pnl.toFixed(2),
          t.pnlPct.toFixed(2),
          t.feePaid.toFixed(2),
          `"${(t.reason || '').replace(/"/g, '""')}"`
        ]);
        const csvContent = [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `backtest_${sym}_${lastBacktestResult.strategyId}_${new Date().toISOString().slice(0, 10)}.csv`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        showToast('ტრეიდების CSV ექსპორტირებულია', 'success');
      });
    }

    if (btnCancelOpt) {
      btnCancelOpt.addEventListener('click', () => {
        if (isOptimizing) optCancelRequested = true;
      });
    }

    async function startParameterOptimization() {
      if (isOptimizing) return;
      let data = null;
      try {
        data = await getCandlesForBacktest();
      } catch (err) {
        console.error('Optimizer data fetch error:', err);
        showToast(`ოპტიმიზაციის შეცდომა: ${err?.message || 'Unexpected error'}`, 'error');
        return;
      }
      if (!data || !data.candles || data.candles.length < 20) {
        showToast('ოპტიმიზაციისთვის არასაკმარისი სანთლებია', 'warn');
        return;
      }

      const start = parseFloat(optRangeStart?.value);
      const end = parseFloat(optRangeEnd?.value);
      const step = parseFloat(optRangeStep?.value);
      if (isNaN(start) || isNaN(end) || isNaN(step) || step <= 0 || start > end) {
        showToast('შეიყვანეთ ვალიდური დიაპაზონი (საწყისი ≤ დასასრული, ბიჯი > 0)', 'warn');
        return;
      }

      const values = [];
      for (let v = start; v <= end + step * 0.001; v += step) {
        values.push(Math.round(v * 1000) / 1000);
        if (values.length > 500) {
          showToast('მაქსიმუმ 500 კომბინაციაა დაშვებული — გაზარდეთ ბიჯი', 'warn');
          return;
        }
      }

      const baseCfg = buildBacktestConfig();
      const paramName = optParamSelect ? optParamSelect.value : 'length';
      const sortBy = optSortSelect ? optSortSelect.value : 'netProfitPct';

      isOptimizing = true;
      optCancelRequested = false;
      if (btnRunOpt) btnRunOpt.disabled = true;
      if (btnCancelOpt) btnCancelOpt.classList.remove('hidden');
      if (optProgressLine) {
        optProgressLine.style.display = 'inline-block';
        optProgressLine.textContent = `ოპტიმიზაცია: 0 / ${values.length}`;
      }

      try {
        const optRunner = ST.optimizeUniversalStrategyAsync || ST.optimizeUniversalStrategy;
        const optRes = await optRunner(
          baseCfg,
          data.candles,
          { paramName, start, end, step, sortBy },
          data.context,
          {
            chunkSize: 15,
            isCancelled: () => optCancelRequested,
            onProgress: (done, total) => {
              if (optProgressLine) optProgressLine.textContent = `ოპტიმიზაცია: ${done} / ${total}`;
            }
          }
        );
        const results = optRes?.results || [];
        if (results.length > 0) {
          if (optTableContainer) optTableContainer.style.display = 'block';
          if (optTbody) {
            optTbody.innerHTML = '';
            results.forEach((row, rIdx) => {
              const pVal = row.paramValue ?? row.val;
              const tr = document.createElement('tr');
              if (rIdx === 0) tr.className = 'top-row-highlight';
              const npSign = row.netProfitPct >= 0 ? '+' : '';
              const npColor = row.netProfitPct >= 0 ? '#10b981' : '#ef4444';
              const shStr = row.sharpeRatio != null ? row.sharpeRatio.toFixed(2) : 'N/A';
              tr.innerHTML = `
                <td style="color: var(--color-accent); font-weight: 600;">${escapeHtml(paramName)}: ${pVal}</td>
                <td style="color: ${npColor}; font-weight: 700;">${npSign}${row.netProfitPct.toFixed(2)}%</td>
                <td>${row.winRate.toFixed(1)}%</td>
                <td style="color: #ef4444;">-${Math.abs(row.maxDrawdownPct).toFixed(2)}%</td>
                <td>${shStr}</td>
                <td>${row.totalTrades}</td>
              `;
              tr.addEventListener('click', () => {
                if (/^leg\d+\./.test(paramName)) {
                  const lm = /^leg(\d+)\.(.+)$/.exec(paramName);
                  const li = Number(lm[1]);
                  if (comboLegs[li]) {
                    comboLegs[li].params = Object.assign({}, comboLegs[li].params || {}, { [lm[2]]: pVal });
                    renderComboBuilder();
                  }
                } else if (paramName === 'slValue') {
                  const inp = document.getElementById('bt-opt-sl-val');
                  const modeSel = document.getElementById('bt-opt-sl-mode');
                  if (inp) inp.value = pVal;
                  if (modeSel && modeSel.value === 'off') modeSel.value = 'pct';
                } else if (paramName === 'tpValue') {
                  const inp = document.getElementById('bt-opt-tp-val');
                  const modeSel = document.getElementById('bt-opt-tp-mode');
                  if (inp) inp.value = pVal;
                  if (modeSel && modeSel.value === 'off') modeSel.value = 'pct';
                } else if (paramName === 'trailingStopPct') {
                  const inp = document.getElementById('bt-opt-trailing');
                  if (inp) inp.value = pVal;
                } else {
                  setStrategySettingsParams(baseCfg.strategyId, { [paramName]: pVal });
                }
                optTbody.querySelectorAll('tr').forEach(r => r.classList.remove('selected-row'));
                tr.classList.add('selected-row');
                runSingleBacktest(null, false);
                showToast(`არჩეულია ${paramName} = ${pVal}`, 'info', 1800);
              });
              optTbody.appendChild(tr);
            });
          }
          playAudioPing('order');
          showToast(`ოპტიმიზაცია დასრულდა (${results.length} ვარიანტი)`, 'success');
        }
      } catch (err) {
        console.error('Optimizer error:', err);
        showToast(`ოპტიმიზაციის შეცდომა: ${err?.message || 'Failed'}`, 'error');
      } finally {
        isOptimizing = false;
        if (btnRunOpt) btnRunOpt.disabled = false;
        if (btnCancelOpt) btnCancelOpt.classList.add('hidden');
      }
    }

    if (btnRunOpt) btnRunOpt.addEventListener('click', startParameterOptimization);

    // Batch Indicator Comparator
    if (btnCancelCompare) {
      btnCancelCompare.addEventListener('click', () => {
        if (isComparing) compareCancelRequested = true;
      });
    }

    if (btnStartCompare) {
      btnStartCompare.addEventListener('click', async () => {
        if (isComparing) return;
        let data = null;
        try {
          data = await getCandlesForBacktest(true);
        } catch (err) {
          console.error('Comparator data fetch error:', err);
          showToast(`შედარების შეცდომა: ${err?.message || 'Unexpected error'}`, 'error');
          return;
        }
        if (!data || !data.candles || data.candles.length < 15) {
          showToast('შედარებისთვის არასაკმარისი სანთლებია', 'warn');
          return;
        }
        const scope = compareScopeSelect ? compareScopeSelect.value : 'all';
        const favSet = getFavoriteIdSet();
        let targets = (ST.INDICATOR_STRATEGY_REGISTRY || []).filter(d => !d.pseudo);
        if (scope === 'favorites') {
          targets = targets.filter(d => favSet.has(d.id));
          if (targets.length === 0) {
            showToast('ჯერ დააფავორიტეთ ინდიკატორები (☆) ინდიკატორების პანელში', 'warn', 2600);
            return;
          }
        } else if (scope !== 'all') {
          targets = targets.filter(d => d.category === scope);
        }

        const baseCfg = buildBacktestConfig();
        isComparing = true;
        compareCancelRequested = false;
        btnStartCompare.disabled = true;
        if (btnCancelCompare) btnCancelCompare.classList.remove('hidden');
        if (compareProgressEl) {
          compareProgressEl.style.display = 'inline-block';
          compareProgressEl.textContent = `0 / ${targets.length}`;
        }

        try {
          const cmpRunner = ST.compareIndicatorsAsync || ST.compareIndicators;
          const targetIds = targets.map(t => t.id);
          const cmpRes = await cmpRunner(
            targetIds,
            baseCfg,
            data.candles,
            data.context,
            {
              chunkSize: 6,
              isCancelled: () => compareCancelRequested,
              onProgress: (done, total) => {
                if (compareProgressEl) compareProgressEl.textContent = `${done} / ${total}`;
              }
            }
          );
          const rows = cmpRes?.rows || [];
          if (rows.length > 0) {
            if (compareTableContainer) compareTableContainer.style.display = 'block';
            if (compareTbody) {
              compareTbody.innerHTML = '';
              rows.forEach((r, rank) => {
                const tr = document.createElement('tr');
                if (rank === 0) tr.className = 'top-row-highlight';
                const npSign = r.netProfitPct >= 0 ? '+' : '';
                const npCol = r.netProfitPct >= 0 ? '#10b981' : '#ef4444';
                const alSign = r.alphaPct >= 0 ? '+' : '';
                const alCol = r.alphaPct >= 0 ? '#10b981' : '#f59e0b';
                const pfStr = (!isFinite(r.profitFactor) || r.profitFactor >= 99) ? '∞' : r.profitFactor.toFixed(2);
                const shStr = r.sharpeRatio != null ? r.sharpeRatio.toFixed(2) : 'N/A';
                tr.innerHTML = `
                  <td>${rank + 1}</td>
                  <td style="font-weight:600; color:var(--text-main);">${escapeHtml(r.name)}</td>
                  <td style="color:${npCol}; font-weight:700;">${npSign}${r.netProfitPct.toFixed(2)}%</td>
                  <td style="color:${alCol};">${alSign}${r.alphaPct.toFixed(1)}%</td>
                  <td>${r.winRate.toFixed(1)}%</td>
                  <td>${pfStr}</td>
                  <td style="color:#ef4444;">-${Math.abs(r.maxDrawdownPct).toFixed(1)}%</td>
                  <td>${shStr}</td>
                  <td>${r.totalTrades}</td>
                `;
                tr.addEventListener('click', () => {
                  if (selectStrategy) {
                    if (searchIndInput && searchIndInput.value) {
                      searchIndInput.value = '';
                      populateStrategySelect(false);
                    }
                    selectStrategy.value = r.id;
                    renderSignalModes(r.id);
                    renderStrategySettingsBar(r.id);
                    renderOptimizerParamSelector(r.id);
                  }
                  runSingleBacktest(null, false);
                  document.querySelector('#bt-subtabs .bt-subtab[data-bt-tab="overview"]')?.click();
                  showToast(`ჩაიტვირთა: ${r.name}`, 'info', 1800);
                });
                compareTbody.appendChild(tr);
              });
            }
            playAudioPing('order');
            showToast(`შედარდა ${rows.length} ინდიკატორი! ლიდერი: ${rows[0].name}`, 'success', 2800);
          }
        } catch (err) {
          console.error('Comparator error:', err);
          showToast(`შედარების შეცდომა: ${err?.message || 'Failed'}`, 'error');
        } finally {
          isComparing = false;
          btnStartCompare.disabled = false;
          if (btnCancelCompare) btnCancelCompare.classList.add('hidden');
        }
      });
    }

    // Initial setup
    populateStrategySelect(false);
    const realDefs = (ST.INDICATOR_STRATEGY_REGISTRY || []).filter(d => !d.pseudo);
    if (compareScopeSelect) {
      const allOpt = Array.from(compareScopeSelect.options).find(o => o.value === 'all');
      if (allOpt) allOpt.textContent = `🌐 ყველა ინდიკატორი (${realDefs.length})`;
    }
    if (statusMsg) statusMsg.textContent = `აირჩიეთ ნებისმიერი ინდიკატორი (${realDefs.length}) და დააჭირეთ 'Run Backtest'`;
    renderFilterOptions();
    const initStrat = selectStrategy ? selectStrategy.value : 'ind-apex-cycle';
    renderSignalModes(initStrat);
    renderStrategySettingsBar(initStrat);
    renderOptimizerParamSelector(initStrat);
  }

  function renderEquityCurveCanvas(canvas, equityCurve, baseCapital = 10000, buyHoldCurve = null) {
    if (!canvas || !equityCurve || equityCurve.length < 2) return;
    const ctx = canvas.getContext('2d');
    const rect = canvas.getBoundingClientRect();
    canvas.width = Math.max(300, Math.floor(rect.width));
    canvas.height = Math.max(110, Math.floor(rect.height || 145));

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    const eqVals = equityCurve.map(item => (typeof item === 'number' ? item : item.equity));
    const bhVals = Array.isArray(buyHoldCurve) && buyHoldCurve.length === eqVals.length
      ? buyHoldCurve.map(item => (typeof item === 'number' ? item : item.equity))
      : null;

    let minEq = Math.min(...eqVals);
    let maxEq = Math.max(...eqVals);
    if (bhVals) {
      minEq = Math.min(minEq, ...bhVals);
      maxEq = Math.max(maxEq, ...bhVals);
    }
    const baseEq = Number(baseCapital) || 10000;
    minEq = Math.min(minEq, baseEq);
    maxEq = Math.max(maxEq, baseEq);
    const range = Math.max(10, maxEq - minEq);

    // Baseline (baseCapital)
    const yBase = h - ((baseEq - minEq) / range) * (h - 24) - 12;
    const computedBorder = getComputedStyle(document.body).getPropertyValue('--border-color').trim();
    ctx.strokeStyle = computedBorder || '#232936';
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(0, yBase);
    ctx.lineTo(w, yBase);
    ctx.stroke();

    // Buy & Hold Benchmark dashed line
    if (bhVals) {
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.72)';
      ctx.lineWidth = 1.4;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      for (let i = 0; i < bhVals.length; i++) {
        const x = (i / (bhVals.length - 1)) * w;
        const y = h - ((bhVals[i] - minEq) / range) * (h - 24) - 12;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }

    // Strategy Equity Line with Gradient Fill
    const finalVal = eqVals[eqVals.length - 1];
    const isProfitable = finalVal >= baseEq;
    const strokeColor = isProfitable ? '#10b981' : '#ef4444';
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, isProfitable ? 'rgba(16, 185, 129, 0.25)' : 'rgba(239, 68, 68, 0.25)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');

    ctx.fillStyle = grad;
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (let i = 0; i < eqVals.length; i++) {
      const x = (i / (eqVals.length - 1)) * w;
      const y = h - ((eqVals[i] - minEq) / range) * (h - 24) - 12;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i < eqVals.length; i++) {
      const x = (i / (eqVals.length - 1)) * w;
      const y = h - ((eqVals[i] - minEq) / range) * (h - 24) - 12;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // Small legend in top-left corner
    ctx.font = '600 10px sans-serif';
    ctx.fillStyle = strokeColor;
    ctx.fillText('● Strategy', 8, 13);
    if (bhVals) {
      ctx.fillStyle = 'rgba(148, 163, 184, 0.9)';
      ctx.fillText('--- Buy & Hold', 72, 13);
    }
  }

  // --- 13. Background Polling Loops ---
  function isIndicatorAlertCondition(cond) {
    if (typeof cond !== 'string') return false;
    return cond.startsWith('APEX_') || cond.startsWith('RSI_') ||
      cond.startsWith('EMA_') || cond.startsWith('MACD_') ||
      cond.startsWith('SUPERTREND_') || cond.startsWith('MM_') || cond.startsWith('BUFFETT_') || cond === 'MOAT_STRONG' || cond === 'BLOODBATH_BUY' || cond === 'TATTOO_SELL';
  }

  let _bgAlertsPolling = false;
  async function pollBackgroundIndicatorAlerts() {
    if (_bgAlertsPolling || !state.alerts || !state.alerts.length) return;
    _bgAlertsPolling = true;
    try {
      const activePane = state.panes[state.activeSlotIndex];
      const fallbackTf = activePane?.options?.interval || '1h';
      const pendingPairs = new Map();
      const symsToCheck = new Map();

      for (const a of state.alerts) {
        if (!a || !a.active || !isIndicatorAlertCondition(a.condition)) continue;
        const sym = (a.symbol || '').toUpperCase().trim();
        if (!sym) continue;
        const cfg = parseAlertConfig(a);
        const tf = normalizeTimeframe(cfg.interval || fallbackTf);
        const paneMatch = (state.panes || []).find(p =>
          p && p.options &&
          (p.options.symbol || '').toUpperCase() === sym &&
          normalizeTimeframe(p.options.interval || '1h') === tf &&
          p.candles && p.candles.length >= 20
        );
        if (paneMatch) {
          const lastC = paneMatch.candles[paneMatch.candles.length - 1];
          if (lastC && Number.isFinite(lastC.close)) {
            symsToCheck.set(sym, lastC.close);
          }
          continue;
        }
        const pairKey = `${sym}:${tf}`;
        if (!pendingPairs.has(pairKey)) {
          pendingPairs.set(pairKey, { sym, tf });
        }
      }

      const now = Date.now();
      for (const [pairKey, { sym, tf }] of pendingPairs.entries()) {
        const cached = _bgAlertCandlesCache.get(pairKey);
        if (cached && cached.candles && cached.candles.length && (now - cached.ts) < 14000) {
          const lastC = cached.candles[cached.candles.length - 1];
          if (lastC && Number.isFinite(lastC.close)) symsToCheck.set(sym, lastC.close);
          continue;
        }
        try {
          const { candles } = await fetchCandles(sym, tf);
          if (Array.isArray(candles) && candles.length > 0) {
            _bgAlertCandlesCache.set(pairKey, { ts: Date.now(), candles });
            const lastC = candles[candles.length - 1];
            if (lastC && Number.isFinite(lastC.close)) {
              symsToCheck.set(sym, lastC.close);
            }
          }
        } catch (err) {
          console.warn(`[BG Alerts] Failed to fetch ${pairKey}:`, err.message || err);
        }
      }

      for (const [sym, closePx] of symsToCheck.entries()) {
        await checkLivePriceTriggers(sym, closePx);
      }
    } finally {
      _bgAlertsPolling = false;
    }
  }

  let _isPollingTickers = false;
  let _isPollingOb = false;
  function startPollingLoops() {
    // Poll watchlist tickers and trades every 10 seconds
    setInterval(async () => {
      if (document.hidden || _isPollingTickers) return;
      _isPollingTickers = true;
      try {
        await loadWatchlist().catch(() => {});
        await loadTrades().catch(() => {});
      } finally {
        _isPollingTickers = false;
      }
    }, 10000);

    // Poll off-screen timeframe/symbol indicator alerts (including APEX_*) every 15 seconds
    setTimeout(() => pollBackgroundIndicatorAlerts().catch(() => {}), 3000);
    setInterval(() => {
      if (document.hidden) return;
      pollBackgroundIndicatorAlerts().catch(() => {});
    }, 15000);

    // Refresh orderbook depth every 3 seconds for active symbol
    setInterval(async () => {
      if (document.hidden || _isPollingOb) return;
      const activePane = state.panes[state.activeSlotIndex];
      const sidebarEl = document.getElementById('studio-sidebar');
      const isSidebarOpen = !!(sidebarEl && (window.innerWidth <= 900 ? sidebarEl.classList.contains('mobile-open') : !sidebarEl.classList.contains('collapsed')));
      const isObTabActive = !!(isSidebarOpen && document.getElementById('sb-panel-orderbook')?.classList.contains('active'));
      if (activePane && (activePane.options.showOrderbookWalls || isObTabActive)) {
        _isPollingOb = true;
        try {
          await fetchActiveOrderbook(activePane);
        } finally {
          _isPollingOb = false;
        }
      }
    }, 3000);

    // Resize sparkline when window resizes
    window.addEventListener('resize', () => {
      const portPanel = document.getElementById('panel-portfolio');
      if (portPanel && portPanel.classList.contains('active')) {
        renderPortfolioSparkline(state.closedTrades || []);
      }
    });
  }

  // Start the application when DOM is ready
  window.addEventListener('DOMContentLoaded', init);
})();
