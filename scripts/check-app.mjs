// pnpm check:app <Retro-Term-….zip | Retro-Term.app>
// APP-19: looks at the packed app as somebody gets it. Unpacks it, checks the signature and that nothing is missing, starts
// it in a hidden window with a home folder of its own, and has its shell work something out.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron } from '@playwright/test'

const [given] = process.argv.slice(2)
if (given === undefined || !existsSync(given)) {
  console.error('Usage: pnpm check:app <file.zip or Retro-Term.app>')
  process.exit(2)
}

const run = (command, ...args) => execFileSync(command, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }).trim()
const ensure = (isSo, problem) => { if (!isSo) throw new Error(problem) }

const folder = mkdtempSync(join(tmpdir(), 'retro-term-app-'))
try {
  let bundle = resolve(given)
  if (given.endsWith('.zip')) {
    run('ditto', '-x', '-k', bundle, folder)
    bundle = join(folder, 'Retro-Term.app')
  }
  const contents = join(bundle, 'Contents')

  run('codesign', '--verify', '--deep', '--strict', bundle)
  console.log('The signature fits.')

  const { version } = JSON.parse(readFileSync(resolve(import.meta.dirname, '../package.json'), 'utf8'))
  const packed = run('plutil', '-extract', 'CFBundleShortVersionString', 'raw', join(contents, 'Info.plist'))
  ensure(packed === version, `The app says it is ${packed}, package.json says ${version}`)
  // The build goes on without the addon, for people without a compiler. What is given to others has it.
  for (const part of ['app.asar.unpacked/out/native/retro-term.node', 'Retro-Term.sdef']) {
    ensure(existsSync(join(contents, 'Resources', part)), `${part} is missing`)
  }
  console.log(`Version ${version}, with addon and dictionary.`)

  const home = join(folder, 'home')
  mkdirSync(home)
  const app = await _electron.launch({
    executablePath: join(contents, 'MacOS/Retro-Term'),
    args: ['--use-mock-keychain'],
    env: { PATH: '/usr/bin:/bin', HOME: home, RETRO_TERM_E2E: '1', RETRO_TERM_USER_DATA: join(folder, 'data'), RETRO_TERM_SHELL: '/bin/bash' },
  })
  try {
    const page = await app.firstWindow()
    await page.waitForSelector('html[data-screen=terminal][data-state=running]')
    await page.keyboard.type('echo "answer $((40 + 2))"\n')
    await page.getByRole('log').filter({ hasText: 'answer 42' }).waitFor({ state: 'attached' })
    console.log('It starts, draws, and its shell answers.')
  } finally {
    await app.close()
  }
} finally {
  rmSync(folder, { recursive: true, force: true })
}
