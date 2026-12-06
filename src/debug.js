import { startCamera } from './camera.js';
import { createPoseLandmarker, runPoseLoop, drawSkeleton } from './pose.js';
import { frameFeatures } from './features.js';
import { createClassifier } from './classifier.js';
import { DEFAULT_CONFIG } from './gesture-config.js';
import { SIGNALS } from './situations.js';
import { sounds } from './sound.js';

const $ = (id) => document.getElementById(id);
const video = $('video');
const canvas = $('overlay');
const ctx = canvas.getContext('2d');
const NAME = Object.fromEntries(SIGNALS.map((s) => [s.id, s.name]));
const PHASE = { calibrating: 'kalibrace', rest: 'klid', active: 'gesto…', recognized: 'rozpoznáno', unknown: 'nerozpoznáno' };
const cfg = DEFAULT_CONFIG;
const clf = createClassifier(cfg);
let calibTimer = null;
let autoCalibrated = false;
let ready = false; // klasifikátor běží až po první kalibraci

$('cfg').textContent = JSON.stringify(cfg, null, 2);

function setStatus(t) { $('status').textContent = t; }

// Kalibrace s odpočtem 3-2-1, aby ses stihl srovnat do klidové polohy.
function calibrate() {
  clearTimeout(calibTimer);
  ready = false;
  let n = 3;
  const step = () => {
    if (n > 0) {
      $('result').innerHTML = `<div class="big ok">${n}</div><div class="small">ruce do klidové polohy</div>`;
      setStatus(`Dej ruce do klidové polohy (jako na řídítkách). Kalibrace za ${n} s…`);
      sounds.tick();
      n--;
      calibTimer = setTimeout(step, 1000);
    } else {
      $('result').innerHTML = '<div class="small">nehýbej se…</div>';
      setStatus('Kalibruji, nehýbej se…');
      clf.calibrate();
      ready = true;
    }
  };
  step();
}
$('calib-btn').addEventListener('click', calibrate);
$('clear-btn').addEventListener('click', () => { $('log').innerHTML = ''; });
document.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key.toLowerCase() === 'c') calibrate();
  if (e.key.toLowerCase() === 'x') $('log').innerHTML = '';
});

// ---------- Tabulky ----------
const f2 = (v) => (v == null || !Number.isFinite(v) ? '–' : v.toFixed(2));
function table(el, rows) {
  el.innerHTML = rows.map(([name, val, thr, pass]) =>
    `<tr class="${pass == null ? '' : pass ? 'pass' : 'fail'}"><td>${name}</td><td>${val}</td><td>${thr ?? ''}</td><td>${pass == null ? '' : pass ? '✓' : '·'}</td></tr>`).join('');
}

