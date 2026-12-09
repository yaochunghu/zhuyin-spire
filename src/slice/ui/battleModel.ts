/**
 * Pure helpers for the VS-05 battle board: art bindings, board sizing, intent
 * chips and card faces. Everything here is derived from the VS-03 run state
 * (run.combat) and shipped data; nothing is stored.
 */
import { getCard, type CardDef } from '../../data/cards';
import { resolveArt, type CodeDrawnRecipeId, type HeroRecipeId, type MonsterRecipeId } from '../../ui/artLookup';
import { ENEMIES, intentTotalDamage, intentTotalLabel } from '../../data/enemies';
import { effectiveCost, intentForUnit, intentStepForUnit, type CombatCard, type CombatState, type EnemyUnit } from '../../game/combat';
import { intentCueTitle, intentCues } from '../../ui/enemyCues';
import type { ChipKind } from '../render/chips';
import { partTable, type ArtRecipe, type PartTable } from '../render/artTree';
import frameAttack from '../render/recipes/a02/frame.attack.json';
import frameBlock from '../render/recipes/a02/frame.block.json';
import frameSkill from '../render/recipes/a02/frame.skill.json';
import frameParts from '../render/recipes/a02/parts.json';
import frameLayout from '../render/recipes/a02/layout.json';
import heroRurik from '../render/recipes/a03/hero.rurik.json';
import heroParts from '../render/recipes/a03/parts.json';
import monsterBat from '../render/recipes/a04/monster.bat.json';
import monsterRock from '../render/recipes/a04/monster.rock.json';
import monsterSlime from '../render/recipes/a04/monster.slime.json';
import monsterGuardian from '../render/recipes/a04/monster.guardian.json';
import monsterParts from '../render/recipes/a04/parts.json';
import { REUSED_VS05 } from './strings';
import { SLICE_CONFIG } from '../run/config';
import type { SliceRun } from '../run/run';

/* ---------- art packs (each with its own part table) ---------- */

export const PACKS = {
  frames: partTable(frameParts),
  hero: partTable(heroParts),
  monsters: partTable(monsterParts),
} satisfies Record<string, PartTable>;

export const HERO_RECIPES = { 'hero.rurik': heroRurik } as unknown as Record<HeroRecipeId, ArtRecipe>;
export const HERO_RECIPE = HERO_RECIPES['hero.rurik'];
/** The hero the slice plays. */
export const SLICE_HERO_ID = 'echoMage';

export const MONSTER_RECIPES = {
  'monster.slime': monsterSlime,
  'monster.bat': monsterBat,
  'monster.rock': monsterRock,
  'monster.guardian': monsterGuardian,
} as unknown as Record<MonsterRecipeId, ArtRecipe>;
export type { MonsterRecipeId };

function isMonsterRecipe(id: CodeDrawnRecipeId): id is MonsterRecipeId {
  return id in MONSTER_RECIPES;
}

function isHeroRecipe(id: CodeDrawnRecipeId): id is HeroRecipeId {
  return id in HERO_RECIPES;
}

/**
 * The code-drawn recipe for an enemy def id, or null when it has none. There is
 * no stand-in: the board shows a missing-art placeholder (dev) or the enemy's
 * webp (production), see enemyCol in battle.ts.
 */
export function monsterRecipeId(defId: string): MonsterRecipeId | null {
  const art = resolveArt({ kind: 'enemy', id: defId }, 'slice');
  return art.source === 'svg' && isMonsterRecipe(art.recipe) ? art.recipe : null;
}

/** The code-drawn recipe for a playable hero. A hero without one is a bug, not a fallback. */
export function heroRecipe(characterId: string): ArtRecipe {
  const art = resolveArt({ kind: 'hero', id: characterId }, 'slice');
  if (art.source === 'svg' && isHeroRecipe(art.recipe)) return HERO_RECIPES[art.recipe];
  throw new Error(`No code-drawn hero recipe for ${characterId}`);
}

/* ---------- board sizing ---------- */

