import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Check, Phone, Star } from 'lucide-react';
import { ApiError, api, errorMessage } from '../lib/api';
import { useTitle } from '../lib/hooks';
import { clock, km, mmss, rupees, when } from '../lib/format';
import { normOrder, routePoints, type Order } from '../lib/types';
import { useApp } from '../state/app';
import { MapView, type MapMarker } from '../components/MapView';
import { ConfirmModal, Empty, ErrorBox, Spinner, VegDot, cx } from '../components/ui';
import { restaurantPath, orderPath } from '../lib/links';

const POLL_MS = 3000;
const TERMINAL = new Set(['delivered', 'cancelled']);

const STATUS_LABEL: Record<string, string> = {
  placed: 'Order placed',
  confirmed: 'Order confirmed',
  preparing: 'Preparing your food',
  out_for_delivery: 'Out for delivery',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
};

export const PAYMENT_LABEL: Record<string, string> = {
  upi: 'UPI',
  card: 'Credit / Debit card',
  wallet: 'Wallet',
  cod: 'Cash on delivery',
};

export const PAYMENT_STATUS_LABEL: Record<string, string> = {
  paid: 'Paid',
  pay_on_delivery: 'Pay on delivery',
  refunded: 'Refunded',
  cancelled: 'Cancelled',
};

function ReviewBox({ order, onDone }: { order: Order; onDone: () => void }) {
  const [rating, setRating] = useState(0);
  const [hover, setHover] = useState(0);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [done, setDone] = useState(false);

  if (order.reviewed || done) {
    const r = order.review?.rating ?? rating;
    return (
      <section className="card p-5" aria-label="Your review">
        <p className="text-sm font-extrabold text-success">Thanks for your review!</p>
        {r > 0 && (
          <p className="mt-1 text-lg text-brand" aria-label={`You rated ${r} out of 5`}>
            {'★'.repeat(r)}
            <span className="text-line">{'★'.repeat(5 - r)}</span>
          </p>
        )}
      </section>
    );
  }

  const submit = async () => {
    if (!rating) {
      setErr('Tap a star to rate your order.');
      return;
    }
    setBusy(true);
    setErr('');
    try {
      await api.post(`/orders/${order.id}/review`, { rating, comment: comment.trim() });
      setDone(true);
      onDone();
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card p-5" aria-labelledby="rate-h">
      <h2 id="rate-h" className="text-base font-black">
        How was your food?
      </h2>
      <div className="mt-2 flex gap-1" role="radiogroup" aria-label="Rating" onMouseLeave={() => setHover(0)}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={rating === n}
            aria-label={`${n} star${n > 1 ? 's' : ''}`}
            onMouseEnter={() => setHover(n)}
            onClick={() => setRating(n)}
            className="rounded p-0.5 focus-visible:outline-2 focus-visible:outline-brand"
          >
            <Star className={cx('h-8 w-8 transition', (hover || rating) >= n ? 'fill-brand text-brand' : 'text-line')} />
          </button>
        ))}
      </div>
      <label className="mt-3 block">
        <span className="sr-only">Comment</span>
        <textarea
          className="input min-h-[72px]"
          maxLength={255}
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          placeholder="Tell others what you liked (optional)"
        />
      </label>
      {err && (
        <p role="alert" className="mt-2 text-sm font-bold text-danger">
          {err}
        </p>
      )}
      <button type="button" className="btn-primary mt-3" onClick={submit} disabled={busy}>
        {busy && <Spinner className="h-4 w-4" />}
        Submit review
      </button>
    </section>
  );
}

