import { chmod } from 'node:fs/promises'
import { join } from 'node:path'
import { createDirs, removeDirs } from './support/app'
import { expect, test } from './support/fixtures'

const BASH_PROFILE = "PS1='ready> '\nunset HISTFILE\nexport BASH_SILENCE_DEPRECATION_WARNING=1\n"

test('SHELL-01 runs a login shell on a real TTY in the home directory', async ({ launch }) => {
  const term = await launch({ files: { '.zprofile': 'path+=/opt/fixture-login\n' } })
  await expect(term.root).toHaveAttribute('data-state', 'running')
  expect(await term.run('tty')).toMatch(/^\/dev\/ttys\d+$/m)
  expect(await term.run('[[ -o login && $PWD -ef $HOME ]] && print LOGIN-AT-HOME')).toMatch(/^LOGIN-AT-HOME$/m)
  expect(await term.run('print -l $path')).toMatch(/^\/opt\/fixture-login$/m)
})

test('APP-02 stty size equals the grid the app draws', async ({ term }) => {
  await term.expectSttyToMatchGrid()
})

test('TERM-01 echoes Polish text through the shell', async ({ term }) => {
  expect(await term.run("print -r -- 'zażółć gęślą jaźń' | tr a-z A-Z")).toMatch(/^ZAżółć GęśLą JAźń$/m)
})

test('SHELL-01 RETRO_TERM_SHELL overrides the shell', async ({ launch }) => {
  const term = await launch({ env: { RETRO_TERM_SHELL: '/bin/bash' }, files: { '.bash_profile': BASH_PROFILE } })
  expect(await term.run('echo "bash=${BASH_VERSION:+yes}"')).toMatch(/^bash=yes$/m)
})

test('SHELL-01 a missing shell path falls through to $SHELL', async ({ launch }) => {
  const term = await launch({ env: { RETRO_TERM_SHELL: '/no/such/shell' } })
  expect(await term.run('echo "zsh=${ZSH_VERSION:+yes}"')).toMatch(/^zsh=yes$/m)
})

test('SHELL-01 a shell other than zsh and bash starts plain, with no fault lamp', async ({ launch }) => {
  const term = await launch({ env: { RETRO_TERM_SHELL: '/bin/sh' }, files: { '.profile': BASH_PROFILE } })
  await term.run('false')
  await term.run('echo after-false')
  await expect(term.led('fault')).toHaveAttribute('data-on', 'false')
})

test('SHELL-02 sets the terminal environment and leaks none of its own', async ({ launch }) => {
  const term = await launch({
    env: { LANG: undefined, TMUX: '/tmp/outer,1,0', TMUX_PANE: '%1', npm_config_fixture: '1', RETRO_TERM_BOOT: '0' },
  })
  expect(await term.run('print -r -- "$TERM/$COLORTERM/$TERM_PROGRAM"')).toMatch(/^xterm-256color\/truecolor\/retro-term$/m)
  expect(await term.run('print -r -- "LANG=$LANG"')).toMatch(/^LANG=.*UTF-8$/m)
  expect(await term.run("env | grep -oE '^(RETRO_TERM_|ELECTRON|npm_|TMUX)[^=]*' | sort | tr '\\n' ,")).toMatch(/^RETRO_TERM_SOCKET,RETRO_TERM_TOKEN,/m)
})

test('SHELL-03 zsh integration runs every user file in order and restores ZDOTDIR', async ({ launch }) => {
  const term = await launch({
    files: {
      '.zshenv': 'order=env\n',
      '.zprofile': 'order+=,profile\n',
      '.zshrc': "order+=,rc\nPROMPT='ready> '\nalias greet='print hello-from-alias'\n",
      '.zlogin': 'order+=,login\n',
    },
  })
  expect(await term.run('print -r -- "order=$order"')).toMatch(/^order=env,profile,rc,login$/m)
  expect(await term.run('print -r -- "zdotdir=${ZDOTDIR-unset}"')).toMatch(/^zdotdir=unset$/m)
  expect(await term.run('[[ $HISTFILE == $HOME/.zsh_history ]] && print history-untouched')).toMatch(/^history-untouched$/m)
  expect(await term.run('greet')).toMatch(/^hello-from-alias$/m)
})

test('SHELL-03 zsh integration follows a .zshenv that moves ZDOTDIR', async ({ launch }) => {
  const term = await launch({
    files: {
      '.zshenv': 'export ZDOTDIR=$HOME/moved\n',
      'moved/.zshrc': "PROMPT='ready> '\nunset HISTFILE\nmoved=yes\n",
    },
  })
  expect(await term.run('print -r -- "moved=$moved ${ZDOTDIR:t}"')).toMatch(/^moved=yes moved$/m)
})

test('SHELL-04 bash integration reproduces the login file order', async ({ launch }) => {
  const term = await launch({
    env: { RETRO_TERM_SHELL: '/bin/bash' },
    files: {
      '.bash_profile': `${BASH_PROFILE}order=bash_profile\nalias greet='echo hello-from-alias'\n`,
      '.profile': 'order=profile\n',
    },
  })
  expect(await term.run('echo "order=$order"')).toMatch(/^order=bash_profile$/m)
  expect(await term.run('greet')).toMatch(/^hello-from-alias$/m)
  await term.run('false')
  await expect(term.led('fault')).toHaveAttribute('data-on', 'true')
})

test('SHELL-05 exit codes reach the app and the user keeps their own hooks', async ({ launch }) => {
  const term = await launch({ files: { '.zshrc': "PROMPT='ready> '\nprecmd() { print -r -- user-precmd-ran }\n" } })
  const fault = term.led('fault')
  await term.run('(exit 3)')
  await expect(fault).toHaveAttribute('data-on', 'true')
  await term.run('true')
  await expect(fault).toHaveAttribute('data-on', 'false')
  await term.waitForText('user-precmd-ran')
})

test('SHELL-06 a shell that fails at once leaves its output on screen and waits for a key', async ({ launch }) => {
  const dirs = await createDirs({ 'broken-shell': '#!/bin/sh\necho BROKEN-SHELL\nexit 1\n' })
  const path = join(dirs.home, 'broken-shell')
  await chmod(path, 0o755)
  const term = await launch({ dirs, env: { RETRO_TERM_SHELL: path }, until: 'window' })
  await term.waitForText('BROKEN-SHELL')
  // Still open well after the shell is gone, with the reason on the CRT.
  await term.waitForText(/exit/i)
  await expect(term.root).not.toHaveAttribute('data-state', 'powering-off')
  const closed = term.app.waitForEvent('close')
  await term.press('Enter')
  await closed
  await removeDirs(dirs)
})
