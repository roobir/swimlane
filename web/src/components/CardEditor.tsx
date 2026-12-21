// Create or edit one of your own cards. Ambient cards add Pin/Unpin and "Make team card";
// Delete is permanent and asks for confirmation inside the dialog (no browser pop-up).
import { useState } from 'react';
import { api } from '../api';
import { STAGE_META, type Card, type Stage } from '../types';
import { Button, Modal } from './ui';

const LIMITS = { title: 80, summary: 200, blocker_note: 200 };

export function CardEditor({ card, newStage, stages, onClose, onError }: { card?: Card; newStage?: Stage; stages: Stage[]; onClose: () => void; onError: (m: string) => void }) {
  const [form, setForm] = useState({
    title: card?.title ?? '', summary: card?.summary ?? '', stage: card?.stage ?? newStage ?? 'backlog',
    blocker_note: card?.blocker_note ?? '', timebox_date: card?.timebox_date ?? '', expected_output: card?.expected_output ?? '',
  });
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setForm({ ...form, [k]: e.target.value });

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try { await fn(); onClose(); } catch (e) { onError((e as Error).message); setBusy(false); }
  };
  const save = () => run(() => {
    const body = {
      title: form.title, summary: form.summary, stage: form.stage,
      blocker_note: form.stage === 'blocked' ? form.blocker_note : null,
      timebox_date: form.stage === 'exploring' ? form.timebox_date || null : null,
      expected_output: form.stage === 'exploring' ? form.expected_output || null : null,
    };
    return card ? api(`/api/cards/${card.id}`, { method: 'PATCH', body }) : api('/api/cards', { method: 'POST', body });
  });

  const field = 'mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 dark:text-slate-100 px-3 py-2 text-sm focus:border-slate-500 dark:focus:border-slate-400 focus:outline-none';
  return (
    <Modal title={card ? 'Edit card' : 'New card'} onClose={onClose}>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <label className="block text-sm font-medium">Title <span className="font-normal text-slate-500 dark:text-slate-400">({form.title.length}/{LIMITS.title})</span>
          <input className={field} value={form.title} maxLength={LIMITS.title} onChange={set('title')} required autoFocus />
        </label>
        <label className="block text-sm font-medium">Summary <span className="font-normal text-slate-500 dark:text-slate-400">({form.summary.length}/{LIMITS.summary}) — intent only, no code or secrets</span>
          <textarea className={field} rows={3} value={form.summary} maxLength={LIMITS.summary} onChange={set('summary')} />
        </label>
        <label className="block text-sm font-medium">Stage
          <select className={field} value={form.stage} onChange={set('stage')}>
            {stages.map((s) => <option key={s} value={s}>{STAGE_META[s].label}</option>)}
          </select>
        </label>
        {form.stage === 'exploring' && (
          <div className="grid grid-cols-2 gap-3">
            <label className="block text-sm font-medium">Timebox until<input type="date" className={field} value={form.timebox_date} onChange={set('timebox_date')} /></label>
            <label className="block text-sm font-medium">Expected output
              <select className={field} value={form.expected_output} onChange={set('expected_output')}>
                <option value="">—</option><option value="poc">PoC</option><option value="adr">ADR</option><option value="spike">Spike</option><option value="feasibility">Feasibility</option>
              </select>
            </label>
          </div>
        )}
        {form.stage === 'blocked' && (
          <label className="block text-sm font-medium">What is blocking it?
            <input className={field} value={form.blocker_note} maxLength={LIMITS.blocker_note} onChange={set('blocker_note')} />
          </label>
        )}
        {card?.origin === 'ambient' && <p className="rounded-lg bg-indigo-50 dark:bg-indigo-950/60 px-3 py-2 text-xs text-indigo-800 dark:text-indigo-200">Synced from Claude ({card.workstream_key}). {card.pinned ? 'Pinned: it will not expire.' : 'It is deleted automatically 72 h after its last change unless you pin it.'}</p>}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
          <div className="flex gap-2">
            {card?.origin === 'ambient' && <Button type="button" disabled={busy} onClick={() => run(() => api(`/api/cards/${card.id}/pin`, { method: 'POST', body: { pinned: !card.pinned } }))}>{card.pinned ? 'Unpin' : 'Pin'}</Button>}
            {card?.origin === 'ambient' && <Button type="button" disabled={busy} onClick={() => run(() => api(`/api/cards/${card.id}/promote`, { method: 'POST', body: {} }))}>Make team card</Button>}
            {card && !confirmDelete && <Button type="button" variant="ghost" onClick={() => setConfirmDelete(true)}>Delete…</Button>}
            {card && confirmDelete && <Button type="button" variant="danger" disabled={busy} onClick={() => run(() => api(`/api/cards/${card.id}`, { method: 'DELETE' }))}>Delete permanently</Button>}
          </div>
          <div className="flex gap-2">
            <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
            <Button type="submit" variant="primary" disabled={busy || !form.title.trim()}>{card ? 'Save' : 'Add card'}</Button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
