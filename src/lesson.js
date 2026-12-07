// Lekce: Úvod → Kalibrace → Knihovna (Poznat) → Nácvik (Provést) → Jízda (Poznat + Zareagovat + Provést) → Shrnutí.
import { SIGNALS, SITUATIONS, LESSON, RIDE, GOALS } from './situations.js';
import { createEngine } from './engine.js';
import { DEFAULT_CONFIG } from './gesture-config.js';
import { feedbackFor, speak, voice, sounds } from './feedback.js';
import { storage } from './storage.js';
import { figureSVG } from './ui/figure.js';
import { ICONS } from './ui/icons.js';
import { routeSVG } from './ui/route.js';
import { reactionChartSVG, progressSVG } from './ui/chart.js';

// ---------- Nastavení ----------
const params = new URLSearchParams(location.search);
const CFG = { ...LESSON };
const REPLAY = params.has('replay'); // test bez kamery: Shift+1–6 přehraje nahrávku gesta
const SIG = Object.fromEntries(SIGNALS.map((s) => [s.id, s]));
const KEY2SIG = Object.fromEntries(SIGNALS.map((s) => [s.key, s.id]));
// Obrazovky měření jistoty nemají vlastní bod na trase, patří ke kroku vedle.
const NAV_OF = { self1: 'intro', self3: 'summary' };
const STEPS = [['intro', 'Úvod'], ['calib', 'Kalibrace'], ['library', 'Knihovna'], ['practice', 'Nácvik'], ['ride', 'Jízda'], ['summary', 'Shrnutí']];
// Dosah ruky do strany (zápěstí od ramene, v šířkách ramen) u signálu zpomalení v nahrávkách.
// Kalibrace měří dosah jen do stran: ruce nahoru by tě narovnaly z předklonu na kole.
const REF_SIDE_REACH = 1.3;
const CALIB_REST_MS = 4000; // měření klidu (a chvění při šlapání)

const $ = (id) => document.getElementById(id);
const screen = $('screen'), hud = $('hud'), flash = $('flash'), statusEl = $('status');
const fmt = (ms) => (ms == null ? '–' : `${(ms / 1000).toFixed(1).replace('.', ',')} s`);
const clock = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const app = {
  mode: null, engine: null, session: null, selfPre: null, selfMid: null, selfPost: null, run: 0, lastRide: null,
  step: 'intro', visited: new Set(), armScale: 1,
};
if (REPLAY) window.app = app; // jen pro testování bez kamery


// ---------- Životní cyklus obrazovek ----------
let cleanups = [];
let keyHandler = null;
function later(fn, ms) { const t = setTimeout(fn, ms); cleanups.push(() => clearTimeout(t)); return t; }
function every(fn, ms) { const t = setInterval(fn, ms); cleanups.push(() => clearInterval(t)); return t; }
function listen(ev, fn) { if (app.engine) cleanups.push(app.engine.on(ev, fn)); }

function go(step, arg) {
  cleanups.forEach((f) => f());
  cleanups = [];
  keyHandler = null;
  flash.innerHTML = '';
  voice.stop();
  app.step = step;
  app.visited.add(step);
  app.visited.add(NAV_OF[step] ?? step);
  document.body.dataset.step = step;
  document.body.dataset.mode = app.mode || '';
  screen.className = `screen step-${step}`;
  renderSteps();
  SCREENS[step](arg);
  window.scrollTo(0, 0);
  (screen.querySelector('.primary:not([disabled])') || screen).focus({ preventScroll: true });
}

// Trasa kroků vpravo nahoře. Prošlé kroky jsou klikací (navigace zpět i dopředu).
function canVisit(id) {
  if (id === (NAV_OF[app.step] ?? app.step) || !app.visited.has(id)) return false;
  if (id === 'summary') return !!app.lastRide;
  if (id === 'calib') return app.mode === 'camera';
  return true;
}
function renderSteps() {
  const cur = NAV_OF[app.step] ?? app.step;
  const idx = STEPS.findIndex(([id]) => id === cur);
  $('steps').innerHTML = routeSVG(
    STEPS.map(([id, label], i) => ({
      label,
      state: id === cur ? 'current' : app.visited.has(id) ? 'ok' : 'todo',
      mark: ' ',
      link: canVisit(id) ? id : null,
    })),
    { width: 1000, height: 110, wiggle: 0.22, labelSize: 28, pad: 72, title: `Průběh lekce: ${STEPS[idx]?.[1] ?? ''}` },
  );
}
function stepsNav(e) {
  const g = e.target.closest?.('[data-link]');
  if (!g) return;
  if (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ') return;
  e.preventDefault();
  e.stopPropagation();
  go(g.dataset.link);
}
$('steps').addEventListener('click', stepsNav);
$('steps').addEventListener('keydown', stepsNav);

function setHud(title, sub, lines = []) {
  hud.innerHTML = `<h1>${esc(title)}</h1>${sub ? `<p class="sub">${esc(sub)}</p>` : ''}` +
    lines.map(([l, v]) => `<p class="label">${esc(l)} <b>${esc(v)}</b></p>`).join('');
}

let camWarning = false;
function setStatus(msg) { statusEl.textContent = msg || ''; camWarning = false; }

// ---------- Společné prvky ----------
function scaleHTML(id, value) {
  return `<div class="scale" role="radiogroup" aria-labelledby="${id}">
    ${[1, 2, 3, 4, 5].map((v) => `<button type="button" role="radio" data-v="${v}" aria-checked="${value === v}" aria-pressed="${value === v}">${v}</button>`).join('')}
  </div><p class="scale-legend muted"><span>1 = vůbec</span><span>5 = úplně jistě</span></p>`;
}
function bindScale(onSet) {
  const set = (v) => {
    screen.querySelectorAll('.scale button').forEach((b) => {
      const on = Number(b.dataset.v) === v;
      b.setAttribute('aria-checked', on); b.setAttribute('aria-pressed', on);
    });
    onSet(v);
  };
  screen.querySelectorAll('.scale button').forEach((b) => b.addEventListener('click', () => set(Number(b.dataset.v))));
  return set;
}

function countdown(n, label) {
  return new Promise((resolve) => {
    const el = document.createElement('div');
    el.className = 'countdown';
    el.setAttribute('aria-hidden', 'true');
    document.body.append(el);
    cleanups.push(() => el.remove());
    const tick = () => {
      if (n > 0) {
        el.innerHTML = `<div>${n}<small>${esc(label)}</small></div>`;
        setStatus(`${label}: ${n}`);
        sounds.tick();
        n--;
        later(tick, 1000);
      } else {
        el.remove();
        setStatus('');
        resolve();
      }
    };
    tick();
  });
}

function showFlash(html, ms) {
  flash.innerHTML = html;
  later(() => { flash.innerHTML = ''; }, ms);
}

function ensureSession() {
  if (!app.session) {
    app.session = storage.newSession({ mode: app.mode, timeLimitMs: null, selfPre: app.selfPre, replay: REPLAY });
  } else {
    storage.updateSession(app.session, { mode: app.mode });
  }
}

function log(a) {
  storage.logAttempt({ sessionId: app.session, run: app.run, ...a });
}

// ---------- Klávesnice ----------
document.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.target.matches?.('input, textarea, select')) return;
  if (REPLAY && e.shiftKey && /^Digit[1-6]$/.test(e.code)) {
    app.engine?.playGesture(SIGNALS[Number(e.code.slice(5)) - 1].id, app.replayHand);
    e.preventDefault();
    return;
  }
  if (e.key.toLowerCase() === 'h') { toggleVoice(); return; }
  keyHandler?.(e);
});

