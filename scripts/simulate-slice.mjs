import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const dir = mkdtempSync(join(tmpdir(), 'zhuyin-slice-sim-'));
try {
  const outputPath = join(dir, 'result');
  const result = spawnSync(process.execPath, [
    'node_modules/vitest/vitest.mjs',
    'run',
    '--config',
    'vitest.slice-sim.config.ts',
    '--configLoader',
    'runner',
  ], {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 4 * 1024 * 1024,
    env: {
      ...process.env,
      ZS_SLICE_ARGS: JSON.stringify(process.argv.slice(2)),
      ZS_SLICE_OUTPUT: outputPath,
    },
  });
  if (result.status !== 0) {
    process.stderr.write(result.stdout ?? '');
    process.stderr.write(result.stderr ?? '');
    process.exitCode = result.status ?? 1;
  } else {
    process.stdout.write(readFileSync(outputPath, 'utf8') + '\n');
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}
