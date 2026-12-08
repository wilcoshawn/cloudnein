import { useEffect, useRef, useState } from 'react';
import type { DropZone } from '../core/move';
import { formatDue, type TaskNode } from '../core/tasks';
import { shade } from '../core/extras';
import { InfoPanel, type InfoActions } from './InfoPanel';
import { SWIPE_AT, useSwipe } from './useSwipe';
import { play } from './sound';
import { BranchIcon, CalendarIcon, CheckIcon, CloseIcon, ExpandIcon, InfoIcon, LockIcon, TrashIcon } from './icons';

/** Drag data type for a task id. */
export const DRAG_TYPE = 'application/x-cloudnein-task';
/** Plain-text fallback for browsers that drop custom drag types. */
export const DRAG_PREFIX = 'cloudnein-task:';

/** The task being dragged and the list it came from (drag data can't be read until the drop). */
export let currentDrag: { list: string; id: string } | null = null;

/** Top quarter drops above, bottom quarter below, the middle nests inside. */
const zoneAt = (e: React.DragEvent): DropZone => {
  const r = e.currentTarget.getBoundingClientRect();
  const f = (e.clientY - r.top) / r.height;
  return f < 0.25 ? 'before' : f > 0.75 ? 'after' : 'inside';
};

/** What a row can ask the app to do. */
export interface RowActions {
  /** Which list these rows are in; the same task can show in several lists. */
  listKey: string;
  selectedId?: string;
  /** `${listKey}:${taskId}` of the title being edited, so only one list shows the input. */
  editingKey?: string;
  /** Parent's name for a child shown on its own. */
  crumbs?: Map<string, string>;
  /** Tasks at the top of the list; only these can be taken out of it. */
  removable?: Set<string>;
  onRemove?(id: string): void;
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
  /** The drop this row would accept for the current drag at `zone` (maybe a different zone), or null. */
  dropFor?(target: TaskNode, zone: DropZone): DropZone | null;
  onDropOn?(target: TaskNode, zone: DropZone): void;
  info: InfoActions;
  /** Asks to delete the task: the app may confirm first, or refuse if it's locked. */
  onDelete(id: string): void;
  /** The task sliding away after a delete. */
  removingId?: string;
  /** Shows a locked parent's nested tasks on centre stage. */
  onZoom?(id: string): void;
  /** A task just added, and how it enters. */
  enteringId?: string;
  enteringKind?: 'tilt' | 'grow';
}

interface Props {
  node: TaskNode;
  openPath: string[];
  infoId?: string;
  onInfoClick(node: TaskNode): void;
  actions: RowActions;
}

/** How long a press lasts before it opens the details. */
const HOLD_MS = 450;

