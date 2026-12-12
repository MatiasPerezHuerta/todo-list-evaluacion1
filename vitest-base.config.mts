import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    pool: 'threads',
    maxWorkers: 1,
    fileParallelism: false,
    testTimeout: 30000,
    hookTimeout: 30000,
    coverage: {
      provider: 'v8',
      reportsDirectory: 'coverage',
      reporter: ['text', 'text-summary', 'html', 'lcov'],
      exclude: [
        'src/test-setup.ts',
        'src/main.ts',
        'src/environments/**',
        '**/*.module.ts',
        '**/*.spec.ts',
        '**/*.d.ts',
      ],
    },
  },
});
