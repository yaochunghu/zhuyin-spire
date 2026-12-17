import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import hashes from './parta-art-hashes.json';
import { resolveArt, setShippedArtPolicy } from '../../src/ui/artLookup';
import { act1EnemySvg, buildCodeArt } from '../../src/ui/codeArt';
import { optionalCodeArt } from '../../src/ui/codeArtMarkup';

class ElementMock {
  localName = 'svg';
  attributes: Record<string, string> = {};
  children: ElementMock[] = [];
  textContent = '';
  constructor(public markup = '') {}
  setAttribute(name: string, value: string) { this.attributes[name] = value; }
  append(child: ElementMock) { this.children.push(child); }
}

afterEach(() => { vi.unstubAllGlobals(); setShippedArtPolicy('default'); });

describe('Part A art', () => {
  it('preserves all manifest bytes and semantic roles without scripts or baked text', () => {
    expect(Object.keys(hashes)).toHaveLength(22);
    for (const [path, hash] of Object.entries(hashes)) {
      const bytes = readFileSync(path);
      expect(createHash('sha256').update(bytes).digest('hex'), path).toBe(hash);
      expect(bytes.toString(), path).toMatch(/data-(?:fill|stroke)-role=/);
      expect(bytes.toString(), path).not.toMatch(/<(?:script|text)\b/i);
    }
  });

  it('selects and renders every enemy pose and theme with default fallbacks', () => {
    const doc = { documentElement: { dataset: { codeArtTheme: 'light' } }, importNode: (node: ElementMock) => node };
    vi.stubGlobal('document', doc);
    vi.stubGlobal('DOMParser', class { parseFromString(markup: string) { return { documentElement: new ElementMock(markup) }; } });
    for (const id of ['slimeWeak', 'rock', 'boss1']) {
      expect(resolveArt({ kind: 'enemy', id }, 'shipped', { policy: 'code' })).toEqual({ source: 'svg', recipe: `enemy.act1.${id}` });
      expect(resolveArt({ kind: 'enemy', id }, 'shipped', { policy: 'default' }).source).not.toBe('svg');
      for (const theme of ['light', 'dark'] as const) for (const pose of ['idle', 'hurt', 'defeated', ...(id === 'boss1' ? ['bigHit' as const] : [])] as const) {
        doc.documentElement.dataset.codeArtTheme = theme;
        const expected = readFileSync(`src/assets/art/code/enemies/act1/${id}_${pose}_${theme}.svg`, 'utf8');
        expect(act1EnemySvg(id, pose, theme)).toBe(expected);
        expect((buildCodeArt(`enemy.act1.${id}` as 'enemy.act1.boss1', { pose }) as unknown as ElementMock).markup).toBe(expected);
      }
    }
  });

  it('renders the themed campfire and places the live heal in its pill', () => {
    const doc = { documentElement: { dataset: { codeArtTheme: 'light' } }, importNode: (node: ElementMock) => node, createElementNS: () => new ElementMock() };
    vi.stubGlobal('document', doc);
    vi.stubGlobal('DOMParser', class { parseFromString(markup: string) { return { documentElement: new ElementMock(markup) }; } });
    for (const theme of ['light', 'dark']) {
      doc.documentElement.dataset.codeArtTheme = theme;
      const svg = buildCodeArt('campfire', { value: '+16' }) as unknown as ElementMock;
      expect(svg.markup).toBe(readFileSync(`src/assets/art/code/rest/campfire_${theme}.svg`, 'utf8'));
      expect(svg.markup).toContain('viewBox="0 0 320 300"');
      expect(svg.markup).not.toMatch(/campHill|data-fill-role="act\.garden"/);
      expect(svg.children[0]?.attributes).toMatchObject({ x: '160', y: '48' });
      expect(svg.children[0]?.textContent).toBe('+16');
    }
    expect(optionalCodeArt('campfire', '🔥', { value: '+16' })).toBe('🔥');
  });
});
