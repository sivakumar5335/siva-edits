'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

const { computeBill, evaluateCoupon, deliveryFee, rupees, clampTip } = require('../lib/pricing');
const { liveState, statusAt, pickRider, prepSeconds, travelSeconds, CONFIRM_AT, PREP_START, RIDERS } = require('../lib/orderflow');
const { haversine, along, inIndia, encodeRoute, decodeRoute, downsample, bearing } = require('../lib/geo');
const { encodeEmoji, decodeEmoji, flag, encodeCuisines, decodeCuisines } = require('../lib/serialize');
const { stripEmoji, str, intField } = require('../lib/validate');
const { q, unwrap, firstScalar, convertRow } = require('../lib/db');
const catalog = require('../seed/catalog');
const places = require('../lib/places');
const { checkSeedToken } = require('../routes/admin');

const CFG = { freeAbove: 49900, platformFee: 600, base: 2500, perKm: 800, freeKm: 2, maxKm: 12 };
const WELCOME50 = { code: 'WELCOME50', kind: 'percent', value: 50, min_order: 14900, max_discount: 10000, active: '1' };
const FLAT75 = { code: 'FLAT75', kind: 'flat', value: 7500, min_order: 39900, max_discount: 0, active: '1' };
const TREAT30 = { code: 'TREAT30', kind: 'percent', value: 30, min_order: 19900, max_discount: 6000, active: '1' };

// ---------------- pricing ----------------
test('computeBill: basic bill with distance fee, platform fee and GST', () => {
  const b = computeBill({ itemsTotal: 30000, km: 4.3, tip: 2000 }, CFG);
  assert.equal(b.delivery_fee, 2500 + 3 * 800); // ceil(4.3 - 2) = 3
  assert.equal(b.platform_fee, 600);
  assert.equal(b.taxes, Math.round(30000 * 0.05 + (4900 + 600) * 0.18));
  assert.equal(b.tip, 2000);
  assert.equal(b.total, 30000 + 4900 + 600 + b.taxes - 0 + 2000);
});

test('computeBill: within free km -> base fee only', () => {
  assert.equal(computeBill({ itemsTotal: 20000, km: 1.5 }, CFG).delivery_fee, 2500);
  assert.equal(deliveryFee(20000, 2, CFG), 2500);
  assert.equal(deliveryFee(20000, 2.01, CFG), 3300);
});

test('free-delivery threshold at ₹499', () => {
  assert.equal(deliveryFee(49899, 8, CFG), 2500 + 6 * 800);
  assert.equal(deliveryFee(49900, 8, CFG), 0);
  const b = computeBill({ itemsTotal: 50000, km: 10 }, CFG);
  assert.equal(b.delivery_fee, 0);
  assert.equal(b.free_delivery, true);
  assert.equal(b.taxes, Math.round(50000 * 0.05 + 600 * 0.18));
});

test('coupons: percent with cap, flat, min order message, inactive', () => {
  assert.equal(evaluateCoupon(WELCOME50, 15000).discount, 7500);
  assert.equal(evaluateCoupon(WELCOME50, 40000).discount, 10000); // capped
  assert.equal(evaluateCoupon(FLAT75, 40000).discount, 7500);
  assert.equal(evaluateCoupon(TREAT30, 19900).discount, 5970);
  const short = evaluateCoupon(FLAT75, 30000);
  assert.equal(short.ok, false);
  assert.equal(short.message, 'Add items worth ₹99 more to use FLAT75');
  const ok = evaluateCoupon(WELCOME50, 20000);
  assert.equal(ok.message, 'WELCOME50 applied — you save ₹100');
  assert.equal(evaluateCoupon({ ...FLAT75, active: '0' }, 50000).ok, false);
});

test('coupons: discount never exceeds items total; bill applies discount before tax', () => {
  const big = { code: 'BIG', kind: 'flat', value: 99999, min_order: 0, max_discount: 0, active: 1 };
  assert.equal(evaluateCoupon(big, 5000).discount, 5000);
  const b = computeBill({ itemsTotal: 20000, km: 0, coupon: WELCOME50 }, CFG);
  assert.equal(b.discount, 10000);
  assert.equal(b.coupon_code, 'WELCOME50');
  assert.equal(b.taxes, Math.round((20000 - 10000) * 0.05 + (2500 + 600) * 0.18));
  assert.equal(b.total, 20000 + 2500 + 600 + b.taxes - 10000);
  const notApplied = computeBill({ itemsTotal: 10000, km: 0, coupon: WELCOME50 }, CFG);
  assert.equal(notApplied.discount, 0);
  assert.equal(notApplied.coupon.ok, false);
});

