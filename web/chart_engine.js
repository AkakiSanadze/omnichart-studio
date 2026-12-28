function _readParam(params, keys, fallback) {
  if (!params) return fallback;
  for (const k of keys) {
    if (params[k] !== undefined && params[k] !== null && params[k] !== "") return params[k];
  }
  return fallback;
}

/**
 * OmniChart Studio - Multi-Layer Canvas Charting & Drawing Engine
 * High-performance, pixel-sharp, multi-pane canvas engine with full gesture support.
 * Pure Vanilla JavaScript (Zero Dependencies).
 */

class ChartPane {
  static THEMES = {
    dark: {
      name: 'dark',
      bgCanvas: '#0b0e14',
      bgScale: '#0e1219',
      borderScale: '#232936',
      gridColor: '#171c26',
      bullCandle: '#10b981',
      bearCandle: '#ef4444',
      bullWick: '#10b981',
      bearWick: '#ef4444',
      crosshair: '#64748b',
      textColor: '#94a3b8',
      vpvrBull: 'rgba(16, 185, 129, 0.28)',
      vpvrBear: 'rgba(239, 68, 68, 0.28)',
      pocColor: '#f7931a',
      subpaneSep: '#232936',
      refLine: '#334155',
      crosshairTagBg: '#1e293b',
      crosshairTagText: '#f8fafc'
    },
    light: {
      name: 'light',
      isLight: true,
      bgCanvas: '#ffffff',
      bgScale: '#f8fafc',
      borderScale: '#e2e8f0',
      gridColor: '#edf0f7',
      bullCandle: '#089981',
      bearCandle: '#f23645',
      bullWick: '#089981',
      bearWick: '#f23645',
      crosshair: '#94a3b8',
      textColor: '#475569',
      vpvrBull: 'rgba(8, 153, 129, 0.22)',
      vpvrBear: 'rgba(242, 54, 69, 0.22)',
      pocColor: '#d97706',
      subpaneSep: '#e2e8f0',
      refLine: '#e2e8f0',
      crosshairTagBg: '#2962ff',
      crosshairTagText: '#ffffff'
    },
    oled: {
      name: 'oled',
      bgCanvas: '#000000',
      bgScale: '#050505',
      borderScale: '#18181b',
      gridColor: '#101012',
      bullCandle: '#00e676',
      bearCandle: '#ff1744',
      bullWick: '#00e676',
      bearWick: '#ff1744',
      crosshair: '#52525b',
      textColor: '#a1a1aa',
      vpvrBull: 'rgba(0, 230, 118, 0.3)',
      vpvrBear: 'rgba(255, 23, 68, 0.3)',
      pocColor: '#ffab00',
      subpaneSep: '#18181b',
      refLine: '#27272a',
      crosshairTagBg: '#27272a',
      crosshairTagText: '#ffffff'
    },
    cyberpunk: {
      name: 'cyberpunk',
      bgCanvas: '#070b19',
      bgScale: '#0a0f24',
      borderScale: '#1e294b',
      gridColor: '#111b36',
      bullCandle: '#00ffc4',
      bearCandle: '#ff007f',
      bullWick: '#00ffc4',
      bearWick: '#ff007f',
      crosshair: '#818cf8',
      textColor: '#38bdf8',
      vpvrBull: 'rgba(0, 255, 196, 0.28)',
      vpvrBear: 'rgba(255, 0, 127, 0.28)',
      pocColor: '#f43f5e',
      subpaneSep: '#1e294b',
      refLine: '#253564',
      crosshairTagBg: '#a855f7',
      crosshairTagText: '#ffffff'
    },
    bloomberg: {
      name: 'bloomberg',
      bgCanvas: '#0a1226',
      bgScale: '#0e1730',
      borderScale: '#1c2d54',
      gridColor: '#142247',
      bullCandle: '#22c55e',
      bearCandle: '#ef4444',
      bullWick: '#22c55e',
      bearWick: '#ef4444',
      crosshair: '#64748b',
      textColor: '#94a3b8',
      vpvrBull: 'rgba(34, 197, 94, 0.25)',
      vpvrBear: 'rgba(239, 68, 68, 0.25)',
      pocColor: '#f59e0b',
      subpaneSep: '#1c2d54',
      refLine: '#243b6e',
      crosshairTagBg: '#f59e0b',
      crosshairTagText: '#000000'
    },
    emerald: {
      name: 'emerald',
      bgCanvas: '#0f1715',
      bgScale: '#14201d',
      borderScale: '#233833',
      gridColor: '#1a2e29',
      bullCandle: '#2dd4bf',
      bearCandle: '#fb7185',
      bullWick: '#2dd4bf',
      bearWick: '#fb7185',
      crosshair: '#5e756f',
      textColor: '#99bcaf',
      vpvrBull: 'rgba(45, 212, 191, 0.26)',
      vpvrBear: 'rgba(251, 113, 133, 0.26)',
      pocColor: '#fbbf24',
      subpaneSep: '#233833',
      refLine: '#2c4740',
      crosshairTagBg: '#2dd4bf',
      crosshairTagText: '#0b1210'
    },
    get auto() {
      const isLight = typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches;
      return isLight ? this.light : this.dark;
    }
  };

  static ICONS = {
    info: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/></svg>',
    eyeOn: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>',
    eyeOff: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"/><path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"/><path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61"/><line x1="2" y1="2" x2="22" y2="22"/></svg>',
    gear: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>',
    remove: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>'
  };

  constructor(container, options = {}) {
    this.container = typeof container === 'string' ? document.getElementById(container) : container;
    this.options = Object.assign({
      paneIndex: 0,
      symbol: 'BTCUSDT',
      interval: '1W',
      chartType: 'candles', // 'candles' | 'hollow' | 'heikin' | 'line' | 'area'
      scaleMode: 'normal',  // 'normal' | 'log'
      showVolume: true,
      showVpvr: false,
      showOrderbookWalls: false,
      showTradeLines: true,
      magnetMode: false,
      theme: {
        bgCanvas: '#0b0e14',
        gridColor: '#171c26',
        bullCandle: '#10b981',
        bearCandle: '#ef4444',
        bullWick: '#10b981',
        bearWick: '#ef4444',
        crosshair: '#64748b',
        textColor: '#94a3b8',
        vpvrBull: 'rgba(16, 185, 129, 0.28)',
        vpvrBear: 'rgba(239, 68, 68, 0.28)',
        pocColor: '#f7931a'
      }
    }, options);

    let mergedTheme = Object.assign({}, ChartPane.THEMES.dark);
    if (typeof options.theme === 'string') {
      mergedTheme = Object.assign(mergedTheme, ChartPane.THEMES[options.theme] || {});
    } else if (typeof options.theme === 'object' && options.theme !== null) {
      mergedTheme = Object.assign(mergedTheme, options.theme);
    }
    this.options.theme = mergedTheme;

    this.candles = [];
    this.drawings = [];
    this.indicators = options.indicators || [];
    this.customScriptResults = null;
    this.orderbook = null;
    this.openTrades = [];
    this.activeAlerts = [];

    // Viewport / Zoom State
    this.barSpacing = 9;       // pixels per bar
    this.barWidth = 6;         // candle body width
    this.rightOffset = 8;      // space from right margin in bars
    this.scrollOffset = 0;     // horizontal bar shift
    this.priceScaleY = 1.0;    // manual vertical zoom
    this.priceOffsetY = 0.0;   // manual vertical shift
    this.priceLogOffsetY = 0.0; // log-scale vertical shift
    this.autoScale = true;
    this._lockedAutoMin = null;
    this._lockedAutoMax = null;
    this._lastAutoMin = 0;
    this._lastAutoMax = 100;

    // Layout Dimensions
    this.width = 800;
    this.height = 500;
    this.priceScaleWidth = 72;
    this.timeScaleHeight = 26;

    // Crosshair & Interaction
    this.crosshair = { active: false, x: -1, y: -1, barIndex: -1, price: 0, time: 0 };
    this.isDragging = false;
    this.isDraggingScaleY = false;
    this.isDraggingScaleX = false;
    this.dragStart = { x: 0, y: 0, scrollOffset: 0, priceOffsetY: 0, priceScaleY: 1.0, barSpacing: 9 };
    this.activeTool = 'cursor'; // 'cursor' | 'trendline' | 'ray' | 'horizontal' | 'vertical' | 'fib' | 'rect' | 'long' | 'short' | 'ruler' | 'brush' | 'text'
    this.currentDrawing = null;
    this.selectedDrawing = null;
    this.draggedHandle = null;
    this.isDraggingDrawing = false;

    // Bar Replay State
    this.replayMode = false;
    this.replayIndex = -1;
    this.isSelectingReplayCut = false;

    // Trade Handles & Dragging
    this._tradeHandles = [];
    this.draggedTradeLevel = null;

    // Mobile Gestures & Touch Momentum
    this._pinchDist = null;
    this._pinchSpacing = this.barSpacing;
    this._pinchMidX = 0;
    this._pinchMidBar = 0;
    this._touchHistory = [];
    this._longPressTimer = null;
    this._isLongPressCrosshair = false;
    this._glideRaf = null;

    // Render Batching, History & Indicator Memoization State
    this._destroyed = false;
    this._renderRaf = null;
    this._renderPending = false;
    this._indCache = { key: '', closes: null, overlays: new Map(), subpanes: new Map(), heikin: null, renko: null, linebreak: null, vpvr: null, vpvrKey: '' };
    this._customScriptPending = new Map();
    this._lastCustomSubpaneResults = new Map();
    this._lastCustomOverlayResults = new Map();
    this._customOverlayPending = new Map();
    this._orderbookVersion = 0;
    this._obWallsCacheKey = '';
    this._obWallsCached = null;
    this._legendBounds = null;
    this._floatingToolbarW = 260;
    this._hudFrame = null;
    this._replaySliceCache = null;
    this._replaySliceRef = null;
    this._replaySliceEnd = -1;
    this.isLoadingHistory = false;
    this.noMoreHistory = false;
    this._undoStack = [];
    this._redoStack = [];
    this.compareSeries = [];
    this.onRequestMoreHistory = null;
    this.onIndicatorSettings = null;
    this.onIndicatorsUpdated = null;
    this.legendCollapsed = (typeof window !== 'undefined' && window.innerWidth <= 600);
    this.ohlcHidden = false;
    this.indValuesHidden = false;
    this.subpaneH = 110;
    this.isDraggingSubpaneSep = false;
    this.draggedSepIdx = -1;
    this.hoveredSeparatorIdx = -1;
    this.isDraggingSubpaneScaleY = false;
    this.draggedSubpaneIdx = -1;
    this.activePanSubpaneIdx = -1;
    this.maximizedSubpaneId = null;
    this.mainPaneMaximized = false;
    this._lastSubpaneLayouts = [];
    this._lastMainAreaH = 0;
    this._lastSubpanes = [];
    this._touchLoupe = { active: false, x: 0, y: 0 };
    this._lastLegendStructKey = '';
    this._lastSubStructKey = '';
    this._isTouchingLegend = false;
    this._isTouchingSubpane = false;
    this._lastSubpaneHeadersHtml = '';
    this._lastHoverStateKey = '';

    // Synchronisation callbacks
    this.onCrosshairSync = null;
    this.onDrawingsUpdated = null;
    this.onTradeLevelUpdated = null;
    this.onSymbolChange = null;
    this.onToolReset = null;
    this.onReplayExit = null;

    this._initDOM();
    this._attachEvents();
    this.resize();

    this._lastRenderTs = 0;
    // 1-second ticker for bar countdown (only when visible, not hidden, not dragging, and no recent live tick render)
    this._countdownTimer = setInterval(() => {
      if (
        !this._destroyed &&
        this.candles && this.candles.length > 0 &&
        !this.isDragging &&
        (typeof document === 'undefined' || !document.hidden) &&
        this.container && this.container.offsetParent !== null &&
        this.canvas && this.canvas.clientWidth > 0 &&
        (Date.now() - this._lastRenderTs) >= 900
      ) {
        this.scheduleRender();
      }
    }, 1000);
  }

  scheduleRender() {
    if (this._destroyed || this._renderPending) return;
    this._renderPending = true;
    this._renderRaf = requestAnimationFrame(() => {
      this._renderRaf = null;
      this._renderPending = false;
      if (!this._destroyed) this.render();
    });
  }

  _initDOM() {
    this.container.innerHTML = '';
    this.container.classList.add('chart-pane-wrapper');

    // Main Canvas
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'chart-canvas';
    this.ctx = this.canvas.getContext('2d');
    this.container.appendChild(this.canvas);

    // Overlay DOM: Pane Header / Legend
    this.legendEl = document.createElement('div');
    this.legendEl.className = 'chart-legend';
    this.container.appendChild(this.legendEl);
    this._initLegendEvents();

    // Subpane Headers Overlay (TradingView style on-pane action buttons & titles)
    this.subpaneHeadersContainer = document.createElement('div');
    this.subpaneHeadersContainer.className = 'chart-subpane-headers';
    this.container.appendChild(this.subpaneHeadersContainer);
    this._initSubpaneHeaderEvents();

    // Floating Drawing Action Bar (Color, Width, Dash, Lock, Clone, Delete)
    this._initFloatingDrawingToolbar();

    // Right-Click Context Menu
    this._initContextMenu();

    // Floating Bar Replay Banner
    this.replayBanner = document.createElement('div');
    this.replayBanner.className = 'replay-banner hidden';
    this.replayBanner.innerHTML = '<span>⏪ REPLAY MODE</span><button class="btn-exit-replay">✕ Exit</button>';
    this.container.appendChild(this.replayBanner);

    this.replayBanner.querySelector('.btn-exit-replay').addEventListener('click', (e) => {
      e.stopPropagation();
      this.exitReplay();
    });

    // Scale Controls Overlay (auto / log toggles)
    this.scaleControls = document.createElement('div');
    this.scaleControls.className = 'chart-scale-controls';
    this.scaleControls.innerHTML = `
      <button class="btn-scale-toggle btn-scale-max" title="მთავარი ჩარტის გაშლა / ქვედა ინდიკატორების ჩაკეცვა (ორმაგი კლიკი ჩარტზე, Alt+F)">⛶</button>
      <button class="btn-scale-toggle btn-scale-reset" title="ჩარტის საწყის პოზიციაზე დაბრუნება (ორმაგი კლიკი)">⟲</button>
      <button class="btn-scale-toggle btn-scale-auto active" title="ავტომატური ვერტიკალური მასშტაბირება (Toggle)">auto</button>
      <button class="btn-scale-toggle btn-scale-log" title="ლოგარითმული სკალა (Toggle)">log</button>
    `;
    this.container.appendChild(this.scaleControls);
    this._autoScaleBtn = this.scaleControls.querySelector('.btn-scale-auto');
    this._logScaleBtn = this.scaleControls.querySelector('.btn-scale-log');

    this.scaleControls.querySelector('.btn-scale-max').addEventListener('click', (e) => {
      e.stopPropagation();
      this.toggleMaximizeMainPane();
      if (typeof this.onMainPaneMaximizeChange === 'function') {
        this.onMainPaneMaximizeChange(this.mainPaneMaximized, this);
      }
    });

    this.scaleControls.querySelector('.btn-scale-reset').addEventListener('click', (e) => {
      e.stopPropagation();
      this.fitContent();
    });

    if (this._autoScaleBtn) {
      this._autoScaleBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.setAutoScale(!this.autoScale);
      });
    }

    if (this._logScaleBtn) {
      this._logScaleBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const prevMode = this.options.scaleMode;
        const nextMode = prevMode === 'log' ? 'normal' : 'log';
        if (!this.autoScale && Number.isFinite(this._lockedAutoMin) && Number.isFinite(this._lockedAutoMax)) {
          const curRange = this.getPriceRange(this.getVisibleRange());
          const baseMin = this._lockedAutoMin;
          const baseMax = this._lockedAutoMax;
          if (nextMode === 'log') {
            const l0 = Math.log(Math.max(1e-12, baseMin));
            const l1 = Math.log(Math.max(1e-12, baseMax));
            const t0 = Math.log(Math.max(1e-12, curRange.min));
            const t1 = Math.log(Math.max(1e-12, curRange.max));
            const lHalf = Math.max(1e-12, (l1 - l0) / 2);
            const tHalf = Math.max(1e-12, (t1 - t0) / 2);
            this.priceScaleY = Math.max(0.2, Math.min(6.0, lHalf / tHalf));
            this.priceLogOffsetY = ((t0 + t1) / 2) - ((l0 + l1) / 2);
          } else {
            const h0 = Math.max(1e-12, (baseMax - baseMin) / 2);
            const tHalf = Math.max(1e-12, (curRange.max - curRange.min) / 2);
            this.priceScaleY = Math.max(0.2, Math.min(6.0, h0 / tHalf));
            this.priceOffsetY = ((curRange.min + curRange.max) / 2) - ((baseMin + baseMax) / 2);
          }
        }
        this.options.scaleMode = nextMode;
        if (typeof this.onScaleModeChange === 'function') {
          this.onScaleModeChange(nextMode, this);
        }
        this.render();
      });
    }

    // ResizeObserver for reliable, dynamic pane resizing at any viewport
    if (typeof ResizeObserver !== 'undefined') {
      this._resizeObserver = new ResizeObserver(() => {
        this.resize();
      });
      this._resizeObserver.observe(this.container);
    }
  }

  resize() {
    if (!this.container || this._destroyed) return;
    const rect = this.container.getBoundingClientRect();
    const w = Math.floor(rect.width || this.container.clientWidth || 0);
    const h = Math.floor(rect.height || this.container.clientHeight || 0);

    // Do not spin a background rAF loop for hidden/collapsed panes; ResizeObserver fires when visible
    if (w <= 0 || h <= 0) {
      return;
    }

    this.width = w;
    this.height = h;

    const dpr = window.devicePixelRatio || 1;
    this._lastDpr = dpr;
    this.canvas.width = Math.floor(this.width * dpr);
    this.canvas.height = Math.floor(this.height * dpr);
    this.canvas.style.width = `${this.width}px`;
    this.canvas.style.height = `${this.height}px`;

    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.scale(dpr, dpr);
    this._legendBounds = null;
    this.render();
  }

  _isPredictionMarket() {
    const s = String(this.options?.symbol || '').toUpperCase();
    return s.startsWith('POLY:') || s.startsWith('KALSHI:') || s.startsWith('KL:') || s.startsWith('PM:') || s.startsWith('MANIFOLD:');
  }

  _getIndParamKey(ind) {
    if (!ind) return '';
    const idPart = ind.id || ind.type || '';
    const p = ind.params;
    if (!p || typeof p !== 'object') return idPart;
    const keys = Object.keys(p);
    if (keys.length === 0) return idPart;
    if (ind._paramKeyRef === p) {
      let matches = ind._paramKeyLen === keys.length;
      if (matches) {
        for (let i = 0; i < keys.length; i++) {
          const k = keys[i];
          if (ind._paramSnap[k] !== p[k]) {
            matches = false;
            break;
          }
        }
      }
      if (matches) return `${idPart}_${ind._paramKeyStr}`;
    }
    const str = JSON.stringify(p);
    const snap = {};
    for (let i = 0; i < keys.length; i++) snap[keys[i]] = p[keys[i]];
    ind._paramKeyRef = p;
    ind._paramKeyLen = keys.length;
    ind._paramSnap = snap;
    ind._paramKeyStr = str;
    return `${idPart}_${str}`;
  }

  _allocateHudRect(desiredW, desiredH, opts = {}) {
    if (!this._hudFrame) this._hudFrame = { nextY: 12 };
    const rightInset = opts.rightInset || 0;
    const plotW = opts.plotW || this.getChartArea().w;
    const areaH = opts.areaH || this._lastMainAreaH || this.getChartArea().h;
    const minPlotW = opts.minPlotW || 300;
    const minAreaH = opts.minAreaH || 140;

    if (plotW < Math.min(minPlotW, 250) || areaH < minAreaH) return null;

    const availW = Math.max(180, plotW - rightInset - 20);
    const hudW = Math.min(desiredW, availW);
    const hudX = Math.max(10, plotW - hudW - rightInset - 12);

    // Prevent HUD panels from colliding with the top-left .chart-legend pill on narrow split panes
    if (this._legendBounds && this._legendBounds.bottom > 0 && hudX < (this._legendBounds.right + 10)) {
      this._hudFrame.nextY = Math.max(this._hudFrame.nextY, this._legendBounds.bottom + 8);
    }

    const hudY = this._hudFrame.nextY;
    if (hudY < 8 || hudY + desiredH > areaH - 6) return null;

    this._hudFrame.nextY = hudY + desiredH + 8;
    return { x: hudX, y: hudY, w: hudW, h: desiredH };
  }

  invalidateIndicatorCache(clearCustom = false) {
    this._indCache = {
      key: '',
      closes: null,
      overlays: new Map(),
      subpanes: new Map(),
      heikin: null,
      renko: null,
      linebreak: null,
      vpvr: null,
      vpvrKey: ''
    };
    if (clearCustom) {
      if (this._lastCustomSubpaneResults) this._lastCustomSubpaneResults.clear();
      if (this._lastCustomOverlayResults) this._lastCustomOverlayResults.clear();
    }
    this._replaySliceCache = null;
    this._replaySliceRef = null;
    this._replaySliceEnd = -1;
  }

  setFuturesMetrics(metrics) {
    this._futuresMetrics = metrics || null;
    if (this._indCache) {
      for (const k of Array.from(this._indCache.overlays.keys())) {
        if (k.includes('LIQUIDITY_MAP') || k.includes('SENTIMENT_EXTREME')) {
          this._indCache.overlays.delete(k);
        }
      }
      for (const k of Array.from(this._indCache.subpanes.keys())) {
        if (
          k.includes('SENTIMENT_EXTREME') ||
          k.includes('VOL_SQUEEZE') ||
          k.includes('FUNDING_RATE') ||
          k.includes('OPEN_INTEREST') ||
          k.includes('LS_RATIO')
        ) {
          this._indCache.subpanes.delete(k);
        }
      }
    }
    this.scheduleRender();
  }

  setBtcLthOnchainData(data) {
    this._btcLthOnchain = data || null;
    if (this._indCache) {
      for (const k of Array.from(this._indCache.subpanes.keys())) {
        if (k.includes('BTC_LTH_INFLATION')) {
          this._indCache.subpanes.delete(k);
        }
      }
    }
    this.scheduleRender();
  }

  setStockFundamentalsData(data) {
    this._stockFundamentals = data || null;
    if (this._indCache) {
      for (const k of Array.from(this._indCache.overlays.keys())) {
        if (k.includes('BUFFETT_VALUE')) {
          this._indCache.overlays.delete(k);
        }
      }
      for (const k of Array.from(this._indCache.subpanes.keys())) {
        if (k.includes('STOCK_VALUATION') || k.includes('BUFFETT_MOAT')) {
          this._indCache.subpanes.delete(k);
        }
      }
    }
    this.scheduleRender();
  }

  setMacroBuffettData(data) {
    this._macroBuffettData = data || null;
    if (this._indCache) {
      for (const k of Array.from(this._indCache.subpanes.keys())) {
        if (k.includes('MACRO_BUFFETT')) {
          this._indCache.subpanes.delete(k);
        }
      }
    }
    this.scheduleRender();
  }

  setCandles(candles, resetView = false) {
    const isFirstLoad = !this.candles || this.candles.length === 0;
    this.candles = Array.isArray(candles) ? candles : [];
    this.noMoreHistory = false;
    this.invalidateIndicatorCache(!!resetView);
    if (this.replayMode && this.replayIndex < 0) {
      this.replayIndex = this.candles.length - 1;
    }
    // Auto re-measure if pane became visible or has stale size
    if (this.container) {
      const rect = this.container.getBoundingClientRect();
      const curW = Math.floor(rect.width || this.container.clientWidth || 0);
      const curH = Math.floor(rect.height || this.container.clientHeight || 0);
      if (curW > 0 && curH > 0 && (curW !== this.width || curH !== this.height || this.canvas.width <= 0)) {
        this.resize();
        if (resetView || isFirstLoad) this.fitContent();
        return;
      }
    }
    if (resetView || isFirstLoad) {
      this.fitContent();
    } else {
      this._clampScrollOffset();
      this.render();
    }
  }

  fitContent() {
    this.autoScale = true;
    this.priceScaleY = 1.0;
    this.priceOffsetY = 0.0;
    this.priceLogOffsetY = 0.0;
    this.scrollOffset = 0;
    this._lockedAutoMin = null;
    this._lockedAutoMax = null;

    const totalBars = this.getActiveCandleCount();
    const chartArea = this.getChartArea();
    if (totalBars > 0 && chartArea.w > 0) {
      if (totalBars < 35) {
        this.barSpacing = Math.max(14, Math.min(38, Math.floor((chartArea.w * 0.65) / totalBars)));
      } else {
        // Target ~95 bars visible on mobile (< 600px) and ~115 bars on desktop
        // so that both views display the exact same historical context and indicator look
        const targetBars = chartArea.w < 600 ? 95 : 115;
        const calculatedSpacing = chartArea.w / targetBars;
        this.barSpacing = Math.max(3.2, Math.min(10, Math.round(calculatedSpacing * 10) / 10));
      }
      this.barWidth = Math.max(1.5, Math.floor(this.barSpacing * 0.7));
    }

    if (this.scaleControls) {
      const autoBtn = this.scaleControls.querySelector('.btn-scale-auto');
      if (autoBtn) autoBtn.classList.add('active');
    }
    this.render();
  }

  setAutoScale(enable) {
    this.autoScale = !!enable;
    if (this.autoScale) {
      this.priceScaleY = 1.0;
      this.priceOffsetY = 0.0;
      this.priceLogOffsetY = 0.0;
      this._lockedAutoMin = null;
      this._lockedAutoMax = null;
    } else {
      if (this._lockedAutoMin === null || this._lockedAutoMax === null) {
        this._lockedAutoMin = this._lastAutoMin;
        this._lockedAutoMax = this._lastAutoMax;
      }
    }
    if (this.scaleControls) {
      const autoBtn = this.scaleControls.querySelector('.btn-scale-auto');
      if (autoBtn) autoBtn.classList.toggle('active', this.autoScale);
    }
    this.render();
  }

  _getRenderBarsForChart(candles) {
    const type = this.options.chartType;
    if (!candles || candles.length === 0) return [];
    const cache = this._ensureIndicatorCache(candles);
    if (type === 'heikin') {
      if (!cache.heikin) cache.heikin = this._computeHeikinAshi(candles);
      return cache.heikin;
    }
    if (type === 'renko') {
      if (!cache.renko) cache.renko = this._computeRenko(candles, this.options.renkoBoxSize);
      return cache.renko;
    }
    if (type === 'linebreak') {
      if (!cache.linebreak) cache.linebreak = this._computeLineBreak(candles);
      return cache.linebreak;
    }
    return candles;
  }

  _clampScrollOffset() {
    const totalBars = this.getActiveCandleCount();
    if (totalBars === 0) {
      this.scrollOffset = 0;
      return;
    }
    const type = this.options.chartType;
    let effectiveBars = totalBars;
    if (type === 'renko' || type === 'linebreak') {
      const renderBars = this._getRenderBarsForChart(this.getActiveCandles());
      effectiveBars = Math.max(1, renderBars.length);
    }
    const chartW = Math.max(200, this.getChartArea().w || 800);
    const visibleCapacity = Math.max(20, Math.floor(chartW / Math.max(2, this.barSpacing)));
    // Allow dragging chart into future empty space on the right (negative scrollOffset)
    const minScroll = -Math.max(40, Math.floor(visibleCapacity * 0.75));
    // Prevent scrolling past the oldest bar off the screen
    const maxScroll = Math.max(0, effectiveBars - 2);

    this.scrollOffset = Math.max(minScroll, Math.min(maxScroll, this.scrollOffset));
  }

  getVisibleTimeWindow() {
    const candles = this.getActiveCandles();
    if (!candles || candles.length === 0) return null;
    const chartW = this.getChartArea().w;
    if (!(chartW > 0) || !(this.barSpacing > 0)) return null;
    const rightBarIdx = this.getActiveCandleCount() - 1 + (this.rightOffset || 0) - this.scrollOffset;
    const leftBarIdx = rightBarIdx - chartW / this.barSpacing;
    return { tLeft: this.barIndexToTime(leftBarIdx), tRight: this.barIndexToTime(rightBarIdx) };
  }

  applyTimeWindow(win) {
    if (!win || !(win.tRight > win.tLeft)) return false;
    const candles = this.getActiveCandles();
    if (!candles || candles.length === 0) return false;
    const chartW = this.getChartArea().w;
    if (!(chartW >= 200)) {
      // Layout not settled yet (pane resize / CSS transition in flight) — retry briefly.
      const tries = (this._timeWindowRetryTries || 0) + 1;
      if (tries <= 6 && typeof setTimeout === 'function') {
        this._timeWindowRetryTries = tries;
        setTimeout(() => this.applyTimeWindow(win), 200);
      }
      return false;
    }
    this._timeWindowRetryTries = 0;
    const iLeft = this.timeToBarIndexFrac(win.tLeft);
    const iRight = this.timeToBarIndexFrac(win.tRight);
    const span = iRight - iLeft;
    if (!(span > 0)) return false;
    this.barSpacing = Math.max(1.0, Math.min(50, chartW / span));
    this.barWidth = Math.max(1, Math.floor(this.barSpacing * 0.7));
    const totalBars = this.getActiveCandleCount();
    this.scrollOffset = (totalBars - 1 + (this.rightOffset || 0)) - iRight;
    this._clampScrollOffset();
    this.render();
    return true;
  }

  prependCandles(olderCandles) {
    if (!Array.isArray(olderCandles) || olderCandles.length === 0) {
      this.noMoreHistory = true;
      return;
    }
    const currentFirstTime = this.candles.length > 0 ? this.candles[0].time : Infinity;
    const uniqueOlder = olderCandles.filter(c => c.time < currentFirstTime);
    if (uniqueOlder.length === 0) {
      this.noMoreHistory = true;
      return;
    }
    uniqueOlder.sort((a, b) => a.time - b.time);

    const addedCount = uniqueOlder.length;
    this.candles = [...uniqueOlder, ...this.candles];

    // Total length grew by addedCount, so rightBarIdx shifted by addedCount while old bars also shifted by addedCount — keeping scrollOffset preserves the visible viewport cleanly
    this._clampScrollOffset();

    // Reset indicator memoization cache
    this.invalidateIndicatorCache();

    this.render();
  }

  _checkInfiniteScroll() {
    if (this.isLoadingHistory || this.noMoreHistory || this.replayMode || !this.onRequestMoreHistory) return;
    const visRange = this.getVisibleRange();
    if (visRange.start <= 25 && this.candles.length > 0) {
      const oldestTime = this.candles[0].time;
      this.onRequestMoreHistory(oldestTime);
    }
  }

  _getIntervalSeconds() {
    const intervalMap = {
      '1m': 60, '3m': 180, '5m': 300, '15m': 900, '30m': 1800, '45m': 2700,
      '1h': 3600, '2h': 7200, '3h': 10800, '4h': 14400, '6h': 21600, '12h': 43200,
      '1d': 86400, '1D': 86400,
      '3d': 259200, '3D': 259200,
      '5d': 432000, '5D': 432000,
      '1w': 604800, '1W': 604800,
      '2w': 1209600, '2W': 1209600,
      '1M': 2592000,
      '3M': 7776000,
      '6M': 15552000,
      '1y': 31536000, '1Y': 31536000
    };
    return intervalMap[this.options.interval] || 3600;
  }

  timeToBarIndex(timestamp) {
    const candles = this.getActiveCandles();
    if (!candles || candles.length === 0 || !timestamp) return -1;
    const n = candles.length;
    const sec = this._getIntervalSeconds();
    if (timestamp <= candles[0].time) {
      return Math.round((timestamp - candles[0].time) / sec);
    }
    if (timestamp >= candles[n - 1].time) {
      return (n - 1) + Math.round((timestamp - candles[n - 1].time) / sec);
    }
    let lo = 0, hi = n - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (candles[mid].time === timestamp) return mid;
      if (candles[mid].time < timestamp) lo = mid + 1;
      else hi = mid - 1;
    }
    const beforeDiff = Math.abs(candles[lo - 1].time - timestamp);
    const afterDiff = lo < n ? Math.abs(candles[lo].time - timestamp) : Infinity;
    return beforeDiff <= afterDiff ? (lo - 1) : lo;
  }

  barIndexToTime(barIndex) {
    const candles = this.getActiveCandles();
    if (!candles || candles.length === 0) return 0;
    const n = candles.length;
    const sec = this._getIntervalSeconds();
    // Extrapolate with the spacing measured from the candles themselves — options.interval
    // can already be the NEXT timeframe while these candles are still the old ones.
    const step = n >= 2 ? (candles[n - 1].time - candles[n - 2].time) : sec;
    if (barIndex >= 0 && barIndex < n) {
      const i0 = Math.floor(barIndex);
      const fr = barIndex - i0;
      if (fr === 0) return candles[i0].time;
      if (i0 >= n - 1) return candles[n - 1].time + fr * step;
      return Math.round(candles[i0].time + fr * (candles[i0 + 1].time - candles[i0].time));
    }
    if (barIndex < 0) return candles[0].time + barIndex * step;
    return candles[n - 1].time + (barIndex - (n - 1)) * step;
  }

  timeToBarIndexFrac(timestamp) {
    const candles = this.getActiveCandles();
    if (!candles || candles.length === 0 || !timestamp) return -1;
    const n = candles.length;
    const sec = this._getIntervalSeconds();
    const firstStep = n >= 2 ? (candles[1].time - candles[0].time) : sec;
    const lastStep = n >= 2 ? (candles[n - 1].time - candles[n - 2].time) : sec;
    if (timestamp <= candles[0].time) return (timestamp - candles[0].time) / firstStep;
    if (timestamp >= candles[n - 1].time) return (n - 1) + (timestamp - candles[n - 1].time) / lastStep;
    let lo = 0, hi = n - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (candles[mid].time === timestamp) return mid;
      if (candles[mid].time < timestamp) lo = mid + 1;
      else hi = mid - 1;
    }
    const iPrev = lo - 1;
    if (iPrev < 0) return 0;
    if (lo >= n) return n - 1;
    const span = candles[lo].time - candles[iPrev].time;
    return span > 0 ? iPrev + (timestamp - candles[iPrev].time) / span : iPrev;
  }

  resolvePointBarIndex(pt) {
    if (!pt) return 0;
    if (pt.time && this.candles && this.candles.length > 0) {
      const frac = this.timeToBarIndexFrac(pt.time);
      if (frac >= 0) return frac;
      return this.timeToBarIndex(pt.time);
    }
    return pt.barIndex ?? 0;
  }

  setDrawings(drawings) {
    const prevSelId = this.selectedDrawing?.id || null;
    this.drawings = Array.isArray(drawings) ? drawings.map(orig => {
      const d = {
        ...orig,
        style: orig.style ? { ...orig.style } : undefined,
        points: Array.isArray(orig.points) ? orig.points.map(p => ({ ...p })) : []
      };
      d.locked = d.locked ?? d.style?.locked ?? false;
      d.hidden = !!(d.hidden ?? d.style?.hidden);
      d.text = d.text ?? d.style?.text ?? '';
      d.label = d.label ?? d.style?.label ?? '';
      d.toolType = d.toolType || d.type;
      d.type = d.type || d.toolType;
      if ((d.toolType === 'long' || d.toolType === 'short') && d.points.length === 2) {
        const isLong = d.toolType === 'long';
        const p0 = d.points[0];
        const p1 = d.points[1];
        const stopP = d.stopPrice || (isLong
          ? p0.price - (p1.price - p0.price) * 0.5
          : p0.price + (p0.price - p1.price) * 0.5);
        const bIdx = this.resolvePointBarIndex(p1);
        d.points.push({ barIndex: bIdx, time: p1.time ?? this.barIndexToTime(bIdx), price: stopP });
      }
      return d;
    }) : [];
    // Restore persisted stacking order (style.z) while keeping original order for ties
    this.drawings.forEach((d, i) => { d._ord = (typeof d.style?.z === 'number') ? d.style.z : i; d._idx = i; });
    this.drawings.sort((a, b) => (a._ord - b._ord) || (a._idx - b._idx));
    this.drawings.forEach(d => { delete d._ord; delete d._idx; });
    this.selectedDrawing = prevSelId ? (this.drawings.find(d => d.id === prevSelId) || null) : null;
    this.render();
  }

  _getDrawingById(id) {
    return (this.drawings || []).find(d => d.id === id) || null;
  }

  selectDrawingById(id) {
    const d = this._getDrawingById(id);
    if (!d) { this.selectedDrawing = null; this.render(); return false; }
    if (d.hidden) {
      this.pushDrawingSnapshot();
      d.hidden = false;
      if (!d.style) d.style = {};
      d.style.hidden = false;
      if (this.onDrawingsUpdated) this.onDrawingsUpdated(this.drawings, { action: 'update', drawing: d });
    }
    this.selectedDrawing = d;
    this.render();
    return true;
  }

  setDrawingHidden(id, hidden) {
    const d = this._getDrawingById(id);
    if (!d) return false;
    if (!!d.hidden === !!hidden) return true;
    this.pushDrawingSnapshot();
    d.hidden = !!hidden;
    if (!d.style) d.style = {};
    d.style.hidden = !!hidden;
    if (d.hidden && this.selectedDrawing && this.selectedDrawing.id === id) this.selectedDrawing = null;
    if (this.onDrawingsUpdated) this.onDrawingsUpdated(this.drawings, { action: 'update', drawing: d });
    this.render();
    return true;
  }

  setDrawingLocked(id, locked) {
    const d = this._getDrawingById(id);
    if (!d) return false;
    if (!!d.locked === !!locked) return true;
    this.pushDrawingSnapshot();
    d.locked = !!locked;
    if (!d.style) d.style = {};
    d.style.locked = !!locked;
    if (this.onDrawingsUpdated) this.onDrawingsUpdated(this.drawings, { action: 'update', drawing: d });
    this.render();
    return true;
  }

  renameDrawing(id, label) {
    const d = this._getDrawingById(id);
    if (!d) return false;
    if ((d.label || '') === String(label ?? '').trim().slice(0, 80) && !d.style) return true;
    this.pushDrawingSnapshot();
    const val = String(label ?? '').trim().slice(0, 80);
    d.label = val;
    if (!d.style) d.style = {};
    d.style.label = val;
    if (this.onDrawingsUpdated) this.onDrawingsUpdated(this.drawings, { action: 'update', drawing: d });
    this.render();
    return true;
  }

  deleteDrawingById(id) {
    const d = this._getDrawingById(id);
    if (!d) return false;
    this.pushDrawingSnapshot();
    this.drawings = this.drawings.filter(x => x.id !== id);
    if (this.selectedDrawing && this.selectedDrawing.id === id) this.selectedDrawing = null;
    if (this.onDrawingsUpdated) this.onDrawingsUpdated(this.drawings, { action: 'delete', drawing: d, id });
    this.render();
    return true;
  }

  setAllDrawingsHidden(hidden) {
    if (!this.drawings || this.drawings.length === 0) return 0;
    const changed = this.drawings.some(d => !!d.hidden !== !!hidden || !d.style || !!d.style.hidden !== !!hidden);
    if (!changed) return 0;
    this.pushDrawingSnapshot();
    for (const d of this.drawings) {
      d.hidden = !!hidden;
      if (!d.style) d.style = {};
      d.style.hidden = !!hidden;
    }
    if (hidden) this.selectedDrawing = null;
    if (this.onDrawingsUpdated) this.onDrawingsUpdated(this.drawings, { action: 'batch' });
    this.render();
    return this.drawings.length;
  }

  setMainPaneMaximized(enabled) {
    const next = !!enabled;
    if (this.mainPaneMaximized === next) return;
    this.mainPaneMaximized = next;
    if (next) this.maximizedSubpaneId = null;
    this._legendBounds = null;
    this._syncMaximizeControls();
    this.render();
  }

  toggleMaximizeMainPane() {
    this.setMainPaneMaximized(!this.mainPaneMaximized);
  }

  _syncMaximizeControls() {
    if (!this.scaleControls) return;
    const btn = this.scaleControls.querySelector('.btn-scale-max');
    if (!btn) return;
    btn.textContent = this.mainPaneMaximized ? '❐' : '⛶';
    btn.classList.toggle('active', !!this.mainPaneMaximized);
    btn.title = this.mainPaneMaximized
      ? 'მთავარი ჩარტის აღდგენა / ქვედა ინდიკატორების გამოჩენა (ორმაგი კლიკი ჩარტზე, Alt+F)'
      : 'მთავარი ჩარტის გაშლა / ქვედა ინდიკატორების ჩაკეცვა (ორმაგი კლიკი ჩარტზე, Alt+F)';
  }

  setCustomScriptResults(res) {
    if (this._destroyed) return;
    this.customScriptResults = res;
    this.render();
  }

  setOrderbook(ob) {
    this.orderbook = ob;
    this._orderbookVersion = (this._orderbookVersion || 0) + 1;
    this._obWallsCached = null;
    const hasLiqMap = (this.indicators || []).some(i => i && i.enabled && !i.hidden && i.type === 'LIQUIDITY_MAP');
    if (this.options.showOrderbookWalls || hasLiqMap) {
      this.render();
    }
  }

  setOpenTrades(trades) {
    this.openTrades = Array.isArray(trades) ? trades : [];
    this.render();
  }

  setAlerts(alerts) {
    this.activeAlerts = Array.isArray(alerts) ? alerts : [];
    this.render();
  }

  _colorWithAlpha(color, alpha) {
    if (!color || typeof color !== 'string') return `rgba(148, 163, 184, ${alpha})`;
    const c = color.trim();
    if (c.startsWith('#')) {
      let hex = c.slice(1);
      if (hex.length === 3) {
        hex = hex.split('').map(ch => ch + ch).join('');
      }
      if (hex.length >= 6) {
        const r = parseInt(hex.slice(0, 2), 16);
        const g = parseInt(hex.slice(2, 4), 16);
        const b = parseInt(hex.slice(4, 6), 16);
        if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
          return `rgba(${r}, ${g}, ${b}, ${alpha})`;
        }
      }
    }
    const rgbMatch = c.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i);
    if (rgbMatch) {
      return `rgba(${rgbMatch[1]}, ${rgbMatch[2]}, ${rgbMatch[3]}, ${alpha})`;
    }
    return c;
  }

  _isLightTheme() {
    const t = this.options.theme;
    return !!(t && (t.isLight || t.name === 'light' || (t.bgCanvas || '').toLowerCase() === '#ffffff'));
  }

  setTheme(theme) {
    if (!theme) return;
    let newTheme = {};
    if (typeof theme === 'string') {
      newTheme = ChartPane.THEMES[theme] || ChartPane.THEMES.dark;
    } else if (typeof theme === 'object') {
      newTheme = theme;
    }
    // Rebuild cleanly from base dark defaults so stale theme flags like isLight never linger
    this.options.theme = Object.assign({}, ChartPane.THEMES.dark, newTheme);
    this.render();
  }

  getActiveCandleCount() {
    if (!Array.isArray(this.candles)) return 0;
    if (this.replayMode && this.replayIndex >= 0) {
      return Math.min(this.candles.length, this.replayIndex + 1);
    }
    return this.candles.length;
  }

  getActiveCandles() {
    if (this.replayMode && this.replayIndex >= 0) {
      const endCount = Math.min(this.candles.length, this.replayIndex + 1);
      if (endCount >= this.candles.length) return this.candles;
      if (this._replaySliceRef !== this.candles || this._replaySliceEnd !== endCount || !this._replaySliceCache) {
        this._replaySliceRef = this.candles;
        this._replaySliceEnd = endCount;
        this._replaySliceCache = this.candles.slice(0, endCount);
      }
      return this._replaySliceCache;
    }
    return this.candles;
  }

  // --- Coordinate Mapping Helpers ---

  getChartArea() {
    const isMobile = this.width < 600;
    const defaultScaleW = isMobile ? 58 : this.priceScaleWidth;
    const scaleW = this.width < 250 ? Math.max(48, Math.floor(defaultScaleW * 0.75)) : defaultScaleW;
    const scaleH = this.height < 150 ? Math.max(18, Math.floor(this.timeScaleHeight * 0.75)) : this.timeScaleHeight;
    return {
      x: 0,
      y: 0,
      w: Math.max(40, this.width - scaleW),
      h: Math.max(35, this.height - scaleH),
      priceScaleW: scaleW,
      timeScaleH: scaleH
    };
  }

  getVisibleRange() {
    const chartW = this.getChartArea().w;
    const totalBars = this.getActiveCandleCount();
    if (totalBars === 0) return { start: 0, end: 0, count: 0 };

    let minBarIdx = 0;
    const chartType = this.options.chartType;
    if (chartType === 'renko' || chartType === 'linebreak') {
      const candles = this.getActiveCandles();
      const cache = this._ensureIndicatorCache(candles);
      const renderBars = chartType === 'renko'
        ? (cache.renko || (cache.renko = this._computeRenko(candles, this.options.renkoBoxSize)))
        : (cache.linebreak || (cache.linebreak = this._computeLineBreak(candles)));
      if (renderBars.length > candles.length) {
        minBarIdx = candles.length - renderBars.length;
      }
    }

    const rightBarIdx = totalBars - 1 + this.rightOffset - this.scrollOffset;
    const visibleCount = Math.ceil(chartW / this.barSpacing) + 2;
    const leftBarIdx = Math.max(minBarIdx, Math.floor(rightBarIdx - visibleCount));
    const rightClamped = Math.min(totalBars - 1, Math.ceil(rightBarIdx));

    return {
      start: leftBarIdx,
      end: rightClamped,
      count: Math.max(0, rightClamped - leftBarIdx + 1),
      rightBarIdx
    };
  }

  barIndexToX(barIndex) {
    const chartW = this.getChartArea().w;
    const totalBars = this.getActiveCandleCount();
    const rightBarIdx = totalBars - 1 + this.rightOffset - this.scrollOffset;
    return chartW - (rightBarIdx - barIndex) * this.barSpacing;
  }

  xToBarIndex(x) {
    const chartW = this.getChartArea().w;
    const totalBars = this.getActiveCandleCount();
    const rightBarIdx = totalBars - 1 + this.rightOffset - this.scrollOffset;
    const diff = (chartW - x) / this.barSpacing;
    return Math.round(rightBarIdx - diff);
  }

  getPriceRange(visRange) {
    const candles = this.getActiveCandles();
    if (candles.length === 0 || visRange.count === 0) {
      return { min: 0, max: 100, range: 100 };
    }

    let min = Infinity;
    let max = -Infinity;

    const chartType = this.options.chartType;
    if (chartType === 'renko' || chartType === 'linebreak') {
      const cache = this._ensureIndicatorCache(candles);
      let renderBars = candles;
      if (chartType === 'renko') {
        if (!cache.renko) cache.renko = this._computeRenko(candles, this.options.renkoBoxSize);
        renderBars = cache.renko;
      } else {
        if (!cache.linebreak) cache.linebreak = this._computeLineBreak(candles);
        renderBars = cache.linebreak;
      }
      const offset = candles.length - renderBars.length;
      for (let i = visRange.start; i <= visRange.end; i++) {
        const brickIdx = i - offset;
        const b = renderBars[brickIdx];
        if (!b) continue;
        if (b.low < min) min = b.low;
        if (b.high > max) max = b.high;
      }
    } else if (chartType === 'heikin') {
      const cache = this._ensureIndicatorCache(candles);
      if (!cache.heikin) cache.heikin = this._computeHeikinAshi(candles);
      const haBars = cache.heikin;
      for (let i = visRange.start; i <= visRange.end; i++) {
        const c = haBars[i];
        if (!c) continue;
        if (c.low < min) min = c.low;
        if (c.high > max) max = c.high;
      }
    } else {
      for (let i = visRange.start; i <= visRange.end; i++) {
        const c = candles[i];
        if (!c) continue;
        if (c.low < min) min = c.low;
        if (c.high > max) max = c.high;
      }
    }

    // Include active overlay indicators (Gaussian Channel, Bollinger Bands, Keltner, Donchian)
    // within visible range so channels are never clipped at screen edges
    if (this.indicators && this.indicators.length > 0 && min !== Infinity && max !== -Infinity) {
      const cache = this._ensureIndicatorCache(candles);
      for (const ind of this.indicators) {
        if (!ind.enabled || ind.overlay === false || ind.hidden) continue;
        const params = ind.params || {};
        const indKey = this._getIndParamKey(ind);

        if (ind.type === 'GAUSSIAN') {
          let gc = cache.overlays.get(indKey);
          if (!gc) {
            gc = IndicatorsEngine.gaussianChannel(
              candles,
              _readParam(params, ["period", "length"], 144),
              params.poles || 4,
              params.mult || 1.414,
              params.lagMode || false,
              params.fastResponse || false
            );
            cache.overlays.set(indKey, gc);
          }
          if (gc && gc.upper && gc.lower) {
            for (let i = visRange.start; i <= visRange.end; i++) {
              const u = gc.upper[i];
              const l = gc.lower[i];
              if (u !== null && !isNaN(u) && u > max && u <= max * 1.5) max = u;
              if (l !== null && !isNaN(l) && l < min && l >= min * 0.5) min = l;
            }
          }
        } else if (ind.type === 'BB') {
          let bb = cache.overlays.get(indKey);
          if (!bb) {
            bb = IndicatorsEngine.bollingerBands(cache.closes, params.length || 20, params.mult || 2.0);
            cache.overlays.set(indKey, bb);
          }
          if (bb && bb.upper && bb.lower) {
            for (let i = visRange.start; i <= visRange.end; i++) {
              const u = bb.upper[i];
              const l = bb.lower[i];
              if (u !== null && !isNaN(u) && u > max && u <= max * 1.5) max = u;
              if (l !== null && !isNaN(l) && l < min && l >= min * 0.5) min = l;
            }
          }
        } else if (ind.type === 'KELTNER') {
          let kc = cache.overlays.get(indKey);
          if (!kc) {
            kc = IndicatorsEngine.keltnerChannels(candles, _readParam(params, ["length", "period"], 20), _readParam(params, ["mult"], 1.5), _readParam(params, ["atrPeriod"], 10));
            cache.overlays.set(indKey, kc);
          }
          if (kc && kc.upper && kc.lower) {
            for (let i = visRange.start; i <= visRange.end; i++) {
              const u = kc.upper[i];
              const l = kc.lower[i];
              if (u !== null && !isNaN(u) && u > max && u <= max * 1.5) max = u;
              if (l !== null && !isNaN(l) && l < min && l >= min * 0.5) min = l;
            }
          }
        } else if (ind.type === 'DONCHIAN') {
          let dc = cache.overlays.get(indKey);
          if (!dc) {
            dc = IndicatorsEngine.donchianChannels(candles, params.length || 20);
            cache.overlays.set(indKey, dc);
          }
          if (dc && dc.upper && dc.lower) {
            for (let i = visRange.start; i <= visRange.end; i++) {
              const u = dc.upper[i];
              const l = dc.lower[i];
              if (u !== null && !isNaN(u) && u > max && u <= max * 1.5) max = u;
              if (l !== null && !isNaN(l) && l < min && l >= min * 0.5) min = l;
            }
          }
        } else if (ind.type === 'HALVING_PROFIT') {
          let hp = cache.overlays.get(indKey);
          if (!hp) {
            hp = IndicatorsEngine.calculateHalvingProfit(candles, params);
            cache.overlays.set(indKey, hp);
          }
          if (hp && hp.bands) {
            for (const b of hp.bands) {
              if (b.upper && b.lower) {
                for (let i = visRange.start; i <= visRange.end; i++) {
                  const u = b.upper[i];
                  const l = b.lower[i];
                  if (u !== null && !isNaN(u) && u > max && u <= max * 1.5) max = u;
                  if (l !== null && !isNaN(l) && l < min && l >= min * 0.5) min = l;
                }
              }
            }
          }
        } else if (ind.type === 'APEX_CYCLE') {
          let apex = cache.overlays.get(indKey);
          if (!apex) {
            apex = IndicatorsEngine.calculateApexCycle(candles, params);
            cache.overlays.set(indKey, apex);
          }
          if (apex && apex.trailStop) {
            for (let i = visRange.start; i <= visRange.end; i++) {
              const ts = apex.trailStop[i];
              if (ts !== null && !isNaN(ts)) {
                if (ts > max && ts <= max * 1.5) max = ts;
                if (ts < min && ts >= min * 0.5) min = ts;
              }
            }
          }
        } else if (ind.type === 'BTC_MACD_TRAIL' || ind.type === 'BTC_OBV_TREND' || ind.type === 'BTC_SMA50_CROSS') {
          const strat = this._ensureBtcStrategyOverlay(ind, candles, cache, indKey);
          if (strat && strat.success) {
            for (let i = visRange.start; i <= visRange.end; i++) {
              const ts = strat.trailStop ? strat.trailStop[i] : null;
              if (ts !== null && !isNaN(ts)) {
                if (ts > max && ts <= max * 1.5) max = ts;
                if (ts < min && ts >= min * 0.5) min = ts;
              }
              const ml = strat.maLine ? strat.maLine[i] : null;
              if (ml !== null && !isNaN(ml)) {
                if (ml > max && ml <= max * 1.5) max = ml;
                if (ml < min && ml >= min * 0.5) min = ml;
              }
            }
          }
        } else if (ind.type === 'BUFFETT_VALUE') {
          const bv = this._ensureBuffettValueOverlay(ind, candles, cache, indKey);
          if (bv && bv.hasData) {
            for (let i = visRange.start; i <= visRange.end; i++) {
              const iv = bv.intrinsicValue[i];
              const mos = bv.mosLine[i];
              if (iv !== null && !isNaN(iv) && iv <= max * 1.8 && iv >= min * 0.45) {
                if (iv > max) max = iv;
                if (iv < min) min = iv;
              }
              if (mos !== null && !isNaN(mos) && mos <= max * 1.8 && mos >= min * 0.45) {
                if (mos > max) max = mos;
                if (mos < min) min = mos;
              }
            }
          }
        } else if (ind.type === 'LIQUIDITY_MAP') {
          const liq = this._ensureLiquidityMap(ind, candles);
          if (liq && liq.success && liq.summary) {
            const na = liq.summary.nearestAbove;
            const nb = liq.summary.nearestBelow;
            if (na && na.price > max && na.price <= max * 1.15) max = na.price;
            if (nb && nb.price < min && nb.price >= min * 0.85) min = nb.price;
          }
        }
      }
    }

    // Include open trade SL/TP if present on visible symbol ONLY within reasonable bounds
    if (this.options.showTradeLines) {
      for (const t of this.openTrades) {
        if (t.symbol === this.options.symbol) {
          const entryP = parseFloat(t.entry_price ?? t.entryPrice ?? 0);
          if (entryP > 0 && entryP >= min * 0.7 && entryP <= max * 1.3) {
            min = Math.min(min, entryP);
            max = Math.max(max, entryP);
          }
        }
      }
    }

    const isPred = this._isPredictionMarket();
    if (min === Infinity || max === -Infinity || min === max) {
      const last = candles[candles.length - 1]?.close ?? (isPred ? 50 : 100);
      if (last === 0) {
        min = 0;
        max = isPred ? 5 : 1;
      } else {
        min = isPred ? Math.max(0, last - 2) : last * 0.98;
        max = isPred ? Math.min(100, last + 2) : last * 1.02;
      }
    }

    const padding = (max - min) * 0.08;
    min -= padding;
    max += padding;
    if (isPred) {
      min = Math.max(0, min);
      max = Math.min(100, max);
      if (max <= min) max = Math.min(100, min + 2);
    }

    if (this.autoScale) {
      this._lastAutoMin = min;
      this._lastAutoMax = max;
      this._lockedAutoMin = min;
      this._lockedAutoMax = max;
    } else {
      const baseMin = Number.isFinite(this._lockedAutoMin) ? this._lockedAutoMin : min;
      const baseMax = Number.isFinite(this._lockedAutoMax) ? this._lockedAutoMax : max;
      if (this.options.scaleMode === 'log') {
        const safeBaseMin = Math.max(1e-12, baseMin);
        const safeBaseMax = Math.max(safeBaseMin * 1.001, baseMax);
        const logMin = Math.log(safeBaseMin);
        const logMax = Math.log(safeBaseMax);
        const logCenter = (logMin + logMax) / 2 + (this.priceLogOffsetY || 0);
        const logSpan = ((logMax - logMin) / 2) / this.priceScaleY;
        min = Math.exp(logCenter - logSpan);
        max = Math.exp(logCenter + logSpan);
      } else {
        const center = (baseMin + baseMax) / 2 + this.priceOffsetY;
        const span = ((baseMax - baseMin) / 2) / this.priceScaleY;
        min = center - span;
        max = center + span;
      }
    }

    // Guard against non-positive price scales only in logarithmic mode
    if (this.options.scaleMode === 'log') {
      if (min <= 0) min = 1e-12;
      if (max <= min) max = min * 1.02;
    }

    return { min, max, range: Math.max(1e-12, max - min) };
  }

  priceToY(price, priceRange, areaH) {
    const safeH = Math.max(20, areaH);
    const safeRange = Math.max(1e-12, priceRange.range);
    if (this.options.scaleMode === 'log') {
      const minLog = Math.log(Math.max(1e-12, priceRange.min));
      const maxLog = Math.log(Math.max(1e-12, priceRange.max));
      const curLog = Math.log(Math.max(1e-12, price));
      const denom = Math.max(1e-12, maxLog - minLog);
      return safeH - ((curLog - minLog) / denom) * safeH;
    }
    return safeH - ((price - priceRange.min) / safeRange) * safeH;
  }

  yToPrice(y, priceRange, areaH) {
    const safeH = Math.max(20, areaH);
    const ratio = (safeH - y) / safeH;
    if (this.options.scaleMode === 'log') {
      const minLog = Math.log(Math.max(1e-12, priceRange.min));
      const maxLog = Math.log(Math.max(1e-12, priceRange.max));
      return Math.exp(minLog + ratio * (maxLog - minLog));
    }
    return priceRange.min + ratio * priceRange.range;
  }

  formatPrice(val, minDecimals = null) {
    if (val === null || val === undefined || isNaN(val)) return '--';
    const num = Number(val);
    if (this._isPredictionMarket()) {
      const dec = minDecimals !== null ? Math.max(1, minDecimals) : 1;
      return `${num.toFixed(dec)}%`;
    }
    const abs = Math.abs(num);
    let dec = 2;
    if (abs === 0) dec = 2;
    else if (abs >= 10) dec = 2;
    else if (abs >= 0.01) dec = 4;
    else if (abs >= 0.0001) dec = 5;
    else if (abs >= 1e-5) dec = 8;
    else dec = 10;
    if (minDecimals !== null) dec = Math.max(dec, minDecimals);
    return num.toFixed(dec);
  }

  _computeSubpaneLayouts() {
    const chartArea = this.getChartArea();
    if (this.mainPaneMaximized) {
      return {
        mainAreaH: Math.max(35, chartArea.h),
        layouts: [],
        subpanes: []
      };
    }
    const subpanes = (this.indicators || []).filter(ind => ind && ind.enabled && ind.overlay === false && !ind.hidden);
    if (this.customScriptResults && this.customScriptResults.success && this.customScriptResults.overlay === false && !this.customScriptResults.hidden) {
      subpanes.push({
        id: 'custom_script_subpane',
        type: 'CUSTOM',
        overlay: false,
        scriptResult: this.customScriptResults
      });
    }
    const subpaneCount = subpanes.length;
    let mainAreaH = Math.max(35, chartArea.h);
    const layouts = [];

    if (subpaneCount > 0) {
      if (this.maximizedSubpaneId) {
        const maxInd = subpanes.find(s => String(s.id || s.name || s.type) === this.maximizedSubpaneId);
        if (maxInd) {
          mainAreaH = Math.min(50, Math.floor(chartArea.h * 0.12));
          const subH = Math.max(40, chartArea.h - mainAreaH);
          layouts.push({
            id: String(maxInd.id || maxInd.name || maxInd.type),
            ind: maxInd,
            topY: mainAreaH,
            botY: mainAreaH + subH,
            h: subH
          });
        } else {
          this.maximizedSubpaneId = null;
        }
      }

      if (!this.maximizedSubpaneId) {
        const isMobileScreen = this.width < 600;
        const minMainH = isMobileScreen
          ? Math.max(60, Math.floor(chartArea.h * 0.58))
          : Math.max(50, Math.floor(chartArea.h * 0.25));
        const maxSubTotal = Math.max(40, chartArea.h - minMainH);
        const defaultSubH = isMobileScreen ? 72 : (this.subpaneH || 110);

        let requestedTotal = 0;
        const heights = subpanes.map(ind => {
          const h = (typeof ind.paneHeight === 'number' && ind.paneHeight >= 35) ? ind.paneHeight : defaultSubH;
          requestedTotal += h;
          return h;
        });

        let actualHeights = heights;
        if (requestedTotal > maxSubTotal) {
          const scale = maxSubTotal / requestedTotal;
          actualHeights = heights.map(h => Math.max(35, Math.floor(h * scale)));
        }

        const totalActualSubH = actualHeights.reduce((sum, h) => sum + h, 0);
        mainAreaH = Math.max(35, chartArea.h - totalActualSubH);

        let currY = mainAreaH;
        for (let s = 0; s < subpanes.length; s++) {
          const h = actualHeights[s];
          layouts.push({
            id: String(subpanes[s].id || subpanes[s].name || subpanes[s].type),
            ind: subpanes[s],
            topY: currY,
            botY: currY + h,
            h: h
          });
          currY += h;
        }
      }
    }
    return { mainAreaH, layouts, subpanes };
  }

  _getMainAreaH() {
    if (typeof this._lastMainAreaH === 'number' && this._lastMainAreaH > 0) {
      return this._lastMainAreaH;
    }
    const { mainAreaH } = this._computeSubpaneLayouts();
    return mainAreaH;
  }

  _resolveChartPoint(x, y, options = {}) {
    const mainH = this._getMainAreaH();
    const visRange = this.getVisibleRange();
    const priceRange = this.getPriceRange(visRange);
    const clampedY = Math.max(0, Math.min(mainH, y));
    const rawBarIdx = this.xToBarIndex(x);
    const rawPrice = this.yToPrice(clampedY, priceRange, mainH);
    const candles = this.getActiveCandles();
    const renderBars = this._getRenderBarsForChart(candles);
    const offset = candles.length - renderBars.length;
    const rawRenderBar = renderBars[rawBarIdx - offset];
    const rawTime = rawRenderBar ? rawRenderBar.time : ((candles && candles[rawBarIdx]) ? candles[rawBarIdx].time : this.barIndexToTime(rawBarIdx));

    if (!this.options.magnetMode || !renderBars || renderBars.length === 0) {
      return {
        x,
        y: clampedY,
        barIndex: rawBarIdx,
        price: rawPrice,
        time: rawTime,
        snapped: false
      };
    }

    // Magnet mode 2D pixel snap to candle/brick OHLC
    const isTouch = !!this._isTouchingCanvas;
    const snapDistance = options.snapDistance || (this.options.magnetStrong ? 140 : (isTouch ? 50 : 38));
    const checkBars = [rawBarIdx - 1, rawBarIdx, rawBarIdx + 1];
    let bestSnap = null;
    let minDist = Infinity;

    for (const bIdx of checkBars) {
      const rIdx = bIdx - offset;
      if (rIdx < 0 || rIdx >= renderBars.length) continue;
      const c = renderBars[rIdx];
      if (!c) continue;
      const bx = this.barIndexToX(bIdx);
      const points = [
        { type: 'H', price: c.high },
        { type: 'L', price: c.low },
        { type: 'O', price: c.open },
        { type: 'C', price: c.close }
      ];

      for (const pt of points) {
        if (pt.price === undefined || pt.price === null || isNaN(pt.price)) continue;
        const by = this.priceToY(pt.price, priceRange, mainH);
        const dist = Math.hypot(bx - x, by - clampedY);
        if (dist < minDist) {
          minDist = dist;
          bestSnap = {
            x: bx,
            y: by,
            barIndex: bIdx,
            price: pt.price,
            time: c.time || this.barIndexToTime(bIdx),
            snapped: true,
            snapType: pt.type,
            dist
          };
        }
      }
    }

    if (bestSnap && minDist <= snapDistance) {
      return bestSnap;
    }

    return {
      x,
      y: clampedY,
      barIndex: rawBarIdx,
      price: rawPrice,
      time: rawTime,
      snapped: false
    };
  }

  _findDrawingAt(x, y, onlyDrawing = null) {
    const mainH = this._getMainAreaH();
    const visRange = this.getVisibleRange();
    const priceRange = this.getPriceRange(visRange);
    const isTouch = !!this._isTouchingCanvas;
    const threshold = isTouch ? 14 : 8;

    for (let i = this.drawings.length - 1; i >= 0; i--) {
      const d = this.drawings[i];
      if (onlyDrawing && d !== onlyDrawing) continue;
      if (d.symbol && d.symbol !== this.options.symbol) continue;
      if (d.hidden) continue;
      const pts = (d.points || []).map(p => ({
        x: this.barIndexToX(this.resolvePointBarIndex(p)),
        y: this.priceToY(p.price, priceRange, mainH)
      }));

      // Check handle points
      const toolType = d.toolType || d.type;
      const handlesToCheck = (toolType === 'brush' && pts.length > 2)
        ? [0, pts.length - 1]
        : pts.map((_, idx) => idx);

      for (const h of handlesToCheck) {
        if (!pts[h]) continue;
        const dx = pts[h].x - x;
        const dy = pts[h].y - y;
        if (dx * dx + dy * dy <= (threshold + 2) * (threshold + 2)) {
          return { drawing: d, handleIndex: h };
        }
      }

      // Check lines / bodies
      if (toolType === 'trendline' || toolType === 'ray') {
        if (pts.length >= 2) {
          if (this._distanceToSegment(x, y, pts[0].x, pts[0].y, pts[1].x, pts[1].y) <= threshold) {
            return { drawing: d, handleIndex: -1 };
          }
          if (toolType === 'ray') {
            const dx = pts[1].x - pts[0].x;
            const dy = pts[1].y - pts[0].y;
            const len = Math.hypot(dx, dy);
            if (len > 0.001) {
              const rayLen = Math.max(this.width || 1200, this.height || 900) * 3;
              const factor = rayLen / len;
              if (this._distanceToSegment(x, y, pts[0].x, pts[0].y, pts[0].x + dx * factor, pts[0].y + dy * factor) <= threshold) {
                return { drawing: d, handleIndex: -1 };
              }
            }
          }
        }
      } else if (toolType === 'horizontal' && pts.length >= 1) {
        if (Math.abs(pts[0].y - y) <= threshold) {
          return { drawing: d, handleIndex: -1 };
        }
      } else if (toolType === 'vertical' && pts.length >= 1) {
        if (Math.abs(pts[0].x - x) <= threshold) {
          return { drawing: d, handleIndex: -1 };
        }
      } else if (toolType === 'extline' && pts.length >= 2) {
        const dx = pts[1].x - pts[0].x;
        const dy = pts[1].y - pts[0].y;
        const len = Math.hypot(dx, dy);
        if (len > 0.001) {
          const ux = dx / len, uy = dy / len;
          const far = Math.max(this.getChartArea().w, mainH) * 4;
          if (this._distanceToSegment(x, y, pts[0].x - ux * far, pts[0].y - uy * far, pts[0].x + ux * far, pts[0].y + uy * far) <= threshold) {
            return { drawing: d, handleIndex: -1 };
          }
        }
      } else if (toolType === 'hray' && pts.length >= 1) {
        if (x >= pts[0].x - threshold && Math.abs(pts[0].y - y) <= threshold) {
          return { drawing: d, handleIndex: -1 };
        }
      } else if (toolType === 'crossline' && pts.length >= 1) {
        if (Math.abs(pts[0].y - y) <= threshold || Math.abs(pts[0].x - x) <= threshold) {
          return { drawing: d, handleIndex: -1 };
        }
      } else if (toolType === 'fib' && pts.length >= 2) {
        if (this._distanceToSegment(x, y, pts[0].x, pts[0].y, pts[1].x, pts[1].y) <= threshold) {
          return { drawing: d, handleIndex: -1 };
        }
        const chartW = this.getChartArea().w;
        const startX = Math.min(pts[0].x, pts[1].x);
        const endX = Math.max(pts[0].x, pts[1].x, chartW);
        const pDiff = (d.points[1]?.price || 0) - (d.points[0]?.price || 0);
        const fibRatios = [0.0, 0.236, 0.382, 0.5, 0.618, 0.786, 1.0];
        if (x >= startX - threshold && x <= endX + threshold) {
          for (const ratio of fibRatios) {
            const fy = this.priceToY((d.points[0]?.price || 0) + pDiff * ratio, priceRange, mainH);
            if (Math.abs(fy - y) <= threshold) {
              return { drawing: d, handleIndex: -1 };
            }
          }
        }
      } else if ((toolType === 'rect' || toolType === 'ruler' || toolType === 'long' || toolType === 'short') && pts.length >= 2) {
        const minX = Math.min(...pts.map(pt => pt.x)) - 6;
        let maxX = Math.max(...pts.map(pt => pt.x)) + 6;
        if (toolType === 'long' || toolType === 'short') {
          const x1 = Math.min(pts[0].x, pts[1].x);
          const x2 = Math.max(...pts.map(pt => pt.x)) + 36;
          maxX = Math.max(x1 + Math.max(45, x2 - x1), maxX) + 6;
        }
        const minY = Math.min(...pts.map(pt => pt.y)) - 6;
        const maxY = Math.max(...pts.map(pt => pt.y)) + 6;
        if (x >= minX && x <= maxX && y >= minY && y <= maxY) {
          return { drawing: d, handleIndex: -1 };
        }
      } else if (toolType === 'channel' && pts.length >= 2) {
        const p0 = pts[0], p1 = pts[1];
        const p2 = pts[2] || { x: p0.x, y: p0.y + 35 };
        const dx10 = p1.x - p0.x;
        const slope = Math.abs(dx10) > 0.001 ? (p1.y - p0.y) / dx10 : 0;
        const baseYAtP2 = p0.y + slope * (p2.x - p0.x);
        const dy = p2.y - baseYAtP2;

        const extendRight = !!(d.style?.extendRight || d.extendRight);
        const extendLeft = !!(d.style?.extendLeft || d.extendLeft);
        const endX = extendRight ? Math.max(p1.x, this.getChartArea().w) : p1.x;
        const endY = p0.y + slope * (endX - p0.x);
        const startX = extendLeft ? Math.min(p0.x, 0) : p0.x;
        const startY = p0.y + slope * (startX - p0.x);
        if (this._distanceToSegment(x, y, startX, startY, endX, endY) <= threshold ||
            this._distanceToSegment(x, y, startX, startY + dy, endX, endY + dy) <= threshold ||
            this._distanceToSegment(x, y, startX, startY + dy / 2, endX, endY + dy / 2) <= threshold) {
          return { drawing: d, handleIndex: -1 };
        }
        // Channel body hit: only inside the band between the two rails at this x
        // (a bounding-box test would swallow every click in the area above/below the channel)
        const bandLoX = Math.min(startX, endX) - 4;
        const bandHiX = Math.max(startX, endX) + 4;
        if (x >= bandLoX && x <= bandHiX) {
          const baseAtX = startY + slope * (x - startX);
          const bLo = Math.min(baseAtX, baseAtX + dy) - 4;
          const bHi = Math.max(baseAtX, baseAtX + dy) + 4;
          if (y >= bLo && y <= bHi) {
            return { drawing: d, handleIndex: -1 };
          }
        }
      } else if (toolType === 'fibext' && pts.length >= 2) {
        if (this._distanceToSegment(x, y, pts[0].x, pts[0].y, pts[1].x, pts[1].y) <= threshold) {
          return { drawing: d, handleIndex: -1 };
        }
        if (pts.length >= 3 && this._distanceToSegment(x, y, pts[1].x, pts[1].y, pts[2].x, pts[2].y) <= threshold) {
          return { drawing: d, handleIndex: -1 };
        }
        // Check extension levels
        const swing = (d.points[1]?.price || 0) - (d.points[0]?.price || 0);
        const p2Price = d.points[2] ? d.points[2].price : (d.points[1]?.price || 0);
        const extLevels = [0.0, 0.618, 1.0, 1.618, 2.618, 3.618];
        const startX = pts[2] ? pts[2].x : pts[1].x;
        const endX = Math.max(this.getChartArea().w, startX + 100);
        for (const ratio of extLevels) {
          const lvlY = this.priceToY(p2Price + swing * ratio, priceRange, mainH);
          if (x >= startX && x <= endX && Math.abs(lvlY - y) <= threshold) {
            return { drawing: d, handleIndex: -1 };
          }
        }
      } else if (toolType === 'brush' && pts.length > 1) {
        for (let j = 0; j < pts.length - 1; j++) {
          if (this._distanceToSegment(x, y, pts[j].x, pts[j].y, pts[j + 1].x, pts[j + 1].y) <= threshold + 2) {
            return { drawing: d, handleIndex: -1 };
          }
        }
      } else if (toolType === 'text' && pts.length >= 1) {
        this.ctx.save();
        this.ctx.font = '12px JetBrains Mono, monospace';
        const textW = Math.max(24, this.ctx.measureText(d.text || 'Annotation').width) + 12;
        this.ctx.restore();
        const textH = 20;
        if (x >= pts[0].x - 6 && x <= pts[0].x + textW && y >= pts[0].y - textH && y <= pts[0].y + 8) {
          return { drawing: d, handleIndex: -1 };
        }
      } else if (toolType === 'avwap' && pts.length >= 1) {
        if (Math.abs(pts[0].x - x) <= threshold * 2 && Math.abs(pts[0].y - y) <= threshold * 2) {
          return { drawing: d, handleIndex: -1 };
        }
        const candles = this.getActiveCandles();
        if (candles && candles.length > 0) {
          const anchorTime = pts[0].time || d.points[0]?.time || (candles[Math.max(0, Math.min(candles.length - 1, d.points[0]?.barIndex || 0))]?.time || 0);
          if (anchorTime <= candles[candles.length - 1].time) {
            const anchorIdx = Math.max(0, Math.min(candles.length - 1, this.timeToBarIndex(anchorTime)));
            const endIdx = Math.min(candles.length - 1, visRange.end);
            let cumVol = 0;
            let cumTypicalVol = 0;
            let prevPt = null;
            for (let k = anchorIdx; k <= endIdx; k++) {
              const c = candles[k];
              const vol = c.volume || 1;
              const hlc3 = (c.high + c.low + c.close) / 3;
              cumVol += vol;
              cumTypicalVol += hlc3 * vol;
              if (k >= visRange.start - 1) {
                const curPt = { x: this.barIndexToX(k), y: this.priceToY(cumTypicalVol / (cumVol || 1), priceRange, mainH) };
                if (prevPt && this._distanceToSegment(x, y, prevPt.x, prevPt.y, curPt.x, curPt.y) <= threshold) {
                  return { drawing: d, handleIndex: -1 };
                }
                prevPt = curPt;
              }
            }
          }
        }
      }
    }
    return null;
  }

  _distanceToSegment(px, py, x1, y1, x2, y2) {
    const l2 = (x2 - x1) * (x2 - x1) + (y2 - y1) * (y2 - y1);
    if (l2 === 0) return Math.hypot(px - x1, py - y1);
    let t = ((px - x1) * (x2 - x1) + (py - y1) * (y2 - y1)) / l2;
    t = Math.max(0, Math.min(1, t));
    return Math.hypot(px - (x1 + t * (x2 - x1)), py - (y1 + t * (y2 - y1)));
  }

  // --- Rendering Loop ---

  render() {
    if (!this.container || this._destroyed) return;
    this._lastRenderTs = Date.now();
    const curDpr = window.devicePixelRatio || 1;
    if (this.canvas.width <= 0 || this.width <= 0 || this.height <= 0 || (this._lastDpr && this._lastDpr !== curDpr)) {
      const curW = Math.floor(this.container.clientWidth || 0);
      const curH = Math.floor(this.container.clientHeight || 0);
      if (curW <= 0 || curH <= 0) return;
      this.width = Math.max(50, curW);
      this.height = Math.max(50, curH);
      this._lastDpr = curDpr;
      this.canvas.width = Math.floor(this.width * curDpr);
      this.canvas.height = Math.floor(this.height * curDpr);
      this.canvas.style.width = `${this.width}px`;
      this.canvas.style.height = `${this.height}px`;
      this.ctx.setTransform(1, 0, 0, 1, 0, 0);
      this.ctx.scale(curDpr, curDpr);
    }

    const ctx = this.ctx;
    const theme = this.options.theme;
    const chartArea = this.getChartArea();
    const activeCandles = this.getActiveCandles();

    // Sync Scale Controls Auto & Log buttons state (using cached element refs)
    if (this._autoScaleBtn) this._autoScaleBtn.classList.toggle('active', !!this.autoScale);
    if (this._logScaleBtn) this._logScaleBtn.classList.toggle('active', this.options.scaleMode === 'log');

    // 1. Clear background
    ctx.fillStyle = theme.bgCanvas;
    ctx.fillRect(0, 0, this.width, this.height);

    if (activeCandles.length === 0) {
      this._renderEmptyState();
      return;
    }

    // Determine sub-pane allocations (e.g. RSI, MACD, and custom oscillator scripts)
    const { mainAreaH, layouts, subpanes } = this._computeSubpaneLayouts();
    this._lastSubpaneLayouts = layouts;
    this._lastMainAreaH = mainAreaH;
    this._lastSubpanes = subpanes;
    this._hudFrame = { nextY: 12 };

    const visRange = this.getVisibleRange();
    const priceRange = this.getPriceRange(visRange);

    // 2. Grid lines
    this._renderGrid(chartArea, mainAreaH, priceRange, visRange);

    // Reset trade handles cleanly before main-chart render
    this._tradeHandles = [];

    // Clip all main-chart layers strictly inside the main area so they never bleed into subpanes
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, chartArea.w, mainAreaH);
    ctx.clip();

    // 2b. Subtle Watermark (Symbol & Timeframe)
    this._renderWatermark(chartArea, mainAreaH);

    // 2c. Liquidity & Liquidation Map Backdrop (behind candles)
    this._renderLiquidityMapBackdrop(activeCandles, visRange, priceRange, mainAreaH);

    // 3. VPVR (Volume Profile Visible Range) Overlay
    if (this.options.showVpvr && !this.options.hideVpvr) {
      this._renderVPVR(activeCandles, visRange, priceRange, mainAreaH);
    }

    // 4. Orderbook Liquidity Walls Overlay
    if (this.options.showOrderbookWalls && !this.options.hideOrderbookWalls && this.orderbook) {
      this._renderOrderbookWalls(priceRange, mainAreaH);
    }

    // 5. Volume bars in lower section of main chart
    if (this.options.showVolume && !this.options.hideVolume) {
      this._renderVolumeBars(activeCandles, visRange, mainAreaH);
    }

    // 6. Main Price Action (Candles / Hollow / Heikin / Line)
    this._renderPriceAction(activeCandles, visRange, priceRange, mainAreaH);

    // 6b. Live Price Horizontal Dashed Line
    this._renderLivePriceLine(activeCandles, priceRange, mainAreaH, chartArea);

    // 7. Overlay Indicators (EMA, BB, VWAP, SuperTrend, Pivots)
    this._renderOverlayIndicators(activeCandles, visRange, priceRange, mainAreaH);

    // 7b. Compare Symbol Overlay
    if (this.compareSeries && this.compareSeries.length > 0) {
      this._renderCompareSeries(activeCandles, visRange, priceRange, mainAreaH);
    }

    // 8. Custom Script Plots (Overlay & Shapes)
    if (this.customScriptResults && this.customScriptResults.success && this.customScriptResults.overlay !== false) {
      this._renderCustomScriptOverlay(activeCandles, visRange, priceRange, mainAreaH);
    }

    // 9. Vector Drawings (Fibonacci, Trendlines, Zones, Long/Short RR)
    this._renderDrawings(priceRange, mainAreaH, activeCandles);

    // 10. Visual Paper Trading Lines (Entry, SL, TP)
    if (this.options.showTradeLines) {
      this._renderTradeLines(priceRange, mainAreaH);
    }

    // 10b. Strategy Backtest Trade Markers
    if (this.backtestTrades && this.backtestTrades.length > 0) {
      this._renderBacktestTrades(activeCandles, visRange, priceRange, mainAreaH);
    }

    // 11. Alerts lines
    this._renderAlertLines(priceRange, mainAreaH);

    ctx.restore();

    // 12. Sub-pane Oscillators (RSI, MACD, etc.)
    if (layouts.length > 0) {
      this._renderSubpanes(activeCandles, visRange, chartArea.w);
    }

    // 13. Price Scale & Time Scale Labels
    this._renderPriceScale(priceRange, mainAreaH);
    this._renderTimeScale(visRange, activeCandles, chartArea.w);

    // 14. Interactive Crosshair & Hover Tooltip
    if (this.crosshair.active) {
      this._renderCrosshair(chartArea, mainAreaH, priceRange, activeCandles);
    }

    // 15. Update Legend Header
    this._updateLegend(activeCandles, visRange);

    // 16. Update Subpane Headers (TradingView style on-pane action buttons & values)
    this._updateSubpaneHeaders(activeCandles);

    // 17. Update Floating Drawing Toolbar
    this._updateFloatingDrawingToolbar();

    // 18. Touch Loupe Magnifier
    if (this._touchLoupe && this._touchLoupe.active) {
      this._renderTouchLoupe();
    }
  }

  _renderTouchLoupe() {
    if (!this._touchLoupe || !this._touchLoupe.active) return;
    const ctx = this.ctx;
    const lx = this._touchLoupe.x;
    const ly = this._touchLoupe.y;
    const dpr = window.devicePixelRatio || 1;
    const r = 46;
    const loupeX = Math.max(r + 10, Math.min(this.width - r - 10, lx));
    const loupeY = Math.max(r + 10, Math.min(this.height - r - 10, ly - 75));

    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.65)';
    ctx.shadowBlur = 12;

    ctx.beginPath();
    ctx.arc(loupeX, loupeY, r, 0, Math.PI * 2);
    ctx.fillStyle = this.options.theme.bgCanvas || '#0b0e14';
    ctx.fill();
    ctx.shadowBlur = 0;

    ctx.save();
    ctx.beginPath();
    ctx.arc(loupeX, loupeY, r, 0, Math.PI * 2);
    ctx.clip();

    const srcRadius = r / 1.8;
    const sw = Math.min(this.canvas.width, (srcRadius * 2) * dpr);
    const sh = Math.min(this.canvas.height, (srcRadius * 2) * dpr);
    const sx = Math.max(0, Math.min(Math.max(0, this.canvas.width - sw), (lx - srcRadius) * dpr));
    const sy = Math.max(0, Math.min(Math.max(0, this.canvas.height - sh), (ly - srcRadius) * dpr));
    try {
      ctx.drawImage(this.canvas, sx, sy, sw, sh, loupeX - r, loupeY - r, r * 2, r * 2);
    } catch (_) {}

    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(loupeX - 12, loupeY);
    ctx.lineTo(loupeX + 12, loupeY);
    ctx.moveTo(loupeX, loupeY - 12);
    ctx.lineTo(loupeX, loupeY + 12);
    ctx.stroke();

    ctx.restore();

    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(loupeX, loupeY, r, 0, Math.PI * 2);
    ctx.stroke();

    ctx.restore();
  }

  _renderEmptyState() {
    if (this.legendEl) this.legendEl.innerHTML = '';
    this._lastLegendStructKey = '';
    this._legendBounds = null;
    if (this.subpaneHeadersContainer) this.subpaneHeadersContainer.innerHTML = '';
    this._lastSubpaneHeadersHtml = '';
    this._lastSubStructKey = '';
    if (this.floatingToolbar) this.floatingToolbar.classList.add('hidden');
    const ctx = this.ctx;
    const theme = this.options.theme || {};
    ctx.fillStyle = theme.textColor || '#64748b';
    ctx.font = '14px JetBrains Mono, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`Loading chart data for ${this.options.symbol} (${this.options.interval})...`, this.width / 2, this.height / 2);
  }

  _getPriceTickYs(mainAreaH) {
    const topPadding = 12;
    const botPadding = 16;
    const usableH = mainAreaH - topPadding - botPadding;
    const ys = [];
    if (usableH > 20) {
      const steps = Math.max(2, Math.min(6, Math.floor(usableH / 30)));
      for (let i = 0; i <= steps; i++) {
        ys.push(Math.floor(topPadding + (usableH / steps) * i));
      }
    }
    return ys;
  }

  _getTimeTickIntervalBars() {
    return Math.max(8, Math.floor(90 / Math.max(1, this.barSpacing)));
  }

  _renderGrid(chartArea, mainAreaH, priceRange, visRange) {
    const ctx = this.ctx;
    const theme = this.options.theme;

    ctx.save();
    ctx.strokeStyle = theme.gridColor;
    ctx.lineWidth = 1;
    ctx.setLineDash([2, 4]);

    // Horizontal Price grid lines (aligned identically with _renderPriceScale ticks)
    const tickYs = this._getPriceTickYs(mainAreaH);
    for (const y of tickYs) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(chartArea.w, y);
      ctx.stroke();
    }

    // Sub-pane dividing lines & interactive separator highlights
    if (this._lastSubpaneLayouts && this._lastSubpaneLayouts.length > 0 && !this.maximizedSubpaneId) {
      const seps = [this._lastMainAreaH];
      for (let s = 1; s < this._lastSubpaneLayouts.length; s++) {
        seps.push(this._lastSubpaneLayouts[s].topY);
      }

      for (let s = 0; s < seps.length; s++) {
        const sepY = seps[s];
        const isHovered = (this.hoveredSeparatorIdx === s);
        const isDragged = (this.isDraggingSubpaneSep && this.draggedSepIdx === s);

        ctx.save();
        if (isDragged || isHovered) {
          ctx.strokeStyle = '#3b82f6';
          ctx.lineWidth = 2;
          ctx.setLineDash([]);
          ctx.beginPath();
          ctx.moveTo(0, sepY);
          ctx.lineTo(chartArea.w + chartArea.priceScaleW, sepY);
          ctx.stroke();

          // Centered drag grip pill
          const gripW = 40;
          const gripH = 4;
          const gripX = Math.floor((chartArea.w - gripW) / 2);
          const gripY = sepY - Math.floor(gripH / 2);
          ctx.fillStyle = '#3b82f6';
          ctx.beginPath();
          if (typeof ctx.roundRect === 'function') {
            ctx.roundRect(gripX, gripY, gripW, gripH, 2);
          } else {
            ctx.rect(gripX, gripY, gripW, gripH);
          }
          ctx.fill();
        } else {
          ctx.strokeStyle = theme.subpaneSep || theme.borderScale || '#232936';
          ctx.lineWidth = 1;
          ctx.setLineDash([]);
          ctx.beginPath();
          ctx.moveTo(0, sepY);
          ctx.lineTo(chartArea.w, sepY);
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    // Vertical Time grid lines (aligned identically with _renderTimeScale labels)
    const intervalBars = this._getTimeTickIntervalBars();
    for (let b = visRange.start; b <= visRange.end; b++) {
      if (b % intervalBars === 0) {
        const x = Math.floor(this.barIndexToX(b));
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, chartArea.h);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  _renderWatermark(chartArea, mainAreaH) {
    const symbol = this.options.symbol;
    if (!symbol) return;
    const interval = (this.options.interval || '').toUpperCase();
    const ctx = this.ctx;
    const theme = this.options.theme;

    const cx = Math.floor(chartArea.w / 2);
    const cy = Math.floor(mainAreaH / 2);

    ctx.save();
    ctx.globalAlpha = 0.045;
    ctx.fillStyle = theme.textColor || '#94a3b8';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // Large bold symbol
    ctx.font = '800 68px "Inter", -apple-system, sans-serif';
    ctx.fillText(symbol, cx, cy - 20);

    // Timeframe sub-text
    if (interval) {
      ctx.font = '700 30px "JetBrains Mono", monospace';
      ctx.fillText(interval, cx, cy + 32);
    }
    ctx.restore();
  }

  _renderLivePriceLine(activeCandles, priceRange, mainAreaH, chartArea) {
    if (!activeCandles || activeCandles.length === 0) return;
    const last = activeCandles[activeCandles.length - 1];
    if (!last || typeof last.close !== 'number') return;

    const y = Math.floor(this.priceToY(last.close, priceRange, mainAreaH));
    if (y < 0 || y > mainAreaH) return;

    const ctx = this.ctx;
    const theme = this.options.theme;
    const isBull = last.close >= last.open;
    const color = isBull ? (theme.bullCandle || '#10b981') : (theme.bearCandle || '#ef4444');

    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    ctx.globalAlpha = 0.6;
    ctx.beginPath();
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(chartArea.w, y + 0.5);
    ctx.stroke();
    ctx.restore();
  }

  _ensureIndicatorCache(candles) {
    const last = candles[candles.length - 1];
    const key = `${this.options.symbol}_${this.options.interval}_${candles.length}_${last?.time}_${last?.high}_${last?.low}_${last?.close}_${last?.volume}_${this.options.renkoBoxSize || ''}`;
    if (this._indCache.key !== key) {
      this._indCache = {
        key,
        closes: null,
        overlays: new Map(),
        subpanes: new Map(),
        heikin: null,
        renko: null,
        linebreak: null,
        vpvr: null,
        vpvrKey: ''
      };
    }
    if (!this._indCache.closes) {
      this._indCache.closes = IndicatorsEngine.getCloses(candles);
    }
    return this._indCache;
  }

  _getMtfCandles(symbol, higherTF) {
    if (typeof window !== 'undefined' && typeof window.getHigherTfCandlesSync === 'function') {
      return window.getHigherTfCandlesSync(symbol, higherTF, () => {
        if (!this._destroyed) this.scheduleRender();
      });
    }
    return null;
  }

  _renderVPVR(candles, visRange, priceRange, areaH) {
    const vpvrKey = `${visRange.start}_${visRange.end}_${candles[visRange.start]?.time}_${candles[visRange.end]?.time}`;
    let vpvr = this._indCache && this._indCache.vpvrKey === vpvrKey ? this._indCache.vpvr : null;
    if (!vpvr) {
      const visCandles = candles.slice(visRange.start, visRange.end + 1);
      if (visCandles.length < 5) return;
      vpvr = IndicatorsEngine.computeVPVR(visCandles, 32);
      if (!vpvr) return;
      if (this._indCache) {
        this._indCache.vpvr = vpvr;
        this._indCache.vpvrKey = vpvrKey;
      }
    }

    const ctx = this.ctx;
    const chartW = this.getChartArea().w;
    const maxBarW = Math.min(140, chartW * 0.20);
    const theme = this.options.theme;

    ctx.save();
    for (const bin of vpvr.bins) {
      if (bin.totalVol <= 0) continue;
      const yTop = this.priceToY(bin.high, priceRange, areaH);
      const yBot = this.priceToY(bin.low, priceRange, areaH);
      const h = Math.max(1.5, yBot - yTop);
      const wTotal = (bin.totalVol / vpvr.maxBinVol) * maxBarW;
      const wBull = (bin.bullVol / bin.totalVol) * wTotal;
      const wBear = wTotal - wBull;

      const startX = chartW - wTotal - 4;

      // Bull volume
      ctx.fillStyle = theme.vpvrBull;
      ctx.fillRect(startX, yTop, wBull, h);

      // Bear volume
      ctx.fillStyle = theme.vpvrBear;
      ctx.fillRect(startX + wBull, yTop, wBear, h);
    }

    // Value Area lines (VAH & VAL 70%)
    if (vpvr.vah !== undefined && vpvr.val !== undefined) {
      const vahY = this.priceToY(vpvr.vah, priceRange, areaH);
      const valY = this.priceToY(vpvr.val, priceRange, areaH);
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.0;
      ctx.setLineDash([3, 3]);

      if (vahY >= 0 && vahY <= areaH) {
        ctx.beginPath();
        ctx.moveTo(chartW - maxBarW - 10, vahY);
        ctx.lineTo(chartW, vahY);
        ctx.stroke();
        ctx.fillStyle = '#38bdf8';
        ctx.font = '9px JetBrains Mono, monospace';
        ctx.fillText('VAH', chartW - maxBarW - 36, vahY + 3);
      }

      if (valY >= 0 && valY <= areaH) {
        ctx.beginPath();
        ctx.moveTo(chartW - maxBarW - 10, valY);
        ctx.lineTo(chartW, valY);
        ctx.stroke();
        ctx.fillStyle = '#38bdf8';
        ctx.font = '9px JetBrains Mono, monospace';
        ctx.fillText('VAL', chartW - maxBarW - 36, valY + 3);
      }
    }

    // POC (Point of Control) line
    const pocY = this.priceToY(vpvr.pocPrice, priceRange, areaH);
    if (pocY >= 0 && pocY <= areaH) {
      ctx.strokeStyle = theme.pocColor;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(chartW - maxBarW - 20, pocY);
      ctx.lineTo(chartW, pocY);
      ctx.stroke();

      if (chartW > 220) {
        ctx.fillStyle = theme.pocColor;
        ctx.font = '10px JetBrains Mono, monospace';
        ctx.textAlign = 'left';
        ctx.fillText('POC', chartW - maxBarW - 46, pocY + 3);
      }
    }

    ctx.restore();
  }

  _renderOrderbookWalls(priceRange, areaH) {
    if (!this.orderbook) return;
    const ctx = this.ctx;
    const chartArea = this.getChartArea();
    const chartW = chartArea.w;
    const span = priceRange.max - priceRange.min;
    if (span <= 0 || areaH <= 20) return;

    // Cap bar width to keep it clear of the candle area
    const maxWallW = Math.min(86, Math.floor(chartW * 0.2));

    ctx.save();

    // Cluster deep spot + futures levels into visible vertical pixel bands (~14px each)
    const bandPx = 14;
    const numBands = Math.max(6, Math.floor(areaH / bandPx));
    const obCacheKey = `${this._orderbookVersion || 0}_${priceRange.min.toPrecision(7)}_${priceRange.max.toPrecision(7)}_${numBands}`;
    let cachedOb = this._obWallsCacheKey === obCacheKey ? this._obWallsCached : null;
    if (!cachedOb) {
      const bucketPrice = span / numBands;
      const buckets = new Map();

      const addLevel = (price, qty, type) => {
        if (!Number.isFinite(price) || !Number.isFinite(qty) || qty <= 0) return;
        if (price < priceRange.min || price > priceRange.max) return;
        const usd = price * qty;
        if (usd <= 0) return;
        const bandIdx = Math.min(numBands - 1, Math.max(0, Math.floor((price - priceRange.min) / bucketPrice)));
        const key = `${type}:${bandIdx}`;
        let entry = buckets.get(key);
        if (!entry) {
          entry = {
            type,
            usd: 0,
            bestLevelUsd: 0,
            price,
            color: type === 'BID' ? '#10b981' : '#ef4444',
            bg: type === 'BID' ? 'rgba(16, 185, 129, 0.30)' : 'rgba(239, 68, 68, 0.30)'
          };
          buckets.set(key, entry);
        }
        entry.usd += usd;
        if (usd > entry.bestLevelUsd) {
          entry.bestLevelUsd = usd;
          entry.price = price;
        }
      };

      const spotBids = this.orderbook.bids || [];
      const spotAsks = this.orderbook.asks || [];
      const spotBestBid = spotBids.length > 0 ? spotBids[0][0] : 0;
      const spotBestAsk = spotAsks.length > 0 ? spotAsks[0][0] : 0;
      const spotMid = (spotBestBid > 0 && spotBestAsk > 0)
        ? (spotBestBid + spotBestAsk) / 2
        : (spotBestBid || spotBestAsk || this.orderbook.midPrice || 0);

      if (spotBids.length > 0 || spotAsks.length > 0) {
        for (const b of spotBids) addLevel(b[0], b[1], 'BID');
        for (const a of spotAsks) addLevel(a[0], a[1], 'ASK');
      } else {
        for (const w of (this.orderbook.bidWalls || [])) addLevel(w.price, w.qty || (w.usd / Math.max(1e-8, w.price)), 'BID');
        for (const w of (this.orderbook.askWalls || [])) addLevel(w.price, w.qty || (w.usd / Math.max(1e-8, w.price)), 'ASK');
      }

      const fut = this.orderbook.futuresWalls;
      if (fut) {
        const fBids = fut.bids || [];
        const fAsks = fut.asks || [];
        const futBestBid = fBids.length > 0 ? fBids[0][0] : 0;
        const futBestAsk = fAsks.length > 0 ? fAsks[0][0] : 0;
        const futMid = (futBestBid > 0 && futBestAsk > 0) ? (futBestBid + futBestAsk) / 2 : (futBestBid || futBestAsk || 0);
        const basis = (spotMid > 0 && futMid > 0) ? (spotMid - futMid) : 0;

        if (fBids.length > 0 || fAsks.length > 0) {
          for (const b of fBids) {
            let p = b[0] + basis;
            if (spotBestAsk > 0 && p >= spotBestAsk) p = spotBestBid > 0 ? spotBestBid : spotBestAsk * 0.9999;
            addLevel(p, b[1], 'BID');
          }
          for (const a of fAsks) {
            let p = a[0] + basis;
            if (spotBestBid > 0 && p <= spotBestBid) p = spotBestAsk > 0 ? spotBestAsk : spotBestBid * 1.0001;
            addLevel(p, a[1], 'ASK');
          }
        } else {
          for (const w of (fut.bidWalls || [])) addLevel(w.price + basis, w.qty || (w.usd / Math.max(1e-8, w.price)), 'BID');
          for (const w of (fut.askWalls || [])) addLevel(w.price + basis, w.qty || (w.usd / Math.max(1e-8, w.price)), 'ASK');
        }
      }

      const candidates = Array.from(buckets.values());
      candidates.sort((a, b) => b.usd - a.usd);
      const topWalls = candidates.slice(0, 10);
      cachedOb = {
        topWalls,
        spotMid,
        maxCandidateUsd: topWalls.length > 0 ? Math.max(1000, ...topWalls.map(w => w.usd)) : 1000
      };
      this._obWallsCacheKey = obCacheKey;
      this._obWallsCached = cachedOb;
    }

    const { topWalls, spotMid, maxCandidateUsd } = cachedOb;
    if (!topWalls || topWalls.length === 0) {
      ctx.restore();
      return;
    }
    const midY = spotMid > 0 ? Math.floor(this.priceToY(spotMid, priceRange, areaH)) : null;

    const wallsWithY = topWalls.map(w => {
      const rawY = Math.floor(this.priceToY(w.price, priceRange, areaH));
      let y = rawY;
      if (midY !== null) {
        y = w.type === 'ASK' ? Math.min(rawY, midY - 7) : Math.max(rawY, midY + 7);
      }
      return { ...w, y };
    }).sort((a, b) => a.y - b.y);

    const renderedLabelYs = [];
    const minLabelSpacing = 14;

    const formatWallUsd = (usd) => {
      if (usd >= 1e6) return `$${(usd / 1e6).toFixed(2)}M`;
      if (usd >= 1e3) return `$${(usd / 1e3).toFixed(0)}k`;
      return `$${Math.round(usd)}`;
    };

    for (const w of wallsWithY) {
      if (w.y < 6 || w.y > areaH - 6) continue;
      const wPx = Math.max(14, Math.min(maxWallW, Math.floor((w.usd / maxCandidateUsd) * maxWallW)));
      const startX = chartW - wPx;

      ctx.fillStyle = w.bg;
      ctx.fillRect(startX, w.y - 3, wPx, 6);

      const overlaps = renderedLabelYs.some(prevY => Math.abs(w.y - prevY) < minLabelSpacing);
      if (!overlaps && chartW > 160) {
        renderedLabelYs.push(w.y);
        ctx.fillStyle = w.color;
        ctx.font = '9px JetBrains Mono, monospace';
        ctx.textAlign = 'right';
        ctx.fillText(`${w.type} ${formatWallUsd(w.usd)}`, startX - 4, w.y + 3);
      }
    }

    ctx.restore();
  }

  _renderVolumeBars(candles, visRange, areaH) {
    const ctx = this.ctx;
    const theme = this.options.theme || {};
    const volAreaH = Math.min(70, areaH * 0.2);
    let maxVol = 0;
    for (let i = visRange.start; i <= visRange.end; i++) {
      if (candles[i] && candles[i].volume > maxVol) maxVol = candles[i].volume;
    }
    if (maxVol <= 0) return;

    const bullVolColor = this._colorWithAlpha(theme.bullCandle || '#10b981', 0.22);
    const bearVolColor = this._colorWithAlpha(theme.bearCandle || '#ef4444', 0.22);

    ctx.save();
    for (let i = visRange.start; i <= visRange.end; i++) {
      const c = candles[i];
      if (!c) continue;
      const x = this.barIndexToX(i);
      const vH = (c.volume / maxVol) * volAreaH;
      const isBull = c.close >= c.open;
      ctx.fillStyle = isBull ? bullVolColor : bearVolColor;
      ctx.fillRect(Math.floor(x - this.barWidth / 2), areaH - vH, this.barWidth, vH);
    }
    ctx.restore();
  }

  _renderPriceAction(candles, visRange, priceRange, areaH) {
    const ctx = this.ctx;
    const theme = this.options.theme;
    const type = this.options.chartType;
    const cache = this._ensureIndicatorCache(candles);

    // Convert candles if Heikin-Ashi, Renko or Line Break
    let renderBars = candles;
    if (type === 'heikin') {
      if (!cache.heikin) cache.heikin = this._computeHeikinAshi(candles);
      renderBars = cache.heikin;
    } else if (type === 'renko') {
      if (!cache.renko) cache.renko = this._computeRenko(candles, this.options.renkoBoxSize);
      renderBars = cache.renko;
    } else if (type === 'linebreak') {
      if (!cache.linebreak) cache.linebreak = this._computeLineBreak(candles);
      renderBars = cache.linebreak;
    }

    if (type === 'renko' || type === 'linebreak') {
      ctx.save();
      const offset = candles.length - renderBars.length;
      for (let i = visRange.start; i <= visRange.end; i++) {
        const brickIdx = i - offset;
        if (brickIdx < 0 || brickIdx >= renderBars.length) continue;
        const c = renderBars[brickIdx];
        if (!c) continue;
        const x = Math.floor(this.barIndexToX(i));
        const yOpen = Math.floor(this.priceToY(c.open, priceRange, areaH));
        const yClose = Math.floor(this.priceToY(c.close, priceRange, areaH));
        const isBull = c.isBull !== undefined ? c.isBull : c.close >= c.open;
        const candleColor = isBull ? theme.bullCandle : theme.bearCandle;
        const bodyTop = Math.min(yOpen, yClose);
        const bodyHeight = Math.max(2, Math.abs(yClose - yOpen));
        const halfW = this.barWidth / 2;

        ctx.fillStyle = candleColor;
        ctx.fillRect(x - halfW, bodyTop, this.barWidth, bodyHeight);
        ctx.strokeStyle = this._colorWithAlpha(candleColor, 0.5);
        ctx.lineWidth = 1;
        ctx.strokeRect(x - halfW, bodyTop, this.barWidth, bodyHeight);
      }
      ctx.restore();
      return;
    }

    if (type === 'line' || type === 'area') {
      ctx.save();
      ctx.beginPath();
      let started = false;
      let firstX = 0;
      let lastX = 0;
      for (let i = visRange.start; i <= visRange.end; i++) {
        const c = renderBars[i];
        if (!c || c.close === null || c.close === undefined || isNaN(c.close)) continue;
        const x = this.barIndexToX(i);
        const y = this.priceToY(c.close, priceRange, areaH);
        if (!started) {
          firstX = x;
          ctx.moveTo(x, y);
          started = true;
        } else {
          ctx.lineTo(x, y);
        }
        lastX = x;
      }
      ctx.strokeStyle = '#3b82f6';
      ctx.lineWidth = 2;
      if (started) ctx.stroke();

      if (type === 'area' && started) {
        ctx.lineTo(lastX, areaH);
        ctx.lineTo(firstX, areaH);
        ctx.closePath();
        const grad = ctx.createLinearGradient(0, 0, 0, areaH);
        grad.addColorStop(0, 'rgba(59, 130, 246, 0.35)');
        grad.addColorStop(1, 'rgba(59, 130, 246, 0.0)');
        ctx.fillStyle = grad;
        ctx.fill();
      }
      ctx.restore();
      return;
    }

    // Candlesticks (Standard or Hollow)
    ctx.save();
    for (let i = visRange.start; i <= visRange.end; i++) {
      const c = renderBars[i];
      if (!c) continue;

      const x = Math.floor(this.barIndexToX(i));
      const yOpen = Math.floor(this.priceToY(c.open, priceRange, areaH));
      const yClose = Math.floor(this.priceToY(c.close, priceRange, areaH));
      const yHigh = Math.floor(this.priceToY(c.high, priceRange, areaH));
      const yLow = Math.floor(this.priceToY(c.low, priceRange, areaH));

      const isBull = c.close >= c.open;
      const candleColor = isBull ? theme.bullCandle : theme.bearCandle;
      const wickColor = isBull ? theme.bullWick : theme.bearWick;

      // Wick
      ctx.strokeStyle = wickColor;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(x, yHigh);
      ctx.lineTo(x, yLow);
      ctx.stroke();

      // Body
      const bodyTop = Math.min(yOpen, yClose);
      const bodyHeight = Math.max(1.5, Math.abs(yClose - yOpen));
      const halfW = this.barWidth / 2;

      if (type === 'hollow' && isBull) {
        ctx.fillStyle = theme.bgCanvas;
        ctx.fillRect(x - halfW, bodyTop, this.barWidth, bodyHeight);
        ctx.strokeStyle = candleColor;
        ctx.lineWidth = 1.4;
        ctx.strokeRect(x - halfW, bodyTop, this.barWidth, bodyHeight);
      } else {
        ctx.fillStyle = candleColor;
        ctx.fillRect(x - halfW, bodyTop, this.barWidth, bodyHeight);
      }
    }
    ctx.restore();
  }

  _computeHeikinAshi(candles) {
    const ha = [];
    for (let i = 0; i < candles.length; i++) {
      const c = candles[i];
      const haClose = (c.open + c.high + c.low + c.close) / 4;
      const haOpen = i === 0 ? (c.open + c.close) / 2 : (ha[i - 1].open + ha[i - 1].close) / 2;
      const haHigh = Math.max(c.high, haOpen, haClose);
      const haLow = Math.min(c.low, haOpen, haClose);
      ha.push({ time: c.time, open: haOpen, high: haHigh, low: haLow, close: haClose, volume: c.volume });
    }
    return ha;
  }

  _computeRenko(candles, boxSize = null) {
    if (!candles || candles.length === 0) return [];
    if (!boxSize || boxSize <= 0) {
      const lastC = candles[candles.length - 1]?.close || 0;
      boxSize = (lastC > 1000) ? Math.round(lastC * 0.005) : (lastC * 0.008);
    }
    if (!Number.isFinite(boxSize) || boxSize <= 0) {
      boxSize = 0.01;
    }
    const bricks = [];
    let prevBottom = Math.floor(candles[0].close / boxSize) * boxSize;
    let prevTop = prevBottom + boxSize;

    for (let i = 0; i < candles.length; i++) {
      const c = candles[i];
      const p = c.close;
      if (p >= prevTop + boxSize) {
        const count = Math.min(100, Math.floor((p - prevTop) / boxSize));
        for (let b = 0; b < count; b++) {
          const open = prevTop;
          const close = prevTop + boxSize;
          bricks.push({ time: c.time, open, close, high: close, low: open, isBull: true });
          prevBottom = open;
          prevTop = close;
        }
      } else if (p <= prevBottom - boxSize) {
        const count = Math.min(100, Math.floor((prevBottom - p) / boxSize));
        for (let b = 0; b < count; b++) {
          const open = prevBottom;
          const close = prevBottom - boxSize;
          bricks.push({ time: c.time, open, close, high: open, low: close, isBull: false });
          prevTop = open;
          prevBottom = close;
        }
      }
    }
    return bricks.length > 0 ? bricks : candles;
  }

  _computeLineBreak(candles, lineCount = 3) {
    if (!candles || candles.length === 0) return [];
    const lines = [];
    lines.push({
      time: candles[0].time,
      open: candles[0].open,
      close: candles[0].close,
      high: Math.max(candles[0].open, candles[0].close),
      low: Math.min(candles[0].open, candles[0].close),
      isBull: candles[0].close >= candles[0].open
    });

    for (let i = 1; i < candles.length; i++) {
      const c = candles[i];
      const last = lines[lines.length - 1];
      if (last.isBull) {
        if (c.close > last.close) {
          lines.push({ time: c.time, open: last.close, close: c.close, high: c.close, low: last.close, isBull: true });
        } else {
          const lookback = Math.min(lines.length, lineCount);
          let lowestLow = Infinity;
          for (let k = lines.length - lookback; k < lines.length; k++) {
            if (lines[k].low < lowestLow) lowestLow = lines[k].low;
          }
          if (c.close < lowestLow) {
            lines.push({ time: c.time, open: last.low, close: c.close, high: last.low, low: c.close, isBull: false });
          }
        }
      } else {
        if (c.close < last.close) {
          lines.push({ time: c.time, open: last.close, close: c.close, high: last.close, low: c.close, isBull: false });
        } else {
          const lookback = Math.min(lines.length, lineCount);
          let highestHigh = -Infinity;
          for (let k = lines.length - lookback; k < lines.length; k++) {
            if (lines[k].high > highestHigh) highestHigh = lines[k].high;
          }
          if (c.close > highestHigh) {
            lines.push({ time: c.time, open: last.high, close: c.close, high: c.close, low: last.high, isBull: true });
          }
        }
      }
    }
    return lines.length > 0 ? lines : candles;
  }

  _renderCompareSeries(activeCandles, visRange, priceRange, areaH) {
    if (!this.compareSeries || this.compareSeries.length === 0 || !activeCandles || activeCandles.length === 0) return;
    const ctx = this.ctx;
    const chartW = this.getChartArea().w;

    ctx.save();
    for (const cs of this.compareSeries) {
      if (!Array.isArray(cs.candles) || cs.candles.length === 0) continue;
      const csCandles = cs.candles;
      if (!cs._timeMap || cs._timeMapRef !== csCandles || cs._timeMapLen !== csCandles.length) {
        const tm = new Map();
        for (const c of csCandles) {
          if (c && c.time !== undefined) tm.set(c.time, c);
        }
        cs._timeMap = tm;
        cs._timeMapRef = csCandles;
        cs._timeMapLen = csCandles.length;
      }
      const csTimeMap = cs._timeMap;
      const vStart = Math.max(0, Math.min(visRange.start, activeCandles.length - 1));
      const baseMainClose = activeCandles[vStart]?.close || 1;
      const startTime = activeCandles[vStart]?.time;
      let baseCsCandle = startTime !== undefined ? csTimeMap.get(startTime) : null;
      if (!baseCsCandle) {
        for (let idx = vStart; idx <= visRange.end && idx < activeCandles.length; idx++) {
          const t = activeCandles[idx]?.time;
          if (t !== undefined && csTimeMap.has(t)) {
            baseCsCandle = csTimeMap.get(t);
            break;
          }
        }
      }
      const csBaseClose = (baseCsCandle ? baseCsCandle.close : csCandles[0].close) || 1;

      const color = typeof cs.color === 'string' ? cs.color : (cs.color?.color || '#f59e0b');
      const lineWidth = typeof cs.color === 'object' ? (cs.color.lineWidth || 2.0) : (cs.lineWidth || 2.0);

      ctx.strokeStyle = color;
      ctx.lineWidth = lineWidth;
      ctx.beginPath();
      let started = false;
      let lastX = 0, lastY = 0, lastPct = 0;

      for (let i = visRange.start; i <= visRange.end; i++) {
        const activeC = activeCandles[i];
        if (!activeC) continue;
        const matchedCs = activeC.time !== undefined ? csTimeMap.get(activeC.time) : csCandles[i];
        if (!matchedCs) continue;
        const pctChg = ((matchedCs.close - csBaseClose) / csBaseClose);
        const equivPrice = baseMainClose * (1 + pctChg);
        const x = this.barIndexToX(i);
        const y = this.priceToY(equivPrice, priceRange, areaH);
        if (!started) { ctx.moveTo(x, y); started = true; } else { ctx.lineTo(x, y); }
        lastX = x; lastY = y; lastPct = pctChg * 100;
      }
      ctx.stroke();

      if (started) {
        ctx.fillStyle = color;
        ctx.font = 'bold 10px JetBrains Mono, monospace';
        const sign = lastPct >= 0 ? '+' : '';
        ctx.fillText(`${cs.symbol} (${sign}${lastPct.toFixed(1)}%)`, Math.min(chartW - 95, lastX + 6), lastY + 3);
      }
    }
    ctx.restore();
  }

  addCompareSeries(symbol, candles, colorOrOptions = '#f59e0b') {
    this.removeCompareSeries(symbol);
    const color = typeof colorOrOptions === 'string' ? colorOrOptions : (colorOrOptions?.color || '#f59e0b');
    const lineWidth = typeof colorOrOptions === 'object' ? (colorOrOptions?.lineWidth || 2.0) : 2.0;
    this.compareSeries.push({ symbol: symbol.toUpperCase(), candles, color, lineWidth });
    this.render();
  }

  removeCompareSeries(symbol) {
    this.compareSeries = this.compareSeries.filter(c => c.symbol !== symbol.toUpperCase());
    this.render();
  }

  clearCompareSeries() {
    this.compareSeries = [];
    this.render();
  }

  _renderOverlayIndicators(candles, visRange, priceRange, areaH) {
    const cache = this._ensureIndicatorCache(candles);
    const closes = cache.closes;

    for (const ind of this.indicators) {
      if (!ind.enabled || ind.hidden) continue;
      const isMainOverlayProj = ind.overlay !== false ||
        ['SENTIMENT_EXTREME', 'CVD_ABSORPTION', 'VOL_SQUEEZE', 'MC_B'].includes(ind.type);
      if (!isMainOverlayProj) continue;
      const params = ind.params || {};
      const indKey = this._getIndParamKey(ind);

      if (ind.type === 'EMA' || ind.type === 'SMA') {
        let line = cache.overlays.get(indKey);
        if (!line) {
          line = ind.type === 'EMA' ? IndicatorsEngine.ema(closes, params.length || 20) : IndicatorsEngine.sma(closes, params.length || 20);
          cache.overlays.set(indKey, line);
        }
        this._drawLineSeries(line, visRange, priceRange, areaH, params.color || '#3b82f6', params.width || 1.8);
      } else if (ind.type === 'EMA_CROSS') {
        const fastPeriod = params.fast || 21;
        const slowPeriod = params.slow || 55;
        let crossData = cache.overlays.get(indKey);
        if (!crossData) {
          const fast = IndicatorsEngine.ema(closes, fastPeriod);
          const slow = IndicatorsEngine.ema(closes, slowPeriod);
          crossData = { fast, slow };
          cache.overlays.set(indKey, crossData);
        }
        if (!candles || candles.length === 0) continue;

        this._drawLineSeries(crossData.fast, visRange, priceRange, areaH, '#38bdf8', 2.0);
        this._drawLineSeries(crossData.slow, visRange, priceRange, areaH, '#f59e0b', 2.0);

        const ctx = this.ctx;
        ctx.save();
        for (let i = Math.max(1, visRange.start); i <= visRange.end; i++) {
          if (i >= candles.length) continue;
          const f = crossData.fast[i], fPrev = crossData.fast[i - 1];
          const s = crossData.slow[i], sPrev = crossData.slow[i - 1];
          if (f === null || fPrev === null || s === null || sPrev === null || isNaN(f) || isNaN(fPrev) || isNaN(s) || isNaN(sPrev)) continue;

          const isBuy = f > s && fPrev <= sPrev;
          const isSell = f < s && fPrev >= sPrev;
          if (!isBuy && !isSell) continue;

          const c = candles[i];
          if (!c) continue;
          const x = this.barIndexToX(i);
          const color = isBuy ? '#22c55e' : '#ef4444';
          const text = isBuy ? 'BUY' : 'SELL';
          const isAbove = isSell;

          const y = this.priceToY(isAbove ? c.high : c.low, priceRange, areaH);
          const targetY = isAbove ? y - 16 : y + 16;

          ctx.fillStyle = color;
          ctx.beginPath();
          if (isAbove) {
            ctx.moveTo(x, targetY + 6);
            ctx.lineTo(x - 5, targetY - 4);
            ctx.lineTo(x + 5, targetY - 4);
          } else {
            ctx.moveTo(x, targetY - 6);
            ctx.lineTo(x - 5, targetY + 4);
            ctx.lineTo(x + 5, targetY + 4);
          }
          ctx.closePath();
          ctx.fill();

          ctx.font = '9px JetBrains Mono, monospace';
          ctx.textAlign = 'center';
          ctx.fillText(text, x, isAbove ? targetY - 8 : targetY + 16);
        }
        ctx.restore();
      } else if (ind.type === 'BB') {
        let bb = cache.overlays.get(indKey);
        if (!bb) {
          bb = IndicatorsEngine.bollingerBands(closes, params.length || 20, params.mult || 2.0);
          cache.overlays.set(indKey, bb);
        }
        this._drawLineSeries(bb.middle, visRange, priceRange, areaH, params.color || '#06b6d4', 1.5);
        this._drawLineSeries(bb.upper, visRange, priceRange, areaH, params.color || '#06b6d4', 1.2, true);
        this._drawLineSeries(bb.lower, visRange, priceRange, areaH, params.color || '#06b6d4', 1.2, true);
        this._fillBandSeries(bb.upper, bb.lower, visRange, priceRange, areaH, 'rgba(6, 182, 212, 0.08)');
      } else if (ind.type === 'VWAP') {
        let v = cache.overlays.get(indKey);
        if (!v) {
          v = IndicatorsEngine.vwap(candles);
          cache.overlays.set(indKey, v);
        }
        this._drawLineSeries(v, visRange, priceRange, areaH, params.color || '#ec4899', params.width || 1.8);
      } else if (ind.type === 'SUPERTREND') {
        let st = cache.overlays.get(indKey);
        if (!st) {
          st = IndicatorsEngine.supertrend(candles, params.atrPeriod || 10, params.factor || 3.0);
          cache.overlays.set(indKey, st);
        }
        this._drawSupertrendSeries(st, visRange, priceRange, areaH);
      } else if (ind.type === 'PIVOTS') {
        let pivots = cache.overlays.get(indKey);
        if (!pivots) {
          pivots = IndicatorsEngine.pivotPoints(candles, params.leftBars || 8, params.rightBars || 8);
          cache.overlays.set(indKey, pivots);
        }
        this._drawPivotPoints(pivots, visRange, priceRange, areaH);
      } else if (ind.type === 'WMA') {
        let line = cache.overlays.get(indKey);
        if (!line) {
          line = IndicatorsEngine.wma(closes, params.length || 20);
          cache.overlays.set(indKey, line);
        }
        this._drawLineSeries(line, visRange, priceRange, areaH, params.color || '#8b5cf6', params.width || 1.8);
      } else if (ind.type === 'HMA') {
        let line = cache.overlays.get(indKey);
        if (!line) {
          line = IndicatorsEngine.hma(closes, params.length || 9);
          cache.overlays.set(indKey, line);
        }
        this._drawLineSeries(line, visRange, priceRange, areaH, params.color || '#00e5ff', params.width || 2.0);
      } else if (ind.type === 'SAR') {
        let sarData = cache.overlays.get(indKey);
        if (!sarData) {
          sarData = IndicatorsEngine.parabolicSar(candles, params.step || 0.02, params.maxStep || 0.20);
          cache.overlays.set(indKey, sarData);
        }
        this._drawParabolicSar(sarData, visRange, priceRange, areaH);
      } else if (ind.type === 'KELTNER') {
        let kc = cache.overlays.get(indKey);
        if (!kc) {
          kc = IndicatorsEngine.keltnerChannels(candles, _readParam(params, ["length", "period"], 20), _readParam(params, ["mult"], 1.5), _readParam(params, ["atrPeriod"], 10));
          cache.overlays.set(indKey, kc);
        }
        this._drawLineSeries(kc.middle, visRange, priceRange, areaH, params.color || '#38bdf8', 1.5);
        this._drawLineSeries(kc.upper, visRange, priceRange, areaH, params.color || '#38bdf8', 1.2, true);
        this._drawLineSeries(kc.lower, visRange, priceRange, areaH, params.color || '#38bdf8', 1.2, true);
        this._fillBandSeries(kc.upper, kc.lower, visRange, priceRange, areaH, 'rgba(56, 189, 248, 0.08)');
      } else if (ind.type === 'DONCHIAN') {
        let dc = cache.overlays.get(indKey);
        if (!dc) {
          dc = IndicatorsEngine.donchianChannels(candles, params.length || 20);
          cache.overlays.set(indKey, dc);
        }
        this._drawLineSeries(dc.middle, visRange, priceRange, areaH, params.color || '#f59e0b', 1.5);
        this._drawLineSeries(dc.upper, visRange, priceRange, areaH, params.color || '#f59e0b', 1.2, true);
        this._drawLineSeries(dc.lower, visRange, priceRange, areaH, params.color || '#f59e0b', 1.2, true);
        this._fillBandSeries(dc.upper, dc.lower, visRange, priceRange, areaH, 'rgba(245, 158, 11, 0.08)');
      } else if (ind.type === 'GAUSSIAN') {
        let gc = cache.overlays.get(indKey);
        if (!gc) {
          gc = IndicatorsEngine.gaussianChannel(
            candles,
            _readParam(params, ["period", "length"], 144),
            params.poles || 4,
            params.mult || 1.414,
            params.lagMode || false,
            params.fastResponse || false
          );
          cache.overlays.set(indKey, gc);
        }
        this._drawGaussianChannel(gc, visRange, priceRange, areaH, params);
      } else if (ind.type === 'ICHIMOKU') {
        let ichi = cache.overlays.get(indKey);
        if (!ichi) {
          ichi = IndicatorsEngine.ichimoku(candles, _readParam(params, ["conversionPeriods", "convPeriod"], 9), _readParam(params, ["basePeriods", "basePeriod"], 26), _readParam(params, ["spanPeriods", "spanBPeriod"], 52), _readParam(params, ["displacement"], 26));
          cache.overlays.set(indKey, ichi);
        }
        const disp = ichi.displacement || 26;
        this._drawLineSeries(ichi.conversion || ichi.tenkan, visRange, priceRange, areaH, params.convColor || '#3b82f6', 1.4);
        this._drawLineSeries(ichi.base || ichi.kijun, visRange, priceRange, areaH, params.baseColor || '#ef4444', 1.4);
        this._drawLineSeries(ichi.lagging, visRange, priceRange, areaH, params.lagColor || '#10b981', 1.2, false, 0);
        this._drawLineSeries(ichi.spanA, visRange, priceRange, areaH, '#10b981', 1.0, true, disp);
        this._drawLineSeries(ichi.spanB, visRange, priceRange, areaH, '#ef4444', 1.0, true, disp);
        this._fillIchimokuCloud(ichi.spanA, ichi.spanB, visRange, priceRange, areaH, disp);
      } else if (ind.type === 'HALVING_PROFIT') {
        let hp = cache.overlays.get(indKey);
        if (!hp) {
          hp = IndicatorsEngine.calculateHalvingProfit(candles, params);
          cache.overlays.set(indKey, hp);
        }
        if (hp && hp.success) {
          this._renderCustomScriptOverlayData(hp, candles, visRange, priceRange, areaH);
        }
      } else if (ind.type === 'MTF_EMA') {
        const higherTF = params.higherTF || '1h';
        const period = params.period || params.length || 50;
        const htfCandles = this._getMtfCandles(this.options.symbol, higherTF);
        if (htfCandles && htfCandles.length > 0) {
          const mtfKey = `${indKey}_${htfCandles.length}_${htfCandles[htfCandles.length - 1].close}`;
          let line = cache.overlays.get(mtfKey);
          if (!line) {
            line = IndicatorsEngine.calculateMtfEma(candles, htfCandles, period, higherTF);
            cache.overlays.set(mtfKey, line);
          }
          if (line) {
            this._drawLineSeries(line, visRange, priceRange, areaH, params.color || '#f59e0b', params.width || 2.0, false, 0, true);
          }
        }
      } else if (ind.type === 'SENTIMENT_EXTREME' && ind.params?.showOnMainChart !== false) {
        this._drawSentimentExtremeOverlay(candles, visRange, priceRange, areaH, ind);
      } else if (ind.type === 'APEX_CYCLE') {
        let apex = cache.overlays.get(indKey);
        if (!apex) {
          apex = IndicatorsEngine.calculateApexCycle(candles, params);
          cache.overlays.set(indKey, apex);
        }
        this._drawApexCycleOverlay(apex, candles, visRange, priceRange, areaH);
      } else if (ind.type === 'BTC_MACD_TRAIL' || ind.type === 'BTC_OBV_TREND' || ind.type === 'BTC_SMA50_CROSS') {
        const strat = this._ensureBtcStrategyOverlay(ind, candles, cache, indKey);
        if (strat && strat.success) {
          this._drawBtcStrategyOverlay(strat, candles, visRange, priceRange, areaH);
        }
      } else if (ind.type === 'BUFFETT_VALUE') {
        const bv = this._ensureBuffettValueOverlay(ind, candles, cache, indKey);
        if (bv) {
          this._drawBuffettValueOverlay(bv, candles, visRange, priceRange, areaH);
        }
      } else if (ind.type === 'LIQUIDITY_MAP') {
        const liq = this._ensureLiquidityMap(ind, candles);
        if (liq && liq.success) {
          this._drawLiquidityMapOverlay(liq, candles, visRange, priceRange, areaH);
        }
      } else if (ind.type === 'EMA21_DIV') {
        let esd = cache.overlays.get(indKey);
        if (!esd) {
          esd = IndicatorsEngine.calculateEmaStretchDivergence(candles, params);
          cache.overlays.set(indKey, esd);
        }
        if (esd && esd.success) {
          this._drawEmaStretchDivOverlay(esd, candles, visRange, priceRange, areaH);
        }
      } else if (ind.type === 'SMC_PRO') {
        let smc = cache.overlays.get(indKey);
        if (!smc) {
          smc = IndicatorsEngine.calculateSmartMoneyConcepts(candles, params);
          cache.overlays.set(indKey, smc);
        }
        if (smc && smc.success) {
          this._drawSmcProOverlay(smc, candles, visRange, priceRange, areaH);
        }
      } else if (ind.type === 'ANCHORED_VWAP') {
        let avw = cache.overlays.get(indKey);
        if (!avw) {
          avw = IndicatorsEngine.calculateAnchoredVwap(candles, params);
          cache.overlays.set(indKey, avw);
        }
        if (avw && avw.success) {
          this._drawAnchoredVwapOverlay(avw, candles, visRange, priceRange, areaH);
        }
      } else if (ind.type === 'MTF_RADAR') {
        const mtfMap = {};
        const reqTfs = (Array.isArray(params.timeframes) && params.timeframes.length > 0)
          ? params.timeframes
          : ['15m', '1h', '4h', '1D', '1W'];
        let mtfSig = `${this.options.interval || ''}`;
        for (const tf of reqTfs) {
          const c = this._getMtfCandles(this.options.symbol, tf);
          if (c && c.length > 0) {
            mtfMap[tf] = c;
            mtfSig += `_${tf}:${c.length}:${c[c.length - 1].close}`;
          }
        }
        const radarKey = `${indKey}_${mtfSig}`;
        let radar = cache.overlays.get(radarKey);
        if (!radar) {
          for (const k of Array.from(cache.overlays.keys())) {
            if (k.startsWith(`${indKey}_`)) cache.overlays.delete(k);
          }
          const radParams = Object.assign({}, params, { currentInterval: this.options.interval });
          radar = IndicatorsEngine.calculateMtfConfluenceRadar(candles, radParams, mtfMap);
          cache.overlays.set(radarKey, radar);
        }
        if (radar && radar.success) {
          this._drawMtfRadarOverlay(radar, areaH);
        }
      } else if (ind.type === 'CVD_ABSORPTION' && ind.params?.showOnMainChart !== false) {
        this._drawCvdMainChartBadges(candles, visRange, priceRange, areaH, ind);
      } else if (ind.type === 'VOL_SQUEEZE' && ind.params?.showOnMainChart !== false) {
        this._drawSqueezeMainChartBadges(candles, visRange, priceRange, areaH, ind);
      } else if (ind.type === 'MC_A') {
        let mca = cache.overlays.get(indKey);
        if (!mca) {
          mca = IndicatorsEngine.calculateMarketCipherA(candles, params);
          cache.overlays.set(indKey, mca);
        }
        if (mca && mca.success) {
          this._drawMarketCipherAOverlay(mca, candles, visRange, priceRange, areaH);
        }
      } else if (ind.type === 'MC_SR') {
        let mcsr = cache.overlays.get(indKey);
        if (!mcsr) {
          mcsr = IndicatorsEngine.calculateMarketCipherSR(candles, params);
          cache.overlays.set(indKey, mcsr);
        }
        if (mcsr && mcsr.success) {
          this._drawMarketCipherSROverlay(mcsr, candles, visRange, priceRange, areaH);
        }
      } else if (ind.type === 'MC_DBSI') {
        let dbsi = cache.overlays.get(indKey);
        if (!dbsi) {
          dbsi = IndicatorsEngine.calculateMarketCipherDBSI(candles, params);
          cache.overlays.set(indKey, dbsi);
        }
        if (dbsi && dbsi.success) {
          this._drawMarketCipherDBSI(dbsi, candles, visRange, priceRange, areaH);
        }
      } else if (ind.type === 'MC_B' && ind.params?.showOnMainChart !== false) {
        this._drawMarketCipherBMainBadges(candles, visRange, priceRange, areaH, ind);
      } else if (ind.type === 'MM_SESSION_LOCK') {
        let mm = cache.overlays.get(indKey);
        if (!mm) {
          mm = IndicatorsEngine.calculateMMSessionLock(candles, params);
          cache.overlays.set(indKey, mm);
        }
        if (mm && mm.success) {
          this._drawMMSessionLockOverlay(mm, candles, visRange, priceRange, areaH, params);
        }
      } else if (ind.type === 'CUSTOM' && ind.code) {
        const customKey = `${indKey}_${ind.code}`;
        let res = cache.overlays.get(customKey);
        if (!res) {
          const canRunAsync = typeof Worker !== 'undefined' && typeof IndicatorsEngine.runCustomScriptAsync === 'function';
          if (canRunAsync) {
            const fullKey = `${cache.key}_${customKey}`;
            if (!this._customOverlayPending.has(fullKey)) {
              this._customOverlayPending.set(fullKey, true);
              const targetCacheKey = cache.key;
              IndicatorsEngine.runCustomScriptAsync(ind.code, candles, params)
                .then((asyncRes) => {
                  this._customOverlayPending.delete(fullKey);
                  if (!this._destroyed && asyncRes) {
                    this._lastCustomOverlayResults.set(customKey, asyncRes);
                    if (this._indCache && this._indCache.key === targetCacheKey) {
                      this._indCache.overlays.set(customKey, asyncRes);
                    }
                    this.scheduleRender();
                  }
                })
                .catch(() => {
                  this._customOverlayPending.delete(fullKey);
                });
            }
            res = this._lastCustomOverlayResults.get(customKey) || null;
          } else {
            res = IndicatorsEngine.runCustomScript(ind.code, candles, params);
            if (res) cache.overlays.set(customKey, res);
          }
        }
        if (res && res.success) {
          this._renderCustomScriptOverlayData(res, candles, visRange, priceRange, areaH);
        }
      }
    }
  }

  _drawMMSessionLockOverlay(mm, candles, visRange, priceRange, areaH, params = {}) {
    if (!mm || !mm.success || !candles || candles.length === 0) return;
    const ctx = this.ctx;
    const isLight = this._isLightTheme();
    const chartW = this.getChartArea().w;
    const showSessions = params.showSessions !== false;
    const showTradeLines = params.showTradeLines !== false;
    const showHud = params.showHud !== false;

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, chartW, areaH);
    ctx.clip();

    // 1. Session Windows (Asia 20-23, London 02-05, NY 08-11)
    if (showSessions && Array.isArray(mm.sessions)) {
      const sessPalette = {
        Asia: { fill: 'rgba(56, 189, 248, 0.08)', stroke: 'rgba(56, 189, 248, 0.42)', text: '#38bdf8', label: 'ASIA' },
        London: { fill: 'rgba(168, 85, 247, 0.08)', stroke: 'rgba(168, 85, 247, 0.42)', text: '#a855f7', label: 'LONDON' },
        NewYork: { fill: 'rgba(245, 158, 11, 0.09)', stroke: 'rgba(245, 158, 11, 0.45)', text: '#f59e0b', label: 'NY' }
      };
      for (let i = 0; i < mm.sessions.length; i++) {
        const s = mm.sessions[i];
        if (s.endBar < visRange.start || s.startBar > visRange.end) continue;
        const pal = sessPalette[s.name];
        if (!pal) continue;
        const x1 = Math.max(0, this.barIndexToX(s.startBar) - this.barWidth * 0.45);
        const x2 = Math.min(chartW, this.barIndexToX(s.endBar) + this.barWidth * 0.45);
        const yTop = this.priceToY(s.high, priceRange, areaH);
        const yBot = this.priceToY(s.low, priceRange, areaH);
        const w = Math.max(2, x2 - x1);
        const h = Math.max(2, yBot - yTop);
        ctx.fillStyle = pal.fill;
        ctx.fillRect(x1, yTop, w, h);
        ctx.strokeStyle = pal.stroke;
        ctx.lineWidth = 1;
        ctx.strokeRect(x1, yTop, w, h);
        if (w >= 24) {
          ctx.font = 'bold 9px Inter, system-ui, sans-serif';
          ctx.fillStyle = pal.text;
          ctx.textAlign = 'left';
          ctx.textBaseline = 'bottom';
          ctx.fillText(pal.label, x1 + 3, Math.max(11, yTop - 2));
        }
      }
    }

    // 2. Trade SL / TP / Entry Lines & Outcome Markers
    if (showTradeLines && Array.isArray(mm.trades)) {
      for (let i = 0; i < mm.trades.length; i++) {
        const tr = mm.trades[i];
        if (tr.exitBar < visRange.start || tr.entryBar > visRange.end) continue;
        const x1 = this.barIndexToX(tr.entryBar);
        const x2 = this.barIndexToX(tr.exitBar);
        const yEn = this.priceToY(tr.entryPrice, priceRange, areaH);
        const ySl = this.priceToY(tr.slPrice, priceRange, areaH);
        const yTp = this.priceToY(tr.tpPrice, priceRange, areaH);

        ctx.save();
        ctx.setLineDash([4, 3]);
        ctx.lineWidth = 1;
        ctx.strokeStyle = 'rgba(239, 68, 68, 0.75)';
        ctx.beginPath(); ctx.moveTo(x1, ySl); ctx.lineTo(x2, ySl); ctx.stroke();

        ctx.strokeStyle = 'rgba(16, 185, 129, 0.75)';
        ctx.beginPath(); ctx.moveTo(x1, yTp); ctx.lineTo(x2, yTp); ctx.stroke();

        ctx.setLineDash([2, 2]);
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.65)';
        ctx.beginPath(); ctx.moveTo(x1, yEn); ctx.lineTo(x2, yEn); ctx.stroke();
        ctx.restore();

        const exX = x2;
        const exY = this.priceToY(tr.exitPrice, priceRange, areaH);
        const pillBg = tr.outcome === 'TP' ? '#10b981' : (tr.outcome === 'SL' ? '#ef4444' : '#64748b');
        const pillTxt = tr.outcome === 'TP' ? `+${mm.params.targetR}R` : (tr.outcome === 'SL' ? '-1R' : `${tr.rMult >= 0 ? '+' : ''}${tr.rMult.toFixed(2)}R`);
        ctx.font = 'bold 9px Inter, system-ui, sans-serif';
        const tw = ctx.measureText(pillTxt).width + 8;
        ctx.fillStyle = pillBg;
        ctx.beginPath();
        if (typeof ctx.roundRect === 'function') ctx.roundRect(exX - tw / 2, exY - 8, tw, 15, 3);
        else ctx.rect(exX - tw / 2, exY - 8, tw, 15);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(pillTxt, exX, exY - 0.5);
      }
    }

    // 3. Locked High / Locked Low Badges
    if (Array.isArray(mm.locks)) {
      for (let i = 0; i < mm.locks.length; i++) {
        const lk = mm.locks[i];
        if (lk.bar < visRange.start - 2 || lk.bar > visRange.end + 2) continue;
        const x = this.barIndexToX(lk.bar);
        const y = this.priceToY(lk.price, priceRange, areaH);
        const isHi = lk.type === 'HIGH';
        const txt = isHi ? `🔒 H (${mm.params.lockMinutes}m)` : `🔒 L (${mm.params.lockMinutes}m)`;
        ctx.font = 'bold 9px Inter, system-ui, sans-serif';
        const bw = ctx.measureText(txt).width + 10;
        const by = isHi ? Math.max(12, y - 20) : Math.min(areaH - 20, y + 6);
        ctx.fillStyle = isHi ? (isLight ? '#fee2e2' : '#450a0a') : (isLight ? '#d1fae5' : '#064e3b');
        ctx.strokeStyle = isHi ? '#ef4444' : '#10b981';
        ctx.lineWidth = 1;
        ctx.beginPath();
        if (typeof ctx.roundRect === 'function') ctx.roundRect(x - bw / 2, by, bw, 15, 4);
        else ctx.rect(x - bw / 2, by, bw, 15);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = isHi ? (isLight ? '#991b1b' : '#fca5a5') : (isLight ? '#065f46' : '#6ee7b7');
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(txt, x, by + 7.5);
      }
    }

    // 4. Compact Empirical Measurement HUD (Unified non-overlapping HUD layout)
    if (showHud && mm.stats) {
      const st = mm.stats;
      const hasLiqHud = (this.indicators || []).some(i => i && i.enabled && !i.hidden && i.type === 'LIQUIDITY_MAP' && i.params?.showHud !== false);
      const maxProfW = hasLiqHud ? Math.min(68, Math.max(46, Math.round(chartW * 0.08))) : 0;
      const hudRect = this._allocateHudRect(304, 152, { rightInset: maxProfW + 2, plotW: chartW, areaH, minPlotW: 320, minAreaH: 180 });

      if (hudRect) {
        const { x: hudX, y: hudY, w: hudW, h: hudH } = hudRect;
        ctx.fillStyle = isLight ? 'rgba(255, 255, 255, 0.93)' : 'rgba(11, 15, 25, 0.90)';
        ctx.strokeStyle = isLight ? 'rgba(56, 189, 248, 0.45)' : 'rgba(56, 189, 248, 0.35)';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        if (typeof ctx.roundRect === 'function') ctx.roundRect(hudX, hudY, hudW, hudH, 6);
        else ctx.rect(hudX, hudY, hudW, hudH);
        ctx.fill();
        ctx.stroke();

        const titleCol = isLight ? '#0f172a' : '#f1f5f9';
        const mutedCol = isLight ? '#475569' : '#94a3b8';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.font = 'bold 10.5px Inter, system-ui, sans-serif';
        ctx.fillStyle = titleCol;
        ctx.fillText(`MM Playbook #11 (${mm.params.lockMinutes}m Lock)`, hudX + 10, hudY + 8);

        ctx.textAlign = 'right';
        ctx.font = 'bold 9px Inter, system-ui, sans-serif';
        ctx.fillStyle = '#f59e0b';
        ctx.fillText('MEASUREMENT ONLY', hudX + hudW - 10, hudY + 9);

        ctx.textAlign = 'left';
        ctx.font = '10px Inter, system-ui, sans-serif';
        ctx.fillStyle = mutedCol;
        ctx.fillText(`Days: ${st.validDays} (Excl ${st.excludedDays}) • WinExt: ${st.extremesInWindowsPct}% vs 37.5%`, hudX + 10, hudY + 25);
        ctx.fillText(`Vol Share: ${st.windowVolumePct}% • 24h Rank: ${st.avgWindowRank24}/24`, hudX + 10, hudY + 40);
        ctx.fillStyle = '#10b981';
        ctx.fillText(`Locked (${st.locked.count}): WR ${st.locked.winRatePct}% (${st.locked.meanR >= 0 ? '+' : ''}${st.locked.meanR}R)`, hudX + 10, hudY + 55);
        ctx.fillStyle = mutedCol;
        ctx.fillText(`Bench: Rand ${st.random.winRatePct}% | NoWait ${st.nowait.winRatePct}%`, hudX + 10, hudY + 70);
        ctx.fillStyle = '#a855f7';
        ctx.fillText(`Surv 17:00 NY: 30m ${st.survival[30]}% | 60m ${st.survival[60]}% | 90m ${st.survival[90]}%`, hudX + 10, hudY + 85);
        ctx.fillStyle = mutedCol;
        ctx.fillText(`In-Win WR ${st.inside.winRatePct}% (n=${st.inside.count}) vs Out ${st.outside.winRatePct}% (n=${st.outside.count})`, hudX + 10, hudY + 100);

        // Mini 24-hour NY distribution bars
        const hrs = mm.hourlyTotal || [];
        const maxHr = Math.max(1, ...hrs);
        const barBaseY = hudY + hudH - 12;
        const barMaxH = 22;
        const barW = (hudW - 24) / 24;
        const winSet = new Set([20, 21, 22, 2, 3, 4, 8, 9, 10]);
        for (let h = 0; h < 24; h++) {
          const bh = Math.max(2, Math.round((hrs[h] / maxHr) * barMaxH));
          ctx.fillStyle = winSet.has(h) ? '#f59e0b' : 'rgba(56, 189, 248, 0.55)';
          ctx.fillRect(hudX + 12 + h * barW, barBaseY - bh, Math.max(2, barW - 2), bh);
        }
      }
    }

    ctx.restore();
  }

  _drawSentimentExtremeOverlay(candles, visRange, priceRange, areaH, ind) {
    if (!candles || candles.length === 0) return;
    const res = this._ensureSubpaneScriptResult(ind, candles);
    if (!res || !res.success) return;

    const ctx = this.ctx;
    ctx.save();

    // 1. Vertical background stripes for extreme bars
    for (let i = visRange.start; i <= visRange.end; i++) {
      if (res.inBloodbath && res.inBloodbath[i]) {
        const x = this.barIndexToX(i);
        ctx.fillStyle = 'rgba(16, 185, 129, 0.08)';
        ctx.fillRect(x - this.barSpacing / 2, 0, this.barSpacing, areaH);
      } else if (res.inTattoo && res.inTattoo[i]) {
        const x = this.barIndexToX(i);
        ctx.fillStyle = 'rgba(239, 68, 68, 0.08)';
        ctx.fillRect(x - this.barSpacing / 2, 0, this.barSpacing, areaH);
      }
    }

    // 2. High-contrast Main Chart Climax Pill Badges
    ctx.font = 'bold 9px JetBrains Mono, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (let i = visRange.start; i <= visRange.end; i++) {
      const isBuy = res.bloodBuy && res.bloodBuy[i];
      const isSell = res.tattooSell && res.tattooSell[i];
      if (!isBuy && !isSell) continue;

      const x = this.barIndexToX(i);
      if (isBuy) {
        const yCandle = this.priceToY(candles[i].low, priceRange, areaH);
        const yBadge = Math.min(areaH - 14, yCandle + 24);

        // Green arrow pointer
        ctx.fillStyle = '#10b981';
        ctx.beginPath();
        ctx.moveTo(x, yCandle + 5);
        ctx.lineTo(x - 4, yCandle + 12);
        ctx.lineTo(x + 4, yCandle + 12);
        ctx.closePath();
        ctx.fill();

        // Pill badge
        const text = '🩸 BLOOD BUY';
        const txtW = ctx.measureText(text).width;
        const bW = txtW + 12;
        const bH = 18;
        const bX = x - bW / 2;
        const bY = yBadge - bH / 2;

        ctx.fillStyle = '#064e3b';
        ctx.strokeStyle = '#10b981';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        if (typeof ctx.roundRect === 'function') {
          ctx.roundRect(bX, bY, bW, bH, 4);
        } else {
          ctx.rect(bX, bY, bW, bH);
        }
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#34d399';
        ctx.fillText(text, x, yBadge);
      } else if (isSell) {
        const yCandle = this.priceToY(candles[i].high, priceRange, areaH);
        const yBadge = Math.max(14, yCandle - 24);

        // Red arrow pointer
        ctx.fillStyle = '#ef4444';
        ctx.beginPath();
        ctx.moveTo(x, yCandle - 5);
        ctx.lineTo(x - 4, yCandle - 12);
        ctx.lineTo(x + 4, yCandle - 12);
        ctx.closePath();
        ctx.fill();

        // Pill badge
        const text = '💀 TATTOO SELL';
        const txtW = ctx.measureText(text).width;
        const bW = txtW + 12;
        const bH = 18;
        const bX = x - bW / 2;
        const bY = yBadge - bH / 2;

        ctx.fillStyle = '#450a0a';
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        if (typeof ctx.roundRect === 'function') {
          ctx.roundRect(bX, bY, bW, bH, 4);
        } else {
          ctx.rect(bX, bY, bW, bH);
        }
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#fca5a5';
        ctx.fillText(text, x, yBadge);
      }
    }

    ctx.restore();
  }

  _drawParabolicSar(sarData, visRange, priceRange, areaH) {
    const ctx = this.ctx;
    const theme = this.options.theme || {};
    const bullCol = theme.bullCandle || '#10b981';
    const bearCol = theme.bearCandle || '#ef4444';
    ctx.save();
    for (let isBullPass = 0; isBullPass < 2; isBullPass++) {
      const wantBull = isBullPass === 0;
      ctx.fillStyle = wantBull ? bullCol : bearCol;
      ctx.beginPath();
      let hasAny = false;
      for (let i = visRange.start; i <= visRange.end; i++) {
        const item = sarData[i];
        if (!item || item.sar === null || isNaN(item.sar) || !!item.isBull !== wantBull) continue;
        const x = this.barIndexToX(i);
        const y = this.priceToY(item.sar, priceRange, areaH);
        ctx.moveTo(x + 2.5, y);
        ctx.arc(x, y, 2.5, 0, Math.PI * 2);
        hasAny = true;
      }
      if (hasAny) ctx.fill();
    }
    ctx.restore();
  }

  _fillIchimokuCloud(spanA, spanB, visRange, priceRange, areaH, displacement = 26) {
    if (!spanA || !spanB) return;
    const ctx = this.ctx;
    const theme = this.options.theme || {};
    const bullCloud = this._colorWithAlpha(theme.bullCandle || '#10b981', 0.15);
    const bearCloud = this._colorWithAlpha(theme.bearCandle || '#ef4444', 0.15);
    const loopEnd = Math.min(
      spanA.length - 1,
      Math.ceil(visRange.rightBarIdx ?? visRange.end) - displacement
    );
    ctx.save();
    for (let i = visRange.start - displacement; i <= loopEnd; i++) {
      if (i < 0 || i >= spanA.length) continue;
      const a = spanA[i];
      const b = spanB[i];
      if (a === null || b === null || isNaN(a) || isNaN(b)) continue;
      const x = this.barIndexToX(i + displacement);
      const yA = this.priceToY(a, priceRange, areaH);
      const yB = this.priceToY(b, priceRange, areaH);
      ctx.fillStyle = a >= b ? bullCloud : bearCloud;
      const top = Math.min(yA, yB);
      const h = Math.abs(yA - yB);
      ctx.fillRect(x - this.barSpacing / 2, top, this.barSpacing, Math.max(1, h));
    }
    ctx.restore();
  }

  _drawGaussianChannel(gc, visRange, priceRange, areaH, params = {}) {
    const ctx = this.ctx;
    const theme = this.options.theme || {};
    const bullBase = theme.bullCandle || '#10b981';
    const bearBase = theme.bearCandle || '#ef4444';
    const bullFill = this._colorWithAlpha(bullBase, 0.10);
    const bearFill = this._colorWithAlpha(bearBase, 0.10);
    const middle = gc.middle;
    const upper = gc.upper;
    const lower = gc.lower;
    const direction = gc.direction;

    // 1. Channel Cloud Fill (Bullish vs Bearish)
    ctx.save();
    for (let i = visRange.start; i <= visRange.end; i++) {
      const u = upper[i];
      const l = lower[i];
      if (u === null || l === null || isNaN(u) || isNaN(l)) continue;
      const x = this.barIndexToX(i);
      const yU = this.priceToY(u, priceRange, areaH);
      const yL = this.priceToY(l, priceRange, areaH);
      const isBull = direction[i] === 1;
      ctx.fillStyle = isBull ? bullFill : bearFill;
      const top = Math.min(yU, yL);
      const h = Math.abs(yU - yL);
      ctx.fillRect(x - this.barSpacing / 2, top, this.barSpacing, Math.max(1, h));
    }
    ctx.restore();

    // 2. Upper and Lower Bands
    const upperColor = params.upperColor || bullBase;
    const lowerColor = params.lowerColor || bearBase;
    this._drawLineSeries(upper, visRange, priceRange, areaH, upperColor, 1.2, true);
    this._drawLineSeries(lower, visRange, priceRange, areaH, lowerColor, 1.2, true);

    // 3. Middle Filter Line (Colored by trend direction or customizable, batched by run)
    ctx.save();
    ctx.lineWidth = params.width || 1.8;
    let curCol = null;
    ctx.beginPath();
    let hasSeg = false;
    for (let i = visRange.start + 1; i <= visRange.end; i++) {
      const val = middle[i];
      const prevVal = middle[i - 1];
      if (val === null || prevVal === null || isNaN(val) || isNaN(prevVal)) {
        if (hasSeg) { ctx.stroke(); hasSeg = false; curCol = null; ctx.beginPath(); }
        continue;
      }
      const isBull = direction[i] === 1;
      const col = params.color || (isBull ? bullBase : bearBase);
      if (col !== curCol) {
        if (hasSeg) ctx.stroke();
        curCol = col;
        ctx.strokeStyle = col;
        ctx.beginPath();
        ctx.moveTo(this.barIndexToX(i - 1), this.priceToY(prevVal, priceRange, areaH));
        hasSeg = true;
      } else if (!hasSeg) {
        ctx.moveTo(this.barIndexToX(i - 1), this.priceToY(prevVal, priceRange, areaH));
        hasSeg = true;
      }
      ctx.lineTo(this.barIndexToX(i), this.priceToY(val, priceRange, areaH));
    }
    if (hasSeg) ctx.stroke();
    ctx.restore();
  }

  _drawLineSeries(series, visRange, priceRange, areaH, color, width = 1.5, dashed = false, shift = 0, stepped = false) {
    if (!series) return;
    const ctx = this.ctx;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    if (dashed) ctx.setLineDash([4, 4]);

    const loopEnd = shift > 0
      ? Math.min(series.length - 1, Math.ceil(visRange.rightBarIdx ?? visRange.end) - shift)
      : Math.min(series.length - 1, visRange.end - shift);

    ctx.beginPath();
    let started = false;
    let prevY = 0;
    for (let i = visRange.start - shift; i <= loopEnd; i++) {
      if (i < 0 || i >= series.length) continue;
      const val = series[i];
      if (val === null || val === undefined || isNaN(val)) {
        started = false;
        continue;
      }
      const x = this.barIndexToX(i + shift);
      const y = this.priceToY(val, priceRange, areaH);
      if (!started) {
        ctx.moveTo(x, y);
        started = true;
      } else {
        if (stepped) {
          ctx.lineTo(x, prevY);
        }
        ctx.lineTo(x, y);
      }
      prevY = y;
    }
    ctx.stroke();
    ctx.restore();
  }

  _fillBandSeries(upper, lower, visRange, priceRange, areaH, fillStyle) {
    const ctx = this.ctx;
    ctx.save();
    ctx.fillStyle = fillStyle;
    ctx.beginPath();

    let started = false;
    for (let i = visRange.start; i <= visRange.end; i++) {
      if (upper[i] === null || lower[i] === null || !Number.isFinite(upper[i]) || !Number.isFinite(lower[i])) continue;
      const x = this.barIndexToX(i);
      const y = this.priceToY(upper[i], priceRange, areaH);
      if (!started) { ctx.moveTo(x, y); started = true; }
      else { ctx.lineTo(x, y); }
    }
    for (let i = visRange.end; i >= visRange.start; i--) {
      if (upper[i] === null || lower[i] === null || !Number.isFinite(upper[i]) || !Number.isFinite(lower[i])) continue;
      const x = this.barIndexToX(i);
      const y = this.priceToY(lower[i], priceRange, areaH);
      ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  _drawSupertrendSeries(st, visRange, priceRange, areaH) {
    const ctx = this.ctx;
    const theme = this.options.theme || {};
    const bullCol = theme.bullCandle || '#10b981';
    const bearCol = theme.bearCandle || '#ef4444';
    ctx.save();
    ctx.lineWidth = 2;
    let curCol = null;
    ctx.beginPath();
    let hasSeg = false;
    for (let i = visRange.start + 1; i <= visRange.end; i++) {
      const val = st.supertrend[i];
      const prevVal = st.supertrend[i - 1];
      if (val === null || prevVal === null || isNaN(val) || isNaN(prevVal)) {
        if (hasSeg) { ctx.stroke(); hasSeg = false; curCol = null; ctx.beginPath(); }
        continue;
      }
      const dir = st.direction[i];
      const col = dir === 1 ? bullCol : bearCol;
      if (col !== curCol) {
        if (hasSeg) ctx.stroke();
        curCol = col;
        ctx.strokeStyle = col;
        ctx.beginPath();
        ctx.moveTo(this.barIndexToX(i - 1), this.priceToY(prevVal, priceRange, areaH));
        hasSeg = true;
      } else if (!hasSeg) {
        ctx.moveTo(this.barIndexToX(i - 1), this.priceToY(prevVal, priceRange, areaH));
        hasSeg = true;
      }
      ctx.lineTo(this.barIndexToX(i), this.priceToY(val, priceRange, areaH));
    }
    if (hasSeg) ctx.stroke();
    ctx.restore();
  }

  _drawApexCycleOverlay(apex, candles, visRange, priceRange, areaH) {
    if (!apex || !apex.success || !candles || candles.length === 0) return;

    // 1. Trend & Momentum Lines (EMAs on 1D+, HMA + Macro EMA on Intraday/4H)
    if (apex.params?.showEmas !== false) {
      if (apex.macroEma) {
        this._drawLineSeries(apex.macroEma, visRange, priceRange, areaH, '#6366f1', 1.3, true);
      }
      if (apex.isDailyOrHigher) {
        if (apex.fastEma) this._drawLineSeries(apex.fastEma, visRange, priceRange, areaH, '#10b981', 1.4);
        if (apex.slowEma) this._drawLineSeries(apex.slowEma, visRange, priceRange, areaH, '#f59e0b', 1.4);
      } else if (apex.hmaLine) {
        this._drawLineSeries(apex.hmaLine, visRange, priceRange, areaH, '#22d3ee', 1.6);
      }
    }

    const ctx = this.ctx;
    ctx.save();

    // 1b. Trade Path Connectors (entry -> exit price lines)
    if (apex.params?.showTradeLines !== false && Array.isArray(apex.trades)) {
      ctx.lineWidth = 1.35;
      ctx.setLineDash([4, 4]);
      for (const tr of apex.trades) {
        if (tr.exitBar < visRange.start || tr.entryBar > visRange.end) continue;
        const x1 = this.barIndexToX(tr.entryBar);
        const y1 = this.priceToY(tr.entryPrice, priceRange, areaH);
        const x2 = this.barIndexToX(tr.exitBar);
        const y2 = this.priceToY(tr.exitPrice, priceRange, areaH);
        const win = tr.netPct >= 0;
        ctx.strokeStyle = win ? 'rgba(16, 185, 129, 0.75)' : 'rgba(239, 68, 68, 0.75)';
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();

        ctx.save();
        ctx.setLineDash([]);
        ctx.fillStyle = win ? '#10b981' : '#ef4444';
        ctx.beginPath();
        ctx.arc(x1, y1, 2.4, 0, Math.PI * 2);
        ctx.arc(x2, y2, 2.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      const openTr = apex.stats?.openTrade;
      if (openTr && openTr.entryBar <= visRange.end) {
        const lastIdx = candles.length - 1;
        const x1 = this.barIndexToX(openTr.entryBar);
        const y1 = this.priceToY(openTr.entryPrice, priceRange, areaH);
        const x2 = this.barIndexToX(lastIdx);
        const y2 = this.priceToY(openTr.currentPrice, priceRange, areaH);
        ctx.strokeStyle = openTr.unrealizedPct >= 0 ? 'rgba(56, 189, 248, 0.85)' : 'rgba(249, 115, 22, 0.85)';
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      }
      ctx.setLineDash([]);
    }

    // 2. Dynamic ATR Chandelier Trailing Stop (Green=Long, Gold=Euphoria Long, Red=Short)
    ctx.lineWidth = 2.4;
    for (let i = visRange.start; i <= visRange.end; i++) {
      const val = apex.trailStop[i];
      const pos = apex.position[i];
      if (val === null || val === undefined || pos === 0) continue;

      const x = this.barIndexToX(i);
      const y = this.priceToY(val, priceRange, areaH);
      const euph = apex.euphoriaActive && apex.euphoriaActive[i];
      const color = pos === 1 ? (euph ? '#facc15' : '#22c55e') : (euph ? '#fb923c' : '#ef4444');

      const prevVal = i > visRange.start ? apex.trailStop[i - 1] : null;
      const prevPos = i > visRange.start ? apex.position[i - 1] : 0;
      if (prevVal !== null && prevVal !== undefined && prevPos === pos) {
        ctx.strokeStyle = color;
        ctx.beginPath();
        ctx.moveTo(this.barIndexToX(i - 1), this.priceToY(prevVal, priceRange, areaH));
        ctx.lineTo(x, y);
        ctx.stroke();
      } else {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(x, y, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 3. Entry / Exit Signals & Per-Trade PnL Pill Badges
    const placedBadgeBoxes = [];
    const drawBadge = (x, yCenter, label, bg, border, fg, dir = 0) => {
      const txtW = ctx.measureText(label).width;
      const bW = txtW + 10;
      const bH = 16;
      const x1 = x - bW / 2 - 2;
      const x2 = x + bW / 2 + 2;
      let y = Math.max(12, Math.min(areaH - 12, yCenter));
      if (dir !== 0) {
        for (let step = 0; step < 3; step++) {
          const hit = placedBadgeBoxes.some(p => x1 < p.x2 && x2 > p.x1 && Math.abs(y - p.y) < 17);
          if (!hit) break;
          y = Math.max(12, Math.min(areaH - 12, y + dir * 18));
        }
      }
      const bX = x - bW / 2;
      const bY = y - bH / 2;
      placedBadgeBoxes.push({ x1: bX - 2, x2: bX + bW + 2, y });
      ctx.fillStyle = bg;
      ctx.strokeStyle = border;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      if (typeof ctx.roundRect === 'function') ctx.roundRect(bX, bY, bW, bH, 4);
      else ctx.rect(bX, bY, bW, bH);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = fg;
      ctx.fillText(label, x, y);
    };

    ctx.font = 'bold 9px JetBrains Mono, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const showTextBadges = this.barSpacing >= 5;

    for (let i = visRange.start; i <= visRange.end; i++) {
      const x = this.barIndexToX(i);
      if (apex.buySignals[i]) {
        const yLow = this.priceToY(candles[i].low, priceRange, areaH);
        ctx.fillStyle = '#10b981';
        ctx.beginPath();
        ctx.moveTo(x, yLow + 5);
        ctx.lineTo(x - 4, yLow + 12);
        ctx.lineTo(x + 4, yLow + 12);
        ctx.closePath();
        ctx.fill();
        if (showTextBadges) {
          drawBadge(x, Math.min(areaH - 12, yLow + 24), '▲ BUY', '#064e3b', '#10b981', '#34d399', 1);
        }
      } else if (apex.sellSignals[i]) {
        const yHigh = this.priceToY(candles[i].high, priceRange, areaH);
        ctx.fillStyle = '#ef4444';
        ctx.beginPath();
        ctx.moveTo(x, yHigh - 5);
        ctx.lineTo(x - 4, yHigh - 12);
        ctx.lineTo(x + 4, yHigh - 12);
        ctx.closePath();
        ctx.fill();
        if (showTextBadges) {
          drawBadge(x, Math.max(12, yHigh - 24), '▼ SHORT', '#450a0a', '#ef4444', '#fca5a5', -1);
        }
      }

      if (apex.closeSignals[i]) {
        const ep = apex.exitPnlByBar ? apex.exitPnlByBar[i] : null;
        const isShortExit = ep ? ep.side === 'SHORT' : (apex.position[i] === -1);
        const yAnchor = isShortExit
          ? this.priceToY(candles[i].low, priceRange, areaH)
          : this.priceToY(candles[i].high, priceRange, areaH);

        let badgeColor = '#f59e0b';
        let badgeBg = '#451a03';
        let badgeFg = '#fcd34d';
        let badgeText = '✕ EXIT';

        if (ep && typeof ep.netPct === 'number') {
          const isWin = ep.netPct >= 0;
          badgeColor = isWin ? '#10b981' : '#ef4444';
          badgeBg = isWin ? '#064e3b' : '#450a0a';
          badgeFg = isWin ? '#34d399' : '#fca5a5';
          badgeText = `${isWin ? '✓ +' : '✕ '}${ep.netPct.toFixed(2)}%`;
        }

        ctx.fillStyle = badgeColor;
        ctx.beginPath();
        ctx.arc(x, isShortExit ? yAnchor + 8 : yAnchor - 8, 3.2, 0, Math.PI * 2);
        ctx.fill();

        if (showTextBadges) {
          const yBadge = isShortExit
            ? Math.min(areaH - 12, yAnchor + 24)
            : Math.max(12, yAnchor - 24);
          drawBadge(x, yBadge, badgeText, badgeBg, badgeColor, badgeFg, isShortExit ? 1 : -1);
        }
      }
    }

    // 3b. Floating Unrealized PnL Tag near active latest bar
    const openTr = apex.stats?.openTrade;
    const lastIdx = candles.length - 1;
    if (openTr && lastIdx >= visRange.start && lastIdx <= visRange.end) {
      const lx = this.barIndexToX(lastIdx);
      const ly = this.priceToY(openTr.currentPrice, priceRange, areaH);
      const isUp = openTr.unrealizedPct >= 0;
      const lbl = `${openTr.side} ${isUp ? '+' : ''}${openTr.unrealizedPct.toFixed(2)}%`;
      const lblW = ctx.measureText(lbl).width + 12;
      const chartW = this.getChartArea().w;
      const tagX = Math.min(chartW - lblW / 2 - 6, Math.max(lblW / 2 + 6, lx + Math.max(14, this.barSpacing * 0.6) + lblW / 2));
      const tagY = Math.max(14, Math.min(areaH - 14, ly));
      drawBadge(
        tagX,
        tagY,
        lbl,
        isUp ? '#052e16' : '#450a0a',
        isUp ? '#22c55e' : '#ef4444',
        isUp ? '#4ade80' : '#fca5a5'
      );
    }

    // 4. Compact Performance Stats HUD (Unified non-overlapping HUD layout)
    const st = apex.stats;
    const plotW = this.getChartArea().w;
    const hudRect = (st && apex.params?.showStatsHud !== false)
      ? this._allocateHudRect(284, st.openTrade ? 96 : 78, { plotW, areaH, minPlotW: 320, minAreaH: 160 })
      : null;
    if (hudRect) {
      let visMult = 1.0;
      let visWins = 0;
      let visLosses = 0;
      for (const tr of (apex.trades || [])) {
        if (tr.exitBar >= visRange.start && tr.entryBar <= visRange.end) {
          visMult = Math.max(0.0001, visMult * (1 + tr.netPct / 100));
          if (tr.netPct > 0) visWins++;
          else visLosses++;
        }
      }
      const visTotal = visWins + visLosses;
      const visPct = Math.round((visMult - 1) * 10000) / 100;

      const isLight = this._isLightTheme();
      const hudBg = isLight ? 'rgba(255, 255, 255, 0.92)' : 'rgba(11, 15, 25, 0.88)';
      const hudBorder = isLight ? 'rgba(99, 102, 241, 0.45)' : 'rgba(99, 102, 241, 0.40)';
      const hudTitle = isLight ? '#0f172a' : '#e2e8f0';
      const hudMuted = isLight ? '#475569' : '#94a3b8';
      const posCol = isLight ? '#059669' : '#34d399';
      const negCol = isLight ? '#dc2626' : '#f87171';

      const { x: hudX, y: hudY, w: hudW, h: hudH } = hudRect;

      ctx.fillStyle = hudBg;
      ctx.strokeStyle = hudBorder;
      ctx.lineWidth = 1;
      ctx.beginPath();
      if (typeof ctx.roundRect === 'function') ctx.roundRect(hudX, hudY, hudW, hudH, 6);
      else ctx.rect(hudX, hudY, hudW, hudH);
      ctx.fill();
      ctx.stroke();

      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';

      // Title row
      ctx.font = 'bold 10px JetBrains Mono, monospace';
      ctx.fillStyle = hudTitle;
      ctx.fillText(`⚡ APEX STATS (${apex.tfLabel || apex.mode})`, hudX + 10, hudY + 14);
      ctx.textAlign = 'right';
      ctx.font = '9px JetBrains Mono, monospace';
      ctx.fillStyle = hudMuted;
      ctx.fillText(`${st.feePct}% fee`, hudX + hudW - 10, hudY + 14);

      // Total Closed Return row
      ctx.textAlign = 'left';
      ctx.font = '10px JetBrains Mono, monospace';
      ctx.fillStyle = hudMuted;
      ctx.fillText(`All (${st.totalTrades}T):`, hudX + 10, hudY + 33);
      ctx.font = 'bold 11px JetBrains Mono, monospace';
      ctx.fillStyle = st.cumulativePct >= 0 ? posCol : negCol;
      const totSign = st.cumulativePct >= 0 ? '+' : '';
      ctx.fillText(`${totSign}${st.cumulativePct.toFixed(2)}%`, hudX + 80, hudY + 33);
      ctx.textAlign = 'right';
      ctx.font = '9.5px JetBrains Mono, monospace';
      ctx.fillStyle = hudTitle;
      ctx.fillText(`WR ${st.winRate}% (${st.wins}W/${st.losses}L)`, hudX + hudW - 10, hudY + 33);

      // Visible Window + PF + Max DD row
      ctx.textAlign = 'left';
      ctx.font = '10px JetBrains Mono, monospace';
      ctx.fillStyle = hudMuted;
      ctx.fillText(`View (${visTotal}T):`, hudX + 10, hudY + 51);
      ctx.font = 'bold 10.5px JetBrains Mono, monospace';
      ctx.fillStyle = visPct >= 0 ? posCol : negCol;
      const visSign = visPct >= 0 ? '+' : '';
      ctx.fillText(`${visSign}${visPct.toFixed(2)}%`, hudX + 80, hudY + 51);
      ctx.textAlign = 'right';
      ctx.font = '9.5px JetBrains Mono, monospace';
      ctx.fillStyle = hudMuted;
      ctx.fillText(`PF ${st.profitFactor} | DD -${st.maxDrawdownPct.toFixed(1)}%`, hudX + hudW - 10, hudY + 51);

      // Best/Worst or Live Open Trade row
      ctx.textAlign = 'left';
      ctx.font = '9.5px JetBrains Mono, monospace';
      if (st.openTrade) {
        ctx.fillStyle = hudMuted;
        ctx.fillText(`Open ${st.openTrade.side}:`, hudX + 10, hudY + 70);
        ctx.font = 'bold 10.5px JetBrains Mono, monospace';
        ctx.fillStyle = st.openTrade.unrealizedPct >= 0 ? posCol : negCol;
        const oSign = st.openTrade.unrealizedPct >= 0 ? '+' : '';
        ctx.fillText(`${oSign}${st.openTrade.unrealizedPct.toFixed(2)}%`, hudX + 86, hudY + 70);
        ctx.textAlign = 'right';
        ctx.font = '9px JetBrains Mono, monospace';
        ctx.fillStyle = hudMuted;
        ctx.fillText(`@ ${this.formatPrice(st.openTrade.entryPrice)}`, hudX + hudW - 10, hudY + 70);

        ctx.textAlign = 'left';
        ctx.fillStyle = hudMuted;
        ctx.fillText(`Best: +${st.bestTradePct.toFixed(2)}%  Worst: ${st.worstTradePct.toFixed(2)}%`, hudX + 10, hudY + 86);
      } else {
        ctx.fillStyle = hudMuted;
        ctx.fillText(`Best: +${st.bestTradePct.toFixed(2)}%`, hudX + 10, hudY + 67);
        ctx.textAlign = 'right';
        ctx.fillText(`Worst: ${st.worstTradePct.toFixed(2)}%`, hudX + hudW - 10, hudY + 67);
      }
    }

    ctx.restore();
  }

  _ensureBtcStrategyOverlay(ind, candles, cache, indKey) {
    let series = cache.overlays.get(indKey);
    if (series) return series;
    const params = ind.params || {};
    if (ind.type === 'BTC_MACD_TRAIL') {
      series = IndicatorsEngine.calculateBtcMacdTrail(candles, params);
    } else if (ind.type === 'BTC_OBV_TREND') {
      series = IndicatorsEngine.calculateBtcObvTrend(candles, params);
    } else if (ind.type === 'BTC_SMA50_CROSS') {
      series = IndicatorsEngine.calculateBtcSmaCross(candles, params);
    }
    if (series) cache.overlays.set(indKey, series);
    return series;
  }

  _drawBtcStrategyOverlay(strat, candles, visRange, priceRange, areaH) {
    if (!strat || !strat.success || !candles || candles.length === 0) return;

    const ctx = this.ctx;
    ctx.save();

    // 1. Regime Strip (OBV Accumulation/Distribution subtle bottom ribbon)
    if (strat.kind === 'BTC_OBV_TREND' && strat.params?.showRegimeBg !== false && Array.isArray(strat.regime)) {
      const stripH = 5;
      const halfStep = Math.max(1, this.barSpacing * 0.5);
      for (let i = visRange.start; i <= visRange.end; i++) {
        const reg = strat.regime[i];
        if (!reg) continue;
        const x = this.barIndexToX(i);
        ctx.fillStyle = reg === 1 ? 'rgba(16, 185, 129, 0.35)' : 'rgba(239, 68, 68, 0.20)';
        ctx.fillRect(x - halfStep, areaH - stripH, halfStep * 2 + 0.5, stripH);
      }
    }

    // 2. Dynamic SMA 50 Trend Line & Close Fill (BTC #3)
    if (Array.isArray(strat.maLine)) {
      if (strat.params?.showFill !== false) {
        for (let i = Math.max(1, visRange.start); i <= visRange.end; i++) {
          const m0 = strat.maLine[i - 1], m1 = strat.maLine[i];
          if (m0 == null || m1 == null || isNaN(m0) || isNaN(m1)) continue;
          const x0 = this.barIndexToX(i - 1);
          const x1 = this.barIndexToX(i);
          const yC0 = this.priceToY(candles[i - 1].close, priceRange, areaH);
          const yC1 = this.priceToY(candles[i].close, priceRange, areaH);
          const yM0 = this.priceToY(m0, priceRange, areaH);
          const yM1 = this.priceToY(m1, priceRange, areaH);
          ctx.fillStyle = candles[i].close >= m1 ? 'rgba(16, 185, 129, 0.08)' : 'rgba(239, 68, 68, 0.08)';
          ctx.beginPath();
          ctx.moveTo(x0, yC0);
          ctx.lineTo(x1, yC1);
          ctx.lineTo(x1, yM1);
          ctx.lineTo(x0, yM0);
          ctx.closePath();
          ctx.fill();
        }
      }
      ctx.lineWidth = 2.2;
      for (let i = Math.max(1, visRange.start); i <= visRange.end; i++) {
        const m0 = strat.maLine[i - 1], m1 = strat.maLine[i];
        if (m0 == null || m1 == null || isNaN(m0) || isNaN(m1)) continue;
        ctx.strokeStyle = candles[i].close >= m1 ? '#10b981' : '#ef4444';
        ctx.beginPath();
        ctx.moveTo(this.barIndexToX(i - 1), this.priceToY(m0, priceRange, areaH));
        ctx.lineTo(this.barIndexToX(i), this.priceToY(m1, priceRange, areaH));
        ctx.stroke();
      }
    }

    // 3. Trade Entry -> Exit Connectors
    if (strat.params?.showTradeLines !== false && Array.isArray(strat.trades)) {
      ctx.lineWidth = 1.3;
      ctx.setLineDash([4, 4]);
      for (const tr of strat.trades) {
        if (tr.exitBar < visRange.start || tr.entryBar > visRange.end) continue;
        const x1 = this.barIndexToX(tr.entryBar);
        const y1 = this.priceToY(tr.entryPrice, priceRange, areaH);
        const x2 = this.barIndexToX(tr.exitBar);
        const y2 = this.priceToY(tr.exitPrice, priceRange, areaH);
        const win = tr.netPct >= 0;
        ctx.strokeStyle = win ? 'rgba(16, 185, 129, 0.72)' : 'rgba(239, 68, 68, 0.72)';
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      }
      ctx.setLineDash([]);
    }

    // 4. Trailing Stop Curve (when active)
    if (strat.params?.showTrail !== false && Array.isArray(strat.trailStop)) {
      ctx.lineWidth = 2.2;
      for (let i = visRange.start; i <= visRange.end; i++) {
        const val = strat.trailStop[i];
        const pos = strat.position ? strat.position[i] : 0;
        if (val == null || pos === 0) continue;
        const x = this.barIndexToX(i);
        const y = this.priceToY(val, priceRange, areaH);
        const color = pos === 1 ? '#22d3ee' : '#fb7185';
        const prevVal = i > visRange.start ? strat.trailStop[i - 1] : null;
        const prevPos = i > visRange.start && strat.position ? strat.position[i - 1] : 0;
        if (prevVal != null && prevPos === pos) {
          ctx.strokeStyle = color;
          ctx.beginPath();
          ctx.moveTo(this.barIndexToX(i - 1), this.priceToY(prevVal, priceRange, areaH));
          ctx.lineTo(x, y);
          ctx.stroke();
        } else {
          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.arc(x, y, 2.8, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // 5. BUY / SHORT / EXIT Signals & PnL Badges
    const placedBoxes = [];
    const drawPill = (x, yCenter, label, bg, border, fg, dir = 0) => {
      const txtW = ctx.measureText(label).width;
      const bW = txtW + 10;
      const bH = 15;
      const x1 = x - bW / 2 - 2;
      const x2 = x + bW / 2 + 2;
      let y = Math.max(12, Math.min(areaH - 14, yCenter));
      if (dir !== 0) {
        for (let step = 0; step < 3; step++) {
          const hit = placedBoxes.some(p => x1 < p.x2 && x2 > p.x1 && Math.abs(y - p.y) < 17);
          if (!hit) break;
          y = Math.max(12, Math.min(areaH - 14, y + dir * 18));
        }
      }
      placedBoxes.push({ x1: x - bW / 2 - 2, x2: x + bW / 2 + 2, y });
      ctx.fillStyle = bg;
      ctx.strokeStyle = border;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      if (typeof ctx.roundRect === 'function') ctx.roundRect(x - bW / 2, y - bH / 2, bW, bH, 4);
      else ctx.rect(x - bW / 2, y - bH / 2, bW, bH);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = fg;
      ctx.fillText(label, x, y);
    };

    ctx.font = 'bold 9px JetBrains Mono, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const showBadges = this.barSpacing >= 4.5;

    for (let i = visRange.start; i <= visRange.end; i++) {
      const x = this.barIndexToX(i);
      if (strat.buySignals[i]) {
        const yLow = this.priceToY(candles[i].low, priceRange, areaH);
        ctx.fillStyle = '#10b981';
        ctx.beginPath();
        ctx.moveTo(x, yLow + 5);
        ctx.lineTo(x - 4, yLow + 12);
        ctx.lineTo(x + 4, yLow + 12);
        ctx.closePath();
        ctx.fill();
        if (showBadges) {
          drawPill(x, Math.min(areaH - 14, yLow + 23), '▲ BUY', '#064e3b', '#10b981', '#34d399', 1);
        }
      } else if (strat.sellSignals[i]) {
        const yHigh = this.priceToY(candles[i].high, priceRange, areaH);
        ctx.fillStyle = '#ef4444';
        ctx.beginPath();
        ctx.moveTo(x, yHigh - 5);
        ctx.lineTo(x - 4, yHigh - 12);
        ctx.lineTo(x + 4, yHigh - 12);
        ctx.closePath();
        ctx.fill();
        if (showBadges) {
          drawPill(x, Math.max(12, yHigh - 23), '▼ SHORT', '#450a0a', '#ef4444', '#fca5a5', -1);
        }
      }

      if (strat.closeSignals[i]) {
        const ep = strat.exitPnlByBar ? strat.exitPnlByBar[i] : null;
        const yHigh = this.priceToY(candles[i].high, priceRange, areaH);
        const isWin = ep ? ep.netPct >= 0 : true;
        const isTrail = ep && ep.reason === 'Trailing Stop';
        const border = isWin ? '#10b981' : '#f59e0b';
        const bg = isWin ? '#064e3b' : '#451a03';
        const fg = isWin ? '#34d399' : '#fcd34d';
        const lbl = ep ? `${isTrail ? '🛡' : (isWin ? '✓' : '✕')} ${ep.netPct >= 0 ? '+' : ''}${ep.netPct.toFixed(1)}%` : '✕ EXIT';

        ctx.fillStyle = border;
        ctx.beginPath();
        ctx.arc(x, yHigh - 8, 3, 0, Math.PI * 2);
        ctx.fill();
        if (showBadges) {
          drawPill(x, Math.max(12, yHigh - 23), lbl, bg, border, fg, -1);
        }
      }
    }

    // 6. Compact Performance Stats HUD (Unified non-overlapping HUD layout)
    const st = strat.stats;
    const plotW = this.getChartArea().w;
    const hudRect = (st && strat.params?.showHud !== false)
      ? this._allocateHudRect(284, st.openTrade ? 74 : 58, { plotW, areaH, minPlotW: 320, minAreaH: 150 })
      : null;
    if (hudRect) {
      const isLight = this._isLightTheme();
      const hudBg = isLight ? 'rgba(255, 255, 255, 0.92)' : 'rgba(11, 15, 25, 0.88)';
      const accent = strat.kind === 'BTC_MACD_TRAIL' ? '#22d3ee' : (strat.kind === 'BTC_OBV_TREND' ? '#10b981' : '#ec4899');
      const hudBorder = isLight ? accent : accent + '88';
      const hudTitle = isLight ? '#0f172a' : '#e2e8f0';
      const hudMuted = isLight ? '#475569' : '#94a3b8';
      const posCol = isLight ? '#059669' : '#34d399';
      const negCol = isLight ? '#dc2626' : '#f87171';

      const { x: hudX, y: hudY, w: hudW, h: hudH } = hudRect;
      ctx.fillStyle = hudBg;
        ctx.strokeStyle = hudBorder;
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        if (typeof ctx.roundRect === 'function') ctx.roundRect(hudX, hudY, hudW, hudH, 6);
        else ctx.rect(hudX, hudY, hudW, hudH);
        ctx.fill();
        ctx.stroke();

        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.font = 'bold 10px JetBrains Mono, monospace';
        ctx.fillStyle = hudTitle;
        ctx.fillText(strat.title || strat.kind, hudX + 10, hudY + 14);

        ctx.textAlign = 'left';
        ctx.font = '10px JetBrains Mono, monospace';
        ctx.fillStyle = hudMuted;
        ctx.fillText(`All (${st.totalTrades}T):`, hudX + 10, hudY + 32);
        ctx.font = 'bold 10.5px JetBrains Mono, monospace';
        ctx.fillStyle = st.cumulativePct >= 0 ? posCol : negCol;
        ctx.fillText(`${st.cumulativePct >= 0 ? '+' : ''}${st.cumulativePct.toFixed(1)}%`, hudX + 80, hudY + 32);

        ctx.textAlign = 'right';
        ctx.font = '9.5px JetBrains Mono, monospace';
        ctx.fillStyle = hudTitle;
        ctx.fillText(`WR ${st.winRate}% | PF ${st.profitFactor}`, hudX + hudW - 10, hudY + 32);

        ctx.textAlign = 'left';
        ctx.font = '9.5px JetBrains Mono, monospace';
        ctx.fillStyle = hudMuted;
        ctx.fillText(`Max DD: -${st.maxDrawdownPct.toFixed(1)}%`, hudX + 10, hudY + 48);

        if (st.openTrade) {
          ctx.textAlign = 'left';
          ctx.fillStyle = st.openTrade.unrealizedPct >= 0 ? posCol : negCol;
          ctx.font = 'bold 9.5px JetBrains Mono, monospace';
          const uSign = st.openTrade.unrealizedPct >= 0 ? '+' : '';
          const tStr = st.openTrade.trailStop ? ` | Trail ${this.formatPrice(st.openTrade.trailStop)}` : '';
          ctx.fillText(`Open ${st.openTrade.side}: ${uSign}${st.openTrade.unrealizedPct.toFixed(1)}%${tStr}`, hudX + 10, hudY + 63);
        }
    }

    ctx.restore();
  }

  _ensureBuffettValueOverlay(ind, candles, cache, indKey) {
    const fund = this._stockFundamentals || null;
    const fundStamp = fund
      ? `${fund.symbol || ''}_${fund.updatedAt || 0}_${fund.source || ''}_${(fund.points || []).length}`
      : 'loading';
    const fullKey = `${indKey}_${fundStamp}`;
    let res = cache.overlays.get(fullKey);
    if (!res && typeof IndicatorsEngine !== 'undefined' && typeof IndicatorsEngine.calculateBuffettValueOverlay === 'function') {
      res = IndicatorsEngine.calculateBuffettValueOverlay(candles, ind.params || {}, fund);
      if (res) cache.overlays.set(fullKey, res);
    }
    return res;
  }

  _drawBuffettValueOverlay(bv, candles, visRange, priceRange, areaH) {
    if (!bv) return;
    const ctx = this.ctx;
    const plotW = this.getChartArea().w;
    const isLight = this._isLightTheme();

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, plotW, areaH);
    ctx.clip();

    const drawLineSeries = (arr, color, width, dash = []) => {
      if (!Array.isArray(arr)) return;
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.setLineDash(dash);
      ctx.beginPath();
      let started = false;
      for (let i = visRange.start; i <= visRange.end; i++) {
        const v = arr[i];
        if (v === null || v === undefined || !Number.isFinite(v)) {
          started = false;
          continue;
        }
        const x = this.barIndexToX(i);
        const y = this.priceToY(v, priceRange, areaH);
        if (!started) { ctx.moveTo(x, y); started = true; }
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.restore();
    };

    if (bv.hasData) {
      if (bv.params?.showZones !== false) {
        const stripW = Math.max(1.5, this.barSpacing * 0.9);
        for (let i = visRange.start; i <= visRange.end; i++) {
          const c = candles[i].close;
          const mos = bv.mosLine[i];
          const ov = bv.overvaluedLine[i];
          const x = this.barIndexToX(i);
          if (mos !== null && c <= mos) {
            const yMos = this.priceToY(mos, priceRange, areaH);
            const yCl = this.priceToY(c, priceRange, areaH);
            ctx.fillStyle = isLight ? 'rgba(16, 185, 129, 0.14)' : 'rgba(16, 185, 129, 0.16)';
            ctx.fillRect(x - stripW / 2, Math.min(yMos, yCl), stripW, Math.max(2, Math.abs(yCl - yMos)));
          } else if (ov !== null && c >= ov) {
            const yOv = this.priceToY(ov, priceRange, areaH);
            const yCl = this.priceToY(c, priceRange, areaH);
            ctx.fillStyle = isLight ? 'rgba(239, 68, 68, 0.12)' : 'rgba(239, 68, 68, 0.14)';
            ctx.fillRect(x - stripW / 2, Math.min(yOv, yCl), stripW, Math.max(2, Math.abs(yCl - yOv)));
          }
        }
      }

      drawLineSeries(bv.intrinsicValue, '#f59e0b', 2.0, []);
      drawLineSeries(bv.mosLine, '#10b981', 1.6, [5, 4]);
      drawLineSeries(bv.overvaluedLine, '#ef4444', 1.4, [4, 4]);

      let lastIdx = visRange.end;
      while (lastIdx >= visRange.start && bv.intrinsicValue[lastIdx] === null) lastIdx--;
      if (lastIdx >= visRange.start) {
        const xEnd = Math.min(plotW - 6, this.barIndexToX(lastIdx) + 8);
        const drawTag = (val, txt, bg, fg) => {
          if (val === null || val === undefined || !Number.isFinite(val)) return;
          const y = this.priceToY(val, priceRange, areaH);
          if (y < 10 || y > areaH - 10) return;
          ctx.font = 'bold 9.5px JetBrains Mono, monospace';
          const tw = ctx.measureText(txt).width + 8;
          const tx = Math.min(plotW - tw - 4, xEnd);
          ctx.fillStyle = bg;
          ctx.fillRect(tx, y - 8, tw, 16);
          ctx.fillStyle = fg;
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillText(txt, tx + 4, y);
        };
        const sm = bv.summary || {};
        drawTag(bv.intrinsicValue[lastIdx], `Fair ${this.formatPrice(bv.intrinsicValue[lastIdx])}`, 'rgba(245, 158, 11, 0.92)', '#0f172a');
        drawTag(bv.mosLine[lastIdx], `MOS -${bv.params?.marginOfSafetyPct || 25}% ${this.formatPrice(bv.mosLine[lastIdx])}`, 'rgba(16, 185, 129, 0.92)', '#022c22');
        if (sm.discountPct !== null && sm.discountPct !== undefined && sm.discountPct <= -(bv.params?.overvaluedPct || 35) * 0.6) {
          drawTag(bv.overvaluedLine[lastIdx], `Overval ${this.formatPrice(bv.overvaluedLine[lastIdx])}`, 'rgba(239, 68, 68, 0.92)', '#ffffff');
        }
      }

      const showBadges = this.barSpacing >= 4.0;
      ctx.font = 'bold 9px JetBrains Mono, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (let i = visRange.start; i <= visRange.end; i++) {
        const x = this.barIndexToX(i);
        if (bv.buySignals && bv.buySignals[i]) {
          const yLow = this.priceToY(candles[i].low, priceRange, areaH);
          ctx.fillStyle = '#10b981';
          ctx.beginPath();
          ctx.moveTo(x, yLow + 5);
          ctx.lineTo(x - 4.5, yLow + 13);
          ctx.lineTo(x + 4.5, yLow + 13);
          ctx.closePath();
          ctx.fill();
          if (showBadges) {
            const lbl = '🎯 BUFFETT BUY';
            const tw = ctx.measureText(lbl).width + 10;
            const py = Math.min(areaH - 14, yLow + 24);
            ctx.fillStyle = '#064e3b';
            ctx.strokeStyle = '#10b981';
            ctx.lineWidth = 1.1;
            ctx.beginPath();
            if (typeof ctx.roundRect === 'function') ctx.roundRect(x - tw / 2, py - 8, tw, 16, 4);
            else ctx.rect(x - tw / 2, py - 8, tw, 16);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = '#34d399';
            ctx.fillText(lbl, x, py);
          }
        } else if ((bv.closeSignals && bv.closeSignals[i]) || (bv.rawSell && bv.rawSell[i])) {
          const yHigh = this.priceToY(candles[i].high, priceRange, areaH);
          ctx.fillStyle = '#ef4444';
          ctx.beginPath();
          ctx.moveTo(x, yHigh - 5);
          ctx.lineTo(x - 4.5, yHigh - 13);
          ctx.lineTo(x + 4.5, yHigh - 13);
          ctx.closePath();
          ctx.fill();
          if (showBadges) {
            const lbl = '⚠️ OVERVALUED';
            const tw = ctx.measureText(lbl).width + 10;
            const py = Math.max(14, yHigh - 24);
            ctx.fillStyle = '#450a0a';
            ctx.strokeStyle = '#ef4444';
            ctx.lineWidth = 1.1;
            ctx.beginPath();
            if (typeof ctx.roundRect === 'function') ctx.roundRect(x - tw / 2, py - 8, tw, 16, 4);
            else ctx.rect(x - tw / 2, py - 8, tw, 16);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = '#fca5a5';
            ctx.fillText(lbl, x, py);
          }
        }
      }
    }

    const hudRect = bv.params?.showHud !== false
      ? this._allocateHudRect(316, bv.hasData ? 102 : 48, { plotW, areaH, minPlotW: 320, minAreaH: 150 })
      : null;
    if (hudRect) {
      const hudBg = isLight ? 'rgba(255, 255, 255, 0.94)' : 'rgba(11, 15, 25, 0.90)';
      const hudTitle = isLight ? '#0f172a' : '#f1f5f9';
      const hudMuted = isLight ? '#475569' : '#94a3b8';
      const posCol = isLight ? '#059669' : '#34d399';
      const negCol = isLight ? '#dc2626' : '#f87171';
      const warnCol = isLight ? '#d97706' : '#fbbf24';

      const { x: hudX, y: hudY, w: hudW, h: hudH } = hudRect;
      {
        const sm = bv.summary || {};
        const verdict = sm.verdict || (bv.isEquity === false ? 'EQUITY ONLY' : 'LOADING…');
        const accent = !bv.hasData ? '#64748b'
          : (verdict.includes('BUY') || verdict === 'UNDERVALUED' ? '#10b981'
            : (verdict.includes('OVERVALUED') || verdict.includes('TRAP') ? '#ef4444' : '#f59e0b'));

        ctx.fillStyle = hudBg;
        ctx.strokeStyle = isLight ? accent : accent + '99';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        if (typeof ctx.roundRect === 'function') ctx.roundRect(hudX, hudY, hudW, hudH, 7);
        else ctx.rect(hudX, hudY, hudW, hudH);
        ctx.fill();
        ctx.stroke();

        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.font = 'bold 10px JetBrains Mono, monospace';
        ctx.fillStyle = hudTitle;
        const modelTag = String(bv.params?.model || 'adaptive').toUpperCase();
        ctx.fillText(`🎩 INTELLIGENT INVESTOR (${modelTag})`, hudX + 10, hudY + 14);

        if (!bv.hasData) {
          ctx.font = '9.5px JetBrains Mono, monospace';
          ctx.fillStyle = hudMuted;
          const msg = bv.isEquity === false
            ? 'Switch to a Stock (e.g. AAPL, NVDA, BGEO.L)'
            : (bv.source === 'LOADING' ? 'Fetching Yahoo Fundamentals…' : 'Fundamental data unavailable');
          ctx.fillText(msg, hudX + 10, hudY + 33);
        } else {
          const disc = sm.discountPct;
          const discStr = (disc !== null && disc !== undefined && Number.isFinite(disc))
            ? `${disc >= 0 ? '+' : ''}${disc.toFixed(1)}% MOS`
            : '';
          ctx.textAlign = 'right';
          ctx.font = 'bold 9.5px JetBrains Mono, monospace';
          ctx.fillStyle = verdict.includes('BUY') || verdict === 'UNDERVALUED' ? posCol
            : (verdict.includes('OVERVALUED') || verdict.includes('TRAP') ? negCol : warnCol);
          ctx.fillText(`${verdict}${discStr ? ` (${discStr})` : ''}`, hudX + hudW - 10, hudY + 31);

          ctx.textAlign = 'left';
          ctx.font = '9.5px JetBrains Mono, monospace';
          ctx.fillStyle = hudMuted;
          const curTag = bv.currency && bv.currency !== 'USD' ? ` ${bv.currency}` : '';
          const fvStr = sm.activeFairValue ? `${this.formatPrice(sm.activeFairValue)}${curTag}` : '--';
          const grStr = sm.grahamNumber ? `${this.formatPrice(sm.grahamNumber)}` : '--';
          ctx.fillText(`Fair: ${fvStr}`, hudX + 10, hudY + 31);

          ctx.fillStyle = hudTitle;
          const mosStr = sm.activeMosTarget ? this.formatPrice(sm.activeMosTarget) : '--';
          ctx.fillText(`Graham #: ${grStr}  |  MOS Target: ${mosStr}`, hudX + 10, hudY + 50);

          const peStr = sm.pe ? `${sm.pe.toFixed(1)}x` : '--';
          const pbStr = sm.pb ? `${sm.pb.toFixed(2)}x` : '--';
          const pfcfStr = sm.pfcf ? `${sm.pfcf.toFixed(1)}x` : '--';
          const pegStr = sm.pegRatio ? sm.pegRatio.toFixed(2) : '--';
          ctx.fillStyle = hudMuted;
          ctx.fillText(`P/E ${peStr} · P/B ${pbStr} · P/FCF ${pfcfStr} · PEG ${pegStr}`, hudX + 10, hudY + 68);

          const roeStr = sm.roePct !== null && sm.roePct !== undefined ? `${sm.roePct.toFixed(1)}%` : '--';
          const deStr = sm.debtToEquity !== null && sm.debtToEquity !== undefined ? sm.debtToEquity.toFixed(2) : '--';
          const fStr = sm.piotroskiFScore !== null && sm.piotroskiFScore !== undefined ? `${sm.piotroskiFScore}/9` : '--';
          const moatStr = sm.moatScore !== null && sm.moatScore !== undefined ? `${sm.moatScore}` : '--';
          ctx.fillStyle = (sm.moatScore || 0) >= 70 ? posCol : ((sm.moatScore || 0) < 40 ? negCol : hudTitle);
          ctx.fillText(`ROE ${roeStr} · D/E ${deStr} · F-Score ${fStr} · Moat ${moatStr}/100`, hudX + 10, hudY + 86);
        }
      }
    }

    ctx.restore();
  }

  _ensureLiquidityMap(ind, candles) {
    if (!ind || !candles || candles.length < 5 || typeof IndicatorsEngine === 'undefined' || typeof IndicatorsEngine.calculateLiquidityHeatmap !== 'function') {
      return null;
    }
    const cache = this._ensureIndicatorCache(candles);
    const params = ind.params || {};
    const oiList = this._futuresMetrics?.openInterest;
    const oiStamp = Array.isArray(oiList) && oiList.length > 0
      ? `${this._futuresMetrics.source || ''}_${oiList.length}_${oiList[oiList.length - 1].time}`
      : 'no_oi';
    const obStamp = this.orderbook
      ? `${this.orderbook.source || ''}_${this.orderbook.bestBid || 0}_${this.orderbook.bestAsk || 0}_${(this.orderbook.futuresWalls?.bidWalls?.length || 0)}`
      : 'no_ob';
    const indKey = `${this._getIndParamKey(ind)}_${oiStamp}_${obStamp}`;
    let liq = cache.overlays.get(indKey);
    if (!liq) {
      const prefix = `${this._getIndParamKey(ind)}_`;
      for (const k of Array.from(cache.overlays.keys())) {
        if (k.startsWith(prefix)) cache.overlays.delete(k);
      }
      liq = IndicatorsEngine.calculateLiquidityHeatmap(candles, params, this._futuresMetrics, this.orderbook);
      cache.overlays.set(indKey, liq);
    }
    return liq;
  }

  _coinglassHeatColor(t, alpha = 0.85) {
    const v = Math.max(0, Math.min(1, t));
    let r = 18, g = 13, b = 43;
    if (v < 0.25) {
      const k = v / 0.25;
      r = Math.round(18 + (59 - 18) * k);
      g = Math.round(13 + (15 - 13) * k);
      b = Math.round(43 + (112 - 43) * k);
    } else if (v < 0.55) {
      const k = (v - 0.25) / 0.30;
      r = Math.round(59 + (13 - 59) * k);
      g = Math.round(15 + (148 - 15) * k);
      b = Math.round(112 + (136 - 112) * k);
    } else if (v < 0.80) {
      const k = (v - 0.55) / 0.25;
      r = Math.round(13 + (34 - 13) * k);
      g = Math.round(148 + (197 - 148) * k);
      b = Math.round(136 + (94 - 136) * k);
    } else {
      const k = (v - 0.80) / 0.20;
      r = Math.round(34 + (250 - 34) * k);
      g = Math.round(197 + (224 - 197) * k);
      b = Math.round(94 + (50 - 94) * k);
    }
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  _formatUsdCompact(usd) {
    const val = Number(usd || 0);
    if (!isFinite(val) || val <= 0) return '$0';
    if (val >= 1e9) return `$${(val / 1e9).toFixed(2)}B`;
    if (val >= 1e6) return `$${(val / 1e6).toFixed(1)}M`;
    if (val >= 1e3) return `$${(val / 1e3).toFixed(0)}K`;
    return `$${val.toFixed(0)}`;
  }

  _renderLiquidityMapBackdrop(candles, visRange, priceRange, areaH) {
    if (!candles || candles.length < 5 || !this.indicators) return;
    const liqInd = this.indicators.find(i => i && i.enabled && i.overlay !== false && !i.hidden && i.type === 'LIQUIDITY_MAP');
    if (!liqInd) return;

    const liq = this._ensureLiquidityMap(liqInd, candles);
    if (!liq || !liq.success) return;

    const ctx = this.ctx;
    const chartW = this.getChartArea().w;
    const mode = liq.params?.displayMode || 'smart';

    ctx.save();

    if (mode === 'heatmap' && Array.isArray(liq.matrix) && liq.matrix.length > 0) {
      const matMax = Math.max(1, liq.matrixMaxUsd || liq.maxBinUsd || 1);
      const yGridTop = this.priceToY(liq.gridMax, priceRange, areaH);
      const yGridBot = this.priceToY(liq.gridMin, priceRange, areaH);
      const clampTop = Math.max(0, yGridTop);
      const clampBot = Math.min(areaH, yGridBot);
      if (clampBot > clampTop) {
        ctx.fillStyle = 'rgba(14, 9, 34, 0.58)';
        ctx.fillRect(0, clampTop, chartW, clampBot - clampTop);
      }

      const barW = Math.max(1, Math.ceil(this.barSpacing || 6));
      const precomputedBins = (liq.bins || []).map(bin => {
        const yTop = this.priceToY(bin.high, priceRange, areaH);
        const yBot = this.priceToY(bin.low, priceRange, areaH);
        if (yBot < 0 || yTop > areaH) return null;
        return { yTop, h: Math.max(1.5, yBot - yTop + 0.5) };
      });
      for (let i = visRange.start; i <= visRange.end; i++) {
        const mIdx = i - liq.startIdx;
        if (mIdx < 0 || mIdx >= liq.matrix.length) continue;
        const col = liq.matrix[mIdx];
        const x = this.barIndexToX(i) - barW / 2;
        const cellW = (i === candles.length - 1) ? Math.max(barW, chartW - x) : (barW + 0.5);

        for (let b = 0; b < precomputedBins.length; b++) {
          const geom = precomputedBins[b];
          if (!geom) continue;
          const val = col[b];
          if (val <= 0) continue;
          const intensity = Math.min(1, Math.pow(val / matMax, 0.72));
          if (intensity < 0.04) continue;
          ctx.fillStyle = this._coinglassHeatColor(intensity, 0.22 + intensity * 0.44);
          ctx.fillRect(x, geom.yTop, cellW, geom.h);
        }
      }
    } else {
      // Clean Smart Zones Backdrop: gentle horizontal bands for top magnets + Liquidity Void regions
      const zoneStartX = Math.floor(chartW * 0.35);
      for (const m of (liq.magnets || [])) {
        const yTop = this.priceToY(m.high, priceRange, areaH);
        const yBot = this.priceToY(m.low, priceRange, areaH);
        if (yBot < 0 || yTop > areaH) continue;
        const bandH = Math.max(4, yBot - yTop);
        const alpha = 0.05 + m.strength * 0.08;
        ctx.fillStyle = m.side === 'ABOVE'
          ? `rgba(250, 204, 21, ${alpha})`
          : `rgba(16, 185, 129, ${alpha})`;
        ctx.fillRect(zoneStartX, yTop, chartW - zoneStartX, bandH);
      }

      if (liq.params?.showVoids !== false) {
        for (const vd of [liq.voidBelow, liq.voidAbove]) {
          if (!vd) continue;
          const y1 = this.priceToY(Math.max(vd.fromPrice, vd.toPrice), priceRange, areaH);
          const y2 = this.priceToY(Math.min(vd.fromPrice, vd.toPrice), priceRange, areaH);
          if (y2 < 0 || y1 > areaH) continue;
          const topY = Math.max(0, y1);
          const botY = Math.min(areaH, y2);
          if (botY - topY < 6) continue;
          ctx.fillStyle = 'rgba(139, 92, 246, 0.075)';
          ctx.fillRect(zoneStartX, topY, chartW - zoneStartX, botY - topY);
        }
      }
    }

    ctx.restore();
  }

  _drawLiquidityMapOverlay(liq, candles, visRange, priceRange, areaH) {
    if (!liq || !liq.success || !candles || candles.length === 0) return;

    const ctx = this.ctx;
    const chartW = this.getChartArea().w;
    const isLight = this._isLightTheme();

    ctx.save();

    // 1. Right-Edge Coinglass Density Scale (compact 48px strip)
    const maxProfW = Math.min(52, Math.floor(chartW * 0.14));
    for (const bin of (liq.bins || [])) {
      if (bin.totalUsd <= 0 || bin.intensity < 0.04) continue;
      const yTop = this.priceToY(bin.high, priceRange, areaH);
      const yBot = this.priceToY(bin.low, priceRange, areaH);
      if (yBot < 0 || yTop > areaH) continue;
      const h = Math.max(1.5, yBot - yTop);
      const w = Math.max(3, Math.round(Math.pow(bin.intensity, 0.78) * maxProfW));
      ctx.fillStyle = this._coinglassHeatColor(bin.intensity, 0.76);
      ctx.fillRect(chartW - w - 2, yTop, w, h);
    }

    // 2. Key Magnet Zone Lines & Non-Overlapping Labels
    const magnetsSorted = [...(liq.magnets || [])].sort((a, b) => b.usd - a.usd);
    const placedLabelYs = [];
    const minLabelGap = 19;
    const lineStartX = Math.floor(chartW * 0.42);
    const labelAnchorX = chartW - maxProfW - 8;

    ctx.font = 'bold 9.5px JetBrains Mono, monospace';
    ctx.textBaseline = 'middle';

    for (const m of magnetsSorted) {
      const y = this.priceToY(m.price, priceRange, areaH);
      if (y < 8 || y > areaH - 8) continue;

      const isAbove = m.side === 'ABOVE';
      const lineCol = isAbove ? 'rgba(250, 204, 21, 0.65)' : 'rgba(52, 211, 153, 0.65)';
      ctx.strokeStyle = lineCol;
      ctx.lineWidth = m.strength > 0.7 ? 1.5 : 1.1;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo(lineStartX, y);
      ctx.lineTo(chartW - 4, y);
      ctx.stroke();
      ctx.setLineDash([]);

      const collides = placedLabelYs.some(py => Math.abs(py - y) < minLabelGap);
      if (!collides && chartW > 220) {
        placedLabelYs.push(y);
        const dirTag = isAbove ? 'Short' : 'Long';
        const srcTag = m.obUsd > m.liqUsd ? 'OB' : `${m.dominantLev} ${dirTag}`;
        const text = `🧲 ${this.formatPrice(m.price)} • ${this._formatUsdCompact(m.usd)} (${srcTag})`;
        const txtW = ctx.measureText(text).width;
        const pillW = txtW + 12;
        const pillH = 16;
        const pillX = Math.max(8, labelAnchorX - pillW);
        const pillY = y - pillH / 2;

        ctx.fillStyle = isLight ? 'rgba(255, 255, 255, 0.92)' : 'rgba(13, 17, 28, 0.88)';
        ctx.strokeStyle = isAbove ? '#f59e0b' : '#10b981';
        ctx.lineWidth = 1;
        ctx.beginPath();
        if (typeof ctx.roundRect === 'function') ctx.roundRect(pillX, pillY, pillW, pillH, 4);
        else ctx.rect(pillX, pillY, pillW, pillH);
        ctx.fill();
        ctx.stroke();

        ctx.textAlign = 'left';
        ctx.fillStyle = isAbove ? (isLight ? '#b45309' : '#fde047') : (isLight ? '#047857' : '#6ee7b7');
        ctx.fillText(text, pillX + 6, y);
      }
    }

    // 3. Liquidity Void ("Empty Space") Labels
    if (liq.params?.showVoids !== false && chartW > 260) {
      for (const vd of [liq.voidBelow, liq.voidAbove]) {
        if (!vd) continue;
        const y1 = this.priceToY(Math.max(vd.fromPrice, vd.toPrice), priceRange, areaH);
        const y2 = this.priceToY(Math.min(vd.fromPrice, vd.toPrice), priceRange, areaH);
        const topY = Math.max(10, y1);
        const botY = Math.min(areaH - 10, y2);
        if (botY - topY < 22) continue;

        const midY = (topY + botY) * 0.5;
        const arrow = vd.direction === 'BELOW' ? '↓' : '↑';
        const pctSign = vd.direction === 'ABOVE' ? '+' : '-';
        const voidText = `🕳️ სიცარიელე ${arrow} ${this.formatPrice(vd.toPrice)}-მდე (${pctSign}${vd.gapPct.toFixed(1)}%)`;
        const txtW = ctx.measureText(voidText).width;
        const pillW = txtW + 14;
        const pillH = 18;
        const pillX = Math.max(12, Math.floor(chartW * 0.56) - pillW / 2);

        ctx.strokeStyle = 'rgba(167, 139, 250, 0.55)';
        ctx.lineWidth = 1;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(pillX - 6, topY + 2);
        ctx.lineTo(pillX - 6, botY - 2);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.fillStyle = isLight ? 'rgba(245, 243, 255, 0.94)' : 'rgba(30, 18, 62, 0.90)';
        ctx.strokeStyle = 'rgba(167, 139, 250, 0.75)';
        ctx.beginPath();
        if (typeof ctx.roundRect === 'function') ctx.roundRect(pillX, midY - pillH / 2, pillW, pillH, 4);
        else ctx.rect(pillX, midY - pillH / 2, pillW, pillH);
        ctx.fill();
        ctx.stroke();

        ctx.textAlign = 'center';
        ctx.fillStyle = isLight ? '#5b21b6' : '#ddd6fe';
        ctx.fillText(voidText, pillX + pillW / 2, midY);
      }
    }

    // 4. Compact Georgian Summary HUD (Unified non-overlapping HUD layout)
    const st = liq.summary;
    const liqHudRect = (st && liq.params?.showHud !== false)
      ? this._allocateHudRect(286, 98, { rightInset: maxProfW + 2, plotW: chartW, areaH, minPlotW: 340, minAreaH: 180 })
      : null;
    if (liqHudRect) {
      const { x: hudX, y: hudY, w: hudW, h: hudH } = liqHudRect;

      const hudBg = isLight ? 'rgba(255, 255, 255, 0.92)' : 'rgba(11, 15, 25, 0.89)';
      const hudBorder = isLight ? 'rgba(245, 158, 11, 0.48)' : 'rgba(250, 204, 21, 0.38)';
      const hudTitle = isLight ? '#0f172a' : '#f1f5f9';
      const hudMuted = isLight ? '#475569' : '#94a3b8';

      ctx.fillStyle = hudBg;
      ctx.strokeStyle = hudBorder;
      ctx.lineWidth = 1;
      ctx.beginPath();
      if (typeof ctx.roundRect === 'function') ctx.roundRect(hudX, hudY, hudW, hudH, 6);
      else ctx.rect(hudX, hudY, hudW, hudH);
      ctx.fill();
      ctx.stroke();

      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.font = 'bold 10px JetBrains Mono, monospace';
      ctx.fillStyle = hudTitle;
      ctx.fillText('🧲 ლიკვიდობის რუკა', hudX + 10, hudY + 14);

      const qLabel = st.dataQuality === 'LIVE_HYBRID'
        ? 'Live Futures+OB'
        : (st.dataQuality === 'FUTURES_LIVE' ? 'Live Futures' : (st.dataQuality === 'ORDERBOOK_LIVE' ? 'Live OB' : 'Estimated'));
      ctx.textAlign = 'right';
      ctx.font = '9px JetBrains Mono, monospace';
      ctx.fillStyle = st.dataQuality === 'ESTIMATED' ? '#f59e0b' : '#10b981';
      ctx.fillText(qLabel, hudX + hudW - 10, hudY + 14);

      // Nearest Above
      ctx.textAlign = 'left';
      ctx.font = '9.5px JetBrains Mono, monospace';
      ctx.fillStyle = hudMuted;
      ctx.fillText('⬆️ ზედა მაგნიტი:', hudX + 10, hudY + 34);
      ctx.textAlign = 'right';
      ctx.fillStyle = isLight ? '#b45309' : '#fde047';
      const aboveTxt = st.nearestAbove
        ? `${this.formatPrice(st.nearestAbove.price)} (${this._formatUsdCompact(st.nearestAbove.usd)} • +${st.nearestAbove.distPct.toFixed(1)}%)`
        : 'არ ჩანს დიაპაზონში';
      ctx.fillText(aboveTxt, hudX + hudW - 10, hudY + 34);

      // Nearest Below
      ctx.textAlign = 'left';
      ctx.fillStyle = hudMuted;
      ctx.fillText('⬇️ ქვედა მაგნიტი:', hudX + 10, hudY + 52);
      ctx.textAlign = 'right';
      ctx.fillStyle = isLight ? '#047857' : '#6ee7b7';
      const belowTxt = st.nearestBelow
        ? `${this.formatPrice(st.nearestBelow.price)} (${this._formatUsdCompact(st.nearestBelow.usd)} • ${st.nearestBelow.distPct.toFixed(1)}%)`
        : 'არ ჩანს დიაპაზონში';
      ctx.fillText(belowTxt, hudX + hudW - 10, hudY + 52);

      // Bias row
      ctx.textAlign = 'left';
      ctx.fillStyle = hudMuted;
      ctx.fillText('⚖️ მიზიდულობა:', hudX + 10, hudY + 70);
      ctx.textAlign = 'right';
      let biasText = 'დაბალანსებული';
      let biasCol = hudTitle;
      if (st.magnetBias === 'UP') {
        biasText = `⬆️ ზემოთ მეტია (${this._formatUsdCompact(st.totalAboveUsd)})`;
        biasCol = isLight ? '#b45309' : '#fde047';
      } else if (st.magnetBias === 'DOWN') {
        biasText = `⬇️ ქვემოთ მეტია (${this._formatUsdCompact(st.totalBelowUsd)})`;
        biasCol = isLight ? '#047857' : '#6ee7b7';
      }
      ctx.fillStyle = biasCol;
      ctx.fillText(biasText, hudX + hudW - 10, hudY + 70);

      // Void warning row
      ctx.textAlign = 'left';
      ctx.font = 'bold 9px JetBrains Mono, monospace';
      if (st.voidBelow) {
        ctx.fillStyle = isLight ? '#7c3aed' : '#c4b5fd';
        ctx.fillText(`⚠️ ქვემოთ სიცარიელეა ${this.formatPrice(st.voidBelow.toPrice)}-მდე!`, hudX + 10, hudY + 87);
      } else if (st.voidAbove) {
        ctx.fillStyle = isLight ? '#7c3aed' : '#c4b5fd';
        ctx.fillText(`⚠️ ზემოთ სიცარიელეა ${this.formatPrice(st.voidAbove.toPrice)}-მდე!`, hudX + 10, hudY + 87);
      } else {
        ctx.fillStyle = hudMuted;
        ctx.fillText('✅ უახლოეს ზონებში ლიკვიდობა თანაბარია', hudX + 10, hudY + 87);
      }
    }

    ctx.restore();
  }

  _drawEmaStretchDivOverlay(esd, candles, visRange, priceRange, areaH) {
    if (!esd || !esd.success || !candles || candles.length === 0) return;
    const ctx = this.ctx;
    const params = esd.params || {};
    const emaArr = esd.ema;
    const tension = esd.tension;
    const isLight = this._isLightTheme();
    const chartW = this.getChartArea().w;

    ctx.save();

    // 1. Subtle "Overheating Glow" Fill ONLY when tension exceeds extreme threshold
    if (params.showGlow !== false && emaArr && tension) {
      const halfBar = Math.max(1, this.barSpacing * 0.5);
      for (let i = visRange.start; i <= visRange.end; i++) {
        const eVal = emaArr[i];
        const t = tension[i] || 0;
        if (eVal === null || eVal === undefined) continue;
        if (params.showSellSignals !== false && t >= 80) {
          const x = this.barIndexToX(i);
          const yTop = this.priceToY(candles[i].high, priceRange, areaH);
          const yBot = this.priceToY(eVal, priceRange, areaH);
          const top = Math.min(yTop, yBot);
          const h = Math.abs(yBot - yTop);
          const intensity = Math.min(1, (t - 75) / 25);
          ctx.fillStyle = `rgba(239, 68, 68, ${(0.06 + intensity * 0.12).toFixed(3)})`;
          ctx.fillRect(x - halfBar, top, this.barSpacing, Math.max(1, h));
        } else if (params.showBuySignals && t <= -80) {
          const x = this.barIndexToX(i);
          const yTop = this.priceToY(eVal, priceRange, areaH);
          const yBot = this.priceToY(candles[i].low, priceRange, areaH);
          const top = Math.min(yTop, yBot);
          const h = Math.abs(yBot - yTop);
          const intensity = Math.min(1, (Math.abs(t) - 75) / 25);
          ctx.fillStyle = `rgba(16, 185, 129, ${(0.06 + intensity * 0.12).toFixed(3)})`;
          ctx.fillRect(x - halfBar, top, this.barSpacing, Math.max(1, h));
        }
      }

      // Faint extreme band arc only across hot stretches so chart stays uncluttered
      if (params.showSellSignals !== false && esd.upperExtremeBand) {
        ctx.strokeStyle = isLight ? 'rgba(220, 38, 38, 0.35)' : 'rgba(248, 113, 113, 0.35)';
        ctx.lineWidth = 1;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        let started = false;
        for (let i = visRange.start; i <= visRange.end; i++) {
          const bandVal = esd.upperExtremeBand[i];
          if (bandVal === null || (tension[i] || 0) < 70) {
            started = false;
            continue;
          }
          const x = this.barIndexToX(i);
          const y = this.priceToY(bandVal, priceRange, areaH);
          if (!started) { ctx.moveTo(x, y); started = true; }
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
        ctx.setLineDash([]);
      }
      if (params.showBuySignals && esd.lowerExtremeBand) {
        ctx.strokeStyle = isLight ? 'rgba(5, 150, 105, 0.35)' : 'rgba(52, 211, 153, 0.35)';
        ctx.lineWidth = 1;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        let started = false;
        for (let i = visRange.start; i <= visRange.end; i++) {
          const bandVal = esd.lowerExtremeBand[i];
          if (bandVal === null || (tension[i] || 0) > -70) {
            started = false;
            continue;
          }
          const x = this.barIndexToX(i);
          const y = this.priceToY(bandVal, priceRange, areaH);
          if (!started) { ctx.moveTo(x, y); started = true; }
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    // 2. Dynamic-Color EMA 21 Line (Cool Blue -> Amber/Red above -> Cyan/Emerald below)
    if (emaArr) {
      ctx.lineWidth = 2.1;
      for (let i = visRange.start + 1; i <= visRange.end; i++) {
        const v1 = emaArr[i - 1];
        const v2 = emaArr[i];
        if (v1 === null || v2 === null || isNaN(v1) || isNaN(v2)) continue;
        const t = tension ? (tension[i] || 0) : 0;
        let col = '#38bdf8';
        if (params.showSellSignals !== false && t >= 85) col = '#ef4444';
        else if (params.showSellSignals !== false && t >= 60) col = '#f59e0b';
        else if (params.showBuySignals && t <= -85) col = '#10b981';
        else if (params.showBuySignals && t <= -60) col = '#06b6d4';

        ctx.strokeStyle = col;
        ctx.beginPath();
        ctx.moveTo(this.barIndexToX(i - 1), this.priceToY(v1, priceRange, areaH));
        ctx.lineTo(this.barIndexToX(i), this.priceToY(v2, priceRange, areaH));
        ctx.stroke();
      }
    }

    // Helper for crisp rounded pill labels
    const drawBadge = (cx, cy, text, bg, border, fg, dir = 0) => {
      ctx.font = 'bold 9.5px JetBrains Mono, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const w = ctx.measureText(text).width + 12;
      const h = 17;
      const bx = Math.max(4, Math.min(chartW - w - 4, cx - w / 2));
      const by = cy - h / 2;

      if (dir !== 0) {
        ctx.fillStyle = border;
        ctx.beginPath();
        if (dir < 0) {
          // Point down at candle top
          const tipY = cy + h / 2 + 5;
          ctx.moveTo(cx, tipY);
          ctx.lineTo(cx - 4, tipY - 6);
          ctx.lineTo(cx + 4, tipY - 6);
        } else {
          const tipY = cy - h / 2 - 5;
          ctx.moveTo(cx, tipY);
          ctx.lineTo(cx - 4, tipY + 6);
          ctx.lineTo(cx + 4, tipY + 6);
        }
        ctx.closePath();
        ctx.fill();
      }

      ctx.fillStyle = bg;
      ctx.strokeStyle = border;
      ctx.lineWidth = 1.15;
      ctx.beginPath();
      if (typeof ctx.roundRect === 'function') ctx.roundRect(bx, by, w, h, 4);
      else ctx.rect(bx, by, w, h);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = fg;
      ctx.fillText(text, bx + w / 2, cy);
    };

    // 3. Divergence Connector Lines with % Stretch Drop (+8.2% ➔ +5.1%)
    if (Array.isArray(esd.divergences)) {
      for (const d of esd.divergences) {
        if (d.side === 'BULL' && !params.showBuySignals) continue;
        if (d.barB < visRange.start - 5 || d.barA > visRange.end + 5) continue;

        const isBear = d.side === 'BEAR';
        const x1 = this.barIndexToX(d.barA);
        const y1 = this.priceToY(d.priceA, priceRange, areaH);
        const x2 = this.barIndexToX(d.barB);
        const y2 = this.priceToY(d.priceB, priceRange, areaH);
        const lineCol = isBear ? '#ef4444' : '#10b981';

        ctx.save();
        ctx.strokeStyle = lineCol;
        ctx.lineWidth = 1.9;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
        ctx.setLineDash([]);

        // Anchor dots at Peak A & Peak B
        ctx.fillStyle = lineCol;
        ctx.beginPath();
        ctx.arc(x1, y1, 3.2, 0, Math.PI * 2);
        ctx.arc(x2, y2, 3.2, 0, Math.PI * 2);
        ctx.fill();

        // Compact midpoint label showing exact EMA 21 stretch drop
        if (Math.abs(x2 - x1) >= 26) {
          const midX = (x1 + x2) / 2;
          const midY = (y1 + y2) / 2 + (isBear ? -12 : 12);
          const lbl = isBear
            ? `📉 +${d.stretchA}% ➔ +${d.stretchB}%`
            : `📈 -${d.stretchA}% ➔ -${d.stretchB}%`;
          drawBadge(
            midX,
            Math.max(12, Math.min(areaH - 12, midY)),
            lbl,
            isLight ? 'rgba(255,255,255,0.92)' : (isBear ? 'rgba(69,10,10,0.92)' : 'rgba(6,78,59,0.92)'),
            lineCol,
            isLight ? (isBear ? '#991b1b' : '#065f46') : (isBear ? '#fca5a5' : '#6ee7b7'),
            0
          );
        }
        ctx.restore();
      }
    }

    // 4. Signal Badges (Tier 1 TP1 Climax + Tier 2 SELL DIV, avoiding label collision)
    const occupiedTopBars = new Set();
    if (params.showTp1 !== false && Array.isArray(esd.tp1Signals)) {
      for (let i = visRange.start; i <= visRange.end; i++) {
        const sig = esd.tp1Signals[i];
        if (!sig) continue;
        const barIdx = sig.peakBar ?? i;
        occupiedTopBars.add(barIdx);
        const x = this.barIndexToX(barIdx);
        const yHigh = this.priceToY(candles[barIdx]?.high ?? sig.price, priceRange, areaH);
        const yBadge = Math.max(12, yHigh - 22);
        drawBadge(
          x,
          yBadge,
          `⚠️ TP1 +${sig.stretchPct.toFixed(1)}%`,
          isLight ? '#fffbeb' : '#451a03',
          '#f59e0b',
          isLight ? '#92400e' : '#fcd34d',
          -1
        );
      }
    }

    if (Array.isArray(esd.sellDivSignals)) {
      for (let i = visRange.start; i <= visRange.end; i++) {
        const sig = esd.sellDivSignals[i];
        if (!sig) continue;
        const barIdx = sig.barB;
        if (barIdx < visRange.start - 2 || barIdx > visRange.end + 2) continue;
        const x = this.barIndexToX(barIdx);
        const yHigh = this.priceToY(sig.priceB, priceRange, areaH);
        // Stack higher if a TP1 badge already sits within 2 bars
        const nearTp1 = occupiedTopBars.has(barIdx) || occupiedTopBars.has(barIdx - 1) || occupiedTopBars.has(barIdx + 1);
        const yBadge = Math.max(14, yHigh - (nearTp1 ? 42 : 24));
        drawBadge(
          x,
          yBadge,
          `🔴 SELL DIV`,
          isLight ? '#fef2f2' : '#450a0a',
          '#ef4444',
          isLight ? '#991b1b' : '#fecaca',
          nearTp1 ? 0 : -1
        );
      }
    }

    if (params.showBuySignals) {
      const occupiedBotBars = new Set();
      if (params.showTp1 !== false && Array.isArray(esd.dip1Signals)) {
        for (let i = visRange.start; i <= visRange.end; i++) {
          const sig = esd.dip1Signals[i];
          if (!sig) continue;
          const barIdx = sig.peakBar ?? i;
          occupiedBotBars.add(barIdx);
          const x = this.barIndexToX(barIdx);
          const yLow = this.priceToY(candles[barIdx]?.low ?? sig.price, priceRange, areaH);
          const yBadge = Math.min(areaH - 12, yLow + 22);
          drawBadge(
            x,
            yBadge,
            `${sig.isPanicVol ? '🔥' : '💎'} DIP1 -${sig.stretchPct.toFixed(1)}%`,
            isLight ? '#ecfeff' : '#083344',
            '#06b6d4',
            isLight ? '#155e75' : '#67e8f9',
            1
          );
        }
      }
      if (Array.isArray(esd.buyDivSignals)) {
        for (let i = visRange.start; i <= visRange.end; i++) {
          const sig = esd.buyDivSignals[i];
          if (!sig) continue;
          const barIdx = sig.barB;
          if (barIdx < visRange.start - 2 || barIdx > visRange.end + 2) continue;
          const x = this.barIndexToX(barIdx);
          const yLow = this.priceToY(sig.priceB, priceRange, areaH);
          const nearDip = occupiedBotBars.has(barIdx) || occupiedBotBars.has(barIdx - 1) || occupiedBotBars.has(barIdx + 1);
          const yBadge = Math.min(areaH - 14, yLow + (nearDip ? 42 : 24));
          drawBadge(
            x,
            yBadge,
            `🟢 BUY DIV`,
            isLight ? '#ecfdf5' : '#064e3b',
            '#10b981',
            isLight ? '#065f46' : '#6ee7b7',
            nearDip ? 0 : 1
          );
        }
      }
    }

    // 5. Compact Georgian HUD (Unified non-overlapping HUD layout)
    const st = esd.summary;
    if (st && params.showHud !== false) {
      const hasLiqHud = (this.indicators || []).some(
        i => i && i.enabled && !i.hidden && i.type === 'LIQUIDITY_MAP' && i.params?.showHud !== false
      );
      const maxProfW = hasLiqHud ? Math.min(68, Math.max(46, Math.round(chartW * 0.08))) : 0;
      const esdHudRect = this._allocateHudRect(286, 92, { rightInset: maxProfW + 2, plotW: chartW, areaH, minPlotW: 310, minAreaH: 150 });

      if (esdHudRect) {
        const { x: hudX, y: hudY, w: hudW, h: hudH } = esdHudRect;
        const isDanger = st.statusCode === 'SELL_DIV' || st.statusCode === 'DEVELOPING_DIV';
        const isBuyHot = st.statusCode === 'BUY_DIV' || st.statusCode === 'DEVELOPING_BUY_DIV';
        const isWarn = st.statusCode === 'EXTREME_STRETCH';
        const isOversold = st.statusCode === 'OVERSOLD_STRETCH' || st.statusCode === 'ELEVATED_DOWN';
        const borderCol = isDanger
          ? 'rgba(239, 68, 68, 0.55)'
          : (isBuyHot
            ? 'rgba(16, 185, 129, 0.58)'
            : (isWarn
              ? 'rgba(245, 158, 11, 0.55)'
              : (isOversold ? 'rgba(6, 182, 212, 0.55)' : (isLight ? 'rgba(56, 189, 248, 0.45)' : 'rgba(56, 189, 248, 0.35)'))));

        ctx.fillStyle = isLight ? 'rgba(255, 255, 255, 0.92)' : 'rgba(11, 15, 25, 0.89)';
        ctx.strokeStyle = borderCol;
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        if (typeof ctx.roundRect === 'function') ctx.roundRect(hudX, hudY, hudW, hudH, 6);
        else ctx.rect(hudX, hudY, hudW, hudH);
        ctx.fill();
        ctx.stroke();

        const titleCol = isLight ? '#0f172a' : '#f1f5f9';
        const mutedCol = isLight ? '#475569' : '#94a3b8';
        const absTension = Math.min(100, Math.abs(st.curTension || 0));
        const isBelow = (st.curStretchPct || 0) < 0 || (st.curTension || 0) < 0;

        // Title + Tension %
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.font = 'bold 10px JetBrains Mono, monospace';
        ctx.fillStyle = titleCol;
        ctx.fillText(`🎯 EMA ${params.emaLength || 21} დაჭიმვა`, hudX + 10, hudY + 14);

        ctx.textAlign = 'right';
        ctx.font = 'bold 9.5px JetBrains Mono, monospace';
        ctx.fillStyle = st.curTension >= 85
          ? '#ef4444'
          : (st.curTension >= 60 ? '#f59e0b' : (st.curTension <= -85 ? '#10b981' : (st.curTension <= -60 ? '#06b6d4' : '#38bdf8')));
        ctx.fillText(`${isBelow ? '⬇️' : '⬆️'} დაჭიმვა: ${absTension}%`, hudX + hudW - 10, hudY + 14);

        // Row 1: Current distance from EMA 21
        ctx.textAlign = 'left';
        ctx.font = '9.5px JetBrains Mono, monospace';
        ctx.fillStyle = mutedCol;
        ctx.fillText('📏 დაშორება EMA21:', hudX + 10, hudY + 34);
        ctx.textAlign = 'right';
        const distSign = st.curStretchPct >= 0 ? '+' : '';
        const atrShow = st.curStretchPct >= 0 ? (st.curHighAtr ?? 0) : (st.curLowAtr ?? 0);
        ctx.fillStyle = st.curStretchPct >= 0 ? (isLight ? '#0369a1' : '#7dd3fc') : (isLight ? '#047857' : '#6ee7b7');
        ctx.fillText(`${distSign}${st.curStretchPct.toFixed(2)}% (${atrShow.toFixed(1)}x ATR)`, hudX + hudW - 10, hudY + 34);

        // Row 2: Adaptive cutoff for active direction & RSI
        ctx.textAlign = 'left';
        ctx.fillStyle = mutedCol;
        ctx.fillText(isBelow ? '🛡️ ფსკერის ზღვარი:' : '🚧 პიკის ზღვარი:', hudX + 10, hudY + 52);
        ctx.textAlign = 'right';
        ctx.fillStyle = titleCol;
        const cutVal = isBelow ? (st.curLowerCutoffPct ?? st.curCutoffPct ?? 0) : (st.curCutoffPct ?? 0);
        ctx.fillText(`${isBelow ? '-' : '+'}${cutVal.toFixed(2)}% (RSI ${st.curRsi ?? '-'})`, hudX + hudW - 10, hudY + 52);

        // Mini Tension Bar
        const barX = hudX + 10;
        const barY = hudY + 64;
        const barW = hudW - 20;
        const barH = 4;
        ctx.fillStyle = isLight ? 'rgba(15, 23, 42, 0.10)' : 'rgba(255, 255, 255, 0.10)';
        ctx.fillRect(barX, barY, barW, barH);
        const fillW = Math.round((absTension / 100) * barW);
        ctx.fillStyle = st.curTension >= 85
          ? '#ef4444'
          : (st.curTension >= 60 ? '#f59e0b' : (st.curTension <= -85 ? '#10b981' : (st.curTension <= -60 ? '#06b6d4' : '#38bdf8')));
        ctx.fillRect(barX, barY, fillW, barH);

        // Row 3: Georgian Status Text
        ctx.textAlign = 'left';
        ctx.font = 'bold 9.5px JetBrains Mono, monospace';
        ctx.fillStyle = isDanger
          ? '#ef4444'
          : (isBuyHot ? '#10b981' : (isWarn ? '#f59e0b' : (isOversold ? '#06b6d4' : (isLight ? '#334155' : '#cbd5e1'))));
        ctx.fillText(st.statusTextKa, hudX + 10, hudY + 80);
      }
    }

    ctx.restore();
  }

  _drawSmcProOverlay(smc, candles, visRange, priceRange, areaH) {
    if (!smc || !smc.success || !candles || candles.length === 0) return;
    const ctx = this.ctx;
    const params = smc.params || {};
    const isLight = this._isLightTheme();
    const chartW = this.getChartArea().w;
    const rightEdgeX = Math.min(chartW - 4, this.barIndexToX(candles.length - 1) + Math.max(24, this.barSpacing * 4));

    ctx.save();
    ctx.font = 'bold 9px JetBrains Mono, monospace';

    // 1. Fair Value Gaps (FVGs)
    if (params.showFvg !== false && Array.isArray(smc.fvgs)) {
      for (const gap of smc.fvgs) {
        if (gap.bar > visRange.end) continue;
        const x1 = Math.max(0, this.barIndexToX(gap.bar));
        const x2 = Math.max(x1 + 18, rightEdgeX);
        const yTop = this.priceToY(gap.top, priceRange, areaH);
        const yBot = this.priceToY(gap.bottom, priceRange, areaH);
        const y = Math.min(yTop, yBot);
        const h = Math.max(2, Math.abs(yBot - yTop));
        if (y + h < 0 || y > areaH) continue;

        const isBull = gap.side === 'BULL';
        ctx.fillStyle = isBull ? 'rgba(16, 185, 129, 0.13)' : 'rgba(239, 68, 68, 0.13)';
        ctx.fillRect(x1, y, x2 - x1, h);
        ctx.strokeStyle = isBull ? 'rgba(16, 185, 129, 0.35)' : 'rgba(239, 68, 68, 0.35)';
        ctx.lineWidth = 0.8;
        ctx.setLineDash([2, 2]);
        ctx.strokeRect(x1, y, x2 - x1, h);
        ctx.setLineDash([]);

        if (h >= 11) {
          ctx.fillStyle = isBull ? (isLight ? '#047857' : '#6ee7b7') : (isLight ? '#b91c1c' : '#fca5a5');
          ctx.textAlign = 'right';
          ctx.textBaseline = 'middle';
          ctx.fillText('FVG', x2 - 4, y + h / 2);
        }
      }
    }

    // 2. Active Order Blocks (OB)
    if (params.showOb !== false && Array.isArray(smc.orderBlocks)) {
      for (const ob of smc.orderBlocks) {
        if (ob.bar > visRange.end) continue;
        const x1 = Math.max(0, this.barIndexToX(ob.bar));
        const x2 = Math.max(x1 + 24, rightEdgeX);
        const yTop = this.priceToY(ob.top, priceRange, areaH);
        const yBot = this.priceToY(ob.bottom, priceRange, areaH);
        const y = Math.min(yTop, yBot);
        const h = Math.max(3, Math.abs(yBot - yTop));
        if (y + h < 0 || y > areaH) continue;

        const isBull = ob.side === 'BULL';
        ctx.fillStyle = isBull ? 'rgba(6, 182, 212, 0.16)' : 'rgba(249, 115, 22, 0.16)';
        ctx.fillRect(x1, y, x2 - x1, h);
        ctx.strokeStyle = isBull ? 'rgba(6, 182, 212, 0.65)' : 'rgba(249, 115, 22, 0.65)';
        ctx.lineWidth = 1.2;
        ctx.strokeRect(x1, y, x2 - x1, h);

        ctx.fillStyle = isBull ? (isLight ? '#0e7490' : '#67e8f9') : (isLight ? '#c2410c' : '#fdba74');
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillText(isBull ? '🏦 Bull OB' : '🏦 Bear OB', x2 - 5, y + h / 2);
      }
    }

    // 3. BOS / CHoCH Structure Lines
    if (params.showStructure !== false && Array.isArray(smc.structureEvents)) {
      for (const ev of smc.structureEvents) {
        if (ev.toBar < visRange.start || ev.fromBar > visRange.end) continue;
        const x1 = this.barIndexToX(ev.fromBar);
        const x2 = this.barIndexToX(ev.toBar);
        const y = this.priceToY(ev.price, priceRange, areaH);
        if (y < 0 || y > areaH) continue;

        const isBull = ev.side === 'BULL';
        const col = isBull ? '#10b981' : '#ef4444';
        ctx.strokeStyle = col;
        ctx.lineWidth = ev.type === 'CHoCH' ? 1.6 : 1.1;
        ctx.setLineDash(ev.type === 'CHoCH' ? [4, 2] : [2, 3]);
        ctx.beginPath();
        ctx.moveTo(x1, y);
        ctx.lineTo(x2, y);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.fillStyle = col;
        ctx.textAlign = 'center';
        ctx.textBaseline = isBull ? 'bottom' : 'top';
        ctx.fillText(ev.type, (x1 + x2) / 2, isBull ? y - 2 : y + 2);
      }
    }

    ctx.restore();
  }

  _drawAnchoredVwapOverlay(avw, candles, visRange, priceRange, areaH) {
    if (!avw || !avw.success || !candles || candles.length === 0) return;
    const ctx = this.ctx;
    const params = avw.params || {};
    const showBands = params.showBands !== false;

    const drawSet = (setObj, mainCol, bandCol, anchorLabel) => {
      if (!setObj || !setObj.vwap) return;
      if (showBands) {
        this._drawLineSeries(setObj.upper1, visRange, priceRange, areaH, bandCol, 1.0, true);
        this._drawLineSeries(setObj.lower1, visRange, priceRange, areaH, bandCol, 1.0, true);
      }
      this._drawLineSeries(setObj.vwap, visRange, priceRange, areaH, mainCol, 2.0, false);

      // Anchor pin marker
      if (setObj.anchorIdx >= visRange.start && setObj.anchorIdx <= visRange.end) {
        const ax = this.barIndexToX(setObj.anchorIdx);
        const ay = this.priceToY(setObj.anchorPrice, priceRange, areaH);
        ctx.save();
        ctx.fillStyle = mainCol;
        ctx.beginPath();
        ctx.arc(ax, ay, 4.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.font = 'bold 9.5px JetBrains Mono, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = anchorLabel.includes('H') ? 'bottom' : 'top';
        ctx.fillText(`⚓ ${anchorLabel}`, ax, anchorLabel.includes('H') ? ay - 6 : ay + 6);
        ctx.restore();
      }
    };

    drawSet(avw.highAnchored, '#f43f5e', 'rgba(244, 63, 94, 0.38)', 'AVWAP High');
    drawSet(avw.lowAnchored, '#10b981', 'rgba(16, 185, 129, 0.38)', 'AVWAP Low');

    // Bounce / Rejection markers
    ctx.save();
    for (let i = visRange.start; i <= visRange.end; i++) {
      if (avw.bounceSignals && avw.bounceSignals[i]) {
        const x = this.barIndexToX(i);
        const y = this.priceToY(candles[i].low, priceRange, areaH) + 12;
        ctx.fillStyle = '#10b981';
        ctx.beginPath();
        ctx.moveTo(x, y - 6);
        ctx.lineTo(x - 4, y + 2);
        ctx.lineTo(x + 4, y + 2);
        ctx.closePath();
        ctx.fill();
      }
      if (avw.rejectSignals && avw.rejectSignals[i]) {
        const x = this.barIndexToX(i);
        const y = this.priceToY(candles[i].high, priceRange, areaH) - 12;
        ctx.fillStyle = '#f43f5e';
        ctx.beginPath();
        ctx.moveTo(x, y + 6);
        ctx.lineTo(x - 4, y - 2);
        ctx.lineTo(x + 4, y - 2);
        ctx.closePath();
        ctx.fill();
      }
    }
    ctx.restore();
  }

  _drawMtfRadarOverlay(radar, areaH) {
    if (!radar || !radar.success || !Array.isArray(radar.rows)) return;
    const ctx = this.ctx;
    const chartW = this.getChartArea().w;
    if (chartW < 340 || areaH < 170) return;

    const isLight = this._isLightTheme();
    const hasLiqHud = (this.indicators || []).some(i => i && i.enabled && !i.hidden && i.type === 'LIQUIDITY_MAP' && i.params?.showHud !== false);

    const rowH = 18;
    const boxH = 44 + radar.rows.length * rowH;
    const maxProfW = hasLiqHud ? Math.min(68, Math.max(46, Math.round(chartW * 0.08))) : 0;
    const mtfHudRect = this._allocateHudRect(286, boxH, { rightInset: maxProfW + 2, plotW: chartW, areaH, minPlotW: 320, minAreaH: 170 });
    if (!mtfHudRect) return;
    const { x, y, w: boxW } = mtfHudRect;

    ctx.save();
    ctx.fillStyle = isLight ? 'rgba(255, 255, 255, 0.93)' : 'rgba(11, 15, 25, 0.90)';
    ctx.strokeStyle = isLight ? 'rgba(99, 102, 241, 0.45)' : 'rgba(129, 140, 248, 0.38)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') ctx.roundRect(x, y, boxW, boxH, 6);
    else ctx.rect(x, y, boxW, boxH);
    ctx.fill();
    ctx.stroke();

    const titleCol = isLight ? '#0f172a' : '#f1f5f9';
    const mutedCol = isLight ? '#475569' : '#94a3b8';

    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.font = 'bold 10px JetBrains Mono, monospace';
    ctx.fillStyle = titleCol;
    ctx.fillText('🧭 MTF რადარი', x + 10, y + 14);

    ctx.textAlign = 'right';
    ctx.font = 'bold 9px JetBrains Mono, monospace';
    const bias = radar.summary?.biasKa || '';
    ctx.fillStyle = bias.includes('🔴') ? '#ef4444' : (bias.includes('🟢') || bias.includes('💎') ? '#10b981' : '#f59e0b');
    ctx.fillText(bias, x + boxW - 10, y + 14);

    // Table header separator
    ctx.strokeStyle = isLight ? 'rgba(15,23,42,0.08)' : 'rgba(255,255,255,0.08)';
    ctx.beginPath();
    ctx.moveTo(x + 8, y + 24);
    ctx.lineTo(x + boxW - 8, y + 24);
    ctx.stroke();

    radar.rows.forEach((r, idx) => {
      const ry = y + 34 + idx * rowH;
      ctx.font = 'bold 9.5px JetBrains Mono, monospace';
      ctx.textAlign = 'left';
      ctx.fillStyle = titleCol;
      ctx.fillText(r.tf, x + 10, ry);

      if (!r.ready) {
        ctx.textAlign = 'right';
        ctx.fillStyle = mutedCol;
        ctx.font = '9px JetBrains Mono, monospace';
        ctx.fillText('იტვირთება...', x + boxW - 10, ry);
        return;
      }

      // RSI
      ctx.font = '9px JetBrains Mono, monospace';
      ctx.fillStyle = r.rsi >= 70 ? '#ef4444' : (r.rsi <= 30 ? '#10b981' : mutedCol);
      ctx.fillText(`RSI ${r.rsi !== null ? r.rsi.toFixed(0) : '-'}`, x + 52, ry);

      // EMA 21 Stretch %
      const sSign = r.stretchPct >= 0 ? '+' : '';
      ctx.fillStyle = Math.abs(r.tension) >= 80 ? (r.tension > 0 ? '#ef4444' : '#10b981') : titleCol;
      ctx.fillText(`E21 ${sSign}${r.stretchPct.toFixed(1)}%`, x + 114, ry);

      // Signal Badge
      ctx.textAlign = 'right';
      ctx.font = 'bold 9px JetBrains Mono, monospace';
      ctx.fillStyle = r.signalText.includes('🔴') || r.signalText.includes('SELL')
        ? '#ef4444'
        : (r.signalText.includes('🟢') || r.signalText.includes('BUY') || r.signalText.includes('💎')
          ? '#10b981'
          : (r.signalText.includes('⚠️') || r.signalText.includes('🟠') ? '#f59e0b' : mutedCol));
      ctx.fillText(r.signalText, x + boxW - 10, ry);
    });

    ctx.restore();
  }

  _drawCvdMainChartBadges(candles, visRange, priceRange, areaH, ind) {
    if (!candles || candles.length === 0) return;
    const res = this._ensureSubpaneScriptResult(ind, candles);
    if (!res || !res.success) return;

    const ctx = this.ctx;
    ctx.save();
    ctx.font = 'bold 9px JetBrains Mono, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (let i = visRange.start; i <= visRange.end; i++) {
      const isBuy = res.whaleBuy && res.whaleBuy[i];
      const isSell = res.whaleSell && res.whaleSell[i];
      if (!isBuy && !isSell) continue;
      const x = this.barIndexToX(i);
      const yAnchor = isBuy
        ? Math.min(areaH - 14, this.priceToY(candles[i].low, priceRange, areaH) + 22)
        : Math.max(14, this.priceToY(candles[i].high, priceRange, areaH) - 22);
      const txt = isBuy ? '🐋 WHALE BUY' : '🐋 WHALE SELL';
      const w = ctx.measureText(txt).width + 10;
      const h = 16;
      ctx.fillStyle = isBuy ? '#064e3b' : '#450a0a';
      ctx.strokeStyle = isBuy ? '#10b981' : '#ef4444';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      if (typeof ctx.roundRect === 'function') ctx.roundRect(x - w / 2, yAnchor - h / 2, w, h, 4);
      else ctx.rect(x - w / 2, yAnchor - h / 2, w, h);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = isBuy ? '#6ee7b7' : '#fca5a5';
      ctx.fillText(txt, x, yAnchor);
    }
    ctx.restore();
  }

  _drawSqueezeMainChartBadges(candles, visRange, priceRange, areaH, ind) {
    if (!candles || candles.length === 0) return;
    const res = this._ensureSubpaneScriptResult(ind, candles);
    if (!res || !res.success) return;

    const ctx = this.ctx;
    ctx.save();
    ctx.font = 'bold 9px JetBrains Mono, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (let i = visRange.start; i <= visRange.end; i++) {
      const up = res.firedUp && res.firedUp[i];
      const dn = res.firedDown && res.firedDown[i];
      if (!up && !dn) continue;
      const x = this.barIndexToX(i);
      const yAnchor = up
        ? Math.min(areaH - 14, this.priceToY(candles[i].low, priceRange, areaH) + 22)
        : Math.max(14, this.priceToY(candles[i].high, priceRange, areaH) - 22);
      const txt = up ? '🚀 SQZ UP' : '💥 SQZ DN';
      const w = ctx.measureText(txt).width + 10;
      const h = 16;
      ctx.fillStyle = up ? '#052e16' : '#450a0a';
      ctx.strokeStyle = up ? '#22c55e' : '#ef4444';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      if (typeof ctx.roundRect === 'function') ctx.roundRect(x - w / 2, yAnchor - h / 2, w, h, 4);
      else ctx.rect(x - w / 2, yAnchor - h / 2, w, h);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = up ? '#86efac' : '#fca5a5';
      ctx.fillText(txt, x, yAnchor);
    }
    ctx.restore();
  }

  _drawMarketCipherAOverlay(mca, candles, visRange, priceRange, areaH) {
    if (!mca || !mca.success || !candles || candles.length === 0) return;
    const ctx = this.ctx;
    const isLight = this._isLightTheme();
    const p = mca.params || {};

    ctx.save();
    // 1. 8-EMA Ribbon Cloud + Lines
    if (p.showRibbon !== false && mca.emas && Array.isArray(mca.emaPeriods)) {
      const eFast = mca.emas[5];
      const eSlow = mca.emas[34];
      for (let i = visRange.start + 1; i <= visRange.end; i++) {
        if (!eFast || !eSlow || eFast[i] === null || eSlow[i] === null || eFast[i - 1] === null || eSlow[i - 1] === null) continue;
        const x0 = this.barIndexToX(i - 1);
        const x1 = this.barIndexToX(i);
        const yF0 = this.priceToY(eFast[i - 1], priceRange, areaH);
        const yF1 = this.priceToY(eFast[i], priceRange, areaH);
        const yS0 = this.priceToY(eSlow[i - 1], priceRange, areaH);
        const yS1 = this.priceToY(eSlow[i], priceRange, areaH);
        const isBull = mca.ribbonBull[i];
        ctx.fillStyle = isBull ? 'rgba(6, 182, 212, 0.13)' : 'rgba(148, 163, 184, 0.12)';
        ctx.beginPath();
        ctx.moveTo(x0, yF0);
        ctx.lineTo(x1, yF1);
        ctx.lineTo(x1, yS1);
        ctx.lineTo(x0, yS0);
        ctx.closePath();
        ctx.fill();
      }
      const bullPalette = ['#38bdf8', '#22d3ee', '#2dd4bf', '#34d399', '#10b981', '#059669', '#0d9488', '#0284c7'];
      const bearPalette = ['#94a3b8', '#9ca3af', '#64748b', '#71717a', '#a1a1aa', '#6b7280', '#475569', '#ef4444'];
      mca.emaPeriods.forEach((per, idx) => {
        const ser = mca.emas[per];
        if (!ser) return;
        ctx.lineWidth = (per === 5 || per === 34) ? 1.35 : 0.85;
        const bullCol = bullPalette[idx % bullPalette.length];
        const bearCol = bearPalette[idx % bearPalette.length];
        let curCol = null;
        let hasSeg = false;
        let lastX = 0, lastY = 0;
        ctx.beginPath();
        for (let i = visRange.start; i <= visRange.end; i++) {
          const v = ser[i];
          if (v === null || isNaN(v)) {
            if (hasSeg) { ctx.stroke(); hasSeg = false; curCol = null; ctx.beginPath(); }
            continue;
          }
          const x = this.barIndexToX(i);
          const y = this.priceToY(v, priceRange, areaH);
          const col = mca.ribbonBull[i] ? bullCol : bearCol;
          if (!hasSeg) {
            curCol = col;
            ctx.strokeStyle = col;
            ctx.beginPath();
            ctx.moveTo(x, y);
            hasSeg = true;
          } else if (col !== curCol) {
            ctx.lineTo(x, y);
            ctx.stroke();
            curCol = col;
            ctx.strokeStyle = col;
            ctx.beginPath();
            ctx.moveTo(lastX, lastY);
            ctx.lineTo(x, y);
          } else {
            ctx.lineTo(x, y);
          }
          lastX = x;
          lastY = y;
        }
        if (hasSeg) ctx.stroke();
      });
    }

    // 2. Cipher A Symbols: Green Dot, Blue Triangle, Yellow X, Red Diamond, Blood Diamond
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = visRange.start; i <= visRange.end; i++) {
      const c = candles[i];
      const x = this.barIndexToX(i);
      const yHigh = this.priceToY(c.high, priceRange, areaH);
      const yLow = this.priceToY(c.low, priceRange, areaH);

      if (mca.bloodDiamond[i]) {
        const y = Math.max(14, yHigh - 18);
        ctx.fillStyle = '#ef4444';
        ctx.strokeStyle = '#fef08a';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(x, y - 6); ctx.lineTo(x + 5.5, y); ctx.lineTo(x, y + 6); ctx.lineTo(x - 5.5, y);
        ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.font = 'bold 9px JetBrains Mono, monospace';
        ctx.fillStyle = '#fca5a5';
        ctx.fillText('BLOOD', x, y - 11);
      } else if (mca.yellowX[i]) {
        const y = Math.max(14, yHigh - 15);
        ctx.strokeStyle = '#facc15';
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.moveTo(x - 4, y - 4); ctx.lineTo(x + 4, y + 4);
        ctx.moveTo(x + 4, y - 4); ctx.lineTo(x - 4, y + 4);
        ctx.stroke();
      } else if (mca.redDiamond[i]) {
        const y = Math.max(14, yHigh - 14);
        ctx.fillStyle = '#f87171';
        ctx.beginPath();
        ctx.moveTo(x, y - 4.5); ctx.lineTo(x + 4.5, y); ctx.lineTo(x, y + 4.5); ctx.lineTo(x - 4.5, y);
        ctx.closePath(); ctx.fill();
      }

      if (mca.blueTriangle[i]) {
        const y = Math.min(areaH - 14, yLow + 15);
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.moveTo(x, y - 5); ctx.lineTo(x - 5, y + 4); ctx.lineTo(x + 5, y + 4);
        ctx.closePath(); ctx.fill();
      } else if (mca.greenDot[i]) {
        const y = Math.min(areaH - 12, yLow + 12);
        ctx.fillStyle = '#10b981';
        ctx.beginPath();
        ctx.arc(x, y, 4.0, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 3. Compact HUD pill (routed through _allocateHudRect to avoid overlap)
    if (p.showHud !== false && mca.summary) {
      const plotW = this.getChartArea().w;
      const sm = mca.summary;
      const pillTxt = `🔮 MC-A: ${sm.biasKa} • ${sm.lastSignalText}`;
      ctx.font = 'bold 10px JetBrains Mono, monospace';
      const desiredW = Math.min(plotW - 24, ctx.measureText(pillTxt).width + 16);
      const hudRect = this._allocateHudRect(desiredW, 22, { plotW, areaH, minPlotW: 260, minAreaH: 100 });
      if (hudRect) {
        const { x, y, w } = hudRect;
        ctx.fillStyle = isLight ? 'rgba(255,255,255,0.9)' : 'rgba(15, 23, 42, 0.86)';
        ctx.strokeStyle = sm.curRibbonBull ? '#10b981' : '#ef4444';
        ctx.lineWidth = 1;
        ctx.beginPath();
        if (typeof ctx.roundRect === 'function') ctx.roundRect(x, y, w, 22, 6); else ctx.rect(x, y, w, 22);
        ctx.fill(); ctx.stroke();
        ctx.textAlign = 'left';
        ctx.fillStyle = isLight ? '#0f172a' : '#f1f5f9';
        ctx.fillText(pillTxt, x + 8, y + 11, Math.max(40, w - 16));
      }
    }
    ctx.restore();
  }

  _drawMarketCipherSROverlay(mcsr, candles, visRange, priceRange, areaH) {
    if (!mcsr || !mcsr.success || !candles || candles.length === 0) return;
    const ctx = this.ctx;
    const chartArea = this.getChartArea();

    ctx.save();
    // 1. Session VWAP line (bright yellow-gold)
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 1.9;
    ctx.setLineDash([]);
    ctx.beginPath();
    let started = false;
    for (let i = visRange.start; i <= visRange.end; i++) {
      const v = mcsr.sessionVwap[i];
      if (v === null || isNaN(v)) continue;
      const x = this.barIndexToX(i);
      const y = this.priceToY(v, priceRange, areaH);
      if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // 2. Stepped Dynamic Support (Green) & Resistance (Red) lines
    const drawStepped = (arr, col, lblPrefix) => {
      ctx.strokeStyle = col;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      let st = false;
      let lastVal = null;
      for (let i = visRange.start; i <= visRange.end; i++) {
        const v = arr[i];
        if (v === null || isNaN(v)) continue;
        const x = this.barIndexToX(i);
        const y = this.priceToY(v, priceRange, areaH);
        if (!st) { ctx.moveTo(x, y); st = true; }
        else {
          if (lastVal !== null && v !== lastVal) {
            ctx.lineTo(x, this.priceToY(lastVal, priceRange, areaH));
          }
          ctx.lineTo(x, y);
        }
        lastVal = v;
      }
      ctx.stroke();
      ctx.setLineDash([]);
      if (lastVal !== null) {
        const yEnd = this.priceToY(lastVal, priceRange, areaH);
        if (yEnd >= 10 && yEnd <= areaH - 10) {
          ctx.font = 'bold 9px JetBrains Mono, monospace';
          const tag = `${lblPrefix} ${this.formatPrice(lastVal)}`;
          const tw = ctx.measureText(tag).width + 8;
          ctx.fillStyle = col;
          ctx.fillRect(chartArea.w - tw - 4, yEnd - 8, tw, 15);
          ctx.fillStyle = '#090d16';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillText(tag, chartArea.w - tw, yEnd - 0.5);
        }
      }
    };
    drawStepped(mcsr.supportLine, '#10b981', 'SUP');
    drawStepped(mcsr.resistanceLine, '#ef4444', 'RES');

    ctx.restore();
  }

  _drawMarketCipherDBSI(dbsi, candles, visRange, priceRange, areaH) {
    if (!dbsi || !dbsi.success || !candles || candles.length === 0) return;
    const ctx = this.ctx;
    const isLight = this._isLightTheme();
    const showNumbers = this.barSpacing >= 13;

    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const barW = Math.max(2, Math.min(7, this.barSpacing * 0.42));

    for (let i = visRange.start; i <= visRange.end; i++) {
      const b = dbsi.bullScore[i];
      const s = dbsi.bearScore[i];
      const dom = dbsi.dominantSide[i];
      const c = candles[i];
      const x = this.barIndexToX(i);
      const yLow = this.priceToY(c.low, priceRange, areaH);
      const yHigh = this.priceToY(c.high, priceRange, areaH);

      const bullCol = dom === 'BULL' ? '#facc15' : '#10b981';
      const bearCol = dom === 'BEAR' ? '#facc15' : '#ef4444';

      if (showNumbers) {
        ctx.font = dom === 'BULL' ? 'bold 9px JetBrains Mono, monospace' : '8px JetBrains Mono, monospace';
        ctx.fillStyle = bullCol;
        ctx.fillText(String(b), x, Math.min(areaH - 8, yLow + 10));

        ctx.font = dom === 'BEAR' ? 'bold 9px JetBrains Mono, monospace' : '8px JetBrains Mono, monospace';
        ctx.fillStyle = bearCol;
        ctx.fillText(String(s), x, Math.max(8, yHigh - 10));
      } else {
        const bh = Math.max(2, (Math.max(0, b) / 34) * 14);
        const sh = Math.max(2, (Math.max(0, s) / 34) * 14);
        ctx.fillStyle = bullCol;
        ctx.fillRect(x - barW / 2, Math.min(areaH - bh - 2, yLow + 5), barW, bh);
        ctx.fillStyle = bearCol;
        ctx.fillRect(x - barW / 2, Math.max(2, yHigh - 5 - sh), barW, sh);
      }
    }

    if (dbsi.params?.showHud !== false && dbsi.summary) {
      const plotW = this.getChartArea().w;
      const txt = `⚡ ${dbsi.summary.statusTextKa}`;
      ctx.font = 'bold 10px JetBrains Mono, monospace';
      const desiredW = Math.min(plotW - 24, ctx.measureText(txt).width + 16);
      const hudRect = this._allocateHudRect(desiredW, 22, { plotW, areaH, minPlotW: 260, minAreaH: 100 });
      if (hudRect) {
        const { x, y, w } = hudRect;
        ctx.fillStyle = isLight ? 'rgba(255,255,255,0.9)' : 'rgba(15, 23, 42, 0.86)';
        ctx.strokeStyle = '#facc15';
        ctx.lineWidth = 1;
        ctx.beginPath();
        if (typeof ctx.roundRect === 'function') ctx.roundRect(x, y, w, 22, 6); else ctx.rect(x, y, w, 22);
        ctx.fill(); ctx.stroke();
        ctx.textAlign = 'left';
        ctx.fillStyle = isLight ? '#0f172a' : '#fef08a';
        ctx.fillText(txt, x + 8, y + 11, Math.max(40, w - 16));
      }
    }
    ctx.restore();
  }

  _drawMarketCipherBMainBadges(candles, visRange, priceRange, areaH, ind) {
    if (!candles || candles.length === 0) return;
    const res = this._ensureSubpaneScriptResult(ind, candles);
    if (!res || !res.success) return;

    const ctx = this.ctx;
    ctx.save();
    ctx.font = 'bold 9px JetBrains Mono, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (let i = visRange.start; i <= visRange.end; i++) {
      const isGold = res.goldDot && res.goldDot[i];
      const isGreen = !isGold && res.greenDot && res.greenDot[i];
      const isRed = res.redDot && res.redDot[i];
      if (!isGold && !isGreen && !isRed) continue;
      const x = this.barIndexToX(i);
      const yAnchor = (isGold || isGreen)
        ? Math.min(areaH - 14, this.priceToY(candles[i].low, priceRange, areaH) + 22)
        : Math.max(14, this.priceToY(candles[i].high, priceRange, areaH) - 22);
      const txt = isGold ? '🌟 MC GOLD' : (isGreen ? '🟢 MC BUY' : '🔴 MC SELL');
      const w = ctx.measureText(txt).width + 10;
      const h = 16;
      ctx.fillStyle = isGold ? '#422006' : (isGreen ? '#064e3b' : '#450a0a');
      ctx.strokeStyle = isGold ? '#facc15' : (isGreen ? '#10b981' : '#ef4444');
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      if (typeof ctx.roundRect === 'function') ctx.roundRect(x - w / 2, yAnchor - h / 2, w, h, 4);
      else ctx.rect(x - w / 2, yAnchor - h / 2, w, h);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = isGold ? '#fef08a' : (isGreen ? '#6ee7b7' : '#fca5a5');
      ctx.fillText(txt, x, yAnchor);
    }
    ctx.restore();
  }

  _drawPivotPoints(pivots, visRange, priceRange, areaH) {
    const ctx = this.ctx;
    ctx.save();
    ctx.font = '10px JetBrains Mono, monospace';
    ctx.textAlign = 'center';

    for (const p of pivots) {
      if (p.index >= visRange.start && p.index <= visRange.end) {
        const x = this.barIndexToX(p.index);
        const y = this.priceToY(p.price, priceRange, areaH);
        const isH = p.type === 'HIGH';
        ctx.fillStyle = isH ? '#ef4444' : '#10b981';
        ctx.beginPath();
        ctx.arc(x, y, 3.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillText(p.price.toFixed(2), x, isH ? y - 8 : y + 14);
      }
    }
    ctx.restore();
  }

  _renderCustomScriptOverlay(candles, visRange, priceRange, areaH) {
    if (this.customScriptResults && this.customScriptResults.success && this.customScriptResults.overlay !== false) {
      this._renderCustomScriptOverlayData(this.customScriptResults, candles, visRange, priceRange, areaH);
    }
  }

  _renderCustomScriptOverlayData(res, candles, visRange, priceRange, areaH) {
    if (!res) return;
    const ctx = this.ctx;

    // 1. Bands
    for (const b of (res.bands || [])) {
      this._fillBandSeries(b.upper, b.lower, visRange, priceRange, areaH, b.fill);
    }

    // 2. Plots
    for (const p of (res.plots || [])) {
      this._drawLineSeries(p.series, visRange, priceRange, areaH, p.color, p.width ?? p.lineWidth ?? 1.8);
    }

    // 3. Horizontal Lines
    const chartW = this.getChartArea().w;
    for (const h of (res.hlines || [])) {
      if (h.value >= priceRange.min && h.value <= priceRange.max) {
        const y = this.priceToY(h.value, priceRange, areaH);
        ctx.save();
        ctx.strokeStyle = h.color;
        ctx.lineWidth = 1.2;
        if (h.dashed) ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(chartW, y);
        ctx.stroke();
        if (h.label || h.title) {
          ctx.fillStyle = h.color || '#94a3b8';
          ctx.font = '9px JetBrains Mono, monospace';
          ctx.textAlign = 'right';
          ctx.fillText(h.label || h.title, chartW - 6, y - 3);
        }
        ctx.restore();
      }
    }

    // 4. Vertical Milestone Lines & 2-pt line.new segments
    for (const l of (res.lines || [])) {
      if (l.x1 !== undefined && l.y1 !== undefined && l.x2 !== undefined && l.y2 !== undefined) {
        if (Math.max(l.x1, l.x2) < visRange.start || Math.min(l.x1, l.x2) > visRange.end) continue;
        ctx.save();
        ctx.strokeStyle = l.color || '#3b82f6';
        ctx.lineWidth = l.width || 1.6;
        if (l.style === 'dashed') ctx.setLineDash([6, 4]);
        else if (l.style === 'dotted') ctx.setLineDash([2, 3]);
        ctx.beginPath();
        ctx.moveTo(this.barIndexToX(l.x1), this.priceToY(l.y1, priceRange, areaH));
        ctx.lineTo(this.barIndexToX(l.x2), this.priceToY(l.y2, priceRange, areaH));
        ctx.stroke();
        ctx.restore();
        continue;
      }
      let bIdx = l.barIndex;
      if (bIdx === undefined && l.time) {
        bIdx = this.timeToBarIndex(l.time);
      }
      if (bIdx >= visRange.start && bIdx <= visRange.end) {
        const x = this.barIndexToX(bIdx);
        ctx.save();
        ctx.strokeStyle = l.color || '#f97316';
        ctx.lineWidth = l.width || 2;
        if (l.style === 'dashed') ctx.setLineDash([6, 4]);
        else if (l.style === 'dotted') ctx.setLineDash([2, 3]);
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, areaH);
        ctx.stroke();
        ctx.restore();
      }
    }

    // 5. Milestone Text Labels (e.g. ⛏ Halving, 🟢 Profit START, 🔴 Profit END, 🟡 DCA)
    for (const lb of (res.labels || [])) {
      let bIdx = lb.barIndex;
      if (bIdx === undefined && lb.time) {
        bIdx = this.timeToBarIndex(lb.time);
      }
      if (bIdx >= visRange.start && bIdx <= visRange.end) {
        const x = this.barIndexToX(bIdx);
        const c = candles[bIdx] || candles[candles.length - 1];
        const isAbove = lb.location !== 'belowbar';
        const price = lb.price !== undefined ? lb.price : (isAbove ? c.high : c.low);
        const y = this.priceToY(price, priceRange, areaH);
        const targetY = isAbove ? Math.max(25, y - 28) : Math.min(areaH - 25, y + 28);

        ctx.save();
        ctx.font = '11px JetBrains Mono, monospace';
        const lines = String(lb.text || '').split('\n');
        let maxTextW = 0;
        lines.forEach(lineText => {
          const w = ctx.measureText(lineText).width;
          if (w > maxTextW) maxTextW = w;
        });

        const padX = 6, padY = 4;
        const boxW = maxTextW + padX * 2;
        const boxH = lines.length * 14 + padY * 2;
        const boxX = x - boxW / 2;
        const boxY = targetY - boxH / 2;

        ctx.fillStyle = 'rgba(15, 23, 42, 0.90)';
        ctx.strokeStyle = lb.color || '#f97316';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        if (ctx.roundRect) {
          ctx.roundRect(boxX, boxY, boxW, boxH, 4);
        } else {
          ctx.rect(boxX, boxY, boxW, boxH);
        }
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = lb.color || '#f97316';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        lines.forEach((lineText, idx) => {
          ctx.fillText(lineText, x, boxY + padY + 7 + idx * 14);
        });
        ctx.restore();
      }
    }

    // 6. Shapes / Signals
    const drawShapeAt = (shp, barIdx) => {
      const c = candles[barIdx];
      if (!c) return;
      const x = this.barIndexToX(barIdx);
      const isAbove = shp.location === 'abovebar' || shp.location === 'top';
      const y = this.priceToY(shp.price !== undefined ? shp.price : (isAbove ? c.high : c.low), priceRange, areaH);
      const targetY = shp.price !== undefined ? y : (isAbove ? y - 16 : y + 16);

      ctx.fillStyle = shp.color || '#10b981';
      ctx.beginPath();
      if (shp.shape === 'circle') {
        ctx.arc(x, targetY, 4.2, 0, Math.PI * 2);
      } else if (shp.shape === 'diamond') {
        ctx.moveTo(x, targetY - 5);
        ctx.lineTo(x + 5, targetY);
        ctx.lineTo(x, targetY + 5);
        ctx.lineTo(x - 5, targetY);
        ctx.closePath();
      } else if (shp.shape === 'triangledown' || (!shp.shape && isAbove)) {
        ctx.moveTo(x, targetY + 6);
        ctx.lineTo(x - 5, targetY - 4);
        ctx.lineTo(x + 5, targetY - 4);
        ctx.closePath();
      } else {
        ctx.moveTo(x, targetY - 6);
        ctx.lineTo(x - 5, targetY + 4);
        ctx.lineTo(x + 5, targetY + 4);
        ctx.closePath();
      }
      ctx.fill();

      if (shp.text) {
        ctx.font = '10px JetBrains Mono, monospace';
        ctx.textAlign = 'center';
        ctx.fillText(shp.text, x, isAbove ? targetY - 8 : targetY + 16);
      }
    };

    for (const shp of (res.shapes || [])) {
      ctx.save();
      if (Array.isArray(shp.conditions)) {
        for (let i = visRange.start; i <= visRange.end; i++) {
          if (shp.conditions[i]) drawShapeAt(shp, i);
        }
      } else {
        const idx = shp.index ?? shp.barIndex;
        if (idx !== undefined && idx >= visRange.start && idx <= visRange.end) {
          drawShapeAt(shp, idx);
        }
      }
      ctx.restore();
    }
  }

  // --- 9. Vector Drawings Engine ---

  _renderDrawings(priceRange, areaH, candles) {
    const ctx = this.ctx;
    const chartArea = this.getChartArea();
    const allDrawings = [...this.drawings];
    if (this.currentDrawing) allDrawings.push(this.currentDrawing);

    ctx.save();
    // Clip drawings strictly to the main chart area so they don't bleed into subpanes
    ctx.beginPath();
    ctx.rect(0, 0, chartArea.w, areaH);
    ctx.clip();

    for (const d of allDrawings) {
      if (d.symbol && d.symbol !== this.options.symbol) continue;
      if (d.hidden) continue;
      this._drawSingleTool(d, priceRange, areaH, candles);
    }
    ctx.restore();
  }

  _drawSingleTool(d, priceRange, areaH, candles) {
    const ctx = this.ctx;
    const style = d.style || {};
    const color = style.color || d.color || '#3b82f6';
    const lineWidth = style.lineWidth || d.lineWidth || 1.8;
    const isSelected = this.selectedDrawing && this.selectedDrawing.id === d.id;
    const isPreview = d === this.currentDrawing;
    const toolType = d.toolType || d.type;

    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = lineWidth;
    ctx.fillStyle = color;
    if (style.dashed || style.dash) ctx.setLineDash([5, 4]);

    const pts = (d.points || []).map(p => {
      const bIdx = this.resolvePointBarIndex(p);
      const x = this.barIndexToX(bIdx);
      const y = p.price !== undefined ? this.priceToY(p.price, priceRange, areaH) : 0;
      return { x, y, price: p.price, barIndex: bIdx, time: p.time };
    });

    if ((toolType === 'long' || toolType === 'short') && pts.length === 2) {
      const isLong = toolType === 'long';
      const stopP = d.stopPrice || (isLong ? pts[0].price - (pts[1].price - pts[0].price) * 0.5 : pts[0].price + (pts[0].price - pts[1].price) * 0.5);
      const bIdx = pts[1].barIndex;
      pts.push({
        x: pts[1].x,
        y: this.priceToY(stopP, priceRange, areaH),
        price: stopP,
        barIndex: bIdx,
        time: pts[1].time
      });
    }

    if (toolType === 'trendline' && pts.length >= 2) {
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      ctx.lineTo(pts[1].x, pts[1].y);
      ctx.stroke();
    } else if (toolType === 'ray' && pts.length >= 2) {
      const dx = pts[1].x - pts[0].x;
      const dy = pts[1].y - pts[0].y;
      const len = Math.hypot(dx, dy);
      if (len > 0.001) {
        const rayLen = Math.max(this.width || 1200, this.height || 900) * 3;
        const factor = rayLen / len;
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        ctx.lineTo(pts[0].x + dx * factor, pts[0].y + dy * factor);
        ctx.stroke();
      }
    } else if (toolType === 'horizontal' && pts.length >= 1) {
      const y = pts[0].y;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(this.getChartArea().w, y);
      ctx.stroke();

      // Label & Price Tag Badge on Left
      const labelText = d.label ? `${d.label} [${this.formatPrice(pts[0].price)}]` : ` ${this.formatPrice(pts[0].price)}`;
      ctx.font = 'bold 10px JetBrains Mono, monospace';
      const textW = ctx.measureText(labelText).width;
      const tagH = 18;
      const tagY = Math.max(2, Math.min(areaH - tagH - 2, y - tagH));

      // Draw high-contrast background pill
      ctx.fillStyle = color;
      if (typeof ctx.roundRect === 'function') {
        ctx.beginPath();
        ctx.roundRect(8, tagY, textW + 12, tagH, 3);
        ctx.fill();
      } else {
        ctx.fillRect(8, tagY, textW + 12, tagH);
      }

      // Draw white text
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'left';
      ctx.fillText(labelText, 14, tagY + 13);
    } else if (toolType === 'vertical' && pts.length >= 1) {
      const x = pts[0].x;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, areaH);
      ctx.stroke();
    } else if (toolType === 'extline' && pts.length >= 2) {
      const dx = pts[1].x - pts[0].x;
      const dy = pts[1].y - pts[0].y;
      const chartW = this.getChartArea().w;
      if (Math.abs(dx) > 0.001) {
        const slope = dy / dx;
        ctx.beginPath();
        ctx.moveTo(0, pts[0].y + slope * (0 - pts[0].x));
        ctx.lineTo(chartW, pts[0].y + slope * (chartW - pts[0].x));
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.moveTo(pts[0].x, 0);
        ctx.lineTo(pts[0].x, areaH);
        ctx.stroke();
      }
    } else if (toolType === 'hray' && pts.length >= 1) {
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      ctx.lineTo(this.getChartArea().w, pts[0].y);
      ctx.stroke();
    } else if (toolType === 'crossline' && pts.length >= 1) {
      ctx.beginPath();
      ctx.moveTo(0, pts[0].y);
      ctx.lineTo(this.getChartArea().w, pts[0].y);
      ctx.moveTo(pts[0].x, 0);
      ctx.lineTo(pts[0].x, areaH);
      ctx.stroke();
    } else if (toolType === 'fib' && pts.length >= 2) {
      const p1 = pts[0], p2 = pts[1];
      const levels = [
        { ratio: 0.0, color: '#94a3b8' },
        { ratio: 0.236, color: '#ef4444' },
        { ratio: 0.382, color: '#f59e0b' },
        { ratio: 0.5, color: '#10b981' },
        { ratio: 0.618, color: '#06b6d4' },
        { ratio: 0.786, color: '#8b5cf6' },
        { ratio: 1.0, color: '#94a3b8' }
      ];
      const priceDiff = p2.price - p1.price;
      const chartW = this.getChartArea().w;
      const startX = Math.min(p1.x, p2.x);
      const endX = Math.max(p1.x, p2.x, chartW);

      for (let i = 0; i < levels.length; i++) {
        const lvl = levels[i];
        const fibPrice = p1.price + priceDiff * lvl.ratio;
        const fibY = this.priceToY(fibPrice, priceRange, areaH);

        ctx.strokeStyle = lvl.color;
        ctx.lineWidth = style.lineWidth || 1.2;
        ctx.beginPath();
        ctx.moveTo(startX, fibY);
        ctx.lineTo(endX, fibY);
        ctx.stroke();

        ctx.fillStyle = lvl.color;
        ctx.font = '10px JetBrains Mono, monospace';
        ctx.fillText(`Fib ${lvl.ratio} (${this.formatPrice(fibPrice)})`, startX + 6, fibY - 3);

        // Fill background band to next level
        if (i < levels.length - 1) {
          const nextPrice = p1.price + priceDiff * levels[i + 1].ratio;
          const nextY = this.priceToY(nextPrice, priceRange, areaH);
          ctx.fillStyle = lvl.color;
          ctx.globalAlpha = 0.08;
          ctx.fillRect(startX, Math.min(fibY, nextY), endX - startX, Math.abs(nextY - fibY));
          ctx.globalAlpha = 1.0;
        }
      }
    } else if (toolType === 'rect' && pts.length >= 2) {
      const left = Math.min(pts[0].x, pts[1].x);
      const top = Math.min(pts[0].y, pts[1].y);
      const w = Math.abs(pts[1].x - pts[0].x);
      const h = Math.abs(pts[1].y - pts[0].y);

      ctx.fillStyle = style.fill || this._colorWithAlpha(color, 0.12);
      ctx.fillRect(left, top, w, h);
      ctx.strokeRect(left, top, w, h);
    } else if ((toolType === 'long' || toolType === 'short') && pts.length >= 2) {
      this._drawPositionRiskReward(d, pts, priceRange, areaH);
    } else if (toolType === 'ruler' && pts.length >= 2) {
      this._drawRuler(pts);
    } else if (toolType === 'brush' && pts.length > 1) {
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) {
        ctx.lineTo(pts[i].x, pts[i].y);
      }
      ctx.stroke();
    } else if (toolType === 'text' && pts.length >= 1) {
      const hasExplicitCol = !!(style.color || d.color);
      const defaultTextCol = this._isLightTheme() ? '#0f172a' : '#f8fafc';
      const txtCol = hasExplicitCol
        ? (this._isLightTheme() && color.toLowerCase() === '#f8fafc' ? '#0f172a' : color)
        : defaultTextCol;
      ctx.fillStyle = txtCol;
      ctx.font = '12px JetBrains Mono, monospace';
      ctx.fillText(d.text || 'Annotation', pts[0].x, pts[0].y);
    } else if (toolType === 'channel' && pts.length >= 2) {
      const p0 = pts[0], p1 = pts[1];
      const p2 = pts[2] || { x: p0.x, y: p0.y + 35 };
      const dx10 = p1.x - p0.x;
      const slope = Math.abs(dx10) > 0.001 ? (p1.y - p0.y) / dx10 : 0;
      const baseYAtP2 = p0.y + slope * (p2.x - p0.x);
      const dy = p2.y - baseYAtP2;
      const chartW = this.getChartArea().w;
      const extendRight = !!(style.extendRight || d.extendRight);
      const extendLeft = !!(style.extendLeft || d.extendLeft);
      const endX = extendRight ? Math.max(p1.x, chartW) : p1.x;
      const endY = p0.y + slope * (endX - p0.x);
      const startX = extendLeft ? Math.min(p0.x, 0) : p0.x;
      const startY = p0.y + slope * (startX - p0.x);

      // Base line
      ctx.beginPath();
      ctx.moveTo(startX, startY);
      ctx.lineTo(endX, endY);
      ctx.stroke();

      // Parallel line
      ctx.beginPath();
      ctx.moveTo(startX, startY + dy);
      ctx.lineTo(endX, endY + dy);
      ctx.stroke();

      // Midline (dashed)
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(startX, startY + dy / 2);
      ctx.lineTo(endX, endY + dy / 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // Fill channel body
      ctx.fillStyle = style.fill || this._colorWithAlpha(color, 0.10);
      ctx.beginPath();
      ctx.moveTo(startX, startY);
      ctx.lineTo(endX, endY);
      ctx.lineTo(endX, endY + dy);
      ctx.lineTo(startX, startY + dy);
      ctx.closePath();
      ctx.fill();
    } else if (toolType === 'fibext' && pts.length >= 2) {
      const p0 = pts[0], p1 = pts[1];
      const p2 = pts[2] || p1;
      const swing = p1.price - p0.price;
      const chartW = this.getChartArea().w;
      const startX = p2.x;
      const endX = Math.max(chartW, p2.x + 100);
      const extLevels = [0.0, 0.618, 1.0, 1.618, 2.618, 3.618];

      // Draw connection lines between anchor points
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
      ctx.setLineDash([]);

      for (const ratio of extLevels) {
        const lvlPrice = p2.price + swing * ratio;
        const lvlY = this.priceToY(lvlPrice, priceRange, areaH);
        ctx.strokeStyle = ratio === 1.0 ? '#10b981' : (ratio === 1.618 ? '#06b6d4' : color);
        ctx.beginPath();
        ctx.moveTo(startX, lvlY);
        ctx.lineTo(endX, lvlY);
        ctx.stroke();

        ctx.fillStyle = ctx.strokeStyle;
        ctx.font = '10px JetBrains Mono, monospace';
        ctx.fillText(`Ext ${ratio} (${this.formatPrice(lvlPrice)})`, startX + 6, lvlY - 3);
      }
    } else if (toolType === 'avwap' && pts.length >= 1 && candles && candles.length > 0) {
      const anchorTime = pts[0].time || (candles[Math.max(0, Math.min(candles.length - 1, pts[0].barIndex || 0))]?.time || 0);
      if (anchorTime <= candles[candles.length - 1].time) {
        const anchorIdx = Math.max(0, Math.min(candles.length - 1, this.timeToBarIndex(anchorTime)));
        const visRange = this.getVisibleRange();
        const endIdx = Math.min(candles.length - 1, visRange.end);
        let cumVol = 0;
        let cumTypicalVol = 0;
        const avColor = style.color || d.color || '#06b6d4';
        ctx.strokeStyle = avColor;
        ctx.lineWidth = style.lineWidth || 2.0;
        ctx.beginPath();
        let started = false;

        for (let i = anchorIdx; i <= endIdx; i++) {
          const c = candles[i];
          const vol = c.volume || 1;
          const hlc3 = (c.high + c.low + c.close) / 3;
          cumVol += vol;
          cumTypicalVol += hlc3 * vol;
          const avwapPrice = cumTypicalVol / (cumVol || 1);
          if (i >= visRange.start - 1) {
            const x = this.barIndexToX(i);
            const y = this.priceToY(avwapPrice, priceRange, areaH);
            if (!started) { ctx.moveTo(x, y); started = true; } else { ctx.lineTo(x, y); }
          }
        }
        if (started) ctx.stroke();
      }

      // Anchor icon
      const avColor = style.color || d.color || '#06b6d4';
      ctx.fillStyle = avColor;
      ctx.beginPath();
      ctx.arc(pts[0].x, pts[0].y, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.font = 'bold 9px JetBrains Mono, monospace';
      ctx.fillText('⚓ AVWAP', pts[0].x + 6, pts[0].y - 4);
    }

    // Render interactive control handles if selected
    if (isSelected) {
      ctx.setLineDash([]);
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#2563eb';
      ctx.lineWidth = 2.0;
      const handlesToDraw = (toolType === 'brush' && pts.length > 2)
        ? [pts[0], pts[pts.length - 1]]
        : pts;
      for (const p of handlesToDraw) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }

    ctx.restore();
  }

  _drawPositionRiskReward(d, pts, priceRange, areaH) {
    const ctx = this.ctx;
    const isLong = (d.toolType || d.type) === 'long';
    const entryP = pts[0].price;
    const targetP = pts[1].price;
    const stopP = pts[2] ? pts[2].price : (d.stopPrice || (isLong ? entryP - (targetP - entryP) * 0.5 : entryP + (entryP - targetP) * 0.5));

    const x1 = Math.min(pts[0].x, pts[1].x);
    const x2 = Math.max(pts[0].x, pts[1].x, (pts[2] ? pts[2].x : 0)) + 36;
    const w = Math.max(45, x2 - x1);

    const yEntry = this.priceToY(entryP, priceRange, areaH);
    const yTarget = this.priceToY(targetP, priceRange, areaH);
    const yStop = this.priceToY(stopP, priceRange, areaH);

    const denomP = Math.abs(entryP) > 1e-12 ? entryP : 1;
    const rewardPct = isLong ? ((targetP - entryP) / denomP) * 100 : ((entryP - targetP) / denomP) * 100;
    const riskPct = isLong ? ((entryP - stopP) / denomP) * 100 : ((stopP - entryP) / denomP) * 100;
    const rr = riskPct > 0 ? (rewardPct / riskPct).toFixed(2) : '0.00';

    // Target Box (Green)
    ctx.fillStyle = 'rgba(16, 185, 129, 0.16)';
    ctx.fillRect(x1, Math.min(yEntry, yTarget), w, Math.abs(yTarget - yEntry));
    ctx.strokeStyle = '#10b981';
    ctx.lineWidth = 1.4;
    ctx.strokeRect(x1, Math.min(yEntry, yTarget), w, Math.abs(yTarget - yEntry));

    // Stop Box (Red)
    ctx.fillStyle = 'rgba(239, 68, 68, 0.16)';
    ctx.fillRect(x1, Math.min(yEntry, yStop), w, Math.abs(yStop - yEntry));
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 1.4;
    ctx.strokeRect(x1, Math.min(yEntry, yStop), w, Math.abs(yStop - yEntry));

    // Middle entry line
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(x1, yEntry);
    ctx.lineTo(x1 + w, yEntry);
    ctx.stroke();

    // Labels
    ctx.font = 'bold 10px JetBrains Mono, monospace';
    ctx.fillStyle = '#10b981';
    ctx.fillText(`Target: ${this.formatPrice(targetP)} (${rewardPct >= 0 ? '+' : ''}${rewardPct.toFixed(2)}%)`, x1 + 6, yTarget - 4);
    ctx.fillStyle = '#ef4444';
    ctx.fillText(`Stop: ${this.formatPrice(stopP)} (-${Math.max(0, riskPct).toFixed(2)}%)`, x1 + 6, yStop + 12);
    ctx.fillStyle = '#38bdf8';
    ctx.fillText(`Entry: ${this.formatPrice(entryP)} | R:R ${rr}`, x1 + 6, yEntry - 4);
  }

  _drawRuler(pts) {
    const ctx = this.ctx;
    const p1 = pts[0], p2 = pts[1];
    const left = Math.min(p1.x, p2.x);
    const top = Math.min(p1.y, p2.y);
    const w = Math.abs(p2.x - p1.x);
    const h = Math.abs(p2.y - p1.y);

    ctx.fillStyle = 'rgba(59, 130, 246, 0.15)';
    ctx.fillRect(left, top, w, h);
    ctx.strokeStyle = '#3b82f6';
    ctx.setLineDash([3, 3]);
    ctx.strokeRect(left, top, w, h);

    const priceDiff = p2.price - p1.price;
    const pctDiff = Math.abs(p1.price) > 1e-12 ? ((priceDiff) / p1.price) * 100 : 0;
    const barsDiff = Math.abs(p2.barIndex - p1.barIndex);

    const theme = this.options.theme || {};
    ctx.fillStyle = theme.textColor || '#fff';
    ctx.font = '11px JetBrains Mono, monospace';
    ctx.fillText(`${priceDiff >= 0 ? '+' : ''}${this.formatPrice(priceDiff)} (${pctDiff >= 0 ? '+' : ''}${pctDiff.toFixed(2)}%)`, left + 8, top + 18);
    ctx.fillText(`${barsDiff} bars`, left + 8, top + 32);
  }

  // --- 10. Trade Lines & Alerts ---

  _roundRect(ctx, x, y, width, height, radius = 4, fill = true, stroke = false) {
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + width - radius, y);
    ctx.quadraticCurveTo(x + width, y, x + width, y + radius);
    ctx.lineTo(x + width, y + height - radius);
    ctx.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
    ctx.lineTo(x + radius, y + height);
    ctx.quadraticCurveTo(x, y + height, x, y + height - radius);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    ctx.closePath();
    if (fill) ctx.fill();
    if (stroke) ctx.stroke();
  }

  _renderTradeLines(priceRange, areaH) {
    const ctx = this.ctx;
    const chartW = this.getChartArea().w;
    this._tradeHandles = [];
    ctx.save();

    for (const t of this.openTrades) {
      if (t.symbol !== this.options.symbol) continue;
      const side = (t.side || 'LONG').toUpperCase();
      const isLong = side === 'LONG' || side === 'BUY';
      const entryPrice = parseFloat(t.entry_price ?? t.entryPrice ?? 0) || 1.0;
      const tpPrice = t.tp_price ?? t.tpPrice ?? t.takeProfit ?? null;
      const slPrice = t.sl_price ?? t.slPrice ?? t.stopLoss ?? null;
      const sizeUsd = parseFloat(t.size_usd ?? t.sizeUsd ?? 0) || 1000.0;
      const amount = parseFloat(t.qty ?? t.amount ?? 0) || (sizeUsd / entryPrice);

      // Entry line
      const yEntry = this.priceToY(entryPrice, priceRange, areaH);
      if (yEntry >= -2 && yEntry <= areaH + 2) {
        ctx.strokeStyle = '#3b82f6';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.moveTo(0, yEntry);
        ctx.lineTo(chartW, yEntry);
        ctx.stroke();

        ctx.fillStyle = '#3b82f6';
        ctx.font = 'bold 10px JetBrains Mono, monospace';
        ctx.fillText(`ORDER #${t.id} ${t.side} @ ${this.formatPrice(entryPrice)}`, 10, yEntry - 5);
      }

      // Take Profit (interactive draggable pill)
      if (tpPrice) {
        const yTp = this.priceToY(tpPrice, priceRange, areaH);
        if (yTp >= 0 && yTp <= areaH) {
          ctx.strokeStyle = '#10b981';
          ctx.lineWidth = 1.5;
          ctx.setLineDash([5, 4]);
          ctx.beginPath();
          ctx.moveTo(0, yTp);
          ctx.lineTo(chartW, yTp);
          ctx.stroke();

          const tpDiff = isLong ? (tpPrice - entryPrice) : (entryPrice - tpPrice);
          const tpPct = ((tpDiff / entryPrice) * 100);
          const tpPnl = tpDiff * amount;
          const tpSign = tpPnl >= 0 ? '+' : '-';
          const tpPctSign = tpPct >= 0 ? '+' : '-';
          const tpText = `TP ${this.formatPrice(tpPrice)} | ${tpSign}$${Math.abs(tpPnl).toFixed(2)} (${tpPctSign}${Math.abs(tpPct).toFixed(2)}%) ⇕`;

          ctx.font = 'bold 10px JetBrains Mono, monospace';
          const txtW = ctx.measureText(tpText).width + 16;
          const pillX = Math.max(10, chartW - txtW - 12);

          ctx.fillStyle = tpPnl >= 0 ? 'rgba(16, 185, 129, 0.9)' : 'rgba(239, 68, 68, 0.9)';
          this._roundRect(ctx, pillX, yTp - 10, txtW, 20, 4, true, false);
          ctx.fillStyle = '#ffffff';
          ctx.fillText(tpText, pillX + 8, yTp + 4);

          this._tradeHandles.push({
            tradeId: t.id,
            trade: t,
            type: 'tp',
            y: yTp,
            x: pillX,
            width: txtW,
            height: 20
          });
        }
      }

      // Stop Loss (interactive draggable pill)
      if (slPrice) {
        const ySl = this.priceToY(slPrice, priceRange, areaH);
        if (ySl >= 0 && ySl <= areaH) {
          ctx.strokeStyle = '#ef4444';
          ctx.lineWidth = 1.5;
          ctx.setLineDash([5, 4]);
          ctx.beginPath();
          ctx.moveTo(0, ySl);
          ctx.lineTo(chartW, ySl);
          ctx.stroke();

          const slDiff = isLong ? (slPrice - entryPrice) : (entryPrice - slPrice);
          const slPct = ((slDiff / entryPrice) * 100);
          const slPnl = slDiff * amount;
          const slSign = slPnl >= 0 ? '+' : '-';
          const slPctSign = slPct >= 0 ? '+' : '-';
          const slText = `SL ${this.formatPrice(slPrice)} | ${slSign}$${Math.abs(slPnl).toFixed(2)} (${slPctSign}${Math.abs(slPct).toFixed(2)}%) ⇕`;

          ctx.font = 'bold 10px JetBrains Mono, monospace';
          const txtW = ctx.measureText(slText).width + 16;
          const pillX = Math.max(10, chartW - txtW - 12);

          ctx.fillStyle = slPnl <= 0 ? 'rgba(239, 68, 68, 0.9)' : 'rgba(16, 185, 129, 0.9)';
          this._roundRect(ctx, pillX, ySl - 10, txtW, 20, 4, true, false);
          ctx.fillStyle = '#ffffff';
          ctx.fillText(slText, pillX + 8, ySl + 4);

          this._tradeHandles.push({
            tradeId: t.id,
            trade: t,
            type: 'sl',
            y: ySl,
            x: pillX,
            width: txtW,
            height: 20
          });
        }
      }
    }
    ctx.restore();
  }

  _renderAlertLines(priceRange, areaH) {
    const ctx = this.ctx;
    const chartW = this.getChartArea().w;
    ctx.save();

    for (const a of this.activeAlerts) {
      if (a.symbol !== this.options.symbol || !a.active) continue;
      const rawTarget = a.target_price ?? a.targetPrice ?? 0;
      const targetP = typeof rawTarget === 'number' ? rawTarget : parseFloat(rawTarget || 0);
      const isPriceCond = ['PRICE_CROSS', 'CROSS_ABOVE', 'CROSS_BELOW', 'DRAWING_CROSS'].includes(a.condition);
      if (!isPriceCond || targetP <= 0 || targetP < priceRange.min || targetP > priceRange.max) continue;

      const y = this.priceToY(targetP, priceRange, areaH);
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 1.2;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(chartW, y);
      ctx.stroke();

      ctx.fillStyle = '#f59e0b';
      ctx.font = 'bold 9px JetBrains Mono, monospace';
      ctx.textAlign = 'right';
      ctx.fillText(`🔔 ALERT ${this.formatPrice(targetP)}`, chartW - 8, y - 4);
    }
    ctx.restore();
  }

  _drawRefHLine(y, chartW) {
    this.ctx.beginPath();
    this.ctx.moveTo(0, y);
    this.ctx.lineTo(chartW, y);
    this.ctx.stroke();
  }

  _renderBacktestTrades(candles, visRange, priceRange, areaH) {
    if (!this.backtestTrades || this.backtestTrades.length === 0 || !candles || candles.length === 0) return;
    const ctx = this.ctx;
    ctx.save();
    for (const t of this.backtestTrades) {
      const isLong = (t.side || 'LONG').toUpperCase() === 'LONG' || (t.side || '').toUpperCase() === 'BUY';
      const isProfitable = (t.pnl || 0) >= 0;

      const entryIdx = t.entryTime ? this.timeToBarIndex(t.entryTime) : -1;
      const exitIdx = t.exitTime ? this.timeToBarIndex(t.exitTime) : -1;

      const xEntry = entryIdx >= 0 ? this.barIndexToX(entryIdx) : -100;
      const yEntry = this.priceToY(t.entryPrice, priceRange, areaH);
      const xExit = exitIdx >= 0 ? this.barIndexToX(exitIdx) : -100;
      const yExit = this.priceToY(t.exitPrice, priceRange, areaH);

      // Connect entry & exit with dashed line
      if (entryIdx >= 0 && exitIdx >= 0 && ((entryIdx >= visRange.start && entryIdx <= visRange.end) || (exitIdx >= visRange.start && exitIdx <= visRange.end))) {
        ctx.strokeStyle = isProfitable ? 'rgba(16, 185, 129, 0.6)' : 'rgba(239, 68, 68, 0.6)';
        ctx.lineWidth = 1.4;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(xEntry, yEntry);
        ctx.lineTo(xExit, yExit);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Draw Entry Marker
      if (entryIdx >= visRange.start && entryIdx <= visRange.end) {
        ctx.fillStyle = isLong ? '#10b981' : '#ef4444';
        ctx.beginPath();
        if (isLong) {
          ctx.moveTo(xEntry, yEntry + 8);
          ctx.lineTo(xEntry - 5, yEntry + 18);
          ctx.lineTo(xEntry + 5, yEntry + 18);
        } else {
          ctx.moveTo(xEntry, yEntry - 8);
          ctx.lineTo(xEntry - 5, yEntry - 18);
          ctx.lineTo(xEntry + 5, yEntry - 18);
        }
        ctx.closePath();
        ctx.fill();

        ctx.font = 'bold 9px JetBrains Mono, monospace';
        ctx.textAlign = 'center';
        ctx.fillText(isLong ? 'B' : 'S', xEntry, isLong ? yEntry + 27 : yEntry - 21);
      }

      // Draw Exit Marker
      if (exitIdx >= visRange.start && exitIdx <= visRange.end) {
        ctx.fillStyle = isProfitable ? '#10b981' : '#ef4444';
        ctx.beginPath();
        ctx.arc(xExit, yExit, 4.5, 0, Math.PI * 2);
        ctx.fill();

        ctx.font = 'bold 9px JetBrains Mono, monospace';
        ctx.textAlign = 'center';
        const pnlSign = t.pnl >= 0 ? '+' : '';
        const pnlText = `${pnlSign}$${(t.pnl || 0).toFixed(0)}`;
        ctx.fillText(pnlText, xExit, yExit - 7);
      }
    }
    ctx.restore();
  }

  setBacktestTrades(trades) {
    this.backtestTrades = Array.isArray(trades) ? trades : [];
    this.render();
  }

  clearBacktestTrades() {
    this.backtestTrades = [];
    this.render();
  }

  // --- 12. Sub-pane Oscillators ---

  _getSubpaneNaturalBounds(ind, candles, visRange) {
    const type = String(ind.type || ind.name || '').toUpperCase();
    if (type.includes('RSI') && !type.includes('STOCH')) {
      return { min: 0, max: 100, isOscillator: true };
    }
    if (type.includes('STOCH') || type.includes('MFI') || type.includes('ADX')) {
      return { min: 0, max: 100, isOscillator: true };
    }
    const cache = this._ensureIndicatorCache(candles);
    const indKey = `${ind.id || ind.type}_${JSON.stringify(ind.params || {})}`;
    const closes = cache.closes;

    if (type === 'KDJ') {
      let res = cache.subpanes.get(indKey);
      if (!res) {
        res = IndicatorsEngine.kdj(
          candles,
          _readParam(ind.params, ['period', 'length', 'ilong'], 9),
          _readParam(ind.params, ['signal', 'smooth', 'isig'], 3)
        );
        cache.subpanes.set(indKey, res);
      }
      let minVal = 0, maxVal = 100;
      const vStart = visRange?.start || 0;
      const vEnd = visRange?.end || candles.length - 1;
      for (let i = vStart; i <= vEnd; i++) {
        for (const arr of [res.k, res.d, res.j]) {
          const v = arr ? arr[i] : null;
          if (v !== null && v !== undefined && !isNaN(v)) {
            if (v < minVal) minVal = v;
            if (v > maxVal) maxVal = v;
          }
        }
      }
      const pad = Math.max(2, (maxVal - minVal) * 0.06);
      return { min: minVal - pad, max: maxVal + pad, isOscillator: true };
    }

    if (type.includes('MACD')) {
      let res = cache.subpanes.get(indKey);
      if (!res) {
        res = IndicatorsEngine.macd(closes, ind.params?.fast || 12, ind.params?.slow || 26, ind.params?.signal || 9);
        cache.subpanes.set(indKey, res);
      }
      let maxVal = 0.0001;
      const vStart = visRange?.start || 0;
      const vEnd = visRange?.end || candles.length - 1;
      for (let i = vStart; i <= vEnd; i++) {
        if (res.macd[i]) maxVal = Math.max(maxVal, Math.abs(res.macd[i]));
        if (res.signal[i]) maxVal = Math.max(maxVal, Math.abs(res.signal[i]));
        if (res.hist[i]) maxVal = Math.max(maxVal, Math.abs(res.hist[i]));
      }
      return { min: -maxVal, max: maxVal, isSymmetric: true };
    }
    if (type.includes('AO')) {
      let aoVals = cache.subpanes.get(indKey);
      if (!aoVals) {
        aoVals = IndicatorsEngine.awesomeOscillator(candles);
        cache.subpanes.set(indKey, aoVals);
      }
      let maxVal = 0.0001;
      const vStart = visRange?.start || 0;
      const vEnd = visRange?.end || candles.length - 1;
      for (let i = vStart; i <= vEnd; i++) {
        if (aoVals[i] !== null && !isNaN(aoVals[i])) maxVal = Math.max(maxVal, Math.abs(aoVals[i]));
      }
      return { min: -maxVal, max: maxVal, isSymmetric: true };
    }
    if (type.includes('CCI')) {
      return { min: -250, max: 250, isSymmetric: true };
    }
    if (type.includes('WILLIAMS')) {
      return { min: -100, max: 0, isOscillator: true };
    }
    if (type.includes('CMF')) {
      return { min: -0.5, max: 0.5, isSymmetric: true };
    }
    if (type.includes('FUNDING')) {
      let res = cache.subpanes.get(indKey);
      if (!res) {
        const fundData = this._futuresMetrics?.funding || [];
        res = IndicatorsEngine.calculateFundingRate(candles, fundData, { symbol: this.options.symbol });
        cache.subpanes.set(indKey, res);
      }
      if (res.unavailable) return { min: -0.001, max: 0.001, isSymmetric: true };
      let maxVal = 0.0003;
      const vStart = visRange?.start || 0;
      const vEnd = visRange?.end || candles.length - 1;
      for (let i = vStart; i <= vEnd; i++) {
        if (res.rates[i] !== null && res.rates[i] !== undefined && Number.isFinite(res.rates[i])) {
          maxVal = Math.max(maxVal, Math.abs(res.rates[i]));
        }
      }
      return { min: -maxVal * 1.25, max: maxVal * 1.25, isSymmetric: true };
    }
    if (type.includes('OPEN_INTEREST') || type === 'OI') {
      let res = cache.subpanes.get(indKey);
      if (!res) {
        const oiData = this._futuresMetrics?.openInterest || [];
        res = IndicatorsEngine.calculateOpenInterest(candles, oiData, { symbol: this.options.symbol });
        cache.subpanes.set(indKey, res);
      }
      if (res.unavailable) return { min: 0, max: 1000 };
      let minVal = Infinity, maxVal = -Infinity;
      const vStart = visRange?.start || 0;
      const vEnd = visRange?.end || candles.length - 1;
      for (let i = vStart; i <= vEnd; i++) {
        const v = res.values[i];
        if (v !== null && v !== undefined && Number.isFinite(v)) {
          if (v < minVal) minVal = v;
          if (v > maxVal) maxVal = v;
        }
      }
      if (minVal === Infinity || maxVal === -Infinity) { minVal = 0; maxVal = 1000; }
      const pad = (maxVal - minVal) * 0.1 || 100;
      return { min: Math.max(0, minVal - pad), max: maxVal + pad };
    }
    if (type.includes('LS_RATIO') || type.includes('LONG_SHORT')) {
      return { min: 0.5, max: 2.5, isOscillator: true };
    }
    if (type.includes('ATR')) {
      let atrVals = cache.subpanes.get(indKey);
      if (!atrVals) {
        atrVals = IndicatorsEngine.atr(candles, _readParam(ind.params, ["length", "period"], 14));
        cache.subpanes.set(indKey, atrVals);
      }
      let minVal = Infinity, maxVal = -Infinity;
      const vStart = visRange?.start || 0;
      const vEnd = visRange?.end || candles.length - 1;
      for (let i = vStart; i <= vEnd; i++) {
        const v = atrVals[i];
        if (v !== null && !isNaN(v)) {
          if (v < minVal) minVal = v;
          if (v > maxVal) maxVal = v;
        }
      }
      if (minVal === Infinity || maxVal === -Infinity) { minVal = 0; maxVal = 1; }
      const pad = (maxVal - minVal) * 0.08;
      return { min: minVal - pad, max: maxVal + pad };
    }
    if (type.includes('OBV')) {
      let obvVals = cache.subpanes.get(indKey);
      if (!obvVals) {
        obvVals = IndicatorsEngine.obv(candles);
        cache.subpanes.set(indKey, obvVals);
      }
      let minVal = Infinity, maxVal = -Infinity;
      const vStart = visRange?.start || 0;
      const vEnd = visRange?.end || candles.length - 1;
      for (let i = vStart; i <= vEnd; i++) {
        const v = obvVals[i];
        if (v !== null && !isNaN(v)) {
          if (v < minVal) minVal = v;
          if (v > maxVal) maxVal = v;
        }
      }
      if (minVal === Infinity || maxVal === -Infinity) { minVal = 0; maxVal = 1; }
      const pad = (maxVal - minVal) * 0.08;
      return { min: minVal - pad, max: maxVal + pad };
    }
    const customTypes = ['CUSTOM', 'ADAPT_EFV', 'FRACTAL_HARMONIC', 'BOILING_POINT', 'BTC_CONFLUENCE', 'BTC_CONFLUENCE_PI', 'GLOBAL_LIQUIDITY', 'GLOBAL_M2', 'UVOV', 'SENTIMENT_EXTREME', 'CVD_ABSORPTION', 'VOL_SQUEEZE', 'MC_B', 'BTC_LTH_INFLATION', 'STOCK_VALUATION', 'BUFFETT_MOAT', 'MACRO_BUFFETT'];
    if (customTypes.includes(type)) {
      const res = this._ensureSubpaneScriptResult(ind, candles);
      if (res) {
        let minVal = Infinity, maxVal = -Infinity;
        const vStart = visRange?.start || 0;
        const vEnd = visRange?.end || candles.length - 1;
        for (const p of (res.plots || [])) {
          for (let i = vStart; i <= vEnd; i++) {
            const v = p.series[i];
            if (v !== null && !isNaN(v)) {
              if (v < minVal) minVal = v;
              if (v > maxVal) maxVal = v;
            }
          }
        }
        if (type === 'MC_B' && Array.isArray(res.mfiWave)) {
          for (let i = vStart; i <= vEnd; i++) {
            const v = res.mfiWave[i];
            if (v !== null && !isNaN(v)) {
              if (v < minVal) minVal = v;
              if (v > maxVal) maxVal = v;
            }
          }
        }
        if (type === 'VOL_SQUEEZE' && Array.isArray(res.momentum)) {
          for (let i = vStart; i <= vEnd; i++) {
            const v = res.momentum[i];
            if (v !== null && v !== undefined && !isNaN(v)) {
              if (v < minVal) minVal = v;
              if (v > maxVal) maxVal = v;
            }
          }
        }
        for (const hl of (res.hlines || [])) {
          if (hl.value < minVal) minVal = hl.value;
          if (hl.value > maxVal) maxVal = hl.value;
        }
        if (minVal === Infinity || maxVal === -Infinity) { minVal = 0; maxVal = 100; }
        if (type === 'MC_B') {
          const boundAbs = Math.max(75, Math.min(135, Math.max(Math.abs(minVal), Math.abs(maxVal)) * 1.1));
          return { min: -boundAbs, max: boundAbs, isSymmetric: true };
        }
        if (type === 'VOL_SQUEEZE') {
          const maxAbs = Math.max(0.05, Math.abs(minVal), Math.abs(maxVal)) * 1.15;
          return { min: -maxAbs, max: maxAbs, isSymmetric: true };
        }
        if (type === 'BTC_LTH_INFLATION' && !res.hasData) {
          return { min: -2, max: 3 };
        }
        if (type === 'BUFFETT_MOAT') {
          return { min: Math.min(0, minVal - 5), max: Math.max(100, maxVal + 5) };
        }
        if (type === 'STOCK_VALUATION' && !res.hasData) {
          return { min: 0, max: 40 };
        }
        if (type === 'MACRO_BUFFETT' && !res.hasData) {
          return { min: 50, max: 230 };
        }
        const pad = Math.max(0.001, (maxVal - minVal) * 0.08);
        return { min: minVal - pad, max: maxVal + pad };
      }
    }
    return { min: 0, max: 100 };
  }

  _getSubpaneValY(val, minVal, maxVal, topY, botY, h, ind) {
    const scaleY = (ind && typeof ind.scaleY === 'number') ? ind.scaleY : 1.0;
    const offsetY = (ind && typeof ind.offsetY === 'number') ? ind.offsetY : 0.0;
    const naturalSpan = Math.max(0.000001, maxVal - minVal);
    const span = naturalSpan / scaleY;
    const midVal = (minVal + maxVal) / 2;
    const effMid = midVal - offsetY * span;
    const effMin = effMid - span / 2;
    const frac = (val - effMin) / span;
    return botY - frac * h;
  }

  _getSubpaneYVal(y, minVal, maxVal, topY, botY, h, ind) {
    const scaleY = (ind && typeof ind.scaleY === 'number') ? ind.scaleY : 1.0;
    const offsetY = (ind && typeof ind.offsetY === 'number') ? ind.offsetY : 0.0;
    const naturalSpan = Math.max(0.000001, maxVal - minVal);
    const span = naturalSpan / scaleY;
    const midVal = (minVal + maxVal) / 2;
    const effMid = midVal - offsetY * span;
    const effMin = effMid - span / 2;
    const frac = (botY - y) / Math.max(1, h);
    return effMin + frac * span;
  }

  _renderSubpanes(candles, visRange, chartW) {
    if (!this._lastSubpaneLayouts || this._lastSubpaneLayouts.length === 0) return;
    const ctx = this.ctx;
    const cache = this._ensureIndicatorCache(candles);
    const closes = cache.closes;
    const theme = this.options.theme || {};

    for (let s = 0; s < this._lastSubpaneLayouts.length; s++) {
      const layout = this._lastSubpaneLayouts[s];
      const ind = layout.ind;
      const topY = layout.topY;
      const botY = layout.botY;
      const h = layout.h;
      const indKey = `${ind.id || ind.type}_${JSON.stringify(ind.params || {})}`;

      ctx.save();
      ctx.fillStyle = theme.bgCanvas || '#0b0e14';
      ctx.fillRect(0, topY, chartW, h);

      if (ind.type === 'RSI') {
        let rsiVals = cache.subpanes.get(indKey);
        if (!rsiVals) {
          rsiVals = IndicatorsEngine.rsi(closes, ind.params?.length || 14);
          cache.subpanes.set(indKey, rsiVals);
        }
        const ob = ind.params?.overbought || 70;
        const os = ind.params?.oversold || 30;

        ctx.save();
        ctx.beginPath();
        ctx.rect(0, topY, chartW, h);
        ctx.clip();

        // Reference Lines 70, 50, 30
        const y70 = this._getSubpaneValY(ob, 0, 100, topY, botY, h, ind);
        const y50 = this._getSubpaneValY(50, 0, 100, topY, botY, h, ind);
        const y30 = this._getSubpaneValY(os, 0, 100, topY, botY, h, ind);

        ctx.strokeStyle = theme.refLine || theme.gridColor || '#334155';
        ctx.setLineDash([3, 3]);
        this._drawRefHLine(y70, chartW);
        this._drawRefHLine(y50, chartW);
        this._drawRefHLine(y30, chartW);

        ctx.fillStyle = 'rgba(247, 147, 26, 0.04)';
        ctx.fillRect(0, Math.min(y70, y30), chartW, Math.abs(y30 - y70));

        // RSI Line
        ctx.strokeStyle = ind.params?.color || '#f7931a';
        ctx.lineWidth = 1.8;
        ctx.setLineDash([]);
        ctx.beginPath();
        let started = false;
        for (let i = visRange.start; i <= visRange.end; i++) {
          const val = rsiVals[i];
          if (val === null || isNaN(val)) { started = false; continue; }
          const x = this.barIndexToX(i);
          const y = this._getSubpaneValY(val, 0, 100, topY, botY, h, ind);
          if (!started) { ctx.moveTo(x, y); started = true; }
          else { ctx.lineTo(x, y); }
        }
        ctx.stroke();
        ctx.restore();
      } else if (ind.type === 'MTF_RSI') {
        const higherTF = ind.params?.higherTF || '1h';
        const period = ind.params?.period || ind.params?.length || 14;
        const htfCandles = this._getMtfCandles(this.options.symbol, higherTF);
        let rsiVals = null;
        if (htfCandles && htfCandles.length > 0) {
          const mtfKey = `${indKey}_${htfCandles.length}_${htfCandles[htfCandles.length - 1].close}`;
          rsiVals = cache.subpanes.get(mtfKey);
          if (!rsiVals) {
            rsiVals = IndicatorsEngine.calculateMtfRsi(candles, htfCandles, period, higherTF);
            cache.subpanes.set(mtfKey, rsiVals);
          }
        }
        const ob = ind.params?.overbought || 70;
        const os = ind.params?.oversold || 30;

        ctx.save();
        ctx.beginPath();
        ctx.rect(0, topY, chartW, h);
        ctx.clip();

        // Reference Lines 70, 50, 30
        const y70 = this._getSubpaneValY(ob, 0, 100, topY, botY, h, ind);
        const y50 = this._getSubpaneValY(50, 0, 100, topY, botY, h, ind);
        const y30 = this._getSubpaneValY(os, 0, 100, topY, botY, h, ind);

        ctx.strokeStyle = theme.refLine || theme.gridColor || '#334155';
        ctx.setLineDash([3, 3]);
        this._drawRefHLine(y70, chartW);
        this._drawRefHLine(y50, chartW);
        this._drawRefHLine(y30, chartW);

        ctx.fillStyle = 'rgba(167, 139, 250, 0.05)';
        ctx.fillRect(0, Math.min(y70, y30), chartW, Math.abs(y30 - y70));

        // Stepped MTF RSI Line
        if (rsiVals && rsiVals.length > 0) {
          ctx.strokeStyle = ind.params?.color || '#a78bfa';
          ctx.lineWidth = ind.params?.width || 1.8;
          ctx.setLineDash([]);
          ctx.beginPath();
          let started = false;
          let prevY = 0;
          for (let i = visRange.start; i <= visRange.end; i++) {
            const val = rsiVals[i];
            if (val === null || isNaN(val)) continue;
            const x = this.barIndexToX(i);
            const y = this._getSubpaneValY(val, 0, 100, topY, botY, h, ind);
            if (!started) {
              ctx.moveTo(x, y);
              started = true;
            } else {
              ctx.lineTo(x, prevY);
              ctx.lineTo(x, y);
            }
            prevY = y;
          }
          ctx.stroke();
        }
        ctx.restore();
      } else if (ind.type === 'MACD') {
        let res = cache.subpanes.get(indKey);
        if (!res) {
          res = IndicatorsEngine.macd(closes, ind.params?.fast || 12, ind.params?.slow || 26, ind.params?.signal || 9);
          cache.subpanes.set(indKey, res);
        }
        let maxVal = 0.0001;
        for (let i = visRange.start; i <= visRange.end; i++) {
          if (res.macd[i]) maxVal = Math.max(maxVal, Math.abs(res.macd[i]));
          if (res.signal[i]) maxVal = Math.max(maxVal, Math.abs(res.signal[i]));
          if (res.hist[i]) maxVal = Math.max(maxVal, Math.abs(res.hist[i]));
        }

        ctx.save();
        ctx.beginPath();
        ctx.rect(0, topY, chartW, h);
        ctx.clip();

        const yZero = this._getSubpaneValY(0, -maxVal, maxVal, topY, botY, h, ind);

        // Zero Line
        ctx.strokeStyle = theme.refLine || theme.gridColor || '#334155';
        ctx.beginPath();
        ctx.moveTo(0, yZero);
        ctx.lineTo(chartW, yZero);
        ctx.stroke();

        // Histogram Bars
        for (let i = visRange.start; i <= visRange.end; i++) {
          const val = res.hist[i];
          if (val === null || isNaN(val)) continue;
          const x = this.barIndexToX(i);
          const yVal = this._getSubpaneValY(val, -maxVal, maxVal, topY, botY, h, ind);
          const barTop = Math.min(yZero, yVal);
          const barH = Math.max(1, Math.abs(yVal - yZero));
          ctx.fillStyle = val >= 0 ? (theme.bullCandle || '#10b981') : (theme.bearCandle || '#ef4444');
          ctx.fillRect(x - 2, barTop, 4, barH);
        }

        // MACD line
        ctx.strokeStyle = '#3b82f6';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        let startedM = false;
        for (let i = visRange.start; i <= visRange.end; i++) {
          if (res.macd[i] === null || isNaN(res.macd[i])) { startedM = false; continue; }
          const x = this.barIndexToX(i);
          const y = this._getSubpaneValY(res.macd[i], -maxVal, maxVal, topY, botY, h, ind);
          if (!startedM) { ctx.moveTo(x, y); startedM = true; }
          else { ctx.lineTo(x, y); }
        }
        ctx.stroke();

        // Signal line
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        let startedS = false;
        for (let i = visRange.start; i <= visRange.end; i++) {
          if (res.signal[i] === null || isNaN(res.signal[i])) { startedS = false; continue; }
          const x = this.barIndexToX(i);
          const y = this._getSubpaneValY(res.signal[i], -maxVal, maxVal, topY, botY, h, ind);
          if (!startedS) { ctx.moveTo(x, y); startedS = true; }
          else { ctx.lineTo(x, y); }
        }
        ctx.stroke();
        ctx.restore();
      } else if (ind.type === 'STOCH_RSI') {
        let srsi = cache.subpanes.get(indKey);
        if (!srsi) {
          srsi = IndicatorsEngine.stochRsi(closes, ind.params?.rsiPeriod || 14, ind.params?.stochPeriod || 14, ind.params?.kSmooth || 3, ind.params?.dSmooth || 3);
          cache.subpanes.set(indKey, srsi);
        }
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, topY, chartW, h);
        ctx.clip();

        const y80 = this._getSubpaneValY(80, 0, 100, topY, botY, h, ind);
        const y20 = this._getSubpaneValY(20, 0, 100, topY, botY, h, ind);
        const y50 = this._getSubpaneValY(50, 0, 100, topY, botY, h, ind);

        ctx.strokeStyle = theme.refLine || theme.gridColor || '#334155';
        ctx.setLineDash([3, 3]);
        this._drawRefHLine(y80, chartW);
        this._drawRefHLine(y50, chartW);
        this._drawRefHLine(y20, chartW);
        ctx.fillStyle = 'rgba(59, 130, 246, 0.04)';
        ctx.fillRect(0, Math.min(y80, y20), chartW, Math.abs(y20 - y80));

        // K line
        ctx.strokeStyle = '#3b82f6';
        ctx.lineWidth = 1.6;
        ctx.setLineDash([]);
        ctx.beginPath();
        let startedK = false;
        for (let i = visRange.start; i <= visRange.end; i++) {
          const v = srsi.k[i];
          if (v === null || isNaN(v)) { startedK = false; continue; }
          const x = this.barIndexToX(i);
          const y = this._getSubpaneValY(v, 0, 100, topY, botY, h, ind);
          if (!startedK) { ctx.moveTo(x, y); startedK = true; } else { ctx.lineTo(x, y); }
        }
        ctx.stroke();

        // D line
        ctx.strokeStyle = '#f97316';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        let startedD = false;
        for (let i = visRange.start; i <= visRange.end; i++) {
          const v = srsi.d[i];
          if (v === null || isNaN(v)) { startedD = false; continue; }
          const x = this.barIndexToX(i);
          const y = this._getSubpaneValY(v, 0, 100, topY, botY, h, ind);
          if (!startedD) { ctx.moveTo(x, y); startedD = true; } else { ctx.lineTo(x, y); }
        }
        ctx.stroke();
        ctx.restore();
      } else if (ind.type === 'ATR') {
        const bounds = this._getSubpaneNaturalBounds(ind, candles, visRange);
        let atrVals = cache.subpanes.get(indKey);
        if (!atrVals) {
          atrVals = IndicatorsEngine.atr(candles, _readParam(ind.params, ["length", "period"], 14));
          cache.subpanes.set(indKey, atrVals);
        }

        ctx.save();
        ctx.beginPath();
        ctx.rect(0, topY, chartW, h);
        ctx.clip();

        ctx.strokeStyle = '#a855f7';
        ctx.lineWidth = 1.6;
        ctx.setLineDash([]);
        ctx.beginPath();
        let started = false;
        for (let i = visRange.start; i <= visRange.end; i++) {
          const v = atrVals[i];
          if (v === null || isNaN(v)) { started = false; continue; }
          const x = this.barIndexToX(i);
          const y = this._getSubpaneValY(v, bounds.min, bounds.max, topY, botY, h, ind);
          if (!started) { ctx.moveTo(x, y); started = true; } else { ctx.lineTo(x, y); }
        }
        ctx.stroke();
        ctx.restore();
      } else if (ind.type === 'OBV') {
        const bounds = this._getSubpaneNaturalBounds(ind, candles, visRange);
        let obvVals = cache.subpanes.get(indKey);
        if (!obvVals) {
          obvVals = IndicatorsEngine.obv(candles);
          cache.subpanes.set(indKey, obvVals);
        }

        ctx.save();
        ctx.beginPath();
        ctx.rect(0, topY, chartW, h);
        ctx.clip();

        ctx.strokeStyle = '#06b6d4';
        ctx.lineWidth = 1.6;
        ctx.setLineDash([]);
        ctx.beginPath();
        let started = false;
        for (let i = visRange.start; i <= visRange.end; i++) {
          const v = obvVals[i];
          if (v === null || isNaN(v)) { started = false; continue; }
          const x = this.barIndexToX(i);
          const y = this._getSubpaneValY(v, bounds.min, bounds.max, topY, botY, h, ind);
          if (!started) { ctx.moveTo(x, y); started = true; } else { ctx.lineTo(x, y); }
        }
        ctx.stroke();
        ctx.restore();
      } else if (ind.type === 'STOCH') {
        let stoch = cache.subpanes.get(indKey);
        if (!stoch) {
          stoch = IndicatorsEngine.stochastic(candles, _readParam(ind.params, ["period", "kPeriod"], 14), _readParam(ind.params, ["smoothK", "smooth"], 3), _readParam(ind.params, ["smoothD", "dPeriod"], 3));
          cache.subpanes.set(indKey, stoch);
        }
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, topY, chartW, h);
        ctx.clip();

        const y80 = this._getSubpaneValY(80, 0, 100, topY, botY, h, ind);
        const y20 = this._getSubpaneValY(20, 0, 100, topY, botY, h, ind);
        const y50 = this._getSubpaneValY(50, 0, 100, topY, botY, h, ind);

        ctx.strokeStyle = theme.refLine || theme.gridColor || '#334155';
        ctx.setLineDash([3, 3]);
        this._drawRefHLine(y80, chartW);
        this._drawRefHLine(y50, chartW);
        this._drawRefHLine(y20, chartW);
        ctx.fillStyle = 'rgba(59, 130, 246, 0.04)';
        ctx.fillRect(0, Math.min(y80, y20), chartW, Math.abs(y20 - y80));

        // %K line
        ctx.strokeStyle = '#3b82f6';
        ctx.lineWidth = 1.6;
        ctx.setLineDash([]);
        ctx.beginPath();
        let startedK = false;
        for (let i = visRange.start; i <= visRange.end; i++) {
          const v = stoch.k[i];
          if (v === null || v === undefined || !Number.isFinite(v)) { startedK = false; continue; }
          const x = this.barIndexToX(i);
          const y = this._getSubpaneValY(v, 0, 100, topY, botY, h, ind);
          if (!startedK) { ctx.moveTo(x, y); startedK = true; } else { ctx.lineTo(x, y); }
        }
        ctx.stroke();

        // %D line
        ctx.strokeStyle = '#f97316';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        let startedD = false;
        for (let i = visRange.start; i <= visRange.end; i++) {
          const v = stoch.d[i];
          if (v === null || v === undefined || !Number.isFinite(v)) { startedD = false; continue; }
          const x = this.barIndexToX(i);
          const y = this._getSubpaneValY(v, 0, 100, topY, botY, h, ind);
          if (!startedD) { ctx.moveTo(x, y); startedD = true; } else { ctx.lineTo(x, y); }
        }
        ctx.stroke();
        ctx.restore();
      } else if (ind.type === 'KDJ') {
        let res = cache.subpanes.get(indKey);
        if (!res) {
          res = IndicatorsEngine.kdj(
            candles,
            _readParam(ind.params, ['period', 'length', 'ilong'], 9),
            _readParam(ind.params, ['signal', 'smooth', 'isig'], 3)
          );
          cache.subpanes.set(indKey, res);
        }
        const bounds = this._getSubpaneNaturalBounds(ind, candles, visRange);
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, topY, chartW, h);
        ctx.clip();

        // Optional pJ > pD background tinting
        if (ind.params?.showBg !== false) {
          const stripW = Math.max(1, this.barSpacing);
          for (let i = visRange.start; i <= visRange.end; i++) {
            const jVal = res.j[i];
            const dVal = res.d[i];
            if (jVal === null || dVal === null || isNaN(jVal) || isNaN(dVal)) continue;
            const x = this.barIndexToX(i);
            ctx.fillStyle = jVal > dVal ? 'rgba(16, 185, 129, 0.11)' : 'rgba(239, 68, 68, 0.11)';
            ctx.fillRect(x - stripW / 2, topY, stripW, h);
          }
        }

        // Reference Lines (80 / 50 / 20)
        const ob = _readParam(ind.params, ['overbought', 'obLevel'], 80);
        const os = _readParam(ind.params, ['oversold', 'osLevel'], 20);
        const yOb = this._getSubpaneValY(ob, bounds.min, bounds.max, topY, botY, h, ind);
        const y50 = this._getSubpaneValY(50, bounds.min, bounds.max, topY, botY, h, ind);
        const yOs = this._getSubpaneValY(os, bounds.min, bounds.max, topY, botY, h, ind);

        ctx.strokeStyle = theme.refLine || theme.gridColor || '#334155';
        ctx.setLineDash([3, 3]);
        this._drawRefHLine(yOb, chartW);
        this._drawRefHLine(y50, chartW);
        this._drawRefHLine(yOs, chartW);

        // Draw helper for %K, %D, %J lines
        const drawKdjLine = (series, color, width) => {
          ctx.strokeStyle = color;
          ctx.lineWidth = width;
          ctx.setLineDash([]);
          ctx.beginPath();
          let started = false;
          for (let i = visRange.start; i <= visRange.end; i++) {
            const v = series[i];
            if (v === null || isNaN(v)) { started = false; continue; }
            const x = this.barIndexToX(i);
            const y = this._getSubpaneValY(v, bounds.min, bounds.max, topY, botY, h, ind);
            if (!started) { ctx.moveTo(x, y); started = true; } else { ctx.lineTo(x, y); }
          }
          ctx.stroke();
        };

        drawKdjLine(res.k, ind.params?.kColor || '#f97316', 1.5);
        drawKdjLine(res.d, ind.params?.dColor || '#84cc16', 1.5);
        drawKdjLine(res.j, ind.params?.jColor || '#d946ef', 1.8);
        ctx.restore();
      } else if (ind.type === 'CCI') {
        let cciVals = cache.subpanes.get(indKey);
        if (!cciVals) {
          cciVals = IndicatorsEngine.cci(candles, _readParam(ind.params, ["length", "period"], 20));
          cache.subpanes.set(indKey, cciVals);
        }
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, topY, chartW, h);
        ctx.clip();

        const y100 = this._getSubpaneValY(100, -250, 250, topY, botY, h, ind);
        const ym100 = this._getSubpaneValY(-100, -250, 250, topY, botY, h, ind);
        const y0 = this._getSubpaneValY(0, -250, 250, topY, botY, h, ind);

        ctx.strokeStyle = theme.refLine || theme.gridColor || '#334155';
        ctx.setLineDash([3, 3]);
        this._drawRefHLine(y100, chartW);
        this._drawRefHLine(y0, chartW);
        this._drawRefHLine(ym100, chartW);

        ctx.strokeStyle = '#a855f7';
        ctx.lineWidth = 1.6;
        ctx.setLineDash([]);
        ctx.beginPath();
        let started = false;
        for (let i = visRange.start; i <= visRange.end; i++) {
          const v = cciVals[i];
          if (v === null || isNaN(v)) { started = false; continue; }
          const x = this.barIndexToX(i);
          const y = this._getSubpaneValY(v, -250, 250, topY, botY, h, ind);
          if (!started) { ctx.moveTo(x, y); started = true; } else { ctx.lineTo(x, y); }
        }
        ctx.stroke();
        ctx.restore();
      } else if (ind.type === 'WILLIAMS_R') {
        let wrVals = cache.subpanes.get(indKey);
        if (!wrVals) {
          wrVals = IndicatorsEngine.williamsR(candles, _readParam(ind.params, ["length", "period"], 14));
          cache.subpanes.set(indKey, wrVals);
        }
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, topY, chartW, h);
        ctx.clip();

        const y20 = this._getSubpaneValY(-20, -100, 0, topY, botY, h, ind);
        const y50 = this._getSubpaneValY(-50, -100, 0, topY, botY, h, ind);
        const y80 = this._getSubpaneValY(-80, -100, 0, topY, botY, h, ind);

        ctx.strokeStyle = theme.refLine || theme.gridColor || '#334155';
        ctx.setLineDash([3, 3]);
        this._drawRefHLine(y20, chartW);
        this._drawRefHLine(y50, chartW);
        this._drawRefHLine(y80, chartW);

        ctx.strokeStyle = '#06b6d4';
        ctx.lineWidth = 1.6;
        ctx.setLineDash([]);
        ctx.beginPath();
        let started = false;
        for (let i = visRange.start; i <= visRange.end; i++) {
          const v = wrVals[i];
          if (v === null || isNaN(v)) { started = false; continue; }
          const x = this.barIndexToX(i);
          const y = this._getSubpaneValY(v, -100, 0, topY, botY, h, ind);
          if (!started) { ctx.moveTo(x, y); started = true; } else { ctx.lineTo(x, y); }
        }
        ctx.stroke();
        ctx.restore();
      } else if (ind.type === 'ADX') {
        let res = cache.subpanes.get(indKey);
        if (!res) {
          res = IndicatorsEngine.adx(candles, _readParam(ind.params, ["length", "period"], 14));
          cache.subpanes.set(indKey, res);
        }
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, topY, chartW, h);
        ctx.clip();

        const y25 = this._getSubpaneValY(25, 0, 100, topY, botY, h, ind);
        ctx.strokeStyle = theme.refLine || theme.gridColor || '#334155';
        ctx.setLineDash([3, 3]);
        this._drawRefHLine(y25, chartW);

        // +DI
        ctx.strokeStyle = '#10b981';
        ctx.lineWidth = 1.2;
        ctx.setLineDash([]);
        ctx.beginPath();
        let stPlus = false;
        for (let i = visRange.start; i <= visRange.end; i++) {
          const v = res.plusDI[i];
          if (v === null || isNaN(v)) { stPlus = false; continue; }
          const x = this.barIndexToX(i);
          const y = this._getSubpaneValY(v, 0, 100, topY, botY, h, ind);
          if (!stPlus) { ctx.moveTo(x, y); stPlus = true; } else { ctx.lineTo(x, y); }
        }
        ctx.stroke();

        // -DI
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        let stMin = false;
        for (let i = visRange.start; i <= visRange.end; i++) {
          const v = res.minusDI[i];
          if (v === null || isNaN(v)) { stMin = false; continue; }
          const x = this.barIndexToX(i);
          const y = this._getSubpaneValY(v, 0, 100, topY, botY, h, ind);
          if (!stMin) { ctx.moveTo(x, y); stMin = true; } else { ctx.lineTo(x, y); }
        }
        ctx.stroke();

        // ADX
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        let stAdx = false;
        for (let i = visRange.start; i <= visRange.end; i++) {
          const v = res.adx[i];
          if (v === null || isNaN(v)) { stAdx = false; continue; }
          const x = this.barIndexToX(i);
          const y = this._getSubpaneValY(v, 0, 100, topY, botY, h, ind);
          if (!stAdx) { ctx.moveTo(x, y); stAdx = true; } else { ctx.lineTo(x, y); }
        }
        ctx.stroke();
        ctx.restore();
      } else if (ind.type === 'MFI') {
        let mfiVals = cache.subpanes.get(indKey);
        if (!mfiVals) {
          mfiVals = IndicatorsEngine.mfi(candles, _readParam(ind.params, ["length", "period"], 14));
          cache.subpanes.set(indKey, mfiVals);
        }
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, topY, chartW, h);
        ctx.clip();

        const y80 = this._getSubpaneValY(80, 0, 100, topY, botY, h, ind);
        const y20 = this._getSubpaneValY(20, 0, 100, topY, botY, h, ind);
        ctx.strokeStyle = theme.refLine || theme.gridColor || '#334155';
        ctx.setLineDash([3, 3]);
        this._drawRefHLine(y80, chartW);
        this._drawRefHLine(y20, chartW);
        ctx.fillStyle = 'rgba(16, 185, 129, 0.04)';
        ctx.fillRect(0, Math.min(y80, y20), chartW, Math.abs(y20 - y80));

        ctx.strokeStyle = '#10b981';
        ctx.lineWidth = 1.6;
        ctx.setLineDash([]);
        ctx.beginPath();
        let started = false;
        for (let i = visRange.start; i <= visRange.end; i++) {
          const v = mfiVals[i];
          if (v === null || isNaN(v)) { started = false; continue; }
          const x = this.barIndexToX(i);
          const y = this._getSubpaneValY(v, 0, 100, topY, botY, h, ind);
          if (!started) { ctx.moveTo(x, y); started = true; } else { ctx.lineTo(x, y); }
        }
        ctx.stroke();
        ctx.restore();
      } else if (ind.type === 'AO') {
        let aoVals = cache.subpanes.get(indKey);
        if (!aoVals) {
          aoVals = IndicatorsEngine.awesomeOscillator(candles);
          cache.subpanes.set(indKey, aoVals);
        }
        let maxVal = 0.0001;
        for (let i = visRange.start; i <= visRange.end; i++) {
          if (aoVals[i] !== null && !isNaN(aoVals[i])) maxVal = Math.max(maxVal, Math.abs(aoVals[i]));
        }
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, topY, chartW, h);
        ctx.clip();

        const yZero = this._getSubpaneValY(0, -maxVal, maxVal, topY, botY, h, ind);
        ctx.strokeStyle = theme.refLine || theme.gridColor || '#334155';
        ctx.beginPath();
        ctx.moveTo(0, yZero);
        ctx.lineTo(chartW, yZero);
        ctx.stroke();

        for (let i = visRange.start; i <= visRange.end; i++) {
          const val = aoVals[i];
          if (val === null || isNaN(val)) continue;
          const prev = aoVals[i - 1] || 0;
          const x = this.barIndexToX(i);
          const yVal = this._getSubpaneValY(val, -maxVal, maxVal, topY, botY, h, ind);
          const barTop = Math.min(yZero, yVal);
          const barH = Math.max(1, Math.abs(yVal - yZero));
          ctx.fillStyle = val >= prev ? (theme.bullCandle || '#10b981') : (theme.bearCandle || '#ef4444');
          ctx.fillRect(x - 2, barTop, 4, barH);
        }
        ctx.restore();
      } else if (ind.type === 'CMF') {
        let cmfVals = cache.subpanes.get(indKey);
        if (!cmfVals) {
          cmfVals = IndicatorsEngine.cmf(candles, _readParam(ind.params, ["length", "period"], 20));
          cache.subpanes.set(indKey, cmfVals);
        }
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, topY, chartW, h);
        ctx.clip();

        const yZero = this._getSubpaneValY(0, -0.5, 0.5, topY, botY, h, ind);
        ctx.strokeStyle = theme.refLine || theme.gridColor || '#334155';
        ctx.beginPath();
        ctx.moveTo(0, yZero);
        ctx.lineTo(chartW, yZero);
        ctx.stroke();

        ctx.strokeStyle = '#3b82f6';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        let started = false;
        for (let i = visRange.start; i <= visRange.end; i++) {
          const v = cmfVals[i];
          if (v === null || isNaN(v)) { started = false; continue; }
          const x = this.barIndexToX(i);
          const y = this._getSubpaneValY(v, -0.5, 0.5, topY, botY, h, ind);
          if (!started) { ctx.moveTo(x, y); started = true; } else { ctx.lineTo(x, y); }
        }
        ctx.stroke();
        ctx.restore();
      } else if (ind.type === 'FUNDING_RATE') {
        let res = cache.subpanes.get(indKey);
        if (!res) {
          const fundData = this._futuresMetrics?.funding || [];
          res = IndicatorsEngine.calculateFundingRate(candles, fundData, { symbol: this.options.symbol });
          cache.subpanes.set(indKey, res);
        }
        const bounds = this._getSubpaneNaturalBounds(ind, candles, visRange);

        ctx.save();
        ctx.beginPath();
        ctx.rect(0, topY, chartW, h);
        ctx.clip();

        if (res.unavailable) {
          this._drawSubpaneStatusBadge(chartW, topY, h, 'N/A (Crypto Perps Only)', '#94a3b8', true);
          ctx.restore();
        } else {
          // Zero line
          const yZero = this._getSubpaneValY(0, bounds.min, bounds.max, topY, botY, h, ind);
          ctx.strokeStyle = theme.refLine || theme.gridColor || '#475569';
          ctx.setLineDash([2, 2]);
          this._drawRefHLine(yZero, chartW);
          ctx.setLineDash([]);

          // Histogram bars
          const barW = Math.max(1, (this.barWidth || 6) * 0.7);
          for (let i = visRange.start; i <= visRange.end; i++) {
            const r = res.rates[i];
            if (r === null || r === undefined || !Number.isFinite(r)) continue;
            const x = this.barIndexToX(i);
            const yVal = this._getSubpaneValY(r, bounds.min, bounds.max, topY, botY, h, ind);
            const barH = Math.max(2, Math.abs(yVal - yZero));
            const barTop = Math.min(yVal, yZero);
            ctx.fillStyle = r >= 0 ? 'rgba(16, 185, 129, 0.85)' : 'rgba(239, 68, 68, 0.85)';
            ctx.fillRect(x - barW / 2, barTop, barW, barH);
          }
          if (res.isEstimated) this._drawSubpaneStatusBadge(chartW, topY, h, 'ESTIMATED', '#f59e0b', false);
          ctx.restore();
        }
      } else if (ind.type === 'OPEN_INTEREST') {
        let res = cache.subpanes.get(indKey);
        if (!res) {
          const oiData = this._futuresMetrics?.openInterest || [];
          res = IndicatorsEngine.calculateOpenInterest(candles, oiData, { symbol: this.options.symbol });
          cache.subpanes.set(indKey, res);
        }
        const bounds = this._getSubpaneNaturalBounds(ind, candles, visRange);

        ctx.save();
        ctx.beginPath();
        ctx.rect(0, topY, chartW, h);
        ctx.clip();

        if (res.unavailable) {
          this._drawSubpaneStatusBadge(chartW, topY, h, 'N/A (Crypto Perps Only)', '#94a3b8', true);
          ctx.restore();
        } else {
          ctx.strokeStyle = ind.params?.color || '#06b6d4';
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          let started = false;
          let firstX = 0;
          let lastX = 0;
          for (let i = visRange.start; i <= visRange.end; i++) {
            const v = res.values[i];
            if (v === null || v === undefined || !Number.isFinite(v)) { started = false; continue; }
            const x = this.barIndexToX(i);
            const y = this._getSubpaneValY(v, bounds.min, bounds.max, topY, botY, h, ind);
            if (!started) {
              firstX = x;
              ctx.moveTo(x, y);
              started = true;
            } else {
              ctx.lineTo(x, y);
            }
            lastX = x;
          }
          ctx.stroke();

          // Shaded area
          if (started) {
            ctx.lineTo(lastX, botY);
            ctx.lineTo(firstX, botY);
            ctx.closePath();
            ctx.fillStyle = 'rgba(6, 182, 212, 0.08)';
            ctx.fill();
          }
          if (res.isEstimated) this._drawSubpaneStatusBadge(chartW, topY, h, 'ESTIMATED', '#f59e0b', false);
          ctx.restore();
        }
      } else if (ind.type === 'LS_RATIO') {
        let res = cache.subpanes.get(indKey);
        if (!res) {
          const lsData = this._futuresMetrics?.longShortRatio || [];
          res = IndicatorsEngine.calculateLongShortRatio(candles, lsData, { symbol: this.options.symbol });
          cache.subpanes.set(indKey, res);
        }
        const bounds = this._getSubpaneNaturalBounds(ind, candles, visRange);

        ctx.save();
        ctx.beginPath();
        ctx.rect(0, topY, chartW, h);
        ctx.clip();

        if (res.unavailable) {
          this._drawSubpaneStatusBadge(chartW, topY, h, 'N/A (Crypto Perps Only)', '#94a3b8', true);
          ctx.restore();
        } else {
          // Baseline at 1.0 (Equal longs and shorts)
          const yOne = this._getSubpaneValY(1.0, bounds.min, bounds.max, topY, botY, h, ind);
          ctx.strokeStyle = theme.refLine || '#64748b';
          ctx.setLineDash([3, 3]);
          this._drawRefHLine(yOne, chartW);
          ctx.setLineDash([]);

          ctx.strokeStyle = '#f59e0b';
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          let started = false;
          for (let i = visRange.start; i <= visRange.end; i++) {
            const r = res.ratios[i];
            if (r === null || r === undefined || !Number.isFinite(r)) { started = false; continue; }
            const x = this.barIndexToX(i);
            const y = this._getSubpaneValY(r, bounds.min, bounds.max, topY, botY, h, ind);
            if (!started) { ctx.moveTo(x, y); started = true; } else { ctx.lineTo(x, y); }
          }
          ctx.stroke();
          if (res.isEstimated) this._drawSubpaneStatusBadge(chartW, topY, h, 'ESTIMATED', '#f59e0b', false);
          ctx.restore();
        }
      } else if (['CUSTOM', 'ADAPT_EFV', 'FRACTAL_HARMONIC', 'BOILING_POINT', 'BTC_CONFLUENCE', 'BTC_CONFLUENCE_PI', 'GLOBAL_LIQUIDITY', 'GLOBAL_M2', 'UVOV', 'SENTIMENT_EXTREME', 'CVD_ABSORPTION', 'VOL_SQUEEZE', 'MC_B', 'BTC_LTH_INFLATION', 'STOCK_VALUATION', 'BUFFETT_MOAT', 'MACRO_BUFFETT'].includes(ind.type)) {
        const res = this._ensureSubpaneScriptResult(ind, candles);
        if (res) {
          this._renderCustomSubpaneContent(res, ind, candles, visRange, chartW, topY, botY, h, theme);
        }
      }
      ctx.restore();
    }
  }

  _ensureSubpaneScriptResult(ind, candles) {
    if (!candles || candles.length === 0) return null;
    if (ind.id === 'custom_script_subpane' && ind.scriptResult) return ind.scriptResult;

    const cache = this._ensureIndicatorCache(candles);
    const type = ind.type;
    const p = ind.params || {};
    const cacheKey = `${this._getIndParamKey(ind)}_${type === 'CUSTOM' ? (ind.code || '') : ''}`;
    let res = cache.subpanes.get(cacheKey);
    if (!res) {
      if (type === 'ADAPT_EFV') res = IndicatorsEngine.calculateAdaptiveEFV(candles, p);
      else if (type === 'FRACTAL_HARMONIC') res = IndicatorsEngine.calculateFractalHarmonic(candles, p);
      else if (type === 'BOILING_POINT') res = IndicatorsEngine.calculateBoilingPoint(candles, p);
      else if (type === 'BTC_CONFLUENCE') res = IndicatorsEngine.calculateBtcConfluence(candles, p);
      else if (type === 'BTC_CONFLUENCE_PI') res = IndicatorsEngine.calculateBtcConfluencePi(candles, p);
      else if (type === 'GLOBAL_LIQUIDITY') res = IndicatorsEngine.calculateGlobalLiquidity(candles, p);
      else if (type === 'GLOBAL_M2') res = IndicatorsEngine.calculateGlobalM2(candles, p);
      else if (type === 'UVOV') res = IndicatorsEngine.calculateUVOV(candles, p);
      else if (type === 'SENTIMENT_EXTREME') {
        const extParams = Object.assign({}, p, { futuresMetrics: this._futuresMetrics });
        res = IndicatorsEngine.calculateSentimentExtreme(candles, extParams);
      }
      else if (type === 'CVD_ABSORPTION') res = IndicatorsEngine.calculateCvdAbsorption(candles, p);
      else if (type === 'VOL_SQUEEZE') res = IndicatorsEngine.calculateVolatilitySqueeze(candles, p, this._futuresMetrics);
      else if (type === 'MC_B') res = IndicatorsEngine.calculateMarketCipherB(candles, p);
      else if (type === 'BTC_LTH_INFLATION') res = IndicatorsEngine.calculateBtcLthInflation(candles, p, this._btcLthOnchain);
      else if (type === 'STOCK_VALUATION') res = IndicatorsEngine.calculateStockValuationMultiples(candles, p, this._stockFundamentals);
      else if (type === 'BUFFETT_MOAT') res = IndicatorsEngine.calculateBuffettMoatScore(candles, p, this._stockFundamentals);
      else if (type === 'MACRO_BUFFETT') res = IndicatorsEngine.calculateMacroBuffettIndicator(candles, p, this._macroBuffettData);
      else if (type === 'CUSTOM' && ind.code) {
        const canRunAsync = typeof Worker !== 'undefined' && typeof IndicatorsEngine.runCustomScriptAsync === 'function';
        if (canRunAsync) {
          const fullKey = `${cache.key}_${cacheKey}`;
          if (!this._customScriptPending.has(fullKey)) {
            this._customScriptPending.set(fullKey, true);
            const targetCacheKey = cache.key;
            IndicatorsEngine.runCustomScriptAsync(ind.code, candles, p)
              .then((asyncRes) => {
                this._customScriptPending.delete(fullKey);
                if (!this._destroyed && asyncRes) {
                  this._lastCustomSubpaneResults.set(cacheKey, asyncRes);
                  if (this._indCache && this._indCache.key === targetCacheKey) {
                    this._indCache.subpanes.set(cacheKey, asyncRes);
                  }
                  this.scheduleRender();
                }
              })
              .catch(() => {
                this._customScriptPending.delete(fullKey);
              });
          }
          return this._lastCustomSubpaneResults.get(cacheKey) || null;
        }
        res = IndicatorsEngine.runCustomScript(ind.code, candles, p);
      }
      if (res) {
        cache.subpanes.set(cacheKey, res);
      }
    }
    return res;
  }

  _drawSubpaneStatusBadge(chartW, topY, h, label, accentCol = '#94a3b8', centered = false) {
    const ctx = this.ctx;
    ctx.save();
    ctx.font = 'bold 9.5px JetBrains Mono, monospace';
    const tw = ctx.measureText(label).width + 14;
    const bx = centered ? Math.max(8, Math.floor((chartW - tw) / 2)) : Math.max(8, chartW - tw - 10);
    const by = centered ? Math.max(topY + 4, Math.floor(topY + (h - 20) / 2)) : (topY + 6);
    ctx.fillStyle = this._isLightTheme() ? 'rgba(255,255,255,0.92)' : 'rgba(15, 23, 42, 0.86)';
    ctx.strokeStyle = accentCol;
    ctx.lineWidth = 1;
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') ctx.roundRect(bx, by, tw, 18, 4); else ctx.rect(bx, by, tw, 18);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = accentCol;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, bx + tw / 2, by + 9.5);
    ctx.restore();
  }

  _renderCustomSubpaneContent(res, ind, candles, visRange, chartW, topY, botY, h, theme) {
    if (!res) return;
    const ctx = this.ctx;
    const bounds = this._getSubpaneNaturalBounds(ind, candles, visRange);

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, topY, chartW, h);
    ctx.clip();

    // 0. Per-bar background colors (e.g. KDJ pJ > pD)
    for (const bg of (res.bgcolors || [])) {
      if (bg && Array.isArray(bg.color)) {
        const stripW = Math.max(1, this.barSpacing);
        for (let i = visRange.start; i <= visRange.end; i++) {
          const col = bg.color[i];
          if (!col) continue;
          const x = this.barIndexToX(i);
          ctx.fillStyle = col;
          ctx.fillRect(x - stripW / 2, topY, stripW, h);
        }
      } else if (bg && typeof bg.color === 'string') {
        ctx.fillStyle = bg.color;
        ctx.fillRect(0, topY, chartW, h);
      }
    }

    // 1. Shaded Level Fills (e.g. Danger / Boiling / Accumulation zones)
    for (const f of (res.fills || [])) {
      if (!Number.isFinite(f?.from) || !Number.isFinite(f?.to)) continue;
      const yFrom = this._getSubpaneValY(f.from, bounds.min, bounds.max, topY, botY, h, ind);
      const yTo = this._getSubpaneValY(f.to, bounds.min, bounds.max, topY, botY, h, ind);
      const topFill = Math.min(yFrom, yTo);
      const fillH = Math.abs(yFrom - yTo);
      ctx.fillStyle = f.color || 'rgba(37, 99, 235, 0.08)';
      ctx.fillRect(0, topFill, chartW, fillH);
    }

    // 2. Bands
    for (const b of (res.bands || [])) {
      ctx.fillStyle = b.fill || 'rgba(37, 99, 235, 0.08)';
      for (let i = visRange.start; i <= visRange.end; i++) {
        const u = b.upper[i], l = b.lower[i];
        if (u === null || u === undefined || l === null || l === undefined || !Number.isFinite(u) || !Number.isFinite(l)) continue;
        const x = this.barIndexToX(i);
        const yU = this._getSubpaneValY(u, bounds.min, bounds.max, topY, botY, h, ind);
        const yL = this._getSubpaneValY(l, bounds.min, bounds.max, topY, botY, h, ind);
        ctx.fillRect(x - this.barSpacing / 2, Math.min(yU, yL), this.barSpacing, Math.abs(yU - yL));
      }
    }

    if (res.isSyntheticProxy) {
      this._drawSubpaneStatusBadge(chartW, topY, h, 'SYNTHETIC PROXY', '#eab308', false);
    }

    // 3. Reference Horizontal Lines
    for (const hl of (res.hlines || [])) {
      const y = this._getSubpaneValY(hl.value, bounds.min, bounds.max, topY, botY, h, ind);
      ctx.save();
      ctx.strokeStyle = hl.color || theme.refLine || '#475569';
      ctx.setLineDash(hl.dashed ? [3, 3] : []);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(chartW, y);
      ctx.stroke();
      ctx.fillStyle = hl.color || theme.textColor || '#64748b';
      ctx.font = '9px JetBrains Mono, monospace';
      ctx.textAlign = 'right';
      ctx.fillText(hl.label || String(hl.value), chartW - 6, y - 3);
      ctx.restore();
    }

    // 3.1. Script lines (2-pt line.new or vertical markers)
    for (const l of (res.lines || [])) {
      if (l.x1 !== undefined && l.y1 !== undefined && l.x2 !== undefined && l.y2 !== undefined) {
        if (Math.max(l.x1, l.x2) < visRange.start || Math.min(l.x1, l.x2) > visRange.end) continue;
        ctx.save();
        ctx.strokeStyle = l.color || '#3b82f6';
        ctx.lineWidth = l.width || 1.4;
        if (l.style === 'dashed') ctx.setLineDash([5, 4]);
        else if (l.style === 'dotted') ctx.setLineDash([2, 3]);
        ctx.beginPath();
        ctx.moveTo(this.barIndexToX(l.x1), this._getSubpaneValY(l.y1, bounds.min, bounds.max, topY, botY, h, ind));
        ctx.lineTo(this.barIndexToX(l.x2), this._getSubpaneValY(l.y2, bounds.min, bounds.max, topY, botY, h, ind));
        ctx.stroke();
        ctx.restore();
      } else {
        const bIdx = l.barIndex ?? (l.time ? this.timeToBarIndex(l.time) : undefined);
        if (bIdx !== undefined && bIdx >= visRange.start && bIdx <= visRange.end) {
          const x = this.barIndexToX(bIdx);
          ctx.save();
          ctx.strokeStyle = l.color || '#f97316';
          ctx.lineWidth = l.width || 1.5;
          if (l.style === 'dashed') ctx.setLineDash([5, 4]);
          else if (l.style === 'dotted') ctx.setLineDash([2, 3]);
          ctx.beginPath();
          ctx.moveTo(x, topY);
          ctx.lineTo(x, botY);
          ctx.stroke();
          ctx.restore();
        }
      }
    }

    // 3.5 Specialized Histograms & Multi-Layer Waves (CVD_ABSORPTION / VOL_SQUEEZE / MC_B)
    if (ind.type === 'MC_B') {
      const yZero = this._getSubpaneValY(0, bounds.min, bounds.max, topY, botY, h, ind);
      // a) Money Flow Cloud (Green / Red semi-transparent area around zero)
      if (Array.isArray(res.mfiWave)) {
        const barW = Math.max(1.5, this.barSpacing * 0.85);
        for (let i = visRange.start; i <= visRange.end; i++) {
          const mv = res.mfiWave[i];
          if (mv === null || isNaN(mv)) continue;
          const x = this.barIndexToX(i);
          const yM = this._getSubpaneValY(mv, bounds.min, bounds.max, topY, botY, h, ind);
          ctx.fillStyle = mv >= 0 ? 'rgba(16, 185, 129, 0.28)' : 'rgba(239, 68, 68, 0.28)';
          ctx.fillRect(x - barW / 2, Math.min(yZero, yM), barW, Math.max(1, Math.abs(yM - yZero)));
        }
      }
      // b) WaveTrend WT1 & WT2 area fills
      const fillWaveArea = (series, fillCol) => {
        if (!Array.isArray(series)) return;
        ctx.fillStyle = fillCol;
        ctx.beginPath();
        let firstX = null, lastX = null;
        for (let i = visRange.start; i <= visRange.end; i++) {
          const v = series[i];
          if (v === null || isNaN(v)) continue;
          const x = this.barIndexToX(i);
          const y = this._getSubpaneValY(v, bounds.min, bounds.max, topY, botY, h, ind);
          if (firstX === null) { firstX = x; ctx.moveTo(x, yZero); ctx.lineTo(x, y); }
          else ctx.lineTo(x, y);
          lastX = x;
        }
        if (firstX !== null && lastX !== null) {
          ctx.lineTo(lastX, yZero);
          ctx.closePath();
          ctx.fill();
        }
      };
      fillWaveArea(res.wt1, 'rgba(125, 211, 252, 0.30)');
      fillWaveArea(res.wt2, 'rgba(37, 99, 235, 0.36)');
      fillWaveArea(res.wtVwap, 'rgba(250, 204, 21, 0.22)');

      // c) StochRSI dual thin lines
      const drawThinLine = (series, col) => {
        if (!Array.isArray(series)) return;
        ctx.strokeStyle = col;
        ctx.lineWidth = 1.05;
        ctx.setLineDash([]);
        ctx.beginPath();
        let st = false;
        for (let i = visRange.start; i <= visRange.end; i++) {
          const v = series[i];
          if (v === null || isNaN(v)) continue;
          const x = this.barIndexToX(i);
          const y = this._getSubpaneValY(v, bounds.min, bounds.max, topY, botY, h, ind);
          if (!st) { ctx.moveTo(x, y); st = true; } else ctx.lineTo(x, y);
        }
        ctx.stroke();
      };
      drawThinLine(res.stochKCentered, 'rgba(192, 132, 252, 0.85)');
      drawThinLine(res.stochDCentered, 'rgba(244, 63, 94, 0.72)');

      // d) Divergences diagonal lines on WT2
      for (const dv of (res.divergences || [])) {
        if (dv.barB < visRange.start || dv.barA > visRange.end) continue;
        const xA = this.barIndexToX(dv.barA);
        const xB = this.barIndexToX(dv.barB);
        const yA = this._getSubpaneValY(dv.valA, bounds.min, bounds.max, topY, botY, h, ind);
        const yB = this._getSubpaneValY(dv.valB, bounds.min, bounds.max, topY, botY, h, ind);
        ctx.strokeStyle = dv.side === 'BULL' ? '#10b981' : '#ef4444';
        ctx.lineWidth = 1.4;
        ctx.setLineDash([3, 2]);
        ctx.beginPath();
        ctx.moveTo(xA, yA);
        ctx.lineTo(xB, yB);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // e) Glowing Green, Red, and Gold dots directly on WT2 curve
      for (let i = visRange.start; i <= visRange.end; i++) {
        const isGold = !!(res.goldDot && res.goldDot[i]);
        const isGreen = !!(res.greenDot && res.greenDot[i]);
        const isRed = !!(res.redDot && res.redDot[i]);
        if (!isGold && !isGreen && !isRed) continue;
        const w2 = res.wt2 ? res.wt2[i] : null;
        if (w2 === null || isNaN(w2)) continue;
        const x = this.barIndexToX(i);
        const y = this._getSubpaneValY(w2, bounds.min, bounds.max, topY, botY, h, ind);
        ctx.save();
        ctx.beginPath();
        ctx.arc(x, y, isGold ? 4.8 : 3.6, 0, Math.PI * 2);
        if (isGold) {
          ctx.fillStyle = '#fbbf24';
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.3;
          ctx.shadowColor = '#fbbf24';
          ctx.shadowBlur = 8;
        } else if (isGreen) {
          ctx.fillStyle = '#10b981';
          ctx.strokeStyle = '#052e16';
          ctx.lineWidth = 1;
          ctx.shadowColor = '#10b981';
          ctx.shadowBlur = 5;
        } else {
          ctx.fillStyle = '#ef4444';
          ctx.strokeStyle = '#450a0a';
          ctx.lineWidth = 1;
          ctx.shadowColor = '#ef4444';
          ctx.shadowBlur = 5;
        }
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    } else if (ind.type === 'CVD_ABSORPTION' && Array.isArray(res.delta)) {
      let maxDeltaAbs = 1e-8;
      for (let i = visRange.start; i <= visRange.end; i++) {
        const d = Math.abs(res.delta[i] || 0);
        if (d > maxDeltaAbs) maxDeltaAbs = d;
      }
      const barW = Math.max(1.5, this.barSpacing * 0.62);
      const midY = topY + h * 0.52;
      const halfSpan = h * 0.34;
      for (let i = visRange.start; i <= visRange.end; i++) {
        const d = res.delta[i];
        if (d === null || d === undefined || isNaN(d)) continue;
        const x = this.barIndexToX(i);
        const barH = Math.max(1, (Math.abs(d) / maxDeltaAbs) * halfSpan);
        ctx.fillStyle = d >= 0 ? 'rgba(16, 185, 129, 0.28)' : 'rgba(239, 68, 68, 0.28)';
        if (d >= 0) ctx.fillRect(x - barW / 2, midY - barH, barW, barH);
        else ctx.fillRect(x - barW / 2, midY, barW, barH);
      }
    } else if (ind.type === 'VOL_SQUEEZE' && Array.isArray(res.momentum)) {
      const yZero = this._getSubpaneValY(0, bounds.min, bounds.max, topY, botY, h, ind);
      const barW = Math.max(1.5, this.barSpacing * 0.66);
      for (let i = visRange.start; i <= visRange.end; i++) {
        const m = res.momentum[i];
        if (m === null || m === undefined || isNaN(m)) continue;
        const prevM = i > 0 ? (res.momentum[i - 1] ?? m) : m;
        const x = this.barIndexToX(i);
        const yVal = this._getSubpaneValY(m, bounds.min, bounds.max, topY, botY, h, ind);
        const rising = m >= prevM;
        ctx.fillStyle = m >= 0
          ? (rising ? 'rgba(34, 211, 238, 0.85)' : 'rgba(14, 116, 144, 0.72)')
          : (!rising ? 'rgba(239, 68, 68, 0.85)' : 'rgba(249, 115, 22, 0.72)');
        const rectTop = Math.min(yZero, yVal);
        const rectH = Math.max(1.5, Math.abs(yVal - yZero));
        ctx.fillRect(x - barW / 2, rectTop, barW, rectH);
        // Zero-line Squeeze Dot (Orange = BB inside KC compression, Green = Fired / No Squeeze)
        if (Array.isArray(res.squeezeOn)) {
          const isSq = !!res.squeezeOn[i];
          ctx.fillStyle = isSq ? '#f97316' : '#10b981';
          ctx.beginPath();
          ctx.arc(x, yZero, Math.max(1.8, Math.min(3.5, this.barSpacing * 0.22)), 0, Math.PI * 2);
          ctx.fill();
        }
      }
    } else if (ind.type === 'BTC_LTH_INFLATION' && Array.isArray(res.marketInflation)) {
      const yZero = this._getSubpaneValY(0, bounds.min, bounds.max, topY, botY, h, ind);
      const stripW = Math.max(1.2, this.barSpacing + 0.5);
      for (let i = visRange.start; i <= visRange.end; i++) {
        const mv = res.marketInflation[i];
        if (mv === null || mv === undefined || isNaN(mv)) continue;
        const nv = Array.isArray(res.nominalInflation) ? res.nominalInflation[i] : null;
        const x = this.barIndexToX(i);
        const yVal = this._getSubpaneValY(mv, bounds.min, bounds.max, topY, botY, h, ind);
        if (mv < 0) {
          ctx.fillStyle = 'rgba(16, 185, 129, 0.20)';
        } else if (nv !== null && nv !== undefined && mv > nv) {
          ctx.fillStyle = 'rgba(239, 68, 68, 0.18)';
        } else {
          ctx.fillStyle = 'rgba(249, 115, 22, 0.12)';
        }
        ctx.fillRect(x - stripW / 2, Math.min(yZero, yVal), stripW, Math.max(1, Math.abs(yVal - yZero)));
      }
    }

    // 4. Script Plots
    for (const p of (res.plots || [])) {
      ctx.strokeStyle = p.color || '#3b82f6';
      ctx.lineWidth = p.width ?? p.lineWidth ?? 1.8;
      ctx.setLineDash([]);
      ctx.beginPath();
      let started = false;
      for (let i = visRange.start; i <= visRange.end; i++) {
        const val = p.series[i];
        if (val === null || val === undefined || isNaN(val)) { started = false; continue; }
        const x = this.barIndexToX(i);
        const y = this._getSubpaneValY(val, bounds.min, bounds.max, topY, botY, h, ind);
        if (!started) { ctx.moveTo(x, y); started = true; }
        else { ctx.lineTo(x, y); }
      }
      ctx.stroke();
    }

    // 5. Signal Shapes (Triangles, Diamonds, Circles, Cross, Text)
    const drawSubShapeAt = (shp, barIdx) => {
      const x = this.barIndexToX(barIdx);
      const isTop = shp.location === 'abovebar' || shp.location === 'top';
      const y = shp.price !== undefined
        ? this._getSubpaneValY(shp.price, bounds.min, bounds.max, topY, botY, h, ind)
        : (isTop ? topY + 16 : botY - 16);
      ctx.save();
      ctx.fillStyle = shp.color || '#10b981';
      ctx.beginPath();
      if (shp.shape === 'triangleup') {
        ctx.moveTo(x, y - 6);
        ctx.lineTo(x - 5, y + 4);
        ctx.lineTo(x + 5, y + 4);
        ctx.closePath();
      } else if (shp.shape === 'triangledown') {
        ctx.moveTo(x, y + 6);
        ctx.lineTo(x - 5, y - 4);
        ctx.lineTo(x + 5, y - 4);
        ctx.closePath();
      } else if (shp.shape === 'diamond') {
        ctx.moveTo(x, y - 5);
        ctx.lineTo(x + 5, y);
        ctx.lineTo(x, y + 5);
        ctx.lineTo(x - 5, y);
        ctx.closePath();
      } else {
        ctx.arc(x, y, 4, 0, Math.PI * 2);
      }
      ctx.fill();
      if (shp.text) {
        ctx.font = '9px JetBrains Mono, monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = shp.color || '#10b981';
        ctx.fillText(shp.text, x, isTop ? y - 8 : y + 14);
      }
      ctx.restore();
    };

    for (const shp of (res.shapes || [])) {
      if (Array.isArray(shp.conditions)) {
        for (let i = visRange.start; i <= visRange.end; i++) {
          if (shp.conditions[i]) drawSubShapeAt(shp, i);
        }
      } else {
        const idx = shp.index ?? shp.barIndex;
        if (idx !== undefined && idx >= visRange.start && idx <= visRange.end) {
          drawSubShapeAt(shp, idx);
        }
      }
    }

    ctx.restore();
  }

  // --- 13. Scale Renderers ---

  _renderPriceScale(priceRange, mainAreaH) {
    const ctx = this.ctx;
    const chartArea = this.getChartArea();
    const scaleX = chartArea.w;
    const scaleW = chartArea.priceScaleW;
    const theme = this.options.theme;

    ctx.save();
    // Background
    ctx.fillStyle = theme.bgScale || theme.bgCanvas || '#0e1219';
    ctx.fillRect(scaleX, 0, scaleW, this.height);

    ctx.strokeStyle = theme.borderScale || theme.gridColor || '#232936';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(scaleX, 0);
    ctx.lineTo(scaleX, this.height);
    ctx.stroke();

    // Price Ticks with proper top & bottom padding so labels never clip
    ctx.fillStyle = theme.textColor || '#94a3b8';
    ctx.font = '11px JetBrains Mono, monospace';
    ctx.textAlign = 'left';

    const tickYs = this._getPriceTickYs(mainAreaH);
    for (const y of tickYs) {
      const price = this.yToPrice(y, priceRange, mainAreaH);
      ctx.fillText(this.formatPrice(price), scaleX + 6, y + 4);
    }

    // Latest Candle Price Badge (clamped to remain fully visible inside main area)
    const candles = this.getActiveCandles();
    if (candles.length > 0) {
      const last = candles[candles.length - 1];
      const yCalculated = Math.floor(this.priceToY(last.close, priceRange, mainAreaH));
      const yLast = Math.max(12, Math.min(mainAreaH - 12, yCalculated));
      const isBull = last.close >= last.open;
      ctx.fillStyle = isBull ? (theme.bullCandle || '#10b981') : (theme.bearCandle || '#ef4444');
      ctx.fillRect(scaleX, yLast - 10, scaleW, 20);

      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 11px JetBrains Mono, monospace';
      ctx.fillText(this.formatPrice(last.close), scaleX + 6, yLast + 4);

      // Bar Close Countdown Timer
      const countdownStr = this._getBarCountdownText(last.time);
      if (countdownStr && mainAreaH >= 48) {
        const cdY = yLast + 11 + 16 <= mainAreaH - 2 ? yLast + 11 : Math.max(2, yLast - 27);
        ctx.fillStyle = theme.borderScale || theme.gridColor || '#171c26';
        ctx.fillRect(scaleX, cdY, scaleW, 16);
        ctx.fillStyle = theme.textColor || '#94a3b8';
        ctx.font = '9px JetBrains Mono, monospace';
        ctx.fillText(`⏱ ${countdownStr}`, scaleX + 6, cdY + 12);
      }
    }

    // Horizontal drawings & AI level price badges on scale
    for (const d of this.drawings) {
      if (d.symbol && d.symbol !== this.options.symbol) continue;
      if (d.hidden) continue;
      const t = d.toolType || d.type;
      if (t === 'horizontal' && d.points && d.points.length > 0 && d.points[0].price !== undefined) {
        const p = d.points[0].price;
        const yCal = Math.floor(this.priceToY(p, priceRange, mainAreaH));
        if (yCal >= 8 && yCal <= mainAreaH - 8) {
          const badgeColor = (d.style && d.style.color) || d.color || '#3b82f6';
          ctx.fillStyle = badgeColor;
          ctx.fillRect(scaleX, yCal - 8, scaleW, 16);
          ctx.fillStyle = '#ffffff';
          ctx.font = 'bold 9px JetBrains Mono, monospace';
          ctx.textAlign = 'left';
          ctx.fillText(this.formatPrice(p), scaleX + 4, yCal + 4);
        }
      }
    }

    // Sub-pane scales & dynamic ticks on price axis
    if (this._lastSubpaneLayouts && this._lastSubpaneLayouts.length > 0) {
      const visRange = this.getVisibleRange();
      for (let s = 0; s < this._lastSubpaneLayouts.length; s++) {
        const layout = this._lastSubpaneLayouts[s];
        const subY = layout.topY;
        const subH = layout.h;
        if (subH <= 20) continue;

        ctx.strokeStyle = theme.subpaneSep || theme.borderScale || '#232936';
        ctx.beginPath();
        ctx.moveTo(scaleX, subY);
        ctx.lineTo(this.width, subY);
        ctx.stroke();

        const sp = layout.ind;
        const bounds = this._getSubpaneNaturalBounds(sp, candles, visRange);
        ctx.fillStyle = theme.textColor || '#64748b';
        ctx.font = '9px JetBrains Mono, monospace';

        const steps = Math.max(2, Math.min(4, Math.floor(subH / 32)));
        const isFunding = sp && String(sp.type || '').toUpperCase().includes('FUNDING');
        for (let i = 1; i < steps; i++) {
          const y = subY + Math.floor((subH / steps) * i);
          const val = this._getSubpaneYVal(y, bounds.min, bounds.max, layout.topY, layout.botY, subH, sp);
          let valStr;
          const absV = Math.abs(val);
          if (isFunding) valStr = `${(val * 100).toFixed(4)}%`;
          else if (absV >= 1000) valStr = Math.round(val).toLocaleString();
          else if (absV >= 10) valStr = val.toFixed(1);
          else if (absV > 0 && absV < 0.05) valStr = val.toFixed(4);
          else valStr = val.toFixed(2);
          ctx.fillText(valStr, scaleX + 6, y + 3);
        }
      }
    }
    ctx.restore();
  }

  _getBarCountdownText(lastBarTime) {
    if (!lastBarTime) return null;
    const sec = this._getIntervalSeconds();
    const nowSec = Math.floor(Date.now() / 1000);
    const closeTime = lastBarTime + sec;
    let diff = closeTime - nowSec;
    if (diff < 0) diff = 0;
    if (diff > sec * 2) return null;
    diff = Math.min(sec, diff);
    const days = Math.floor(diff / 86400);
    const hours = Math.floor((diff % 86400) / 3600);
    const m = Math.floor((diff % 3600) / 60);
    const s = diff % 60;
    if (days > 0) {
      return `${days}d ${hours}h`;
    }
    if (hours > 0) {
      return `${hours}h ${m.toString().padStart(2, '0')}m`;
    }
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  }

  _renderTimeScale(visRange, candles, chartW) {
    const ctx = this.ctx;
    const chartArea = this.getChartArea();
    const timeH = chartArea.timeScaleH;
    const timeY = this.height - timeH;
    const theme = this.options.theme;

    ctx.save();
    ctx.fillStyle = theme.bgScale || theme.bgCanvas || '#0e1219';
    ctx.fillRect(0, timeY, this.width, timeH);

    ctx.strokeStyle = theme.borderScale || theme.gridColor || '#232936';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, timeY);
    ctx.lineTo(this.width, timeY);
    ctx.stroke();

    ctx.fillStyle = theme.textColor || '#94a3b8';
    ctx.font = '10px JetBrains Mono, monospace';
    ctx.textAlign = 'center';

    const tf = this.options.interval || '';
    const intervalBars = this._getTimeTickIntervalBars();
    const renderBars = this._getRenderBarsForChart(candles);
    const barOffset = candles.length - renderBars.length;
    for (let b = visRange.start; b <= visRange.end; b++) {
      const barObj = renderBars[b - barOffset] || candles[b];
      if (b % intervalBars === 0 && barObj && barObj.time) {
        const x = this.barIndexToX(b);
        if (x < 15 || x > chartArea.w - 15) continue;
        const tzOffset = (typeof window !== 'undefined' && window.OmniTimezoneOffsetHours !== undefined) ? window.OmniTimezoneOffsetHours : 0;
        const dt = new Date((barObj.time + tzOffset * 3600) * 1000);
        const timeStr = `${dt.getUTCHours().toString().padStart(2, '0')}:${dt.getUTCMinutes().toString().padStart(2, '0')}`;
        const dateStr = `${dt.getUTCMonth() + 1}/${dt.getUTCDate()}`;

        let labelText = timeStr;
        if (tf.includes('y') || tf.includes('Y')) {
          labelText = `${dt.getUTCFullYear()}`;
        } else if (tf.includes('M')) {
          labelText = `${dt.getUTCFullYear()}-${(dt.getUTCMonth() + 1).toString().padStart(2, '0')}`;
        } else if (tf.includes('d') || tf.includes('D') || tf.includes('w') || tf.includes('W')) {
          const yr = dt.getUTCFullYear().toString().slice(-2);
          labelText = `${dateStr}/${yr}`;
        }

        ctx.fillText(labelText, x, timeY + Math.floor(timeH / 2) + 4);
      }
    }
    ctx.restore();
  }

  _renderCrosshair(chartArea, mainAreaH, priceRange, candles) {
    const ctx = this.ctx;
    const ch = this.crosshair;
    const theme = this.options.theme;

    ctx.save();
    ctx.strokeStyle = theme.crosshair;
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 3]);

    // Vertical line
    if (ch.x >= 0 && ch.x <= chartArea.w) {
      ctx.beginPath();
      ctx.moveTo(ch.x, 0);
      ctx.lineTo(ch.x, this.height - chartArea.timeScaleH);
      ctx.stroke();
    }

    // Horizontal line
    if (ch.y >= 0 && ch.y <= mainAreaH) {
      ctx.beginPath();
      ctx.moveTo(0, ch.y);
      ctx.lineTo(chartArea.w, ch.y);
      ctx.stroke();

      // Magnet snap indicator dot
      if (ch.snapped && ch.x >= 0 && ch.x <= chartArea.w) {
        ctx.save();
        ctx.setLineDash([]);
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 1.8;
        ctx.fillStyle = 'rgba(56, 189, 248, 0.45)';
        ctx.beginPath();
        ctx.arc(ch.x, ch.y, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      // Price Tag on Scale
      ctx.fillStyle = theme.crosshairTagBg || '#1e293b';
      ctx.fillRect(chartArea.w, ch.y - 10, chartArea.priceScaleW, 20);
      ctx.fillStyle = theme.crosshairTagText || '#f8fafc';
      ctx.font = '11px JetBrains Mono, monospace';
      ctx.textAlign = 'left';
      ctx.fillText(this.formatPrice(ch.price), chartArea.w + 6, ch.y + 4);
    } else if (this._lastSubpaneLayouts && this._lastSubpaneLayouts.length > 0) {
      const subLayout = this._lastSubpaneLayouts.find(l => ch.y >= l.topY && ch.y <= l.botY);
      if (subLayout && subLayout.ind) {
        ctx.beginPath();
        ctx.moveTo(0, ch.y);
        ctx.lineTo(chartArea.w, ch.y);
        ctx.stroke();

        const bounds = this._getSubpaneNaturalBounds(subLayout.ind, candles, this.getVisibleRange());
        const curVal = this._getSubpaneYVal(ch.y, bounds.min, bounds.max, subLayout.topY, subLayout.botY, subLayout.h, subLayout.ind);
        const isFunding = String(subLayout.ind.type || '').toUpperCase().includes('FUNDING');
        let curValStr = isFunding
          ? `${(curVal * 100).toFixed(4)}%`
          : (Math.abs(curVal) >= 100 ? curVal.toFixed(1) : curVal.toFixed(2));
        if (!isFunding && Math.abs(curVal) >= 1000) curValStr = Math.round(curVal).toLocaleString();

        ctx.fillStyle = theme.crosshairTagBg || '#1e293b';
        ctx.fillRect(chartArea.w, ch.y - 10, chartArea.priceScaleW, 20);
        ctx.fillStyle = theme.crosshairTagText || '#f8fafc';
        ctx.font = '10px JetBrains Mono, monospace';
        ctx.textAlign = 'left';
        ctx.fillText(curValStr, chartArea.w + 6, ch.y + 4);
      }
    }

    // Time Tag on Bottom Scale
    if (ch.x >= 0 && ch.x <= chartArea.w && ch.time > 0) {
      const tzOffset = (typeof window !== 'undefined' && window.OmniTimezoneOffsetHours !== undefined) ? window.OmniTimezoneOffsetHours : 0;
      const dt = new Date((ch.time + tzOffset * 3600) * 1000);
      const tf = this.options.interval || '';
      let str = '';
      if (tf.includes('y') || tf.includes('Y')) {
        str = `${dt.getUTCFullYear()}`;
      } else if (tf.includes('M')) {
        str = `${dt.getUTCFullYear()}-${(dt.getUTCMonth() + 1).toString().padStart(2, '0')}`;
      } else if (tf.includes('d') || tf.includes('D') || tf.includes('w') || tf.includes('W')) {
        str = `${dt.getUTCFullYear()}-${(dt.getUTCMonth() + 1).toString().padStart(2, '0')}-${dt.getUTCDate().toString().padStart(2, '0')}`;
      } else {
        str = `${dt.getUTCFullYear()}-${(dt.getUTCMonth() + 1).toString().padStart(2, '0')}-${dt.getUTCDate().toString().padStart(2, '0')} ${dt.getUTCHours().toString().padStart(2, '0')}:${dt.getUTCMinutes().toString().padStart(2, '0')}`;
      }
      const pillW = 130;
      const pillHalf = pillW / 2;
      const tagX = Math.max(pillHalf, Math.min(chartArea.w - pillHalf, ch.x));
      ctx.fillStyle = theme.crosshairTagBg || '#1e293b';
      ctx.fillRect(tagX - pillHalf, this.height - chartArea.timeScaleH, pillW, chartArea.timeScaleH);
      ctx.fillStyle = theme.crosshairTagText || '#f8fafc';
      ctx.font = '10px JetBrains Mono, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(str, tagX, this.height - 8);
    }

    ctx.restore();
  }

  _escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  _initLegendEvents() {
    this.legendEl.addEventListener('touchstart', () => {
      this._isTouchingLegend = true;
    }, { passive: true });
    this.legendEl.addEventListener('touchend', () => {
      this._isTouchingLegend = false;
    }, { passive: true });
    this.legendEl.addEventListener('touchcancel', () => {
      this._isTouchingLegend = false;
    }, { passive: true });
    this.legendEl.addEventListener('pointerdown', (e) => {
      this._isTouchingLegend = true;
      e.stopPropagation();
    });
    this.legendEl.addEventListener('pointerup', () => {
      this._isTouchingLegend = false;
    }, { passive: true });
    this.legendEl.addEventListener('pointercancel', () => {
      this._isTouchingLegend = false;
    }, { passive: true });
    this.legendEl.addEventListener('mousedown', (e) => e.stopPropagation());
    this.legendEl.addEventListener('mousemove', (e) => e.stopPropagation());
    this.legendEl.addEventListener('pointermove', (e) => e.stopPropagation());
    this.legendEl.addEventListener('click', (e) => {
      this._isTouchingLegend = false;
      if (typeof this.onActivate === 'function') {
        this.onActivate();
      }

      const collapseBtn = e.target.closest('.legend-collapse-btn, [data-legend-action="toggle-collapse"]');
      if (collapseBtn) {
        e.stopPropagation();
        this.legendCollapsed = !this.legendCollapsed;
        this.render();
        return;
      }

      const ohlcBtn = e.target.closest('[data-legend-action="toggle-ohlc"]');
      if (ohlcBtn) {
        e.stopPropagation();
        this.ohlcHidden = !this.ohlcHidden;
        this.render();
        return;
      }

      const eyeAllBtn = e.target.closest('[data-legend-action="toggle-all-indicators"]');
      if (eyeAllBtn) {
        e.stopPropagation();
        const activeInds = (this.indicators || []).filter(ind => ind && ind.enabled);
        const anyVisible = activeInds.some(ind => !ind.hidden);
        for (const ind of activeInds) {
          ind.hidden = anyVisible;
        }
        this.render();
        if (this.onIndicatorsUpdated) this.onIndicatorsUpdated(this.indicators);
        return;
      }

      const symbolBtn = e.target.closest('.legend-symbol');
      if (symbolBtn) {
        e.stopPropagation();
        const searchBtn = document.getElementById('btn-symbol-search');
        if (searchBtn) {
          searchBtn.click();
        } else {
          const modal = document.getElementById('dialog-symbol-search');
          if (modal && !modal.open) {
            modal.showModal();
            document.getElementById('input-search-symbol')?.focus();
          }
        }
        return;
      }

      const actionBtn = e.target.closest('.legend-ind-actions button');
      if (actionBtn) {
        e.stopPropagation();
        const indRow = actionBtn.closest('.legend-ind-row');
        const indId = indRow?.getAttribute('data-id');
        const action = actionBtn.getAttribute('data-action');
        const ind = this.indicators.find(i => String(i.id || i.name || i.type) === indId);
        if (!ind) return;

        if (action === 'toggle-visibility') {
          ind.hidden = !ind.hidden;
          this.render();
          if (this.onIndicatorsUpdated) this.onIndicatorsUpdated(this.indicators);
        } else if (action === 'info') {
          if (this.onIndicatorInfo) {
            this.onIndicatorInfo(ind, this);
          }
        } else if (action === 'settings') {
          if (this.onIndicatorSettings) {
            this.onIndicatorSettings(ind, this);
          }
        } else if (action === 'remove') {
          this.indicators = this.indicators.filter(i => String(i.id || i.name || i.type) !== indId);
          this.render();
          if (this.onIndicatorsUpdated) this.onIndicatorsUpdated(this.indicators);
        }
        return;
      }

      const clickedIndRow = e.target.closest('.legend-ind-row');
      if (clickedIndRow) {
        e.stopPropagation();
        const indId = clickedIndRow.getAttribute('data-id');
        const ind = this.indicators.find(i => String(i.id || i.name || i.type) === indId);
        if (ind) {
          if (ind.hidden) {
            ind.hidden = false;
            this.render();
            if (this.onIndicatorsUpdated) this.onIndicatorsUpdated(this.indicators);
          } else if (this.onIndicatorSettings) {
            this.onIndicatorSettings(ind, this);
          }
        }
        return;
      }
    });
  }

  _updateLegend(candles, visRange) {
    if (this._isTouchingLegend) return;
    const renderBars = this._getRenderBarsForChart(candles);
    const barOffset = candles.length - renderBars.length;
    let bar = renderBars[renderBars.length - 1] || candles[candles.length - 1];
    if (this.crosshair.active && this.crosshair.barIndex >= 0) {
      const rIdx = this.crosshair.barIndex - barOffset;
      if (renderBars[rIdx]) bar = renderBars[rIdx];
      else if (candles[this.crosshair.barIndex]) bar = candles[this.crosshair.barIndex];
    }
    if (!bar) return;

    const isMobile = this.width < 600;
    const isBull = bar.close >= bar.open;
    const diff = bar.close - bar.open;
    const diffPct = bar.open ? ((diff / bar.open) * 100).toFixed(2) : '0.00';
    const colorCls = isBull ? 'bull' : 'bear';

    const oStr = this.formatPrice(bar.open);
    const hStr = this.formatPrice(bar.high);
    const lStr = this.formatPrice(bar.low);
    const cStr = this.formatPrice(bar.close);
    const diffStr = (isMobile && !this.crosshair.active)
      ? `${diff >= 0 ? '+' : ''}${diffPct}%`
      : `${diff >= 0 ? '+' : ''}${this.formatPrice(diff)} (${diffPct}%)`;

    const activeInds = (this.indicators || []).filter(ind => ind && ind.enabled);
    const overlayInds = activeInds.filter(ind => ind.overlay !== false);
    const hiddenSubpanes = activeInds.filter(ind => ind.overlay === false && ind.hidden);
    const hasSubpanes = activeInds.some(ind => ind.overlay === false && !ind.hidden)
      || !!(this.customScriptResults && this.customScriptResults.success && this.customScriptResults.overlay === false && !this.customScriptResults.hidden);
    const legendInds = this.mainPaneMaximized ? overlayInds : [...overlayInds, ...hiddenSubpanes];
    const anyVisible = activeInds.some(ind => !ind.hidden);

    const collapseTitle = this.legendCollapsed ? 'ინდიკატორების სიის გაშლა' : 'ინდიკატორების სიის ჩაკეცვა';
    const collapseText = this.legendCollapsed ? `▸ ${legendInds.length} fx` : '▾ fx';

    let ohlcHtml = '';
    if (!this.ohlcHidden) {
      if (isMobile) {
        if (this.crosshair.active) {
          ohlcHtml = `
            <span class="legend-ohlc">C: <b class="${colorCls}" data-ohlc-val="c">${cStr}</b></span>
            <span class="legend-diff ${colorCls}" data-ohlc-val="diff">${diffStr}</span>
          `;
        } else {
          ohlcHtml = `
            <span class="legend-ohlc"><b class="${colorCls}" data-ohlc-val="c">${cStr}</b></span>
            <span class="legend-diff ${colorCls}" data-ohlc-val="diff">${diffStr}</span>
          `;
        }
      } else {
        ohlcHtml = `
          <span class="legend-ohlc">O: <b data-ohlc-val="o">${oStr}</b></span>
          <span class="legend-ohlc">H: <b data-ohlc-val="h">${hStr}</b></span>
          <span class="legend-ohlc">L: <b data-ohlc-val="l">${lStr}</b></span>
          <span class="legend-ohlc">C: <b class="${colorCls}" data-ohlc-val="c">${cStr}</b></span>
          <span class="legend-diff ${colorCls}" data-ohlc-val="diff">${diffStr}</span>
        `;
      }
    }

    const ohlcToggleBtn = `
      <button class="legend-tool-btn ${this.ohlcHidden ? 'active-dim' : ''}" data-legend-action="toggle-ohlc" title="${this.ohlcHidden ? 'OHLC ინფორმაციის ჩვენება' : 'OHLC ინფორმაციის დამალვა'}">
        ${this.ohlcHidden ? `${ChartPane.ICONS.eyeOff} OHLC` : 'OHLC'}
      </button>
    `;

    const collapseBtnHtml = legendInds.length > 0 ? `
      <button class="legend-collapse-btn" data-legend-action="toggle-collapse" title="${collapseTitle}">${collapseText}</button>
      <button class="legend-tool-btn legend-eye-all-btn" data-legend-action="toggle-all-indicators" title="${anyVisible ? 'ყველა ინდიკატორის დამალვა' : 'ყველა ინდიკატორის გამოჩენა'}">
        ${anyVisible ? ChartPane.ICONS.eyeOn : ChartPane.ICONS.eyeOff}
      </button>
    ` : '';

    const indItems = [];
    if (!this.legendCollapsed && legendInds.length > 0) {
      const hoverIdx = (this.crosshair.active && this.crosshair.barIndex >= 0 && this.crosshair.barIndex < candles.length)
        ? this.crosshair.barIndex
        : candles.length - 1;
      const cache = this._ensureIndicatorCache(candles);

      for (const ind of legendInds) {
        const isHidden = !!ind.hidden;
        const isSubpane = ind.overlay === false;
        const params = ind.params || {};
        const color = ind.color || params.color || (
          ind.type === 'EMA_CROSS' ? '#38bdf8' :
          (ind.type === 'LIQUIDITY_MAP' ? '#facc15' :
          (ind.type === 'EMA21_DIV' ? '#ef4444' :
          (ind.type === 'SMC_PRO' ? '#10b981' :
          (ind.type === 'ANCHORED_VWAP' ? '#38bdf8' :
          (ind.type === 'MTF_RADAR' ? '#f59e0b' :
          (ind.type === 'MC_A' ? '#06b6d4' :
          (ind.type === 'MC_SR' ? '#facc15' :
          (ind.type === 'MC_DBSI' ? '#10b981' :
          (ind.type === 'MM_SESSION_LOCK' ? '#38bdf8' :
          (ind.type === 'BTC_MACD_TRAIL' ? '#22d3ee' :
          (ind.type === 'BTC_OBV_TREND' ? '#10b981' :
          (ind.type === 'BTC_SMA50_CROSS' ? '#ec4899' : '#3b82f6'))))))))))))
        );
        let label = '';
        let valText = '';

        if (ind.type === 'MTF_EMA') {
          const higherTF = params.higherTF || '1h';
          const period = params.period || params.length || 50;
          const htfCandles = this._getMtfCandles(this.options.symbol, higherTF);
          const isLdg = !htfCandles || htfCandles.length === 0;
          label = `MTF EMA(${period}, ${higherTF})${isLdg ? ' (loading…)' : ''}`;
        } else if (ind.type === 'HALVING_PROFIT') {
          label = 'Bitcoin Halving Profit Cycle';
        } else if (ind.type === 'LIQUIDITY_MAP') {
          const modeLbl = (params.displayMode || 'smart') === 'heatmap' ? 'Heatmap' : 'Smart Zones';
          label = `🧲 Liquidity Map (${modeLbl})`;
        } else if (ind.type === 'EMA21_DIV') {
          label = `🎯 EMA ${params.emaLength || 21} Stretch & Div`;
        } else if (ind.type === 'SMC_PRO') {
          label = `🏛️ SMC Pro (OB/FVG/BOS)`;
        } else if (ind.type === 'ANCHORED_VWAP') {
          label = `⚓ Auto-Anchored VWAP (${params.lookback || 120})`;
        } else if (ind.type === 'MTF_RADAR') {
          label = `📡 MTF Confluence Radar`;
        } else if (ind.type === 'MC_A') {
          label = `🔮 Market Cipher A`;
        } else if (ind.type === 'MC_SR') {
          label = `📏 Market Cipher SR`;
        } else if (ind.type === 'MC_DBSI') {
          label = `⚡ Market Cipher DBSI`;
        } else if (ind.type === 'MM_SESSION_LOCK') {
          label = `🔒 MM Playbook #11 (${params.lockMinutes || 60}m)`;
        } else if (ind.type === 'BTC_MACD_TRAIL') {
          label = `🏆 BTC #1 MACD(${params.fast || 10},${params.slow || 26},${params.signal || 9}) + ${params.trailPct !== undefined ? params.trailPct : 20}% Trail`;
        } else if (ind.type === 'BTC_OBV_TREND') {
          label = `🥈 BTC #2 OBV (EMA ${params.emaLength || 18})`;
        } else if (ind.type === 'BTC_SMA50_CROSS') {
          label = `🥉 BTC #3 SMA ${params.length || 50} Swing`;
        } else if (ind.type === 'BUFFETT_VALUE') {
          const mLbl = String(params.model || 'adaptive').toUpperCase();
          label = `🎩 Intelligent Investor (${mLbl})`;
        } else if (ind.type === 'APEX_CYCLE') {
          const indKey = this._getIndParamKey(ind);
          const apexSeries = cache.overlays.get(indKey);
          const tfTag = apexSeries?.tfLabel || apexSeries?.mode || '';
          label = tfTag ? `Apex Cycle (${tfTag})` : 'Apex Cycle';
        } else if (ind.type === 'EMA_CROSS') {
          const f = params.fast || 21;
          const s = params.slow || 55;
          label = ind.name || `EMA ${f}/${s} სიგნალი`;
        } else {
          const indName = String(ind.name || ind.title || ind.type || ind.id || 'Indicator').toUpperCase();
          const paramLen = params.length || params.period || params.fast || ind.length || ind.period || ind.fast || '';
          label = paramLen ? `${indName} (${paramLen})` : indName;
        }

        if (!isSubpane && !isHidden && !this.indValuesHidden && candles.length > 0) {
          const indKey = this._getIndParamKey(ind);
          let series = cache.overlays.get(indKey);
          if (!series && ind.type === 'MTF_EMA') {
            for (const [k, v] of cache.overlays.entries()) {
              if (k.startsWith(indKey)) { series = v; break; }
            }
          }
          if (!series && ind.type === 'EMA_CROSS' && cache.closes) {
            const fast = IndicatorsEngine.ema(cache.closes, params.fast || 21);
            const slow = IndicatorsEngine.ema(cache.closes, params.slow || 55);
            series = { fast, slow };
            cache.overlays.set(indKey, series);
          }
          if (!series && ind.type === 'APEX_CYCLE') {
            series = IndicatorsEngine.calculateApexCycle(candles, params);
            cache.overlays.set(indKey, series);
          }
          if (!series && ind.type === 'LIQUIDITY_MAP') {
            series = this._ensureLiquidityMap(ind, candles);
          }
          if (!series && ind.type === 'EMA21_DIV') {
            series = IndicatorsEngine.calculateEmaStretchDivergence(candles, params);
            cache.overlays.set(indKey, series);
          }
          if (!series && ind.type === 'SMC_PRO') {
            series = IndicatorsEngine.calculateSmartMoneyConcepts(candles, params);
            cache.overlays.set(indKey, series);
          }
          if (!series && ind.type === 'ANCHORED_VWAP') {
            series = IndicatorsEngine.calculateAnchoredVwap(candles, params);
            cache.overlays.set(indKey, series);
          }
          if (!series && ind.type === 'MC_A') {
            series = IndicatorsEngine.calculateMarketCipherA(candles, params);
            cache.overlays.set(indKey, series);
          }
          if (!series && ind.type === 'MC_SR') {
            series = IndicatorsEngine.calculateMarketCipherSR(candles, params);
            cache.overlays.set(indKey, series);
          }
          if (!series && ind.type === 'MC_DBSI') {
            series = IndicatorsEngine.calculateMarketCipherDBSI(candles, params);
            cache.overlays.set(indKey, series);
          }
          if (!series && ind.type === 'MM_SESSION_LOCK') {
            series = IndicatorsEngine.calculateMMSessionLock(candles, params);
            cache.overlays.set(indKey, series);
          }
          if (!series && (ind.type === 'BTC_MACD_TRAIL' || ind.type === 'BTC_OBV_TREND' || ind.type === 'BTC_SMA50_CROSS')) {
            series = this._ensureBtcStrategyOverlay(ind, candles, cache, indKey);
          }
          if (!series && ind.type === 'BUFFETT_VALUE') {
            series = this._ensureBuffettValueOverlay(ind, candles, cache, indKey);
          }
          if (!series && ind.type === 'SAR') {
            series = IndicatorsEngine.parabolicSar(candles, params.step || 0.02, params.maxStep || 0.20);
            cache.overlays.set(indKey, series);
          }
          if (!series && ind.type === 'MTF_RADAR') {
            const mtfMap = {};
            const reqTfs = (Array.isArray(params.timeframes) && params.timeframes.length > 0)
              ? params.timeframes
              : ['15m', '1h', '4h', '1D', '1W'];
            let mtfSig = `${this.options.interval || ''}`;
            for (const tf of reqTfs) {
              const c = this._getMtfCandles(this.options.symbol, tf);
              if (c && c.length > 0) {
                mtfMap[tf] = c;
                mtfSig += `_${tf}:${c.length}:${c[c.length - 1].close}`;
              }
            }
            const radarKey = `${indKey}_${mtfSig}`;
            series = cache.overlays.get(radarKey);
            if (!series) {
              const radParams = Object.assign({}, params, { currentInterval: this.options.interval });
              series = IndicatorsEngine.calculateMtfConfluenceRadar(candles, radParams, mtfMap);
              cache.overlays.set(radarKey, series);
            }
          }
          let v = null;
          if (ind.type === 'EMA21_DIV' && series && series.success) {
            const eV = series.ema ? series.ema[hoverIdx] : null;
            const cPct = series.closeStretchPct ? series.closeStretchPct[hoverIdx] : null;
            const tV = series.tension ? series.tension[hoverIdx] : 0;
            const eStr = eV !== null ? this.formatPrice(eV) : '-';
            const pStr = cPct !== null ? `${cPct >= 0 ? '+' : ''}${cPct.toFixed(2)}%` : '';
            valText = `: EMA ${eStr}${pStr ? ` (${pStr} • დაჭიმვა ${Math.abs(tV)}%)` : ''}`;
          } else if (ind.type === 'MC_A' && series && series.success && series.summary) {
            valText = `: ${series.summary.biasKa} • ${series.summary.lastSignalText}`;
          } else if (ind.type === 'MC_SR' && series && series.success) {
            const vw = series.sessionVwap ? series.sessionVwap[hoverIdx] : null;
            const sp = series.supportLine ? series.supportLine[hoverIdx] : null;
            const rs = series.resistanceLine ? series.resistanceLine[hoverIdx] : null;
            valText = `: VWAP ${vw !== null ? this.formatPrice(vw) : '-'}${sp !== null ? ` | S ${this.formatPrice(sp)}` : ''}${rs !== null ? ` | R ${this.formatPrice(rs)}` : ''}`;
          } else if (ind.type === 'MC_DBSI' && series && series.success) {
            const b = series.bullScore[hoverIdx];
            const s = series.bearScore[hoverIdx];
            const dom = series.dominantSide[hoverIdx];
            valText = `: Bull ${b} vs Bear ${s} (${dom})`;
          } else if (ind.type === 'MM_SESSION_LOCK' && series && series.success && series.stats) {
            const st = series.stats;
            valText = `: Days ${st.validDays} | WinExt ${st.extremesInWindowsPct}% | Lock WR ${st.locked.winRatePct}% vs Rand ${st.random.winRatePct}%`;
          } else if (ind.type === 'SMC_PRO' && series && series.success && series.summary) {
            const sm = series.summary;
            valText = `: OB ${sm.bullObsCount}↑/${sm.bearObsCount}↓ • FVG ${sm.bullFvgsCount}↑/${sm.bearFvgsCount}↓`;
          } else if (ind.type === 'ANCHORED_VWAP' && series && series.success && series.summary) {
            const sm = series.summary;
            const hiS = sm.hiVwapNow !== null ? this.formatPrice(sm.hiVwapNow) : '-';
            const loS = sm.loVwapNow !== null ? this.formatPrice(sm.loVwapNow) : '-';
            valText = `: High ${hiS} | Low ${loS}`;
          } else if (ind.type === 'MTF_RADAR' && series && series.success && series.summary) {
            valText = `: ${series.summary.biasKa || ''}`;
          } else if (ind.type === 'LIQUIDITY_MAP' && series && series.success && series.summary) {
            const sm = series.summary;
            const upStr = sm.nearestAbove ? `⬆️ ${this.formatPrice(sm.nearestAbove.price)}` : '';
            const dnStr = sm.nearestBelow ? `⬇️ ${this.formatPrice(sm.nearestBelow.price)}` : '';
            const voidStr = sm.voidBelow ? ' • 🕳️ Void↓' : (sm.voidAbove ? ' • 🕳️ Void↑' : '');
            const joined = [upStr, dnStr].filter(Boolean).join(' / ');
            valText = joined ? `: ${joined}${voidStr}` : '';
          } else if (ind.type === 'APEX_CYCLE' && series && series.success) {
            const pos = series.position ? series.position[hoverIdx] : 0;
            const tr = series.trailStop ? series.trailStop[hoverIdx] : null;
            const euph = series.euphoriaActive && series.euphoriaActive[hoverIdx] ? ' 🔥' : '';
            const st = series.stats;
            const totStr = st ? ` | PnL ${st.cumulativePct >= 0 ? '+' : ''}${st.cumulativePct.toFixed(2)}% (WR ${st.winRate}%)` : '';
            const ep = series.exitPnlByBar ? series.exitPnlByBar[hoverIdx] : null;
            const exitStr = ep ? ` • Exit ${ep.netPct >= 0 ? '+' : ''}${ep.netPct.toFixed(2)}%` : '';
            if (pos === 1 && tr !== null) valText = `: LONG${euph} Trail ${this.formatPrice(tr)}${exitStr}${totStr}`;
            else if (pos === -1 && tr !== null) valText = `: SHORT${euph} Trail ${this.formatPrice(tr)}${exitStr}${totStr}`;
            else valText = `: FLAT${exitStr}${totStr}`;
          } else if ((ind.type === 'BTC_MACD_TRAIL' || ind.type === 'BTC_OBV_TREND' || ind.type === 'BTC_SMA50_CROSS') && series && series.success) {
            const pos = series.position ? series.position[hoverIdx] : 0;
            const tr = series.trailStop ? series.trailStop[hoverIdx] : null;
            const ml = series.maLine ? series.maLine[hoverIdx] : null;
            const st = series.stats;
            const totStr = st ? ` | PnL ${st.cumulativePct >= 0 ? '+' : ''}${st.cumulativePct.toFixed(1)}% (WR ${st.winRate}%)` : '';
            const maStr = ml !== null && ml !== undefined ? ` SMA ${this.formatPrice(ml)}` : '';
            const trStr = tr !== null && tr !== undefined ? ` Trail ${this.formatPrice(tr)}` : '';
            const posLbl = pos === 1 ? 'LONG' : (pos === -1 ? 'SHORT' : 'CASH');
            valText = `: ${posLbl}${maStr}${trStr}${totStr}`;
          } else if (ind.type === 'BUFFETT_VALUE' && series) {
            if (series.hasData) {
              const iv = series.intrinsicValue ? series.intrinsicValue[hoverIdx] : null;
              const mos = series.mosLine ? series.mosLine[hoverIdx] : null;
              const disc = series.discountPct ? series.discountPct[hoverIdx] : null;
              const ivStr = iv !== null && iv !== undefined ? this.formatPrice(iv) : '--';
              const mosStr = mos !== null && mos !== undefined ? this.formatPrice(mos) : '--';
              const dStr = (disc !== null && disc !== undefined) ? ` (${disc >= 0 ? '+' : ''}${disc.toFixed(1)}% MOS)` : '';
              valText = `: Fair ${ivStr} | MOS ${mosStr}${dStr}`;
            } else {
              valText = series.isEquity === false ? ': Stock only' : ': Loading…';
            }
          } else if (Array.isArray(series)) {
            const item = series[hoverIdx];
            if (item && typeof item === 'object' && item.sar !== undefined) {
              v = item.sar;
            } else {
              v = item;
            }
          } else if (series && typeof series === 'object') {
            if (Array.isArray(series.supertrend)) v = series.supertrend[hoverIdx];
            else if (Array.isArray(series.middle)) v = series.middle[hoverIdx];
            else if (Array.isArray(series.sar)) v = series.sar[hoverIdx];
            else if (Array.isArray(series.fast) && Array.isArray(series.slow)) {
              const fVal = series.fast[hoverIdx];
              const sVal = series.slow[hoverIdx];
              if (fVal !== null && sVal !== null && !isNaN(fVal) && !isNaN(sVal)) {
                v = fVal - sVal;
              }
            }
          }
          if (!valText && v !== null && v !== undefined && !isNaN(v)) {
            valText = `: ${this.formatPrice(v)}`;
          }
        }

        const indId = String(ind.id || ind.name || ind.type);
        indItems.push({ indId, isHidden, isSubpane, color, label, valText });
      }
    }

    const structKey = [
      this.options.symbol,
      this.options.interval,
      isMobile ? 'M' : 'D',
      this.ohlcHidden ? 'OH' : 'OS',
      this.crosshair.active ? 'CA' : 'CN',
      this.legendCollapsed ? 'LC' : 'LE',
      this.mainPaneMaximized ? 'MM' : 'NM',
      hasSubpanes ? 'HS' : 'NS',
      anyVisible ? 'AV' : 'AH',
      this.indValuesHidden ? 'VH' : 'VS',
      legendInds.length,
      ...indItems.map(it => `${it.indId}:${it.isHidden ? 1 : 0}:${it.isSubpane ? 1 : 0}:${it.color}:${it.label}`)
    ].join('|');

    if (structKey === this._lastLegendStructKey && this.legendEl.firstElementChild) {
      if (!this.ohlcHidden) {
        const oEl = this.legendEl.querySelector('[data-ohlc-val="o"]');
        const hEl = this.legendEl.querySelector('[data-ohlc-val="h"]');
        const lEl = this.legendEl.querySelector('[data-ohlc-val="l"]');
        const cEl = this.legendEl.querySelector('[data-ohlc-val="c"]');
        const dEl = this.legendEl.querySelector('[data-ohlc-val="diff"]');
        if (oEl && oEl.textContent !== oStr) oEl.textContent = oStr;
        if (hEl && hEl.textContent !== hStr) hEl.textContent = hStr;
        if (lEl && lEl.textContent !== lStr) lEl.textContent = lStr;
        if (cEl) {
          if (cEl.textContent !== cStr) cEl.textContent = cStr;
          cEl.className = colorCls;
        }
        if (dEl) {
          if (dEl.textContent !== diffStr) dEl.textContent = diffStr;
          dEl.className = `legend-diff ${colorCls}`;
        }
      }
      if (indItems.length > 0) {
        const valEls = this.legendEl.querySelectorAll('.legend-ind-val');
        for (let idx = 0; idx < indItems.length && idx < valEls.length; idx++) {
          const nextV = indItems[idx].valText || '';
          if (valEls[idx].textContent !== nextV) {
            valEls[idx].textContent = nextV;
          }
        }
      }
      if (!this._legendBounds && this.legendEl) {
        this._scheduleMeasureLegendBounds(true);
      }
      return;
    }

    let html = `
      <div class="legend-main-row">
        <span class="legend-symbol" role="button" tabindex="0" title="Search & Switch Symbol (Alt+S)">${this._escapeHtml(this.options.symbol)}</span>
        <span class="legend-tf">${this._escapeHtml(this.options.interval)}</span>
        ${ohlcToggleBtn}
        ${ohlcHtml}
        ${collapseBtnHtml}
      </div>
    `;

    if (indItems.length > 0) {
      html += `<div class="legend-indicators-list">`;
      for (const it of indItems) {
        const paneBadge = it.isSubpane ? `<span class="legend-pane-tag">PANE</span>` : '';
        const rowTitle = it.isHidden ? 'დააკლიკეთ ინდიკატორის გამოსაჩენად (Unhide)' : 'დააკლიკეთ პარამეტრებისთვის';
        html += `
          <div class="legend-ind-row ${it.isHidden ? 'ind-hidden' : ''}" data-id="${this._escapeHtml(it.indId)}" title="${rowTitle}">
            ${paneBadge}
            <span class="legend-ind-dot" style="background:${this._escapeHtml(it.color)}"></span>
            <span class="legend-ind-name">${this._escapeHtml(it.label)}<b class="legend-ind-val" style="color:${this._escapeHtml(it.color)}">${this._escapeHtml(it.valText)}</b></span>
            <span class="legend-ind-actions">
              <button class="btn-ind-eye" title="${it.isHidden ? 'გამოჩენა (Unhide)' : 'დამალვა (Hide)'}" data-action="toggle-visibility">${it.isHidden ? ChartPane.ICONS.eyeOff : ChartPane.ICONS.eyeOn}</button>
              <button class="btn-ind-info-chart" title="როგორ მუშაობს?" data-action="info">${ChartPane.ICONS.info}</button>
              <button class="btn-ind-gear" title="პარამეტრები" data-action="settings">${ChartPane.ICONS.gear}</button>
              <button class="btn-ind-remove" title="წაშლა" data-action="remove">${ChartPane.ICONS.remove}</button>
            </span>
          </div>
        `;
      }
      html += `</div>`;
    }

    this.legendEl.innerHTML = html;
    this._lastLegendStructKey = structKey;
    this._scheduleMeasureLegendBounds(true);
  }

  _scheduleMeasureLegendBounds(reRenderIfChanged = false) {
    if (this._legendBoundsRaf || this._destroyed) return;
    if (typeof requestAnimationFrame === 'function') {
      this._legendBoundsRaf = requestAnimationFrame(() => {
        this._legendBoundsRaf = null;
        this._measureLegendBounds(reRenderIfChanged);
      });
    } else {
      this._measureLegendBounds(reRenderIfChanged);
    }
  }

  _measureLegendBounds(reRenderIfChanged = false) {
    if (!this.legendEl || this._destroyed) return;
    const prev = this._legendBounds;
    const right = (this.legendEl.offsetLeft || 0) + (this.legendEl.offsetWidth || 0);
    const bottom = (this.legendEl.offsetTop || 0) + (this.legendEl.offsetHeight || 0);
    this._legendBounds = {
      left: this.legendEl.offsetLeft || 0,
      top: this.legendEl.offsetTop || 0,
      right,
      bottom
    };
    if (reRenderIfChanged && (!prev || Math.abs(prev.bottom - bottom) > 2 || Math.abs(prev.right - right) > 2)) {
      this.scheduleRender();
    }
  }

  _getSeparatorAt(x, y) {
    const chartArea = this.getChartArea();
    if (x < 0 || x > chartArea.w + chartArea.priceScaleW) return null;
    if (!this._lastSubpaneLayouts || this._lastSubpaneLayouts.length === 0) return null;
    if (this.maximizedSubpaneId || this.mainPaneMaximized) return null;

    const tolerance = 7;
    // Separator 0: Main Chart to Subpane 0
    if (Math.abs(y - this._lastMainAreaH) <= tolerance) {
      return { index: 0, y: this._lastMainAreaH };
    }

    // Separators between subpanes
    for (let s = 1; s < this._lastSubpaneLayouts.length; s++) {
      const sepY = this._lastSubpaneLayouts[s].topY;
      if (Math.abs(y - sepY) <= tolerance) {
        return { index: s, y: sepY };
      }
    }
    return null;
  }

  _initSubpaneHeaderEvents() {
    this.subpaneHeadersContainer.addEventListener('touchstart', () => {
      this._isTouchingSubpane = true;
    }, { passive: true });
    this.subpaneHeadersContainer.addEventListener('touchend', () => {
      this._isTouchingSubpane = false;
    }, { passive: true });
    this.subpaneHeadersContainer.addEventListener('touchcancel', () => {
      this._isTouchingSubpane = false;
    }, { passive: true });
    this.subpaneHeadersContainer.addEventListener('pointerdown', (e) => {
      this._isTouchingSubpane = true;
      e.stopPropagation();
    });
    this.subpaneHeadersContainer.addEventListener('pointerup', () => {
      this._isTouchingSubpane = false;
    }, { passive: true });
    this.subpaneHeadersContainer.addEventListener('pointercancel', () => {
      this._isTouchingSubpane = false;
    }, { passive: true });
    this.subpaneHeadersContainer.addEventListener('mousedown', (e) => e.stopPropagation());
    this.subpaneHeadersContainer.addEventListener('mousemove', (e) => e.stopPropagation());
    this.subpaneHeadersContainer.addEventListener('pointermove', (e) => e.stopPropagation());
    this.subpaneHeadersContainer.addEventListener('click', (e) => {
      this._isTouchingSubpane = false;
      const actionEl = e.target.closest('[data-sub-action]');
      if (!actionEl) return;
      e.stopPropagation();
      const action = actionEl.getAttribute('data-sub-action');
      const indId = actionEl.getAttribute('data-ind-id');
      const indIndex = this.indicators.findIndex(i => String(i.id || i.name || i.type) === indId);
      const ind = indIndex >= 0 ? this.indicators[indIndex] : null;

      if (action === 'toggle-collapse') {
        if (ind) {
          ind.labelCollapsed = !ind.labelCollapsed;
          this.render();
          if (this.onIndicatorsUpdated) this.onIndicatorsUpdated(this.indicators);
        }
        return;
      }

      if (action === 'move-up') {
        const subIndices = this.indicators
          .map((item, idx) => (!item.overlay && item.enabled ? idx : -1))
          .filter(idx => idx !== -1);
        const pos = subIndices.indexOf(indIndex);
        if (pos > 0) {
          const prevIdx = subIndices[pos - 1];
          const tmp = this.indicators[prevIdx];
          this.indicators[prevIdx] = this.indicators[indIndex];
          this.indicators[indIndex] = tmp;
          this.render();
          if (this.onIndicatorsUpdated) this.onIndicatorsUpdated(this.indicators);
        }
      } else if (action === 'move-down') {
        const subIndices = this.indicators
          .map((item, idx) => (!item.overlay && item.enabled ? idx : -1))
          .filter(idx => idx !== -1);
        const pos = subIndices.indexOf(indIndex);
        if (pos !== -1 && pos < subIndices.length - 1) {
          const nextIdx = subIndices[pos + 1];
          const tmp = this.indicators[nextIdx];
          this.indicators[nextIdx] = this.indicators[indIndex];
          this.indicators[indIndex] = tmp;
          this.render();
          if (this.onIndicatorsUpdated) this.onIndicatorsUpdated(this.indicators);
        }
      } else if (action === 'maximize') {
        this.mainPaneMaximized = false;
        this.maximizedSubpaneId = this.maximizedSubpaneId === indId ? null : indId;
        this.render();
      } else if (action === 'reset-scale') {
        if (ind) {
          ind.scaleY = 1.0;
          ind.offsetY = 0.0;
          ind.autoScale = true;
          this.render();
          if (this.onIndicatorsUpdated) this.onIndicatorsUpdated(this.indicators);
        }
      } else if (action === 'info') {
        if (ind && this.onIndicatorInfo) {
          this.onIndicatorInfo(ind, this);
        }
      } else if (action === 'settings') {
        if (ind && this.onIndicatorSettings) {
          this.onIndicatorSettings(ind, this);
        }
      } else if (action === 'toggle-visibility') {
        if (ind) {
          ind.hidden = !ind.hidden;
          this.render();
          if (this.onIndicatorsUpdated) this.onIndicatorsUpdated(this.indicators);
        }
      } else if (action === 'remove') {
        if (this.maximizedSubpaneId === indId) {
          this.maximizedSubpaneId = null;
        }
        this.indicators = this.indicators.filter(i => String(i.id || i.name || i.type) !== indId);
        this.render();
        if (this.onIndicatorsUpdated) this.onIndicatorsUpdated(this.indicators);
      }
    });
  }

  _updateSubpaneHeaders(candles) {
    if (!this.subpaneHeadersContainer || this._isTouchingSubpane) return;
    if (!this._lastSubpaneLayouts || this._lastSubpaneLayouts.length === 0) {
      if (this._lastSubpaneHeadersHtml !== '') {
        this.subpaneHeadersContainer.innerHTML = '';
        this._lastSubpaneHeadersHtml = '';
        this._lastSubStructKey = '';
      }
      return;
    }

    const isMobile = this.width < 600;
    const cache = this._ensureIndicatorCache(candles);
    const closes = cache.closes;

    const subItems = [];
    for (let s = 0; s < this._lastSubpaneLayouts.length; s++) {
      const layout = this._lastSubpaneLayouts[s];
      const ind = layout.ind;
      const indId = String(ind.id || ind.name || ind.type);
      const isMaximized = (this.maximizedSubpaneId === indId);
      const isHidden = !!ind.hidden;
      const isCustomScaled = (ind.scaleY && ind.scaleY !== 1.0) || (ind.offsetY && ind.offsetY !== 0.0) || (ind.autoScale === false);

      const color = ind.color || ind.params?.color || '#3b82f6';
      const indName = String(ind.name || ind.title || ind.type || ind.id || 'Indicator').toUpperCase();
      const paramLen = ind.params?.length || ind.params?.period || ind.params?.fast || ind.length || ind.period || ind.fast || '';
      const customNames = {
        ADAPT_EFV: `Adaptive EFV (${ind.params?.length || 21})`,
        FRACTAL_HARMONIC: `Fractal Harmonic (${ind.params?.rsiLength || 14}, ${ind.params?.fastLength || 5}/${ind.params?.slowLength || 20})`,
        BOILING_POINT: `Boiling Point (${ind.params?.minAccumulationDays || 240}d, BTC.D ${ind.params?.btcDominance || 55}%)`,
        BTC_CONFLUENCE: `BTC Confluence (7-Factor)`,
        BTC_CONFLUENCE_PI: `BTC Confluence + Pi Cycle 2`,
        BTC_LTH_INFLATION: `BTC LTH Market Inflation (${ind.params?.smoothDays || 365}d)${!this._btcLthOnchain ? ' (loading…)' : (!this._btcLthOnchain.ok ? ' (unavailable)' : (this._btcLthOnchain.stale ? ' · STALE CACHE' : ''))}`,
        STOCK_VALUATION: `📊 Valuation Multiples (${ind.params?.primaryMetric || 'PE'})${!this._stockFundamentals ? ' (loading…)' : (this._stockFundamentals.isEquity === false ? ' · Stock Only' : '')}`,
        BUFFETT_MOAT: `🏰 Buffett Moat & F-Score${!this._stockFundamentals ? ' (loading…)' : (this._stockFundamentals.isEquity === false ? ' · Stock Only' : '')}`,
        MACRO_BUFFETT: `🌍 Macro Buffett (MktCap/GDP)${!this._macroBuffettData ? ' (loading…)' : (this._macroBuffettData.stale ? ' · CACHED' : '')}`,
        GLOBAL_LIQUIDITY: `Global Liquidity Index (${ind.params?.smaLength || 14}) · SYNTHETIC PROXY`,
        GLOBAL_M2: `Global M2 (${ind.params?.smaLength || 10} SMA) · SYNTHETIC PROXY`,
        UVOV: `UV-OV (${ind.params?.length || 20})`,
        SENTIMENT_EXTREME: `Bloodbath & Tattoo (${ind.params?.length || 20}, ${ind.params?.bloodLevel || 15}/${ind.params?.tattooLevel || 85})`,
        CVD_ABSORPTION: `🐋 CVD & Whale Absorption (${ind.params?.emaLength || 20})`,
        VOL_SQUEEZE: `💥 Volatility Squeeze + OI (${ind.params?.length || 20})`,
        MC_B: `🌊 Market Cipher B (${ind.params?.wtChannelLen || 9}/${ind.params?.wtAvgLen || 12})`,
        FUNDING_RATE: `Futures Funding Rate (8h)${(typeof IndicatorsEngine.isCryptoLikeSymbol === 'function' && !IndicatorsEngine.isCryptoLikeSymbol(this.options.symbol)) ? ' · N/A (Crypto Perps Only)' : (this._futuresMetrics && this._futuresMetrics.source === 'SYNTHETIC_ESTIMATE' ? ' · ESTIMATED' : '')}`,
        OPEN_INTEREST: `Futures Open Interest (OI)${(typeof IndicatorsEngine.isCryptoLikeSymbol === 'function' && !IndicatorsEngine.isCryptoLikeSymbol(this.options.symbol)) ? ' · N/A (Crypto Perps Only)' : (this._futuresMetrics && this._futuresMetrics.source === 'SYNTHETIC_ESTIMATE' ? ' · ESTIMATED' : '')}`,
        LS_RATIO: `Futures Long/Short Ratio${(typeof IndicatorsEngine.isCryptoLikeSymbol === 'function' && !IndicatorsEngine.isCryptoLikeSymbol(this.options.symbol)) ? ' · N/A (Crypto Perps Only)' : (this._futuresMetrics && this._futuresMetrics.source === 'SYNTHETIC_ESTIMATE' ? ' · ESTIMATED' : '')}`,
        KDJ: `KDJ (${_readParam(ind.params, ['period', 'length', 'ilong'], 9)}, ${_readParam(ind.params, ['signal', 'smooth', 'isig'], 3)})`,
        CUSTOM: String(ind.name || 'Custom Script'),
        MTF_RSI: (() => {
          const higherTF = ind.params?.higherTF || '1h';
          const period = ind.params?.period || ind.params?.length || 14;
          const htfCandles = this._getMtfCandles(this.options.symbol, higherTF);
          const isLdg = !htfCandles || htfCandles.length === 0;
          return `MTF RSI(${period}, ${higherTF})${isLdg ? ' (loading…)' : ''}`;
        })()
      };
      let label = customNames[ind.type] || (paramLen ? `${indName} (${paramLen})` : indName);

      let valText = '';
      if (candles && candles.length > 0) {
        const hoverIdx = (this.crosshair && this.crosshair.active && this.crosshair.barIndex >= 0 && this.crosshair.barIndex < candles.length)
          ? this.crosshair.barIndex
          : candles.length - 1;
        const indKey = `${ind.id || ind.type}_${JSON.stringify(ind.params || {})}`;
        if (ind.type === 'RSI') {
          let rsiVals = cache.subpanes.get(indKey);
          if (!rsiVals) {
            rsiVals = IndicatorsEngine.rsi(closes, ind.params?.length || 14);
            cache.subpanes.set(indKey, rsiVals);
          }
          const v = rsiVals[hoverIdx];
          valText = v !== null && !isNaN(v) ? `: ${v.toFixed(1)}` : '';
        } else if (ind.type === 'MTF_RSI') {
          const higherTF = ind.params?.higherTF || '1h';
          const period = ind.params?.period || ind.params?.length || 14;
          const htfCandles = this._getMtfCandles(this.options.symbol, higherTF);
          if (htfCandles && htfCandles.length > 0) {
            const mtfKey = `${indKey}_${htfCandles.length}_${htfCandles[htfCandles.length - 1].close}`;
            let rsiVals = cache.subpanes.get(mtfKey);
            if (!rsiVals) {
              rsiVals = IndicatorsEngine.calculateMtfRsi(candles, htfCandles, period, higherTF);
              cache.subpanes.set(mtfKey, rsiVals);
            }
            const v = rsiVals ? rsiVals[hoverIdx] : null;
            valText = v !== null && !isNaN(v) ? `: ${v.toFixed(1)}` : '';
          }
        } else if (ind.type === 'MACD') {
          let res = cache.subpanes.get(indKey);
          if (!res) {
            res = IndicatorsEngine.macd(closes, ind.params?.fast || 12, ind.params?.slow || 26, ind.params?.signal || 9);
            cache.subpanes.set(indKey, res);
          }
          const m = res.macd[hoverIdx];
          const sig = res.signal[hoverIdx];
          const h = res.hist[hoverIdx];
          const sigStr = (sig !== null && sig !== undefined && !isNaN(sig)) ? (isMobile ? sig.toFixed(1) : sig.toFixed(2)) : '--';
          const hStr = (h !== null && h !== undefined && !isNaN(h)) ? h.toFixed(2) : '--';
          valText = (m !== null && !isNaN(m)) ? (isMobile ? `: ${m.toFixed(1)} / ${sigStr}` : `: ${m.toFixed(2)} / ${sigStr} / ${hStr}`) : '';
        } else if (ind.type === 'STOCH_RSI') {
          let srsi = cache.subpanes.get(indKey);
          if (!srsi) {
            srsi = IndicatorsEngine.stochRsi(closes, ind.params?.rsiPeriod || 14, ind.params?.stochPeriod || 14, ind.params?.kSmooth || 3, ind.params?.dSmooth || 3);
            cache.subpanes.set(indKey, srsi);
          }
          const k = srsi.k[hoverIdx];
          const d = srsi.d[hoverIdx];
          const dStr = (d !== null && d !== undefined && !isNaN(d)) ? (isMobile ? d.toFixed(0) : d.toFixed(1)) : '--';
          valText = (k !== null && !isNaN(k)) ? (isMobile ? `: K ${k.toFixed(0)} | D ${dStr}` : `: K ${k.toFixed(1)} | D ${dStr}`) : '';
        } else if (ind.type === 'ATR') {
          let atrVals = cache.subpanes.get(indKey);
          if (!atrVals) {
            atrVals = IndicatorsEngine.atr(candles, _readParam(ind.params, ["length", "period"], 14));
            cache.subpanes.set(indKey, atrVals);
          }
          const v = atrVals[hoverIdx];
          valText = v !== null && !isNaN(v) ? `: ${this.formatPrice(v)}` : '';
        } else if (ind.type === 'OBV') {
          let obvVals = cache.subpanes.get(indKey);
          if (!obvVals) {
            obvVals = IndicatorsEngine.obv(candles);
            cache.subpanes.set(indKey, obvVals);
          }
          const v = obvVals[hoverIdx];
          valText = v !== null && !isNaN(v) ? `: ${Math.round(v).toLocaleString()}` : '';
        } else if (ind.type === 'STOCH') {
          let stoch = cache.subpanes.get(indKey);
          if (!stoch) {
            stoch = IndicatorsEngine.stochastic(candles, _readParam(ind.params, ["period", "kPeriod"], 14), _readParam(ind.params, ["smoothK", "smooth"], 3), _readParam(ind.params, ["smoothD", "dPeriod"], 3));
            cache.subpanes.set(indKey, stoch);
          }
          const k = stoch.k[hoverIdx];
          const d = stoch.d[hoverIdx];
          valText = (k !== null && Number.isFinite(k)) ? `: %K ${k.toFixed(1)} | %D ${(d !== null && Number.isFinite(d)) ? d.toFixed(1) : '--'}` : '';
        } else if (ind.type === 'KDJ') {
          let kdjRes = cache.subpanes.get(indKey);
          if (!kdjRes) {
            kdjRes = IndicatorsEngine.kdj(
              candles,
              _readParam(ind.params, ['period', 'length', 'ilong'], 9),
              _readParam(ind.params, ['signal', 'smooth', 'isig'], 3)
            );
            cache.subpanes.set(indKey, kdjRes);
          }
          const k = kdjRes.k[hoverIdx];
          const d = kdjRes.d[hoverIdx];
          const j = kdjRes.j[hoverIdx];
          if (k !== null && !isNaN(k)) {
            const dStr = (d !== null && !isNaN(d)) ? d.toFixed(1) : '--';
            const jStr = (j !== null && !isNaN(j)) ? j.toFixed(1) : '--';
            const bias = (j !== null && d !== null) ? (j > d ? ' 🟢' : ' 🔴') : '';
            valText = isMobile
              ? `: K ${k.toFixed(0)} D ${d !== null ? d.toFixed(0) : '-'} J ${j !== null ? j.toFixed(0) : '-'}${bias}`
              : `: K ${k.toFixed(1)} | D ${dStr} | J ${jStr}${bias}`;
          }
        } else if (ind.type === 'CCI') {
          let cciVals = cache.subpanes.get(indKey);
          if (!cciVals) {
            cciVals = IndicatorsEngine.cci(candles, _readParam(ind.params, ["length", "period"], 20));
            cache.subpanes.set(indKey, cciVals);
          }
          const v = cciVals[hoverIdx];
          valText = v !== null && !isNaN(v) ? `: ${v.toFixed(1)}` : '';
        } else if (ind.type === 'WILLIAMS_R') {
          let wrVals = cache.subpanes.get(indKey);
          if (!wrVals) {
            wrVals = IndicatorsEngine.williamsR(candles, _readParam(ind.params, ["length", "period"], 14));
            cache.subpanes.set(indKey, wrVals);
          }
          const v = wrVals[hoverIdx];
          valText = v !== null && !isNaN(v) ? `: ${v.toFixed(1)}` : '';
        } else if (ind.type === 'ADX') {
          let res = cache.subpanes.get(indKey);
          if (!res) {
            res = IndicatorsEngine.adx(candles, _readParam(ind.params, ["length", "period"], 14));
            cache.subpanes.set(indKey, res);
          }
          const v = res.adx[hoverIdx];
          valText = v !== null && !isNaN(v) ? `: ${v.toFixed(1)}` : '';
        } else if (ind.type === 'MFI') {
          let mfiVals = cache.subpanes.get(indKey);
          if (!mfiVals) {
            mfiVals = IndicatorsEngine.mfi(candles, _readParam(ind.params, ["length", "period"], 14));
            cache.subpanes.set(indKey, mfiVals);
          }
          const v = mfiVals[hoverIdx];
          valText = v !== null && !isNaN(v) ? `: ${v.toFixed(1)}` : '';
        } else if (ind.type === 'AO') {
          let aoVals = cache.subpanes.get(indKey);
          if (!aoVals) {
            aoVals = IndicatorsEngine.awesomeOscillator(candles);
            cache.subpanes.set(indKey, aoVals);
          }
          const v = aoVals[hoverIdx];
          valText = v !== null && !isNaN(v) ? `: ${v.toFixed(2)}` : '';
        } else if (ind.type === 'CMF') {
          let cmfVals = cache.subpanes.get(indKey);
          if (!cmfVals) {
            cmfVals = IndicatorsEngine.cmf(candles, _readParam(ind.params, ["length", "period"], 20));
            cache.subpanes.set(indKey, cmfVals);
          }
          const v = cmfVals[hoverIdx];
          valText = v !== null && !isNaN(v) ? `: ${v.toFixed(2)}` : '';
        } else if (ind.type === 'FUNDING_RATE') {
          let res = cache.subpanes.get(indKey);
          if (!res) {
            const fundData = this._futuresMetrics?.funding || [];
            res = IndicatorsEngine.calculateFundingRate(candles, fundData, { symbol: this.options.symbol });
            cache.subpanes.set(indKey, res);
          }
          if (res.unavailable) {
            valText = ': N/A (Crypto Perps Only)';
          } else {
            const r = res.rates[hoverIdx];
            const pct = ((r !== null && Number.isFinite(r) ? r : 0.0001) * 100).toFixed(4);
            valText = `: ${(r ?? 0) >= 0 ? '+' : ''}${pct}%`;
          }
        } else if (ind.type === 'OPEN_INTEREST') {
          let res = cache.subpanes.get(indKey);
          if (!res) {
            const oiData = this._futuresMetrics?.openInterest || [];
            res = IndicatorsEngine.calculateOpenInterest(candles, oiData, { symbol: this.options.symbol });
            cache.subpanes.set(indKey, res);
          }
          if (res.unavailable) {
            valText = ': N/A (Crypto Perps Only)';
          } else {
            const v = res.values[hoverIdx] || 0;
            const usd = res.usdValues[hoverIdx] || 0;
            const usdStr = usd >= 1e9 ? `$${(usd / 1e9).toFixed(2)}B` : `$${(usd / 1e6).toFixed(1)}M`;
            valText = `: ${Math.round(v).toLocaleString()} (${usdStr})`;
          }
        } else if (ind.type === 'LS_RATIO') {
          let res = cache.subpanes.get(indKey);
          if (!res) {
            const lsData = this._futuresMetrics?.longShortRatio || [];
            res = IndicatorsEngine.calculateLongShortRatio(candles, lsData, { symbol: this.options.symbol });
            cache.subpanes.set(indKey, res);
          }
          if (res.unavailable) {
            valText = ': N/A (Crypto Perps Only)';
          } else {
            const r = res.ratios[hoverIdx] || 1.0;
            const lPct = ((res.longPcts[hoverIdx] || 0.5) * 100).toFixed(1);
            const sPct = ((res.shortPcts[hoverIdx] || 0.5) * 100).toFixed(1);
            valText = `: ${r.toFixed(2)} (L: ${lPct}% / S: ${sPct}%)`;
          }
        } else if (['CUSTOM', 'ADAPT_EFV', 'FRACTAL_HARMONIC', 'BOILING_POINT', 'BTC_CONFLUENCE', 'BTC_CONFLUENCE_PI', 'GLOBAL_LIQUIDITY', 'GLOBAL_M2', 'UVOV', 'SENTIMENT_EXTREME', 'CVD_ABSORPTION', 'VOL_SQUEEZE', 'MC_B', 'BTC_LTH_INFLATION', 'STOCK_VALUATION', 'BUFFETT_MOAT', 'MACRO_BUFFETT'].includes(ind.type)) {
          const res = this._ensureSubpaneScriptResult(ind, candles);
          if (res && res.plots && res.plots.length > 0) {
            const parts = [];
            for (const p of res.plots) {
              const v = p.series ? p.series[hoverIdx] : null;
              if (v !== null && !isNaN(v)) {
                const pTitle = p.name || p.title || 'Val';
                parts.push(`${pTitle}: ${Math.abs(v) >= 1000 ? Math.round(v).toLocaleString() : v.toFixed(1)}`);
              }
            }
            if (ind.type === 'SENTIMENT_EXTREME') {
              if (res.inBloodbath && res.inBloodbath[hoverIdx]) {
                parts.push('🩸 BLOODBATH');
              } else if (res.inTattoo && res.inTattoo[hoverIdx]) {
                parts.push('💀 TATTOO ZONE');
              }
            } else if (ind.type === 'CVD_ABSORPTION' && res.summary) {
              parts.push(res.summary.cvdTrend === 'BULL' ? '🟢 BULL FLOW' : '🔴 BEAR FLOW');
            } else if (ind.type === 'VOL_SQUEEZE') {
              const isSq = !!(res.squeezeOn && res.squeezeOn[hoverIdx]);
              parts.push(isSq ? '🟠 SQUEEZE ON' : '🟢 FIRED/OPEN');
              if (res.oiBuildup) parts.push(`OI +${res.oiChangePct}%`);
            } else if (ind.type === 'MC_B' && res.mfiWave) {
              const mfiV = res.mfiWave[hoverIdx];
              if (mfiV !== null && mfiV !== undefined && !isNaN(mfiV)) {
                parts.push(`MFI ${mfiV >= 0 ? '+' : ''}${mfiV.toFixed(1)}`);
              }
              if (res.goldDot && res.goldDot[hoverIdx]) {
                parts.push('🌟 GOLD BUY');
              } else if (res.greenDot && res.greenDot[hoverIdx]) {
                parts.push('🟢 GREEN DOT');
              } else if (res.redDot && res.redDot[hoverIdx]) {
                parts.push('🔴 RED DOT');
              }
            } else if (ind.type === 'BTC_LTH_INFLATION') {
              parts.length = 0;
              const mv = res.marketInflation ? res.marketInflation[hoverIdx] : null;
              const nv = res.nominalInflation ? res.nominalInflation[hoverIdx] : null;
              const av = res.lthAccumRate ? res.lthAccumRate[hoverIdx] : null;
              if (mv !== null && mv !== undefined && !isNaN(mv)) {
                parts.push(`LTH Mkt: ${mv >= 0 ? '+' : ''}${mv.toFixed(2)}%`);
              }
              if (nv !== null && nv !== undefined && !isNaN(nv)) {
                parts.push(`Nominal: ${nv.toFixed(2)}%`);
              }
              if (av !== null && av !== undefined && !isNaN(av) && ind.params?.showAccum) {
                parts.push(`LTH Accum: ${av >= 0 ? '+' : ''}${av.toFixed(2)}%`);
              }
              if (mv !== null && mv !== undefined && !isNaN(mv)) {
                if (mv < 0) parts.push('🟢 NET DEFLATION');
                else if (nv !== null && mv > nv) parts.push('🔴 LTH DISTRIB');
                else parts.push('🟠 ABSORPTION');
              } else if (!res.hasData) {
                parts.push(this._btcLthOnchain && !this._btcLthOnchain.ok ? '⚠️ No On-Chain Data' : '⏳ Fetching…');
              }
            } else if (ind.type === 'STOCK_VALUATION') {
              parts.length = 0;
              if (!res.hasData) {
                parts.push(res.isEquity === false ? 'Stock only' : '⏳ Fetching…');
              } else {
                const pe = res.peSeries?.[hoverIdx];
                const pb = res.pbSeries?.[hoverIdx];
                const pfcf = res.pfcfSeries?.[hoverIdx];
                const gp = res.grahamProdSeries?.[hoverIdx];
                const mn = res.meanSeries?.[hoverIdx];
                if (pe !== null && pe !== undefined) parts.push(`P/E ${pe.toFixed(1)}x`);
                if (pb !== null && pb !== undefined) parts.push(`P/B ${pb.toFixed(2)}x`);
                if (pfcf !== null && pfcf !== undefined) parts.push(`P/FCF ${pfcf.toFixed(1)}x`);
                if (gp !== null && gp !== undefined) parts.push(`PE×PB ${gp.toFixed(1)}`);
                if (mn !== null && mn !== undefined) parts.push(`Mean ${mn.toFixed(1)}`);
              }
            } else if (ind.type === 'BUFFETT_MOAT') {
              parts.length = 0;
              if (!res.hasData) {
                parts.push(res.isEquity === false ? 'Stock only' : '⏳ Fetching…');
              } else {
                const mt = res.moatScoreSeries?.[hoverIdx];
                const fs = res.piotroskiSeries?.[hoverIdx];
                const roe = res.roeSeries?.[hoverIdx];
                const fy = res.fcfYieldSeries?.[hoverIdx];
                const de = res.debtToEqSeries?.[hoverIdx];
                if (mt !== null && mt !== undefined) {
                  const tag = mt >= 70 ? 'WIDE MOAT' : (mt < 40 ? 'WEAK' : 'SOLID');
                  parts.push(`Moat ${Math.round(mt)}/100 (${tag})`);
                }
                if (fs !== null && fs !== undefined) parts.push(`F-Score ${Math.round(fs)}/9`);
                if (roe !== null && roe !== undefined) parts.push(`ROE ${roe.toFixed(1)}%`);
                if (fy !== null && fy !== undefined) parts.push(`FCF Yld ${fy.toFixed(1)}%`);
                if (de !== null && de !== undefined) parts.push(`D/E ${de.toFixed(2)}`);
              }
            } else if (ind.type === 'MACRO_BUFFETT') {
              parts.length = 0;
              if (!res.hasData) {
                parts.push('⏳ Fetching US MktCap/GDP…');
              } else {
                const rt = res.ratioSeries?.[hoverIdx];
                const tr = res.trendSeries?.[hoverIdx];
                const dt = res.detrendedSeries?.[hoverIdx];
                if (rt !== null && rt !== undefined) parts.push(`MktCap/GDP ${rt.toFixed(1)}%`);
                if (tr !== null && tr !== undefined) parts.push(`Trend ${tr.toFixed(1)}%`);
                if (dt !== null && dt !== undefined) parts.push(`Detrend ${dt >= 0 ? '+' : ''}${dt.toFixed(1)}%`);
                if (rt !== null && rt !== undefined) {
                  if (rt < 85) parts.push('🟢 UNDERVALUED');
                  else if (rt <= 115) parts.push('🔵 FAIR VALUE');
                  else if (rt <= 155) parts.push('🟡 MOD. OVERVALUED');
                  else parts.push('🔴 STRONGLY OVERVALUED');
                }
              }
            }
            if (res.shapes && res.shapes.length > 0) {
              for (const sh of res.shapes) {
                if (sh.conditions && sh.conditions[hoverIdx]) {
                  const sigText = sh.text || 'SIGNAL';
                  parts.push(`[${sigText}]`);
                }
              }
            }
            if (parts.length > 0) {
              valText = ': ' + (isMobile ? parts.slice(0, 2).join(' | ') : parts.join(' | '));
            }
          }
        }
      }

      const isCollapsed = !!ind.labelCollapsed;
      subItems.push({ s, topY: layout.topY, indId, isMaximized, isHidden, isCustomScaled, color, indName, label, valText, isCollapsed });
    }

    const subStructKey = [
      isMobile ? 'M' : 'D',
      subItems.length,
      ...subItems.map(it => `${it.indId}:${Math.round(it.topY)}:${it.isMaximized ? 1 : 0}:${it.isHidden ? 1 : 0}:${it.isCustomScaled ? 1 : 0}:${it.isCollapsed ? 1 : 0}:${it.color}:${it.label}`)
    ].join('|');

    if (subStructKey === this._lastSubStructKey && this.subpaneHeadersContainer.firstElementChild) {
      for (const it of subItems) {
        if (!it.isCollapsed) {
          const valEl = this.subpaneHeadersContainer.querySelector(`.subpane-val[data-sub-ind-id="${CSS.escape ? CSS.escape(it.indId) : it.indId}"]`);
          if (valEl && valEl.textContent !== it.valText) {
            valEl.textContent = it.valText;
          }
        }
      }
      return;
    }

    let html = '';
    for (const it of subItems) {
      const escId = this._escapeHtml(it.indId);
      html += `
        <div class="subpane-header ${it.isCollapsed ? 'is-collapsed' : ''}" style="top: ${it.topY + 3}px; left: 6px;">
          <button class="btn-sub-tool btn-sub-collapse" data-sub-action="toggle-collapse" data-ind-id="${escId}" title="${it.isCollapsed ? 'დასახელების ჩვენება (Expand)' : 'დასახელების დამალვა (Collapse)'}">
            ${it.isCollapsed ? '▸' : '▾'}
          </button>
          <div class="subpane-title-badge ${it.isCollapsed ? 'subpane-title-collapsed' : ''}" role="button" tabindex="0" data-sub-action="toggle-collapse" data-ind-id="${escId}" title="${it.isCollapsed ? 'დააკლიკეთ დასახელების გამოსაჩენად' : 'დააკლიკეთ დასახელების დასამალად'}">
            <span class="subpane-dot" style="background:${it.color}"></span>
            ${!it.isCollapsed ? `<span class="subpane-label">${this._escapeHtml(it.label)}<span class="subpane-val" data-sub-ind-id="${escId}">${this._escapeHtml(it.valText)}</span></span>` : `<span class="subpane-label-compact">${this._escapeHtml(it.indName)}</span>`}
          </div>
          <div class="subpane-tools">
            ${(!isMobile && it.s > 0) ? `<button class="btn-sub-tool" data-sub-action="move-up" data-ind-id="${escId}" title="Move Up">▲</button>` : ''}
            ${(!isMobile && it.s < this._lastSubpaneLayouts.length - 1) ? `<button class="btn-sub-tool" data-sub-action="move-down" data-ind-id="${escId}" title="Move Down">▼</button>` : ''}
            ${!isMobile ? `<button class="btn-sub-tool" data-sub-action="maximize" data-ind-id="${escId}" title="${it.isMaximized ? 'Restore Pane' : 'Maximize Pane'}">${it.isMaximized ? '❐' : '⛶'}</button>` : ''}
            ${it.isCustomScaled ? `<button class="btn-sub-tool sub-tool-active" data-sub-action="reset-scale" data-ind-id="${escId}" title="Reset Scale (Double-click to reset)">⟲</button>` : ''}
            <button class="btn-sub-tool" data-sub-action="info" data-ind-id="${escId}" title="როგორ მუშაობს?">${ChartPane.ICONS.info}</button>
            <button class="btn-sub-tool" data-sub-action="settings" data-ind-id="${escId}" title="Settings">${ChartPane.ICONS.gear}</button>
            ${!isMobile ? `<button class="btn-sub-tool" data-sub-action="toggle-visibility" data-ind-id="${escId}" title="${it.isHidden ? 'Show' : 'Hide'}">${it.isHidden ? ChartPane.ICONS.eyeOff : ChartPane.ICONS.eyeOn}</button>` : ''}
            <button class="btn-sub-tool danger" data-sub-action="remove" data-ind-id="${escId}" title="Close Pane">${ChartPane.ICONS.remove}</button>
          </div>
        </div>
      `;
    }
    this.subpaneHeadersContainer.innerHTML = html;
    this._lastSubpaneHeadersHtml = html;
    this._lastSubStructKey = subStructKey;
  }

  _initFloatingDrawingToolbar() {
    this.floatingToolbar = document.createElement('div');
    this.floatingToolbar.className = 'floating-drawing-bar hidden';
    this.floatingToolbar.innerHTML = `
      <div class="fdb-colors">
        <button class="fdb-btn fdb-color-btn" data-color="#3b82f6" style="background:#3b82f6"></button>
        <button class="fdb-btn fdb-color-btn" data-color="#10b981" style="background:#10b981"></button>
        <button class="fdb-btn fdb-color-btn" data-color="#ef4444" style="background:#ef4444"></button>
        <button class="fdb-btn fdb-color-btn" data-color="#f59e0b" style="background:#f59e0b"></button>
        <button class="fdb-btn fdb-color-btn" data-color="#8b5cf6" style="background:#8b5cf6"></button>
        <button class="fdb-btn fdb-color-btn" data-color="#f8fafc" style="background:#f8fafc"></button>
      </div>
      <div class="fdb-sep"></div>
      <button class="fdb-btn fdb-width-btn" title="Line Width">2px</button>
      <button class="fdb-btn fdb-dash-btn" title="Dashed / Solid">┈</button>
      <button class="fdb-btn fdb-extend-left-btn hidden" title="Extend Channel Left">⇤</button>
      <button class="fdb-btn fdb-extend-btn hidden" title="Extend Channel Right">⇥</button>
      <button class="fdb-btn fdb-lock-btn" title="Lock Drawing">🔓</button>
      <button class="fdb-btn fdb-clone-btn" title="Clone Drawing">📋</button>
      <button class="fdb-btn fdb-edit-btn hidden" title="Edit Text">✏️</button>
      <div class="fdb-sep"></div>
      <button class="fdb-btn fdb-delete-btn" title="Delete Drawing">🗑️</button>
    `;
    this.container.appendChild(this.floatingToolbar);

    this.floatingToolbar.addEventListener('mousedown', (e) => e.stopPropagation());
    this.floatingToolbar.addEventListener('pointerdown', (e) => e.stopPropagation());

    this.floatingToolbar.querySelectorAll('.fdb-color-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (!this.selectedDrawing) return;
        this.pushDrawingSnapshot();
        const color = btn.getAttribute('data-color');
        if (!this.selectedDrawing.style) this.selectedDrawing.style = {};
        this.selectedDrawing.style.color = color;
        if (this.onDrawingsUpdated) this.onDrawingsUpdated(this.drawings, { action: 'update', drawing: this.selectedDrawing });
        this.render();
      });
    });

    const widthBtn = this.floatingToolbar.querySelector('.fdb-width-btn');
    widthBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!this.selectedDrawing) return;
      this.pushDrawingSnapshot();
      if (!this.selectedDrawing.style) this.selectedDrawing.style = {};
      const current = Math.round(this.selectedDrawing.style.lineWidth || 1.8);
      const next = current === 1 ? 2 : current === 2 ? 3 : current === 3 ? 4 : 1;
      this.selectedDrawing.style.lineWidth = next;
      widthBtn.textContent = `${next}px`;
      if (this.onDrawingsUpdated) this.onDrawingsUpdated(this.drawings, { action: 'update', drawing: this.selectedDrawing });
      this.render();
    });

    const dashBtn = this.floatingToolbar.querySelector('.fdb-dash-btn');
    dashBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!this.selectedDrawing) return;
      this.pushDrawingSnapshot();
      if (!this.selectedDrawing.style) this.selectedDrawing.style = {};
      const isDashed = !(this.selectedDrawing.style.dashed || this.selectedDrawing.style.dash);
      this.selectedDrawing.style.dashed = isDashed;
      this.selectedDrawing.style.dash = isDashed;
      dashBtn.classList.toggle('active', isDashed);
      if (this.onDrawingsUpdated) this.onDrawingsUpdated(this.drawings, { action: 'update', drawing: this.selectedDrawing });
      this.render();
    });

    const extendLeftBtn = this.floatingToolbar.querySelector('.fdb-extend-left-btn');
    extendLeftBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!this.selectedDrawing) return;
      this.pushDrawingSnapshot();
      if (!this.selectedDrawing.style) this.selectedDrawing.style = {};
      const next = !(this.selectedDrawing.style.extendLeft || this.selectedDrawing.extendLeft);
      this.selectedDrawing.style.extendLeft = next;
      this.selectedDrawing.extendLeft = next;
      extendLeftBtn.classList.toggle('active', next);
      if (this.onDrawingsUpdated) this.onDrawingsUpdated(this.drawings, { action: 'update', drawing: this.selectedDrawing });
      this.render();
    });

    const extendBtn = this.floatingToolbar.querySelector('.fdb-extend-btn');
    extendBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!this.selectedDrawing) return;
      this.pushDrawingSnapshot();
      if (!this.selectedDrawing.style) this.selectedDrawing.style = {};
      const next = !(this.selectedDrawing.style.extendRight || this.selectedDrawing.extendRight);
      this.selectedDrawing.style.extendRight = next;
      this.selectedDrawing.extendRight = next;
      extendBtn.classList.toggle('active', next);
      if (this.onDrawingsUpdated) this.onDrawingsUpdated(this.drawings, { action: 'update', drawing: this.selectedDrawing });
      this.render();
    });

    const lockBtn = this.floatingToolbar.querySelector('.fdb-lock-btn');
    lockBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!this.selectedDrawing) return;
      this.pushDrawingSnapshot();
      this.selectedDrawing.locked = !this.selectedDrawing.locked;
      if (!this.selectedDrawing.style) this.selectedDrawing.style = {};
      this.selectedDrawing.style.locked = this.selectedDrawing.locked;
      lockBtn.textContent = this.selectedDrawing.locked ? '🔒' : '🔓';
      lockBtn.title = this.selectedDrawing.locked ? 'Unlock Drawing' : 'Lock Drawing';
      if (this.onDrawingsUpdated) this.onDrawingsUpdated(this.drawings, { action: 'update', drawing: this.selectedDrawing });
      this.render();
    });

    this.floatingToolbar.querySelector('.fdb-clone-btn').addEventListener('click', (e) => {
      e.stopPropagation();
      this.cloneSelectedDrawing();
    });

    const editBtn = this.floatingToolbar.querySelector('.fdb-edit-btn');
    editBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!this.selectedDrawing || this.selectedDrawing.toolType !== 'text') return;
      const applyText = (newText) => {
        if (newText !== null && String(newText).trim() !== '' && this.selectedDrawing) {
          this.pushDrawingSnapshot();
          this.selectedDrawing.text = newText;
          if (!this.selectedDrawing.style) this.selectedDrawing.style = {};
          this.selectedDrawing.style.text = newText;
          if (this.onDrawingsUpdated) this.onDrawingsUpdated(this.drawings, { action: 'update', drawing: this.selectedDrawing });
          this.render();
        }
      };
      if (typeof window !== 'undefined' && typeof window.ocsPrompt === 'function') {
        window.ocsPrompt('ტექსტის რედაქტირება', this.selectedDrawing.text || '').then(applyText);
      } else {
        applyText(prompt('Edit annotation text:', this.selectedDrawing.text || ''));
      }
    });

    this.floatingToolbar.querySelector('.fdb-delete-btn').addEventListener('click', (e) => {
      e.stopPropagation();
      this.deleteSelectedDrawing();
    });
  }

  _updateFloatingDrawingToolbar() {
    if (!this.floatingToolbar) return;
    if (!this.selectedDrawing) {
      this.floatingToolbar.classList.add('hidden');
      return;
    }

    const d = this.selectedDrawing;
    this.floatingToolbar.classList.remove('hidden');

    const lockBtn = this.floatingToolbar.querySelector('.fdb-lock-btn');
    if (lockBtn) {
      lockBtn.textContent = d.locked ? '🔒' : '🔓';
      lockBtn.title = d.locked ? 'Unlock Drawing' : 'Lock Drawing';
    }

    const widthBtn = this.floatingToolbar.querySelector('.fdb-width-btn');
    if (widthBtn) {
      const curW = Math.round(d.style?.lineWidth || 1.8);
      widthBtn.textContent = `${curW}px`;
    }

    const dashBtn = this.floatingToolbar.querySelector('.fdb-dash-btn');
    if (dashBtn) {
      const isDashed = !!(d.style?.dashed || d.style?.dash);
      dashBtn.classList.toggle('active', isDashed);
    }

    const extendBtn = this.floatingToolbar.querySelector('.fdb-extend-btn');
    if (extendBtn) {
      const tt = d.toolType || d.type;
      extendBtn.classList.toggle('hidden', tt !== 'channel');
      extendBtn.classList.toggle('active', !!(d.style?.extendRight || d.extendRight));
    }
    const extendLeftBtn = this.floatingToolbar.querySelector('.fdb-extend-left-btn');
    if (extendLeftBtn) {
      const tt = d.toolType || d.type;
      extendLeftBtn.classList.toggle('hidden', tt !== 'channel');
      extendLeftBtn.classList.toggle('active', !!(d.style?.extendLeft || d.extendLeft));
    }

    const editBtn = this.floatingToolbar.querySelector('.fdb-edit-btn');
    if (editBtn) {
      editBtn.classList.toggle('hidden', (d.toolType || d.type) !== 'text');
    }

    const chartArea = this.getChartArea();
    const visRange = this.getVisibleRange();
    const priceRange = this.getPriceRange(visRange);
    const mainH = this._getMainAreaH();
    let minX = Infinity, maxX = -Infinity, minY = Infinity;
    if (d.points && d.points.length > 0) {
      for (const p of d.points) {
        const x = this.barIndexToX(this.resolvePointBarIndex(p));
        const y = this.priceToY(p.price, priceRange, mainH);
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
      }
    } else {
      minX = chartArea.w / 2;
      maxX = chartArea.w / 2;
      minY = 50;
    }

    const centerX = (minX + maxX) / 2;
    const toolbarW = this._floatingToolbarW || 260;
    const halfW = toolbarW / 2;
    const targetX = Math.max(halfW + 8, Math.min(chartArea.w - halfW - 8, centerX));
    const targetY = Math.max(50, minY - 48);

    this.floatingToolbar.style.left = `${targetX}px`;
    this.floatingToolbar.style.top = `${targetY}px`;
    if (!this._floatingToolbarMeasured && typeof requestAnimationFrame === 'function') {
      this._floatingToolbarMeasured = true;
      requestAnimationFrame(() => {
        if (!this._destroyed && this.floatingToolbar && !this.floatingToolbar.classList.contains('hidden')) {
          const w = this.floatingToolbar.offsetWidth;
          if (w > 0 && w !== this._floatingToolbarW) {
            this._floatingToolbarW = w;
            this.scheduleRender();
          }
        }
      });
    }
  }

  _getSymbolHistory() {
    const symKey = String(this.options?.symbol || '__DEFAULT__').toUpperCase();
    if (!this._undoBySymbol) this._undoBySymbol = new Map();
    if (!this._redoBySymbol) this._redoBySymbol = new Map();
    if (!this._undoBySymbol.has(symKey)) this._undoBySymbol.set(symKey, []);
    if (!this._redoBySymbol.has(symKey)) this._redoBySymbol.set(symKey, []);
    return {
      undo: this._undoBySymbol.get(symKey),
      redo: this._redoBySymbol.get(symKey)
    };
  }

  pushDrawingSnapshot(snapshot = null) {
    const hist = this._getSymbolHistory();
    hist.undo.push(snapshot || structuredClone(this.drawings || []));
    if (hist.undo.length > 50) hist.undo.shift();
    hist.redo.length = 0;
  }

  undo() {
    const hist = this._getSymbolHistory();
    if (hist.undo.length === 0) return false;
    hist.redo.push(structuredClone(this.drawings || []));
    this.drawings = hist.undo.pop();
    this.selectedDrawing = null;
    if (this.onDrawingsUpdated) this.onDrawingsUpdated(this.drawings, { action: 'undo' });
    this.render();
    return true;
  }

  redo() {
    const hist = this._getSymbolHistory();
    if (hist.redo.length === 0) return false;
    hist.undo.push(structuredClone(this.drawings || []));
    this.drawings = hist.redo.pop();
    this.selectedDrawing = null;
    if (this.onDrawingsUpdated) this.onDrawingsUpdated(this.drawings, { action: 'redo' });
    this.render();
    return true;
  }

  cloneSelectedDrawing() {
    if (!this.selectedDrawing) return null;
    this.pushDrawingSnapshot();
    const orig = this.selectedDrawing;
    const clone = structuredClone(orig);
    clone.id = `drw_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`;
    clone.locked = false;
    if (clone.style) clone.style.locked = false;
    for (const p of clone.points || []) {
      const origBar = this.resolvePointBarIndex(p);
      p.barIndex = origBar + 3;
      p.time = this.barIndexToTime(p.barIndex);
      p.price = (p.price || 0) * 1.002;
    }
    this.drawings.push(clone);
    this.selectedDrawing = clone;
    if (this.onDrawingsUpdated) this.onDrawingsUpdated(this.drawings, { action: 'add', drawing: clone });
    this.render();
    return clone;
  }

  copySelectedDrawing() {
    if (!this.selectedDrawing) return false;
    const copy = structuredClone(this.selectedDrawing);
    copy.locked = false;
    if (copy.style) copy.style.locked = false;
    this._drawingClipboard = copy;
    if (typeof window !== 'undefined') window.__ocsDrawingClipboard = copy;
    return true;
  }

  pasteDrawing() {
    const clip = this._drawingClipboard || (typeof window !== 'undefined' ? window.__ocsDrawingClipboard : null);
    if (!clip || !Array.isArray(clip.points) || clip.points.length === 0) return null;
    this.pushDrawingSnapshot();
    const clone = structuredClone(clip);
    clone.id = `drw_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    clone.symbol = this.options.symbol;
    clone.locked = false;
    if (clone.style) clone.style.locked = false;
    const OFFSET_BARS = 5;
    const sec = this._getIntervalSeconds();
    for (const p of clone.points) {
      const oldTime = p.time || this.barIndexToTime(p.barIndex ?? 0);
      const newTime = oldTime + OFFSET_BARS * sec;
      p.time = newTime;
      const nb = this.timeToBarIndex(newTime);
      p.barIndex = nb >= 0 ? nb : ((p.barIndex ?? 0) + OFFSET_BARS);
    }
    this.drawings.push(clone);
    this.selectedDrawing = clone;
    if (this.onDrawingsUpdated) this.onDrawingsUpdated(this.drawings, { action: 'add', drawing: clone });
    this.render();
    return clone;
  }

  _stampZOrder() {
    this.drawings.forEach((d, i) => {
      if (!d.style) d.style = {};
      d.style.z = i;
    });
  }

  bringSelectedToFront() {
    if (!this.selectedDrawing) return false;
    const idx = this.drawings.indexOf(this.selectedDrawing);
    if (idx < 0 || idx === this.drawings.length - 1) return false;
    this.pushDrawingSnapshot();
    this.drawings.splice(idx, 1);
    this.drawings.push(this.selectedDrawing);
    this._stampZOrder();
    if (this.onDrawingsUpdated) this.onDrawingsUpdated(this.drawings);
    this.render();
    return true;
  }

  sendSelectedToBack() {
    if (!this.selectedDrawing) return false;
    const idx = this.drawings.indexOf(this.selectedDrawing);
    if (idx <= 0) return false;
    this.pushDrawingSnapshot();
    this.drawings.splice(idx, 1);
    this.drawings.unshift(this.selectedDrawing);
    this._stampZOrder();
    if (this.onDrawingsUpdated) this.onDrawingsUpdated(this.drawings);
    this.render();
    return true;
  }

  _initContextMenu() {
    this.contextMenu = document.createElement('div');
    this.contextMenu.className = 'chart-context-menu hidden';
    document.body.appendChild(this.contextMenu);

    this._onContextMenuBound = (e) => {
      e.preventDefault();
      const rect = this.canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      const chartArea = this.getChartArea();
      const visRange = this.getVisibleRange();
      const priceRange = this.getPriceRange(visRange);
      const mainH = this._getMainAreaH();
      const inMainPlot = x >= 0 && x <= chartArea.w && y >= 0 && y <= mainH;
      const price = this.yToPrice(y, priceRange, mainH);
      const hit = inMainPlot ? this._findDrawingAt(x, y) : null;

      let itemsHtml = ``;

      if (hit) {
        this.selectedDrawing = hit.drawing;
        this.render();
        const d = hit.drawing;
        itemsHtml += `
          <div class="cmenu-item" data-action="toggle-lock-drawing">${d.locked ? '🔓 Unlock Drawing' : '🔒 Lock Drawing'}</div>
          <div class="cmenu-item" data-action="clone-drawing">📋 Duplicate Drawing</div>
          <div class="cmenu-item" data-action="bring-to-front">⬆️ Bring to Front</div>
          <div class="cmenu-item" data-action="send-to-back">⬇️ Send to Back</div>
          <div class="cmenu-item danger" data-action="delete-drawing">🗑️ Remove Drawing</div>
          <div class="cmenu-sep"></div>
        `;
      }

      if (inMainPlot) {
        const formattedP = this.formatPrice(price);
        itemsHtml += `
          <div class="cmenu-item" data-action="add-alert" data-price="${price}">🔔 Add Alert at ${formattedP}</div>
          <div class="cmenu-item" data-action="trade-long" data-price="${price}">🟢 Buy / Long at ${formattedP}</div>
          <div class="cmenu-item" data-action="trade-short" data-price="${price}">🔴 Sell / Short at ${formattedP}</div>
          <div class="cmenu-sep"></div>
          <div class="cmenu-item" data-action="copy-price" data-price="${price}">📋 Copy Price (${formattedP})</div>
        `;
      }
      itemsHtml += `
        <div class="cmenu-item" data-action="reset-autoscale">⟲ Reset Auto-Scale</div>
        <div class="cmenu-item danger" data-action="clear-drawings">🧹 Clear All Drawings (${this._escapeHtml(this.options.symbol)})</div>
      `;

      this.contextMenu.innerHTML = itemsHtml;
      this.contextMenu.classList.remove('hidden');

      const menuW = 220;
      const menuH = 220;
      const posX = Math.min(window.innerWidth - menuW - 10, e.clientX);
      const posY = Math.min(window.innerHeight - menuH - 10, e.clientY);
      this.contextMenu.style.left = `${posX}px`;
      this.contextMenu.style.top = `${posY}px`;
    };
    this.canvas.addEventListener('contextmenu', this._onContextMenuBound);

    this.contextMenu.addEventListener('click', (e) => {
      const item = e.target.closest('.cmenu-item');
      if (!item) return;
      const action = item.getAttribute('data-action');
      const price = parseFloat(item.getAttribute('data-price') || '0');

      if (action === 'toggle-lock-drawing' && this.selectedDrawing) {
        this.pushDrawingSnapshot();
        this.selectedDrawing.locked = !this.selectedDrawing.locked;
        if (!this.selectedDrawing.style) this.selectedDrawing.style = {};
        this.selectedDrawing.style.locked = this.selectedDrawing.locked;
        if (this.onDrawingsUpdated) this.onDrawingsUpdated(this.drawings, { action: 'update', drawing: this.selectedDrawing });
        this.render();
      } else if (action === 'bring-to-front') {
        this.bringSelectedToFront();
      } else if (action === 'send-to-back') {
        this.sendSelectedToBack();
      } else if (action === 'clone-drawing') {
        this.cloneSelectedDrawing();
      } else if (action === 'delete-drawing') {
        this.deleteSelectedDrawing();
      } else if (action === 'add-alert') {
        if (this.onContextMenuAction) this.onContextMenuAction('add_alert', price);
      } else if (action === 'trade-long') {
        if (this.onContextMenuAction) this.onContextMenuAction('trade_long', price);
      } else if (action === 'trade-short') {
        if (this.onContextMenuAction) this.onContextMenuAction('trade_short', price);
      } else if (action === 'copy-price') {
        if (navigator.clipboard) navigator.clipboard.writeText(this.formatPrice(price));
      } else if (action === 'reset-autoscale') {
        this.autoScale = true;
        this.priceScaleY = 1.0;
        this.priceOffsetY = 0.0;
        this.priceLogOffsetY = 0.0;
        this.scrollOffset = 0;
        this.render();
      } else if (action === 'clear-drawings') {
        this.pushDrawingSnapshot();
        this.drawings = this.drawings.filter(d => d.symbol && d.symbol !== this.options.symbol);
        this.selectedDrawing = null;
        if (this.onDrawingsUpdated) this.onDrawingsUpdated(this.drawings, { action: 'clear', symbol: this.options.symbol });
        this.render();
      }

      this._hideContextMenu();
    });

    this._onWinClickBound = () => this._hideContextMenu();
    this._onWinScrollBound = () => this._hideContextMenu();
    this._onWinKeyDownBound = (e) => {
      if (e.key === 'Escape') {
        this._hideContextMenu();
        if (this.currentDrawing || this.waitingForSecondClick || this.waitingForThirdClick || this.isSelectingReplayCut || this.activeTool !== 'cursor') {
          this.currentDrawing = null;
          this.waitingForSecondClick = false;
          this.waitingForThirdClick = false;
          this._thirdClickDragArmedAt = null;
          this._thirdClickDragged = false;
          this.isSelectingReplayCut = false;
          this.activeTool = 'cursor';
          if (this.onToolReset) this.onToolReset();
          this.render();
        }
      }
      const activeTag = document.activeElement?.tagName;
      if (activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT') return;
      if (document.activeElement?.isContentEditable) return;

      if ((e.key === 'Delete' || e.key === 'Backspace') && this.selectedDrawing) {
        const wrapper = this.container?.closest('.chart-pane-wrapper');
        if (wrapper && !wrapper.classList.contains('active')) return;
        this.deleteSelectedDrawing();
      }
    };

    window.addEventListener('click', this._onWinClickBound);
    window.addEventListener('scroll', this._onWinScrollBound, { passive: true });
    window.addEventListener('keydown', this._onWinKeyDownBound);
  }

  _hideContextMenu() {
    if (this.contextMenu) {
      this.contextMenu.classList.add('hidden');
    }
  }

  // --- Interaction & Event Handling ---

  _attachEvents() {
    this._onMouseDownBound = this._onMouseDown.bind(this);
    this._onMouseMoveBound = this._onMouseMove.bind(this);
    this._onMouseUpBound = this._onMouseUp.bind(this);
    this._onWheelBound = this._onWheel.bind(this);
    this._onDoubleClickBound = this._onDoubleClick.bind(this);
    this._onTouchStartBound = this._onTouchStart.bind(this);
    this._onTouchMoveBound = this._onTouchMove.bind(this);
    this._onTouchEndBound = this._onTouchEnd.bind(this);
    this._onTouchCancelBound = this._onTouchCancel.bind(this);

    this.canvas.addEventListener('mousedown', this._onMouseDownBound);
    window.addEventListener('mousemove', this._onMouseMoveBound);
    window.addEventListener('mouseup', this._onMouseUpBound);
    this.canvas.addEventListener('wheel', this._onWheelBound, { passive: false });
    this.canvas.addEventListener('dblclick', this._onDoubleClickBound);

    // Canvas mouseleave cleanup
    this._onMouseLeaveBound = () => {
      if (this.crosshair && this.crosshair.active && !this.crosshair.synced) {
        this.crosshair.active = false;
        if (this.onCrosshairSync) this.onCrosshairSync(this, this.crosshair);
        this.render();
      }
    };
    this.canvas.addEventListener('mouseleave', this._onMouseLeaveBound);

    // Touch support for mobile & tablet
    this._isTouchingCanvas = false;
    this.canvas.addEventListener('touchstart', this._onTouchStartBound, { passive: false });
    window.addEventListener('touchmove', this._onTouchMoveBound, { passive: false });
    window.addEventListener('touchend', this._onTouchEndBound, { passive: false });
    window.addEventListener('touchcancel', this._onTouchCancelBound, { passive: true });

    this._onWinPointerReleaseBound = () => {
      this._isTouchingLegend = false;
      this._isTouchingSubpane = false;
    };
    window.addEventListener('pointerup', this._onWinPointerReleaseBound, { passive: true });
    window.addEventListener('pointercancel', this._onWinPointerReleaseBound, { passive: true });
    window.addEventListener('blur', this._onWinPointerReleaseBound, { passive: true });
  }

  destroy() {
    this._destroyed = true;
    if (this._countdownTimer) clearInterval(this._countdownTimer);
    if (this._resizeObserver) this._resizeObserver.disconnect();
    if (this._renderRaf) cancelAnimationFrame(this._renderRaf);
    if (this._glideRaf) cancelAnimationFrame(this._glideRaf);
    if (this._resizeRaf) cancelAnimationFrame(this._resizeRaf);
    if (this._legendBoundsRaf) cancelAnimationFrame(this._legendBoundsRaf);
    if (this._longPressTimer) clearTimeout(this._longPressTimer);
    if (this.canvas) {
      this.canvas.width = 0;
      this.canvas.height = 0;
    }
    if (this.contextMenu && this.contextMenu.parentNode) this.contextMenu.parentNode.removeChild(this.contextMenu);
    if (this.subpaneHeadersContainer && this.subpaneHeadersContainer.parentNode) {
      this.subpaneHeadersContainer.parentNode.removeChild(this.subpaneHeadersContainer);
    }
    if (this.floatingToolbar && this.floatingToolbar.parentNode) this.floatingToolbar.parentNode.removeChild(this.floatingToolbar);
    if (this.legendEl && this.legendEl.parentNode) this.legendEl.parentNode.removeChild(this.legendEl);
    if (this.scaleControls && this.scaleControls.parentNode) this.scaleControls.parentNode.removeChild(this.scaleControls);
    if (this.replayBanner && this.replayBanner.parentNode) this.replayBanner.parentNode.removeChild(this.replayBanner);
    if (this._onWinClickBound) window.removeEventListener('click', this._onWinClickBound);
    if (this._onWinScrollBound) window.removeEventListener('scroll', this._onWinScrollBound);
    if (this._onWinKeyDownBound) window.removeEventListener('keydown', this._onWinKeyDownBound);
    if (this._onWinPointerReleaseBound) {
      window.removeEventListener('pointerup', this._onWinPointerReleaseBound);
      window.removeEventListener('pointercancel', this._onWinPointerReleaseBound);
      window.removeEventListener('blur', this._onWinPointerReleaseBound);
    }
    if (this._onContextMenuBound) this.canvas.removeEventListener('contextmenu', this._onContextMenuBound);
    if (this._onMouseLeaveBound) this.canvas.removeEventListener('mouseleave', this._onMouseLeaveBound);
    if (this._onMouseDownBound) this.canvas.removeEventListener('mousedown', this._onMouseDownBound);
    if (this._onMouseMoveBound) window.removeEventListener('mousemove', this._onMouseMoveBound);
    if (this._onMouseUpBound) window.removeEventListener('mouseup', this._onMouseUpBound);
    if (this._onWheelBound) this.canvas.removeEventListener('wheel', this._onWheelBound);
    if (this._onDoubleClickBound) this.canvas.removeEventListener('dblclick', this._onDoubleClickBound);
    if (this._onTouchStartBound) this.canvas.removeEventListener('touchstart', this._onTouchStartBound);
    if (this._onTouchMoveBound) window.removeEventListener('touchmove', this._onTouchMoveBound);
    if (this._onTouchEndBound) window.removeEventListener('touchend', this._onTouchEndBound);
    if (this._onTouchCancelBound) window.removeEventListener('touchcancel', this._onTouchCancelBound);
  }

  _onMouseDown(e) {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const chartArea = this.getChartArea();
    const visRange = this.getVisibleRange();
    const priceRange = this.getPriceRange(visRange);

    // 0. Jump to bar for Replay Scissors Mode
    if (this.isSelectingReplayCut) {
      const barIdx = this.xToBarIndex(x);
      if (barIdx >= 0) {
        this.enterReplay();
        this.setReplayIndex(barIdx);
      }
      this.isSelectingReplayCut = false;
      this.render();
      return;
    }

    // 1. Check hit test for Trade TP/SL draggable handles
    if (this._tradeHandles && this._tradeHandles.length > 0) {
      for (const h of this._tradeHandles) {
        if (x >= h.x - 8 && x <= h.x + h.width + 8 && Math.abs(y - h.y) <= 12) {
          this.draggedTradeLevel = {
            trade: h.trade,
            type: h.type,
            startY: y
          };
          return;
        }
      }
    }

    // Check hit test for Subpane Separator Dragging
    const sep = this._getSeparatorAt(x, y);
    if (sep) {
      this.isDraggingSubpaneSep = true;
      this.draggedSepIdx = sep.index;
      if (sep.index === 0) {
        this.dragStart = {
          y,
          initialMainH: this._lastMainAreaH,
          initialSub0H: this._lastSubpaneLayouts[0]?.h || (this.subpaneH || 110),
          sub0Ind: this._lastSubpaneLayouts[0]?.ind
        };
      } else {
        const prevLayout = this._lastSubpaneLayouts[sep.index - 1];
        const currLayout = this._lastSubpaneLayouts[sep.index];
        this.dragStart = {
          y,
          initialPrevH: prevLayout?.h || (this.subpaneH || 110),
          initialCurrH: currLayout?.h || (this.subpaneH || 110),
          prevInd: prevLayout?.ind,
          currInd: currLayout?.ind
        };
      }
      return;
    }

    // 2. Click on Price Scale -> drag to zoom vertically
    if (x > chartArea.w) {
      const subLayout = (this._lastSubpaneLayouts || []).find(l => y >= l.topY && y <= l.botY);
      if (subLayout && subLayout.ind) {
        this.isDraggingSubpaneScaleY = true;
        this.draggedSubpaneIdx = this._lastSubpaneLayouts.indexOf(subLayout);
        this.dragStart = {
          y,
          ind: subLayout.ind,
          scaleY: subLayout.ind.scaleY || 1.0,
          offsetY: subLayout.ind.offsetY || 0.0
        };
        return;
      }

      this.isDraggingScaleY = true;
      this.dragStart = { y, priceScaleY: this.priceScaleY, priceOffsetY: this.priceOffsetY };
      return;
    }

    // 3. Click on Time Scale -> drag to zoom horizontally
    if (y > chartArea.h) {
      this.isDraggingScaleX = true;
      this.dragStart = { x, barSpacing: this.barSpacing };
      return;
    }

    // 4. Drawing Tool in progress
    if (this.activeTool !== 'cursor') {
      const pt = this._resolveChartPoint(x, y);
      if (this.waitingForThirdClick && this.currentDrawing && (this.currentDrawing.toolType === 'channel' || this.currentDrawing.toolType === 'fibext')) {
        this.currentDrawing.points[2] = { barIndex: pt.barIndex, price: pt.price, time: pt.time };
        this._thirdClickDragArmedAt = null;
        this._thirdClickDragged = false;
        const finished = this.currentDrawing;
        this.pushDrawingSnapshot();
        this.drawings.push(finished);
        this.selectedDrawing = finished;
        if (this.onDrawingsUpdated) this.onDrawingsUpdated(this.drawings, { action: 'add', drawing: finished });
        this.currentDrawing = null;
        this.waitingForThirdClick = false;
        this.waitingForSecondClick = false;
        this.activeTool = 'cursor';
        if (this.onToolReset) this.onToolReset();
        this.render();
        return;
      }
      if (this.waitingForSecondClick && this.currentDrawing) {
        this.currentDrawing.points[1] = { barIndex: pt.barIndex, price: pt.price, time: pt.time };
        if (this.currentDrawing.toolType === 'channel' || this.currentDrawing.toolType === 'fibext') {
          // ნაგულისხმევი 8%-იანი სიგანე წაშლილია: მე-3 წერტილი იწყება ზუსტად მე-2-ზე.
          // უბრალო კლიკი mouseup-ზე აღარ ხურავს არხს — ელოდება მე-3 კლიკს.
          this.currentDrawing.points[2] = { barIndex: pt.barIndex, price: pt.price, time: pt.time };
          this._thirdClickDragArmedAt = { x, y };
          this._thirdClickDragged = false;
          this.waitingForSecondClick = false;
          this.waitingForThirdClick = true;
          this.render();
          return;
        }
        const finished = this.currentDrawing;
        this.pushDrawingSnapshot();
        this.drawings.push(finished);
        this.selectedDrawing = finished;
        if (this.onDrawingsUpdated) this.onDrawingsUpdated(this.drawings, { action: 'add', drawing: finished });
        this.currentDrawing = null;
        this.waitingForSecondClick = false;
        this.activeTool = 'cursor';
        if (this.onToolReset) this.onToolReset();
        this.render();
        return;
      }
      this._handleDrawingToolMouseDown(x, y);
      return;
    }

    // Check hit test for existing drawings if in cursor mode
    // არჩეულ ნახაზს ჰიტ-ტესტში პრიორიტეტი აქვს: ერთმანეთს რომ ემთხვევა rail-ები,
    // დრაგი სხვა (ზედა z-ის) ნახაზს არ უნდა გადაათრიოს.
    const selectedHit = this.selectedDrawing ? this._findDrawingAt(x, y, this.selectedDrawing) : null;
    const hit = selectedHit || this._findDrawingAt(x, y);
    if (hit) {
      this.selectedDrawing = hit.drawing;
      if (!hit.drawing.locked) {
        this._drawingActuallyMoved = false;
        this.draggedHandle = hit.handleIndex;
        this.isDraggingDrawing = true;
        const mainH = this._getMainAreaH();
        const snapStart = this.options.magnetMode ? this._resolveChartPoint(x, y) : null;
        this.dragStart = {
          x,
          y,
          undoSnapshot: structuredClone(this.drawings || []),
          startPoints: structuredClone(hit.drawing.points || []),
          startBarIdx: snapStart ? snapStart.barIndex : this.xToBarIndex(x),
          startPrice: snapStart ? snapStart.price : this.yToPrice(y, priceRange, mainH)
        };
        this.render();
        return;
      }
      // Locked drawings remain selectable while allowing chart drag-panning
      this.isDraggingDrawing = false;
    } else if (this.selectedDrawing) {
      this.selectedDrawing = null;
      this.render();
    }

    // 5. Default cursor -> Pan Chart or Subpane
    const clickedSubLayout = (this._lastSubpaneLayouts || []).find(l => y >= l.topY && y <= l.botY);
    this.activePanSubpaneIdx = clickedSubLayout ? this._lastSubpaneLayouts.indexOf(clickedSubLayout) : -1;
    this.isDragging = true;
    this.dragStart = {
      x,
      y,
      scrollOffset: this.scrollOffset,
      priceOffsetY: this.priceOffsetY,
      priceLogOffsetY: this.priceLogOffsetY || 0,
      startPriceRange: priceRange,
      subpaneLayout: clickedSubLayout,
      subpaneOffsetY: clickedSubLayout?.ind?.offsetY || 0.0
    };
    if (this.canvas) {
      this.canvas.style.cursor = 'grabbing';
    }
  }

  _onMouseMove(e) {
    if (this._destroyed || !this.canvas) return;
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    // Check if an active drag or drawing interaction is currently taking place BEFORE computing price range
    const isActiveDrag = this.isDragging || this.isDraggingSubpaneSep || this.isDraggingSubpaneScaleY ||
      this.isDraggingScaleY || this.isDraggingScaleX || this.isDraggingDrawing || !!this.draggedTradeLevel ||
      (this.currentDrawing && this.currentDrawing.points && this.currentDrawing.points.length >= 1);
    const isInsideCanvas = x >= 0 && x <= rect.width && y >= 0 && y <= rect.height;

    if (!isActiveDrag && !isInsideCanvas) {
      if (this.crosshair && this.crosshair.active && !this.crosshair.synced) {
        this.crosshair.active = false;
        if (this.onCrosshairSync) {
          this.onCrosshairSync(this, this.crosshair);
        }
        this.scheduleRender();
      }
      return;
    }

    const chartArea = this.getChartArea();
    const visRange = this.getVisibleRange();
    const priceRange = this.getPriceRange(visRange);
    const candles = this.getActiveCandles();

    // Subpane Separator Dragging
    if (this.isDraggingSubpaneSep && this.draggedSepIdx >= 0) {
      const s = this.draggedSepIdx;
      const dy = y - this.dragStart.y;
      if (s === 0) {
        const initMain = this.dragStart.initialMainH;
        const initSub0 = this.dragStart.initialSub0H;
        let newMainH = initMain + dy;
        let newSub0H = initSub0 - dy;
        if (newMainH < 60) {
          newMainH = 60;
          newSub0H = initMain + initSub0 - 60;
        } else if (newSub0H < 35) {
          newSub0H = 35;
          newMainH = initMain + initSub0 - 35;
        }
        if (this.dragStart.sub0Ind) {
          this.dragStart.sub0Ind.paneHeight = Math.round(newSub0H);
        }
      } else {
        const initPrev = this.dragStart.initialPrevH;
        const initCurr = this.dragStart.initialCurrH;
        let newPrevH = initPrev + dy;
        let newCurrH = initCurr - dy;
        if (newPrevH < 35) {
          newPrevH = 35;
          newCurrH = initPrev + initCurr - 35;
        } else if (newCurrH < 35) {
          newCurrH = 35;
          newPrevH = initPrev + initCurr - 35;
        }
        if (this.dragStart.prevInd) this.dragStart.prevInd.paneHeight = Math.round(newPrevH);
        if (this.dragStart.currInd) this.dragStart.currInd.paneHeight = Math.round(newCurrH);
      }
      this.render();
      return;
    }

    // Subpane Scale Y Dragging
    if (this.isDraggingSubpaneScaleY && this.dragStart && this.dragStart.ind) {
      const dy = y - this.dragStart.y;
      const ind = this.dragStart.ind;
      ind.autoScale = false;
      ind.scaleY = Math.max(0.15, Math.min(10.0, this.dragStart.scaleY * Math.exp(-dy * 0.008)));
      this.render();
      return;
    }

    // Scale Y Dragging
    if (this.isDraggingScaleY) {
      const dy = y - this.dragStart.y;
      this.autoScale = false;
      this.priceScaleY = Math.max(0.2, Math.min(6.0, this.dragStart.priceScaleY * Math.exp(-dy * 0.008)));
      this.render();
      return;
    }

    // Scale X Dragging
    if (this.isDraggingScaleX) {
      const dx = x - this.dragStart.x;
      this.barSpacing = Math.max(2.5, Math.min(50, this.dragStart.barSpacing * Math.exp(dx * 0.008)));
      this.barWidth = Math.max(1.5, Math.floor(this.barSpacing * 0.7));
      this.render();
      return;
    }

    // Dragging TP / SL Level
    if (this.draggedTradeLevel) {
      const mainH = this._getMainAreaH();
      const curPrice = this.yToPrice(y, priceRange, mainH);
      const absP = Math.abs(curPrice);
      const dec = absP >= 10 ? 2 : (absP >= 0.01 ? 4 : (absP >= 0.0001 ? 6 : (absP >= 1e-5 ? 8 : 10)));
      const mult = Math.pow(10, dec);
      const roundedPrice = Math.round(curPrice * mult) / mult;
      if (this.draggedTradeLevel.type === 'tp') {
        this.draggedTradeLevel.trade.tp_price = roundedPrice;
      } else {
        this.draggedTradeLevel.trade.sl_price = roundedPrice;
      }
      this.render();
      return;
    }

    // Dragging Drawing Handle or Whole Drawing
    if (this.isDraggingDrawing && this.selectedDrawing && !this.selectedDrawing.locked) {
      if (this.dragStart && (Math.abs(x - this.dragStart.x) > 1 || Math.abs(y - this.dragStart.y) > 1)) {
        this._drawingActuallyMoved = true;
      }
      const mainH = this._getMainAreaH();
      if (this.draggedHandle >= 0 && this.selectedDrawing.points[this.draggedHandle]) {
        const pt = this._resolveChartPoint(x, y);
        const targetPt = this.selectedDrawing.points[this.draggedHandle];
        if (targetPt.barIndex !== pt.barIndex || targetPt.price !== pt.price) {
          this._drawingActuallyMoved = true;
        }
        targetPt.barIndex = pt.barIndex;
        targetPt.time = pt.time;
        targetPt.price = pt.price;
      } else if (this.dragStart && this.dragStart.startPoints) {
        const snapCur = this.options.magnetMode ? this._resolveChartPoint(x, y) : null;
        const curBarIdx = snapCur ? snapCur.barIndex : this.xToBarIndex(x);
        const curPrice = snapCur ? snapCur.price : this.yToPrice(y, priceRange, mainH);
        const deltaBar = curBarIdx - this.dragStart.startBarIdx;
        const isLog = this.options.scaleMode === 'log';
        const priceRatio = isLog ? (curPrice / Math.max(1e-12, this.dragStart.startPrice)) : 1;
        const deltaPrice = curPrice - this.dragStart.startPrice;
        if (deltaBar !== 0 || (isLog ? Math.abs(priceRatio - 1) > 1e-6 : deltaPrice !== 0)) {
          this._drawingActuallyMoved = true;
        }
        for (let i = 0; i < this.selectedDrawing.points.length; i++) {
          const sp = this.dragStart.startPoints[i];
          if (sp) {
            const spBar = this.resolvePointBarIndex(sp);
            const newBar = spBar + deltaBar;
            this.selectedDrawing.points[i].barIndex = newBar;
            this.selectedDrawing.points[i].time = this.barIndexToTime(newBar);
            this.selectedDrawing.points[i].price = isLog
              ? Math.max(1e-12, (sp.price || 1e-12) * priceRatio)
              : (sp.price || 0) + deltaPrice;
          }
        }
      }
      this.scheduleRender();
      return;
    }

    // Pan Chart Dragging
    if (this.isDragging) {
      const dx = x - this.dragStart.x;
      const dy = y - this.dragStart.y;
      const barsDelta = dx / this.barSpacing;
      this.scrollOffset = this.dragStart.scrollOffset + barsDelta;
      this._clampScrollOffset();

      if (this.activePanSubpaneIdx >= 0 && this.dragStart.subpaneLayout) {
        if (Math.abs(dy) > 3) {
          const ind = this.dragStart.subpaneLayout.ind;
          ind.autoScale = false;
          const h = Math.max(30, this.dragStart.subpaneLayout.h);
          const normDelta = -dy / h;
          ind.offsetY = (this.dragStart.subpaneOffsetY || 0) + normDelta;
        }
      } else {
        // If user drags vertically by more than 5px, disable auto-scale and pan vertically freely
        if (Math.abs(dy) > 5 && this.autoScale) {
          this.setAutoScale(false);
        }

        if (!this.autoScale) {
          const sr = this.dragStart.startPriceRange || priceRange;
          const mainH = Math.max(80, this._lastMainAreaH || chartArea.h);
          if (this.options.scaleMode === 'log') {
            const logRange = Math.log(Math.max(1e-12, sr.max)) - Math.log(Math.max(1e-12, sr.min));
            this.priceLogOffsetY = (this.dragStart.priceLogOffsetY || 0) + dy * (logRange / mainH);
          } else {
            const startRange = sr.range;
            const pricePerPx = startRange / mainH;
            this.priceOffsetY = this.dragStart.priceOffsetY + dy * pricePerPx;
          }
        }
      }
      this._checkInfiniteScroll();
      this.scheduleRender();
      return;
    }

    // Active tool interactive preview
    if (this.currentDrawing && this.currentDrawing.points.length >= 1) {
      const mainH = this._getMainAreaH();
      const pt = this._resolveChartPoint(x, y);
      if (this.waitingForThirdClick && (this.currentDrawing.toolType === 'channel' || this.currentDrawing.toolType === 'fibext')) {
        if (this._thirdClickDragArmedAt &&
            Math.hypot(x - this._thirdClickDragArmedAt.x, y - this._thirdClickDragArmedAt.y) >= 6) {
          this._thirdClickDragged = true;
        }
        this.currentDrawing.points[2] = { barIndex: pt.barIndex, price: pt.price, time: pt.time };
      } else if (this.currentDrawing.toolType === 'brush') {
        const pts = this.currentDrawing.points;
        const lastPt = pts[pts.length - 1];
        const lastX = this.barIndexToX(this.resolvePointBarIndex(lastPt));
        const lastY = this.priceToY(lastPt.price, priceRange, mainH);
        if (Math.hypot(x - lastX, y - lastY) >= 3) {
          this.currentDrawing.points.push({ barIndex: pt.barIndex, price: pt.price, time: pt.time });
        }
      } else {
        this.currentDrawing.points[1] = { barIndex: pt.barIndex, price: pt.price, time: pt.time };
        if (this.currentDrawing.toolType === 'channel' || this.currentDrawing.toolType === 'fibext') {
          this.currentDrawing.points[2] = { barIndex: pt.barIndex, price: pt.price, time: pt.time };
        }
      }
      // Keep crosshair active and snapped while drawing preview
      this.crosshair = {
        active: true,
        synced: false,
        x: pt.snapped ? pt.x : x,
        y: pt.snapped ? pt.y : y,
        barIndex: pt.barIndex,
        price: pt.price,
        time: pt.time,
        snapped: pt.snapped
      };
      if (this.onCrosshairSync) {
        this.onCrosshairSync(this, this.crosshair);
      }
      this.render();
      return;
    }

    // Cursor hover style for subpane separators
    const hoverSep = this._getSeparatorAt(x, y);
    if (hoverSep) {
      if (this.hoveredSeparatorIdx !== hoverSep.index) {
        this.hoveredSeparatorIdx = hoverSep.index;
        this.render();
      }
      this.canvas.style.cursor = 'row-resize';
    } else {
      if (this.hoveredSeparatorIdx !== -1) {
        this.hoveredSeparatorIdx = -1;
        this.render();
      }
      if (x > chartArea.w && y < chartArea.h) {
        this.canvas.style.cursor = 'ns-resize';
      } else if (this.canvas.style.cursor === 'row-resize' || this.canvas.style.cursor === 'ns-resize') {
        this.canvas.style.cursor = this.activeTool !== 'cursor' ? 'crosshair' : 'default';
      }
    }

    // Normal Crosshair update
    if (x >= 0 && x <= chartArea.w && y >= 0 && y <= this.height) {
      const rx = Math.round(x);
      const ry = Math.round(y);
      const hoverKey = `${rx}_${ry}_${this.hoveredSeparatorIdx}`;
      if (hoverKey === this._lastHoverStateKey && this.crosshair && this.crosshair.active) {
        return;
      }
      this._lastHoverStateKey = hoverKey;
      const pt = this._resolveChartPoint(x, y);

      this.crosshair = {
        active: true,
        synced: false,
        x: pt.snapped ? pt.x : x,
        y: pt.snapped ? pt.y : y,
        barIndex: pt.barIndex,
        price: pt.price,
        time: pt.time,
        snapped: pt.snapped
      };

      if (this.onCrosshairSync) {
        this.onCrosshairSync(this, this.crosshair);
      }
      this.scheduleRender();
    } else {
      this._lastHoverStateKey = '';
      if (this.crosshair && this.crosshair.active && !this.crosshair.synced) {
        this.crosshair.active = false;
        if (this.onCrosshairSync) {
          this.onCrosshairSync(this, this.crosshair);
        }
        this.scheduleRender();
      }
    }
  }

  _onMouseUp() {
    const wasDraggingSep = this.isDraggingSubpaneSep;
    const wasDraggingSubScale = this.isDraggingSubpaneScaleY;
    this.isDragging = false;
    this.isDraggingScaleY = false;
    this.isDraggingScaleX = false;
    this.isDraggingSubpaneSep = false;
    this.isDraggingSubpaneScaleY = false;
    this.draggedSepIdx = -1;
    this.draggedSubpaneIdx = -1;
    this.activePanSubpaneIdx = -1;
    if (this.canvas) {
      this.canvas.style.cursor = this.activeTool !== 'cursor' ? 'crosshair' : 'default';
    }

    if (wasDraggingSep || wasDraggingSubScale) {
      if (this.onIndicatorsUpdated) {
        this.onIndicatorsUpdated(this.indicators);
      }
    }

    if (this.draggedTradeLevel) {
      const trade = this.draggedTradeLevel.trade;
      if (this.onTradeLevelUpdated) {
        this.onTradeLevelUpdated(trade.id, {
          tp_price: trade.tp_price,
          sl_price: trade.sl_price
        });
      }
      this.draggedTradeLevel = null;
      this.render();
      return;
    }

    if (this.isDraggingDrawing) {
      this.isDraggingDrawing = false;
      this.draggedHandle = null;
      const moved = !!this._drawingActuallyMoved;
      this._drawingActuallyMoved = false;
      if (moved) {
        if (this.dragStart?.undoSnapshot) {
          this.pushDrawingSnapshot(this.dragStart.undoSnapshot);
        }
        if (this.onDrawingsUpdated && this.selectedDrawing) {
          this.onDrawingsUpdated(this.drawings, { action: 'update', drawing: this.selectedDrawing });
        } else if (this.onDrawingsUpdated) {
          this.onDrawingsUpdated(this.drawings);
        }
      }
      this.render();
      return;
    }

    if (this.currentDrawing && this.currentDrawing.toolType === 'brush' && this.currentDrawing.points.length < 2) {
      this.currentDrawing = null;
      this.waitingForSecondClick = false;
      this.activeTool = 'cursor';
      if (this.onToolReset) this.onToolReset();
      this.render();
      return;
    }

    if (this.currentDrawing && this.currentDrawing.points.length >= 2) {
      const p0 = this.currentDrawing.points[0];
      const p1 = this.currentDrawing.points[1];
      const x0 = this.barIndexToX(this.resolvePointBarIndex(p0));
      const visRange = this.getVisibleRange();
      const priceRange = this.getPriceRange(visRange);
      const mainH = this._getMainAreaH();
      const y0 = this.priceToY(p0.price, priceRange, mainH);
      const x1 = this.barIndexToX(this.resolvePointBarIndex(p1));
      const y1 = this.priceToY(p1.price, priceRange, mainH);

      if (this.waitingForThirdClick && (this.currentDrawing.toolType === 'channel' || this.currentDrawing.toolType === 'fibext')) {
        // მხოლოდ press-drag-ს აქვს უფლება დააფიქსიროს სიგანე აქ. უბრალო კლიკი
        // რჩება მოლოდინში და მე-3 კლიკს _onMouseDown ამუშავებს.
        if (!this._thirdClickDragged) {
          this._thirdClickDragArmedAt = null;
          this.render();
          return;
        }
        const p2 = this.currentDrawing.points[2] || p1;
        const x2 = this.barIndexToX(this.resolvePointBarIndex(p2));
        const y2 = this.priceToY(p2.price, priceRange, mainH);
        if (Math.hypot(x2 - x1, y2 - y1) >= 6) {
          for (const pt of this.currentDrawing.points) {
            if (!pt.time) pt.time = this.barIndexToTime(pt.barIndex);
          }
          const finished = this.currentDrawing;
          this.pushDrawingSnapshot();
          this.drawings.push(finished);
          this.selectedDrawing = finished;
          if (this.onDrawingsUpdated) {
            this.onDrawingsUpdated(this.drawings, { action: 'add', drawing: finished });
          }
          this.currentDrawing = null;
          this.waitingForThirdClick = false;
          this.waitingForSecondClick = false;
          this._thirdClickDragArmedAt = null;
          this._thirdClickDragged = false;
          this.activeTool = 'cursor';
          if (this.onToolReset) this.onToolReset();
          this.render();
        }
        return;
      }

      if (Math.hypot(x1 - x0, y1 - y0) < 6 && !this.waitingForSecondClick && this.currentDrawing.toolType !== 'brush') {
        this.waitingForSecondClick = true;
        return;
      }

      if (this.currentDrawing.toolType === 'brush') {
        for (const pt of this.currentDrawing.points) {
          if (!pt.time) pt.time = this.barIndexToTime(pt.barIndex);
        }
        const finished = this.currentDrawing;
        this.pushDrawingSnapshot();
        this.drawings.push(finished);
        this.selectedDrawing = finished;
        if (this.onDrawingsUpdated) {
          this.onDrawingsUpdated(this.drawings, { action: 'add', drawing: finished });
        }
        this.currentDrawing = null;
        this.waitingForSecondClick = false;
        this.activeTool = 'cursor';
        if (this.onToolReset) this.onToolReset();
        this.render();
        return;
      }

      if (this.currentDrawing.toolType === 'channel' || this.currentDrawing.toolType === 'fibext') {
        const priceSpan = Math.abs(priceRange.max - priceRange.min) * 0.08 || 50;
        this.currentDrawing.points[2] = {
          barIndex: p1.barIndex,
          price: p1.price + priceSpan,
          time: p1.time || this.barIndexToTime(p1.barIndex)
        };
        this.waitingForThirdClick = true;
        this.waitingForSecondClick = false;
        this._thirdClickDragArmedAt = null;
        this._thirdClickDragged = false;
        this.render();
        return;
      }

      for (const pt of this.currentDrawing.points) {
        if (!pt.time) pt.time = this.barIndexToTime(pt.barIndex);
      }

      const finished = this.currentDrawing;
      this.pushDrawingSnapshot();
      this.drawings.push(finished);
      this.selectedDrawing = finished;
      if (this.onDrawingsUpdated) {
        this.onDrawingsUpdated(this.drawings, { action: 'add', drawing: finished });
      }
      this.currentDrawing = null;
      this.waitingForSecondClick = false;
      this.activeTool = 'cursor';
      if (this.onToolReset) this.onToolReset();
      this.render();
    }
  }

  _onWheel(e) {
    e.preventDefault();

    let dy = e.deltaY;
    let dx = e.deltaX;

    // Normalize deltas across modes (pixels vs lines vs pages)
    if (e.deltaMode === 1) { // DOM_DELTA_LINE
      dy *= 20;
      dx *= 20;
    } else if (e.deltaMode === 2) { // DOM_DELTA_PAGE
      dy *= 300;
      dx *= 300;
    }

    // Horizontal panning (Shift key or trackpad horizontal swipe)
    const isHorizontalPan = e.shiftKey || (Math.abs(dx) > Math.abs(dy) * 1.5 && Math.abs(dx) > 3);
    if (isHorizontalPan) {
      const panDelta = e.shiftKey ? (dy || dx) : dx;
      const barShift = panDelta / (this.barSpacing * 1.5);
      this.scrollOffset -= barShift;
      this._clampScrollOffset();
      this._checkInfiniteScroll();
      this.render();
      return;
    }

    const rect = this.canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const chartArea = this.getChartArea();

    // Vertical Price / Subpane Scale Zoom
    if (x > chartArea.w) {
      const subLayout = (this._lastSubpaneLayouts || []).find(l => y >= l.topY && y <= l.botY);
      if (subLayout && subLayout.ind) {
        const clampedDy = Math.max(-80, Math.min(80, dy));
        const zoomFactorY = Math.exp(-clampedDy * 0.001);
        const ind = subLayout.ind;
        ind.autoScale = false;
        ind.scaleY = Math.max(0.15, Math.min(10.0, (ind.scaleY || 1.0) * zoomFactorY));
        this.render();
        if (this.onIndicatorsUpdated) this.onIndicatorsUpdated(this.indicators);
        return;
      }

      this.autoScale = false;
      const clampedDy = Math.max(-80, Math.min(80, dy));
      const zoomFactorY = Math.exp(-clampedDy * 0.0006);
      this.priceScaleY = Math.max(0.2, Math.min(6.0, this.priceScaleY * zoomFactorY));
      this.render();
      return;
    }

    // Horizontal Time Zoom (Main chart area)
    const clampedDy = Math.max(-80, Math.min(80, dy));
    const zoomFactor = Math.exp(-clampedDy * 0.0006);

    const oldSpacing = this.barSpacing;
    const newSpacing = Math.max(2.5, Math.min(60, oldSpacing * zoomFactor));

    if (Math.abs(newSpacing - oldSpacing) > 0.0001) {
      this.barSpacing = newSpacing;
      this.barWidth = Math.max(1.5, Math.floor(this.barSpacing * 0.7));

      // Anchor zoom around cursor position (anchorX) so candles under mouse do not jump away
      const anchorX = Math.max(0, Math.min(chartArea.w, x));
      this.scrollOffset += (chartArea.w - anchorX) * (1 / oldSpacing - 1 / newSpacing);
      this._clampScrollOffset();

      // Update crosshair bar index, time, and price under cursor if crosshair is active
      if (this.crosshair && this.crosshair.active) {
        const candles = this.getActiveCandles();
        const barIdx = this.xToBarIndex(anchorX);
        this.crosshair.barIndex = barIdx;
        this.crosshair.time = candles[barIdx]?.time || 0;
        const mainH = this._getMainAreaH();
        if (y <= mainH) {
          this.crosshair.price = this.yToPrice(y, this.getPriceRange(this.getVisibleRange()), mainH);
        }
        if (this.onCrosshairSync) {
          this.onCrosshairSync(this, this.crosshair);
        }
      }

      this._checkInfiniteScroll();
      this.render();
    }
  }

  _onDoubleClick(e) {
    const rect = this.canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const chartArea = this.getChartArea();

    // ხატვის ხელსაწყოს რეჟიმში ორმაგი კლიკი (სწრაფი ორი წერტილის დადება) არ უნდა ცვლიდეს maximize-ს
    if ((this.activeTool && this.activeTool !== 'cursor') || this.currentDrawing) return;

    const subLayout = (this._lastSubpaneLayouts || []).find(l => y >= l.topY && y <= l.botY);

    // Subpane: მარჯვენა (ფასის) ღერძზე ორმაგი კლიკი = ამ ინდიკატორის scale-ის reset;
    // body-ზე ორმაგი კლიკი = ამ subpane-ის maximize/restore (TradingView პარიტეტი).
    if (subLayout && subLayout.ind) {
      if (x > chartArea.w) {
        const ind = subLayout.ind;
        ind.scaleY = 1.0;
        ind.offsetY = 0.0;
        ind.autoScale = true;
        this.render();
        if (this.onIndicatorsUpdated) this.onIndicatorsUpdated(this.indicators);
        return;
      }
      const indId = String(subLayout.ind.id || subLayout.ind.name || subLayout.ind.type);
      this.mainPaneMaximized = false;
      this.maximizedSubpaneId = this.maximizedSubpaneId === indId ? null : indId;
      this.render();
      if (typeof this.onMainPaneMaximizeChange === 'function') {
        this.onMainPaneMaximizeChange(this.mainPaneMaximized, this);
      }
      return;
    }

    // Price Axis (Y-axis) double-click resets vertical auto-scale only (preserving horizontal pan/zoom)
    if (x > chartArea.w) {
      this.setAutoScale(true);
      return;
    }

    // Time axis double-click resets zoom/pan (ძველი chart-body ქცევა გადმოვიდა აქ)
    if (y > chartArea.h) {
      this.fitContent();
      return;
    }

    // Chart body double-click: toggle maximize main pane, თუ არის დასაკეცი subpane
    // (ან უკვე გაშლილია); სხვა შემთხვევაში — ძველი fitContent.
    const hasVisibleSubpanes = (this.indicators || []).some(ind => ind && ind.enabled && ind.overlay === false && !ind.hidden) ||
      !!(this.customScriptResults && this.customScriptResults.success && this.customScriptResults.overlay === false && !this.customScriptResults.hidden);
    if (hasVisibleSubpanes || this.mainPaneMaximized) {
      this.toggleMaximizeMainPane();
      if (typeof this.onMainPaneMaximizeChange === 'function') {
        this.onMainPaneMaximizeChange(this.mainPaneMaximized, this);
      }
    } else {
      this.fitContent();
    }
  }

  _handleDrawingToolMouseDown(x, y) {
    const pt = this._resolveChartPoint(x, y);
    const barIdx = pt.barIndex;
    const price = pt.price;
    const curTime = pt.time;

    const tool = this.activeTool;
    const newId = `drw_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

    if (tool === 'long' || tool === 'short') {
      this.pushDrawingSnapshot();
      const isLong = tool === 'long';
      const entryP = price;
      const targetP = isLong ? entryP * 1.02 : entryP * 0.98;
      const stopP = isLong ? entryP * 0.99 : entryP * 1.01;
      const d = {
        id: newId,
        symbol: this.options.symbol,
        toolType: tool,
        points: [
          { barIndex: barIdx, price: entryP, time: curTime },
          { barIndex: barIdx + 12, price: targetP, time: this.barIndexToTime(barIdx + 12) },
          { barIndex: barIdx, price: stopP, time: curTime }
        ],
        style: { color: isLong ? '#10b981' : '#ef4444', lineWidth: 1.5 }
      };
      this.drawings.push(d);
      this.selectedDrawing = d;
      if (this.onDrawingsUpdated) this.onDrawingsUpdated(this.drawings, { action: 'add', drawing: d });
      this.activeTool = 'cursor';
      if (this.onToolReset) this.onToolReset();
      this.render();
      return;
    }

    if (tool === 'horizontal' || tool === 'vertical' || tool === 'avwap' || tool === 'hray' || tool === 'crossline') {
      this.pushDrawingSnapshot();
      const d = {
        id: newId,
        symbol: this.options.symbol,
        toolType: tool,
        points: [{ barIndex: barIdx, price, time: curTime }],
        style: { color: tool === 'avwap' ? '#06b6d4' : '#3b82f6', lineWidth: tool === 'avwap' ? 2.0 : 1.8 }
      };
      this.drawings.push(d);
      this.selectedDrawing = d;
      if (this.onDrawingsUpdated) this.onDrawingsUpdated(this.drawings, { action: 'add', drawing: d });
      this.activeTool = 'cursor';
      if (this.onToolReset) this.onToolReset();
      this.render();
    } else if (tool === 'text') {
      const finishText = (textVal) => {
        if (textVal) {
          this.pushDrawingSnapshot();
          const d = {
            id: newId,
            symbol: this.options.symbol,
            toolType: 'text',
            text: textVal,
            points: [{ barIndex: barIdx, price, time: curTime }],
            style: { color: this._isLightTheme() ? '#0f172a' : '#f8fafc', lineWidth: 1.5 }
          };
          this.drawings.push(d);
          this.selectedDrawing = d;
          if (this.onDrawingsUpdated) this.onDrawingsUpdated(this.drawings, { action: 'add', drawing: d });
        }
        this.activeTool = 'cursor';
        if (this.onToolReset) this.onToolReset();
        this.render();
      };
      if (typeof window !== 'undefined' && typeof window.ocsPrompt === 'function') {
        window.ocsPrompt('ტექსტი ჩარტზე', 'Note').then(finishText);
      } else {
        finishText(prompt('Enter annotation text:', 'Note'));
      }
    } else if (tool === 'brush') {
      this.currentDrawing = {
        id: newId,
        symbol: this.options.symbol,
        toolType: 'brush',
        points: [{ barIndex: barIdx, price, time: curTime }],
        style: { color: '#3b82f6', lineWidth: 1.8 }
      };
    } else {
      const is3Pt = tool === 'channel' || tool === 'fibext';
      const pts = [{ barIndex: barIdx, price, time: curTime }, { barIndex: barIdx, price, time: curTime }];
      if (is3Pt) {
        pts.push({ barIndex: barIdx, price, time: curTime });
      }
      const baseStyle = { color: '#3b82f6', lineWidth: 1.8 };
      // ოფცია: პარალელური არხი უკვე პრევიუზევე გაგრძელებული იყოს ორივე მხარეს
      if (tool === 'channel' && this.options.channelExtendInfinite) {
        baseStyle.extendLeft = true;
        baseStyle.extendRight = true;
      }
      this.currentDrawing = {
        id: newId,
        symbol: this.options.symbol,
        toolType: tool,
        points: pts,
        style: baseStyle
      };
    }
  }

  deleteSelectedDrawing() {
    if (!this.selectedDrawing) return false;
    this.pushDrawingSnapshot();
    const del = this.selectedDrawing;
    this.drawings = this.drawings.filter(d => d.id !== del.id);
    this.selectedDrawing = null;
    if (this.onDrawingsUpdated) this.onDrawingsUpdated(this.drawings, { action: 'delete', drawing: del, id: del.id });
    this.render();
    return true;
  }

  _onTouchStart(e) {
    if (!e.touches || e.touches.length === 0) return;
    this._isTouchingCanvas = true;

    if (this._glideRaf) cancelAnimationFrame(this._glideRaf);

    // 2-finger centered pinch-to-zoom
    if (e.touches.length === 2) {
      e.preventDefault();
      this.isDragging = false;
      this.isDraggingDrawing = false;
      this.draggedHandle = null;
      this.draggedTradeLevel = null;
      this.isDraggingScaleX = false;
      this.isDraggingScaleY = false;
      this.isDraggingSubpaneSep = false;
      this.currentDrawing = null;
      if (this._touchLoupe) this._touchLoupe.active = false;
      if (this._longPressTimer) {
        clearTimeout(this._longPressTimer);
        this._longPressTimer = null;
      }
      this._isLongPressCrosshair = false;

      const t1 = e.touches[0];
      const t2 = e.touches[1];
      const rect = this.canvas.getBoundingClientRect();
      const midX = (t1.clientX + t2.clientX) / 2 - rect.left;
      this._pinchDist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
      this._pinchSpacing = this.barSpacing;
      this._pinchMidX = midX;
      this._pinchMidBar = this.xToBarIndex(midX);
      return;
    }

    // 1-finger touch
    if (e.touches.length === 1) {
      const t = e.touches[0];
      const rect = this.canvas.getBoundingClientRect();
      const touchX = t.clientX - rect.left;
      const touchY = t.clientY - rect.top;

      this._touchHistory = [{ x: touchX, time: performance.now() }];
      this._touchStartX = touchX;
      this._touchStartY = touchY;
      this._isLongPressCrosshair = false;

      // Long-press detection for haptic crosshair inspection
      if (this.activeTool === 'cursor' && !this.isSelectingReplayCut) {
        if (this._longPressTimer) clearTimeout(this._longPressTimer);
        this._longPressTimer = setTimeout(() => {
          this._isLongPressCrosshair = true;
          this.isDragging = false;
          if (typeof navigator !== 'undefined' && navigator.vibrate) {
            try { navigator.vibrate(15); } catch (_) {}
          }
          this._onMouseMove({ clientX: t.clientX, clientY: t.clientY });
        }, 260);
      }

      this._onMouseDown({
        clientX: t.clientX,
        clientY: t.clientY,
        preventDefault: () => e.preventDefault()
      });
    }
  }

  _onTouchMove(e) {
    if (!this._isTouchingCanvas || !e.touches || e.touches.length === 0) return;

    // 2-finger pinch zoom centered on midpoint
    if (e.touches.length === 2 && this._pinchDist) {
      e.preventDefault();
      const t1 = e.touches[0];
      const t2 = e.touches[1];
      const curDist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
      const ratio = curDist / (this._pinchDist || 1);
      const newSpacing = Math.max(2.5, Math.min(60, this._pinchSpacing * ratio));
      if (Math.abs(newSpacing - this.barSpacing) > 0.05) {
        const oldSpacing = this.barSpacing;
        this.barSpacing = newSpacing;
        this.barWidth = Math.max(1.5, Math.floor(this.barSpacing * 0.7));
        const chartArea = this.getChartArea();
        this.scrollOffset += (chartArea.w - this._pinchMidX) * (1 / oldSpacing - 1 / newSpacing);
        this._clampScrollOffset();
        this._checkInfiniteScroll();
        this.render();
      }
      return;
    }

    // 1-finger move
    if (e.touches.length === 1) {
      const t = e.touches[0];
      const rect = this.canvas.getBoundingClientRect();
      const touchX = t.clientX - rect.left;
      const touchY = t.clientY - rect.top;

      if (this._longPressTimer && Math.hypot(touchX - this._touchStartX, touchY - this._touchStartY) > 8) {
        clearTimeout(this._longPressTimer);
        this._longPressTimer = null;
      }

      const now = performance.now();
      if (!this._touchHistory) this._touchHistory = [];
      this._touchHistory.push({ x: touchX, time: now });
      if (this._touchHistory.length > 5) this._touchHistory.shift();

      if (this.isDragging || this.isDraggingDrawing || this.draggedTradeLevel || this.currentDrawing || this._isLongPressCrosshair) {
        if (e.cancelable) e.preventDefault();
      }

      if (this._isLongPressCrosshair) {
        this.isDragging = false;
        this._onMouseMove({ clientX: t.clientX, clientY: t.clientY });
        return;
      }

      if ((this.isDraggingDrawing && this.draggedHandle !== null && this.draggedHandle >= 0) || (this.currentDrawing && this.activeTool !== 'cursor')) {
        this._touchLoupe = { active: true, x: touchX, y: touchY };
      }

      this._onMouseMove({
        clientX: t.clientX,
        clientY: t.clientY
      });
    }
  }

  _onTouchEnd(e) {
    if (!this._isTouchingCanvas) return;
    if (!e.touches || e.touches.length === 0) {
      this._isTouchingCanvas = false;
    }

    if (this._longPressTimer) {
      clearTimeout(this._longPressTimer);
      this._longPressTimer = null;
    }
    this._pinchDist = null;
    if (this._touchLoupe) this._touchLoupe.active = false;

    if (this._isLongPressCrosshair) {
      this._isLongPressCrosshair = false;
      this.crosshair.active = false;
      if (this.onCrosshairSync) this.onCrosshairSync(this, this.crosshair);
      this.render();
      this._onMouseUp();
      return;
    }

    // Kinetic momentum flick only when actively panning main chart canvas
    const isMainPanning = this.isDragging && this.activePanSubpaneIdx < 0 && !this.isDraggingDrawing &&
      !this.isDraggingScaleX && !this.isDraggingScaleY && !this.draggedTradeLevel && this.activeTool === 'cursor';
    if (isMainPanning && this._touchHistory && this._touchHistory.length >= 2) {
      const recent = this._touchHistory[this._touchHistory.length - 1];
      const older = this._touchHistory[0];
      const dt = recent.time - older.time;
      if (dt > 15 && dt < 250) {
        const dx = recent.x - older.x;
        const velocity = (dx / dt) * 16.6;
        if (Math.abs(velocity) > 2) {
          this._startKineticPan(velocity);
        }
      }
    }
    this._touchHistory = [];
    this._onMouseUp();
  }

  _onTouchCancel() {
    this._isTouchingCanvas = false;
    if (this._longPressTimer) {
      clearTimeout(this._longPressTimer);
      this._longPressTimer = null;
    }
    this._pinchDist = null;
    if (this._touchLoupe) this._touchLoupe.active = false;
    if (this._isLongPressCrosshair) {
      this._isLongPressCrosshair = false;
      this.crosshair.active = false;
      if (this.onCrosshairSync) this.onCrosshairSync(this, this.crosshair);
      this.render();
    }
    this._touchHistory = [];
    this._onMouseUp();
  }

  _startKineticPan(initialVelocity) {
    if (this._glideRaf) cancelAnimationFrame(this._glideRaf);
    let vel = initialVelocity;
    const friction = 0.92;

    const step = () => {
      if (this._destroyed) return;
      vel *= friction;
      if (Math.abs(vel) < 0.25) return;
      const barDelta = vel / this.barSpacing;
      this.scrollOffset += barDelta;
      this._clampScrollOffset();
      this._checkInfiniteScroll();
      this.render();
      this._glideRaf = requestAnimationFrame(step);
    };
    this._glideRaf = requestAnimationFrame(step);
  }

  // --- Bar Replay Controls ---

  enterReplay() {
    this.replayMode = true;
    this.replayIndex = this.candles.length > 0
      ? Math.min(this.candles.length - 1, Math.max(Math.min(20, this.candles.length - 1), Math.floor(this.candles.length * 0.6)))
      : -1;
    this.replayBanner.classList.remove('hidden');
    this._updateReplayBanner();
    this.render();
  }

  exitReplay() {
    this.replayMode = false;
    this.replayIndex = -1;
    this.isSelectingReplayCut = false;
    this.replayBanner.classList.add('hidden');
    if (this.onReplayExit) {
      this.onReplayExit();
    }
    this.render();
  }

  stepReplayForward() {
    if (!this.replayMode) return;
    if (this.replayIndex < this.candles.length - 1) {
      this.replayIndex++;
      this._updateReplayBanner();
      this.render();
    }
  }

  setReplayIndex(idx) {
    if (!this.replayMode) return;
    this.replayIndex = Math.max(0, Math.min(this.candles.length - 1, idx));
    this._updateReplayBanner();
    this.render();
  }

  startJumpToBar() {
    this.isSelectingReplayCut = true;
    this.render();
  }

  _updateReplayBanner() {
    if (!this.replayBanner) return;
    const cur = this.replayIndex >= 0 ? this.replayIndex + 1 : 0;
    const total = this.candles.length;
    const span = this.replayBanner.querySelector('span');
    if (span) span.textContent = `⏪ REPLAY [Bar ${cur}/${total}]`;
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = ChartPane;
}
