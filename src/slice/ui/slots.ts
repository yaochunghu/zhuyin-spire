import { createRig, type Rig } from '../render';
import { col } from '../render/theme';
import titleMark from '../render/recipes/title.mark.json';
import titleLayout from '../render/recipes/title.layout.json';
import type { NodeKind, NodeState } from './nodeState';

const ns = 'http://www.w3.org/2000/svg';
let uid = 0;

function el<K extends keyof SVGElementTagNameMap>(
  name: K,
  attrs: Record<string, string | number>,
  parent?: Element,
): SVGElementTagNameMap[K] {
  const e = document.createElementNS(ns, name);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  parent?.append(e);
  return e;
}

/*
 * WIRED — VS-A08 title mark (was a stub slot; Art's recipe, QA-passed 2026-12-04).
 * The recipe draws the crest, plate and start button (see recipes/title.*.json);
 * the name 注音之塔 is live SVG <text> in the title slot, never drawn as paths and
 * never pencilled. The start label is live HTML text placed over the start slot
 * by titleStartBox(); the screen supplies it and owns the real <button>.
 */
const TITLE = titleLayout as unknown as {
  viewBox: [number, number, number, number];
  slots: { title: { box: number[]; fontSize: number; fontWeight: number; letterSpacing: string }; startLabel: { box: number[]; fontSize: number } };
  affordance: { start: { box: number[] } };
};
export const TITLE_MARK_WIDTH = 360;

export function createTitleMark(): Rig {
  const rig = createRig(titleMark);
  const svg = rig.svg;
  svg.classList.add('slice-title-mark');
  svg.dataset.slot = 'title-mark';
  svg.dataset.source = 'VS-A08';
  const [x, y, w, h] = TITLE.slots.title.box as [number, number, number, number];
  const text = el('text', {
    x: x + w / 2, y: y + h / 2, 'text-anchor': 'middle', 'dominant-baseline': 'central',
    'font-size': TITLE.slots.title.fontSize, 'font-weight': TITLE.slots.title.fontWeight,
    'letter-spacing': TITLE.slots.title.letterSpacing, fill: col('ink'), 'data-glyph': '',
  }, svg);
  text.textContent = '注音之塔';
  return rig;
}

/** Start hit area and label slot as percentages of the mark, so CSS can overlay a real button. */
export function titleStartBox(): { hit: Record<'left' | 'top' | 'width' | 'height', string>; label: Record<'left' | 'top' | 'width' | 'height', string>; fontCqw: string } {
  const [vx, vy, vw, vh] = TITLE.viewBox;
  const [hx, hy, hw, hh] = TITLE.affordance.start.box as [number, number, number, number];
  const [lx, ly, lw, lh] = TITLE.slots.startLabel.box as [number, number, number, number];
  const pct = (n: number, of: number) => `${+(n / of * 100).toFixed(4)}%`;
  return {
    hit: { left: pct(hx - vx, vw), top: pct(hy - vy, vh), width: pct(hw, vw), height: pct(hh, vh) },
    label: { left: pct(lx - hx, hw), top: pct(ly - hy, hh), width: pct(lw, hw), height: pct(lh, hh) },
    fontCqw: `${+(TITLE.slots.startLabel.fontSize / vw * 100).toFixed(4)}cqw`,
  };
}

/*
 * STUB SLOT — VS-A05 node icons
 * Code-drawn placeholder with the same geometry as Art's layout.node.json:
 * viewBox 0 0 68 80, body 40 centred at (34,42). Art's node.{fight,rest,boss}
 * recipes with poses done/current/next/locked replace this function only.
 * The shape differs by kind (disc, rounded square, hexagon) and each state adds a
 * colour-free mark (data-mark): done = check, current = thick ring and pin,
 * next = dashed double outline, locked = hatching and a lock,
 * skipped = a minus badge (locked colours; no new role).
 */
