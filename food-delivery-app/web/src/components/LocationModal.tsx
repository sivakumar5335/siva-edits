import { useEffect, useState } from 'react';
import { Briefcase, House, LocateFixed, MapPin, Search } from 'lucide-react';
import { api, errorMessage } from '../lib/api';
import { useDebounced } from '../lib/hooks';
import { normAddress, type Address, type GeoResult, type LatLng, type Loc } from '../lib/types';
import { useApp } from '../state/app';
import { PickerMap } from './MapView';
import { Modal, Spinner, cx } from './ui';

/* ---------- geo helpers (shared with AddressEditor) ---------- */

function normGeo(raw: unknown): GeoResult | null {
  const r = (raw ?? {}) as Record<string, unknown>;
  const lat = Number(r.lat);
  const lng = Number(r.lng ?? r.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  const label = String(r.label ?? r.name ?? r.short ?? 'Dropped pin');
  const address = String(r.address ?? r.display_name ?? r.full ?? '');
  return { label, address, lat, lng };
}

export async function geoSearch(q: string, near?: LatLng | null, signal?: AbortSignal): Promise<GeoResult[]> {
  const data = await api.get<unknown>('/geo/search', { q, lat: near?.lat, lng: near?.lng }, signal);
  const list = Array.isArray(data) ? data : ((data as { results?: unknown[] })?.results ?? []);
  return list.map(normGeo).filter((x): x is GeoResult => !!x);
}

export async function reverseGeocode(p: LatLng): Promise<GeoResult> {
  try {
    const data = await api.get<unknown>('/geo/reverse', { lat: p.lat.toFixed(6), lng: p.lng.toFixed(6) });
    const g = normGeo({ lat: p.lat, lng: p.lng, ...(data as object) });
    return g ? { ...g, lat: p.lat, lng: p.lng } : { label: 'Dropped pin', address: '', lat: p.lat, lng: p.lng };
  } catch {
    return { label: 'Dropped pin', address: '', lat: p.lat, lng: p.lng };
  }
}

export function geolocationErrorMessage(err: GeolocationPositionError | null): string {
  if (!err) return "Your browser doesn't support location detection. Search for your area or drop a pin instead.";
  if (err.code === 1) return 'Location access is blocked. Allow it in your browser settings, or search for your area instead.';
  if (err.code === 3) return 'Finding your location took too long. Please try again, or search for your area.';
  return "We couldn't detect your location. Try again, or search for your area or drop a pin.";
}

export function getCurrentPosition(): Promise<LatLng> {
  return new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) {
      reject(new Error(geolocationErrorMessage(null)));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      (err) => reject(new Error(geolocationErrorMessage(err))),
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 },
    );
  });
}

