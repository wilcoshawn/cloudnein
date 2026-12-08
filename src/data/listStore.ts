import type { SupabaseClient } from '@supabase/supabase-js';
import type { ListEntry } from '../core/lists';

/** Where Today / This Week membership is saved. */
export interface ListStore {
  /** Entries from the last two weeks (older ones no longer matter). */
  load(): Promise<ListEntry[]>;
  /** Adds or updates entries (same task, list and period = same entry). */
  save(entries: ListEntry[]): Promise<void>;
}

const keyOf = (e: ListEntry) => `${e.taskId}|${e.list}|${e.period}`;
const twoWeeksAgo = () => {
  const d = new Date(); d.setDate(d.getDate() - 14);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export function localListStore(key: string): ListStore {
  const read = (): ListEntry[] => {
    try { return JSON.parse(localStorage.getItem(key) ?? '[]') as ListEntry[]; } catch { return []; }
  };
  return {
    async load() {
      const cutoff = twoWeeksAgo();
      return read().filter((e) => e.period >= cutoff);
    },
    async save(entries) {
      const map = new Map(read().map((e) => [keyOf(e), e]));
      for (const e of entries) map.set(keyOf(e), e);
      const cutoff = twoWeeksAgo();
      try { localStorage.setItem(key, JSON.stringify([...map.values()].filter((e) => e.period >= cutoff))); } catch { /* storage full */ }
    },
  };
}

export function supabaseListStore(sb: SupabaseClient): ListStore {
  return {
    async load() {
      const { data, error } = await sb.from('list_entries').select('task_id, list, period, hidden, sort').gte('period', twoWeeksAgo());
      if (error) throw error;
      return (data ?? []).map((r) => ({ taskId: r.task_id, list: r.list, period: r.period, hidden: r.hidden, sort: r.sort ?? undefined }));
    },
    async save(entries) {
      if (!entries.length) return;
      const now = new Date().toISOString();
      const { error } = await sb.from('list_entries').upsert(
        entries.map((e) => ({ task_id: e.taskId, list: e.list, period: e.period, hidden: e.hidden, sort: e.sort ?? null, updated_at: now })),
        { onConflict: 'user_id,task_id,list,period' },
      );
      if (error) throw error;
    },
  };
}

/** Merges new entries into a list, replacing ones for the same task, list and period. */
export function mergeEntries(current: ListEntry[], changes: ListEntry[]): ListEntry[] {
  const map = new Map(current.map((e) => [keyOf(e), e]));
  for (const e of changes) {
    const old = map.get(keyOf(e));
    // Adding a task again keeps the place you gave it.
    map.set(keyOf(e), e.sort === undefined && old?.sort && !e.hidden ? { ...e, sort: old.sort } : e);
  }
  return [...map.values()];
}
