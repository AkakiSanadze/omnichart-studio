/**
 * OmniChart Studio - Pro Features Extension Module
 * Houses advanced pro modules without bloating the core app/chart engines:
 * - Full Backup & Restore Manager
 * - Smart Alerts 2.0 (Indicator, Drawing, Script Conditions & Browser Notifications)
 * - Crypto Derivatives Metrics (Funding Rate, Open Interest, Long/Short Ratio)
 * - Strategy Tester Pro (Optimizer, Sharpe/Sortino, Trade Markers on Chart, CSV Export)
 * - Multi-Symbol Market Screener
 * - Trading Journal & Calendar Heatmap
 * - Timezone Selector & Ctrl+K Command Palette
 */

(function () {
  'use strict';

  function safeSetItem(key, val) {
    if (OmniProFeatures.app && typeof OmniProFeatures.app.safeSetItem === 'function') {
      return OmniProFeatures.app.safeSetItem(key, val);
    }
    try { localStorage.setItem(key, val); } catch (_) {}
  }

  function safeGetJSON(key, fallback) {
    if (OmniProFeatures.app && typeof OmniProFeatures.app.safeGetJSON === 'function') {
      return OmniProFeatures.app.safeGetJSON(key, fallback);
    }
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (_) {
      return fallback;
    }
  }

  const OmniProFeatures = {
    app: null,
    _initialized: false,

    esc(s) {
      if (this.app && typeof this.app.escapeHtml === 'function') {
        return this.app.escapeHtml(s);
      }
      return String(s ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    },

    formatPx(val) {
      const n = Number(val);
      if (!Number.isFinite(n)) return '--';
      if (this.app && typeof this.app.formatPrice === 'function') {
        return this.app.formatPrice(n);
      }
      const abs = Math.abs(n);
      if (abs >= 1000) return n.toFixed(2);
      if (abs >= 1) return n.toFixed(3);
      if (abs >= 0.01) return n.toFixed(4);
      if (abs >= 0.0001) return n.toFixed(5);
      if (abs >= 1e-5) return n.toFixed(8);
      return n.toFixed(10);
    },

    formatSymbolPrice(sym, val) {
      const s = String(sym || '').toUpperCase();
      if (/^(POLY|PM|KALSHI|KL):/.test(s)) {
        const n = Number(val);
        return Number.isFinite(n) ? `${n.toFixed(1)}%` : '--';
      }
      const pStr = this.formatPx(val);
      if (pStr === '--') return '--';
      if (s.endsWith('.L')) return `${pStr}p`;
      if (s.endsWith('=X')) {
        const quote = s.slice(3, 6);
        if (quote === 'GEL') return `₾${pStr}`;
        if (quote === 'EUR') return `€${pStr}`;
        if (quote === 'GBP') return `£${pStr}`;
        if (quote === 'JPY') return `¥${pStr}`;
        return pStr;
      }
      return `$${pStr}`;
    },

    init(app) {
      if (app) this.app = app;
      if (this._initialized) return;
      this._initialized = true;
      this.setupBackupRestore();
      this.setupSmartAlerts();
      this.setupMarketScreener();
      this.setupPredictionMarkets();
      this.setupTradingJournal();
      this.setupCommandPalette();
      this.setupTimezoneAndTools();
    },

    // --- 1. Backup & Restore Manager ---
    setupBackupRestore() {
      const btnExport = document.getElementById('btn-export-backup');
      const btnImportTrigger = document.getElementById('btn-import-backup');
      const fileInput = document.getElementById('input-restore-backup');

      if (btnExport) {
        btnExport.addEventListener('click', async () => {
          try {
            btnExport.disabled = true;
            btnExport.textContent = '⏳ Exporting...';
            const resp = await this.app.apiFetch('/api/backup');
            if (!resp.ok) throw new Error(`Backup failed: ${resp.status}`);
            const data = await resp.json();
            const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            const dateStr = new Date().toISOString().slice(0, 10);
            a.href = url;
            a.download = `omnichart_backup_${dateStr}.json`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
            this.app.showToast('Backup JSON downloaded successfully!', 'success');
          } catch (e) {
            console.error('Export backup error:', e);
            this.app.showToast(`Export failed: ${e.message}`, 'error');
          } finally {
            btnExport.disabled = false;
            btnExport.textContent = '📦 Backup JSON';
          }
        });
      }

      if (btnImportTrigger && fileInput) {
        btnImportTrigger.addEventListener('click', () => {
          this.app?.closeStudioDrawer?.(true);
          fileInput.value = '';
          fileInput.click();
        });

        fileInput.addEventListener('change', async (e) => {
          const file = e.target.files && e.target.files[0];
          if (!file) return;

          if (file.size > 25 * 1024 * 1024) {
            this.app?.showToast?.('Backup file is too large (max 25MB)', 'error');
            return;
          }

          if (!confirm('აღვადგინოთ სარეზერვო ასლი? მიმდინარე Workspaces, Drawings, Trades და პარამეტრები ჩანაცვლდება.')) {
            return;
          }

          try {
            btnImportTrigger.disabled = true;
            btnImportTrigger.textContent = '⏳ Restoring...';
            const text = await file.text();
            let parsed;
            try {
              parsed = JSON.parse(text);
            } catch (err) {
              throw new Error('Invalid JSON file format');
            }

            if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
              throw new Error('Backup file must contain a JSON object');
            }

            const resp = await this.app.apiFetch('/api/restore', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(parsed)
            });

            if (!resp.ok) {
              const errBody = await resp.json().catch(() => ({}));
              throw new Error(errBody.error || `Restore HTTP error ${resp.status}`);
            }

            const res = await resp.json();
            const counts = res.restored || {};
            const summary = `Workspaces: ${counts.workspaces || 0}, Drawings: ${counts.drawings || 0}, Trades: ${counts.trades || 0}`;

            // Reload all studio UI components
            await this.app.loadWatchlist();
            await this.app.loadTrades();
            await this.app.loadAlerts();
            await this.app.loadWorkspaces();
            this.app.reloadActivePane();
            this.renderJournal?.();
            window.OmniVeniceAI?.renderPromptChips?.();
            this.updateCompareBadge?.();

            this.app.playAudioPing('order');
            this.app.showToast(`Restore completed! (${summary})`, 'success', 3500);
          } catch (err) {
            console.error('Restore error:', err);
            this.app.showToast(`Restore failed: ${err.message}`, 'error', 4000);
          } finally {
            btnImportTrigger.disabled = false;
            btnImportTrigger.textContent = '📥 Restore JSON';
          }
        });
      }
    },

    // --- 2. Smart Alerts 2.0 & Browser Notifications ---
    setupSmartAlerts() {
      const btnNotif = document.getElementById('btn-request-browser-notify');
      const notifyStatus = document.getElementById('browser-notify-status');
      const btnTestSound = document.getElementById('btn-test-alert-sound');
      const btnClearHistory = document.getElementById('btn-clear-alert-history');

      if (btnTestSound) {
        btnTestSound.addEventListener('click', () => {
          if (this.app && typeof this.app.playAudioPing === 'function') {
            this.app.playAudioPing('alert');
            this.app.showToast('🔊 ალერტის ხმა შემოწმებულია', 'info', 1800);
          }
        });
      }

      if (btnClearHistory) {
        btnClearHistory.addEventListener('click', () => {
          localStorage.removeItem('ocs.alert_history');
          this.renderAlertHistory();
          if (this.app && typeof this.app.showToast === 'function') {
            this.app.showToast('ალერტების ისტორია გასუფთავდა', 'info', 1500);
          }
        });
      }

      if (btnNotif && typeof Notification === 'undefined') {
        btnNotif.textContent = '🔕 Notifications Unsupported';
        btnNotif.disabled = true;
        if (notifyStatus) {
          notifyStatus.textContent = 'Not supported in this browser';
          notifyStatus.style.color = '#94a3b8';
        }
      } else if (btnNotif && typeof Notification !== 'undefined') {
        const updateNotifBtn = () => {
          if (Notification.permission === 'granted') {
            btnNotif.textContent = '🔔 Notifications Active';
            btnNotif.classList.remove('btn-ghost');
            btnNotif.classList.add('btn-primary-soft');
            btnNotif.style.opacity = '0.9';
            if (notifyStatus) {
              notifyStatus.textContent = 'Active (Sound + Notification)';
              notifyStatus.style.color = '#10b981';
            }
          } else if (Notification.permission === 'denied') {
            btnNotif.textContent = '🔕 Notifications Blocked';
            btnNotif.disabled = true;
            if (notifyStatus) {
              notifyStatus.textContent = 'Blocked in browser settings';
              notifyStatus.style.color = '#ef4444';
            }
          } else {
            btnNotif.textContent = '🔔 Enable Desktop Notifications';
            btnNotif.disabled = false;
            if (notifyStatus) {
              notifyStatus.textContent = 'Standard Audio Beep';
              notifyStatus.style.color = '#94a3b8';
            }
          }
        };

        updateNotifBtn();

        btnNotif.addEventListener('click', async () => {
          try {
            const perm = await Notification.requestPermission();
            updateNotifBtn();
            if (perm === 'granted') {
              this.app.showToast('ნოთიფიკაციები წარმატებით გააქტიურდა!', 'success');
              try {
                if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
                  const reg = await navigator.serviceWorker.ready;
                  await reg.showNotification('OmniChart Studio', {
                    body: 'შეტყობინებები ჩართულია ფასის და ინდიკატორების ალერტებისთვის.',
                    icon: 'icons/icon-192.png'
                  });
                } else {
                  new Notification('OmniChart Studio', {
                    body: 'შეტყობინებები ჩართულია ფასის და ინდიკატორების ალერტებისთვის.',
                    icon: 'icons/icon-192.png'
                  });
                }
              } catch (e) {}
            } else if (perm === 'denied') {
              this.app.showToast('ნოთიფიკაციები დაბლოკილია ბრაუზერის პარამეტრებში', 'warn');
            }
          } catch (e) {
            console.error('Notification request error:', e);
          }
        });
      }

      // Dialog condition changes: dynamic placeholders & inputs
      const condSelect = document.getElementById('alert-condition');
      const priceLabel = document.getElementById('alert-price-label');
      const priceInput = document.getElementById('alert-price');
      const priceField = document.getElementById('field-alert-price');
      const tfField = document.getElementById('field-alert-tf');
      const tfSelect = document.getElementById('alert-timeframe');
      const repeatSelect = document.getElementById('alert-repeat-mode');

      if (condSelect && priceLabel && priceInput) {
        let prevWasApex = false;
        condSelect.addEventListener('change', () => {
          const val = condSelect.value;
          const isPriceCond = val === 'PRICE_CROSS' || val.startsWith('CROSS_') || val === 'DRAWING_CROSS';
          const isApexCond = val.startsWith('APEX_');

          if (tfField) {
            tfField.style.display = !isPriceCond && val !== 'SCRIPT_ALERT' ? '' : 'none';
            if (tfSelect && this.app.state) {
              const activePane = this.app.state.panes[this.app.state.activeSlotIndex];
              if (activePane?.options?.interval) {
                const matchOpt = Array.from(tfSelect.options).find(o => o.value.toLowerCase() === String(activePane.options.interval).toLowerCase());
                if (matchOpt) tfSelect.value = matchOpt.value;
              }
            }
          }
          if (priceField) {
            priceField.style.display = isApexCond ? 'none' : '';
          }
          if (repeatSelect) {
            if (isApexCond) repeatSelect.value = 'REPEAT';
            else if (prevWasApex) repeatSelect.value = 'ONCE';
          }
          prevWasApex = isApexCond;

          if (val === 'RSI_ABOVE') {
            priceLabel.textContent = 'RSI Overbought დონე (≥)';
            priceInput.value = '70';
            priceInput.placeholder = 'მაგ. 70';
          } else if (val === 'RSI_BELOW') {
            priceLabel.textContent = 'RSI Oversold დონე (≤)';
            priceInput.value = '30';
            priceInput.placeholder = 'მაგ. 30';
          } else if (isPriceCond) {
            priceLabel.textContent = 'სამიზნე ფასი ($)';
            const activePane = this.app.state ? this.app.state.panes[this.app.state.activeSlotIndex] : null;
            const lastCandle = activePane?.candles[activePane.candles.length - 1];
            if (lastCandle && (!priceInput.value || priceInput.value === '0' || priceInput.value === '70' || priceInput.value === '30')) {
              priceInput.value = this.formatPx(lastCandle.close);
            }
            priceInput.placeholder = 'სამიზნე ფასი ($)';
          } else {
            priceLabel.textContent = 'დამატებითი ფილტრის ფასი ($) / არააუცილებელი';
            priceInput.value = '0';
            priceInput.placeholder = '0 (ავტომატური ინდიკატორის სიგნალი)';
          }
        });
      }

      this.renderAlertHistory();
    },

    logTriggeredAlert(alert, message) {
      try {
        let history = safeGetJSON('ocs.alert_history', []);
        history.unshift({
          id: alert.id,
          symbol: alert.symbol,
          condition: alert.condition,
          message: message || alert.message || '',
          triggeredAt: new Date().toLocaleTimeString(),
          time: Date.now()
        });
        if (history.length > 50) history = history.slice(0, 50);
        safeSetItem('ocs.alert_history', JSON.stringify(history));
        this.renderAlertHistory();
      } catch (e) {
        console.error('Failed to log alert history:', e);
      }
    },

    renderAlertHistory() {
      const container = document.getElementById('alerts-history-container');
      if (!container) return;
      try {
        const history = safeGetJSON('ocs.alert_history', []);
        if (history.length === 0) {
          container.innerHTML = '<div style="padding: 0.75rem 1rem; color: var(--text-muted); font-size: 0.75rem; text-align: center;">No triggered alerts yet.</div>';
          return;
        }
        const esc = this.esc.bind(this);
        container.innerHTML = history.slice(0, 20).map(h => `
          <div class="wl-item" style="padding: 6px 8px; font-size: 0.75rem; border-left: 2px solid #f59e0b; margin-bottom: 4px; background: var(--bg-card);">
            <div style="flex: 1; overflow: hidden; text-overflow: ellipsis;">
              <div style="display: flex; justify-content: space-between; align-items: center;">
                <span style="font-weight: 700; color: #f59e0b;">${esc(h.symbol)}</span>
                <span style="color: var(--text-muted); font-size: 0.68rem;">${esc(h.triggeredAt)}</span>
              </div>
              <div style="color: var(--text-main); font-size: 0.72rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; margin-top: 2px;">
                ${esc(h.message || h.condition)}
              </div>
            </div>
          </div>
        `).join('');
      } catch (e) {
        console.error('Error rendering alert history:', e);
      }
    },

    // --- 2b. Buffett Value Screener Helpers ---
    isBuffettScreenerPreset(preset) {
      return [
        'BUFFETT_MOS', 'BUFFETT_UNDERVALUED', 'BUFFETT_FAIR', 'BUFFETT_OVER',
        'BUFFETT_TRAP', 'BUFFETT_DISCOUNT', 'BUFFETT_WIDE_MOAT'
      ].includes(String(preset || '').toUpperCase());
    },

    /**
     * Build a compact Buffett ("Intelligent Investor") valuation entry for a screener row.
     * Uses the exact same engine as the chart overlay (Intrinsic Value + Margin of Safety).
     */
    buildScreenerBuffettEntry(candles, fundamentalsData) {
      if (!Array.isArray(candles) || candles.length < 5) return null;
      const src = fundamentalsData;
      if (!src || src.ok === false || src.isEquity === false) return null;
      if (!src.current && !(Array.isArray(src.points) && src.points.length > 0)) return null;
      if (typeof IndicatorsEngine === 'undefined' || typeof IndicatorsEngine.calculateBuffettValueOverlay !== 'function') return null;

      let res = null;
      try {
        res = IndicatorsEngine.calculateBuffettValueOverlay(candles, {
          model: 'adaptive',
          marginOfSafetyPct: 25,
          overvaluedPct: 35,
          requireQualityGuard: false,
          requireTechConfirm: false,
          showZones: false,
          showHud: false
        }, src);
      } catch (_) {
        return null;
      }
      if (!res || !res.hasData || !res.summary) return null;

      const s = res.summary;
      const num = (v) => (v !== null && v !== undefined && Number.isFinite(Number(v))) ? Number(v) : null;
      return {
        symbol: String(src.symbol || '').toUpperCase(),
        verdict: String(s.verdict || 'FAIR VALUE').toUpperCase(),
        discountPct: num(s.discountPct),
        fairValue: num(s.activeFairValue),
        mosTarget: num(s.activeMosTarget),
        overvaluedTarget: num(s.activeOvervaluedTarget),
        moatScore: num(s.moatScore),
        piotroskiFScore: num(s.piotroskiFScore),
        qualityOk: s.qualityOk !== false,
        currency: res.currency || src.currency || 'USD',
        stale: Boolean(src.stale),
        source: src.source || ''
      };
    },

    matchScreenerBuffettPreset(entry, preset) {
      if (!entry) return false;
      const verdict = String(entry.verdict || '').toUpperCase();
      const discount = Number(entry.discountPct);
      const hasDiscount = Number.isFinite(discount);
      const moat = Number(entry.moatScore);
      const fScore = Number(entry.piotroskiFScore);
      switch (String(preset || '').toUpperCase()) {
        case 'BUFFETT_MOS':
          return verdict === 'STRONG BUY (MOS)';
        case 'BUFFETT_UNDERVALUED':
          return verdict === 'STRONG BUY (MOS)' || verdict === 'UNDERVALUED';
        case 'BUFFETT_FAIR':
          return verdict === 'FAIR VALUE';
        case 'BUFFETT_OVER':
          return verdict === 'OVERVALUED' || verdict === 'SLIGHTLY EXPENSIVE';
        case 'BUFFETT_TRAP':
          return verdict === 'VALUE TRAP RISK';
        case 'BUFFETT_DISCOUNT':
          return hasDiscount && discount >= 25;
        case 'BUFFETT_WIDE_MOAT':
          return Number.isFinite(moat) && moat >= 70 && Number.isFinite(fScore) && fScore >= 7;
        default:
          return false;
      }
    },

    // --- 3. Multi-Symbol Market Screener ---
    setupMarketScreener() {
      const btnScan = document.getElementById('btn-scan-market');
      const catSelect = document.getElementById('screener-category');
      const filterSelect = document.getElementById('screener-filter-preset');
      const tfSelect = document.getElementById('screener-timeframe');
      const statusText = document.getElementById('screener-status-text');
      const tbody = document.getElementById('tbody-market-screener');

      if (!btnScan || !tbody) return;

      const DEFAULT_POOLS = {
        CRYPTO: ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'BNBUSDT', 'XRPUSDT', 'ADAUSDT', 'DOGEUSDT', 'AVAXUSDT', 'LINKUSDT', 'NEARUSDT', 'SUIUSDT', 'ATOMUSDT'],
        STOCKS: [
          'BGEO.L', 'TBCG.L', 'CGEO.L',
          'SPY', 'QQQ', 'NVDA', 'AAPL', 'TSLA', 'MSFT',
          'AMZN', 'GOOGL', 'META', 'BRK-B', 'LLY', 'AVGO', 'JPM', 'V', 'WMT', 'MA', 'XOM',
          'UNH', 'COST', 'HD', 'PG', 'NFLX', 'AMD', 'ORCL', 'CRM', 'PLTR',
          'BABA', 'PDD', 'BIDU', 'JD', 'TCEHY', 'BYDDY',
          'TSM', 'ASML', 'ARM', 'SAP', 'NVO', 'SONY', 'TM', 'SHEL', 'AZN',
          'SMCI', 'MRVL', 'QCOM', 'INTC', 'MU', 'VRT', 'ANET', 'DELL', 'HPE',
          'SNOW', 'MDB', 'NOW', 'CRWD', 'PANW', 'AI', 'PATH', 'SOUN', 'BBAI', 'SYM', 'ESTC', 'APP',
          'BILI', 'LI', 'XPEV', 'GDS', 'VNET', 'KC', 'TME', 'WB', 'KWEB',
          'SPCX', 'ANT'
        ],
        FOREX: [
          'EURUSD=X', 'GBPUSD=X', 'USDJPY=X', 'AUDUSD=X', 'USDCAD=X', 'USDCHF=X',
          'USDGEL=X', 'EURGEL=X', 'GBPGEL=X', 'CHFGEL=X', 'TRYGEL=X', 'RUBGEL=X',
          'AZNGEL=X', 'AMDGEL=X', 'UAHGEL=X', 'CNYGEL=X', 'JPYGEL=X', 'GELUSD=X',
          'CADGEL=X', 'AUDGEL=X', 'PLNGEL=X', 'AEDGEL=X', 'ILSGEL=X', 'KZTGEL=X'
        ],
        COMMODITIES: ['GC=F', 'SI=F', 'CL=F', 'BZ=F', 'NG=F', 'HG=F', 'ZC=F', 'ZW=F', 'ZS=F', 'PL=F', 'KC=F', 'SB=F']
      };

      const STOCK_SET = new Set(DEFAULT_POOLS.STOCKS);
      const localFundCache = new Map();
      const fundCache = () => (window._stockFundamentalsCache instanceof Map ? window._stockFundamentalsCache : localFundCache);
      const pendingFundamentals = new Map();
      const fundamentalsQueue = [];
      const MAX_FUNDAMENTALS_CONCURRENCY = 4;
      let fundamentalsInFlight = 0;
      let fundamentalsDone = 0;
      let fundamentalsTotal = 0;

      const withTimeout = (promise, ms) => Promise.race([
        promise,
        new Promise(resolve => setTimeout(() => resolve(null), ms))
      ]);

      const pumpFundamentalsQueue = () => {
        while (fundamentalsInFlight < MAX_FUNDAMENTALS_CONCURRENCY && fundamentalsQueue.length > 0) {
          const job = fundamentalsQueue.shift();
          fundamentalsInFlight += 1;
          withTimeout(
            this.app.apiFetch(`/api/yahoo?fundamentals=${encodeURIComponent(job.symbol)}`)
              .then(resp => (resp && resp.ok ? resp.json() : null))
              .catch(() => null),
            15000
          ).then(data => {
            fundamentalsInFlight -= 1;
            if (data && data.ok !== false) {
              const cache = fundCache();
              if (cache.size >= 256) {
                const oldestKey = cache.keys().next().value;
                if (oldestKey !== undefined) cache.delete(oldestKey);
              }
              cache.set(job.symbol, data);
            }
            job.resolve(data);
            pumpFundamentalsQueue();
          });
        }
      };

      const getFundamentals = (symbol) => {
        const sym = String(symbol || '').toUpperCase();
        if (!sym) return Promise.resolve(null);
        const cached = fundCache().get(sym);
        if (cached) return Promise.resolve(cached);
        if (pendingFundamentals.has(sym)) return pendingFundamentals.get(sym);
        const promise = new Promise(resolve => {
          fundamentalsQueue.push({ symbol: sym, resolve });
          pumpFundamentalsQueue();
        });
        pendingFundamentals.set(sym, promise);
        promise.then(() => pendingFundamentals.delete(sym), () => pendingFundamentals.delete(sym));
        return promise;
      };

      const isEquityScreenerSymbol = (symbol) => {
        const cat = catSelect ? catSelect.value : 'STOCKS';
        const sym = String(symbol || '').toUpperCase();
        if (cat === 'STOCKS') return true;
        if (cat === 'ALL') return STOCK_SET.has(sym);
        return false;
      };

      const updateBuffettColumnVisibility = () => {
        const table = document.getElementById('table-market-screener');
        if (!table) return;
        const cat = catSelect ? catSelect.value : 'STOCKS';
        table.classList.toggle('screener-show-buffett', cat === 'STOCKS' || cat === 'ALL');
      };

      updateBuffettColumnVisibility();

      let lastScannedData = [];
      let scanSeq = 0;
      const screenerCache = new Map();

      // Event delegation once on tbody for row/button clicks
      tbody.addEventListener('click', (e) => {
        const openBtn = e.target.closest('[data-open-sym]');
        const row = e.target.closest('tr[data-sym]');
        const sym = openBtn ? openBtn.dataset.openSym : row?.dataset.sym;
        if (!sym) return;
        const tf = tfSelect ? tfSelect.value : '1D';
        this.app.switchSymbolOnActivePane(sym, tf);
        this.app.showToast(`Switched active chart to ${sym}`, 'info');
      });

      const renderBuffettValue = (row) => {
        const b = row && row.buffett;
        const esc = this.esc.bind(this);
        if (!b || !b.verdict) {
          return '<span class="text-muted" title="Buffett fundamentals unavailable for this symbol">--</span>';
        }
        const verdict = String(b.verdict).toUpperCase();
        let fg = 'var(--text-muted)';
        let bg = 'var(--bg-secondary)';
        let border = 'transparent';
        let label = verdict;
        if (verdict === 'STRONG BUY (MOS)') {
          fg = '#10b981'; bg = 'rgba(16,185,129,0.20)'; border = 'rgba(16,185,129,0.45)'; label = '🎩 STRONG BUY (MoS)';
        } else if (verdict === 'UNDERVALUED') {
          fg = 'var(--color-bullish)'; bg = 'rgba(16,185,129,0.10)'; label = '🎩 UNDERVALUED';
        } else if (verdict === 'FAIR VALUE') {
          fg = 'var(--text-sub)'; bg = 'var(--bg-secondary)'; label = '⚖️ FAIR VALUE';
        } else if (verdict === 'SLIGHTLY EXPENSIVE') {
          fg = '#f59e0b'; bg = 'rgba(245,158,11,0.12)'; label = '🎩 EXPENSIVE';
        } else if (verdict === 'OVERVALUED') {
          fg = 'var(--color-bearish)'; bg = 'rgba(239,68,68,0.14)'; label = '🎩 OVERVALUED';
        } else if (verdict === 'VALUE TRAP RISK') {
          fg = '#f97316'; bg = 'rgba(249,115,22,0.16)'; border = 'rgba(249,115,22,0.45)'; label = '⚠️ VALUE TRAP';
        }

        const discount = (b.discountPct !== null && b.discountPct !== undefined && Number.isFinite(Number(b.discountPct)))
          ? Number(b.discountPct) : null;
        const discountHtml = discount === null ? '' :
          ` <span style="color: ${discount >= 0 ? 'var(--color-bullish)' : 'var(--color-bearish)'}; font-weight: 700; font-size: 0.7rem;" title="Premium / discount to intrinsic value">${discount >= 0 ? '+' : ''}${discount.toFixed(1)}%</span>`;

        const fmt = (v) => (v !== null && v !== undefined && Number.isFinite(Number(v))) ? this.formatPx(Number(v)) : null;
        const fairValue = fmt(b.fairValue);
        const mosTarget = fmt(b.mosTarget);
        const moat = (b.moatScore !== null && b.moatScore !== undefined && Number.isFinite(Number(b.moatScore)))
          ? `${Math.round(Number(b.moatScore))}/100` : null;
        const fScore = (b.piotroskiFScore !== null && b.piotroskiFScore !== undefined && Number.isFinite(Number(b.piotroskiFScore)))
          ? `${Math.round(Number(b.piotroskiFScore))}/9` : null;
        const parts = [];
        if (fairValue) parts.push(`Fair value: ${b.currency || 'USD'} ${fairValue}`);
        if (mosTarget) parts.push(`MoS target: ${b.currency || 'USD'} ${mosTarget}`);
        if (moat) parts.push(`Moat: ${moat}`);
        if (fScore) parts.push(`Piotroski F-Score: ${fScore}`);
        if (discount !== null) parts.push(`Discount to fair value: ${discount.toFixed(1)}%`);
        if (b.stale) parts.push('⚠ Stale fundamentals (offline snapshot)');

        return `<span style="display: inline-block; background: ${bg}; color: ${fg}; border: 1px solid ${border}; font-weight: 700; padding: 2px 6px; border-radius: 4px; font-size: 0.7rem; white-space: nowrap;" title="${esc(parts.join(' · '))}">${esc(label)}${discountHtml}</span>`;
      };

      const renderTable = () => {
        const preset = filterSelect ? filterSelect.value : 'ALL';
        const esc = this.esc.bind(this);
        let filtered = [...lastScannedData];

        if (preset === 'STRONG_BUY') filtered = filtered.filter(d => d.rating === 'STRONG BUY');
        else if (preset === 'STRONG_SELL') filtered = filtered.filter(d => d.rating === 'STRONG SELL');
        else if (preset === 'RSI_OVERSOLD') filtered = filtered.filter(d => d.rsi !== null && d.rsi <= 35);
        else if (preset === 'RSI_OVERBOUGHT') filtered = filtered.filter(d => d.rsi !== null && d.rsi >= 65);
        else if (preset === 'EMA_BULL') filtered = filtered.filter(d => d.emaFast !== null && d.emaSlow !== null && d.emaFast > d.emaSlow);
        else if (preset === 'EMA_BEAR') filtered = filtered.filter(d => d.emaFast !== null && d.emaSlow !== null && d.emaFast < d.emaSlow);
        else if (preset === 'MACD_BULL') filtered = filtered.filter(d => d.macdVal !== null && d.macdSig !== null && d.macdVal > d.macdSig);
        else if (preset === 'SUPERTREND_BULL') filtered = filtered.filter(d => d.stDir === 1);
        else if (preset === 'BLOODBATH') filtered = filtered.filter(d => d.sentiment !== null && d.sentiment <= 15);
        else if (preset === 'TATTOO_EUPHORIA') filtered = filtered.filter(d => d.sentiment !== null && d.sentiment >= 85);
        else if (this.isBuffettScreenerPreset(preset)) {
          filtered = filtered.filter(d => this.matchScreenerBuffettPreset(d.buffett, preset));
          // Buffett screens are valuation-driven — surface the deepest margin of safety first.
          filtered.sort((a, b) => {
            const da = (a.buffett && Number.isFinite(Number(a.buffett.discountPct))) ? Number(a.buffett.discountPct) : -Infinity;
            const db = (b.buffett && Number.isFinite(Number(b.buffett.discountPct))) ? Number(b.buffett.discountPct) : -Infinity;
            return db - da;
          });
        }

        if (filtered.length === 0) {
          let emptyMsg = `No matching assets found for filter: ${esc(preset)}.`;
          if (this.isBuffettScreenerPreset(preset)) {
            const anyBuffett = lastScannedData.some(d => d.buffett);
            emptyMsg += anyBuffett
              ? ' Try another 🎩 Buffett preset (no equity currently matches this valuation zone).'
              : ' 🎩 Buffett Value needs equity fundamentals — run the scan with the Stocks category.';
          }
          tbody.innerHTML = `<tr><td colspan="10" class="text-center text-muted" style="padding: 2rem;">${emptyMsg}</td></tr>`;
          return;
        }

        tbody.innerHTML = filtered.map(d => {
          const chgSign = d.chg24h >= 0 ? '+' : '';
          const chgColor = d.chg24h >= 0 ? '#10b981' : '#ef4444';
          const rsiBadgeColor = (d.rsi !== null && d.rsi <= 35) ? 'var(--color-bullish)' : ((d.rsi !== null && d.rsi >= 65) ? 'var(--color-bearish)' : 'var(--text-muted)');
          const hasEma = d.emaFast !== null && d.emaSlow !== null;
          const isEmaBull = hasEma && d.emaFast > d.emaSlow;
          const hasMacd = d.macdVal !== null && d.macdSig !== null;
          const isMacdBull = hasMacd && d.macdVal > d.macdSig;
          const emaHtml = !hasEma ? '<span class="text-muted">--</span>' : (isEmaBull ? '<span style="color: var(--color-bullish);">▲ Bull</span>' : '<span style="color: var(--color-bearish);">▼ Bear</span>');
          const macdHtml = !hasMacd ? '<span class="text-muted">--</span>' : (isMacdBull ? '<span style="color: var(--color-bullish);">▲ Bull</span>' : '<span style="color: var(--color-bearish);">▼ Bear</span>');
          const stHtml = d.stDir === 0 ? '<span class="text-muted">--</span>' : (d.stDir === 1 ? '<span style="color: var(--color-bullish);">🟢 Bull</span>' : '<span style="color: var(--color-bearish);">🔴 Bear</span>');

          let ratingBadge = '';
          if (d.rating === 'STRONG BUY') {
            ratingBadge = '<span style="background: var(--color-bullish-soft); color: var(--color-bullish); font-weight: 700; padding: 2px 6px; border-radius: 4px; font-size: 0.72rem;">STRONG BUY 🟢</span>';
          } else if (d.rating === 'BUY') {
            ratingBadge = '<span style="background: rgba(16,185,129,0.12); color: var(--color-bullish); font-weight: 600; padding: 2px 6px; border-radius: 4px; font-size: 0.72rem;">BUY</span>';
          } else if (d.rating === 'STRONG SELL') {
            ratingBadge = '<span style="background: var(--color-bearish-soft); color: var(--color-bearish); font-weight: 700; padding: 2px 6px; border-radius: 4px; font-size: 0.72rem;">STRONG SELL 🔴</span>';
          } else if (d.rating === 'SELL') {
            ratingBadge = '<span style="background: rgba(239,68,68,0.12); color: var(--color-bearish); font-weight: 600; padding: 2px 6px; border-radius: 4px; font-size: 0.72rem;">SELL</span>';
          } else {
            ratingBadge = '<span style="background: var(--bg-secondary); color: var(--text-muted); font-weight: 500; padding: 2px 6px; border-radius: 4px; font-size: 0.72rem;">NEUTRAL</span>';
          }

          if (d.sentiment !== null && d.sentiment !== undefined) {
            if (d.sentiment <= 15) {
              ratingBadge += ` <span style="background: rgba(16,185,129,0.22); color: #10b981; font-weight: 700; padding: 2px 6px; border-radius: 4px; font-size: 0.72rem; border: 1px solid rgba(16,185,129,0.4);" title="Bloodbath Capitulation Zone">🩸 BLOOD ${d.sentiment.toFixed(0)}</span>`;
            } else if (d.sentiment >= 85) {
              ratingBadge += ` <span style="background: rgba(239,68,68,0.22); color: #ef4444; font-weight: 700; padding: 2px 6px; border-radius: 4px; font-size: 0.72rem; border: 1px solid rgba(239,68,68,0.4);" title="Tattoo Euphoria Zone">💀 TATTOO ${d.sentiment.toFixed(0)}</span>`;
            }
          }
          if (d.bloodBuy) {
            ratingBadge += ' <span style="background: #10b981; color: #fff; font-weight: 700; padding: 2px 6px; border-radius: 4px; font-size: 0.72rem;">🩸 BUY</span>';
          } else if (d.tattooSell) {
            ratingBadge += ' <span style="background: #ef4444; color: #fff; font-weight: 700; padding: 2px 6px; border-radius: 4px; font-size: 0.72rem;">💀 SELL</span>';
          }

          return `
            <tr style="cursor: pointer; border-bottom: 1px solid var(--border-color);" data-sym="${esc(d.symbol)}">
              <td style="font-weight: 700; color: var(--text-main);">${esc(d.symbol)}</td>
              <td style="font-family: monospace;">${esc(this.formatSymbolPrice(d.symbol, d.price))}</td>
              <td style="color: ${chgColor}; font-weight: 600;" title="Bar change (${esc(tfSelect ? tfSelect.value : '1D')}): ${d.barChg >= 0 ? '+' : ''}${d.barChg.toFixed(2)}%${d.chgIsApprox ? ' (Approx 24h)' : ''}">${chgSign}${d.chg24h.toFixed(2)}%</td>
              <td style="color: ${rsiBadgeColor}; font-weight: 600;">${d.rsi !== null ? d.rsi.toFixed(1) : '--'}</td>
              <td>${emaHtml}</td>
              <td>${macdHtml}</td>
              <td>${stHtml}</td>
              <td>${ratingBadge}</td>
              <td class="col-buffett">${renderBuffettValue(d)}</td>
              <td style="text-align: right;">
                <button class="btn btn-ghost btn-sm" style="padding: 2px 6px; font-size: 0.7rem;" data-open-sym="${esc(d.symbol)}">View ↗</button>
              </td>
            </tr>
          `;
        }).join('');
      };

      const runScan = async () => {
        const mySeq = ++scanSeq;
        const cat = catSelect ? catSelect.value : 'CRYPTO';
        const tf = tfSelect ? tfSelect.value : '1D';
        let symbols = [];

        if (cat === 'ALL') {
          symbols = [...DEFAULT_POOLS.CRYPTO, ...DEFAULT_POOLS.STOCKS, ...DEFAULT_POOLS.FOREX, ...DEFAULT_POOLS.COMMODITIES];
        } else {
          symbols = [...(DEFAULT_POOLS[cat] || DEFAULT_POOLS.CRYPTO)];
        }

        // Include any custom watchlist symbols
        if (this.app.state && Array.isArray(this.app.state.watchlist)) {
          this.app.state.watchlist.forEach(w => {
            if (w && w.symbol && !symbols.includes(w.symbol)) {
              if (cat === 'ALL' || (w.category || '').toUpperCase() === cat) {
                symbols.push(w.symbol);
              }
            }
          });
        }
        symbols = Array.from(new Set(symbols));

        fundamentalsDone = 0;
        fundamentalsTotal = cat === 'ALL'
          ? symbols.filter(s => STOCK_SET.has(String(s).toUpperCase())).length
          : (cat === 'STOCKS' ? symbols.length : 0);

        btnScan.disabled = true;
        btnScan.textContent = '⏳ Scanning...';
        if (statusText) {
          statusText.textContent = `Scanning ${symbols.length} symbols on ${tf}` +
            (fundamentalsTotal > 0 ? ` · 🎩 Buffett value for ${fundamentalsTotal} equities...` : '...');
        }
        tbody.innerHTML = `<tr><td colspan="10" class="text-center text-muted" style="padding: 2rem;">Scanning ${symbols.length} market assets${fundamentalsTotal > 0 ? ' + 🎩 Buffett fundamentals' : ''}...</td></tr>`;

        try {
          const tickerMap = new Map();
          try {
            const tResp = await this.app.apiFetch('/api/tickers');
            if (tResp.ok) {
              const tList = await tResp.json();
              if (Array.isArray(tList)) {
                tList.forEach(t => {
                  if (t && t.symbol) tickerMap.set(t.symbol.toUpperCase(), t);
                });
              }
            }
          } catch (_) {}

          const scanned = [];
          const nowMs = Date.now();
          const processSymbol = async (sym) => {
            try {
              const cacheKey = `${sym}:${tf}`;
              let candles;
              const cached = screenerCache.get(cacheKey);
              if (cached && (nowMs - cached.ts) < 30000) {
                candles = cached.candles;
              } else {
                const resp = await this.app.apiFetch(`/api/klines?symbol=${encodeURIComponent(sym)}&interval=${encodeURIComponent(tf)}&limit=120`);
                if (!resp.ok) return;
                const data = await resp.json();
                candles = data.candles;
                if (Array.isArray(candles) && candles.length >= 15) {
                  if (screenerCache.size >= 120) {
                    const oldestKey = screenerCache.keys().next().value;
                    if (oldestKey !== undefined) screenerCache.delete(oldestKey);
                  }
                  screenerCache.set(cacheKey, { ts: Date.now(), candles });
                }
              }
              if (!Array.isArray(candles) || candles.length < 15) return;

              const n = candles.length;
              const curClose = candles[n - 1].close;
              const prevClose = candles[Math.max(0, n - 2)].close;
              const barChg = prevClose > 0 ? ((curClose - prevClose) / prevClose) * 100 : 0;

              let chg24h = null;
              let chgIsApprox = false;

              const tickerObj = tickerMap.get(sym.toUpperCase());
              if (tickerObj && Number.isFinite(Number(tickerObj.changePct))) {
                chg24h = Number(tickerObj.changePct);
              } else {
                const lastTime = candles[n - 1].time;
                const tfSec = (window.IndicatorsEngine && typeof window.IndicatorsEngine.getTfSeconds === 'function')
                  ? window.IndicatorsEngine.getTfSeconds(tf)
                  : ({
                    '1m': 60, '3m': 180, '5m': 300, '15m': 900, '30m': 1800, '45m': 2700,
                    '1h': 3600, '2h': 7200, '3h': 10800, '4h': 14400, '6h': 21600, '12h': 43200,
                    '1d': 86400, '1D': 86400, '3d': 259200, '3D': 259200, '5d': 432000, '5D': 432000,
                    '1w': 604800, '1W': 604800, '2w': 1209600, '2W': 1209600, '1M': 2592000, '3M': 7776000
                  }[tf] || 86400);
                if (tfSec >= 86400) {
                  chg24h = barChg;
                } else {
                  let foundBase = null;
                  const targetTime = lastTime - 86400;
                  for (let k = n - 2; k >= 0; k--) {
                    if (candles[k].time <= targetTime) {
                      foundBase = candles[k];
                      break;
                    }
                  }
                  if (foundBase && foundBase.close > 0) {
                    chg24h = ((curClose - foundBase.close) / foundBase.close) * 100;
                  } else {
                    chg24h = barChg;
                    chgIsApprox = true;
                  }
                }
              }

              const closes = candles.map(c => c.close);
              const rsi = typeof IndicatorsEngine !== 'undefined' ? IndicatorsEngine.rsi(closes, 14) : [];
              const lastRsi = rsi.length > 0 ? rsi[rsi.length - 1] : null;

              const ema9 = typeof IndicatorsEngine !== 'undefined' ? IndicatorsEngine.ema(closes, 9) : [];
              const ema21 = typeof IndicatorsEngine !== 'undefined' ? IndicatorsEngine.ema(closes, 21) : [];
              const lastEma9 = ema9.length > 0 ? ema9[ema9.length - 1] : null;
              const lastEma21 = ema21.length > 0 ? ema21[ema21.length - 1] : null;

              const macd = typeof IndicatorsEngine !== 'undefined' ? IndicatorsEngine.macd(closes, 12, 26, 9) : { macd: [], signal: [] };
              const lastMacd = macd.macd.length > 0 ? macd.macd[macd.macd.length - 1] : null;
              const lastSig = macd.signal.length > 0 ? macd.signal[macd.signal.length - 1] : null;

              const st = typeof IndicatorsEngine !== 'undefined' ? IndicatorsEngine.supertrend(candles, 10, 3) : { direction: [] };
              const lastStDir = st.direction.length > 0 ? st.direction[st.direction.length - 1] : 0;

              let lastSentiment = null;
              let lastBloodBuy = false;
              let lastTattooSell = false;
              if (typeof IndicatorsEngine !== 'undefined' && typeof IndicatorsEngine.calculateSentimentExtreme === 'function') {
                try {
                  const se = IndicatorsEngine.calculateSentimentExtreme(candles, { length: 20, rsiLength: 14, bloodLevel: 15, tattooLevel: 85 }, null);
                  if (se && Array.isArray(se.sentiment) && se.sentiment.length > 0) {
                    lastSentiment = se.sentiment[se.sentiment.length - 1];
                    const sb = se.signals?.bloodBuy || [];
                    const stSigs = se.signals?.tattooSell || [];
                    lastBloodBuy = Boolean(sb[sb.length - 1] || sb[sb.length - 2]);
                    lastTattooSell = Boolean(stSigs[stSigs.length - 1] || stSigs[stSigs.length - 2]);
                  }
                } catch (_) {}
              }

              // 🎩 Buffett Value enrichment (equities only): intrinsic value / MoS verdict
              let buffett = null;
              if (isEquityScreenerSymbol(sym)) {
                const fundData = await getFundamentals(sym);
                buffett = this.buildScreenerBuffettEntry(candles, fundData);
                fundamentalsDone += 1;
                if (statusText && fundamentalsTotal > 0) {
                  statusText.textContent = `🎩 Loading Buffett value ${Math.min(fundamentalsDone, fundamentalsTotal)}/${fundamentalsTotal}` +
                    ` · ${symbols.length} assets on ${tf}...`;
                }
              }

              // Composite technical score (-8 to +8)
              let score = 0;
              if (lastRsi !== null) {
                if (lastRsi <= 35) score += 2;
                else if (lastRsi >= 65) score -= 2;
                else if (lastRsi > 55) score += 1;
                else if (lastRsi < 45) score -= 1;
              }
              if (lastEma9 !== null && lastEma21 !== null) {
                if (lastEma9 > lastEma21) score += 2;
                else score -= 2;
              }
              if (lastMacd !== null && lastSig !== null) {
                if (lastMacd > lastSig) score += 2;
                else score -= 2;
              }
              if (lastStDir === 1) score += 2;
              else if (lastStDir === -1) score -= 2;

              let rating = 'NEUTRAL';
              if (score >= 4) rating = 'STRONG BUY';
              else if (score >= 2) rating = 'BUY';
              else if (score <= -4) rating = 'STRONG SELL';
              else if (score <= -2) rating = 'SELL';

              scanned.push({
                symbol: sym,
                price: curClose,
                chg24h: Number(chg24h !== null && !isNaN(chg24h) ? chg24h : barChg),
                barChg,
                chgIsApprox,
                rsi: lastRsi,
                emaFast: lastEma9,
                emaSlow: lastEma21,
                macdVal: lastMacd,
                macdSig: lastSig,
                stDir: lastStDir,
                sentiment: lastSentiment,
                bloodBuy: lastBloodBuy,
                tattooSell: lastTattooSell,
                buffett,
                rating,
                score
              });
            } catch (e) {
              // Ignore single ticker failure
            }
          };

          const BATCH_SIZE = 6;
          for (let i = 0; i < symbols.length; i += BATCH_SIZE) {
            if (mySeq !== scanSeq) return;
            const chunk = symbols.slice(i, i + BATCH_SIZE);
            await Promise.all(chunk.map(sym => processSymbol(sym)));
          }
          if (mySeq !== scanSeq) return;

          // Sort by composite technical score descending (best opportunities first)
          scanned.sort((a, b) => b.score - a.score);
          lastScannedData = scanned;

          renderTable();
          if (statusText) {
            const buffettCount = scanned.filter(d => d.buffett).length;
            statusText.textContent = `Scanned ${scanned.length} assets on ${tf}.` +
              (fundamentalsTotal > 0 ? ` 🎩 Buffett value: ${buffettCount}/${fundamentalsTotal} equities.` : '');
          }
          this.app.playAudioPing('order');
        } finally {
          if (mySeq === scanSeq) {
            btnScan.disabled = false;
            btnScan.textContent = '🔄 Scan Market';
          }
        }
      };

      btnScan.addEventListener('click', runScan);
      if (filterSelect) filterSelect.addEventListener('change', () => {
        const preset = filterSelect.value;
        if (this.isBuffettScreenerPreset(preset)) {
          const cat = catSelect ? catSelect.value : 'STOCKS';
          if (cat !== 'STOCKS' && cat !== 'ALL') {
            if (catSelect) catSelect.value = 'STOCKS';
            updateBuffettColumnVisibility();
            if (this.app.showToast) {
              this.app.showToast('🎩 Buffett Value ფილტრი აქციებზე მუშაობს — იწყება Stocks სკანირება', 'info', 3500);
            }
            runScan();
            return;
          }
          const needsEnrichment = lastScannedData.length === 0 ||
            lastScannedData.some(d => isEquityScreenerSymbol(d.symbol) && !d.buffett);
          if (needsEnrichment) {
            runScan();
            return;
          }
        }
        renderTable();
      });
      if (catSelect) catSelect.addEventListener('change', () => {
        updateBuffettColumnVisibility();
        runScan();
      });
      if (tfSelect) tfSelect.addEventListener('change', runScan);
    },

    // --- 3b. Prediction Markets Screener (Polymarket & Kalshi) ---
    setupPredictionMarkets() {
      this._predictionMarkets = [];
      this._predLoadedAt = 0;

      const provEl = document.getElementById('pred-provider');
      const catEl = document.getElementById('pred-category');
      const sortEl = document.getElementById('pred-sort');
      const searchEl = document.getElementById('pred-search-input');
      const btnRefresh = document.getElementById('btn-pred-refresh');
      const btnSplit = document.getElementById('btn-pred-split-active');
      const btnExitChart = document.getElementById('btn-pred-exit-chart');
      const tbody = document.getElementById('tbody-predictions');

      if (!tbody) return;

      this.updatePredictionControlsState = () => {
        const st = this.app?.state;
        const layout = st?.layout || '1x1';
        const panes = st?.panes || [];
        const visCount = layout === '1x1' ? 1 : (layout === '2x2' ? 4 : 2);
        const visiblePanes = panes.slice(0, visCount);
        const hasPredVisible = visiblePanes.some(p => this.app?.isPredictionSymbol?.(p?.options?.symbol));

        if (btnSplit) {
          if (layout !== '1x1') {
            btnSplit.textContent = '✕ 1x1 (Split გათიშვა)';
            btnSplit.classList.add('active');
          } else {
            btnSplit.textContent = '🪟 2x1 Compare';
            btnSplit.classList.remove('active');
          }
        }
        if (btnExitChart) {
          btnExitChart.classList.toggle('hidden', !hasPredVisible);
        }
      };
      this.updatePredictionControlsState();

      let searchTimer = null;
      provEl?.addEventListener('change', () => this.loadPredictionMarkets(false));
      catEl?.addEventListener('change', () => this.loadPredictionMarkets(false));
      sortEl?.addEventListener('change', () => this.loadPredictionMarkets(false));
      searchEl?.addEventListener('input', () => {
        if (searchTimer) clearTimeout(searchTimer);
        searchTimer = setTimeout(() => this.loadPredictionMarkets(false), 260);
      });
      btnRefresh?.addEventListener('click', () => this.loadPredictionMarkets(true));

      const closePredictionChart = () => {
        const st = this.app?.state;
        const panes = st?.panes || [];
        const fallbackSym = this._lastNonPredSymbol || 'BTCUSDT';

        // If split is open and Pane 0 is a prediction symbol while another visible pane is non-prediction, keep the non-prediction symbol on Pane 0
        if (st?.layout !== '1x1') {
          if (this.app?.isPredictionSymbol?.(panes[0]?.options?.symbol)) {
            const otherNormal = panes.find((p, idx) => idx > 0 && p?.options?.symbol && !this.app?.isPredictionSymbol?.(p.options.symbol));
            panes[0].options.symbol = otherNormal ? otherNormal.options.symbol : fallbackSym;
          }
          if (st) st.activeSlotIndex = 0;
          this.app?.setLayout?.('1x1');
          this.app?.switchSymbolOnActivePane?.(panes[0]?.options?.symbol || fallbackSym);
          this.app?.showToast?.('პრედიქშენის Split ჩარტი გაითიშა (1x1)', 'info', 2000);
        } else if (this.app?.isPredictionSymbol?.(panes[0]?.options?.symbol)) {
          this.app?.switchSymbolOnActivePane?.(fallbackSym, '1h');
          this.app?.showToast?.(`დაბრუნდით ${fallbackSym} ჩარტზე`, 'info', 2000);
        }
        this.updatePredictionControlsState();
      };

      btnExitChart?.addEventListener('click', closePredictionChart);

      btnSplit?.addEventListener('click', () => {
        const st = this.app?.state;
        if (st?.layout && st.layout !== '1x1') {
          closePredictionChart();
          return;
        }
        const list = this._predictionMarkets || [];
        const activeSym = st?.panes?.[st.activeSlotIndex]?.options?.symbol || 'BTCUSDT';
        const isPredActive = this.app?.isPredictionSymbol?.(activeSym);
        if (!isPredActive) this._lastNonPredSymbol = activeSym;
        const topPred = list[0];
        if (!topPred) {
          this.app?.showToast?.('ჯერ ჩატვირთეთ პრედიქშენ მარკეტები', 'warn');
          return;
        }
        const panes = st?.panes;
        if (panes && panes[1] && typeof this.app?.setLayout === 'function') {
          if (isPredActive && panes[0]) {
            panes[1].options.symbol = activeSym;
            panes[0].options.symbol = this._lastNonPredSymbol || 'BTCUSDT';
          } else {
            panes[1].options.symbol = topPred.symbol;
          }
          panes[1].options.interval = '1h';
          this.app.setLayout('2x1');
          this.app.saveWorkspaceState?.();
          this.updatePredictionControlsState();
          this.app?.showToast?.(`🪟 Split 2x1: ${panes[0].options.symbol} vs ${panes[1].options.symbol}`, 'success', 3000);
        }
      });

      tbody.addEventListener('click', async (e) => {
        const btn = e.target.closest('button[data-pred-action]');
        const row = e.target.closest('tr[data-pred-symbol]');
        if (!row) return;
        const sym = row.dataset.predSymbol;
        const symUpper = (sym || '').toUpperCase();
        const meta = (this._predictionMarkets || []).find(m => (m.symbol || '').toUpperCase() === symUpper) || window.OmniPredictionMeta?.[symUpper];
        if (!sym) return;

        const action = btn ? btn.dataset.predAction : 'chart';
        if (action === 'chart') {
          const curSym = this.app?.state?.panes?.[this.app.state.activeSlotIndex]?.options?.symbol;
          if (curSym && !this.app?.isPredictionSymbol?.(curSym)) {
            this._lastNonPredSymbol = curSym;
          }
          this.app?.switchSymbolOnActivePane?.(sym, '1h');
          this.updatePredictionControlsState();
          this.app?.showToast?.(`🎲 ჩარტზე გახსნილია: ${meta?.question || sym}`, 'success', 2500);
        } else if (action === 'watch') {
          const already = (this.app?.state?.watchlist || []).some(w => w.symbol.toUpperCase() === symUpper);
          try {
            if (already) {
              const delResp = await this.app.apiFetch(`/api/watchlist?symbol=${encodeURIComponent(sym)}`, { method: 'DELETE' });
              if (!delResp.ok) throw new Error(`HTTP ${delResp.status}`);
              this.app.showToast?.(`წაშლილია Watchlist-იდან: ${sym}`, 'info', 1800);
            } else {
              const postResp = await this.app.apiFetch('/api/watchlist', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  symbol: sym,
                  displayName: meta?.question || sym,
                  category: 'PREDICTIONS',
                  source: meta?.provider || 'POLYMARKET'
                })
              });
              if (!postResp.ok) throw new Error(`HTTP ${postResp.status}`);
              this.app.showToast?.(`⭐ დამატებულია Watchlist-ში: ${sym}`, 'success', 2200);
            }
            await this.app?.loadWatchlist?.();
            this.renderPredictionMarketsTable(this._predictionMarkets || []);
          } catch (err) {
            this.app?.showToast?.('Watchlist განახლება ვერ მოხერხდა', 'error');
          }
        } else if (action === 'buy-yes') {
          this.app?.openQuickOrderDialog?.(sym, 'BUY', meta?.yesPct ?? 50);
          this.app?.showToast?.(`🟢 YES Order: ${sym} @ ${meta?.yesPct ?? 50}%`, 'info', 2200);
        } else if (action === 'buy-no') {
          this.app?.openQuickOrderDialog?.(sym, 'SELL', meta?.yesPct ?? 50);
          this.app?.showToast?.(`🔴 NO / Short YES Order: ${sym} @ ${meta?.yesPct ?? 50}%`, 'info', 2200);
        } else if (action === 'alert') {
          const curPct = Number(meta?.yesPct || 50);
          const target = curPct >= 85 ? Math.max(5, +(curPct - 5).toFixed(1)) : Math.min(99, +(curPct + 5).toFixed(1));
          this.app?.openCreateAlertDialog?.(sym, target);
        }
      });
    },

    async loadPredictionMarkets(forceRefresh = false) {
      const tbody = document.getElementById('tbody-predictions');
      const statusEl = document.getElementById('pred-status-text');
      const btnRefresh = document.getElementById('btn-pred-refresh');
      if (!tbody) return;

      const now = Date.now();
      const prov = document.getElementById('pred-provider')?.value || 'all';
      const cat = document.getElementById('pred-category')?.value || 'all';
      const sort = document.getElementById('pred-sort')?.value || 'volume';
      const q = (document.getElementById('pred-search-input')?.value || '').trim();
      const querySig = `${prov}|${cat}|${sort}|${q}`;

      if (!forceRefresh && this._predQuerySig === querySig && (now - (this._predLoadedAt || 0)) < 25000 && this._predictionMarkets?.length) {
        this.renderPredictionMarketsTable(this._predictionMarkets);
        return;
      }

      const mySeq = (this._predReqSeq = (this._predReqSeq || 0) + 1);
      if (btnRefresh) {
        btnRefresh.disabled = true;
        btnRefresh.textContent = '⏳ Loading...';
      }
      if (statusEl) statusEl.textContent = 'იტვირთება Polymarket & Kalshi მონაცემები...';
      if (!this._predictionMarkets?.length) {
        tbody.innerHTML = '<tr><td colspan="9" class="text-center text-muted" style="padding: 2rem;">⏳ იტვირთება Polymarket &amp; Kalshi ბაზრები...</td></tr>';
      }

      try {
        const url = `/api/predictions?action=list&provider=${encodeURIComponent(prov)}&category=${encodeURIComponent(cat)}&sort=${encodeURIComponent(sort)}&q=${encodeURIComponent(q)}&limit=80${forceRefresh ? '&refresh=1' : ''}`;
        const resp = await this.app.apiFetch(url);
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const data = await resp.json();
        if (mySeq !== this._predReqSeq) return;
        const markets = Array.isArray(data?.markets) ? data.markets : [];

        this._predictionMarkets = markets;
        this._predLoadedAt = Date.now();
        this._predQuerySig = querySig;

        window.OmniPredictionMeta = window.OmniPredictionMeta || {};
        markets.forEach(m => {
          if (m && m.symbol) window.OmniPredictionMeta[m.symbol.toUpperCase()] = m;
        });

        this.renderPredictionMarketsTable(markets);
        if (statusEl) {
          const total = data?.totalMatched ?? markets.length;
          statusEl.textContent = `ნაპოვნია ${markets.length} / ${total} კონტრაქტი • შკალა: 0–100%`;
        }
      } catch (err) {
        if (mySeq !== this._predReqSeq) return;
        console.error('Prediction markets load error:', err);
        tbody.innerHTML = `<tr><td colspan="9" class="text-center text-muted" style="padding: 1.5rem;">⚠️ მონაცემების ჩატვირთვა ვერ მოხერხდა: ${this.esc(err.message)}</td></tr>`;
        if (statusEl) statusEl.textContent = 'ჩატვირთვის შეცდომა';
      } finally {
        if (mySeq === this._predReqSeq && btnRefresh) {
          btnRefresh.disabled = false;
          btnRefresh.textContent = '🔄 Refresh';
        }
      }
    },

    renderPredictionMarketsTable(markets) {
      const tbody = document.getElementById('tbody-predictions');
      if (!tbody) return;
      if (!markets || markets.length === 0) {
        tbody.innerHTML = '<tr><td colspan="9" class="text-center text-muted" style="padding: 2rem;">არჩეული ფილტრებით კონტრაქტები არ მოიძებნა.</td></tr>';
        return;
      }

      const esc = this.esc.bind(this);
      const wlSet = new Set((this.app?.state?.watchlist || []).map(w => (w.symbol || '').toUpperCase()));
      const fmtCompactUsd = (val) => {
        const n = Number(val || 0);
        if (!Number.isFinite(n) || n <= 0) return '$0';
        if (n >= 1e6) return `$${(n / 1e6).toFixed(2)}M`;
        if (n >= 1e3) return `$${(n / 1e3).toFixed(1)}K`;
        return `$${n.toFixed(0)}`;
      };
      const fmtEnd = (iso) => {
        if (!iso) return '--';
        return String(iso).slice(0, 10);
      };

      tbody.innerHTML = markets.map(m => {
        const yesPct = Number(m.yesPct || 0);
        const noPct = Number(m.noPct || (100 - yesPct));
        const chg = Number(m.change24hPct || 0);
        const chgStr = `${chg >= 0 ? '+' : ''}${chg.toFixed(1)}%`;
        const chgCls = chg > 0 ? 'bull' : (chg < 0 ? 'bear' : '');
        const isWatched = wlSet.has((m.symbol || '').toUpperCase());
        const provCls = m.provider === 'KALSHI' ? 'pred-badge-kalshi' : 'pred-badge-poly';
        const yesDol = (yesPct / 100).toFixed(3);

        return `
          <tr class="pred-row" data-pred-symbol="${esc(m.symbol)}">
            <td class="pred-question-cell">
              <div class="pred-q-title" title="${esc(m.question)}">${esc(m.question)}</div>
              <div class="pred-q-sub">${esc(m.symbol)}${m.eventTitle && m.eventTitle !== m.question ? ' · ' + esc(m.eventTitle) : ''}</div>
            </td>
            <td>
              <div class="pred-meta-stack">
                <span class="pred-badge ${provCls}">${esc(m.provider)}</span>
                <span class="pred-cat-pill">${esc(m.category)}</span>
              </div>
            </td>
            <td>
              <div class="pred-prob-wrap">
                <div class="pred-prob-labels">
                  <span class="pred-yes-lbl">YES ${yesPct.toFixed(1)}% <small>($${yesDol})</small></span>
                  <span class="pred-no-lbl">NO ${noPct.toFixed(1)}%</span>
                </div>
                <div class="pred-prob-bar">
                  <div class="pred-prob-fill-yes" style="width: ${Math.max(2, Math.min(98, yesPct))}%"></div>
                </div>
              </div>
            </td>
            <td class="mono ${chgCls}">${esc(chgStr)}</td>
            <td class="mono" style="font-size: 0.74rem;">${Number(m.bestBidPct || 0).toFixed(1)} / ${Number(m.bestAskPct || 0).toFixed(1)}</td>
            <td class="mono">${fmtCompactUsd(m.volume24h)}</td>
            <td class="mono">${fmtCompactUsd(m.liquidity)}</td>
            <td class="mono" style="font-size: 0.74rem;">${esc(fmtEnd(m.endDate))}</td>
            <td class="pred-actions-cell">
              <button class="btn btn-xs btn-primary-soft" data-pred-action="chart" title="ჩარტზე გახსნა">📈</button>
              <button class="btn btn-xs ${isWatched ? 'btn-accent' : 'btn-ghost'}" data-pred-action="watch" title="${isWatched ? 'Watchlist-შია' : 'Watchlist-ში დამატება'}">${isWatched ? '★' : '☆'}</button>
              <button class="btn btn-xs pred-btn-yes" data-pred-action="buy-yes" title="Paper Trade YES">Y</button>
              <button class="btn btn-xs pred-btn-no" data-pred-action="buy-no" title="Paper Trade NO">N</button>
              <button class="btn btn-xs btn-ghost" data-pred-action="alert" title="ალერტის დაყენება">🔔</button>
            </td>
          </tr>
        `;
      }).join('');
    },

    // --- 4. Trading Journal & Heatmap Analytics ---
    setupTradingJournal() {
      const tbody = document.getElementById('tbody-trading-journal');
      const totalTradesEl = document.getElementById('journal-total-trades');
      const winRateEl = document.getElementById('journal-win-rate');
      const totalPnlEl = document.getElementById('journal-total-pnl');
      const profitFactorEl = document.getElementById('journal-profit-factor');
      const tagBreakdownEl = document.getElementById('journal-tag-breakdown');
      const heatmapGridEl = document.getElementById('journal-heatmap-grid');
      const heatmapSummaryEl = document.getElementById('journal-heatmap-summary');

      if (!tbody) return;

      let cachedClosedTrades = [];
      const esc = this.esc.bind(this);

      const renderJournalSummaryAndHeatmap = (closedTrades) => {
        const getTradePnl = (t) => Number(t.realized_pnl ?? t.realizedPnl ?? 0);
        const totalCount = closedTrades.length;
        const wins = closedTrades.filter(t => getTradePnl(t) > 0);
        const losses = closedTrades.filter(t => getTradePnl(t) < 0);
        const winRate = totalCount > 0 ? (wins.length / totalCount) * 100 : 0;
        const totalPnl = closedTrades.reduce((acc, t) => acc + getTradePnl(t), 0);
        const grossProfit = wins.reduce((acc, t) => acc + getTradePnl(t), 0);
        const grossLoss = Math.abs(losses.reduce((acc, t) => acc + getTradePnl(t), 0));

        if (totalTradesEl) totalTradesEl.textContent = totalCount;
        if (winRateEl) {
          winRateEl.textContent = `${winRate.toFixed(1)}%`;
          winRateEl.style.color = winRate >= 50 ? '#10b981' : '#ef4444';
        }
        if (totalPnlEl) {
          totalPnlEl.textContent = `${totalPnl >= 0 ? '+' : ''}$${totalPnl.toFixed(2)}`;
          totalPnlEl.style.color = totalPnl >= 0 ? '#10b981' : '#ef4444';
        }
        if (profitFactorEl) {
          profitFactorEl.textContent = grossLoss > 0
            ? (grossProfit / grossLoss).toFixed(2)
            : (grossProfit > 0 ? '∞' : '0.00');
        }

        // Setup Tag Breakdown
        if (tagBreakdownEl) {
          const tags = ['Breakout', 'Pullback', 'MeanReversion', 'Scalp', 'Other'];
          const tagStats = {};
          tags.forEach(tg => { tagStats[tg] = { count: 0, wins: 0, pnl: 0 }; });

          closedTrades.forEach(t => {
            const tg = t.setup_tag || t.setupTag || 'Other';
            const tpnl = getTradePnl(t);
            if (!tagStats[tg]) tagStats[tg] = { count: 0, wins: 0, pnl: 0 };
            tagStats[tg].count++;
            if (tpnl > 0) tagStats[tg].wins++;
            tagStats[tg].pnl += tpnl;
          });

          const activeTags = Object.keys(tagStats).filter(k => tagStats[k].count > 0);
          if (activeTags.length === 0) {
            tagBreakdownEl.innerHTML = '<span class="text-muted">No tagged trades recorded yet. Assign tags below to track win rates.</span>';
          } else {
            tagBreakdownEl.innerHTML = activeTags.map(tg => {
              const s = tagStats[tg];
              const wr = s.count > 0 ? (s.wins / s.count) * 100 : 0;
              const pnlCol = s.pnl >= 0 ? '#10b981' : '#ef4444';
              return `
                <div style="display: flex; justify-content: space-between; align-items: center; padding: 3px 6px; background: rgba(255,255,255,0.02); border-radius: 4px;">
                  <span style="font-weight: 600; color: #38bdf8;">🏷️ ${esc(tg)}</span>
                  <span>${s.count} trades | WR: <strong style="color: ${wr >= 50 ? '#10b981' : '#ef4444'}">${wr.toFixed(0)}%</strong> | PnL: <strong style="color: ${pnlCol}">${s.pnl >= 0 ? '+' : ''}$${s.pnl.toFixed(2)}</strong></span>
                </div>
              `;
            }).join('');
          }
        }

        // Calendar Heatmap Grid (Last 28 Days, timezone-aligned)
        if (heatmapGridEl) {
          const tzOffsetHours = Number.isFinite(Number(window.OmniTimezoneOffsetHours)) ? Number(window.OmniTimezoneOffsetHours) : null;
          const formatTzDate = (d) => {
            if (tzOffsetHours !== null) {
              const shifted = new Date(d.getTime() + tzOffsetHours * 3600000);
              return shifted.toISOString().slice(0, 10);
            }
            const y = d.getFullYear();
            const m = String(d.getMonth() + 1).padStart(2, '0');
            const day = String(d.getDate()).padStart(2, '0');
            return `${y}-${m}-${day}`;
          };

          const dailyPnl = {};
          closedTrades.forEach(t => {
            const ts = t.closed_at || t.closedAt || t.opened_at || t.openedAt;
            if (ts) {
              const d = new Date(ts);
              const dateKey = !isNaN(d.getTime()) ? formatTzDate(d) : String(ts).slice(0, 10);
              dailyPnl[dateKey] = (dailyPnl[dateKey] || 0) + getTradePnl(t);
            }
          });

          const days = [];
          const now = new Date();
          for (let i = 27; i >= 0; i--) {
            const d = new Date(now.getTime() - i * 86400000);
            const key = formatTzDate(d);
            const effOffsetMs = (tzOffsetHours !== null ? tzOffsetHours : (-d.getTimezoneOffset() / 60)) * 3600000;
            const shiftedDay = new Date(d.getTime() + effOffsetMs);
            days.push({
              date: key,
              dayName: shiftedDay.toLocaleDateString(undefined, { weekday: 'short', timeZone: 'UTC' }),
              dayNum: Number(key.slice(8, 10)),
              pnl: dailyPnl[key] !== undefined ? dailyPnl[key] : null
            });
          }

          heatmapGridEl.innerHTML = days.map(day => {
            let bg = 'var(--bg-main)';
            let border = 'var(--border-color)';
            let text = 'var(--text-muted)';
            if (day.pnl !== null) {
              if (day.pnl > 0) {
                bg = 'rgba(16, 185, 129, 0.45)';
                border = '#10b981';
                text = '#a7f3d0';
              } else if (day.pnl < 0) {
                bg = 'rgba(239, 68, 68, 0.45)';
                border = '#ef4444';
                text = '#fca5a5';
              } else {
                bg = 'var(--bg-card-hover)';
                border = 'var(--border-highlight)';
                text = 'var(--text-main)';
              }
            }
            const pnlStr = day.pnl !== null ? `${day.pnl >= 0 ? '+' : ''}$${day.pnl.toFixed(2)}` : 'No trades';
            return `
              <div title="${esc(day.date)} (${esc(day.dayName)}): ${esc(pnlStr)}" style="background: ${bg}; border: 1px solid ${border}; border-radius: 4px; padding: 4px 2px; text-align: center; font-size: 0.65rem; color: ${text}; cursor: pointer;">
                <div>${day.dayNum}</div>
                <div style="font-weight: 700; font-size: 0.58rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${day.pnl !== null ? (day.pnl >= 0 ? `+$${Math.round(day.pnl)}` : `-$${Math.round(Math.abs(day.pnl))}`) : '—'}</div>
              </div>
            `;
          }).join('');

          if (heatmapSummaryEl) {
            const tradedDays = days.filter(d => d.pnl !== null).length;
            heatmapSummaryEl.textContent = `${tradedDays} active days in past 4 weeks`;
          }
        }
      };

      // Event delegation once on tbody for Save buttons so in-place updates preserve sibling row edits
      tbody.addEventListener('click', async (e) => {
        const btn = e.target.closest('.journal-save-btn');
        if (!btn) return;
        const row = btn.closest('tr');
        if (!row) return;
        const tradeId = parseInt(row.dataset.tradeId, 10);
        const tagSelect = row.querySelector('.journal-tag-select');
        const notesInput = row.querySelector('.journal-notes-input');
        const setupTag = tagSelect ? tagSelect.value : '';
        const notes = notesInput ? notesInput.value : '';

        btn.disabled = true;
        btn.textContent = '⏳';
        try {
          const r = await this.app.apiFetch('/api/trades/journal', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: tradeId, setupTag, notes })
          });
          if (r.ok) {
            const localTrade = cachedClosedTrades.find(tr => Number(tr.id) === tradeId);
            if (localTrade) {
              localTrade.setup_tag = setupTag;
              localTrade.setupTag = setupTag;
              localTrade.notes = notes;
            }
            renderJournalSummaryAndHeatmap(cachedClosedTrades);
            this.app.loadTrades?.();
            this.app.showToast(`Journal saved for Trade #${tradeId}`, 'success', 2000);
          } else {
            this.app.showToast('Failed to save journal entry', 'error');
          }
        } catch (err) {
          this.app.showToast(`Error: ${err.message}`, 'error');
        } finally {
          btn.disabled = false;
          btn.textContent = '💾 Save';
        }
      });

      const renderJournal = async () => {
        try {
          const resp = await this.app.apiFetch('/api/trades');
          if (!resp.ok) return;
          const allTrades = await resp.json();
          const closedTrades = (allTrades || []).filter(t => t.status === 'CLOSED');
          cachedClosedTrades = closedTrades;

          renderJournalSummaryAndHeatmap(closedTrades);

          // 4. Journal Trades Table
          if (closedTrades.length === 0) {
            tbody.innerHTML = '<tr><td colspan="10" class="text-center text-muted" style="padding: 1.5rem;">No closed paper trades in journal yet. Complete a paper trade to log journal notes!</td></tr>';
            return;
          }

          const DEFAULT_TAGS = ['Breakout', 'Pullback', 'MeanReversion', 'Scalp', 'Other'];
          const getTradePnl = (t) => Number(t.realized_pnl ?? t.realizedPnl ?? 0);
          const tzOff = Number.isFinite(Number(window.OmniTimezoneOffsetHours)) ? Number(window.OmniTimezoneOffsetHours) : null;
          const formatTradeDate = (rawTs) => {
            if (!rawTs) return '';
            const dt = new Date(rawTs);
            if (!isNaN(dt.getTime())) {
              if (tzOff !== null) {
                return new Date(dt.getTime() + tzOff * 3600000).toISOString().slice(0, 16).replace('T', ' ');
              }
              return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')} ${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
            }
            return String(rawTs).slice(0, 16).replace('T', ' ');
          };

          tbody.innerHTML = closedTrades.map(t => {
            const isLong = (t.side || '').toUpperCase() === 'LONG' || (t.side || '').toUpperCase() === 'BUY';
            const pnl = getTradePnl(t);
            const pnlColor = pnl >= 0 ? '#10b981' : '#ef4444';
            const dateStr = formatTradeDate(t.closed_at || t.closedAt || t.opened_at || t.openedAt);
            const currentTag = t.setup_tag || t.setupTag || '';
            const currentNotes = t.notes || '';
            const entryP = Number(t.entry_price ?? t.entryPrice);
            const exitP = Number(t.exit_price ?? t.exitPrice);
            const tagOptions = DEFAULT_TAGS.includes(currentTag) || !currentTag
              ? DEFAULT_TAGS
              : [currentTag, ...DEFAULT_TAGS];

            return `
              <tr data-trade-id="${esc(t.id)}" style="border-bottom: 1px solid var(--border-color);">
                <td style="color: var(--text-muted); font-size: 0.75rem;">#${esc(t.id)}</td>
                <td style="font-size: 0.72rem; color: var(--text-muted);">${esc(dateStr)}</td>
                <td style="font-weight: 700; color: var(--text-main);">${esc(t.symbol)}</td>
                <td><span style="color: ${isLong ? '#10b981' : '#ef4444'}; font-weight: 700;">${isLong ? 'LONG' : 'SHORT'}</span></td>
                <td style="font-family: monospace;">${Number.isFinite(entryP) ? esc(this.formatSymbolPrice(t.symbol, entryP)) : '--'}</td>
                <td style="font-family: monospace;">${Number.isFinite(exitP) ? esc(this.formatSymbolPrice(t.symbol, exitP)) : '--'}</td>
                <td style="color: ${pnlColor}; font-weight: 700; font-family: monospace;">${pnl >= 0 ? '+' : ''}$${pnl.toFixed(2)}</td>
                <td>
                  <select class="form-select journal-tag-select" style="font-size: 0.72rem; padding: 2px 4px; min-width: 105px;">
                    <option value="" ${!currentTag ? 'selected' : ''}>-- No Tag --</option>
                    ${tagOptions.map(tg => `<option value="${esc(tg)}" ${currentTag === tg ? 'selected' : ''}>${esc(tg)}</option>`).join('')}
                  </select>
                </td>
                <td>
                  <input type="text" class="form-input journal-notes-input" value="${esc(currentNotes)}" placeholder="Entry reason, emotions, mistakes..." style="font-size: 0.72rem; padding: 2px 6px; width: 100%; min-width: 140px;" />
                </td>
                <td style="text-align: right;">
                  <button class="btn btn-xs btn-primary journal-save-btn" title="Save Journal Entry">💾 Save</button>
                </td>
              </tr>
            `;
          }).join('');
        } catch (e) {
          console.error('Failed to render journal:', e);
        }
      };

      // Re-render when switching to Journal dock tab
      document.querySelectorAll('.dock-tab-btn[data-dock="trading-journal"]').forEach(btn => {
        btn.addEventListener('click', () => {
          renderJournal();
        });
      });

      this.renderJournal = renderJournal;
    },

    // --- 5. Ctrl+K Command Palette ---
    setupCommandPalette() {
      const dialog = document.getElementById('dialog-command-palette');
      const input = document.getElementById('cmd-palette-input');
      const resultsContainer = document.getElementById('cmd-palette-results');
      const openBtn = document.getElementById('btn-open-cmd-palette');

      if (!dialog || !input || !resultsContainer) return;

      const COMMANDS = [
        // Symbols
        { title: 'BTCUSDT (Bitcoin)', category: 'Symbol', icon: '₿', action: () => this.app.switchSymbolOnActivePane('BTCUSDT') },
        { title: 'ETHUSDT (Ethereum)', category: 'Symbol', icon: 'Ξ', action: () => this.app.switchSymbolOnActivePane('ETHUSDT') },
        { title: 'SOLUSDT (Solana)', category: 'Symbol', icon: '◎', action: () => this.app.switchSymbolOnActivePane('SOLUSDT') },
        { title: 'BNBUSDT (Binance Coin)', category: 'Symbol', icon: '🟡', action: () => this.app.switchSymbolOnActivePane('BNBUSDT') },
        { title: 'XRPUSDT (Ripple)', category: 'Symbol', icon: '✕', action: () => this.app.switchSymbolOnActivePane('XRPUSDT') },
        { title: 'AAPL (Apple)', category: 'Symbol', icon: '🍎', action: () => this.app.switchSymbolOnActivePane('AAPL') },
        { title: 'NVDA (NVIDIA)', category: 'Symbol', icon: '🟢', action: () => this.app.switchSymbolOnActivePane('NVDA') },
        { title: 'TSLA (Tesla)', category: 'Symbol', icon: '⚡', action: () => this.app.switchSymbolOnActivePane('TSLA') },
        { title: 'SPY (S&P 500 ETF)', category: 'Symbol', icon: '📈', action: () => this.app.switchSymbolOnActivePane('SPY') },
        { title: 'QQQ (Nasdaq 100 ETF)', category: 'Symbol', icon: '📊', action: () => this.app.switchSymbolOnActivePane('QQQ') },
        { title: 'GC=F (Gold Futures)', category: 'Symbol', icon: '🥇', action: () => this.app.switchSymbolOnActivePane('GC=F') },

        // Timeframes
        { title: 'Timeframe: 1m (1 Minute)', category: 'Timeframe', icon: '⏱', action: () => this.app.switchIntervalOnActivePane('1m') },
        { title: 'Timeframe: 5m (5 Minutes)', category: 'Timeframe', icon: '⏱', action: () => this.app.switchIntervalOnActivePane('5m') },
        { title: 'Timeframe: 15m (15 Minutes)', category: 'Timeframe', icon: '⏱', action: () => this.app.switchIntervalOnActivePane('15m') },
        { title: 'Timeframe: 1h (1 Hour)', category: 'Timeframe', icon: '⏱', action: () => this.app.switchIntervalOnActivePane('1h') },
        { title: 'Timeframe: 4h (4 Hours)', category: 'Timeframe', icon: '⏱', action: () => this.app.switchIntervalOnActivePane('4h') },
        { title: 'Timeframe: 1D (Daily)', category: 'Timeframe', icon: '📅', action: () => this.app.switchIntervalOnActivePane('1D') },
        { title: 'Timeframe: 1W (Weekly)', category: 'Timeframe', icon: '📅', action: () => this.app.switchIntervalOnActivePane('1W') },

        // Chart Types
        { title: 'Chart: Candlesticks', category: 'Chart Type', icon: '🕯', action: () => this.setChartType('candles') },
        { title: 'Chart: Hollow Candles', category: 'Chart Type', icon: '🕯', action: () => this.setChartType('hollow') },
        { title: 'Chart: Heikin-Ashi', category: 'Chart Type', icon: '📊', action: () => this.setChartType('heikin') },
        { title: 'Chart: Renko Bricks', category: 'Chart Type', icon: '🧱', action: () => this.setChartType('renko') },
        { title: 'Chart: Three-Line Break', category: 'Chart Type', icon: '📉', action: () => this.setChartType('linebreak') },
        { title: 'Chart: Line', category: 'Chart Type', icon: '📈', action: () => this.setChartType('line') },
        { title: 'Chart: Area', category: 'Chart Type', icon: '🏔', action: () => this.setChartType('area') },

        // Drawing Tools
        { title: 'Tool: Pointer / Pan (Esc)', category: 'Tool', icon: '↖', action: () => this.selectTool('cursor') },
        { title: 'Tool: Trend Line (Alt+T)', category: 'Tool', icon: '╱', action: () => this.selectTool('trendline') },
        { title: 'Tool: Horizontal Line (Alt+H)', category: 'Tool', icon: '―', action: () => this.selectTool('horizontal') },
        { title: 'Tool: Parallel Channel', category: 'Tool', icon: '⫽', action: () => this.selectTool('channel') },
        { title: 'Tool: Fib Retracement (Alt+G)', category: 'Tool', icon: '≡', action: () => this.selectTool('fib') },
        { title: 'Tool: Trend-Based Fib Extension', category: 'Tool', icon: '⇲', action: () => this.selectTool('fibext') },
        { title: 'Tool: Anchored VWAP', category: 'Tool', icon: '⚓', action: () => this.selectTool('avwap') },
        { title: '🩸 Toggle Bloodbath & Tattoo Sentiment Index', category: 'Indicator', icon: '🩸', action: () => document.getElementById('ind-sentiment-extreme')?.click() },
        { title: 'Undo Drawing (Ctrl+Z)', category: 'Action', icon: '↶', action: () => this.app.state?.panes[this.app.state.activeSlotIndex]?.undo() },
        { title: 'Redo Drawing (Ctrl+Y)', category: 'Action', icon: '↷', action: () => this.app.state?.panes[this.app.state.activeSlotIndex]?.redo() },

        // Actions & Docks
        { title: '🤖 Open Venice AI Studio', category: 'Dock', icon: '🤖', action: () => this.openDockTab('ai-studio') },
        { title: '✨ Run Venice AI Analysis (Alt+A)', category: 'Action', icon: '✨', action: () => { this.openDockTab('ai-studio'); window.OmniVeniceAI?.runAnalysis?.(); } },
        { title: '📊 Open Market Screener', category: 'Dock', icon: '📊', action: () => this.openDockTab('market-screener') },
        { title: '🎲 Open Prediction Markets (Polymarket & Kalshi)', category: 'Dock', icon: '🎲', action: () => this.openDockTab('predictions') },
        { title: '📓 Open Trading Journal', category: 'Dock', icon: '📓', action: () => this.openDockTab('trading-journal') },
        { title: '💼 Open Portfolio Dashboard', category: 'Dock', icon: '💼', action: () => this.openDockTab('portfolio') },
        { title: '📅 Open Economic Calendar', category: 'Dock', icon: '📅', action: () => this.openDockTab('calendar') },
        { title: '🧪 Run Strategy Backtest', category: 'Dock', icon: '🧪', action: () => { this.openDockTab('strategy-tester'); document.getElementById('btn-run-backtest')?.click(); } },
        { title: '💻 Open Pine Script Studio', category: 'Dock', icon: '💻', action: () => this.openDockTab('script-studio') },
        { title: '📈 Open Paper Trading Terminal', category: 'Dock', icon: '📈', action: () => this.openDockTab('paper-trading') },
        { title: '⚖ Compare Symbol with Active Chart', category: 'Action', icon: '⚖', action: () => document.getElementById('btn-compare-symbol')?.click() },
        { title: '🧹 Clear Compare Overlays', category: 'Action', icon: '🧹', action: () => this.app.clearCompareSeries?.() },
        { title: '📦 Full Backup Workspace JSON', category: 'Action', icon: '📦', action: () => document.getElementById('btn-export-backup')?.click() },
        { title: '🧹 მონაცემების დარესეტება (Reset Data)', category: 'Action', icon: '🧹', action: () => document.getElementById('btn-open-reset-modal')?.click() },
        { title: '🧲 Toggle Magnet Mode (Alt+M)', category: 'Action', icon: '🧲', action: () => document.getElementById('btn-magnet-toggle')?.click() },
        { title: '⛶ Maximize Main Chart Pane (Hide Subpanes, Alt+F)', category: 'Action', icon: '⛶', action: () => window.OmniStudioApp?.toggleMaximizeMainChart?.() },
        { title: '⛶ Toggle Fullscreen', category: 'Action', icon: '⛶', action: () => document.getElementById('btn-fullscreen')?.click() }
      ];

      let selectedIndex = 0;
      let currentMatches = [];
      const esc = this.esc.bind(this);

      const getAllCommands = () => {
        const dynamicCommands = [...COMMANDS];
        const watchlist = this.app.state?.watchlist || [];
        const existingSymbols = new Set([
          'BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'BNBUSDT', 'XRPUSDT',
          'AAPL', 'NVDA', 'TSLA', 'SPY', 'QQQ', 'GC=F'
        ]);
        for (const item of watchlist) {
          if (item && item.symbol && !existingSymbols.has(item.symbol)) {
            existingSymbols.add(item.symbol);
            dynamicCommands.push({
              title: `${item.symbol} (${item.display_name || item.displayName || item.name || item.symbol})`,
              category: 'Symbol',
              icon: '🪙',
              action: () => this.app.switchSymbolOnActivePane(item.symbol)
            });
          }
        }
        return dynamicCommands;
      };

      const updateSelectionInPlace = () => {
        resultsContainer.querySelectorAll('.cmd-palette-item').forEach((el, idx) => {
          const isSel = idx === selectedIndex;
          el.classList.toggle('selected', isSel);
          if (isSel) el.scrollIntoView({ block: 'nearest' });
        });
      };

      resultsContainer.addEventListener('click', (e) => {
        const el = e.target.closest('.cmd-palette-item');
        if (!el) return;
        const idx = parseInt(el.dataset.idx, 10);
        if (currentMatches[idx]) {
          dialog.close();
          currentMatches[idx].action();
        }
      });

      const renderMatches = () => {
        const query = (input.value || '').trim().toLowerCase();
        const allCommands = getAllCommands();
        currentMatches = query === '' ? allCommands.slice(0, 16) : allCommands.filter(cmd =>
          cmd.title.toLowerCase().includes(query) || cmd.category.toLowerCase().includes(query)
        ).slice(0, 24);

        if (currentMatches.length === 0) {
          resultsContainer.innerHTML = '<div style="padding: 1.5rem; text-align: center; color: var(--text-muted); font-size: 0.85rem;">No matching commands found.</div>';
          return;
        }

        selectedIndex = Math.max(0, Math.min(selectedIndex, currentMatches.length - 1));

        resultsContainer.innerHTML = currentMatches.map((cmd, idx) => `
          <div class="cmd-palette-item ${idx === selectedIndex ? 'selected' : ''}" data-idx="${idx}">
            <div class="cmd-palette-item-left">
              <span class="cmd-palette-item-icon" style="font-size: 1.1rem; width: 22px; text-align: center;">${cmd.icon || '⚡'}</span>
              <span class="cmd-palette-item-title" style="font-weight: 500;">${esc(cmd.title)}</span>
            </div>
            <span class="cmd-palette-category">${esc(cmd.category)}</span>
          </div>
        `).join('');
      };

      const openPalette = () => {
        input.value = '';
        selectedIndex = 0;
        renderMatches();
        dialog.showModal();
        setTimeout(() => input.focus(), 50);
      };

      if (openBtn) openBtn.addEventListener('click', openPalette);

      window.addEventListener('keydown', (e) => {
        const isMac = navigator.platform.toUpperCase().indexOf('MAC') >= 0;
        const isMod = isMac ? e.metaKey : e.ctrlKey;
        if (isMod && e.key.toLowerCase() === 'k') {
          e.preventDefault();
          if (dialog.open) dialog.close();
          else openPalette();
        }
      });

      input.addEventListener('input', () => {
        selectedIndex = 0;
        renderMatches();
      });

      input.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          if (currentMatches.length > 0) {
            selectedIndex = (selectedIndex + 1) % currentMatches.length;
            updateSelectionInPlace();
          }
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          if (currentMatches.length > 0) {
            selectedIndex = (selectedIndex - 1 + currentMatches.length) % currentMatches.length;
            updateSelectionInPlace();
          }
        } else if (e.key === 'Enter') {
          e.preventDefault();
          if (currentMatches[selectedIndex]) {
            dialog.close();
            currentMatches[selectedIndex].action();
          }
        }
      });
    },

    setChartType(type) {
      if (this.app && typeof this.app.setChartType === 'function') {
        this.app.setChartType(type);
        this.app.showToast(`Chart style: ${type.toUpperCase()}`, 'info');
        return;
      }
      const activePane = this.app.state?.panes[this.app.state.activeSlotIndex];
      if (activePane) {
        activePane.options.chartType = type;
        const lbl = document.getElementById('lbl-chart-type');
        if (lbl) lbl.textContent = type.toUpperCase();
        document.querySelectorAll('#menu-chart-type button').forEach(b => {
          b.classList.toggle('active', b.dataset.type === type);
        });
        activePane.render();
        this.app.showToast(`Chart style: ${type.toUpperCase()}`, 'info');
      }
    },

    selectTool(tool) {
      const activePane = this.app.state?.panes[this.app.state.activeSlotIndex];
      if (activePane) {
        activePane.currentDrawing = null;
        activePane.waitingForSecondClick = false;
        activePane.waitingForThirdClick = false;
        activePane._thirdClickDragArmedAt = null;
        activePane._thirdClickDragged = false;
        activePane.isSelectingReplayCut = false;
        activePane.activeTool = tool;
        activePane.render();
        document.querySelectorAll('#drawing-toolbar .tool-btn[data-tool]').forEach(b => {
          b.classList.toggle('active', b.dataset.tool === tool);
        });
        this.app.showToast(`Selected tool: ${tool}`, 'info');
      }
    },

    openDockTab(dockName) {
      const dock = document.getElementById('bottom-dock');
      const toggleBtn = document.getElementById('btn-toggle-bottom-dock');
      const isMobile = window.innerWidth <= 900;
      if (isMobile) {
        document.getElementById('studio-sidebar')?.classList.remove('mobile-open');
        document.getElementById('drawing-toolbar')?.classList.remove('mobile-open');
        if (dock) {
          dock.classList.remove('collapsed');
          dock.classList.add('mobile-open');
        }
        document.getElementById('mobile-sheet-backdrop')?.classList.add('active');
        const targetNav = dockName === 'paper-trading' ? 'trade' : 'studio';
        document.querySelectorAll('.mb-nav-item').forEach(item => {
          item.classList.toggle('active', item.dataset.nav === targetNav);
        });
      } else if (dock) {
        dock.classList.remove('collapsed');
      }
      if (toggleBtn) toggleBtn.textContent = '▼';

      document.querySelectorAll('.dock-tab-btn').forEach(b => {
        const isActive = b.dataset.dock === dockName;
        b.classList.toggle('active', isActive);
        if (isActive && b.scrollIntoView) {
          try {
            b.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
          } catch (_) {}
        }
      });
      document.querySelectorAll('.dock-panel').forEach(p => {
        p.classList.toggle('active', p.id === `panel-${dockName}`);
      });
      if (dockName === 'trading-journal' && this.renderJournal) {
        this.renderJournal();
      }
      if (dockName === 'portfolio') {
        if (window.OmniStudioApp && typeof window.OmniStudioApp.renderPortfolio === 'function') {
          window.OmniStudioApp.renderPortfolio();
        }
      }
      if (dockName === 'calendar') {
        if (window.OmniStudioApp && typeof window.OmniStudioApp.loadAndRenderCalendar === 'function') {
          window.OmniStudioApp.loadAndRenderCalendar();
        }
      }
      if (dockName === 'predictions') {
        this.loadPredictionMarkets?.();
      }
      if (dockName === 'ai-studio' && window.OmniVeniceAI?.onTabOpened) {
        window.OmniVeniceAI.onTabOpened();
      }
      window.dispatchEvent(new Event('resize'));
      setTimeout(() => {
        if (this.app?.state?.panes) {
          this.app.state.panes.forEach(p => p && p.resize && p.resize());
        }
        window.dispatchEvent(new Event('resize'));
      }, 210);
    },

    updateCompareBadge() {
      const badge = document.getElementById('compare-overlay-badge');
      const lbl = document.getElementById('lbl-compare-symbol');
      const activePane = this.app?.state?.panes?.[this.app?.state?.activeSlotIndex];
      const series = activePane?.compareSeries;
      if (!badge || !lbl) return;
      if (!Array.isArray(series) || series.length === 0) {
        badge.classList.add('hidden');
        lbl.textContent = '';
        return;
      }
      lbl.textContent = `⚖ ${series.map(s => s.symbol).join(', ')}`;
      badge.classList.remove('hidden');
    },

    // --- 6. Timezone & Quick Tools Wireup ---
    setupTimezoneAndTools() {
      // 1. Timezone selector
      const tzSelect = document.getElementById('select-chart-timezone');
      if (tzSelect) {
        let savedTz = null;
        try { savedTz = localStorage.getItem('ocs.timezone_offset'); } catch (_) {}
        const parsedTz = savedTz !== null ? parseFloat(savedTz) : NaN;
        if (Number.isFinite(parsedTz)) {
          tzSelect.value = savedTz;
          window.OmniTimezoneOffsetHours = parsedTz;
        } else {
          window.OmniTimezoneOffsetHours = 0;
        }

        tzSelect.addEventListener('change', () => {
          const val = parseFloat(tzSelect.value);
          if (!Number.isFinite(val)) return;
          window.OmniTimezoneOffsetHours = val;
          safeSetItem('ocs.timezone_offset', tzSelect.value);
          if (this.app.state?.panes) {
            this.app.state.panes.forEach(p => p && p.render());
          }
          this.renderJournal?.();
          this.app.showToast(`Timezone offset set to UTC${val >= 0 ? '+' : ''}${val}`, 'info');
        });
      }

      // 2. Compare Symbol button & Clear badge
      const btnCompare = document.getElementById('btn-compare-symbol');
      const btnClearCompare = document.getElementById('btn-clear-compare');

      if (btnClearCompare) {
        btnClearCompare.addEventListener('click', () => {
          const activePane = this.app?.state?.panes?.[this.app?.state?.activeSlotIndex];
          if (activePane && typeof activePane.clearCompareSeries === 'function') {
            activePane.clearCompareSeries();
          }
          this.updateCompareBadge();
          this.app?.showToast?.('შედარებითი გრაფიკი გასუფთავდა', 'info');
        });
      }

      if (btnCompare) {
        btnCompare.addEventListener('click', (e) => {
          this.app?.closeStudioDrawer?.(true);
          if (e.shiftKey) {
            this.app.clearCompareSeries?.();
            this.updateCompareBadge();
            return;
          }
          if (typeof this.app.openSymbolSearchModal === 'function') {
            this.app.openSymbolSearchModal({ mode: 'compare' });
          }
        });
      }
      this.updateCompareBadge();

      // 3. Undo / Redo Drawing buttons
      const btnUndo = document.getElementById('btn-undo-drawing');
      if (btnUndo) {
        btnUndo.addEventListener('click', () => {
          const activePane = this.app.state?.panes[this.app.state.activeSlotIndex];
          if (activePane) {
            const ok = activePane.undo();
            if (ok) this.app.showToast('Drawing reverted (Undo ↶)', 'info', 1500);
            else this.app.showToast('Nothing to undo', 'info', 1000);
          }
        });
      }

      const btnRedo = document.getElementById('btn-redo-drawing');
      if (btnRedo) {
        btnRedo.addEventListener('click', () => {
          const activePane = this.app.state?.panes[this.app.state.activeSlotIndex];
          if (activePane) {
            const ok = activePane.redo();
            if (ok) this.app.showToast('Drawing restored (Redo ↷)', 'info', 1500);
            else this.app.showToast('Nothing to redo', 'info', 1000);
          }
        });
      }
    }
  };

  window.OmniProFeatures = OmniProFeatures;

  // Auto-init if app is already initialized
  if (window.OmniStudioApp) {
    OmniProFeatures.init(window.OmniStudioApp);
  }
})();
