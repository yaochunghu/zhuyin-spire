import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { expect, it } from 'vitest';

it('keeps the slice run off the shipped import path and boot', () => {
  const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory()
      ? files(join(dir, e.name))
      : /\.[cm]?[jt]sx?$/.test(e.name) ? [join(dir, e.name)] : [],
  );
  for (const file of files('src')) {
    const path = relative('src', file).replaceAll('\\', '/');
    if (path.startsWith('slice/') && path !== 'slice/boot.ts') continue;
    expect(readFileSync(file, 'utf8'), path)
      .not.toMatch(/(?:from\s*|import\s*\()['"][^'"]*slice\/run(?:\/|['"])/);
  }
});
