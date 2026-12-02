# ⚡ OmniChart Studio (TradingView Pro Personal Analogue)

**სრულიად პერსონალური, 100%-ით კონტროლირებადი, ლოკალური TradingView Pro-ს ანალოგი.**
ყოველგვარი ფასიანი შეზღუდვების, რეგისტრაციის, რეკლამებისა და ღრუბლოვანი დამოკიდებულებების გარეშე.

- 💎 **სტილი & ტექნოლოგია**: სუფთა Vanilla HTML5 / CSS3 / ES6+ JavaScript + HTML5 Canvas.
- 🔒 **კონფიდენციალურობა**: 100% Private, Local, Zero Authentication (არ საჭიროებს არანაირ რეგისტრაციას ან API გასაღებებს).
- 💾 **საცავი**: ლოკალური SQLite მონაცემთა ბაზა (`data/tradingview_studio.db`) სამუშაო სივრცეების, ნახატების, კასტომ სკრიპტების, ტრეიდებისა და ალერტებისთვის.
- 🚀 **დამოკიდებულებები**: ნულოვანი გარე ბიბლიოთეკა (Python 3.12-ის სტანდარტული ბიბლიოთეკა).

---

## 🚀 სწრაფი გაშვება (1 კლიკით)

გახსენით ტერმინალი ამ საქაღალდეში და გაუშვით:

```bash
./start_server.sh
```

გახსენით ბრაუზერში: **`http://127.0.0.1:8788`**

*(თუ სასურველია, შეგიძლიათ პირდაპირ გაუშვათ: `python3 backend/server.py`)*

---

## 🏛 შესაძლებლობები და მახასიათებლები

### 1. ეკრანის გაყოფა და სინქრონიზაცია (Multi-Chart Workspace)
- **განლაგებები**: `1x1` (ერთიანი), `1x2` (ვერტიკალური გაყოფა), `2x1` (ჰორიზონტალური გაყოფა), `2x2` (ოთხმაგი ბადე).
- **სინქრონიზაცია (Sync Options)**:
  - **Crosshair Sync**: ერთი ჩარტის კურსორის გადაადგილება მომენტალურად ასახავს ზუსტად იმავე სანთელსა და დროს ყველა სხვა პანელზე.
  - **Symbol Sync**: ერთი კლიკით სიმბოლოს შეცვლა ყველა აქტიურ ჩარტზე.
  - **Timeframe Sync**: ტაიმფრეიმის სინქრონული გადართვა.

### 2. Canvas ჩარტ-ძრავა (High-Performance Engine)
- **სანთლის რეჟიმები**: Candlesticks, Hollow Candles, Heikin-Ashi, Renko, Three-Line Break, Line, Area.
- **VPVR (Volume Profile Visible Range)**: ხილული სანთლების მოცულობის პროფილი პირდაპირ ჩარტის მარჯვენა მხარეს, Point of Control (POC) ხაზით და Value Area-თი.
- **Orderbook Liquidity Walls**: რეალური დროის მსხვილი Bid (მწვანე) და Ask (წითელი) კედლების ვიზუალური ზოლები ფასის დონეებზე.
- **დინამიკური მასშტაბირება**:
  - მაუსის ბორბლით ზუმი (Pinch/Zoom).
  - ფასის ვერტიკალური შკალის მაუსით გაწელვა/შეკუმშვა.
  - დროის ქვედა შკალის გაწელვა/შეკუმშვა.
  - ორმაგი კლიკი (Double Click) — მასშტაბის ავტომატური გადატვირთვა (Auto-Scale Reset).
  - Magnet Mode (🧲) — კურსორის მიზიდვა სანთლის OHLC დონეებზე.

### 3. ინდიკატორები და Custom Script Studio (Pine-style JS)
- **ჩაშენებული ოვერლეი ინდიკატორები**:
  - EMA 20, 50, 200
  - Bollinger Bands (20, 2.0)
  - VWAP (Volume Weighted Average Price)
  - SuperTrend (10, 3.0)
  - Auto Pivot Points (მხარდაჭერა/წინააღმდეგობის ძირითადი დონეები)
- **ქვე-პანელის ოსცილატორები (Sub-panes)**:
  - RSI (14)
  - MACD (12, 26, 9)
  - Volume Bars + Moving Average
