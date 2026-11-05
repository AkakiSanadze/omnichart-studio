const assert = require('assert');

// --- Simulated browser environment for Node.js testing ---
let mockPrefersLight = false;
let mediaListeners = [];

const mockMatchMedia = (query) => {
  return {
    media: query,
    get matches() {
      if (query.includes('prefers-color-scheme: light')) return mockPrefersLight;
      if (query.includes('prefers-color-scheme: dark')) return !mockPrefersLight;
      return false;
    },
    addEventListener: (event, handler) => {
      if (event === 'change') mediaListeners.push(handler);
    },
    removeEventListener: (event, handler) => {
      mediaListeners = mediaListeners.filter(h => h !== handler);
    },
    addListener: (handler) => mediaListeners.push(handler),
    removeListener: (handler) => {
      mediaListeners = mediaListeners.filter(h => h !== handler);
    }
  };
};

global.window = {
  matchMedia: mockMatchMedia
};

// 1. Theme Metas & resolveTheme logic as implemented in app.js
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

console.log('--- Testing resolveTheme ---');
// Test dark mode system
mockPrefersLight = false;
assert.strictEqual(resolveTheme('auto'), 'dark', 'Auto should resolve to dark when system prefers dark');

// Test light mode system
mockPrefersLight = true;
assert.strictEqual(resolveTheme('auto'), 'light', 'Auto should resolve to light when system prefers light');

// Test explicit themes
assert.strictEqual(resolveTheme('light'), 'light');
assert.strictEqual(resolveTheme('dark'), 'dark');
assert.strictEqual(resolveTheme('oled'), 'oled');
assert.strictEqual(resolveTheme('cyberpunk'), 'cyberpunk');
assert.strictEqual(resolveTheme('bloomberg'), 'bloomberg');
assert.strictEqual(resolveTheme('emerald'), 'emerald');

// Test invalid theme fallback
assert.strictEqual(resolveTheme('non_existent_theme'), 'dark', 'Invalid theme should fall back to dark');
console.log('✓ resolveTheme tests passed');

// 2. ChartPane.THEMES auto getter test
console.log('--- Testing ChartPane.THEMES.auto getter ---');
const MockChartPane = {
  THEMES: {
    dark: { bgCanvas: '#0b0e14', bullCandle: '#10b981' },
    light: { bgCanvas: '#ffffff', bullCandle: '#089981' },
    oled: { bgCanvas: '#000000', bullCandle: '#00e676' },
    get auto() {
      const isLight = typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches;
      return isLight ? this.light : this.dark;
    }
  }
};

mockPrefersLight = false;
assert.strictEqual(MockChartPane.THEMES.auto.bgCanvas, '#0b0e14', 'ChartPane.THEMES.auto should return dark bg when system is dark');
assert.strictEqual(MockChartPane.THEMES['auto'].bullCandle, '#10b981');

mockPrefersLight = true;
assert.strictEqual(MockChartPane.THEMES.auto.bgCanvas, '#ffffff', 'ChartPane.THEMES.auto should return light bg when system is light');
assert.strictEqual(MockChartPane.THEMES['auto'].bullCandle, '#089981');
console.log('✓ ChartPane.THEMES.auto getter tests passed');

// 3. Testing applyAppTheme state and DOM bindings
console.log('--- Testing applyAppTheme behavior ---');

const mockLocalStorage = {};
const mockBodyAttrs = {};
const mockMetaTag = {
  attrs: {},
  setAttribute(k, v) { this.attrs[k] = v; }
};
const mockElements = {
  'lbl-theme-icon': { textContent: '' },
  'lbl-theme-name': { textContent: '' }
};
const mockThemeOptions = [
  { dataset: { theme: 'auto' }, classList: new Set() },
  { dataset: { theme: 'dark' }, classList: new Set() },
  { dataset: { theme: 'light' }, classList: new Set() }
];
mockThemeOptions.forEach(opt => {
  opt.classList.toggle = (cls, cond) => {
    if (cond) opt.classList.add(cls);
    else opt.classList.delete(cls);
  };
});

