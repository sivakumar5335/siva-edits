'use strict';
const { ApiError } = require('../lib/http');
const { requireUser } = require('../lib/auth');
const { computeBill, evaluateCoupon, config } = require('../lib/pricing');
const { haversine } = require('../lib/geo');
const S = require('../lib/serialize');
const { idField, intField, str, latLng, isId } = require('../lib/validate');
const { decorate } = require('./restaurants');

const MAX_LINES = 40;
const MAX_QTY = 20;

/** Validate [{item_id, qty}] -> merged lines (qty capped at 20). */
function parseItems(items, { allowEmpty = false } = {}) {
  if (items === undefined || items === null) items = [];
  if (!Array.isArray(items)) throw new ApiError(400, 'VALIDATION', 'items must be a list.', { field: 'items' });
  if (items.length > MAX_LINES) throw new ApiError(400, 'VALIDATION', `A cart can have at most ${MAX_LINES} lines.`, { field: 'items' });
  if (!items.length && !allowEmpty) throw new ApiError(400, 'VALIDATION', 'Your cart is empty.', { field: 'items' });
  const merged = new Map();
  for (const it of items) {
    if (!it || typeof it !== 'object') throw new ApiError(400, 'VALIDATION', 'Invalid cart line.', { field: 'items' });
    const itemId = idField(it.item_id !== undefined ? it.item_id : it.id, 'item_id');
    const qty = intField(it.qty, 'qty', { required: true, min: 1, max: MAX_QTY });
    merged.set(itemId, Math.min(MAX_QTY, (merged.get(itemId) || 0) + qty));
  }
  return [...merged.entries()].map(([item_id, qty]) => ({ item_id, qty }));
}

async function activeCoupons(db) {
  return db.select('coupons', 'SELECT * FROM coupons WHERE active = 1 LIMIT 0, 50');
}

/**
 * Server-side re-pricing. input: { restaurant_id, items, lat, lng, coupon, tip }
 * Returns { restaurant, lines, bill, coupons, coupon, serviceable, open, problems }.
 */
async function quote(db, input) {
  const restaurantId = idField(input.restaurant_id, 'restaurant_id');
  const lines = parseItems(input.items, { allowEmpty: true });
  const dest = latLng(input.lat, input.lng);
  const couponCode = str(input.coupon, 'coupon', { max: 30 }).toUpperCase().replace(/\s+/g, '');
  const tip = intField(input.tip, 'tip', { min: 0, def: 0 }) || 0;

  const rest = await db.one('restaurants', `SELECT * FROM restaurants WHERE ROWID = ${restaurantId}`);
  if (!rest) throw new ApiError(404, 'NOT_FOUND', 'Restaurant not found.');

  const rows = await db.byIds('menu_items', lines.map((l) => l.item_id));
  const byId = new Map(rows.map((r) => [String(r.ROWID), r]));
  const problems = [];
  const outLines = [];
  let itemsTotal = 0;
  for (const l of lines) {
    const row = byId.get(l.item_id);
    if (!row || String(row.restaurant_id) !== restaurantId) {
      problems.push({ item_id: l.item_id, code: 'not_found', message: 'This item is no longer available.' });
      continue;
    }
    const item = S.menuItem(row);
    if (!item.in_stock) {
      problems.push({ item_id: l.item_id, code: 'out_of_stock', message: `${item.name} is sold out.` });
      outLines.push({ item_id: item.id, name: item.name, price: item.price, qty: l.qty, is_veg: item.is_veg, emoji: item.emoji, line_total: 0, in_stock: false });
      continue;
    }
    const lineTotal = item.price * l.qty;
    itemsTotal += lineTotal;
    outLines.push({ item_id: item.id, name: item.name, price: item.price, qty: l.qty, is_veg: item.is_veg, emoji: item.emoji, line_total: lineTotal, in_stock: true });
  }

  const restaurant = decorate(rest, dest);
  const km = dest ? haversine(dest.lat, dest.lng, Number(rest.lat), Number(rest.lng)) : 0;
  const serviceable = dest ? km <= config().maxKm : true;

  const coupons = await activeCoupons(db);
  let couponRow = null;
  let couponResult = null;
  if (couponCode) {
    couponRow = coupons.find((c) => String(c.code).toUpperCase() === couponCode) || null;
    if (!couponRow) couponResult = { ok: false, code: couponCode, discount: 0, message: `${couponCode} is not a valid coupon`, hint: '' };
  }
  const bill = computeBill({ itemsTotal, km, coupon: couponRow, tip });
  if (bill.coupon) couponResult = bill.coupon;
  delete bill.coupon;

  return {
    restaurant,
    lines: outLines,
    bill,
    coupon: couponResult,
    coupons: coupons.map((c) => {
      const ev = evaluateCoupon(c, itemsTotal);
      return {
        code: c.code, description: c.description, kind: c.kind, value: c.value,
        min_order: c.min_order, max_discount: c.max_discount,
        applicable: ev.ok, savings: ev.ok ? ev.discount : 0, hint: ev.ok ? ev.message : ev.hint,
      };
    }).sort((a, b) => Number(b.applicable) - Number(a.applicable) || b.savings - a.savings),
    serviceable,
    open: restaurant.is_open,
    problems,
  };
}

