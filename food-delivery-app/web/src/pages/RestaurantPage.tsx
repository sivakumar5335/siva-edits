import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ChevronRight, MapPin, Search, Star, TriangleExclamationPoint } from 'lucide-react';
import { ApiError, api, errorMessage } from '../lib/api';
import { useTitle } from '../lib/hooks';
import { costForTwo, km, rupees, ratingCount, when } from '../lib/format';
import { normDetail, type MenuItem, type RestaurantDetail } from '../lib/types';
import { useApp } from '../state/app';
import { MapView } from '../components/MapView';
import { Breadcrumb, Empty, ErrorBox, FavButton, QtyStepper, RatingBadge, VegDot, cx, tileGradient, useAddToCart } from '../components/ui';

function MenuRow({ item, r }: { item: MenuItem; r: RestaurantDetail }) {
  const { qtyOf, setQty, cart } = useApp();
  const { add } = useAddCtx();
  const qty = cart.restaurantId === r.id ? qtyOf(item.id) : 0;
  return (
    <li className="flex gap-4 py-6">
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <VegDot veg={item.is_veg} />
          {item.bestseller && <span className="text-xs font-extrabold text-brand">★ Bestseller</span>}
        </div>
        <h3 className="mt-1 text-base font-extrabold text-ink">{item.name}</h3>
        <p className="mt-0.5 text-sm font-bold text-ink-soft">{rupees(item.price)}</p>
        {item.description && <p className="mt-2 line-clamp-2 text-sm text-muted">{item.description}</p>}
      </div>
      <div className="relative w-28 shrink-0 pb-4 sm:w-32">
        <div
          className={cx('flex h-28 w-28 items-center justify-center rounded-2xl text-6xl sm:h-32 sm:w-32', !item.in_stock && 'grayscale opacity-60')}
          style={{ background: tileGradient(r.color) }}
          aria-hidden
        >
          {item.emoji}
        </div>
        <div className="absolute inset-x-0 bottom-0 flex justify-center">
          <QtyStepper
            qty={qty}
            name={item.name}
            disabled={!item.in_stock}
            onAdd={() => add(item, { id: r.id, name: r.name })}
            onChange={(q) => setQty(item.id, q)}
          />
        </div>
      </div>
    </li>
  );
}

// tiny context so rows share a single conflict modal
type AddCtx = ReturnType<typeof useAddToCart>;
const AddContext = createContext<AddCtx | null>(null);
function useAddCtx(): AddCtx {
  const v = useContext(AddContext);
  if (!v) throw new Error('AddContext missing');
  return v;
}

