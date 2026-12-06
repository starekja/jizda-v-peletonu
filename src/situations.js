// Data signálů, situací a textů lekce. Texty uprav tady, logika je jinde.

// Nastavení lekce.
export const LESSON = {
  maxAttempts: 3,        // pokusů na signál v nácviku
  feedbackMs: 1500,      // jak dlouho svítí zpětná vazba v jízdě
  practiceOkMs: 2200,    // jak dlouho svítí ✓ v nácviku
  practiceBadMs: 3200,   // jak dlouho svítí ✗ v nácviku
  restWaitMs: 2500,      // jak dlouho max. čekat, než se ruce vrátí do klidu
};

// Jízda: běží silnice a situace na tebe najíždějí jedna za druhou, první hned po startu.
// Tempo = jak rychle situace jedou: doba průjezdu od horizontu k tobě (= čas na signál)
// a tím i jak často přijíždějí. Mění se podle úspěšnosti (lze vypnout v nastavení jízdy).
export const RIDE = {
  durations: [3, 5, 10],         // nabídka délky jízdy v minutách
  defaultDuration: 10,           // nejdelší jízda
  nextMs: 400,                   // mezera mezi dvěma situacemi (jedna projede, přijede další)
  upAfter: 3,                    // po kolika správných v řadě přidat
  downAfter: 2,                  // po kolika chybách v řadě ubrat
  startLevels: { slow: 0, medium: 2, fast: 4 },
  // limit = doba průjezdu situace = čas na začátek gesta (ms), road = doba jednoho pruhu silnice (s, menší = rychlejší)
  levels: [
    { limit: 7000, road: 1.5 },
    { limit: 6000, road: 1.25 },
    { limit: 5000, road: 1.05 },
    { limit: 4000, road: 0.9 },
    { limit: 3200, road: 0.75 },
    { limit: 2500, road: 0.62 },
  ],
};

export const GOALS = [
  { id: 'poznat', name: 'Poznat', text: 'Poznáš signál, který patří k dané situaci.' },
  { id: 'vcas', name: 'Zareagovat', text: 'Zareaguješ včas, dokud je situace ještě daleko.' },
  { id: 'provest', name: 'Provést', text: 'Provedeš signál srozumitelně.' },
];

// say    = jak signál vyslovit ve větě „Ukaž …“
// good   = co bylo dobře (✓)
// expect = jak má gesto vypadat (vysvětlení při ✗)
// seen   = jak popsat, když klasifikátor uvidí TENTO signál („Viděl jsem …“)
export const SIGNALS = [
  {
    id: 'stop',
    key: '1',
    name: 'Zastavení',
    say: 'zastavení',
    img: 'assets/signal/Zastaveni.jpeg',
    situation: 'Červená na semaforu, auto před skupinou zastavuje, značka Stůj, čekání na zbytek skupiny.',
    movement: 'Zvedni ruku svisle nahoru nad hlavu a chvíli ji drž.',
    good: 'Ruka šla nad hlavu a vydržela tam.',
    expect: 'U zastavení zvedni ruku nad hlavu a chvíli ji drž.',
    seen: 'ruku nahoře',
  },
  {
    id: 'slow',
    key: '2',
    name: 'Zpomalení',
    say: 'zpomalení',
    img: 'assets/signal/Zpomaleni.jpeg',
    situation: 'Zúžení silnice, kruhový objezd, skupina zpomaluje.',
    movement: 'Natáhni paži dolů u boku, dlaň dolů, a kmitej rukou nahoru a dolů.',
    good: 'Paže u boku kmitala nahoru a dolů.',
    expect: 'U zpomalení natáhni paži u boku a kmitej nahoru a dolů.',
    seen: 'kmitání paže nahoru a dolů',
  },
  {
    id: 'hole',
    key: '3',
    name: 'Díra',
    say: 'díru',
    img: 'assets/signal/Dira.jpeg',
    situation: 'Výmol na silnici, propadlý kanál, hrbol, rozbitý asfalt.',
    movement: 'Natáhni paži šikmo dolů do strany a ukaž přímo na místo. Ruku drž bez kmitání. Ukazuj rukou na té straně, kde díra je.',
    good: 'Paže ukázala do strany a zůstala na místě.',
    expect: 'U díry ukaž paží dolů a do strany a ruku nech na místě.',
    seen: 'paži do strany bez pohybu',
  },
  {
    id: 'rails',
    key: '4',
    name: 'Koleje',
    say: 'koleje',
    img: 'assets/signal/Pozor podelna prekazka (koleje).jpeg',
    situation: 'Železniční přejezd, tramvajové koleje, frézovaná rýha v asfaltu.',
    movement: 'Paži natáhni šikmo dolů do strany jako u díry, ale kmitej do stran: od těla a zpět k tělu.',
    good: 'Paže kmitala do strany, od těla a k tělu.',
    expect: 'U kolejí kmitej paží do strany, od těla a k tělu.',
    seen: 'kmitání paže do strany',
  },
  {
    id: 'standing',
    key: '5',
    name: 'Jízda ze sedla',
    say: 'jízdu ze sedla',
    img: 'assets/signal/Pozor jizda ze sedla_new.jpeg',
    situation: 'Začátek stoupání, jezdec vstává ze sedla.',
    movement: 'Ruce nech před sebou jako na řídítkách a oběma lokty několikrát zamávej do stran a zpět, jako křidélky.',
    good: 'Oba lokty mávaly do stran.',
    expect: 'U jízdy ze sedla mávej oběma lokty do stran, ruce nech před sebou.',
    seen: 'kmitání obou loktů',
  },
  {
    id: 'obstacle',
    key: '6',
    name: 'Překážka',
    say: 'překážku',
    img: 'assets/signal/pozor prekazka na vozovce.jpeg',
    situation: 'Zaparkované auto, zábrana, chodec na krajnici, větve.',
    movement: 'Ruka v úrovni pasu zamáchne podél boku dozadu až za tělo („mávnutí za sedlo“). Použij ruku na straně překážky.',
    good: 'Ruka mávla podél boku až za tělo.',
    expect: 'U překážky mávni rukou v úrovni pasu dozadu, až za tělo.',
    seen: 'mávnutí rukou za tělo',
  },
];

