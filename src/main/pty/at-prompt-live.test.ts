import { afterEach, describe, expect, it } from 'vitest'
import { FixtureHome, LiveShell } from '../shell-integration/live-shell'
import { createPromptProbe } from './at-prompt'
import { createJobFinder } from './find-job'

const PROMPT = 'ready> '
const findJob = createJobFinder()
const isAtPrompt = createPromptProbe()

describe('SCRIPT-03 a real shell at work, with no program to be found', () => {
  let home: FixtureHome | null = null
  let shell: LiveShell | null = null
  afterEach(() => {
    shell?.kill()
    home?.remove()
  })

  const open = async (path: string, profile = ''): Promise<LiveShell> => {
    home = new FixtureHome({ '.zshrc': `PROMPT='${PROMPT}'\n`, '.profile': `PS1='${PROMPT}'\n${profile}`, '.login': `set prompt='${PROMPT}'\n` })
    const env = { HOME: home.path, PATH: '/usr/bin:/bin', TERM: 'xterm-256color', PS1: PROMPT }
    shell = new LiveShell({ file: path, args: ['-l'], cwd: home.path, env, name: 'shell', integrated: false })
    await shell.waitFor(PROMPT)
    return shell
  }

  it.each([
    ['/bin/zsh', 'while :; do :; done'],
    ['/bin/bash', 'while :; do :; done'],
    ['/bin/ksh', 'while :; do :; done'],
    ['/bin/tcsh', 'while (1)\r@ x = 1\rend'],
  ])('%s is not at its prompt while it goes round in a loop', async (path, loop) => {
    const live = await open(path, 'set -o emacs\n')
    await expect.poll(() => isAtPrompt(live.terminal)).toBe(true)
    live.type(`${loop}\r`)
    await expect.poll(() => isAtPrompt(live.terminal)).toBe(false)
    expect(await findJob(live.pid)).toBeNull()
    live.type('\u0003')
    await expect.poll(() => isAtPrompt(live.terminal)).toBe(true)
  })

  it.each(['/bin/dash', '/bin/ksh'])('%s without a line editor is never known to wait', async (path) => {
    const live = await open(path)
    expect(await isAtPrompt(live.terminal)).toBe(false)
  })
})
