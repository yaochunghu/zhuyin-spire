/**
 * One lookup for every picture in the game. Give it a content id (card, enemy,
 * relic, potion, hero, or a registered asset key) and it says what can draw
 * that id: a code-drawn SVG recipe, a painted webp, or an emoji.
 *
 * The file registry (webp paths, alt text, emoji fallbacks) stays in
 * `assets.ts`; this module only reads it. The slice recipes themselves are
 * JSON that `src/slice` imports, so this module names them by id and the
 * shipped bundle does not carry them.
 *
 * Two surfaces ask the same question and may get different answers:
 *  - `shipped` (src/main.ts): painted webp, then emoji. Code-drawn art is
 *    deliberately ignored, which keeps the shipped game pixel-identical.
 *  - `slice` (src/slice, behind ?slice=1): code-drawn SVG first. An id without
 *    a drawing shows a visible "missing art" placeholder in dev builds and its
 *    webp, then emoji, in production. It never borrows another id's drawing.
 */
import { CARDS, type CardDef } from '../data/cards';
import { CHARACTERS } from '../data/characters';
import { CURSES } from '../data/curses';
import { RESONANCE_CARDS } from '../data/resonanceCards';
import { ENEMIES } from '../data/enemies';
import { POTIONS } from '../data/potions';
import { RELICS } from '../data/relics';
import {
  ART_ASSETS,
  CARD_ART,
  CARD_ART_BY_CARD_ID,
  ENEMY_ART_BY_DEF_ID,
  RELIC_ART,
  type ArtAsset,
  type ArtAssetKey,
  type CardArtKey,
  type EnemyArtDefId,
} from './assets';

export type ArtRef =
  | { kind: 'ui'; id: UiArtId }
  | { kind: 'card'; id: string }
  | { kind: 'enemy'; id: string }
  | { kind: 'relic'; id: string }
  | { kind: 'potion'; id: string }
  | { kind: 'hero'; id: string }
  /** Scene plates and backdrops, tokens, props, transitions, hero poses and boss stages. */
  | { kind: 'asset'; key: ArtAssetKey };

export type MonsterRecipeId = 'monster.slime' | 'monster.bat' | 'monster.rock' | 'monster.guardian';
export type HeroRecipeId = 'hero.rurik';
export type Act1EnemyId = 'drumlet' | 'echoBug' | 'eliteArmor' | 'eliteBee' | 'eliteBoom' | 'eliteChorus' | 'ember' | 'fang' | 'fangSoft' | 'slime' | 'tutorialSlime' | 'slimeWeak' | 'rock' | 'boss1';
export type Act1EnemyRecipeId = `enemy.act1.${Act1EnemyId}`;

export const ACT1_ENEMY_IDS: readonly Act1EnemyId[] = [
  'drumlet', 'echoBug', 'eliteArmor', 'eliteBee', 'eliteBoom', 'eliteChorus',
  'ember', 'fang', 'fangSoft', 'slime', 'tutorialSlime', 'slimeWeak', 'rock', 'boss1',
];

export const PARTB_RELIC_IDS = ['tuningFork', 'gapThumb', 'trainingWrap', 'tempoWood', 'listeningHeart', 'trainingStance', 'pocketMetronome', 'moonMusicBox', 'rainSoundTube', 'choirRibbon', 'woodBeads', 'beadPouch', 'rulerCharm', 'tenBell', 'eraser'] as const;
export const PARTB_POTION_IDS = ['guardBubble', 'soundPebble', 'warmHoney', 'sparkSoda', 'pageJuice', 'chorusBurst'] as const;
export const PARTD_PICTURE_IDS = ['pict_01', 'pict_02', 'pict_03', 'pict_04', 'pict_05', 'pict_06', 'pict_07', 'pict_08', 'pict_09', 'pict_10', 'pict_11', 'pict_12', 'pict_13', 'pict_14', 'pict_15', 'pict_16', 'pict_17', 'pict_18', 'pict_19', 'pict_20', 'pict_21', 'pict_22', 'pict_23', 'pict_24', 'pict_25', 'pict_26', 'pict_27', 'curse_01', 'curse_02', 'curse_03'] as const;
export type PartDPictureId = typeof PARTD_PICTURE_IDS[number];
export type PartDRecipeId = `card.${PartDPictureId}`;
export type PartBRecipeId = `relic.${typeof PARTB_RELIC_IDS[number]}` | `potion.${typeof PARTB_POTION_IDS[number]}`;

/**
 * Code-drawn screen chrome (not content): map node icons, intent chips, card
 * frames and the title, cast, campfire and end-screen pieces. They have no
 * webp or emoji of their own; where the flag is off, the shipped markup stays.
 */
