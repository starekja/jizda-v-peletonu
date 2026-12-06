// Analýza nahrávek a ověření klasifikátoru.
//   node tools/analyze.mjs            výpis rozložení, prahů, leave-one-out a matice záměn
//   node tools/analyze.mjs --write    navíc zapíše prahy (z celých dat) do src/gesture-config.js
//   node tools/analyze.mjs --file jiny.json
//   node tools/analyze.mjs --fps30    simulace kamery s 30 FPS (každý druhý snímek)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const imp = (p) => import(pathToFileURL(path.join(root, p)).href);
const { frameFeatures, windowFeatures, restFromFrames } = await imp('src/features.js');
const { TIMING, THRESHOLDS } = await imp('src/gesture-config.js');
const { createClassifier } = await imp('src/classifier.js');

const args = process.argv.slice(2);
const file = args.includes('--file') ? args[args.indexOf('--file') + 1] : path.join(root, 'data/recordings.json');
const WRITE = args.includes('--write');
const FPS30 = args.includes('--fps30'); // simulace pomalejší kamery: každý druhý snímek

const data = JSON.parse(fs.readFileSync(file, 'utf8'));
const LABELS = ['stop', 'slow', 'hole', 'rails', 'standing', 'obstacle', 'rest', 'distractor'];
const NAMES = { stop: 'zastavení', slow: 'zpomalení', hole: 'díra', rails: 'koleje', standing: 'ze sedla', obstacle: 'překážka', rest: 'klid', distractor: 'rušivý', none: '—' };
const SIGNALS = LABELS.slice(0, 6);
// Gesta s paží do strany (jízda ze sedla je pohyb loktů, zápěstí zůstávají před tělem).
const SIDE = ['slow', 'hole', 'rails', 'obstacle'];
const WRIST = ['stop', ...SIDE]; // gesta, která začínají pohybem zápěstí

const recs = data.recordings.map((r) => ({
  id: r.id, label: r.label, hand: r.hand,
  feats: r.frames.filter((_, i) => !FPS30 || i % 2 === 0).map((f) => ({ t: f.t, f: frameFeatures(f.lm, f.wlm, r.video.width, r.video.height) })).filter((x) => x.f),
}));

// ---------- Souhrnné příznaky jedné nahrávky (maxima přes okna) ----------
function summarize(r) {
  const cfg = { ...TIMING, ...THRESHOLDS };
  const rest = restFromFrames(r.feats.slice(0, cfg.calibFrames).map((x) => x.f));
  const s = { L: {}, R: {} };
  const mx = (a, k, v) => { a[k] = Math.max(a[k] ?? -Infinity, v); };
  const mn = (a, k, v) => { a[k] = Math.min(a[k] ?? Infinity, v); };
  for (let i = 0; i < r.feats.length; i++) {
    const t = r.feats[i].t;
    let j = i; while (j > 0 && t - r.feats[j - 1].t <= cfg.windowMs) j--;
    const win = r.feats.slice(j, i + 1);
    for (const h of ['L', 'R']) {
      const w = windowFeatures(win, h, rest, cfg);
      const a = s[h];
      for (const k of ['maxDisp', 'maxUp', 'maxOut', 'vSwing', 'hSwing', 'maxBack', 'eSwing', 'maxElDisp']) mx(a, k, w[k]);
      mx(a, 'eRev', w.eRev);
      // Obě lokty kmitají současně: menší z obou rozkmitů v témže okně.
      if (h === 'L') { const wr = windowFeatures(win, 'R', rest, cfg); mx(s, 'bothESwing', Math.min(w.eSwing, wr.eSwing)); mx(s, 'bothERev', Math.min(w.eRev, wr.eRev)); mx(s, 'bothElDisp', Math.min(w.maxElDisp, wr.maxElDisp)); }
      mx(a, 'vRev', w.vRev); mx(a, 'hRev', w.hRev);
      mn(a, 'minVis', w.minVis);
      if (w.out > cfg.sideOut) mn(a, 'stillSpread', w.spread);
      if (w.up > cfg.stopUp) { mn(a, 'outWhenUpMin', w.out); mx(a, 'outWhenUpMax', w.out); }
    }
  }
  const act = s.L.maxDisp >= s.R.maxDisp ? 'L' : 'R';
  const o = s[act === 'L' ? 'R' : 'L'];
  return { ...s[act], otherOut: o.maxOut, otherDisp: o.maxDisp, bothESwing: s.bothESwing, bothERev: s.bothERev, bothElDisp: s.bothElDisp, act };
}

