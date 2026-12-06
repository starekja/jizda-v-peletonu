import { startCamera } from './camera.js';
import { createPoseLandmarker, runPoseLoop, drawSkeleton } from './pose.js';
import { SIGNALS, RECORD_EXTRA } from './situations.js';
import { sounds } from './sound.js';
import { store } from './record-store.js';

const TARGET = 8;
const RECORD_MS = 3000;
const COUNTDOWN = 3;
const CLASSES = [...SIGNALS, ...RECORD_EXTRA];
const TWO_HANDED = new Set(['standing', 'rest']);
const HAND_NAMES = { left: 'levá', right: 'pravá', both: 'obě / žádná' };

const $ = (id) => document.getElementById(id);
const video = $('video');
const canvas = $('overlay');
const ctx = canvas.getContext('2d');

const state = {
  gesture: CLASSES[0].id,
  hand: 'right',
  phase: 'loading', // loading | idle | countdown | recording
  recordings: [],
  frames: [],
  recStart: 0,
  countdownTimer: null,
  delegate: '–',
  lastPoseAt: 0,
  fps: 0,
};

// ---------- UI: výběr gesta ----------
const gesturesEl = $('gestures');
for (const c of CLASSES) {
  const b = document.createElement('button');
  b.type = 'button';
  b.setAttribute('role', 'radio');
  b.dataset.id = c.id;
  b.innerHTML = `<span><kbd>${c.key}</kbd> ${c.name}</span><span class="cnt" data-cnt></span>`;
  b.addEventListener('click', () => selectGesture(c.id));
  gesturesEl.append(b);
}
$('hands').querySelectorAll('button').forEach((b) =>
  b.addEventListener('click', () => selectHand(b.dataset.hand)));

function selectGesture(id) {
  if (state.phase === 'countdown' || state.phase === 'recording') return;
  state.gesture = id;
  if (TWO_HANDED.has(id)) state.hand = 'both';
  else if (state.hand === 'both' && id !== 'distractor') state.hand = nextHand(id);
  render();
}
function selectHand(h) {
  if (state.phase === 'countdown' || state.phase === 'recording') return;
  state.hand = h;
  render();
}
// Pro jednoruční gesta navrhne ruku, které je méně.
function nextHand(id) {
  const recs = state.recordings.filter((r) => r.label === id);
  const l = recs.filter((r) => r.hand === 'left').length;
  const r = recs.filter((r) => r.hand === 'right').length;
  return l < r ? 'left' : 'right';
}

function countFor(id) { return state.recordings.filter((r) => r.label === id).length; }

function render() {
  const cls = CLASSES.find((c) => c.id === state.gesture);
  gesturesEl.querySelectorAll('button').forEach((b) => {
    const on = b.dataset.id === state.gesture;
    b.setAttribute('aria-checked', on);
    b.setAttribute('aria-pressed', on);
    const n = countFor(b.dataset.id);
    const cnt = b.querySelector('[data-cnt]');
    cnt.textContent = `${n}/${TARGET}`;
    cnt.classList.toggle('done', n >= TARGET);
    b.setAttribute('aria-label', `${b.dataset.id === state.gesture ? 'Vybráno: ' : ''}${CLASSES.find((c) => c.id === b.dataset.id).name}, ${n} z ${TARGET} nahrávek`);
  });
  $('hands').querySelectorAll('button').forEach((b) => {
    const on = b.dataset.hand === state.hand;
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-checked', on);
    b.setAttribute('aria-pressed', on);
  });
  $('detail-name').textContent = cls.name;
  $('detail-move').textContent = cls.movement;
  const img = $('detail-img');
  if (cls.img) { img.src = encodeURI(cls.img); img.alt = `Ilustrace signálu ${cls.name}`; img.hidden = false; }
  else { img.hidden = true; img.removeAttribute('src'); }

  $('hud-gesture').textContent = cls.name.toUpperCase();
  $('hud-hand').textContent = HAND_NAMES[state.hand].toUpperCase();
  $('hud-count').textContent = `${countFor(state.gesture)} / ${TARGET}`;
  $('hud-delegate').textContent = state.delegate;

  const busy = state.phase !== 'idle';
  $('record-btn').disabled = busy;
  $('record-btn').textContent = state.phase === 'countdown' ? 'Připrav se… (Esc zruší)'
    : state.phase === 'recording' ? 'Nahrávám… (Esc zruší)'
    : state.phase === 'loading' ? 'Čekám na kameru…' : 'Nahrát (mezerník)';
  const recBusy = state.phase === 'countdown' || state.phase === 'recording';
  $('undo-btn').disabled = recBusy || !state.recordings.length;
  $('export-btn').disabled = recBusy || !state.recordings.length;
  $('clear-btn').disabled = recBusy || !state.recordings.length;
  $('clear-gesture-btn').disabled = recBusy || !countFor(state.gesture);

  const list = $('rec-list');
  list.innerHTML = '';
  for (const r of state.recordings.slice(-12)) {
    const li = document.createElement('li');
    const name = CLASSES.find((c) => c.id === r.label)?.name ?? r.label;
    const pct = Math.round(r.poseRatio * 100);
    li.textContent = `${name} · ${HAND_NAMES[r.hand]} · ${r.frames.length} snímků`;
    if (pct < 80) {
      const w = document.createElement('span');
      w.className = 'warn';
      w.textContent = ` ✗ postava jen v ${pct} % snímků`;
      li.append(w);
    }
    list.append(li);
  }
  list.start = Math.max(1, state.recordings.length - 11);
  list.scrollTop = list.scrollHeight;
}

