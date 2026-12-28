import { API_LIMITS, type ApiAnswer, type ApiCall, type ApiEvent, type ScreenPart } from '@shared/api'
import { DEFAULT_SETTINGS, type Settings } from '@shared/settings'
import { describe, expect, it, vi } from 'vitest'
import type { KeyClaim } from '../contracts/buttons'
import type { ScreenKind } from '../contracts/test-api'
import type { CellArea } from '../scene'
import { HAND_SECONDS } from './held-values'
import { createPrograms } from './programs'
import { createFakeStage, scene, update } from './testing'

const LEDS = { power: 1, activity: 0, fault: 0, call: 0 }
const NEVER = Number.POSITIVE_INFINITY

/** A monitor with two channels, whose shells are called one and two. */
function setup(settings: Partial<Settings> = {}, covered: readonly CellArea[] = []) {
  const state = {
    t: 100, tuned: 'one', screen: 'terminal' as ScreenKind, user: { ...DEFAULT_SETTINGS, ...settings }, cols: 80, open: ['one', 'two'], mayChange: true,
    /** Where the only marks on the screens are. */
    frame: null as CellArea | null,
  }
  const log: string[] = []
  const told: { client: number; event: ApiEvent }[] = []
  let claims: ReadonlyMap<number, KeyClaim> = new Map()
  const note = (name: string) => (): void => { log.push(name) }
  const go = (screen: ScreenKind): void => {
    const previous = state.screen
    state.screen = screen
    programs.screenChanged(previous, state.t)
  }
  const programs = createPrograms({
    now: () => state.t,
    wake: note('wake'),
    channel: (session) => (state.open.includes(session) ? { number: state.open.indexOf(session) + 1, cols: state.cols, rows: 24 } : null),
    frameOf: (session, { marks }) => {
      log.push(`look for ${marks.slice(0, 4)} in ${session}`)
      return state.frame
    },
    tuned: () => state.tuned,
    user: () => state.user,
    cell: () => ({ width: 10, height: 26 }),
    reducedMotion: () => false,
    screen: () => state.screen,
    idle: { mayCover: () => true, cover: () => { go('radar') }, uncover: () => { go('terminal') } },
    director: { mayChange: () => state.mayChange, play: (effect) => { log.push(effect); return true } },
    degauss: () => { log.push('degauss'); return true },
    voices: { keyClick: note('click'), relay: note('relay'), bell: note('bell'), chime: note('chime'), thump: note('thump'), ping: note('ping') },
    offerOsd: (label, value) => { log.push(`osd ${label} ${value}`); return true },
    setClaims: (next) => { claims = next },
    tell: (notice) => { told.push(notice) },
    createStage: () => createFakeStage({ covered }),
  })
  let ticket = 0
  const ask = (client: number, call: ApiCall, session = 'one'): ApiAnswer => programs.request({ ticket: ++ticket, client, session, call })
  /** What each client has heard since the last time. */
  const heard = (): string[] => {
    programs.look(state.t)
    return told.splice(0).map(({ client, event }) => `${client} ${JSON.stringify(event)}`)
  }
  const values = (t = state.t) => programs.over(state.user, t)
  const tune = (session: string): void => {
    state.tuned = session
    programs.switched()
  }
  return { programs, state, log, told, ask, heard, values, tune, go, claims: () => claims }
}

const set = (values: Extract<ApiCall, { method: 'monitor.set' }>['values']): ApiCall => ({ method: 'monitor.set', values })

