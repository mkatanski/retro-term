// node scripts/make-icon.mjs
// Builds build/icon.png (1024 px) and build/icon.icns from the lab scene `icon`: the monitor drawn by the real renderer.
// Small sizes are drawings of their own with fewer and larger parts, not the large one scaled down.
import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const build = resolve(root, 'build')
const FULL = 1024

/** Files of a macOS iconset: name, size in px, and which drawing it is cut from. */
const ICONSET = [
  ['icon_16x16.png', 16, 'tiny'],
  ['icon_16x16@2x.png', 32, 'small'],
  ['icon_32x32.png', 32, 'small'],
  ['icon_32x32@2x.png', 64, 'small'],
  ['icon_128x128.png', 128, 'full'],
  ['icon_128x128@2x.png', 256, 'full'],
  ['icon_256x256.png', 256, 'full'],
  ['icon_256x256@2x.png', 512, 'full'],
  ['icon_512x512.png', 512, 'full'],
  ['icon_512x512@2x.png', 1024, 'full'],
]

const run = (command, args) => execFileSync(command, args, { cwd: root, stdio: ['ignore', 'ignore', 'inherit'] })
const scaled = (from, size, to) => run('sips', ['-z', String(size), String(size), from, '--out', to])

const work = mkdtempSync(join(tmpdir(), 'retro-term-icon-'))
try {
  const drawings = {}
  for (const detail of new Set(ICONSET.map(([, , drawing]) => drawing))) {
    const shot = join(work, `${detail}.png`)
    // As many points as the icon has pixels: on a Retina display twice the pixels needed, which smooths the edges.
    run(process.execPath, [resolve(root, 'scripts/lab-shot.mjs'), `icon?detail=${detail}`, shot, String(FULL), String(FULL)])
    drawings[detail] = join(work, `${detail}-${FULL}.png`)
    scaled(shot, FULL, drawings[detail])
  }

  const iconset = join(work, 'icon.iconset')
  mkdirSync(iconset)
  mkdirSync(build, { recursive: true })
  for (const [name, size, detail] of ICONSET) scaled(drawings[detail], size, join(iconset, name))
  run('iconutil', ['--convert', 'icns', '--output', join(build, 'icon.icns'), iconset])
  copyFileSync(drawings.full, join(build, 'icon.png'))
  console.log(`wrote ${join(build, 'icon.png')} and ${join(build, 'icon.icns')}`)
} finally {
  rmSync(work, { recursive: true, force: true })
}
