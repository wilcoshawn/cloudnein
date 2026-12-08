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

/** Master List: open tasks only. Done tasks drop out but still count toward %. */
export function openOnly(nodes: TaskNode[]): TaskNode[] {
  return nodes.filter((n) => !n.done).map((n) => ({ ...n, children: openOnly(n.children) }));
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
