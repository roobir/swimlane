// One card on the board. Own cards are draggable (in stage view) and open the editor on
// click; other people's cards are read-only. Badges: ambient + time left, pinned, a muted
// amber staleness dot, exploring timebox/output, and the blocker note. People who chose the
// compact card style get CompactCard instead.
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { OUTPUT_LABEL, STAGE_META, type Card, type Density } from '../types';
import { CompactCard } from './CompactCard';
import { Icon, initials } from './ui';

const hoursLeft = (iso: string) => Math.max(0, Math.round((Date.parse(iso) - Date.now()) / 3600000));

export function CardBody({ card, mine, staleDays, density, showStage = false }: { card: Card; mine: boolean; staleDays: number; density: Density; showStage?: boolean }) {
  const meta = STAGE_META[card.stage];
  const stale = card.stage !== 'done' && Date.now() - Date.parse(card.updated_at) > staleDays * 86400000;
  const overdue = card.stage === 'exploring' && !!card.timebox_date && Date.parse(`${card.timebox_date}T23:59:59`) < Date.now();
  if (density === 'compact') return <CompactCard {...{ card, mine, stale, staleDays, overdue, showStage }} />;
  return (
    <div className={`rounded-lg border border-l-4 border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-3 shadow-sm ${meta.ring} ${mine ? 'cursor-pointer hover:shadow' : ''}`}>
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm font-medium leading-snug text-slate-900 dark:text-slate-100">{card.title}</p>
        {stale && <span title={`No change for over ${staleDays} days`} className="mt-1 h-2 w-2 shrink-0 rounded-full bg-amber-300 dark:bg-amber-500" />}
      </div>
      {card.summary && <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">{card.summary}</p>}
      {card.stage === 'blocked' && card.blocker_note && (
        <p className="mt-2 rounded bg-rose-50 dark:bg-rose-950/60 px-2 py-1 text-xs text-rose-800 dark:text-rose-200">Blocked: {card.blocker_note}</p>
      )}
      {card.stage === 'done' && card.outcome && <p className="mt-2 text-xs text-emerald-800 dark:text-emerald-200">Outcome: {card.outcome}</p>}
      <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
        <span title={card.owner_name} className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-slate-800 dark:bg-slate-200 px-1 font-semibold text-white dark:text-slate-900">{initials(card.owner_name)}</span>
        {showStage && <span className={`rounded px-1.5 py-0.5 ${meta.chip}`}>{meta.label}</span>}
        {card.origin === 'ambient' && (
          <span className="inline-flex items-center gap-1 rounded bg-indigo-50 dark:bg-indigo-950/60 px-1.5 py-0.5 text-indigo-700 dark:text-indigo-300" title="Synced from Claude">
            <Icon name="spark" className="h-3 w-3" />ambient{card.expires_at ? ` · ${hoursLeft(card.expires_at)}h left` : ''}
          </span>
        )}
        {card.pinned && <span className="inline-flex items-center gap-1 rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-slate-700 dark:text-slate-300"><Icon name="pin" className="h-3 w-3" />pinned</span>}
        {card.stage === 'exploring' && card.expected_output && <span className="rounded bg-sky-50 dark:bg-sky-950/60 px-1.5 py-0.5 text-sky-800 dark:text-sky-200">{OUTPUT_LABEL[card.expected_output]}</span>}
        {card.stage === 'exploring' && card.timebox_date && (
          <span className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 ${overdue ? 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-400' : 'bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-400'}`}>
            <Icon name="clock" className="h-3 w-3" />{overdue ? 'timebox passed' : `until ${card.timebox_date}`}
          </span>
        )}
      </div>
    </div>
  );
}

export function SortableCard({ card, mine, staleDays, density, onOpen }: { card: Card; mine: boolean; staleDays: number; density: Density; onOpen: (c: Card) => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: card.id, disabled: !mine, data: { stage: card.stage } });
  return (
    <div ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.4 : 1 }}
      {...attributes} {...listeners} onClick={() => mine && onOpen(card)}
      aria-label={`${card.title}${mine ? ' (yours, drag to move, press to edit)' : ` by ${card.owner_name}`}`}>
      <CardBody card={card} mine={mine} staleDays={staleDays} density={density} />
    </div>
  );
}
