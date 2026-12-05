import { drawPrimitive, type Primitive } from './primitives';
import { roles } from './theme';

/**
 * Renderer for Art's foot-anchored packs (VS-A02 card frames, VS-A03 hero,
 * VS-A04 monsters). Each pack is drawn against its OWN part table: the packs
 * reuse part ids (`group`, `mouthO`, `shadow`, `eye`...) with different shapes,
 * and several of those ids are also hand-coded demo parts in parts.ts, so they
 * are never merged into the global PARTS map.
 *
 * Semantics follow Art's reference renderer (VS-A04 preview.html drawNode /
 * applyPose) and RECIPE_NOTES:
 * - node transform is translate(at) rotate(angle) scale(sx sy);
 * - a node draws its part art first, then its children sorted by z (stable);
 * - pose `angle` / `scale` / `scaleX` / `scaleY` / `part` / `visible` / `params`
 *   replace the base value, `x` / `y` are added to `at`;
 * - the root is translated to `anchor.foot` (trees are foot-relative);
 * - `idle` sine loops are added on top of the posed value by tick().
 * `states`, `control`, `aliases` and `notes` are ignored.
 *
 * VS-A06 (cast panel) poses give only the params they change (the 聲調 token's
 * `pressed` face sets fill and w, not stroke), and Art's VS-A06 preview.html
 * applyPose merges them over the base. Those packs pass `params: 'merge'`;
 * every other pack keeps the replace rule.
 */
export interface ArtNode {
  id: string;
  part: string;
  at?: [number, number];
  angle?: number;
  scale?: number;
  scaleX?: number;
  scaleY?: number;
  z?: number;
  visible?: boolean;
  params?: Record<string, unknown>;
  children?: ArtNode[];
}
export interface PoseOverride {
  x?: number;
  y?: number;
  angle?: number;
  scale?: number;
  scaleX?: number;
  scaleY?: number;
  part?: string;
  visible?: boolean;
  params?: Record<string, unknown>;
}
export interface IdleLoop { node: string; prop: 'angle' | 'x' | 'y' | 'scaleX' | 'scaleY'; amp: number; hz: number; phase?: number }
export interface ArtRecipe {
  id: string;
  viewBox: [number, number, number, number];
  anchor?: { foot: [number, number] };
  size?: { designBodyH?: number; board?: number };
  root: ArtNode;
  poses?: Record<string, Record<string, PoseOverride>>;
  idle?: IdleLoop[];
}
export type PartTable = Record<string, { primitives: Primitive[] }>;

/** `hero.accent` may appear only in 共鳴武者 recipes (RECIPE_SPEC; VS-A03 §3). */
export const HERO_ACCENT_RECIPES: ReadonlySet<string> = new Set(['hero.rurik']);

const ns = 'http://www.w3.org/2000/svg';
const PAINT_KEYS = ['fill', 'stroke'] as const;

export function partTable(pack: unknown): PartTable {
  const parts = (pack as { parts?: unknown }).parts;
  if (!parts || typeof parts !== 'object') throw new Error('Invalid slice part pack');
  return parts as PartTable;
}

/** Apply a named pose and the foot anchor to a copy of the tree. */
export type ParamRule = 'replace' | 'merge';

export function posedTree(recipe: ArtRecipe, pose?: string, params: ParamRule = 'replace'): ArtNode {
  const tree = structuredClone(recipe.root);
  const patch = pose ? recipe.poses?.[pose] : undefined;
  if (pose && recipe.poses && !patch) throw new Error(`Unknown slice art pose: ${pose}`);
  if (patch) {
    const walk = (node: ArtNode): void => {
      const over = patch[node.id];
      if (over) {
        if (over.part !== undefined) node.part = over.part;
        if (over.visible !== undefined) node.visible = over.visible;
        if (over.params !== undefined) {
          node.params = params === 'merge' ? { ...node.params, ...structuredClone(over.params) } : structuredClone(over.params);
        }
        if (over.angle !== undefined) node.angle = over.angle;
        if (over.scale !== undefined) node.scale = over.scale;
        if (over.scaleX !== undefined) node.scaleX = over.scaleX;
        if (over.scaleY !== undefined) node.scaleY = over.scaleY;
        if (over.x !== undefined || over.y !== undefined) {
          const at = node.at ?? [0, 0];
          node.at = [at[0] + (over.x ?? 0), at[1] + (over.y ?? 0)];
        }
      }
      node.children?.forEach(walk);
    };
    walk(tree);
  }
  const foot = recipe.anchor?.foot;
  if (foot) tree.at = [foot[0] + (tree.at?.[0] ?? 0), foot[1] + (tree.at?.[1] ?? 0)];
  return tree;
}

