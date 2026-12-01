'use strict';
/** Pricing — everything in integer paise. Pure functions. */

function envInt(name, def) {
  const n = parseInt(process.env[name], 10);
  return Number.isFinite(n) && n >= 0 ? n : def;
}

function config() {
  return {
    freeAbove: envInt('FREE_DELIVERY_ABOVE_PAISE', 49900),
    platformFee: envInt('PLATFORM_FEE_PAISE', 600),
    base: envInt('DELIVERY_BASE_PAISE', 2500),
    perKm: envInt('DELIVERY_PER_KM_PAISE', 800),
    freeKm: envInt('DELIVERY_FREE_KM', 2),
    maxKm: envInt('MAX_DELIVERY_KM', 12),
  };
}

/** "₹1,234" / "₹12.50" — en-IN, decimals dropped when whole. */
function rupees(paise) {
  const r = (Number(paise) || 0) / 100;
  const whole = Number.isInteger(r);
  return '₹' + r.toLocaleString('en-IN', { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: whole ? 0 : 2 });
}

function deliveryFee(itemsTotal, km, cfg = config()) {
  if (itemsTotal >= cfg.freeAbove) return 0;
  const extraKm = Math.max(0, (Number(km) || 0) - cfg.freeKm);
  return cfg.base + Math.ceil(extraKm) * cfg.perKm;
}

/**
 * Evaluate a coupon row against an items total.
 * -> { ok, code, discount, message, hint }
 */
function evaluateCoupon(coupon, itemsTotal) {
  if (!coupon) return { ok: false, code: '', discount: 0, message: 'Invalid coupon code', hint: '' };
  const code = String(coupon.code || '').toUpperCase();
  const active = coupon.active === undefined ? true
    : (coupon.active === 1 || coupon.active === '1' || coupon.active === true || coupon.active === 'true');
  if (!active) return { ok: false, code, discount: 0, message: `${code} is no longer active`, hint: 'Expired' };

  const minOrder = Number(coupon.min_order) || 0;
  if (itemsTotal < minOrder) {
    const msg = `Add items worth ${rupees(minOrder - itemsTotal)} more to use ${code}`;
    return { ok: false, code, discount: 0, message: msg, hint: msg };
  }
  const value = Number(coupon.value) || 0;
  let discount;
  if (coupon.kind === 'percent') {
    discount = Math.floor((itemsTotal * value) / 100);
    const cap = Number(coupon.max_discount) || 0;
    if (cap > 0) discount = Math.min(discount, cap);
  } else {
    discount = value;
  }
  discount = Math.max(0, Math.min(discount, itemsTotal));
  return { ok: true, code, discount, message: `${code} applied — you save ${rupees(discount)}`, hint: '' };
}

function clampTip(tip) {
  const n = Math.round(Number(tip) || 0);
  return Math.max(0, Math.min(100000, n));
}

/**
 * computeBill({ itemsTotal, km, coupon, tip }) -> bill (paise).
 * coupon: coupon row (or null). When the coupon doesn't apply, discount is 0 and coupon_message explains why.
 */
function computeBill({ itemsTotal, km = 0, coupon = null, tip = 0 }, cfg = config()) {
  const items = Math.max(0, Math.round(Number(itemsTotal) || 0));
  const empty = items === 0;
  const delivery = empty ? 0 : deliveryFee(items, km, cfg);
  const platform = empty ? 0 : cfg.platformFee;
  let discount = 0;
  let couponInfo = null;
  if (coupon) {
    couponInfo = evaluateCoupon(coupon, items);
    if (couponInfo.ok) discount = couponInfo.discount;
  }
  const tipP = clampTip(tip);
  const taxes = empty ? 0 : Math.round((items - discount) * 0.05 + (delivery + platform) * 0.18);
  const total = items + delivery + platform + taxes - discount + tipP;
  return {
    items_total: items,
    delivery_fee: delivery,
    delivery_km: Math.round((Number(km) || 0) * 10) / 10,
    free_delivery: !empty && delivery === 0,
    free_delivery_above: cfg.freeAbove,
    add_for_free_delivery: empty ? cfg.freeAbove : Math.max(0, cfg.freeAbove - items),
    platform_fee: platform,
    taxes,
    discount,
    tip: tipP,
    total,
    coupon_code: couponInfo && couponInfo.ok ? couponInfo.code : '',
    coupon: couponInfo,
  };
}

module.exports = { config, rupees, deliveryFee, evaluateCoupon, computeBill, clampTip };
