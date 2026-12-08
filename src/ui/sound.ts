/**
 * Small, playful sounds made in the browser (no audio files). Each is a few
 * soft sine or triangle tones with quick bends, kept quiet and short.
 * Muted when <html> has the "mute" class.
 */
let ctx: AudioContext | null = null;
let master: GainNode | null = null;

function audio() {
  if (document.documentElement.classList.contains('mute')) return null;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
    if (!master) { master = ctx.createGain(); master.gain.value = 0.2; master.connect(ctx.destination); }
    return ctx;
  } catch { return null; }
}

/** One tone: starts at `from` Hz, bends to `to`, fades out over `dur` seconds. */
function tone(c: AudioContext, at: number, from: number, to: number, dur: number, peak = 0.8, type: OscillatorType = 'sine') {
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  const t = c.currentTime + at;
  o.frequency.setValueAtTime(from, t);
  o.frequency.exponentialRampToValueAtTime(to, t + Math.min(dur * 0.6, 0.12));
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(master!);
  o.start(t);
  o.stop(t + dur + 0.03);
}

/** A soft breath of filtered noise, for swooshes. */
function swoosh(c: AudioContext, at: number, dur: number, fromHz: number, toHz: number, peak = 0.35) {
  const len = Math.ceil(c.sampleRate * dur);
  const buf = c.createBuffer(1, len, c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  const src = c.createBufferSource();
  src.buffer = buf;
  const f = c.createBiquadFilter();
  f.type = 'bandpass'; f.Q.value = 1.2;
  const t = c.currentTime + at;
  f.frequency.setValueAtTime(fromHz, t);
  f.frequency.exponentialRampToValueAtTime(toHz, t + dur);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + dur * 0.35);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g).connect(master!);
  src.start(t);
}

const SOUNDS = {
  /** Finishing a task: a bright two-note pop. */
  check: (c: AudioContext) => { tone(c, 0, 932, 880, 0.16, 0.9); tone(c, 0.07, 1397, 1318.5, 0.24, 0.6); },
  /** Reopening a task: a soft low "boop". */
  uncheck: (c: AudioContext) => { tone(c, 0, 520, 392, 0.16, 0.5, 'triangle'); },
  /** A new task popping in between others: a bubbly up-blip. */
  add: (c: AudioContext) => { tone(c, 0, 660, 990, 0.12, 0.55); tone(c, 0.05, 990, 1320, 0.14, 0.35); },
  /** A new task tilting in at the top: a rising flick. */
  addTop: (c: AudioContext) => { swoosh(c, 0, 0.28, 600, 2400, 0.22); tone(c, 0.16, 784, 1175, 0.2, 0.5); },
  /** Deleting: a downward swoop. */
  delete: (c: AudioContext) => { swoosh(c, 0, 0.32, 2200, 380, 0.3); tone(c, 0.02, 520, 220, 0.26, 0.35, 'triangle'); },
  /** A swipe has gone far enough to act: a tiny tick. */
  arm: (c: AudioContext) => { tone(c, 0, 1760, 1600, 0.05, 0.35, 'triangle'); },
  /** Picking up a task to drag: a light lift. */
  pickup: (c: AudioContext) => { tone(c, 0, 440, 660, 0.09, 0.35, 'triangle'); },
  /** Dropping it into place: a soft thunk. */
  drop: (c: AudioContext) => { tone(c, 0, 330, 220, 0.12, 0.55); },
  /** Nesting one task inside another: two notes stepping in. */
  nest: (c: AudioContext) => { tone(c, 0, 523, 523, 0.1, 0.45); tone(c, 0.07, 784, 784, 0.16, 0.45); },
  /** Focusing a list: an airy chime. */
  focus: (c: AudioContext) => { tone(c, 0, 1046, 1046, 0.4, 0.3); tone(c, 0.04, 1568, 1568, 0.45, 0.18); swoosh(c, 0, 0.3, 900, 3000, 0.1); },
  /** Back to all three lists. */
  unfocus: (c: AudioContext) => { tone(c, 0, 1046, 784, 0.3, 0.25); swoosh(c, 0, 0.25, 2600, 800, 0.08); },
  /** Opening the info panel: a soft click up. */
  open: (c: AudioContext) => { tone(c, 0, 880, 1175, 0.07, 0.3, 'triangle'); },
  close: (c: AudioContext) => { tone(c, 0, 1175, 880, 0.07, 0.25, 'triangle'); },
  /** Locking: a little key "clink". */
  lock: (c: AudioContext) => { tone(c, 0, 2093, 2093, 0.08, 0.35, 'triangle'); tone(c, 0.05, 1568, 1568, 0.12, 0.3, 'triangle'); },
  unlock: (c: AudioContext) => { tone(c, 0, 1568, 1568, 0.08, 0.3, 'triangle'); tone(c, 0.05, 2093, 2093, 0.12, 0.3, 'triangle'); },
  /** Undo: a quick rewind chirp. */
  undo: (c: AudioContext) => { tone(c, 0, 600, 1200, 0.1, 0.4); tone(c, 0.08, 900, 1400, 0.12, 0.35); },
  /** A list is all done: a soft, relaxing sigh (a breath falling away, with a low hum). */
  sigh: (c: AudioContext) => {
    const len = Math.ceil(c.sampleRate * 1.6);
    const buf = c.createBuffer(1, len, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const src = c.createBufferSource(); src.buffer = buf;
    const t = c.currentTime;
    // Two vowel-like resonances gliding down, like "haaah".
    const out = c.createGain();
    out.gain.setValueAtTime(0.0001, t);
    out.gain.exponentialRampToValueAtTime(0.5, t + 0.35);
    out.gain.exponentialRampToValueAtTime(0.0001, t + 1.55);
    for (const [from, to, q] of [[900, 560, 6], [1500, 1050, 8]] as const) {
      const f = c.createBiquadFilter();
      f.type = 'bandpass'; f.Q.value = q;
      f.frequency.setValueAtTime(from, t);
      f.frequency.exponentialRampToValueAtTime(to, t + 1.4);
      src.connect(f).connect(out);
    }
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2200;
    out.connect(lp).connect(master!);
    src.start(t); src.stop(t + 1.6);
    tone(c, 0.05, 233, 175, 1.3, 0.12);
  },
  /** A question or warning: a gentle two-tone. */
  alert: (c: AudioContext) => { tone(c, 0, 660, 660, 0.14, 0.4); tone(c, 0.12, 523, 523, 0.2, 0.35); },
};
export type SoundName = keyof typeof SOUNDS;

export function play(name: SoundName) {
  const c = audio();
  if (c) try { SOUNDS[name](c); } catch { /* ignore */ }
}

/** Kept for the existing callers. */
export const playCheck = () => play('check');
