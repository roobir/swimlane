// The compact card style: one line per card (owner, title, small marks) so more of the board
// fits on a screen. Hovering shows the summary; a blocker keeps its own line because it is the
// one thing the team should not miss. Everything else is in the editor, as for standard cards.
import { STAGE_META, type Card } from '../types';
import { Icon, initials } from './ui';

interface Props { card: Card; mine: boolean; stale: boolean; staleDays: number; overdue: boolean; showStage: boolean }

export function CompactCard({ card, mine, stale, staleDays, overdue, showStage }: Props) {
  const meta = STAGE_META[card.stage];
  const outcome = card.stage === 'done' && card.outcome ? `Outcome: ${card.outcome}` : '';
  const details = [card.title, card.summary, outcome].filter(Boolean).join('\n');
  return (
    <div title={details} className={`rounded-md border border-l-4 border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 ${meta.ring} ${mine ? 'cursor-pointer hover:shadow-sm' : ''}`}>
      <div className="flex items-center gap-1.5">
        <span title={card.owner_name} className="inline-flex h-4 min-w-4 shrink-0 items-center justify-center rounded-full bg-slate-800 dark:bg-slate-200 px-1 text-[9px] font-semibold text-white dark:text-slate-900">{initials(card.owner_name)}</span>
        <p className="min-w-0 flex-1 truncate text-xs font-medium text-slate-900 dark:text-slate-100">{card.title}</p>
        {showStage && <span className={`shrink-0 rounded px-1 text-[10px] ${meta.chip}`}>{meta.label}</span>}
        {overdue && <span title="Timebox passed" className="shrink-0 text-slate-500 dark:text-slate-400"><Icon name="clock" className="h-3 w-3" /></span>}
        {card.origin === 'ambient' && !card.pinned && <span title="Synced from Claude" className="shrink-0 text-indigo-600 dark:text-indigo-300"><Icon name="spark" className="h-3 w-3" /></span>}
        {card.pinned && <span title="Pinned" className="shrink-0 text-slate-500 dark:text-slate-400"><Icon name="pin" className="h-3 w-3" /></span>}
        {stale && <span title={`No change for over ${staleDays} days`} className="h-2 w-2 shrink-0 rounded-full bg-amber-300 dark:bg-amber-500" />}
      </div>
      {card.stage === 'blocked' && card.blocker_note && (
        <p title={card.blocker_note} className="mt-0.5 truncate text-[11px] text-rose-800 dark:text-rose-200">Blocked: {card.blocker_note}</p>
      )}
    </div>
  );
}
