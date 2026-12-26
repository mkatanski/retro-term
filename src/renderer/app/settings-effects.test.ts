import { DEFAULT_SETTINGS, type Settings } from '@shared/settings'
import { describe, expect, it } from 'vitest'
import { createSettingsEffects } from './settings-effects'

function setup() {
  const log: string[] = []
  const note = (name: string) => (...args: readonly unknown[]): void => { log.push([name, ...args].join(' ')) }
  const session = (name: string) => ({ session: { setPhosphor: note(`${name} phosphor`) } })
  const effects = createSettingsEffects({
    now: () => 7,
    page: { setSettings: ({ phosphor, effects: level }) => { log.push(`page ${phosphor} ${level}`) } },
    // Only setPhosphor() is used of a session.
    channels: () => [session('one'), session('two')] as unknown as ReturnType<Parameters<typeof createSettingsEffects>[0]['channels']>,
    director: { phosphorChanged: note('wobble'), setLoad: note('picture load') },
    audio: {
      relay: note('relay'),
      setLevels: ({ volume, hum, keyClicks }) => { log.push(`levels ${volume} ${hum} ${keyClicks}`) },
      setEnabled: (on) => {
        log.push(`sound ${on}`)
        return Promise.resolve()
      },
      setLoad: note('hum load'),
    },
    osd: { show: note('osd') },
    panel: { settingsChanged: note('panel') },
    fitView: note('fit'),
    fitHistory: note('history'),
  })
  const change = (patch: Partial<Settings>, by: 'monitor' | 'panel' | 'program' = 'monitor'): string[] => {
    log.length = 0
    effects.changed({ ...DEFAULT_SETTINGS, ...patch }, DEFAULT_SETTINGS, by)
    return [...log]
  }
  return { effects, log, change }
}

describe('createSettingsEffects', () => {
  it('SOUND-01 sets the levels before the sound comes on, and says nothing at the start', () => {
    const { effects, log } = setup()
    effects.begin({ ...DEFAULT_SETTINGS, sound: true })
    expect(log.indexOf('levels 0.7 0.5 true')).toBeLessThan(log.indexOf('sound true'))
    expect(log.some((entry) => /^(?:osd|relay|panel)/.test(entry))).toBe(false)
  })

  it('takes volume, hum and key clicks over at once', () => {
    expect(setup().change({ volume: 0.2, hum: 0, keyClicks: false })).toContain('levels 0.2 0 false')
  })

  it('CTRL-02 another phosphor clicks, wobbles, and colours every channel', () => {
    const log = setup().change({ phosphor: 'green' })
    expect(log).toEqual(expect.arrayContaining(['osd PHOSPHOR GREEN 7', 'wobble 7', 'relay', 'one phosphor green', 'two phosphor green', 'page green full']))
    expect(setup().change({ glow: 1 })).not.toContain('relay')
  })

  it('TERM-16 another length of the history counts at once', () => {
    expect(setup().change({ historyLines: 1_000 })).toContain('history')
  })

  it('PANEL-03 PANEL-09 the settings screen hears of every change, and its own ones are not announced', () => {
    expect(setup().change({ brightness: 1 })).toEqual(expect.arrayContaining(['osd BRIGHTNESS 100 7', 'panel 7']))
    const own = setup().change({ brightness: 1 }, 'panel')
    expect(own.some((entry) => entry.startsWith('osd'))).toBe(false)
    expect(own).toContain('panel 7')
  })

  it('LOAD-04 the load moves the picture and the hum only while the setting is on', () => {
    const { effects, log, change } = setup()
    effects.loaded(0.6, DEFAULT_SETTINGS)
    expect(log).toEqual(['picture load 0.6', 'hum load 0.6'])
    expect(change({ loadReaction: false })).toEqual(expect.arrayContaining(['picture load ', 'hum load ']))
    expect(change({})).toEqual(expect.arrayContaining(['picture load 0.6', 'hum load 0.6']))
    expect(effects.load).toBe(0.6)
  })

  it('API-04 what a program changes shows at once, but no knob clicks and nothing is announced', () => {
    const log = setup().change({ phosphor: 'green', brightness: 1 }, 'program')
    expect(log).toEqual(expect.arrayContaining(['one phosphor green', 'page green full', 'fit']))
    expect(log.filter((entry) => /^(?:osd|relay|wobble|panel)/.test(entry))).toEqual([])
  })

  it('API-04 a held load drives what that of the machine drives, which goes on being measured', () => {
    const { effects, log } = setup()
    effects.pretendLoad(1, DEFAULT_SETTINGS)
    effects.loaded(0.2, DEFAULT_SETTINGS)
    expect(log).toEqual(['picture load 1', 'hum load 1', 'picture load 1', 'hum load 1'])
    expect(effects.load).toBe(0.2)
    log.length = 0
    effects.pretendLoad(null, DEFAULT_SETTINGS)
    effects.pretendLoad(1, { ...DEFAULT_SETTINGS, loadReaction: false })
    expect(log).toEqual(['picture load 0.2', 'hum load 0.2', 'picture load ', 'hum load '])
  })
})