function renderFeatures(an, out) {
  if (!an) { table($('feat-a'), []); table($('rules'), []); return; }
  const { A, O, hand } = an;
  $('hand').textContent = hand === 'L' ? 'levá' : 'pravá';
  table($('feat-a'), [
    ['zápěstí z klidu (disp)', f2(out.disp), `klid < ${cfg.restRadius}`, out.disp < cfg.restRadius],
    ['loket z klidu', f2(out.elDisp), `klid < ${cfg.elbowRestRadius}`, out.elDisp < cfg.elbowRestRadius],
    ['do strany (out)', f2(A.out)],
    ['výška nad rameny (up)', f2(A.up)],
    ['za tělem (back)', f2(A.back)],
    ['viditelnost zápěstí', f2(A.vis)],
    ['úhel v lokti', `${Math.round(A.elbow)}°`],
    ['poskok ramen', f2(out.bounce), `< ${cfg.bounceThr}`, out.bounce < cfg.bounceThr],
    ['max do strany v okně', f2(A.maxOut)],
    ['svisle: obraty / rozkmit', `${A.vRev} / ${f2(A.vSwing)}`],
    ['vodorovně: obraty / rozkmit', `${A.hRev} / ${f2(A.hSwing)}`],
    ['neklid ruky (spread)', f2(A.spread)],
    ['loket do strany (elOut)', f2(A.elOut)],
    ['lokty: obraty L / P', `${hand === 'L' ? A.eRev : O.eRev} / ${hand === 'L' ? O.eRev : A.eRev}`],
    ['lokty: rozkmit L / P', `${f2(hand === 'L' ? A.eSwing : O.eSwing)} / ${f2(hand === 'L' ? O.eSwing : A.eSwing)}`],
    ['druhá ruka z klidu', f2(O.maxDisp)],
  ]);
  table($('rules'), [
    ['ze sedla: oba lokty kmitají', f2(Math.min(A.eSwing, O.eSwing)), `> ${cfg.standSwing}`, Math.min(A.eSwing, O.eSwing) > cfg.standSwing],
    ['ze sedla: obraty obou loktů', String(Math.min(A.eRev, O.eRev)), `≥ ${cfg.standRev}`, Math.min(A.eRev, O.eRev) >= cfg.standRev],
    ['jednoruční: nehýbou se oba lokty', f2(Math.min(A.maxElDisp, O.maxElDisp)), `< ${cfg.standElDisp}`, Math.min(A.maxElDisp, O.maxElDisp) < cfg.standElDisp],
    ['zastavení: ruka nahoře', f2(A.up), `> ${cfg.stopUp}`, A.up > cfg.stopUp],
    ['zastavení: nahoru bokem', f2(A.maxOut), `> ${cfg.stopPathOut} nebo up > ${cfg.stopHighUp}`, A.maxOut > cfg.stopPathOut || A.up > cfg.stopHighUp],
    ['zastavení: drží', `${Math.round(A.upHeldMs)} ms`, `≥ ${cfg.stopHoldMs}`, A.upHeldMs >= cfg.stopHoldMs],
    ['překážka: za tělo', f2(A.maxBack), `> ${cfg.backThr}`, A.maxBack > cfg.backThr],
    ['překážka: zmizela', f2(A.minVis), `< ${cfg.visThr}`, A.minVis < cfg.visThr],
    ['díra: u boku v klidu', f2(A.spread), `< ${cfg.holeSpread}`, A.spread < cfg.holeSpread],
    ['díra: doba u boku', `${Math.round(A.stillMs)} ms`, `≥ ${cfg.stillMs}`, A.stillMs >= cfg.stillMs],
    ['koleje: kmit do strany', f2(A.hSwing), `> ${cfg.railsSwing}, obraty ≥ ${cfg.minRev}`, A.hSwing > cfg.railsSwing && A.hRev >= cfg.minRev],
    ['zpomalení: kmit nahoru/dolů', f2(A.vSwing), `> ${cfg.slowSwing}, obraty ≥ ${cfg.minRev}`, A.vSwing > cfg.slowSwing && A.vRev >= cfg.minRev],
  ]);
}

function showResult(html, ttl = 1800) {
  const el = $('result');
  el.innerHTML = html;
  clearTimeout(showResult.t);
  showResult.t = setTimeout(() => { el.innerHTML = ''; }, ttl);
}

function logLine(text, cls = '') {
  const li = document.createElement('li');
  li.textContent = text;
  if (cls) li.className = cls;
  $('log').prepend(li);
}

