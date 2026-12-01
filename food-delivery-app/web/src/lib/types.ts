export interface LatLng {
  lat: number;
  lng: number;
}

export interface Loc extends LatLng {
  label: string;
}

export interface User {
  id: string;
  name: string;
  email: string;
  phone?: string;
  role?: string;
  is_admin?: boolean;
}

export interface Restaurant {
  id: string;
  name: string;
  slug?: string;
  cuisines: string[];
  emoji: string;
  color: string;
  rating: number;
  rating_count: number;
  delivery_min: number;
  cost_for_two: number;
  lat: number;
  lng: number;
  area: string;
  address?: string;
  is_veg: boolean;
  is_open: boolean;
  offer_text?: string;
  promoted: boolean;
  distance_km?: number;
  eta_min?: number;
  serviceable?: boolean;
  favourite?: boolean;
  is_demo?: boolean;
}

export interface MenuItem {
  id: string;
  category_id?: string;
  restaurant_id?: string;
  name: string;
  description?: string;
  emoji: string;
  price: number;
  is_veg: boolean;
  bestseller: boolean;
  in_stock: boolean;
}

export interface MenuCategory {
  id: string;
  name: string;
  items: MenuItem[];
}

export interface Review {
  id: string;
  user_name: string;
  rating: number;
  comment?: string;
  created_at?: string | number;
}

export interface RestaurantDetail extends Restaurant {
  menu: MenuCategory[];
  reviews: Review[];
}

export interface Cuisine {
  name: string;
  count: number;
  emoji?: string;
}

export interface DishResult extends MenuItem {
  restaurant: Restaurant;
}

export interface SearchResult {
  restaurants: Restaurant[];
  dishes: DishResult[];
}

export interface CartLine {
  id: string;
  name: string;
  price: number;
  is_veg: boolean;
  qty: number;
}

export interface Cart {
  restaurantId: string | null;
  restaurantName: string;
  lines: CartLine[];
}

export interface QuoteLine {
  item_id: string;
  name: string;
  price: number;
  qty: number;
  is_veg: boolean;
  emoji?: string;
  total?: number;
  problem?: string | null;
}

export interface QuoteProblem {
  item_id?: string;
  code?: string;
  type?: string;
  reason?: string;
  message?: string;
  name?: string;
}

export interface Bill {
  items_total: number;
  delivery_fee: number;
  distance_km?: number;
  delivery_km?: number;
  platform_fee: number;
  taxes: number;
  discount: number;
  tip: number;
  total: number;
  coupon_code?: string | null;
  coupon_message?: string | null;
  coupon_ok?: boolean;
  free_delivery?: boolean;
}

export interface CouponInfo {
  code: string;
  description: string;
  kind?: string;
  value?: number;
  min_order?: number;
  max_discount?: number;
  applicable: boolean;
  hint?: string | null;
}

export interface Quote {
  restaurant: Restaurant;
  lines: QuoteLine[];
  bill: Bill;
  coupons: CouponInfo[];
  coupon?: { code?: string; ok?: boolean; applied?: boolean; message?: string; error?: string } | null;
  serviceable: boolean;
  open: boolean;
  problems: QuoteProblem[];
}

export interface Address {
  id: string;
  label: string;
  line1: string;
  landmark?: string;
  lat: number;
  lng: number;
  is_default: boolean;
}

export interface GeoResult {
  label: string;
  address?: string;
  display_name?: string;
  lat: number;
  lng: number;
}

export type OrderStatus = 'placed' | 'confirmed' | 'preparing' | 'out_for_delivery' | 'delivered' | 'cancelled';

export interface OrderStep {
  key?: string;
  label: string;
  sub?: string;
  done: boolean;
  current: boolean;
  at?: number | string | null;
}

export interface Rider {
  name: string;
  phone: string;
  lat?: number | null;
  lng?: number | null;
  heading?: number;
  heading_to?: string;
}

export interface OrderItem {
  item_id?: string;
  id?: string;
  name: string;
  price: number;
  qty: number;
  is_veg: boolean;
}

