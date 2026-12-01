import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { api } from '../lib/api';
import { currentCatalystUser, signOut as sdkSignOut } from '../lib/catalyst';
import { normItem, type Cart, type CartLine, type Loc, type MenuItem, type Quote, type User } from '../lib/types';

const LOC_KEY = 'tg_loc';
const CART_KEY = 'tg_cart';
const MAX_QTY = 20;

const EMPTY_CART: Cart = { restaurantId: null, restaurantName: '', lines: [] };

function readJson<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function readLoc(): Loc | null {
  const l = readJson<Loc>(LOC_KEY);
  if (l && Number.isFinite(l.lat) && Number.isFinite(l.lng)) return { lat: l.lat, lng: l.lng, label: l.label || 'Dropped pin' };
  return null;
}

function readCart(): Cart {
  const c = readJson<Cart>(CART_KEY);
  if (c && Array.isArray(c.lines) && c.lines.length > 0 && c.restaurantId) return c;
  return EMPTY_CART;
}

export type AddResult = 'added' | 'conflict';

interface AddInput {
  item: Pick<MenuItem, 'id' | 'name' | 'price' | 'is_veg'>;
  restaurant: { id: string; name: string };
  replace?: boolean;
}

interface AppState {
  user: User | null;
  authReady: boolean;
  refreshUser: () => Promise<void>;
  signOut: () => Promise<void>;

  loc: Loc | null;
  setLoc: (loc: Loc) => void;
  locOpen: boolean;
  openLocation: () => void;
  closeLocation: () => void;

  cart: Cart;
  cartCount: number;
  cartTotal: number;
  qtyOf: (itemId: string) => number;
  addItem: (input: AddInput) => AddResult;
  setQty: (itemId: string, qty: number) => void;
  clearCart: () => void;
  replaceCart: (cart: Cart) => void;
}

const Ctx = createContext<AppState | null>(null);

interface ServerCartRow {
  item_id?: string | number;
  id?: string | number;
  qty?: number | string;
  restaurant_id?: string | number;
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [loc, setLocState] = useState<Loc | null>(readLoc);
  const [locOpen, setLocOpen] = useState(false);
  const [cart, setCart] = useState<Cart>(readCart);

  // Ref mirror so conflict checks read the *current* cart before calling setCart (spec §6.15).
  const cartRef = useRef<Cart>(cart);
  cartRef.current = cart;
  const locRef = useRef<Loc | null>(loc);
  locRef.current = loc;
  // Server sync is only enabled after we've had the chance to restore the server cart.
  const syncReady = useRef(false);

  const commitCart = useCallback((next: Cart) => {
    cartRef.current = next;
    setCart(next);
  }, []);

  /* ---------- auth ---------- */
  const loadMe = useCallback(async () => {
    const cu = await currentCatalystUser();
    if (!cu) {
      setUser(null);
      return null;
    }
    try {
      const me = await api.get<{ authenticated: boolean; user: User | null }>('/me');
      const u = me.authenticated && me.user ? { ...me.user, id: String(me.user.id) } : null;
      setUser(u);
      return u;
    } catch {
      // Session exists but API unreachable: keep a minimal user so the UI reflects sign-in.
      const u: User = {
        id: cu.user_id ?? '',
        name: [cu.first_name, cu.last_name].filter(Boolean).join(' ') || 'You',
        email: cu.email_id ?? '',
      };
      setUser(u);
      return u;
    }
  }, []);

  const restoreServerCart = useCallback(async () => {
    try {
      const raw = await api.get<unknown>('/cart');
      let restaurantId = '';
      let fallbackName = '';
      let rows: ServerCartRow[] = [];
      if (Array.isArray(raw)) rows = raw as ServerCartRow[];
      else if (raw && typeof raw === 'object') {
        const o = raw as { restaurant_id?: string | number; items?: ServerCartRow[]; lines?: ServerCartRow[] };
        fallbackName = String((raw as { restaurant_name?: string }).restaurant_name ?? '');
        restaurantId = o.restaurant_id ? String(o.restaurant_id) : '';
        rows = o.items ?? o.lines ?? [];
      }
      if (!rows.length) return;
      if (!restaurantId) restaurantId = String(rows[0].restaurant_id ?? '');
      if (!restaurantId) return;
      const items = rows
        .map((r) => ({ item_id: String(r.item_id ?? r.id), qty: Math.min(MAX_QTY, Math.max(1, Number(r.qty) || 1)) }))
        .filter((r) => r.item_id && r.item_id !== 'undefined');
      if (!items.length) return;
      const l = locRef.current;
      const q = await api.post<Quote>('/cart/quote', { restaurant_id: restaurantId, items, lat: l?.lat, lng: l?.lng });
      if (cartRef.current.lines.length > 0) return; // user added something meanwhile
      const lines: CartLine[] = (q.lines ?? [])
        .filter((ln) => !ln.problem && (ln as { in_stock?: boolean }).in_stock !== false)
        .map((ln) => {
          const it = normItem(ln);
          return { id: String(ln.item_id ?? it.id), name: it.name, price: it.price, is_veg: it.is_veg, qty: Number(ln.qty) || 1 };
        });
      if (lines.length) {
        commitCart({ restaurantId: String(q.restaurant?.id ?? restaurantId), restaurantName: q.restaurant?.name || fallbackName, lines });
      }
    } catch {
      /* best effort */
    }
  }, [commitCart]);