test('tip clamped to 0–100000 and rupees formatting', () => {
  assert.equal(clampTip(-50), 0);
  assert.equal(clampTip(250000), 100000);
  assert.equal(computeBill({ itemsTotal: 1000, tip: 999999 }, CFG).tip, 100000);
  assert.equal(rupees(9900), '₹99');
  assert.equal(rupees(123450), '₹1,234.50');
  assert.equal(rupees(10000000), '₹1,00,000');
});

// ---------------- order flow ----------------
const route = [[13.0, 80.2], [13.01, 80.21], [13.02, 80.22]];
const baseOrder = (over = {}) => ({
  status: 'placed', placed_at: 1_000_000, prep_sec: 120, travel_sec: 100, route, order_no: 'TGX', ...over,
});
const at = (s) => 1_000_000 + s * 1000;

test('prep/travel seconds formulas', () => {
  assert.equal(prepSeconds(28), 40 + 60 + 14);
  assert.equal(prepSeconds(100), 140);
  assert.equal(travelSeconds(330), 60);
  assert.equal(travelSeconds(2200), 200);
  assert.equal(travelSeconds(99999), 240);
});

test('liveState transitions: placed -> confirmed -> preparing -> out_for_delivery -> delivered', () => {
  const o = baseOrder();
  assert.equal(liveState(o, at(0)).status, 'placed');
  assert.equal(liveState(o, at(CONFIRM_AT - 0.1)).status, 'placed');
  assert.equal(liveState(o, at(CONFIRM_AT)).status, 'confirmed');
  assert.equal(liveState(o, at(PREP_START)).status, 'preparing');
  assert.equal(liveState(o, at(119)).status, 'preparing');
  assert.equal(liveState(o, at(120)).status, 'out_for_delivery');
  assert.equal(liveState(o, at(219)).status, 'out_for_delivery');
  const done = liveState(o, at(220));
  assert.equal(done.status, 'delivered');
  assert.equal(done.eta_min, 0);
  assert.ok(done.steps.every((s) => s.done && !s.current));
  assert.equal(statusAt(50, 120, 100), 'preparing');
});

test('liveState steps, eta and labels', () => {
  const s = liveState(baseOrder(), at(60));
  assert.equal(s.steps.length, 5);
  assert.deepEqual(s.steps.map((x) => x.done), [true, true, false, false, false]);
  assert.deepEqual(s.steps.map((x) => x.current), [false, false, true, false, false]);
  assert.equal(s.steps[0].at, 1_000_000);
  assert.equal(s.steps[3].at, at(120));
  assert.equal(s.remaining_sec, 160);
  assert.equal(s.eta_min, 3);
  assert.equal(s.label, 'Preparing your food');
});

test('cancel window: only placed/confirmed (first 40 s)', () => {
  const o = baseOrder();
  const a = liveState(o, at(5));
  assert.equal(a.can_cancel, true);
  assert.equal(a.cancel_window_sec, 35);
  assert.equal(liveState(o, at(39)).can_cancel, true);
  assert.equal(liveState(o, at(40)).can_cancel, false);
  assert.equal(liveState(o, at(40)).cancel_window_sec, 0);
  const c = liveState(baseOrder({ status: 'cancelled', cancelled_at: at(20) }), at(500));
  assert.equal(c.status, 'cancelled');
  assert.equal(c.can_cancel, false);
  assert.equal(c.rider, null);
  assert.ok(c.steps.every((x) => !x.current));
});

test('rider position: ~700 m away -> restaurant while preparing, then along the route', () => {
  const o = baseOrder();
  const startPrep = liveState(o, at(PREP_START)).rider;
  assert.ok(Math.abs(startPrep.lat - (13.0 + 0.0045)) < 1e-6);
  assert.ok(Math.abs(startPrep.lng - (80.2 - 0.0045)) < 1e-6);
  const d0 = haversine(startPrep.lat, startPrep.lng, 13.0, 80.2);
  assert.ok(d0 > 0.6 && d0 < 0.8, `start ~700 m, got ${d0}`);
  const mid = liveState(o, at(80)).rider; // halfway through 40..120
  assert.ok(Math.abs(mid.lat - (13.0 + 0.00225)) < 1e-6);
  const out = liveState(o, at(170)).rider; // half of travel
  const expect = along(route, 0.5);
  assert.ok(Math.abs(out.lat - expect.lat) < 1e-6 && Math.abs(out.lng - expect.lng) < 1e-6);
  assert.equal(out.heading_to, 'you');
  const end = liveState(o, at(999)).rider;
  assert.deepEqual([end.lat, end.lng], [13.02, 80.22]);
});