export default function OrderTrackPage() {
  const params = useParams();
  const [search] = useSearchParams();
  const id = params.id || search.get('id') || '';
  const navigate = useNavigate();
  const { user, authReady, replaceCart } = useApp();
  const [order, setOrder] = useState<Order | null>(null);
  const [fetchedAt, setFetchedAt] = useState(Date.now());
  const [now, setNow] = useState(Date.now());
  const [error, setError] = useState<{ msg: string; notFound: boolean } | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [cancelErr, setCancelErr] = useState('');
  useTitle(order ? `Order #${order.order_no}` : 'Track order');

  const live = !!order && !TERMINAL.has(order.status);
  const liveRef = useRef(live);
  liveRef.current = live;

  const load = useCallback(async () => {
    try {
      const o = normOrder(await api.get<unknown>(`/orders/${encodeURIComponent(id)}`));
      setOrder(o);
      setFetchedAt(Date.now());
      setError(null);
    } catch (e) {
      setError({ msg: errorMessage(e), notFound: e instanceof ApiError && (e.status === 404 || e.status === 403 || e.status === 400) });
    }
  }, [id]);

  // initial load (once auth is known)
  useEffect(() => {
    if (!authReady || !user) return;
    void load();
  }, [authReady, user, load]);

  // poll every 3 s while the order is live
  useEffect(() => {
    if (!live) return;
    let stopped = false;
    let t: ReturnType<typeof setTimeout>;
    const tick = async () => {
      if (stopped) return;
      if (document.visibilityState === 'visible') await load();
      if (!stopped && liveRef.current) t = setTimeout(tick, POLL_MS);
    };
    t = setTimeout(tick, POLL_MS);
    return () => {
      stopped = true;
      clearTimeout(t);
    };
  }, [live, load]);

  // tick the countdown every second between polls
  useEffect(() => {
    if (!live) return;
    const t = setInterval(() => {
      setNow(Date.now());
    }, 1000);
    return () => {
      clearInterval(t);
    };
  }, [live]);

  const route = useMemo(() => routePoints(order?.route ?? null), [order?.route]);

  const markers = useMemo<MapMarker[]>(() => {
    if (!order) return [];
    const ms: MapMarker[] = [];
    const r = order.restaurant;
    const rLat = r?.lat || route[0]?.[0];
    const rLng = r?.lng || route[0]?.[1];
    if (rLat && rLng) ms.push({ id: 'rest', lat: rLat, lng: rLng, emoji: r?.emoji || '🍽️', title: r?.name || 'Restaurant' });
    if (order.dest_lat && order.dest_lng) ms.push({ id: 'home', lat: order.dest_lat, lng: order.dest_lng, emoji: '🏠', title: 'Delivery address' });
    const rd = order.rider;
    if (rd && rd.lat !== null && rd.lat !== undefined && rd.lng !== null && rd.lng !== undefined && live) {
      ms.push({ id: 'rider', lat: rd.lat, lng: rd.lng, emoji: '🛵', kind: 'rider', title: rd.name || 'Delivery partner' });
    }
    return ms;
  }, [order, route, live]);

  if (authReady && !user) {
    return (
      <Empty
        emoji="🔐"
        title="Log in to track your order"
        text="Your orders are linked to your account."
        cta={
          <Link to={`/login?next=${encodeURIComponent(orderPath(id))}`} className="btn-primary">
            Log in
          </Link>
        }
      />
    );
  }

  if (error && !order) {
    if (error.notFound) {
      return (
        <Empty
          emoji="📦"
          title="Order not found"
          text="We couldn't find this order on your account."
          cta={
            <Link to="/orders" className="btn-primary">
              All orders
            </Link>
          }
        />
      );
    }
    return (
      <div className="container-x max-w-3xl pt-8">
        <ErrorBox message={error.msg} onRetry={() => void load()} />
      </div>
    );
  }

  if (!order) {
    return (
      <div className="container-x pt-6" aria-busy="true">
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_400px]">
          <div className="skeleton h-[420px] w-full rounded-2xl" />
          <div className="space-y-4">
            <div className="skeleton h-32 w-full rounded-2xl" />
            <div className="skeleton h-64 w-full rounded-2xl" />
          </div>
        </div>
      </div>
    );
  }

  const drift = Math.max(0, Math.floor((now - fetchedAt) / 1000));
  const remaining = Math.max(0, (order.remaining_sec ?? (order.eta_min ?? 0) * 60) - (live ? drift : 0));
  const cancelLeft = Math.max(0, (order.cancel_window_sec ?? 0) - (live ? drift : 0));
  const delivered = order.status === 'delivered';
  const cancelled = order.status === 'cancelled';
  const label = order.label || STATUS_LABEL[order.status] || order.status;
  const outForDelivery = order.status === 'out_for_delivery';
  const rider = order.rider;
  const showRider = !!rider?.name && (order.status === 'preparing' || outForDelivery);

  const doCancel = async () => {
    setCancelling(true);
    setCancelErr('');
    try {
      const res = await api.post<unknown>(`/orders/${order.id}/cancel`);
      if (res && typeof res === 'object' && ('status' in res || 'order' in res)) {
        setOrder(normOrder('order' in res ? (res as { order: unknown }).order : res));
        setFetchedAt(Date.now());
      } else {
        await load();
      }
      setConfirmCancel(false);
    } catch (e) {
      setCancelErr(errorMessage(e));
      setConfirmCancel(false);
      void load();
    } finally {
      setCancelling(false);
    }
  };

  const reorder = () => {
    const rid = order.restaurant?.id || order.restaurant_id;
    if (!rid) return;
    replaceCart({
      restaurantId: String(rid),
      restaurantName: order.restaurant?.name ?? '',
      lines: order.items
        .filter((i) => i.item_id)
        .map((i) => ({ id: String(i.item_id), name: i.name, price: i.price, is_veg: i.is_veg, qty: Math.min(20, i.qty) })),
    });
    navigate('/checkout');
  };

  const steps = order.steps ?? [];
  const distanceKm = order.distance_m ? order.distance_m / 1000 : undefined;

  return (
    <div className="container-x pt-5">
      <nav aria-label="Breadcrumb" className="mb-4 text-xs text-muted">
        <Link to="/orders" className="hover:text-ink">
          Orders
        </Link>{' '}
        / <span className="font-bold text-ink-soft">#{order.order_no}</span>
      </nav>
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_400px]">
        <div className="space-y-3 lg:sticky lg:top-20">
          <MapView
            markers={markers}
            route={route}
            fitKey={order.status}
            ariaLabel="Live delivery map"
            className="h-[320px] w-full overflow-hidden rounded-2xl border border-line sm:h-[420px]"
          />
          <p className="rounded-xl bg-brand-soft px-4 py-3 text-sm font-semibold text-ink-soft">
            Demo mode: orders move through every stage within a few minutes, and the delivery partner and their route are simulated.
          </p>
        </div>

        <div className="space-y-4">
          <section className="card p-5" aria-live="polite">
            <p className="text-xs font-extrabold uppercase tracking-wide text-muted">Order #{order.order_no}</p>
            <h1 className={cx('mt-1 text-2xl font-black', delivered ? 'text-success' : cancelled ? 'text-danger' : 'text-ink')}>{label}</h1>
            {live && (
              <p className="mt-2 text-sm text-muted">
                {outForDelivery ? 'Arriving in' : 'Estimated delivery in'}{' '}
                <span className="text-xl font-black text-ink">{remaining >= 600 ? `${Math.ceil(remaining / 60)} mins` : mmss(remaining)}</span>
              </p>
            )}
            {delivered && order.delivered_at && <p className="mt-1 text-sm text-muted">Delivered at {clock(order.delivered_at)}</p>}
            {cancelled && <p className="mt-1 text-sm text-muted">This order was cancelled{order.cancelled_at ? ` at ${clock(order.cancelled_at)}` : ''}.</p>}

            {steps.length > 0 && (
              <ol className="mt-5" aria-label="Order progress">
                {steps.map((s, i) => {
                  const last = i === steps.length - 1;
                  return (
                    <li key={s.key ?? i} className="relative flex gap-3 pb-5 last:pb-0" aria-current={s.current ? 'step' : undefined}>
                      {!last && <span className={cx('absolute left-[11px] top-6 h-[calc(100%-20px)] w-0.5', s.done ? 'bg-success' : 'bg-line')} aria-hidden />}
                      <span
                        className={cx(
                          'relative z-10 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2',
                          s.done ? 'border-success bg-success text-white' : s.current ? 'border-brand bg-white ring-4 ring-brand/20' : 'border-line bg-white',
                        )}
                        aria-hidden
                      >
                        {s.done ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : s.current ? <span className="h-2 w-2 rounded-full bg-brand" /> : null}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className={cx('flex items-baseline justify-between gap-2 text-sm font-extrabold', !s.done && !s.current && 'text-muted')}>
                          <span>{s.label}</span>
                          {s.at && (s.done || s.current) ? <span className="shrink-0 text-xs font-bold text-muted">{clock(s.at)}</span> : null}
                        </p>
                        {s.sub && <p className="text-xs text-muted">{s.sub}</p>}
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
          </section>

          {order.can_cancel && live && cancelLeft > 0 && (
            <section className="card flex flex-wrap items-center gap-3 border-danger/30 p-4">
              <p className="flex-1 text-sm text-ink-soft">
                Free cancellation for the next <b>{cancelLeft}s</b>. After that the restaurant starts preparing your food.
              </p>
              <button type="button" className="btn-outline !border-danger/40 !text-danger" onClick={() => setConfirmCancel(true)}>
                Cancel order
              </button>
            </section>
          )}
          {cancelErr && (
            <p role="alert" className="rounded-xl bg-danger/5 p-3 text-sm font-bold text-danger">
              {cancelErr}
            </p>
          )}

          {showRider && rider && (
            <section className="card flex items-center gap-3 p-4" aria-label="Delivery partner">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-brand text-2xl" aria-hidden>
                🛵
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-extrabold">{rider.name}</p>
                <p className="text-xs text-muted">is on the way to {(rider.heading_to ?? (outForDelivery ? 'you' : 'restaurant')) === 'you' ? 'you' : 'the restaurant'}</p>
              </div>
              {rider.phone && (
                <a
                  href={`tel:${rider.phone.replace(/\s+/g, '')}`}
                  className="flex h-10 w-10 items-center justify-center rounded-full border border-success text-success hover:bg-success hover:text-white focus-visible:outline-2 focus-visible:outline-brand"
                  aria-label={`Call ${rider.name}`}
                >
                  <Phone className="h-4 w-4" />
                </a>
              )}
            </section>
          )}

          {delivered && <ReviewBox order={order} onDone={() => void load()} />}

          {(delivered || cancelled) && (
            <div className="flex gap-3">
              <button type="button" className="btn-primary flex-1" onClick={reorder}>
                Reorder
              </button>
              <Link to="/orders" className="btn-outline flex-1">
                All orders
              </Link>
            </div>
          )}

          <section className="card p-5" aria-labelledby="sum-h">
            <div className="flex items-center gap-3">
              <span
                className="flex h-11 w-11 items-center justify-center rounded-xl text-2xl"
                style={{ background: `${order.restaurant?.color ?? '#fc8019'}33` }}
                aria-hidden
              >
                {order.restaurant?.emoji ?? '🍽️'}
              </span>
              <div className="min-w-0">
                <h2 id="sum-h" className="truncate font-black">
                  {order.restaurant?.id ? (
                    <Link to={restaurantPath(order.restaurant.id)} className="hover:text-brand">
                      {order.restaurant.name}
                    </Link>
                  ) : (
                    'Order summary'
                  )}
                </h2>
                <p className="text-xs text-muted">Placed {when(order.placed_at)}</p>
              </div>
            </div>
            <ul className="mt-3 space-y-1.5">
              {order.items.map((i, idx) => (
                <li key={`${i.item_id}-${idx}`} className="flex items-center gap-2 text-sm">
                  <VegDot veg={i.is_veg} />
                  <span className="min-w-0 flex-1 truncate">
                    {i.name} × {i.qty}
                  </span>
                  <span className="font-bold">{rupees(i.price * i.qty)}</span>
                </li>
              ))}
            </ul>
            <div className="mt-3 space-y-1 border-t border-line pt-3 text-sm text-ink-soft">
              <div className="flex justify-between">
                <span>Item total</span>
                <span>{rupees(order.items_total)}</span>
              </div>
              <div className="flex justify-between">
                <span>Delivery fee</span>
                <span>{order.delivery_fee === 0 ? <span className="text-success">FREE</span> : rupees(order.delivery_fee)}</span>
              </div>
              {order.platform_fee !== undefined && (
                <div className="flex justify-between">
                  <span>Platform fee</span>
                  <span>{rupees(order.platform_fee)}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span>GST &amp; restaurant charges</span>
                <span>{rupees(order.taxes)}</span>
              </div>
              {order.discount > 0 && (
                <div className="flex justify-between text-success">
                  <span>Coupon{order.coupon_code ? ` (${order.coupon_code})` : ''}</span>
                  <span>−{rupees(order.discount)}</span>
                </div>
              )}
              {order.tip > 0 && (
                <div className="flex justify-between">
                  <span>Tip</span>
                  <span>{rupees(order.tip)}</span>
                </div>
              )}
              <div className="flex justify-between border-t border-line pt-2 text-base font-black text-ink">
                <span>{cancelled ? 'Total' : 'Paid / to pay'}</span>
                <span>{rupees(order.total)}</span>
              </div>
            </div>
            <p className="mt-3 text-xs text-muted">
              {PAYMENT_LABEL[order.payment_method] ?? order.payment_method} •{' '}
              <span className="font-bold text-ink-soft">{PAYMENT_STATUS_LABEL[order.payment_status] ?? order.payment_status}</span>
            </p>
          </section>

          <section className="card p-5" aria-labelledby="to-h">
            <h2 id="to-h" className="text-sm font-black">
              Delivering to
            </h2>
            <p className="mt-1 text-sm text-ink-soft">{order.address_text}</p>
            {order.instructions && (
              <p className="mt-2 text-xs text-muted">
                <span className="font-bold">Instructions:</span> {order.instructions}
              </p>
            )}
            {distanceKm !== undefined && <p className="mt-2 text-xs text-muted">Route: {km(distanceKm)}</p>}
          </section>
        </div>
      </div>

      <ConfirmModal
        open={confirmCancel}
        title="Cancel this order?"
        text="You won't be charged. Online payments are refunded instantly in this demo."
        cancelLabel="Keep order"
        confirmLabel="Yes, cancel"
        danger
        busy={cancelling}
        onCancel={() => setConfirmCancel(false)}
        onConfirm={doCancel}
      />
    </div>
  );
}
