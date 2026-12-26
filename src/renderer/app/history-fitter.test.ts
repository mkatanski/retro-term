import { expect, it } from 'vitest'
import { createHistoryFitter } from './history-fitter'

const setup = () => {
  const session = (history: number) => ({ history, setHistory(lines: number) { this.history = lines } })
  const scene = { sessions: [session(10_000), session(10_000)], lines: 10_000, isChoosing: false }
  const fit = createHistoryFitter({ sessions: () => scene.sessions, lines: () => scene.lines, isChoosing: () => scene.isChoosing })
  const lengths = (): number[] => scene.sessions.map(({ history }) => history)
  return { scene, fit, lengths }
}

it('TERM-16 gives all channels the length that is set', () => {
  const { scene, fit, lengths } = setup()
  scene.lines = 1_000
  fit()
  expect(lengths()).toEqual([1_000, 1_000])
  scene.lines = 100_000
  fit()
  expect(lengths()).toEqual([100_000, 100_000])
})

it('TERM-16 drops nothing while the user goes through the lengths there are', () => {
  const { scene, fit, lengths } = setup()
  scene.isChoosing = true
  for (const lines of [5_000, 1_000]) {
    scene.lines = lines
    fit()
    expect(lengths()).toEqual([10_000, 10_000])
  }
  scene.lines = 25_000
  fit()
  expect(lengths()).toEqual([25_000, 25_000])
  scene.lines = 5_000
  fit()
  scene.isChoosing = false
  fit()
  expect(lengths()).toEqual([5_000, 5_000])
})
