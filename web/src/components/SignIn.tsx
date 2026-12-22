// Sign-in screen: single sign-on first (OIDC, e.g. Radish), the break-glass administrator
// form second (only when the server has ADMIN_PASSWORD_HASH), and the development login
// only when DEV_LOGIN is on. A failed SSO sign-in comes back with ?signin_error=<code>; only the
// messages below are ever shown, never text from the address.
import { useEffect, useState } from 'react';
import { api } from '../api';
import { Button } from './ui';

const SIGNIN_ERRORS: Record<string, string> = {
  unavailable: 'Single sign-on is unavailable right now. Try again in a moment.',
  refused: 'The identity provider refused the sign-in. You may not have access to Swimlane: ask its administrator.',
  expired: 'The sign-in took too long or was finished in another tab. Please sign in again.',
  failed: 'Sign-in failed. Try again; if it keeps failing, ask your administrator to check the server log.',
};

function signinError() {
  const code = new URLSearchParams(window.location.search).get('signin_error');
  if (code === null) return '';
  return Object.hasOwn(SIGNIN_ERRORS, code) ? SIGNIN_ERRORS[code]! : SIGNIN_ERRORS.failed!;
}

interface Options { sso: boolean; admin: boolean; dev: boolean }

export function SignIn() {
  const [options, setOptions] = useState<Options | null>(null);
  const [showAdmin, setShowAdmin] = useState(false);
  const [form, setForm] = useState({ username: 'admin', password: '' });
  const [devName, setDevName] = useState('');
  const [error, setError] = useState(signinError);
  useEffect(() => { api<Options>('/api/auth-options').then(setOptions).catch(() => setOptions({ sso: false, admin: false, dev: false })); }, []);

  const adminSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api('/auth/admin', { method: 'POST', body: form });
      window.location.href = '/';
    } catch (err) {
      setError((err as Error).message);
      setForm({ ...form, password: '' });
    }
  };

  const field = 'mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 dark:text-slate-100 px-3 py-2 text-sm focus:border-slate-500 dark:focus:border-slate-400 focus:outline-none';
  return (
    <div className="flex min-h-full items-center justify-center p-6">
      <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-slate-900 p-8 shadow-sm ring-1 ring-slate-200 dark:ring-slate-700">
        <div className="mb-6 flex items-center gap-3">
          <img src="/favicon.svg" alt="" className="h-9 w-9" />
          <div>
            <h1 className="text-lg font-semibold">Swimlane</h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">Who is working on what — nothing more.</p>
          </div>
        </div>
        {error && <p role="alert" className="mb-4 rounded-lg bg-rose-50 dark:bg-rose-950/60 px-3 py-2 text-sm text-rose-800 dark:text-rose-200">{error}</p>}
        {!options && <p className="text-sm text-slate-500 dark:text-slate-400">Loading…</p>}
        {options?.sso && <a href="/auth/login" className="block rounded-lg bg-slate-900 dark:bg-slate-100 px-4 py-2.5 text-center text-sm font-medium text-white dark:text-slate-900 hover:bg-slate-700 dark:hover:bg-white">Sign in with single sign-on</a>}
        {options && !options.sso && !options.admin && !options.dev && (
          <p className="text-sm text-slate-600 dark:text-slate-400">Sign-in is not configured yet. Set <code className="font-mono text-xs">OIDC_ISSUER</code> and <code className="font-mono text-xs">OIDC_CLIENT_ID</code> (see the install guide).</p>
        )}
        {options?.dev && (
          <form className="mt-4 flex gap-2" onSubmit={async (e) => {
            e.preventDefault();
            try { await api('/auth/dev', { method: 'POST', body: { name: devName || 'developer' } }); window.location.href = '/'; } catch (err) { setError((err as Error).message); }
          }}>
            <input className={`${field} mt-0`} placeholder="Development login: your name" value={devName} onChange={(e) => setDevName(e.target.value)} aria-label="Development user name" />
            <Button type="submit">Go</Button>
          </form>
        )}
        {options?.admin && !showAdmin && (
          <button onClick={() => setShowAdmin(true)} className="mt-6 w-full text-center text-xs text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-100">Administrator sign-in (when single sign-on is unavailable)</button>
        )}
        {options?.admin && showAdmin && (
          <form className="mt-6 space-y-3 border-t border-slate-100 dark:border-slate-800 pt-4" onSubmit={adminSignIn}>
            <p className="text-xs text-slate-500 dark:text-slate-400">Break-glass account for when single sign-on is down. Sign-ins are logged.</p>
            <label className="block text-sm font-medium">User name<input className={field} autoComplete="username" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} /></label>
            <label className="block text-sm font-medium">Password<input className={field} type="password" autoComplete="current-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} autoFocus /></label>
            <Button type="submit" variant="primary" className="w-full justify-center">Sign in</Button>
          </form>
        )}
      </div>
    </div>
  );
}