function toggleVoice() {
  voice.set(!voice.on);
  const b = $('voice-btn');
  b.setAttribute('aria-pressed', voice.on);
  b.innerHTML = `Hlas ${voice.on ? 'zap.' : 'vyp.'} <kbd>H</kbd>`;
}
$('voice-btn').addEventListener('click', toggleVoice);
if (!voice.on) { voice.set(false); $('voice-btn').setAttribute('aria-pressed', 'false'); $('voice-btn').innerHTML = 'Hlas vyp. <kbd>H</kbd>'; }

// ---------- Obrazovky ----------
const SCREENS = {};

// 1) Úvod: vlevo fotka, vpravo text
SCREENS.intro = () => {
  hud.innerHTML = '';
  screen.innerHTML = `
    <div class="intro">
      <figure class="intro-photo"><img src="Media/Uvodni_fotka_2.jpeg" alt="Cyklisté jedou ve skupině a ukazují si signály rukou."></figure>
      <div class="intro-text">
        <p class="eyebrow">Signály pro jízdu v balíku</p>
        <h1>Bezpečná jízda nejen na silničním kole</h1>
        <p class="lead">Naučíš se a procvičíš si signály, které cyklisté používají při jízdě ve skupině. Při tréninku signálů lze sedět na židli nebo využít cyklistický trenažér. Aplikace ti na základě pohybů rukou ihned poskytne zpětnou vazbu, zda byl signál správný.</p>
        <h2>Co se naučíš</h2>
        <ol class="goals">${GOALS.map((g) => `<li><b>${g.name}</b> ${g.text}</li>`).join('')}</ol>
        <div class="start">
          <button type="button" class="primary" id="go-cam">Spustit s kamerou a ovládat pohyby</button>
          <p class="note">Video zpracovává jen tvůj prohlížeč. Nic se nenahrává ani neodesílá.</p>
          <button type="button" id="go-kb">Spustit bez kamery, ovládat klávesami</button>
        </div>
      </div>
    </div>`;
  $('go-cam').addEventListener('click', () => { app.mode = 'camera'; ensureSession(); go('self1'); });
  $('go-kb').addEventListener('click', () => { app.mode = 'keyboard'; ensureSession(); go('self1'); });
};

// Měření jistoty (1 = vůbec, 5 = úplně jistě). Pokračovat jde až po výběru.
function confidenceHTML(id, question, value, hint = '') {
  return `<h1 class="conf-q" id="${id}">${question}</h1>
    ${hint ? `<p class="muted">${hint}</p>` : ''}
    ${scaleHTML(id, value)}`;
}
function bindConfidence(onSet, nextBtn) {
  const set = bindScale((v) => { onSet(v); nextBtn.disabled = false; nextBtn.classList.add('primary'); });
  return (e) => {
    if (/^[1-5]$/.test(e.key)) { set(Number(e.key)); return true; }
    // preventDefault: jinak by tentýž Enter „klikl“ i na tlačítko, které dostane fokus na další obrazovce.
    if (e.key === 'Enter' && !nextBtn.disabled && (document.activeElement?.tagName !== 'BUTTON' || document.activeElement.closest('.scale'))) { e.preventDefault(); nextBtn.click(); return true; }
    return false;
  };
}

// 1b) První měření: jak jistě znáš signály před lekcí (v obou režimech)
SCREENS.self1 = () => {
  hud.innerHTML = '';
  screen.innerHTML = `
    <div class="intro">
      <figure class="intro-photo"><img src="Media/mereni_1.jpeg" alt="Cyklisté při jízdě ve skupině."></figure>
      <div class="intro-text conf">
        <p class="eyebrow">Měření 1 ze 3 · na začátku</p>
        ${confidenceHTML('self1-q', 'Jak jsi si jistý signály při skupinové jízdě?', app.selfPre, 'Stejnou otázku dostaneš po nácviku a po jízdě, ve shrnutí uvidíš, jak se tvoje jistota změnila.')}
        <div class="actions">
          <button type="button" id="next" ${app.selfPre ? 'class="primary"' : 'disabled'}>Pokračovat <kbd>Enter</kbd></button>
        </div>
      </div>
    </div>`;
  const kh = bindConfidence((v) => { app.selfPre = v; storage.updateSession(app.session, { selfPre: v }); }, $('next'));
  keyHandler = kh;
  $('next').addEventListener('click', () => go(app.mode === 'camera' ? 'calib' : 'library'));
};

// 2) Kalibrace (asi 10 s): záběr → odpočet → klid i se šlapáním (4 s) → obě ruce do stran (v předklonu).
//    Délka paží se uloží v prohlížeči; příště stačí změřit jen klid (asi 7 s).
const CALIB_KEY = 'signaly.calib';
function loadCalib() {
  try { const c = JSON.parse(localStorage.getItem(CALIB_KEY) || 'null'); return c?.v === 2 ? c : null; } catch { return null; } // v1 měřila ruce nahoru
}
function saveCalib(c) { try { localStorage.setItem(CALIB_KEY, JSON.stringify(c)); } catch { /* nic */ } }

