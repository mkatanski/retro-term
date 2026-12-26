import { resolve } from 'node:path'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  cacheDir: resolve(import.meta.dirname, '.vite-cache/vitest'),
  resolve: {
    alias: {
      '@shared': resolve(import.meta.dirname, 'src/shared'),
      '@renderer': resolve(import.meta.dirname, 'src/renderer'),
    },
  },
  test: {
    include: ['src/**/*.test.ts', 'sdk/examples/slack-water/**/*.test.mjs'],
    environment: 'node',
    testTimeout: 10_000,
  },
})
