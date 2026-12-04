import { createRig, type Rig } from './index';
import type { Theme } from './theme';
import type { PencilMode } from './pencil';
import attack from './recipes/chip.attack.json';
import block from './recipes/chip.block.json';
import heavy from './recipes/chip.heavy.json';
import multiHit from './recipes/chip.multiHit.json';
import summon from './recipes/chip.summon.json';

export const CHIP_KINDS = ['attack', 'block', 'heavy', 'multiHit', 'summon'] as const;
export type ChipKind = (typeof CHIP_KINDS)[number];

const RECIPES = { attack, block, heavy, multiHit, summon } as const;

type ChipRecipe = (typeof RECIPES)[ChipKind] & {
  viewBox?: number[];
  slots?: { value?: { box: number[]; fontSize?: number; fontWeight?: number; role?: string }; hint?: unknown };
};

const ns = 'http://www.w3.org/2000/svg';

/**
 * Render a VS-A05 intent chip. VS-04 itself does not show chips (fights are
 * VS-05). If a multi-hit chip is rendered, only the kid-facing total is drawn;
 * the N×M hint is never added (Lead, 2026-12-04: multiplication is not 一年級 math).
 */
export function createIntentChip(
  kind: ChipKind,
  opts: { value?: string; theme?: Theme; pencil?: PencilMode } = {},
): Rig {
  const recipe = RECIPES[kind] as ChipRecipe;
  const rig = createRig(recipe, { theme: opts.theme ?? 'light', pencil: opts.pencil ?? 'off' });
  const slot = recipe.slots?.value;
  if (opts.value !== undefined && slot?.box) {
    const [x, y, w, h] = slot.box;
    const text = document.createElementNS(ns, 'text');
    text.setAttribute('x', String(x + w / 2));
    text.setAttribute('y', String(y + h / 2));
    text.setAttribute('text-anchor', 'middle');
    text.setAttribute('dominant-baseline', 'central');
    text.setAttribute('font-size', String(slot.fontSize ?? 20));
    text.setAttribute('font-weight', String(slot.fontWeight ?? 700));
    text.setAttribute('fill', `var(--r-${(slot.role ?? 'ink').replaceAll('.', '-')})`);
    text.setAttribute('data-glyph', '');
    text.textContent = opts.value;
    rig.svg.append(text);
  }
  return rig;
}
