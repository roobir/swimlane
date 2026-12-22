// A board column. In stage view it is a drop target (also when empty) with a sortable
// list; the header shows the count and a soft highlight when over the WIP limit.
import { useDroppable } from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable';
import type { ReactNode } from 'react';
import type { Density } from '../types';
import { Icon } from './ui';

interface Props {
  id: string;
  title: string;
  dot?: string;
  count: number;
  wipLimit?: number;
  itemIds: string[];
  density: Density;
  onAdd?: () => void;
  children: ReactNode;
}

export function Column({ id, title, dot, count, wipLimit, itemIds, density, onAdd, children }: Props) {
  const { setNodeRef, isOver } = useDroppable({ id: `col:${id}` });
  const over = wipLimit !== undefined && count > wipLimit;
  return (
    <section className={`flex min-w-60 flex-1 basis-0 flex-col rounded-xl ${over ? 'bg-amber-50/70 dark:bg-amber-950/40 ring-1 ring-amber-200 dark:ring-amber-800' : 'bg-slate-100/80 dark:bg-slate-900/70'}`}>
      <header className="flex items-center justify-between px-3 pt-3 pb-2">
        <div className="flex items-center gap-2">
          {dot && <span className={`h-2.5 w-2.5 rounded-full ${dot}`} />}
          <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-200">{title}</h3>
          <span className={`text-xs ${over ? 'font-semibold text-amber-700 dark:text-amber-300' : 'text-slate-500 dark:text-slate-400'}`}>
            {count}{wipLimit !== undefined ? ` / ${wipLimit}` : ''}
          </span>
        </div>
        {onAdd && (
          <button onClick={onAdd} aria-label={`Add a card to ${title}`} className="rounded p-1 text-slate-500 dark:text-slate-400 hover:bg-white dark:hover:bg-slate-800 hover:text-slate-800 dark:hover:text-slate-100">
            <Icon name="plus" />
          </button>
        )}
      </header>
      <SortableContext id={id} items={itemIds} strategy={verticalListSortingStrategy}>
        <div ref={setNodeRef} className={`flex min-h-24 flex-1 flex-col ${density === 'compact' ? 'gap-1' : 'gap-2'} px-2 pb-3 transition-colors ${isOver ? 'rounded-lg bg-sky-50 dark:bg-sky-950/60' : ''}`}>
          {children}
          {count === 0 && <p className="mt-2 text-center text-xs text-slate-400 dark:text-slate-500">Nothing here</p>}
        </div>
      </SortableContext>
    </section>
  );
}
