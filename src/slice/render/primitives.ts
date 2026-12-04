import { col } from './theme';

/**
 * Interpreter for Art's declarative primitives (VS-A08 title mark, VS-A05
 * nodes and chips). A rebuilt parts.json is a file copy; this file does not
 * hard-code shapes. "none" is a paint keyword, not a role. "$name" values
 * come from the recipe node's params (pose params replace the base object).
 */
export type Primitive = {
  op: 'path' | 'circle' | 'ellipse' | 'line' | 'roundRect' | 'arc' | 'shape';
  d?: string;
  cx?: number | string;
  cy?: number | string;
  r?: number | string;
  rx?: number | string;
  ry?: number | string;
  x?: number | string;
  y?: number | string;
  width?: number | string;
  height?: number | string;
  x1?: number | string;
  y1?: number | string;
  x2?: number | string;
  y2?: number | string;
  fill?: string;
  stroke?: string;
  w?: number | string;
  dash?: string;
  fillRule?: string;
  alpha?: number | string;
  /** arc: start and end angle in radians (VS-A02..A04). */
  a0?: number | string;
  a1?: number | string;
  /** shape: points; closed unless `closed` is false. On `path`, `closed` is informational. */
  pts?: [number, number][];
  closed?: boolean;
};

const ns = 'http://www.w3.org/2000/svg';

function subst(value: unknown, params: Record<string, unknown>): unknown {
  if (typeof value !== 'string' || !value.startsWith('$')) return value;
  const key = value.slice(1);
  if (!(key in params)) throw new Error(`Unresolved slice part param $${key}`);
  return params[key];
}

function paint(node: SVGElement, prim: Primitive, params: Record<string, unknown>): SVGElement {
  const fill = subst(prim.fill, params);
  const stroke = subst(prim.stroke, params);
  const width = subst(prim.w, params);
  const dash = subst(prim.dash, params);
  const alpha = subst(prim.alpha, params);
  node.setAttribute('fill', typeof fill === 'string' && fill !== 'none' && fill !== '0' ? col(fill) : 'none');
  if (prim.fillRule) node.setAttribute('fill-rule', prim.fillRule);
  if (typeof stroke === 'string' && stroke !== 'none' && stroke !== '0') {
    node.setAttribute('stroke', col(stroke));
    node.setAttribute('stroke-width', String(width ?? 1));
    node.setAttribute('stroke-linecap', 'round');
    node.setAttribute('stroke-linejoin', 'round');
    if (typeof dash === 'string' && dash !== 'none' && dash !== '0') node.setAttribute('stroke-dasharray', dash);
  } else {
    node.setAttribute('stroke', 'none');
  }
  if (alpha !== undefined && alpha !== null && alpha !== '') node.setAttribute('opacity', String(alpha));
  return node;
}

function el(tag: string, attrs: Record<string, string | number | undefined>, prim: Primitive, params: Record<string, unknown>): SVGElement {
  const node = document.createElementNS(ns, tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === undefined || value === '') continue;
    node.setAttribute(key, String(subst(value, params)));
  }
  return paint(node, prim, params);
}

function num(value: unknown, params: Record<string, unknown>): number {
  const n = Number(subst(value, params));
  if (!Number.isFinite(n)) throw new Error('Invalid slice primitive number');
  return n;
}

export function drawPrimitive(prim: Primitive, params: Record<string, unknown> = {}): SVGElement {
  if (prim.op === 'path') return el('path', { d: prim.d }, prim, params);
  if (prim.op === 'arc') {
    // Same SVG arc as Art's preview renderer (VS-A04 preview.html drawPrim).
    const [cx, cy, r, a0, a1] = [prim.cx, prim.cy, prim.r, prim.a0, prim.a1].map((v) => num(v, params)) as [number, number, number, number, number];
    const large = Math.abs(a1 - a0) > Math.PI ? 1 : 0;
    const sweep = a1 > a0 ? 1 : 0;
    const d = `M ${cx + Math.cos(a0) * r} ${cy + Math.sin(a0) * r} A ${r} ${r} 0 ${large} ${sweep} ${cx + Math.cos(a1) * r} ${cy + Math.sin(a1) * r}`;
    return el('path', { d }, { ...prim, fill: prim.fill ?? 'none' }, params);
  }
  if (prim.op === 'shape') {
    const d = (prim.pts ?? []).map((p, i) => `${i ? 'L' : 'M'} ${p[0]} ${p[1]}`).join(' ') + (prim.closed !== false ? ' Z' : '');
    return el('path', { d }, prim, params);
  }
  if (prim.op === 'circle') return el('circle', { cx: prim.cx, cy: prim.cy, r: prim.r }, prim, params);
  if (prim.op === 'ellipse') return el('ellipse', { cx: prim.cx, cy: prim.cy, rx: prim.rx, ry: prim.ry }, prim, params);
  if (prim.op === 'line') return el('line', { x1: prim.x1, y1: prim.y1, x2: prim.x2, y2: prim.y2 }, prim, params);
  return el('rect', { x: prim.x, y: prim.y, width: prim.width, height: prim.height, rx: prim.r, ry: prim.r }, prim, params);
}

export function partsFrom(catalog: { parts: Record<string, { primitives: Primitive[] }> }): Record<string, (pen: unknown, params?: Record<string, unknown>) => SVGElement> {
  return Object.fromEntries(Object.entries(catalog.parts).map(([id, part]) => [
    id,
    (_pen: unknown, params: Record<string, unknown> = {}) => {
      const group = document.createElementNS(ns, 'g');
      for (const prim of part.primitives) group.append(drawPrimitive(prim, params));
      return group;
    },
  ]));
}
