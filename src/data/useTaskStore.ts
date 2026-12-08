import { useCallback, useEffect, useRef, useState } from 'react';
import { buildTree, planInsert, planInsertBefore, planInsertChild, planInsertTop, toggleChanges, type DeepParents, type InsertPlan, type RawTask } from '../core/tasks';
import { AuthExpiredError } from '../google/tasksApi';
import { planMove, type DropZone } from '../core/move';
import type { Backend } from './backend';
import type { DeepStore } from './deepStore';

/**
 * Task state with optimistic updates. Every change shows at once, then goes
 * to the backend through one queue, in order. If the backend refuses, the
 * list reloads from the backend and a gentle message explains why.
 */
export function useTaskStore(backend: Backend | null, deepStore: DeepStore, onAuthExpired: () => void) {
  const [raw, setRawState] = useState<RawTask[] | null>(null);
  const [deep, setDeepState] = useState<DeepParents>({});
  const [error, setError] = useState<string | null>(null);

  const rawRef = useRef<RawTask[] | null>(null);
  const deepRef = useRef(deep);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const pending = useRef(0);
  /** Bumped on every local change, so a slow poll can't overwrite newer edits. */
  const version = useRef(0);
  /** New tasks still being typed: shown locally, sent to the backend only once named. */
  const drafts = useRef(new Map<string, InsertPlan>());
  /** Temporary ids of tasks being created, mapped to Google's ids once known. */
  const realId = useRef(new Map<string, string>());
  /** Callbacks waiting for a new task's real id. */
  const waiting = useRef(new Map<string, (id: string) => void>());

  const setRaw = (next: RawTask[]) => { rawRef.current = next; setRawState(next); };
  /** Updates the deep-parent map and saves only the entries that changed. */
  const setDeep = (next: DeepParents) => {
    const prev = deepRef.current;
    deepRef.current = next;
    setDeepState(next);
    const keys = new Set([...Object.keys(prev), ...Object.keys(next)]);
    for (const k of keys) {
      // Unsaved new tasks only get stored once Google gives them a real id.
      const unsaved = k.startsWith('draft-') || next[k]?.startsWith('draft-');
      if (prev[k] !== next[k] && !unsaved) {
        deepStore.set(k, next[k] ?? null).catch(() => setError("Nesting couldn't be saved. Please try again."));
      }
    }
  };
  const resolve = (id: string) => realId.current.get(id) ?? id;

  const reload = useCallback(async () => {
    if (!backend) return;
    const v = version.current;
    try {
      const fresh = await backend.list();
      if (v === version.current && pending.current === 0) {
        const keepDrafts = (rawRef.current ?? []).filter((t) => drafts.current.has(t.id));
        setRaw([...fresh, ...keepDrafts]);
      }
    } catch (e) {
      if (e instanceof AuthExpiredError) onAuthExpired();
      else setError(e instanceof Error ? e.message : 'Could not load tasks');
    }
  }, [backend, onAuthExpired]);

  useEffect(() => {
    let live = true;
    deepStore.load()
      .then((d) => { if (live) { deepRef.current = d; setDeepState(d); } })
      .catch(() => setError("Nesting couldn't be loaded, so deeper tasks show one level up."));
    return () => { live = false; };
  }, [deepStore]);

  useEffect(() => {
    rawRef.current = null; setRawState(null);
    drafts.current.clear(); realId.current.clear();
    reload();
  }, [reload]);

  /** Runs `job` after earlier jobs; on failure, says so and reloads. */
  const enqueue = (job: () => Promise<void>) => {
    if (!backend) return;
    version.current++;
    pending.current++;
    queue.current = queue.current
      .then(job)
      .catch((e) => {
        if (e instanceof AuthExpiredError) { onAuthExpired(); return; }
        setError("That change didn't reach Google, so the list was refreshed.");
        version.current++;
      })
      .finally(() => {
        pending.current--;
        if (pending.current === 0) reload();
      });
  };

  const toggle = useCallback((id: string) => {
    const cur = rawRef.current;
    if (!cur || drafts.current.has(id)) return;
    const changes = toggleChanges(cur, deepRef.current, id);
    if (!changes.length) return;
    const byId = new Map(changes.map((c) => [c.id, c.status]));
    setRaw(cur.map((t) => (byId.has(t.id) ? { ...t, status: byId.get(t.id)! } : t)));
    setError(null);
    enqueue(async () => {
      for (const c of changes) await backend!.patch(resolve(c.id), { status: c.status });
    });
  }, [backend]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Adds an unnamed task right below `afterId` (same level), or at the end. Returns its id. */
  const createDraft = useCallback((afterId?: string, initialTitle = '', due?: string, where: 'after' | 'child' | 'top' | 'before' = 'after'): string | null => {
    const cur = rawRef.current;
    if (!cur) return null;
    const plan = where === 'top' ? planInsertTop(cur, deepRef.current)
      : where === 'child' && afterId ? planInsertChild(cur, deepRef.current, afterId)
      : where === 'before' && afterId ? planInsertBefore(cur, deepRef.current, afterId)
      : planInsert(cur, deepRef.current, afterId);
    const id = `draft-${crypto.randomUUID()}`;
    drafts.current.set(id, plan);
    version.current++;
    setRaw([...cur, { id, title: initialTitle, parent: plan.googleParent, position: plan.position, status: 'needsAction', ...(due && { due: `${due}T00:00:00.000Z` }) }]);
    if (plan.deepParent) setDeep({ ...deepRef.current, [id]: plan.deepParent });
    return id;
  }, []);

  const dropDraft = (id: string) => {
    drafts.current.delete(id);
    version.current++;
    setRaw((rawRef.current ?? []).filter((t) => t.id !== id));
    if (deepRef.current[id]) {
      const { [id]: _, ...rest } = deepRef.current;
      setDeep(rest);
    }
  };

  /** Saves a title. An unnamed new task is dropped; an emptied title is not saved. */
  const commitTitle = useCallback((id: string, title: string) => {
    const cur = rawRef.current;
    if (!cur) return;
    const name = title.trim();
    const plan = drafts.current.get(id);
    if (plan) {
      if (!name) return dropDraft(id);
      drafts.current.delete(id);
      setRaw(cur.map((t) => (t.id === id ? { ...t, title: name } : t)));
      enqueue(async () => {
        const draftDue = (rawRef.current ?? []).find((t) => t.id === id)?.due;
        const created = await backend!.insert({
          title: name,
          due: draftDue,
          parent: plan.googleParent && resolve(plan.googleParent),
          previous: plan.previous && resolve(plan.previous),
        });
        realId.current.set(id, created.id);
        waiting.current.get(id)?.(created.id);
        waiting.current.delete(id);
        // Swap the temporary id for Google's id everywhere.
        setRaw((rawRef.current ?? []).map((t) => (t.id === id ? { ...created, title: t.title } : t.parent === id ? { ...t, parent: created.id } : t)));
        const d = deepRef.current;
        if (d[id] || Object.values(d).includes(id)) {
          const next: DeepParents = {};
          for (const [k, v] of Object.entries(d)) next[k === id ? created.id : k] = v === id ? created.id : v;
          setDeep(next);
        }
      });
      return;
    }
    const before = cur.find((t) => t.id === id);
    if (!name || !before || before.title === name) return;
    setRaw(cur.map((t) => (t.id === id ? { ...t, title: name } : t)));
    enqueue(async () => { await backend!.patch(resolve(id), { title: name }); });
  }, [backend]); // eslint-disable-line react-hooks/exhaustive-deps

  const cancelEdit = useCallback((id: string) => { if (drafts.current.has(id)) dropDraft(id); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  /** Saves a task's details or due date (YYYY-MM-DD, or null to clear). */
  const edit = useCallback((id: string, patch: { notes?: string; due?: string | null }) => {
    const cur = rawRef.current;
    if (!cur || drafts.current.has(id)) return;
    const due = patch.due === undefined ? undefined : patch.due ? `${patch.due}T00:00:00.000Z` : null;
    setRaw(cur.map((t) => {
      if (t.id !== id) return t;
      const next = { ...t };
      if (patch.notes !== undefined) next.notes = patch.notes;
      if (due !== undefined) { if (due) next.due = due; else delete next.due; }
      return next;
    }));
    const body: { notes?: string; due?: string | null } = {};
    if (patch.notes !== undefined) body.notes = patch.notes;
    if (due !== undefined) body.due = due;
    enqueue(async () => { await backend!.patch(resolve(id), body); });
  }, [backend]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Deletes a task and everything nested in it. */
  const remove = useCallback((id: string) => {
    const cur = rawRef.current;
    if (!cur) return;
    if (drafts.current.has(id)) return dropDraft(id);
    const ids: string[] = [];
    const find = (nodes: ReturnType<typeof buildTree>): boolean => nodes.some((n) => {
      if (n.id === id) { const walk = (x: typeof n) => { ids.push(x.id); x.children.forEach(walk); }; walk(n); return true; }
      return find(n.children);
    });
    find(buildTree(cur, deepRef.current));
    if (!ids.length) return;
    const gone = new Set(ids);
    setRaw(cur.filter((t) => !gone.has(t.id)));
    const d = { ...deepRef.current };
    let changed = false;
    for (const k of Object.keys(d)) if (gone.has(k)) { delete d[k]; changed = true; }
    if (changed) setDeep(d);
    setError(null);
    // Deepest first, so Google never deletes a parent while its subtasks are still being sent.
    enqueue(async () => { for (const x of [...ids].reverse()) await backend!.remove(resolve(x)); });
  }, [backend]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Moves or nests a task where it was dropped. Returns false if the drop isn't allowed. */
  const move = useCallback((dragId: string, targetId: string, zone: DropZone): boolean => {
    const cur = rawRef.current;
    if (!cur || drafts.current.size) return false;
    const plan = planMove(cur, deepRef.current, dragId, targetId, zone);
    if (!plan) return false;
    setRaw(plan.raw);
    if (Object.keys(plan.deep).length) {
      const next = { ...deepRef.current };
      for (const [k, v] of Object.entries(plan.deep)) { if (v) next[k] = v; else delete next[k]; }
      setDeep(next);
    }
    setError(null);
    enqueue(async () => {
      for (const m of plan.moves) {
        await backend!.move(resolve(m.id), { parent: m.parent && resolve(m.parent), previous: m.previous && resolve(m.previous) });
      }
    });
    return true;
  }, [backend]); // eslint-disable-line react-hooks/exhaustive-deps

  /** For polling: reload unless local changes are still on their way. */
  const refresh = useCallback(() => {
    if (pending.current === 0 && drafts.current.size === 0) reload();
  }, [reload]);

  const isDraft = useCallback((id: string) => drafts.current.has(id), []);

  /** Calls `fn` with the task's real id once Google has created it (right away if it exists). */
  const whenCreated = useCallback((id: string, fn: (realId: string) => void) => {
    if (!id.startsWith('draft-')) return fn(id);
    const known = realId.current.get(id);
    if (known) return fn(known);
    waiting.current.set(id, fn);
  }, []);

  return { raw, deep, error, clearError: () => setError(null), toggle, move, edit, remove, createDraft, commitTitle, cancelEdit, refresh, isDraft, whenCreated };
}