SCREENS.calib = async () => {
  const saved = loadCalib();
  setHud('Kalibrace', saved ? 'Rychlá, asi 7 sekund' : 'Asi 10 sekund');
  screen.innerHTML = `
    <div class="calib">
      <ol class="calib-steps" id="csteps" aria-label="Kroky kalibrace">
        <li data-s="frame">Záběr</li><li data-s="rest">Klid</li><li data-s="stretch">${saved ? 'Paže uložené' : 'Ruce do stran'}</li>
      </ol>
      <p class="big-instr" id="instr">Posaď se do záběru</p>
      <p class="check" id="check" aria-live="polite">Spouštím kameru…</p>
      <div class="calib-progress" id="cprog" hidden aria-hidden="true"><span></span></div>
      <ul class="stretch-checks" id="schecks" hidden>
        <li data-k="outL">Levá do strany</li><li data-k="outR">Pravá do strany</li>
      </ul>
      <p class="hint" id="hint">Kamera musí vidět hlavu, ramena a ruce. Sedět můžeš na židli nebo na trenažéru. Jakmile tě uvidím, kalibrace začne sama odpočtem.${saved ? ' Délku paží mám z minula, změřím jen klid.' : ''}</p>
      <ul class="calib-notes" id="notes"></ul>
      <div class="actions">
        <button type="button" id="calib">${saved ? 'Celá kalibrace' : 'Kalibrovat'} <kbd>C</kbd></button>
        <button type="button" id="next" disabled>Pokračovat <kbd>Enter</kbd></button>
        <button type="button" id="kb">Pokračovat bez kamery</button>
      </div>
    </div>`;
  const check = $('check'), instr = $('instr'), hint = $('hint'), notes = $('notes');
  let stage = 'starting';
  let okSince = null;
  let autoStart = true;      // první kalibrace začne sama, další přes C
  let full = !saved;         // celá (s protažením) nebo rychlá (jen klid)

  $('kb').addEventListener('click', () => { app.mode = 'keyboard'; stopCamera(); ensureSession(); go('library'); });
  $('next').addEventListener('click', () => go('library'));
  $('calib').addEventListener('click', () => startCalib(true));

  const setStep = (s, state) => { const li = screen.querySelector(`#csteps [data-s="${s}"]`); if (li) li.className = state; };
  const progress = (ms) => {
    const el = $('cprog');
    el.hidden = false;
    el.style.setProperty('--dur', `${ms}ms`);
    el.classList.remove('run'); void el.offsetWidth; el.classList.add('run');
  };

  if (!app.engine) {
    app.engine = createEngine({ video: $('video'), canvas: $('overlay'), onStatus: (m) => { if ($('check')) $('check').textContent = m; } });
    app.engine.on('frame', ({ check: c }) => {
      // Globální varování, když kamera uživatele nevidí (na všech obrazovkách).
      if (app.mode !== 'camera') return;
      if (!c.ok) { statusEl.textContent = `✗ ${c.msg}`; camWarning = true; }
      else if (camWarning) { statusEl.textContent = ''; camWarning = false; }
    });
  }
  try {
    if (!app.engine.running) {
      if (REPLAY) { await app.engine.loadReplay(); document.body.classList.add('replay'); }
      else { await app.engine.start(); document.body.classList.remove('no-cam'); }
    }
  } catch (err) {
    check.textContent = `✗ ${err.message}`;
    instr.textContent = 'Kamera nejde spustit';
    $('kb').classList.add('primary');
    $('kb').focus();
    return;
  }
  if (app.mode !== 'camera') { stopCamera(); return; } // mezitím přepnul na klávesnici
  if (app.step !== 'calib') return;
  stage = 'position';
  setStep('frame', 'cur');
  check.textContent = 'Hledám tě v obraze…';

  // ---- 1) Záběr: jakmile je postava 1 s vidět, odpočet začne sám ----
  listen('frame', ({ check: c, ts }) => {
    if (stage !== 'position') return;
    if (c.ok) {
      okSince ??= ts;
      check.textContent = `✓ ${c.msg}`;
      if (autoStart && ts - okSince > 1000) startCalib(full);
      else if (!autoStart) instr.textContent = 'Stiskni C';
    } else {
      okSince = null;
      check.textContent = `✗ ${c.msg}`;
      instr.textContent = 'Posaď se do záběru';
    }
  });

  // ---- 2) Klid: odpočet, pak 4 s měření klidové polohy i chvění (šlapání) ----
  async function startCalib(wantFull) {
    if (!['position', 'done'].includes(stage)) return;
    full = wantFull || !saved;
    autoStart = false;
    stage = 'countdown';
    notes.innerHTML = '';
    $('next').disabled = true;
    $('schecks').hidden = true;
    setStep('frame', 'ok'); setStep('rest', 'cur'); setStep('stretch', '');
    instr.textContent = 'Ruce do klidové polohy';
    hint.textContent = 'Seď jako na kole: ruce na řídítkách nebo před sebou. Na trenažéru klidně šlapej, jako když jedeš.';
    speak('Ruce do klidové polohy.');
    await countdown(3, 'Ruce do klidu');
    if (app.step !== 'calib') return;
    stage = 'rest';
    instr.textContent = 'Ruce v klidu';
    check.textContent = 'Měřím klidovou polohu…';
    hint.textContent = 'Šlapat můžeš, ruce nech v klidu. Měřím, jak moc se při tom hýbeš.';
    progress(CALIB_REST_MS);
    await app.engine.calibrate({ ms: CALIB_REST_MS });
    if (app.step !== 'calib') return;
    $('cprog').hidden = true;
    const n = app.engine.classifier.noise;
    // Hýbal se moc (např. mával): zopakuj sám.
    if (n && n.disp > 0.8) {
      sounds.bad();
      stage = 'position';
      autoStart = true;
      okSince = null;
      setStep('rest', 'bad');
      check.textContent = '✗ Během měření ses hodně hýbal. Ruce nech v klidu, šlapat můžeš. Zkusíme to znovu.';
      speak('Během měření ses hodně hýbal. Zkusíme to znovu.');
      return;
    }
    sounds.start();
    setStep('rest', 'ok');
    if (full) startStretch();
    else {
      app.armScale = app.engine.classifier.setScale(saved.scale);
      setStep('stretch', 'ok');
      finishCalib();
    }
  }

  // ---- 3) Dosah do stran: obě ruce do stran a zpět, v předklonu jako na kole ----
  // Nahoru se neměří: narovnal by ses z předklonu. Nevadí ani, když zápěstí vyjede ze záběru.
  let st = null;
  function startStretch() {
    stage = 'stretch';
    setStep('stretch', 'cur');
    st = { phase: 'out', t0: performance.now(), out: { L: -9, R: -9 } };
    $('schecks').hidden = false;
    screen.querySelectorAll('#schecks li').forEach((li) => { li.className = ''; });
    stretchPhase('out');
  }
  function stretchPhase(p) {
    st.phase = p;
    st.t0 = performance.now();
    const T = {
      out: ['Obě ruce do stran', 'Zůstaň v předklonu jako na kole a natáhni obě ruce do stran, jako při signálu zpomalení.'],
      down: ['Ruce zpět do klidu', 'Hotovo, ruce zpátky na řídítka.'],
    }[p];
    instr.textContent = T[0];
    hint.textContent = T[1];
    check.textContent = '';
    speak(T[0]);
  }
  listen('frame', ({ f }) => {
    if (stage !== 'stretch' || !st || !f) return;
    for (const s of ['L', 'R']) st.out[s] = Math.max(st.out[s], f[s].out);
    const mark = (k, ok) => { const li = screen.querySelector(`#schecks [data-k="${k}"]`); if (li && ok) li.className = 'ok'; };
    mark('outL', st.out.L > 0.9); mark('outR', st.out.R > 0.9);
    const el = performance.now() - st.t0;
    if (st.phase === 'out' && ((st.out.L > 0.9 && st.out.R > 0.9 && el > 800) || el > 6000)) stretchPhase('down');
    else if (st.phase === 'down' && ((f.L.out < 0.6 && f.R.out < 0.6 && el > 400) || el > 2500)) endStretch();
  });
  function endStretch() {
    // Dosah do strany (v šířkách ramen); bere se průměr změřených paží.
    const arm = (s) => (st.out[s] > 0.6 ? st.out[s] : null);
    const lens = [arm('L'), arm('R')].filter((x) => x != null);
    const scale = lens.length ? lens.reduce((a, b) => a + b, 0) / lens.length / REF_SIDE_REACH : 1;
    app.armScale = app.engine.classifier.setScale(scale);
    if (lens.length) saveCalib({ v: 2, scale: app.armScale, reachL: arm('L'), reachR: arm('R'), savedAt: new Date().toISOString() });
    setStep('stretch', lens.length ? 'ok' : 'bad');
    $('schecks').hidden = true;
    finishCalib({ measured: lens.length });
    st = null;
  }

  function finishCalib({ measured = null } = {}) {
    stage = 'done';
    const n = app.engine.classifier.noise;
    const adapted = n && Object.entries(n.thresholds).some(([k, v]) => v > DEFAULT_CONFIG[k] + 1e-9);
    instr.textContent = 'Hotovo';
    check.textContent = '✓ Kalibrace hotová.';
    const li = [];
    li.push(`<li class="ok">✓ Klidová poloha${adapted ? ', přizpůsobeno pohybu při šlapání' : ''}.</li>`);
    if (n?.capped) li.push('<li class="err">✗ Při šlapání se hodně hýbeš rukama. Zkus je víc opřít, jinak může přijít falešný začátek gesta.</li>');
    if (measured === 0) li.push('<li class="err">✗ Ruce do stran jsem neviděl, dosah zůstává výchozí. Zkus to znovu klávesou C.</li>');
    else if (measured != null) li.push(`<li class="ok">✓ Dosah paží uložen${Math.abs(app.armScale - 1) > 0.05 ? `, rozpoznávání přizpůsobeno (${Math.round(app.armScale * 100)} %)` : ''}.</li>`);
    else li.push(`<li class="ok">✓ Dosah paží z minula${Math.abs(app.armScale - 1) > 0.05 ? ` (${Math.round(app.armScale * 100)} %)` : ''}.</li>`);
    notes.innerHTML = li.join('');
    hint.textContent = saved || measured ? 'Celou kalibraci zopakuješ klávesou C.' : 'Kalibraci zopakuješ klávesou C.';
    speak('Hotovo. Pokračuj na knihovnu signálů.');
    $('next').disabled = false;
    $('calib').innerHTML = 'Celá kalibrace znovu <kbd>C</kbd>';
    $('next').classList.add('primary');
    $('next').focus();
  }
  keyHandler = (e) => {
    if (e.key.toLowerCase() === 'c') startCalib(true);
  };
};

