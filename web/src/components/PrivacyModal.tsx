// "How this protects your privacy": rendered from GET /api/privacy, which the server builds
// from the same limits it enforces (and tests against the real database columns).
import { useEffect, useState } from 'react';
import { api } from '../api';
import { Modal } from './ui';

interface Statement {
  stored_per_card: { field: string; note: string }[];
  stored_per_person: string[];
  never_collected: string[];
  redaction: string[];
  ambient_cards: string;
  your_controls: string[];
  backups: string;
}

export function PrivacyModal({ onClose }: { onClose: () => void }) {
  const [s, setS] = useState<Statement | null>(null);
  useEffect(() => { api<Statement>('/api/privacy').then(setS).catch(() => setS(null)); }, []);
  const list = (items: string[]) => <ul className="ml-5 list-disc space-y-0.5 text-sm text-slate-700 dark:text-slate-300">{items.map((i) => <li key={i}>{i}</li>)}</ul>;
  return (
    <Modal title="How this protects your privacy" onClose={onClose} wide>
      {!s ? <p className="text-sm text-slate-500 dark:text-slate-400">Loading…</p> : (
        <div className="space-y-4">
          <p className="text-sm text-slate-700 dark:text-slate-300">Swimlane shows <strong>what</strong> people are working on, never <strong>how</strong> they work. The server enforces this; the source is open to every engineer.</p>
          <div>
            <h3 className="mb-1 text-sm font-semibold">Never collected</h3>
            {list(s.never_collected)}
          </div>
          <div>
            <h3 className="mb-1 text-sm font-semibold">Everything stored for a card</h3>
            <table className="w-full text-left text-sm">
              <tbody>{s.stored_per_card.map((f) => (
                <tr key={f.field} className="border-t border-slate-100 dark:border-slate-800"><td className="py-1 pr-3 font-mono text-xs text-slate-800 dark:text-slate-200">{f.field}</td><td className="py-1 text-slate-600 dark:text-slate-400">{f.note}</td></tr>
              ))}</tbody>
            </table>
          </div>
          <div><h3 className="mb-1 text-sm font-semibold">Stored about you</h3>{list(s.stored_per_person)}</div>
          <div><h3 className="mb-1 text-sm font-semibold">Removed automatically before saving</h3>{list(s.redaction)}</div>
          <p className="rounded-lg bg-indigo-50 dark:bg-indigo-950/60 px-3 py-2 text-sm text-indigo-900 dark:text-indigo-200">{s.ambient_cards}</p>
          <div><h3 className="mb-1 text-sm font-semibold">Your controls</h3>{list(s.your_controls)}</div>
          <p className="text-xs text-slate-500 dark:text-slate-400">{s.backups}</p>
        </div>
      )}
    </Modal>
  );
}
