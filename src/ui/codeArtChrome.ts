/**
 * The code-drawn screen chrome for the shipped game: intent chips, the title
 * mark, cast key faces, the campfire, the end screen and stickers. Loaded with
 * the host in `codeArt.ts`, so only under `?art=code`. Every drawing is the
 * slice's own recipe and part table; this file only places live text on them
 * and sizes them for the shipped screens.
 */
import { renderArt, partTable, type ArtRecipe, type PartTable } from '../slice/render/artTree';
import { createIntentChip, type ChipKind } from '../slice/render/chips';
import { col } from '../slice/render/theme';
import campfireRecipe from '../slice/render/recipes/a08/campfire.json';
import endRecipe from '../slice/render/recipes/a08/end.screen.json';
import partsPack from '../slice/render/recipes/a08/parts.part2.json';
import stickerRecipe from '../slice/render/recipes/a08/sticker.frame.json';
import titleLayout from '../slice/render/recipes/title.layout.json';
import { HERO_RECIPES, PACKS } from '../slice/ui/battleModel';
import { CAST_PACK, CAST_RECIPES, type Box } from '../slice/ui/castModel';
import { createTitleMark } from '../slice/ui/slots';
import type { CodeDrawnRecipeId, UiArtId } from './artLookup';
import type { CodeArtBuildOptions } from './codeArtHost';

const SVG_NS = 'http://www.w3.org/2000/svg';

/** Draws a recipe the way the host does (idle loop included). */
export type DrawFigure = (recipe: ArtRecipe, parts: PartTable) => SVGSVGElement;

/** A live-text slot of a recipe: where it goes and how it looks. */
interface TextSlot {
  box: Box;
  role: string;
  fontSize: number;
  fontWeight: number;
}

type SlotRecipe = ArtRecipe & { slots: Record<string, TextSlot> };

const SCREEN_PARTS = partTable(partsPack);
const CAMPFIRE = campfireRecipe as unknown as SlotRecipe;
const END_SCREEN = endRecipe as unknown as SlotRecipe;
const STICKER = stickerRecipe as unknown as SlotRecipe;

const CHIP_BY_ID: Partial<Record<UiArtId, ChipKind>> = {
  'chip.attack': 'attack',
  'chip.block': 'block',
  'chip.heavy': 'heavy',
  'chip.multiHit': 'multiHit',
  'chip.summon': 'summon',
};

const CAST_FACE_BY_ID = {
  'cast.token.initial': 'tokenInitial',
  'cast.token.final': 'tokenFinal',
  'cast.token.tone': 'tokenTone',
  'cast.choice': 'choice',
} as const;

type CastFaceId = keyof typeof CAST_FACE_BY_ID;

function isCastFace(id: CodeDrawnRecipeId): id is CastFaceId {
  return Object.hasOwn(CAST_FACE_BY_ID, id);
}

/** Live text centred in a slot, in the recipe's own units. Never pencilled. */
function addSlotText(svg: SVGSVGElement, slot: TextSlot, text: string): void {
  const [x, y, width, height] = slot.box;
  const label = document.createElementNS(SVG_NS, 'text');
  const attributes: Record<string, string | number> = {
    x: x + width / 2,
    y: y + height / 2,
    'text-anchor': 'middle',
    'dominant-baseline': 'central',
    'font-size': slot.fontSize,
    'font-weight': slot.fontWeight,
    fill: col(slot.role),
    'data-glyph': '',
  };
  for (const [name, value] of Object.entries(attributes)) label.setAttribute(name, String(value));
  label.textContent = text;
  svg.append(label);
}

/**
 * The slice rigs write light-theme colours on their own svg. Dropping that
 * inline style lets the drawing follow the page's colour roles (light or dark).
 */
function followPageColours(svg: SVGSVGElement): SVGSVGElement {
  svg.removeAttribute('style');
  return svg;
}

function drawChip(kind: ChipKind, value: string | undefined): SVGSVGElement {
  return followPageColours(createIntentChip(kind, { value, pencil: 'off' }).svg);
}

/** The title mark with its start plate labelled, and a transparent hit area over the plate. */
function drawTitleMark(label: string): SVGSVGElement {
  const rig = createTitleMark();
  rig.setPencil('off');
  const svg = followPageColours(rig.svg);
  addSlotText(svg, titleLayout.slots.startLabel as unknown as TextSlot, label);
  const [x, y, width, height] = titleLayout.affordance.start.box;
  const hit = document.createElementNS(SVG_NS, 'rect');
  const attributes = { x, y, width, height, fill: 'transparent', 'data-title-start': '' };
  for (const [name, value] of Object.entries(attributes)) hit.setAttribute(name, String(value));
  svg.append(hit);
  return svg;
}

/**
 * A cast face fills its key. The face's own hit box becomes the viewBox, so the
 * key shows the face edge to edge; the shadow and halo spill past it.
 */
function drawCastFace(id: CastFaceId, draw: DrawFigure): SVGSVGElement {
  const recipe = CAST_RECIPES[CAST_FACE_BY_ID[id]];
  const svg = draw(recipe, CAST_PACK);
  const [x, y, width, height] = recipe.hitTarget?.box ?? recipe.faceBox;
  svg.setAttribute('viewBox', `${x} ${y} ${width} ${height}`);
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.style.overflow = 'visible';
  return svg;
}

function drawCampfire(heal: string | undefined, draw: DrawFigure): SVGSVGElement {
  const svg = draw(CAMPFIRE, SCREEN_PARTS);
  if (heal) addSlotText(svg, CAMPFIRE.slots.heal!, heal);
  return svg;
}

/** End screen art with the 共鳴武者 in its hero slot (same placement as the slice's end view). */
function drawEndScreen(variant: CodeArtBuildOptions['variant'], message: string | undefined): SVGSVGElement {
  const won = variant === 'win';
  const svg = renderArt(END_SCREEN, SCREEN_PARTS, { pose: won ? 'cheer' : 'faint' }).svg;
  const hero = renderArt(HERO_RECIPES['hero.rurik'], PACKS.hero, { pose: won ? 'idle' : 'faint' }).svg;
  const [x, y, width, height] = END_SCREEN.slots.hero!.box;
  const placement = { x, y, width, height, preserveAspectRatio: 'xMidYMid meet' };
  for (const [name, value] of Object.entries(placement)) hero.setAttribute(name, String(value));
  svg.append(hero);
  if (message) addSlotText(svg, END_SCREEN.slots.message!, message);
  return svg;
}

function drawSticker(glyph: string | undefined, draw: DrawFigure): SVGSVGElement {
  const svg = draw(STICKER, SCREEN_PARTS);
  if (glyph) addSlotText(svg, STICKER.slots.glyph!, glyph);
  return svg;
}

/** The chrome drawing for a recipe id, or null when the id is not chrome. */
export function drawChrome(
  id: CodeDrawnRecipeId,
  options: CodeArtBuildOptions,
  draw: DrawFigure,
): SVGSVGElement | null {
  const chip = CHIP_BY_ID[id as UiArtId];
  if (chip) return drawChip(chip, options.value);
  if (isCastFace(id)) return drawCastFace(id, draw);
  switch (id) {
    case 'title.mark':
      return drawTitleMark(options.value ?? '');
    case 'campfire':
      return drawCampfire(options.value, draw);
    case 'end.screen':
      return drawEndScreen(options.variant, options.value);
    case 'sticker.frame':
      return drawSticker(options.value, draw);
    default:
      return null;
  }
}
