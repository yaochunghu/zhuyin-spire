import { describe, expect, it } from 'vitest';
import { getCard } from '../../../src/data/cards';
import * as run from '../../../src/slice/run/run';
import {
  buildConfusableBank, CONFUSABLE_PAIRS, CONFUSABLE_SYMBOLS, confusablePartners, isToneMark, MAX_TONE_DISTRACTORS,
} from '../../../src/slice/run/castBank';
import { loadSliceRun, saveSliceRun } from '../../../src/slice/run/save';

const SLICE_CARDS = ['bo', 'po', 'mo', 'he', 'ge', 'ke', 'te', 'le'] as const;

function fight(seed: number): run.SliceRun {
  const s = run.createSliceRun(seed);
  run.startRun(s);
  run.chooseNode(s, 'slimePair');
  return s;
}

/** A fight the cards cannot end, so every symbol gets played. */
function longFight(seed: number): run.SliceRun {
  const s = fight(seed);
  for (const e of s.combat!.enemies) e.hp = e.maxHp = 999;
  return s;
}

/** Put `defId` in hand slot 0 with energy to spare, then play it. */
function playAs(s: run.SliceRun, defId: string) {
  const c = s.combat!;
  c.energy = 9;
  if (!c.hand.length) c.hand.push(c.drawPile.shift() ?? c.discardPile.shift()!);
  const card = c.hand[0]!;
  card.defId = defId;
  return run.playCard(s, card.uid);
}

/** Distractors = bank minus one copy of each correct token. */
function distractorsOf(bank: string[], correct: string[]): string[] {
  const rest = [...bank];
  for (const t of correct) rest.splice(rest.indexOf(t), 1);
  return rest;
}

function memory() {
  let raw = '';
  return { getItem: () => raw, setItem: (_k: string, v: string) => { raw = v; } };
}

describe('VS-06 G1 bank (castBank.ts)', () => {
  it('uses the END_STATE confusable table (same as childModel PAIRS) with ˊ/ˇ the only tones', () => {
    expect(CONFUSABLE_PAIRS).toEqual(['ㄅㄆ', 'ㄉㄊ', 'ㄍㄎ', 'ㄋㄌ', 'ㄓㄗ', 'ㄔㄘ', 'ㄕㄙ', 'ㄣㄥ', 'ㄢㄤ', 'ㄛㄜ', 'ㄟㄝ', 'ㄧㄩ', 'ˊˇ']);
    expect(CONFUSABLE_SYMBOLS).toHaveLength(26);
    expect(CONFUSABLE_SYMBOLS.filter(isToneMark)).toEqual(['ˊ', 'ˇ']);
    expect(confusablePartners('ㄅ')).toEqual(['ㄆ']);
    expect(confusablePartners('ˇ')).toEqual(['ˊ']);
    expect(confusablePartners('ㄏ')).toEqual([]);
    expect(MAX_TONE_DISTRACTORS).toBe(2);
  });

  it('picks confusable partners first, then other table symbols; never repeats; tones last', () => {
    let seed = 1;
    const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 300; i++) {
      const correct = [['ㄅ', 'ㄛ', 'ˊ'], ['ㄏ', 'ㄜ', 'ˊ'], ['ㄍ', 'ㄜ', 'ˋ'], ['˙', 'ㄌ', 'ㄜ'], ['ㄊ', 'ㄜ', 'ˋ'], ['ㄇ', 'ㄚ']][i % 6]!;
      for (const count of [2, 3, 4]) {
        const bank = buildConfusableBank(correct, count, rng);
        const d = distractorsOf(bank, correct);
        expect(d).toHaveLength(count);
        expect(new Set(bank).size).toBe(bank.length);
        for (const t of d) expect(CONFUSABLE_SYMBOLS).toContain(t);
        expect(d.filter(isToneMark).length).toBeLessThanOrEqual(2);
        const partners = [...new Set(correct.flatMap(confusablePartners))].filter((p) => !correct.includes(p));
        // Partners fill the bank before anything else does.
        for (const p of partners.slice(0, count)) if (partners.length <= count) expect(d).toContain(p);
        if (partners.length >= count) expect(d.every((x) => partners.includes(x))).toBe(true);
        const firstTone = bank.findIndex(isToneMark);
        if (firstTone >= 0) expect(bank.slice(firstTone).every(isToneMark)).toBe(true);
      }
    }
  });

  it('is deterministic for a given rng stream', () => {
    const stream = (seed: number) => {
      let n = seed;
      return () => ((n = (n * 48271) % 2147483647) / 2147483647);
    };
    expect(buildConfusableBank(['ㄅ', 'ㄛ', 'ˋ'], 4, stream(9))).toEqual(buildConfusableBank(['ㄅ', 'ㄛ', 'ˋ'], 4, stream(9)));
  });
});

