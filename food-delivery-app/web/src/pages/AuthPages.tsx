import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { mountForgotPassword, mountSignIn, signUp } from '../lib/catalyst';
import { useTitle } from '../lib/hooks';
import { useApp } from '../state/app';
import { Spinner } from '../components/ui';

export function safeNext(raw: string | null): string {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//')) return '/';
  if (['/login', '/signup', '/forgot-password'].some((p) => raw.startsWith(p))) return '/';
  return raw;
}

function Shell({ title, subtitle, children, footer }: { title: string; subtitle?: string; children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="flex min-h-[calc(100vh-4rem)] items-start justify-center bg-soft px-4 py-10 sm:items-center">
      <div className="card w-full max-w-md p-6 shadow-xl animate-fade-up sm:p-8">
        <div className="mb-5 text-center">
          <span className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-brand text-2xl shadow" aria-hidden>
            🛵
          </span>
          <h1 className="text-2xl font-black">{title}</h1>
          {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
        </div>
        {children}
        {footer && <div className="mt-6 border-t border-line pt-4 text-center text-sm text-muted">{footer}</div>}
      </div>
    </div>
  );
}

function Widget({ id, mount, unavailable }: { id: string; mount: () => Promise<boolean>; unavailable: string }) {
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  useEffect(() => {
    let alive = true;
    const el = document.getElementById(id);
    if (el) el.innerHTML = '';
    mount()
      .then((ok) => {
        if (alive) setState(ok ? 'ready' : 'failed');
      })
      .catch(() => {
        if (alive) setState('failed');
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  return (
    <div>
      {state === 'loading' && (
        <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted">
          <Spinner className="h-5 w-5 text-brand" /> Loading…
        </div>
      )}
      {state === 'failed' && (
        <p role="alert" className="rounded-xl bg-danger/5 p-4 text-sm font-bold text-danger">
          {unavailable}
        </p>
      )}
      <div id={id} className="min-h-[1px] w-full [&_iframe]:min-h-[420px] [&_iframe]:w-full [&_iframe]:border-0" />
    </div>
  );
}

function Login({ next }: { next: string }) {
  useTitle('Log in');
  return (
    <Shell
      title="Log in"
      subtitle="Welcome back! Sign in to order and track your food."
      footer={
        <>
          New to Tastigo?{' '}
          <Link to={`/signup?next=${encodeURIComponent(next)}`} className="font-extrabold text-brand hover:underline">
            Create an account
          </Link>
          <span className="mx-2" aria-hidden>
            ·
          </span>
          <Link to="/forgot-password" className="font-extrabold text-brand hover:underline">
            Forgot password?
          </Link>
        </>
      }
    >
      <Widget
        id="tg-signin"
        mount={() => mountSignIn('tg-signin', next)}
        unavailable="Sign-in is unavailable right now. Please refresh the page and try again."
      />
    </Shell>
  );
}

function Signup({ next }: { next: string }) {
  useTitle('Sign up');
  const [first, setFirst] = useState('');
  const [last, setLast] = useState('');
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ReactNode>('');
  const [sent, setSent] = useState('');

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    const em = email.trim();
    if (!first.trim()) return setError('Please enter your first name.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) return setError('Please enter a valid email address.');
    setBusy(true);
    try {
      const res = (await signUp({
        first_name: first.trim(),
        last_name: last.trim(),
        email_id: em,
        platform_type: 'web',
        redirect_url: window.location.origin + next,
      })) as { status?: number; content?: unknown; message?: string } | null;
      if (res && typeof res.status === 'number' && res.status >= 400) throw res;
      setSent(em);
    } catch (err) {
      const text = JSON.stringify(err ?? '') + String((err as Error)?.message ?? '');
      if (/already|exist|DUPLICATE/i.test(text)) {
        setError(
          <>
            An account with this email already exists. Try{' '}
            <Link to={`/login?next=${encodeURIComponent(next)}`} className="underline">
              logging in
            </Link>
            .
          </>,
        );
      } else {
        setError((err as Error)?.message || 'We couldn’t create your account. Please try again.');
      }
    } finally {
      setBusy(false);
    }
  };

  if (sent) {
    return (
      <Shell title="Check your inbox">
        <div className="text-center">
          <div className="mb-3 text-6xl" aria-hidden>
            📬
          </div>
          <p className="text-sm text-ink-soft">
            We&apos;ve sent an email to <b className="text-ink">{sent}</b>. Open it and set your password to finish creating your account, then
            come back and log in.
          </p>
          <Link to={`/login?next=${encodeURIComponent(next)}`} className="btn-primary mt-5">
            Go to log in
          </Link>
        </div>
      </Shell>
    );
  }

  return (
    <Shell
      title="Sign up"
      subtitle="Create your Tastigo account."
      footer={
        <>
          Already have an account?{' '}
          <Link to={`/login?next=${encodeURIComponent(next)}`} className="font-extrabold text-brand hover:underline">
            Log in
          </Link>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-3" noValidate>
        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="mb-1 block text-xs font-extrabold text-ink-soft">First name *</span>
            <input className="input" value={first} onChange={(e) => setFirst(e.target.value)} autoComplete="given-name" maxLength={60} required />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-extrabold text-ink-soft">Last name</span>
            <input className="input" value={last} onChange={(e) => setLast(e.target.value)} autoComplete="family-name" maxLength={60} />
          </label>
        </div>
        <label className="block">
          <span className="mb-1 block text-xs font-extrabold text-ink-soft">Email *</span>
          <input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" maxLength={120} required />
        </label>
        {error && (
          <p role="alert" className="rounded-lg bg-danger/5 p-3 text-sm font-bold text-danger">
            {error}
          </p>
        )}
        <button type="submit" className="btn-primary w-full py-3" disabled={busy}>
          {busy && <Spinner className="h-4 w-4" />}
          Create account
        </button>
        <p className="text-center text-xs text-muted">We&apos;ll email you a link to set your password.</p>
      </form>
    </Shell>
  );
}

function Forgot() {
  useTitle('Forgot password');
  return (
    <Shell
      title="Forgot password"
      subtitle="Enter your email and we'll send you a reset link."
      footer={
        <Link to="/login" className="font-extrabold text-brand hover:underline">
          Back to log in
        </Link>
      }
    >
      <Widget
        id="tg-forgot"
        mount={() => mountForgotPassword('tg-forgot')}
        unavailable="Password reset is unavailable right now. Please refresh the page and try again."
      />
    </Shell>
  );
}

export default function AuthPages({ mode }: { mode: 'login' | 'signup' | 'forgot' }) {
  const [params] = useSearchParams();
  const next = safeNext(params.get('next'));
  const { user, authReady } = useApp();
  useTitle(mode === 'login' ? 'Log in' : mode === 'signup' ? 'Sign up' : 'Forgot password');

  if (authReady && user) return <Navigate to={next} replace />;
  if (!authReady) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center text-brand">
        <Spinner className="h-8 w-8" />
      </div>
    );
  }
  if (mode === 'signup') return <Signup next={next} />;
  if (mode === 'forgot') return <Forgot />;
  return <Login next={next} />;
}
