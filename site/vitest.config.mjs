import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['scripts/*.test.mts'],
    coverage: {
      enabled: true,
      reporter: ['text'],
      thresholds: { lines: 80, statements: 80, functions: 80, branches: 70 },
    },
  },
});
