import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, errorMessage } from '../lib/api';
import { useTitle } from '../lib/hooks';
import { normRestaurant, type Restaurant } from '../lib/types';
import { useApp } from '../state/app';
import { Empty, ErrorBox, RestaurantCard, RestaurantCardSkeleton, RestaurantGrid } from '../components/ui';

export default function FavouritesPage() {
  useTitle('Favourites');
  const { user, authReady, loc } = useApp();
  const [list, setList] = useState<Restaurant[] | null>(null);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);

  useEffect(() => {
    if (!user) return;
    let alive = true;
    setError('');
    api
      .get<unknown[]>('/favourites', { lat: loc?.lat, lng: loc?.lng })
      .then((d) => {
        if (!alive) return;
        const arr = (Array.isArray(d) ? d : []) as Record<string, unknown>[];
        setList(arr.map((x) => ({ ...normRestaurant(x.restaurant ?? x), favourite: true })));
      })
      .catch((e) => {
        if (alive) setError(errorMessage(e));
      });
    return () => {
      alive = false;
    };
  }, [user, reload, loc?.lat, loc?.lng]);

  if (authReady && !user) {
    return (
      <Empty
        emoji="💛"
        title="Log in to see your favourites"
        text="Tap the heart on any restaurant to save it here."
        cta={
          <Link to={`/login?next=${encodeURIComponent('/favourites')}`} className="btn-primary">
            Log in
          </Link>
        }
      />
    );
  }

  return (
    <div className="container-x pt-6">
      <h1 className="mb-5 text-2xl font-black">Favourites</h1>
      {error ? (
        <ErrorBox message={error} onRetry={() => setReload((n) => n + 1)} />
      ) : !list ? (
        <RestaurantGrid>
          {Array.from({ length: 4 }, (_, i) => (
            <RestaurantCardSkeleton key={i} />
          ))}
        </RestaurantGrid>
      ) : list.length === 0 ? (
        <Empty
          emoji="💔"
          title="No favourites yet"
          text="Tap the heart on any restaurant to save it here for quick reordering."
          cta={
            <Link to="/" className="btn-primary">
              Explore restaurants
            </Link>
          }
        />
      ) : (
        <RestaurantGrid>
          {list.map((r) => (
            <RestaurantCard
              key={r.id}
              r={r}
              onFavChange={(fav) => {
                if (!fav) setList((l) => (l ? l.filter((x) => x.id !== r.id) : l));
              }}
            />
          ))}
        </RestaurantGrid>
      )}
    </div>
  );
}
