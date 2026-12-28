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

// 3. Testing REAL applyAppTheme behavior extracted from web/app.js
console.log('--- Testing real applyAppTheme from web/app.js ---');

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const appSource = fs.readFileSync(path.join(__dirname, '..', 'web', 'app.js'), 'utf8');
const cssSource = fs.readFileSync(path.join(__dirname, '..', 'web', 'styles.css'), 'utf8');
const themeStart = appSource.indexOf('  // --- Theme Switcher Management ---');
const themeEnd = appSource.indexOf('  function setupThemeSwitcher()');
assert.ok(themeStart !== -1 && themeEnd > themeStart, 'Could not locate real theme management block in web/app.js');
const realThemeSrc = appSource.slice(themeStart, themeEnd);

const mockLocalStorage = {};
const mockBodyAttrs = {};
const mockMetaThemeTag = {
  attrs: {},
  setAttribute(k, v) { this.attrs[k] = v; }
};
const mockMetaSchemeTag = {
  attrs: { content: 'dark light' },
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
  opt._listeners = {};
  opt.addEventListener = (ev, fn) => { opt._listeners[ev] = fn; };
});
const mockSwitcher = {
  classList: new Set(),
  querySelectorAll(sel) { return sel === '.theme-option' ? mockThemeOptions : []; }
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

const themeSandbox = {
  console,
  window: { matchMedia: mockMatchMedia },
  localStorage: {
    setItem(k, v) { mockLocalStorage[k] = String(v); },
    getItem(k) { return mockLocalStorage[k] || null; }
  },
  safeSetItem(k, v) { mockLocalStorage[k] = String(v); },
  state: appState,
  document: {
    body: {
      setAttribute(k, v) { mockBodyAttrs[k] = v; }
    },
    querySelector(sel) {
      if (sel === 'meta[name="theme-color"]') return mockMetaThemeTag;
      if (sel === 'meta[name="color-scheme"]') return mockMetaSchemeTag;
      return null;
    },
    getElementById(id) {
      if (id === 'menu-theme-switcher') return mockSwitcher;
      return mockElements[id] || null;
    },
    querySelectorAll(sel) {
      if (sel === '#menu-theme-switcher .theme-option') return mockThemeOptions;
      return [];
    }
  }
};
vm.createContext(themeSandbox);
vm.runInContext(realThemeSrc, themeSandbox);

// Test setting theme to 'auto' with dark OS
mockPrefersLight = false;
themeSandbox.applyAppTheme('auto');

assert.strictEqual(appState.currentTheme, 'auto');
assert.strictEqual(mockLocalStorage['ocs.theme'], 'auto');
assert.strictEqual(mockBodyAttrs['data-theme'], 'dark');
assert.strictEqual(mockBodyAttrs['data-theme-mode'], 'auto');
assert.strictEqual(mockMetaThemeTag.attrs['content'], '#0b0e14');
assert.strictEqual(mockMetaSchemeTag.attrs['content'], 'dark');
assert.strictEqual(mockElements['lbl-theme-icon'].textContent, '🌓');
assert.strictEqual(mockElements['lbl-theme-name'].textContent, 'Auto (Dark)');
assert.strictEqual(appState.panes[0].theme, 'dark');
assert.ok(mockThemeOptions.find(o => o.dataset.theme === 'auto').classList.has('active'));
assert.ok(!mockThemeOptions.find(o => o.dataset.theme === 'dark').classList.has('active'));

// Test setting theme to 'auto' with light OS
mockPrefersLight = true;
themeSandbox.applyAppTheme('auto');

assert.strictEqual(mockBodyAttrs['data-theme'], 'light');
assert.strictEqual(mockBodyAttrs['data-theme-mode'], 'auto');
assert.strictEqual(mockMetaThemeTag.attrs['content'], '#ffffff');
assert.strictEqual(mockMetaSchemeTag.attrs['content'], 'light');
assert.strictEqual(mockElements['lbl-theme-name'].textContent, 'Auto (Light)');
assert.strictEqual(appState.panes[0].theme, 'light');

// Verify CSS defines color-scheme for both dark root and light theme
assert.ok(cssSource.includes('color-scheme: dark;'), 'styles.css must set color-scheme: dark on :root');
assert.ok(cssSource.includes('color-scheme: light;'), 'styles.css must set color-scheme: light on light theme');

// Test dynamic listener triggered on OS scheme change via real setupSystemThemeWatcher
themeSandbox.setupSystemThemeWatcher();
mockPrefersLight = false;
mediaListeners.forEach(listener => listener({ matches: true }));

assert.strictEqual(mockBodyAttrs['data-theme'], 'dark');
assert.strictEqual(mockElements['lbl-theme-name'].textContent, 'Auto (Dark)');
assert.strictEqual(appState.panes[0].theme, 'dark');

console.log('✓ Real applyAppTheme, meta[name="color-scheme"], styles.css & OS change listener tests passed');

// 4. Theme switcher must stay usable after the first change (regression: click handler added
//    .hidden to #menu-theme-switcher, so no other theme could be picked until reload)
const switcherStart = appSource.indexOf('  function setupThemeSwitcher()');
const switcherEnd = appSource.indexOf('\n  }\n', switcherStart) + 5;
assert.ok(switcherStart !== -1 && switcherEnd > switcherStart, 'Could not locate setupThemeSwitcher in web/app.js');
const switcherSrc = appSource.slice(switcherStart, switcherEnd);
themeSandbox.showToast = () => {};
vm.runInContext(switcherSrc, themeSandbox);
themeSandbox.setupThemeSwitcher();
assert.ok(!mockSwitcher.classList.has('hidden'), 'setupThemeSwitcher must not hide the theme list on init');
mockThemeOptions.find(o => o.dataset.theme === 'light')._listeners.click({ stopPropagation() {} });
assert.strictEqual(appState.currentTheme, 'light', 'first theme click must apply the theme');
assert.ok(!mockSwitcher.classList.has('hidden'), 'theme list must stay visible after the first theme switch');
mockThemeOptions.find(o => o.dataset.theme === 'dark')._listeners.click({ stopPropagation() {} });
assert.strictEqual(appState.currentTheme, 'dark', 'second theme click without reload must also apply the theme');
assert.ok(!mockSwitcher.classList.has('hidden'), 'theme list must stay visible after repeated switches');
console.log('✓ theme switcher stays usable after the first change passed');

console.log('\nALL AUTO THEME TESTS PASSED SUCCESSFULLY! 🎉');