// 3) Knihovna signálů (Poznat): dlaždice s fotkou, klik na fotku ji zvětší
const ZOOM_ICON = '<svg class="zoom-ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="10" cy="10" r="6.5"/><line x1="15" y1="15" x2="21" y2="21"/><line x1="7" y1="10" x2="13" y2="10"/><line x1="10" y1="7" x2="10" y2="13"/></svg>';
SCREENS.library = () => {
  const kb = app.mode !== 'camera';
  setHud('Knihovna signálů', 'Poznat · ukázka', [['Signálů', '6']]);
  screen.innerHTML = `
    <p class="lead">Prohlédni si všech šest signálů. Kliknutím na fotku ji zvětšíš.</p>
    <div class="cards">
      ${SIGNALS.map((s, i) => `
        <article class="card" id="card-${s.id}" aria-labelledby="h-${s.id}">
          <button type="button" class="zoom" data-zoom="${i}" aria-label="Zvětšit signál ${s.name}">
            <img src="${encodeURI(s.img)}" alt="">${ZOOM_ICON}
          </button>
          <div class="card-body">
            <div class="card-head">
              <h3 id="h-${s.id}">${kb ? `<kbd title="Klávesa">${s.key}</kbd> ` : ''}${s.name}</h3>
              <span class="figwrap">${figureSVG(s.id, `Animace pohybu: ${s.name}`)}</span>
            </div>
            <p class="sit"><b>Kdy:</b> ${s.situation}</p>
            <p><b>Jak:</b> ${s.movement}</p>
          </div>
        </article>`).join('')}
    </div>
    <div class="actions">
      <button type="button" class="primary" id="to-practice">Na nácvik <kbd>Enter</kbd></button>
      <button type="button" id="to-ride">Rovnou do jízdy</button>
    </div>
    <dialog class="lightbox" id="lightbox" aria-labelledby="lb-title"></dialog>`;
  const dlg = $('lightbox');
  let cur = 0;
  const show = (i) => {
    cur = (i + SIGNALS.length) % SIGNALS.length;
    const s = SIGNALS[cur];
    dlg.innerHTML = `
      <div class="lb-inner">
        <img class="lb-photo" src="${encodeURI(s.img)}" alt="Ilustrace signálu ${s.name}">
        <div class="lb-text">
          <h2 id="lb-title">${kb ? `<kbd>${s.key}</kbd> ` : ''}${s.name}</h2>
          <div class="lb-fig">${figureSVG(s.id, `Animace pohybu: ${s.name}`)}</div>
          <p class="sit"><b>Kdy:</b> ${s.situation}</p>
          <p><b>Jak:</b> ${s.movement}</p>
          <div class="actions">
            <button type="button" data-lb="-1" aria-label="Předchozí signál">← Předchozí</button>
            <button type="button" data-lb="1" aria-label="Další signál">Další →</button>
            <button type="button" class="primary" data-lb="close">Zavřít <kbd>Esc</kbd></button>
          </div>
        </div>
      </div>`;
    dlg.querySelectorAll('[data-lb]').forEach((b) => b.addEventListener('click', () => {
      if (b.dataset.lb === 'close') dlg.close(); else show(cur + Number(b.dataset.lb));
    }));
    if (!dlg.open) dlg.showModal();
    dlg.querySelector('.primary').focus();
  };
  // Klik mimo obsah (na ztmavené pozadí) zavře.
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
  dlg.addEventListener('close', () => screen.querySelector(`[data-zoom="${cur}"]`)?.focus());
  screen.querySelectorAll('[data-zoom]').forEach((b) => b.addEventListener('click', () => show(Number(b.dataset.zoom))));
  cleanups.push(() => { if (dlg.open) dlg.close(); });
  keyHandler = (e) => {
    if (!dlg.open) return;
    if (e.key === 'ArrowRight') show(cur + 1);
    if (e.key === 'ArrowLeft') show(cur - 1);
  };
  $('to-practice').addEventListener('click', () => go('practice', SIGNALS.map((s) => s.id)));
  $('to-ride').addEventListener('click', () => go('ride'));
};