export interface FigureBox {
  /** Drawn body height in CSS px: size.board × scale. */
  bodyH: number;
  /** CSS px per viewBox unit. */
  k: number;
  /** Whole svg (recipe viewBox) in CSS px. */
  svgW: number;
  svgH: number;
  /** Foot anchor inside the svg, CSS px. */
  footX: number;
  footY: number;
}

/**
 * Uniform scale so the drawn body is `size.board` CSS px tall (fodder 96, boss
 * 160, hero 112): svg height = viewBox height × board / designBodyH. `scale`
 * shrinks the whole board by one shared factor on short screens.
 */
export function figureBox(recipe: Pick<ArtRecipe, 'viewBox' | 'anchor' | 'size'>, scale = 1): FigureBox {
  const designH = recipe.size?.designBodyH;
  const board = recipe.size?.board;
  if (!designH || !board) throw new Error('Recipe has no board size');
  const k = (board * scale) / designH;
  const [, , vw, vh] = recipe.viewBox;
  const [fx, fy] = recipe.anchor?.foot ?? [0, 0];
  return { bodyH: board * scale, k, svgW: vw * k, svgH: vh * k, footX: (fx - recipe.viewBox[0]) * k, footY: (fy - recipe.viewBox[1]) * k };
}

/* ---------- intents ---------- */

export interface ChipView {
  kind: ChipKind;
  /** The kid-facing number: total damage for attacks, block for a guard. Never N×M. */
  value?: string;
  /** Accessible name, from shipped labels. */
  label: string;
}

const KIND_TO_CHIP = { attack: 'attack', heavy: 'heavy', multi: 'multiHit', block: 'block' } as const;

/**
 * The chips a living enemy shows for its next action. The number is exactly
 * what enemyHandler.applyEnemyIntent resolves: Weak-adjusted total damage
 * (playerHandler.ts and combatView.ts use the same intentTotalDamage), or the
 * block amount. A summon adds a summon chip with no number.
 */
export function chipsForEnemy(unit: EnemyUnit, combat: CombatState): ChipView[] {
  if (!unit.alive || unit.hp <= 0) return [];
  const intent = intentForUnit(unit, combat);
  const weak = unit.weakTurns > 0;
  const chips: ChipView[] = [{
    kind: KIND_TO_CHIP[intent.kind],
    value: String(intent.kind === 'block' ? intent.value : intentTotalDamage(intent, weak)),
    // Reused: src/data/enemies.ts:726 intentTotalLabel (total only, never N×M).
    label: intentTotalLabel(intent, weak),
  }];
  // Same summon test as the shipped board (src/ui/combatView.ts:403, enemyCues.ts intentCues).
  const step = intentStepForUnit(unit, 0);
  const canSummon = !unit.summoned && combat.enemies.length < 3;
  const cues = intentCues(step.step, { phaseEnter: false, canSummon, hasBuffableAlly: false, canGrowSelf: false });
  // Reused: src/ui/enemyCues.ts:31 '叫朋友來'.
  if (cues.includes('summon')) chips.push({ kind: 'summon', label: intentCueTitle(['summon']) });
  return chips;
}

/** Capture HP before an action so a view can play hurt animations afterwards. */
export function enemyHpSnapshot(combat: CombatState): Record<string, number> {
  return Object.fromEntries(combat.enemies.map((unit) => [unit.id, unit.hp]));
}

export function hurtEnemyIds(before: Readonly<Record<string, number>>, combat: CombatState): string[] {
  return combat.enemies.filter((unit) => unit.alive && unit.hp > 0 &&
    Object.hasOwn(before, unit.id) && unit.hp < before[unit.id]!).map((unit) => unit.id);
}

export function defeatedBoss(run: SliceRun): EnemyUnit | null {
  if (run.encounter !== SLICE_CONFIG.lineup.boss || run.phase !== 'reward') return null;
  return run.combat?.enemies.find((unit) => ENEMIES[unit.defId]?.isBoss && !unit.alive && unit.hp === 0) ?? null;
}

