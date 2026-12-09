import { afterEach, describe, expect, it } from 'vitest';
import { CARDS } from '../../src/data/cards';
import { CHARACTERS } from '../../src/data/characters';
import { ENEMIES } from '../../src/data/enemies';
import { POTIONS } from '../../src/data/potions';
import { RELICS } from '../../src/data/relics';
import { ART_ASSETS } from '../../src/ui/assets';
import {
  getShippedArtPolicy,
  parseArtFlag,
  resolveArt,
  setShippedArtPolicy,
  type ArtRef,
} from '../../src/ui/artLookup';
import {
  codeArtSlotHtml,
  getCodeArtHost,
  hydrateCodeArt,
  setCodeArtHost,
} from '../../src/ui/codeArtHost';

afterEach(() => {
  setShippedArtPolicy('default');
  setCodeArtHost(null);
});

describe('shipped code art', () => {
  it('accepts only the case-sensitive flag value', () => {
    expect(parseArtFlag('?art=code')).toBe('code');
    expect(parseArtFlag('?art=code&slice=1')).toBe('code');
    for (const search of ['', '?art=', '?art=Code', '?art=code2', '?slice=1']) {
      expect(parseArtFlag(search)).toBe('default');
    }
  });

  it('switches only the shipped policy', () => {
    const refs: ArtRef[] = ['slimeWeak', 'bat', 'rock', 'boss1'].map((id) => ({ kind: 'enemy', id }));
    refs.push({ kind: 'hero', id: 'echoMage' });
    for (const ref of refs) {
      expect(resolveArt(ref, 'shipped', { policy: 'default' }).source).toBe('image');
      expect(resolveArt(ref, 'shipped', { policy: 'code' }).source).toBe('svg');
    }
    setShippedArtPolicy('code');
    expect(getShippedArtPolicy()).toBe('code');
    expect(resolveArt(refs[0]!, 'shipped').source).toBe('svg');
  });

  it('keeps each content item and asset on its own fallback', () => {
    const tables = { card: CARDS, enemy: ENEMIES, relic: RELICS, potion: POTIONS, hero: CHARACTERS };
    for (const [kind, table] of Object.entries(tables)) {
      for (const id of Object.keys(table)) {
        const ref = { kind, id } as ArtRef;
        const { source } = resolveArt(ref, 'shipped', { policy: 'code' });
        expect(['svg', 'image', 'emoji'], `${kind} ${id}`).toContain(source);
      }
    }
    for (const key of Object.keys(ART_ASSETS) as (keyof typeof ART_ASSETS)[]) {
      const { source } = resolveArt({ kind: 'asset', key }, 'shipped', { policy: 'code' });
      expect(source).toBe('image');
    }
    expect(resolveArt({ kind: 'enemy', id: 'ember' }, 'shipped', { policy: 'code' }).source).toBe('image');
    expect(resolveArt({ kind: 'enemy', id: 'unknown' }, 'shipped', { policy: 'code' })).toEqual({ source: 'none' });
  });

  it('hydrates only when the host supplies a drawing', () => {
    const svg = {} as SVGSVGElement;
    const slot = {
      dataset: { codeArt: 'monster.slime', codeArtReady: '' },
      children: 'fallback' as string | SVGSVGElement,
      replaceChildren(value: SVGSVGElement) { this.children = value; },
      closest() { return null; },
    };
    const root = { querySelectorAll: () => [slot] } as unknown as ParentNode;
    setCodeArtHost({ build: () => null });
    hydrateCodeArt(root);
    expect(slot.children).toBe('fallback');
    expect(slot.dataset.codeArtReady).toBe('');
    setCodeArtHost({ build: () => svg });
    hydrateCodeArt(root);
    expect(slot.children).toBe(svg);
    expect(slot.dataset.codeArtReady).toBe('1');
  });

  it('retains fallback markup without a host', () => {
    expect(codeArtSlotHtml('monster.slime', '<b>fallback</b>')).toContain('<b>fallback</b>');
    expect(getCodeArtHost()).toBeNull();
  });
});
