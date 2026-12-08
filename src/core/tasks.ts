/**
 * Core task rules. No UI or network code here, so the Mac and iPhone apps can
 * reuse this module later.
 */

/** A task as Google Tasks returns it (only the fields we use). */
export interface RawTask {
  id: string;
  title: string;
  /** Google parent (Google allows one level of subtasks). */
  parent?: string;
  /** Google sort key: a zero-padded string, compared as text. */
  position: string;
  /** RFC 3339; Google stores only the date part, at midnight UTC. */
  due?: string;
  status: 'needsAction' | 'completed';
  notes?: string;
  deleted?: boolean;
}

export interface TaskNode {
  id: string;
  title: string;
  notes?: string;
  /** The task's own due date, as YYYY-MM-DD. */
  due?: string;
  /** Leaf: its own state. Parent: true when every child is done. */
  done: boolean;
  depth: number;
  parentId?: string;
  children: TaskNode[];
  /** 0 to 100, from the children one level down. Undefined for leaves. */
  percent?: number;
  /** Due date to display: a top-level parent shows the latest due date in its tree. */
  displayDue?: string;
}

/**
 * Parents CloudNein keeps for nesting deeper than Google allows,
 * keyed by task id. Empty until deeper nesting can be created (milestone 4).
 */
export type DeepParents = Record<string, string>;

export const dateOnly = (rfc3339?: string) => (rfc3339 ? rfc3339.slice(0, 10) : undefined);

/** Builds the full tree, ordered by Google position. */
export function buildTree(raw: RawTask[], deepParents: DeepParents = {}): TaskNode[] {
  const live = raw.filter((t) => !t.deleted);
  const byId = new Map<string, TaskNode & { position: string }>();
  for (const t of live) {
    byId.set(t.id, {
      id: t.id,
      title: t.title,
      notes: t.notes,
      due: dateOnly(t.due),
      done: t.status === 'completed',
      depth: 0,
      parentId: deepParents[t.id] ?? t.parent,
      children: [],
      position: t.position,
    });
  }
  const roots: (TaskNode & { position: string })[] = [];
  for (const node of byId.values()) {
    const parent = node.parentId ? byId.get(node.parentId) : undefined;
    if (parent && !createsCycle(node.id, parent.id, byId)) parent.children.push(node);
    else {
      node.parentId = undefined;
      roots.push(node);
    }
  }
  const sortAndFinish = (nodes: (TaskNode & { position: string })[], depth: number) => {
    nodes.sort((a, b) => a.position.localeCompare(b.position));
    for (const n of nodes) {
      n.depth = depth;
      sortAndFinish(n.children as (TaskNode & { position: string })[], depth + 1);
      if (n.children.length) {
        n.percent = Math.round(completion(n) * 100);
        n.done = n.children.every((c) => c.done);
      }
      n.displayDue = depth === 0 ? latestDue(n) : n.due;
    }
  };
  sortAndFinish(roots, 0);
  return roots;
}

function createsCycle(childId: string, parentId: string, byId: Map<string, TaskNode>): boolean {
  let cur: string | undefined = parentId;
  for (let i = 0; cur && i < 1000; i++) {
    if (cur === childId) return true;
    cur = byId.get(cur)?.parentId;
  }
  return false;
}

/** Share complete, 0 to 1. A child that is a parent counts as its own share. */
export function completion(node: TaskNode): number {
  if (!node.children.length) return node.done ? 1 : 0;
  const sum = node.children.reduce((s, c) => s + completion(c), 0);
  return sum / node.children.length;
}

/** Latest due date among the task and everything nested in it. */
export function latestDue(node: TaskNode): string | undefined {
  let best = node.due;
  for (const c of node.children) {
    const d = latestDue(c);
    if (d && (!best || d > best)) best = d;
  }
  return best;
}

/**
 * Master List: open tasks only. Done tasks drop out but still count toward %.
 * Ids in `keep` stay visible for a moment so a just-ticked task can fade out.
 */
