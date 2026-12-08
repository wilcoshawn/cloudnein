/**
 * Rules for the Today and This Week lists. No UI or network code.
 *
 * Membership is stored as dated entries: a Today entry belongs to one day, a
 * This Week entry to one week (Monday to Sunday). When the day or week moves
 * on, old entries simply stop counting, which is the midnight reset.
 */
import type { TaskNode } from './tasks';

export type ListKey = 'today' | 'week';

export interface ListEntry {
  taskId: string;
  list: ListKey;
  /** Today: the day (YYYY-MM-DD). This Week: the Monday that starts the week. */
  period: string;
  /** True when the user took a task out (stops a due date adding it back). */
  hidden: boolean;
  /** Your own order within the list, once you've reordered it (sorts as text). */
  sort?: string;
}

const ymd = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Today's date and this week's Monday and Sunday, in local time. */
export function periods(now: Date) {
  const day = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const sinceMonday = (day.getDay() + 6) % 7;
  const monday = new Date(day); monday.setDate(day.getDate() - sinceMonday);
  const sunday = new Date(monday); sunday.setDate(monday.getDate() + 6);
  return { today: ymd(day), weekStart: ymd(monday), weekEnd: ymd(sunday) };
}

/** Milliseconds until the next local midnight. */
export function msUntilMidnight(now: Date): number {
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  return next.getTime() - now.getTime();
}

const flatten = (roots: TaskNode[]) => {
  const out: TaskNode[] = [];
  const walk = (n: TaskNode) => { out.push(n); n.children.forEach(walk); };
  roots.forEach(walk);
  return out;
};

/**
 * Ids in a list right now: tasks added to it for the current period, plus
 * tasks due in it, minus tasks taken out. Everything in Today is also in This Week.
 */
export function members(tree: TaskNode[], entries: ListEntry[], list: ListKey, now: Date): Set<string> {
  const p = periods(now);
  const all = flatten(tree);
  const inPeriod = (e: ListEntry) => e.list === list && e.period === (list === 'today' ? p.today : p.weekStart);
  const hidden = new Set(entries.filter((e) => inPeriod(e) && e.hidden).map((e) => e.taskId));
  const ids = new Set(entries.filter((e) => inPeriod(e) && !e.hidden).map((e) => e.taskId));
  for (const n of all) {
    if (!n.due) continue;
    const due = list === 'today' ? n.due === p.today : n.due >= p.weekStart && n.due <= p.weekEnd;
    if (due && !hidden.has(n.id)) ids.add(n.id);
  }
  if (list === 'week') {
    for (const id of members(tree, entries, 'today', now)) if (!hidden.has(id)) ids.add(id);
  }
  const exists = new Set(all.map((n) => n.id));
  return new Set([...ids].filter((id) => exists.has(id)));
}

export interface ListGroup {
  /** Top-level parent's name for a cluster in This Week; undefined for loose tasks. */
  label?: string;
  /** A section heading shown above the group, e.g. "Completed". */
  heading?: string;
  key: string;
  tasks: TaskNode[];
}

export interface ListView {
  groups: ListGroup[];
  /** Parent's name for a child task shown on its own (Today). */
  crumbs: Map<string, string>;
  /** Tasks shown at the top of a list or cluster: the ones that can be taken out. */
  roots: Set<string>;
  /** Share of the list that is done, 0 to 100. */
  progress: number;
}

/** Earliest due date first, no due date last, done tasks at the bottom. */
const byUrgency = (a: TaskNode, b: TaskNode) => {
  if (a.done !== b.done) return a.done ? 1 : -1;
  const da = a.displayDue, db = b.displayDue;
  if (da && db && da !== db) return da < db ? -1 : 1;
  if (!!da !== !!db) return da ? -1 : 1;
  return 0;
};

/** Manual-order keys for the list's current period. */
export function sortKeys(entries: ListEntry[], list: ListKey, now: Date): Map<string, string> {
  const p = periods(now);
  const period = list === 'today' ? p.today : p.weekStart;
  const out = new Map<string, string>();
  for (const e of entries) if (e.list === list && e.period === period && !e.hidden && e.sort) out.set(e.taskId, e.sort);
  return out;
}

/**
 * Orders tasks: ones you placed keep your order; new arrivals slot in by
 * urgency (before the first placed task that is less urgent); done tasks sink.
 */
export function arrange(tasks: TaskNode[], keys: Map<string, string>): TaskNode[] {
  const placed = tasks.filter((t) => keys.has(t.id)).sort((a, b) => (keys.get(a.id)! < keys.get(b.id)! ? -1 : 1));
  const arrivals = tasks.filter((t) => !keys.has(t.id)).sort(byUrgency);
  const out = [...placed];
  for (const t of arrivals) {
    const i = out.findIndex((o) => byUrgency(t, o) < 0);
    if (i < 0) out.push(t); else out.splice(i, 0, t);
  }
  return [...out.filter((t) => !t.done), ...out.filter((t) => t.done)];
}

