// Auth gate: asks the server who is signed in, then shows the workspace or the sign-in
// screen. Any API call that later answers 401 (session expired) returns to sign-in.
import { useEffect, useState } from 'react';
import { api } from './api';
import { SignIn } from './components/SignIn';
import type { Me } from './types';
import { Workspace } from './Workspace';
import { applyTheme } from './theme';

type State = { kind: 'loading' } | { kind: 'signed-out' } | { kind: 'signed-in'; me: Me; mcpUrl: string };

export default function App() {
  const [state, setState] = useState<State>({ kind: 'loading' });

  useEffect(() => {
    const signedOut = () => setState({ kind: 'signed-out' });
    window.addEventListener('swimlane:signed-out', signedOut);
    api<{ user: Me; mcp_url: string }>('/api/me')
      .then((r) => { applyTheme(r.user.theme); setState({ kind: 'signed-in', me: r.user, mcpUrl: r.mcp_url }); })
      .catch(() => signedOut());
    return () => window.removeEventListener('swimlane:signed-out', signedOut);
  }, []);

  if (state.kind === 'loading') return <p className="p-6 text-sm text-slate-500 dark:text-slate-400">Loading…</p>;
  if (state.kind === 'signed-out') return <SignIn />;
  return <Workspace me={state.me} mcpUrl={state.mcpUrl} />;
}
