import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, errorMessage } from '../lib/api';
import { useTitle } from '../lib/hooks';
import { rupees, when } from '../lib/format';
import { normOrder, type Order } from '../lib/types';
import { useApp } from '../state/app';
import { Empty, ErrorBox, cx } from '../components/ui';
import { orderPath } from '../lib/links';

const STATUS_TEXT: Record<string, string> = {
  placed: 'Placed',
  confirmed: 'Confirmed',
  preparing: 'Preparing',
  out_for_delivery: 'Out for delivery',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
};

function StatusPill({ status }: { status: string }) {
  const cls =
    status === 'delivered' ? 'bg-success/10 text-success' : status === 'cancelled' ? 'bg-danger/10 text-danger' : 'bg-brand-soft text-brand-dark';
  return <span className={cx('rounded-full px-2.5 py-0.5 text-xs font-extrabold', cls)}>{STATUS_TEXT[status] ?? status}</span>;
}

export default function OrdersPage() {
  useTitle('Your orders');
  const { user, authReady } = useApp();
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);

  useEffect(() => {
    if (!user) return;
    let alive = true;
    setError('');
    api
      .get<unknown[]>('/orders')
      .then((list) => {
        if (alive) setOrders((Array.isArray(list) ? list : []).map(normOrder));
      })
      .catch((e) => {
        if (alive) setError(errorMessage(e));
      });
    return () => {
      alive = false;
    };
  }, [user, reload]);

  if (authReady && !user) {
    return (
      <Empty
        emoji="🧾"
        title="Log in to see your orders"
        text="Track live orders and reorder your favourites."
        cta={
          <Link to={`/login?next=${encodeURIComponent('/orders')}`} className="btn-primary">
            Log in
          </Link>
        }
      />
    );
  }

  return (
    <div className="container-x max-w-3xl pt-6">
      <h1 className="mb-5 text-2xl font-black">Your orders</h1>
      {error ? (
        <ErrorBox message={error} onRetry={() => setReload((n) => n + 1)} />
      ) : !orders ? (
        <div className="space-y-4" aria-busy="true">
          {Array.from({ length: 3 }, (_, i) => (
            <div key={i} className="skeleton h-40 w-full rounded-2xl" />
          ))}
        </div>
      ) : orders.length === 0 ? (
        <Empty
          emoji="🍱"
          title="No orders yet"
          text="When you place an order, it will show up here."
          cta={
            <Link to="/" className="btn-primary">
              Browse restaurants
            </Link>
          }
        />
      ) : (
        <ul className="space-y-4">
          {orders.map((o) => (
            <li key={o.id} className="card p-4 animate-fade-up sm:p-5">
              <div className="flex items-start gap-3">
                <span
                  className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl text-3xl"
                  style={{ background: `${o.restaurant?.color ?? '#fc8019'}33` }}
                  aria-hidden
                >
                  {o.restaurant?.emoji ?? '🍽️'}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="truncate font-black">{o.restaurant?.name ?? 'Restaurant'}</h2>
                    <StatusPill status={o.status} />
                  </div>
                  <p className="text-xs text-muted">
                    {[o.restaurant?.area, `#${o.order_no}`].filter(Boolean).join(' • ')}
                  </p>
                </div>
              </div>
              <p className="mt-3 line-clamp-2 border-t border-dashed border-line pt-3 text-sm text-ink-soft">
                {o.items.map((i) => `${i.name} × ${i.qty}`).join(', ')}
              </p>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-muted">
                  {when(o.placed_at)} • <span className="font-extrabold text-ink">{rupees(o.total)}</span>
                </p>
                <Link to={orderPath(o.id)} className="text-sm font-extrabold text-brand hover:underline">
                  Track order →
                </Link>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