export function renderNodeIcon(kind: NodeKind, state: NodeState): SVGSVGElement {
  const svg = el('svg', {
    viewBox: '0 0 68 80', 'aria-hidden': 'true', focusable: 'false',
    'data-slot': 'node-icon', 'data-stub': 'true', 'data-kind': kind, 'data-state': state,
    class: 'slice-node-icon',
  });
  const role = state === 'skipped' ? 'locked' : state;
  const fill = col(`node.${role}.fill`);
  const edge = col(`node.${role}.edge`);
  let bodyFill = fill;
  if (state === 'locked') {
    const id = `slice-hatch-${++uid}`;
    const pattern = el('pattern', {
      id, patternUnits: 'userSpaceOnUse', width: 6, height: 6, patternTransform: 'rotate(45)',
    }, el('defs', {}, svg));
    el('rect', { width: 6, height: 6, fill }, pattern);
    el('line', { x1: 0, y1: 0, x2: 0, y2: 6, stroke: edge, 'stroke-width': 1.5 }, pattern);
    bodyFill = `url(#${id})`;
  }
  const outline = (grow: number, attrs: Record<string, string | number>) => {
    const common = { fill: 'none', stroke: edge, ...attrs };
    if (kind === 'fight') return el('circle', { cx: 34, cy: 42, r: 20 + grow, ...common }, svg);
    if (kind === 'rest') {
      const half = 20 + grow;
      return el('rect', { x: 34 - half, y: 42 - half, width: half * 2, height: half * 2, rx: 8 + grow / 2, ...common }, svg);
    }
    const r = 22 + grow;
    const points = Array.from({ length: 6 }, (_, i) => {
      const a = -Math.PI / 2 + (i * Math.PI) / 3;
      return `${(34 + Math.cos(a) * r).toFixed(2)},${(42 + Math.sin(a) * r).toFixed(2)}`;
    }).join(' ');
    return el('polygon', { points, ...common }, svg);
  };
  // Outer state rings sit outside the body.
  if (state === 'current') outline(6, { 'stroke-width': 4, 'data-mark': 'ring' });
  if (state === 'next') outline(6, { 'stroke-width': 2, 'stroke-dasharray': '4 3', 'data-mark': 'dashed' });
  outline(0, { fill: bodyFill, 'stroke-width': 2.5 });

  // Kind glyph inside the body.
  const glyph = { fill: 'none', stroke: col('line'), 'stroke-width': 2.5, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' };
  if (state !== 'locked') {
    if (kind === 'fight') el('path', { d: 'M26 34 L42 50 M42 34 L26 50', ...glyph }, svg);
    if (kind === 'rest') el('path', { d: 'M27 34 H41 L27 50 H41', ...glyph }, svg);
    if (kind === 'boss') el('path', { d: 'M24 48 V36 L29 42 L34 33 L39 42 L44 36 V48 Z', ...glyph }, svg);
  }

  // State badges.
  if (state === 'done') {
    const g = el('g', { 'data-mark': 'check' }, svg);
    el('circle', { cx: 54, cy: 20, r: 9, fill: col('panel.raised'), stroke: edge, 'stroke-width': 2 }, g);
    el('path', { d: 'M49.5 20 L53 23.5 L59 16.5', ...glyph, stroke: edge }, g);
  }
  if (state === 'current') {
    el('path', {
      d: 'M34 13 L27 3 H41 Z', fill: col('node.current.fill'), stroke: edge, 'stroke-width': 2,
      'stroke-linejoin': 'round', 'data-mark': 'pin',
    }, svg);
  }
  if (state === 'locked') {
    const g = el('g', { 'data-mark': 'lock' }, svg);
    el('rect', { x: 27, y: 39, width: 14, height: 11, rx: 2, fill: col('panel.raised'), stroke: edge, 'stroke-width': 2 }, g);
    el('path', { d: 'M30 39 V35 A4 4 0 0 1 38 35 V39', fill: 'none', stroke: edge, 'stroke-width': 2 }, g);
  }
  if (state === 'skipped') {
    const g = el('g', { 'data-mark': 'skip' }, svg);
    el('circle', { cx: 54, cy: 20, r: 9, fill: col('panel.raised'), stroke: edge, 'stroke-width': 2 }, g);
    el('path', { d: 'M49 20 H59', fill: 'none', stroke: edge, 'stroke-width': 2.5, 'stroke-linecap': 'round' }, g);
  }
  return svg;
}