export function openOnly(nodes: TaskNode[], keep: ReadonlySet<string> = new Set()): TaskNode[] {
  return nodes
    .filter((n) => !n.done || keep.has(n.id) || hasKept(n, keep))
    .map((n) => ({ ...n, children: openOnly(n.children, keep) }));
}
const hasKept = (n: TaskNode, keep: ReadonlySet<string>): boolean =>
  n.children.some((c) => keep.has(c.id) || hasKept(c, keep));

/**
 * Completed tasks grouped by the open task they sit in. A completed parent
 * comes with everything inside it; completed top-level tasks share one group.
 * Depths start at 0 inside each group. Ids in skip (still showing above) are left out.
 */
export function completedByParent(nodes: TaskNode[], skip: ReadonlySet<string> = new Set()): { parent?: TaskNode; tasks: TaskNode[] }[] {
  const rebase = (n: TaskNode, by: number): TaskNode => ({ ...n, depth: n.depth - by, children: n.children.map((c) => rebase(c, by)) });
  const loose: TaskNode[] = [];
  const groups: { parent?: TaskNode; tasks: TaskNode[] }[] = [];
  const walk = (list: TaskNode[], parent?: TaskNode) => {
    const here = list.filter((n) => n.done && !skip.has(n.id)).map((n) => rebase(n, n.depth));
    if (here.length) { if (parent) groups.push({ parent, tasks: here }); else loose.push(...here); }
    for (const n of list) if (!(n.done && !skip.has(n.id))) walk(n.children, n);
  };
  walk(nodes);
  return loose.length ? [{ tasks: loose }, ...groups] : groups;
}

export interface StatusChange { id: string; status: RawTask['status'] }

/**
 * Ticking a task ticks everything nested in it; unticking unticks it all.
 * Ancestors follow: a parent is done exactly when all its children are done.
 * Returns only the tasks whose stored status must change.
 */
export function toggleChanges(raw: RawTask[], deep: DeepParents, id: string): StatusChange[] {
  const roots = buildTree(raw, deep);
  const { byId, ancestorsOf } = indexTree(roots);
  const node = byId.get(id);
  if (!node) return [];
  const target = !node.done;
  const next = new Map<string, boolean>();
  const setAll = (n: TaskNode) => { next.set(n.id, target); n.children.forEach(setAll); };
  setAll(node);
  const doneNow = (n: TaskNode): boolean => next.get(n.id) ?? n.done;
  for (const a of ancestorsOf(id).reverse()) {
    const an = byId.get(a)!;
    next.set(a, an.children.every(doneNow));
  }
  const stored = new Map(raw.map((t) => [t.id, t.status]));
  const out: StatusChange[] = [];
  for (const [tid, done] of next) {
    const status = done ? 'completed' : 'needsAction';
    if (stored.get(tid) !== status) out.push({ id: tid, status });
  }
  return out;
}

export interface InsertPlan {
  /** Parent in Google: always a top-level task, since Google nests one level only. */
  googleParent?: string;
  /** Google sibling to insert after. */
  previous?: string;
  /** True parent when it is deeper than Google allows; kept by CloudNein. */
  deepParent?: string;
  /** Sort key for the optimistic local copy, between `previous` and the next sibling. */
  position: string;
}

/**
 * Where a new task goes in Google so it lands right below `afterId`, at the
 * same nesting level. With no `afterId`, it goes at the end of the top level.
 */
export function planInsert(raw: RawTask[], deep: DeepParents, afterId?: string): InsertPlan {
  const roots = buildTree(raw, deep);
  if (!afterId) {
    const last = roots.at(-1);
    const lastRaw = last && raw.find((t) => t.id === last.id);
    return { previous: last?.id, position: (lastRaw?.position ?? '') + '5' };
  }
  const { byId, ancestorsOf } = indexTree(roots);
  const after = byId.get(afterId);
  const afterRaw = raw.find((t) => t.id === afterId);
  if (!after || !afterRaw) return planInsert(raw, deep);
  const anc = ancestorsOf(afterId);
  const position = afterRaw.position + '5';
  if (anc.length === 0) return { previous: afterId, position };
  if (anc.length === 1) return { googleParent: anc[0], previous: afterId, position };
  // Depth 2+: Google only nests one level, so it holds the task under the
  // top-level ancestor; CloudNein keeps the true parent.
  return { googleParent: anc[0], previous: afterId, deepParent: after.parentId, position };
}

