import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { List, Map as MapIcon, MapPin } from 'lucide-react';
import { api, errorMessage } from '../lib/api';
import { useTitle } from '../lib/hooks';
import { normRestaurant, type Cuisine, type Restaurant } from '../lib/types';
import { useApp } from '../state/app';
import { MapView, type MapMarker } from '../components/MapView';
import { Empty, ErrorBox, RestaurantCard, RestaurantCardSkeleton, RestaurantGrid, cx } from '../components/ui';
import { restaurantPath } from '../lib/links';

const CUISINE_EMOJI: Record<string, string> = {
  biryani: '🍛',
  mughlai: '🍖',
  hyderabadi: '🍛',
  'south indian': '🥞',
  tiffin: '🥞',
  meals: '🍱',
  'north indian': '🍲',
  punjabi: '🍲',
  tandoor: '🍢',
  pizza: '🍕',
  italian: '🍝',
  pasta: '🍝',
  burgers: '🍔',
  burger: '🍔',
  american: '🍔',
  'fast food': '🍟',
  chinese: '🍜',
  asian: '🥢',
  thai: '🥡',
  desserts: '🍨',
  'ice cream': '🍦',
  sweets: '🍬',
  snacks: '🥟',
  healthy: '🥗',
  salads: '🥗',
  juices: '🧃',
  rolls: '🌯',
  kebabs: '🍢',
  seafood: '🐟',
  chettinad: '🦐',
  cafe: '☕',
  beverages: '🥤',
  continental: '🥪',
};

export function cuisineEmoji(name: string, fallback?: string): string {
  return fallback || CUISINE_EMOJI[name.toLowerCase()] || '🍽️';
}

const SORTS = [
  { value: '', label: 'Relevance' },
  { value: 'rating', label: 'Rating: High to Low' },
  { value: 'time', label: 'Delivery time' },
  { value: 'cost_low', label: 'Cost: Low to High' },
  { value: 'cost_high', label: 'Cost: High to Low' },
];

type ToggleKey = 'veg' | 'rating' | 'fast' | 'offers';
const CHIPS: { key: ToggleKey; label: string }[] = [
  { key: 'veg', label: 'Pure Veg' },
  { key: 'rating', label: 'Rating 4.0+' },
  { key: 'fast', label: 'Fast delivery' },
  { key: 'offers', label: 'Offers' },
];

