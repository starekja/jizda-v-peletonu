// Kamera + MediaPipe + klasifikátor v jednom. Lekce poslouchá události:
//   'frame' {lm, f, out, ts, check}   každý snímek
//   'calibrated' | 'onset' | 'result' | 'unknown' | 'rest'   z klasifikátoru (out)
// Kromě kamery umí přehrát nahrávku z data/recordings.json (test bez kamery: index.html?replay).

import { startCamera } from './camera.js';
import { createPoseLandmarker, runPoseLoop, drawSkeleton } from './pose.js';
import { frameFeatures } from './features.js';
import { createClassifier } from './classifier.js';

const REQUIRED = [
  [[0], 'Nevidím hlavu. Skloň notebook nebo se posaď níž.'],
  [[11, 12], 'Nevidím ramena. Posaď se doprostřed záběru.'],
  [[13, 14, 15, 16], 'Nevidím ruce. Dej je před tělo do záběru.'],
];

/** Zkontroluje, jestli kamera vidí celou horní polovinu těla. */
export function checkBody(lm) {
  if (!lm) return { ok: false, msg: 'Nevidím tě. Posaď se před kameru.' };
  for (const [ids, msg] of REQUIRED) {
    for (const i of ids) {
      const p = lm[i];
      const v = p.visibility ?? p[3] ?? 0;
      const x = p.x ?? p[0], y = p.y ?? p[1];
      if (v < 0.5 || x < 0 || x > 1 || y < 0 || y > 1.02) return { ok: false, msg };
    }
  }
  return { ok: true, msg: 'Vidím hlavu, ramena i ruce.' };
}

export function createEngine({ video, canvas, onStatus = () => {} }) {
  const ctx = canvas.getContext('2d');
  const clf = createClassifier();
  const listeners = {};
  let running = false;
  let stopLoop = null;         // zastaví smyčku MediaPipe
  let classify = false;        // klasifikátor běží až po kalibraci
  let vw = 1280, vh = 720;
  let brightness = 128;
  let lastCheck = { ok: false, msg: '' };
  let replayData = null;
  let replayBusy = false;
  let replayToken = 0;
  const lumCanvas = document.createElement('canvas');
  lumCanvas.width = 32; lumCanvas.height = 18;
  const lumCtx = lumCanvas.getContext('2d', { willReadFrequently: true });

  const emit = (ev, data) => (listeners[ev] || []).forEach((fn) => fn(data));

  function measureLight() {
    try {
      lumCtx.drawImage(video, 0, 0, 32, 18);
      const d = lumCtx.getImageData(0, 0, 32, 18).data;
      let s = 0;
      for (let i = 0; i < d.length; i += 4) s += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
      brightness = s / (d.length / 4);
    } catch { /* nic */ }
  }

  function frame(lm, wlm, ts, fromReplay = false) {
    if (canvas.width !== vw) { canvas.width = vw; canvas.height = vh; }
    drawSkeleton(ctx, lm, { color: 'rgba(217,245,0,.55)' });
    lastCheck = checkBody(lm);
    if (!fromReplay && brightness < 45 && lastCheck.ok) lastCheck = { ok: false, msg: 'Je tu málo světla. Rozsviť nebo se otoč k oknu.', light: true };
    const f = lm ? frameFeatures(lm, wlm, vw, vh) : null;
    let out = null;
    if (classify) {
      out = clf.update(ts, f);
      if (out.event) emit(out.event, out);
    }
    emit('frame', { lm, f, out, ts, check: lastCheck });
  }

  let lastLight = 0;
  function onPose(result, ts) {
    if (replayBusy) return; // během přehrávání nahrávky se kamera ignoruje
    if (video.videoWidth) { vw = video.videoWidth; vh = video.videoHeight; }
    if (ts - lastLight > 1000) { lastLight = ts; measureLight(); }
    frame(result.landmarks?.[0] ?? null, result.worldLandmarks?.[0] ?? null, ts);
  }

  return {
    on(ev, fn) { (listeners[ev] ||= []).push(fn); return () => { listeners[ev] = listeners[ev].filter((x) => x !== fn); }; },
    get running() { return running; },
    get phase() { return classify ? clf.phase : 'off'; },
    get check() { return lastCheck; },
    get calibrated() { return classify && !!clf.rest; },
    get classifier() { return clf; },

    async start() {
      if (running) return;
      await startCamera(video);
      const { landmarker } = await createPoseLandmarker(onStatus);
      running = true;
      stopLoop = runPoseLoop(video, landmarker, onPose);
    },

    /** Vypne kameru (režim bez kamery): zastaví smyčku i stream a smaže kostru. */
    stop() {
      stopLoop?.(); stopLoop = null;
      video.srcObject?.getTracks().forEach((t) => t.stop());
      video.srcObject = null;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      running = false;
      classify = false;
    },

    /** Spustí kalibraci klidové polohy (opts.ms = doba měření včetně chvění). Vrací Promise, která se splní po kalibraci. */
    calibrate(opts) {
      clf.calibrate(opts);
      classify = true;
      return new Promise((resolve) => {
        const off = this.on('calibrated', () => { off(); resolve(); });
      });
    },

    // ---------- Přehrávání nahrávek (test bez kamery) ----------
    async loadReplay(url = 'data/recordings.json') {
      const data = await (await fetch(url)).json();
      replayData = data.recordings;
      running = true;
      // Kalibrace z klidové nahrávky.
      const rest = replayData.find((r) => r.label === 'rest');
      vw = rest.video.width; vh = rest.video.height;
      this.idleLoop(rest);
      return replayData;
    },
    // Mezi gesty přehrává dokola klidovou nahrávku, aby klasifikátor měl snímky.
    idleLoop(rest) {
      let i = 0, t = performance.now();
      const tick = () => {
        if (!replayBusy) {
          const fr = rest.frames[i % rest.frames.length];
          i++;
          t = performance.now();
          frame(obj(fr.lm), obj(fr.wlm), t, true);
        }
        setTimeout(tick, 33);
      };
      tick();
    },
    /** Přehraje náhodnou nahrávku daného gesta přes klasifikátor (jako by ho člověk předvedl). */
    async playGesture(label, hand = null) {
      if (!replayData) return;
      // Nové gesto přeruší rozehranou nahrávku (jako když člověk začne nový pohyb).
      const token = ++replayToken;
      let list = replayData.filter((r) => r.label === label);
      if (hand && list.some((r) => r.hand === hand)) list = list.filter((r) => r.hand === hand);
      const r = list[Math.floor(Math.random() * list.length)];
      replayBusy = true;
      const t0 = performance.now();
      for (const fr of r.frames) {
        const wait = t0 + fr.t - performance.now();
        if (wait > 0) await new Promise((res) => setTimeout(res, wait));
        if (token !== replayToken) return;
        frame(obj(fr.lm), obj(fr.wlm), t0 + fr.t, true);
      }
      if (token === replayToken) replayBusy = false;
    },
  };
}

const obj = (a) => a && a.map(([x, y, z, visibility]) => ({ x, y, z, visibility }));