function checkPaint(recipeId: string, prim: Primitive, params: Record<string, unknown>): void {
  for (const key of PAINT_KEYS) {
    let value: unknown = prim[key];
    if (typeof value === 'string' && value.startsWith('$')) value = params[value.slice(1)];
    // Art's preview treats a missing or null paint, "none" and "0" as no paint.
    if (value === undefined || value === null || value === 'none' || value === '0') continue;
    if (typeof value !== 'string' || !roles.has(value)) throw new Error(`Unknown slice colour role in ${recipeId}`);
    if (value === 'hero.accent' && !HERO_ACCENT_RECIPES.has(recipeId)) {
      throw new Error(`hero.accent is only for 共鳴武者 recipes, not ${recipeId}`);
    }
  }
}

interface Placed { node: ArtNode; group: SVGGElement }

function transform(x: number, y: number, angle: number, sx: number, sy: number): string {
  return `translate(${x} ${y}) rotate(${angle}) scale(${sx} ${sy})`;
}

function baseScale(node: ArtNode): [number, number] {
  const s = node.scale ?? 1;
  return [node.scaleX ?? s, node.scaleY ?? s];
}

export interface ArtFigure {
  readonly svg: SVGSVGElement;
  readonly pose: string;
  setPose(pose: string): void;
  /** Play the idle loops at `seconds`. Callers skip this under reduced motion. */
  tick(seconds: number): void;
  /** Back to the static key pose (no idle offsets). */
  still(): void;
}

/** Draw a recipe against its own part table, in Art's draw order. */
export function renderArt(recipe: ArtRecipe, parts: PartTable, opts: { pose?: string; params?: ParamRule } = {}): ArtFigure {
  const svg = document.createElementNS(ns, 'svg') as SVGSVGElement;
  svg.setAttribute('viewBox', recipe.viewBox.join(' '));
  svg.setAttribute('xmlns', ns);
  svg.dataset.recipe = recipe.id;
  const placed = new Map<string, Placed>();
  let pose = opts.pose ?? 'idle';

  const draw = (node: ArtNode, parent: Element): void => {
    if (node.visible === false) return;
    const part = parts[node.part];
    if (!part) throw new Error(`Unknown slice part ${node.part} in ${recipe.id}`);
    const group = document.createElementNS(ns, 'g') as SVGGElement;
    const [sx, sy] = baseScale(node);
    group.setAttribute('transform', transform(node.at?.[0] ?? 0, node.at?.[1] ?? 0, node.angle ?? 0, sx, sy));
    group.dataset.node = node.id;
    const params = node.params ?? {};
    for (const prim of part.primitives) {
      checkPaint(recipe.id, prim, params);
      group.append(drawPrimitive(prim, params));
    }
    const kids = (node.children ?? []).map((n, i) => ({ n, i }));
    kids.sort((a, b) => (a.n.z ?? 0) - (b.n.z ?? 0) || a.i - b.i);
    for (const { n } of kids) draw(n, group);
    placed.set(node.id, { node, group });
    parent.append(group);
  };

  const build = (): void => {
    svg.replaceChildren();
    placed.clear();
    svg.dataset.pose = pose;
    draw(posedTree(recipe, pose, opts.params), svg);
  };

  const apply = (seconds: number | null): void => {
    const offsets = new Map<string, { angle: number; x: number; y: number; sx: number; sy: number }>();
    for (const loop of recipe.idle ?? []) {
      if (!placed.has(loop.node)) continue;
      const v = seconds === null ? 0 : loop.amp * Math.sin(2 * Math.PI * loop.hz * seconds + (loop.phase ?? 0));
      const o = offsets.get(loop.node) ?? { angle: 0, x: 0, y: 0, sx: 0, sy: 0 };
      if (loop.prop === 'angle') o.angle += v;
      else if (loop.prop === 'x') o.x += v;
      else if (loop.prop === 'y') o.y += v;
      else if (loop.prop === 'scaleX') o.sx += v;
      else o.sy += v;
      offsets.set(loop.node, o);
    }
    for (const [id, o] of offsets) {
      const { node, group } = placed.get(id)!;
      const [sx, sy] = baseScale(node);
      group.setAttribute('transform', transform(
        (node.at?.[0] ?? 0) + o.x, (node.at?.[1] ?? 0) + o.y, (node.angle ?? 0) + o.angle, sx + o.sx, sy + o.sy,
      ));
    }
  };

  build();
  return {
    svg,
    get pose() { return pose; },
    setPose(next: string) {
      if (next === pose) return;
      pose = next;
      build();
    },
    tick(seconds: number) {
      if (Number.isFinite(seconds)) apply(seconds);
    },
    still() { apply(null); },
  };
}
