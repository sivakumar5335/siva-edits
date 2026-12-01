import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Banknote, CreditCard, MapPin, Plus, Smartphone, Tag, Wallet } from 'lucide-react';
import { api, errorMessage, newIdempotencyKey } from '../lib/api';
import { useTitle } from '../lib/hooks';
import { km, rupees } from '../lib/format';
import { normAddress, normOrder, normRestaurant, type Address, type Quote, type QuoteProblem } from '../lib/types';
import { useApp } from '../state/app';
import { AddressEditor, LabelChips } from '../components/AddressEditor';
import { labelIcon } from '../components/LocationModal';
import { MapView } from '../components/MapView';
import { Empty, QtyStepper, Spinner, VegDot, cx } from '../components/ui';
import { restaurantPath, orderPath } from '../lib/links';

const PAYMENTS = [
  { id: 'upi', label: 'UPI', sub: 'Google Pay, PhonePe, Paytm & more', Icon: Smartphone },
  { id: 'card', label: 'Credit / Debit card', sub: 'Visa, Mastercard, RuPay', Icon: CreditCard },
  { id: 'wallet', label: 'Wallet', sub: 'Amazon Pay, Mobikwik & more', Icon: Wallet },
  { id: 'cod', label: 'Cash on delivery', sub: 'Pay with cash or UPI at your door', Icon: Banknote },
] as const;
type PaymentId = (typeof PAYMENTS)[number]['id'];

const TIPS = [
  { v: 0, label: 'No tip' },
  { v: 2000, label: '₹20' },
  { v: 3000, label: '₹30' },
  { v: 5000, label: '₹50' },
];

function problemText(p?: string | null): string {
  if (!p) return '';
  if (/stock/i.test(p)) return 'Out of stock — please remove it';
  if (/not_?found|unavailable/i.test(p)) return 'No longer available — please remove it';
  return p;
}

function normQuote(raw: unknown): Quote {
  const q = (raw ?? {}) as Quote & Record<string, unknown>;
  const problems = (Array.isArray(q.problems) ? q.problems : []) as QuoteProblem[];
  return {
    ...q,
    restaurant: normRestaurant(q.restaurant),
    lines: (q.lines ?? []).map((l) => ({ ...l, item_id: String(l.item_id ?? (l as unknown as { id?: string }).id) })),
    bill: q.bill ?? { items_total: 0, delivery_fee: 0, platform_fee: 0, taxes: 0, discount: 0, tip: 0, total: 0 },
    coupons: Array.isArray(q.coupons) ? q.coupons : [],
    serviceable: q.serviceable !== false,
    open: q.open !== false,
    problems,
  };
}

function Radio({ checked }: { checked: boolean }) {
  return (
    <span
      aria-hidden
      className={cx('mt-0.5 flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border-2', checked ? 'border-brand' : 'border-line')}
    >
      {checked && <span className="h-2 w-2 rounded-full bg-brand" />}
    </span>
  );
}

function BillRow({ label, value, strong, green }: { label: ReactNode; value: ReactNode; strong?: boolean; green?: boolean }) {
  return (
    <div className={cx('flex items-start justify-between gap-3 py-1 text-sm', strong ? 'font-black text-ink' : 'text-ink-soft', green && 'text-success')}>
      <span>{label}</span>
      <span className="shrink-0 font-bold">{value}</span>
    </div>
  );
}

