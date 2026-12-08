import { useEffect, useMemo, useState } from 'react';
import type { ListGroup } from '../core/lists';
import { indexTree, toggleOpen, type TaskNode } from '../core/tasks';
import { BranchIcon, PlusIcon } from './icons';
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
}

/** Open tasks still to do, as the list shows them (a parent counts once). */
const remaining = (nodes: TaskNode[]) => nodes.filter((t) => !t.done).length;

export function Column(p: Props) {
  const [openPath, setOpenPath] = useState<string[]>([]);
  const [infoId, setInfoId] = useState<string>();
  const [dragOver, setDragOver] = useState(false);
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
      className={`column${p.focused ? ' focused' : ''}${p.blurred ? ' blurred' : ''}${dragOver ? ' drag-over' : ''}${p.current ? ' current' : ''}`}
      style={{ left: `${p.slot * (100 / 3)}%` }}
      aria-label={p.name}
      onPointerDown={p.onActivate}
      onDragOver={(e) => { if (accepts(e)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; setDragOver(true); } }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragOver(false); }}
      onDrop={(e) => {
        setDragOver(false);
        const id = droppedId(e);
        if (id && p.onDropTask) { e.preventDefault(); p.onDropTask(id); }
      }}
    >
      <header className="col-head">
        <h2>
          <button onClick={p.onHeaderClick} aria-pressed={p.focused}>
            <span>{p.name}</span>
            <span className="left">{left ? `${left} to do` : all.length ? 'All done' : ''}</span>
          </button>
        </h2>
        <div className="progress" role="progressbar" aria-valuenow={p.progress} aria-valuemin={0} aria-valuemax={100} aria-label={`${p.name} complete`}>
          <div style={{ width: `${p.progress}%` }} />
        </div>
      </header>
      <div className="col-body" role="tree" aria-label={`${p.name} tasks`}>
        {p.groups.map((g) => (
          <div key={g.key} className="group">
            {g.label && <div className="cluster-label"><BranchIcon /><span>{g.label}</span></div>}
            {g.tasks.map((t) => (
              <TaskRow key={t.id} node={t} openPath={openPath} infoId={infoId}
                onInfoClick={(n) => setInfoId((cur) => (cur === n.id ? undefined : n.id))} actions={actions} />
            ))}
          </div>
        ))}
        {!all.length && p.emptyText && <div className="empty-note">{p.emptyText}</div>}
        <button className="new-task" onClick={p.onNewTask}>
          <PlusIcon />New task<span className="hint">or just start typing</span>
        </button>
        <div className="ruled" aria-hidden="true" />
      </div>
    </section>
  );
}
