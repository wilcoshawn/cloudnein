import { formatDue, type TaskNode } from '../core/tasks';
import { BranchIcon, CalendarIcon, CheckIcon, InfoIcon } from './icons';

interface Props {
  node: TaskNode;
  openPath: string[];
  selectedId?: string;
  infoId?: string;
  onRowClick(node: TaskNode): void;
  onInfoClick(node: TaskNode): void;
}

export function TaskRow({ node, openPath, selectedId, infoId, onRowClick, onInfoClick }: Props) {
  const hasKids = node.children.length > 0;
  const open = openPath.includes(node.id);
  const selected = selectedId === node.id;
  const showInfo = infoId === node.id;

  return (
    <>
      <div
        className={`row depth-${Math.min(node.depth, 2)}${selected ? ' selected' : ''}${node.done ? ' done' : ''}`}
        style={{ paddingLeft: 20 + node.depth * 22 }}
        onClick={() => onRowClick(node)}
        aria-expanded={hasKids ? open : undefined}
        role="treeitem"
        aria-selected={selected}
        aria-level={node.depth + 1}
      >
        {/* Ticking arrives in milestone 2; the box shows the state for now. */}
        <span className="check" aria-label={node.done ? 'Done' : 'Not done'} role="img">
          {node.done && <CheckIcon />}
        </span>
        <span className="title-wrap">
          <span className="title">{node.title}</span>
          {selected && (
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
          {node.displayDue && (
            <span className="due"><CalendarIcon />{formatDue(node.displayDue)}</span>
          )}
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
              <TaskRow key={c.id} node={c} openPath={openPath} selectedId={selectedId} infoId={infoId}
                onRowClick={onRowClick} onInfoClick={onInfoClick} />
            ))}
          </div>
        </div>
      )}
    </>
  );
}
