import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { buildTree, completedByParent, completion, formatDue, openOnly, type TaskNode } from './core/tasks';
import { demoDeepParents, demoExtras, demoTasks } from './core/demo';
import { familyOf, linkLabel, linksIn } from './core/extras';
import { CalendarIcon, InfoIcon } from './ui/icons';
import { localExtrasStore, supabaseExtrasStore } from './data/extrasStore';
import { useExtras } from './data/useExtras';
import { InfoPanel, type InfoActions } from './ui/InfoPanel';
import { Shortcuts } from './ui/Shortcuts';
import { Settings } from './ui/Settings';
import { FONTS, Profile, WASHES, type Font, type Wash } from './ui/Profile';
import { Dialog, type DialogSpec } from './ui/Dialog';
import { play, playCheck } from './ui/sound';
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
import { periods, type ListKey } from './core/lists';
import type { RowActions } from './ui/TaskRow';

const POLL_MS = 10_000;
/** How long a ticked task stays in the Master List before it is gone. */
const FADE_MS = 3_000;
/** How long Undo is offered after deleting. */
const UNDO_MS = 5_000;
const LISTS = ['Today', 'This Week', 'Master List'] as const;
const MASTER = 2;
type ColumnKey = ListKey | 'master' | 'zoom';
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
  /** A task just added, for its entrance: tilting up at the top, or growing in between. */
  /** A locked parent whose nested tasks are on centre stage, as their own list. */
  const [zoomId, setZoomId] = useState<string | null>(null);
  /** Editing the centre-stage task's details in its header. */
  const [zoomEdit, setZoomEdit] = useState(false);
  useEffect(() => setZoomEdit(false), [zoomId]);
  const [celebrating, setCelebrating] = useState<ColumnKey | null>(null);
  const lastTick = useRef(0);
  const [entering, setEntering] = useState<{ id: string; kind: 'tilt' | 'grow' } | null>(null);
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

  // Deleting waits a few seconds so it can be undone; until then the task is just hidden.
  const [pendingDelete, setPendingDelete] = useState<{ id: string; title: string; timer: number } | null>(null);
  const tree = useMemo(() => {
    if (!store.raw) return [];
    const full = buildTree(store.raw, store.deep);
    if (!pendingDelete) return full;
    // Leave out the branch being deleted, so parents' % and dates update too.
    const gone = new Set<string>();
    const find = (nodes: TaskNode[]) => nodes.forEach((n) => {
      if (n.id === pendingDelete.id) { const walk = (x: TaskNode) => { gone.add(x.id); x.children.forEach(walk); }; walk(n); }
      else find(n.children);
    });
    find(full);
    return buildTree(store.raw.filter((t) => !gone.has(t.id)), store.deep);
  }, [store.raw, store.deep, pendingDelete]);

  const nodeByIdRef = useRef(new Map<string, TaskNode>());
  const closeZoom = () => { play('unfocus'); setZoomId(null); setSelectedId(undefined); setActiveList('master'); };
  const pendingRef = useRef(pendingDelete);
  pendingRef.current = pendingDelete;
  /** Hides a task now and deletes it for real after a few seconds, unless undone. */
  const deleteTask = (id: string) => {
    if (store.isDraft(id)) { store.cancelEdit(id); setEditingKey(undefined); return; }
    const prev = pendingRef.current;
    if (prev) { clearTimeout(prev.timer); store.remove(prev.id); }
    const title = nodeByIdRef.current.get(id)?.title ?? 'Task';
    const timer = window.setTimeout(() => { store.remove(id); setPendingDelete(null); }, UNDO_MS);
    setPendingDelete({ id, title, timer });
    if (selectedId === id) setSelectedId(undefined);
  };
  const undoDelete = () => {
    const p = pendingRef.current;
    if (!p) return;
    clearTimeout(p.timer);
    setPendingDelete(null);
    setSelectedId(p.id);
    play('undo');
  };
  // Leaving the page finishes a waiting delete rather than losing it.
  useEffect(() => {
    const flush = () => { const p = pendingRef.current; if (p) { clearTimeout(p.timer); store.remove(p.id); } };
    window.addEventListener('pagehide', flush);
    return () => window.removeEventListener('pagehide', flush);
  }); 
  const keep = useMemo(() => new Set(fading.keys()), [fading]);
  const leaving = useMemo(() => new Set([...fading].filter(([, s]) => s === 'leaving').map(([id]) => id)), [fading]);
  const master = useMemo(() => openOnly(tree, keep), [tree, keep]);
  /** Settings: show completed tasks under the Master List, grouped by parent. */
  const [showDone, setShowDone] = useState(() => localStorage.getItem('cloudnein.showDone') === '1');
  useEffect(() => { try { localStorage.setItem('cloudnein.showDone', showDone ? '1' : '0'); } catch { /* blocked */ } }, [showDone]);
  const masterGroups = useMemo(() => {
    const open = [{ key: 'all', tasks: master }];
    if (!showDone) return open;
    const done = completedByParent(tree, keep).map((g, i) => ({
      key: `done-${g.parent?.id ?? 'top'}`, label: g.parent?.title, tasks: g.tasks,
      ...(i === 0 ? { heading: 'Completed' } : {}),
    }));
    return [...open, ...done];
  }, [master, tree, keep, showDone]);
  const lists = useLists(tree, !!store.raw, listStore, setListError);
  // The last open task in a list was just ticked off: a little "all done" moment.
  const openCounts = {
    today: lists.today.groups.flatMap((g) => g.tasks).filter((t) => !t.done).length,
    week: lists.week.groups.flatMap((g) => g.tasks).filter((t) => !t.done).length,
    master: tree.filter((t) => !t.done).length,
  };
  const prevCounts = useRef(openCounts);
  useEffect(() => {
    const prev = prevCounts.current;
    prevCounts.current = openCounts;
    if (Date.now() - lastTick.current > 1500) return;
    // Prefer the list in view: centred, then the one last clicked.
    const order = [...new Set([focus !== null ? KEYS[focus] : activeList, activeList, 'today', 'week', 'master'].filter((k) => k !== 'zoom') as ('today'|'week'|'master')[])];
    const done = order.find((k) => prev[k] > 0 && openCounts[k] === 0);
    if (!done) return;
    lastTick.current = 0;
    window.setTimeout(() => play('sigh'), 250);
    setCelebrating(done);
    window.setTimeout(() => setCelebrating((c) => (c === done ? null : c)), 2200);
  }, [openCounts.today, openCounts.week, openCounts.master]); // eslint-disable-line react-hooks/exhaustive-deps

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
    lastTick.current = Date.now();
    const before = new Map((store.raw ?? []).map((t) => [t.id, t.status]));
    store.toggle(id);
    // Work out which tasks just became done, from the tree as it was.
    const flat: TaskNode[] = [];
    const walk = (n: TaskNode) => { flat.push(n); n.children.forEach(walk); };
    tree.forEach(walk);
    const target = flat.find((n) => n.id === id);
    if (target?.done) play('uncheck');
    if (target && !target.done) {
      playCheck();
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
  const startNew = (list: ColumnKey, afterId?: string, initial = '', where: 'after' | 'child' | 'top' | 'before' = 'after') => {
    // A title still being typed is finished first: saved if it has text, dropped if empty,
    // so starting another task never leaves a blank one behind.
    if (editingId) {
      const input = document.querySelector<HTMLInputElement>('.title-input');
      store.commitTitle(editingId, input?.value ?? '');
      setEditingKey(undefined);
    }
    const view = list === 'today' ? lists.today : list === 'week' ? lists.week : null;
    // On a task's own centre stage, new tasks go inside that task.
    if (list === 'zoom' && zoomId && !afterId && where === 'after') {
      const kids = nodeById.get(zoomId)?.children ?? [];
      if (kids.length) afterId = kids.at(-1)!.id; else { afterId = zoomId; where = 'child'; }
    }
    if (list === 'zoom' && zoomId && where === 'top') { afterId = nodeById.get(zoomId)?.children[0]?.id ?? zoomId; where = afterId === zoomId ? 'child' : 'before'; }
    // New tasks in Today are due today; in This Week, due this Sunday.
    const p = periods(new Date());
    const due = list === 'today' ? p.today : list === 'week' ? p.weekEnd : undefined;
    const id = store.createDraft(afterId, initial, due, where);
    if (!id) return;
    // A child is brought along by its parent; anything else joins the list itself.
    if (view && where !== 'child' && (!afterId || where === 'top' || view.roots.has(afterId))) {
      lists.add(id, list as ListKey); // shows it while typing; saved once Google gives it an id
      store.whenCreated(id, (real) => lists.add(real, list as ListKey));
    }
    const pulled = where === 'top' || where === 'before';
    setEntering({ id, kind: pulled ? 'tilt' : 'grow' });
    window.setTimeout(() => setEntering((e) => (e?.id === id ? null : e)), 650);
    play(pulled ? 'addTop' : 'add');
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
  nodeByIdRef.current = nodeById;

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
  useEffect(() => { if (zoomId) ex.loadImages(zoomId); }, [zoomId]); // eslint-disable-line react-hooks/exhaustive-deps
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
    onLock: (id, locked) => (play(locked ? 'lock' : 'unlock'), ex.update(id, (e) => ({ ...e, locked }))),
    onRemoveComment: (id, cid) => ex.update(id, (e) => ({ ...e, comments: (e.comments ?? []).filter((c) => c.id !== cid) })),
  };

  const [dialog, setDialogState] = useState<DialogSpec | null>(null);
  const setDialog = (d: DialogSpec | null) => { if (d) play('alert'); setDialogState(d); };
  const [removingId, setRemovingId] = useState<string>();
  /** Slides the row away, lets the list close up, then deletes (with Undo). */
  const startRemove = (id: string) => {
    play('delete');
    setRemovingId(id);
    window.setTimeout(() => { deleteTask(id); setRemovingId(undefined); }, lessMotion ? 0 : 520);
  };
  /** Every delete comes here: locked tasks are refused, parents are confirmed. */
  const requestDelete = (id: string) => {
    const n = nodeById.get(id);
    if (!n || store.isDraft(id)) return deleteTask(id);
    const inBranch: TaskNode[] = [];
    const walk = (x: TaskNode) => { inBranch.push(x); x.children.forEach(walk); };
    walk(n);
    const locked = inBranch.find((x) => ex.extras[x.id]?.locked);
    if (locked) {
      setDialog({
        title: `“${locked.title}” is locked`,
        body: locked.id === id ? 'Unlock it if you want to delete it.' : `It’s inside “${n.title}”. Unlock it if you want to delete this task.`,
        confirm: 'Unlock', cancel: 'Keep locked',
        action: () => { play('unlock'); ex.update(locked.id, (e) => ({ ...e, locked: false })); },
      });
      return;
    }
    const nested = inBranch.length - 1;
    if (nested) {
      setDialog({
        title: `Delete “${n.title}”?`,
        body: `This also deletes the ${nested} ${nested === 1 ? 'task' : 'tasks'} nested inside it.`,
        confirm: 'Delete', danger: true,
        action: () => startRemove(id),
      });
      return;
    }
    startRemove(id);
  };

  const actionsFor = (list: ColumnKey): RowActions => {
    const view = list === 'today' ? lists.today : list === 'week' ? lists.week : null;
    return {
      info,
      onZoom: (id: string) => { play('focus'); setFocus(null); setSelectedId(undefined); setEditingKey(undefined); setZoomId(id); setActiveList('zoom'); },
      dropFor: (target, zone) => (dropPlan(list, target, zone) ? zone : null),
      onDropOn: (target, zone) => { const go = dropPlan(list, target, zone); if (go) { play(zone === 'inside' ? 'nest' : 'drop'); go(); } },
      enteringId: entering?.id, enteringKind: entering?.kind,
      ...baseActions,
      onDelete: requestDelete,
      removingId,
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

  // Less motion: follows the Mac's setting (in CSS), or can be switched on here.
  const [lessMotion, setLessMotion] = useState(() => localStorage.getItem('cloudnein.lessMotion') === '1');
  useEffect(() => {
    document.documentElement.classList.toggle('reduce-motion', lessMotion);
    try { localStorage.setItem('cloudnein.lessMotion', lessMotion ? '1' : '0'); } catch { /* blocked */ }
  }, [lessMotion]);
  const [showKeys, setShowKeys] = useState(false);
  // Theme: a colour wash for the background and a typeface, remembered in this browser.
  const [wash, setWash] = useState<Wash>(() => (localStorage.getItem('cloudnein.wash') as Wash) in WASHES ? localStorage.getItem('cloudnein.wash') as Wash : 'sand');
  const [font, setFont] = useState<Font>(() => (localStorage.getItem('cloudnein.font') as Font) in FONTS ? localStorage.getItem('cloudnein.font') as Font : 'dm');
  useEffect(() => {
    const root = document.documentElement.style;
    root.setProperty('--bg', WASHES[wash].bg);
    root.setProperty('--font', FONTS[font].stack);
    try { localStorage.setItem('cloudnein.wash', wash); localStorage.setItem('cloudnein.font', font); } catch { /* blocked */ }
  }, [wash, font]);
  // Signed in: the theme is saved to the account, so it follows you to every device.
  // The copy in this browser applies instantly while the account's copy loads.
  const themeSynced = useRef<string | null>(null);
  useEffect(() => {
    if (MODE !== 'cloud' || !userId) return;
    let live = true;
    themeSynced.current = null;
    const pull = () => supabase!.from('user_settings').select('data').maybeSingle().then(({ data }) => {
      if (!live) return;
      const t = (data?.data ?? {}) as { wash?: string; font?: string; showDone?: boolean };
      if (typeof t.showDone === 'boolean') setShowDone(t.showDone);
      if (t.wash && t.wash in WASHES) setWash(t.wash as Wash);
      if (t.font && t.font in FONTS) setFont(t.font as Font);
      themeSynced.current = userId;
    });
    pull();
    // Coming back to the window picks up a change made on another device.
    window.addEventListener('focus', pull);
    return () => { live = false; window.removeEventListener('focus', pull); };
  }, [userId]);
  useEffect(() => {
    if (MODE !== 'cloud' || !userId || themeSynced.current !== userId) return;
    supabase!.from('user_settings')
      .upsert({ user_id: userId, data: { wash, font, showDone, tz: Intl.DateTimeFormat().resolvedOptions().timeZone }, updated_at: new Date().toISOString() })
      .then(({ error }) => { if (error) setListError("Your settings couldn't be saved to your account."); });
  }, [wash, font, showDone, userId]);
  const meta = session?.user.user_metadata as { full_name?: string; name?: string } | undefined;
  const displayName = MODE === 'demo' ? 'Demo' : meta?.full_name || meta?.name || session?.user.email || 'You';
  const [soundOn, setSoundOn] = useState(() => localStorage.getItem('cloudnein.sound') !== '0');
  useEffect(() => {
    document.documentElement.classList.toggle('mute', !soundOn);
    try { localStorage.setItem('cloudnein.sound', soundOn ? '1' : '0'); } catch { /* blocked */ }
  }, [soundOn]);

  /** Rows the user can see in the active list, top to bottom. */
  const visibleRows = () => {
    const sec = document.querySelector(`section[data-key="${activeList}"]`);
    return [...(sec?.querySelectorAll<HTMLElement>('.row[data-id]') ?? [])].filter((r) => !r.closest('.expand:not(.open)'));
  };
  const selectRow = (row?: HTMLElement) => {
    if (!row) return;
    setSelectedId(row.dataset.id);
    row.scrollIntoView({ block: 'nearest', behavior: lessMotion ? 'auto' : 'smooth' });
  };
  /** Tab: nest under the task above. Shift+Tab: move out one level. */
  const indent = (id: string, out: boolean) => {
    const node = nodeById.get(id);
    if (!node) return;
    if (out) { if (node.parentId) store.move(id, node.parentId, 'after'); return; }
    const sibs = node.parentId ? nodeById.get(node.parentId)?.children ?? [] : tree;
    const i = sibs.findIndex((n) => n.id === id);
    if (i > 0) store.move(id, sibs[i - 1].id, 'inside');
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      const mod = e.metaKey || e.ctrlKey;
      if (dialog) return; // the dialog handles its own keys
      if (e.key === 'Escape' && showKeys) { setShowKeys(false); return; }
      if (mod && e.key.toLowerCase() === 'z' && pendingRef.current && !el.closest('input, textarea')) { e.preventDefault(); undoDelete(); return; }
      if (editingKey || el.closest('input, textarea, [contenteditable="true"]')) return;
      const sel = selectedId;
      const rows = visibleRows();
      const at = rows.findIndex((r) => r.dataset.id === sel);
      const row = at >= 0 ? rows[at] : undefined;

      if (mod && (e.key.toLowerCase() === 'n' || e.key === 'Enter')) {
        e.preventDefault();
        startNew(activeList, sel, '', sel ? 'child' : 'after');
      } else if (mod && e.key.toLowerCase() === 'i') {
        if (!row) return;
        e.preventDefault();
        row.querySelector<HTMLElement>('.info-btn')?.click();
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        if (!rows.length) return;
        const next = at < 0 ? (e.key === 'ArrowDown' ? 0 : rows.length - 1) : Math.max(0, Math.min(rows.length - 1, at + (e.key === 'ArrowDown' ? 1 : -1)));
        selectRow(rows[next]);
      } else if (e.key === 'ArrowRight' && row) {
        e.preventDefault();
        if (row.getAttribute('aria-expanded') === 'false') row.click();
      } else if (e.key === 'ArrowLeft' && row) {
        e.preventDefault();
        if (row.getAttribute('aria-expanded') === 'true') row.click();
        else selectRow(rows.find((r) => r.dataset.id === row.dataset.parent));
      } else if (e.key === ' ' && sel) {
        e.preventDefault();
        toggle(sel);
      } else if (e.key === 'Tab' && sel) {
        e.preventDefault();
        indent(sel, e.shiftKey);
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && sel) {
        e.preventDefault();
        requestDelete(sel);
      } else if (e.key === 'Escape') {
        // Leave centre stage first; otherwise clear the selection.
        if (zoomId) closeZoom();
        else if (focus !== null) { play('unfocus'); setFocus(null); }
        else setSelectedId(undefined);
      } else if (!mod && !e.altKey && e.key.length === 1 && e.key !== ' ') {
        // Typing starts a new task: beneath the selected one, or at the bottom of the list.
        e.preventDefault();
        startNew(activeList, sel, e.key, sel ? 'child' : 'after');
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
  const zoomNode = zoomId ? nodeById.get(zoomId) : undefined;
  const col = (i: number) => ({
    slot: slots[i],
    focused: focus === i && !zoomNode,
    blurred: (focus !== null && focus !== i) || !!zoomNode,
    onHeaderClick: () => { play(focus === i ? 'unfocus' : 'focus'); setFocus((f) => (f === i ? null : i)); setActiveList(KEYS[i]); },
    onPullAdd: (aboveId?: string) => startNew(KEYS[i], aboveId, '', aboveId ? 'before' : 'top'),
    actions: actionsFor(KEYS[i]),
    revealId: editingKey?.startsWith(`${KEYS[i]}:`) ? editingId : undefined,
    onNewTask: () => startNew(KEYS[i]),
    onActivate: () => setActiveList(KEYS[i]),
    current: activeList === KEYS[i],
    pullOff: !!editingKey,
    celebrate: celebrating === KEYS[i],
  });

  /** The zoomed task's nested tasks, shown from their own level. */
  const rebase = (n: TaskNode, by: number): TaskNode => ({ ...n, depth: n.depth - by, children: n.children.map((c) => rebase(c, by)) });
  const zoomTasks = zoomNode ? zoomNode.children.map((c) => rebase(c, c.depth)) : [];
  const zx = zoomNode ? ex.extras[zoomNode.id] ?? {} : {};
  const zLinks = zoomNode ? [...new Set([...(zx.links ?? []).map((l) => l.url), ...linksIn(zoomNode.notes)])] : [];
  const hasMeta = !!zoomNode && !!(zoomNode.notes || zoomNode.displayDue || zLinks.length > 0 || (zx.images ?? []).length > 0);
  const zoomHead = zoomNode ? (
    <div className={`zoom-meta${zoomEdit ? ' editing' : ''}`}>
      <button className={`zoom-info${zoomEdit ? ' on' : ''}`} aria-pressed={zoomEdit}
        aria-label={zoomEdit ? 'Done editing details' : 'Edit details'} title={zoomEdit ? 'Done' : 'Edit details'}
        onClick={() => { play(zoomEdit ? 'close' : 'open'); setZoomEdit(!zoomEdit); }}><InfoIcon /></button>
      {zoomEdit ? <InfoPanel node={zoomNode} open info={info} /> : !hasMeta ? <p className="zoom-notes empty">No details yet</p> : <>
      {zoomNode.notes && <p className="zoom-notes">{zoomNode.notes}</p>}
      {(zoomNode.displayDue || zLinks.length > 0) && (
        <div className="zoom-chips">
          {zoomNode.displayDue && <span className="due"><CalendarIcon />{formatDue(zoomNode.displayDue)}</span>}
          {zLinks.map((u) => {
            const saved = (zx.links ?? []).find((l) => l.url === u);
            return <a key={u} className="zoom-link" href={u} target="_blank" rel="noopener noreferrer">{saved?.label || linkLabel(u)}</a>;
          })}
        </div>
      )}
      {(zx.images ?? []).length > 0 && (
        <div className="zoom-images">
          {(zx.images ?? []).map((img) => ex.urls[img.path]
            ? <a key={img.path} href={ex.urls[img.path]} target="_blank" rel="noopener noreferrer"><img src={ex.urls[img.path]} alt={img.name} /></a>
            : <div key={img.path} className="thumb-wait" aria-label={`Loading ${img.name}`} />)}
        </div>
      )}
      </>}
    </div>
  ) : undefined;
  const zoomParent = zoomNode?.parentId ? nodeById.get(zoomNode.parentId) : undefined;

  return (
    <main className="board">
      {zoomNode && (
        <>
          <div className="zoom-backdrop" onPointerDown={closeZoom} aria-hidden="true" />
          <Column key={`zoom-${zoomNode.id}`} name={zoomNode.title} groups={[{ key: 'zoom', tasks: zoomTasks }]}
            progress={zoomNode.percent ?? 0} slot={1} focused blurred={false} extraClass="zoom" headExtra={zoomHead}
            onHeaderClick={closeZoom}
            onUp={zoomParent ? () => { play('open'); setZoomId(zoomParent.id); } : undefined}
            upLabel={zoomParent?.title}
            actions={actionsFor('zoom')}
            revealId={editingKey?.startsWith('zoom:') ? editingId : undefined}
            onNewTask={() => startNew('zoom')}
            onActivate={() => setActiveList('zoom')}
            onPullAdd={(aboveId?: string) => startNew('zoom', aboveId, '', aboveId ? 'before' : 'top')}
            current pullOff={!!editingKey}
            emptyPrompt="What needs doing here?" />
        </>
      )}
      <Column name={LISTS[0]} groups={lists.today.groups} progress={lists.today.progress} {...col(0)} emptyPrompt="What's the plan for today?"
        onDropTask={(id) => { play('drop'); lists.add(id, 'today'); }} />
      <Column name={LISTS[1]} groups={lists.week.groups} progress={lists.week.progress} {...col(1)} emptyPrompt="What's up next for this week?"
        onDropTask={(id) => { play('drop'); lists.add(id, 'week'); }} />
      <Column name={LISTS[MASTER]} groups={masterGroups} progress={masterProgress} {...col(MASTER)}
        emptyText={store.raw ? undefined : 'Loading…'} emptyPrompt={store.raw ? "Let's get started" : undefined} />
      <nav className="tabs" aria-label="Lists">
        {LISTS.map((name, i) => (
          <button key={name} aria-current={activeList === KEYS[i] ? 'page' : undefined} onClick={() => setActiveList(KEYS[i])}>{name}</button>
        ))}
      </nav>
      {pendingDelete && (
        <div className="toast" role="status">
          <span>Deleted “{pendingDelete.title}”</span>
          <button onClick={undoDelete}>Undo</button>
        </div>
      )}
      {dialog && <Dialog spec={dialog} onClose={() => setDialog(null)} />}
      {showKeys && <Shortcuts onClose={() => setShowKeys(false)} />}
      <div className="status" aria-live="polite">
        {store.error && <button className="error" onClick={store.clearError}>{store.error}</button>}
        {listError && <button className="error" onClick={() => setListError(null)}>{listError}</button>}
        <Settings
          showKeys={showKeys} onKeys={() => setShowKeys((v) => !v)}
          soundOn={soundOn} onSound={() => setSoundOn((v) => !v)}
          lessMotion={lessMotion} onMotion={() => setLessMotion((v) => !v)}
          showDone={showDone} onShowDone={() => setShowDone((v) => !v)}
        />
        <Profile
          name={displayName}
          onSignOut={MODE === 'browser' && token ? () => { signOut(token); setToken(null); } : MODE === 'cloud' && session ? () => supabase!.auth.signOut() : undefined}
          wash={wash} onWash={setWash} font={font} onFont={setFont}
        />
      </div>
    </main>
  );
}
