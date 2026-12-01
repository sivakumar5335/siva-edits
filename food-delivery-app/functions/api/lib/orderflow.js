'use strict';
/** Simulated order lifecycle: a pure function of time elapsed since placed_at. */
const { along, bearing, decodeRoute } = require('./geo');
const { fnv1a } = require('../seed/catalog');

const CONFIRM_AT = 8;   // s
const PREP_START = 40;  // s — free-cancel window ends here

const STATUSES = ['placed', 'confirmed', 'preparing', 'out_for_delivery', 'delivered'];
const LABELS = {
  placed: 'Order placed',
  confirmed: 'Order confirmed',
  preparing: 'Preparing your food',
  out_for_delivery: 'Out for delivery',
  delivered: 'Delivered',
  cancelled: 'Order cancelled',
};
const RIDERS = ['Arun K', 'Karthik R', 'Mohammed S', 'Vignesh P', 'Selvam M', 'Ravi T', 'Dinesh B', 'Prakash J'];

/** Deterministic rider from a seed (order_no). */
function pickRider(seed) {
  const h = fnv1a(String(seed));
  const name = RIDERS[h % RIDERS.length];
  let digits = '';
  let x = fnv1a(`${seed}:phone`);
  for (let i = 0; i < 9; i++) {
    digits += String(x % 10);
    x = Math.floor(x / 10) || fnv1a(`${seed}:${i}`);
  }
  return { name, phone: `+91 9${digits}` };
}

/** prep_sec = 40 + 60 + min(40, delivery_min/2) */
function prepSeconds(deliveryMin) {
  return Math.round(PREP_START + 60 + Math.min(40, (Number(deliveryMin) || 0) / 2));
}

/** travel_sec = clamp(distance/11, 60, 240) */
function travelSeconds(distanceM) {
  return Math.round(Math.max(60, Math.min(240, (Number(distanceM) || 0) / 11)));
}

function statusAt(elapsed, prepSec, travelSec) {
  if (elapsed < CONFIRM_AT) return 'placed';
  if (elapsed < PREP_START) return 'confirmed';
  if (elapsed < prepSec) return 'preparing';
  if (elapsed < prepSec + travelSec) return 'out_for_delivery';
  return 'delivered';
}

/**
 * liveState(order, now) — order: { status, placed_at, prep_sec, travel_sec, route|route_json,
 *   rider_name, rider_phone, restaurant:{lat,lng}?, dest_lat, dest_lng, cancelled_at }
 */
function liveState(order, now = Date.now()) {
  const placedAt = Number(order.placed_at) || now;
  const prep = Math.max(PREP_START + 1, Number(order.prep_sec) || prepSeconds(0));
  const travel = Math.max(1, Number(order.travel_sec) || 60);
  const total = prep + travel;
  const route = Array.isArray(order.route) ? order.route : decodeRoute(order.route_json);
  const cancelled = order.status === 'cancelled';

  const refTime = cancelled && order.cancelled_at ? Number(order.cancelled_at) : now;
  const elapsed = Math.max(0, (refTime - placedAt) / 1000);
  const timeline = statusAt(elapsed, prep, travel);
  const status = cancelled ? 'cancelled' : timeline;
  const stageIdx = STATUSES.indexOf(timeline);
  const remaining = cancelled ? 0 : Math.max(0, Math.ceil(total - elapsed));

  const at = [placedAt, placedAt + CONFIRM_AT * 1000, placedAt + PREP_START * 1000, placedAt + prep * 1000, placedAt + total * 1000];
  const riderName = order.rider_name || pickRider(order.order_no || placedAt).name;
  const subs = {
    placed: 'We have received your order',
    confirmed: 'The restaurant has accepted your order',
    preparing: 'The kitchen is cooking your food',
    out_for_delivery: `${riderName} is on the way to you`,
    delivered: 'Enjoy your meal!',
  };
  const steps = STATUSES.map((s, i) => ({
    key: s,
    label: LABELS[s],
    sub: subs[s],
    done: !cancelled && (timeline === 'delivered' ? true : i < stageIdx),
    current: !cancelled && timeline !== 'delivered' && i === stageIdx,
    at: cancelled && i > stageIdx ? null : at[i],
  }));

  // Rider position
  let rider = null;
  if (!cancelled) {
    const restaurantPt = route.length ? route[0]
      : (order.restaurant ? [Number(order.restaurant.lat), Number(order.restaurant.lng)] : null);
    const destPt = route.length ? route[route.length - 1]
      : (Number.isFinite(Number(order.dest_lat)) ? [Number(order.dest_lat), Number(order.dest_lng)] : null);
    let pos = null;
    let toward = 'restaurant';
    if (restaurantPt) {
      const start = [restaurantPt[0] + 0.0045, restaurantPt[1] - 0.0045]; // ~700 m away
      if (timeline === 'placed' || timeline === 'confirmed') {
        pos = { lat: start[0], lng: start[1], heading: Math.round(bearing(start[0], start[1], restaurantPt[0], restaurantPt[1])) };
      } else if (timeline === 'preparing') {
        const f = Math.max(0, Math.min(1, (elapsed - PREP_START) / Math.max(1, prep - PREP_START)));
        pos = {
          lat: start[0] + (restaurantPt[0] - start[0]) * f,
          lng: start[1] + (restaurantPt[1] - start[1]) * f,
          heading: Math.round(bearing(start[0], start[1], restaurantPt[0], restaurantPt[1])),
        };
      } else if (timeline === 'out_for_delivery') {
        toward = 'you';
        pos = route.length >= 2 ? along(route, (elapsed - prep) / travel) : { lat: restaurantPt[0], lng: restaurantPt[1], heading: 0 };
      } else if (destPt) {
        toward = 'you';
        pos = { lat: destPt[0], lng: destPt[1], heading: route.length >= 2 ? along(route, 1).heading : 0 };
      }
    }
    rider = {
      name: riderName,
      phone: order.rider_phone || pickRider(order.order_no || placedAt).phone,
      lat: pos ? Math.round(pos.lat * 1e6) / 1e6 : null,
      lng: pos ? Math.round(pos.lng * 1e6) / 1e6 : null,
      heading: pos ? pos.heading : 0,
      heading_to: toward,
    };
  }

  const canCancel = !cancelled && (timeline === 'placed' || timeline === 'confirmed');
  return {
    status,
    label: LABELS[status],
    elapsed_sec: Math.floor(elapsed),
    remaining_sec: remaining,
    eta_min: cancelled || timeline === 'delivered' ? 0 : Math.max(1, Math.ceil(remaining / 60)),
    eta_at: placedAt + total * 1000,
    can_cancel: canCancel,
    cancel_window_sec: canCancel ? Math.max(0, Math.ceil(PREP_START - elapsed)) : 0,
    is_live: !cancelled && timeline !== 'delivered',
    steps,
    rider,
    route,
  };
}

module.exports = {
  CONFIRM_AT, PREP_START, STATUSES, LABELS, RIDERS,
  pickRider, prepSeconds, travelSeconds, statusAt, liveState,
};
