import { applyPose, createRig, type Rig } from '../render';
import fightNode from '../render/recipes/node.fight.json';
import restNode from '../render/recipes/node.rest.json';
import bossNode from '../render/recipes/node.boss.json';
import nodeLayout from '../render/recipes/layout.node.json';
import { col } from '../render/theme';
import titleMark from '../render/recipes/title.mark.json';
import titleLayout from '../render/recipes/title.layout.json';
import type { NodeKind, NodeState } from './nodeState';

const ns = 'http://www.w3.org/2000/svg';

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
 * WIRED — VS-A05 node icons (QA-passed 2026-12-04). Art's later rev (fight
 * icon, rest lantern, MANIFEST columns) swaps in at VS-09 and is not wired here.
 * Pose params replace the base object. "fill":"none" is a paint keyword.
 * Skipped (沒走) uses the locked pose without the padlock, plus the minus badge,
 * so it does not read as 完成 or 未解鎖, and still reads without colour.
 */
const NODE_RECIPES = { fight: fightNode, rest: restNode, boss: bossNode } as const;
const NODE_MARKS: Record<string, string> = { check: 'check', pin: 'pin', lock: 'lock', ring: 'ring' };
const SKIP_AT = (nodeLayout as { marks: { check: number[] } }).marks.check as [number, number];

export function renderNodeIcon(kind: NodeKind, state: NodeState): SVGSVGElement {
  const pose = state === 'skipped' ? 'locked' : state;
  const recipe = applyPose(NODE_RECIPES[kind], pose);
  if (state === 'skipped') {
    const walk = (node: { id: string; visible?: boolean; children?: unknown[] }): void => {
      if (node.id === 'lock') node.visible = false;
      for (const child of node.children ?? []) walk(child as typeof node);
    };
    walk(recipe.root);
  }
  // Clean strokes: state marks stay crisp on a small map icon.
  // theme 'inherit': the icon takes the page's role values, so it follows dark mode (VS-12).
  const rig = createRig(recipe, { pencil: 'off', theme: 'inherit' });
  const svg = rig.svg;
  svg.classList.add('slice-node-icon');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  svg.dataset.slot = 'node-icon';
  svg.dataset.source = 'VS-A05';
  svg.dataset.kind = kind;
  svg.dataset.state = state;
  delete svg.dataset.stub;
  const markTree = (node: Element): void => {
    const id = (node as SVGElement).dataset.node;
    if (id && NODE_MARKS[id]) node.setAttribute('data-mark', NODE_MARKS[id]);
    for (const child of node.children) markTree(child);
  };
  markTree(svg);
  if (state === 'next') svg.setAttribute('data-mark', 'next');
  if (state === 'skipped') {
    const [cx, cy] = SKIP_AT;
    const g = el('g', { 'data-mark': 'skip', transform: `translate(${cx} ${cy})` }, svg);
    el('circle', { cx: 0, cy: 0, r: 9, fill: col('panel.raised'), stroke: col('node.locked.edge'), 'stroke-width': 2 }, g);
    el('path', {
      d: 'M-5 0 H5', fill: 'none', stroke: col('node.locked.edge'),
      'stroke-width': 2.5, 'stroke-linecap': 'round',
    }, g);
  }
  return svg;
}
