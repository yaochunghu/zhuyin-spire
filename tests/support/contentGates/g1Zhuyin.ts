import type { Violation } from './index';

export interface PromptRecord {
  item: string;
  symbol: string;
  wordInSymbolFamily: boolean;
  word: string;
  emoji: string;
  spell: string;
  answerTokens: string[];
  bank: string[];
}

export interface CoverageRecord {
  symbol: string;
  variants: number;
  spellings: number;
  minVariants: number;
  minSpellings: number;
}

const TONES = new Set(['ˊ', 'ˇ', 'ˋ', '˙']);

/** Check real prompt syllables and banks so malformed casts fail before playtests. */
export function checkG1(
  prompts: PromptRecord[],
  coverage: CoverageRecord[],
  confusableSymbols: readonly string[],
): Violation[] {
  const violations: Violation[] = [];
  const confusableSet = new Set(confusableSymbols);

  for (const prompt of prompts) {
    const syllable = prompt.spell.replace(/^˙/u, '');
    const item = prompt.item || `${prompt.symbol} ${JSON.stringify(prompt.word)} [${prompt.spell}]`;
    if (!prompt.wordInSymbolFamily || !syllable.startsWith(prompt.symbol)) {
      violations.push({
        gate: 'G1',
        item,
        rule: 'symbol family and first syllable',
        detail: 'cue word must be in the symbol family and spell must begin with its symbol',
      });
    }

    if (prompt.answerTokens.join('') !== prompt.spell) {
      violations.push({
        gate: 'G1',
        item,
        rule: 'complete first syllable including tone',
        detail: `answer tokens join to ${JSON.stringify(prompt.answerTokens.join(''))}`,
      });
    }

    if (new Set(prompt.bank).size !== prompt.bank.length) {
      violations.push({
        gate: 'G1',
        item,
        rule: 'bank has no duplicates',
        detail: `bank=${JSON.stringify(prompt.bank)}`,
      });
    }

    const answers = new Set(prompt.answerTokens);
    const distractors = prompt.bank.filter((token) => !answers.has(token));
    const outside = distractors.filter((token) => !confusableSet.has(token));
    if (outside.length) {
      violations.push({
        gate: 'G1',
        item,
        rule: 'confusable distractors',
        detail: `outside table: ${outside.join('')}`,
      });
    }

    const toneCount = distractors.filter((token) => TONES.has(token)).length;
    if (toneCount > 2) {
      violations.push({
        gate: 'G1',
        item,
        rule: 'at most two tone distractors',
        detail: `found ${toneCount}`,
      });
    }
  }

  for (const row of coverage) {
    if (row.variants < row.minVariants) {
      violations.push({
        gate: 'G1',
        item: row.symbol,
        rule: 'prompt variant coverage floor',
        detail: `${row.variants} variants; need ${row.minVariants}`,
      });
    }
    if (row.spellings < row.minSpellings) {
      violations.push({
        gate: 'G1',
        item: row.symbol,
        rule: 'distinct spelling coverage floor',
        detail: `${row.spellings} spellings; need ${row.minSpellings}`,
      });
    }
  }

  return violations;
}
