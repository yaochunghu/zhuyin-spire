import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import table from '../../../src/slice/render/roles.json';
import { createRig } from '../../../src/slice/render';
import { Pen } from '../../../src/slice/render/pen';
import { PARTS } from '../../../src/slice/render/parts';
import { ASSET_PARTS, TITLE_PARTS } from '../../../src/slice/render/titleParts';
import hero from '../../../src/slice/render/recipes/hero.json';
import titleMark from '../../../src/slice/render/recipes/title.mark.json';
import {
  KNOWN_FAIL_SHOTS, KNOWN_FAILS, currentNodeRows, heroFillRows, measure, measuredAgainstRows, pairRows, roles, rowKey, SPEC, THEMES, type Row,
} from '../../support/sliceContrast';

/* VS-12 AC8: every role pair in the VS-A01 table meets spec §2 in both themes. Fail = blocked. */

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
const walk = (el: ElementMock): ElementMock[] => [el, ...el.children.flatMap(walk)];

interface Node { id: string; part: string; pencil?: boolean; params?: Record<string, unknown>; children?: Node[] }
/** Parts drawn by Art's declarative packs ignore the Pen; only hand-coded Pen parts can boil. */
const declarative = new Set([...Object.keys(TITLE_PARTS), ...Object.keys(ASSET_PARTS)]);

/**
 * The live slice draws two recipes with pencil 開 (src/slice/shell/main.ts: the title hero and the
 * title mark). Draw every non-`pencil:false` node with a Pen in 'on' mode, as Rig.redraw does, and
 * keep the strongest pass per stroke role: those are the pencil line roles, each measured on the
 * ground the figure stands on.
 */
function pencilRows(): Row[] {
  const strongest = new Map<string, number>();
  for (const recipe of [hero, titleMark]) {
    const visit = (node: Node) => {
      if (node.pencil !== false && !declarative.has(node.part)) {
        const g = new ElementMock('g');
        PARTS[node.part]!(new Pen(g as unknown as SVGGElement, `vs12/${node.id}`, 'on', 0), node.params ?? {});
        for (const e of walk(g)) {
          const stroke = e.attributes.stroke;
          if (!stroke || stroke === 'none' || e.attributes['stroke-opacity'] === undefined) continue;
          const css = /^var\((--r-[\w-]+)\)$/.exec(stroke)?.[1];
          const role = [...roles.values()].find((r) => r.css === css);
          if (!role) throw new Error(`pencil stroke without a role: ${stroke}`);
          strongest.set(role.id, Math.max(strongest.get(role.id) ?? 0, Number(e.attributes['stroke-opacity'])));
        }
      }
      node.children?.forEach(visit);
    };
    visit(createRig(recipe).toJSON().root as Node);
  }
  // line.onFigure strokes are details drawn over a figure fill (wrap line, mouth, slime outline), so they
  // are measured on that fill. The hero's outer silhouette is line.figureOutline, which sits on the ground
  // (Lead, 2026-12-07; Art VS-A01-rev3).
  const bgOf = (fg: string) => (fg === 'line.onFigure' ? 'figure.face' : 'ground');
  return [...strongest].flatMap(([fg, alpha]) => THEMES.map((theme) => measure({ source: 'pencil', fg, bg: bgOf(fg), theme, kind: 'nonText', alpha })));
}

const all = (): Row[] => [...pairRows(), ...measuredAgainstRows().rows, ...pencilRows(), ...currentNodeRows()];
const pass = (r: Row) => r.ratio >= r.need - 1e-9;

