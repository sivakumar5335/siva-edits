import { useEffect, useId, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Heart, LoaderCircle, Minus, Plus, Star, X } from 'lucide-react';
import { api, errorMessage } from '../lib/api';
import { useBodyLock } from '../lib/hooks';
import { costForTwo, km } from '../lib/format';
import type { MenuItem, Restaurant } from '../lib/types';
import { useApp } from '../state/app';
import { restaurantPath } from '../lib/links';

export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(' ');
}

/* ---------- small atoms ---------- */

export function VegDot({ veg, className }: { veg: boolean; className?: string }) {
  return (
    <span
      role="img"
      aria-label={veg ? 'Veg' : 'Non-veg'}
      title={veg ? 'Veg' : 'Non-veg'}
      className={cx(
        'inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-[3px] border-[1.5px] bg-white',
        veg ? 'border-veg' : 'border-nonveg',
        className,
      )}
    >
      <span className={cx('h-1.5 w-1.5 rounded-full', veg ? 'bg-veg' : 'bg-nonveg')} />
    </span>
  );
}

export function RatingBadge({ rating, className }: { rating: number; className?: string }) {
  return (
    <span
      className={cx(
        'inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-xs font-extrabold text-white',
        rating >= 3.5 ? 'bg-success' : rating >= 2.5 ? 'bg-brand' : 'bg-danger',
        className,
      )}
      aria-label={`Rated ${rating.toFixed(1)} out of 5`}
    >
      <Star className="h-3 w-3 fill-current" aria-hidden />
      {rating ? rating.toFixed(1) : 'New'}
    </span>
  );
}

export function Spinner({ className, label = 'Loading' }: { className?: string; label?: string }) {
  return <LoaderCircle className={cx('animate-spin', className ?? 'h-5 w-5')} aria-label={label} />;
}

export function Empty({
  emoji,
  title,
  text,
  cta,
  className,
}: {
  emoji: string;
  title: string;
  text?: ReactNode;
  cta?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cx('mx-auto flex max-w-md flex-col items-center px-4 py-14 text-center animate-fade-up', className)}>
      <div className="mb-4 text-7xl" aria-hidden>
        {emoji}
      </div>
      <h2 className="text-xl font-black text-ink">{title}</h2>
      {text && <p className="mt-2 text-sm text-muted">{text}</p>}
      {cta && <div className="mt-5">{cta}</div>}
    </div>
  );
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl border border-danger/30 bg-danger/5 px-4 py-3 text-sm text-danger">
      <span className="flex-1 font-semibold">{message}</span>
      {onRetry && (
        <button type="button" className="font-extrabold underline" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}

/* ---------- modal / bottom sheet ---------- */

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
  dismissable = true,
  size = 'md',
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  subtitle?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  dismissable?: boolean;
  size?: 'sm' | 'md' | 'lg';
}) {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  useBodyLock(open);

  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    const t = setTimeout(() => {
      panelRef.current?.focus();
    }, 0);
    return () => {
      clearTimeout(t);
      prev?.focus?.();
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && dismissable) onClose();
      if (e.key === 'Tab' && panelRef.current) {
        const f = panelRef.current.querySelectorAll<HTMLElement>(
          'a[href],button:not([disabled]),input:not([disabled]),textarea:not([disabled]),select:not([disabled]),[tabindex]:not([tabindex="-1"])',
        );
        if (!f.length) return;
        const first = f[0];
        const last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
    };
  }, [open, dismissable, onClose]);

  if (!open) return null;
  const width = size === 'sm' ? 'sm:max-w-sm' : size === 'lg' ? 'sm:max-w-2xl' : 'sm:max-w-lg';
  return (
    <div className="fixed inset-0 z-[1000] flex items-end justify-center sm:items-center sm:p-4">
      <div
        className="absolute inset-0 bg-ink/60 animate-[fade-up_0.2s_ease-out_both]"
        aria-hidden
        onClick={dismissable ? onClose : undefined}
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={cx(
          'relative flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl outline-none animate-fade-up sm:rounded-2xl',
          width,
        )}
      >
        <div className="mx-auto mt-2 h-1.5 w-10 rounded-full bg-line sm:hidden" aria-hidden />
        <div className="flex items-start gap-3 px-5 pb-3 pt-4 sm:px-6 sm:pt-5">
          <div className="min-w-0 flex-1">
            <h2 id={titleId} className="text-lg font-black text-ink">
              {title}
            </h2>
            {subtitle && <p className="mt-0.5 text-sm text-muted">{subtitle}</p>}
          </div>
          {dismissable && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="-mr-1 rounded-full p-1.5 text-muted hover:bg-soft hover:text-ink focus-visible:outline-2 focus-visible:outline-brand"
            >
              <X className="h-5 w-5" />
            </button>
          )}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5 sm:px-6">{children}</div>
        {footer && <div className="border-t border-line px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6">{footer}</div>}
      </div>
    </div>
  );
}

