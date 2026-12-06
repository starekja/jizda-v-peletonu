// Prahy klasifikátoru gest. Ladit můžeš ručně, nebo je přepočítat z nahrávek:
//   node tools/analyze.mjs --write
// Délky jsou v šířkách ramen (sw = 1 vzdálenost mezi rameny), časy v ms.
// up  = výška zápěstí nad rameny (kladné = nad rameny)
// out = vodorovná vzdálenost zápěstí od vlastního ramene směrem od těla
// back = zápěstí za ramenem v hloubce (world z / šířka ramen)

// Pevné parametry (časování, ne odvozené z dat).
export const TIMING = {
  calibFrames: 15,     // snímků na kalibraci klidové polohy
  windowMs: 1200,      // okno pro kmitání
  preOnsetMs: 150,     // kolik ms před začátkem gesta brát do okna
  onsetFrames: 2,      // kolik snímků za sebou mimo klid = začátek gesta
  minDecisionMs: 250,  // nejdřív po kolika ms od začátku rozhodovat
  decideMs: 1500,      // do kdy musí být gesto rozpoznáno
  stillMs: 350,        // díra: jak dlouho musí ruka stát u boku
  stopHoldMs: 150,     // zastavení: jak dlouho musí být ruka nahoře
  returnMs: 300,       // jak dlouho v klidu, než se čeká na další gesto
  minRev: 2,           // kmitání: min. počet obratů
  oscHyst: 0.15,       // kmitání: min. pohyb, který se počítá jako obrat [sw]
  elbowHyst: 0.08,     // kmitání loktů: min. pohyb, který se počítá jako obrat [sw]
  standRev: 2,         // ze sedla: min. počet obratů KAŽDÉHO lokte
  axisRatio: 1.2,      // kmitání: o kolik musí převažovat jedna osa
  bounceThr: 0.25,     // poskok ramen [sw], který také spustí začátek gesta
  restAdapt: 0.02,     // jak rychle se klidová poloha doladí během klidu
  stopMinOut: -0.3,    // zastavení: zápěstí nesmí být víc u středu těla než tohle [sw]
  stopHighUp: 1.2,     // zastavení: takhle vysoko se uzná i bez pohybu bokem [sw]
};

// Prahy odvozené z nahrávek (recordings.json, 64 nahrávek, 2026-12-06).
// Každý práh leží v mezeře mezi nejbližšími hodnotami dvou skupin (viz výpis analyze.mjs).
// stopPathOut = zastavení musí jít nahoru bokem (ruka u obličeje zůstává u středu těla).
export const THRESHOLDS = {
  restRadius: 0.29,
  sideOut: 0.628,
  elbowRestRadius: 0.229,
  standSwing: 0.134,
  standElDisp: 0.252,
  stopUp: 0.592,
  sideMaxUp: 0.592,
  backThr: 0.092,
  visThr: 0.669,
  holeSpread: 0.023,
  railsSwing: 0.271,
  slowSwing: 0.222,
  stopPathOut: 0.545,
};

export const DEFAULT_CONFIG = { ...TIMING, ...THRESHOLDS };
