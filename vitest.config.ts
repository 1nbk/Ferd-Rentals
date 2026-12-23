import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    testTimeout: 60000,
    hookTimeout: 60000,
    // One per slow file. They mostly wait for the online database, and this
    // stays well inside its connection limit.
    maxWorkers: 8,
    pool: 'threads',
  },
});
