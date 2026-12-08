import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { buildTree, completion, openOnly, type TaskNode } from './core/tasks';
import { demoDeepParents, demoExtras, demoTasks } from './core/demo';
import { familyOf } from './core/extras';
import { localExtrasStore, supabaseExtrasStore } from './data/extrasStore';
import { useExtras } from './data/useExtras';
import type { InfoActions } from './ui/InfoPanel';
import { CLIENT_ID, signIn, signOut } from './google/auth';
import { DemoBackend, GoogleBackend } from './data/backend';
import { localDeepStore, supabaseDeepStore } from './data/deepStore';
import { SupabaseBackend } from './data/supabaseBackend';
import { saveGoogleToken, signInWithGoogle, supabase } from './supabase/client';
import type { Session } from '@supabase/supabase-js';
import { useTaskStore } from './data/useTaskStore';
import { Column } from './ui/Column';
import { canDrop, type DropZone } from './core/move';
import { currentDrag } from './ui/TaskRow';
import { localListStore, supabaseListStore } from './data/listStore';
import { useLists } from './data/useLists';
import type { ListKey } from './core/lists';
import type { RowActions } from './ui/TaskRow';

const POLL_MS = 10_000;
/** How long a ticked task stays in the Master List before it is gone. */
const FADE_MS = 3_000;
const LISTS = ['Today', 'This Week', 'Master List'] as const;
const MASTER = 2;
type ColumnKey = ListKey | 'master';
const KEYS: ColumnKey[] = ['today', 'week', 'master'];

const demoBackend = new DemoBackend(demoTasks);

/**
 * cloud: Supabase holds the Google tokens and the CloudNein data (the real setup).
 * browser: Google token in the browser, CloudNein data in this browser (no Supabase yet).
 * demo: sample tasks, nothing leaves the page.
 */
const MODE = supabase ? 'cloud' : CLIENT_ID ? 'browser' : 'demo';

