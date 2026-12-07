import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import layoutSticker from '../../../src/slice/render/recipes/a08/layout.sticker.json';
import stickerFrame from '../../../src/slice/render/recipes/a08/sticker.frame.json';
import layoutEnd from '../../../src/slice/render/recipes/a08/layout.end.json';

const DIR = 'src/slice/render/recipes/a08';
const ASSET_HASHES: Record<string, string> = {
  // VS-A08 rev1
  'layout.sticker.json': 'd72f195ae9f3a6ddf12f782c195585c0f04bc99617d90d763ef1b69c54edfc10',
  'sticker.frame.json': '97f0690d0d8e9dfa1a3623196dfb6b8b586d09ab31af1f7e7807fcd530898246',
  'parts.part2.json': '127c9b9fd954784d5da663c1db9772d01c91cf5979a35378a5342b5efa2bb582',
  'layout.end.json': '89f3d0351d23bd40150e0419d02c651debdf4f39e2129d4c3428999c4982f19d',
  // Unchanged from VS-A08
  'end.screen.json': '3652fa46e147e9b4a4b308e8f0de089be9d7789b33897282e36ad7ca0108d3d7',
  'campfire.json': 'deae9b3d10e344396c8b6cfd2837b1409696f38aa8d99f52cb806f2f3da77d04',
  'layout.campfire.json': 'd74d7a5f7ce5cc3142e66779a7fb8f518423495486c53c8694e5bb1985d92d59',
};

type Slots = Record<string, { box?: number[]; region?: string; fontSize?: number; fontWeight?: number; role?: string }>;

describe('VS-A08 rev1 assets', () => {
  it('keeps the copied JSON at the QA sha256', () => {
    for (const [file, hash] of Object.entries(ASSET_HASHES)) {
      const body = readFileSync(`${DIR}/${file}`);
      expect(createHash('sha256').update(body).digest('hex'), file).toBe(hash);
    }
  });

  it('drops the per-sticker label: only the glyph slot, on a 160×164 sticker', () => {
    for (const [name, recipe] of [['layout.sticker', layoutSticker], ['sticker.frame', stickerFrame]] as const) {
      const slots = recipe.slots as Slots;
      expect(Object.keys(slots), name).toEqual(['glyph']);
      expect(slots.label, name).toBeUndefined();
      expect(recipe.viewBox, name).toEqual([0, 0, 160, 164]);
      expect(slots.glyph!.box, name).toEqual([30, 32, 100, 100]);
    }
  });

  it('adds gifts-column heading and praise slots to the end layout', () => {
    const slots = layoutEnd.slots as Slots;
    expect(slots.heading).toMatchObject({ region: 'gifts', fontSize: 14, fontWeight: 700, role: 'ink' });
    expect(slots.praise).toMatchObject({ region: 'gifts', fontSize: 20, fontWeight: 700, role: 'ink' });
    // Gifts-column typography, not boxes in the 360×440 end art.
    expect(slots.heading!.box).toBeUndefined();
    expect(slots.praise!.box).toBeUndefined();
    expect(Object.keys(slots)).toEqual(['hero', 'message', 'heading', 'praise']);
  });
});
