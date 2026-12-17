import { SLICE_KEY_PREFIX } from '../shell/settings';
import { RYUU_CARD_POOL } from './ryuuPool';
import { SLICE_CONFIG } from './config';
import { SLICE_MAP } from './map';
import { SLICE_CARD_POOL } from './rewards';
import { availableChoices, restartFight, type SliceRun } from './run';

export const SLICE_RUN_KEY = `${SLICE_KEY_PREFIX}run-v1`;
export const SLICE_RYUU_RUN_KEY = `${SLICE_KEY_PREFIX}ryuu-run-v1`;
export const MAX_SLICE_SAVE_SIZE = 256_000;
type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

function storageOrDefault(storage?: StorageLike): StorageLike | undefined {
  if (storage) return storage;
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage;
  } catch {
    return undefined;
  }
}

function integer(n: unknown): boolean {
  return typeof n === 'number' && Number.isSafeInteger(n) && n >= 0;
}

function strings(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((x) => typeof x === 'string');
}

function validBasics(s: SliceRun): boolean {
  if (
    s.version !== 1 || !integer(s.seed) || !integer(s.step) || s.step >= SLICE_MAP.length ||
    !integer(s.hp) || !integer(s.maxHp) || s.maxHp < 1 || s.hp > s.maxHp
  ) return false;
  if (!['title', 'map', 'fight', 'reward', 'rest', 'end'].includes(s.phase)) return false;
  if (s.character !== undefined && s.character !== 'abacusFist') return false;
  const pool: readonly string[] = s.character ? RYUU_CARD_POOL : SLICE_CARD_POOL;
  if (
    !Array.isArray(s.deck) || s.deck.length < 10 || s.deck.length > 20 ||
    !s.deck.every((id) => pool.includes(id))
  ) return false;
  const relics = s.character ? ['woodBeads'] : SLICE_CONFIG.relics;
  return Array.isArray(s.relics) && s.relics.length === relics.length &&
    s.relics.every((id, index) => id === relics[index]);
}

function validRng(s: SliceRun): boolean {
  if (!s.rng || !['combat', 'reward', 'shop', 'gold', 'relic', 'potion', 'upgrade'].every((k) => {
    const stream = s.rng[k as keyof typeof s.rng];
    return stream && integer(stream.seed) && integer(stream.counter);
  })) return false;
  return !!s.castStream && integer(s.castStream.castSeed) && integer(s.castStream.castCounter);
}

function validLearner(s: SliceRun): boolean {
  if (
    !s.preferences || !Array.isArray(s.preferences.packs) || !Array.isArray(s.preferences.tones) ||
    !s.preferences.modeWeights || !s.history || typeof s.history !== 'object' || Array.isArray(s.history)
  ) return false;
  const prefs = s.preferences;
  if (
    !strings(prefs.packs) || !strings(prefs.includeWords) || !strings(prefs.excludeWords) ||
    !prefs.tones.every((x) => [1, 2, 3, 4, 5].includes(x)) ||
    ![2, 3, 4].includes(prefs.maxAnswerParts) || ![2, 3, 4].includes(prefs.distractorCount) ||
    !['coreOnly', 'coreAndBroad'].includes(prefs.vocabulary) || typeof prefs.adaptive !== 'boolean' ||
    !['recognize', 'listen', 'listenHard'].every((k) => {
      const weight = prefs.modeWeights[k as keyof typeof prefs.modeWeights];
      return typeof weight === 'number' && Number.isFinite(weight) && weight >= 0;
    })
  ) return false;
  return Object.values(s.history).every((p) => (
    p && integer(p.attempts) && integer(p.correct) && integer(p.totalResponseMs) &&
    Array.isArray(p.recentResults) && p.recentResults.every((x) => typeof x === 'boolean') &&
    strings(p.remainingAnswerKeys) && p.remainingPromptIdsByAnswer &&
    typeof p.remainingPromptIdsByAnswer === 'object' &&
    Object.values(p.remainingPromptIdsByAnswer).every(strings) &&
    (p.lastAnswerKey === null || typeof p.lastAnswerKey === 'string') &&
    (p.lastPromptId === null || typeof p.lastPromptId === 'string')
  ));
}