describe('VS-12 AC8 contrast (roles.json, both themes)', () => {
  it('uses the §2 thresholds and the table targets it was given', () => {
    expect(table.meta.targets).toEqual({ text: 7, textFloor: 4.5, nonText: 3, promptBox: 14 });
    expect(SPEC.text).toBe(table.meta.targets.textFloor);
    expect(SPEC.nonText).toBe(table.meta.targets.nonText);
  });

  it('resolves every measuredAgainst phrase to concrete roles', () => {
    const { unresolved, rows } = measuredAgainstRows();
    expect(unresolved).toEqual([]);
    expect(rows.length).toBeGreaterThan(100);
  });

  it('finds the pencil line roles by drawing the live recipes', () => {
    const fgs = new Set(pencilRows().map((r) => r.fg));
    expect([...fgs].sort()).toEqual(['hero.accent', 'line', 'line.figureOutline', 'line.onFigure']);
  });

  const rows = (() => {
    // Tests are declared at collection time, before beforeAll: install the mock DOM for the pencil rows now.
    Object.assign(globalThis, { SVGElement: ElementMock, document: { createElementNS: (_: string, name: string) => new ElementMock(name) } });
    return all();
  })();
  const seen = new Set<string>();
  for (const row of rows) {
    const key = rowKey(row);
    const id = `${key} ${row.alpha ?? ''} ${row.alt ?? ''}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const title = `${key}: ${row.ratio.toFixed(2)} ≥ ${row.need} (${row.kind})`;
    if (key in KNOWN_FAILS) it.fails(`KNOWN FAIL ${title}`, () => { expect(row.ratio).toBeGreaterThanOrEqual(row.need); });
    else it(title, () => { expect(row.ratio).toBeGreaterThanOrEqual(row.need); });
  }

  it('lists only known fails that still fail, and writes the report when asked', () => {
    const failing = rows.filter((r) => !pass(r));
    expect([...new Set(failing.map(rowKey))].sort()).toEqual(Object.keys(KNOWN_FAILS).sort());
    const dir = process.env.VS12_SHOTS_DIR;
    if (!dir) return;
    mkdirSync(dir, { recursive: true });
    const line = (r: Row) => `| ${r.source} | ${r.fg} | ${r.bg} | ${r.theme} | ${r.kind}${r.alpha !== undefined ? ` @${r.alpha}` : ''}${r.alt ? ` (best of ${r.alt})` : ''} | ${r.colours[0]} on ${r.colours[1]} | ${r.ratio.toFixed(2)} | ${r.need} | ${pass(r) ? 'pass' : '**FAIL**'} |`;
    const unique = [...new Map(rows.map((r) => [`${rowKey(r)} ${r.alpha ?? ''} ${r.alt ?? ''}`, r])).values()];
    writeFileSync(join(dir, 'contrast-report.md'), [
      '# VS-12 AC8 contrast report',
      '',
      `Source: src/slice/render/roles.json (${table.meta.status}). Thresholds: spec §2 — text ≥ ${SPEC.text}, prompt box ≥ ${SPEC.prompt} (≈14), non-text meaning edges ≥ ${SPEC.nonText}; Art's per-pair \`min\` where stricter. Generated by tests/unit/slice-render/vs12-contrast.test.ts.`,
      '',
      '## Failures',
      '',
      failing.length ? '| element | colours (fg on bg) | ratio | threshold | screenshot | note |' : 'None. Every row below passes.',
      ...(failing.length ? ['|---|---|---|---|---|---|', ...failing.map((r) => `| ${rowKey(r)} | ${r.colours[0]} on ${r.colours[1]} | ${r.ratio.toFixed(2)} | ${r.need} | ${KNOWN_FAIL_SHOTS[rowKey(r)] ?? '—'} | ${KNOWN_FAILS[rowKey(r)]} |`)] : []),
      '',
      "## Lead's rulings applied (VS-12, 2026-12-07)",
      '',
      '- Hero outline: role `line.figureOutline` (Art VS-A01-rev3, renamed from the VS-12 hero-only role), light #3b2644 (unchanged), dark #7a6290. Rev3 puts it on the outer silhouette only (robe, head, hair cap, topknot, front sleeve and fist); interior strokes (wrap and sash lines, smile, back sleeve and fist, the sprout leaf) stay `line.onFigure`. Art\'s rev3 pairs test it on the ground at 0.95 alpha and on the fills it bounds (figure.face, figure.cloth, figure.garden), all ≥ 3:1.',
      '- Map node icons now take the page theme (they were pinned to light). The current node is judged against the ground and the other nodes (better of fill and edge, ≥ 3:1); its edge against its own fill no longer counts.',
      '- The cast picture plate edge is decorative: exempt from 3:1.',
      '',
      '## Hero fills against the ground, for the record',
      '',
      '| fill | theme | colours | ratio |',
      '|---|---|---|---|',
      ...heroFillRows().map((r) => `| ${r.fg} | ${r.theme} | ${r.colours[0]} on ${r.colours[1]} | ${r.ratio.toFixed(2)} |`),
      '',
      '## Current map node (fill, or edge when better)',
      '',
      '| against | theme | colours | ratio |',
      '|---|---|---|---|',
      ...currentNodeRows().map((r) => `| ${r.bg} | ${r.theme} | ${r.colours[0]} on ${r.colours[1]} | ${r.ratio.toFixed(2)} |`),
      '',
      `## All pairs (${unique.length})`,
      '',
      '| source | fg | bg | theme | kind | colours | ratio | need | result |',
      '|---|---|---|---|---|---|---|---|---|',
      ...unique.map(line),
      '',
    ].join('\n'));
  });
});

describe('the role table has both theme values for every pair it measures', () => {
  it('names only existing roles', () => {
    for (const p of table.pairs) {
      expect(roles.has(p.fg), p.fg).toBe(true);
      expect(roles.has(p.bg), p.bg).toBe(true);
    }
  });
});
