import type React from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { play } from './sound';
import type { ListGroup } from '../core/lists';
import { indexTree, toggleOpen, type TaskNode } from '../core/tasks';
import { BranchIcon, PlusIcon, UpIcon } from './icons';
import { currentDrag, DRAG_PREFIX, DRAG_TYPE, TaskRow, type RowActions } from './TaskRow';

interface Props {
  name: string;
  groups: ListGroup[];
  /** 0 to 100, for the header's progress line. */
  progress: number;
  slot: number;
  focused: boolean;
  blurred: boolean;
  onHeaderClick(): void;
  emptyText?: string;
  /** Shown above a + button when the list has no tasks. */
  emptyPrompt?: string;
  /** Plays the "all done" moment over this list. */
  celebrate?: boolean;
  /** Centre stage for one task's nested tasks: go up to its parent. */
  onUp?(): void;
  upLabel?: string;
  /** Shown under the title, e.g. a centre-stage task's details. */
  headExtra?: React.ReactNode;
  /** Extra class, e.g. for the centre-stage task view. */
  extraClass?: string;
  /** No pulling to add while a new task is being typed. */
  pullOff?: boolean;
  actions: RowActions;
  /** Opens the branches above this task so it can be seen (a new task, say). */
  revealId?: string;
  onNewTask(): void;
  /** Set on lists that accept tasks dragged in from another list. */
  onDropTask?(taskId: string): void;
  /** Marks this list as the one typing adds to. */
  onActivate(): void;
  /** The list shown on a phone, where only one fits. */
  current?: boolean;
  /** Pulling down over a task adds a new one above it. */
  onPullAdd?(aboveId?: string): void;
}

/** How far (px of trackpad travel) to pull down at the top of a list to add a task. */
const PULL_AT = 80;
/** How long the pointer must rest on a task before a pull works in a scrolled list. */
const REST_MS = 500;

/** Open tasks still to do, as the list shows them (a parent counts once). */
const remaining = (nodes: TaskNode[]) => nodes.filter((t) => !t.done).length;

