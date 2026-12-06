// Zpětná vazba: texty ✓/✗, hlas (speechSynthesis, cs-CZ) a zvuky (WebAudio).
import { SIGNALS } from './situations.js';
export { sounds } from './sound.js';

const SIG = Object.fromEntries(SIGNALS.map((s) => [s.id, s]));

/**
 * Vyhodnotí pokus a vrátí texty.
 * expected, recognized: id signálu (recognized může být null = nerozpoznáno)
 * desc: co klasifikátor viděl (z classifier.describe), použije se u „nerozpoznáno“
 */
export function feedbackFor(expected, recognized, desc = '') {
  const e = SIG[expected];
  if (recognized === expected) {
    return { ok: true, title: 'Správně', text: e.good, short: `✓ ${e.name}` };
  }
  if (recognized && SIG[recognized]) {
    const r = SIG[recognized];
    return {
      ok: false,
      title: 'Nerozpoznáno',
      text: `Viděl jsem ${r.seen}, to je signál ${r.name.toLowerCase()}. ${e.expect}`,
      short: `✗ ${r.name} · správně: ${e.name}`,
    };
  }
  const saw = desc && desc !== 'klidová poloha' ? `Viděl jsem: ${desc}. ` : 'Neviděl jsem žádné gesto. ';
  return { ok: false, title: 'Nerozpoznáno', text: `${saw}${e.expect}`, short: `✗ Nerozpoznáno · správně: ${e.name}` };
}

// ---------- Hlas ----------
let voiceOn = true;
try { voiceOn = localStorage.getItem('signaly.voice') !== 'off'; } catch { /* nic */ }
let csVoice = null;
function pickVoice() {
  if (!('speechSynthesis' in window)) return;
  const vs = speechSynthesis.getVoices();
  csVoice = vs.find((v) => v.lang?.toLowerCase().startsWith('cs')) || null;
}
if ('speechSynthesis' in window) {
  pickVoice();
  speechSynthesis.addEventListener?.('voiceschanged', pickVoice);
}

export const voice = {
  get on() { return voiceOn; },
  set(on) {
    voiceOn = on;
    try { localStorage.setItem('signaly.voice', on ? 'on' : 'off'); } catch { /* nic */ }
    if (!on) this.stop();
  },
  available: 'speechSynthesis' in window,
  hasCzech() { return !!csVoice; },
  stop() { try { speechSynthesis.cancel(); } catch { /* nic */ } },
};

/** Přečte text česky. force = přečíst i při vypnutém hlasu (tlačítko „Přehrát“). */
export function speak(text, { force = false } = {}) {
  if (!voice.available || (!voiceOn && !force) || !text) return;
  try {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'cs-CZ';
    if (csVoice) u.voice = csVoice;
    u.rate = 1.05;
    speechSynthesis.speak(u);
  } catch { /* hlas není povinný */ }
}
