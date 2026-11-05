const assert = require('assert');

// 1. Helper functions from app.js
function getAutoTickSize(midPrice) {
  if (!midPrice || midPrice <= 0) return 1;
  if (midPrice >= 10000) return 5;
  if (midPrice >= 1000) return 1;
  if (midPrice >= 100) return 0.5;
  if (midPrice >= 10) return 0.05;
  if (midPrice >= 1) return 0.01;
  return 0.0001;
}

function formatObPrice(p, tickVal) {
  if (typeof p !== 'number' || isNaN(p)) return '0.00';
  const tick = (tickVal && tickVal !== 'auto') ? parseFloat(tickVal) : null;
  if (tick && tick < 0.01) return p.toFixed(4);
  if (tick && tick < 1) return p.toFixed(2);
  if (p >= 1000) {
    return p.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  if (p >= 1) return p.toFixed(2);
  return p.toFixed(4);
}

function formatObQty(q) {
  if (typeof q !== 'number' || isNaN(q)) return '0.00';
  if (q >= 1000) return q.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  if (q >= 10) return q.toFixed(2);
  if (q >= 1) return q.toFixed(3);
  return q.toFixed(4);
}

function formatUsdShort(v) {
  if (typeof v !== 'number' || isNaN(v)) return '$0';
  if (v >= 1e9) return `$${(v / 1e9).toFixed(2)}B`;
  if (v >= 1e6) return `$${(v / 1e6).toFixed(2)}M`;
  if (v >= 1e3) return `$${(v / 1e3).toFixed(1)}K`;
  return `$${Math.round(v)}`;
}

function aggregateLevels(levels, tick, isAsk) {
  if (!tick || isNaN(tick) || tick <= 0) return levels;
  const map = new Map();
  levels.forEach(l => {
    const p = isAsk ? Math.ceil(l.price / tick) * tick : Math.floor(l.price / tick) * tick;
    const key = p.toFixed(6);
    if (!map.has(key)) map.set(key, { price: p, qty: 0, usd: 0 });
    const entry = map.get(key);
    entry.qty += l.qty;
    entry.usd += l.usd;
  });
  return Array.from(map.values()).sort((a, b) => isAsk ? a.price - b.price : b.price - a.price);
}

// Tests
console.log('--- Testing Auto Tick Sizes ---');
assert.strictEqual(getAutoTickSize(95000), 5);
assert.strictEqual(getAutoTickSize(3400), 1);
assert.strictEqual(getAutoTickSize(180), 0.5);
assert.strictEqual(getAutoTickSize(25), 0.05);
assert.strictEqual(getAutoTickSize(2.5), 0.01);
assert.strictEqual(getAutoTickSize(0.005), 0.0001);
console.log('✓ Auto Tick Sizes OK');

console.log('--- Testing Price & Qty Formatting ---');
assert.strictEqual(formatUsdShort(1250000), '$1.25M');
assert.strictEqual(formatUsdShort(45000), '$45.0K');
assert.strictEqual(formatUsdShort(350), '$350');
assert.strictEqual(formatObQty(1520.4), '1,520.4');
assert.strictEqual(formatObQty(12.3456), '12.35');
console.log('✓ Formatting OK');

console.log('--- Testing Orderbook Aggregation ---');
const rawBids = [
  { price: 90001.2, qty: 1.0, usd: 90001.2 },
  { price: 90003.5, qty: 2.0, usd: 180007.0 },
  { price: 89998.0, qty: 1.5, usd: 134997.0 }
];
const aggBids = aggregateLevels(rawBids, 5, false);
// With tick=5 floor:
// 90001.2 -> 90000
// 90003.5 -> 90000 (merged! total qty=3.0)
// 89998.0 -> 89995
assert.strictEqual(aggBids.length, 2);
assert.strictEqual(aggBids[0].price, 90000);
assert.strictEqual(aggBids[0].qty, 3.0);
assert.strictEqual(aggBids[1].price, 89995);
console.log('✓ Aggregation OK');

console.log('--- Testing Asks & Bids Cumulative Direction ---');
const displayAsks = [
  { price: 90010, usd: 1000 },
  { price: 90020, usd: 2000 },
  { price: 90030, usd: 3000 }
];
let cumAsk = 0;
const askRowsWithCum = displayAsks.map(a => {
  cumAsk += a.usd;
  return { ...a, cumUsd: cumAsk };
});
// Cum ask outward from spread:
assert.strictEqual(askRowsWithCum[0].cumUsd, 1000);
assert.strictEqual(askRowsWithCum[1].cumUsd, 3000);
assert.strictEqual(askRowsWithCum[2].cumUsd, 6000);

// Rendering top-to-bottom: asks reversed so best ask is at bottom
const askRenderList = askRowsWithCum.slice().reverse();
assert.strictEqual(askRenderList[0].price, 90030); // Top
assert.strictEqual(askRenderList[2].price, 90010); // Bottom (Spread adjacent)
console.log('✓ Cumulative & Rendering Direction OK');

console.log('--- Testing Price Alert Crossings ---');
function checkCrossing(condition, targetP, curPrice, prevPrice) {
  if (condition === 'PRICE_CROSS') {
    return targetP > 0 && ((curPrice >= targetP && prevPrice <= targetP) || (curPrice <= targetP && prevPrice >= targetP));
  }
  if (condition === 'CROSS_ABOVE') {
    return targetP > 0 && curPrice >= targetP && (prevPrice <= targetP || prevPrice === curPrice);
  }
  if (condition === 'CROSS_BELOW') {
    return targetP > 0 && curPrice <= targetP && (prevPrice >= targetP || prevPrice === curPrice);
  }
  return false;
}

// Price moves from 99 to 101, target is 100
assert.strictEqual(checkCrossing('PRICE_CROSS', 100, 101, 99), true);
assert.strictEqual(checkCrossing('CROSS_ABOVE', 100, 101, 99), true);
assert.strictEqual(checkCrossing('CROSS_BELOW', 100, 101, 99), false);

// Price moves from 101 to 99, target is 100
assert.strictEqual(checkCrossing('PRICE_CROSS', 100, 99, 101), true);
assert.strictEqual(checkCrossing('CROSS_ABOVE', 100, 99, 101), false);
assert.strictEqual(checkCrossing('CROSS_BELOW', 100, 99, 101), true);

// Price stays at 95, target is 100
assert.strictEqual(checkCrossing('CROSS_ABOVE', 100, 95, 94), false);
console.log('✓ Alert Crossing Logic OK');

console.log('\nALL JS TESTS PASSED SUCCESSFULLY!');
