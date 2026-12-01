import { useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import { api, errorMessage } from '../lib/api';
import { normAddress, type Address, type LatLng } from '../lib/types';
import { useApp } from '../state/app';
import { PlaceResults, reverseGeocode, usePlaceSearch } from './LocationModal';
import { PickerMap } from './MapView';
import { Modal, Spinner, cx } from './ui';

export const ADDRESS_LABELS = ['Home', 'Work', 'Other'] as const;

export function LabelChips({ value, onChange, prefix = '' }: { value: string; onChange: (v: string) => void; prefix?: string }) {
  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label="Address label">
      {ADDRESS_LABELS.map((l) => (
        <button key={l} type="button" aria-pressed={value === l} className={cx('chip', value === l && 'chip-on')} onClick={() => onChange(l)}>
          {prefix}
          {l}
        </button>
      ))}
    </div>
  );
}

export function AddressEditor({
  open,
  initial,
  onClose,
  onSaved,
}: {
  open: boolean;
  initial?: Address | null;
  onClose: () => void;
  onSaved: (a: Address) => void;
}) {
  const { loc } = useApp();
  const [point, setPoint] = useState<LatLng | null>(null);
  const [area, setArea] = useState('');
  const [line1, setLine1] = useState('');
  const [landmark, setLandmark] = useState('');
  const [label, setLabel] = useState<string>('Home');
  const [isDefault, setIsDefault] = useState(false);
  const [query, setQuery] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const search = usePlaceSearch(query, point ?? loc);

  useEffect(() => {
    if (!open) return;
    setError('');
    setQuery('');
    if (initial) {
      setPoint({ lat: initial.lat, lng: initial.lng });
      setArea('');
      setLine1(initial.line1);
      setLandmark(initial.landmark ?? '');
      setLabel(ADDRESS_LABELS.includes(initial.label as (typeof ADDRESS_LABELS)[number]) ? initial.label : 'Other');
      setIsDefault(initial.is_default);
    } else {
      setPoint(loc ? { lat: loc.lat, lng: loc.lng } : null);
      setArea(loc?.label ?? '');
      setLine1('');
      setLandmark('');
      setLabel('Home');
      setIsDefault(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initial]);

  const pick = async (p: LatLng) => {
    setPoint(p);
    setArea('Locating…');
    const g = await reverseGeocode(p);
    setArea(g.label);
  };

  const save = async () => {
    setError('');
    if (!point) {
      setError('Choose the location on the map first.');
      return;
    }
    const flat = line1.trim();
    if (flat.length < 4) {
      setError('Enter your flat / house no. and street (at least 4 characters).');
      return;
    }
    const body = {
      label,
      line1: area && !initial && !flat.toLowerCase().includes(area.toLowerCase()) && area !== 'Dropped pin' && area !== 'Locating…' ? `${flat}, ${area}` : flat,
      landmark: landmark.trim(),
      lat: point.lat,
      lng: point.lng,
      is_default: isDefault,
    };
    setSaving(true);
    try {
      const res = initial ? await api.patch<unknown>(`/addresses/${initial.id}`, body) : await api.post<unknown>('/addresses', body);
      onSaved(normAddress(res && typeof res === 'object' && 'address' in res ? (res as { address: unknown }).address : res));
      onClose();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={initial ? 'Edit address' : 'Add new address'}
      subtitle="Search or drop a pin, then add your flat and landmark."
      footer={
        <div className="flex gap-3">
          <button type="button" className="btn-outline flex-1" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="button" className="btn-primary flex-1" onClick={save} disabled={saving}>
            {saving && <Spinner className="h-4 w-4" />}
            Save address
          </button>
        </div>
      }
    >
      <div className="space-y-3">
        <label className="relative block">
          <span className="sr-only">Search for area, street name</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
          <input className="input pl-9" placeholder="Search for area, street name…" value={query} onChange={(e) => setQuery(e.target.value)} autoComplete="off" />
        </label>
        <PlaceResults
          query={query}
          search={search}
          onPick={(g) => {
            setPoint({ lat: g.lat, lng: g.lng });
            setArea(g.label);
            setQuery('');
          }}
        />
        <PickerMap value={point} onPick={pick} className="w-full overflow-hidden rounded-xl border border-line" style={{ height: 200 }} />
        {area && <p className="text-xs text-muted">Pin: <span className="font-bold text-ink-soft">{area}</span></p>}
        <label className="block">
          <span className="mb-1 block text-xs font-extrabold text-ink-soft">Flat / house no. *</span>
          <input className="input" value={line1} onChange={(e) => setLine1(e.target.value)} maxLength={200} placeholder="e.g. 12B, Lotus Apartments, 3rd Street" />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-extrabold text-ink-soft">Landmark</span>
          <input className="input" value={landmark} onChange={(e) => setLandmark(e.target.value)} maxLength={120} placeholder="e.g. Near the park" />
        </label>
        <div>
          <span className="mb-1.5 block text-xs font-extrabold text-ink-soft">Save as</span>
          <LabelChips value={label} onChange={setLabel} />
        </div>
        <label className="flex items-center gap-2 text-sm font-bold text-ink-soft">
          <input type="checkbox" className="h-4 w-4 accent-brand" checked={isDefault} onChange={(e) => setIsDefault(e.target.checked)} />
          Make this my default address
        </label>
        {error && (
          <p role="alert" className="text-sm font-semibold text-danger">
            {error}
          </p>
        )}
      </div>
    </Modal>
  );
}
