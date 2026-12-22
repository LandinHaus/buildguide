import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/*.test.mjs'],
    // autoAttachSubprocess: the check CLI a test starts counts too
    coverage: {
      enabled: true,
      reporter: ['text'],
      autoAttachSubprocess: true,
      thresholds: { lines: 80, statements: 80, functions: 80, branches: 70 },
    },
  },
});