describe('answers', () => {
  it('API-04 hello and monitor.get tell the state of the monitor', () => {
    const { ask } = setup({ sound: true })
    ask(1, set({ phosphor: 'green', load: 0.4 }))
    const expected = { channel: 1, shown: true, cols: 80, rows: 24, cell: { width: 10, height: 26 }, idle: false, reducedMotion: false, sound: true }
    expect(ask(2, { method: 'hello', name: 'game', part: null })).toMatchObject({ ticket: 2, result: { ...expected, values: { phosphor: 'green', load: 0.4, glow: 0.5 } } })
    expect(ask(3, { method: 'monitor.get' }, 'two')).toMatchObject({ result: { channel: 2, shown: false, values: { phosphor: 'amber', load: null } } })
  })

  it('never throws, and refuses in words', () => {
    const warn = vi.spyOn(console, 'warn').mockReturnValue(undefined)
    const { ask, state } = setup()
    expect(ask(1, set({ glow: 1 }), 'gone')).toEqual({ ticket: 1, refusal: 'The channel of this program is closed' })
    expect(ask(1, { method: 'scene.update', update: update('x') })).toEqual({ ticket: 2, refusal: 'There is no scene "x"' })
    Object.defineProperty(state, 'user', { get: () => { throw new Error('broken') } })
    expect(ask(1, { method: 'monitor.get' })).toEqual({ ticket: 3, refusal: 'The monitor could not do this' })
    expect(warn).toHaveBeenCalledOnce()
    warn.mockRestore()
  })

  it('API-08 there is a limit to how many clients it knows', () => {
    const { ask, programs } = setup()
    for (let client = 0; client < 2 * API_LIMITS.clients; client += 1) expect(ask(client, { method: 'monitor.get' })).toHaveProperty('result')
    expect(ask(1000, { method: 'monitor.get' })).toEqual({ ticket: 65, refusal: 'Too many programs work the monitor' })
    programs.gone(0)
    expect(ask(1000, { method: 'monitor.get' })).toHaveProperty('result')
  })
})

describe('what is held', () => {
  it('API-05 counts while its channel is on the tube', () => {
    const { ask, values, tune, programs } = setup()
    ask(1, set({ phosphor: 'green' }))
    ask(2, set({ phosphor: 'ice', load: 1 }), 'two')
    expect(values().phosphor).toBe('green')
    expect(programs.load(100)).toBeNull()
    tune('two')
    expect(values().phosphor).toBe('ice')
    expect(programs.load(100)).toBe(1)
    expect(programs.held).toEqual(['phosphor', 'load'])
  })

  it('API-05 the settings show those of the user, but the terminal behind them keeps its size', () => {
    const { ask, values, go, programs, claims } = setup()
    ask(1, set({ phosphor: 'green', fontSize: 50, load: 1 }))
    ask(1, { method: 'lamps.set', lamps: { fault: 1 } })
    ask(1, { method: 'keys.set', keys: { 1: { legend: 'FIRE', light: 1 } } })
    programs.look(100)
    expect(claims().size).toBe(1)
    go('settings')
    expect(values()).toMatchObject({ phosphor: 'amber', fontSize: 50 })
    expect(programs.load(100)).toBeNull()
    expect(programs.leds(LEDS, 100)).toBe(LEDS)
    expect(claims().size).toBe(0)
    go('terminal')
    expect(values().phosphor).toBe('green')
    expect(programs.leds(LEDS, 101).fault).toBe(1)
    expect(claims().size).toBe(1)
  })

  it('API-04 all of it is gone with its client, however it goes', () => {
    const { ask, values, programs, claims } = setup()
    const take = (t: number): void => {
      ask(1, set({ phosphor: 'green' }))
      ask(1, { method: 'lamps.set', lamps: { fault: 1 } })
      ask(1, { method: 'keys.set', keys: { 1: { legend: 'FIRE', light: 1 } } })
      ask(1, { method: 'scene.show', scene: scene('a') })
      programs.look(t)
      expect([values().phosphor, programs.leds(LEDS, t).fault, claims().size, programs.scenes.length]).toEqual(['green', 1, 1, 1])
    }
    const expectNothing = (t: number): void => {
      programs.look(t)
      expect([values().phosphor, programs.leds(LEDS, t).fault, claims().size, programs.scenes.length]).toEqual(['amber', 0, 0, 0])
    }
    take(200)
    programs.gone(1)
    expectNothing(201)
    take(202)
    ask(1, { method: 'release' })
    expectNothing(203)
  })

  it('API-07 nothing is left when the interface is switched off, and nobody gets in', () => {
    const { ask, values, state, programs } = setup()
    ask(1, set({ phosphor: 'green' }))
    state.user = { ...state.user, api: false }
    programs.look(100)
    expect(values().phosphor).toBe('amber')
    expect(ask(1, set({ phosphor: 'green' }))).toMatchObject({ refusal: 'Programs are switched off in the settings' })
    state.user = { ...state.user, api: true }
    expect(values().phosphor).toBe('amber')
  })

  it('goes with its channel', () => {
    const { ask, state, programs, heard } = setup()
    ask(1, set({ phosphor: 'green' }), 'two')
    state.open = ['one']
    expect(heard()).toEqual([])
    state.open = ['one', 'two']
    state.tuned = 'two'
    expect(programs.held).toEqual([])
  })

  it('SCENE-03 a scene is only there in its own channel', () => {
    const { ask, programs, tune } = setup({}, [{ left: 0, top: 0, right: 80, bottom: 24 }])
    ask(1, { method: 'scene.show', scene: scene('a', { opaque: true }) })
    ask(1, { method: 'scene.show', scene: scene('b', { place: 'idle' }) })
    expect(programs.stage('terminal')).not.toBeNull()
    expect(programs.stage('idle')).not.toBeNull()
    expect(programs.covered).toEqual([{ left: 0, top: 0, right: 80, bottom: 24 }])
    tune('two')
    expect([programs.stage('terminal'), programs.stage('idle'), programs.covered]).toEqual([null, null, []])
    tune('one')
    ask(1, { method: 'scene.remove', id: null })
    expect(programs.stage('terminal')).toBeNull()
  })
})

