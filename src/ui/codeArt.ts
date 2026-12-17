/**
 * The code-drawn art host for the shipped game. Only `main.ts` loads this
 * file, and only with `?art=code`, so the slice's recipes and renderer stay
 * out of the default bundle. It draws with the slice's own functions and
 * recipes; nothing here is new art.
 */
import '../styles/code-art.css';
import heroRurik from '../assets/art/code/hero/portc/hero.rurik.json';
import heroParts from '../assets/art/code/hero/portc/parts.json';
import { renderArt, partTable, type ArtFigure, type ArtRecipe, type PartTable } from '../slice/render/artTree';
import { applyTheme } from '../slice/render/theme';
import { createSettingsStore } from '../slice/shell/settings';
import { effectiveTheme } from '../slice/shell/theme';
import {
  FRAME_RECIPES,
  MONSTER_RECIPES,
  PACKS,
  type FrameKind,
} from '../slice/ui/battleModel';
import { renderNodeIcon } from '../slice/ui/slots';
import type { NodeKind } from '../slice/ui/nodeState';
import { ACT1_ENEMY_IDS, PARTD_PICTURE_IDS, PARTB_RELIC_IDS, PARTB_POTION_IDS, type CodeDrawnRecipeId, type UiArtId } from './artLookup';
import { addCampfireHeal, drawChrome } from './codeArtChrome';
import { refreshCodeArtEnemies, setCodeArtHost, type CodeArtBuildOptions } from './codeArtHost';

const FRAME_BY_ID: Partial<Record<UiArtId, FrameKind>> = {
  'frame.attack': 'attack',
  'frame.block': 'block',
  'frame.skill': 'skill',
};

const NODE_BY_ID: Partial<Record<UiArtId, NodeKind>> = {
  'node.fight': 'fight',
  'node.rest': 'rest',
  'node.boss': 'boss',
};

/** Every recipe id the host can draw. A test checks it against the lookup's ids. */
export const CODE_ART_RECIPES: readonly CodeDrawnRecipeId[] = [
  ...PARTD_PICTURE_IDS.map((id) => `card.${id}` as const),
  ...PARTB_RELIC_IDS.map((id) => `relic.${id}` as const),
  ...PARTB_POTION_IDS.map((id) => `potion.${id}` as const),
  ...ACT1_ENEMY_IDS.map((id) => `enemy.act1.${id}` as const),
  'monster.slime',
  'monster.bat',
  'monster.rock',
  'monster.guardian',
  'hero.rurik',
  'node.fight',
  'node.rest',
  'node.boss',
  'frame.attack',
  'frame.block',
  'frame.skill',
  'chip.attack',
  'chip.block',
  'chip.heavy',
  'chip.multiHit',
  'chip.summon',
  'title.mark',
  'cast.token.initial',
  'cast.token.final',
  'cast.token.tone',
  'cast.choice',
  'campfire',
  'end.screen',
  'sticker.frame',
];

/** Figures with an idle loop that are on screen. One rAF loop moves them all. */
const animated = new Set<ArtFigure>();
let frameRequest = 0;

function tickAnimated(time: number): void {
  frameRequest = 0;
  for (const figure of animated) {
    if (figure.svg.isConnected) figure.tick(time / 1000);
    else animated.delete(figure);
  }
  if (animated.size > 0) frameRequest = requestAnimationFrame(tickAnimated);
}

/** Draw a recipe. Idle loops run unless the device asks for reduced motion. */
function drawFigure(recipe: ArtRecipe, parts: PartTable, pose?: string): SVGSVGElement {
  const figure = renderArt(recipe, parts, { pose });
  figure.svg.setAttribute('aria-hidden', 'true');
  figure.svg.setAttribute('focusable', 'false');
  if (!recipe.idle?.length) return figure.svg;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    figure.still();
    return figure.svg;
  }
  animated.add(figure);
  if (!frameRequest) frameRequest = requestAnimationFrame(tickAnimated);
  return figure.svg;
}

/**
 * The slice frame is 177x238 (0.74). Shipped cards are taller and differ per
 * screen (hand, reward, shop, deck), so the frame stretches to fill the card.
 */
function drawCardFrame(kind: FrameKind): SVGSVGElement {
  const svg = drawFigure(FRAME_RECIPES[kind], PACKS.frames);
  svg.setAttribute('preserveAspectRatio', 'none');
  return svg;
}

