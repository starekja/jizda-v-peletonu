// Animovaný panáček (SVG + CSS animace v lesson.css). Pohled zepředu, jako v zrcadle:
// jednoruční gesta ukazuje ruka vpravo na obrazovce. Při prefers-reduced-motion
// zůstane panáček v klíčové poloze gesta (bez animace).

const ARM = `
  <g class="upper">
    <line x1="124" y1="66" x2="124" y2="104"/>
    <circle class="joint" cx="124" cy="104" r="4"/>
    <g class="fore">
      <line x1="124" y1="104" x2="124" y2="138"/>
      <circle class="hand" cx="124" cy="141" r="6"/>
    </g>
  </g>`;

export function figureSVG(signalId, label = '') {
  return `<svg class="fig fig-${signalId}" viewBox="0 0 200 200" role="img" aria-label="${label || 'Animace pohybu'}">
    <g class="body">
      <circle cx="100" cy="36" r="15"/>
      <line x1="100" y1="52" x2="100" y2="128"/>
      <line x1="76" y1="66" x2="124" y2="66"/>
      <line x1="84" y1="128" x2="116" y2="128"/>
      <line class="seat" x1="70" y1="150" x2="130" y2="150"/>
    </g>
    <g class="arm arm-l" transform="translate(200 0) scale(-1 1)">${ARM}</g>
    <g class="arm arm-r">${ARM}</g>
    ${signalId === 'obstacle' ? '<path class="hint-arrow" d="M150 120 q 22 6 30 -14 m 0 0 l -10 2 m 10 -2 l 1 10"/>' : ''}
    ${signalId === 'hole' ? '<circle class="target" cx="168" cy="150" r="9"/><line class="target" x1="156" y1="150" x2="180" y2="150"/><line class="target" x1="168" y1="138" x2="168" y2="162"/>' : ''}
  </svg>`;
}
