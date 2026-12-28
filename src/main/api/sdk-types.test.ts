import type { PassThrough } from 'node:stream'
import {
  API_LIMITS, API_PROTOCOL, parseCall,
  type ApiCall, type ApiEffect, type ApiEvent, type ApiLamp, type ApiMethod, type ApiSound, type ClaimedKey, type ElementType, type MonitorPatch,
  type MonitorState, type Scene, type SceneElement, type SceneUpdate, type SonarEcho, type SonarRing,
} from '@shared/api'
import { describe, expect, expectTypeOf, it } from 'vitest'
import type * as Sdk from '../../../sdk/retro-term.mjs'
import { MAX_MESSAGE, PROTOCOL } from '../../../sdk/retro-term.mjs'

/** One object type instead of several that were put together; and nothing of it left out. */
type Whole<T> = { readonly [Key in keyof T]-?: Exclude<T[Key], undefined> }
type Named<Elements, Type> = Extract<Elements, { readonly type: Type }>
type Optional<T> = { [Key in keyof T]-?: undefined extends T[Key] ? Key : never }[keyof T]

/** The least the types ask for, by element. */
const ELEMENTS: { readonly [Type in ElementType]: Omit<Named<Sdk.SceneElement, Type>, Optional<Named<Sdk.SceneElement, Type>>> } = {
  text: { type: 'text', at: [0, 0], text: 'x' },
  line: { type: 'line', points: [[0, 0], [1, 1]] },
  polygon: { type: 'polygon', points: [[0, 0], [1, 1], [1, 0]] },
  rect: { type: 'rect', at: [0, 0], size: [1, 1] },
  circle: { type: 'circle', center: [0, 0], radius: 1 },
  arc: { type: 'arc', center: [0, 0], radius: 1, from: 0, to: 90 },
  dot: { type: 'dot', at: [0, 0] },
  sonar: { type: 'sonar', center: [0, 0], radius: 1 },
  chart: { type: 'chart', at: [0, 0], size: [1, 1] },
  gauge: { type: 'gauge', center: [0, 0], radius: 1, value: 0 },
}

const show = (element: object): ReturnType<typeof parseCall> => parseCall('scene.show', { id: 'x', elements: [element] })

describe('API-09 the types of the client are those of the monitor', () => {
  it('for all that goes into a scene', () => {
    expectTypeOf<Sdk.SceneElement['type']>().toEqualTypeOf<ElementType>()
    type Simple = Exclude<ElementType, 'sonar'>
    expectTypeOf<{ [Type in Simple]: Whole<Named<Sdk.SceneElement, Type>> }>().toEqualTypeOf<{ [Type in Simple]: Whole<Named<SceneElement, Type>> }>()
    expectTypeOf<Whole<Omit<Sdk.SonarElement, 'rings' | 'echoes'>>>().toEqualTypeOf<Whole<Omit<Named<SceneElement, 'sonar'>, 'rings' | 'echoes'>>>()
    expectTypeOf<Whole<Sdk.SonarRing>>().toEqualTypeOf<Whole<SonarRing>>()
    expectTypeOf<Whole<Sdk.SonarEcho>>().toEqualTypeOf<Whole<SonarEcho>>()
    expectTypeOf<Whole<Omit<Sdk.Scene, 'elements'>>>().toEqualTypeOf<Whole<Omit<Scene, 'elements'>>>()
    expectTypeOf<keyof Sdk.Scene>().toEqualTypeOf<keyof Scene>()
    expectTypeOf<keyof Sdk.SceneUpdate>().toEqualTypeOf<keyof SceneUpdate>()
  })

  it('for values, keys, names, events and calls', () => {
    expectTypeOf<Sdk.MonitorState>().toEqualTypeOf<MonitorState>()
    expectTypeOf<Sdk.MonitorPatch>().toEqualTypeOf<MonitorPatch>()
    expectTypeOf<Whole<Sdk.KeyClaim>>().toEqualTypeOf<Whole<ClaimedKey>>()
    expectTypeOf<Sdk.Effect>().toEqualTypeOf<ApiEffect>()
    expectTypeOf<Sdk.Sound>().toEqualTypeOf<ApiSound>()
    expectTypeOf<Sdk.Lamp>().toEqualTypeOf<ApiLamp>()
    expectTypeOf<keyof Sdk.Calls>().toEqualTypeOf<Exclude<ApiMethod, 'hello'>>()
    type FromMonitor = { [Name in ApiEvent['name']]: Whole<Omit<Extract<ApiEvent, { name: Name }>, 'name'>> }
    expectTypeOf<Omit<Sdk.Events, 'close'>>().toEqualTypeOf<FromMonitor>()
    type Params<Method extends keyof Sdk.Calls> = Whole<Sdk.Calls[Method]['params']>
    type Asked<Method extends ApiMethod> = Extract<ApiCall, { method: Method }>
    expectTypeOf<Params<'idle.set'>>().toEqualTypeOf<Whole<Omit<Asked<'idle.set'>, 'method'>>>()
    expectTypeOf<Params<'scene.remove'>>().toEqualTypeOf<Whole<Omit<Asked<'scene.remove'>, 'method'>>>()
    expectTypeOf<Params<'part.set'>>().toEqualTypeOf<Asked<'part.set'>['part']>()
    expectTypeOf<Params<'osd.show'>>().toEqualTypeOf<Whole<Omit<Asked<'osd.show'>, 'method'>>>()
  })

  it.each(Object.entries(ELEMENTS))('and what they leave open for %s may really be left out, and nothing else', (type, element) => {
    expect(show(element)).toMatchObject({ value: { scene: { elements: [{ type }] } } })
    for (const name of Object.keys(element)) {
      const rest = Object.fromEntries(Object.entries(element).filter(([key]) => key !== name))
      expect(show(rest), `${type} without ${name}`).toHaveProperty('problem')
    }
  })

  it('REMOTE-50 followMonitor takes the streams of Node, and what it gives is one', () => {
    expectTypeOf(process.stdin).toExtend<NonNullable<Sdk.FollowOptions['stdin']>>()
    expectTypeOf(process.stdout).toExtend<NonNullable<Sdk.FollowOptions['stdout']>>()
    expectTypeOf<PassThrough>().toExtend<NonNullable<Sdk.FollowOptions['stdin']>>()
    // Good enough for readline and everything else that reads a keyboard.
    expectTypeOf<Sdk.Following['input']>().toExtend<NodeJS.ReadableStream>()
    expectTypeOf<Parameters<Parameters<typeof Sdk.followMonitor>[1]>>().toEqualTypeOf<[monitor: Sdk.Monitor | undefined]>()
  })

  it('REMOTE-46 markPart takes what connect gives, and the same stream', () => {
    expectTypeOf<Parameters<typeof Sdk.markPart>[0]>().toEqualTypeOf<Sdk.Monitor>()
    expectTypeOf<ReturnType<typeof Sdk.markPart>>().toEqualTypeOf<(() => void) | null>()
    expectTypeOf(process.stdout).toExtend<NonNullable<Sdk.PartOptions['stdout']>>()
  })

  it('and its numbers, too', () => {
    expect([PROTOCOL, MAX_MESSAGE]).toEqual([API_PROTOCOL, API_LIMITS.lineBytes])
  })
})
