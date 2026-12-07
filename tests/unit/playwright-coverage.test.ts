import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from 'vitest';
import { minimatch } from 'minimatch';
import config from '../../playwright.config';

test('every e2e spec belongs to a Playwright project', () => {
  const root = resolve('tests/e2e');
  const matches = (patterns: string | RegExp | (string | RegExp)[] | undefined, file: string) =>
    patterns !== undefined && [patterns].flat().some((pattern) =>
      typeof pattern === 'string' ? minimatch(file, pattern, { matchBase: true }) : pattern.test(file),
    );
  const uncovered = readdirSync(root, { recursive: true })
    .filter((file) => file.endsWith('.spec.ts'))
    .filter((file) => !config.projects?.some((project) => {
      const path = resolve(root, file);
      return matches(project.testMatch ?? config.testMatch, path) &&
        !matches(project.testIgnore ?? config.testIgnore, path);
    }));
  expect(uncovered).toEqual([]);
});
