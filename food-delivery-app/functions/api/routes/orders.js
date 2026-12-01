'use strict';
const crypto = require('crypto');
const { ApiError, result } = require('../lib/http');
const { requireUser } = require('../lib/auth');
const { route: fetchRoute, encodeRoute, inIndia } = require('../lib/geo');
const { liveState, pickRider, prepSeconds, travelSeconds } = require('../lib/orderflow');
const S = require('../lib/serialize');
const { str, intField, numField, oneOf, isId } = require('../lib/validate');
const { quote, clearCart } = require('./cart');
const { bustListCache } = require('./restaurants');

const PAYMENT_METHODS = ['cod', 'upi', 'card', 'wallet'];
const IDEM_RE = /^[A-Za-z0-9_\-:.]{8,80}$/;
const TERMINAL = new Set(['delivered', 'cancelled']);

function orderView(order, { items = [], restaurant = null, review = null, now = Date.now(), withRoute = true } = {}) {
  const live = liveState(order, now);
  const platformFee = order.total - order.items_total - order.delivery_fee - order.taxes + order.discount - order.tip;
  const view = {
    id: String(order.ROWID),
    order_no: order.order_no,
    status: live.status,
    status_label: live.label,
    restaurant_id: String(order.restaurant_id),
    restaurant: restaurant ? S.restaurantSummary(restaurant) : null,
    items: items.map((i) => ({
      item_id: i.item_id ? String(i.item_id) : null,
      name: i.name, price: i.price, qty: i.qty, is_veg: S.flag(i.is_veg), line_total: i.price * i.qty,
    })),
    item_count: items.reduce((n, i) => n + i.qty, 0),
    bill: {
      items_total: order.items_total,
      delivery_fee: order.delivery_fee,
      platform_fee: platformFee,
      taxes: order.taxes,
      discount: order.discount,
      tip: order.tip,
      total: order.total,
      coupon_code: order.coupon_code || '',
    },
    total: order.total,
    payment_method: order.payment_method,
    payment_status: order.payment_status,
    address_text: order.address_text,
    dest: { lat: order.dest_lat, lng: order.dest_lng },
    instructions: order.instructions || '',
    placed_at: order.placed_at,
    delivered_at: order.delivered_at || (live.status === 'delivered' ? live.eta_at : null),
    cancelled_at: order.cancelled_at || null,
    distance_m: order.distance_m,
    prep_sec: order.prep_sec,
    travel_sec: order.travel_sec,
    review: review ? S.review(review) : null,
    can_review: live.status === 'delivered' && !review,
    live: withRoute ? live : { ...live, route: undefined },
  };
  if (!withRoute) delete view.live.route;
  return view;
}

/** Lazily persist timeline status changes (and delivered_at). */
async function persistStatus(db, orders, now = Date.now()) {
  const updates = [];
  for (const o of orders) {
    if (TERMINAL.has(o.status)) continue;
    const live = liveState(o, now);
    if (live.status !== o.status) {
      const patch = { ROWID: o.ROWID, status: live.status };
      if (live.status === 'delivered') patch.delivered_at = live.eta_at;
      updates.push(patch);
      o.status = live.status;
      if (patch.delivered_at) o.delivered_at = patch.delivered_at;
    }
  }
  if (updates.length) {
    try { await db.updateMany('orders', updates); } catch (e) {
      console.warn(JSON.stringify({ msg: 'persist_status_failed', err: e.message }));
    }
  }
}

async function loadOwnOrder(ctx, user) {
  const { id } = ctx.params;
  if (!isId(id)) throw new ApiError(404, 'NOT_FOUND', 'Order not found.');
  const order = await ctx.db.one('orders', `SELECT * FROM orders WHERE ROWID = ${id}`);
  if (!order || String(order.user_id) !== String(user.id)) throw new ApiError(404, 'NOT_FOUND', 'Order not found.');
  return order;
}

async function fullView(db, order) {
  const oid = db.idLit(order.ROWID);
  const [items, restaurant, reviews] = await Promise.all([
    db.selectAll('order_items', `order_id = ${oid}`),
    db.one('restaurants', `SELECT * FROM restaurants WHERE ROWID = ${db.idLit(order.restaurant_id)}`),
    db.select('reviews', `SELECT * FROM reviews WHERE order_id = ${oid} LIMIT 0, 1`),
  ]);
  items.sort((a, b) => String(a.ROWID).localeCompare(String(b.ROWID)));
  return orderView({ ...order, restaurant }, { items, restaurant, review: reviews[0] || null });
}

