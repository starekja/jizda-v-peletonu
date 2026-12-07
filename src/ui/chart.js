// Graf reakčních dob ve shrnutí: body jdou v pořadí jízdy (zleva doprava), výška = reakční doba
// (osa y od 0 nahoru, pomalejší reakce = výš). Situace bez reakce jsou nahoře u stropu.
// Čárkovaná čára = limit (doba průjezdu situace) podle tempa. Stejný motiv jako trasa: neonová křivka a terčíky.
import { catmullRom } from './route.js';

/**
 * @param items [{ label, value: ms|null, limit: ms, state: 'ok'|'bad', aria }]
 */
export function reactionChartSVG(items, { width = 1200, height = 200, title = 'Reakční doby' } = {}) {
  const m = { l: 56, r: 24, t: 18, b: 22 };
  const padX = 28; // body nezačínají přímo na popiscích osy
  const w = width - m.l - m.r, h = height - m.t - m.b;
  const maxMs = Math.max(1000, ...items.map((i) => i.limit || 0), ...items.map((i) => i.value || 0));
  const yMax = Math.ceil(maxMs / 1000);
  const x = (i) => m.l + padX + (items.length === 1 ? (w - padX) / 2 : ((w - padX) * i) / (items.length - 1));
  const y = (ms) => m.t + h - (Math.min(ms, yMax * 1000) / (yMax * 1000)) * h;

  const step = yMax > 8 ? 2 : 1;
  let grid = '';
  for (let s = 0; s <= yMax; s += step) {
    grid += `<line class="grid" x1="${m.l}" x2="${width - m.r}" y1="${y(s * 1000)}" y2="${y(s * 1000)}"/>
      <text class="tick" x="${m.l - 10}" y="${y(s * 1000) + 5}" text-anchor="end">${s} s</text>`;
  }
  const pts = items.map((it, i) => [Math.round(x(i)), Math.round(it.value == null ? y(yMax * 1000) : y(it.value))]);
  const limitPath = items.map((it, i) => `${i ? 'L' : 'M'}${Math.round(x(i))},${Math.round(y(it.limit))}`).join(' ');
  const marks = items.map((it, i) => {
    const [px, py] = pts[i];
    return `<g class="cpt pt pt-${it.state}${it.value == null ? ' none' : ''}" transform="translate(${px} ${py})" tabindex="0" role="link" data-i="${i}" aria-label="${it.aria}">
      <circle class="hit" r="16"/><circle r="9"/><line x1="-14" y1="0" x2="14" y2="0"/><line x1="0" y1="-14" x2="0" y2="14"/>
    </g>`;
  }).join('');
  return `<svg class="rchart" viewBox="0 0 ${width} ${height}" role="group" aria-label="${title}">
    ${grid}
    <text class="axis-title" x="${m.l - 10}" y="${m.t - 2}" text-anchor="end">reakce</text>
    <path class="limit-line" d="${limitPath}"/>
    <path class="route-line" d="${catmullRom(pts)}"/>
    ${marks}
  </svg>`;
}

/**
 * Malý graf průběhu: hodnoty v pořadí (zleva doprava) na pevné ose minY–maxY.
 * Jistota: 3 body (začátek, po nácviku, po jízdě), stupnice 1–5.
 * Tempo: úroveň u každé situace v jízdě, schodovitá čára, stupnice 1–6.
 * @param values [{ v: number|null, label?: string }]
 */
export function progressSVG(values, { minY = 1, maxY = 5, width = 420, height = 150, step = false, title = '', showValues = true } = {}) {
  const m = { l: 34, r: 18, t: 20, b: 26 };
  const w = width - m.l - m.r, h = height - m.t - m.b;
  const n = values.length;
  const x = (i) => m.l + (n === 1 ? w / 2 : (w * i) / (n - 1));
  const y = (v) => m.t + h - ((v - minY) / (maxY - minY)) * h;
  let grid = '';
  for (let v = minY; v <= maxY; v++) {
    grid += `<line class="grid" x1="${m.l}" x2="${width - m.r}" y1="${y(v)}" y2="${y(v)}"/><text class="tick" x="${m.l - 10}" y="${y(v) + 5}" text-anchor="end">${v}</text>`;
  }
  const pts = values.map((p, i) => (p.v == null ? null : [Math.round(x(i)), Math.round(y(p.v))])).filter(Boolean);
  let path = '';
  if (step) path = pts.map(([px, py], i) => (i ? `H${px} V${py}` : `M${px},${py}`)).join(' ');
  else path = pts.length > 1 ? catmullRom(pts) : '';
  const labels = values.map((p, i) => (p.label ? `<text class="tick" x="${x(i)}" y="${height - 6}" text-anchor="${i === 0 && n > 3 ? 'start' : i === n - 1 && n > 3 ? 'end' : 'middle'}">${p.label}</text>` : '')).join('');
  const marks = showValues ? values.map((p, i) => (p.v == null
    ? `<text class="tick" x="${x(i)}" y="${m.t + h / 2}" text-anchor="middle">–</text>`
    : `<g class="pt pt-ok" transform="translate(${Math.round(x(i))} ${Math.round(y(p.v))})"><circle r="8"/><line x1="-12" y1="0" x2="12" y2="0"/><line x1="0" y1="-12" x2="0" y2="12"/></g><text class="pval" x="${x(i)}" y="${y(p.v) - 14}" text-anchor="middle">${p.v}</text>`)).join('') : '';
  return `<svg class="pchart" viewBox="0 0 ${width} ${height}" role="img" aria-label="${title}">
    ${grid}${labels}
    <path class="route-line" d="${path}"/>
    ${marks}
  </svg>`;
}
