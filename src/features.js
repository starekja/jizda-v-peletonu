// Příznaky z landmarků MediaPipe. Sdílí ho prohlížeč (debug, lekce) i Node (tools/analyze.mjs).
//
// Souřadnice se převádějí na pixely (kvůli poměru stran) a normalizují ŠÍŘKOU RAMEN (sw),
// takže nezáleží na vzdálenosti od kamery. Jednotka „1 sw“ = vzdálenost mezi rameny.
// Strany jsou z pohledu člověka (L = jeho levá ruka). „out“ je vždy kladné směrem od těla.

const IDX = {
  L: { sh: 11, el: 13, wr: 15, hip: 23, idx: 19 },
  R: { sh: 12, el: 14, wr: 16, hip: 24, idx: 20 },
};

// lm / wlm: pole 33 bodů ve tvaru {x,y,z,visibility} nebo [x,y,z,v].
const P = (p) => (Array.isArray(p) ? { x: p[0], y: p[1], z: p[2], v: p[3] } : { x: p.x, y: p.y, z: p.z, v: p.visibility ?? 0 });

function angle3(a, b, c) {
  const u = [a.x - b.x, a.y - b.y, a.z - b.z];
  const w = [c.x - b.x, c.y - b.y, c.z - b.z];
  const d = u[0] * w[0] + u[1] * w[1] + u[2] * w[2];
  const n = Math.hypot(...u) * Math.hypot(...w) || 1;
  return (Math.acos(Math.max(-1, Math.min(1, d / n))) * 180) / Math.PI;
}

/**
 * Příznaky jednoho snímku.
 * @returns {null | {sw, shY, torso, L:{out,up,vis,back,elbow,hipUp,elOut,elUp,elW}, R:{...}, ok}}
 */
export function frameFeatures(lmRaw, wlmRaw, W = 1280, H = 720) {
  if (!lmRaw) return null;
  const lm = (i) => P(lmRaw[i]);
  const wl = wlmRaw ? (i) => P(wlmRaw[i]) : null;
  const shL = lm(11), shR = lm(12), hipL = lm(23), hipR = lm(24);
  const sw = Math.hypot((shL.x - shR.x) * W, (shL.y - shR.y) * H);
  if (sw < 10) return null;
  const shMidY = ((shL.y + shR.y) / 2) * H;
  const hipMidY = ((hipL.y + hipR.y) / 2) * H;
  const wsw = wl ? Math.hypot(wl(11).x - wl(12).x, wl(11).y - wl(12).y, wl(11).z - wl(12).z) || 0.35 : 0.35;

  const side = (s) => {
    const k = IDX[s];
    const sh = lm(k.sh), wr = lm(k.wr), hip = lm(k.hip), el = lm(k.el);
    const sign = s === 'L' ? 1 : -1; // levá ruka člověka je v nezrcadleném obraze vpravo (větší x)
    let out = (sign * (wr.x - sh.x) * W) / sw;
    let up = ((sh.y - wr.y) * H) / sw;
    const hipUp = ((hip.y - wr.y) * H) / sw;
    // Loket: vodorovně od ramene (do strany = kladné) a výška pod ramenem.
    const elOut = (sign * (el.x - sh.x) * W) / sw;
    const elUp = ((sh.y - el.y) * H) / sw;
    let back = 0, elbow = 180, elW = elOut;
    if (wl) {
      // z ve world souřadnicích: kladné = dál od kamery (za tělem).
      back = (wl(k.wr).z - wl(k.sh).z) / wsw;
      elbow = angle3(wl(k.sh), wl(k.el), wl(k.wr));
      elW = (sign * (wl(k.el).x - wl(k.sh).x)) / wsw; // loket do strany ve 3D (méně závislé na natočení)
    }
    // Zápěstí mimo záběr nahoře (notebook blízko, ruka zdvižená u zastavení): odhad z lokte.
    // Natažená paže má zápěstí zhruba 2,5× výš nad ramenem než loket. Ruka, která odešla z obrazu
    // nahoru, se pak nepočítá jako „zmizela“ (to je znak překážky, kdy ruka jde za tělo dolů).
    let vis = wr.v;
    const wristLost = wr.v < 0.5 || wr.y < 0;
    if (wristLost && (up > 0.2 || elUp > 0.15)) {
      if (elUp > 0.15 && el.v >= 0.5) { up = Math.max(up, elUp * 2.5); out = Math.max(out, elOut); }
      vis = 1;
    }
    return { out, up, hipUp, vis, back, elbow, elOut, elUp, elW, elVis: el.v, x: (wr.x * W) / sw, y: (wr.y * H) / sw };
  };

  const minVis = Math.min(shL.v, shR.v);
  return {
    sw,
    shY: shMidY / sw,
    torso: (hipMidY - shMidY) / sw,
    L: side('L'),
    R: side('R'),
    ok: minVis > 0.5,
  };
}