// 4) Nácvik (Provést): signály postupně, max. 3 pokusy
SCREENS.practice = (queue) => {
  if (!Array.isArray(queue)) queue = SIGNALS.map((s) => s.id);
  let idx = 0, attempts = 0, busy = false;
  const cam = app.mode === 'camera' && app.engine?.calibrated;

  function render() {
    const s = SIG[queue[idx]];
    setHud('Nácvik', 'Provést · napodob ukázku', [['Signál', `${idx + 1}/${queue.length}`], ['Pokus', `${attempts + 1}/${CFG.maxAttempts}`]]);
    screen.innerHTML = `
      <div class="practice">
        <div class="practice-vis">
          ${figureSVG(s.id, `Animace pohybu: ${s.name}`)}
          <img class="photo" src="${encodeURI(s.img)}" alt="Ilustrace signálu ${s.name}">
        </div>
        <div>
          <p class="label">Ukaž signál${cam ? '' : ` <kbd>${s.key}</kbd>`}</p>
          <p class="sig-name">${s.name}</p>
          <p class="lead">${s.movement}</p>
          <p class="muted">Kdy: ${s.situation}</p>
          <div class="attempts" aria-label="Pokus ${attempts + 1} z ${CFG.maxAttempts}">
            ${Array.from({ length: CFG.maxAttempts }, (_, i) => `<span class="${i < attempts ? 'used' : i === attempts ? 'cur' : ''}"></span>`).join('')}
          </div>
          <div class="fb" id="fb" aria-live="polite">
            <p class="d">${cam ? 'Předveď gesto a vrať se do klidové polohy.' : 'Stiskni klávesu signálu nebo klikni na něj.'}</p>
          </div>
          ${cam ? '' : choicesHTML()}
          <div class="actions">
            <button type="button" id="again">▶ Zopakovat zadání <kbd>P</kbd></button>
            <button type="button" id="skip">Přeskočit <kbd>N</kbd></button>
            <button type="button" id="to-ride">Do jízdy <kbd>J</kbd></button>
          </div>
        </div>
      </div>`;
    $('again').addEventListener('click', prompt);
    $('skip').addEventListener('click', next);
    $('to-ride').addEventListener('click', () => go('ride'));
    bindChoices((id) => handle(id, 1, '', 'keyboard'), true);
    prompt();
  }
  function prompt() {
    const s = SIG[queue[idx]];
    speak(`Ukaž ${s.say}. ${s.movement}`);
  }
  function next() {
    idx++; attempts = 0; busy = false;
    if (idx >= queue.length) go('ride'); else render();
  }
  function handle(rec, conf, desc, input) {
    if (busy) return;
    busy = true;
    const expected = queue[idx];
    let fb = feedbackFor(expected, rec, desc);
    if (!fb.ok && input === 'keyboard' && rec) fb = { ...fb, title: 'Jiný signál', text: `To je signál ${SIG[rec].name.toLowerCase()}. ${SIG[expected].expect}` };
    attempts++;
    log({ phase: 'practice', trial: idx + 1, attempt: attempts, expected, recognized: rec, correct: fb.ok, confidence: conf, reactionMs: null, input });
    const el = $('fb');
    if (fb.ok) {
      sounds.ok();
      el.innerHTML = `<p class="t ok">✓ Správně</p><p class="d">${fb.text}</p>`;
      speak(`Správně. ${fb.text}`);
      later(next, CFG.practiceOkMs);
      return;
    }
    sounds.bad();
    const last = attempts >= CFG.maxAttempts;
    el.innerHTML = `<p class="t err">✗ ${fb.title}</p><p class="d">${fb.text}${last ? ' Nevadí, jedeme dál.' : ' Zkus to znovu.'}</p>`;
    speak(`${fb.text}${last ? ' Nevadí, jedeme dál.' : ' Zkus to znovu.'}`);
    if (last) later(next, CFG.practiceBadMs + 800);
    else later(() => {
      busy = false;
      const dots = screen.querySelectorAll('.attempts span');
      dots.forEach((d, i) => { d.className = i < attempts ? 'used' : i === attempts ? 'cur' : ''; });
      setHud('Nácvik', 'Provést · napodob ukázku', [['Signál', `${idx + 1}/${queue.length}`], ['Pokus', `${attempts + 1}/${CFG.maxAttempts}`]]);
    }, CFG.practiceBadMs);
  }
  listen('result', (out) => cam && handle(out.result.gesture, out.result.confidence, out.result.desc, 'camera'));
  listen('unknown', (out) => cam && handle(null, 0, out.result.desc, 'camera'));
  keyHandler = (e) => {
    const id = KEY2SIG[e.key];
    if (id) { handle(id, 1, '', 'keyboard'); return; }
    const k = e.key.toLowerCase();
    if (k === 'p') prompt();
    if (k === 'n') next();
    if (k === 'j') go('ride');
  };
  render();
};

// Režim bez kamery: kamera se vypne (video zůstává jen u tebe a nic neběží zbytečně).
function stopCamera() {
  if (app.engine?.running && !REPLAY) app.engine.stop();
  document.body.classList.add('no-cam');
  statusEl.textContent = '';
}

// Výběr signálu myší (režim bez kamery). Klávesové zkratky 1–6 platí dál.
// V jízdě jen obrázky gest bez názvu: poznat signál podle pohybu je součást úkolu.
function choicesHTML({ pics = false } = {}) {
  return `<div class="choices${pics ? ' pics' : ''}" role="group" aria-label="Vyber signál">
    ${SIGNALS.map((s) => pics
    ? `<button type="button" data-sig="${s.id}" aria-label="${s.name} (klávesa ${s.key})"><img src="${encodeURI(s.img)}" alt=""><kbd>${s.key}</kbd></button>`
    : `<button type="button" data-sig="${s.id}"><kbd>${s.key}</kbd> ${s.name}</button>`).join('')}
  </div>`;
}
function bindChoices(onPick, enabled = false) {
  screen.querySelectorAll('[data-sig]').forEach((b) => {
    b.disabled = !enabled;
    b.addEventListener('click', () => onPick(b.dataset.sig));
  });
}
function setChoicesEnabled(on) { screen.querySelectorAll('[data-sig]').forEach((b) => { b.disabled = !on; }); }

// 5) Jízda: nejdřív nastavení, pak ubíhající silnice a situace, které najíždějí jedna za druhou
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

SCREENS.ride = () => {
  const cam = app.mode === 'camera' && app.engine?.calibrated;
  const ask = app.selfMid == null; // druhé měření jen před první jízdou
  setHud('Jízda', `${RIDE.durationMin} min · tempo se zrychluje`);
  screen.innerHTML = `
    <div class="ride-setup">
      <p class="lead">Hned po startu na tebe začnou po silnici najíždět situace, jedna za druhou. Signál musíš ukázat dřív, než situace projede kolem. Začínáš pomalu (7 s na signál). Když odpovídáš správně, tempo se postupně zrychlí, po chybách zase zpomalí. Díru a překážku ukazuj rukou na té straně, kde jsou. Jízda trvá ${RIDE.durationMin} minuty.</p>
      ${cam ? '' : '<p class="note">Bez kamery vybíráš signál myší z obrázků gest nebo klávesami 1–6. Hodnotí se jen Poznat a Zareagovat.</p>'}
      ${ask ? `<div class="conf mid">
        <p class="eyebrow">Měření 2 ze 3 · po nácviku</p>
        ${confidenceHTML('self2-q', 'Jak jistě se teď po nácviku cítíš v signálech?', app.selfMid)}
      </div>` : ''}
      <div class="actions">
        <button type="button" id="go-ride" ${ask ? 'disabled' : 'class="primary"'}>Vyjet <kbd>Enter</kbd></button>
      </div>
    </div>`;
  const btn = $('go-ride');
  if (ask) keyHandler = bindConfidence((v) => { app.selfMid = v; storage.updateSession(app.session, { selfMid: v }); }, btn);
  btn.addEventListener('click', () => rideRun());
};

