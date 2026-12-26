import { describe, expect, it } from 'vitest'
import { createRecent } from './recent'

describe('PAL-02 what was used last', () => {
  it('comes first, once, and no more than a few of them', () => {
    const recent = createRecent(3)
    for (const id of ['a', 'b', 'a', 'c']) recent.note(id)
    expect(recent.ids).toEqual(['c', 'a', 'b'])
    recent.note('d')
    expect(recent.ids).toEqual(['d', 'c', 'a'])
  })

  it('goes to the head of the list, and the rest keeps its order', () => {
    const recent = createRecent(3)
    const things = ['a', 'b', 'c', 'd'].map((id) => ({ id }))
    expect(recent.first(things)).toEqual(things)
    recent.note('c')
    // Such as a channel that is closed by now.
    recent.note('gone')
    recent.note('b')
    expect(recent.first(things).map(({ id }) => id)).toEqual(['b', 'c', 'a', 'd'])
  })
})
