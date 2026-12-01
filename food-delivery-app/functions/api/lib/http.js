'use strict';

const MAX_BODY_BYTES = 6 * 1024 * 1024;

class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message || code);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details === undefined ? null : details;
  }
}

/** Wrap a handler result when it needs a non-200 status or a meta block. */
class Result {
  constructor(data, { status = 200, meta } = {}) {
    this.data = data;
    this.status = status;
    this.meta = meta;
  }
}
const result = (data, opts) => new Result(data, opts);

function isLocalOrigin(origin) {
  return /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin || '');
}

/** CORS headers ONLY for local development (the Catalyst gateway adds them when deployed). */
function corsHeaders(origin) {
  if (process.env.LOCAL_CORS !== '1' || !isLocalOrigin(origin)) return {};
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Credentials': 'true',
    'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type,Authorization,X-Idempotency-Key,X-Seed-Token',
    'Access-Control-Max-Age': '600',
    Vary: 'Origin',
  };
}

function send(res, status, payload, headers = {}) {
  if (res.headersSent || res.writableEnded) return;
  const body = payload === undefined ? '' : JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...headers,
  });
  res.end(body);
}

function sendOk(res, data, { status = 200, meta, headers } = {}) {
  const payload = { success: true, data: data === undefined ? null : data };
  if (meta !== undefined) payload.meta = meta;
  send(res, status, payload, headers);
}

function sendError(res, err, headers = {}) {
  send(res, err.status || 500, {
    success: false,
    error: { code: err.code || 'INTERNAL', message: err.message || 'Something went wrong', details: err.details ?? null },
  }, headers);
}

/** Read and parse a JSON body (capped at 6 MB). Empty body -> {}. */
function readBody(req) {
  // Some runtimes pre-parse the body.
  if (req.body !== undefined && req.body !== null && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    return Promise.resolve(req.body);
  }
  if (typeof req.body === 'string' || Buffer.isBuffer(req.body)) {
    return Promise.resolve(parseJson(Buffer.from(req.body)));
  }
  return new Promise((resolve, reject) => {
    if (typeof req.on !== 'function') return resolve({});
    const chunks = [];
    let size = 0;
    let done = false;
    req.on('data', (chunk) => {
      if (done) return;
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        done = true;
        reject(new ApiError(413, 'PAYLOAD_TOO_LARGE', 'Request body is too large (max 6 MB).'));
        return;
      }
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    });
    req.on('end', () => {
      if (done) return;
      done = true;
      try { resolve(parseJson(Buffer.concat(chunks))); } catch (e) { reject(e); }
    });
    req.on('error', (e) => {
      if (done) return;
      done = true;
      reject(new ApiError(400, 'BAD_REQUEST', 'Could not read the request body.', { reason: e.message }));
    });
  });
}

function parseJson(buf) {
  const text = buf.toString('utf8').trim();
  if (!text) return {};
  try {
    const v = JSON.parse(text);
    if (v === null || typeof v !== 'object') throw new Error('not an object');
    return v;
  } catch {
    throw new ApiError(400, 'INVALID_JSON', 'Request body must be valid JSON.');
  }
}

function clientIp(req) {
  const xff = (req.headers && req.headers['x-forwarded-for']) || '';
  const first = String(xff).split(',')[0].trim();
  return first || (req.socket && req.socket.remoteAddress) || 'unknown';
}

module.exports = {
  ApiError, Result, result, corsHeaders, isLocalOrigin, send, sendOk, sendError, readBody, clientIp, MAX_BODY_BYTES,
};
