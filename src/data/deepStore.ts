import type { SupabaseClient } from '@supabase/supabase-js';
import type { DeepParents } from '../core/tasks';

/**
 * CloudNein-only data: true parents for nesting deeper than Google allows.
 * In the CloudNein database when signed in through Supabase, so it follows the
 * user across devices; in this browser otherwise.
 */
export interface DeepStore {
  load(): Promise<DeepParents>;
  /** Sets a task's true parent; null removes the entry. */
  set(taskId: string, parentId: string | null): Promise<void>;
}

export function localDeepStore(key: string, seed: DeepParents = {}): DeepStore {
  const read = (): DeepParents => {
    try {
      const v = localStorage.getItem(key);
      return v ? (JSON.parse(v) as DeepParents) : { ...seed };
    } catch {
      return { ...seed };
    }
  };
  return {
    async load() { return read(); },
    async set(taskId, parentId) {
      const map = read();
      if (parentId) map[taskId] = parentId; else delete map[taskId];
      try { localStorage.setItem(key, JSON.stringify(map)); } catch { /* storage full or blocked */ }
    },
  };
}

export function supabaseDeepStore(sb: SupabaseClient): DeepStore {
  return {
    async load() {
      const { data, error } = await sb.from('deep_parents').select('task_id, parent_id');
      if (error) throw error;
      return Object.fromEntries((data ?? []).map((r) => [r.task_id, r.parent_id]));
    },
    async set(taskId, parentId) {
      const { error } = parentId
        ? await sb.from('deep_parents').upsert({ task_id: taskId, parent_id: parentId, updated_at: new Date().toISOString() })
        : await sb.from('deep_parents').delete().eq('task_id', taskId);
      if (error) throw error;
    },
  };
}