// Klidové zóny do obrazu (kroužky kolem klidové polohy zápěstí).
function drawRestZones(lm) {
  const rest = clf.rest;
  if (!rest || !lm) return;
  const W = canvas.width, H = canvas.height;
  const sw = Math.hypot((lm[11].x - lm[12].x) * W, (lm[11].y - lm[12].y) * H);
  ctx.save();
  ctx.strokeStyle = 'rgba(242,245,248,.7)';
  ctx.setLineDash([6, 6]);
  ctx.lineWidth = 2;
  for (const [s, sh, sign] of [['L', lm[11], 1], ['R', lm[12], -1]]) {
    const x = sh.x * W + sign * rest[s].out * sw;
    const y = sh.y * H - rest[s].up * sw;
    ctx.beginPath();
    ctx.arc(x, y, cfg.restRadius * sw, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

// ---------- Smyčka ----------
let fpsCount = 0, fpsT = performance.now(), lastUi = 0;
let vw = 1280, vh = 720; // rozměr obrazu (kamera nebo přehrávaná nahrávka)
function onResult(result, ts) {
  const lm = result.landmarks?.[0] ?? null;
  const wlm = result.worldLandmarks?.[0] ?? null;
  if (video.videoWidth) { vw = video.videoWidth; vh = video.videoHeight; }
  if (canvas.width !== vw) { canvas.width = vw; canvas.height = vh; }
  drawSkeleton(ctx, lm);
  drawRestZones(lm);

  fpsCount++;
  if (ts - fpsT > 1000) { $('hud-fps').textContent = `${Math.round((fpsCount * 1000) / (ts - fpsT))} FPS`; fpsCount = 0; fpsT = ts; }

  const f = lm ? frameFeatures(lm, wlm, vw, vh) : null;
  if (f && !autoCalibrated) { autoCalibrated = true; calibrate(); }
  if (!ready) return;

  const out = clf.update(ts, f);
  $('hud-phase').textContent = PHASE[out.phase] ?? out.phase;
  $('hud-desc').textContent = (out.desc || '–').toUpperCase();

  if (out.event === 'calibrated') { setStatus('Klidová poloha uložena. Předveď gesto.'); sounds.start(); showResult('<div class="big ok">✓ Klid uložen</div>', 1200); }
  if (out.event === 'onset') sounds.tick();
  if (out.event === 'result') {
    const r = out.result;
    const ms = Math.round(r.t - r.onsetT);
    sounds.ok();
    showResult(`<div class="big ok">✓ ${NAME[r.gesture]}</div><div class="small">jistota ${Math.round(r.confidence * 100)} % · rozpoznáno ${ms} ms od začátku gesta</div>`);
    logLine(`✓ ${NAME[r.gesture]} · ${Math.round(r.confidence * 100)} % · ${ms} ms · ${r.hand === 'L' ? 'levá' : 'pravá'}` +
      (r.candidates.length > 1 ? ` (další: ${r.candidates.slice(1).map((c) => NAME[c.gesture]).join(', ')})` : ''));
  }
  if (out.event === 'unknown') {
    sounds.bad();
    showResult(`<div class="big err">✗ Nerozpoznáno</div><div class="small">viděl jsem: ${out.result.desc}</div>`);
    logLine(`✗ nerozpoznáno · viděl jsem: ${out.result.desc}`, 'warn');
  }
  if (!f) setStatus('✗ Nevidím tě. Posaď se tak, aby kamera viděla hlavu, ramena, ruce a boky.');
  else if (!f.ok) setStatus('✗ Ramena jsou špatně vidět. Přidej světlo nebo se posaď dál.');

  if (ts - lastUi > 100) { lastUi = ts; renderFeatures(out.analysis, out); }
}

// ---------- Přehrávání nahrávek místo kamery: debug.html?replay=all | ?replay=hole | ?replay=<id> ----------
async function replay(which) {
  setStatus('Načítám data/recordings.json…');
  let data;
  try { data = await (await fetch('data/recordings.json')).json(); } catch { setStatus('✗ Nenašel jsem data/recordings.json.'); return; }
  const list = data.recordings.filter((r) => which === 'all' || r.label === which || r.id === which);
  if (!list.length) { setStatus('✗ Žádná nahrávka neodpovídá: ' + which); return; }
  $('hud-delegate').textContent = 'PŘEHRÁVÁNÍ';
  const obj = (a) => a && a.map(([x, y, z, visibility]) => ({ x, y, z, visibility }));
  autoCalibrated = true;
  for (let k = 0; ; k = (k + 1) % list.length) {
    const r = list[k];
    vw = r.video.width; vh = r.video.height;
    const name = r.label;
    setStatus(`Přehrávám ${k + 1}/${list.length}: ${name} (${r.hand})`);
    clf.calibrate(); ready = true;
    const t0 = performance.now();
    for (const fr of r.frames) {
      const wait = t0 + fr.t - performance.now();
      if (wait > 0) await new Promise((res) => setTimeout(res, wait));
      onResult({ landmarks: fr.lm ? [obj(fr.lm)] : [], worldLandmarks: fr.wlm ? [obj(fr.wlm)] : [] }, t0 + fr.t);
    }
    await new Promise((res) => setTimeout(res, 600));
  }
}

async function init() {
  const which = new URLSearchParams(location.search).get('replay');
  if (which) { replay(which); return; }
  try { await startCamera(video); } catch (err) { setStatus('✗ ' + err.message); return; }
  try {
    const { landmarker, delegate } = await createPoseLandmarker(setStatus);
    $('hud-delegate').textContent = delegate;
    setStatus('Posaď se do záběru. Kalibrace proběhne sama.');
    runPoseLoop(video, landmarker, onResult);
  } catch (err) {
    console.error(err);
    setStatus('✗ MediaPipe se nenačetl. Zkontroluj připojení a načti stránku znovu. (' + err.message + ')');
  }
}
init();
