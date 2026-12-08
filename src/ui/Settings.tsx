import { useEffect, useRef, useState } from 'react';
import { GearIcon, KeyboardIcon, SlowIcon, DoneListIcon, SpeakerIcon, XIcon } from './icons';
import { play } from './sound';

interface Props {
  showKeys: boolean; onKeys(): void;
  soundOn: boolean; onSound(): void;
  lessMotion: boolean; onMotion(): void;
  showDone: boolean; onShowDone(): void;
}

/** A gear that springs out the app's small switches as icons, and turns into an × to put them back. */
export function Settings(p: Props) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const set = (v: boolean) => { play(v ? 'open' : 'close'); setOpen(v); };

  // Clicking anywhere else, or Escape, tucks them away.
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) set(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); set(false); } };
    document.addEventListener('pointerdown', away);
    window.addEventListener('keydown', esc, true);
    return () => { document.removeEventListener('pointerdown', away); window.removeEventListener('keydown', esc, true); };
  }); // eslint-disable-line react-hooks/exhaustive-deps

  const item = (i: number, label: string, on: boolean, onClick: () => void, icon: React.ReactNode) => (
    <button style={{ '--i': i } as React.CSSProperties} className="round-btn" tabIndex={open ? 0 : -1}
      onClick={onClick} aria-pressed={on} aria-label={label} title={label}>{icon}</button>
  );

  return (
    <div className={`settings${open ? ' open' : ''}`} ref={ref}>
      {/* Nearest the gear first. */}
      <div className="settings-items" aria-hidden={!open}>
        {item(0, 'Keyboard shortcuts', p.showKeys, p.onKeys, <KeyboardIcon />)}
        {item(1, p.soundOn ? 'Sound on' : 'Sound off', p.soundOn, p.onSound, <SpeakerIcon muted={!p.soundOn} />)}
        {item(2, 'Less motion', p.lessMotion, p.onMotion, <SlowIcon />)}
        {item(3, p.showDone ? 'Hide completed tasks' : 'Show completed tasks in Master List', p.showDone, p.onShowDone, <DoneListIcon />)}
      </div>
      <button className="round-btn gear" onClick={() => set(!open)} aria-expanded={open} aria-label={open ? 'Close settings' : 'Settings'}>
        <span className="ico ico-gear"><GearIcon /></span>
        <span className="ico ico-x"><XIcon /></span>
      </button>
    </div>
  );
}
