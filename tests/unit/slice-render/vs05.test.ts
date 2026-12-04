import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { HERO_ACCENT_RECIPES, partTable, posedTree, renderArt, type ArtRecipe } from '../../../src/slice/render/artTree';
import { drawPrimitive } from '../../../src/slice/render/primitives';
import { CARD_FRAME, figureBox, FRAME_RECIPES, HERO_RECIPE, MONSTER_RECIPES, PACKS } from '../../../src/slice/ui/battleModel';

/** Minimal SVG DOM: enough for renderArt and drawPrimitive. */
class ElementMock {
  attributes: Record<string, string> = {};
  children: ElementMock[] = [];
  dataset: Record<string, string> = {};
  textContent = '';
  classList = { add: (...names: string[]) => { this.attributes.class = [...(this.attributes.class?.split(' ') ?? []).filter(Boolean), ...names].join(' '); } };
  style = { setProperty: (k: string, v: string) => { this.attributes[`style:${k}`] = v; } };
  constructor(public tagName: string) {}
  setAttribute(k: string, v: string) { this.attributes[k] = String(v); }
  getAttribute(k: string) { return this.attributes[k] ?? null; }
  append(...nodes: ElementMock[]) { this.children.push(...nodes); }
  replaceChildren() { this.children = []; }
  remove() {}
}

beforeAll(() => {
  Object.assign(globalThis, { document: { createElementNS: (_: string, name: string) => new ElementMock(name) } });
});

const walk = (el: ElementMock): ElementMock[] => [el, ...el.children.flatMap(walk)];
const serialize = (el: ElementMock): string => {
  const attrs = { ...el.attributes, ...Object.fromEntries(Object.entries(el.dataset).map(([k, v]) => [`data-${k}`, v])) };
  return `<${el.tagName} ${Object.entries(attrs).map(([k, v]) => `${k}="${v}"`).join(' ')}>${el.textContent}${el.children.map(serialize).join('')}</${el.tagName}>`;
};
const group = (svg: ElementMock, id: string) => walk(svg).find((n) => n.tagName === 'g' && n.dataset.node === id)!;

/** sha256 of every VS-A02..A04 file copied for VS-05 (vs05_art_sha256.txt). */
const ART_HASHES: Record<string, string> = {
  'a02/frame.attack.json': '938508c4999e9068b634a27cdcfd82774eeb2154383f4dd17cf38854fbe867ee',
  'a02/frame.block.json': '33ef443b72882c13c24316d9cb8e55750db65092020b15d5dd30e48c596ce842',
  'a02/frame.skill.json': 'aa87e7ec8072e1dcfd39c4bc87dbe34dabd5e4f0afc40ac83fd11eef7a775604',
  'a02/layout.json': '0c149cb011535c08383f5ea7d2b4b5f3cc1b1f853f9c632de09c5466f1436841',
  'a02/parts.json': '64308b4a0b5443b5a88c2b297fcb9aaef8a6ab78a0ab852c4aedab50670deb8f',
  'a03/hero.rurik.json': 'c436b19c265f6d8811a77706c3fd041efb4605b07d8531cf238d4a130dcc5ae6',
  'a03/layout.json': '53aedc5b366d04aae92b2f1644da1613cd129ac04e276252796d864c725539fe',
  'a03/parts.json': 'e47007d7e0a6d903112fbf902d843de87598cf0ee5b51e9dafe1d8c167fb5bab',
  'a04/layout.monsters.json': '1db97b212ddcd07150fb901f256f46b5076b501608f0945196f4367777268dad',
  'a04/monster.bat.json': '1adfa7398ec147aab2105768ca002387fc74ee56acd0552fb558decee5f0173d',
  'a04/monster.guardian.json': '179e5d87eef76da49968b281f06d8094dff070186b9b9b0d029ef42b022cabfa',
  'a04/monster.rock.json': 'f01be87eeafd2f25c72d160474b927dd9c11f478d9b868aa58709fb97254e233',
  'a04/monster.slime.json': '324da9efd6fe976fa11e0585017ef3bbf1e29cd82b498142de53ffc69b8609e6',
  'a04/parts.json': '16bb13deb377657b2c0454ceac0649ee12152b77eab4266e75f640adf56750e0',
};