export function bossPhase(unit: EnemyUnit): 1 | 2 {
  return (unit.phase ?? 0) > 0 ? 2 : 1;
}

/** Pose held on the board: defeated when down; the boss holds bigHit while its chip says heavy. */
export function enemyPose(unit: EnemyUnit, combat: CombatState): 'idle' | 'defeated' | 'bigHit' {
  if (!unit.alive || unit.hp <= 0) return 'defeated';
  const recipeId = monsterRecipeId(unit.defId);
  const recipe = recipeId ? MONSTER_RECIPES[recipeId] : null;
  if (recipe?.poses?.bigHit && intentForUnit(unit, combat).kind === 'heavy') return 'bigHit';
  return 'idle';
}

export function enemyName(defId: string): string {
  return ENEMIES[defId]?.name ?? defId;
}

/* ---------- cards ---------- */

export type FrameKind = 'attack' | 'block' | 'skill';
export const FRAME_RECIPES = { attack: frameAttack, block: frameBlock, skill: frameSkill } as unknown as Record<FrameKind, ArtRecipe>;

/**
 * Frame by the slice card list, not the shipped `type` (VS-A02 RECIPE_NOTES §8:
 * 音波盾 and 厚實音牆 are typed skill in shipped data but use the Block frame).
 */
export const CARD_FRAME: Readonly<Record<string, FrameKind>> = {
  bo: 'attack', po: 'attack', he: 'attack', ge: 'attack', te: 'attack',
  mo: 'block', ke: 'block',
  le: 'skill',
};

export function frameFor(defId: string): FrameKind {
  return CARD_FRAME[defId] ?? (getCard(defId).type === 'attack' ? 'attack' : 'skill');
}

export const FRAME_LAYOUT = frameLayout as unknown as {
  viewBox: [number, number, number, number];
  faceOrigin: [number, number];
  slots: Record<'cost' | 'typeLabel' | 'glyph' | 'art' | 'effect', {
    box: [number, number, number, number];
    role?: string;
    fontSize?: number;
    fontWeight?: number;
    dotPad?: number;
  }>;
};

const TYPE_WORD: Record<FrameKind, string> = {
  attack: REUSED_VS05.typeAttack,
  block: REUSED_VS05.typeBlock,
  skill: REUSED_VS05.typeSkill,
};

/** Split a shipped description into at most two lines at 。 or ，. */
export function effectLines(text: string, maxChars = 10): string[] {
  const chunks = text.match(/[^。，]+[。，]?/g) ?? [text];
  const lines: string[] = [];
  for (const chunk of chunks) {
    const last = lines.length - 1;
    if (last >= 0 && (lines[last]!.length + chunk.length <= maxChars || lines.length === 2)) lines[last] += chunk;
    else lines.push(chunk);
  }
  return lines;
}

export interface CardFace {
  frame: FrameKind;
  cost: string;
  typeLabel: string;
  glyph: string;
  effect: string[];
  label: string;
}

export function cardFace(card: CombatCard, combat: CombatState): CardFace {
  return faceFor(card.defId, effectiveCost(combat, card, getCard(card.defId)));
}

/** VS-09 reward and keepsake: the same face out of a fight, at the card's printed cost. */
export function defFace(defId: string): CardFace {
  return faceFor(defId, getCard(defId).cost);
}

function faceFor(defId: string, cost: number): CardFace {
  const def: CardDef = getCard(defId);
  const frame = frameFor(defId);
  return {
    frame,
    cost: String(cost),
    typeLabel: TYPE_WORD[frame],
    glyph: def.zhuyin,
    // Shipped card text (src/data/cards.ts RESONANCE_LIVE_PRESENTATION).
    effect: effectLines(def.description),
    // `注音 ㄅ` is the shipped cardAriaLabel (src/ui/cards.ts:72), plus name and cost.
    label: `${REUSED_VS05.zhuyin} ${def.zhuyin}，${def.name}，${REUSED_VS05.energy} ${cost}`,
  };
}