function setStatus(text) { $('status').textContent = text; }

// ---------- Nahrávání ----------
function startRecording() {
  if (state.phase !== 'idle') return;
  state.phase = 'countdown';
  render();
  let n = COUNTDOWN;
  const cd = $('countdown');
  const step = () => {
    if (state.phase !== 'countdown') return;
    if (n > 0) {
      cd.textContent = n;
      setStatus(`Klidová poloha. Za ${n} s začne nahrávání.`);
      sounds.tick();
      n--;
      state.countdownTimer = setTimeout(step, 1000);
    } else {
      cd.textContent = '';
      state.frames = [];
      state.recStart = performance.now();
      state.phase = 'recording';
      $('rec-indicator').hidden = false;
      setStatus('Nahrávám. Předveď gesto a vrať se do klidu.');
      sounds.start();
      render();
    }
  };
  step();
}

function cancelRecording() {
  if (state.phase !== 'countdown' && state.phase !== 'recording') return;
  clearTimeout(state.countdownTimer);
  state.phase = 'idle';
  state.frames = [];
  $('countdown').textContent = '';
  $('rec-indicator').hidden = true;
  progress.style.width = '0';
  setStatus('Nahrávání zrušeno.');
  render();
}

const r4 = (v) => Math.round(v * 10000) / 10000;
const pack = (pts) => pts ? pts.map((p) => [r4(p.x), r4(p.y), r4(p.z), r4(p.visibility ?? 0)]) : null;

async function finishRecording() {
  state.phase = 'idle';
  $('rec-indicator').hidden = true;
  progress.style.width = '0';
  sounds.end();
  const frames = state.frames;
  state.frames = [];
  const withPose = frames.filter((f) => f.lm).length;
  const rec = {
    id: `${state.gesture}-${Date.now()}`,
    label: state.gesture,
    hand: state.hand,
    createdAt: new Date().toISOString(),
    durationMs: RECORD_MS,
    video: { width: video.videoWidth, height: video.videoHeight },
    poseRatio: frames.length ? withPose / frames.length : 0,
    frames,
  };
  state.recordings.push(rec);
  const saved = await store.put(rec);
  const name = CLASSES.find((c) => c.id === rec.label).name;
  const n = countFor(rec.label);
  let msg = `Uloženo: ${name}, ${HAND_NAMES[rec.hand]} ruka (${n}/${TARGET}).`;
  if (rec.poseRatio < 0.8) msg += ' Pozor, kamera tě často neviděla. Zvaž smazání (Backspace).';
  if (!saved) msg += ' Nejde ukládat do prohlížeče, exportuj průběžně.';
  setStatus(msg);
  // U jednoručních gest přepni ruku, ať se střídají.
  if (!TWO_HANDED.has(rec.label) && rec.label !== 'distractor' && rec.hand !== 'both') {
    state.hand = rec.hand === 'left' ? 'right' : 'left';
  }
  render();
}

async function undoLast() {
  if ((state.phase === 'countdown' || state.phase === 'recording') || !state.recordings.length) return;
  const rec = state.recordings.pop();
  await store.remove(rec.id);
  setStatus(`Smazána poslední nahrávka (${CLASSES.find((c) => c.id === rec.label).name}).`);
  render();
}

async function clearAll() {
  if ((state.phase === 'countdown' || state.phase === 'recording') || !state.recordings.length) return;
  if (!confirm(`Opravdu smazat všech ${state.recordings.length} nahrávek? Nejdřív je exportuj.`)) return;
  state.recordings = [];
  await store.clear();
  setStatus('Všechny nahrávky smazány.');
  render();
}

function exportJson() {
  if (!state.recordings.length) return;
  const data = {
    meta: {
      app: 'signaly-ve-skupine/record',
      version: 1,
      exportedAt: new Date().toISOString(),
      model: 'pose_landmarker_full',
      landmarkFormat: '[x, y, z, visibility]',
      landmarks: 'normalizované k obrazu (0–1), nezrcadlené: left = levá strana člověka',
      worldLandmarks: 'metry, počátek ve středu kyčlí',
      frameTime: 't = ms od začátku nahrávky',
      userAgent: navigator.userAgent,
    },
    recordings: state.recordings,
  };
  const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'recordings.json';
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  setStatus(`Exportováno ${state.recordings.length} nahrávek. Ulož soubor do složky data/.`);
}