- **Pine-style JavaScript Script Studio**:
  ქვედა პანელში ჩაშენებულია კოდის რედაქტორი (იზოლირებული Web Worker sandbox-ში, მყარი ტაიმაუტით და გაყინული სანთლებით), სადაც შეგიძლიათ დაწეროთ საკუთარი ინდიკატორი და სიგნალები:

```javascript
// EMA-ების გადაკვეთა BUY/SELL სიგნალებით
const fast = ema(close, params.fastLen || 9);
const slow = ema(close, params.slowLen || 21);

plot(fast, { name: 'Fast EMA', color: '#00f5d4', width: 2 });
plot(slow, { name: 'Slow EMA', color: '#f7931a', width: 2 });

const buySignal = crossover(fast, slow);
const sellSignal = crossunder(fast, slow);

plotShape(buySignal, { location: 'belowbar', color: '#10b981', text: 'BUY', shape: 'triangleup' });
plotShape(sellSignal, { location: 'abovebar', color: '#ef4444', text: 'SELL', shape: 'triangledown' });
```

### 4. ვექტორული ხატვის ხელსაწყოები (Drawing Tools)
- **Trendline (╱)** — ტრენდის ხაზი.
- **Ray (↗)** — უსასრულო სხივი.
- **Horizontal Line (―)** — ჰორიზონტალური დონე ფასის ეტიკეტით.
- **Vertical Line (│)** — დროის ვერტიკალური ხაზი.
- **Fibonacci Retracement (≡)** — ფიბონაჩის დონეები (0, 0.236, 0.382, 0.5, 0.618, 0.786, 1.0) ფერადი ზონებით.
- **Rectangle Zone (▭)** — Supply & Demand ზონები.
- **Long & Short Position (🟢 / 🔴)** — ავტომატური Risk/Reward კალკულატორი, სამიზნე (% Target) და სტოპი (% Stop).
- **Ruler (📐)** — ფასისა და სანთლების რაოდენობის საზომი.
- **Brush (🖌) & Text (✍)** — თავისუფალი ხატვა და ტექსტური ჩანიშვნები.
- ყველა ნახატი ავტომატურად ინახება SQLite-ში და ჩნდება გვერდის გადატვირთვის შემდეგაც.

### 5. Bar Replay (სტრატეგიის სავარჯიშო)
- ჩართეთ **Replay** ღილაკი ზედა მენიუში.
- გადაახვიეთ ისტორია ნებისმიერ წერტილში.
- სანთელი-სანთელზე გადაადგილება (**⏩ Step**) ან ავტომატური დაკვრა (**▶ Play**).

### 6. Visual Paper Trading პირდაპირ ჩარტზე
- გახსენით Market ან Limit ორდერები (Long / Short).
- ჩარტზე ჩნდება **Entry**, **Take Profit (TP)** და **Stop Loss (SL)** ხაზები.
- რეალურ დროში ითვლება პოზიციის მცურავი PnL ($ და %).
- TP-ის ან SL-ის მიღწევისას სისტემა ავტომატურად ხურავს ტრეიდს და უკრავს აუდიო სიგნალს.

### 7. მრავალწყაროიანი მონაცემები & CSV იმპორტი
- **კრიპტო**: Binance Live WebSocket (წამის მეათედში სანთლების განახლება) + Bybit.
- **აქციები / ფორექსი**: Yahoo Finance საჯარო API (`SPY`, `QQQ`, `AAPL`, `NVDA`, `EURUSD=X`, `GC=F` ოქრო).
- **Custom CSV/JSON Import**: მარჯვენა მენიუდან ატვირთეთ ნებისმიერი საკუთარი ისტორიული დატასეტი.

### 8. Pro გაფართოებები (OmniChart Studio Pro Modules)
- **📦 Full Backup & Restore Manager**: მთლიანი სამუშაო გარემოს (სესიები, ნახატები, სკრიპტები, ტრეიდები, ალერტები) 1-კლიკიანი ექსპორტი და იმპორტი JSON ფორმატში.
- **🔔 Smart Alerts 2.0**: ტექნიკური ინდიკატორების (RSI Overbought/Oversold, EMA Cross, SuperTrend Flip) და კასტომ სკრიპტების `alertcondition()` ალერტები განმეორებითი გაფრთხილებით (Repeat + Cooldown) და Desktop Browser Notifications მხარდაჭერით.
- **📉 Crypto Derivatives Metrics**: Binance Futures-ის რეალური მონაცემების ქვედა პანელები:
  - **Perpetual Funding Rate**: 8-საათიანი ფანდინგის დინამიკა ნულოვანი ბაზისითა და მწვანე/წითელი ჰისტოგრამით.
  - **Open Interest (OI)**: ღია პოზიციებისა და ბაზრის ლევერიჯის მოცულობის მრუდი.
  - **Top Trader Long/Short Ratio**: მსხვილი ტრეიდერების სენტიმენტი (1.0 პარიტეტით).
