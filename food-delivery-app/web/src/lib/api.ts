import { authToken, clearToken } from './catalyst';

export const API_BASE: string = (import.meta.env.VITE_API_BASE as string | undefined)?.replace(/\/+$/, '') || '/server/api';

export const NETWORK_ERROR_MESSAGE = 'Network error — please check your connection and try again.';

export class ApiError extends Error {
  status: number;
  code: string;
  details?: unknown;
  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

function isSameOrigin(base: string): boolean {
  if (!/^https?:\/\//i.test(base)) return true;
  try {
    return new URL(base).origin === window.location.origin;
  } catch {
    return false;
  }
}

const CREDENTIALS: RequestCredentials = isSameOrigin(API_BASE) ? 'include' : 'omit';

type Query = Record<string, string | number | boolean | null | undefined>;

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  query?: Query;
  body?: unknown;
  headers?: Record<string, string>;
  signal?: AbortSignal;
}

export interface Envelope<T> {
  data: T;
  meta?: Record<string, unknown>;
}

function buildUrl(path: string, query?: Query): string {
  let url = `${API_BASE}${path.startsWith('/') ? path : `/${path}`}`;
  if (query) {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(query)) {
      if (v === undefined || v === null || v === '' || v === false) continue;
      qs.set(k, String(v));
    }
    const s = qs.toString();
    if (s) url += `?${s}`;
  }
  return url;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function once<T>(path: string, opts: RequestOptions): Promise<Envelope<T>> {
  const method = opts.method ?? 'GET';
  const headers: Record<string, string> = { Accept: 'application/json', ...(opts.headers ?? {}) };
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
  const token = await authToken();
  if (token) headers.Authorization = token;

  let res: Response;
  try {
    res = await fetch(buildUrl(path, opts.query), {
      method,
      headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      credentials: CREDENTIALS,
      signal: opts.signal,
    });
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') throw err;
    throw new ApiError(0, 'NETWORK', NETWORK_ERROR_MESSAGE);
  }

  let json: unknown = null;
  const text = await res.text().catch(() => '');
  if (text) {
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
  }
  const obj = (json && typeof json === 'object' ? json : {}) as {
    success?: boolean;
    data?: T;
    meta?: Record<string, unknown>;
    error?: { code?: string; message?: string; details?: unknown };
  };

  if (!res.ok || obj.success === false) {
    if (res.status === 401) clearToken();
    const e = obj.error ?? {};
    throw new ApiError(
      res.status,
      e.code ?? (res.status >= 500 ? 'INTERNAL' : 'ERROR'),
      e.message ?? (res.status >= 500 ? 'Something went wrong on our side. Please try again.' : `Request failed (${res.status})`),
      e.details,
    );
  }
  return { data: (obj.data ?? (json as T)) as T, meta: obj.meta };
}

/** Full request returning `{data, meta}`. GETs retry twice with backoff on network errors / 5xx. */
export async function requestFull<T>(path: string, opts: RequestOptions = {}): Promise<Envelope<T>> {
  const method = opts.method ?? 'GET';
  const retries = method === 'GET' ? 2 : 0;
  let attempt = 0;
  for (;;) {
    try {
      return await once<T>(path, opts);
    } catch (err) {
      const retryable = err instanceof ApiError && (err.status === 0 || err.status >= 500);
      if (!retryable || attempt >= retries || opts.signal?.aborted) throw err;
      await sleep(400 * 2 ** attempt);
      attempt += 1;
    }
  }
}

export async function request<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  return (await requestFull<T>(path, opts)).data;
}

export const api = {
  get: <T>(path: string, query?: Query, signal?: AbortSignal) => request<T>(path, { query, signal }),
  getFull: <T>(path: string, query?: Query, signal?: AbortSignal) => requestFull<T>(path, { query, signal }),
  post: <T>(path: string, body?: unknown, headers?: Record<string, string>) =>
    request<T>(path, { method: 'POST', body: body ?? {}, headers }),
  put: <T>(path: string, body?: unknown) => request<T>(path, { method: 'PUT', body: body ?? {} }),
  patch: <T>(path: string, body?: unknown) => request<T>(path, { method: 'PATCH', body: body ?? {} }),
  del: <T>(path: string) => request<T>(path, { method: 'DELETE' }),
};

export function errorMessage(err: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (err instanceof ApiError) return err.message;
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}

export function newIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}
