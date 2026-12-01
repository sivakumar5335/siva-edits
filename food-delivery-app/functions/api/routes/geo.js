'use strict';
const { ApiError } = require('../lib/http');
const { geocodeSearch, reverseGeocode } = require('../lib/geo');
const { latLng, stripEmoji } = require('../lib/validate');

async function search(ctx) {
  const q = stripEmoji(String(ctx.query.q || '')).trim().slice(0, 120);
  if (q.length < 2) return [];
  return geocodeSearch(q, latLng(ctx.query.lat, ctx.query.lng));
}

async function reverse(ctx) {
  const pos = latLng(ctx.query.lat, ctx.query.lng);
  if (!pos) throw new ApiError(400, 'VALIDATION', 'lat and lng are required.', { field: 'lat' });
  return reverseGeocode(pos.lat, pos.lng);
}

function register(router) {
  router.get('/api/geo/search', search, { rate: [40, 60 * 1000] });
  router.get('/api/geo/reverse', reverse, { rate: [40, 60 * 1000] });
}

module.exports = { register };
