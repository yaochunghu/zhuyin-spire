import { describe, expect, it } from 'vitest';
import { SLICE_CONFIG } from '../../../src/slice/run/config';
import { fixture } from '../../fixtures/content-gates/g5-broken';
import { checkG5 } from '../../support/contentGates/g5Reward';
import { getRealData } from '../../support/contentGates/realData';

let realData: ReturnType<typeof getRealData>;

function loadRealData(): ReturnType<typeof getRealData> {
  realData ??= getRealData();
  return realData;
}

describe('G5 reward offer gate', () => {
  it('reports the broken offer seed and unseen-card rule', () => {
    const lines = checkG5(fixture);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({
      gate: 'G5',
      item: 'offer seed 11',
      rule: `at most ${SLICE_CONFIG.rewards.maxUnseen} unseen symbol`,
    });
  });

  it('checks 1,000 seeded offers across each real deck state and reports edge behavior', async () => {
    const real = await loadRealData();
    expect(checkG5(real.offers)).toEqual([]);
    expect(real.edges).toEqual(expect.arrayContaining([
      expect.stringContaining('owned-nothing: threw'),
      expect.stringContaining('full-pool: returned'),
    ]));
  });

  it('rejects a mutated offer with two unseen cards', async () => {
    const real = await loadRealData();
    const pool = [...SLICE_CONFIG.rewards.cardPool];
    const deck = [pool[0]!];
    const mutated = {
      seed: 9090,
      deck,
      offer: [pool[0]!, pool[1]!, pool[2]!],
      pool,
      maxUnseen: SLICE_CONFIG.rewards.maxUnseen,
    };
    expect(real.offers.length).toBeGreaterThan(0);
    expect(checkG5([mutated])).toEqual(expect.arrayContaining([
      expect.objectContaining({
        gate: 'G5',
        item: 'offer seed 9090',
        rule: `at most ${SLICE_CONFIG.rewards.maxUnseen} unseen symbol`,
      }),
    ]));
  });
});