export type UiArtId =
  | 'node.fight'
  | 'node.rest'
  | 'node.boss'
  | 'chip.attack'
  | 'chip.block'
  | 'chip.heavy'
  | 'chip.multiHit'
  | 'chip.summon'
  | 'frame.attack'
  | 'frame.block'
  | 'frame.skill'
  | 'title.mark'
  | 'cast.token.initial'
  | 'cast.token.final'
  | 'cast.token.tone'
  | 'cast.choice'
  | 'campfire'
  | 'end.screen'
  | 'sticker.frame';
export type CodeDrawnRecipeId = MonsterRecipeId | HeroRecipeId | UiArtId | Act1EnemyRecipeId | PartBRecipeId | PartDRecipeId;

/**
 * 'default' is today's shipped game (webp, then emoji). 'code' is the
 * `?art=code` opt-in: SVG first, then webp, then emoji.
 */
export type ShippedArtPolicy = 'default' | 'code';

let shippedArtPolicy: ShippedArtPolicy = 'default';

/** Only the exact value `?art=code` turns it on. */
export function parseArtFlag(search: string): ShippedArtPolicy {
  return new URLSearchParams(search).get('art') === 'code' ? 'code' : 'default';
}

export function setShippedArtPolicy(policy: ShippedArtPolicy): void {
  shippedArtPolicy = policy;
}

export function getShippedArtPolicy(): ShippedArtPolicy {
  return shippedArtPolicy;
}

/**
 * Enemy def id -> code-drawn recipe. To draw a new enemy, add its recipe JSON
 * to the slice pack and one row here. tutorialSlime and slime share the
 * slimeWeak webp, so they are slimes too.
 */
export const ENEMY_RECIPES: Readonly<Record<string, MonsterRecipeId>> = {
  slimeWeak: 'monster.slime',
  tutorialSlime: 'monster.slime',
  slime: 'monster.slime',
  bat: 'monster.bat',
  rock: 'monster.rock',
  boss1: 'monster.guardian',
  boss: 'monster.guardian',
};

/** Character id -> code-drawn hero recipe. */
export const HERO_RECIPES: Readonly<Record<string, HeroRecipeId>> = {
  echoMage: 'hero.rurik',
};

/** Character id -> its fresh painted still. */
const HERO_STILL_KEYS: Readonly<Record<string, ArtAssetKey>> = {
  echoMage: 'heroMartialArtist',
  abacusFist: 'heroBeadFighter',
};

/** Own-property read, so ids like 'constructor' never hit Object.prototype. */
function own<T>(table: Readonly<Record<string, T>>, id: string): T | undefined {
  return Object.hasOwn(table, id) ? table[id] : undefined;
}

/** Cards and curse cards, the same pool getCard reads, without its throw. */
function findCard(cardId: string): CardDef | undefined {
  return own(CARDS, cardId) ?? own(CURSES, cardId);
}

const PICTURE_BY_ZHUYIN: Readonly<Record<string, PartDPictureId>> = {
  'ㄅ': 'pict_01', 'ㄇ': 'pict_02', 'ㄆ': 'pict_03', 'ㄏ': 'pict_04', 'ㄍ': 'pict_05', 'ㄖ': 'pict_06', 'ㄎ': 'pict_07', 'ㄊ': 'pict_08', 'ㄌ': 'pict_09', 'ㄉ': 'pict_10', 'ㄋ': 'pict_11', 'ㄐ': 'pict_12', 'ㄑ': 'pict_13', 'ㄒ': 'pict_14', 'ㄓ': 'pict_15', 'ㄔ': 'pict_16', 'ㄗ': 'pict_17', 'ㄘ': 'pict_18', 'ㄙ': 'pict_19', 'ㄨ': 'pict_20', 'ㄩ': 'pict_21', 'ㄧ': 'pict_22', 'ㄚ': 'pict_23', 'ㄛ': 'pict_24', 'ㄜ': 'pict_25', 'ㄕ': 'pict_26', 'ㄈ': 'pict_27',
};
const CURSE_PICTURES: Readonly<Record<string, PartDPictureId>> = { cu_silence: 'curse_01', cu_heavy_beat: 'curse_02', cu_stage_fright: 'curse_03' };

export function cardPictureFor(cardId: string): PartDPictureId | null {
  const curse = own(CURSE_PICTURES, cardId);
  if (curse) return curse;
  const card = own(RESONANCE_CARDS, cardId);
  return card ? own(PICTURE_BY_ZHUYIN, card.zhuyin) ?? null : null;
}

/** Everything that can draw one id. A source is absent when it does not exist. */
export interface ArtSources {
  svg?: CodeDrawnRecipeId;
  image?: ArtAsset;
  emoji?: string;
}

export type ArtSurface = 'shipped' | 'slice';

