import { existsSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'
import { openChannel, showChannel } from './support/channels'
import { PROMPT } from './support/app'
import { expect, test } from './support/fixtures'
import { SettingsScreen } from './support/settings-screen'

/** For zsh there is the .zshrc that every test gets. */
const PROFILE = `PS1='${PROMPT} '\n`
/** RETRO_TERM_SHELL would win over the setting. */
const CHOSEN = { RETRO_TERM_SHELL: undefined }

const ELVISH = ['/opt/homebrew/bin', '/usr/local/bin', ...(process.env.PATH ?? '').split(':').filter(isAbsolute)].map((dir) => join(dir, 'elvish')).find(existsSync)

test('SHELL-01 SHELL-10 new channels get the shell of the settings, open ones keep theirs', async ({ launch }) => {
  const term = await launch({ env: CHOSEN, settings: { shell: '/bin/bash' }, files: { '.bash_profile': PROFILE } })
  expect(await term.run('echo "one:$BASH_VERSION:$0"')).toMatch(/^one:3\.2\.\S*:\/bin\/bash$/m)
  await term.page.evaluate(() => window.retroTerm.settings.set({ shell: '/bin/zsh' }))
  await openChannel(term, 2)
  expect(await term.run('echo "two:$ZSH_NAME:$SHELL"')).toMatch(/^two:zsh:\/bin\/zsh$/m)
  await showChannel(term, 1)
  expect(await term.run('echo "still:$SHELL"')).toMatch(/^still:\/bin\/bash$/m)
})

test('SHELL-10 the page gets the shells of this Mac, and a chosen one that is gone gives way', async ({ launch }) => {
  const term = await launch({ env: CHOSEN, settings: { shell: '/gone/fish' } })
  expect(await term.run('echo "is:$SHELL"')).toMatch(/^is:\/bin\/zsh$/m)
  const { system, shells } = await term.page.evaluate(() => window.retroTerm.shells.list())
  expect(system).toBe('/bin/zsh')
  const paths = shells.map(({ path }) => path)
  expect(paths).toEqual(expect.arrayContaining(['/bin/zsh', '/bin/bash', '/bin/ksh', '/bin/tcsh']))
  expect(paths).not.toContain('/gone/fish')
  expect(shells.find(({ path }) => path === '/bin/zsh')).toMatchObject({ integrated: true })
  expect(shells.find(({ path }) => path === '/bin/ksh')).toMatchObject({ name: 'ksh', integrated: false })
  expect(new Set(shells.map(({ name }) => name)).size).toBe(shells.length)
})

test('SHELL-10 PANEL-16 the shell chosen on the settings screen starts in the next channel', async ({ launch }) => {
  const term = await launch({ env: CHOSEN, files: { '.profile': PROFILE } })
  const settings = new SettingsScreen(term)
  await settings.open()
  await settings.page('Programs')
  await term.press('Enter')
  await settings.clickOn(settings.option('ksh, /bin/ksh'))
  await expect(settings.box('Shell')).toHaveText('ksh, /bin/ksh')
  await settings.close()
  await openChannel(term, 2)
  expect(await term.run('echo "is:$SHELL:$0"')).toMatch(/^is:\/bin\/ksh:\/bin\/ksh$/m)
})

for (const shell of ['/bin/dash', '/bin/ksh', '/bin/tcsh']) {
  test(`SHELL-12 ${shell} works without marks, and a failed command is no fault`, async ({ launch }) => {
    const term = await launch({ env: CHOSEN, settings: { shell }, files: { '.profile': PROFILE, '.login': `set prompt='${PROMPT} '\n` } })
    expect(await term.run('ls /nowhere')).toContain('No such file')
    await expect(term.led('fault')).toHaveAttribute('data-on', 'false')
    const closed = term.app.waitForEvent('close')
    // Without the 0 it would be the code of ls, and a shell that fails so soon keeps its window (SHELL-06).
    await term.start('exit 0')
    await closed
  })
}

test('SHELL-11 bash reports a failed command, which lights the fault lamp', async ({ launch }) => {
  const term = await launch({ env: CHOSEN, settings: { shell: '/bin/bash' }, files: { '.bash_profile': PROFILE } })
  await term.run('false')
  await expect(term.led('fault')).toHaveAttribute('data-on', 'true')
  await term.run('true')
  await expect(term.led('fault')).toHaveAttribute('data-on', 'false')
})

test('SHELL-13 elvish reports failed commands and its folder, and goes from prompt to prompt', async ({ launch }) => {
  test.skip(ELVISH === undefined, 'elvish is not installed')
  const rc = `set edit:prompt = { print '${PROMPT} ' }\nset edit:rprompt = { nop }\nfn mine { echo from-the-user }\n`
  const term = await launch({ env: CHOSEN, settings: { shell: ELVISH ?? '' }, files: { '.config/elvish/rc.elv': rc } })
  expect(await term.run('mine')).toMatch(/^from-the-user$/m)
  await term.run('false')
  await expect(term.led('fault')).toHaveAttribute('data-on', 'true')
  await term.run('cd /usr/share')
  await expect(term.led('fault')).toHaveAttribute('data-on', 'false')
  await openChannel(term, 2)
  expect(await term.run('pwd')).toMatch(/^\/usr\/share$/m)
  await term.run('seq 1 60; echo two')
  await term.run('seq 1 60')
  await term.shortcut('Cmd+Up')
  await term.shortcut('Cmd+Up')
  await term.waitForFirstRow((row) => row === `${PROMPT} seq 1 60; echo two`)
  await term.run('exit')
  await term.expectChannel(1)
})
