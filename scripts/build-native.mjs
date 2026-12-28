import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * Compiles native/ for both architectures into out/native/retro-term.node, or into the file that is named. What it can
 * do (AppleScript, pictures in shared memory, how an ssh was started) is an extra: without a compiler, or when it does not compile, the app is
 * built and runs without it.
 */
const root = fileURLToPath(new URL('..', import.meta.url))
const source = join(root, 'native')
const target = resolve(process.argv[2] ?? join(root, 'out/native/retro-term.node'))

function build() {
  // Nothing old may be packed by mistake.
  rmSync(target, { force: true })
  // Asked before clang is: without the tools, macOS would answer clang with a window that offers to install them.
  if (spawnSync('xcode-select', ['-p']).status !== 0) return 'there is no compiler: run xcode-select --install'
  // They come with Node, and Node-API is the same in Electron.
  const headers = join(dirname(dirname(process.execPath)), 'include/node')
  if (!existsSync(join(headers, 'node_api.h'))) return `this Node came without its headers (${headers})`
  mkdirSync(dirname(target), { recursive: true })
  const files = readdirSync(source).filter((name) => /\.[cm]$/.test(name)).map((name) => join(source, name))
  try {
    execFileSync('clang', [
      '-bundle', '-undefined', 'dynamic_lookup', '-arch', 'arm64', '-arch', 'x86_64', '-mmacosx-version-min=13.0',
      '-O2', '-fobjc-arc', '-fvisibility=hidden', '-Wall', '-Wextra', '-Wno-unused-parameter', '-Werror=implicit', '-DNAPI_VERSION=8', `-I${headers}`,
      '-framework', 'Foundation', '-framework', 'CoreServices', '-lbsm', ...files, '-o', target,
    ], { stdio: ['ignore', 'inherit', 'inherit'] })
  } catch {
    rmSync(target, { force: true })
    return 'it does not compile, see above'
  }
  return null
}

const problem = build()
console.log(problem === null ? `Built ${target}` : `Without AppleScript, shared memory and servers that can be trusted: ${problem}`)
