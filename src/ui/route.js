// Motiv trasy: tenká neonová křivka s body jako zaměřovací terčíky (kroužek s křížkem).
// points: [{ label, state: 'todo' | 'current' | 'ok' | 'bad', mark?: '✓' | '✗', link?: id }]
// Bod s link je klikací (role=button, data-link=id), např. navigace mezi kroky lekce.

export function catmullRom(pts) {
  if (pts.length < 2) return '';
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C${c1[0].toFixed(1)},${c1[1].toFixed(1)} ${c2[0].toFixed(1)},${c2[1].toFixed(1)} ${p2[0]},${p2[1]}`;
  }
  return d;
}

/**
 * @param points body trasy
 * @param opts { width, height, wiggle, labelSize, title }
 */
export function routeSVG(points, { width = 1000, height = 220, wiggle = 0.32, labelSize = 22, title = 'Trasa', pad = 40 } = {}) {
  const n = points.length;
  const xy = points.map((_, i) => {
    const x = pad + ((width - 2 * pad) * i) / Math.max(1, n - 1);
    const y = height / 2 + Math.sin(i * 1.7 + 0.6) * height * wiggle * (i % 2 ? 1 : 0.7);
    return [Math.round(x), Math.round(y)];
  });
  // Mezi body vložíme pomocné body, aby trasa vypadala jako cesta, ne jako přímka.
  const dense = [];
  xy.forEach((p, i) => {
    dense.push(p);
    if (i < xy.length - 1) {
      const q = xy[i + 1];
      dense.push([Math.round((p[0] + q[0]) / 2), Math.round((p[1] + q[1]) / 2 + (i % 2 ? -1 : 1) * height * 0.12)]);
    }
  });
  const marks = points.map((p, i) => {
    const [x, y] = xy[i];
    const below = y < height / 2;
    const ly = below ? y + 34 : y - 22;
    const mark = p.mark || (p.state === 'ok' ? '✓' : p.state === 'bad' ? '✗' : '');
    const pt = `<g class="pt pt-${p.state}" transform="translate(${x} ${y})">
        <circle r="11"/><line x1="-17" y1="0" x2="17" y2="0"/><line x1="0" y1="-17" x2="0" y2="17"/>
        ${p.state === 'current' ? '<circle class="pulse" r="18"/>' : ''}
      </g>
      <text class="pt-label pt-${p.state}" x="${x}" y="${ly}" text-anchor="middle" font-size="${labelSize}">${mark ? mark + ' ' : ''}${p.label}</text>`;
    if (!p.link) return pt;
    // Větší neviditelná plocha pro klik + celý bod jako tlačítko.
    return `<g class="pt-link" role="button" tabindex="0" data-link="${p.link}" aria-label="Přejít na krok ${p.label}">
        <rect class="hit" x="${x - 60}" y="${Math.min(y, ly) - 30}" width="120" height="${Math.abs(ly - y) + 54}"/>${pt}</g>`;
  }).join('');
  return `<svg class="route" viewBox="0 0 ${width} ${height + 20}" role="img" aria-label="${title}">
    <path class="route-line" d="${catmullRom(dense)}"/>
    ${marks}
  </svg>`;
}
