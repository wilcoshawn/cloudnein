import { describe, expect, it } from 'vitest';
import { addEntries, buildListView, carryOver, members, msUntilMidnight, periods, removeEntries, type ListEntry } from './lists';
import { buildTree, type RawTask } from './tasks';

const t = (id: string, extra: Partial<RawTask> = {}): RawTask => ({ id, title: id, position: id, status: 'needsAction', ...extra });
const due = (d: string) => `${d}T00:00:00.000Z`;
// Tuesday, December 8, 2026, 10am local. Week: Mon Dec 7 to Sun Dec 13.
const NOW = new Date(2026, 11, 8, 10);

describe('periods', () => {
  it('finds today and the Monday-to-Sunday week', () => {
    expect(periods(NOW)).toEqual({ today: '2026-12-08', weekStart: '2026-12-07', weekEnd: '2026-12-13' });
  });
  it('treats Sunday as the end of the week, not the start', () => {
    expect(periods(new Date(2026, 11, 13, 23)).weekStart).toBe('2026-12-07');
    expect(periods(new Date(2026, 11, 14, 0, 1)).weekStart).toBe('2026-12-14');
  });
  it('counts down to midnight', () => {
    expect(msUntilMidnight(new Date(2026, 11, 8, 23, 59))).toBe(60_000);
  });
});

describe('members', () => {
  const tree = buildTree([
    t('a', { due: due('2026-12-08') }), // due today
    t('b', { due: due('2026-12-11') }), // due this week
    t('c', { due: due('2026-12-20') }), // later
    t('d'),
  ]);

  it('adds tasks due today to Today, and tasks due this week to This Week', () => {
    expect([...members(tree, [], 'today', NOW)]).toEqual(['a']);
    expect([...members(tree, [], 'week', NOW)].sort()).toEqual(['a', 'b']);
  });

  it('adds tasks dragged in for the current period only', () => {
    const entries: ListEntry[] = [
      { taskId: 'd', list: 'week', period: '2026-12-07', hidden: false },
      { taskId: 'c', list: 'week', period: '2026-11-30', hidden: false }, // last week: gone
    ];
    expect(members(tree, entries, 'week', NOW).has('d')).toBe(true);
    expect(members(tree, entries, 'week', NOW).has('c')).toBe(false);
  });

  it('a task taken out stays out, even when due', () => {
    const entries = removeEntries('a', 'today', NOW);
    expect(members(tree, entries, 'today', NOW).has('a')).toBe(false);
    expect(members(tree, entries, 'week', NOW).has('a')).toBe(true);
  });

  it('everything in Today is also in This Week', () => {
    const entries = addEntries('d', 'today', NOW);
    expect(members(tree, entries, 'today', NOW).has('d')).toBe(true);
    expect(members(tree, entries, 'week', NOW).has('d')).toBe(true);
  });

  it("yesterday's Today entries no longer count (the midnight reset)", () => {
    const entries = addEntries('d', 'today', new Date(2026, 11, 7, 15));
    expect(members(tree, entries, 'today', NOW).has('d')).toBe(false);
  });
});

describe('buildListView', () => {
  const tree = buildTree(
    [
      t('elm'), t('sw', { parent: 'elm', due: due('2026-12-09') }), t('fi', { parent: 'elm' }), t('kc', { parent: 'elm', due: due('2026-12-11') }),
      t('adm'), t('rq', { parent: 'adm', due: due('2026-12-08') }),
      t('cw'), t('tx', { due: due('2026-12-10'), status: 'completed' }),
    ],
    { fi: 'sw' },
  );

  it('a parent brings its children along, without showing them twice', () => {
    const v = buildListView(tree, new Set(['sw', 'fi']), 'today');
    expect(v.groups[0].tasks.map((n) => n.id)).toEqual(['sw']);
    expect(v.groups[0].tasks[0].children.map((n) => n.id)).toEqual(['fi']);
    expect(v.groups[0].tasks[0].depth).toBe(0);
  });

  it('Today: most urgent first, no due date last, done at the bottom', () => {
    const v = buildListView(tree, new Set(['cw', 'sw', 'rq', 'tx']), 'today');
    expect(v.groups[0].tasks.map((n) => n.id)).toEqual(['rq', 'sw', 'cw', 'tx']);
  });

  it("a child shown alone carries its parent's name", () => {
    const v = buildListView(tree, new Set(['rq']), 'today');
    expect(v.crumbs.get('rq')).toBe('adm');
  });

  it('This Week: tasks from the same top-level parent cluster under its name', () => {
    const v = buildListView(tree, new Set(['sw', 'kc', 'rq', 'cw']), 'week');
    expect(v.crumbs.size).toBe(0);
    expect(v.groups.map((g) => g.label ?? '(loose)')).toEqual(['adm', 'elm', '(loose)']);
    expect(v.groups.find((g) => g.label === 'elm')!.tasks.map((n) => n.id)).toEqual(['sw', 'kc']);
  });

  it('progress counts finished tasks in the list', () => {
    expect(buildListView(tree, new Set(['cw', 'tx']), 'week').progress).toBe(50);
  });
});

describe('carryOver', () => {
  const tree = buildTree([t('open'), t('done', { status: 'completed' })]);
  it("moves yesterday's open Today tasks into This Week, not done ones", () => {
    const yesterday = new Date(2026, 11, 7, 9);
    const entries: ListEntry[] = [
      { taskId: 'open', list: 'today', period: periods(yesterday).today, hidden: false },
      { taskId: 'done', list: 'today', period: periods(yesterday).today, hidden: false },
    ];
    expect(carryOver(tree, entries, NOW)).toEqual([{ taskId: 'open', list: 'week', period: '2026-12-07', hidden: false }]);
  });
  it('does nothing for tasks already in This Week', () => {
    const entries = addEntries('open', 'today', new Date(2026, 11, 7, 9)); // adds week entry too
    expect(carryOver(tree, entries, NOW)).toEqual([]);
  });
});

import { arrange as arrangeT } from './lists';
describe('arrange (manual order)', () => {
  const n = (id: string, due?: string, done = false) => ({ id, title: id, due, displayDue: due, done, depth: 0, children: [] });
  it('keeps your order and slots new arrivals in by due date', () => {
    const tasks = [n('a', '2026-12-10'), n('b', '2026-12-09'), n('c', '2026-12-12'), n('new', '2026-12-11'), n('x', undefined, true)];
    const keys = new Map([['c', '1'], ['a', '2'], ['b', '3']]);
    
    const ids = arrangeT(tasks, keys).map((t) => t.id);
    expect(ids.filter((i) => i !== 'new')).toEqual(['c', 'a', 'b', 'x']);
    expect(ids.at(-1)).toBe('x');
  });
  it('a no-date arrival goes to the end of the open tasks', () => {
    const ids = arrangeT([n('a', '2026-12-10'), n('z')], new Map([['a', '1']])).map((t) => t.id);
    expect(ids).toEqual(['a', 'z']);
  });
});
