'use strict';
const { ApiError, result } = require('../lib/http');
const { resolveUser, requireUser, invalidateUser } = require('../lib/auth');
const { inIndia } = require('../lib/geo');
const S = require('../lib/serialize');
const { str, numField, oneOf, bool, isId, latLng } = require('../lib/validate');
const { decorate } = require('./restaurants');

const MAX_ADDRESSES = 10;
const LABELS = ['Home', 'Work', 'Other'];
const PHONE_RE = /^\+?[0-9][0-9 -]{6,17}$/;

// ---------- me ----------
async function getMe(ctx) {
  const user = await resolveUser(ctx);
  return { authenticated: !!user, user: S.user(user) };
}

async function patchMe(ctx) {
  const user = await requireUser(ctx);
  const b = ctx.body || {};
  const patch = { ROWID: user.id };
  if (b.name !== undefined) patch.name = str(b.name, 'name', { required: true, min: 2, max: 100, label: 'Name' });
  if (b.phone !== undefined) patch.phone = str(b.phone, 'phone', { max: 20, pattern: PHONE_RE, label: 'Phone number' });
  if (Object.keys(patch).length > 1) {
    await ctx.db.update('users', patch);
    invalidateUser(user.catalyst_user_id);
  }
  const updated = { ...user, ...patch };
  return { authenticated: true, user: S.user(updated) };
}

// ---------- addresses ----------
async function listAddresses(db, userId) {
  const rows = await db.selectAll('addresses', `user_id = ${db.idLit(userId)}`);
  return rows
    .sort((a, b) => (S.flag(b.is_default) ? 1 : 0) - (S.flag(a.is_default) ? 1 : 0) || String(a.CREATEDTIME || '').localeCompare(String(b.CREATEDTIME || '')));
}

function coords(b, required) {
  const lat = numField(b.lat, 'lat', { required, min: -90, max: 90, label: 'Latitude' });
  const lng = numField(b.lng, 'lng', { required, min: -180, max: 180, label: 'Longitude' });
  if (lat === null && lng === null) return null;
  if (lat === null || lng === null || !inIndia(lat, lng)) {
    throw new ApiError(400, 'VALIDATION', 'We only deliver within India — please pick a location in India.', { field: 'lat' });
  }
  return { lat, lng };
}

async function getAddresses(ctx) {
  const user = await requireUser(ctx);
  return (await listAddresses(ctx.db, user.id)).map(S.address);
}

async function unsetOtherDefaults(db, rows, keepId) {
  const updates = rows.filter((r) => String(r.ROWID) !== String(keepId) && S.flag(r.is_default))
    .map((r) => ({ ROWID: r.ROWID, is_default: 0 }));
  if (updates.length) await db.updateMany('addresses', updates);
}

async function createAddress(ctx) {
  const user = await requireUser(ctx);
  const b = ctx.body || {};
  const line1 = str(b.line1, 'line1', { required: true, min: 4, max: 255, label: 'Address' });
  const landmark = str(b.landmark, 'landmark', { max: 255, label: 'Landmark' });
  const label = oneOf(b.label, 'label', LABELS, { def: 'Other', label: 'Label' });
  const pt = coords(b, true);
  const db = ctx.db;
  const rows = await listAddresses(db, user.id);
  if (rows.length >= MAX_ADDRESSES) throw new ApiError(409, 'LIMIT_REACHED', `You can save up to ${MAX_ADDRESSES} addresses.`);
  const makeDefault = rows.length === 0 || bool(b.is_default);
  const row = await db.insert('addresses', {
    user_id: user.id, label, line1, landmark, lat: pt.lat, lng: pt.lng, is_default: makeDefault ? 1 : 0,
  });
  if (makeDefault) await unsetOtherDefaults(db, rows, row.ROWID);
  return result(S.address(row), { status: 201 });
}

