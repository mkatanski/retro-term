import { describe, expect, it } from 'vitest'
import { createScreens, type Screens } from './screens'

function setup() {
  const log: string[] = []
  let mayCover = true
  let canWatch = true
  const screens: Screens = createScreens({
    mayCover: (cover) => mayCover && (cover !== 'radar' || canWatch),
    skipBoot: () => { log.push('skip boot') },
    onChange: (shown, previous) => { log.push(`${previous} > ${shown}`) },
  })
  return { screens, log, forbid: () => { mayCover = false }, forbidRadar: () => { canWatch = false } }
}

/** With the boot sequence behind it. */
function running() {
  const app = setup()
  app.screens.ready()
  app.log.length = 0
  return app
}

describe('createScreens', () => {
  it('starts with the boot sequence, and the terminal follows once', () => {
    const { screens, log } = setup()
    expect(screens.shown).toBe('boot')
    screens.ready()
    screens.ready()
    expect(screens.shown).toBe('terminal')
    expect(log).toEqual(['boot > terminal'])
  })

  it.each(['settings', 'radar'] as const)('PANEL-01 RADAR-01 the same command opens and closes: %s', (cover) => {
    const { screens, log } = running()
    screens.toggle(cover)
    expect(screens.shown).toBe(cover)
    screens.toggle(cover)
    expect(screens.shown).toBe('terminal')
    expect(log).toEqual([`terminal > ${cover}`, `${cover} > terminal`])
  })

  it('one cover replaces the other: the settings close when the radar starts from them', () => {
    const { screens, log } = running()
    screens.cover('settings')
    screens.cover('radar')
    screens.cover('settings')
    expect(log).toEqual(['terminal > settings', 'settings > radar', 'radar > settings'])
  })

  it('PANEL-06 goes back to the terminal when it has to, and does nothing when it is there already', () => {
    const { screens, log } = running()
    screens.uncover()
    screens.cover('settings')
    screens.uncover()
    screens.uncover()
    expect(log).toEqual(['terminal > settings', 'settings > terminal'])
  })

  it('FX-01 opening the settings ends the boot sequence first, which may take a moment', () => {
    const { screens, log } = setup()
    screens.toggle('settings')
    expect(screens.shown).toBe('boot')
    screens.ready()
    expect(screens.shown).toBe('settings')
    expect(log).toEqual(['skip boot', 'boot > terminal', 'terminal > settings'])
  })

  it('a wish from the boot sequence can be taken back', () => {
    const { screens } = setup()
    screens.toggle('settings')
    screens.toggle('settings')
    screens.ready()
    expect(screens.shown).toBe('terminal')
  })

  it('CHAN-07 RADAR-01 asks about the cover that is wanted: what the radar may not hide, the settings may', () => {
    const { screens, forbidRadar } = running()
    forbidRadar()
    screens.toggle('radar')
    expect(screens.shown).toBe('terminal')
    screens.cover('settings')
    screens.cover('radar')
    expect(screens.shown).toBe('settings')
  })

  it('APP-07 FX-05 without a picture, and while the monitor goes dark, nothing covers the terminal', () => {
    const { screens, log, forbid } = running()
    screens.cover('settings')
    forbid()
    screens.uncover()
    screens.toggle('radar')
    screens.toggle('settings')
    expect(screens.shown).toBe('terminal')
    expect(log).toEqual(['terminal > settings', 'settings > terminal'])
  })
})
