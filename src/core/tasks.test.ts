import { describe, expect, it } from 'vitest';
import { buildTree, completedByParent, formatDue, indexTree, openOnly, toggleOpen, type RawTask, type TaskNode } from './tasks';

const t = (id: string, extra: Partial<RawTask> = {}): RawTask => ({
  id, title: id, position: id, status: 'needsAction', ...extra,
});

describe('buildTree', () => {
  it('nests by Google parent and sorts by position', () => {
    const roots = buildTree([t('b'), t('a'), t('a2', { parent: 'a' }), t('a1', { parent: 'a' })]);
    expect(roots.map((r) => r.id)).toEqual(['a', 'b']);
    expect(roots[0].children.map((c) => c.id)).toEqual(['a1', 'a2']);
    expect(roots[0].children[0].depth).toBe(1);
  });

  it('uses CloudNein deep parents over Google parents', () => {
    const roots = buildTree(
      [t('p'), t('c', { parent: 'p' }), t('g', { parent: 'p' })],
      { g: 'c' },
    );
    expect(roots[0].children.map((c) => c.id)).toEqual(['c']);
    expect(roots[0].children[0].children[0].id).toBe('g');
    expect(roots[0].children[0].children[0].depth).toBe(2);
  });

  it('treats a missing parent as top level and ignores deleted tasks', () => {
    const roots = buildTree([t('x', { parent: 'gone' }), t('d', { deleted: true })]);
    expect(roots.map((r) => r.id)).toEqual(['x']);
  });

  it('breaks parent cycles instead of looping', () => {
    const roots = buildTree([t('a'), t('b')], { a: 'b', b: 'a' });
    expect(roots.length).toBeGreaterThan(0);
  });
});

describe('percent complete', () => {
  it('counts children one level down', () => {
    const [p] = buildTree([t('p'), t('a', { parent: 'p', status: 'completed' }), t('b', { parent: 'p' }), t('c', { parent: 'p' })]);
    expect(p.percent).toBe(33);
  });

  it('rolls a child parent up as its own share', () => {
    // p has: done leaf (1), child parent q at 50% (0.5) -> 75%
    const [p] = buildTree(
      [t('p'), t('a', { parent: 'p', status: 'completed' }), t('q', { parent: 'p' }),
        t('q1', { parent: 'p', status: 'completed' }), t('q2', { parent: 'p' })],
      { q1: 'q', q2: 'q' },
    );
    expect(p.children.find((c) => c.id === 'q')!.percent).toBe(50);
    expect(p.percent).toBe(75);
  });

  it('marks a parent done when every child is done', () => {
    const [p] = buildTree([t('p'), t('a', { parent: 'p', status: 'completed' })]);
    expect(p.done).toBe(true);
    expect(p.percent).toBe(100);
  });
});

describe('due dates', () => {
  it('top-level parent shows the latest due date in its tree; children show their own', () => {
    const [p] = buildTree(
      [t('p', { due: '2026-12-01T00:00:00.000Z' }), t('a', { parent: 'p', due: '2026-12-20T00:00:00.000Z' }),
        t('b', { parent: 'p', due: '2026-12-10T00:00:00.000Z' }), t('g', { parent: 'p', due: '2027-01-05T00:00:00.000Z' })],
      { g: 'b' },
    );
    expect(p.displayDue).toBe('2027-01-05');
    expect(p.children.find((c) => c.id === 'b')!.displayDue).toBe('2026-12-10');
  });

  it('formats dates, adding the year outside the current one', () => {
    const now = new Date(2026, 11, 8);
    expect(formatDue('2026-12-08', now)).toBe('Dec 8');
    expect(formatDue('2027-01-05', now)).toBe('Jan 5, 2027');
  });
});

describe('openOnly', () => {
  it('drops done tasks but keeps their effect on percent', () => {
    const roots = openOnly(buildTree([t('p'), t('a', { parent: 'p', status: 'completed' }), t('b', { parent: 'p' }), t('z', { status: 'completed' })]));
    expect(roots.map((r) => r.id)).toEqual(['p']);
    expect(roots[0].children.map((c) => c.id)).toEqual(['b']);
    expect(roots[0].percent).toBe(50);
  });
});

describe('toggleOpen', () => {
  const roots = buildTree([t('a'), t('b'), t('a1', { parent: 'a' }), t('a2', { parent: 'a' }), t('x', { parent: 'a' })], { x: 'a1' });
  const { ancestorsOf } = indexTree(roots);

  it('opening another top-level parent closes the first', () => {
    expect(toggleOpen(['a'], 'b', ancestorsOf)).toEqual(['b']);
  });
  it('opening a nested parent keeps its ancestors open', () => {
    expect(toggleOpen(['a'], 'a1', ancestorsOf)).toEqual(['a', 'a1']);
  });
  it('closing a parent closes everything under it', () => {
    expect(toggleOpen(['a', 'a1'], 'a', ancestorsOf)).toEqual([]);
  });
});

import { planInsert, toggleChanges } from './tasks';

describe('toggleChanges', () => {
  const raw = [t('p'), t('a', { parent: 'p' }), t('b', { parent: 'p' }), t('g', { parent: 'p' })];
  const deep = { g: 'b' }; // p > a, b > g

  it('ticking a parent ticks every nested task', () => {
    const ch = toggleChanges(raw, deep, 'p');
    expect(ch.map((c) => c.id).sort()).toEqual(['a', 'b', 'g', 'p']);
    expect(ch.every((c) => c.status === 'completed')).toBe(true);
  });

  it('ticking the last open child ticks its ancestors', () => {
    const r = raw.map((x) => (x.id === 'a' ? { ...x, status: 'completed' as const } : x));
    const ch = toggleChanges(r, deep, 'g');
    expect(ch.map((c) => c.id).sort()).toEqual(['b', 'g', 'p']);
  });

  it('unticking a child unticks its done ancestors', () => {
    const r = raw.map((x) => ({ ...x, status: 'completed' as const }));
    const ch = toggleChanges(r, deep, 'g');
    expect(ch).toEqual(expect.arrayContaining([
      { id: 'g', status: 'needsAction' }, { id: 'b', status: 'needsAction' }, { id: 'p', status: 'needsAction' },
    ]));
    expect(ch.find((c) => c.id === 'a')).toBeUndefined();
  });
});

