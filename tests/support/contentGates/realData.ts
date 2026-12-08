import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { CHARACTERS } from '../../../src/data/characters';
import { CARDS, getCard, getCardCastBinding } from '../../../src/data/cards';
import { PHRASES_BY_INITIAL } from '../../../src/data/phrases';
import { VOICE_LINES } from '../../../src/data/voiceLines';
import { castStreamRng } from '../../../src/game/castRng';
import { canPlay } from '../../../src/game/combat';
import { getZhuyinCardCoverage, zhuyinProvider } from '../../../src/game/casting/zhuyinProvider';
import { defaultCastingPreferences, defaultLessonProgress } from '../../../src/game/profiles';
import { createRunRng } from '../../../src/game/runRng';
import { resolveVoiceLine } from '../../../src/game/voiceClips';
import { phraseClipKey } from '../../../src/game/phraseClipLookup';
import { buildConfusableBank, CONFUSABLE_SYMBOLS } from '../../../src/slice/run/castBank';
import { SLICE_CONFIG } from '../../../src/slice/run/config';
import { offerSliceRewards } from '../../../src/slice/run/rewards';
import { availableChoices, chooseNode, createSliceRun, playCard, startRun } from '../../../src/slice/run/run';
import type { CastingPrompt, LessonProgress } from '../../../src/game/casting/types';
import { defFace } from '../../../src/slice/ui/battleModel';
import { endScreenModel } from '../../../src/slice/ui/endModel';
import * as sliceStrings from '../../../src/slice/ui/strings';
import { NEW_VS09_STRINGS, REUSED_VS06 } from '../../../src/slice/ui/strings';
import type { SliceRun } from '../../../src/slice/run/run';
import { GOLDEN_PRAISE, GOLDEN_STICKER_COPY } from './golden';
import type { AudioPrompt } from './g4Audio';
import type { CoverageRecord, PromptRecord } from './g1Zhuyin';
import type { CardCopy, G3Input } from './g3Copy';
import type { OfferCase } from './g5Reward';

export const SLICE_SYMBOLS = ['ㄅ', 'ㄆ', 'ㄇ', 'ㄊ', 'ㄌ', 'ㄍ', 'ㄎ', 'ㄏ'] as const;
const SLICE_CARD_IDS = SLICE_CONFIG.rewards.cardPool;

export interface RealData {
  prompts: PromptRecord[];
  coverage: CoverageRecord[];
  cards: CardCopy[];
  copy: G3Input;
  audio: AudioPrompt[];
  offers: OfferCase[];
  edges: string[];
}

function readProgress(history: Record<string, LessonProgress>, key: string): LessonProgress {
  return structuredClone(history[key] ?? defaultLessonProgress());
}

/** Reproduce run.ts prompt creation, including replacing the provider bank. */
function providerPromptRun(symbol: string, drawsPerMode = 300): CastingPrompt[] {
  const cardId = SLICE_CARD_IDS.find((id) => getCard(id).zhuyin === symbol)!;
  const card = getCard(cardId);
  const binding = getCardCastBinding(card, 'zhuyin');
  const preferences = defaultCastingPreferences();
  const history: Record<string, LessonProgress> = {};
  const stream = { castSeed: 20261206, castCounter: 0 };
  const prompts: CastingPrompt[] = [];

  for (const mode of ['recognize', 'listen', 'listenHard'] as const) {
    for (let draw = 0; draw < drawsPerMode; draw += 1) {
      const learner = {
        preferences,
        getProgress: (key: string) => readProgress(history, key),
        saveProgress: (key: string, progress: LessonProgress) => { history[key] = progress; },
        now: stream.castCounter,
        speechAvailable: false,
      };
      const prompt = zhuyinProvider.createPrompt({
        binding,
        mode,
        fallbackCues: card.cues,
        rng: castStreamRng(stream),
        learner,
      });
      const bank = buildConfusableBank(prompt.answerTokens, preferences.distractorCount, castStreamRng(stream));
      prompt.choiceTokens = bank;
      prompt.symbolBank = [...bank];
      prompts.push(prompt);
    }
  }
  return prompts;
}