function rideRun() {
  cleanups.forEach((f) => f());
  cleanups = [];
  app.run++;
  const cam = app.mode === 'camera' && app.engine?.calibrated;
  const levels = RIDE.levels;
  let level = 0; // vždy začíná pomalu
  const maxLevel = levels.length - 1;
  const durationMs = RIDE.durationMin * 60000; // pevně 4 min
  const results = [];
  let streakOk = 0, streakBad = 0;
  let bag = [];
  let lastSignal = null;
  let startT = null;          // začátek jízdy (po odpočtu)
  let cur = null;             // situace na silnici: { it, appearT, onsetT, done, passed, limit, level }
  let ended = false;
  const usedSit = {};
  const SIDE_TEXT = { L: 'vlevo', R: 'vpravo' };
  const HAND_TEXT = { L: 'levou', R: 'pravou' };

  screen.innerHTML = `
    <div class="ride${cam ? '' : ' with-pics'}">
      <div class="ride-main">
      <div class="road" id="road" aria-hidden="true">
        <div class="road-plane"><div class="edge l"></div><div class="lane"></div><div class="edge r"></div><div class="cross-mark" id="cross" hidden></div></div>
        <div class="sit-icon hidden" id="icon"></div>
      </div>
      <p class="sit-text" id="sit-text" aria-live="assertive"></p>
      <div class="timebar" id="bar" aria-hidden="true"><span></span></div>
      <p class="timeleft" id="left">&nbsp;</p>
      <div class="actions center">
        <button type="button" id="stop-ride">Ukončit jízdu <kbd>Esc</kbd></button>
      </div>
      </div>
      ${cam ? '' : choicesHTML({ pics: true })}
    </div>`;
  bindChoices((id) => { if (cur && !cur.done) finish(id, 1, '', 'keyboard', performance.now() - cur.appearT); });
  $('stop-ride').addEventListener('click', () => finishRide());
  const road = $('road');
  const setRoadSpeed = () => road.style.setProperty('--road', `${levels[level].road}s`);
  setRoadSpeed();

  const elapsed = () => (startT == null ? 0 : performance.now() - startT);
  const hudUpdate = () => {
    const score = results.filter((r) => r.success).length;
    const rts = results.filter((r) => r.correct && r.reactionMs != null).map((r) => r.reactionMs);
    setHud('Jízda', cam ? 'Poznat · Zareagovat · Provést' : 'Poznat · Zareagovat (bez kamery)', [
      ['Tempo', `${level + 1}/${levels.length}`],
      ['Skóre', `${score}/${results.length}`],
      ['Prům. reakce', rts.length ? fmt(rts.reduce((a, b) => a + b, 0) / rts.length) : '–'],
    ]);
    // Odpočet do konce jízdy, velký vlevo nahoře.
    hud.insertAdjacentHTML('beforeend', `<p class="ride-clock" role="timer" aria-label="Zbývá ${clock(durationMs - elapsed())}"><small>Zbývá</small>${clock(durationMs - elapsed())}</p>`);
  };
  hudUpdate();
  every(() => {
    hudUpdate();
    // Čas vypršel: jízda končí přesně po 4 minutách (rozjetá situace se nezapočítá).
    if (startT != null && elapsed() >= durationMs) finishRide();
  }, 250);

  // Každý signál přijde aspoň jednou za šest situací, stejný signál ne dvakrát za sebou.
  function nextSituation() {
    if (!bag.length) {
      bag = shuffle(SIGNALS.map((s) => s.id));
      if (bag[0] === lastSignal) bag.push(bag.shift());
    }
    const sig = bag.shift();
    lastSignal = sig;
    const opts = SITUATIONS.filter((x) => x.signal === sig);
    const fresh = opts.filter((x) => !usedSit[x.id]);
    const pool = fresh.length ? fresh : opts;
    if (!fresh.length) opts.forEach((x) => { delete usedSit[x.id]; });
    const pick = pool[Math.floor(Math.random() * pool.length)];
    usedSit[pick.id] = true;
    if (!pick.sided) return { ...pick, side: null };
    const side = Math.random() < 0.5 ? 'L' : 'R';
    return { ...pick, side, id: `${pick.id}-${side}`, text: `${pick.text} ${SIDE_TEXT[side]}` };
  }

  const waitRest = () => new Promise((resolve) => {
    if (!cam || app.engine.phase === 'rest') { resolve(); return; }
    const t0 = performance.now();
    const iv = every(() => {
      if (app.engine.phase === 'rest' || performance.now() - t0 > CFG.restWaitMs) { clearInterval(iv); resolve(); }
    }, 100);
  });

  function scheduleNext(ms) {
    later(async () => {
      if (ended) return;
      await waitRest();
      if (app.step !== 'ride' || ended) return;
      appear();
    }, ms);
  }

  // Situace se objeví na horizontu a za `limit` ms projede kolem tebe. Do té doby je čas na signál.
  // Další situace přijede, až tahle projede: v pomalém tempu jedou pomalu a přijíždějí méně často.
  function appear() {
    const it = nextSituation();
    const limit = levels[level].limit;
    const icon = $('icon'), bar = $('bar'), cross = $('cross');
    // Rýha přes celou silnici: kreslí se přímo na plochu silnice (v perspektivě od kraje ke kraji).
    const across = !!it.across;
    icon.innerHTML = across ? '' : ICONS[it.icon] || '';
    cross.hidden = !across;
    cross.className = 'cross-mark';
    cross.style.setProperty('--limit', `${limit}ms`);
    if (across) { void cross.offsetWidth; cross.classList.add('run'); }
    icon.style.setProperty('--limit', `${limit}ms`);
    bar.style.setProperty('--limit', `${limit}ms`);
    icon.className = `sit-icon${it.side ? ` side-${it.side}` : ''}`;
    bar.classList.remove('run');
    void icon.offsetWidth; // restart CSS přechodu
    icon.classList.add('run');
    bar.classList.add('run');
    $('sit-text').textContent = it.text;
    speak(it.text);
    sounds.start();
    setChoicesEnabled(true);
    cur = { it, appearT: performance.now(), onsetT: null, done: false, passed: false, limit, level };
    app.replayHand = it.side === 'L' ? 'left' : it.side === 'R' ? 'right' : null;
    const mine = cur;
    const iv = every(() => {
      if (mine.done) { clearInterval(iv); return; }
      const left = Math.max(0, limit - (performance.now() - mine.appearT));
      $('left').textContent = mine.onsetT ? 'Vidím gesto…' : fmt(left);
    }, 100);
    later(() => passBy(mine), limit);
  }

  // Situace projela kolem.
  function passBy(mine) {
    mine.passed = true;
    $('icon').classList.add('hidden');
    $('cross').hidden = true;
    $('bar').classList.remove('run');
    if (!mine.done && mine.onsetT == null) finish(null, 0, '', 'timeout');
    else if (mine.done) next();
    // jinak gesto běží a výsledek ještě přijde (finish pak zavolá next)
  }
  function next() {
    later(() => { $('sit-text').textContent = ''; $('left').innerHTML = '&nbsp;'; }, 0);
    scheduleNext(RIDE.nextMs);
  }

  listen('onset', (out) => {
    if (!cam || !cur || cur.done || cur.onsetT != null) return;
    if (out.onsetT < cur.appearT - 30) return; // gesto začalo před objevením situace
    cur.onsetT = out.onsetT;
    const mine = cur;
    later(() => { if (!mine.done) finish(null, 0, 'gesto nedokončeno', 'camera'); }, 2300);
  });
  listen('result', (out) => {
    if (cam && cur && !cur.done && cur.onsetT != null) finish(out.result.gesture, out.result.confidence, out.result.desc, 'camera', null, out.result.hand);
  });
  listen('unknown', (out) => {
    if (cam && cur && !cur.done && cur.onsetT != null) finish(null, 0, out.result.desc, 'camera');
  });
  keyHandler = (e) => {
    if (e.key === 'Escape') { finishRide(); return; }
    const id = KEY2SIG[e.key];
    if (id && cur && !cur.done) finish(id, 1, '', 'keyboard', performance.now() - cur.appearT);
  };

  function finish(rec, conf, desc, input, keyReaction, hand = null) {
    const { it, limit } = cur;
    cur.done = true;
    setChoicesEnabled(false);
    const reaction = input === 'keyboard' ? keyReaction : cur.onsetT != null ? cur.onsetT - cur.appearT : null;
    const timeout = input === 'timeout';
    const inTime = reaction != null && reaction <= limit;
    const correct = rec === it.signal;
    // S kamerou se u díry a překážky kontroluje i ruka (strana situace).
    const wrongHand = correct && input === 'camera' && !!it.side && !!hand && hand !== it.side;
    const success = correct && inTime && !wrongHand;
    const r = { situation: it, expected: it.signal, recognized: rec, confidence: conf, reactionMs: reaction, input: timeout ? (cam ? 'camera' : 'keyboard') : input, correct, inTime, success, desc, level: cur.level, limit, side: it.side, hand, wrongHand };
    results.push(r);
    log({ phase: 'ride', trial: results.length, attempt: 1, situationId: it.id, situation: it.text, expected: it.signal, recognized: rec, correct, inTime, confidence: conf, reactionMs: reaction, input: r.input, level: cur.level + 1, limitMs: limit, side: it.side, hand });

    const name = SIG[it.signal].name;
    let html;
    if (success) html = `<span class="ok">✓ ${name}</span><small>${fmt(reaction)}</small>`;
    else if (wrongHand) html = `<span class="err">✗ Druhou rukou</span><small>${name} je ${SIDE_TEXT[it.side]}, ukaž ${HAND_TEXT[it.side]} rukou</small>`;
    else if (correct) html = `<span class="err">✗ Pozdě</span><small>${name} · ${fmt(reaction)} (limit ${fmt(limit)})</small>`;
    else if (timeout) html = `<span class="err">✗ Nestihl jsi to</span><small>správně: ${name}</small>`;
    else if (rec) html = `<span class="err">✗ ${SIG[rec].name}</span><small>správně: ${name}</small>`;
    else html = `<span class="err">✗ Nerozpoznáno</span><small>správně: ${name}</small>`;
    if (success) sounds.ok(); else sounds.bad();
    $('left').textContent = success ? '✓' : '✗';
    $('icon').classList.add(success ? 'answered-ok' : 'answered-bad');
    $('cross').classList.add(success ? 'answered-ok' : 'answered-bad');
    showFlash(html, CFG.feedbackMs);

    // Tempo podle úspěšnosti
    if (success) { streakOk++; streakBad = 0; } else { streakBad++; streakOk = 0; }
    if (streakOk >= RIDE.upAfter && level < maxLevel) { level++; streakOk = 0; later(() => showFlash('<span class="ok">Tempo +</span><small>Daří se, zrychlujeme</small>', 1400), CFG.feedbackMs); }
    if (streakBad >= RIDE.downAfter && level > 0) { level--; streakBad = 0; later(() => showFlash('<span>Tempo −</span><small>Trochu zpomalíme</small>', 1400), CFG.feedbackMs); }
    setRoadSpeed();
    hudUpdate();
    if (cur.passed) next(); // výsledek přišel až po průjezdu (gesto z kamery)
  }

  function finishRide() {
    if (ended) return;
    ended = true;
    app.replayHand = null;
    app.lastRide = { results, run: app.run, cam, durationMs: startT ? Math.min(elapsed(), durationMs) : 0, endLevel: level };
    go('self3');
  }

  const start = () => {
    startT = performance.now();
    hudUpdate();
    scheduleNext(0); // první situace hned po startu
  };
  countdown(3, cam ? 'Ruce do klidu' : 'Připrav se').then(start);
}

