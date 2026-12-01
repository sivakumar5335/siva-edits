'use strict';
/**
 * Auto-populate any location: if fewer than 6 restaurants are within 4 km, discover real OSM places
 * (Nominatim, then Overpass) and insert them with demo menus; top up with generated shops.
 */
const { TEMPLATES, GENERATED_SHOPS, fnv1a, slugify } = require('../seed/catalog');
const { haversine, inIndia, offset, fetchJson } = require('./geo');
const { encodeEmoji, encodeCuisines } = require('./serialize');
const { stripEmoji } = require('./validate');
const { q } = require('./db');

const MIN_NEARBY = 6;
const NEARBY_KM = 4;
const MAX_DISCOVERED = 18;
const LOCK_MS = 5 * 60 * 1000;
const NOMINATIM = 'https://nominatim.openstreetmap.org';
const OVERPASS = 'https://overpass-api.de/api/interpreter';

const locks = new Map(); // cell -> expiry
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const cellOf = (lat, lng) => `${Math.round(lat * 100)}-${Math.round(lng * 100)}`;

// ---------- template mapping ----------
const KEYWORDS = [
  ['biryani', /biry|mughl|hyderab|\bdum\b|kebab ?house/],
  ['seafood', /sea ?food|fish|prawn|crab|coastal|meen|kerala|malabar|chettinad/],
  ['pizza', /pizz|italian|pasta|domino/],
  ['burger', /burger|american|mcdonald|kfc|fried_chicken|wendy|fast ?food/],
  ['chinese', /chinese|asian|noodle|wok|thai|momo|dragon|szechuan|schezwan|korean|japanese|sushi/],
  ['desserts', /ice[_ ]?cream|dessert|cake|creamery|gelato|waffle|baskin|naturals/],
  ['sweets', /sweet|mithai|snack|chaat|halwa/],
  ['healthy', /salad|healthy|juice|vegan|smoothie|bowl/],
  ['rolls', /roll|kebab|kabab|shawarma|kathi|wrap|arab|grill|bbq|barbecue|tandoor/],
  ['cafe', /caf[eé]|coffee|tea\b|chai|bakery|brew|starbucks|bean/],
  ['southindian', /south_indian|south indian|dosa|idli|tiffin|bhavan|saravana|udupi|vilas|mess\b|meals|sangeetha|anjappar/],
  ['northindian', /north_indian|north indian|punjab|dhaba|indian|thali|curry/],
];

function pickTemplate(name, cuisine, type, h) {
  const hay = `${String(cuisine || '').toLowerCase()} ${String(name || '').toLowerCase()}`;
  for (const [tpl, re] of KEYWORDS) if (re.test(hay)) return tpl;
  if (type === 'cafe') return 'cafe';
  if (type === 'fast_food') return ['burger', 'rolls', 'chinese'][h % 3];
  return ['southindian', 'northindian', 'biryani', 'chinese'][h % 4];
}

const OFFERS = ['', '20% OFF UPTO ₹50', '', '₹60 OFF ABOVE ₹349', 'FLAT ₹40 OFF', '', '10% OFF ON ALL ORDERS', '15% OFF UPTO ₹75'];
const VEG_OK = new Set(['southindian', 'northindian', 'pizza', 'burger', 'chinese', 'desserts', 'sweets', 'healthy', 'cafe']);

/** Derive the deterministic attributes of a discovered/generated shop from its slug hash. */
function deriveAttrs(slug, template, forceVeg = false) {
  const h = fnv1a(slug);
  const allVeg = TEMPLATES[template].categories.every((c) => c.items.every((i) => i.veg));
  return {
    rating: Math.round((3.6 + (h % 12) / 10) * 10) / 10,                 // 3.6–4.7
    rating_count: 40 + ((h >>> 4) % 2960),
    delivery_min: 18 + ((h >>> 9) % 16),                                  // 18–33
    cost_for_two: (200 + ((h >>> 13) % 9) * 50) * 100,                    // ₹200–₹600
    offer_text: OFFERS[(h >>> 17) % OFFERS.length],
    promoted: h % 7 === 0 ? 1 : 0,
    is_veg: allVeg || forceVeg || (VEG_OK.has(template) && ((h >>> 21) % 5 === 0)) ? 1 : 0,
    priceFactor: 0.9 + ((h >>> 24) % 21) / 100,                           // 0.90–1.10
  };
}

