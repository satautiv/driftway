import { copyFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';

/** GitHub Pages serves 404.html for unknown paths; make it the app, so deep links work. */
function spaFallback(): Plugin {
  let outDir = 'dist';
  return {
    name: 'driftway:404-fallback',
    apply: 'build',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
    },
    async closeBundle() {
      await copyFile(resolve(outDir, 'index.html'), resolve(outDir, '404.html'));
    },
  };
}

// The base path comes from the environment so the GitHub Pages path
// (/<repo-name>/) is set by the CI workflow, not hard-coded.
export default defineConfig({
  base: process.env.VITE_BASE ?? '/',
  plugins: [spaFallback()],
});
