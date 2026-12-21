// Board state: loads /api/board, then applies live changes from the SSE stream
// (/api/events). Local optimistic updates go through setCards and are corrected by the
// server's event a moment later. When the server restarts, the stream ends with "bye";
// the hook then reloads the board and reconnects.
import { useCallback, useEffect, useState } from 'react';
import { api } from './api';
import type { BoardData, Card } from './types';

export function useBoard() {
  const [board, setBoard] = useState<BoardData | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      setBoard(await api<BoardData>('/api/board'));
      setError('');
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    let source: EventSource | null = null;
    let stopped = false;
    let retry: ReturnType<typeof setTimeout> | undefined;

    const apply = (event: MessageEvent) => {
      const msg = JSON.parse(event.data);
      setBoard((b) => {
        if (!b) return b;
        const rest = b.cards.filter((c) => c.id !== (msg.card?.id ?? msg.id));
        if (msg.type !== 'card.upsert') return { ...b, cards: rest };
        const users = b.users.some((u) => u.id === msg.card.owner_id)
          ? b.users : [...b.users, { id: msg.card.owner_id, display_name: msg.card.owner_name }];
        return { ...b, users, cards: [...rest, msg.card] };
      });
    };

    const reconnect = (delayMs: number) => {
      source?.close();
      if (stopped) return;
      retry = setTimeout(() => { load(); connect(); }, delayMs);
    };

    const connect = () => {
      source = new EventSource('/api/events');
      source.onmessage = apply;
      source.addEventListener('bye', () => reconnect(3000));
      source.onerror = () => { if (source?.readyState === EventSource.CLOSED) reconnect(5000); };
    };

    load();
    connect();
    return () => { stopped = true; clearTimeout(retry); source?.close(); };
  }, [load]);

  const setCards = useCallback((update: (cards: Card[]) => Card[]) => {
    setBoard((b) => (b ? { ...b, cards: update(b.cards) } : b));
  }, []);

  return { board, error, setError, setCards, reload: load };
}