- **🧪 Strategy Tester Pro**:
  - **Sharpe & Sortino Ratios**: რისკზე მორგებული შემოსავლიანობის მეტრიკები.
  - **⚙ Parameter Optimizer**: პარამეტრების ავტომატური Grid Search ოპტიმიზაცია მაქსიმალური წმინდა მოგების მისაღწევად.
  - **📍 Trade Executions on Chart**: სტრატეგიის ყველა გარიგების (BUY/SELL) ვიზუალური ისრები და შემაერთებელი წერტილები პირდაპირ სანთლებზე.
  - **📥 CSV Export**: ტრეიდების სრული ჟურნალის ექსპორტი.
- **📊 Multi-Symbol Market Screener**: 30-ზე მეტი აქტივის ერთდროული ტექნიკური სკანირება RSI-ის, EMA 9/21-ის, MACD-ისა და SuperTrend-ის მიხედვით კომპოზიტური ქულით (-8-დან +8-მდე) და 1-კლიკიანი გადართვით. 🎩 **Buffett Value ფილტრები (აქციები)**: Margin of Safety (Strong Buy), Undervalued, Fair Value, Overvalued/Trim, Value Trap Risk, Discount ≥ 25% და Wide Moat (≥ 70) + Piotroski F-Score (≥ 7) — ფასდაკლება სამართლიან ღირებულებაზე (`Intrinsic Value`) პირდაპირ სკრინერის ცხრილში.
- **⚖ Compare Charts & Ratio Pairs**:
  - **სინთეტიკური წყვილები**: `ETHUSDT:BTCUSDT` ან `ETH/BTC` თანაფარდობის სანთლების ავტომატური გამოთვლა.
  - **შედარებითი გრაფიკი**: მეორე აქტივის (მაგ. `SPY`, `ETH`) %-ული შედარებითი მრუდის დადება მთავარ ჩარტზე.
- **🧱 Renko & Three-Line Break ჩარტები**: ხმაურისგან თავისუფალი ფასის აგურები (ATR-ზე დაფუძნებული Renko და 3-ხაზიანი შემობრუნების Break ჩარტები).
- **📐 გაუმჯობესებული ნახაზები & Undo/Redo**:
  - **Parallel Channel (⫽)**, **Trend-Based Fib Extension (⇲)**, **Anchored VWAP (⚓)**.
  - **↶ Undo / ↷ Redo**: ნახატების გაუქმება და დაბრუნება კლავიატურით (`Ctrl+Z`, `Cmd+Z`, `Ctrl+Y`) და ტულბარიდან.
- **📓 Trading Journal & Heatmap**:
  - დახურული პოზიციების ანალიტიკური ტეგირება (`Breakout`, `Pullback`, `MeanReversion`, `Scalp`).
  - Win Rate და PnL ანალიტიკა ტეგების მიხედვით.
  - 28-დღიანი PnL კალენდარული Heatmap ბადე (მწვანე/წითელი დღეებით).
- **🌐 დროის სარტყელი, ⌘K Palette & ცხელი კლავიშები**:
  - Timezone Selector: UTC, New York (-5), London (0), Frankfurt (+1), Tbilisi (+4), Tokyo (+9).
  - 72 ჩაშენებული კატალოგის ინდიკატორი (+ Custom Pine/JS სკრიპტები) და 147 default watchlist სიმბოლო (+ Polymarket / Kalshi Prediction Markets).
  - Quick Command Palette (`Ctrl+K` ან `Cmd+K`): მომენტალური გადართვა სიმბოლოებზე, ტაიმფრეიმებზე, ინდიკატორებსა და ხელსაწყოებზე.
  - UI & Drawing Shortcuts: `Alt+B` (მარჯვენა საიდბარის ჩაკეცვა/გახსნა), `Alt+F` (მთავარი გრაფიკის მაქსიმიზაცია), `Alt+S` (სიმბოლოს ძიება), `Alt+A` (Venice AI Studio), ხოლო ხატვის ხელსაწყოები გადატანილია `Alt+T/H/V/G/R/L/K/U/M`-ზე, რათა ჩარტზე თავისუფალი ტექსტის აკრეფა (`Type-on-Chart`) შეუფერხებლად მუშაობდეს.

