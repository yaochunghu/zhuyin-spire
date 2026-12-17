import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import hashes from './partc-hero-hashes.json';
import { buildCodeArt } from '../../src/ui/codeArt';
import { applyTheme } from '../../src/slice/render/theme';
import { heroRestingCodePose } from '../../src/ui/damageStage';
import { heroPoseForCardType } from '../../src/ui/heroPose';
import { heroPoseForFx } from '../../src/ui/cardFx';
import { resolveArt } from '../../src/ui/artLookup';
import { refreshCodeArtEnemies, setCodeArtHost, setHeroCodeArtPose } from '../../src/ui/codeArtHost';

class ElementMock {
  attributes: Record<string, string> = {};
  children: ElementMock[] = [];
  dataset: Record<string, string> = {};
  textContent = '';
  classList = { add: (..._names: string[]) => {} };
  style = { setProperty: (_k: string, _v: string) => {} };
  constructor(public tagName: string) {}
  setAttribute(k: string, v: string) { this.attributes[k] = String(v); }
  getAttribute(k: string) { return this.attributes[k] ?? null; }
  append(...nodes: ElementMock[]) { this.children.push(...nodes); }
  replaceChildren(...nodes: ElementMock[]) { this.children = nodes; }
  remove() {}
}
const walk = (el: ElementMock): ElementMock[] => [el, ...el.children.flatMap(walk)];
const poses = ['idle', 'attack', 'hurt', 'faint', 'defend', 'cast', 'scuffed', 'beaten'] as const;
beforeAll(() => {
  Object.assign(globalThis, {
    document: { createElementNS: (_: string, name: string) => new ElementMock(name), documentElement: new ElementMock('html') },
    matchMedia: () => ({ matches: true }),
  });
});
describe('Part C hero', () => {
  it('preserves the shipped inputs and frozen slice hashes', () => {
    const frozen = {
      'src/slice/render/recipes/a03/hero.rurik.json': 'c436b19c265f6d8811a77706c3fd041efb4605b07d8531cf238d4a130dcc5ae6',
      'src/slice/render/recipes/a03/parts.json': 'e47007d7e0a6d903112fbf902d843de87598cf0ee5b51e9dafe1d8c167fb5bab',
      'src/slice/render/recipes/a03/layout.json': '53aedc5b366d04aae92b2f1644da1613cd129ac04e276252796d864c725539fe',
    };
    for (const [file, hash] of Object.entries({ ...hashes, ...frozen })) {
      const bytes = readFileSync(file);
      expect(createHash('sha256').update(bytes).digest('hex'), file).toBe(hash);
      expect(bytes.toString().toLowerCase()).not.toContain('<script');
    }
    const rig = JSON.parse(readFileSync(Object.keys(hashes)[0]!, 'utf8'));
    for (const pose of poses) expect(rig.poses).toHaveProperty(pose);
  });
  it('renders each pose in both themes with pose-specific parts', () => {
    for (const theme of ['light', 'dark'] as const) {
      applyTheme(document.documentElement, theme);
      for (const pose of poses) {
        const svg = buildCodeArt('hero.rurik', { pose }) as unknown as ElementMock;
        expect(svg.dataset.pose).toBe(pose);
        expect(svg.attributes['aria-hidden']).toBe('true');
        const ids = walk(svg).map((node) => node.dataset.node);
        for (const id of ['defendBubbleBack', 'defendBubbleFront']) expect(ids.includes(id)).toBe(pose === 'defend');
        expect(ids.includes('castOrb')).toBe(pose === 'cast');
        expect(ids.includes('hairStrand')).toBe(pose === 'scuffed' || pose === 'beaten');
      }
    }
  });
  it('maps HP and card effects to poses and leaves default art painted', () => {
    expect([67, 66, 34, 33, 1, 0].map((hp) => heroRestingCodePose(hp, 100))).toEqual(['idle', 'scuffed', 'scuffed', 'beaten', 'beaten', 'faint']);
    expect(['attack', 'block', 'skill'].map((type) => heroPoseForCardType(type as 'attack' | 'block' | 'skill'))).toEqual(['attack', 'defend', 'cast']);
    expect(heroPoseForFx({ type: 'playerStrike' } as Parameters<typeof heroPoseForFx>[0])).toBe('attack');
    expect(heroPoseForFx({ type: 'playerBlock' } as Parameters<typeof heroPoseForFx>[0])).toBe('defend');
    expect(heroPoseForFx({ type: 'playerPower' } as Parameters<typeof heroPoseForFx>[0])).toBe('cast');
    expect(resolveArt({ kind: 'hero', id: 'echoMage' }, 'shipped', { policy: 'default' }).source).not.toBe('svg');
  });
  it('redraws the current hero pose on theme refresh', () => {
    const slot = new ElementMock('span');
    slot.dataset.codeArt = 'hero.rurik';
    const build = vi.fn(() => new ElementMock('svg') as unknown as SVGSVGElement);
    setCodeArtHost({ build });
    setHeroCodeArtPose(slot as unknown as HTMLElement, 'defend');
    refreshCodeArtEnemies({ querySelectorAll: () => [slot] } as unknown as ParentNode);
    expect(build).toHaveBeenLastCalledWith('hero.rurik', expect.objectContaining({ pose: 'defend' }));
    setCodeArtHost(null);
  });
});
