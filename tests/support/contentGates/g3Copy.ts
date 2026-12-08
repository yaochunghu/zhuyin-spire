import type { Violation } from './index';

export interface CardCopy {
  id: string;
  face: string;
  description: string;
  voice: string;
}

export interface G3Input {
  cards: CardCopy[];
  strings: Record<string, string>;
  stickerLiterals: Record<string, { actual: string; expected: string }>;
  composedPraise: Record<string, { actual: string; expected: string }>;
}

/** Keep displayed card copy and teacher audio aligned, and freeze child copy. */
export function checkG3(input: G3Input): Violation[] {
  const violations: Violation[] = [];
  for (const card of input.cards) {
    if (card.face !== card.description || card.voice !== card.description) {
      violations.push({
        gate: 'G3',
        item: card.id,
        rule: 'card face equals description equals teacher clip',
        detail: [
          `face=${JSON.stringify(card.face)}`,
          `description=${JSON.stringify(card.description)}`,
          `voice=${JSON.stringify(card.voice)}`,
        ].join(' '),
      });
    }
  }

  for (const [item, text] of Object.entries(input.strings)) {
    const match = text.match(/[āáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ]|\b[a-z]+\b/iu);
    if (match) {
      violations.push({
        gate: 'G3',
        item,
        rule: 'no pinyin in kid-facing copy',
        detail: `string=${JSON.stringify(text)} matched=${JSON.stringify(match[0])}`,
      });
    }
  }

  for (const [item, copy] of Object.entries(input.stickerLiterals)) {
    if (copy.actual !== copy.expected) {
      violations.push({
        gate: 'G3',
        item,
        rule: 'golden sticker literal',
        detail: `expected=${JSON.stringify(copy.expected)} actual=${JSON.stringify(copy.actual)}`,
      });
    }
  }

  for (const [item, copy] of Object.entries(input.composedPraise)) {
    if (copy.actual !== copy.expected) {
      violations.push({
        gate: 'G3',
        item,
        rule: 'composed praise literal',
        detail: `expected=${JSON.stringify(copy.expected)} actual=${JSON.stringify(copy.actual)}`,
      });
    }
  }

  return violations;
}
