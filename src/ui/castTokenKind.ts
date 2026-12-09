/**
 * Which kind of cast key a 注音 symbol is: 聲母 (initial), 韻母 (final) or a
 * tone mark. The shipped bundle cannot import the slice's own table
 * (`tokenKind` in `src/slice/ui/castModel.ts`), so this copy is checked
 * against it by `tests/unit/code-art-stage2.test.ts`.
 */

const INITIALS = new Set('ㄅㄆㄇㄈㄉㄊㄋㄌㄍㄎㄏㄐㄑㄒㄓㄔㄕㄖㄗㄘㄙ');
const TONE_MARKS = new Set('ˊˇˋ˙');

export type CastTokenKind = 'initial' | 'final' | 'tone';

export function castTokenKind(symbol: string): CastTokenKind {
  if (TONE_MARKS.has(symbol)) return 'tone';
  return INITIALS.has(symbol) ? 'initial' : 'final';
}