/** Cross-check provider-derived records against the actual run.ts play path. */
function sliceRunPrompts(): CastingPrompt[] {
  const prompts: CastingPrompt[] = [];
  for (const seed of [7, 31, 2026, 1206, 65537]) {
    const run = createSliceRun(seed);
    startRun(run);
    chooseNode(run, availableChoices(run)[0]!);
    for (const card of [...run.combat!.hand]) {
      if (!canPlay(run.combat!, card.uid)) continue;
      prompts.push(playCard(run, card.uid));
      run.prompt = null;
    }
  }
  return prompts;
}

function promptRecord(prompt: CastingPrompt): PromptRecord {
  const symbol = prompt.focusGlyph;
  const spell = prompt.cue.spell;
  const answerTokens = [...prompt.answerTokens];
  const bank = [...prompt.choiceTokens];
  return {
    item: `${symbol} ${prompt.cue.word} [${spell}] (${prompt.mode})`,
    symbol,
    wordInSymbolFamily: (PHRASES_BY_INITIAL[symbol] ?? []).some((phrase) =>
      phrase.word === prompt.cue.word && phrase.spell.normalize('NFC') === spell.normalize('NFC'),
    ),
    word: prompt.cue.word,
    emoji: prompt.cue.emoji,
    spell,
    answerTokens,
    bank,
  };
}

function coverageRecords(): CoverageRecord[] {
  const preferences = defaultCastingPreferences();
  const coverage = getZhuyinCardCoverage(preferences);
  return SLICE_SYMBOLS.map((symbol) => {
    const cardId = SLICE_CARD_IDS.find((id) => getCard(id).zhuyin === symbol)!;
    const row = coverage.find((candidate) => candidate.cardId === cardId)!;
    const starterFloor = ['ㄅ', 'ㄆ', 'ㄇ'].includes(symbol);
    return {
      symbol,
      variants: row.promptCount,
      spellings: row.distinctAnswerCount,
      minVariants: starterFloor ? 24 : 16,
      minSpellings: starterFloor ? 12 : 8,
    };
  });
}

function cardCopy(): CardCopy[] {
  const ids = [...new Set([...CHARACTERS.echoMage.starterDeckIds, ...SLICE_CARD_IDS])];
  return ids.map((id) => ({
    id,
    face: defFace(id).effect.join(''),
    description: CARDS[id]!.description,
    voice: VOICE_LINES[`c.${id}.desc`]?.[2] ?? '',
  }));
}

function endCopy(): G3Input {
  const stickers: G3Input['stickerLiterals'] = {};
  const strings: Record<string, string> = Object.fromEntries(Object.entries(sliceStrings).flatMap(([group, value]) => {
    if (typeof value === 'string') return [[group, value]];
    if (typeof value !== 'object' || value === null) return [];
    return Object.entries(value).flatMap(([key, child]) => {
      if (typeof child === 'string') return [[`${group}.${key}`, child]];
      if (typeof child === 'function') {
        return [[`${group}.${key}`, child(2, 1, 1)]];
      }
      return [];
    });
  }));
  Object.assign(strings, {
    ...Object.fromEntries(SLICE_SYMBOLS.map((symbol) => [`praise.${symbol}`, endPraise(symbol)])),
    praiseNoneActual: endPraise(null),
    adultLineActual: endAdultLine(),
  });
  for (const [key, expected] of Object.entries(GOLDEN_STICKER_COPY)) {
    stickers[key] = {
      expected,
      actual: key === 'adultLine'
        ? endAdultLine()
        : key === 'praiseNone'
          ? endPraise(null)
          : String(NEW_VS09_STRINGS[key as keyof typeof NEW_VS09_STRINGS]),
    };
  }
  const composedPraise = Object.fromEntries(SLICE_SYMBOLS.map((symbol) => [symbol, {
    expected: GOLDEN_PRAISE[symbol]!,
    actual: endPraise(symbol),
  }]));
  return { cards: cardCopy(), strings, stickerLiterals: stickers, composedPraise };
}

