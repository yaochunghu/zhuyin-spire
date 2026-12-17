/**
 * Headless slice run: title → map → fight → reward, with a rest before the
 * boss and an end after a faint or the boss keepsake. createSliceRun creates
 * the JSON state; the exported choice and action functions mutate that state.
 */
import { getCard, getCardCastBinding } from '../../data/cards';
import { CHARACTERS } from '../../data/characters';
import { RELICS } from '../../data/relics';
import {
  beginPlay,
  createCombat,
  combatRulesForGate,
  endTurn as combatEndTurn,
  resolveCastFizzle,
  resolveCastSuccess,
  type CombatCard,
  type CombatState,
} from '../../game/combat';
import { castStreamRng, type CastStream } from '../../game/castRng';
import { createRunRng, runRandomFloat, type RunRngState } from '../../game/runRng';
import { defaultCastingPreferences, defaultLessonProgress } from '../../game/profiles';
import { chooseZhuyinMode, zhuyinProvider } from '../../game/casting/zhuyinProvider';
import type { CastingPreferences, CastingPrompt, LessonProgress } from '../../game/casting/types';
import { buildConfusableBank } from './castBank';
import { RYUU_CAST_CELLS, RYUU_STARTER_DECK } from './ryuuPool';
import { createSliceMathPrompt } from './ryuuMath';
import { mathProvider } from '../../game/casting/math/provider';
import { SLICE_CONFIG } from './config';
import { applyEnemyHp } from './enemyHp';
import { SLICE_MAP, sliceEncounter } from './map';
import { offerSliceRewards } from './rewards';

export const FAINT_TEXT = SLICE_CONFIG.faintText;
export type SlicePhase = 'title' | 'map' | 'fight' | 'reward' | 'rest' | 'end';

export interface SliceRun {
  version: 1;
  character?: 'abacusFist';
  seed: number;
  phase: SlicePhase;
  step: number;
  hp: number;
  maxHp: number;
  deck: string[];
  relics: string[];
  rng: RunRngState;
  castStream: CastStream;
  preferences: CastingPreferences;
  history: Record<string, LessonProgress>;
  combat: CombatState | null;
  prompt: CastingPrompt | null;
  encounter: string | null;
  rewards: string[];
  keepsake: string | null;
  ending: 'win' | 'faint' | null;
  answeredSymbols: string[];
  enemyCounter: number;
  /** VS-04+ must tell the child that the fight restarted when this is true. */
  restartedFight: boolean;
  fightStart: SliceRun | null;
  /** The fork node the child picked. Null until a fork choice, and on old saves. */
  branchTaken: string | null;
}

/** All mutators modify a plain JSON state and retain no process-global state. */
export function createSliceRun(seed: number, opts: { preferences?: CastingPreferences; ryuu?: boolean } = {}): SliceRun {
  // History starts empty each slice run. Until a screen passes active-profile
  // preferences read-only, use the shipped defaultCastingPreferences().
  return {
    version: 1,
    ...(opts.ryuu ? { character: 'abacusFist' as const } : {}),
    seed: seed >>> 0,
    phase: 'title',
    step: 0,
    hp: SLICE_CONFIG.heroMaxHp,
    maxHp: SLICE_CONFIG.heroMaxHp,
    deck: [...(opts.ryuu ? RYUU_STARTER_DECK : CHARACTERS.echoMage.starterDeckIds)],
    relics: opts.ryuu ? ['woodBeads'] : [...SLICE_CONFIG.relics],
    rng: createRunRng(seed),
    castStream: { castSeed: seed >>> 0, castCounter: 0 },
    preferences: structuredClone(opts.preferences ?? defaultCastingPreferences()),
    history: {},
    combat: null,
    prompt: null,
    encounter: null,
    rewards: [],
    keepsake: null,
    ending: null,
    answeredSymbols: [],
    enemyCounter: 0,
    restartedFight: false,
    fightStart: null,
    branchTaken: null,
  };
}

export function startRun(s: SliceRun): void {
  if (s.phase !== 'title') throw Error('Invalid phase');
  s.phase = 'map';
}

export function availableChoices(s: SliceRun): string[] {
  return s.phase === 'map'
    ? (SLICE_MAP[s.step] ?? []).map((n) => n.id)
    : s.phase === 'reward' ? [...s.rewards, 'skip'] : [];
}

