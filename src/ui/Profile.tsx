import { useEffect, useRef, useState } from 'react';
import { SignOutIcon } from './icons';
import { play } from './sound';

export const WASHES = {
  sand: { label: 'Sand', bg: '#F6F2EC' },
  sage: { label: 'Sage', bg: '#EEF2EA' },
  mist: { label: 'Mist', bg: '#ECF0F4' },
  blush: { label: 'Blush', bg: '#F7EDEB' },
  lilac: { label: 'Lilac', bg: '#F1EEF6' },
} as const;
export type Wash = keyof typeof WASHES;

export const FONTS = {
  dm: { label: 'DM Sans', note: 'Clean', stack: "'DM Sans', system-ui, sans-serif" },
  nunito: { label: 'Nunito', note: 'Soft', stack: "'Nunito', system-ui, sans-serif" },
  newsreader: { label: 'Newsreader', note: 'Bookish', stack: "'Newsreader', Georgia, serif" },
} as const;
export type Font = keyof typeof FONTS;

/** Up to two initials from a name or email. */
export const initials = (name: string) => {
  const words = name.replace(/@.*/, '').split(/[\s._-]+/).filter(Boolean);
  return ((words[0]?.[0] ?? '?') + (words.length > 1 ? words.at(-1)![0] : '')).toUpperCase();
};

interface Props {
  name: string;
  onSignOut?(): void;
  wash: Wash; onWash(w: Wash): void;
  font: Font; onFont(f: Font): void;
}

export function Profile(p: Props) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const toggle = (v = !open) => { play(v ? 'open' : 'close'); setOpen(v); };

  // Click outside or Escape closes it.
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) toggle(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); toggle(false); } };
    document.addEventListener('pointerdown', away);
    window.addEventListener('keydown', esc, true);
    return () => { document.removeEventListener('pointerdown', away); window.removeEventListener('keydown', esc, true); };
  }); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className={`profile${open ? ' open' : ''}`} ref={ref}>
      <div className="profile-card" role="dialog" aria-label="Profile and theme" aria-hidden={!open}>
        <div className="app-name">CloudNein ToDo</div>
        <div className="who">
          <span className="avatar small" aria-hidden="true">{initials(p.name)}</span>
          <span className="who-name">{p.name}</span>
          {p.onSignOut && (
            <button className="icon-btn" onClick={p.onSignOut} aria-label="Sign out" title="Sign out" tabIndex={open ? 0 : -1}><SignOutIcon /></button>
          )}
        </div>
        <div className="theme">
          <div className="theme-label">Colour</div>
          <div className="washes" role="radiogroup" aria-label="Background colour">
            {(Object.keys(WASHES) as Wash[]).map((w) => (
              <button key={w} role="radio" aria-checked={p.wash === w} title={WASHES[w].label} aria-label={WASHES[w].label}
                className={`wash${p.wash === w ? ' on' : ''}`} style={{ background: WASHES[w].bg }} tabIndex={open ? 0 : -1}
                onClick={() => p.onWash(w)} />
            ))}
          </div>
          <div className="theme-label">Typeface</div>
          <div className="fonts" role="radiogroup" aria-label="Typeface">
            {(Object.keys(FONTS) as Font[]).map((f) => (
              <button key={f} role="radio" aria-checked={p.font === f} className={`font-opt${p.font === f ? ' on' : ''}`}
                style={{ fontFamily: FONTS[f].stack }} tabIndex={open ? 0 : -1} onClick={() => p.onFont(f)}>
                <span className="aa">Aa</span><span className="fname">{FONTS[f].label}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
      <button className="round-btn avatar" onClick={() => toggle()} aria-expanded={open} aria-label={`Profile: ${p.name}`}>
        {initials(p.name)}
      </button>
    </div>
  );
}
