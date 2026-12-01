'use strict';
const { ApiError, result } = require('../lib/http');
const { resolveUser } = require('../lib/auth');
const { haversine, inIndia } = require('../lib/geo');
const { ensureNearby } = require('../lib/places');
const { config } = require('../lib/pricing');
const S = require('../lib/serialize');
const { latLng, isId, stripEmoji } = require('../lib/validate');
const { TEMPLATES } = require('../seed/catalog');

const BOX = 0.16;
const LIST_TTL = 30 * 1000;
const DEFAULT_CENTER = { lat: 13.0475, lng: 80.2400 }; // Chennai (used when the client has no location)
const listCache = new Map(); // cell -> { at, rows }

function bustListCache() { listCache.clear(); }

const cellKey = (lat, lng) => `${Math.round(lat * 100)},${Math.round(lng * 100)}`;

async function rowsAround(db, lat, lng, { fresh = false } = {}) {
  const key = cellKey(lat, lng);
  const hit = listCache.get(key);
  if (!fresh && hit && Date.now() - hit.at < LIST_TTL) return hit.rows;
  const where = `lat >= ${(lat - BOX).toFixed(6)} AND lat <= ${(lat + BOX).toFixed(6)} AND lng >= ${(lng - BOX).toFixed(6)} AND lng <= ${(lng + BOX).toFixed(6)}`;
  const rows = await db.selectAll('restaurants', where);
  listCache.set(key, { at: Date.now(), rows });
  if (listCache.size > 300) listCache.delete(listCache.keys().next().value);
  return rows;
}

/** Restaurants around a point (with ensureNearby), decorated. pos=null -> Chennai, no auto-populate, all serviceable. */
async function loadNearby(ctx, pos) {
  const center = pos || DEFAULT_CENTER;
  let rows = await rowsAround(ctx.db, center.lat, center.lng);
  if (pos && inIndia(pos.lat, pos.lng)) {
    const added = await ensureNearby(ctx.db, pos.lat, pos.lng, rows);
    if (added > 0) {
      bustListCache();
      rows = await rowsAround(ctx.db, pos.lat, pos.lng, { fresh: true });
    }
  }
  return rows.map((r) => decorate(r, pos));
}

/** Serialise + distance_km / eta_min / serviceable. */
function decorate(row, pos, extra = {}) {
  const maxKm = config().maxKm;
  const prep = Number(row.delivery_min) || 0;
  if (!pos) {
    return S.restaurant(row, { distance_km: null, eta_min: prep + 10, serviceable: true, ...extra });
  }
  const km = haversine(pos.lat, pos.lng, Number(row.lat), Number(row.lng));
  return S.restaurant(row, {
    distance_km: Math.round(km * 10) / 10,
    eta_min: prep + Math.ceil(km * 3.5),
    serviceable: km <= maxKm,
    ...extra,
  });
}

async function favouriteSet(ctx) {
  const user = await resolveUser(ctx);
  if (!user) return null;
  const favs = await ctx.db.selectAll('favourites', `user_id = ${ctx.db.idLit(user.id)}`);
  return new Set(favs.map((f) => String(f.restaurant_id)));
}

const relevance = (r) => (r.promoted ? 2 : 0) + r.rating - (r.distance_km || 0) * 0.08;

function textMatch(r, term) {
  const t = term.toLowerCase();
  return r.name.toLowerCase().includes(t)
    || r.cuisines.some((c) => c.toLowerCase().includes(t))
    || r.area.toLowerCase().includes(t);
}

const on = (v) => v === '1' || v === 'true' || v === 'yes' || v === 'on';

async function list(ctx) {
  const qy = ctx.query;
  const pos = latLng(qy.lat, qy.lng);
  let items = (await loadNearby(ctx, pos)).filter((r) => r.serviceable);

  if (qy.cuisine) {
    const c = String(qy.cuisine).toLowerCase();
    items = items.filter((r) => r.cuisines.some((x) => x.toLowerCase() === c));
  }
  if (on(qy.veg)) items = items.filter((r) => r.is_veg);
  if (qy.rating && (on(qy.rating) || Number(qy.rating) >= 4)) items = items.filter((r) => r.rating >= 4);
  if (on(qy.fast)) items = items.filter((r) => r.eta_min <= 30);
  if (on(qy.offers)) items = items.filter((r) => !!r.offer_text);
  if (qy.maxcost && Number(qy.maxcost) > 0) items = items.filter((r) => r.cost_for_two <= Number(qy.maxcost));
  const term = stripEmoji(String(qy.q || '')).trim();
  if (term) items = items.filter((r) => textMatch(r, term));

  const sorts = {
    rating: (a, b) => b.rating - a.rating || a.eta_min - b.eta_min,
    time: (a, b) => a.eta_min - b.eta_min || b.rating - a.rating,
    cost_low: (a, b) => a.cost_for_two - b.cost_for_two || b.rating - a.rating,
    cost_high: (a, b) => b.cost_for_two - a.cost_for_two || b.rating - a.rating,
  };
  items.sort(sorts[qy.sort] || ((a, b) => relevance(b) - relevance(a)));

  const favs = await favouriteSet(ctx);
  items = items.map((r) => ({ ...r, favourite: favs ? favs.has(r.id) : false }));
  return result(items, { meta: { total: items.length, lat: pos ? pos.lat : null, lng: pos ? pos.lng : null } });
}

