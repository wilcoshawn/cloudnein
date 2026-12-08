import { useState } from 'react';
import { GearIcon, XIcon } from './icons';
import { play } from './sound';

interface Props {
  showKeys: boolean; onKeys(): void;
  soundOn: boolean; onSound(): void;
  lessMotion: boolean; onMotion(): void;
}

/** A gear that springs out the app's small switches, and turns into an × to put them back. */
export function Settings(p: Props) {
  const [open, setOpen] = useState(false);
  const toggle = () => { play(open ? 'close' : 'open'); setOpen((v) => !v); };
  return (
    <div className={`settings${open ? ' open' : ''}`}>
      <div className="settings-items" aria-hidden={!open}>
        {/* Listed nearest the gear first, so they spring out one after another. */}
        <button style={{ '--i': 2 } as React.CSSProperties} tabIndex={open ? 0 : -1} onClick={p.onKeys} aria-pressed={p.showKeys}>Shortcuts</button>
        <button style={{ '--i': 1 } as React.CSSProperties} tabIndex={open ? 0 : -1} onClick={p.onSound} aria-pressed={p.soundOn}>Sound</button>
        <button style={{ '--i': 0 } as React.CSSProperties} tabIndex={open ? 0 : -1} onClick={p.onMotion} aria-pressed={p.lessMotion} title="Calmer: fewer animations">Less motion</button>
      </div>
      <button className="round-btn gear" onClick={toggle} aria-expanded={open} aria-label={open ? 'Close settings' : 'Settings'}>
        <span className="ico ico-gear"><GearIcon /></span>
        <span className="ico ico-x"><XIcon /></span>
      </button>
    </div>
  );
}
