import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CARDS } from '../../src/data/cards';
import { CHARACTERS } from '../../src/data/characters';
import { CURSES } from '../../src/data/curses';
import { ENEMIES } from '../../src/data/enemies';
import { POTIONS } from '../../src/data/potions';
import { RELICS } from '../../src/data/relics';
import { SLICE_MAP, sliceEncounter } from '../../src/slice/run/map';
import { HERO_RECIPES, MONSTER_RECIPES } from '../../src/slice/ui/battleModel';
import { EVENT_SCENE_BY_ID, REQUIRED_ART_ASSET_KEYS } from '../../src/ui/assets';
import {
  ENEMY_RECIPES,
  HERO_RECIPES as HERO_RECIPE_IDS,
  lookupArt,
  resolveArt,
  type ArtRef,
} from '../../src/ui/artLookup';

type DataKind = 'card' | 'enemy' | 'relic' | 'potion' | 'hero';

/** Every content id in src/data, plus every registered asset key. */
function allRefs(): ArtRef[] {
  const tables: Record<DataKind, Record<string, unknown>> = {
    card: { ...CARDS, ...CURSES },
    enemy: ENEMIES,
    relic: RELICS,
    potion: POTIONS,
    hero: CHARACTERS,
  };
  const refs: ArtRef[] = [];
  for (const [kind, table] of Object.entries(tables)) {
    for (const id of Object.keys(table)) refs.push({ kind: kind as DataKind, id });
  }
  const assetKeys = new Set([...REQUIRED_ART_ASSET_KEYS, ...Object.values(EVENT_SCENE_BY_ID)]);
  for (const key of assetKeys) refs.push({ kind: 'asset', key });
  return refs;
}

function describeRef(ref: ArtRef): string {
  return ref.kind === 'asset' ? `asset ${ref.key}` : `${ref.kind} ${ref.id}`;
}

describe('art lookup', () => {
  it('finds an SVG, a webp or an emoji for every content id', () => {
    for (const ref of allRefs()) {
      const sources = lookupArt(ref);
      const hasArt = Boolean(sources.svg || sources.image || sources.emoji);
      expect(hasArt, `no art for ${describeRef(ref)}`).toBe(true);
    }
  });

  it('gives every enemy and boss a drawing or a webp, not just an emoji', () => {
    for (const id of Object.keys(ENEMIES)) {
      const sources = lookupArt({ kind: 'enemy', id });
      expect(Boolean(sources.svg || sources.image), `enemy ${id} has no SVG or webp`).toBe(true);
    }
  });

  it('keeps the 12 emoji-only faces on their emoji in the shipped game', () => {
    const emojiOnly = [
      ...['cu_silence', 'cu_heavy_beat', 'cu_stage_fright'].map((id) => ({ kind: 'card', id }) as const),
      ...['shieldCharm', 'coinPouch', 'morningSpark', 'luckyDraw'].map((id) => ({ kind: 'relic', id }) as const),
      ...Object.keys(POTIONS).map((id) => ({ kind: 'potion', id }) as const),
    ];
    for (const ref of emojiOnly) {
      expect(resolveArt(ref, 'shipped').source, describeRef(ref)).toBe('emoji');
    }
  });

  it('never picks code-drawn art for the shipped game', () => {
    for (const ref of allRefs()) {
      expect(resolveArt(ref, 'shipped').source, describeRef(ref)).not.toBe('svg');
    }
  });

  it('draws slimeWeak from its recipe in the slice and from its webp in the shipped game', () => {
    const slime = { kind: 'enemy', id: 'slimeWeak' } as const;
    expect(resolveArt(slime, 'shipped').source).toBe('image');
    expect(resolveArt(slime, 'slice')).toEqual({ source: 'svg', recipe: 'monster.slime' });
  });

  it('draws every enemy a slice run can meet, so production never needs a stand-in', () => {
    const defIds = new Set<string>();
    for (const node of SLICE_MAP.flat()) {
      for (const id of sliceEncounter(node.id)?.enemyIds ?? []) {
        defIds.add(id);
        const summon = ENEMIES[id]?.pattern.find((step) => step.summon)?.summon;
        if (summon) defIds.add(summon);
      }
    }
    expect(defIds.size).toBeGreaterThan(0);
    for (const id of defIds) {
      expect(resolveArt({ kind: 'enemy', id }, 'slice', { dev: true }).source, `enemy ${id}`).toBe('svg');
    }
  });

  it('shows a visible placeholder in dev and the webp in production for an enemy with no drawing', () => {
    const ember = { kind: 'enemy', id: 'ember' } as const;
    expect(ENEMY_RECIPES.ember).toBeUndefined();
    expect(resolveArt(ember, 'slice', { dev: true })).toEqual({ source: 'placeholder', label: 'missing art' });
    expect(resolveArt(ember, 'slice', { dev: false }).source).toBe('image');
  });

  it('reports an unknown id as no art, never as another id', () => {
    const unknown = { kind: 'enemy', id: 'constructor' } as const;
    expect(resolveArt(unknown, 'shipped')).toEqual({ source: 'none' });
    expect(resolveArt(unknown, 'slice', { dev: false })).toEqual({ source: 'none' });
  });

  it('only names recipes the slice can draw', () => {
    for (const recipe of Object.values(ENEMY_RECIPES)) {
      expect(MONSTER_RECIPES[recipe], `recipe ${recipe}`).toBeDefined();
    }
    for (const recipe of Object.values(HERO_RECIPE_IDS)) {
      expect(HERO_RECIPES[recipe], `recipe ${recipe}`).toBeDefined();
    }
  });

  it('maps every UI id to an existing slice recipe', () => {
    const paths = [
      'node.fight', 'node.rest', 'node.boss', 'chip.attack', 'chip.block',
      'chip.heavy', 'chip.multiHit', 'chip.summon', 'title.mark',
      'a02/frame.attack', 'a02/frame.block', 'a02/frame.skill',
      'a06/cast.token.initial', 'a06/cast.token.final', 'a06/cast.token.tone', 'a06/cast.choice',
      'a08/campfire', 'a08/end.screen', 'a08/sticker.frame',
    ];
    for (const path of paths) {
      const recipe = JSON.parse(readFileSync(`src/slice/render/recipes/${path}.json`, 'utf8')) as { id: string };
      const id = path.split('/').at(-1) as import('../../src/ui/artLookup').UiArtId;
      expect(recipe.id).toBe(id);
      expect(lookupArt({ kind: 'ui', id })).toEqual({ svg: id });
      expect(resolveArt({ kind: 'ui', id }, 'shipped', { policy: 'default' })).toEqual({ source: 'none' });
    }
  });

  it('is the only code that reads the art registry tables by id', () => {
    const registryRead = /\b(?:ART_ASSETS|RELIC_ART|CARD_ART|ENEMY_ART_BY_DEF_ID)\s*\[/;
    const allowed = new Set(['assets.ts', 'artLookup.ts']);
    function scan(dir: string): void {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const path = join(dir, entry.name);
        if (entry.isDirectory()) scan(path);
        else if (path.endsWith('.ts') && !allowed.has(entry.name)) {
          expect(readFileSync(path, 'utf8'), path).not.toMatch(registryRead);
        }
      }
    }
    scan('src/ui');
    scan('src/slice');
  });
});
