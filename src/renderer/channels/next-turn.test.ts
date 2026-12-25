import { expect, it } from 'vitest'
import { createNextTurn } from './next-turn'

it('createNextTurn runs everything in order, but never at once', async () => {
  const nextTurn = createNextTurn()
  const ran: number[] = []
  const all = new Promise<void>((resolve) => {
    nextTurn(() => { ran.push(1) })
    nextTurn(() => {
      ran.push(2)
      nextTurn(() => {
        ran.push(3)
        resolve()
      })
    })
  })
  await Promise.resolve()
  expect(ran).toEqual([])
  await all
  expect(ran).toEqual([1, 2, 3])
})
