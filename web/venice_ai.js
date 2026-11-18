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
    }
  ];

  const OmniVeniceAI = {
    app: null,
    models: [...FALLBACK_MODELS],
    activeAbortController: null,
    isStreaming: false,
    _initialized: false,

    init(app) {
      if (app) this.app = app;
      if (this._initialized && this.app) return;
      this._initialized = true;
      this.setupUI();
      this.loadSavedSettings();
      this.renderModelsDropdown();
      this.fetchModels(false);
    },

    // --- 1. API Key & Security Management ---
    getApiKey() {
      const mode = localStorage.getItem(STORAGE_KEY_MODE) || 'local';
      if (mode === 'session') {
        return (sessionStorage.getItem(STORAGE_KEY_SESSION) || '').trim();
      }
      return (localStorage.getItem(STORAGE_KEY_LOCAL) || '').trim();
    },

    saveApiKey(key, mode = 'local') {
      const cleanKey = (key || '').trim();
      safeSetItem(STORAGE_KEY_MODE, mode);
      if (mode === 'session') {
        sessionStorage.setItem(STORAGE_KEY_SESSION, cleanKey);
        localStorage.removeItem(STORAGE_KEY_LOCAL);
      } else {
        safeSetItem(STORAGE_KEY_LOCAL, cleanKey);
        sessionStorage.removeItem(STORAGE_KEY_SESSION);
      }
      this.updateKeyStatusUI();
    },

    clearApiKey() {
      localStorage.removeItem(STORAGE_KEY_LOCAL);
      sessionStorage.removeItem(STORAGE_KEY_SESSION);
      const input = document.getElementById('venice-api-key-input');
      if (input) input.value = '';
      this.updateKeyStatusUI();
      if (this.app?.showToast) {
        this.app.showToast('Venice API Key წაიშალა მოწყობილობიდან', 'info');
      }
    },

    updateKeyStatusUI() {
      const statusEl = document.getElementById('venice-key-status');
      const input = document.getElementById('venice-api-key-input');
      const key = this.getApiKey();
      const mode = localStorage.getItem(STORAGE_KEY_MODE) || 'local';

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
      const select = document.getElementById('venice-model-select');
      const refreshBtn = document.getElementById('btn-refresh-venice-models');

      if (refreshBtn) refreshBtn.disabled = true;

      try {
        const apiKey = this.getApiKey();
        const headers = { 'Accept': 'application/json' };
        if (apiKey) {
          headers['Authorization'] = `Bearer ${apiKey}`;
        }

        const nativeFetch = window._nativeFetch || window.fetch;
        const resp = await nativeFetch(`${VENICE_API_BASE}/models?type=text`, {
          method: 'GET',
          headers
        });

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
        }
      } catch (err) {
        console.warn('Venice.ai models fetch failed, using fallback list:', err);
        if (!this.models || this.models.length === 0) {
          this.models = [...FALLBACK_MODELS];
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

    // --- 3. Full Context Builder ---
    buildChartContext() {
      const activePane = this.app?.state?.panes[this.app?.state?.activeSlotIndex];
      if (!activePane || !activePane.candles || activePane.candles.length === 0) {
        return {
          text: 'ჩარტის მონაცემები მიუწვდომელია.',
          screenshot: null
        };
      }

      const candles = activePane.candles;
      const lastCandle = candles[candles.length - 1];
      const prevCandle = candles.length > 1 ? candles[candles.length - 2] : lastCandle;
      const symbol = activePane.options.symbol || 'BTCUSDT';
      const interval = activePane.options.interval || '1h';
      const chartType = activePane.options.chartType || 'candles';

      // Price and 24h/recent change
      const curPrice = lastCandle.close;
      const chgSincePrev = prevCandle.close ? ((curPrice - prevCandle.close) / prevCandle.close * 100) : 0;

      // High / Low of last 50 candles
      const sample = candles.slice(-50);
      let high50 = -Infinity, low50 = Infinity, totalVol50 = 0;
      sample.forEach(c => {
        if (c.high > high50) high50 = c.high;
        if (c.low < low50) low50 = c.low;
        totalVol50 += (c.volume || 0);
      });

      // Indicators Evaluation
      const indicatorsSummary = [];
      const inds = activePane.indicators || [];
      const closes = candles.map(c => c.close);

      inds.forEach(ind => {
        if (!ind.enabled) return;
        const type = ind.type;

        try {
          if (type === 'RSI' && typeof IndicatorsEngine !== 'undefined') {
            const rsiFn = IndicatorsEngine.rsi || IndicatorsEngine.calculateRSI;
            if (rsiFn) {
              const rsiArr = rsiFn.call(IndicatorsEngine, closes, ind.params?.length || 14);
              const lastRsi = rsiArr[rsiArr.length - 1];
              if (lastRsi !== null && lastRsi !== undefined) {
                indicatorsSummary.push(`RSI(14): ${lastRsi.toFixed(1)} ${lastRsi >= 70 ? '⚠️ Overbought' : lastRsi <= 30 ? '🟢 Oversold' : ''}`);
              }
            }
          } else if (type === 'MACD' && typeof IndicatorsEngine !== 'undefined') {
            const macdFn = IndicatorsEngine.macd || IndicatorsEngine.calculateMACD;
            if (macdFn) {
              const m = macdFn.call(IndicatorsEngine, closes, ind.params?.fast || 12, ind.params?.slow || 26, ind.params?.signal || 9);
              const lastM = m.macd[m.macd.length - 1];
              const lastS = m.signal[m.signal.length - 1];
              const histArr = m.hist || m.histogram;
              const lastH = histArr ? histArr[histArr.length - 1] : 0;
              if (lastM !== undefined && lastS !== undefined) {
                indicatorsSummary.push(`MACD: line=${lastM.toFixed(2)}, signal=${lastS.toFixed(2)}, hist=${lastH?.toFixed(2)} (${lastH >= 0 ? '🟢 Bullish' : '🔴 Bearish'})`);
              }
            }
          } else if (type === 'EMA' && typeof IndicatorsEngine !== 'undefined') {
            const emaFn = IndicatorsEngine.ema || IndicatorsEngine.calculateEMA;
            if (emaFn) {
              const len = ind.params?.length || 20;
              const emaArr = emaFn.call(IndicatorsEngine, closes, len);
              const lastEma = emaArr[emaArr.length - 1];
              if (lastEma) indicatorsSummary.push(`EMA(${len}): $${lastEma.toFixed(2)} (${curPrice >= lastEma ? 'Above' : 'Below'})`);
            }
          } else if (type === 'SMA' && typeof IndicatorsEngine !== 'undefined') {
            const smaFn = IndicatorsEngine.sma || IndicatorsEngine.calculateSMA;
            if (smaFn) {
              const len = ind.params?.length || 20;
              const smaArr = smaFn.call(IndicatorsEngine, closes, len);
              const lastSma = smaArr[smaArr.length - 1];
              if (lastSma) indicatorsSummary.push(`SMA(${len}): $${lastSma.toFixed(2)} (${curPrice >= lastSma ? 'Above' : 'Below'})`);
            }
          } else if (type === 'SUPERTREND' && typeof IndicatorsEngine !== 'undefined') {
            const stFn = IndicatorsEngine.supertrend || IndicatorsEngine.calculateSuperTrend;
            if (stFn) {
              const st = stFn.call(IndicatorsEngine, candles, ind.params?.atrPeriod || 10, ind.params?.factor || 3.0);
              const stArr = st.supertrend || st.trend;
              const lastSt = stArr ? stArr[stArr.length - 1] : null;
              const lastDir = st.direction ? st.direction[st.direction.length - 1] : 1;
              if (lastSt) indicatorsSummary.push(`SuperTrend: $${lastSt.toFixed(2)} (${lastDir === 1 ? '🟢 Bull' : '🔴 Bear'})`);
            }
          } else if (type === 'SENTIMENT_EXTREME' && typeof IndicatorsEngine !== 'undefined') {
            const sentFn = IndicatorsEngine.calculateSentimentExtreme;
            if (sentFn) {
              const sent = sentFn.call(IndicatorsEngine, candles);
              const sentArr = (sent && (sent.sentiment || (sent.plots && sent.plots[0]?.series))) || [];
              const lastScore = sentArr.length > 0 ? sentArr[sentArr.length - 1] : undefined;
              if (lastScore !== undefined && lastScore !== null) {
                indicatorsSummary.push(`Bloodbath & Tattoo Sentiment Index: ${lastScore.toFixed(1)}/100 (${lastScore <= 15 ? '🩸 EXTREME PANIC / BLOODBATH BUY' : lastScore >= 85 ? '💀 EUPHORIA / TATTOO SELL' : 'Neutral Zone'})`);
              }
            }
          } else if (type === 'BB' && typeof IndicatorsEngine !== 'undefined') {
            const bbFn = IndicatorsEngine.bollingerBands || IndicatorsEngine.calculateBollingerBands;
            if (bbFn) {
              const bb = bbFn.call(IndicatorsEngine, closes, ind.params?.length || 20, ind.params?.mult || 2.0);
              const u = bb.upper[bb.upper.length - 1];
              const m = bb.middle[bb.middle.length - 1];
              const l = bb.lower[bb.lower.length - 1];
              if (u && l) indicatorsSummary.push(`Bollinger Bands(20,2): Upper=$${u.toFixed(2)}, Mid=$${m.toFixed(2)}, Lower=$${l.toFixed(2)}`);
            }
          } else if (type === 'GAUSSIAN' && typeof IndicatorsEngine !== 'undefined') {
            const gcFn = IndicatorsEngine.gaussianChannel || IndicatorsEngine.calculateGaussianChannel;
            if (gcFn) {
              const g = gcFn.call(IndicatorsEngine, candles, ind.params?.period || 144, ind.params?.poles || 4, ind.params?.mult || 1.414);
              const top = g.upper[g.upper.length - 1];
              const mid = g.middle ? g.middle[g.middle.length - 1] : (g.filtered ? g.filtered[g.filtered.length - 1] : null);
              const bot = g.lower[g.lower.length - 1];
              const dir = g.direction ? g.direction[g.direction.length - 1] : 1;
              if (top && bot) indicatorsSummary.push(`Gaussian Channel(144, 4): Top=$${top.toFixed(2)}, Mid=$${mid ? mid.toFixed(2) : '-'}, Bot=$${bot.toFixed(2)} (${dir === 1 ? '🟢 Bullish' : '🔴 Bearish'})`);
            }
          } else if (type === 'STOCH_RSI' && typeof IndicatorsEngine !== 'undefined') {
            const srsiFn = IndicatorsEngine.stochRsi;
            if (srsiFn) {
              const srsi = srsiFn.call(IndicatorsEngine, closes, ind.params?.rsiPeriod || 14, ind.params?.stochPeriod || 14, ind.params?.kSmooth || 3, ind.params?.dSmooth || 3);
              const lastK = srsi.k[srsi.k.length - 1];
              const lastD = srsi.d[srsi.d.length - 1];
              if (lastK !== undefined && lastK !== null) {
                const dStr = (lastD !== undefined && lastD !== null) ? lastD.toFixed(1) : '--';
                indicatorsSummary.push(`Stoch RSI: K=${lastK.toFixed(1)}, D=${dStr}`);
              }
            }
          } else if (type === 'KDJ' && typeof IndicatorsEngine !== 'undefined' && IndicatorsEngine.kdj) {
            const period = ind.params?.period || ind.params?.length || 9;
            const signal = ind.params?.signal || ind.params?.smooth || 3;
            const res = IndicatorsEngine.kdj(candles, period, signal);
            const lastK = res.k[res.k.length - 1];
            const lastD = res.d[res.d.length - 1];
            const lastJ = res.j[res.j.length - 1];
            if (lastK !== undefined && lastK !== null && lastD !== null && lastJ !== null) {
              indicatorsSummary.push(`KDJ(${period},${signal}): K=${lastK.toFixed(1)}, D=${lastD.toFixed(1)}, J=${lastJ.toFixed(1)} (${lastJ > lastD ? '🟢 Bullish J>D' : '🔴 Bearish J<=D'})`);
            }
          }
        } catch (indErr) {
          console.warn(`Indicator evaluation warning (${type}):`, indErr);
        }
      });

      // Orderbook Depth Summary
      let obSummary = 'არ არის ხელმისაწვდომი';
      if (activePane.orderbook && (activePane.orderbook.bids || activePane.orderbook.asks)) {
        const bids = activePane.orderbook.bids || [];
        const asks = activePane.orderbook.asks || [];
        const fmtEntry = (e) => Array.isArray(e) ? `$${e[0]} (${e[1]})` : `$${e.price} (${e.qty})`;
        const topBids = bids.slice(0, 4).map(fmtEntry).join(', ');
        const topAsks = asks.slice(0, 4).map(fmtEntry).join(', ');
        obSummary = `Bids: ${topBids} | Asks: ${topAsks}`;
      }

      // Drawings on Chart
      const drawings = (activePane.drawings || []).map(d => {
        const pts = (d.points || []).map(p => `$${p.price?.toFixed(2)}`).join(' -> ');
        const drwType = String(d.type || d.toolType || 'DRAWING').toUpperCase();
        return `[${drwType}] ${d.label || ''} ${pts}`;
      });

      // Recent 10 Candles
      const recentCandles = candles.slice(-10).map(c => {
        const dt = new Date(c.time * 1000).toISOString().replace('T', ' ').slice(5, 16);
        return `  ${dt}: O=${c.open.toFixed(2)} H=${c.high.toFixed(2)} L=${c.low.toFixed(2)} C=${c.close.toFixed(2)} Vol=${Math.round(c.volume || 0)}`;
      }).join('\n');

      // Paper Trading Stats
      const openTrades = (this.app?.state?.openTrades || []).filter(t => t.symbol === symbol);
      const openTradesStr = openTrades.length > 0
        ? openTrades.map(t => {
            const ep = t.entry_price ?? t.entryPrice ?? '--';
            const sl = t.sl_price ?? t.slPrice ?? '--';
            const tp = t.tp_price ?? t.tpPrice ?? '--';
            return `${t.side} Entry=$${ep} SL=${sl} TP=${tp}`;
          }).join(', ')
        : 'ღია პოზიცია არ არის';

      // Build formatted text block
      const contextText = `=== OMNICHART STUDIO LIVE CONTEXT ===
- აქტიური სიმბოლო: ${symbol} (მხოლოდ ამ სიმბოლოს ფასები და დონეები გააანალიზე!)
- მიმდინარე ზუსტი საბაზრო ფასი: $${curPrice} (ბოლო სანთლის ცვლილება: ${chgSincePrev >= 0 ? '+' : ''}${chgSincePrev.toFixed(2)}%)
- ბოლო 50 სანთლის დიაპაზონი: Min=$${low50.toFixed(2)} | Max=$${high50.toFixed(2)}
- ტაიმფრეიმი: ${interval} | სტილი: ${chartType}
- ჩართული ინდიკატორები:
${indicatorsSummary.length > 0 ? indicatorsSummary.map(s => '  • ' + s).join('\n') : '  • ჩართული ინდიკატორები არ არის'}
- Orderbook Depth: ${obSummary}
- ჩარტის აქტიური ნახაზები: ${drawings.length > 0 ? drawings.join('; ') : 'არ არის'}
- მიმდინარე Paper ტრეიდები (${symbol}): ${openTradesStr}
- ბოლო 10 სანთლის OHLCV:
${recentCandles}
======================================`;

      // Screenshot vision capture if enabled
      let screenshot = null;
      const visionCheck = document.getElementById('ai-include-vision');
      const select = document.getElementById('venice-model-select');
      const curModel = this.models.find(m => m.id === select?.value);

      if (visionCheck && visionCheck.checked && (!curModel || curModel.vision)) {
        try {
          if (activePane.canvas) {
            screenshot = activePane.canvas.toDataURL('image/jpeg', 0.85);
          }
        } catch (e) {
          console.warn('Canvas screenshot export failed:', e);
        }
      }

      return { text: contextText, screenshot, symbol, curPrice };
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
      const userPrompt = (customPromptText || promptInput?.value || '').trim();
      if (!userPrompt) {
        if (this.app?.showToast) {
          this.app.showToast('გთხოვთ, აირჩიოთ პრომპტი ან ჩაწეროთ შეკითხვა', 'warn');
        }
        return;
      }

      const select = document.getElementById('venice-model-select');
      let modelId = select?.value || localStorage.getItem(STORAGE_KEY_MODEL) || 'gemini-3-8-flash';
      if (!modelId || modelId === '') {
        modelId = 'gemini-3-8-flash';
      }
      safeSetItem(STORAGE_KEY_MODEL, modelId);

      const enableWebSearch = !!document.getElementById('ai-enable-websearch')?.checked;
      const enableReasoning = !!document.getElementById('ai-enable-reasoning')?.checked;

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

      // Abort previous run if active
      if (this.activeAbortController) {
        this.activeAbortController.abort();
      }
      this.activeAbortController = new AbortController();

      try {
        const { text: contextText, screenshot, symbol, curPrice } = this.buildChartContext();

        const priceNum = curPrice && !isNaN(curPrice) && curPrice > 0 ? curPrice : 100;
        const supPrice = (priceNum * 0.98).toFixed(priceNum < 10 ? 4 : 2);
        const resPrice = (priceNum * 1.03).toFixed(priceNum < 10 ? 4 : 2);
        const entryPrice = (priceNum * 0.985).toFixed(priceNum < 10 ? 4 : 2);
        const slPrice = (priceNum * 0.96).toFixed(priceNum < 10 ? 4 : 2);
        const tpPrice = (priceNum * 1.03).toFixed(priceNum < 10 ? 4 : 2);

        const systemMessage = `შენ ხარ OmniChart Studio-ს წამყვანი ფინანსური და კრიპტო ანალიტიკოსი AI.
გეძლევა რეალური დროის ჩარტის ზუსტი ციფრები, ინდიკატორები (RSI, MACD, Moving Averages, SuperTrend, Bloodbath & Tattoo Sentiment), Orderbook კედლები და (თუ მხარდაჭერილია) გრაფიკის ვიზუალური სურათი.
პასუხი დაწერე პროფესიონალურ, მკაფიო და გამართულ ქართულ ენაზე. გამოიყენე Markdown ფორმატირება (სათაურები, ბულეტები, bold, კოდის ბლოკები).

⚠️ კრიტიკულად მნიშვნელოვანი წესი:
ყველა დონე (Support, Resistance, Target) და სავაჭრო გეგმის ფასი (Entry, Stop Loss, Take Profit) აუცილებლად უნდა იყოს მიმდინარე აქტიური სიმბოლოს რეალურ ფასთან (${symbol} = $${priceNum}) შესაბამისი!
არასოდეს გამოიყენო სხვა სიმბოლოს (მაგ. ბიტკოინის) ფასები, თუ აქტიურია ${symbol}!

როდესაც აანალიზებ სეტაპს ან დონეებს, პასუხის ბოლოში აუცილებლად დაურთე ზუსტად ასეთი XML ბლოკი (ფასები მოარგე მიმდინარე ფასს $${priceNum}):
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
        const resp = await nativeFetch(`${VENICE_API_BASE}/chat/completions`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${apiKey}`
          },
          body: JSON.stringify(requestBody),
          signal: this.activeAbortController.signal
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
          throw new Error(`Venice API შეცდომა (${resp.status}): ${errText || resp.statusText}`);
        }

        let fullContent = '';
        let renderRafPending = false;
        const reader = resp.body.getReader();
        const decoder = new TextDecoder('utf-8');
        let buffer = '';

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop(); // keep partial line

          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed || !trimmed.startsWith('data:')) continue;
            if (trimmed === 'data: [DONE]') continue;

            try {
              const data = JSON.parse(trimmed.slice(5).trim());
              const token = data.choices?.[0]?.delta?.content || '';
              if (token) {
                fullContent += token;
                if (streamTextEl && !renderRafPending) {
                  renderRafPending = true;
                  requestAnimationFrame(() => {
                    renderRafPending = false;
                    if (streamTextEl) {
                      streamTextEl.innerHTML = this.renderMarkdown(fullContent);
                      streamTextEl.scrollTop = streamTextEl.scrollHeight;
                    }
                  });
                }
              }
            } catch (e) {
              // ignore parse errors for partial chunks
            }
          }
        }

        // Finished streaming
        if (streamTextEl) {
          streamTextEl.innerHTML = this.renderMarkdown(fullContent);
          streamTextEl.scrollTop = streamTextEl.scrollHeight;
        }
        const streamStatus = document.querySelector('.ai-stream-status');
        if (streamStatus) streamStatus.textContent = 'ანალიზი დასრულებულია ✅';

        this.parseAndRenderActions(fullContent);
        this.saveChatHistory(userPrompt, fullContent, modelId);
        if (this.app?.playAudioPing) this.app.playAudioPing('order');

      } catch (err) {
        if (err.name === 'AbortError') {
          if (streamTextEl) streamTextEl.innerHTML += '<p style="color:#f59e0b;"><em>[ანალიზი შეჩერდა მომხმარებლის მიერ]</em></p>';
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
        this.isStreaming = false;
        this.updateRunButtonState(false);
        this.activeAbortController = null;
      }
    },

    stopAnalysis() {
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
      const match = content.match(/<omnichart-actions>([\s\S]*?)<\/omnichart-actions>/);
      if (match && match[1]) {
        try {
          actionsObj = JSON.parse(match[1].trim());
        } catch (e) {
          console.warn('Failed to parse <omnichart-actions> JSON:', e);
        }
      }

      // Check for code blocks
      const codeMatch = content.match(/```(?:javascript|js)\n([\s\S]*?)```/);
      const extractedCode = (actionsObj?.scriptCode || (codeMatch ? codeMatch[1] : '')).trim();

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

      // 2. Paper Trade setup button
      if (actionsObj && actionsObj.tradeSetup && actionsObj.tradeSetup.entryPrice) {
        const btnTrade = document.createElement('button');
        btnTrade.className = 'btn btn-accent btn-sm btn-actionable';
        const side = actionsObj.tradeSetup.side || 'BUY';
        btnTrade.innerHTML = `⚡ გადაიტანე Paper Trade-ში (${side} @ $${actionsObj.tradeSetup.entryPrice})`;
        btnTrade.title = 'Entry, SL და TP დონეების გადატანა Paper Trading-ის ფორმაში';
        btnTrade.addEventListener('click', () => {
          this.applyTradeSetup(actionsObj.tradeSetup);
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
      const activePane = this.app?.state?.panes[this.app?.state?.activeSlotIndex];
      if (!activePane) return;

      const symbol = (activePane.options.symbol || 'BTCUSDT').toUpperCase();
      const candles = activePane.candles || [];
      const curPrice = candles.length > 0 ? candles[candles.length - 1].close : 0;
      let addedCount = 0;
      let invalidCount = 0;

      levels.forEach((lvl, idx) => {
        const price = parseFloat(lvl.price);
        if (!price || isNaN(price)) return;

        // Price Sanity Check: If price is wildly off (>5x or <0.2x of current price)
        if (curPrice > 0 && (price > curPrice * 5 || price < curPrice * 0.2)) {
          console.warn(`AI level price ${price} is out of realistic range for ${symbol} ($${curPrice})`);
          invalidCount++;
          return;
        }

        const color = lvl.color || (lvl.label?.toLowerCase().includes('support') ? '#10b981' : '#ef4444');
        const drawing = {
          id: `ai_lvl_${Date.now()}_${idx}`,
          toolType: 'horizontal',
          type: 'horizontal',
          symbol: symbol,
          color: color,
          style: {
            color: color,
            lineWidth: 2.0,
            dashed: false
          },
          label: lvl.label || 'AI Level',
          points: [{ barIndex: Math.max(0, candles.length - 1), time: Math.floor(Date.now() / 1000), price: price }]
        };

        activePane.drawings.push(drawing);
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
          this.app.showToast(`⚠️ AI დონეები ($${levels[0]?.price}) არ შეესაბამება ${symbol}-ის მიმდინარე ფასს ($${curPrice}). გთხოვთ ხელახლა გაუშვათ ანალიზი.`, 'warning', 5000);
        }
        return;
      }

      activePane.render();
      if (this.app?.playAudioPing) this.app.playAudioPing('order');
      if (this.app?.showToast) {
        this.app.showToast(`ჩარტზე დაემატა ${addedCount} AI დონე (${symbol})`, 'success');
      }
    },

    clearAiLevelsFromChart() {
      const activePane = this.app?.state?.panes[this.app?.state?.activeSlotIndex];
      if (!activePane) return;
      const symbol = (activePane.options.symbol || 'BTCUSDT').toUpperCase();

      const toRemove = [];
      activePane.drawings = (activePane.drawings || []).filter(d => {
        const isAi = (d.id && String(d.id).startsWith('ai_lvl_')) || d.isAiLevel === true;
        if (isAi) {
          toRemove.push(d);
          return false;
        }
        return true;
      });

      if (toRemove.length > 0) {
        const fetcher = (this.app && this.app.apiFetch) || (typeof window.apiFetch === 'function' ? window.apiFetch : null);
        if (fetcher) {
          toRemove.forEach(d => {
            fetcher(`/api/drawings?id=${encodeURIComponent(d.id)}`, { method: 'DELETE' }).catch(() => {});
          });
        }
      }

      activePane.render();
      if (this.app?.showToast) {
        this.app.showToast(`ჩარტიდან წაიშალა ${toRemove.length} AI დონე (${symbol})`, 'info', 2500);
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

      // 2. Fill inputs
      const activePane = this.app?.state?.panes[this.app?.state?.activeSlotIndex];
      const symInput = document.getElementById('order-symbol');
      if (symInput && activePane) symInput.value = activePane.options.symbol;

      const sideBuy = document.getElementById('btn-side-buy');
      const sideSell = document.getElementById('btn-side-sell');
      if (setup.side === 'SELL') {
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
      if (typeSelect && setup.orderType) typeSelect.value = setup.orderType;

      const entryInput = document.getElementById('order-entry-price');
      if (entryInput && setup.entryPrice) entryInput.value = setup.entryPrice;

      const slInput = document.getElementById('order-sl-price');
      if (slInput && setup.slPrice) slInput.value = setup.slPrice;

      const tpInput = document.getElementById('order-tp-price');
      if (tpInput && setup.tpPrice) tpInput.value = setup.tpPrice;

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

      const nameInput = document.getElementById('input-script-name');
      if (nameInput) {
        nameInput.value = `Venice AI Indicator (${new Date().toLocaleTimeString()})`;
      }

      // Trigger run
      const btnRun = document.getElementById('btn-run-script');
      if (btnRun) {
        setTimeout(() => btnRun.click(), 100);
      }

      if (this.app?.showToast) {
        this.app.showToast('AI სკრიპტი ჩაიტვირთა და გაეშვა Script Studio-ში', 'success');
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
    saveChatHistory(prompt, response, model) {
      try {
        const activePane = this.app?.state?.panes[this.app?.state?.activeSlotIndex];
        const symbol = (activePane?.options?.symbol || 'BTCUSDT').toUpperCase();
        const interval = activePane?.options?.interval || '1h';
        const candles = activePane?.candles || [];
        const price = candles.length > 0 ? candles[candles.length - 1].close : null;

        let history = safeGetJSON(STORAGE_KEY_CHAT_HISTORY, []);
        const entry = {
          id: `hist_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
          prompt,
          response,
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
        const priceStr = item.price ? `$${parseFloat(item.price).toFixed(2)}` : '';
        const promptSnippet = (item.prompt || '').trim().slice(0, 120);

        card.innerHTML = `
          <div class="ai-history-card-top">
            <div style="display: flex; align-items: center; gap: 6px;">
              <span class="ai-history-badge-sym">${this.escapeHtml(sym)}</span>
              <span class="ai-history-badge-tf">${this.escapeHtml(tf)}</span>
              ${priceStr ? `<span class="ai-history-badge-price">${priceStr}</span>` : ''}
              <span class="ai-history-model-tag">🤖 ${this.escapeHtml(item.model || 'AI')}</span>
            </div>
            <span class="ai-history-time" title="${exactTime}">⏱ ${relTime}</span>
          </div>
          <div class="ai-history-prompt-preview">${this.escapeHtml(promptSnippet)}${promptSnippet.length >= 120 ? '...' : ''}</div>
          <div class="ai-history-card-actions">
            <button type="button" class="btn btn-primary btn-xs btn-restore-hist" data-id="${item.id}">👁 ნახვა / აღდგენა</button>
            <button type="button" class="btn btn-ghost btn-xs btn-delete-hist" data-id="${item.id}" title="წაშლა">🗑</button>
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
          textEl.innerHTML = this.renderMarkdown(item.response);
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

      // Keyboard shortcut Alt+A to toggle AI Studio
      window.addEventListener('keydown', (e) => {
        if (e.altKey && (e.key === 'a' || e.key === 'A')) {
          e.preventDefault();
          this.openTab();
        }
      });

      // 2. Save API key button
      const btnSaveKey = document.getElementById('btn-save-venice-key');
      const inputKey = document.getElementById('venice-api-key-input');
      const selectMode = document.getElementById('venice-storage-mode');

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
          this.fetchModels(true);
        });

        inputKey.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            btnSaveKey.click();
          }
        });

        inputKey.addEventListener('change', () => {
          const key = inputKey.value.trim();
          if (key && !key.includes('••••')) {
            const mode = selectMode ? selectMode.value : 'local';
            this.saveApiKey(key, mode);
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

      // 5. Add custom prompt button
      const btnAddCustomPrompt = document.getElementById('btn-add-custom-prompt');
      if (btnAddCustomPrompt) {
        btnAddCustomPrompt.addEventListener('click', () => {
          const promptInput = document.getElementById('ai-prompt-input');
          const curText = promptInput ? promptInput.value.trim() : '';
          const title = prompt('შეიყვანეთ შაბლონის სახელი:', 'ჩემი სტრატეგია');
          if (!title || !title.trim()) return;
          const promptText = prompt('შეიყვანეთ პრომპტის ტექსტი:', curText || 'გააანალიზე ჩარტის მდგომარეობა...');
          if (!promptText || !promptText.trim()) return;
          this.saveCustomPrompt(title, promptText);
        });
      }

      this.renderPromptChips();
    },

    loadSavedSettings() {
      // Storage mode
      const mode = localStorage.getItem(STORAGE_KEY_MODE) || 'local';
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
      escaped = escaped.replace(/```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g, (m, lang, code) => {
        const id = `__CODE_BLOCK_${codeBlocks.length}__`;
        codeBlocks.push(`<pre class="code-block"><code class="lang-${lang}">${code}</code></pre>`);
        return id;
      });

      // Protect inline code
      const inlineCodes = [];
      escaped = escaped.replace(/`([^`]+)`/g, (m, code) => {
        const id = `__INLINE_CODE_${inlineCodes.length}__`;
        inlineCodes.push(`<code class="inline-code">${code}</code>`);
        return id;
      });

      // Headings
      escaped = escaped.replace(/^### (.*$)/gim, '<h3>$1</h3>');
      escaped = escaped.replace(/^## (.*$)/gim, '<h2>$1</h2>');
      escaped = escaped.replace(/^# (.*$)/gim, '<h1>$1</h1>');

      // Bold & Italic
      escaped = escaped.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
      escaped = escaped.replace(/\*(.*?)\*/g, '<em>$1</em>');

      // Lists
      escaped = escaped.replace(/^\s*• (.*$)/gim, '<li>$1</li>');
      escaped = escaped.replace(/^\s*- (.*$)/gim, '<li>$1</li>');
      escaped = escaped.replace(/((?:<li>.*?<\/li>\s*)+)/gi, '<ul>$1</ul>');

      // Line breaks
      escaped = escaped.replace(/\n\n/g, '<br><br>');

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
