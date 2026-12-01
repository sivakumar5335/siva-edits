'use strict';
/** Geo helpers + OpenStreetMap services (Nominatim, OSRM) with timeouts, memoisation and fallbacks. */

const USER_AGENT = 'Tastigo-demo/1.0 (catalyst demo)';
const NOMINATIM = 'https://nominatim.openstreetmap.org';
const OSRM = 'https://router.project-osrm.org';
const R_EARTH_KM = 6371.0088;

const toRad = (d) => (d * Math.PI) / 180;
const toDeg = (r) => (r * 180) / Math.PI;

/** Great-circle distance in KILOMETRES. */
function haversine(lat1, lng1, lat2, lng2) {
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R_EARTH_KM * Math.asin(Math.min(1, Math.sqrt(a)));
}

function inIndia(lat, lng) {
  return Number.isFinite(lat) && Number.isFinite(lng) && lat >= 6 && lat <= 37.5 && lng >= 67 && lng <= 98;
}

/** Initial bearing in degrees (0 = north, clockwise). */
function bearing(lat1, lng1, lat2, lng2) {
  const y = Math.sin(toRad(lng2 - lng1)) * Math.cos(toRad(lat2));
  const x = Math.cos(toRad(lat1)) * Math.sin(toRad(lat2))
    - Math.sin(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.cos(toRad(lng2 - lng1));
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

/** Point at a km distance and bearing (degrees) from a start point. */
function offset(lat, lng, km, deg) {
  const d = km / R_EARTH_KM;
  const b = toRad(deg);
  const p1 = toRad(lat);
  const l1 = toRad(lng);
  const p2 = Math.asin(Math.sin(p1) * Math.cos(d) + Math.cos(p1) * Math.sin(d) * Math.cos(b));
  const l2 = l1 + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(p1), Math.cos(d) - Math.sin(p1) * Math.sin(p2));
  return { lat: toDeg(p2), lng: toDeg(l2) };
}

const round = (n, d = 5) => Math.round(n * 10 ** d) / 10 ** d;

/** [[lat,lng],...] -> "lat,lng;lat,lng" */
function encodeRoute(points) {
  return (points || []).map(([a, b]) => `${round(a)},${round(b)}`).join(';');
}

function decodeRoute(s) {
  if (!s) return [];
  return String(s).split(';').map((p) => p.split(',').map(Number))
    .filter((p) => p.length === 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]));
}

/** Keep first & last, evenly sample the rest down to max points. */
function downsample(points, max = 70) {
  if (!Array.isArray(points) || points.length <= max) return points || [];
  const out = [];
  const step = (points.length - 1) / (max - 1);
  for (let i = 0; i < max; i++) out.push(points[Math.round(i * step)]);
  return out;
}

/** Position {lat,lng,heading} at fraction (0..1) of the path length. */
function along(points, frac) {
  if (!Array.isArray(points) || !points.length) return null;
  if (points.length === 1) return { lat: points[0][0], lng: points[0][1], heading: 0 };
  const f = Math.max(0, Math.min(1, Number(frac) || 0));
  const segs = [];
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    const d = haversine(points[i - 1][0], points[i - 1][1], points[i][0], points[i][1]);
    segs.push(d);
    total += d;
  }
  const headingOf = (i) => bearing(points[i][0], points[i][1], points[i + 1][0], points[i + 1][1]);
  if (total === 0) return { lat: points[0][0], lng: points[0][1], heading: 0 };
  let target = f * total;
  for (let i = 0; i < segs.length; i++) {
    if (target <= segs[i] || i === segs.length - 1) {
      const t = segs[i] === 0 ? 0 : Math.min(1, target / segs[i]);
      const [a1, b1] = points[i];
      const [a2, b2] = points[i + 1];
      return { lat: a1 + (a2 - a1) * t, lng: b1 + (b2 - b1) * t, heading: Math.round(headingOf(i)) };
    }
    target -= segs[i];
  }
  const last = points[points.length - 1];
  return { lat: last[0], lng: last[1], heading: Math.round(headingOf(points.length - 2)) };
}

// ---------- tiny TTL memo ----------
class Memo {
  constructor(max = 500) { this.max = max; this.map = new Map(); }
  get(k) {
    const e = this.map.get(k);
    if (!e) return undefined;
    if (Date.now() > e.exp) { this.map.delete(k); return undefined; }
    return e.v;
  }
  set(k, v, ttlMs) {
    this.map.set(k, { v, exp: Date.now() + ttlMs });
    if (this.map.size > this.max) this.map.delete(this.map.keys().next().value);
  }
}
const searchMemo = new Memo();
const reverseMemo = new Memo();

