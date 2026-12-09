/**
 * Shipped-side helpers for the `?art=code` slots. They live in the main bundle,
 * so they import no slice code: they only decide whether a slot is emitted and
 * what it holds until the drawing arrives.
 */
import { getCard } from '../data/cards';
import type { IntentKind } from '../data/enemies';
import type { DeckCard } from '../game/cardInstances';
import { resolveArt, type UiArtId } from './artLookup';
import { codeArtSlotHtml, type CodeArtSlotOptions } from './codeArtHost';

/** Same pairing as `KIND_TO_CHIP` in the slice's battleModel. */
const CHIP_BY_INTENT: Record<IntentKind, UiArtId> = {
  attack: 'chip.attack',
  heavy: 'chip.heavy',
  multi: 'chip.multiHit',
  block: 'chip.block',
};

const BOPOMOFO_ORDER = 'ㄅㄆㄇㄈㄉㄊㄋㄌㄍㄎㄏㄐㄑㄒㄓㄔㄕㄖㄗㄘㄙㄧㄨㄩㄚㄛㄜㄝㄞㄟㄠㄡㄢㄣㄤㄥㄦ';
const MAX_STICKERS = 8;

/** A drawing slot when the flag is on; the plain `fallbackHtml` when it is off. */
export function optionalCodeArt(
  id: UiArtId,
  fallbackHtml: string,
  options: CodeArtSlotOptions = {},
): string {
  const art = resolveArt({ kind: 'ui', id }, 'shipped');
  if (art.source !== 'svg') return fallbackHtml;
  return codeArtSlotHtml(art.recipe, fallbackHtml, options);
}

/**
 * The end screen art (hero, message plate and sticker row), or '' when the flag
 * is off. `fallbackHtml` is the shipped emoji and message, which the drawing
 * replaces (the message is drawn on the plate, so it is not shown twice).
 */
export function endingArtHtml(
  won: boolean,
  message: string,
  fallbackHtml: string,
  deck: readonly DeckCard[],
): string {
  const art = resolveArt({ kind: 'ui', id: 'end.screen' }, 'shipped');
  if (art.source !== 'svg') return '';
  const ending = codeArtSlotHtml(art.recipe, fallbackHtml, {
    className: 'code-art-ending',
    value: message,
    variant: won ? 'win' : 'faint',
  });
  return ending + stickerRowHtml(deck);
}

/**
 * The enemy's intent number as a chip. The number is the shipped total label
 * (never an N×M hint). Flag off, this is the shipped `intent-total` span.
 */
export function intentArtHtml(kind: IntentKind, total: string, isNext = false): string {
  const fallback = `<span class="intent-total${isNext ? ' intent-next-total' : ''}">${total}</span>`;
  return optionalCodeArt(CHIP_BY_INTENT[kind], fallback, { className: 'code-art-chip', value: total });
}

function stickerRowHtml(deck: readonly DeckCard[]): string {
  const symbols = stickerSymbols(deck);
  if (symbols.length === 0) return '';
  const stickers = symbols.map((symbol) =>
    optionalCodeArt('sticker.frame', `<span>${symbol}</span>`, {
      className: 'code-art-sticker',
      value: symbol,
    }),
  );
  return `<div class="code-art-stickers" aria-hidden="true">${stickers.join('')}</div>`;
}

function isSingleSymbol(zhuyin: string): boolean {
  return [...zhuyin].length === 1 && BOPOMOFO_ORDER.includes(zhuyin);
}

/**
 * Stickers for the end screen. The shipped run does not record which sounds
 * were answered, so these are the distinct single-symbol 注音 cards in the
 * final deck, in 注音 order (math cards have a cast gate and are skipped).
 */
export function stickerSymbols(deck: readonly DeckCard[]): string[] {
  const symbols = new Set<string>();
  for (const card of deck) {
    const def = getCard(card.defId);
    if (def.cast) continue;
    if (isSingleSymbol(def.zhuyin)) symbols.add(def.zhuyin);
  }
  const ordered = [...symbols].sort((a, b) => BOPOMOFO_ORDER.indexOf(a) - BOPOMOFO_ORDER.indexOf(b));
  return ordered.slice(0, MAX_STICKERS);
}