export default function RestaurantPage() {
  const params = useParams();
  const [search] = useSearchParams();
  const id = params.id || search.get('id') || '';
  const { loc, cart, cartCount, cartTotal } = useApp();
  const adder = useAddToCart();
  const [r, setR] = useState<RestaurantDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ msg: string; notFound: boolean } | null>(null);
  const [reload, setReload] = useState(0);
  const [q, setQ] = useState('');
  const [vegOnly, setVegOnly] = useState(false);
  const [bestOnly, setBestOnly] = useState(false);
  useTitle(r ? r.name : 'Restaurant');

  const lat = loc?.lat;
  const lng = loc?.lng;
  useEffect(() => {
    const ctrl = new AbortController();
    setLoading(true);
    setError(null);
    api
      .get<unknown>(`/restaurants/${encodeURIComponent(id)}`, { lat, lng }, ctrl.signal)
      .then((d) => {
        setR(normDetail(d));
        setLoading(false);
      })
      .catch((e) => {
        if ((e as Error)?.name === 'AbortError') return;
        setError({ msg: errorMessage(e), notFound: e instanceof ApiError && (e.status === 404 || e.status === 400) });
        setLoading(false);
      });
    return () => {
      ctrl.abort();
    };
  }, [id, lat, lng, reload]);

  const menu = useMemo(() => {
    if (!r) return [];
    const term = q.trim().toLowerCase();
    return r.menu
      .map((c) => ({
        ...c,
        items: c.items.filter(
          (i) =>
            (!vegOnly || i.is_veg) &&
            (!bestOnly || i.bestseller) &&
            (!term || i.name.toLowerCase().includes(term) || (i.description ?? '').toLowerCase().includes(term)),
        ),
      }))
      .filter((c) => c.items.length > 0);
  }, [r, q, vegOnly, bestOnly]);

  if (loading && !r) {
    return (
      <div className="container-x max-w-3xl pt-6" aria-busy="true">
        <div className="skeleton h-4 w-48" />
        <div className="skeleton mt-4 h-40 w-full rounded-2xl" />
        <div className="skeleton mt-6 h-12 w-full" />
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="mt-6 flex gap-4">
            <div className="flex-1 space-y-2">
              <div className="skeleton h-4 w-2/3" />
              <div className="skeleton h-3.5 w-1/4" />
              <div className="skeleton h-3.5 w-full" />
            </div>
            <div className="skeleton h-28 w-28 rounded-2xl" />
          </div>
        ))}
      </div>
    );
  }

  if (error || !r) {
    if (error?.notFound) {
      return (
        <Empty
          emoji="🏚️"
          title="Restaurant not found"
          text="This restaurant may have closed or the link is wrong."
          cta={
            <Link to="/" className="btn-primary">
              Back to home
            </Link>
          }
        />
      );
    }
    return (
      <div className="container-x max-w-3xl pt-8">
        <ErrorBox message={error?.msg ?? 'Could not load this restaurant.'} onRetry={() => setReload((n) => n + 1)} />
      </div>
    );
  }

  const eta = r.eta_min ?? r.delivery_min;
  const demo = !!r.is_demo;
  const showBar = cartCount > 0 && cart.restaurantId === r.id;

  return (
    <AddContext.Provider value={adder}>
      <div className={cx('container-x max-w-3xl pt-5', showBar && 'pb-20')}>
        <Breadcrumb items={[{ label: 'Home', to: '/' }, { label: r.area || 'Restaurants', to: '/' }, { label: r.name }]} />

        <h1 className="mt-4 text-2xl font-black sm:text-3xl">{r.name}</h1>
        <section className="card mt-3 p-4 shadow-[0_8px_24px_-16px_rgba(40,44,63,0.35)] sm:p-5" aria-label="Restaurant details">
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-2 text-sm font-extrabold">
                <RatingBadge rating={r.rating} />
                <span>{ratingCount(r.rating_count)}</span>
                <span aria-hidden className="text-muted">•</span>
                <span>{costForTwo(r.cost_for_two)}</span>
                {r.is_veg && (
                  <span className="flex items-center gap-1 text-veg">
                    <VegDot veg /> Pure Veg
                  </span>
                )}
              </p>
              <p className="mt-1.5 text-sm font-bold text-brand">{r.cuisines.join(', ')}</p>
              <p className="mt-1.5 text-sm text-ink-soft">
                <span className="font-extrabold">{r.area}</span>
                {r.distance_km !== undefined && <span className="text-muted"> • {km(r.distance_km)} away</span>}
              </p>
              <p className="mt-1 text-sm font-extrabold text-ink">
                <span aria-hidden>🛵</span> {eta}–{eta + 5} mins
                {!r.is_open && <span className="ml-2 rounded bg-danger/10 px-1.5 py-0.5 text-xs text-danger">Closed now</span>}
              </p>
            </div>
            <FavButton restaurantId={r.id} initial={r.favourite} className="border border-line shadow-none" />
          </div>
          {r.offer_text && (
            <p className="mt-3 rounded-lg bg-brand-soft px-3 py-2 text-sm font-extrabold text-brand-dark">
              <span aria-hidden>🏷️ </span>
              {r.offer_text}
            </p>
          )}
          {r.serviceable === false && (
            <p role="alert" className="mt-3 flex items-center gap-2 rounded-lg bg-danger/10 px-3 py-2 text-sm font-bold text-danger">
              <TriangleExclamationPoint className="h-4 w-4 shrink-0" aria-hidden />
              This restaurant doesn&apos;t deliver to your selected location. You can browse the menu, but you won&apos;t be able to order.
            </p>
          )}
        </section>

        <div className="sticky top-16 z-20 -mx-4 mt-5 flex flex-wrap items-center gap-2 border-b border-line bg-white/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6">
          <label className="relative min-w-[180px] flex-1">
            <span className="sr-only">Search in {r.name}</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
            <input className="input rounded-full bg-soft pl-9" placeholder={`Search in ${r.name}`} value={q} onChange={(e) => setQ(e.target.value)} />
          </label>
          <button type="button" aria-pressed={vegOnly} className={cx('chip', vegOnly && 'chip-on')} onClick={() => setVegOnly((v) => !v)}>
            <VegDot veg /> Veg only
          </button>
          <button type="button" aria-pressed={bestOnly} className={cx('chip', bestOnly && 'chip-on')} onClick={() => setBestOnly((v) => !v)}>
            <Star className="h-3.5 w-3.5" aria-hidden /> Bestseller
          </button>
        </div>

        {menu.length === 0 ? (
          <Empty emoji="🔍" title="No dishes found" text="Try a different search or clear the filters." className="py-10" />
        ) : (
          menu.map((c) => (
            <section key={c.id} aria-labelledby={`cat-${c.id}`} className="border-b-8 border-soft">
              <h2 id={`cat-${c.id}`} className="pt-6 text-lg font-black">
                {c.name} <span className="text-muted">({c.items.length})</span>
              </h2>
              <ul className="divide-y divide-line">
                {c.items.map((i) => (
                  <MenuRow key={i.id} item={i} r={r} />
                ))}
              </ul>
            </section>
          ))
        )}

        <section className="mt-8" aria-labelledby="find-us">
          <h2 id="find-us" className="mb-3 text-lg font-black">
            Find us here
          </h2>
          <div className="card overflow-hidden">
            <MapView
              markers={[{ id: 'r', lat: r.lat, lng: r.lng, emoji: r.emoji, title: r.name }]}
              fitKey={r.id}
              zoom={15}
              center={{ lat: r.lat, lng: r.lng }}
              ariaLabel={`Map showing ${r.name}`}
              className="h-48 w-full"
            />
            <div className="flex items-start gap-2 p-4 text-sm">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-brand" aria-hidden />
              <div>
                <p className="font-bold text-ink-soft">{r.address || `${r.area}, Chennai`}</p>
                {demo && <p className="mt-1 text-xs text-muted">Demo data: this shop&apos;s menu and prices are generated for the demo.</p>}
              </div>
            </div>
          </div>
        </section>

        <section className="mt-8" aria-labelledby="reviews">
          <h2 id="reviews" className="mb-3 text-lg font-black">
            Recent reviews
          </h2>
          {r.reviews.length === 0 ? (
            <p className="text-sm text-muted">No reviews yet. Order and be the first to review!</p>
          ) : (
            <ul className="grid gap-3 sm:grid-cols-2">
              {r.reviews.map((rv) => (
                <li key={rv.id} className="card p-4">
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate text-sm font-extrabold">{rv.user_name}</p>
                    <RatingBadge rating={rv.rating} />
                  </div>
                  {rv.comment && <p className="mt-2 text-sm text-ink-soft">{rv.comment}</p>}
                  {rv.created_at && <p className="mt-2 text-xs text-muted">{when(rv.created_at)}</p>}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {showBar && (
        <div className="fixed inset-x-0 bottom-0 z-[400] px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <Link
            to="/checkout"
            className="mx-auto flex max-w-3xl items-center justify-between rounded-xl bg-success px-5 py-3.5 font-extrabold text-white shadow-xl animate-fade-up hover:brightness-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
          >
            <span>
              {cartCount} {cartCount === 1 ? 'item' : 'items'} | {rupees(cartTotal)}
            </span>
            <span className="flex items-center gap-1">
              VIEW CART <ChevronRight className="h-4 w-4" aria-hidden />
            </span>
          </Link>
        </div>
      )}
      {adder.modal}
    </AddContext.Provider>
  );
}
