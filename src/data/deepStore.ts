import type { DeepParents } from '../core/tasks';

/**
 * CloudNein-only data: true parents for nesting deeper than Google allows.
 * Saved in this browser for now. Milestone 2's server step moves this to the
 * CloudNein database so it follows the user across devices.
 */
export interface DeepStore {
  load(): DeepParents;
  save(map: DeepParents): void;
}

export function localDeepStore(key: string, seed: DeepParents = {}): DeepStore {
  return {
    load() {
      try {
        const v = localStorage.getItem(key);
        return v ? (JSON.parse(v) as DeepParents) : { ...seed };
      } catch {
        return { ...seed };
      }
    },
    save(map) {
      try { localStorage.setItem(key, JSON.stringify(map)); } catch { /* storage full or blocked */ }
    },
  };
}
