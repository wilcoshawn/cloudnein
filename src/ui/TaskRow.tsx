import { useEffect, useRef } from 'react';
import { formatDue, type TaskNode } from '../core/tasks';
import { BranchIcon, CalendarIcon, CheckIcon, InfoIcon } from './icons';

/** What a row can ask the app to do. */
export interface RowActions {
  selectedId?: string;
  editingId?: string;
  /** Ids fading out of the list after being ticked. */
  leaving: ReadonlySet<string>;
  isDraft(id: string): boolean;
  onSelect(node: TaskNode, clickCount: number): void;
  onToggle(id: string): void;
  onStartEdit(id: string): void;
  onCommit(id: string, title: string): void;
  onCancel(id: string): void;
  /** Save, then start a new task right below this one. */
  onCommitAndNew(id: string, title: string): void;
}

interface Props {
  node: TaskNode;
  openPath: string[];
  infoId?: string;
  onInfoClick(node: TaskNode): void;
  actions: RowActions;
}

export function TaskRow({ node, openPath, infoId, onInfoClick, actions }: Props) {
  const hasKids = node.children.length > 0;
  const open = openPath.includes(node.id);
  const selected = actions.selectedId === node.id;
  const editing = actions.editingId === node.id;
  const draft = actions.isDraft(node.id);
  const showInfo = infoId === node.id && !draft;
  const cls = ['row', `depth-${Math.min(node.depth, 2)}`, selected && 'selected', node.done && 'done', node.done && actions.leaving.has(node.id) && 'leaving']
    .filter(Boolean).join(' ');

  return (
    <>
      <div
        className={cls}
        style={{ paddingLeft: 20 + node.depth * 22 }}
        onClick={(e) => actions.onSelect(node, e.detail)}
        aria-expanded={hasKids ? open : undefined}
        role="treeitem"
        aria-selected={selected}
        aria-level={node.depth + 1}
      >
        <button
          className="check"
          aria-label={`${node.done ? 'Mark not done' : 'Mark done'}: ${node.title || 'new task'}`}
          aria-pressed={node.done}
          disabled={draft}
          onClick={(e) => { e.stopPropagation(); actions.onToggle(node.id); }}
        >
          <CheckIcon />
        </button>
        <span className="title-wrap">
          {editing ? (
            <TitleInput node={node} actions={actions} />
          ) : (
            <span className="title" onDoubleClick={(e) => { e.stopPropagation(); actions.onStartEdit(node.id); }}>
              {node.title}
            </span>
          )}
          {selected && !editing && !draft && (
            <button
              className="info-btn"
              aria-label="Task details"
              aria-pressed={showInfo}
              onClick={(e) => { e.stopPropagation(); onInfoClick(node); }}
            >
              <InfoIcon />
            </button>
          )}
        </span>
        <span className="meta">
          {hasKids && (
            <>
              <span className="meta-icon" title="Has nested tasks"><BranchIcon /></span>
              <span className="pct">{node.percent}%</span>
            </>
          )}
          {node.displayDue && <span className="due"><CalendarIcon />{formatDue(node.displayDue)}</span>}
        </span>
      </div>

      <div className={`expand${showInfo ? ' open' : ''}`}>
        <div className="expand-inner">
          <div className="info-panel" style={{ paddingLeft: 50 + node.depth * 22 }}>
            <div className="info-label">Details</div>
            <p>{node.notes || 'No details yet.'}</p>
            <p className="info-later">Images, links, comments and colour arrive in milestone 5.</p>
          </div>
        </div>
      </div>

      {hasKids && (
        <div className={`expand${open ? ' open' : ''}`} role="group">
          <div className="expand-inner">
            {node.children.map((c) => (
              <TaskRow key={c.id} node={c} openPath={openPath} infoId={infoId} onInfoClick={onInfoClick} actions={actions} />
            ))}
          </div>
        </div>
      )}
    </>
  );
}

function TitleInput({ node, actions }: { node: TaskNode; actions: RowActions }) {
  const ref = useRef<HTMLInputElement>(null);
  const done = useRef(false);
  useEffect(() => {
    const el = ref.current!;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, []);
  const finish = (fn: () => void) => { if (!done.current) { done.current = true; fn(); } };

  return (
    <input
      ref={ref}
      className="title-input"
      defaultValue={node.title}
      aria-label="Task title"
      placeholder="New task"
      onClick={(e) => e.stopPropagation()}
      onBlur={(e) => finish(() => actions.onCommit(node.id, e.currentTarget.value))}
      onKeyDown={(e) => {
        const v = e.currentTarget.value;
        if ((e.metaKey || e.ctrlKey) && (e.key === 'Enter' || e.key.toLowerCase() === 'n')) {
          e.preventDefault();
          finish(() => actions.onCommitAndNew(node.id, v));
        } else if (e.key === 'Enter') {
          e.preventDefault();
          finish(() => actions.onCommit(node.id, v));
        } else if (e.key === 'Escape') {
          e.preventDefault();
          finish(() => actions.onCancel(node.id));
        }
      }}
    />
  );
}