test('rider names deterministic from the fixed list with +91 9 phone', () => {
  const a = pickRider('TGABC123');
  const b = pickRider('TGABC123');
  assert.deepEqual(a, b);
  assert.ok(RIDERS.includes(a.name));
  assert.match(a.phone, /^\+91 9\d{9}$/);
});

// ---------------- geo ----------------
test('haversine (km)', () => {
  // T. Nagar -> Adyar ≈ 4.4 km
  const d = haversine(13.0418, 80.2341, 13.0063, 80.2574);
  assert.ok(d > 4.5 && d < 4.8, `got ${d}`);
  assert.equal(haversine(13, 80, 13, 80), 0);
  // 1 degree of latitude ≈ 111.2 km
  assert.ok(Math.abs(haversine(0, 0, 1, 0) - 111.2) < 0.2);
});

test('along(): endpoints, midpoint by length and heading', () => {
  const pts = [[0, 0], [0, 1], [0, 3]];
  assert.deepEqual(along(pts, 0), { lat: 0, lng: 0, heading: 90 });
  const end = along(pts, 1);
  assert.equal(end.lng, 3);
  const mid = along(pts, 0.5); // half of total length (~3°) => lng 1.5
  assert.ok(Math.abs(mid.lng - 1.5) < 1e-6);
  assert.equal(mid.heading, 90);
  const north = along([[0, 0], [1, 0]], 0.25);
  assert.ok(Math.abs(north.lat - 0.25) < 1e-9);
  assert.equal(north.heading, 0);
  assert.equal(along([], 0.5), null);
  assert.deepEqual(along([[1, 2]], 0.5), { lat: 1, lng: 2, heading: 0 });
  assert.equal(Math.round(bearing(0, 0, -1, 0)), 180);
});

test('inIndia, route encoding and downsampling', () => {
  assert.equal(inIndia(13.05, 80.24), true);
  assert.equal(inIndia(51.5, -0.12), false);
  assert.equal(inIndia(5.9, 80), false);
  const enc = encodeRoute([[13.123456, 80.987654], [13.2, 80.3]]);
  assert.equal(enc, '13.12346,80.98765;13.2,80.3');
  assert.deepEqual(decodeRoute(enc), [[13.12346, 80.98765], [13.2, 80.3]]);
  const many = Array.from({ length: 500 }, (_, i) => [i, i]);
  const ds = downsample(many, 70);
  assert.equal(ds.length, 70);
  assert.deepEqual(ds[0], [0, 0]);
  assert.deepEqual(ds[69], [499, 499]);
});

// ---------------- platform helpers ----------------
test('emoji encode/decode and stripping', () => {
  assert.equal(encodeEmoji('🍛'), 'u:1f35b');
  assert.equal(encodeEmoji('🌶️'), 'u:1f336-fe0f');
  assert.equal(decodeEmoji('u:1f35b'), '🍛');
  assert.equal(decodeEmoji('u:1f336-fe0f'), '🌶️');
  assert.equal(decodeEmoji('plain'), 'plain');
  assert.equal(stripEmoji('Hi 🍕 there👋🏽!'), 'Hi  there!');
  assert.equal(str('  Ravi 😀  Kumar ', 'name', { min: 2 }), 'Ravi Kumar');
  assert.throws(() => str('a', 'name', { min: 2 }), /at least 2/);
  assert.throws(() => intField('3.5', 'qty'), /whole number/);
});

