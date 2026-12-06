import { afterEach, expect, it } from 'vitest';
import { main } from '../../../scripts/simulate-slice.ts';

const saved = process.env.ZS_SLICE_ARGS;
afterEach(() => {
  if (saved === undefined) delete process.env.ZS_SLICE_ARGS;
  else process.env.ZS_SLICE_ARGS = saved;
});

// VS-08 AC5: `npm test` (CI) runs the engine sim on a small seed set, so the
// boss1 sequence assertions in scripts/simulate-slice.ts run on every PR.
// `npm run sim:slice` stays the full 200-seed run.
it('runs the slice engine sim with the boss checks (8 seeds per persona)', () => {
  process.env.ZS_SLICE_ARGS = JSON.stringify(['--seeds', '8']);
  const out = main();
  expect(out).toMatch(/^Seeds per persona: 8;/);
  const boss = out.split('\n').filter((line) => line.startsWith('boss '));
  expect(boss).toHaveLength(5);
  for (const line of boss) expect(line).toMatch(/^boss \S+: fights=\d+ phase2=\d+ summons=\d+$/);
  expect(boss.reduce((n, line) => n + Number(/fights=(\d+)/.exec(line)![1]), 0)).toBeGreaterThan(0);
}, 120_000);