export default function CheckoutPage() {
  useTitle('Checkout');
  const navigate = useNavigate();
  const { user, authReady, loc, openLocation, cart, setQty, clearCart } = useApp();

  const [addresses, setAddresses] = useState<Address[]>([]);
  const [selected, setSelected] = useState<string>('pin');
  const [flat, setFlat] = useState('');
  const [landmark, setLandmark] = useState('');
  const [saveAs, setSaveAs] = useState('');
  const [editorOpen, setEditorOpen] = useState(false);

  const [payment, setPayment] = useState<PaymentId>('upi');
  const [instructions, setInstructions] = useState('');
  const [couponInput, setCouponInput] = useState('');
  const [coupon, setCoupon] = useState('');
  const [tip, setTip] = useState(0);

  const [quote, setQuote] = useState<Quote | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [quoteError, setQuoteError] = useState('');

  const [placing, setPlacing] = useState(false);
  const [placeError, setPlaceError] = useState('');

  // Load saved addresses for signed-in users.
  useEffect(() => {
    if (!user) {
      setAddresses([]);
      setSelected('pin');
      return;
    }
    let alive = true;
    api
      .get<unknown[]>('/addresses')
      .then((list) => {
        if (!alive) return;
        const as = (Array.isArray(list) ? list : []).map(normAddress);
        setAddresses(as);
        if (!loc) {
          const def = as.find((a) => a.is_default) ?? as[0];
          if (def) setSelected(def.id);
        }
      })
      .catch(() => {
        /* optional */
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  const selAddress = addresses.find((a) => a.id === selected) ?? null;
  const dest = selAddress ? { lat: selAddress.lat, lng: selAddress.lng } : loc ? { lat: loc.lat, lng: loc.lng } : null;

  const linesKey = cart.lines.map((l) => `${l.id}:${l.qty}`).join(',');

  // Always re-quote on the server whenever cart, destination, coupon or tip changes.
  useEffect(() => {
    if (!cart.restaurantId || cart.lines.length === 0) {
      setQuote(null);
      return;
    }
    let alive = true;
    setQuoting(true);
    const t = setTimeout(() => {
      api
        .post<unknown>('/cart/quote', {
          restaurant_id: cart.restaurantId,
          items: cart.lines.map((l) => ({ item_id: l.id, qty: l.qty })),
          lat: dest?.lat,
          lng: dest?.lng,
          coupon: coupon || undefined,
          tip,
        })
        .then((q) => {
          if (!alive) return;
          setQuote(normQuote(q));
          setQuoteError('');
        })
        .catch((e) => {
          if (!alive) return;
          setQuoteError(errorMessage(e));
        })
        .finally(() => {
          if (alive) setQuoting(false);
        });
    }, 250);
    return () => {
      alive = false;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cart.restaurantId, linesKey, dest?.lat, dest?.lng, coupon, tip]);

  const bill = quote?.bill;

  const lineProblem = (itemId: string): string => {
    const ql = quote?.lines.find((l) => String(l.item_id) === itemId);
    if (ql?.problem) return problemText(ql.problem);
    const p = quote?.problems.find((x) => String(x.item_id) === itemId);
    return p ? problemText(p.message ?? p.code ?? p.type ?? p.reason ?? 'unavailable') : '';
  };

  const couponState = useMemo(() => {
    if (!coupon || !quote) return null;
    const c = quote.coupon;
    const discount = bill?.discount ?? 0;
    const serverMsg = c?.message ?? c?.error ?? bill?.coupon_message ?? null;
    const applied = c?.ok ?? c?.applied ?? bill?.coupon_ok ?? discount > 0;
    if (applied && discount > 0) {
      return { ok: true, msg: serverMsg ?? `${coupon} applied — you save ${rupees(discount)}` };
    }
    const info = quote.coupons.find((x) => x.code.toUpperCase() === coupon);
    return { ok: false, msg: serverMsg ?? info?.hint ?? `${coupon} is not a valid coupon code` };
  }, [coupon, quote, bill]);

  const applyCoupon = (code: string) => {
    const c = code.trim().toUpperCase();
    if (!c) return;
    setCoupon(c);
    setCouponInput(c);
  };
  const removeCoupon = () => {
    setCoupon('');
    setCouponInput('');
  };

  // Idempotency key: stable for a given order payload, so retries / double clicks never create two orders.
  const payloadSig = `${cart.restaurantId}|${linesKey}|${selected}|${dest?.lat},${dest?.lng}|${flat}|${landmark}|${payment}|${coupon}|${tip}|${instructions}`;
  const idem = useRef<{ sig: string; key: string }>({ sig: '', key: '' });
  if (idem.current.sig !== payloadSig) idem.current = { sig: payloadSig, key: newIdempotencyKey() };

  const isPin = !selAddress;
  const blockers: string[] = [];
  if (authReady && !user) blockers.push('Log in to place your order.');
  if (!dest) blockers.push('Choose a delivery location.');
  if (user && isPin && dest && flat.trim().length < 4) blockers.push('Enter your flat / house no. (at least 4 characters).');
  if (quote && !quote.open) blockers.push(`${quote.restaurant.name || 'This restaurant'} is closed right now.`);
  if (quote && dest && !quote.serviceable) blockers.push('This restaurant does not deliver to the selected address.');
  if (quote && (quote.problems.length > 0 || quote.lines.some((l) => l.problem))) blockers.push('Some items are unavailable — remove them to continue.');
  if (quoteError) blockers.push(quoteError);

  const canPlace = !!quote && !quoting && blockers.length === 0 && !placing;

  const placeOrder = async () => {
    if (!canPlace || !dest) return;
    setPlacing(true);
    setPlaceError('');
    const address = selAddress
      ? { id: selAddress.id, label: selAddress.label, line1: selAddress.line1, landmark: selAddress.landmark ?? '', lat: selAddress.lat, lng: selAddress.lng }
      : {
          label: saveAs || 'Other',
          line1: flat.trim(),
          area: loc?.label && !/dropped pin/i.test(loc.label) ? loc.label.slice(0, 120) : '',
          landmark: landmark.trim(),
          lat: dest.lat,
          lng: dest.lng,
        };
    try {
      if (isPin && saveAs) {
        // Best effort: remember this pin as a saved address.
        api
          .post('/addresses', {
            label: saveAs,
            line1: 'area' in address && address.area ? `${address.line1}, ${address.area}`.slice(0, 200) : address.line1,
            landmark: address.landmark,
            lat: dest.lat,
            lng: dest.lng,
          })
          .catch(() => {
            /* ignore */
          });
      }
      const res = await api.post<unknown>(
        '/orders',
        {
          restaurant_id: cart.restaurantId,
          items: cart.lines.map((l) => ({ item_id: l.id, qty: l.qty })),
          address,
          address_id: selAddress?.id,
          payment_method: payment,
          coupon: coupon || undefined,
          tip,
          instructions: instructions.trim(),
        },
        { 'X-Idempotency-Key': idem.current.key },
      );
      const order = normOrder(res && typeof res === 'object' && 'order' in res ? (res as { order: unknown }).order : res);
      clearCart();
      navigate(orderPath(order.id), { replace: true });
    } catch (e) {
      setPlaceError(errorMessage(e));
      setPlacing(false);
    }
  };

  if (cart.lines.length === 0) {
    return (
      <Empty
        emoji="🛒"
        title="Your cart is empty"
        text="You can go to the home page to view more restaurants."
        cta={
          <Link to="/" className="btn-primary">
            See restaurants near you
          </Link>
        }
      />
    );
  }

  const next = encodeURIComponent('/checkout');

  return (
    <div className="container-x pt-6">
      <h1 className="mb-5 text-2xl font-black">Checkout</h1>
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        {/* ---------- main column ---------- */}
        <div className="space-y-5">
          <section className="card p-5" aria-labelledby="addr-h">
            <h2 id="addr-h" className="text-lg font-black">
              Delivery address
            </h2>
            {!user ? (
              <div className="mt-3">
                <p className="text-sm text-muted">To place your order now, log in to your existing account or sign up.</p>
                <div className="mt-4 flex flex-wrap gap-3">
                  <Link to={`/login?next=${next}`} className="btn-outline min-w-32 !border-success !text-success">
                    Log in
                  </Link>
                  <Link to={`/signup?next=${next}`} className="btn-green min-w-32">
                    Sign up
                  </Link>
                </div>
                {!authReady && <p className="mt-3 flex items-center gap-2 text-xs text-muted"><Spinner className="h-3.5 w-3.5" /> Checking your session…</p>}
              </div>
            ) : (
              <div className="mt-3 space-y-3" role="radiogroup" aria-label="Delivery address">
                {addresses.map((a) => {
                  const Icon = labelIcon(a.label);
                  const on = selected === a.id;
                  return (
                    <button
                      key={a.id}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      onClick={() => setSelected(a.id)}
                      className={cx(
                        'flex w-full items-start gap-3 rounded-xl border p-3.5 text-left transition focus-visible:outline-2 focus-visible:outline-brand',
                        on ? 'border-brand bg-brand-soft/60' : 'border-line hover:border-ink-soft',
                      )}
                    >
                      <Radio checked={on} />
                      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-ink-soft" aria-hidden />
                      <span className="min-w-0">
                        <span className="block text-sm font-extrabold">
                          {a.label}
                          {a.is_default && <span className="ml-2 rounded bg-soft px-1.5 py-0.5 text-[10px] font-extrabold uppercase text-muted">Default</span>}
                        </span>
                        <span className="block text-sm text-muted">
                          {a.line1}
                          {a.landmark ? `, ${a.landmark}` : ''}
                        </span>
                      </span>
                    </button>
                  );
                })}

                <div className={cx('rounded-xl border p-3.5 transition', isPin ? 'border-brand bg-brand-soft/60' : 'border-line')}>
                  <div className="flex items-start gap-2">
                    <button
                      type="button"
                      role="radio"
                      aria-checked={isPin}
                      onClick={() => {
                        if (!loc) openLocation();
                        setSelected('pin');
                      }}
                      className="flex min-w-0 flex-1 items-start gap-3 text-left focus-visible:outline-2 focus-visible:outline-brand"
                    >
                      <Radio checked={isPin} />
                      <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-brand" aria-hidden />
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-extrabold">Selected location</span>
                        <span className="block truncate text-sm text-muted">{loc ? loc.label : 'No location selected'}</span>
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={openLocation}
                      className="shrink-0 text-xs font-extrabold text-brand hover:underline focus-visible:outline-2 focus-visible:outline-brand"
                      aria-label="Change selected location"
                    >
                      Change
                    </button>
                  </div>
                  {isPin && loc && (
                    <div className="mt-3 space-y-3 pl-[30px]">
                      <MapView
                        markers={[{ id: 'you', lat: loc.lat, lng: loc.lng, emoji: '📍', title: loc.label }]}
                        fitKey={`${loc.lat},${loc.lng}`}
                        center={loc}
                        zoom={16}
                        ariaLabel="Map of the selected delivery location"
                        className="h-36 w-full overflow-hidden rounded-lg border border-line"
                      />
                      <div className="grid gap-3 sm:grid-cols-2">
                        <label className="block">
                          <span className="mb-1 block text-xs font-extrabold text-ink-soft">Flat / house no. *</span>
                          <input className="input" value={flat} onChange={(e) => setFlat(e.target.value)} maxLength={150} placeholder="e.g. 12B, Lotus Apartments" required />
                        </label>
                        <label className="block">
                          <span className="mb-1 block text-xs font-extrabold text-ink-soft">Landmark</span>
                          <input className="input" value={landmark} onChange={(e) => setLandmark(e.target.value)} maxLength={120} placeholder="e.g. Opposite the temple" />
                        </label>
                      </div>
                      <LabelChips value={saveAs} onChange={(v) => setSaveAs(saveAs === v ? '' : v)} prefix="Save as " />
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setEditorOpen(true)}
                  className="flex items-center gap-1.5 text-sm font-extrabold text-brand hover:underline focus-visible:outline-2 focus-visible:outline-brand"
                >
                  <Plus className="h-4 w-4" aria-hidden /> Add new address
                </button>
              </div>
            )}
          </section>

          <section className="card p-5" aria-labelledby="pay-h">
            <h2 id="pay-h" className="text-lg font-black">
              Payment
            </h2>
            <div className="mt-3 grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Payment method">
              {PAYMENTS.map(({ id, label, sub, Icon }) => {
                const on = payment === id;
                return (
                  <button
                    key={id}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => setPayment(id)}
                    className={cx(
                      'flex items-start gap-3 rounded-xl border p-3.5 text-left transition focus-visible:outline-2 focus-visible:outline-brand',
                      on ? 'border-brand bg-brand-soft/60' : 'border-line hover:border-ink-soft',
                    )}
                  >
                    <Radio checked={on} />
                    <Icon className="mt-0.5 h-4 w-4 shrink-0 text-ink-soft" aria-hidden />
                    <span>
                      <span className="block text-sm font-extrabold">{label}</span>
                      <span className="block text-xs text-muted">{sub}</span>
                    </span>
                  </button>
                );
              })}
            </div>
            <p className="mt-3 text-xs text-muted">Demo app: online payment methods are simulated and nothing is charged.</p>
          </section>

          <section className="card p-5" aria-labelledby="ins-h">
            <h2 id="ins-h" className="text-lg font-black">
              Delivery instructions
            </h2>
            <label className="mt-3 block">
              <span className="sr-only">Delivery instructions</span>
              <textarea
                className="input min-h-[84px] resize-y"
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
                maxLength={250}
                placeholder="e.g. Ring the bell, leave at the door, call on arrival…"
              />
            </label>
          </section>
        </div>

        {/* ---------- aside ---------- */}
        <aside className="space-y-4 lg:sticky lg:top-20" aria-label="Order summary">
          <section className="card p-5">
            <p className="text-xs font-extrabold uppercase tracking-wide text-muted">Ordering from</p>
            <Link to={restaurantPath(cart.restaurantId ?? "")} className="mt-0.5 block text-base font-black hover:text-brand">
              {quote?.restaurant.name || cart.restaurantName}
            </Link>
            {quote?.restaurant.area && <p className="text-xs text-muted">{quote.restaurant.area}</p>}
            <ul className="mt-3 divide-y divide-line">
              {cart.lines.map((l) => {
                const ql = quote?.lines.find((x) => String(x.item_id) === l.id);
                const price = ql?.price ?? l.price;
                const prob = lineProblem(l.id);
                return (
                  <li key={l.id} className="py-3">
                    <div className="flex items-center gap-2">
                      <VegDot veg={l.is_veg} />
                      <span className="min-w-0 flex-1 truncate text-sm font-bold">{l.name}</span>
                      <QtyStepper size="sm" qty={l.qty} name={l.name} onAdd={() => setQty(l.id, 1)} onChange={(q) => setQty(l.id, q)} />
                      <span className="w-16 text-right text-sm font-bold">{rupees(price * l.qty)}</span>
                    </div>
                    {prob && (
                      <p className="mt-1 pl-5 text-xs font-bold text-danger" role="alert">
                        {prob}
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>

          <section className="card p-5" aria-labelledby="coupon-h">
            <h2 id="coupon-h" className="flex items-center gap-2 text-base font-black">
              <Tag className="h-4 w-4 text-brand" aria-hidden /> Offers &amp; coupons
            </h2>
            <form
              className="mt-3 flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                applyCoupon(couponInput);
              }}
            >
              <label className="flex-1">
                <span className="sr-only">Coupon code</span>
                <input className="input uppercase" value={couponInput} onChange={(e) => setCouponInput(e.target.value)} placeholder="Enter coupon code" maxLength={30} />
              </label>
              <button type="submit" className="btn-outline" disabled={!couponInput.trim()}>
                Apply
              </button>
            </form>
            {couponState && (
              <p role="status" className={cx('mt-2 flex items-start justify-between gap-2 text-xs font-bold', couponState.ok ? 'text-success' : 'text-danger')}>
                <span>{couponState.msg}</span>
                <button type="button" className="shrink-0 text-muted underline hover:text-ink" onClick={removeCoupon}>
                  Remove
                </button>
              </p>
            )}
            {quote && quote.coupons.length > 0 && (
              <ul className="mt-3 space-y-2">
                {quote.coupons.map((c) => {
                  const applied = coupon === c.code.toUpperCase() && !!couponState?.ok;
                  return (
                    <li key={c.code} className={cx('rounded-xl border border-dashed p-3', c.applicable ? 'border-brand/50' : 'border-line')}>
                      <div className="flex items-center justify-between gap-2">
                        <span className="rounded bg-brand-soft px-2 py-0.5 text-xs font-black tracking-wide text-brand-dark">{c.code}</span>
                        {applied ? (
                          <button type="button" className="text-xs font-black text-success" onClick={removeCoupon} aria-label={`Remove coupon ${c.code}`}>
                            APPLIED
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="text-xs font-black text-brand disabled:text-muted"
                            disabled={!c.applicable}
                            onClick={() => applyCoupon(c.code)}
                            aria-label={`Apply coupon ${c.code}`}
                          >
                            APPLY
                          </button>
                        )}
                      </div>
                      <p className="mt-1 text-xs text-ink-soft">{c.description}</p>
                      {!c.applicable && c.hint && <p className="mt-0.5 text-xs font-bold text-muted">{c.hint}</p>}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className="card p-5" aria-labelledby="tip-h">
            <h2 id="tip-h" className="text-base font-black">
              Tip your delivery partner
            </h2>
            <p className="mt-0.5 text-xs text-muted">100% of the tip goes to them.</p>
            <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Tip amount">
              {TIPS.map((t) => (
                <button key={t.v} type="button" aria-pressed={tip === t.v} className={cx('chip', tip === t.v && 'chip-on')} onClick={() => setTip(t.v)}>
                  {t.label}
                </button>
              ))}
            </div>
          </section>

          <section className="card p-5" aria-labelledby="bill-h" aria-busy={quoting}>
            <h2 id="bill-h" className="flex items-center gap-2 text-base font-black">
              Bill details {quoting && <Spinner className="h-4 w-4 text-muted" label="Updating bill" />}
            </h2>
            {!bill ? (
              <div className="mt-3 space-y-2">
                {Array.from({ length: 5 }, (_, i) => (
                  <div key={i} className="skeleton h-4 w-full" />
                ))}
              </div>
            ) : (
              <div className={cx('mt-2 transition-opacity', quoting && 'opacity-60')}>
                <BillRow label="Item total" value={rupees(bill.items_total)} />
                <BillRow
                  label={`Delivery fee${(bill.distance_km ?? bill.delivery_km) ? ` (${km(bill.distance_km ?? bill.delivery_km)})` : ''}`}
                  value={bill.delivery_fee === 0 ? <span className="text-success">FREE</span> : rupees(bill.delivery_fee)}
                />
                <BillRow label="Platform fee" value={rupees(bill.platform_fee)} />
                <BillRow label="GST & restaurant charges" value={rupees(bill.taxes)} />
                {bill.discount > 0 && <BillRow label={`Coupon${bill.coupon_code || coupon ? ` (${bill.coupon_code || coupon})` : ''}`} value={`−${rupees(bill.discount)}`} green />}
                {bill.tip > 0 && <BillRow label="Tip" value={rupees(bill.tip)} />}
                <div className="my-2 border-t border-ink/80" />
                <BillRow label="TO PAY" value={rupees(bill.total)} strong />
              </div>
            )}
          </section>

          {blockers.length > 0 && (
            <ul role="alert" className="space-y-1 rounded-xl bg-danger/5 p-4 text-sm font-bold text-danger">
              {blockers.map((b) => (
                <li key={b}>• {b}</li>
              ))}
            </ul>
          )}
          {placeError && (
            <p role="alert" className="rounded-xl bg-danger/5 p-4 text-sm font-bold text-danger">
              {placeError}
            </p>
          )}

          <button type="button" className="btn-green w-full py-3.5 text-base" disabled={!canPlace} onClick={placeOrder}>
            {placing && <Spinner className="h-5 w-5" />}
            PLACE ORDER{bill ? ` • ${rupees(bill.total)}` : ''}
          </button>
        </aside>
      </div>

      <AddressEditor
        open={editorOpen}
        onClose={() => setEditorOpen(false)}
        onSaved={(a) => {
          setAddresses((list) => [...list.map((x) => (a.is_default ? { ...x, is_default: false } : x)), a]);
          setSelected(a.id);
        }}
      />
    </div>
  );
}
