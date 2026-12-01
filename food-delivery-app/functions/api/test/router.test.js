'use strict';
/** Local smoke test of index.js routing with fake req/res (never touches Catalyst). */
const test = require('node:test');
const assert = require('node:assert/strict');
const { Readable } = require('node:stream');
const handler = require('../index');
const { Router, RateLimiter } = require('../lib/router');

function fakeReq(method, url, { headers = {}, body } = {}) {
  const req = Readable.from(body === undefined ? [] : [Buffer.from(body)]);
  req.method = method;
  req.url = url;
  req.headers = headers;
  req.socket = { remoteAddress: '127.0.0.1' };
  return req;
}

function fakeRes() {
  return {
    statusCode: 0, headers: {}, body: '', headersSent: false, writableEnded: false,
    writeHead(status, headers = {}) { this.statusCode = status; this.headers = headers; this.headersSent = true; },
    end(b = '') { this.body = String(b); this.writableEnded = true; },
    json() { return this.body ? JSON.parse(this.body) : null; },
  };
}

async function call(method, url, opts) {
  const res = fakeRes();
  await handler(fakeReq(method, url, opts), res);
  return res;
}

test('OPTIONS -> 204 with no CORS headers by default', async () => {
  const res = await call('OPTIONS', '/server/api/restaurants', { headers: { origin: 'https://evil.example' } });
  assert.equal(res.statusCode, 204);
  assert.equal(res.headers['Access-Control-Allow-Origin'], undefined);
});

test('health on every path variant', async () => {
  for (const url of ['/api', '/api/health', '/health', '/server/api/health', '/server/api', '/', '/api/health/?x=1']) {
    const res = await call('GET', url);
    assert.equal(res.statusCode, 200, url);
    const j = res.json();
    assert.equal(j.success, true);
    assert.equal(j.data.service, 'tastigo-api');
    assert.ok(Date.parse(j.data.time));
  }
});

test('404 for unknown path, 405 for wrong method', async () => {
  const nf = await call('GET', '/server/api/nope');
  assert.equal(nf.statusCode, 404);
  assert.equal(nf.json().error.code, 'NOT_FOUND');
  assert.equal(nf.json().success, false);
  const na = await call('DELETE', '/api/health');
  assert.equal(na.statusCode, 405);
  assert.equal(na.json().error.code, 'METHOD_NOT_ALLOWED');
  assert.match(na.headers.Allow, /GET/);
});

test('invalid JSON -> 400; seed without SEED_TOKEN env -> 403', async () => {
  const prev = process.env.SEED_TOKEN;
  process.env.SEED_TOKEN = '';
  try {
    const bad = await call('POST', '/api/admin/seed', { body: '{nope', headers: { 'content-type': 'application/json' } });
    assert.equal(bad.statusCode, 400);
    assert.equal(bad.json().error.code, 'INVALID_JSON');
    const res = await call('POST', '/admin/seed', { body: '{}', headers: { 'x-seed-token': 'x' } });
    assert.equal(res.statusCode, 403);
    assert.equal(res.json().error.code, 'SEED_DISABLED');
  } finally {
    process.env.SEED_TOKEN = prev;
  }
});

test('LOCAL_CORS=1 adds CORS only for localhost origins', async () => {
  process.env.LOCAL_CORS = '1';
  try {
    const ok = await call('GET', '/api/health', { headers: { origin: 'http://localhost:5174' } });
    assert.equal(ok.headers['Access-Control-Allow-Origin'], 'http://localhost:5174');
    const no = await call('GET', '/api/health', { headers: { origin: 'https://example.com' } });
    assert.equal(no.headers['Access-Control-Allow-Origin'], undefined);
  } finally {
    delete process.env.LOCAL_CORS;
  }
});

test('path normalisation', () => {
  const { normalise } = handler;
  assert.deepEqual(normalise('/restaurants?lat=1&lng=2'), { path: '/api/restaurants', query: { lat: '1', lng: '2' } });
  assert.equal(normalise('/server/api/restaurants/123/').path, '/api/restaurants/123');
  assert.equal(normalise('//api//orders').path, '/api/orders');
  assert.equal(normalise('/api/orders/5/cancel').path, '/api/orders/5/cancel');
});

test('Router params and rate limiter', () => {
  const r = new Router();
  r.get('/api/x/:id/y', () => 1);
  const m = r.match('GET', '/api/x/42/y');
  assert.deepEqual(m.params, { id: '42' });
  assert.equal(r.match('POST', '/api/x/42/y').status, 405);
  assert.equal(r.match('GET', '/api/x/42').status, 404);
  const rl = new RateLimiter();
  assert.equal(rl.check('k', 2, 1000, 0), true);
  assert.equal(rl.check('k', 2, 1000, 10), true);
  assert.equal(rl.check('k', 2, 1000, 20), false);
  assert.equal(rl.check('k', 2, 1000, 1500), true);
});
