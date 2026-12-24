// pnpm shot <scene[?option=value&...]> <out.png> [width] [height]
import { mkdirSync, realpathSync, rmSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { _electron } from '@playwright/test'
import { createServer } from 'vite'

const [target, out, width = '1283', height = '861'] = process.argv.slice(2)
if (!target || !out) {
  console.error('Usage: pnpm shot <scene[?option=value]> <out.png> [width] [height]')
  process.exit(2)
}
const [scene, query = ''] = target.split('?')
const root = resolve(import.meta.dirname, '..')
const TIMEOUT = 20_000
const cacheDir = resolve(root, `.vite-cache/lab-${process.pid}`)

const server = await createServer({
  configFile: false,
  root: resolve(root, 'src/renderer'),
  cacheDir,
  resolve: { alias: { '@shared': resolve(root, 'src/shared'), '@renderer': resolve(root, 'src/renderer') } },
  // In a git worktree node_modules is a link to the main checkout, which Vite would refuse to serve from.
  server: { host: '127.0.0.1', port: 0, hmr: false, watch: null, fs: { allow: [root, realpathSync(resolve(root, 'node_modules'))] } },
  logLevel: 'error',
})
await server.listen()
const { port } = server.httpServer.address()

let failed = false
const app = await _electron.launch({
  args: [resolve(root, 'scripts/lab-main.cjs')],
  env: { ...process.env, LAB_WIDTH: width, LAB_HEIGHT: height, LAB_URL: `http://127.0.0.1:${port}/lab.html?scene=${scene}&${query}` },
})
try {
  const page = await app.firstWindow()
  page.on('console', (message) => {
    if (message.text().includes('Electron Security Warning')) return
    if (message.type() === 'error' || message.type() === 'warning') console.error(`[${message.type()}] ${message.text()}`)
    if (message.type() === 'error') failed = true
  })
  await page.waitForSelector('html[data-lab]', { state: 'attached', timeout: TIMEOUT })
  if ((await page.getAttribute('html', 'data-lab')) !== 'ready') failed = true
  mkdirSync(dirname(resolve(out)), { recursive: true })
  await page.screenshot({ path: resolve(out), timeout: TIMEOUT })
  console.log(`${failed ? 'FAILED, see errors above; ' : ''}wrote ${resolve(out)}`)
} finally {
  await app.close()
  await server.close()
  rmSync(cacheDir, { recursive: true, force: true })
}
process.exit(failed ? 1 : 0)