async function clearGesture() {
  if (state.phase === 'countdown' || state.phase === 'recording') return;
  const name = CLASSES.find((c) => c.id === state.gesture).name;
  const recs = state.recordings.filter((r) => r.label === state.gesture);
  if (!recs.length) return;
  if (!confirm(`Smazat všech ${recs.length} nahrávek gesta „${name}“?`)) return;
  for (const r of recs) await store.remove(r.id);
  state.recordings = state.recordings.filter((r) => r.label !== state.gesture);
  setStatus(`Smazány nahrávky gesta ${name}.`);
  render();
}

async function importJson(file) {
  try {
    const data = JSON.parse(await file.text());
    const have = new Set(state.recordings.map((r) => r.id));
    const add = (data.recordings || []).filter((r) => r.id && r.label && Array.isArray(r.frames) && !have.has(r.id));
    for (const r of add) await store.put(r);
    state.recordings = [...state.recordings, ...add].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    setStatus(`Načteno ${add.length} nahrávek (${(data.recordings || []).length - add.length} už v prohlížeči bylo).`);
  } catch (e) {
    setStatus('✗ Soubor nejde načíst: ' + e.message);
  }
  render();
}

$('record-btn').addEventListener('click', startRecording);
$('clear-gesture-btn').addEventListener('click', clearGesture);
$('import-label').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); $('import-input').click(); } });
$('import-input').addEventListener('change', (e) => { const f = e.target.files[0]; if (f) importJson(f); e.target.value = ''; });
$('undo-btn').addEventListener('click', undoLast);
$('clear-btn').addEventListener('click', clearAll);
$('export-btn').addEventListener('click', exportJson);

// ---------- Klávesnice ----------
document.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const k = e.key.toLowerCase();
  const cls = CLASSES.find((c) => c.key === e.key);
  if (cls) { selectGesture(cls.id); e.preventDefault(); return; }
  if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) startRecording(); return; }
  if (k === 'escape') { cancelRecording(); return; }
  if (k === 'backspace') { e.preventDefault(); undoLast(); return; }
  if (k === 'e') { exportJson(); return; }
  if (k === 'i') { $('import-input').click(); return; }
  if (k === 'l') selectHand('left');
  if (k === 'p') selectHand('right');
  if (k === 'o') selectHand('both');
});
// Mezerník na fokusovaném tlačítku by ho jinak „kliknul“ podruhé.
document.addEventListener('keyup', (e) => { if (e.code === 'Space') e.preventDefault(); });

// ---------- Kamera + póza ----------
const progress = document.createElement('div');
progress.className = 'rec-progress';
document.querySelector('.stage').append(progress);

let fpsCount = 0, fpsT = performance.now();

function onResult(result, ts) {
  const lm = result.landmarks?.[0] ?? null;
  const wlm = result.worldLandmarks?.[0] ?? null;
  if (canvas.width !== video.videoWidth) { canvas.width = video.videoWidth; canvas.height = video.videoHeight; }
  drawSkeleton(ctx, lm);
  if (lm) state.lastPoseAt = ts;

  fpsCount++;
  if (ts - fpsT > 1000) {
    state.fps = Math.round((fpsCount * 1000) / (ts - fpsT));
    $('hud-fps').textContent = `${state.fps} FPS`;
    fpsCount = 0; fpsT = ts;
  }

  if (state.phase === 'recording') {
    const t = ts - state.recStart;
    state.frames.push({ t: Math.round(t * 10) / 10, lm: pack(lm), wlm: pack(wlm) });
    progress.style.width = `${Math.min(100, (t / RECORD_MS) * 100)}%`;
    if (t >= RECORD_MS) finishRecording();
  } else if (state.phase === 'idle') {
    if (!lm && !state.lost) {
      state.lost = true;
      setStatus('✗ Nevidím tě. Posaď se tak, aby kamera viděla hlavu, ramena, ruce a boky.');
    } else if (lm && state.lost) {
      state.lost = false;
      setStatus('Vidím tě. Vyber gesto a stiskni mezerník.');
    }
  }
}

async function init() {
  state.recordings = await store.all();
  render();
  try {
    await startCamera(video);
  } catch (err) {
    setStatus('✗ ' + err.message);
    return;
  }
  try {
    const { landmarker, delegate } = await createPoseLandmarker(setStatus);
    state.delegate = delegate;
    state.phase = 'idle';
    setStatus(state.recordings.length
      ? `Připraveno. V prohlížeči je uloženo ${state.recordings.length} nahrávek z minula.`
      : 'Připraveno. Vyber gesto a stiskni mezerník.');
    render();
    runPoseLoop(video, landmarker, onResult);
  } catch (err) {
    console.error(err);
    setStatus('✗ MediaPipe se nenačetl. Zkontroluj připojení k internetu a načti stránku znovu. (' + err.message + ')');
  }
}

init();