export interface Order {
  id: string;
  order_no: string;
  status: OrderStatus;
  label?: string;
  restaurant_id?: string;
  restaurant?: Partial<Restaurant> & { id: string; name: string };
  items: OrderItem[];
  items_total: number;
  delivery_fee: number;
  platform_fee?: number;
  taxes: number;
  discount: number;
  tip: number;
  total: number;
  coupon_code?: string | null;
  payment_method: string;
  payment_status: string;
  address_text: string;
  dest_lat: number;
  dest_lng: number;
  instructions?: string;
  placed_at: number;
  delivered_at?: number | null;
  cancelled_at?: number | null;
  distance_m?: number;
  // live state (may be flattened onto the order or nested under `live`)
  elapsed_sec?: number;
  remaining_sec?: number;
  eta_min?: number;
  can_cancel?: boolean;
  cancel_window_sec?: number;
  steps?: OrderStep[];
  rider?: Rider | null;
  route?: [number, number][] | LatLng[] | string | null;
  review?: { rating: number; comment?: string } | null;
  reviewed?: boolean;
}

/* ---------- lenient normalisers (the API is the source of truth; these only coerce types) ---------- */

type Raw = Record<string, unknown>;

export function flag(v: unknown): boolean {
  return v === 1 || v === '1' || v === true || v === 'true';
}

function num(v: unknown, d = 0): number {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : d;
}

function optNum(v: unknown): number | undefined {
  if (v === null || v === undefined || v === '') return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
}

function str(v: unknown, d = ''): string {
  return v === null || v === undefined ? d : String(v);
}

export function normCuisines(v: unknown): string[] {
  if (Array.isArray(v)) return v.map(String).filter(Boolean);
  if (typeof v === 'string') return v.split(',').map((s) => s.trim()).filter(Boolean);
  return [];
}

export function normRestaurant(raw: unknown): Restaurant {
  const r = (raw ?? {}) as Raw;
  return {
    id: str(r.id ?? r.ROWID),
    name: str(r.name),
    slug: r.slug ? str(r.slug) : undefined,
    cuisines: normCuisines(r.cuisines),
    emoji: str(r.emoji, '🍽️'),
    color: str(r.color, '#fc8019') || '#fc8019',
    rating: num(r.rating),
    rating_count: num(r.rating_count),
    delivery_min: num(r.delivery_min),
    cost_for_two: num(r.cost_for_two),
    lat: num(r.lat),
    lng: num(r.lng),
    area: str(r.area),
    address: r.address ? str(r.address) : undefined,
    is_veg: flag(r.is_veg),
    is_open: r.is_open === undefined ? true : flag(r.is_open),
    offer_text: r.offer_text ? str(r.offer_text) : undefined,
    promoted: flag(r.promoted),
    distance_km: optNum(r.distance_km),
    eta_min: optNum(r.eta_min),
    serviceable: r.serviceable === undefined ? undefined : flag(r.serviceable),
    favourite: r.favourite === undefined ? undefined : flag(r.favourite),
    is_demo: flag(r.is_demo) || /^(osm|gen)-/.test(str(r.slug)),
  };
}

export function normItem(raw: unknown): MenuItem {
  const r = (raw ?? {}) as Raw;
  return {
    id: str(r.id ?? r.item_id ?? r.ROWID),
    category_id: r.category_id ? str(r.category_id) : undefined,
    restaurant_id: r.restaurant_id ? str(r.restaurant_id) : undefined,
    name: str(r.name),
    description: r.description ? str(r.description) : undefined,
    emoji: str(r.emoji, '🍽️'),
    price: num(r.price),
    is_veg: flag(r.is_veg),
    bestseller: flag(r.bestseller),
    in_stock: r.in_stock === undefined ? true : flag(r.in_stock),
  };
}

export function normDetail(raw: unknown): RestaurantDetail {
  const r = (raw ?? {}) as Raw;
  const base = normRestaurant(r.restaurant ? { ...(r.restaurant as Raw), favourite: r.favourite ?? (r.restaurant as Raw).favourite } : r);
  const menu = (Array.isArray(r.menu) ? r.menu : []) as Raw[];
  const reviews = (Array.isArray(r.reviews) ? r.reviews : []) as Raw[];
  return {
    ...base,
    menu: menu
      .map((c) => ({ id: str(c.id ?? c.ROWID), name: str(c.name), items: ((c.items ?? []) as unknown[]).map(normItem) }))
      .filter((c) => c.items.length > 0),
    reviews: reviews.map((v) => ({
      id: str(v.id ?? v.ROWID),
      user_name: str(v.user_name, 'Customer'),
      rating: num(v.rating),
      comment: v.comment ? str(v.comment) : undefined,
      created_at: (v.created_at ?? v.CREATEDTIME) as string | number | undefined,
    })),
  };
}

