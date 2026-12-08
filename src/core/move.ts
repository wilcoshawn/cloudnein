/**
 * Moving and nesting tasks by drag and drop. No UI or network code.
 *
 * Google keeps one level of nesting, ordered by `position`. CloudNein keeps
 * deeper parents itself. In Google, every task under a top-level task is a
 * direct subtask of it, in the same order as the full tree read top to bottom.
 */
import { buildTree, type DeepParents, type RawTask, type TaskNode } from './tasks';

export type DropZone = 'before' | 'after' | 'inside';

/** A Google move: put `id` under `parent` (none = top level), right after `previous` (none = first). */
export interface GoogleMove { id: string; parent?: string; previous?: string }

export interface MovePlan {
  /** Google moves, in the order they must run. */
  moves: GoogleMove[];
  /** Deep-parent entries to set (a parent id) or clear (null). */
  deep: Record<string, string | null>;
  /** The task list with the move already applied, for showing it right away. */
  raw: RawTask[];
}

/** Can `dragId` be dropped at `targetId` without landing inside itself? */
export function canDrop(roots: TaskNode[], dragId: string, targetId: string): boolean {
  if (dragId === targetId) return false;
  const find = (nodes: TaskNode[]): TaskNode | undefined => {
    for (const n of nodes) { if (n.id === dragId) return n; const f = find(n.children); if (f) return f; }
  };
  const drag = find(roots);
  if (!drag) return false;
  const inside = (n: TaskNode): boolean => n.children.some((c) => c.id === targetId || inside(c));
  return !inside(drag);
}

export function planMove(raw: RawTask[], deep: DeepParents, dragId: string, targetId: string, zone: DropZone): MovePlan | null {
  const roots = buildTree(raw, deep);
  if (!canDrop(roots, dragId, targetId)) return null;

  // The tree as parent -> ordered child ids ('' = top level).
  const kids = new Map<string, string[]>();
  const parentOf = new Map<string, string>();
  const walk = (nodes: TaskNode[], parent: string) => {
    kids.set(parent, nodes.map((n) => n.id));
    for (const n of nodes) { parentOf.set(n.id, parent); walk(n.children, n.id); }
  };
  walk(roots, '');
  if (!parentOf.has(targetId)) return null;

  // Take the dragged task out, then put it back where it was dropped.
  const oldParent = parentOf.get(dragId)!;
  kids.set(oldParent, kids.get(oldParent)!.filter((x) => x !== dragId));
  const newParent = zone === 'inside' ? targetId : parentOf.get(targetId)!;
  const siblings = [...(kids.get(newParent) ?? [])];
  const at = zone === 'inside' ? siblings.length : siblings.indexOf(targetId) + (zone === 'after' ? 1 : 0);
  siblings.splice(at, 0, dragId);
  kids.set(newParent, siblings);
  parentOf.set(dragId, newParent);

  // Read the new tree top to bottom, noting each task's top-level ancestor and depth.
  const order: { id: string; top?: string; depth: number; parent: string }[] = [];
  const read = (parent: string, top: string | undefined, depth: number) => {
    for (const id of kids.get(parent) ?? []) {
      order.push({ id, top, depth, parent });
      read(id, top ?? id, depth + 1);
    }
  };
  read('', undefined, 0);

  const subtree = new Set<string>();
  const collect = (id: string) => { subtree.add(id); (kids.get(id) ?? []).forEach(collect); };
  collect(dragId);

  const rawById = new Map(raw.map((t) => [t.id, t]));
  const moves: GoogleMove[] = [];

  // Google won't nest a task that still has subtasks: lift those to the top level first.
  const dragRaw = rawById.get(dragId)!;
  const draggedTop = order.find((o) => o.id === dragId)!.top;
  const googleKids = raw.filter((t) => t.parent === dragId && !t.deleted);
  if (!dragRaw.parent && draggedTop && googleKids.length) {
    for (const k of googleKids) moves.push({ id: k.id });
  }

  const deepChanges: Record<string, string | null> = {};
  // Local positions: renumber each Google sibling group in its new order
  // (Google sends its own positions after the move).
  const positions = new Map<string, string>();
  const counts = new Map<string | undefined, number>();
  for (const o of order) {
    const n = (counts.get(o.top) ?? 0) + 1;
    counts.set(o.top, n);
    positions.set(o.id, String(n).padStart(8, '0'));
  }
  const googleParent = (o: (typeof order)[number]) => o.top; // top-level tasks have none
  for (let i = 0; i < order.length; i++) {
    const o = order[i];
    if (!subtree.has(o.id)) continue;
    const gp = googleParent(o);
    // Previous task in Google: the nearest earlier task with the same Google parent.
    let prev: string | undefined;
    for (let j = i - 1; j >= 0; j--) if (googleParent(order[j]) === gp && order[j].id !== gp) { prev = order[j].id; break; }
    moves.push({ id: o.id, parent: gp, previous: prev });
    // Deeper than Google allows: CloudNein keeps the true parent.
    if (o.depth >= 2) deepChanges[o.id] = o.parent;
    else if (deep[o.id]) deepChanges[o.id] = null;
  }

  const byOrder = new Map(order.map((o) => [o.id, o]));
  const newRaw = raw.map((t) => {
    const o = byOrder.get(t.id);
    if (!o) return t;
    return { ...t, parent: subtree.has(t.id) ? googleParent(o) : t.parent, position: positions.get(t.id)! };
  });
  return { moves, deep: deepChanges, raw: newRaw };
}
