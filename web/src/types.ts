// Shared types and stage metadata for the web UI (mirrors the server's public shapes).

export type Stage = 'backlog' | 'exploring' | 'building' | 'testing' | 'blocked' | 'done';

export interface Card {
  id: string;
  owner_id: string;
  owner_name: string;
  origin: 'team' | 'ambient';
  workstream_key: string | null;
  stage: Stage;
  title: string;
  summary: string;
  blocker_note: string | null;
  timebox_date: string | null;
  expected_output: 'poc' | 'adr' | 'spike' | 'feasibility' | null;
  outcome: string | null;
  pinned: boolean;
  rank: string;
  updated_at: string;
  expires_at: string | null;
}

export interface Person { id: string; display_name: string }

export interface BoardData {
  me: string;
  stages: Stage[];
  wip_limits: Partial<Record<Stage, number>>;
  stale_days: number;
  users: Person[];
  cards: Card[];
}

export type Density = 'standard' | 'compact';

export interface Me { id: string; display_name: string; sync_paused: boolean; theme: 'system' | 'light' | 'dark'; density: Density }

export const STAGE_META: Record<Stage, { label: string; dot: string; chip: string; ring: string }> = {
  backlog: { label: 'Backlog', dot: 'bg-slate-400', chip: 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300', ring: 'border-l-slate-300 dark:border-l-slate-600' },
  exploring: { label: 'Exploring', dot: 'bg-sky-500', chip: 'bg-sky-50 dark:bg-sky-950/60 text-sky-800 dark:text-sky-200', ring: 'border-l-sky-400 dark:border-l-sky-500' },
  building: { label: 'Building', dot: 'bg-violet-500', chip: 'bg-violet-50 dark:bg-violet-950/60 text-violet-800 dark:text-violet-200', ring: 'border-l-violet-400 dark:border-l-violet-500' },
  testing: { label: 'Testing', dot: 'bg-amber-500', chip: 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-200', ring: 'border-l-amber-400 dark:border-l-amber-500' },
  blocked: { label: 'Blocked', dot: 'bg-rose-500', chip: 'bg-rose-50 dark:bg-rose-950/60 text-rose-800 dark:text-rose-200', ring: 'border-l-rose-400 dark:border-l-rose-500' },
  done: { label: 'Done', dot: 'bg-emerald-500', chip: 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200', ring: 'border-l-emerald-400 dark:border-l-emerald-500' },
};

export const OUTPUT_LABEL = { poc: 'PoC', adr: 'ADR', spike: 'Spike', feasibility: 'Feasibility' } as const;

export const byRank = (a: Card, b: Card) => (a.rank < b.rank ? -1 : a.rank > b.rank ? 1 : 0);
