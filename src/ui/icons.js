// Jednoduché čárové ikony situací (viewBox 0 0 100 100, barva = currentColor).
const W = (inner) => `<svg viewBox="0 0 100 100" class="icon" aria-hidden="true">${inner}</svg>`;
// Vlastní silnice v ikoně (class road): v jízdě se skrývá, protože ikona jede po skutečné silnici.
const ROAD = '<g class="road"><path d="M14 98 L40 4 M86 98 L60 4"/><path class="dash" d="M50 96 L50 4"/></g>';

export const ICONS = {
  light: W(`<rect x="34" y="6" width="32" height="70" rx="9"/><circle class="fill-err" cx="50" cy="22" r="8"/><circle cx="50" cy="41" r="8"/><circle cx="50" cy="60" r="8"/><path d="M50 76 V96 M38 96 H62"/>`),
  carBrake: W(`<path d="M22 50 L30 28 H70 L78 50"/><rect x="14" y="50" width="72" height="26" rx="6"/><rect class="fill-err" x="20" y="56" width="14" height="7"/><rect class="fill-err" x="66" y="56" width="14" height="7"/><path d="M22 76 V88 M78 76 V88"/><path d="M40 64 H60"/>`),
  narrow: W(`<path d="M10 98 L40 52 L40 4 M90 98 L60 52 L60 4"/><path class="dash" d="M50 96 L50 4"/><path class="accent" d="M24 70 L36 58 M76 70 L64 58"/>`),
  roundabout: W(`<circle cx="50" cy="50" r="34"/><circle cx="50" cy="50" r="12"/><path d="M50 16 l-7 -6 M50 16 l-7 6 M79 67 l9 2 M79 67 l-1 9 M21 67 l-1 -9 M21 67 l9 -1"/>`),
  potholeR: W(`${ROAD}<ellipse class="fill-dark" cx="64" cy="66" rx="13" ry="6"/>`),
  potholeL: W(`${ROAD}<ellipse class="fill-dark" cx="36" cy="66" rx="13" ry="6"/>`),
  railCross: W(`<path class="thick" d="M18 18 L82 82 M82 18 L18 82"/><path d="M50 82 V98"/>`),
  tram: W(`<path d="M30 98 L44 4 M46 98 L52 4 M54 98 L56 4 M70 98 L62 4"/><path d="M24 80 H76 M30 56 H70 M36 32 H64"/>`),
  climb: W(`<path d="M6 90 H94 V22 Z"/><path class="accent" d="M44 70 L64 50 M64 50 h-12 M64 50 v12"/>`),
  parked: W(`${ROAD}<rect class="fill-dark" x="68" y="44" width="18" height="34" rx="4"/><path d="M68 52 H86 M68 70 H86"/>`),
  barrier: W(`${ROAD}<rect x="56" y="52" width="30" height="12"/><path class="fill-err-stroke" d="M62 52 L56 60 M70 52 L62 64 M78 52 L70 64 M86 54 L78 64"/><path d="M60 64 V78 M82 64 V78"/>`),
  stopSign: W(`<path class="fill-err-stroke" d="M36 8 H64 L92 36 V64 L64 92 H36 L8 64 V36 Z"/><text x="50" y="59" text-anchor="middle" class="icon-text">STOP</text>`),
  waitGroup: W(`<circle cx="50" cy="40" r="26"/><path class="accent" d="M50 24 V40 L61 47"/><circle cx="22" cy="80" r="5"/><circle cx="40" cy="84" r="5"/><circle cx="60" cy="84" r="5"/><circle cx="78" cy="80" r="5"/><path class="dash" d="M8 96 H92"/>`),
  groupSlow: W(`${ROAD}<circle cx="44" cy="30" r="5"/><circle cx="56" cy="30" r="5"/><circle cx="50" cy="44" r="5"/><path class="accent" d="M36 60 L50 72 L64 60 M36 74 L50 86 L64 74"/>`),
  drain: W(`${ROAD}<rect class="fill-dark" x="52" y="58" width="22" height="18" rx="2"/><path d="M58 58 V76 M64 58 V76 M70 58 V76"/>`),
  bump: W(`${ROAD}<path class="accent" d="M54 72 Q66 54 80 72"/>`),
  broken: W(`${ROAD}<path class="accent" d="M56 52 L64 58 L58 64 L68 70 L62 78 M70 60 L76 66 L72 74"/>`),
  groove: W(`${ROAD}<path class="accent thick" d="M60 96 L56 6"/>`),
  standUp: W(`<path d="M6 92 H94 V30 Z" class="dash"/><circle cx="46" cy="18" r="7"/><path d="M46 26 V52 M46 52 L36 70 M46 52 L56 70 M46 34 L60 40 M46 34 L32 40"/><path class="accent" d="M70 40 V16 M70 16 l-8 8 M70 16 l8 8"/>`),
  pedestrian: W(`${ROAD}<circle cx="80" cy="34" r="6"/><path d="M80 41 V62 M80 62 L72 80 M80 62 L88 80 M80 48 L70 56 M80 48 L90 56"/>`),
  branches: W(`${ROAD}<path class="accent" d="M98 30 L66 48 M84 38 L78 26 M76 43 L68 34 M98 54 L70 62 M84 58 L80 48"/>`),
};