const sums = recs.map((r) => ({ label: r.label, ...summarize(r) }));

function printDistributions() {
  const keys = ['maxDisp', 'maxUp', 'maxOut', 'otherDisp', 'otherOut', 'eSwing', 'bothESwing', 'bothERev', 'bothElDisp', 'outWhenUpMin', 'vRev', 'vSwing', 'hRev', 'hSwing', 'maxBack', 'minVis', 'stillSpread'];
  console.log('\n== 1) Rozložení příznaků po gestech (min..max přes nahrávky; aktivní ruka) ==');
  console.log('   maxDisp = vzdálenost z klidu, up = nad rameny, out = do strany od ramene, otherOut = druhá ruka do strany,');
  console.log('   v/hSwing = rozkmit svisle/vodorovně po 1. obratu, back = za tělem, minVis = viditelnost zápěstí, stillSpread = neklid ruky u boku');
  console.log('gesto'.padEnd(11) + keys.map((k) => k.padStart(13)).join(''));
  for (const lab of LABELS) {
    const rs = sums.filter((r) => r.label === lab);
    const cells = keys.map((k) => {
      const v = rs.map((r) => r[k]).filter((x) => x != null && Number.isFinite(x));
      if (!v.length) return '-'.padStart(13);
      return `${Math.min(...v).toFixed(2)}..${Math.max(...v).toFixed(2)}`.padStart(13);
    });
    console.log(lab.padEnd(11) + cells.join(''));
  }
}

