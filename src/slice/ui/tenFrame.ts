/**
 * VS-15 琉 (數星人) 湊十 counter: a 2x5 ten-frame of 星星 (run.combat.beads,
 * 0..9; the engine banks at 10) and the banked 星座 count (run.combat.tens).
 * Pure: built from the two numbers on every battle render, never saved.
 * Filled cells are solid discs with a ★ glyph, empty cells are outlined rings,
 * so shape (not colour alone) tells them apart; the numbers are real text.
 */
const CELLS = 10;

function h<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

export function tenFrameLabel(beads: number, tens: number): string {
  return `星星 ${beads} 顆，星座 ${tens} 個`;
}

export function createTenFrameCounter(beads: number, tens: number): HTMLElement {
  const filled = Math.max(0, Math.min(CELLS, Math.floor(beads)));
  const root = h('div', 'slice-ten');
  root.dataset.ryuu = 'counter';
  root.setAttribute('role', 'group');
  root.setAttribute('aria-label', tenFrameLabel(beads, tens));

  // Two rows of five, filled top row left to right, then the bottom row.
  const grid = h('div', 'slice-ten-grid');
  grid.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < CELLS; i++) {
    const on = i < filled;
    const cell = h('span', 'slice-ten-cell', on ? '★' : '');
    cell.dataset.ryuu = 'cell';
    cell.dataset.row = i < 5 ? '1' : '2';
    cell.dataset.filled = String(on);
    grid.append(cell);
  }

  const labels = h('div', 'slice-ten-labels');
  labels.setAttribute('aria-hidden', 'true');
  const stars = h('span', 'slice-ten-stars', `星星 ${beads}`);
  stars.dataset.ryuu = 'stars';
  const banked = h('span', 'slice-ten-banked', `星座 ${tens}`);
  banked.dataset.ryuu = 'constellations';
  labels.append(stars, banked);

  root.append(grid, labels);
  return root;
}
