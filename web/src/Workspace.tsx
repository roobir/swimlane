// Signed-in workspace: top bar (grouping toggle, MCP pause switch, tokens, privacy,
// sign-out) and the board. Errors from any action show in a dismissible banner.
import { useCallback, useEffect, useState } from 'react';
import { api } from './api';
import { Board } from './components/Board';
import { CardEditor } from './components/CardEditor';
import { PrivacyModal } from './components/PrivacyModal';
import { TokensPanel } from './components/TokensPanel';
import { Button, Icon } from './components/ui';
import type { Card, Me, Stage } from './types';
import { useBoard } from './useBoard';
import { NEXT_THEME, THEME_LABEL, applyTheme } from './theme';

type Dialog = { kind: 'edit'; card: Card } | { kind: 'new'; stage: Stage } | { kind: 'privacy' } | { kind: 'tokens' } | null;

export function Workspace({ me: initialMe, mcpUrl }: { me: Me; mcpUrl: string }) {
  const { board, error, setError, setCards, reload } = useBoard();
  const [me, setMe] = useState<Me | null>(initialMe);
  const [group, setGroup] = useState<'stage' | 'engineer'>(() => (localStorage.getItem('swimlane.group') === 'engineer' ? 'engineer' : 'stage'));
  const [dialog, setDialog] = useState<Dialog>(null);
  const onError = useCallback((m: string) => setError(m), [setError]);

  useEffect(() => { localStorage.setItem('swimlane.group', group); }, [group]);

  const cycleTheme = async () => {
    if (!me) return;
    const theme = NEXT_THEME[me.theme];
    applyTheme(theme);
    setMe({ ...me, theme });
    try { await api('/api/me', { method: 'PATCH', body: { theme } }); } catch (e) { onError((e as Error).message); }
  };

  const toggleDensity = async () => {
    if (!me) return;
    const density = me.density === 'compact' ? 'standard' : 'compact';
    setMe({ ...me, density });
    try { await api('/api/me', { method: 'PATCH', body: { density } }); } catch (e) { onError((e as Error).message); }
  };

  const togglePause = async () => {
    if (!me) return;
    try { setMe((await api<{ user: Me }>('/api/me', { method: 'PATCH', body: { sync_paused: !me.sync_paused } })).user); } catch (e) { onError((e as Error).message); }
  };

  return (
    <div className="flex h-full flex-col">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2.5">
        <div className="flex items-center gap-3">
          <img src="/favicon.svg" alt="" className="h-7 w-7" />
          <h1 className="text-base font-semibold tracking-tight">Swimlane</h1>
          <div role="radiogroup" aria-label="Group cards" className="ml-2 flex rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5 text-sm">
            {(['stage', 'engineer'] as const).map((g) => (
              <button key={g} role="radio" aria-checked={group === g} onClick={() => setGroup(g)}
                className={`rounded-md px-3 py-1 ${group === g ? 'bg-white dark:bg-slate-900 font-medium shadow-sm' : 'text-slate-600 dark:text-slate-400'}`}>By {g}</button>
            ))}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {me && (
            <Button onClick={togglePause} title="When paused, Claude's board updates are accepted but nothing is stored"
              className={me.sync_paused ? '!bg-amber-100 dark:!bg-amber-900/60 !text-amber-900 dark:!text-amber-200 !ring-amber-300 dark:!ring-amber-700' : ''}>
              <Icon name={me.sync_paused ? 'play' : 'pause'} />{me.sync_paused ? 'MCP sync paused — resume' : 'Pause MCP sync'}
            </Button>
          )}
          {me && <Button onClick={cycleTheme} title={`${THEME_LABEL[me.theme]} — click to change`} aria-label={THEME_LABEL[me.theme]}><Icon name={me.theme === 'dark' ? 'moon' : me.theme === 'light' ? 'sun' : 'monitor'} /></Button>}
          {me && <Button onClick={toggleDensity} title={`Cards: ${me.density} — click to change`} aria-label={`Cards: ${me.density}`}><Icon name={me.density === 'compact' ? 'rows' : 'cards'} /></Button>}
          <Button onClick={() => setDialog({ kind: 'tokens' })}><Icon name="key" />Tokens</Button>
          <Button onClick={() => setDialog({ kind: 'privacy' })}><Icon name="shield" />How this protects your privacy</Button>
          {me && <span className="px-1 text-sm text-slate-600 dark:text-slate-400">{me.display_name}</span>}
          <button onClick={() => api('/auth/logout', { method: 'POST', body: {} }).finally(() => { window.location.href = '/'; })}
            className="text-sm text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-100">Sign out</button>
        </div>
      </header>
      {error && (
        <div role="alert" className="flex items-center justify-between bg-rose-50 dark:bg-rose-950/60 px-4 py-2 text-sm text-rose-800 dark:text-rose-200">
          <span>{error}</span><button onClick={() => setError('')} aria-label="Dismiss"><Icon name="x" /></button>
        </div>
      )}
      <main className="min-h-0 flex-1">
        {board ? (
          <Board board={board} group={group} density={me?.density ?? 'standard'} setCards={setCards} onError={onError} reload={reload}
            onOpen={(card) => setDialog({ kind: 'edit', card })} onAdd={(stage) => setDialog({ kind: 'new', stage })} />
        ) : <p className="p-6 text-sm text-slate-500 dark:text-slate-400">Loading board…</p>}
      </main>
      {dialog?.kind === 'edit' && board && <CardEditor card={dialog.card} stages={board.stages} onClose={() => setDialog(null)} onError={onError} />}
      {dialog?.kind === 'new' && board && <CardEditor newStage={dialog.stage} stages={board.stages} onClose={() => setDialog(null)} onError={onError} />}
      {dialog?.kind === 'privacy' && <PrivacyModal onClose={() => setDialog(null)} />}
      {dialog?.kind === 'tokens' && <TokensPanel mcpUrl={mcpUrl} onClose={() => setDialog(null)} onError={onError} />}
    </div>
  );
}