/** Entries that save a new order for tasks in a list (the full order of one group). */
export function orderEntries(ids: string[], list: ListKey, now: Date): ListEntry[] {
  const p = periods(now);
  const period = list === 'today' ? p.today : p.weekStart;
  return ids.map((taskId, i) => ({ taskId, list, period, hidden: false, sort: String(i + 1).padStart(5, '0') }));
}

/**
 * Builds a list from its members. A member whose ancestor is also a member is
 * shown inside that ancestor (a parent brings its children along).
 */
export function buildListView(tree: TaskNode[], ids: Set<string>, list: ListKey, keys: Map<string, string> = new Map()): ListView {
  const all = flatten(tree);
  const byId = new Map(all.map((n) => [n.id, n]));
  const ancestors = (n: TaskNode) => {
    const out: TaskNode[] = [];
    for (let p = n.parentId && byId.get(n.parentId); p; p = p.parentId ? byId.get(p.parentId) : undefined) out.push(p);
    return out;
  };
  const roots = all.filter((n) => ids.has(n.id) && !ancestors(n).some((a) => ids.has(a.id)));
  // A member brought in alone shows from its own level, so rebase depth to 0.
  const rebase = (n: TaskNode, by: number): TaskNode => ({ ...n, depth: n.depth - by, children: n.children.map((c) => rebase(c, by)) });
  const shown = roots.map((r) => rebase(r, r.depth));

  // Today shows a lone child's parent under its title; This Week's cluster label already does.
  const crumbs = new Map<string, string>();
  if (list === 'today') for (const r of roots) {
    const parent = r.parentId && byId.get(r.parentId);
    if (parent) crumbs.set(r.id, parent.title);
  }

  let groups: ListGroup[];
  if (list === 'today') {
    groups = [{ key: 'all', tasks: arrange(shown, keys) }];
  } else {
    // This Week: tasks from the same top-level parent cluster together.
    const clusters = new Map<string, ListGroup>();
    const loose: TaskNode[] = [];
    for (const n of shown) {
      const orig = byId.get(n.id)!;
      const top = ancestors(orig).at(-1);
      if (!top) { loose.push(n); continue; }
      const g = clusters.get(top.id) ?? { key: top.id, label: top.title, tasks: [] };
      g.tasks.push(n);
      clusters.set(top.id, g);
    }
    const ordered = [...clusters.values()].map((g) => ({ ...g, tasks: arrange(g.tasks, keys) }));
    const first = (g: ListGroup) => g.tasks[0];
    ordered.sort((a, b) => byUrgency(first(a), first(b)));
    groups = [...ordered];
    if (loose.length) groups.push({ key: 'loose', tasks: arrange(loose, keys) });
    // Single-task clusters still keep their label, so the parent is clear.
  }

  const countable = flatten(shown).filter((n) => !n.children.length);
  const progress = countable.length ? Math.round((countable.filter((n) => n.done).length / countable.length) * 100) : 0;
  return { groups, crumbs, roots: new Set(roots.map((r) => r.id)), progress };
}

/** Entries to write when a task is dropped on a list. Today also adds This Week. */
export function addEntries(taskId: string, list: ListKey, now: Date): ListEntry[] {
  const p = periods(now);
  const week: ListEntry = { taskId, list: 'week', period: p.weekStart, hidden: false };
  return list === 'today' ? [{ taskId, list: 'today', period: p.today, hidden: false }, week] : [week];
}

/** Entries to write when a task is taken out of a list. Out of This Week means out of Today too. */
export function removeEntries(taskId: string, list: ListKey, now: Date): ListEntry[] {
  const p = periods(now);
  const today: ListEntry = { taskId, list: 'today', period: p.today, hidden: true };
  return list === 'week' ? [{ taskId, list: 'week', period: p.weekStart, hidden: true }, today] : [today];
}

/**
 * The midnight carry-over: open tasks that were in an earlier day's Today
 * join this week's This Week. Returns the entries to add.
 */
export function carryOver(tree: TaskNode[], entries: ListEntry[], now: Date): ListEntry[] {
  const p = periods(now);
  const byId = new Map(flatten(tree).map((n) => [n.id, n]));
  const haveWeek = new Set(entries.filter((e) => e.list === 'week' && e.period === p.weekStart).map((e) => e.taskId));
  const out: ListEntry[] = [];
  for (const e of entries) {
    if (e.list !== 'today' || e.hidden || e.period >= p.today) continue;
    const n = byId.get(e.taskId);
    if (n && !n.done && !haveWeek.has(e.taskId)) {
      haveWeek.add(e.taskId);
      out.push({ taskId: e.taskId, list: 'week', period: p.weekStart, hidden: false });
    }
  }
  return out;
}
