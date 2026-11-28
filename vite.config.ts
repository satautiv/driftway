import { defineConfig } from 'vite';

// The base path comes from the environment so the GitHub Pages path
// (/<repo-name>/) is set by the deploy workflow, not hard-coded.
export default defineConfig({
  base: process.env['VITE_BASE'] ?? '/',
});
