// pnpm check:sdk
// API-09: looks at the client as npm would give it to somebody. Packs sdk/, looks at what is in it, installs it into an
// empty project without the network, runs a program with it outside of Retro-Term, and has TypeScript read its types.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const sdk = join(root, 'sdk')
const FILES = ['LICENSE', 'README.md', 'package.json', 'retro-term.d.mts', 'retro-term.mjs']

/** What a game does: it asks where it is, and goes on when the monitor is not there. */
const PROGRAM = `import { connect, followMonitor, isRetroTerm, markPart } from 'retro-term-sdk'
if (isRetroTerm()) throw new Error('This is no Retro-Term')
const code = await connect({ name: 'game' }).then(() => 'connected', (error) => error.code)
if (code !== 'OUTSIDE') throw new Error('Expected OUTSIDE, got ' + code)
// Without tmux it has the whole screen, and there is nothing to mark.
markPart({ protocol: 1 }, { env: {} })()
// There is no terminal either, so nobody is asked, and what comes in is what is typed. Then the program ends by itself.
const { input } = followMonitor({ name: 'game' }, () => { throw new Error('There is no monitor here') })
let typed = ''
for await (const keys of input) typed += keys
if (typed !== 'wasd') throw new Error('Expected wasd, got ' + typed)
`
const TYPED = `import { connect, followMonitor, isRetroTerm, markPart, type Monitor } from 'retro-term-sdk'
const monitor = isRetroTerm() ? await connect({ name: 'game' }).catch(() => undefined) : undefined
await monitor?.set({ phosphor: 'green', load: 0.9 })
// @ts-expect-error there is no such phosphor
await monitor?.set({ phosphor: 'pink' })
const takeAway: (() => void) | null | undefined = monitor && markPart(monitor, { env: { TERM: 'tmux-256color' } })
takeAway?.()
// @ts-expect-error there is nothing to mark without a monitor
markPart()
let light: Monitor | undefined
const following = followMonitor({ name: 'harbour' }, (found) => { light = found })
let keys = 0
following.input.on('data', (typed) => { keys += typed.length })
following.input.on('data', (typed: string) => { keys += typed.charCodeAt(0) })
light?.tell('effect.play', { name: 'glitch' })
await following.close()
// @ts-expect-error a listener has to be there
followMonitor({ name: 'harbour' })
`

const folder = mkdtempSync(join(tmpdir(), 'retro-term-sdk-'))
const run = (command, args, cwd = folder, input = '') => {
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^(RETRO_TERM_|npm_)/.test(name)))
  return execFileSync(command, args, { cwd, env: { ...env, npm_config_cache: join(folder, 'cache') }, encoding: 'utf8', input, stdio: ['pipe', 'pipe', 'inherit'] })
}
const ensure = (isSo, problem) => { if (!isSo) throw new Error(problem) }

try {
  const manifest = JSON.parse(readFileSync(join(sdk, 'package.json'), 'utf8'))
  ensure(manifest.private !== true, 'sdk/package.json says "private", so npm would refuse it')

  run('npm', ['pack', '--silent', '--pack-destination', folder], sdk)
  const archive = `${manifest.name}-${manifest.version}.tgz`
  const packed = run('tar', ['-tzf', archive]).trim().split('\n').map((path) => path.replace('package/', '')).sort()
  ensure(packed.join() === FILES.join(), `The package should have ${FILES.join(', ')}. It has ${packed.length} files: ${packed.slice(0, 12).join(', ')}`)
  console.log(`${archive}: ${packed.join(', ')}`)

  writeFileSync(join(folder, 'package.json'), JSON.stringify({ name: 'game', private: true, type: 'module' }))
  run('npm', ['install', '--offline', '--no-audit', '--no-fund', `./${archive}`])
  writeFileSync(join(folder, 'game.mjs'), PROGRAM)
  const said = run(process.execPath, ['game.mjs'], folder, 'wasd')
  ensure(said === '', `Nobody asked, and yet it wrote ${JSON.stringify(said)}`)
  console.log('It can be installed, and a program goes on without Retro-Term.')

  writeFileSync(join(folder, 'typed.mts'), TYPED)
  run(process.execPath, [join(root, 'node_modules/typescript/bin/tsc'), '--noEmit', '--strict', '--module', 'nodenext', '--target', 'es2023', 'typed.mts'])
  console.log('TypeScript finds its types.')
} finally {
  rmSync(folder, { recursive: true, force: true })
}
