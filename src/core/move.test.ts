import { describe, expect, it } from 'vitest';
import { planMove } from './move';
import { buildTree, type DeepParents, type RawTask } from './tasks';

const t = (id: string, position: string, extra: Partial<RawTask> = {}): RawTask => ({ id, title: id, position, status: 'needsAction', ...extra });

/** The tree after a plan, as "a(b(c),d)" for easy reading. */
function shape(raw: RawTask[], deep: DeepParents): string {
  const str = (nodes: ReturnType<typeof buildTree>): string =>
    nodes.map((n) => (n.children.length ? `${n.id}(${str(n.children)})` : n.id)).join(',');
  return str(buildTree(raw, deep));
}
function apply(raw: RawTask[], deep: DeepParents, plan: NonNullable<ReturnType<typeof planMove>>) {
  const d = { ...deep };
  for (const [k, v] of Object.entries(plan.deep)) { if (v) d[k] = v; else delete d[k]; }
  return shape(plan.raw, d);
}

describe('planMove', () => {
  // a, b(b1, b2), c   -- all real Google nesting
  const raw = [t('a', '1'), t('b', '2'), t('b1', '1', { parent: 'b' }), t('b2', '2', { parent: 'b' }), t('c', '3')];

  it('reorders top-level tasks', () => {
    const p = planMove(raw, {}, 'c', 'a', 'before')!;
    expect(apply(raw, {}, p)).toBe('c,a,b(b1,b2)');
    expect(p.moves).toEqual([{ id: 'c', parent: undefined, previous: undefined }]);
  });

  it('reorders subtasks within their parent', () => {
    const p = planMove(raw, {}, 'b2', 'b1', 'before')!;
    expect(apply(raw, {}, p)).toBe('a,b(b2,b1),c');
    expect(p.moves).toEqual([{ id: 'b2', parent: 'b', previous: undefined }]);
  });

  it('nests a task inside another, at the end', () => {
    const p = planMove(raw, {}, 'a', 'b', 'inside')!;
    expect(apply(raw, {}, p)).toBe('b(b1,b2,a),c');
    expect(p.moves).toEqual([{ id: 'a', parent: 'b', previous: 'b2' }]);
  });

  it('nests deeper than Google allows: Google keeps it under the top-level task, CloudNein keeps the real parent', () => {
    const p = planMove(raw, {}, 'c', 'b1', 'inside')!;
    expect(apply(raw, {}, p)).toBe('a,b(b1(c),b2)');
    expect(p.moves).toEqual([{ id: 'c', parent: 'b', previous: 'b1' }]);
    expect(p.deep).toEqual({ c: 'b1' });
  });

  it('nesting a task that has subtasks lifts them first, then nests the whole branch', () => {
    const p = planMove(raw, {}, 'b', 'a', 'inside')!;
    expect(apply(raw, {}, p)).toBe('a(b(b1,b2)),c');
    expect(p.moves.slice(0, 2)).toEqual([{ id: 'b1' }, { id: 'b2' }]); // lift
    expect(p.moves.slice(2)).toEqual([
      { id: 'b', parent: 'a', previous: undefined },
      { id: 'b1', parent: 'a', previous: 'b' },
      { id: 'b2', parent: 'a', previous: 'b1' },
    ]);
    expect(p.deep).toEqual({ b1: 'b', b2: 'b' });
  });

  it('moving a nested task out to the top level clears its deep parent', () => {
    const deep = { c: 'b1' };
    const r = [t('a', '1'), t('b', '2'), t('b1', '1', { parent: 'b' }), t('c', '15', { parent: 'b' }), t('b2', '2', { parent: 'b' })];
    const p = planMove(r, deep, 'c', 'a', 'after')!;
    expect(apply(r, deep, p)).toBe('a,c,b(b1,b2)');
    expect(p.deep).toEqual({ c: null });
  });

  it('places a task before a first task at position zero', () => {
    const r = [t('a', '00000000'), t('b', '00000001')];
    const p = planMove(r, {}, 'b', 'a', 'before')!;
    expect(apply(r, {}, p)).toBe('b,a');
  });

  it('refuses to drop a task onto itself or inside its own branch', () => {
    expect(planMove(raw, {}, 'b', 'b', 'inside')).toBeNull();
    expect(planMove(raw, {}, 'b', 'b1', 'inside')).toBeNull();
  });
});