function isIn<T extends object>(table: T, key: string): key is Extract<keyof T, string> {
  return Object.hasOwn(table, key);
}

const cardSvgs = import.meta.glob<string>('../assets/art/code/cards/*.svg', { eager: true, query: '?raw', import: 'default' });

const enemySvgs = import.meta.glob<string>('../assets/art/code/enemies/act1/*.svg', { eager: true, query: '?raw', import: 'default' });

const relicSvgs = import.meta.glob<string>('../assets/art/code/relics/*.svg', { eager: true, query: '?raw', import: 'default' });
const potionSvgs = import.meta.glob<string>('../assets/art/code/potions/*.svg', { eager: true, query: '?raw', import: 'default' });

const campfireSvgs = import.meta.glob<string>('../assets/art/code/rest/*.svg', { eager: true, query: '?raw', import: 'default' });

/** Select an enemy SVG, falling back to its idle pose when necessary. */
export function act1EnemySvg(id: string, pose: NonNullable<CodeArtBuildOptions['pose']>, theme: 'light' | 'dark', files = enemySvgs): string | undefined {
  const path = (name: string): string => `../assets/art/code/enemies/act1/${id}_${name}_${theme}.svg`;
  return files[path(pose)] ?? files[path('idle')];
}

/** A fresh drawing for a recipe id, or null when there is none. */
export function buildCodeArt(id: CodeDrawnRecipeId, options: CodeArtBuildOptions): SVGSVGElement | null {
  if (id.startsWith('card.') || id.startsWith('enemy.act1.') || id === 'campfire' || id.startsWith('relic.') || id.startsWith('potion.')) {
    const theme = document.documentElement.dataset.codeArtTheme === 'dark' ? 'dark' : 'light';
    const markup = id.startsWith('card.') ? cardSvgs[`../assets/art/code/cards/${id.slice(5)}_${theme}.svg`]
      : id === 'campfire'
      ? campfireSvgs[`../assets/art/code/rest/campfire_${theme}.svg`]
      : id.startsWith('relic.') ? relicSvgs[`../assets/art/code/relics/${id.slice(6)}_${theme}.svg`]
      : id.startsWith('potion.') ? potionSvgs[`../assets/art/code/potions/${id.slice(7)}_${theme}.svg`]
      : act1EnemySvg(id.slice('enemy.act1.'.length), options.pose ?? 'idle', theme);
    if (!markup) return null;
    const svg = new DOMParser().parseFromString(markup, 'image/svg+xml').documentElement;
    if (svg.localName !== 'svg') return null;
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    const result = document.importNode(svg, true) as unknown as SVGSVGElement;
    if (id === 'campfire') addCampfireHeal(result, options.value);
    return result;
  }
  if (isIn(MONSTER_RECIPES, id)) return drawFigure(MONSTER_RECIPES[id], PACKS.monsters);
  if (id === 'hero.rurik') return drawFigure(heroRurik as unknown as ArtRecipe, partTable(heroParts), options.pose ?? 'idle');
  const frame = FRAME_BY_ID[id as UiArtId];
  if (frame) return drawCardFrame(frame);
  const node = NODE_BY_ID[id as UiArtId];
  if (node) return renderNodeIcon(node, options.state ?? 'locked');
  const chrome = drawChrome(id, options, drawFigure);
  if (chrome) {
    chrome.setAttribute('aria-hidden', 'true');
    chrome.setAttribute('focusable', 'false');
  }
  return chrome;
}

/** Same colour roles as the slice: its theme setting, else the device's light or dark. */
function watchColourRoles(): void {
  const store = createSettingsStore();
  const dark = matchMedia('(prefers-color-scheme: dark)');
  const apply = (): void => {
    const theme = effectiveTheme(store.get().theme, dark.matches);
    applyTheme(document.documentElement, theme);
    // Lets code-art.css recolour shipped glyphs (card and cast key 注音) for the dark roles.
    document.documentElement.dataset.codeArtTheme = theme;
    refreshCodeArtEnemies(document);
  };
  dark.addEventListener('change', apply);
  store.subscribe(apply);
  apply();
}

export function installCodeArt(): void {
  watchColourRoles();
  setCodeArtHost({ build: buildCodeArt });
}
