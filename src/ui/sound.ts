/**
 * A small, soft "pop" for finishing a task, made in the browser (no audio file).
 * Two quick rounded tones a fifth apart, like a light tap on glass.
 */
let ctx: AudioContext | null = null;

export function playCheck() {
  try {
    if (document.documentElement.classList.contains('mute')) return;
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
    const t = ctx.currentTime;
    const out = ctx.createGain();
    out.gain.value = 0.22;
    out.connect(ctx.destination);
    const tone = (freq: number, start: number, dur: number, peak: number) => {
      const o = ctx!.createOscillator();
      const g = ctx!.createGain();
      o.type = 'sine';
      // A tiny downward bend gives the "pop".
      o.frequency.setValueAtTime(freq * 1.06, t + start);
      o.frequency.exponentialRampToValueAtTime(freq, t + start + 0.03);
      g.gain.setValueAtTime(0.0001, t + start);
      g.gain.exponentialRampToValueAtTime(peak, t + start + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + start + dur);
      o.connect(g).connect(out);
      o.start(t + start);
      o.stop(t + start + dur + 0.02);
    };
    tone(880, 0, 0.16, 0.9);    // A5
    tone(1318.5, 0.07, 0.22, 0.6); // E6
  } catch { /* no audio available */ }
}