export function ConfirmModal({
  open,
  title,
  text,
  cancelLabel,
  confirmLabel,
  onCancel,
  onConfirm,
  busy,
  danger,
}: {
  open: boolean;
  title: string;
  text: ReactNode;
  cancelLabel: string;
  confirmLabel: string;
  onCancel: () => void;
  onConfirm: () => void;
  busy?: boolean;
  danger?: boolean;
}) {
  return (
    <Modal
      open={open}
      onClose={onCancel}
      title={title}
      size="sm"
      footer={
        <div className="flex gap-3">
          <button type="button" className="btn-outline flex-1" onClick={onCancel} disabled={busy}>
            {cancelLabel}
          </button>
          <button
            type="button"
            className={cx(danger ? 'btn-primary !bg-danger hover:!brightness-95' : 'btn-green', 'flex-1')}
            onClick={onConfirm}
            disabled={busy}
          >
            {busy && <Spinner className="h-4 w-4" />}
            {confirmLabel}
          </button>
        </div>
      }
    >
      <p className="text-sm text-ink-soft">{text}</p>
    </Modal>
  );
}

/* ---------- ADD / stepper ---------- */

export function QtyStepper({
  qty,
  onAdd,
  onChange,
  disabled,
  name,
  size = 'md',
}: {
  qty: number;
  onAdd: () => void;
  onChange: (qty: number) => void;
  disabled?: boolean;
  name: string;
  size?: 'sm' | 'md';
}) {
  const h = size === 'sm' ? 'h-8 w-[84px] text-sm' : 'h-9 w-24 text-sm';
  if (disabled) {
    return (
      <span className={cx('inline-flex items-center justify-center rounded-lg border border-line bg-white font-extrabold text-muted shadow-sm', h)}>
        Sold out
      </span>
    );
  }
  if (qty <= 0) {
    return (
      <button
        type="button"
        onClick={onAdd}
        aria-label={`Add ${name} to cart`}
        className={cx(
          'inline-flex items-center justify-center rounded-lg border border-line bg-white font-black text-success shadow-md transition hover:bg-soft focus-visible:outline-2 focus-visible:outline-brand',
          h,
        )}
      >
        ADD
      </button>
    );
  }
  return (
    <div className={cx('inline-flex items-center justify-between rounded-lg border border-line bg-white font-black text-success shadow-md', h)}>
      <button
        type="button"
        className="flex h-full flex-1 items-center justify-center rounded-l-lg hover:bg-soft focus-visible:outline-2 focus-visible:outline-brand"
        onClick={() => onChange(qty - 1)}
        aria-label={`Remove one ${name}`}
      >
        <Minus className="h-3.5 w-3.5" strokeWidth={3} />
      </button>
      <span aria-live="polite" aria-label={`${qty} in cart`}>
        {qty}
      </span>
      <button
        type="button"
        className="flex h-full flex-1 items-center justify-center rounded-r-lg hover:bg-soft disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-brand"
        onClick={() => onChange(qty + 1)}
        disabled={qty >= 20}
        aria-label={`Add one more ${name}`}
      >
        <Plus className="h-3.5 w-3.5" strokeWidth={3} />
      </button>
    </div>
  );
}

/* ---------- favourites ---------- */

export function FavButton({
  restaurantId,
  initial,
  className,
  onChange,
}: {
  restaurantId: string;
  initial?: boolean;
  className?: string;
  onChange?: (fav: boolean) => void;
}) {
  const { user } = useApp();
  const navigate = useNavigate();
  const location = useLocation();
  const [fav, setFav] = useState(!!initial);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setFav(!!initial);
  }, [initial]);

  const toggle = async (e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!user) {
      navigate(`/login?next=${encodeURIComponent(location.pathname + location.search)}`);
      return;
    }
    if (busy) return;
    const next = !fav;
    setFav(next);
    setBusy(true);
    try {
      const res = await api.post<{ favourite?: boolean } | null>(`/favourites/${restaurantId}/toggle`);
      const v = res && typeof res.favourite === 'boolean' ? res.favourite : next;
      setFav(v);
      onChange?.(v);
    } catch (err) {
      setFav(!next);
      window.alert(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={fav ? 'Remove from favourites' : 'Add to favourites'}
      aria-pressed={fav}
      className={cx(
        'inline-flex h-9 w-9 items-center justify-center rounded-full bg-white/95 shadow-md transition hover:scale-105 focus-visible:outline-2 focus-visible:outline-brand',
        className,
      )}
    >
      <Heart className={cx('h-[18px] w-[18px]', fav ? 'fill-nonveg text-nonveg' : 'text-ink-soft')} />
    </button>
  );
}

/* ---------- restaurant card ---------- */

export function tileGradient(color: string): string {
  return `linear-gradient(135deg, ${color}26 0%, ${color}59 55%, ${color}99 100%)`;
}

