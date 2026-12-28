import type { Scene, SceneElement, SceneUpdate } from '@shared/api'
import type { CellGrid } from '../contracts/cell-grid'
import type { CellArea, Stage, StageView } from '../scene'

export interface FakeStage extends Stage {
  readonly log: readonly string[]
  readonly keys: readonly string[]
  /** Views of the frames asked for. */
  readonly views: readonly StageView[]
}

/** A stage that remembers what it was told, and marks its frames with a stroke for each scene. */
export function createFakeStage(options: { readonly refusal?: string; readonly next?: number; readonly covered?: readonly CellArea[]; readonly veiled?: readonly CellArea[] } = {}): FakeStage {
  const scenes = new Map<string, Scene>()
  const log: string[] = []
  const views: StageView[] = []
  return {
    log,
    views,
    get keys() {
      return [...scenes.keys()]
    },
    get isEmpty() {
      return scenes.size === 0
    },
    show(key, scene) {
      scenes.set(key, scene)
      log.push(`show ${key}`)
    },
    update(key, { set, remove }: SceneUpdate) {
      log.push(`update ${key} +${set.length} -${remove.length}`)
      return options.refusal ?? null
    },
    remove(key) {
      scenes.delete(key)
      log.push(`remove ${key}`)
    },
    frame(_t, under: CellGrid, view) {
      views.push(view)
      if (scenes.size === 0) return { grid: under, vectors: null }
      return { grid: { ...under }, vectors: { strokes: new Float32Array(8 * scenes.size), count: scenes.size, revision: log.length } }
    },
    covered: options.covered ?? [],
    veiled: options.veiled ?? [],
    // Another place for each owner.
    shownIn: (owner) => ({ left: owner, top: 6, right: 80, bottom: 18 }),
    reset(t) {
      log.push(`reset ${t}`)
    },
    painted() {
      log.push('painted')
    },
    nextChange: () => (scenes.size === 0 ? Number.POSITIVE_INFINITY : options.next ?? Number.POSITIVE_INFINITY),
  }
}

export const dot = (id: string): SceneElement => ({ type: 'dot', id, blink: 0, light: 1, width: 1, spin: 0, at: [1, 1] })

export const line = (id: string, points: number): SceneElement =>
  ({ type: 'line', id, blink: 0, light: 1, width: 1, spin: 0, points: Array.from({ length: points }, (_, index) => [index, 0] as const) })

export const sonar = (id: string, echoes: number): SceneElement => ({
  type: 'sonar', id, blink: 0, center: [5, 5], radius: 4, sweep: 5, rings: [], scale: true,
  echoes: Array.from({ length: echoes }, (_, index) => ({ id: `e${index}`, bearing: index, distance: 0.5, size: 0.3, light: 0.5, label: '' })),
})

export const chart = (id: string, capacity: number): SceneElement =>
  ({ type: 'chart', id, blink: 0, light: 1, width: 1, spin: 0, at: [0, 0], size: [10, 5], kind: 'line', values: [], capacity, min: 0, max: 1, grid: null })

export const scene = (id: string, patch: Partial<Scene> = {}): Scene =>
  ({ id, place: 'terminal', area: null, view: null, opaque: false, elements: [dot('#0')], ...patch })

export const update = (id: string, patch: Partial<SceneUpdate> = {}): SceneUpdate => ({ id, set: [], push: [], remove: [], ...patch })
