import { DEFAULT_SETTINGS, type Settings } from '@shared/settings'
import { describe, expect, it, vi } from 'vitest'
import type { Channel } from '../channels'
import { marksOf, type ScenePlace } from '@shared/api'
import type { Progress } from '../progress'
import { createFakeStage, scene as sceneOf, type FakeStage } from '../api/testing'
import { computeLayout, HOUSING } from '../chassis/layout'
import type { ScreenImage } from '../contracts/pictures'
import type { CellArea } from '../scene'
import { createTestSession } from '../terminal/testing'
import { createScreenPictures } from './screen-pictures'

const TERMINAL = { cols: 20, rows: 5, cellWidth: 40, cellHeight: 100, originX: 0, originY: 0 }
const PANEL = { ...TERMINAL, cols: 104, rows: 20 }
const NEVER = Number.POSITIVE_INFINITY

function setup(patch: Partial<Settings> = {}, reducedMotion = false) {
  const shell = createTestSession(20, 5)
  const boot = createTestSession(20, 5)
  const scene = { isBooting: false, presentAt: 0, isSearching: false, progress: null as Progress | null }
  const stages: Partial<Record<ScenePlace, FakeStage>> = {}
  const show = (place: ScenePlace, next?: number, veiled: readonly CellArea[] = []): FakeStage => {
    const stage = createFakeStage({ veiled, ...(next === undefined ? {} : { next }) })
    stage.show('1:a', sceneOf('a', { place }), 0)
    stages[place] = stage
    return stage
  }
  const covered = { col: -1 }
  const linked: unknown[] = []
  const lying: unknown[] = []
  const film = { next: NEVER }
  const images = { visible: vi.fn((): readonly ScreenImage[] => []), isAnimating: () => true, nextChange: () => film.next }
  const frame = { grid: boot.session.grid, vectors: null }
  const radarFrame = vi.fn(() => ({ ...frame, vectors: { strokes: new Float32Array(), count: 0, revision: 0 } }))
  const pictureOf = createScreenPictures({
    bootSession: () => (scene.isBooting ? boot.session : null),
    // Nothing else is asked of the pictures.
    channel: () => ({ session: shell.session, images: images as unknown as Channel['images'], progress: { at: () => scene.progress, nextChange: () => NEVER } }),
    panel: {
      frame: () => ({ ...frame, cursor: shell.session.cursor, highlighted: 'knob-glow' }),
      fontSize: 18.75, metrics: PANEL, isAnimating: () => false, nextChange: (t) => t + 1,
    },
    radar: { frame: radarFrame, nextChange: (t) => t + 1 / 30 },
    programs: { stage: (place) => stages[place] ?? null, get covered() { return [{ left: covered.col, top: 0, right: covered.col + 1, bottom: 5 }] }, regionOf: (client) => (client === 1 ? 'nowhere' : 'everywhere') },
    links: { draw: (grid, session, over) => { linked.push(session); if (over !== undefined) lying.push(over.images); return grid } },
    isSearching: () => scene.isSearching,
    view: () => ({ layout: computeLayout({ width: 1283, height: 861 }), form: HOUSING, dpr: 2, fontSize: 25, metrics: TERMINAL }),
    settings: () => ({ ...DEFAULT_SETTINGS, ...patch }),
    reducedMotion: () => reducedMotion,
    presentAt: () => scene.presentAt,
  })
  return { pictureOf, shell, boot, scene, images, film, radarFrame, show, covered, linked, lying }
}

