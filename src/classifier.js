// Pravidlový klasifikátor gest jako stavový automat.
//
//   rest ──(zápěstí nebo loket opustí klidovou zónu / poskočí ramena = ZAČÁTEK GESTA, čas reakce)──► active
//   active ──(pravidlo splněno)──► recognized ──(ruce zpět v klidu)──► rest
//   active ──(nic do decideMs)──► unknown ──(ruce zpět v klidu)──► rest
//
// Vstup: frameFeatures() pro každý snímek. Výstup: stav + událost (onset / result).

import { windowFeatures, restFromFrames, oscillation } from './features.js';
import { DEFAULT_CONFIG } from './gesture-config.js';

export const GESTURES = ['stop', 'slow', 'hole', 'rails', 'standing', 'obstacle'];

const clamp01 = (x) => Math.max(0, Math.min(1, x));
const quantile = (a, p) => { if (!a.length) return 0; const b = [...a].sort((x, y) => x - y); return b[Math.min(b.length - 1, Math.floor(p * b.length))]; };

// Přizpůsobení chvění v klidu (např. šlapání na trenažéru). Práh = max(výchozí, k × chvění),
// ale nikdy nad strop, aby gesta zůstala rozpoznatelná. Stropy jsou z nahrávek:
// gesta posunou zápěstí o ≥ 0,87 šířky ramen, jízda ze sedla oba lokty o ≥ 0,31 a kmitá lokty ≥ 0,31.
const NOISE_RULES = {
  restRadius: { from: 'disp', k: 1.6, cap: 0.5 },
  elbowRestRadius: { from: 'elDisp', k: 1.6, cap: 0.27 },
  bounceThr: { from: 'bounce', k: 1.6, cap: 0.45 },
  standSwing: { from: 'eSwing', k: 1.5, cap: 0.22 },
};

/** Chvění v klidu z kalibračních snímků (98. percentil odchylek od klidové polohy). */
export function restNoise(feats, rest, cfg) {
  const disp = feats.map((f) => Math.max(Math.hypot(f.L.out - rest.L.out, f.L.up - rest.L.up), Math.hypot(f.R.out - rest.R.out, f.R.up - rest.R.up)));
  const el = feats.map((f) => Math.max(Math.abs(f.L.elOut - rest.L.elOut), Math.abs(f.R.elOut - rest.R.elOut)));
  const bounce = feats.map((f) => Math.abs(f.shY - rest.shY));
  // Kmitání loktů (jako u jízdy ze sedla) – bere se slabší z obou loktů, stejně jako pravidlo.
  const eSwing = Math.min(oscillation(feats.map((f) => f.L.elOut), cfg.elbowHyst).swing, oscillation(feats.map((f) => f.R.elOut), cfg.elbowHyst).swing);
  return { disp: quantile(disp, 0.98), elDisp: quantile(el, 0.98), bounce: quantile(bounce, 0.98), eSwing, frames: feats.length };
}
// Jistota z rezervy nad prahem: 0.5 na prahu, 1.0 při rezervě `scale`.
const margin = (value, thr, scale) => clamp01(0.5 + (0.5 * (value - thr)) / scale);