// 6) Shrnutí (bez hlasového čtení)
// Tempo pro graf progresu: úroveň (1–6) u každé situace, s popiskem začátku a konce.
function tempoPoints(results) {
  if (!results.length) return [{ v: 1, label: 'Start' }];
  return results.map((r, i) => ({ v: r.level + 1, label: i === 0 ? 'Start' : i === results.length - 1 ? 'Konec' : '' }));
}
function maxLevelOf(results) { return results.length ? Math.max(...results.map((r) => r.level)) + 1 : 1; }

// 5b) Třetí měření: hned po jízdě, ještě před výsledky
SCREENS.self3 = () => {
  if (!app.lastRide) { go('ride'); return; }
  setHud('Jízda dokončena', 'Měření 3 ze 3');
  screen.innerHTML = `
    <div class="self3 conf">
      <p class="eyebrow">Měření 3 ze 3 · po jízdě</p>
      ${confidenceHTML('self3-q', 'Jak jsi si jistý signály při skupinové jízdě nyní?', null, 'Pak uvidíš výsledky jízdy a jak se tvoje jistota měnila od začátku.')}
      <div class="actions">
        <button type="button" id="next" disabled>Zobrazit výsledky <kbd>Enter</kbd></button>
      </div>
    </div>`;
  keyHandler = bindConfidence((v) => { app.selfPost = v; storage.updateSession(app.session, { selfPost: v }); }, $('next'));
  $('next').addEventListener('click', () => go('summary'));
};