describe('createScreenPictures', () => {
  it('shows the terminal with its pictures', async () => {
    const { pictureOf, shell } = setup()
    await shell.feed('hello')
    const picture = pictureOf('terminal', 0)
    expect(picture).toMatchObject({ grid: shell.session.grid, metrics: TERMINAL, fontSize: 25, animating: true, next: NEVER, calm: false })
    expect(picture.grid.chars[0]).toBe('h')
  })

  it('FX-02 shows the boot log on a terminal of its own, and the shell when there is none', () => {
    const { pictureOf, boot, shell, scene } = setup()
    expect(pictureOf('boot', 0).grid).toBe(shell.session.grid)
    scene.isBooting = true
    expect(pictureOf('boot', 0)).toMatchObject({ grid: boot.session.grid, animating: true, images: [] })
  })

  it('PANEL-07 the settings bring their own text size, and light the control they turn', () => {
    expect(setup().pictureOf('settings', 0)).toMatchObject({ metrics: PANEL, fontSize: 18.75, highlighted: 'knob-glow', images: [], next: 1 })
  })

  it('RADAR-02 the radar has the text size of the settings, so that its labels fit whatever the zoom of the terminal is', () => {
    const { pictureOf, radarFrame } = setup()
    expect(pictureOf('radar', 0)).toMatchObject({ metrics: PANEL, fontSize: 18.75 })
    expect(radarFrame.mock.calls[0]).toMatchObject([0, { metrics: PANEL }])
  })

  it('NFR-03 the settings are calm once nobody touches them, the radar always is', () => {
    const { pictureOf, scene } = setup()
    scene.presentAt = 10
    expect(pictureOf('settings', 10.5).calm).toBe(false)
    expect(pictureOf('settings', 12).calm).toBe(true)
    expect(pictureOf('radar', 10)).toMatchObject({ calm: true, cursor: { visible: false }, next: 10 + 1 / 30 })
  })

  it.each([
    ['IMG-04 a picture arrives line by line', {}, false, false],
    ['at once without the slow scan', { slowScan: false }, false, true],
    ['at once with the effects off', { effects: 'off' }, false, true],
    ['at once with reduced motion', {}, true, true],
  ] as const)('%s', (_, patch, reducedMotion, instantly) => {
    const { pictureOf, images } = setup(patch, reducedMotion)
    pictureOf('terminal', 3)
    expect(images.visible).toHaveBeenCalledWith(3, TERMINAL, { instantly, still: reducedMotion, isMonochrome: true })
  })

  it('IMG-07 looks again when a film has its next picture, and keeps to the idle rate while nothing else happens (NFR-03)', async () => {
    const { pictureOf, shell, film, show } = setup()
    film.next = 10.04
    expect(pictureOf('terminal', 10)).toMatchObject({ next: 10.04, calm: false })
    expect(pictureOf('terminal', 12)).toMatchObject({ next: 10.04, calm: true })
    await shell.feed('x')
    expect(pictureOf('terminal', 12.1).calm).toBe(false)
    show('terminal', 7)
    expect(pictureOf('terminal', 14)).toMatchObject({ next: 7, calm: true })
    show('terminal', 20)
    expect(pictureOf('terminal', 14).next).toBe(10.04)
    film.next = NEVER
    expect(setup().pictureOf('terminal', 99)).toMatchObject({ next: NEVER, calm: false })
  })

  it('REMOTE-42 pictures wait together with the text that they stand in, while a page has not got its marks back', async () => {
    const { pictureOf, shell: { feed, clock }, images, film } = setup()
    const [old, fresh, later]: readonly (readonly ScreenImage[])[] = [[], [], []]
    const see = async (data: string, seconds = 0) => {
      await feed(data)
      clock.time += seconds
      return pictureOf('terminal', clock.time)
    }
    const [first, last] = marksOf('0123456789abcdef')
    images.visible.mockReturnValue(old ?? [])
    expect((await see(`${first}${last}game`)).images).toBe(old)
    // Those that belong to the text to come are there already, but nobody may see them yet.
    images.visible.mockReturnValue(fresh ?? [])
    const between = await see('\x1b[2J\x1b[Hshell')
    expect([between.images, between.grid.chars[2]]).toEqual([old, 'g'])
    expect(between.images).toBe(old)
    expect([between.next < clock.time + 1 / 60, between.next > clock.time]).toEqual([true, true])
    film.next = clock.time + 0.001
    expect((await see('')).next).toBe(film.next)
    film.next = NEVER
    const after = await see('', 1 / 60)
    expect([after.grid.chars[0], after.next]).toEqual(['s', NEVER])
    expect(after.images).toBe(fresh)
    images.visible.mockReturnValue(later ?? [])
    expect((await see('')).images).toBe(later)
  })

  it('RADAR-05 stands still with the effects off or reduced motion', () => {
    const still = (patch: Partial<Settings>, reducedMotion: boolean): unknown => {
      const { pictureOf, radarFrame } = setup(patch, reducedMotion)
      pictureOf('radar', 0)
      return radarFrame.mock.calls[0]
    }
    expect(still({}, false)).toMatchObject([0, { still: false }])
    expect(still({ effects: 'off' }, false)).toMatchObject([0, { still: true }])
    expect(still({}, true)).toMatchObject([0, { still: true }])
  })

  it('NFR-08, REMOTE-42 pictures that a scene has let go are faint until they may light up, and the cursor is there at once', () => {
    const { pictureOf, show, shell } = setup()
    show('terminal', undefined, [{ left: 0, top: 0, right: 4, bottom: 2 }])
    const { plates, cursor } = pictureOf('terminal', 0)
    expect(plates).toMatchObject([{ x: -40, y: 0, width: 40, height: 500 }, { x: 0, y: 0, width: 160, height: 200 }])
    expect(plates[0]?.light).toBeUndefined()
    expect(plates[1]?.light).toBeGreaterThan(0)
    expect(plates[1]?.light).toBeLessThan(0.1)
    expect(cursor).toBe(shell.session.cursor)
  })

  it('REMOTE-42 programs with a part of the terminal keep to it there, but have all of the idle screen', () => {
    const { pictureOf, show } = setup()
    const [terminal, idle] = [show('terminal'), show('idle')]
    pictureOf('terminal', 0)
    pictureOf('radar', 0)
    expect([1, 2].map((client) => terminal.views[0]?.regionOf?.(client))).toEqual(['nowhere', 'everywhere'])
    expect(idle.views[0]?.regionOf).toBeUndefined()
  })

  it('TERM-13 draws progress above the text, and only on the terminal', () => {
    const { pictureOf, scene } = setup()
    scene.progress = { state: 'value', value: 40 }
    expect(pictureOf('terminal', 0)).toMatchObject({ next: NEVER, metrics: TERMINAL })
    expect(pictureOf('terminal', 0).vectors?.count).toBeGreaterThan(0)
    expect(pictureOf('settings', 0).vectors).toBeNull()
    scene.progress = null
    expect(pictureOf('terminal', 0).vectors).toBeNull()
  })

  it('TERM-13 draws progress together with the scenes of programs, and goes on while the user searches', () => {
    const { pictureOf, scene, show } = setup()
    scene.progress = { state: 'value', value: 40 }
    const alone = pictureOf('terminal', 0).vectors?.count ?? 0
    show('terminal', 7)
    expect(pictureOf('terminal', 0)).toMatchObject({ vectors: { count: alone + 1 }, next: 7 })
    scene.isSearching = true
    expect(pictureOf('terminal', 0).vectors?.count).toBe(alone)
  })

  it('TERM-13 NFR-03 the unknown moves at the idle rate while nobody does anything, and not at all where nothing may move', () => {
    const { pictureOf, scene } = setup()
    scene.progress = { state: 'unknown', value: null }
    pictureOf('terminal', 0)
    const later = pictureOf('terminal', 5)
    expect(later.calm).toBe(true)
    expect(later.next).toBeLessThanOrEqual(5 + 1 / 30)
    scene.presentAt = 5
    expect(pictureOf('terminal', 5.5).calm).toBe(false)
    for (const { pictureOf: stillPictureOf, scene: stillScene } of [setup({ effects: 'off' }), setup({}, true)]) {
      stillScene.progress = scene.progress
      expect(stillPictureOf('terminal', 5).next).toBe(NEVER)
    }
  })

  it('SCENE-02 lays scenes over the terminal, which stays as it is', async () => {
    const { pictureOf, shell, show } = setup({ phosphor: 'green' })
    await shell.feed('hello')
    const stage = show('terminal', 7)
    const picture = pictureOf('terminal', 0)
    expect(picture).toMatchObject({ vectors: { count: 1 }, next: 7, metrics: TERMINAL })
    expect(picture.grid).not.toBe(shell.session.grid)
    expect(stage.views[0]).toMatchObject({ metrics: TERMINAL, still: false, tube: { phosphor: 'green' } })
  })

  it('SCENE-02 a cursor under an opaque scene is not seen, and comes back', () => {
    const { pictureOf, shell, show, covered } = setup()
    show('terminal')
    expect(pictureOf('terminal', 0).cursor).toBe(shell.session.cursor)
    covered.col = shell.session.cursor.col
    const { cursor } = pictureOf('terminal', 0)
    expect(cursor).toEqual({ ...shell.session.cursor, visible: false })
    expect(pictureOf('terminal', 1).cursor, 'the same one, or every frame would count as a change').toBe(cursor)
    covered.col = -1
    expect(pictureOf('terminal', 2).cursor.visible).toBe(shell.session.cursor.visible)
  })

  it('SCENE-05 a scene keeps to the idle rate while the terminal rests, and never holds up what is typed', async () => {
    const { pictureOf, shell, scene, show } = setup()
    expect(pictureOf('terminal', 10).calm).toBe(false)
    show('terminal')
    expect(pictureOf('terminal', 10).calm).toBe(false)
    expect(pictureOf('terminal', 12).calm).toBe(true)
    await shell.feed('x')
    expect(pictureOf('terminal', 12.1).calm).toBe(false)
    expect(pictureOf('terminal', 14).calm).toBe(true)
    scene.presentAt = 14.5
    expect(pictureOf('terminal', 15).calm).toBe(false)
  })

  it('SCENE-02 a scene for the idle screen takes the place of the process radar, in the cells of the terminal', () => {
    const { pictureOf, show, radarFrame } = setup()
    const stage = show('idle', 9)
    const picture = pictureOf('radar', 5)
    expect(picture).toMatchObject({ vectors: { count: 1 }, metrics: TERMINAL, fontSize: 25, next: 9, calm: true, cursor: { visible: false } })
    expect(picture.grid.chars.every((char) => char === '')).toBe(true)
    expect(stage.views).toHaveLength(1)
    expect(radarFrame).not.toHaveBeenCalled()
    expect(pictureOf('terminal', 5).vectors).toBeNull()
  })

  it('SCENE-02 hides the pictures of the terminal behind an opaque scene', () => {
    const { pictureOf, show, covered } = setup()
    covered.col = 2
    expect(pictureOf('terminal', 0).plates).toEqual([])
    show('terminal')
    const { originX, originY, cellWidth, cellHeight } = TERMINAL
    expect(pictureOf('terminal', 0).plates).toEqual([{ x: originX + 2 * cellWidth, y: originY, width: cellWidth, height: 5 * cellHeight }])
  })

  it('LINK-02 only the terminal has links', () => {
    const { pictureOf, shell, linked } = setup()
    pictureOf('terminal', 0)
    pictureOf('radar', 1)
    pictureOf('settings', 2)
    expect(linked).toEqual([shell.session, null, null])
  })

  it('LINK-03 tells the links which pictures lie over the text', () => {
    const { pictureOf, images, lying } = setup()
    const shown: never[] = []
    images.visible.mockReturnValue(shown)
    pictureOf('terminal', 0)
    pictureOf('radar', 1)
    expect(lying).toHaveLength(1)
    expect(lying[0]).toBe(shown)
  })

  it('SCENE-02 FIND-01 nothing stands in front of the text while the user searches it', () => {
    const { pictureOf, shell, show, scene } = setup()
    const stage = show('terminal', 7)
    scene.isSearching = true
    expect(pictureOf('terminal', 0)).toMatchObject({ grid: shell.session.grid, vectors: null, plates: [], next: NEVER })
    expect(stage.views).toEqual([])
    scene.isSearching = false
    expect(pictureOf('terminal', 1)).toMatchObject({ vectors: { count: 1 }, next: 7 })
  })
})
