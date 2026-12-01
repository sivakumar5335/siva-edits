'use strict';
const { ApiError } = require('./http');

const ID_RE = /^\d{1,20}$/;

// Pictographs, variation selectors, ZWJ, keycap, regional indicators, plus any 4-byte char
// (Data Store cannot store 4-byte UTF-8).
const EMOJI_RE = /[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{1F3FB}-\u{1F3FF}︎️‍⃣]|[\u{10000}-\u{10FFFF}]/gu;

function stripEmoji(s) {
  return String(s).replace(EMOJI_RE, '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
}

const bad = (field, message) => new ApiError(400, 'VALIDATION', message, { field });
const missing = (v) => v === undefined || v === null || (typeof v === 'string' && v.trim() === '');

/** String field: trims, strips emoji, checks required/min/max/pattern. Returns '' (or def) when optional and empty. */
function str(value, field, { required = false, min = 0, max = 255, pattern, label, def = '' } = {}) {
  const name = label || field;
  if (missing(value)) {
    if (required) throw bad(field, `${name} is required.`);
    return def;
  }
  if (typeof value !== 'string' && typeof value !== 'number') throw bad(field, `${name} must be text.`);
  const s = stripEmoji(String(value)).replace(/\s+/g, ' ').trim();
  if (!s && required) throw bad(field, `${name} is required.`);
  if (s.length < min) throw bad(field, `${name} must be at least ${min} characters.`);
  if (s.length > max) throw bad(field, `${name} must be at most ${max} characters.`);
  if (pattern && s && !pattern.test(s)) throw bad(field, `${name} is not valid.`);
  return s;
}

/** Integer field with bounds. */
function intField(value, field, { required = false, min = -Infinity, max = Infinity, def = null, label } = {}) {
  const name = label || field;
  if (missing(value)) {
    if (required) throw bad(field, `${name} is required.`);
    return def;
  }
  const n = typeof value === 'number' ? value : Number(String(value).trim());
  if (!Number.isFinite(n) || !Number.isInteger(n)) throw bad(field, `${name} must be a whole number.`);
  if (n < min) throw bad(field, `${name} must be at least ${min}.`);
  if (n > max) throw bad(field, `${name} must be at most ${max}.`);
  return n;
}

/** Number (float) field with bounds. */
function numField(value, field, { required = false, min = -Infinity, max = Infinity, def = null, label } = {}) {
  const name = label || field;
  if (missing(value)) {
    if (required) throw bad(field, `${name} is required.`);
    return def;
  }
  const n = typeof value === 'number' ? value : Number(String(value).trim());
  if (!Number.isFinite(n)) throw bad(field, `${name} must be a number.`);
  if (n < min || n > max) throw bad(field, `${name} is out of range.`);
  return n;
}

function oneOf(value, field, allowed, { required = false, def = null, label } = {}) {
  const name = label || field;
  if (missing(value)) {
    if (required) throw bad(field, `${name} is required.`);
    return def;
  }
  const s = String(value).trim();
  if (!allowed.includes(s)) throw bad(field, `${name} must be one of: ${allowed.join(', ')}.`);
  return s;
}

function bool(value, def = false) {
  if (value === undefined || value === null || value === '') return def;
  return value === true || value === 1 || value === '1' || value === 'true';
}

const isId = (v) => (typeof v === 'string' || typeof v === 'number') && ID_RE.test(String(v));

function idField(value, field, { required = true } = {}) {
  if (missing(value)) {
    if (required) throw bad(field, `${field} is required.`);
    return null;
  }
  if (!isId(value)) throw bad(field, `${field} is not a valid id.`);
  return String(value);
}

/** Parse optional lat/lng pair (query or body). Returns null when absent or invalid. */
function latLng(lat, lng) {
  if (missing(lat) || missing(lng)) return null;
  const a = Number(lat);
  const b = Number(lng);
  if (!Number.isFinite(a) || !Number.isFinite(b) || Math.abs(a) > 90 || Math.abs(b) > 180) return null;
  return { lat: a, lng: b };
}

module.exports = { stripEmoji, str, intField, numField, oneOf, bool, isId, idField, latLng, ID_RE };