/** Debounced (450 ms, ≥ 3 chars) place search. */
export function usePlaceSearch(query: string, near: LatLng | null) {
  const q = useDebounced(query.trim(), 450);
  const [results, setResults] = useState<GeoResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [searched, setSearched] = useState('');

  useEffect(() => {
    if (q.length < 3) {
      setResults([]);
      setSearched('');
      setError('');
      return;
    }
    const ctrl = new AbortController();
    setLoading(true);
    setError('');
    geoSearch(q, near, ctrl.signal)
      .then((r) => {
        setResults(r);
        setSearched(q);
      })
      .catch((e) => {
        if ((e as Error)?.name === 'AbortError') return;
        setResults([]);
        setSearched(q);
        setError(errorMessage(e));
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setLoading(false);
      });
    return () => {
      ctrl.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  return { results, loading, error, searched, pending: query.trim().length >= 3 && query.trim() !== q };
}

export function PlaceResults({
  query,
  search,
  onPick,
}: {
  query: string;
  search: ReturnType<typeof usePlaceSearch>;
  onPick: (g: GeoResult) => void;
}) {
  const { results, loading, error, searched, pending } = search;
  if (query.trim().length < 3) return null;
  if (loading || pending) {
    return (
      <div className="flex items-center gap-2 px-1 py-3 text-sm text-muted">
        <Spinner className="h-4 w-4" /> Searching…
      </div>
    );
  }
  if (error) return <p className="px-1 py-3 text-sm text-danger">{error}</p>;
  if (searched && results.length === 0) {
    return <p className="px-1 py-3 text-sm text-muted">No matches yet — try a nearby landmark, or drop a pin on the map.</p>;
  }
  return (
    <ul className="mt-1 divide-y divide-line" aria-label="Search results">
      {results.map((g, i) => (
        <li key={`${g.lat},${g.lng},${i}`}>
          <button
            type="button"
            onClick={() => onPick(g)}
            className="flex w-full items-start gap-3 rounded-lg px-1 py-2.5 text-left hover:bg-soft focus-visible:outline-2 focus-visible:outline-brand"
          >
            <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-muted" aria-hidden />
            <span className="min-w-0">
              <span className="block truncate text-sm font-extrabold text-ink">{g.label}</span>
              {g.address && <span className="block truncate text-xs text-muted">{g.address}</span>}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

export function labelIcon(label: string) {
  if (/home/i.test(label)) return House;
  if (/work/i.test(label)) return Briefcase;
  return MapPin;
}

/* ---------- the modal ---------- */

export function LocationModal({ forced }: { forced: boolean }) {
  const { loc, setLoc, locOpen, closeLocation, user } = useApp();
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<Loc | null>(loc);
  const [resolving, setResolving] = useState(false);
  const [gpsBusy, setGpsBusy] = useState(false);
  const [gpsError, setGpsError] = useState('');
  const [addresses, setAddresses] = useState<Address[]>([]);
  const search = usePlaceSearch(query, picked ?? loc);

  useEffect(() => {
    if (!locOpen) return;
    setPicked(loc);
    setQuery('');
    setGpsError('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locOpen]);

  useEffect(() => {
    if (!locOpen || !user) {
      setAddresses([]);
      return;
    }
    let alive = true;
    api
      .get<unknown[]>('/addresses')
      .then((list) => {
        if (alive) setAddresses((Array.isArray(list) ? list : []).map(normAddress));
      })
      .catch(() => {
        /* optional */
      });
    return () => {
      alive = false;
    };
  }, [locOpen, user]);

  const pickPoint = async (p: LatLng) => {
    setPicked({ lat: p.lat, lng: p.lng, label: 'Locating…' });
    setResolving(true);
    const g = await reverseGeocode(p);
    setPicked({ lat: p.lat, lng: p.lng, label: g.label || 'Dropped pin' });
    setResolving(false);
  };

  const useGps = async () => {
    setGpsError('');
    setGpsBusy(true);
    try {
      const p = await getCurrentPosition();
      await pickPoint(p);
    } catch (e) {
      setGpsError((e as Error).message);
    } finally {
      setGpsBusy(false);
    }
  };

  const confirm = () => {
    if (!picked || resolving) return;
    setLoc(picked);
    closeLocation();
  };

  const dismissable = !forced || !!loc;

  return (
    <Modal
      open={locOpen}
      onClose={closeLocation}
      dismissable={dismissable}
      title="Where should we deliver?"
      subtitle="Search, use GPS, or drop a pin on the map."
      footer={
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-bold uppercase tracking-wide text-muted">Deliver to</p>
            <p className={cx('truncate text-sm font-extrabold', picked ? 'text-ink' : 'text-muted')}>
              {picked ? picked.label : 'No location selected'}
            </p>
          </div>
          <button type="button" className="btn-primary" onClick={confirm} disabled={!picked || resolving}>
            Confirm location
          </button>
        </div>
      }
    >
      <div className="space-y-3">
        <label className="relative block">
          <span className="sr-only">Search for area, street name</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
          <input
            className="input pl-9"
            placeholder="Search for area, street name…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            autoComplete="off"
            autoFocus
          />
        </label>
        <PlaceResults
          query={query}
          search={search}
          onPick={(g) => {
            setPicked({ lat: g.lat, lng: g.lng, label: g.label });
            setQuery('');
          }}
        />

        <button
          type="button"
          onClick={useGps}
          disabled={gpsBusy}
          className="flex w-full items-center gap-3 rounded-xl border border-line px-3 py-3 text-left text-brand hover:border-brand hover:bg-brand-soft focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-70"
        >
          {gpsBusy ? <Spinner className="h-5 w-5" /> : <LocateFixed className="h-5 w-5" aria-hidden />}
          <span>
            <span className="block text-sm font-extrabold">Use my current location</span>
            <span className="block text-xs text-muted">Using GPS</span>
          </span>
        </button>
        {gpsError && (
          <p role="alert" className="text-sm text-danger">
            {gpsError}
          </p>
        )}

        {addresses.length > 0 && (
          <div>
            <p className="mb-1.5 text-xs font-extrabold uppercase tracking-wide text-muted">Saved addresses</p>
            <div className="flex flex-col gap-1.5">
              {addresses.map((a) => {
                const Icon = labelIcon(a.label);
                const on = !!picked && Math.abs(picked.lat - a.lat) < 1e-6 && Math.abs(picked.lng - a.lng) < 1e-6;
                return (
                  <button
                    key={a.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setPicked({ lat: a.lat, lng: a.lng, label: `${a.label} · ${a.line1}` })}
                    className={cx(
                      'flex items-start gap-3 rounded-xl border px-3 py-2.5 text-left focus-visible:outline-2 focus-visible:outline-brand',
                      on ? 'border-brand bg-brand-soft' : 'border-line hover:border-ink-soft',
                    )}
                  >
                    <Icon className="mt-0.5 h-4 w-4 shrink-0 text-ink-soft" aria-hidden />
                    <span className="min-w-0">
                      <span className="block text-sm font-extrabold">{a.label}</span>
                      <span className="block truncate text-xs text-muted">
                        {a.line1}
                        {a.landmark ? `, ${a.landmark}` : ''}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div>
          <p className="mb-1.5 text-xs font-extrabold uppercase tracking-wide text-muted">Or tap the map to drop a pin</p>
          <PickerMap value={picked} onPick={pickPoint} className="w-full overflow-hidden rounded-xl border border-line" style={{ height: 240 }} />
        </div>
      </div>
    </Modal>
  );
}