export function RestaurantCard({ r, onFavChange }: { r: Restaurant; onFavChange?: (fav: boolean) => void }) {
  const eta = r.eta_min ?? r.delivery_min;
  const closed = !r.is_open;
  return (
    <Link
      to={restaurantPath(r.id)}
      className={cx(
        'group block rounded-2xl transition animate-fade-up focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand',
        closed && 'opacity-60 grayscale',
      )}
      aria-label={`${r.name}${closed ? ' (closed)' : ''}`}
    >
      <div className="relative h-44 overflow-hidden rounded-2xl" style={{ background: tileGradient(r.color) }}>
        <div className="absolute inset-0 flex items-center justify-center pb-4">
          <span className="text-[88px] leading-none drop-shadow-md transition-transform duration-300 group-hover:scale-110" aria-hidden>
            {r.emoji}
          </span>
        </div>
        {r.promoted && (
          <span className="absolute left-3 top-3 rounded-md bg-ink/75 px-1.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-white">
            Ad
          </span>
        )}
        <div className="absolute right-3 top-3">
          <FavButton restaurantId={r.id} initial={r.favourite} onChange={onFavChange} />
        </div>
        {closed ? (
          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent px-3 pb-2.5 pt-8">
            <p className="text-lg font-black uppercase tracking-tight text-white">Closed now</p>
          </div>
        ) : (
          r.offer_text && (
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/40 to-transparent px-3 pb-2.5 pt-10">
              <p className="truncate text-lg font-black uppercase leading-tight tracking-tight text-white">{r.offer_text}</p>
            </div>
          )
        )}
      </div>
      <div className="px-1 pt-2.5">
        <h3 className="flex items-center gap-1.5 text-[17px] font-extrabold leading-tight text-ink">
          <span className="truncate">{r.name}</span>
          {r.is_veg && <VegDot veg />}
        </h3>
        <p className="mt-1 flex items-center gap-1.5 text-sm font-bold text-ink">
          <RatingBadge rating={r.rating} />
          <span aria-hidden>•</span>
          <span>
            {eta}–{eta + 5} mins
          </span>
        </p>
        <p className="mt-1 truncate text-sm text-muted">{r.cuisines.join(', ')}</p>
        <p className="truncate text-sm text-muted">
          {[r.area, r.distance_km !== undefined ? km(r.distance_km) : null, costForTwo(r.cost_for_two)].filter(Boolean).join(' • ')}
        </p>
      </div>
    </Link>
  );
}

export function RestaurantCardSkeleton() {
  return (
    <div aria-hidden>
      <div className="skeleton h-44 w-full rounded-2xl" />
      <div className="skeleton mt-3 h-4 w-3/4" />
      <div className="skeleton mt-2 h-3.5 w-1/2" />
      <div className="skeleton mt-2 h-3.5 w-2/3" />
    </div>
  );
}

export function RestaurantGrid({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-1 gap-x-6 gap-y-8 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{children}</div>;
}

export function Breadcrumb({ items }: { items: { label: string; to?: string }[] }) {
  return (
    <nav aria-label="Breadcrumb" className="text-xs text-muted">
      <ol className="flex flex-wrap items-center gap-1">
        {items.map((it, i) => (
          <li key={i} className="flex items-center gap-1">
            {it.to ? (
              <Link to={it.to} className="hover:text-ink">
                {it.label}
              </Link>
            ) : (
              <span className="font-bold text-ink-soft" aria-current="page">
                {it.label}
              </span>
            )}
            {i < items.length - 1 && <span aria-hidden>/</span>}
          </li>
        ))}
      </ol>
    </nav>
  );
}

/* ---------- add-to-cart with single-restaurant conflict modal ---------- */

interface PendingAdd {
  item: Pick<MenuItem, 'id' | 'name' | 'price' | 'is_veg'>;
  restaurant: { id: string; name: string };
}

export function useAddToCart() {
  const { addItem, cart } = useApp();
  const [pending, setPending] = useState<PendingAdd | null>(null);

  const add = (item: PendingAdd['item'], restaurant: PendingAdd['restaurant']) => {
    const res = addItem({ item, restaurant });
    if (res === 'conflict') setPending({ item, restaurant });
  };

  const modal = (
    <ConfirmModal
      open={!!pending}
      title="Items already in cart"
      text={
        <>
          Your cart contains items from <b>{cart.restaurantName || 'another restaurant'}</b>. Would you like to discard them and add items from{' '}
          <b>{pending?.restaurant.name}</b> instead?
        </>
      }
      cancelLabel="No"
      confirmLabel="Yes, start afresh"
      onCancel={() => setPending(null)}
      onConfirm={() => {
        if (pending) addItem({ ...pending, replace: true });
        setPending(null);
      }}
    />
  );

  return { add, modal };
}