export function App() {
  const [token, setToken] = useState<string | null>(null);
  const [signInError, setSignInError] = useState<string | null>(null);
  const [focus, setFocus] = useState<number | null>(null);
  const [selectedId, setSelectedId] = useState<string>();
  /** `${list}:${taskId}` of the title being edited (a task can show in several lists). */
  const [editingKey, setEditingKey] = useState<string>();
  /** The list typing adds to: the last one clicked. */
  const [activeList, setActiveList] = useState<ColumnKey>('master');
  const [listError, setListError] = useState<string | null>(null);
  const [fading, setFading] = useState<ReadonlyMap<string, 'shown' | 'leaving'>>(new Map());

  const [session, setSession] = useState<Session | null>(null);
  const [authReady, setAuthReady] = useState(MODE !== 'cloud');

  // Cloud mode: follow the Supabase session; right after Google sign-in, hand
  // the Google refresh token to the server before loading any tasks.
  useEffect(() => {
    if (!supabase) return;
    // Google's refresh token arrives once, in the session right after sign-in.
    // Save it on the server BEFORE the app may load tasks, or the first load
    // finds no Google access and reads as signed out.
    let savedFor: string | null = null;
    const accept = async (s: Session | null) => {
      if (s?.provider_refresh_token && savedFor !== s.provider_refresh_token) {
        savedFor = s.provider_refresh_token;
        try {
          await saveGoogleToken(s.provider_refresh_token);
        } catch {
          setSignInError("Couldn't connect Google Tasks. Please try again.");
          await supabase!.auth.signOut();
          return;
        }
      }
      setSession(s);
      setAuthReady(true);
    };
    const { data } = supabase.auth.onAuthStateChange((_event, s) => {
      // Run outside the auth callback: Supabase warns against awaiting its calls inside it.
      setTimeout(() => accept(s), 0);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  const userId = session?.user.id;
  const backend = useMemo(() => {
    if (MODE === 'cloud') return userId ? new SupabaseBackend(supabase!) : null;
    if (MODE === 'browser') return token ? new GoogleBackend(token) : null;
    return demoBackend;
  }, [token, userId]);
  const deepStore = useMemo(() => {
    if (MODE === 'cloud') return supabaseDeepStore(supabase!);
    if (MODE === 'browser') return localDeepStore('cloudnein.deepParents');
    return localDeepStore('cloudnein.demo.deepParents', demoDeepParents);
  }, [userId]); // eslint-disable-line react-hooks/exhaustive-deps
  const listStore = useMemo(() => {
    if (MODE === 'cloud') return supabaseListStore(supabase!);
    if (MODE === 'browser') return localListStore('cloudnein.listEntries');
    return localListStore('cloudnein.demo.listEntries');
  }, [userId]); // eslint-disable-line react-hooks/exhaustive-deps
  const extrasStore = useMemo(() => {
    if (MODE === 'cloud') return supabaseExtrasStore(supabase!, userId ?? '');
    if (MODE === 'browser') return localExtrasStore('cloudnein.extras');
    return localExtrasStore('cloudnein.demo.extras', demoExtras);
  }, [userId]);
  const onAuthExpired = useCallback(() => {
    if (MODE === 'cloud') {
      setSignInError('Please sign in with Google again.');
      supabase!.auth.signOut();
    } else {
      setToken(null);
    }
  }, []);
  const store = useTaskStore(backend, deepStore, onAuthExpired);

  // Pull from Google every 10 s while visible, and when the window regains focus.
  useEffect(() => {
    if (!backend) return;
    const tick = () => { if (document.visibilityState === 'visible') store.refresh(); };
    const id = window.setInterval(tick, POLL_MS);
    window.addEventListener('focus', tick);
    return () => { window.clearInterval(id); window.removeEventListener('focus', tick); };
  }, [backend, store.refresh]); // eslint-disable-line react-hooks/exhaustive-deps

  const tree = useMemo(() => (store.raw ? buildTree(store.raw, store.deep) : []), [store.raw, store.deep]);
  const keep = useMemo(() => new Set(fading.keys()), [fading]);
  const leaving = useMemo(() => new Set([...fading].filter(([, s]) => s === 'leaving').map(([id]) => id)), [fading]);
  const master = useMemo(() => openOnly(tree, keep), [tree, keep]);
  const lists = useLists(tree, !!store.raw, listStore, setListError);
  const masterProgress = tree.length ? Math.round((tree.reduce((s, n) => s + completion(n), 0) / tree.length) * 100) : 0;

  // Ticked tasks stay a moment, fade, then leave the Master List.
  const timers = useRef<number[]>([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  const fadeOut = (ids: string[]) => {
    setFading((m) => new Map([...m, ...ids.map((id) => [id, 'shown'] as const)]));
    timers.current.push(window.setTimeout(() => setFading((m) => new Map([...m].map(([k, v]) => [k, ids.includes(k) ? 'leaving' : v]))), FADE_MS - 600));
    timers.current.push(window.setTimeout(() => setFading((m) => new Map([...m].filter(([k]) => !ids.includes(k)))), FADE_MS));
  };

  const toggle = (id: string) => {
    const before = new Map((store.raw ?? []).map((t) => [t.id, t.status]));
    store.toggle(id);
    // Work out which tasks just became done, from the tree as it was.
    const flat: TaskNode[] = [];
    const walk = (n: TaskNode) => { flat.push(n); n.children.forEach(walk); };
    tree.forEach(walk);
    const target = flat.find((n) => n.id === id);
    if (target && !target.done) {
      const ids: string[] = [];
      const collect = (n: TaskNode) => { ids.push(n.id); n.children.forEach(collect); };
      collect(target);
      fadeOut(ids.filter((x) => before.get(x) !== undefined));
    }
  };

  /**
   * Starts a new task in a list, right below `afterId` at the same level, or at the
   * end. In Today or This Week it also joins that list (unless it sits inside a
   * parent already in the list, which brings it along).
   */
  const startNew = (list: ColumnKey, afterId?: string, initial = '') => {
    const view = list === 'today' ? lists.today : list === 'week' ? lists.week : null;
    const id = store.createDraft(afterId, initial);
    if (!id) return;
    if (view && (!afterId || view.roots.has(afterId))) {
      lists.add(id, list as ListKey); // shows it while typing; saved once Google gives it an id
      store.whenCreated(id, (real) => lists.add(real, list as ListKey));
    }
    setSelectedId(id);
    setEditingKey(`${list}:${id}`);
  };

  const editingId = editingKey?.slice(editingKey.indexOf(':') + 1);
  const baseActions = {
    selectedId, editingKey, leaving, isDraft: store.isDraft,
    onSelect: (node: TaskNode) => setSelectedId(node.id),
    onToggle: toggle,
    onCommit: (id: string, title: string) => { store.commitTitle(id, title); setEditingKey(undefined); },
    onCancel: (id: string) => { store.cancelEdit(id); setEditingKey(undefined); },
  };
  const nodeById = useMemo(() => {
    const m = new Map<string, TaskNode>();
    const walk = (n: TaskNode) => { m.set(n.id, n); n.children.forEach(walk); };
    tree.forEach(walk);
    return m;
  }, [tree]);

  /**
   * What a drop within the same list does. Nesting (inside) and moving among
   * real siblings change the task structure. In Today and This Week, moving
   * top-level tasks of the list saves your own order instead.
   */
  const dropPlan = (list: ColumnKey, target: TaskNode, zone: DropZone): (() => void) | null => {
    const d = currentDrag;
    if (!d || d.list !== list || d.id === target.id || store.isDraft(target.id)) return null;
    if (!canDrop(tree, d.id, target.id)) return null;
    const view = list === 'today' ? lists.today : list === 'week' ? lists.week : null;
    if (zone === 'inside' || !view) return () => store.move(d.id, target.id, zone);
    const group = view.groups.find((g) => g.tasks.some((t) => t.id === target.id));
    if (view.roots.has(d.id) && group?.tasks.some((t) => t.id === d.id)) {
      const ids = group.tasks.map((t) => t.id).filter((id) => id !== d.id);
      ids.splice(ids.indexOf(target.id) + (zone === 'after' ? 1 : 0), 0, d.id);
      return () => lists.reorder(list as ListKey, ids);
    }
    const drag = nodeById.get(d.id);
    if (drag && !view.roots.has(d.id) && !view.roots.has(target.id) && drag.parentId === target.parentId) {
      return () => store.move(d.id, target.id, zone);
    }
    return null;
  };

  const ex = useExtras(extrasStore, setListError);
  const info: InfoActions = {
    extras: (id) => ex.extras[id] ?? {},
    familyOf: (id) => familyOf(id, (x) => nodeById.get(x)?.parentId, ex.extras),
    imageUrls: ex.urls,
    onOpen: ex.loadImages,
    onNotes: (id, notes) => store.edit(id, { notes }),
    onDue: (id, due) => store.edit(id, { due }),
    onColor: (id, color) => ex.update(id, (e) => ({ ...e, color })),
    onAddLink: (id, url) => ex.update(id, (e) => ({ ...e, links: [...(e.links ?? []).filter((l) => l.url !== url), { url }] })),
    onRemoveLink: (id, url) => ex.update(id, (e) => ({ ...e, links: (e.links ?? []).filter((l) => l.url !== url) })),
    onAddImages: (id, files) => { ex.addImages(id, files); },
    onRemoveImage: ex.removeImage,
    onAddComment: (id, text) => ex.update(id, (e) => ({ ...e, comments: [...(e.comments ?? []), { id: crypto.randomUUID(), text, at: new Date().toISOString() }] })),
    onRemoveComment: (id, cid) => ex.update(id, (e) => ({ ...e, comments: (e.comments ?? []).filter((c) => c.id !== cid) })),
  };

  const actionsFor = (list: ColumnKey): RowActions => {
    const view = list === 'today' ? lists.today : list === 'week' ? lists.week : null;
    return {
      info,
      dropFor: (target, zone) => (dropPlan(list, target, zone) ? zone : null),
      onDropOn: (target, zone) => dropPlan(list, target, zone)?.(),
      ...baseActions,
      listKey: list,
      // In Master, a ticked task fades out; in Today and This Week it stays, sunk to the bottom.
      leaving: list === 'master' ? leaving : new Set(),
      crumbs: view?.crumbs,
      removable: view?.roots,
      onRemove: view ? (id) => lists.remove(id, list as ListKey) : undefined,
      onStartEdit: (id) => { setSelectedId(id); setEditingKey(`${list}:${id}`); },
      onCommitAndNew: (id, title) => {
        const keepGoing = title.trim() !== '';
        store.commitTitle(id, title);
        setEditingKey(undefined);
        if (keepGoing) startNew(list, id);
      },
    };
  };

  // cmd+N (or cmd+Enter, which browsers leave alone) adds below the selected task.
  // Typing anywhere starts a new task at the bottom of the Master List.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (editingKey || el.closest('input, textarea, [contenteditable="true"]')) return;
      const mod = e.metaKey || e.ctrlKey;
      if (mod && (e.key.toLowerCase() === 'n' || e.key === 'Enter')) {
        e.preventDefault();
        startNew(activeList, selectedId);
      } else if (!mod && !e.altKey && e.key.length === 1 && e.key !== ' ') {
        e.preventDefault();
        startNew(activeList, undefined, e.key);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (!authReady) return <main className="signin" aria-busy="true" />;
  if ((MODE === 'cloud' && !session) || (MODE === 'browser' && !token)) {
    const go = MODE === 'cloud'
      ? () => signInWithGoogle().then(({ error }) => { if (error) setSignInError(error.message); })
      : () => signIn().then(setToken).catch((e) => setSignInError(e.message));
    return (
      <main className="signin">
        <h1>CloudNein ToDo</h1>
        <p>Sign in with Google to see your tasks.</p>
        <button className="signin-btn" onClick={go}>
          Sign in with Google
        </button>
        {signInError && <p className="error" role="alert">{signInError}</p>}
      </main>
    );
  }

  const slots = [0, 1, 2];
  if (focus !== null) {
    const rest = slots.filter((s) => s !== focus);
    slots[focus] = 1; slots[rest[0]] = 0; slots[rest[1]] = 2;
  }
  const col = (i: number) => ({
    slot: slots[i],
    focused: focus === i,
    blurred: focus !== null && focus !== i,
    onHeaderClick: () => setFocus((f) => (f === i ? null : i)),
    actions: actionsFor(KEYS[i]),
    revealId: editingKey?.startsWith(`${KEYS[i]}:`) ? editingId : undefined,
    onNewTask: () => startNew(KEYS[i]),
    onActivate: () => setActiveList(KEYS[i]),
  });

  return (
    <main className="board">
      <Column name={LISTS[0]} groups={lists.today.groups} progress={lists.today.progress} {...col(0)}
        onDropTask={(id) => lists.add(id, 'today')} emptyText="Drag tasks here, or give them today's date." />
      <Column name={LISTS[1]} groups={lists.week.groups} progress={lists.week.progress} {...col(1)}
        onDropTask={(id) => lists.add(id, 'week')} emptyText="Drag tasks here, or give them a date this week." />
      <Column name={LISTS[MASTER]} groups={[{ key: 'all', tasks: master }]} progress={masterProgress} {...col(MASTER)}
        emptyText={store.raw ? 'No open tasks.' : 'Loading…'} />
      <div className="status" aria-live="polite">
        {MODE === 'demo' && <span>Demo data</span>}
        {store.error && <button className="error" onClick={store.clearError}>{store.error}</button>}
        {listError && <button className="error" onClick={() => setListError(null)}>{listError}</button>}
        {MODE === 'browser' && token && <button onClick={() => { signOut(token); setToken(null); }}>Sign out</button>}
        {MODE === 'cloud' && session && <button onClick={() => supabase!.auth.signOut()}>Sign out</button>}
      </div>
    </main>
  );
}