describe('VS-05 art inputs', () => {
  it('keeps all 14 copied VS-A02..A04 files at the QA sha256', () => {
    expect(Object.keys(ART_HASHES)).toHaveLength(14);
    for (const [file, hash] of Object.entries(ART_HASHES)) {
      const body = readFileSync(`src/slice/render/recipes/${file}`);
      expect(createHash('sha256').update(body).digest('hex'), file).toBe(hash);
    }
  });

  it('uses hero.accent as paint only in the 共鳴武者 recipe (a03), never in a02 or a04', () => {
    const paints = (value: unknown, out: string[] = []): string[] => {
      if (Array.isArray(value)) value.forEach((v) => paints(v, out));
      else if (value && typeof value === 'object') {
        for (const [k, v] of Object.entries(value)) {
          if (['fill', 'stroke', 'color', 'tint'].includes(k) && typeof v === 'string') out.push(v);
          else paints(v, out);
        }
      }
      return out;
    };
    for (const file of Object.keys(ART_HASHES).filter((f) => !f.startsWith('a03/'))) {
      const json = JSON.parse(readFileSync(`src/slice/render/recipes/${file}`, 'utf8'));
      expect(paints(json), file).not.toContain('hero.accent');
    }
    expect(paints(JSON.parse(readFileSync('src/slice/render/recipes/a03/parts.json', 'utf8')))).toContain('hero.accent');
    expect([...HERO_ACCENT_RECIPES]).toEqual(['hero.rurik']);
  });
});

describe('VS-05 art tree renderer', () => {
  it('draws arc as an SVG arc path (fill none by default) and shape as a polyline', () => {
    const arc = drawPrimitive({ op: 'arc', cx: 0, cy: 0, r: 10, a0: 0, a1: Math.PI / 2, stroke: 'line', w: 2 }) as unknown as ElementMock;
    expect(arc.tagName).toBe('path');
    expect(arc.attributes.d).toBe(`M 10 0 A 10 10 0 0 1 ${Math.cos(Math.PI / 2) * 10} 10`);
    expect(arc.attributes.fill).toBe('none');
    expect(arc.attributes.stroke).toBe('var(--r-line)');
    const big = drawPrimitive({ op: 'arc', cx: 0, cy: 0, r: 5, a0: 0, a1: 4, stroke: 'line' }) as unknown as ElementMock;
    expect(big.attributes.d).toContain(' 0 1 1 ');
    const shape = drawPrimitive({ op: 'shape', pts: [[0, 0], [4, 0], [4, 3]], fill: 'ink' }) as unknown as ElementMock;
    expect(shape.attributes.d).toBe('M 0 0 L 4 0 L 4 3 Z');
    const open = drawPrimitive({ op: 'shape', pts: [[0, 0], [4, 0]], closed: false, stroke: 'line' }) as unknown as ElementMock;
    expect(open.attributes.d).toBe('M 0 0 L 4 0');
  });

  it('applies poses: angle/scale/part/visible/params replace, x/y add to at', () => {
    const recipe: ArtRecipe = {
      id: 'test', viewBox: [0, 0, 100, 100], anchor: { foot: [50, 90] },
      root: { id: 'root', part: 'group', children: [
        { id: 'a', part: 'dot', at: [10, 20], angle: 5, scale: 2, params: { fill: 'ink', r: 1 } },
        { id: 'b', part: 'dot', at: [0, 0] },
      ] },
      poses: { hurt: { a: { x: 3, y: -4, angle: 30, scaleX: 1.5, part: 'ring', params: { r: 9 } }, b: { visible: false } } },
    };
    const tree = posedTree(recipe, 'hurt');
    const a = tree.children![0]!;
    expect(a.at).toEqual([13, 16]);
    expect(a.angle).toBe(30);
    expect(a.scale).toBe(2);
    expect(a.scaleX).toBe(1.5);
    expect(a.part).toBe('ring');
    expect(a.params).toEqual({ r: 9 });
    expect(tree.children![1]!.visible).toBe(false);
    // The base tree is untouched.
    expect(recipe.root.children![0]!.at).toEqual([10, 20]);
    expect(() => posedTree(recipe, 'nope')).toThrow();
  });

  it('translates the root to anchor.foot and draws part art before z-sorted children', () => {
    const fig = renderArt(MONSTER_RECIPES['monster.slime'], PACKS.monsters);
    const svg = fig.svg as unknown as ElementMock;
    expect(svg.attributes.viewBox).toBe('0 0 220 200');
    const root = svg.children[0]!;
    expect(root.dataset.node).toBe('root');
    expect(root.attributes.transform).toBe('translate(120 160) rotate(0) scale(1 1)');
    // Children of a node come after its own primitives, sorted by z (stable).
    const check = (node: typeof MONSTER_RECIPES['monster.slime']['root'], el: ElementMock): void => {
      if (node.visible === false) return;
      const kids = (node.children ?? []).filter((c) => c.visible !== false)
        .map((n, i) => ({ n, i })).sort((x, y) => (x.n.z ?? 0) - (y.n.z ?? 0) || x.i - y.i).map((e) => e.n.id);
      const groups = el.children.filter((c) => c.tagName === 'g');
      expect(groups.map((g) => g.dataset.node), node.id).toEqual(kids);
      const firstGroup = el.children.findIndex((c) => c.tagName === 'g');
      if (firstGroup >= 0) expect(el.children.slice(firstGroup).every((c) => c.tagName === 'g'), node.id).toBe(true);
      for (const child of node.children ?? []) {
        const g = groups.find((x) => x.dataset.node === child.id);
        if (g) check(child, g);
      }
    };
    check(MONSTER_RECIPES['monster.slime'].root, root);
  });

  it('renders each pack against its own part table (a03 mouthO is not a04 mouthO)', () => {
    const hero = partTable(JSON.parse(readFileSync('src/slice/render/recipes/a03/parts.json', 'utf8')));
    const monsters = partTable(JSON.parse(readFileSync('src/slice/render/recipes/a04/parts.json', 'utf8')));
    expect(hero.mouthO).toBeDefined();
    expect(JSON.stringify(hero.mouthO!.primitives)).not.toBe(JSON.stringify(monsters.mouthO!.primitives));
    const heroHurt = renderArt(HERO_RECIPE, PACKS.hero, { pose: 'hurt' }).svg as unknown as ElementMock;
    const slimeHurt = renderArt(MONSTER_RECIPES['monster.slime'], PACKS.monsters, { pose: 'hurt' }).svg as unknown as ElementMock;
    const mouth = (svg: ElementMock) => group(svg, 'mouth').children.find((c) => c.tagName === 'ellipse')!;
    expect(mouth(heroHurt).attributes.rx).toBe(String(hero.mouthO!.primitives[0]!.rx));
    expect(mouth(slimeHurt).attributes.rx).toBe(String(monsters.mouthO!.primitives[0]!.rx));
    expect(mouth(heroHurt).attributes.rx).not.toBe(mouth(slimeHurt).attributes.rx);
  });

  it('renders every recipe and pose with role colours only (no hex, rgb or hsl)', () => {
    const all: [ArtRecipe, typeof PACKS.hero][] = [
      [HERO_RECIPE, PACKS.hero],
      ...Object.values(MONSTER_RECIPES).map((r) => [r, PACKS.monsters] as [ArtRecipe, typeof PACKS.hero]),
      ...Object.values(FRAME_RECIPES).map((r) => [r, PACKS.frames] as [ArtRecipe, typeof PACKS.hero]),
    ];
    for (const [recipe, parts] of all) {
      for (const pose of recipe.poses ? Object.keys(recipe.poses) : [undefined]) {
        const out = serialize(renderArt(recipe, parts, { pose }).svg as unknown as ElementMock);
        expect(out, `${recipe.id} ${pose}`).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i);
        expect(out).toContain('var(--r-');
      }
    }
  });

  it('refuses hero.accent outside the 共鳴武者 recipe', () => {
    const borrowed = { ...structuredClone(HERO_RECIPE), id: 'monster.slime' };
    expect(() => renderArt(borrowed, PACKS.hero)).toThrow(/hero.accent/);
    expect(() => renderArt(HERO_RECIPE, PACKS.hero)).not.toThrow();
  });

  it('idle loops add to the posed value, and still() returns to the key pose', () => {
    const fig = renderArt(MONSTER_RECIPES['monster.slime'], PACKS.monsters);
    const body = group(fig.svg as unknown as ElementMock, 'body');
    const key = body.attributes.transform;
    fig.tick(0.3);
    expect(body.attributes.transform).not.toBe(key);
    fig.still();
    expect(body.attributes.transform).toBe(key);
  });
});