// ---------- discovery ----------
async function nominatimBounded(term, lat, lng) {
  const d = 0.03;
  const params = new URLSearchParams({
    q: term, format: 'jsonv2', addressdetails: '1', extratags: '1', limit: '40', bounded: '1', countrycodes: 'in',
    viewbox: [lng - d, lat + d, lng + d, lat - d].map((n) => n.toFixed(5)).join(','),
  });
  const rows = await fetchJson(`${NOMINATIM}/search?${params}`, { timeout: 4000 });
  return (Array.isArray(rows) ? rows : [])
    .filter((p) => (p.category || p.class) === 'amenity' && ['restaurant', 'fast_food', 'cafe'].includes(p.type) && p.name)
    .map((p) => {
      const a = p.address || {};
      const area = a.suburb || a.neighbourhood || a.quarter || a.city_district || a.city || a.town || '';
      return {
        osmType: p.osm_type || 'node', osmId: p.osm_id, name: p.name, type: p.type,
        cuisine: (p.extratags && p.extratags.cuisine) || '',
        veg: p.extratags && /^(only|yes)$/.test(p.extratags['diet:vegetarian'] || ''),
        lat: Number(p.lat), lng: Number(p.lon), area,
        street: a.road || '',
      };
    });
}

async function overpass(lat, lng) {
  const sel = `["amenity"~"restaurant|fast_food|cafe"]["name"](around:2500,${lat},${lng})`;
  const ql = `[out:json][timeout:8];(node${sel};way${sel};);out center 60;`;
  const j = await fetchJson(OVERPASS, {
    method: 'POST', timeout: 8000, body: new URLSearchParams({ data: ql }).toString(),
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
  });
  return ((j && j.elements) || []).map((e) => {
    const t = e.tags || {};
    const la = e.lat !== undefined ? e.lat : e.center && e.center.lat;
    const lo = e.lon !== undefined ? e.lon : e.center && e.center.lon;
    return {
      osmType: e.type, osmId: e.id, name: t.name, type: t.amenity, cuisine: t.cuisine || '',
      veg: /^(only|yes)$/.test(t['diet:vegetarian'] || ''),
      lat: Number(la), lng: Number(lo),
      area: t['addr:suburb'] || t['addr:neighbourhood'] || t['addr:city'] || '',
      street: t['addr:street'] || '',
    };
  }).filter((p) => p.name && Number.isFinite(p.lat) && Number.isFinite(p.lng));
}