// ---------- 2) Odvození prahů ----------
// Práh = střed mezi nejvyšší hodnotou „negativní“ skupiny a nejnižší hodnotou „pozitivní“ skupiny.
function fit(sumList, log = false) {
  const vals = (labels, k) => sumList.filter((s) => labels.includes(s.label)).map((s) => s[k]).filter((x) => x != null && Number.isFinite(x));
  const notes = [];
  const split = (name, negLabels, posLabels, k, { invert = false, frac = 0.5 } = {}) => {
    const neg = vals(negLabels, k), pos = vals(posLabels, k);
    // invert: pozitivní skupina má NIŽŠÍ hodnoty (např. viditelnost, neklid).
    const hiNeg = invert ? Math.min(...neg) : Math.max(...neg);
    const loPos = invert ? Math.max(...pos) : Math.min(...pos);
    const thr = hiNeg + frac * (loPos - hiNeg);
    const gap = invert ? hiNeg - loPos : loPos - hiNeg;
    notes.push(`${name.padEnd(11)} ${k.padEnd(12)} neg ${hiNeg.toFixed(3).padStart(7)}  poz ${loPos.toFixed(3).padStart(7)}  → ${thr.toFixed(3).padStart(7)}${frac !== 0.5 ? ` (${Math.round(frac * 100)} % mezery)` : ''}  ${gap > 0 ? `mezera ${gap.toFixed(2)}` : `PŘEKRYV ${gap.toFixed(2)}`}`);
    return thr;
  };
  const restMax = Math.max(...vals(['rest'], 'maxDisp'));
  const gestMin = Math.min(...vals(WRIST, 'maxDisp'));
  const t = {};
  t.restRadius = Math.min(Math.max(restMax * 4, 0.2), gestMin / 2);
  notes.push(`${'restRadius'.padEnd(11)} ${'maxDisp'.padEnd(12)} klid max ${restMax.toFixed(3)}, gesta min ${gestMin.toFixed(3)} → ${t.restRadius.toFixed(3)} (4× klid, max. polovina gest)`);
  t.sideOut = split('sideOut', ['rest', 'distractor'], SIDE, 'maxOut');
  // Lokty: klidová zóna z klidu, ze sedla = oba lokty kmitají současně.
  const elRestMax = Math.max(...vals(['rest'], 'maxElDisp'));
  t.elbowRestRadius = Math.max(elRestMax * 4, 0.12);
  notes.push(`${'elbowRest'.padEnd(11)} ${'maxElDisp'.padEnd(12)} klid max ${elRestMax.toFixed(3)} → ${t.elbowRestRadius.toFixed(3)} (4× klid, min. 0,12)`);
  const notStanding = LABELS.filter((l) => l !== 'standing');
  t.standSwing = Math.max(split('standSwing', notStanding, ['standing'], 'bothESwing', { frac: 0.4 }), 0.1); // min. 0,1 sw
  t.standElDisp = split('standElDisp', notStanding, ['standing'], 'bothElDisp');
  t.stopUp = split('stopUp', SIDE, ['stop'], 'maxUp');
  t.sideMaxUp = t.stopUp;
  t.backThr = split('backThr', ['stop', 'slow', 'hole', 'rails', 'standing'], ['obstacle'], 'maxBack');
  t.visThr = split('visThr', ['stop', 'slow', 'hole', 'rails', 'standing'], ['obstacle'], 'minVis', { invert: true });
  t.holeSpread = split('holeSpread', ['slow', 'rails'], ['hole'], 'stillSpread', { invert: true });
  // Kmitání stačí odlišit od díry (ta se pozná podle klidu); zpomalení × koleje rozhoduje převažující osa.
  // Práh je blíž díře (40 % mezery), aby prošla i slabší provedení.
  t.railsSwing = split('railsSwing', ['hole'], ['rails'], 'hSwing', { frac: 0.4 });
  t.slowSwing = split('slowSwing', ['hole'], ['slow'], 'vSwing', { frac: 0.4 });
  t.stopPathOut = split('stopPath', ['distractor'], ['stop'], 'maxOut');
  if (log) {
    console.log('\n== 2) Prahy odvozené z dat (neg = nejbližší hodnota skupiny, která NEMÁ projít; poz = která má) ==');
    notes.forEach((n) => console.log('   ' + n));
  }
  const r = (x) => Math.round(x * 1000) / 1000;
  return Object.fromEntries(Object.entries(t).map(([k, v]) => [k, r(v)]));
}

// ---------- 3) Proudové vyhodnocení jedné nahrávky ----------
function runStream(r, cfg) {
  const clf = createClassifier(cfg);
  let onset = null, result = null, unknown = null;
  for (const { t, f } of r.feats) {
    const out = clf.update(t, f);
    if (out.event === 'onset' && onset == null) onset = out.onsetT;
    if (out.event === 'result' && !result) result = out.result;
    if (out.event === 'unknown' && !unknown && !result) unknown = out.result;
  }
  return {
    pred: result ? result.gesture : 'none',
    conf: result?.confidence ?? 0,
    onset,
    latency: result ? result.t - result.onsetT : null,
    desc: (result || unknown)?.desc ?? '',
  };
}

function evaluate(useLoo) {
  const preds = [];
  for (let i = 0; i < recs.length; i++) {
    const train = sums.filter((_, j) => j !== i);
    const cfg = { ...TIMING, ...(useLoo ? fit(train) : THRESHOLDS) };
    preds.push({ r: recs[i], ...runStream(recs[i], cfg) });
  }
  return preds;
}

