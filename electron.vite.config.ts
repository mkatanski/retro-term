import { realpathSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig } from 'electron-vite'

const root = import.meta.dirname
const shared = { '@shared': resolve(root, 'src/shared') }

export default defineConfig(({ command }) => ({
  main: {
    cacheDir: resolve(root, '.vite-cache/main'),
    resolve: { alias: shared },
    build: { lib: { entry: resolve(root, 'src/main/main.ts'), formats: ['es'] } },
  },
  preload: {
    cacheDir: resolve(root, '.vite-cache/preload'),
    resolve: { alias: shared },
    build: {
      externalizeDeps: false,
      lib: { entry: resolve(root, 'src/preload/preload.ts'), formats: ['cjs'] },
      rollupOptions: { output: { entryFileNames: '[name].cjs' } },
    },
  },
  renderer: {
    root: resolve(root, 'src/renderer'),
    cacheDir: resolve(root, '.vite-cache/renderer'),
    resolve: { alias: { ...shared, '@renderer': resolve(root, 'src/renderer') } },
    server: { host: '127.0.0.1', fs: { allow: [root, realpathSync(resolve(root, 'node_modules'))] } },
    build: {
      target: 'chrome156',
      assetsInlineLimit: 0,
      rollupOptions: {
        input: {
          index: resolve(root, 'src/renderer/index.html'),
          ...(command === 'serve' ? { lab: resolve(root, 'src/renderer/lab.html') } : {}),
        },
      },
    },
  },
}))