describe('what is played and written', () => {
  it('API-04 effects and sounds are played, and the answer says whether they were', () => {
    const { ask, log } = setup({ sound: true })
    expect(ask(1, { method: 'effect.play', effect: 'glitch' })).toMatchObject({ result: { played: true } })
    expect(ask(1, { method: 'effect.play', effect: 'degauss' })).toMatchObject({ result: { played: true } })
    expect(ask(1, { method: 'sound.play', sound: 'ping' })).toMatchObject({ result: { played: true } })
    expect(log.filter((entry) => entry !== 'wake')).toEqual(['glitch', 'degauss', 'ping'])
  })

  it('API-06 there is no sound that the user has not switched on', () => {
    const { ask, log, state } = setup()
    expect(ask(1, { method: 'sound.play', sound: 'bell' })).toMatchObject({ result: { played: false } })
    state.user = { ...state.user, sound: true, keyClicks: false }
    expect(ask(1, { method: 'sound.play', sound: 'click' })).toMatchObject({ result: { played: false } })
    expect(log.filter((entry) => entry !== 'wake')).toEqual([])
  })

  it.each([
    ['in another channel', (monitor: ReturnType<typeof setup>) => { monitor.tune('two') }],
    ['behind the settings', (monitor: ReturnType<typeof setup>) => { monitor.go('settings') }],
  ])('API-05 a program %s is neither heard nor seen', (_name, hide) => {
    const monitor = setup({ sound: true })
    hide(monitor)
    expect(monitor.ask(1, { method: 'effect.play', effect: 'flash' })).toMatchObject({ result: { played: false } })
    expect(monitor.ask(1, { method: 'sound.play', sound: 'bell' })).toMatchObject({ result: { played: false } })
    expect(monitor.ask(1, { method: 'osd.show', label: 'HELLO', value: 1 })).toMatchObject({ result: null })
    monitor.programs.look(100)
    expect(monitor.log.filter((entry) => entry !== 'wake')).toEqual([])
  })

  it('API-04 osd.show writes on the OSD', () => {
    const { ask, log, programs } = setup()
    ask(1, { method: 'osd.show', label: 'SHI\u001bELD', value: 40 })
    programs.look(100)
    expect(log).toContain('osd SHIELD 40')
  })

  it('SCENE-02 only the channel on the tube can bring the idle screen on', () => {
    const { ask, state } = setup()
    expect(ask(2, { method: 'idle.set', on: true }, 'two')).toMatchObject({ refusal: 'Another channel is on the tube' })
    expect(ask(1, { method: 'idle.set', on: true })).toMatchObject({ result: null })
    expect(state.screen).toBe('radar')
  })
})

