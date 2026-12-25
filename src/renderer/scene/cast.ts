import { API_LIMITS, type SceneElement, type SceneUpdate } from '@shared/api'
import { createPart } from './parts/create-part'
import type { Part } from './parts/part'

/** The protocol bounds these for one sonar and one chart; a scene could have hundreds of them (NFR-09). */
export const MOST_ECHOES = 4 * API_LIMITS.echoes
export const MOST_VALUES = 16 * API_LIMITS.values

/** The elements of one scene, in the order they are drawn in. */
export interface Cast {
  readonly parts: readonly Part[]
  /** What does not fit is left out, from the end of the list. */
  show(elements: readonly SceneElement[], t: number): void
  /** All of it or nothing: null when it was done, else why not. */
  update(update: SceneUpdate, t: number): string | null
}

const COUNTS = [
  { most: API_LIMITS.elements, of: () => 1, words: `at most ${API_LIMITS.elements} elements` },
  { most: API_LIMITS.points, of: (element) => ('points' in element ? element.points.length : 0), words: `at most ${API_LIMITS.points} points in all its lines and polygons` },
  { most: MOST_ECHOES, of: (element) => (element.type === 'sonar' ? element.echoes.length : 0), words: `at most ${MOST_ECHOES} echoes in all its sonars` },
  { most: MOST_VALUES, of: (element) => (element.type === 'chart' ? element.capacity : 0), words: `room for at most ${MOST_VALUES} values in all its charts` },
] as const satisfies readonly { readonly most: number; readonly of: (element: SceneElement) => number; readonly words: string }[]

/** How many of these elements a scene has room for, and what there is too much of. */
function roomFor(elements: readonly SceneElement[]): { readonly count: number; readonly words: string | null } {
  let count = elements.length
  let words: string | null = null
  for (const limit of COUNTS) {
    let sum = 0
    for (let index = 0; index < count; index += 1) {
      const element = elements[index]
      if (element !== undefined) sum += limit.of(element)
      if (sum > limit.most) [count, words] = [index, limit.words]
    }
  }
  return { count, words }
}

/** Null when all of these fit into one scene, else why not, in words for the programmer. */
export function tooMuchFor(elements: readonly SceneElement[]): string | null {
  const { words } = roomFor(elements)
  return words === null ? null : `A scene has ${words}`
}

export function createCast(): Cast {
  let parts: readonly Part[] = []

  /** The parts for these elements: those that are there go on with what they were doing. */
  const recast = (elements: readonly SceneElement[], t: number): void => {
    const known = new Map(parts.map((part) => [part.element.id, part]))
    parts = elements.map((element) => {
      const part = known.get(element.id)
      return part !== undefined && (part.element === element || part.become(element, t)) ? part : createPart(element, t)
    })
  }

  return {
    get parts() {
      return parts
    },
    show(elements, t) {
      recast(elements.slice(0, roomFor(elements).count), t)
    },
    update({ id, set, push, remove }, t) {
      const missing = (name: string): string => `There is no element "${name}" in the scene "${id}"`
      const next = new Map(parts.map(({ element }) => [element.id, element]))
      const unknown = remove.find((name) => !next.has(name))
      if (unknown !== undefined) return missing(unknown)
      for (const name of remove) next.delete(name)
      for (const element of set) next.set(element.id, element)
      for (const { id: name } of push) {
        const element = next.get(name)
        if (element === undefined) return missing(name)
        if (element.type !== 'chart') return `"${name}" is a ${element.type}, and only a chart takes values`
      }
      const elements = [...next.values()]
      const problem = tooMuchFor(elements)
      if (problem !== null) return problem

      recast(elements, t)
      if (push.length > 0) {
        const byId = new Map(parts.map((part) => [part.element.id, part]))
        for (const { id: name, values } of push) byId.get(name)?.push(values, t)
      }
      return null
    },
  }
}
