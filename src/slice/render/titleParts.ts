import { col } from './theme';
import titleParts from './recipes/title.parts.json';

/**
 * VS-A08 title-mark parts, registered in the VS-02 adapter like the card parts. Art
 * ships them as declarative primitives (path, circle, ellipse), so this file is a
 * small interpreter, not hand-translated code: when Art rebuilds parts.json, copy
 * it over recipes/title.parts.json and nothing here changes.
 * Colours are VS-A01 roles resolved through col(); `none` is a paint keyword, not a role.
 * The primitives are drawn as exact SVG shapes with clean strokes (no pencil jitter),
 * which Art's notes allow ("pencil may touch" the shell, it is not required).
 */
type Primitive = { op: 'path' | 'circle' | 'ellipse'; d?: string; cx?: number; cy?: number; r?: number; rx?: number; ry?: number; fill?: string; stroke?: string; w?: number; fillRule?: string };
const ns = 'http://www.w3.org/2000/svg';

function paint(node: SVGElement, prim: Primitive): SVGElement {
  node.setAttribute('fill', prim.fill && prim.fill !== 'none' ? col(prim.fill) : 'none');
  if (prim.fillRule) node.setAttribute('fill-rule', prim.fillRule);
  if (prim.stroke && prim.stroke !== 'none') {
    node.setAttribute('stroke', col(prim.stroke));
    node.setAttribute('stroke-width', String(prim.w ?? 1));
    node.setAttribute('stroke-linecap', 'round');
    node.setAttribute('stroke-linejoin', 'round');
  } else node.setAttribute('stroke', 'none');
  return node;
}

function draw(prim: Primitive): SVGElement {
  const make = (tag: string, attrs: Record<string, string | number | undefined>) => {
    const node = document.createElementNS(ns, tag);
    for (const [key, value] of Object.entries(attrs)) if (value !== undefined) node.setAttribute(key, String(value));
    return node;
  };
  if (prim.op === 'path') return paint(make('path', { d: prim.d }), prim);
  if (prim.op === 'circle') return paint(make('circle', { cx: prim.cx, cy: prim.cy, r: prim.r }), prim);
  return paint(make('ellipse', { cx: prim.cx, cy: prim.cy, rx: prim.rx, ry: prim.ry }), prim);
}

export const TITLE_PARTS: Record<string, (p: unknown, params: unknown) => unknown> = Object.fromEntries(
  Object.entries(titleParts.parts as Record<string, { primitives: Primitive[] }>).map(([id, part]) => [
    id,
    () => {
      const group = document.createElementNS(ns, 'g');
      for (const prim of part.primitives) group.append(draw(prim));
      return group;
    },
  ]),
);