function withRng<T>(s: SliceRun, cb: (c: CombatState) => T): T {
  const c = s.combat;
  if (!c) throw Error('No combat');
  const existingIds = new Set(c.enemies.map((enemy) => enemy.id));
  c.shuffleRng = () => runRandomFloat(s.rng.combat);
  c.nextEnemyId = () => `e${++s.enemyCounter}`;
  try {
    const result = cb(c);
    applyEnemyHp(c, existingIds);
    return result;
  } finally {
    delete c.shuffleRng;
    delete c.nextEnemyId;
  }
}

function initiateFight(s: SliceRun, id: string): void {
  const encounter = sliceEncounter(id);
  if (!encounter) throw Error('Invalid encounter');
  s.encounter = id;
  s.phase = 'fight';
  s.prompt = null;
  s.restartedFight = false;
  // IDs derive from the fight state, not module counters, for fresh-boot replay.
  let counter = 0;
  s.enemyCounter = 0;
  const factory = (source: string | { uid: string; defId: string; upgradeLevel: 0 | 1 }): CombatCard => {
    const i = ++counter;
    const defId = typeof source === 'string' ? source : source.defId;
    return {
      uid: `c${i}`,
      sourceUid: typeof source === 'string' ? `d${i}` : source.uid,
      defId,
      upgradeLevel: typeof source === 'string' ? 0 : source.upgradeLevel,
      temporaryCostReduction: 0,
      basicOverride: false,
    };
  };
  s.combat = createCombat(
    s.deck,
    encounter.enemyIds,
    s.hp,
    s.maxHp,
    s.relics.map((id) => RELICS[id]!),
    undefined,
    s.character ? combatRulesForGate('math') : undefined,
    () => runRandomFloat(s.rng.combat),
    factory,
    () => `e${++s.enemyCounter}`,
  );
  delete s.combat.shuffleRng;
  applyEnemyHp(s.combat, new Set());
}

export function chooseNode(s: SliceRun, id: string): void {
  if (!availableChoices(s).includes(id) || s.phase !== 'map') throw Error('Invalid node');
  // Record the fork branch as soon as it is picked, so the map can show the
  // other fork node as not taken once this column is behind the run.
  if ((SLICE_MAP[s.step] ?? []).length > 1) s.branchTaken = id;
  if (id === SLICE_CONFIG.lineup.rest) {
    s.phase = 'rest';
    return;
  }
  s.fightStart = JSON.parse(JSON.stringify({ ...s, fightStart: null })) as SliceRun;
  initiateFight(s, id);
}

export function restartFight(s: SliceRun): SliceRun {
  if (!s.fightStart || !s.encounter) throw Error('Missing fight snapshot');
  const restored = structuredClone(s.fightStart);
  const id = s.encounter;
  restored.fightStart = structuredClone(s.fightStart);
  initiateFight(restored, id);
  restored.restartedFight = true;
  return restored;
}

export function rest(s: SliceRun): void {
  if (s.phase !== 'rest') throw Error('Invalid phase');
  s.hp = Math.min(s.maxHp, s.hp + Math.max(1, Math.floor(s.maxHp * SLICE_CONFIG.restHealFraction)));
  s.step++;
  s.phase = 'map';
}

export function playCard(s: SliceRun, uid: string, targets: string[] = []): CastingPrompt {
  if (s.phase !== 'fight' || s.prompt) throw Error('Invalid phase');
  const def = withRng(s, (c) => beginPlay(c, uid, targets));
  const binding = getCardCastBinding(def, s.character ? 'math' : 'zhuyin');
  const rng = castStreamRng(s.castStream);
  const learner = {
    preferences: s.preferences,
    getProgress: (key: string) => structuredClone(s.history[key] ?? defaultLessonProgress()),
    saveProgress: (key: string, p: LessonProgress) => {
      s.history[key] = p;
    },
    // Derive the prompt clock from state so a fresh boot reproduces prompt IDs.
    now: s.castStream.castCounter,
    // Fixed for replay: listen modes without a phrase clip fall back to recognize.
    speechAvailable: false,
  };
  const mode = s.character ? 'recognize' : chooseZhuyinMode(binding.lessonFamilyId, rng, learner);
  const context = { binding, mode, fallbackCues: def.cues, rng, learner } as const;
  const prompt = s.character ? createSliceMathPrompt(def.id as keyof typeof RYUU_CAST_CELLS, context) : zhuyinProvider.createPrompt(context);
  if (prompt.gateId === 'zhuyin') {
    // G1: distractors from the confusable table (castBank.ts), drawn from the
    // same cast stream after the shipped provider's draws, so replay holds.
    // The shipped panel reads choiceTokens; symbolBank is its alias.
    const bank = buildConfusableBank(prompt.answerTokens, s.preferences.distractorCount, rng);
    prompt.choiceTokens = bank;
    prompt.symbolBank = [...bank];
  }
  s.prompt = prompt;
  return s.prompt;
}