  useEffect(() => {
    let alive = true;
    (async () => {
      const u = await loadMe();
      if (!alive) return;
      if (u && cartRef.current.lines.length === 0) await restoreServerCart();
      syncReady.current = true;
      if (alive) setAuthReady(true);
    })();
    return () => {
      alive = false;
    };
  }, [loadMe, restoreServerCart]);

  const refreshUser = useCallback(async () => {
    await loadMe();
  }, [loadMe]);

  const signOut = useCallback(async () => {
    commitCart(EMPTY_CART);
    try {
      localStorage.removeItem(CART_KEY);
    } catch {
      /* ignore */
    }
    setUser(null);
    await sdkSignOut(window.location.origin + '/');
  }, [commitCart]);

  /* ---------- location ---------- */
  const setLoc = useCallback((l: Loc) => {
    setLocState(l);
    try {
      localStorage.setItem(LOC_KEY, JSON.stringify(l));
    } catch {
      /* ignore */
    }
  }, []);
  const openLocation = useCallback(() => {
    setLocOpen(true);
  }, []);
  const closeLocation = useCallback(() => {
    setLocOpen(false);
  }, []);

  /* ---------- cart ---------- */
  useEffect(() => {
    try {
      if (cart.lines.length) localStorage.setItem(CART_KEY, JSON.stringify(cart));
      else localStorage.removeItem(CART_KEY);
    } catch {
      /* ignore */
    }
  }, [cart]);

  // Debounced server mirror for signed-in users (skips unchanged payloads, never pushes the initial empty cart).
  const lastSent = useRef(JSON.stringify({ restaurant_id: null, items: [] }));
  useEffect(() => {
    if (!user || !authReady || !syncReady.current) return;
    const payload = {
      restaurant_id: cart.restaurantId,
      items: cart.lines.map((l) => ({ item_id: l.id, qty: l.qty })),
    };
    const key = JSON.stringify(payload);
    if (key === lastSent.current) return;
    const t = setTimeout(() => {
      lastSent.current = key;
      api.put('/cart', payload).catch(() => {
        lastSent.current = '';
      });
    }, 800);
    return () => {
      clearTimeout(t);
    };
  }, [cart, user, authReady]);

  const addItem = useCallback(
    ({ item, restaurant, replace }: AddInput): AddResult => {
      // Read the current cart BEFORE setCart — never decide 'conflict' inside an updater.
      const current = cartRef.current;
      const differs = current.lines.length > 0 && current.restaurantId !== restaurant.id;
      if (differs && !replace) return 'conflict';
      const base: Cart = differs ? { restaurantId: restaurant.id, restaurantName: restaurant.name, lines: [] } : current;
      const existing = base.lines.find((l) => l.id === item.id);
      const lines = existing
        ? base.lines.map((l) => (l.id === item.id ? { ...l, qty: Math.min(MAX_QTY, l.qty + 1) } : l))
        : [...base.lines, { id: item.id, name: item.name, price: item.price, is_veg: item.is_veg, qty: 1 }];
      commitCart({ restaurantId: restaurant.id, restaurantName: restaurant.name || base.restaurantName, lines });
      return 'added';
    },
    [commitCart],
  );

  const setQty = useCallback(
    (itemId: string, qty: number) => {
      const current = cartRef.current;
      const q = Math.max(0, Math.min(MAX_QTY, Math.floor(qty)));
      const lines =
        q === 0 ? current.lines.filter((l) => l.id !== itemId) : current.lines.map((l) => (l.id === itemId ? { ...l, qty: q } : l));
      commitCart(lines.length ? { ...current, lines } : EMPTY_CART);
    },
    [commitCart],
  );

  const clearCart = useCallback(() => {
    commitCart(EMPTY_CART);
  }, [commitCart]);

  const replaceCart = useCallback(
    (c: Cart) => {
      commitCart(c.lines.length ? c : EMPTY_CART);
    },
    [commitCart],
  );

  const qtyOf = useCallback((itemId: string) => cart.lines.find((l) => l.id === itemId)?.qty ?? 0, [cart]);

  const cartCount = useMemo(() => cart.lines.reduce((s, l) => s + l.qty, 0), [cart]);
  const cartTotal = useMemo(() => cart.lines.reduce((s, l) => s + l.qty * l.price, 0), [cart]);

  const value: AppState = {
    user,
    authReady,
    refreshUser,
    signOut,
    loc,
    setLoc,
    locOpen,
    openLocation,
    closeLocation,
    cart,
    cartCount,
    cartTotal,
    qtyOf,
    addItem,
    setQty,
    clearCart,
    replaceCart,
  };

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp(): AppState {
  const v = useContext(Ctx);
  if (!v) throw new Error('useApp must be used inside <AppProvider>');
  return v;
}