function validProgress(s: SliceRun): boolean {
  const pool: readonly string[] = s.character ? RYUU_CARD_POOL : SLICE_CARD_POOL;
  if (!integer(s.enemyCounter)) return false;
  if (
    !Array.isArray(s.rewards) ||
    !s.rewards.every((id) => pool.includes(id)) ||
    !Array.isArray(s.answeredSymbols) || !s.answeredSymbols.every((x) => typeof x === 'string') ||
    typeof s.restartedFight !== 'boolean'
  ) return false;
  if (s.keepsake !== null && !pool.includes(s.keepsake)) return false;
  if (s.ending !== null && s.ending !== 'win' && s.ending !== 'faint') return false;
  if ((s.phase === 'end' && !s.ending) || (s.phase !== 'end' && s.ending)) return false;
  if (
    (s.phase === 'title' && s.step !== 0) || (s.phase !== 'end' && s.hp === 0) ||
    (s.ending === 'faint' && s.hp !== 0) || (s.ending === 'win' && s.step !== SLICE_MAP.length - 1)
  ) return false;
  if (
    (s.phase === 'rest' && SLICE_MAP[s.step]?.[0]?.kind !== 'rest') ||
    (s.phase === 'reward' && (
      s.rewards.length !== SLICE_CONFIG.rewards.offerSize || new Set(s.rewards).size !== SLICE_CONFIG.rewards.offerSize ||
      s.rewards.filter((id) => !s.deck.includes(id)).length > SLICE_CONFIG.rewards.maxUnseen ||
      SLICE_MAP[s.step]?.[0]?.kind === 'rest'
    ))
  ) return false;
  return s.phase === 'reward' || s.rewards.length === 0;
}

function validFight(s: SliceRun): boolean {
  if (s.phase !== 'fight') return s.fightStart === null;
  if (
    !s.fightStart || !valid(s.fightStart) || s.fightStart.phase !== 'map' ||
    s.fightStart.fightStart !== null || typeof s.encounter !== 'string' ||
    !availableChoices(s.fightStart).includes(s.encounter)
  ) return false;
  return !!s.combat && Array.isArray(s.combat.hand) && Array.isArray(s.combat.enemies);
}

function validBranch(s: SliceRun): boolean {
  // Old saves omit the field; treat that as null. A set value must be a map node.
  const taken = (s as SliceRun & { branchTaken?: string | null }).branchTaken;
  if (taken === undefined || taken === null) return true;
  if (typeof taken !== 'string') return false;
  return SLICE_MAP.some((column) => column.some((node) => node.id === taken));
}

function valid(value: unknown): value is SliceRun {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const s = value as SliceRun;
  return validBasics(s) && validRng(s) && validLearner(s) && validProgress(s) && validFight(s) && validBranch(s);
}

function normalizeBranch(s: SliceRun): SliceRun {
  if (!Object.hasOwn(s, 'branchTaken')) s.branchTaken = null;
  if (s.fightStart && !Object.hasOwn(s.fightStart, 'branchTaken')) s.fightStart.branchTaken = null;
  return s;
}

export function saveSliceRun(state: SliceRun, storage?: StorageLike): boolean {
  try {
    const raw = JSON.stringify(state);
    if (raw.length > MAX_SLICE_SAVE_SIZE || !valid(JSON.parse(raw))) return false;
    const target = storageOrDefault(storage);
    if (!target) return false;
    target.setItem(state.character ? SLICE_RYUU_RUN_KEY : SLICE_RUN_KEY, raw);
    return true;
  } catch {
    return false;
  }
}

export function loadSliceRun(storage?: StorageLike, ryuu = false): SliceRun | null {
  try {
    const raw = storageOrDefault(storage)?.getItem(ryuu ? SLICE_RYUU_RUN_KEY : SLICE_RUN_KEY);
    if (!raw || raw.length > MAX_SLICE_SAVE_SIZE) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!valid(parsed) || !!parsed.character !== ryuu) return null;
    const state = normalizeBranch(parsed);
    return state.phase === 'fight' ? restartFight(state) : state;
  } catch {
    return null;
  }
}
