import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { LogOut, Pencil, Plus, Trash } from 'lucide-react';
import { api, errorMessage } from '../lib/api';
import { mountChangePassword } from '../lib/catalyst';
import { useTitle } from '../lib/hooks';
import { normAddress, type Address } from '../lib/types';
import { useApp } from '../state/app';
import { AddressEditor } from '../components/AddressEditor';
import { labelIcon } from '../components/LocationModal';
import { ConfirmModal, Empty, Spinner } from '../components/ui';

function ChangePassword() {
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!open) return;
    setFailed(false);
    mountChangePassword('tg-change-password')
      .then((ok) => {
        if (!ok) setFailed(true);
      })
      .catch(() => {
        setFailed(true);
      });
  }, [open]);
  return (
    <section className="card p-5" aria-labelledby="pw-h">
      <div className="flex items-center justify-between gap-3">
        <h2 id="pw-h" className="text-lg font-black">
          Password
        </h2>
        <button type="button" className="btn-outline" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
          {open ? 'Close' : 'Change password'}
        </button>
      </div>
      {open && (
        <div className="mt-4">
          {failed && (
            <p role="alert" className="text-sm font-bold text-danger">
              Password change is unavailable right now. You can reset it from the{' '}
              <Link to="/forgot-password" className="underline">
                forgot password
              </Link>{' '}
              page.
            </p>
          )}
          <div id="tg-change-password" className="w-full [&_iframe]:min-h-[360px] [&_iframe]:w-full [&_iframe]:border-0" />
        </div>
      )}
    </section>
  );
}

