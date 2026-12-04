import { describe, expect, it } from 'vitest';
import { ENEMIES } from '../../../src/data/enemies';
import { createRunRng } from '../../../src/game/runRng';
import { SLICE_BOSS_ENEMY, SLICE_MAP, sliceEncounter } from '../../../src/slice/run/map';
import { offerSliceRewards, SLICE_CARD_POOL } from '../../../src/slice/run/rewards';

describe('slice content', () => {
  it('uses the fixed shipped encounters and boss', () => {
    expect(SLICE_MAP.map((row) => row.map((node) => node.id))).toEqual([
      ['slimePair'],
      ['swarmFodder', 'tankFodder'],
      ['slimeTriple'],
      ['rest'],
      ['boss'],
    ]);
    expect(sliceEncounter('slimePair')?.name).toBe('史萊姆雙人組');
    expect(sliceEncounter('swarmFodder')?.name).toBe('蝠與黏液');
    expect(sliceEncounter('tankFodder')?.name).toBe('石怪小隊');
    expect(sliceEncounter('slimeTriple')?.name).toBe('史萊姆小隊');
    expect(sliceEncounter('boss')?.name).toBe('塔守護獸');
    expect(ENEMIES[SLICE_BOSS_ENEMY]?.maxHp).toBe(42);
  });

  it('offers at most one new symbol across 1000 seeds', () => {
    const deck = ['bo', 'mo', 'po'];
    for (let seed = 0; seed < 1000; seed++) {
      const offer = offerSliceRewards(deck, createRunRng(seed).reward);
      expect(new Set(offer).size).toBe(3);
      expect(offer.every((id) => (SLICE_CARD_POOL as readonly string[]).includes(id))).toBe(true);
      expect(offer.filter((id) => !deck.includes(id)).length).toBeLessThanOrEqual(1);
    }
  });
});
