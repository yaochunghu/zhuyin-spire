import { Rig } from './rig';
import type { Theme } from './theme';
import type { PencilMode } from './pencil';
export { Rig } from './rig';
export { loadRecipe, applyPose } from './recipe';
export type { Recipe, RecipeNode } from './recipe';
export type { Theme } from './theme';
export type { PencilMode } from './pencil';
export function createRig(recipe: unknown, options: {theme?:Theme|'inherit'; pencil?:PencilMode; seed?:string|number} = {}): Rig { return new Rig(recipe,options); }
