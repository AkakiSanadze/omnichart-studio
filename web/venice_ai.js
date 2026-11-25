/**
 * OmniChart Studio - Venice.ai AI Studio Integration Module
 * 100% Private & Local AI Analysis via Venice.ai API (OpenAI Compatible)
 * 
 * Features:
 * - 100% Local-only API key storage (Isolated from Cloud Sync and JSON Backups)
 * - Live model fetching from /api/v1/models with Vision, Reasoning, WebSearch badges
 * - Full Chart Context Builder (OHLCV, Indicators, Sentiment, Orderbook, Drawings, Trades)
 * - Canvas Screenshot Vision Support (Multimodal)
 * - 5 Specialized Pro Prompt Templates + Custom Prompt Manager
 * - SSE Token-by-Token Streaming
 * - Actionable AI: 1-Click S/R Level Drawing on Chart, Paper Trading Setup & Script Studio
 */

(function () {
  'use strict';

  const STORAGE_KEY_LOCAL = '__venice_local_api_key';
  const STORAGE_KEY_SESSION = '__venice_session_api_key';
  const STORAGE_KEY_MODE = '__venice_storage_mode';
  const STORAGE_KEY_MODEL = 'ocs.ai_selected_model';
  const STORAGE_KEY_CUSTOM_PROMPTS = 'ocs.ai_custom_prompts';
  const STORAGE_KEY_CHAT_HISTORY = 'ocs.ai_chat_history';

  const VENICE_API_BASE = 'https://api.venice.ai/api/v1';

  const FALLBACK_MODELS = [
    {
      id: 'gemini-3-8-flash',
      name: 'Gemini 3.8 Flash',
      vision: true,
      reasoning: true,
      webSearch: true,
      uncensored: false,
      desc: 'Google Frontier fast multimodal model with reasoning & web search'
    },
    {
      id: 'gemini-4-argon',
      name: 'Gemini 4 Argon',
      vision: true,
      reasoning: true,
      webSearch: true,
      uncensored: false,
      desc: 'Top tier Google model for complex engineering and deep analysis'
    },
    {
      id: 'gemini-3-7-flash',
      name: 'Gemini 3.7 Flash',
      vision: true,
      reasoning: true,
      webSearch: true,
      uncensored: false,
      desc: 'Fast multimodal reasoning model'
    },
    {
      id: 'qwen-3-8-max',
      name: 'Qwen 3.8 Max',
      vision: true,
      reasoning: true,
      webSearch: true,
      uncensored: false,
      desc: 'Alibaba leading reasoning & vision model'
    },
    {
      id: 'z-ai-glm-5-3',
      name: 'GLM 5.3',
      vision: false,
      reasoning: true,
      webSearch: true,
      uncensored: false,
      desc: 'Deep reasoning open weights powerhouse'
    },
    {
      id: 'venice-uncensored-1-2',
      name: 'Venice Uncensored 1.2',
      vision: true,
      reasoning: false,
      webSearch: true,
      uncensored: true,
      desc: 'Zero-censor open-weights model'
    }
  ];

  const BUILTIN_PROMPTS = [
    {
      id: 'full_setup',
      title: '📊 სრული სეტაპი & დონეები',
      badge: 'S/R & Trade',
      desc: 'ტრენდის, ინდიკატორების, ძირითადი S/R დონეების და მკაფიო სავაჭრო გეგმის ანალიზი',
      prompt: `ჩაატარე ამ აქტივის სრული, პროფესიონალური ტექნიკური ანალიზი მიმდინარე ჩარტის მონაცემებისა და ინდიკატორების მიხედვით.

გთხოვთ, თქვენი პასუხი სტრუქტურულად ჩამოაყალიბოთ შემდეგ სექციებად:
1. 📈 **მიმდინარე საბაზრო სტრუქტურა და ტრენდი**: (ფასის მოძრაობა, იმპულსი, High/Low სტრუქტურა)
2. 🔬 **ინდიკატორების კონფლუენცია**: (RSI, MACD, Moving Averages, SuperTrend, Bloodbath & Tattoo სენტიმენტი)
3. 🧱 **Orderbook & ლიკვიდურობა**: (მსხვილი Bid/Ask კედლები და წნეხი)
4. 🎯 **მხარდაჭერისა და წინააღმდეგობის საკვანძო დონეები**: (მკაფიო ფასები Support 1/2 და Resistance 1/2)
5. ⚡ **კონკრეტული სავაჭრო გეგმა (Trade Setup)**:
   - მიმართულება: (BUY / LONG ან SELL / SHORT ან WAIT)
   - ორდერის ტიპი: (LIMIT ან MARKET)
   - შესვლის ოპტიმალური ფასი (Entry Price)
   - Stop Loss ფასი და % რისკი
   - Take Profit 1 & Take Profit 2 ფასები
   - Risk to Reward (R:R) თანაფარდობა

პასუხის ბოლოს აუცილებლად დაურთე <omnichart-actions> JSON ბლოკი ზუსტი დონეებითა და ტრეიდის პარამეტრებით, რათა 1 კლიკით დავხაზო ჩარტზე.`
    },
    {
      id: 'orderbook_whale',
      title: '🐋 Orderbook & Whale კედლები',
      badge: 'Liquidity',
      desc: 'სიღრმის წიგნის, სპრედის, იმბალანსისა და დიდი ლიკვიდურობის კედლების ანალიზი',
      prompt: `გააანალიზე მიმდინარე Orderbook სიღრმე, Bid/Ask იმბალანსი და მსხვილი მოთამაშეების (Whale Walls) განლაგება.

მოიცავი:
1. ⚖️ **მყიდველებისა და გამყიდველების რეალური წნეხი** (Bid vs Ask Imbalance %)
2. 🛡️ **მთავარი Bid Support Walls** — სად დგას მსხვილი ყიდვის ორდერები?
3. 🚧 **მთავარი Ask Resistance Walls** — სად არის გადაულახავი გაყიდვის კედელი?
4. 🧲 **Liquidity Sweep / Stop Hunt ალბათობა** — რომელი დონის გატესტვას და ლიკვიდურობის წაღებას ცდილობს მარკეტმეიკერი?
5. ⚡ **სკალპინგის / ინტრადეი რეკომენდაცია** მოკლე დროით.

დაურთე <omnichart-actions> JSON ბლოკი აღმოჩენილი Bid/Ask კედლების დონეებით.`
    },
    {
      id: 'mtf_smc',
      title: '⚖️ MTF & Smart Money / Wyckoff',
      badge: 'SMC/Wyckoff',
      desc: 'ვაიკოფის ფაზები (Accumulation/Distribution), Fair Value Gap და ბაზრის ხასიათი',
      prompt: `შეაფასე ეს გრაფიკი Smart Money Concepts (SMC) და Wyckoff-ის მეთოდოლოგიით.

1. 🏛️ **Wyckoff-ის მიმდინარე ფაზა**: (აკუმულაცია, მარკაფი, დისტრიბუცია თუ მარკდაუნი?)
2. 📦 **Order Block-ები და Fair Value Gaps (FVG)**
3. 🔄 **Change of Character (CHoCH) და Break of Structure (BOS)**
4. 🎯 **Premium vs Discount ზონები** — სად ვიმყოფებით ახლა?
5. 💡 **ინსტიტუციონალური გეგმა** და დაბრუნების სამიზნეები.

დაურთე <omnichart-actions> JSON ბლოკი OB/FVG დონეებით.`
    },
    {
      id: 'pine_generator',
      title: '💻 Pine/JS სკრიპტის გენერატორი',
      badge: 'Code Engine',
      desc: 'OmniChart Studio Script Studio-სთვის სრული, მუშა ინდიკატორის ან სიგნალის გენერაცია',
      prompt: `შექმენი მორგებული JavaScript ინდიკატორი/სტრატეგია OmniChart Script Studio-სთვის.
სკრიპტი უნდა იყოს 100%-ით თავსებადი ჩვენს ძრავთან და გამოიყენოს ჩაშენებული ფუნქციები:
- \`ta.ema(src, len)\`, \`ta.sma(src, len)\`, \`ta.rsi(src, len)\`, \`ta.macd(src, fast, slow, sig)\`
- \`ta.stoch(src, h, l, len)\`, \`ta.atr(len)\`, \`ta.crossover(a, b)\`, \`ta.crossunder(a, b)\`
- \`plot(series, { name, color, width })\`
- \`hline(level, { color, dashed, label })\`
- \`plotshape(condition, { location: 'belowbar'|'abovebar', color, shape: 'triangleup'|'triangledown', text })\`

ინდიკატორის ამოცანა: აღმოაჩინოს ძლიერი მამოძრავებელი იმპულსი, გაფილტროს ხმაური და დასვას მკაფიო BUY / SELL სიგნალები.
დაწერე სუფთა, გამართული JavaScript კოდი \`\`\`javascript ბლოკში და აუხსენი მისი მუშაობის ლოგიკა.`
    },
    {
      id: 'portfolio_coach',
      title: '🧪 პორტფელის & რისკის ქოუჩი',
      badge: 'Risk/Coach',
      desc: 'ღია პოზიციების, ისტორიის, დრაუდაუნისა და რისკ-მენეჯმენტის ანალიზი',
      prompt: `შეაფასე ჩემი მიმდინარე სავაჭრო სტატუსი, ღია პოზიციები და რისკის პარამეტრები.

გააანალიზე:
1. 📊 **ღია პოზიციების რისკი და ექსპოზიცია** მიმდინარე ბაზრის მიმართ
2. ⚖️ **Stop Loss / Take Profit ლოგიკა** — რამდენად სწორად არის დასმული დონეები?
3. 📉 **დრაუდაუნის კონტროლი და კაპიტალის დაცვა**
4. 🧠 **ფსიქოლოგიური & დისციპლინარული რჩევები** ამ საბაზრო პირობებში.

მიეცი კონკრეტული რეკომენდაციები პოზიციების მართვაზე.`
    },
    {
      id: 'prediction_edge',
      title: '🎲 პრედიქშენ ბაზრის ანალიზი (Odds & Edge)',
      badge: 'Polymarket/Kalshi',
      desc: 'ალბათობის (0–100%), Orderbook კედლების, იმპულსის და Fair Value Edge-ის შეფასება',
      prompt: `გააანალიზე მიმდინარე პრედიქშენ მარკეტის კონტრაქტი (ან მაკრო-ივენთების ალბათობა) Polymarket / Kalshi-ს მონაცემებით.

მოიცავი:
1. 🎲 **ნაგულისხმევი ალბათობა (Implied Odds %)** და რეალური მოლოდინის (Fair Value) შეფასება
2. 🧱 **Orderbook ლიკვიდობა და Bid/Ask კედლები** — რომელ პროცენტულ ნიშნულზე დგას მსხვილი მოთამაშეების მხარდაჭერა/წინააღმდეგობა?
3. 📈 **ალბათობის იმპულსი და კორელაცია** (როგორ აისახება ეს მაკრო/კრიპტო ფასებზე?)
4. ⚡ **კონკრეტული Edge / სტრატეგია**: YES (BUY) თუ NO (SELL) პოზიცია 0–100 შკალაზე, Entry %, SL % და TP % დონეებით.

დაურთე <omnichart-actions> JSON ბლოკი ზუსტი 0–100% დონეებით.`
    }
  ];

  function safeStorageGet(storage, key, fallback = '') {
    try {
      const val = storage && storage.getItem(key);
      return val !== null && val !== undefined ? val : fallback;
    } catch (_) {
      return fallback;
    }
  }

  function safeStorageSet(storage, key, val) {
    try {
      if (storage) storage.setItem(key, val);
    } catch (_) {}
  }

  function safeStorageRemove(storage, key) {
    try {
      if (storage) storage.removeItem(key);
    } catch (_) {}
  }

  function safeSetItem(key, val) {
    safeStorageSet(window.localStorage, key, val);
  }

  function safeGetJSON(key, fallback) {
    try {
      const raw = window.localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (_) {
      return fallback;
    }
  }

  const OmniVeniceAI = {
    app: null,
    models: [...FALLBACK_MODELS],
    activeAbortController: null,
    isStreaming: false,
    _initialized: false,
    _modelsFetchedOnce: false,
    _analysisSeq: 0,

    init(app) {
      if (app) this.app = app;
      if (this._initialized && this.app) return;
      this._initialized = true;
      this.setupUI();
      this.loadSavedSettings();
      this.renderModelsDropdown();
    },

    // --- 1. API Key & Security Management ---
    getApiKey() {
      const mode = safeStorageGet(window.localStorage, STORAGE_KEY_MODE, 'local');
      if (mode === 'session') {
        return safeStorageGet(window.sessionStorage, STORAGE_KEY_SESSION, '').trim();
      }
      return safeStorageGet(window.localStorage, STORAGE_KEY_LOCAL, '').trim();
    },

    saveApiKey(key, mode = 'local') {
      const cleanKey = (key || '').trim();
      safeSetItem(STORAGE_KEY_MODE, mode);
      if (mode === 'session') {
        safeStorageSet(window.sessionStorage, STORAGE_KEY_SESSION, cleanKey);
        safeStorageRemove(window.localStorage, STORAGE_KEY_LOCAL);
      } else {
        safeSetItem(STORAGE_KEY_LOCAL, cleanKey);
        safeStorageRemove(window.sessionStorage, STORAGE_KEY_SESSION);
      }
      this.updateKeyStatusUI();
    },

    clearApiKey() {
      safeStorageRemove(window.localStorage, STORAGE_KEY_LOCAL);
      safeStorageRemove(window.sessionStorage, STORAGE_KEY_SESSION);
      const input = document.getElementById('venice-api-key-input');
      if (input) {
        input.value = '';
        input.type = 'password';
      }
      const toggleBtn = document.getElementById('btn-toggle-venice-key');
      if (toggleBtn) toggleBtn.textContent = '👁';
      this.updateKeyStatusUI();
      if (this.app?.showToast) {
        this.app.showToast('Venice API Key წაიშალა მოწყობილობიდან', 'info');
      }
    },

    updateKeyStatusUI() {
      const statusEl = document.getElementById('venice-key-status');
      const input = document.getElementById('venice-api-key-input');
      const key = this.getApiKey();
      const mode = safeStorageGet(window.localStorage, STORAGE_KEY_MODE, 'local');

      if (!statusEl) return;

      if (key) {
        const masked = key.slice(0, 7) + '••••••••' + (key.length > 12 ? key.slice(-4) : '');
        statusEl.innerHTML = `<span style="color:#10b981;">● აქტიურია (${mode === 'session' ? 'სესია' : 'ლოკალური'}): ${this.escapeHtml(masked)}</span>`;
        if (input && !input.value) {
          input.placeholder = masked;
        }
      } else {
        statusEl.innerHTML = `<span style="color:#f59e0b;">● გასაღები არ არის შეყვანილი</span>`;
        if (input) input.placeholder = 'vapi_... (Venice API Key)';
      }
    },

    // --- 2. Live Models Fetching ---
    async fetchModels(showToasts = true) {
      const refreshBtn = document.getElementById('btn-refresh-venice-models');

      if (refreshBtn) refreshBtn.disabled = true;

      try {
        const apiKey = this.getApiKey();
        const headers = { 'Accept': 'application/json' };
        if (apiKey) {
          headers['Authorization'] = `Bearer ${apiKey}`;
        }

        const nativeFetch = window._nativeFetch || window.fetch;
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 10000);
        let resp;
        try {
          resp = await nativeFetch(`${VENICE_API_BASE}/models?type=text`, {
            method: 'GET',
            headers,
            signal: ctrl.signal
          });
        } finally {
          clearTimeout(timer);
        }

        if (resp.ok) {
          const json = await resp.json();
          const list = Array.isArray(json.data) ? json.data : [];
          if (list.length > 0) {
            this.models = list.map(m => {
              const spec = m.model_spec || {};
              const caps = spec.capabilities || {};
              const traits = spec.traits || [];
              return {
                id: m.id,
                name: spec.name || m.id,
                vision: !!caps.supportsVision,
                reasoning: !!caps.supportsReasoning,
                webSearch: !!caps.supportsWebSearch,
                uncensored: traits.includes('most_uncensored') || m.id.includes('uncensored'),
                desc: spec.description || ''
              };
            });

            // Prioritize top recommended models
            const priorityIds = ['gemini-3-8-flash', 'gemini-4-argon', 'gemini-3-7-flash', 'qwen-3-8-max', 'z-ai-glm-5-3', 'venice-uncensored-1-2'];
            this.models.sort((a, b) => {
              const idxA = priorityIds.indexOf(a.id);
              const idxB = priorityIds.indexOf(b.id);
              if (idxA !== -1 && idxB !== -1) return idxA - idxB;
              if (idxA !== -1) return -1;
              if (idxB !== -1) return 1;
              return (a.name || a.id).localeCompare(b.name || b.id);
            });

            if (showToasts && this.app?.showToast) {
              this.app.showToast(`ჩაიტვირთა ${this.models.length} მოდელი Venice.ai-დან`, 'success');
            }
          }
        } else if (showToasts && this.app?.showToast) {
          this.app.showToast(`Venice.ai მოდელების ჩატვირთვა ვერ მოხერხდა (HTTP ${resp.status})`, 'warn');
        }
      } catch (err) {
        console.warn('Venice.ai models fetch failed, using fallback list:', err);
        if (!this.models || this.models.length === 0) {
          this.models = [...FALLBACK_MODELS];
        }
        if (showToasts && this.app?.showToast) {
          this.app.showToast(`მოდელების ჩატვირთვა ვერ მოხერხდა (${err?.message || 'Network error'})`, 'warn');
        }
      } finally {
        if (refreshBtn) refreshBtn.disabled = false;
        this.renderModelsDropdown();
      }
    },

    renderModelsDropdown() {
      const select = document.getElementById('venice-model-select');
      if (!select) return;

      if (!this.models || this.models.length === 0) {
        this.models = [...FALLBACK_MODELS];
      }

      const savedModel = localStorage.getItem(STORAGE_KEY_MODEL) || 'gemini-3-8-flash';
      select.innerHTML = '';

      this.models.forEach(m => {
        const opt = document.createElement('option');
        opt.value = m.id;
        const badges = [];
        if (m.vision) badges.push('👁 Vision');
        if (m.reasoning) badges.push('🧠 Reasoning');
        if (m.webSearch) badges.push('🌐 Web');
        if (m.uncensored) badges.push('🔓 Uncensored');
        const badgeStr = badges.length > 0 ? ` [${badges.join(' · ')}]` : '';
        opt.textContent = `${m.name || m.id}${badgeStr}`;
        if (m.id === savedModel) opt.selected = true;
        select.appendChild(opt);
      });

      // If saved model wasn't in list, select first
      if (!select.value && select.options.length > 0) {
        select.selectedIndex = 0;
      }

      this.updateModelBadges();
    },

    updateModelBadges() {
      const select = document.getElementById('venice-model-select');
      const badgesContainer = document.getElementById('venice-model-badges');
      if (!select || !badgesContainer) return;

      const currentId = select.value;
      const model = this.models.find(m => m.id === currentId);
      if (!model) {
        badgesContainer.innerHTML = '';
        return;
      }

      const tags = [];
      if (model.vision) tags.push('<span class="ai-badge badge-vision" title="მხარს უჭერს ჩარტის სურათის გაანალიზებას">👁 Vision</span>');
      if (model.reasoning) tags.push('<span class="ai-badge badge-reasoning" title="ჩართულია ღრმა აზროვნება">🧠 Reasoning</span>');
      if (model.webSearch) tags.push('<span class="ai-badge badge-web" title="ინტერნეტში ცოცხალი ძებნა">🌐 Web Search</span>');
      if (model.uncensored) tags.push('<span class="ai-badge badge-uncensored" title="შეუზღუდავი მოდელი">🔓 Uncensored</span>');

      badgesContainer.innerHTML = tags.join(' ');

      // Also auto-toggle Vision checkbox state warning
      const visionCheck = document.getElementById('ai-include-vision');
      if (visionCheck && !model.vision) {
        visionCheck.disabled = true;
        visionCheck.parentElement.style.opacity = '0.5';
        visionCheck.parentElement.title = 'ეს მოდელი არ უჭერს მხარს გამოსახულების ანალიზს (Vision)';
      } else if (visionCheck) {
        visionCheck.disabled = false;
        visionCheck.parentElement.style.opacity = '1';
        visionCheck.parentElement.title = 'ჩარტის სქრინშოტის გაგზავნა მოდელთან';
      }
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

    _parseActionNumber(raw) {
      if (typeof raw === 'number') return Number.isFinite(raw) ? raw : NaN;
      if (raw === null || raw === undefined) return NaN;
      const cleaned = String(raw).replace(/[$,%\s]/g, '');
      const v = parseFloat(cleaned);
      return Number.isFinite(v) ? v : NaN;
    },

    // --- 3. Full Context Builder ---
    buildChartContext(effectiveModelId = null) {
      const activePane = this.app?.state?.panes?.[this.app?.state?.activeSlotIndex];
      const rawCandles = activePane && typeof activePane.getActiveCandles === 'function'
        ? activePane.getActiveCandles()
        : (activePane?.candles || []);
      if (!activePane || !Array.isArray(rawCandles) || rawCandles.length === 0) {
        return {
          text: 'ჩარტის მონაცემები მიუწვდომელია.',
          screenshot: null,
          symbol: activePane?.options?.symbol || 'BTCUSDT',
          curPrice: 0
        };
      }

      const candles = rawCandles;
      const lastCandle = candles[candles.length - 1];
      const prevCandle = candles.length > 1 ? candles[candles.length - 2] : lastCandle;
      const symbol = activePane.options.symbol || 'BTCUSDT';
      const interval = activePane.options.interval || '1h';
      const chartType = activePane.options.chartType || 'candles';

      // Price and 24h/recent change
      const curPrice = Number(lastCandle.close);
      const prevClose = Number(prevCandle.close);
      const chgSincePrev = (Number.isFinite(prevClose) && prevClose !== 0 && Number.isFinite(curPrice))
        ? ((curPrice - prevClose) / prevClose * 100)
        : 0;

      // High / Low of last 50 candles
      const sample = candles.slice(-50);
      let high50 = -Infinity, low50 = Infinity;
      sample.forEach(c => {
        if (Number.isFinite(c.high) && c.high > high50) high50 = c.high;
        if (Number.isFinite(c.low) && c.low < low50) low50 = c.low;
      });
      if (!Number.isFinite(high50)) high50 = curPrice;
      if (!Number.isFinite(low50)) low50 = curPrice;

      // Indicators Evaluation
      const indicatorsSummary = [];
      const inds = activePane.indicators || [];
      const closes = candles.map(c => c.close);

      inds.forEach(ind => {
        if (!ind || ind.enabled === false) return;
        const type = (ind.type || '').toUpperCase();
        const ip = ind.params || {};

        try {
          if (type === 'RSI' && typeof IndicatorsEngine !== 'undefined') {
            const rsiFn = IndicatorsEngine.rsi || IndicatorsEngine.calculateRSI;
            if (rsiFn) {
              const rsiLen = ip.period || ip.length || 14;
              const rsiArr = rsiFn.call(IndicatorsEngine, closes, rsiLen);
              const lastRsi = rsiArr[rsiArr.length - 1];
              if (Number.isFinite(lastRsi)) {
                indicatorsSummary.push(`RSI(${rsiLen}): ${lastRsi.toFixed(1)} ${lastRsi >= 70 ? '⚠️ Overbought' : lastRsi <= 30 ? '🟢 Oversold' : ''}`);
              }
            }
          } else if (type === 'MACD' && typeof IndicatorsEngine !== 'undefined') {
            const macdFn = IndicatorsEngine.macd || IndicatorsEngine.calculateMACD;
            if (macdFn) {
              const m = macdFn.call(IndicatorsEngine, closes, ip.fast || 12, ip.slow || 26, ip.signal || 9);
              const lastM = m.macd[m.macd.length - 1];
              const lastS = m.signal[m.signal.length - 1];
              const histArr = m.hist || m.histogram;
              const lastH = histArr ? histArr[histArr.length - 1] : 0;
              if (Number.isFinite(lastM) && Number.isFinite(lastS)) {
                const histVal = Number.isFinite(lastH) ? lastH : 0;
                indicatorsSummary.push(`MACD: line=${this.formatPx(lastM)}, signal=${this.formatPx(lastS)}, hist=${this.formatPx(histVal)} (${histVal >= 0 ? '🟢 Bullish' : '🔴 Bearish'})`);
              }
            }
          } else if (type === 'EMA' && typeof IndicatorsEngine !== 'undefined') {
            const emaFn = IndicatorsEngine.ema || IndicatorsEngine.calculateEMA;
            if (emaFn) {
              const len = ip.period || ip.length || 20;
              const emaArr = emaFn.call(IndicatorsEngine, closes, len);
              const lastEma = emaArr[emaArr.length - 1];
              if (Number.isFinite(lastEma)) indicatorsSummary.push(`EMA(${len}): $${this.formatPx(lastEma)} (${curPrice >= lastEma ? 'Above' : 'Below'})`);
            }
          } else if (type === 'SMA' && typeof IndicatorsEngine !== 'undefined') {
            const smaFn = IndicatorsEngine.sma || IndicatorsEngine.calculateSMA;
            if (smaFn) {
              const len = ip.period || ip.length || 20;
              const smaArr = smaFn.call(IndicatorsEngine, closes, len);
              const lastSma = smaArr[smaArr.length - 1];
              if (Number.isFinite(lastSma)) indicatorsSummary.push(`SMA(${len}): $${this.formatPx(lastSma)} (${curPrice >= lastSma ? 'Above' : 'Below'})`);
            }
          } else if (type === 'SUPERTREND' && typeof IndicatorsEngine !== 'undefined') {
            const stFn = IndicatorsEngine.supertrend || IndicatorsEngine.calculateSuperTrend;
            if (stFn) {
              const st = stFn.call(IndicatorsEngine, candles, ip.atrPeriod || ip.period || 10, ip.factor || ip.mult || 3.0);
              const stArr = st.supertrend || st.trend;
              const lastSt = stArr ? stArr[stArr.length - 1] : null;
              const lastDir = st.direction ? st.direction[st.direction.length - 1] : 1;
              if (Number.isFinite(lastSt)) indicatorsSummary.push(`SuperTrend: $${this.formatPx(lastSt)} (${lastDir === 1 ? '🟢 Bull' : '🔴 Bear'})`);
            }
          } else if (type === 'SENTIMENT_EXTREME' && typeof IndicatorsEngine !== 'undefined') {
            const sentFn = IndicatorsEngine.calculateSentimentExtreme;
            if (sentFn) {
              const sent = sentFn.call(IndicatorsEngine, candles, ip, activePane._futuresMetrics);
              const sentArr = (sent && (sent.sentiment || (sent.plots && sent.plots[0]?.series))) || [];
              const lastScore = sentArr.length > 0 ? sentArr[sentArr.length - 1] : undefined;
              if (Number.isFinite(lastScore)) {
                indicatorsSummary.push(`Bloodbath & Tattoo Sentiment Index: ${lastScore.toFixed(1)}/100 (${lastScore <= 15 ? '🩸 EXTREME PANIC / BLOODBATH BUY' : lastScore >= 85 ? '💀 EUPHORIA / TATTOO SELL' : 'Neutral Zone'})`);
              }
            }
          } else if (type === 'BB' && typeof IndicatorsEngine !== 'undefined') {
            const bbFn = IndicatorsEngine.bollingerBands || IndicatorsEngine.calculateBollingerBands;
            if (bbFn) {
              const len = ip.period || ip.length || 20;
              const mult = ip.mult || 2.0;
              const bb = bbFn.call(IndicatorsEngine, closes, len, mult);
              const u = bb.upper[bb.upper.length - 1];
              const m = bb.middle[bb.middle.length - 1];
              const l = bb.lower[bb.lower.length - 1];
              if (Number.isFinite(u) && Number.isFinite(m) && Number.isFinite(l)) {
                indicatorsSummary.push(`Bollinger Bands(${len},${mult}): Upper=$${this.formatPx(u)}, Mid=$${this.formatPx(m)}, Lower=$${this.formatPx(l)}`);
              }
            }
          } else if (type === 'GAUSSIAN' && typeof IndicatorsEngine !== 'undefined') {
            const gcFn = IndicatorsEngine.gaussianChannel || IndicatorsEngine.calculateGaussianChannel;
            if (gcFn) {
              const per = ip.period || 144;
              const pol = ip.poles || 4;
              const g = gcFn.call(IndicatorsEngine, candles, per, pol, ip.mult || 1.414);
              const top = g.upper[g.upper.length - 1];
              const mid = g.middle ? g.middle[g.middle.length - 1] : (g.filtered ? g.filtered[g.filtered.length - 1] : null);
              const bot = g.lower[g.lower.length - 1];
              const dir = g.direction ? g.direction[g.direction.length - 1] : 1;
              if (Number.isFinite(top) && Number.isFinite(bot)) {
                indicatorsSummary.push(`Gaussian Channel(${per}, ${pol}): Top=$${this.formatPx(top)}, Mid=${Number.isFinite(mid) ? '$' + this.formatPx(mid) : '-'}, Bot=$${this.formatPx(bot)} (${dir === 1 ? '🟢 Bullish' : '🔴 Bearish'})`);
              }
            }
          } else if (type === 'STOCH_RSI' && typeof IndicatorsEngine !== 'undefined') {
            const srsiFn = IndicatorsEngine.stochRsi;
            if (srsiFn) {
              const srsi = srsiFn.call(IndicatorsEngine, closes, ip.rsiPeriod || 14, ip.stochPeriod || 14, ip.kSmooth || 3, ip.dSmooth || 3);
              const lastK = srsi.k[srsi.k.length - 1];
              const lastD = srsi.d[srsi.d.length - 1];
              if (Number.isFinite(lastK)) {
                const dStr = Number.isFinite(lastD) ? lastD.toFixed(1) : '--';
                indicatorsSummary.push(`Stoch RSI: K=${lastK.toFixed(1)}, D=${dStr}`);
              }
            }
          } else if (type === 'KDJ' && typeof IndicatorsEngine !== 'undefined' && IndicatorsEngine.kdj) {
            const period = ip.period || ip.length || 9;
            const signal = ip.signal || ip.smooth || 3;
            const res = IndicatorsEngine.kdj(candles, period, signal);
            const lastK = res.k[res.k.length - 1];
            const lastD = res.d[res.d.length - 1];
            const lastJ = res.j[res.j.length - 1];
            if (Number.isFinite(lastK) && Number.isFinite(lastD) && Number.isFinite(lastJ)) {
              indicatorsSummary.push(`KDJ(${period},${signal}): K=${lastK.toFixed(1)}, D=${lastD.toFixed(1)}, J=${lastJ.toFixed(1)} (${lastJ > lastD ? '🟢 Bullish J>D' : '🔴 Bearish J<=D'})`);
            }
          } else if (type === 'BUFFETT_VALUE' && typeof IndicatorsEngine !== 'undefined' && IndicatorsEngine.calculateBuffettValueOverlay) {
            const bv = IndicatorsEngine.calculateBuffettValueOverlay(candles, ip, activePane._stockFundamentals || null);
            if (bv && bv.hasData && bv.summary) {
              const s = bv.summary;
              const ivStr = Number.isFinite(s.activeFairValue) ? this.formatPx(s.activeFairValue) : '--';
              const mosStr = Number.isFinite(s.activeMosTarget) ? this.formatPx(s.activeMosTarget) : '--';
              const discStr = Number.isFinite(s.discountPct) ? `${s.discountPct >= 0 ? '+' : ''}${s.discountPct.toFixed(1)}%` : '--';
              indicatorsSummary.push(`Warren Buffett Value (${ip.model || 'adaptive'}): Intrinsic=${ivStr} ${bv.currency || 'USD'}, MOS Target=${mosStr}, Discount=${discStr}, Verdict=${s.verdict || '--'}`);
            }
          } else if (type === 'STOCK_VALUATION' && typeof IndicatorsEngine !== 'undefined' && IndicatorsEngine.calculateStockValuationMultiples) {
            const sv = IndicatorsEngine.calculateStockValuationMultiples(candles, ip, activePane._stockFundamentals || null);
            if (sv && sv.hasData && sv.summary) {
              const s = sv.summary;
              indicatorsSummary.push(`Stock Multiples: P/E=${s.pe !== null && s.pe !== undefined ? Number(s.pe).toFixed(1) : '--'}x, P/B=${s.pb !== null && s.pb !== undefined ? Number(s.pb).toFixed(2) : '--'}x, P/FCF=${s.pfcf !== null && s.pfcf !== undefined ? Number(s.pfcf).toFixed(1) : '--'}x, Graham=${s.grahamNumber !== null && s.grahamNumber !== undefined ? this.formatPx(s.grahamNumber) : '--'}`);
            }
          } else if (type === 'BUFFETT_MOAT' && typeof IndicatorsEngine !== 'undefined' && IndicatorsEngine.calculateBuffettMoatScore) {
            const bm = IndicatorsEngine.calculateBuffettMoatScore(candles, ip, activePane._stockFundamentals || null);
            if (bm && bm.hasData && bm.summary) {
              const s = bm.summary;
              indicatorsSummary.push(`Buffett Moat & Quality: Moat=${s.moatScore ?? '--'}/100, F-Score=${s.piotroskiFScore ?? '--'}/9, ROE=${s.roePct !== null && s.roePct !== undefined ? Number(s.roePct).toFixed(1) + '%' : '--'}, D/E=${s.debtToEquity !== null && s.debtToEquity !== undefined ? Number(s.debtToEquity).toFixed(2) : '--'}`);
            }
          } else if (type === 'MACRO_BUFFETT' && typeof IndicatorsEngine !== 'undefined' && IndicatorsEngine.calculateMacroBuffettIndicator) {
            const mb = IndicatorsEngine.calculateMacroBuffettIndicator(candles, ip, activePane._macroBuffettData || null);
            if (mb && mb.hasData && mb.summary) {
              const s = mb.summary;
              indicatorsSummary.push(`Macro Buffett Indicator (US MktCap/GDP): ${s.buffettRatioPct ?? '--'}% (Detrended=${s.detrendedPct ?? '--'}%, ${s.regime || '--'})`);
            }
          } else if (typeof IndicatorsEngine !== 'undefined') {
            const lastVal = (arr) => (Array.isArray(arr) && arr.length > 0 ? arr[arr.length - 1] : null);
            if (type === 'APEX_CYCLE' && IndicatorsEngine.calculateApexCycle) {
              const ax = IndicatorsEngine.calculateApexCycle(candles, ip);
              if (ax?.stats) {
                indicatorsSummary.push(`Apex Cycle: Dir=${ax.position?.[candles.length - 1] === 1 ? '🟢 LONG' : ax.position?.[candles.length - 1] === -1 ? '🔴 SHORT' : 'FLAT'}, WR=${ax.stats.winRate}%, Return=${ax.stats.cumulativePct?.toFixed(1)}%`);
              }
            } else if (type === 'EMA21_DIV' && IndicatorsEngine.calculateEmaStretchDivergence) {
              const esd = IndicatorsEngine.calculateEmaStretchDivergence(candles, ip);
              if (esd?.summary) {
                indicatorsSummary.push(`EMA ${ip.emaLength || 21} Stretch & Div: Stretch=${esd.summary.curStretchPct?.toFixed(2)}%, Tension=${esd.summary.curTension}%, Status=${esd.summary.statusCode}`);
              }
            } else if (type === 'LIQUIDITY_MAP' && IndicatorsEngine.calculateLiquidityHeatmap) {
              const liq = IndicatorsEngine.calculateLiquidityHeatmap(candles, ip, activePane._futuresMetrics, activePane.orderbook);
              if (liq?.summary) {
                const s = liq.summary;
                const abv = s.nearestAbove ? `${this.formatPx(s.nearestAbove.price)} (+${s.nearestAbove.distPct.toFixed(1)}%)` : '--';
                const blw = s.nearestBelow ? `${this.formatPx(s.nearestBelow.price)} (${s.nearestBelow.distPct.toFixed(1)}%)` : '--';
                indicatorsSummary.push(`Liquidity Heatmap: MagnetBias=${s.magnetBias}, Above=${abv}, Below=${blw}`);
              }
            } else if (type === 'SMC_PRO' && IndicatorsEngine.calculateSmartMoneyConcepts) {
              const smc = IndicatorsEngine.calculateSmartMoneyConcepts(candles, ip);
              if (smc?.summary) {
                indicatorsSummary.push(`SMC Pro: Trend=${smc.summary.trend || '--'}, ActiveOBs=${smc.orderBlocks?.length || 0}, ActiveFVGs=${smc.fvgs?.length || 0}`);
              }
            } else if (type === 'ANCHORED_VWAP' && IndicatorsEngine.calculateAnchoredVwap) {
              const av = IndicatorsEngine.calculateAnchoredVwap(candles, ip);
              const hiV = lastVal(av?.highAnchored?.vwap);
              const loV = lastVal(av?.lowAnchored?.vwap);
              indicatorsSummary.push(`Anchored VWAP: HighAVWAP=${Number.isFinite(hiV) ? '$' + this.formatPx(hiV) : '--'}, LowAVWAP=${Number.isFinite(loV) ? '$' + this.formatPx(loV) : '--'}`);
            } else if (type === 'MM_SESSION_LOCK' && IndicatorsEngine.calculateMMSessionLock) {
              const mm = IndicatorsEngine.calculateMMSessionLock(candles, ip);
              if (mm?.stats) indicatorsSummary.push(`MM Playbook #11: LockedWR=${mm.stats.locked?.winRatePct}%, Days=${mm.stats.validDays}`);
            } else if ((type === 'ATR' || type === 'CCI' || type === 'MFI' || type === 'CMF' || type === 'WILLIAMS_R' || type === 'OBV') && IndicatorsEngine[type === 'WILLIAMS_R' ? 'williamsR' : type.toLowerCase()]) {
              const fn = IndicatorsEngine[type === 'WILLIAMS_R' ? 'williamsR' : type.toLowerCase()];
              const arr = type === 'OBV' ? fn.call(IndicatorsEngine, candles) : (type === 'ATR' || type === 'CCI' || type === 'MFI' || type === 'CMF' || type === 'WILLIAMS_R' ? fn.call(IndicatorsEngine, candles, ip.period || ip.length || 14) : []);
              const v = lastVal(arr);
              if (Number.isFinite(v)) indicatorsSummary.push(`${type}: ${Math.abs(v) >= 1000 ? v.toFixed(0) : v.toFixed(2)}`);
            } else if (type === 'ADX' && IndicatorsEngine.adx) {
              const res = IndicatorsEngine.adx(candles, ip.period || 14);
              const v = lastVal(res?.adx);
              if (Number.isFinite(v)) indicatorsSummary.push(`ADX(${ip.period || 14}): ${v.toFixed(1)} (+DI=${lastVal(res.plusDI)?.toFixed(1) ?? '--'}, -DI=${lastVal(res.minusDI)?.toFixed(1) ?? '--'})`);
            } else if (type === 'SAR' && IndicatorsEngine.parabolicSar) {
              const res = IndicatorsEngine.parabolicSar(candles, ip.step || 0.02, ip.maxStep || 0.2);
              const lastPt = lastVal(res);
              if (lastPt && Number.isFinite(lastPt.sar)) indicatorsSummary.push(`Parabolic SAR: $${this.formatPx(lastPt.sar)} (${lastPt.isBull ? '🟢 Bull' : '🔴 Bear'})`);
            } else if (type === 'ICHIMOKU' && IndicatorsEngine.ichimoku) {
              const ich = IndicatorsEngine.ichimoku(candles, ip.convLen || ip.conversion || 9, ip.baseLen || ip.base || 26, ip.spanBLen || ip.spanB || 52, ip.displacement || 26);
              const tenkan = lastVal(ich?.tenkan);
              const kijun = lastVal(ich?.kijun);
              if (Number.isFinite(tenkan) && Number.isFinite(kijun)) indicatorsSummary.push(`Ichimoku: Tenkan=${this.formatPx(tenkan)}, Kijun=${this.formatPx(kijun)}`);
            } else if (type === 'KELTNER' && IndicatorsEngine.keltnerChannels) {
              const kc = IndicatorsEngine.keltnerChannels(candles, ip.length || ip.period || 20, ip.mult || ip.multiplier || 1.5, ip.atrLen || 10);
              if (Number.isFinite(lastVal(kc?.upper))) indicatorsSummary.push(`Keltner: Upper=${this.formatPx(lastVal(kc.upper))}, Lower=${this.formatPx(lastVal(kc.lower))}`);
            } else if (type === 'DONCHIAN' && IndicatorsEngine.donchianChannels) {
              const dc = IndicatorsEngine.donchianChannels(candles, ip.length || 20);
              if (Number.isFinite(lastVal(dc?.upper))) indicatorsSummary.push(`Donchian(${ip.length || 20}): High=${this.formatPx(lastVal(dc.upper))}, Low=${this.formatPx(lastVal(dc.lower))}`);
            } else if ((type === 'FUNDING_RATE' || type === 'OPEN_INTEREST' || type === 'LS_RATIO') && activePane._futuresMetrics) {
              if (type === 'FUNDING_RATE') {
                const fr = IndicatorsEngine.calculateFundingRate(candles, activePane._futuresMetrics.funding || []);
                const r = lastVal(fr?.rates);
                if (Number.isFinite(r)) indicatorsSummary.push(`Funding Rate: ${(r * 100).toFixed(4)}%`);
              } else if (type === 'OPEN_INTEREST') {
                const oi = IndicatorsEngine.calculateOpenInterest(candles, activePane._futuresMetrics.openInterest || []);
                const v = lastVal(oi?.values);
                if (Number.isFinite(v)) indicatorsSummary.push(`Open Interest: ${Math.round(v).toLocaleString()}`);
              } else {
                const lsPts = activePane._futuresMetrics.longShortRatio || activePane._futuresMetrics.lsRatio || [];
                const ls = IndicatorsEngine.calculateLongShortRatio(candles, lsPts);
                const v = lastVal(ls?.ratios);
                if (Number.isFinite(v)) indicatorsSummary.push(`Long/Short Ratio: ${v.toFixed(2)}`);
              }
            } else if (type === 'BTC_LTH_INFLATION' && IndicatorsEngine.calculateBtcLthInflation) {
              const lth = IndicatorsEngine.calculateBtcLthInflation(candles, ip, activePane._btcLthOnchain);
              const v = lastVal(lth?.marketInflation);
              if (Number.isFinite(v)) indicatorsSummary.push(`BTC LTH Inflation: ${v.toFixed(2)}%`);
            } else {
              indicatorsSummary.push(`${ind.name || type} (enabled)`);
            }
          }
        } catch (indErr) {
          console.warn(`Indicator evaluation warning (${type}):`, indErr);
        }
      });

      // Orderbook Depth & Whale Wall Summary
      let obSummary = 'არ არის ხელმისაწვდომი';
      if (activePane.orderbook && (activePane.orderbook.bids || activePane.orderbook.asks)) {
        const bids = activePane.orderbook.bids || [];
        const asks = activePane.orderbook.asks || [];
        const parseLvl = (e) => Array.isArray(e)
          ? { p: Number(e[0]), q: Number(e[1]) }
          : { p: Number(e.price), q: Number(e.qty) };
        const bidLvls = bids.map(parseLvl).filter(l => Number.isFinite(l.p) && Number.isFinite(l.q));
        const askLvls = asks.map(parseLvl).filter(l => Number.isFinite(l.p) && Number.isFinite(l.q));
        const bidVol = bidLvls.reduce((acc, l) => acc + l.p * l.q, 0);
        const askVol = askLvls.reduce((acc, l) => acc + l.p * l.q, 0);
        const imb = (bidVol + askVol) > 0 ? ((bidVol - askVol) / (bidVol + askVol) * 100).toFixed(1) : '0.0';
        const fmtEntry = (l) => `$${this.formatPx(l.p)} (${l.q.toFixed(2)})`;
        const topBidWalls = bidLvls.slice().sort((a, b) => (b.p * b.q) - (a.p * a.q)).slice(0, 3).map(fmtEntry).join(', ');
        const topAskWalls = askLvls.slice().sort((a, b) => (b.p * b.q) - (a.p * a.q)).slice(0, 3).map(fmtEntry).join(', ');
        const bestBid = bidLvls[0] ? `$${this.formatPx(bidLvls[0].p)}` : '--';
        const bestAsk = askLvls[0] ? `$${this.formatPx(askLvls[0].p)}` : '--';
        obSummary = `Best Bid=${bestBid} / Ask=${bestAsk} | Imbalance=${imb}% | Top Bid Walls: [${topBidWalls || '--'}] | Top Ask Walls: [${topAskWalls || '--'}]`;
      }

      // Drawings on Chart
      const drawings = (activePane.drawings || []).map(d => {
        const pts = (d.points || []).filter(pt => pt && Number.isFinite(pt.price)).map(pt => `$${this.formatPx(pt.price)}`).join(' -> ');
        const drwType = String(d.type || d.toolType || 'DRAWING').toUpperCase();
        const lbl = d.style?.label || d.label || '';
        return `[${drwType}] ${lbl} ${pts}`.trim();
      });

      // Recent 10 Candles
      const recentCandles = candles.slice(-10).map(c => {
        const dt = new Date((c.time || 0) * 1000).toISOString().replace('T', ' ').slice(5, 16);
        return `  ${dt}: O=${this.formatPx(c.open)} H=${this.formatPx(c.high)} L=${this.formatPx(c.low)} C=${this.formatPx(c.close)} Vol=${Math.round(c.volume || 0)}`;
      }).join('\n');

      // Full Paper Trading Portfolio Summary
      const allOpenTrades = this.app?.state?.openTrades || [];
      const symTrades = allOpenTrades.filter(t => t.symbol === symbol);
      const otherTrades = allOpenTrades.filter(t => t.symbol !== symbol);
      const fmtTrade = (t) => {
        const ep = t.entry_price ?? t.entryPrice ?? '--';
        const sl = t.sl_price ?? t.slPrice ?? '--';
        const tp = t.tp_price ?? t.tpPrice ?? '--';
        return `${t.symbol} ${t.side} $${t.size_usd || 1000} Entry=$${ep} SL=${sl} TP=${tp}`;
      };
      const openTradesStr = symTrades.length > 0 ? symTrades.map(fmtTrade).join(', ') : 'ღია პოზიცია არ არის';
      const portfolioExtras = otherTrades.length > 0
        ? ` | სხვა ღია პოზიციები (${otherTrades.length}): ${otherTrades.slice(0, 5).map(fmtTrade).join('; ')}`
        : '';

      const isPred = !!(this.app?.isPredictionSymbol?.(symbol) || /^(POLY|PM|KALSHI|KL):/i.test(symbol));
      const predMeta = isPred ? (window.OmniPredictionMeta?.[symbol.toUpperCase()] || null) : null;
      const confCache = this._predConfluenceCache?.[symbol.toUpperCase()];
      let predSection = '';
      if (isPred) {
        const qTitle = predMeta?.question || symbol;
        const prov = predMeta?.provider || (symbol.toUpperCase().startsWith('KALSHI:') ? 'KALSHI' : 'POLYMARKET');
        const ends = predMeta?.endDate ? String(predMeta.endDate).slice(0, 10) : '--';
        predSection = `\n- 🎲 პრედიქშენ კონტრაქტი (${prov}): "${qTitle}" | Category=${predMeta?.category || 'PREDICTIONS'} | Yes=${curPrice.toFixed(1)}% ($${(curPrice / 100).toFixed(3)}) | No=${(100 - curPrice).toFixed(1)}% | Vol24h=$${Math.round(predMeta?.volume24h || 0)} | Liq=$${Math.round(predMeta?.liquidity || 0)} | Ends=${ends} (შკალა: 0–100%)`;
      } else if (confCache && confCache.data) {
        const d = confCache.data;
        const lines = [];
        (d.assetSpecific || []).slice(0, 3).forEach(m => {
          lines.push(`  • [Asset] ${m.question} => YES ${Number(m.yesPct).toFixed(1)}% (${m.provider}, Vol24h $${Math.round(m.volume24h || 0)})`);
        });
        (d.macro || []).slice(0, 3).forEach(m => {
          lines.push(`  • [Macro] ${m.question} => YES ${Number(m.yesPct).toFixed(1)}% (${m.provider})`);
        });
        if (lines.length > 0) {
          predSection = `\n- 🎲 Polymarket & Kalshi Macro/Sentiment Confluence:\n${lines.join('\n')}`;
        }
      }

      const pxPrefix = isPred ? '' : '$';
      const pxSuffix = isPred ? '%' : '';

      // Equity Fundamentals & Warren Buffett Value Scorecard (when loaded for active stock)
      let fundamentalsSection = '';
      const fund = activePane._stockFundamentals;
      if (!isPred && fund && fund.ok && fund.isEquity !== false && String(fund.symbol || '').toUpperCase() === symbol.toUpperCase() && fund.current) {
        const fc = fund.current;
        const meta = fund.meta || {};
        const curCode = fund.currency || 'USD';
        const fmtN = (v, dec = 2, sfx = '') => (v !== null && v !== undefined && Number.isFinite(Number(v))) ? `${Number(v).toFixed(dec)}${sfx}` : '--';
        const grahamProd = (fc.pe != null && fc.pb != null) ? (Number(fc.pe) * Number(fc.pb)) : null;
        const fcfYieldPct = (fc.pfcf != null && Number(fc.pfcf) > 0) ? (100 / Number(fc.pfcf)) : null;
        fundamentalsSection = `\n- 🏛️ Warren Buffett Fundamental Scorecard (${meta.shortName || meta.name || symbol}, ${meta.sector || 'Equity'}, ${curCode}):
  • Composite Fair Value=${fc.compositeFairValue ? this.formatPx(fc.compositeFairValue) + ' ' + curCode : '--'} | Graham Number=${fc.grahamNumber ? this.formatPx(fc.grahamNumber) + ' ' + curCode : '--'} | DCF=${fc.dcfFairValue ? this.formatPx(fc.dcfFairValue) + ' ' + curCode : '--'}
  • Valuation: P/E=${fmtN(fc.pe, 1, 'x')} | P/B=${fmtN(fc.pb, 2, 'x')} | P/FCF=${fmtN(fc.pfcf, 1, 'x')} | Graham(PE×PB)=${fmtN(grahamProd, 1)} | PEG=${fmtN(fc.pegRatio, 2)}
  • Quality & Moat: Moat=${fc.moatScore ?? '--'}/100 | Piotroski F-Score=${fc.piotroskiFScore ?? '--'}/9 | ROE=${fmtN(fc.roePct, 1, '%')} | FCF Yield=${fmtN(fcfYieldPct, 1, '%')} | D/E=${fmtN(fc.debtToEquity, 2)} | Rev Growth=${fmtN(fc.revGrowthPct, 1, '%')}`;
      }
      const macroB = activePane._macroBuffettData;
      if (macroB && macroB.ok && macroB.summary) {
        fundamentalsSection += `\n- 🌐 US Macro Buffett Indicator (Wilshire 5000 / GDP): ${macroB.summary.buffettRatioPct ?? '--'}% (Detrended=${macroB.summary.detrendedPct ?? '--'}%, Regime=${macroB.summary.regime || '--'})`;
      }

      // Build formatted text block
      const contextText = `=== OMNICHART STUDIO LIVE CONTEXT ===
- აქტიური სიმბოლო: ${symbol} (მხოლოდ ამ სიმბოლოს ფასები და დონეები გააანალიზე!)
- მიმდინარე ზუსტი საბაზრო ფასი: ${pxPrefix}${this.formatPx(curPrice)}${pxSuffix} (ბოლო სანთლის ცვლილება: ${chgSincePrev >= 0 ? '+' : ''}${chgSincePrev.toFixed(2)}%)
- ბოლო 50 სანთლის დიაპაზონი: Min=${pxPrefix}${this.formatPx(low50)}${pxSuffix} | Max=${pxPrefix}${this.formatPx(high50)}${pxSuffix}
- ტაიმფრეიმი: ${interval} | სტილი: ${chartType}${activePane.replayMode ? ' [BAR REPLAY]' : ''}${predSection}${fundamentalsSection}
- ჩართული ინდიკატორები:
${indicatorsSummary.length > 0 ? indicatorsSummary.map(s => '  • ' + s).join('\n') : '  • ჩართული ინდიკატორები არ არის'}
- Orderbook Depth: ${obSummary}
- ჩარტის აქტიური ნახაზები: ${drawings.length > 0 ? drawings.join('; ') : 'არ არის'}
- მიმდინარე Paper ტრეიდები (${symbol}): ${openTradesStr}${portfolioExtras}
- ბოლო 10 სანთლის OHLCV:
${recentCandles}
======================================`;

      // Screenshot vision capture if enabled (using effective model & downscaling HiDPI canvas <= 1280px)
      let screenshot = null;
      const visionCheck = document.getElementById('ai-include-vision');
      const select = document.getElementById('venice-model-select');
      const resolvedModelId = effectiveModelId || select?.value;
      const curModel = this.models.find(m => m.id === resolvedModelId);

      if (visionCheck && visionCheck.checked && (!curModel || curModel.vision)) {
        try {
          if (activePane.canvas) {
            const src = activePane.canvas;
            const maxW = 1280;
            if (src.width > maxW) {
              const scale = maxW / src.width;
              const tmp = document.createElement('canvas');
              tmp.width = maxW;
              tmp.height = Math.max(1, Math.round(src.height * scale));
              const tCtx = tmp.getContext('2d');
              if (tCtx) {
                tCtx.drawImage(src, 0, 0, tmp.width, tmp.height);
                screenshot = tmp.toDataURL('image/jpeg', 0.85);
              } else {
                screenshot = src.toDataURL('image/jpeg', 0.85);
              }
            } else {
              screenshot = src.toDataURL('image/jpeg', 0.85);
            }
          }
        } catch (e) {
          console.warn('Canvas screenshot export failed:', e);
        }
      }

      return { text: contextText, screenshot, symbol, curPrice };
    },

    async ensurePredictionConfluence(symbol) {
      const sym = (symbol || '').toUpperCase().trim();
      if (!sym) return null;
      this._predConfluenceCache = this._predConfluenceCache || {};
      const cached = this._predConfluenceCache[sym];
      if (cached && (Date.now() - cached.ts) < 60000) {
        return cached.data;
      }
      try {
        const isPred = !!(this.app?.isPredictionSymbol?.(sym) || /^(POLY|PM|KALSHI|KL):/i.test(sym));
        const url = isPred
          ? `/api/predictions?action=quote&symbol=${encodeURIComponent(sym)}`
          : `/api/predictions?action=confluence&symbol=${encodeURIComponent(sym)}`;
        const fetchFn = this.app?.apiFetch ? this.app.apiFetch.bind(this.app) : window.fetch;
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 1800);
        const resp = await fetchFn(url, { signal: ctrl.signal });
        clearTimeout(timer);
        if (resp && resp.ok) {
          const data = await resp.json();
          if (isPred && data?.predictionMeta) {
            window.OmniPredictionMeta = window.OmniPredictionMeta || {};
            window.OmniPredictionMeta[sym] = data.predictionMeta;
          } else {
            this._predConfluenceCache[sym] = { ts: Date.now(), data };
          }
          return data;
        }
      } catch (_) {}
      return null;
    },

    // --- 4. Running AI Analysis with Streaming ---
    async runAnalysis(customPromptText = null, options = {}) {
      let apiKey = this.getApiKey();
      const inputEl = document.getElementById('venice-api-key-input');
      const typedKey = inputEl ? inputEl.value.trim() : '';

      // Auto-save if key was typed/pasted in the input field without clicking save button
      if (!apiKey && typedKey && !typedKey.includes('••••')) {
        const mode = document.getElementById('venice-storage-mode')?.value || 'local';
        this.saveApiKey(typedKey, mode);
        apiKey = typedKey;
        if (inputEl) inputEl.value = '';
        if (this.app?.showToast) {
          this.app.showToast('Venice API Key ავტომატურად შენახულია!', 'success', 2000);
        }
      } else if (typedKey && typedKey !== apiKey && !typedKey.includes('••••')) {
        const mode = document.getElementById('venice-storage-mode')?.value || 'local';
        this.saveApiKey(typedKey, mode);
        apiKey = typedKey;
        if (inputEl) inputEl.value = '';
      }

      if (!apiKey) {
        if (this.app?.showToast) {
          this.app.showToast('გთხოვთ, მიუთითოთ Venice.ai API Key მარცხენა პანელში (🔒 Venice.ai API Key)', 'warn', 4500);
        }
        this.openTab();
        if (inputEl) {
          inputEl.focus();
          inputEl.classList.add('input-attention-pulse');
          setTimeout(() => inputEl.classList.remove('input-attention-pulse'), 1600);
          inputEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
        return;
      }

      const promptInput = document.getElementById('ai-prompt-input');
      let resolvedPrompt = customPromptText;
      if (!resolvedPrompt && options && options.promptId) {
        const bp = BUILTIN_PROMPTS.find(b => b.id === options.promptId);
        if (bp) resolvedPrompt = bp.prompt;
      }
      const userPrompt = (resolvedPrompt || promptInput?.value || '').trim();
      if (!userPrompt) {
        if (this.app?.showToast) {
          this.app.showToast('გთხოვთ, აირჩიოთ პრომპტი ან ჩაწეროთ შეკითხვა', 'warn');
        }
        return;
      }

      const select = document.getElementById('venice-model-select');
      let modelId = (options && options.model) || select?.value || safeStorageGet(window.localStorage, STORAGE_KEY_MODEL, 'gemini-3-8-flash');
      if (!modelId || modelId === '') {
        modelId = 'gemini-3-8-flash';
      }
      if (!this._modelsFetchedOnce) {
        this._modelsFetchedOnce = true;
        await this.fetchModels(false);
      }
      if (this.models.length > 0 && !this.models.some(m => m.id === modelId)) {
        const prev = modelId;
        modelId = this.models[0].id;
        if (select) {
          select.value = modelId;
          this.updateModelBadges();
        }
        if (this.app?.showToast) {
          this.app.showToast(`მოდელი ${prev} მიუწვდომელია — გადაერთო ${modelId}-ზე`, 'info', 2500);
        }
      }
      if (select && options && options.model && select.value !== modelId) {
        if (Array.from(select.options).some(o => o.value === modelId)) {
          select.value = modelId;
          this.updateModelBadges();
        }
      }
      safeSetItem(STORAGE_KEY_MODEL, modelId);

      const enableWebSearch = options && options.webSearch !== undefined ? !!options.webSearch : !!document.getElementById('ai-enable-websearch')?.checked;
      const enableReasoning = options && options.reasoning !== undefined ? !!options.reasoning : !!document.getElementById('ai-enable-reasoning')?.checked;

      // Abort previous run BEFORE creating the new AbortController to avoid racing state resets
      if (this.activeAbortController) {
        this._abortReason = 'superseded';
        this.activeAbortController.abort();
      }
      const myAbortController = new AbortController();
      this.activeAbortController = myAbortController;
      this._abortReason = null;
      const analysisSeq = ++this._analysisSeq;

      // Prepare UI for streaming
      this.isStreaming = true;
      this.updateRunButtonState(true);

      const responseContainer = document.getElementById('ai-response-container');
      const actionsBar = document.getElementById('ai-actions-bar');
      if (actionsBar) {
        actionsBar.innerHTML = '';
        actionsBar.style.display = 'none';
      }
      if (responseContainer) {
        responseContainer.innerHTML = `
          <div class="ai-stream-header">
            <span class="ai-stream-model">🤖 ${this.escapeHtml(modelId)}</span>
            <span class="ai-stream-status">ფიქრობს და აანალიზებს მონაცემებს...</span>
          </div>
          <div class="ai-stream-body markdown-body" id="ai-stream-text"></div>
        `;
      }

      const streamTextEl = document.getElementById('ai-stream-text');

      try {
        const activePane = this.app?.state?.panes?.[this.app?.state?.activeSlotIndex];
        const activeSym = activePane?.options?.symbol || 'BTCUSDT';
        await this.ensurePredictionConfluence(activeSym);
        const isLikelyEquity = !/^(POLY|PM|KALSHI|KL):/i.test(activeSym) && !/(USDT|USDC|BUSD|FDUSD|PERP)$/i.test(activeSym);
        if (isLikelyEquity && activePane && typeof window.fetchStockFundamentalsData === 'function' && (!activePane._stockFundamentals || activePane._stockFundamentals.symbol !== activeSym.toUpperCase())) {
          await Promise.race([
            window.fetchStockFundamentalsData(activePane).catch(() => null),
            new Promise(r => setTimeout(r, 2500))
          ]);
        }

        const { text: contextText, screenshot, symbol, curPrice } = this.buildChartContext(modelId);
        const isPredSym = !!(this.app?.isPredictionSymbol?.(symbol) || /^(POLY|PM|KALSHI|KL):/i.test(symbol));

        const priceNum = curPrice && !isNaN(curPrice) && curPrice > 0 ? curPrice : (isPredSym ? 50 : 100);
        const clampPred = (v) => Math.max(0.5, Math.min(99.5, v));
        const pxDec = isPredSym ? 1 : (priceNum < 0.001 ? 8 : (priceNum < 10 ? 4 : 2));
        const supPrice = (isPredSym ? clampPred(priceNum - 4) : priceNum * 0.98).toFixed(pxDec);
        const resPrice = (isPredSym ? clampPred(priceNum + 5) : priceNum * 1.03).toFixed(pxDec);
        const entryPrice = (isPredSym ? clampPred(priceNum - 2) : priceNum * 0.985).toFixed(pxDec);
        const slPrice = (isPredSym ? clampPred(priceNum - 8) : priceNum * 0.96).toFixed(pxDec);
        const tpPrice = (isPredSym ? clampPred(priceNum + 8) : priceNum * 1.03).toFixed(pxDec);
        const predScaleHint = isPredSym
          ? `\n🎲 პრედიქშენ მარკეტის წესი: ყველა ფასი წარმოდგენილია 0–100% ალბათობის შკალაზე (მაგ. ${priceNum.toFixed(1)} = ${priceNum.toFixed(1)}% = $${(priceNum / 100).toFixed(3)}). ყველა დონე (Support, Resistance, Entry, SL, TP) აუცილებლად უნდა იყოს 0.5-დან 99.5-მდე!`
          : '';

        const systemMessage = `შენ ხარ OmniChart Studio-ს წამყვანი ფინანსური და კრიპტო ანალიტიკოსი AI.
გეძლევა რეალური დროის ჩარტის ზუსტი ციფრები, ინდიკატორები (RSI, MACD, Moving Averages, SuperTrend, Bloodbath & Tattoo Sentiment), Orderbook კედლები, Polymarket/Kalshi პრედიქშენ მარკეტების მაკრო/სენტიმენტ კონფლუენცია და (თუ მხარდაჭერილია) გრაფიკის ვიზუალური სურათი.
პასუხი დაწერე პროფესიონალურ, მკაფიო და გამართულ ქართულ ენაზე. გამოიყენე Markdown ფორმატირება (სათაურები, ბულეტები, bold, კოდის ბლოკები).${predScaleHint}

⚠️ კრიტიკულად მნიშვნელოვანი წესი:
ყველა დონე (Support, Resistance, Target) და სავაჭრო გეგმის ფასი (Entry, Stop Loss, Take Profit) აუცილებლად უნდა იყოს მიმდინარე აქტიური სიმბოლოს რეალურ ფასთან (${symbol} = ${isPredSym ? priceNum.toFixed(1) + '%' : '$' + priceNum}) შესაბამისი!
არასოდეს გამოიყენო სხვა სიმბოლოს (მაგ. ბიტკოინის) ფასები, თუ აქტიურია ${symbol}!

როდესაც აანალიზებ სეტაპს ან დონეებს, პასუხის ბოლოში აუცილებლად დაურთე ზუსტად ასეთი XML ბლოკი (ფასები მოარგე მიმდინარე ფასს ${isPredSym ? priceNum.toFixed(1) + '%' : '$' + priceNum}):
<omnichart-actions>
{
  "levels": [
    {"price": ${supPrice}, "label": "Key Support / Entry", "color": "#10b981"},
    {"price": ${resPrice}, "label": "Key Resistance / TP1", "color": "#ef4444"}
  ],
  "tradeSetup": {
    "side": "BUY",
    "orderType": "LIMIT",
    "entryPrice": ${entryPrice},
    "slPrice": ${slPrice},
    "tpPrice": ${tpPrice}
  },
  "scriptCode": ""
}
</omnichart-actions>
(თუ სკრიპტია მოთხოვნილი, ჩასვი JavaScript კოდი "scriptCode"-შიც და \`\`\`javascript ბლოკშიც).`;

        // User message array (supports multimodal if screenshot provided)
        let userContent;
        if (screenshot) {
          userContent = [
            { type: 'text', text: `${contextText}\n\nმომხმარებლის მოთხოვნა:\n${userPrompt}` },
            { type: 'image_url', image_url: { url: screenshot } }
          ];
        } else {
          userContent = `${contextText}\n\nმომხმარებლის მოთხოვნა:\n${userPrompt}`;
        }

        const requestBody = {
          model: modelId,
          messages: [
            { role: 'system', content: systemMessage },
            { role: 'user', content: userContent }
          ],
          stream: true,
          temperature: 0.4
        };

        // Venice specific parameters namespace
        const curModel = this.models.find(m => m.id === modelId);
        const veniceParams = {};
        if (enableWebSearch && (!curModel || curModel.webSearch)) {
          veniceParams.enable_web_search = 'on';
        }
        if (!enableReasoning && curModel && curModel.reasoning) {
          veniceParams.disable_thinking = true;
        }
        if (Object.keys(veniceParams).length > 0) {
          requestBody.venice_parameters = veniceParams;
        }

        const nativeFetch = window._nativeFetch || window.fetch;
        let inactivityTimer = setTimeout(() => {
          this._abortReason = 'timeout';
          myAbortController.abort();
        }, 45000);
        const resetTimeout = () => {
          clearTimeout(inactivityTimer);
          inactivityTimer = setTimeout(() => {
            this._abortReason = 'timeout';
            myAbortController.abort();
          }, 45000);
        };

        let renderTimer = null;
        try {
          const resp = await nativeFetch(`${VENICE_API_BASE}/chat/completions`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${apiKey}`
            },
            body: JSON.stringify(requestBody),
            signal: myAbortController.signal
          });

          if (!resp.ok) {
            let errText = await resp.text().catch(() => '');
            try {
              const errJson = JSON.parse(errText);
              errText = errJson.error?.message || errJson.error || errText;
            } catch (e) {}
            if (resp.status === 401) {
              throw new Error(`Venice API შეცდომა (401 Unauthorized): API Key არასწორია. გთხოვთ შეამოწმოთ და ხელახლა შეიყვანოთ თქვენი გასაღები.`);
            }
            if (resp.status === 404 || (resp.status === 400 && /model/i.test(String(errText)))) {
              await this.fetchModels(false);
            }
            throw new Error(`Venice API შეცდომა (${resp.status}): ${errText || resp.statusText}`);
          }

          let fullContent = '';
          let fullReasoning = '';
          let lastRenderMs = 0;

          const buildCompositeMarkdown = (wasDetailsOpen = false) => {
            const openAttr = wasDetailsOpen ? ' open' : '';
            const thinkSection = fullReasoning
              ? `<details class="ai-reasoning-details"${openAttr}><summary>🧠 აზროვნების პროცესი (Reasoning)</summary><div class="ai-reasoning-text">${this.renderMarkdown(fullReasoning)}</div></details>\n`
              : '';
            return thinkSection + this.renderMarkdown(fullContent);
          };

          const flushStreamRender = () => {
            if (analysisSeq !== this._analysisSeq || !streamTextEl) return;
            const prevDetails = streamTextEl.querySelector('.ai-reasoning-details');
            const wasDetailsOpen = prevDetails ? prevDetails.open : false;
            const nearBottomContainer = !responseContainer || (responseContainer.scrollHeight - responseContainer.scrollTop - responseContainer.clientHeight) <= 72;
            const nearBottomBody = (streamTextEl.scrollHeight - streamTextEl.scrollTop - streamTextEl.clientHeight) <= 72;
            streamTextEl.innerHTML = buildCompositeMarkdown(wasDetailsOpen);
            if (responseContainer && nearBottomContainer) responseContainer.scrollTop = responseContainer.scrollHeight;
            if (nearBottomBody) streamTextEl.scrollTop = streamTextEl.scrollHeight;
            lastRenderMs = performance.now();
          };

          const scheduleStreamRender = () => {
            const elapsed = performance.now() - lastRenderMs;
            if (elapsed >= 75) {
              if (renderTimer) {
                clearTimeout(renderTimer);
                renderTimer = null;
              }
              requestAnimationFrame(flushStreamRender);
            } else if (!renderTimer) {
              renderTimer = setTimeout(() => {
                renderTimer = null;
                requestAnimationFrame(flushStreamRender);
              }, 75 - elapsed);
            }
          };

          const processSseLine = (rawLine) => {
            const trimmed = rawLine.trim();
            if (!trimmed || !trimmed.startsWith('data:')) return;
            if (trimmed === 'data: [DONE]') return;
            let data;
            try {
              data = JSON.parse(trimmed.slice(5).trim());
            } catch (e) {
              return;
            }
            if (data && data.error) {
              throw new Error(data.error.message || (typeof data.error === 'string' ? data.error : JSON.stringify(data.error)));
            }
            const delta = data.choices?.[0]?.delta || {};
            const rTok = delta.reasoning_content || '';
            const token = delta.content || '';
            if (rTok) fullReasoning += rTok;
            if (token) fullContent += token;
            if (rTok || token) scheduleStreamRender();
          };

          const reader = resp.body.getReader();
          const decoder = new TextDecoder('utf-8');
          let buffer = '';

          while (true) {
            resetTimeout();
            const { done, value } = await reader.read();
            if (analysisSeq !== this._analysisSeq) break;
            if (value) {
              buffer += decoder.decode(value, { stream: !done });
              const lines = buffer.split('\n');
              buffer = lines.pop() || '';
              for (const line of lines) {
                processSseLine(line);
              }
            }
            if (done) {
              buffer += decoder.decode();
              if (buffer.trim()) {
                for (const remLine of buffer.split('\n')) {
                  processSseLine(remLine);
                }
              }
              break;
            }
          }

          if (renderTimer) {
            clearTimeout(renderTimer);
            renderTimer = null;
          }
          if (analysisSeq !== this._analysisSeq) return;

          // Finished streaming
          flushStreamRender();
          const streamStatus = document.querySelector('.ai-stream-status');
          if (streamStatus) streamStatus.textContent = 'ანალიზი დასრულებულია ✅';

          this.parseAndRenderActions(fullContent);
          this.saveChatHistory(userPrompt, fullContent, modelId, fullReasoning);
          if (this.app?.playAudioPing) this.app.playAudioPing('order');
        } finally {
          clearTimeout(inactivityTimer);
          if (renderTimer) {
            clearTimeout(renderTimer);
            renderTimer = null;
          }
        }

      } catch (err) {
        if (analysisSeq !== this._analysisSeq) return;
        if (err.name === 'AbortError') {
          const msg = this._abortReason === 'timeout'
            ? '[კავშირის დრო ამოიწურა (Timeout)]'
            : '[ანალიზი შეჩერდა მომხმარებლის მიერ]';
          if (streamTextEl) streamTextEl.innerHTML += `<p style="color:#f59e0b;"><em>${msg}</em></p>`;
        } else {
          console.error('Venice AI error:', err);
          if (streamTextEl) {
            streamTextEl.innerHTML = `<div class="ai-error-box">⚠️ <strong>შეცდომა:</strong> ${this.escapeHtml(err.message)}</div>`;
          }
          if (this.app?.showToast) {
            this.app.showToast(`AI შეცდომა: ${err.message}`, 'error', 4500);
          }
        }
      } finally {
        if (analysisSeq === this._analysisSeq) {
          this.isStreaming = false;
          this.updateRunButtonState(false);
          if (this.activeAbortController === myAbortController) {
            this.activeAbortController = null;
          }
        }
      }
    },

    stopAnalysis() {
      this._abortReason = 'user';
      if (this.activeAbortController) {
        this.activeAbortController.abort();
        this.activeAbortController = null;
      }
      this.isStreaming = false;
      this.updateRunButtonState(false);
    },

    updateRunButtonState(isRunning) {
      const btnRun = document.getElementById('btn-run-ai-analysis');
      const btnStop = document.getElementById('btn-stop-ai-analysis');
      if (btnRun) {
        btnRun.disabled = isRunning;
        btnRun.innerHTML = isRunning ? '⏳ მიმდინარეობს...' : '🚀 ანალიზის გაშვება';
      }
      if (btnStop) {
        btnStop.disabled = !isRunning;
        btnStop.style.display = isRunning ? 'inline-flex' : 'none';
      }
    },

    // --- 5. Actionable AI: Draw Levels, Paper Trade & Script Studio ---
    parseAndRenderActions(content) {
      const actionsBar = document.getElementById('ai-actions-bar');
      if (!actionsBar) return;
      actionsBar.innerHTML = '';

      let actionsObj = null;
      const matches = Array.from(content.matchAll(/<omnichart-actions>([\s\S]*?)<\/omnichart-actions>/gi));
      const lastMatch = matches.length > 0 ? matches[matches.length - 1] : null;
      if (lastMatch && lastMatch[1]) {
        let jsonStr = lastMatch[1].trim()
          .replace(/^```(?:json)?\s*/i, '')
          .replace(/```\s*$/i, '')
          .replace(/,\s*([}\]])/g, '$1');
        try {
          actionsObj = JSON.parse(jsonStr);
        } catch (e) {
          console.warn('Failed to parse <omnichart-actions> JSON:', e);
        }
      }

      // Check for code blocks (use last fenced block if multiple)
      const codeMatches = Array.from(content.matchAll(/```(?:javascript|js)\n([\s\S]*?)```/g));
      const lastCodeMatch = codeMatches.length > 0 ? codeMatches[codeMatches.length - 1] : null;
      const extractedCode = String(actionsObj?.scriptCode || (lastCodeMatch ? lastCodeMatch[1] : '')).trim();

      const actionButtons = [];

      // 1. Draw levels button & Clear levels button
      if (actionsObj && Array.isArray(actionsObj.levels) && actionsObj.levels.length > 0) {
        const btnDraw = document.createElement('button');
        btnDraw.className = 'btn btn-primary btn-sm btn-actionable';
        btnDraw.innerHTML = `📐 დახაზე დონეები ჩარტზე (${actionsObj.levels.length})`;
        btnDraw.title = 'S/R დონეების ავტომატური დახაზვა აქტიურ გრაფიკზე';
        btnDraw.addEventListener('click', () => {
          this.applyLevelsToChart(actionsObj.levels);
        });
        actionButtons.push(btnDraw);

        const btnClearLevels = document.createElement('button');
        btnClearLevels.className = 'btn btn-danger-soft btn-sm btn-actionable';
        btnClearLevels.innerHTML = '🧹 დონეების გასუფთავება';
        btnClearLevels.title = 'ჩარტიდან AI დონეების წაშლა';
        btnClearLevels.addEventListener('click', () => {
          this.clearAiLevelsFromChart();
        });
        actionButtons.push(btnClearLevels);
      }

      // 2. Paper Trade setup button (supports MARKET setups even without explicit entryPrice)
      const setupObj = actionsObj?.tradeSetup;
      const isMarketSetup = setupObj && String(setupObj.orderType || '').toUpperCase().trim() === 'MARKET';
      if (setupObj && (setupObj.entryPrice || isMarketSetup)) {
        const btnTrade = document.createElement('button');
        btnTrade.className = 'btn btn-accent btn-sm btn-actionable';
        const rawSide = String(setupObj.side || 'BUY').toUpperCase();
        const sideLabel = rawSide === 'SHORT' ? 'SELL' : (rawSide === 'LONG' ? 'BUY' : rawSide);
        const activeSym = String(this.app?.state?.panes?.[this.app?.state?.activeSlotIndex]?.options?.symbol || '').toUpperCase();
        const isPred = activeSym.startsWith('POLY:') || activeSym.startsWith('KALSHI:') || activeSym.startsWith('KL:') || activeSym.startsWith('PM:');
        const entryNum = this._parseActionNumber(setupObj.entryPrice);
        const entryLabel = Number.isFinite(entryNum)
          ? (isPred ? `${this.formatPx(entryNum)}%` : `$${this.formatPx(entryNum)}`)
          : 'MARKET';
        btnTrade.textContent = `⚡ გადაიტანე Paper Trade-ში (${sideLabel} @ ${entryLabel})`;
        btnTrade.title = 'Entry, SL და TP დონეების გადატანა Paper Trading-ის ფორმაში';
        btnTrade.addEventListener('click', () => {
          this.applyTradeSetup(setupObj);
        });
        actionButtons.push(btnTrade);
      }

      // 3. Script Studio button
      if (extractedCode) {
        const btnScript = document.createElement('button');
        btnScript.className = 'btn btn-secondary btn-sm btn-actionable';
        btnScript.innerHTML = '💻 ჩასვი Script Studio-ში და გაუშვი';
        btnScript.title = 'დაგენერირებული კოდის გახსნა რედაქტორში და გაშვება';
        btnScript.addEventListener('click', () => {
          this.applyScriptToStudio(extractedCode);
        });
        actionButtons.push(btnScript);
      }

      if (actionButtons.length > 0) {
        const titleSpan = document.createElement('span');
        titleSpan.className = 'actions-bar-title';
        titleSpan.innerHTML = '✨ <strong>1-კლიკიანი მოქმედებები:</strong>';
        actionsBar.appendChild(titleSpan);
        actionButtons.forEach(b => actionsBar.appendChild(b));
        actionsBar.style.display = 'flex';
      }
    },

    applyLevelsToChart(levels) {
      const panes = this.app?.state?.panes || [];
      const activePane = panes[this.app?.state?.activeSlotIndex];
      if (!activePane) return;

      const symbol = (activePane.options.symbol || 'BTCUSDT').toUpperCase();
      const matchingPanes = panes.filter(p => p && p.options && (p.options.symbol || '').toUpperCase() === symbol);
      const targetPanes = matchingPanes.length > 0 ? matchingPanes : [activePane];

      const candles = (typeof activePane.getActiveCandles === 'function' ? activePane.getActiveCandles() : activePane.candles) || [];
      const lastCandle = candles.length > 0 ? candles[candles.length - 1] : null;
      const curPrice = lastCandle ? lastCandle.close : 0;
      const anchorTime = (lastCandle && lastCandle.time) ? lastCandle.time : Math.floor(Date.now() / 1000);
      const isPredSym = !!(this.app?.isPredictionSymbol?.(symbol) || /^(POLY|PM|KALSHI|KL):/i.test(symbol));
      let addedCount = 0;
      let invalidCount = 0;

      const newDrawings = [];
      levels.forEach((lvl, idx) => {
        const price = this._parseActionNumber(lvl.price);
        if (!Number.isFinite(price) || price <= 0) return;

        // Price Sanity Check: Prediction markets must be in 0-100%; standard assets within 0.2x..5x
        if (isPredSym) {
          if (price >= 100 || price <= 0) {
            invalidCount++;
            return;
          }
        } else if (curPrice > 0 && (price > curPrice * 5 || price < curPrice * 0.2)) {
          console.warn(`AI level price ${price} is out of realistic range for ${symbol} ($${curPrice})`);
          invalidCount++;
          return;
        }

        const color = lvl.color || (lvl.label?.toLowerCase().includes('support') ? '#10b981' : '#ef4444');
        const labelText = lvl.label || 'AI Level';
        const drawing = {
          id: `ai_lvl_${Date.now()}_${idx}`,
          toolType: 'horizontal',
          type: 'horizontal',
          symbol: symbol,
          color: color,
          isAiLevel: true,
          style: {
            color: color,
            lineWidth: 2.0,
            dashed: false,
            label: labelText
          },
          label: labelText,
          points: [{ barIndex: Math.max(0, candles.length - 1), time: anchorTime, price: price }]
        };

        newDrawings.push(drawing);
        addedCount++;

        // Save drawing via API
        if (this.app?.apiFetch) {
          this.app.apiFetch('/api/drawings', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(drawing)
          }).catch(e => console.warn('Drawing save warning:', e));
        }
      });

      if (invalidCount > 0 && addedCount === 0) {
        if (this.app?.showToast) {
          this.app.showToast(`⚠️ AI დონეები ($${levels[0]?.price}) არ შეესაბამება ${symbol}-ის მიმდინარე ფასს ($${this.formatPx(curPrice)}). გთხოვთ ხელახლა გაუშვათ ანალიზი.`, 'warn', 5000);
        }
        return;
      }

      if (addedCount === 0) return;

      targetPanes.forEach(p => {
        if (typeof p.pushDrawingSnapshot === 'function') p.pushDrawingSnapshot();
        p.drawings.push(...newDrawings.map(d => JSON.parse(JSON.stringify(d))));
        p.render();
      });
      if (this.app?.playAudioPing) this.app.playAudioPing('order');
      if (this.app?.showToast) {
        this.app.showToast(`ჩარტზე დაემატა ${addedCount} AI დონე (${symbol})`, 'success');
      }
    },

    clearAiLevelsFromChart() {
      const panes = this.app?.state?.panes || [];
      const activePane = panes[this.app?.state?.activeSlotIndex];
      if (!activePane) return;
      const symbol = (activePane.options.symbol || 'BTCUSDT').toUpperCase();
      const matchingPanes = panes.filter(p => p && p.options && (p.options.symbol || '').toUpperCase() === symbol);
      const targetPanes = matchingPanes.length > 0 ? matchingPanes : [activePane];

      const removedIds = new Set();
      let removedCount = 0;

      targetPanes.forEach(p => {
        const hasAi = (p.drawings || []).some(d => (d.id && String(d.id).startsWith('ai_lvl_')) || d.isAiLevel === true);
        if (hasAi && typeof p.pushDrawingSnapshot === 'function') {
          p.pushDrawingSnapshot();
        }
        p.drawings = (p.drawings || []).filter(d => {
          const isAi = (d.id && String(d.id).startsWith('ai_lvl_')) || d.isAiLevel === true;
          if (isAi) {
            if (d.id) removedIds.add(String(d.id));
            if (p === activePane) removedCount++;
            return false;
          }
          return true;
        });
        if (p.selectedDrawing && ((p.selectedDrawing.id && removedIds.has(String(p.selectedDrawing.id))) || p.selectedDrawing.isAiLevel === true)) {
          p.selectedDrawing = null;
        }
        p.render();
      });

      if (removedIds.size > 0) {
        const fetcher = (this.app && this.app.apiFetch) || (typeof window.apiFetch === 'function' ? window.apiFetch : null);
        if (fetcher) {
          removedIds.forEach(id => {
            fetcher(`/api/drawings?id=${encodeURIComponent(id)}`, { method: 'DELETE' }).catch(() => {});
          });
        }
      }

      if (this.app?.showToast) {
        this.app.showToast(`ჩარტიდან წაიშალა ${removedCount || removedIds.size} AI დონე (${symbol})`, 'info', 2500);
      }
    },

    applyTradeSetup(setup) {
      // 1. Switch to paper trading tab
      if (window.OmniProFeatures?.openDockTab) {
        window.OmniProFeatures.openDockTab('paper-trading');
      } else {
        const dock = document.getElementById('bottom-dock');
        if (dock) dock.classList.remove('collapsed');
        document.querySelectorAll('.dock-tab-btn').forEach(b => b.classList.toggle('active', b.dataset.dock === 'paper-trading'));
        document.querySelectorAll('.dock-panel').forEach(p => p.classList.toggle('active', p.id === 'panel-paper-trading'));
      }

      // 2. Fill inputs (normalize side & orderType, and clear omitted SL/TP/entry)
      const activePane = this.app?.state?.panes[this.app?.state?.activeSlotIndex];
      const symInput = document.getElementById('order-symbol');
      if (symInput && activePane) symInput.value = activePane.options.symbol;

      const sideBuy = document.getElementById('btn-side-buy');
      const sideSell = document.getElementById('btn-side-sell');
      const rawSide = String(setup.side || 'BUY').toUpperCase().trim();
      const normSide = (rawSide === 'SHORT' || rawSide === 'SELL') ? 'SELL' : 'BUY';
      if (normSide === 'SELL') {
        if (sideSell) sideSell.click();
        else {
          sideSell?.classList.add('active-sell');
          sideBuy?.classList.remove('active-buy');
        }
      } else {
        if (sideBuy) sideBuy.click();
        else {
          sideBuy?.classList.add('active-buy');
          sideSell?.classList.remove('active-sell');
        }
      }

      const typeSelect = document.getElementById('order-type');
      if (typeSelect) {
        const ot = String(setup.orderType || 'LIMIT').toUpperCase().trim();
        if (ot === 'MARKET' || ot === 'LIMIT') typeSelect.value = ot;
      }

      const entryParsed = this._parseActionNumber(setup.entryPrice);
      const slParsed = this._parseActionNumber(setup.slPrice);
      const tpParsed = this._parseActionNumber(setup.tpPrice);

      const entryInput = document.getElementById('order-entry-price');
      if (entryInput) entryInput.value = Number.isFinite(entryParsed) ? entryParsed : '';

      const slInput = document.getElementById('order-sl-price');
      if (slInput) slInput.value = Number.isFinite(slParsed) ? slParsed : '';

      const tpInput = document.getElementById('order-tp-price');
      if (tpInput) tpInput.value = Number.isFinite(tpParsed) ? tpParsed : '';

      if (this.app?.showToast) {
        this.app.showToast('ტრეიდის პარამეტრები გადატანილია Paper Trading ტერმინალში', 'info');
      }
    },

    applyScriptToStudio(code) {
      if (window.OmniProFeatures?.openDockTab) {
        window.OmniProFeatures.openDockTab('script-studio');
      } else {
        const dock = document.getElementById('bottom-dock');
        if (dock) dock.classList.remove('collapsed');
        document.querySelectorAll('.dock-tab-btn').forEach(b => b.classList.toggle('active', b.dataset.dock === 'script-studio'));
        document.querySelectorAll('.dock-panel').forEach(p => p.classList.toggle('active', p.id === 'panel-script-studio'));
      }

      const editor = document.getElementById('script-editor');
      if (editor) {
        editor.value = code;
      }

      const checkOverlay = document.getElementById('check-script-overlay');
      if (checkOverlay) {
        const lower = String(code || '').toLowerCase();
        const isExplicitSubpane = /overlay\s*[:=]\s*false/.test(lower) ||
          (!(/overlay\s*[:=]\s*true/.test(lower)) && /\b(rsi|macd|stoch|cci|obv|atr|hline\s*\(\s*(30|50|70|80|20)\b)/.test(lower) && !/\b(ema|sma|hma|bb|bollinger|supertrend)\b/.test(lower));
        checkOverlay.checked = !isExplicitSubpane;
      }

      const nameInput = document.getElementById('input-script-name');
      if (nameInput) {
        nameInput.value = `Venice AI Indicator (${new Date().toLocaleTimeString()})`;
      }

      // Trigger run (btn-run-script shows the execution toast once finished)
      const btnRun = document.getElementById('btn-run-script');
      if (btnRun) {
        setTimeout(() => btnRun.click(), 100);
      } else if (this.app?.showToast) {
        this.app.showToast('AI სკრიპტი ჩაიტვირთა Script Studio-ში', 'success');
      }
    },

    // --- 6. Custom Prompts Management ---
    getCustomPrompts() {
      try {
        const raw = localStorage.getItem(STORAGE_KEY_CUSTOM_PROMPTS);
        return raw ? JSON.parse(raw) : [];
      } catch (e) {
        return [];
      }
    },

    saveCustomPrompt(title, promptText) {
      const list = this.getCustomPrompts();
      const newPrompt = {
        id: `cp_${Date.now()}`,
        title: title.trim(),
        badge: 'Custom',
        desc: 'მომხმარებლის შენახული პრომპტი',
        prompt: promptText.trim()
      };
      list.push(newPrompt);
      safeSetItem(STORAGE_KEY_CUSTOM_PROMPTS, JSON.stringify(list));
      this.renderPromptChips();
      if (this.app?.showToast) {
        this.app.showToast(`შენახულია ახალი პრომპტი: "${title}"`, 'success');
      }
    },

    deleteCustomPrompt(promptId) {
      let list = this.getCustomPrompts();
      list = list.filter(p => p.id !== promptId);
      safeSetItem(STORAGE_KEY_CUSTOM_PROMPTS, JSON.stringify(list));
      this.renderPromptChips();
      if (this.app?.showToast) {
        this.app.showToast('პრომპტი წაიშალა', 'info');
      }
    },

    renderPromptChips() {
      const container = document.getElementById('ai-builtin-prompts-list');
      const customContainer = document.getElementById('ai-custom-prompts-list');
      const promptInput = document.getElementById('ai-prompt-input');

      if (container) {
        container.innerHTML = '';
        BUILTIN_PROMPTS.forEach(bp => {
          const btn = document.createElement('button');
          btn.className = 'ai-prompt-chip';
          btn.innerHTML = `<strong>${this.escapeHtml(bp.title)}</strong> <span class="ai-chip-badge">${this.escapeHtml(bp.badge)}</span>`;
          btn.title = bp.desc;
          btn.addEventListener('click', () => {
            if (promptInput) {
              promptInput.value = bp.prompt;
              promptInput.focus();
            }
            container.querySelectorAll('.ai-prompt-chip').forEach(c => c.classList.remove('active'));
            if (customContainer) customContainer.querySelectorAll('.ai-prompt-chip').forEach(c => c.classList.remove('active'));
            btn.classList.add('active');
          });
          container.appendChild(btn);
        });
      }

      if (customContainer) {
        customContainer.innerHTML = '';
        const customList = this.getCustomPrompts();
        if (customList.length === 0) {
          customContainer.innerHTML = '<span class="text-muted" style="font-size:0.75rem;">საკუთარი შაბლონი არ არის.</span>';
        } else {
          customList.forEach(cp => {
            const wrap = document.createElement('div');
            wrap.className = 'ai-custom-chip-wrap';

            const btn = document.createElement('button');
            btn.className = 'ai-prompt-chip';
            btn.innerHTML = `<span>⭐ ${this.escapeHtml(cp.title)}</span>`;
            btn.addEventListener('click', () => {
              if (promptInput) {
                promptInput.value = cp.prompt;
                promptInput.focus();
              }
              document.querySelectorAll('.ai-prompt-chip').forEach(c => c.classList.remove('active'));
              btn.classList.add('active');
            });

            const delBtn = document.createElement('button');
            delBtn.className = 'btn-chip-del';
            delBtn.innerHTML = '✕';
            delBtn.title = 'წაშლა';
            delBtn.addEventListener('click', (e) => {
              e.stopPropagation();
              if (confirm(`წავშალოთ პრომპტი "${cp.title}"?`)) {
                this.deleteCustomPrompt(cp.id);
              }
            });

            wrap.appendChild(btn);
            wrap.appendChild(delBtn);
            customContainer.appendChild(wrap);
          });
        }
      }
    },

    // --- 7. Chat History ---
    saveChatHistory(prompt, response, model, reasoning = '') {
      try {
        const activePane = this.app?.state?.panes[this.app?.state?.activeSlotIndex];
        const symbol = (activePane?.options?.symbol || 'BTCUSDT').toUpperCase();
        const interval = activePane?.options?.interval || '1h';
        const candles = activePane?.getActiveCandles ? activePane.getActiveCandles() : (activePane?.candles || []);
        const price = candles.length > 0 ? candles[candles.length - 1].close : null;

        let history = safeGetJSON(STORAGE_KEY_CHAT_HISTORY, []);
        const entry = {
          id: `hist_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
          prompt,
          response,
          reasoning: reasoning || '',
          model,
          symbol,
          interval,
          price,
          time: new Date().toISOString()
        };
        history.unshift(entry);
        if (history.length > 30) history = history.slice(0, 30);
        safeSetItem(STORAGE_KEY_CHAT_HISTORY, JSON.stringify(history));
      } catch (e) {
        console.warn('Chat history save error:', e);
      }
    },

    getChatHistory() {
      try {
        return safeGetJSON(STORAGE_KEY_CHAT_HISTORY, []);
      } catch (e) {
        return [];
      }
    },

    formatRelativeTime(date) {
      const now = new Date();
      const diffSec = Math.floor((now - date) / 1000);
      if (diffSec < 60) return 'ახლახანს';
      const diffMin = Math.floor(diffSec / 60);
      if (diffMin < 60) return `${diffMin} წთ წინ`;
      const diffHr = Math.floor(diffMin / 60);
      if (diffHr < 24) return `${diffHr} სთ წინ`;
      const diffDay = Math.floor(diffHr / 24);
      return `${diffDay} დღის წინ`;
    },

    openHistoryModal() {
      let modal = document.getElementById('ai-history-modal');
      if (!modal) {
        modal = document.createElement('div');
        modal.id = 'ai-history-modal';
        modal.className = 'ai-history-modal-overlay';
        modal.innerHTML = `
          <div class="ai-history-modal-content">
            <div class="ai-history-modal-header">
              <div style="display: flex; align-items: center; gap: 8px;">
                <span style="font-size: 1.2rem;">📜</span>
                <h4 style="margin: 0; font-size: 1rem; color: var(--text-main, #f8fafc);">AI ანალიზების ისტორია</h4>
              </div>
              <div style="display: flex; align-items: center; gap: 8px;">
                <button type="button" class="btn btn-danger-soft btn-xs" id="btn-clear-all-ai-history" title="მთლიანი ისტორიის გასუფთავება">🗑️ გასუფთავება</button>
                <button type="button" class="btn btn-ghost btn-xs" id="btn-close-ai-history" title="დახურვა">✕</button>
              </div>
            </div>
            <div class="ai-history-modal-body" id="ai-history-list"></div>
          </div>
        `;
        document.body.appendChild(modal);

        modal.querySelector('#btn-close-ai-history')?.addEventListener('click', () => {
          this.closeHistoryModal();
        });
        modal.querySelector('#btn-clear-all-ai-history')?.addEventListener('click', () => {
          this.clearAllHistory();
        });
        modal.addEventListener('click', (e) => {
          if (e.target === modal) this.closeHistoryModal();
        });
      }

      this.renderHistoryList();
      modal.classList.add('active');
    },

    closeHistoryModal() {
      const modal = document.getElementById('ai-history-modal');
      if (modal) modal.classList.remove('active');
    },

    renderHistoryList() {
      const container = document.getElementById('ai-history-list');
      if (!container) return;
      const history = this.getChatHistory();

      if (history.length === 0) {
        container.innerHTML = `
          <div style="text-align: center; padding: 2.5rem 1rem; color: var(--text-muted, #94a3b8);">
            <div style="font-size: 2rem; margin-bottom: 8px;">📂</div>
            <div style="font-weight: 500; font-size: 0.95rem;">ისტორია ცარიელია</div>
            <div style="font-size: 0.8rem; margin-top: 4px;">თქვენ მიერ გაშვებული AI ანალიზები აქ ავტომატურად შეინახება.</div>
          </div>
        `;
        return;
      }

      container.innerHTML = '';
      history.forEach(item => {
        const card = document.createElement('div');
        card.className = 'ai-history-item-card';

        const dt = new Date(item.time);
        const relTime = this.formatRelativeTime(dt);
        const exactTime = dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) + ' ' + dt.toLocaleDateString();
        const sym = item.symbol || 'MARKET';
        const tf = item.interval || '1h';
        const priceStr = item.price ? `$${this.formatPx(item.price)}` : '';
        const promptSnippet = (item.prompt || '').trim().slice(0, 120);
        const safeId = this.escapeHtml(String(item.id || ''));

        card.innerHTML = `
          <div class="ai-history-card-top">
            <div style="display: flex; align-items: center; gap: 6px;">
              <span class="ai-history-badge-sym">${this.escapeHtml(sym)}</span>
              <span class="ai-history-badge-tf">${this.escapeHtml(tf)}</span>
              ${priceStr ? `<span class="ai-history-badge-price">${this.escapeHtml(priceStr)}</span>` : ''}
              <span class="ai-history-model-tag">🤖 ${this.escapeHtml(item.model || 'AI')}</span>
            </div>
            <span class="ai-history-time" title="${this.escapeHtml(exactTime)}">⏱ ${this.escapeHtml(relTime)}</span>
          </div>
          <div class="ai-history-prompt-preview">${this.escapeHtml(promptSnippet)}${promptSnippet.length >= 120 ? '...' : ''}</div>
          <div class="ai-history-card-actions">
            <button type="button" class="btn btn-primary btn-xs btn-restore-hist" data-id="${safeId}">👁 ნახვა / აღდგენა</button>
            <button type="button" class="btn btn-ghost btn-xs btn-delete-hist" data-id="${safeId}" title="წაშლა">🗑</button>
          </div>
        `;

        card.querySelector('.btn-restore-hist')?.addEventListener('click', () => {
          this.restoreHistoryItem(item.id);
        });
        card.querySelector('.btn-delete-hist')?.addEventListener('click', (e) => {
          e.stopPropagation();
          this.deleteHistoryItem(item.id);
        });

        container.appendChild(card);
      });
    },

    restoreHistoryItem(id) {
      const history = this.getChatHistory();
      const item = history.find(h => h.id === id);
      if (!item) return;

      const responseContainer = document.getElementById('ai-response-container');
      if (responseContainer) {
        responseContainer.innerHTML = `
          <div class="ai-stream-header" style="background: rgba(14, 165, 233, 0.12); border-left: 3px solid #0ea5e9;">
            <span class="ai-stream-model">📜 აღდგენილი ანალიზი: <strong>${this.escapeHtml(item.symbol || '')} (${this.escapeHtml(item.interval || '')})</strong> | ${this.escapeHtml(item.model || '')}</span>
            <span class="ai-stream-status">⏱ ${this.formatRelativeTime(new Date(item.time))} (${new Date(item.time).toLocaleTimeString()})</span>
          </div>
          <div class="ai-stream-body markdown-body" id="ai-stream-text"></div>
        `;
        const textEl = document.getElementById('ai-stream-text');
        if (textEl) {
          const thinkHtml = item.reasoning
            ? `<details class="ai-reasoning-details"><summary>🧠 აზროვნების პროცესი (Reasoning)</summary><div class="ai-reasoning-text">${this.renderMarkdown(item.reasoning)}</div></details>\n`
            : '';
          textEl.innerHTML = thinkHtml + this.renderMarkdown(item.response);
        }
      }

      const promptInput = document.getElementById('ai-prompt-input');
      if (promptInput && item.prompt) {
        promptInput.value = item.prompt;
      }

      this.parseAndRenderActions(item.response);
      this.closeHistoryModal();

      if (this.app?.showToast) {
        this.app.showToast(`აღდგენილია ${item.symbol || ''} ანალიზი (${this.formatRelativeTime(new Date(item.time))})`, 'success');
      }
    },

    deleteHistoryItem(id) {
      try {
        let history = this.getChatHistory().filter(h => h.id !== id);
        safeSetItem(STORAGE_KEY_CHAT_HISTORY, JSON.stringify(history));
        this.renderHistoryList();
      } catch (e) {}
    },

    clearAllHistory() {
      if (confirm('ნამდვილად გსურთ მთლიანი AI ისტორიის წაშლა?')) {
        localStorage.removeItem(STORAGE_KEY_CHAT_HISTORY);
        this.renderHistoryList();
        if (this.app?.showToast) this.app.showToast('AI ისტორია გასუფთავდა', 'info');
      }
    },

    // --- 8. UI Wireup ---
    setupUI() {
      // 1. Top navigation button trigger
      const btnHeaderAI = document.getElementById('btn-open-ai-studio');
      if (btnHeaderAI) {
        btnHeaderAI.addEventListener('click', () => {
          this.openTab();
        });
      }

      // Keyboard shortcut Alt+A to toggle AI Studio (ignore typing in inputs or open modals)
      window.addEventListener('keydown', (e) => {
        if (e.altKey && !e.ctrlKey && !e.metaKey && (e.code === 'KeyA' || e.key === 'a' || e.key === 'A')) {
          const ae = document.activeElement;
          const isInput = ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' || ae.tagName === 'SELECT' || ae.isContentEditable);
          if (isInput || document.querySelector('dialog[open]')) return;
          e.preventDefault();
          this.openTab();
        }
      });

      // 2. Save API key button & form submit handler
      const formVeniceKey = document.getElementById('form-venice-key');
      const btnSaveKey = document.getElementById('btn-save-venice-key');
      const inputKey = document.getElementById('venice-api-key-input');
      const selectMode = document.getElementById('venice-storage-mode');

      if (formVeniceKey) {
        formVeniceKey.addEventListener('submit', (e) => {
          e.preventDefault();
          if (btnSaveKey) btnSaveKey.click();
        });
      }

      if (selectMode) {
        selectMode.addEventListener('change', () => {
          const nextMode = selectMode.value === 'session' ? 'session' : 'local';
          const curKey = this.getApiKey();
          if (curKey) {
            this.saveApiKey(curKey, nextMode);
            if (this.app?.showToast) {
              this.app.showToast(`API Key გადატანილია: ${nextMode === 'session' ? 'მხოლოდ სესიაში' : 'ამ მოწყობილობაზე'}`, 'info');
            }
          } else {
            safeSetItem(STORAGE_KEY_MODE, nextMode);
          }
        });
      }

      if (btnSaveKey && inputKey) {
        btnSaveKey.addEventListener('click', () => {
          const key = inputKey.value.trim();
          if (!key) {
            if (this.app?.showToast) this.app.showToast('შეიყვანეთ Venice API Key', 'warn');
            return;
          }
          const mode = selectMode ? selectMode.value : 'local';
          this.saveApiKey(key, mode);
          if (this.app?.showToast) {
            this.app.showToast(`Venice API Key შენახულია (${mode === 'session' ? 'მხოლოდ სესიაში' : 'ამ მოწყობილობაზე'})`, 'success');
          }
          inputKey.value = '';
          this._modelsFetchedOnce = true;
          this.fetchModels(true);
        });

        inputKey.addEventListener('keydown', (e) => {
          if (e.isComposing || e.keyCode === 229) return;
          if (e.key === 'Enter' && !formVeniceKey) {
            e.preventDefault();
            btnSaveKey.click();
          }
        });
      }

      // Toggle show/hide API key
      const btnToggleKey = document.getElementById('btn-toggle-venice-key');
      if (btnToggleKey && inputKey) {
        btnToggleKey.addEventListener('click', () => {
          if (inputKey.type === 'password') {
            inputKey.type = 'text';
            btnToggleKey.textContent = '🙈';
          } else {
            inputKey.type = 'password';
            btnToggleKey.textContent = '👁';
          }
        });
      }

      // Clear API key button
      const btnClearKey = document.getElementById('btn-clear-venice-key');
      if (btnClearKey) {
        btnClearKey.addEventListener('click', () => {
          if (confirm('ნამდვილად გსურთ API Key-ს წაშლა ამ მოწყობილობიდან?')) {
            this.clearApiKey();
          }
        });
      }

      // 3. Refresh models button
      const btnRefreshModels = document.getElementById('btn-refresh-venice-models');
      if (btnRefreshModels) {
        btnRefreshModels.addEventListener('click', () => {
          this.fetchModels(true);
        });
      }

      // Model select change
      const modelSelect = document.getElementById('venice-model-select');
      if (modelSelect) {
        modelSelect.addEventListener('change', () => {
          safeSetItem(STORAGE_KEY_MODEL, modelSelect.value);
          this.updateModelBadges();
        });
      }

      // 4. Run & Stop buttons
      const btnRun = document.getElementById('btn-run-ai-analysis');
      if (btnRun) {
        btnRun.addEventListener('click', () => {
          this.runAnalysis();
        });
      }

      const btnStop = document.getElementById('btn-stop-ai-analysis');
      if (btnStop) {
        btnStop.addEventListener('click', () => {
          this.stopAnalysis();
        });
      }

      const btnClearOutput = document.getElementById('btn-clear-ai-output');
      if (btnClearOutput) {
        btnClearOutput.addEventListener('click', () => {
          const container = document.getElementById('ai-response-container');
          const actionsBar = document.getElementById('ai-actions-bar');
          if (container) container.innerHTML = '<div class="ai-empty-state">აირჩიეთ პრომპტი ან დასვით შეკითხვა და დააჭირეთ „🚀 ანალიზის გაშვება“-ს.</div>';
          if (actionsBar) {
            actionsBar.innerHTML = '';
            actionsBar.style.display = 'none';
          }
        });
      }

      const btnOpenHistory = document.getElementById('btn-open-ai-history');
      if (btnOpenHistory) {
        btnOpenHistory.addEventListener('click', () => {
          this.openHistoryModal();
        });
      }

      // 5. Add custom prompt button (native modal dialog instead of window.prompt)
      const btnAddCustomPrompt = document.getElementById('btn-add-custom-prompt');
      const customPromptDlg = document.getElementById('dialog-venice-custom-prompt');
      const titleInp = document.getElementById('input-venice-prompt-title');
      const bodyInp = document.getElementById('input-venice-prompt-body');
      const btnSaveCustomPrompt = document.getElementById('btn-save-venice-custom-prompt');

      if (btnAddCustomPrompt) {
        btnAddCustomPrompt.addEventListener('click', () => {
          const promptInput = document.getElementById('ai-prompt-input');
          const curText = promptInput ? promptInput.value.trim() : '';
          if (customPromptDlg && typeof customPromptDlg.showModal === 'function') {
            if (titleInp) titleInp.value = '';
            if (bodyInp) bodyInp.value = curText || '';
            customPromptDlg.showModal();
            if (titleInp) titleInp.focus();
          }
        });
      }

      if (btnSaveCustomPrompt && customPromptDlg) {
        btnSaveCustomPrompt.addEventListener('click', () => {
          const title = (titleInp?.value || '').trim();
          const body = (bodyInp?.value || '').trim();
          if (!title || !body) {
            if (this.app?.showToast) this.app.showToast('შეიყვანეთ სახელი და პრომპტის ტექსტი', 'warn');
            return;
          }
          this.saveCustomPrompt(title, body);
          customPromptDlg.close();
        });
      }

      this.renderPromptChips();
    },

    loadSavedSettings() {
      // Storage mode
      const mode = safeStorageGet(window.localStorage, STORAGE_KEY_MODE, 'local');
      const selectMode = document.getElementById('venice-storage-mode');
      if (selectMode) selectMode.value = mode;

      this.updateKeyStatusUI();
    },

    openTab() {
      if (window.OmniProFeatures?.openDockTab) {
        window.OmniProFeatures.openDockTab('ai-studio');
      } else {
        const dock = document.getElementById('bottom-dock');
        if (dock) dock.classList.remove('collapsed');
        document.querySelectorAll('.dock-tab-btn').forEach(b => b.classList.toggle('active', b.dataset.dock === 'ai-studio'));
        document.querySelectorAll('.dock-panel').forEach(p => p.classList.toggle('active', p.id === 'panel-ai-studio'));
      }
      this.onTabOpened();
    },

    onTabOpened() {
      this.updateKeyStatusUI();
      if (!this._modelsFetchedOnce) {
        this._modelsFetchedOnce = true;
        this.fetchModels(false);
      }
      const promptInput = document.getElementById('ai-prompt-input');
      if (promptInput && !promptInput.value) {
        promptInput.value = BUILTIN_PROMPTS[0].prompt;
        const firstChip = document.querySelector('#ai-builtin-prompts-list .ai-prompt-chip');
        if (firstChip) firstChip.classList.add('active');
      }
    },

    // --- 9. Minimal Secure Markdown Renderer ---
    renderMarkdown(text) {
      if (!text) return '';
      let escaped = this.escapeHtml(text);

      // Hide or stylize <omnichart-actions>...</omnichart-actions> block in raw markdown view
      escaped = escaped.replace(/&lt;omnichart-actions&gt;([\s\S]*?)&lt;\/omnichart-actions&gt;/g, (match, inner) => {
        return `<div class="ai-actions-detected-pill">⚡ ჩარტის მოქმედებები მზადაა (იხილეთ ქვემოთ ღილაკები)</div>`;
      });

      // Protect code blocks ```language ... ```
      const codeBlocks = [];
      escaped = escaped.replace(/```([a-zA-Z0-9_-]*)\r?\n?([\s\S]*?)```/g, (m, lang, code) => {
        const id = `__CODE_BLOCK_${codeBlocks.length}__`;
        codeBlocks.push(`<pre class="code-block"><code class="lang-${lang}">${code}</code></pre>`);
        return id;
      });

      // Protect inline code
      const inlineCodes = [];
      escaped = escaped.replace(/`([^`\n]+)`/g, (m, code) => {
        const id = `__INLINE_CODE_${inlineCodes.length}__`;
        inlineCodes.push(`<code class="inline-code">${code}</code>`);
        return id;
      });

      // Headings
      escaped = escaped.replace(/^### (.*$)/gim, '<h3>$1</h3>');
      escaped = escaped.replace(/^## (.*$)/gim, '<h2>$1</h2>');
      escaped = escaped.replace(/^# (.*$)/gim, '<h1>$1</h1>');

      // Bold & Italic
      escaped = escaped.replace(/\*\*([^\n*]+(?:\*(?!\*)[^\n*]*)*)\*\*/g, '<strong>$1</strong>');
      escaped = escaped.replace(/(^|[^\w*])\*([^\n*]+)\*(?=[^\w*]|$)/g, '$1<em>$2</em>');

      // Lists
      escaped = escaped.replace(/^\s*• (.*$)/gim, '<li>$1</li>');
      escaped = escaped.replace(/^\s*- (.*$)/gim, '<li>$1</li>');
      escaped = escaped.replace(/((?:<li>.*?<\/li>\r?\n?)+)/gi, (m) => `<ul>${m.replace(/\r?\n/g, '')}</ul>`);

      // Line breaks
      escaped = escaped.replace(/\r?\n\r?\n/g, '<br><br>');

      // Restore inline codes and code blocks
      inlineCodes.forEach((code, i) => {
        escaped = escaped.replace(`__INLINE_CODE_${i}__`, () => code);
      });
      codeBlocks.forEach((block, i) => {
        escaped = escaped.replace(`__CODE_BLOCK_${i}__`, () => block);
      });

      return escaped;
    },

    escapeHtml(str) {
      if (!str) return '';
      return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    }
  };

  window.OmniVeniceAI = OmniVeniceAI;

  // Auto-init on DOM readiness or when app is loaded
  function autoInitVenice() {
    if (OmniVeniceAI._initialized) return;
    OmniVeniceAI.init(window.OmniStudioApp || null);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', autoInitVenice);
  } else {
    autoInitVenice();
  }
})();