async function resolveAddress(ctx, user, b) {
  if (b.address_id !== undefined && b.address_id !== null && b.address_id !== '') {
    if (!isId(b.address_id)) throw new ApiError(400, 'VALIDATION', 'Invalid address.', { field: 'address_id' });
    const a = await ctx.db.one('addresses', `SELECT * FROM addresses WHERE ROWID = ${b.address_id}`);
    if (!a || String(a.user_id) !== String(user.id)) throw new ApiError(400, 'VALIDATION', 'Address not found.', { field: 'address_id' });
    return { line1: a.line1, landmark: a.landmark || '', lat: a.lat, lng: a.lng, label: a.label };
  }
  const a = b.address && typeof b.address === 'object' ? b.address : b;
  const line1 = str(a.line1, 'address.line1', { required: true, min: 4, max: 200, label: 'Flat / house no.' });
  const landmark = str(a.landmark, 'address.landmark', { max: 120, label: 'Landmark' });
  const lat = numField(a.lat, 'address.lat', { required: true, label: 'Latitude' });
  const lng = numField(a.lng, 'address.lng', { required: true, label: 'Longitude' });
  if (!inIndia(lat, lng)) throw new ApiError(400, 'VALIDATION', 'We only deliver within India — please pick a location in India.', { field: 'address' });
  const extra = str(a.label_text || a.area || '', 'address.area', { max: 120 });
  return { line1, landmark, lat, lng, extra };
}

