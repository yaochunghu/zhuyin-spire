import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import hashes from './partb-art-hashes.json';
import { PARTB_POTION_IDS, PARTB_RELIC_IDS, resolveArt, setShippedArtPolicy, type PartBRecipeId } from '../../src/ui/artLookup';
import { buildCodeArt } from '../../src/ui/codeArt';
import { refreshCodeArtEnemies, setCodeArtHost } from '../../src/ui/codeArtHost';
import { potionEmoji, potionFaceHtml, relicFaceHtml } from '../../src/ui/artView';

class ElementMock {
  localName = 'svg';
  attributes: Record<string, string> = {};
  constructor(public markup = '') {}
  setAttribute(name: string, value: string) { this.attributes[name] = value; }
}
afterEach(() => { vi.unstubAllGlobals(); setShippedArtPolicy('default'); setCodeArtHost(null); });

describe('Part B art', () => {
  it('ships exactly the manifest bytes with semantic roles and no scripts', () => {
    const files = ['relics', 'potions'].flatMap((dir) => readdirSync(`src/assets/art/code/${dir}`).map((name) => `src/assets/art/code/${dir}/${name}`));
    expect(files.sort()).toEqual(Object.keys(hashes).sort());
    expect(files).toHaveLength(42);
    for (const [path, hash] of Object.entries(hashes)) {
      const bytes = readFileSync(path);
      expect(createHash('sha256').update(bytes).digest('hex'), path).toBe(hash);
      expect(bytes.toString(), path).toMatch(/data-(?:fill|stroke)-role=/);
      expect(bytes.toString(), path).not.toMatch(/<script\b/i);
    }
  });

  it('resolves and draws every item in both themes while preserving default faces', () => {
    const doc = { documentElement: { dataset: { codeArtTheme: 'light' } }, importNode: (node: ElementMock) => node };
    vi.stubGlobal('document', doc);
    vi.stubGlobal('DOMParser', class { parseFromString(markup: string) { return { documentElement: new ElementMock(markup) }; } });
    for (const [kind, ids] of [['relic', PARTB_RELIC_IDS], ['potion', PARTB_POTION_IDS]] as const) for (const id of ids) {
      const recipe = `${kind}.${id}` as PartBRecipeId;
      expect(resolveArt({ kind, id }, 'shipped', { policy: 'code' })).toEqual({ source: 'svg', recipe });
      expect(resolveArt({ kind, id }, 'shipped', { policy: 'default' }).source).not.toBe('svg');
      for (const theme of ['light', 'dark']) {
        doc.documentElement.dataset.codeArtTheme = theme;
        const svg = buildCodeArt(recipe, {}) as unknown as ElementMock;
        expect(svg.markup).toBe(readFileSync(`src/assets/art/code/${kind}s/${id}_${theme}.svg`, 'utf8'));
        expect(svg.attributes).toMatchObject({ 'aria-hidden': 'true', focusable: 'false' });
      }
      setShippedArtPolicy('default');
      const fallback = kind === 'relic' ? relicFaceHtml(id, 'fallback') : potionEmoji(id);
      expect(fallback).not.toContain('data-code-art');
      if (kind === 'potion') expect(potionFaceHtml(id)).toBe(fallback);
      setShippedArtPolicy('code');
      expect(kind === 'relic' ? relicFaceHtml(id, 'fallback') : potionFaceHtml(id)).toContain(`data-code-art="${recipe}"`);
    }
    for (const id of ['shieldCharm', 'coinPouch', 'morningSpark', 'luckyDraw']) {
      expect(resolveArt({ kind: 'relic', id }, 'shipped', { policy: 'code' }).source).not.toBe('svg');
    }
  });

  it('refreshes item slots using the current theme', () => {
    const doc = { documentElement: { dataset: { codeArtTheme: 'light' } }, importNode: (node: ElementMock) => node };
    vi.stubGlobal('document', doc);
    vi.stubGlobal('DOMParser', class { parseFromString(markup: string) { return { documentElement: new ElementMock(markup) }; } });
    const slot = { dataset: { codeArt: 'potion.guardBubble' }, replaceChildren: vi.fn(), parentElement: null };
    const root = { querySelectorAll: vi.fn().mockReturnValue([slot]) };
    setCodeArtHost({ build: buildCodeArt });
    refreshCodeArtEnemies(root as unknown as ParentNode);
    doc.documentElement.dataset.codeArtTheme = 'dark';
    refreshCodeArtEnemies(root as unknown as ParentNode);
    expect(root.querySelectorAll.mock.calls[0][0]).toContain('[data-code-art^="potion."]');
    expect(slot.replaceChildren.mock.calls[1][0].markup).toBe(readFileSync('src/assets/art/code/potions/guardBubble_dark.svg', 'utf8'));
  });
});