---

## 🌐 მუშაობის ორი რეჟიმი (Dual Engine Architecture)

OmniChart Studio შექმნილია უნიკალური ორმაგი არქიტექტურით, რაც საშუალებას გაძლევთ ერთი და იგივე აპლიკაცია გამოიყენოთ როგორც სრულად ლოკალურად, ასევე ღრუბლოვან ჰოსტინგზე (მაგ. Vercel):

### (a) ლოკალური სრული რეჟიმი (Local Full-Stack Mode)
- **გაშვება**: `./start_server.sh` ან `python3 backend/server.py` (`http://127.0.0.1:8788`).
- **მონაცემთა ბაზა**: ლოკალური SQLite (`data/tradingview_studio.db`), WAL რეჟიმით.
- **შესაძლებლობები**: ყველა ფუნქცია 100%-ით ლოკალურია — ნახატების, სამუშაო სივრცეების (Workspaces), კასტომ Pine/JS სკრიპტების, სიმულაციური ტრეიდებისა და ფასის ალერტების სრული შენახვა.
- **მონაცემები**: კრიპტოვალუტა (Binance REST & WebSocket + Bybit fallback), აქციები/ფორექსი/საქონელი (ლოკალური Python აგრეგატორი Yahoo Finance-დან) და საკუთარი CSV/JSON ფაილების ბაზაში იმპორტი.

### (b) ღრუბლოვითი (Vercel) რეჟიმი (Cloud Static Mode)
- **ჰოსტინგი**: მუშაობს Vercel-ზე ან ნებისმიერ სტატიკურ ჰოსტინგზე ნულოვანი კონფიგურაციით (`vercel.json`).
- **ავტომატური დეტექცია**: ჩატვირთვისას ფრონტენდი ამოწმებს `GET /api/status`-ს (~1500ms ტაიმაუტით). თუ ლოკალური ბექენდი მიუწვდომელია, სისტემა ავტომატურად გადადის ღრუბლოვან სტატიკურ რეჟიმში (`☁️ ღრუბლოვითი რეჟიმი (მონაცემები ლოკალურად ინახება)`).
- **მონაცემთა საცავი**: ცენტრალური API ადაპტერი ყველა ჩანაწერს (`ocs.workspaces`, `ocs.drawings.<symbol>`, `ocs.scripts`, `ocs.trades`, `ocs.alerts`, `ocs.watchlist`, `ocs.dataset.<symbol>`) ინახავს ბრაუზერის `localStorage`-ში ზუსტად იგივე JSON სტრუქტურით.
- **მონაცემთა მიღება**:
  - **კრიპტო**: პირდაპირ ბრაუზერიდან Binance-ის ღია CORS REST API-ით (`api.binance.com/api/v3/klines`, `depth`, `ticker/24hr`) და Binance WebSocket-ით.
  - **აქციები / ფორექსი**: Vercel Python Serverless ფუნქციის (`api/yahoo.py`) მეშვეობით, ყოველგვარი გარე ბიბლიოთეკების გარეშე.
  - **Web Push შეტყობინებები Vercel-ზე**: `api/push-send.py` იყენებს `requirements.txt`-ში არსებულ `pywebpush`-ს და მუშაობს **fail-closed (`403`)** რეჟიმში — ჩასართავად Vercel Environment Variables-ში აუცილებელია `PUSH_ALLOWED_GITHUB_USERS` და `VAPID_PRIVATE_KEY` (`VAPID_CONTACT` სურვილისამებრ).

---

## 📁 ფაილების სტრუქტურა