export type ResolvedArt =
  | { source: 'svg'; recipe: CodeDrawnRecipeId }
  | { source: 'image'; asset: ArtAsset }
  | { source: 'emoji'; emoji: string }
  | { source: 'placeholder'; label: string }
  | { source: 'none' };

export const MISSING_ART_LABEL = 'missing art';

/** Registry entry for an asset key (scene, token, prop, pose, stage still ...). */
export function assetFor(key: ArtAssetKey): ArtAsset {
  return ART_ASSETS[key];
}

/** Card id -> its painted card window key, or null when the card keeps its emoji face. */
export function cardArtKeyFor(cardId: string): CardArtKey | null {
  return own(CARD_ART_BY_CARD_ID, cardId) ?? null;
}

/** Enemy def id -> its painted still key, or null when it has none. */
export function enemyArtKeyFor(enemyDefId: string): ArtAssetKey | null {
  return Object.hasOwn(ENEMY_ART_BY_DEF_ID, enemyDefId)
    ? ENEMY_ART_BY_DEF_ID[enemyDefId as EnemyArtDefId]
    : null;
}

/** Every source that exists for this id, with no surface policy applied. */
export function lookupArt(ref: ArtRef): ArtSources {
  switch (ref.kind) {
    case 'ui':
      return { svg: ref.id };
    case 'asset': {
      const asset = assetFor(ref.key);
      return { image: asset, emoji: asset.fallback };
    }
    case 'card': {
      const card = findCard(ref.id);
      const key = cardArtKeyFor(ref.id);
      return {
        image: key ? CARD_ART[key] : undefined,
        emoji: card?.icon ?? card?.cues[0]?.emoji,
      };
    }
    case 'enemy': {
      const key = enemyArtKeyFor(ref.id);
      return {
        svg: own(ENEMY_RECIPES, ref.id),
        image: key ? assetFor(key) : undefined,
        emoji: own(ENEMIES, ref.id)?.emoji,
      };
    }
    case 'relic': {
      const image = Object.hasOwn(RELIC_ART, ref.id)
        ? RELIC_ART[ref.id as keyof typeof RELIC_ART]
        : undefined;
      return { image, emoji: own(RELICS, ref.id)?.emoji };
    }
    case 'potion':
      return { emoji: own(POTIONS, ref.id)?.emoji };
    case 'hero': {
      const stillKey = own(HERO_STILL_KEYS, ref.id);
      return {
        svg: own(HERO_RECIPES, ref.id),
        image: stillKey ? assetFor(stillKey) : undefined,
        emoji: own<{ emoji?: string }>(CHARACTERS, ref.id)?.emoji,
      };
    }
  }
}

/**
 * What a surface should draw for this id. `dev` defaults to the build mode so
 * tests can try both.
 *
 * The slice always prefers drawings. The shipped game prefers them only under
 * the 'code' policy (`?art=code`); a missing drawing there falls back to the
 * webp, then the emoji, and never to a placeholder or another id's drawing.
 */
export function resolveArt(
  ref: ArtRef,
  surface: ArtSurface,
  options: { dev?: boolean; policy?: ShippedArtPolicy } = {},
): ResolvedArt {
  const sources = lookupArt(ref);
  if (surface === 'shipped' && (options.policy ?? getShippedArtPolicy()) === 'code' &&
      ref.kind === 'enemy' && ACT1_ENEMY_IDS.includes(ref.id as Act1EnemyId)) {
    return { source: 'svg', recipe: `enemy.act1.${ref.id as Act1EnemyId}` };
  }
  if (surface === 'shipped' && (options.policy ?? getShippedArtPolicy()) === 'code') {
    if (ref.kind === 'card') {
      const picture = cardPictureFor(ref.id);
      if (picture) return { source: 'svg', recipe: `card.${picture}` };
    }
    if (ref.kind === 'relic' && (PARTB_RELIC_IDS as readonly string[]).includes(ref.id))
      return { source: 'svg', recipe: `relic.${ref.id}` as PartBRecipeId };
    if (ref.kind === 'potion' && (PARTB_POTION_IDS as readonly string[]).includes(ref.id))
      return { source: 'svg', recipe: `potion.${ref.id}` as PartBRecipeId };
  }
  const dev = options.dev ?? import.meta.env.DEV;

  if (surface === 'slice') {
    if (sources.svg) return { source: 'svg', recipe: sources.svg };
    if (dev) return { source: 'placeholder', label: MISSING_ART_LABEL };
  }
  if (surface === 'shipped' && sources.svg) {
    const policy = options.policy ?? getShippedArtPolicy();
    if (policy === 'code') return { source: 'svg', recipe: sources.svg };
  }
  if (sources.image) return { source: 'image', asset: sources.image };
  if (sources.emoji) return { source: 'emoji', emoji: sources.emoji };
  return { source: 'none' };
}