/**
 * Kmitání s hysterezí.
 * reversals = počet obratů směru (pohyb větší než hyst),
 * swing = průměrná délka úseků PO prvním obratu (příchod z klidu se nepočítá),
 * range = celkový rozsah.
 */
export function oscillation(values, hyst) {
  if (values.length < 2) return { reversals: 0, swing: 0, range: 0 };
  let min = Infinity, max = -Infinity;
  for (const v of values) { if (v < min) min = v; if (v > max) max = v; }
  let dir = 0, hi = values[0], lo = values[0], ext = values[0], start = values[0];
  let reversals = 0;
  const legs = [];
  for (const v of values) {
    if (dir === 0) {
      hi = Math.max(hi, v); lo = Math.min(lo, v);
      if (v - lo > hyst) { dir = 1; ext = v; start = lo; }
      else if (hi - v > hyst) { dir = -1; ext = v; start = hi; }
    } else if (dir === 1) {
      if (v > ext) ext = v;
      else if (ext - v > hyst) { reversals++; legs.push(ext - start); start = ext; dir = -1; ext = v; }
    } else {
      if (v < ext) ext = v;
      else if (v - ext > hyst) { reversals++; legs.push(start - ext); start = ext; dir = 1; ext = v; }
    }
  }
  if (dir !== 0) legs.push(Math.abs(ext - start));
  const after = legs.slice(1);
  const swing = after.length ? after.reduce((a, b) => a + b, 0) / after.length : 0;
  return { reversals, swing, range: max - min };
}

/**
 * Příznaky okna (posledních windowMs) pro jednu ruku.
 * hist: [{t, f}] kde f = frameFeatures; s = 'L' | 'R'; rest = {L:{out,up}, R:{out,up}}
 */
export function windowFeatures(hist, s, rest, cfg) {
  const ups = [], outs = [], backs = [], vis = [], disp = [], els = [], elDisp = [];
  for (const { f } of hist) {
    const h = f[s];
    ups.push(h.up); outs.push(h.out); backs.push(h.back); vis.push(h.vis);
    disp.push(Math.hypot(h.out - rest[s].out, h.up - rest[s].up));
    els.push(h.elOut);
    elDisp.push(Math.abs(h.elOut - (rest[s].elOut ?? h.elOut)));
  }
  const n = hist.length;
  const last = hist[n - 1].f[s];
  const vOsc = oscillation(ups, cfg.oscHyst);
  const hOsc = oscillation(outs, cfg.oscHyst);
  const eOsc = oscillation(els, cfg.elbowHyst ?? 0.1);
  // Klid ruky: rozptyl polohy v posledních stillMs.
  const tEnd = hist[n - 1].t;
  let sx = 0, sy = 0, sxx = 0, syy = 0, m = 0;
  for (let i = n - 1; i >= 0 && tEnd - hist[i].t <= cfg.stillMs; i--) {
    const h = hist[i].f[s];
    sx += h.out; sy += h.up; sxx += h.out * h.out; syy += h.up * h.up; m++;
  }
  const spread = m > 1 ? Math.sqrt(Math.max(0, sxx / m - (sx / m) ** 2) + Math.max(0, syy / m - (sy / m) ** 2)) : 0;
  return {
    out: last.out,
    up: last.up,
    back: last.back,
    vis: last.vis,
    elbow: last.elbow,
    disp: disp[n - 1],
    maxDisp: Math.max(...disp),
    maxUp: Math.max(...ups),
    maxOut: Math.max(...outs),
    maxBack: Math.max(...backs),
    minVis: Math.min(...vis),
    vRange: vOsc.range,
    vRev: vOsc.reversals,
    vSwing: vOsc.swing,
    hRange: hOsc.range,
    hRev: hOsc.reversals,
    hSwing: hOsc.swing,
    elOut: last.elOut,
    elDisp: elDisp[n - 1],
    maxElDisp: Math.max(...elDisp),
    eRev: eOsc.reversals,
    eSwing: eOsc.swing,
    spread,
  };
}

/** Klidová poloha z několika snímků (medián). */
export function restFromFrames(feats) {
  const med = (a) => { const b = [...a].sort((x, y) => x - y); return b[Math.floor(b.length / 2)]; };
  const pick = (s, k) => med(feats.map((f) => f[s][k]));
  return {
    L: { out: pick('L', 'out'), up: pick('L', 'up'), elOut: pick('L', 'elOut') },
    R: { out: pick('R', 'out'), up: pick('R', 'up'), elOut: pick('R', 'elOut') },
    shY: med(feats.map((f) => f.shY)),
    sw: med(feats.map((f) => f.sw)),
  };
}
