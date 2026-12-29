import { resolve } from 'node:path'
import type { Page } from '@playwright/test'
import type { ScenePlace } from '../src/shared/api'
import { drawTimes, pageClockPasses, passTime } from './support/away'
import { expect, test } from './support/fixtures'
import { luminance, meanColor } from './support/pixels'
import { PYTHON } from './support/python'
import type { Terminal } from './support/terminal'

// Real programs in the terminal, over the real socket: what sdk/examples shows has to work and to leave no trace.

const example = (name: string): string => {
  const program = name.endsWith('.py') ? `'${PYTHON}'` : `'${process.execPath}'`
  const [file = '', ...options] = name.split(' ')
  return [program, `'${resolve('sdk/examples', file)}'`, ...options].join(' ')
}
const sceneIds = async (term: Terminal): Promise<string[]> => (await term.stats()).scenes.map(({ id }) => id)
const expectScenes = (term: Terminal, ids: readonly string[]): Promise<void> => expect.poll(() => sceneIds(term), { timeout: 10_000 }).toEqual(ids)
/** Everything is as the user has set it. */
async function expectNoTrace(term: Terminal): Promise<void> {
  await expectScenes(term, [])
  expect((await term.stats()).held).toEqual([])
  await term.expectPhosphor('amber')
  await expect(term.led('fault')).toHaveAttribute('data-on', 'false')
  await expect(term.key(1)).toHaveAccessibleName('Key 1: New Channel')
  await term.run('print back-$((40 + 2))')
  await term.waitForText(/^back-42$/m)
}
const legend = (page: Page, word: string): ReturnType<Page['getByRole']> => page.getByRole('button', { name: new RegExp(`: ${word}$`) })

test('API-09 the example sonar.mjs fills the tube and gives the text back', async ({ term }) => {
  await term.run('print before-$((40 + 2))')
  await term.start(example('sonar.mjs'))
  await expectScenes(term, ['sonar', 'list'])
  await term.press('Control+c')
  await expectNoTrace(term)
  await term.waitForText(/^before-42$/m)
})

test('API-09 the example chart.mjs draws beside the shell, which goes on', async ({ term }) => {
  await term.start(`${example('chart.mjs')} &`)
  await expect.poll(() => sceneIds(term), { timeout: 10_000 }).toHaveLength(1)
  await term.run('print meanwhile-$((40 + 2))')
  await term.waitForText(/^meanwhile-42$/m)
  await term.run('kill %1')
  await expectNoTrace(term)
})

test('API-09 the example keys.mjs has the keys, the tube and a lamp until QUIT', async ({ term }) => {
  await term.start(example('keys.mjs'))
  await legend(term.page, 'TUBE').click()
  await term.expectPhosphor('green')
  await legend(term.page, 'ALARM').click()
  await expect(term.led('fault')).toHaveAttribute('data-on', 'true')
  await legend(term.page, 'LOAD').click()
  await expect.poll(async () => (await term.stats()).held).toEqual(expect.arrayContaining(['phosphor', 'load']))
  await legend(term.page, 'QUIT').click()
  await expectNoTrace(term)
})

test('API-09 the example hello.py speaks the protocol without a library', async ({ term }) => {
  await term.start(example('hello.py'))
  await expectScenes(term, ['frame'])
  await term.waitForText(/Channel 1, \d+ x \d+\. Return ends it\./)
  await term.press('Enter')
  await expectNoTrace(term)
})

test('SCENE-03 a program that is killed leaves nothing behind', async ({ term }) => {
  await term.start(`${example('keys.mjs')} & ${example('chart.mjs')} &`)
  await legend(term.page, 'TUBE').click()
  await term.expectPhosphor('green')
  await legend(term.page, 'ALARM').click()
  await expect(term.led('fault')).toHaveAttribute('data-on', 'true')
  await expect.poll(() => sceneIds(term), { timeout: 10_000 }).toHaveLength(1)
  await term.run('kill -9 %1 %2')
  await expectNoTrace(term)
})

test('API-09 the example sonar.mjs --idle takes the place of the process radar until it ends', async ({ term }) => {
  await term.start(example('sonar.mjs --idle'))
  await term.expectScreen('radar')
  await expect(term.radar).toHaveText('A program has the idle screen')
  await term.press('x')
  await term.expectScreen('terminal')
  expect(await sceneIds(term)).toEqual(['sonar', 'list'])
  await term.press('Control+c')
  await expectNoTrace(term)
})

/** A program that lights nearly the whole of its place until Return. */
async function startLight(term: Terminal, place: ScenePlace): Promise<void> {
  const scene = { id: 'lit', place, view: [100, 60], elements: [{ type: 'rect', at: [0, 0], size: [100, 60], fill: 0.8 }] }
  await term.writeHome('lit.mjs', [
    `import { connect } from ${JSON.stringify(resolve('sdk/retro-term.mjs'))}`,
    "const monitor = await connect({ name: 'lit' })",
    `await monitor.show(${JSON.stringify(scene)})`,
    "process.stdin.once('data', () => process.exit())",
  ].join('\n'))
  await term.start(`'${process.execPath}' lit.mjs`)
  await expectScenes(term, ['lit'])
}

/** How light the middle of the glass is, 0..1. A sweep may turn there. */
async function lightOfGlass(term: Terminal): Promise<number> {
  const { x, y, width, height } = await term.glass()
  return luminance(meanColor(await term.shot(), { x: x + width * 0.3, y: y + height * 0.4, width: width * 0.4, height: height * 0.3 }))
}

test('SCENE-01 a scene lights the glass, which is dark again without it', async ({ launch }) => {
  const term = await launch({ settings: { effects: 'off', burnIn: 0 } })
  // The tube warms up first, and is darker until then.
  await term.settledShot()
  const dark = await lightOfGlass(term)
  await startLight(term, 'terminal')
  await expect.poll(() => lightOfGlass(term)).toBeGreaterThan(dark * 3)
  await term.press('Enter')
  await expectScenes(term, [])
  await expect.poll(() => lightOfGlass(term)).toBeLessThan(dark * 1.2)
  // Nor is there anything left to draw.
  await expect.poll(async () => (await drawTimes(term.page, 1)).length, { timeout: 10_000 }).toBeLessThanOrEqual(2)
})

test('SCENE-02 an idle scene is drawn in place of the process radar, and only there', async ({ launch }) => {
  const term = await launch({ settings: { effects: 'off', burnIn: 0, idleMinutes: 1 } })
  await term.settledShot()
  expect(await passTime(term, 61)).toBe('radar')
  await expect(term.radar).toHaveText(/busiest/)
  await pageClockPasses(term.page, 1)
  const processes = await lightOfGlass(term)
  await term.press('x')
  await term.expectScreen('terminal')

  await startLight(term, 'idle')
  const terminal = await lightOfGlass(term)
  expect(terminal).toBeLessThan(processes * 2)
  expect(await passTime(term, 61)).toBe('radar')
  await expect.poll(() => lightOfGlass(term)).toBeGreaterThan(processes * 2)
  await term.press('x')
  await term.expectScreen('terminal')
  await term.press('Enter')
  await expectNoTrace(term)
})