function finishCombat(s: SliceRun): void {
  const c = s.combat!;
  s.hp = c.heroHp;
  if (c.status === 'lost') {
    s.phase = 'end';
    s.ending = 'faint';
    s.fightStart = null;
  } else if (c.status === 'won') {
    s.phase = 'reward';
    s.rewards = offerSliceRewards(s.deck, s.rng.reward, !!s.character);
    s.fightStart = null;
  }
}

export function useHint(s: SliceRun): string | null {
  if (!s.prompt || !s.combat || s.combat.parentHintUsed) return null;
  s.combat.parentHintUsed = true;
  // As shipped useParentHint (src/game/state.ts:1402-1407): a hint on the retry
  // prompt does not mark it, since 再算一次 is already spent.
  if (!s.prompt.retry) s.prompt.hintRevealedAnswer = true;
  return s.prompt.correctionText;
}

export type CastOutcome = 'success' | 'fizzle' | 'retry';

/**
 * Answer the open cast. 'retry' is the math-only 再算一次, mirrored from shipped
 * answerCast (src/game/state.ts:1318-1340): a wrong math answer, on a prompt
 * that is not already the retry and had no 💡, while the fight's one retry is
 * unused, keeps the same prompt with `retry: true` and spends nothing. The
 * slice has no math preferences, so shipped scaffoldedRetry is its default (on).
 * 注音 prompts never take it: a wrong 注音 answer always fizzles.
 */
export function answerCastOutcome(s: SliceRun, attempt: string[]): CastOutcome {
  if (!s.prompt || !s.combat?.pending) throw Error('No cast');
  const prompt = s.prompt;
  const correct = (prompt.gateId === 'math' ? mathProvider : zhuyinProvider).validate(prompt, attempt);
  if (
    prompt.gateId === 'math' && !correct && !prompt.retry &&
    !s.combat.mathRetryUsed && !prompt.hintRevealedAnswer
  ) {
    s.combat.mathRetryUsed = true;
    s.prompt = { ...prompt, retry: true };
    return 'retry';
  }
  const def = getCard(s.combat.pending.defId);
  withRng(s, (c) => {
    if (correct) resolveCastSuccess(c, def);
    else resolveCastFizzle(c, def);
  });
  const key = `${prompt.gateId}:${prompt.lessonFamilyId}`;
  const p = s.history[key] ?? defaultLessonProgress();
  p.attempts++;
  p.correct += Number(correct);
  p.recentResults.push(correct);
  p.recentResults = p.recentResults.slice(-8);
  s.history[key] = p;
  if (correct && !s.answeredSymbols.includes(prompt.focusGlyph)) s.answeredSymbols.push(prompt.focusGlyph);
  s.prompt = null;
  finishCombat(s);
  return correct ? 'success' : 'fizzle';
}

/** VS-03 boolean form: true when the cast succeeded. */
export function answerCast(s: SliceRun, attempt: string[]): boolean {
  return answerCastOutcome(s, attempt) === 'success';
}

export function endTurn(s: SliceRun): void {
  if (s.phase !== 'fight' || s.prompt) throw Error('Invalid phase');
  withRng(s, combatEndTurn);
  finishCombat(s);
}

export function pickReward(s: SliceRun, id: string | 'skip'): void {
  if (s.phase !== 'reward' || (id !== 'skip' && !s.rewards.includes(id))) throw Error('Invalid reward');
  if (s.step === SLICE_MAP.length - 1) {
    s.keepsake = id === 'skip' ? null : id;
    s.ending = 'win';
    s.phase = 'end';
  } else {
    if (id !== 'skip') s.deck.push(id);
    s.step++;
    s.phase = 'map';
  }
  s.rewards = [];
  s.combat = null;
  s.encounter = null;
}