async function discover(lat, lng) {
  const found = [];
  for (const [i, term] of ['restaurant', 'cafe'].entries()) {
    if (i > 0) await sleep(1100); // Nominatim usage policy: ≤1 req/s
    try { found.push(...(await nominatimBounded(term, lat, lng))); } catch (e) {
      console.warn(JSON.stringify({ msg: 'places_nominatim_failed', term, err: e.message }));
    }
  }
  const dedupe = (list) => {
    const seen = new Set();
    return list.filter((p) => {
      const k = `${p.osmType}${p.osmId}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  };
  let places = dedupe(found);
  if (places.length < 8) {
    try { places = dedupe([...places, ...(await overpass(lat, lng))]); } catch (e) {
      console.warn(JSON.stringify({ msg: 'places_overpass_failed', err: e.message }));
    }
  }
  return places
    .map((p) => ({ ...p, name: stripEmoji(p.name).trim().slice(0, 120), km: haversine(lat, lng, p.lat, p.lng) }))
    .filter((p) => p.name && inIndia(p.lat, p.lng) && p.km <= 4)
    .sort((a, b) => a.km - b.km)
    .slice(0, MAX_DISCOVERED);
}

function osmSpec(p, fallbackArea) {
  const typeLetter = String(p.osmType || 'node')[0].toLowerCase();
  const slug = `osm-${typeLetter}${p.osmId}`;
  const h = fnv1a(slug);
  const template = pickTemplate(p.name, p.cuisine, p.type, h);
  const t = TEMPLATES[template];
  const a = deriveAttrs(slug, template, p.veg);
  const area = String(p.area || fallbackArea || 'Nearby').slice(0, 100);
  return {
    template, priceFactor: a.priceFactor,
    row: {
      name: p.name, slug, cuisines: t.cuisines, emoji: t.emoji, color: t.color,
      rating: a.rating, rating_count: a.rating_count, delivery_min: a.delivery_min, cost_for_two: a.cost_for_two,
      lat: Number(p.lat.toFixed(6)), lng: Number(p.lng.toFixed(6)), area,
      address: (p.street ? `${p.street}, ${area}` : area).slice(0, 255),
      is_veg: a.is_veg, is_open: 1, offer_text: a.offer_text, promoted: a.promoted,
    },
  };
}

function generatedSpecs(lat, lng, cell, count, area) {
  const out = [];
  const start = fnv1a(cell) % GENERATED_SHOPS.length;
  for (let i = 0; i < count; i++) {
    const shop = GENERATED_SHOPS[(start + i) % GENERATED_SHOPS.length];
    const slug = `gen-${cell}-${i}`;
    const h = fnv1a(slug);
    const km = 0.4 + (h % 1801) / 1000;          // 0.4–2.2 km
    const deg = (h >>> 11) % 360;
    const pt = offset(lat, lng, km, deg);
    const t = TEMPLATES[shop.template];
    const a = deriveAttrs(slug, shop.template);
    out.push({
      template: shop.template, priceFactor: a.priceFactor,
      row: {
        name: shop.name, slug, cuisines: t.cuisines, emoji: t.emoji, color: t.color,
        rating: a.rating, rating_count: a.rating_count, delivery_min: a.delivery_min, cost_for_two: a.cost_for_two,
        lat: Number(pt.lat.toFixed(6)), lng: Number(pt.lng.toFixed(6)), area: area || 'Nearby',
        address: area || 'Nearby', is_veg: a.is_veg, is_open: 1, offer_text: a.offer_text, promoted: a.promoted,
      },
    });
  }
  return out;
}

/**
 * Insert restaurants + categories + items. specs: [{ row, template, priceFactor }]
 * row.cuisines is an array and row.emoji raw; both are encoded here. Veg-only restaurants skip non-veg items.
 */
async function insertRestaurantsWithMenus(db, specs) {
  if (!specs.length) return { restaurants: 0, categories: 0, items: 0 };
  const inserted = await db.insertMany('restaurants', specs.map((s) => ({
    ...s.row,
    cuisines: encodeCuisines(s.row.cuisines),
    emoji: encodeEmoji(s.row.emoji),
  })));

  const catRows = [];
  const catMeta = [];
  inserted.forEach((r, idx) => {
    const spec = specs[idx];
    const veg = spec.row.is_veg === 1 || spec.row.is_veg === true;
    TEMPLATES[spec.template].categories.forEach((c, ci) => {
      const items = c.items.filter((it) => !veg || it.veg);
      if (!items.length) return;
      catRows.push({ restaurant_id: r.ROWID, name: c.name, sort: ci });
      catMeta.push({ restaurantId: r.ROWID, items, factor: spec.priceFactor || 1 });
    });
  });
  const cats = await db.insertMany('menu_categories', catRows);

  const itemRows = [];
  cats.forEach((c, idx) => {
    const meta = catMeta[idx];
    meta.items.forEach((it, ii) => {
      itemRows.push({
        restaurant_id: meta.restaurantId,
        category_id: c.ROWID,
        name: it.name,
        description: it.description,
        emoji: encodeEmoji(it.emoji),
        price: Math.round(it.price * meta.factor) * 100,
        is_veg: it.veg ? 1 : 0,
        bestseller: it.bestseller ? 1 : 0,
        in_stock: 1,
        sort: ii,
      });
    });
  });
  await db.insertMany('menu_items', itemRows);
  return { restaurants: inserted.length, categories: cats.length, items: itemRows.length };
}

function countWithin(rows, lat, lng, km = NEARBY_KM) {
  return rows.filter((r) => haversine(lat, lng, Number(r.lat), Number(r.lng)) <= km).length;
}

/**
 * Seeded-city coverage: when ≥6 hand-curated catalogue restaurants (non osm-/gen- slugs) can deliver here
 * (within MAX_DELIVERY_KM), the seeded city is already covered and no OSM discovery runs.
 * Keeps the seeded Chennai demo free of auto-inserted shops.
 */
function seededCovered(rows, lat, lng) {
  const maxKm = Number(process.env.MAX_DELIVERY_KM) > 0 ? Number(process.env.MAX_DELIVERY_KM) : 12;
  const curated = rows.filter((r) => !/^(osm|gen)-/.test(String(r.slug || '')));
  return countWithin(curated, lat, lng, maxKm) >= MIN_NEARBY;
}

/**
 * Ensure ≥6 restaurants within 4 km of (lat,lng). `rows` = restaurants already loaded around the point.
 * Returns the number of restaurants inserted (0 when nothing was needed / possible).
 */
async function ensureNearby(db, lat, lng, rows) {
  if (!inIndia(lat, lng)) return 0;
  if (countWithin(rows, lat, lng) >= MIN_NEARBY) return 0;
  if (seededCovered(rows, lat, lng)) return 0;
  const cell = cellOf(lat, lng);
  const now = Date.now();
  if ((locks.get(cell) || 0) > now) return 0;
  locks.set(cell, now + LOCK_MS);
  for (const [k, exp] of locks) if (exp < now) locks.delete(k);

  try {
    const places = await discover(lat, lng);
    const fallbackArea = (places.find((p) => p.area) || {}).area || 'Nearby';
    let specs = places.map((p) => osmSpec(p, fallbackArea));

    // Skip slugs that already exist.
    const existingSlugs = new Set(rows.map((r) => r.slug));
    if (specs.length) {
      const found = await db.select('restaurants',
        `SELECT slug FROM restaurants WHERE slug IN (${specs.map((s) => q(s.row.slug)).join(',')})`);
      found.forEach((r) => existingSlugs.add(r.slug));
    }
    specs = specs.filter((s) => !existingSlugs.has(s.row.slug));

    const have = countWithin(rows, lat, lng) + specs.length;
    if (have < MIN_NEARBY) {
      const gens = generatedSpecs(lat, lng, cell, MIN_NEARBY - have,fallbackArea)
        .filter((s) => !existingSlugs.has(s.row.slug));
      specs.push(...gens);
    }
    const res = await insertRestaurantsWithMenus(db, specs);
    console.log(JSON.stringify({ msg: 'ensure_nearby', cell, discovered: places.length, inserted: res.restaurants }));
    return res.restaurants;
  } catch (e) {
    console.error(JSON.stringify({ msg: 'ensure_nearby_failed', cell, err: e.message }));
    return 0;
  }
}

module.exports = {
  ensureNearby, insertRestaurantsWithMenus, pickTemplate, deriveAttrs, generatedSpecs, osmSpec, cellOf, countWithin, seededCovered,
  MIN_NEARBY, NEARBY_KM,
};