describe('VS-06 G1 in run.ts playCard', () => {
  it('every slice symbol over many seeds: correct tokens present, distractors in the table, ≤ 2 tones', () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 60; seed++) {
      const s = longFight(seed);
      for (const id of SLICE_CARDS) {
        const prompt = playAs(s, id);
        seen.add(id);
        expect(prompt.gateId).toBe('zhuyin');
        expect(prompt.choiceTokens).toEqual(prompt.symbolBank);
        for (const t of prompt.answerTokens) expect(prompt.choiceTokens, `${id} ${prompt.correctSpell}`).toContain(t);
        const d = distractorsOf(prompt.choiceTokens, prompt.answerTokens);
        expect(d).toHaveLength(s.preferences.distractorCount);
        for (const t of d) expect(CONFUSABLE_SYMBOLS, `${id} ${prompt.correctSpell}: ${t}`).toContain(t);
        expect(d.filter(isToneMark).length).toBeLessThanOrEqual(2);
        for (const t of d) expect(prompt.answerTokens).not.toContain(t);
        expect(prompt.choiceTokens.length).toBe(prompt.answerTokens.length + d.length);
        run.answerCast(s, prompt.answerTokens);
      }
    }
    expect([...seen].sort()).toEqual([...SLICE_CARDS].sort());
  });

  it('is deterministic per seed, and after save and a fresh load (AC3)', () => {
    const banks = (s: run.SliceRun) => SLICE_CARDS.map((id) => {
      const p = playAs(s, id);
      run.answerCast(s, p.answerTokens);
      return p.choiceTokens.join('');
    });
    expect(banks(longFight(5))).toEqual(banks(longFight(5)));
    // A fresh boot restarts the fight from its snapshot: same prompts as a new fight.
    const storage = memory();
    expect(saveSliceRun(fight(11), storage)).toBe(true);
    const b = loadSliceRun(storage)!;
    for (const e of b.combat!.enemies) e.hp = e.maxHp = 999;
    expect(banks(b)).toEqual(banks(longFight(11)));
  });
});

describe('VS-06 AC5 cast rules', () => {
  it('every card play asks a cast: playCard always sets run.prompt and holds the card', () => {
    for (const seed of [1, 2, 3]) {
      const s = longFight(seed);
      for (const id of SLICE_CARDS) {
        const prompt = playAs(s, id);
        const uid = s.combat!.pending!.uid;
        expect(s.prompt).toBe(prompt);
        expect(s.combat!.pending?.defId).toBe(id);
        expect(s.combat!.hand.some((x) => x.uid === uid)).toBe(false);
        expect(() => run.endTurn(s)).toThrow();
        expect(() => run.playCard(s, s.combat!.hand[0]?.uid ?? 'c1')).toThrow();
        run.answerCast(s, prompt.answerTokens);
      }
    }
  });

  it('a wrong 注音 answer fizzles: card to discard, energy spent, no retry', () => {
    for (const seed of [1, 4, 9]) {
      const s = fight(seed);
      for (let i = 0; i < 3 && s.phase === 'fight'; i++) {
        const c = s.combat!;
        const card = c.hand.find((x) => x.defId === 'bo')!;
        const energy = c.energy;
        const prompt = run.playCard(s, card.uid);
        expect(c.energy).toBe(energy - getCard('bo').cost);
        const outcome = run.answerCastOutcome(s, prompt.answerTokens.slice().reverse().concat('x'));
        expect(outcome).toBe('fizzle');
        expect(s.prompt).toBeNull();
        expect(c.pending).toBeNull();
        expect(c.hand.some((x) => x.uid === card.uid)).toBe(false);
        expect(c.discardPile.some((x) => x.uid === card.uid)).toBe(true);
        expect(c.energy).toBe(energy - getCard('bo').cost);
        expect(c.mathRetryUsed).toBe(false);
        expect(c.enemies.every((e) => e.hp === e.maxHp)).toBe(true);
        run.endTurn(s);
      }
    }
  });

  it('a right answer succeeds; answerCast stays the boolean form', () => {
    const s = fight(3);
    const card = s.combat!.hand.find((x) => x.defId === 'bo')!;
    const prompt = run.playCard(s, card.uid);
    expect(run.answerCastOutcome(s, prompt.answerTokens)).toBe('success');
    const t = fight(3);
    const p2 = run.playCard(t, card.uid);
    expect(run.answerCast(t, p2.answerTokens)).toBe(true);
    expect(t).toEqual(s);
  });

  it('注音 never takes the 再算一次 branch, even with retry unused and no hint', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const s = fight(seed);
      const c = s.combat!;
      const card = c.hand.find((x) => c.energy >= 1 && ['bo', 'mo'].includes(x.defId));
      if (!card) continue;
      run.playCard(s, card.uid);
      expect(run.answerCastOutcome(s, ['ㄆ'])).toBe('fizzle');
      expect(c.mathRetryUsed).toBe(false);
    }
  });
});