export function normAddress(raw: unknown): Address {
  const r = (raw ?? {}) as Raw;
  return {
    id: str(r.id ?? r.ROWID),
    label: str(r.label, 'Other'),
    line1: str(r.line1),
    landmark: r.landmark ? str(r.landmark) : undefined,
    lat: num(r.lat),
    lng: num(r.lng),
    is_default: flag(r.is_default),
  };
}

export function normOrder(raw: unknown): Order {
  const r = (raw ?? {}) as Raw;
  const live = (r.live && typeof r.live === 'object' ? r.live : {}) as Raw;
  const pick = (k: string) => (live[k] !== undefined ? live[k] : r[k]);
  const rest = r.restaurant && typeof r.restaurant === 'object' ? (r.restaurant as Raw) : null;
  const bill = (r.bill && typeof r.bill === 'object' ? r.bill : r) as Raw;
  const steps = pick('steps');
  const rider = pick('rider') as Raw | null | undefined;
  const items = (Array.isArray(r.items) ? r.items : []) as Raw[];
  return {
    id: str(r.id ?? r.ROWID),
    order_no: str(r.order_no),
    status: str(pick('status'), 'placed') as OrderStatus,
    label: pick('label') || r.status_label ? str(pick('label') || r.status_label) : undefined,
    restaurant_id: str(r.restaurant_id ?? rest?.id),
    restaurant: rest ? { ...normRestaurant(rest) } : undefined,
    items: items.map((i) => ({
      item_id: str(i.item_id ?? i.id),
      name: str(i.name),
      price: num(i.price),
      qty: num(i.qty, 1),
      is_veg: flag(i.is_veg),
    })),
    items_total: num(bill.items_total),
    delivery_fee: num(bill.delivery_fee),
    platform_fee: optNum(bill.platform_fee),
    taxes: num(bill.taxes),
    discount: num(bill.discount),
    tip: num(bill.tip),
    total: num(bill.total ?? r.total),
    coupon_code: (r.coupon_code as string) || null,
    payment_method: str(r.payment_method),
    payment_status: str(r.payment_status),
    address_text: str(r.address_text),
    dest_lat: num(r.dest_lat ?? (r.dest as Raw | undefined)?.lat),
    dest_lng: num(r.dest_lng ?? (r.dest as Raw | undefined)?.lng),
    instructions: r.instructions ? str(r.instructions) : undefined,
    placed_at: num(r.placed_at),
    delivered_at: optNum(r.delivered_at) ?? null,
    cancelled_at: optNum(r.cancelled_at) ?? null,
    distance_m: optNum(r.distance_m),
    elapsed_sec: optNum(pick('elapsed_sec') ?? pick('elapsed')),
    remaining_sec: optNum(pick('remaining_sec') ?? pick('remaining')),
    eta_min: optNum(pick('eta_min')),
    can_cancel: flag(pick('can_cancel')),
    cancel_window_sec: optNum(pick('cancel_window_sec')),
    steps: Array.isArray(steps)
      ? (steps as Raw[]).map((s) => ({
          key: s.key ? str(s.key) : undefined,
          label: str(s.label),
          sub: s.sub !== undefined ? str(s.sub) : s.sub_text !== undefined ? str(s.sub_text) : s.text ? str(s.text) : undefined,
          done: flag(s.done),
          current: flag(s.current),
          at: (s.at as number | string | null | undefined) ?? null,
        }))
      : undefined,
    rider: rider
      ? {
          name: str(rider.name),
          phone: str(rider.phone),
          lat: optNum(rider.lat) ?? null,
          lng: optNum(rider.lng) ?? null,
          heading: optNum(rider.heading),
          heading_to: rider.heading_to ? str(rider.heading_to) : undefined,
        }
      : null,
    route: (pick('route') as Order['route']) ?? null,
    review: (r.review as Order['review']) ?? null,
    reviewed: flag(r.reviewed) || !!r.review,
  };
}

/** Route may arrive as [[lat,lng],…], [{lat,lng},…] or "lat,lng;lat,lng". */
export function routePoints(route: Order['route']): [number, number][] {
  if (!route) return [];
  if (typeof route === 'string') {
    return route
      .split(';')
      .map((p) => p.split(',').map(Number) as [number, number])
      .filter((p) => p.length === 2 && p.every(Number.isFinite));
  }
  return (route as unknown[])
    .map((p) => {
      if (Array.isArray(p)) return [Number(p[0]), Number(p[1])] as [number, number];
      const o = p as LatLng;
      return [Number(o.lat), Number(o.lng)] as [number, number];
    })
    .filter((p) => p.every(Number.isFinite));
}
