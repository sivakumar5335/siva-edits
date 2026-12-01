'use strict';
/**
 * Emoji storage (Data Store cannot hold 4-byte UTF-8) and API serialisers.
 * Emoji are stored as "u:" + hex codepoints joined by "-" (🍛 -> u:1f35b, 🌶️ -> u:1f336-fe0f).
 */

const ENC_RE = /^u:[0-9a-f]{1,6}(?:-[0-9a-f]{1,6})*$/i;

function encodeEmoji(str) {
  if (str === null || str === undefined || str === '') return '';
  const s = String(str);
  if (ENC_RE.test(s)) return s.toLowerCase();
  return 'u:' + Array.from(s).map((ch) => ch.codePointAt(0).toString(16)).join('-');
}

function decodeEmoji(v) {
  if (v === null || v === undefined) return '';
  const s = String(v);
  if (!ENC_RE.test(s)) return s;
  try {
    return String.fromCodePoint(...s.slice(2).split('-').map((h) => parseInt(h, 16)));
  } catch {
    return '';
  }
}

const flag = (v) => v === 1 || v === '1' || v === true || v === 'true';

/** ',A,B,C,' <-> ['A','B','C'] */
function encodeCuisines(list) {
  const arr = (Array.isArray(list) ? list : String(list || '').split(',')).map((c) => String(c).trim()).filter(Boolean);
  return arr.length ? `,${arr.join(',')},` : '';
}
function decodeCuisines(s) {
  return String(s || '').split(',').map((c) => c.trim()).filter(Boolean);
}

const isDemoSlug = (slug) => /^(osm|gen)-/.test(String(slug || ''));
const str = (v) => (v === null || v === undefined ? '' : String(v));
const id = (v) => (v === null || v === undefined || v === '' ? null : String(v));

function restaurant(r, extra = {}) {
  if (!r) return null;
  return {
    id: id(r.ROWID),
    name: str(r.name),
    slug: str(r.slug),
    cuisines: decodeCuisines(r.cuisines),
    emoji: decodeEmoji(r.emoji) || '🍽️',
    color: str(r.color) || '#fc8019',
    rating: Number(r.rating) || 0,
    rating_count: Number(r.rating_count) || 0,
    delivery_min: Number(r.delivery_min) || 0,
    cost_for_two: Number(r.cost_for_two) || 0,
    lat: Number(r.lat),
    lng: Number(r.lng),
    area: str(r.area),
    address: str(r.address),
    is_veg: flag(r.is_veg),
    is_open: flag(r.is_open),
    offer_text: str(r.offer_text),
    promoted: flag(r.promoted),
    is_demo: isDemoSlug(r.slug),
    ...extra,
  };
}

/** Compact restaurant summary (dish search results, orders). */
function restaurantSummary(r, extra = {}) {
  if (!r) return null;
  return {
    id: id(r.ROWID),
    name: str(r.name),
    emoji: decodeEmoji(r.emoji) || '🍽️',
    color: str(r.color) || '#fc8019',
    area: str(r.area),
    address: str(r.address),
    lat: Number(r.lat),
    lng: Number(r.lng),
    rating: Number(r.rating) || 0,
    is_open: flag(r.is_open),
    ...extra,
  };
}

function menuItem(i, extra = {}) {
  return {
    id: id(i.ROWID),
    restaurant_id: id(i.restaurant_id),
    category_id: id(i.category_id),
    name: str(i.name),
    description: str(i.description),
    emoji: decodeEmoji(i.emoji) || '🍽️',
    price: Number(i.price) || 0,
    is_veg: flag(i.is_veg),
    bestseller: flag(i.bestseller),
    in_stock: flag(i.in_stock),
    sort: Number(i.sort) || 0,
    ...extra,
  };
}

function address(a) {
  return {
    id: id(a.ROWID),
    label: str(a.label) || 'Other',
    line1: str(a.line1),
    landmark: str(a.landmark),
    lat: Number(a.lat),
    lng: Number(a.lng),
    is_default: flag(a.is_default),
  };
}

function review(r) {
  return {
    id: id(r.ROWID),
    order_id: id(r.order_id),
    restaurant_id: id(r.restaurant_id),
    user_name: str(r.user_name) || 'Tastigo user',
    rating: Number(r.rating) || 0,
    comment: str(r.comment),
    created_at: r.CREATEDTIME || null,
  };
}

function user(u) {
  if (!u) return null;
  return {
    id: id(u.id),
    name: u.name || '',
    email: u.email || '',
    phone: u.phone || '',
    role: u.role || 'customer',
    is_admin: !!u.is_admin,
  };
}

module.exports = {
  encodeEmoji, decodeEmoji, flag, encodeCuisines, decodeCuisines, isDemoSlug,
  restaurant, restaurantSummary, menuItem, address, review, user,
};
