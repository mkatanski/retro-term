import { API_SOUNDS } from '@shared/api'
import { describe, expect, it } from 'vitest'
import { createSounds } from './sounds'

function setup() {
  const log: string[] = []
  const note = (name: string) => (): void => { log.push(name) }
  const play = createSounds({ keyClick: note('keyClick'), relay: note('relay'), bell: note('bell'), chime: note('chime'), thump: note('thump'), ping: note('ping') })
  return { play, log }
}

describe('createSounds', () => {
  it('API-04 plays each of them', () => {
    const { play, log } = setup()
    for (const sound of API_SOUNDS) expect(play(sound, 1)).toBe(true)
    expect(log).toEqual(['keyClick', 'relay', 'bell', 'chime', 'thump', 'ping'])
  })

  it('API-08 a flood of them does not pile up', () => {
    const { play, log } = setup()
    for (let t = 0; t < 1; t += 1 / 240) for (const sound of API_SOUNDS) play(sound, t)
    const count = (name: string): number => log.filter((one) => one === name).length
    expect(count('thump')).toBe(1)
    expect(count('chime')).toBe(1)
    expect(count('relay')).toBeLessThanOrEqual(10)
    expect(count('keyClick')).toBeLessThanOrEqual(30)
  })
})
