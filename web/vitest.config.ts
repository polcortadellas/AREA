import { defineConfig, mergeConfig } from 'vitest/config';

import viteConfig from './vite.config';

export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      environment: 'jsdom',
      setupFiles: ['./src/test/setup.ts'],
      include: ['src/**/*.test.{ts,tsx}', '../shared/src/**/*.test.ts'],
      restoreMocks: true,
      // Longer than asyncUtilTimeout in setup.ts, so a missing element is
      // reported as such and not as a test timeout.
      testTimeout: 20000,
    },
  }),
);
