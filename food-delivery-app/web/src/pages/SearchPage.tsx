import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Search } from 'lucide-react';
import { api, errorMessage } from '../lib/api';
import { useDebounced, useTitle } from '../lib/hooks';
import { km, rupees } from '../lib/format';
import { normItem, normRestaurant, type DishResult, type Restaurant } from '../lib/types';
import { useApp } from '../state/app';
import { Empty, ErrorBox, QtyStepper, RatingBadge, Spinner, VegDot, tileGradient, useAddToCart } from '../components/ui';
import { restaurantPath } from '../lib/links';

export default function SearchPage() {
  const [params, setParams] = useSearchParams();
  const urlQ = params.get('q') ?? '';
  const [q, setQ] = useState(urlQ);
  const dq = useDebounced(q.trim(), 350);
  const { loc, qtyOf, setQty, cart } = useApp();
  const { add, modal } = useAddToCart();
  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [dishes, setDishes] = useState<DishResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const [tab, setTab] = useState<'all' | 'restaurants' | 'dishes'>('all');
  useTitle(dq ? `Search “${dq}”` : 'Search');

  useEffect(() => {
    setQ(urlQ);
  }, [urlQ]);

  useEffect(() => {
    if (dq !== urlQ.trim()) setParams(dq ? { q: dq } : {}, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dq]);

  const lat = loc?.lat;
  const lng = loc?.lng;
  useEffect(() => {
    if (dq.length < 2) {
      setRestaurants([]);
      setDishes([]);
      setDone('');
      setError('');
      return;
    }
    const ctrl = new AbortController();
    setLoading(true);
    setError('');
    api
      .get<{ restaurants?: unknown[]; dishes?: unknown[] }>('/search', { q: dq, lat, lng }, ctrl.signal)
      .then((d) => {
        setRestaurants((d?.restaurants ?? []).map(normRestaurant));
        setDishes(
          (d?.dishes ?? []).map((raw) => {
            const o = raw as Record<string, unknown>;
            return { ...normItem(o), restaurant: normRestaurant(o.restaurant ?? { id: o.restaurant_id, name: o.restaurant_name }) };
          }),
        );
        setDone(dq);
        setLoading(false);
      })
      .catch((e) => {
        if ((e as Error)?.name === 'AbortError') return;
        setError(errorMessage(e));
        setLoading(false);
      });
    return () => {
      ctrl.abort();
    };
  }, [dq, lat, lng]);

  const showR = tab !== 'dishes';
  const showD = tab !== 'restaurants';

  return (
    <div className="container-x max-w-4xl pt-6">
      <h1 className="sr-only">Search</h1>
      <label className="relative block">
        <span className="sr-only">Search for restaurants or dishes</span>
        <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-muted" aria-hidden />
        <input
          className="input rounded-xl py-3.5 pl-12 text-base"
          placeholder="Search for restaurants or dishes"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          autoFocus
          type="search"
        />
        {loading && <Spinner className="absolute right-4 top-1/2 h-5 w-5 -translate-y-1/2 text-brand" />}
      </label>

      {dq.length >= 2 && done && (
        <div className="mt-4 flex gap-2" role="group" aria-label="Result type">
          {(
            [
              ['all', 'All'],
              ['restaurants', `Restaurants (${restaurants.length})`],
              ['dishes', `Dishes (${dishes.length})`],
            ] as const
          ).map(([k, label]) => (
            <button key={k} type="button" aria-pressed={tab === k} className={`chip ${tab === k ? 'chip-on' : ''}`} onClick={() => setTab(k)}>
              {label}
            </button>
          ))}
        </div>
      )}

      <div className="mt-6">
        {error ? (
          <ErrorBox message={error} />
        ) : dq.length < 2 ? (
          <Empty emoji="🔎" title="What are you craving?" text="Search for a restaurant, cuisine or dish — try “biryani”, “dosa” or “pizza”." />
        ) : !done && loading ? (
          <div className="space-y-3" aria-busy="true">
            {Array.from({ length: 5 }, (_, i) => (
              <div key={i} className="skeleton h-20 w-full" />
            ))}
          </div>
        ) : done && restaurants.length === 0 && dishes.length === 0 ? (
          <Empty emoji="🥲" title={`No results for “${done}”`} text="Check the spelling or try something more general." />
        ) : (
          <div className="space-y-10">
            {showR && restaurants.length > 0 && (
              <section aria-labelledby="sr-rest">
                <h2 id="sr-rest" className="mb-3 text-lg font-black">
                  Restaurants
                </h2>
                <ul className="grid gap-3 sm:grid-cols-2">
                  {restaurants.map((r) => (
                    <li key={r.id}>
                      <Link
                        to={restaurantPath(r.id)}
                        className="card flex items-center gap-3 p-3 transition hover:shadow-md focus-visible:outline-2 focus-visible:outline-brand"
                      >
                        <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl text-4xl" style={{ background: tileGradient(r.color) }} aria-hidden>
                          {r.emoji}
                        </span>
                        <span className="min-w-0">
                          <span className="flex items-center gap-1.5 font-extrabold">
                            <span className="truncate">{r.name}</span>
                            {r.is_veg && <VegDot veg />}
                          </span>
                          <span className="mt-0.5 flex items-center gap-1.5 text-xs font-bold">
                            <RatingBadge rating={r.rating} />
                            <span>
                              {(r.eta_min ?? r.delivery_min)}–{(r.eta_min ?? r.delivery_min) + 5} mins
                            </span>
                          </span>
                          <span className="mt-0.5 block truncate text-xs text-muted">
                            {r.cuisines.join(', ')}
                            {r.distance_km !== undefined ? ` • ${km(r.distance_km)}` : ''}
                          </span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {showD && dishes.length > 0 && (
              <section aria-labelledby="sr-dish">
                <h2 id="sr-dish" className="mb-3 text-lg font-black">
                  Dishes
                </h2>
                <ul className="grid gap-3 sm:grid-cols-2">
                  {dishes.map((d) => {
                    const qty = cart.restaurantId === d.restaurant.id ? qtyOf(d.id) : 0;
                    return (
                      <li key={`${d.restaurant.id}-${d.id}`} className="card p-4">
                        <Link to={restaurantPath(d.restaurant.id)} className="flex items-center justify-between gap-2 border-b border-dashed border-line pb-2 text-xs hover:text-brand">
                          <span className="min-w-0">
                            <span className="block truncate font-extrabold">By {d.restaurant.name}</span>
                            <span className="text-muted">
                              ★ {d.restaurant.rating ? d.restaurant.rating.toFixed(1) : 'New'}
                              {d.restaurant.eta_min ? ` • ${d.restaurant.eta_min} mins` : ''}
                            </span>
                          </span>
                          <span aria-hidden className="text-lg">
                            →
                          </span>
                        </Link>
                        <div className="mt-3 flex gap-3">
                          <div className="min-w-0 flex-1">
                            <VegDot veg={d.is_veg} />
                            <p className="mt-1 font-extrabold">{d.name}</p>
                            <p className="text-sm font-bold text-ink-soft">{rupees(d.price)}</p>
                            {d.description && <p className="mt-1 line-clamp-2 text-xs text-muted">{d.description}</p>}
                          </div>
                          <div className="relative w-24 shrink-0 pb-4">
                            <div className="flex h-24 w-24 items-center justify-center rounded-xl text-5xl" style={{ background: tileGradient(d.restaurant.color) }} aria-hidden>
                              {d.emoji}
                            </div>
                            <div className="absolute inset-x-0 bottom-0 flex justify-center">
                              <QtyStepper
                                size="sm"
                                qty={qty}
                                name={d.name}
                                disabled={!d.in_stock}
                                onAdd={() => add(d, { id: d.restaurant.id, name: d.restaurant.name })}
                                onChange={(n) => setQty(d.id, n)}
                              />
                            </div>
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}
          </div>
        )}
      </div>
      {modal}
    </div>
  );
}