SCREENS.summary = () => {
  const ride = app.lastRide;
  if (!ride) { go('ride'); return; }
  const { results } = ride;
  const n = results.length;
  const score = results.filter((r) => r.success).length;
  const okRts = results.filter((r) => r.correct && r.reactionMs != null);
  const avg = okRts.length ? okRts.reduce((a, r) => a + r.reactionMs, 0) / okRts.length : null;
  const perSig = Object.fromEntries(SIGNALS.map((s) => [s.id, { n: 0, ok: 0, fails: 0, rts: [] }]));
  for (const r of results) {
    const p = perSig[r.expected];
    p.n++;
    if (r.success) p.ok++; else p.fails++;
    if (r.correct && r.reactionMs != null) p.rts.push(r.reactionMs);
  }
  const avgOf = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  const timed = Object.entries(perSig).filter(([, p]) => p.rts.length).map(([id, p]) => ({ id, avg: avgOf(p.rts) })).sort((a, b) => a.avg - b.avg);
  const fastest = timed[0], slowest = timed[timed.length - 1];
  let weak = Object.entries(perSig).filter(([, p]) => p.fails).sort((a, b) => b[1].fails - a[1].fails).map(([id]) => id);
  const allOk = n > 0 && !weak.length;
  if (!weak.length && slowest) weak = [slowest.id];
  if (!weak.length) weak = SIGNALS.map((s) => s.id);
  const kbUsed = results.some((r) => r.input === 'keyboard');

  setHud('Shrnutí', `Jízda ${ride.run} · ${clock(ride.durationMs)}`, [['Skóre', `${score}/${n}`], ['Prům. reakce', fmt(avg)], ['Tempo na konci', `${ride.endLevel + 1}/${RIDE.levels.length}`]]);
  screen.innerHTML = `
    <div class="summary">
      <div class="stats">
        <div class="stat">Skóre<b>${score}/${n}</b></div>
        <div class="stat">Prům. reakce<b>${fmt(avg)}</b></div>
        <div class="stat">Nejrychlejší<b>${fastest ? `${SIG[fastest.id].name} ${fmt(fastest.avg)}` : '–'}</b></div>
        <div class="stat">Nejpomalejší<b>${slowest ? `${SIG[slowest.id].name} ${fmt(slowest.avg)}` : '–'}</b></div>
        <div class="stat">${allOk ? 'Vše správně, nejpomalejší' : 'Procvič'}<b>${weak.slice(0, 2).map((id) => SIG[id].name).join(', ')}</b></div>
      </div>
      ${kbUsed ? '<p class="note">Část odpovědí byla zadaná bez kamery. U nich se hodnotí jen Poznat a Zareagovat, provedení gesta ne.</p>' : ''}
      ${n ? `<div class="chart-wrap" id="chart">${reactionChartSVG(results.map((r, i) => ({ value: r.reactionMs, limit: r.limit, state: r.success ? 'ok' : 'bad', aria: `${i + 1}. ${r.situation.text}: ${SIG[r.expected].name}, ${r.reactionMs == null ? 'bez reakce' : fmt(r.reactionMs)}, ${r.success ? 'správně' : 'chyba'}` })), { title: `Reakční doby v pořadí jízdy: ${score} z ${n} správně. Výš = pomalejší reakce.` })}<div class="tip" id="tip" role="tooltip" hidden></div></div>` : '<p class="lead">Jízda skončila dřív, než přišla první situace.</p>'}
      <div class="sum-grid">
        <table class="sig-table">
          <caption class="sr-only">Výsledky podle signálu</caption>
          <thead><tr><th scope="col">Signál</th><th scope="col">Správně</th><th scope="col">Prům. reakce</th></tr></thead>
          <tbody>${SIGNALS.map((s) => {
            const p = perSig[s.id];
            return `<tr><th scope="row">${s.name}</th><td>${p.n ? `${p.ok}/${p.n}` : '–'}${p.fails ? ' <span class="err">✗</span>' : p.n ? ' <span class="ok">✓</span>' : ''}</td><td>${p.rts.length ? fmt(avgOf(p.rts)) : '–'}</td></tr>`;
          }).join('')}</tbody>
        </table>
        <div>
          <h2>Tvůj progres</h2>
          <div class="progress-grid">
            <figure class="progress">
              <figcaption>Jistota v signálech <span class="muted">(1–5)</span></figcaption>
              ${progressSVG([{ v: app.selfPre, label: 'Začátek' }, { v: app.selfMid, label: 'Po nácviku' }, { v: app.selfPost, label: 'Po jízdě' }], { title: `Jistota: na začátku ${app.selfPre ?? '–'}, po nácviku ${app.selfMid ?? '–'}, po jízdě ${app.selfPost ?? '–'}` })}
            </figure>
            <figure class="progress">
              <figcaption>Tempo jízdy <span class="muted">(nejvýš ${maxLevelOf(results)} z ${RIDE.levels.length})</span></figcaption>
              ${progressSVG(tempoPoints(results), { maxY: RIDE.levels.length, step: true, showValues: false, title: `Tempo: začátek 1, nejvýš ${maxLevelOf(results)}, konec ${ride.endLevel + 1} z ${RIDE.levels.length}` })}
            </figure>
          </div>
          <div class="actions">
            <button type="button" class="primary" id="weak">Procvičit slabé signály</button>
            <button type="button" id="again">Jet znovu</button>
            <button type="button" id="csv">Export CSV <kbd>E</kbd></button>
          </div>
        </div>
      </div>
      ${n ? `<details class="all-results">
        <summary>Body trasy (${n})</summary>
        <ol class="results">
          ${results.map((r, i) => `<li id="res-${i}">${r.success ? '<span class="ok">✓</span>' : '<span class="err">✗</span>'} ${esc(r.situation.text)}: <b>${SIG[r.expected].name}</b>
            ${r.wrongHand ? ' · jinou rukou' : ''}${r.correct ? '' : ` · ${r.recognized ? `ukázal jsi ${SIG[r.recognized].say}` : r.reactionMs == null ? 'bez reakce' : 'nerozpoznáno'}`}
            · ${fmt(r.reactionMs)}${r.correct && !r.inTime ? ` (pozdě, limit ${fmt(r.limit)})` : ''}${r.input === 'keyboard' ? ' · bez kamery' : ''}</li>`).join('')}
        </ol>
      </details>` : ''}
      <p class="muted small">Uložených pokusů v tomto prohlížeči: ${storage.count()}.</p>
    </div>`;
  $('weak').addEventListener('click', () => go('practice', weak));
  $('again').addEventListener('click', () => go('ride'));
  $('csv').addEventListener('click', () => storage.downloadCSV());
  // Graf: po najetí / fokusu popisek, po kliknutí odkaz na bod v seznamu trasy.
  const chart = $('chart');
  if (chart) {
    const tip = $('tip');
    const showTip = (g) => {
      const r = results[Number(g.dataset.i)];
      tip.innerHTML = `<b>${SIG[r.expected].name}</b> ${r.reactionMs == null ? 'bez reakce' : fmt(r.reactionMs)} ${r.success ? '<span class="ok">✓</span>' : '<span class="err">✗</span>'}<small>${Number(g.dataset.i) + 1}. ${esc(r.situation.text)}</small>`;
      tip.hidden = false;
      const cb = chart.getBoundingClientRect(), gb = g.getBoundingClientRect();
      tip.style.left = `${gb.left + gb.width / 2 - cb.left}px`;
      tip.style.top = `${gb.top - cb.top}px`;
    };
    const hideTip = () => { tip.hidden = true; };
    const jump = (g) => {
      const d = screen.querySelector('.all-results');
      d.open = true;
      screen.querySelectorAll('.results li.hl').forEach((li) => li.classList.remove('hl'));
      const li = $(`res-${g.dataset.i}`);
      li.classList.add('hl');
      li.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' });
    };
    chart.querySelectorAll('.cpt').forEach((g) => {
      g.addEventListener('mouseenter', () => showTip(g));
      g.addEventListener('focus', () => showTip(g));
      g.addEventListener('mouseleave', hideTip);
      g.addEventListener('blur', hideTip);
      g.addEventListener('click', () => jump(g));
      g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); jump(g); } });
    });
  }
  keyHandler = (e) => {
    if (e.key.toLowerCase() === 'e') storage.downloadCSV();
  };
};

// ---------- Start ----------
go('intro');
