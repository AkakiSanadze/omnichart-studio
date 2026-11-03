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
cd "/home/akaki/Desktop/Tradingview Copy"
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
- **სანთლის რეჟიმები**: Candlesticks, Hollow Candles, Heikin-Ashi, Line, Area.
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
  ქვედა პანელში ჩაშენებულია კოდის რედაქტორი, სადაც შეგიძლიათ დაწეროთ საკუთარი ინდიკატორი და სიგნალები:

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

---

## 📁 ფაილების სტრუქტურა

```
Tradingview Copy/
├── api/
│   └── yahoo.py          # Vercel Serverless პროქსი აქციებისა და ფორექსისთვის (Python stdlib)
├── backend/
│   ├── database.py       # SQLite მოდული (Workspaces, Drawings, Scripts, Trades, Alerts)
│   ├── market_data.py    # Multi-asset მონაცემთა აგრეგატორი (Crypto, Stocks, Forex, CSV)
│   └── server.py         # Multi-threaded HTTP & REST API სერვერი (:8788)
├── web/
│   ├── index.html        # სრული სამუშაო გარემო Native Dialog მოდალებით
│   ├── styles.css        # მუქი ტერმინალის (#0b0e14/#151922) სტილები
│   ├── indicators_engine.js # მათემატიკური ინდიკატორები და Custom Script DSL
│   ├── chart_engine.js   # Canvas ჩარტ-ძრავა (VPVR, Walls, Drawings, Subpanes)
│   └── app.js            # Workspace კოორდინატორი, ცენტრალური API ადაპტერი & WebSocket ნაკადები
├── tests/
│   └── test_studio.py    # ავტომატიზებული იუნიტ ტესტები
├── data/
│   └── tradingview_studio.db # ლოკალური მონაცემთა ბაზა
├── start_server.sh       # 1-კლიკიანი გამშვები სკრიპტი
├── vercel.json           # Vercel უწყვეტი განთავსების (Zero-Build) კონფიგურაცია
└── README.md             # სახელმძღვანელო
```
