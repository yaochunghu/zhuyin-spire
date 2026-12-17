import { ACT_PLACE_NAMES, TOWER_SUMMIT_NAME } from '../data/map';
import type { Screen } from '../game/state';
import type { CardDef } from '../data/cards';
import {
  ACT_THEMES,
  THEME_ASSETS,
  sceneKeysFor,
  visualThemeFor,
  type ArtAsset,
  type ArtAssetKey,
  type SceneState,
  type VisualTheme,
} from './assets';
import { codeArtSlotHtml } from './codeArtHost';
import { assetFor, cardArtKeyFor, lookupArt, resolveArt } from './artLookup';

/** Emoji face for a card (including curse cards) that has no painted window. */
export function cardEmoji(card: CardDef): string {
  return lookupArt({ kind: 'card', id: card.id }).emoji ?? '';
}

/** Emoji token for a potion. Potions have no painted art yet. */
export function potionEmoji(potionId: string): string {
  return lookupArt({ kind: 'potion', id: potionId }).emoji ?? '';
}

function cssUrl(src: string): string {
  return `url("${src.replaceAll('"', '\\"')}")`;
}

/** The first two scenes, stacked, so a failed load still shows the next one. */
export function sceneImageCss(keys: readonly ArtAssetKey[]): string {
  if (keys.length === 0) return 'none';
  return keys
    .slice(0, 2)
    .map((key) => cssUrl(assetFor(key).src))
    .join(', ');
}

export function applyVisualTheme(
  root: HTMLElement,
  screen: Screen,
  state: SceneState,
): VisualTheme {
  const theme = visualThemeFor(screen, state.actIndex);
  root.dataset.visualTheme = theme;
  root.dataset.actIndex = String(
    Math.max(0, Math.min(ACT_THEMES.length - 1, state.actIndex)),
  );
  document.documentElement.dataset.visualTheme = theme;
  root.style.setProperty('--scene-image', sceneImageCss(sceneKeysFor(state, screen)));

  if (theme === 'foyer') {
    root.style.setProperty('--room-token-image', cssUrl(assetFor('tokenGarden').src));
    root.style.setProperty('--theme-prop-image', cssUrl(assetFor('propLantern').src));
    return theme;
  }

  const themeAssets = THEME_ASSETS[theme];
  root.style.setProperty(
    '--room-token-image',
    cssUrl(assetFor(themeAssets.token).src),
  );
  root.style.setProperty(
    '--theme-prop-image',
    cssUrl(assetFor(themeAssets.prop).src),
  );
  return theme;
}

function artMarkup(
  key: string,
  asset: ArtAsset,
  className: string,
  decorative: boolean,
  fallbackSrc = '',
): string {
  const classes = ['art-image', className].filter(Boolean).join(' ');
  const fallbackAttr =
    fallbackSrc && fallbackSrc !== asset.src ? ` data-fallback-src="${fallbackSrc}"` : '';
  return `<span class="${classes}" data-art-key="${key}">
    <span class="art-image-fallback" aria-hidden="true">${asset.fallback}</span>
    <img src="${asset.src}" alt="${decorative ? '' : asset.alt}" decoding="async" draggable="false"${
      decorative ? ' aria-hidden="true"' : ''
    }${fallbackAttr}>
  </span>`;
}

/**
 * `fallbackKey` names the still to try when `key` fails to load (for example
 * the fresh hero behind a pose or damage stage); the emoji covers both.
 */
export function artImageHtml(
  key: ArtAssetKey,
  className = '',
  decorative = false,
  fallbackKey?: ArtAssetKey,
): string {
  return artMarkup(
    key,
    assetFor(key),
    className,
    decorative,
    fallbackKey ? assetFor(fallbackKey).src : '',
  );
}

/** Potion face with the shipped emoji as its fallback. */
export function potionFaceHtml(potionId: string): string {
  const fallback = potionEmoji(potionId);
  const art = resolveArt({ kind: 'potion', id: potionId }, 'shipped');
  return art.source === 'svg' ? codeArtSlotHtml(art.recipe, fallback, { className: 'code-art-item' }) : fallback;
}

/** Painted relic face, or the emoji when this relic has no icon. */
export function relicFaceHtml(relicId: string, emoji: string): string {
  const asset = lookupArt({ kind: 'relic', id: relicId }).image;
  const fallback = asset ? artMarkup(`relic:${relicId}`, asset, 'relic-art', true) : emoji;
  const art = resolveArt({ kind: 'relic', id: relicId }, 'shipped');
  return art.source === 'svg' ? codeArtSlotHtml(art.recipe, fallback, { className: 'code-art-item' }) : fallback;
}