```
Tradingview Copy/
├── omnichart             # 🤖 CLI ხელსაწყო (ავტონომიური აგენტებისთვის & ტერმინალისთვის)
├── api/
│   ├── _common.py        # საერთო Vercel WSGI დამხმარე ფუნქციები, CORS და SSRF ფილტრები
│   ├── calendar.py       # Vercel Serverless ეკონომიკური კალენდარი (ForexFactory / stdlib)
│   ├── onchain.py        # BTC LTH On-Chain ინფლაციისა და MVRV/Supply მეტრიკები
│   ├── predictions.py    # Polymarket & Kalshi Prediction Markets პროქსი (0–100% შკალა)
│   ├── push-send.py      # Vercel Web Push შეტყობინებების გაგზავნა (ავტორიზებული + host allowlist)
│   ├── push-vapid.py     # Vercel Web Push VAPID გასაღების ენდპოინტი
│   ├── status.py         # Vercel ჯანმრთელობისა და გარემოს სტატუსის შემოწმება
│   ├── sync.py           # Vercel Cloud Sync ენდპოინტი (პერსონალური Gist ბექაპი)
│   └── yahoo.py          # Vercel Serverless პროქსი აქციებისა, ფორექსისა და ფუნდამენტალებისთვის
├── backend/
│   ├── cli.py                   # CLI Runner & ავტონომიური აგენტის ბრძანებების ხიდი
│   ├── database.py              # SQLite მოდული (Workspaces, Drawings, Scripts, Trades, Alerts)
│   ├── market_data.py           # Multi-asset მონაცემთა აგრეგატორი (Crypto, Stocks, Forex, Orderbook)
│   ├── mm_playbook_validator.py # MM Playbook #11 ისტორიული სტატისტიკური ვალიდატორი
│   └── server.py                # Multi-threaded HTTP & REST API სერვერი (:8788)
├── web/
│   ├── index.html               # სრული სამუშაო გარემო Native Dialog მოდალებით & დოკ-პანელებით
│   ├── styles.css               # Dark & Light თემების სრული სტილები და კომპონენტები
│   ├── app.js                   # Workspace კოორდინატორი, ცენტრალური API ადაპტერი & WebSocket ნაკადები
│   ├── chart_engine.js          # Canvas ჩარტ-ძრავა (VPVR, Walls, HUD Stacker, Drawings, Subpanes)
│   ├── indicators_engine.js     # O(N) კაუზალური ინდიკატორები და Worker-სენდბოქსიანი Script Studio
│   ├── indicator_guides.js      # 72 ინდიკატორის ინტერაქტიული გზამკვლევები და დიაგრამები
│   ├── strategy_tester.js       # Strategy Tester (72 ინდიკატორი, 150 სიგნალის რეჟიმი, ოპტიმიზაცია)
│   ├── pro_features.js          # Backup, Smart Alerts 2.0, Screener, Predictions, Journal, Palette
│   ├── venice_ai.js             # Venice.ai ინტეგრაცია (AI Studio, Reasoning, Vision, Auto-draw)
│   ├── data/
│   │   └── stock_fundamentals_snapshot.json # ოფლაინ ფუნდამენტური მონაცემების სნეპშოტი (Buffett Suite)
│   ├── sw.js                    # PWA Service Worker (Offline, Bounded API Cache & ინვალიდაცია)
│   ├── manifest.json            # PWA Web App Manifest
│   └── icons/                   # აპლიკაციის SVG, maskable & Apple Touch PNG იკონები
├── tests/
│   ├── test_studio.py               # ბექენდისა და API-ის ძირითადი ტესტები
│   ├── test_new_features.py         # მონაცემთა ბაზისა და სერვერის ახალი ფუნქციების ტესტები
│   ├── test_venice_and_cli.py       # CLI-ისა და Venice.ai ბრიჯის ტესტები
│   ├── test_buffett_suite.py        # ბაფეტის ფუნდამენტური ბექენდ-სუიტის ტესტები
│   ├── test_btc_lth_inflation.py    # BTC LTH ონჩეინ-ინფლაციის ტესტები
│   ├── test_mm_playbook_validator.py # MM Playbook #11 DST და ვალიდატორის ტესტები
│   ├── test_indicators_engine.js    # ინდიკატორების მათემატიკური ტესტები
│   ├── test_buffett_indicators.js   # ბაფეტის კაუზალობისა და ინდიკატორების ტესტები
│   ├── test_strategy_tester.js      # Strategy Tester (150 რეჟიმი, ლიკვიდაცია, Sharpe N/A)
│   ├── test_workspaces_sessions.js  # სესიებისა და 72 ინდიკატორის პარიტეტის ტესტები
│   ├── test_auto_theme.js           # ავტო-თემის დეტექციის ტესტები
│   └── test_orderbook_alerts.js     # ორდერბუკისა და ალერტების ვალიდაცია (+ test_orderbook_alerts.py)
├── data/
│   └── tradingview_studio.db # ლოკალური მონაცემთა ბაზა (WAL რეჟიმი)
├── start_server.sh       # 1-კლიკიანი გამშვები სკრიპტი
├── vercel.json           # Vercel უწყვეტი განთავსების (Zero-Build) კონფიგურაცია
└── README.md             # სახელმძღვანელო
```
