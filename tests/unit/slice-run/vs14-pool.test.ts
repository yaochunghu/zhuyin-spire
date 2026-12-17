import { describe, expect, it } from 'vitest';
import { isRyuuSliceEnabled, isSliceEnabled } from '../../../src/slice/flag';
import { RYUU_CARD_POOL, RYUU_CAST_CELLS, RYUU_STARTER_DECK } from '../../../src/slice/run/ryuuPool';
import { createSliceRun } from '../../../src/slice/run/run';

describe('VS-14 isolated roster and flag', () => {
  const empty = { getItem: () => null } as unknown as Storage;
  it('defaults off independently of the existing slice', () => {
    expect(isRyuuSliceEnabled('', empty)).toBe(false);
    expect(isRyuuSliceEnabled('?slice=1', empty)).toBe(false);
    expect(isSliceEnabled('?slice=1', empty)).toBe(true);
    expect(isRyuuSliceEnabled('?slice.ryuu=1', empty)).toBe(true);
    expect(isSliceEnabled('?slice.ryuu=1', empty)).toBe(false);
    expect(createSliceRun(123).deck).not.toContain('ab_m001');
  });
  it('defines the specified cards and cells', () => {
    expect(RYUU_STARTER_DECK.filter(id => id === 'ab_m001')).toHaveLength(5);
    expect(RYUU_STARTER_DECK.filter(id => id === 'ab_m002')).toHaveLength(4);
    expect(RYUU_STARTER_DECK.filter(id => id === 'ab_m003')).toHaveLength(1);
    expect(Object.keys(RYUU_CAST_CELLS)).toEqual([...RYUU_CARD_POOL]);
    expect(RYUU_CAST_CELLS.ab_m005).toEqual({ family: 'add20', tier: 2 });
  });
});