async function quoteRoute(ctx) {
  return quote(ctx.db, ctx.body || {});
}

async function cartView(db, userId) {
  const rows = await db.selectAll('cart_items', `user_id = ${db.idLit(userId)}`);
  if (!rows.length) return { restaurant_id: null, restaurant_name: '', restaurant: null, lines: [] };
  const restaurantId = String(rows[0].restaurant_id);
  const [rest, items] = await Promise.all([
    db.one('restaurants', `SELECT * FROM restaurants WHERE ROWID = ${db.idLit(restaurantId)}`),
    db.byIds('menu_items', rows.map((r) => r.item_id)),
  ]);
  const byId = new Map(items.map((i) => [String(i.ROWID), S.menuItem(i)]));
  const lines = rows
    .filter((r) => String(r.restaurant_id) === restaurantId && byId.has(String(r.item_id)))
    .map((r) => {
      const it = byId.get(String(r.item_id));
      return { id: it.id, item_id: it.id, name: it.name, price: it.price, is_veg: it.is_veg, emoji: it.emoji, in_stock: it.in_stock, qty: r.qty };
    });
  return {
    restaurant_id: rest ? restaurantId : null,
    restaurant_name: rest ? rest.name : '',
    restaurant: rest ? S.restaurantSummary(rest) : null,
    lines: rest ? lines : [],
  };
}

async function getCart(ctx) {
  const user = await requireUser(ctx);
  return cartView(ctx.db, user.id);
}

async function putCart(ctx) {
  const user = await requireUser(ctx);
  const body = ctx.body || {};
  const lines = parseItems(body.items !== undefined ? body.items : body.lines, { allowEmpty: true });
  let restaurantId = null;
  if (lines.length) {
    restaurantId = idField(body.restaurant_id !== undefined ? body.restaurant_id : body.restaurantId, 'restaurant_id');
    const items = await ctx.db.byIds('menu_items', lines.map((l) => l.item_id));
    const valid = new Set(items.filter((i) => String(i.restaurant_id) === restaurantId).map((i) => String(i.ROWID)));
    for (let i = lines.length - 1; i >= 0; i--) if (!valid.has(lines[i].item_id)) lines.splice(i, 1);
  }
  const db = ctx.db;
  const existing = await db.selectAll('cart_items', `user_id = ${db.idLit(user.id)}`);
  if (existing.length) await db.remove('cart_items', existing.map((r) => r.ROWID));
  if (lines.length) {
    await db.insertMany('cart_items', lines.map((l) => ({ user_id: user.id, restaurant_id: restaurantId, item_id: l.item_id, qty: l.qty })));
  }
  return cartView(db, user.id);
}

async function clearCart(db, userId) {
  if (!isId(userId)) return;
  const existing = await db.selectAll('cart_items', `user_id = ${db.idLit(userId)}`);
  if (existing.length) await db.remove('cart_items', existing.map((r) => r.ROWID));
}

function register(router) {
  router.post('/api/cart/quote', quoteRoute, { rate: [120, 60 * 1000] });
  router.get('/api/cart', getCart);
  router.put('/api/cart', putCart, { rate: [120, 60 * 1000] });
}

module.exports = { register, quote, parseItems, clearCart };
