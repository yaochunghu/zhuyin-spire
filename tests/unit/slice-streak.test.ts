import { expect, it } from 'vitest';
import { nextWrongStreak } from '../../scripts/simulate-slice.ts';

it('counts wrong casts across intervening non-cast actions and resets on a correct cast', () => {
  let streak = 0;
  let max = 0;
  for (const event of [false, false, 'rest', false, true, false] as const) {
    if (typeof event === 'boolean') streak = nextWrongStreak(streak, event);
    max = Math.max(max, streak);
  }
  expect(max).toBe(3);
  expect(streak).toBe(1);
});
