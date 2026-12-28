import { API_LIMITS, type Scene, type ScenePlace, type SceneUpdate } from '@shared/api'
import { tooMuchFor, type CellArea, type Stage } from '../scene'

export interface SceneEntry {
  readonly id: string
  readonly place: ScenePlace
  readonly elements: number
}

export interface PlacedScene extends SceneEntry {
  /** Where it was in the last frame: the whole screen, or the part that its program has. Null while it is not shown. */
  readonly frame: CellArea | null
}

/** The scenes that the programs of one channel show, and whose they are (SCENE-03). */
export interface SceneBook {
  /** Null when it was done, else why not, in words for the programmer. */
  show(client: number, scene: Scene, t: number): string | null
  update(client: number, update: SceneUpdate, t: number): string | null
  /** Null for all of this client. */
  remove(client: number, id: string | null): void
  release(client: number): void
  /** Null while there is nothing to draw. */
  stage(place: ScenePlace): Stage | null
  /** Once for each frame, before it is drawn: whether somebody sees the terminal of this channel. */
  look(isSeen: boolean, t: number): void
  readonly list: readonly SceneEntry[]
  readonly placed: readonly PlacedScene[]
}

interface Shown {
  readonly client: number
  readonly scene: Pick<Scene, 'id' | 'place'>
  readonly elements: ReadonlySet<string>
}

export function createSceneBook(createStage: () => Stage): SceneBook {
  const stages: Readonly<Record<ScenePlace, Stage>> = { terminal: createStage(), idle: createStage() }
  const shown = new Map<string, Shown>()
  const keyOf = (client: number, id: string): string => `${client}:${id}`
  /** A program shows its first scene where the user is, as a rule. */
  let wasSeen = true

  const forget = (key: string): void => {
    const known = shown.get(key)
    if (known === undefined) return
    stages[known.scene.place].remove(key)
    shown.delete(key)
  }

  const entryOf = ({ scene: { id, place }, elements }: Shown): SceneEntry => ({ id, place, elements: elements.size })

  const removeAll = (client: number): void => {
    for (const [key, one] of [...shown]) if (one.client === client) forget(key)
  }

  return {
    show(client, scene, t) {
      const key = keyOf(client, scene.id)
      const known = shown.get(key)
      const count = [...shown.values()].filter((one) => one.client === client).length
      if (known === undefined && count >= API_LIMITS.scenes) return `A program shows at most ${API_LIMITS.scenes} scenes at once`
      const problem = tooMuchFor(scene.elements)
      if (problem !== null) return problem
      if (known !== undefined && known.scene.place !== scene.place) forget(key)
      const { id, place } = scene
      stages[place].show(key, scene, t, client)
      shown.set(key, { client, scene: { id, place }, elements: new Set(scene.elements.map((element) => element.id)) })
      return null
    },
    update(client, update, t) {
      const key = keyOf(client, update.id)
      const known = shown.get(key)
      if (known === undefined) return `There is no scene "${update.id}"`
      const problem = stages[known.scene.place].update(key, update, t)
      if (problem !== null) return problem
      const left = [...known.elements].filter((id) => !update.remove.includes(id))
      shown.set(key, { ...known, elements: new Set([...left, ...update.set.map(({ id }) => id)]) })
      return null
    },
    remove(client, id) {
      if (id === null) removeAll(client)
      else forget(keyOf(client, id))
    },
    release: removeAll,
    stage: (place) => (stages[place].isEmpty ? null : stages[place]),
    look(isSeen, t) {
      // The change of the screen has a place of its own among all that flashes (NFR-08).
      if (isSeen && !wasSeen) stages.terminal.reset(t)
      wasSeen = isSeen
    },
    get list() {
      return [...shown.values()].map(entryOf)
    },
    get placed() {
      return [...shown.values()].map((one) => ({ ...entryOf(one), frame: stages[one.scene.place].shownIn(one.client) }))
    },
  }
}
