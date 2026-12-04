import { writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { main } from './simulate-slice.ts';

it('runs the slice simulator', () => {
  const output = main();
  if (process.env.ZS_SLICE_OUTPUT) writeFileSync(process.env.ZS_SLICE_OUTPUT, output);
  else console.log(output);
}, 300_000);
