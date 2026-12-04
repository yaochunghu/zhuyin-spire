import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['scripts/slice-sim-entry.test.ts'],
    reporters: ['dot'],
    disableConsoleIntercept: false,
    testTimeout: 180_000,
  },
});