async function fetchJson(url, { timeout = 4000, method = 'GET', body, headers = {} } = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);
  try {
    const res = await fetch(url, {
      method,
      body,
      signal: ctrl.signal,
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json', 'Accept-Language': 'en', ...headers },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} from ${new URL(url).host}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

function shortLabel(addr = {}, fallback = '') {
  const road = addr.road || addr.pedestrian || addr.residential || addr.amenity || addr.building;
  const suburb = addr.suburb || addr.neighbourhood || addr.quarter || addr.city_district || addr.hamlet;
  const city = addr.city || addr.town || addr.village || addr.municipality || addr.county || addr.state_district;
  const parts = [];
  for (const p of [road, suburb, city]) if (p && !parts.includes(p)) parts.push(p);
  if (parts.length) return parts.join(', ');
  return String(fallback || '').split(',').slice(0, 2).map((s) => s.trim()).filter(Boolean).join(', ');
}

function mapPlace(p) {
  const lat = Number(p.lat);
  const lng = Number(p.lon);
  const name = p.name || (p.namedetails && p.namedetails.name) || '';
  const base = shortLabel(p.address, p.display_name);
  const label = name && !base.startsWith(name) ? `${name}, ${base}`.replace(/, $/, '') : (base || name || 'Selected location');
  return { label, address: String(p.display_name || label), lat: round(lat, 6), lng: round(lng, 6) };
}

/** Nominatim forward search (India only, biased ±0.4° around the user). Returns [] when degraded. */
async function geocodeSearch(q, near) {
  const query = String(q || '').trim().slice(0, 120);
  if (query.length < 2) return [];
  const key = `${query.toLowerCase()}|${near ? `${near.lat.toFixed(2)},${near.lng.toFixed(2)}` : ''}`;
  const hit = searchMemo.get(key);
  if (hit) return hit;
  const params = new URLSearchParams({ q: query, format: 'jsonv2', addressdetails: '1', countrycodes: 'in', limit: '6' });
  if (near) params.set('viewbox', [near.lng - 0.4, near.lat + 0.4, near.lng + 0.4, near.lat - 0.4].map((n) => n.toFixed(4)).join(','));
  try {
    const rows = await fetchJson(`${NOMINATIM}/search?${params}`, { timeout: 4000 });
    const out = (Array.isArray(rows) ? rows : []).map(mapPlace).filter((p) => inIndia(p.lat, p.lng));
    searchMemo.set(key, out, 10 * 60 * 1000);
    return out;
  } catch (e) {
    console.warn(JSON.stringify({ msg: 'geocode_search_failed', err: e.message }));
    return [];
  }
}

function droppedPin(lat, lng) {
  return { label: 'Dropped pin', address: `${lat.toFixed(5)}, ${lng.toFixed(5)}`, lat: round(lat, 6), lng: round(lng, 6), degraded: true };
}

/** Nominatim reverse geocode. Falls back to "Dropped pin". */
async function reverseGeocode(lat, lng) {
  const key = `${lat.toFixed(4)},${lng.toFixed(4)}`;
  const hit = reverseMemo.get(key);
  if (hit) return hit;
  const params = new URLSearchParams({ lat: String(lat), lon: String(lng), format: 'jsonv2', addressdetails: '1', zoom: '18' });
  try {
    const p = await fetchJson(`${NOMINATIM}/reverse?${params}`, { timeout: 4000 });
    if (!p || p.error) return droppedPin(lat, lng);
    const out = {
      label: shortLabel(p.address, p.display_name) || 'Dropped pin',
      address: String(p.display_name || ''),
      lat: round(lat, 6),
      lng: round(lng, 6),
      area: (p.address && (p.address.suburb || p.address.neighbourhood || p.address.city_district || p.address.city || p.address.town)) || '',
    };
    reverseMemo.set(key, out, 60 * 60 * 1000);
    return out;
  } catch (e) {
    console.warn(JSON.stringify({ msg: 'reverse_geocode_failed', err: e.message }));
    return droppedPin(lat, lng);
  }
}

function straightLine(from, to) {
  const km = haversine(from.lat, from.lng, to.lat, to.lng);
  const points = [];
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    points.push([round(from.lat + (to.lat - from.lat) * t), round(from.lng + (to.lng - from.lng) * t)]);
  }
  return { points, distance_m: Math.round(km * 1000 * 1.3), source: 'straight' };
}

/** OSRM driving route (4.5 s timeout, ≤70 points). Falls back to a straight line (distance = haversine × 1.3). */
async function route(from, to) {
  const url = `${OSRM}/route/v1/driving/${from.lng},${from.lat};${to.lng},${to.lat}?overview=full&geometries=geojson`;
  try {
    const j = await fetchJson(url, { timeout: 4500 });
    const r = j && j.code === 'Ok' && Array.isArray(j.routes) && j.routes[0];
    const coords = r && r.geometry && r.geometry.coordinates;
    if (!r || !Array.isArray(coords) || coords.length < 2) throw new Error('no route');
    const points = downsample(coords.map(([lng, lat]) => [round(lat), round(lng)]), 70);
    return { points, distance_m: Math.round(r.distance), source: 'osrm' };
  } catch (e) {
    console.warn(JSON.stringify({ msg: 'osrm_failed', err: e.message }));
    return straightLine(from, to);
  }
}

module.exports = {
  USER_AGENT, haversine, inIndia, bearing, offset, encodeRoute, decodeRoute, downsample, along,
  fetchJson, shortLabel, geocodeSearch, reverseGeocode, route, straightLine, droppedPin, Memo,
};
