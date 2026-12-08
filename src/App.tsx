import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { buildTree, completion, openOnly, type TaskNode } from './core/tasks';
import { demoDeepParents, demoTasks } from './core/demo';
import { CLIENT_ID, signIn, signOut } from './google/auth';
import { DemoBackend, GoogleBackend } from './data/backend';
import { localDeepStore, supabaseDeepStore } from './data/deepStore';
import { SupabaseBackend } from './data/supabaseBackend';
import { saveGoogleToken, signInWithGoogle, supabase } from './supabase/client';
import type { Session } from '@supabase/supabase-js';
import { useTaskStore } from './data/useTaskStore';
import { Column } from './ui/Column';
import type { RowActions } from './ui/TaskRow';

const POLL_MS = 10_000;
/** How long a ticked task stays in the Master List before it is gone. */
const FADE_MS = 3_000;
const LISTS = ['Today', 'This Week', 'Master List'] as const;
const MASTER = 2;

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
  const [editingId, setEditingId] = useState<string>();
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

  const startNew = (afterId?: string, initial = '') => {
    const id = store.createDraft(afterId, initial);
    if (id) { setSelectedId(id); setEditingId(id); }
  };

  const actions: RowActions = {
    selectedId, editingId, leaving, isDraft: store.isDraft,
    onSelect: (node) => setSelectedId(node.id),
    onToggle: toggle,
    onStartEdit: (id) => { setSelectedId(id); setEditingId(id); },
    onCommit: (id, title) => { store.commitTitle(id, title); setEditingId(undefined); },
    onCancel: (id) => { store.cancelEdit(id); setEditingId(undefined); },
    onCommitAndNew: (id, title) => {
      const keepGoing = title.trim() !== '';
      store.commitTitle(id, title);
      setEditingId(undefined);
      if (keepGoing) startNew(id);
    },
  };

  // cmd+N (or cmd+Enter, which browsers leave alone) adds below the selected task.
  // Typing anywhere starts a new task at the bottom of the Master List.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (editingId || el.closest('input, textarea, [contenteditable="true"]')) return;
      const mod = e.metaKey || e.ctrlKey;
      if (mod && (e.key.toLowerCase() === 'n' || e.key === 'Enter')) {
        e.preventDefault();
        startNew(selectedId);
      } else if (!mod && !e.altKey && e.key.length === 1 && e.key !== ' ') {
        e.preventDefault();
        startNew(undefined, e.key);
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
    actions,
  });

  return (
    <main className="board">
      <Column name={LISTS[0]} tasks={[]} progress={0} {...col(0)} onNewTask={null} emptyText="Tasks due today will appear here (milestone 3)." />
      <Column name={LISTS[1]} tasks={[]} progress={0} {...col(1)} onNewTask={null} emptyText="Tasks due this week will appear here (milestone 3)." />
      <Column name={LISTS[MASTER]} tasks={master} progress={masterProgress} {...col(MASTER)}
        revealId={editingId} onNewTask={() => startNew()} emptyText={store.raw ? 'No open tasks.' : 'Loading…'} />
      <div className="status" aria-live="polite">
        {MODE === 'demo' && <span>Demo data</span>}
        {store.error && <button className="error" onClick={store.clearError}>{store.error}</button>}
        {MODE === 'browser' && token && <button onClick={() => { signOut(token); setToken(null); }}>Sign out</button>}
        {MODE === 'cloud' && session && <button onClick={() => supabase!.auth.signOut()}>Sign out</button>}
      </div>
    </main>
  );
}
