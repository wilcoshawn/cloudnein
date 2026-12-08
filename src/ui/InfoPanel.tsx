import { useEffect, useRef, useState } from 'react';
import { FAMILIES, FAMILY_NAMES, linkLabel, linksIn, normalizeUrl, type ColorFamily, type TaskExtras } from '../core/extras';
import type { TaskNode } from '../core/tasks';
import { CloseIcon, LockIcon, PlusIcon } from './icons';

/** What the info panel can ask the app to do. */
export interface InfoActions {
  extras(id: string): TaskExtras;
  /** The colour family the task shows (its own or inherited). */
  familyOf(id: string): ColorFamily | undefined;
  imageUrls: Record<string, string>;
  onOpen(id: string): void;
  onNotes(id: string, notes: string): void;
  onDue(id: string, due: string | null): void;
  onColor(id: string, color: ColorFamily | undefined): void;
  onAddLink(id: string, url: string): void;
  onRemoveLink(id: string, url: string): void;
  onAddImages(id: string, files: File[]): void;
  onRemoveImage(id: string, path: string): void;
  onAddComment(id: string, text: string): void;
  onRemoveComment(id: string, commentId: string): void;
  onLock(id: string, locked: boolean): void;
}

const when = (iso: string) => {
  const d = new Date(iso);
  const sameDay = d.toDateString() === new Date().toDateString();
  return sameDay
    ? d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
    : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
};