async function ownAddress(ctx, user) {
  const { id } = ctx.params;
  if (!isId(id)) throw new ApiError(404, 'NOT_FOUND', 'Address not found.');
  const row = await ctx.db.one('addresses', `SELECT * FROM addresses WHERE ROWID = ${id}`);
  if (!row || String(row.user_id) !== String(user.id)) throw new ApiError(404, 'NOT_FOUND', 'Address not found.');
  return row;
}

async function updateAddress(ctx) {
  const user = await requireUser(ctx);
  const row = await ownAddress(ctx, user);
  const b = ctx.body || {};
  const patch = { ROWID: row.ROWID };
  if (b.line1 !== undefined) patch.line1 = str(b.line1, 'line1', { required: true, min: 4, max: 255, label: 'Address' });
  if (b.landmark !== undefined) patch.landmark = str(b.landmark, 'landmark', { max: 255, label: 'Landmark' });
  if (b.label !== undefined) patch.label = oneOf(b.label, 'label', LABELS, { required: true, label: 'Label' });
  if (b.lat !== undefined || b.lng !== undefined) Object.assign(patch, coords(b, true));
  const makeDefault = bool(b.is_default) && !S.flag(row.is_default);
  if (makeDefault) patch.is_default = 1;
  const updated = await ctx.db.update('addresses', patch);
  if (makeDefault) await unsetOtherDefaults(ctx.db, await listAddresses(ctx.db, user.id), row.ROWID);
  return S.address({ ...row, ...updated, ...patch });
}

async function deleteAddress(ctx) {
  const user = await requireUser(ctx);
  const row = await ownAddress(ctx, user);
  await ctx.db.remove('addresses', row.ROWID);
  if (S.flag(row.is_default)) {
    const rest = await listAddresses(ctx.db, user.id);
    if (rest.length) {
      const newest = rest.slice().sort((a, b) => String(b.CREATEDTIME || '').localeCompare(String(a.CREATEDTIME || '')))[0];
      await ctx.db.update('addresses', { ROWID: newest.ROWID, is_default: 1 });
    }
  }
  return { id: String(row.ROWID), deleted: true };
}

// ---------- favourites ----------
async function getFavourites(ctx) {
  const user = await requireUser(ctx);
  const favs = await ctx.db.selectAll('favourites', `user_id = ${ctx.db.idLit(user.id)}`);
  const rows = await ctx.db.byIds('restaurants', favs.map((f) => f.restaurant_id));
  const pos = latLng(ctx.query.lat, ctx.query.lng);
  return rows.map((r) => decorate(r, pos, { favourite: true })).sort((a, b) => a.name.localeCompare(b.name));
}

async function toggleFavourite(ctx) {
  const user = await requireUser(ctx);
  const { id } = ctx.params;
  if (!isId(id)) throw new ApiError(404, 'NOT_FOUND', 'Restaurant not found.');
  const db = ctx.db;
  const rest = await db.one('restaurants', `SELECT ROWID FROM restaurants WHERE ROWID = ${id}`);
  if (!rest) throw new ApiError(404, 'NOT_FOUND', 'Restaurant not found.');
  const existing = await db.select('favourites',
    `SELECT * FROM favourites WHERE user_id = ${db.idLit(user.id)} AND restaurant_id = ${id} LIMIT 0, 10`);
  if (existing.length) {
    await db.remove('favourites', existing.map((f) => f.ROWID));
    return { restaurant_id: id, favourite: false };
  }
  await db.insert('favourites', { user_id: user.id, restaurant_id: id });
  return { restaurant_id: id, favourite: true };
}

function register(router) {
  router.get('/api/me', getMe);
  router.patch('/api/me', patchMe, { rate: [30, 60 * 1000] });
  router.get('/api/addresses', getAddresses);
  router.post('/api/addresses', createAddress, { rate: [30, 60 * 1000] });
  router.patch('/api/addresses/:id', updateAddress, { rate: [60, 60 * 1000] });
  router.delete('/api/addresses/:id', deleteAddress, { rate: [60, 60 * 1000] });
  router.get('/api/favourites', getFavourites);
  router.post('/api/favourites/:id/toggle', toggleFavourite, { rate: [60, 60 * 1000] });
}

module.exports = { register };
