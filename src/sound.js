// Krátké tóny přes WebAudio, žádné zvukové soubory.

let ctx;
function ac() {
  if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

export function tone(freq = 660, ms = 120, { type = 'sine', gain = 0.15, delay = 0 } = {}) {
  try {
    const c = ac();
    const t0 = c.currentTime + delay / 1000;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + ms / 1000);
    o.connect(g).connect(c.destination);
    o.start(t0);
    o.stop(t0 + ms / 1000 + 0.02);
  } catch { /* zvuk není povinný */ }
}

export const sounds = {
  tick: () => tone(520, 90),
  start: () => tone(880, 180, { type: 'triangle' }),
  end: () => { tone(880, 100); tone(660, 160, { delay: 110 }); },
  ok: () => { tone(660, 100); tone(990, 160, { delay: 100 }); },
  bad: () => tone(220, 220, { type: 'sawtooth', gain: 0.08 }),
};