export function Column(p: Props) {
  const [openPath, setOpenPath] = useState<string[]>([]);
  const [infoId, setInfoId] = useState<string>();
  const [dragOver, setDragOver] = useState(false);
  const pullRef = useRef({ total: 0, timer: 0, quietUntil: 0, wrap: null as HTMLElement | null });
  /** Opens a gap above the hovered task while pulling, so you see where the new task goes. */
  const setPull = (v: number, wrap?: HTMLElement | null) => {
    const r = pullRef.current;
    if (r.wrap && r.wrap !== wrap) { r.wrap.style.removeProperty('--pull'); r.wrap.classList.remove('pulling'); }
    r.wrap = v ? wrap ?? r.wrap : null;
    if (r.wrap) { r.wrap.style.setProperty('--pull', `${Math.round(v * 0.6)}px`); r.wrap.classList.add('pulling'); }
    else if (wrap) { wrap.style.removeProperty('--pull'); wrap.classList.remove('pulling'); }
  };
  /**
   * Pull to add: with the list already at its top, pulling further down over
   * the tasks (two fingers moving down) reveals a new task at the top.
   */
  const bodyRef = useRef<HTMLDivElement>(null);
  // An open info panel closes, smoothly, when you click anywhere outside it.
  useEffect(() => {
    if (!infoId) return;
    const away = (e: PointerEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest('.info-panel, .info-btn, .dialog-back')) return;
      play('close');
      setInfoId(undefined);
    };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [infoId]);
  const onPullAdd = useRef(p.onPullAdd);
  onPullAdd.current = p.pullOff ? undefined : p.onPullAdd;
  /**
   * Pull to add. At the top of a list, pulling down over a task adds above it.
   * Anywhere else, rest the pointer on a task for a moment first, so a quick
   * scroll up still scrolls. Native listener: the pull has to stop the scroll.
   */
  useEffect(() => {
    const body = bodyRef.current;
    if (!body) return;
    const g = { lastMove: 0, lastWheel: 0, pulling: false };
    const onMove = () => { g.lastMove = Date.now(); };
    const onWheel = (e: WheelEvent) => {
      const r = pullRef.current;
      const now = Date.now();
      const gestureStart = now - g.lastWheel > 200;
      const sinceWheel = now - g.lastWheel;
      g.lastWheel = now;
      if (!onPullAdd.current || now < r.quietUntil) return;
      const wrapEl = (e.target as HTMLElement).closest<HTMLElement>('.swipe-wrap');
      const over = wrapEl?.querySelector<HTMLElement>(':scope > .row');
      if (gestureStart) {
        // A rest: pointer still and no scrolling for half a second.
        const rested = now - g.lastMove >= REST_MS && sinceWheel >= REST_MS;
        g.pulling = !!over && e.deltaY < 0 && Math.abs(e.deltaY) >= Math.abs(e.deltaX) && (body.scrollTop <= 0 || rested);
      }
      if (!g.pulling || !over || e.deltaY >= 0) {
        if (r.total) { r.total = 0; setPull(0, r.wrap); }
        g.pulling = false;
        return;
      }
      e.preventDefault(); // this gesture is a pull, not a scroll
      r.total = Math.min(PULL_AT, r.total - e.deltaY);
      setPull(r.total, wrapEl);
      window.clearTimeout(r.timer);
      if (r.total >= PULL_AT) {
        r.total = 0; setPull(0, r.wrap);
        r.quietUntil = now + 700; // ignore the rest of the gesture's momentum
        g.pulling = false;
        onPullAdd.current(over.dataset.id);
        return;
      }
      r.timer = window.setTimeout(() => { r.total = 0; setPull(0, r.wrap); }, 160);
    };
    body.addEventListener('wheel', onWheel, { passive: false });
    body.addEventListener('pointermove', onMove);
    return () => { body.removeEventListener('wheel', onWheel); body.removeEventListener('pointermove', onMove); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const all = useMemo(() => p.groups.flatMap((g) => g.tasks), [p.groups]);
  const left = useMemo(() => remaining(all), [all]);
  const { ancestorsOf } = useMemo(() => indexTree(all), [all]);

  useEffect(() => {
    if (!p.revealId) return;
    const anc = ancestorsOf(p.revealId);
    if (anc.length) setOpenPath((cur) => (anc.every((a) => cur.includes(a)) ? cur : anc));
  }, [p.revealId, ancestorsOf]);

  const actions: RowActions = {
    ...p.actions,
    onSelect(node: TaskNode, clicks: number) {
      p.actions.onSelect(node, clicks);
      if (infoId && infoId !== node.id) setInfoId(undefined);
      // The second click of a double-click edits the title; it shouldn't close the branch again.
      if (node.children.length && clicks < 2) setOpenPath((cur) => toggleOpen(cur, node.id, ancestorsOf));
    },
    onDropOn(target, zone) {
      p.actions.onDropOn?.(target, zone);
      // Open the branch a task was nested into, so it stays in sight.
      if (zone === 'inside') setOpenPath([...ancestorsOf(target.id), target.id]);
    },
  };

  // Some browsers hide custom drag types until the drop, so accept plain text too and check it on drop.
  const accepts = (e: React.DragEvent) =>
    !!p.onDropTask && currentDrag?.list !== p.actions.listKey && (e.dataTransfer.types.includes(DRAG_TYPE) || e.dataTransfer.types.includes('text/plain'));
  const droppedId = (e: React.DragEvent) => {
    const id = e.dataTransfer.getData(DRAG_TYPE);
    if (id) return id;
    const text = e.dataTransfer.getData('text/plain');
    return text.startsWith(DRAG_PREFIX) ? text.slice(DRAG_PREFIX.length) : '';
  };

  return (
    <section
      className={`column${p.focused ? ' focused' : ''}${p.blurred ? ' blurred' : ''}${dragOver ? ' drag-over' : ''}${p.current ? ' current' : ''}${p.extraClass ? ` ${p.extraClass}` : ''}`}
      style={{ left: `${p.slot * (100 / 3)}%` }}
      aria-label={p.name}
      data-key={p.actions.listKey}
      onPointerDown={p.onActivate}
      inert={p.blurred || undefined}
      onDragOver={(e) => { if (accepts(e)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; setDragOver(true); } }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragOver(false); }}
      onDrop={(e) => {
        setDragOver(false);
        const id = droppedId(e);
        if (id && p.onDropTask) { e.preventDefault(); p.onDropTask(id); }
      }}
    >
      <header className="col-head">
        {p.onUp && (
          <button className="up-crumb" onClick={p.onUp} title="Up a level">
            <UpIcon /><span>{p.upLabel}</span>
          </button>
        )}
        <h2>
          <button onClick={p.onHeaderClick} aria-pressed={p.focused}>
            <span>{p.name}</span>
            <span className="left">{left ? `${left} to do` : all.length ? 'All done' : ''}</span>
          </button>
        </h2>
        {p.headExtra}
        <div className="progress" role="progressbar" aria-valuenow={p.progress} aria-valuemin={0} aria-valuemax={100} aria-label={`${p.name} complete`}>
          <div style={{ width: `${p.progress}%` }} />
        </div>
      </header>
      <div className="col-body" role="tree" aria-label={`${p.name} tasks`} ref={bodyRef}>
        {p.groups.map((g) => (
          <div key={g.key} className={`group${g.key.startsWith('done-') ? ' done-group' : ''}`}>
            {g.heading && <div className="section-heading">{g.heading}</div>}
            {g.label && <div className="cluster-label"><BranchIcon /><span>{g.label}</span></div>}
            {g.tasks.map((t) => (
              <TaskRow key={t.id} node={t} openPath={openPath} infoId={infoId}
                onInfoClick={(n) => { play(infoId === n.id ? 'close' : 'open'); setInfoId((cur) => (cur === n.id ? undefined : n.id)); }} actions={actions} />
            ))}
          </div>
        ))}
        {!all.length && p.emptyText && <div className="empty-note">{p.emptyText}</div>}
        {!all.length && p.emptyPrompt ? (
          <div className="empty-state">
            <p>{p.emptyPrompt}</p>
            <button className="round-btn add-first" onClick={p.onNewTask} aria-label="Add a task"><PlusIcon /></button>
          </div>
        ) : (
          <button className="new-task" onClick={p.onNewTask}>Start typing</button>
        )}
        {p.celebrate && <div className="celebrate" aria-live="polite"><span className="ok-hand" role="img" aria-label="All done">👌</span></div>}
        <div className="ruled" aria-hidden="true" />
      </div>
    </section>
  );
}
