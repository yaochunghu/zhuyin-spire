/**
 * Pure helpers for the VS-06 cast panel: VS-A06 recipe bindings, token kinds,
 * the picture-mode rule, slot offsets and roles, FX keyframes and the wrong-FX
 * aim. Nothing here touches the DOM or the run.
 */
import type { CastMode } from '../../game/casting/types';
import { partTable, posedTree, type ArtNode, type ArtRecipe, type PartTable } from '../render/artTree';
import { isToneMark } from '../run/castBank';
import castParts from '../render/recipes/a06/parts.json';
import speaker from '../render/recipes/a06/cast.speaker.json';
import pictureFrame from '../render/recipes/a06/cast.pictureFrame.json';
import tokenInitial from '../render/recipes/a06/cast.token.initial.json';
import tokenFinal from '../render/recipes/a06/cast.token.final.json';
import tokenTone from '../render/recipes/a06/cast.token.tone.json';
import choice from '../render/recipes/a06/cast.choice.json';
import again from '../render/recipes/a06/cast.again.json';
import hint from '../render/recipes/a06/cast.hint.json';
import fxRight from '../render/recipes/a06/fx.right.json';
import fxWrong from '../render/recipes/a06/fx.wrong.json';

export type Box = [number, number, number, number];

export interface CastSlot {
  box: Box;
  role: string;
  stateRoles?: Record<string, string>;
  fontSize?: number;
  fontRange?: [number, number];
  fontWeight?: number;
  pressedOffset?: [number, number];
  selectedOffset?: [number, number];
  visibleIn?: string[];
}

export interface FxKeyframe {
  t: number;
  pose: string;
  easing?: string;
  opacity?: number;
}

/** A VS-A06 recipe: an A05-style tree (no foot anchor) plus its face, hit box and slots. */
export interface CastRecipe extends ArtRecipe {
  faceBox: Box;
  hitTarget?: { min: [number, number]; box: Box } | null;
  slots: Record<string, CastSlot>;
  states: Record<string, {
    pose: string;
    duration?: number;
    keyframes?: FxKeyframe[];
    reducedMotion?: { type: string; pose: string; holdMs?: number };
  }>;
  arrow?: { tipLocal: [number, number]; tipAngleDeg: number };
}

/** The VS-A06 pack draws against its own part table (ids are `cast*`). */
export const CAST_PACK: PartTable = partTable(castParts);

export const CAST_RECIPES = {
  speaker, pictureFrame, tokenInitial, tokenFinal, tokenTone, choice, again, hint, fxRight, fxWrong,
} as unknown as Record<'speaker' | 'pictureFrame' | 'tokenInitial' | 'tokenFinal' | 'tokenTone' | 'choice' | 'again' | 'hint' | 'fxRight' | 'fxWrong', CastRecipe>;

/* ---------- tokens ---------- */

/**
 * The 21 聲母. Shipped code has no initial/final list (PHRASES_BY_INITIAL in
 * src/data/phrases.ts also keys zero-initial words by ㄧㄨㄩㄚㄛㄜ), so the
 * slice keeps its own. Tones are the shipped four (zhuyinProvider.ts:223);
 * every other symbol, medials included, is a 韻母.
 */
export const ZHUYIN_INITIALS: ReadonlySet<string> = new Set([...'ㄅㄆㄇㄈㄉㄊㄋㄌㄍㄎㄏㄐㄑㄒㄓㄔㄕㄖㄗㄘㄙ']);

export type TokenKind = 'initial' | 'final' | 'tone';
export type TokenState = 'idle' | 'pressed' | 'selected' | 'hint';

export function tokenKind(token: string): TokenKind {
  if (isToneMark(token)) return 'tone';
  return ZHUYIN_INITIALS.has(token) ? 'initial' : 'final';
}

export const TOKEN_RECIPE: Readonly<Record<TokenKind, 'tokenInitial' | 'tokenFinal' | 'tokenTone'>> = {
  initial: 'tokenInitial', final: 'tokenFinal', tone: 'tokenTone',
};

/** Rendered tone glyph cap (Lead, VS-A06): fixed, ≤ 32 CSS px, never scaled by state. */
export const TONE_GLYPH_MAX_PX = 32;

/** Slot text offset for a state: pressed sinks 3, selected 2 (viewBox units, like the face). */
export function slotOffset(slot: CastSlot, state: string): [number, number] {
  if (state === 'pressed') return slot.pressedOffset ?? [0, 0];
  if (state === 'selected') return slot.selectedOffset ?? [0, 0];
  return [0, 0];
}

/** Slot text role for a state: ink, except ink.onPrimary on the gold selected face. */
export function slotRole(slot: CastSlot, state: string): string {
  return slot.stateRoles?.[state] ?? slot.role;
}

/* ---------- picture mode ---------- */

/**
 * The picture frame shows exactly when the shipped panel shows the cue emoji
 * AND the word: mode 'recognize'. In 'listen' the shipped cue word is ？ and in
 * 'listenHard' the emoji is 👂 too (src/ui/castView.ts:315-334).
 */
export function showPicture(mode: CastMode): boolean {
  return mode === 'recognize';
}

/* ---------- read-aloud fit ---------- */

/**
 * Font size (viewBox units, within the slot's fontRange) for the read-aloud
 * line so it wraps inside the slot box; the minimum if nothing fits.
 */