/** Painted card window, or null when this card keeps its emoji face. */
export function cardArtHtml(cardId: string): string | null {
  const key = cardArtKeyFor(cardId);
  const asset = lookupArt({ kind: 'card', id: cardId }).image;
  if (!key || !asset) return null;
  return artMarkup(`card:${key}`, asset, 'card-art-image', true);
}

const preloadedCardArt = new Set<string>();

/** Warm the cache so drawn cards show their art on the first frame. */
export function preloadCardArt(cardIds: Iterable<string>): void {
  if (typeof Image === 'undefined') return;
  for (const cardId of cardIds) {
    const asset = lookupArt({ kind: 'card', id: cardId }).image;
    if (!asset || preloadedCardArt.has(asset.src)) continue;
    preloadedCardArt.add(asset.src);
    const image = new Image();
    image.decoding = 'async';
    image.src = asset.src;
  }
}

/** Replace the node's contents with the relic face. */
export function paintRelicFace(parent: HTMLElement, relicId: string, emoji: string): void {
  const markup = relicFaceHtml(relicId, emoji);
  parent.replaceChildren();
  if (markup === emoji) {
    parent.textContent = emoji;
    return;
  }
  parent.insertAdjacentHTML('beforeend', markup);
}

export function hydrateArtImages(root: ParentNode): void {
  root.querySelectorAll<HTMLElement>('[data-art-key]').forEach((wrapper) => {
    const image = wrapper.querySelector<HTMLImageElement>('img');
    if (!image) {
      wrapper.classList.add('is-error');
      return;
    }

    // Listeners stay bound: combat swaps pose and damage-stage art in place.
    if (wrapper.dataset.artHydrated === '1') return;
    wrapper.dataset.artHydrated = '1';

    const markLoaded = () => {
      wrapper.classList.remove('is-error');
      wrapper.classList.add('is-loaded');
    };
    const markError = () => {
      const fallbackSrc = image.dataset.fallbackSrc;
      if (fallbackSrc && image.getAttribute('src') !== fallbackSrc) {
        image.src = fallbackSrc;
        return;
      }
      wrapper.classList.remove('is-loaded');
      wrapper.classList.add('is-error');
    };

    image.addEventListener('load', markLoaded);
    image.addEventListener('error', markError);
    if (image.complete) {
      if (image.naturalWidth > 0) markLoaded();
      else markError();
    }
  });
}

export function actAmbienceElement(theme: VisualTheme): HTMLElement | null {
  if (theme === 'foyer') return null;
  const layer = document.createElement('div');
  // Act IV has no ambience of its own yet; it reuses the observatory stars.
  const ambience = theme === 'heart' ? 'observatory' : theme;
  layer.className = `act-ambience act-ambience-${ambience}`;
  layer.setAttribute('aria-hidden', 'true');
  const count = ambience === 'observatory' ? 6 : 5;
  for (let index = 0; index < count; index += 1) {
    const particle = document.createElement('span');
    particle.className = 'act-ambience-particle';
    particle.style.setProperty('--particle-index', String(index));
    layer.appendChild(particle);
  }
  return layer;
}

export function towerProgressElement(
  screen: Screen,
  actIndex: number,
): HTMLElement {
  const current = screen === 'title' || screen === 'relicPick' || screen === 'practice'
    ? -1
    : screen === 'victory'
      ? 2
      : Math.max(0, Math.min(2, actIndex));
  const place = ACT_PLACE_NAMES[current] ?? ACT_PLACE_NAMES[0];
  const icons = ['🌿', '📚', '🔭'];
  const rail = document.createElement('div');
  rail.className = 'tower-progress';
  rail.setAttribute(
    'aria-label',
    screen === 'victory'
      ? `塔樓進度：${TOWER_SUMMIT_NAME}`
      : current < 0
        ? `塔樓三幕：${ACT_PLACE_NAMES.join('、')}`
        : `塔樓進度：第${current + 1}幕，${place}`,
  );

  icons.forEach((icon, index) => {
    const floor = document.createElement('span');
    floor.className = 'tower-progress-floor';
    if (index === current) floor.classList.add('is-current');
    if (index < current || screen === 'victory') floor.classList.add('is-complete');
    floor.textContent = icon;
    floor.setAttribute('aria-hidden', 'true');
    rail.appendChild(floor);
  });
  return rail;
}
