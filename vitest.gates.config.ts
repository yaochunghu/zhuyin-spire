import { defineConfig } from 'vitest/config';

/** Isolate real-data gate checks from the standard unit-test collection. */
export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/gates/**/*.test.ts'],
    clearMocks: true,
    disableConsoleIntercept: true,
  },
});
