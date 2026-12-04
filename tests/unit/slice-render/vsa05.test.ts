import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { applyPose, createRig, loadRecipe } from '../../../src/slice/render';
import { createIntentChip, CHIP_KINDS } from '../../../src/slice/render/chips';
import { renderNodeIcon } from '../../../src/slice/ui/slots';
import fight from '../../../src/slice/render/recipes/node.fight.json';
import rest from '../../../src/slice/render/recipes/node.rest.json';
import boss from '../../../src/slice/render/recipes/node.boss.json';
import type { NodeKind, NodeState } from '../../../src/slice/ui/nodeState';

class ElementMock {
  attributes: Record<string, string> = {};
  children: ElementMock[] = [];
  dataset: Record<string, string> = {};
  textContent = '';
  classList = { add: (...names: string[]) => { this.attributes.class = [...(this.attributes.class?.split(' ') ?? []).filter(Boolean), ...names].join(' '); } };
  style = { setProperty: (k: string, v: string) => { this.attributes[k] = v; } };
  constructor(public tagName: string) {}
  setAttribute(k: string, v: string) {
    this.attributes[k] = v;
    if (k.startsWith('data-')) {
      const name = k.slice(5).replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());
      this.dataset[name] = v;
    }
  }
  append(...nodes: ElementMock[]) {
    for (const n of nodes) {
      this.children = this.children.filter((x) => x !== n);
      this.children.push(n);
    }
  }
  replaceChildren() { this.children = []; }
  remove() {}
}

beforeAll(() => {
  Object.assign(globalThis, {
    SVGElement: ElementMock,
    document: { createElementNS: (_: string, name: string) => new ElementMock(name) },
  });
});

const walk = (el: ElementMock): ElementMock[] => [el, ...el.children.flatMap(walk)];
const marks = (el: ElementMock) => walk(el).map((n) => n.attributes['data-mark']).filter(Boolean);
const KINDS: NodeKind[] = ['fight', 'rest', 'boss'];
const STATES: NodeState[] = ['done', 'current', 'next', 'locked', 'skipped'];
const STATE_MARK: Record<NodeState, string> = {
  done: 'check', current: 'ring', next: 'next', locked: 'lock', skipped: 'skip',
};

const ASSET_HASHES: Record<string, string> = {
  'layout.chip.json': '5bdadf4a5ebd8d74f7aeca61e6b29c6a93cb14337b2895b806bebf5128326fcc',
  'layout.node.json': '01647a41df88f13c4a2f6b788d4f1b2e4838c047e9c7d6d6e76d091cfd399234',
  'parts.json': '43f65c0b64ee4d14b56adc150ba75d0295765878118235ecfefa03373155db8d',
  'chip.attack.json': 'bada3cb482dce0fbbf443251da5346ecd755406bde25358514a15a5407b0a8cd',
  'chip.block.json': '99743dd8fbeff191b44ded882511c6a3a24c9a383b564ed50726d2881b1ef813',
  'chip.heavy.json': 'f59f454782c08ccafc6fb1df75e6afe118477aeb02d7567b6ca432f6d4b04815',
  'chip.multiHit.json': 'cb5a1d5cbdfbdfc48dfb21b5d1a530e8721b2e23c130c2bc84d2caea52588d35',
  'chip.summon.json': 'e08d44ba4ffde62bc37129843ff737d44113487093e2d2cfb3c25fe615c6f5a7',
  'node.fight.json': '8ea4d737fca3e60ba86f3541374fcc45dbf64ea9ee2059bccc710ac59417315f',
  'node.rest.json': '137c20e89f18a6c5d45fa55a6bc99685824fad507d04a80d8832592807c92d33',
  'node.boss.json': 'e4e071a35925e094c9ca48206e8388949b3c8991e237ccfa9a2b10d5d9e18a85',
};

describe('VS-A05 assets', () => {
  it('keeps the copied JSON at the QA sha256', () => {
    for (const [file, hash] of Object.entries(ASSET_HASHES)) {
      const body = readFileSync(`src/slice/render/recipes/${file}`);
      expect(createHash('sha256').update(body).digest('hex'), file).toBe(hash);
    }
  });

  it('uses only VS-A01 roles or the none paint keyword, and never hero.accent', () => {
    const files = readdirSync('src/slice/render/recipes').filter((f) =>
      /^(node|chip|layout\.(node|chip)|parts)/.test(f) && f.endsWith('.json'),
    );
    for (const file of files) {
      const text = readFileSync(`src/slice/render/recipes/${file}`, 'utf8');
      expect(text, file).not.toMatch(/hero\.accent/);
      expect(text, file).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    }
    for (const recipe of [fight, rest, boss]) expect(() => loadRecipe(recipe)).not.toThrow();
  });
});

describe('VS-A05 node matrix', () => {
  it('renders every kind × state, including 沒走, with colour-free marks', () => {
    for (const kind of KINDS) {
      for (const state of STATES) {
        const svg = renderNodeIcon(kind, state) as unknown as ElementMock;
        expect(svg.attributes.viewBox, `${kind} ${state}`).toBe('0 0 68 80');
        expect(svg.dataset.slot).toBe('node-icon');
        expect(svg.dataset.source).toBe('VS-A05');
        expect(svg.dataset.kind).toBe(kind);
        expect(svg.dataset.state).toBe(state);
        expect(svg.dataset.stub).toBeUndefined();
        expect(marks(svg), `${kind} ${state}`).toContain(STATE_MARK[state]);
        if (state === 'current') expect(marks(svg)).toEqual(expect.arrayContaining(['ring', 'pin']));
        if (state === 'skipped') expect(marks(svg)).not.toContain('lock');
        if (state === 'locked') expect(marks(svg)).toContain('lock');
        expect(svg.children.length).toBeGreaterThan(0);
      }
    }
  });

  it('applies the current pose scale and hides hidden nodes', () => {
    const next = applyPose(fight, 'next');
    const current = applyPose(fight, 'current');
    const shell = (r: typeof next) => r.root.children?.find((n) => n.id === 'shell');
    expect(shell(next)?.scale).toBeUndefined();
    expect(shell(current)?.scale).toBe(1.08);
    expect(current.root.children?.find((n) => n.id === 'ring')?.visible).toBe(true);
    const rig = createRig(current, { pencil: 'off' });
    const ids = walk(rig.svg as unknown as ElementMock).map((n) => n.dataset.node).filter(Boolean);
    expect(ids).toContain('ring');
    expect(ids).toContain('pin');
    expect(ids).not.toContain('lock');
    expect(ids).not.toContain('check');
  });
});

describe('VS-A05 chips', () => {
  it('registers every chip kind and never draws the N×M hint', () => {
    expect(CHIP_KINDS).toEqual(['attack', 'block', 'heavy', 'multiHit', 'summon']);
    const chip = createIntentChip('multiHit', { value: '12' });
    const nodes = walk(chip.svg as unknown as ElementMock);
    const texts = nodes.filter((n) => n.tagName === 'text');
    expect(texts.map((t) => t.textContent)).toEqual(['12']);
    expect(nodes.some((n) => /[×xX]/.test(n.textContent) && n.textContent !== '12')).toBe(false);
    const source = readFileSync('src/slice/render/chips.ts', 'utf8');
    expect(source).toMatch(/N×M hint is never added/);
    expect(source).not.toMatch(/slots\?\.hint/);
  });
});