// Situace v jízdě. icon = klíč v src/ui/icons.js
// sided = situace je vlevo nebo vpravo (náhodně); text dostane „vlevo/vpravo“, ikona se zrcadlí
// a gesto se má udělat rukou na té straně (s kamerou se to kontroluje).
export const SITUATIONS = [
  { id: 'red-light', signal: 'stop', text: 'Semafor naskočil na červenou', icon: 'light' },
  { id: 'car-stop', signal: 'stop', text: 'Auto před skupinou zastavuje', icon: 'carBrake' },
  { id: 'stop-sign', signal: 'stop', text: 'Značka Stůj', icon: 'stopSign' },
  { id: 'wait-group', signal: 'stop', text: 'Čekáte na zbytek skupiny', icon: 'waitGroup' },
  { id: 'narrowing', signal: 'slow', text: 'Silnice se zužuje', icon: 'narrow' },
  { id: 'roundabout', signal: 'slow', text: 'Kruhový objezd', icon: 'roundabout' },
  { id: 'group-slow', signal: 'slow', text: 'Skupina zpomaluje', icon: 'groupSlow' },
  { id: 'pothole', signal: 'hole', text: 'Výmol', icon: 'potholeR', sided: true },
  { id: 'drain', signal: 'hole', text: 'Propadlý kanál', icon: 'drain', sided: true },
  { id: 'bump', signal: 'hole', text: 'Hrbol', icon: 'bump', sided: true },
  { id: 'broken', signal: 'hole', text: 'Rozbitý asfalt', icon: 'broken', sided: true },
  { id: 'rail-crossing', signal: 'rails', text: 'Železniční přejezd', icon: 'railCross' },
  { id: 'tram-tracks', signal: 'rails', text: 'Tramvajové koleje', icon: 'tram' },
  { id: 'groove', signal: 'rails', text: 'Frézovaná rýha v asfaltu', icon: 'groove' },
  { id: 'climb', signal: 'standing', text: 'Začíná stoupání', icon: 'climb' },
  { id: 'stand-up', signal: 'standing', text: 'Vstáváš ze sedla', icon: 'standUp' },
  { id: 'parked-car', signal: 'obstacle', text: 'Zaparkované auto', icon: 'parked', sided: true },
  { id: 'barrier', signal: 'obstacle', text: 'Pracovní zábrana', icon: 'barrier', sided: true },
  { id: 'pedestrian', signal: 'obstacle', text: 'Chodec na krajnici', icon: 'pedestrian', sided: true },
  { id: 'branches', signal: 'obstacle', text: 'Větve v silnici', icon: 'branches', sided: true },
];

// Třídy navíc pro nahrávání (negativní příklady).
export const RECORD_EXTRA = [
  {
    id: 'rest',
    key: '7',
    name: 'Klid',
    img: null,
    situation: 'Žádný signál.',
    movement: 'Seď v klidové poloze: ruce před tělem ve výšce hrudníku, jako by držely řídítka.',
  },
  {
    id: 'distractor',
    key: '8',
    name: 'Rušivý pohyb',
    img: null,
    situation: 'Negativní příklad.',
    movement: 'Podrbej se na nose, napij se, uprav si brýle nebo otoč hlavu. Každá nahrávka jiný pohyb.',
  },
];
