import { useCallback, useEffect, useMemo, useState } from 'react';
import { buildTree, completion, openOnly, type RawTask } from './core/tasks';
import { demoDeepParents, demoTasks } from './core/demo';
import { CLIENT_ID, signIn, signOut } from './google/auth';
import { AuthExpiredError, fetchDefaultListTasks } from './google/tasksApi';
import { Column } from './ui/Column';

const POLL_MS = 10_000;
const LISTS = ['Today', 'This Week', 'Master List'] as const;

export function App() {
  const [token, setToken] = useState<string | null>(null);
  const [raw, setRaw] = useState<RawTask[] | null>(CLIENT_ID ? null : demoTasks);
  const [error, setError] = useState<string | null>(null);
  const [focus, setFocus] = useState<number | null>(null);

  const load = useCallback(async (tk: string) => {
    try {
      setRaw(await fetchDefaultListTasks(tk));
      setError(null);
    } catch (e) {
      if (e instanceof AuthExpiredError) { setToken(null); setRaw(null); }
      setError(e instanceof Error ? e.message : 'Could not load tasks');
    }
  }, []);

  // Pull from Google every 10 s while visible, and when the window regains focus.
  useEffect(() => {
    if (!token) return;
    load(token);
    const tick = () => { if (document.visibilityState === 'visible') load(token); };
    const id = window.setInterval(tick, POLL_MS);
    window.addEventListener('focus', tick);
    return () => { window.clearInterval(id); window.removeEventListener('focus', tick); };
  }, [token, load]);

  const tree = useMemo(() => (raw ? buildTree(raw, CLIENT_ID ? {} : demoDeepParents) : []), [raw]);
  const master = useMemo(() => openOnly(tree), [tree]);
  const masterProgress = tree.length ? Math.round((tree.reduce((s, n) => s + completion(n), 0) / tree.length) * 100) : 0;

  if (CLIENT_ID && !token) {
    return (
      <main className="signin">
        <h1>CloudNein ToDo</h1>
        <p>Sign in with Google to see your tasks.</p>
        <button className="signin-btn" onClick={() => signIn().then(setToken).catch((e) => setError(e.message))}>
          Sign in with Google
        </button>
        {error && <p className="error" role="alert">{error}</p>}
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
  });

  return (
    <main className="board">
      <Column name={LISTS[0]} tasks={[]} progress={0} {...col(0)} emptyText="Tasks due today will appear here (milestone 3)." />
      <Column name={LISTS[1]} tasks={[]} progress={0} {...col(1)} emptyText="Tasks due this week will appear here (milestone 3)." />
      <Column name={LISTS[2]} tasks={master} progress={masterProgress} {...col(2)} emptyText={raw ? 'No open tasks.' : 'Loading…'} />
      <div className="status">
        {!CLIENT_ID && <span>Demo data</span>}
        {error && <span className="error" role="alert">{error}</span>}
        {token && <button onClick={() => { signOut(token); setToken(null); setRaw(null); }}>Sign out</button>}
      </div>
    </main>
  );
}
