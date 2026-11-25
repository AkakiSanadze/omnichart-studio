/**
 * OmniChart Studio - Interactive Indicator Encyclopedia & "How It Works" Guides
 * Covers all 72 catalog indicators (+ custom scripts) with Georgian explanations,
 * visual chart anatomy, Buy/Sell rules, parameter explanations, and SVG diagrams.
 */
(function (root) {
  'use strict';

  const CATEGORY_LABELS = {
    fundamental: '🏛️ აქციები / Buffett',
    custom: '⭐ Custom / Pro',
    overlay: '📈 გრაფიკის ფენა',
    oscillator: '📊 ოსცილატორი / პანელი',
    mtf: '⏱️ Multi-Timeframe'
  };

  function g(id, type, title, category, badge, data) {
    return Object.assign({
      id,
      type,
      title,
      category,
      badge: badge || CATEGORY_LABELS[category] || category,
      bestTimeframes: '1h / 4h / 1D',
      bestCombo: 'RSI + Volume / SuperTrend',
      style: 'Swing / Trend',
      visualAnatomy: [],
      paramsGuide: []
    }, data);
  }

  const GUIDES = [
    // ==================== 1. WARREN BUFFETT & FUNDAMENTAL SUITE (4) ====================
    g('ind-buffett-value', 'BUFFETT_VALUE', '🎩 Buffett & Graham "Intelligent Investor"', 'fundamental', 'Buffett Value', {
      summary: 'ზომავს აქციის რეალურ (Intrinsic) ღირებულებას და ხატავს Margin of Safety (იაფი) / Overvalued (ძვირი) ზონებს.',
      concept: 'უორენ ბაფეტის და ბენჯამინ გრემის ფილოსოფია: ფასი არის ის, რასაც იხდი, ხოლო ღირებულება — ის, რასაც იღებ. ინდიკატორი ითვლის კომპანიის ფუნდამენტურ სამართლიან ფასს (Graham Number, DCF Growth, Historical P/E, ან Adaptive კომპოზიტს) და სვამს უშუალოდ სანთლების გრაფიკზე. თუ კომპანია წამგებიანია ან დაბალი ხარისხისაა (Moat < 40), „Value Trap Guard“ ბლოკავს ყალბ ყიდვის სიგნალებს.',
      visualAnatomy: [
        { color: '#f59e0b', label: 'ოქროსფერი წყვეტილი ხაზი (Fair Value)', meaning: 'გამოთვლილი შინაგანი სამართლიანი ფასი (100% Fair Value).' },
        { color: '#10b981', label: 'მწვანე ხაზი და ზონა (Margin of Safety)', meaning: 'ფასდაკლების ზონა (მაგ. Fair Value - 25%) — ბაფეტის დაგროვების არეალი.' },
        { color: '#ef4444', label: 'წითელი ხაზი და ზონა (Overvalued)', meaning: 'გადაფასების ზონა (მაგ. Fair Value + 35%) — მოგების ნაწილობრივი დაფიქსირების არეალი.' },
        { color: '#38bdf8', label: 'Scorecard HUD (მარჯვენა/ზედა დაფა)', meaning: 'აჩვენებს ვერდიქტს, Discount %-ს, P/E, P/B, ROE, FCF Yield, Piotroski F-Score და Moat-ს.' }
      ],
      bullish: '🟢 ფასი ჩადის მწვანე Margin of Safety ზონაში (ან ქვემოთ), Moat ≥ 40 და EPS/FCF დადებითია (არ არის Value Trap) — თუ Tech Confirm ჩართულია, ელოდება RSI hook-ს ან EMA21-ის დაბრუნებას.',
      bearish: '🔴 ფასი ადის წითელ Overvalued ზონაში (+35% სამართლიან ფასზე ზემოთ) და RSI/EMA აჩვენებს იმპულსის შესუსტებას (TRIM სიგნალი).',
      warning: '⚠️ მუშაობს მხოლოდ აქციებზე (მაგ. AAPL, NVDA, TSLA, BGEO.L). კრიპტოზე ინდიკატორი აჩვენებს „Stock Only“ სტატუსს. ასევე გამორთული Quality Guard ზრდის „Value Trap“-ის ყიდვის რისკს.',
      formula: 'Graham = √(22.5 × EPS × BVPS) | DCF = 10-წლიანი FCF-ის დისკონტირებული ნაკადი | Adaptive = ხარისხზე აწონილი საშუალო.',
      paramsGuide: [
        { name: 'Valuation Model', desc: 'adaptive (საშუალო კომპოზიტი), graham (კლასიკური), dcf_growth (ზრდადი კომპანიებისთვის), hist_pe (ისტორიული P/E).' },
        { name: 'Margin of Safety (%)', desc: 'რამდენი %-ით იაფი უნდა იყოს აქცია სამართლიან ფასზე ყიდვის ზონისთვის (ნაგულისხმევი 25%).' },
        { name: 'Anti-Value-Trap Quality Guard', desc: 'ბლოკავს BUY სიგნალს, თუ კომპანიის Moat < 40 ან EPS/FCF უარყოფითია.' },
        { name: 'Tech Confirm (RSI/EMA21)', desc: 'ელოდება ტექნიკურ შებრუნებას MOS ზონაში, რომ ვარდნადი დანა არ იყიდო.' }
      ],
      bestTimeframes: '1D / 1W / 1M',
      bestCombo: 'STOCK_VALUATION + BUFFETT_MOAT + RSI',
      style: 'Value Investing & Swing',
      diagramKind: 'buffett_value'
    }),

    g('ind-stock-valuation', 'STOCK_VALUATION', '📊 Stock Valuation Multiples (P/E, P/B, P/FCF)', 'fundamental', 'Buffett Multiples', {
      summary: 'აჩვენებს აქციის ისტორიულ შეფასების მულტიპლიკატორებს (P/E, P/B, P/FCF, Graham Product) და საშუალო ±1σ/2σ ზოლებს.',
      concept: 'აქციის ფასი თავისთავად არაფერს გვეუბნება — მნიშვნელოვანია რამდენს იხდი თითო დოლარ მოგებაზე (P/E), კაპიტალზე (P/B) ან თავისუფალ ფულად ნაკადზე (P/FCF). ინდიკატორი სტანდარტულ გადახრებზე (±1σ / ±2σ) დაყრდნობით აჩვენებს, ისტორიულად იაფია თუ ძვირია კომპანია.',
      visualAnatomy: [
        { color: '#38bdf8', label: 'ცისფერი მთავარი ხაზი', meaning: 'არჩეული მულტიპლიკატორი (P/E, P/B, P/FCF ან Graham = P/E × P/B).' },
        { color: '#94a3b8', label: 'ნაცრისფერი საშუალო და ±1σ/2σ ზონა', meaning: 'კომპანიის ისტორიული ნორმა და სტატისტიკური გადახრის დიაპაზონი.' },
        { color: '#a855f7', label: 'იასამნისფერი ხაზი (Secondary P/B)', meaning: 'საბალანსო ღირებულებასთან შეფარდება (განსაკუთრებით მნიშვნელოვანია ბანკებისთვის, მაგ. BGEO.L).' }
      ],
      bullish: '🟢 მულტიპლიკატორი ჩადის ისტორიულ -1σ ზოლში (CHEAP VAL) ან Graham Product (P/E × P/B) ჩამოდის 22.5-ზე ქვემოთ.',
      bearish: '🔴 მულტიპლიკატორი ადის +1.5σ / +2σ ზოლში (RICH VAL) — ბაზარი ზედმეტად ოპტიმისტურ მოლოდინებს აფასებს.',
      warning: '⚠️ ციკლურ კომპანიებს პიკურ მოგებაზე P/E დაბალი აქვთ (ფრთხილად!), ხოლო ზრდად ტექ-აქციებზე P/FCF ხშირად P/E-ზე უკეთესი საზომია.',
      formula: 'P/E = Price / EPS(TTM) | P/B = Price / BVPS | Graham Product = P/E × P/B (≤ 22.5 კლასიკური ზღვარი).',
      paramsGuide: [
        { name: 'Primary Metric', desc: 'PE (მოგება), PB (საბალანსო ღირებულება), PFCF (თავისუფალი ქეში) ან GRAHAM_PRODUCT.' },
        { name: 'Band Lookback', desc: 'რამდენ სანთელზე გამოითვალოს ისტორიული საშუალო და σ ზოლები.' },
        { name: 'Secondary P/B / σ Bands', desc: 'დამატებითი P/B ხაზის და სტატისტიკური ზოლების ჩვენება.' }
      ],
      bestTimeframes: '1D / 1W / 1M',
      bestCombo: 'BUFFETT_VALUE + BUFFETT_MOAT',
      style: 'Fundamental Valuation',
      diagramKind: 'valuation_multiples'
    }),

    g('ind-buffett-moat', 'BUFFETT_MOAT', '🏰 Buffett Financial Moat & Quality Score', 'fundamental', 'Quality & F-Score', {
      summary: 'აფასებს ბიზნესის კონკურენტულ უპირატესობას (0–100 Moat Score), Piotroski F-Score (0–9), ROE-ს და ვალის სიმყარეს.',
      concept: 'უორენ ბაფეტი ეძებს „ეკონომიკური თხრილის“ (Economic Moat) მქონე ბიზნესებს — მაღალი უკუგება კაპიტალზე (ROE), ძლიერი FCF გენერაცია, დაბალი ვალი და სტაბილური მარჟები. ქვე-პანელი აერთიანებს 0–100 Moat ქულას და ჯოზეფ პიოტროსკის 9-პუნქტიან F-Score-ს.',
      visualAnatomy: [
        { color: '#10b981', label: 'მწვანე ხაზი (Buffett Moat 0-100)', meaning: '70+ = Wide Moat (უძლიერესი ბიზნესი), 40-69 = Solid, <40 = სუსტი.' },
        { color: '#38bdf8', label: 'ცისფერი ხაზი (ROE %)', meaning: 'საკუთარ კაპიტალზე უკუგება (ბაფეტის მინიმალური სტანდარტია ≥ 15%).' },
        { color: '#f59e0b', label: 'ოქროსფერი ხაზი (FCF Yield %)', meaning: 'თავისუფალი ფულადი ნაკადის შემოსავლიანობა მიმდინარე ფასთან.' }
      ],
      bullish: '🟢 Moat Score კვეთს 70+ ზღვარს (WIDE MOAT), Piotroski F-Score ≥ 7/9 და ROE ≥ 15% — უსაფრთხო ფუნდამენტური ბაზა გრძელვადიანი ყიდვისთვის.',
      bearish: '🔴 Moat Score ეცემა 40-ზე ქვემოთ (MOAT WEAK) ან იზრდება D/E და ეცემა მარჟა/ROE — ბიზნესის ფუნდამენტური გაუარესება.',
      warning: '⚠️ ძალიან მაღალი ROE მაღალ ვალთან (D/E > 2.5) შეიძლება იყოს ფინანსური ბერკეტის შედეგი და არა რეალური უპირატესობა (გამონაკლისია ბანკები).',
      formula: 'Moat(0-100) = კომპოზიტი [ROE, ROIC/ROA, მარჟები, FCF, D/E, Piotroski F-Score (0-9)].',
      paramsGuide: [
        { name: 'Strong Moat Threshold', desc: 'Wide Moat ზღვარი (ნაგულისხმევი 70).' },
        { name: 'Weak Moat Threshold', desc: 'სუსტი ბიზნესის გაფრთხილების ზღვარი (ნაგულისხმევი 40).' },
        { name: 'Show ROE / FCF Yield', desc: 'დამატებითი მომგებიანობის ხაზების ჩართვა/გამორთვა.' }
      ],
      bestTimeframes: '1D / 1W / 1M',
      bestCombo: 'BUFFETT_VALUE + STOCK_VALUATION',
      style: 'Quality Compounders',
      diagramKind: 'moat_score'
    }),

    g('ind-macro-buffett', 'MACRO_BUFFETT', '🌍 Macro Buffett Indicator (Market Cap / GDP)', 'fundamental', 'Macro Thermometer', {
      summary: 'აშშ-ის საფონდო ბაზრის ჯამური კაპიტალიზაციის შეფარდება ნომინალურ მშპ-სთან (Wilshire 5000 / US GDP %).',
      concept: 'ბაფეტის მიერ „ნებისმიერ მომენტში შეფასების საუკეთესო ერთეულად“ წოდებული მაკრო თერმომეტრი. გვიჩვენებს მთლიანად აშშ-ის საფონდო ბაზარი გადახურებულია თუ გადაყიდულია რეალურ ეკონომიკასთან შედარებით.',
      visualAnatomy: [
        { color: '#f59e0b', label: 'ოქროსფერი ხაზი (MktCap/GDP % ან Detrended)', meaning: 'ბაზრის ჯამური შეფასების პროცენტი ეკონომიკასთან (ან გადახრა ტრენდიდან).' },
        { color: '#38bdf8', label: 'ცისფერი ხაზი (Secular Trend)', meaning: 'გრძელვადიანი სტრუქტურული ტრენდი (ტექ-მარჟების და გლობალური შემოსავლების ზრდის გამო).' },
        { color: '#10b981 / #ef4444', label: 'ქვედა და ზედა ჰორიზონტალები', meaning: '<85% Undervalued (იაფი ბაზარი), 115% Fair, >145%–155% Strongly Overvalued.' }
      ],
      bullish: '🟢 მაჩვენებელი ჩამოდის 85%-ზე ქვემოთ (ან Detrended ≤ -15%) — გენერაციული მაკრო ყიდვის შესაძლებლობა ინდექსებზე (SPY, QQQ).',
      bearish: '🔴 მაჩვენებელი ადის >155%–190%-ზე (ან Detrended ≥ +15%) — მაკრო ბუშტის რისკი, სასურველია ქეშის რეზერვი და მაღალი Margin of Safety.',
      warning: '⚠️ მაკრო ინდიკატორი არ არის მოკლევადიანი „Timing“ ინსტრუმენტი — ძვირ ბაზარში ინდექსებმა შეიძლება თვეების განმავლობაში გააგრძელონ ზრდა.',
      formula: 'Buffett Ratio (%) = (Wilshire 5000 Total Market Cap / US Nominal GDP) × 100.',
      paramsGuide: [
        { name: 'Display Mode', desc: 'raw (აბსოლუტური %) ან detrended (სეკულარული ტრენდიდან %-ული გადახრა).' },
        { name: 'Undervalued / Overvalued Level', desc: 'მწვანე და წითელი ზღვრული ხაზების მორგება.' }
      ],
      bestTimeframes: '1W / 1M',
      bestCombo: 'SPY / QQQ + BUFFETT_VALUE + GLOBAL_M2',
      style: 'Macro Asset Allocation',
      diagramKind: 'macro_buffett'
    }),

    // ==================== 2. PRO & INSTITUTIONAL OVERLAYS ====================
    g('ind-apex-cycle', 'APEX_CYCLE', '⚡ BTC Apex Cycle Strategy (Adaptive)', 'custom', 'Strategy Engine', {
      summary: 'ადაპტური ტრენდ-სტრატეგია სწრაფი/ნელი EMA-ებით (1D+ რეჟიმში) ან HMA(34)-ით (<1D რეჟიმში), ATR-ზე დაფუძნებული Euphoria Trail გაფართოებით და Live Win-Rate HUD-ით.',
      concept: 'ინტრადეი (<1D) ტაიმფრეიმებზე იყენებს სწრაფ HMA(34) ტრენდის იმპულსს, ხოლო მაღალ ტაიმფრეიმებზე (1D+) — Fast/Slow EMA(16/50) კვეთას. დინამიური ATR Trailing Stop ეიფორიის ზონაში (მაღალი RSI) აფართოებს სტოპ-ბუფერს (4.5x → 5.5x ATR), რათა ძლიერი პარაბოლური რალის ხმაურმა ადრე არ ამოგვაგდოს.',
      visualAnatomy: [
        { color: '#10b981', label: 'მწვანე ისრები და სტატუს-ხაზი', meaning: 'LONG შესვლა და დინამიური ATR Trailing Stop-ის დაცვის ხაზი.' },
        { color: '#ef4444', label: 'წითელი ისრები / TP ნიშნულები', meaning: 'SHORT/EXIT სიგნალი ან ეიფორიული მოგების დაფიქსირება.' },
        { color: '#f59e0b', label: 'Performance HUD', meaning: 'ჩარტზე აჩვენებს Win Rate-ს, Net Profit-ს და Profit Factor-ს რეალურ დროში.' }
      ],
      bullish: '🟢 ინტრადეი HMA(34) ფერის შეცვლა ზემოთ (<1D) ან სწრაფი EMA(16) კვეთს EMA(50)-ს ზემოთ (1D+) LONG სიგნალით.',
      bearish: '🔴 ფასი ტეხს ATR Trailing Stop-ს ან ჩნდება Short Cross / ეიფორიული TP გამოსვლა.',
      warning: '⚠️ ვიწრო გვერდითა რეინჯში (Chop) ყოველთვის გადაამოწმეთ ADX ≥ 20-ით ან SuperTrend-ით.',
      formula: '<1D: HMA(34) Impulse | 1D+: EMA(16/50) Cross + ATR Trail (4.5x → 5.5x Euphoria RSI Guard).',
      paramsGuide: [
        { name: 'Fast / Slow EMA', desc: 'შესვლის სიჩქარე 1D+ რეჟიმში (16 / 50 ნაგულისხმევი).' },
        { name: 'Long / Short / Euphoria ATR Mult', desc: 'Trailing Stop-ის ATR მამრავლი და ეიფორიის ზონის გაფართოება (4.5x → 5.5x).' },
        { name: 'Euphoria RSI', desc: 'RSI ზღვარი, რომლის ზემოთ სტოპი ადაპტურად ფართოვდება (4.5x → 5.5x ATR) პარაბოლური სვიპების ასაცილებლად.' }
      ],
      bestTimeframes: '4h / 1D / 1W',
      bestCombo: 'LIQUIDITY_MAP + SENTIMENT_EXTREME',
      style: 'Macro Trend Following',
      diagramKind: 'supertrend'
    }),

    g('ind-btc-macd-trail', 'BTC_MACD_TRAIL', '🏆 BTC MACD Cross + 20% Trail Stop', 'custom', 'BTC Champion', {
      summary: 'ინსტიტუციური BTC სვინგ სტრატეგია: MACD 10/26/9 Golden Cross და 20%-იანი Trailing Stop დიდი ტალღებისთვის.',
      concept: 'მიზანია ბიტკოინის საშუალო-გრძელვადიან ბულ მარკეტში დარჩენა მოკლევადიანი კორექციების მიუხედავად და მკაფიო გამოსვლა -20%-იან სტრუქტურულ ვარდნაზე.',
      visualAnatomy: [
        { color: '#10b981', label: 'მწვანე BUY მარკერი', meaning: 'MACD-მ გადაკვეთა Signal ზემოთ (იმპულსის დაბადება).' },
        { color: '#f59e0b', label: 'Trailing Stop ხაზი', meaning: 'პიკიდან 20%-ით დაბლა მოძრავი დამცავი ზღვარი.' }
      ],
      bullish: '🟢 MACD (10,26) კვეთს Signal (9)-ს ზემოთ.',
      bearish: '🔴 ფასი ეცემა პიკიდან Trail Stop %-ზე მეტად ან MACD კვეთს ქვემოთ.',
      warning: '⚠️ გათვლილია მაღალ ტაიმფრეიმებზე (1D / 1W) Spot პოზიციებისთვის; 5m/15m-ზე 20% სტოპი არაეფექტურია.',
      formula: 'Entry: Crossover(MACD(10,26), Signal(9)) | Exit: Close < HighestHigh × (1 - Trail%/100).',
      paramsGuide: [
        { name: 'MACD Fast/Slow/Signal', desc: 'MACD პერიოდები (10 / 26 / 9).' },
        { name: 'Trail Stop %', desc: 'მაქსიმალური უკუსვლა პიკიდან გამოსვლამდე (ნაგულისხმევი 20%).' }
      ],
      bestTimeframes: '1D / 3D / 1W',
      bestCombo: 'BTC_LTH_INFLATION + HALVING_PROFIT',
      style: 'Long-Term Crypto Trend',
      diagramKind: 'supertrend'
    }),

    g('ind-btc-obv-trend', 'BTC_OBV_TREND', '🏆 BTC OBV EMA(18) Trend Filter', 'custom', 'BTC Champion', {
      summary: 'მოცულობაზე დაფუძნებული ტრენდის ფილტრი — ყიდულობს როცა On-Balance Volume აჭარბებს თავის EMA(18)-ს.',
      concept: 'ფასზე წინ ხშირად მოცულობა (Smart Money Accumulation) მიდის. OBV EMA(18) გიჩვენებთ რეალური ფულის შემოდინებას ფასის გარღვევამდე ან ადასტურებს ტრენდს.',
      visualAnatomy: [
        { color: '#10b981', label: 'მწვანე ფონი (Bullish Regime)', meaning: 'OBV > EMA(18) — მყიდველთა წნევა დომინირებს.' },
        { color: '#ef4444', label: 'წითელი ფონი / გამოსვლა', meaning: 'OBV < EMA(18) — მოცულობის გადინება.' }
      ],
      bullish: '🟢 OBV ხაზი კვეთს თავის EMA(18)-ს ზემოთ.',
      bearish: '🔴 OBV ხაზი ტეხს EMA(18)-ს ქვემოთ.',
      warning: '⚠️ მოერიდეთ დაბალი ლიკვიდურობის წუთიან გრაფიკებზე, სადაც ერთი დიდი სანთელი ამახინჯებს OBV-ს.',
      formula: 'OBV = კუმულატიური მოცულობა (±) | Regime = OBV > EMA(OBV, 18).',
      paramsGuide: [
        { name: 'EMA Length', desc: 'OBV-ის საშუალოს სიგრძე (18).' },
        { name: 'Allow Short', desc: 'Short პოზიციების დაშვება რეჟიმის შეცვლისას.' }
      ],
      bestTimeframes: '4h / 1D / 1W',
      bestCombo: 'EMA(50) + CVD_ABSORPTION',
      style: 'Volume Trend',
      diagramKind: 'btc_cycle'
    }),

    g('ind-btc-sma50-cross', 'BTC_SMA50_CROSS', '🏆 BTC SMA(50) Swing Cross', 'custom', 'BTC Champion', {
      summary: 'კლასიკური 50-პერიოდიანი SMA სვინგ სტრატეგია — ფასის გადაკვეთები SMA(50)-ზე მკაფიო HUD სტატისტიკით.',
      concept: 'SMA(50) ინსტიტუციური ტრენდის ერთ-ერთი მთავარი წყალგამყოფია. მისი მთავარი ძალა სიმარტივესა და დიდი ტრენდების სუფთა დაჭერაშია.',
      visualAnatomy: [
        { color: '#38bdf8', label: 'SMA(50) ხაზი და შევსება', meaning: '50 სანთლის საშუალო ფასი და ფასთან დაშორების ფერადი ზონა.' }
      ],
      bullish: '🟢 სანთელი იხურება SMA(50)-ის ზემოთ.',
      bearish: '🔴 სანთელი იხურება SMA(50)-ის ქვემოთ.',
      warning: '⚠️ ფლეტ ბაზარში ფასი ხშირად კვეთს SMA(50)-ს; გამოიყენეთ ყოველკვირეულ/დღიურ ტაიმფრეიმზე.',
      formula: 'Close > SMA(Close, 50) → Bullish | Close < SMA(Close, 50) → Bearish.',
      paramsGuide: [
        { name: 'SMA Length', desc: 'საშუალოს პერიოდი (ნაგულისხმევი 50).' },
        { name: 'Allow Short', desc: 'კლების ტრენდზე Short სიგნალების ჩვენება.' }
      ],
      bestTimeframes: '1D / 1W',
      bestCombo: 'SMA(200) + RSI',
      style: 'Macro Swing',
      diagramKind: 'ma_trend'
    }),

    g('ind-liquidity-map', 'LIQUIDITY_MAP', '🧲 Liquidity & Liquidation Map (Whale Magnets)', 'custom', 'Institutional', {
      summary: 'პოულობს 10x–100x ლევერიჯით გახსნილი პოზიციების ლიკვიდაციის მაგნიტურ კლასტერებს და „სიცარიელის“ (Liquidity Void) ზონებს.',
      concept: 'ფასი ხშირად მოძრაობს იქით, სადაც ყველაზე მეტი Stop-Loss და ლიკვიდაციის ორდერია დაგროვებული. ინდიკატორი აფასებს სვინგ-პიკებს, მოცულობას და (თუ ხელმისაწვდომია) Binance Futures Open Interest-ს, რომ გიჩვენოთ მაგნიტური დონეები ზემოთ და ქვემოთ.',
      visualAnatomy: [
        { color: '#ef4444', label: 'ზედა ზოლები (Short Liquidations)', meaning: 'დონეები, სადაც Short-ების ლიკვიდაციები დევს — ხშირად იზიდავს ფასს ზემოთ.' },
        { color: '#10b981', label: 'ქვედა ზოლები (Long Liquidations)', meaning: 'Long-ების ლიკვიდაციების ზონები — ხშირი Stop-Hunt (Sweep) ტარგეტები.' },
        { color: '#a855f7', label: 'Liquidity Void', meaning: 'ფასის სწრაფი გადაადგილების სიცარიელე, რომელსაც ბაზარი ხშირად უბრუნდება.' }
      ],
      bullish: '🟢 ქვედა Long ლიკვიდაციების „გაწმენდა“ (Sweep) გრძელი ქვედა ფითილით და სწრაფი დაბრუნება.',
      bearish: '🔴 ზედა Short ლიკვიდაციების მოხსნა და მკვეთრი უარყოფა (Rejection) ზედა ფითილით.',
      warning: '⚠️ ლიკვიდაციის დონე მაგნიტია და არა ბეტონის კედელი! ნუ შეხვალთ წინააღმდეგ სანამ შებრუნების სანთელი არ დადასტურდება.',
      formula: 'Swing High/Low × Leverage Tier (10x–100x) + Volume Weight + Open Interest Heat.',
      paramsGuide: [
        { name: 'Display Mode', desc: 'Smart Zones (სუფთა კლასტერები) ან Full Heatmap (სრული თერმული რუკა).' },
        { name: 'Max Levels / Leverage Tier', desc: 'დონეების რაოდენობა თითო მხარეს და ლევერიჯის ჯგუფი (10x–100x).' }
      ],
      bestTimeframes: '15m / 1h / 4h',
      bestCombo: 'SMC_PRO + CVD_ABSORPTION + Orderbook Walls',
      style: 'Smart Money / Liquidity Hunt',
      diagramKind: 'liquidity_map'
    }),

    g('ind-ema21-div', 'EMA21_DIV', '🎯 EMA 21 Stretch & Divergence (Top & Bottom)', 'custom', 'Mean Reversion', {
      summary: 'იჭერს ფასის ექსტრემალურ %-ულ გაჭიმვას EMA(21)-დან პლუს საკუთარი % Stretch მრუდის დივერგენციას მწვერვალებისა (SELL DIV) და ფსკერებისთვის (BUY DIV).',
      concept: 'როცა ფასი EMA(21)-ს ისტორიულ 90-ე+ პერცენტილზე მეტად სცილდება, რეზინის ლენტივით იჭიმება. თუ ამ დროს ფასი ახალ პიკს აკეთებს, ხოლო თვითონ % Stretch ((Close − EMA21) / EMA21) უფრო დაბალ პიკს ტოვებს — ეს იმპულსის ამოწურვისა და შებრუნების ძლიერი სიგნალია.',
      visualAnatomy: [
        { color: '#ef4444', label: 'TP1 / SELL DIV (წითელი)', meaning: 'TP1 = ადრეული გადაჭიმვის გაფრთხილება; SELL DIV = ფასის HH და Stretch %-ის LH დათვური დივერგენცია.' },
        { color: '#10b981', label: 'DIP1 / BUY DIV (მწვანე)', meaning: 'DIP1 = ღრმა ჩამოწევა EMA21-ის ქვემოთ; BUY DIV = ფასის LL და Stretch %-ის HL ხარული დივერგენცია.' },
        { color: '#f59e0b', label: 'Stretch Glow', meaning: 'ზონის მსუბუქი ნათება, როცა დაშორება EMA21-დან ექსტრემალურ პერცენტილს აჭარბებს.' }
      ],
      bullish: '🟢 BUY DIV სიგნალი: ფასი ღრმად არის EMA21-ის ქვემოთ (Lower Low), მაგრამ Stretch % აკეთებს Higher Low-ს.',
      bearish: '🔴 SELL DIV სიგნალი: ფასი გადაჭიმულია EMA21-ის ზემოთ (Higher High), მაგრამ Stretch % აკეთებს Lower High-ს.',
      warning: '⚠️ ძლიერი პარაბოლური რალის დროს TP1 შეიძლება ადრე გაჩნდეს — ელოდეთ SELL DIV-ს ან მინ. 12% კლების/სტრუქტურის დადასტურებას.',
      formula: 'Stretch % = (Close - EMA21) / EMA21 × 100 ≥ Historical Percentile(90%) + Price vs Stretch % Divergence.',
      paramsGuide: [
        { name: 'Signal Mode', desc: 'ორივე (Top & Bottom), მხოლოდ SELL, ან მხოლოდ BUY.' },
        { name: 'Extreme Percentile (60–99%)', desc: 'რამდენად იშვიათი უნდა იყოს გაჭიმვა (90% = მხოლოდ ტოპ 10% ექსტრემუმი).' },
        { name: 'Min Div Drop (%)', desc: 'დივერგენციის პიკებს შორის მინიმალური სვინგ-კორექცია.' }
      ],
      bestTimeframes: '1h / 4h / 1D',
      bestCombo: 'LIQUIDITY_MAP + ANCHORED_VWAP',
      style: 'Reversal / Profit Taking',
      diagramKind: 'ema21_div'
    }),

    g('ind-smc-pro', 'SMC_PRO', '🏦 Smart Money Concepts (SMC Pro)', 'custom', 'Order Blocks & FVG', {
      summary: 'ხატავს ინსტიტუციურ Order Block-ებს (OB), Fair Value Gap-ებს (FVG), BOS/CHoCH სტრუქტურას და Premium/Discount ზონებს.',
      concept: 'Smart Money Concepts ეფუძნება მსხვილი ბანკებისა და ფონდების კვალს: ძლიერი იმპულსური გარღვევა ტოვებს დაუბალანსებელ ზონას (FVG) და საწყის ბაზას (Order Block), სადაც ფასი ხშირად ბრუნდება ორდერების შესავსებად.',
      visualAnatomy: [
        { color: '#10b981', label: 'Bullish OB & Green FVG', meaning: 'ინსტიტუციური მოთხოვნის (ყიდვის) ზონა და დისბალანსი.' },
        { color: '#ef4444', label: 'Bearish OB & Red FVG', meaning: 'ინსტიტუციური მიწოდების (გაყიდვის) ზონა.' },
        { color: '#38bdf8', label: 'BOS / CHoCH ხაზები', meaning: 'BOS = ტრენდის გაგრძელება; CHoCH = ტრენდის პირველი შეცვლა (Character Change).' }
      ],
      bullish: '🟢 CHoCH ან BOS ზემოთ + ფასის დაბრუნება დაბლითა Bullish Order Block / FVG ზონაში.',
      bearish: '🔴 Bearish CHoCH/BOS + ფასის რეტესტი ზედა Bearish OB / FVG ზონაზე.',
      warning: '⚠️ ყველა FVG არ მუშაობს! საუკეთესოა მხოლოდ ის OB/FVG, რომელიც მდებარეობს Discount (<50%) ზონაში Long-ისთვის და Premium (>50%)-ში Short-ისთვის.',
      formula: 'Causal Pivot Swing Detection + 3-Candle Fair Value Imbalance (Low[i] > High[i-2]) + BOS/CHoCH.',
      paramsGuide: [
        { name: 'Swing Length', desc: 'სტრუქტურის სვინგების მგრძნობელობა (5 = დეტალური, 10+ = მაკრო სტრუქტურა).' },
        { name: 'Max OB / Max FVG', desc: 'ჩარტზე გამოტანილი აქტიური ბლოკების მაქსიმალური რაოდენობა (სისუფთავისთვის).' }
      ],
      bestTimeframes: '15m / 1h / 4h',
      bestCombo: 'LIQUIDITY_MAP + MM_SESSION_LOCK',
      style: 'Price Action / Institutional',
      diagramKind: 'smc_pro'
    }),

    g('ind-anchored-vwap', 'ANCHORED_VWAP', '⚓ Anchored VWAP (Swing High & Low)', 'custom', 'Institutional Fair Price', {
      summary: 'იწყებს მოცულობით შეწონილ საშუალო ფასს (VWAP) ბოლო უმნიშვნელოვანესი Swing High და Swing Low წერტილებიდან.',
      concept: 'ჩვეულებრივი VWAP დღის საწყისიდან იწყება, ხოლო Anchored VWAP ზუსტად გვიჩვენებს საშუალო ფასს, რა ფასადაც იყიდეს მონაწილეებმა ბოლო მნიშვნელოვანი ფსკერიდან ან პიკიდან — ეს არის დინამიური ინსტიტუციური მხარდაჭერა/წინააღმდეგობა.',
      visualAnatomy: [
        { color: '#10b981', label: 'VWAP from Swing Low', meaning: 'ფსკერიდან მომავალი მყიდველების საშუალო თვითღირებულება (ძლიერი Support).' },
        { color: '#ef4444', label: 'VWAP from Swing High', meaning: 'პიკიდან გაჭედილი გამყიდველების/მყიდველების წინააღმდეგობის დონე.' }
      ],
      bullish: '🟢 ფასი ეშვება Swing Low Anchored VWAP-თან და აჩვენებს უარყოფას / ასხლეტას, ან არღვევს Swing High VWAP-ს ზემოთ.',
      bearish: '🔴 ფასი ეცემა Swing High VWAP-ის ქვემოთ ან კარგავს Swing Low VWAP მხარდაჭერას.',
      warning: '⚠️ Anchor წერტილი დინამიურად ახლდება ახალი ძლიერი სვინგის ჩამოყალიბებისას.',
      formula: 'AVWAP = Σ(TypicalPrice × Volume) / Σ(Volume) არჩეული Pivot ბარიდან დღემდე.',
      paramsGuide: [
        { name: 'Lookback', desc: 'რამდენ ბარში ეძებოს მნიშვნელოვანი Swing High / Swing Low.' },
        { name: 'Anchor Mode', desc: 'Both, მხოლოდ Low, ან მხოლოდ High.' }
      ],
      bestTimeframes: '15m / 1h / 4h',
      bestCombo: 'SMC_PRO + VPVR',
      style: 'Institutional Mean',
      diagramKind: 'ma_trend'
    }),

    g('ind-mtf-radar', 'MTF_RADAR', '📡 MTF Confluence Radar (5-TF Trend Matrix)', 'custom', 'HUD Dashboard', {
      summary: 'ჩარტის კუთხეში აჩვენებს ერთდროულად 5 ტაიმფრეიმის (15m, 1h, 4h, 1D, 1W) ტრენდისა და RSI-ის მატრიცას.',
      concept: 'წარმატებული ვაჭრობის ოქროს წესია უფროს ტაიმფრეიმთან თანხვედრა. იმის მაგივრად, რომ 5 ტაბზე გადართოთ, MTF Radar ერთ პატარა დაფაზე გიჩვენებთ სრულ სურათს.',
      visualAnatomy: [
        { color: '#10b981', label: 'Bullish (მწვანე)', meaning: 'კონკრეტულ TF-ზე ფასი EMA-ების ზემოთ არის და იმპულსი დადებითია.' },
        { color: '#ef4444', label: 'Bearish (წითელი)', meaning: 'კონკრეტულ TF-ზე ტრენდი დაღმავალია.' }
      ],
      bullish: '🟢 როცა 4/5 ან 5/5 ტაიმფრეიმი მწვანეა — უმაღლესი კონფლუენცია Long ტრენდის გაგრძელებისთვის.',
      bearish: '🔴 როცა 4/5 ან 5/5 ტაიმფრეიმი წითელია — ძლიერი დაღმავალი სინქრონიზაცია.',
      warning: '⚠️ ყოველთვის დააკვირდით 4h და 1D-ს მაშინაც კი, როცა 15m-ზე სკალპინგობთ.',
      formula: 'Multi-Timeframe Trend Alignment Score (EMA + SuperTrend/RSI თითოეულ TF-ზე).',
      paramsGuide: [
        { name: 'Timeframes', desc: 'ნაგულისხმევი 5 ტაიმფრეიმი: 15m, 1h, 4h, 1D, 1W.' }
      ],
      bestTimeframes: 'ყველა (15m–1D)',
      bestCombo: 'SMC_PRO + SUPERTREND',
      style: 'Multi-Timeframe Alignment',
      diagramKind: 'moat_score'
    }),

    g('ind-mc-a', 'MC_A', '💎 Market Cipher A (Trend Ribbon & Signals)', 'custom', 'Market Cipher', {
      summary: '8 EMA-ს ტრენდული ლენტი (Ribbon), ლურჯი/ოქროსფერი სამკუთხედები (EMA Cross) და წითელი/მწვანე ბრილიანტები.',
      concept: 'Market Cipher-ის მთავარი ფენა ფასის გრაფიკზე: ლენტი აჩვენებს ტრენდის სიჯანსაღეს, მწვანე წერტილი გვაძლევს ყიდვის იმპულსს, ხოლო წითელი X — ტრენდის შესუსტებას.',
      visualAnatomy: [
        { color: '#38bdf8', label: 'EMA Ribbon (ლენტი)', meaning: 'გაშლილი ლურჯი ლენტი = ჯანსაღი აღმავალი ტრენდი; გაწითლებული = დათვური.' },
        { color: '#10b981', label: '🟢 Green Dot / Blue Triangle', meaning: 'ხარული იმპულსის დაწყება და სწრაფი EMA-ების გადაკვეთა.' },
        { color: '#ef4444', label: '🔴 Blood Diamond / Red X', meaning: 'იმპულსის დასუსტება და შესაძლო კორექცია.' }
      ],
      bullish: '🟢 ლენტი გადადის ლურჯში და ჩნდება მწვანე წერტილი ან ლურჯი სამკუთხედი (განსაკუთრებით MC_B-სთან ერთად).',
      bearish: '🔴 Blood Diamond (წითელი რომბი) ან Red X ლენტის გაწითლებასთან ერთად.',
      warning: '⚠️ Market Cipher A საუკეთესოდ მუშაობს Market Cipher B (ოსცილატორთან) წყვილში!',
      formula: '8 Exponential Moving Averages Ribbon + Momentum Wave Crossovers + RSI/MFI Confluences.',
      paramsGuide: [
        { name: 'Show Ribbon / HUD', desc: 'EMA ლენტის და სიგნალების სტატუს დაფის ჩვენება.' }
      ],
      bestTimeframes: '1h / 4h / 1D',
      bestCombo: 'MC_B + MC_SR + MC_DBSI',
      style: 'Crypto / Swing Momentum',
      diagramKind: 'market_cipher'
    }),

    g('ind-mc-sr', 'MC_SR', '🎯 Market Cipher SR (Auto Dynamic S/R & VWAP)', 'custom', 'Market Cipher', {
      summary: 'ავტომატურად ხატავს კრიტიკულ Support / Resistance დონეებს და დინამიურ VWAP ზოლს.',
      concept: 'ზოგავს დროს — სვინგ პივოტებზე დაყრდნობით აგებს ძირითად ჰორიზონტალურ დონეებს, სადაც ფასმა ისტორიულად რეაქცია მოახდინა.',
      visualAnatomy: [
        { color: '#10b981', label: 'Support დონეები', meaning: 'ისტორიული ფსკერები, საიდანაც მყიდველებმა ფასი ამოიყვანეს.' },
        { color: '#ef4444', label: 'Resistance დონეები', meaning: 'ისტორიული პიკები, სადაც გამყიდველები გააქტიურდნენ.' }
      ],
      bullish: '🟢 ფასის ასხლეტა Support დონიდან ან Resistance-ის მაღალ მოცულობაზე გარღვევა.',
      bearish: '🔴 უარყოფა Resistance დონეზე ან Support-ის ჩატეხვა.',
      warning: '⚠️ დონის გატეხვის შემდეგ ყოფილი Resistance ხდება Support (Flip) და პირიქით.',
      formula: 'Causal Pivot High/Low Clustering + Dynamic VWAP Balance.',
      paramsGuide: [
        { name: 'Pivot Length', desc: 'რამდენი სანთელი მარცხნივ/მარჯვნივ სჭირდება დონის დადასტურებას (ნაგულისხმევი 8).' }
      ],
      bestTimeframes: '1h / 4h / 1D',
      bestCombo: 'MC_A + MC_B',
      style: 'Support & Resistance',
      diagramKind: 'smc_pro'
    }),

    g('ind-mc-dbsi', 'MC_DBSI', '⚖️ Market Cipher DBSI (Bull vs Bear Power Index)', 'custom', 'Market Cipher', {
      summary: 'ზომავს მყიდველებისა (Bull Score) და გამყიდველების (Bear Score) აგრეგირებულ ძალას მრავალი ინდიკატორიდან.',
      concept: 'DBSI აჯამებს RSI, MACD, Moving Averages, Momentum და Volume წყაროებს და აჩვენებს ერთ რიცხვს ჩარტზე: ვინ აკონტროლებს ბაზარს ამ წუთას.',
      visualAnatomy: [
        { color: '#10b981', label: 'Bull Score > 0', meaning: 'რაც უფრო მაღალია დადებითი ქულა, მით ძლიერია მყიდველების დომინაცია.' },
        { color: '#ef4444', label: 'Bear Score < 0', meaning: 'უარყოფითი ქულა მიუთითებს დათვურ წნევაზე.' }
      ],
      bullish: '🟢 Bull Score იზრდება და აჭარბებს +10/+15-ს Bear Score-ის შემცირებით.',
      bearish: '🔴 Bear Score მკვეთრად ეშვება უარყოფით ზონაში.',
      warning: '⚠️ გამოიყენეთ როგორც კონფლუენციის ფილტრი — არ შეხვიდეთ Long-ში, როცა DBSI ღრმად უარყოფითია.',
      formula: 'Multi-Oscillator & Trend Confluence Weighted Sum.',
      paramsGuide: [
        { name: 'Show HUD', desc: 'Bull/Bear ქულების დაფის ჩვენება.' }
      ],
      bestTimeframes: '1h / 4h / 1D',
      bestCombo: 'MC_A + MC_B',
      style: 'Momentum Confluence',
      diagramKind: 'moat_score'
    }),

    g('ind-mm-session-lock', 'MM_SESSION_LOCK', '🔒 Market Maker Session Lock (Playbook #11)', 'custom', 'Intraday Institutional', {
      summary: '17:00–17:00 NY სავაჭრო დღის ფარგლებში კაუზალურად ზომავს დღის High/Low „ჩაკეტვას“ 30/60/90 წუთის გადაუახლებლობის შემდეგ და ამოწმებს Fade სტატისტიკას.',
      concept: 'MM Playbook #11 ამოწმებს ჰიპოთეზას: როდესაც 17:00–17:00 America/New_York სავაჭრო დღის High ან Low უძლებს 30/60/90 წუთს განახლების გარეშე, ხდება თუ არა ის 17:00 როლოვერამდე დღის ფაქტობრივი ექსტრემუმი და აქვს თუ არა საწინააღმდეგო Fade შესვლას უპირატესობა No-Wait და Random ბენჩმარკებთან შედარებით.',
      visualAnatomy: [
        { color: '#38bdf8', label: 'Asia / London / NY Windows', meaning: 'სესიური Killzone ფანჯრებისა და ექსტრემუმების დროითი განაწილება.' },
        { color: '#10b981 / #ef4444', label: 'Lock H / Lock L & 1R Setup', meaning: 'პირველი ჩაკეტილი დღიური High/Low-ს დადასტურების ბარზე დაფიქსირებული 1-tick SL და N-R TP.' }
      ],
      bullish: '🟢 LOCK L (Long Fade): დღის მიმდინარე Low გაძლო lockMinutes წუთი განახლების გარეშე (1-tick SL Low-ს ქვემოთ).',
      bearish: '🔴 LOCK H (Short Fade): დღის მიმდინარე High გაძლო lockMinutes წუთი განახლების გარეშე (1-tick SL High-ს ზემოთ).',
      warning: '⚠️ ეს არის ემპირიული სტატისტიკური ვალიდატორი ინტრადეი სანთლებზე (5m / 15m) America/New_York დროით; გამორიცხავს არასრულ დღეებს.',
      formula: '17:00–17:00 NY Day + Lock Confirmation (30/60/90m Unbroken Extreme) → 1-Tick SL / Target-R Fade + Survival Rate.',
      paramsGuide: [
        { name: 'Lock Minutes', desc: 'ექსტრემუმის გადაუახლებლობის კაუზალური ფანჯარა (30, 60 ან 90 წუთი).' },
        { name: 'Target R / Tick Buffer', desc: 'მიზნობრივი Risk-Reward (მაგ. 1.0R) და ბუფერი სტოპისთვის.' },
        { name: 'Timezone', desc: 'სესიის საორიენტაციო დროის ზონა (ნაგულისხმევი America/New_York).' }
      ],
      bestTimeframes: '5m / 15m',
      bestCombo: 'SMC_PRO + CVD_ABSORPTION',
      style: 'Intraday Session Reversal',
      diagramKind: 'mm_session'
    }),

    // ==================== 3. CLASSIC OVERLAYS (MA, CHANNELS, ICHIMOKU, VPVR) ====================
    g('ind-ema-20', 'EMA', 'EMA 20 (Exponential Moving Average)', 'overlay', 'Trend / Pullback', {
      summary: 'სწრაფი 20-პერიოდიანი ექსპონენციალური საშუალო — მოკლევადიანი ტრენდის დინამიური საყრდენი.',
      concept: 'EMA ბოლო ფასებს მეტ წონას აძლევს, ვიდრე SMA. EMA 20 ძლიერ ტრენდში მოქმედებს როგორც „პირველი ასხლეტის ბალიში“ Pullback შესვლებისთვის.',
      visualAnatomy: [
        { color: '#3b82f6', label: 'ლურჯი EMA 20 ხაზი', meaning: 'ფასი ზემოთ = მოკლევადიანი ხარული კონტროლი; ქვემოთ = დათვური.' }
      ],
      bullish: '🟢 ფასის Pullback EMA 20-ზე და მწვანე სანთლით ასხლეტა აღმავალ ტრენდში.',
      bearish: '🔴 EMA 20-ის გატეხვა ქვემოთ და რეტესტი ქვემოდან.',
      warning: '⚠️ ჰორიზონტალურ ფლეტში EMA ხაზები იხვევა ფასში და ბევრ ყალბ კვეთას იძლევა.',
      formula: 'EMA = Price × k + EMA_prev × (1 - k), სადაც k = 2 / (20 + 1).',
      paramsGuide: [
        { name: 'Length / Period', desc: 'პერიოდი (ნაგულისხმევი 20).' },
        { name: 'Color & Width', desc: 'ხაზის ფერი და სისქე.' }
      ],
      bestTimeframes: '15m / 1h / 4h',
      bestCombo: 'EMA 50 + RSI',
      style: 'Trend Pullback',
      diagramKind: 'ma_trend'
    }),

    g('ind-ema-21', 'EMA', 'EMA 21 (Crypto & Momentum Baseline)', 'overlay', 'Crypto Baseline', {
      summary: 'კრიპტო და აქციების ტრეიდერების საყვარელი 21-პერიოდიანი საშუალო — ხშირია ყოველკვირეულ ბულ მარკეტში.',
      concept: '21 ფიბონაჩის რიცხვია და ისტორიულად ბიტკოინისა და ზრდადი აქციების საშუალოვადიანი ტრენდის მთავარი გზამკვლევია (განსაკუთრებით 1W გრაფიკზე 21W EMA).',
      visualAnatomy: [
        { color: '#38bdf8', label: 'ცისფერი EMA 21 ხაზი', meaning: 'ბულ მარკეტში ფასი პერიოდულად ეშვება EMA 21-მდე და აგრძელებს ზრდას.' }
      ],
      bullish: '🟢 ყოველკვირეული/დღიური დახურვა EMA 21-ის ზემოთ და რე-ტესტი მხარდაჭერად.',
      bearish: '🔴 მყარი დახურვა EMA 21-ის ქვემოთ ტრენდის დაკარგვით.',
      warning: '⚠️ ყოველთვის დააკვირდით სანთლის დახურვას (Close) და არა ინტრადეი ფითილს.',
      formula: 'EMA(Close, 21).',
      paramsGuide: [{ name: 'Length', desc: 'ნაგულისხმევი 21.' }],
      bestTimeframes: '4h / 1D / 1W',
      bestCombo: 'EMA21_DIV + RSI',
      style: 'Crypto Bull Market Support',
      diagramKind: 'ma_trend'
    }),

    g('ind-ema-50', 'EMA', 'EMA 50 (Medium-Term Institutional Trend)', 'overlay', 'Swing Trend', {
      summary: 'საშუალოვადიანი 50-პერიოდიანი ექსპონენციალური საშუალო — ინსტიტუციური სვინგ ტრენდის ხაზი.',
      concept: 'EMA 50 ფილტრავს მოკლევადიან ხმაურს და გვიჩვენებს ძირითად სვინგ მიმართულებას. ფონდები ხშირად ამატებენ პოზიციებს სწორედ 50 EMA-სთან.',
      visualAnatomy: [{ color: '#f59e0b', label: 'ნარინჯისფერი EMA 50', meaning: 'საშუალოვადიანი დინამიური Support/Resistance.' }],
      bullish: '🟢 EMA 20 > EMA 50 და ფასი იცავს EMA 50-ს.',
      bearish: '🔴 ფასი ტეხს EMA 50-ს მაღალი მოცულობით.',
      warning: '⚠️ ძლიერ იმპულსში EMA 50 ჩამორჩება — ნუ დაელოდებით მას მოკლევადიანი სტოპისთვის.',
      formula: 'EMA(Close, 50).',
      paramsGuide: [{ name: 'Length', desc: 'ნაგულისხმევი 50.' }],
      bestTimeframes: '1h / 4h / 1D',
      bestCombo: 'EMA 20 + EMA 200',
      style: 'Swing Trading',
      diagramKind: 'ma_trend'
    }),

    g('ind-ema-55', 'EMA', 'EMA 55 (Fibonacci Trend Anchor)', 'overlay', 'Fibonacci MA', {
      summary: 'ფიბონაჩის რიცხვზე დაფუძნებული 55-პერიოდიანი EMA — იდეალურია 21/55 Golden Cross სისტემებისთვის.',
      concept: 'EMA 21-თან ერთად ქმნის სუფთა ტრენდულ დერეფანს მოკლე და საშუალოვადიან ტალღებზე.',
      visualAnatomy: [{ color: '#f59e0b', label: 'ოქროსფერი EMA 55', meaning: 'მეორადი ტრენდის საყრდენი.' }],
      bullish: '🟢 EMA 21 კვეთს EMA 55-ს ზემოთ.',
      bearish: '🔴 EMA 21 კვეთს EMA 55-ს ქვემოთ.',
      warning: '⚠️ გამოიყენეთ ერთად (EMA 21 + EMA 55) და არა იზოლირებულად.',
      formula: 'EMA(Close, 55).',
      paramsGuide: [{ name: 'Length', desc: 'ნაგულისხმევი 55.' }],
      bestTimeframes: '1h / 4h / 1D',
      bestCombo: 'EMA 21 + MACD',
      style: 'Fibonacci Swing',
      diagramKind: 'ma_cross'
    }),

    g('ind-ema-200', 'EMA', 'EMA 200 (Long-Term Bull/Bear Divide)', 'overlay', 'Macro Divide', {
      summary: 'მთავარი გრძელვადიანი 200-პერიოდიანი ხაზი — ყოფს ბაზარს Bull და Bear ტერიტორიად.',
      concept: 'თუ ფასი 200 EMA-ზე ზემოთაა, ალგორითმები და ინსტიტუტები ბაზარს აღმავალად მიიჩნევენ; ქვემოთ — დათვურად.',
      visualAnatomy: [{ color: '#a855f7', label: 'იასამნისფერი EMA 200', meaning: 'მაკრო წყალგამყოფი და ძლიერი მაგნიტური დონე.' }],
      bullish: '🟢 ფასის დაბრუნება EMA 200-ის ზემოთ ან პირველი შეხება ქვემოდან/ზემოდან Bull ტრენდში.',
      bearish: '🔴 EMA 200-ის ქვემოდან უარყოფა (Rejection) და Death Cross.',
      warning: '⚠️ 200 EMA ძალიან ნელია — იყენებენ მიმართულების ფილტრად და არა სწრაფ შესვლად.',
      formula: 'EMA(Close, 200).',
      paramsGuide: [{ name: 'Length', desc: 'ნაგულისხმევი 200.' }],
      bestTimeframes: '1h / 4h / 1D',
      bestCombo: 'EMA 50 + RSI',
      style: 'Macro Trend Filter',
      diagramKind: 'ma_trend'
    }),

    g('ind-sma-20', 'SMA', 'SMA 20 (Simple Moving Average)', 'overlay', 'Bollinger Mid', {
      summary: 'ბოლო 20 სანთლის უბრალო არითმეტიკული საშუალო — Bollinger Bands-ის ცენტრალური ხაზი.',
      concept: 'ყველა ბოლო 20 სანთელს თანაბარ წონას აძლევს. ასახავს „საშუალო წონასწორობის“ ხაზს.',
      visualAnatomy: [{ color: '#06b6d4', label: 'ფირუზისფერი SMA 20', meaning: 'საშუალო ფასი და Bollinger-ის შუა ხაზი.' }],
      bullish: '🟢 ფასი მყარად იჭერს SMA 20-ს ზემოდან.',
      bearish: '🔴 ფასი ტეხს SMA 20-ს ქვემოთ.',
      warning: '⚠️ EMA 20-თან შედარებით ოდნავ ნელა რეაგირებს უეცარ სპაიკებზე.',
      formula: 'SMA(20) = (C1 + C2 + ... + C20) / 20.',
      paramsGuide: [{ name: 'Length', desc: 'ნაგულისხმევი 20.' }],
      bestTimeframes: '1h / 4h / 1D',
      bestCombo: 'Bollinger Bands + RSI',
      style: 'Mean Reversion / Swing',
      diagramKind: 'ma_trend'
    }),

    g('ind-sma-50', 'SMA', 'SMA 50 (Institutional Moving Average)', 'overlay', 'Golden/Death Anchor', {
      summary: 'კლასიკური 50-დღიანი უბრალო საშუალო — აქციების ტექნიკურ ანალიზში სტანდარტული საყრდენი.',
      concept: 'უოლ-სტრიტის ანალიტიკოსების მიერ ყველაზე ხშირად ციტირებული ხაზი SMA 200-თან ერთად (Golden Cross / Death Cross).',
      visualAnatomy: [{ color: '#ec4899', label: 'ვარდისფერი SMA 50', meaning: 'საშუალოვადიანი მხარდაჭერა/წინააღმდეგობა.' }],
      bullish: '🟢 SMA 50 კვეთს SMA 200-ს ზემოთ (Golden Cross) ან ფასი ასხლეტავს 50 SMA-დან.',
      bearish: '🔴 SMA 50 კვეთს SMA 200-ს ქვემოთ (Death Cross).',
      warning: '⚠️ Golden Cross ხშირად გვიანი სიგნალია და მისი შემდეგი რეტესტი უკეთეს შესვლას იძლევა.',
      formula: 'SMA(Close, 50).',
      paramsGuide: [{ name: 'Length', desc: 'ნაგულისხმევი 50.' }],
      bestTimeframes: '4h / 1D / 1W',
      bestCombo: 'SMA 200 + Volume',
      style: 'Stock Swing / Investing',
      diagramKind: 'ma_cross'
    }),

    g('ind-sma-200', 'SMA', 'SMA 200 (The King Line — Macro Trend)', 'overlay', 'Wall St Standard', {
      summary: 'მსოფლიოში ყველაზე ცნობილი 200-პერიოდიანი მცოცავი საშუალო — S&P 500-ის და BTC-ის გრძელვადიანი ბარომეტრი.',
      concept: 'ფონდების უმეტესობას წესებში უწერია: არ იყიდო გრძელვადიანად, სანამ ფასი 200-დღიან SMA-ზე ქვემოთაა (ან გამოიყენე მხოლოდ კონტრ-ტრენდული MOS ზონა).',
      visualAnatomy: [{ color: '#eab308', label: 'ყვითელი SMA 200', meaning: 'ფუნდამენტურად მნიშვნელოვანი გრძელვადიანი მხარდაჭერა.' }],
      bullish: '🟢 200 SMA-ს ზემოთ გარღვევა მაღალი მოცულობით.',
      bearish: '🔴 200 SMA-ს ჩატეხვა და ქვემოთ გამაგრება (Bear Market რეჟიმი).',
      warning: '⚠️ დარწმუნდით, რომ გრაფიკზე ჩატვირთულია მინ. 200+ სანთელი.',
      formula: 'SMA(Close, 200).',
      paramsGuide: [{ name: 'Length', desc: 'ნაგულისხმევი 200.' }],
      bestTimeframes: '1D / 1W',
      bestCombo: 'SMA 50 + BUFFETT_VALUE',
      style: 'Long-Term Macro',
      diagramKind: 'ma_trend'
    }),

    g('ind-wma-20', 'WMA', 'WMA 20 (Weighted Moving Average)', 'overlay', 'Fast MA', {
      summary: 'წრფივად შეწონილი საშუალო — ყოველ ახალ სანთელს უფრო მეტ წონას აძლევს, ვიდრე ძველს.',
      concept: 'ამცირებს ჩამორჩენას (Lag) SMA-სთან შედარებით და ეხმარება სწრაფ რეაგირებაში ტრენდის ცვლილებაზე.',
      visualAnatomy: [{ color: '#14b8a6', label: 'WMA 20 ხაზი', meaning: 'სწრაფი დინამიური ტრენდის ხაზი.' }],
      bullish: '🟢 WMA იხრება ზემოთ და ფასი რჩება მის თავზე.',
      bearish: '🔴 WMA ტრიალდება ქვემოთ.',
      warning: '⚠️ სწრაფი მგრძნობელობის გამო უფრო მეტი მცირე სიგნალი აქვს.',
      formula: 'WMA(n) = Σ(Price[i] × (n - i)) / (n(n+1)/2).',
      paramsGuide: [{ name: 'Length', desc: 'ნაგულისხმევი 20.' }],
      bestTimeframes: '15m / 1h',
      bestCombo: 'MACD + ADX',
      style: 'Momentum Swing',
      diagramKind: 'ma_trend'
    }),

    g('ind-hma-9', 'HMA', 'HMA 9 (Hull Moving Average)', 'overlay', 'Ultra-Fast MA', {
      summary: 'ალან ჰალის ულტრა-სწრაფი და გლუვი საშუალო — თითქმის ნულოვანი დაგვიანება (Zero-Lag).',
      concept: 'ორმაგი შეწონილი საშუალოს და √N პერიოდის კომბინაციით ჰალის საშუალო მაქსიმალურად სწრაფად აფიქსირებს ტრენდის მოხვევას.',
      visualAnatomy: [{ color: '#8b5cf6', label: 'იისფერი HMA 9', meaning: 'ზუსტად მიჰყვება სანთლების იმპულსს და ფერით/დახრილობით აჩვენებს მიმართულებას.' }],
      bullish: '🟢 HMA 9 ტრიალდება აღმავალ კუთხით და ფასი იხურება მის ზემოთ.',
      bearish: '🔴 HMA 9 ტრიალდება ქვემოთ.',
      warning: '⚠️ 9-პერიოდიანი HMA ძალიან მგრძნობიარეა — იდეალურია მოკლევადიანი სკალპინგისა და სტოპის გადაწევისთვის.',
      formula: 'HMA(n) = WMA(2×WMA(n/2) - WMA(n), √n).',
      paramsGuide: [{ name: 'Length', desc: 'ნაგულისხმევი 9 (გრძელი ტრენდისთვის 34 ან 55).' }],
      bestTimeframes: '5m / 15m / 1h',
      bestCombo: 'SuperTrend + VWAP',
      style: 'Scalping / Fast Momentum',
      diagramKind: 'ma_trend'
    }),

    g('ind-ema-cross', 'EMA_CROSS', 'EMA 21 / 55 Cross (Golden / Death Cross)', 'overlay', 'Trend Crossover', {
      summary: 'სწრაფი (21) და ნელი (55) EMA-ების სისტემა ჩარტზე ავტომატური Golden Cross და Death Cross სიგნალებით.',
      concept: 'როცა მოკლევადიანი მყიდველების ფასი (EMA 21) აჭარბებს საშუალოვადიანს (EMA 55), ტრენდი იცვლება აღმავალზე და პირიქით.',
      visualAnatomy: [
        { color: '#10b981', label: 'Golden Cross (▲)', meaning: 'EMA Fast-მა გადაკვეთა EMA Slow ზემოთ — LONG სიგნალი.' },
        { color: '#ef4444', label: 'Death Cross (▼)', meaning: 'EMA Fast-მა გადაკვეთა EMA Slow ქვემოთ — SHORT/EXIT სიგნალი.' }
      ],
      bullish: '🟢 Fast EMA > Slow EMA კვეთის მომენტში (სასურველია Volume surge-ით).',
      bearish: '🔴 Fast EMA < Slow EMA კვეთის მომენტში.',
      warning: '⚠️ გვერდით ბაზარში (Range) იძლევა ცრუ კვეთებს — დაამატეთ ADX > 20 ფილტრი Strategy Tester-ში.',
      formula: 'Crossover(EMA(Fast), EMA(Slow)) vs Crossunder(EMA(Fast), EMA(Slow)).',
      paramsGuide: [
        { name: 'Fast EMA', desc: 'სწრაფი ხაზი (ნაგულისხმევი 21).' },
        { name: 'Slow EMA', desc: 'ნელი ხაზი (ნაგულისხმევი 55).' }
      ],
      bestTimeframes: '1h / 4h / 1D',
      bestCombo: 'ADX + RSI',
      style: 'Systematic Trend Following',
      diagramKind: 'ma_cross'
    }),

    g('ind-bb-20', 'BB', 'Bollinger Bands (20, 2.0)', 'overlay', 'Volatility Bands', {
      summary: 'ვოლატილობის კორიდორი (SMA 20 ± 2 სტანდარტული გადახრა) — აჩვენებს გადახურებას, გადაყიდვას და Squeeze-ს.',
      concept: 'ბაზრის ფასების ~95% მოძრაობს ბოლინჯერის ზედა და ქვედა საზღვრებს შორის. როცა ზოლები ვიწროვდება (Squeeze), მოდის დიდი ფეთქებადი მოძრაობა.',
      visualAnatomy: [
        { color: '#06b6d4', label: 'Upper / Middle / Lower Bands', meaning: 'ზედა ზოლი = დინამიური გადახურება; ქვედა = გადაყიდვა; შუა = SMA 20.' }
      ],
      bullish: '🟢 ქვედა ზოლთან ასხლეტა (Mean Reversion) ან ვიწრო Squeeze-დან ზემოთ გარღვევა.',
      bearish: '🔴 ზედა ზოლიდან უარყოფა და SMA 20-ის დაკარგვა.',
      warning: '⚠️ ძლიერ ტრენდში ფასს შეუძლია დიდხანს იაროს ზედა ან ქვედა ზოლზე („Walking the Bands“) — მარტო ზოლთან შეხება გაყიდვის მიზეზი არ არის.',
      formula: 'Upper = SMA(20) + 2×σ | Lower = SMA(20) - 2×σ.',
      paramsGuide: [
        { name: 'Length', desc: 'საშუალოს პერიოდი (20).' },
        { name: 'Multiplier', desc: 'სტანდარტული გადახრის მამრავლი (2.0).' }
      ],
      bestTimeframes: '15m / 1h / 4h',
      bestCombo: 'RSI + Keltner Channels (Squeeze)',
      style: 'Mean Reversion & Breakout',
      diagramKind: 'channel_bands'
    }),

    g('ind-keltner-20', 'KELTNER', 'Keltner Channels (20, 1.5, ATR)', 'overlay', 'ATR Channel', {
      summary: 'ATR-ზე დაფუძნებული ვოლატილობის არხი — Bollinger Bands-ზე უფრო გლუვი ტრენდული გვირაბი.',
      concept: 'Keltner-ის არხი სტანდარტული გადახრის ნაცვლად იყენებს Average True Range (ATR)-ს, რაც მას უფრო სტაბილურს ხდის ერთეული სპაიკების მიმართ.',
      visualAnatomy: [
        { color: '#3b82f6', label: 'EMA(20) ± 1.5×ATR(10)', meaning: 'ზედა/ქვედა დინამიური საზღვრები.' }
      ],
      bullish: '🟢 ფასის გამოსვლა ზედა არხიდან ძლიერ ტრენდში ან ასხლეტა შუა EMA-დან.',
      bearish: '🔴 ფასის ვარდნა ქვედა Keltner არხის ქვემოთ.',
      warning: '⚠️ როცა Bollinger Bands შედის Keltner Channel-ის შიგნით — ეს კლასიკური TTM Squeeze აფეთქების წინაპირობაა.',
      formula: 'Mid = EMA(20) | Upper/Lower = Mid ± Mult × ATR(10).',
      paramsGuide: [
        { name: 'Length / Mult / ATR Period', desc: 'არხის სიგანისა და ATR-ის პერიოდების მართვა.' }
      ],
      bestTimeframes: '15m / 1h / 4h',
      bestCombo: 'Bollinger Bands + VOL_SQUEEZE',
      style: 'Channel Breakout',
      diagramKind: 'channel_bands'
    }),

    g('ind-donchian-20', 'DONCHIAN', 'Donchian Channels (20 High/Low)', 'overlay', 'Turtle Breakout', {
      summary: 'ბოლო 20 სანთლის უმაღლესი მაქსიმუმი და უდაბლესი მინიმუმი — ლეგენდარული „Turtle Traders“ სისტემა.',
      concept: 'უზუსტესი გარღვევის (Breakout) არხი: თუ ფასი არღვევს ბოლო 20 პერიოდის მაქსიმუმს, ძალა მხოლოდ მყიდველების მხარესაა.',
      visualAnatomy: [
        { color: '#f59e0b', label: 'Upper / Mid / Lower Lines', meaning: '20-ბარიანი Highest High, Midpoint და Lowest Low.' }
      ],
      bullish: '🟢 ახალი 20-ბარიანი მაქსიმუმის (Upper Channel) გარღვევა.',
      bearish: '🔴 20-ბარიანი მინიმუმის (Lower Channel) ჩატეხვა.',
      warning: '⚠️ ცრუ გარღვევებისგან თავის დასაცავად შეამოწმეთ Volume > საშუალოზე.',
      formula: 'Upper = Highest(High, 20) | Lower = Lowest(Low, 20).',
      paramsGuide: [{ name: 'Length', desc: 'გარღვევის პერიოდი (ნაგულისხმევი 20).' }],
      bestTimeframes: '1h / 4h / 1D',
      bestCombo: 'ADX + Volume',
      style: 'Breakout Trend',
      diagramKind: 'channel_bands'
    }),

    g('ind-gaussian', 'GAUSSIAN', 'Gaussian Channel (144, 4 Poles)', 'overlay', 'DonovanWall Macro', {
      summary: '4-პოლუსიანი გაუსის ფილტრი — გლუვი ადაპტური ტრენდული გვირაბი ფერთა შევსებით (მწვანე Bull / წითელი Bear).',
      concept: 'ცნობილია DonovanWall-ის სისტემით: თითქმის სრულად აცილებს ბაზრის ხმაურს და ძალიან ზუსტად გვიჩვენებს გლობალური რეჟიმის ცვლილებას კრიპტოზე და ინდექსებზე.',
      visualAnatomy: [
        { color: '#10b981', label: 'მწვანე არხი', meaning: 'ფასი გაუსის ზედა ზოლის ზემოთ/შუაში — ხარული მაკრო ფაზა.' },
        { color: '#ef4444', label: 'წითელი არხი', meaning: 'დათვური ფაზა; შუა ხაზი ძლიერი წინააღმდეგობაა.' }
      ],
      bullish: '🟢 ფასი იხურება გაუსის ზედა ზოლის თავზე და არხი ფერს იცვლის მწვანეზე.',
      bearish: '🔴 ფასი იხურება ქვედა ზოლის ქვემოთ და არხი წითლდება.',
      warning: '⚠️ 144-პერიოდიანი ფილტრი ნელი მაკრო კომპასია — მოკლევადიანი შესვლებისთვის სხვა ინდიკატორით დაადასტურეთ.',
      formula: '4-Pole Ehlers Gaussian Low-Pass Filter ± Mult × TrueRange Filtered.',
      paramsGuide: [
        { name: 'Period (144)', desc: 'ფილტრის სიგლუვე (144 სტანდარტულია 3D/1W/1D-ზე).' },
        { name: 'Poles (1-4)', desc: 'ფილტრის რიგი (4 = მაქსიმალური ხმაურის გაფილტვრა).' },
        { name: 'Multiplier', desc: 'არხის სიგანე (1.414).' }
      ],
      bestTimeframes: '4h / 1D / 3D / 1W',
      bestCombo: 'RSI + BTC_LTH_INFLATION',
      style: 'Macro Cycle Trend',
      diagramKind: 'channel_bands'
    }),

    g('ind-vwap', 'VWAP', 'VWAP (Volume Weighted Average Price)', 'overlay', 'Intraday Fair Value', {
      summary: 'დღის მოცულობით შეწონილი საშუალო ფასი — ინსტიტუციური ალგორითმების მთავარი საორიენტაციო ხაზი.',
      concept: 'დიდი ბანკები და ალგო-ბოტები აფასებენ შესრულების ხარისხს VWAP-ით: VWAP-ზე ქვემოთ ყიდვა ნიშნავს „იაფად ყიდვას“ დღის საშუალოსთან შედარებით.',
      visualAnatomy: [{ color: '#00e5ff', label: 'ცისფერი VWAP ხაზი', meaning: 'დღის (UTC) საშუალო მოცულობითი წონასწორობა.' }],
      bullish: '🟢 ფასი იბრუნებს VWAP-ს ქვემოდან ზემოთ ან ასხლეტავს მისგან აღმავალ დღეს.',
      bearish: '🔴 ფასი ტეხს VWAP-ს ქვემოთ და ვერ ბრუნდება.',
      warning: '⚠️ ყოველდღიური VWAP მუშაობს ინტრადეი გრაფიკებზე (1m–1h); დღიურ/კვირეულ ჩარტზე გამოიყენეთ Anchored VWAP.',
      formula: 'VWAP = Σ(HLC3 × Volume) / Σ(Volume) დღის გახსნიდან.',
      paramsGuide: [{ name: 'Color & Width', desc: 'ხაზის ვიზუალური პარამეტრები.' }],
      bestTimeframes: '5m / 15m / 1h',
      bestCombo: 'MM_SESSION_LOCK + CVD_ABSORPTION',
      style: 'Day Trading / Intraday',
      diagramKind: 'ma_trend'
    }),

    g('ind-supertrend', 'SUPERTREND', 'SuperTrend (ATR 10, Factor 3.0)', 'overlay', 'Trend Stop Line', {
      summary: 'მარტივი და მკაფიო ტრენდული ხაზი: მწვანე ხაზი ფასის ქვემოთ = BUY/HOLD; წითელი ფასის ზემოთ = SELL/SHORT.',
      concept: 'იყენებს Average True Range (ATR)-ს ვოლატილობაზე ადაპტირებული Trailing ხაზის ასაგებად. ძლიერ ტრენდში არ ეხება შემთხვევით ჩრდილებს.',
      visualAnatomy: [
        { color: '#10b981', label: 'მწვანე ხაზი და BUY იარლიყი', meaning: 'აღმავალი ტრენდი — ხაზი მუშაობს როგორც დინამიური Stop-Loss.' },
        { color: '#ef4444', label: 'წითელი ხაზი და SELL იარლიყი', meaning: 'დაღმავალი ტრენდი.' }
      ],
      bullish: '🟢 სანთელი იხურება წითელი SuperTrend-ის ზემოთ → ფერის ცვლილება მწვანეზე.',
      bearish: '🔴 სანთელი იხურება მწვანე SuperTrend-ის ქვემოთ → ფერის ცვლილება წითელზე.',
      warning: '⚠️ ვიწრო გვერდით არხში იძლევა გვიან სიგნალებს; შეაწყვილეთ RSI-სთან ან MTF Radar-თან.',
      formula: 'HL2 ± Factor × ATR(Period), ტრენდული ჩაკეტვით.',
      paramsGuide: [
        { name: 'ATR Period (10)', desc: 'ვოლატილობის გაზომვის ფანჯარა.' },
        { name: 'Factor (3.0)', desc: 'ხაზის დაშორება (მეტი Factor = ნაკლები ცრუ სიგნალი, მაგრამ უფრო გვიანი გამოსვლა).' }
      ],
      bestTimeframes: '15m / 1h / 4h / 1D',
      bestCombo: 'EMA 200 + ADX',
      style: 'Clean Trend Following',
      diagramKind: 'supertrend'
    }),

    g('ind-sar', 'SAR', 'Parabolic SAR (0.02, 0.2)', 'overlay', 'Trailing Reversal Dots', {
      summary: 'პარაბოლური წერტილები ფასის ზემოთ ან ქვემოთ — იდეალურია მოგებიან ტრენდში Trailing Stop-ის ასაწევად.',
      concept: 'ჯ. უელეს უაილდერის ინდიკატორი, რომელიც ყოველ ახალ მაქსიმუმზე აჩქარებს დაშორებას და გაფრთხილებთ, როცა იმპულსი ჩერდება.',
      visualAnatomy: [
        { color: '#10b981 / #38bdf8', label: 'წერტილები ფასის ქვემოთ', meaning: 'აქტიური აღმავალი იმპულსი.' },
        { color: '#ef4444', label: 'წერტილები ფასის ზემოთ', meaning: 'დაღმავალი ფაზა.' }
      ],
      bullish: '🟢 წერტილები ხტება სანთლების ზემოდან ქვემოთ.',
      bearish: '🔴 წერტილები ხტება ქვემოდან ზემოთ.',
      warning: '⚠️ არ მუშაობს კონსოლიდაციაში (Sideways); საუკეთესოა გამოსვლის (Exit Trailing) ინსტრუმენტად.',
      formula: 'SAR_next = SAR + AF × (EP - SAR), AF იზრდება +0.02-ით 0.2-მდე.',
      paramsGuide: [
        { name: 'Step (0.02)', desc: 'აჩქარების ბიჯი.' },
        { name: 'Max Step (0.2)', desc: 'მაქსიმალური აჩქარება.' }
      ],
      bestTimeframes: '15m / 1h / 4h',
      bestCombo: 'ADX + EMA 50',
      style: 'Trailing Stop Management',
      diagramKind: 'supertrend'
    }),

    g('ind-ichimoku', 'ICHIMOKU', 'Ichimoku Cloud (9, 26, 52, 26)', 'overlay', 'All-in-One Equilibrium', {
      summary: 'იაპონური „ერთი შეხედვით წონასწორობის“ სისტემა — ღრუბელი (Kumo), Tenkan/Kijun კვეთები და მომავლის მხარდაჭერა.',
      concept: 'ერთ ინდიკატორში გაერთიანებულია მოკლე იმპულსი (Tenkan 9), საშუალო წონასწორობა (Kijun 26) და მომავალში გადაწეული Kumo ღრუბელი (წინასწარი Support/Resistance).',
      visualAnatomy: [
        { color: '#38bdf8', label: 'Tenkan-Sen (9) & Kijun-Sen (26)', meaning: 'სწრაფი და ნელი სიგნალის ხაზები (TK Cross).' },
        { color: '#10b981 / #ef4444', label: 'Kumo Cloud (მწვანე/წითელი ღრუბელი)', meaning: 'მთავარი ზონა: ღრუბლის ზემოთ = Bull; შიგნით = გაურკვევლობა; ქვემოთ = Bear.' }
      ],
      bullish: '🟢 ფასი არღვევს მწვანე ღრუბელს ზემოთ + Tenkan კვეთს Kijun-ს ზემოთ.',
      bearish: '🔴 ფასი ტეხს წითელ ღრუბელს ქვემოთ + Tenkan კვეთს Kijun-ს ქვემოთ.',
      warning: '⚠️ როცა ფასი ღრუბლის შიგნითაა, ბაზარი უტრენდოა (No-Trade Zone).',
      formula: 'Tenkan=(H9+L9)/2 | Kijun=(H26+L26)/2 | SpanA=(T+K)/2 | SpanB=(H52+L52)/2.',
      paramsGuide: [
        { name: '9 / 26 / 52 / 26', desc: 'კლასიკური პარამეტრები (კრიპტოზე ზოგჯერ იყენებენ 10/30/60/30 ან 20/60/120/30).' }
      ],
      bestTimeframes: '4h / 1D / 1W',
      bestCombo: 'RSI + Volume',
      style: 'Macro Equilibrium',
      diagramKind: 'ichimoku'
    }),

    g('ind-pivots', 'PIVOTS', 'Pivot High / Low (Confirmed Swings)', 'overlay', 'Causal Market Structure', {
      summary: 'მონიშნავს მკაფიო სვინგ პიკებს (Pivot High) და ფსკერებს (Pivot Low) მომავალში ჩახედვის გარეშე (Zero Look-Ahead).',
      concept: 'ეხმარება სტრუქტურის (Higher Highs / Higher Lows) წაკითხვას, Stop-Loss-ების განთავსებას და ფიბონაჩის/ტრენდლაინების გავლებას.',
      visualAnatomy: [
        { color: '#ef4444', label: 'H (Pivot High)', meaning: 'დადასტურებული ლოკალური მაქსიმუმი (წინააღმდეგობა).' },
        { color: '#10b981', label: 'L (Pivot Low)', meaning: 'დადასტურებული ლოკალური მინიმუმი (მხარდაჭერა).' }
      ],
      bullish: '🟢 თანმიმდევრული Higher Lows (HL) და წინა Pivot High-ის გარღვევა.',
      bearish: '🔴 Lower Highs (LH) და Pivot Low-ის ჩატეხვა.',
      warning: '⚠️ კაუზალური პივოტი მხოლოდ rightBars სანთლის დახურვის შემდეგ დასტურდება (საბექთესტოდ 100%-ით პატიოსანია).',
      formula: 'High[i-R] > High[i-R-L .. i].',
      paramsGuide: [
        { name: 'Left / Right Bars', desc: 'რამდენი სანთელი უნდა იყოს დაბალი/მაღალი გვერდებზე (ნაგულისხმევი 8/8).' }
      ],
      bestTimeframes: '15m / 1h / 4h / 1D',
      bestCombo: 'SMC_PRO + Anchored VWAP',
      style: 'Market Structure',
      diagramKind: 'smc_pro'
    }),

    g('ind-vpvr', 'vpvr', '📊 VPVR (Volume Profile Visible Range)', 'overlay', 'Horizontal Volume', {
      summary: 'ხატავს მოცულობის ჰორიზონტალურ ჰისტოგრამას ფასის დონეების მიხედვით — აჩვენებს POC, VAH და VAL-ს.',
      concept: 'გვიჩვენებს არა როდის ივაჭრეს, არამედ **რა ფასზე** გაიცვალა ყველაზე მეტი მოცულობა. POC (Point of Control) მოქმედებს როგორც უძლიერესი მაგნიტი.',
      visualAnatomy: [
        { color: '#f7931a', label: 'POC (ნარინჯისფერი ხაზი)', meaning: 'მაქსიმალური ნავაჭრი მოცულობის ფასი — სამართლიანი წონასწორობა.' },
        { color: '#38bdf8', label: 'Value Area (VAH / VAL)', meaning: 'დიაპაზონი, სადაც მოცულობის 70% გაიცვალა.' },
        { color: '#94a3b8', label: 'Low Volume Node (LVN)', meaning: 'თითქმის ცარიელი ზონა, სადაც ფასი ძალიან სწრაფად გაივლის.' }
      ],
      bullish: '🟢 ასხლეტა VAL-დან ან POC-დან ზემოთ.',
      bearish: '🔴 უარყოფა VAH-დან და დაბრუნება Value Area-ში.',
      warning: '⚠️ VPVR დინამიურია — იცვლება იმის მიხედვით, თუ რა დიაპაზონს უყურებთ ჩარტზე (Visible Range).',
      formula: 'Volume Distribution across Price Buckets → POC (Max Vol) & 70% Value Area.',
      paramsGuide: [{ name: 'Visible Range', desc: 'ჩართვა/გამორთვა ჩარტის ზუმის მიხედვით.' }],
      bestTimeframes: 'ყველა (15m–1D)',
      bestCombo: 'ANCHORED_VWAP + LIQUIDITY_MAP',
      style: 'Auction Market Theory',
      diagramKind: 'vpvr_ob'
    }),

    g('ind-ob-walls', 'obWalls', '🧱 Live Orderbook Bid/Ask Whale Walls', 'overlay', 'Live Depth Map', {
      summary: 'პირდაპირ ფასის ჩარტზე ხატავს Binance/Bybit-ის ცოცხალი Orderbook-ის უმსხვილეს Bid და Ask კედლებს.',
      concept: 'ხედავთ რეალურ დროში, სად დგანან მსხვილი ლიმიტ-მყიდველები (Bid Walls) და გამყიდველები (Ask Walls).',
      visualAnatomy: [
        { color: '#10b981', label: 'მწვანე ზოლები (Bid Walls)', meaning: 'მსხვილი ყიდვის ლიმიტ-ორდერები მიმდინარე ფასის ქვემოთ.' },
        { color: '#ef4444', label: 'წითელი ზოლები (Ask Walls)', meaning: 'მსხვილი გაყიდვის ლიმიტ-ორდერები ზემოთ.' }
      ],
      bullish: '🟢 ძლიერი Bid კედლის შენარჩუნება და Ask კედლების „შეჭმა“ (Absorption).',
      bearish: '🔴 Ask კედლის ჩამოწევა და Bid კედლის გაქრობა (Spoofing).',
      warning: '⚠️ ლიმიტ ორდერები შეიძლება გაუქმდეს შეხებამდე (Spoofing) — დაადასტურეთ CVD Absorption-ით.',
      formula: 'Live Depth Aggregation → Whale Threshold Filtering.',
      paramsGuide: [{ name: 'Whale Filter', desc: 'სიღრმის ტაბში შეგიძლიათ იხილოთ სრული დონეები.' }],
      bestTimeframes: '1m / 5m / 15m / 1h',
      bestCombo: 'CVD_ABSORPTION + VPVR',
      style: 'Order Flow / Scalping',
      diagramKind: 'vpvr_ob'
    }),

    g('ind-halving-profit', 'HALVING_PROFIT', 'Bitcoin Halving Cycle Profit', 'custom', '4-Year Cycle Window', {
      summary: 'ბიტკოინის ჰალვინგების თარიღებზე დაფუძნებული დროითი ზონები: DCA დაგროვების და Profit-Taking ფანჯრები.',
      concept: 'ისტორიულად BTC აღწევს ციკლის პიკს ჰალვინგიდან ~40–80 კვირაში, ხოლო საუკეთესო დაგროვების ფანჯარა იწყება ~135-ე კვირას (ან Bear ფსკერზე).',
      visualAnatomy: [
        { color: '#10b981', label: 'მწვანე ზონა (Profit Window)', meaning: 'პოსტ-ჰალვინგური 40–80 კვირის ისტორიული მოგების ფიქსაციის (Profit-Taking) ფანჯარა.' },
        { color: '#f59e0b', label: 'ყვითელი/ქარვისფერი ზონა (DCA Window)', meaning: 'დაგროვების (DCA Accumulation) ფანჯარა ჰალვინგიდან ~135+ კვირაში / ბულ ციკლის წინ.' }
      ],
      bullish: '🟢 ფასის შესვლა ყვითელ DCA დაგროვების დროით ზონაში.',
      bearish: '🔴 ფასის ყოფნა მწვანე 40–80 კვირის Profit-Taking ფანჯარაში მაღალ RSI-სთან ერთად.',
      warning: '⚠️ ეს არის დროითი კომპასი კრიპტო ციკლებისთვის (მხოლოდ BTC/კრიპტო, მაღალ TF-ზე).',
      formula: 'Days/Weeks Since Official BTC Halving Events (2012, 2016, 2020, 2024).',
      paramsGuide: [
        { name: 'Profit Start/End Weeks', desc: 'გაყიდვის ფანჯარა (40–80 კვირა ჰალვინგის შემდეგ).' },
        { name: 'DCA Weeks', desc: 'დაგროვების დაწყების კვირა (135).' }
      ],
      bestTimeframes: '1D / 1W / 1M',
      bestCombo: 'BTC_LTH_INFLATION + GAUSSIAN',
      style: '4-Year Halving Cycle',
      diagramKind: 'btc_cycle'
    }),

    // ==================== 4. OSCILLATORS & CUSTOM SUB-PANES ====================
    g('ind-rsi', 'RSI', 'RSI (14) — Relative Strength Index', 'oscillator', 'Momentum Classic', {
      summary: 'ზომავს ბოლო აღმავალი და დაღმავალი სანთლების ძალას 0–100 შკალაზე (>70 Overbought / <30 Oversold).',
      concept: 'უაილდერის კლასიკური ოსცილატორი: აჩვენებს არის თუ არა ბაზარი მოკლევადიანად გადახურებული ან გადაყიდული, და რაც მთავარია — დივერგენციებს.',
      visualAnatomy: [
        { color: '#f7931a', label: 'ნარინჯისფერი RSI ხაზი', meaning: '0–100 შკალა; 50 ხაზი არის ხარულ/დათვური იმპულსის ბარიერი.' },
        { color: '#ef4444 / #10b981', label: '70 (OB) & 30 (OS) დონეები', meaning: '70+ = გადახურება; 30- = გადაყიდვა.' }
      ],
      bullish: '🟢 RSI ჩადის 30-ზე ქვემოთ და ბრუნდება ზემოთ, ან ქმნის Bullish Divergence-ს.',
      bearish: '🔴 RSI ადის 70+ ზონაში და ტეხს 70-ს ქვემოთ, ან ქმნის Bearish Divergence-ს.',
      warning: '⚠️ ძლიერ Bull ტრენდში RSI შეიძლება 40–50-დან ასხლეტდეს და არ ჩავიდეს 30-მდე; Bear ტრენდში პირიქით.',
      formula: 'RSI = 100 - 100 / (1 + AvgGain(14) / AvgLoss(14)).',
      paramsGuide: [
        { name: 'Length (14)', desc: 'გამოთვლის პერიოდი.' },
        { name: 'Overbought / Oversold', desc: 'ზედა და ქვედა ზღვრები (70 / 30 ან 80 / 20).' }
      ],
      bestTimeframes: '15m / 1h / 4h / 1D',
      bestCombo: 'BB + EMA 21/50 + MACD',
      style: 'Momentum & Divergence',
      diagramKind: 'oscillator_ob_os'
    }),

    g('ind-stoch', 'STOCH', 'Stochastic Oscillator (14, 3, 3)', 'oscillator', 'Oscillator', {
      summary: 'ადარებს დახურვის ფასს ბოლო 14 სანთლის High–Low დიაპაზონთან (80 OB / 20 OS).',
      concept: 'აღმავალ ტრენდში ფასი იხურება მაქსიმუმთან ახლოს, დაღმავალში — მინიმუმთან. %K და %D ხაზების გადაკვეთა იძლევა სწრაფ შებრუნების სიგნალებს.',
      visualAnatomy: [
        { color: '#38bdf8', label: '%K (სწრაფი)', meaning: 'ფასის პოზიცია დიაპაზონში.' },
        { color: '#f59e0b', label: '%D (სიგნალი)', meaning: '%K-ს გლუვი საშუალო.' }
      ],
      bullish: '🟢 %K კვეთს %D-ს ზემოთ 20-ზე დაბალ ზონაში.',
      bearish: '🔴 %K კვეთს %D-ს ქვემოთ 80-ზე მაღალ ზონაში.',
      warning: '⚠️ ტრენდულ ბაზარში 80-ის ზემოთ დიდხანს რჩება — გამოიყენეთ მხოლოდ ტრენდის მიმართულებით.',
      formula: '%K = (Close - LowestLow(14)) / (HighestHigh(14) - LowestLow(14)) × 100.',
      paramsGuide: [{ name: 'Period / Smooth K / Smooth D', desc: 'ნაგულისხმევი 14, 3, 3.' }],
      bestTimeframes: '5m / 15m / 1h / 4h',
      bestCombo: 'EMA 50 + Support/Resistance',
      style: 'Range Swing',
      diagramKind: 'oscillator_ob_os'
    }),

    g('ind-stoch-rsi', 'STOCH_RSI', 'Stochastic RSI (14, 14, 3, 3)', 'oscillator', 'Sensitive Momentum', {
      summary: 'RSI-ზე დადებული Stochastic — უფრო მგრძნობიარე ოსცილატორი ზუსტი Pullback შესვლებისთვის.',
      concept: 'ჩვეულებრივი RSI იშვიათად ეხება 30/70-ს ძლიერ ტრენდში. StochRSI გიჩვენებთ RSI-ის მიკრო-ციკლებს (0–100) და იდეალურად იჭერს ტრენდში Pullback-ის დასრულებას.',
      visualAnatomy: [
        { color: '#38bdf8', label: 'K ხაზი & D ხაზი', meaning: '20-ის ქვემოთ გადაყიდულია, 80-ის ზემოთ გადახურებული.' }
      ],
      bullish: '🟢 K კვეთს D-ს ზემოთ ≤ 20 ზონიდან აღმავალ ტრენდში.',
      bearish: '🔴 K კვეთს D-ს ქვემოთ ≥ 80 ზონიდან.',
      warning: '⚠️ ძალიან სწრაფია — ყოველთვის დაადასტურეთ ძირითადი ტრენდით (EMA 50/200).',
      formula: 'Stoch(RSI(14), 14, 3, 3).',
      paramsGuide: [{ name: 'RSI Period / Stoch Period / Smooth', desc: 'ნაგულისხმევი 14, 14, 3, 3.' }],
      bestTimeframes: '15m / 1h / 4h',
      bestCombo: 'Gaussian Channel + EMA 21',
      style: 'Pullback Timing',
      diagramKind: 'oscillator_ob_os'
    }),

    g('ind-kdj', 'KDJ', 'KDJ Indicator (9, 3 — @iamaltcoin / bcwsma)', 'oscillator', 'Precision Reversal', {
      summary: 'აზიურ და კრიპტო ბაზრებზე პოპულარული Stochastic-ის გაფართოება მგრძნობიარე J-ხაზით.',
      concept: 'K და D ხაზებს ემატება J = 3K - 2D, რომელიც სწრაფად რეაგირებს იმპულსზე და აჭარბებს 100-ს ან ჩადის 0-ზე ქვემოთ ექსტრემალურ მომენტებში.',
      visualAnatomy: [
        { color: '#f97316', label: 'K ხაზი (ნარინჯისფერი)', meaning: 'ძირითადი სწრაფი ხაზი.' },
        { color: '#84cc16', label: 'D ხაზი (მწვანე)', meaning: 'საშუალო სიგნალის ხაზი.' },
        { color: '#d946ef', label: 'J ხაზი (იასამნისფერი)', meaning: 'J > D და J < 0/20 ამობრუნება = სწრაფი BUY.' }
      ],
      bullish: '🟢 J კვეთს K და D-ს ზემოთ 0–20 ზონაში (Golden KDJ Cross).',
      bearish: '🔴 J ჩამოდის D-ზე ქვემოთ 80–100+ ზონიდან.',
      warning: '⚠️ J ხაზი სწრაფად მოძრაობს (შეიძლება გასცდეს 0..100 დიაპაზონს) — შეუხამეთ მთავარ დონეებს.',
      formula: 'RSV = Stochastic(9) | K,D = bcwsma(RSV, 3) | J = 3K - 2D.',
      paramsGuide: [
        { name: 'Period (9) / Signal (3)', desc: 'სვინგის სიგრძე და გასწორება.' },
        { name: 'OB / OS', desc: 'ზღვრული დონეები (80 / 20).' }
      ],
      bestTimeframes: '15m / 1h / 4h',
      bestCombo: 'VPVR + EMA 21',
      style: 'Crypto / Equity Swing',
      diagramKind: 'oscillator_ob_os'
    }),

    g('ind-macd', 'MACD', 'MACD (12, 26, 9) — Moving Average Convergence Divergence', 'oscillator', 'Momentum & Histogram', {
      summary: 'ზომავს 12 და 26 EMA-ს დაშორებას და ჰისტოგრამის იმპულსს — კლასიკური ტრენდ-იმპულსის ინდიკატორი.',
      concept: 'ჰისტოგრამა გვიჩვენებს იმპულსის აჩქარებას ან შენელებას; ხაზების გადაკვეთა 0-ოვან ხაზთან გვაძლევს ტრენდის დადასტურებას.',
      visualAnatomy: [
        { color: '#38bdf8', label: 'MACD Line (12-26)', meaning: 'იმპულსის მთავარი ხაზი.' },
        { color: '#f59e0b', label: 'Signal Line (9)', meaning: 'გადაკვეთის სიგნალის ხაზი.' },
        { color: '#10b981 / #ef4444', label: 'Histogram', meaning: 'ხაზებს შორის სხვაობა — ფერის გაბაცება ნიშნავს იმპულსის შესუსტებას.' }
      ],
      bullish: '🟢 MACD კვეთს Signal-ს ზემოთ (განსაკუთრებით 0-ის ქვემოთ) + ჰისტოგრამის დივერგენცია.',
      bearish: '🔴 MACD კვეთს Signal-ს ქვემოთ ან 0-ს ქვემოთ ჩასვლა.',
      warning: '⚠️ ჩამორჩება მოულოდნელ V-ფორმის შებრუნებებს.',
      formula: 'MACD = EMA(12) - EMA(26) | Signal = EMA(MACD, 9) | Hist = MACD - Signal.',
      paramsGuide: [{ name: 'Fast / Slow / Signal', desc: 'სტანდარტი: 12, 26, 9.' }],
      bestTimeframes: '1h / 4h / 1D / 1W',
      bestCombo: 'RSI + EMA 50/200',
      style: 'Momentum & Trend Confirmation',
      diagramKind: 'macd_momentum'
    }),

    g('ind-cci', 'CCI', 'CCI (20) — Commodity Channel Index', 'oscillator', 'Cyclical Extremes', {
      summary: 'ზომავს ფასის სტატისტიკურ გადახრას საშუალოდან (+100/-100 ზონები).',
      concept: 'დონალდ ლამბერტის ინდიკატორი: +100-ზე ასვლა ხშირად ძლიერი აღმავალი ტრენდის დასაწყისია, ხოლო +200/-200 — ექსტრემალური ამოწურვა.',
      visualAnatomy: [{ color: '#38bdf8', label: 'CCI ხაზი (±100)', meaning: '0 = საშუალო; >+100 = ძლიერი Bull; <-100 = ძლიერი Bear.' }],
      bullish: '🟢 -100-დან ზემოთ ამობრუნება ან 0-ის ზემოთ გარღვევა.',
      bearish: '🔴 +100-დან ქვემოთ ჩამოტეხვა.',
      warning: '⚠️ შეუზღუდავი შკალაა (+300 / -300-მდეც ადის ძლიერ სპაიკებზე).',
      formula: '(TypicalPrice - SMA(20)) / (0.015 × MeanDeviation).',
      paramsGuide: [{ name: 'Length', desc: 'ნაგულისხმევი 20.' }],
      bestTimeframes: '15m / 1h / 4h',
      bestCombo: 'EMA 50 + Stochastic',
      style: 'Cyclical Breakouts',
      diagramKind: 'oscillator_ob_os'
    }),

    g('ind-williams-r', 'WILLIAMS_R', 'Williams %R (14)', 'oscillator', 'Fast OB/OS', {
      summary: 'ზომავს დახურვის ფასს 14-ბარიანი მაქსიმუმიდან ქვემოთ (-100..0 შკალა; -20 OB, -80 OS).',
      concept: 'ლარი უილიამსის მგრძნობიარე ოსცილატორი: აჩვენებს მყიდველების ან გამყიდველების დაღლას ფასის შებრუნებამდე ცოტა ხნით ადრე.',
      visualAnatomy: [{ color: '#a855f7', label: '%R (-100..0)', meaning: '-20..0 = გადახურებული; -100..-80 = გადაყიდული.' }],
      bullish: '🟢 -80-ის ქვემოდან ზემოთ გამოსვლა.',
      bearish: '🔴 -20-ის ზემოდან ქვემოთ ჩამოსვლა.',
      warning: '⚠️ ხშირად დროზე ადრე რეაგირებს — დაელოდეთ სანთლის დახურვას.',
      formula: '%R = (HighestHigh(14) - Close) / (HighestHigh(14) - LowestLow(14)) × -100.',
      paramsGuide: [{ name: 'Length', desc: 'ნაგულისხმევი 14.' }],
      bestTimeframes: '15m / 1h / 4h',
      bestCombo: 'EMA 20 + SuperTrend',
      style: 'Fast Timing',
      diagramKind: 'oscillator_ob_os'
    }),

    g('ind-adx', 'ADX', 'ADX (14) — Average Directional Index', 'oscillator', 'Trend Strength (No Direction)', {
      summary: 'ზომავს ტრენდის **ძალას** (და არა მიმართულებას): <20 = ფლეტი; >25 = ძლიერი ტრენდი.',
      concept: 'უაილდერის ADX გვიცავს „ფლეტ ბაზარში“ ტრენდ-ინდიკატორების გამოყენებისგან. DI+ და DI- გვიჩვენებს ვინ მართავს ტრენდს.',
      visualAnatomy: [
        { color: '#f59e0b', label: 'ADX ხაზი', meaning: '0–20 სუსტი/ფლეტი; 25–50 ძლიერი ტრენდი; >50 ექსტრემალური ტრენდი.' },
        { color: '#10b981 / #ef4444', label: '+DI / -DI', meaning: '+DI > -DI = Bull; -DI > +DI = Bear.' }
      ],
      bullish: '🟢 ADX ადის 20–25-ზე ზემოთ, როცა +DI > -DI.',
      bearish: '🔴 ADX იზრდება 25+-ზე, როცა -DI > +DI.',
      warning: '⚠️ კლებადი ADX ნიშნავს, რომ ტრენდი სუსტდება და იწყება კონსოლიდაცია (მიუხედავად იმისა, Bull არის თუ Bear).',
      formula: 'Smoothed DX = 100 × |+DI - -DI| / (+DI + -DI).',
      paramsGuide: [{ name: 'Length', desc: 'ნაგულისხმევი 14.' }],
      bestTimeframes: '15m / 1h / 4h / 1D',
      bestCombo: 'SuperTrend / EMA Cross',
      style: 'Trend Regime Filter',
      diagramKind: 'moat_score'
    }),

    g('ind-atr', 'ATR', 'ATR (14) — Average True Range', 'oscillator', 'Volatility & Stop Sizing', {
      summary: 'ზომავს ბაზრის საშუალო ვოლატილობას (ფასის რყევის დიაპაზონს თითო სანთელში) Stop-Loss-ის გამოსათვლელად.',
      concept: 'პროფესიონალური რისკ-მენეჯმენტის საფუძველი: სტოპი დგება 1.5×–2.0× ATR-ზე, რომ შემთხვევითმა ხმაურმა არ გამოგაგდოთ.',
      visualAnatomy: [{ color: '#38bdf8', label: 'ATR ხაზი', meaning: 'მაღალი ATR = მაღალი ვოლატილობა; დაბალი ATR = სიწყნარე / შეკუმშვა.' }],
      bullish: '🟢 გამოიყენება პოზიციის ზომის და Stop/TP დისტანციის დასათვლელად Strategy Tester-შიც.',
      bearish: '🔴 ძალიან დაბალი ATR ხშირად წინ უსწრებს დიდ მოძრაობას (Breakout).',
      warning: '⚠️ ATR არ აჩვენებს მიმართულებას (მხოლოდ დიაპაზონის ზომას).',
      formula: 'ATR = RMA(Max(H-L, |H-PrevC|, |L-PrevC|), 14).',
      paramsGuide: [{ name: 'Length', desc: 'ნაგულისხმევი 14.' }],
      bestTimeframes: 'ყველა (15m–1D)',
      bestCombo: 'Strategy Tester ATR Stop/TP',
      style: 'Risk & Position Sizing',
      diagramKind: 'squeeze'
    }),

    g('ind-mfi', 'MFI', 'MFI (14) — Money Flow Index (Volume RSI)', 'oscillator', 'Volume-Weighted RSI', {
      summary: 'RSI, რომელიც ფასთან ერთად ითვალისწინებს მოცულობასაც (0–100; >80 OB / <20 OS).',
      concept: 'იმიტომ უწოდებენ „Volume-Weighted RSI“-ს, რომ აჩვენებს რეალურად შედის თუ გადის ფული, ანუ მსხვილი მოცულობითი დივერგენცია უფრო სანდოა ვიდრე მარტო ფასის RSI.',
      visualAnatomy: [{ color: '#10b981', label: 'MFI (20–80)', meaning: '80+ = კაპიტალის გადატვირთვა; 20- = კაპიტალის გადაყიდვა.' }],
      bullish: '🟢 MFI ≤ 20-დან ამობრუნება ან Bullish Divergence ფსკერზე.',
      bearish: '🔴 MFI ≥ 80-დან ჩამოსვლა ან Bearish Divergence პიკზე.',
      warning: '⚠️ საჭიროებს რეალურ Volume მონაცემებს (ფორექსზე ნაკლებად ზუსტია, კრიპტოზე/აქციებზე — იდეალური).',
      formula: 'MoneyFlow = HLC3 × Volume | Ratio = PositiveMF / NegativeMF.',
      paramsGuide: [{ name: 'Length', desc: 'ნაგულისხმევი 14.' }],
      bestTimeframes: '1h / 4h / 1D',
      bestCombo: 'RSI + OBV',
      style: 'Smart Money Flow',
      diagramKind: 'oscillator_ob_os'
    }),

    g('ind-ao', 'AO', 'Awesome Oscillator (Bill Williams)', 'oscillator', 'Momentum Histogram', {
      summary: 'ბილ უილიამსის იმპულსის ჰისტოგრამა — SMA(5, HL2) მინუს SMA(34, HL2).',
      concept: 'მარტივი ვიზუალური ჰისტოგრამა: მწვანე სვეტები 0-ის ზემოთ აჩვენებს აჩქარებულ აღმავალ ძალას; Twin Peaks და Saucer სეტაპები კლასიკური პატერნებია.',
      visualAnatomy: [
        { color: '#10b981 / #ef4444', label: 'AO Bars', meaning: 'მწვანე = მიმდინარე ბარი წინაზე მაღალია; წითელი = დაბალი.' }
      ],
      bullish: '🟢 0-ოვანი ხაზის გადაკვეთა ზემოთ ან Twin Peaks 0-ის ქვემოთ.',
      bearish: '🔴 0-ოვანი ხაზის გადაკვეთა ქვემოთ.',
      warning: '⚠️ კარგად იფილტრება Alligator / EMA-სთან ერთად.',
      formula: 'SMA(HL2, 5) - SMA(HL2, 34).',
      paramsGuide: [],
      bestTimeframes: '1h / 4h / 1D',
      bestCombo: 'Ichimoku / SuperTrend',
      style: 'Momentum Waves',
      diagramKind: 'macd_momentum'
    }),

    g('ind-cmf', 'CMF', 'CMF (20) — Chaikin Money Flow', 'oscillator', 'Accumulation / Distribution', {
      summary: 'ზომავს აკუმულაციასა და დისტრიბუციას (-1..+1): იხურება თუ არა სანთლები მაქსიმუმთან მაღალ მოცულობაზე.',
      concept: 'თუ ფასი ყოველდღე სუსტდება დღის განმავლობაში, მაგრამ მაღალი მოცულობით იხურება სანთლის ზედა მესამედში, CMF იზრდება — ეს ფარული ინსტიტუციური დაგროვებაა.',
      visualAnatomy: [{ color: '#10b981', label: 'CMF (-1..+1)', meaning: '> +0.05..+0.20 = დაგროვება; < -0.05 = განაწილება/გაყიდვა.' }],
      bullish: '🟢 CMF > 0 და მზარდი, ფასის გარღვევასთან ერთად.',
      bearish: '🔴 CMF ჩადის 0-ზე ქვემოთ (და განსაკუთრებით Bearish Divergence-ზე).',
      warning: '⚠️ მოერიდეთ სანთლის უცნაური გეპების დროს (აქციების გახსნაზე).',
      formula: 'MF Multiplier = ((C - L) - (H - C)) / (H - L) | CMF = Σ(MFM×Vol, 20) / Σ(Vol, 20).',
      paramsGuide: [{ name: 'Length', desc: 'ნაგულისხმევი 20.' }],
      bestTimeframes: '1h / 4h / 1D',
      bestCombo: 'VPVR + Buffett Value',
      style: 'Institutional Accumulation',
      diagramKind: 'volume_flow'
    }),

    g('ind-obv', 'OBV', 'OBV — On-Balance Volume', 'oscillator', 'Cumulative Volume', {
      summary: 'კუმულატიური მოცულობა — უმატებს Volume-ს მწვანე დახურვაზე და აკლებს წითელ დახურვაზე.',
      concept: 'ჯოზეფ გრანვილის თეორიით, მოცულობა უსწრებს ფასს. თუ ფასი ფლეტშია, ხოლო OBV ახალ მაქსიმუმებს წერს — მოსალოდნელია ზემოთ აფეთქება.',
      visualAnatomy: [{ color: '#38bdf8', label: 'OBV Line', meaning: 'აბსოლუტურ რიცხვზე მეტად მისი დახრილობა და ახალი პიკებია მნიშვნელოვანი.' }],
      bullish: '🟢 OBV არღვევს თავის წინა მაქსიმუმს ფასზე ადრე (Bullish Divergence).',
      bearish: '🔴 ფასი აკეთებს ახალ პიკს, მაგრამ OBV ვერ აჰყვება (Distribution).',
      warning: '⚠️ აბსოლუტურ რიცხვს აზრი არ აქვს (დამოკიდებულია ჩარტის დასაწყისზე) — შეხედეთ მხოლოდ ტრენდს.',
      formula: 'OBV[i] = OBV[i-1] ± Volume[i].',
      paramsGuide: [],
      bestTimeframes: '1h / 4h / 1D',
      bestCombo: 'BTC_OBV_TREND + Breakout Channels',
      style: 'Volume Leading Indicator',
      diagramKind: 'volume_flow'
    }),

    g('ind-cvd-absorption', 'CVD_ABSORPTION', '🐋 CVD & Whale Absorption', 'oscillator', 'Order Flow Delta', {
      summary: 'ზომავს აგრესიული მყიდველებისა და გამყიდველების წმინდა დელტას (Cumulative Volume Delta) + ფარულ შთანთქმას.',
      concept: 'როცა მარკეტ-გამყიდველები აწვებიან (უარყოფითი დელტა), მაგრამ ფასი აღარ ეცემა — ვიღაც დიდი მოთამაშე (Whale) ლიმიტ-ორდერებით შთანთქავს მთელ გაყიდვებს (Absorption) და ბაზარი ტრიალდება.',
      visualAnatomy: [
        { color: '#10b981 / #ef4444', label: 'CVD ხაზი & EMA', meaning: 'აგრესიული დელტას ტრენდი.' },
        { color: '#38bdf8', label: 'Absorption მარკერები', meaning: 'დიდი მოცულობა პატარა სანთლით (ლიმიტ-კედლის შთანთქმა).' }
      ],
      bullish: '🟢 Bullish Absorption (დიდი გაყიდვები უშედეგოდ ეცემა ფსკერს) + CVD-ს ზემოთ შემობრუნება.',
      bearish: '🔴 Bearish Absorption (მყიდველებს კედელი აჩერებს) + CVD-ს ჩამოშლა.',
      warning: '⚠️ იდეალურია მაღალმოცულობიან ინსტრუმენტებზე (BTC, ETH, NVDA, TSLA, SPY).',
      formula: 'Approx Bar Delta = Volume × (Close - Open) / (High - Low) + Wick Absorption Ratio.',
      paramsGuide: [
        { name: 'EMA Length', desc: 'CVD სასიგნალო საშუალოს პერიოდი (20).' },
        { name: 'Show On Main Chart', desc: 'შთანთქმის ნიშნების გადატანა ფასის ჩარტზე.' }
      ],
      bestTimeframes: '5m / 15m / 1h / 4h',
      bestCombo: 'LIQUIDITY_MAP + Orderbook Walls',
      style: 'Order Flow & Whale Tracking',
      diagramKind: 'volume_flow'
    }),

    g('ind-vol-squeeze', 'VOL_SQUEEZE', '💥 Volatility Squeeze + OI Breakout', 'oscillator', 'Explosion Radar', {
      summary: 'აფიქსირებს ფასის ექსტრემალურ შეკუმშვას (BB < Keltner) და გაშვების მომენტს მყისიერი Breakout-ისთვის.',
      concept: 'ბაზრები მუდმივად მონაცვლეობს დაბალ ვოლატილობას (შეკუმშვა) და მაღალ ვოლატილობას (აფეთქება) შორის. წითელი წერტილები ნიშნავს ზამბარის დაჭიმვას; მწვანეზე გადასვლა — გასროლას.',
      visualAnatomy: [
        { color: '#ef4444', label: 'წითელი წერტილები (Squeeze ON)', meaning: 'ვოლატილობა შეკუმშულია — ემზადება დიდი მოძრაობა.' },
        { color: '#10b981', label: 'მწვანე წერტილი (Fired!)', meaning: 'შეკუმშვა გათავისუფლდა — ჰისტოგრამის მიმართულებით იმპულსი დაიწყო.' }
      ],
      bullish: '🟢 Squeeze-ის გაშვება დადებითი (ზემოთ მიმართული) იმპულსის ჰისტოგრამით.',
      bearish: '🔴 Squeeze-ის გაშვება უარყოფითი (ქვემოთ მიმართული) ჰისტოგრამით.',
      warning: '⚠️ არ ივაჭროთ სანამ წითელი წერტილები გრძელდება (Chop) — დაელოდეთ გაშვების (Fired) პირველ ბარს!',
      formula: 'BB(20, 2.0) Inside KC(20, 1.5) → Linear Regression Momentum Breakout.',
      paramsGuide: [
        { name: 'Length / BB Mult / KC Mult', desc: 'შეკუმშვის მგრძნობელობა (20, 2.0, 1.5).' }
      ],
      bestTimeframes: '15m / 1h / 4h / 1D',
      bestCombo: 'OPEN_INTEREST + SMC_PRO',
      style: 'Volatility Breakout',
      diagramKind: 'squeeze'
    }),

    g('ind-mc-b', 'MC_B', '🌊 Market Cipher B (WaveTrend + Money Flow)', 'oscillator', 'Market Cipher Core', {
      summary: 'ლეგენდარული WaveTrend ოსცილატორი (WT1/WT2), Green/Red Anchor Dots და ფერადი Money Flow ღრუბელი.',
      concept: 'Market Cipher B-ს ფუძეა მომავალი შებრუნების ადრეული დანახვა: როცა Money Flow წითელიდან მწვანეში გადადის და ქვედა ზონაში (-53) ჩნდება დიდი მწვანე წერტილი — იწყება დიდი აღმავალი ტალღა.',
      visualAnatomy: [
        { color: '#38bdf8', label: 'WT1 / WT2 (ლურჯი ტალღები)', meaning: 'იმპულსის ტალღები; +53/+60 OB, -53/-60 OS.' },
        { color: '#10b981 / #ef4444', label: 'Money Flow Wave (ფონის ღრუბელი)', meaning: 'მწვანე = ფული შემოდის; წითელი = ფული გადის.' },
        { color: '#22c55e', label: '🟢 Green Dot / 🔴 Red Dot', meaning: 'WT1×WT2 გადაკვეთა გადაყიდულ/გადახურებულ ზონაში (ან მთავარ ჩარტზეც).' }
      ],
      bullish: '🟢 Green Dot -53 ზონის ქვემოთ (Anchor & Trigger Wave) + Money Flow-ს მწვანეში გადახრა.',
      bearish: '🔴 Red Dot +53 ზონის ზემოთ + Money Flow-ს დავიწროება/გაწითლება.',
      warning: '⚠️ ყველაზე ძლიერი სიგნალია „Anchor + Trigger“ (დიდი წერტილი ქვემოთ + მეორე უფრო მაღალი მწვანე წერტილი).',
      formula: 'WaveTrend(9, 12, 4) + RSI+MFI Money Flow Cloud.',
      paramsGuide: [
        { name: 'WT Channel / Avg / MA', desc: 'WaveTrend პერიოდები (9 / 12 / 4).' },
        { name: 'OB / OS Level (+53 / -53)', desc: 'ექსტრემალური ზონების დონეები.' }
      ],
      bestTimeframes: '15m / 1h / 4h / 1D',
      bestCombo: 'MC_A + MC_SR + MC_DBSI',
      style: 'Wave Momentum & Reversals',
      diagramKind: 'market_cipher'
    }),

    g('ind-volume', 'volume', '📊 Volume (ნავაჭრი მოცულობა)', 'oscillator', 'Truth Serum', {
      summary: 'აჩვენებს თითოეულ სანთელში ნავაჭრ რეალურ მოცულობას — ფასის მოძრაობის უმთავრეს დასტურს.',
      concept: 'ფასი შეიძლება გაყალბდეს დაბალ მოცულობაზე, მაგრამ მოცულობა აჩვენებს სად შემოვიდნენ მსხვილი მოთამაშეები. გარღვევა მაღალი Volume-ით ნამდვილია, დაბალი Volume-ით — ხშირად ხაფანგი.',
      visualAnatomy: [
        { color: '#10b981 / #ef4444', label: 'Volume Bars', meaning: 'მწვანე = ზრდის სანთლის მოცულობა; წითელი = კლების.' }
      ],
      bullish: '🟢 წინააღმდეგობის გარღვევა 1.5x–2x+ საშუალოზე მაღალი მწვანე მოცულობით.',
      bearish: '🔴 კლების სანთელი უზარმაზარი მოცულობით Support-ის ჩატეხვისას.',
      warning: '⚠️ გაზრდილი სპაიკი დიდ ვარდნაზე შეიძლება კაპიტულაცია იყოს (Selling Climax) — შეამოწმეთ ქვედა ფითილი.',
      formula: 'Bar Base/Quote Traded Volume.',
      paramsGuide: [],
      bestTimeframes: 'ყველა',
      bestCombo: 'SMC_PRO + Price Action',
      style: 'Universal Confirmation',
      diagramKind: 'volume_flow'
    }),

    g('ind-funding-rate', 'FUNDING_RATE', '💸 Futures Funding Rate (8h Perpetual)', 'oscillator', 'Derivatives Sentiment', {
      summary: 'აჩვენებს Perpetual ფიუჩერსების საპროცენტო განაკვეთს — Long-ები უხდიან Short-ებს თუ პირიქით.',
      concept: 'როცა მთელი ბაზარი ზედმეტად Long-შია (მაღალი დადებითი Funding > +0.05%), ბირჟებს უჩნდებათ სტიმული გაწმინდონ Long-ები ქვემოთ. უარყოფითი Funding ხშირად Short Squeeze-ს უსწრებს წინ.',
      visualAnatomy: [{ color: '#f59e0b', label: 'Funding Rate %', meaning: '>0.03%..0.05% = Long გადატვირთვა; <0% = Short გადატვირთვა.' }],
      bullish: '🟢 უარყოფითი Funding Rate (Short-ები იხდიან) Support ზონაში → Short Squeeze-ის პოტენციალი.',
      bearish: '🔴 ძალიან მაღალი დადებითი Funding (+0.05%+) ეიფორიულ პიკზე → Long Squeeze რისკი.',
      warning: '⚠️ სპოტ და აქციების გრაფიკებზე ეს მონაცემი რელევანტური არ არის (მხოლოდ Crypto Perpetuals).',
      formula: '8h Binance Perpetual Funding Rate History (%).',
      paramsGuide: [],
      bestTimeframes: '1h / 4h / 1D',
      bestCombo: 'OPEN_INTEREST + LS_RATIO + LIQUIDITY_MAP',
      style: 'Derivatives Contrarian',
      diagramKind: 'derivatives'
    }),

    g('ind-open-interest', 'OPEN_INTEREST', '📈 Futures Open Interest (OI)', 'oscillator', 'Leverage Positioning', {
      summary: 'ფიუჩერსებზე გახსნილი აქტიური კონტრაქტების ჯამური ღირებულება — ზომავს ახალი ფულის/ლევერიჯის შემოსვლას.',
      concept: 'ფასი იზრდება + OI იზრდება = ჯანსაღი ახალი ფული შემოდის; ფასი იზრდება + OI ეცემა = მხოლოდ Short-ები იხურება (სუსტი რალი).',
      visualAnatomy: [{ color: '#06b6d4', label: 'OI Curve', meaning: 'მზარდი OI ზრდის ვოლატილობისა და ლევერიჯის დაგროვებას.' }],
      bullish: '🟢 OI იზრდება ფასის გატეხვასთან ერთად, ან OI ჩამოიწმინდა (-15% Flush) ფსკერზე.',
      bearish: '🔴 OI რეკორდულ პიკზეა ფასის შენელებისას → მოსალოდნელია მკვეთრი გაწმენდა.',
      warning: '⚠️ ძალიან მაღალი OI ყოველთვის ნიშნავს მკვეთრი მოძრაობის (Squeeze) რისკს.',
      formula: 'Total Open Derivatives Contracts (Binance Futures API).',
      paramsGuide: [{ name: 'Color', desc: 'ხაზის ფერი.' }],
      bestTimeframes: '15m / 1h / 4h',
      bestCombo: 'FUNDING_RATE + VOL_SQUEEZE',
      style: 'Leverage & Breakout',
      diagramKind: 'derivatives'
    }),

    g('ind-ls-ratio', 'LS_RATIO', '⚖️ Futures Long / Short Account Ratio', 'oscillator', 'Retail Contrarian', {
      summary: 'ბირჟაზე ანგარიშების თანაფარდობა, რომლებიც დგანან Long-ში vs Short-ში (Smart Contrarian სიგნალი).',
      concept: 'როცა Retail ანგარიშების 75%+ ერთ მხარეს დგას (მაგ. Long-ში ვარდნის დროს), ბაზარი ხშირად აგრძელებს საპირისპირო მხარეს მათ ლიკვიდაციამდე.',
      visualAnatomy: [{ color: '#a855f7', label: 'L/S Ratio', meaning: '>2.0 = Retail ზედმეტად Long-შია; <0.8 = Retail ზედმეტად Short-შია.' }],
      bullish: '🟢 Ratio ძალიან დაბალია (< 0.85) — ბევრია Short პოზიცია.',
      bearish: '🔴 Ratio ექსტრემალურად მაღალია (> 2.2) — ბრბო ზედმეტად ოპტიმისტურ Long-შია.',
      warning: '⚠️ გამოიყენეთ Contrarian ინდიკატორად Funding და OI-სთან ერთად.',
      formula: 'Global Long Accounts % / Short Accounts %.',
      paramsGuide: [],
      bestTimeframes: '1h / 4h / 1D',
      bestCombo: 'FUNDING_RATE + OPEN_INTEREST',
      style: 'Crowd Contrarian',
      diagramKind: 'derivatives'
    }),

    g('ind-adapt-efv', 'ADAPT_EFV', 'Adaptive EFV (Energy-Frequency-Vibration)', 'custom', 'Tesla Resonance', {
      summary: 'კომბინირებული ოსცილატორი: აერთიანებს „ენერგიას“ (RSI/ROC), „სიხშირეს“ და „ვიბრაციას“ (Stochastic) ადაპტურ შკალაზე.',
      concept: 'თესლას 3 პრინციპზე დაფუძნებული სიგნალის გენერატორი: როცა იმპულსი, ფასის ცვლილების ტემპი და სტოქასტური ვიბრაცია ერთ წერტილში იყრის თავს, ქმნის სუფთა ტალღებს.',
      visualAnatomy: [{ color: '#38bdf8', label: 'EFV Oscillator (0–100)', meaning: '30-ის ქვემოთ გადაყიდულია; 70-ის ზემოთ — გადახურებული.' }],
      bullish: '🟢 30-ზე ქვემოდან ასვლა და საშუალო ხაზის გადაკვეთა.',
      bearish: '🔴 70-ზე ზემოდან ჩამოტეხვა.',
      warning: '⚠️ პარამეტრებში შეგიძლიათ აირჩიოთ Energy და Vibration წყაროების კომბინაცია.',
      formula: 'Weighted Composite(Energy(RSI/MFI), Frequency(ROC), Vibration(Stoch)).',
      paramsGuide: [
        { name: 'Length / Short / Long', desc: 'ტალღის გასწორების პერიოდები.' },
        { name: 'Energy & Vibration Type', desc: 'კომპონენტების წყაროების არჩევა.' }
      ],
      bestTimeframes: '1h / 4h / 1D',
      bestCombo: 'Gaussian Channel + VPVR',
      style: 'Cycle Oscillator',
      diagramKind: 'oscillator_ob_os'
    }),

    g('ind-fractal-harmonic', 'FRACTAL_HARMONIC', 'Fractal Harmonic Indicator', 'custom', 'Multi-Harmonic', {
      summary: 'აერთიანებს სწრაფ/ნელ MACD-ს, RSI-სა და CCI-ს ჰარმონიულ ტალღაში მკვეთრი შებრუნების პიკებისთვის.',
      concept: 'ფრაქტალური მიდგომა ამოწმებს ერთდროულად ტრენდის სიჩქარესა და ოსცილატორულ გადახრას (+1.5 / -1.5 ზღვრები).',
      visualAnatomy: [{ color: '#a855f7', label: 'Harmonic Wave (-1.5 .. +1.5)', meaning: 'ზღვრებს გარეთ გადასვლა აჩვენებს ფრაქტალურ პიკს/ფსკერს.' }],
      bullish: '🟢 -1.5 ზონიდან სიგნალის ხაზის ზემოთ გადაკვეთა.',
      bearish: '🔴 +1.5 ზონიდან ქვემოთ გადაკვეთა.',
      warning: '⚠️ დაადასტურეთ ფასის სტრუქტურით (Pivot High/Low).',
      formula: 'Normalized Composite of MACD(5,20,9) + RSI(14) + CCI(20).',
      paramsGuide: [{ name: 'Fast/Slow/Signal/RSI/CCI', desc: 'ჰარმონიული კომპონენტების პერიოდები.' }],
      bestTimeframes: '1h / 4h',
      bestCombo: 'EMA 50 + Pivots',
      style: 'Harmonic Swing',
      diagramKind: 'macd_momentum'
    }),

    g('ind-boiling-point', 'BOILING_POINT', 'Enhanced Bitcoin Boiling Point', 'custom', 'Bull Ignition Radar', {
      summary: 'სინთეზური კრიპტო-ინდიკატორი — ზომავს კონსოლიდაციის ხანგრძლივობას, BTC დომინაციას და „დუღილის წერტილს“ რალის წინ.',
      concept: 'ხანგრძლივი დაგროვების შემდეგ წნევა კრიტიკულ წერტილამდე იწევს (80+ = Boiling Point Breakout; <25 = ცივი დაგროვება).',
      visualAnatomy: [{ color: '#f59e0b', label: 'Boiling Point (0–100)', meaning: '25-ზე ქვემოთ დაგროვებაა; 80+ პიკური გახურება.' }],
      bullish: '🟢 25-ის ქვემოდან მზარდი იმპულსით ამოსვლა.',
      bearish: '🔴 80-ის ზემოთ გადახურებიდან ჩამოტეხვა.',
      warning: '⚠️ ძირითადად გათვლილია BTC და მსხვილი კრიპტო აქტივების დღიურ/კვირეულ ტალღებზე.',
      formula: 'Accumulation Pressure Index + Momentum Velocity + Dominance Weight.',
      paramsGuide: [
        { name: 'Min Accumulation Days (240)', desc: 'დაგროვების საბაზისო ფანჯარა.' },
        { name: 'BTC Dominance %', desc: 'მაკრო ბიტკოინ-დომინაციის წონა.' }
      ],
      bestTimeframes: '1D / 1W',
      bestCombo: 'BTC_LTH_INFLATION + GAUSSIAN',
      style: 'Crypto Macro Cycle',
      diagramKind: 'btc_cycle'
    }),

    g('ind-btc-confluence', 'BTC_CONFLUENCE', 'BTC Confluence (7-Factor Oscillator)', 'custom', 'Multi-Factor Score', {
      summary: '7 ტექნიკური ფაქტორის (RSI, Stoch, MACD, MAs, Volume...) ერთიანი 0–100 კონფლუენციის ინდექსი.',
      concept: 'იმის ნაცვლად, რომ 7 სხვადასხვა პანელი გახსნათ, ერთ ხაზში აერთიანებს ყველა ძირითად ოსცილატორსა და ტრენდ-ფილტრს.',
      visualAnatomy: [{ color: '#38bdf8', label: 'Confluence (0–100)', meaning: '≤25 გადაყიდული კონსენსუსი; ≥75 გადახურებული კონსენსუსი.' }],
      bullish: '🟢 ≤25 ზონიდან ზემოთ შემობრუნება (ყველა ფაქტორი ერთხმად იაფია).',
      bearish: '🔴 ≥75 ზონიდან ქვემოთ დაშვება.',
      warning: '⚠️ კონსენსუსის ზონაში შესვლისას ყოველთვის დაელოდეთ ხაზის შემობრუნებას.',
      formula: 'Normalized Weighted Average of 7 Technical Signals (0..100).',
      paramsGuide: [{ name: 'RSI/Stoch/OB/OS', desc: 'ძირითადი ფაქტორების პარამეტრები და ზღვრები (75 / 25).' }],
      bestTimeframes: '4h / 1D / 1W',
      bestCombo: 'APEX_CYCLE + VPVR',
      style: 'Multi-Factor Timing',
      diagramKind: 'oscillator_ob_os'
    }),

    g('ind-btc-confluence-pi', 'BTC_CONFLUENCE_PI', 'BTC Confluence + Pi Cycle 2', 'custom', 'Cycle Top + Confluence', {
      summary: '7-ფაქტორიან კონფლუენციას უმატებს Pi Cycle Top-ის ლოგიკას (111 SMA vs 2×350 SMA) ბაზრის მწვერვალების ამოსაცნობად.',
      concept: 'Pi Cycle Top ისტორიულად ბიტკოინის ციკლის პიკებს 3 დღის სიზუსტით იჭერდა. ეს ინდიკატორი აერთიანებს მაკრო პიკის სიგნალს კონფლუენციასთან.',
      visualAnatomy: [{ color: '#ef4444', label: 'Pi Cycle / 80+ OB', meaning: 'მაკრო ეიფორიისა და პიკის გაფრთხილება.' }],
      bullish: '🟢 ≤20 ღრმა დაგროვების ზონიდან ამობრუნება.',
      bearish: '🔴 ≥80 გადახურება + Pi Cycle გაფრთხილება.',
      warning: '⚠️ გათვლილია კვირეულ/დღიურ მაკრო კრიპტო ციკლებზე.',
      formula: 'Confluence Score + 111/350 SMA Ratio Proximity.',
      paramsGuide: [{ name: 'OB/OS & Weekly Scaling', desc: 'ზღვრები (80/20) და კვირეული მასშტაბირება.' }],
      bestTimeframes: '1D / 1W',
      bestCombo: 'HALVING_PROFIT + BTC_LTH_INFLATION',
      style: 'Macro Cycle Top/Bottom',
      diagramKind: 'btc_cycle'
    }),

    g('ind-global-liquidity', 'GLOBAL_LIQUIDITY', 'Global Liquidity Index for Crypto [Synthetic Proxy]', 'custom', 'Liquidity Impulse', {
      summary: 'SYNTHETIC PROXY: ალგორითმული პროქსი მოდელი, რომელიც ჩარტის ფასის 90-ბარიან დინამიკასა და 4-წლიან სინუსოიდალურ ციკლზე აფასებს პირობით ლიკვიდურობის იმპულსს (0–100).',
      concept: 'ბიტკოინი და რისკ-აქტივები მგრძნობიარეა ლიკვიდურობის ცვლილების მიმართ. შენიშვნა: ეს ინდიკატორი არ იტვირთავს გარე ფედერალურ ბალანსს — ის აგებს დეტერმინისტულ ალგორითმულ პროქსის.',
      visualAnatomy: [{ color: '#10b981', label: 'Liquidity Index (20–80)', meaning: 'მზარდი პროქსი ინდექსი = ექსპანსიური ციკლის ფაზა.' }],
      bullish: '🟢 20-ზე ქვემოდან ამობრუნება ან 50-ის ზემოთ გარღვევა.',
      bearish: '🔴 80-ის ზემოდან ჩამოტეხვა (პროქსი ლიკვიდურობის შეკუმშვა).',
      warning: '⚠️ SYNTHETIC PROXY: ეფუძნება ფასის რელატიურ მასშტაბირებასა და ციკლურ ტალღას (არა რეალურ CB ბალანსს). მაღალ TF-ზე (1D/1W) გამოიყენეთ მხოლოდ ორიენტირად.',
      formula: 'ROC & SMA Algorithmic Cycle Proxy Score (0..100).',
      paramsGuide: [{ name: 'SMA / ROC Length', desc: 'საშუალოს და ტემპის პერიოდები (14 / 14).' }],
      bestTimeframes: '1D / 1W',
      bestCombo: 'GLOBAL_M2 + GAUSSIAN',
      style: 'Liquidity Macro (Proxy)',
      diagramKind: 'btc_cycle'
    }),

    g('ind-global-m2', 'GLOBAL_M2', 'Global M2 Money Supply (10 SMA) [Synthetic Proxy]', 'custom', 'Monetary Proxy', {
      summary: 'SYNTHETIC PROXY: გლობალური ფულის მასის (M2) დეტერმინისტული ალგორითმული პროქსი-ტრაექტორია 10-პერიოდიანი SMA-ით.',
      concept: 'ასახავს 2017 წლიდან მოყოლებულ სინთეზურ M2 მაკრო-ექსპანსიას/შეკუმშვას და 10-პერიოდიანი SMA-ის კვეთას. შენიშვნა: არ წარმოადგენს ცენტრალური ბანკების ცოცხალ FRED API სერიას.',
      visualAnatomy: [{ color: '#38bdf8', label: 'M2 Proxy & 10 SMA', meaning: '100-ის ზემოთ = პირობითი ექსპანსია; <95 = შეკუმშვა.' }],
      bullish: '🟢 M2 პროქსი კვეთს თავის 10 SMA-ს ზემოთ.',
      bearish: '🔴 M2 პროქსი ჩამოდის 10 SMA-სა და 100-ის ქვემოთ.',
      warning: '⚠️ SYNTHETIC PROXY: სინთეზური დროითი პროქსი მრუდი (არ იყენებს გარე ცენტრალური ბანკის API-ს). რეალური მაკროსთვის იხილეთ Macro Buffett Indicator.',
      formula: 'Deterministic Time-Indexed M2 Proxy Oscillator with 10-Period SMA.',
      paramsGuide: [{ name: 'M2 SMA Period', desc: 'ნაგულისხმევი 10.' }],
      bestTimeframes: '1D / 1W / 1M',
      bestCombo: 'MACRO_BUFFETT + BTC_CONFLUENCE',
      style: 'Monetary Macro',
      diagramKind: 'macro_buffett'
    }),

    g('ind-uvov', 'UVOV', 'Undervalued-Overvalued (UV-OV)', 'custom', 'Statistical Fair Band', {
      summary: 'Z-Score სტატისტიკური ინდიკატორი (0–100): ზომავს რამდენად გადაიხარა ფასი თავისი SMA(20)-დან.',
      concept: 'მარტივი და სუფთა საშუალოზე დაბრუნების (Mean Reversion) ოსცილატორი: <30 Undervalued (იაფი), >70 Overvalued (ძვირი).',
      visualAnatomy: [{ color: '#a855f7', label: 'UV-OV (0–100)', meaning: '30-ის ქვემოთ იაფია; 70-ის ზემოთ ძვირია.' }],
      bullish: '🟢 ≤30 ზონაში შესვლა და ამობრუნება.',
      bearish: '🔴 ≥70 ზონიდან ჩამოსვლა.',
      warning: '⚠️ ძლიერი ტრენდის დროს შეუხამეთ SuperTrend-ს.',
      formula: 'Normalized Z-Score Distance from SMA(20) Mapped to 0..100.',
      paramsGuide: [{ name: 'Length / OB / OS', desc: 'ნაგულისხმევი 20, 70, 30.' }],
      bestTimeframes: '1h / 4h / 1D',
      bestCombo: 'Bollinger Bands + SuperTrend',
      style: 'Mean Reversion',
      diagramKind: 'oscillator_ob_os'
    }),

    g('ind-sentiment-extreme', 'SENTIMENT_EXTREME', '🩸 Bloodbath & Tattoo Sentiment Index', 'custom', 'Extreme Contrarian', {
      summary: 'კონტრარიანული პანიკისა და ეიფორიის ინდექსი: იჭერს „სისხლისღვრას“ (Bloodbath BUY ≤ 15) და „ტატუს ეიფორიას“ (Tattoo SELL ≥ 85).',
      concept: 'უორენ ბაფეტის წესი („იყიდე როცა ყველას ეშინია, გაყიდე როცა ყველა ხარბია“) მათემატიკურად: აერთიანებს RSI-ს, ფასის დაშორებას, მოცულობის კაპიტულაციას და სანთლის ფითილს (Wick Confirm).',
      visualAnatomy: [
        { color: '#10b981', label: '🩸 Bloodbath Buy (≤ 15)', meaning: 'მასობრივი პანიკა და კაპიტულაცია — ფსკერის ყიდვის ზონა.' },
        { color: '#ef4444', label: '💀 Tattoo Euphoria Sell (≥ 85)', meaning: 'მაქსიმალური სიხარბე — მოგების დაფიქსირების ზონა.' }
      ],
      bullish: '🟢 ქულა ≤ 15 ქვედა ფითილითა და მოცულობით (Bloodbath Buy).',
      bearish: '🔴 ქულა ≥ 85 გადაჭიმულ მწვერვალზე (Tattoo Sell).',
      warning: '⚠️ „Wick Confirm“ ფილტრი ჩართული დატოვეთ, რომ ვარდნის შუაგულში ნაადრევად არ იყიდოთ.',
      formula: 'Price Stress + RSI Extremes + Volume Climax + Wick Rejection Score (0..100).',
      paramsGuide: [
        { name: 'Bloodbath ≤ / Tattoo ≥', desc: 'ექსტრემუმის ზღვრები (15 / 85).' },
        { name: 'Wick Confirm', desc: 'ითხოვს რეალურ უარყოფის ფითილს სიგნალის დასადასტურებლად.' }
      ],
      bestTimeframes: '1h / 4h / 1D',
      bestCombo: 'LIQUIDITY_MAP + BUFFETT_VALUE',
      style: 'Panic/Euphoria Contrarian',
      diagramKind: 'oscillator_ob_os'
    }),

    g('ind-btc-lth-inflation', 'BTC_LTH_INFLATION', '💎 BTC Long-Term Holder Market Inflation', 'custom', 'On-Chain Glassnode', {
      summary: 'Glassnode-ის სტილის ონ-ჩეინ მეტრიკა: ზომავს LTH-ები (გრძელვადიანი მფლობელები) აგროვებენ თუ ყიდიან მონეტებს მაინინგის ინფლაციასთან შედარებით.',
      concept: 'როცა LTH მარაგი იზრდება უფრო სწრაფად ვიდრე ახალი BTC იმაინინგება (წმინდა ინფლაცია < 0% — დეფლაცია), ბაზარზე იქმნება Supply Squeeze და იწყება ბულ მარკეტი. როცა ძველი მფლობელები ყიდიან ნომინალურ ინფლაციაზე მეტს — ეს განაწილების (Top) ფაზაა.',
      visualAnatomy: [
        { color: '#f97316', label: 'LTH Market Inflation Rate (%)', meaning: '< 0% (მწვანე ზონა) = LTH აკუმულაცია / დეფლაცია; > Nominal = დისტრიბუცია.' },
        { color: '#38bdf8', label: 'Nominal Inflation Baseline', meaning: 'ბიტკოინის ახალი გამოშვების წლიური განაკვეთი (~0.85%).' }
      ],
      bullish: '🟢 LTH Inflation ჩადის 0%-ზე ქვემოთ (Net Deflation — მონეტები იკეტება ცივ საფულეებში).',
      bearish: '🔴 LTH Inflation მკვეთრად ადის Nominal ხაზის ზემოთ (> +2%..+5% Distribution).',
      warning: '⚠️ სუფთა ონ-ჩეინ მაკრო ინდიკატორია ბიტკოინისთვის (1D / 3D / 1W).',
      formula: 'LTH Net Supply Change Rate vs BTC Issuance Nominal Inflation Rate (% Annualized).',
      paramsGuide: [
        { name: 'Smooth Days (365)', desc: 'LTH პოზიციის გასწორების ფანჯარა.' },
        { name: 'Nominal SMA (7)', desc: 'ნომინალური ინფლაციის საბაზისო ხაზი.' }
      ],
      bestTimeframes: '1D / 3D / 1W',
      bestCombo: 'HALVING_PROFIT + GAUSSIAN',
      style: 'On-Chain Supply Dynamics',
      diagramKind: 'btc_cycle'
    }),

    // ==================== 5. MULTI-TIMEFRAME INDICATORS ====================
    g('ind-mtf-ema', 'MTF_EMA', '⏱️ MTF EMA (Higher Timeframe EMA)', 'mtf', 'Multi-Timeframe', {
      summary: 'ხატავს ავტომატურად ერთი საფეხურით მაღალი ტაიმფრეიმის EMA(50)-ს მიმდინარე დაბალი TF-ის გრაფიკზე.',
      concept: 'მაგალითად, თუ უყურებთ 15m გრაფიკს, ჩარტზე ხედავთ 1h-ის EMA 50-ს — არასდროს ივაჭრებთ უფროსი ტრენდის წინააღმდეგ.',
      visualAnatomy: [{ color: '#f59e0b', label: 'MTF EMA ხაზი (საფეხუროვანი/გლუვი)', meaning: 'უფროსი ტაიმფრეიმის მთავარი დინამიური საყრდენი.' }],
      bullish: '🟢 ფასი იმყოფება MTF EMA-ს ზემოთ — ეძებეთ მხოლოდ Long სეტაპები.',
      bearish: '🔴 ფასი MTF EMA-ს ქვემოთ — Short პრიორიტეტი.',
      warning: '⚠️ უმაღლესი ტაიმფრეიმის მონაცემები იტვირთება ავტომატურად ფონურ რეჟიმში.',
      formula: 'HigherTF_EMA(Close, 50) Aligned to Current Chart Timestamps.',
      paramsGuide: [{ name: 'Period (50)', desc: 'EMA პერიოდი უფროს TF-ზე.' }],
      bestTimeframes: '5m / 15m / 1h / 4h',
      bestCombo: 'MTF_RSI + SMC_PRO',
      style: 'Top-Down Confluence',
      diagramKind: 'ma_trend'
    }),

    g('ind-mtf-rsi', 'MTF_RSI', '⏱️ MTF RSI (Higher Timeframe RSI)', 'mtf', 'Multi-Timeframe', {
      summary: 'გვიჩვენებს უფროსი ტაიმფრეიმის RSI(14)-ს მიმდინარე ჩარტის ქვედა პანელში.',
      concept: 'როცა 15m RSI გადაყიდულია (25), მაგრამ 4h MTF RSI ჯერ კიდევ ძლიერ 60-ზეა — კორექცია ხანმოკლეა და ტრენდი გაგრძელდება.',
      visualAnatomy: [{ color: '#a78bfa', label: 'MTF RSI ხაზი (30–70)', meaning: 'უფროსი TF-ის იმპულსის მდგომარეობა.' }],
      bullish: '🟢 ორივე — ლოკალური და MTF RSI — ამოდის გადაყიდული (<30) ზონიდან.',
      bearish: '🔴 MTF RSI 70+-ზეა, ხოლო ლოკალური ჩარტი აჩვენებს სისუსტეს.',
      warning: '⚠️ დაადასტურეთ MTF ტაიმფრეიმის სანთლის დახურვა.',
      formula: 'HigherTF_RSI(Close, 14) Aligned Causally Without Look-Ahead.',
      paramsGuide: [{ name: 'Period / OB / OS', desc: 'ნაგულისხმევი 14, 70, 30.' }],
      bestTimeframes: '5m / 15m / 1h',
      bestCombo: 'MTF_EMA + Local RSI',
      style: 'Top-Down Momentum',
      diagramKind: 'oscillator_ob_os'
    }),

    // Fallback for custom user Pine/JS scripts
    g('ind-custom-script', 'CUSTOM', '📜 Custom Pine / JS Script', 'custom', 'Script Studio', {
      summary: 'თქვენი საკუთარი Pine/JavaScript სკრიპტი, შექმნილი Script Studio-ში — მუშაობს იზოლირებულ Web Worker-ში.',
      concept: 'შეგიძლიათ დაწეროთ ნებისმიერი ინდიკატორი ან სტრატეგია `ta.ema`, `ta.rsi`, `plot`, `plotshape` და `alertcondition` ფუნქციებით.',
      visualAnatomy: [{ color: '#38bdf8', label: 'Custom Plots / Shapes', meaning: 'სკრიპტის მიერ განსაზღვრული ხაზები და სიგნალები.' }],
      bullish: '🟢 განისაზღვრება სკრიპტის `plotshape` / `alertcondition` ლოგიკით.',
      bearish: '🔴 განისაზღვრება სკრიპტის გაყიდვის ლოგიკით.',
      warning: '⚠️ პარამეტრების რედაქტირება ხდება Script Studio რედაქტორიდან.',
      formula: 'User-Defined Indicator Sandbox Script.',
      paramsGuide: [],
      bestTimeframes: 'მომხმარებლის არჩევანი',
      bestCombo: 'Strategy Tester Custom Script Mode',
      style: 'Custom Algorithmic',
      diagramKind: 'macd_momentum'
    })
  ];

  const BY_ID = new Map();
  const BY_TYPE = new Map();
  for (const item of GUIDES) {
    if (item.id) BY_ID.set(String(item.id).toLowerCase(), item);
    if (item.type && !BY_TYPE.has(String(item.type).toUpperCase())) {
      BY_TYPE.set(String(item.type).toUpperCase(), item);
    }
  }

  function resolveGuide(input) {
    if (!input) return GUIDES[0];
    if (typeof input === 'object') {
      const mId = input.mappingId ? String(input.mappingId).toLowerCase() : '';
      if (mId && BY_ID.has(mId)) return BY_ID.get(mId);
      const idLow = input.id ? String(input.id).toLowerCase() : '';
      if (idLow && BY_ID.has(idLow)) return BY_ID.get(idLow);
      const tUp = input.type ? String(input.type).toUpperCase() : '';
      if (tUp === 'EMA' && input.params?.length) {
        const cand = BY_ID.get(`ind-ema-${input.params.length}`);
        if (cand) return cand;
      }
      if (tUp === 'SMA' && input.params?.length) {
        const cand = BY_ID.get(`ind-sma-${input.params.length}`);
        if (cand) return cand;
      }
      if (tUp && BY_TYPE.has(tUp)) return BY_TYPE.get(tUp);
      return BY_TYPE.get('CUSTOM');
    }
    const s = String(input).trim();
    const low = s.toLowerCase();
    if (BY_ID.has(low)) return BY_ID.get(low);
    const up = s.toUpperCase();
    if (BY_TYPE.has(up)) return BY_TYPE.get(up);
    // Fuzzy fallback
    return GUIDES.find(gItem => gItem.title.toLowerCase().includes(low)) || GUIDES[0];
  }

  function getCatalogGuides() {
    return GUIDES.filter(item => item.id !== 'ind-custom-script');
  }

  function renderDiagramSvg(kind) {
    const W = 360, H = 128;
    const grid = `<line x1="16" y1="32" x2="344" y2="32" stroke="rgba(148,163,184,0.12)" stroke-dasharray="3 3"/><line x1="16" y1="64" x2="344" y2="64" stroke="rgba(148,163,184,0.12)" stroke-dasharray="3 3"/><line x1="16" y1="96" x2="344" y2="96" stroke="rgba(148,163,184,0.12)" stroke-dasharray="3 3"/>`;

    const diagrams = {
      buffett_value: `
        <rect x="16" y="14" width="328" height="22" rx="4" fill="rgba(239,68,68,0.12)"/>
        <rect x="16" y="84" width="328" height="30" rx="4" fill="rgba(16,185,129,0.14)"/>
        <line x1="16" y1="36" x2="344" y2="32" stroke="#ef4444" stroke-width="1.5" stroke-dasharray="4 3"/>
        <line x1="16" y1="62" x2="344" y2="56" stroke="#f59e0b" stroke-width="2" stroke-dasharray="5 3"/>
        <line x1="16" y1="84" x2="344" y2="78" stroke="#10b981" stroke-width="1.8" stroke-dasharray="4 3"/>
        <polyline points="20,66 65,78 105,102 145,88 205,46 255,22 300,30 340,42" fill="none" stroke="#e2e8f0" stroke-width="2.2" stroke-linejoin="round"/>
        <circle cx="105" cy="102" r="5" fill="#10b981"/><text x="113" y="106" fill="#10b981" font-size="10" font-weight="700">MOS BUY (-25%)</text>
        <circle cx="255" cy="22" r="5" fill="#ef4444"/><text x="200" y="16" fill="#ef4444" font-size="10" font-weight="700">TRIM (+35%)</text>
        <text x="275" y="53" fill="#f59e0b" font-size="9" font-weight="700">Fair Value</text>
      `,
      valuation_multiples: `
        <polygon points="16,32 344,28 344,94 16,98" fill="rgba(56,189,248,0.09)"/>
        <line x1="16" y1="64" x2="344" y2="62" stroke="#94a3b8" stroke-width="1.5" stroke-dasharray="4 4"/>
        <line x1="16" y1="32" x2="344" y2="28" stroke="#ef4444" stroke-width="1.2" stroke-dasharray="3 3"/>
        <line x1="16" y1="98" x2="344" y2="94" stroke="#10b981" stroke-width="1.2" stroke-dasharray="3 3"/>
        <polyline points="20,68 70,58 115,104 165,70 220,24 275,54 335,66" fill="none" stroke="#38bdf8" stroke-width="2.2"/>
        <circle cx="115" cy="104" r="4.5" fill="#10b981"/><text x="122" y="112" fill="#10b981" font-size="9.5" font-weight="700">-1σ/-2σ იაფია</text>
        <circle cx="220" cy="24" r="4.5" fill="#ef4444"/><text x="228" y="25" fill="#ef4444" font-size="9.5" font-weight="700">+1.5σ ძვირია</text>
      `,
      moat_score: `
        <line x1="16" y1="36" x2="344" y2="36" stroke="#10b981" stroke-width="1.3" stroke-dasharray="4 3"/>
        <line x1="16" y1="88" x2="344" y2="88" stroke="#ef4444" stroke-width="1.3" stroke-dasharray="4 3"/>
        <polyline points="20,96 75,92 120,62 175,30 245,24 300,32 340,26" fill="none" stroke="#10b981" stroke-width="2.4"/>
        <polyline points="20,86 120,76 245,54 340,48" fill="none" stroke="#38bdf8" stroke-width="1.6" stroke-dasharray="2 2"/>
        <circle cx="175" cy="30" r="4.5" fill="#10b981"/><text x="182" y="25" fill="#10b981" font-size="9.5" font-weight="700">Wide Moat ≥70 (F-Score 8/9)</text>
        <text x="24" y="102" fill="#ef4444" font-size="9">Weak Moat &lt;40</text>
      `,
      macro_buffett: `
        <rect x="16" y="12" width="328" height="28" rx="3" fill="rgba(239,68,68,0.12)"/>
        <rect x="16" y="88" width="328" height="28" rx="3" fill="rgba(16,185,129,0.12)"/>
        <line x1="16" y1="74" x2="344" y2="54" stroke="#38bdf8" stroke-width="1.6" stroke-dasharray="4 3"/>
        <polyline points="20,104 70,84 125,94 185,48 245,22 290,46 338,20" fill="none" stroke="#f59e0b" stroke-width="2.3"/>
        <text x="24" y="26" fill="#ef4444" font-size="9.5" font-weight="700">Bubble Zone (&gt;145% MktCap/GDP)</text>
        <text x="24" y="108" fill="#10b981" font-size="9.5" font-weight="700">Undervalued (&lt;85%)</text>
      `,
      ma_trend: `
        <polyline points="20,98 85,84 150,72 215,58 280,42 340,28" fill="none" stroke="#f59e0b" stroke-width="2.2"/>
        <polyline points="20,92 65,64 95,78 145,42 175,65 230,28 265,44 338,16" fill="none" stroke="#e2e8f0" stroke-width="2"/>
        <circle cx="95" cy="78" r="4.5" fill="#10b981"/><circle cx="175" cy="65" r="4.5" fill="#10b981"/>
        <text x="102" y="92" fill="#10b981" font-size="9.5" font-weight="700">Dynamic Pullback Bounce</text>
      `,
      ma_cross: `
        <polyline points="20,96 105,88 180,68 260,44 340,26" fill="none" stroke="#a855f7" stroke-width="2.2"/>
        <polyline points="20,108 90,82 145,54 220,30 300,48 340,62" fill="none" stroke="#38bdf8" stroke-width="2.2"/>
        <circle cx="122" cy="76" r="5" fill="#10b981"/><text x="130" y="79" fill="#10b981" font-size="9.5" font-weight="700">Golden Cross (BUY)</text>
        <circle cx="282" cy="40" r="5" fill="#ef4444"/><text x="235" y="22" fill="#ef4444" font-size="9.5" font-weight="700">Death Cross (SELL)</text>
      `,
      channel_bands: `
        <path d="M16,44 Q120,28 220,20 T344,18 L344,68 Q220,68 120,86 T16,96 Z" fill="rgba(56,189,248,0.10)"/>
        <path d="M16,44 Q120,28 220,20 T344,18" fill="none" stroke="#38bdf8" stroke-width="1.5"/>
        <path d="M16,70 Q120,57 220,44 T344,43" fill="none" stroke="#f59e0b" stroke-width="1.4" stroke-dasharray="4 3"/>
        <path d="M16,96 Q120,86 220,68 T344,68" fill="none" stroke="#38bdf8" stroke-width="1.5"/>
        <polyline points="24,84 72,90 120,34 172,72 230,22 288,58 338,24" fill="none" stroke="#e2e8f0" stroke-width="2"/>
        <circle cx="72" cy="90" r="4" fill="#10b981"/><circle cx="230" cy="22" r="4" fill="#ef4444"/>
      `,
      supertrend: `
        <polyline points="20,104 95,92 145,86" fill="none" stroke="#ef4444" stroke-width="2.2"/>
        <polyline points="145,86 155,78 235,62 340,36" fill="none" stroke="#10b981" stroke-width="2.5"/>
        <polyline points="20,88 70,96 120,76 160,54 220,44 285,22 340,18" fill="none" stroke="#e2e8f0" stroke-width="2"/>
        <circle cx="145" cy="86" r="5" fill="#10b981"/><text x="152" y="102" fill="#10b981" font-size="9.5" font-weight="700">Trend Flip → BUY &amp; Trail Stop</text>
      `,
      ichimoku: `
        <path d="M20,96 C90,94 140,68 200,58 C260,48 300,32 344,24 L344,58 C290,72 240,86 180,90 C120,94 70,112 20,110 Z" fill="rgba(16,185,129,0.22)" stroke="#10b981" stroke-width="1.2"/>
        <polyline points="20,104 80,82 145,56 210,42 290,22 340,16" fill="none" stroke="#e2e8f0" stroke-width="2"/>
        <text x="218" y="64" fill="#10b981" font-size="9.5" font-weight="700">Kumo Cloud Support</text>
      `,
      smc_pro: `
        <rect x="28" y="78" width="130" height="24" rx="2" fill="rgba(16,185,129,0.22)" stroke="#10b981" stroke-width="1"/>
        <text x="34" y="94" fill="#10b981" font-size="9" font-weight="700">Bullish Order Block / FVG</text>
        <line x1="70" y1="42" x2="210" y2="42" stroke="#38bdf8" stroke-width="1.4" stroke-dasharray="4 3"/>
        <text x="118" y="37" fill="#38bdf8" font-size="9" font-weight="700">BOS (Break of Structure)</text>
        <polyline points="20,76 70,42 105,64 145,86 195,52 245,24 335,16" fill="none" stroke="#e2e8f0" stroke-width="2"/>
        <circle cx="145" cy="86" r="4.5" fill="#10b981"/>
      `,
      liquidity_map: `
        <rect x="18" y="18" width="324" height="12" rx="2" fill="rgba(239,68,68,0.28)"/>
        <text x="24" y="27" fill="#fca5a5" font-size="8.5" font-weight="700">🔥 50x–100x Short Liquidation Magnet</text>
        <rect x="18" y="96" width="324" height="12" rx="2" fill="rgba(16,185,129,0.28)"/>
        <text x="24" y="105" fill="#6ee7b7" font-size="8.5" font-weight="700">🧲 Long Stop-Hunt &amp; Liq Pool</text>
        <polyline points="22,64 85,78 125,102 175,66 235,24 295,60 338,48" fill="none" stroke="#e2e8f0" stroke-width="2"/>
        <circle cx="125" cy="102" r="4" fill="#10b981"/><circle cx="235" cy="24" r="4" fill="#ef4444"/>
      `,
      ema21_div: `
        <polyline points="20,88 120,68 230,52 340,42" fill="none" stroke="#f59e0b" stroke-width="2"/>
        <polyline points="20,84 85,42 135,58 185,20 235,54 330,72" fill="none" stroke="#e2e8f0" stroke-width="2"/>
        <line x1="85" y1="42" x2="185" y2="20" stroke="#ef4444" stroke-width="1.4" stroke-dasharray="3 2"/>
        <circle cx="185" cy="20" r="5" fill="#ef4444"/><text x="193" y="22" fill="#ef4444" font-size="9.5" font-weight="700">SELL DIV (Extreme Stretch + Lower RSI)</text>
      `,
      mm_session: `
        <rect x="30" y="38" width="90" height="52" fill="rgba(56,189,248,0.14)" stroke="#38bdf8" stroke-dasharray="3 2"/>
        <text x="36" y="33" fill="#38bdf8" font-size="8.5" font-weight="700">Session Lock Range</text>
        <polyline points="32,68 60,42 95,86 120,62 155,98 188,68 250,24 335,18" fill="none" stroke="#e2e8f0" stroke-width="2"/>
        <circle cx="155" cy="98" r="4.5" fill="#ef4444"/><circle cx="188" cy="68" r="4.5" fill="#10b981"/>
        <text x="195" y="78" fill="#10b981" font-size="9" font-weight="700">Sweep Reclaim → 1R TP</text>
      `,
      oscillator_ob_os: `
        <rect x="16" y="14" width="328" height="22" fill="rgba(239,68,68,0.12)"/>
        <rect x="16" y="90" width="328" height="24" fill="rgba(16,185,129,0.12)"/>
        <line x1="16" y1="36" x2="344" y2="36" stroke="#ef4444" stroke-dasharray="4 3"/>
        <line x1="16" y1="90" x2="344" y2="90" stroke="#10b981" stroke-dasharray="4 3"/>
        <polyline points="20,62 65,104 125,54 185,22 250,70 300,98 340,68" fill="none" stroke="#f7931a" stroke-width="2.2"/>
        <circle cx="65" cy="104" r="4.5" fill="#10b981"/><text x="72" y="109" fill="#10b981" font-size="9" font-weight="700">Oversold BUY</text>
        <circle cx="185" cy="22" r="4.5" fill="#ef4444"/><text x="192" y="26" fill="#ef4444" font-size="9" font-weight="700">Overbought SELL</text>
      `,
      macd_momentum: `
        <line x1="16" y1="66" x2="344" y2="66" stroke="#64748b" stroke-width="1.2"/>
        <rect x="40" y="66" width="12" height="24" fill="rgba(239,68,68,0.5)"/>
        <rect x="65" y="66" width="12" height="14" fill="rgba(239,68,68,0.5)"/>
        <rect x="120" y="44" width="12" height="22" fill="rgba(16,185,129,0.6)"/>
        <rect x="150" y="28" width="12" height="38" fill="rgba(16,185,129,0.6)"/>
        <rect x="180" y="42" width="12" height="24" fill="rgba(16,185,129,0.4)"/>
        <polyline points="22,88 95,66 160,26 235,54 315,92" fill="none" stroke="#38bdf8" stroke-width="2"/>
        <polyline points="22,94 108,74 175,38 250,48 315,78" fill="none" stroke="#f59e0b" stroke-width="1.8"/>
        <circle cx="102" cy="70" r="4.5" fill="#10b981"/><text x="108" y="84" fill="#10b981" font-size="9" font-weight="700">Bullish Cross</text>
      `,
      volume_flow: `
        <polyline points="20,96 90,82 150,78 215,50 280,44 340,22" fill="none" stroke="#38bdf8" stroke-width="2.2"/>
        <rect x="195" y="84" width="14" height="30" fill="#10b981"/>
        <rect x="215" y="72" width="14" height="42" fill="#10b981"/>
        <rect x="235" y="92" width="14" height="22" fill="#ef4444"/>
        <text x="172" y="34" fill="#10b981" font-size="9.5" font-weight="700">High Volume Confirmation</text>
      `,
      squeeze: `
        <line x1="16" y1="68" x2="344" y2="68" stroke="#64748b"/>
        <circle cx="45" cy="68" r="3.5" fill="#ef4444"/><circle cx="70" cy="68" r="3.5" fill="#ef4444"/><circle cx="95" cy="68" r="3.5" fill="#ef4444"/><circle cx="120" cy="68" r="3.5" fill="#ef4444"/>
        <circle cx="145" cy="68" r="4.5" fill="#10b981"/>
        <rect x="145" y="42" width="14" height="26" fill="#10b981"/>
        <rect x="170" y="24" width="14" height="44" fill="#10b981"/>
        <rect x="195" y="34" width="14" height="34" fill="#10b981"/>
        <text x="35" y="90" fill="#ef4444" font-size="9">Squeeze ON (Compression)</text>
        <text x="155" y="18" fill="#10b981" font-size="9.5" font-weight="700">💥 Fired Breakout!</text>
      `,
      market_cipher: `
        <path d="M16,66 Q80,98 140,66 T280,66 L344,66 Z" fill="rgba(16,185,129,0.22)"/>
        <path d="M16,66 Q80,34 140,66" fill="rgba(239,68,68,0.20)"/>
        <polyline points="20,76 75,104 145,58 220,24 295,62 340,80" fill="none" stroke="#38bdf8" stroke-width="2.2"/>
        <circle cx="75" cy="104" r="5.5" fill="#22c55e" stroke="#fff" stroke-width="1.2"/>
        <circle cx="220" cy="24" r="5.5" fill="#ef4444" stroke="#fff" stroke-width="1.2"/>
        <text x="86" y="109" fill="#22c55e" font-size="9.5" font-weight="700">Green Dot + Money Flow</text>
      `,
      btc_cycle: `
        <rect x="16" y="76" width="328" height="38" fill="rgba(16,185,129,0.12)"/>
        <line x1="16" y1="76" x2="344" y2="76" stroke="#10b981" stroke-dasharray="4 3"/>
        <polyline points="20,94 85,102 150,74 220,38 280,22 338,44" fill="none" stroke="#f97316" stroke-width="2.3"/>
        <text x="24" y="108" fill="#10b981" font-size="9.5" font-weight="700">Accumulation / Net Deflation Zone</text>
        <text x="210" y="20" fill="#ef4444" font-size="9.5" font-weight="700">Cycle Distribution</text>
      `,
      derivatives: `
        <line x1="16" y1="64" x2="344" y2="64" stroke="#64748b" stroke-dasharray="3 3"/>
        <polyline points="20,66 80,88 135,96 205,46 275,20 338,54" fill="none" stroke="#f59e0b" stroke-width="2.2"/>
        <circle cx="135" cy="96" r="4.5" fill="#10b981"/><text x="142" y="100" fill="#10b981" font-size="9" font-weight="700">Negative Funding → Short Squeeze</text>
        <circle cx="275" cy="20" r="4.5" fill="#ef4444"/><text x="195" y="15" fill="#ef4444" font-size="9" font-weight="700">Crowded Longs Risk</text>
      `,
      vpvr_ob: `
        <rect x="260" y="20" width="84" height="10" fill="rgba(239,68,68,0.45)"/>
        <rect x="230" y="34" width="114" height="10" fill="rgba(56,189,248,0.35)"/>
        <rect x="190" y="56" width="154" height="12" fill="rgba(247,147,26,0.75)"/>
        <rect x="240" y="84" width="104" height="10" fill="rgba(16,185,129,0.45)"/>
        <line x1="16" y1="62" x2="344" y2="62" stroke="#f7931a" stroke-width="1.6" stroke-dasharray="4 3"/>
        <polyline points="20,88 70,58 115,64 165,36 200,60" fill="none" stroke="#e2e8f0" stroke-width="2"/>
        <text x="20" y="55" fill="#f7931a" font-size="9.5" font-weight="700">POC (Max Volume Magnet)</text>
      `
    };

    const body = diagrams[kind] || diagrams.ma_trend;
    return `<svg viewBox="0 0 ${W} ${H}" class="ind-guide-svg" role="img" aria-label="Indicator Setup Diagram">${grid}${body}</svg>`;
  }

  const OmniIndicatorGuides = {
    GUIDES,
    CATEGORY_LABELS,
    resolveGuide,
    getCatalogGuides,
    renderDiagramSvg
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = OmniIndicatorGuides;
  }
  if (root) {
    root.OmniIndicatorGuides = OmniIndicatorGuides;
  }
})(typeof window !== 'undefined' ? window : globalThis);
