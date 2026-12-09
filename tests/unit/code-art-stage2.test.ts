import { afterEach, describe, expect, it } from 'vitest';
import { CARDS } from '../../src/data/cards';
import { tokenKind } from '../../src/slice/ui/castModel';
import { setShippedArtPolicy } from '../../src/ui/artLookup';
import { castTokenKind } from '../../src/ui/castTokenKind';
import { CODE_ART_RECIPES } from '../../src/ui/codeArt';
import { intentArtHtml, optionalCodeArt, stickerSymbols } from '../../src/ui/codeArtMarkup';

const ZHUYIN_ORDER = 'ㄅㄆㄇㄈㄉㄊㄋㄌㄍㄎㄏㄐㄑㄒㄓㄔㄕㄖㄗㄘㄙㄧㄨㄩㄚㄛㄜㄝㄞㄟㄠㄡㄢㄣㄤㄥㄦ';
const TONES = 'ˊˇˋ˙';

const OPTIONAL_IDS = [
  'chip.summon',
  'title.mark',
  'cast.token.initial',
  'cast.token.final',
  'cast.token.tone',
  'cast.choice',
  'campfire',
  'end.screen',
  'sticker.frame',
] as const;

const UI_RECIPE_IDS = [
  'node.fight',
  'node.rest',
  'node.boss',
  'chip.attack',
  'chip.block',
  'chip.heavy',
  'chip.multiHit',
  'frame.attack',
  'frame.block',
  'frame.skill',
  ...OPTIONAL_IDS,
] as const;

afterEach(() => setShippedArtPolicy('default'));

describe('code-art chrome', () => {
  it('classifies every Zhuyin and tone key like the slice', () => {
    for (const symbol of ZHUYIN_ORDER + TONES) {
      expect(castTokenKind(symbol), symbol).toBe(tokenKind(symbol));
    }
  });

  it('emits the extra slots only under the code policy', () => {
    for (const id of OPTIONAL_IDS) expect(optionalCodeArt(id, 'fallback')).toBe('fallback');
    expect(intentArtHtml('multi', '12')).toBe('<span class="intent-total">12</span>');

    setShippedArtPolicy('code');
    for (const id of OPTIONAL_IDS) {
      expect(optionalCodeArt(id, 'fallback')).toContain(`data-code-art="${id}"`);
    }
    expect(intentArtHtml('multi', '12')).toContain('data-code-art="chip.multiHit"');
  });

  it('picks distinct single-symbol deck cards in Zhuyin order, at most eight', () => {
    const symbolCards = Object.values(CARDS).filter(
      (card) => !card.cast && [...card.zhuyin].length === 1 && ZHUYIN_ORDER.includes(card.zhuyin),
    );
    const deck = [...symbolCards, ...symbolCards].reverse().map((card, i) => ({
      defId: card.id,
      uid: `d${i}`,
      upgradeLevel: 0 as const,
    }));
    const expected = [...new Set(symbolCards.map((card) => card.zhuyin))]
      .sort((a, b) => ZHUYIN_ORDER.indexOf(a) - ZHUYIN_ORDER.indexOf(b))
      .slice(0, 8);
    expect(stickerSymbols(deck)).toEqual(expected);
  });

  it('lists every UI recipe the host can draw', () => {
    for (const id of UI_RECIPE_IDS) expect(CODE_ART_RECIPES).toContain(id);
  });
});