/** Vyhodnotí pravidla na okně. Vrátí seřazené kandidáty [{gesture, conf}]. */
export function evaluateRules(A, O, cfg) {
  const c = [];
  // Jízda ze sedla („křidélka“): OBA lokty současně kmitají do strany a zpět.
  const bothSwing = Math.min(A.eSwing, O.eSwing);
  const bothRev = Math.min(A.eRev, O.eRev);
  if (bothSwing > cfg.standSwing && bothRev >= cfg.standRev) {
    c.push({ gesture: 'standing', conf: margin(bothSwing, cfg.standSwing, 0.2) });
  }
  // Jednoruční gesta: když se hýbou oba lokty, čeká se, jestli nejde o jízdu ze sedla.
  if (Math.min(A.maxElDisp, O.maxElDisp) >= cfg.standElDisp) return c.sort((a, b) => b.conf - a.conf);
  // Zastavení: zápěstí nad úrovní ramen, ruka šla nahoru bokem (nebo je vysoko nad hlavou).
  // Ruka u obličeje (podrbání, brýle) zůstává u středu těla, a proto neprojde.
  const stopPath = A.maxOut > cfg.stopPathOut || A.up > cfg.stopHighUp;
  if (A.up > cfg.stopUp && A.out > cfg.stopMinOut && stopPath && A.upHeldMs >= cfg.stopHoldMs) {
    c.push({ gesture: 'stop', conf: Math.min(margin(A.up, cfg.stopUp, 0.5), margin(A.out, cfg.stopMinOut, 0.4)) });
  }
  // Překážka: ruka byla do strany a pak šla za tělo (z) nebo zmizela z obrazu (visibility).
  if (A.maxOut > cfg.sideOut && (A.maxBack > cfg.backThr || A.minVis < cfg.visThr)) {
    const m = Math.max(margin(A.maxBack, cfg.backThr, 0.25), margin(cfg.visThr - A.minVis, 0, 0.3));
    c.push({ gesture: 'obstacle', conf: m });
  }
  const atSide = A.out > cfg.sideOut && A.up < cfg.sideMaxUp;
  // Díra: ruka do strany a v klidu.
  if (atSide && A.stillMs >= cfg.stillMs && A.spread < cfg.holeSpread) {
    c.push({ gesture: 'hole', conf: margin(cfg.holeSpread - A.spread, 0, cfg.holeSpread) });
  }
  // Koleje: kmitání do strany (vodorovně) převažuje.
  if (A.maxOut > cfg.sideOut && A.hRev >= cfg.minRev && A.hSwing > cfg.railsSwing && A.hSwing > A.vSwing * cfg.axisRatio) {
    c.push({ gesture: 'rails', conf: Math.min(margin(A.hSwing, cfg.railsSwing, 0.3), margin(A.hSwing / Math.max(A.vSwing, 0.01), cfg.axisRatio, 1)) });
  }
  // Zpomalení: kmitání nahoru a dolů převažuje.
  if (A.maxOut > cfg.sideOut && A.vRev >= cfg.minRev && A.vSwing > cfg.slowSwing && A.vSwing * cfg.axisRatio >= A.hSwing) {
    c.push({ gesture: 'slow', conf: Math.min(margin(A.vSwing, cfg.slowSwing, 0.4), margin(A.vSwing / Math.max(A.hSwing, 0.01), 1 / cfg.axisRatio, 1)) });
  }
  return c.sort((a, b) => b.conf - a.conf);
}

/** Krátký popis toho, co klasifikátor vidí (pro zpětnou vazbu a ladění). */
export function describe(A, O, cfg) {
  if (!A) return 'nevidím ruce';
  if (O && Math.min(A.eSwing, O.eSwing) > cfg.standSwing) return 'oba lokty kmitají do stran';
  if (O && Math.min(A.maxElDisp, O.maxElDisp) >= cfg.standElDisp) return Math.min(A.eRev, O.eRev) ? 'lokty se hýbou málo' : 'lokty do stran, bez kmitání';
  if (A.up > cfg.stopUp) return A.out > cfg.stopMinOut && (A.maxOut > cfg.stopPathOut || A.up > cfg.stopHighUp) ? 'ruka nahoře' : 'ruka u obličeje';
  if (A.maxOut > cfg.sideOut && (A.maxBack > cfg.backThr || A.minVis < cfg.visThr)) return 'ruka šla za tělo';
  if (A.maxOut > cfg.sideOut) {
    if (A.hSwing > cfg.railsSwing && A.hSwing > A.vSwing * cfg.axisRatio) return 'kmitání paže do strany';
    if (A.vSwing > cfg.slowSwing) return 'kmitání paže nahoru a dolů';
    if (A.spread < cfg.holeSpread) return 'paže do strany, v klidu';
    return 'paže do strany, v pohybu';
  }
  if (A.disp > cfg.restRadius) return A.out < 0.4 ? 'ruka u těla nebo obličeje' : 'ruka mimo klidovou polohu';
  return 'klidová poloha';
}

