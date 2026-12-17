import { generateMathQuestion } from '../../game/casting/math/generate';
import { ambientManaForMode } from '../../game/casting/zhuyinProvider';
import { speakableMathQuestion } from '../../game/casting/math/speech';
import type { CastingPrompt, CastingPromptContext } from '../../game/casting/types';
import { RYUU_CAST_CELLS } from './ryuuPool';

type Cell = typeof RYUU_CAST_CELLS[keyof typeof RYUU_CAST_CELLS];
export interface SliceMathItem { question: string; answer: number; operands: number[]; op: 'add' | 'sub' | 'count' | 'make10'; }

/** Enumerated grade-one tasks; the source family and tier stay those of the shipped provider. */
export function sliceMathItems(cell: Cell): SliceMathItem[] {
  const items: SliceMathItem[] = [];
  if (cell.family === 'count') {
    const lo = cell.tier === 1 ? 3 : 11, hi = cell.tier === 1 ? 10 : 20;
    for (let n = lo; n <= hi; n++) for (const icon of ['⭐', '🍎'])
      items.push({ question: `${icon.repeat(n)} 有幾個？`, answer: n, operands: [n], op: 'count' });
  } else if (cell.family === 'make10' && cell.tier === 1) {
    for (let n = 0; n <= 10; n++) {
      items.push({ question: `10 可以分成 ${n} 和幾？`, answer: 10 - n, operands: [10, n], op: 'make10' });
      items.push({ question: `${n} 和幾合起來是 10？`, answer: 10 - n, operands: [10, n], op: 'make10' });
    }
  } else if (cell.family === 'make10') {
    for (let n = 0; n <= 10; n++) for (const icon of ['⭐', '🍎'])
      items.push({ question: `${icon.repeat(n)} 有 ${n} 顆，還要幾顆才有 10 顆？`, answer: 10 - n, operands: [10, n], op: 'make10' });
  } else if (cell.family === 'add10') {
    for (let a = 0; a <= 10; a++) for (let b = 0; b + a <= 10; b++) {
      items.push({ question: `${a} + ${b} = ？`, answer: a + b, operands: [a, b], op: 'add' });
      if (b <= a) items.push({ question: `${a} - ${b} = ？`, answer: a - b, operands: [a, b], op: 'sub' });
    }
  } else {
    for (let a = 10; a <= 19; a++) for (let b = 0; b <= 9; b++) {
      if (a % 10 + b < 10) items.push({ question: `${a} + ${b} = ？`, answer: a + b, operands: [a, b], op: 'add' });
      if (b <= a % 10) items.push({ question: `${a} - ${b} = ？`, answer: a - b, operands: [a, b], op: 'sub' });
    }
  }
  return items;
}

/** Prefix a figure space to one-digit numbers: equal-length choices without leading zeroes. */
export function mathChoice(n: number): string { return String(n).padStart(2, '\u2007'); }

export function createSliceMathPrompt(cardId: keyof typeof RYUU_CAST_CELLS, context: CastingPromptContext): CastingPrompt {
  const cell = RYUU_CAST_CELLS[cardId];
  // Reuse the shipped family's generator for its cue metadata; enumerate the
  // stricter slice content separately so every allowed item can be audited.
  const generated = generateMathQuestion(cell.family, cell.tier, context.rng);
  const items = sliceMathItems(cell);
  const fallback = items[Math.floor(context.rng() * items.length)]!;
  const item = items.find(candidate => candidate.question === generated.question && candidate.answer === Number(generated.answer)) ?? fallback;
  const ceiling = cell.tier === 1 || cell.family === 'make10' ? 10 : 20;
  const numbers = item.answer === 0 ? [0, 1, 2] : item.answer === ceiling
    ? [ceiling, ceiling - 1, ceiling - 2] : [item.answer, item.answer + 1, item.answer - 1];
  for (let i = numbers.length - 1; i > 0; i--) {
    const j = Math.floor(context.rng() * (i + 1));
    [numbers[i], numbers[j]] = [numbers[j]!, numbers[i]!];
  }
  const answer = mathChoice(item.answer), choices = numbers.map(mathChoice);
  const id = `${cell.family}@${cell.tier}:${item.question}`;
  return { id: `math-${context.learner?.now ?? 0}:${id}`, contentId: `math:${id}`, gateId: 'math', inputMode: 'singleChoice', mode: 'recognize',
    ambientMana: ambientManaForMode('recognize'), speechFallback: false, lessonFamilyId: `${cell.family}@${cell.tier}`, adaptiveFamily: cell.family,
    tier: cell.tier, cue: { text: item.question, word: item.question, emoji: generated.emoji, speechText: speakableMathQuestion(item.question), spell: answer },
    focusGlyph: String(item.answer), answerTokens: [answer], correctSpell: answer, correctParts: [answer],
    choiceTokens: choices, symbolBank: [...choices], correctionText: `答案是 ${answer}`, createdAt: context.learner?.now ?? 0 };
}
