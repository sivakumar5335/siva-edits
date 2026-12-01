'use strict';
const crypto = require('crypto');
const { ApiError, result } = require('../lib/http');
const { requireAdmin } = require('../lib/auth');
const { insertRestaurantsWithMenus } = require('../lib/places');
const S = require('../lib/serialize');
const { isId, bool } = require('../lib/validate');
const { seedRestaurants, seedCoupons } = require('../seed/catalog');
const { bustListCache } = require('./restaurants');

/** Timing-safe comparison (hash both sides so lengths always match). */
function safeEqual(a, b) {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb) && String(a).length === String(b).length;
}

function checkSeedToken(headerValue, envToken = process.env.SEED_TOKEN) {
  const expected = String(envToken || '').trim();
  if (!expected) throw new ApiError(403, 'SEED_DISABLED', 'Seeding is disabled.');
  const given = String(headerValue || '').trim();
  if (!given || !safeEqual(given, expected)) throw new ApiError(403, 'FORBIDDEN', 'Invalid seed token.');
}

async function seed(ctx) {
  checkSeedToken(ctx.req.headers['x-seed-token']);
  const db = ctx.db;
  const seeds = seedRestaurants();
  const [couponCount, existing] = await Promise.all([
    db.count('coupons'),
    db.select('restaurants', `SELECT ROWID FROM restaurants WHERE slug = ${db.q(seeds[0].row.slug)} LIMIT 0, 1`),
  ]);
  if (couponCount > 0 || existing.length) throw new ApiError(409, 'ALREADY_SEEDED', 'The catalogue has already been seeded.');

  const coupons = await db.insertMany('coupons', seedCoupons());
  const res = await insertRestaurantsWithMenus(db, seeds);
  bustListCache();
  return result({ coupons: coupons.length, ...res }, { status: 201 });
}

async function toggleStock(ctx) {
  await requireAdmin(ctx);
  const { id } = ctx.params;
  if (!isId(id)) throw new ApiError(404, 'NOT_FOUND', 'Item not found.');
  const item = await ctx.db.one('menu_items', `SELECT * FROM menu_items WHERE ROWID = ${id}`);
  if (!item) throw new ApiError(404, 'NOT_FOUND', 'Item not found.');
  const body = ctx.body || {};
  const next = body.in_stock !== undefined ? bool(body.in_stock) : !S.flag(item.in_stock);
  await ctx.db.update('menu_items', { ROWID: item.ROWID, in_stock: next ? 1 : 0 });
  return S.menuItem({ ...item, in_stock: next ? 1 : 0 });
}

function register(router) {
  router.post('/api/admin/seed', seed, { rate: [5, 60 * 1000] });
  router.patch('/api/admin/items/:id/stock', toggleStock, { rate: [60, 60 * 1000] });
}

module.exports = { register, checkSeedToken, safeEqual };
