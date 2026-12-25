import { DEFAULT_SETTINGS, type Settings } from '@shared/settings'
import { describe, expect, it, vi } from 'vitest'
import type { Channel } from '../channels'
import { computeLayout } from '../chassis/layout'
import { createTestSession } from '../terminal/testing'
import { createScreenPictures } from './screen-pictures'

const TERMINAL = { cols: 20, rows: 5, cellWidth: 40, cellHeight: 100, originX: 0, originY: 0 }
const PANEL = { ...TERMINAL, cols: 104, rows: 20 }
const NEVER = Number.POSITIVE_INFINITY

function setup(patch: Partial<Settings> = {}, reducedMotion = false) {
  const shell = createTestSession(20, 5)
  const boot = createTestSession(20, 5)
  const scene = { isBooting: false, presentAt: 0 }
  const images = { visible: vi.fn(() => []), isAnimating: () => true }
  const frame = { grid: boot.session.grid, vectors: null }
  const radarFrame = vi.fn(() => ({ ...frame, vectors: { strokes: new Float32Array(), count: 0, revision: 0 } }))
  const pictureOf = createScreenPictures({
    bootSession: () => (scene.isBooting ? boot.session : null),
    // Nothing else is asked of the pictures.
    channel: () => ({ session: shell.session, images: images as unknown as Channel['images'] }),
    panel: {
      frame: () => ({ ...frame, cursor: shell.session.cursor, highlighted: 'knob-glow' }),
      fontSize: 18.75, metrics: PANEL, isAnimating: () => false, nextChange: (t) => t + 1,
    },
    radar: { frame: radarFrame, nextChange: (t) => t + 1 / 30 },
    view: () => ({ layout: computeLayout({ width: 1283, height: 861 }), dpr: 2, fontSize: 25, metrics: TERMINAL }),
    settings: () => ({ ...DEFAULT_SETTINGS, ...patch }),
    reducedMotion: () => reducedMotion,
    presentAt: () => scene.presentAt,
  })
  return { pictureOf, shell, boot, scene, images, radarFrame }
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
    expect(images.visible).toHaveBeenCalledWith(3, TERMINAL, instantly)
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
})