describe('VS-05 board sizing', () => {
  it('draws fodder 96, boss 160 and the hero 112 css px tall', () => {
    for (const id of ['monster.slime', 'monster.bat', 'monster.rock'] as const) {
      const r = MONSTER_RECIPES[id];
      const box = figureBox(r);
      expect(box.bodyH, id).toBe(96);
      expect(box.k * r.size!.designBodyH!, id).toBeCloseTo(96);
      expect(box.svgH, id).toBeCloseTo((r.viewBox[3] * 96) / r.size!.designBodyH!);
    }
    const boss = figureBox(MONSTER_RECIPES['monster.guardian']);
    expect(boss.bodyH).toBe(160);
    expect(boss.k * 196).toBeCloseTo(160);
    const hero = figureBox(HERO_RECIPE);
    expect(hero.bodyH).toBe(112);
    expect(hero.svgH).toBeCloseTo((210 * 112) / 142);
    expect(hero.footX).toBeCloseTo((100 * 112) / 142);
    expect(hero.footY).toBeCloseTo((176 * 112) / 142);
    // One shared factor on short screens keeps the boss ~1.67× fodder.
    const s = 0.6;
    expect(figureBox(MONSTER_RECIPES['monster.guardian'], s).bodyH / figureBox(MONSTER_RECIPES['monster.slime'], s).bodyH).toBeCloseTo(160 / 96);
  });

  it('maps the slice cards to frames by the slice list, not the shipped type', () => {
    expect(CARD_FRAME).toEqual({ bo: 'attack', po: 'attack', he: 'attack', ge: 'attack', te: 'attack', mo: 'block', ke: 'block', le: 'skill' });
  });
});
