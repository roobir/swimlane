// The board in two groupings over the same data. "By stage": six droppable columns, own
// cards drag between and within them (empty columns included); the move is sent as
// neighbour ids and the server computes the rank. "By engineer": one column per person,
// cards colour-coded by stage, read-only ordering (stage, then rank).
import { DndContext, DragOverlay, KeyboardSensor, PointerSensor, closestCorners, pointerWithin, useSensor, useSensors, type CollisionDetection, type DragEndEvent, type DragOverEvent, type DragStartEvent } from '@dnd-kit/core';
import { sortableKeyboardCoordinates } from '@dnd-kit/sortable';
import { useMemo, useState } from 'react';
import { api } from '../api';
import { STAGE_META, byRank, type BoardData, type Card, type Density, type Stage } from '../types';
import { CardBody, SortableCard } from './CardView';
import { Column } from './Column';

interface Props {
  board: BoardData;
  group: 'stage' | 'engineer';
  density: Density;
  setCards: (fn: (cards: Card[]) => Card[]) => void;
  onOpen: (card: Card) => void;
  onAdd: (stage: Stage) => void;
  onError: (message: string) => void;
  reload: () => void;
}

// Prefer the card under the pointer, then the column under the pointer (so empty space
// and empty columns are valid targets); fall back to closest corners for keyboard drags.
const collision: CollisionDetection = (args) => {
  const hits = pointerWithin(args);
  const cardHits = hits.filter((h) => !String(h.id).startsWith('col:'));
  if (cardHits.length) return cardHits;
  return hits.length ? hits : closestCorners(args);
};

const stageOf = (board: BoardData, id: string): Stage | undefined => {
  if (id.startsWith('col:')) return id.slice(4) as Stage;
  return board.cards.find((c) => c.id === id)?.stage;
};

export function Board({ board, group, density, setCards, onOpen, onAdd, onError, reload }: Props) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const columns = useMemo(() => Object.fromEntries(board.stages.map((s) => [s, board.cards.filter((c) => c.stage === s).sort(byRank)])) as Record<Stage, Card[]>, [board]);
  const active = activeId ? board.cards.find((c) => c.id === activeId) : undefined;

  const onDragStart = (e: DragStartEvent) => setActiveId(String(e.active.id));

  // Moving into another column: show the card there right away.
  const onDragOver = ({ active: a, over }: DragOverEvent) => {
    if (!over) return;
    const target = stageOf(board, String(over.id));
    if (target && target !== stageOf(board, String(a.id))) {
      setCards((cards) => cards.map((c) => (c.id === a.id ? { ...c, stage: target, rank: '~' } : c)));
    }
  };

  // onDragOver has already moved the card on screen, so a drag that ends without a saved move
  // (dropped outside, cancelled or refused) reloads the board to put it back.
  const onDragEnd = async ({ active: a, over }: DragEndEvent) => {
    setActiveId(null);
    if (!over) return reload();
    const id = String(a.id);
    const stage = stageOf(board, String(over.id));
    if (!stage) return;
    const list = columns[stage].filter((c) => c.id !== id);
    const overIndex = list.findIndex((c) => c.id === over.id);
    const index = overIndex < 0 ? list.length : overIndex + (columns[stage].findIndex((c) => c.id === id) < columns[stage].findIndex((c) => c.id === over.id) ? 1 : 0);
    const before = list[index - 1];
    const after = list[index];
    setCards((cards) => cards.map((c) => (c.id === id ? { ...c, stage, rank: before ? `${before.rank}~` : after ? `${after.rank.slice(0, -1)}` : 'V' } : c)));
    try {
      await api(`/api/cards/${id}/move`, { method: 'POST', body: { stage, before_id: before?.id, after_id: after?.id } });
    } catch (e) {
      reload();
      onError((e as Error).message);
    }
  };

  if (group === 'engineer') {
    const order = (c: Card) => board.stages.indexOf(c.stage);
    return (
      <div className="flex h-full gap-3 overflow-x-auto p-4">
        {board.users.filter((u) => board.cards.some((c) => c.owner_id === u.id) || u.id === board.me).map((u) => {
          const cards = board.cards.filter((c) => c.owner_id === u.id).sort((x, y) => order(x) - order(y) || byRank(x, y));
          return (
            <section key={u.id} className="flex min-w-60 flex-1 basis-0 flex-col rounded-xl bg-slate-100/80 dark:bg-slate-900/70">
              <header className="px-3 pt-3 pb-2 text-sm font-semibold text-slate-800 dark:text-slate-200">{u.display_name}{u.id === board.me ? ' (you)' : ''} <span className="font-normal text-slate-500 dark:text-slate-400">{cards.length}</span></header>
              <div className={`flex flex-col ${density === 'compact' ? 'gap-1' : 'gap-2'} px-2 pb-3`}>
                {cards.map((c) => (
                  <div key={c.id} onClick={() => c.owner_id === board.me && onOpen(c)}><CardBody card={c} mine={c.owner_id === board.me} staleDays={board.stale_days} density={density} showStage /></div>
                ))}
              </div>
            </section>
          );
        })}
      </div>
    );
  }

  return (
    <DndContext sensors={sensors} collisionDetection={collision} onDragStart={onDragStart} onDragOver={onDragOver} onDragEnd={onDragEnd} onDragCancel={() => { setActiveId(null); reload(); }}>
      <div className="flex h-full gap-3 overflow-x-auto p-4">
        {board.stages.map((stage) => (
          <Column key={stage} id={stage} title={STAGE_META[stage].label} dot={STAGE_META[stage].dot} count={columns[stage].length}
            wipLimit={board.wip_limits[stage]} itemIds={columns[stage].map((c) => c.id)} density={density} onAdd={stage === 'done' ? undefined : () => onAdd(stage)}>
            {columns[stage].map((c) => <SortableCard key={c.id} card={c} mine={c.owner_id === board.me} staleDays={board.stale_days} density={density} onOpen={onOpen} />)}
          </Column>
        ))}
      </div>
      <DragOverlay>{active ? <CardBody card={active} mine staleDays={board.stale_days} density={density} /> : null}</DragOverlay>
    </DndContext>
  );
}