function endPraise(symbol: string | null): string {
  const run = createSliceRun(55);
  run.phase = 'end';
  run.ending = 'win';
  run.answeredSymbols = symbol ? [symbol] : [];
  return endScreenModel(run).praise;
}

function endAdultLine(): string {
  const run = createSliceRun(55);
  run.phase = 'end';
  run.ending = 'faint';
  run.answeredSymbols = ['ㄅ'];
  run.history.sample = { ...defaultLessonProgress(), attempts: 3, correct: 2 };
  return endScreenModel(run).adult.text;
}

async function audioPrompts(prompts: CastingPrompt[]): Promise<AudioPrompt[]> {
  const { cueWordVoiceKey, readAloudAtOpen } = await import('../../../src/slice/ui/castVoice');
  return prompts.map((prompt) => {
    const key = cueWordVoiceKey(prompt);
    const voice = key ? VOICE_LINES[key] : undefined;
    const clipPath = voice?.[1];
    const clipFileExists = Boolean(clipPath && existsSync(join(process.cwd(), 'src/assets/audio/voice', clipPath)));
    const fallbackText = `${REUSED_VS06.readAloud}「${prompt.cue.text}」`;
    return {
      item: `${prompt.focusGlyph} ${prompt.cue.word} [${prompt.cue.spell}]`,
      clipKey: key,
      clipRegistered: Boolean(key && resolveVoiceLine(key)),
      clipFileExists,
      speechFallback: prompt.speechFallback,
      readAloudVisible: prompt.speechFallback && readAloudAtOpen(prompt, false),
      readAloudText: fallbackText,
    };
  });
}

function rewardCases(): { offers: OfferCase[]; edges: string[] } {
  const pool = [...SLICE_CONFIG.rewards.cardPool];
  const maxUnseen = SLICE_CONFIG.rewards.maxUnseen;
  const starter = [...CHARACTERS.echoMage.starterDeckIds];
  const states = [
    starter,
    [...starter, ...pool.slice(1, 4)],
    [...pool.slice(0, pool.length - 1), ...starter],
  ];
  const offers: OfferCase[] = [];
  for (const [stateIndex, deck] of states.entries()) {
    for (let seed = 1; seed <= 1000; seed += 1) {
      const actualSeed = seed + stateIndex * 1000;
      try {
        offers.push({
          seed: actualSeed,
          deck,
          offer: offerSliceRewards(deck, createRunRng(actualSeed).reward),
          pool,
          maxUnseen,
        });
      } catch (error) {
        offers.push({ seed: actualSeed, deck, offer: [], pool, maxUnseen, error: String(error) });
      }
    }
  }

  const edges: string[] = [];
  const edgesToCheck: Array<[string, string[]]> = [
    ['owned-nothing', []],
    ['full-pool', pool],
  ];
  for (const [name, deck] of edgesToCheck) {
    try {
      const offer = offerSliceRewards(deck, createRunRng(77).reward);
      edges.push(`${name}: returned ${JSON.stringify(offer)}`);
    } catch (error) {
      edges.push(`${name}: threw ${String(error)}`);
    }
  }
  return { offers, edges };
}

/** Gather real prompt, copy, audio, and reward data shared by CI and proof tests. */
export async function getRealData(): Promise<RealData> {
  const providerPrompts = SLICE_SYMBOLS.flatMap((symbol) => providerPromptRun(symbol));
  const runtimePrompts = sliceRunPrompts();
  const prompts = [...providerPrompts, ...runtimePrompts].map(promptRecord);
  const rewards = rewardCases();
  const coverage = coverageRecords();
  const copy = endCopy();
  for (const prompt of prompts) copy.strings[`cast cue ${prompt.item}`] = `${prompt.word} ${prompt.spell}`;
  for (const card of copy.cards) copy.strings[`card face ${card.id}`] = card.face;
  return {
    prompts,
    coverage,
    cards: copy.cards,
    copy,
    audio: await audioPrompts([...providerPrompts, ...runtimePrompts]),
    offers: rewards.offers,
    edges: rewards.edges,
  };
}

export { CONFUSABLE_SYMBOLS };