export function TaskRow({ node, openPath, infoId, onInfoClick, actions }: Props) {
  const [hint, setHint] = useState<DropZone | null>(null);
  const hasKids = node.children.length > 0;
  const family = actions.info.familyOf(node.id);
  const open = openPath.includes(node.id);
  const selected = actions.selectedId === node.id;
  const editing = actions.editingKey === `${actions.listKey}:${node.id}`;
  const crumb = actions.crumbs?.get(node.id);
  const removable = !!actions.onRemove && !!actions.removable?.has(node.id);
  const draft = actions.isDraft(node.id);
  const showInfo = infoId === node.id && !draft;
  // Press and hold a row to open its details.
  const hold = useRef<{ t: number; x: number; y: number } | null>(null);
  const held = useRef(false);
  const cancelHold = () => { if (hold.current) { clearTimeout(hold.current.t); hold.current = null; } };
  useEffect(() => cancelHold, []);
  const swipe = useSwipe(!draft && !editing, () => actions.onToggle(node.id), () => actions.onDelete(node.id));
  const removing = actions.removingId === node.id;
  const dx = removing ? 0 : swipe.dx;
  const locked = !!actions.info.extras(node.id).locked;
  const entering = actions.enteringId === node.id ? actions.enteringKind : undefined;
  // A tick when a swipe has gone far enough to act.
  const armed = dx > 0 ? dx >= SWIPE_AT : dx < 0 && swipe.deleteArmed(dx);
  const wasArmed = useRef(false);
  useEffect(() => { if (armed && !wasArmed.current) play('arm'); wasArmed.current = armed; }, [armed]);
  const [panelMounted, setPanelMounted] = useState(false);
  useEffect(() => { if (showInfo) setPanelMounted(true); }, [showInfo]);
  const cls = ['row', `depth-${Math.min(node.depth, 2)}`, selected && 'selected', node.done && 'done', node.done && actions.leaving.has(node.id) && 'leaving', hint && `drop-${hint}`]
    .filter(Boolean).join(' ');

  return (
    <>
      <div className={`swipe-wrap${dx ? ' swiping' : ''}${removing ? ' removing' : ''}${entering ? ` enter-${entering}` : ''}`} onWheel={swipe.onWheel}>
      {dx !== 0 && (
        <div className={`swipe-under ${dx > 0 ? 'right' : 'left'}${(dx > 0 ? dx >= SWIPE_AT : swipe.deleteArmed(dx)) ? ' armed' : ''}`} aria-hidden="true">
          {dx > 0 ? <><CheckIcon /><span>{node.done ? 'Not done' : 'Done'}</span></> : <><span>Delete</span><TrashIcon /></>}
        </div>
      )}
      <div
        className={cls}
        data-id={node.id}
        data-parent={node.parentId}
        {...swipe.bind}
        onPointerDown={(e) => {
          swipe.bind.onPointerDown?.(e);
          held.current = false;
          cancelHold();
          if (draft || editing || e.button !== 0 || (e.target as HTMLElement).closest('button, input, textarea, a')) return;
          const t = window.setTimeout(() => {
            hold.current = null;
            held.current = true;
            if (!showInfo) { play('open'); onInfoClick(node); }
          }, HOLD_MS);
          hold.current = { t, x: e.clientX, y: e.clientY };
        }}
        onPointerMove={(e) => {
          swipe.bind.onPointerMove?.(e);
          const h = hold.current;
          if (h && Math.hypot(e.clientX - h.x, e.clientY - h.y) > 6) cancelHold();
        }}
        onPointerUp={(e) => { swipe.bind.onPointerUp?.(e); cancelHold(); }}
        onPointerCancel={(e) => { swipe.bind.onPointerCancel?.(); cancelHold(); }}
        onContextMenu={(e) => { if (held.current) e.preventDefault(); }}
        style={{
          paddingLeft: 20 + node.depth * 22,
          ...(family && { background: shade(family, node.depth) }),
          ...(removing
            ? { transform: 'translateX(-100%)' }
            : (dx || swipe.settling) && { transform: `translateX(${dx}px)`, transition: dx && !swipe.settling ? 'none' : undefined }),
        }}
        onClick={(e) => { if (held.current) { held.current = false; return; } actions.onSelect(node, e.detail); }}
        draggable={!draft && !editing}
        onDragStart={(e) => {
          cancelHold();
          e.stopPropagation(); // a nested row is dragged on its own, not with its parent
          e.dataTransfer.setData(DRAG_TYPE, node.id);
          // Safari only starts some drags when plain text is set too.
          e.dataTransfer.setData('text/plain', `${DRAG_PREFIX}${node.id}`);
          e.dataTransfer.effectAllowed = 'copyMove';
          currentDrag = { list: actions.listKey, id: node.id };
          play('pickup');
          e.currentTarget.classList.add('dragging');
        }}
        onDragEnd={(e) => { currentDrag = null; e.currentTarget.classList.remove('dragging'); }}
        onDragOver={(e) => {
          const z = actions.dropFor?.(node, zoneAt(e)) ?? null;
          if (z !== hint) setHint(z);
          if (!z) return; // let the list handle it (adding from another list)
          e.preventDefault();
          e.stopPropagation();
          e.dataTransfer.dropEffect = 'move';
        }}
        onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setHint(null); }}
        onDrop={(e) => {
          const z = actions.dropFor?.(node, zoneAt(e)) ?? null;
          setHint(null);
          if (!z) return;
          e.preventDefault();
          e.stopPropagation();
          actions.onDropOn?.(node, z);
        }}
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
            <span className="title-stack">
              <span className="title" onDoubleClick={(e) => { e.stopPropagation(); actions.onStartEdit(node.id); }}>
                {node.title}
              </span>
              {crumb && <span className="crumb">{crumb}</span>}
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
          {locked && hasKids && actions.onZoom && (
            <button className="zoom-btn" aria-label={`Open “${node.title}” on centre stage`} title="Open its tasks on centre stage"
              onClick={(e) => { e.stopPropagation(); actions.onZoom!(node.id); }}><ExpandIcon /></button>
          )}
          {locked && <span className="meta-icon lock-mark" title="Locked: can't be deleted"><LockIcon bold /></span>}
          {node.displayDue && <span className="due"><CalendarIcon />{formatDue(node.displayDue)}</span>}
          {removable && (
            <button
              className="remove-btn"
              aria-label={`Take "${node.title}" out of this list`}
              title="Take out of this list"
              onClick={(e) => { e.stopPropagation(); actions.onRemove!(node.id); }}
            >
              <CloseIcon />
            </button>
          )}
        </span>
      </div>

      </div>

      <div className={`expand${showInfo ? ' open' : ''}`}>
        <div className="expand-inner">
          {/* Mounted once opened, so closing still animates. */}
          {(showInfo || panelMounted) && <InfoPanel node={node} open={showInfo} info={actions.info} />}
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
