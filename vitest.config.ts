import { defineConfig, mergeConfig } from 'vitest/config';
import viteConfig from './vite.config.ts';

export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      // Engine and solver are pure, so Node is the default. DOM tests opt in with
      // a `// @vitest-environment happy-dom` comment at the top of the file.
      environment: 'node',
      include: ['tests/**/*.test.ts'],
      benchmark: { include: ['tests/**/*.bench.ts'] },
      coverage: {
        provider: 'v8',
        include: ['src/**/*.ts'],
        reporter: ['text-summary', 'html'],
      },
    },
  }),
);
