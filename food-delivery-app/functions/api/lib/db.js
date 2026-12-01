'use strict';
/**
 * Data Store helper.
 * - ZCQL rows come back wrapped as {table:{...}} with numbers/flags as strings: unwrap + convert on read.
 * - Bigint ids (ROWID and *_id) are ALWAYS kept as strings (never Number()) to avoid precision loss.
 * - ZCQL returns max 300 rows/query; writes are batched at 200 rows/call.
 */
const { ApiError } = require('./http');

const ID_RE = /^\d{1,20}$/;
const PAGE = 300;
const WRITE_BATCH = 200;
const ID_CHUNK = 100;

// Column types per spec §2 (only non-varchar columns need listing; ROWID/CREATORID are always id strings).
const SCHEMA = {
  users: {},
  restaurants: {
    rating: 'double', lat: 'double', lng: 'double',
    rating_count: 'int', delivery_min: 'int', cost_for_two: 'int', is_veg: 'int', is_open: 'int', promoted: 'int',
  },
  menu_categories: { restaurant_id: 'bigint', sort: 'int' },
  menu_items: {
    restaurant_id: 'bigint', category_id: 'bigint',
    price: 'int', is_veg: 'int', bestseller: 'int', in_stock: 'int', sort: 'int',
  },
  addresses: { user_id: 'bigint', lat: 'double', lng: 'double', is_default: 'int' },
  cart_items: { user_id: 'bigint', restaurant_id: 'bigint', item_id: 'bigint', qty: 'int' },
  coupons: { value: 'int', min_order: 'int', max_discount: 'int', active: 'int' },
  orders: {
    user_id: 'bigint', restaurant_id: 'bigint',
    items_total: 'int', delivery_fee: 'int', taxes: 'int', discount: 'int', tip: 'int', total: 'int',
    dest_lat: 'double', dest_lng: 'double',
    placed_at: 'ms', delivered_at: 'ms', cancelled_at: 'ms',
    prep_sec: 'int', travel_sec: 'int', distance_m: 'int',
  },
  order_items: { order_id: 'bigint', item_id: 'bigint', price: 'int', qty: 'int', is_veg: 'int' },
  reviews: { order_id: 'bigint', restaurant_id: 'bigint', user_id: 'bigint', rating: 'int' },
  favourites: { user_id: 'bigint', restaurant_id: 'bigint' },
};

/** Escape a string literal for ZCQL (single quotes doubled). */
function q(v) {
  return `'${String(v === null || v === undefined ? '' : v).replace(/'/g, "''")}'`;
}

const isId = (v) => (typeof v === 'string' || typeof v === 'number') && ID_RE.test(String(v));

/** Validated id literal for ZCQL (unquoted digits). Throws on anything else. */
function idLit(v) {
  if (!isId(v)) throw new ApiError(400, 'VALIDATION', 'Invalid id.', { id: String(v) });
  return String(v);
}

function convertValue(type, v) {
  if (v === null || v === undefined || v === '') {
    if (type === 'int' || type === 'double') return 0;
    return null;
  }
  switch (type) {
    case 'int': { const n = parseInt(v, 10); return Number.isFinite(n) ? n : 0; }
    case 'double': { const n = parseFloat(v); return Number.isFinite(n) ? n : 0; }
    case 'ms': { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : null; } // epoch ms fits in a double
    case 'bigint': return String(v);
    default: return v;
  }
}

/** Convert a raw row (strings) to typed values per SCHEMA. */
function convertRow(table, raw) {
  if (!raw || typeof raw !== 'object') return raw;
  const types = SCHEMA[table] || {};
  const out = {};
  for (const [k, v] of Object.entries(raw)) {
    if (k === 'ROWID' || k === 'CREATORID') out[k] = v === null || v === undefined ? v : String(v);
    else if (types[k]) out[k] = convertValue(types[k], v);
    else out[k] = v;
  }
  return out;
}

/** Prepare a row for insert/update: ids as strings, booleans as 0/1. */
function prepareRow(table, row) {
  const types = SCHEMA[table] || {};
  const out = {};
  for (const [k, v] of Object.entries(row)) {
    if (v === undefined) continue;
    const t = types[k];
    if (k === 'ROWID' || t === 'bigint') out[k] = v === null ? null : String(v);
    else if (typeof v === 'boolean') out[k] = v ? 1 : 0;
    else out[k] = v;
  }
  return out;
}

