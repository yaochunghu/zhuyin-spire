import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { posedTree, renderArt, type ArtNode } from '../../../src/slice/render/artTree';
import { CAST_PACK, CAST_RECIPES } from '../../../src/slice/ui/castModel';

/** Minimal SVG DOM: enough for renderArt and drawPrimitive. */
class ElementMock {
  attributes: Record<string, string> = {};
  children: ElementMock[] = [];
  dataset: Record<string, string> = {};
  textContent = '';
  constructor(public tagName: string) {}
  setAttribute(k: string, v: string) { this.attributes[k] = String(v); }
  getAttribute(k: string) { return this.attributes[k] ?? null; }
  append(...nodes: ElementMock[]) { this.children.push(...nodes); }
  replaceChildren() { this.children = []; }
}

beforeAll(() => {
  Object.assign(globalThis, { document: { createElementNS: (_: string, name: string) => new ElementMock(name) } });
});

const walk = (el: ElementMock): ElementMock[] => [el, ...el.children.flatMap(walk)];

/** sha256 of every VS-A06 file copied for VS-06 (vs06_art_sha256.txt). */
const ART_HASHES: Record<string, string> = {
  'a06/cast.again.json': 'a2880704681b224efe543d2a975cf85646847f3b849499ff7e4174d84bcb1267',
  'a06/cast.choice.json': '92819a73a308cee942003ccd65daae06a5c3c70fe7c0e6108c8c13ba973ef471',
  'a06/cast.hint.json': '73ad16132899bfb0fc171b563dffa27f534c51fc3db7fb9f369e36550a88d6c8',
  'a06/cast.pictureFrame.json': '5acfd31cd55a413331cf7b96be83a86d617fc14b2beb7f869d2f770292604c2f',
  'a06/cast.speaker.json': '382916e6d2d715ccffde222a945bfcffc6a1f98ec2a4d79af7ac62aa1fac3515',
  'a06/cast.token.final.json': '855f7a9cd82c985a2ec01e4443d94d65abe2ccb3bf09080e7fef0863224a4288',
  'a06/cast.token.initial.json': '9ab343fc14e667bf484377064bf70aa1b89d4b3f83c5430fd85e7c203e62af9f',
  'a06/cast.token.tone.json': 'ecc3a22d7a3733cbe0133f41e6ba8d7326c7cc8945be3e4bf182a8244ec944e8',
  'a06/fx.right.json': '060b9a13c48ca1cdc821bc0d42fb895d1ca2cd83a71106d53480a1a85cd1d980',
  'a06/fx.wrong.json': 'db97a426a5313978fea1de0f36de21b7d9c38bd666afaad09c3f9d0de1f93b1f',
  'a06/layout.cast.json': '60198ec3ea789e6d82757fba4309a3b2eebf560fe0dd560482af4e373ed7db4b',
  'a06/parts.json': '6275b5fe3e461e5c937d0ac07bf188faf13885730c3d2e992e0e9c153936d79c',
};

describe('VS-06 art inputs (VS-A06)', () => {
  it('keeps all 12 copied VS-A06 files at the QA sha256', () => {
    expect(Object.keys(ART_HASHES)).toHaveLength(12);
    for (const [file, hash] of Object.entries(ART_HASHES)) {
      const body = readFileSync(`src/slice/render/recipes/${file}`);
      expect(createHash('sha256').update(body).digest('hex'), file).toBe(hash);
    }
  });

  it('never paints hero.accent', () => {
    for (const file of Object.keys(ART_HASHES)) {
      expect(readFileSync(`src/slice/render/recipes/${file}`, 'utf8'), file).not.toContain('"hero.accent"');
    }
  });

  it('draws every recipe in every pose with role colours only and no text', () => {
    let drawn = 0;
    for (const recipe of Object.values(CAST_RECIPES)) {
      for (const pose of Object.keys(recipe.poses ?? {})) {
        const fig = renderArt(recipe, CAST_PACK, { pose, params: 'merge' });
        const nodes = walk(fig.svg as unknown as ElementMock);
        expect(nodes.some((n) => n.tagName === 'text'), `${recipe.id} ${pose}`).toBe(false);
        for (const n of nodes) {
          for (const key of ['fill', 'stroke']) {
            const v = n.attributes[key];
            if (v !== undefined) expect(v, `${recipe.id} ${pose} ${key}`).toMatch(/^(none|var\(--r-[\w-]+\))$/);
          }
        }
        drawn++;
      }
    }
    // speaker 3, picture 1, tokens 4×3, choice 3, again 3, hint 2, fx.right 4, fx.wrong 5.
    expect(drawn).toBe(33);
  });
});

describe('VS-06 pose params (merge for VS-A06, replace stays the default)', () => {
  const find = (node: ArtNode, id: string): ArtNode | undefined =>
    node.id === id ? node : node.children?.map((c) => find(c, id)).find(Boolean);

  it('merges a pose’s params over the base, as Art’s VS-A06 preview does', () => {
    const tone = CAST_RECIPES.tokenTone;
    const pressed = find(posedTree(tone, 'pressed', 'merge'), 'face')!;
    expect(pressed.params).toEqual({ fill: 'panel', stroke: 'button.edge', w: 3.4 });
    expect(pressed.at).toEqual([42, 43]);
    expect(find(posedTree(tone, 'pressed'), 'face')!.params).toEqual({ fill: 'panel', w: 3.4 });
    const selected = find(posedTree(tone, 'selected', 'merge'), 'face')!;
    expect(selected.params).toEqual({ fill: 'button.primary.face', stroke: 'ink.onPrimary', w: 4.2 });
    expect(selected.at).toEqual([42, 42]);
  });
});
