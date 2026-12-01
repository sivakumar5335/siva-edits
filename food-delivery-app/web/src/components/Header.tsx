import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { ChevronDown, CircleUser, Heart, LogOut, MapPin, Package, Search, ShoppingBag, User } from 'lucide-react';
import { rupees } from '../lib/format';
import { useApp } from '../state/app';
import { cx } from './ui';

export function Logo() {
  return (
    <Link to="/" className="flex shrink-0 items-center gap-2 rounded-lg focus-visible:outline-2 focus-visible:outline-brand" aria-label="Tastigo home">
      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand text-xl shadow-sm" aria-hidden>
        🛵
      </span>
      <span className="text-[22px] font-black tracking-tight text-ink">
        Tasti<span className="text-brand">go</span>
      </span>
    </Link>
  );
}

const navCls = ({ isActive }: { isActive: boolean }) =>
  cx(
    'flex items-center gap-1.5 rounded-lg px-2 py-2 text-sm font-extrabold transition hover:text-brand focus-visible:outline-2 focus-visible:outline-brand',
    isActive ? 'text-brand' : 'text-ink-soft',
  );

function UserMenu() {
  const { user, signOut } = useApp();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const location = useLocation();

  useEffect(() => {
    setOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (!user) return null;
  const first = (user.name || user.email || 'You').split(' ')[0];
  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        className="flex items-center gap-1.5 rounded-lg px-2 py-2 text-sm font-extrabold text-ink-soft hover:text-brand focus-visible:outline-2 focus-visible:outline-brand"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Account menu for ${user.name || user.email}`}
        onClick={() => setOpen((o) => !o)}
      >
        <CircleUser className="h-5 w-5" aria-hidden />
        <span className="hidden max-w-[110px] truncate lg:inline">{first}</span>
        <ChevronDown className="hidden h-4 w-4 lg:block" aria-hidden />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-full z-50 mt-2 w-56 overflow-hidden rounded-xl border border-line bg-white py-1 shadow-xl animate-fade-up">
          <div className="border-b border-line px-4 py-2.5">
            <p className="truncate text-sm font-extrabold text-ink">{user.name || 'Your account'}</p>
            <p className="truncate text-xs text-muted">{user.email}</p>
          </div>
          <Link role="menuitem" to="/account" className="flex items-center gap-2.5 px-4 py-2.5 text-sm font-bold text-ink-soft hover:bg-soft">
            <User className="h-4 w-4" aria-hidden /> Profile &amp; addresses
          </Link>
          <Link role="menuitem" to="/orders" className="flex items-center gap-2.5 px-4 py-2.5 text-sm font-bold text-ink-soft hover:bg-soft">
            <Package className="h-4 w-4" aria-hidden /> Orders
          </Link>
          <button
            role="menuitem"
            type="button"
            onClick={() => {
              setOpen(false);
              void signOut();
            }}
            className="flex w-full items-center gap-2.5 px-4 py-2.5 text-left text-sm font-bold text-danger hover:bg-soft"
          >
            <LogOut className="h-4 w-4" aria-hidden /> Sign out
          </button>
        </div>
      )}
    </div>
  );
}

export function Header() {
  const { loc, openLocation, user, authReady, cartCount, cartTotal } = useApp();
  const navigate = useNavigate();
  const location = useLocation();
  const [q, setQ] = useState('');

  useEffect(() => {
    if (location.pathname === '/search') {
      setQ(new URLSearchParams(location.search).get('q') ?? '');
    }
  }, [location.pathname, location.search]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    navigate(`/search?q=${encodeURIComponent(q.trim())}`);
  };

  const next = encodeURIComponent(location.pathname + location.search);

  return (
    <header className="sticky top-0 z-[500] border-b border-line bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/85">
      <div className="container-x flex h-16 items-center gap-3 sm:gap-5">
        <Logo />

        <button
          type="button"
          onClick={openLocation}
          className="group flex min-w-0 max-w-[46vw] items-center gap-1 rounded-lg py-1 text-left focus-visible:outline-2 focus-visible:outline-brand sm:max-w-[260px]"
          aria-label={`Delivery location: ${loc ? loc.label : 'not set'}. Change location`}
        >
          <MapPin className="h-4 w-4 shrink-0 text-brand" aria-hidden />
          <span className="truncate text-sm font-extrabold text-ink group-hover:text-brand">{loc ? loc.label : 'Set location'}</span>
          <ChevronDown className="h-4 w-4 shrink-0 text-brand" aria-hidden />
        </button>

        <form onSubmit={submit} role="search" className="relative ml-auto hidden w-full max-w-sm md:block">
          <label htmlFor="header-search" className="sr-only">
            Search for restaurants or dishes
          </label>
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
          <input
            id="header-search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search for restaurants or dishes"
            className="w-full rounded-full border border-line bg-soft py-2 pl-10 pr-4 text-sm outline-none transition placeholder:text-muted focus:border-brand focus:bg-white focus:ring-2 focus:ring-brand/20"
          />
        </form>

        <nav className="ml-auto flex items-center gap-0.5 md:ml-0" aria-label="Main">
          <NavLink to="/search" className={(s) => cx(navCls(s), 'md:hidden')} aria-label="Search">
            <Search className="h-5 w-5" aria-hidden />
          </NavLink>
          <NavLink to="/favourites" className={navCls} aria-label="Favourites">
            <Heart className="h-5 w-5" aria-hidden />
            <span className="hidden lg:inline">Favourites</span>
          </NavLink>
          <NavLink to="/orders" className={(s) => cx(navCls(s), 'hidden sm:flex')} aria-label="Orders">
            <Package className="h-5 w-5" aria-hidden />
            <span className="hidden lg:inline">Orders</span>
          </NavLink>
          {user ? (
            <UserMenu />
          ) : (
            <NavLink to={`/login?next=${next}`} className={navCls} aria-label="Sign in" aria-disabled={!authReady}>
              <User className="h-5 w-5" aria-hidden />
              <span className="hidden lg:inline">Sign in</span>
            </NavLink>
          )}
          <NavLink to="/checkout" className={navCls} aria-label={cartCount ? `Cart: ${cartCount} items, ${rupees(cartTotal)}` : 'Cart'}>
            <span className="relative">
              <ShoppingBag className="h-5 w-5" aria-hidden />
              {cartCount > 0 && (
                <span className="absolute -right-2 -top-2 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-success px-1 text-[10px] font-black text-white">
                  {cartCount}
                </span>
              )}
            </span>
            <span className="hidden sm:inline">{cartCount > 0 ? rupees(cartTotal) : 'Cart'}</span>
          </NavLink>
        </nav>
      </div>
    </header>
  );
}

export function Footer() {
  return (
    <footer className="mt-16 bg-ink text-white/80">
      <div className="container-x flex flex-col gap-4 py-10 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand text-lg" aria-hidden>
            🛵
          </span>
          <span className="text-lg font-black text-white">
            Tasti<span className="text-brand">go</span>
          </span>
        </div>
        <div className="max-w-xl text-sm sm:text-right">
          <p>Tastigo — a demo food-delivery app built entirely on Catalyst by Zoho (Slate, Functions, Data Store, Authentication).</p>
          <p className="mt-1 text-xs text-white/60">Map data © OpenStreetMap contributors</p>
        </div>
      </div>
    </footer>
  );
}
