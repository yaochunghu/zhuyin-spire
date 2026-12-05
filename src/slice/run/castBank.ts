/**
 * G1 token bank for slice 注音 casts (VERTICAL_SLICE_SPEC G1): the correct
 * tokens plus distractors from the confusable table, at most two of them tone
 * marks. The shipped buildZhuyinTokenBank (src/game/casting/zhuyinProvider.ts)
 * draws non-tone distractors from the whole symbol pool; this one does not.
 *
 * Randomness comes only from the rng the caller passes (run.ts playCard hands
 * in the cast-stream rng), so a seed and its choices replay the same bank.
 */

/**
 * END_STATE.md confusable table. Same list as PAIRS in
 * src/debug/childModel.ts:818 (defined here: the slice never imports debug code).
 */
export const CONFUSABLE_PAIRS = [
  'ㄅㄆ', 'ㄉㄊ', 'ㄍㄎ', 'ㄋㄌ', 'ㄓㄗ', 'ㄔㄘ', 'ㄕㄙ', 'ㄣㄥ', 'ㄢㄤ', 'ㄛㄜ', 'ㄟㄝ', 'ㄧㄩ', 'ˊˇ',
] as const;

/** Every symbol in the confusable table, in table order. */
export const CONFUSABLE_SYMBOLS: readonly string[] = CONFUSABLE_PAIRS.flatMap((pair) => [...pair]);

export const MAX_TONE_DISTRACTORS = 2;

/** Same four marks as the shipped isTone (src/game/casting/zhuyinProvider.ts:223). */
export function isToneMark(symbol: string): boolean {
  return symbol === 'ˊ' || symbol === 'ˇ' || symbol === 'ˋ' || symbol === '˙';
}

/** The other symbol(s) a symbol is paired with in the confusable table. */
export function confusablePartners(symbol: string): string[] {
  return CONFUSABLE_PAIRS.filter((pair) => pair.includes(symbol)).flatMap((pair) => [...pair].filter((s) => s !== symbol));
}

function shuffle<T>(items: readonly T[], rng: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/**
 * The bank: `correct` plus up to `distractorCount` distractors, first from the
 * confusable partners of the correct tokens, then from the rest of the table.
 * A distractor never repeats a correct token or another distractor, and at
 * most two are tone marks. Tones sort last, as in the shipped bank.
 */
export function buildConfusableBank(correct: readonly string[], distractorCount: number, rng: () => number): string[] {
  const distractors: string[] = [];
  const take = (pool: readonly string[]): void => {
    for (const symbol of shuffle(pool, rng)) {
      if (distractors.length >= distractorCount) return;
      if (correct.includes(symbol) || distractors.includes(symbol)) continue;
      if (isToneMark(symbol) && distractors.filter(isToneMark).length >= MAX_TONE_DISTRACTORS) continue;
      distractors.push(symbol);
    }
  };
  take([...new Set(correct.flatMap(confusablePartners))]);
  take(CONFUSABLE_SYMBOLS);
  return shuffle([...correct, ...distractors], rng).sort((a, b) => Number(isToneMark(a)) - Number(isToneMark(b)));
}