async function createOrder(ctx) {
  const user = await requireUser(ctx);
  const db = ctx.db;
  const b = ctx.body || {};

  // Idempotency
  const rawKey = ctx.req.headers['x-idempotency-key'];
  let idemKey = '';
  if (rawKey !== undefined && rawKey !== '') {
    idemKey = String(rawKey).trim();
    if (!IDEM_RE.test(idemKey)) throw new ApiError(400, 'VALIDATION', 'Invalid X-Idempotency-Key header.', { field: 'X-Idempotency-Key' });
    const prior = await db.one('orders',
      `SELECT * FROM orders WHERE user_id = ${db.idLit(user.id)} AND idem_key = ${db.q(idemKey)} LIMIT 0, 1`);
    if (prior) return result(await fullView(db, prior), { status: 200, meta: { idempotent_replay: true } });
  }

  const paymentMethod = oneOf(b.payment_method, 'payment_method', PAYMENT_METHODS, { required: true, label: 'Payment method' });
  const addr = await resolveAddress(ctx, user, b);
  const instructions = str(b.instructions, 'instructions', { max: 250, label: 'Delivery instructions' });
  const tip = intField(b.tip, 'tip', { min: 0, max: 100000, def: 0 }) || 0;

  const qt = await quote(db, {
    restaurant_id: b.restaurant_id, items: b.items, lat: addr.lat, lng: addr.lng, coupon: b.coupon, tip,
  });
  if (!qt.lines.length) throw new ApiError(400, 'VALIDATION', 'Your cart is empty.', { field: 'items' });
  if (!qt.open) throw new ApiError(409, 'RESTAURANT_CLOSED', `${qt.restaurant.name} is not accepting orders right now.`);
  if (!qt.serviceable) throw new ApiError(409, 'NOT_SERVICEABLE', `${qt.restaurant.name} doesn't deliver to this address.`);
  if (qt.problems.length) throw new ApiError(409, 'CART_PROBLEMS', 'Some items in your cart are unavailable.', { problems: qt.problems });
  if (qt.coupon && !qt.coupon.ok) throw new ApiError(400, 'INVALID_COUPON', qt.coupon.message, { coupon: qt.coupon.code });

  const rest = qt.restaurant;
  const rt = await fetchRoute({ lat: rest.lat, lng: rest.lng }, { lat: addr.lat, lng: addr.lng });
  const now = Date.now();
  const orderNo = `TG${now.toString(36).toUpperCase()}${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
  const rider = pickRider(orderNo);
  const addressText = [addr.line1, addr.landmark, addr.extra].filter(Boolean).join(', ').slice(0, 255);

  const order = await db.insert('orders', {
    user_id: user.id,
    restaurant_id: rest.id,
    order_no: orderNo,
    idem_key: idemKey,
    status: 'placed',
    items_total: qt.bill.items_total,
    delivery_fee: qt.bill.delivery_fee,
    taxes: qt.bill.taxes,
    discount: qt.bill.discount,
    tip: qt.bill.tip,
    total: qt.bill.total,
    coupon_code: qt.bill.coupon_code,
    payment_method: paymentMethod,
    payment_status: paymentMethod === 'cod' ? 'pay_on_delivery' : 'paid',
    address_text: addressText,
    dest_lat: addr.lat,
    dest_lng: addr.lng,
    instructions,
    placed_at: now,
    prep_sec: prepSeconds(rest.delivery_min),
    travel_sec: travelSeconds(rt.distance_m),
    distance_m: rt.distance_m,
    rider_name: rider.name,
    rider_phone: rider.phone,
    route_json: encodeRoute(rt.points),
  });

  const itemRows = qt.lines.map((l) => ({
    order_id: order.ROWID, item_id: l.item_id, name: l.name, price: l.price, qty: l.qty, is_veg: l.is_veg ? 1 : 0,
  }));
  await db.insertMany('order_items', itemRows);
  try { await clearCart(db, user.id); } catch (e) {
    console.warn(JSON.stringify({ msg: 'clear_cart_failed', err: e.message }));
  }

  // Build the view from what we just wrote (avoids an extra read).
  const restaurantRow = await db.one('restaurants', `SELECT * FROM restaurants WHERE ROWID = ${db.idLit(rest.id)}`);
  const full = {
    ...order,
    placed_at: now, prep_sec: prepSeconds(rest.delivery_min), travel_sec: travelSeconds(rt.distance_m),
    route: rt.points, restaurant: restaurantRow,
  };
  return result(orderView(full, { items: itemRows, restaurant: restaurantRow }), { status: 201 });
}

async function listOrders(ctx) {
  const user = await requireUser(ctx);
  const db = ctx.db;
  const orders = await db.select('orders',
    `SELECT * FROM orders WHERE user_id = ${db.idLit(user.id)} ORDER BY placed_at DESC LIMIT 0, 50`);
  if (!orders.length) return result([], { meta: { total: 0 } });
  await persistStatus(db, orders);
  const [items, restaurants] = await Promise.all([
    db.byIds('order_items', orders.map((o) => o.ROWID), 'order_id'),
    db.byIds('restaurants', orders.map((o) => o.restaurant_id)),
  ]);
  const itemsBy = new Map();
  for (const i of items) {
    const k = String(i.order_id);
    if (!itemsBy.has(k)) itemsBy.set(k, []);
    itemsBy.get(k).push(i);
  }
  const restBy = new Map(restaurants.map((r) => [String(r.ROWID), r]));
  const out = orders
    .sort((a, b) => (b.placed_at || 0) - (a.placed_at || 0))
    .map((o) => {
      const rest = restBy.get(String(o.restaurant_id)) || null;
      const its = (itemsBy.get(String(o.ROWID)) || []).sort((a, b) => String(a.ROWID).localeCompare(String(b.ROWID)));
      return orderView({ ...o, restaurant: rest }, { items: its, restaurant: rest, withRoute: false });
    });
  return result(out, { meta: { total: out.length } });
}

async function getOrder(ctx) {
  const user = await requireUser(ctx);
  const order = await loadOwnOrder(ctx, user);
  await persistStatus(ctx.db, [order]);
  return fullView(ctx.db, order);
}

async function cancelOrder(ctx) {
  const user = await requireUser(ctx);
  const order = await loadOwnOrder(ctx, user);
  if (order.status === 'cancelled') throw new ApiError(409, 'ALREADY_CANCELLED', 'This order is already cancelled.');
  const live = liveState(order);
  if (!live.can_cancel) {
    throw new ApiError(409, 'CANCEL_WINDOW_CLOSED', 'This order can no longer be cancelled — the restaurant has started preparing it.');
  }
  const now = Date.now();
  const patch = {
    ROWID: order.ROWID,
    status: 'cancelled',
    cancelled_at: now,
    payment_status: order.payment_status === 'paid' ? 'refunded' : 'cancelled',
  };
  await ctx.db.update('orders', patch);
  return fullView(ctx.db, { ...order, ...patch });
}

async function reviewOrder(ctx) {
  const user = await requireUser(ctx);
  const db = ctx.db;
  const order = await loadOwnOrder(ctx, user);
  const live = liveState(order);
  if (live.status !== 'delivered') throw new ApiError(409, 'NOT_DELIVERED', 'You can review an order once it has been delivered.');
  const b = ctx.body || {};
  const rating = intField(b.rating, 'rating', { required: true, min: 1, max: 5, label: 'Rating' });
  const comment = str(b.comment, 'comment', { max: 255, label: 'Comment' });
  const oid = db.idLit(order.ROWID);
  const existing = await db.one('reviews', `SELECT * FROM reviews WHERE order_id = ${oid} LIMIT 0, 1`);
  if (existing) throw new ApiError(409, 'ALREADY_REVIEWED', 'You have already reviewed this order.');

  const review = await db.insert('reviews', {
    order_id: order.ROWID, restaurant_id: order.restaurant_id, user_id: user.id,
    user_name: (user.name || 'Tastigo user').slice(0, 100), rating, comment,
  });

  const rest = await db.one('restaurants', `SELECT * FROM restaurants WHERE ROWID = ${db.idLit(order.restaurant_id)}`);
  if (rest) {
    const count = (Number(rest.rating_count) || 0) + 1;
    const avg = ((Number(rest.rating) || 0) * (count - 1) + rating) / count;
    await db.update('restaurants', { ROWID: rest.ROWID, rating: Math.round(avg * 10) / 10, rating_count: count });
    bustListCache();
  }
  if (order.status !== 'delivered') {
    await persistStatus(db, [order]);
  }
  return result(S.review(review), { status: 201 });
}

function register(router) {
  router.post('/api/orders', createOrder, { rate: [10, 60 * 1000] });
  router.get('/api/orders', listOrders);
  router.get('/api/orders/:id', getOrder);
  router.post('/api/orders/:id/cancel', cancelOrder, { rate: [20, 60 * 1000] });
  router.post('/api/orders/:id/review', reviewOrder, { rate: [10, 60 * 1000] });
}

module.exports = { register, orderView, persistStatus };