describe('planInsert', () => {
  const raw = [t('p'), t('q'), t('a', { parent: 'p' }), t('g', { parent: 'p' })];
  const deep = { g: 'a' }; // p > a > g

  it('below a top-level task: top level, after it', () => {
    const plan = planInsert(raw, deep, 'p');
    expect(plan.previous).toBe('p');
    expect(plan.googleParent).toBeUndefined();
    expect(plan.deepParent).toBeUndefined();
  });
  it('below a level-1 task: Google subtask of the same parent', () => {
    expect(planInsert(raw, deep, 'a')).toMatchObject({ googleParent: 'p', previous: 'a' });
  });
  it('below a level-2 task: Google holds it under the top-level ancestor, CloudNein keeps the parent', () => {
    expect(planInsert(raw, deep, 'g')).toMatchObject({ googleParent: 'p', previous: 'g', deepParent: 'a' });
  });
  it('with nothing selected: end of the top level', () => {
    expect(planInsert(raw, deep)).toMatchObject({ previous: 'q' });
  });
  it('optimistic position sorts right after the selected task', () => {
    const pos = planInsert(raw, deep, 'p').position;
    expect(pos > 'p' && pos < 'q').toBe(true);
  });
});

import { planInsertChild as pic, planInsertTop as pit } from './tasks';
describe('insert beneath and at the top', () => {
  const r = (id: string, position: string, parent?: string) => ({ id, title: id, position, parent, status: 'needsAction' as const });
  const raw = [r('a', '00000001'), r('b', '00000002'), r('b1', '00000001', 'b'), r('b2', '00000002', 'b')];
  it('beneath a top-level task: its first subtask', () => {
    const p = pic(raw, {}, 'b');
    const t = buildTree([...raw, r('n', p.position, p.googleParent)], {});
    expect(t[1].children.map((c) => c.id)).toEqual(['n', 'b1', 'b2']);
  });
  it('beneath a subtask: nested one deeper, right after it in Google', () => {
    const p = pic(raw, {}, 'b1');
    expect(p).toMatchObject({ googleParent: 'b', previous: 'b1', deepParent: 'b1' });
    const t = buildTree([...raw, r('n', p.position, p.googleParent)], { n: 'b1' });
    expect(t[1].children[0].children.map((c) => c.id)).toEqual(['n']);
  });
  it('at the top: sorts before the first task', () => {
    const p = pit(raw, {});
    const t = buildTree([...raw, r('n', p.position)], {});
    expect(t[0].id).toBe('n');
  });
});

import { planInsertBefore as pib } from './tasks';
describe('insert above a task', () => {
  const r = (id: string, position: string, parent?: string) => ({ id, title: id, position, parent, status: 'needsAction' as const });
  const raw = [r('a', '00000001'), r('b', '00000002'), r('b1', '00000001', 'b'), r('c', '00000002', 'b'), r('b2', '00000003', 'b')];
  const deep = { c: 'b1' }; // a, b(b1(c), b2)
  const shape = (extra: ReturnType<typeof pib>) => {
    const d: Record<string, string> = { ...deep, ...(extra.deepParent ? { n: extra.deepParent } : {}) };
    const str = (ns: ReturnType<typeof buildTree>): string => ns.map((x) => (x.children.length ? `${x.id}(${str(x.children)})` : x.id)).join(',');
    return str(buildTree([...raw, r('n', extra.position, extra.googleParent)], d));
  };
  it('above a top-level task', () => expect(shape(pib(raw, deep, 'b'))).toBe('a,n,b(b1(c),b2)'));
  it('above the first task', () => expect(shape(pib(raw, deep, 'a'))).toBe('n,a,b(b1(c),b2)'));
  it('above a subtask', () => expect(shape(pib(raw, deep, 'b2'))).toBe('a,b(b1(c),n,b2)'));
  it('above a deeper task', () => {
    const p = pib(raw, deep, 'c');
    expect(p).toMatchObject({ googleParent: 'b', previous: 'b1', deepParent: 'b1' });
    expect(shape(p)).toBe('a,b(b1(n,c),b2)');
  });
});

describe('completedByParent', () => {
  const n = (id: string, done: boolean, depth: number, children: TaskNode[] = []): TaskNode => ({ id, title: id, done, depth, children });
  it('groups completed tasks under their open parent, with loose ones first', () => {
    const tree = [
      n('a', false, 0, [n('a1', true, 1, [n('a1x', true, 2)]), n('a2', false, 1, [n('a2x', true, 2)])]),
      n('b', true, 0, [n('b1', true, 1)]),
    ];
    const g = completedByParent(tree);
    expect(g.map((x) => [x.parent?.id, x.tasks.map((t) => t.id)])).toEqual([[undefined, ['b']], ['a', ['a1']], ['a2', ['a2x']]]);
    expect(g[1].tasks[0].depth).toBe(0);
    expect(g[1].tasks[0].children[0].depth).toBe(1);
  });
  it('leaves out tasks still shown above', () => {
    expect(completedByParent([n('a', true, 0)], new Set(['a']))).toEqual([]);
  });
});