export function fitSlotFont(slot: CastSlot, chars: number, lineHeight = 1.2): number {
  const [min, max] = slot.fontRange ?? [slot.fontSize ?? 14, slot.fontSize ?? 14];
  const [, , w, hgt] = slot.box;
  for (let size = max; size >= min; size--) {
    const perLine = Math.max(1, Math.floor(w / size));
    if (Math.ceil(chars / perLine) * size * lineHeight <= hgt) return size;
  }
  return min;
}

/* ---------- FX ---------- */

const EASE: Record<string, (u: number) => number> = {
  // Only the VS-A03/A04 recipes use ease-in (the monsters' defeated state).
  'ease-in': (u) => u * u,
  'ease-out': (u) => 1 - (1 - u) * (1 - u),
  'ease-in-out': (u) => (u < 0.5 ? 2 * u * u : 1 - 2 * (1 - u) * (1 - u)),
};

export interface FxFrame {
  from: string;
  to: string;
  /** Eased progress from `from` to `to`, 0..1. */
  u: number;
  /** Adapter-owned fade of the whole FX group. */
  opacity: number;
  done: boolean;
}

/** Where a keyframe track is at `t` ms. Missing opacity keys carry the last value (start 1). */
export function fxFrame(keyframes: readonly FxKeyframe[], t: number): FxFrame {
  const opacityAt = (i: number): number => {
    for (let k = i; k >= 0; k--) if (keyframes[k]!.opacity !== undefined) return keyframes[k]!.opacity!;
    return 1;
  };
  const last = keyframes.length - 1;
  if (t >= keyframes[last]!.t) {
    const pose = keyframes[last]!.pose;
    return { from: pose, to: pose, u: 1, opacity: opacityAt(last), done: true };
  }
  let i = 0;
  while (i < last - 1 && keyframes[i + 1]!.t <= t) i++;
  const a = keyframes[i]!;
  const b = keyframes[i + 1]!;
  const raw = Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t || 1)));
  const u = (EASE[a.easing ?? ''] ?? ((x: number) => x))(raw);
  const oa = opacityAt(i);
  const ob = b.opacity ?? oa;
  return { from: a.pose, to: b.pose, u, opacity: oa + (ob - oa) * raw, done: false };
}

export interface NodeXf { x: number; y: number; angle: number; sx: number; sy: number }

/** Each node's transform in a pose (merge rule, as Art's VS-A06 preview applies poses). */
export function poseTransforms(recipe: ArtRecipe, pose: string): Map<string, NodeXf> {
  const out = new Map<string, NodeXf>();
  const walk = (node: ArtNode): void => {
    if (node.visible === false) return;
    const s = node.scale ?? 1;
    out.set(node.id, {
      x: node.at?.[0] ?? 0, y: node.at?.[1] ?? 0, angle: node.angle ?? 0, sx: node.scaleX ?? s, sy: node.scaleY ?? s,
    });
    node.children?.forEach(walk);
  };
  walk(posedTree(recipe, pose, 'merge'));
  return out;
}

export function lerpXf(a: NodeXf | undefined, b: NodeXf, u: number): NodeXf {
  if (!a) return b;
  const l = (p: number, q: number) => p + (q - p) * u;
  return { x: l(a.x, b.x), y: l(a.y, b.y), angle: l(a.angle, b.angle), sx: l(a.sx, b.sx), sy: l(a.sy, b.sy) };
}

export function xfString(xf: NodeXf): string {
  const r = (n: number) => +n.toFixed(3);
  return `translate(${r(xf.x)} ${r(xf.y)}) rotate(${r(xf.angle)}) scale(${r(xf.sx)} ${r(xf.sy)})`;
}

/** Authored arrowhead direction of fx.wrong (≈ −38°, up-right), in degrees. */
export const WRONG_ARROW_DEG = (fxWrong as unknown as CastRecipe).arrow!.tipAngleDeg;

/**
 * Rotation (degrees) for the whole fx.wrong group, centred at `from`, so its
 * arrowhead points toward `to` (screen coordinates, y down).
 */
export function wrongFxRotation(from: { x: number; y: number }, to: { x: number; y: number }): number {
  const want = (Math.atan2(to.y - from.y, to.x - from.x) * 180) / Math.PI;
  let rot = want - WRONG_ARROW_DEG;
  while (rot > 180) rot -= 360;
  while (rot <= -180) rot += 360;
  return +rot.toFixed(2);
}

/** fx.wrong arrowhead tip, relative to the FX centre, in viewBox units. */
export const WRONG_ARROW_TIP = (fxWrong as unknown as CastRecipe).arrow!.tipLocal;

/** Where the arrowhead sits once the group is rotated by `rot` about `center` (k = px per unit). */
export function wrongArrowHead(center: { x: number; y: number }, rot: number, k: number): { x: number; y: number } {
  const a = (rot * Math.PI) / 180;
  const [tx, ty] = WRONG_ARROW_TIP;
  return { x: center.x + k * (tx * Math.cos(a) - ty * Math.sin(a)), y: center.y + k * (tx * Math.sin(a) + ty * Math.cos(a)) };
}

/**
 * Rotation for fx.wrong so the arrowhead itself (which sits off-centre) points
 * at `target`: start from the centre-to-target line, then re-aim from where
 * the head lands. Converges in a few steps when the target is beyond the head.
 */
export function aimWrongFx(center: { x: number; y: number }, target: { x: number; y: number }, k: number): number {
  let rot = wrongFxRotation(center, target);
  for (let i = 0; i < 6; i++) rot = wrongFxRotation(wrongArrowHead(center, rot, k), target);
  return rot;
}
