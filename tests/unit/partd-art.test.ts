import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import hashes from './partd-art-hashes.json';
import { RESONANCE_CARD_IDS, RESONANCE_CARDS } from '../../src/data/resonanceCards';
import { getCard } from '../../src/data/cards';
import { cardPictureFor, PARTD_PICTURE_IDS, resolveArt, setShippedArtPolicy, type PartDRecipeId } from '../../src/ui/artLookup';
import { buildCodeArt } from '../../src/ui/codeArt';
import { refreshCodeArtEnemies, setCodeArtHost } from '../../src/ui/codeArtHost';
import { cardFaceHtml } from '../../src/ui/cards';
import { castCuePictureHtml } from '../../src/ui/castView';

vi.mock('../../src/game/profiles', () => ({ getMathCastingPreferences: () => ({}) }));

class ElementMock {
  localName = 'svg';
  attributes: Record<string, string> = {};
  constructor(public markup = '') {}
  setAttribute(name: string, value: string) { this.attributes[name] = value; }
}
afterEach(() => { vi.unstubAllGlobals(); setShippedArtPolicy('default'); setCodeArtHost(null); });
const symbols = 'ㄅㄇㄆㄏㄍㄖㄎㄊㄌㄉㄋㄐㄑㄒㄓㄔㄗㄘㄙㄨㄩㄧㄚㄛㄜㄕㄈ';
const curses = { cu_silence: 'curse_01', cu_heavy_beat: 'curse_02', cu_stage_fright: 'curse_03' };
function mockDocument() {
  const doc = { documentElement: { dataset: { codeArtTheme: 'light' } }, importNode: (node: ElementMock) => node };
  vi.stubGlobal('document', doc);
  vi.stubGlobal('DOMParser', class { parseFromString(markup: string) { return { documentElement: new ElementMock(markup) }; } });
  return doc;
}
describe('Part D card art', () => {
  it('ships the exact manifest bytes with semantic roles and no scripts', () => {
    const files = readdirSync('src/assets/art/code/cards').map((name) => `src/assets/art/code/cards/${name}`);
    expect(files.sort()).toEqual(Object.keys(hashes).sort());
    expect(files).toHaveLength(60);
    for (const [path, hash] of Object.entries(hashes)) {
      const bytes = readFileSync(path);
      expect(createHash('sha256').update(bytes).digest('hex'), path).toBe(hash);
      expect(bytes.toString(), path).toMatch(/data-(?:fill|stroke)-role=/);
      expect(bytes.toString(), path).not.toMatch(/<script\b/i);
    }
  });
  it('maps only the resonance roster and curses and preserves default faces', () => {
    expect(RESONANCE_CARD_IDS).toHaveLength(75);
    const entries: [string, string][] = RESONANCE_CARD_IDS.map((id) => [id, `pict_${String(symbols.indexOf(RESONANCE_CARDS[id].zhuyin) + 1).padStart(2, '0')}`]);
    entries.push(...Object.entries(curses));
    for (const [id, picture] of entries) {
      expect(cardPictureFor(id), id).toBe(picture);
      expect(resolveArt({ kind: 'card', id }, 'shipped', { policy: 'code' })).toEqual({ source: 'svg', recipe: `card.${picture}` });
      expect(resolveArt({ kind: 'card', id }, 'shipped', { policy: 'default' }).source).not.toBe('svg');
      setShippedArtPolicy('default');
      expect(cardFaceHtml(getCard(id))).not.toContain('data-code-art="card.');
      setShippedArtPolicy('code');
      const codeFace = cardFaceHtml(getCard(id));
      expect(codeFace).toContain(`data-code-art="card.${picture}"`);
      expect(codeFace).toMatch(/<div class="card-art has-art">[\s\S]*<div class="card-art-spacer"[\s\S]*<div class="card-art-window">[\s\S]*<div class="card-art-frame">[\s\S]*code-art-card-picture[\s\S]*<div class="card-art-badge">/);
    }
    for (let i = 1; i <= 27; i++) {
      const id = `ab_m${String(i).padStart(3, '0')}`;
      expect(cardPictureFor(id)).toBeNull();
      setShippedArtPolicy('default');
      const face = cardFaceHtml(getCard(id));
      expect(face).not.toContain('data-code-art="card.');
      setShippedArtPolicy('code');
      expect(cardFaceHtml(getCard(id))).not.toContain('data-code-art="card.');
      // The existing code frame is policy-dependent; compare the painted art portion.
      expect(cardFaceHtml(getCard(id)).replace(/^.*?<div class="card-art has-art">/s, '<div class="card-art has-art">')).toBe(face.replace(/^.*?<div class="card-art has-art">/s, '<div class="card-art has-art">'));
    }
    for (const id of ['constructor', 'unknown']) expect(cardPictureFor(id)).toBeNull();
  });
  it('uses picture slots for matching cast cues and preserves emoji fallbacks', () => {
    const card = getCard(RESONANCE_CARD_IDS[0]);
    const cue = { text: card.cues![0].word, emoji: card.cues![0].emoji };
    setShippedArtPolicy('default');
    expect(castCuePictureHtml(card, cue)).toBe(cue.emoji);
    setShippedArtPolicy('code');
    const html = castCuePictureHtml(card, cue);
    expect(html).toContain(`data-code-art="card.${cardPictureFor(card.id)}"`);
    expect(castCuePictureHtml(card, { text: 'unmapped', emoji: '🌟' })).toBe('🌟');
    expect(castCuePictureHtml(getCard('ab_m001'), cue)).toBe(cue.emoji);
    // Both picture modes place the same cue in the existing frame; listenHard stays an ear.
    const source = readFileSync('src/ui/castView.ts', 'utf8');
    const branches = source.slice(source.indexOf("if (mode === 'recognize')"), source.indexOf('const practiceHud'));
    expect(branches.match(/<div class="cue-emoji">\$\{cueEmoji\}<\/div>/g)).toHaveLength(2);
    expect(branches).toContain('<div class="cue-emoji">👂</div>');
  });
  it('draws every picture in both themes and refreshes card slots', () => {
    const doc = mockDocument();
    for (const id of PARTD_PICTURE_IDS) for (const theme of ['light', 'dark']) {
      doc.documentElement.dataset.codeArtTheme = theme;
      const svg = buildCodeArt(`card.${id}` as PartDRecipeId, {}) as unknown as ElementMock;
      expect(svg.markup).toBe(readFileSync(`src/assets/art/code/cards/${id}_${theme}.svg`, 'utf8'));
      expect(svg.attributes).toMatchObject({ 'aria-hidden': 'true', focusable: 'false' });
    }
    const slot = { dataset: { codeArt: 'card.pict_01' }, replaceChildren: vi.fn(), parentElement: null };
    const root = { querySelectorAll: vi.fn().mockReturnValue([slot]) };
    setCodeArtHost({ build: buildCodeArt });
    doc.documentElement.dataset.codeArtTheme = 'light';
    refreshCodeArtEnemies(root as unknown as ParentNode);
    doc.documentElement.dataset.codeArtTheme = 'dark';
    refreshCodeArtEnemies(root as unknown as ParentNode);
    expect(root.querySelectorAll.mock.calls[0][0]).toContain('[data-code-art^="card."]');
    expect(slot.replaceChildren.mock.calls[1][0].markup).toBe(readFileSync('src/assets/art/code/cards/pict_01_dark.svg', 'utf8'));
  });
});
