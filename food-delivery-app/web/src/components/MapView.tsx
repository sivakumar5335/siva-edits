import { useEffect, useRef, type CSSProperties } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { LatLng } from '../lib/types';

export const CHENNAI: LatLng = { lat: 13.0827, lng: 80.2707 };

const TILE_URL = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
const TILE_ATTR = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

export type MarkerKind = 'pin' | 'rider' | 'you';

export interface MapMarker {
  id: string;
  lat: number;
  lng: number;
  emoji?: string;
  kind?: MarkerKind;
  title?: string;
  onClick?: () => void;
}

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);
}

export function makeIcon(kind: MarkerKind, emoji = '📍', title = ''): L.DivIcon {
  if (kind === 'you') {
    return L.divIcon({ className: 'tg-pin', html: '<div class="tg-you"></div>', iconSize: [16, 16], iconAnchor: [8, 8] });
  }
  return L.divIcon({
    className: kind === 'rider' ? 'tg-pin tg-pin-rider tg-rider-marker' : 'tg-pin',
    html: `<div class="tg-pin-inner" title="${esc(title)}">${esc(emoji)}</div>`,
    iconSize: [38, 38],
    iconAnchor: [19, 19],
  });
}

function addTiles(map: L.Map) {
  L.tileLayer(TILE_URL, { attribution: TILE_ATTR, maxZoom: 19 }).addTo(map);
}

interface Entry {
  marker: L.Marker;
  sig: string;
}

/**
 * Generic map with emoji pins, an optional route polyline and a "you" dot.
 * Markers are kept by id: on updates we ONLY call setLatLng (never re-set the icon),
 * so the rider's CSS transform transition keeps gliding between polls.
 * The view is (re)fitted only when `fitKey` changes.
 */
export function MapView({
  markers,
  route,
  fitKey,
  className,
  style,
  ariaLabel = 'Map',
  center,
  zoom = 13,
  scrollWheelZoom = false,
}: {
  markers: MapMarker[];
  route?: [number, number][];
  fitKey?: string | number;
  className?: string;
  style?: CSSProperties;
  ariaLabel?: string;
  center?: LatLng;
  zoom?: number;
  scrollWheelZoom?: boolean;
}) {
  const elRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const entries = useRef(new Map<string, Entry>());
  const clicks = useRef(new Map<string, (() => void) | undefined>());
  const lineRef = useRef<L.Polyline | null>(null);
  const latest = useRef({ markers, route });
  latest.current = { markers, route };

  // create / destroy
  useEffect(() => {
    if (!elRef.current) return;
    const c = center ?? CHENNAI;
    const map = L.map(elRef.current, { zoomControl: true, scrollWheelZoom, attributionControl: true }).setView([c.lat, c.lng], zoom);
    addTiles(map);
    mapRef.current = map;
    const store = entries.current;
    return () => {
      store.clear();
      lineRef.current = null;
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // sync markers
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const seen = new Set<string>();
    for (const m of markers) {
      if (!Number.isFinite(m.lat) || !Number.isFinite(m.lng)) continue;
      seen.add(m.id);
      clicks.current.set(m.id, m.onClick);
      const kind = m.kind ?? 'pin';
      const sig = `${kind}|${m.emoji ?? ''}`;
      const existing = entries.current.get(m.id);
      if (existing && existing.sig === sig) {
        const cur = existing.marker.getLatLng();
        if (cur.lat !== m.lat || cur.lng !== m.lng) existing.marker.setLatLng([m.lat, m.lng]);
        continue;
      }
      if (existing) existing.marker.remove();
      const marker = L.marker([m.lat, m.lng], {
        icon: makeIcon(kind, m.emoji, m.title),
        title: m.title,
        alt: m.title,
        keyboard: !!m.onClick,
        zIndexOffset: kind === 'rider' ? 1000 : kind === 'you' ? 500 : 0,
      }).addTo(map);
      const id = m.id;
      marker.on('click', () => {
        clicks.current.get(id)?.();
      });
      entries.current.set(m.id, { marker, sig });
    }
    for (const [id, e] of entries.current) {
      if (!seen.has(id)) {
        e.marker.remove();
        entries.current.delete(id);
        clicks.current.delete(id);
      }
    }
  }, [markers]);

  // sync route
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const pts = route ?? [];
    if (pts.length < 2) {
      lineRef.current?.remove();
      lineRef.current = null;
      return;
    }
    if (lineRef.current) {
      lineRef.current.setLatLngs(pts);
    } else {
      lineRef.current = L.polyline(pts, { color: '#fc8019', weight: 5, opacity: 0.85, lineCap: 'round' }).addTo(map);
    }
  }, [route]);

  // fit only when fitKey changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const { markers: ms, route: rt } = latest.current;
    const pts: [number, number][] = ms.filter((m) => Number.isFinite(m.lat) && Number.isFinite(m.lng)).map((m) => [m.lat, m.lng]);
    if (rt) pts.push(...rt);
    if (pts.length === 0) return;
    if (pts.length === 1) {
      map.setView(pts[0], Math.max(map.getZoom(), 14));
      return;
    }
    map.fitBounds(L.latLngBounds(pts), { padding: [36, 36], maxZoom: 16 });
  }, [fitKey]);

  return <div ref={elRef} className={className} style={style} role="region" aria-label={ariaLabel} />;
}

/** A map with a single draggable pin. Tap or drag to choose a point. */
export function PickerMap({
  value,
  onPick,
  className,
  style,
}: {
  value: LatLng | null;
  onPick: (p: LatLng) => void;
  className?: string;
  style?: CSSProperties;
}) {
  const elRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const pinRef = useRef<L.Marker | null>(null);
  const onPickRef = useRef(onPick);
  onPickRef.current = onPick;

  useEffect(() => {
    if (!elRef.current) return;
    const start = value ?? CHENNAI;
    const map = L.map(elRef.current, { scrollWheelZoom: false }).setView([start.lat, start.lng], value ? 15 : 12);
    addTiles(map);
    const pin = L.marker([start.lat, start.lng], { draggable: true, icon: makeIcon('pin', '📍', 'Delivery location'), title: 'Delivery location', keyboard: true }).addTo(map);
    pin.on('dragend', () => {
      const p = pin.getLatLng();
      onPickRef.current({ lat: p.lat, lng: p.lng });
    });
    map.on('click', (e: L.LeafletMouseEvent) => {
      pin.setLatLng(e.latlng);
      onPickRef.current({ lat: e.latlng.lat, lng: e.latlng.lng });
    });
    mapRef.current = map;
    pinRef.current = pin;
    // Containers inside modals may size after mount.
    const t = setTimeout(() => {
      map.invalidateSize();
    }, 150);
    return () => {
      clearTimeout(t);
      map.remove();
      mapRef.current = null;
      pinRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const pin = pinRef.current;
    if (!map || !pin || !value) return;
    const cur = pin.getLatLng();
    if (Math.abs(cur.lat - value.lat) < 1e-7 && Math.abs(cur.lng - value.lng) < 1e-7) return;
    pin.setLatLng([value.lat, value.lng]);
    map.setView([value.lat, value.lng], Math.max(map.getZoom(), 15));
  }, [value]);

  return <div ref={elRef} className={className} style={style} role="region" aria-label="Map: tap or drag the pin to set the location" />;
}
