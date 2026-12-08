import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { addEntries, buildListView, carryOver, members, orderEntries, sortKeys, msUntilMidnight, periods, removeEntries, type ListEntry, type ListKey } from '../core/lists';
import type { TaskNode } from '../core/tasks';
import { mergeEntries, type ListStore } from './listStore';

/**
 * Today and This Week: membership entries, the views built from them, and the
 * midnight reset (a timer moves `now` to the new day; old entries stop counting
 * and open tasks from the old Today are carried into This Week).
 */
export function useLists(tree: TaskNode[], treeLoaded: boolean, store: ListStore, onError: (msg: string) => void) {
  const [entries, setEntries] = useState<ListEntry[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const entriesRef = useRef(entries);
  entriesRef.current = entries;

  useEffect(() => {
    let live = true;
    setLoaded(false);
    store.load()
      .then((e) => { if (live) { setEntries(e); setLoaded(true); } })
      .catch(() => { if (live) { setLoaded(true); onError("Today and This Week couldn't be loaded."); } });
    return () => { live = false; };
  }, [store]); // eslint-disable-line react-hooks/exhaustive-deps

  // Midnight: move to the new day. Also re-check when the window comes back
  // (a laptop asleep at midnight misses the timer).
  useEffect(() => {
    const id = window.setTimeout(() => setNow(new Date()), msUntilMidnight(now) + 500);
    const onFocus = () => { if (periods(new Date()).today !== periods(now).today) setNow(new Date()); };
    window.addEventListener('focus', onFocus);
    return () => { window.clearTimeout(id); window.removeEventListener('focus', onFocus); };
  }, [now]);

  const write = useCallback((changes: ListEntry[]) => {
    if (!changes.length) return;
    const merged = mergeEntries(entriesRef.current, changes);
    entriesRef.current = merged;
    setEntries(merged);
    // Save the merged entries (so a re-add keeps its place). Drafts wait for a real id.
    const keys = new Set(changes.map((e) => `${e.taskId}|${e.list}|${e.period}`));
    const saved = merged.filter((e) => keys.has(`${e.taskId}|${e.list}|${e.period}`) && !e.taskId.startsWith('draft-'));
    if (saved.length) store.save(saved).catch(() => onError("That list change couldn't be saved. Please try again."));
  }, [store, onError]);

  // Carry open tasks from an earlier day's Today into This Week, once both have loaded.
  const day = periods(now).today;
  useEffect(() => {
    if (!loaded || !treeLoaded) return;
    write(carryOver(tree, entriesRef.current, now));
  }, [loaded, treeLoaded, day]); // eslint-disable-line react-hooks/exhaustive-deps

  const today = useMemo(() => buildListView(tree, members(tree, entries, 'today', now), 'today', sortKeys(entries, 'today', now)), [tree, entries, now]);
  const week = useMemo(() => buildListView(tree, members(tree, entries, 'week', now), 'week', sortKeys(entries, 'week', now)), [tree, entries, now]);

  const add = useCallback((taskId: string, list: ListKey) => write(addEntries(taskId, list, new Date())), [write]);
  const remove = useCallback((taskId: string, list: ListKey) => write(removeEntries(taskId, list, new Date())), [write]);

  /** Saves a new order for one group of a list (its top-level tasks, in order). */
  const reorder = useCallback((list: ListKey, ids: string[]) => write(orderEntries(ids, list, new Date())), [write]);

  return { today, week, add, remove, reorder, loaded };
}
