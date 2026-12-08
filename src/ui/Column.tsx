import { useEffect, useMemo, useState } from 'react';
import { indexTree, toggleOpen, type TaskNode } from '../core/tasks';
import { PlusIcon } from './icons';
import { TaskRow, type RowActions } from './TaskRow';

interface Props {
  name: string;
  tasks: TaskNode[];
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
  /** Null hides the button's action until the list supports adding. */
  onNewTask: (() => void) | null;
}

export function Column(p: Props) {
  const [openPath, setOpenPath] = useState<string[]>([]);
  const [infoId, setInfoId] = useState<string>();
  const { ancestorsOf } = useMemo(() => indexTree(p.tasks), [p.tasks]);

  useEffect(() => {
    if (!p.revealId) return;
    const anc = ancestorsOf(p.revealId);
    if (anc.length) setOpenPath((cur) => (anc.every((a) => cur.includes(a)) ? cur : anc));
  }, [p.revealId, ancestorsOf]);

  const actions: RowActions = {
    ...p.actions,
    onSelect(node, clicks) {
      p.actions.onSelect(node, clicks);
      if (infoId && infoId !== node.id) setInfoId(undefined);
      // The second click of a double-click edits the title; it shouldn't close the branch again.
      if (node.children.length && clicks < 2) setOpenPath((cur) => toggleOpen(cur, node.id, ancestorsOf));
    },
  };

  return (
    <section className={`column${p.blurred ? ' blurred' : ''}`} style={{ left: `${p.slot * (100 / 3)}%` }} aria-label={p.name}>
      <header className="col-head">
        <h2><button onClick={p.onHeaderClick} aria-pressed={p.focused}>{p.name}</button></h2>
        <div className="progress" role="progressbar" aria-valuenow={p.progress} aria-valuemin={0} aria-valuemax={100} aria-label={`${p.name} complete`}>
          <div style={{ width: `${p.progress}%` }} />
        </div>
      </header>
      <div className="col-body" role="tree" aria-label={`${p.name} tasks`}>
        {p.tasks.map((t) => (
          <TaskRow key={t.id} node={t} openPath={openPath} infoId={infoId}
            onInfoClick={(n) => setInfoId((cur) => (cur === n.id ? undefined : n.id))} actions={actions} />
        ))}
        {!p.tasks.length && p.emptyText && <div className="empty-note">{p.emptyText}</div>}
        <button
          className="new-task"
          disabled={!p.onNewTask}
          title={p.onNewTask ? undefined : 'Adding to this list arrives in milestone 3'}
          onClick={p.onNewTask ?? undefined}
        >
          <PlusIcon />New task<span className="hint">or just start typing</span>
        </button>
        <div className="ruled" aria-hidden="true" />
      </div>
    </section>
  );
}
