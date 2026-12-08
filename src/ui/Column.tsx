import { useMemo, useState } from 'react';
import { indexTree, toggleOpen, type TaskNode } from '../core/tasks';
import { PlusIcon } from './icons';
import { TaskRow } from './TaskRow';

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
}

export function Column({ name, tasks, progress, slot, focused, blurred, onHeaderClick, emptyText }: Props) {
  const [openPath, setOpenPath] = useState<string[]>([]);
  const [selectedId, setSelectedId] = useState<string>();
  const [infoId, setInfoId] = useState<string>();
  const { ancestorsOf } = useMemo(() => indexTree(tasks), [tasks]);

  const onRowClick = (node: TaskNode) => {
    setSelectedId(node.id);
    if (infoId && infoId !== node.id) setInfoId(undefined);
    if (node.children.length) setOpenPath((p) => toggleOpen(p, node.id, ancestorsOf));
  };
  const onInfoClick = (node: TaskNode) => setInfoId((cur) => (cur === node.id ? undefined : node.id));

  return (
    <section
      className={`column${blurred ? ' blurred' : ''}`}
      style={{ left: `${slot * (100 / 3)}%` }}
      aria-label={name}
    >
      <header className="col-head">
        <h2>
          <button onClick={onHeaderClick} aria-pressed={focused}>{name}</button>
        </h2>
        <div className="progress" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100} aria-label={`${name} complete`}>
          <div style={{ width: `${progress}%` }} />
        </div>
      </header>
      <div className="col-body" role="tree" aria-label={`${name} tasks`}>
        {tasks.map((t) => (
          <TaskRow key={t.id} node={t} openPath={openPath} selectedId={selectedId} infoId={infoId}
            onRowClick={onRowClick} onInfoClick={onInfoClick} />
        ))}
        {!tasks.length && emptyText && <div className="empty-note">{emptyText}</div>}
        <button className="new-task" disabled title="Adding tasks arrives in milestone 2">
          <PlusIcon />New task<span className="hint">or just start typing</span>
        </button>
        <div className="ruled" aria-hidden="true" />
      </div>
    </section>
  );
}