async function detail(ctx) {
  const { id } = ctx.params;
  if (!isId(id)) throw new ApiError(404, 'NOT_FOUND', 'Restaurant not found.');
  const db = ctx.db;
  const row = await db.one('restaurants', `SELECT * FROM restaurants WHERE ROWID = ${id}`);
  if (!row) throw new ApiError(404, 'NOT_FOUND', 'Restaurant not found.');
  const pos = latLng(ctx.query.lat, ctx.query.lng);

  const [cats, items, reviews, favs] = await Promise.all([
    db.selectAll('menu_categories', `restaurant_id = ${id}`),
    db.selectAll('menu_items', `restaurant_id = ${id}`),
    db.select('reviews', `SELECT * FROM reviews WHERE restaurant_id = ${id} ORDER BY CREATEDTIME DESC LIMIT 0, 10`),
    favouriteSet(ctx),
  ]);

  const byCat = new Map();
  for (const it of items) {
    const k = String(it.category_id);
    if (!byCat.has(k)) byCat.set(k, []);
    byCat.get(k).push(S.menuItem(it));
  }
  const menu = cats
    .sort((a, b) => a.sort - b.sort || String(a.ROWID).localeCompare(String(b.ROWID)))
    .map((c) => ({
      id: String(c.ROWID),
      name: c.name,
      sort: c.sort,
      items: (byCat.get(String(c.ROWID)) || []).sort((a, b) => a.sort - b.sort),
    }))
    .filter((c) => c.items.length);

  return {
    ...decorate(row, pos, { favourite: favs ? favs.has(String(row.ROWID)) : false }),
    menu,
    reviews: reviews.map(S.review),
  };
}

const CUISINE_EMOJI = {};
for (const t of Object.values(TEMPLATES)) for (const c of t.cuisines) if (!CUISINE_EMOJI[c]) CUISINE_EMOJI[c] = t.emoji;
Object.assign(CUISINE_EMOJI, {
  Hyderabadi: '🍛', Tiffin: '🥞', Meals: '🍱', Tandoor: '🍢', Pasta: '🍝', 'Fast Food': '🍟', Thai: '🥡',
  Juices: '🧃', Continental: '🥪', Beverages: '🥤',
});

async function cuisines(ctx) {
  const pos = latLng(ctx.query.lat, ctx.query.lng);
  const items = (await loadNearby(ctx, pos)).filter((r) => r.serviceable);
  const counts = new Map();
  for (const r of items) for (const c of r.cuisines) counts.set(c, (counts.get(c) || 0) + 1);
  return [...counts.entries()]
    .map(([name, count]) => ({ name, count, emoji: CUISINE_EMOJI[name] || '🍽️' }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

function likeTerm(s) {
  return stripEmoji(s).replace(/['*%\\?]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 50);
}

async function search(ctx) {
  const raw = String(ctx.query.q || '').trim();
  const term = likeTerm(raw);
  if (term.length < 2) throw new ApiError(400, 'VALIDATION', 'Type at least 2 characters to search.', { field: 'q' });
  const pos = latLng(ctx.query.lat, ctx.query.lng);
  const nearby = (await loadNearby(ctx, pos)).filter((r) => r.serviceable);
  const byId = new Map(nearby.map((r) => [r.id, r]));

  const restaurants = nearby.filter((r) => textMatch(r, term))
    .sort((a, b) => relevance(b) - relevance(a)).slice(0, 20);

  const variants = [...new Set([term, term.toLowerCase(), term.replace(/\b\w/g, (c) => c.toUpperCase())])];
  const likeSql = variants.map((v) => `name LIKE ${ctx.db.q(`*${v}*`)}`).join(' OR ');
  const rows = await ctx.db.select('menu_items', `SELECT * FROM menu_items WHERE (${likeSql}) AND in_stock = 1 LIMIT 0, 300`);
  const dishes = rows
    .filter((i) => byId.has(String(i.restaurant_id)))
    .map((i) => {
      const r = byId.get(String(i.restaurant_id));
      return S.menuItem(i, {
        restaurant: {
          id: r.id, name: r.name, emoji: r.emoji, color: r.color, area: r.area, rating: r.rating,
          distance_km: r.distance_km, eta_min: r.eta_min, is_open: r.is_open, is_veg: r.is_veg,
        },
        _rel: relevance(r) + (i.bestseller ? 0.5 : 0),
      });
    })
    .sort((a, b) => b._rel - a._rel)
    .slice(0, 30)
    .map(({ _rel, ...d }) => d);

  return { restaurants, dishes };
}

function register(router) {
  router.get('/api/restaurants', list);
  router.get('/api/restaurants/:id', detail);
  router.get('/api/cuisines', cuisines);
  router.get('/api/search', search);
}

module.exports = { register, loadNearby, decorate, bustListCache, DEFAULT_CENTER };