describe('events', () => {
  it('API-04 a client hears what is new, once, and nothing when nothing is', () => {
    const { ask, heard, state, go, tune } = setup()
    ask(1, { method: 'hello', name: '', part: null })
    ask(2, { method: 'hello', name: '', part: null }, 'two')
    expect(heard()).toEqual([])
    state.cols = 100
    expect(heard()).toEqual(['1 {"name":"resize","cols":100,"rows":24}', '2 {"name":"resize","cols":100,"rows":24}'])
    go('radar')
    expect(heard()).toEqual(['1 {"name":"idle","idle":true}'])
    go('terminal')
    tune('two')
    expect(heard()).toEqual(['1 {"name":"shown","shown":false}', '1 {"name":"idle","idle":false}', '2 {"name":"shown","shown":true}'])
    expect(heard()).toEqual([])
  })

  it('API-05 a client hears that the user has taken a value back, and is not told what it did itself', () => {
    const { ask, heard, state, programs, values } = setup()
    ask(1, { method: 'hello', name: '', part: null })
    ask(1, set({ brightness: 0.1 }))
    expect(heard()).toEqual([])
    state.user = { ...state.user, brightness: 0.3 }
    programs.takeBack(['brightness', 'sound'], 100)
    expect(values().brightness).toBe(0.3)
    const [first, ...others] = heard()
    expect(first).toMatch(/^1 \{"name":"values".*"brightness":0.3/)
    expect(others).toEqual([])
  })

  it('API-05 one that sets it again meanwhile gets it once the user has let go, and hears of it', () => {
    const { ask, heard, state, programs, values } = setup()
    ask(1, set({ brightness: 0.1 }))
    programs.takeBack(['brightness'], 100)
    heard()
    ask(1, set({ brightness: 0.2 }))
    expect(values().brightness).toBe(DEFAULT_SETTINGS.brightness)
    expect(heard()).toEqual([])
    expect(programs.nextChange(100)).toBe(100 + HAND_SECONDS)
    state.t = 100 + HAND_SECONDS
    expect(values().brightness).toBe(0.2)
    expect(heard()[0]).toMatch(/"brightness":0.2/)
    expect(programs.nextChange(state.t)).toBe(NEVER)
  })

  it('API-05 the first program of a channel does not turn a knob under the hand of the user either', () => {
    const { ask, state, programs, values } = setup()
    programs.takeBack(['brightness'], 100)
    state.t = 100.05
    ask(1, set({ brightness: 0.2 }))
    expect(values().brightness).toBe(DEFAULT_SETTINGS.brightness)
    expect(programs.nextChange(state.t)).toBe(100 + HAND_SECONDS)
    state.t = 100 + HAND_SECONDS
    expect(values().brightness).toBe(0.2)
  })

  it('the others in its channel hear what a client sets', () => {
    const { ask, heard } = setup()
    ask(1, { method: 'hello', name: '', part: null })
    ask(2, { method: 'hello', name: '', part: null })
    ask(3, { method: 'hello', name: '', part: null }, 'two')
    ask(1, set({ phosphor: 'green' }))
    const events = heard()
    expect(events).toHaveLength(1)
    expect(events[0]).toMatch(/^2 .*"phosphor":"green"/)
  })

  it('API-04 presses of a claimed key, and no key stays down when the channel changes', () => {
    const { ask, told, claims, programs, tune } = setup()
    ask(1, { method: 'keys.set', keys: { 3: { legend: 'FIRE', light: 0 } } })
    programs.look(100)
    claims().get(3)?.press()
    tune('two')
    expect(told.map(({ event }) => event)).toEqual([{ name: 'key', key: 3, action: 'press' }, { name: 'key', key: 3, action: 'release' }])
    expect(claims().size).toBe(0)
  })
})

describe('REMOTE-42, REMOTE-46 a program that has a part of the screen', () => {
  const PART: ScreenPart = { marks: '0123456789abcdef', cols: 40, rows: 12 }
  const FRAME: CellArea = { left: 40, top: 6, right: 80, bottom: 18 }
  const part = (more: Partial<ScreenPart> = {}): ApiCall => ({ method: 'part.set', part: { ...PART, ...more } })
  const hello = (own: ScreenPart | null = null): ApiCall => ({ method: 'hello', name: 'game', part: own })

  it('its scenes belong between its marks, and those of the others may be anywhere', () => {
    const { ask, programs, state, log } = setup()
    ask(1, hello())
    ask(2, hello())
    expect([programs.regionOf(1), programs.regionOf(2)]).toEqual(['everywhere', 'everywhere'])
    expect(ask(1, part())).toMatchObject({ result: null })
    expect([programs.regionOf(1), programs.regionOf(2)]).toEqual(['nowhere', 'everywhere'])
    state.frame = FRAME
    expect(programs.regionOf(1)).toEqual(FRAME)
    expect(log).toContain('look for 0123 in one')
  })

  it('hello can name the part at once, as for a program that comes through its terminal', () => {
    const { ask, programs } = setup()
    expect(ask(1, hello(PART))).toMatchObject({ result: { cols: 40, rows: 12, channel: 1 } })
    expect(programs.regionOf(1)).toBe('nowhere')
  })

  it('the size of its state is that of the part, and it hears of no other', () => {
    const { ask, heard, state } = setup()
    expect(ask(1, hello())).toMatchObject({ result: { cols: 80, rows: 24 } })
    ask(2, hello())
    ask(1, part())
    expect(heard()).toEqual([])
    expect(ask(1, { method: 'monitor.get' })).toMatchObject({ result: { cols: 40, rows: 12 } })
    state.cols = 100
    expect(heard()).toEqual(['2 {"name":"resize","cols":100,"rows":24}'])
    ask(1, part({ cols: 50 }))
    expect(heard()).toEqual([])
    expect(ask(1, { method: 'monitor.get' })).toMatchObject({ result: { cols: 50, rows: 12 } })
    expect(ask(2, { method: 'monitor.get' })).toMatchObject({ result: { cols: 100, rows: 24 } })
  })

  it('it still hears of everything else, also of what happened just before', () => {
    const { ask, heard, state } = setup()
    ask(1, hello())
    state.user = { ...state.user, brightness: 0.3 }
    ask(1, part())
    expect(heard()).toEqual([expect.stringMatching(/^1 \{"name":"values".*"brightness":0.3/)])
  })

  it('it never gets the whole screen back, whatever it calls, until its connection ends', () => {
    const { ask, programs } = setup()
    ask(1, hello(PART))
    ask(1, { method: 'release' })
    ask(1, hello())
    expect(programs.regionOf(1)).toBe('nowhere')
    expect(ask(1, { method: 'monitor.get' })).toMatchObject({ result: { cols: 40 } })
    programs.gone(1)
    expect(programs.regionOf(1)).toBe('everywhere')
  })

  it('tests see where each scene was drawn last', () => {
    const { ask, programs } = setup()
    ask(1, hello(PART))
    ask(1, { method: 'scene.show', scene: scene('a') })
    ask(2, { method: 'scene.show', scene: scene('b', { place: 'idle' }) })
    expect(programs.scenes).toEqual([{ id: 'a', place: 'terminal', elements: 1, frame: { ...FRAME, left: 1 } }, { id: 'b', place: 'idle', elements: 1, frame: { ...FRAME, left: 2 } }])
  })
})