export function InfoPanel({ node, open, info }: { node: TaskNode; open: boolean; info: InfoActions }) {
  const ex = info.extras(node.id);
  const own = ex.color;
  const shown = info.familyOf(node.id);
  const [notes, setNotes] = useState(node.notes ?? '');
  const [link, setLink] = useState('');
  const [linkBad, setLinkBad] = useState(false);
  const [comment, setComment] = useState('');
  const [fileOver, setFileOver] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const notesRef = useRef<HTMLTextAreaElement>(null);
  const editingNotes = useRef(false);

  // Follow changes from Google unless the details are being typed right now.
  useEffect(() => { if (!editingNotes.current) setNotes(node.notes ?? ''); }, [node.notes]);
  useEffect(() => { if (open) info.onOpen(node.id); }, [open, node.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // Grow the details box with its text.
  useEffect(() => {
    const el = notesRef.current;
    if (el) { el.style.height = 'auto'; el.style.height = `${el.scrollHeight}px`; }
  }, [notes, open]);

  const saveNotes = () => {
    editingNotes.current = false;
    if (notes !== (node.notes ?? '')) info.onNotes(node.id, notes);
  };
  const addLink = () => {
    const url = normalizeUrl(link);
    if (!url) { setLinkBad(!!link.trim()); return; }
    info.onAddLink(node.id, url);
    setLink(''); setLinkBad(false);
  };
  const addComment = () => {
    if (!comment.trim()) return;
    info.onAddComment(node.id, comment.trim());
    setComment('');
  };
  const files = (list: FileList | null | undefined) => {
    const imgs = [...(list ?? [])].filter((f) => f.type.startsWith('image/'));
    if (imgs.length) info.onAddImages(node.id, imgs);
  };

  const fromNotes = linksIn(notes).filter((u) => !(ex.links ?? []).some((l) => l.url === u));
  const allLinks = [...(ex.links ?? []).map((l) => ({ ...l, saved: true })), ...fromNotes.map((url) => ({ url, label: undefined, saved: false }))];
  const stop = (e: React.SyntheticEvent) => e.stopPropagation();

  return (
    <div
      className={`info-panel${fileOver ? ' file-over' : ''}`}
      style={{ paddingLeft: 50 + node.depth * 22 }}
      onClick={stop}
      onKeyDown={stop}
      onPaste={(e) => { if (e.clipboardData.files.length) { e.preventDefault(); files(e.clipboardData.files); } }}
      onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); e.stopPropagation(); setFileOver(true); } }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setFileOver(false); }}
      onDrop={(e) => { if (e.dataTransfer.files.length) { e.preventDefault(); e.stopPropagation(); setFileOver(false); files(e.dataTransfer.files); } }}
    >
      <button
        className={`lock-btn${ex.locked ? ' on' : ''}`} aria-pressed={!!ex.locked} tabIndex={open ? 0 : -1}
        aria-label={ex.locked ? 'Locked. Unlock to allow deleting' : 'Lock so it can’t be deleted'}
        title={ex.locked ? 'Locked: click to allow deleting' : 'Lock so it can’t be deleted'}
        onClick={() => info.onLock(node.id, !ex.locked)}
      >
        <LockIcon bold={!!ex.locked} />
      </button>
      <section>
        <label className="info-label" htmlFor={`notes-${node.id}`}>Details</label>
        <textarea
          id={`notes-${node.id}`} ref={notesRef} className="notes" rows={1} value={notes} placeholder="Add details"
          tabIndex={open ? 0 : -1}
          onChange={(e) => { editingNotes.current = true; setNotes(e.target.value); }}
          onBlur={saveNotes}
          onKeyDown={(e) => { if (e.key === 'Escape') { e.currentTarget.blur(); } }}
        />
      </section>

      <section className="info-row">
        <label className="field">
          <span className="info-label">Due</span>
          <span className="due-field">
            <input type="date" value={node.due ?? ''} tabIndex={open ? 0 : -1}
              onChange={(e) => info.onDue(node.id, e.target.value || null)} />
            {node.due && (
              <button className="mini-x" aria-label="Clear due date" tabIndex={open ? 0 : -1} onClick={() => info.onDue(node.id, null)}><CloseIcon /></button>
            )}
          </span>
        </label>
        <div className="field">
          <span className="info-label">Colour</span>
          <div className="swatches" role="radiogroup" aria-label="Colour">
            <button role="radio" aria-checked={!own} aria-label={shown && !own ? `Inherited (${shown})` : 'No colour'}
              className={`swatch none${!own ? ' on' : ''}`} tabIndex={open ? 0 : -1}
              style={shown && !own ? { background: FAMILIES[shown][0] } : undefined}
              onClick={() => info.onColor(node.id, undefined)} />
            {FAMILY_NAMES.map((f) => (
              <button key={f} role="radio" aria-checked={own === f} aria-label={f} title={f}
                className={`swatch${own === f ? ' on' : ''}`} tabIndex={open ? 0 : -1}
                style={{ background: `linear-gradient(135deg, ${FAMILIES[f][0]} 50%, ${FAMILIES[f][2]} 50%)` }}
                onClick={() => info.onColor(node.id, f)} />
            ))}
          </div>
        </div>
      </section>

      <section>
        <span className="info-label">Links</span>
        <ul className="links">
          {allLinks.map((l) => (
            <li key={l.url}>
              <a href={l.url} target="_blank" rel="noopener noreferrer" tabIndex={open ? 0 : -1}>{l.label || linkLabel(l.url)}</a>
              {l.saved
                ? <button className="mini-x" aria-label={`Remove link ${linkLabel(l.url)}`} tabIndex={open ? 0 : -1} onClick={() => info.onRemoveLink(node.id, l.url)}><CloseIcon /></button>
                : <span className="from-notes">in details</span>}
            </li>
          ))}
        </ul>
        <input className={`add-input${linkBad ? ' bad' : ''}`} value={link} placeholder="Paste a link and press Enter" tabIndex={open ? 0 : -1}
          aria-label="Add a link" aria-invalid={linkBad}
          onChange={(e) => { setLink(e.target.value); setLinkBad(false); }}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addLink(); } }}
          onBlur={() => { if (normalizeUrl(link)) addLink(); }} />
      </section>

      <section>
        <span className="info-label">Images</span>
        <div className="images">
          {(ex.images ?? []).map((img) => (
            <figure key={img.path} className="thumb">
              {info.imageUrls[img.path]
                ? <a href={info.imageUrls[img.path]} target="_blank" rel="noopener noreferrer" tabIndex={open ? 0 : -1}><img src={info.imageUrls[img.path]} alt={img.name} /></a>
                : <div className="thumb-wait" aria-label={`Loading ${img.name}`} />}
              <button className="thumb-x" aria-label={`Remove ${img.name}`} tabIndex={open ? 0 : -1} onClick={() => info.onRemoveImage(node.id, img.path)}><CloseIcon /></button>
            </figure>
          ))}
          <button className="add-image" tabIndex={open ? 0 : -1} onClick={() => fileRef.current?.click()}>
            <PlusIcon /><span>Add<br />or drop</span>
          </button>
          <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(e) => { files(e.target.files); e.target.value = ''; }} />
        </div>
      </section>

      <section>
        <span className="info-label">Comments</span>
        <ul className="comments">
          {(ex.comments ?? []).map((c) => (
            <li key={c.id}>
              <p>{c.text}</p>
              <span className="when">{when(c.at)}</span>
              <button className="mini-x" aria-label="Delete comment" tabIndex={open ? 0 : -1} onClick={() => info.onRemoveComment(node.id, c.id)}><CloseIcon /></button>
            </li>
          ))}
        </ul>
        <input className="add-input" value={comment} placeholder="Add a comment and press Enter" aria-label="Add a comment" tabIndex={open ? 0 : -1}
          onChange={(e) => setComment(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addComment(); } }} />
      </section>
    </div>
  );
}