export function createClassifier(config = {}) {
  const base = { ...DEFAULT_CONFIG, ...config };
  const cfg = { ...base };
  let userScale = 1;
  let rest = null;
  let phase = 'calibrating';
  let hist = [];           // [{t, f}] posledních windowMs (+ rezerva)
  let onsetT = null;
  let calib = [];
  let calibMs = null;      // kalibrace podle času (lekce) místo počtu snímků (ladění)
  let calibT0 = null;
  let noise = null;
  let restSince = null;
  let onsetCand = null;
  let lastResult = null;
  let upSince = { L: null, R: null };

  function setRest(r) { rest = r; phase = 'rest'; hist = []; }

  function applyNoise(n) {
    noise = n;
    for (const [k, rule] of Object.entries(NOISE_RULES)) {
      cfg[k] = Math.min(rule.cap, Math.max(base[k], rule.k * (n?.[rule.from] ?? 0)));
    }
  }

  function analyze(t) {
    const from = phase === 'active' ? Math.max(onsetT - cfg.preOnsetMs, t - cfg.windowMs) : t - cfg.windowMs;
    const win = hist.filter((x) => x.t >= from);
    if (!win.length) return null;
    const L = windowFeatures(win, 'L', rest, cfg);
    const R = windowFeatures(win, 'R', rest, cfg);
    // Aktivní ruka = ta, která se víc vzdálila z klidu (přes celé okno).
    const [A, O, hand] = L.maxDisp >= R.maxDisp ? [L, R, 'L'] : [R, L, 'R'];
    // Doby trvání: jak dlouho je ruka nahoře / v klidu u boku.
    A.upHeldMs = upSince[hand] != null ? t - upSince[hand] : 0;
    let stillStart = t;
    for (let i = win.length - 1; i >= 0; i--) {
      const h = win[i].f[hand];
      if (h.out > cfg.sideOut) stillStart = win[i].t; else break;
    }
    A.stillMs = t - stillStart;
    return { A, O, hand, win };
  }

  /**
   * Zpracuje jeden snímek. f = frameFeatures(...) nebo null (postava nenalezena).
   * Vrací { phase, event, onsetT, result, analysis, desc }.
   * event: null | 'calibrated' | 'onset' | 'result' | 'unknown' | 'rest'
   */
  function update(t, f) {
    let event = null;
    if (!f) return { phase, event, onsetT, result: lastResult, analysis: null, desc: 'nevidím postavu' };

    if (phase === 'calibrating') {
      calib.push(f);
      calibT0 ??= t;
      const enough = calibMs ? t - calibT0 >= calibMs && calib.length >= cfg.calibFrames : calib.length >= cfg.calibFrames;
      if (enough) {
        const r = restFromFrames(calib);
        if (calibMs) applyNoise(restNoise(calib, r, base));
        setRest(r);
        calib = [];
        calibT0 = null;
        event = 'calibrated';
      }
      return { phase, event, onsetT, result: null, analysis: null, desc: 'kalibrace', noise };
    }

    hist.push({ t, f });
    while (hist.length && hist[0].t < t - cfg.windowMs - cfg.preOnsetMs - 200) hist.shift();
    for (const s of ['L', 'R']) {
      if (f[s].up > cfg.stopUp) upSince[s] ??= t; else upSince[s] = null;
    }

    const dL = Math.hypot(f.L.out - rest.L.out, f.L.up - rest.L.up);
    const dR = Math.hypot(f.R.out - rest.R.out, f.R.up - rest.R.up);
    const disp = Math.max(dL, dR);
    const elDisp = Math.max(Math.abs(f.L.elOut - rest.L.elOut), Math.abs(f.R.elOut - rest.R.elOut));
    const bounce = Math.abs(f.shY - rest.shY);
    const atRest = disp < cfg.restRadius && elDisp < cfg.elbowRestRadius && bounce < cfg.bounceThr;

    if (phase === 'rest') {
      if (!atRest) {
        // Začátek gesta = první snímek mimo klidovou zónu, potvrzený onsetFrames snímky za sebou.
        onsetCand ??= { t, n: 0 };
        onsetCand.n++;
        if (onsetCand.n >= cfg.onsetFrames) {
          phase = 'active';
          onsetT = onsetCand.t;
          onsetCand = null;
          lastResult = null;
          event = 'onset';
        }
      } else {
        onsetCand = null;
        // Pomalé dolaďování klidové polohy, když uživatel sedí v klidu.
        const a = cfg.restAdapt;
        for (const s of ['L', 'R']) {
          rest[s].out += a * (f[s].out - rest[s].out);
          rest[s].up += a * (f[s].up - rest[s].up);
          rest[s].elOut += a * (f[s].elOut - rest[s].elOut);
        }
        rest.shY += a * (f.shY - rest.shY);
      }
    }

    const an = analyze(t);
    const desc = an ? describe(an.A, an.O, cfg) : '';

    if (phase === 'active' && an) {
      const elapsed = t - onsetT;
      if (elapsed >= cfg.minDecisionMs) {
        const cands = evaluateRules(an.A, an.O, cfg);
        if (cands.length) {
          const best = cands[0];
          const second = cands[1]?.conf ?? 0;
          const conf = clamp01(best.conf - 0.5 * second * (best.conf > 0 ? second / best.conf : 0));
          lastResult = { gesture: best.gesture, confidence: Math.round(conf * 100) / 100, hand: an.hand, onsetT, t, desc, candidates: cands };
          phase = 'recognized';
          event = 'result';
        } else if (elapsed > cfg.decideMs) {
          lastResult = { gesture: null, confidence: 0, hand: an.hand, onsetT, t, desc, candidates: [] };
          phase = 'unknown';
          event = 'unknown';
        }
      }
    } else if (phase === 'recognized' || phase === 'unknown') {
      if (atRest) {
        restSince ??= t;
        if (t - restSince >= cfg.returnMs) { phase = 'rest'; restSince = null; onsetT = null; event = 'rest'; }
      } else restSince = null;
    }

    return { phase, event, onsetT, result: lastResult, analysis: an, desc, disp, elDisp, bounce };
  }

  return {
    update,
    /**
     * Spustí kalibraci klidové polohy. Bez parametru sbírá calibFrames snímků (ladění).
     * S { ms } sbírá snímky po danou dobu a změří i chvění v klidu (šlapání), podle kterého
     * zvětší prahy klidové zóny (viz NOISE_RULES).
     */
    calibrate({ ms = null } = {}) { phase = 'calibrating'; calib = []; calibT0 = null; calibMs = ms; rest = null; hist = []; },
    /** Změřené chvění + aktuální prahy, které z něj vyšly. */
    get noise() { return noise && { ...noise, thresholds: Object.fromEntries(Object.keys(NOISE_RULES).map((k) => [k, cfg[k]])), capped: Object.entries(NOISE_RULES).some(([, r]) => r.k * (noise[r.from] ?? 0) > r.cap) }; },
    setRest,
    get rest() { return rest; },
    get phase() { return phase; },
    get config() { return cfg; },
    /**
     * Přizpůsobí délkové prahy délce paží uživatele (z kalibrace rozsahu pohybu).
     * s = rozsah uživatele / rozsah v nahrávkách. Pomáhá, když člověk sedí blíž
     * kameře nebo je předkloněný na trenažéru a paže v obraze vypadají kratší.
     */
    setScale(s) {
      userScale = Math.min(1.15, Math.max(0.7, s || 1));
      for (const k of ['stopUp', 'stopHighUp', 'sideOut', 'sideMaxUp', 'stopPathOut']) cfg[k] = base[k] * userScale;
      return userScale;
    },
    get scale() { return userScale; },
    reset() { phase = rest ? 'rest' : 'calibrating'; hist = []; onsetT = null; restSince = null; onsetCand = null; lastResult = null; },
  };
}
