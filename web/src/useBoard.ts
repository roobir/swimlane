// Board state: loads /api/board, then applies live changes from the SSE stream
// (/api/events). Local optimistic updates go through setCards and are corrected by the
// server's event a moment later. The board is loaded again whenever the stream (re)connects:
// events are not replayed, so changes made while the network was away would be missed.
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api';
import type { BoardData, Card } from './types';

export function useBoard() {
  const [board, setBoard] = useState<BoardData | null>(null);
  const [error, setError] = useState('');

  const loadError = useRef(''); // cleared by the next good load; other errors stay until dismissed

  const load = useCallback(async () => {
    try {
      setBoard(await api<BoardData>('/api/board'));
      setError((shown) => (shown === loadError.current ? '' : shown));
    } catch (e) {
      loadError.current = (e as Error).message;
      setError(loadError.current);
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
      source.onopen = () => { load(); };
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
