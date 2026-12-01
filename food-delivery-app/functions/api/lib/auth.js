'use strict';
/**
 * Identity ALWAYS comes from Catalyst (user-scope SDK), never from the request body or a header we parse.
 */
const catalyst = require('zcatalyst-sdk-node');
const { ApiError } = require('./http');
const { q } = require('./db');
const { stripEmoji } = require('./validate');

const CACHE_MS = 60 * 1000;
const cache = new Map(); // catalyst_user_id -> { row, at }

function adminEmails() {
  return String(process.env.ADMIN_EMAILS || '')
    .split(/[,;\s]+/).map((e) => e.trim().toLowerCase()).filter(Boolean);
}

function isAdmin(row, cu) {
  const roleName = String((cu && cu.role_details && cu.role_details.role_name) || '');
  const email = String((row && row.email) || (cu && cu.email_id) || '').toLowerCase();
  return (row && row.role === 'admin')
    || /administrator/i.test(roleName)
    || (!!email && adminEmails().includes(email));
}

function displayName(cu) {
  const name = stripEmoji(`${cu.first_name || ''} ${cu.last_name || ''}`).replace(/\s+/g, ' ').trim();
  if (name) return name.slice(0, 100);
  return String(cu.email_id || 'Tastigo user').split('@')[0].slice(0, 100);
}

async function findOrCreate(db, cu) {
  const cid = String(cu.user_id);
  const hit = cache.get(cid);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.row;

  const where = `catalyst_user_id = ${q(cid)}`;
  let row = await db.one('users', `SELECT * FROM users WHERE ${where}`);
  if (!row) {
    try {
      row = await db.insert('users', {
        catalyst_user_id: cid,
        name: displayName(cu),
        email: String(cu.email_id || '').slice(0, 255),
        phone: '',
        role: 'customer',
      });
    } catch (e) {
      // Unique constraint race: another request created it first.
      row = await db.one('users', `SELECT * FROM users WHERE ${where}`);
      if (!row) throw e;
    }
  }
  cache.set(cid, { row, at: Date.now() });
  if (cache.size > 2000) cache.delete(cache.keys().next().value);
  return row;
}

function invalidateUser(catalystUserId) {
  cache.delete(String(catalystUserId));
}

/** Resolve the signed-in user (or null). Memoised per request. */
async function resolveUser(ctx) {
  if (ctx._userResolved) return ctx.user;
  ctx._userResolved = true;
  ctx.user = null;

  let cu;
  try {
    cu = await catalyst.initialize(ctx.req).userManagement().getCurrentUser();
  } catch {
    return null; // a throw = signed out
  }
  if (!cu || !cu.user_id) return null;

  const row = await findOrCreate(ctx.db, cu);
  ctx.user = {
    id: String(row.ROWID),
    catalyst_user_id: String(cu.user_id),
    name: row.name || displayName(cu),
    email: row.email || cu.email_id || '',
    phone: row.phone || '',
    role: row.role || 'customer',
    is_admin: isAdmin(row, cu),
  };
  return ctx.user;
}

async function requireUser(ctx) {
  const u = await resolveUser(ctx);
  if (!u) throw new ApiError(401, 'UNAUTHENTICATED', 'Please sign in to continue.');
  return u;
}

async function requireAdmin(ctx) {
  const u = await requireUser(ctx);
  if (!u.is_admin) throw new ApiError(403, 'FORBIDDEN', 'Admin access required.');
  return u;
}

module.exports = { resolveUser, requireUser, requireAdmin, invalidateUser, isAdmin, adminEmails };
