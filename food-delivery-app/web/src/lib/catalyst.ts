/* Thin wrapper around the Catalyst Web SDK (loaded from index.html). */

interface CatalystAuth {
  isUserAuthenticated: () => Promise<unknown>;
  generateAuthToken?: () => Promise<{ access_token?: string } | string>;
  signIn: (containerId: string, config?: Record<string, unknown>) => void;
  signUp: (data: Record<string, unknown>) => Promise<unknown>;
  forgotPassword?: (containerId: string, config?: Record<string, unknown>) => void;
  changePassword?: (containerId: string, config?: Record<string, unknown>) => void;
  signOut: (redirect: string) => void;
}

interface CatalystSdk {
  auth: CatalystAuth;
}

declare global {
  interface Window {
    catalyst?: CatalystSdk;
  }
}

export interface CatalystUser {
  user_id?: string;
  email_id?: string;
  first_name?: string;
  last_name?: string;
}

function sdk(): CatalystSdk | null {
  const c = window.catalyst;
  return c && c.auth ? c : null;
}

/** Polls for the SDK for up to `timeoutMs` (default 6 s). */
export function waitForSdk(timeoutMs = 6000): Promise<CatalystSdk | null> {
  return new Promise((resolve) => {
    const start = Date.now();
    const tick = () => {
      const s = sdk();
      if (s) return resolve(s);
      if (Date.now() - start >= timeoutMs) return resolve(null);
      setTimeout(tick, 100);
    };
    tick();
  });
}

let authenticated = false;

/** Returns the Catalyst user if there is a live session, otherwise null. */
export async function currentCatalystUser(): Promise<CatalystUser | null> {
  const s = await waitForSdk();
  if (!s) {
    authenticated = false;
    return null;
  }
  try {
    const res = (await s.auth.isUserAuthenticated()) as { content?: CatalystUser } | CatalystUser | null;
    authenticated = true;
    if (res && typeof res === 'object' && 'content' in res && res.content) return res.content;
    return (res as CatalystUser) ?? {};
  } catch {
    authenticated = false;
    clearToken();
    return null;
  }
}

export function isAuthenticated(): boolean {
  return authenticated;
}

const TOKEN_TTL_MS = 50 * 60 * 1000;
let tokenCache: { token: string; at: number } | null = null;
let tokenPromise: Promise<string | null> | null = null;

export function clearToken(): void {
  tokenCache = null;
  tokenPromise = null;
}

/**
 * Raw access token for the `Authorization` header (no "Bearer" prefix).
 * Only generated after isUserAuthenticated() succeeded; cached ~50 minutes.
 */
export async function authToken(): Promise<string | null> {
  if (!authenticated) return null;
  if (tokenCache && Date.now() - tokenCache.at < TOKEN_TTL_MS) return tokenCache.token;
  if (tokenPromise) return tokenPromise;
  tokenPromise = (async () => {
    const s = await waitForSdk();
    if (!s?.auth.generateAuthToken) return null;
    try {
      const res = await s.auth.generateAuthToken();
      const token = typeof res === 'string' ? res : res?.access_token ?? null;
      if (token) tokenCache = { token, at: Date.now() };
      return token;
    } catch {
      return null;
    } finally {
      tokenPromise = null;
    }
  })();
  return tokenPromise;
}

function absolute(path: string): string {
  if (/^https?:\/\//.test(path)) return path;
  return window.location.origin + (path.startsWith('/') ? path : `/${path}`);
}

export async function mountSignIn(containerId: string, redirect: string): Promise<boolean> {
  const s = await waitForSdk();
  if (!s) return false;
  s.auth.signIn(containerId, { login_redirect: absolute(redirect), service_url: absolute(redirect) });
  return true;
}

export async function mountForgotPassword(containerId: string): Promise<boolean> {
  const s = await waitForSdk();
  if (!s?.auth.forgotPassword) return false;
  s.auth.forgotPassword(containerId, { redirect_url: absolute('/login') });
  return true;
}

export async function mountChangePassword(containerId: string): Promise<boolean> {
  const s = await waitForSdk();
  if (!s?.auth.changePassword) return false;
  s.auth.changePassword(containerId);
  return true;
}

export interface SignUpInput {
  first_name: string;
  last_name: string;
  email_id: string;
  platform_type: 'web';
  redirect_url: string;
}

export async function signUp(input: SignUpInput): Promise<unknown> {
  const s = await waitForSdk();
  if (!s) throw new Error('Sign-up is unavailable right now. Please try again in a moment.');
  return s.auth.signUp({ ...input });
}

export async function signOut(redirect = window.location.origin): Promise<void> {
  clearToken();
  authenticated = false;
  const s = await waitForSdk(2000);
  if (s) {
    s.auth.signOut(redirect);
  } else {
    window.location.href = redirect;
  }
}
