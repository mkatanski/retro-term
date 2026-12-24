import { spawnSync } from 'node:child_process'
import { chmodSync, existsSync, readdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'

const require = createRequire(import.meta.url)

/** The package manager drops the execute bit; without it every spawn fails with "posix_spawnp failed". */
function fixSpawnHelper() {
  const prebuilds = join(dirname(require.resolve('node-pty/package.json')), 'prebuilds')
  if (!existsSync(prebuilds)) return
  for (const platform of readdirSync(prebuilds)) {
    const helper = join(prebuilds, platform, 'spawn-helper')
    if (existsSync(helper)) chmodSync(helper, 0o755)
  }
}

/** Electron 45 no longer downloads its binary on install. */
function installElectronBinary() {
  const electronDir = dirname(require.resolve('electron/package.json'))
  if (existsSync(join(electronDir, 'path.txt'))) return
  const result = spawnSync(process.execPath, [join(electronDir, 'install.js')], { stdio: 'inherit' })
  if (result.status !== 0) process.exit(result.status ?? 1)
}

fixSpawnHelper()
installElectronBinary()