export default function HomePage() {
  useTitle('Order food online');
  const { loc, openLocation } = useApp();
  const navigate = useNavigate();
  const [cuisines, setCuisines] = useState<Cuisine[]>([]);
  const [cuisine, setCuisine] = useState('');
  const [sort, setSort] = useState('');
  const [toggles, setToggles] = useState<Record<ToggleKey, boolean>>({ veg: false, rating: false, fast: false, offers: false });
  const [view, setView] = useState<'list' | 'map'>('list');
  const [list, setList] = useState<Restaurant[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);

  const lat = loc?.lat;
  const lng = loc?.lng;

  useEffect(() => {
    let alive = true;
    api
      .get<unknown[]>('/cuisines', { lat, lng })
      .then((data) => {
        if (!alive) return;
        const arr = (Array.isArray(data) ? data : []) as Record<string, unknown>[];
        setCuisines(
          arr
            .map((c) => ({ name: String(c.name ?? c.cuisine ?? ''), count: Number(c.count) || 0, emoji: c.emoji ? String(c.emoji) : undefined }))
            .filter((c) => c.name)
            .slice(0, 16),
        );
      })
      .catch(() => {
        if (alive) setCuisines([]);
      });
    return () => {
      alive = false;
    };
  }, [lat, lng]);

  useEffect(() => {
    const ctrl = new AbortController();
    setLoading(true);
    setError('');
    api
      .getFull<unknown[]>(
        '/restaurants',
        {
          lat,
          lng,
          cuisine: cuisine || undefined,
          veg: toggles.veg ? 1 : undefined,
          rating: toggles.rating ? 4 : undefined,
          fast: toggles.fast ? 1 : undefined,
          offers: toggles.offers ? 1 : undefined,
          sort: sort || undefined,
        },
        ctrl.signal,
      )
      .then(({ data, meta }) => {
        const rs = (Array.isArray(data) ? data : []).map(normRestaurant);
        setList(rs);
        setTotal(Number(meta?.total ?? rs.length) || rs.length);
        setLoading(false);
      })
      .catch((e) => {
        if ((e as Error)?.name === 'AbortError') return;
        setError(errorMessage(e));
        setList([]);
        setLoading(false);
      });
    return () => {
      ctrl.abort();
    };
  }, [lat, lng, cuisine, sort, toggles, reload]);

  const anyFilter = !!cuisine || !!sort || Object.values(toggles).some(Boolean);
  const clearAll = () => {
    setCuisine('');
    setSort('');
    setToggles({ veg: false, rating: false, fast: false, offers: false });
  };

  const markers = useMemo<MapMarker[]>(() => {
    const ms: MapMarker[] = list.map((r) => ({
      id: `r-${r.id}`,
      lat: r.lat,
      lng: r.lng,
      emoji: r.emoji,
      title: r.name,
      onClick: () => navigate(restaurantPath(r.id)),
    }));
    if (loc) ms.push({ id: 'you', lat: loc.lat, lng: loc.lng, kind: 'you', title: 'You are here' });
    return ms;
  }, [list, loc, navigate]);

  const fitKey = useMemo(() => `${view}|${list.map((r) => r.id).join(',')}|${lat},${lng}`, [view, list, lat, lng]);

  return (
    <div className="container-x pb-6 pt-6">
      {!loc && (
        <div className="mb-6 flex flex-col gap-3 rounded-2xl bg-brand-soft p-4 sm:flex-row sm:items-center">
          <MapPin className="hidden h-6 w-6 shrink-0 text-brand sm:block" aria-hidden />
          <p className="flex-1 text-sm font-bold text-ink-soft">
            Set your delivery location to see accurate delivery times, fees and restaurants that deliver to you.
          </p>
          <button type="button" className="btn-primary" onClick={openLocation}>
            Set location
          </button>
        </div>
      )}

      {cuisines.length > 0 && (
        <section aria-labelledby="mind-heading" className="mb-8">
          <h2 id="mind-heading" className="mb-3 text-xl font-black sm:text-2xl">
            What&apos;s on your mind?
          </h2>
          <div className="no-scrollbar -mx-4 flex gap-4 overflow-x-auto px-4 pb-2 sm:-mx-6 sm:px-6">
            {cuisines.map((c) => {
              const on = cuisine === c.name;
              return (
                <button
                  key={c.name}
                  type="button"
                  aria-pressed={on}
                  aria-label={`${c.name} (${c.count})`}
                  onClick={() => setCuisine(on ? '' : c.name)}
                  className="group flex w-20 shrink-0 flex-col items-center gap-1.5 rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand sm:w-24"
                >
                  <span
                    className={cx(
                      'flex h-20 w-20 items-center justify-center rounded-full bg-soft text-4xl transition group-hover:scale-105 sm:h-24 sm:w-24 sm:text-5xl',
                      on && 'ring-[3px] ring-brand ring-offset-2',
                    )}
                    aria-hidden
                  >
                    {cuisineEmoji(c.name, c.emoji)}
                  </span>
                  <span className={cx('w-full truncate text-center text-xs font-extrabold sm:text-sm', on ? 'text-brand' : 'text-ink-soft')}>
                    {c.name}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-black sm:text-2xl">{loc ? 'Restaurants near you' : 'Restaurants in Chennai'}</h1>
          <p className="text-sm text-muted">
            {loading ? 'Loading…' : `${total} ${total === 1 ? 'restaurant' : 'restaurants'}`}
            {cuisine ? ` • ${cuisine}` : ''}
          </p>
        </div>
        <div className="inline-flex rounded-xl border border-line bg-soft p-1" role="group" aria-label="View">
          <button
            type="button"
            aria-pressed={view === 'list'}
            onClick={() => setView('list')}
            className={cx('flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-extrabold', view === 'list' ? 'bg-white text-ink shadow-sm' : 'text-muted')}
          >
            <List className="h-4 w-4" aria-hidden /> List
          </button>
          <button
            type="button"
            aria-pressed={view === 'map'}
            onClick={() => setView('map')}
            className={cx('flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-extrabold', view === 'map' ? 'bg-white text-ink shadow-sm' : 'text-muted')}
          >
            <MapIcon className="h-4 w-4" aria-hidden /> Map
          </button>
        </div>
      </div>

      <div className="no-scrollbar sticky top-16 z-20 -mx-4 mb-6 flex items-center gap-2 overflow-x-auto bg-white/95 px-4 py-2 backdrop-blur sm:-mx-6 sm:px-6">
        <label className="shrink-0">
          <span className="sr-only">Sort by</span>
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value)}
            className="chip pr-3 outline-none"
            aria-label="Sort by"
          >
            {SORTS.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
        {CHIPS.map((c) => (
          <button
            key={c.key}
            type="button"
            aria-pressed={toggles[c.key]}
            className={cx('chip', toggles[c.key] && 'chip-on')}
            onClick={() => setToggles((t) => ({ ...t, [c.key]: !t[c.key] }))}
          >
            {c.label}
          </button>
        ))}
        {anyFilter && (
          <button type="button" className="shrink-0 px-2 text-sm font-extrabold text-brand hover:underline" onClick={clearAll}>
            Clear all
          </button>
        )}
      </div>

      {error ? (
        <ErrorBox message={error} onRetry={() => setReload((n) => n + 1)} />
      ) : loading ? (
        <div>
          <p className="mb-5 text-sm font-semibold text-muted" role="status">
            Finding restaurants near {loc?.label ?? 'Chennai'}… new areas can take a few seconds the first time.
          </p>
          <RestaurantGrid>
            {Array.from({ length: 8 }, (_, i) => (
              <RestaurantCardSkeleton key={i} />
            ))}
          </RestaurantGrid>
        </div>
      ) : list.length === 0 ? (
        <Empty
          emoji="🍽️"
          title={anyFilter ? 'No restaurants match these filters' : 'No restaurants deliver here yet'}
          text={anyFilter ? 'Try removing a filter or two.' : 'Try a different location — we deliver within 12 km of each restaurant.'}
          cta={
            anyFilter ? (
              <button type="button" className="btn-primary" onClick={clearAll}>
                Clear all filters
              </button>
            ) : (
              <button type="button" className="btn-primary" onClick={openLocation}>
                Change location
              </button>
            )
          }
        />
      ) : view === 'map' ? (
        <MapView
          markers={markers}
          fitKey={fitKey}
          scrollWheelZoom
          ariaLabel="Map of nearby restaurants"
          className="h-[60vh] min-h-[360px] w-full overflow-hidden rounded-2xl border border-line"
        />
      ) : (
        <RestaurantGrid>
          {list.map((r) => (
            <RestaurantCard key={r.id} r={r} />
          ))}
        </RestaurantGrid>
      )}
    </div>
  );
}