describe('VS-06 再算一次 hook (math only, as shipped state.ts:1318-1340)', () => {
  function mathPrompt(s: run.SliceRun) {
    const c = s.combat!;
    c.energy = 9;
    const card = c.hand.find((x) => x.defId === 'bo')!;
    const zh = run.playCard(s, card.uid);
    s.prompt = {
      ...zh, gateId: 'math', inputMode: 'singleChoice', answerTokens: ['5'], choiceTokens: ['3', '5', '7'],
      symbolBank: ['3', '5', '7'], correctParts: ['5'], correctSpell: '5', correctionText: '5',
    };
    return card;
  }

  it('first wrong math answer → retry (same prompt, retry: true, nothing spent); second wrong → fizzle', () => {
    const s = fight(1);
    const card = mathPrompt(s);
    const c = s.combat!;
    const energy = c.energy;
    const id = s.prompt!.id;
    expect(run.answerCastOutcome(s, ['3'])).toBe('retry');
    expect(c.mathRetryUsed).toBe(true);
    expect(s.prompt?.id).toBe(id);
    expect(s.prompt?.retry).toBe(true);
    expect(c.pending?.uid).toBe(card.uid);
    expect(c.energy).toBe(energy);
    expect(c.discardPile.some((x) => x.uid === card.uid)).toBe(false);
    expect(run.answerCastOutcome(s, ['7'])).toBe('fizzle');
    expect(s.prompt).toBeNull();
    expect(c.discardPile.some((x) => x.uid === card.uid)).toBe(true);
  });

  it('one per fight: the next math miss fizzles; a new fight resets it', () => {
    const s = fight(1);
    mathPrompt(s);
    expect(run.answerCastOutcome(s, ['3'])).toBe('retry');
    expect(run.answerCastOutcome(s, ['5'])).toBe('success');
    mathPrompt(s);
    expect(run.answerCastOutcome(s, ['3'])).toBe('fizzle');
    const restarted = run.restartFight(s);
    expect(restarted.combat!.mathRetryUsed).toBe(false);
    mathPrompt(restarted);
    expect(run.answerCastOutcome(restarted, ['3'])).toBe('retry');
  });

  it('💡 used on the prompt → a miss fizzles without spending the retry', () => {
    const s = fight(2);
    mathPrompt(s);
    expect(run.useHint(s)).toBe('5');
    expect(s.prompt!.hintRevealedAnswer).toBe(true);
    expect(run.answerCastOutcome(s, ['3'])).toBe('fizzle');
    expect(s.combat!.mathRetryUsed).toBe(false);
  });

  it('a retry prompt is saved and loads like any other run', () => {
    const s = fight(1);
    mathPrompt(s);
    expect(run.answerCastOutcome(s, ['3'])).toBe('retry');
    const storage = memory();
    expect(saveSliceRun(s, storage)).toBe(true);
  });
});

describe('VS-06 💡 (run.ts useHint)', () => {
  it('once per fight: returns the full spelling, marks the prompt, then null', () => {
    const s = fight(4);
    const c = s.combat!;
    const p = run.playCard(s, c.hand.find((x) => x.defId === 'bo')!.uid);
    expect(run.useHint(s)).toBe(p.correctionText);
    expect(p.correctionText).toBe(p.correctSpell);
    expect(c.parentHintUsed).toBe(true);
    expect(run.useHint(s)).toBeNull();
    run.answerCast(s, p.answerTokens);
    const q = run.playCard(s, c.hand.find((x) => c.energy >= 1)!.uid);
    expect(run.useHint(s)).toBeNull();
    expect(q.hintRevealedAnswer).toBeUndefined();
  });
});
