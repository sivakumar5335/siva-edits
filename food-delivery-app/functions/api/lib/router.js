'use strict';

/** Minimal regex router with :params, 404/405 distinction and an optional per-route rate limit. */
class Router {
  constructor() {
    this.routes = [];
  }

  add(method, pattern, handler, opts = {}) {
    const keys = [];
    const source = pattern
      .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
      .replace(/\/:([A-Za-z_][A-Za-z0-9_]*)/g, (_, k) => { keys.push(k); return '/([^/]+)'; });
    this.routes.push({
      method: method.toUpperCase(),
      pattern,
      regex: new RegExp(`^${source}/?$`),
      keys,
      handler,
      rate: opts.rate || null,
    });
    return this;
  }

  get(p, h, o) { return this.add('GET', p, h, o); }
  post(p, h, o) { return this.add('POST', p, h, o); }
  put(p, h, o) { return this.add('PUT', p, h, o); }
  patch(p, h, o) { return this.add('PATCH', p, h, o); }
  delete(p, h, o) { return this.add('DELETE', p, h, o); }

  /** -> {route, params} | {status:404} | {status:405, allow:[...]} */
  match(method, path) {
    const allow = [];
    for (const r of this.routes) {
      const m = r.regex.exec(path);
      if (!m) continue;
      if (r.method !== method.toUpperCase()) { allow.push(r.method); continue; }
      const params = {};
      r.keys.forEach((k, i) => {
        try { params[k] = decodeURIComponent(m[i + 1]); } catch { params[k] = m[i + 1]; }
      });
      return { route: r, params };
    }
    if (allow.length) return { status: 405, allow: [...new Set(allow)] };
    return { status: 404 };
  }
}

/** Best-effort in-memory sliding-window limiter (per function instance). */
class RateLimiter {
  constructor() {
    this.hits = new Map();
  }

  /** Returns true when allowed. */
  check(key, limit, windowMs, now = Date.now()) {
    const arr = (this.hits.get(key) || []).filter((t) => now - t < windowMs);
    if (arr.length >= limit) {
      this.hits.set(key, arr);
      return false;
    }
    arr.push(now);
    this.hits.set(key, arr);
    if (this.hits.size > 5000) this.sweep(now, windowMs);
    return true;
  }

  sweep(now, windowMs) {
    for (const [k, arr] of this.hits) {
      if (!arr.length || now - arr[arr.length - 1] > windowMs) this.hits.delete(k);
    }
  }
}

module.exports = { Router, RateLimiter };
