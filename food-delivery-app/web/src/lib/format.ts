const inr = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2, minimumFractionDigits: 0 });

/** Paise → "₹1,234" (or "₹12.50" when not a whole rupee). */
export function rupees(paise: number | null | undefined): string {
  const p = Math.round(Number(paise) || 0);
  const r = p / 100;
  if (p % 100 === 0) return `₹${inr.format(r)}`;
  return `₹${r.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function costForTwo(paise: number | null | undefined): string {
  return `${rupees(paise)} for two`;
}

export function km(value: number | null | undefined): string {
  const v = Number(value) || 0;
  return `${v < 10 ? v.toFixed(1) : Math.round(v)} km`;
}

function toDate(v: string | number | Date | null | undefined): Date | null {
  if (v === null || v === undefined || v === '') return null;
  if (v instanceof Date) return v;
  const n = typeof v === 'number' ? v : /^\d+$/.test(v) ? Number(v) : NaN;
  const d = Number.isFinite(n) ? new Date(n) : new Date(String(v).replace(' ', 'T'));
  return Number.isNaN(d.getTime()) ? null : d;
}

/** "12 Nov, 7:42 pm" */
export function when(v: string | number | Date | null | undefined): string {
  const d = toDate(v);
  if (!d) return '';
  const date = d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  return `${date}, ${clock(d)}`;
}

/** "7:42 pm" */
export function clock(v: string | number | Date | null | undefined): string {
  const d = toDate(v);
  if (!d) return '';
  return d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true }).toLowerCase();
}

/** seconds → "m:ss" */
export function mmss(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function pluralize(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

export function ratingCount(n: number): string {
  if (n >= 1000) return `${Math.floor(n / 1000)}K+ ratings`;
  if (n >= 100) return `${Math.floor(n / 100) * 100}+ ratings`;
  return `${n} ratings`;
}