function report(preds, title) {
  const cols = [...SIGNALS, 'none'];
  console.log(`\n== ${title} ==`);
  console.log('   řádky = co jsem předváděl, sloupce = co klasifikátor rozpoznal (první výsledek v nahrávce; — = nic)');
  console.log(''.padEnd(11) + cols.map((c) => NAMES[c].padStart(10)).join('') + '   správně');
  let correctSig = 0, totalSig = 0;
  for (const lab of LABELS) {
    const ps = preds.filter((p) => p.r.label === lab);
    const row = cols.map((c) => ps.filter((p) => p.pred === c).length);
    const expected = SIGNALS.includes(lab) ? lab : 'none';
    const ok = ps.filter((p) => p.pred === expected).length;
    if (SIGNALS.includes(lab)) { correctSig += ok; totalSig += ps.length; }
    console.log(NAMES[lab].padEnd(11) + row.map((n, k) => (n ? String(n) : '.').padStart(10) + (cols[k] === expected && n ? '' : '')).join('') + `   ${ok}/${ps.length}`);
  }
  console.log(`\n   Signály: ${correctSig}/${totalSig} správně (${Math.round((100 * correctSig) / totalSig)} %).`);
  const hr = preds.filter((p) => p.r.label === 'hole'), rr = preds.filter((p) => p.r.label === 'rails');
  console.log(`   Díra × koleje: díra→koleje ${hr.filter((p) => p.pred === 'rails').length}/${hr.length}, koleje→díra ${rr.filter((p) => p.pred === 'hole').length}/${rr.length}.`);
  for (const lab of ['rest', 'distractor']) {
    const ps = preds.filter((p) => p.r.label === lab);
    const fa = ps.filter((p) => p.pred !== 'none');
    console.log(`   Falešné poplachy „${NAMES[lab]}“: ${fa.length}/${ps.length}` + (fa.length ? ` (${fa.map((p) => NAMES[p.pred]).join(', ')})` : ''));
  }
  const lat = preds.filter((p) => p.latency != null && SIGNALS.includes(p.r.label) && p.pred === p.r.label);
  for (const lab of SIGNALS) {
    const l = lat.filter((p) => p.r.label === lab).map((p) => p.latency);
    if (l.length) console.log(`   Doba od začátku gesta do rozpoznání – ${NAMES[lab].padEnd(10)} ${Math.round(Math.min(...l))}–${Math.round(Math.max(...l))} ms`);
  }
  const wrong = preds.filter((p) => p.pred !== (SIGNALS.includes(p.r.label) ? p.r.label : 'none'));
  if (wrong.length) {
    console.log('   Chyby:');
    for (const p of wrong) console.log(`     ${p.r.id.padEnd(26)} ${p.r.hand.padEnd(6)} → ${NAMES[p.pred].padEnd(10)} (viděl: ${p.desc || '–'})`);
  }
}

// ---------- Běh ----------
printDistributions();
const fitted = fit(sums, true);
console.log('\n   Prahy z celých dat:', JSON.stringify(fitted));
const changed = Object.keys(fitted).filter((k) => Math.abs(fitted[k] - THRESHOLDS[k]) > 1e-3);
if (changed.length && !WRITE) console.log(`   (src/gesture-config.js má jiné hodnoty u: ${changed.join(', ')}; přepiš je přes --write)`);

report(evaluate(true), '3) Leave-one-out: prahy se pokaždé odvodí z ostatních 63 nahrávek, testuje se ta vynechaná');
report(evaluate(false), '4) Prahy ze src/gesture-config.js na všech nahrávkách (kontrola konfigurace)');

if (WRITE) {
  const p = path.join(root, 'src/gesture-config.js');
  let src = fs.readFileSync(p, 'utf8');
  const body = Object.entries(fitted).map(([k, v]) => `  ${k}: ${v},`).join('\n');
  src = src.replace(/export const THRESHOLDS = \{[\s\S]*?\n\};/, `export const THRESHOLDS = {\n${body}\n};`);
  src = src.replace(/\/\/ Prahy odvozené z nahrávek \(.*\)\./, `// Prahy odvozené z nahrávek (${path.basename(file)}, ${recs.length} nahrávek, ${new Date().toISOString().slice(0, 10)}).`);
  fs.writeFileSync(p, src);
  console.log('\n   Zapsáno do src/gesture-config.js');
}