test('db helpers: quoting, unwrap, count, typed conversion keeps bigint ids as strings', () => {
  assert.equal(q("O'Brien"), "'O''Brien'");
  assert.deepEqual(unwrap('users', [{ users: { name: 'a' } }]), [{ name: 'a' }]);
  assert.equal(firstScalar([{ coupons: { ROWID: '4' } }]), 4);
  assert.equal(firstScalar([{ coupons: { 'COUNT(ROWID)': '7' } }]), 7);
  const r = convertRow('menu_items', { ROWID: '2136000000012345678', restaurant_id: '2136000000099999999', price: '28900', is_veg: '0', in_stock: '1' });
  assert.equal(r.ROWID, '2136000000012345678');
  assert.equal(r.restaurant_id, '2136000000099999999');
  assert.equal(r.price, 28900);
  assert.equal(flag(r.in_stock), true);
  assert.equal(flag(r.is_veg), false);
  assert.equal(flag('true'), true);
  assert.equal(encodeCuisines(['A', 'B']), ',A,B,');
  assert.deepEqual(decodeCuisines(',A,B,'), ['A', 'B']);
});

test('seed catalogue matches Appendix A', () => {
  assert.equal(Object.keys(catalog.TEMPLATES).length, 12);
  assert.equal(Object.keys(catalog.AREAS).length, 12);
  assert.equal(catalog.RESTAURANTS.length, 20);
  assert.equal(catalog.COUPONS.length, 4);
  assert.equal(catalog.GENERATED_SHOPS.length, 14);
  const seeds = catalog.seedRestaurants();
  assert.equal(seeds[0].row.slug, 'dum-pukht-biryani-house');
  assert.equal(seeds.find((s) => s.row.name === 'Filter Kaapi & Co.').row.slug, 'filter-kaapi-and-co');
  assert.equal(seeds[0].row.cost_for_two, 50000);
  assert.ok(seeds.every((s) => s.priceFactor === 1));
  for (const s of seeds) {
    const [lat, lng] = catalog.AREAS[s.row.area];
    assert.ok(Math.abs(s.row.lat - lat) <= 0.006 + 1e-9 && Math.abs(s.row.lng - lng) <= 0.006 + 1e-9);
  }
  const coupons = catalog.seedCoupons();
  assert.deepEqual(coupons.find((c) => c.code === 'FLAT75'), {
    code: 'FLAT75', description: 'Flat ₹75 off on orders above ₹399', kind: 'flat', value: 7500, min_order: 39900, max_discount: 0, active: 1,
  });
  assert.equal(catalog.TEMPLATES.biryani.categories[0].items[0].price, 289);
});

test('places: deterministic derived attributes within spec ranges', () => {
  for (let i = 0; i < 200; i++) {
    const a = places.deriveAttrs(`osm-n${1000 + i}`, 'biryani');
    assert.ok(a.rating >= 3.6 && a.rating <= 4.7);
    assert.ok(a.delivery_min >= 18 && a.delivery_min <= 33);
    assert.ok(a.priceFactor >= 0.9 - 1e-9 && a.priceFactor <= 1.1 + 1e-9);
    assert.equal(a.promoted, catalog.fnv1a(`osm-n${1000 + i}`) % 7 === 0 ? 1 : 0);
  }
  assert.equal(places.pickTemplate('Hotel Saravana Bhavan', '', 'restaurant', 1), 'southindian');
  assert.equal(places.pickTemplate('Domino\'s', 'pizza', 'fast_food', 1), 'pizza');
  const gens = places.generatedSpecs(13.05, 80.24, '1305-8024', 6, 'Test');
  assert.equal(gens.length, 6);
  for (const g of gens) {
    const km = haversine(13.05, 80.24, g.row.lat, g.row.lng);
    assert.ok(km >= 0.39 && km <= 2.21, `gen at ${km} km`);
    assert.match(g.row.slug, /^gen-1305-8024-\d+$/);
  }
});

test('places: seeded Chennai is covered, so ensureNearby does not run there', () => {
  const rows = catalog.seedRestaurants().map((s) => s.row);
  for (const [lat, lng] of Object.values(catalog.AREAS)) {
    assert.equal(places.seededCovered(rows, lat, lng), true);
  }
  assert.equal(places.seededCovered(rows, 12.97, 77.59), false); // Bengaluru
});

test('seed token: disabled when empty, timing-safe compare', () => {
  assert.throws(() => checkSeedToken('abc', ''), (e) => e.status === 403 && e.code === 'SEED_DISABLED');
  assert.throws(() => checkSeedToken('wrong', 'secret'), (e) => e.status === 403);
  assert.throws(() => checkSeedToken(undefined, 'secret'), (e) => e.status === 403);
  assert.doesNotThrow(() => checkSeedToken('secret', 'secret'));
});
