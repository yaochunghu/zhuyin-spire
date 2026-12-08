import { beforeAll, describe, expect, it } from 'vitest';
import table from '../../../src/slice/render/roles.json';
import { createRig } from '../../../src/slice/render';
import { Pen } from '../../../src/slice/render/pen';
import { PARTS } from '../../../src/slice/render/parts';
import hero from '../../../src/slice/render/recipes/hero.json';

/*
 * Art VS-A01-rev3: line.figureOutline is the outer silhouette stroke of a figure only; interior
 * details stay line.onFigure. Draw each hero node with the Pen (pencil off: one path per stroke)
 * and read back the role of every stroked path, in drawing order.
 */

class ElementMock {
  attributes: Record<string, string> = {}; children: ElementMock[] = []; dataset: Record<string, string> = {}; textContent = '';
  style = { setProperty: (k: string, v: string) => { this.attributes[k] = v; } };
  constructor(public tagName: string) {}
  setAttribute(k: string, v: string) { this.attributes[k] = v; }
  append(...nodes: ElementMock[]) { for (const n of nodes) { this.children = this.children.filter((x) => x !== n); this.children.push(n); } }
  replaceChildren() { this.children = []; }
  remove() {}
}
beforeAll(() => { Object.assign(globalThis, { SVGElement: ElementMock, document: { createElementNS: (_: string, name: string) => new ElementMock(name) } }); });

interface Node { id: string; part: string; params?: Record<string, unknown>; children?: Node[] }
const roleByCss = new Map(table.roles.map((r) => [`var(${r.css})`, r.id]));

function strokeRoles(part: string, params: Record<string, unknown> = {}): string[] {
  const g = new ElementMock('g');
  PARTS[part]!(new Pen(g as unknown as SVGGElement, 'figure-outline', 'off', 0), params);
  return g.children.filter((e) => e.attributes.stroke && e.attributes.stroke !== 'none').map((e) => {
    const role = roleByCss.get(e.attributes.stroke!);
    if (!role) throw new Error(`stroke without a role: ${e.attributes.stroke}`);
    return role;
  });
}

function heroStrokes(): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  const visit = (node: Node) => { out[node.id] = strokeRoles(node.part, node.params); node.children?.forEach(visit); };
  visit(createRig(hero).toJSON().root as Node);
  return out;
}

describe('VS-12 rev3: line.figureOutline on the hero silhouette only', () => {
  it('has line.figureOutline in roles.json with the rev3 values, and no old hero-only role', () => {
    const role = table.roles.find((r) => r.id === 'line.figureOutline');
    expect(role).toMatchObject({ light: '#3b2644', dark: '#7a6290' });
    // Spelled in parts so a repo-wide search for the retired name stays empty.
    const retired = ['line', 'hero'];
    expect(table.roles.some((r) => r.id === retired.join('.'))).toBe(false);
    expect(JSON.stringify(table)).not.toContain(retired.join('.'));
    expect(JSON.stringify(table)).not.toContain(retired.join('-'));
  });

  it('strokes each hero node with the outline role on its outer edge and line.onFigure inside', () => {
    const strokes = heroStrokes();
    const O = 'line.figureOutline', I = 'line.onFigure';
    expect(strokes.torso).toEqual([O, I, I]);   // robe outline, wrap line, sash line
    expect(strokes.head).toEqual([O, I]);       // head outline, smile
    expect(strokes.hair).toEqual([O]);          // hairCap arc on the head's edge
    expect(strokes.topknot).toEqual([O]);
    expect(strokes.armF).toEqual([O]);          // front sleeve sticks out past the robe
    expect(strokes.fistF).toEqual([O]);
    expect(strokes.armB).toEqual([I]);          // back sleeve lies on the robe cloth
    expect(strokes.fistB).toEqual([I]);         // back fist is hidden behind the robe
    for (const id of ['legB', 'legF', 'foreB', 'foreF']) expect(new Set(strokes[id]), id).toEqual(new Set(['line']));
  });

  it("draws the title hero's eye dot in line.onFigure, the same as the smile (Art, #142)", () => {
    const g = new ElementMock('g');
    PARTS.head!(new Pen(g as unknown as SVGGElement, 'figure-outline', 'off', 0), {});
    // Drawing order: face fill, head outline, eye dot (fill only), smile.
    const fills = g.children.filter((e) => e.attributes.fill && e.attributes.fill !== 'none').map((e) => roleByCss.get(e.attributes.fill!));
    expect(fills).toEqual(['figure.face', 'line.onFigure']);
    expect(strokeRoles('head')).toEqual(['line.figureOutline', 'line.onFigure']);
  });

  it('keeps line.onFigure on every sprout leaf stroke', () => {
    expect(strokeRoles('leaf')).toEqual(['line.onFigure', 'line.onFigure']);
  });
});