global.localStorage = {
  setItem(k, v) { mockLocalStorage[k] = String(v); },
  getItem(k) { return mockLocalStorage[k] || null; }
};
global.document = {
  body: {
    setAttribute(k, v) { mockBodyAttrs[k] = v; }
  },
  querySelector(sel) {
    if (sel === 'meta[name="theme-color"]') return mockMetaTag;
    return null;
  },
  getElementById(id) {
    return mockElements[id] || null;
  },
  querySelectorAll(sel) {
    if (sel === '#menu-theme-switcher .theme-option') return mockThemeOptions;
    return [];
  }
};

const appState = {
  currentTheme: 'dark',
  panes: [
    {
      theme: null,
      setTheme(t) { this.theme = t; }
    }
  ]
};

function applyAppTheme(themeKey) {
  if (themeKey !== 'auto' && !THEME_METAS[themeKey]) themeKey = 'dark';
  appState.currentTheme = themeKey;
  try {
    localStorage.setItem('omnichart_theme', themeKey);
  } catch (e) {}

  const resolvedKey = resolveTheme(themeKey);

  document.body.setAttribute('data-theme', resolvedKey);
  document.body.setAttribute('data-theme-mode', themeKey);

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

  if (appState.panes && appState.panes.length > 0) {
    appState.panes.forEach(p => {
      if (p && typeof p.setTheme === 'function') {
        p.setTheme(resolvedKey);
      }
    });
  }
}

// Test setting theme to 'auto' with dark OS
mockPrefersLight = false;
applyAppTheme('auto');

assert.strictEqual(appState.currentTheme, 'auto');
assert.strictEqual(mockLocalStorage['omnichart_theme'], 'auto');
assert.strictEqual(mockBodyAttrs['data-theme'], 'dark');
assert.strictEqual(mockBodyAttrs['data-theme-mode'], 'auto');
assert.strictEqual(mockMetaTag.attrs['content'], '#0b0e14');
assert.strictEqual(mockElements['lbl-theme-icon'].textContent, '🌓');
assert.strictEqual(mockElements['lbl-theme-name'].textContent, 'Auto (Dark)');
assert.strictEqual(appState.panes[0].theme, 'dark');
assert.ok(mockThemeOptions.find(o => o.dataset.theme === 'auto').classList.has('active'));
assert.ok(!mockThemeOptions.find(o => o.dataset.theme === 'dark').classList.has('active'));

// Test setting theme to 'auto' with light OS
mockPrefersLight = true;
applyAppTheme('auto');

assert.strictEqual(mockBodyAttrs['data-theme'], 'light');
assert.strictEqual(mockBodyAttrs['data-theme-mode'], 'auto');
assert.strictEqual(mockMetaTag.attrs['content'], '#ffffff');
assert.strictEqual(mockElements['lbl-theme-name'].textContent, 'Auto (Light)');
assert.strictEqual(appState.panes[0].theme, 'light');

// Test dynamic listener triggered on OS scheme change
let systemThemeWatcherInitialized = false;
function setupSystemThemeWatcher() {
  if (systemThemeWatcherInitialized) return;
  const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
  const handleSystemThemeChange = () => {
    if (appState.currentTheme === 'auto') {
      applyAppTheme('auto');
    }
  };
  mediaQuery.addEventListener('change', handleSystemThemeChange);
  systemThemeWatcherInitialized = true;
}

setupSystemThemeWatcher();
// Simulate OS toggling back to dark:
mockPrefersLight = false;
mediaListeners.forEach(listener => listener({ matches: true }));

assert.strictEqual(mockBodyAttrs['data-theme'], 'dark');
assert.strictEqual(mockElements['lbl-theme-name'].textContent, 'Auto (Dark)');
assert.strictEqual(appState.panes[0].theme, 'dark');

console.log('✓ applyAppTheme and OS change listener tests passed');

console.log('\nALL AUTO THEME TESTS PASSED SUCCESSFULLY! 🎉');
