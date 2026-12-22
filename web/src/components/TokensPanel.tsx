// Personal access tokens for Claude Code. A new token is shown once, with copy-paste setup
// for each shell (SetupGuide): one paste connects Claude Code and adds the CLAUDE.md note.
import { useCallback, useEffect, useState } from 'react';
import { api } from '../api';
import { SetupGuide } from './SetupGuide';
import { Button, Modal } from './ui';

interface Token { id: string; label: string; prefix: string; created_at: string; expires_at: string }

const LIFETIMES = [30, 90, 180, 365];

export function TokensPanel({ mcpUrl, onClose, onError }: { mcpUrl: string; onClose: () => void; onError: (m: string) => void }) {
  const [tokens, setTokens] = useState<Token[]>([]);
  const [label, setLabel] = useState('laptop');
  const [days, setDays] = useState(90);
  const [maxDays, setMaxDays] = useState(90);
  const [fresh, setFresh] = useState('');
  const load = useCallback(() => api<{ tokens: Token[]; max_days: number }>('/api/tokens').then((r) => {
    setTokens(r.tokens);
    setMaxDays(r.max_days);
    setDays((d) => Math.min(d, r.max_days));
  }).catch((e) => onError(e.message)), [onError]);
  useEffect(() => { load(); }, [load]);

  const create = async () => {
    try {
      const r = await api<{ token: string }>('/api/tokens', { method: 'POST', body: { label, expires_in_days: days } });
      setFresh(r.token);
      load();
    } catch (e) { onError((e as Error).message); }
  };
  const revoke = async (id: string) => {
    try { await api(`/api/tokens/${id}`, { method: 'DELETE' }); load(); } catch (e) { onError((e as Error).message); }
  };

  const lifetimes = LIFETIMES.filter((d) => d < maxDays).concat(maxDays);
  const field = 'rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 dark:text-slate-100 px-3 py-1.5 text-sm';
  return (
    <Modal title="Claude Code access tokens" onClose={onClose} wide>
      <div className="space-y-4 text-sm">
        <p className="text-slate-600 dark:text-slate-400">Each token lets Claude update <strong>your</strong> cards only. Tokens are stored as hashes; their use is not tracked. See docs/CLAUDE_SETUP.md.</p>
        <div className="flex flex-wrap items-end gap-2">
          <label className="flex flex-col">Label<input className={field} value={label} maxLength={40} onChange={(e) => setLabel(e.target.value)} /></label>
          <label className="flex flex-col">Expires
            <select className={field} value={days} onChange={(e) => setDays(Number(e.target.value))}>
              {lifetimes.map((d) => <option key={d} value={d}>{d === 365 ? '1 year' : `${d} days`}</option>)}
            </select>
          </label>
          <Button variant="primary" onClick={create}>Create token</Button>
        </div>
        {fresh && <SetupGuide token={fresh} mcpUrl={mcpUrl} />}
        <table className="w-full text-left">
          <thead><tr className="text-xs text-slate-500 dark:text-slate-400"><th className="py-1">Label</th><th>Token</th><th>Created</th><th>Expires</th><th /></tr></thead>
          <tbody>
            {tokens.map((t) => (
              <tr key={t.id} className="border-t border-slate-100 dark:border-slate-800">
                <td className="py-1.5">{t.label}</td><td className="font-mono text-xs">{t.prefix}…</td>
                <td>{t.created_at.slice(0, 10)}</td><td>{t.expires_at.slice(0, 10)}</td>
                <td className="text-right"><Button variant="ghost" onClick={() => revoke(t.id)}>Revoke</Button></td>
              </tr>
            ))}
            {!tokens.length && <tr><td colSpan={5} className="py-2 text-slate-500 dark:text-slate-400">No tokens yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </Modal>
  );
}