function chunk(arr, n) {
  const out = [];
  for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n));
  return out;
}

/** Unwrap ZCQL rows ({table:{...}}). Falls back to the first inner object when the alias differs. */
function unwrap(table, rows) {
  if (!Array.isArray(rows)) return [];
  return rows.map((r) => {
    if (!r || typeof r !== 'object') return null;
    if (r[table] && typeof r[table] === 'object') return r[table];
    const first = Object.values(r)[0];
    return first && typeof first === 'object' ? first : r;
  }).filter(Boolean);
}

/** COUNT(ROWID): the first value of the first row's inner object. */
function firstScalar(rows) {
  if (!Array.isArray(rows) || !rows.length) return 0;
  let inner = Object.values(rows[0])[0];
  if (inner && typeof inner === 'object') inner = Object.values(inner)[0];
  const n = Number(inner);
  return Number.isFinite(n) ? n : 0;
}

function createDb(app) {
  const zcql = (sql) => app.zcql().executeZCQLQuery(sql);
  const table = (name) => app.datastore().table(name);

  const db = {
    q, idLit, isId,

    raw: zcql,

    /** Run a SELECT and return converted, unwrapped rows. */
    async select(tableName, sql) {
      const rows = await zcql(sql);
      return unwrap(tableName, rows).map((r) => convertRow(tableName, r));
    },

    async one(tableName, sql) {
      const rows = await db.select(tableName, sql);
      return rows[0] || null;
    },

    async count(tableName, where = '') {
      const rows = await zcql(`SELECT COUNT(ROWID) FROM ${tableName}${where ? ` WHERE ${where}` : ''}`);
      return firstScalar(rows);
    },

    /** Page past the 300-row limit: LIMIT offset, count (ordered by ROWID for stable paging). */
    async selectAll(tableName, where = '', { maxRows = 6000 } = {}) {
      const out = [];
      for (let offset = 0; offset < maxRows; offset += PAGE) {
        const sql = `SELECT * FROM ${tableName}${where ? ` WHERE ${where}` : ''} ORDER BY ROWID ASC LIMIT ${offset}, ${PAGE}`;
        const rows = await db.select(tableName, sql);
        out.push(...rows);
        if (rows.length < PAGE) break;
      }
      return out;
    },

    /** Fetch rows by a list of ids (chunks of 100). column defaults to ROWID. */
    async byIds(tableName, ids, column = 'ROWID') {
      const uniq = [...new Set((ids || []).filter(isId).map(String))];
      const out = [];
      for (const part of chunk(uniq, ID_CHUNK)) {
        const where = `${column} IN (${part.join(',')})`;
        out.push(...(await db.selectAll(tableName, where)));
      }
      return out;
    },

    async insert(tableName, row) {
      const [r] = await db.insertMany(tableName, [row]);
      return r;
    },

    async insertMany(tableName, rows) {
      const out = [];
      for (const part of chunk(rows, WRITE_BATCH)) {
        const res = await table(tableName).insertRows(part.map((r) => prepareRow(tableName, r)));
        out.push(...(res || []).map((r) => convertRow(tableName, r)));
      }
      return out;
    },

    async update(tableName, row) {
      const [r] = await db.updateMany(tableName, [row]);
      return r;
    },

    async updateMany(tableName, rows) {
      const out = [];
      for (const part of chunk(rows, WRITE_BATCH)) {
        part.forEach((r) => { if (!isId(r.ROWID)) throw new Error(`update without valid ROWID on ${tableName}`); });
        const res = await table(tableName).updateRows(part.map((r) => prepareRow(tableName, r)));
        out.push(...(res || []).map((r) => convertRow(tableName, r)));
      }
      return out;
    },

    /** Delete one id or a list of ids (batches of 200). */
    async remove(tableName, ids) {
      const list = (Array.isArray(ids) ? ids : [ids]).filter(isId).map(String);
      for (const part of chunk(list, WRITE_BATCH)) {
        await table(tableName).deleteRows(part);
      }
      return list.length;
    },
  };
  return db;
}

module.exports = { createDb, q, idLit, isId, convertRow, prepareRow, unwrap, firstScalar, chunk, SCHEMA };