export default function AccountPage() {
  useTitle('Your account');
  const { user, authReady, refreshUser, signOut } = useApp();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [addresses, setAddresses] = useState<Address[] | null>(null);
  const [addrError, setAddrError] = useState('');
  const [editing, setEditing] = useState<Address | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [deleting, setDeleting] = useState<Address | null>(null);
  const [delBusy, setDelBusy] = useState(false);

  useEffect(() => {
    if (!user) return;
    setName(user.name ?? '');
    setPhone(user.phone ?? '');
  }, [user]);

  const loadAddresses = () => {
    setAddrError('');
    api
      .get<unknown[]>('/addresses')
      .then((l) => setAddresses((Array.isArray(l) ? l : []).map(normAddress)))
      .catch((e) => {
        setAddrError(errorMessage(e));
        setAddresses([]);
      });
  };

  useEffect(() => {
    if (!user) return;
    loadAddresses();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  if (authReady && !user) {
    return (
      <Empty
        emoji="👤"
        title="Log in to manage your account"
        text="Update your profile and saved addresses."
        cta={
          <Link to={`/login?next=${encodeURIComponent('/account')}`} className="btn-primary">
            Log in
          </Link>
        }
      />
    );
  }
  if (!user) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center text-brand">
        <Spinner className="h-8 w-8" />
      </div>
    );
  }

  const saveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setMsg(null);
    const n = name.trim();
    if (n.length < 2 || n.length > 100) {
      setMsg({ ok: false, text: 'Name must be 2–100 characters.' });
      return;
    }
    const p = phone.trim();
    if (p && !/^\+?[0-9 ]{10,15}$/.test(p)) {
      setMsg({ ok: false, text: 'Enter a valid phone number.' });
      return;
    }
    setSaving(true);
    try {
      await api.patch('/me', { name: n, phone: p });
      await refreshUser();
      setMsg({ ok: true, text: 'Profile updated.' });
    } catch (err) {
      setMsg({ ok: false, text: errorMessage(err) });
    } finally {
      setSaving(false);
    }
  };

  const doDelete = async () => {
    if (!deleting) return;
    setDelBusy(true);
    try {
      await api.del(`/addresses/${deleting.id}`);
      setDeleting(null);
      loadAddresses();
    } catch (err) {
      setAddrError(errorMessage(err));
      setDeleting(null);
    } finally {
      setDelBusy(false);
    }
  };

  return (
    <div className="container-x max-w-3xl space-y-5 pt-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black">{user.name || 'Your account'}</h1>
          <p className="text-sm text-muted">{user.email}</p>
        </div>
        <Link to="/orders" className="text-sm font-extrabold text-brand hover:underline">
          View orders →
        </Link>
      </div>

      <section className="card p-5" aria-labelledby="prof-h">
        <h2 id="prof-h" className="text-lg font-black">
          Profile
        </h2>
        <form onSubmit={saveProfile} className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1 block text-xs font-extrabold text-ink-soft">Name</span>
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={100} autoComplete="name" />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-extrabold text-ink-soft">Phone</span>
            <input className="input" value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={16} inputMode="tel" autoComplete="tel" placeholder="+91 98765 43210" />
          </label>
          <label className="block sm:col-span-2">
            <span className="mb-1 block text-xs font-extrabold text-ink-soft">Email</span>
            <input className="input bg-soft text-muted" value={user.email} readOnly aria-readonly />
          </label>
          <div className="flex items-center gap-3 sm:col-span-2">
            <button type="submit" className="btn-primary" disabled={saving}>
              {saving && <Spinner className="h-4 w-4" />}
              Save changes
            </button>
            {msg && (
              <p role="status" className={msg.ok ? 'text-sm font-bold text-success' : 'text-sm font-bold text-danger'}>
                {msg.text}
              </p>
            )}
          </div>
        </form>
      </section>

      <ChangePassword />

      <section className="card p-5" aria-labelledby="addr-h">
        <div className="flex items-center justify-between gap-3">
          <h2 id="addr-h" className="text-lg font-black">
            Saved addresses
          </h2>
          <button
            type="button"
            className="btn-outline"
            onClick={() => {
              setEditing(null);
              setEditorOpen(true);
            }}
          >
            <Plus className="h-4 w-4" aria-hidden /> Add
          </button>
        </div>
        {addrError && (
          <p role="alert" className="mt-3 text-sm font-bold text-danger">
            {addrError}
          </p>
        )}
        {!addresses ? (
          <div className="mt-4 space-y-3">
            <div className="skeleton h-16 w-full" />
            <div className="skeleton h-16 w-full" />
          </div>
        ) : addresses.length === 0 ? (
          <p className="mt-3 text-sm text-muted">No saved addresses yet. Add one to check out faster.</p>
        ) : (
          <ul className="mt-4 grid gap-3 sm:grid-cols-2">
            {addresses.map((a) => {
              const Icon = labelIcon(a.label);
              return (
                <li key={a.id} className="rounded-xl border border-line p-4">
                  <div className="flex items-start gap-3">
                    <Icon className="mt-0.5 h-5 w-5 shrink-0 text-ink-soft" aria-hidden />
                    <div className="min-w-0 flex-1">
                      <p className="font-extrabold">
                        {a.label}
                        {a.is_default && <span className="ml-2 rounded bg-soft px-1.5 py-0.5 text-[10px] font-extrabold uppercase text-muted">Default</span>}
                      </p>
                      <p className="text-sm text-muted">
                        {a.line1}
                        {a.landmark ? `, ${a.landmark}` : ''}
                      </p>
                      <div className="mt-2 flex gap-4">
                        <button
                          type="button"
                          className="flex items-center gap-1 text-sm font-extrabold text-brand hover:underline"
                          onClick={() => {
                            setEditing(a);
                            setEditorOpen(true);
                          }}
                          aria-label={`Edit ${a.label} address`}
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden /> Edit
                        </button>
                        <button
                          type="button"
                          className="flex items-center gap-1 text-sm font-extrabold text-danger hover:underline"
                          onClick={() => setDeleting(a)}
                          aria-label={`Delete ${a.label} address`}
                        >
                          <Trash className="h-3.5 w-3.5" aria-hidden /> Delete
                        </button>
                      </div>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <button type="button" className="btn-outline w-full !text-danger sm:w-auto" onClick={() => void signOut()}>
        <LogOut className="h-4 w-4" aria-hidden /> Sign out
      </button>

      <AddressEditor open={editorOpen} initial={editing} onClose={() => setEditorOpen(false)} onSaved={() => loadAddresses()} />
      <ConfirmModal
        open={!!deleting}
        title="Delete this address?"
        text={deleting ? `${deleting.label}: ${deleting.line1}` : ''}
        cancelLabel="Keep"
        confirmLabel="Delete"
        danger
        busy={delBusy}
        onCancel={() => setDeleting(null)}
        onConfirm={doDelete}
      />
    </div>
  );
}