/** A new task at the very top of the list. */
export function planInsertTop(_raw: RawTask[], _deep: DeepParents): InsertPlan {
  // An empty position sorts before every other; Google puts a task with no "previous" first too.
  return { position: '' };
}

/** A new task directly above `targetId`, at the same level. */
export function planInsertBefore(raw: RawTask[], deep: DeepParents, targetId: string): InsertPlan {
  const roots = buildTree(raw, deep);
  const { byId, ancestorsOf } = indexTree(roots);
  const target = byId.get(targetId);
  if (!target) return planInsertTop(raw, deep);
  const anc = ancestorsOf(targetId);
  const top = anc[0];
  // Google's order among the target's Google siblings: top-level tasks, or a
  // top-level task's whole branch read top to bottom.
  const order: TaskNode[] = [];
  const walk = (n: TaskNode) => { order.push(n); n.children.forEach(walk); };
  if (top) byId.get(top)!.children.forEach(walk); else order.push(...roots);
  const prev = order[order.indexOf(target) - 1];
  const prevPos = prev ? raw.find((t) => t.id === prev.id)?.position ?? '' : '';
  const position = prev ? prevPos + '5' : '';
  return {
    googleParent: top,
    previous: prev?.id,
    deepParent: anc.length >= 2 ? target.parentId : undefined,
    position,
  };
}

/** A new task nested directly beneath `parentId`, as its first subtask. */
export function planInsertChild(raw: RawTask[], deep: DeepParents, parentId: string): InsertPlan {
  const roots = buildTree(raw, deep);
  const { byId, ancestorsOf } = indexTree(roots);
  const parent = byId.get(parentId);
  const parentRaw = raw.find((t) => t.id === parentId);
  if (!parent || !parentRaw) return planInsert(raw, deep);
  const anc = ancestorsOf(parentId);
  // Top-level parent: first Google subtask (an empty position sorts first).
  if (anc.length === 0) return { googleParent: parentId, position: '' };
  // Deeper: Google keeps it under the top-level task, right after its parent.
  return { googleParent: anc[0], previous: parentId, deepParent: parentId, position: parentRaw.position + '5' };
}

/** "Dec 8", or "Dec 8, 2027" outside the current year. */
export function formatDue(ymd: string, today = new Date()): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const month = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][m - 1];
  return y === today.getFullYear() ? `${month} ${d}` : `${month} ${d}, ${y}`;
}

/**
 * Expand rule: one open parent per level in a list. Opening a parent closes
 * any other open branch that isn't one of its ancestors. Clicking an open
 * parent closes it and everything under it.
 */
export function toggleOpen(openPath: string[], id: string, ancestorsOf: (id: string) => string[]): string[] {
  const at = openPath.indexOf(id);
  if (at >= 0) return openPath.slice(0, at);
  const anc = ancestorsOf(id);
  return [...openPath.filter((p) => anc.includes(p)), id];
}

export function indexTree(roots: TaskNode[]) {
  const byId = new Map<string, TaskNode>();
  const walk = (n: TaskNode) => {
    byId.set(n.id, n);
    n.children.forEach(walk);
  };
  roots.forEach(walk);
  const ancestorsOf = (id: string) => {
    const out: string[] = [];
    let cur = byId.get(id)?.parentId;
    while (cur) {
      out.unshift(cur);
      cur = byId.get(cur)?.parentId;
    }
    return out;
  };
  return { byId, ancestorsOf };
}
