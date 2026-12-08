import { useEffect, useRef } from 'react';

export interface DialogSpec {
  title: string;
  body: string;
  confirm: string;
  /** Red confirm button, for deleting. */
  danger?: boolean;
  cancel?: string;
  action(): void;
}

/** A small confirmation. Enter confirms, Escape or a click outside cancels. */
export function Dialog({ spec, onClose }: { spec: DialogSpec; onClose(): void }) {
  const ok = useRef<HTMLButtonElement>(null);
  useEffect(() => { ok.current?.focus(); }, []);
  return (
    <div className="dialog-back" onClick={onClose}
      onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape') onClose(); }}>
      <div className="dialog" role="alertdialog" aria-modal="true" aria-labelledby="dlg-t" aria-describedby="dlg-b" onClick={(e) => e.stopPropagation()}>
        <h3 id="dlg-t">{spec.title}</h3>
        <p id="dlg-b">{spec.body}</p>
        <div className="dialog-actions">
          <button onClick={onClose}>{spec.cancel ?? 'Cancel'}</button>
          <button ref={ok} className={spec.danger ? 'danger' : 'primary'} onClick={() => { spec.action(); onClose(); }}>{spec.confirm}</button>
        </div>
      </div>
    </div>
  );
}
