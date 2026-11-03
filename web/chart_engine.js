/**
 * OmniChart Studio - Multi-Layer Canvas Charting & Drawing Engine
 * High-performance, pixel-sharp, multi-pane canvas engine with full gesture support.
 * Pure Vanilla JavaScript (Zero Dependencies).
 */

class ChartPane {
  constructor(container, options = {}) {
    this.container = typeof container === 'string' ? document.getElementById(container) : container;
    this.options = Object.assign({
      paneIndex: 0,
      symbol: 'BTCUSDT',
      interval: '1h',
      chartType: 'candles', // 'candles' | 'hollow' | 'heikin' | 'line' | 'area'
      scaleMode: 'normal',  // 'normal' | 'log'
      showVolume: true,
      showVpvr: true,
      showOrderbookWalls: true,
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
    this.autoScale = true;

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
      <button class="btn-scale-toggle btn-scale-auto" title="Reset auto scale">auto</button>
      <button class="btn-scale-toggle btn-scale-log" title="Toggle logarithmic scale">log</button>
    `;
    this.container.appendChild(this.scaleControls);

    this.scaleControls.querySelector('.btn-scale-auto').addEventListener('click', (e) => {
      e.stopPropagation();
      this.autoScale = true;
      this.priceScaleY = 1.0;
      this.priceOffsetY = 0.0;
      this.scrollOffset = 0;
      this.render();
    });

    this.scaleControls.querySelector('.btn-scale-log').addEventListener('click', (e) => {
      e.stopPropagation();
      this.options.scaleMode = this.options.scaleMode === 'log' ? 'normal' : 'log';
      this.scaleControls.querySelector('.btn-scale-log').classList.toggle('active', this.options.scaleMode === 'log');
      this.render();
    });

    // ResizeObserver for reliable, dynamic pane resizing at any viewport
    if (typeof ResizeObserver !== 'undefined') {
      this._resizeObserver = new ResizeObserver(() => {
        this.resize();
      });
      this._resizeObserver.observe(this.container);
    }
  }

  resize() {
    if (!this.container) return;
    const rect = this.container.getBoundingClientRect();
    const w = Math.floor(rect.width || this.container.clientWidth || 0);
    const h = Math.floor(rect.height || this.container.clientHeight || 0);

    if (w <= 0 || h <= 0) {
      if (!this._resizeRaf) {
        this._resizeRaf = requestAnimationFrame(() => {
          this._resizeRaf = null;
          this.resize();
        });
      }
      return;
    }

    this.width = w;
    this.height = h;

    const dpr = window.devicePixelRatio || 1;
    this.canvas.width = Math.floor(this.width * dpr);
    this.canvas.height = Math.floor(this.height * dpr);
    this.canvas.style.width = `${this.width}px`;
    this.canvas.style.height = `${this.height}px`;

    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.scale(dpr, dpr);
    this.render();
  }

  setCandles(candles) {
    this.candles = Array.isArray(candles) ? candles : [];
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
        return;
      }
    }
    this.render();
  }

  setDrawings(drawings) {
    this.drawings = Array.isArray(drawings) ? drawings : [];
    this.render();
  }

  setIndicators(indicators) {
    this.indicators = Array.isArray(indicators) ? indicators : [];
    this.render();
  }

  setCustomScriptResults(res) {
    this.customScriptResults = res;
    this.render();
  }

  setOrderbook(ob) {
    this.orderbook = ob;
    if (this.options.showOrderbookWalls) {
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

  getActiveCandles() {
    if (this.replayMode && this.replayIndex >= 0) {
      return this.candles.slice(0, this.replayIndex + 1);
    }
    return this.candles;
  }

  // --- Coordinate Mapping Helpers ---

  getChartArea() {
    const scaleW = this.width < 250 ? Math.max(48, Math.floor(this.priceScaleWidth * 0.75)) : this.priceScaleWidth;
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
    const activeCandles = this.getActiveCandles();
    const totalBars = activeCandles.length;
    if (totalBars === 0) return { start: 0, end: 0, count: 0 };

    const rightBarIdx = totalBars - 1 + this.rightOffset - this.scrollOffset;
    const visibleCount = Math.ceil(chartW / this.barSpacing) + 2;
    const leftBarIdx = Math.max(0, Math.floor(rightBarIdx - visibleCount));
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
    const activeCandles = this.getActiveCandles();
    const rightBarIdx = activeCandles.length - 1 + this.rightOffset - this.scrollOffset;
    return chartW - (rightBarIdx - barIndex) * this.barSpacing;
  }

  xToBarIndex(x) {
    const chartW = this.getChartArea().w;
    const activeCandles = this.getActiveCandles();
    const rightBarIdx = activeCandles.length - 1 + this.rightOffset - this.scrollOffset;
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

    for (let i = visRange.start; i <= visRange.end; i++) {
      const c = candles[i];
      if (!c) continue;
      if (c.low < min) min = c.low;
      if (c.high > max) max = c.high;
    }

    // Include open trade SL/TP if present on visible symbol
    if (this.options.showTradeLines) {
      for (const t of this.openTrades) {
        if (t.symbol === this.options.symbol) {
          if (t.entry_price) { min = Math.min(min, t.entry_price); max = Math.max(max, t.entry_price); }
          if (t.sl_price) { min = Math.min(min, t.sl_price); max = Math.max(max, t.sl_price); }
          if (t.tp_price) { min = Math.min(min, t.tp_price); max = Math.max(max, t.tp_price); }
        }
      }
    }

    if (min === Infinity || max === -Infinity || min === max) {
      const last = candles[candles.length - 1]?.close || 100;
      min = last * 0.98;
      max = last * 1.02;
    }

    const padding = (max - min) * 0.08;
    min -= padding;
    max += padding;

    // Apply manual Y offset and zoom
    if (!this.autoScale) {
      const center = (min + max) / 2 + this.priceOffsetY;
      const span = ((max - min) / 2) / this.priceScaleY;
      min = center - span;
      max = center + span;
    }

    return { min, max, range: Math.max(0.000001, max - min) };
  }

  priceToY(price, priceRange, areaH) {
    const safeH = Math.max(20, areaH);
    const safeRange = Math.max(0.000001, priceRange.range);
    if (this.options.scaleMode === 'log') {
      const minLog = Math.log(Math.max(0.000001, priceRange.min));
      const maxLog = Math.log(Math.max(0.000001, priceRange.max));
      const curLog = Math.log(Math.max(0.000001, price));
      const denom = Math.max(0.000001, maxLog - minLog);
      return safeH - ((curLog - minLog) / denom) * safeH;
    }
    return safeH - ((price - priceRange.min) / safeRange) * safeH;
  }

  yToPrice(y, priceRange, areaH) {
    const safeH = Math.max(20, areaH);
    const ratio = Math.max(0, Math.min(1, (safeH - y) / safeH));
    if (this.options.scaleMode === 'log') {
      const minLog = Math.log(Math.max(0.000001, priceRange.min));
      const maxLog = Math.log(Math.max(0.000001, priceRange.max));
      return Math.exp(minLog + ratio * (maxLog - minLog));
    }
    return priceRange.min + ratio * priceRange.range;
  }

  formatPrice(val, minDecimals = null) {
    if (val === null || val === undefined || isNaN(val)) return '--';
    const num = Number(val);
    const abs = Math.abs(num);
    let dec = 2;
    if (abs === 0) dec = 2;
    else if (abs >= 100) dec = 2;
    else if (abs >= 10) dec = 2;
    else if (abs >= 1) dec = 4;
    else if (abs >= 0.01) dec = 4;
    else if (abs >= 0.0001) dec = 5;
    else dec = 8;
    if (minDecimals !== null) dec = Math.max(dec, minDecimals);
    return num.toFixed(dec);
  }

  _findDrawingAt(x, y) {
    const chartArea = this.getChartArea();
    const visRange = this.getVisibleRange();
    const priceRange = this.getPriceRange(visRange);
    const threshold = 8;

    for (let i = this.drawings.length - 1; i >= 0; i--) {
      const d = this.drawings[i];
      if (d.symbol && d.symbol !== this.options.symbol) continue;
      const pts = (d.points || []).map(p => ({
        x: this.barIndexToX(p.barIndex),
        y: this.priceToY(p.price, priceRange, chartArea.h)
      }));

      // Check handle points
      for (let h = 0; h < pts.length; h++) {
        const dx = pts[h].x - x;
        const dy = pts[h].y - y;
        if (dx * dx + dy * dy <= threshold * threshold) {
          return { drawing: d, handleIndex: h };
        }
      }

      // Check lines / bodies
      if (d.toolType === 'trendline' || d.toolType === 'ray' || d.toolType === 'ruler') {
        if (pts.length >= 2) {
          if (this._distanceToSegment(x, y, pts[0].x, pts[0].y, pts[1].x, pts[1].y) <= threshold) {
            return { drawing: d, handleIndex: -1 };
          }
        }
      } else if (d.toolType === 'horizontal' && pts.length >= 1) {
        if (Math.abs(pts[0].y - y) <= threshold) {
          return { drawing: d, handleIndex: -1 };
        }
      } else if (d.toolType === 'vertical' && pts.length >= 1) {
        if (Math.abs(pts[0].x - x) <= threshold) {
          return { drawing: d, handleIndex: -1 };
        }
      } else if ((d.toolType === 'rect' || d.toolType === 'fib' || d.toolType === 'long' || d.toolType === 'short') && pts.length >= 2) {
        const minX = Math.min(pts[0].x, pts[1].x) - 4;
        const maxX = Math.max(pts[0].x, pts[1].x) + 4;
        const minY = Math.min(pts[0].y, pts[1].y) - 4;
        const maxY = Math.max(pts[0].y, pts[1].y) + 4;
        if (x >= minX && x <= maxX && y >= minY && y <= maxY) {
          return { drawing: d, handleIndex: -1 };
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
    if (!this.container) return;
    const rect = this.container.getBoundingClientRect();
    const curW = Math.floor(rect.width || this.container.clientWidth || 0);
    const curH = Math.floor(rect.height || this.container.clientHeight || 0);
    if (curW > 0 && curH > 0 && (curW !== this.width || curH !== this.height || this.canvas.width <= 0)) {
      this.width = Math.max(50, curW);
      this.height = Math.max(50, curH);
      const dpr = window.devicePixelRatio || 1;
      this.canvas.width = Math.floor(this.width * dpr);
      this.canvas.height = Math.floor(this.height * dpr);
      this.canvas.style.width = `${this.width}px`;
      this.canvas.style.height = `${this.height}px`;
      this.ctx.setTransform(1, 0, 0, 1, 0, 0);
      this.ctx.scale(dpr, dpr);
    }

    const ctx = this.ctx;
    const theme = this.options.theme;
    const chartArea = this.getChartArea();
    const activeCandles = this.getActiveCandles();

    // 1. Clear background
    ctx.fillStyle = theme.bgCanvas;
    ctx.fillRect(0, 0, this.width, this.height);

    if (activeCandles.length === 0) {
      this._renderEmptyState();
      return;
    }

    // Determine sub-pane allocations (e.g. RSI, MACD, and custom oscillator scripts)
    const subpanes = this.indicators.filter(ind => ind.enabled && ind.overlay === false);
    if (this.customScriptResults && this.customScriptResults.success && this.customScriptResults.overlay === false) {
      subpanes.push({
        id: 'custom_script_subpane',
        type: 'CUSTOM',
        overlay: false,
        scriptResult: this.customScriptResults
      });
    }
    const subpaneCount = subpanes.length;
    let subpaneH = 0;
    let mainAreaH = Math.max(35, chartArea.h);

    if (subpaneCount > 0) {
      const maxSubTotal = Math.floor(chartArea.h * 0.35);
      subpaneH = Math.min(130, Math.floor(maxSubTotal / subpaneCount));
      if (chartArea.h - subpaneCount * subpaneH < 35) {
        subpaneH = Math.max(0, Math.floor((chartArea.h - 35) / subpaneCount));
      }
      mainAreaH = Math.max(35, chartArea.h - subpaneCount * subpaneH);
    }

    const visRange = this.getVisibleRange();
    const priceRange = this.getPriceRange(visRange);

    // 2. Grid lines
    this._renderGrid(chartArea, mainAreaH, priceRange, visRange, subpaneCount, subpaneH);

    // 3. VPVR (Volume Profile Visible Range) Overlay
    if (this.options.showVpvr) {
      this._renderVPVR(activeCandles, visRange, priceRange, mainAreaH);
    }

    // 4. Orderbook Liquidity Walls Overlay
    if (this.options.showOrderbookWalls && this.orderbook) {
      this._renderOrderbookWalls(priceRange, mainAreaH);
    }

    // 5. Volume bars in lower section of main chart
    if (this.options.showVolume) {
      this._renderVolumeBars(activeCandles, visRange, mainAreaH);
    }

    // 6. Main Price Action (Candles / Hollow / Heikin / Line)
    this._renderPriceAction(activeCandles, visRange, priceRange, mainAreaH);

    // 7. Overlay Indicators (EMA, BB, VWAP, SuperTrend, Pivots)
    this._renderOverlayIndicators(activeCandles, visRange, priceRange, mainAreaH);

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

    // 11. Alerts lines
    this._renderAlertLines(priceRange, mainAreaH);

    // 12. Sub-pane Oscillators (RSI, MACD, etc.)
    if (subpaneCount > 0) {
      this._renderSubpanes(activeCandles, visRange, subpanes, mainAreaH, subpaneH, chartArea.w);
    }

    // 13. Price Scale & Time Scale Labels
    this._renderPriceScale(priceRange, mainAreaH, subpanes, subpaneH);
    this._renderTimeScale(visRange, activeCandles, chartArea.w);

    // 14. Interactive Crosshair & Hover Tooltip
    if (this.crosshair.active) {
      this._renderCrosshair(chartArea, mainAreaH, priceRange, activeCandles);
    }

    // 15. Update Legend Header
    this._updateLegend(activeCandles, visRange);
  }

  _renderEmptyState() {
    const ctx = this.ctx;
    ctx.fillStyle = '#64748b';
    ctx.font = '14px JetBrains Mono, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`Loading chart data for ${this.options.symbol} (${this.options.interval})...`, this.width / 2, this.height / 2);
  }

  _renderGrid(chartArea, mainAreaH, priceRange, visRange, subpaneCount, subpaneH) {
    const ctx = this.ctx;
    const theme = this.options.theme;

    ctx.save();
    ctx.strokeStyle = theme.gridColor;
    ctx.lineWidth = 1;
    ctx.setLineDash([2, 4]);

    // Horizontal Price grid lines
    const steps = 6;
    for (let i = 1; i < steps; i++) {
      const y = Math.floor((mainAreaH / steps) * i);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(chartArea.w, y);
      ctx.stroke();
    }

    // Sub-pane dividing lines
    for (let s = 0; s < subpaneCount; s++) {
      const paneTop = mainAreaH + s * subpaneH;
      ctx.beginPath();
      ctx.moveTo(0, paneTop);
      ctx.lineTo(chartArea.w, paneTop);
      ctx.stroke();
    }

    // Vertical Time grid lines
    const activeCandles = this.getActiveCandles();
    const intervalBars = Math.max(10, Math.floor(100 / this.barSpacing));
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

  _renderVPVR(candles, visRange, priceRange, areaH) {
    const visCandles = candles.slice(visRange.start, visRange.end + 1);
    if (visCandles.length < 5) return;
    const vpvr = IndicatorsEngine.computeVPVR(visCandles, 32);
    if (!vpvr) return;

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
    // Cap bar width to keep it clear of the candle area
    const maxWallW = Math.min(65, Math.floor(chartW * 0.14));

    ctx.save();

    // 1. Collect all candidate walls inside visible price range
    const candidates = [];
    for (const w of (this.orderbook.bidWalls || [])) {
      if (w.price >= priceRange.min && w.price <= priceRange.max) {
        candidates.push({ ...w, type: 'BID', color: '#10b981', bg: 'rgba(16, 185, 129, 0.22)' });
      }
    }
    for (const w of (this.orderbook.askWalls || [])) {
      if (w.price >= priceRange.min && w.price <= priceRange.max) {
        candidates.push({ ...w, type: 'ASK', color: '#ef4444', bg: 'rgba(239, 68, 68, 0.22)' });
      }
    }

    // 2. Cap label count: show top N volume levels only (top 6 largest USD levels)
    candidates.sort((a, b) => (b.usd || 0) - (a.usd || 0));
    const topWalls = candidates.slice(0, 6);

    // 3. Map y-positions and sort vertically for vertical collision avoidance
    const wallsWithY = topWalls.map(w => ({
      ...w,
      y: Math.floor(this.priceToY(w.price, priceRange, areaH))
    })).sort((a, b) => a.y - b.y);

    const renderedLabelYs = [];
    const minLabelSpacing = 16; // Minimum vertical pixel spacing between labels

    for (const w of wallsWithY) {
      if (w.y < 6 || w.y > areaH - 6) continue;
      const wPx = Math.max(12, Math.min(maxWallW, Math.floor(((w.usd || 1000) / 500000) * maxWallW + 15)));

      // Draw subtle liquidity wall bar
      ctx.fillStyle = w.bg;
      ctx.fillRect(0, w.y - 2, wPx, 4);

      // Vertical collision check: skip label text if overlapping or space is too tight
      const overlaps = renderedLabelYs.some(prevY => Math.abs(w.y - prevY) < minLabelSpacing);
      if (!overlaps && chartW > 160) {
        renderedLabelYs.push(w.y);
        ctx.fillStyle = w.color;
        ctx.font = '9px JetBrains Mono, monospace';
        ctx.textAlign = 'left';
        ctx.fillText(`${w.type} $${((w.usd || 0) / 1000).toFixed(0)}k`, wPx + 5, w.y + 3);
      }
    }

    ctx.restore();
  }

  _renderVolumeBars(candles, visRange, areaH) {
    const ctx = this.ctx;
    const volAreaH = Math.min(70, areaH * 0.2);
    let maxVol = 0;
    for (let i = visRange.start; i <= visRange.end; i++) {
      if (candles[i] && candles[i].volume > maxVol) maxVol = candles[i].volume;
    }
    if (maxVol <= 0) return;

    ctx.save();
    for (let i = visRange.start; i <= visRange.end; i++) {
      const c = candles[i];
      if (!c) continue;
      const x = this.barIndexToX(i);
      const vH = (c.volume / maxVol) * volAreaH;
      const isBull = c.close >= c.open;
      ctx.fillStyle = isBull ? 'rgba(16, 185, 129, 0.22)' : 'rgba(239, 68, 68, 0.22)';
      ctx.fillRect(x - this.barWidth / 2, areaH - vH, this.barWidth, vH);
    }
    ctx.restore();
  }

  _renderPriceAction(candles, visRange, priceRange, areaH) {
    const ctx = this.ctx;
    const theme = this.options.theme;
    const type = this.options.chartType;

    // Convert candles if Heikin-Ashi
    let renderBars = candles;
    if (type === 'heikin') {
      renderBars = this._computeHeikinAshi(candles);
    }

    if (type === 'line' || type === 'area') {
      ctx.save();
      ctx.beginPath();
      let firstX = 0;
      for (let i = visRange.start; i <= visRange.end; i++) {
        const c = renderBars[i];
        if (!c) continue;
        const x = this.barIndexToX(i);
        const y = this.priceToY(c.close, priceRange, areaH);
        if (i === visRange.start) {
          firstX = x;
          ctx.moveTo(x, y);
        } else {
          ctx.lineTo(x, y);
        }
      }
      ctx.strokeStyle = '#3b82f6';
      ctx.lineWidth = 2;
      ctx.stroke();

      if (type === 'area') {
        const lastX = this.barIndexToX(visRange.end);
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
      const halfW = Math.max(1.5, this.barWidth / 2);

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

  _renderOverlayIndicators(candles, visRange, priceRange, areaH) {
    const closes = IndicatorsEngine.getCloses(candles);

    for (const ind of this.indicators) {
      if (!ind.enabled || !ind.overlay) continue;
      const params = ind.params || {};

      if (ind.type === 'EMA' || ind.type === 'SMA') {
        const line = ind.type === 'EMA' ? IndicatorsEngine.ema(closes, params.length || 20) : IndicatorsEngine.sma(closes, params.length || 20);
        this._drawLineSeries(line, visRange, priceRange, areaH, params.color || '#3b82f6', params.width || 1.8);
      } else if (ind.type === 'BB') {
        const bb = IndicatorsEngine.bollingerBands(closes, params.length || 20, params.mult || 2.0);
        this._drawLineSeries(bb.middle, visRange, priceRange, areaH, params.color || '#06b6d4', 1.5);
        this._drawLineSeries(bb.upper, visRange, priceRange, areaH, params.color || '#06b6d4', 1.2, true);
        this._drawLineSeries(bb.lower, visRange, priceRange, areaH, params.color || '#06b6d4', 1.2, true);
        this._fillBandSeries(bb.upper, bb.lower, visRange, priceRange, areaH, 'rgba(6, 182, 212, 0.08)');
      } else if (ind.type === 'VWAP') {
        const v = IndicatorsEngine.vwap(candles);
        this._drawLineSeries(v, visRange, priceRange, areaH, params.color || '#ec4899', params.width || 1.8);
      } else if (ind.type === 'SUPERTREND') {
        const st = IndicatorsEngine.supertrend(candles, params.atrPeriod || 10, params.factor || 3.0);
        this._drawSupertrendSeries(st, visRange, priceRange, areaH);
      } else if (ind.type === 'PIVOTS') {
        const pivots = IndicatorsEngine.pivotPoints(candles, params.leftBars || 8, params.rightBars || 8);
        this._drawPivotPoints(pivots, visRange, priceRange, areaH);
      }
    }
  }

  _drawLineSeries(series, visRange, priceRange, areaH, color, width = 1.5, dashed = false) {
    const ctx = this.ctx;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    if (dashed) ctx.setLineDash([4, 4]);

    ctx.beginPath();
    let started = false;
    for (let i = visRange.start; i <= visRange.end; i++) {
      const val = series[i];
      if (val === null || isNaN(val)) {
        started = false;
        continue;
      }
      const x = this.barIndexToX(i);
      const y = this.priceToY(val, priceRange, areaH);
      if (!started) {
        ctx.moveTo(x, y);
        started = true;
      } else {
        ctx.lineTo(x, y);
      }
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
      if (upper[i] === null || lower[i] === null) continue;
      const x = this.barIndexToX(i);
      const y = this.priceToY(upper[i], priceRange, areaH);
      if (!started) { ctx.moveTo(x, y); started = true; }
      else { ctx.lineTo(x, y); }
    }
    for (let i = visRange.end; i >= visRange.start; i--) {
      if (upper[i] === null || lower[i] === null) continue;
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
    ctx.save();
    ctx.lineWidth = 2;
    for (let i = visRange.start + 1; i <= visRange.end; i++) {
      const val = st.supertrend[i];
      const prevVal = st.supertrend[i - 1];
      if (val === null || prevVal === null) continue;
      const dir = st.direction[i];
      ctx.strokeStyle = dir === 1 ? '#10b981' : '#ef4444';
      ctx.beginPath();
      ctx.moveTo(this.barIndexToX(i - 1), this.priceToY(prevVal, priceRange, areaH));
      ctx.lineTo(this.barIndexToX(i), this.priceToY(val, priceRange, areaH));
      ctx.stroke();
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
    const res = this.customScriptResults;
    const ctx = this.ctx;

    // Plots
    for (const p of res.plots) {
      this._drawLineSeries(p.series, visRange, priceRange, areaH, p.color, p.width);
    }

    // Bands
    for (const b of res.bands) {
      this._fillBandSeries(b.upper, b.lower, visRange, priceRange, areaH, b.fill);
    }

    // Horizontal Lines
    for (const h of res.hlines) {
      if (h.value >= priceRange.min && h.value <= priceRange.max) {
        const y = this.priceToY(h.value, priceRange, areaH);
        ctx.save();
        ctx.strokeStyle = h.color;
        ctx.lineWidth = 1.2;
        if (h.dashed) ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(this.getChartArea().w, y);
        ctx.stroke();
        ctx.restore();
      }
    }

    // Shapes / Signals
    for (const shp of res.shapes) {
      ctx.save();
      for (let i = visRange.start; i <= visRange.end; i++) {
        if (shp.conditions[i]) {
          const x = this.barIndexToX(i);
          const c = candles[i];
          const isAbove = shp.location === 'abovebar';
          const y = this.priceToY(isAbove ? c.high : c.low, priceRange, areaH);
          const targetY = isAbove ? y - 16 : y + 16;

          ctx.fillStyle = shp.color;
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

          if (shp.text) {
            ctx.font = '10px JetBrains Mono, monospace';
            ctx.textAlign = 'center';
            ctx.fillText(shp.text, x, isAbove ? targetY - 8 : targetY + 16);
          }
        }
      }
      ctx.restore();
    }
  }

  // --- 9. Vector Drawings Engine ---

  _renderDrawings(priceRange, areaH, candles) {
    const ctx = this.ctx;
    const allDrawings = [...this.drawings];
    if (this.currentDrawing) allDrawings.push(this.currentDrawing);

    for (const d of allDrawings) {
      if (d.symbol && d.symbol !== this.options.symbol) continue;
      this._drawSingleTool(d, priceRange, areaH, candles);
    }
  }

  _drawSingleTool(d, priceRange, areaH, candles) {
    const ctx = this.ctx;
    const style = d.style || {};
    const color = style.color || '#3b82f6';
    const lineWidth = style.lineWidth || 1.8;
    const isSelected = this.selectedDrawing && this.selectedDrawing.id === d.id;

    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = lineWidth;
    ctx.fillStyle = color;

    const pts = (d.points || []).map(p => {
      const x = p.barIndex !== undefined ? this.barIndexToX(p.barIndex) : 0;
      const y = p.price !== undefined ? this.priceToY(p.price, priceRange, areaH) : 0;
      return { x, y, price: p.price, barIndex: p.barIndex };
    });

    if (d.toolType === 'trendline' && pts.length >= 2) {
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      ctx.lineTo(pts[1].x, pts[1].y);
      ctx.stroke();
    } else if (d.toolType === 'ray' && pts.length >= 2) {
      const dx = pts[1].x - pts[0].x;
      const dy = pts[1].y - pts[0].y;
      const factor = 40;
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      ctx.lineTo(pts[0].x + dx * factor, pts[0].y + dy * factor);
      ctx.stroke();
    } else if (d.toolType === 'horizontal' && pts.length >= 1) {
      const y = pts[0].y;
      ctx.setLineDash(style.dashed ? [4, 4] : []);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(this.getChartArea().w, y);
      ctx.stroke();

      // Price Tag
      ctx.font = '10px JetBrains Mono, monospace';
      ctx.fillText(` ${this.formatPrice(pts[0].price)}`, 8, y - 4);
    } else if (d.toolType === 'vertical' && pts.length >= 1) {
      const x = pts[0].x;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, areaH);
      ctx.stroke();
    } else if (d.toolType === 'fib' && pts.length >= 2) {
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
        ctx.lineWidth = 1.2;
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
    } else if (d.toolType === 'rect' && pts.length >= 2) {
      const left = Math.min(pts[0].x, pts[1].x);
      const top = Math.min(pts[0].y, pts[1].y);
      const w = Math.abs(pts[1].x - pts[0].x);
      const h = Math.abs(pts[1].y - pts[0].y);

      ctx.fillStyle = style.fill || 'rgba(59, 130, 246, 0.12)';
      ctx.fillRect(left, top, w, h);
      ctx.strokeRect(left, top, w, h);
    } else if ((d.toolType === 'long' || d.toolType === 'short') && pts.length >= 2) {
      this._drawPositionRiskReward(d, pts, priceRange, areaH);
    } else if (d.toolType === 'ruler' && pts.length >= 2) {
      this._drawRuler(pts);
    } else if (d.toolType === 'brush' && pts.length > 1) {
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) {
        ctx.lineTo(pts[i].x, pts[i].y);
      }
      ctx.stroke();
    } else if (d.toolType === 'text' && pts.length >= 1) {
      ctx.fillStyle = color;
      ctx.font = '12px JetBrains Mono, monospace';
      ctx.fillText(d.text || 'Annotation', pts[0].x, pts[0].y);
    }

    // Render interactive control handles if selected
    if (isSelected) {
      ctx.fillStyle = '#fff';
      ctx.strokeStyle = '#000';
      ctx.lineWidth = 1.5;
      for (const p of pts) {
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
    const isLong = d.toolType === 'long';
    const entryP = pts[0].price;
    const targetP = pts[1].price;
    const stopP = d.stopPrice || (isLong ? entryP - (targetP - entryP) * 0.5 : entryP + (entryP - targetP) * 0.5);

    const x1 = Math.min(pts[0].x, pts[1].x);
    const x2 = Math.max(pts[0].x, pts[1].x) + 40;
    const w = x2 - x1;

    const yEntry = this.priceToY(entryP, priceRange, areaH);
    const yTarget = this.priceToY(targetP, priceRange, areaH);
    const yStop = this.priceToY(stopP, priceRange, areaH);

    const rewardPct = Math.abs((targetP - entryP) / entryP) * 100;
    const riskPct = Math.abs((entryP - stopP) / entryP) * 100;
    const rr = riskPct > 0 ? (rewardPct / riskPct).toFixed(2) : '1.0';

    // Target Box (Green)
    ctx.fillStyle = 'rgba(16, 185, 129, 0.16)';
    ctx.fillRect(x1, Math.min(yEntry, yTarget), w, Math.abs(yTarget - yEntry));
    ctx.strokeStyle = '#10b981';
    ctx.strokeRect(x1, Math.min(yEntry, yTarget), w, Math.abs(yTarget - yEntry));

    // Stop Box (Red)
    ctx.fillStyle = 'rgba(239, 68, 68, 0.16)';
    ctx.fillRect(x1, Math.min(yEntry, yStop), w, Math.abs(yStop - yEntry));
    ctx.strokeStyle = '#ef4444';
    ctx.strokeRect(x1, Math.min(yEntry, yStop), w, Math.abs(yStop - yEntry));

    // Labels
    ctx.font = '10px JetBrains Mono, monospace';
    ctx.fillStyle = '#10b981';
    ctx.fillText(`Target: ${this.formatPrice(targetP)} (+${rewardPct.toFixed(2)}%)`, x1 + 6, yTarget - 4);
    ctx.fillStyle = '#ef4444';
    ctx.fillText(`Stop: ${this.formatPrice(stopP)} (-${riskPct.toFixed(2)}%)`, x1 + 6, yStop + 12);
    ctx.fillStyle = '#3b82f6';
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
    const pctDiff = ((priceDiff) / p1.price) * 100;
    const barsDiff = Math.abs(p2.barIndex - p1.barIndex);

    ctx.fillStyle = '#fff';
    ctx.font = '11px JetBrains Mono, monospace';
    ctx.fillText(`${priceDiff >= 0 ? '+' : ''}${this.formatPrice(priceDiff)} (${pctDiff >= 0 ? '+' : ''}${pctDiff.toFixed(2)}%)`, left + 8, top + 18);
    ctx.fillText(`${barsDiff} bars`, left + 8, top + 32);
  }

  // --- 10. Trade Lines & Alerts ---

  _renderTradeLines(priceRange, areaH) {
    const ctx = this.ctx;
    const chartW = this.getChartArea().w;

    for (const t of this.openTrades) {
      if (t.symbol !== this.options.symbol) continue;

      // Entry
      const yEntry = this.priceToY(t.entry_price, priceRange, areaH);
      ctx.strokeStyle = '#3b82f6';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.moveTo(0, yEntry);
      ctx.lineTo(chartW, yEntry);
      ctx.stroke();

      ctx.fillStyle = '#3b82f6';
      ctx.font = '10px JetBrains Mono, monospace';
      ctx.fillText(`TRADE #${t.id} ${t.side} Entry ${this.formatPrice(t.entry_price)}`, 10, yEntry - 4);

      // Take Profit
      if (t.tp_price) {
        const yTp = this.priceToY(t.tp_price, priceRange, areaH);
        ctx.strokeStyle = '#10b981';
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.moveTo(0, yTp);
        ctx.lineTo(chartW, yTp);
        ctx.stroke();

        ctx.fillStyle = '#10b981';
        ctx.fillText(`TP ${this.formatPrice(t.tp_price)}`, 10, yTp - 4);
      }

      // Stop Loss
      if (t.sl_price) {
        const ySl = this.priceToY(t.sl_price, priceRange, areaH);
        ctx.strokeStyle = '#ef4444';
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.moveTo(0, ySl);
        ctx.lineTo(chartW, ySl);
        ctx.stroke();

        ctx.fillStyle = '#ef4444';
        ctx.fillText(`SL ${this.formatPrice(t.sl_price)}`, 10, ySl - 4);
      }
    }
  }

  _renderAlertLines(priceRange, areaH) {
    const ctx = this.ctx;
    const chartW = this.getChartArea().w;

    for (const a of this.activeAlerts) {
      if (a.symbol !== this.options.symbol || !a.active) continue;
      const y = this.priceToY(a.target_price, priceRange, areaH);
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 1.2;
      ctx.setLineDash([2, 2]);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(chartW, y);
      ctx.stroke();

      ctx.fillStyle = '#f59e0b';
      ctx.font = '9px JetBrains Mono, monospace';
      ctx.fillText(`🔔 ALERT ${this.formatPrice(a.target_price)}`, chartW - 130, y - 4);
    }
  }

  // --- 12. Sub-pane Oscillators ---

  _renderSubpanes(candles, visRange, subpanes, mainAreaH, subpaneH, chartW) {
    const ctx = this.ctx;
    const closes = IndicatorsEngine.getCloses(candles);

    for (let s = 0; s < subpanes.length; s++) {
      const ind = subpanes[s];
      const topY = mainAreaH + s * subpaneH;
      const botY = topY + subpaneH;
      const h = subpaneH;

      ctx.save();
      // Separator Line
      ctx.strokeStyle = '#232936';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, topY);
      ctx.lineTo(chartW, topY);
      ctx.stroke();

      if (ind.type === 'RSI') {
        const rsiVals = IndicatorsEngine.rsi(closes, ind.params?.length || 14);
        const ob = ind.params?.overbought || 70;
        const os = ind.params?.oversold || 30;

        // Reference Lines 70, 50, 30
        const y70 = botY - (ob / 100) * h;
        const y50 = botY - (50 / 100) * h;
        const y30 = botY - (os / 100) * h;

        ctx.strokeStyle = '#334155';
        ctx.setLineDash([3, 3]);
        ctx.strokeRect(0, y70, chartW, 0.1);
        ctx.strokeRect(0, y50, chartW, 0.1);
        ctx.strokeRect(0, y30, chartW, 0.1);

        // RSI Line
        ctx.strokeStyle = ind.params?.color || '#f7931a';
        ctx.lineWidth = 1.8;
        ctx.setLineDash([]);
        ctx.beginPath();
        let started = false;
        for (let i = visRange.start; i <= visRange.end; i++) {
          const val = rsiVals[i];
          if (val === null) continue;
          const x = this.barIndexToX(i);
          const y = botY - (val / 100) * h;
          if (!started) { ctx.moveTo(x, y); started = true; }
          else { ctx.lineTo(x, y); }
        }
        ctx.stroke();

        ctx.fillStyle = '#94a3b8';
        ctx.font = '10px JetBrains Mono, monospace';
        const lastRsi = rsiVals[rsiVals.length - 1];
        ctx.fillText(`RSI (${ind.params?.length || 14}): ${lastRsi ? lastRsi.toFixed(1) : '--'}`, 10, topY + 16);
      } else if (ind.type === 'MACD') {
        const res = IndicatorsEngine.macd(closes, ind.params?.fast || 12, ind.params?.slow || 26, ind.params?.signal || 9);
        let maxVal = 0.0001;
        for (let i = visRange.start; i <= visRange.end; i++) {
          if (res.macd[i]) maxVal = Math.max(maxVal, Math.abs(res.macd[i]));
          if (res.signal[i]) maxVal = Math.max(maxVal, Math.abs(res.signal[i]));
          if (res.hist[i]) maxVal = Math.max(maxVal, Math.abs(res.hist[i]));
        }

        const midY = topY + h / 2;
        // Zero Line
        ctx.strokeStyle = '#334155';
        ctx.beginPath();
        ctx.moveTo(0, midY);
        ctx.lineTo(chartW, midY);
        ctx.stroke();

        // Histogram Bars
        for (let i = visRange.start; i <= visRange.end; i++) {
          const val = res.hist[i];
          if (val === null) continue;
          const x = this.barIndexToX(i);
          const barH = (val / maxVal) * (h / 2);
          ctx.fillStyle = val >= 0 ? '#10b981' : '#ef4444';
          ctx.fillRect(x - 2, midY - barH, 4, barH);
        }

        // MACD line
        ctx.strokeStyle = '#3b82f6';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        for (let i = visRange.start; i <= visRange.end; i++) {
          if (res.macd[i] === null) continue;
          const x = this.barIndexToX(i);
          const y = midY - (res.macd[i] / maxVal) * (h / 2);
          if (i === visRange.start) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();

        // Signal line
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        for (let i = visRange.start; i <= visRange.end; i++) {
          if (res.signal[i] === null) continue;
          const x = this.barIndexToX(i);
          const y = midY - (res.signal[i] / maxVal) * (h / 2);
          if (i === visRange.start) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();

        ctx.fillStyle = '#94a3b8';
        ctx.font = '10px JetBrains Mono, monospace';
      } else if (ind.type === 'CUSTOM' && ind.scriptResult) {
        const res = ind.scriptResult;
        let minVal = Infinity, maxVal = -Infinity;
        for (const p of res.plots) {
          for (let i = visRange.start; i <= visRange.end; i++) {
            const v = p.series[i];
            if (v !== null && !isNaN(v)) {
              if (v < minVal) minVal = v;
              if (v > maxVal) maxVal = v;
            }
          }
        }
        for (const hl of res.hlines) {
          if (hl.value < minVal) minVal = hl.value;
          if (hl.value > maxVal) maxVal = hl.value;
        }
        if (minVal === Infinity || maxVal === -Infinity) { minVal = 0; maxVal = 100; }
        const span = Math.max(0.0001, maxVal - minVal);

        // Reference Horizontal Lines
        for (const hl of res.hlines) {
          const y = botY - ((hl.value - minVal) / span) * h;
          ctx.strokeStyle = hl.color || '#475569';
          ctx.setLineDash(hl.dashed ? [3, 3] : []);
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(chartW, y);
          ctx.stroke();
          ctx.fillStyle = hl.color || '#64748b';
          ctx.font = '9px JetBrains Mono, monospace';
          ctx.fillText(hl.label || String(hl.value), chartW - 42, y - 2);
        }

        // Script Plots
        for (const p of res.plots) {
          ctx.strokeStyle = p.color || '#3b82f6';
          ctx.lineWidth = p.width || 1.8;
          ctx.setLineDash([]);
          ctx.beginPath();
          let started = false;
          for (let i = visRange.start; i <= visRange.end; i++) {
            const val = p.series[i];
            if (val === null || isNaN(val)) continue;
            const x = this.barIndexToX(i);
            const y = botY - ((val - minVal) / span) * h;
            if (!started) { ctx.moveTo(x, y); started = true; }
            else { ctx.lineTo(x, y); }
          }
          ctx.stroke();
        }

        ctx.fillStyle = '#94a3b8';
        ctx.font = '10px JetBrains Mono, monospace';
        const title = res.plots.map(p => p.name).join(' / ') || 'Custom Script';
        ctx.fillText(title, 10, topY + 16);
      }
      ctx.restore();
    }
  }

  // --- 13. Scale Renderers ---

  _renderPriceScale(priceRange, mainAreaH, subpanes, subpaneH) {
    const ctx = this.ctx;
    const chartArea = this.getChartArea();
    const scaleX = chartArea.w;
    const scaleW = chartArea.priceScaleW;

    ctx.save();
    // Background
    ctx.fillStyle = '#0e1219';
    ctx.fillRect(scaleX, 0, scaleW, this.height);

    ctx.strokeStyle = '#232936';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(scaleX, 0);
    ctx.lineTo(scaleX, this.height);
    ctx.stroke();

    // Price Ticks with proper top & bottom padding so labels never clip
    ctx.fillStyle = '#94a3b8';
    ctx.font = '11px JetBrains Mono, monospace';
    ctx.textAlign = 'left';

    const topPadding = 12;
    const botPadding = 16;
    const usableH = mainAreaH - topPadding - botPadding;
    if (usableH > 20) {
      const steps = Math.max(2, Math.min(6, Math.floor(usableH / 30)));
      for (let i = 0; i <= steps; i++) {
        const y = Math.floor(topPadding + (usableH / steps) * i);
        const price = this.yToPrice(y, priceRange, mainAreaH);
        ctx.fillText(this.formatPrice(price), scaleX + 6, y + 4);
      }
    }

    // Latest Candle Price Badge (clamped to remain fully visible inside main area)
    const candles = this.getActiveCandles();
    if (candles.length > 0) {
      const last = candles[candles.length - 1];
      const yCalculated = Math.floor(this.priceToY(last.close, priceRange, mainAreaH));
      const yLast = Math.max(12, Math.min(mainAreaH - 12, yCalculated));
      const isBull = last.close >= last.open;
      ctx.fillStyle = isBull ? '#10b981' : '#ef4444';
      ctx.fillRect(scaleX, yLast - 10, scaleW, 20);

      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 11px JetBrains Mono, monospace';
      ctx.fillText(this.formatPrice(last.close), scaleX + 6, yLast + 4);
    }
    ctx.restore();
  }

  _renderTimeScale(visRange, candles, chartW) {
    const ctx = this.ctx;
    const chartArea = this.getChartArea();
    const timeH = chartArea.timeScaleH;
    const timeY = this.height - timeH;

    ctx.save();
    ctx.fillStyle = '#0e1219';
    ctx.fillRect(0, timeY, this.width, timeH);

    ctx.strokeStyle = '#232936';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, timeY);
    ctx.lineTo(this.width, timeY);
    ctx.stroke();

    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px JetBrains Mono, monospace';
    ctx.textAlign = 'center';

    const intervalBars = Math.max(8, Math.floor(90 / this.barSpacing));
    for (let b = visRange.start; b <= visRange.end; b++) {
      if (b % intervalBars === 0 && candles[b]) {
        const x = this.barIndexToX(b);
        if (x < 15 || x > chartArea.w - 15) continue;
        const dt = new Date(candles[b].time * 1000);
        const timeStr = `${dt.getUTCHours().toString().padStart(2, '0')}:${dt.getUTCMinutes().toString().padStart(2, '0')}`;
        const dateStr = `${dt.getUTCMonth() + 1}/${dt.getUTCDate()}`;
        const labelText = (this.options.interval.includes('d') || this.options.interval.includes('w')) ? dateStr : timeStr;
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

      // Price Tag on Scale
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(chartArea.w, ch.y - 10, chartArea.priceScaleW, 20);
      ctx.fillStyle = '#f8fafc';
      ctx.font = '11px JetBrains Mono, monospace';
      ctx.textAlign = 'left';
      ctx.fillText(this.formatPrice(ch.price), chartArea.w + 6, ch.y + 4);
    }

    // Time Tag on Bottom Scale
    if (ch.x >= 0 && ch.x <= chartArea.w && ch.time > 0) {
      const dt = new Date(ch.time * 1000);
      const str = `${dt.getUTCFullYear()}-${(dt.getUTCMonth() + 1).toString().padStart(2, '0')}-${dt.getUTCDate().toString().padStart(2, '0')} ${dt.getUTCHours().toString().padStart(2, '0')}:${dt.getUTCMinutes().toString().padStart(2, '0')}`;
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(ch.x - 65, this.height - chartArea.timeScaleH, 130, chartArea.timeScaleH);
      ctx.fillStyle = '#f8fafc';
      ctx.font = '10px JetBrains Mono, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(str, ch.x, this.height - 8);
    }

    ctx.restore();
  }

  _updateLegend(candles, visRange) {
    let bar = candles[candles.length - 1];
    if (this.crosshair.active && this.crosshair.barIndex >= 0 && candles[this.crosshair.barIndex]) {
      bar = candles[this.crosshair.barIndex];
    }
    if (!bar) return;

    const isBull = bar.close >= bar.open;
    const diff = bar.close - bar.open;
    const diffPct = bar.open ? ((diff / bar.open) * 100).toFixed(2) : '0.00';
    const colorCls = isBull ? 'bull' : 'bear';

    this.legendEl.innerHTML = `
      <span class="legend-symbol">${this.options.symbol}</span>
      <span class="legend-tf">${this.options.interval}</span>
      <span class="legend-ohlc">O: <b>${this.formatPrice(bar.open)}</b></span>
      <span class="legend-ohlc">H: <b>${this.formatPrice(bar.high)}</b></span>
      <span class="legend-ohlc">L: <b>${this.formatPrice(bar.low)}</b></span>
      <span class="legend-ohlc">C: <b class="${colorCls}">${this.formatPrice(bar.close)}</b></span>
      <span class="legend-diff ${colorCls}">${diff >= 0 ? '+' : ''}${this.formatPrice(diff)} (${diffPct}%)</span>
    `;
  }

  // --- Interaction & Event Handling ---

  _attachEvents() {
    this.canvas.addEventListener('mousedown', this._onMouseDown.bind(this));
    window.addEventListener('mousemove', this._onMouseMove.bind(this));
    window.addEventListener('mouseup', this._onMouseUp.bind(this));
    this.canvas.addEventListener('wheel', this._onWheel.bind(this), { passive: false });
    this.canvas.addEventListener('dblclick', this._onDoubleClick.bind(this));

    // Touch support for mobile & tablet
    this.canvas.addEventListener('touchstart', this._onTouchStart.bind(this), { passive: false });
    window.addEventListener('touchmove', this._onTouchMove.bind(this), { passive: false });
    window.addEventListener('touchend', this._onTouchEnd.bind(this), { passive: false });
  }

  _onMouseDown(e) {
    const rect = this.canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const chartArea = this.getChartArea();
    const visRange = this.getVisibleRange();
    const priceRange = this.getPriceRange(visRange);

    // 1. Click on Price Scale -> drag to zoom vertically
    if (x > chartArea.w) {
      this.isDraggingScaleY = true;
      this.dragStart = { y, priceScaleY: this.priceScaleY, priceOffsetY: this.priceOffsetY };
      return;
    }

    // 2. Click on Time Scale -> drag to zoom horizontally
    if (y > chartArea.h) {
      this.isDraggingScaleX = true;
      this.dragStart = { x, barSpacing: this.barSpacing };
      return;
    }

    // 3. Drawing Tool in progress
    if (this.activeTool !== 'cursor') {
      if (this.waitingForSecondClick && this.currentDrawing) {
        const barIdx = this.xToBarIndex(x);
        const price = this.yToPrice(y, priceRange, chartArea.h);
        this.currentDrawing.points[1] = { barIndex: barIdx, price };
        this.drawings.push(this.currentDrawing);
        this.selectedDrawing = this.currentDrawing;
        if (this.onDrawingsUpdated) this.onDrawingsUpdated(this.drawings);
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
    const hit = this._findDrawingAt(x, y);
    if (hit) {
      this.selectedDrawing = hit.drawing;
      this.draggedHandle = hit.handleIndex;
      this.isDraggingDrawing = true;
      this.dragStart = {
        x,
        y,
        startPoints: JSON.parse(JSON.stringify(hit.drawing.points || [])),
        startBarIdx: this.xToBarIndex(x),
        startPrice: this.yToPrice(y, priceRange, chartArea.h)
      };
      this.render();
      return;
    } else if (this.selectedDrawing) {
      this.selectedDrawing = null;
      this.render();
    }

    // 4. Default cursor -> Pan Chart
    this.isDragging = true;
    this.dragStart = {
      x,
      y,
      scrollOffset: this.scrollOffset,
      priceOffsetY: this.priceOffsetY
    };
  }

  _onMouseMove(e) {
    const rect = this.canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const chartArea = this.getChartArea();
    const visRange = this.getVisibleRange();
    const priceRange = this.getPriceRange(visRange);
    const candles = this.getActiveCandles();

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

    // Dragging Drawing Handle or Whole Drawing
    if (this.isDraggingDrawing && this.selectedDrawing) {
      const curBarIdx = this.xToBarIndex(x);
      const curPrice = this.yToPrice(y, priceRange, chartArea.h);
      if (this.draggedHandle >= 0 && this.selectedDrawing.points[this.draggedHandle]) {
        this.selectedDrawing.points[this.draggedHandle].barIndex = curBarIdx;
        this.selectedDrawing.points[this.draggedHandle].price = curPrice;
      } else if (this.dragStart && this.dragStart.startPoints) {
        const deltaBar = curBarIdx - this.dragStart.startBarIdx;
        const deltaPrice = curPrice - this.dragStart.startPrice;
        for (let i = 0; i < this.selectedDrawing.points.length; i++) {
          const sp = this.dragStart.startPoints[i];
          if (sp) {
            this.selectedDrawing.points[i].barIndex = (sp.barIndex || 0) + deltaBar;
            this.selectedDrawing.points[i].price = (sp.price || 0) + deltaPrice;
          }
        }
      }
      this.render();
      return;
    }

    // Pan Chart Dragging
    if (this.isDragging) {
      const dx = x - this.dragStart.x;
      const dy = y - this.dragStart.y;
      const barsDelta = Math.round(dx / this.barSpacing);
      this.scrollOffset = this.dragStart.scrollOffset + barsDelta;

      if (!this.autoScale) {
        const pricePerPx = priceRange.range / chartArea.h;
        this.priceOffsetY = this.dragStart.priceOffsetY + dy * pricePerPx;
      }
      this.render();
      return;
    }

    // Active tool interactive preview
    if (this.currentDrawing && this.currentDrawing.points.length >= 1) {
      const barIdx = this.xToBarIndex(x);
      const price = this.yToPrice(y, priceRange, chartArea.h);
      if (this.currentDrawing.toolType === 'brush') {
        this.currentDrawing.points.push({ barIndex: barIdx, price });
      } else {
        this.currentDrawing.points[1] = { barIndex: barIdx, price };
      }
      this.render();
      return;
    }

    // Normal Crosshair update
    if (x >= 0 && x <= chartArea.w && y >= 0 && y <= this.height) {
      const barIdx = this.xToBarIndex(x);
      let targetPrice = this.yToPrice(y, priceRange, chartArea.h);
      let targetTime = candles[barIdx]?.time || 0;

      // Magnet mode snap
      if (this.options.magnetMode && candles[barIdx]) {
        const c = candles[barIdx];
        const levels = [c.open, c.high, c.low, c.close];
        let closest = levels[0];
        let minDist = Math.abs(closest - targetPrice);
        for (const l of levels) {
          if (Math.abs(l - targetPrice) < minDist) {
            minDist = Math.abs(l - targetPrice);
            closest = l;
          }
        }
        targetPrice = closest;
      }

      this.crosshair = {
        active: true,
        x,
        y,
        barIndex: barIdx,
        price: targetPrice,
        time: targetTime
      };

      if (this.onCrosshairSync) {
        this.onCrosshairSync(this, this.crosshair);
      }
      this.render();
    } else {
      if (this.crosshair.active) {
        this.crosshair.active = false;
        this.render();
      }
    }
  }

  _onMouseUp() {
    this.isDragging = false;
    this.isDraggingScaleY = false;
    this.isDraggingScaleX = false;

    if (this.isDraggingDrawing) {
      this.isDraggingDrawing = false;
      this.draggedHandle = null;
      if (this.onDrawingsUpdated) {
        this.onDrawingsUpdated(this.drawings);
      }
      this.render();
      return;
    }

    if (this.currentDrawing && this.currentDrawing.points.length >= 2) {
      const p0 = this.currentDrawing.points[0];
      const p1 = this.currentDrawing.points[1];
      const x0 = this.barIndexToX(p0.barIndex);
      const chartArea = this.getChartArea();
      const visRange = this.getVisibleRange();
      const priceRange = this.getPriceRange(visRange);
      const y0 = this.priceToY(p0.price, priceRange, chartArea.h);
      const x1 = this.barIndexToX(p1.barIndex);
      const y1 = this.priceToY(p1.price, priceRange, chartArea.h);

      if (Math.hypot(x1 - x0, y1 - y0) < 6 && !this.waitingForSecondClick) {
        this.waitingForSecondClick = true;
        return;
      }

      this.drawings.push(this.currentDrawing);
      this.selectedDrawing = this.currentDrawing;
      if (this.onDrawingsUpdated) {
        this.onDrawingsUpdated(this.drawings);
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
    const zoomFactor = e.deltaY < 0 ? 1.15 : 0.85;
    this.barSpacing = Math.max(2.5, Math.min(60, this.barSpacing * zoomFactor));
    this.barWidth = Math.max(1.5, Math.floor(this.barSpacing * 0.7));
    this.render();
  }

  _onDoubleClick(e) {
    // Reset Auto-scale and Pan
    this.autoScale = true;
    this.priceScaleY = 1.0;
    this.priceOffsetY = 0.0;
    this.scrollOffset = 0;
    this.render();
  }

  _handleDrawingToolMouseDown(x, y) {
    const chartArea = this.getChartArea();
    const visRange = this.getVisibleRange();
    const priceRange = this.getPriceRange(visRange);
    const barIdx = this.xToBarIndex(x);
    const price = this.yToPrice(y, priceRange, chartArea.h);

    const tool = this.activeTool;
    const newId = `drw_${Date.now()}`;

    if (tool === 'horizontal' || tool === 'vertical') {
      const d = {
        id: newId,
        symbol: this.options.symbol,
        toolType: tool,
        points: [{ barIndex: barIdx, price }],
        style: { color: '#3b82f6', lineWidth: 1.8 }
      };
      this.drawings.push(d);
      this.selectedDrawing = d;
      if (this.onDrawingsUpdated) this.onDrawingsUpdated(this.drawings);
      this.activeTool = 'cursor';
      if (this.onToolReset) this.onToolReset();
      this.render();
    } else if (tool === 'text') {
      const textVal = prompt('Enter annotation text:', 'Note');
      if (textVal) {
        const d = {
          id: newId,
          symbol: this.options.symbol,
          toolType: 'text',
          text: textVal,
          points: [{ barIndex: barIdx, price }],
          style: { color: '#f8fafc', lineWidth: 1.5 }
        };
        this.drawings.push(d);
        this.selectedDrawing = d;
        if (this.onDrawingsUpdated) this.onDrawingsUpdated(this.drawings);
      }
      this.activeTool = 'cursor';
      if (this.onToolReset) this.onToolReset();
      this.render();
    } else {
      this.currentDrawing = {
        id: newId,
        symbol: this.options.symbol,
        toolType: tool,
        points: [{ barIndex: barIdx, price }, { barIndex: barIdx, price }],
        style: { color: '#3b82f6', lineWidth: 1.8 }
      };
    }
  }

  deleteSelectedDrawing() {
    if (!this.selectedDrawing) return false;
    const id = this.selectedDrawing.id;
    this.drawings = this.drawings.filter(d => d.id !== id);
    this.selectedDrawing = null;
    if (this.onDrawingsUpdated) this.onDrawingsUpdated(this.drawings);
    this.render();
    return true;
  }

  _onTouchStart(e) {
    if (!e.touches || e.touches.length === 0) return;
    if (e.touches.length === 2) {
      e.preventDefault();
      const t1 = e.touches[0];
      const t2 = e.touches[1];
      this._pinchDist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
      this._pinchSpacing = this.barSpacing;
      return;
    }
    const touch = e.touches[0];
    this._onMouseDown({
      clientX: touch.clientX,
      clientY: touch.clientY,
      preventDefault: () => e.preventDefault()
    });
  }

  _onTouchMove(e) {
    if (!e.touches || e.touches.length === 0) return;
    if (e.touches.length === 2 && this._pinchDist) {
      e.preventDefault();
      const t1 = e.touches[0];
      const t2 = e.touches[1];
      const curDist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
      const ratio = curDist / (this._pinchDist || 1);
      this.barSpacing = Math.max(2.5, Math.min(60, this._pinchSpacing * ratio));
      this.barWidth = Math.max(1.5, Math.floor(this.barSpacing * 0.7));
      this.render();
      return;
    }
    const touch = e.touches[0];
    this._onMouseMove({
      clientX: touch.clientX,
      clientY: touch.clientY
    });
  }

  _onTouchEnd(e) {
    this._pinchDist = null;
    this._onMouseUp();
  }

  // --- Bar Replay Controls ---

  enterReplay() {
    this.replayMode = true;
    this.replayIndex = Math.max(20, Math.floor(this.candles.length * 0.6));
    this.replayBanner.classList.remove('hidden');
    this._updateReplayBanner();
    this.render();
  }

  exitReplay() {
    this.replayMode = false;
    this.replayIndex = -1;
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
