'use strict';
/**
 * Tastigo API — Catalyst Advanced I/O function.
 * Every path is normalised to /api/... ("/restaurants", "/server/api/restaurants", "/api/restaurants").
 */
const catalyst = require('zcatalyst-sdk-node');
const { Router, RateLimiter } = require('./lib/router');
const { ApiError, Result, corsHeaders, sendOk, sendError, send, readBody, clientIp } = require('./lib/http');
const { createDb } = require('./lib/db');

const router = new Router();
const limiter = new RateLimiter();

const health = () => ({ service: 'tastigo-api', time: new Date().toISOString() });
router.get('/api', health);
router.get('/api/health', health);
require('./routes/restaurants').register(router);
require('./routes/cart').register(router);
require('./routes/account').register(router);
require('./routes/geo').register(router);
require('./routes/orders').register(router);
require('./routes/admin').register(router);

/** -> { path: '/api/...', query: {...} } */
function normalise(url) {
  const raw = String(url || '/');
  const qi = raw.indexOf('?');
  let path = qi >= 0 ? raw.slice(0, qi) : raw;
  const query = {};
  if (qi >= 0) {
    for (const [k, v] of new URLSearchParams(raw.slice(qi + 1))) query[k] = v;
  }
  path = ('/' + path).replace(/\/{2,}/g, '/');
  if (/^\/server\/api(\/|$)/.test(path)) path = path.replace(/^\/server\/api/, '') || '/';
  if (path.length > 1) path = path.replace(/\/+$/, '');
  if (!(path === '/api' || path.startsWith('/api/'))) path = path === '/' ? '/api' : `/api${path}`;
  return { path, query };
}

function buildCtx(req, res, params, query, body, origin) {
  const ctx = { req, res, params, query, body, origin, user: null };
  let app;
  let db;
  // Lazy so routes that never touch Catalyst (health, 404s, validation errors) don't need SDK headers.
  Object.defineProperty(ctx, 'app', {
    enumerable: true,
    get() { if (!app) app = catalyst.initialize(req, { scope: 'admin' }); return app; },
  });
  Object.defineProperty(ctx, 'db', {
    enumerable: true,
    get() { if (!db) db = createDb(ctx.app); return db; },
  });
  return ctx;
}

async function handle(req, res) {
  const origin = (req.headers && req.headers.origin) || '';
  const cors = corsHeaders(origin);
  const method = String(req.method || 'GET').toUpperCase();
  let path = '';
  try {
    if (method === 'OPTIONS') {
      res.writeHead(204, cors);
      res.end();
      return;
    }
    const n = normalise(req.url);
    path = n.path;
    const m = router.match(method === 'HEAD' ? 'GET' : method, path);
    if (m.status === 404) throw new ApiError(404, 'NOT_FOUND', `No route for ${method} ${path}`);
    if (m.status === 405) {
      const err = new ApiError(405, 'METHOD_NOT_ALLOWED', `${method} is not allowed on ${path}`, { allow: m.allow });
      err.headers = { Allow: m.allow.join(', ') };
      throw err;
    }
    if (m.route.rate) {
      const [limit, windowMs] = m.route.rate;
      if (!limiter.check(`${m.route.method} ${m.route.pattern}|${clientIp(req)}`, limit, windowMs)) {
        const err = new ApiError(429, 'RATE_LIMITED', 'Too many requests — please slow down and try again shortly.');
        err.headers = { 'Retry-After': String(Math.ceil(windowMs / 1000)) };
        throw err;
      }
    }
    const body = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method) ? await readBody(req) : {};
    const ctx = buildCtx(req, res, m.params, n.query, body, origin);
    const out = await m.route.handler(ctx);
    if (res.headersSent || res.writableEnded) return;
    if (out instanceof Result) sendOk(res, out.data, { status: out.status, meta: out.meta, headers: cors });
    else sendOk(res, out, { headers: cors });
  } catch (err) {
    if (err instanceof ApiError) {
      sendError(res, err, { ...cors, ...(err.headers || {}) });
      return;
    }
    console.error(JSON.stringify({
      msg: 'unhandled_error', method, path,
      err: String((err && err.message) || err).slice(0, 500),
      stack: err && err.stack ? String(err.stack).split('\n').slice(1, 4).map((s) => s.trim()) : undefined,
    }));
    if (!res.headersSent) {
      send(res, 500, { success: false, error: { code: 'INTERNAL', message: 'Something went wrong. Please try again.', details: null } }, cors);
    }
  }
}

module.exports = async (req, res) => handle(req, res);
module.exports.normalise = normalise;
module.exports.router = router;
