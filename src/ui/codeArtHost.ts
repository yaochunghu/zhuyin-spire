/**
 * Bridge between the shipped game's HTML and the code-drawn art (`?art=code`).
 *
 * The shipped screens are built as HTML strings. A drawing therefore goes in
 * as a slot: a wrapper that already holds the painted webp or the emoji. After
 * the screen is in the document, `hydrateCodeArt` swaps each slot's contents
 * for the drawing. If the host is not installed yet, or has no drawing for the
 * slot, the webp or emoji stays, so a slot is never blank.
 *
 * This file imports nothing from `src/slice`; the host that does is
 * `codeArt.ts`, which only loads when the flag is on.
 */
import type { CodeDrawnRecipeId } from './artLookup';

/** Map node state, as the slice's node icons name it. */
export type CodeArtState = 'next' | 'current' | 'done' | 'locked';

/** What a drawing needs besides its recipe id. */
export interface CodeArtBuildOptions {
  /** Combat enemy pose. */
  pose?: 'idle' | 'hurt' | 'bigHit' | 'defeated' | 'attack' | 'defend' | 'cast' | 'scuffed' | 'beaten' | 'faint';
  /** Map node state. */
  state?: CodeArtState;
  /** End-screen pose. */
  variant?: 'win' | 'faint';
  /** Live text drawn on the art, such as a chip number, a sticker glyph or a token symbol. */
  value?: string;
}

export interface CodeArtSlotOptions extends CodeArtBuildOptions {
  /** Extra classes on the slot wrapper. */
  className?: string;
  /** Class added to the slot's parent once the drawing is in (for example `has-code-frame` on a card). */
  parentClass?: string;
}

export interface CodeArtHost {
  /** A fresh svg for the recipe, or null when the host cannot draw it. */
  build(recipe: CodeDrawnRecipeId, options: CodeArtBuildOptions): SVGSVGElement | null;
}

let host: CodeArtHost | null = null;

export function setCodeArtHost(value: CodeArtHost | null): void {
  host = value;
}

export function getCodeArtHost(): CodeArtHost | null {
  return host;
}

function escapeAttribute(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

/** A slot for one drawing. `fallbackHtml` is what shows until (or unless) it is drawn. */
export function codeArtSlotHtml(
  recipe: CodeDrawnRecipeId,
  fallbackHtml: string,
  options: CodeArtSlotOptions = {},
): string {
  const classes = ['code-art', options.className].filter(Boolean).join(' ');
  const attributes = [
    `class="${classes}"`,
    `data-code-art="${recipe}"`,
    options.pose ? `data-code-art-pose="${options.pose}"` : '',
    options.state ? `data-code-art-state="${options.state}"` : '',
    options.variant ? `data-code-art-variant="${options.variant}"` : '',
    options.value ? `data-code-art-value="${escapeAttribute(options.value)}"` : '',
    options.parentClass ? `data-code-art-parent-class="${escapeAttribute(options.parentClass)}"` : '',
  ].filter(Boolean);
  return `<span ${attributes.join(' ')}>${fallbackHtml}</span>`;
}

function hydrateSlot(slot: HTMLElement, codeArtHost: CodeArtHost): void {
  const recipe = slot.dataset.codeArt as CodeDrawnRecipeId;
  const svg = codeArtHost.build(recipe, {
    pose: slot.dataset.codeArtPose as CodeArtBuildOptions['pose'],
    state: slot.dataset.codeArtState as CodeArtState | undefined,
    variant: slot.dataset.codeArtVariant as CodeArtBuildOptions['variant'],
    value: slot.dataset.codeArtValue,
  });
  if (!svg) return;
  slot.replaceChildren(svg);
  slot.dataset.codeArtReady = '1';
  const parentClass = slot.dataset.codeArtParentClass;
  if (parentClass) slot.parentElement?.classList.add(parentClass);
}

/** Draw every pending slot under `root`. Safe to call again after each render. */
export function hydrateCodeArt(root: ParentNode): void {
  if (!host) return;
  const pending = root.querySelectorAll<HTMLElement>('[data-code-art]:not([data-code-art-ready])');
  for (const slot of pending) hydrateSlot(slot, host);
}

/** Redraw themed SVG slots after the effective colour theme changes. */
export function refreshCodeArtEnemies(root: ParentNode): void {
  if (!host) return;
  for (const slot of root.querySelectorAll<HTMLElement>('[data-code-art^="enemy.act1."], [data-code-art^="card."], [data-code-art="campfire"], [data-code-art^="relic."], [data-code-art^="potion."], [data-code-art="hero.rurik"]')) hydrateSlot(slot, host);
}

/** Change a combat pose in place without remounting the battlefield. */
export function setEnemyCodeArtPose(root: ParentNode | null, pose: NonNullable<CodeArtBuildOptions['pose']>): void {
  const slot = root?.querySelector<HTMLElement>('[data-code-art^="enemy.act1."]');
  if (!slot || !host) return;
  slot.dataset.codeArtPose = pose;
  hydrateSlot(slot, host);
}

/** Change the shipped hero drawing without remounting combat. */
export function setHeroCodeArtPose(slot: HTMLElement, pose: NonNullable<CodeArtBuildOptions['pose']>): void {
  if (slot.dataset.codeArt !== 'hero.rurik' || !host) return;
  slot.dataset.codeArtPose = pose;
  hydrateSlot(slot, host);
}
